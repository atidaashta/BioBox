import requests
from pathlib import Path
import mimetypes
 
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
 
 
if __name__ == "__main__":
    print(get_telemetry())