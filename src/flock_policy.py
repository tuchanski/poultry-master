"""Contexto de lote e prioridade experimental de revisão; não altera o detector ou silencia eventos."""

import re
from datetime import date
from zoneinfo import ZoneInfo

DEFAULT_FLOCK_PROFILE = {"enabled": False, "name": "", "startDate": None, "plannedEndDate": None, "contextualReview": True}
RULES = {"version": "flock_context_v1", "collective_context_from_day": 25, "minimum_peers": 5, "active_fraction": 0.5, "stationary_fraction": 0.8}
PRIORITY_RANK = {"context": 1, "standard": 2, "priority": 3}


def validate_flock_profile(value=None):
    if value is None:
        value = DEFAULT_FLOCK_PROFILE
    if not isinstance(value, dict) or set(value) - set(DEFAULT_FLOCK_PROFILE):
        raise ValueError("Dados do lote inválidos.")
    profile = {**DEFAULT_FLOCK_PROFILE, **value}
    if type(profile["enabled"]) is not bool or type(profile["contextualReview"]) is not bool:
        raise ValueError("Informe se os dados do lote e a priorização estão ativados.")
    if not isinstance(profile["name"], str) or len(profile["name"].strip()) > 100:
        raise ValueError("O nome do lote pode ter até 100 caracteres.")
    profile["name"] = profile["name"].strip()
    for key in ("startDate", "plannedEndDate"):
        value = profile[key]
        if value is not None:
            if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise ValueError("Use datas do lote no formato AAAA-MM-DD.")
            try:
                date.fromisoformat(value)
            except ValueError as error:
                raise ValueError("Data do lote inválida.") from error
    if profile["enabled"] and (not profile["name"] or not profile["startDate"] or not profile["plannedEndDate"]):
        raise ValueError("Informe nome, data de início e previsão de finalização do lote.")
    if profile["startDate"] and profile["plannedEndDate"] and profile["plannedEndDate"] <= profile["startDate"]:
        raise ValueError("A previsão de finalização deve ser posterior ao início do lote.")
    return profile


class FlockPolicy:
    def __init__(self, profile=None, timezone="America/Sao_Paulo"):
        self.profile = validate_flock_profile(profile)
        self.zone = ZoneInfo(timezone)

    def context(self, timestamp):
        if not self.profile["enabled"]:
            return None
        if timestamp.tzinfo is None or timestamp.utcoffset() is None:
            raise ValueError("O horário das fotos precisa incluir fuso para calcular a idade do lote.")
        captured = timestamp.astimezone(self.zone).date()
        start = date.fromisoformat(self.profile["startDate"])
        end = date.fromisoformat(self.profile["plannedEndDate"])
        age = (captured - start).days
        status = "before_start" if captured < start else "after_planned_end" if captured > end else "in_cycle"
        return {
            "name": self.profile["name"], "age_days": age, "capture_date": captured.isoformat(),
            "cycle_status": status,
            "age_band": "before_start" if age < 0 else "from_25_days" if age >= RULES["collective_context_from_day"] else "under_25_days",
            "planned_cycle_days": (end - start).days,
            "start_date": start.isoformat(), "planned_end_date": end.isoformat(),
        }

    def annotate(self, rows, timestamp, frame_index, tracks, motion_threshold):
        context = self.context(timestamp)
        measured = [row for row in rows if row["normalized_motion"] is not None and not row["alerts_suppressed"]]
        moving = sum(row["normalized_motion"] > motion_threshold for row in measured)
        for row in rows:
            priority, reason = "standard", "standard_immobility"
            eligible = row["normalized_motion"] is not None and not row["alerts_suppressed"]
            peers = len(measured) - int(eligible)
            active_peers = moving - int(eligible and row["normalized_motion"] > motion_threshold)
            fraction = active_peers / peers if peers else None
            group = "insufficient_data" if peers < RULES["minimum_peers"] else "active" if fraction >= RULES["active_fraction"] else "mostly_stationary" if 1 - fraction >= RULES["stationary_fraction"] else "mixed"
            if context and self.profile["contextualReview"] and context["cycle_status"] == "in_cycle":
                if group == "active":
                    priority, reason = "priority", "stationary_while_group_moves"
                elif group == "mostly_stationary" and context["age_days"] >= RULES["collective_context_from_day"]:
                    priority, reason = "context", "older_lot_collective_inactivity"
                elif group == "insufficient_data":
                    reason = "insufficient_group_observations"
            elif context and context["cycle_status"] != "in_cycle":
                reason = "outside_lot_dates"
            row["flock_age_days"] = context["age_days"] if context else None
            row["group_activity"] = group
            row["review_priority"] = priority
            if row["state"] != "stationary_candidate":
                row["review_priority"] = "not_applicable"
                continue
            track = tracks[row["track_id"] - 1]
            event_context = {
                "priority": priority, "reason": reason, "evidence_timestamp": timestamp.isoformat(),
                "frame_index": frame_index, "flock_age_days": context["age_days"] if context else None,
                "flock_name": context["name"] if context else None,
                "group_activity": group, "measured_peers": peers,
                "active_peer_fraction": round(fraction, 4) if fraction is not None else None,
                "experimental": bool(context and self.profile["contextualReview"] and context["cycle_status"] == "in_cycle"),
            }
            if len(track["candidate_contexts"]) < len(track["candidate_events"]):
                track["candidate_contexts"].append(event_context)
            elif PRIORITY_RANK[priority] > PRIORITY_RANK[track["candidate_contexts"][-1]["priority"]]:
                # Prioridade pode subir se o grupo voltar a se mover; nunca reduz uma prioridade já observada.
                track["candidate_contexts"][-1] = event_context
