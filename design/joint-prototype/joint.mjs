// throwaway prototype: "who owns this point" joint solver for strips with layers
export const TOL={end:1, vert:0.05, sample:0.02, straight:1*Math.PI/180, overlap:1*Math.PI/180, sharp:15*Math.PI/180, reach:1.5};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b)=>[a[0]+b[0],a[1]+b[1]],mul=(a,k)=>[a[0]*k,a[1]*k];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],len=a=>Math.sqrt(a[0]*a[0]+a[1]*a[1]),dist=(a,b)=>{const x=a[0]-b[0],y=a[1]-b[1];return Math.sqrt(x*x+y*y)};
const unit=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l]};
const TAU=Math.PI*2, wrapPi=x=>{x%=TAU;if(x>Math.PI)x-=TAU;if(x<=-Math.PI)x+=TAU;return x};
// ---------- path
export function mkPath(a,b,turn=0){
  if(Math.abs(turn)<1e-4){const d=unit(sub(b,a));return{k:'l',a,b,d,n:[-d[1],d[0]],L:dist(a,b)}}
  const f=turn*Math.PI/180,sg=Math.sign(f),c=dist(a,b),R=c/2/Math.sin(Math.abs(f)/2);
  const m=mul(add(a,b),.5),d=unit(sub(b,a)),n=[-d[1],d[0]];
  const C=add(m,mul(n,sg*R*Math.cos(f/2))); // f<360
  const a0=Math.atan2(a[1]-C[1],a[0]-C[0]);
  const P={k:'a',a,b,C,R,sg,a0,f,L:R*Math.abs(f)};const g1=a0+f,d0=[-Math.sin(a0)*sg,Math.cos(a0)*sg],d1=[-Math.sin(g1)*sg,Math.cos(g1)*sg];
  P.E0={k:'l',a,b:a,d:d0,n:[-d0[1],d0[0]],L:0};P.E1={k:'l',a:b,b,d:d1,n:[-d1[1],d1[0]],L:0};return P;
}
export function at(P,s,t){
  if(P.k==='a'&&s<0)return at(P.E0,s,t);if(P.k==='a'&&s>P.L)return at(P.E1,s-P.L,t);
  if(P.k==='l')return[P.a[0]+P.d[0]*s+P.n[0]*t,P.a[1]+P.d[1]*s+P.n[1]*t];
  const g=P.a0+P.sg*s/P.R,r=P.R-P.sg*t;return[P.C[0]+r*Math.cos(g),P.C[1]+r*Math.sin(g)];
}
export function dirAt(P,s){if(P.k==='l')return P.d;const g=P.a0+P.sg*s/P.R;return[-Math.sin(g)*P.sg,Math.cos(g)*P.sg]}
export function st(P,p){
  if(P.k==='l'){const v=sub(p,P.a);return[dot(v,P.d),dot(v,P.n)]}
  const v=sub(p,P.C),r=len(v),mid=P.a0+P.f/2;
  const g=wrapPi(Math.atan2(v[1],v[0])-mid)+P.f/2;const s=P.sg*g*P.R;if(s<0){return st(P.E0,p)}if(s>P.L){const q=st(P.E1,p);return[q[0]+P.L,q[1]]}return[s,P.sg*(P.R-r)];
}
// infinite curve of an offset line
const inf=(P,t)=>P.k==='l'?{k:'l',p:at(P,0,t),d:P.d}:{k:'c',c:P.C,r:P.R-P.sg*t};
function meetInf(A,B){
  if(A.k==='l'&&B.k==='l'){const c=cross(A.d,B.d);if(Math.abs(c)<1e-9)return[];return[add(A.p,mul(A.d,cross(sub(B.p,A.p),B.d)/c))]}
  if(A.k==='c'&&B.k==='l')return meetInf(B,A);
  if(A.k==='l'){if(B.r<=0)return[];const v=sub(A.p,B.c),b=dot(v,A.d),q=b*b-(dot(v,v)-B.r*B.r);if(q<0)return[];const r=Math.sqrt(q);return[add(A.p,mul(A.d,-b-r)),add(A.p,mul(A.d,-b+r))]}
  const D=sub(B.c,A.c),d=len(D);if(d<1e-9||d>A.r+B.r||d<Math.abs(A.r-B.r))return[];
  const x=(d*d+A.r*A.r-B.r*B.r)/2/d,h=Math.sqrt(Math.max(0,A.r*A.r-x*x)),u=mul(D,1/d),m=add(A.c,mul(u,x));return[add(m,[-u[1]*h,u[0]*h]),add(m,[u[1]*h,-u[0]*h])];
}
const meetE=(P,t,Q,u)=>{const o=[];const pc=(X,v)=>X.k==='l'?[[inf(X,v),()=>true]]:[[inf(X.E0,v),p=>st(X.E0,p)[0]<=.01],[inf(X,v),p=>{const m=X.a0+X.f/2,q=sub(p,X.C),s=X.sg*(wrapPi(Math.atan2(q[1],q[0])-m)+X.f/2)*X.R;return s>=-.01&&s<=X.L+.01}],[inf(X.E1,v),p=>st(X.E1,p)[0]>=-.01]];
  for(const[A,fa]of pc(P,t))for(const[B,fb]of pc(Q,u))for(const p of meetInf(A,B))if(fa(p)&&fb(p))o.push(p);return o};
const nearest=(ps,n)=>ps.length?ps.reduce((a,b)=>dist(a,n)<=dist(b,n)?a:b):null;
// ---------- wall: {id,a,b,turn,layers:[{t0,t1,mat,pr,core}] ascending t, ends:[{finish,free,through}]}
export function prep(w){
  const W={...w,P:mkPath(w.a,w.b,w.turn||0)};
  const L=W.layers;W.t0=L[0].t0;W.t1=L[L.length-1].t1;W.T=W.t1-W.t0;
  const c=L.map((l,i)=>l.core?i:-1).filter(i=>i>=0);W.c0=c.length?c[0]:0;W.c1=c.length?c[c.length-1]:L.length-1;
  W.h=[-L[W.c0].t0,L[W.c1].t1];   // core line on right(-) and left(+), as sigma*t
  W.H=[-W.t0,W.t1];
  W.ends=w.ends||[{},{}];W.nodes=[];
  let ps=[];for(const t of[W.t0,W.t1])for(let i=0;i<=8;i++)ps.push(at(W.P,W.P.L*i/8,t));
  const m=W.T+(W.P.k==='a'?W.P.L*W.P.L/64/8/W.P.R:0);W.box=[Math.min(...ps.map(p=>p[0]))-m,Math.min(...ps.map(p=>p[1]))-m,Math.max(...ps.map(p=>p[0]))+m,Math.max(...ps.map(p=>p[1]))+m];
  return W;
}
const I=s=>s>0?1:0;
const hit=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
const inBand=(W,p,tol)=>{const[s,t]=st(W.P,p);return t>=W.t0-tol&&t<=W.t1+tol&&s>=-tol&&s<=W.P.L+tol?[s,t]:null};
// ---------- nodes
export function findNodes(ws,issues=[]){
  const E=[];ws.forEach(w=>{for(const e of[0,1])E.push({w,e,p:e?w.b:w.a,g:null,free:!!w.ends[e].free})});
  const par=E.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i]));const uni=(i,j)=>{par[find(i)]=find(j)};
  const idx=new Map();E.forEach((x,i)=>idx.set(x.w.id+x.e,i));
  const lands=[];
  const outDir=x=>mul(dirAt(x.w.P,x.e?x.w.P.L:0),x.e?-1:1);
  for(let i=0;i<E.length;i++){if(E[i].free)continue;for(const w of ws){
    if(w===E[i].w||!hit(w.box,E[i].w.box))continue;
    const q=inBand(w,E[i].p,TOL.end);
    let near=-1;for(const e of[0,1]){const j=idx.get(w.id+e);if(!E[j].free&&dist(E[j].p,E[i].p)<=TOL.end)near=j}
    if(near<0&&!q)continue;
    if(near>=0){ // same point: refuse only when lying on top of each other
      if(Math.abs(wrapPi(ang(outDir(E[i]))-ang(outDir(E[near]))))<TOL.overlap){issues.push(['overlap',E[i].w.id,w.id]);continue}
      uni(i,near);continue}
    const D=dirAt(w.P,q[0]);if(Math.abs(cross(D,outDir(E[i])))<Math.sin(TOL.overlap)){let e2=-1;for(const e of[0,1]){const j=idx.get(w.id+e);const so=e?w.P.L-q[0]:q[0];if(!E[j].free&&so<=TOL.end&&dot(outDir(E[j]),outDir(E[i]))<0)e2=j}if(e2>=0){uni(i,e2);continue}issues.push(['overlap',E[i].w.id,w.id]);continue}
    // corner catch: w's own end covered by the width of the landing wall
    let caught=-1;for(const e of[0,1]){const j=idx.get(w.id+e);if(E[j].free)continue;
      const so=e?w.P.L-q[0]:q[0];if(so>4*(E[i].w.T+w.T))continue;
      // far face of the landing wall on w's end side: do both corners of w's end lie inside its band?
      const c=[w.t0,w.t1].map(t=>st(E[i].w.P,at(w.P,e?w.P.L:0,t))[1]);
      if(Math.min(...c)>=E[i].w.t0-TOL.end&&Math.max(...c)<=E[i].w.t1+TOL.end)caught=j}
    if(caught>=0)uni(i,caught);else lands.push([i,w,q[0]]);
  }}
  const N=new Map();const node=(key,p)=>{if(!N.has(key))N.set(key,{p,arms:[]});return N.get(key)};
  E.forEach((x,i)=>{const n=node('e'+find(i),x.p);n.arms.push({w:x.w,sg:x.e?-1:1,sN:x.e?x.w.P.L:0,e:x.e,thru:false,free:x.free})});
  for(const[i,w,s]of lands){const n=N.get('e'+find(i));if(!n.arms.some(a=>a.w===w&&a.thru)&&!n.arms.some(a=>a.w===w)){n.arms.push({w,sg:1,sN:s,thru:true},{w,sg:-1,sN:s,thru:true})}}
  // crossings
  for(let i=0;i<ws.length;i++)for(let j=i+1;j<ws.length;j++){const A=ws[i],B=ws[j];if(!hit(A.box,B.box))continue;
    const ta=(A.t0+A.t1)/2,tb=(B.t0+B.t1)/2;
    for(const p of meetE(A.P,ta,B.P,tb)){const[sa]=st(A.P,p),[sb]=st(B.P,p);if(sa<0||sb<0||sa>A.P.L||sb>B.P.L)continue;
      if([...N.values()].some(n=>n.arms.some(a=>a.w===A)&&n.arms.some(a=>a.w===B)&&dist(n.p,p)<2*(A.T+B.T)))continue;
      if(Math.abs(cross(dirAt(A.P,sa),dirAt(B.P,sb)))<Math.sin(TOL.overlap)){issues.push(['overlap',A.id,B.id]);continue}
      N.set('x'+A.id+B.id+Math.round(sa),{p,arms:[{w:A,sg:1,sN:sa,thru:true},{w:A,sg:-1,sN:sa,thru:true},{w:B,sg:1,sN:sb,thru:true},{w:B,sg:-1,sN:sb,thru:true}]})}}
  const out=[...N.values()];out.forEach(n=>{buildNode(n);for(const a of n.arms)if(!a.w.nodes.includes(n))a.w.nodes.push(n)});
  return out;
}
const ang=d=>Math.atan2(d[1],d[0]);
const so=(a,s)=>a.sg*(s-a.sN);
function buildNode(n){
  n.ending=n.arms.filter(a=>!a.thru);
  if(n.arms.length===1){n.free=true;return}
  for(const a of n.arms){a.d=mul(dirAt(a.w.P,a.sN),a.sg);a.g=ang(a.d);a.body=0;a.butts=[]}
  n.arms.sort((a,b)=>a.g-b.g||(a.w.id<b.w.id?-1:1));
  n.wedges=[];const m=n.arms.length;
  for(let i=0;i<m;i++){const a=n.arms[i],b=n.arms[(i+1)%m];let th=b.g-a.g;if(i===m-1)th+=TAU;if(th<=0)th+=TAU;
    const w={a,b,th,ga:a.sg,gb:-b.sg};w.ha=a.w.h[I(w.ga)];w.Ha=a.w.H[I(w.ga)];w.hb=b.w.h[I(w.gb)];w.Hb=b.w.H[I(w.gb)];
    w.Q=nearest(meetE(a.w.P,w.ga*w.ha,b.w.P,w.gb*w.hb),n.p);
    w.F=nearest(meetE(a.w.P,w.ga*w.Ha,b.w.P,w.gb*w.Hb),n.p);
    const maxT=Math.max(a.w.T,b.w.T),far=p=>!p||dist(p,n.p)>TOL.reach*maxT;
    if(a.w===b.w&&a.thru)w.kind='same';
    else if(Math.abs(th-Math.PI)<TOL.straight||(th>Math.PI/2&&th<1.5*Math.PI&&(far(w.Q)||far(w.F))))w.kind='step';
    else if(!w.Q||!w.F)w.kind='step';
    else w.kind=th<Math.PI?'in':'out';
    if(w.kind==='out'&&th>TAU-TOL.sharp){ // cap
      const u=unit(mul(add(a.d,b.d),-1));const half=(TAU-th)/2,wid=(a.w.T+b.w.T)/2;w.cap={u,c:dot(w.F,u)-wid/2/Math.tan(half)}}
    n.wedges.push(w);a.wl=w;b.wr=w}
  if(m===2&&n.ending.length===2){const[k,l]=n.wedges;if(k.kind==='step'||l.kind==='step'){const meet=[k,l].find(x=>x.kind!=='step');n.buttP=meet?meet.Q:n.p}}
  for(const w of n.wedges){if(w.kind==='step'){
      w.p=n.buttP||n.p;w.u=unit(sub(w.a.d,w.b.d));w.a.butts.push([w.p,w.u]);w.b.butts.push([w.p,mul(w.u,-1)]);
      const off=(x,gx,hx,y,gy,hy)=>{const k=at(y.w.P,y.sN,gy*hy);return hx-gx*st(x.w.P,k)[1]};
      const pa=off(w.a,w.ga,w.ha,w.b,w.gb,w.hb);w.ret=pa>0.5?'a':pa<-0.5?'b':null;
      w.flush=Math.abs(pa)<=0.5}
    else if(w.kind!=='same')for(const[x,k]of[[w.a],[w.b]])for(const p of[w.Q,w.F])x.body=Math.max(x.body,so(x,st(x.w.P,p)[0]));}
  // virtual through: two ends in one line with the same core
  for(const w of n.wedges)if(w.kind==='step'&&w.flush){const a=w.a,b=w.b,o=n.wedges.find(x=>x.a===b&&x.b===a);
    const l=a.w.layers[a.w.c0],r=b.w.layers[b.w.c0];
    const sameBack=Math.abs(a.w.h[I(-w.ga)]-(-w.ga)*st(a.w.P,at(b.w.P,b.sN,-w.gb*b.w.h[I(-w.gb)]))[1])<0.5;
    if(a.w.c0===a.w.c1&&b.w.c0===b.w.c1&&l.mat===r.mat&&sameBack){a.virt=b.virt=true}}
}
const finTot=(W,g)=>W.H[I(g)]-W.h[I(g)];
// layer index by depth from the face on side g
function byDepth(W,g,d){const L=W.layers;if(g>0){for(let i=L.length-1;i>W.c1;i--)if(L[i].t0<=W.t1-d)return i}else for(let i=0;i<W.c0;i++)if(L[i].t1>=W.t0+d)return i;return-1}
// wedge tests -> [outsideCore, outsideFace, wrapArm, wrapDepth]
function wedgeAt(w,p){
  const A=st(w.a.w.P,p),B=st(w.b.w.P,p),ca=w.ga*A[1]>w.ha,cb=w.gb*B[1]>w.hb,fa=w.ga*A[1]>w.Ha,fb=w.gb*B[1]>w.Hb;
  if(w.kind==='same')return[ca,fa];
  if(w.kind==='in')return[ca&&cb,fa&&fb];
  if(w.kind==='out'){let c=ca||cb,f=fa||fb;if(w.cap){const x=w.cap.c-dot(p,w.cap.u);if(x<0)f=true;
      const n0=dot(sub(p,w.Q),[-w.cap.u[1],w.cap.u[0]]),na=dot(w.a.d,[-w.cap.u[1],w.cap.u[0]]);const arm=n0*na>=0?w.a:w.b,g=arm===w.a?w.ga:w.gb,d=finTot(arm.w,g);
      if(x<d)return[true,f,arm,x,g];}
    return[c,f]}
  const onA=dot(sub(p,w.p),w.u)>=0;
  if(onA){const x=dot(sub(p,w.p),w.u);if(w.ret==='a'){const d=finTot(w.a.w,w.ga);if(x<d&&cb)return[true,fa,w.a,x,w.ga]}return[ca,fa]}
  const x=-dot(sub(p,w.p),w.u);if(w.ret==='b'){const d=finTot(w.b.w,w.gb);if(x<d&&ca)return[true,fb,w.b,x,w.gb]}return[cb,fb];
}
function claim(W,p){
  const[s,t]=st(W.P,p);if(t<=W.t0||t>=W.t1)return null;
  let i=W.layers.findIndex(l=>t<l.t1);if(i<0)return null;
  for(const[n,a]of W.ea??=W.nodes.flatMap(n=>n.arms.filter(a=>a.w===W&&!a.thru).map(a=>[n,a]))){
    const o=so(a,s);if(o>W.P.L*.5+600&&o>a.body+600)continue;
    if(n.free){ if(o<0)return null;
      const f=W.ends[a.e].finish||'wrap',core=i>=W.c0&&i<=W.c1,g=i<W.c0?-1:1;
      if(f==='bare'&&!core&&o<finTot(W,g))return null;
      if(f==='wrap'){const wg=finTot(W,W.out||1)>0?(W.out||1):-(W.out||1),d=finTot(W,wg);
        if(o<d&&(core||g===wg)){const k=byDepth(W,wg,o);i=core?k:(wg>0?Math.max(i,k):Math.min(i,k))}}
      continue}
    let core=i>=W.c0&&i<=W.c1;
    if(o<a.body)for(const c of n.arms)if(c!==a&&!c.thru&&!(c.virt||a.virt)){const q=st(c.w.P,p);if(so(c,q[0])>=c.body&&q[1]>c.w.t0&&q[1]<c.w.t1)return null}
    if(o>a.body+1e-6&&!a.wl.cap&&!a.wr.cap&&!(a.wl.ret||a.wr.ret))continue; // plain body
    if(core){ for(const[b,u]of a.butts)if(dot(sub(p,b),u)<0)return null;
      for(const w of n.wedges){const r=wedgeAt(w,p);if(r[0]){if(r[2]&&!r[1]&&r[2]===a){i=byDepth(W,r[4],r[3]);if(i<0)return null;core=false;break}return null}}
    }else{const g=i<W.c0?-1:1,w=g===a.sg?a.wl:a.wr;const r=wedgeAt(w,p);
      if(w.kind==='step'){const u=w.a===a?w.u:mul(w.u,-1);if(dot(sub(p,w.p),u)<0)return null}
      if(!r[0]||r[1])return null;
      if(r[2]){if(r[2]!==a)return null;const k=byDepth(W,r[4],r[3]);if(k<0)return null;i=r[4]>0?Math.max(i,k):Math.min(i,k)}
    }
  }
  const core=i>=W.c0&&i<=W.c1;return{W,i,core,g:core?0:i<W.c0?-1:1,s,t,l:W.layers[i]};
}
const seq=(W,g)=>W['q'+g]??=seq0(W,g);const coreSeq=(W,g)=>W['k'+g]??=coreSeq0(W,g);
const seq0=(W,g)=>{const L=W.layers;return g>0?L.slice(W.c1+1).map(l=>l.mat).join():L.slice(0,W.c0).reverse().map(l=>l.mat).join()};
const coreSeq0=(W,g)=>{const m=W.layers.slice(W.c0,W.c1+1).map(l=>l.mat);return(g>0?m.reverse():m).join()}; // from side g inward
// split line between two layers at a corner; outer edges on given sides
export function mitre(n,x,gx,lx,y,gy,ly){const k=x.id+gx+lx.t0+y.id+gy+ly.t0,c=n.mc??=new Map();let v=c.get(k);if(v===undefined){v=mitre0(n,x,gx,lx,y,gy,ly);c.set(k,v)}return v}
function mitre0(n,x,gx,lx,y,gy,ly){ // returns [Xin,Xout]
  const oe=(l,g)=>g>0?l.t1:l.t0,ie=(l,g)=>g>0?l.t0:l.t1;
  const A=nearest(meetE(x.P,ie(lx,gx),y.P,ie(ly,gy)),n.p),B=nearest(meetE(x.P,oe(lx,gx),y.P,oe(ly,gy)),n.p);return A&&B?[A,B]:null}
function tangentToward(n,W,other,g){ // direction of W's arm lying on side g of other
  const e=n.arms.filter(a=>a.w===W);if(e.length===1)return e[0].d;
  const o=n.arms.find(a=>a.w===other),nn=mul([-o.d[1],o.d[0]],g*o.sg);return dot(e[0].d,nn)>=0?e[0].d:e[1].d}
function onSide(M,p,d){const v=sub(M[1],M[0]);return cross(v,sub(p,M[0]))*cross(v,d)>0}
const rankTie=(x,y)=>{if(Math.abs(x.W.T-y.W.T)>0.05)return x.W.T>y.W.T;return null};
function thruRank(n,W){if(!n)return 0;const a=n.arms.find(a=>a.w===W);return a.thru?2:a.virt?1:0}
function beats(x,y,p){
  if(x.core!==y.core)return x.core;
  let n=null;for(const k of x.W.nodes)if(k.arms.some(a=>a.w===y.W)&&(!n||dist(k.p,p)<dist(n.p,p)))n=k;
  const ax=n&&n.arms.find(a=>a.w===x.W),ay=n&&n.arms.find(a=>a.w===y.W);
  const both=n&&!ax.thru&&!ay.thru;
  const order=x.W.id<y.W.id;
  if(x.core){
    if(n){const f=n.arms.find(a=>!a.thru&&a.w.ends[a.e].through);if(f){const win=f.w.ends[f.e].through;if(win===x.W.id)return true;if(win===y.W.id)return false}}
    const two=both&&n.arms.length===2&&!n.buttP;
    if(two){const w=n.wedges.find(w=>w.th>=Math.PI),gx=w.a===ax?w.ga:w.gb,gy=w.b===ay?w.gb:w.ga;
      if(coreSeq(x.W,gx)===coreSeq(y.W,gy)){
        const ix=gx>0?x.W.c1-x.i:x.i-x.W.c0,iy=gy>0?y.W.c1-y.i:y.i-y.W.c0;
        if(ix!==iy)return ix<iy;const M=mitre(n,x.W,-gx,x.l,y.W,-gy,y.l);if(M)return onSide(M,p,ax.d)}
      else if(x.l.mat===y.l.mat){const M=mitre(n,x.W,-gx,x.l,y.W,-gy,y.l);if(M)return onSide(M,p,ax.d)}}
    if(both&&n.arms.length>2&&!ax.virt&&!ay.virt&&x.l.mat===y.l.mat){const v=sub(p,n.p);return dot(v,ax.d)>dot(v,ay.d)}
    if(both&&!ax.virt&&!ay.virt){const bx=so(ax,x.s)>=ax.body,by=so(ay,y.s)>=ay.body;if(bx!==by)return bx}
    if(x.l.pr!==y.l.pr)return x.l.pr>y.l.pr;
    const tr=thruRank(n,x.W)-thruRank(n,y.W),th=rankTie(x,y);
    if(x.l.mat===y.l.mat){if(tr)return tr>0;return th??order}
    if(th!==null)return th;if(tr)return tr>0;return order}
  if(n){const same=seq(x.W,x.g)===seq(y.W,y.g);
    if(same||x.l.mat===y.l.mat){
      const ix=x.g>0?x.i-x.W.c1:x.W.c0-x.i,iy=y.g>0?y.i-y.W.c1:y.W.c0-y.i;
      const dx=tangentToward(n,x.W,y.W,y.g);
      if(same&&ix!==iy){const reflex=n.wedges.some(w=>w.th>Math.PI&&((w.a.w===x.W&&w.ga===x.g&&w.b.w===y.W&&w.gb===y.g)||(w.b.w===x.W&&w.gb===x.g&&w.a.w===y.W&&w.ga===y.g)));return reflex?ix>iy:ix<iy}
      const M=mitre(n,x.W,x.g,x.l,y.W,y.g,y.l);if(M)return onSide(M,p,dx)}
    if(both){const bx=so(ax,x.s)>=ax.body,by=so(ay,y.s)>=ay.body;if(bx!==by)return bx}}
  if(x.l.pr!==y.l.pr)return x.l.pr>y.l.pr;const th=rankTie(x,y);if(th!==null)return th;const tr=thruRank(n,x.W)-thruRank(n,y.W);if(tr)return tr>0;return order}
const X=600;
export function owner(near,p){let b=null;for(const W of near){const q=W.box;if(p[0]<q[0]-X||p[0]>q[2]+X||p[1]<q[1]-X||p[1]>q[3]+X)continue;if(W.P.k==='l'){const t=(p[0]-W.P.a[0])*W.P.n[0]+(p[1]-W.P.a[1])*W.P.n[1];if(t<=W.t0||t>=W.t1)continue}const c=claim(W,p);if(c&&(!b||beats(c,b,p)))b=c}return b}
// ---------- arrangement on one wall
const seg=(a,b)=>({k:'l',a,b});
function edgeCurve(P,t,s0,s1){if(P.k==='l')return[seg(at(P,s0,t),at(P,s1,t))];const o=[];if(s0<0)o.push(seg(at(P.E0,s0,t),at(P.E0,0,t)));if(s1>P.L)o.push(seg(at(P.E1,0,t),at(P.E1,s1-P.L,t)));const c=arcEdge(P,t,Math.max(0,s0),Math.min(P.L,s1));if(c)o.push(c);return o}
function arcEdge(P,t,s0,s1){const r=P.R-P.sg*t;if(r<=0.5)return null;const g0=P.a0+P.sg*s0/P.R,g1=P.a0+P.sg*s1/P.R;return{k:'a',c:P.C,r,g0:Math.min(g0,g1),g1:Math.max(g0,g1),a:at(P,g0<=g1?s0:s1,t),b:at(P,g0<=g1?s1:s0,t)}}
const cInf=c=>c.k==='l'?{k:'l',p:c.a,d:unit(sub(c.b,c.a))}:{k:'c',c:c.c,r:c.r};
const par=(c,p)=>c.k==='l'?dot(sub(p,c.a),sub(c.b,c.a))/dot(sub(c.b,c.a),sub(c.b,c.a))*dist(c.a,c.b):(()=>{const m=(c.g0+c.g1)/2;return(wrapPi(Math.atan2(p[1]-c.c[1],p[0]-c.c[0])-m)+m-c.g0)*c.r})();
const cl=c=>c.k==='l'?dist(c.a,c.b):(c.g1-c.g0)*c.r;
const pat=(c,u)=>{if(c.k==='l'){const l=dist(c.a,c.b);return add(c.a,mul(sub(c.b,c.a),u/l))}const g=c.g0+u/c.r;return[c.c[0]+c.r*Math.cos(g),c.c[1]+c.r*Math.sin(g)]};
const nrm=(c,u)=>{if(c.k==='l'){const d=unit(sub(c.b,c.a));return[-d[1],d[0]]}const g=c.g0+u/c.r;return[-Math.cos(g),-Math.sin(g)]};
const cbox=c=>{if(c.k==='l')return[Math.min(c.a[0],c.b[0])-.1,Math.min(c.a[1],c.b[1])-.1,Math.max(c.a[0],c.b[0])+.1,Math.max(c.a[1],c.b[1])+.1];return[c.c[0]-c.r-.1,c.c[1]-c.r-.1,c.c[0]+c.r+.1,c.c[1]+c.r+.1]};
const sharesFree=(a,b)=>a.ends.some(e=>e.free)||b.ends.some(e=>e.free);
export function nearOf(W){const S=new Set([W]);for(const n of W.nodes)for(const a of n.arms)S.add(a.w);for(const V of[...S])for(const n of V.nodes)for(const a of n.arms)if(!S.has(a.w)&&hit(a.w.box,W.box)&&!sharesFree(W,a.w))S.add(a.w);return[...S]}
export function solveWall(W){
  const near=nearOf(W),cur=[];
  const reach=(V)=>{let e0=10,e1=10;for(const n of V.nodes)if(!n.free)for(const a of n.arms)if(a.w===V&&!a.thru){let r=20;for(const x of n.wedges)for(const p of[x.Q,x.F])if(p&&x.kind!=='step')r=Math.max(r,-so(a,st(V.P,p)[0])+20);for(const b of n.arms)r=Math.max(r,b.thru?2*b.w.T/Math.max(.02,Math.abs(cross(a.d,b.d)))+20:b.w.T*2);if(a.e)e1=Math.max(e1,r);else e0=Math.max(e0,r)}return[e0,e1]};
  const[e0,e1]=reach(W);
  const push=c=>Array.isArray(c)?cur.push(...c):c&&cur.push(c);
  const ls=V=>[V.t0,...V.layers.map(l=>l.t1)];
  for(const t of ls(W))push(edgeCurve(W.P,t,-e0,W.P.L+e1));
  const ob=cur.map(cbox).reduce((r,b)=>[Math.min(r[0],b[0]),Math.min(r[1],b[1]),Math.max(r[2],b[2]),Math.max(r[3],b[3])],[Infinity,Infinity,-Infinity,-Infinity]);
  const own=cur.length;
  for(const V of near)if(V!==W){const[f0,f1]=reach(V);for(const t of ls(V))push(edgeCurve(V.P,t,-f0,V.P.L+f1))}
  const depths=(w,g)=>{const q=[0];let d=0;const L=g>0?w.layers.slice(w.c1+1).reverse():w.layers.slice(0,w.c0);for(const l of L){d+=l.t1-l.t0;q.push(d)}return q};
  const done=new Set();
  for(const V of near)for(const n of V.nodes){if(done.has(n))continue;done.add(n);
    if(n.free){const a=n.arms[0];
      for(const x of[-1,1])for(const d of depths(V,x)){const s=a.sN+a.sg*d;push(seg(at(V.P,s,V.t0-1),at(V.P,s,V.t1+1)))}
      continue}
    for(const w of n.wedges){const big=4*(w.a.w.T+w.b.w.T);
      if(w.kind==='step'){const v=[-w.u[1],w.u[0]];for(const[arm,g,sg]of[[w.a,w.ga,1],[w.b,w.gb,-1]]){
          for(const x of depths(arm.w,g)){const c=add(w.p,mul(w.u,sg*x));push(seg(add(c,mul(v,-big)),add(c,mul(v,big))))}
}}
      if(w.cap){const v=[-w.cap.u[1],w.cap.u[0]];const c=add(w.Q,mul(w.cap.u,w.cap.c-dot(w.Q,w.cap.u)));for(const[arm,g]of[[w.a,w.ga],[w.b,w.gb]]){
          for(const d of depths(arm.w,g)){const k=add(c,mul(w.cap.u,-d));push(seg(add(k,mul(v,-big)),add(k,mul(v,big))))}}
        push(seg(add(w.Q,mul(w.cap.u,-big*3)),add(w.Q,mul(w.cap.u,big*3))))}
    }
    if(n.arms.length>2)for(let i=0;i<n.ending.length;i++)for(let j=i+1;j<n.ending.length;j++){const u=unit(sub(n.ending[i].d,n.ending[j].d)),v=[-u[1],u[0]],g=6*(n.ending[i].w.T+n.ending[j].w.T);push(seg(add(n.p,mul(v,-g)),add(n.p,mul(v,g))))}
    for(const a of n.arms)if(!a.thru)push(seg(at(a.w.P,a.sN+a.sg*a.body,a.w.t0-1),at(a.w.P,a.sN+a.sg*a.body,a.w.t1+1)));
    const us=[...new Set(n.arms.map(a=>a.w))];
    for(let i=0;i<us.length;i++)for(let j=i+1;j<us.length;j++){const X=us[i],Y=us[j];
      X.layers.forEach((lx,ix)=>Y.layers.forEach((ly,iy)=>{if(lx.mat!==ly.mat)return;const cx=ix>=X.c0&&ix<=X.c1,cy=iy>=Y.c0&&iy<=Y.c1;if(cx!==cy)return;
        const gs=cx?[[1,1],[1,-1]]:[[ix<X.c0?-1:1,iy<Y.c0?-1:1]];for(const[g,h]of gs){const M=mitre(n,X,g,lx,Y,h,ly);if(M&&dist(M[0],M[1])>TOL.vert)push(seg(M[0],M[1]))}}))}
  }
  const clip=c=>{if(c.k!=='l')return c;let u0=0,u1=1;const d=sub(c.b,c.a);for(const k of[0,1]){const lo=ob[k]-5,hi=ob[k+2]+5;if(Math.abs(d[k])<1e-9){if(c.a[k]<lo||c.a[k]>hi)return null}else{let x=(lo-c.a[k])/d[k],y=(hi-c.a[k])/d[k];if(x>y)[x,y]=[y,x];u0=Math.max(u0,x);u1=Math.min(u1,y)}}return u0<u1?seg(add(c.a,mul(d,u0)),add(c.a,mul(d,u1))):null};
  const use=cur.map((c,i)=>i<own?c:hit(cbox(c),ob)?clip(c):null).filter(Boolean),bx=use.map(cbox),cuts=use.map(c=>[0,cl(c)]);
  for(let i=0;i<use.length;i++)for(let j=i+1;j<use.length;j++){if(!hit(bx[i],bx[j]))continue;const A=use[i],B=use[j],la=cl(A),lb=cl(B);
    const ps=meetInf(cInf(A),cInf(B)).filter(p=>{const u=par(A,p),v=par(B,p);return u>-.05&&v>-.05&&u<la+.05&&v<lb+.05});
    for(const p of ps){cuts[i].push(par(A,p));cuts[j].push(par(B,p))}
    for(const[C,D,k]of[[A,B,i],[B,A,j]])for(const p of[D.a,D.b]){const u=par(C,p);if(u>0&&u<cl(C)&&dist(pat(C,u),p)<TOL.vert)cuts[k].push(u)}}
  const V=[];const grid=new Map();const K=(x,y)=>x*67108864+y;
  const vid=p=>{const fx=p[0]/.2,fy=p[1]/.2,gx=Math.floor(fx),gy=Math.floor(fy),dx=fx-gx,dy=fy-gy;const x0=dx<.25?gx-1:gx,x1=dx>.75?gx+1:gx,y0=dy<.25?gy-1:gy,y1=dy>.75?gy+1:gy;
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const c=grid.get(K(x,y));if(c)for(const k of c)if(dist(V[k],p)<=TOL.vert)return k}
    V.push(p);const k=K(gx,gy),c=grid.get(k);if(c)c.push(V.length-1);else grid.set(k,[V.length-1]);return V.length-1};
  const groups=new Map(),edges=[];
  use.forEach((c,i)=>{const L=cl(c),q=cuts[i].map(u=>Math.max(0,Math.min(L,u))).sort((a,b)=>a-b);
    let prev=q[0];for(let k=1;k<q.length;k++){if(q[k]-prev<TOL.vert&&k<q.length-1)continue;const u0=prev,u1=q[k];prev=u1;const m=(u0+u1)/2,mp=pat(c,m);
      const mt=W.P.k==='l'?(mp[0]-W.P.a[0])*W.P.n[0]+(mp[1]-W.P.a[1])*W.P.n[1]:st(W.P,mp)[1];if(mt<W.t0-.2||mt>W.t1+.2)continue;
      let a=vid(pat(c,u0)),b=vid(pat(c,u1));if(a===b)continue;const bow=c.k==='a'?(u1-u0)**2/8/c.r:0,rev=a>b;let nn=nrm(c,m);if(rev){[a,b]=[b,a];nn=mul(nn,-1)}
      const key=(a*8192+b)*(bow>TOL.vert?-1:1)-(bow>TOL.vert?(Math.round(c.r)%4096)*2**27+(rev?2**40:0):0);const arc=bow>1e-4?{c:c.c,r:c.r}:null;
      const h=dot(mp,nn),g=groups.get(key);if(!g)groups.set(key,{a,b,mp,nn,lo:h,hi:h,arc,ccw:!rev});else{const d=dot(mp,g.nn);g.lo=Math.min(g.lo,d);g.hi=Math.max(g.hi,d)}}});
  for(const{a,b,mp,nn,lo,hi,arc,ccw}of groups.values()){const h=dot(mp,nn);
      const l=owner(near,add(mp,mul(nn,hi-h+TOL.sample))),r=owner(near,sub(mp,mul(nn,h-lo+TOL.sample)));
      const kl=l&&l.W===W?l.i:-1,kr=r&&r.W===W?r.i:-1;if(kl===kr)continue;
      if(kl>=0)edges.push({a,b,i:kl,o:r,arc,ccw});if(kr>=0)edges.push({a:b,b:a,i:kr,o:l,arc,ccw:!ccw})}
  const loops=[];let open=0;
  for(let i=0;i<W.layers.length;i++){const E=edges.filter(e=>e.i===i),from=new Map();E.forEach(e=>{if(!from.has(e.a))from.set(e.a,[]);from.get(e.a).push(e)});
    const used=new Set(),frag=[];for(const e of E){if(used.has(e))continue;const lp=[];let c=e;while(c&&!used.has(c)){used.add(c);lp.push(c);if(c.b===e.a)break;const o=(from.get(c.b)||[]).filter(x=>!used.has(x));
        if(o.length>1){const di=ang(sub(V[c.b],V[c.a])),f=z=>wrapPi(ang(sub(V[z.b],V[z.a]))-di);o.sort((x,y)=>f(y)-f(x))}
        c=o[0]}
      const per=lp.reduce((q,e)=>q+dist(V[e.a],V[e.b]),0),gap=dist(V[lp[lp.length-1].b],V[e.a]);if(gap>0&&per<2)continue;
      if(gap>0.3){frag.push(lp);continue}loops.push({i,mat:W.layers[i].mat,edges:lp.map(e=>({...e,pa:V[e.a],pb:V[e.b]})),pts:simplify(lp.map(x=>V[x.a]),lp),area:area(lp,V)})}
    // join leftover pieces end to start (gap up to 0.3), else count as open
    while(frag.length){const lp=frag.pop();let go=true;while(go){go=false;const j=frag.findIndex(q=>dist(V[lp[lp.length-1].b],V[q[0].a])<=.3);if(j>=0){lp.push(...frag.splice(j,1)[0]);go=true}else{const k=frag.findIndex(q=>dist(V[q[q.length-1].b],V[lp[0].a])<=.3);if(k>=0){lp.unshift(...frag.splice(k,1)[0]);go=true}}}
      if(dist(V[lp[lp.length-1].b],V[lp[0].a])>.3)open++;loops.push({i,mat:W.layers[i].mat,edges:lp.map(e=>({...e,pa:V[e.a],pb:V[e.b]})),pts:simplify(lp.map(x=>V[x.a]),lp),area:area(lp,V)})}}
  const strokes=edges.map(e=>({a:V[e.a],b:V[e.b],arc:e.arc,kind:!e.o?'cut':e.o.l.mat===W.layers[e.i].mat?'none':'skin',i:e.i}));
  return{id:W.id,loops,strokes,open,nCurves:use.length};
}
function simplify(p,lp){const o=[];for(let i=0;i<p.length;i++){const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];if(!lp[i].arc&&!lp[(i+p.length-1)%p.length].arc&&Math.abs(cross(unit(sub(b,a)),unit(sub(c,b))))<1e-4)continue;o.push(b)}return o}
function area(lp,V){let A=0;const o=V[lp[0].a];for(const e of lp){const a=sub(V[e.a],o),b=sub(V[e.b],o);A+=cross(a,b)/2;if(e.arc){const c=dist(a,b),h=Math.min(1,c/2/e.arc.r),f=2*Math.asin(h);A+=(e.ccw?1:-1)*e.arc.r*e.arc.r/2*(f-Math.sin(f))}}return A}
export function solve(input){const ws=input.map(prep),issues=[];const nodes=findNodes(ws,issues);return{ws,nodes,issues,out:ws.map(solveWall)}}
// ---------- composites
export const M={beton:900,merah:500,ringan:480,gypsum:300,spesi:200,plester:150,keramik:100};
export function layers(skins,ref='out',flip=false){ // skins from outside to inside [mat,th,core?]
  const T=skins.reduce((a,s)=>a+s[1],0);const ci=skins.findIndex(s=>s[2]);let before=0;for(let i=0;i<Math.max(0,ci);i++)before+=skins[i][1];
  const r={out:0,mid:T/2,in:T,core:before}[ref];const L=[];let d=0;for(const s of skins){const t1=r-d,t0=r-d-s[1];L.push(flip?{t0:-t1,t1:-t0,mat:s[0],pr:M[s[0]],core:!!s[2]}:{t0,t1,mat:s[0],pr:M[s[0]],core:!!s[2]});d+=s[1]}
  return L.sort((a,b)=>a.t0-b.t0)}
export const BR100=[['plester',15],['ringan',100,1],['plester',15]],BR150=[['plester',15],['ringan',150,1],['plester',15]],BT200=[['beton',200,1]],BM=[['plester',20],['merah',110,1],['plester',20]],GYP=[['gypsum',100,1]];
export const f1=x=>Math.round(x*100)/100;
export function show(r){for(const o of r.out){console.log(o.id,'open',o.open);for(const l of o.loops)console.log('  ',l.i,l.mat,'A='+f1(l.area),l.pts.map(p=>'('+f1(p[0])+','+f1(p[1])+')').join(' '))}if(r.issues.length)console.log('issues',JSON.stringify(r.issues))}
