"""Unit tests for the Python Excel engine (run: python3 -m pytest -q excel_engine/tests)."""
import json
import os
import subprocess
import sys
import zipfile

import openpyxl
import pytest

HERE = os.path.dirname(__file__)
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
ENGINE = os.path.join(ROOT, "excel_engine", "engine.py")
FIX = os.path.join(ROOT, "tests", "fixtures")


def run(cmd, payload):
    p = subprocess.run([sys.executable, "-I", ENGINE, cmd], input=json.dumps(payload), capture_output=True, text=True)
    return json.loads(p.stdout)


@pytest.fixture(scope="session", autouse=True)
def fixtures():
    subprocess.run([sys.executable, os.path.join(ROOT, "tests", "make_fixtures.py")], check=True, capture_output=True)


def test_header_detected_below_banner_rows_and_hyperlinks_read():
    r = run("inspect", {"path": os.path.join(FIX, "ECE_III_Year_Formatted.xlsx"), "ext": "xlsx"})
    s = r["sheets"][0]
    assert s["headerRow"] == 3
    assert s["headers"][1] == "Project_Name"
    assert s["rowCount"] == 4
    # Paper_Link displays "View Paper" but the hyperlink target must be captured
    first = s["rows"][0]
    assert first["cells"][15] == "View Paper"
    assert first["links"]["15"].endswith("ece-001.pdf")


def test_multiple_worksheets_with_different_structures():
    r = run("inspect", {"path": os.path.join(FIX, "CSE_III_Year_Formatted.xlsx"), "ext": "xlsx"})
    names = [s["name"] for s in r["sheets"]]
    assert names == ["Batch A", "Batch B"]
    assert r["sheets"][1]["headers"][0] == "Research_Title"


def test_csv_with_quoted_commas():
    r = run("inspect", {"path": os.path.join(FIX, "EEE_III_Year_Formatted.csv"), "ext": "csv"})
    rows = r["sheets"][0]["rows"]
    assert rows[1]["cells"][0] == "Power Quality Monitoring, Using IoT"


def test_legacy_xls():
    r = run("inspect", {"path": os.path.join(FIX, "MECH_III_Year_Formatted.xls"), "ext": "xls"})
    s = r["sheets"][0]
    assert s["rowCount"] == 2
    assert s["rows"][0]["cells"][12] == "Yamini"  # Author_5


def test_rejects_non_workbook(tmp_path):
    bad = tmp_path / "fake.xlsx"
    bad.write_bytes(b"PK\x03\x04not really a zip")
    r = run("inspect", {"path": str(bad), "ext": "xlsx"})
    assert "error" in r


def test_export_updated_preserves_original(tmp_path):
    src = os.path.join(FIX, "ECE_III_Year_Formatted.xlsx")
    out = str(tmp_path / "out.xlsx")
    cols = ["Article_ID", "Original_Paper_Link", "DOI_Link", "New_Paper_Link", "Publication_Status"]
    r = run("export_updated", {
        "path": src, "ext": "xlsx", "out": out, "columns": cols,
        "sheets": {"ECE Projects": {"headerRow": 3, "rows": {"4": {"Article_ID": "RP-1", "New_Paper_Link": "https://x.test/papers/a", "Publication_Status": "Published", "Original_Paper_Link": "o", "DOI_Link": "=EVIL()"}}}},
    })
    assert r.get("ok"), r
    a = openpyxl.load_workbook(src).active
    b = openpyxl.load_workbook(out).active
    # original grid untouched
    for row in range(1, a.max_row + 1):
        for col in range(1, a.max_column + 1):
            assert a.cell(row, col).value == b.cell(row, col).value
    assert b.cell(4, 16).hyperlink.target.endswith("ece-001.pdf")  # Paper_Link hyperlink preserved
    headers = [b.cell(3, c).value for c in range(1, b.max_column + 1)]
    assert headers[-5:] == cols
    assert b.cell(4, a.max_column + 1).value == "RP-1"
    assert b.cell(4, a.max_column + 5).value == "Published"
    assert b.cell(4, a.max_column + 3).data_type == "s"  # formula-looking text kept as text
    # re-export refreshes the same columns instead of appending again
    out2 = str(tmp_path / "out2.xlsx")
    run("export_updated", {"path": out, "ext": "xlsx", "out": out2, "columns": cols, "sheets": {"ECE Projects": {"headerRow": 3, "rows": {}}}})
    assert openpyxl.load_workbook(out2).active.max_column == a.max_column + 5


def test_export_many_zip(tmp_path):
    items = []
    for i, (f, ext, sheet) in enumerate([("ECE_III_Year_Formatted.xlsx", "xlsx", "ECE Projects"), ("EEE_III_Year_Formatted.csv", "csv", "CSV")]):
        items.append({"path": os.path.join(FIX, f), "ext": ext, "out": str(tmp_path / f"o{i}.{ext}"),
                      "columns": ["Article_ID"], "sheets": {sheet: {"headerRow": 3 if ext == "xlsx" else 1, "rows": {}}}})
    z = str(tmp_path / "all.zip")
    r = run("export_updated_many", {"items": items, "names": ["a_Updated.xlsx", "b_Updated.csv"], "zip": z})
    assert r["count"] == 2
    assert sorted(zipfile.ZipFile(z).namelist()) == ["a_Updated.xlsx", "b_Updated.csv"]
