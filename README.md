# BioBox Plant Vision

Plant Vision is the image-analysis component of the BioBox diploma project at HTL Shkodër Peter Mahringer. It tracks changes in a plant’s visible leaf area and colour across timestamped photographs. Each capture contributes a record to the measurement history used by the Plant Health page, the charts and the interactive Digital Twin.

## Project scope

**As of 13 December 2026, A-M1 through A-M5 are complete.** The original four objectives cover image capture, computer vision, health assessment and the Digital Twin. As these components were developed, their algorithms were also tested and refined using recorded plant images. The revised plan gives that completed work its own objective, **A-M5**, so the test methods, results and limits can be reviewed together.

**A-M6** covers the next step: matching captures from the assembled BioBox with sensor readings and tracing them through to the shared web platform. **A-M7** brings the formerly optional stress-detection work into the mandatory scope. Growth recommendations remain optional.

| ID | Objective | Status | Deliverable or acceptance criterion |
| --- | --- | --- | --- |
| A-M1 | [Image capture](docs/m1-image-capture-system.md) | Complete | Timestamped Raspberry Pi camera captures can be retrieved over SSH for local analysis. |
| A-M2 | [Computer vision](docs/m2-computer-vision-pipeline.md) | Complete | Leaf masks, visible-area measurements and colour measurements are exported per photo. |
| A-M3 | [Plant health assessment](docs/m3-plant-health-assessment.md) | Complete | The Plant Health page displays a reference-based index and five colour subscores alongside the photo. |
| A-M4 | [Digital Twin](docs/m4-digital-twin.md) | Complete | The viewer supports rotation, leaf inspection and a growth projection when sufficient comparable observations exist. |
| A-M5 | [Algorithm validation with test data](docs/m5-algorithm-validation.md) | Complete for the documented test series | Reference masks, controlled colour changes and capture intervals were used to check the analysis. |
| A-M6 | [Real-data integration](docs/m6-real-data-integration.md) | Open | Trace a capture from the assembled BioBox, its matching sensor readings and its analysis results to the shared web platform. |
| A-M7 | [Image- and sensor-based stress detection](docs/m7-stress-detection.md) | Open | Evaluate a stress warning against a documented trial using both image history and environmental readings. |
| A-O1 | [Growth recommendations](docs/o1-growth-recommendations.md) | Optional · open | Derive a recommendation for watering, lighting or temperature and show the observations that support it. |

## Validation results

| Check | Result | Interpretation |
| --- | --- | --- |
| Leaf segmentation | Mean intersection over union (IoU) of **90.65%** across ten basil photos. Mean absolute percentage error in visible leaf area was **9.34%**. | IoU measures pixel overlap with the reference mask. Area error measures the difference in pixel counts. The area error met the pilot target of under 15%. |
| Health score comparison | Across eight scored photos in an earlier run, mean absolute differences were **1.9 points** for the raw score and **2.1 points** for the displayed score on a 100-point scale. | The visual AI estimates were made with access to the program scores. These figures describe agreement within that comparison. Independent biological validation remains open. |
| Growth-rate calculation | A **5.32%** drop in visible leaf pixels over roughly eight minutes extrapolated to **−926% per day**. | This historical example showed how short intervals amplify measurement differences. Growth comparisons therefore account for elapsed time, camera view and mask quality. |

In the basil series recorded from **16 January to 8 February 2025**, all ten photos yielded a visible-area measurement, rising from about 109,000 to 340,000 pixels. The first photo established the health reference. The other nine received scores, ending at **99.8/100**. A high score indicates that the measured leaf appearance stayed close to the reference.

## Run locally

From the repository root in PowerShell, create a Python environment and install the image-processing dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install opencv-contrib-python numpy matplotlib Pillow
```

Place timestamped photos of the same plant and camera view in `images/`. Run the analysis with:

```powershell
.\.venv\Scripts\python.exe computer_vision_pipeline.py
```

To retrieve completed Raspberry Pi captures over the configured SSH connection before analysis, add `--sync`. If retrieval fails, the pipeline continues with available local photos. Scheduled capture runs on the Pi. Running the analysis on the workstation updates the measurement files and browser-view data.

## Results and browser views

| Path | Purpose |
| --- | --- |
| `results/results.csv` | Semicolon-delimited measurement history for inspection in a spreadsheet. |
| `results/results.json` | Structured records with capture identity, measurements, health status and reasons for unavailable values. |
| `results/masks/` and `results/overlays/` | Segmentation outputs for checking which pixels contributed to a measurement. |
| `plant_health/plant_health.html` | Original photo, health index, five subscores and measured leaf colours. |
| `charts/charts.html` | Four charts covering visible area, leaf colour, the health index and its subscores over time. |
| `digital_twin/digital_twin.html` | Interactive plant model with an estimated leaf count and a time slider. |

Visible area is measured in image pixels. Conversion to cm² requires a verified scale at leaf height. The Digital Twin estimates hidden geometry from the available views, and the time slider displays a model projection. These distinctions matter when comparing the output with measurements from the physical BioBox.
