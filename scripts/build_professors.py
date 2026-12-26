#!/usr/bin/env python3
"""Builds prompts/uiuc_professors.json: "Name a current UIUC professor".

Who counts (user request, 2026-12-25): people teaching at UIUC now. The source is the same data as
build_classes.py (scripts/.cache/, Wade Fagen-Ulmschneider's GPA dataset and course catalogs):
  * taught a lecture-type section (not only discussions or labs, which TAs run) since Fall 2024, and
  * on the 2026-27 schedule: an instructor ("Last, F") in the Fall 2026 or Spring 2027 catalog,
plus well-known professors from the old curated list who are on that schedule, plus KEEP (current faculty
checked by hand whose courses list no instructor, e.g. PHYS 211 and CHEM 102 coordinators), minus GONE
(retired or left in 2026 though still matching the schedule).
Rarity: students taught in 100-499 level courses since Fall 2024 (big intro courses = common answers; MBA
and graduate enrollment doesn't make a name undergrads know), raised for professors the curated list marked
well known, and POPULAR (checked against course loads and student reputation on 2026-12-25) on top.
Professors from the old list who aren't current go to excluded, so typing them says "left it off".

Run build_classes.py first if scripts/.cache/ is empty (it downloads the data), then:
    python3 scripts/build_professors.py
"""
import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "scripts" / ".cache"
DEST = ROOT / "prompts" / "uiuc_professors.json"
# The research agents' list from 2026-12-23 ("a professor every Illini has heard of"), kept as the source of
# aliases, well-known tiers and the former professors to exclude.
CURATED = ROOT / "prompts" / "runs" / "uiuc_professors_curated_2026-12-23.json"
CATALOGS = ["course-catalog-2026-fa.csv", "course-catalog-2027-sp.csv"]
TA_TYPES = {"DIS", "LAB", "Q"}            # sections TAs run: teaching only these doesn't make a professor
TIER_RANKS = [("plankton", 10), ("schooler", 60), ("rare", 400)]   # by students taught; the rest deep_cut
ORDER = ["plankton", "schooler", "rare", "deep_cut"]

POPULAR = {
    "plankton": ["Wade Fagen-Ulmschneider", "Karle Flanagan", "Geoffrey Challen", "Carl Evans", "Brad Solomon",
                 "Lawrence Angrave", "Bhagya Gunasekera", "Jose Vazquez", "Michael Nowak", "Jeff Erickson"],
    "schooler": ["Mattox Beckman", "Margaret Fleck", "Geoffrey Herman", "Craig Zilles", "Nickvash Kani",
                 "Mariana Silva", "Abdu Alawini", "Max Fowler", "Marco Morales Aguirre", "Steve Lumetta",
                 "Ujjal Bhowmik", "Zuofu Cheng", "Jonathon Schuh", "John Leveritt", "Kelly Marville", "Tina Huang",
                 "Christian Ray", "Jose Andino Martinez", "Jordan Axelson", "Armanda Formigao Gameiro",
                 "Thomas Hummel", "Vimal Rao", "Kelly Findley", "David Unger", "Isaac DiIanni", "Bryan Buckley",
                 "Jer-Chin Chuang", "Felix Leditzky", "Manijeh Bahreini Esfahani", "April Hoffmeister",
                 "Aldo Manfroi", "Sterling Raskie", "Mark Wolters", "Mitch Fisher", "Craig Lemoine",
                 "Benjamin Clegg", "Jessie Choate", "Amanda Winans", "Toni Gist", "Christy Bazan", "Ripan Malhi",
                 "Jonathon Smith", "Tim Stelzer", "Lisa Travis"],
}
# Current, checked on department directories, but their courses list no instructor in the 2026-27 catalog.
KEEP = {
    "Tim Stelzer": "PHYS 211 (physics directory: Professor)",
    "Paul Kwiat": "PHYS (physics directory: Professor)",
    "Lisa Travis": "PSYC 100 (psychology directory: Senior Lecturer)",
    "Thomas Hummel": "CHEM 102",
    "Aldo Manfroi": "MATH 285",
}
# Match the schedule (or taught recently) but retired or left: reason shown to players who type them.
GONE = {
    "Don DeCoste": "Retired in summer 2026",
    "Jacob Covey": "Left UIUC for the University of Chicago in July 2026",
    "Paul Stoddard": "Retired in spring 2026",
    "Jose Mestre": "Professor emeritus",
    "Naomi Makins": "Professor emerita",
    "Sanjay Patel": "Professor emeritus",
    "Wendy K. Tam Cho": "Professor emerita since 2024",
    "Chenhui Shao": "Left UIUC for the University of Michigan",
    "Steve Petruzzello": "Professor emeritus",
}
GEM = {
    "name": "May Berenbaum",
    "why": "One of the world's best-known entomologists (National Medal of Science) and the founder of the "
           "Insect Fear Film Festival, still teaching IB 435 and 444 in 2026-27. Famous well beyond campus, "
           "yet hardly anyone outside her classes would think to name her.",
}
# Given names the GPA data cut to 8 letters: the full name where there's only one way to finish it.
GIVEN_FULL = {"Catherin": "Catherine", "Katherin": "Katherine", "Jacquely": "Jacqueline", "Cristhia": "Cristhian",
              "Francisc": "Francisco"}


def read(path):
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    return list(csv.DictReader(text.splitlines()))


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower()


def term_key(yt):
    """'2025-fa' -> 20253. Winter session (Dec-Jan) sorts first in its year, then spring, summer, fall."""
    year, _, t = yt.partition("-")
    return int(year) * 10 + {"wi": 0, "sp": 1, "su": 2, "fa": 3}.get(t, 0)


def split_name(raw):
    """'Gunasekera, Mutha Merenna' -> ('Gunasekera', 'Mutha Merenna')."""
    last, _, given = raw.partition(",")
    return last.strip(), given.strip()


def display(last, given):
    # Drop trailing middle initials ("Karle A" -> "Karle"); keep leading initials ("V.N. Vimal").
    words = given.split()
    while len(words) > 1 and re.fullmatch(r"[A-Z]\.?", words[-1]):
        words.pop()
    if words and words[0] in GIVEN_FULL:
        words[0] = GIVEN_FULL[words[0]]
    return f"{' '.join(words)} {last}".strip()


def main():
    old = json.loads(CURATED.read_text(encoding="utf-8"))

    # The catalogs give "Last, F" with the first name people go by, which can differ from the GPA data's
    # legal first name (Gunasekera is "B" for Bhagya, not "M" for Mutha): any initial of any given name counts.
    on_schedule, cat_last = set(), set()
    for f in CATALOGS:
        for r in read(CACHE / f):
            for x in r["Instructors"].split(";"):
                last, given = split_name(x.strip())
                if last and given:
                    on_schedule.add((fold(last), fold(given)[0]))
                    cat_last.add(last)

    def full_last(last):
        # The GPA data cuts surnames at 15 characters; the catalog has them whole.
        if len(last) < 15:
            return last
        hits = {c for c in cat_last if c.startswith(last)}
        return hits.pop() if len(hits) == 1 else last

    def scheduled(last, givens):
        return any((fold(last), fold(g)[0]) in on_schedule for g in givens if len(g) > 1 or g.isalpha())

    students, undergrad = defaultdict(int), defaultdict(int)
    areas = defaultdict(lambda: defaultdict(int))
    for r in read(CACHE / "uiuc-gpa-dataset.csv"):
        if term_key(r["YearTerm"]) < term_key("2024-fa") or r["Sched Type"].strip().upper() in TA_TYPES:
            continue
        raw = r["Primary Instructor"].strip()
        if not raw or "," not in raw:
            continue
        last, given = split_name(raw)
        who = f"{full_last(last)}, {given}"
        n = int(r["Students"] or 0)
        students[who] += n
        if r["Number"].isdigit() and 100 <= int(r["Number"]) < 500:
            undergrad[who] += n
        areas[who][f"{r['Subject']} {r['Number']}"] += n

    current = [w for w in students if scheduled(split_name(w)[0], split_name(w)[1].replace(".", " ").split())
               or display(*split_name(w)) in KEEP]
    current.sort(key=lambda w: (-undergrad[w], -students[w]))

    # The old curated list: well-known professors keep their aliases and (if more common) their tier.
    curated = defaultdict(list)
    for a in old.get("answers", []):
        if a.get("status") != "closed":
            curated[fold(a["name"].split()[-1])].append(a)

    def words_of(names):
        return {fold(w) for n in names for w in n.replace(".", " ").split() if len(w.strip(".")) > 1}

    def curated_match(last, given):
        names = words_of([given])
        for a in curated.get(fold(last.split()[-1]), []):
            if names & words_of([a["name"]] + a.get("aliases", [])):
                return a
        return None

    answers, used_old = [], set()

    def add(name, aliases, tier, area):
        answers.append({"name": name, "aliases": aliases, "tier": tier, "status": "open", "area": area})

    for rank, who in enumerate(current):
        last, given = split_name(who)
        tier = next((t for t, cut in TIER_RANKS if rank < cut), "deep_cut")
        c = curated_match(last, given)
        name = display(last, given)
        aliases = []
        if c:
            used_old.add(c["name"])
            if c.get("tier") in ORDER and ORDER.index(c["tier"]) < ORDER.index(tier):
                tier = c["tier"]
            if fold(c["name"]) != fold(name):
                name, aliases = c["name"], [display(last, given)]
            aliases += [x for x in c.get("aliases", []) if fold(x) != fold(name)]
        full = f"{given} {last}"
        if fold(full) != fold(name) and full not in aliases:
            aliases.append(full)
        top = sorted(areas[who].items(), key=lambda x: -x[1])[:3]
        add(name, aliases, tier, ", ".join(k for k, _ in top) + f" ({students[who]:,} students since Fall 2024)")

    # Well-known professors the GPA data misses (e.g. their sections are filed under a co-instructor) but who
    # are on the 2026-27 schedule, and the hand-checked KEEP list.
    for c in old.get("answers", []):
        if c["name"] in used_old or c.get("status") == "closed":
            continue
        last = c["name"].split()[-1]
        givens = [w for n in [c["name"]] + c.get("aliases", []) for w in n.replace(".", " ").split()[:-1]]
        if c["name"] in KEEP or scheduled(last, givens):
            used_old.add(c["name"])
            tier = c["tier"] if c.get("tier") in ORDER else "deep_cut"
            add(c["name"], list(c.get("aliases", [])), tier, KEEP.get(c["name"]) or (c.get("area") or "") + " (on the 2026-27 schedule)")

    # Drop the retired and departed; one entry per name; popularity on top.
    answers = [a for a in answers if a["name"] not in GONE]
    seen, unique = set(), []
    for a in answers:
        if fold(a["name"]) not in seen:
            seen.add(fold(a["name"]))
            unique.append(a)
    answers = unique
    names = {a["name"] for a in answers}
    missing = [n for t in POPULAR for n in POPULAR[t] if n not in names]
    for t, people in POPULAR.items():
        for a in answers:
            if a["name"] in people:
                a["tier"] = t
    for a in answers:
        if a["tier"] == "plankton" and not any(a["name"] in p for p in POPULAR.values()):
            a["tier"] = "schooler"   # the top tier is only the names students say most

    # Last name alone, when only one current professor has it.
    by_last = defaultdict(list)
    for a in answers:
        by_last[fold(a["name"].split()[-1])].append(a)
    for key, group in by_last.items():
        if len(group) == 1 and len(key) >= 4:
            last = group[0]["name"].split()[-1]
            if last not in group[0]["aliases"]:
                group[0]["aliases"].append(last)
    # No alias may also be another answer's name or alias (the matcher would call it ambiguous anyway).
    count = Counter(fold(x) for a in answers for x in set([a["name"]] + a["aliases"]))
    for a in answers:
        a["aliases"] = [x for i, x in enumerate(a["aliases"]) if count[fold(x)] == 1 and fold(x) not in
                        {fold(y) for y in a["aliases"][:i]}]

    gem = GEM
    for a in answers:
        if a["name"] == gem["name"]:
            a["tier"] = "krillion"

    gone = [{"name": n, "reason": r} for n, r in GONE.items()] + [
        {"name": a["name"], "reason": "Not teaching at UIUC in 2026-27 (not on the Fall 2026 or Spring 2027 schedule)"}
        for a in old.get("answers", []) if a["name"] not in used_old and a["name"] not in GONE and fold(a["name"]) not in seen
    ]
    out = {
        "prompt": "Name a current UIUC professor",
        "category": old.get("category", "academics"),
        "label": "Current prof",
        "status": "built from data 2026-12-25",
        "built": "scripts/build_professors.py",
        "scope": "People teaching at UIUC now: taught a lecture-type course (not only TA-run discussions or labs) "
                 "since Fall 2024 and on the Fall 2026 or Spring 2027 schedule, plus current faculty checked by hand. "
                 "Tiers by undergraduates taught since Fall 2024, raised for professors students know well.",
        "gem": gem,
        "match": old.get("match", {"filler": ["professor", "prof", "dr", "doctor"]}),
        "share_aliases": False,
        "answers": answers,
        "excluded": {"out_of_scope": gone, "rejected": old.get("excluded", {}).get("rejected", [])},
    }
    DEST.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(answers)} current professors, {len(gone)} excluded as not current.",
          dict(Counter(a["tier"] for a in answers)))
    if missing:
        print("POPULAR names not found as answers:", missing)
    if gem["name"] not in names:
        print("GEM not an answer:", gem["name"])


if __name__ == "__main__":
    main()
