"""
Generates SYNTHETIC test workbooks (all names, numbers, e-mails and links are fake)
that exercise the different structures the importer must handle:

  ECE_III_Year_Formatted.xlsx   title banner rows (merged), header on row 3, hyperlink cells
  CSE_III_Year_Formatted.xlsx   two worksheets, different column names, DOI column
  EEE_III_Year_Formatted.csv    CSV, no department column, Author1..Author4
  MECH_III_Year_Formatted.xls   legacy .xls, five authors
  CIVIL_III_Year_Formatted.xlsx odd header names, a row with no title, an invalid link
"""
import os
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment

OUT = os.path.join(os.path.dirname(__file__), "fixtures")
os.makedirs(OUT, exist_ok=True)
PDF = "https://papers.example.org/ijaema/2025/{}.pdf"


def ece():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "ECE Projects"
    ws["A1"] = "SAMPLE INSTITUTE OF TECHNOLOGY (TEST DATA)"
    ws.merge_cells("A1:L1")
    ws["A2"] = "Department of ECE - III Year Mini Projects 2024-25"
    ws.merge_cells("A2:L2")
    hdr = ["Batch_No", "Project_Name", "Department", "Academic_Year", "Author_1", "HT_No_1", "Mail_1",
           "Guide_Name", "Guide_Email", "Author_2", "HT_No_2", "Mail_2", "Author_3", "HT_No_3", "Mail_3", "Paper_Link"]
    ws.append(hdr)
    for c in ws[3]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1F3A68")
    rows = [
        ("B1", "Deep Learning Based Accident Detection", "ECE", "2024-25", "Asha Verma", "21TEST0401", "asha.v@student.example.edu",
         "Dr. R. Kumar", "rkumar@faculty.example.edu", "Bharat Rao", "21TEST0402", "bharat@student.example.edu", "", "", "", ("View Paper", PDF.format("ece-001"))),
        ("B2", "IoT Based Electrical Fire Detection System", "ECE", "2024-25", "Chitra Nair", "21TEST0403", "chitra@student.example.edu",
         "Dr. S. Iyer", "siyer@faculty.example.edu", "Dev Patel", "21TEST0404", "dev@student.example.edu", "Esha Gupta", "21TEST0405", "esha@student.example.edu", ("View Paper", PDF.format("ece-002"))),
        ("B3", "Smart Irrigation Using Soil Moisture Sensors", "ECE", "2024-25", "Farhan Ali", "21TEST0406", "farhan@student.example.edu",
         "Dr. R. Kumar", "rkumar@faculty.example.edu", "", "", "", "", "", "", (None, "https://doi.org/10.99999/test.ece.003")),
        ("B4", "Gesture Controlled Wheelchair", "ECE", "2024-25", "Gita Rao", "21TEST0407", "gita@student.example.edu",
         "Dr. S. Iyer", "siyer@faculty.example.edu", "Hari Prasad", "21TEST0408", "hari@student.example.edu", "", "", "", ("Link", PDF.format("ece-004"))),
    ]
    for r in rows:
        ws.append(list(r[:-1]) + [r[-1][0] or r[-1][1]])
        cell = ws.cell(row=ws.max_row, column=16)
        cell.hyperlink = r[-1][1]
    wb.save(os.path.join(OUT, "ECE_III_Year_Formatted.xlsx"))


def cse():
    wb = openpyxl.Workbook()
    a = wb.active
    a.title = "Batch A"
    hdr = ["S.No", "Paper_Title", "Department_Name", "Year", "Student 1", "Roll No 1", "Email 1", "Student 2", "Roll No 2", "Email 2",
           "Project_Guide", "PDF_Link", "DOI"]
    a.append(hdr)
    # Same title as ECE row B1, different PDF -> must go to duplicate review, NOT auto-merge
    a.append([1, "Deep Learning Based Accident Detection", "CSE", "2024-25", "Ivan Thomas", "21TEST0501", "ivan@student.example.edu",
              "Jaya Sen", "21TEST0502", "jaya@student.example.edu", "Dr. M. Das", PDF.format("cse-001"), ""])
    # Same DOI as ECE row B3 (which has the DOI as its paper link) -> auto-linked to the same publication
    a.append([2, "Smart Irrigation using Soil-Moisture Sensors", "CSE", "2024-25", "Farhan Ali", "21TEST0406", "farhan@student.example.edu",
              "", "", "", "Dr. R. Kumar", "", "10.99999/TEST.ECE.003"])
    a.append([3, "Deep Learning Waste Detection", "CSE", "2024-25", "Kiran Bose", "21TEST0503", "kiran@student.example.edu",
              "Lata Menon", "21TEST0504", "lata@student.example.edu", "Dr. M. Das", PDF.format("cse-003"), "10.99999/test.cse.003"])
    b = wb.create_sheet("Batch B")
    b.append(["Research_Title", "Branch", "Academic Year", "Author 1", "Author 2", "Guide", "Publication_Link", "Journal", "Volume", "Issue", "Pages"])
    b.append(["Blockchain Voting Platform", "CSE", "2024-25", "Mohan Lal", "Nisha Roy", "Dr. P. Shah", PDF.format("cse-004"),
              "Sample Journal of Computing (Test)", "12", "3", "45-52"])
    wb.save(os.path.join(OUT, "CSE_III_Year_Formatted.xlsx"))


def eee():
    lines = [
        "Research_Title,Author1,Author2,Author3,Author4,Guide_Name,Publication_Link",
        "Solar Powered EV Charging Station,Om Prakash,Priya Singh,,,Dr. K. Reddy," + PDF.format("eee-001"),
        "\"Power Quality Monitoring, Using IoT\",Qadir Khan,Ravi Teja,Sara Paul,Tara Das,Dr. K. Reddy," + PDF.format("eee-002"),
    ]
    with open(os.path.join(OUT, "EEE_III_Year_Formatted.csv"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


def mech():
    import xlwt
    wb = xlwt.Workbook()
    ws = wb.add_sheet("Mech 2024-25")
    hdr = ["Batch_No", "Project_Name", "Department", "Academic_Year", "Author_1", "HT_No_1", "Author_2", "HT_No_2",
           "Author_3", "HT_No_3", "Author_4", "HT_No_4", "Author_5", "HT_No_5", "Guide_Name", "Paper_Link"]
    for i, h in enumerate(hdr):
        ws.write(0, i, h)
    data = [
        ["M1", "Design of a Low Cost Wind Turbine Blade", "MECH", "2024-25", "Uma", "21TEST0701", "Vikram", "21TEST0702",
         "Wasim", "21TEST0703", "Xavier", "21TEST0704", "Yamini", "21TEST0705", "Dr. A. Joshi", PDF.format("mech-001")],
        ["M2", "Thermal Analysis of Brake Disc", "MECH", "2024-25", "Zoya", "21TEST0706", "", "", "", "", "", "", "", "", "Dr. A. Joshi", PDF.format("mech-002")],
    ]
    for r, row in enumerate(data, start=1):
        for c, v in enumerate(row):
            ws.write(r, c, v)
    wb.save(os.path.join(OUT, "MECH_III_Year_Formatted.xls"))


def civil():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.append(["Name of the Project", "Dept", "Batch Year", "Team Member 1", "Team Member 2", "Faculty Mentor", "Web Link"])
    ws.append(["Recycled Aggregate Concrete Strength Study", "CIVIL", "2024-25", "Anil", "Bina", "Dr. C. Dutta", PDF.format("civil-001")])
    ws.append(["", "CIVIL", "2024-25", "Chetan", "", "Dr. C. Dutta", PDF.format("civil-002")])  # no title -> validation failure
    ws.append(["Traffic Flow Study at Urban Junctions", "CIVIL", "2024-25", "Divya", "Ekta", "Dr. C. Dutta", "not-a-valid-link"])
    wb.save(os.path.join(OUT, "CIVIL_III_Year_Formatted.xlsx"))


if __name__ == "__main__":
    ece(); cse(); eee(); mech(); civil()
    print("Fixtures written to", OUT)
