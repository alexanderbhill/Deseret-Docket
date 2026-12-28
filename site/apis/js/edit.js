/* Editing text in Apis: one small editor (bold, lists, headings, links) used for the guide, the handbook and the decision
   emails. Everything saved from it is cleaned on the way in and again on the way out, so pasted code can't run. */
'use strict';
const EDIT_TAGS = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'A', 'UL', 'OL', 'LI', 'H3', 'H4', 'SPAN', 'CODE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
const EDIT_CLASSES = new Set(['tip', 'never', 'rule', 'small', 'muted', 'tablewrap', 't']);
const okHref = (h) => /^(https?:\/\/|mailto:|tel:|#|\{permission link\}$)/i.test(h);
function cleanHTML(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.data)); continue; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|MATH|TITLE|NOSCRIPT)$/i.test(n.tagName)) continue;
      if (!EDIT_TAGS.has(n.tagName)) { walk(n, to); continue; }
      const e = document.createElement(n.tagName);
      if (n.tagName === 'A') {
        const h = (n.getAttribute('href') || '').trim().replace(/^%7Bpermission%20link%7D$/i, '{permission link}');
        if (!okHref(h)) { walk(n, to); continue; }
        e.setAttribute('href', h); if (/^http/i.test(h)) { e.target = '_blank'; e.rel = 'noopener'; }
      }
      const cls = [...n.classList].filter((c) => EDIT_CLASSES.has(c)); if (cls.length) e.className = cls.join(' ');
      walk(n, e); to.appendChild(e);
    }
  };
  const out = document.createElement('div'); walk(doc.body, out);
  return out.innerHTML;
}
/* The same words as plain text, with each link written out after its words. */
function plainText(html) {
  const d = new DOMParser().parseFromString(`<body>${cleanHTML(html)}</body>`, 'text/html').body;
  const walk = (n) => [...n.childNodes].map((c) => {
    if (c.nodeType === 3) return c.data.replace(/\s+/g, ' ');
    const t = walk(c);
    if (c.tagName === 'BR') return '\n';
    if (c.tagName === 'A') { const h = c.getAttribute('href').replace(/^mailto:/, ''); return t.trim() === h ? h : `${t} (${h})`; }
    if (c.tagName === 'LI') return `• ${t.trim()}\n`;
    if (/^(P|H3|H4|UL|OL|TABLE)$/.test(c.tagName)) return `${t.trim()}\n\n`;
    if (/^(DIV|TR)$/.test(c.tagName)) return `${t.trim()}\n`;
    return t;
  }).join('');
  return walk(d).replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* richEditor(host, html, { headings, tokens }) → { html() }. tokens: words in braces that fill in, offered as buttons. */
function richEditor(host, html, { headings = false, tokens = [], label = 'Text', height = 260 } = {}) {
  const B = [['bold', '<b>B</b>', 'Bold'], ['italic', '<i>I</i>', 'Italic'], ...(headings ? [['h', 'Heading', 'Heading']] : []), ['insertUnorderedList', '• List', 'Bulleted list'], ['insertOrderedList', '1. List', 'Numbered list'], ['link', `${ui('link')}Link`, 'Add a link to the selected words'], ['unlink', 'Remove link', 'Remove link']];
  host.innerHTML = `<div class="rte"><div class="rtebar" role="toolbar" aria-label="Formatting">${B.map(([c, l, t]) => `<button type="button" class="btn sm" data-c="${c}" title="${t}" aria-label="${t}">${l}</button>`).join('')}</div>
    <div class="rtelink" hidden><input type="text" class="rl-t" placeholder="Words to show" aria-label="Words to show"><input type="text" class="rl-u" placeholder="https://… or an email address" aria-label="Web address"><button type="button" class="btn sm primary" data-ok>Add link</button><button type="button" class="btn sm" data-no>Cancel</button></div>
    <div class="rtebody" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(label)}" style="min-height:${height}px"></div>
    ${tokens.length ? `<div class="rtetok"><span class="small muted">Fills in for each student:</span>${tokens.map((t) => `<button type="button" class="btn sm" data-tok="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}</div>`;
  const body = $('.rtebody', host), row = $('.rtelink', host); body.innerHTML = cleanHTML(html);
  let range = null, link = null;
  const keep = () => { const s = getSelection(); if (s.rangeCount && body.contains(s.getRangeAt(0).commonAncestorContainer)) range = s.getRangeAt(0).cloneRange(); };
  const back = () => { body.focus(); const s = getSelection(); if (!range) { range = document.createRange(); range.selectNodeContents(body); range.collapse(false); } s.removeAllRanges(); s.addRange(range); };
  const put = (h) => { back(); document.execCommand('insertHTML', false, h); keep(); };
  for (const ev of ['keyup', 'mouseup', 'input']) body.addEventListener(ev, keep);
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* older browsers */ }
  body.addEventListener('paste', (e) => { e.preventDefault(); const h = e.clipboardData.getData('text/html'), t = e.clipboardData.getData('text/plain'); document.execCommand('insertHTML', false, h ? cleanHTML(h) : esc(t).replace(/\n/g, '<br>')); });
  body.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  $$('[data-c]', host).forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => {
    const c = b.dataset.c; keep(); back();
    if (c === 'h') document.execCommand('formatBlock', false, /^h4$/i.test(document.queryCommandValue('formatBlock')) ? 'p' : 'h4');
    else if (c === 'link') {
      const at = range.commonAncestorContainer; link = (at.nodeType === 1 ? at : at.parentElement).closest('a'); if (link && !body.contains(link)) link = null;
      $('.rl-t', row).value = link ? link.textContent : range.toString(); $('.rl-u', row).value = link ? link.getAttribute('href') : ''; row.hidden = false; $($('.rl-t', row).value ? '.rl-u' : '.rl-t', row).focus();
    } else document.execCommand(c, false, null);
    keep();
  }; });
  const add = () => {
    let u = $('.rl-u', row).value.trim(); if (!u) return $('.rl-u', row).focus();
    if (/^[^\s@/:]+@[^\s@]+\.[^\s@]+$/.test(u)) u = 'mailto:' + u; else if (!okHref(u)) u = 'https://' + u;
    if (!okHref(u) || /\s/.test(u.replace('{permission link}', ''))) return toast('That web address doesn’t look right');
    const h = `<a href="${esc(u)}">${esc($('.rl-t', row).value.trim() || u.replace(/^mailto:/, ''))}</a>`;
    row.hidden = true; if (link) { link.outerHTML = h; link = null; range = null; } else put(h);
  };
  $('[data-ok]', row).onclick = add; $('[data-no]', row).onclick = () => { row.hidden = true; back(); };
  $$('input', row).forEach((i) => i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  $$('[data-tok]', host).forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => put(esc(b.dataset.tok)); });
  return { html: () => cleanHTML(body.innerHTML), set: (h) => { body.innerHTML = cleanHTML(h); range = null; } };
}

/* ---------- guide text anyone can edit ----------
   Retinue's guide and the handbook start from the wording in the code. An edit is saved in DB().guide under the section's
   key and shown instead; "Back to the original" removes it. */
const guideText = (key, title, html) => { const g = DB().guide[key]; return g ? [g.t || title, cleanHTML(g.h)] : [title, html]; };
function editGuide(key, title, html) {
  const [t, h] = guideText(key, title, html), edited = !!DB().guide[key];
  const md = modal({ title: `Edit: ${t}`, wide: true, body: '<div class="field"><label for="eg-t">Heading</label><input id="eg-t"></div><span class="flabel">Text</span><div id="eg-b"></div>',
    foot: `<button class="btn primary" data-save>Save</button>${edited ? '<button class="btn" data-orig>Back to the original</button>' : ''}<button class="btn" data-x>Cancel</button>` });
  $('#eg-t', md.el).value = t;
  const ed = richEditor($('#eg-b', md.el), h, { headings: true, label: t, height: 340 });
  $('[data-save]', md.el).onclick = () => { DB().guide[key] = { t: $('#eg-t', md.el).value.trim() || title, h: ed.html() }; Store.save(); md.close(); render(); toast('Saved'); };
  const o = $('[data-orig]', md.el); if (o) o.onclick = async () => { if (!(await confirmBox('Put the original wording back? Your edits to this section will be lost.', 'Put it back'))) return; delete DB().guide[key]; Store.save(); md.close(); render(); };
}
