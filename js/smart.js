/* Clear Reps · the "smart" layer: rolling muscle load, what needs work, plan adjustments and the
   before/after explanations. Loaded before app.js; everything here runs only when called, so it can use
   app.js globals (EX, MUSCLES, S, phaseFor, …). */

/* ---------- rolling 7-day muscle load ----------
   Each logged set counts 1 for its main muscles and 0.5 for helpers, fading linearly to 0 over 7 days.
   So the map "resets" gradually, a day at a time, instead of on Mondays. */
const LOAD_DAYS = 7;
function setTimeMs(w){ const t=Date.parse(w.finishedAt||w.startedAt||""); return isFinite(t)?t:Date.parse(w.date+"T12:00:00"); }
function muscleLoad(opts={}){
  const now=opts.now||Date.now(), skip=opts.skipId;
  const load={}, raw={}, last={};
  Object.keys(MUSCLES).forEach(k=>{ load[k]=0; raw[k]=0; last[k]=null; });
  const all=[...doneWorkouts(), ...(S.active&&!opts.noActive?[S.active]:[])];
  all.forEach(w=>{
    if(w.id===skip) return;
    const age=(now-setTimeMs(w))/864e5; if(age<-1||age>LOAD_DAYS) return;
    const f=Math.max(0,Math.min(1,1-Math.max(0,age)/LOAD_DAYS));
    (w.sets||[]).filter(s=>s.done).forEach(s=>{ const e=EX[s.ex]; if(!e) return;
      const add=(m,v)=>{ if(!(m in load)) return; load[m]+=v*f; raw[m]+=v; if(last[m]===null||age<last[m]) last[m]=Math.max(0,age); };
      e.m.forEach(m=>add(m,1)); e.s.forEach(m=>add(m,.5));
    });
  });
  return {load,raw,last};
}
/* the target band moves with the phase: lighter while easing back in */
function loadBand(){
  const ph=phaseFor(currentWeek());
  /* tuned to the full-body round: a muscle trained every other workout, a few times a week, lands in the green.
     A rule of thumb for the picture, not a prescription. */
  if(ph.key==="build") return {lo:2,hi:7,ph};
  return {lo:1.5,hi:6,ph};
}
/* blue (light) → green (right amount) → orange → red (overworked) */
const LOAD_STOPS=[[0,"#C9D7FF"],[.45,"#3366FF"],[1,"#12A365"],[1.5,"#12A365"],[1.85,"#F2A516"],[2.3,"#E5484D"]];
function mixHex(a,b,t){ const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)); const A=p(a),B=p(b); return "#"+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,"0")).join(""); }
function loadColor(L,band){
  /* x: 1 = bottom of the right amount, 1.5 = top of it */
  const x = L<band.lo ? L/band.lo : 1+.5*(L-band.lo)/(band.hi-band.lo);
  for(let i=1;i<LOAD_STOPS.length;i++){ const [x0,c0]=LOAD_STOPS[i-1],[x1,c1]=LOAD_STOPS[i]; if(x<=x1) return mixHex(c0,c1,Math.max(0,(x-x0)/(x1-x0))); }
  return LOAD_STOPS.at(-1)[1];
}
/* ---------- recovery, by the clock ----------
   Each muscle carries a "still tired" score from 1 (just hammered) to 0 (fresh) that fades as the hours pass:
   - trained: 3+ sets on it needs about 48 h, lighter work about 30 h;
   - sore (from the check-in): very sore about 72 h, a bit sore about 48 h, counted from when he said so;
   - his own pattern: muscles he often reports sore get 25% longer, ones that never get sore 15% shorter.
   0.25+ = recovering (one set less), 0.6+ = very tired (two sets less where there are 3+). */
const REC_H={hard:48,light:30,sore1:48,sore2:72}, REC_ON=.25, REC_HI=.6;
function recoveryPace(){
  const by={}; doneWorkouts().forEach(w=>{ if(!w.soreAt) return; const c=sessionCounts(w);
    Object.entries(c).forEach(([m,n])=>{ if(n<1) return; (by[m]=by[m]||{n:0,s:0}); by[m].n++; if((w.sore||{})[m]>0) by[m].s++; }); });
  const out={}; Object.entries(by).forEach(([m,v])=>{ if(v.n>=3&&v.s/v.n>=.5) out[m]={f:1.25,k:"slow",...v}; else if(v.n>=4&&v.s===0) out[m]={f:.85,k:"fast",...v}; });
  return out;
}
function recovery(opts={}){
  const now=opts.now||Date.now(), pace=recoveryPace(), mus={};
  Object.keys(MUSCLES).forEach(m=>mus[m]={f:0,src:"",left:0});
  const bump=(m,f,src,left)=>{ if(mus[m]&&f>mus[m].f) mus[m]={f,src,left}; };
  doneWorkouts().forEach(w=>{ if(w.id===opts.skipId) return;
    const age=(now-setTimeMs(w))/36e5;
    if(age>=0&&age<120) Object.entries(sessionCounts(w)).forEach(([m,n])=>{ if(n<1) return; const hard=n>=3, win=(hard?REC_H.hard:REC_H.light)*(pace[m]?.f||1), left=win-age; if(left>0) bump(m,left/win*(hard?1:.6),"trained",left); });
    const st=Date.parse(w.soreAt||""); if(w.sore&&isFinite(st)){ const a=(now-st)/36e5;
      Object.entries(w.sore).forEach(([m,l])=>{ if(!(l>0)) return; const win=(l===2?REC_H.sore2:REC_H.sore1)*(pace[m]?.f||1), left=win-a; if(left>0) bump(m,(left/win)*(l===2?1:.7),l===2?"very sore":"a bit sore",left); }); }
  });
  return {mus,pace};
}
const hoursTxt = h => h<20?`about ${Math.max(1,Math.round(h))} h`:`about ${Math.round(h/12)/2} ${Math.round(h/12)/2===1?"day":"days"}`;
/* one plain line per recovering muscle: "Chest: very sore, fresh in about 1.5 days" */
const recWhy = (m,r) => `${MUSCLES[m]?.n||m}: ${r.src==="trained"?"trained recently":r.src}, fresh in ${hoursTxt(r.left)}`;
const STATUS_TXT={none:"Not trained",light:"Light",building:"Building",good:"Right amount",high:"A lot",over:"Overworked"};
function muscleStatus(opts){
  const {load,raw,last}=muscleLoad(opts), band=loadBand(), out={}, rc=recovery(opts).mus;
  Object.keys(MUSCLES).forEach(m=>{
    const L=load[m], r=raw[m];
    const k = L<.4?"none": L<band.lo*.5?"light": L<band.lo?"building": L<=band.hi?"good": L<=band.hi*1.35?"high":"over";
    const rec=rc[m], recovering=rec.f>=REC_ON;
    out[m]={k,L,raw:r,last:last[m],recovering,rec,sore:rec.src==="very sore"?2:rec.src==="a bit sore"?1:0,color:k==="none"?null:loadColor(L,band)};
  });
  return {mus:out,band};
}
/* levels object for bodyFig: colour per muscle, ranked so the strongest colour wins on shared areas */
const RANK={none:0,light:1,building:2,good:3,high:4,over:5};
function statusLevels(st){ const o={}; Object.entries(st.mus).forEach(([m,v])=>{ if(v.k!=="none") o[m]={col:v.color,rank:RANK[v.k]}; }); return o; }
const mNames = ms => { const n=ms.map((m,i)=>{ const t=MUSCLES[m]?.n||m; return i?t.toLowerCase():t; }); return n.length<=1?(n[0]||""):n.slice(0,-1).join(", ")+" and "+n.at(-1); };
/* the plain-language read on the body: what needs work, what's recovering, what's overdone */
const BIG = ["chest","lats","upper_back","shoulders","quads","hamstrings","glutes"];
function bodyInsight(st){
  const m=st.mus;
  const over=Object.keys(m).filter(k=>m[k].k==="over"), high=Object.keys(m).filter(k=>m[k].k==="high");
  const rec=Object.keys(m).filter(k=>m[k].recovering&&!over.includes(k));
  const needs=BIG.filter(k=>["none","light"].includes(m[k].k)&&!m[k].recovering);
  const good=Object.keys(m).filter(k=>m[k].k==="good");
  return {over,high,rec,needs,good};
}
function insightLines(ins){
  const row=(c,h,t,sub)=>`<li><i class="dot" style="background:${c}"></i><span><b>${h}</b> ${esc(t)}${sub?` <span class="muted">${esc(sub)}</span>`:""}</span></li>`;
  const out=[];
  if(ins.needs.length) out.push(row("#3D7DFF","Could use more:",mNames(ins.needs.slice(0,4))+".","Little in the last 7 days."));
  if(ins.rec.length) out.push(row("#F2A516","Recovering:",mNames(ins.rec.slice(0,4))+".","Still tired from training or soreness."));
  if(ins.over.length) out.push(row("#E5484D","Overworked:",mNames(ins.over)+".","Rest them a few days."));
  if(ins.good.length&&out.length<3) out.push(row("#12A365","Right amount:",mNames(ins.good.slice(0,4))+".",""));
  if(!out.length) out.push(row("#C9D7FF","Fresh start.","Nothing logged in the last 7 days.",""));
  return `<ul class="insight">${out.join("")}</ul>`;
}
function loadLegend(){
  const band=loadBand();
  return `<div class="loadkey"><div class="loadbar" style="background:linear-gradient(90deg,${loadColor(band.lo*.2,band)},${loadColor(band.lo*.8,band)},${loadColor((band.lo+band.hi)/2,band)},${loadColor(band.hi*1.25,band)},${loadColor(band.hi*2,band)})"></div>
    <div class="loadlbl"><span>Light</span><span>Right amount</span><span>Overworked</span></div></div>`;
}

/* ---------- plan adjustments ----------
   Before a planned workout, each exercise's set count is nudged by how its main muscles stand this week. */
function planAdjust(day,res,ph,st){
  st=st||muscleStatus({noActive:true});
  const adj=[], ret=returnState(); /* after a break everything looks "under-trained"; don't add sets then */
  res.ex.forEach((id,i)=>{
    const e=EX[id]; if(!e) return;
    const base=setsFor(day,day.ex[i],ph); let n=base, type="", mus=[];
    const prim=e.m.filter(m=>st.mus[m]);
    const over=prim.filter(m=>st.mus[m].k==="over"), rec=prim.filter(m=>st.mus[m].recovering), high=prim.filter(m=>st.mus[m].k==="high");
    const low=prim.length&&prim.every(m=>["none","light"].includes(st.mus[m].k)&&!st.mus[m].recovering);
    /* never below 2 sets: a single set is barely worth walking to the machine for. So only 3+ set lifts get trimmed;
       2-set finishers stay as they are (the main lifts already take the cut). */
    if(over.length&&base>2){ n=base-1; type="over"; mus=over; }
    else if(rec.length&&base>2){ const hi=rec.some(m=>st.mus[m].rec.f>=REC_HI); n=Math.max(2,base-(hi&&base>=4?2:1)); type="rec"; mus=rec; }
    else if(high.length&&base>2){ n=base-1; type="high"; mus=high; }
    if(n!==base) adj.push({ex:id,from:base,to:n,type,mus,why:type==="rec"?mus.map(m=>recWhy(m,st.mus[m].rec)).join("; ")+".":ADJ_WHY[type](mus)});
  });
  return adj;
}
const ADJ_WHY={
  over:m=>`${mNames(m)}: already overworked in the last 7 days.`,
  rec:m=>`${mNames(m)}: still recovering.`,
  high:m=>`${mNames(m)}: already had a lot in the last 7 days.`,
  low:m=>`${mNames(m)}: little or no work this week.`
};
const ADJ_HEAD={low:"One extra set",rec:"One set less",over:"One set less",high:"One set less"};
/* group the changes so the explanation stays short */
function adjustLines(list){
  const groups={};
  (list||[]).forEach(a=>{ if(!EX[a.ex]) return; const t=a.type||(a.to>a.from?"low":"rec"); (groups[t]=groups[t]||{ex:[],mus:new Set()}); groups[t].ex.push(EX[a.ex].n); (a.mus||[]).forEach(m=>groups[t].mus.add(m)); });
  return ["low","rec","high","over"].filter(t=>groups[t]).map(t=>{ const g=groups[t];
    const st=t==="rec"?muscleStatus({noActive:true}):null, two=t==="rec"&&(list||[]).some(a=>a.type==="rec"&&a.from-a.to>=2);
    const why=t==="rec"?[...g.mus].filter(m=>st.mus[m]?.recovering).map(m=>recWhy(m,st.mus[m].rec)).join("; ")+".":ADJ_WHY[t]([...g.mus]);
    return `<li><b>${two?"Fewer sets":ADJ_HEAD[t]}:</b> ${esc(g.ex.join(", "))}. <span class="muted">${esc(why)}</span></li>`; });
}
/* ---------- hold timer (plank, side plank, wall sit…) ----------
   "Start" gives a 3-second get-ready, then counts down the target. Stopping early logs what he held.
   Per-side holds run one side, then offer the other. Then he taps how it felt, like any set. */
/* spoken cues for holds (iOS speaks once the first line is started by a tap, which holdStart is).
   settings.holdVoice (default on) mutes them; the screen label and a buzz still show each cue. */
const holdVoiceOn=()=>S.settings?.holdVoice!==false;
function holdSay(t){ try{ navigator.vibrate&&navigator.vibrate(60); }catch(e){}
  if(!holdVoiceOn()||!window.speechSynthesis) return;
  try{ speechSynthesis.cancel(); const u=new SpeechSynthesisUtterance(t); u.rate=1.05; u.lang="en-US"; speechSynthesis.speak(u); }catch(e){} }
function holdBox(cur,e){
  const h=S.hold?.k===cur.k?S.hold:null, two=!!e.per, side=h?.side||1;
  const voice=`<button class="link small hold-voice" data-act="hold-voice">${holdVoiceOn()?"🔈 Voice cues on":"🔇 Voice cues off"}</button>`;
  if(h&&h.run) return `<div class="holdbox run" id="hold-${cur.k}"><div class="hold-ring ${h.open?"open":""}"><b class="num hold-t">${holdLeft(h)}</b><span class="hold-l">${h.ready>Date.now()?"Get ready":h.open?"Counting up":two?(side===1?"First side":"Second side"):"Hold"}</span></div>
    <button class="btn block" data-act="hold-stop">${h.open?"Stop · log my time":"Stop · log what I held"}</button>${voice}</div>`;
  const label=h?.side===2?`▶ Other side · ${h.target}s`:h?.msg?`↻ Redo · ${h.target}s`:`▶ Start ${cur.r}s${two?" · first side":""}`;
  return `<div class="holdbox" id="hold-${cur.k}">${h?.msg?`<p class="small center">${esc(h.msg)}</p>`:""}<button class="btn primary block" data-act="hold-start" data-k="${cur.k}">${label}</button>
    ${h?.side===2?"":`<button class="btn block" data-act="hold-start" data-k="${cur.k}" data-open="1">⏱ Open timer · count up</button>`}
    <p class="tiny muted center" style="margin:0">Timed: a call at halfway, at 15 seconds left on longer holds, then 5 to 1. Open: a call every 10 seconds.</p>${voice}</div>`;
}
function holdLeft(h){ const now=Date.now(); if(h.ready>now) return Math.ceil((h.ready-now)/1000); if(h.open) return Math.floor((now-h.ready)/1000); return Math.max(0,Math.ceil((h.end-now)/1000)); }
function holdStart(k,open){
  const s=S.active.sets.find(x=>x.k===k); if(!s) return; const e=EX[s.ex], sec=S.hold?.k===k&&S.hold.target&&!open?S.hold.target:snapR(e,+s.r||e.r[0]);
  if(!open) s.r=sec; stopRest(); requestWake?.();
  const side=!open&&S.hold?.k===k&&S.hold.side===2?2:1, ready=Date.now()+3000;
  S.hold={k,side,run:true,ready,end:open?Infinity:ready+sec*1000,total:sec,open:!!open,cues:{}};
  holdSay("Get ready");
  clearInterval(S.holdT); S.holdT=setInterval(holdTick,200); updateLogger();
}
function holdTick(){
  const h=S.hold; if(!h||!h.run){ clearInterval(S.holdT); return; }
  const el=document.querySelector(`#hold-${h.k} .hold-t`), lb=document.querySelector(`#hold-${h.k} .hold-l`), now=Date.now();
  if(!h.go&&h.ready<=now){ h.go=true; holdSay("Go"); }
  if(el) el.textContent=holdLeft(h);
  const cue=(key,said,shown)=>{ if(h.cues[key]) return; h.cues[key]=1; holdSay(said); if(lb&&shown){ lb.textContent=shown; h.labelUntil=now+2500; } };
  if(h.go){
    const el2=(now-h.ready)/1000;
    if(h.open){ const m=Math.floor(el2/10)*10; if(m>=10) cue("m"+m,`${m}`,`${m} seconds`); if(el2>600){ holdStop(); return; } }
    else { const left=Math.ceil((h.end-now)/1000);
      if(h.total>=20&&el2>=h.total/2) cue("half","Halfway","Halfway");
      if(h.total>=40&&left<=15&&left>5) cue("15","15 seconds left","15 seconds left");
      if(left<=5&&left>=1) cue("c"+left,`${left}`,null); }
    if(lb&&!(h.labelUntil>now)){ const e=EX[S.active.sets.find(x=>x.k===h.k)?.ex]; lb.textContent=h.open?"Counting up":e?.per?(h.side===1?"First side":"Second side"):"Hold"; }
  }
  if(h.end<=now) holdDone();
}
function holdDone(){
  const h=S.hold; clearInterval(S.holdT); chime(); holdSay("Done");
  const s=S.active.sets.find(x=>x.k===h.k), e=EX[s.ex];
  if(e.per&&h.side===1){ S.hold={k:h.k,side:2,run:false,target:h.total,msg:`${h.total}s done. Switch sides.`}; }
  else S.hold={k:h.k,run:false,target:h.total,msg:`${h.total}s held. Now tap how it felt.`};
  updateLogger(); saveActiveSoon();
}
/* stopped early: log the seconds actually held (the shorter side counts for per-side holds) */
function holdStop(quiet){
  const h=S.hold; clearInterval(S.holdT); if(!h){ return; }
  if(quiet||!h.run){ S.hold=null; return; }
  const s=S.active.sets.find(x=>x.k===h.k), held=h.go?Math.max(1,Math.floor((Date.now()-h.ready)/1000)):0;
  if(!h.go){ S.hold=null; updateLogger(); return; }
  s.r=h.open?held:Math.min(+s.r||held,held); if(h.open) holdSay("Stopped");
  S.hold={k:h.k,run:false,target:h.open?held:h.total,msg:`Held ${s.r}s. Tap how it felt to log it.`};
  updateLogger(); saveActiveSoon();
}

/* ---------- prefill from last time ----------
   Each set starts from the matching set last time (set 2 from set 2…), with the level-up applied. */
function plannedSets(id,n,wf){
  const e=EX[id], t=targetFor(id), last=lastSetsFor(id,S.active?.id), out=[];
  /* last time climbed (10 → 12 → 14 kg): that was finding the weight, so every set starts at the top one today */
  const ws=(last?.sets||[]).map(s=>+s.w||0), climbed=e.inc>0&&ws.length>1&&ws.every((v,i)=>!i||v>=ws[i-1])&&ws.at(-1)>ws[0];
  for(let j=0;j<n;j++){
    const ls=last?.sets[Math.min(j,last.sets.length-1)];
    let w=t.w===""?"":t.w, r=t.r;
    /* every set aims for the same weight and reps (today's target). Copying each set from last time made a
       tired last set (12, 12, 7) come back as a lower target (12, 12, 8). Easy / Tough still adjusts live. */
    if(ls&&!t.up&&e.inc>0&&!(+t.w>0)&&+ls.w>0) w=+ls.w;
    const norm=w;
    if(e.inc===0) w=0; else w=applyWf(id,w,wf??returnState()?.factor);
    out.push({k:uid(),ex:id,w,r,pw:w,rir:"",done:false,...(e.inc!==0&&+norm>0&&+w<+norm?{ow:norm}:{})});
  }
  return out;
}
function lastTimeLine(id){
  const e=EX[id], last=lastSetsFor(id,S.active?.id); if(!last) return "";
  const u=e.timed?"s":"";
  const same=e.inc!==0&&last.sets.every(s=>+s.w===+last.sets[0].w);
  const sets=same?`${fmtKg(last.sets[0].w)} kg × ${last.sets.map(s=>s.r+u).join(", ")}`:last.sets.map(s=>`${e.inc===0?"":fmtKg(s.w)+"×"}${s.r}${u}`).join(" · ")+(e.inc===0?"":" kg");
  return `<button class="lasttime" data-act="ex-hist" data-ex="${esc(id)}" aria-label="See your progress on ${esc(e.n)}"><span>Last time</span><b class="num">${esc(sets)} <span class="lt-go">›</span></b></button>`;
}
/* tap "Last time" → this exercise over time: the trend line and every session's sets.
   If the plan swapped this one in (an upgrade or his own swap), the one it replaced is shown under it. */
function exHistRows(id){
  const e=EX[id], rows=[];
  for(const w of doneWorkouts()){ const s=(w.sets||[]).filter(x=>x.ex===id&&x.done); if(!s.length) continue;
    const u=e.timed?"s":"", sets=s.map(x=>`${e.inc===0?"":fmtKg(x.w)+"×"}${x.r}${u}`).join(" · ");
    rows.push(`<li><span class="muted">${esc(fmtDate(w.date))}</span><b class="num">${esc(sets)}${e.inc===0?"":" kg"}</b></li>`); if(rows.length>=10) break; }
  return rows.join("");
}
function exHistSheet(id){
  const e=EX[id]; if(!e) return;
  const orig=S.active?.swaps?.[id], o=orig&&EX[orig]&&orig!==id?EX[orig]:null;
  const n=doneWorkouts().filter(w=>(w.sets||[]).some(x=>x.ex===id&&x.done)).length;
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Your progress</div><h2>${esc(e.n)}</h2><p class="small muted" style="margin:4px 0 0">${n} ${n===1?"session":"sessions"} logged. ${e.inc===0?"The line is your best set each time.":"The line is your estimated max each time, so heavier weight and more reps both push it up."}</p></div>
    <section class="card chart">${strengthChart(id)}</section>
    <section class="card"><h3>Each time</h3><ul class="exhist">${exHistRows(id)||`<li class="muted">Nothing logged yet.</li>`}</ul></section>
    ${o&&doneWorkouts().some(w=>(w.sets||[]).some(x=>x.ex===orig&&x.done))?`<section class="card chart"><h3>Before: ${esc(o.n)}</h3><p class="small muted" style="margin:0 0 6px">The exercise this one replaced in your plan.</p>${strengthChart(orig)}<ul class="exhist">${exHistRows(orig)}</ul></section>`:""}
    <button class="btn block" data-act="close-sheet">Back to the workout</button></div>`);
}

/* ---------- debriefs ---------- */
function preBrief(w,day){
  const ph=phaseFor(w.n??currentWeek()), st=muscleStatus({skipId:w.id}), ins=bodyInsight(st), free=w.dayId==="free";
  const items=[];
  if(free) items.push(`<li><b>Your own workout${(w.plan||[]).length?": "+esc(w.plan.join(" + ")):""}.</b> Starts empty. Add each exercise as you get to it. The warm-up matches what you picked.</li>`);
  items.push(`<li><b>${esc(ph.name)}:</b> ${free?"":day.custom||ph.sets<3?`${ph.sets} sets each, `:`${ph.sets} sets on the three main lifts, 2 on the rest, `}${ph.key==="build"?"leave 1 or 2 reps on the early sets and push the last set of each exercise":`stop each set with ${esc(ph.rir)} reps left in the tank`}. <span class="muted">Trainers call the reps you leave reps in reserve.</span></li>`);
  if(w.wild&&EX[w.wild]) items.push(`<li><b>Today's wild card:</b> ${esc(EX[w.wild].n)}. <span class="muted">A different finisher every workout keeps it fresh while the main lifts stay put. Fancy another? Swap it from its exercise screen.</span></li>`);
  if((w.groups||[]).length) items.push(`<li><b>Done as pairs:</b> ${esc(w.groups.map(g=>g.map(id=>EX[id]?.n).filter(Boolean).join(" with ")).join("; "))}. Go straight from one to the other, then rest. <span class="muted">Opposite muscles, so it saves time without costing reps. Busy gym? Unpair them from the exercise list.</span></li>`);
  (w.learn||[]).forEach(n=>items.push(`<li>${n.t}</li>`));
  const anyEase=Object.keys(w.eased||{}).length||(w.sets||[]).some(x=>!x.done&&x.ow!=null);
  if(anyEase){ const ids=new Set([...Object.keys(w.eased||{}),...(w.sets||[]).filter(x=>!x.done&&(x.ow!=null||x.ew!=null)).map(x=>x.ex)]), allNormal=[...ids].every(id=>w.unEased?.[id]);
    items.push(`<li class="nobullet"><div class="seg eb-seg" role="group" aria-label="Easier or normal for every exercise"><button class="${allNormal?"":"on"}" data-act="uneasy-all" ${allNormal?"":"disabled"}>Easier for all</button><button class="${allNormal?"on":""}" data-act="uneasy-all" ${allNormal?"disabled":""}>Normal for all</button></div></li>`); }
  items.push(...adjustLines(w.adjust));
  const gear=Object.entries(w.swaps||{}).filter(([nw,orig])=>EX[nw]&&EX[orig]&&!(w.userSwaps||{})[nw]);
  if(gear.length) items.push(`<li><b>Swapped for your gym:</b> ${esc(gear.map(([nw,orig])=>`${EX[nw].n} instead of ${EX[orig].n}`).join(", "))}.</li>`);
  const ups=day.ex.filter(id=>targetFor(id).up);
  if(ups.length) items.push(`<li><b>Weight goes up:</b> ${esc(ups.map(id=>`${EX[id].n} (${targetFor(id).short.split(" · ")[0]})`).join(", "))}. <span class="muted">Every set hit the top of the range last time.</span></li>`);
  if(free&&!(w.plan||[]).length&&ins.needs.length) items.push(`<li><b>Good picks today:</b> ${esc(mNames(ins.needs.slice(0,3)))}. <span class="muted">Least work in the last 7 days. Worth telling your trainer.</span></li>`);
  if(free&&ins.rec.length) items.push(`<li><b>Go easier on:</b> ${esc(mNames(ins.rec.slice(0,3)))}. <span class="muted">Trained in the last day.</span></li>`);
  return `<details class="brief" ${anyEase||(w.learn||[]).length?"open":""}><summary><span class="eyebrow">${anyEase||(w.learn||[]).length?"Changed today":"Before you start"}</span><b>Today's plan, explained</b><span class="chev">›</span></summary>
    <ul>${items.join("")}</ul>
    <div class="brief-map">${bodyFig(free?ownLevels(w):plannedLevels(w),{cls:"mini"})}<div><p class="small" style="margin:0 0 4px"><b>What today works</b></p><p class="tiny muted" style="margin:0">${free?"Your plan for now. Fills in as you add exercises.":"Darker means more sets."}</p></div></div></details>`;
}
/* compare each exercise with last time and say what happens next time, and why */
function postBrief(w){
  const done=(w.sets||[]).filter(s=>s.done), ids=[...new Set(done.map(s=>s.ex))].filter(id=>EX[id]);
  if(!ids.length) return "";
  const steady=[], rows=ids.map(id=>{
    const e=EX[id], ss=done.filter(s=>s.ex===id), last=lastSetsFor(id,w.id), u=e.timed?"s":"", bw=e.inc===0;
    const best=ss.reduce((a,s)=>e1rm(+s.w||0,+s.r||0)>e1rm(+a.w||0,+a.r||0)?s:a,ss[0]);
    const topW=Math.max(...ss.map(s=>+s.w||0)), topR=Math.max(...ss.map(s=>+s.r||0));
    let now="", tag="";
    if(!last){ now="First time logged. This is your starting point."; tag="new"; }
    else {
      const lw=Math.max(...last.sets.map(s=>+s.w||0)), lr=Math.max(...last.sets.map(s=>+s.r||0));
      if(bw){ now=topR>lr?`Best ${topR}${u}, up from ${lr}${u}.`:topR<lr?`Best ${topR}${u}, last time ${lr}${u}.`:`Matched last time: ${topR}${u}.`; tag=topR>lr?"up":topR<lr?"down":"same"; }
      else if(topW>lw){ now=`Up to ${fmtKg(topW)} kg from ${fmtKg(lw)} kg.`; tag="up"; }
      else if(topW<lw){ now=`${fmtKg(topW)} kg, lighter than last time's ${fmtKg(lw)} kg.`; tag="down"; }
      else { const lrs=last.sets.reduce((a,s)=>a+(+s.r||0),0), rs=ss.reduce((a,s)=>a+(+s.r||0),0); now=rs>lrs?`Same ${fmtKg(topW)} kg, ${rs-lrs} more reps in total.`:rs<lrs?`Same ${fmtKg(topW)} kg, ${lrs-rs} fewer reps.`:`Same as last time: ${fmtKg(topW)} kg.`; tag=rs>lrs?"up":rs<lrs?"down":"same"; }
    }
    /* next time, using the same rule the app will apply */
    const atTop=ss.filter(s=>(+s.w||0)===topW), allTop=atTop.length>=Math.min(2,ss.length)&&atTop.every(s=>(+s.r||0)>=e.r[1]);
    const tough=ss.some(s=>s.feel==="tough"&&(+s.r||0)<e.r[0]), easy=ss.filter(s=>s.feel==="easy").length>=Math.ceil(ss.length/2);
    let next;
    if(bw) next=allTop?`Next time: aim past ${e.r[1]}${u}, you hit the top of the range.`:`Next time: one more ${e.timed?"second or two":"rep"} per set.`;
    else if(allTop||easy) next=`Next time: ${fmtKg(topW+wStep(id))} kg. ${allTop?`You did ${listAnd(atTop.map(x=>String(+x.r||0)))} reps, at or past the top of the ${e.r[0]}–${e.r[1]} range,`:"Most sets felt easy,"} so it's time to add weight.`;
    else if(tough) next=`Next time: stay at ${fmtKg(topW)} kg. Some sets fell short of ${e.r[0]} reps, so build reps first.`;
    else next=`Next time: ${fmtKg(topW)} kg again, one more rep per set. Weight goes up once every set hits ${e.r[1]}.`;
    const arrow={up:"↑",down:"↓",same:"=",new:"★"}[tag];
    /* steady = same weight, no slip, and the plan is simply "one more rep": said once for all of them, below */
    const oldW=last?Math.max(...last.sets.map(s=>+s.w||0)):null;
    if(last&&tag!=="down"&&(bw?!allTop:topW===oldW&&!allTop&&!easy&&!tough)){ steady.push(`<li class="pb-s"><span class="pb-t t-${tag}">${arrow}</span><span><b>${esc(e.n)}</b> <span class="muted">${esc(now)}</span></span></li>`); return ""; }
    return `<li><div class="pb-h"><b>${esc(e.n)}</b><span class="pb-t t-${tag}">${arrow}</span></div><span>${esc(now)}</span><span class="muted">${esc(next)}</span></li>`;
  }).join("");
  const st=muscleStatus(), ins=bodyInsight(st);
  return `<section class="card brief post"><div class="eyebrow">Debrief</div><h3>What happened, and what's next</h3>
    ${rows?`<ul class="pblist">${rows}</ul>`:""}
    ${steady.length?`<details class="acc" ${rows?"":"open"}><summary>${rows?`${steady.length} more on track`:"All on track"}</summary><p class="small">Same weight next time. Try for one more on each set; the weight goes up once every set reaches the top of its range.</p><ul class="pblist">${steady.join("")}</ul></details>`:""}
    <div class="brief-map">${bodyFig(statusLevels(st),{cls:"mini"})}<div><p class="small muted" style="margin:0 0 6px">Your muscles over the last 7 days, including today</p>${insightLines(ins)}</div></div>
    <p class="tiny muted">Your next workout eases off anything that is still recovering or overworked. It never piles extra sets on.</p></section>`;
}

/* ---------- swap ---------- */
/* a workout outside the plan (My own, or one he built) has nothing to keep a swap in */
const isFreeDay=w=>!w||w.dayId==="free"||String(w.dayId||"").startsWith("u_")||!DAYS.some(d=>d.id===w.dayId);
function swapOptions(id){
  const e=EX[id], g=availSet(), list=S.active?sessionDay(S.active).ex:[];
  const prim=e.m[0], out=[];
  (e.alts||[]).forEach(a=>{ if(EX[a]&&!list.includes(a)) out.push(a); });
  Object.keys(EX).forEach(k=>{ const x=EX[k]; if(k===id||out.includes(k)||list.includes(k)||x.placeholder) return; if(prim&&x.m.includes(prim)) out.push(k); });
  return out.filter(k=>atHome()?exOK(k,g):!EX[k].home).sort((a,b)=>(exOK(b,g)-exOK(a,g))||((e.alts||[]).includes(b)-(e.alts||[]).includes(a))).slice(0,6);
}
function swapSheet(i){
  const w=S.active, day=sessionDay(w), id=day.ex[i], e=EX[id]; if(!e) return;
  S.swapKeep=false;
  const opts=swapOptions(id), orig=w.swaps?.[id];
  const rows=opts.map(k=>{ const x=EX[k], ok=exOK(k);
    return `<button class="swaprow" data-act="swap-to" data-i="${i}" data-to="${esc(k)}">${x.lib&&x.lc!=null?`<img src="${photoSrc(x.lib,0)}" alt="" loading="lazy" onerror="phErr(this)">`:`<span class="swfig">${bodyFig(exLevels(k),{cls:"mini"})}</span>`}
      <span class="tt"><b>${esc(x.n)}</b><small>${esc(x.m.map(m=>MUSCLES[m]?.n).join(", "))}${x.eq?" · "+esc(x.eq):""}${ok?"":" · not in My gym"}</small></span><span class="chev">›</span></button>`; }).join("");
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Swap</div><h2>Instead of ${esc(e.n)}</h2><p class="small muted">Same main muscle${e.m[0]?" ("+esc(MUSCLES[e.m[0]]?.n||"")+")":""}. Logged sets stay in your history and you can swap back any time.</p></div>
    ${orig&&EX[orig]?`<button class="btn block" data-act="swap-to" data-i="${i}" data-to="${esc(orig)}">↺ Swap back to ${esc(EX[orig].n)}</button>`:""}
    ${isFreeDay(w)?"":`<button class="tick toggle ${S.swapKeep?"on":""}" data-act="swap-keep"><span class="box"></span><span class="tt"><span>Use it in future workouts too</span><small>Your plan uses the new one from now on. Undo any time in Settings.</small></span></button>`}
    ${e.swap&&!/^ask|easier|both legs|hands on|bend your/i.test(e.swap)&&!opts.some(k=>EX[k].n.toLowerCase()===e.swap.toLowerCase())?`<p class="tiny muted">Suggested: ${esc(e.swap)}</p>`:""}
    <div class="swaplist">${rows||`<p class="small muted">No close match saved. Search the library instead.</p>`}</div>
    <button class="btn block" data-act="swap-lib" data-i="${i}">Search the library</button>
    <button class="btn ghost block" data-act="close-sheet">Cancel</button></div>`);
}
function replaceEx(i,to){
  const w=S.active, ex=[...sessionDay(w).ex], from=ex[i]; if(!from||!EX[to]||from===to) return;
  if(ex.includes(to)){ toast("Already in this workout"); return; }
  const ph=phaseFor(w.n??currentWeek());
  const undone=w.sets.filter(s=>s.ex===from&&!s.done).length, doneN=w.sets.filter(s=>s.ex===from&&s.done).length;
  const n=undone||(doneN?0:ph.sets)||ph.sets;
  w.sets=w.sets.filter(s=>s.ex!==from||s.done);
  ex[i]=to; w.exList=ex;
  w.sets.push(...plannedSets(to,Math.max(1,n)));
  w.swaps=w.swaps||{}; w.userSwaps=w.userSwaps||{};
  const root=w.swaps[from]||from; delete w.swaps[from]; delete w.userSwaps[from];
  /* "use it in future workouts too": remember it for the plan (swapping back to the plan's own exercise keeps that, so an upgrade stays off) */
  if(S.swapKeep&&!isFreeDay(w)){ const ps={...(S.settings?.planSwaps||{}),[root]:to}; S.settings={...(S.settings||{}),planSwaps:ps}; saveSettings({planSwaps:ps}); }
  S.swapKeep=false;
  if(to!==root){ w.swaps[to]=root; w.userSwaps[to]=true; }
  w.missing=(w.missing||[]).filter(x=>x!==from);
  w.groups=(w.groups||[]).map(g=>g.map(x=>x===from?to:x));
  w.adjust=(w.adjust||[]).filter(a=>a.ex!==from);
  S.hint=""; closeSheet(); render(); saveActiveSoon();
  toast(to===root?`Back to ${EX[to].n}`:`Swapped to ${EX[to].n}`);
}

/* ---------- timer chime ----------
   A short soft two-note chime, made in code. Played through an <audio> element (unlocked on the first tap)
   so it isn't blocked when it fires later from the timer. */
let chimeEl=null, chimeReady=false;
function chimeURL(){
  const sr=22050, dur=.9, n=Math.floor(sr*dur), data=new Int16Array(n);
  const notes=[[880,0],[1318.5,.16]];
  for(let i=0;i<n;i++){ const t=i/sr; let v=0; notes.forEach(([f,st])=>{ const tt=t-st; if(tt>=0){ const env=Math.min(1,tt/.008)*Math.exp(-tt*5.5); v+=Math.sin(2*Math.PI*f*tt)*env*.32+Math.sin(4*Math.PI*f*tt)*env*.05; } }); data[i]=Math.max(-1,Math.min(1,v))*32767; }
  const buf=new ArrayBuffer(44+n*2), dv=new DataView(buf), wr=(o,s)=>[...s].forEach((c,i)=>dv.setUint8(o+i,c.charCodeAt(0)));
  wr(0,"RIFF"); dv.setUint32(4,36+n*2,true); wr(8,"WAVE"); wr(12,"fmt "); dv.setUint32(16,16,true); dv.setUint16(20,1,true); dv.setUint16(22,1,true);
  dv.setUint32(24,sr,true); dv.setUint32(28,sr*2,true); dv.setUint16(32,2,true); dv.setUint16(34,16,true); wr(36,"data"); dv.setUint32(40,n*2,true);
  new Int16Array(buf,44).set(data);
  return URL.createObjectURL(new Blob([buf],{type:"audio/wav"}));
}
function unlockChime(){
  if(chimeReady) return;
  try{ chimeEl=chimeEl||new Audio(chimeURL()); chimeEl.preload="auto"; chimeEl.muted=true;
    const p=chimeEl.play(); if(p&&p.then) p.then(()=>{ chimeEl.pause(); chimeEl.currentTime=0; chimeEl.muted=false; chimeReady=true; }).catch(()=>{ chimeEl.muted=false; });
    else { chimeEl.pause(); chimeEl.muted=false; chimeReady=true; } }catch(e){}
}
function chime(){
  try{ if(chimeEl){ chimeEl.muted=false; chimeEl.currentTime=0; const p=chimeEl.play(); if(p&&p.catch) p.catch(()=>{}); } }catch(e){}
  try{ navigator.vibrate&&navigator.vibrate([120,80,120]); }catch(e){}
}
addEventListener("pointerdown",unlockChime,{capture:true,passive:true});

/* ---------- iOS home-screen app: keep the bottom bar pinned after the keyboard closes ---------- */
(function(){
  const vv=window.visualViewport; if(!vv) return;
  const root=document.documentElement;
  const fix=()=>{
    const gap=window.innerHeight-vv.height-vv.offsetTop;
    const kb=gap>120; /* keyboard open */
    root.classList.toggle("kb",kb);
    root.style.setProperty("--vvfix",kb?"0px":Math.min(0,Math.round(gap))+"px");
  };
  vv.addEventListener("resize",fix); vv.addEventListener("scroll",fix); addEventListener("orientationchange",()=>setTimeout(fix,300));
  /* after typing, iOS sometimes leaves the page shifted: nudge it back */
  document.addEventListener("focusout",e=>{ if(/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||"")) setTimeout(()=>{ if(!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||"")){ window.scrollTo(window.scrollX,window.scrollY); fix(); } },120); });
  fix();
})();

/* ---------- workout maps: only the muscles worked, darker = more sets ---------- */
function setsPerMuscle(pairs){ const c={}; pairs.forEach(([id,n])=>{ const e=EX[id]; if(!e) return; e.m.forEach(m=>c[m]=(c[m]||0)+n); e.s.forEach(m=>c[m]=(c[m]||0)+n/2); }); return c; }
function intensityLevels(cnt){ const o={}; Object.entries(cnt).forEach(([m,n])=>{ if(n>0) o[m]=Math.min(1,.15+n/6*.85); }); return o; }
const doneLevels = w => intensityLevels(setsPerMuscle((w.sets||[]).filter(s=>s.done).map(s=>[s.ex,1])));
const plannedLevels = w => intensityLevels(setsPerMuscle(sessionDay(w).ex.map(id=>[id,(w.sets||[]).filter(s=>s.ex===id).length||1])));
function intensityKey(){ return `<div class="heatkey"><span><i style="background:${fillFor(.2)}"></i>A little</span><span><i style="background:${fillFor(1)}"></i>A lot · 6+ sets</span></div>`; }

/* ---------- past workout: full view ---------- */
function workoutDetail(wid){
  const w=S.workouts.find(x=>x.id===wid); if(!w) return;
  S.detailId=wid;
  const done=(w.sets||[]).filter(s=>s.done), ids=[...new Set(done.map(s=>s.ex))];
  const can=S.dbState==="on"&&S.canWrite, saved=S.savedAs.has(w.id);
  const start=Date.parse(w.startedAt||""), end=Date.parse(w.finishedAt||"");
  const mins=w.durationMin||(isFinite(start)&&isFinite(end)?Math.max(1,Math.round((end-start)/6e4)):null);
  const time=isFinite(start)?new Date(start).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}):"";
  const vol=done.reduce((a,s)=>a+(+s.w||0)*(+s.r||0)*(EX[s.ex]&&perHand(EX[s.ex])?2:1),0);
  const cnt=setsPerMuscle(done.map(s=>[s.ex,1]));
  const musRows=Object.entries(cnt).filter(([,n])=>n>=1).sort((a,b)=>b[1]-a[1]).map(([m,n])=>`<span class="mchip on">${esc(MUSCLES[m]?.n||m)} <b class="num">${Number.isInteger(n)?n:n.toFixed(1)}</b></span>`).join("");
  const feelTxt={4:"Easy",7:"Just right",9:"Brutal"}[w.rpe];
  const exCards=ids.map(id=>{
    const e=EX[id]; if(!e) return "";
    const ss=done.filter(s=>s.ex===id), bw=e.inc===0, u=e.timed?"s":"";
    const prev=(()=>{ for(const x of doneWorkouts()){ if(x.id===w.id) continue; if((x.date+(x.finishedAt||""))>=(w.date+(w.finishedAt||""))) continue; const p=(x.sets||[]).filter(s=>s.ex===id&&s.done); if(p.length) return {date:x.date,sets:p}; } return null; })();
    const top=Math.max(...ss.map(s=>bw?+s.r||0:+s.w||0)), ptop=prev?Math.max(...prev.sets.map(s=>bw?+s.r||0:+s.w||0)):null;
    const tag=prev==null?["new","★ First time"]:top>ptop?["up",`↑ from ${bw?ptop+u:fmtKg(ptop)+" kg"}`]:top<ptop?["down",`↓ from ${bw?ptop+u:fmtKg(ptop)+" kg"}`]:["same","= same as last time"];
    const thumb=e.lib&&e.lc!=null?`<img src="${photoSrc(e.lib,1)}" alt="" loading="lazy" onerror="phErr(this)">`:`<span class="swfig">${bodyFig(exLevels(id),{cls:"mini"})}</span>`;
    return `<div class="wdex"><button class="wdex-h" data-act="ex-info" data-ex="${esc(id)}">${thumb}<span class="tt"><b>${esc(e.n)}</b><small>${esc(e.m.map(m=>MUSCLES[m]?.n).join(", "))}</small></span><span class="pb-t t-${tag[0]}" title="${esc(tag[1])}">${{new:"★",up:"↑",down:"↓",same:"="}[tag[0]]}</span></button>
      <div class="wdsets">${ss.map((s,i)=>`<span class="wdset"><i class="num">${i+1}</i><b class="num">${bw?"":fmtKg(s.w)+" kg × "}${s.r}${u}</b>${s.feel?`<span class="dotf f-${s.feel}" title="${esc(s.feel)}"></span>`:""}</span>`).join("")}</div>
      <p class="tiny muted">${esc(tag[1])}${prev?` (${fmtDate(prev.date)})`:""}${!bw&&perHand(e)?" · kg per dumbbell":""}</p></div>`;
  }).join("");
  openSheet(`<div class="stack-l wdetail">
    <div><div class="eyebrow">${esc(fmtDate(w.date))}${time?" · "+esc(time):""}</div><h2>${esc(histName(w))}</h2></div>
    <div class="facts"><div><b>${mins??"–"}</b><span>minutes</span></div><div><b>${done.length}</b><span>sets</span></div><div><b>${vol?Math.round(vol).toLocaleString():ids.length}</b><span>${vol?"kg lifted":"exercises"}</span></div></div>
    ${feelTxt?`<p class="small"><b>Felt:</b> ${feelTxt}</p>`:""}
    <div class="figcard">${bodyFig(sessionGrad(w))}${sessionKey()}<div class="mchips">${musRows}</div><p class="tiny muted center">Sets per muscle · helpers count half</p></div>
    ${soreMuscles(w).length&&S.canWrite?`<div class="card sorecard"><h3>Soreness after</h3><p class="small muted" style="margin:0">${w.soreAt?`Logged ${esc(fmtDate(w.soreAt.slice(0,10)))}. `:""}Tap once for a bit sore, twice for very sore.</p>${soreChips(w,S.soreDraft?.[w.id])}<div class="row"><button class="btn" data-act="sore-save" data-id="${esc(w.id)}">Save soreness</button></div></div>`:""}
    ${hrDetail(w)}
    <div><h3>Exercises</h3><div class="wdlist">${exCards||`<p class="small muted">No sets logged.</p>`}</div></div>
    ${w.notes?`<div class="note">“${esc(w.notes)}”</div>`:""}
    ${done.length&&can?`<div class="row"><button class="btn" data-act="redo" data-id="${esc(w.id)}">↻ Do again</button><button class="btn" data-act="save-as-day" data-id="${esc(w.id)}" ${saved?"disabled":""}>${saved?"Saved ✓":"Save as a workout"}</button></div>`:""}
    ${S.canWrite?`<div class="row"><button class="pill" data-act="ed-open" data-id="${esc(w.id)}">✎ Edit</button><button class="link" data-act="del-workout" data-id="${esc(w.id)}">Delete</button></div>`:""}
    <button class="btn ghost block" data-act="close-sheet">Close</button></div>`);
}

/* ---------- My own workout: starts empty; you pick what you plan to train ---------- */
const OWN_GROUPS = [["Legs",["quads","hamstrings","calves"]],["Glutes",["glutes"]],["Chest",["chest"]],["Back",["lats","upper_back","lower_back"]],["Shoulders",["shoulders","rear_delts"]],["Arms",["biceps","triceps"]],["Core",["abs"]]];
const OWN_WARM = {
  Legs:["Bodyweight squats × 10","Leg swings, 10 each leg"],
  Glutes:["Glute bridges × 10","Hip circles, 5 each way"],
  Chest:["Wall or incline push-ups × 10","Arm swings across the chest × 15"],
  Back:["Cat-cow × 8","Band pull-aparts or arm pulls back × 15"],
  Shoulders:["Arm circles, 10 each way","Shoulder rolls × 10"],
  Arms:["Wrist and elbow circles, 10 each way","Light curls or arm swings × 15"],
  Core:["Dead bug × 6 each side","Bird dog × 6 each side"]
};
const OWN_BASE = ["Cat-cow × 8","Arm circles, 10 each way","Bodyweight squats × 10"];
function ownWarm(groups){
  const g=(groups||[]).filter(x=>OWN_WARM[x]);
  if(!g.length) return OWN_BASE.concat(["Leg swings, 10 each leg","Glute bridges × 10"]);
  const out=[]; g.forEach(x=>OWN_WARM[x].forEach(t=>{ if(!out.includes(t)) out.push(t); }));
  return out.slice(0,6);
}
const ownMuscles = groups => (groups||[]).flatMap(g=>(OWN_GROUPS.find(x=>x[0]===g)||[0,[]])[1]);
function ownLevels(w){
  const done=(w.sets||[]).some(s=>s.done)||(w.exList||[]).length;
  if(done) return plannedLevels(w);
  const o={}; ownMuscles(w.plan).forEach(m=>o[m]=.3); return o;
}
/* a few good first picks for the planned groups, from your program and what you've done before */
function ownSuggest(w,n=6){
  const mus=new Set(ownMuscles(w.plan)); if(!mus.size) return [];
  const have=new Set(sessionDay(w).ex), g=availSet(), seen=new Set(doneWorkouts().flatMap(x=>(x.sets||[]).filter(s=>s.done).map(s=>s.ex)));
  return Object.keys(EX).filter(k=>{ const e=EX[k]; return !e.placeholder&&!have.has(k)&&e.m.some(m=>mus.has(m))&&exOK(k,g)&&(atHome()?e.home||e.inc===0:!e.home); })
    .sort((a,b)=>(seen.has(b)-seen.has(a))||((EX[b].lib?1:0)-(EX[a].lib?1:0))).slice(0,n);
}
function ownCard(can){
  const sel=new Set(S.ownGroups||S.settings?.ownGroups||[]), rc=recovery().mus;
  const tiredG=new Set(OWN_GROUPS.filter(([g,ms])=>ms.filter(m=>!["lower_back","calves","rear_delts"].includes(m)||ms.length===1).some(m=>rc[m]?.f>=REC_ON)).map(([g])=>g));
  const freshG=OWN_GROUPS.map(([g])=>g).filter(g=>!tiredG.has(g));
  return `<details class="card owncard homefold" data-keep="own" ${S.folds?.own?"open":""}><summary><span class="tt"><b>My own workout</b><small class="muted">${sel.size?esc([...sel].join(" + ")):"Pick exercises as you go"}</small></span><span class="chev">›</span></summary>
    <p class="small muted" style="margin:0">Start empty and add each exercise as you do it. What are you planning to train?</p>
    <div class="mchips">${OWN_GROUPS.map(([g,ms])=>`<button class="mchip ${sel.has(g)?"on":""} ${tiredG.has(g)?"tired":""}" data-act="own-g" data-g="${g}" aria-pressed="${sel.has(g)}">${g}</button>`).join("")}</div>
    ${tiredG.size?`<p class="tiny muted" style="margin:0"><b class="tired-dot"></b> Still recovering: ${esc([...tiredG].join(", "))}. ${freshG.length?`Fresh today: ${esc(freshG.join(", "))}.`:""}</p>`:""}
    <button class="btn block ${sel.size?"primary":""}" data-act="own-start" ${can?"":"disabled"}>${sel.size?`Start · ${[...sel].join(" + ")}`:"Start without a plan"}</button></details>`;
}

/* ---------- inside one workout: same blue → green → red scale, judged per session ----------
   Roughly 2–5 sets per muscle in one workout while easing back in (3–8 when building) is the useful range;
   past that, extra sets add tiredness more than results. */
function sessionBand(){ const ph=phaseFor(currentWeek()); return ph.key==="build"?{lo:3,hi:8,ph}:{lo:2,hi:5,ph}; }
function sessionCounts(w){ const c={}; (w.sets||[]).filter(s=>s.done).forEach(s=>{ const e=EX[s.ex]; if(!e) return; e.m.forEach(m=>c[m]=(c[m]||0)+1); e.s.forEach(m=>c[m]=(c[m]||0)+.5); }); return c; }
function sessionKind(n,b){ return n<b.lo*.5?"light":n<b.lo?"building":n<=b.hi?"good":n<=b.hi*1.35?"high":"over"; }
function sessionGrad(w,withPlan){
  const b=sessionBand(), c=sessionCounts(w), lv={};
  Object.entries(c).forEach(([m,n])=>{ if(n>0){ const k=sessionKind(n,b); lv[m]={col:loadColor(n,b),rank:RANK[k]}; } });
  if(withPlan) sessionDay(w).ex.forEach(id=>{ const e=EX[id]; if(!e) return; [...e.m,...e.s].forEach(m=>{ if(!lv[m]) lv[m]="plan"; }); });
  return lv;
}
function sessionKey(plan){
  const b=sessionBand();
  return `<div class="loadkey"><div class="loadbar" style="background:linear-gradient(90deg,${loadColor(b.lo*.2,b)},${loadColor(b.lo*.8,b)},${loadColor((b.lo+b.hi)/2,b)},${loadColor(b.hi*1.25,b)},${loadColor(b.hi*2,b)})"></div>
    <div class="loadlbl"><span>A little</span><span>Right amount</span><span>Too much</span></div>${plan?`<div class="heatkey" style="margin-top:4px"><span><i style="background:var(--m-plan)"></i>Still to do</span></div>`:""}</div>`;
}
/* one plain line: which muscles have had enough today */
function sessionLine(w){
  const b=sessionBand(), c=sessionCounts(w), by={good:[],high:[],over:[]};
  Object.entries(c).forEach(([m,n])=>{ const k=sessionKind(n,b); if(by[k]) by[k].push(m); });
  const out=[];
  if(by.over.length) out.push(`<b style="color:#E5484D">Too much:</b> ${esc(mNames(by.over))}. More sets now mostly add fatigue.`);
  if(by.high.length) out.push(`<b style="color:#C98500">Plenty:</b> ${esc(mNames(by.high))}.`);
  if(by.good.length) out.push(`<b style="color:#12A365">Right amount:</b> ${esc(mNames(by.good))}.`);
  return out.length?`<p class="small" style="margin:6px 0 0">${out.join(" ")}</p>`:"";
}

/* ---------- soreness check-in ----------
   Saved on the workout as sore:{muscle:1|2} (1 = a bit, 2 = very). Sore muscles count as still recovering,
   so the next planned workout gives them a set less, and the brief says why. */
const SORE_TXT=["","A bit sore","Very sore"];
function soreRecent(hours=72){
  const now=Date.now(), out={};
  doneWorkouts().forEach(w=>{ const t=Date.parse(w.soreAt||""); if(!w.sore||!isFinite(t)||now-t>hours*36e5) return; Object.entries(w.sore).forEach(([m,l])=>{ if(l>0&&(!out[m]||l>out[m].l)) out[m]={l,at:t}; }); });
  return out;
}
const soreMuscles = w => { const c=sessionCounts(w); return Object.keys(MUSCLES).filter(m=>c[m]>=1); };
function soreChips(w,draft){
  const cur=draft||w.sore||{};
  return `<div class="mchips sorechips">${soreMuscles(w).map(m=>{ const l=cur[m]||0; return `<button class="mchip sore-${l}" data-act="sore-t" data-id="${esc(w.id)}" data-m="${m}">${esc(MUSCLES[m].n)}${l?` · ${l===2?"very":"a bit"}`:""}</button>`; }).join("")}</div>`;
}
/* Home card: shows for 2 days after a workout until answered */
function soreCard(){
  const now=Date.now();
  const w=doneWorkouts().find(x=>{ const t=Date.parse(x.finishedAt||""); return isFinite(t)&&now-t<48*36e5&&now-t>2*36e5; });
  if(!w||!soreMuscles(w).length) return "";
  const t=Date.parse(w.finishedAt), when=new Date(t).toDateString()===new Date().toDateString()?"earlier today":"yesterday";
  const asked=w.soreAt&&now-Date.parse(w.soreAt)<12*36e5;
  if(asked&&!S.soreOpen) return "";
  const draft=S.soreDraft?.[w.id];
  return `<section class="card sorecard"><div class="eyebrow">Check-in</div><h3>Anything sore from ${esc(when)}'s workout?</h3>
    <p class="small muted" style="margin:0">Tap once for a bit sore, twice for very sore. Sore muscles get a lighter next session.</p>
    ${soreChips(w,draft)}
    <div class="row"><button class="btn primary" data-act="sore-save" data-id="${esc(w.id)}">Save</button><button class="btn" data-act="sore-none" data-id="${esc(w.id)}">Nothing's sore</button></div></section>`;
}
async function saveSore(id,sore){
  const w=S.workouts.find(x=>x.id===id); if(!w) return;
  const clean=Object.fromEntries(Object.entries(sore||{}).filter(([,l])=>l>0));
  const upd={...w,sore:clean,soreAt:new Date().toISOString()};
  const {id:_,...body}=upd;
  try{ await Store.put("workouts",id,body); S.workouts=S.workouts.map(x=>x.id===id?upd:x); if(S.soreDraft) delete S.soreDraft[id]; S.soreOpen=false; render(); if(S.detailId===id) workoutDetail(id);
    toast(Object.keys(clean).length?"Saved. Next session goes easier on "+mNames(Object.keys(clean)).toLowerCase():"Saved. All good"); }
  catch(e){ toast("Couldn't save. Try again."); }
}

/* =====================================================================================
   LEARNING LAYER: reads your history and adjusts. Everything here is plain rules on your
   own data (no AI), and every change it makes is explained in the before-you-start brief.
   ===================================================================================== */

/* time off: days since the last finished workout */
function daysOff(){ const w=doneWorkouts().find(x=>x.id!==S.active?.id); if(!w) return null; return Math.max(0,daysBetween(w.date,todayISO())); }
/* sessions finished since coming back from a break of 10+ days (to ease in over 1–2 sessions) */
function returnState(){
  const ws=doneWorkouts().filter(x=>x.id!==S.active?.id).slice().reverse(); /* oldest first */
  const off=daysOff(); if(off===null) return null;
  if(off>=10) return {off,since:0,factor:off>=21?.85:.9,sessions:off>=21?2:1};
  /* already back: find the last 10+ day gap and count sessions after it */
  for(let i=ws.length-1;i>0;i--){ const gap=daysBetween(ws[i-1].date,ws[i].date); if(gap>=10){ const since=ws.length-i; const sessions=gap>=21?2:1; return since<sessions?{off:gap,since,factor:gap>=21?.9:1,sessions}:null; } }
  return null;
}
/* your own effort scale, per exercise: how your Easy / Good / Tough taps trend at a weight */
function feelTrend(id,n=3){
  const out=[]; for(const w of doneWorkouts()){ if(w.id===S.active?.id) continue; const ss=(w.sets||[]).filter(s=>s.ex===id&&s.done); if(ss.length) out.push(ss); if(out.length>=n) break; }
  const all=out.flat(), f=k=>all.filter(s=>s.feel===k).length;
  return {sessions:out, easy:f("easy"), good:f("good"), tough:f("tough"), n:all.length};
}
/* too heavy: mostly Tough lately AND the latest session had a set under the bottom of the rep range.
   Tough with reps in range is good, hard work and is left alone (he trains close to the limit on purpose). */
function tooHeavy(id){
  const e=EX[id]; if(!e||e.inc===0) return false; const ft=feelTrend(id,2);
  return ft.n>=4&&ft.tough/ft.n>=.5&&(ft.sessions[0]||[]).some(s=>(+s.r||0)<e.r[0]);
}
/* stalled: 3 sessions in a row with the same top weight and no more reps per set */
function stalled(id){
  const e=EX[id]; if(!e||e.inc===0) return false;
  const t=feelTrend(id,3).sessions; if(t.length<3) return false; if(targetFor(id).up) return false; /* hit the top last time: weight goes up, not stuck */
  /* average reps per set at the top weight: comparing totals called it a stall whenever the latest session simply had fewer sets */
  const top=ss=>Math.max(...ss.map(s=>+s.w||0)), reps=ss=>{ const at=ss.filter(s=>(+s.w||0)===top(ss)); return at.reduce((a,s)=>a+(+s.r||0),0)/Math.max(1,at.length); };
  return t.every(ss=>top(ss)===top(t[0])) && reps(t[0])<=reps(t[2]);
}
/* whole-session feel: your last 2–3 "how was it overall" answers */
function sessionFeelTrend(){
  const r=doneWorkouts().filter(w=>w.rpe).slice(0,3).map(w=>w.rpe);
  if(r.length>=2&&r.slice(0,2).every(v=>v>=9)) return "hard";
  if(r.length>=3&&r.every(v=>v<=4)) return "easy";
  return null;
}
/* soreness pattern: for each exercise, how often the muscles it works were reported sore after */
function sorePattern(){
  const by={};
  doneWorkouts().forEach(w=>{ if(!w.soreAt) return; const sore=w.sore||{}; const ids=[...new Set((w.sets||[]).filter(s=>s.done).map(s=>s.ex))];
    ids.forEach(id=>{ const e=EX[id]; if(!e) return; const hit=e.m.some(m=>sore[m]>0); (by[id]=by[id]||{n:0,sore:0}); by[id].n++; if(hit) by[id].sore++; }); });
  return by;
}
/* readiness from Apple Health: short sleep or a raised resting heart rate */
function lowReadiness(){ try{ const r=readiness(); return r&&r.k==="easy"?r:null; }catch(e){ return null; } }

/* the rules, applied to a planned session's sets and weights */
function learnAdjust(ids,baseSets){
  const notes=[], sets={...baseSets}, wf={}, ph=phaseFor(currentWeek()), why={}, tag=(id,t)=>{ (why[id]=why[id]||[]).push(t); };
  const ret=returnState();
  if(ret){ ids.forEach(id=>{ sets[id]=Math.max(Math.min(2,sets[id]),sets[id]-1); if(ret.factor<1) wf[id]=ret.factor; tag(id,`Easing back in after ${ret.off} days off.`); });
    notes.push({k:"return",t:`<b>Welcome back.</b> ${ret.since?`Session ${ret.since+1} of ${ret.sessions}`:`${ret.off} days off`}, so one set less on everything${ret.factor<1?` and weights about ${Math.round((1-ret.factor)*100)}% lighter`:""}. Your body keeps most of its strength, this just lets the joints catch up.`}); }
  const lastW=doneWorkouts().find(x=>x.id!==S.active?.id), gapH=lastW?(Date.now()-setTimeMs(lastW))/36e5:null;
  if(!ret&&gapH!=null&&gapH<30){ const rc=recovery().mus, tired=Object.keys(rc).filter(m=>rc[m].f>=REC_ON&&ids.some(id=>EX[id]?.m.includes(m)));
    notes.push({k:"b2b",t:`<b>Back-to-back day.</b> ${tired.length?`${esc(mNames(tired.slice(0,4)))} ${tired.length===1?"is":"are"} still recovering from last time, so ${tired.length===1?"it gets":"they get"} fewer sets. The fresh muscles carry today.`:"Nothing you're training today is still recovering, so it runs as planned."}`}); }
  const sf=sessionFeelTrend();
  /* trims never take an exercise below 2 sets, so they land on the last two lifts that have 3+ */
  const trimTail=()=>ids.filter(id=>sets[id]>2).slice(-2), trimNames=t=>t.length?esc(t.map(id=>EX[id].n).join(" and ")):"";
  if(!ret&&sf==="hard"){ const tail=trimTail(); tail.forEach(id=>{ sets[id]--; tag(id,"Your last two sessions felt brutal."); }); notes.push({k:"hard",t:`<b>Last two sessions felt brutal.</b> ${tail.length?`One set less on ${trimNames(tail)} today.`:"Stop each set at Good today."}`}); }
  if(!ret&&sf==="easy"&&ph.key!=="deload"){ ids.slice(0,2).forEach(id=>sets[id]=Math.min(5,sets[id]+1)); notes.push({k:"easy",t:`<b>Your last three sessions felt easy.</b> One extra set on the first two exercises.`}); }
  const rd=lowReadiness();
  if(rd&&!ret){ const tail=trimTail(); tail.forEach(id=>{ sets[id]--; tag(id,"Your watch shows low recovery today."); }); notes.push({k:"ready",t:`<b>Recovery looks low</b>${rd.sleep!=null&&rd.sleep<6?` (${(+rd.sleep).toFixed(1)} h sleep)`:""}${rd.delta!=null&&rd.delta>=5?` (resting heart rate +${Math.round(rd.delta)})`:""}. ${tail.length?`One set less on ${trimNames(tail)}; `:""}stop sets at Good.`}); }
  ids.forEach(id=>{ const e=EX[id]; if(!e||e.inc===0) return; const ft=feelTrend(id,2);
    if(tooHeavy(id)&&!ret){ wf[id]=Math.min(wf[id]||1,.92); tag(id,"Reps fell under the range last time."); notes.push({k:"tough",id,t:`<b>${esc(e.n)}:</b> reps fell under ${e.r[0]} last time and most sets felt tough, so about 8% lighter today to rebuild reps.`}); }
    else if(stalled(id)&&!ret){ wf[id]=Math.min(wf[id]||1,.9); tag(id,"Stuck at the same weight for three sessions; a small drop helps you build past it."); notes.push({k:"stall",id,t:`<b>${esc(e.n)} has stalled</b> for three sessions. Dropping about 10% and building back up usually breaks it. If it stalls again, try a swap.`}); }
  });
  return {sets,wf,notes,why};
}
/* lighten by a factor, always at least one weight step, never below one step */
const applyWf=(id,w,f)=>{ if(!(f<1)||!(+w>0)) return w; const st=wStep(id); return +Math.max(st,Math.min(Math.round(+w*f/st)*st,+w-st)).toFixed(2); };

/* ---------- the plan, in plain words (Progress) ----------
   Where he is in the cycle, what he's building towards, and what the app is changing next time and why. */
/* planCard(true) returns just the goals, for Progress → Lifts */
const goalsCard = () => planCard(true);
function planCard(goalsOnly){
  const n=currentWeek(), ph=phaseFor(n), rows=[];
  let where, bar=0, next;
  if(ph.key==="ease"){ where=`Workout ${n+1} of 4 easing in`; bar=n/4; next="Then building: 3 sets on the main lifts, sets end 1–3 reps from failure, weights climb."; }
  else if(ph.key==="build"){ const k=(n-4)%16; where=`Building · workout ${k+1} of 14`; bar=k/14; next=`${14-k} more building ${14-k===1?"workout":"workouts"}, then 2 lighter ones so your joints catch up. Trainers call that a deload.`; }
  else { const k=(n-4)%16-13; where=`Lighter workout ${k} of 2`; bar=1; next="Then a fresh building block, starting from where you left off."; }
  /* the lifts he's doing most, with the next step and a goal for this block */
  const cnt={}; doneWorkouts().slice(0,8).forEach(w=>new Set((w.sets||[]).filter(s=>s.done).map(s=>s.ex)).forEach(id=>{ if(EX[id]) cnt[id]=(cnt[id]||0)+1; }));
  const ids=Object.keys(cnt).sort((a,b)=>(cnt[b]-cnt[a])||((EX[b].inc>0)-(EX[a].inc>0))).filter(id=>EX[id].inc>0||EX[id].timed||cnt[id]>=2).slice(0,4);
  const goals=ids.map(id=>{ const e=EX[id], last=lastSetsFor(id); if(!last) return ""; const t=targetFor(id), u=e.timed?"s":"";
    const top=last.sets.reduce((a,s)=>(e.inc===0?+s.r>+a.r:(+s.w>+a.w||(+s.w===+a.w&&+s.r>+a.r)))?s:a,last.sets[0]);
    const now=e.inc===0?`${top.r}${e.timed?"s":" reps"}`:`${fmtKg(top.w)} kg × ${top.r}`;
    const left=ph.key==="build"?14-((n-4)%16):ph.key==="ease"?18-n:16;
    const steps=Math.max(1,Math.min(3,Math.floor(left/(cnt[id]>=4?6:10)))); /* each lift comes round about every other workout; weight steps up about every third time */
    const goal=e.inc===0?`${e.timed?snapR(e,Math.max(+top.r,e.r[1])+5*steps):Math.max(+top.r,e.r[1])+2*steps}${e.timed?"s":" reps"}`:`${fmtKg(+(+(+top.w)+steps*wStep(id)).toFixed(2))} kg × ${e.r[1]}`;
    return `<li><span class="tt"><b>${esc(e.n)}</b><small class="muted">Now ${esc(now)}</small></span><span class="goal">${esc(goal)}</span></li>`; }).filter(Boolean).join("");
  if(goalsOnly) return goals?`<section class="card plancard"><h3>Goals for this block</h3><p class="small muted" style="margin:0 0 8px">Where each lift is heading by the end of this stretch of workouts.</p><ul class="goals">${goals}</ul></section>`:"";
  /* next workout's changes */
  const changes=[];
  { try{ const day=nextDay(), res=resolveDay(day), adj=planAdjust(day,res,ph), adjBy=Object.fromEntries(adj.map(a=>[a.ex,a.to]));
    const l=learnAdjust(res.ex,Object.fromEntries(res.ex.map((id,i)=>[id,adjBy[id]??setsFor(day,day.ex[i],ph)])));
    l.notes.forEach(x=>changes.push(`<li>${x.t}</li>`)); changes.push(...adjustLines(adj));
    const ups=res.ex.filter(id=>targetFor(id).up); if(ups.length) changes.push(`<li><b>Weight goes up:</b> ${esc(ups.map(id=>EX[id].n).join(", "))}. <span class="muted">You hit the top of the range last time.</span></li>`);
  }catch(e){} }
  const rc=recovery(), tired=Object.entries(rc.mus).filter(([,r])=>r.f>=REC_ON).sort((a,b)=>b[1].f-a[1].f);
  const pace=Object.entries(rc.pace);
  return `<section class="card plancard"><div class="eyebrow">Your plan</div><h3>${esc(where)}</h3>
    <div class="pbar"><i style="width:${Math.round(bar*100)}%"></i></div>
    <p class="small muted" style="margin:6px 0 0">${esc(next)}</p>
    ${goals?`<button class="link" data-act="prog-tab" data-v="lifts" style="padding-left:0">See your goals in Lifts</button>`:""}
    <details class="acc"><summary>Recovery: ${tired.length?`${tired.length} ${tired.length===1?"muscle":"muscles"} still tired`:"everything is fresh"}</summary>
    ${tired.length?`<ul class="recov">${tired.slice(0,5).map(([m,r])=>`<li><i style="width:${Math.round(r.f*100)}%"></i><span>${esc(recWhy(m,r))}</span></li>`).join("")}</ul>`:`<p class="small muted" style="margin:0">Everything is fresh.</p>`}
    ${pace.length?(()=>{ const sl=pace.filter(([,v])=>v.k==="slow").map(([m])=>m), fa=pace.filter(([,v])=>v.k==="fast").map(([m])=>m);
      return `<p class="tiny muted" style="margin:6px 0 0">Learned from your check-ins: ${sl.length?`${esc(mNames(sl))} ${sl.length===1?"tends":"tend"} to stay sore, so ${sl.length===1?"it gets":"they get"} more time between sessions. `:""}${fa.length?`${esc(fa.length>3?fa.slice(0,3).map((m,i)=>i?MUSCLES[m].n.toLowerCase():MUSCLES[m].n).join(", ")+` and ${fa.length-3} more`:mNames(fa))} bounce back quickly, so a bit less.`:""}</p>`; })():""}
    </details>
    <details class="acc"><summary>Next workout: ${changes.length?`${changes.length} ${changes.length===1?"change":"changes"}`:"runs as planned"}</summary>
    ${changes.length?`<ul class="chg">${changes.join("")}</ul>`:`<p class="small muted" style="margin:0">Nothing changed.</p>`}</details>
  </section>`;
}

/* ---------- is my progress on track? (Progress) ----------
   Per lift, from his own log: the last few sessions' top weight, reps at it, and how it felt.
   Too fast = weight went up and reps fell under the range.
   Too slow = past the top of the range, or mostly Easy, without the weight moving.
   Good = estimated strength (e1RM) rising. For someone coming back, about 1–3% a week is a healthy pace. */
function liftPace(id){
  const e=EX[id]; if(!e||e.inc===0) return null;
  const ss=[]; for(const w of doneWorkouts()){ const s=(w.sets||[]).filter(x=>x.ex===id&&x.done&&+x.w>0); if(s.length) ss.push({date:w.date,s}); if(ss.length>=6) break; }
  if(ss.length<2) return null;
  const info=x=>{ const top=Math.max(...x.s.map(s=>+s.w)), at=x.s.filter(s=>+s.w===top), f=k=>x.s.filter(s=>s.feel===k).length/x.s.length;
    return {top,minR:Math.min(...at.map(s=>+s.r||0)),best:Math.max(...x.s.map(s=>e1rm(+s.w,+s.r))),tough:f("tough"),easy:f("easy"),date:x.date}; };
  const L=info(ss[0]), P=info(ss[1]), F=info(ss.at(-1)), days=Math.max(7,daysBetween(F.date,L.date)), wk=days/7;
  const gain=F.best?(L.best-F.best)/F.best:0, perWk=gain/wk, kg=v=>fmtKg(v)+" kg";
  const pct=v=>`${v>0?"+":""}${Math.round(v*100)}%`;
  if(L.top>P.top&&L.minR<e.r[0]) return {k:"fast",tag:"Slow down",t:`Went up to ${kg(L.top)} and reps dropped to ${L.minR}, under the ${e.r[0]}–${e.r[1]} range. Stay at ${kg(L.top)} until every set is back in the range.`};
  if(L.top===P.top&&(L.minR>e.r[1]+1||(L.easy>=.6&&P.easy>=.6))) return {k:"slow",tag:"Go heavier",t:`${L.minR>e.r[1]+1?`${L.minR}+ reps is past the top of the ${e.r[0]}–${e.r[1]} range`:"Most sets felt Easy two times running"} at ${kg(L.top)}. Next time try ${kg(+(L.top+wStep(id)).toFixed(2))}.`};
  if(stalled(id)) return {k:"stuck",tag:"Stuck",t:`Same weight and reps for three sessions. The app drops it about 10% next time so you can build past it.`};
  if(perWk>=.005) return {k:"good",tag:"Good pace",t:`${pct(gain)} in ${Math.round(wk)>1?Math.round(wk)+" weeks":"a week"}${perWk>.04?". Fast, which is normal when you're coming back":""}.`};
  return {k:"steady",tag:"Building",t:`Holding at ${kg(L.top)}. Adding a rep at the same weight is progress too; when every set hits ${e.r[1]}, the weight goes up.`};
}
function paceCard(){
  const cnt={}; doneWorkouts().slice(0,10).forEach(w=>new Set((w.sets||[]).filter(s=>s.done).map(s=>s.ex)).forEach(id=>{ if(EX[id]?.inc>0) cnt[id]=(cnt[id]||0)+1; }));
  const rows=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]).map(id=>[id,liftPace(id)]).filter(([,p])=>p).slice(0,6);
  if(!rows.length) return "";
  return `<section class="card pacecard"><div class="eyebrow">Progress check</div><h3>Am I going up at the right speed?</h3>
    <ul class="pace">${rows.map(([id,p])=>`<li><div class="spread"><b>${esc(EX[id].n)}</b><span class="ptag p-${p.k}">${p.tag}</span></div><span class="small muted">${esc(p.t)}</span></li>`).join("")}</ul>
    <details class="acc"><summary>How the rule works</summary><p class="small">Stay at a weight until every set hits the top of the range, then go up one step and the reps drop back. Trainers call it double progression. Too fast shows up as reps falling under the range; too slow as sets that feel Easy.</p></details></section>`;
}

/* what the app has learned, in plain words, for the Progress tab */
function learnedCard(){
  const ws=doneWorkouts(); if(ws.length<1) return "";
  const rows=[];
  const off=daysOff(), ret=returnState();
  if(ret) rows.push(`<li><b>Easing back in</b> after ${ret.off} days off: one set less${ret.factor<1?" and lighter weights":""} for ${ret.sessions===2?"two sessions":"one session"}.</li>`);
  else if(off!==null) rows.push(`<li><b>Last workout ${off===0?"today":off===1?"yesterday":off+" days ago"}.</b> Breaks of 10+ days trigger an easier first session back.</li>`);
  const sf=sessionFeelTrend(); if(sf) rows.push(`<li><b>Session feel:</b> recent workouts felt ${sf==="hard"?"brutal, so the next one is trimmed":"easy, so the next one adds a little"}.</li>`);
  const ids=[...new Set(ws.slice(0,8).flatMap(w=>(w.sets||[]).filter(s=>s.done).map(s=>s.ex)))].filter(id=>EX[id]);
  const tough0=new Set(ids.filter(tooHeavy));
  const st=ids.filter(id=>stalled(id)&&!tough0.has(id)); if(st.length) rows.push(`<li><b>Stalled:</b> ${esc(st.map(id=>EX[id].n).join(", "))}. Next time drops ~10% to rebuild.</li>`);
  const tough=ids.filter(tooHeavy); if(tough.length) rows.push(`<li><b>Too heavy for now:</b> ${esc(tough.map(id=>EX[id].n).join(", "))}. Reps fell under the range, so the weight eases about 8% to rebuild them.</li>`);
  const hard=ids.filter(id=>{ const f=feelTrend(id,2); return !tooHeavy(id)&&f.n>=4&&f.tough/f.n>=.7; }); if(hard.length) rows.push(`<li><b>You're going all-out on:</b> ${esc(hard.map(id=>EX[id].n).join(", "))}. Reps are holding, so the weight stays. Leave 1 or 2 on the early sets and you'll get more reps on the last.</li>`);
  const easy=ids.filter(id=>{ const f=feelTrend(id,2); return f.n>=4&&f.easy/f.n>=.6; }); if(easy.length) rows.push(`<li><b>Feels easy for you:</b> ${esc(easy.map(id=>EX[id].n).join(", "))}. Weight goes up faster here.</li>`);
  const sp=sorePattern(), soreEx=Object.entries(sp).filter(([id,v])=>v.n>=2&&v.sore/v.n>=.5&&EX[id]).map(([id])=>EX[id].n);
  if(soreEx.length) rows.push(`<li><b>Often leaves you sore:</b> ${esc(soreEx.slice(0,4).join(", "))}. Normal for newer moves; it usually fades in 2–3 weeks.</li>`);
  const rd=lowReadiness(); if(rd) rows.push(`<li><b>Today's recovery looks low</b> from Apple Health: the plan trims the last two exercises.</li>`);
  if(!rows.length) rows.push(`<li>Nothing unusual yet. Log a few more sessions, tap Easy / Good / Tough honestly, and use the soreness check-in. Patterns show up after about two weeks.</li>`);
  return `<section class="card learned"><div class="eyebrow">Learning from your log</div><h3>What the app has noticed</h3><ul>${rows.join("")}</ul>
    <button class="btn block" data-act="month-report">Monthly summary for an AI ↗</button></section>`;
}

/* ---------- monthly summary, written for an AI (Claude, ChatGPT) to analyse ---------- */
function monthKey(d){ return d.slice(0,7); }
function monthReport(mk){
  const all=doneWorkouts().slice().reverse(), ws=all.filter(w=>monthKey(w.date)===mk);
  const [y,m]=mk.split("-").map(Number), label=new Date(y,m-1,1).toLocaleDateString("en-GB",{month:"long",year:"numeric"});
  const L=[];
  L.push(`# Clear Reps · monthly training summary · ${label}`,"");
  L.push(`I'm Danny. I'm getting back into the gym after time off, train two to four times a week (often with a personal trainer who picks exercises on the day), and want clarity, steady progress and no injuries. Please analyse this month: what went well, what's lagging or unbalanced, any signs of overdoing it, and 3–5 specific changes for next month (exercises, sets, weights, rest days). Keep it simple and practical.`,"");
  L.push(`## Program`,`- Plan: a round of four full-body workouts done in order whenever I train (two workouts alternating: leg lift + push + pull at 3 sets, a second leg move and paired finishers at 2 sets; push and pull are supersetted), plus "My own" sessions built on the day.`,`- Phases, counted in workouts: first 4 ease in (2 sets, 3–4 reps in reserve), then build (1–2 in reserve on early sets, last set pushed), with 2 lighter workouts after every 14.`,`- Current: ${currentWeek()} workouts done in total, ${phaseFor(currentWeek()).name}.`,`- Weights: dumbbell weights are per dumbbell. Feel per set: Easy (4+ reps left) / Good (2–3 left) / Tough (barely).`,"");
  if(!ws.length){ L.push("No workouts logged this month."); return L.join("\n"); }
  /* attendance */
  const days=ws.map(w=>w.date), gaps=[]; for(let i=1;i<all.length;i++){ const g=daysBetween(all[i-1].date,all[i].date); if(g>=7&&monthKey(all[i].date)===mk) gaps.push(`${g} days before ${all[i].date}`); }
  const weeks={}; ws.forEach(w=>{ const d=new Date(w.date+"T12:00:00"); const mon=new Date(d); mon.setDate(d.getDate()-d.getDay()); const k=mon.toISOString().slice(0,10); weeks[k]=(weeks[k]||0)+1; });
  const totalSets=ws.reduce((a,w)=>a+(w.sets||[]).filter(s=>s.done).length,0), mins=ws.map(w=>w.durationMin).filter(Boolean);
  L.push(`## Attendance`,`- Workouts: ${ws.length} (${ws.filter(w=>w.where==="home").length} at home). Total sets: ${totalSets}. Average length: ${mins.length?Math.round(mins.reduce((a,b)=>a+b,0)/mins.length)+" min":"n/a"}.`,`- Per week (week starting): ${Object.entries(weeks).map(([k,v])=>`${k}: ${v}`).join(" · ")}`,`- Breaks of a week or more: ${gaps.length?gaps.join("; "):"none"}`,"");
  /* muscle volume */
  const cnt={}; ws.forEach(w=>(w.sets||[]).filter(s=>s.done).forEach(s=>{ const e=EX[s.ex]; if(!e) return; e.m.forEach(x=>cnt[x]=(cnt[x]||0)+1); e.s.forEach(x=>cnt[x]=(cnt[x]||0)+.5); }));
  const nW=Math.max(1,Object.keys(weeks).length);
  L.push(`## Sets per muscle (helpers count half)`,`| Muscle | Total | Per week |`,`|---|---|---|`,...Object.keys(MUSCLES).map(k=>`| ${MUSCLES[k].n} | ${+(cnt[k]||0).toFixed(1)} | ${+((cnt[k]||0)/nW).toFixed(1)} |`),"");
  /* exercise progress */
  const ids=[...new Set(ws.flatMap(w=>(w.sets||[]).filter(s=>s.done).map(s=>s.ex)))].filter(id=>EX[id]);
  L.push(`## Exercise progress this month`,`| Exercise | Sessions | First (best set) | Last (best set) | Est. 1RM change | Feel E/G/T | Note |`,`|---|---|---|---|---|---|---|`);
  ids.forEach(id=>{ const e=EX[id], ses=ws.map(w=>(w.sets||[]).filter(s=>s.ex===id&&s.done)).filter(x=>x.length);
    const best=ss=>ss.reduce((a,s)=>e1rm(+s.w||0,+s.r||0)>e1rm(+a.w||0,+a.r||0)?s:a,ss[0]), fmt=s=>e.inc===0?`${s.r}${e.timed?"s":" reps"}`:`${fmtKg(s.w)} kg × ${s.r}`;
    const b0=best(ses[0]), b1=best(ses.at(-1)), r0=e1rm(+b0.w||0,+b0.r||0), r1=e1rm(+b1.w||0,+b1.r||0);
    const fl=ses.flat(), f=k=>fl.filter(s=>s.feel===k).length;
    L.push(`| ${e.n} | ${ses.length} | ${fmt(b0)} | ${fmt(b1)} | ${r0&&r1?(r1>=r0?"+":"")+Math.round((r1/r0-1)*100)+"%":"n/a"} | ${f("easy")}/${f("good")}/${f("tough")} | ${stalled(id)?"stalled":""} |`); });
  L.push("");
  /* sessions log */
  L.push(`## Session log`);
  ws.forEach(w=>{ const done=(w.sets||[]).filter(s=>s.done), by={}; done.forEach(s=>{ (by[s.ex]=by[s.ex]||[]).push(s); });
    const h=(typeof sessionHR==="function")?sessionHR(w):null;
    L.push(`- **${w.date} · ${histName(w)}**${w.durationMin?` · ${w.durationMin} min`:""}${w.rpe?` · felt ${({4:"easy",7:"just right",9:"brutal"})[w.rpe]}`:""}${h?` · HR avg ${h.avg}, peak ${h.max}`:""}`);
    Object.entries(by).forEach(([id,ss])=>{ const e=EX[id]; if(!e) return; L.push(`  - ${e.n}: ${ss.map(s=>`${e.inc===0?"":fmtKg(s.w)+"×"}${s.r}${e.timed?"s":""}${s.feel?" ("+s.feel[0].toUpperCase()+")":""}`).join(", ")}`); });
    if(w.sore&&Object.keys(w.sore).length) L.push(`  - Sore after: ${Object.entries(w.sore).map(([k,l])=>`${MUSCLES[k]?.n||k} (${l===2?"very":"a bit"})`).join(", ")}`);
    else if(w.soreAt) L.push(`  - Sore after: nothing`);
    if(w.notes) L.push(`  - Note: ${w.notes}`);
  });
  L.push("");
  /* health */
  const hd=(S.health?.days||[]).filter(d=>monthKey(d.day)===mk);
  if(hd.length){ const av=k=>{ const v=hd.map(d=>d[k]).filter(x=>x!=null).map(Number).filter(x=>k!=="sleep_hours"||(x>0&&x<=16)); /* the iPhone Shortcut sometimes sends sleep as a running total: ignore impossible nights */ return v.length?(v.reduce((a,b)=>a+b,0)/v.length):null; };
    L.push(`## Apple Health (Amazfit watch), month averages`,`- Sleep: ${av("sleep_hours")!=null?av("sleep_hours").toFixed(1)+" h":hd.some(d=>d.sleep_hours!=null)?"n/a (the watch sync is sending impossible sleep totals)":"n/a"} · Resting HR: ${av("resting_hr")!=null?Math.round(av("resting_hr")):"n/a"} · Steps: ${av("steps")!=null?Math.round(av("steps")).toLocaleString("en-US"):"n/a"}`,""); }
  /* body check-ins */
  const ck=(S.checkins||[]).filter(c=>monthKey(c.date)===mk);
  if(ck.length) L.push(`## Body check-ins`,...ck.map(c=>`- ${c.date}: ${[c.weight&&c.weight+" kg",c.waist&&"waist "+c.waist+" cm",c.arm&&"arm "+c.arm+" cm"].filter(Boolean).join(", ")||"photo only"}`),"");
  L.push(`_Exported from Clear Reps on ${todayISO()}._`);
  return L.join("\n");
}
function monthSheet(mk){
  const months=[...new Set(doneWorkouts().map(w=>monthKey(w.date)))].sort().reverse();
  mk=mk||S.reportMonth||months[0]||todayISO().slice(0,7); S.reportMonth=mk;
  const txt=monthReport(mk); S.reportText=txt;
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Monthly summary</div><h2>Send it to an AI</h2><p class="small muted">A plain-text summary of the month with a question at the top. Copy it into Claude or ChatGPT, or share it as a file, and ask for changes for next month.</p></div>
    ${months.length>1?`<div class="mchips">${months.slice(0,6).map(x=>`<button class="mchip ${x===mk?"on":""}" data-act="month-pick" data-m="${x}">${new Date(x+"-01T12:00:00").toLocaleDateString(undefined,{month:"short",year:"numeric"})}</button>`).join("")}</div>`:""}
    <div class="row"><button class="btn primary" data-act="month-copy">Copy text</button><button class="btn" data-act="month-share">Share file</button></div>
    <pre class="report">${esc(txt)}</pre>
    <button class="btn ghost block" data-act="close-sheet">Close</button></div>`);
}
async function monthCopy(){ try{ await navigator.clipboard.writeText(S.reportText||""); toast("Copied. Paste it into Claude or ChatGPT"); }catch(e){ toast("Couldn't copy. Try Share file"); } }
async function monthShare(){
  const name=`clear-reps-${S.reportMonth||"month"}.md`, file=new File([S.reportText||""],name,{type:"text/markdown"});
  try{ if(navigator.canShare&&navigator.canShare({files:[file]})){ await navigator.share({files:[file],title:"Clear Reps monthly summary"}); return; } }catch(e){ if(e?.name==="AbortError") return; }
  const a=document.createElement("a"); a.href=URL.createObjectURL(file); a.download=name; document.body.appendChild(a); a.click(); a.remove(); toast("Downloaded");
}

/* ---------- warm-up and stretch details ----------
   Warm-up moves: matched by the start of their text. lib = photo (Free Exercise DB), mus = muscles it wakes up,
   how = how to do it, why = what it's for. Stretch how-tos are keyed by their library id. */
const WARM_INFO=[
 [/^5 min easy cardio/i,{mus:["quads","hamstrings","calves"],how:["Bike, rower or an incline walk at a pace where you could still talk","Build up gently over the 5 minutes"],why:"Raises your heart rate and body temperature, so muscles and joints move more easily."}],
 [/^Leg swings/i,{mus:["hamstrings","glutes","quads"],how:["Hold a wall or rack for balance","Swing one leg forward and back, relaxed, a little higher each time","Then side to side across your body"],why:"Loosens the hips through their full range before squats, lunges and leg press."}],
 [/^Bodyweight squats/i,{lib:"Bodyweight_Squat",mus:["quads","glutes"],how:["Feet shoulder-width, toes slightly out","Sit down and back, chest up, as deep as is comfortable","Stand up smoothly; no rush"],why:"Rehearses the squat pattern and warms the knees and hips."}],
 [/^Glute bridges/i,{lib:"Butt_Lift_Bridge",mus:["glutes","hamstrings"],how:["Lie on your back, knees bent, feet flat","Push through your heels and lift your hips","Squeeze the glutes for a second at the top"],why:"Switches the glutes on so they do their share in leg and hip exercises."}],
 [/^Walking lunges/i,{lib:"Bodyweight_Walking_Lunge",mus:["quads","glutes"],how:["Long step forward, drop the back knee toward the floor","Push off the front foot into the next step","Stay tall; small steps are fine"],why:"Warms each leg on its own and stretches the front of the hip."}],
 [/^Arm circles/i,{lib:"Arm_Circles",mus:["shoulders","rear_delts"],how:["Arms straight out to the sides","Small circles, getting bigger","Then the other direction"],why:"Gets fluid moving in the shoulder joints before any pressing or pulling."}],
 [/^Arm swings across/i,{mus:["chest","upper_back"],how:["Open your arms wide, then swing them across your chest, alternating which is on top","Relaxed and rhythmic"],why:"Opens the chest and the back of the shoulders."}],
 [/^Band pull-aparts/i,{lib:"Band_Pull_Apart",mus:["rear_delts","upper_back"],how:["Hold a light band in front at shoulder height, arms straight","Pull it apart until it touches your chest, squeezing the shoulder blades","Return slowly. No band: pull your arms back the same way"],why:"Wakes up the upper back so your shoulders sit well for presses and rows."}],
 [/^Band shoulder pass-throughs/i,{mus:["shoulders","chest"],how:["Hold a band or towel wide, arms straight","Lift it over your head and behind you, then back","Wider grip if it pinches"],why:"Takes the shoulders through their full range before pressing."}],
 [/^(Wall or incline|Incline|Wall) push-ups/i,{lib:"Incline_Push-Up",mus:["chest","triceps","shoulders"],how:["Hands on a wall, bench or rack, body straight","Lower your chest toward your hands, then push away","Easy pace; this is practice, not a set"],why:"A light rehearsal of pressing for the chest, shoulders and arms."}],
 [/^Wrist/i,{mus:["biceps","triceps"],how:["Circle your wrists 10 each way","Add slow elbow bends if you're doing arms"],why:"Wrists and elbows take a lot of load in presses and curls."}],
 [/^Shoulder rolls/i,{mus:["upper_back","shoulders"],how:["Lift your shoulders to your ears, roll them back and down","Slow, 10 times, then forward"],why:"Loosens the upper traps and neck."}],
 [/^Light curls/i,{mus:["biceps"],how:["Very light dumbbells, or just your arms","15 easy reps, full range"],why:"Warms the elbows before arm work."}],
 [/^Cat-cow/i,{lib:"Cat_Stretch",mus:["lower_back","upper_back","abs"],how:["On hands and knees","Round your back up like a cat, then let it sag and look up","Slowly, with your breath"],why:"Moves the whole spine before rows, hinges and core work."}],
 [/^Bird dog/i,{mus:["lower_back","glutes","abs"],how:["On hands and knees, back flat","Reach one arm forward and the opposite leg back","Hold a second, switch; keep the hips level"],why:"Switches on the deep core and lower back so they protect your spine."}],
 [/^Dead bug/i,{lib:"Dead_Bug",mus:["abs"],how:["On your back, arms up, knees bent over the hips","Lower one arm and the opposite leg toward the floor","Lower back stays pressed down; switch sides"],why:"Switches on the core before you lift."}],
 [/^Dead hang/i,{mus:["lats","biceps"],how:["Hang from a pull-up bar, arms straight, feet off the floor or lightly touching","Relax and breathe for 20 seconds"],why:"Stretches the lats and decompresses the spine before back work."}],
 [/^Hip hinge/i,{mus:["hamstrings","glutes","lower_back"],how:["Hold a stick along your back: head, upper back and tailbone touch it","Push your hips back with soft knees, keep all three points on the stick","Stand up by squeezing the glutes"],why:"Teaches the hip hinge for Romanian deadlifts and rows, so your back stays flat."}],
 [/^Hip circles/i,{lib:"Standing_Hip_Circles",mus:["glutes","hamstrings"],how:["Hands on hips, feet apart","Draw big slow circles with your hips","5 each way"],why:"Loosens the hips and lower back."}],
 [/^Scapula push-ups/i,{mus:["chest","upper_back"],how:["Push-up position or against a wall, arms straight","Let your chest sink between your shoulder blades, then push it away","Arms stay straight the whole time"],why:"Gets the shoulder blades moving before pressing."}]
];
const warmInfo = t => (WARM_INFO.find(([re])=>re.test(t))||[])[1]||null;
function warmRows(items){
  const o=S.active.warm||{};
  return `<div class="warmlist">${items.map(([k,t])=>{ const inf=warmInfo(t);
    return `<div class="warmrow ${o[k]?"on":""}"><button class="tick ${o[k]?"on":""}" data-act="warm" data-k="${k}"><span class="box"></span><span>${esc(t)}</span></button>
      ${inf?`<details class="winfo"><summary>${inf.mus?.length?`Warms ${esc(inf.mus.map(m=>MUSCLES[m]?.n).filter(Boolean).join(", ").toLowerCase())}`:"How to"} <span class="chev">›</span></summary>
        <div class="winfo-in">${inf.lib?photosHTML(inf.lib,1):""}
          <ol class="steps">${inf.how.map(h=>`<li>${esc(h)}</li>`).join("")}</ol>
          ${inf.mus?.length?`<div class="stmap">${bodyFig(Object.fromEntries(inf.mus.map(m=>[m,1])))}</div>`:""}
          <p class="small muted" style="margin:0"><b>Why:</b> ${esc(inf.why)}</p>
          <a class="pill vid" href="https://www.youtube.com/results?search_query=${encodeURIComponent(t.replace(/[,×].*$/,"").trim()+" warm up how to")}" target="_blank" rel="noopener">▶ Watch a video</a></div></details>`:""}</div>`; }).join("")}</div>`;
}
const STRETCH_HOW={
 On_Your_Side_Quad_Stretch:["Lie on your side, bottom arm under your head","Bend your top knee and hold that ankle behind you","Gently push your hip forward until you feel the front of the thigh"],
 Standing_Hip_Flexors:["Step one foot well forward into a short lunge","Tuck your tailbone under and shift your weight forward","Feel it at the front of the back leg's hip; reach that arm up to add more"],
 Kneeling_Hip_Flexor:["Kneel on one knee, other foot in front","Squeeze the glute of the kneeling leg and shift forward","Keep your chest tall"],
 Seated_Floor_Hamstring_Stretch:["Sit with legs straight out","Hinge forward from the hips with a long back","Reach toward your feet only as far as you can with a flat back"],
 Standing_Toe_Touches:["Stand with soft knees","Hinge at the hips and let your upper body hang","Let your head and arms relax toward the floor"],
 Ankle_On_The_Knee:["Lie on your back, cross one ankle over the other knee","Pull the bottom leg toward your chest","Feel it deep in the glute of the crossed leg"],
 Knee_Across_The_Body:["Lie on your back, pull one knee across your body","Keep both shoulders on the floor","Feel it in the side of the glute and lower back"],
 Calf_Stretch_Hands_Against_Wall:["Hands on a wall, one foot back","Back leg straight, heel pressed to the floor","Lean in until the calf stretches; bend the knee a little to reach lower"],
 Elbows_Back:["Stand tall, hands on your lower back","Draw your elbows back toward each other","Lift your chest; feel it across the front"],
 Chest_And_Front_Of_Shoulder_Stretch:["Hold a stick or towel behind you, hands wide","Lift it gently away from your back","Chest stays up, shoulders down"],
 Shoulder_Stretch:["Bring one arm across your chest","Hold it above the elbow with the other hand","Pull gently; keep the shoulder down"],
 Side_Wrist_Pull:["Reach one arm across and down in front of you","Hold that wrist with the other hand","Pull gently down and across; tilt your head away for more"],
 Triceps_Stretch:["Reach one arm overhead and bend the elbow, hand down your back","Hold the elbow with the other hand","Ease it back gently"],
 Tricep_Side_Stretch:["Bring one bent arm across the front of your body","Press it toward you at the elbow","Feel it at the back of the upper arm"],
 Standing_Biceps_Stretch:["Clasp your hands behind your back, palms down","Straighten your arms and lift them a little","Feel it in the front of the arms and chest"],
 One_Arm_Against_Wall:["Place one forearm high on a wall or rack","Step through and lean your chest toward the floor","Feel it down the side of your back"],
 "Side-Lying_Floor_Stretch":["Lie on your side, arms reaching overhead","Let your top arm and leg lengthen away from each other","Feel it along your side"],
 Upper_Back_Stretch:["Clasp your hands in front, arms straight","Round your upper back and push your hands away","Let your head drop slightly"],
 Childs_Pose:["Kneel, sit back toward your heels","Reach your arms forward on the floor","Breathe into your back; walk your hands to one side for the lats"],
 Hug_Knees_To_Chest:["Lie on your back","Hug both knees to your chest","Rock gently side to side if it helps"],
 Cat_Stretch:["On hands and knees","Round your back up and hold","Then let it sag gently and hold"],
 Standing_Lateral_Stretch:["Stand tall, feet apart","Reach one arm up and over to the side","Keep your hips still; feel it down your side"],
 Overhead_Stretch:["Interlace your fingers above your head","Push your palms up and lengthen tall","Breathe out and reach a little higher"]
};

/* ---------- stretch swaps ----------
   Extra single-person stretches, offered only as swaps (the default picks stay as they are). */
const STRETCH_EXTRA=[
 ["All_Fours_Quad_Stretch","All-fours quad stretch","each leg",["quads"]],
 ["Intermediate_Hip_Flexor_and_Quad_Stretch","Lying quad stretch with a band","each leg",["quads"]],
 ["Leg-Up_Hamstring_Stretch","Lying hamstring stretch","each leg",["hamstrings"]],
 ["90_90_Hamstring","90/90 hamstring stretch","each leg",["hamstrings"]],
 ["Runners_Stretch","Runner's stretch","each leg",["hamstrings","calves"]],
 ["Seated_Calf_Stretch","Seated calf stretch","each leg",["calves","hamstrings"]],
 ["Calf_Stretch_Elbows_Against_Wall","Elbows-on-wall calf stretch","each leg",["calves"]],
 ["Standing_Soleus_And_Achilles_Stretch","Bent-knee calf stretch","each leg",["calves"]],
 ["Standing_Gastrocnemius_Calf_Stretch","Step calf stretch","each leg",["calves"]],
 ["Dancers_Stretch","Seated twist","each side",["glutes","lower_back"]],
 ["Chair_Lower_Back_Stretch","Seated side reach","each side",["lats","lower_back"]],
 ["Seated_Overhead_Stretch","Seated side bend","each side",["lats","abs"]],
 ["Upward_Stretch","Standing overhead reach","",["abs","lats","shoulders"]],
 ["Spinal_Stretch","Seated upper-back twist","each side",["upper_back","abs"]],
 ["Middle_Back_Stretch","Standing twist","each side",["upper_back","abs"]],
 ["Chest_Stretch_on_Stability_Ball","Chest stretch on a ball","each side",["chest","lats"]],
 ["Kneeling_Forearm_Stretch","Kneeling forearm stretch","",["biceps"]]
];
Object.assign(STRETCH_HOW,{
 All_Fours_Quad_Stretch:["On hands and knees","Reach back with one hand and hold the opposite foot","Gently pull the heel toward your glute"],
 Intermediate_Hip_Flexor_and_Quad_Stretch:["Lie face down with a band or towel around one foot","Pull the heel toward your glute over your shoulder","Keep your hips pressed down"],
 "Leg-Up_Hamstring_Stretch":["Lie on your back","Lift one leg and hold behind the thigh or calf","Straighten the knee as far as is comfortable"],
 "90_90_Hamstring":["Lie on your back, hold one thigh with the knee bent at 90°","Slowly straighten the knee","Stop where you feel the back of the thigh"],
 Runners_Stretch:["Step one foot forward, heel down, toes up","Hinge forward with a flat back","Reach toward the front foot"],
 Seated_Calf_Stretch:["Sit with one leg straight","Loop a towel round the ball of the foot or reach for your toes","Pull your toes toward you"],
 Calf_Stretch_Elbows_Against_Wall:["Forearms on a wall, one foot back","Back heel pressed down, leg straight","Lean in until the calf stretches"],
 Standing_Soleus_And_Achilles_Stretch:["One foot back, both heels down","Bend the back knee and sink","Feel it low in the calf, near the heel"],
 Standing_Gastrocnemius_Calf_Stretch:["Ball of one foot on a step, heel off","Straight leg, let the heel drop","Hold a rail for balance"],
 Dancers_Stretch:["Sit, cross one leg over the other","Twist toward the bent knee, elbow against it","Sit tall and breathe"],
 Chair_Lower_Back_Stretch:["Sit tall on a bench","Reach one arm up and over to the side","Let the other hand rest on the bench"],
 Seated_Overhead_Stretch:["Sit with legs apart","Reach one arm overhead toward the opposite foot","Feel it along your side"],
 Upward_Stretch:["Stand tall, interlace your fingers","Push your palms to the ceiling","Lengthen up through your sides"],
 Spinal_Stretch:["Sit tall, hands behind your head","Twist your upper body to one side","Hold, then switch"],
 Middle_Back_Stretch:["Stand with hands on hips","Turn your upper body to one side, hips facing forward","Hold, then switch"],
 Chest_Stretch_on_Stability_Ball:["Kneel beside a ball, one arm resting on it","Let your chest sink toward the floor","Feel it across the chest and under the arm"],
 Kneeling_Forearm_Stretch:["Kneel, palms on the floor, fingers pointing back toward you","Sit back gently","Feel it in the forearms"]
});
const STRETCH_ALL=()=>{ const out=[]; [...Object.values(STRETCHES).flat(),...STRETCH_EXTRA].forEach(x=>{ if(!out.some(a=>a[0]===x[0])) out.push(x); }); return out; };
/* his preferred stretch in place of a default one, remembered in settings.stretchPref {defaultId: preferredId} */
function applyStretchPrefs(picks){
  const pref=S.settings?.stretchPref||{}, all=STRETCH_ALL(), used=new Set();
  return picks.map(p=>{ const to=pref[p.id], x=to&&all.find(a=>a[0]===to);
    const q=x&&!used.has(x[0])?{id:x[0],n:x[1],per:x[2],m:p.m,mus:x[3],from:p.id}:p; used.add(q.id); return q; });
}
function stretchSwapSheet(fromId,curId){
  const all=STRETCH_ALL(), cur=all.find(a=>a[0]===curId)||all.find(a=>a[0]===fromId); if(!cur) return;
  const mus=new Set(cur[3]), picks=coolDownFor(S.active).map(p=>p.id);
  const opts=all.filter(a=>a[0]!==curId&&!picks.includes(a[0])&&a[3].some(m=>mus.has(m))).sort((a,b)=>b[3].filter(m=>mus.has(m)).length-a[3].filter(m=>mus.has(m)).length);
  const isPref=!!S.settings?.stretchPref?.[fromId];
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Swap stretch</div><h2>Instead of ${esc(cur[1])}</h2><p class="small muted">Stretches the same muscles. Your choice is remembered for next time.</p></div>
    ${isPref?`<button class="btn block" data-act="st-swap" data-from="${esc(fromId)}" data-to="">↺ Back to the default (${esc(all.find(a=>a[0]===fromId)?.[1]||"")})</button>`:""}
    <div class="swaplist">${opts.map(a=>`<button class="swaprow" data-act="st-swap" data-from="${esc(fromId)}" data-to="${esc(a[0])}"><img src="${photoSrc(a[0],1)}" alt="" loading="lazy" onerror="phErr(this)"><span class="tt"><b>${esc(a[1])}</b><small>Stretches ${esc(a[3].map(m=>MUSCLES[m]?.n).join(", ").toLowerCase())}${a[2]?" · "+a[2]:""}</small></span><span class="chev">›</span></button>`).join("")||`<p class="small muted">No other stretch for these muscles yet.</p>`}</div>
    <button class="btn ghost block" data-act="close-sheet">Cancel</button></div>`);
}

/* ---------- highlights: small wins worth seeing, newest first ----------
   Replaces the old "biggest kg gain ever", which got stuck on whatever started lightest. */
function highlights(){
  const ws=doneWorkouts(); if(!ws.length) return [];
  const out=[], chrono=ws.slice().reverse(), t=todayISO();
  const best=s=>EX[s.ex]?.inc===0?(+s.r||0):e1rm(+s.w||0,+s.r||0);
  const label=(id,s)=>{ const e=EX[id]; return e.inc===0?`${s.r}${e.timed?" s":" reps"}`:`${fmtKg(s.w)} kg × ${s.r}`; };
  /* personal bests in each of the last 3 workouts */
  ws.slice(0,3).forEach(w=>{
    const byEx={}; (w.sets||[]).filter(s=>s.done&&EX[s.ex]).forEach(s=>{ if(!byEx[s.ex]||best(s)>best(byEx[s.ex])) byEx[s.ex]=s; });
    Object.entries(byEx).forEach(([id,s])=>{
      const prev=chrono.filter(x=>x.date<w.date||(x.date===w.date&&x.id!==w.id&&(x.finishedAt||"")<(w.finishedAt||""))).flatMap(x=>(x.sets||[]).filter(y=>y.done&&y.ex===id));
      if(!prev.length) return;
      const pb=Math.max(...prev.map(best)); if(best(s)>pb*1.01) out.push({k:"pb",date:w.date,score:3+(best(s)/pb-1)*10,
        tl:"New personal best",tn:EX[id].n,sub:`${label(id,s)} · ${daysBetween(w.date,t)===0?"today":daysBetween(w.date,t)===1?"yesterday":fmtDate(w.date)}`});
    });
  });
  /* steady progress on something trained recently: first vs latest, in % */
  const recentIds=[...new Set(ws.filter(w=>daysBetween(w.date,t)<=21).flatMap(w=>(w.sets||[]).filter(s=>s.done).map(s=>s.ex)))].filter(id=>EX[id]);
  recentIds.forEach(id=>{
    const ses=chrono.map(w=>({date:w.date,top:Math.max(0,...(w.sets||[]).filter(s=>s.done&&s.ex===id).map(best))})).filter(x=>x.top>0);
    if(ses.length<2) return; const g=ses.at(-1).top/ses[0].top-1; if(g<.08) return;
    const e=EX[id]; out.push({k:"up",date:ses.at(-1).date,score:1+Math.min(g,1),tl:e.inc===0?"More reps":"Getting stronger",tn:e.n,sub:`${e.inc===0?`${Math.round(ses[0].top)} → ${Math.round(ses.at(-1).top)} ${e.timed?"s":"reps"}`:(g>=1?"more than double":`up ${Math.round(g*100)}%`)} since ${fmtDate(ses[0].date)}`});
  });
  /* showing up */
  const n14=ws.filter(w=>daysBetween(w.date,t)<14).length;
  if(n14>=2) out.push({k:"habit",date:ws[0].date,score:1.2,tl:"Showing up",tn:`${n14} workouts`,sub:"in the last 2 weeks"});
  /* newest first, then the bigger win */
  return out.sort((a,b)=>b.date.localeCompare(a.date)||b.score-a.score).filter((h,i,a)=>a.findIndex(x=>x.tn===h.tn)===i);
}
function highlightTile(){
  const hs=highlights(); if(!hs.length) return "";
  const i=(S.hlIdx||0)%hs.length, h=hs[i];
  return `<button class="tile pink hl" data-act="hl-next" aria-label="Next highlight"><b class="tl">${esc(h.tl)}</b><b class="tn hl-n">${esc(h.tn)}</b><span>${esc(h.sub)}</span>${hs.length>1?`<span class="hl-dots" aria-hidden="true">${hs.slice(0,5).map((_,j)=>`<i class="${j===i%5?"on":""}"></i>`).join("")}</span>`:""}</button>`;
}
function highlightsCard(){
  const all=highlights(), hs=all.slice(0,S.hlAll?6:3); if(!hs.length) return "";
  return `<section class="card"><h3>Highlights</h3><ul class="hl-list">${hs.map(h=>`<li><span class="hl-ic hl-${h.k}">${{pb:"★",up:"↑",habit:"✓"}[h.k]}</span><span><b>${esc(h.tn)}</b><br><span class="small muted">${esc(h.tl)} · ${esc(h.sub)}</span></span></li>`).join("")}</ul>${all.length>3&&!S.hlAll?`<button class="link" data-act="hl-all" style="padding-left:0">Show more</button>`:""}</section>`;
}

/* ---------- InBody body-composition tests (Progress) ----------
   His gym has an InBody machine. He photographs the printed sheet, gives the photo to an AI with IB_PROMPT,
   and pastes the short text block it returns. No API key and nothing leaves the phone from here.
   Tests are saved as check-ins with kind:"inbody" (so they sync and export like the rest):
   {date, kind:"inbody", weight, ib:{muscle, fat, fat_pct, bmi, score, visceral, bmr, whr, ecw, water,
    right_arm, left_arm, trunk, right_leg, left_leg, fat_control, muscle_control}, partial?}
   `partial` marks older tests read from the sheet's own history row (weight, muscle and fat % only). */
const IB_EVERY_DAYS=28;
const IB_KEYS=["weight","muscle","fat","fat_pct","bmi","score","visceral","bmr","whr","ecw","water","right_arm","left_arm","trunk","right_leg","left_leg","fat_control","muscle_control","target_weight","ffm","protein","minerals","phase","pct_right_arm","pct_left_arm","pct_trunk","pct_right_leg","pct_left_leg","fat_right_arm","fat_left_arm","fat_trunk","fat_right_leg","fat_left_leg"];
const IB_PROMPT=`Read this InBody result sheet and reply with ONLY the block below, filled in, inside a code block.
Rules: numbers only, no units. Use a dot for decimals. Keep minus signs. Write ? for anything you cannot read clearly: do not guess.
Dates as YYYY-MM-DD (the sheet prints them as DD.MM.YYYY or DD.MM.YY).

CLEAR REPS INBODY
date: test date
weight: Weight, kg
muscle: SMM, Skeletal Muscle Mass, kg
fat: Body Fat Mass, kg
fat_pct: PBF, Percent Body Fat
bmi: BMI
score: InBody Score
visceral: Visceral Fat Level
bmr: Basal Metabolic Rate, kcal
whr: Waist-Hip Ratio
ecw: ECW Ratio
water: Total Body Water, L
right_arm: Segmental Lean Analysis, Right Arm, kg
left_arm: Left Arm, kg
trunk: Trunk, kg
right_leg: Right Leg, kg
left_leg: Left Leg, kg
fat_control: Weight Control, Fat Control, kg
muscle_control: Weight Control, Muscle Control, kg
target_weight: Weight Control, Target Weight, kg
ffm: Fat Free Mass, kg
protein: Protein, kg
minerals: Minerals, kg
phase: Whole Body Phase Angle, degrees
pct_right_arm: Segmental Lean Analysis, Right Arm, the % figure
pct_left_arm: Left Arm, %
pct_trunk: Trunk, %
pct_right_leg: Right Leg, %
pct_left_leg: Left Leg, %
fat_right_arm: Segmental Fat Analysis, Right Arm, kg
fat_left_arm: Left Arm, kg
fat_trunk: Trunk, kg
fat_right_leg: Right Leg, kg
fat_left_leg: Left Leg, kg
history: one line per column of Body Composition History at the bottom, oldest first, as: date, weight, SMM, PBF, ECW ratio
history: (repeat for every column, including the newest)`;
const ibIso = t => { t=String(t||"").trim();
  let m=t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/); if(m) return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  m=t.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/); if(m) return `${m[3].length===2?"20"+m[3]:m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
  return null; };
const ibNum = t => { const m=String(t??"").replace(",",".").match(/[-+−]?\d+(\.\d+)?/); if(!m) return null; const n=parseFloat(m[0].replace("−","-")); return isFinite(n)?n:null; };
/* tolerant of code fences, bullets, bold, echoed hints and extra chatter */
function ibParse(text){
  const out={date:null,ib:{},history:[],warn:[]};
  String(text||"").split(/\r?\n/).forEach(raw=>{
    const line=raw.replace(/[`*>]/g,"").replace(/^\s*[-•]\s*/,"").trim(); const i=line.indexOf(":"); if(i<1) return;
    const key=line.slice(0,i).trim().toLowerCase().replace(/[\s-]+/g,"_"), val=line.slice(i+1).trim();
    if(key==="date"){ out.date=ibIso(val); return; }
    if(key==="history"){ const p=val.split(/[,;|]/).map(x=>x.trim()); const d=ibIso(p[0]); if(d){ const ok=(v,lo,hi)=>v!=null&&v>=lo&&v<=hi?v:null, h={date:d,weight:ok(ibNum(p[1]),30,250),muscle:ok(ibNum(p[2]),10,80),fat_pct:ok(ibNum(p[3]),3,65),ecw:ok(ibNum(p[4]),.3,.45)}; if(h.weight||h.muscle||h.fat_pct) out.history.push(h); } return; }
    if(IB_KEYS.includes(key)){ const n=/\?/.test(val)&&ibNum(val)==null?null:ibNum(val); if(n!=null) out.ib[key]=n; }
  });
  const b=out.ib, sane=(k,lo,hi)=>{ if(b[k]!=null&&(b[k]<lo||b[k]>hi)){ out.warn.push(`${k.replace(/_/g," ")} ${b[k]} looks wrong, so it was left out`); delete b[k]; } };
  sane("weight",30,250); sane("muscle",10,80); sane("fat",1,150); sane("fat_pct",3,65); sane("bmi",10,60); sane("score",20,120); sane("visceral",1,30); sane("bmr",700,4000); sane("whr",.5,1.5); sane("ecw",.3,.45); sane("water",15,90);
  ["right_arm","left_arm"].forEach(k=>sane(k,.5,10)); ["right_leg","left_leg"].forEach(k=>sane(k,2,25)); sane("trunk",8,50);
  sane("target_weight",30,250); sane("ffm",20,150); sane("protein",3,30); sane("minerals",1,10); sane("phase",2,12);
  ["pct_right_arm","pct_left_arm","pct_trunk","pct_right_leg","pct_left_leg"].forEach(k=>sane(k,40,200)); ["fat_right_arm","fat_left_arm","fat_right_leg","fat_left_leg"].forEach(k=>sane(k,.1,30)); sane("fat_trunk",.5,80);
  if(b.fat==null&&b.weight&&b.fat_pct) b.fat=+(b.weight*b.fat_pct/100).toFixed(1);
  if(b.fat_pct==null&&b.weight&&b.fat) b.fat_pct=+(b.fat/b.weight*100).toFixed(1);
  if(!out.date) out.warn.push("No test date found");
  if(!b.weight) out.warn.push("No weight found");
  if(b.muscle==null&&b.fat_pct==null) out.warn.push("No muscle or body fat found");
  out.ok=!!(out.date&&b.weight&&(b.muscle!=null||b.fat_pct!=null));
  out.history=out.history.filter(h=>h.date!==out.date);
  return out;
}
const ibTests = () => (S.checkins||[]).filter(c=>c.kind==="inbody"&&c.date).sort((a,b)=>a.date.localeCompare(b.date));
const ibDate = iso => new Date(iso+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
const ibAddDays = (iso,n) => { const d=new Date(iso+"T12:00:00"); d.setDate(d.getDate()+n); return new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10); };
const ibFatKg = t => t.ib?.fat ?? (t.weight&&t.ib?.fat_pct!=null?+(t.weight*t.ib.fat_pct/100).toFixed(1):null);
const ibSigned = (v,d=1) => (v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(d);
/* when to test again: every four weeks. Sooner than that, day-to-day water swings are bigger than any real change. */
function ibNext(){
  const t=ibTests(); if(!t.length) return null;
  const due=ibAddDays(t.at(-1).date,IB_EVERY_DAYS), left=daysBetween(todayISO(),due);
  return {due,left,overdue:left<=0};
}
function ibVerdict(L,P){
  if(!P) return "This is your starting point. The next test shows which way things are moving.";
  const dM=L.ib.muscle!=null&&P.ib.muscle!=null?L.ib.muscle-P.ib.muscle:null, fL=ibFatKg(L), fP=ibFatKg(P), dF=fL!=null&&fP!=null?fL-fP:null, T=.4;
  if(dM==null&&dF==null) return "Not enough in common with the last test to compare.";
  const up=dM!=null&&dM>=T, down=dM!=null&&dM<=-T, fUp=dF!=null&&dF>=T, fDown=dF!=null&&dF<=-T;
  if(up&&fDown) return "Muscle up and fat down compared with the test before. That is the best result there is.";
  if(up&&fUp) return "You gained muscle, and some fat came with it. That is normal when you are eating enough to grow; if the fat keeps climbing, trim portions a little.";
  if(up) return "Muscle is up and fat has held steady. The training is working.";
  if(down&&fDown) return "Fat is down, but some muscle went with it. Keep lifting heavy and make sure you are eating enough protein.";
  if(down&&fUp) return "Muscle is down and fat is up compared with the test before. Usually that means time away from training: getting back to regular sessions turns it around.";
  if(down) return "Muscle reads a little lower. One reading can be water or timing, so see whether the next test agrees before changing anything.";
  if(fDown) return "Fat is down and you kept your muscle. Exactly what you want while leaning out.";
  if(fUp) return "Fat is up a little with muscle steady. Worth a look at food and steps.";
  return "Holding steady: changes under about half a kilo are within the machine's normal wobble.";
}
/* ---- InBody as a small health dashboard: icons, a score ring, a chart, range bars ---- */
const IB_IC={
  muscle:'<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>',
  fat:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  weight:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10a4.5 4.5 0 0 1 7 0M12 10l1.5-2"/>',
  visceral:'<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>',
  ecw:'<path d="M3 9c3-3 6 3 9 0s6-3 9 0M3 15c3-3 6 3 9 0s6-3 9 0"/>',
  whr:'<circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/>',
  bmi:'<path d="M4 18V6M4 18h16M8 14l3-3 3 2 5-6"/>',
  bmr:'<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
  water:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9 14a3 3 0 0 0 3 3"/>',
  ffm:'<circle cx="12" cy="5" r="2"/><path d="M12 7v7M8 10h8M12 14l-3 6M12 14l3 6"/>',
  protein:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  minerals:'<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18"/>',
  phase:'<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  cal:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>' };
const ibIcon = (k,x=IB_IC[k]||IB_IC[{fat_pct:"fat"}[k]]) => `<svg class="ibic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${x}</svg>`;
const ibRing = (score,size=92) => { const r=40, c=2*Math.PI*r, f=Math.max(0,Math.min(1,score/100));
  return `<svg class="ibring" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="InBody score ${score} out of 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="11"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--ink)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(c*f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="52" text-anchor="middle" class="ibring-n">${Math.round(score)}</text><text x="50" y="67" text-anchor="middle" class="ibring-l">score</text></svg>`; };
/* the sheet's own "normal" bands (InBody's standard ranges; body fat and waist-hip differ for men and women) */
const ibRanges = () => { const f=figKind()==="female"; return {fat_pct:[f?18:10,f?28:20,3,45],visceral:[1,9,1,20],ecw:[.36,.39,.34,.42],whr:[f?.75:.8,f?.85:.9,.65,1.05],bmi:[18.5,25,14,36]}; };
const ibState = (k,v) => { const r=ibRanges()[k]; return !r||v==null?null:v<r[0]?"low":v>r[1]?"high":"ok"; };
function ibGauge(k,label,val,txt){
  if(val==null) return ""; const [lo,hi,min,max]=ibRanges()[k], pc=v=>Math.max(0,Math.min(100,(v-min)/(max-min)*100)), st=ibState(k,val);
  return `<div class="ibg"><span class="ibg-ic ${st}">${ibIcon(k)}</span><div class="ibg-m"><div class="spread"><span>${label}</span><span><b class="num">${txt}</b> <small class="ibst ${st}">${st==="ok"?"in range":st}</small></span></div>
    <div class="ibg-bar" aria-hidden="true"><i class="zone" style="left:${pc(lo).toFixed(1)}%;width:${(pc(hi)-pc(lo)).toFixed(1)}%"></i><i class="dot ${st}" style="left:${pc(val).toFixed(1)}%"></i></div></div></div>`;
}
/* one chart, one measure at a time, spaced by real dates so a long gap looks like a long gap */
const IB_METRICS={muscle:["Muscle"," kg","var(--good)",true],fat_pct:["Body fat"," %","var(--hot)",false],weight:["Weight"," kg","var(--ink)",null]};
const ibVal = (t,k) => k==="weight"?(t.weight??null):(t.ib?.[k]??null);
function ibChart(t,k){
  const pts=t.map(x=>({d:new Date(x.date+"T12:00:00").getTime(),v:ibVal(x,k),date:x.date})).filter(p=>p.v!=null);
  if(pts.length<2) return `<p class="small muted">One more test and a line appears here.</p>`;
  const [name,unit,color]=IB_METRICS[k], W=320,H=132,L=14,R=14,T=24,B=22;
  const x0=pts[0].d, x1=pts.at(-1).d, lo=Math.min(...pts.map(p=>p.v)), hi=Math.max(...pts.map(p=>p.v)), span=(hi-lo)||1;
  const X=p=>L+(x1>x0?(p.d-x0)/(x1-x0):.5)*(W-L-R), Y=p=>T+(1-(p.v-lo)/span)*(H-T-B);
  const f=v=>k==="fat_pct"?v.toFixed(1):fmtKg(v), mo=iso=>new Date(iso+"T12:00:00").toLocaleDateString(undefined,{month:"short",year:"numeric"});
  const a=pts[0], z=pts.at(-1), line=pts.map(p=>X(p).toFixed(1)+","+Y(p).toFixed(1)).join(" ");
  return `<svg class="ibchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${name} across ${pts.length} tests, from ${f(a.v)} to ${f(z.v)}${unit}">
    <polygon points="${X(a).toFixed(1)},${H-B+6} ${line} ${X(z).toFixed(1)},${H-B+6}" fill="${color}" opacity=".1"/>
    <line x1="${L}" x2="${W-R}" y1="${H-B+6}" y2="${H-B+6}" stroke="var(--line2)" stroke-width="1"/>
    <polyline fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${line}"/>
    ${pts.map((p,i)=>`<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="${i===pts.length-1?6:3.5}" fill="${i===pts.length-1?color:"var(--surface)"}" stroke="${color}" stroke-width="2.5"/>`).join("")}
    <text x="${L-6}" y="${Math.max(12,Y(a)-10).toFixed(1)}" class="ibc-v">${f(a.v)}</text>
    <text x="${W-R+6}" y="${(pts.at(-2).v>z.v?Math.min(H-B,Y(z)+22):Math.max(12,Y(z)-12)).toFixed(1)}" text-anchor="end" class="ibc-v now">${f(z.v)}</text>
    <text x="${L-6}" y="${H-2}" class="ibc-d">${mo(a.date)}</text><text x="${W-R+6}" y="${H-2}" text-anchor="end" class="ibc-d">${mo(z.date)}</text></svg>`;
}
const ibDelta = (now,was,u,up) => { if(now==null||was==null) return ""; const d=now-was; if(Math.abs(d)<.05) return `<small>no change</small>`; return `<small class="${up==null?"":(d>0)===up?"good":"meh"}">${d>0?"▲":"▼"} ${Math.abs(d).toFixed(1)}${u}</small>`; };
const ibTiles = (L,P) => { const b=L.ib||{};
  return `<div class="tiles three ibt">
    <div class="tile mint"><span class="ibt-h">${ibIcon("muscle")}<b class="tl">Muscle</b></span><b class="tn num">${b.muscle!=null?fmtKg(b.muscle):"–"}<small> kg</small></b>${P?ibDelta(b.muscle,P.ib?.muscle," kg",true):""}</div>
    <div class="tile pink"><span class="ibt-h">${ibIcon("fat")}<b class="tl">Body fat</b></span><b class="tn num">${b.fat_pct!=null?b.fat_pct.toFixed(1):"–"}<small> %</small></b>${P?ibDelta(b.fat_pct,P.ib?.fat_pct," pts",false):""}</div>
    <div class="tile sun"><span class="ibt-h">${ibIcon("weight")}<b class="tl">Weight</b></span><b class="tn num">${fmtKg(L.weight)}<small> kg</small></b>${P?ibDelta(L.weight,P.weight," kg",null):""}</div></div>`; };
/* the card on the Health page: score, three numbers, one sentence, one chart, when to test next */
function inbodyCard(){
  const t=ibTests(), can=S.dbState==="on"&&S.canWrite;
  if(!t.length) return `<section class="card ibcard"><div class="ibhero"><span class="ibg-ic big">${ibIcon("muscle")}</span><div><h3>Body composition</h3>
    <p class="small muted">Got an InBody machine at your gym? Add a test to see muscle and fat separately.</p></div></div>
    <button class="btn primary block" data-act="ib-open" ${can?"":"disabled"}>Add an InBody test</button></section>`;
  const L=t.at(-1), P=t.length>1?t.at(-2):null, b=L.ib||{}, nx=ibNext(), age=daysBetween(L.date,todayISO());
  const k=IB_METRICS[S.ibMetric]?S.ibMetric:"muscle", [,unit]=IB_METRICS[k];
  const first=t.find(x=>ibVal(x,k)!=null), since=first&&first!==L&&ibVal(L,k)!=null?ibVal(L,k)-ibVal(first,k):null;
  const chart=t.length>=2?`<div class="ibtrend"><div class="seg" role="tablist">${Object.entries(IB_METRICS).map(([m,[n]])=>`<button role="tab" data-act="ib-metric" data-m="${m}" class="${m===k?"on":""}" aria-selected="${m===k}">${n}</button>`).join("")}</div>
    ${ibChart(t,k)}
    ${since!=null?`<p class="tiny muted" style="text-align:center">${t.length} tests · ${ibSigned(since)}${k==="fat_pct"?" pts":unit} since ${ibDate(first.date)}</p>`:""}</div>`:"";
  const next=`<div class="ibnext ${nx.overdue?"due":""}"><span class="ibg-ic">${ibIcon("cal")}</span><span class="ibnext-t"><b>${nx.overdue?"Time for a new test":"Next test"}</b><small>${nx.overdue?`Last one was ${age>=60?Math.round(age/30)+" months":age+" days"} ago`:`${ibDate(nx.due)} · in ${nx.left} ${nx.left===1?"day":"days"}`}</small></span><button class="btn ${nx.overdue?"primary":""}" data-act="ib-open" ${can?"":"disabled"}>Add</button></div>`;
  return `<section class="card ibcard"><div class="spread"><h3>Body composition</h3><span class="pill quiet tiny">${ibDate(L.date)}</span></div>
    <div class="ibhero">${b.score!=null?ibRing(b.score):`<span class="ibg-ic big">${ibIcon("muscle")}</span>`}<p class="ibsay">${esc(ibVerdict(L,P))}</p></div>
    ${ibTiles(L,P)}
    ${chart}
    ${next}
    <button class="btn block" data-act="ib-report">Full report ›</button></section>`;
}
/* everything else the sheet printed, laid out to be glanced at; the words live in one fold at the bottom */
function ibReportSheet(){
  const t=ibTests(), L=t.at(-1); if(!L) return; const b=L.ib||{}, P=t.length>1?t.at(-2):null;
  /* what the weight is made of */
  const fatKg=ibFatKg(L), rest=b.muscle!=null&&fatKg!=null?Math.max(0,L.weight-b.muscle-fatKg):null, pc=v=>(v/L.weight*100).toFixed(1);
  const comp=rest!=null?`<section class="card"><h3>What your ${fmtKg(L.weight)} kg is made of</h3>
    <div class="ibcomp" role="img" aria-label="Muscle ${fmtKg(b.muscle)} kg, fat ${fmtKg(fatKg)} kg, everything else ${fmtKg(+rest.toFixed(1))} kg"><i class="m" style="width:${pc(b.muscle)}%"></i><i class="f" style="width:${pc(fatKg)}%"></i><i class="r" style="width:${pc(rest)}%"></i></div>
    <div class="ibleg"><span><i class="m"></i><b class="num">${fmtKg(b.muscle)} kg</b><small>Muscle</small></span><span><i class="f"></i><b class="num">${fmtKg(fatKg)} kg</b><small>Fat</small></span><span><i class="r"></i><b class="num">${fmtKg(+rest.toFixed(1))} kg</b><small>Organs, bone, water</small></span></div></section>`:"";
  /* range bars */
  const gauges=ibGauge("fat_pct","Body fat",b.fat_pct,b.fat_pct!=null?b.fat_pct.toFixed(1)+"%":"")+ibGauge("visceral","Visceral fat",b.visceral,"level "+b.visceral)+ibGauge("ecw","Water balance",b.ecw,b.ecw)+ibGauge("whr","Waist to hip",b.whr,b.whr)+ibGauge("bmi","BMI",b.bmi,b.bmi);
  /* part by part, laid out like the body */
  const part=(key,name)=>{ if(b[key]==null) return `<div class="ibp none"></div>`; const pct=b["pct_"+key], fat=b["fat_"+key];
    return `<div class="ibp"><small>${name}</small><b class="num">${b[key]}<i> kg</i></b>${pct!=null?`<div class="ibp-bar"><i style="width:${Math.max(8,Math.min(100,pct/1.3)).toFixed(0)}%"></i></div><small class="num">${Math.round(pct)}% of typical</small>`:""}${fat!=null?`<small class="num muted">fat ${fat} kg</small>`:""}</div>`; };
  const gap=(r,l)=>r!=null&&l!=null?Math.abs(r-l)/Math.max(r,l)*100:null, side=(n,r,l)=>{ const g=gap(r,l); return g==null?"":`<span class="pill tiny ${g>=5?"warn":""}">${n} ${g<5?"even":`${r>l?"right":"left"} ${Math.round(g)}% ahead`}</span>`; };
  const uneven=[["arm",b.right_arm,b.left_arm],["leg",b.right_leg,b.left_leg]].filter(([n,r,l])=>(gap(r,l)??0)>=5);
  const hasParts=["right_arm","left_arm","trunk","right_leg","left_leg"].some(k=>b[k]!=null);
  const parts=hasParts?`<section class="card"><div class="spread"><h3>Muscle, part by part</h3></div>
    <div class="ibbody">${part("left_arm","Left arm")}${part("trunk","Trunk")}${part("right_arm","Right arm")}${part("left_leg","Left leg")}<div class="ibp fig">${ibIcon("ffm")}</div>${part("right_leg","Right leg")}</div>
    <div class="row">${side("Arms",b.right_arm,b.left_arm)}${side("Legs",b.right_leg,b.left_leg)}</div>
    ${uneven.length?`<p class="tiny muted">On one-${uneven[0][0]} moves, start with the weaker side and match its reps on the stronger one.</p>`:""}</section>`:"";
  /* the rest as icon tiles */
  const tile=(k,label,val)=>b[k]==null?"":`<div class="ibx"><span class="ibg-ic">${ibIcon(k)}</span><b class="num">${val}</b><small>${label}</small></div>`;
  const tiles=tile("bmr","Burned at rest",Math.round(b.bmr||0)+" kcal")+tile("water","Body water",b.water+" L")+tile("ffm","Fat-free mass",b.ffm+" kg")+tile("protein","Protein",b.protein+" kg")+tile("minerals","Minerals",b.minerals+" kg")+tile("phase","Phase angle",b.phase+"°");
  const tgt=[b.target_weight!=null&&`<span class="ibgoal">${ibIcon("target")}<b class="num">${fmtKg(b.target_weight)} kg</b><small>target weight</small></span>`,
    b.fat_control!=null&&Math.abs(b.fat_control)>=.5&&`<span class="ibgoal">${ibIcon("fat")}<b class="num">${ibSigned(b.fat_control)} kg</b><small>fat</small></span>`,
    b.muscle_control!=null&&`<span class="ibgoal">${ibIcon("muscle")}<b class="num">${Math.abs(b.muscle_control)<.5?"keep":ibSigned(b.muscle_control)+" kg"}</b><small>muscle</small></span>`].filter(Boolean);
  const why=[["InBody score","the machine's overall mark out of 100."],["Body fat","how much of your weight is fat. The green band is the sheet's normal range."],["Visceral fat","fat around the organs. Level 1 to 9 is the healthy range."],["Water balance","the ECW ratio. Outside 0.36 to 0.39, that day's other numbers are less reliable."],["Waist to hip","waist divided by hip. Lower means less fat carried round the middle."],["BMI","weight for height. It can't tell muscle from fat, which is why the rest matters more."],["Burned at rest","what your body uses in a day doing nothing. More muscle raises it."],["Fat-free mass","everything that isn't fat: muscle, water, bone."],["Protein and minerals","the building material in muscle, and mostly bone."],["Phase angle","a rough marker of cell health. Higher is generally better."],["% of typical","the sheet's own comparison with someone your height: 100% is average."]];
  openSheet(`<div class="stack-l ibrep"><div class="ibhero">${b.score!=null?ibRing(b.score,104):""}<div><div class="eyebrow">InBody test · ${ibDate(L.date)}</div><h2>Your body report</h2><p class="small">${esc(ibVerdict(L,P))}</p></div></div>
    ${ibTiles(L,P)}
    ${comp}
    ${gauges?`<section class="card"><div class="spread"><h3>Where you sit</h3><span class="ibkey"><i></i>normal range</span></div>${gauges}</section>`:""}
    ${parts}
    ${tiles?`<section class="card"><h3>Under the hood</h3><div class="ibxs">${tiles}</div></section>`:""}
    ${tgt.length?`<section class="card"><h3>The machine's target</h3><div class="ibgoals">${tgt.join("")}</div><p class="tiny muted">A rough target from height and weight tables, not a prescription.</p></section>`:""}
    <details class="acc"><summary>What each number means</summary>${why.map(([k,v])=>`<p class="small"><b>${k}:</b> ${v}</p>`).join("")}</details>
    <details class="acc"><summary>How far to trust it</summary><p class="small">The machine passes a tiny current through you and estimates from how it travels, so water, food and exercise shift the result. One test is a snapshot; the direction over several tests is what counts. Test at the same time of day, before training, not straight after a big meal.</p></details>
    <div class="row"><button class="btn" data-act="ib-list">All tests (${t.length})</button><button class="btn ghost" data-act="close-sheet">Close</button></div></div>`);
}
/* ---------- body check-in: measurements plus private progress photos ----------
   A check-in can hold several photos (photoIds; photoId is kept as the first one for older data).
   Photos stay hidden until he taps Show, and nothing is loaded from storage before that. */
const ckPhotoIds = c => c.photoIds?.length?c.photoIds:(c.photoId?[c.photoId]:[]);
const allPhotos = () => (S.checkins||[]).filter(c=>c.kind!=="inbody"&&c.date).sort((a,b)=>a.date.localeCompare(b.date)).flatMap(c=>{ const ids=ckPhotoIds(c); return ids.map((id,i)=>({id,date:c.date,n:i+1,of:ids.length})); });
const photoImg = (id,cls="") => { const u=S.photoUrls[id], ok=u&&u!=="pending"&&u!=="missing"; return `<img class="${cls}" draggable="false" alt="Progress photo" data-photo="${esc(id)}" ${ok?`src="${esc(u)}"`:""}>`; };
/* shrink big phone photos before saving so several per check-in stay light to store and sync */
async function shrinkPhoto(file,max=1600){
  try{ const bmp=await createImageBitmap(file), k=Math.min(1,max/Math.max(bmp.width,bmp.height)); if(k===1&&file.size<1.5e6) return file;
    const c=document.createElement("canvas"); c.width=Math.round(bmp.width*k); c.height=Math.round(bmp.height*k); c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
    const out=await new Promise(r=>c.toBlob(r,"image/jpeg",.86)); return out&&out.size<file.size?out:file; }catch(e){ return file; }
}
function checkinCard(){
  const cks=S.checkins.filter(c=>c.kind!=="inbody").sort((a,b)=>b.date.localeCompare(a.date));
  const lastW=cks.find(c=>c.weight), firstW=cks.slice().reverse().find(c=>c.weight), ps=allPhotos(), can=S.dbState==="on"&&S.canWrite;
  const days=[...new Set(ps.map(p=>p.date))].reverse();
  return `<section class="card"><div class="spread"><h3>Body check-in</h3>${lastW?`<span class="pill quiet num">${lastW.weight} kg${firstW&&firstW!==lastW?` · ${(lastW.weight-firstW.weight>=0?"+":"")+(lastW.weight-firstW.weight).toFixed(1)}`:""}</span>`:""}</div>
    ${S.showCheckin?`<p class="small muted">Every two weeks, same time of day. Photos in the same spot and light.</p>
    <div class="grid3"><label class="f" for="ck-w">Weight kg<input id="ck-w" inputmode="decimal"></label><label class="f" for="ck-waist">Waist cm<input id="ck-waist" inputmode="decimal"></label><label class="f" for="ck-arm">Arm cm<input id="ck-arm" inputmode="decimal"></label></div>
    <label class="f" for="ck-photo">Photos (pick as many as you like: front, side, back)<input id="ck-photo" type="file" accept="image/*" multiple></label>
    <button class="btn primary block" data-act="checkin" ${can?"":"disabled"}>Save check-in</button>`
    :`<button class="btn block" data-act="show-checkin">+ New check-in</button>`}
    ${ps.length?`<div class="phbar"><span><b>${ps.length} ${ps.length===1?"photo":"photos"}</b><small>${S.showPhotos?"Showing":"Hidden until you tap Show"}</small></span><span class="row">${ps.length>=2?`<button class="pill" data-act="photo-compare">Compare</button>`:""}<button class="pill ${S.showPhotos?"on":""}" data-act="photos-toggle" aria-pressed="${!!S.showPhotos}">${S.showPhotos?"Hide":"Show"}</button></span></div>`:""}
    ${ps.length&&S.showPhotos?days.slice(0,S.photosAll?99:3).map(d=>`<div class="phday"><small class="num">${ibDate(d)}</small><div class="photos">${ps.filter(p=>p.date===d).map(p=>`<button class="phbtn" data-act="photo-compare" data-id="${esc(p.id)}" aria-label="Compare this photo">${photoImg(p.id)}</button>`).join("")}</div></div>`).join("")+(days.length>3&&!S.photosAll?`<button class="link" data-act="photos-all" style="padding-left:0">Show older photos</button>`:""):""}
    ${cks.length?`<div class="hist">${cks.slice(0,3).map(c=>`<div class="spread small"><span>${fmtDate(c.date)}</span><span class="num muted">${[c.weight&&c.weight+" kg",c.waist&&"waist "+c.waist,c.arm&&"arm "+c.arm].filter(Boolean).join(" · ")||(ckPhotoIds(c).length>1?ckPhotoIds(c).length+" photos":"photo")}</span></div>`).join("")}</div>`:""}</section>`;
}
/* compare two photos: side by side, press-and-hold to swap, or one laid over the other with a fade slider */
function photoCompareSheet(pick){
  const ps=allPhotos(); if(ps.length<2) return;
  const st=S.cmp||(S.cmp={a:ps[0].id,b:ps.find(p=>p.date===ps.at(-1).date).id,mode:"side",op:50}); /* same pose by default: the first photo of the first and of the latest check-in */
  if(pick){ st.b=pick; if(st.a===pick) st.a=(ps.find(p=>p.id!==pick)||ps[0]).id; }
  if(!ps.some(p=>p.id===st.a)) st.a=ps[0].id; if(!ps.some(p=>p.id===st.b)) st.b=ps.at(-1).id;
  hydratePhotoUrls(true);
  const lab=p=>`${ibDate(p.date)}${p.of>1?` · ${p.n} of ${p.of}`:""}`, A=ps.find(p=>p.id===st.a), B=ps.find(p=>p.id===st.b);
  const sel=k=>`<label class="f">${k==="a"?"Before":"After"}<select class="sel" data-cmp="${k}">${ps.map(p=>`<option value="${esc(p.id)}" ${st[k]===p.id?"selected":""}>${esc(lab(p))}</option>`).join("")}</select></label>`;
  const stage=st.mode==="side"?`<div class="cmp-side"><figure>${photoImg(st.a)}<figcaption>Before · ${ibDate(A.date)}</figcaption></figure><figure>${photoImg(st.b)}<figcaption>After · ${ibDate(B.date)}</figcaption></figure></div>`
    :st.mode==="swap"?`<div class="cmp-stack" data-hold>${photoImg(st.a,"cmp-a")}${photoImg(st.b,"cmp-b")}<span class="cmp-tag" data-a="Before · ${ibDate(A.date)}" data-b="After · ${ibDate(B.date)}">Before · ${ibDate(A.date)}</span></div><p class="small muted" style="text-align:center">Press and hold the photo to see the after.</p>`
    :`<div class="cmp-stack">${photoImg(st.a,"cmp-a")}${photoImg(st.b,"cmp-b onion")}</div><label class="cmp-fade"><span>Before</span><input type="range" min="0" max="100" value="${st.op}" data-cmp-op aria-label="Fade between before and after"><span>After</span></label>`;
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Progress photos</div><h2>Compare</h2></div>
    <div class="seg cmpseg" role="tablist">${[["side","Side by side"],["swap","Hold to swap"],["onion","Overlay"]].map(([m,l])=>`<button role="tab" data-act="cmp-mode" data-m="${m}" class="${st.mode===m?"on":""}" aria-selected="${st.mode===m}">${l}</button>`).join("")}</div>
    ${stage}
    <div class="grid2 cmp-pick">${sel("a")}${sel("b")}</div>
    <button class="btn ghost block" data-act="close-sheet">Close</button></div>`);
  const root=document.querySelector("#sheet .sheet-card"); if(!root) return;
  root.querySelectorAll("[data-cmp]").forEach(el=>el.onchange=()=>{ st[el.dataset.cmp]=el.value; photoCompareSheet(); });
  const b2=root.querySelector(".cmp-b.onion"), rg=root.querySelector("[data-cmp-op]"); if(b2&&rg){ b2.style.opacity=st.op/100; rg.oninput=()=>{ st.op=+rg.value; b2.style.opacity=st.op/100; }; }
  const hold=root.querySelector("[data-hold]"); if(hold){ const tag=hold.querySelector(".cmp-tag"), set=on=>{ hold.classList.toggle("held",on); tag.textContent=on?tag.dataset.b:tag.dataset.a; };
    hold.onpointerdown=e=>{ e.preventDefault(); try{hold.setPointerCapture(e.pointerId);}catch(x){} set(true); }; hold.onpointerup=hold.onpointercancel=()=>set(false); hold.oncontextmenu=e=>e.preventDefault(); }
}
function ibSheet(){
  const st=S.ib||(S.ib={text:"",res:null}), r=st.res, b=r?.ib||{};
  const rows=r?[["Date",r.date?ibDate(r.date):"missing"],["Weight",b.weight!=null?b.weight+" kg":"missing"],["Muscle",b.muscle!=null?b.muscle+" kg":"not read"],["Body fat",b.fat_pct!=null?b.fat_pct+" %"+(b.fat!=null?` · ${b.fat} kg`:""):"not read"],
    b.right_arm!=null&&["Arms","right "+b.right_arm+" · left "+(b.left_arm??"?")+" kg"],b.right_leg!=null&&["Legs","right "+b.right_leg+" · left "+(b.left_leg??"?")+" kg"],b.visceral!=null&&["Visceral fat level",b.visceral],b.score!=null&&["InBody score",b.score],
    r.history.length&&["Earlier tests on the sheet",r.history.length+" (added too, unless already saved)"]].filter(Boolean):[];
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Body composition</div><h2>Add an InBody test</h2><p class="small muted">The app can't read photos itself, so an AI does that part and you paste what it says.</p></div>
    <ol class="cues">
      <li><span>Take a clear photo of the printed sheet.</span></li>
      <li><span>Copy the instructions, then send them with the photo to Claude or ChatGPT.<button class="btn block" style="margin-top:10px" data-act="ib-copy">Copy the instructions</button></span></li>
      <li><span>Paste its reply here.</span></li></ol>
    <label class="f" for="ib-text">Reply from the AI<textarea id="ib-text" rows="7" placeholder="CLEAR REPS INBODY&#10;date: 2026-01-10&#10;weight: 75.8&#10;muscle: 31.9&#10;…">${esc(st.text||"")}</textarea></label>
    <button class="btn ${r?.ok?"":"primary"} block" data-act="ib-read">Read it</button>
    ${r?`<section class="card"><h3>${r.ok?"Check these against your sheet":"Couldn't read enough"}</h3>
      ${rows.map(([k,v])=>`<div class="spread small"><span class="muted">${k}</span><b class="num">${esc(String(v))}</b></div>`).join("")}
      ${r.warn.length?`<p class="small" style="color:var(--hot)">${esc(r.warn.join(". "))}.</p>`:""}
      ${r.ok?`<p class="tiny muted">AIs sometimes misread small print. If a number is wrong, fix it in the text above and tap Read it again.</p><button class="btn primary block" data-act="ib-save">Save test</button>`:`<p class="small muted">Make sure the reply has the date, weight and at least muscle or body fat, each on its own line like "weight: 75.8".</p>`}</section>`:""}
    <button class="btn ghost block" data-act="close-sheet">Close</button></div>`);
}
function ibListSheet(){
  const t=ibTests().slice().reverse();
  openSheet(`<div class="stack-l"><div><div class="eyebrow">Body composition</div><h2>Your InBody tests</h2></div>
    <div class="swaplist">${t.map(x=>`<div class="wdex"><div class="spread"><span><b>${ibDate(x.date)}</b>${x.partial?` <span class="muted small">from a later sheet's history</span>`:""}</span><button class="pill quiet tiny" data-act="ib-del" data-id="${esc(x.id)}">Delete</button></div>
      <div class="small muted num">${[x.weight&&fmtKg(x.weight)+" kg",x.ib?.muscle!=null&&"muscle "+fmtKg(x.ib.muscle)+" kg",x.ib?.fat_pct!=null&&"fat "+x.ib.fat_pct.toFixed(1)+" %"].filter(Boolean).join(" · ")}</div></div>`).join("")||`<p class="small muted">No tests yet.</p>`}</div>
    <button class="btn ghost block" data-act="close-sheet">Close</button></div>`);
}
async function ibSave(btn){
  const r=S.ib?.res; if(!r?.ok||!canSave()) return;
  btn.disabled=true; btn.textContent="Saving…";
  try{
    const have=ibTests(), same=have.find(x=>x.date===r.date);
    await Store.put("checkins",same?.id||uid(),{date:r.date,kind:"inbody",weight:r.ib.weight,ib:r.ib});
    /* older columns from the sheet's history row: only where nothing is saved for that date */
    for(const h of r.history){ if(have.some(x=>x.date===h.date)) continue;
      const ib={}; if(h.muscle!=null) ib.muscle=h.muscle; if(h.fat_pct!=null) ib.fat_pct=h.fat_pct; if(h.ecw!=null) ib.ecw=h.ecw;
      await Store.put("checkins",uid(),{date:h.date,kind:"inbody",weight:h.weight,ib,partial:true}); }
    S.ib=null; closeSheet(); toast("InBody test saved");
  }catch(e){ toast(e?.message?"Couldn't save: "+e.message:"Couldn't save the test"); btn.disabled=false; btn.textContent="Save test"; }
}

/* ---------- your days: when he trained, gaps, back-to-backs ----------
   Home gets the last two weeks as dots (Mon–Sun rows) with one plain line about the gap since the last workout.
   Progress gets eight weeks as a calendar with how far apart workouts were. Soft goal: settings.weekGoal (3). */
const isoAdd=(iso,n)=>{ const d=new Date(iso+"T12:00:00"); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); };
const weekStart=iso=>{ const d=new Date(iso+"T12:00:00"); return isoAdd(iso,-d.getDay()); }; /* weeks start on Sunday (Egypt) */
function trainedDays(){ const m={}; doneWorkouts().forEach(w=>{ if(w.date) (m[w.date]=m[w.date]||[]).push(w); }); return m; }
function dayStatus(){
  const t=todayISO(), m=trainedDays(), dates=Object.keys(m).sort(), last=dates.at(-1);
  const gap=last?daysBetween(last,t):null, goal=S.settings?.weekGoal||3;
  const thisWk=dates.filter(d=>d>=weekStart(t)).length;
  let run=0; for(let d=last;d&&m[d];d=isoAdd(d,-1)) run++;
  let line, tone="";
  if(gap==null) line="Your first workout starts the calendar.";
  else if(gap===0) line=run>=2?`Done today. That's ${run} days in a row, so take a rest day next.`:"Done today. Nice.";
  else if(gap===1) line=run>=2?`${run} days in a row up to yesterday. A rest day today is fine.`:"Trained yesterday. Go today or rest, both work.";
  else if(gap===2) line="2 days off. A good day to train.";
  else { line=`${gap} days since your last workout. Today's the day to get one in.`; tone="nudge"; }
  const left=Math.max(0,goal-thisWk), dleft=7-new Date(t+"T12:00:00").getDay();
  const wkLine=left?`${thisWk} of ${goal} this week · ${left} to go, ${dleft} ${dleft===1?"day":"days"} left`:`${thisWk} this week · goal of ${goal} reached`;
  return {line,tone,wkLine,gap,run,thisWk,goal};
}
function dotRow(start,m,t){
  return Array.from({length:7},(_,i)=>{ const d=isoAdd(start,i), n=(m[d]||[]).length, fut=d>t;
    return `<button class="dd ${n?"on":""} ${d===t?"today":""} ${fut?"fut":""}" ${n?`data-act="hist-open" data-id="${esc(m[d][0].id)}"`:"disabled"} aria-label="${esc(fmtDate(d))}${n?": trained":""}"><i></i></button>`; }).join("");
}
function daysCard(){
  const t=todayISO(), m=trainedDays(), st=dayStatus(), w0=weekStart(t), w1=isoAdd(w0,-7);
  return `<section class="card dayscard ${st.tone}"><div class="spread"><h3>Your days</h3><button class="link small" data-act="go-cal">Calendar</button></div>
    <p class="dline">${esc(st.line)}</p>
    <div class="dgrid"><span></span>${["S","M","T","W","T","F","S"].map(x=>`<span class="dh">${x}</span>`).join("")}
      <span class="dl">Last wk</span>${dotRow(w1,m,t)}<span class="dl">This wk</span>${dotRow(w0,m,t)}</div>
    <p class="small muted" style="margin:8px 0 0">${esc(st.wkLine)}</p></section>`;
}
function calendarCard(){
  const t=todayISO(), m=trainedDays(), goal=S.settings?.weekGoal||3, w0=weekStart(t);
  const rows=Array.from({length:8},(_,k)=>{ const s=isoAdd(w0,-7*(7-k)), n=Array.from({length:7},(_,i)=>(m[isoAdd(s,i)]||[]).length?1:0).reduce((a,b)=>a+b,0);
    const lab=new Date(s+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"});
    return `<span class="dl">${esc(lab)}</span>${dotRow(s,m,t)}<span class="wn ${n>=goal?"hit":""}">${n}</span>`; }).join("");
  /* how far apart: gaps between workout days in the last 8 weeks */
  const ds=Object.keys(m).filter(d=>d>=isoAdd(w0,-49)).sort(), gaps=ds.slice(1).map((d,i)=>daysBetween(ds[i],d));
  const avg=gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:null, longest=gaps.length?Math.max(...gaps):null, b2b=gaps.filter(g=>g===1).length;
  let streak=0; for(let k=1;k<=52;k++){ const s=isoAdd(w0,-7*k), n=Object.keys(m).filter(d=>d>=s&&d<isoAdd(s,7)).length; if(n>=goal) streak++; else break; }
  if(Object.keys(m).filter(d=>d>=w0).length>=goal) streak++;
  return `<section class="card calcard"><div class="spread"><h3>Your calendar</h3><span class="small muted">last 8 weeks</span></div>
    <div class="dgrid cal"><span></span>${["S","M","T","W","T","F","S"].map(x=>`<span class="dh">${x}</span>`).join("")}<span class="dh">#</span>${rows}</div>
    ${ds.length>1?`<div class="calstats"><div><b class="num">${avg.toFixed(1)}</b><span>days apart on average</span></div><div><b class="num">${longest}</b><span>longest gap (days)</span></div><div><b class="num">${b2b}</b><span>back-to-back days</span></div></div>`:""}
    <p class="small muted" style="margin:8px 0 0">${streak?`${streak} ${streak===1?"week":"weeks"} in a row at ${goal}+ workouts. `:""}About 2 days apart is the sweet spot: muscles recover in 48 hours or so. Tap a dot to open that workout.</p>
    <div class="seg goalseg" role="group" aria-label="Weekly goal">${[2,3,4].map(g=>`<button class="${g===goal?"on":""}" data-act="week-goal" data-v="${g}">${g} a week</button>`).join("")}</div></section>`;
}
