import requests
from pathlib import Path
import mimetypes
import json

BASE_URL = "http://100.96.182.81:5173/api/v1"
DEVICE_ID = "biobox-sim-01"


# Verbindung überprüfen
def check_connection():
    try:
        get_telemetry()
        print("BioBox API erreichbar.")
        return True

    except requests.RequestException:
        print("BioBox API nicht erreichbar.")
        print("Die lokalen Analyseergebnisse bleiben gespeichert.")
        return False


# Sensordaten abrufen
def get_telemetry():
    response = requests.get(
        f"{BASE_URL}/telemetry",
        timeout=5
    )

    response.raise_for_status()
    return response.json()


# Bild übertragen
def upload_image(image_path, captured_at):
    image_path = Path(image_path)

    mime_type = (
        mimetypes.guess_type(image_path.name)[0]
        or "application/octet-stream"
    )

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
            timeout=(5, 120)
        )

    response.raise_for_status()
    return response.json()


# Computer-Vision-Daten übertragen
def send_vision_analysis(data):
    response = requests.post(
        f"{BASE_URL}/vision-analysis",
        json=data,
        timeout=(5, 30)
    )

    response.raise_for_status()
    return response.json()


# Gesundheitsreferenz übertragen
def send_health_reference(data):
    response = requests.post(
        f"{BASE_URL}/health-reference",
        json=data,
        timeout=(5, 30)
    )

    response.raise_for_status()
    return response.json()


# Gesundheitsbewertung übertragen
def send_health_assessment(data):
    response = requests.post(
        f"{BASE_URL}/health-assessment",
        json=data,
        timeout=(5, 30)
    )

    response.raise_for_status()
    return response.json()


# Fehlermeldung ausgeben
def print_error(error):
    print(error)

    if error.response is not None:
        print(error.response.text)


# Ergebnisse laden
def load_results(results_path):
    with open(results_path, "r", encoding="utf-8") as file:
        return json.load(file)


# Analysierte Bilder automatisch übertragen
def upload_analyzed_images(results_path, images_dir):
    images_dir = Path(images_dir)
    results = load_results(results_path)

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

        except (requests.ConnectionError, requests.Timeout):
            print("Verbindung zur BioBox API unterbrochen.")
            break

        except requests.RequestException as error:
            print(f"Bildübertragung fehlgeschlagen: {file_name}")
            print_error(error)

    return uploaded_images


# Computer-Vision-Ergebnisse automatisch übertragen
def upload_vision_results(results_path, uploaded_images):
    results = load_results(results_path)

    successful = 0

    for result in results:
        file_name = result["image"]["file_name"]

        if file_name not in uploaded_images:
            print(f"Keine Bild-ID vorhanden: {file_name}")
            continue

        measurements = result.get("image_measurements")

        if not measurements:
            print(f"Keine Messwerte vorhanden: {file_name}")
            continue

        analysis = result.get("analysis") or {}

        pixel_measurement = analysis.get("pixel_measurement") or {}

        image_id = uploaded_images[file_name]

        # Alle vorhandenen Messwerte übernehmen
        data = measurements.copy()

        data["image_id"] = image_id

        # Zusätzliche verschachtelte Messwerte übernehmen
        data["leaf_diameter_px"] = analysis.get(
            "leaf_diameter_px"
        )

        data["leaf_coverage_pct"] = pixel_measurement.get(
            "leaf_coverage_pct"
        )

        data["visible_pixel_change_per_day"] = pixel_measurement.get(
            "visible_pixel_change_per_day"
        )

        data["measurement_mode"] = analysis.get(
            "measurement_mode"
        )

        data["scale_status"] = analysis.get(
            "scale_status"
        )

        data["lens_corrected"] = analysis.get(
            "lens_corrected"
        )

        try:
            response = send_vision_analysis(data)

            print(
                f"CV-Analyse gespeichert: {file_name}"
                f" | Bild-ID: {image_id}"
                f" | Pflanzenpixel: {data.get('plant_pixels')}"
                f" | Blattabdeckung: {data.get('leaf_coverage_pct')}"
                f" | Analyse-ID: {response['analysis_id']}"
            )

            successful += 1

        except (requests.ConnectionError, requests.Timeout):
            print("Verbindung zur BioBox API unterbrochen.")
            break

        except requests.RequestException as error:
            print(f"CV-Übertragung fehlgeschlagen: {file_name}")
            print_error(error)

    failed = len(results) - successful

    return {
        "successful": successful,
        "failed": failed
    }


# Gesundheitsreferenzen automatisch übertragen
def upload_health_references(results_path, uploaded_images):
    results = load_results(results_path)

    results_by_name = {
        result["image"]["file_name"]: result
        for result in results
    }

    uploaded_references = {}

    for result in results:
        analysis = result.get("analysis", {})
        reference_file = analysis.get("reference_file")

        if not reference_file and analysis.get("is_reference"):
            reference_file = result["image"]["file_name"]

        if not reference_file:
            continue

        reference_result = results_by_name.get(reference_file)

        if reference_result is None:
            print(f"Referenzergebnis fehlt: {reference_file}")
            continue

        expected_checksum = analysis.get("reference_sha256")

        actual_checksum = reference_result["image"].get(
            "checksum_sha256"
        )

        if expected_checksum and expected_checksum != actual_checksum:
            print(f"Falsche Referenz-Prüfsumme: {reference_file}")
            continue

        if reference_file in uploaded_references:
            continue

        if reference_file not in uploaded_images:
            print(f"Referenzbild fehlt: {reference_file}")
            continue

        image_id = uploaded_images[reference_file]

        measurements = reference_result.get(
            "image_measurements", {}
        )

        data = {
            "device_id": DEVICE_ID,
            "first_image_id": image_id,
            "last_image_id": image_id,
            "image_count": 1,
            "ref_greenness_index": measurements.get(
                "greenness_index"
            ),
            "ref_saturation": measurements.get(
                "mean_saturation"
            ),
            "ref_hue": measurements.get(
                "mean_hue"
            ),
            "ref_yellow_pct": measurements.get(
                "yellow_fraction_pct"
            ),
            "ref_brown_pct": measurements.get(
                "brown_fraction_pct"
            )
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
                f"{reference_file} "
                f"(Referenz-ID {reference_id})"
            )

        except (requests.ConnectionError, requests.Timeout):
            print("Verbindung zur BioBox API unterbrochen.")
            break

        except requests.RequestException as error:
            print(f"Referenzübertragung fehlgeschlagen: {reference_file}")
            print_error(error)

    return uploaded_references


# Gesundheitsbewertungen automatisch übertragen
def upload_health_assessments(
    results_path,
    uploaded_images,
    uploaded_references
):
    results = load_results(results_path)

    results_by_name = {
        result["image"]["file_name"]: result
        for result in results
    }

    successful = 0

    for result in results:
        file_name = result["image"]["file_name"]

        assessment = result.get("health_assessment")
        analysis = result.get("analysis", {})

        if not assessment:
            print(f"Gesundheitsbewertung fehlt: {file_name}")
            continue

        if file_name not in uploaded_images:
            print(f"Bild-ID fehlt: {file_name}")
            continue

        reference_file = analysis.get("reference_file")

        if not reference_file and analysis.get("is_reference"):
            reference_file = file_name

        if reference_file not in uploaded_references:
            print(f"Gesundheitsreferenz fehlt: {file_name}")
            continue

        reference_result = results_by_name.get(reference_file)

        expected_checksum = analysis.get("reference_sha256")

        actual_checksum = (
            reference_result["image"].get("checksum_sha256")
            if reference_result else None
        )

        if expected_checksum and expected_checksum != actual_checksum:
            print(f"Falsche Gesundheitsreferenz: {file_name}")
            continue

        image_id = uploaded_images[file_name]
        reference_id = uploaded_references[reference_file]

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

        except (requests.ConnectionError, requests.Timeout):
            print("Verbindung zur BioBox API unterbrochen.")
            break

        except requests.RequestException as error:
            print(f"Health-Übertragung fehlgeschlagen: {file_name}")
            print_error(error)

    failed = len(results) - successful

    return {
        "successful": successful,
        "failed": failed
    }


# Alle Analyseergebnisse übertragen
def sync_analysis_results(results_path, images_dir):
    results_path = Path(results_path)
    images_dir = Path(images_dir)

    print("\n========================================")
    print("BIOBOX - DATENÜBERTRAGUNG")
    print("========================================")

    if not results_path.is_file():
        print("results.json wurde nicht gefunden.")
        return False

    if not images_dir.is_dir():
        print("Bilderordner wurde nicht gefunden.")
        return False

    if not check_connection():
        return False

    results = load_results(results_path)
    total = len(results)

    if total == 0:
        print("Keine Analyseergebnisse vorhanden.")
        return False

    # 1. Bilder
    print("\n1. BILDER ÜBERTRAGEN")

    uploaded_images = upload_analyzed_images(
        results_path,
        images_dir
    )

    if not uploaded_images:
        print("Keine Bilder übertragen.")
        return False

    # 2. Computer Vision
    print("\n2. COMPUTER-VISION-ERGEBNISSE")

    if not check_connection():
        return False

    vision = upload_vision_results(
        results_path,
        uploaded_images
    )

    # 3. Gesundheitsreferenzen
    print("\n3. GESUNDHEITSREFERENZEN")

    if not check_connection():
        return False

    uploaded_references = upload_health_references(
        results_path,
        uploaded_images
    )

    # 4. Gesundheitsbewertungen
    print("\n4. GESUNDHEITSBEWERTUNGEN")

    if not check_connection():
        return False

    health = upload_health_assessments(
        results_path,
        uploaded_images,
        uploaded_references
    )

    # Zusammenfassung
    print("\n========================================")
    print("ÜBERTRAGUNGSBERICHT")
    print("========================================")

    print(f"Analysierte Bilder: {total}")
    print(f"Bilder übertragen: {len(uploaded_images)}/{total}")
    print(f"CV-Ergebnisse: {vision['successful']}/{total}")
    print(f"Gesundheitsreferenzen: {len(uploaded_references)}")
    print(f"Gesundheitsbewertungen: {health['successful']}/{total}")

    complete = (
        len(uploaded_images) == total
        and vision["failed"] == 0
        and health["failed"] == 0
    )

    if complete:
        print("\nAlle Analyseergebnisse erfolgreich übertragen.")
    else:
        print("\nÜbertragung teilweise abgeschlossen.")
        print("Nicht übertragene Ergebnisse bleiben lokal gespeichert.")

    return complete


if __name__ == "__main__":
    sync_analysis_results(
        "results/results.json",
        "images"
    )