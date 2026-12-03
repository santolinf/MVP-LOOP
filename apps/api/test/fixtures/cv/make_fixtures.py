"""Generates the synthetic CV fixtures for the text-extraction tests (Phase 4A.1).

Everything here is fictional. Needs python-docx, LibreOffice (soffice), qpdf, pdftoppm and img2pdf.
Run from this folder:  python3 make_fixtures.py
"""
import shutil, subprocess
from docx import Document
from docx.enum.text import WD_BREAK

MARKER = "ZEBRA7Q2"
doc = Document()
doc.add_heading("Morgan Testcase", level=1)
doc.add_paragraph("Senior Platform Engineer | Leeds, West Yorkshire")
doc.add_paragraph("morgan.testcase@example.com | 07700 900123")
doc.add_heading("Profile", level=2)
doc.add_paragraph(
    "Senior Platform Engineer with twelve years of experience building cloud platforms for UK public sector "
    "and financial services clients. Holds active SC clearance."
)
doc.add_paragraph(f"Fixture marker {MARKER}")
doc.add_heading("Key skills", level=2)
for s in ["Kubernetes", "Terraform", "AWS", "TypeScript", "PostgreSQL", "GitHub Actions"]:
    doc.add_paragraph(s, style="List Bullet")
doc.add_heading("Experience", level=2)
doc.add_paragraph("Lead Platform Engineer, Example Bank plc — March 2022 to present")
doc.add_paragraph("Designed a multi-region Kubernetes platform and migrated forty services to it.")
doc.paragraphs[-1].add_run().add_break(WD_BREAK.PAGE)
doc.add_heading("Earlier experience", level=2)
doc.add_paragraph("Platform Engineer, Fictional Department for Testing — June 2016 to February 2022")
doc.add_paragraph("Built Terraform modules and CI pipelines. ")
doc.add_paragraph("PAGETWOONLY")
doc.add_heading("Education", level=2)
doc.add_paragraph("BSc Computer Science, University of Nowhere, 2012")
doc.core_properties.author = "LOOP fixture"
doc.core_properties.comments = ""
doc.save("cv-text.docx")

subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "cv-text.docx"], check=True)
subprocess.run(["soffice", "--headless", "--convert-to", "doc:MS Word 97", "cv-text.docx"], check=True)
subprocess.run(["qpdf", "--encrypt", "user-secret", "owner-secret", "256", "--", "cv-text.pdf", "cv-encrypted.pdf"], check=True)
subprocess.run(["pdftoppm", "-r", "100", "-png", "cv-text.pdf", "scan"], check=True)
import glob
subprocess.run(["img2pdf", *sorted(glob.glob("scan-*.png")), "-o", "cv-scanned.pdf"], check=True)
for p in glob.glob("scan-*.png"):
    import os; os.remove(p)
data = open("cv-text.pdf", "rb").read()
open("cv-corrupt.pdf", "wb").write(data[: len(data) // 3])
open("cv-fake-header.pdf", "wb").write(b"%PDF-1.7\nthis is not really a pdf\n")
