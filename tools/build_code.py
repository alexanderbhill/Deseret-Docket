#!/usr/bin/env python3
"""Rebuilds lib/utah-code.js: every title of the Utah Code and every chapter in it, from the Legislature's own Code
index (https://le.utah.gov/xcode/code.html). The Hive's Routing Table lists the titles, and clicking one lists its
chapters. Run it when the Code changes (new chapters usually take effect in May, after a session):

    python3 tools/build_code.py
"""
import concurrent.futures as cf, datetime, html, json, os, re, sys, time, urllib.request

BASE = "https://le.utah.gov/xcode/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib", "utah-code.js")
UA = {"User-Agent": "DeseretDocket/1.0 (+https://deseret-docket.pages.dev)"}


def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            err = e
            time.sleep(1 + i)
    raise err


def text(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", x))).strip()


def children(path):
    """(link, label, name) for each title or chapter a Code page lists. The page names its current version's file."""
    version = re.search(r'versionDefault="([^"]+)"', get(BASE + path)).group(1)
    folder = path.rsplit("/", 1)[0] + "/" if "/" in path else ""
    table = get(f"{BASE}{folder}{version}.html").split('id="childtbl"')[1]
    return [(m[0], text(m[1]), text(m[2])) for m in re.findall(r'<td[^>]*><a href="([^"]+)">([\s\S]*?)</a></td>\s*<td[^>]*>([\s\S]*?)</td>', table)]


def main():
    titles = [(lab[6:], name) for _, lab, name in children("code.html") if lab.startswith("Title ")]
    with cf.ThreadPoolExecutor(4) as pool:
        lists = list(pool.map(lambda t: children(f"Title{t[0]}/{t[0]}.html"), titles))
    chapters = {}
    for (t, _), kids in zip(titles, lists):
        chapters[t] = [[f"{t}-{lab[8:]}", name] for _, lab, name in kids if lab.startswith("Chapter ")]
    empty = [t for t, l in chapters.items() if not l]
    if len(titles) < 90 or empty:
        sys.exit(f"Only {len(titles)} titles read, none listed for {empty}; nothing written.")
    j = lambda x: json.dumps(x, ensure_ascii=False)
    today = datetime.date.today().isoformat()
    with open(OUT, "w") as f:
        f.write("// Every title of the Utah Code and every chapter in it, from the Legislature's Code index (le.utah.gov/xcode).\n"
                "// Written by tools/build_code.py; don't edit by hand. The Hive's Routing Table always lists each title (53, 53E and\n"
                "// 53F are separate titles); a title nobody has given a division yet doesn't route anything until someone does.\n"
                f"export const UTAH_CODE_VERSION = {j(today)};\nexport const UTAH_CODE = [\n")
        f.write(",\n".join(j([t, n]) for t, n in titles))
        f.write("\n];\n// Title → its chapters: [code, name].\nexport const UTAH_CHAPTERS = {\n")
        f.write(",\n".join(f"{j(t)}: {j(l)}" for t, l in chapters.items()))
        f.write("\n};\n")
    print(f"{len(titles)} titles, {sum(map(len, chapters.values()))} chapters")


if __name__ == "__main__":
    main()
