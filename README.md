# BioBox Plant Vision

BioBox Plant Vision measures the visible foliage of a plant over time from timestamped photographs. The core is a local Python and OpenCV pipeline: it segments leaf pixels, compares observations from compatible camera views and exports one measurement record per capture. Three browser views use those results to display plant condition, measurement charts and a digital twin.

Developed for the BioBox diploma project at **HTL Shkodёr Peter Mahringer**.

## Project objectives

| ID | Ziel | Stand (13.12.2026) |
|---|---|---|
| A-M1 | [Bilderfassungssystem](docs/m1-image-capture-system.md) | Kameraaufnahme und lokaler Abruf demonstriert; Endaufbau prüfen. |
| A-M2 | [Computer-Vision-Pipeline](docs/m2-computer-vision-pipeline.md) | Pilotversuch mit 10 Fotos durchgeführt. |
| A-M3 | [Gesundheitsbewertungssystem](docs/m3-plant-health-assessment.md) | Prototyp mit fünf Teilwerten und Verlaufsanzeige vorhanden. |
| A-M4 | [Digital-Twin-Modell](docs/m4-digital-twin.md) | Drehbarer Prototyp vorhanden; Prognosevalidierung offen. |
| A-M5 | [Algorithmusvalidierung mit Testdaten](docs/m5-algorithm-validation.md) | Vorhandene Tests dokumentiert; weitere unabhängige Prüfung vorgesehen. |
| A-M6 | [Integration realer Messdaten](docs/m6-real-data-integration.md) | Endintegration und Abnahmetest offen. |
| A-M7 | [Bild- und sensorbasierte Stresserkennung](docs/m7-stress-detection.md) | Bildbasierte Vorarbeit vorhanden; gemeinsamer Stressversuch offen. |
| A-O1 | [Datenbasierte Wachstumsempfehlungen](docs/o1-growth-recommendations.md) | Optional; längere gemeinsame Testreihe erforderlich. |

A-M1 to A-M7 are the mandatory objectives. A-O1 is optional. The validation results refer to their documented datasets and versions.

## Architecture

| Module | Input | Responsibility and output |
|---|---|---|
| [Image capture](image_capture.py) | Completed Raspberry Pi camera sessions | Imports JPEGs over SSH into `images/`. The hourly capture job runs on the Pi independently of the analysis computer. |
| [Computer vision](computer_vision_pipeline.py) | Local photos, optional lens profile and scale reference | Builds binary masks and review overlays, measures projected leaf area and colour, merges measurement history and updates the four charts. This is the entry point for a complete run. |
| [Health assessment](health_assessment.py) | Leaf masks, a comparable reference and lighting estimates | Scores changes in leaf colour and uses repeated observations to distinguish persistent changes from a single unusual photo. |
| [Digital twin](digital_twin.py) | Visible leaf contours, capture geometry and comparable measurement history | Prepares the latest plant model and fits a growth projection when enough observations are available. The browser handles rotation and rendering. |

## Run the pipeline

On Windows, open PowerShell in the repository root. For a first installation:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install opencv-contrib-python numpy matplotlib Pillow
```

With that Python environment active, refresh all outputs with one command:

```powershell
python computer_vision_pipeline.py --sync
```

The command retrieves completed camera photos, then analyses the local collection. If the Pi is unreachable, analysis continues with the photos already present. To work entirely offline, omit `--sync`. For an initial run without a Pi, put timestamped photos of the same plant directly in `images/`.

## Data and browser views

| Path | Contents |
|---|---|
| `results/results.json` | Structured measurement history for integration: capture identity, measurements, health assessment, geometry and reasons for unavailable fields. The pipeline writes this file locally; it does not submit records to a database. |
| `results/results.csv` | Spreadsheet view of the measurement history. The separator is a semicolon; a measured zero and an unavailable value are distinct. |
| `results/masks/`, `results/overlays/` | Binary masks used for pixel counts and purple outlines for checking segmentation against the source photo. |

After analysis, open **`digital_twin/digital_twin.html`**, **`plant_health/plant_health.html`** or **`charts/charts.html`**. Each page stays beside its CSS and JavaScript. The twin and health pages read generated display data when opened locally; the chart gallery reads four PNGs. Refresh an open tab after processing new photos.

## Measurement boundaries

- **Area** is the projected footprint of visible leaf pixels. Conversion to cm² requires a verified scale in the leaf plane. A camera move can change apparent area even when the plant has not grown.
- **Health** is relative to the plant’s own reference. A high score means the measured appearance remains close to that reference; it is not a disease diagnosis.
- **Geometry** is best constrained at the photographed angle. Other calibrated views can narrow the depth estimate. Hidden surfaces and future leaves remain model estimates.

## Technical references

[M1 · Camera setup and transfer](docs/m1-image-capture-system.md) · [M2 · Measurement fields and data formats](docs/m2-computer-vision-pipeline.md) · [M3 · Health scoring](docs/m3-plant-health-assessment.md) · [M4 · Digital twin and growth projection](docs/m4-digital-twin.md)
