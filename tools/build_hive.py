#!/usr/bin/env python3
"""Hive: one small file per bill with what the automatic assessment needs, so the server can work it out
itself when a bill is routed (the browser only sends the bill's id and the divisions picked).

Reads <data>/<session>/bills.json and text-*.json (and ai.json, if the data update wrote one) and writes
<data>/<session>/hive/<BILL>.json for every numbered bill:
  { n, t, sp, ver, gd, docs, secs, sug, fn: { net, ag, none, ind }, agd, hp, ai }

  python3 -I tools/build_hive.py new-data      # in the data update, before the new data is swapped in
  python3 -I tools/build_hive.py site/data     # by hand

It also writes <data>/<session>/hive/_hp.json, every bill's highlighted provisions in one file, for routing the whole Bills
page on the server (lib/sections.js).

Old files for bills that are gone are removed. Nothing is downloaded.
"""
import glob, json, os, re, sys

NUM = re.compile(r"^[A-Z]{2,4}\d{3,4}$")
PDF = re.compile(r"^https://le\.utah\.gov/Session/\d{4}/bills/[a-z]+/[A-Z0-9]+\.(xml|pdf)$", re.I)


def build(root, session):
    d = os.path.join(root, session)
    try:
        bills = json.load(open(os.path.join(d, "bills.json")))
    except (OSError, ValueError):
        return 0
    if not isinstance(bills, list):
        return 0
    hp = {}
    for f in glob.glob(os.path.join(d, "text-*.json")):
        try:
            chunk = json.load(open(f))
        except (OSError, ValueError):
            continue
        for num, passages in chunk.items():
            t = " ".join(p[1] for p in passages if isinstance(p, list) and len(p) > 1 and p[0] == "Highlighted provisions")
            if t:
                hp[num] = re.sub(r"[\u0001\u0002]", "", t)
    try:
        ai = json.load(open(os.path.join(d, "ai.json")))
    except (OSError, ValueError):
        ai = {}
    out = os.path.join(d, "hive")
    os.makedirs(out, exist_ok=True)
    keep = {"_hp.json"}
    nums = {b.get("n") for b in bills}
    with open(os.path.join(out, "_hp.json"), "w", encoding="utf-8") as f:
        json.dump({n: t for n, t in sorted(hp.items()) if n in nums}, f, separators=(",", ":"), ensure_ascii=False)
    for b in bills:
        n = b.get("n") or ""
        if not NUM.match(n):
            continue
        fn = b.get("fn") or None
        rec = {
            "n": n, "t": b.get("t") or "", "sp": b.get("sp") or "", "ver": b.get("ver") or "", "gd": b.get("gd") or "",
            # only the bill text links, for the version's PDF
            "docs": [[v[0], [x for x in (v[1] or []) if len(x) > 2 and PDF.match(x[2] or "")]] for v in (b.get("docs") or []) if isinstance(v, list) and len(v) > 1],
            "secs": b.get("secs") or [], "sug": b.get("sug") or [],
            "fn": {k: fn[k] for k in ("net", "ag", "none", "ind") if k in fn} if fn else None,
            "agd": b.get("agd") or [], "hp": hp.get(n, ""),
        }
        if isinstance(ai, dict) and ai.get(n):
            rec["ai"] = ai[n]
        p = os.path.join(out, n + ".json")
        s = json.dumps(rec, separators=(",", ":"), ensure_ascii=False)
        keep.add(n + ".json")
        try:
            if open(p, encoding="utf-8").read() == s:
                continue
        except OSError:
            pass
        with open(p, "w", encoding="utf-8") as fh:
            fh.write(s)
    for f in os.listdir(out):
        if f.endswith(".json") and f not in keep:
            os.remove(os.path.join(out, f))
    return len(keep) - 1


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "site/data"
    for s in sorted(os.listdir(root)):
        if os.path.isdir(os.path.join(root, s)) and re.match(r"^\d{4}[A-Z0-9]{2,4}$", s):
            print(f"{s}: {build(root, s)} bills")


if __name__ == "__main__":
    main()
