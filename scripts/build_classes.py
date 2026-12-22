"""Build prompts/classes.json ("Name a UIUC class") from Wade Fagen-Ulmschneider's GPA dataset.

Valid answers: every SUBJECT NUMBER that gave letter grades in the last few years.
Rarity: total students over that window, ranked (more students = more players think of it).

Usage: python scripts/build_classes.py [path/to/uiuc-gpa-dataset.csv]
Without a path it downloads the CSV (about 12 MB) to scripts/.cache/.
"""
import csv
import json
import re
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_URL = "https://raw.githubusercontent.com/wadefagen/datasets/main/gpa/uiuc-gpa-dataset.csv"
FIRST_YEAR = 2022  # window: 2022 through the newest term in the file

# Tier cut points by enrollment rank (1 = biggest course).
TIER_RANKS = [("plankton", 12), ("schooler", 60), ("rare", 250), ("deep_cut", 900)]  # rest: krillion

# Editorial fixes where enrollment and "what a student types first" disagree. These are guesses
# to check in playtests, marked tier_source="editorial" in the output.
OVERRIDES = {
    # famous intro/weed-out courses: first thing people type
    "CS 124": "plankton", "CS 225": "plankton", "MATH 221": "plankton", "PSYC 100": "plankton",
    # well known but not first picks
    "CS 128": "schooler", "CS 173": "schooler", "CS 233": "schooler", "CS 341": "schooler",
    "CS 374": "schooler", "ECE 110": "schooler", "ECE 120": "schooler", "ECE 220": "schooler",
    "MATH 257": "schooler", "MATH 415": "schooler", "ECON 103": "schooler", "ACCY 201": "schooler",
    "CMN 101": "schooler", "ASTR 100": "schooler", "CHEM 103": "schooler", "MATH 285": "schooler",
    # huge online gen eds: high enrollment, low recall
    "RST 242": "schooler", "ANTH 246": "schooler",
}
GENERIC_TITLES = re.compile(
    r"^(special topics|independent study|thesis|research|seminar|internship|topics in|undergraduate research|"
    r"senior thesis|honors|individual study|directed study|advanced topics|practicum|special problems|graduate research)",
    re.I,
)


def load_rows(path):
    raw = Path(path).read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:  # the dataset is Latin-1 (e.g. accented instructor names)
        text = raw.decode("latin-1")
    yield from csv.DictReader(text.splitlines())


def main():
    if len(sys.argv) > 1:
        csv_path = Path(sys.argv[1])
    else:
        cache = ROOT / "scripts" / ".cache"
        cache.mkdir(parents=True, exist_ok=True)
        csv_path = cache / "uiuc-gpa-dataset.csv"
        if not csv_path.exists():
            print("downloading", CSV_URL)
            urllib.request.urlretrieve(CSV_URL, csv_path)

    students = defaultdict(int)
    titles = defaultdict(lambda: defaultdict(int))
    terms = defaultdict(set)
    newest = ""
    for r in load_rows(csv_path):
        if int(r["Year"]) < FIRST_YEAR:
            continue
        code = f'{r["Subject"].strip()} {r["Number"].strip()}'
        n = int(r["Students"] or 0)
        students[code] += n
        titles[code][r["Course Title"].strip()] += n
        terms[code].add(r["YearTerm"])
        newest = max(newest, r["YearTerm"])

    # Undergrad-ish courses only (100-499); grad courses make the set huge and nobody types them.
    codes = [c for c in students if c.split()[1].isdigit() and 100 <= int(c.split()[1]) < 500]
    codes.sort(key=lambda c: -students[c])

    title_of = {c: max(titles[c], key=titles[c].get) for c in codes}
    title_count = defaultdict(int)
    for c in codes:
        title_count[title_of[c].lower()] += 1

    answers = []
    for rank, c in enumerate(codes, 1):
        tier = OVERRIDES.get(c) or next((t for t, cut in TIER_RANKS if rank <= cut), "krillion")
        subj, num = c.split()
        title = title_of[c]
        aliases = sorted({f"{subj}{num}", f"{subj}-{num}", c.lower()})
        # A title is a usable alias only if exactly one course has it and it is not generic.
        if title_count[title.lower()] == 1 and not GENERIC_TITLES.match(title):
            aliases.append(title)
        answers.append({
            "name": c,
            "title": title,
            "aliases": aliases,
            "tier": tier,
            "tier_source": "editorial" if c in OVERRIDES else "enrollment",
            "students_since_2022": students[c],
            "enrollment_rank": rank,
            "terms_taught": len(terms[c]),
        })

    out = {
        "prompt": "Name a UIUC class",
        "status": "draft - needs team review",
        "built": f"scripts/build_classes.py from the GPA dataset ({FIRST_YEAR} to {newest})",
        "source": CSV_URL,
        "rules": "Valid = 100-499 level course that gave letter grades since 2022. Tier = rank by total students.",
        "known_gaps": [
            "Courses graded only S/U (some seminars, labs, 199/299 topics) are missing from the GPA data.",
            "Cross-listed courses appear as separate codes; titles shared by several codes are not used as aliases.",
            "Retired classes students still remember (e.g. RHET 105, CS 125) are missing; decide whether past courses count.",
            "Enrollment is a proxy for how many players think of a course; tune with real play data.",
            "No gem picked: the team should choose a fun, real One in a Krillion class.",
        ],
        "gem": None,
        "answers": answers,
    }
    dest = ROOT / "prompts" / "classes.json"
    dest.write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")

    by_tier = defaultdict(int)
    for a in answers:
        by_tier[a["tier"]] += 1
    print(f"{len(answers)} classes ({FIRST_YEAR}-{newest}) -> {dest}")
    print(dict(by_tier))
    print("plankton:", ", ".join(f'{a["name"]} ({a["title"]})' for a in answers if a["tier"] == "plankton"))


if __name__ == "__main__":
    main()
