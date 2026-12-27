"""Face detection (SCRFD) and face descriptors (ArcFace) with the InsightFace
model packs on onnxruntime, on the CPU.

The pre- and post-processing follow insightface's model_zoo (scrfd.py,
arcface_onnx.py, utils/face_align.py), so the descriptors are the same as
insightface's; the insightface package itself is not needed.
"""

import os
from dataclasses import dataclass

import cv2
import numpy as np
import onnx
import onnxruntime as ort

MODEL_FILES = {
    "buffalo_l": ("det_10g.onnx", "w600k_r50.onnx"),
    "buffalo_s": ("det_500m.onnx", "w600k_mbf.onnx"),
}

# where ArcFace expects the eyes, the nose and the mouth corners in its
# 112x112 input
ARCFACE_DST = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)


@dataclass
class Face:
    # left, top, right, bottom in pixels of the image analyzed
    box: np.ndarray
    score: float
    # the five landmarks: eyes, nose, mouth corners
    kps: np.ndarray
    embedding: np.ndarray | None = None


def _session(path: str, threads: int) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    # the ArcFace models declare a batch of 1 but take any: no warning per photo
    options.log_severity_level = 3
    return ort.InferenceSession(path, sess_options=options, providers=["CPUExecutionProvider"])


def _distance2bbox(points, distance):
    return np.stack(
        [
            points[:, 0] - distance[:, 0],
            points[:, 1] - distance[:, 1],
            points[:, 0] + distance[:, 2],
            points[:, 1] + distance[:, 3],
        ],
        axis=-1,
    )


def _distance2kps(points, distance):
    preds = []
    for i in range(0, distance.shape[1], 2):
        preds.append(points[:, i % 2] + distance[:, i])
        preds.append(points[:, i % 2 + 1] + distance[:, i + 1])
    return np.stack(preds, axis=-1)


def _nms(dets: np.ndarray, threshold: float) -> list[int]:
    x1, y1, x2, y2, scores = dets[:, 0], dets[:, 1], dets[:, 2], dets[:, 3], dets[:, 4]
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep = []
    while order.size > 0:
        i = order[0]
        keep.append(int(i))
        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        w = np.maximum(0.0, xx2 - xx1 + 1)
        h = np.maximum(0.0, yy2 - yy1 + 1)
        inter = w * h
        overlap = inter / (areas[i] + areas[order[1:]] - inter)
        order = order[np.where(overlap <= threshold)[0] + 1]
    return keep


class Detector:
    """SCRFD: finds faces and their five landmarks."""

    def __init__(self, path: str, threads: int, size: int):
        self.session = _session(path, threads)
        self.input_name = self.session.get_inputs()[0].name
        self.output_names = [o.name for o in self.session.get_outputs()]
        shape = self.session.get_inputs()[0].shape
        # models with a fixed input size can only take that
        if isinstance(shape[2], int) and isinstance(shape[3], int):
            self.size = (shape[3], shape[2])
        else:
            self.size = (size, size)
        outputs = len(self.output_names)
        if outputs not in (6, 9, 10, 15):
            raise ValueError(f"unexpected SCRFD model with {outputs} outputs")
        self.fmc = 3 if outputs in (6, 9) else 5
        self.strides = [8, 16, 32] if self.fmc == 3 else [8, 16, 32, 64, 128]
        self.anchors = 2 if self.fmc == 3 else 1
        self.use_kps = outputs in (9, 15)
        if not self.use_kps:
            raise ValueError("the SCRFD model has no landmarks")
        self._centers = {}

    def _anchor_centers(self, height, width, stride):
        key = (height, width, stride)
        if key not in self._centers:
            centers = np.stack(np.mgrid[:height, :width][::-1], axis=-1).astype(np.float32)
            centers = (centers * stride).reshape((-1, 2))
            if self.anchors > 1:
                centers = np.stack([centers] * self.anchors, axis=1).reshape((-1, 2))
            self._centers[key] = centers
        return self._centers[key]

    def detect(self, img: np.ndarray, threshold: float, nms_threshold: float = 0.4) -> list[Face]:
        """Finds the faces in a BGR image."""
        width, height = self.size
        im_ratio = img.shape[0] / img.shape[1]
        if im_ratio > height / width:
            new_height = height
            new_width = int(new_height / im_ratio)
        else:
            new_width = width
            new_height = int(new_width * im_ratio)
        scale = new_height / img.shape[0]
        det_img = np.zeros((height, width, 3), dtype=np.uint8)
        det_img[:new_height, :new_width, :] = cv2.resize(img, (new_width, new_height))

        blob = cv2.dnn.blobFromImage(det_img, 1.0 / 128.0, (width, height), (127.5, 127.5, 127.5), swapRB=True)
        outs = self.session.run(self.output_names, {self.input_name: blob})

        scores_list, boxes_list, kps_list = [], [], []
        for idx, stride in enumerate(self.strides):
            scores = outs[idx]
            box_preds = outs[idx + self.fmc]
            kps_preds = outs[idx + self.fmc * 2]
            if scores.ndim == 3:
                scores, box_preds, kps_preds = scores[0], box_preds[0], kps_preds[0]
            box_preds = box_preds * stride
            kps_preds = kps_preds * stride
            centers = self._anchor_centers(height // stride, width // stride, stride)
            positive = np.where(scores >= threshold)[0]
            if positive.size == 0:
                continue
            scores_list.append(scores[positive])
            boxes_list.append(_distance2bbox(centers, box_preds)[positive])
            kps = _distance2kps(centers, kps_preds)
            kps_list.append(kps.reshape((kps.shape[0], -1, 2))[positive])

        if not scores_list:
            return []
        scores = np.vstack(scores_list).ravel()
        boxes = np.vstack(boxes_list) / scale
        kpss = np.vstack(kps_list) / scale
        order = scores.argsort()[::-1]
        dets = np.hstack((boxes, scores[:, None])).astype(np.float32)[order]
        kpss = kpss[order]
        keep = _nms(dets, nms_threshold)
        return [Face(box=dets[i, :4], score=float(dets[i, 4]), kps=kpss[i]) for i in keep]


def _umeyama(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """The similarity transform from src to dst, as skimage's
    SimilarityTransform.estimate computes it."""
    num, dim = src.shape
    src_mean = src.mean(axis=0)
    dst_mean = dst.mean(axis=0)
    src_demean = src - src_mean
    dst_demean = dst - dst_mean
    a = dst_demean.T @ src_demean / num
    d = np.ones((dim,), dtype=np.float64)
    if np.linalg.det(a) < 0:
        d[dim - 1] = -1
    t = np.eye(dim + 1, dtype=np.float64)
    u, s, v = np.linalg.svd(a)
    rank = np.linalg.matrix_rank(a)
    if rank == 0:
        return t * np.nan
    if rank == dim - 1:
        if np.linalg.det(u) * np.linalg.det(v) > 0:
            t[:dim, :dim] = u @ v
        else:
            saved = d[dim - 1]
            d[dim - 1] = -1
            t[:dim, :dim] = u @ np.diag(d) @ v
            d[dim - 1] = saved
    else:
        t[:dim, :dim] = u @ np.diag(d) @ v
    scale = 1.0 / src_demean.var(axis=0).sum() * (s @ d)
    t[:dim, dim] = dst_mean - scale * (t[:dim, :dim] @ src_mean.T)
    t[:dim, :dim] *= scale
    return t


def norm_crop(img: np.ndarray, kps: np.ndarray) -> np.ndarray:
    """The face turned and scaled to ArcFace's 112x112 input."""
    m = _umeyama(kps.astype(np.float64), ARCFACE_DST.astype(np.float64))[0:2, :]
    return cv2.warpAffine(img, m, (112, 112), borderValue=0.0)


class Recognizer:
    """ArcFace: a descriptor of 512 numbers per face."""

    def __init__(self, path: str, threads: int):
        # models converted from mxnet normalize in the graph themselves
        graph = onnx.load(path).graph
        find_sub = find_mul = False
        for node in graph.node[:8]:
            if node.name.startswith("Sub") or node.name.startswith("_minus"):
                find_sub = True
            if node.name.startswith("Mul") or node.name.startswith("_mul"):
                find_mul = True
        if find_sub and find_mul:
            self.mean, self.std = 0.0, 1.0
        else:
            self.mean, self.std = 127.5, 127.5
        del graph

        self.session = _session(path, threads)
        inp = self.session.get_inputs()[0]
        self.input_name = inp.name
        self.output_name = self.session.get_outputs()[0].name
        self.batch = None if not isinstance(inp.shape[0], int) else inp.shape[0]

    def embed(self, img: np.ndarray, faces: list[Face]) -> None:
        """Sets the descriptor of each face, of length 1."""
        if not faces:
            return
        crops = [norm_crop(img, f.kps) for f in faces]
        chunk = len(crops) if self.batch is None else self.batch
        embeddings = []
        for start in range(0, len(crops), chunk):
            blob = cv2.dnn.blobFromImages(
                crops[start : start + chunk], 1.0 / self.std, (112, 112), (self.mean, self.mean, self.mean), swapRB=True
            )
            embeddings.append(self.session.run([self.output_name], {self.input_name: blob})[0])
        embeddings = np.vstack(embeddings).astype(np.float32)
        embeddings /= np.linalg.norm(embeddings, axis=1, keepdims=True)
        for face, embedding in zip(faces, embeddings):
            face.embedding = embedding


class FaceAnalyzer:
    def __init__(self, models_dir: str, model: str, threads: int, det_size: int):
        if model not in MODEL_FILES:
            raise ValueError(f"unknown model {model!r}, known: {', '.join(MODEL_FILES)}")
        det_file, rec_file = MODEL_FILES[model]
        self.model = model
        self.detector = Detector(os.path.join(models_dir, model, det_file), threads, det_size)
        self.recognizer = Recognizer(os.path.join(models_dir, model, rec_file), threads)

    def analyze(self, img: np.ndarray, threshold: float, min_face: float) -> list[Face]:
        faces = [
            f for f in self.detector.detect(img, threshold) if f.box[2] - f.box[0] >= min_face and f.box[3] - f.box[1] >= min_face
        ]
        self.recognizer.embed(img, faces)
        return faces
