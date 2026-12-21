// The first page people see: what the site does (with small product previews), and sign in or ask for an account.
// Written to describe the product in general terms (nothing specific to one office).
import { SV, OVERVIEW_CSS, overviewSection } from "../site/overview.js";
import { BEE, BEE_CSS } from "./logo.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function landingPage({ message = "", status = 200, next = "/", disabled = false, sections = [], mode = "signin", signup = {}, notice = "", invite = "", viewer = "", ms = false } = {}) {
  const sel = (v) => (signup.section === v ? "selected" : "");
  const groups = {};
  for (const s of sections) (groups[s.group] = groups[s.group] || []).push(s);
  const sectionOpts = Object.entries(groups).map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((s) => `<option value="${esc(s.id)}" ${sel(s.id)}>${esc(s.name)}</option>`).join("")}</optgroup>`).join("");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deseret Docket · Legislative tracking for teams</title><meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap" rel="stylesheet">
<style>
${OVERVIEW_CSS}${BEE_CSS}</style></head><body>
<div class="top"><div class="wrap hero">
 <div><div class="brand">${BEE}Deseret Docket</div>
  <div class="eyebrow"><i></i>Live from the Utah Legislature</div>
  <h1>Every Utah bill, and <em>what your team is doing about it</em>, in one place.</h1>
  <p class="lead">Deseret Docket watches the Legislature for you. See where each bill stands, get alerted when it moves, send cost questions to the right people, and walk into every hearing prepared.</p>
  <div class="pv" aria-hidden="true">
   <div class="toast">${SV.bell}<div><b>New hearing</b><br>H.B. 104 added to House Judiciary, Tue 8:00 a.m.</div></div>
   <div class="bar"><i></i><i></i><i></i></div>
   <div class="no">H.B. 104 · Substitute 2</div><h3>Victim Notification Amendments</h3>
   <div class="prog"><span class="d">Introduced</span><span class="d">Committee</span><span class="h">Passed House</span><span>Senate</span><span>Governor</span><span>Law</span></div>
   <div class="gl"><span style="--c:#2f6f3a">${SV.flag}<span><small>Stance</small>Support</span></span><span style="--c:#9a6b00">${SV.prio}<span><small>Priority</small>High</span></span><span style="--c:#78081c">${SV.impact}<span><small>Fiscal impact</small>$48K</span></span><span style="--c:#3c5a78">${SV.user}<span><small>Assigned</small>2 people</span></span></div>
  </div></div>
 ${viewer ? `<div class="box"><p style="margin:0 0 6px;font-weight:600;font-size:17px;color:#002147">You’re signed in as ${esc(viewer)}.</p><p class="muted">This is the page people see before they sign in.</p><a class="go" href="/#features" style="display:block;text-align:center;text-decoration:none;margin-top:16px;padding:11px;border-radius:7px;background:#002147;color:#fff;font-weight:600">Back to Deseret Docket</a></div>` : `<div class="box">
  <div class="tabs" role="tablist"><button type="button" role="tab" id="tIn" aria-selected="${mode !== "signup"}" class="${mode !== "signup" ? "on" : ""}">Sign in</button><button type="button" role="tab" id="tUp" aria-selected="${mode === "signup"}" class="${mode === "signup" ? "on" : ""}">Create account</button></div>
  ${notice ? `<div class="ok" role="status">${esc(notice)}</div>` : ""}
  <form method="post" action="/login" id="fIn" ${mode === "signup" ? "hidden" : ""}>
   ${message && mode !== "signup" ? `<div class="msg" role="alert">${esc(message)}</div>` : ""}
   ${ms ? `<a class="go" href="/auth/login?next=${encodeURIComponent(next)}" style="display:flex;gap:10px;align-items:center;justify-content:center;text-decoration:none;margin-top:14px"><svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg>Sign in with your office Microsoft account</a><p class="muted" style="text-align:center;font-size:13px;margin:12px 0 0">Or sign in with a Deseret Docket username:</p>` : ""}
   <input type="hidden" name="next" value="${esc(next)}">
   <label for="u">Username</label><input id="u" name="username" autocomplete="username" required ${disabled ? "disabled" : ""}>
   <label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required ${disabled ? "disabled" : ""}>
   <button class="go" type="submit" ${disabled ? "disabled" : ""}>Sign in</button>
  </form>
  <form method="post" action="/signup" id="fUp" ${mode === "signup" ? "" : "hidden"}>
   ${message && mode === "signup" ? `<div class="msg" role="alert">${esc(message)}</div>` : ""}
   ${invite ? `<input type="hidden" name="invite" value="${esc(invite)}">` : `<p class="muted" style="margin-top:10px">An admin reviews every request and sets what you can see and change. You'll be able to sign in once it's approved.</p>`}
   <div class="two"><div><label for="sf">First name</label><input id="sf" name="first" required maxlength="40" value="${esc(signup.first)}" autocomplete="given-name"></div>
   <div><label for="sl">Last name</label><input id="sl" name="last" required maxlength="40" value="${esc(signup.last)}" autocomplete="family-name"></div></div>
   <label for="se">Work email</label><input id="se" name="email" type="email" required maxlength="120" value="${esc(signup.email)}" autocomplete="email" ${invite ? "readonly" : ""}>
   ${invite ? `<input type="hidden" name="section" value="${esc(signup.section || "other")}">` : `<label for="ss">Section you work in</label><select id="ss" name="section" required><option value="">Choose your section…</option>${sectionOpts}<option value="other" ${sel("other")}>Other / not listed</option></select>`}
   <label for="sph">Phone <span style="font-weight:400;color:#5b6672">(so the office can reach you)</span></label><input id="sph" name="phone" type="tel" maxlength="30" value="${esc(signup.phone || "")}" autocomplete="tel" placeholder="(801) 555-0123">
   <label for="su">Choose a username</label><input id="su" name="username" required pattern="[a-zA-Z0-9._\\-]{2,40}" maxlength="40" value="${esc(signup.username)}" autocomplete="username">
   <label for="sp">Choose a password (at least 10 characters)</label><input id="sp" name="password" type="password" required minlength="10" autocomplete="new-password">
   <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
   <button class="go" type="submit" ${disabled ? "disabled" : ""}>${invite ? "Create my account" : "Request an account"}</button>
  </form>
  <a class="guest" href="/guest">Browse as a guest →</a>
  <p class="muted" style="text-align:center;font-size:13px">Guests see public bill information only. Nothing a guest changes is saved.</p>
 </div>`}
</div></div>
<div class="wrap"><div class="stats">
 <div>${SV.refresh}<p style="margin:0"><b>4× a day</b><span>Fresh data every weekday</span></p></div>
 <div>${SV.file}<p style="margin:0"><b>Every bill</b><span>Numbered bills and bill files</span></p></div>
 <div>${SV.mic}<p style="margin:0"><b>Every hearing</b><span>Agendas, recordings, transcripts</span></p></div>
 <div>${SV.clock}<p style="margin:0"><b>45 days</b><span>Countdown to sine die</span></p></div>
</div></div>
${overviewSection(viewer)}
<footer>Attorney Work Product / Attorney-Client Communication</footer>
<script>
if(document.getElementById('tIn')){const tIn=document.getElementById('tIn'),tUp=document.getElementById('tUp'),fIn=document.getElementById('fIn'),fUp=document.getElementById('fUp');
function show(up){fIn.hidden=up;fUp.hidden=!up;tIn.classList.toggle('on',!up);tUp.classList.toggle('on',up);tIn.setAttribute('aria-selected',!up);tUp.setAttribute('aria-selected',up);(up?document.getElementById('sf'):document.getElementById('u')).focus()}
tIn.onclick=()=>show(false);tUp.onclick=()=>show(true);
// Arrived from a link to a bill (e.g. in an email)? Keep it for after sign-in or guest browsing.
if(location.hash==='#signup')show(true);
else if(location.hash.length>1){document.querySelector('a.guest').href='/guest'+location.hash;const n=fIn.querySelector('[name=next]');if(n&&n.value==='/')n.value='/'+location.hash}}
</script></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } });
}
