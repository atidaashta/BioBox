# BioBox: Image Capture System

| Field | Value |
|---|---|
| Document ID | BB-SPEC-IMG-001 |
| Milestone | A-M1 · Image Capture System |
| Revision | 1.10 |
| Updated | 22 November 2026 |
| Institution | HTL Shkodёr Peter Mahringer |
| Implementation | `image_capture.py` |
| Status | Capture and processing are implemented. The deployed capture settings and measurement accuracy still require verification. |

## Capture and transfer

| Component | Reference configuration |
|---|---|
| Capture device | Raspberry Pi with a Camera Module 3 Wide, identified as `imx708_wide` |
| Capture helper | `/home/biobox/.local/bin/biobox-photo-test --single` |
| Completed session | `/home/biobox/Pictures/BioBox/recent/<session>/normal.jpg` |
| Previously recorded profile | 1920 × 1080 JPEG at quality 90; confirm the active profile on the device |
| Capture time | UTC timestamp in the session name; incomplete `.pending-*` sessions are ignored |

The local script uses OpenSSH over the existing Tailscale connection. Set `PI_ADDRESS`, `PI_CAPTURE_COMMAND`, `PI_PHOTO_DIR`, and `PI_SSH_KEY` in `image_capture.py` if your setup differs. SSH runs with `BatchMode=yes`. If the key is protected by a passphrase, load it into the SSH agent before running the script.

### Schedule one photograph per hour

```powershell
python image_capture.py --schedule-hourly
```

The script first tests the camera. Only after the test succeeds does it install the marked BioBox entry in the Pi user's crontab. The schedule `0 * * * *` runs at the start of every hour according to the Pi clock. The Windows computer can be off. The Pi and its `cron` service must be running.

The installer backs up the previous crontab, replaces the BioBox entry on subsequent runs, and keeps unrelated entries. Older jobs that were added by hand are not removed automatically. The scheduled job and a direct calibration capture share a camera lock. A failed test leaves the existing schedule unchanged.

```powershell
python image_capture.py --schedule-status
python image_capture.py --disable-schedule
```

The hourly helper is stored at `~/.local/bin/biobox-hourly-capture.py`. Its log, last attempt record, and crontab backups are under `~/.local/state/BioBox/`. The helper does not need OpenCV on the Pi. To verify the installation, check the status after the next full hour and confirm that a new completed session contains a readable `normal.jpg`. Disabling the schedule preserves saved photos. An outage cannot be backfilled with photographs that were never taken.

### Retrieve and analyse photos

```powershell
python computer_vision_pipeline.py --sync
```

The capture script retrieves completed JPEGs without requesting another photograph. It reuses valid local copies and retains up to 100 imported camera photos, ordered by capture time. It prunes older camera imports only after a successful transfer. Manually added images, remote files, and saved measurement history are outside that limit. Camera logs and sidecar JSON files stay on the Pi.

The analysis scans supported files in `images/`, including manually added photos. It still runs after an SSH or transfer failure and can also read the previous photo folder during the migration. If no local photos are available, the previous results are preserved. To fetch files without analysing them, run `python image_capture.py` on its own.

## Camera placement and lighting

Place one plant in view and hold the camera and pot in fixed positions for a measurement series. A view close to perpendicular to the leaf plane improves the comparability of projected measurements. Avoid obstructions, use a matte background, and include a neutral area outside the leaves for lighting checks.

An earlier bench report recorded 373 mm between the camera plane and the substrate plane (815 mm − 442 mm). This is a setup dimension. Measure the actual distance to the leaves on the deployed rig before deriving a scale. Check exposure, gain, white balance, and focus before adopting a fixed profile. Any scheduled lighting state must be coordinated with the firmware.

## Scale and lens calibration

Pixel count is always measured from the final mask when it is readable. Physical measurements require a verified scale `s` in millimetres per pixel:

```text
s [mm/pixel]     = known distance [mm] / distance between the marked endpoints [pixels]
Leaf area [cm²]  = leaf pixels × s² / 100
Diameter [mm]    = largest extent of the masked area [pixels] × s
```

Place a ruler in the leaf plane. Mark the two endpoints of a known distance in a saved photograph:

```powershell
python computer_vision_pipeline.py --scale-image images/photo.jpg --reference-mm 50
```

Use the actual distance; 50 mm is an example. `--capture-scale --reference-mm 50` triggers a new Pi photograph for the same operation. The scale is saved as `results/scale_reference.npz` and reused only for a matching camera view and lens profile. Recheck it if camera height or leaf height changes. Leaves at different heights or angles are measured only approximately with a single planar reference. Without a verified scale, physical dimensions are omitted; pixel measurements remain available.

The alternative marker workflow needs four ArUco markers with IDs 0–3, a known marker side length, and known camera, marker, and leaf heights.

The wide lens can be calibrated using checkerboard photos taken at different positions in the frame. The configured pattern has 9 × 6 inner corners; the real square size must match `CHECKER_SQUARE_MM`.

```powershell
python image_capture.py --calibrate calibration_images
```

The resulting `camera_calibration.json` stores the camera matrix, distortion coefficients, and calibration image size. Rescaling is supported for the same aspect ratio. A different crop, field of view, or lens requires a new check.

## Verify a deployment

After the next scheduled hour, check the job status on the Pi, sync the photos, and confirm that a newly timestamped JPEG appears in `images/`. Check its mask and overlay using the [measurement guide](m2-computer-vision-pipeline.md). A successful local analysis alone does not demonstrate that the Pi took a new photo.

## Project objectives (13 December 2026)

The real-system capture and integration checks are defined in [A-M6](m6-real-data-integration.md).
