'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dk=d=>{d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fmt=n=>Math.round(+n||0).toLocaleString();
const r1=n=>Math.round(n*10)/10;
const okImg=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
const S={meals:{},weights:{},products:{},settings:{target:1800,goal:null}};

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
 try{const all=await loadAll();for(const id in all)if(all[id].kind!=='key')apply(id,all[id]);if(all.key)store('readwrite',s=>s.delete('key')).catch(()=>{});note('Saved on this phone only.')}
 catch(e){note(NOSAVE)}
 render();if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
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

/* ---------- food list ---------- */
const one=w=>w.length>4&&/(ches|shes|sses|xes|toes)$/.test(w)?w.slice(0,-2):w.length>4&&/ies$/.test(w)&&!/(cookies|brownies|smoothies|pies|calories)$/.test(w)?w.slice(0,-3)+'y':w.length>3&&/[^s]s$/.test(w)?w.slice(0,-1):w;
const toks=t=>String(t).toLowerCase().replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9.\/%]+/g,' ').trim().split(' ').filter(Boolean);
const SKIP=new Set('and or with of the a an no in on'.split(' '));
const IDX=FOODS.map((f,i)=>({f,i,n:toks(f[0]).map(one).filter(w=>!SKIP.has(w)),y:toks(f[1]).map(one)}));
const BYNAME=new Map(FOODS.map(f=>[f[0],f]));
/* What people usually mean by a short word */
const MEANS={"coke":"Cola","soda":"Cola","pepsi":"Cola","pop":"Cola","diet coke":"Diet cola","coke zero":"Diet cola","taco":"Taco, beef, crunchy","beef taco":"Taco, beef, crunchy","chicken taco":"Taco, chicken, soft","burger":"Hamburger, large with toppings","hamburger":"Hamburger, large with toppings","cheeseburger":"Cheeseburger","fry":"French fries","fries":"French fries","chip":"Potato chips","cookie":"Chocolate chip cookie","potato":"Baked potato, plain","chicken":"Chicken breast, grilled or roasted","chicken breast":"Chicken breast, grilled or roasted","grilled chicken":"Chicken breast, grilled or roasted","fried chicken":"Chicken breast, fried","chicken thigh":"Chicken thigh, roasted","chicken sandwich":"Chicken sandwich, crispy","salad":"Side salad, no dressing","chicken salad":"Chicken salad","grilled chicken salad":"Caesar salad with chicken","caesar salad":"Side Caesar salad","chicken caesar salad":"Caesar salad with chicken","cereal":"Cheerios","milk":"Milk, 2%","toast":"Bread, white","bread":"Bread, white","wine":"Red wine","tuna":"Tuna, canned in water","soup":"Chicken noodle soup","sandwich":"Turkey and cheese sandwich","steak":"Steak, sirloin","ice cream":"Ice cream, vanilla","yogurt":"Yogurt, fruit","greek yogurt":"Greek yogurt, plain nonfat","pasta":"Pasta, plain","spaghetti":"Pasta with marinara","noodle":"Pasta, plain","juice":"Orange juice","sausage":"Breakfast sausage","pie":"Apple pie","cake":"Chocolate cake","smoothie":"Fruit smoothie","tea":"Tea, plain","iced tea":"Tea, plain","iced coffee":"Iced coffee with cream and sugar","coffee":"Coffee, black","turkey":"Turkey breast, roasted","ham":"Ham","bagel":"Bagel, plain","muffin":"Muffin, blueberry","doughnut":"Doughnut, glazed","donut":"Doughnut, glazed","waffle":"Waffle, frozen","pancake":"Pancake","rib":"Pork ribs","cheese":"Cheddar cheese","tortilla":"Tortilla, flour","burrito":"Burrito, beef and bean","quesadilla":"Quesadilla, cheese","nacho":"Nachos with cheese","sub":"Sub sandwich, turkey or club","sushi":"Sushi roll, California","bean":"Black beans","carrot":"Carrots, raw","broccoli":"Broccoli, cooked","spinach":"Spinach, raw","corn":"Corn","sweet potato":"Sweet potato, baked","shot":"Vodka, gin, rum or whiskey","vodka":"Vodka, gin, rum or whiskey","whiskey":"Vodka, gin, rum or whiskey","tequila":"Vodka, gin, rum or whiskey","candy":"Milk chocolate bar","chocolate":"Milk chocolate bar","dressing":"Ranch dressing","ranch":"Ranch dressing","jelly":"Jam or jelly","jam":"Jam or jelly","shrimp":"Shrimp","ground beef":"Ground beef, 80% lean","ground turkey":"Ground turkey, cooked","omelet":"Omelet with cheese","omelette":"Omelet with cheese","boiled egg":"Egg","scrambled egg":"Eggs, scrambled","protein shake":"Protein shake with water","pizza":"Pizza, cheese","cheese pizza":"Pizza, cheese","hot dog":"Hot dog with bun","popcorn":"Popcorn, buttered or oil-popped","cracker":"Saltine crackers","nut":"Mixed nuts","berry":"Strawberries","apple juice":"Apple juice","lettuce":"Lettuce, romaine","fish":"Tilapia","pork":"Pork chop","beef":"Ground beef, 80% lean","chicken and vegetable":"Chicken and vegetables stir-fry","stir fry":"Chicken and vegetables stir-fry","egg white":"Egg white","creamer":"Half and half","oatmeal":"Oatmeal, plain","grit":"Grits","rice":"Rice, white","bowl of rice":"Rice, white"};
const key=w=>w.filter(x=>!SKIP.has(x)).map(one).join(' ');
const means=w=>{const k=key(w);return Object.hasOwn(MEANS,k)?BYNAME.get(MEANS[k]):null};
const far=(a,b)=>{if(Math.abs(a.length-b.length)>1)return 9;let p=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c}return p[b.length]};
const WORDS=[...new Set(IDX.flatMap(e=>e.n.concat(e.y)))].filter(w=>w.length>4);
const spell=w=>{const r=one(w);if(r.length<5||WORDS.includes(r))return w;let b=null,bd=3;for(const x of WORDS){const d=far(r,x);if(d<bd){bd=d;b=x}}return bd<=(r.length>7?2:1)?b:w};
const LIQ=f=>/fl oz/.test(f[6].map(x=>x[0]).join());
function findFoods(q,max){
 const w=toks(q).filter(x=>!SKIP.has(x)&&toNum(x)==null),out=[],top=means(w);if(!w.length)return out;
 for(const e of IDX){
  let sc=0,ok=true;
  w.forEach((x,k)=>{const r=one(x);
   const at=e.n.findIndex(t=>t===r||t===x),pre=e.n.findIndex(t=>t.startsWith(x));
   if(at>=0)sc+=at*.6;else if(pre>=0)sc+=1+pre*.6;else if(e.y.some(t=>t===r||t===x))sc+=2.2;else if(x.length>1&&e.y.some(t=>t.startsWith(x)))sc+=3;else ok=false});
  if(ok)out.push([sc+e.n.length*.25+e.i/4000,e.f]);
 }
 if(!out.length){const f=w.map(spell);if(f.join()!==w.join())return findFoods(f.join(' '),max)}
 const list=out.sort((a,b)=>a[0]-b[0]).map(x=>x[1]);return(top?[top,...list.filter(f=>f!==top)]:list).slice(0,max);
}
const foodItem=(f,label,g,m)=>{m=m||1;const k=g*m/100;return normItem({name:f[0],portion:m===1?label:r2(m)+' × '+label,cal:f[2]*k,p:f[3]*k,c:f[4]*k,f:f[5]*k,fd:f[0]})};
const sizes=f=>LIQ(f)||f[6].some(x=>/^1 oz/.test(x[0]))?f[6]:f[6].concat([['1 oz',28.35]]);
/* Reading "2 eggs, toast with butter and a cup of coffee" with the list above. */
const NUMS={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,dozen:12,half:.5,couple:2};
const UNITS={cup:'cup',oz:'oz',ounce:'oz',tbsp:'tbsp',tablespoon:'tbsp',tsp:'tsp',teaspoon:'tsp',g:'g',gram:'g',slice:'slice',piece:'piece',bowl:'bowl',glass:'glass',can:'can',bottle:'bottle',bag:'bag',bar:'bar',serving:'serving',plate:'plate',scoop:'scoop',shot:'shot',handful:'handful',small:'small',medium:'medium',large:'large'};
const FILL=new Set('and with of the some had ate i my for then plus also just drank side on in at breakfast lunch dinner snack'.split(' '));
const toNum=w=>/^\d+\/\d+$/.test(w)?w.split('/')[0]/w.split('/')[1]:/^\d*\.?\d+$/.test(w)?+w:NUMS[w];
const perOne=l=>{const m=l.match(/^(\d+\/\d+|\d*\.?\d+)\s+(.*)$/);return m?[toNum(m[1]),m[2]]:[1,l]};
function gramsFor(f,q,u){
 const S=f[6].map(([l,g])=>{const [n,r]=perOne(l);return{l,g,n,r,one:g/n}}),measure=/^(cup|oz|fl oz|tbsp|tsp|container)/;
 for(const x of S.slice()){const c=x.l.match(/\((?:about )?(\d+) (nuts|halves|chips)/);if(c)S.push({l:c[2],g:x.g,n:+c[1],r:c[2].replace(/halves/,'half').replace(/s$/,''),one:x.g/c[1]})}
 if(u==='g')return[q,'g',1];
 if(u==='oz'){const x=S.find(x=>/^(fl )?oz/.test(x.r));return[q,LIQ(f)?'fl oz':'oz',x?x.one:LIQ(f)?29.6:28.35]}
 if(u==='tsp'||u==='tbsp'||u==='cup'){const size={tsp:1,tbsp:3,cup:48},x=S.find(x=>x.r.startsWith(u))||S.find(x=>/^(cup|tbsp|tsp)/.test(x.r));if(x){const b=x.r.match(/^(cup|tbsp|tsp)/)[1];return[q,u,x.one*size[u]/size[b]]}if(LIQ(f))return[q,u,237*size[u]/48]}
 if(u&&u!=='serving'){const x=S.find(x=>x.r.includes(u)||x.l.includes(u));if(x)return[q??1,x.r,x.one]}
 if(q!=null&&u!=='serving'){const x=S.find(x=>!measure.test(x.r));if(x)return[q??1,x.r,x.one]}
 return q!=null&&S[0].n===1&&(u==='serving'||q<=2)?[q,S[0].r,S[0].one]:[null,S[0].l,S[0].g];
}
const many=(q,r)=>{const m=r.match(/^([a-z ]+?)( \(.*)?$/);if(q<=1||!m||/^(oz|fl oz|tbsp|tsp|g|small|medium|large|regular|half)$/.test(m[1]))return r;const w=m[1];return(/half$/.test(w)?w.slice(0,-4)+'halves':/[^s]s$/.test(w)?w:/(ch|sh|x|ss)$/.test(w)?w+'es':/[^aeiou]y$/.test(w)?w.slice(0,-1)+'ies':w+'s')+(m[2]||'')};
function spanFood(ws){
 const w=ws.filter(x=>!SKIP.has(x));if(!w.length)return null;const m=means(ws);if(m)return m;let best=null;
 for(const e of IDX){
  let sc=0,ok=true;for(const x of w){const r=one(x),at=e.n.findIndex(t=>t===r||t===x);if(at>=0)sc+=at*.6;else if(e.y.some(t=>t===r||t===x))sc+=2.2;else{ok=false;break}}
  if(!ok||!w.some(x=>e.n.includes(one(x))||e.n.includes(x)||e.y.includes(one(x))))continue;
  sc+=Math.max(0,e.n.length-w.length)*.5+e.i/4000;if(!best||sc<best[0])best=[sc,e.f];
 }
 return best&&best[1];
}
function readMeal(text){
 const parts=text.toLowerCase().replace(/(\d)\s+(\d\/\d)/g,(m,a,b)=>String(+a+toNum(b))).replace(/(\d)(oz|g|tbsp|tsp)\b/g,'$1 $2').split(/[,;\n+]|\.\s/),items=[],lost=[];
 for(const part of parts){
  const w=toks(part);let i=0,q=null,u=null,un=[];const flush=()=>{if(un.length){lost.push(un.join(' '));un=[]}};
  while(i<w.length){
   let hit=null,len=0;
   for(let n=Math.min(8,w.length-i);n>0;n--){const sp=w.slice(i,i+n);if(UNITS[one(sp[0])]||SKIP.has(sp[0])||SKIP.has(sp[n-1])||FILL.has(sp[0])&&n===1)continue;const f=spanFood(sp)||(n===1&&spanFood([spell(sp[0])]));if(f){hit=f;len=n;break}}
   const num=toNum(w[i]);
   if(hit&&!(num!=null&&len===1)){flush();const [m,l,g]=gramsFor(hit,q,u),k=m==null?1:m;const it=foodItem(hit,l,g,1);const z=g*k/100;Object.assign(it,normItem({name:hit[0],portion:m==null?l:r2(k)===.5?'1/2 '+l:r2(k)+' '+many(k,l),cal:hit[2]*z,p:hit[3]*z,c:hit[4]*z,f:hit[5]*z}));items.push(it);i+=len;q=u=null;continue}
   if(num!=null){flush();q=q===.5||w[i-1]==='half'?q:(q!=null&&num===1?q:num);i++;continue}
   if(UNITS[one(w[i])]){u=UNITS[one(w[i])];i++;continue}
   if(!FILL.has(w[i]))un.push(w[i]);else flush();
   i++;
  }
  flush();
 }
 return{items,lost};
}

/* ---------- meal detail ---------- */
let cur=null;
const atDay=(t,k)=>{const d=pd(k),o=new Date(t);d.setHours(o.getHours(),o.getMinutes(),o.getSeconds());return d.getTime()};
const guessType=()=>{const h=new Date().getHours();return h<11?'Breakfast':h<15?'Lunch':h<21?'Dinner':'Snack'};
const r2=n=>Math.round((+n||0)*100)/100;
const normItem=x=>({name:String(x.name||''),portion:String(x.portion||''),cal:r2(x.cal),p:r2(x.p??x.protein),c:r2(x.c),f:r2(x.f),...(x.fd?{fd:String(x.fd)}:{})});
function totals(){const s=cur.servings,T=k=>cur.items.reduce((a,x)=>a+(+x[k]||0),0)*s;return{cal:T('cal'),p:T('p'),c:T('c'),f:T('f')}}
function openNew(mode){
 const now=Date.now(),day=view==='week'?sel:dk(),t=atDay(now,day);
 cur={id:'m_'+now,isNew:true,t,day,type:guessType(),name:'',servings:1,items:[],img:null,blob:null,edit:-1,busy:false,fix:mode==='desc'?'desc':null,code:null,quick:mode==='quick'||mode==='search',list:false,calSet:false,auto:true};
 showDet();if(mode==='quick')$('dCal').focus();if(mode==='search')$('dName').focus();
}
function openMeal(id){
 const m=S.meals[id];if(!m)return;
 cur={id,isNew:false,t:m.t,day:m.day,type:m.type||'Snack',name:m.name||'',servings:+m.servings||1,items:(m.items||[]).map(normItem),img:m.img||m.thumb||null,blob:null,edit:-1,busy:false,fix:null,code:m.code||null,quick:false,calSet:true,auto:false};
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
 if(document.activeElement!==$('dServ'))$('dServ').value=cur.servings;
 const fd=cur.items.length===1&&!cur.list&&BYNAME.get(cur.items[0].fd);$('porRow').classList.toggle('hide',!fd);
 if(fd){const o=sizes(fd).map(x=>x[0]),p=cur.items[0].portion;if(!o.includes(p))o.unshift(p);$('dPor').innerHTML=o.map(l=>`<option ${l===p?'selected':''}>${esc(l)}</option>`).join('')}
 const desc=cur.fix==='desc';$('dForm').classList.toggle('hide',desc);$('dFoot').classList.toggle('hide',desc);$('byHand').classList.toggle('hide',!desc);
 $('dIng').classList.toggle('hide',!(cur.list||cur.items.length>1||cur.edit>=0));
 drawTot();drawRec();
 const fb=$('fixBox');fb.classList.toggle('hide',!cur.fix);
 if(cur.fix){$('fixTxt').placeholder='What did you eat? e.g. 2 eggs, toast with butter and a cup of coffee';$('fixGo').textContent='Add up the calories'}
 drawItems();
}
function drawItems(){
 $('dItems').innerHTML=cur.items.length?cur.items.map((x,i)=>i===cur.edit?`<div class="ing ed"><input class="full" data-i="${i}" data-f="name" value="${esc(x.name)}" placeholder="Search food" autocomplete="off" aria-label="Food"><div class="rec" id="iRec"></div><input data-i="${i}" data-f="portion" value="${esc(x.portion)}" placeholder="Amount, e.g. 1 cup" aria-label="Amount"><input data-i="${i}" data-f="cal" type="number" inputmode="numeric" value="${Math.round(x.cal)||''}" placeholder="Calories" aria-label="Calories"><div class="act"><button data-rm="${i}" style="color:var(--pro);padding:0 6px">Remove</button><button class="ghost" data-ok>OK</button></div></div>`:`<button class="ing" data-ed="${i}"><span><b>${esc(x.name||'Item')}</b> <span class="mute">· ${fmt(x.cal)} cal</span></span><span class="mute" style="font-size:14px">${esc(x.portion)}</span></button>`).join(''):(cur.busy?'':'<div class="mute" style="padding:6px 2px">Nothing here yet.</div>');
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
 const q=cur.name.trim();recs=[];let h='';
 if(cur.quick&&!cur.code){
  const mine=recents(q).slice(0,q?3:5),names=new Set(mine.map(m=>m.name)),list=q?findFoods(q,8).filter(f=>!names.has(f[0])):[];
  const row=(o,n,sub,c)=>{recs.push(o);return `<button data-r="${recs.length-1}"><span>${esc(n)}${sub?`<small>${esc(sub)}</small>`:''}</span><b>${fmt(c)} cal</b></button>`};
  if(mine.length)h+='<p>You’ve had before</p>'+mine.map(m=>row({m},m.name,'',m.cal)).join('');
  if(list.length)h+='<p>Food list</p>'+list.map(f=>row({f},f[0],f[6][0][0],f[2]*f[6][0][1]/100)).join('');
  if(q.length>2&&!recs.length)h='<p>Not in the list. Type the calories below and it’ll be here next time.</p>';
 }
 $('dRec').innerHTML=h;
}
function stat(t){const s=$('dStat');s.classList.toggle('hide',!t);s.textContent=t||''}

function loadImg(file){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=URL.createObjectURL(file)})}
function toCanvas(im,max){const r=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*r);c.height=Math.round(im.naturalHeight*r);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c}
function saveDet(){
 if(cur.busy)return;
 if(!cur.calSet&&!totals().cal){hint('Type the calories first. Enter 0 if it has none.',true);$('dCal').focus();return}
 let items=cur.items.filter(x=>x.name.trim()||x.cal||x.p||x.c||x.f).map(normItem);if(!items.length)items=[normItem({})];
 cur.items=items;const t=totals();
 const name=cur.name.trim()||items.map(x=>x.name).filter(Boolean).slice(0,3).join(', ')||'Quick add';
 if(items.length===1&&!cur.list)items[0].name=name;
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
 bSheet('New product','Barcode '+bcode+" isn't in the food database, or you're offline. Add it once and this app will remember it."+'',`<button class="blk" data-b="manual">Add it</button>`);
}
function openProduct(p,code){
 openNew('product');cur.code=code;cur.name=p.name||'';
 cur.items=[normItem({name:p.name,portion:p.serving,cal:p.cal,p:p.p,c:p.c,f:p.f})];cur.edit=-1;cur.calSet=true;cur.auto=false;
 drawDet();stat((p.serving?p.serving+' per serving. ':'')+'Use − / + for how many servings you had.');
}
function drawProds(){
 const ps=Object.values(S.products).sort((a,b)=>(b.t||0)-(a.t||0)).slice(0,10);
 $('prods').innerHTML=ps.length?`<div class="ptitle">Your products</div><div class="plist">${ps.map(p=>`<button data-prod="p_${esc(p.code)}">${esc(p.name||'Product')}<small>${fmt(p.cal)} cal${p.serving?' · '+esc(p.serving):''}</small></button>`).join('')}</div>`:'';
}
$('bfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)onBarcode(f)};
$('bsheet').addEventListener('click',e=>{if(e.target.id==='bsheet'){closeOv('bsheet');return}const b=e.target.closest('[data-b]');if(!b)return;const a=b.dataset.b;
 if(a==='retry')$('bfile').click();else if(a==='manual'){closeOv('bsheet');openNew('quick');cur.code=bcode;drawDet();stat('Fill in one serving from the package. Tap Add and this barcode will log instantly next time.')}});
$('bsheet').addEventListener('submit',e=>{e.preventDefault();const v=$('bNum').value.replace(/\D/g,'');if(v.length>=6)lookup(v)});

/* ---------- events ---------- */
const openOv=id=>$(id).classList.remove('hide'),closeOv=id=>$(id).classList.add('hide');
$('fab').onclick=()=>{const k=view==='week'?sel:dk();$('mT').textContent='Add food to '+(k===dk()?'today':DAY[wd(k)]+(ws(k)===ws(dk())?'':', '+pd(k).toLocaleDateString('en-US',{month:'short',day:'numeric'})));drawProds();openOv('menu')};
$('menu').onclick=e=>{const pb=e.target.closest('[data-prod]');if(pb){closeOv('menu');const p=S.products[pb.dataset.prod];if(p)openProduct(p,p.code);return}
 const b=e.target.closest('[data-a]');if(e.target.id==='menu'||b)closeOv('menu');if(!b)return;const a=b.dataset.a;
 if(a==='barcode')$('bfile').click();else if(a==='weight')openW();else openNew(a)};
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
$('dName').oninput=e=>{cur.name=e.target.value;if(cur.isNew&&!cur.code&&!cur.list){if(cur.picked||cur.items.some(x=>x.fd)){cur.picked=false;cur.items=[];cur.calSet=false;cur.auto=true;cur.servings=1;drawDet()}cur.quick=true}drawRec()};
$('dPor').onchange=e=>{const f=BYNAME.get(cur.items[0].fd),z=f&&sizes(f).find(x=>x[0]===e.target.value);if(!z)return;cur.items=[foodItem(f,z[0],z[1])];cur.calSet=true;drawDet()};
$('dServ').onfocus=e=>e.target.select();
$('dServ').oninput=e=>{const v=parseFloat(e.target.value.replace(',','.'));if(v>0&&v<1000){cur.servings=r2(v);drawTot()}};
$('dServ').onblur=e=>{if(cur)e.target.value=cur.servings};
$('dName').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('dRec').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;const R=recs[+b.dataset.r];if(document.activeElement)document.activeElement.blur();
 if(R.f){cur.name=R.f[0];cur.servings=1;cur.items=[foodItem(R.f,...R.f[6][0])];cur.calSet=true;cur.auto=false;cur.quick=false;hint('');$('dName').value=cur.name;drawDet();$('det').scrollTop=0;return}
 const m=R.m,n=+m.servings||1;cur.picked=true;
 cur.name=m.name;cur.servings=n;cur.items=(m.items&&m.items.length?m.items:[{name:m.name,cal:m.cal/n,p:m.protein/n,c:m.carbs/n,f:m.fat/n}]).map(normItem);cur.calSet=true;cur.auto=false;cur.quick=false;hint('');if(document.activeElement)document.activeElement.blur();$('dName').value=cur.name;drawDet();$('det').scrollTop=0};
[['dCal','cal'],['dP','p'],['dC','c'],['dF','f']].forEach(([id,k])=>{
 $(id).onfocus=()=>{base={k,v:cur.items.map(x=>x[k])};$(id).select()};
 $(id).onblur=()=>{base=null;if(cur)drawTot()};
 $(id).oninput=e=>{
  const raw=e.target.value.replace(',','.').replace(k==='cal'?/[^\d]/g:/[^\d.]/g,'');if(raw!==e.target.value)e.target.value=raw;
  setTotal(k,parseFloat(raw)||0);hint('');
  if(k==='cal'){cur.calSet=raw!=='';cur.auto=raw===''}
  else if(cur.auto){const t=totals(),n=t.p*4+t.c*4+t.f*9;setTotal('cal',n);if(n)hint('Calories worked out from protein, carbs and fat. Type over them to change.')}
  drawTot();if(cur.items.length>1)drawItems();
 }});
$('byHand').onclick=()=>{cur.fix=null;cur.quick=true;stat('');drawDet();$('dName').focus()};
/* keep the Add button above the phone keyboard */
if(window.visualViewport){const vv=window.visualViewport,lift=()=>{const k=Math.max(0,window.innerHeight-vv.height-vv.offsetTop);$('det').style.setProperty('--kb',(k>80?k:0)+'px')};vv.addEventListener('resize',lift);vv.addEventListener('scroll',lift)}
$('sMinus').onclick=()=>{cur.servings=Math.max(.5,cur.servings-(cur.servings>1?1:.5));drawDet()};
$('sPlus').onclick=()=>{cur.servings=cur.servings<1?1:cur.servings+1;drawDet()};
$('fixGo').onclick=()=>{const t=$('fixTxt').value.trim();if(t)readLocal(t);else $('fixTxt').focus()};
function readLocal(t){
 const {items,lost}=readMeal(t);if(document.activeElement)document.activeElement.blur();
 if(!items.length){stat('I couldn’t find that in the food list. Try simpler words, like “chicken and rice”, or search instead.');return}
 cur.items=items;cur.list=true;cur.quick=false;cur.calSet=true;cur.auto=false;cur.fix=null;cur.name=items.map(x=>x.name.split(',')[0]).slice(0,4).join(', ');$('dName').value=cur.name;$('fixTxt').value='';
 stat((lost.length?'Couldn’t find: '+lost.join(', ')+'. Tap Add item to put it in. ':'')+'Check the list below and tap anything that’s off.');drawDet();$('det').scrollTop=0;
};
$('addIng').onclick=()=>{cur.items.push(normItem({}));cur.edit=cur.items.length-1;drawDet();$('dItems').querySelector('.ed input').focus()};
let iFoods=[];
$('dItems').onclick=e=>{const pf=e.target.closest('[data-if]');if(pf){const z=iFoods[+pf.dataset.if];cur.items[cur.edit]=foodItem(z,...z[6][0]);cur.edit=-1;cur.calSet=true;cur.auto=false;drawDet();return}
 const ed=e.target.closest('[data-ed]');if(ed){cur.edit=+ed.dataset.ed;drawDet();return}
 const rm=e.target.closest('[data-rm]');if(rm){cur.items.splice(+rm.dataset.rm,1);cur.edit=-1;if(!cur.items.length)cur.calSet=false;drawDet();return}
 if(e.target.closest('[data-ok]')){cur.edit=-1;drawDet()}};
$('dItems').addEventListener('focusin',e=>{const i=e.target.dataset.i;if(i!=null&&e.target.dataset.f==='cal'){const x=cur.items[i];x._b={cal:x.cal,p:x.p,c:x.c,f:x.f}}});
$('dItems').oninput=e=>{const i=e.target.dataset.i,f=e.target.dataset.f;if(i==null)return;const x=cur.items[i];
 if(f==='cal'){x.cal=+e.target.value||0;cur.calSet=true;cur.auto=false;const b=x._b;if(b&&b.cal>0&&x.cal>0){const k=x.cal/b.cal;x.p=Math.round(b.p*k);x.c=Math.round(b.c*k);x.f=Math.round(b.f*k)}drawTot()}else{x[f]=e.target.value;if(f==='name'){delete x.fd;iFoods=findFoods(x.name,5);$('iRec').innerHTML=iFoods.map((z,k)=>`<button data-if="${k}"><span>${esc(z[0])}<small>${esc(z[6][0][0])}</small></span><b>${fmt(z[2]*z[6][0][1]/100)} cal</b></button>`).join('')}}};
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(cur)closeDet();closeOv('menu');closeOv('wsheet');closeOv('bsheet')});

/* ---------- backup and install ---------- */
const okDoc=(id,o)=>{const day=d=>/^\d{4}-\d\d-\d\d$/.test(d);return o&&typeof o==='object'&&(o.kind==='meal'?day(o.day)&&Number.isFinite(+o.cal):o.kind==='weight'?day(o.day)&&Number.isFinite(+o.lb):o.kind==='product'?!!o.code:o.kind==='settings'&&id==='settings')};
$('bkOut').onclick=async()=>{
 try{
  const docs=await loadAll();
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
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('instCard').classList.add('hide');
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
initStore();
