"""Face service for Photoview.

Asks Photoview for the photos not yet analyzed, reads each photo from the
photo folder, finds the faces and their descriptors, and sends them back.
Photoview sorts the faces into persons; names are given in Photoview.
"""

import io
import logging
import os
import signal
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests
from PIL import Image, ImageOps

from faces import FaceAnalyzer

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:  # pragma: no cover
    pass

Image.MAX_IMAGE_PIXELS = None

log = logging.getLogger("face-service")


def env(name: str, default: str) -> str:
    value = os.environ.get(name, "").strip()
    return value if value else default


class Config:
    def __init__(self):
        self.api_url = env("PHOTOVIEW_API_URL", "http://photoview/api").rstrip("/")
        self.api_key = env("PHOTOVIEW_FACE_API_KEY", "")
        self.model = env("FACE_MODEL", "buffalo_l")
        self.models_dir = env("MODELS_DIR", "/models")
        # photos analyzed at the same time, each with THREADS threads: on the
        # CPU several photos with one thread each are faster than one photo
        # with several threads
        self.workers = int(env("WORKERS", str(max(1, min(8, (os.cpu_count() or 2) // 2)))))
        self.threads = int(env("THREADS", "1"))
        self.batch = int(env("BATCH", "32"))
        self.poll_seconds = float(env("POLL_SECONDS", "60"))
        self.det_size = int(env("DET_SIZE", "640"))
        self.det_threshold = float(env("DET_THRESHOLD", "0.5"))
        self.min_face = float(env("MIN_FACE", "24"))
        self.analyze_size = int(env("ANALYZE_SIZE", "1600"))
        # "/photos=/mnt/sfl_3TB/LxSMB/Bilder;/other=/elsewhere": the path in
        # Photoview's container = the path in this container
        self.path_map = []
        for entry in env("PATH_MAP", "").split(";"):
            if "=" in entry:
                src, dst = entry.split("=", 1)
                self.path_map.append((src.strip().rstrip("/"), dst.strip().rstrip("/")))
        # the longest prefix first
        self.path_map.sort(key=lambda m: len(m[0]), reverse=True)

    def local_path(self, path: str) -> str:
        for src, dst in self.path_map:
            if path == src or path.startswith(src + "/"):
                return dst + path[len(src) :]
        return path


class Photoview:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.session = requests.Session()
        self.session.headers["Authorization"] = f"Bearer {cfg.api_key}"

    def _request(self, method: str, path: str, **kwargs) -> requests.Response:
        response = self.session.request(method, self.cfg.api_url + path, timeout=120, **kwargs)
        if response.status_code >= 400:
            raise PhotoviewError(response.status_code, response.text.strip())
        return response

    def queue(self) -> tuple[list[dict], int, dict]:
        """The next photos, how many wait, and the settings from Photoview."""
        data = self._request("GET", "/faces/queue", params={"limit": self.cfg.batch}).json()
        return data["items"], data["pending"], data.get("config") or {}

    def image(self, media_id: int) -> bytes:
        return self._request("GET", f"/faces/image/{media_id}").content

    def result(self, payload: dict) -> None:
        for attempt in range(3):
            try:
                self._request("POST", "/faces/result", json=payload)
                return
            except PhotoviewError as e:
                if e.status < 500 or attempt == 2:
                    raise
            except requests.RequestException:
                if attempt == 2:
                    raise
            time.sleep(5 * (attempt + 1))


class PhotoviewError(Exception):
    def __init__(self, status: int, text: str):
        super().__init__(f"Photoview answered {status}: {text}")
        self.status = status


def decode(data_or_path, max_side: int) -> np.ndarray:
    """The photo upright by its EXIF orientation, at most max_side pixels
    wide or high, as BGR array."""
    with Image.open(data_or_path) as im:
        w, h = im.size
        if max(w, h) > max_side and im.format == "JPEG":
            # JPEGs decode much faster at a half, quarter or eighth of their size
            s = max_side / max(w, h)
            im.draft("RGB", (max(1, int(w * s)), max(1, int(h * s))))
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGB")
        if max(im.size) > max_side:
            im.thumbnail((max_side, max_side), Image.Resampling.BILINEAR)
        return np.asarray(im)[:, :, ::-1].copy()


def load(cfg: Config, pv: Photoview, item: dict):
    """Reads the photo: the original, or Photoview's image when the original
    can't be read (e.g. RAW). Returns (image, source, error)."""
    path = cfg.local_path(item["path"])
    try:
        return decode(path, cfg.analyze_size), "original", None
    except Exception as e:  # noqa: BLE001
        original_error = f"{type(e).__name__}: {e}"
    try:
        return decode(io.BytesIO(pv.image(item["id"])), cfg.analyze_size), "photoview", None
    except Exception as e:  # noqa: BLE001
        return None, None, f"{original_error}; Photoview image: {type(e).__name__}: {e}"


def result_payload(cfg: Config, item: dict, img: np.ndarray, source: str, faces) -> dict:
    h, w = img.shape[:2]
    return {
        "id": item["id"],
        "model": cfg.model,
        "source": source,
        "faces": [
            {
                "box": [
                    float(f.box[0]) / w,
                    float(f.box[1]) / h,
                    float(f.box[2]) / w,
                    float(f.box[3]) / h,
                ],
                "score": round(f.score, 4),
                "size": round(float(f.box[2] - f.box[0]), 1),
                "embedding": [round(float(v), 6) for v in f.embedding],
            }
            for f in faces
        ],
    }


running = True


def stop(signum, frame):  # noqa: ARG001
    global running
    if running:
        log.info("stopping after the current photo")
    running = False


def main() -> int:
    logging.basicConfig(level=env("LOG_LEVEL", "INFO").upper(), format="%(asctime)s %(levelname)s %(message)s")
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    cfg = Config()
    if not cfg.api_key:
        log.error("PHOTOVIEW_FACE_API_KEY is not set")
        return 2

    log.info(
        "model %s, %d photos at a time with %d threads each, detection %dpx, analysis %dpx, Photoview %s, paths %s",
        cfg.model, cfg.workers, cfg.threads, cfg.det_size, cfg.analyze_size, cfg.api_url,
        ", ".join(f"{s} -> {d}" for s, d in cfg.path_map) or "unchanged",
    )
    analyzer = None
    pv = Photoview(cfg)
    pool = ThreadPoolExecutor(max_workers=max(1, cfg.workers))

    def process(item: dict):
        """Reads, analyzes and sends one photo. Returns (faces, unreadable, error)."""
        if not running:
            return 0, False, None
        img, source, error = load(cfg, pv, item)
        try:
            if error:
                log.warning("photo %d (%s) can't be read: %s", item["id"], item["path"], error)
                pv.result({"id": item["id"], "model": cfg.model, "error": error})
                return 0, True, None
            faces = analyzer.analyze(img, cfg.det_threshold, cfg.min_face)
            pv.result(result_payload(cfg, item, img, source, faces))
            log.debug("photo %d: %d faces", item["id"], len(faces))
            return len(faces), False, None
        except PhotoviewError as e:
            if 400 <= e.status < 500 and e.status not in (401, 409):
                # Photoview can't take the result: record the photo as failed,
                # so it doesn't come back in every queue
                try:
                    pv.result({"id": item["id"], "model": cfg.model, "error": str(e)[:400]})
                except (PhotoviewError, requests.RequestException):
                    pass
            return 0, False, e
        except requests.RequestException as e:
            return 0, False, e

    done = faces_total = failed = 0
    started = time.monotonic()
    last_report = 0.0
    idle_logged = paused_logged = False

    while running:
        try:
            items, pending, config = pv.queue()
        except (PhotoviewError, requests.RequestException) as e:
            if isinstance(e, PhotoviewError) and e.status == 409:
                log.warning("Photoview doesn't use the face service: set PHOTOVIEW_FACE_ENGINE=external there")
            else:
                log.warning("asking Photoview for photos failed: %s", e)
            sleep(cfg.poll_seconds)
            continue

        # the settings in Photoview's settings page win over the environment
        model = config.get("model") or cfg.model
        if analyzer is None or analyzer.model != model:
            log.info("loading model %s", model)
            try:
                analyzer = FaceAnalyzer(cfg.models_dir, model, cfg.threads, cfg.det_size)
            except Exception as e:  # noqa: BLE001
                log.error("loading model %s failed: %s", model, e)
                analyzer = None
                sleep(cfg.poll_seconds)
                continue
            cfg.model = model
        cfg.det_threshold = float(config.get("det_threshold", cfg.det_threshold))
        cfg.min_face = float(config.get("min_face", cfg.min_face))

        if config.get("paused"):
            if not paused_logged:
                log.info("paused in Photoview's settings; %d photos wait", pending)
                paused_logged = True
            sleep(min(cfg.poll_seconds, 15))
            continue
        paused_logged = False

        if not items:
            if not idle_logged:
                log.info("all photos analyzed; asking again every %.0f s", cfg.poll_seconds)
                idle_logged = True
            sleep(cfg.poll_seconds)
            continue
        if idle_logged:
            # new photos after a pause: the rate counts from now
            started, done = time.monotonic(), 0
        idle_logged = False

        lost = False
        batch_done = 0
        for item, (n, unreadable, err) in zip(items, pool.map(process, items)):
            if err is not None:
                log.warning("photo %d: %s", item["id"], err)
                lost = lost or isinstance(err, requests.RequestException)
                continue
            done += 1
            batch_done += 1
            faces_total += n
            failed += int(unreadable)

            now = time.monotonic()
            if now - last_report >= 60:
                last_report = now
                rate = done / max(now - started, 1e-6)
                left = max(pending - batch_done, 0)
                eta = left / rate / 3600 if rate > 0 else float("inf")
                log.info(
                    "%d photos analyzed (%.1f/s), %d faces, %d unreadable; about %d left, %.1f h",
                    done, rate, faces_total, failed, left, eta,
                )
        if lost:
            sleep(cfg.poll_seconds)

    pool.shutdown(wait=False, cancel_futures=True)
    log.info("stopped: %d photos analyzed, %d faces", done, faces_total)
    return 0


def sleep(seconds: float) -> None:
    end = time.monotonic() + seconds
    while running and time.monotonic() < end:
        time.sleep(min(1.0, end - time.monotonic()))


if __name__ == "__main__":
    sys.exit(main())
