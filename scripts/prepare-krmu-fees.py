import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "scripts/data/krmu-fees-2026-27.csv"
OUTPUT = ROOT / "scripts/data/krmu-fees-2026-27.json"


def group(name):
    if name.startswith("B.Tech"):
        return "B.E. / B.Tech", "UG"
    for prefix, label, level in [
        ("BCA", "BCA", "UG"), ("B.Sc", "B.Sc.", "UG"), ("MCA", "MCA", "PG"),
        ("BBA", "BBA", "UG"), ("B.Com", "B.Com", "UG"), ("MBA", "MBA / PGDM", "PG"),
        ("M.Sc", "M.Sc.", "PG"), ("B.Pharm", "B.Pharm", "UG"), ("D.Pharm", "Diploma", "Diploma"),
        ("Bachelor of Emergency", "B.EMT", "UG"), ("Bachelor of Respiratory", "B.RT", "UG"),
        ("Master of Pharmacy", "M.Pharm", "PG"), ("Bachelor of Physiotherapy", "BPT", "UG"),
        ("Bachelor of Architecture", "B.Arch", "UG"), ("Bachelor of Fine Arts", "BFA", "UG"),
        ("Bachelor of Design", "B.Des", "UG"), ("BBA LL.B", "LL.B.", "UG"),
        ("B.A. LL.B", "LL.B.", "UG"), ("LL.B", "LL.B.", "UG"), ("LL.M", "LL.M.", "PG"),
        ("B.A", "BA", "UG"), ("M.A", "MA", "PG"), ("Integrated BBA", "BBA", "UG"),
        ("Integrated B.Sc", "B.Sc.", "UG"), ("Ph.D", "Ph.D.", "Doctoral"),
    ]:
        if name.startswith(prefix):
            return label, level
    raise ValueError(f"Unmapped degree: {name}")


def specialization(name, label):
    if label == "B.E. / B.Tech":
        detail = name.removeprefix("B.Tech. ")
        detail = re.sub(r" with academic support.*$", "", detail, flags=re.I)
        lateral = " (Lateral)" if "(Lateral)" in detail else ""
        detail = detail.replace(" (Lateral)", "")
        return detail + lateral
    return None


rows = []
with SOURCE.open(newline="", encoding="utf-8-sig") as stream:
    for cells in csv.reader(stream):
        if len(cells) < 7 or not re.fullmatch(r"\d+", cells[0].strip()):
            if cells[1].startswith("Ph.D."):
                cells[0] = "89"
            else:
                continue
        number = int(cells[0])
        name, duration = cells[1].strip().replace("–", "-"), cells[3].strip()
        first, second, annual = map(int, cells[4:7])
        assert first + second == annual, (number, name)
        label, level = group(name)
        rows.append({
            "number": number,
            "course_name": name,
            "course_group": label,
            "specialization": specialization(name, label),
            "academic_level": level,
            "duration": duration,
            "fee_amount": annual,
            "fee_type": "Annual",
            "year": "2026-27",
        })

assert [row["number"] for row in rows] == list(range(1, 90))
assert sum(row["course_group"] == "B.E. / B.Tech" for row in rows) == 14
OUTPUT.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
print(f"Prepared {len(rows)} KRMU fee rows, including 14 B.Tech entries")
