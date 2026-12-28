/**
 * The social calendar's screens, carried over from the approved MedSkills Hub
 * prototype (27 December 2026) so they look and behave the same. Kept in the
 * prototype's compact style on purpose: it can be compared with it line by line.
 *
 * Runs inside a shadow root (see calendar.tsx). It never decides what is
 * allowed: every change is one operation sent to /api/admin/content, which
 * checks it and answers with the whole calendar.
 *
 * Channel icons: Bootstrap Icons, Copyright (c) 2019-2024 The Bootstrap Authors,
 * MIT License (https://github.com/twbs/icons/blob/main/LICENSE).
 */
import { contentKey, FORMATS, HAND, LIMIT, LOCK, needsMedia, reviewBlocker, tooLong } from "@/src/modules/content/rules";
import { CSS } from "./calendar-css";

const HTML = `<div class="page"><div id="shell"><main id="main"><div class="menuBar"><button class="primary" data-new>＋ New post</button><div id="nav"></div></div><div id="chan"></div><div hidden id="tabs"></div>
<div class="head"><div><h1 id="title">Home</h1><p id="sub"></p></div><div class="filters"><input id="f-q" type="search" placeholder="Search posts" aria-label="Search posts"><select id="f-p" aria-label="Platform"></select><select id="f-s" aria-label="Status"></select><button class="ic" id="x-bell" aria-label="Activity"></button></div></div>
<div id="notice" class="note" role="status">Loading your posts…</div>
<div id="view"></div>
</main></div>
<dialog id="post" aria-label="Post"></dialog>
<dialog id="small" aria-label="Dialog"></dialog>
<div id="toast" role="status" popover="manual"></div></div>`;

const REFRESH = 30_000;

async function request(url, init) {
  let res;
  try { res = await fetch(url, init); } catch { throw Error("You seem to be offline. Nothing was saved."); }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw Error(res.status === 401 ? "You were signed out. Reload the page and sign in." : body?.issues?.[0]?.message || body?.error || "The server didn’t answer. Try again.");
  return body;
}
const send = (url, body) => request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The file goes straight to storage; the server then checks it before it can be used. */
async function upload(file) {
  const { id, url } = await send("/api/admin/content/media", { name: file.name, type: file.type, size: file.size });
  const res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!res.ok) throw Error("The file could not be stored. Try again.");
  return send("/api/admin/content/media/" + id, {});
}

/** Draws the calendar in the shadow root and returns a function that removes it. */
export function mountCalendar(root, initial, claudeUrl) {
root.innerHTML = `<style>${CSS}</style>${HTML}`;
const stop = new AbortController();
const on = (type, fn, capture = false) => root.addEventListener(type, fn, { signal: stop.signal, capture });
const win = (type, fn) => window.addEventListener(type, fn, { signal: stop.signal });

let turn = 0, shownTurn = 0;
function take(s, n) {
  // An older answer must not replace a newer one.
  if (n < shownTurn) return; shownTurn = n;
  me = s.me; names = s.names; team = s.team; people = s.people; comments = s.comments; ideas = s.ideas; tasks = s.tasks;
  posts = new Map(s.posts.map(p => [p.id, p])); appr = new Map();
  for (const a of s.approvals) { if (!appr.has(a.by)) appr.set(a.by, new Map()); appr.get(a.by).set(a.post, a); }
  loaded = true; $('main').querySelector('[data-new]').hidden = !me.canEdit;
}
async function load() { const n = ++turn; take(await request("/api/admin/content", { cache: "no-store" }), n); }
async function run(op, args) { const n = ++turn; take(await send("/api/admin/content", { op, ...args }), n); }

const ST={make:'To make',draft:'Draft',review:'In review',changes:'Changes requested',approved:'Approved',sending:'Check Buffer',scheduled:'Scheduled',published:'Published'};
const TABS={home:'Overview',calendar:'Calendar',board:'Board',review:'Review',ideas:'Ideas',media:'Media',results:'Results',settings:'Settings'};
const brandSVG={"linkedin": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" fill=\"currentColor\" class=\"bi bi-linkedin\" viewBox=\"0 0 16 16\">\n  <path d=\"M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zm-1.2-8.212c.837 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248S2.4 3.226 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z\"></path>\n</svg>", "instagram": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" fill=\"currentColor\" class=\"bi bi-instagram\" viewBox=\"0 0 16 16\">\n  <path d=\"M8 0C5.829 0 5.556.01 4.703.048 3.85.088 3.269.222 2.76.42a3.9 3.9 0 0 0-1.417.923A3.9 3.9 0 0 0 .42 2.76C.222 3.268.087 3.85.048 4.7.01 5.555 0 5.827 0 8.001c0 2.172.01 2.444.048 3.297.04.852.174 1.433.372 1.942.205.526.478.972.923 1.417.444.445.89.719 1.416.923.51.198 1.09.333 1.942.372C5.555 15.99 5.827 16 8 16s2.444-.01 3.298-.048c.851-.04 1.434-.174 1.943-.372a3.9 3.9 0 0 0 1.416-.923c.445-.445.718-.891.923-1.417.197-.509.332-1.09.372-1.942C15.99 10.445 16 10.173 16 8s-.01-2.445-.048-3.299c-.04-.851-.175-1.433-.372-1.941a3.9 3.9 0 0 0-.923-1.417A3.9 3.9 0 0 0 13.24.42c-.51-.198-1.092-.333-1.943-.372C10.443.01 10.172 0 7.998 0zm-.717 1.442h.718c2.136 0 2.389.007 3.232.046.78.035 1.204.166 1.486.275.373.145.64.319.92.599s.453.546.598.92c.11.281.24.705.275 1.485.039.843.047 1.096.047 3.231s-.008 2.389-.047 3.232c-.035.78-.166 1.203-.275 1.485a2.5 2.5 0 0 1-.599.919c-.28.28-.546.453-.92.598-.28.11-.704.24-1.485.276-.843.038-1.096.047-3.232.047s-2.39-.009-3.233-.047c-.78-.036-1.203-.166-1.485-.276a2.5 2.5 0 0 1-.92-.598 2.5 2.5 0 0 1-.6-.92c-.109-.281-.24-.705-.275-1.485-.038-.843-.046-1.096-.046-3.233s.008-2.388.046-3.231c.036-.78.166-1.204.276-1.486.145-.373.319-.64.599-.92s.546-.453.92-.598c.282-.11.705-.24 1.485-.276.738-.034 1.024-.044 2.515-.045zm4.988 1.328a.96.96 0 1 0 0 1.92.96.96 0 0 0 0-1.92m-4.27 1.122a4.109 4.109 0 1 0 0 8.217 4.109 4.109 0 0 0 0-8.217m0 1.441a2.667 2.667 0 1 1 0 5.334 2.667 2.667 0 0 1 0-5.334\"></path>\n</svg>", "facebook": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" fill=\"currentColor\" class=\"bi bi-facebook\" viewBox=\"0 0 16 16\">\n  <path d=\"M16 8.049c0-4.446-3.582-8.05-8-8.05C3.58 0-.002 3.603-.002 8.05c0 4.017 2.926 7.347 6.75 7.951v-5.625h-2.03V8.05H6.75V6.275c0-2.017 1.195-3.131 3.022-3.131.876 0 1.791.157 1.791.157v1.98h-1.009c-.993 0-1.303.621-1.303 1.258v1.51h2.218l-.354 2.326H9.25V16c3.824-.604 6.75-3.934 6.75-7.951\"></path>\n</svg>", "youtube": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" fill=\"currentColor\" class=\"bi bi-youtube\" viewBox=\"0 0 16 16\">\n  <path d=\"M8.051 1.999h.089c.822.003 4.987.033 6.11.335a2.01 2.01 0 0 1 1.415 1.42c.101.38.172.883.22 1.402l.01.104.022.26.008.104c.065.914.073 1.77.074 1.957v.075c-.001.194-.01 1.108-.082 2.06l-.008.105-.009.104c-.05.572-.124 1.14-.235 1.558a2.01 2.01 0 0 1-1.415 1.42c-1.16.312-5.569.334-6.18.335h-.142c-.309 0-1.587-.006-2.927-.052l-.17-.006-.087-.004-.171-.007-.171-.007c-1.11-.049-2.167-.128-2.654-.26a2.01 2.01 0 0 1-1.415-1.419c-.111-.417-.185-.986-.235-1.558L.09 9.82l-.008-.104A31 31 0 0 1 0 7.68v-.123c.002-.215.01-.958.064-1.778l.007-.103.003-.052.008-.104.022-.26.01-.104c.048-.519.119-1.023.22-1.402a2.01 2.01 0 0 1 1.415-1.42c.487-.13 1.544-.21 2.654-.26l.17-.007.172-.006.086-.003.171-.007A100 100 0 0 1 7.858 2zM6.4 5.209v4.818l4.157-2.408z\"></path>\n</svg>"}
const $=i=>root.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=u=>/^https:\/\//.test(u||'')?u:'';
const blob=id=>'/api/admin/content/media/'+encodeURIComponent(id);
const DAY=864e5,istDay=t=>new Date(t+198e5).toISOString().slice(0,10);
const slot=p=>Date.parse(p.date+'T'+(p.time||'09:00')+':00+05:30');
const fmt=(d,o)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{...o,timeZone:'UTC'});
const nice=d=>fmt(d,{weekday:'short',day:'numeric',month:'short'}),long=d=>fmt(d,{weekday:'long',day:'numeric',month:'long'});
const when=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
const small=()=>innerWidth<=860;
let mcp=null,buf={},me={id:null,isOwner:false,canEdit:false},posts=new Map(),appr=new Map(),team={approvers:[]},people=[],loaded=false,tab='calendar',page=0,cal='month',plist=false,arch=false,sel=new Set(),ptab='details',comments=[],ideas=[],tasks=[],metrics={},rsort='seen',qn=null,moving=null,undo=null,open=null,mode='view',noting=false,order=[],base='',isNew=false,busy=false,names={},draft=null,after=null,drawn='',sending='';

const content=contentKey;
const full=p=>content(p)+JSON.stringify([p.title||'',p.audience||'',p.owner||'',p.code||'',p.due||'',p.measure||'']);
const isApprover=()=>!!me.id&&team.approvers.includes(me.id);
function verdict(p){const c=content(p);let ok=null,no=null,old=null;
  for(const u of team.approvers){const a=appr.get(u)?.get(p.id);if(!a)continue;
    if(a.content!==c){if(!old||a.at>old.at)old={...a,by:u};continue}
    if(a.decision==='approved')ok={...a,by:u};else no={...a,by:u}}
  return{ok:no?null:ok,no,old}}
function status(p){if(['published','scheduled','sending'].includes(p.stage))return p.stage;
  if(p.stage!=='review')return p.stage==='draft'?'draft':'make';
  const v=verdict(p);return v.no?'changes':v.ok?'approved':'review'}
function issue(p){const s=status(p),h=(slot(p)-Date.now())/36e5;
  if(s==='published')return null;
  if(s==='sending')return['red','This may or may not be in Buffer. Check Buffer before doing anything else.'];
  if(s==='scheduled'){if(!verdict(p).ok)return['red','Approval was withdrawn. Cancel it in '+(p.scheduledId?'Buffer':p.platform)+' now.'];
    if(p.queueProblem)return['red',p.queueProblem];
    return h<-.5?['red',p.scheduledId?'Should be live by now. Check Buffer.':'Should be live by now. Check it and paste the link.']:null}
  if(h<0)return['red','Its time has passed and there is no live link.'];
  if(s==='changes')return h<72?[h<24?'red':'amber','Changes requested. Fix it and send it back.']:null;
  if(s==='review')return h<48?[h<24?'red':'amber','Still waiting for approval.']:null;
  if(s==='approved')return h<24?['amber','Approved, but not scheduled or posted.']:null;
  if(p.due&&p.due<istDay(Date.now()))return[h<24?'red':'amber','It was meant to be ready by '+nice(p.due)+'.'];
  return h<72?[h<24?'red':'amber',s==='make'?'Not made yet.':'Draft not sent for approval.']:null}
const err=e=>e?.message||String(e);
let tt;function toast(m,back){const t=$('toast');t.textContent=m;undo=back||null;if(back){const b=document.createElement('button');b.id='x-undo';b.className='link';b.textContent='Undo';t.append(b)}if(t.matches(':popover-open'))t.hidePopover();t.showPopover();clearTimeout(tt);tt=setTimeout(()=>t.hidePopover(),5000)}
const who=id=>id===me.id?'You':names[id]||'Someone';
const live=()=>[...posts.values()].filter(p=>!p.archived).sort((a,b)=>slot(a)-slot(b));
const FIND=['calendar','board','review','media'];
function shown(){const f=FIND.includes(tab),q=f?$('f-q').value.trim().toLowerCase():'',pl=$('f-p').value,s=tab==='calendar'||tab==='board'?$('f-s').value:'';
  return(tab==='board'&&arch?[...posts.values()].filter(p=>p.archived):live()).filter(p=>(!pl||p.platform===pl)&&(!s||status(p)===s)&&(!q||[p.code,p.title,p.caption,p.owner,p.audience].join(' ').toLowerCase().includes(q)))}
const I={home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z',calendar:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',board:'M4 4h5v16H4zM15 4h5v10h-5z',review:'M4 12l5 5L20 6',ideas:'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0l-1 2H9z',media:'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',results:'M5 20v-7M12 20V5M19 20v-11',settings:'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',bell:'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',more:'M5 12h.01M12 12h.01M19 12h.01',x:'M6 6l12 12M18 6L6 18',l:'M15 5l-7 7 7 7',r:'M9 5l7 7-7 7'};
const ic=k=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[k]}"/></svg>`;
const pic=p=>(p.media||[]).find(m=>!/^video/.test(m.type||''));
const thumb=p=>{const m=pic(p);return m?`<img class="th" loading="lazy" alt="" src="${blob(m.id)}">`:`<span class="th">${esc(p.format)}</span>`};
const pf=p=>'<span role="img" aria-label="'+esc(p)+'" class="pf '+esc(p)+'">'+(brandSVG[String(p).toLowerCase()]||'')+'</span>'
const kind=p=>`<span class="mut">${pf(p.platform)} ${esc(p.platform)} ${esc(p.format)}</span>`;
const tag=s=>`<span class="tag s-${s}">${ST[s]}</span>`;
const why=w=>w?`<span class="why ${w[0]}">${esc(w[1])}</span>`:'';
const row=(p,w)=>`<button class="item" data-open="${esc(p.id)}">${thumb(p)}<span><b>${esc(p.title||'Untitled')}</b><span class="mut">${pf(p.platform)} ${esc(p.format)}, ${esc(nice(p.date))} at ${esc(p.time)}</span>${why(w)}</span>${tag(status(p))}</button>`;
const empty=(h,t,b='')=>`<div class="empty"><h2>${h}</h2><p class="mut">${t}</p>${b}</div>`;
const tone=(p,s)=>issue(p)?.[0]||(['approved','scheduled','published'].includes(s)?'good':'quiet');
const over=tooLong;
const noArt=p=>needsMedia(p)&&p.format!=='Story'&&!(p.media||[]).length&&!(p.mediaUrls||[]).length;
const byHand=p=>HAND[p.platform+'/'+p.format];
// What a post still needs before it can go out.
function needs(p){const s=status(p),out=['scheduled','published'].includes(s),l=[['Caption written',!!p.caption?.trim()&&!over(p),over(p)?'Too long for '+p.platform:'']];
  if(needsMedia(p)&&p.format!=='Story')l.push(['Creative added',!noArt(p)]);
  l.push(['Approved',!!verdict(p).ok]);
  if(needsMedia(p)&&!byHand(p))l.push(['Files in Buffer',out||!!files(p).length]);
  l.push([byHand(p)?'Posted by hand':'Scheduled',out]);return l}
const prog=p=>{const l=needs(p),n=l.filter(x=>x[1]).length;return`<span class="prog" role="img" aria-label="${n} of ${l.length} steps done">${l.map((x,i)=>`<i class="${i<n?'y':''}"></i>`).join('')}</span>`};
const canDrag=p=>me.canEdit&&!p.archived&&!['scheduled','sending','published'].includes(p.stage);
const dot=p=>{const s=status(p);return`<span class="dot ${tone(p,s)} s-${s}">${ST[s]}</span>`};
function tile(p,brief){const m=pic(p),todo=noArt(p);return`<button class="tile" data-open="${esc(p.id)}" ${canDrag(p)?'draggable="true"':''}>${brief?'':m?`<img loading="lazy" alt="" src="${blob(m.id)}">`:`<span class="ph${todo?' todo':''}"><span>${esc(p.format)}${todo?', not made yet':''}</span><b>${esc(p.title||'Untitled')}</b></span>`}<span class="ft"><span class="tm">${pf(p.platform)}${esc(p.time)}</span>${m||brief?`<b>${esc(p.title||'Untitled')}</b>`:''}${dot(p)}</span></button>`}
const add=d=>!me.canEdit?'':`<button class="plus" data-add="${d}" aria-label="Plan a post on ${esc(long(d))}">+</button>`;
const free=(d,past)=>past||!me.canEdit?'':`<button class="free" data-add="${d}">Plan a post</button>`;
function week(days,ps,brief){const t=istDay(Date.now());return`<div class="week">${days.map(d=>{const l=ps.filter(p=>p.date===d);return`<div class="wd${d===t?' today':''}${d<t?' past':''}" data-day="${d}"><h3><span>${d===t?'Today':esc(fmt(d,{weekday:'short',day:'numeric',month:'short'}))}</span>${d<t||!l.length?'':add(d)}</h3>${l.map((p,i)=>tile(p,brief&&i>0)).join('')||free(d,d<t)}</div>`}).join('')}</div>`}
const events=()=>[...[...posts.values()].flatMap(p=>(p.log||[]).filter(l=>l.by).map(l=>({...l,id:p.id,t:p.title}))),...comments.filter(c=>posts.has(c.post)).map(c=>({by:c.by,at:c.at,text:'Commented: '+c.text,id:c.post,t:posts.get(c.post).title}))].sort((a,b)=>b.at-a.at);
const evRow=e=>`<button class="item" style="grid-template-columns:minmax(0,1fr)" data-jump="${esc(e.id)}"><span><b>${esc(e.t||'Untitled')}</b><span class="mut">${esc(who(e.by))}, ${esc(when(e.at))}</span><br>${esc(e.text.slice(0,180))}</span></button>`;
const seen=v=>{try{if(v)localStorage.setItem('cd-seen',v);return+localStorage.getItem('cd-seen')||0}catch{return 0}};
const count1=(p,n,w)=>`${n} ${+n===1?p:w||p+'s'}`;
const reelsTo=()=>live().filter(p=>noArt(p));
const notInBuffer=()=>live().filter(p=>needsMedia(p)&&!byHand(p)&&(p.media||[]).length&&!files(p).length&&!['scheduled','published'].includes(status(p)));

let calendarBase='';
// Opens on the first planned post while that is still ahead, otherwise on today.
const HOME=()=>{const t=istDay(Date.now()),f=live()[0]?.date;return f&&f>t?f:t};
const views={
home(ps){const t0=Date.now(),days=[...Array(7)].map((_,i)=>istDay(t0+i*DAY)),bad=ps.map(p=>[p,issue(p)]).filter(x=>x[1]).sort((a,b)=>(a[1][0]==='red'?0:1)-(b[1][0]==='red'?0:1)||slot(a[0])-slot(b[0])),n=s=>ps.filter(p=>s.includes(status(p))).length,ev=events().slice(0,5),open=tasks.filter(x=>!x.done).sort((a,b)=>(a.order||9e9)-(b.order||9e9)||a.at-b.at),done=tasks.filter(x=>x.done);
  return`<div class="sky">${week(days,ps,true)}</div>
  <div class="pipe">${[['make','To make',['make']],['draft','Draft',['draft']],['review','In review',['review','changes']],['approved','Approved',['approved']],['scheduled','Scheduled',['scheduled','sending']],['published','Published',['published']]].map(([k,v,s])=>`<button data-stat="${k}" class="${k==='review'&&n(s)?'hot':''}"><b>${n(s)}</b>${v}</button>`).join('')}</div>
  <div class="home"><section><div class="row between"><h2>Needs action${bad.length?` (${bad.length})`:''}</h2>${mcp&&tracked().length?'<button id="x-sync">Check Buffer</button>':''}</div>${bad.length?`<div class="list">${bad.map(([p,w])=>row(p,w)).join('')}</div>`:'<p class="mut" style="margin-top:8px">Nothing is late or stuck.</p>'}</section>
  <div><section><h2>Still to sort out${open.length?` (${open.length})`:''}</h2><div class="list">${open.map(task).join('')||'<p class="mut" style="padding:12px 0">Nothing open.</p>'}</div><div class="add"><input id="k-new" placeholder="Add something" aria-label="Add something to sort out"><button id="x-task">Add</button></div>${done.length?`<details style="margin-top:14px"><summary>Done (${done.length})</summary>${done.map(task).join('')}</details>`:''}</section>
  ${ev.length?`<section><h2>Latest activity</h2><div class="list">${ev.map(evRow).join('')}</div></section>`:''}</div></div>`},
review(ps){const l=ps.filter(p=>status(p)==='review');if(!l.length)return empty('Nothing to review','Posts sent for approval will show here.');
  return`<div class="bar"><p>${isApprover()?'Open a post to read it, then approve it or ask for changes.':'Only approvers can approve. You can still read and comment.'}</p><button class="p" data-open="${esc(l[0].id)}">Start reviewing</button></div><div class="revs">${l.map(p=>{const m=pic(p),c=comments.filter(x=>x.post===p.id&&!x.done).length;return`<button class="rev" data-open="${esc(p.id)}">${m?`<img loading="lazy" alt="" src="${blob(m.id)}">`:`<span class="ph">${esc(p.title)}</span>`}<span><span class="mut">${pf(p.platform)} ${esc(p.format)}, ${esc(nice(p.date))} at ${esc(p.time)}</span>${m?`<b>${esc(p.title)}</b>`:''}${c?`<span class="mut">${count1('open comment',c)}</span>`:''}${why(issue(p))}</span></button>`}).join('')}</div>`},
calendar(ps){const mode=small()?'list':cal,wk=mode==='week',N=wk?14:35,today=istDay(Date.now()),t0=Date.parse((calendarBase||HOME())+'T00:00:00Z'),start=t0-(wk?0:((new Date(t0).getUTCDay()+6)%7)*DAY)+page*N*DAY,iso=i=>new Date(start+i*DAY).toISOString().slice(0,10),a=iso(0),z=iso(N-1),sm={day:'numeric',month:'short'};
  const l=ps.filter(p=>p.date>=a&&p.date<=z),span=wk?'two weeks':'five weeks';
  let h=`<div class="bar"><div class="row"><button id="goToday">Today</button><button class="ic" data-page="-1" aria-label="Previous ${span}">${ic('l')}</button><h2>${fmt(a,sm)} to ${fmt(z,sm)}</h2><button class="ic" data-page="1" aria-label="Next ${span}">${ic('r')}</button>${page||calendarBase?'<button data-page="0">Campaign</button>':''}</div><div class="row wide"><span class="mut">Drag to reschedule</span><div class="seg">${[['week','Two weeks'],['month','5 weeks'],['list','List']].map(([k,v])=>`<button data-cal="${k}" aria-pressed="${cal===k}">${v}</button>`).join('')}</div></div></div>`;
  if(wk)return h+week([...Array(14)].map((_,i)=>iso(i)),l,true);
  if(mode==='list'){const days=[...new Set(l.map(p=>p.date))];return h+(days.length?`<div class="agenda">${days.map(d=>`<h2>${d===today?'Today':d===istDay(Date.now()+DAY)?'Tomorrow':long(d)}</h2><div class="list">${l.filter(p=>p.date===d).map(p=>row(p,issue(p))).join('')}</div>`).join('')}</div>`:empty('No posts in these weeks','Use the arrows to look further ahead.'))}
  h+='<div class="cal">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<div class="dh">${d}</div>`).join('');
  for(let i=0;i<35;i++){const d=iso(i),n=+d.slice(8);h+=`<div class="day${d<today?' past':''}${d===today?' today':''}" data-day="${d}"><div class="d"><span>${n===1||!i?fmt(d,sm):n}</span>${d<today?'':add(d)}</div>${l.filter(p=>p.date===d).map(p=>{const m=pic(p);return`<button class="chip" data-open="${esc(p.id)}" ${canDrag(p)?'draggable="true"':''}><span class="tm">${pf(p.platform)}${esc(p.time)}</span><span class="x">${esc(p.title||'Untitled')}</span>${m?`<img loading="lazy" alt="" src="${blob(m.id)}">`:''}${dot(p)}</button>`}).join('')}</div>`}
  return h+'</div>'},
board(ps){const bar=`<div class="bar"><div class="seg">${[['0','Board'],['1','List']].map(([k,v])=>`<button data-plist="${k}" aria-pressed="${!arch&&+k===+plist}">${v}</button>`).join('')}<button data-arch aria-pressed="${arch}">Archive</button></div>${arch||plist?'':'<p class="mut wide">Drag a card between To make, Draft and In review.</p>'}</div>`;
  if(arch)return bar+(ps.length?`<table class="tbl"><tbody>${ps.map(p=>`<tr><td></td><td><button class="post" data-open="${esc(p.id)}">${thumb(p)}<span>${esc(p.title||'Untitled')}<br>${kind(p)}</span></button></td><td><button data-restore="${esc(p.id)}">Restore</button></td></tr>`).join('')}</tbody></table>`:empty('The archive is empty','Archived posts are kept here, and you can restore them.'));
  if(plist){for(const i of[...sel])if(!ps.some(p=>p.id===i))sel.delete(i);
    return bar+(ps.length?`<table class="tbl"><thead><tr><th><input type="checkbox" id="s-all" aria-label="Select all" ${sel.size===ps.length?'checked':''}></th><th>Post</th><th>Goes out</th><th>Status</th><th>Maker</th><th>Measure</th><th>Progress</th></tr></thead><tbody>${ps.map(p=>`<tr><td><input type="checkbox" data-sel="${esc(p.id)}" aria-label="Select ${esc(p.title)}" ${sel.has(p.id)?'checked':''}></td><td><button class="post" data-open="${esc(p.id)}">${thumb(p)}<span>${esc(p.title||'Untitled')}<br>${kind(p)}</span></button></td><td>${esc(nice(p.date))}, ${esc(p.time)}</td><td>${tag(status(p))}</td><td>${esc(p.owner)||'<span class="mut">Nobody yet</span>'}${p.due?`<br><span class="mut">by ${esc(nice(p.due))}</span>`:''}</td><td class="mut">${esc(p.measure||'')}</td><td>${prog(p)}</td></tr>`).join('')}</tbody></table>${sel.size?`<div class="bulk"><b>${sel.size} selected</b><input id="s-owner" list="makers" placeholder="Maker’s name" aria-label="Maker’s name"><button id="x-bown">Set maker</button><button id="x-bsend">Send for approval</button><button id="x-barch">Archive</button><button id="x-bclr">Clear</button></div>`:''}`:empty('No posts match','Change the search or filters.'))}
  return bar+`<div class="board">${Object.keys(ST).map(s=>{const l=ps.filter(p=>status(p)===s);if(['sending','changes'].includes(s)&&!l.length)return'';return`<div class="col" ${['make','draft','review'].includes(s)?`data-col="${s}"`:''}><h3>${ST[s]}<span class="mut">${l.length}</span></h3>${l.map(p=>{const m=pic(p);return`<button class="card" data-open="${esc(p.id)}" ${canDrag(p)?'draggable="true"':''}>${m?`<img loading="lazy" alt="" src="${blob(m.id)}">`:''}<span><span class="mut">${pf(p.platform)} ${esc(nice(p.date))}, ${esc(p.time)}</span><b>${esc(p.title||'Untitled')}</b><span class="mut">${esc(p.format)}${p.owner?', '+esc(p.owner):''}</span>${why(issue(p))}${prog(p)}</span></button>`}).join('')||'<p class="mut" style="padding:0 4px">None</p>'}</div>`}).join('')}</div>`},
ideas(){const l=ideas.filter(x=>!x.gone&&!x.post).sort((a,b)=>b.at-a.at);
  return`<div class="quick"><input id="i-title" placeholder="What’s the idea?" aria-label="Idea"><input id="i-note" placeholder="Notes, a hook or a link" aria-label="Notes"><select id="i-pf" aria-label="Platform for the idea">${Object.keys(FORMATS).map(p=>`<option>${p}</option>`).join('')}</select><button class="p" id="x-idea">Save idea</button></div>${l.length?`<div class="revs">${l.map(x=>`<div class="idea"><span class="mut">${pf(x.platform)} ${esc(who(x.by))}, ${esc(when(x.at))}</span><h2>${esc(x.title)}</h2>${x.note?`<p>${esc(x.note)}</p>`:''}<div class="row"><button class="p" data-plan="${esc(x.id)}">Plan it</button><button data-gone="${esc(x.id)}">Remove</button></div></div>`).join('')}</div>`:empty('No ideas saved yet','Save one above. When it is ready, Plan it turns it into a post with a date.')}`},
media(ps){const all=ps.flatMap(p=>(p.media||[]).map((m,i)=>({p,m,i}))),no=ps.filter(noArt),nb=notInBuffer();
  return`${no.length?`<section><h2>Waiting for a creative (${no.length})</h2><div class="list">${no.map(p=>row(p,p.owner||p.due?['quiet',[p.owner&&'Maker: '+p.owner,p.due&&'ready by '+nice(p.due)].filter(Boolean).join(', ')]:['amber','Nobody is assigned'])).join('')}</div></section>`:''}
  ${nb.length?`<div class="note warn row between" style="margin-bottom:22px"><span>${count1('post',nb.length)} can’t be scheduled yet, because the files are not in Buffer.</span>${mcp&&buf.org?`<button id="x-send-all" ${sending?'disabled':''}>${sending?'Sending…':'Send all to Buffer'}</button>`:''}</div>`:''}
  <h2 style="margin-bottom:14px">All files (${all.length})</h2>${all.length?`<div class="revs">${all.map(({p,m,i})=>`<button class="rev" data-open="${esc(p.id)}">${/^video/.test(m.type||'')?`<video preload="metadata" muted src="${blob(m.id)}"></video>`:`<img loading="lazy" alt="" src="${blob(m.id)}">`}<span><span class="mut">${pf(p.platform)} ${esc(nice(p.date))}${p.media.length>1?`, ${i+1} of ${p.media.length}`:''}</span><b>${esc(p.title)}</b><span class="why ${files(p).length?'good':'quiet'}">${files(p).length?'In Buffer':'Not in Buffer'}</span></span></button>`).join('')}</div>`:empty('No files yet','Files you add to posts will show here.')}`},
results(ps){const pl=$('f-p').value,h=(metrics.posts||[]).filter(x=>!pl||x.platform===pl),sum=k=>h.reduce((a,x)=>a+(x.m?.[k]||0),0),num=n=>Number(n||0).toLocaleString('en-IN'),max=Math.max(1,...h.map(x=>x.m?.seen||0)),top=[...h].sort((a,b)=>rsort==='new'?b.at-a.at:rsort==='rate'?(b.m?.rate||0)-(a.m?.rate||0):(b.m?.seen||0)-(a.m?.seen||0)),pub=ps.filter(p=>status(p)==='published');
  const get=mcp&&buf.org?'<button id="x-metrics">Get latest numbers</button>':'';
  return`${h.length?`<div class="sky" style="padding-block:20px 22px;margin-bottom:26px"><div class="kpi" style="margin:0">${[['Posts',h.length],['Times seen',sum('seen')],['Reactions',sum('reactions')],['Comments',sum('comments')]].map(([a,b])=>`<div><b>${num(b)}</b>${a}</div>`).join('')}</div></div>`:''}
  <section><h2>Posts planned here</h2>${pub.length?`<table class="tbl" style="margin-top:8px"><thead><tr><th></th><th>Post</th><th>Went out</th><th>Measure</th><th>Result</th></tr></thead><tbody>${pub.map(p=>`<tr><td></td><td><button class="post" data-open="${esc(p.id)}">${thumb(p)}<span>${esc(p.title)}<br>${kind(p)}</span></button></td><td>${esc(nice(p.date))}</td><td>${esc(p.measure||'Not set')}</td><td>${esc(p.outcome)||'<span class="mut">Add it on the post</span>'}</td></tr>`).join('')}</tbody></table>`:'<p class="mut" style="margin-top:8px">None are live yet. Once one is, its result is recorded here against what you planned to measure.</p>'}</section>
  <section><div class="bar" style="margin-bottom:6px"><h2>Already on your channels</h2><div class="row">${h.length?`<select id="r-sort" aria-label="Sort by" style="width:auto">${[['seen','Most seen'],['rate','Highest engagement'],['new','Newest']].map(([k,v])=>`<option value="${k}" ${k===rsort?'selected':''}>${v}</option>`).join('')}</select>`:''}${get}</div></div>${h.length?`<p class="mut">Latest ${h.length} posts, as Buffer counted them on ${esc(when(metrics.at))}. Seen means impressions on LinkedIn and views on Instagram.</p>${top.map(x=>`<div class="hb"><div><span class="mut">${pf(x.platform)} ${esc(when(x.at))}</span><div class="t">${esc(x.text||'No caption')}${(x.text||'').length>=160?'…':''}</div><span class="mut">${count1('reaction',num(x.m?.reactions))}, ${count1('comment',num(x.m?.comments))}${x.m?.rate?`, ${(+x.m.rate).toFixed(1)}% engagement`:''}</span></div><div class="b"><i style="width:${Math.round((x.m?.seen||0)/max*120)}px"></i>${x.m?.seen==null?'No count':num(x.m.seen)}</div></div>`).join('')}`:`<p class="mut">No numbers loaded yet.</p>`}</section>`},
settings(){const LINKED=['LinkedIn','Instagram'],cnt=k=>live().filter(p=>p.platform===k).length;
  return`<div class="set"><div><section><h2>Channels</h2><div class="list">${Object.keys(FORMATS).map(k=>`<div class="line"><span class="row">${pf(k)}<span><b>${k}</b><br><span class="mut">${count1('post',cnt(k))} here</span></span></span><span class="why ${LINKED.includes(k)?'good':'quiet'}">${LINKED.includes(k)?'Linked in Buffer':'Plan here, post by hand'}</span></div>`).join('')}</div><p class="mut" style="margin-top:10px">To use YouTube or Facebook with Buffer, link the account in Buffer first.</p></section>
  <section><h2>Approvers</h2>${teamBody()}</section></div>
  <div><section><h2>Buffer</h2><p style="margin:8px 0 12px">Buffer is not connected to the admin yet. Approve posts here, then send them to Buffer from the <a href="${claudeUrl}" target="_blank" rel="noopener">earlier calendar page</a>, or schedule them on the platform and press Mark as scheduled.</p></section>
  <section><h2>Add someone</h2><ol class="steps"><li>An admin adds them under Team access.</li><li>They open this calendar and press Ask to be an approver.</li><li>An admin accepts them under Approvers.</li></ol><button data-nudge>Copy WhatsApp reminder</button></section></div></div>`}};
const task=x=>`<div class="task${x.done?' done':''}"><input type="checkbox" data-task="${esc(x.id)}" ${x.done?'checked':''} aria-label="${esc(x.title)}"><span><b>${esc(x.title)}</b>${x.detail?`<span class="mut">${esc(x.detail)}</span>`:''}</span></div>`;

function render(){
  const all=live(),c={home:all.filter(issue).length,review:all.filter(p=>status(p)==='review').length,ideas:ideas.filter(x=>!x.gone&&!x.post).length};
  const btn=(l,f)=>l.map(k=>`<button data-tab="${k}" ${k===tab?'aria-current="page"':''}>${ic(k)}<span>${TABS[k]}</span>${c[k]?`<span class="n${k==='home'?' hot':''}">${c[k]}</span>`:''}</button>`).join('');
  // Ideas and results now live in Planning and Results. Older ideas stay reachable until each one is used or removed.
  const old=ideas.some(x=>!x.gone&&!x.post)?['ideas']:[];
  $('nav').innerHTML=btn(['home','calendar','board','review',...old,'media','settings']);
  $('tabs').innerHTML=btn(['home','calendar','review','board'])+`<button id="x-more" ${['ideas','media','results','settings'].includes(tab)?'aria-current="page"':''}>${ic('more')}<span>More</span></button>`;
  $('chan').hidden=!FIND.includes(tab)&&tab!=='results'
  $('chan').innerHTML='<button id="allNetworks" aria-pressed="'+(!$('f-p').value)+'">All channels</button>'+Object.keys(FORMATS).map(k=>`<button data-pf="${k}" aria-pressed="${$('f-p').value===k}">${pf(k)}<span>${k}</span><span class="n">${all.filter(p=>p.platform===k).length}</span></button>`).join('');
  $('main').dataset.tab=tab;$('f-q').hidden=!FIND.includes(tab);$('f-p').hidden=true;$('f-s').hidden=!['calendar','board'].includes(tab);
  const bell=$('x-bell');bell.innerHTML=ic('bell');bell.classList.toggle('new1',events().some(e=>e.by!==me.id&&e.at>seen()));
  let t=TABS[tab],sub=tab==='calendar'?'India time · '+($('f-p').value||'All channels'):'';
  if(loaded&&tab==='home'){const red=all.filter(p=>issue(p)?.[0]==='red').length,nx=all.find(p=>slot(p)>Date.now()&&status(p)!=='published');
    t=isApprover()&&c.review?count1('post',c.review)+(c.review===1?' is':' are')+' waiting for your approval':red?count1('post',red)+(red===1?' needs':' need')+' attention today':c.home?count1('post',c.home)+' to look at':'Everything is on track';
    if(nx){const s=status(nx);sub=`Next out: ${nx.platform} ${nx.format.toLowerCase()}, ${nice(nx.date)} at ${nx.time}. ${s==='scheduled'?'It is scheduled.':s==='approved'?'It is approved but not scheduled.':'It is not approved yet.'}`}}
  else if(tab==='review'&&c.review)sub=count1('post',c.review)+' waiting, soonest first.';
  else if(tab==='media')sub='Every file, and the post it belongs to.';
  $('title').textContent=t;$('sub').textContent=sub;$('sub').hidden=!sub;
  if(!loaded)return;
  const n=$('notice'),ask=me.id&&!isApprover()&&!me.isOwner&&!people.some(p=>p.id===me.id);n.className='note warn';n.hidden=team.approvers.length>0&&!ask;
  if(!n.hidden)n.innerHTML=ask?'Are you here to approve posts? <button class="link" id="x-ask">Ask to be an approver</button>':'Nothing can be approved until you choose an approver. <button class="link" data-team-open>Choose approvers</button>';
  // Keep what someone is typing when data arrives.
  const x=root.querySelector('.board')?.scrollLeft||0,wx=root.querySelector('.sky .week')?.scrollLeft||0,keep=[...$('view').querySelectorAll('input[id]:not([type=checkbox]),select[id]')].map(e=>[e.id,e.value]),foc=$('view').contains(root.activeElement)?root.activeElement.id:'';
  $('view').innerHTML=(posts.size||['ideas','results','settings'].includes(tab)?views[tab](shown()):empty('No posts yet','Choose New post to plan the first one.'))+`<datalist id="makers">${[...new Set(all.map(p=>p.owner).filter(Boolean))].map(o=>`<option value="${esc(o)}">`).join('')}</datalist>`;
  for(const[i,v]of keep)if($(i)&&i!=='r-sort')$(i).value=v;if(foc)$(foc)?.focus();
  if(x&&root.querySelector('.board'))root.querySelector('.board').scrollLeft=x;if(wx&&root.querySelector('.sky .week'))root.querySelector('.sky .week').scrollLeft=wx;
  if(open&&!isNew&&$('post').open)refresh();
}

/* post */
function show(){noting=false;drawn='';frame();if(!$('post').open)$('post').showModal()}
function openPost(id,m='view'){const p=posts.get(id);if(!p)return;if(open!==id)ptab='details';isNew=false;open=id;mode=m;draft=JSON.parse(JSON.stringify(p));base=full(p);show()}
function newPost(from){isNew=true;mode='edit';const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);open=id;order=[];const pl=from?.platform||$('f-p').value||'LinkedIn';draft={id,code:'',platform:pl,format:FORMATS[pl][0],date:istDay(Date.now()+3*DAY),time:pl==='LinkedIn'?'09:10':'19:30',title:'',caption:'',brief:'',link:'',audience:'',owner:'',due:'',measure:'',media:[],mediaUrls:[],stage:'make',log:[],...from,id};base='';show()}
const lines=s=>(s||'').split('|').map(x=>x.trim().replace(/\s*~\s*/g,'\n')).filter(Boolean);
function mock(p){const m=p.media||[],poll=p.format==='Poll'?lines(p.brief):null;
  const head=`<div class="mh">${pf(p.platform)}<span><b>MedSkills Catalyst</b><br><span class="mut">${esc(p.platform)} ${esc(p.format)}${p.date?`, ${esc(nice(p.date))} at ${esc(p.time)}`:''}</span></span></div>`;
  const vis=m.length?`<div class="slides" id="slides" tabindex="0" aria-label="Creative">${m.map((x,i)=>/^video/.test(x.type||'')?`<video controls preload="metadata" src="${blob(x.id)}"></video>`:`<img alt="Creative ${i+1} of ${m.length}" src="${blob(x.id)}">`).join('')}</div>${m.length>1?`<div class="sbar"><button data-slide="-1" aria-label="Previous slide">←</button><span class="mut">${m.length} slides</span><button data-slide="1" aria-label="Next slide">→</button></div>`:''}`:needsMedia(p)?`<div class="none">${p.format==='Story'?'Made in the Instagram app from the notes below.':'No creative yet.'}</div>`:'';
  const cap=`<div class="cap"${p.platform==='LinkedIn'?'':' style="padding-top:14px"'}>${esc(p.caption)||'<span class="mut">No caption yet.</span>'}</div>`;
  const ask=poll?.length?`<div class="poll"><b>${esc(poll[0].replace(/^Poll\s*•\s*/,''))}</b>${poll.slice(1).map(o=>`<div>${esc(o)}</div>`).join('')}</div>`:'';
  const notes=!poll&&p.brief?`<div class="below"><h3>Script and production notes</h3><ol class="notes">${lines(p.brief).map(x=>`<li>${esc(x)}</li>`).join('')}</ol></div>`:'';
  return`<div class="mock">${head}${p.platform==='LinkedIn'?cap+vis+ask:vis+cap+ask}</div>${notes}`}
function frame(){const p=draft,i=order.indexOf(open),ed=mode==='edit';
  $('post').innerHTML=`<div class="ph1"><h2>Preview · ${isNew?'New post':esc(p.title||'Untitled')}</h2><div class="row">${!ed&&order.length>1&&i>=0?`<button class="ic" data-go="-1" aria-label="Previous post" ${i<1?'disabled':''}>${ic('l')}</button><button class="ic" data-go="1" aria-label="Next post" ${i>=order.length-1?'disabled':''}>${ic('r')}</button>`:''}<button class="ic" id="x-close" aria-label="Close">${ic('x')}</button></div></div>
  <div class="pb">${ed?'<div id="form"></div><div class="stage" id="stage"></div>':'<div class="stage" id="stage"></div><div class="info" id="info"></div>'}</div><div class="pfoot" id="foot">${ed?'<div class="row"><button id="x-back">Cancel</button><button class="p" id="x-save">Save</button></div>':''}</div>`;
  if(ed){form();$('stage').innerHTML=mock(p)}else refresh()}
// What changed since the version someone last decided on.
function changes(p,old){let a;try{a=JSON.parse(old)}catch{return''}const b=JSON.parse(content(p)),L=['Platform','Format','Date','Time','Caption','Tracking link','Script and notes','Creative','Public links'],S=v=>Array.isArray(v)?count1('file',v.length):String(v||'nothing');
  return L.map((n,i)=>JSON.stringify(a[i])===JSON.stringify(b[i])?'':n==='Creative'||n==='Public links'?`<b>${n}</b>: files changed`:`<b>${n}</b>\n<del>${esc(S(a[i]))}</del>\n<ins>${esc(S(b[i]))}</ins>`).filter(Boolean).map(x=>`<div class="chg">${x}</div>`).join('')}
function refresh(){if(mode==='edit')return;
  const p=posts.get(open);if(!p)return;draft=JSON.parse(JSON.stringify(p));base=full(p);
  if(drawn!==base){$('stage').innerHTML=mock(p);drawn=base}
  const s=status(p),v=verdict(p),w=issue(p),hand=byHand(p),keep=['e-live','e-note','c-text','o-text'].map(i=>[i,$(i)?.value||'']),keepUrl=keep[0][1],foc=root.activeElement?.id,cs=comments.filter(c=>c.post===p.id).sort((a,b)=>a.at-b.at),nc=cs.filter(c=>!c.done).length;
  const at={make:0,draft:0,review:1,changes:1,approved:2,sending:3,scheduled:3,published:4}[s];
  let h=`<div><p class="send">${s==='published'?'Published':s==='scheduled'?'Goes out':'Planned for'} ${esc(long(p.date))} at ${esc(p.time)} IST</p><p style="margin-top:8px">${tag(s)}</p></div>
  <div class="steps5">${['Make','Review','Approved','Scheduled','Live'].map((x,i)=>`<span class="${i<at||s==='published'?'y':i===at?'now':''}">${x}</span>`).join('')}</div>
  <div class="ptabs" role="tablist">${[['details','Details'],['comments','Comments'+(nc?` (${nc})`:'')],['history','History']].map(([k,t])=>`<button role="tab" data-ptab="${k}" aria-selected="${ptab===k}">${t}</button>`).join('')}</div>`;
  if(ptab==='comments')h+=`<div>${cs.map(c=>`<div class="com${c.done?' done':''}"><b>${esc(who(c.by))}</b> <span class="mut">${esc(when(c.at))}</span><p>${esc(c.text)}</p><button class="link mut" data-done="${esc(c.id)}">${c.done?'Reopen':'Mark as resolved'}</button></div>`).join('')||'<p class="mut">No comments yet. A comment doesn’t change the approval.</p>'}<label style="margin-top:16px">Add a comment<textarea id="c-text" rows="3"></textarea></label><button id="x-com">Post comment</button></div>`;
  else if(ptab==='history')h+=`<ul class="log" style="margin:0">${(p.log||[]).slice().reverse().map(l=>`<li>${esc(l.text)}<br><span class="mut">${esc(l.by?who(l.by):'Import')}, ${esc(when(l.at))}</span></li>`).join('')||'<li>No activity yet.</li>'}</ul>`;
  else{
  if(p.archived)h+='<div class="note warn">This post is archived.</div>';
  if(w)h+=`<div class="note ${w[0]==='red'?'bad':'warn'}">${esc(w[1])}</div>`;
  if(v.ok)h+=`<p>Approved by ${esc(who(v.ok.by))}, ${esc(when(v.ok.at))}.</p>`;
  if(v.no)h+=`<div class="note bad"><b>${esc(who(v.no.by))} asked for:</b><br>${esc(v.no.note)}</div>`;
  if(!v.ok&&!v.no&&v.old)h+=`<div><p class="mut">${v.old.decision==='approved'?'An earlier version was approved. It has changed since, so it needs approval again.':'Earlier request from '+esc(who(v.old.by))+': '+esc(v.old.note)}</p><details style="margin:10px 0 0"><summary>See what changed</summary>${changes(p,v.old.content)}</details></div>`;
  if(s==='published'&&safe(p.publishUrl))h+=`<a href="${esc(p.publishUrl)}" target="_blank" rel="noopener">Open the live post</a>`;
  const liveBox=`<label>Link to the live post<input id="e-live" placeholder="https://"></label><button id="x-live">Record the live link</button>`;
  const stop=s==='approved'&&!hand?blocker(p):'';
  if(s==='published'){const m=(metrics.posts||[]).find(x=>x.id===p.scheduledId)?.m;h+=`<div><h3>Result</h3>${m?`<p style="margin:6px 0">Seen ${esc(m.seen??0)} times, ${esc(m.reactions??0)} reactions, ${esc(m.comments??0)} comments.</p>`:''}<label style="margin-top:8px">${esc(p.measure||'What happened')}<input id="o-text" placeholder="${esc(p.outcome||'For example, 12')}"></label><button id="x-out">Save result</button></div>`}
  else h+=`<div><h3>Before it goes out</h3><ul class="chk">${needs(p).map(x=>`<li class="${x[1]?'y':''}"><i>${x[1]?'✓':''}</i><span>${esc(x[0])}${x[2]?`<br><span class="why red">${esc(x[2])}</span>`:''}</span></li>`).join('')}</ul>${canSend(p)?`<button id="x-send" style="margin-top:10px" ${sending?'disabled':''}>${sending===p.id?'Sending…':'Send to Buffer'}</button><p class="mut" style="margin-top:6px">This only sends the files. It doesn’t schedule the post.</p>`:''}</div>`;
  if(s==='approved'&&hand)h+=`<div><h3>Post it</h3><p class="mut" style="margin:6px 0 10px">${esc(hand)}</p><div class="row" style="margin-bottom:14px"><button id="x-copy">Copy caption</button></div>${liveBox}</div>`;
  if(s==='approved'&&!hand)h+=`${stop?`<div class="note warn">${esc(stop)}</div>`:''}<details ${keepUrl||foc==='e-live'?'open':''}><summary>Manual scheduling instructions</summary><p class="mut" style="margin:6px 0 10px">Schedule it in ${esc(p.platform)} yourself, then mark it here.</p><div class="row" style="margin-bottom:14px"><button id="x-copy">Copy caption</button><button id="x-sched" ${stop?'disabled':''}>Mark as scheduled</button></div>${liveBox}</details>`;
  if(s==='sending'||s==='scheduled'&&p.scheduledId)h+=mcp?'<div><button id="x-sync">Check Buffer</button></div>':'<p class="mut">Buffer holds this post. Check or cancel it on the <a href="'+claudeUrl+'" target="_blank" rel="noopener">earlier calendar page</a>.</p>';
  if(s==='scheduled')h+=p.scheduledId?`<details ${keepUrl||foc==='e-live'?'open':''}><summary>Add the live link yourself</summary>${liveBox}</details>`:`<div>${liveBox}</div>`;
  const meta=[['Maker',p.owner||'Nobody yet'],['Ready by',p.due&&nice(p.due)],['Measure',p.measure],['Result',s==='published'&&p.outcome],['Audience',p.audience],['Post ID',p.code],['Tracking link',p.link]].filter(x=>x[1]);
  h+=`<div>${meta.map(x=>`<p style="overflow-wrap:anywhere;margin-bottom:8px"><span class="mut">${x[0]}</span><br>${esc(x[1])}</p>`).join('')}</div>`;
  if(!['approved','sending','scheduled','published'].includes(s))h+=`<details ${keepUrl||foc==='e-live'?'open':''}><summary>Already posted this?</summary><p class="mut" style="margin-bottom:10px">It has no approval on record. The history will say so.</p>${liveBox}</details>`}
  $('info').innerHTML=h;
  let f='';const ed=me.canEdit?'<button id="x-edit">Edit</button>':'',can=isApprover();
  if(!me.canEdit&&!(can&&['review','changes','approved'].includes(s)))f='<div class="row"><p class="mut">You can read and comment. Your role can’t change posts.</p></div>';
  else if(p.archived)f=`<div class="row"><button class="p" data-restore="${esc(p.id)}">Restore</button></div>`;
  else if(noting&&can&&s!=='published')f=`<label>What should change?<textarea id="e-note" rows="3"></textarea></label><div class="row"><button id="x-unnote">Back</button><button class="p" id="x-no">Send request</button></div>`;
  else if(s==='make')f=`<div class="row">${ed}<button data-stage="draft">Mark as draft</button><button class="p" data-stage="review">Send for approval</button></div>`;
  else if(s==='draft')f=`<div class="row">${ed}<button class="p" data-stage="review">Send for approval</button></div>`;
  else if(['review','changes'].includes(s))f=`<div class="row"><p class="mut">${can?'You approve exactly what you see here. Any later edit cancels it.':'Only an approver can approve this.'}</p>${ed}${can?'<button class="bad" id="x-note">Request changes</button><button class="p" id="x-ok">Approve</button>':''}</div>`;
  else if(s==='approved')f=`<div class="row"><p class="mut">Editing the post cancels its approval.</p>${ed}${can?'<button class="bad" id="x-note">Request changes</button>':''}${hand||!me.canEdit?'':'<button class="p" id="previewSlot">Set date and time</button>'}</div>`;
  else if(s==='sending')f='<div class="row"><p class="mut">Locked until Buffer has been checked.</p></div>';
  else if(s==='scheduled'&&p.scheduledId)f=`<div class="row"><p class="mut">Locked while it is in Buffer.</p>${can&&v.ok?'<button class="bad" id="x-note">Withdraw approval</button>':''}${mcp?'<button class="bad" id="x-cancel">Cancel in Buffer</button>':''}</div>`;
  else if(s==='scheduled')f=`<div class="row"><p class="mut">Locked while scheduled. To change it, cancel it in ${esc(p.platform)} first.</p>${can?'<button class="bad" id="x-note">Withdraw approval</button>':''}<button id="x-unlock">I cancelled it, unlock</button></div>`;
  else f='<div class="row"><p class="mut">This post is live, so it can’t be edited.</p></div>';
  $('foot').innerHTML=f;for(const[i,x]of keep)if(x&&$(i))$(i).value=x;if(keep.some(k=>k[0]===foc))$(foc)?.focus()}
function form(){const p=draft,opt=(a,v)=>a.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
  $('form').innerHTML=`<div class="two"><label>Platform<select id="e-platform">${opt(Object.keys(FORMATS),p.platform)}</select></label><label>Format<select id="e-format">${opt(FORMATS[p.platform]||[],p.format)}</select></label>
  <label>Date<input type="date" id="e-date" value="${esc(p.date)}"></label><label>Time (IST)<input type="time" id="e-time" value="${esc(p.time)}"></label></div>
  <label>Title or opening line<input id="e-title" value="${esc(p.title)}"></label>
  <label>Caption, exactly as it will be posted<textarea id="e-caption" rows="10">${esc(p.caption)}</textarea><span class="mut" id="count"></span></label>
  <h3>Creative</h3><div class="media" id="media"></div>${me.canEdit?'<label>Add images or video<input type="file" id="e-file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4" multiple></label>':''}
  <label>Script, slides or production notes<textarea id="e-brief" rows="5">${esc(p.brief)}</textarea></label>
  <div class="two"><label>Who is making it<input id="e-owner" list="makers" value="${esc(p.owner)}"></label><label>Ready by<input type="date" id="e-due" value="${esc(p.due)}"></label><label>What will you measure?<input id="e-measure" value="${esc(p.measure)}" placeholder="For example, paid seats"></label><label>Audience<input id="e-audience" value="${esc(p.audience)}"></label><label>Post ID<input id="e-code" value="${esc(p.code)}"></label><label>Tracking link<input id="e-link" value="${esc(p.link)}"></label></div>
  ${isNew?'':'<div class="row"><button id="x-dup">Duplicate</button><button id="x-arch" class="bad">Archive</button></div>'}`;media();count()}
function media(){const l=draft.media||[];$('media').innerHTML=l.map((m,i)=>`<figure>${/^video/.test(m.type||'')?`<video preload="metadata" src="${blob(m.id)}"></video>`:`<img alt="Creative ${i+1}" src="${blob(m.id)}">`}<button data-rm="${i}" aria-label="Remove creative ${i+1}">Remove</button></figure>`).join('')||'<p class="mut">None added.</p>'}
function read(){if(!$('e-title'))return;for(const k of['title','platform','format','date','time','caption','brief','link','owner','due','measure','audience','code'])draft[k]=$('e-'+k).value}
const dirty=()=>{if(!draft||mode!=='edit')return false;read();return isNew?!!(draft.title||draft.caption||draft.media.length):full(draft)!==base};
function count(){const n=$('e-caption').value.length,m=LIMIT[$('e-platform').value];$('count').textContent=n+(m?' of '+m:'')+' characters'+(m&&n>m?'. Too long to post.':'');$('count').style.color=m&&n>m?'var(--bad)':''}

/* planning, people and results */
const get1=async id=>{await load();const p=posts.get(id);if(!p)throw Error('This post is gone.');return p};
async function move(id,date,sure){const p=await get1(id);if(p.date===date)return;
  if(LOCK.includes(p.stage))return toast('This post is locked. Cancel it in Buffer first.');
  if(date<istDay(Date.now()))return toast('That day has passed.');
  if(verdict(p).ok&&!sure){moving=[id,date];return modal(`<h2>Move this to ${esc(nice(date))}?</h2><p>It is approved for ${esc(nice(p.date))}. Moving it cancels the approval, so it will need approving again.</p><div class="row"><button data-x>Keep the date</button><button class="p" id="x-move">Move it</button></div>`)}
  await run('post.move',{id,version:p.version,date});toast('Moved to '+nice(date)+'.',sure?null:()=>act(()=>move(id,p.date)))}
const sendStop=reviewBlocker;
async function toStage(id,stage){const p=await get1(id);if(LOCK.includes(p.stage))return toast('This post is locked.');if(p.stage===stage)return;const w=stage==='review'?sendStop(p):'';if(w)return toast(w);
  await run('post.stage',{id,version:p.version,stage})}
async function bulk(fn,done){let n=0,no=0;for(const id of[...sel]){const p=await get1(id);if(await fn(p)===false)no++;else n++}sel.clear();toast(done(n)+(no?` ${no} skipped.`:''))}
function activity(){const l=events().slice(0,40);modal(`<div class="row between"><h2>Activity</h2><button data-x>Close</button></div>${l.length?`<div class="list">${l.map(evRow).join('')}</div>`:'<p class="mut">Nothing has happened yet.</p>'}`);seen(Date.now());$('x-bell').classList.remove('new1')}

const at=p=>({id:p.id,version:p.version});
const fresh=()=>get1(open);
async function act(fn){if(busy)return;busy=true;try{await fn()}catch(e){toast(err(e))}finally{busy=false;render()}}
async function save(){read();if(!draft.date||!draft.time)return toast('Choose a date and time.');if(!draft.title.trim())return toast('Add a title first.');
  const body=()=>Object.fromEntries(['code','title','platform','format','date','time','caption','brief','link','audience','owner','due','measure','media'].map(k=>[k,draft[k]??(k==='media'?[]:'')]));
  if(isNew){calendarBase=draft.date;page=0;const id=draft.id;await run('post.create',{id,post:body(),...(draft.idea?{idea:draft.idea}:{})});openPost(id);return toast('Saved.')}
  const now=await fresh();
  if(['scheduled','sending','published'].includes(now.stage))return toast('This was scheduled while you were editing, so it is locked.');
  if(full(now)!==base)return toast('Someone else changed this post. Copy your text, close it and open it again.');
  if(full(draft)!==base)await run('post.edit',{...at(now),post:body()});
  openPost(open);toast('Saved.')}
async function decide(decision){const p=await fresh(),note=$('e-note')?.value.trim()||'';
  if(full(p)!==drawn)return toast('This post just changed. Read it again first.');
  if(decision==='changes'&&!note)return toast('Say what should change.');
  if(decision==='approved'&&over(p))return toast('The caption is too long for '+p.platform+'. Ask for changes instead.');
  const was=status(p);await run('post.decide',{...at(p),decision,note,content:content(p)});noting=false;
  const i=order.indexOf(open),next=was==='review'&&[...order.slice(i+1),...order.slice(0,Math.max(i,0))].find(x=>posts.has(x)&&!posts.get(x).archived&&status(posts.get(x))==='review');
  if(next)openPost(next);toast((decision==='approved'?'Approved.':'Sent back for changes.')+(next?' Showing the next one.':''))}

/* Buffer still publishes from the earlier calendar page; here we only read what it already holds. */
const tracked=()=>live().filter(p=>p.stage==='sending'||p.stage==='scheduled'&&p.scheduledId);
// Buffer deletes files that no post uses after seven days. The first files were sent on 27 December, before times were kept.
const KEEP=6.5*864e5,FIRST=Date.parse('2026-12-27T17:28+05:30'),ids=p=>(p.media||[]).map(m=>m.id).join();
const files=p=>{const b=p.bufferFiles;return b?.for===ids(p)&&(LOCK.includes(p.stage)||Date.now()-(b.at||FIRST)<KEEP)?b.assets||[]:[]};
const canSend=()=>false;
const blocker=p=>over(p)?'The caption is too long for '+p.platform+'.':slot(p)<Date.now()?'Its time has passed. Edit it, then get it approved again.':'';

function modal(h){$('small').innerHTML=h;if(!$('small').open)$('small').showModal()}
function teamBody(){const ids=[...new Set([...team.approvers,...people.map(p=>p.id)])],asked=people.some(p=>p.id===me.id)||team.approvers.includes(me.id);
  return`<p class="mut" style="margin-top:8px">One approval is enough. Each person can only record their own decision.</p><div>${ids.map(i=>`<div class="line"><span><b>${esc(who(i))}</b><br><span class="mut">${team.approvers.includes(i)?'Approver':'Asked to be an approver'}</span></span>${me.isOwner?`<button data-team="${esc(i)}">${team.approvers.includes(i)?'Remove':'Make approver'}</button>`:''}</div>`).join('')||'<p class="mut">Nobody yet.</p>'}</div>${asked||!me.id?'':`<button id="x-ask" style="margin-top:12px">${me.isOwner?'Make me an approver':'Ask to be an approver'}</button>`}`}
function teamDialog(){modal(`<div class="row between"><h2>Approvers</h2><button data-x>Close</button></div>${teamBody()}`)}
const setApprover=async(staff,approved)=>{await run('approver.set',{staff,approved});if($('small').open)teamDialog()};
function nudge(){const l=live().filter(p=>status(p)==='review');if(!l.length)return toast('Nothing is waiting for approval.');
  const t=`${l.length} post${l.length>1?'s':''} waiting for your approval:\n`+l.slice(0,10).map(p=>`• ${nice(p.date)}, ${p.time}: ${p.platform} ${p.format}, ${p.title}`).join('\n')+(l.length>10?`\n…and ${l.length-10} more`:'')+'\n\nOpen the dashboard to approve or ask for changes: '+location.origin+'/admin/content#review';
  navigator.clipboard.writeText(t).then(()=>toast('Reminder copied. Paste it into WhatsApp.'),()=>toast('Copying was blocked by the browser.'))}
function leave(fn){if(!dirty())return fn();after=fn;modal('<h2>Discard your edits?</h2><p>You have changes that are not saved.</p><div class="row"><button data-x>Keep editing</button><button class="bad" id="x-discard">Discard</button></div>')}
const shut=()=>{open=null;draft=null;isNew=false;mode='view';$('post').close()};
const ON={
'x-close':()=>leave(shut),'x-back':()=>leave(()=>isNew?shut():openPost(open)),'x-edit':()=>openPost(open,'edit'),'x-save':()=>act(save),
'x-discard':()=>{$('small').close();mode='view';after()},
'x-dup':()=>{read();const{id,log,stage,publishUrl,updatedAt,scheduledId,sentAt,queueProblem,outcome,...r}=draft;newPost({...r,code:'',title:r.title+' (copy)'})},
'x-arch':()=>modal('<h2>Archive this post?</h2><p>It leaves every view. You can restore it from Board, under Archive.</p><div class="row"><button data-x>Keep it</button><button class="bad" id="x-arch2">Archive</button></div>'),
'x-arch2':()=>act(async()=>{await run('post.archive',{...at(posts.get(open)),archived:true});$('small').close();shut()}),
'x-note':()=>{noting=true;refresh();$('e-note').focus()},'x-unnote':()=>{noting=false;refresh()},
'x-ok':()=>act(()=>decide('approved')),'x-no':()=>act(()=>decide('changes')),
'x-copy':()=>navigator.clipboard.writeText(posts.get(open).caption).then(()=>toast('Caption copied.'),()=>toast('Copying was blocked by the browser.')),
'x-sched':()=>act(async()=>{const p=await fresh();if(status(p)!=='approved')return toast('This version is no longer approved.');await run('post.scheduled',at(p));toast('Marked as scheduled.')}),
'x-unlock':()=>act(()=>run('post.unlock',at(posts.get(open)))),
'x-live':()=>{const u=$('e-live').value.trim();if(!safe(u)||!URL.canParse(u))return toast('Use a valid HTTPS link.');if(!['scheduled','approved'].includes(status(posts.get(open))))return toast('Check approval first.');act(()=>run('post.live',{...at(posts.get(open)),url:u}))},
'x-undo':()=>undo?.(),'x-move':()=>{const m=moving;$('small').close();act(()=>move(m[0],m[1],true))},'x-bell':activity,
'x-more':()=>modal(`<div class="row between"><h2>More</h2><button data-x>Close</button></div><div class="chan">${[...(ideas.some(x=>!x.gone&&!x.post)?['ideas']:[]),'media','settings'].map(k=>`<button data-tab="${k}">${TABS[k]}</button>`).join('')}</div>`),
'x-com':()=>act(async()=>{const text=$('c-text').value.trim();if(!text)return toast('Write a comment first.');await run('comment.add',{post:open,text});if($('c-text'))$('c-text').value=''}),
'x-out':()=>act(async()=>{const v=$('o-text').value.trim();if(!v)return toast('Write the result first.');await run('post.outcome',{...at(posts.get(open)),outcome:v});if($('o-text'))$('o-text').value=''}),
'x-task':()=>act(async()=>{const v=$('k-new').value.trim();if(!v)return $('k-new').focus();await run('task.add',{title:v});if($('k-new'))$('k-new').value=''}),
'x-idea':()=>act(async()=>{const v=$('i-title').value.trim();if(!v)return toast('Write the idea first.');await run('idea.add',{title:v,note:$('i-note').value.trim(),platform:$('i-pf').value});for(const i of['i-title','i-note'])if($(i))$(i).value=''}),
'x-bown':()=>{const o=$('s-owner').value.trim();if(!o)return toast('Type the maker’s name.');act(()=>bulk(p=>run('post.maker',{...at(p),owner:o}),n=>'Maker set on '+count1('post',n)+'.'))},
'x-bsend':()=>act(()=>bulk(p=>!['make','draft'].includes(p.stage)||sendStop(p)?false:run('post.stage',{...at(p),stage:'review'}),n=>count1('post',n)+' sent for approval.')),
'x-barch':()=>modal(`<h2>Archive ${count1('post',sel.size)}?</h2><p>They leave every view. You can restore them from the archive. Scheduled posts are skipped.</p><div class="row"><button data-x>Keep them</button><button class="bad" id="x-barch2">Archive</button></div>`),
'x-barch2':()=>{$('small').close();act(()=>bulk(p=>LOCK.includes(p.stage)?false:run('post.archive',{...at(p),archived:true}),n=>count1('post',n)+' archived.'))},
'x-bclr':()=>{sel.clear();render()},
'x-ask':()=>act(async()=>{if(me.isOwner)return setApprover(me.id,true);await run('approver.ask',{});toast('Request sent.');if($('small').open)$('small').close()})};
on('click',ev=>{const b=ev.target.closest('button');if(!b)return;const d=b.dataset;
  if(ON[b.id])return ON[b.id]();
  if(d.tab){go2(d.tab);return}
  if(d.pf){$('f-p').value=$('f-p').value===d.pf?'':d.pf;return render()}
  if(d.stat){$('f-s').value=d.stat;plist=true;arch=false;go2('board');return}
  if(d.jump){$('small').close();order=[];return openPost(d.jump)}
  if(d.add)return loaded?newPost({date:d.add}):toast('Still loading.');
  if(d.plist){plist=d.plist==='1';arch=false;return render()}
  if('arch'in d){arch=!arch;return render()}
  if(d.ptab){ptab=d.ptab;return refresh()}
  if(d.done)return act(()=>run('comment.done',{id:d.done,done:!comments.find(c=>c.id===d.done).done}));
  if(d.gone)return act(()=>run('idea.removed',{id:d.gone,removed:true}).then(()=>toast('Idea removed.',()=>act(()=>run('idea.removed',{id:d.gone,removed:false})))));
  if(d.plan){const x=ideas.find(i=>i.id===d.plan);return newPost({title:x.title,brief:x.note||'',platform:x.platform,idea:x.id})}
  if(d.restore)return act(async()=>{await run('post.archive',{...at(posts.get(d.restore)),archived:false});toast('Restored.')});
  if(d.open){order=[...new Set([...$('view').querySelectorAll('[data-open]')].map(x=>x.dataset.open))];return openPost(d.open)}
  if(d.go)return openPost(order[order.indexOf(open)+ +d.go]);
  if(d.slide){const s=$('slides');return s.scrollBy({left:d.slide*s.clientWidth,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}
  if(b.id==='goToday'){calendarBase=istDay(Date.now());page=0;return render()}
  if(d.page){if(d.page==='0')calendarBase='';page=d.page==='0'?0:page+ +d.page;return render()}
  if(d.cal){if(d.cal!==cal&&(d.cal==='week')!==(cal==='week'))page=0;cal=d.cal;return render()}
  if('x' in d)return $('small').close();
  if('new' in d)return loaded?newPost():toast('Still loading.');
  if('teamOpen' in d)return teamDialog();
  if('nudge' in d)return nudge();
  if(d.rm){read();draft.media.splice(+d.rm,1);media();$('stage').innerHTML=mock(draft);return}
  if(d.stage)return act(()=>toStage(open,d.stage));
  if(d.team)return act(()=>setApprover(d.team,!team.approvers.includes(d.team)))});
$('post').addEventListener('cancel',e=>{if(e.target===$('post')){e.preventDefault();leave(shut)}});
on('input',e=>{const i=e.target.id;if(['f-q','f-p','f-s'].includes(i))return render();if(!i.startsWith('e-')||mode!=='edit'||i==='e-file')return;
  if(i==='e-platform')$('e-format').innerHTML=FORMATS[e.target.value].map(f=>`<option>${f}</option>`).join('');
  read();count();$('stage').innerHTML=mock(draft)});
on('change',async e=>{const c=e.target;
  if(c.id==='r-sort'){rsort=c.value;return render()}
  if(c.id==='s-all'){sel.clear();if(c.checked)shown().forEach(p=>sel.add(p.id));return render()}
  if(c.dataset.sel){c.checked?sel.add(c.dataset.sel):sel.delete(c.dataset.sel);return render()}
  if(c.dataset.task)return act(()=>run('task.done',{id:c.dataset.task,done:c.checked}));
  if(c.id!=='e-file')return;const el=e.target,d=draft;el.disabled=true;toast('Uploading…');
  try{for(const f of [...el.files]){const a=await upload(f);if(draft!==d)return;read();(draft.media??=[]).push(a);media();$('stage').innerHTML=mock(draft)}toast('Added. Save the post to keep it.')}catch(x){toast('Upload failed. '+err(x))}finally{el.disabled=false;el.value=''}});
on('keydown',e=>{const b={'k-new':'x-task','i-title':'x-idea','i-note':'x-idea'}[e.target.id];if(b&&e.key==='Enter'&&!e.isComposing)$(b).click()});
// Drag a post to another day, or a card to another stage.
let dragId=null;const zone=e=>dragId&&e.target.closest?.('[data-day],[data-col]'),clear=()=>root.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));
on('dragstart',e=>{const b=e.target.closest?.('[draggable=true]');if(!b)return;dragId=b.dataset.open;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragId);b.classList.add('drag')});
on('dragover',e=>{const z=zone(e);if(!z)return;e.preventDefault();if(!z.classList.contains('drop')){clear();z.classList.add('drop')}});
on('drop',e=>{const z=zone(e),i=dragId;if(!z)return;e.preventDefault();dragId=null;clear();act(()=>z.dataset.day?move(i,z.dataset.day):toStage(i,z.dataset.col))});
on('dragend',()=>{dragId=null;clear();root.querySelectorAll('.drag').forEach(x=>x.classList.remove('drag'))});
const go2=k=>{tab=k;page=0;if($('small').open)$('small').close();render();scrollTo(0,0);if(k!=='settings'&&location.hash!=='#'+k)history.pushState(null,'','#'+k)}; // pushState, not location.hash: Next's router ignores Back to an entry it did not record
const hash=()=>{const k=location.hash.slice(1);if(k!==tab&&k in TABS){tab=k;page=0;render()}};win('hashchange',hash);
let was=small();win('resize',()=>{if(small()!==was){was=small();render()}});

$('f-p').innerHTML='<option value="">All platforms</option>'+Object.keys(FORMATS).map(p=>`<option>${p}</option>`).join('');
$('f-s').innerHTML='<option value="">All statuses</option>'+Object.entries(ST).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
function fail(m){const n=$('notice');n.hidden=false;n.className='note bad';n.textContent=m}
function slotPicker(){
 const p=posts.get(open)
 if(!p||status(p)!=='approved'||byHand(p))return
  modal('<h2>Set date and time</h2><p>'+esc(p.platform)+' · India time</p><div class="row" style="margin:16px 0"><button id="keepTime">Approved slot</button><button id="nextTime">Next free day</button></div><label>Publishing slot<input type="datetime-local" id="booking" value="'+esc(p.date+'T'+p.time)+'"></label><p id="advice">Changing the approved time requires fresh approval.</p><div class="row"><button data-x>Cancel</button><button class="primary" id="book">Confirm</button></div>')
 $('keepTime').onclick=()=>$('booking').value=p.date+'T'+p.time
 $('nextTime').onclick=()=>{
 let time=Math.max(Date.now(),Date.parse(p.date+'T00:00:00+05:30'))
 do{time+=DAY}while(live().some(x=>x.platform===p.platform&&x.date===istDay(time)&&x.time===p.time))
 $('booking').value=istDay(time)+'T'+p.time
 }
 $('book').onclick=async()=>{
 const v=$('booking').value
 if(!v||Date.parse(v+'+05:30')<=Date.now())return $('advice').textContent='Select a future time.'
 if(status(p)!=='approved'||p!==posts.get(p.id))return $('advice').textContent='Reopen the latest version.'
 if(live().some(x=>x.id!==p.id&&x.platform===p.platform&&x.date+'T'+x.time===v&&x.stage==='scheduled'))return $('advice').textContent='This channel already has a booking.'
 if(v===p.date+'T'+p.time){$('small').close();$('info').querySelector('details:has(#x-sched)')?.setAttribute('open','');return toast('The time is confirmed. Schedule it, then press Mark as scheduled.')}
 const [date,time]=v.split('T');$('small').close()
 return act(async()=>{const now=await fresh();if(status(now)!=='approved')return toast('This version is no longer approved.')
 await run('post.edit',{...at(now),post:{...now,date,time}});toast('Slot changed. It needs approving again.')})
 }
}

on('click',e=>{if(e.target.closest('#previewSlot'))slotPicker()});
take(initial, 0);
hash(); render();
const timer = setInterval(() => { if (!document.hidden && !busy) load().then(render, () => {}); }, REFRESH);
return () => { stop.abort(); clearInterval(timer); clearTimeout(tt); root.innerHTML = ''; };
}
