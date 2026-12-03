import { describe, expect, it } from "vitest";
import { formatKrmuScholarships } from "./krmuScholarships";

describe("KRMU scholarship display", () => {
  it("breaks the imported sheet into readable subject tables without dropping conditions", () => {
    const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
    const html = `<p>Current policy</p><table>${row("Scholarship 2026 IntakeOnly for first 100")}</table><table>
      ${row("Undergraduate Programmes")}${row("Part A - On The Basis of Marks Scored in Class XII Examination")}
      ${row("Eligibility Criteria", "Scholarship", "Remark")}${row("90% and above", "100%", "Paid in instalments")}
      ${row("Part B - On The Basis of Other Category")}${row("Category", "Scholarship", "Remark")}
      ${row("Siblings", "15%", "Excluding the first child")}${row("Sports Quota - State Championship", "25%", "1st position")}${row("15%", "2nd position")}
      ${row("Remark")}${row("Sports payment terms")}${row("Part C - On the Basis of Entrance Examination")}
      ${row("CUET-1", "CUET-2", "JEE MAIN", "CLAT", "NATA")}${row("Eligibility Criteria", "Scholarship", "Eligibility Criteria", "Scholarship", "Eligibility Criteria", "Scholarship", "Eligibility Criteria", "Scholarship", "Eligibility Criteria", "Scholarship")}
      ${row("90% & above", "100%", "95 percentile", "100%", "95.01 percentile", "100%", "1-2500", "100%", "130.01 & above", "100%")}
      ${row("Remark")}${row("Entrance payment terms")}${row("Note")}${row("No two scholarships will be combined")}</table><p><br><br></p>`;
    const formatted = formatKrmuScholarships(html);
    const root = document.createElement("div");
    root.innerHTML = formatted;
    expect(root.querySelectorAll(".krmu-scholarship-card")).toHaveLength(6);
    expect(root.querySelectorAll("table")).toHaveLength(8);
    expect(root.textContent).toContain("Intake · Only");
    expect(root.querySelector(".krmu-scholarship-guide")?.previousElementSibling?.textContent).toBe("Current policy");
    expect(root.textContent).toContain("Excluding the first child");
    expect(root.textContent).toContain("2nd position");
    expect(root.textContent).toContain("No two scholarships will be combined");
  });
});
