#!/usr/bin/env python3
"""
export_logins.py — Export an Excel dataset of who logged in and when.

Reads the platform's JSON datastore (the same file server.js writes) and
produces a formatted .xlsx workbook with two sheets:

  1. "Login Events" — one row per login/registration event:
        Email, Name, Group, Event (register/login), Login Time (IST + UTC)
  2. "Users" — one row per registered candidate with their first and last
        login times and total login count.

Usage:
    python3 export_logins.py                       # reads ./data.json -> logins.xlsx
    python3 export_logins.py data.json out.xlsx    # explicit paths
    DB_PATH=/path/data.json python3 export_logins.py

No external services required. openpyxl only.
"""
import json
import os
import sys
from datetime import datetime, timezone, timedelta

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

IST = timezone(timedelta(hours=5, minutes=30))  # Asia/Kolkata

HEADER_FILL = PatternFill("solid", fgColor="1F2937")
HEADER_FONT = Font(name="Arial", bold=True, color="FFFFFF", size=11)
CELL_FONT = Font(name="Arial", size=10)
GROUP_FILLS = {
    "gamified": PatternFill("solid", fgColor="E8F0FE"),
    "traditional": PatternFill("solid", fgColor="F3F4F6"),
}
THIN = Side(style="thin", color="D1D5DB")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def parse_iso(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


def fmt(dt, tz):
    if dt is None:
        return ""
    return dt.astimezone(tz).strftime("%Y-%m-%d %H:%M:%S")


def load_db(path):
    if not os.path.exists(path):
        return {"users": [], "logins": []}
    with open(path, "r", encoding="utf-8") as f:
        raw = f.read().strip()
    if not raw:
        return {"users": [], "logins": []}
    d = json.loads(raw)
    d.setdefault("users", [])
    d.setdefault("logins", [])
    return d


def style_header(ws, headers):
    for col, title in enumerate(headers, start=1):
        c = ws.cell(row=1, column=col, value=title)
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = Alignment(horizontal="left", vertical="center")
        c.border = BORDER
    ws.freeze_panes = "A2"


def autosize(ws, headers, widths=None):
    for col, title in enumerate(headers, start=1):
        letter = get_column_letter(col)
        if widths and col - 1 < len(widths) and widths[col - 1]:
            ws.column_dimensions[letter].width = widths[col - 1]
        else:
            longest = len(str(title))
            for row in ws.iter_rows(min_col=col, max_col=col, min_row=2):
                v = row[0].value
                if v is not None:
                    longest = max(longest, len(str(v)))
            ws.column_dimensions[letter].width = min(max(longest + 3, 12), 42)


def build(db, out_path):
    users = {u["id"]: u for u in db["users"]}
    logins = sorted(db["logins"], key=lambda r: r.get("login_at") or "")

    wb = Workbook()

    # ---- Sheet 1: Login Events ----
    ws = wb.active
    ws.title = "Login Events"
    headers = ["#", "Email", "Name", "Group", "Event", "Login Time (IST)", "Login Time (UTC)"]
    style_header(ws, headers)
    for i, rec in enumerate(logins, start=1):
        u = users.get(rec.get("user_id"), {})
        dt = parse_iso(rec.get("login_at"))
        group = u.get("assigned_group", "")
        row = [
            i,
            rec.get("email", u.get("email", "")),
            u.get("full_name", ""),
            group,
            rec.get("event", "login"),
            fmt(dt, IST),
            fmt(dt, timezone.utc),
        ]
        for col, val in enumerate(row, start=1):
            c = ws.cell(row=i + 1, column=col, value=val)
            c.font = CELL_FONT
            c.border = BORDER
            if group in GROUP_FILLS:
                c.fill = GROUP_FILLS[group]
    autosize(ws, headers, widths=[5, 28, 22, 14, 12, 22, 22])

    # ---- Sheet 2: Users (first/last login, count) ----
    ws2 = wb.create_sheet("Users")
    headers2 = ["#", "Email", "Name", "Group", "Registered (IST)",
                "First Login (IST)", "Last Login (IST)", "Total Logins"]
    style_header(ws2, headers2)
    by_user = {}
    for rec in logins:
        by_user.setdefault(rec.get("user_id"), []).append(rec)
    for i, u in enumerate(sorted(db["users"], key=lambda x: x.get("id", 0)), start=1):
        events = sorted(by_user.get(u["id"], []), key=lambda r: r.get("login_at") or "")
        times = [parse_iso(r.get("login_at")) for r in events if parse_iso(r.get("login_at"))]
        group = u.get("assigned_group", "")
        row = [
            i,
            u.get("email", ""),
            u.get("full_name", ""),
            group,
            fmt(parse_iso(u.get("created_at")), IST),
            fmt(times[0], IST) if times else "",
            fmt(times[-1], IST) if times else "",
            len(events),
        ]
        for col, val in enumerate(row, start=1):
            c = ws2.cell(row=i + 1, column=col, value=val)
            c.font = CELL_FONT
            c.border = BORDER
            if group in GROUP_FILLS:
                c.fill = GROUP_FILLS[group]
    autosize(ws2, headers2, widths=[5, 28, 22, 14, 22, 22, 22, 13])

    wb.save(out_path)
    return len(logins), len(db["users"])


def main():
    db_path = None
    out_path = "logins.xlsx"
    args = [a for a in sys.argv[1:]]
    if len(args) >= 1:
        db_path = args[0]
    if len(args) >= 2:
        out_path = args[1]
    if db_path is None:
        db_path = os.environ.get("DB_PATH", "data.json")
    db = load_db(db_path)
    n_logins, n_users = build(db, out_path)
    print(f"Wrote {out_path}: {n_logins} login events across {n_users} users (source: {db_path})")


if __name__ == "__main__":
    main()
