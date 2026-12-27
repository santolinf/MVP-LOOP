/** A small PDF with real text, so it passes the "can the CV be read" rule (issue #41). */
export function textPdf(): Buffer {
  const lines = [
    "Ada Lovelace - Senior platform engineer, Edinburgh",
    "Skills: Kubernetes, Go, Terraform, AWS, Linux",
    "Senior platform engineer at Analytical Engines Ltd, 2022 to 2026",
    "Built and ran container platforms for regulated financial services teams.",
    "Platform engineer at Difference Works, 2019 to 2022",
    "Automated cloud infrastructure and improved deployment reliability.",
  ];
  const stream = `BT /F1 11 Tf 40 760 Td ${lines.map((l) => `(${l}) Tj 0 -18 Td`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
