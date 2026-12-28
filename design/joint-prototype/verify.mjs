import fs from 'node:fs';import {solve,layers,BR100,BR150,BT200,BM} from './joint.mjs';import {owner} from './joint.mjs';
const doc=fs.readFileSync(process.argv[2],'utf8');
// sample in doc equals verified sample
const s=doc.match(/```json\n(\{"denah"[\s\S]*?)```/)[1];console.log('sample identical',s.trim()===fs.readFileSync('room.denah.txt','utf8').trim());
const w=(id,a,b,sk,ref='mid',x={})=>({id,a,b,layers:layers(sk,ref),...x});const O=[0,0];
const J={J1:[w('a',O,[3000,0],BR100),w('b',O,[0,3000],BR100)],J2:[w('a',[-3000,0],O,BR150,'out'),w('b',O,[0,-3000],BR100,'out')],J3:[w('a',O,[2000,0],BT200),w('b',O,[0,2000],BR100)],J4:[w('a',[-2000,0],[2000,0],BR100),w('b',O,[0,2000],BR100)],J5:[w('a',[-2000,0],[2000,0],BR100),w('b',O,[0,2000],BT200)],J6:[w('a',[-2000,0],[2000,0],BR150),w('b',[0,-2000],[0,2000],BR100)],J7:[w('a',O,[2000,0],BR100),w('b',[2000,0],[4000,0],BR150)],J8:[w('a',O,[2000,0],BR100),w('b',O,[1000,1732.1],BR100)],J9:[w('a',O,[2500,0],BR100),w('b',O,[2462,434.1],BR100)],J10:[w('a',O,[2000,0],BR100),w('b',O,[-1000,1732.1],BR100),w('c',O,[-1000,-1732.1],BR100)],J11:[w('a',[-1500,0],[1500,0],BR150,'mid',{turn:-90}),w('b',[0,621.3],[0,2000],BR100)]};
const sec=doc.slice(doc.indexOf('#### Numeric examples'),doc.indexOf('### 16.'));let miss=0,n=0;
for(const k in J){const r=solve(J[k]);const pts=r.out.flatMap(o=>o.loops.flatMap(l=>l.pts)),areas=r.out.flatMap(o=>o.loops.map(l=>l.area));areas.push(areas.reduce((a,b)=>a+b));
 const t=sec.match(new RegExp('\\*\\*'+k+'\\.[\\s\\S]*?(?=\\n\\*\\*J|\\nJ8 to)'))[0].split('\n').slice(1).join('\n');
 for(const m of t.matchAll(/\((±?-?[\d.]+),(±?-?[\d.]+)\)/g)){const x=v=>v[0]==='±'?[+v.slice(1),-v.slice(1)]:[+v];for(const a of x(m[1]))for(const b of x(m[2])){n++;const d=Math.min(...pts.map(p=>Math.hypot(p[0]-a,p[1]-b)));if(d>.05){miss++;console.log(k,'point',a,b,'nearest',d.toFixed(3))}}}
 for(const m of t.matchAll(/(?:area|of|Sum(?: of all areas)?) (\d{4,}(?:\.\d+)?)/g)){n++;const d=Math.min(...areas.map(q=>Math.abs(q-m[1])));if(d>1){miss++;console.log(k,'area',m[1],d)}}
 // rotation + order invariance of total area
 const c=Math.cos(.645771823),q=Math.sin(.645771823),R=p=>[p[0]*c-p[1]*q,p[0]*q+p[1]*c];const r2=solve(J[k].map(z=>({...z,a:R(z.a),b:R(z.b)})).reverse());const A=r2.out.flatMap(o=>o.loops.map(l=>l.area)).reduce((a,b)=>a+b);if(Math.abs(A-areas.at(-1))>2)console.log(k,'rotated area differs',A,areas.at(-1))}
console.log('checked',n,'missing',miss);
