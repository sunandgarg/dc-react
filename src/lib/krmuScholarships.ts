const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function formatKrmuScholarships(html: string): string {
  if (typeof document === "undefined" || !html.includes("Part C - On the Basis of Entrance Examination")) return html;
  const root = document.createElement("div");
  root.innerHTML = html;
  const tables = root.querySelectorAll("table");
  if (tables.length < 2) return html;

  const sourceRows = Array.from(tables[1].querySelectorAll("tr"));
  const rows = sourceRows.map((row) =>
    Array.from(row.querySelectorAll("th, td"), (cell) => cell.textContent?.trim() || "").filter(Boolean));
  const find = (label: string, start = 0) => rows.findIndex((row, index) => index >= start && row[0]?.startsWith(label));
  const partA = find("Part A");
  const partB = find("Part B");
  const partC = find("Part C");
  const note = find("Note", partC + 1);
  if ([partA, partB, partC, note].some((index) => index < 0)) return html;

  const table = (headings: string[], data: string[][]) => `<table><thead><tr>${headings.map((heading) => `<th>${escapeHtml(heading)}</th>`).join("")}</tr></thead><tbody>${data.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell || "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const paragraph = (value: string) => `<p>${escapeHtml(value)}</p>`;
  const regular: string[][] = [];
  const sports: Array<{ name: string; awards: string[][] }> = [];
  for (const row of rows.slice(partB + 2, partC)) {
    if (row[0]?.startsWith("Sports Quota")) sports.push({ name: row[0], awards: [[row[1], row[2]]] });
    else if (sports.length && row.length === 2 && /^\d+%$/.test(row[0])) sports[sports.length - 1].awards.push(row);
    else if (!sports.length && row.length === 3) regular.push(row);
  }

  const exams = rows[partC + 1];
  if (exams.length !== 5) return html;
  const entranceRows = rows.slice(partC + 3, find("Remark", partC + 1)).filter((row) => row.length >= 2);
  const intro = Array.from(root.children).filter((element) => element.tagName !== "TABLE" && element.textContent?.trim()).map((element) => element.outerHTML).join("");
  const title = (tables[0].textContent?.trim() || "Scholarships 2026").replace(/Intake(?=Only)/, "Intake · ");
  const remarksB = rows.slice(find("Remark", partB + 1) + 1, partC).filter((row) => row.length === 1).map((row) => paragraph(row[0])).join("");
  const remarksC = rows.slice(find("Remark", partC + 1) + 1, note).filter((row) => row.length === 1).map((row) => paragraph(row[0])).join("");
  const noteHtml = Array.from(sourceRows[note + 1]?.querySelectorAll("td") || []).find((cell) => cell.textContent?.trim())?.innerHTML || "";

  return `${intro}<div class="krmu-scholarship-guide"><h3>${escapeHtml(title)}</h3>
    <section><h4>Class 12 marks</h4>${table(["Eligibility", "Scholarship", "Payment terms"], rows.slice(partA + 2, partB).filter((row) => row.length >= 2).map((row) => [row[0], row[1], row[2] || ""]))}</section>
    <section><h4>Other categories</h4>${table(["Category", "Scholarship", "Who qualifies"], regular)}</section>
    <section><h4>Sports scholarships</h4><div class="krmu-scholarship-grid">${sports.map((sport) => `<div class="krmu-scholarship-card"><h5>${escapeHtml(sport.name)}</h5>${table(["Award", "Result"], sport.awards)}</div>`).join("")}</div>${remarksB}</section>
    <section><h4>Entrance exam scholarships</h4><div class="krmu-scholarship-grid">${exams.map((exam, index) => `<div class="krmu-scholarship-card"><h5>${escapeHtml(exam)}</h5>${table(["Score or rank", "Scholarship"], entranceRows.filter((row) => row[index * 2]).map((row) => [row[index * 2], row[index * 2 + 1]]))}</div>`).join("")}</div>${remarksC}</section>
    <section><h4>Conditions and renewal</h4>${noteHtml}</section></div>`;
}
