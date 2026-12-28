// A small single page PDF writer for payslips (Helvetica, WinAnsi), so no library is needed.
import { downloadBlob, fmtMoney, fmtMonth, fmtMinutes } from "./format.js";

const clean = (s) => String(s).replace(/[\u00a0\u202f]/g, " ").replace(/[^\x20-\x7e\xa1-\xff]/g, "?").replace(/[\\()]/g, "\\$&");

export function buildPdf(ops) {
  const stream = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0));
}

export function payslipPdf(slip, org) {
  const ops = [];
  const text = (x, y, s, size = 10, bold = false, gray = 0.1) =>
    ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${gray} g ${x} ${y} Td (${clean(s)}) Tj ET`);
  const rule = (y) => ops.push(`0.6 w 0.75 G 50 ${y} m 545 ${y} l S`);
  const money = (n) => fmtMoney(n, org.currency);
  const row = (y, label, value, bold) => { text(50, y, label, 10, bold); text(430, y, value, 10, bold); };

  ops.push("0.78 0.26 0.11 rg 50 790 495 6 re f");
  text(50, 758, org.name, 18, true);
  text(50, 740, `Payslip for ${fmtMonth(slip.period)}`, 11, false, 0.4);
  text(430, 758, slip.status === "final" ? "Final" : "Draft", 11, true);
  rule(722);
  text(50, 702, slip.name, 13, true);
  text(50, 687, [slip.title, slip.department].filter(Boolean).join(", ") || " ", 10, false, 0.4);
  text(50, 673, slip.email, 10, false, 0.4);
  text(430, 702, `${slip.working_days} working days`, 10, false, 0.4);
  rule(655);

  let y = 632;
  row(y, "Earnings", "Amount", true); y -= 22;
  row(y, "Basic pay", money(slip.base)); y -= 18;
  row(y, `Overtime (${fmtMinutes(slip.overtime_minutes)})`, money(slip.overtime_pay)); y -= 18;
  for (const a of slip.adjustments) { row(y, a.label, money(a.amount)); y -= 18; }
  row(y, `Unpaid leave (${slip.unpaid_days} days)`, money(slip.unpaid_deduction ? -slip.unpaid_deduction : 0)); y -= 14;
  rule(y);
  y -= 22;
  text(50, y, "Net pay", 13, true); text(430, y, money(slip.net), 13, true);
  text(50, 70, "Income tax and statutory contributions are not calculated by this statement unless listed above.", 8, false, 0.45);
  return buildPdf(ops);
}

export const downloadPayslip = (slip, org) =>
  downloadBlob(`payslip-${slip.period}-${slip.name.replace(/\W+/g, "-").toLowerCase()}.pdf`, new Blob([payslipPdf(slip, org)], { type: "application/pdf" }));
