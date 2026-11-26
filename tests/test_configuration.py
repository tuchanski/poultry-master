import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import analyze_sequence
from src.configuration import DEFAULT_SEQUENCE, sequence_defaults


class SharedConfigurationTests(unittest.TestCase):
    def make_config(self, directory, sequence=None):
        path = Path(directory) / "config.json"
        path.write_text(json.dumps({"sequence": sequence} if sequence is not None else {}))
        return path

    def test_custom_configuration_defines_cli_defaults_and_accepts_explicit_overrides(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.make_config(directory, {
                "roi": [0, 0.25, 1, 1], "stationary_minutes": 9,
                "nominal_interval_seconds": 12, "minimum_stationary_observations": 6,
            })
            parser = analyze_sequence.build_parser(path)
            args = parser.parse_args(["--images-dir", directory, "--output", "result"])
            self.assertEqual(args.config, path)
            self.assertEqual(args.roi, (0, 0.25, 1, 1))
            self.assertEqual(args.stationary_minutes, 9)
            self.assertEqual(args.nominal_interval_seconds, 12)
            self.assertEqual(args.minimum_stationary_observations, 6)
            explicit = parser.parse_args([
                "--images-dir", directory, "--output", "result",
                "--stationary-minutes", "4", "--roi", "0,0,1,1",
            ])
            self.assertEqual(explicit.stationary_minutes, 4)
            self.assertEqual(explicit.roi, (0, 0, 1, 1))

    def test_configs_without_sequence_keep_legacy_python_defaults(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.make_config(directory)
            self.assertEqual(sequence_defaults(path), DEFAULT_SEQUENCE)

    def test_invalid_configuration_is_rejected_instead_of_silently_using_other_values(self):
        invalid = [
            {"roi": [0, 1, 1, 0]}, {"roi": [0, 0, 2, 1]},
            {"stationary_minutes": 0}, {"nominal_interval_seconds": True},
            {"stationary_minutes": float("nan")}, {"max_missed_frames": 1.5},
            {"minimum_stationary_observations": 1}, {"association_min_iou": 2},
            {"unknown_parameter": 123},
        ]
        with tempfile.TemporaryDirectory() as directory:
            for values in invalid:
                with self.subTest(values=values):
                    with self.assertRaises(ValueError):
                        sequence_defaults(self.make_config(directory, values))

    def test_web_bridge_returns_same_defaults_as_python_cli(self):
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(
            [sys.executable, str(root / "web/backend/python/bridge.py"), "defaults"],
            check=True, capture_output=True, text=True,
        )
        web = json.loads(result.stdout)
        cli = analyze_sequence.build_parser().parse_args([
            "--images-dir", "photos", "--output", "result",
        ])
        for key, value in web.items():
            self.assertEqual(getattr(cli, key), tuple(value) if key == "roi" and value is not None else value)


if __name__ == "__main__":
    unittest.main()
