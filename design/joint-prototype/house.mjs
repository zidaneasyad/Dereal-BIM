import {solve,prep,findNodes,solveWall,nearOf,layers,BR100,BR150,BT200,BM,GYP} from './joint.mjs';
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};const pick=a=>a[Math.floor(rnd()*a.length)];
export function house(nx,ny,S=3000){const ws=[];let k=0;const id=()=>'w'+String(k++).padStart(4,'0');const m=(a,b,sk,ref='mid',x={})=>ws.push({id:id(),a,b,layers:layers(sk,ref),...x});
 const W=nx*S,H=ny*S;m([0,0],[W,0],BR150);m([W,0],[W,H],BR150);m([W,H],[0,H],BR150);m([0,H],[0,0],BR150);
 for(let i=1;i<nx;i++)for(let j=0;j<ny;j++)m([i*S,j*S],[i*S,j*S+S],pick([BR100,BR100,BM,BT200]));
 for(let j=1;j<ny;j++)for(let i=0;i<nx;i++)m([i*S,j*S],[i*S+S,j*S],pick([BR100,BR100,BR150,GYP]));
 for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const x=i*S,y=j*S;if(rnd()<.5)m([x+1200,y],[x+1200,y+1500],BR100);if(rnd()<.3)m([x,y],[x+1000,y+1000],BR100);if(rnd()<.15)ws.push({id:id(),a:[x+1800,y],b:[x+3000,y+1200],turn:-90,layers:layers(BR100,'mid')})}
 return ws}
const ws=house(11,10);
for(let i=0;i<4;i++){const t=performance.now();const r=solve(ws);const t2=performance.now();console.log('walls',ws.length,'nodes',r.nodes.length,'open',r.out.reduce((a,o)=>a+o.open,0),'full ms',(t2-t).toFixed(1),r.issues.length)}
// locality: move one wall 300, compare full with "dirty only"
const sig=o=>o.loops.map(l=>l.mat+l.pts.map(p=>p.map(x=>x.toFixed(2)).join()).sort().join(' ')).join('|');
let mx=0,sum=0,wrong=0,dm=0;for(let q=0;q<40;q++){const i=4+Math.floor(rnd()*(ws.length-4));const w2=ws.map((w,j)=>j===i?{...w,a:[w.a[0]+300,w.a[1]+200],b:[w.b[0]+300,w.b[1]+200]}:w);
 const A=solve(ws),B=solve(w2);const old=new Map(A.out.map(o=>[o.id,sig(o)]));
 const dirty=new Set();for(const X of[A,B]){const c=X.ws[i];X.ws.forEach(w=>{if(nearOf(w).includes(c))dirty.add(w.id)})}
 B.out.forEach(o=>{if(!dirty.has(o.id)&&old.get(o.id)!==sig(o))wrong++});
 const t=performance.now();for(const w of B.ws)if(dirty.has(w.id))solveWall(w);const dt=performance.now()-t;mx=Math.max(mx,dt);sum+=dt;dm=Math.max(dm,dirty.size)}
console.log('one-wall edit: dirty max',dm,'avg ms',(sum/40).toFixed(2),'max ms',mx.toFixed(2),'changed outside dirty set',wrong);
let t=performance.now();for(let i=0;i<20;i++)findNodes(ws.map(prep));console.log('findNodes ms',((performance.now()-t)/20).toFixed(2));
