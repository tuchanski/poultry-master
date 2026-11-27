import unittest
from datetime import datetime, timedelta, timezone
from src.exclusions import validate_profiles, select_profile, filter_exclusions
from src.sequence import analyze_detections


class ExclusionTests(unittest.TestCase):
    def setUp(self):
        self.profile = dict(source="/captures/camera6", width=200, height=100,
                            enabled=True, areas=[[0.1, 0.1, 0.2, 0.3]])

    def test_camera_matching_requires_exact_directory_and_enabled_profile(self):
        self.assertEqual(select_profile([self.profile], "/captures/camera6"), self.profile)
        self.assertIsNone(select_profile([self.profile], "/captures/other/camera6"))
        self.assertIsNone(select_profile([self.profile], None))
        self.assertIsNone(select_profile([{**self.profile, "enabled": False}], "/captures/camera6"))

    def test_uses_center_so_nearby_birds_are_retained_and_ids_unchanged(self):
        inside = {"id": 1, "box": [20, 10, 40, 30]}
        nearby = {"id": 2, "box": [35, 10, 65, 30]}
        boundary = {"id": 3, "box": [30, 10, 50, 30]}
        self.assertEqual(filter_exclusions([inside, nearby, boundary], (200, 100), self.profile), [nearby])
        self.assertEqual(filter_exclusions([inside], (200, 100), None), [inside])

    def test_rejects_dimension_change_before_filtering_even_empty_detections(self):
        with self.assertRaisesRegex(ValueError, "dimensões"):
            filter_exclusions([], (400, 200), self.profile)

    def test_invalid_and_duplicate_profiles_are_rejected(self):
        invalid = [None, {}, [self.profile, self.profile]]
        invalid += [[{**self.profile, "areas": [area]}] for area in (
            [0.2, 0.1, 0.1, 0.3], [0, 0, 2, 1], [True, 0, 1, 1], [0, 0, float("nan"), 1], [0, 0, 1],
        )]
        invalid += [[{**self.profile, "source": "relative"}], [{**self.profile, "enabled": 1}], [{**self.profile, "width": True}]]
        for value in invalid:
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_profiles(value)

    def test_equipment_never_becomes_track_but_stationary_bird_outside_still_alerts(self):
        frames = []
        for second in (0, 30, 60, 90):
            detections = [dict(box=[20, 10, 40, 30], detection_confidence=0.95),
                          dict(box=[100, 60, 120, 80], detection_confidence=0.9)]
            frames.append(dict(timestamp=datetime(2026, 11, 26, tzinfo=timezone.utc) + timedelta(seconds=second),
                               image="capture.png", detections=filter_exclusions(detections, (200, 100), self.profile)))
        settings = dict(stationary_minutes=1, nominal_interval_seconds=30, max_center_distance_diagonals=1,
                        motion_threshold_diagonals=0.15, association_min_iou=0.05, max_missed_frames=1,
                        minimum_stationary_observations=2, session_gap_seconds=180)
        tracks, observations, _ = analyze_detections(frames, settings)
        self.assertEqual(len(tracks), 1)
        self.assertEqual(len(tracks[0]["candidate_events"]), 1)
        self.assertTrue(all(row["box"] == [100, 60, 120, 80] for row in observations))
