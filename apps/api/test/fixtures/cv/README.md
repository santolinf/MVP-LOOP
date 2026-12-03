# Synthetic CV fixtures (Phase 4A.1 text extraction)

Every file here is fictional test data ("Morgan Testcase", `example.com`, an Ofcom drama-range phone number). Never add
a real CV to this folder.

| File | What it is | Expected result from text extraction |
| --- | --- | --- |
| `cv-text.pdf` | Two-page text PDF exported from the DOCX | Text containing `Morgan Testcase`, `Kubernetes`, `ZEBRA7Q2` (page 1) and `PAGETWOONLY` (page 2 only) |
| `cv-text.docx` | Same CV as Word 2007+ | Same text, including `ZEBRA7Q2` and `PAGETWOONLY` |
| `cv-text.doc` | Same CV as legacy Word 97-2003 (OLE2) | Same text, including `ZEBRA7Q2` and `PAGETWOONLY` |
| `cv-encrypted.pdf` | `cv-text.pdf` encrypted with a user password (AES-256) | Fails with reason `ENCRYPTED` |
| `cv-scanned.pdf` | Page images only, no text layer | Succeeds with (almost) no text, so the job records `COULD_NOT_READ` with reason `NO_TEXT` |
| `cv-corrupt.pdf` | First third of `cv-text.pdf` (truncated) | Fails with reason `CORRUPT` |
| `cv-fake-header.pdf` | `%PDF-` header followed by junk | Fails with reason `CORRUPT` |

With a page cap of 1, `cv-text.pdf` must return page 1 text (`ZEBRA7Q2`) and not `PAGETWOONLY`.

`make_fixtures.py` regenerates them (needs python-docx, LibreOffice, qpdf, pdftoppm and img2pdf). It was run once on
20 Nov 2026; there is no need to run it again unless the fixtures change.
