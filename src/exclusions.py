"""Áreas ignoradas por câmera, aplicadas ao centro da detecção antes do rastreamento."""

import math
from pathlib import Path


def validate_profiles(profiles):
    if not isinstance(profiles, list) or len(profiles) > 100:
        raise ValueError("Informe até 100 configurações de áreas ignoradas.")
    sources = set()
    for profile in profiles:
        if not isinstance(profile, dict) or set(profile) != {"source", "width", "height", "enabled", "areas"}:
            raise ValueError("Configuração de áreas ignoradas inválida.")
        source = profile["source"]
        if not isinstance(source, str) or not source or not Path(source).is_absolute():
            raise ValueError("A câmera precisa de uma pasta de origem absoluta.")
        canonical = str(Path(source).resolve())
        if canonical in sources:
            raise ValueError("Configuração duplicada para a mesma câmera.")
        sources.add(canonical)
        if type(profile["enabled"]) is not bool or any(type(profile[k]) is not int or profile[k] <= 0 for k in ("width", "height")):
            raise ValueError("Dimensões ou ativação de áreas ignoradas inválidas.")
        if not isinstance(profile["areas"], list) or len(profile["areas"]) > 20:
            raise ValueError("Marque até 20 áreas por câmera.")
        for area in profile["areas"]:
            if (not isinstance(area, list) or len(area) != 4
                or not all(type(v) in (int, float) and math.isfinite(v) and 0 <= v <= 1 for v in area)
                or area[0] >= area[2] or area[1] >= area[3]):
                raise ValueError("Área ignorada inválida: use coordenadas normalizadas [x1,y1,x2,y2].")
    return profiles


def select_profile(profiles, source):
    profiles = validate_profiles(profiles)
    if source is None:
        return None
    return next((p for p in profiles if p["enabled"] and Path(p["source"]).resolve() == Path(source).resolve()), None)


def filter_exclusions(detections, image_size, profile):
    if profile is None:
        return detections
    if tuple(image_size) != (profile["width"], profile["height"]):
        raise ValueError("As dimensões da câmera mudaram. Revise as áreas ignoradas antes de analisar novamente.")
    width, height = image_size
    def excluded(detection):
        x1, y1, x2, y2 = detection["box"]
        x, y = (x1 + x2) / (2 * width), (y1 + y2) / (2 * height)
        return any(a <= x <= c and b <= y <= d for a, b, c, d in profile["areas"])
    return [d for d in detections if not excluded(d)]
