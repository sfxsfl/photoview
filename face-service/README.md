# Photoview Face Service (InsightFace, CPU)

Ein eigener Container, der Gesichter in den Fotos findet und an Photoview
meldet. Photoview selbst rechnet dann keine Gesichtserkennung mehr; es ordnet
nur die gemeldeten Gesichter Personen zu. Namen vergibst du wie gewohnt in
Photoview.

- **Modelle:** InsightFace *buffalo_l* (SCRFD-10G + ArcFace R50, genau) oder
  *buffalo_s* (SCRFD-500M + MobileFaceNet, etwa 10-mal schneller), auf der CPU
  mit onnxruntime. Keine GPU nötig.
- **Lizenz:** Der Code von InsightFace ist MIT-lizenziert, die trainierten
  Modelle sind nur für **nicht-kommerzielle** Nutzung freigegeben.

## So arbeitet es

1. Der Container fragt Photoview nach Fotos, die noch nicht analysiert sind
   (`GET /api/faces/queue`). Fotos mit benannten Personen kommen zuerst.
2. Er liest das Original direkt aus dem Fotoordner (nur lesend). Kann er es
   nicht lesen (z. B. RAW), holt er sich das Bild von Photoview.
3. Er findet die Gesichter und berechnet je Gesicht 512 Merkmale.
4. Er schickt Rahmen und Merkmale an Photoview (`POST /api/faces/result`).
   Photoview vergleicht sie mit den bekannten Gesichtern:
   - Ein Gesicht an der Stelle eines benannten Gesichts behält den Namen.
   - Ähnliche Gesichter kommen zur passenden Person.
   - Neue Gesichter werden eine neue, unbenannte Person.
   - „Kein Gesicht“-Markierungen und „Ist nicht X“ bleiben erhalten.
5. Sind alle Fotos fertig, fragt er jede Minute nach neuen Fotos, die Photoview
   beim Scannen gefunden hat.

Ein Training braucht es nicht: ArcFace erkennt jedes Gesicht ohne Anlernen.
Sobald du in Photoview einen Namen vergibst oder ein Gesicht zuordnest, nutzt
Photoview diese Gesichter sofort zum Vergleich mit neuen Fotos.

## Installation auf TrueNAS

1. **Image laden** (auf TrueNAS, als root):
   `docker load -i photoview-faces.tar.gz`
2. **Schlüssel erzeugen:** `openssl rand -hex 32`
3. **Photoview-App bearbeiten**, zwei Umgebungsvariablen ergänzen und die App
   neu starten:
   - `PHOTOVIEW_FACE_ENGINE` = `external`
   - `PHOTOVIEW_FACE_API_KEY` = der Schlüssel
4. **Neue Custom App** „photoview-faces“ anlegen, z. B. mit
   [docker-compose.example.yml](docker-compose.example.yml):
   - Image `photoview-faces:latest`
   - Ordner `/mnt/sfl_3TB/LxSMB/Bilder` nur lesend einbinden
   - Umgebungsvariablen wie unten
5. Im Log der App siehst du den Fortschritt, etwa jede Minute:
   `1200 photos analyzed (2.9/s), 1850 faces, 3 unreadable; about 68800 left, 6.6 h`

Der Container läuft als Benutzer 999, wie Photoview. Er braucht nur
Lesezugriff auf die Fotos.

## Einstellungen in Photoview

Unter **Einstellungen → Externe Gesichtserkennung** (als Admin) siehst du:

- **Status:** ob der Container läuft und wann er zuletzt gefragt hat
- **Fortschritt:** analysierte und wartende Fotos, Tempo, verbleibende Zeit
- **Nicht lesbare Fotos:** Pfad und Grund, mit einem Button zum erneuten Versuch
- **Pause/Weiter**

Dort stellst du auch ein, ohne den Container neu zu starten:

- **Modell:** buffalo_l oder buffalo_s
- **Sicherheit der Gesichtssuche** und **kleinstes Gesicht**
- **Ähnlichkeit** für Personen mit und ohne Namen

Der Container übernimmt Änderungen bei seiner nächsten Anfrage. Die Werte aus
Photoview gelten vor `FACE_MODEL`, `DET_THRESHOLD` und `MIN_FACE`.

## Umgebungsvariablen

| Variable | Standard | Bedeutung |
|---|---|---|
| `PHOTOVIEW_API_URL` | `http://photoview/api` | Photoviews API aus Sicht des Containers, mit `/api` |
| `PHOTOVIEW_FACE_API_KEY` | – | derselbe Schlüssel wie bei Photoview (Pflicht) |
| `PATH_MAP` | – | `Photoview-Pfad=Container-Pfad`, mehrere mit `;` getrennt |
| `FACE_MODEL` | `buffalo_l` | nur bis Photoview ein Modell vorgibt |
| `WORKERS` | halbe Anzahl CPU-Threads, max. 8 | Fotos gleichzeitig |
| `THREADS` | `1` | Threads je Foto; 1 ist auf der CPU am schnellsten |
| `BATCH` | `32` | Fotos je Abfrage an Photoview |
| `POLL_SECONDS` | `60` | Pause, wenn nichts zu tun ist |
| `DET_SIZE` | `640` | Bildgröße für die Gesichtssuche |
| `DET_THRESHOLD` | `0.5` | Mindest-Sicherheit für ein Gesicht (0–1); höher = weniger Fehlalarme |
| `MIN_FACE` | `24` | kleinste Gesichtsbreite in Pixeln (bei `ANALYZE_SIZE`) |
| `ANALYZE_SIZE` | `1600` | das Foto wird auf diese Kantenlänge verkleinert |
| `LOG_LEVEL` | `INFO` | `DEBUG` zeigt jedes Foto |

**PATH_MAP:** Photoview kennt die Fotos unter dem Pfad, unter dem sie in
*seinem* Container eingebunden sind, z. B. `/photos/Stefan/…`. Den Pfad siehst
du in Photoview unter „Details anzeigen“. Ist er dort
`/photos/…` und bindest du hier `/mnt/sfl_3TB/LxSMB/Bilder` ein, gilt
`PATH_MAP=/photos=/mnt/sfl_3TB/LxSMB/Bilder`. Bindest du den Ordner in beiden
Containern unter demselben Pfad ein, bleibt `PATH_MAP` leer.

**Modell wechseln** (in den Photoview-Einstellungen): Die Merkmale von buffalo_l und buffalo_s sind nicht
vergleichbar. Nach einem Wechsel analysiert der Container alle Fotos neu;
die Namen bleiben über die Lage der Gesichter erhalten.

**Alles neu analysieren:** In Photoview unter Einstellungen
„Gesichtserkennung neu aufbauen“. Mit dem externen Dienst stellt das nur
alle Fotos wieder in die Warteschlange.

## Schnittstelle

Alle Aufrufe brauchen den Header `Authorization: Bearer <Schlüssel>`.

| Aufruf | Antwort |
|---|---|
| `GET /api/faces/status` | `{model, photos, analyzed, failed, pending, faces, perMinute}` |
| `GET /api/faces/queue?limit=32` | `{items: [{id, path, rotation}], pending, config: {model, det_threshold, min_face, paused}}` |
| `GET /api/faces/image/{id}` | das Bild des Fotos, so gedreht wie in Photoview |
| `POST /api/faces/result` | `{id, model, source: "original"\|"photoview", faces: [{box: [l,t,r,b] relativ, score, size, embedding: [512]}]}` oder `{id, model, error}` |

## Bauen

```sh
docker build -t photoview-faces:latest face-service
docker save photoview-faces:latest | gzip -1 > photoview-faces.tar.gz
```
