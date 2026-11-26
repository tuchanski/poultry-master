"""Pausa de alertas durante períodos diários de descanso informados pelo operador."""

import re
from datetime import timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DEFAULT_REST_SCHEDULE = {
    "enabled": False,
    "timezone": "America/Sao_Paulo",
    "periods": [],
}


def validate_rest_schedule(value=None):
    value = DEFAULT_REST_SCHEDULE if value is None else value
    if not isinstance(value, dict) or set(value) - {"enabled", "timezone", "periods"}:
        raise ValueError("Configuração de descanso inválida.")
    enabled = value.get("enabled", False)
    zone = value.get("timezone", "America/Sao_Paulo")
    periods = value.get("periods", [])
    if type(enabled) is not bool or not isinstance(zone, str):
        raise ValueError("Informe a ativação e o fuso horário do descanso.")
    try:
        ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError("Fuso horário inválido ou indisponível. Confira a instalação de tzdata.") from error
    if not isinstance(periods, list) or len(periods) > 8 or (enabled and not periods):
        raise ValueError("Informe ao menos um período completo para ativar o descanso (máximo de oito).")
    normalized = []
    for period in periods:
        if not isinstance(period, dict) or set(period) != {"start", "end"}:
            raise ValueError("Cada período de descanso precisa de início e fim.")
        for key in ("start", "end"):
            if not isinstance(period[key], str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", period[key]):
                raise ValueError("Use horários de descanso no formato HH:MM.")
        if period["start"] == period["end"]:
            raise ValueError("O início e o fim do descanso precisam ser diferentes.")
        normalized.append(dict(period))
    return {"enabled": enabled, "timezone": zone, "periods": normalized}


class RestPolicy:
    def __init__(self, schedule=None):
        self.schedule = validate_rest_schedule(schedule)
        self.zone = ZoneInfo(self.schedule["timezone"])
        self.periods = [
            tuple(int(time[:2]) * 60 + int(time[3:]) for time in (p["start"], p["end"]))
            for p in self.schedule["periods"]
        ]

    def contains(self, timestamp):
        if not self.schedule["enabled"]:
            return False
        if timestamp.tzinfo is None or timestamp.utcoffset() is None:
            raise ValueError("Os horários das fotos precisam informar o fuso horário.")
        local = timestamp.astimezone(self.zone)
        minute = local.hour * 60 + local.minute
        return any(
            start <= minute < end if start < end else minute >= start or minute < end
            for start, end in self.periods
        )

    def intersects(self, start, end):
        """Detecta também descanso que aconteceu entre fotos ou durante a ausência de uma ave."""
        if not self.schedule["enabled"] or end <= start:
            return False
        if self.contains(start) or self.contains(end):
            return True
        start, end = start.astimezone(timezone.utc), end.astimezone(timezone.utc)
        if end - start >= timedelta(days=2):
            return True  # A política é diária e há pelo menos um período completo.
        # Os limites são em minutos. Percorrer instantes UTC respeita mudanças de fuso/DST.
        cursor = start.replace(second=0, microsecond=0) + timedelta(minutes=1)
        while cursor <= end:
            if self.contains(cursor):
                return True
            cursor += timedelta(minutes=1)
        return False
