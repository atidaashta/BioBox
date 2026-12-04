"""Compare visible-leaf labels with BioBox's automatic masks."""
import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path
from statistics import mean
from tempfile import NamedTemporaryFile, TemporaryDirectory

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "images_labeled"
PHOTO_TYPES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def binary_mask(path, size):
    with Image.open(path) as image:
        if image.size != size:
            raise ValueError(f"Wrong dimensions in {path.name}: {image.size}, expected {size}")
        values = np.asarray(image.convert("L"))
    if not (np.isin(values, [0, 255]).all() or np.isin(values, [0, 1]).all()):
        raise ValueError(f"{path.name} must be a binary mask.")
    return values != 0


def compare_pair(photo, label_path, detected_path):
    with Image.open(photo) as image:
        size = ImageOps.exif_transpose(image).size
    label = binary_mask(label_path, size)
    detected = binary_mask(detected_path, size)
    reference_px, detected_px = int(label.sum()), int(detected.sum())
    overlap = int((label & detected).sum())
    union = reference_px + detected_px - overlap
    error = abs(detected_px - reference_px)
    return {
        "photo": photo.name, "label_px": reference_px, "detected_px": detected_px,
        "missed_px": reference_px - overlap, "extra_px": detected_px - overlap,
        "abs_error_px": error,
        "area_error_pct": 100 * error / reference_px if reference_px else None,
        "iou_pct": 100 * overlap / union if union else 100.0,
    }


def collect(photos, results):
    records = json.loads((results / "results.json").read_text(encoding="utf-8-sig"))
    masks = {}
    for path in (results / "masks").glob("*_mask.png"):
        match = re.fullmatch(r"(?:[0-9]{5,}_)?(.+)_mask", path.stem)
        if match:
            masks.setdefault(match[1], []).append(path)

    rows = []
    for photo in photos:
        digest = hashlib.sha256(photo.read_bytes()).hexdigest()
        records_for_photo = [r for r in records if r["image"]["file_name"] == photo.name
                             and r["image"].get("checksum_sha256") == digest]
        candidates = masks.get(photo.stem, [])
        if len(records_for_photo) != 1 or len(candidates) != 1:
            raise ValueError(f"No unique saved detection for {photo.name}. Run without --results.")
        record = records_for_photo[0]
        info = record["analysis"]
        if info.get("mask_source") != "automatic" or info.get("lens_corrected") is not False:
            raise ValueError(f"{photo.name} needs an automatic mask in original image coordinates.")
        row = compare_pair(photo, DATA / "labels" / (photo.stem + "_label.png"), candidates[0])
        if row["detected_px"] != record["image_measurements"].get("plant_pixels"):
            raise ValueError(f"Saved mask and recorded pixel count disagree for {photo.name}.")
        rows.append(row)
    return rows


def save_report(rows, target):
    with NamedTemporaryFile("w", dir=target.parent, delete=False, newline="",
                            encoding="utf-8-sig") as output:
        tmp = Path(output.name)
        try:
            writer = csv.DictWriter(output, fieldnames=list(rows[0]), delimiter=";")
            writer.writeheader()
            for row in rows:
                writer.writerow({k: round(v, 4) if isinstance(v, float) else v for k, v in row.items()})
        except BaseException:
            output.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    errors = [r["area_error_pct"] for r in rows if r["area_error_pct"] is not None]
    print(f"{len(rows)} photos | mean absolute area error: {mean(r['abs_error_px'] for r in rows):.1f} px")
    if errors:
        print(f"Mean absolute percentage error: {mean(errors):.2f}% ({len(errors)} nonempty labels)")
    print(f"Mean mask overlap (IoU): {mean(r['iou_pct'] for r in rows):.2f}%")
    print(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, help="Read a previously saved BioBox results directory.")
    args = parser.parse_args()
    photos = sorted(p for p in (DATA / "images").iterdir() if p.is_file() and p.suffix.lower() in PHOTO_TYPES)
    stems = {p.stem for p in photos}
    labels = {p.name.removesuffix("_label.png") for p in (DATA / "labels").glob("*_label.png")}
    if not photos or len(stems) != len(photos) or stems != labels:
        raise ValueError("Each photo needs a unique stem and exactly one matching _label.png in labels/.")
    if args.results:
        rows = collect(photos, args.results)
    else:
        from computer_vision_pipeline import run_local_analysis
        with TemporaryDirectory(prefix="biobox-validation-") as work:
            results = Path(work) / "results"
            run_local_analysis(photos, results, independent_images=True)
            rows = collect(photos, results)
    save_report(rows, DATA / "comparison.csv")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ImportError, ValueError, KeyError) as error:
        sys.exit(f"Comparison stopped: {error}")
