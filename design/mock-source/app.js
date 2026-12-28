// A mock: it proves the look and the feel. The real app is written separately.
const SEL=__SEL__, D=__DATA__;
const $=s=>document.querySelector(s), $$=s=>document.querySelectorAll(s), root=document.documentElement;
const ic=(n,c='')=>`<svg class="i ${c}" aria-hidden="true"><use href="#${n}"/></svg>`;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// ---------- settings: personal, remembered, applied at once
const set={top:true,bot:true,side:'right',size:'normal',theme:'light',unit:'mm',dec:0,bg:'dots',bgs:1000,bgk:2,bgsnap:false,
  sky:'soft',skyc:'#c4d6e6',ground:true,groundc:'',gh:-300,shadow:true};
try{Object.assign(set,JSON.parse(localStorage.pwb||'{}'))}catch{}
const F={mm:1,cm:10,m:1000};
const show=mm=>{const t=(mm/F[set.unit]).toFixed(set.dec);return +t==0?t.replace('-',''):t};
function parse(t,plain){ // sums, comma or point, and a unit typed after the number
  const m=t.trim().replace(/,/g,'.').match(/^([\d+\-*\/(). ]+?)\s*(mm|cm|m)?$/);if(!m)return null;
  try{const n=Function('return '+m[1])();return isFinite(n)?n*(plain?1:F[m[2]||set.unit]):null}catch{return null}
}
function put(k,v){set[k]=v;if(k=='unit')set.dec={mm:0,cm:1,m:3}[v];
  try{localStorage.pwb=JSON.stringify(set)}catch{}look();if(k=='top'||k=='bot'){closeMenu();dock();qbar();seat();float();const e=$('#'+k);e.classList.remove('turn');void e.offsetWidth;e.classList.add('turn');if(gear)panel()}else draw()}
function look(){
  set.theme=='system'?root.removeAttribute('data-theme'):root.dataset.theme=set.theme;
  root.dataset.size=set.size;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>draw());

// ---------- state
let view='2d', sel=[], tool=null, mod=null, pal=null, start=null, cur=null, added=[], undone=[], bad=false, two=false, gear=false, snap=true, scale='1:50', kind=0;
const VAL={}, OPEN={}, LAST={};
const cam={x:0,y:0,S:.1,yaw:32,pitch:30,corner:0,fit:true};
let S=.1,OX=0,OY=0,MX=0,MY=0,W=0,HH=0,TOPB=60,BOTB=52,PW=272,TW=0,BW=0;
const X=x=>OX+x*S, Y=y=>OY+y*S;
const css=n=>getComputedStyle(root).getPropertyValue(n).trim(), px=n=>parseFloat(css(n));
const isW=i=>i[0]=='W', op=i=>D.ops.find(o=>o.id==i);

// ---------- walls as lines with a thickness, base and added ones alike
const base=D.walls.map(w=>w.o=='h'?{id:w.id,x1:w.a,y1:w.f,x2:w.b,y2:w.f,t:w.t,lo:w.va-w.a,hi:w.vb-w.a}:{id:w.id,x1:w.f,y1:w.a,x2:w.f,y2:w.b,t:w.t,lo:w.va-w.a,hi:w.vb-w.a});
const walls=()=>[...base,...added];
const wall=i=>walls().find(w=>w.id==i);
const frame=w=>{const l=Math.hypot(w.x2-w.x1,w.y2-w.y1)||1,u=[(w.x2-w.x1)/l,(w.y2-w.y1)/l];return{l,u,n:[-u[1],u[0]]}};
const loc=(w,x,y)=>{const f=frame(w),a=x-w.x1,b=y-w.y1;return[a*f.u[0]+b*f.u[1],a*f.n[0]+b*f.n[1],f]};
const PL=15;
// where an added wall's end meets another wall: how far to pull back to its face and to its core
function meet(w,end){
  const x=end?w.x2:w.x1,y=end?w.y2:w.y1,f=frame(w);
  for(const o of walls()){if(o===w||o.id==w.id)continue;const[u,v,g]=loc(o,x,y);
    const atEnd=Math.min(Math.abs(u),Math.abs(u-g.l))<2;
    if(Math.abs(v)<2&&u>-2&&u<g.l+2){const s=Math.abs(f.u[0]*g.n[0]+f.u[1]*g.n[1]);
      if(s<.2)return{face:0,core:0,run:1};
      if(atEnd&&o.id>'W-009')return{face:-w.t/2,core:PL-w.t/2,run:0,corner:1};
      return{face:o.t/2/s,core:(o.t/2-PL)/s,run:1}}}
  return{face:0,core:PL,run:0};
}
// Joined look by painting in layers: plaster, then cut line, then core, for all walls together
function paint(list,cls){
  if(!list.length)return'';
  const lw=1.7*K()/S,P=(w,a,b,h)=>{const{l,u,n}=frame(w),q=(s,t)=>`${(w.x1+u[0]*s+n[0]*t).toFixed(1)} ${(w.y1+u[1]*s+n[1]*t).toFixed(1)}`;return`M${q(a,-h)}L${q(l-b,-h)}L${q(l-b,h)}L${q(a,h)}Z`};
  const m=list.map(w=>[w,meet(w,0),meet(w,1)]),h=w=>w.t/2;
  const o=m.map(([w,a,b])=>P(w,a.face,b.face,h(w))).join(''),of=m.map(([w,a,b])=>P(w,a.run?a.core:a.face,b.run?b.core:b.face,h(w)-.3/S)).join(''),
    c=m.map(([w,a,b])=>P(w,a.core,b.core,h(w)-PL)).join(''),
    i=m.map(([w,a,b])=>P(w,a.core+(a.run?-lw*1.3:lw),b.core+(b.run?-lw*1.3:lw),h(w)-PL-lw)).join('');
  return`<g class="aw ${cls}"><path class="ao" d="${o}"/><path class="af" d="${of}"/><path class="ac" d="${c}"/><path class="ai" d="${i}"/><path class="ha" d="${i}"/></g>`;
}
const K=()=>clamp(S/.0756,.5,1);

// ---------- tools: [icon, name, key, group members]
const DRAW=[
 ['select','Select','Esc',[['select','Select','Esc'],['search','Find and select','Ctrl+F']]],0,
 ['grid','Grid','G'],
 ['wall','Wall','W',[['wall','Wall','W'],['curtain','Curtain wall','U']]],
 ['door','Door','D'],
 ['window','Window','N',[['window','Window','N'],['opening','Opening','O']]],
 ['column','Column','C',[['column','Column','C'],['beam','Beam','B']]],
 ['slab','Slab','S',[['slab','Slab','S'],['roof','Roof','R']]],
 ['stair','Stair','T',[['stair','Stair','T'],['railing','Railing','H']]],
 ['zone','Zone','Z'],
 ['object','Object','I'],0,
 ['dim','Dimension','M',[['dim','Dimension','M'],['level','Level mark','E']]],
 ['text','Text','X',[['text','Text','X'],['label','Label','A'],['line','Line','L'],['fill','Fill','F']]],
 ['section','Section','K',[['section','Section','K'],['elevation','Elevation','Y']]]];
const MOD=[
 ['select','Done','Esc'],0,
 ['move','Move','Ctrl+D'],['rotate','Rotate','Ctrl+E'],['mirror','Mirror','Ctrl+M'],['multiply','Multiply','Ctrl+U'],0,
 ['stretch','Stretch','Ctrl+H'],['split','Split','Ctrl+K'],['trim','Trim / extend','Ctrl+J'],['offset','Offset','Ctrl+G'],0,
 ['corner','Corners',''],['edge','Edge change',''],0,
 ['pick','Pick up settings','Alt+click',[['pick','Pick up settings','Alt+click'],['brush','Apply settings','Ctrl+Alt+click']]],
 ['trash','Delete','Del']];
const TOOLS=DRAW.filter(Boolean).flatMap(t=>t[3]||[t]), nameOf=t=>TOOLS.find(x=>x[0]==t)[1];
function use(t){gear=false;closeMenu();mod=null;sel=[];pal=null;start=cur=null;tool=t=='select'?null:t;draw()}
function modify(t){
  if(t=='select'){sel=[];mod=null}
  else if(t=='trash'){undone=[];added=added.filter(w=>!sel.includes(w.id));sel=[];mod=null}
  else mod=mod==t?null:t;
  pal=null;closeMenu();draw()}
function back(){ // Esc: one step at a time
  if(menu)closeMenu();else if(gear){gear=false;draw()}else if(start){start=null;draw()}else if(tool)use('select');else if(mod){mod=null;draw()}else{sel=[];pal=null;draw()}}

// ---------- docks
const cx=(l,r,w)=>Math.round(Math.max(l,Math.min((l+r-w)/2,r-w)));
const grab=(k,up,n,key)=>`<button class="grab g2 ${up?'up':''}" data-bar="${k}" data-f="${k}" aria-expanded="${set[k]}" aria-label="${n}" data-tip="${n}" data-key="${key}">${ic('down')}</button>`;
// puts items in a dock; what doesn't fit goes into one "more" button at the end
function fill(el,items,tail,avail){
  let n=items.length;
  for(;;){
    let a=items.slice(0,n);while(a.length&&!a[a.length-1])a.pop();
    const rest=items.slice(n).filter(Boolean);
    el.innerHTML=a.map(i=>i?i.html:'<div class="gap"></div>').join('')+(rest.length?`<button class="slot g2" id="${el.id}more" aria-label="More" data-tip="More">${ic('dots3')}</button>`:'')+tail;
    if(el.offsetWidth<=avail||n<=1)return rest;n--;
  }
}
const down=(b,html,w)=>{const r=b.getBoundingClientRect();return `<div class="menu surface g2 pop" style="left:${Math.max(8,Math.min(r.left-6,W-w-8))}px;top:${$('#top').getBoundingClientRect().bottom+6}px;width:${w}px;max-height:${HH-TOPB-BOTB}px">${html}</div>`};
const up=(b,html,w)=>{const r=b.getBoundingClientRect(),t=$('#bot').getBoundingClientRect().top;return `<div class="menu surface g2 pop" style="left:${Math.max(8,Math.min(r.left-6,W-w-8))}px;bottom:${HH-t+6}px;width:${w}px;max-height:${t-6-TOPB}px">${html}</div>`};
const toolrow=m=>`<button class="mi g2" data-t="${m[0]}" ${m[4]?'disabled':''}>${ic(m[0])}${m[1]}<span class="k">${m[2]}</span></button>`;
let FACE=0;
function dock(){
  const mode=sel.length&&!tool, list=mode?MOD:DRAW, run=mode?mod:tool, el=$('#top');
  const doors=sel.some(i=>!isW(i)),off=view!='2d'?(mode?MOD:TOOLS).filter(t=>t&&!['select','search','pick','brush','trash'].includes(t[0])).map(t=>t[0]):!mode?[]:sel.length>1?['corner','edge']:doors?['rotate','split','trim','offset','corner']:[];
  const face=(t)=>t[3]&&LAST[t[0]]?t[3].find(m=>m[0]==LAST[t[0]]):t;
  const slot=(t,i)=>{const f=face(t);return`<button class="slot g2 ${t[3]?'more':''} ${run==f[0]?'run':!run&&!mode&&i==0?'idle':''}" ${off.includes(f[0])?'disabled':''} data-i="${i}" data-f="s${i}" data-tip="${f[1]}" data-key="${f[2]}" aria-label="${f[1]}">${ic(f[0])}</button>`};
  const L=$('#tl').getBoundingClientRect().right+10,R=W-8;
  const place=w=>{const c=(W-w)/2;el.style.left=Math.round(c>=L?c:cx(L,R,w))+'px'};
  const tail=grab('top',1,'Collapse tools','Ctrl+↑'),build=l=>fill(el,l.map((t,i)=>t&&{html:slot(t,i),t}),tail,R-L);
  el.classList.remove('shut');el.style.width='';
  if(!FACE){el.innerHTML='';fill(el,MOD.map((t,i)=>t&&{html:slot(t,i),t}),tail,9999);const a=el.offsetWidth;fill(el,DRAW.map((t,i)=>t&&{html:slot(t,i),t}),tail,9999);FACE=Math.max(a,el.offsetWidth)}
  const rest=build(list);
  // both faces share one width, so the arrow and the handle stay put
  if(!rest.length&&R-L>=FACE)el.style.width=FACE+'px';
  TW=Math.max(el.offsetWidth,Math.min(FACE,R-L));place(el.offsetWidth);
  if(!set.top){const i=Math.max(0,list.findIndex(x=>x&&face(x)[0]==run)),t=list[i];el.classList.add('shut');el.style.width='';
    el.innerHTML=slot(t,i)+grab('top',0,'Show tools','Ctrl+↑');place(el.offsetWidth);el.querySelector('.slot').onclick=()=>put('top',true);return}
  const go=(t,g)=>{if(g)LAST[g]=t;mode?modify(t):use(t)};
  const wire=g=>$$('#menus [data-t]').forEach(b=>b.onclick=()=>go(b.dataset.t,g||DRAW.find(t=>t&&t[3]?.some(m=>m[0]==b.dataset.t))?.[0]));
  el.querySelectorAll('.slot[data-i]').forEach(b=>b.onclick=()=>{const i=b.dataset.i,t=list[i],f=face(t),was=menu=='fly'+i;
    if(was){closeMenu();return}
    const stay=mode&&t[3]||f[0]=='select'&&!tool&&!mode;
    if(!stay)go(f[0]);
    if(t[3]&&!(f[0]=='select'&&!stay)){const n=$(`#top .slot[data-i="${i}"]`);if(n){open('fly'+i,down(n,t[3].map(m=>toolrow([...m,...Array(4-m.length).fill(0),off.includes(m[0])].slice(0,5))).join(''),236),n);wire(t[0])}}});
  const m=$('#topmore');if(m)m.onclick=()=>{open('topmore',down(m,rest.flatMap(i=>i.t[3]||[i.t]).map(m=>toolrow([m[0],m[1],m[2],0,off.includes(m[0])])).join(''),236),m);wire()};
}
const VIEWS=[['2d','2D','F2'],['3d','3D','F3'],['iso','Iso','F4']];
const NAMES={view:'Story and view',scale:'Scale',layers:'Layers',style:'Drawing style',snap:'Snap',guide:'Guide lines'};
function qbar(){
  const el=$('#bot'),flat=view=='2d',o=(m,v,i,k='',dis)=>({m,v,dis,html:`<button class="opt g2" data-m="${m}" data-tip="${NAMES[m]}" data-key="${k}" ${dis?'disabled':''}>${i?ic(i,'s'):''}${v}</button>`});
  const views={html:`<div class="views g2" role="group" aria-label="View">${VIEWS.map(v=>`<button class="g2 ${v[0]==view?'on':''}" data-v="${v[0]}" data-f="v${v[0]}" aria-pressed="${v[0]==view}" aria-label="${{'2d':'2D plan','3d':'3D','iso':'Isometric'}[v[0]]}" data-tip="${v[0]=='iso'?view=='iso'?'Isometric, next corner':'Isometric':v[0]=='2d'?'2D plan':'3D'}" data-key="${v[2]}">${v[1]}</button>`).join('')}</div>`};
  const story=o('view','Lantai 1'),sc=o('scale',scale,'','',!flat);
  const items=[views,story,sc,0,o('layers','Denah arsitektur','stack','Ctrl+L'),o('style','DED hitam-putih','style'),0,
    {m:'snap',v:snap?'On':'Off',dis:!flat,html:`<button class="opt ic g2 ${snap?'on':''}" data-m="snap" data-f="snap" aria-pressed="${snap}" aria-label="Snap" data-tip="Snap ${snap?'on':'off'}" data-key="Q" ${flat?'':'disabled'}>${ic('magnet','s')}</button>`},
    {m:'guide',v:'',dis:!flat,html:`<button class="opt ic g2" data-m="guide" aria-label="Guide lines" data-tip="Guide lines" data-key="Shift+G" ${flat?'':'disabled'}>${ic('guide','s')}</button>`}];
  el.classList.remove('shut');
  const rest=fill(el,items,grab('bot',0,'Collapse view bar','Ctrl+↓'),W-92);BW=el.offsetWidth;
  if(!set.bot){el.classList.add('shut');el.innerHTML=views.html+story.html+sc.html+grab('bot',1,'Show view bar','Ctrl+↓')}
  el.style.left=Math.round((W-el.offsetWidth)/2)+'px';
  const go=(m,b)=>{if(m=='snap'){snap=!snap;closeMenu();qbar();return}open(m,up(b,MENUS[m](),248),b)};
  el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>go(b.dataset.m,b));
  el.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>turnTo(b.dataset.v));
  const m=$('#botmore');if(m)m.onclick=()=>{open('botmore',up(m,rest.map(i=>`<button class="mi g2" data-m="${i.m}" ${i.dis?'disabled':''}>${NAMES[i.m]}<span class="k">${i.v}</span></button>`).join(''),232),m);
    $$('#menus [data-m]').forEach(x=>x.onclick=()=>go(x.dataset.m,m))};
}
// the panel keeps its place at the top; it starts under the top dock only when the two would meet
function seat(){
  const p=$('#panel'),right=set.side=='right',left=W-PW-16,clash=!right||Math.max($('#tl').getBoundingClientRect().right+18+TW,W/2+TW/2+8)>left;
  p.style.left=right?'':'16px';p.style.right=right?'16px':'';
  p.style.top=(clash?TOPB:16)+'px';p.style.maxHeight=HH-(clash?TOPB:16)-BOTB+'px';
}

// ---------- menus
const mi=(t,k='',c='')=>`<button class="mi g2 ${c}">${t}<span class="k">${k}</span></button>`, cap=t=>`<div class="cap">${t}</div>`, hr='<div class="hr"></div>';
const lay=(t,on=1,lk=0)=>`<div class="mi g2 ${on?'':'off'}">${t}<span class="r">${ic('eye','s')}${ic(lk?'lock':'unlock',lk?'s':'s u')}</span></div>`;
const MENUS={
 file:()=>mi('New project','Ctrl+N')+mi('Open','Ctrl+O')+mi('Place a scan, photo or PDF')+mi('Earlier versions')+hr+mi('Library','Ctrl+B')+hr+mi('Publish PDF','Ctrl+P')+mi('Export DXF')+mi('Export IFC'),
 view:()=>cap('Stories')+mi('Atap','PageUp')+mi('Lantai 2')+mi('Lantai 1','','on')+mi('Show story below','Alt+F2')+mi('Edit stories')+cap('Section and elevation')+mi('Potongan A-A')+mi('Tampak Depan')+hr+mi('Sheets','F6')+mi('Schedules'),
 scale:()=>['1:20','1:50','1:100','1:200'].map(s=>`<button class="mi g2 ${s==scale?'on':''}" onclick="scale='${s}';draw()">${s}</button>`).join(''),
 layers:()=>mi('Denah arsitektur','','on')+mi('Denah struktur')+mi('Denah atap')+mi('Potongan dan tampak')+mi('Save as new combination')+hr+lay('Grid')+lay('Dinding')+lay('Kolom')+lay('Balok',0)+lay('Pelat')+lay('Pintu-Jendela')+lay('Ruang')+lay('Tangga')+lay('Atap',0)+lay('Furnitur')+lay('Dimensi')+lay('Underlay',1,1),
 guide:()=>mi('Place a guide line','Shift+G')+mi('Remove all guide lines'),
 style:()=>mi('DED hitam-putih','','on')+mi('Presentasi')+mi('Sketsa')
};
let menu=null,owner=null;
function open(id,html,b){const same=menu==id;closeMenu();if(same)return;menu=id;owner=b;$('#menus').innerHTML=html;b?.classList.add('open');untip()}
function closeMenu(){menu=owner=null;$('#menus').innerHTML='';$$('.open:not(.sec)').forEach(q=>q.classList.remove('open'))}

// ---------- fields
const row=(l,c)=>`<div class="row"><label>${l}</label>${c}</div>`;
// k names the value; numbers are kept in mm and shown in the chosen unit
const num=(k,mm,c='')=>{const v=k in VAL?VAL[k]:mm;return`<span class="nf ${set.unit!='mm'?'u':''}"><input class="fld g2 ${c}" inputmode="decimal" data-k="${k}" data-f="${k}" data-mm="${v}" value="${show(v)}">${set.unit!='mm'?`<i>${set.unit}</i>`:''}</span>`};
const txt=(k,v)=>`<input class="fld g2" data-k="${k}" data-f="${k}" data-text="1" value="${VAL[k]??v}">`;
const pick=v=>`<button class="fld g2 ${v?'':'various'}">${v||'Various'}${ic('down','s')}</button>`;
const sec=(p,t,sum,o,b)=>{const k=p+t,on=OPEN[k]??o;return`<section class="sec ${on?'open':''}"><button data-sec="${k}" data-f="${k}" aria-expanded="${!!on}">${t}<span>${sum}</span>${ic('chev','s')}</button><div class="body">${b}</div></section>`};
const refs=on=>`<div class="seg g2">${[['Outside face',3],['Centre',9],['Inside face',15],['Core face',5.5]].map((r,i)=>`<button class="g2 ${i==on?'on':''}" data-tip="${r[0]}" aria-label="${r[0]}"><svg width="28" height="18" viewBox="0 0 28 18"><path d="M3 5.500h22v7H3z" fill="currentColor" opacity=".22"/><path d="M3 3h22M3 15h22" stroke="currentColor" stroke-width=".9" opacity=".7"/><path d="M1 ${r[1]}h26" stroke="var(--accent)" stroke-width="2"/></svg></button>`).join('')}</div>`;
__COMP__
const seg=(k,list)=>`<div class="seg g2">${list.map(([v,t])=>`<button class="g2 ${set[k]===v?'on':''}" data-set="${k}" data-v='${JSON.stringify(v)}' data-f="${k}${v}" aria-pressed="${set[k]===v}">${t}</button>`).join('')}</div>`;
const sw=(k,n)=>`<button class="sw ${set[k]?'on':''}" role="switch" aria-checked="${!!set[k]}" aria-label="${n}" data-set="${k}" data-v="${!set[k]}" data-f="${k}"></button>`;
const swatches=(k,list)=>`<div class="swt">${list.map(([c,n])=>`<button class="g2 ${set[k]==c?'on':''}" style="background:${c||'var(--v-ground)'}" data-set="${k}" data-v='"${c}"' data-f="${k}${c}" data-tip="${n}" aria-label="${n}"></button>`).join('')}</div>`;

// ---------- panels
const head=(i,t,id='',star=1)=>`<header>${ic(i)}<h1>${t}</h1><span class="id">${id}</span>${star?`<button class="btn g2" data-tip="Favorites" aria-label="Favorites">${ic('star','s')}</button>`:''}</header>`;
const wallBody=(k,t,own)=>sec('w','Position','',1,row('Reference',refs(t==180?0:1))+(own!=null?row('Length',num(k+'len',own)):'')+row('Height',num(k+'h',3500))+row('Base offset',num(k+'b',0)))
  +sec('w','Shape','Straight',0,row('Slant',txt(k+'sl','0°')))
  +sec('w','Build-up','',1,card(t==180?1:0)+row('Role',pick(t==180?'Exterior':'Interior'))+row('Free end',pick('Plaster wraps')))
  +sec('w','Look','From material',0,row('Surface',pick('From material')))+sec('w','Info','Dinding, Lantai 1',0,(own!=null?row('ID',txt(k+'id',k)):'')+row('Layer',pick('Dinding')));
// drawing tools: rows as [label, kind, value]; n = length, s = list, t = words
const TP={
 search:{Shape:[['Element','s','Wall'],['Composite','s','Any'],['Layer','s','Any'],['Story','s','Lantai 1']]},
 grid:{m:'Set of axes',Position:[['Angle','t','0°']],Shape:[['Across','t','3500, 2000, 3500'],['Down','t','2800, 3200'],['Past building','n',1500]],Look:[['Line','s','Dash-dot'],['Bubbles','s','Both ends']]},
 curtain:{Position:[['Base offset','n',0]],Shape:[['Verticals','n',1000],['Transom','n',900]],'Build-up':[['Mullion','s','Aluminium 50 x 100'],['Glass','n',8]]},
 door:{Position:[['Held from','s','Nearer end'],['Sill','n',0]],Shape:[['Width','n',900],['Height','n',2100]],'Build-up':[['Kusen','s','Aluminium 100 x 45'],['Panel','s','Single swing']]},
 window:{Position:[['Held from','s','Nearer end'],['Sill','n',900]],Shape:[['Width','n',1200],['Height','n',1200],['Divisions','t','2']],'Build-up':[['Kusen','s','Aluminium 100 x 45'],['Panel','s','Side hung']]},
 opening:{Position:[['Sill','n',0]],Shape:[['Shape','s','Rectangle'],['Width','n',1000],['Height','n',2100],['Depth','s','Right through']]},
 column:{Position:[['Anchor','s','Centre'],['Base offset','n',0]],Shape:[['Width','n',300],['Depth','n',300],['Rotation','t','0°']],'Build-up':[['Core','s','Beton bertulang'],['Finish','s','Plaster 15']]},
 beam:{Position:[['Top level','n',0]],Shape:[['Width','n',200],['Depth','n',400]],'Build-up':[['Material','s','Beton bertulang']]},
 slab:{m:'Rectangle',Position:[['Level','n',0],['Edge','s','Held to wall']],'Build-up':[['Composite','s','Keramik, spesi, beton 120']]},
 roof:{m:'Pelana',Position:[['Eave','s','Top of ring balok']],Shape:[['Pitch','t','30°'],['Overhang','n',800]],'Build-up':[['Covering','s','Genteng tanah liat']]},
 stair:{m:'U with landing',Position:[['From','s','Lantai 1'],['To','s','Lantai 2']],Shape:[['Width','n',1000],['Riser','n',175],['Tread','n',280]],'Build-up':[['Structure','s','Concrete waist']]},
 railing:{Position:[['Side offset','n',50]],Shape:[['Height','n',1000]],'Build-up':[['Posts at','n',1000],['Infill','s','Balusters']]},
 zone:{m:'Click inside walls',Shape:[['Boundary','s','Automatic'],['Height','n',3000]],Look:[['Label','s','Name, area']]},
 object:{Position:[['Rotation','t','0°'],['Level','n',0]],Shape:[['Block','s','Kursi makan']]},
 dim:{m:'Chain',Shape:[['Direction','s','Aligned']],Look:[['Ends','s','Tick'],['Text','t','2.5']]},
 level:{Look:[['Symbol','s','Plan'],['Prefix','s','FFL']]},text:{Look:[['Size','t','2.5'],['Align','s','Left']]},
 label:{Shape:[['Leader','s','Bent']],Look:[['Shows','s','Composite']]},line:{m:'Chain',Look:[['Weight','s','0.25'],['Line','s','Solid']]},
 fill:{Look:[['Hatch','s','Solid'],['Outline','s','Off']]},section:{Shape:[['View depth','n',10000]],Look:[['Letter','t','A']]},elevation:{Shape:[['View depth','n',10000]],Look:[['Name','s','Tampak Depan']]}
};
const ctl=(t,[l,k,v])=>row(l,k=='n'?num(t+l,v):k=='s'?pick(v):txt(t+l,v));
function toolPanel(t){
  if(t=='wall')return head('wall','Wall')+`<div class="methods"><div class="seg g2">${[['seg1','Single'],['chain','Chain'],['rectm','Rectangle'],['arcm','Curved'],['onlines','On picked lines']].map((m,i)=>`<button class="g2 ${i==1?'on':''}" data-tip="${m[1]}" aria-label="${m[1]}">${ic(m[0])}</button>`).join('')}</div></div>`+wallBody('new',130);
  const p=TP[t];return head(t,nameOf(t),'',t!='search')+(p.m?`<div class="methods">${row('Draw by',pick(p.m))}</div>`:'')+['Position','Shape','Build-up','Look'].filter(g=>p[g]).map(g=>sec('t',g,'',1,p[g].map(r=>ctl(t,r)).join(''))).join('')+(t=='search'?'':sec('t','Info','Lantai 1',0,row('Layer',pick('Automatic'))));
}
const opPanel=(o,k,many)=>{const d=o.k=='door';return sec('d','Position','',1,row('Held from',pick('Nearer end'))+(d&&!many?row('Hinge',`<div class="seg g2"><button class="g2 ${o.hinge=='lo'?'on':''}">Left</button><button class="g2 ${o.hinge=='hi'?'on':''}">Right</button></div>`):'')+row('Sill',num(k+'sill',o.z0)))
  +sec('d','Shape','',1,row('Width',num(k+'w',o.l,bad&&k=='P3'?'bad':''))+row('Height',num(k+'h',o.z1-o.z0)))
  +sec('d','Build-up',d?'Aluminium, single swing':'Aluminium, side hung',0,row('Kusen',pick('Aluminium 100 x 45')))+sec('d','Look',d?'Arc':'From style',0,'')+sec('d','Info',k?k+', Lantai 1':'Lantai 1',0,row('Mark',txt(k+'mark',k.replace('b',''))))};
function selPanel(){
  const keep=['move','rotate','mirror'].includes(mod)?`<div class="methods">${row('Keep original','<button class="sw" role="switch" aria-checked="false" aria-label="Keep original" onclick="this.classList.toggle(\'on\')"></button>')}</div>`:'';
  if(sel.length==1){const i=sel[0];
    if(isW(i)){const w=wall(i),f=frame(w),l=w.hi!=null?w.hi-w.lo:f.l-meet(w,0).face-meet(w,1).face;return head('wall','Wall',i)+keep+wallBody(i,w.t,Math.round(l))}
    const o=op(i),d=o.k=='door';return head(d?'door':'window',d?'Door':'Window',i.replace('b',''))+keep+(bad&&i=='P3'?`<div class="notice g2"><p>Too wide for this wall. There is room for ${show(970)}.</p><button class="act g2" id="fix">Make it ${show(970)}</button></div>`:'')+opPanel(o,i)}
  const ws=sel.filter(isW),os=sel.filter(i=>!isW(i)),g=[[ws,'wall'],[os,os.every(i=>op(i).k=='door')?'door':'opening']].filter(x=>x[0].length);kind=Math.min(kind,g.length-1);
  const t=[...new Set(ws.map(i=>wall(i).t))].sort(),names=(n,w)=>n+' '+w+(n>1?'s':'');
  const body=g[kind][1]!='wall'?opPanel(op(os[0]),'',1):t.length==1?wallBody('many',t[0]):
    sec('w','Position','',1,row('Reference',refs(-1))+row('Height',num('manyh',3500))+row('Base offset',num('manyb',0)))+sec('w','Shape','Straight',0,'')
    +sec('w','Build-up','',1,`<button class="comp g2" id="compbtn">${comp(COMPS[1][2])}<div style="height:6px"></div>${comp(COMPS[0][2])}<div class="t various">Various<span>${show(130)} and ${show(180)}</span></div></button>`+row('Role',pick(''))+row('Free end',pick('Plaster wraps')))
    +sec('w','Look','From material',0,'')+sec('w','Info','Dinding, Lantai 1',0,'');
  return head(g[0][1],sel.length+' selected','',0)+(g.length>1?`<div class="tabs"><div class="seg g2">${g.map((x,i)=>`<button class="g2 ${i==kind?'on':''}" data-kind="${i}">${names(x[0].length,x[1])}</button>`).join('')}</div></div>`:'')+keep+body;
}
const SKY=[['#c4d6e6','Pale blue'],['#eee3d2','Warm'],['#dcdcd8','Grey'],['#c9d6cb','Green'],['#34445a','Dusk'],['#121316','Night']];
const SOIL=[['','Neutral'],['#cfd6c0','Grass'],['#ddd1bd','Sand'],['#c6c6c2','Paving'],['#8f9a86','Dark green'],['#4a4844','Soil']];
const settings=()=>`<header>${ic('gearicon')}<h1>Settings</h1><button class="btn g2" id="shut" data-tip="Close" data-key="Esc" aria-label="Close">${ic('cross','s')}</button></header>`
 +sec('s','Workspace','',1,row('Top dock',sw('top','Top dock'))+row('Bottom dock',sw('bot','Bottom dock'))+row('Panel side',seg('side',[['left','Left'],['right','Right']]))+row('Size',seg('size',[['compact','Compact'],['normal','Normal']])))
 +sec('s','Theme','',1,`<div class="row">${seg('theme',[['light','Light'],['dark','Dark'],['system','Computer']])}</div>`)
 +sec('s','Units',set.unit+', '+set.dec+' decimals',1,row('Length',seg('unit',[['mm','mm'],['cm','cm'],['m','m']]))+row('Decimals',seg('dec',[[0,'0'],[1,'1'],[2,'2'],[3,'3']]))+row('Angle','<span class="say">Degrees</span>'))
 +sec('s','Background grid',{off:'Off',dots:'Dots',lines:'Lines'}[set.bg],view=='2d',row('Show',seg('bg',[['off','Off'],['dots','Dots'],['lines','Lines']]))+row('Spacing',num('set:bgs',set.bgs))+row('Strength',seg('bgk',[[1,'Low'],[2,'Mid'],[3,'High']]))+row('Snap to it',sw('bgsnap','Snap to background grid')))
 +sec('s','3D',{plain:'Plain sky',soft:'Soft sky',colour:'Own sky'}[set.sky],view!='2d',row('Sky',seg('sky',[['plain','Plain'],['soft','Soft'],['colour','Colour']]))+(set.sky=='colour'?row('',swatches('skyc',SKY)):'')+row('Ground',sw('ground','Ground'))+(set.ground?row('',swatches('groundc',SOIL))+row('Ground level',num('set:gh',set.gh)):'')+row('Shadows',sw('shadow','Shadows')));
let shownPanel='';
function panel(){
  const p=$('#panel'),was=document.activeElement?.dataset?.f,top=p.scrollTop,id=gear?'gear':tool||sel.join();
  VAL['set:bgs']=set.bgs;VAL['set:gh']=set.gh;
  const h=gear?settings():tool?toolPanel(tool):sel.length?selPanel():'';
  if(p.hidden&&h){p.classList.remove('pop');void p.offsetWidth;p.classList.add('pop')}
  p.hidden=!h;p.innerHTML=h;p.setAttribute('aria-label',gear?'Settings':'Element settings');p.scrollTop=id==shownPanel?top:0;shownPanel=id;
  $$('#panel [data-sec]').forEach(b=>b.onclick=()=>{const o=b.parentNode.classList.toggle('open');OPEN[b.dataset.sec]=o;b.setAttribute('aria-expanded',o)});
  $$('#panel [data-set]').forEach(b=>b.onclick=()=>put(b.dataset.set,JSON.parse(b.dataset.v)));
  $$('#panel [data-kind]').forEach(b=>b.onclick=()=>{kind=+b.dataset.kind;panel()});
  $$('#panel .seg button:not([data-set]):not([data-kind])').forEach(b=>b.onclick=()=>{b.parentNode.querySelector('.on')?.classList.remove('on');b.classList.add('on')});
  const q=(s,f)=>{const e=$(s);if(e)e.onclick=f};
  q('#shut',()=>{gear=false;draw()});q('#fix',()=>{VAL.P3w=970;bad=false;draw()});
  q('#compbtn',()=>{const c=$('#compbtn'),r=p.getBoundingClientRect(),y=c.getBoundingClientRect(),w=wall(sel[0])||{t:130};
    open('comp',`<div class="menu surface g2 pop" style="${set.side=='right'?`right:${W-r.left+8}`:`left:${r.right+8}`}px;top:${Math.max(TOPB,Math.min(y.top-40,HH-BOTB-456))}px;width:272px;max-height:${HH-TOPB-BOTB}px">${COMPS.map((k,i)=>`<button class="cmp g2 ${sel.length<2&&i==(w.t==180?1:0)?'on':''}">${comp(k[2],242)}<div class="t">${k[0]}<span>${show(k[1])}</span></div></button>`).join('')}${hr}${mi('Edit this composite')}</div>`,c)});
  if(was)[...$$('#panel [data-f],.dock [data-f]')].find(e=>e.dataset.f==was)?.focus({preventScroll:true});
}

// ---------- what follows the drawing: handles, palette, tracker, warning
const hd=(x,y)=>`<rect class="hd" x="${X(x)-4.5}" y="${Y(y)-4.5}" width="9" height="9" rx="2.500"/>`;
const edgeBar=(x,y,a)=>`<rect class="hd" transform="translate(${X(x)} ${Y(y)}) rotate(${a})" x="-7" y="-3" width="14" height="6" rx="3"/>`;
// keeps small floating things between the docks and clear of the panel
function keep(el,x,y,dx,dy){const on=!$('#panel').hidden,w=el.offsetWidth,h=el.offsetHeight,lo=on&&set.side=='left'?PW+24:8,R=(on&&set.side=='right'?W-PW-16:W)-8;
  let l=x+dx,t=y+dy;if(l+w>R)l=x-Math.abs(dx)-w;if(t+h>HH-BOTB)t=y-Math.abs(dy)-h;
  el.style.left=clamp(l,lo,Math.max(lo,R-w))+'px';el.style.top=clamp(t,TOPB,HH-BOTB-h)+'px'}
const PAL={W:[['offset','Push this edge'],['edge','Curve'],['corner','Add a corner'],['split','Split here'],['slope','Slope the top'],['flip','Swap outside and inside']],
  O:[['flip','Flip hinge'],['mirror','Flip side'],['dim','Held from'],['door','Swap type']]};
function float(){ // builds the parts; over() places them
  const f=$('#float'),flat=view=='2d';
  const want=(flat&&pal?'pal'+pal.id:'')+(flat&&tool=='wall'&&start?'track':'')+(flat&&bad?'bad'+set.unit+set.dec+VAL.P3w:'')+(two?'two':'');
  if(f.dataset.has!=want){f.dataset.has=want;
    f.innerHTML=(flat&&pal?`<div id="pal" class="surface g2 pop">${PAL[isW(pal.id)?'W':'O'].map(b=>`<button class="btn g2" data-tip="${b[1]}" aria-label="${b[1]}">${ic(b[0])}</button>`).join('')}</div>`:'')
     +(flat&&tool=='wall'&&start?`<div id="track" class="surface g2"><label>Length<input class="g2" aria-label="Length"></label><label>Angle<input class="g2" aria-label="Angle"></label></div>`:'')
     +(flat&&bad?`<div class="badtag g2">${show(VAL.P3w??1100)} wide, room for ${show(970)}</div>`:'')
     +(two?`<div id="two" class="surface g2 pop"><h1>Rumah A was changed on two computers</h1><p>Both are kept. Which one do you want to continue?</p>
      <div class="ver"><div>This computer<small>Today 14.10, 12 changes</small></div><button class="act main g2">Continue this one</button></div>
      <div class="ver"><div>Laptop<small>Today 13.52, 4 changes</small></div><button class="act g2">Look at it</button></div></div>`:'');
    $$('#two .act').forEach(b=>b.onclick=()=>{two=false;draw()});
    const t=$('#track input');if(t){t.oninput=()=>t.dataset.typed=1;track();t.focus({preventScroll:true});t.select()}
  }
  over();
}
function trimmed(w){return frame(w).l-Math.max(0,meet(w,0).face)-Math.max(0,meet(w,1).face)}
function track(){const t=$('#track');if(!t||!cur)return;const[a,b]=t.querySelectorAll('input'),w={id:'new',x1:start.x,y1:start.y,x2:cur.x,y2:cur.y,t:130};
  if(!a.dataset.typed){a.value=show(trimmed(w));if(document.activeElement==a)a.select()}
  b.value=((Math.atan2(start.y-cur.y,cur.x-start.x)*180/Math.PI+360)%360).toFixed(1).replace('.0','')+'°'}
function over(){
  const o=$('#over'),h=$('#hot');if(view!='2d'){o.innerHTML='';return}
  let s='';
  $('#more').innerHTML=paint(added,'');
  h.innerHTML=sel.filter(isW).map(i=>SEL[i]||paint([wall(i)],'sel')).join('');
  if(tool=='wall'&&cur){
    if(start){h.innerHTML=paint([{id:'new',x1:start.x,y1:start.y,x2:cur.x,y2:cur.y,t:130}],'sel prev');s+=hd(start.x,start.y)}
    const x=X(cur.x),y=Y(cur.y);
    if(cur.g)s+=`<path class="gl" d="M${X(cur.g[0])} ${Y(cur.g[1])}L${x} ${y}"/>`;
    if(cur.n){s+=cur.p?`<rect class="snap" x="${x-5.5}" y="${y-5.5}" width="11" height="11" rx="1"/>`:`<path class="snap" d="M${x-5} ${y}h10M${x} ${y-5}v10"/><circle class="snap" cx="${x}" cy="${y}" r="7"/>`;
      s+=`<text class="sn" x="${x-12}" y="${y-14}">${cur.n}</text>`}
  }
  if(sel.length==1&&isW(sel[0])){const w=wall(sel[0]),f=frame(w),lo=w.lo??Math.max(0,meet(w,0).face),hi=w.hi??f.l-Math.max(0,meet(w,1).face),p=(u,v)=>[w.x1+f.u[0]*u+f.n[0]*v,w.y1+f.u[1]*u+f.n[1]*v],a=Math.atan2(f.u[1],f.u[0])*180/Math.PI;
    // edge handles sit in the middle of the longest solid piece
    let e=[lo,...D.ops.filter(q=>q.w==w.id).flatMap(q=>[q.s,q.s+q.l]).sort((a,b)=>a-b),hi],m=[0,0];for(let i=0;i<e.length;i+=2)if(e[i+1]-e[i]>m[1]-m[0])m=[e[i],e[i+1]];const c=(m[0]+m[1])/2;
    const A=p(lo,0),B=p(hi,0);s+=`<path class="ref" d="M${X(A[0])} ${Y(A[1])}L${X(B[0])} ${Y(B[1])}"/>`+edgeBar(...p(c,-w.t/2),a)+edgeBar(...p(c,w.t/2),a)+hd(...A)+hd(...B)}
  if(bad)s+=`<path class="badbox" d="M${X(5400)} ${Y(1765)}H${X(5600)}V${Y(1765+(VAL.P3w??1100))}H${X(5400)}z"/>`;
  o.innerHTML=s;
  $$('.op').forEach(e=>{e.classList.toggle('on',sel.includes(e.id)&&!(bad&&e.id=='P3'));e.classList.toggle('bad',bad&&e.id=='P3')});
  if($('#pal'))keep($('#pal'),X(pal.x),Y(pal.y),16,-19);
  if($('#track'))keep($('#track'),X(cur?.x??start.x),Y(cur?.y??start.y),18,16);
  const b=$('.badtag');if(b)keep(b,X(5350)-b.offsetWidth,Y(2315)-10,0,0);
}

// ---------- plan camera
function room(){const strip=PW+32;return set.side=='right'?[24,W-strip]:[strip,W-24]}
function middle(){const[l,r]=room();MX=(l+r)/2;MY=(TOPB+HH-BOTB)/2;return[r-l,HH-TOPB-BOTB]}
function fit(){const[w,h]=middle();cam.fit=true;
  if(view=='2d'){cam.S=Math.min(w/10700,h/8750);cam.x=4020;cam.y=3045}
  else{ // measure the building as this camera sees it, then centre it; perspective needs a few rounds
    cam.x=4500;cam.y=3300;if(!(cam.S>.02))cam.S=.06;const pts=[[-90,-90],[9090,-90],[9090,6090],[-90,6090]].flatMap(p=>[[...p,-300],[...p,D.H]]).concat([[2600,7400,-300],[5500,7400,-300]]);
    for(let i=0;i<8;i++){const e=eye(),q=pts.map(p=>{const v=[p[0]-e.T[0],-p[1]-e.T[1],p[2]-e.T[2]],m=a=>a[0]*v[0]+a[1]*v[1]+a[2]*v[2],s=1-m(e.d)*e.k;return[m(e.r)/s,m(e.u)/s]});
      const x0=Math.min(...q.map(a=>a[0])),x1=Math.max(...q.map(a=>a[0])),y0=Math.min(...q.map(a=>a[1])),y1=Math.max(...q.map(a=>a[1])),[a,p]=angles(),h1=(x0+x1)/2,v=(y0+y1)/2/Math.sin(p);
      cam.x+=Math.cos(a)*h1-Math.sin(a)*v;cam.y-=Math.sin(a)*h1+Math.cos(a)*v;cam.S=S=Math.min((w-40)/(x1-x0),(h-36)/(y1-y0))}}}
function render(){
  S=cam.S;OX=MX-cam.x*S;OY=MY-cam.y*S;
  const flat=view=='2d';document.body.classList.toggle('v3',!flat);
  if(!flat){scene();over();return}
  $('#world').setAttribute('transform',`translate(${OX} ${OY}) scale(${S})`);
  const cv=$('#cv');cv.style.setProperty('--k',K());
  cv.classList.toggle('far',145*S<7);cv.classList.toggle('mid',115*S<7);
  cv.classList.toggle('s100',scale=='1:100'||scale=='1:200');
  backdrop();float();
}
let asked=0;const ask=()=>{if(!asked)asked=requestAnimationFrame(()=>{asked=0;render()})};
// background grid: never tighter than 9 px on screen, so it stays calm at any zoom
function backdrop(){
  const p=$('#grd');let g=set.bgs,i=0;while(g*S<9)g*=[2,2.5,2][i++%3];
  p.setAttribute('width',g);p.setAttribute('height',g);
  const c=set.bgk==3?'var(--d-fine)':'var(--d-dot)',o=[0,.6,1,.75][set.bgk],r=1.05/S;
  p.innerHTML=set.bg=='off'?'':set.bg=='dots'?[[0,0],[g,0],[0,g],[g,g]].map(q=>`<circle cx="${q[0]}" cy="${q[1]}" r="${r}" style="fill:${c};opacity:${o};stroke:none"/>`).join(''):`<path d="M0 0H${g}M0 0V${g}" style="stroke:${c};opacity:${o*.8};stroke-width:${1.2/S};vector-effect:none"/>`;
}
const toMm=(px,py)=>view=='2d'?[(px-OX)/S,(py-OY)/S]:ground(px,py);
function zoomAt(px,py,k){
  const a=toMm(px,py),s=clamp(cam.S*k,.012,1.5);if(s==cam.S)return;cam.S=S=s;cam.fit=false;OX=MX-cam.x*S;OY=MY-cam.y*S;
  const b=toMm(px,py);if(a&&b){cam.x+=a[0]-b[0];cam.y+=a[1]-b[1]}ask()}
function pan(dx,dy){cam.fit=false;
  if(view=='2d'){cam.x-=dx/S;cam.y-=dy/S}
  else{const[a,p]=angles(),v=dy/S/Math.max(.25,Math.sin(p)),h=-dx/S;cam.x+=Math.cos(a)*h-Math.sin(a)*v;cam.y-=Math.sin(a)*h+Math.cos(a)*v}ask()}
function turnTo(v){
  if(v==view){if(v=='iso'){cam.corner=(cam.corner+1)%4;qbar();render()}return}
  if(tool)tool=null,start=cur=null;pal=null;mod=null;view=v;closeMenu();if(cam.fit)fit();draw()}

// ---------- snapping
function snapTo(x,y){
  const tol=10/S,near=(a,b)=>Math.hypot(a-x,b-y)<tol;let q={x,y};
  if(!snap)return q;
  const ends=walls().flatMap(w=>[[w.x1,w.y1,w],[w.x2,w.y2,w]]);
  for(const e of ends)if(near(e[0],e[1])&&!(start&&Math.hypot(e[0]-start.x,e[1]-start.y)<1))return{x:e[0],y:e[1],n:'End',p:1};
  let dir=0;
  if(start){const a=Math.atan2(y-start.y,x-start.x),l=Math.hypot(x-start.x,y-start.y),b=Math.round(a/(Math.PI/4))*Math.PI/4;if(Math.abs(Math.sin(a-b))*l<tol&&l>1){dir=[Math.cos(b),Math.sin(b)];q={x:start.x+dir[0]*l,y:start.y+dir[1]*l,n:''}}}
  for(const w of walls()){const[u,v,f]=loc(w,q.x,q.y);if(Math.abs(v)<Math.max(tol,w.t/2)&&u>0&&u<f.l){
      const c=dir?dir[0]*f.n[0]+dir[1]*f.n[1]:0;if(dir&&Math.abs(c)<.1)continue;
      if(dir){q.x-=dir[0]*v/c;q.y-=dir[1]*v/c}else{q.x-=f.n[0]*v;q.y-=f.n[1]*v}
      if(set.bgsnap&&!dir){const g=set.bgs,k=Math.abs(f.u[0])>.9;k?q.x=Math.round(q.x/g)*g:q.y=Math.round(q.y/g)*g}
      return{...q,n:'On '+w.id}}}
  if(set.bgsnap){const g=set.bgs,r={x:Math.round(q.x/g)*g,y:Math.round(q.y/g)*g};if(dir){if(Math.abs(dir[0])<.01)r.x=start.x;else if(Math.abs(dir[1])<.01)r.y=start.y}return{...r,n:'Background grid'}}
  for(const e of ends){if(Math.abs(e[0]-q.x)<tol&&(!dir||Math.abs(dir[1])<.01))return{x:e[0],y:q.y,n:'In line with '+e[2].id,g:e};if(Math.abs(e[1]-q.y)<tol&&(!dir||Math.abs(dir[0])<.01))return{x:q.x,y:e[1],n:'In line with '+e[2].id,g:e}}
  return q;
}
function place(p){p={x:Math.round(p.x),y:Math.round(p.y),n:p.n,p:p.p}; // whole mm
  if(start&&Math.hypot(p.x-start.x,p.y-start.y)>80){added.push({id:'W-'+String(10+added.length).padStart(3,'0'),x1:start.x,y1:start.y,x2:p.x,y2:p.y,t:130});undone=[];quiet()}
  start={x:p.x,y:p.y};cur={...p};const t=$('#track input');if(t)delete t.dataset.typed;float();track()}

// ---------- picking
function hit(x,y){const t=5/S;
  for(const o of D.ops){const w=wall(o.w),[u,v]=loc(w,x,y),a=o.s-(w.x1==w.x2?w.y1:w.x1);if(u>a&&u<a+o.l&&Math.abs(v)<w.t/2+t)return o.id;
    if(o.k=='door'){const s=(w.x1==w.x2?-1:1)*o.side,h=o.hinge=='lo'?a:a+o.l;if(s*v>0&&Math.hypot(u-h,v)<o.l&&u>a&&u<a+o.l)return o.id}}
  for(const w of walls().reverse()){const[u,v,f]=loc(w,x,y);if(Math.abs(v)<w.t/2+t&&u>(w.lo??0)-t&&u<(w.hi??f.l)+t)return w.id}
  return null}
function choose(i,shift,p){
  if(gear&&i)gear=false;
  if(shift){if(i)sel=sel.includes(i)?sel.filter(s=>s!=i):[...sel,i];pal=null}
  else if(sel.length){if(sel.includes(i)&&view=='2d'){pal=sel.length==1?{id:i,x:p[0],y:p[1]}:null}else if(!sel.includes(i)){sel=[];pal=null;mod=null}}
  else if(i)sel=[i];
  draw()}

// ---------- mouse: wheel zooms, middle pans, twice the middle fits, Shift + middle turns
const stage=$('#stage');let grabbed=null,lastMid=0;
stage.addEventListener('wheel',e=>{e.preventDefault();const u=e.deltaMode==1?33:e.deltaMode==2?400:1;
  if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){pan(-(e.deltaX||e.deltaY)*u,0);return}
  zoomAt(e.clientX,e.clientY,Math.exp(-clamp(e.deltaY*u,-240,240)*(e.ctrlKey?.008:.0016)))},{passive:false});
addEventListener('wheel',e=>{if(e.ctrlKey)e.preventDefault()},{passive:false});
stage.addEventListener('mousedown',e=>{if(e.button==1)e.preventDefault()});
stage.addEventListener('pointerdown',e=>{
  if(e.button==1){const n=performance.now();if(n-lastMid<380){lastMid=0;fit();ask();return}lastMid=n;
    grabbed={x:e.clientX,y:e.clientY,turn:e.shiftKey&&view!='2d',sum:0};stage.setPointerCapture(e.pointerId);stage.classList.add('drag');return}
  if(e.button||menuWas)return;
  if(document.activeElement?.matches?.('#panel input'))document.activeElement.blur();
  if(view!='2d'){choose(pick3(e.clientX,e.clientY),e.shiftKey);return}
  const p=toMm(e.clientX,e.clientY);
  if(tool=='wall'){e.preventDefault();place(snapTo(...p))}
  else if(!tool)choose(hit(...p),e.shiftKey,p)});
stage.addEventListener('pointermove',e=>{
  if(grabbed){const dx=e.clientX-grabbed.x,dy=e.clientY-grabbed.y;grabbed.x=e.clientX;grabbed.y=e.clientY;if(Math.abs(dx)+Math.abs(dy)>2)lastMid=0;
    if(!grabbed.turn)pan(dx,dy);
    else if(view=='iso'){grabbed.sum+=dx;while(Math.abs(grabbed.sum)>90){cam.corner=(cam.corner+(grabbed.sum>0?3:1))%4;grabbed.sum-=Math.sign(grabbed.sum)*90}ask()}
    else{cam.yaw-=dx*.35;cam.pitch=clamp(cam.pitch+dy*.3,6,88);ask()}return}
  if(view=='2d'&&tool=='wall'){cur=snapTo(...toMm(e.clientX,e.clientY));track();over()}});
const drop=()=>{grabbed=null;stage.classList.remove('drag')};
stage.addEventListener('pointerup',drop);stage.addEventListener('pointercancel',drop);
// a click outside an open list closes it; on the drawing that click does nothing else
let menuWas=false;
document.addEventListener('pointerdown',e=>{menuWas=!!menu&&!!e.target.closest('#stage')&&!(tool&&menu.startsWith('fly'));was=document.activeElement;untip();if(!e.target.closest('.menu,.dock,#tl,#compbtn'))closeMenu()},true);

// ---------- number fields: click selects all, sums allowed, arrows step
let was=null;
document.addEventListener('pointerup',e=>{if(e.target.matches?.('input')&&e.target!==was)e.target.select()});
document.addEventListener('focusin',e=>{if(e.target.matches('input')){e.target.dataset.was=e.target.value;e.target.select()}});
document.addEventListener('focusout',e=>{if(e.target.matches('#panel input'))commit(e.target)});
function commit(i){
  const k=i.dataset.k,v=i.value.trim();
  if(!v||v==i.dataset.was){i.value=i.dataset.was??i.value;return}
  if(i.dataset.text){VAL[k]=v;i.dataset.was=v;return}
  let n=parse(v);if(n==null){i.value=i.dataset.was;return}
  if(k=='set:bgs')n=clamp(n,10,100000);if(k=='set:gh')n=clamp(n,-5000,0);
  VAL[k]=n;i.dataset.mm=n;i.value=i.dataset.was=show(n);
  if(k.startsWith('set:')){set[k.slice(4)]=n;try{localStorage.pwb=JSON.stringify(set)}catch{}geo=null;ask()}
  if(k=='P3w'){const b=n>970;if(b!=bad||b){bad=b;setTimeout(()=>{panel();dock();render()})}}
}

// ---------- keys
const KEYS=Object.fromEntries(TOOLS.filter(t=>/^[A-Z]$/.test(t[2])).map(t=>[t[2].toLowerCase(),t[0]]));
const MKEY=Object.fromEntries(MOD.filter(t=>t&&/^Ctrl\+[A-Z]$/.test(t[2])).map(t=>[t[2][5].toLowerCase(),t[0]]));
document.addEventListener('keydown',e=>{const i=e.target,inp=i.matches?.('input'),tr=inp&&i.closest('#track'),k=e.key.length==1?e.key.toLowerCase():e.key,no=()=>e.preventDefault();
  if(e.ctrlKey&&/^Arrow(Up|Down)$/.test(k)){no();const b=k=='ArrowUp'?'top':'bot';put(b,!set[b]);return}
  if(e.ctrlKey&&k==','){no();gear=!gear;draw();return}
  const f=VIEWS.find(v=>v[2]==k);if(f&&!e.altKey){no();turnTo(f[0]);return}
  if(k=='Escape'){no();if(inp&&!tr&&!menu){i.value=i.dataset.was;i.blur()}else back();return}
  if(tr){
    if(k=='Enter'){no();const n=i.dataset.typed&&parse(i.value);if(n&&cur){const w={id:'new',x1:start.x,y1:start.y,x2:cur.x,y2:cur.y,t:130},f=frame(w),l=n+Math.max(0,meet(w,0).face);place({x:start.x+f.u[0]*l,y:start.y+f.u[1]*l})}else{start=null;draw()}return}
    if(!(k in KEYS)&&k!='q')return;no()}
  else if(inp){if(k=='Enter'){commit(i);i.select()}
    if(/^Arrow(Up|Down)$/.test(k)&&!i.dataset.text&&parse(i.value)!=null){no();const m=(k=='ArrowUp'?1:-1)*(e.shiftKey?100:10);i.value=show(parse(i.value)+m)}return}
  if(e.ctrlKey){
    if(k=='z'&&added.length){no();undone.push(added.pop());sel=[];start=null;draw()}
    else if(k=='y'&&undone.length){no();added.push(undone.pop());draw()}
    else if(k=='l'){no();$('#bot [data-m=layers]')?.click()}
    else if(sel.length&&view=='2d'&&MKEY[k]){no();const b=[...$$('#top .slot')].find(b=>b.dataset.key=='Ctrl+'+k.toUpperCase());if(!b||!b.disabled)modify(MKEY[k])}
    return}
  if(k=='Enter'&&sel.length){no();$('#panel input')?.focus()}
  else if(k=='Delete'&&sel.length)modify('trash');
  else if(k=='Home'){fit();render()}
  else if(k=='q'&&view=='2d'){snap=!snap;qbar()}
  else if(/^Arrow/.test(k)&&!i.closest?.('.dock,#panel,.menu')){no();const s=80;pan(k=='ArrowLeft'?s:k=='ArrowRight'?-s:0,k=='ArrowUp'?s:k=='ArrowDown'?-s:0)}
  else if(KEYS[k]&&view=='2d'&&!e.altKey&&!e.shiftKey){for(const t of DRAW)if(t&&t[3]?.some(m=>m[0]==KEYS[k]))LAST[t[0]]=KEYS[k];use(KEYS[k])}});

// ---------- a name beside a control after a short rest; never while its own list is open
let tt;const untip=()=>{clearTimeout(tt);$$('.tip').forEach(t=>t.remove())};
document.addEventListener('pointerover',e=>{untip();const b=e.target.closest?.('[data-tip]');if(!b||b==owner)return;
  tt=setTimeout(()=>{if(b==owner||!b.isConnected)return;const r=b.getBoundingClientRect(),t=document.createElement('div');t.className='tip g2';t.innerHTML=b.dataset.tip+(b.dataset.key?`<kbd>${b.dataset.key}</kbd>`:'');document.body.append(t);
    const w=t.offsetWidth;t.style.left=clamp(r.left+r.width/2-w/2,8,W-w-8)+'px';t.style.top=(r.bottom+34>HH||b.closest('#bot')?r.top-30:r.bottom+7)+'px'},350)});
document.addEventListener('click',e=>{untip();const g=e.target.closest('.grab');if(g)put(g.dataset.bar,!set[g.dataset.bar])});
$('#gear').onclick=()=>{gear=!gear;closeMenu();draw()};

function quiet(){
  $('#tl').innerHTML=`<button class="q g2" data-m="file"><b>Rumah A</b></button><button class="q ic g2" id="un" data-tip="Undo" data-key="Ctrl+Z" aria-label="Undo" ${added.length?'':'disabled'}>${ic('undo','s')}</button><button class="q ic g2" id="re" data-tip="Redo" data-key="Ctrl+Y" aria-label="Redo" ${undone.length?'':'disabled'}>${ic('redo','s')}</button><button class="q g2 st ${two?'note':''}">${two?'Two versions':'Saved'}</button>`;
  $('#tl [data-m]').onclick=e=>{const b=e.currentTarget,r=b.getBoundingClientRect();open('file',`<div class="menu surface g2 pop" style="left:8px;top:${r.bottom+6}px;width:248px;max-height:${HH-TOPB-BOTB}px">${MENUS.file()}</div>`,b)};
  $('#un').onclick=()=>{undone.push(added.pop());sel=[];start=null;draw()};$('#re').onclick=()=>{added.push(undone.pop());draw()};
}
let sized='';
function draw(){
  W=innerWidth;HH=innerHeight;TOPB=px('--dock-edge')*2+px('--dock-top-h');BOTB=px('--dock-edge')*2+px('--dock-bottom-h');PW=px('--panel-w');
  const s=set.size;if(s!=sized){sized=s;FACE=0}
  closeMenu();untip();quiet();dock();qbar();panel();seat();
  middle();if(cam.fit)fit();
  $('#gear').classList.toggle('on',gear);$('#gear').setAttribute('aria-pressed',gear);
  document.body.classList.toggle('drawing',!!tool&&view=='2d');
  geo=null;ink=null;float();render();
}
addEventListener('resize',draw);

__GL__

// ---------- for testing only
const q=new URLSearchParams(location.search),st=q.get('state');
if(q.get('theme'))set.theme=q.get('theme');if(q.get('top'))set.top=q.get('top')!='0';if(q.get('bottom'))set.bot=q.get('bottom')!='0';if(q.get('side'))set.side=q.get('side');if(q.get('size'))set.size=q.get('size');
if(q.get('unit')){set.unit=q.get('unit');set.dec={mm:0,cm:1,m:3}[set.unit]}
scale=q.get('scale')||scale;view=q.get('view')||view;gear=q.has('settings');
if(st=='draw'){tool='wall';start={x:0,y:4250};cur={x:2000,y:4250,n:'In line with W-009',g:[2000,2865]}}
if(st=='one'){sel=['W-005'];if(!q.has('nopal'))pal={id:'W-005',x:5565,y:5330}}
if(st=='many')sel=['W-003','W-005','W-006','P1'];
if(st=='bad'){sel=['P3'];VAL.P3w=1100;bad=true}
if(st=='two')two=true;
look();draw();
