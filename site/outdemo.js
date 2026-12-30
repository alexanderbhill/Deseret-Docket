/* The Outreach walk-through, opened from the "Walk me through it" button on Outreach in the same walk-through window
   as every other one (demo.js → openDemo): log something, open a bill's line, the to-do list, a draft's trip through the
   divisions, an email with the PDF, and a rumored bill that becomes a real one. Everything is a mock-up; nothing is
   saved or sent. */
'use strict';
function outreachDemo(){
  const me=demoMe(),b=demoBill(),num=b.file?'HB 101':shortNum(b.num),div=demoDiv(b),divs=demoDivs(b).slice(0,3).map(divName);
  const due=(()=>{const d=new Date(TODAY);let n=0;while(n<3){d.setDate(d.getDate()+1);if(d.getDay()%6)n++}return `${MONTHS_AP[d.getMonth()]} ${d.getDate()}`})();
  const sp=b.sponsor||'Rep. Example';
  const tile=(k,l,on)=>`<span class="ot ${on?'on':''}" style="--c:${OUT_COLOR[k]}">${ic(OUT_ICON[k])}<span>${esc(l)}</span></span>`;
  const row=(n,t,pills,counts)=>`<div class="olog demo"><div class="ol-sum"><span class="ol-main"><span class="ol-t">${n?`<b class="ol-num">${esc(n)}</b> `:''}${esc(t)}</span><span class="ol-sub">${pills}</span></span><span class="ol-r"><span class="ol-c">${counts.map(([k,c])=>`<span class="oc" style="--c:${OUT_COLOR[k]}">${ic(OUT_ICON[k])}${c}</span>`).join('')}</span></span></div></div>`;
  const entry=(k,h,t,c)=>`<div class="oe" style="--c:${OUT_COLOR[k]}">${outIc(k)}<div class="oe-b"><div class="oe-h">${h}</div>${t}<div class="oe-c">${c||''}</div></div></div>`;
  const pill=(c,i,t)=>`<span class="pill ${c}">${ic(i)}${esc(t)}</span>`;
  return [
   ['What Outreach is for','Everyone with Outreach',`<p>Everything the office does on a bill with legislators, drafters, and the divisions is in one place, <b>one line for each bill</b>. The icons say what’s been done, and the labels say what’s waiting.</p>
     ${row(num,b.title,pill('warn','file','Send to divisions')+pill('muted','clock','Follow up '+due),[['meet',2],['ask',1],['review',1]])}${row('','Restitution deadlines',pill('gold','news','Not a bill yet'),[['rumor',1],['meet',1]])}`],
   ['1. Log something','You',`<p>One button and one form for everything. Pick what it is and the form changes to fit; what you’ve typed stays put.</p><div class="ot-row">${tile('meet','Conversation',1)}${tile('ask','Ask')}${tile('amend','Amendment')}${tile('review','Draft to review')}${tile('testimony','Testimony')}${tile('other','Something else')}</div>
     <p>For the bill, type a number or a few words from its title and pick it. No bill yet? Type a title of your own.</p>`],
   ['2. Open a line to see it all','You',`<p>Click a bill to see every entry, newest first, and change where something stands right there.</p>${entry('meet',`Phone call with ${esc(sp)}`,'<b>Open to moving the deadline to 90 days</b>',pill('muted','clock',due))}${entry('ask',`Asked ${esc(sp)}`,'<b>Amend lines 40–52 to 90 days</b>',pill('pass','check','They committed'))}`],
   ['3. The to-do list keeps itself up','You',`<p>Every follow-up date that’s yours, and every draft waiting on you, is on your to-do list. Add your own too. Check one off and it goes in the activity log; press the <b>✕</b> beside it if you’d rather it didn’t.</p>
     <div class="demo-page"><ul class="td"><li><input type="checkbox" disabled><div><span class="td-t">Follow up with ${esc(sp)}: the 90-day change</span><span class="td-s">${pill('muted','clock',due)}</span></div></li></ul><ul class="td-done"><li>${ic('check')}<span><s>Send the one-pager to leadership</s><span class="tiny muted">Done, and in the activity log</span> <span class="td-x">${ic('x')}</span></span></li></ul></div>`],
   ['4. Get the divisions’ comments on a draft','You and division staff',`<p>Log a <b>draft to review</b>, pick the sections, and send it. Each answers from its email: no concerns, or comments and a redline. When everyone’s in, it’s on your to-do list to send the feedback back.</p>
     <div class="demo-page"><div class="rev-divs">${divs.map((d,i)=>`<span class="rev-div ${['none','comments','waiting'][i]}">${ic(['check','pencil','clock'][i])}${esc(d)}</span>`).join('')}</div><div class="small muted">${esc(div)} has no concerns, one sent comments, one is still looking.</div></div>`],
   ['5. Send an email with the bill attached','You',`<p><b>Send an email</b> writes it from what you logged, with the bill’s PDF. In classic Outlook for Windows it opens as a draft with the PDF attached. In new Outlook, on a Mac, or on the web, it opens filled in and the PDF downloads for you to drag in.</p>
     ${dmail(`${me}`,sp,`${num}: a request from the AG’s Office`,`<p>I’m writing from the Utah Attorney General’s Office about ${esc(num)}…</p><span class="out-file">${ic('file')}${esc(num.replace(' ',''))}.pdf</span>`)}`],
   ['6. When a rumor becomes a bill','You',`<p>Rumored bills, wish list ideas, and anything you logged under your own title wait for the real thing. When a bill file looks like one, it’s on your to-do list. Press <b>That’s the bill</b>, or <b>Add the actual bill</b> any time, and everything moves under it.</p>
     <div class="demo-page"><div class="ol-match">${ic('search')}<span>Looks like <b>${esc(num)}</b> ${esc(b.title)}</span><span class="btn sm primary">That’s the bill</span></div></div>`],
   ['7. Testimony is on the bill’s page','Everyone',`<p>Open a bill’s <b>Hearings</b> tab, or press <b>Add testimony</b> next to a hearing on Updates. The draft greets the committee’s chair by name, and there’s a clock to rehearse against.</p><div class="demo-page"><span class="out-clock" style="font-size:22px;color:var(--navy)">1:42</span> of 2:00</div>`],
  ];
}
