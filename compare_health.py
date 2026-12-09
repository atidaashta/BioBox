"""Generate tests/health_comparison.csv from a fresh BioBox test run.

Place this file beside compare_labels.py and run: python compare_health.py
The reviewed observations and previous run are embedded for the ten basil photos.
New photos receive calculated results with their review fields left empty.
"""
import csv
import hashlib
import json
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "tests"
PHOTO_TYPES = {".webp", ".png", ".jpg", ".jpeg", ".tif", ".tiff"}


class Review(NamedTuple):
    photo: str
    visual_label: str
    observation: str
    reference: str
    previous_raw: float | None
    previous_score: float | None
    visual_estimate: int | None


# Visual estimates are retrospective colour-change ratings from the AI review.
# Indexed by the original image bytes so a renamed download keeps its review.
# Previous scores come from the documented BioBox run, not a biological measurement.
REVIEWS = {
    "b7923e589286d4475082ee9e8390ea2a729a3e864c12f8fabc95a49b5f4e5cc2": Review(
        "basil03_20250116T120005Z.webp",
        "Kompakter, grüner Bestand",
        "Die jungen Triebe stehen dicht über dem Topfrand. Die oberen Blätter wirken hellgrün. Eine größere braune Blattfläche ist nicht erkennbar.",
        "basil03_20250116T120005Z.webp",
        None, None, None,
    ),
    "26eb566b6662fe696ee85c810387a5d0abaef8aa24c499ca0fc86e26c83b0a89": Review(
        "basil03_20250119T120005Z.webp",
        "Grüne Triebspitzen bei dunklerem Bild",
        "Vor der grauen Wand heben sich mehrere aufrechte Triebe ab. Die Blattflächen wirken dunkler als am 16. Januar. Auch Wand und Topf sind dunkler abgebildet.",
        "basil03_20250116T120005Z.webp",
        99.4, 99.4, 100,
    ),
    "61743a8694fd6bfeaed77741f95c4075880ecd2e15dcf5e053921cef89eacfd9": Review(
        "basil03_20250121T120005Z.webp",
        "Höhere Triebe, dichteres Blattwerk",
        "Links und in der Mitte sind mehrere Blattpaare übereinander sichtbar. Die Spitzen stehen aufrecht. Im unteren Bestand liegen viele Blätter im Schatten.",
        "basil03_20250116T120005Z.webp",
        99.9, 99.7, 100,
    ),
    "3a878973aebd55a6a0e9ac57bea70f6669f1c80fcdd2679af56f933efb0d4459": Review(
        "basil03_20250124T120005Z.webp",
        "Einzelne Blätter hängen über den Rand",
        "Vorne links reichen mehrere Blätter unter den Topfrand. Das längste zeigt nach unten. Die höheren Triebe stehen aufrecht und tragen überwiegend grüne Blätter.",
        "basil03_20250124T120005Z.webp",
        None, None, None,
    ),
    "d240994a0de58478877af120c0f1aefa02dc5327630a44d72a128b32ac74bd43": Review(
        "basil03_20250126T120004Z.webp",
        "Helle obere Triebe, einzelnes Randblatt",
        "Die oberen Blattpaare erscheinen hellgrün vor der hellen Wand. Am rechten Topfrand biegt sich ein einzelnes Blatt nach unten.",
        "basil03_20250124T120005Z.webp",
        99.8, 99.8, 100,
    ),
    "8467618302bc20670d9df2cf6bb8f4ef58690c228ab5d5d496bf5220b45ccf2d": Review(
        "basil03_20250129T120003Z.webp",
        "Grüne Krone bei dunkler Aufnahme",
        "Mehrere hohe Triebe sind an ihren Blattpaaren zu erkennen. Der untere Bestand liegt im Schatten. Das Bild ist insgesamt dunkler als am 26. Januar.",
        "basil03_20250124T120005Z.webp",
        99.8, 99.8, 100,
    ),
    "aabeafb4389a9839e6effd824bf5c06fd378d92c5a115e4629920fc9e90b71fd": Review(
        "basil03_20250131T120005Z.webp",
        "Einzelne gelbgrüne untere Blätter",
        "Unter den grünen Triebspitzen fallen vorne links und rechts am Topfrand einzelne gelbgrüne Blätter auf. Der größte Teil der sichtbaren Krone erscheint weiterhin grün.",
        "basil03_20250124T120005Z.webp",
        95.7, 97.6, 95,
    ),
    "09a82c135c714843ccf10d57e4d38b02e5d708bda10b4a622e425325bed89254": Review(
        "basil03_20250203T120005Z.webp",
        "Untere Blätter stärker nach unten gebogen",
        "Vorne in der Mitte und rechts reichen mehrere hellere, gebogene Blätter bis an den Topfrand. Im oberen Bestand bleiben aufrechte grüne Triebspitzen erkennbar.",
        "basil03_20250116T120005Z.webp",
        98.9, 98.9, 95,
    ),
    "2eed337833605e6a93b98e60e2eef8c8922137ae9751306fb2a814ee7c9e6ce4": Review(
        "basil03_20250205T120005Z.webp",
        "Breiter Bestand mit lokalen helleren Stellen",
        "Die äußeren Triebe reichen seitlich weit über den Topf hinaus. Rechts unten fallen einzelne gelbgrüne Blattflächen mit dunkleren Punkten auf.",
        "basil03_20250116T120005Z.webp",
        100.0, 99.6, 95,
    ),
    "0ef47eba2a1b05c45f518ff63416d427c26ca65c47648827af0abd484590f48c": Review(
        "basil03_20250208T120005Z.webp",
        "Hängende Blätter an mehreren Randtrieben",
        "Links und rechts zeigen mehrere äußere Blätter nach unten. Am vorderen rechten Topfrand ist eine kleine bräunliche Stelle sichtbar. Die oberen Triebe sind weiterhin überwiegend grün.",
        "basil03_20250116T120005Z.webp",
        99.3, 99.4, 95,
    ),
}


def compare_record(record, digest):
    image = record["image"]
    health = record["health_assessment"]
    analysis = record["analysis"]
    review = REVIEWS.get(digest)
    reference = REVIEWS.get(analysis.get("reference_sha256"))
    raw = health.get("health_score_raw")
    score = health.get("health_score")
    raw_delta = score_delta = None

    if review is None:
        comparison = "no_previous_review"
    elif reference is None or reference.photo != review.reference:
        comparison = "different_reference"
    elif review.previous_score is None:
        comparison = "reference_photo" if analysis.get("is_reference") else "reference_status_changed"
    elif raw is None or score is None:
        comparison = "score_unavailable"
    else:
        raw_delta = round(raw - review.previous_raw, 2)
        score_delta = round(score - review.previous_score, 2)
        comparison = "unchanged" if raw_delta == score_delta == 0 else "score_changed"

    estimate = review.visual_estimate if review else None
    same_reference = review and reference and reference.photo == review.reference
    raw_error = display_error = None
    if estimate is not None and same_reference and not analysis.get("is_reference"):
        if raw is not None:
            raw_error = round(abs(raw - estimate), 2)
        if score is not None:
            display_error = round(abs(score - estimate), 2)

    return {
        "photo": image["file_name"],
        "captured_at": image.get("captured_at"),
        "visual_label_de": review.visual_label if review else "",
        "visual_observation_de": review.observation if review else "",
        "reference_photo": analysis.get("reference_file"),
        "health_score_raw": raw,
        "health_score": score,
        "health_category": health.get("health_category"),
        "health_status": health.get("health_status"),
        "visual_estimate": estimate,
        "visual_raw_abs_error": raw_error,
        "visual_display_abs_error": display_error,
        "previous_raw": review.previous_raw if review else None,
        "previous_score": review.previous_score if review else None,
        "raw_difference_points": raw_delta,
        "score_difference_points": score_delta,
        "comparison_with_previous_run": comparison,
    }


def save_report(rows, target):
    # Replace the previous report only after the new CSV is completely written.
    tmp = None
    try:
        with NamedTemporaryFile("w", dir=target.parent, delete=False, newline="",
                                encoding="utf-8-sig") as stream:
            tmp = Path(stream.name)
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]), delimiter=";")
            writer.writeheader()
            writer.writerows(rows)
        tmp.replace(target)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def main():
    from computer_vision_pipeline import run_local_analysis

    photos = sorted(p for p in (DATA / "images").iterdir()
                    if p.is_file() and p.suffix.lower() in PHOTO_TYPES)
    if not photos:
        raise ValueError(f"No test photos found in {DATA / 'images'}.")

    with TemporaryDirectory(prefix="biobox-health-") as work:
        results = Path(work) / "results"
        # Score one chronological series with its own references and history.
        run_local_analysis(photos, results, independent_images=False, new_reference=True)
        records = json.loads((results / "results.json").read_text(encoding="utf-8-sig"))

    by_name = {r["image"]["file_name"]: r for r in records}
    if len(records) != len(photos) or set(by_name) != {p.name for p in photos}:
        raise ValueError("The pipeline output does not match the test photo set.")
    rows = []
    for photo in photos:
        digest = hashlib.sha256(photo.read_bytes()).hexdigest()
        record = by_name[photo.name]
        if record["image"].get("checksum_sha256") != digest:
            raise ValueError(f"The image checksum differs for {photo.name}.")
        rows.append(compare_record(record, digest))
    rows.sort(key=lambda row: (row["captured_at"] or "", row["photo"]))
    target = DATA / "health_comparison.csv"
    save_report(rows, target)
    scored = sum(row["health_score"] is not None for row in rows)
    for label, field in (("Raw", "visual_raw_abs_error"), ("Dashboard", "visual_display_abs_error")):
        errors = [row[field] for row in rows if row[field] is not None]
        if errors:
            print(f"{label} vs visual estimate: mean absolute error "
                  f"{sum(errors) / len(errors):.3f} points ({len(errors)} photos)")
    print(f"{len(rows)} photos | {scored} health scores | {target}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ImportError, ValueError, KeyError) as error:
        sys.exit(f"Health comparison stopped: {error}")
