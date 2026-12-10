"""Parser for the "Daily Heartbeat Report" email (Binney St, 2026-12-10).

A Power Automate flow at Binney reads every BMS heartbeat email of the day
and sends ONE summary email:

    Subject: Daily Heartbeat Report- Binney
    Here are the daily Heartbeat Monitoring results for 12/9/2026 2:34 PM.

    | Property          | Heartbeat Received | Missing Heartbeat |
    | 21 Erie           | X                  |                   |
    | 675 Kendall (KSA) |                    | X                 |

This module turns that email into one row for `bms_heartbeat_reports`
(migration 0173). It is pure (no IMAP, no Supabase) so it can be tested with
`python bms_heartbeat_report.py`; gmail_alarms_poller.py does the fetching.

Rules:
  * The table is found by its header row (a cell reading "Property" plus a
    "received" and/or a "missing" column), so a forwarded copy with Outlook's
    wrapper tables around it parses the same way.
  * A property is online when its "Heartbeat Received" cell is marked and its
    "Missing Heartbeat" cell is not. Any text in a cell counts as a mark.
    No mark in either column is reported as missing — an empty row must not
    read as an all-clear.
  * The report time is the one in the sentence above the table, Eastern time.
    When the sentence is absent the caller's received time is used.
"""
from __future__ import annotations

import re
from datetime import datetime
from html.parser import HTMLParser
from zoneinfo import ZoneInfo

UTC = ZoneInfo("UTC")
SITE_TZ = ZoneInfo("America/New_York")

_WS_RE = re.compile(r"[\s ​]+")
_REPORT_TIME_RE = re.compile(
    r"results\s+for\s+(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP])\.?M",
    re.IGNORECASE,
)


def _clean(s: str) -> str:
    return _WS_RE.sub(" ", s or "").strip()


class _RowCollector(HTMLParser):
    """Collects every table row as (table number, cell texts). Nested tables
    are handled with a stack: text always lands in the innermost open cell,
    and every row remembers which table it sits in, so the rows of a wrapper
    table around the report are never read as properties."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[tuple[int, list[str]]] = []
        self._tables: list[int] = []  # open tables, innermost last
        self._table_seq = 0
        self._stack: list[list[list[str]]] = []  # open rows, each a list of cells (text chunks)
        self._in_cell: list[bool] = []
        self.text: list[str] = []
        self._skip = 0  # inside <style>/<script>

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script"):
            self._skip += 1
        elif tag == "table":
            self._table_seq += 1
            self._tables.append(self._table_seq)
        elif tag == "tr":
            self._stack.append([])
            self._in_cell.append(False)
        elif tag in ("td", "th") and self._stack:
            self._stack[-1].append([])
            self._in_cell[-1] = True
        elif tag in ("br", "p", "div"):
            self.text.append("\n")

    def handle_endtag(self, tag):
        if tag in ("style", "script"):
            self._skip = max(0, self._skip - 1)
        elif tag in ("td", "th") and self._stack:
            self._in_cell[-1] = False
        elif tag == "tr" and self._stack:
            cells = self._stack.pop()
            self._in_cell.pop()
            self.rows.append((self._tables[-1] if self._tables else 0, [_clean("".join(c)) for c in cells]))
            self.text.append("\n")
        elif tag == "table":
            if self._tables:
                self._tables.pop()
            self.text.append("\n")
        elif tag in ("p", "div"):
            self.text.append("\n")

    def handle_data(self, data):
        if self._skip:
            return
        self.text.append(data)
        if self._stack and self._in_cell[-1] and self._stack[-1]:
            self._stack[-1][-1].append(data)


def _rows_from_html(html: str) -> tuple[list[tuple[int, list[str]]], str]:
    p = _RowCollector()
    try:
        p.feed(html)
        p.close()
    except Exception:
        pass
    return p.rows, "".join(p.text)


def _rows_from_text(text: str) -> list[tuple[int, list[str]]]:
    """Plain-text fallback: only tab- or pipe-separated lines keep their
    columns, so only those are read."""
    rows: list[tuple[int, list[str]]] = []
    for line in (text or "").splitlines():
        if "\t" in line:
            rows.append((0, [_clean(c) for c in line.split("\t")]))
        elif line.count("|") >= 2:
            rows.append((0, [_clean(c) for c in line.strip().strip("|").split("|")]))
    return rows


def _header_columns(row: list[str]) -> tuple[int, int | None, int | None] | None:
    """(property, received, missing) column indexes if this is the header row."""
    prop = recv = miss = None
    for i, cell in enumerate(row):
        c = cell.lower()
        if prop is None and c in ("property", "properties", "building", "site"):
            prop = i
        elif miss is None and "missing" in c:
            miss = i
        elif recv is None and "received" in c:
            recv = i
    if prop is None or (recv is None and miss is None):
        return None
    return prop, recv, miss


def parse_results(rows: list[tuple[int, list[str]]]) -> list[dict]:
    """[{property, ok}] in the report's own order; [] when no table is found.
    Only rows of the table that holds the header row are read."""
    cols = None
    table = None
    out: list[dict] = []
    seen: set[str] = set()
    for table_no, row in rows:
        if cols is None:
            cols = _header_columns(row)
            table = table_no
            continue
        if table_no != table:
            continue
        prop_i, recv_i, miss_i = cols
        if prop_i >= len(row):
            continue
        name = row[prop_i]
        if not name or name.lower() in ("property", "total", "totals"):
            continue
        cell = lambda i: row[i] if i is not None and i < len(row) else ""  # noqa: E731
        received = bool(cell(recv_i)) if recv_i is not None else not bool(cell(miss_i))
        missing = bool(cell(miss_i)) if miss_i is not None else not received
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append({"property": name, "ok": received and not missing})
    return out


def parse_report_time(text: str) -> datetime | None:
    """"…results for 12/9/2026 2:34 PM." (Eastern) → aware UTC datetime."""
    m = _REPORT_TIME_RE.search(_clean(text))
    if not m:
        return None
    mo, d, y, h, mi, ap = m.groups()
    hour = int(h) % 12 + (12 if ap.upper() == "P" else 0)
    try:
        local = datetime(int(y), int(mo), int(d), hour, int(mi), tzinfo=SITE_TZ)
    except ValueError:
        return None
    return local.astimezone(UTC)


def parse_report(*, subject: str, text: str, html: str, received_at: datetime, site_code: str) -> dict | None:
    """One `bms_heartbeat_reports` row (minus gmail_msg_id), or None when the
    email holds no heartbeat table."""
    rows, html_text = _rows_from_html(html) if html else ([], "")
    results = parse_results(rows)
    if not results:
        results = parse_results(_rows_from_text(text))
    if not results:
        return None
    report_at = parse_report_time(html_text) or parse_report_time(text or "") or received_at
    missing = sum(1 for r in results if not r["ok"])
    return {
        "site_code":       site_code,
        "report_at_utc":   report_at.isoformat(),
        "received_at_utc": received_at.isoformat(),
        "results":         results,
        "total":           len(results),
        "missing":         missing,
        "subject_raw":     subject,
    }


# ---------- self-test: python bms_heartbeat_report.py ----------

def _selftest() -> None:
    def table(rows: list[tuple[str, str, str]]) -> str:
        body = "".join(
            f"<tr><td><p class=MsoNormal>{p}</p></td><td><p>{r}</p></td><td><p>{m}&nbsp;</p></td></tr>"
            for p, r, m in rows
        )
        return (
            "<html><head><style>td{border:1px solid}</style></head><body>"
            "<p>Here are the daily Heartbeat Monitoring results for 12/9/2026 2:34 PM.</p>"
            "<table><tr><th>Property</th><th>Heartbeat Received</th><th>Missing Heartbeat</th></tr>"
            f"{body}</table></body></html>"
        )

    rows = [("21 Erie", "X", ""), ("675 Kendall (KSA)", "", "X"), (" 134 Coolidge", "X", ""), ("65 Grove", "", "")]
    received = datetime(2026, 12, 9, 19, 35, tzinfo=UTC)
    rep = parse_report(subject="Daily Heartbeat Report- Binney", text="", html=table(rows), received_at=received, site_code="binney")
    assert rep is not None
    assert rep["results"] == [
        {"property": "21 Erie", "ok": True},
        {"property": "675 Kendall (KSA)", "ok": False},
        {"property": "134 Coolidge", "ok": True},
        {"property": "65 Grove", "ok": False},  # no mark at all is not an all-clear
    ], rep["results"]
    assert rep["total"] == 4 and rep["missing"] == 2
    assert rep["report_at_utc"] == "2026-12-09T19:34:00+00:00", rep["report_at_utc"]  # 2:34 PM EST

    # Forwarded copy: Outlook wraps the report in its own layout table.
    fw = f"<table><tr><td><b>From:</b> someone</td></tr><tr><td>{table(rows)}</td></tr></table>"
    rep2 = parse_report(subject="FW: Daily Heartbeat Report- Binney", text="", html=fw, received_at=received, site_code="binney")
    assert rep2 is not None and rep2["results"] == rep["results"], rep2

    # Summer time, and a tab-separated plain-text body with no sentence.
    assert parse_report_time("results for 7/4/2026 9:05 AM").isoformat() == "2026-07-04T13:05:00+00:00"
    rep3 = parse_report(subject="s", text="Property\tHeartbeat Received\tMissing Heartbeat\n21 Erie\tX\t\n40 Erie\t\tX\n",
                        html="", received_at=received, site_code="binney")
    assert rep3 is not None and [r["ok"] for r in rep3["results"]] == [True, False]
    assert rep3["report_at_utc"] == received.isoformat()

    # Not a report.
    assert parse_report(subject="hello", text="no table here", html="<p>hi</p>", received_at=received, site_code="binney") is None
    print("bms_heartbeat_report: all checks passed")


if __name__ == "__main__":
    _selftest()
