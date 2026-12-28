#!/usr/bin/env python3
"""Deseret Docket extras, run after update_docket.py on each data update.

  data/ag.json               the Utah Attorney General's office in the news: press releases, AG Brown's
                             op-eds, and newspaper stories that mention the office (Learn → AG's Office)
  data/media.json            news stories (RSS feeds in site/config.json) that mention a bill, a simple
                             sentiment score per bill, and what's trending in the news.

Usage:  python3 -I intel_update.py OUT_DIR [--prev PREV_DIR]
Every outside source is optional: if one fails, the rest still run and the old data is kept.
"""
import argparse, json, os, re, sys, time, glob, urllib.request, urllib.parse, html, email.utils
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = json.load(open(os.path.join(HERE, "site", "config.json")))
UA = {"User-Agent": "DeseretDocket/1.0 (+https://deseret-docket.pages.dev)"}


def get(url, data=None, headers=None, timeout=40):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def load(path, default):
    try:
        return json.load(open(path))
    except Exception:
        return default


# ---------------------------------------------------------------- media
POS = set("""support supports supported win wins good great helpful protect protects protecting improve improves improved benefit benefits
celebrate celebrated praise praised success successful strong safer fair fairness relief boost welcome welcomed applaud hope hopeful
landmark bipartisan common-sense commonsense thank thanks love wonderful important needed smart sensible progress""".split())
NEG = set("""oppose opposes opposed opposition against bad worse worst harm harms harmful dangerous risk risky attack attacks unfair
unconstitutional lawsuit sue sued controversial outrage outraged angry concern concerns concerned worried fail fails failed
cut cuts kill kills killed overreach terrible awful wrong problem problems crisis threat threatens backlash criticism criticized slammed""".split())


def sentiment(text):
    words = re.findall(r"[a-z][a-z'-]+", text.lower())
    p = sum(w in POS for w in words); n = sum(w in NEG for w in words)
    return 0.0 if p + n == 0 else round((p - n) / (p + n), 2)


def parse_feed(raw, name):
    s = raw.decode("utf-8", "replace")
    items = []
    for m in re.finditer(r"<(item|entry)\b[\s\S]*?</\1>", s):
        blk = m.group(0)
        def tag(t):
            mm = re.search(rf"<{t}\b[^>]*>([\s\S]*?)</{t}>", blk)
            v = mm.group(1) if mm else ""
            v = re.sub(r"<!\[CDATA\[([\s\S]*?)\]\]>", r"\1", v)
            return html.unescape(re.sub(r"<[^>]+>", " ", v)).strip()
        link = tag("link")
        if not link:
            lm = re.search(r'<link[^>]*href="([^"]+)"', blk)
            link = lm.group(1) if lm else ""
        date = tag("pubDate") or tag("published") or tag("updated") or tag("dc:date")
        try:
            d = email.utils.parsedate_to_datetime(date).astimezone(timezone.utc).isoformat()[:16]
        except Exception:
            d = date[:16]
        # A picture for the story, if the feed has one (media:content, media:thumbnail, an enclosure, or the first <img>).
        im = re.search(r'<media:(?:content|thumbnail)[^>]*url="([^"]+)"', blk) or re.search(r'<enclosure[^>]*url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"', blk, re.I) or re.search(r'<img[^>]*src=["\']([^"\']+)', html.unescape(blk))
        img = html.unescape(im.group(1)) if im else ""
        items.append({"t": tag("title")[:300], "d": re.sub(r"\s+", " ", tag("description") or tag("summary") or tag("content"))[:600], "u": link, "date": d, "src": name, "kind": "news", **({"img": img} if img.startswith("https://") else {})})
    return items


# A story is about a bill when it gives the bill's number (HB 88, House Bill 88). The bill's title alone isn't enough: many
# are ordinary phrases or the names of crimes ("Domestic Violence in the Presence of a Child"), so a title only counts when
# the story also says it's about legislation or names the bill's sponsor as a legislator.
LAWMAKING = re.compile(r"\b(?:(?i:legislation|legislature|legislative|lawmakers?|legislators?|capitol hill|general session)|(?i:house|senate|joint|concurrent|proposed) (?i:bill|resolution)|(?i:this|the|a|new|proposed|his|her|their) bills?(?! [A-Z]))\b")


def about_bill(text, num_rx, title_rx, sponsor_rx):
    if num_rx.search(text):
        return True
    return bool(title_rx and title_rx.search(text) and (LAWMAKING.search(text) or (sponsor_rx and sponsor_rx.search(text))))


def bill_matchers(bills):
    out = []
    for b in bills:
        m = re.match(r"([A-Z]+)0*(\d+)$", b["n"])
        if not m:
            continue
        pre, n = m.group(1), m.group(2)
        long = {"HB": r"house bill", "SB": r"senate bill", "HJR": r"house joint resolution", "SJR": r"senate joint resolution", "HCR": r"house concurrent resolution", "SCR": r"senate concurrent resolution"}.get(pre)
        pats = [r"\b" + r"\.?\s?".join(pre) + rf"\.?\s*0*{n}\b"]
        if long:
            pats.append(rf"\b{long}\s+0*{n}\b")
        title = b.get("t", "")
        tre = re.compile(r"\b" + re.escape(title) + r"\b", re.I) if len(title.split()) >= 4 else None
        last = re.sub(r"^(?:Rep|Sen)\.\s*", "", b.get("sp") or "").split(",")[0].strip()
        sre = re.compile(r"\b(?:Rep\.?|Representative|Sen\.?|Senator)\s+(?:[A-Z][\w.'-]*\s+){0,2}" + re.escape(last) + r"\b") if last else None
        out.append((b["n"], re.compile("|".join(pats), re.I), tre, sre))
    return out


# Stories about the Utah Legislature, for the "Legislature in the news" feed. Every story needs a Utah signal (a phrase
# from site/config.json → legNews.utahSignals, a Utah legislator by title or full name, a bill number from this session,
# or "Capitol Hill" with Utah or Salt Lake). Stories that only mention Congress, the U.S. House or Senate, "federal", or a
# member of Utah's congressional delegation are dropped unless they also have a Utah signal. The lists live in
# site/config.json → legNews so they can be changed without touching code.
LEGNEWS = CONFIG.get("legNews", {})
def _rx(words):
    words = [w for w in (words or []) if w]
    return re.compile(r"\b(?:" + "|".join(words) + r")\b", re.I) if words else None
UTAH_SIGNAL = _rx(LEGNEWS.get("utahSignals"))
CAPITOL = _rx(LEGNEWS.get("capitolHill") or ["capitol hill"])
CAPITOL_WITH = _rx(LEGNEWS.get("capitolHillWith") or ["utah", "salt lake"])
EXCLUDE = _rx(LEGNEWS.get("exclude"))
DELEGATION = _rx(LEGNEWS.get("delegation"))


def legislator_rx(legs):
    """Utah legislators by title and last name ("Rep. Peterson", "Sen. Harper") or by full name ("Thomas Peterson")."""
    pats = []
    for l in legs or []:
        last = (l.get("full") or "").split(",")[0].strip()
        if not last:
            continue
        first = (l.get("name") or "").split(" ")[0]
        t = r"(?:rep\.?|representative)" if l.get("house") == "H" else r"(?:sen\.?|senator)"
        pats.append(t + r"\s+(?:[A-Z][\w.'-]*\s+){0,2}" + re.escape(last))
        if first:
            pats.append(re.escape(first) + r"\s+(?:[A-Z]\.\s+)?" + re.escape(last))
    return re.compile(r"\b(?:" + "|".join(pats) + r")\b", re.I) if pats else None


def bill_number_rx(bills):
    """This session's bill numbers: H.B. 12, SB 80, H.J.R. 3, S.J.R. 4 (and the other kinds the session has)."""
    pats = []
    for b in bills or []:
        m = re.match(r"([HS])(B|JR|CR|R)0*(\d+)$", b.get("n", ""))
        if m:
            letters = list(m.group(1) + m.group(2))
            pats.append(r"\.?\s?".join(letters) + rf"\.?\s*0*{m.group(3)}")
    return re.compile(r"\b(?:" + "|".join(pats) + r")\b", re.I) if pats else None


def utah_signal(text, leg_rx, bill_rx):
    if UTAH_SIGNAL and UTAH_SIGNAL.search(text):
        return True
    if leg_rx and leg_rx.search(text):
        return True
    if bill_rx and bill_rx.search(text):
        return True
    return bool(CAPITOL and CAPITOL.search(text) and CAPITOL_WITH and CAPITOL_WITH.search(text))


def legislature_news(items, old, now, legs=None, bills=None):
    cutoff = (now - timedelta(days=10)).isoformat()[:16]
    leg_rx, bill_rx = legislator_rx(legs), bill_number_rx(bills)
    seen, out = set(), []
    for it in sorted(items + old, key=lambda x: x.get("date") or "", reverse=True):
        t, d = it.get("t", ""), it.get("d", "")
        key = re.sub(r"[^a-z0-9]+", "", t.lower())[:60]
        if not t or not it.get("u") or (it.get("date") or "") < cutoff or it["u"] in seen or key in seen:
            continue
        text = f"{t} {d}"
        if not utah_signal(text, leg_rx, bill_rx):
            continue  # national stories (Congress, other states' legislatures, federal bills) never have one
        # A Utah member of Congress in the headline with no Utah legislative signal there is a federal story.
        if (EXCLUDE and EXCLUDE.search(t) or DELEGATION and DELEGATION.search(t)) and not utah_signal(t, leg_rx, bill_rx):
            continue
        seen.update([it["u"], key])
        out.append({k: it[k] for k in ("t", "d", "u", "date", "src", "img") if it.get(k)} | {"d": d[:240]})
    return out[:30]


# ---------------------------------------------------------------- the AG's office in the news
AG_SITE = "https://attorneygeneral.utah.gov"
AG_RX = re.compile(r"\b(utah attorney general|attorney general derek brown|ag derek brown|derek brown|attorney general'?s office|utah ag\b|state attorney general)", re.I)
NOT_AG = re.compile(r"\b(u\.s\. attorney general|us attorney general|attorney general (?:pam |pamela )?bondi|department of justice|justice department)\b", re.I)


def ag_opeds():
    """Op-eds and articles AG Brown lists on attorneygeneral.utah.gov/op-eds-and-articles/."""
    s = get(f"{AG_SITE}/op-eds-and-articles/").decode("utf-8", "replace")
    out = []
    for m in re.finditer(r'<h[23][^>]*>\s*<a[^>]+href="(https?://[^"]+)"[^>]*>([\s\S]*?)</a>\s*</h[23]>(?:\s*<p[^>]*>([\s\S]*?)</p>)?', s):
        u, t, d = m.group(1), m.group(2), m.group(3) or ""
        if "attorneygeneral.utah.gov" in u:
            continue
        t = html.unescape(re.sub(r"<[^>]+>", "", t)).strip()
        dm = re.search(r"/(20\d\d)/(\d\d)/(\d\d)/", u)
        src = re.sub(r"^www\.", "", urllib.parse.urlparse(u).netloc)
        src = {"deseret.com": "Deseret News", "sltrib.com": "Salt Lake Tribune", "ksl.com": "KSL", "foxnews.com": "Fox News", "thehill.com": "The Hill", "wsj.com": "Wall Street Journal"}.get(src, src)
        out.append({"t": t.replace("Opinion: ", "")[:240], "u": u, "src": src, "d": html.unescape(re.sub(r"<[^>]+>", "", d)).strip()[:300], "date": f"{dm.group(1)}-{dm.group(2)}-{dm.group(3)}" if dm else ""})
    return sorted(out, key=lambda x: x["date"], reverse=True)


def build_ag(out, prev, items):
    old = load(os.path.join(prev, "ag.json"), {}) if prev else {}
    res = {"fetched": datetime.now(timezone.utc).isoformat()[:16]}
    try:  # the office's own press releases (skip the "Schedule" posts)
        raw = get(f"{AG_SITE}/feed/").decode("utf-8", "replace")
        press = []
        for blk in re.findall(r"<item\b[\s\S]*?</item>", raw):
            cats = re.findall(r"<category><!\[CDATA\[([^\]]*)", blk)
            if "Schedule" in cats and "News" not in cats:
                continue
            press += [{**x, "src": "AG’s office"} for x in parse_feed(blk.encode(), "AG’s office")]
        res["press"] = press[:20] or old.get("press", [])
    except Exception as e:
        print(f"  ag press: {e}", file=sys.stderr); res["press"] = old.get("press", [])
    try:
        res["oped"] = ag_opeds() or old.get("oped", [])
    except Exception as e:
        print(f"  ag op-eds: {e}", file=sys.stderr); res["oped"] = old.get("oped", [])
    # newspaper stories that mention the office, kept for 60 days
    cutoff = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()[:16]
    seen, news = set(), []
    for it in sorted(items + old.get("news", []), key=lambda x: x.get("date") or "", reverse=True):
        text = f"{it.get('t', '')} {it.get('d', '')}"
        if not it.get("u") or it["u"] in seen or (it.get("date") or "") < cutoff or "attorneygeneral.utah.gov" in it["u"]:
            continue
        if AG_RX.search(text) and not (NOT_AG.search(it.get("t", "")) and not re.search(r"\butah\b|derek brown", text, re.I)):
            seen.add(it["u"])
            news.append({k: it[k] for k in ("t", "u", "date", "src", "img") if it.get(k)} | {"d": it.get("d", "")[:260], "s": sentiment(text)})
    res["news"] = news[:40]
    json.dump(res, open(os.path.join(out, "ag.json"), "w"), separators=(",", ":"))
    print(f"  ag: {len(res['press'])} press releases, {len(res['oped'])} op-eds, {len(res['news'])} news stories")


def build_media(out, prev):
    old = load(os.path.join(prev, "media.json"), {}) if prev else {}
    idx = load(os.path.join(out, "index.json"), {})
    live = [s["id"] for s in idx.get("sessions", []) if s.get("count")]
    session = live[0] if live else old.get("session") or ""
    bills = load(os.path.join(out, session, "bills.json"), []) if live else []
    items, status = [], []
    for f in CONFIG.get("newsFeeds", []):
        try:
            got = parse_feed(get(f["url"]), f["name"])
            items += got; status.append({"name": f["name"], "ok": True, "n": len(got)})
        except Exception as e:
            status.append({"name": f["name"], "ok": False, "err": str(e)[:120]})
    cutoff = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()[:16]
    matchers = bill_matchers(bills)
    per = {num: list(v.get("items", [])) for num, v in (old.get("bills") or {}).items()} if old.get("session") == session else {}
    # Stories kept from earlier updates have to pass today's test too.
    tests = {m[0]: m[1:] for m in matchers}
    per = {num: [x for x in lst if num in tests and about_bill(f"{x.get('t', '')} {x.get('d', '')}", *tests[num])] for num, lst in per.items()}
    for it in items:
        text = f"{it['t']} {it['d']}"
        for num, *rx in matchers:
            if about_bill(text, *rx):
                lst = per.setdefault(num, [])
                if not any(x["u"] == it["u"] for x in lst):
                    lst.append({**it, "s": sentiment(text)})
    bills_out = {}
    now = datetime.now(timezone.utc)
    day, week = {}, {}
    for num, lst in per.items():
        lst = sorted([x for x in lst if (x.get("date") or "") >= cutoff], key=lambda x: x.get("date") or "", reverse=True)[:60]
        if not lst:
            continue
        recent = [x for x in lst if (x.get("date") or "") >= (now - timedelta(days=14)).isoformat()[:16]] or lst[:10]
        score = round(sum(x["s"] for x in recent) / len(recent), 2)
        bills_out[num] = {"items": lst, "score": score, "n": len(recent), "news": sum(x["kind"] == "news" for x in recent), "social": 0}
        day[num] = sum((x.get("date") or "") >= (now - timedelta(days=1)).isoformat()[:16] for x in lst)
        week[num] = sum((x.get("date") or "") >= (now - timedelta(days=7)).isoformat()[:16] for x in lst)
    top = lambda m: [[k, v] for k, v in sorted(m.items(), key=lambda kv: -kv[1]) if v][:15]
    leg = legislature_news(items, old.get("leg") or [], now, load(os.path.join(out, "legislators.json"), []), bills)
    try:
        build_ag(out, prev, items)
    except Exception as e:
        print(f"  ag failed: {e}", file=sys.stderr)
    json.dump({"session": session, "fetched": now.isoformat()[:16], "sources": status, "bills": bills_out, "trending": {"day": top(day), "week": top(week)}, "leg": leg},
              open(os.path.join(out, "media.json"), "w"), separators=(",", ":"))
    print(f"  media: {len(items)} items read, {len(bills_out)} bills mentioned, {len(leg)} legislature stories")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--prev")
    a = ap.parse_args()
    idx = load(os.path.join(a.out, "index.json"), {})
    try:
        build_media(a.out, a.prev)
    except Exception as e:
        print(f"  media failed: {e}", file=sys.stderr)
        if a.prev and os.path.exists(os.path.join(a.prev, "media.json")):
            import shutil; shutil.copy(os.path.join(a.prev, "media.json"), os.path.join(a.out, "media.json"))
    # carry forward files other jobs write (media availability analyses)
    if a.prev:
        import shutil
        for f in ("media-avail.json", "ag.json"):
            if os.path.exists(os.path.join(a.prev, f)) and not os.path.exists(os.path.join(a.out, f)):
                shutil.copy(os.path.join(a.prev, f), os.path.join(a.out, f))


if __name__ == "__main__":
    main()
