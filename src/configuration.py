"""Padrões compartilhados pela execução no terminal e pela interface web."""

import json
import math
from pathlib import Path


DEFAULT_SEQUENCE = {
    "roi": None,
    "stationary_minutes": 5.0,
    "nominal_interval_seconds": 30.0,
    "session_gap_minutes": 3.0,
    "motion_threshold_diagonals": 0.15,
    "max_center_distance_diagonals": 0.75,
    "association_min_iou": 0.05,
    "max_missed_frames": 1,
    "minimum_stationary_observations": 4,
}


def sequence_defaults(config_path):
    config = json.loads(Path(config_path).read_text(encoding="utf-8"))
    configured = config.get("sequence", {})
    if not isinstance(configured, dict):
        raise ValueError("A configuração sequence precisa ser um objeto.")
    unknown = configured.keys() - DEFAULT_SEQUENCE.keys()
    if unknown:
        raise ValueError(f"Parâmetros de sequência desconhecidos: {', '.join(sorted(unknown))}")
    settings = {**DEFAULT_SEQUENCE, **configured}
    for key in (
        "stationary_minutes", "nominal_interval_seconds", "session_gap_minutes",
        "motion_threshold_diagonals", "max_center_distance_diagonals",
    ):
        value = settings[key]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0:
            raise ValueError(f"Parâmetro de sequência deve ser positivo: {key}")
    iou = settings["association_min_iou"]
    if isinstance(iou, bool) or not isinstance(iou, (int, float)) or not math.isfinite(iou) or not 0 <= iou <= 1:
        raise ValueError("association_min_iou precisa estar entre 0 e 1.")
    for key, minimum in (("max_missed_frames", 0), ("minimum_stationary_observations", 2)):
        if type(settings[key]) is not int or settings[key] < minimum:
            raise ValueError(f"{key} precisa ser inteiro >= {minimum}.")
    roi = settings["roi"]
    if roi is not None:
        if (
            not isinstance(roi, list) or len(roi) != 4
            or not all(type(v) in (int, float) and math.isfinite(v) and 0 <= v <= 1 for v in roi)
            or roi[0] >= roi[2] or roi[1] >= roi[3]
        ):
            raise ValueError("ROI inválida no config.json: use [x1,y1,x2,y2] normalizados.")
        settings["roi"] = tuple(roi)
    return settings
