"""Alertas de teste e ACK (PRD §8; RF13–RF19).

Mixin de persistência/aplicação das ações de alerta e do ciclo de vida do incidente,
separado do `Store` para modularizar o backend conforme a arquitetura do PRD §8.
Comportamento idêntico ao anterior (transições validadas, timeline append-only, nenhum
contato real é acionado).
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime

from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from . import incidents as life
from .common import EVENTS_CHANNEL
from .models import Incident, TimelineEntry


class AlertsMixin:
    pool: ConnectionPool

    def _transition(
        self,
        cur,
        inc: Incident,
        to_status: str,
        actor_type: str,
        rule_version: str,
        reasons: list[str],
        now: datetime,
        *,
        resolution_reason: str | None = None,
        delivery_status: str | None = None,
    ) -> Incident:
        """Aplica UMA transição validada e grava a entrada append-only na timeline.

        rc18: pedir a transição para o estado ATUAL é idempotente — devolve o incidente sem
        UPDATE, sem nova linha na timeline e sem novo aviso SSE (clique duplo/duas abas).
        As demais regras do ciclo continuam valendo (transições inválidas → InvalidTransition).
        """
        if inc.status == to_status:
            # RESOLVED é terminal: repetir com o MESMO motivo é idempotente; tentar trocar
            # o motivo de resolução continua inválido (409).
            if to_status == "RESOLVED" and resolution_reason is not None and resolution_reason != inc.resolution_reason:
                raise life.InvalidTransition(inc.status, to_status)
            return inc
        if not life.can_transition(inc.status, to_status):
            raise life.InvalidTransition(inc.status, to_status)
        new = inc.model_copy(
            update={
                "status": to_status,
                "updated_at": now,
                "actor_type": actor_type,
                "audit_version": inc.audit_version + 1,
                "resolution_reason": resolution_reason if resolution_reason is not None else inc.resolution_reason,
                "delivery_status": delivery_status if delivery_status is not None else inc.delivery_status,
            }
        )
        cur.execute(
            "UPDATE incidents SET status=%s, audit_version=%s, updated_at=%s, data=%s WHERE incident_id=%s",
            (new.status, new.audit_version, now, Jsonb(new.model_dump(mode="json")), new.incident_id),
        )
        entry = TimelineEntry(
            at=now,
            type="TRANSITION",
            actor_type=actor_type,  # type: ignore[arg-type]
            from_status=inc.status,  # type: ignore[arg-type]
            to_status=to_status,  # type: ignore[arg-type]
            rule_version=rule_version,
            reasons=reasons,
        )
        cur.execute(
            "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
            (new.incident_id, now, Jsonb(entry.model_dump(mode="json"))),
        )
        cur.execute(
            "SELECT pg_notify(%s, %s)",
            (EVENTS_CHANNEL, json.dumps({"session_id": new.session_id, "incident_id": new.incident_id, "type": "incident"})),
        )
        return new

    def _locked_incident(self, cur, session_id: str, incident_id: str) -> Incident | None:
        row = cur.execute(
            "SELECT data FROM incidents WHERE incident_id=%s AND session_id=%s FOR UPDATE",
            (incident_id, session_id),
        ).fetchone()
        # Incidente de outra sessão é indistinguível de inexistente (RF25).
        return Incident.model_validate(row[0]) if row else None

    def _send_test_alert(self, cur, inc: Incident, now: datetime, actor: str, reasons: list[str]) -> Incident:
        """Política de alerta de TESTE (RF15): ALERT_PENDING → ALERT_SENT. Nenhum contato real."""
        inc = self._transition(
            cur, inc, "ALERT_SENT", "SYSTEM", life.ALERT_POLICY_VERSION,
            [*reasons, "test_alert_no_real_contact"], now, delivery_status="SENT",
        )
        return inc

    def manual_incident(self, session_id: str, subject_ref: str, reason: str | None, now: datetime) -> Incident:
        """RF13: pedido manual cria incidente de teste sem depender de sensores."""
        incident_id = f"inc-{uuid.uuid4().hex[:16]}"
        reasons = ["user:manual_help_request"]
        if reason:
            reasons.append(f"user_reason:{reason}")
        inc = Incident(
            incident_id=incident_id,
            session_id=session_id,
            subject_ref=subject_ref,
            status="ALERT_PENDING",
            source_event_ids=[],
            rule_version=life.MANUAL_RULE_VERSION,
            policy_version=life.ALERT_POLICY_VERSION,
            coverage_snapshot={},
            reasons=reasons,
            created_at=now,
            updated_at=now,
            delivery_status="PENDING",
            actor_type="USER",
            audit_version=1,
        )
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO incidents (incident_id, session_id, status, audit_version, created_at, updated_at, data) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (incident_id, session_id, inc.status, inc.audit_version, now, now, Jsonb(inc.model_dump(mode="json"))),
            )
            entry = TimelineEntry(
                at=now, type="TRANSITION", actor_type="USER", from_status=None,
                to_status="ALERT_PENDING", rule_version=life.MANUAL_RULE_VERSION, reasons=reasons,
            )
            cur.execute(
                "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
                (incident_id, now, Jsonb(entry.model_dump(mode="json"))),
            )
            inc = self._send_test_alert(cur, inc, now, "USER", ["manual_help"])
            notifier = getattr(self, "notifier", None)
            if notifier is not None:
                notifier.enqueue(cur, inc, now)
        return inc

    def check_in(self, session_id: str, incident_id: str, response: str, now: datetime) -> Incident | None:
        """RF15/RF16: resposta do usuário ao check-in."""
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            inc = self._locked_incident(cur, session_id, incident_id)
            if inc is None:
                return None
            if inc.status != "CHECK_IN":
                # rc18: repetir a mesma resposta já efetivada é idempotente (200, sem timeline).
                if response == "ok" and inc.status == "RESOLVED" and inc.resolution_reason == "user_reported_ok":
                    return inc
                if response == "need_help" and inc.status == "ALERT_SENT":
                    return inc
                raise life.InvalidTransition(inc.status, "RESOLVED" if response == "ok" else "ALERT_PENDING")
            if response == "ok":
                # "Estou bem" registra relato; não prova ausência de lesão (F05).
                return self._transition(
                    cur, inc, "RESOLVED", "USER", life.CHECKIN_RULE_VERSION,
                    ["user_reported_ok"], now, resolution_reason="user_reported_ok",
                )
            inc = self._transition(
                cur, inc, "ALERT_PENDING", "USER", life.CHECKIN_RULE_VERSION,
                ["user_requested_help"], now, delivery_status="PENDING",
            )
            return self._send_test_alert(cur, inc, now, "USER", ["user_requested_help"])

    def apply_checkin_timeouts(self, now: datetime) -> int:
        """RF15: timeout de check-in de demo (padrão 10 s) aplica a política de alerta de teste."""
        n = 0
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            rows = cur.execute(
                "SELECT incident_id, session_id, updated_at, data FROM incidents "
                "WHERE status='CHECK_IN' ORDER BY updated_at FOR UPDATE SKIP LOCKED"
            ).fetchall()
            for incident_id, session_id, updated_at, data in rows:
                if (now - updated_at).total_seconds() < life.CHECKIN_TIMEOUT_S:
                    continue
                inc = Incident.model_validate(data)
                inc = self._transition(
                    cur, inc, "ALERT_PENDING", "SYSTEM", life.CHECKIN_RULE_VERSION,
                    [f"check_in_timeout_{life.CHECKIN_TIMEOUT_S:g}s"], now, delivery_status="PENDING",
                )
                self._send_test_alert(cur, inc, now, "SYSTEM", ["check_in_timeout"])
                n += 1
        return n

    def receipt(self, session_id: str, incident_id: str, now: datetime) -> Incident | None:
        """RF17: confirmação técnica de recebimento do alerta pelo painel."""
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            inc = self._locked_incident(cur, session_id, incident_id)
            if inc is None:
                return None
            return self._transition(
                cur, inc, "RECEIVED", "SYSTEM", life.RECEIPT_RULE_VERSION,
                ["technical_receipt_confirmed"], now,
            )

    def acknowledge(self, session_id: str, incident_id: str, now: datetime) -> Incident | None:
        """RF18: cuidador reconhece o alerta; não significa atendimento."""
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            inc = self._locked_incident(cur, session_id, incident_id)
            if inc is None:
                return None
            return self._transition(
                cur, inc, "ACKNOWLEDGED", "CAREGIVER", life.ACK_RULE_VERSION,
                ["caregiver_acknowledged", "not_an_attendance_confirmation"], now,
            )

    def resolve(self, session_id: str, incident_id: str, reason: str, now: datetime) -> Incident | None:
        """RF19: resolução explícita com motivo; preserva evidências e transições anteriores."""
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor()
            inc = self._locked_incident(cur, session_id, incident_id)
            if inc is None:
                return None
            return self._transition(
                cur, inc, "RESOLVED", "CAREGIVER", life.RESOLVE_RULE_VERSION,
                [f"resolution_reason:{reason}"], now, resolution_reason=reason,
            )
