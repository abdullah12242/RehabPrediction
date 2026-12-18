# Rehabilitation Movement Dataset (`dataset/`)

## Overview

This folder contains the curated, reproducible sample subset (`rehab_dataset_sample.csv`, 1,000 stratified rows: 500 `correct_label = 1`, 500 `correct_label = 0`) derived from the full 104,435-record Microsoft Kinect v2 3D skeletal rehabilitation dataset (84 columns across 29 subjects and 9 gestures).

- **Full Dataset Records**: `104,435` frames
- **Raw Columns**: `84`
- **Model Input Features**: `77` (`gesture_label`, `timestamp_s`, and 25 Kinect v2 joints × 3 axes `X, Y, Z`)
- **Target Column**: `correct_label` (`1` = Correct movement, `0` = Incorrect / compensatory movement)
- **Class Distribution (Full Dataset)**: `73,988` Correct (`70.85%`) | `30,447` Incorrect (`29.15%`)
- **Unique Subjects**: `29` (`patient` and `control` groups)
- **Gesture Labels**: `0` through `8` (9 physical rehabilitation movements)

## Data Dictionary

| Column Group | Columns | Type | Description |
| :--- | :--- | :--- | :--- |
| Session Metadata (dropped before inference) | `subject_id`, `group`, `session_id`, `position`, `repetition`, `frame` | int / string | Recording identifiers (`patient` vs `control`, `standing` / `sitting`, rep & frame indices) |
| Model Metadata Features (2) | `gesture_label`, `timestamp_s` | int, float | Rehabilitation exercise ID (`0–8`) and frame timestamp in seconds |
| Target Label (1) | `correct_label` | int (`0`/`1`) | Ground-truth clinical correctness label |
| Torso & Head Joints (5 × 3 = 15) | `SpineBase_*`, `SpineMid_*`, `Neck_*`, `Head_*`, `SpineShoulder_*` | float (meters) | 3D coordinates relative to Kinect v2 sensor |
| Left Arm Joints (6 × 3 = 18) | `ShoulderLeft_*`, `ElbowLeft_*`, `WristLeft_*`, `HandLeft_*`, `HandTipLeft_*`, `ThumbLeft_*` | float (meters) | Left upper-limb joint positions (`_x`, `_y`, `_z`) |
| Right Arm Joints (6 × 3 = 18) | `ShoulderRight_*`, `ElbowRight_*`, `WristRight_*`, `HandRight_*`, `HandTipRight_*`, `ThumbRight_*` | float (meters) | Right upper-limb joint positions (`_x`, `_y`, `_z`) |
| Left Leg Joints (4 × 3 = 12) | `HipLeft_*`, `KneeLeft_*`, `AnkleLeft_*`, `FootLeft_*` | float (meters) | Left lower-limb joint positions (`_x`, `_y`, `_z`) |
| Right Leg Joints (4 × 3 = 12) | `HipRight_*`, `KneeRight_*`, `AnkleRight_*`, `FootRight_*` | float (meters) | Right lower-limb joint positions (`_x`, `_y`, `_z`) |

## Preprocessing Usage

```bash
python dataset/preprocess.py --input dataset/rehab_dataset_sample.csv --output dataset/processed_features.csv
```
