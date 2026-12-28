import {solve,layers,BR100,BR150,BT200,BM,GYP,owner} from './joint.mjs';import {polys,inside,Img,draw} from './png.mjs';
let seed=+process.argv[2]||1;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};const pick=a=>a[Math.floor(rnd()*a.length)];
const CAV=[['plester',15],['merah',110,1],['spesi',50],['ringan',100,1],['plester',15]],CON=[['plester',15],['beton',150,1],['keramik',10]];
const N=+process.argv[3]||400,mode=process.argv[4]||'star';let bad=0,over=0,gap=0,tot=0;const fails=[];
const r1=x=>Math.round(x*10)/10;
for(let k=0;k<N;k++){const ws=[];const n=2+Math.floor(rnd()*3);const id=i=>'w'+i;const sk=()=>pick([BR100,BR100,BR150,BM,BT200,GYP]);
  const refs=['mid'];const used=[];
  const ang=()=>{for(let q=0;q<50;q++){const g=pick([0,90,180,270,rnd()*360,rnd()*360]);if(used.every(u=>{let d=Math.abs(u-g)%360;d=Math.min(d,360-d);return d>(mode==='sharp'?3:18)})){used.push(g);return g}}return null};
  const mk=(i,a,b,turn)=>({id:id(i),a:a.map(r1),b:b.map(r1),turn,layers:layers(sk(),pick(refs),rnd()<.5)});
  const pol=(g,r)=>[r*Math.cos(g*Math.PI/180),r*Math.sin(g*Math.PI/180)];
  if(rnd()<.35){const g=ang();ws.push(mk(9,pol(g,-1500),pol(g,1500),0));used.push((g+180)%360)}
  for(let i=0;i<n;i++){const g=ang();if(g===null)continue;const turn=mode==='curve'?pick([0,30,-45,60]):0;let far=pol(g,2200);const out=rnd()<.5;far=pol(g+(out?1:-1)*turn/2,2200);ws.push(out?mk(i,[0,0],far,turn):mk(i,far,[0,0],turn))}
  let r;try{r=solve(ws)}catch(e){console.log('THROW',k,e.message);bad++;fails.push([k,ws]);continue}
  const op=r.out.reduce((a,o)=>a+o.open,0);tot++;
  let ov=0,gp=0;if(!op){const ps=polys(r);for(let q=0;q<400;q++){const p=[(rnd()-.5)*1600,(rnd()-.5)*1600];let c=0;for(const z of ps){let m=0;for(const g of z.rings)if(inside(p,g))m++;if(m%2)c++}
      const o=owner(r.ws,p);if(c>1)ov++;if(o&&!c||!o&&c)gp++}}
  if(op)bad++;if(ov>1)over++;if(gp>2)gap++;if(op||ov>1||gp>2)fails.push([k,ws,op,ov,gp]);}
console.log(mode,'plans',tot,'open',bad,'overlap',over,'mismatch',gap);
if(process.argv[5]){const S=300,im=new Img(S*4,S*3);fails.slice(0,process.argv[6]||12).forEach(([k,ws],i)=>{console.log(k,JSON.stringify(ws.map(w=>[w.id,w.a,w.b,w.turn,w.layers[0].t0+':'+w.layers.map(l=>l.mat+l.t1).join()])).slice(0,700));draw(im,solve(ws),0,0,.3,(i%4)*S,Math.floor(i/4)*S,S)});im.save('fails.png')}
