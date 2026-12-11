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


if __name__ == "__main__":
    print(get_telemetry())