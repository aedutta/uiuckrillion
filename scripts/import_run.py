"""Turn a prompt-pipeline workflow result into game-ready prompt files.

Usage: python scripts/import_run.py <workflow-output.json> <run-name>

- Saves the full evidence (sources, reasons, judge votes) to prompts/runs/<run-name>.json
- Writes prompts/<key>.json for each prompt (in-scope answers only, with review notes)
- Adds each key to prompts/manifest.json
"""
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROMPTS = ROOT / "prompts"
ORDER = {"plankton": 0, "schooler": 1, "rare": 2, "deep_cut": 3, "krillion": 4}


def unescape(x):
    if isinstance(x, str):
        return html.unescape(x)
    if isinstance(x, list):
        return [unescape(i) for i in x]
    if isinstance(x, dict):
        return {k: unescape(v) for k, v in x.items()}
    return x


def results_of(raw):
    r = raw.get("result", raw)
    if isinstance(r, str):
        r = json.loads(r)
    if isinstance(r, dict) and "done" in r:
        return r["done"], r.get("failed", [])
    return r, []


def to_prompt_file(p, run_name):
    inscope = [a for a in p["answers"] if a.get("fits_scope", True)]
    inscope.sort(key=lambda a: (ORDER.get(a.get("tier"), 9), a["name"]))
    pairs = []
    seen = set()
    for c in p.get("alias_collisions", []):
        key = tuple(sorted([(c["a"], c["a_text"]), (c["b"], c["b_text"])]))
        if key not in seen:
            seen.add(key)
            pairs.append(f'{c["a_text"]!r} ({c["a"]}) vs {c["b_text"]!r} ({c["b"]})')
    out = {
        "prompt": p["prompt"],
        # One of the keys in prompts/categories.json; tests/categories.test.js fails until it is set.
        "category": p.get("category"),
        "status": "draft - needs team review",
        "built": f"prompt pipeline; evidence in prompts/runs/{run_name}.json",
        "scope": p.get("scope"),
        "gem": p.get("gem"),
        "too_clever": p.get("too_clever", []),
        "answers": [
            {
                "name": a["name"],
                "aliases": a.get("aliases", []),
                "tier": a.get("tier"),
                "status": a.get("status", "open"),
                "area": a.get("area"),
                "sources": a.get("source_urls", []),
            }
            for a in inscope
        ],
        "excluded": {
            "out_of_scope": [{"name": a["name"], "reason": a.get("reason")} for a in p["answers"] if not a.get("fits_scope", True)],
            "rejected": p.get("rejected", []),
        },
        "review": {
            "alias_collisions": pairs,
            "closed_or_uncertain": [f'{a["name"]} [{a.get("status")}] tier={a.get("tier")}' for a in inscope if a.get("status") != "open"],
            "untiered": [a["name"] for a in inscope if not a.get("tier")],
        },
    }
    if p.get("official_sources"):
        out["official_sources"] = p["official_sources"]
        out["official_complete"] = p.get("official_complete")
        out["coverage_note"] = p.get("coverage_note")
    return out


def main():
    src, run_name = Path(sys.argv[1]), sys.argv[2]
    raw = json.loads(src.read_text(encoding="utf-8"))
    done, failed = results_of(raw)
    done = unescape(done)
    (PROMPTS / "runs").mkdir(parents=True, exist_ok=True)
    (PROMPTS / "runs" / f"{run_name}.json").write_text(json.dumps(done, indent=1, ensure_ascii=False), encoding="utf-8")

    manifest_path = PROMPTS / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {"prompts": []}
    for p in done:
        out = to_prompt_file(p, run_name)
        dest = PROMPTS / f'{p["key"]}.json'
        if not out["category"] and dest.exists():   # re-importing a prompt keeps the category it was given
            out["category"] = json.loads(dest.read_text(encoding="utf-8")).get("category")
        (PROMPTS / f'{p["key"]}.json').write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
        if p["key"] not in manifest["prompts"]:
            manifest["prompts"].append(p["key"])
        tiers = {}
        for a in out["answers"]:
            tiers[a["tier"]] = tiers.get(a["tier"], 0) + 1
        gem = (out.get("gem") or {}).get("name")
        print(f'{p["key"]:20} {len(out["answers"]):4} answers  {tiers}  gem={gem}  '
              f'closed/uncertain={len(out["review"]["closed_or_uncertain"])} collisions={len(out["review"]["alias_collisions"])}')
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    if failed:
        print("FAILED in workflow:", ", ".join(failed))


if __name__ == "__main__":
    main()
