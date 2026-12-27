'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dk=d=>{d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fmt=n=>Math.round(+n||0).toLocaleString();
const r1=n=>Math.round(n*10)/10;
const okImg=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
const S={meals:{},weights:{},products:{},settings:{target:1800,goal:null}};
let sample=null,canImg=false;

/* ---------- storage: IndexedDB on this device ---------- */
const DB=new Promise((res,rej)=>{const r=indexedDB.open('calorie-tracker',1);r.onupgradeneeded=()=>r.result.createObjectStore('docs');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
DB.catch(()=>{});
async function store(mode,f){const d=await DB;return new Promise((res,rej)=>{const t=d.transaction('docs',mode),q=f(t.objectStore('docs'));t.oncomplete=()=>res(q&&q.result);t.onerror=t.onabort=()=>rej(t.error)})}
const NOSAVE="Couldn't save on this phone. Storage may be full or turned off in private browsing.";
function apply(id,o){if(o==null){delete S.meals[id];delete S.weights[id];delete S.products[id];return}
 if(o.kind==='product')S.products[id]=o;else if(o.kind==='meal')S.meals[id]=o;else if(o.kind==='weight')S.weights[id]=o;else if(o.kind==='settings')S.settings=Object.assign({target:1800,goal:null},o)}
async function put(id,o){apply(id,o);render();try{await store('readwrite',s=>s.put(o,id));note('Saved on this phone only.')}catch(e){note(NOSAVE)}}
async function del(id){apply(id,null);render();try{await store('readwrite',s=>s.delete(id))}catch(e){note(NOSAVE)}}
function note(t){$('syncNote').textContent=t}
async function loadAll(){
 const d=await DB;return new Promise((res,rej)=>{const o={},c=d.transaction('docs').objectStore('docs').openCursor();c.onsuccess=()=>{const r=c.result;if(!r)return res(o);o[r.key]=r.value;r.continue()};c.onerror=()=>rej(c.error)});
}
async function initStore(){
 render();
 try{const all=await loadAll();for(const id in all)if(all[id].kind!=='key')apply(id,all[id]);setKey(all.key&&all.key.v);note('Saved on this phone only.')}
 catch(e){setKey('');note(NOSAVE)}
 render();if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
}

/* ---------- photo estimates with your own Anthropic key ---------- */
const MODEL='claude-sonnet-5-6';
const b64=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(',')[1]);r.onerror=rej;r.readAsDataURL(b)});
function setKey(k){
 k=k||'';canImg=!!k;$('aiKey').value=k;$('aiHint').classList.toggle('hide',!!k);
 document.querySelectorAll('.ai').forEach(b=>b.classList.toggle('hide',!k));
 sample=k?async(prompt,opt)=>{
  const content=[];for(const b of opt.images||[])content.push({type:'image',source:{type:'base64',media_type:b.type||'image/jpeg',data:await b64(b)}});
  content.push({type:'text',text:prompt});
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:MODEL,max_tokens:4000,messages:[{role:'user',content}]})});
  if(!r.ok)throw Object.assign(new Error('api '+r.status),{code:r.status===429?'rate_limited':r.status===401||r.status===403?'bad_key':'api'});
  const j=await r.json();return{text:(j.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('')};
 }:null;
}

/* ---------- derived ---------- */
const loggedDays=()=>new Set(Object.values(S.meals).map(m=>m.day));
function streak(){const set=loggedDays(),d=new Date();if(!set.has(dk(d)))d.setDate(d.getDate()-1);let n=0;while(set.has(dk(d))){n++;d.setDate(d.getDate()-1)}return n}
const wSorted=()=>Object.values(S.weights).sort((a,b)=>a.day<b.day?-1:1);

/* ---------- weeks ---------- */
const DAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const addD=(k,n)=>{const d=pd(k);d.setDate(d.getDate()+n);return dk(d)};
const wd=k=>pd(k).getDay();
const ws=k=>addD(k,-((wd(k)-(S.settings.start==null?1:+S.settings.start)+7)%7));
const target=()=>+S.settings.target||1800;
function tgtFor(k){let t=null;for(const h of S.settings.hist||[])if(h.from<=k)t=h.t;return +t||target()}
const goals=()=>{const t=target(),r=n=>Math.round(n/5)*5;return{p:+S.settings.gp||r(t*.27/4),c:+S.settings.gc||r(t*.44/4),f:+S.settings.gf||r(t*.29/9)}};
const span=w=>{const a=pd(w),b=pd(addD(w,6)),m=d=>d.toLocaleDateString('en-US',{month:'short'});return m(a)+' '+a.getDate()+' to '+(m(a)===m(b)?'':m(b)+' ')+b.getDate()};
const weekName=w=>{const c=ws(dk());return w===c?'This week':w===addD(c,-7)?'Last week':'Week of '+pd(w).toLocaleDateString('en-US',{month:'short',day:'numeric'})};
const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
let tot={},wk=null,sel=null,rk=null;
function tally(){tot={};for(const m of Object.values(S.meals)){const d=tot[m.day]||(tot[m.day]={cal:0,p:0,c:0,f:0,n:0});d.cal+=+m.cal||0;d.p+=+m.protein||0;d.c+=+m.carbs||0;d.f+=+m.fat||0;d.n++}}
const week=w=>Array.from({length:7},(_,i)=>{const k=addD(w,i);return Object.assign({k,cal:0,p:0,c:0,f:0,n:0,tgt:tgtFor(k)},tot[k])});
const add=(a,f)=>a.reduce((s,x)=>s+f(x),0);
/* Past days with nothing logged are left out of the budget: counting them as zero would inflate what's left. */
function budget(w){
 const T=dk(),ds=week(w),use=ds.filter(d=>d.n||d.k>=T),skip=ds.filter(d=>!d.n&&d.k<T);
 const cap=add(use,d=>d.tgt),ate=add(ds,d=>d.cal),left=cap-ate,rest=ds.filter(d=>d.k>T),now=ds.find(d=>d.k===T);
 let pace=null;
 if(now)pace=rest.length?(left-Math.max(0,now.tgt-now.cal)+add(rest,d=>d.cal))/rest.length:left+now.cal;
 return{ds,use,skip,cap,ate,left,rest,now,pace:pace==null?null:Math.round(pace/10)*10};
}

/* ---------- render ---------- */
function render(){
 tally();const T=dk();
 if(!wk){wk=ws(T);sel=T}
 if(ws(wk)!==wk)wk=ws(wk);
 if(sel<wk||sel>addD(wk,6))sel=wk;
 renderWeek();renderRecap();renderProg();
 if($('v-prof').classList.contains('hide'))fillSet();
}
const IC={Breakfast:['cup','light-dark(#fff0c9,#443713)','light-dark(#7a5600,#f3cf74)'],Lunch:['bowl','light-dark(#ffe1d9,#4c251b)','light-dark(#a92f11,#ff9c84)'],Dinner:['fork','light-dark(#dde8fd,#1f2f50)','light-dark(#1f4fa8,#9dbdf8)'],Snack:['apple','light-dark(#ddf3e4,#1b3a28)','light-dark(#1b6b3e,#8fd6ab)']};
function renderWeek(){
 const T=dk(),B=budget(wk),cur=!!B.now,any=B.ds.some(d=>d.n);
 $('wT').textContent=weekName(wk);$('wR').textContent=span(wk);$('wNext').disabled=cur;
 $('wBig').textContent=cur||any?fmt(Math.abs(B.left)):'–';
 $('wLb').textContent=!cur&&!any?'nothing logged':'calories '+(cur?(B.left>=0?'left this week':'over this week'):(B.left>=0?'under for the week':'over for the week'));
 $('wSd').innerHTML=cur||any?`${fmt(B.ate)} logged<br>of ${fmt(B.cap)}`:'';
 const top=Math.max(...B.ds.map(d=>Math.max(d.tgt*1.19,d.cal))),px=v=>Math.round(v/top*100);
 $('wBars').innerHTML=`<div class="tl" style="top:${118-px(B.ds[6].tgt)}px"></div><div class="g">`+B.ds.map(d=>`<button data-day="${d.k}" class="${d.k===T?'td':''}" aria-pressed="${d.k===sel}" aria-label="${DAY[wd(d.k)]}, ${d.n?fmt(d.cal)+' calories':'nothing logged'}"><span class="c">${d.n?`<span class="n">${fmt(d.cal)}</span>`:''}<span class="b ${d.n?'':'e'}" style="height:${d.n?Math.max(6,px(d.cal)):px(d.tgt)}px"></span></span><span class="d">${'SMTWTFS'[wd(d.k)]}</span></button>`).join('')+'</div>';
 let p='';const t=target(),r=B.rest,when=r.length>1?DAY[wd(r[0].k)].slice(0,3)+' to '+DAY[wd(r.at(-1).k)].slice(0,3):r.length?'for '+DAY[wd(r[0].k)]:'';
 if(cur){
  if(B.pace<t*.8)p=`It's been a high week, and that's fine. No need to make it up. Aim for your usual <b>${fmt(t)}</b> from here.`;
  else if(!r.length)p=B.pace-B.now.cal>0?`Last day of the week, with <b>${fmt(B.pace-B.now.cal)}</b> to spend.`:'Last day of the week.';
  else p=(B.pace>t*1.05?'Room to spare: about ':B.pace<t*.95?'A bit over pace: about ':'On pace: about ')+`<b>${fmt(B.pace)} a day</b> ${when}`;
 }else p=any?`You averaged <b>${fmt(B.ate/B.use.length)} a day</b>${B.skip.length?` over ${B.use.length} logged day${B.use.length>1?'s':''}`:''}.`:'Tap a day, then + to fill it in.';
 if(B.skip.length&&(cur||any))p+=`<small>${B.skip.length<3?list(B.skip.map(d=>DAY[wd(d.k)])):B.skip.length+' days'} ${B.skip.length>1?'have':'has'} nothing logged, so ${B.skip.length>1?"they're":"it's"} left out of the budget.</small>`;
 $('wPace').innerHTML=p;
 const d=B.ds.find(x=>x.k===sel),df=d.tgt-d.cal,g=goals();
 $('dT').textContent=sel===T?'Today':DAY[wd(sel)];
 $('dS').textContent=d.n?fmt(Math.abs(df))+(df<0?' over':sel<T?' under':' left'):sel<T?'Nothing logged':fmt(sel>T&&B.pace>=t*.8?B.pace:d.tgt)+' to spend';
 $('dM').innerHTML=[['Protein',d.p,g.p,'--pro'],['Carbs',d.c,g.c,'--carb'],['Fat',d.f,g.f,'--fat']].map(m=>`<div><p>${m[0]}<b>${fmt(m[1])}g</b></p><i><i style="width:${Math.min(100,m[1]/m[2]*100)}%;--k:var(${m[3]})"></i></i></div>`).join('');
 const ms=Object.entries(S.meals).filter(([,m])=>m.day===sel).sort((a,b)=>a[1].t-b[1].t);
 $('meals').innerHTML=ms.length?ms.map(([id,m])=>{const im=m.img||m.thumb,ok=okImg(im),c=IC[m.type]||IC.Snack;return `<button data-open="${esc(id)}"><span class="t" style="--k:${c[1]};--kk:${c[2]}${ok?`;background-image:url(${im})`:''}">${ok?'':`<svg class="i"><use href="#${c[0]}"/></svg>`}</span><span class="x"><b>${esc(m.name)}</b><span>${esc(m.type||'Snack')}</span></span><span class="k">${fmt(m.cal)}</span></button>`}).join(''):`<div class="none">${sel>T?'Nothing here yet. Plan a meal with + to save room for it.':sel===T?'Nothing logged yet today. Tap + to add your first meal.':'Nothing logged. Tap + to fill it in.'}</div>`;
}
const doneDays=w=>week(w).filter(d=>d.n&&d.k<dk());
function pickRecap(){const c=ws(dk()),l=addD(c,-7);rk=doneDays(l).length||!doneDays(c).length?l:c}
function renderRecap(){
 if(!rk)return;rk=ws(rk);
 const now=ws(dk()),ds=doneDays(rk),n=ds.length,live=rk===now;
 $('rT').textContent=live?'This week so far':weekName(rk);$('rR').textContent=span(rk);$('rNext').disabled=rk>=now;
 $('rMore').classList.toggle('hide',!n);$('rLb').classList.toggle('hide',!n);
 const avg=n?add(ds,d=>d.cal)/n:0;$('rBig').textContent=n?fmt(avg):'–';
 let s;
 if(!n)s=live?'Your first full day shows up here tomorrow.':'Nothing logged that week, so there’s no recap.';
 else{
  const cap=add(ds,d=>d.tgt),diff=Math.round(add(ds,d=>d.cal)-cap),hi=ds.reduce((a,d)=>d.cal-d.tgt>a.cal-a.tgt?d:a),high=hi.cal-hi.tgt>=hi.tgt*.15;
  const end=live?'the week is':'the week still ended',amt=Math.abs(diff)<25?'right on budget':fmt(Math.abs(diff))+(diff>0?' over':' under');
  if(avg<cap/n*.7)s='That’s well under your target. If some meals went unlogged, you can add them from the Week tab.';
  else if(high)s=diff>hi.cal-hi.tgt?`${DAY[wd(hi.k)]} was the biggest day, and the week ${live?'is':'ended'} ${amt}.`:`${DAY[wd(hi.k)]} ran high, and ${end} ${diff>0?'just ':''}${amt}.`;
  else s=`No big spikes. ${live?'You’re':'You finished'} ${amt}.`;
  if(n<7&&!live)s+=` Based on ${n} logged day${n>1?'s':''}.`;
  const all=week(rk),ok=new Set(ds.map(d=>d.k)),x=d=>Math.round(d.cal-d.tgt),up=Math.max(1,...ds.map(x)),dn=Math.max(1,...ds.map(d=>-x(d))),k=Math.min(.12,58/up,22/dn);
  $('rTg').textContent=fmt(ds.at(-1).tgt)+' a day';
  $('rDv').innerHTML=all.map(d=>{const v=x(d),on=ok.has(d.k);return `<div><div class="u">${on&&v>=0?`<span>${v?'+'+fmt(v):'0'}</span><i style="height:${Math.round(v*k)}px"></i>`:''}</div><div class="z"></div><div class="l">${on&&v<0?`<i style="height:${Math.max(3,Math.round(-v*k))}px"></i><span>−${fmt(-v)}</span>`:on?'':'<span style="color:var(--mute)">–</span>'}</div><div class="w">${'SMTWTFS'[wd(d.k)]}</div></div>`}).join('');
  $('rNear').textContent=ds.filter(d=>Math.abs(x(d))<=150).length+' of '+n;
  $('rPro').textContent=fmt(add(ds,d=>d.p)/n)+'g';$('rProL').textContent='protein a day, goal '+goals().p+'g';
 }
 $('rTxt').textContent=s;
 const ws4=[3,2,1,0].map(i=>{const w=addD(rk,-7*i),q=doneDays(w);return{w,a:q.length?add(q,d=>d.cal)/q.length:0}}),mx=Math.max(1,...ws4.map(o=>o.a));
 $('rWa').innerHTML=ws4.map(o=>`<div class="${o.w===rk?'on':''}"><span>${pd(o.w).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span><i style="width:${o.a/mx*100}%"></i><b>${o.a?fmt(o.a):'–'}</b></div>`).join('');
}
let range=182;
function renderProg(){
 const w=wSorted(),g=+S.settings.goal,last=w.at(-1),first=w[0];
 $('pW').textContent=last?last.lb+' lbs':'–';
 $('pGoal').innerHTML=g?`Goal <b style="color:var(--ink)">${esc(g)} lbs</b>`:'Set a goal in Settings';
 let pct=null;if(g&&last&&first&&first.lb!==g)pct=Math.max(0,Math.min(100,(first.lb-last.lb)/(first.lb-g)*100));
 $('pBar').style.width=(pct||0)+'%';
 $('pPct').querySelector('b').textContent=pct==null?'–':Math.round(pct)+'%';
 const n=streak();$('pStreak').textContent=n;
 const set=loggedDays(),w0=ws(dk());
 $('pDots').innerHTML=Array.from({length:7},(_,i)=>{const k=addD(w0,i),on=set.has(k)&&k<=dk();return `<span class="${on?'on':''}">${'SMTWTFS'[wd(k)]}<i>${on?'✓':''}</i></span>`}).join('');
 const twoWk=w.filter(x=>pd(x.day)<=new Date(Date.now()-12096e5)).at(-1);
 $('pMsg').textContent=!w.length?'Log your weight a few mornings a week to see your trend.':g&&twoWk&&Math.abs(last.lb-g)<Math.abs(twoWk.lb-g)?"You're moving toward your goal. Keep it up!":'Consistency is what moves the line. Keep logging.';
 $('wlist').innerHTML=w.slice().reverse().slice(0,5).map(x=>`<div class="wl"><span>${pd(x.day).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><span><b>${esc(x.lb)}</b> lbs<button data-del="w_${esc(x.day)}" aria-label="Delete entry" style="width:44px"><svg class="i" style="width:16px;color:var(--mute)"><use href="#trash"/></svg></button></span></div>`).join('');
 drawW();
}
let pts=[];
function drawW(){
 const svg=$('wchart'),W=svg.clientWidth||320,H=220,g=+S.settings.goal;$('tip').classList.add('hide');
 let w=wSorted();if(range)w=w.filter(x=>pd(x.day)>=new Date(Date.now()-range*864e5));
 svg.setAttribute('viewBox',`0 0 ${W} ${H}`);pts=[];
 if(w.length<2){svg.innerHTML=`<text x="${W/2}" y="110" text-anchor="middle" fill="currentColor" opacity=".45" font-size="14">${w.length?'One more weigh-in to draw your trend':'No weigh-ins in this range yet'}</text>`;return}
 const vals=w.map(x=>x.lb).concat(g?[g]:[]);let lo=Math.floor((Math.min(...vals)-2)/5)*5,hi=Math.ceil((Math.max(...vals)+2)/5)*5;
 const t0=pd(w[0].day).getTime(),t1=Math.max(pd(w.at(-1).day).getTime(),t0+864e5);
 const L=40,R=W-8,X=t=>L+(t-t0)/(t1-t0)*(R-L),Y=v=>10+(hi-v)/(hi-lo)*(H-40);
 let s='';const step=Math.max(5,Math.ceil((hi-lo)/4/5)*5);
 for(let v=lo;v<=hi;v+=step)s+=`<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" opacity=".12" stroke-dasharray="3 4"/><text x="0" y="${Y(v)+4}" font-size="12" fill="currentColor" opacity=".5">${v}</text>`;
 const span=(t1-t0)/864e5,nt=Math.min(6,Math.max(2,Math.floor(W/70)));
 for(let i=0;i<nt;i++){const t=t0+(t1-t0)*i/(nt-1),d=new Date(t);s+=`<text x="${X(t)}" y="${H-6}" font-size="12" fill="currentColor" opacity=".5" text-anchor="${i===0?'start':i===nt-1?'end':'middle'}">${d.toLocaleDateString(undefined,span>75?{month:'short'}:{month:'short',day:'numeric'})}</text>`}
 pts=w.map(x=>({x:X(pd(x.day).getTime()),y:Y(x.lb),w:x}));
 let d=`M${pts[0].x},${pts[0].y}`;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mx=(a.x+b.x)/2;d+=` C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`}
 s+=`<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2fa36b" stop-opacity=".22"/><stop offset="1" stop-color="#2fa36b" stop-opacity="0"/></linearGradient></defs>`;
 s+=`<path d="${d} L${pts.at(-1).x},${H-30} L${pts[0].x},${H-30}Z" fill="url(#ga)"/>`;
 if(g)s+=`<line x1="${L}" x2="${R}" y1="${Y(g)}" y2="${Y(g)}" stroke="var(--fire)" stroke-width="1.5" stroke-dasharray="6 5"/><text x="${R}" y="${Y(g)-6}" text-anchor="end" font-size="12" fill="var(--fire)">Goal ${esc(g)}</text>`;
 s+=`<path d="${d}" fill="none" stroke="#2fa36b" stroke-width="3" stroke-linecap="round"/><g id="hl"></g>`;
 svg.innerHTML=s;
}
function hover(e){
 if(!pts.length)return;const svg=$('wchart'),r=svg.getBoundingClientRect(),x=e.clientX-r.left;
 let b=pts[0];for(const p of pts)if(Math.abs(p.x-x)<Math.abs(b.x-x))b=p;
 svg.querySelector('#hl').innerHTML=`<line x1="${b.x}" x2="${b.x}" y1="${b.y}" y2="${220-30}" stroke="#2fa36b" stroke-width="2"/><circle cx="${b.x}" cy="${b.y}" r="6" fill="var(--card)" stroke="#2fa36b" stroke-width="3"/>`;
 const t=$('tip');t.classList.remove('hide');t.style.left=Math.max(50,Math.min(r.width-50,b.x))+'px';t.style.top=b.y+'px';
 t.innerHTML=`<b>${esc(b.w.lb)} lbs</b><br><span style="opacity:.7">${pd(b.w.day).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</span>`;
}
const wro=new ResizeObserver(drawW);wro.observe($('wchart'));

/* ---------- meal detail ---------- */
let cur=null;
const atDay=(t,k)=>{const d=pd(k),o=new Date(t);d.setHours(o.getHours(),o.getMinutes(),o.getSeconds());return d.getTime()};
const guessType=()=>{const h=new Date().getHours();return h<11?'Breakfast':h<15?'Lunch':h<21?'Dinner':'Snack'};
const r2=n=>Math.round((+n||0)*100)/100;
const normItem=x=>({name:String(x.name||''),portion:String(x.portion||''),cal:r2(x.cal),p:r2(x.p??x.protein),c:r2(x.c),f:r2(x.f)});
function totals(){const s=cur.servings,T=k=>cur.items.reduce((a,x)=>a+(+x[k]||0),0)*s;return{cal:T('cal'),p:T('p'),c:T('c'),f:T('f')}}
function openNew(mode){
 const now=Date.now(),day=view==='week'?sel:dk(),t=atDay(now,day);
 cur={id:'m_'+now,isNew:true,t,day,type:guessType(),name:'',servings:1,items:[],img:null,blob:null,edit:-1,busy:false,fix:mode==='desc'?'desc':null,code:null,quick:mode==='quick',ai:false,calSet:false,auto:true};
 showDet();if(mode==='quick')$('dCal').focus();
}
function openMeal(id){
 const m=S.meals[id];if(!m)return;
 cur={id,isNew:false,t:m.t,day:m.day,type:m.type||'Snack',name:m.name||'',servings:+m.servings||1,items:(m.items||[]).map(normItem),img:m.img||m.thumb||null,blob:null,edit:-1,busy:false,fix:null,code:m.code||null,quick:false,ai:false,calSet:true,auto:false};
 if(!cur.items.length)cur.items=[normItem({name:m.name,cal:m.cal/cur.servings,p:m.protein/cur.servings,c:m.carbs/cur.servings,f:m.fat/cur.servings})];
 showDet();
}
function showDet(){$('det').classList.remove('hide');$('det').scrollTop=0;document.body.style.overflow='hidden';$('dStat').classList.add('hide');hint('');$('dName').value=cur.name;drawDet();if(cur.fix==='desc')$('fixTxt').focus()}
function closeDet(){$('det').classList.add('hide');document.body.style.overflow='';cur=null}
function drawDet(){
 const h=$('hero');h.classList.toggle('none',!okImg(cur.img));h.style.backgroundImage=okImg(cur.img)?`url(${cur.img})`:'';
 $('dDel').style.visibility=cur.isNew?'hidden':'visible';
 $('dDay').value=cur.day;$('dDay').max=addD(ws(dk()),6);
 $('dTtl').textContent=cur.isNew?'Add to '+(cur.day===dk()?'today':DAY[wd(cur.day)]):'Edit food';
 $('dType').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===cur.type));if(document.activeElement!==$('dName'))$('dName').value=cur.name;
 $('dServ').textContent=cur.servings;
 const desc=cur.fix==='desc';$('dForm').classList.toggle('hide',desc);$('dFoot').classList.toggle('hide',desc);$('byHand').classList.toggle('hide',!desc);
 $('dIng').classList.toggle('hide',!(cur.ai||cur.items.length>1||cur.edit>=0));$('fixWrap').classList.toggle('hide',!(cur.ai||cur.img));
 drawTot();drawRec();
 const fb=$('fixBox');fb.classList.toggle('hide',!cur.fix);
 if(cur.fix){$('fixTxt').placeholder=cur.fix==='desc'?'What did you eat? e.g. Chipotle chicken burrito bowl with rice, black beans, cheese and guac':"What's off? e.g. there's ranch dressing, it's 2 cups of rice, the chicken was fried";$('fixGo').textContent=cur.fix==='desc'?'Estimate calories':'Update results'}
 drawItems();
}
function drawItems(){
 $('dItems').innerHTML=cur.items.length?cur.items.map((x,i)=>i===cur.edit?`<div class="ing ed"><input class="full" data-i="${i}" data-f="name" value="${esc(x.name)}" placeholder="Food" aria-label="Food"><input data-i="${i}" data-f="portion" value="${esc(x.portion)}" placeholder="Amount, e.g. 1 cup" aria-label="Amount"><input data-i="${i}" data-f="cal" type="number" inputmode="numeric" value="${Math.round(x.cal)||''}" placeholder="Calories" aria-label="Calories"><div class="act"><button data-rm="${i}" style="color:var(--pro);padding:0 6px">Remove</button><button class="ghost" data-ok>OK</button></div></div>`:`<button class="ing" data-ed="${i}"><span><b>${esc(x.name||'Item')}</b> <span class="mute">· ${fmt(x.cal)} cal</span></span><span class="mute" style="font-size:14px">${esc(x.portion)}</span></button>`).join(''):(cur.busy?'':'<div class="mute" style="padding:6px 2px">Nothing here yet.</div>');
}
function drawTot(){
 const t=totals(),b=cur.busy,on=document.activeElement,has=cur.calSet||t.cal>0;
 [['dCal',has?String(Math.round(t.cal)):'','0'],['dP',t.p?String(r1(t.p)):'','–'],['dC',t.c?String(r1(t.c)):'','–'],['dF',t.f?String(r1(t.f)):'','–']].forEach(([i,v,ph])=>{const e=$(i);e.disabled=b;e.placeholder=b?'…':ph;e.classList.toggle('busy',b);if(b)e.value='';else if(e!==on)e.value=v});
 $('dDone').disabled=b;$('dDone').textContent=b?'Working…':!cur.isNew?'Save':t.cal>=.5?`Add ${fmt(t.cal)} calories`:'Add food';
}
function hint(t,bad){$('dHint').classList.toggle('hide',!t);$('dHint').textContent=t||'';$('calF').classList.toggle('bad',!!bad)}
/* Typing a total. With several items, each one keeps its share. */
let base=null;
function setTotal(k,v){
 if(!cur.items.length)cur.items=[normItem({})];
 const b=base&&base.k===k&&base.v.length===cur.items.length?base.v:cur.items.map(x=>x[k]),sum=b.reduce((a,x)=>a+x,0),one=v/cur.servings;
 cur.items.forEach((x,i)=>{x[k]=sum>0?b[i]*one/sum:i?0:one});
}
function recents(q){
 const seen=new Set(),out=[];q=q.trim().toLowerCase();
 for(const m of Object.values(S.meals).sort((a,b)=>b.t-a.t)){const n=String(m.name||'').trim(),k=n.toLowerCase();if(!n||k==='quick add'||seen.has(k)||q&&!k.includes(q))continue;seen.add(k);out.push(m);if(out.length===5)break}
 return out;
}
let recs=[];
function drawRec(){
 recs=cur.quick&&!cur.code?recents(cur.name):[];
 $('dRec').innerHTML=recs.length?'<p>Tap one you’ve had before</p>'+recs.map((m,i)=>`<button data-r="${i}"><span>${esc(m.name)}</span><b>${fmt(m.cal)} cal</b></button>`).join(''):'';
}
function stat(t){const s=$('dStat');s.classList.toggle('hide',!t);s.textContent=t||''}

function loadImg(file){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=URL.createObjectURL(file)})}
function toCanvas(im,max){const r=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*r);c.height=Math.round(im.naturalHeight*r);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c}
function urlToBlob(u){const [h,b]=u.split(','),bin=atob(b),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:h.slice(5,h.indexOf(';'))})}
async function onPhoto(file){
 openNew('scan');cur.busy=true;drawDet();stat('Reading your photo…');
 try{const im=await loadImg(file);const big=toCanvas(im,1024);
  cur.blob=await new Promise(r=>big.toBlob(r,'image/jpeg',.82));
  cur.img=toCanvas(im,520).toDataURL('image/jpeg',.6);drawDet();
  await runAI('');
 }catch(e){cur.busy=false;drawDet();stat("Couldn't read that photo. Try another, or describe the meal instead.")}
}
async function runAI(text){
 if(!sample||!cur)return;
 const c0=cur;let blob=c0.blob;if(!blob&&okImg(c0.img))blob=urlToBlob(c0.img);
 if(!blob&&!text){stat('Describe what you ate first.');return}
 c0.busy=true;drawDet();stat(blob?'Analyzing your meal…':'Working out the calories…');
 const fixing=c0.items.length&&text&&c0.fix==='fix';
 const prompt=`You estimate nutrition for a calorie-tracking app. ${blob?'Look at the attached meal photo.':''}
${fixing?`Your earlier estimate was: ${JSON.stringify(c0.items.map(({name,portion,cal,p,c,f})=>({name,portion,cal,p,c,f})))}
The person corrects it: "${text.replace(/"/g,"'")}". Apply the correction and return the full updated list.`:text?`The person says: "${text.replace(/"/g,"'")}".`:''}
List each distinct food or drink as its own ingredient (e.g. lettuce, croutons, parmesan, dressing). Estimate realistic US portions from visual cues (plate size, utensils, packaging) and include likely hidden calories such as cooking oil, butter, dressing and sauces. Give values for ONE serving of what is shown. If there's no food, return an empty items list.
Reply with ONLY JSON, no prose:
{"name":"short meal name, e.g. Caesar Salad with Cherry Tomatoes","items":[{"name":"Lettuce","portion":"1.5 cups","cal":20,"p":1,"c":3,"f":0}],"confidence":"low|medium|high","tip":"one short sentence on what would most change the estimate"}`;
 try{
  const r=await sample(prompt,blob?{images:[blob],modelTier:'default'}:{modelTier:'default'});
  const m=(r.text||'').match(/\{[\s\S]*\}/),j=JSON.parse(m?m[0]:'{}');
  if(cur!==c0)return;
  c0.items=(j.items||[]).map(normItem);c0.ai=c0.calSet=c0.items.length>0;c0.auto=!c0.ai;
  if(j.name&&(!c0.name||!fixing))c0.name=String(j.name);
  c0.busy=false;c0.fix=null;$('fixTxt').value='';
  if(!c0.items.length)stat("I couldn't spot any food. Type the calories yourself, or try again.");
  else stat(`${j.confidence?'Confidence: '+j.confidence+'. ':''}${j.tip||''} You can change any number.`);
 }catch(e){
  if(cur!==c0)return;c0.busy=false;
  stat(e&&e.code==='rate_limited'?'Too many estimates at once. Wait a minute and try again.':e&&e.code==='bad_key'?"Anthropic didn't accept your API key. Check it in Settings, or add ingredients by hand.":"The estimate didn't come through. Try again, or type the calories yourself.");
 }
 drawDet();
}
function saveDet(){
 if(cur.busy)return;
 if(!cur.calSet&&!totals().cal){hint('Type the calories first. Enter 0 if it has none.',true);$('dCal').focus();return}
 let items=cur.items.filter(x=>x.name.trim()||x.cal||x.p||x.c||x.f).map(normItem);if(!items.length)items=[normItem({})];
 cur.items=items;const t=totals();
 const name=cur.name.trim()||items.map(x=>x.name).filter(Boolean).slice(0,3).join(', ')||'Quick add';
 if(items.length===1&&!cur.ai)items[0].name=name;
 if(cur.code){const P=k=>items.reduce((a,x)=>a+(+x[k]||0),0);put('p_'+cur.code,{kind:'product',code:cur.code,name,serving:items.length===1?items[0].portion:'',cal:P('cal'),p:P('p'),c:P('c'),f:P('f'),t:Date.now()})}
 put(cur.id,{kind:'meal',day:cur.day,t:cur.t,name,type:cur.type,servings:cur.servings,items,code:cur.code||null,img:okImg(cur.img)?cur.img:null,cal:Math.round(t.cal),protein:Math.round(t.p),carbs:Math.round(t.c),fat:Math.round(t.f)});
 wk=ws(cur.day);sel=cur.day;closeDet();setView('week');
}

/* ---------- barcode + label ---------- */
let zx=null,bcode=null;
function loadZX(){if(window.ZXing)return Promise.resolve();if(zx)return zx;zx=new Promise((res,rej)=>{const s=document.createElement('script');s.src='vendor/zxing.min.js';s.onload=res;s.onerror=()=>{zx=null;rej(new Error('lib'))};document.head.appendChild(s)});return zx}
function rot90(c){const r=document.createElement('canvas');r.width=c.height;r.height=c.width;const x=r.getContext('2d');x.translate(r.width,0);x.rotate(Math.PI/2);x.drawImage(c,0,0);return r}
async function decode(im){
 const sizes=[1400,900,600];
 if('BarcodeDetector' in window){try{const bd=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});for(const s of sizes){const r=await bd.detect(toCanvas(im,s));if(r.length)return r[0].rawValue}}catch(e){}}
 await loadZX();const Z=window.ZXing,h=new Map();
 h.set(Z.DecodeHintType.TRY_HARDER,true);h.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.EAN_8,Z.BarcodeFormat.UPC_A,Z.BarcodeFormat.UPC_E,Z.BarcodeFormat.CODE_128]);
 const rd=new Z.MultiFormatReader();rd.setHints(h);
 for(const s of sizes){const c=toCanvas(im,s);for(const cv of [c,rot90(c)]){try{const r=rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv))),h);if(r)return r.getText()}catch(e){}}}
 return null;
}
const normCode=c=>{c=String(c||'').replace(/\s/g,'');return /^0\d{12}$/.test(c)?c.slice(1):c};
function bSheet(title,msg,acts){$('bTitle').textContent=title;$('bMsg').textContent=msg;$('bActs').innerHTML=acts;openOv('bsheet')}
async function onBarcode(file){
 bSheet('Scan barcode','Reading the barcode…','');
 let code=null;
 try{code=await decode(await loadImg(file))}catch(e){}
 if(code)lookup(code);
 else bSheet("Couldn't read that barcode",'Try again closer up, with the barcode flat and well lit. Or type the numbers under it.',`<button class="blk" data-b="retry">Try another photo</button><form class="brow" id="bForm"><input id="bNum" inputmode="numeric" placeholder="Barcode number" aria-label="Barcode number"><button class="ghost">Look up</button></form>`);
}
const num=v=>Number.isFinite(+v)?+v:0;
async function foodFacts(code){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),9000);
 try{
  const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=product_name,brands,serving_size,nutriments',{signal:c.signal});
  if(!r.ok)return null;const p=(await r.json()).product,n=p&&p.nutriments;if(!n)return null;
  const per=n['energy-kcal_serving']!=null?'_serving':n['energy-kcal_100g']!=null?'_100g':null;if(!per)return null;
  const brand=String(p.brands||'').split(',')[0].trim(),name=String(p.product_name||'').trim();
  return{name:[brand&&!name.toLowerCase().includes(brand.toLowerCase())?brand:'',name].filter(Boolean).join(' ')||'Product',serving:per==='_serving'?String(p.serving_size||'1 serving'):'100 g',cal:num(n['energy-kcal'+per]),p:num(n['proteins'+per]),c:num(n['carbohydrates'+per]),f:num(n['fat'+per])};
 }catch(e){return null}finally{clearTimeout(t)}
}
async function lookup(code){
 bcode=normCode(code);const p=S.products['p_'+bcode];
 if(p){closeOv('bsheet');openProduct(p,bcode);return}
 const want=bcode;bSheet('Looking it up…','Checking Open Food Facts for '+bcode+'.','');
 const ff=await foodFacts(want);if(bcode!==want||$('bsheet').classList.contains('hide'))return;
 if(ff){closeOv('bsheet');openProduct(ff,want);stat('From Open Food Facts, per '+ff.serving+'. Check it against the package, then use − / + for how much you had.');return}
 bSheet('New product','Barcode '+bcode+" isn't in the food database, or you're offline. Add it once and this app will remember it."+(sample?' You can snap its Nutrition Facts label.':''),`${sample?'<button class="blk" data-b="label">Photograph the label</button>':''}<button class="ghost" data-b="manual">Enter it by hand</button>`);
}
function openProduct(p,code){
 openNew('product');cur.code=code;cur.name=p.name||'';
 cur.items=[normItem({name:p.name,portion:p.serving,cal:p.cal,p:p.p,c:p.c,f:p.f})];cur.edit=-1;cur.calSet=true;cur.auto=false;
 drawDet();stat((p.serving?p.serving+' per serving. ':'')+'Use − / + for how many servings you had.');
}
async function onLabel(file){
 bSheet('Reading the label…','This takes a few seconds.','');
 try{
  const im=await loadImg(file),c=toCanvas(im,1600);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  const r=await sample(`Read the Nutrition Facts label in this photo exactly as printed. If the product name or brand is visible on the packaging, include it; otherwise give a short guess from what is visible, or "".
Reply with ONLY JSON: {"isLabel":true,"name":"e.g. Chobani Greek Yogurt, Vanilla","serving":"e.g. 1 container (150g)","cal":120,"p":12,"c":15,"f":0}
Values are per ONE serving as printed. If there is no readable nutrition label, reply {"isLabel":false}.`,{images:[blob],modelTier:'default'});
  const m=(r.text||'').match(/\{[\s\S]*\}/),j=JSON.parse(m?m[0]:'{}');
  if(!j.isLabel){bSheet("Couldn't read a label",'Make sure the whole Nutrition Facts panel is in the photo and in focus.',`<button class="blk" data-b="label">Try again</button><button class="ghost" data-b="manual">Enter it by hand</button>`);return}
  closeOv('bsheet');
  openProduct({name:String(j.name||''),serving:String(j.serving||''),cal:j.cal,p:j.p,c:j.c,f:j.f},bcode);
  stat('Read from the label. Check the name, then tap Add and this barcode will log instantly next time.');
 }catch(e){bSheet("The label didn't come through",e&&e.code==='rate_limited'?'Too many requests. Wait a minute and try again.':'Try again, or enter it by hand.',`<button class="blk" data-b="label">Try again</button><button class="ghost" data-b="manual">Enter it by hand</button>`)}
}
function drawProds(){
 const ps=Object.values(S.products).sort((a,b)=>(b.t||0)-(a.t||0)).slice(0,10);
 $('prods').innerHTML=ps.length?`<div class="ptitle">Your products</div><div class="plist">${ps.map(p=>`<button data-prod="p_${esc(p.code)}">${esc(p.name||'Product')}<small>${fmt(p.cal)} cal${p.serving?' · '+esc(p.serving):''}</small></button>`).join('')}</div>`:'';
}
$('bfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)onBarcode(f)};
$('lfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)onLabel(f)};
$('bsheet').addEventListener('click',e=>{if(e.target.id==='bsheet'){closeOv('bsheet');return}const b=e.target.closest('[data-b]');if(!b)return;const a=b.dataset.b;
 if(a==='retry')$('bfile').click();else if(a==='label')$('lfile').click();else if(a==='manual'){closeOv('bsheet');openNew('quick');cur.code=bcode;drawDet();stat('Fill in one serving from the package. Tap Add and this barcode will log instantly next time.')}});
$('bsheet').addEventListener('submit',e=>{e.preventDefault();const v=$('bNum').value.replace(/\D/g,'');if(v.length>=6)lookup(v)});

/* ---------- events ---------- */
const openOv=id=>$(id).classList.remove('hide'),closeOv=id=>$(id).classList.add('hide');
$('fab').onclick=()=>{const k=view==='week'?sel:dk();$('mT').textContent='Add food to '+(k===dk()?'today':DAY[wd(k)]+(ws(k)===ws(dk())?'':', '+pd(k).toLocaleDateString('en-US',{month:'short',day:'numeric'})));drawProds();openOv('menu')};
$('menu').onclick=e=>{const pb=e.target.closest('[data-prod]');if(pb){closeOv('menu');const p=S.products[pb.dataset.prod];if(p)openProduct(p,p.code);return}
 const b=e.target.closest('[data-a]');if(e.target.id==='menu'||b)closeOv('menu');if(!b)return;const a=b.dataset.a;
 if(a==='scan')$('file').click();else if(a==='barcode')$('bfile').click();else if(a==='weight')openW();else openNew(a)};
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)onPhoto(f)};
function openW(){$('wDate').value=dk();$('wIn').value='';openOv('wsheet');setTimeout(()=>$('wIn').focus(),50)}
$('logW').onclick=openW;
$('wCancel').onclick=()=>closeOv('wsheet');
$('wsheet').onclick=e=>{if(e.target.id==='wsheet')closeOv('wsheet')};
$('wform').onsubmit=e=>{e.preventDefault();const v=parseFloat($('wIn').value),d=$('wDate').value||dk();if(!(v>50&&v<800))return;put('w_'+d,{kind:'weight',day:d,lb:r1(v),t:Date.now()});closeOv('wsheet')};
function fillSet(){const s=S.settings,g=goals();$('sTarget').value=s.target||'';$('sGoal').value=s.goal||'';[['sP','gp','p'],['sC','gc','c'],['sF','gf','f']].forEach(([i,k,m])=>{$(i).value=s[k]||'';$(i).placeholder=g[m]});$('sStart').value=s.start==null?'1':String(s.start)}
$('sSave').onclick=()=>{
 const n=i=>parseInt($(i).value)||null,old=target(),t=n('sTarget')||1800;let hist=(S.settings.hist||[]).slice();
 S.settings.start=+$('sStart').value;const w=ws(dk());
 if(t!==old){if(!hist.length)hist=[{from:'0000-00-00',t:old}];hist=hist.filter(h=>h.from<w);hist.push({from:w,t})}
 wk=w;sel=dk();rk=null;
 put('settings',Object.assign({},S.settings,{kind:'settings',target:t,goal:parseFloat($('sGoal').value)||null,start:S.settings.start,hist,gp:n('sP'),gc:n('sC'),gf:n('sF')}));
 fillSet();$('sSave').textContent='Saved';setTimeout(()=>$('sSave').textContent='Save',1500)};
let view='week';
function setView(v){view=v;['week','recap','prog','prof'].forEach(x=>$('v-'+x).classList.toggle('hide',x!==v));document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.v===v));scrollTo(0,0);if(v==='week')renderWeek();if(v==='recap'){if(!rk)pickRecap();renderRecap()}if(v==='prog')drawW();if(v==='prof')fillSet()}
const goWeek=n=>{const w=addD(wk,7*n);if(w>ws(dk()))return;wk=w;sel=w===ws(dk())?dk():(week(w).filter(d=>d.n).at(-1)||{k:w}).k;renderWeek()};
$('wPrev').onclick=()=>goWeek(-1);$('wNext').onclick=()=>goWeek(1);
$('rPrev').onclick=()=>{rk=addD(rk,-7);renderRecap()};$('rNext').onclick=()=>{rk=addD(rk,7);renderRecap()};
$('gear').onclick=()=>setView('prof');$('setBack').onclick=()=>setView('week');
$('wBars').onclick=e=>{const b=e.target.closest('[data-day]');if(!b)return;sel=b.dataset.day;renderWeek();const n=$('wBars').querySelector('[data-day="'+sel+'"]');if(n)n.focus({preventScroll:true})};
$('dDay').onchange=e=>{const v=e.target.value;if(!v||v>e.target.max){e.target.value=cur.day;return}cur.day=v;cur.t=atDay(cur.t,v)};
let seen=dk();document.addEventListener('visibilitychange',()=>{const t=dk();if(!document.hidden&&t!==seen){const was=sel===seen;seen=t;if(was){wk=ws(t);sel=t}rk=null;if(view==='recap')pickRecap();render()}});
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setView(b.dataset.v));
$('seg').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;range=+b.dataset.r;$('seg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));drawW()};
$('wchart').addEventListener('pointerdown',hover);$('wchart').addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||e.buttons)hover(e)});
$('wchart').addEventListener('pointerleave',()=>{$('tip').classList.add('hide');const h=$('wchart').querySelector('#hl');if(h)h.innerHTML=''});
document.body.addEventListener('click',e=>{const o=e.target.closest('[data-open]');if(o)openMeal(o.dataset.open);const d=e.target.closest('[data-del]');if(d)del(d.dataset.del)});
$('dBack').onclick=closeDet;
$('dDone').onclick=saveDet;
$('dDel').onclick=()=>{if(!cur.isNew)del(cur.id);closeDet()};
$('dType').onclick=e=>{const b=e.target.closest('[data-m]');if(b){cur.type=b.dataset.m;drawDet()}};
$('dName').oninput=e=>{cur.name=e.target.value;drawRec()};
$('dName').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('dRec').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;const m=recs[+b.dataset.r],n=+m.servings||1;
 cur.name=m.name;cur.servings=n;cur.items=(m.items&&m.items.length?m.items:[{name:m.name,cal:m.cal/n,p:m.protein/n,c:m.carbs/n,f:m.fat/n}]).map(normItem);cur.calSet=true;cur.auto=false;cur.quick=false;hint('');if(document.activeElement)document.activeElement.blur();$('dName').value=cur.name;drawDet();$('det').scrollTop=0};
[['dCal','cal'],['dP','p'],['dC','c'],['dF','f']].forEach(([id,k])=>{
 $(id).onfocus=()=>{base={k,v:cur.items.map(x=>x[k])};$(id).select()};
 $(id).onblur=()=>{base=null;if(cur)drawTot()};
 $(id).oninput=e=>{
  const raw=e.target.value.replace(',','.').replace(k==='cal'?/[^\d]/g:/[^\d.]/g,'');if(raw!==e.target.value)e.target.value=raw;
  setTotal(k,parseFloat(raw)||0);hint('');
  if(k==='cal'){cur.calSet=raw!=='';cur.auto=raw===''}
  else if(cur.auto){const t=totals(),n=t.p*4+t.c*4+t.f*9;setTotal('cal',n);if(n)hint('Calories worked out from protein, carbs and fat. Type over them to change.')}
  drawTot();if(cur.items.length>1||cur.ai)drawItems();
 }});
$('byHand').onclick=()=>{cur.fix=null;cur.quick=true;stat('');drawDet();$('dCal').focus()};
/* keep the Add button above the phone keyboard */
if(window.visualViewport){const vv=window.visualViewport,lift=()=>{const k=Math.max(0,window.innerHeight-vv.height-vv.offsetTop);$('det').style.setProperty('--kb',(k>80?k:0)+'px')};vv.addEventListener('resize',lift);vv.addEventListener('scroll',lift)}
$('sMinus').onclick=()=>{cur.servings=Math.max(.5,cur.servings-(cur.servings>1?1:.5));drawDet()};
$('sPlus').onclick=()=>{cur.servings=cur.servings<1?1:cur.servings+1;drawDet()};
$('fixBtn').onclick=()=>{if(cur.busy)return;cur.fix=cur.fix?null:(cur.items.length||cur.img?'fix':'desc');drawDet();if(cur.fix)$('fixTxt').focus()};
$('fixGo').onclick=()=>{const t=$('fixTxt').value.trim();if(!t&&!cur.img){$('fixTxt').focus();return}runAI(t)};
$('addIng').onclick=()=>{cur.items.push(normItem({}));cur.edit=cur.items.length-1;drawDet();$('dItems').querySelector('.ed input').focus()};
$('dItems').onclick=e=>{const ed=e.target.closest('[data-ed]');if(ed){cur.edit=+ed.dataset.ed;drawDet();return}
 const rm=e.target.closest('[data-rm]');if(rm){cur.items.splice(+rm.dataset.rm,1);cur.edit=-1;if(!cur.items.length)cur.calSet=false;drawDet();return}
 if(e.target.closest('[data-ok]')){cur.edit=-1;drawDet()}};
$('dItems').addEventListener('focusin',e=>{const i=e.target.dataset.i;if(i!=null&&e.target.dataset.f==='cal'){const x=cur.items[i];x._b={cal:x.cal,p:x.p,c:x.c,f:x.f}}});
$('dItems').oninput=e=>{const i=e.target.dataset.i,f=e.target.dataset.f;if(i==null)return;const x=cur.items[i];
 if(f==='cal'){x.cal=+e.target.value||0;cur.calSet=true;cur.auto=false;const b=x._b;if(b&&b.cal>0&&x.cal>0){const k=x.cal/b.cal;x.p=Math.round(b.p*k);x.c=Math.round(b.c*k);x.f=Math.round(b.f*k)}drawTot()}else x[f]=e.target.value};
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(cur)closeDet();closeOv('menu');closeOv('wsheet');closeOv('bsheet')});

/* ---------- backup, key, install ---------- */
const okDoc=(id,o)=>{const day=d=>/^\d{4}-\d\d-\d\d$/.test(d);return o&&typeof o==='object'&&(o.kind==='meal'?day(o.day)&&Number.isFinite(+o.cal):o.kind==='weight'?day(o.day)&&Number.isFinite(+o.lb):o.kind==='product'?!!o.code:o.kind==='settings'&&id==='settings')};
$('bkOut').onclick=async()=>{
 try{
  const docs=await loadAll();delete docs.key;
  const file=new File([JSON.stringify({app:'calorie-tracker',v:1,docs})],'calorie-backup-'+dk()+'.json',{type:'application/json'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  $('bkMsg').textContent='Backup saved to your downloads.';
 }catch(e){if(e&&e.name==='AbortError')return;$('bkMsg').textContent="The backup didn't save. Try again."}
};
$('bkIn').onclick=()=>$('bkFile').click();
$('bkFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{
  const j=JSON.parse(await f.text());if(j.app!=='calorie-tracker')throw 0;
  const good=Object.entries(j.docs||{}).filter(([id,o])=>okDoc(id,o));
  await store('readwrite',s=>{good.forEach(([id,o])=>s.put(o,id))});
  good.forEach(([id,o])=>apply(id,o));wk=null;rk=null;render();fillSet();
  const n=k=>good.filter(([,o])=>o.kind===k).length;$('bkMsg').textContent=`Loaded ${n('meal')} meals, ${n('weight')} weigh-ins and ${n('product')} products.`;
 }catch(x){$('bkMsg').textContent="That file isn't a backup from this app, or it couldn't be saved."}
};
$('aiSave').onclick=async()=>{const k=$('aiKey').value.trim();if(!k)return;setKey(k);try{await store('readwrite',s=>s.put({kind:'key',v:k},'key'));$('aiMsg').textContent='Key saved. Photo options are now in the + menu.'}catch(e){$('aiMsg').textContent=NOSAVE}};
$('aiDel').onclick=async()=>{setKey('');try{await store('readwrite',s=>s.delete('key'))}catch(e){}$('aiMsg').textContent='Key removed.'};
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('instCard').classList.add('hide');
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
initStore();
