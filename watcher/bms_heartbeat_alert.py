"""Binney BMS heartbeat — alert emails (user 2026-12-10: "send me a email when
no email or buildings has no heartbeat. make it 24.5hrs after the last one").

Called at the tail of gmail_alarms_poller.main() after the Binney "Daily
Heartbeat Report" emails have been read and stored (bms_heartbeat_reports,
migration 0173). Two alerts, both to ALERT_RECIPIENT over Gmail SMTP with the
poller's own GMAIL_USER / GMAIL_APP_PASSWORD:

  missing — the latest report lists buildings with no heartbeat. One email
            per report, naming each building and the report it first went
            missing in. Only for a report that is still current (not older
            than LATE_HOURS), so an old report forwarded by hand stays quiet.

  late    — no report has arrived LATE_HOURS (24.5 h) after the time of the
            last one. The report comes every day of the week at about the
            same time. One email when it goes late, then a reminder every
            24 h for as long as nothing arrives.

The dashboard turns amber at the same 24.5 h (web/src/lib/
bmsHeartbeatReport.ts, REPORT_STALE_HOURS) — keep the two numbers together.

Dedupe: bms_heartbeat_alerts (migration 0174), UNIQUE(site_code, kind,
alert_key). The INSERT is the claim — the run that inserts the row sends the
email; if the send fails the row is deleted so the next run tries again.

plan_alerts() is pure (no SMTP, no Supabase): `python bms_heartbeat_alert.py`
runs its self-test and sends nothing.
"""
from __future__ import annotations

import os
import smtplib
import sys
from datetime import datetime, timedelta
from email.message import EmailMessage
from zoneinfo import ZoneInfo

UTC = ZoneInfo("UTC")
EASTERN = ZoneInfo("America/New_York")
ALERT_RECIPIENT = "jie.lao@cwservices.com"
SITE_CODE = "binney"
SITE_LABEL = "Binney St"
DASHBOARD_URL = "https://claudemadedashboard1.vercel.app/binney/manager"

LATE_HOURS = 24.5          # a report is late this long after the last one
LATE_REMIND_HOURS = 24.0   # then one reminder per this many hours
HISTORY = 21               # reports read for the "missing since" walk


def _parse_ts(s: str) -> datetime:
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _et(dt: datetime, with_year: bool = False) -> str:
    """12/9 2:34 PM (Eastern)."""
    l = dt.astimezone(EASTERN)
    h = l.hour % 12 or 12
    day = f"{l.month}/{l.day}/{l.year}" if with_year else f"{l.month}/{l.day}"
    return f"{day} {h}:{l.minute:02d} {'AM' if l.hour < 12 else 'PM'}"


def _key(name: str) -> str:
    return (name or "").strip().lower()


def plan_alerts(reports: list[dict], now: datetime, late_hours: float = LATE_HOURS) -> list[dict]:
    """The alerts that are due now, before dedupe. Each: {kind, alert_key,
    report_at_utc, subject, body, detail}. `reports` = bms_heartbeat_reports
    rows (any order; a forwarded duplicate of the same report counts once)."""
    seen: set[datetime] = set()
    rows = []
    for r in sorted(reports, key=lambda r: _parse_ts(r["report_at_utc"]), reverse=True):
        at = _parse_ts(r["report_at_utc"])
        if at in seen:
            continue
        seen.add(at)
        rows.append((at, r.get("results") or []))
    if not rows:
        return []

    latest_at, latest = rows[0]
    hours = (now - latest_at).total_seconds() / 3600.0
    missing = [x["property"] for x in latest if not x.get("ok")]
    total = len(latest)
    out: list[dict] = []

    if missing and hours <= late_hours:
        ok_in = [{_key(x["property"]): bool(x.get("ok")) for x in res} for _, res in rows]
        lines = []
        detail = []
        for name in missing:
            n = 1
            while n < len(rows) and ok_in[n].get(_key(name)) is False:
                n += 1
            since = rows[n - 1][0]
            if n == 1:
                note = "new in this report"
            elif n == len(rows):
                note = f"missing in every report since {_et(since)} or earlier"
            else:
                note = f"missing since the {_et(since)} report"
            lines.append(f"  - {name} — {note}")
            detail.append({"property": name, "since": since.isoformat(), "reports": n})
        out.append({
            "kind": "missing",
            "alert_key": latest_at.isoformat(),
            "report_at_utc": latest_at.isoformat(),
            "subject": f"[Binney BMS heartbeat] {len(missing)} building(s) not reporting — {_et(latest_at)}",
            "body": [
                f"Daily Heartbeat Report for {_et(latest_at, True)} ({SITE_LABEL}):",
                f"{len(missing)} of {total} buildings did not send a BMS heartbeat.",
                "",
                *lines,
                "",
                f"The other {total - len(missing)} are online.",
                "",
                f"Dashboard: {DASHBOARD_URL}",
            ],
            "detail": {"missing": detail, "total": total},
        })

    if hours > late_hours:
        n = int((hours - late_hours) // LATE_REMIND_HOURS)  # 0 = first alert, 1+ = reminders
        still = (f" That report had {len(missing)} of {total} buildings missing: {', '.join(missing)}."
                 if missing else f" In that report all {total} buildings were online.")
        out.append({
            "kind": "late",
            "alert_key": f"{latest_at.isoformat()}#{n}",
            "report_at_utc": latest_at.isoformat(),
            "subject": f"[Binney BMS heartbeat] No daily report since {_et(latest_at)}"
                       + (f" (reminder {n})" if n else ""),
            "body": [
                f"No Daily Heartbeat Report email for {SITE_LABEL} has reached the dashboard",
                f"for {hours:.1f} hours. The last one was for {_et(latest_at, True)}." + still,
                "",
                "The dashboard is still showing that last report. Things to check:",
                "  - was today's \"Daily Heartbeat Report- Binney\" email sent at all;",
                "  - did the Outlook rule move it to the \"Binney BMS Heart Beat\" folder;",
                "  - did the Power Automate flow that forwards that folder to Gmail run.",
                "",
                f"A report is expected every day; this alert goes out {late_hours:g} hours after the",
                f"last report and repeats every {LATE_REMIND_HOURS:g} hours until a new one arrives.",
                "",
                f"Dashboard: {DASHBOARD_URL}",
            ],
            "detail": {"hours_since": round(hours, 1), "reminder": n},
        })
    return out


def _smtp_send(subject: str, body_lines: list[str]) -> bool:
    """Send one plain-text email to ALERT_RECIPIENT. False = not configured."""
    user = os.environ.get("GMAIL_USER", "").strip()
    pw = os.environ.get("GMAIL_APP_PASSWORD", "").replace(" ", "")
    if not user or not pw:
        print("WARN: GMAIL_USER / GMAIL_APP_PASSWORD not set — skipping heartbeat alert email", file=sys.stderr)
        return False
    msg = EmailMessage()
    msg["From"] = user
    msg["To"] = ALERT_RECIPIENT
    msg["Subject"] = subject
    msg.set_content("\n".join(body_lines))
    with smtplib.SMTP("smtp.gmail.com", 587, timeout=20) as s:
        s.starttls()
        s.login(user, pw)
        s.send_message(msg)
    return True


def _claim(client, alert: dict) -> int | None:
    """Insert the dedupe row; its id when THIS run should send, else None."""
    try:
        res = client.table("bms_heartbeat_alerts").insert({
            "site_code": SITE_CODE,
            "kind": alert["kind"],
            "alert_key": alert["alert_key"],
            "report_at_utc": alert["report_at_utc"],
            "detail": alert["detail"],
            "recipient": ALERT_RECIPIENT,
        }).execute()
        return res.data[0]["id"] if res.data else None
    except Exception as e:
        msg = str(e)
        if "duplicate" in msg.lower() or "unique" in msg.lower() or "23505" in msg:
            return None  # already sent
        print(f"WARN: failed to claim heartbeat alert {alert['kind']} {alert['alert_key']}: {e}", file=sys.stderr)
        return None


def run_heartbeat_alerts(client, now: datetime | None = None, send=_smtp_send) -> None:
    """Entry point — called by gmail_alarms_poller after its DB writes."""
    now = now or datetime.now(UTC)
    late_hours = float(os.environ.get("BINNEY_HB_LATE_HOURS", "") or LATE_HOURS)
    res = (client.table("bms_heartbeat_reports")
           .select("report_at_utc, results")
           .eq("site_code", SITE_CODE)
           .order("report_at_utc", desc=True)
           .limit(HISTORY)
           .execute())
    for alert in plan_alerts(res.data or [], now, late_hours):
        row_id = _claim(client, alert)
        if row_id is None:
            continue
        sent = False
        try:
            sent = send(alert["subject"], alert["body"])
        except Exception as e:
            print(f"WARN: heartbeat alert email failed ({alert['kind']}): {e}", file=sys.stderr)
        if sent:
            print(f"[ok] sent heartbeat alert to {ALERT_RECIPIENT}: {alert['subject']}")
        else:
            # Not sent: release the claim so the next run tries again.
            try:
                client.table("bms_heartbeat_alerts").delete().eq("id", row_id).execute()
            except Exception as e:
                print(f"WARN: could not release heartbeat alert claim {row_id}: {e}", file=sys.stderr)


# ---------- self-test: python bms_heartbeat_alert.py (sends nothing) ----------

def _selftest() -> None:
    def rep(at: datetime, missing: list[str]) -> dict:
        names = ["21 Erie", "40 Erie", "675 Kendall (KSA)", "AIP Garage"]
        return {"report_at_utc": at.isoformat(), "results": [{"property": n, "ok": n not in missing} for n in names]}

    t0 = datetime(2026, 12, 9, 19, 34, tzinfo=UTC)  # 12/9 2:34 PM ET
    day = timedelta(days=1)

    # All online, report current → nothing.
    assert plan_alerts([rep(t0, [])], t0 + timedelta(hours=3)) == []
    assert plan_alerts([], t0) == []

    # Missing buildings in a current report → one "missing" alert with the streaks.
    reports = [rep(t0, ["40 Erie", "AIP Garage"]), rep(t0 - day, ["40 Erie"]), rep(t0 - 2 * day, [])]
    (a,) = plan_alerts(reports, t0 + timedelta(minutes=5))
    assert a["kind"] == "missing" and a["alert_key"] == t0.isoformat()
    assert a["subject"] == "[Binney BMS heartbeat] 2 building(s) not reporting — 12/9 2:34 PM", a["subject"]
    body = "\n".join(a["body"])
    assert "  - 40 Erie — missing since the 12/8 2:34 PM report" in body, body
    assert "  - AIP Garage — new in this report" in body, body
    assert "2 of 4 buildings" in body and "The other 2 are online." in body

    # A forwarded duplicate of the same report changes nothing.
    assert plan_alerts(reports + [rep(t0, ["40 Erie", "AIP Garage"])], t0 + timedelta(minutes=5)) == [a]

    # 24.4 h: still quiet. 24.6 h: late (first). The stale report's missing list is not re-sent.
    assert plan_alerts([rep(t0, [])], t0 + timedelta(hours=24.4)) == []
    (l,) = plan_alerts([rep(t0, ["40 Erie"])], t0 + timedelta(hours=24.6))
    assert l["kind"] == "late" and l["alert_key"] == f"{t0.isoformat()}#0"
    assert l["subject"] == "[Binney BMS heartbeat] No daily report since 12/9 2:34 PM", l["subject"]
    assert "1 of 4 buildings missing: 40 Erie" in "\n".join(l["body"])

    # Reminders: a new key every 24 h after the first.
    (l1,) = plan_alerts([rep(t0, [])], t0 + timedelta(hours=48.4))
    assert l1["alert_key"] == f"{t0.isoformat()}#0"
    (l2,) = plan_alerts([rep(t0, [])], t0 + timedelta(hours=48.6))
    assert l2["alert_key"] == f"{t0.isoformat()}#1" and l2["subject"].endswith("(reminder 1)")

    # run_heartbeat_alerts: claim → send once; a second run is a no-op; a failed send releases the claim.
    class _Q:
        def __init__(self, db, table): self.db, self.table, self.op, self.row, self.rid = db, table, "select", None, None
        def select(self, *_a, **_k): return self
        def eq(self, col, val):
            if col == "id": self.rid = val
            return self
        def order(self, *_a, **_k): return self
        def limit(self, *_a): return self
        def insert(self, row): self.op, self.row = "insert", row; return self
        def delete(self): self.op = "delete"; return self
        def execute(self):
            class R: data = None
            r = R()
            if self.table == "bms_heartbeat_reports":
                r.data = self.db["reports"]
            elif self.op == "insert":
                k = (self.row["site_code"], self.row["kind"], self.row["alert_key"])
                if k in self.db["alerts"]:
                    raise RuntimeError("duplicate key value violates unique constraint (23505)")
                self.db["seq"] += 1
                self.db["alerts"][k] = self.db["seq"]
                r.data = [{"id": self.db["seq"]}]
            elif self.op == "delete":
                self.db["alerts"] = {k: v for k, v in self.db["alerts"].items() if v != self.rid}
            return r
    class _C:
        def __init__(self, reports): self.db = {"reports": reports, "alerts": {}, "seq": 0}
        def table(self, name): return _Q(self.db, name)

    sent: list[str] = []
    ok_send = lambda subject, body: (sent.append(subject), True)[1]  # noqa: E731
    c = _C(reports)
    run_heartbeat_alerts(c, now=t0 + timedelta(minutes=5), send=ok_send)
    run_heartbeat_alerts(c, now=t0 + timedelta(minutes=10), send=ok_send)
    assert len(sent) == 1 and len(c.db["alerts"]) == 1, (sent, c.db)
    run_heartbeat_alerts(c, now=t0 + timedelta(hours=25), send=ok_send)   # late, first
    run_heartbeat_alerts(c, now=t0 + timedelta(hours=30), send=ok_send)   # same late slot
    assert len(sent) == 2 and sent[1].startswith("[Binney BMS heartbeat] No daily report"), sent

    c2 = _C(reports)
    def bad_send(subject, body): raise OSError("smtp down")
    run_heartbeat_alerts(c2, now=t0 + timedelta(minutes=5), send=bad_send)
    assert c2.db["alerts"] == {}, c2.db  # claim released
    run_heartbeat_alerts(c2, now=t0 + timedelta(minutes=10), send=ok_send)
    assert len(sent) == 3 and len(c2.db["alerts"]) == 1
    print("bms_heartbeat_alert: all checks passed (no email sent)")


if __name__ == "__main__":
    _selftest()
