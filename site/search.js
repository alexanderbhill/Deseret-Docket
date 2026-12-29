/* Search terms with Westlaw's connectors, shared by the Bills page's Find box, the Hive's keyword rules (assess.js, in the
   browser and on the server) and the word list for email updates (docket_search.py is the same thing in Python; both are
   checked against tests/search-cases.json, so change them together).

     a b            the phrase "a b" (quotation marks are optional, and make a connector inside them an ordinary word)
     a, b           either one (separate searches); inside parentheses, the same as OR
     a OR b         either one
     a /5 b         within 5 words of each other, in either order (1 to 255)
     a +5 b         a comes first, within 5 words
     a /s b  +s     in the same sentence (+s: in that order)
     a /p b  +p     in the same paragraph: a numbered subsection such as (1), with everything under it
     a & b          both, anywhere (AND)
     a % b          a but not b (BUT NOT)
     enforc!        any ending (enforc* does the same)      withdr*w   one letter      #damage   no plurals
   Worked out in Westlaw's order: phrases, OR, +n /n, +s /s, +p /p, &, %. Parentheses change it. Two differences from Westlaw:
   a space means a phrase, not OR, and AND, OR and NOT only count as connectors in capitals ("fish and game" is a phrase).
   A classic script (sets globalThis.DocketSearch), also imported by assess.js's importers for the same side effect. */
(function () {
  'use strict';
  // Marks a doc() text carries: SEC, a different part of the bill (nothing is "near" anything across it); PARA, a new paragraph.
  const SEC = '\u0003', PARA = '\u0004', W = 'A-Za-z0-9', LEVEL = { not: 0, and: 1, p: 2, s: 3, n: 4, or: 5 };
  const straight = (x) => { x = String(x || '').replace(/[“”„]/g, '"').replace(/\s+/g, ' ').trim(); return (x.match(/"/g) || []).length % 2 ? x.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() : x; };

  // ---------- reading a search
  const TOKEN = /"([^"]*)"|[^\s()"]+(?:\([^\s()]*\)[^\s()"]*)*|[()]/g;
  function connector(w) {
    if (w === '&' || w === 'AND') return { op: 'and' };
    if (w === '%' || w === 'NOT') return { op: 'not' };
    if (w === 'OR') return { op: 'or' };
    const m = /^([+/])(\d{1,4}|[sp])$/i.exec(w);
    return m ? { op: /\d/.test(m[2]) ? 'n' : m[2].toLowerCase(), n: +m[2] || 0, first: m[1] === '+' } : null;
  }
  const expands = (w) => /[A-Za-z0-9][!*]/.test(w) || /^#[A-Za-z]/.test(w);
  // Does it use anything beyond plain words? (A plain search keeps working the way it always has.)
  function hasOps(q) { return [...straight(q).matchAll(TOKEN)].some((m) => (m[1] === undefined ? !!connector(m[0]) || expands(m[0]) : expands(m[1]) || m[1].split(' ').some(expands))); }
  // The separate searches in a box: split at commas, but not inside quotation marks or parentheses.
  function split(q) {
    const lines = String(q || '').split(/\n+/);
    if (lines.length > 1) return lines.flatMap(split);
    const x = straight(q), out = []; let cur = '', depth = 0, quoted = false;
    for (const c of x) { if (c === '"') quoted = !quoted; else if (!quoted && c === '(') depth++; else if (!quoted && c === ')') depth--; if (depth < 0) break; }
    const nest = depth === 0; depth = 0; quoted = false;
    for (const c of x) {
      if (c === '"') quoted = !quoted; else if (!quoted && c === '(') depth++; else if (!quoted && c === ')') depth--;
      if (/[,;]/.test(c) && !quoted && !(nest && depth > 0)) { out.push(cur); cur = ''; } else cur += c;
    }
    return [...out, cur].map((t) => t.trim()).filter(Boolean).map((t) => { const bare = t.replace(/"/g, '').replace(/\s+/g, ' ').trim(); return hasOps(t) || hasOps(bare) || /[,;]/.test(bare) ? t : bare; }).filter(Boolean);
  }
  // Whole words in any case. The last word's plural counts unless it starts with #; ! or * at the end is any ending.
  function leafRe(phrase) {
    const words = phrase.split(/[-\s,;]+/).filter(Boolean);
    const body = words.map((w, i) => {
      const exact = /^#[A-Za-z]/.test(w), root = /[^!*][!*]+$/.test(w) && /[A-Za-z0-9]/.test(w);
      const t = w.replace(exact ? /^#/ : /^$/, '').replace(root ? /[!*]+$/ : /^$/, '');
      const e = (s) => s.replace(/[.+?^${}()|[\]\\/]/g, '\\$&').replace(/\*/g, `[${W}]`).replace(/['’]/g, "['’]");
      if (root) return `${e(t)}[${W}'’-]*`;
      if (exact || i < words.length - 1) return e(t);
      return /[^aeiou]y$/i.test(t) ? `${e(t.slice(0, -1))}(?:y|ies)` : `${e(t)}(?:e?s)?`;
    }).join(/[,;]/.test(phrase) ? '[-\\s,;]+' : '[-\\s]+');
    return new RegExp(`(?<![${W}])${body}(?![${W}])`, 'gi');
  }
  const leaf = (raw) => { if (!/[A-Za-z0-9]/.test(raw)) throw new Error(`“${raw}” isn’t a word to look for`); return { t: 'w', raw, re: leafRe(raw) }; };
  function parse(q) {
    const toks = [];
    let run = [];
    const flush = () => { if (run.length) { toks.push(leaf(run.join(' '))); run = []; } };
    for (const m of q.matchAll(TOKEN)) {
      const w = m[0];
      if (m[1] !== undefined) { flush(); if (m[1].trim()) toks.push(leaf(m[1].trim())); continue; }
      if (w === '(' || w === ')') { flush(); toks.push({ t: w }); continue; }
      const c = connector(w);
      if (c) {
        if (c.op === 'not' && !run.length && toks.length && toks[toks.length - 1].op === 'and') toks.pop(); // AND NOT
        if (w === 'NOT' && run[run.length - 1] === 'BUT') run.pop(); // BUT NOT
        if (c.op === 'n' && (c.n < 1 || c.n > 255)) throw new Error('The number after / or + can be 1 to 255');
        flush(); toks.push({ ...c, t: 'op', raw: w }); continue;
      }
      // Inside parentheses a comma means OR.
      const parts = w.split(/([,;])/).filter(Boolean);
      for (const p of parts) { if (/^[,;]$/.test(p)) { flush(); toks.push({ t: 'op', op: 'or', raw: ',' }); } else run.push(p); }
    }
    flush();
    let i = 0;
    const unit = () => {
      const k = toks[i];
      if (!k) throw new Error(`Add a word after ${toks.length ? toks[toks.length - 1].raw || 'the parenthesis' : 'that'}`);
      if (k.t === 'op') throw new Error(`Add a word before ${k.raw}`);
      if (k.t === ')') throw new Error('There’s an extra )');
      i++;
      if (k.t !== '(') return k;
      const e = expr(0); if (!toks[i]) throw new Error('Close the parenthesis with )'); i++; return e;
    };
    function expr(level) {
      let a = unit();
      for (;;) {
        const k = toks[i];
        if (!k || k.t === ')') return a;
        if (k.t !== 'op') throw new Error('Put a connector, such as & or /10, between those words');
        if (LEVEL[k.op] < level) return a;
        i++; a = { t: k.op, n: k.n, first: k.first, a, b: expr(LEVEL[k.op] + 1) };
      }
    }
    const ast = expr(0);
    if (i < toks.length) throw new Error('There’s an extra )');
    return ast;
  }
  const cache = new Map();
  // { raw, ops, err, ast, not: it leaves something out, leaves: what to highlight, re: all of those as one pattern }
  function compile(term) {
    const raw = straight(term);
    let c = cache.get(raw);
    if (c) return c;
    c = { raw, ops: hasOps(raw), err: '', ast: null, not: false, leaves: [], re: null };
    try { c.ast = c.ops || /"/.test(raw) ? parse(raw) : leaf(raw); } catch (e) { c.err = e.message; }
    const walk = (n, keep) => { if (n.t === 'w') { if (keep) c.leaves.push(n); return; } walk(n.a, keep); if (n.t === 'not') c.not = true; walk(n.b, keep && n.t !== 'not'); };
    if (c.ast) { walk(c.ast, true); c.re = new RegExp(c.leaves.map((l) => `(?:${l.re.source})`).join('|'), 'i'); }
    if (cache.size > 3000) cache.clear();
    cache.set(raw, c); return c;
  }

  // ---------- looking for it
  const WORD = new RegExp(`${SEC}|\\((?:\\d+[a-z]?|[a-z]|[ivxl]+)\\)|[${W}]+(?:[.,'’-][${W}]+)*`, 'gi');
  const STOP = new RegExp(`[.?!]["”’')\\]]*(?=\\s+["“(]?[A-Z0-9(])|[${SEC}${PARA}]`, 'g'), BREAK = new RegExp(`[${SEC}${PARA}]`, 'g');
  const ABBR = /(?:^|[^A-Za-z])(?:[A-Z]|Secs?|Nos?|Ch|Art|Inc|Co|Corp|Dr|Mrs?|Ms|St|vs?|Ann)$/;
  // The last place another term can start and still be within reach of one that ends at i.
  function reach(text, i, k) {
    if (k.t === 'n') {
      const own = /^['’][A-Za-z]+/.exec(text.slice(i, i + 12)); // the 's of "general's" isn't a word of its own
      WORD.lastIndex = i + (own ? own[0].length : 0);
      let m, last = -1, n = 0;
      while (n < k.n && (m = WORD.exec(text))) { if (m[0] === SEC) break; if (m[0][0] === '(') continue; n++; last = m.index + m[0].length - 1; }
      return last;
    }
    const re = k.t === 's' ? STOP : BREAK; re.lastIndex = i;
    let m; while ((m = re.exec(text))) if (m[0][0] !== '.' || !ABBR.test(text.slice(Math.max(0, m.index - 8), m.index))) return m.index;
    return text.length;
  }
  function near(k, A, B, text) {
    const out = new Map();
    const go = (X, Y) => { let from = 0;
      for (const x of X) {
        while (from < Y.length && Y[from][0] < x[0]) from++;
        let far = null;
        for (let j = from; j < Y.length && out.size < 5000; j++) { const y = Y[j]; if (y[0] < x[1]) continue; if (far === null) far = reach(text, x[1], k); if (y[0] > far) break; out.set(x[0] + '-' + y[1], [x[0], y[1]]); }
      } };
    go(A, B); if (!k.first) go(B, A);
    return order([...out.values()]);
  }
  const order = (l) => l.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  // Every place it turns up in the text, as [start, end], or null. known(raw) can answer for a word that isn't looked up in
  // the text (a bill number or a section of Code): true or false, or undefined to look in the text as usual.
  function find(c, text, known) {
    if (!c.ast) return null;
    const ev = (n) => {
      if (n.t === 'w') { const k = known && known(n.raw); if (k !== undefined && k !== null) return k ? [] : null; const l = []; n.re.lastIndex = 0; let m; while ((m = n.re.exec(text))) l.push([m.index, m.index + m[0].length]); return l.length ? l : null; }
      const a = ev(n.a);
      if (n.t === 'not') return a && !ev(n.b) ? a : null;
      if (n.t === 'or') { const b = ev(n.b); return a && b ? order([...a, ...b]) : a || b; }
      const b = a && ev(n.b); if (!b) return null;
      if (n.t === 'and') return order([...a, ...b]);
      const l = near(n, a, b, text); return l.length ? l : null;
    };
    return ev(c.ast);
  }
  // One text out of a bill's parts ([label, text], …), marked where the section and the numbered subsection change.
  // at: where each part starts in it.
  function doc(parts) {
    let text = '', sec = null, sub = null; const at = [];
    for (const [label, t] of parts) {
      const [s, rest] = String(label || '').split(' > '), n = (/\((\d+[a-z]?)\)/i.exec(rest || '') || /^\s*\((\d+[a-z]?)\)/i.exec(t) || [])[1];
      if (sec !== null) text += s !== sec ? ` ${SEC} ` : n !== undefined && n !== sub ? ` ${PARA} ` : ' ';
      if (s !== sec) sub = null; if (n !== undefined) sub = n; sec = s;
      at.push(text.length); text += t;
    }
    return { text, at };
  }
  globalThis.DocketSearch = { split, hasOps, compile, find, doc, SEC, PARA };
})();
