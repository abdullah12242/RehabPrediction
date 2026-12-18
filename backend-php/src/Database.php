<?php

declare(strict_types=1);

namespace RehabAI;

use PDO;

final class Database
{
    private PDO $pdo;

    public function __construct(string $dbPath)
    {
        if ($dbPath !== ':memory:') {
            $dir = dirname($dbPath);
            if (!is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
        }

        $this->pdo = new PDO('sqlite:' . $dbPath);
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->migrateAndSeed();
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    private function migrateAndSeed(): void
    {
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL DEFAULT "clinician",
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )'
        );

        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )'
        );

        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS predictions (
                id TEXT PRIMARY KEY,
                user_id INTEGER NULL,
                sample_name TEXT NOT NULL,
                gesture_label INTEGER NOT NULL,
                timestamp_s REAL NOT NULL,
                prediction INTEGER NOT NULL,
                result TEXT NOT NULL,
                confidence REAL NOT NULL,
                probability_correct REAL NOT NULL,
                probability_incorrect REAL NOT NULL,
                top_features_json TEXT NOT NULL,
                region_scores_json TEXT NOT NULL,
                features_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )'
        );

        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS gesture_catalog (
                id INTEGER PRIMARY KEY,
                code TEXT NOT NULL,
                name TEXT NOT NULL,
                body_focus TEXT NOT NULL,
                clinical_goal TEXT NOT NULL,
                key_joints TEXT NOT NULL,
                recommended_reps INTEGER NOT NULL
            )'
        );

        $count = (int) $this->pdo->query('SELECT COUNT(*) FROM gesture_catalog')->fetchColumn();
        if ($count === 0) {
            $gestures = [
                [0, 'G-00', 'Lifting Extended Arms', 'Upper Extremity', 'Bilateral shoulder flexion symmetry without trunk lean', 'ShoulderLeft, ShoulderRight, WristLeft, WristRight', 10],
                [1, 'G-01', 'Lateral Trunk Tilt', 'Core & Spine', 'Controlled lateral flexion keeping pelvis centered', 'SpineBase, SpineMid, SpineShoulder, Head', 10],
                [2, 'G-02', 'Trunk Rotation', 'Core & Spine', 'Axial thoracic rotation with stable hip alignment', 'SpineShoulder, SpineMid, HipLeft, HipRight', 12],
                [3, 'G-03', 'Pelvic Tilt & Weight Shift', 'Lower Extremity', 'Balanced weight transfer across ankle and knee joints', 'HipLeft, HipRight, KneeLeft, AnkleRight', 10],
                [4, 'G-04', 'Squat / Knee Flexion', 'Lower Extremity', 'Aligned knee tracking over feet with upright torso', 'KneeLeft, KneeRight, AnkleLeft, AnkleRight, FootLeft', 12],
                [5, 'G-05', 'Lateral Leg Raise', 'Hip & Balance', 'Hip abduction without compensatory shoulder drop', 'HipLeft, HipRight, AnkleLeft, FootRight', 10],
                [6, 'G-06', 'Forward Step & Lunge', 'Lower Extremity', 'Controlled stride depth and ankle dorsiflexion', 'KneeRight, AnkleRight, FootRight, SpineBase', 8],
                [7, 'G-07', 'Shoulder Abduction Reach', 'Upper Extremity', 'Full abduction arc while keeping elbow extended', 'ShoulderLeft, ElbowLeft, ShoulderRight, ElbowRight', 10],
                [8, 'G-08', 'Standing Reach & Recovery', 'Full Body', 'Coordinated multi-joint balance recovery to neutral', 'SpineBase, AnkleRight, FootLeft, Head', 10],
            ];

            $stmt = $this->pdo->prepare(
                'INSERT INTO gesture_catalog (id, code, name, body_focus, clinical_goal, key_joints, recommended_reps)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            foreach ($gestures as $row) {
                $stmt->execute($row);
            }
        }
    }
}
