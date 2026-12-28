/* The Student Advisory Council parent permission form, signed online.
   Used by permission.html (parents) and Teneral (to rebuild a signed PDF).
   The signed PDF is the official form (forms/parent-permission-2027.pdf) with the names, signatures, the photo
   choice and the aide-de-camp's email stamped onto it. Each year: change COHORT in core.js, replace that PDF, update pdf below,
   and check the positions. The PDF leaves out the "Please email this signed form to" line, because the site adds it. */
'use strict';
const PERMISSION_FORM = {
  pdf: 'forms/parent-permission-2027.pdf',
  // Where things go on the PDF, in points from the bottom-left of the page (612 × 792). Measured from the 2026 form; the 2027 one has the same layout.
  at: {
    child: { x: 124, y: 531 }, parent: { x: 339, y: 531 },
    sig1: { x: 150, y: 422, w: 230, h: 32 }, date1: { x: 400, y: 427 },
    photoYes: { x: 84, y: 271.5 }, photoNo: { x: 84, y: 259.5 },
    sig2: { x: 158, y: 220, w: 230, h: 30 }, date2: { x: 400, y: 225 },
    send: { x: 54, y: 179 }, stamp: { x: 54, y: 150 },
  },
};
function loadScript(src) {
  return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`) && window.PDFLib) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('could not load ' + src)); document.head.appendChild(s); });
}
const PermissionPDF = {
  async open() { // the official form, with where to send it
    if (!window.PDFLib) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js');
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const bytes = await fetch(new URL(PERMISSION_FORM.pdf, document.baseURI)).then((r) => { if (!r.ok) throw new Error('the blank form is missing'); return r.arrayBuffer(); });
    const doc = await PDFDocument.load(bytes), page = doc.getPages()[0], font = await doc.embedFont(StandardFonts.TimesRoman), at = PERMISSION_FORM.at.send;
    page.drawText(Aide.email ? `Please email this signed form to ${Aide.email.replace(/[^\x20-\x7E]/g, '')}.` : 'Please return this signed form to the Office of the Utah Attorney General.', { x: at.x, y: at.y, size: 11, font, color: rgb(0, 0, 0) });
    return { doc, page, font, rgb };
  },
  async openBlank() { // the blank form, to print and sign by hand
    const w = window.open('', '_blank');
    let url = PERMISSION_FORM.pdf;
    try { const { doc } = await this.open(); url = URL.createObjectURL(new Blob([await doc.save()], { type: 'application/pdf' })); } catch { /* the form without the email line */ }
    if (w) w.location = new URL(url, document.baseURI); else location.href = url;
  },
  async build(x) {
    const { doc, page, font, rgb } = await this.open();
    const ink = rgb(0.05, 0.11, 0.33), A = PERMISSION_FORM.at;
    const clean = (t) => String(t || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    const fit = (t, max, size = 12) => { let s = size; while (s > 7 && font.widthOfTextAtSize(t, s) > max) s -= 0.5; return s; };
    const c = clean(x.child), p = clean(x.parent);
    page.drawText(c, { x: A.child.x, y: A.child.y, size: fit(c, 135), font, color: ink });
    page.drawText(p, { x: A.parent.x, y: A.parent.y, size: fit(p, 175), font, color: ink });
    const when = clean(new Date(x.signedAt || x.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }));
    const sig = async (data, box) => { const img = await doc.embedPng(data); const k = Math.min(box.w / img.width, box.h / img.height); page.drawImage(img, { x: box.x, y: box.y, width: img.width * k, height: img.height * k }); };
    await sig(x.sig1, A.sig1);
    page.drawText(`Date: ${when}`, { x: A.date1.x, y: A.date1.y, size: 10, font, color: ink });
    const mark = A[x.photo === 'yes' ? 'photoYes' : 'photoNo'];
    page.drawLine({ start: { x: mark.x - 4, y: mark.y - 4 }, end: { x: mark.x + 4, y: mark.y + 4 }, thickness: 1.6, color: ink });
    page.drawLine({ start: { x: mark.x - 4, y: mark.y + 4 }, end: { x: mark.x + 4, y: mark.y - 4 }, thickness: 1.6, color: ink });
    await sig(x.sig2 || x.sig1, A.sig2);
    page.drawText(`Date: ${when}`, { x: A.date2.x, y: A.date2.y, size: 10, font, color: ink });
    page.drawText(clean(`Signed electronically by ${p} on ${when}${x.email ? ` (${x.email})` : ''} through the Student Advisory Council online form.`), { x: A.stamp.x, y: A.stamp.y, size: 8, font, color: rgb(0.35, 0.4, 0.45) });
    doc.setTitle(`Parent Permission Form - ${c}`); doc.setSubject('Utah Attorney General’s Student Advisory Council'.replace('’', "'"));
    return doc.save();
  },
};

/* A signature box: draw with a finger, stylus or mouse, or type a name. */
function SigPad(host, { label = 'Signature' } = {}) {
  host.innerHTML = `<div class="sigpad"><div class="sigtabs" role="tablist"><button type="button" class="on" data-m="draw">Draw</button><button type="button" data-m="type">Type</button><span style="flex:1"></span><button type="button" class="linkbtn" data-clear>Clear</button></div>
    <input class="sigtype" type="text" placeholder="Type your full name" hidden aria-label="${label}: type your name"><div class="sigarea"><canvas aria-label="${label}: draw here"></canvas><span class="sigline"></span><span class="sighint">Sign here</span></div></div>`;
  const cv = host.querySelector('canvas'), ctx = cv.getContext('2d'), typed = host.querySelector('.sigtype'), hint = host.querySelector('.sighint');
  let mode = 'draw', drawn = false, last = null;
  const size = () => { const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; const keep = drawn && mode === 'draw' ? cv.toDataURL() : null; cv.width = r.width * dpr; cv.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0d1c54'; if (keep) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, r.width, r.height); im.src = keep; } if (mode === 'type') paintTyped(); };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', (e) => { if (mode !== 'draw') return; cv.setPointerCapture(e.pointerId); last = pos(e); ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2); ctx.fillStyle = '#0d1c54'; ctx.fill(); drawn = true; hint.hidden = true; e.preventDefault(); });
  cv.addEventListener('pointermove', (e) => { if (!last) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; e.preventDefault(); });
  const up = () => { last = null; host.dispatchEvent(new Event('change', { bubbles: true })); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  function paintTyped() { const r = cv.getBoundingClientRect(); ctx.clearRect(0, 0, r.width, r.height); const t = typed.value.trim(); if (!t) return; let fs = 44; ctx.fillStyle = '#0d1c54'; do { ctx.font = `${fs}px "Dancing Script", "Brush Script MT", cursive`; fs -= 2; } while (ctx.measureText(t).width > r.width - 30 && fs > 16); ctx.textBaseline = 'alphabetic'; ctx.fillText(t, 16, r.height * 0.68); }
  typed.addEventListener('input', () => { paintTyped(); hint.hidden = !!typed.value.trim(); host.dispatchEvent(new Event('change', { bubbles: true })); });
  const clear = () => { const r = cv.getBoundingClientRect(); ctx.clearRect(0, 0, r.width, r.height); drawn = false; typed.value = ''; hint.hidden = false; host.dispatchEvent(new Event('change', { bubbles: true })); };
  host.querySelector('[data-clear]').onclick = clear;
  host.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { mode = b.dataset.m; host.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); typed.hidden = mode !== 'type'; cv.style.pointerEvents = mode === 'draw' ? 'auto' : 'none'; clear(); if (mode === 'type') { typed.focus(); document.fonts && document.fonts.load('40px "Dancing Script"').then(paintTyped); } });
  new ResizeObserver(size).observe(cv); size();
  return {
    empty: () => mode === 'draw' ? !drawn : !typed.value.trim(),
    mode: () => mode,
    png() { // trimmed to the ink, on a transparent background
      const w = cv.width, h = cv.height, d = ctx.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 <= x0) return null; const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
      const o = document.createElement('canvas'); o.width = x1 - x0; o.height = y1 - y0; o.getContext('2d').drawImage(cv, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o.toDataURL('image/png');
    },
  };
}
