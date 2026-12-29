/* Hive: the automatic assessment of a bill, shared by the browser (site/hive.js shows it on each Inbox card) and the
   server (functions/api routes a bill and stores the assessment on the card, so nothing long has to be sent from the
   browser). Plain functions only: every input comes in as an argument.

     HiveAssess.assess(b, { hp, ai, rows, words, text, divOk, routeOk })
       b        the bill: { session, num, title, description, version, docs, secs, sug, fn, agd }
       hp       the bill's "Highlighted provisions" text ('' when not known)
       ai       the data update's AI entry for the bill, if any
       rows     the Routing Table's Code rows: [{ c, d, divs }]
       words    its keyword rules: [{ k: 'drone, attorney general /10 enforc!', c: '72-10', divs, full }]; c is optional
       text     the bill's full text, for rows with full: true (left out when it isn't at hand)
       divOk    (id) => true for a division the site knows
       routeOk  (id) => true for a division the Hive can send to

   Loaded as a classic script in the browser (sets globalThis.HiveAssess) and imported by the server for the same
   side effect. */
(function () {
  'use strict';
  const IMPACT_KINDS = [['state', 'State fiscal impact'], ['reg', 'Regulatory burden on business'], ['duties', 'New duties or caseload']];
  // Words that point to money for the office: appropriations, funds, new positions.
  const NEED_RE = /\b(appropriat\w*|grant program|restricted account|special revenue fund|expendable (?:special revenue )?fund|general fund|income tax fund|ongoing (?:funding|appropriation)|one-time (?:funding|appropriation)|fee (?:increase|schedule)|new (?:position|fte)s?|full-time equivalent)\b/gi;
  // Words that point to work for the office: enforcing, prosecuting, defending, reporting, making rules.
  const DUTY_RE = /\b(enforce\w*|prosecut\w*|investigat\w*|civil action|bring an action|civil penalt\w*|criminal penalt\w*|defend\w*|represent\w*|report to|annual report|make rules|rulemaking|audit\w*|review and approve|subpoena)\b/i;
  const BURDEN_UP = /\b(licens(?:e|ing|ure)|permit|registration|register|certif(?:y|ication)|fee|penalt(?:y|ies)|civil fine|shall (?:submit|maintain|disclose|notify|file|report)|requires? (?:a|an|each|the) \w+ to|inspection|disclos\w+)\b/i;
  const BURDEN_DOWN = /\b(repeal(?:s|ed)?|exempt(?:s|ion)?|no longer (?:required|requires)|eliminat(?:es|ing) (?:the )?requirement|removes? (?:the )?requirement|reduc(?:es|ing) (?:the )?fee)\b/i;
  const PDF_RE = /^https:\/\/le\.utah\.gov\/Session\/\d{4}\/bills\/[a-z]+\/[A-Z0-9]+\.(xml|pdf)$/i;

  const money = (v) => { if (v == null || isNaN(v)) return '—'; const a = Math.abs(v); return (v < 0 ? '−' : '') + '$' + Math.round(a).toLocaleString('en-US'); };
  const fnCost = (b) => { const f = b.fn; if (!f || !f.net) return null; return { on: -f.net[0], one: -f.net[1] }; };
  const cut = (x, n) => { x = String(x || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n).replace(/\s+\S*$/, '') + '…' : x; };
  const agDuties = (b) => (b.agd || []).filter((d) => !/^Uncodified/i.test(d[0] || ''));
  const secLabel = (w) => String(w || '').replace(/\s*>\s*Subsection\s*/, ' ').replace(/^Section\s+/, 'Section ');
  // The bill's provisions as short clauses ("requires a seller to register …"), from the highlighted provisions or the summary.
  function provisions(b, hp) {
    const t = hp || b.description || '';
    return t.replace(/^\s*This (?:bill|resolution):?\s*/i, '').split(/;\s*(?:and\s+)?|\.\s+(?=[A-Z▸•])/).map((x) => x.replace(/^[\s▸•-]+/, '').trim().replace(/\.$/, '')).filter((x) => x.length > 10);
  }
  const textOf = (b, hp) => [b.title, b.description, hp].join(' ');

  // ---------- the Routing Table
  const secUnder = (s, c) => { s = String(s).toLowerCase(); c = String(c).toLowerCase(); return s === c || s.startsWith(c + '-'); };
  // The most specific row over a section. For routing (routed=true) only rows with a division count.
  function codeRowFor(rows, sec, routed) { let best = null; for (const r of rows || []) if (secUnder(sec, r.c) && (!routed || (r.divs || []).length) && (!best || r.c.length > best.c.length)) best = r; return best; }
  function codeRoute(b, rows, routeOk) {
    if (!(rows || []).length || !(b.secs || []).length) return { divs: [], codes: [] };
    const hit = new Map();
    for (const s of b.secs) { const r = codeRowFor(rows, s, true); if (r) hit.set(r.c, { ...r, n: (hit.get(r.c) || { n: 0 }).n + 1 }); }
    const codes = [...hit.values()].sort((x, y) => y.n - x.n);
    const divs = [...new Set(codes.flatMap((r) => r.divs))].filter((d) => !routeOk || routeOk(d));
    return { divs, codes };
  }
  // ---------- keyword rules
  // A row's searches are separated by commas; any one of them is enough. Whole words only, in any case; a plural counts
  // ("drone" finds "drones"), ! or * stands for any ending ("prosecut*"), and Westlaw's connectors work (search.js).
  const DS = () => globalThis.DocketSearch;
  const wordTerms = (k) => DS().split(k).filter((x) => x.replace(/[^a-z0-9]/gi, '').length > 1);
  // What's wrong with a row's searches, in words for the person typing it ('' when nothing is).
  const wordError = (k) => wordTerms(k).map((t) => DS().compile(t).err).find(Boolean) || '';
  // A rule tied to a section of the Code only counts for bills that change something in it.
  const ruleCode = (b, r) => !r.c || (b.secs || []).some((s) => secUnder(s, r.c));
  // The rows whose words are in the bill: [{ k, divs, hit: the search that matched, where: 'summary' | 'text' }]
  // text is the bill's whole text, '' when it has none, or undefined when it isn't at hand (the server). A full-text
  // search that leaves something out (%) can only be answered with the whole text, so without it those don't match here.
  function wordHits(b, rows, hp, text) {
    const S = DS(), out = [], sum = [b.title, b.description, hp].filter(Boolean).join(` ${S.SEC} `), all = text ? `${sum} ${S.SEC} ${text}` : sum;
    for (const r of rows || []) {
      if (!(r.divs || []).length || !ruleCode(b, r)) continue;
      const terms = wordTerms(r.k).map(S.compile), whole = (t) => r.full && t.not;
      const s = terms.find((t) => !whole(t) && S.find(t, sum)), f = !s && r.full && text !== undefined ? terms.find((t) => (text || t.not) && S.find(t, all)) : null;
      if (s || f) out.push({ ...r, hit: (s || f).raw, where: s ? 'summary' : 'text' });
    }
    return out;
  }
  // "Utah Code 63G-2-201, 63G-2-202 (Title 63G, Chapter 2: Government Records Access and Management Act)"
  function codeChapters(secs, rows) {
    if (!secs.length) return '';
    const named = [...new Map(secs.map((s) => { const r = codeRowFor(rows, s); return r ? [r.c, `${/-/.test(r.c) ? '' : 'Title '}${r.c} ${r.d}`] : null; }).filter(Boolean)).values()].slice(0, 3);
    return `Utah Code ${secs.slice(0, 6).join(', ')}${secs.length > 6 ? ` and ${secs.length - 6} more` : ''}${named.length ? ` (${named.join('; ')})` : ''}`;
  }

  // ---------- one assessment per kind of impact, each with the specific reason
  function impactKinds(b, hp) {
    const prov = provisions(b, hp), text = textOf(b, hp);
    const out = [];
    const fn = b.fn, c = fnCost(b), agFn = fn && (fn.ag || []).some((a) => /attorney general/i.test(a));
    const hits = [...new Set((text.match(NEED_RE) || []).map((x) => x.toLowerCase().replace(/\s+/g, ' ')))];
    const ad = agDuties(b);
    if (agFn) out.push({ k: 'state', level: 'likely', conf: 90, why: `The Legislature’s fiscal note lists the Attorney General among the agencies affected${c && (c.on || c.one) ? ` (${money(Math.abs(c.on))} ongoing, ${money(Math.abs(c.one))} one-time across state funds)` : ''}` });
    else if (fn && c && (c.on > 0 || c.one > 0)) out.push({ k: 'state', level: ad.length ? 'likely' : 'unsure', conf: 70, why: `The fiscal note shows ${money(Math.max(0, c.on))} ongoing and ${money(Math.max(0, c.one))} one-time to state funds${(fn.ag || []).length ? `, for ${fn.ag.slice(0, 2).join(' and ')}` : ''}${ad.length ? ', and the bill gives the office work to do' : '; check whether any of it falls on the office'}` });
    else if (fn && fn.none && !ad.length) out.push({ k: 'state', level: 'unlikely', conf: 70, why: 'The Legislature’s fiscal note found no material cost to the state, and the bill doesn’t name the Attorney General' });
    else if (hits.length >= 2) out.push({ k: 'state', level: 'likely', conf: Math.min(75, 50 + hits.length * 8), why: `The bill mentions ${hits.slice(0, 3).map((h) => `“${h}”`).join(', ')}` });
    else if (hits.length === 1 || ad.length) out.push({ k: 'state', level: 'unsure', conf: 45, why: hits.length ? `The bill mentions “${hits[0]}”` : 'The bill gives the office new work; staff time may cost money even without an appropriation' });
    else out.push({ k: 'state', level: 'unlikely', conf: 40, why: 'Nothing in the title, provisions or fiscal note points to a cost for the office' });
    const up = prov.filter((p) => BURDEN_UP.test(p)), down = prov.filter((p) => BURDEN_DOWN.test(p));
    const ind = fn && fn.ind && !/will not|not result/i.test(fn.ind);
    if (up.length || down.length) out.push({ k: 'reg', level: up.length + down.length >= 2 || ind ? 'likely' : 'unsure', conf: up.length + down.length >= 2 ? 70 : 50, why: `“${cut((up.length >= down.length ? up : down)[0], 140)}”${up.length + down.length > 1 ? ` (and ${up.length + down.length - 1} more requirement${up.length + down.length > 2 ? 's' : ''})` : ''}` });
    else if (ind) out.push({ k: 'reg', level: 'likely', conf: 65, why: cut(fn.ind, 160) });
    else out.push({ k: 'reg', level: 'unlikely', conf: 55, why: 'No new or removed licenses, permits, fees, penalties or reporting requirements in its provisions' });
    const dp = prov.filter((p) => DUTY_RE.test(p));
    if (ad.length) out.push({ k: 'duties', level: 'likely', conf: 85, why: `${secLabel(ad[0][0])}: “${cut(ad[0][1], 150)}”${ad.length > 1 ? ` (and ${ad.length - 1} more place${ad.length > 2 ? 's' : ''} naming the Attorney General)` : ''}` });
    else if (dp.length) out.push({ k: 'duties', level: 'unsure', conf: 50, why: `“${cut(dp[0], 150)}”: check whether the office would enforce, defend or advise on it` });
    else out.push({ k: 'duties', level: 'unlikely', conf: 45, why: 'The bill text doesn’t name the Attorney General or create enforcement, reporting or rulemaking work' });
    return out;
  }
  function overall(b, ai, hp, divOk) {
    const kinds = impactKinds(b, hp);
    const need = kinds.some((k) => k.level === 'likely') ? 'likely' : kinds.some((k) => k.level === 'unsure') ? 'unsure' : 'unlikely';
    const lead = kinds.filter((k) => k.level === need);
    const why = (lead.length ? lead : kinds).map((k) => `${(IMPACT_KINDS.find((x) => x[0] === k.k) || [, ''])[1]}: ${k.why}`).join(' · ');
    const conf = Math.round(kinds.reduce((s, k) => s + k.conf, 0) / kinds.length);
    const ok = (d) => !divOk || divOk(d);
    if (ai && (!ai.ver || ai.ver === b.version)) return { divs: (ai.divs || b.sug || []).filter(ok), need: ai.need || need, why: ai.why || why, sum: ai.sum || b.description || '', conf: ai.conf || conf, src: 'ai', kinds };
    return { divs: (b.sug || []).filter(ok).slice(0, 3), need, why, sum: b.description || '', conf, src: 'auto', kinds };
  }
  // Suggested answers for the division's form: the Code sections the bill amends, a burden estimate, and explanations
  // built from the bill's own provisions, what it asks of the Attorney General and its fiscal note.
  function finsSuggest(b, r, hp, rows) {
    const need = typeof r === 'string' ? r : (r && r.need) || 'unsure';
    const prov = provisions(b, hp), text = textOf(b, hp);
    const up = prov.filter((p) => BURDEN_UP.test(p)), down = prov.filter((p) => BURDEN_DOWN.test(p));
    const burden = up.length > down.length ? (up.length >= 4 ? 'med-inc' : 'low-inc') : down.length > up.length ? (down.length >= 3 ? 'med-dec' : 'low-dec') : 'none';
    const secs = (b.secs || []).slice(0, 40);
    const chap = codeChapters(secs, rows);
    const list = (l) => l.slice(0, 4).map((x) => `“${cut(x, 200)}”`).join('; ');
    const burdenWhy = burden === 'none' ? '' : `The bill ${up.length > down.length ? 'adds' : 'removes'} requirements for businesses or individuals: ${list(up.length > down.length ? up : down)}.${chap ? ` The changes are in ${chap}.` : ''}`;
    const parts = [];
    const ad = agDuties(b);
    if (ad.length) parts.push(`Where the bill names the Attorney General: ${ad.slice(0, 3).map((d) => `${secLabel(d[0])}: “${cut(d[1], 220)}”`).join('; ')}${ad.length > 3 ? `; and ${ad.length - 3} more places` : ''}.`);
    const dp = prov.filter((p) => DUTY_RE.test(p) && !ad.some((d) => String(d[1]).includes(p.slice(0, 30))));
    if (dp.length) parts.push(`Provisions that could create work for the office: ${list(dp)}.`);
    else if (!ad.length && prov.length) parts.push(`What the bill does: ${list(prov)}.`);
    const fn = b.fn, c = fnCost(b);
    if (fn && c && (c.on || c.one)) parts.push(`The Legislature’s fiscal note estimates ${money(Math.abs(c.on))} ongoing and ${money(Math.abs(c.one))} one-time across state funds${(fn.ag || []).length ? ` (agencies named: ${fn.ag.slice(0, 4).join(', ')})` : ''}${(fn.ag || []).some((a) => /attorney general/i.test(a)) ? '' : ', with nothing listed for the Attorney General'}.`);
    else if (fn && fn.none) parts.push('The Legislature’s fiscal note found no material impact on state expenditures, so any cost to the office would be new information for FiNS.');
    if (chap) parts.push(`It changes ${chap}.`);
    parts.push('Estimate the attorney and staff time, and any other costs, the office would need to carry this out.');
    return { secs, burden, burdenWhy, expWhy: parts.join(' '), revWhy: '', fte: /\b(new (?:position|fte)s?|full-time equivalent|additional (?:attorney|investigator|staff))\b/i.test(text), impact: need === 'likely' || ((r && r.kinds) || []).some((k) => k.k === 'state' && k.level === 'likely') ? 'yes' : '' };
  }
  // The whole assessment shown on a card and stored when the bill is routed.
  function assess(b, o) {
    o = o || {};
    const r = overall(b, o.ai, o.hp || '', o.divOk);
    const cr = codeRoute(b, o.rows, o.routeOk);
    // Code sections first, then keywords; a bill that matches both goes to the divisions from both. o.textWords names the
    // full-text rows the browser already matched (the server doesn't load a bill's whole text).
    const seen = new Set((o.textWords || []).map((k) => String(k).toLowerCase()));
    const wh = wordHits(b, o.words, o.hp || '', o.text);
    for (const w of o.words || []) if (w.full && (w.divs || []).length && seen.has(w.k.toLowerCase()) && ruleCode(b, w) && !wh.some((x) => x.k === w.k && (x.c || '') === (w.c || ''))) wh.push({ ...w, hit: wordTerms(w.k)[0], where: 'text' });
    const wd = [...new Set(wh.flatMap((w) => w.divs))].filter((d) => !o.routeOk || o.routeOk(d));
    if (cr.divs.length || wd.length) { r.divs = [...new Set([...cr.divs, ...wd])]; r.route = { src: cr.divs.length ? 'code' : 'words', codes: cr.codes.map((c) => c.c).slice(0, 6), words: wh.map((w) => ({ k: w.k, ...(w.c ? { c: w.c } : {}), hit: w.hit, where: w.where })).slice(0, 6) }; }
    else r.route = { src: r.src === 'ai' ? 'ai' : 'keywords', codes: [] };
    r.fins = finsSuggest(b, r, o.hp || '', o.rows);
    return r;
  }
  const EARLY_WHY = 'Arrived by FiNS email before the Legislature data update; the bill’s summary and suggested divisions show up after the next update';
  // A bill that came in by FiNS email before the data update has it.
  function early(b) { return { divs: [], need: 'unsure', why: EARLY_WHY, sum: '', conf: 0, src: 'auto', kinds: [], route: { src: 'keywords', codes: [] }, fins: finsSuggest(b, 'unsure', '', []) }; }
  // The bill version's own PDF on le.utah.gov, from the bill's documents; otherwise the introduced bill.
  function billPdf(b) {
    const v = (b.docs || []).find((d) => d[0] === b.version) || (b.docs || []).slice(-1)[0];
    const x = ((v && v[1]) || []).map((d) => d[2]).find((u) => PDF_RE.test(u || ''));
    return x ? x.replace(/\.xml$/i, '.pdf') : `https://le.utah.gov/Session/${String(b.session).slice(0, 4)}/bills/introduced/${b.num}.pdf`;
  }
  globalThis.HiveAssess = { assess, early, finsSuggest, codeRoute, wordHits, wordTerms, wordError, codeRowFor, codeChapters, impactKinds, billPdf, provisions, IMPACT_KINDS, EARLY_WHY };
})();
