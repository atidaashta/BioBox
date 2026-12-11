import requests
from pathlib import Path
import mimetypes
import json

BASE_URL = "http://100.96.182.81:5173/api/v1"
DEVICE_ID = "biobox-sim-01"


def get_telemetry():
    response = requests.get(
        f"{BASE_URL}/telemetry",
        timeout=10
    )

    response.raise_for_status()
    return response.json()


def upload_image(image_path, captured_at):
    image_path = Path(image_path)
    mime_type = mimetypes.guess_type(image_path.name)[0]

    with open(image_path, "rb") as image:
        response = requests.post(
            f"{BASE_URL}/images",
            files={
                "image": (image_path.name, image, mime_type)
            },
            data={
                "device_id": DEVICE_ID,
                "captured_at": captured_at
            },
            timeout=120
        )

    response.raise_for_status()
    return response.json()


def send_vision_analysis(data):
    response = requests.post(
        f"{BASE_URL}/vision-analysis",
        json=data,
        timeout=30
    )

    response.raise_for_status()
    return response.json()


def send_health_reference(data):
    response = requests.post(
        f"{BASE_URL}/health-reference",
        json=data,
        timeout=30
    )

    response.raise_for_status()
    return response.json()


def send_health_assessment(data):
    response = requests.post(
        f"{BASE_URL}/health-assessment",
        json=data,
        timeout=30
    )

    response.raise_for_status()
    return response.json()


# Analysierte Bilder automatisch übertragen
def upload_analyzed_images(results_path, images_dir):
    results_path = Path(results_path)
    images_dir = Path(images_dir)

    with open(results_path, "r", encoding="utf-8") as file:
        results = json.load(file)

    uploaded_images = {}

    for result in results:
        image_data = result["image"]

        file_name = image_data["file_name"]
        captured_at = image_data.get("captured_at")
        image_path = images_dir / file_name

        if not image_path.is_file():
            print(f"Bild nicht gefunden: {file_name}")
            continue

        if not captured_at:
            print(f"Aufnahmezeit fehlt: {file_name}")
            continue

        try:
            response = upload_image(image_path, captured_at)

            image_id = response["image_id"]
            uploaded_images[file_name] = image_id

            print(f"{file_name}: Bild-ID {image_id}")

        except requests.RequestException as error:
            print(f"Übertragung fehlgeschlagen: {file_name}")
            print(error)

    return uploaded_images


# Computer-Vision-Ergebnisse automatisch übertragen
def upload_vision_results(results_path, uploaded_images):
    with open(results_path, "r", encoding="utf-8") as file:
        results = json.load(file)

    successful = 0
    failed = 0

    for result in results:
        file_name = result["image"]["file_name"]

        if file_name not in uploaded_images:
            print(f"Keine Bild-ID vorhanden: {file_name}")
            failed += 1
            continue

        measurements = result.get("image_measurements")

        if not measurements:
            print(f"Keine Messwerte vorhanden: {file_name}")
            failed += 1
            continue

        image_id = uploaded_images[file_name]

        data = {
            **measurements,
            "image_id": image_id
        }

        try:
            send_vision_analysis(data)

            print(f"CV-Analyse gespeichert: {file_name} (ID {image_id})")
            successful += 1

        except requests.RequestException as error:
            print(f"CV-Übertragung fehlgeschlagen: {file_name}")
            print(error)
            failed += 1

    print(f"Erfolgreich: {successful}")
    print(f"Fehlgeschlagen: {failed}")

    return {
        "successful": successful,
        "failed": failed
    }


# Gesundheitsreferenzen automatisch übertragen
def upload_health_references(results_path, uploaded_images):
    with open(results_path, "r", encoding="utf-8") as file:
        results = json.load(file)

    results_by_name = {
        result["image"]["file_name"]: result
        for result in results
    }

    uploaded_references = {}

    for result in results:
        analysis = result.get("analysis", {})
        reference_file = analysis.get("reference_file")

        if not reference_file:
            continue

        reference_result = results_by_name.get(reference_file)

        if reference_result is None:
            print(f"Referenzergebnis fehlt: {reference_file}")
            continue

        expected_checksum = analysis.get("reference_sha256")
        actual_checksum = reference_result["image"].get("checksum_sha256")

        if expected_checksum and expected_checksum != actual_checksum:
            print(f"Referenz-Prüfsumme stimmt nicht überein: {reference_file}")
            continue

        if reference_file in uploaded_references:
            continue

        if reference_file not in uploaded_images:
            print(f"Referenzbild wurde nicht übertragen: {reference_file}")
            continue

        image_id = uploaded_images[reference_file]

        measurements = reference_result.get("image_measurements", {})

        data = {
            "device_id": DEVICE_ID,
            "first_image_id": image_id,
            "last_image_id": image_id,
            "image_count": 1,
            "ref_greenness_index": measurements.get("greenness_index"),
            "ref_saturation": measurements.get("mean_saturation"),
            "ref_hue": measurements.get("mean_hue"),
            "ref_yellow_pct": measurements.get("yellow_fraction_pct"),
            "ref_brown_pct": measurements.get("brown_fraction_pct")
        }

        if any(value is None for value in data.values()):
            print(f"Referenzwerte fehlen: {reference_file}")
            continue

        try:
            response = send_health_reference(data)

            reference_id = response["reference_id"]

            uploaded_references[reference_file] = reference_id

            print(
                f"Gesundheitsreferenz gespeichert: "
                f"{reference_file} (Referenz-ID {reference_id})"
            )

        except requests.RequestException as error:
            print(f"Referenzübertragung fehlgeschlagen: {reference_file}")
            print(error)

    return uploaded_references


# Gesundheitsbewertungen automatisch übertragen
def upload_health_assessments(
    results_path,
    uploaded_images,
    uploaded_references
):
    with open(results_path, "r", encoding="utf-8") as file:
        results = json.load(file)

    results_by_name = {
        result["image"]["file_name"]: result
        for result in results
    }

    successful = 0
    failed = 0

    for result in results:
        file_name = result["image"]["file_name"]

        assessment = result.get("health_assessment")
        analysis = result.get("analysis", {})

        if not assessment:
            print(f"Gesundheitsbewertung fehlt: {file_name}")
            failed += 1
            continue

        if file_name not in uploaded_images:
            print(f"Bild-ID fehlt: {file_name}")
            failed += 1
            continue

        reference_file = analysis.get("reference_file")

        # Referenzbild selbst als Referenz zuordnen
        if not reference_file and analysis.get("is_reference"):
            reference_file = file_name

        if reference_file not in uploaded_references:
            print(f"Gesundheitsreferenz fehlt: {file_name}")
            failed += 1
            continue

        # Prüfsumme der Referenz kontrollieren
        reference_result = results_by_name.get(reference_file)

        expected_checksum = analysis.get("reference_sha256")

        actual_checksum = (
            reference_result["image"].get("checksum_sha256")
            if reference_result else None
        )

        if expected_checksum and expected_checksum != actual_checksum:
            print(f"Falsche Gesundheitsreferenz: {file_name}")
            failed += 1
            continue

        image_id = uploaded_images[file_name]
        reference_id = uploaded_references[reference_file]

        # Originale Gesundheitsbewertung übernehmen
        data = assessment.copy()

        data["image_id"] = image_id
        data["reference_id"] = reference_id

        try:
            response = send_health_assessment(data)

            print(
                f"Gesundheitsbewertung gespeichert: {file_name}"
                f" | Bild-ID: {image_id}"
                f" | Referenz-ID: {reference_id}"
                f" | Health Score: {data.get('health_score')}"
                f" | Assessment-ID: {response['assessment_id']}"
            )

            successful += 1

        except requests.RequestException as error:
            print(f"Health-Übertragung fehlgeschlagen: {file_name}")
            print(error)

            if error.response is not None:
                print(error.response.text)

            failed += 1

    print(f"Erfolgreich: {successful}")
    print(f"Fehlgeschlagen: {failed}")

    return {
        "successful": successful,
        "failed": failed
    }


if __name__ == "__main__":
    print(get_telemetry())