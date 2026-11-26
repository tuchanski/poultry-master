import csv
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import analyze_sequence
from src.alert_policy import RestPolicy, validate_rest_schedule
from src.sequence import analyze_detections


SCHEDULE = {"enabled": True, "timezone": "America/Sao_Paulo", "periods": [{"start": "23:00", "end": "00:00"}]}


class RestPolicyTests(unittest.TestCase):
    def setUp(self):
        self.settings = dict(
            stationary_minutes=1, nominal_interval_seconds=30,
            max_center_distance_diagonals=1, motion_threshold_diagonals=0.15,
            association_min_iou=0.05, max_missed_frames=1,
            minimum_stationary_observations=2, session_gap_seconds=180,
            rest_schedule=SCHEDULE,
        )

    def frames(self, start, seconds, birds=3, absent=()):
        start = datetime.fromisoformat(start)
        return [dict(
            timestamp=start + timedelta(seconds=second), image="photo.png",
            detections=[] if i in absent else [
                {"box": [n * 30, 0, n * 30 + 20, 20], "detection_confidence": 0.9}
                for n in range(birds)
            ],
        ) for i, second in enumerate(seconds)]

    def test_quiet_flock_during_rest_keeps_observations_without_events(self):
        frames = self.frames("2026-11-26T23:00:00-03:00", (0, 30, 60, 90, 120))
        tracks, rows, by_frame = analyze_detections(frames, self.settings)
        self.assertEqual(len(rows), 15)
        self.assertTrue(all(row["state"] == "resting" for row in rows))
        self.assertTrue(all(row["stationary_seconds"] == 0 for row in rows))
        self.assertTrue(all(row["suppression_reason"] == "scheduled_rest" for row in rows))
        self.assertFalse(any(track["candidate_events"] for track in tracks))
        self.assertEqual([len(frame) for frame in by_frame], [3] * 5)

    def test_quiet_flock_outside_schedule_is_not_assumed_to_be_sleeping(self):
        tracks, rows, _ = analyze_detections(self.frames("2026-11-26T14:00:00-03:00", (0, 30, 60)), self.settings)
        self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 3)
        self.assertFalse(any(row["alerts_suppressed"] for row in rows))

    def test_disabled_schedule_preserves_existing_alerts(self):
        settings = {**self.settings, "rest_schedule": {**SCHEDULE, "enabled": False}}
        tracks, _, _ = analyze_detections(self.frames("2026-11-26T23:00:00-03:00", (0, 30, 60)), settings)
        self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 3)

    def test_rest_resets_credit_and_requires_fresh_observations_after_return(self):
        frames = self.frames("2026-11-26T22:58:00-03:00", (0, 30, 60, 90, 120, 3720, 3750, 3780), birds=1)
        tracks, rows, _ = analyze_detections(frames, {**self.settings, "session_gap_seconds": 7200})
        self.assertEqual(len(tracks), 1)
        self.assertEqual(rows[4]["state"], "resting")
        self.assertEqual(rows[5]["stationary_seconds"], 0)
        self.assertEqual(rows[6]["stationary_seconds"], 30)
        self.assertEqual(rows[7]["stationary_seconds"], 60)
        self.assertEqual(tracks[0]["candidate_events"], [frames[2]["timestamp"].isoformat(), frames[7]["timestamp"].isoformat()])

    def test_rest_between_frames_also_resets_credit(self):
        settings = {**self.settings, "rest_schedule": {**SCHEDULE, "periods": [{"start": "23:00", "end": "23:01"}]}}
        frames = self.frames("2026-11-26T22:59:00-03:00", (0, 30, 150), birds=1)
        tracks, rows, _ = analyze_detections(frames, settings)
        self.assertEqual(rows[-1]["state"], "tracking")
        self.assertEqual(rows[-1]["stationary_seconds"], 0)
        self.assertFalse(tracks[0]["candidate_events"])

    def test_missing_detection_during_rest_cannot_carry_old_credit(self):
        settings = {**self.settings, "max_missed_frames": 3, "rest_schedule": {**SCHEDULE, "periods": [{"start": "23:00", "end": "23:01"}]}}
        frames = self.frames("2026-11-26T22:59:00-03:00", (0, 30, 60, 90, 120), birds=1, absent=(2, 3))
        tracks, rows, _ = analyze_detections(frames, settings)
        self.assertEqual(len(tracks), 1)
        self.assertEqual(rows[-1]["stationary_seconds"], 0)
        self.assertFalse(tracks[0]["candidate_events"])

    def test_boundaries_midnight_timezone_and_repeated_clock_hour(self):
        policy = RestPolicy(SCHEDULE)
        self.assertFalse(policy.contains(datetime.fromisoformat("2026-11-27T01:59:59+00:00")))
        self.assertTrue(policy.contains(datetime.fromisoformat("2026-11-27T02:00:00+00:00")))
        self.assertTrue(policy.contains(datetime.fromisoformat("2026-11-27T02:59:59+00:00")))
        self.assertFalse(policy.contains(datetime.fromisoformat("2026-11-27T03:00:00+00:00")))
        dst = RestPolicy({"enabled": True, "timezone": "America/New_York", "periods": [{"start": "01:00", "end": "02:00"}]})
        self.assertTrue(dst.contains(datetime.fromisoformat("2026-11-01T05:30:00+00:00")))
        self.assertTrue(dst.contains(datetime.fromisoformat("2026-11-01T06:30:00+00:00")))

    def test_multiple_daily_periods_and_no_sleep_inference_between_them(self):
        policy = RestPolicy({**SCHEDULE, "periods": [{"start": "23:00", "end": "00:00"}, {"start": "02:00", "end": "03:00"}]})
        self.assertTrue(policy.contains(datetime.fromisoformat("2026-11-27T02:30:00-03:00")))
        self.assertFalse(policy.contains(datetime.fromisoformat("2026-11-27T01:30:00-03:00")))

    def test_invalid_or_incomplete_schedules_are_rejected(self):
        for value in (
            {**SCHEDULE, "periods": []}, {**SCHEDULE, "timezone": "invalid/zone"},
            {**SCHEDULE, "periods": [{"start": "23:00", "end": ""}]},
            {**SCHEDULE, "periods": [{"start": "23:00", "end": "23:00"}]},
            {**SCHEDULE, "periods": [{"start": "24:00", "end": "01:00"}]},
            {**SCHEDULE, "enabled": "true"},
        ):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    validate_rest_schedule(value)

    def test_pipeline_reports_pause_without_hiding_detections_or_erasing_originals(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            rows = self.frames("2026-11-26T23:00:00-03:00", range(0, 180, 30), birds=1)
            manifest = root / "sequence.csv"
            with manifest.open("w", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(["image", "timestamp"])
                for i, frame in enumerate(rows):
                    photo = root / f"{i}.png"
                    Image.new("RGB", (30, 30), "white").save(photo)
                    writer.writerow([photo.name, frame["timestamp"].isoformat()])
            configuration = json.loads((analyze_sequence.ROOT / "config.json").read_text())
            configuration["alerting"] = {"rest_schedule": SCHEDULE}
            config_path = root / "config.json"
            config_path.write_text(json.dumps(configuration))
            args = analyze_sequence.build_parser(config_path).parse_args(["--manifest", str(manifest), "--output", str(root / "result"), "--stationary-minutes", "0.5", "--roi", "0,0,1,1"])
            with patch.object(analyze_sequence, "load_model", return_value=(object(), {})), patch.object(analyze_sequence, "detect_birds", return_value=(rows[0]["detections"], False)):
                analyze_sequence.run(args)
            report = json.loads((args.output / "report.json").read_text())
            self.assertEqual(report["summary"]["candidate_events"], 0)
            self.assertEqual(report["summary"]["frames_with_suppressed_alerts"], 6)
            self.assertEqual(report["summary"]["detections_after_roi_total"], 6)
            self.assertEqual(report["alert_policy"]["rest_schedule"], SCHEDULE)
            self.assertTrue(all(frame["alerts_suppressed"] for frame in report["frames"]))
            with (args.output / "tracks.csv").open() as stream:
                observations = list(csv.DictReader(stream))
            self.assertTrue(all(row["state"] == "resting" for row in observations))
            self.assertEqual(len(list(root.glob("*.png"))), 6)


if __name__ == "__main__":
    unittest.main()
