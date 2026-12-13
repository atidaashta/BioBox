# BioBox: Plant Health Assessment

**A-M3 · Scoring version 5.0.0** | Implementation: [health_assessment.py](../health_assessment.py) | Revised 22 November 2026

The health score measures change relative to a reference photograph of the same plant. It ranges from 0 to 100. A stable plant can remain near 100 even if it already showed damage in the reference. The first reference establishes a baseline; it does not receive a measured health score for comparison with itself.

## Accepting a comparison

The scorer requires a usable mask, a comparable camera view and enough foliage under verified lighting. It compares brightness-normalised colour profiles rather than using mean image brightness as a health signal. Raw RGB measurements remain available separately in the results.

The mask edges are eroded before colour sampling. Each mask core must contain at least 100 working pixels. When only part of the lighting comparison is reliable, the scorer restricts both samples to matching positions: at least 120 pixels and 24% of the smaller core must remain. If the comparison fails, the export gives a reason rather than assigning zero.

## Scoring one photo

| Subscore | Evidence | Weight |
|---|---|---:|
| Green | Shift in the leaf colour profile away from the reference’s green dominance | 30% |
| Yellow | Increase in warm or yellow tissue, including verified local changes | 26% |
| Brown | Increase in brown tissue, including verified local changes | 26% |
| Saturation | Absolute change in the leaf saturation profile | 8% |
| Hue | Circular hue difference, reduced when the hue signal is weak | 10% |

Each component allows for residual colour error after lighting correction. The raw score combines **73% weighted arithmetic mean and 27% weighted geometric mean**. The geometric term lets a marked deterioration in one component affect the result even if the others remain high.

## Following change over time

The temporal stage groups captures by camera reference and scoring version. It considers up to five earlier eligible observations within seven days. A single unusual value generally has less influence than a repeated change. A colour warning needs consecutive supporting observations spanning at least two hours. For a 24-hour trend, the comparison must also come from the same score mode and fall 22–26 hours earlier.

A repeated loss of visible area can lower the score when exposure, camera geometry and mask coverage are sufficiently stable. If confirmed, area contributes up to 20% of the target before temporal smoothing. Ordinary growth or a shadow in one photo is not by itself evidence of poor health.

## Reading the output

| Field | Interpretation |
|---|---|
| `health_score_raw` | Colour score for the individual photo, before temporal smoothing |
| `health_score` | Reported condition score after available temporal evidence is considered |
| `health_category` | Score bands: ≥85 very good; ≥70 good; ≥50 monitor; ≥30 significant change; below 30 critical |
| `health_status` | Reference or comparison status; explains why a score is provisional or unavailable |
| `health_warnings` | Confirmed changes such as repeated yellowing or sustained visible area loss |

Open `plant_health/plant_health.html` for the latest image and score, or `charts/charts.html` for the series. The dashboard renderer is `plant_health.js`; Python generates `plant_health.data.js` for direct local opening. The structured measurements remain in `results/results.json`. See [M2](m2-computer-vision-pipeline.md) for the CSV and JSON field mappings.

These scores describe visible changes. They cannot determine whether watering, nutrition, disease or another factor caused them.

## Project objectives (13 December 2026)

The relative colour score is tested in [A-M5](m5-algorithm-validation.md). [A-M7](m7-stress-detection.md) extends the analysis with synchronised sensor data.
