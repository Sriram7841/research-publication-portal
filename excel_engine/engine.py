#!/usr/bin/env python3
"""
Excel engine for the Research Publication Portal.

Commands (JSON request on stdin, JSON response on stdout):

  inspect            {"path": str, "ext": "xlsx"|"xls"|"csv"}
      -> {"fileType", "sheets": [{"name", "headerRow", "headers", "rowCount",
                                  "rows": [{"row": int, "cells": [str|None], "links": {colIdx: url}}]}],
          "warnings": [...]}

  export_updated     {"path", "ext", "out", "sheets": {sheetName: {"headerRow": int,
                       "rows": {rowNumber: {colName: value}}}}, "columns": [colName, ...]}
      Writes a copy of the original workbook with the extra columns appended
      (or refreshed if they already exist). Original sheets, rows and columns
      are preserved; the original Paper_Link column is never touched.

  export_updated_many {"items": [<export_updated request>...], "zip": out_zip_path,
                       "names": [arcname,...]}

  export_consolidated {"out", "sheetName", "columns": [str], "rows": [[...]],
                       "linkColumns": [colName, ...]}

Uses pandas (CSV / legacy .xls reading) and openpyxl (xlsx read/write).
"""
from __future__ import annotations

import csv
import datetime as _dt
import io
import json
import os
import re
import sys
import zipfile

# openpyxl uses defusedxml automatically when it is installed (protects against XML attacks)
import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

MAX_ROWS_PER_SHEET = 50_000
MAX_COLS = 200
MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024  # zip-bomb guard for .xlsx
HEADER_SCAN_ROWS = 25

HEADER_HINTS = {
    "batch", "batchno", "project", "projectname", "title", "paper", "papertitle", "research",
    "author", "student", "name", "htno", "hallticket", "rollno", "regno", "mail", "email",
    "guide", "guidename", "guideemail", "department", "dept", "branch", "academicyear", "year",
    "link", "paperlink", "pdf", "pdflink", "doi", "zenodo", "journal", "volume", "issue",
    "abstract", "keywords", "pages", "sno", "slno",
}

URL_RE = re.compile(r"^https?://", re.I)


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def cell_to_str(v):
    """Render a cell value as text without altering its meaning."""
    if v is None:
        return None
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, float):
        if v != v:  # NaN
            return None
        if v.is_integer():
            return str(int(v))
        return repr(v)
    if isinstance(v, (_dt.datetime,)):
        if v.time() == _dt.time(0, 0):
            return v.date().isoformat()
        return v.isoformat(sep=" ")
    if isinstance(v, _dt.date):
        return v.isoformat()
    s = str(v)
    if s.strip() == "":
        return None
    return s


def header_score(cells):
    texts = [c for c in cells if isinstance(c, str) and c.strip()]
    if len(texts) < 2:
        return -1
    hint_hits = 0
    for t in texts:
        n = norm(t)
        n_nodigit = re.sub(r"\d+$", "", n)
        if n in HEADER_HINTS or n_nodigit in HEADER_HINTS or any(n.startswith(h) for h in ("author", "mail", "email", "htno", "student")):
            hint_hits += 1
    urls = sum(1 for t in texts if URL_RE.match(t.strip()))
    return hint_hits * 3 + len(texts) - urls * 5


def detect_header(grid):
    best_idx, best_score = 0, -1
    for i, row in enumerate(grid[:HEADER_SCAN_ROWS]):
        s = header_score(row)
        if s > best_score:
            best_idx, best_score = i, s
    return best_idx


def build_sheet(name, grid, links_by_pos, warnings):
    """grid: list of rows (list of raw values), 0-based. links_by_pos: {(r,c): url}."""
    if not grid:
        return {"name": name, "headerRow": None, "headers": [], "rowCount": 0, "rows": []}
    width = min(max((len(r) for r in grid), default=0), MAX_COLS)
    grid = [list(r[:width]) + [None] * (width - len(r[:width])) for r in grid]
    h = detect_header(grid)
    headers_raw = [cell_to_str(v) for v in grid[h]]
    # trim trailing empty header columns that also have no data
    last = width
    while last > 0 and headers_raw[last - 1] is None and all(
        (r[last - 1] is None or cell_to_str(r[last - 1]) is None) for r in grid[h + 1:]
    ):
        last -= 1
    headers = []
    seen = {}
    for i in range(last):
        base = (headers_raw[i] or f"Column_{get_column_letter(i + 1)}").strip()
        k = base
        if k in seen:
            seen[k] += 1
            k = f"{base} ({seen[base]})"
        else:
            seen[k] = 1
        headers.append(k)
    rows = []
    for ri in range(h + 1, len(grid)):
        cells = [cell_to_str(v) for v in grid[ri][:last]]
        if all(c is None for c in cells):
            continue
        links = {}
        for ci in range(last):
            url = links_by_pos.get((ri, ci))
            if url:
                links[str(ci)] = url
        rows.append({"row": ri + 1, "cells": cells, "links": links})
        if len(rows) >= MAX_ROWS_PER_SHEET:
            warnings.append(f"Sheet '{name}' truncated at {MAX_ROWS_PER_SHEET} rows")
            break
    return {"name": name, "headerRow": h + 1, "headers": headers, "rowCount": len(rows), "rows": rows}


def guard_zip(path):
    try:
        with zipfile.ZipFile(path) as z:
            total = sum(i.file_size for i in z.infolist())
            if total > MAX_UNCOMPRESSED_BYTES:
                raise ValueError("Workbook expands to an unsafe size; refusing to open")
            names = set(z.namelist())
            if "xl/workbook.xml" not in names and "xl/workbook.bin" not in names:
                raise ValueError("File is not a valid .xlsx workbook")
            if "xl/workbook.bin" in names:
                raise ValueError(".xlsb files are not supported")
    except zipfile.BadZipFile:
        raise ValueError("File is not a valid .xlsx workbook (corrupt or wrong format)")


def inspect_xlsx(path):
    guard_zip(path)
    wb = openpyxl.load_workbook(path, data_only=True)  # full mode: needed for hyperlinks + merged cells
    sheets, warnings = [], []
    for ws in wb.worksheets:
        if ws.sheet_state != "visible":
            warnings.append(f"Hidden sheet '{ws.title}' included")
        max_r = min(ws.max_row or 0, MAX_ROWS_PER_SHEET + HEADER_SCAN_ROWS)
        max_c = min(ws.max_column or 0, MAX_COLS)
        grid = [[None] * max_c for _ in range(max_r)]
        links = {}
        for row in ws.iter_rows(min_row=1, max_row=max_r, max_col=max_c):
            for c in row:
                if not hasattr(c, "column") or c.column is None:
                    continue
                r0, c0 = c.row - 1, c.column - 1
                grid[r0][c0] = c.value
                hl = getattr(c, "hyperlink", None)
                if hl is not None and hl.target:
                    links[(r0, c0)] = hl.target
                elif isinstance(c.value, str) and c.value.upper().startswith("=HYPERLINK("):
                    m = re.search(r'HYPERLINK\(\s*"([^"]+)"', c.value, re.I)
                    if m:
                        links[(r0, c0)] = m.group(1)
        # forward-fill merged ranges so every covered cell carries the merged value
        for rng in ws.merged_cells.ranges:
            v = grid[rng.min_row - 1][rng.min_col - 1] if rng.min_row <= max_r and rng.min_col <= max_c else None
            lk = links.get((rng.min_row - 1, rng.min_col - 1))
            for r in range(rng.min_row, min(rng.max_row, max_r) + 1):
                for cc in range(rng.min_col, min(rng.max_col, max_c) + 1):
                    grid[r - 1][cc - 1] = v
                    if lk:
                        links[(r - 1, cc - 1)] = lk
        sheets.append(build_sheet(ws.title, grid, links, warnings))
    return {"fileType": "xlsx", "sheets": sheets, "warnings": warnings}


def inspect_xls(path):
    import pandas as pd
    book = pd.read_excel(path, sheet_name=None, header=None, engine="xlrd", dtype=object)
    sheets, warnings = [], []
    for name, df in book.items():
        df = df.where(df.notna(), None)
        grid = df.values.tolist()
        sheets.append(build_sheet(str(name), grid, {}, warnings))
    warnings.append("Legacy .xls: embedded hyperlinks are not readable; cell text is used")
    return {"fileType": "xls", "sheets": sheets, "warnings": warnings}


def read_csv_grid(path):
    raw = open(path, "rb").read()
    if b"\x00" in raw[:8192]:
        raise ValueError("CSV file appears to be binary")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    return [row for row in csv.reader(io.StringIO(text), dialect)], dialect


def inspect_csv(path):
    import pandas as pd  # pandas used to validate the table structure
    grid, dialect = read_csv_grid(path)
    pd.DataFrame(grid)  # raises on pathological input
    warnings = []
    sheet = build_sheet("CSV", [[(v if v != "" else None) for v in r] for r in grid], {}, warnings)
    return {"fileType": "csv", "sheets": [sheet], "warnings": warnings}


def cmd_inspect(req):
    ext = req["ext"]
    path = req["path"]
    if ext == "xlsx":
        return inspect_xlsx(path)
    if ext == "xls":
        return inspect_xls(path)
    if ext == "csv":
        return inspect_csv(path)
    raise ValueError(f"Unsupported file type: {ext}")


# ------------------------------------------------------------------ exports

HEADER_FILL = PatternFill("solid", fgColor="1F3A68")
HEADER_FONT = Font(bold=True, color="FFFFFF")


def _apply_updates_ws(ws, spec, columns):
    hr = int(spec["headerRow"])
    max_c = ws.max_column
    existing = {}
    for c in range(1, max_c + 1):
        v = ws.cell(row=hr, column=c).value
        if isinstance(v, str) and v.strip() in columns:
            existing[v.strip()] = c
    col_idx = {}
    next_col = max_c + 1
    # copy look of the last original header cell
    ref = ws.cell(row=hr, column=max(1, max_c))
    for name in columns:
        if name in existing:
            col_idx[name] = existing[name]
        else:
            col_idx[name] = next_col
            cell = ws.cell(row=hr, column=next_col, value=name)
            if ref.has_style:
                cell.font = ref.font.copy()
                cell.fill = ref.fill.copy()
                cell.border = ref.border.copy()
                cell.alignment = ref.alignment.copy()
            else:
                cell.font = Font(bold=True)
            ws.column_dimensions[get_column_letter(next_col)].width = 28 if name != "Publication_Status" else 18
            next_col += 1
    for row_str, values in spec["rows"].items():
        r = int(row_str)
        for name in columns:
            v = values.get(name)
            cell = ws.cell(row=r, column=col_idx[name], value=v if v not in ("",) else None)
            _as_text(cell, v)
            if isinstance(v, str) and URL_RE.match(v):
                cell.hyperlink = v
                cell.font = Font(color="1F3A68", underline="single")


def _as_text(cell, v):
    """Store strings starting with '=' as text so data can never become a formula."""
    if isinstance(v, str) and v.startswith("="):
        cell.data_type = "s"


def _add_summary_sheet(wb, summary):
    """Insert the publication summary (Journal Name, Title, Author Names, Abstract,
    Paper Link, DOI Link) as the FIRST sheet. Original sheets follow unchanged."""
    if not summary:
        return
    name = summary.get("sheetName", "Updated Links")[:31]
    while name in wb.sheetnames:
        name = (name[:28] + " 2")[:31]
    ws = wb.create_sheet(name, 0)
    columns = summary["columns"]
    link_cols = set(summary.get("linkColumns", []))
    ws.append(columns)
    for c in range(1, len(columns) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(vertical="center")
    for row in summary["rows"]:
        ws.append([("" if v is None else v) for v in row])
        r = ws.max_row
        for i, v in enumerate(row):
            cell = ws.cell(row=r, column=i + 1)
            _as_text(cell, v)
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            if columns[i] in link_cols and isinstance(v, str) and URL_RE.match(v):
                cell.hyperlink = v
                cell.font = Font(color="1F3A68", underline="single")
    widths = {"Journal Name": 34, "Title": 50, "Author Names": 36, "Abstract": 70, "Paper Link": 45, "DOI Link": 40}
    for i, col in enumerate(columns, start=1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(col, 24)
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    wb.active = 0
    for other in wb.worksheets[1:]:
        other.sheet_view.tabSelected = False


def cmd_export_updated(req):
    ext, path, out, columns = req["ext"], req["path"], req["out"], req["columns"]
    sheets = req["sheets"]
    summary = req.get("summary")
    if ext == "xlsx":
        guard_zip(path)
        wb = openpyxl.load_workbook(path)  # keeps formulas, styles, all sheets
        for ws in wb.worksheets:
            if ws.title in sheets:
                _apply_updates_ws(ws, sheets[ws.title], columns)
        _add_summary_sheet(wb, summary)
        wb.save(out)
    elif ext == "xls":
        import pandas as pd
        book = pd.read_excel(path, sheet_name=None, header=None, engine="xlrd", dtype=object)
        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        for name, df in book.items():
            ws = wb.create_sheet(str(name)[:31])
            for row in df.where(df.notna(), None).values.tolist():
                ws.append(row)
            if str(name) in sheets:
                _apply_updates_ws(ws, sheets[str(name)], columns)
        _add_summary_sheet(wb, summary)
        wb.save(out)
    elif ext == "csv":
        grid, dialect = read_csv_grid(path)
        spec = sheets.get("CSV")
        if spec:
            hr = int(spec["headerRow"])
            width = max(len(r) for r in grid) if grid else 0
            header = grid[hr - 1] + [""] * (width - len(grid[hr - 1]))
            existing = {h.strip(): i for i, h in enumerate(header) if h and h.strip() in columns}
            for name in columns:
                if name not in existing:
                    existing[name] = len(header)
                    header.append(name)
            grid[hr - 1] = header
            for r_str, values in spec["rows"].items():
                ri = int(r_str) - 1
                row = grid[ri] + [""] * (len(header) - len(grid[ri]))
                for name in columns:
                    v = values.get(name)
                    row[existing[name]] = "" if v is None else str(v)
                grid[ri] = row
        if summary:
            # CSV source: deliver a workbook = summary sheet + the original data (with added columns)
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "Original Data"
            for row in grid:
                ws.append(row)
                for i, v in enumerate(row):
                    _as_text(ws.cell(row=ws.max_row, column=i + 1), v)
            _add_summary_sheet(wb, summary)
            wb.save(out)
        else:
            with open(out, "w", newline="", encoding="utf-8-sig") as fh:
                w = csv.writer(fh)
                w.writerows(grid)
    else:
        raise ValueError(f"Unsupported file type: {ext}")
    return {"ok": True, "out": out}


def cmd_export_updated_many(req):
    outs = []
    for item in req["items"]:
        cmd_export_updated(item)
        outs.append(item["out"])
    with zipfile.ZipFile(req["zip"], "w", zipfile.ZIP_DEFLATED) as z:
        for out, arc in zip(outs, req["names"]):
            z.write(out, arcname=arc)
    return {"ok": True, "out": req["zip"], "count": len(outs)}


def cmd_export_consolidated(req):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = req.get("sheetName", "Publications")[:31]
    columns = req["columns"]
    link_cols = set(req.get("linkColumns", []))
    ws.append(columns)
    for c in range(1, len(columns) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    for row in req["rows"]:
        ws.append([("" if v is None else v) for v in row])
        r = ws.max_row
        for i, v in enumerate(row):
            _as_text(ws.cell(row=r, column=i + 1), v)
        for i, name in enumerate(columns):
            if name in link_cols:
                v = row[i]
                if isinstance(v, str) and URL_RE.match(v):
                    cell = ws.cell(row=r, column=i + 1)
                    cell.hyperlink = v
                    cell.font = Font(color="1F3A68", underline="single")
    widths = {"Journal Name": 34, "Title": 50, "Author Names": 36, "Abstract": 60, "Paper Link": 45, "DOI Link": 40}
    for i, name in enumerate(columns, start=1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(name, 22)
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions
    wb.save(req["out"])
    return {"ok": True, "out": req["out"], "rows": len(req["rows"])}


COMMANDS = {
    "inspect": cmd_inspect,
    "export_updated": cmd_export_updated,
    "export_updated_many": cmd_export_updated_many,
    "export_consolidated": cmd_export_consolidated,
}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(json.dumps({"error": f"usage: engine.py {{{'|'.join(COMMANDS)}}}"}))
        sys.exit(2)
    try:
        req = json.load(sys.stdin)
        res = COMMANDS[sys.argv[1]](req)
        sys.stdout.write(json.dumps(res, default=str))
    except Exception as e:  # report cleanly to the Node caller
        sys.stdout.write(json.dumps({"error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)


if __name__ == "__main__":
    main()
