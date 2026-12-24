"""Build prompts/classes.json ("Name a UIUC class").

Valid answers: every SUBJECT NUMBER at the 100-599 level that either gave letter grades since 2022
(Wade Fagen-Ulmschneider's GPA dataset) or is in the current Course Explorer catalog (his course-catalog
dataset: the newest spring and fall terms). Grad courses count: players named MATH 541 and ECE 449.
Cross-listed codes ("Same as CS 446") and known renumberings (CS 241 -> CS 341) are one answer, named
after the code with the most students; the others are aliases.
Rarity: total students since 2022, ranked (more students = more players think of it). Courses with no
grade data (catalog only, S/U-graded, brand new) are the rarest tier unless OVERRIDES says otherwise.

Usage: python scripts/build_classes.py
Downloads the CSVs (about 30 MB) to scripts/.cache/ (git-ignored) the first time.
"""
import csv
import io
import json
import re
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "scripts" / ".cache"
GPA_URL = "https://raw.githubusercontent.com/wadefagen/datasets/main/gpa/uiuc-gpa-dataset.csv"
CATALOG_URLS = {  # newest spring + fall, so courses taught once a year are both in
    "2027-sp": "https://raw.githubusercontent.com/wadefagen/datasets/master/course-catalog/data/2027-sp.csv",
    "2026-fa": "https://raw.githubusercontent.com/wadefagen/datasets/master/course-catalog/data/2026-fa.csv",
}
FIRST_YEAR = 2022  # enrollment window: 2022 through the newest term in the GPA file
LEVELS = range(100, 600)

# Tier cut points by enrollment rank (1 = biggest course).
TIER_RANKS = [("plankton", 12), ("schooler", 60), ("rare", 250), ("deep_cut", 900)]  # rest: krillion
# Grad courses (500+) are ranked among themselves and top out at Sky-High: the online MBA courses have
# thousands of students, but few players will name them.
GRAD_TIER_RANKS = [("rare", 40), ("deep_cut", 250)]  # rest: krillion

# Editorial fixes where enrollment and "what a student types first" disagree. These are guesses
# to check in playtests, marked tier_source="editorial" in the output.
OVERRIDES = {
    # famous intro/weed-out courses: first thing people type
    "CS 124": "plankton", "CS 225": "plankton", "MATH 221": "plankton", "PSYC 100": "plankton",
    "RHET 105": "plankton",  # Comp I; graded CR/NC, so it has no GPA data
    # well known but not first picks
    "CS 128": "schooler", "CS 173": "schooler", "CS 233": "schooler", "CS 341": "schooler",
    "CS 374": "schooler", "ECE 110": "schooler", "ECE 120": "schooler", "ECE 220": "schooler",
    "MATH 257": "schooler", "MATH 415": "schooler", "ECON 103": "schooler", "ACCY 201": "schooler",
    "CMN 101": "schooler", "ASTR 100": "schooler", "CHEM 103": "schooler", "MATH 285": "schooler",
    # huge online gen eds: high enrollment, low recall
    "RST 242": "schooler", "ANTH 246": "schooler",
}

# Old code -> the course that replaced it (checked in the 2026-12-23 list review: last/first terms and
# credit exclusions line up). The old code becomes an alias and its students count toward the new one.
RENUMBERED = {
    "CS 241": "CS 341", "CS 240": "CS 340", "KIN 249": "HK 243", "IHLT 232": "HK 271",
    "KIN 102": "HK 102", "KIN 104": "HK 104", "GEOG 101": "GGIS 101", "CLCV 111": "CLCV 115",
}

# What students call a course. "Calc 1" is on both MATH 220 and MATH 221 on purpose (the guess offers both).
NICKNAMES = {
    "MATH 220": ["Calc 1", "Calc I", "Calculus 1"],
    "MATH 221": ["Calc 1", "Calc I", "Calculus 1"],
    "MATH 231": ["Calc 2", "Calc II", "Calculus 2"],
    "MATH 241": ["Calc 3", "Calc III", "Calculus 3", "Multivariable Calculus", "Multivariable", "Multivar"],
    "MATH 285": ["Diff Eq", "Diffeq", "DiffEq", "Intro to Diff Eq"],
    "CHEM 102": ["Gen Chem", "Gen Chem 1", "General Chemistry"],
    "CHEM 104": ["Gen Chem 2"],
    "CHEM 232": ["Orgo", "Orgo 1", "OChem", "O Chem", "O-Chem", "Ochem 1", "Organic Chemistry", "Organic Chem"],
    "CHEM 332": ["Orgo 2", "OChem 2", "O Chem 2"],
    "CS 173": ["Discrete Math", "Discrete"],
    "CS 124": ["Intro to CS"],
    "CS 374": ["Algorithms", "Algo"],
    "ENGL 104": ["Intro to Film"],
    "ECON 102": ["Microeconomics", "Micro", "Micro Econ"],
    "ECON 103": ["Macroeconomics", "Macro", "Macro Econ"],
    "CLCV 115": ["Greek Mythology", "Greek Myth", "Mythology"],
    "MUS 133": ["World Music"],
    "ATMS 120": ["Severe Weather", "Weather"],
    "STAT 100": ["Intro Stats"],
    "PSYC 100": ["Intro Psych", "Intro to Psych"],
}

# How students write subjects that the catalog abbreviates ("psych 100" is PSYC 100). Applied by the
# matcher to the start of a guess (prompt option match.rewrite).
SUBJECT_WORDS = {
    "psych": "psyc", "psychology": "psyc", "physics": "phys", "chemistry": "chem", "astronomy": "astr",
    "astro": "astr", "accounting": "accy", "acc": "accy", "statistics": "stat", "stats": "stat",
    "mathematics": "math", "economics": "econ", "comp sci": "cs", "computer science": "cs",
    "kinesiology": "kin", "english": "engl", "rhetoric": "rhet", "philosophy": "phil", "history": "hist",
    "sociology": "soc", "geology": "geol", "music": "mus", "finance": "fin", "anthropology": "anth",
    "communication": "cmn", "comm": "cmn", "classics": "clcv", "spanish": "span",
}
GENERIC_TITLES = re.compile(
    r"^(special topics|independent study|thesis|research|seminar|internship|topics in|undergraduate research|"
    r"senior thesis|honors|individual study|directed study|advanced topics|practicum|special problems|graduate research)",
    re.I,
)


def fetch(url, name):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / name
    if not path.exists():
        print("downloading", url)
        urllib.request.urlretrieve(url, path)
    return path


def load_rows(path):
    raw = Path(path).read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:  # the GPA dataset is Latin-1 (e.g. accented instructor names)
        text = raw.decode("latin-1")
    yield from csv.DictReader(io.StringIO(text))


CODE = re.compile(r"\b([A-Z]{2,5}) (\d{3})\b")


def main():
    students = defaultdict(int)
    titles = defaultdict(lambda: defaultdict(int))
    terms = defaultdict(set)
    newest = ""
    for r in load_rows(fetch(GPA_URL, "uiuc-gpa-dataset.csv")):
        if int(r["Year"]) < FIRST_YEAR:
            continue
        code = f'{r["Subject"].strip()} {r["Number"].strip()}'
        n = int(r["Students"] or 0)
        students[code] += n
        titles[code][r["Course Title"].strip()] += n
        terms[code].add(r["YearTerm"])
        newest = max(newest, r["YearTerm"])

    # Current catalog: every listed course, and which codes are the same course.
    in_catalog, same_as = set(), defaultdict(set)
    for term, url in CATALOG_URLS.items():
        for r in load_rows(fetch(url, f"course-catalog-{term}.csv")):
            code = f'{r["Subject"].strip()} {r["Number"].strip()}'
            in_catalog.add(code)
            if code not in titles or not titles[code]:
                titles[code][r["Name"].strip()] += 0
            info = r.get("Section Info") or ""
            m = re.search(r"Same as ([^.]*)", info)
            if m:
                for other in CODE.findall(m.group(1)):
                    same_as[code].add(" ".join(other))

    def level_ok(c):
        num = c.split()[1]
        return num.isdigit() and int(num) in LEVELS

    codes = {c for c in set(students) | in_catalog if level_ok(c)}

    # Group cross-lists and renumberings (union-find).
    parent = {c: c for c in codes}
    def find(c):
        while parent[c] != c:
            parent[c] = parent[parent[c]]
            c = parent[c]
        return c
    def join(a, b):
        if a in parent and b in parent:
            parent[find(a)] = find(b)
    for c, others in same_as.items():
        for o in others:
            join(c, o)
    for old, new in RENUMBERED.items():
        join(old, new)
    groups = defaultdict(list)
    for c in codes:
        groups[find(c)].append(c)

    def lead(group):  # the code people know: an override, else most students, else the replacement
        renamed_to = {RENUMBERED[c] for c in group if c in RENUMBERED}
        return max(group, key=lambda c: (c in OVERRIDES, c in renamed_to, students[c], c in in_catalog, c))

    entries, topics = [], set()
    for group in groups.values():
        name = lead(group)
        total = sum(students[c] for c in group)
        title_votes = defaultdict(int)
        for c in group:
            for t, n in titles[c].items():
                title_votes[t] += n + 1
        title = max(title_votes, key=title_votes.get) if title_votes else ""
        # Topics courses (CS 598, many titles a term): no one title names the course.
        if len(titles[name]) > 2:
            title = "" if GENERIC_TITLES.match(title) else title
            topics.add(name)
        entries.append((name, sorted(set(group) - {name}), title, total, set().union(*(terms[c] for c in group))))
    # Enrolled courses ranked by students; catalog-only ones after them.
    entries.sort(key=lambda e: (-e[3], e[0]))

    title_count = defaultdict(int)
    for e in entries:
        title_count[e[2].lower()] += 1

    answers, ranks = [], {"ug": 0, "grad": 0}
    for name, others, title, total, taught in entries:
        grad = int(name.split()[1]) >= 500
        cuts = GRAD_TIER_RANKS if grad else TIER_RANKS
        if total:
            ranks["grad" if grad else "ug"] += 1
        rank = ranks["grad" if grad else "ug"]
        tier = OVERRIDES.get(name) or (next((t for t, cut in cuts if rank <= cut), "krillion") if total else "krillion")
        aliases = list(others)  # "CS 241", "ECE 374": the matcher already reads "cs241" / "cs-241" as the same
        # A title is a usable alias only if exactly one course has it and it is not generic.
        if title and name not in topics and title_count[title.lower()] == 1 and not GENERIC_TITLES.match(title):
            aliases.append(title)
        aliases += [n for n in NICKNAMES.get(name, []) if n not in aliases]
        a = {"name": name, "title": title, "aliases": aliases, "tier": tier,
             "tier_source": "editorial" if name in OVERRIDES else ("enrollment" if total else "catalog")}
        if total:
            a.update({"students_since_2022": total, ("grad_rank" if grad else "enrollment_rank"): rank, "terms_taught": len(taught)})
        answers.append(a)

    old = {}
    dest = ROOT / "prompts" / "classes.json"
    if dest.exists():
        old = json.loads(dest.read_text(encoding="utf-8"))
    subjects = sorted({a["name"].split()[0].lower() for a in answers} | {o.split()[0].lower() for a in answers for o in a["aliases"] if CODE.fullmatch(o)})
    out = {
        "prompt": "Name a UIUC class",
        "category": old.get("category", "academics"),
        "label": old.get("label", "Class"),
        "status": "draft - needs team review",
        "built": f"scripts/build_classes.py from the GPA dataset ({FIRST_YEAR} to {newest}) and the {' + '.join(CATALOG_URLS)} catalogs",
        "source": [GPA_URL, *CATALOG_URLS.values()],
        "rules": "Valid = 100-599 level course that gave letter grades since 2022 or is in the current catalog. "
                 "Cross-listed and renumbered codes are one answer. Tier = rank by total students since 2022.",
        "known_gaps": [
            "Courses not taught since 2022 and not in the newest catalogs are missing (e.g. CS 125).",
            "Catalog-only courses (S/U graded, new, rarely taught) have no enrollment, so they sit in the rarest tier.",
            "Enrollment is a proxy for how many players think of a course; tune with real play data.",
        ],
        "gem": old.get("gem"),
        # Course codes: a guess like "ECE 449" must keep its subject (no typo jump to ACE 449);
        # subject words students use are rewritten to catalog codes ("psych 100" -> PSYC 100).
        "match": {"subjects": subjects, "rewrite": SUBJECT_WORDS},
        "answers": answers,
    }
    # One answer per line keeps the file small for the game to load and readable in diffs.
    body = json.dumps({k: v for k, v in out.items() if k != "answers"}, indent=1, ensure_ascii=False)[:-2]
    lines = ",\n".join("  " + json.dumps(a, ensure_ascii=False) for a in answers)
    dest.write_text(body + ',\n "answers": [\n' + lines + "\n ]\n}\n", encoding="utf-8")
    json.loads(dest.read_text(encoding="utf-8"))  # must still parse

    # The other course prompts read codes the same way.
    for key in ("weed_out_classes", "easy_gen_eds"):
        path = ROOT / "prompts" / f"{key}.json"
        d = json.loads(path.read_text(encoding="utf-8"))
        d["match"] = out["match"]
        path.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    by_tier = defaultdict(int)
    for a in answers:
        by_tier[a["tier"]] += 1
    print(f"{len(answers)} classes ({sum(1 for a in answers if a['tier_source'] == 'catalog')} catalog-only), "
          f"{sum(1 for a in answers if any(CODE.fullmatch(o) for o in a['aliases']))} with extra codes -> {dest}")
    print(dict(by_tier))
    print("plankton:", ", ".join(f'{a["name"]} ({a["title"]})' for a in answers if a["tier"] == "plankton"))


if __name__ == "__main__":
    main()
