import json
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import analyze_sequence
from src.flock_policy import FlockPolicy, validate_flock_profile
from src.sequence import analyze_detections

PROFILE = {"enabled": True, "name": "Lote 1", "startDate": "2026-10-01", "plannedEndDate": "2026-11-10", "contextualReview": True}


class FlockPolicyTests(unittest.TestCase):
    def setUp(self):
        self.settings = dict(stationary_minutes=1, nominal_interval_seconds=30,
            max_center_distance_diagonals=1, motion_threshold_diagonals=0.15,
            association_min_iou=0.05, max_missed_frames=1,
            minimum_stationary_observations=2, session_gap_seconds=180,
            flock_profile=PROFILE)

    def frames(self, timestamp="2026-10-26T12:00:00-03:00", count=7, moving_after=None):
        start = datetime.fromisoformat(timestamp)
        result = []
        for i in range(4):
            boxes = []
            for n in range(count):
                offset = 0 if n == 0 or moving_after is None else max(0, i - moving_after) * 6
                boxes.append({"box": [n * 60 + offset, 0, n * 60 + offset + 20, 20], "detection_confidence": 0.9})
            result.append({"timestamp": start + timedelta(seconds=30 * i), "image": "frame.png", "detections": boxes})
        return result

    def test_age_uses_capture_date_and_farm_timezone_including_day_25_boundary(self):
        policy = FlockPolicy(PROFILE)
        before = policy.context(datetime.fromisoformat("2026-10-26T02:59:59+00:00"))
        after = policy.context(datetime.fromisoformat("2026-10-26T03:00:00+00:00"))
        self.assertEqual(before["age_days"], 24)
        self.assertEqual(before["age_band"], "under_25_days")
        self.assertEqual(after["age_days"], 25)
        self.assertEqual(after["age_band"], "from_25_days")
        self.assertEqual(after["planned_cycle_days"], 40)

    def test_collective_inactivity_in_older_lot_keeps_all_events_but_adds_context(self):
        tracks, rows, _ = analyze_detections(self.frames(), self.settings)
        self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 7)
        self.assertTrue(all(t["candidate_contexts"][0]["priority"] == "context" for t in tracks))
        self.assertTrue(all(t["candidate_contexts"][0]["flock_age_days"] == 25 for t in tracks))
        self.assertEqual(rows[-1]["detection_confidence"], 0.9)
        self.assertEqual(rows[-1]["stationary_seconds"], 90)

    def test_day_24_keeps_standard_priority_without_changing_stationary_threshold(self):
        tracks, _, _ = analyze_detections(self.frames("2026-10-25T12:00:00-03:00"), self.settings)
        self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 7)
        self.assertTrue(all(t["candidate_contexts"][0]["priority"] == "standard" for t in tracks))

    def test_one_stationary_detection_with_active_peers_gets_review_priority(self):
        tracks, _, _ = analyze_detections(self.frames(moving_after=0), self.settings)
        self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 1)
        context = tracks[0]["candidate_contexts"][0]
        self.assertEqual(context["priority"], "priority")
        self.assertEqual(context["reason"], "stationary_while_group_moves")
        self.assertEqual(context["measured_peers"], 6)
        self.assertEqual(context["active_peer_fraction"], 1)

    def test_continuing_event_can_be_promoted_with_new_evidence_without_duplication(self):
        frames = self.frames(moving_after=2)
        tracks, _, _ = analyze_detections(frames, self.settings)
        self.assertEqual(len(tracks[0]["candidate_events"]), 1)
        context = tracks[0]["candidate_contexts"][0]
        self.assertEqual(context["priority"], "priority")
        self.assertEqual(context["frame_index"], 3)
        self.assertEqual(context["evidence_timestamp"], frames[3]["timestamp"].isoformat())
        self.assertEqual(tracks[0]["candidate_events"][0], frames[2]["timestamp"].isoformat())

    def test_small_or_unmeasured_groups_do_not_supply_false_collective_evidence(self):
        tracks, _, _ = analyze_detections(self.frames(count=5), self.settings)
        self.assertTrue(all(t["candidate_contexts"][0]["reason"] == "insufficient_group_observations" for t in tracks))
        frames = self.frames()
        frames[0]["detections"] = frames[0]["detections"][:1]
        frames[1]["detections"] = frames[1]["detections"][:1]
        tracks, _, _ = analyze_detections(frames[:3], self.settings)
        self.assertEqual(tracks[0]["candidate_contexts"][0]["measured_peers"], 0)

    def test_missing_profile_or_disabled_context_preserves_standard_events(self):
        for profile in (None, {**PROFILE, "enabled": False}, {**PROFILE, "contextualReview": False}):
            with self.subTest(profile=profile):
                tracks, _, _ = analyze_detections(self.frames(), {**self.settings, "flock_profile": profile})
                self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 7)
                self.assertTrue(all(t["candidate_contexts"][0]["priority"] == "standard" for t in tracks))

    def test_before_start_and_after_forecast_keep_alerts_without_using_age_heuristic(self):
        for timestamp, status in (("2026-09-30T12:00:00-03:00", "before_start"), ("2026-11-11T12:00:00-03:00", "after_planned_end")):
            with self.subTest(timestamp=timestamp):
                frames = self.frames(timestamp)
                self.assertEqual(FlockPolicy(PROFILE).context(frames[0]["timestamp"])["cycle_status"], status)
                tracks, _, _ = analyze_detections(frames, self.settings)
                self.assertEqual(sum(len(t["candidate_events"]) for t in tracks), 7)
                self.assertTrue(all(t["candidate_contexts"][0]["priority"] == "standard" for t in tracks))

    def test_programmed_rest_still_suppresses_events_regardless_of_lot_context(self):
        settings = {**self.settings, "rest_schedule": {"enabled": True, "timezone": "America/Sao_Paulo", "periods": [{"start": "23:00", "end": "00:00"}]}}
        tracks, rows, _ = analyze_detections(self.frames("2026-10-26T23:00:00-03:00"), settings)
        self.assertFalse(any(t["candidate_events"] for t in tracks))
        self.assertTrue(all(row["state"] == "resting" for row in rows))

    def test_invalid_dates_or_incomplete_enabled_lot_are_rejected(self):
        for value in ({**PROFILE, "startDate": "2026-02-30"}, {**PROFILE, "plannedEndDate": "2026-09-30"}, {**PROFILE, "startDate": None}, {**PROFILE, "name": ""}, {**PROFILE, "enabled": "true"}):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    validate_flock_profile(value)

    def test_pipeline_stores_flock_snapshot_context_and_evidence_without_retraining(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            frames = self.frames(moving_after=0)
            manifest = root / "sequence.csv"
            lines = ["image,timestamp"]
            for i, frame in enumerate(frames):
                Image.new("RGB", (500, 30), "white").save(root / f"{i}.png")
                lines.append(f"{i}.png,{frame['timestamp'].isoformat()}")
            manifest.write_text("\n".join(lines))
            config = json.loads((analyze_sequence.ROOT / "config.json").read_text())
            config["alerting"]["flock_profile"] = PROFILE
            config_path = root / "config.json"
            config_path.write_text(json.dumps(config))
            args = analyze_sequence.build_parser(config_path).parse_args(["--manifest", str(manifest), "--output", str(root / "result"), "--roi", "0,0,1,1", "--stationary-minutes", "1", "--minimum-stationary-observations", "2"])
            with patch.object(analyze_sequence, "load_model", return_value=(object(), {})), patch.object(analyze_sequence, "detect_birds", side_effect=[(f["detections"], False) for f in frames]):
                analyze_sequence.run(args)
            report = json.loads((args.output / "report.json").read_text())
            self.assertEqual(report["alert_policy"]["flock_profile"], PROFILE)
            self.assertEqual(report["frames"][0]["flock_context"]["age_days"], 25)
            self.assertEqual(report["tracks"][0]["candidate_contexts"][0]["priority"], "priority")
            self.assertEqual(report["detector_parameters"]["confidence"], config["inference"]["confidence"])
            self.assertEqual(report["summary"]["candidate_events"], 1)


if __name__ == "__main__":
    unittest.main()
