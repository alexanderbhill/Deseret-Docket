"""Search terms with Westlaw's connectors, for the word lists in email updates.

The same rules as site/search.js, which explains them; tests/search-cases.json checks both, so change them together.
"""
import re

SEC, PARA = "\u0003", "\u0004"
W = "A-Za-z0-9"
LEVEL = {"not": 0, "and": 1, "p": 2, "s": 3, "n": 4, "or": 5}
TOKEN = re.compile(r'"([^"]*)"|[^\s()"]+(?:\([^\s()]*\)[^\s()"]*)*|[()]')


class SearchError(ValueError):
    pass


def straight(x):
    x = re.sub(r"\s+", " ", re.sub("[“”„]", '"', x or "")).strip()
    return re.sub(r"\s+", " ", x.replace('"', " ")).strip() if x.count('"') % 2 else x


def connector(w):
    if w in ("&", "AND"):
        return {"op": "and"}
    if w in ("%", "NOT"):
        return {"op": "not"}
    if w == "OR":
        return {"op": "or"}
    m = re.fullmatch(r"([+/])([0-9]{1,4}|[spSP])", w)
    if not m:
        return None
    num = m[2].isdigit()
    return {"op": "n" if num else m[2].lower(), "n": int(m[2]) if num else 0, "first": m[1] == "+"}


def leaf_re(phrase):
    words = [w for w in re.split(r"[-\s,;]+", phrase) if w]
    out = []
    for i, w in enumerate(words):
        exact = bool(re.match(r"#[A-Za-z]", w))
        root = bool(re.search(r"[^!*][!*]+$", w) and re.search(f"[{W}]", w))
        t = w[1:] if exact else w
        t = re.sub(r"[!*]+$", "", t) if root else t

        def e(s):
            return re.sub("['’]", "['’]", f"[{W}]".join(re.escape(p) for p in s.split("*")))
        if root:
            out.append(f"{e(t)}[{W}'’-]*")
        elif exact or i < len(words) - 1:
            out.append(e(t))
        elif re.search(r"[^aeiou]y$", t, re.I):
            out.append(f"{e(t[:-1])}(?:y|ies)")
        else:
            out.append(f"{e(t)}(?:e?s)?")
    sep = r"[-\s,;]+" if re.search("[,;]", phrase) else r"[-\s]+"
    return re.compile(f"(?<![{W}]){sep.join(out)}(?![{W}])", re.I)


def leaf(raw):
    if not re.search(f"[{W}]", raw):
        raise SearchError(f"“{raw}” isn’t a word to look for")
    return {"t": "w", "re": leaf_re(raw)}


def parse(term):
    q = straight(term)
    toks, run = [], []

    def flush():
        if run:
            toks.append(leaf(" ".join(run)))
            run.clear()
    plain = not any(m[1] is not None or connector(m[0]) for m in TOKEN.finditer(q)) and not re.search(r"[A-Za-z0-9][!*]|(?:^|[\s(])#[A-Za-z]", q)
    if plain:
        return leaf(q)
    for m in TOKEN.finditer(q):
        w = m[0]
        if m[1] is not None:
            flush()
            if m[1].strip():
                toks.append(leaf(m[1].strip()))
            continue
        if w in "()":
            flush()
            toks.append({"t": w})
            continue
        c = connector(w)
        if c:
            if c["op"] == "not" and not run and toks and toks[-1].get("op") == "and":
                toks.pop()
            if w == "NOT" and run and run[-1] == "BUT":
                run.pop()
            if c["op"] == "n" and not 1 <= c["n"] <= 255:
                raise SearchError("The number after / or + can be 1 to 255")
            flush()
            toks.append({**c, "t": "op"})
            continue
        for p in filter(None, re.split("([,;])", w)):
            if p in ",;":
                flush()
                toks.append({"t": "op", "op": "or"})
            else:
                run.append(p)
    flush()
    i = 0

    def unit():
        nonlocal i
        if i >= len(toks) or toks[i]["t"] in ("op", ")"):
            raise SearchError("A connector needs a word on each side")
        k = toks[i]
        i += 1
        if k["t"] != "(":
            return k
        e = expr(0)
        if i >= len(toks):
            raise SearchError("Close the parenthesis with )")
        i += 1
        return e

    def expr(level):
        nonlocal i
        a = unit()
        while i < len(toks) and toks[i]["t"] != ")":
            k = toks[i]
            if k["t"] != "op":
                raise SearchError("Put a connector between those words")
            if LEVEL[k["op"]] < level:
                return a
            i += 1
            a = {"t": k["op"], "n": k.get("n"), "first": k.get("first"), "a": a, "b": expr(LEVEL[k["op"]] + 1)}
        return a
    ast = expr(0)
    if i < len(toks):
        raise SearchError("There’s an extra )")
    return ast


WORD = re.compile(rf"{SEC}|\((?:[0-9]+[a-z]?|[a-z]|[ivxl]+)\)|[{W}]+(?:[.,'’-][{W}]+)*", re.I)
STOP = re.compile(rf"""[.?!]["”’')\]]*(?=\s+["“(]?[A-Z0-9(])|[{SEC}{PARA}]""")
BREAK = re.compile(f"[{SEC}{PARA}]")
ABBR = re.compile(r"(?:^|[^A-Za-z])(?:[A-Z]|Secs?|Nos?|Ch|Art|Inc|Co|Corp|Dr|Mrs?|Ms|St|vs?|Ann)$")


def reach(text, i, k):
    if k["t"] == "n":
        own = re.match(r"['’][A-Za-z]+", text[i:i + 12])
        last, n = -1, 0
        for m in WORD.finditer(text, i + (own.end() if own else 0)):
            if m[0] == SEC:
                break
            if m[0][0] == "(":
                continue
            n, last = n + 1, m.end() - 1
            if n >= k["n"]:
                break
        return last
    for m in (STOP if k["t"] == "s" else BREAK).finditer(text, i):
        if m[0][0] != "." or not ABBR.search(text[max(0, m.start() - 8):m.start()]):
            return m.start()
    return len(text)


def near(k, a, b, text):
    out = set()

    def go(xs, ys):
        for x in xs:
            far = None
            for y in ys:
                if y[0] < x[1]:
                    continue
                if far is None:
                    far = reach(text, x[1], k)
                if y[0] > far:
                    break
                out.add((x[0], y[1]))
    go(a, b)
    if not k["first"]:
        go(b, a)
    return sorted(out)


def find(n, text):
    """Every place it turns up in the text, as (start, end); empty when it doesn't."""
    if n["t"] == "w":
        return [m.span() for m in n["re"].finditer(text)]
    a, b = find(n["a"], text), find(n["b"], text)
    if n["t"] == "not":
        return [] if b else a
    if n["t"] == "or":
        return sorted(a + b)
    if not a or not b:
        return []
    return sorted(a + b) if n["t"] == "and" else near(n, a, b, text)


def matches(term, *parts):
    """Is the term in the text? Each part (a title, a summary) is separate: nothing is near anything in another one."""
    try:
        return bool(find(parse(term), f" {SEC} ".join(p or "" for p in parts)))
    except SearchError:
        return False
