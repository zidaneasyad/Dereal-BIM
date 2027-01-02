// Wayang carving: leather silhouette with light through the cuts. Right half is made, left half mirrored.
const f=n=>+n.toFixed(1)
const bez=(p,n=24)=>{const o=[];for(let i=0;i<=n;i++){const t=i/n,u=1-t;o.push([0,1].map(k=>u*u*u*p[0][k]+3*u*u*t*p[1][k]+3*u*t*t*p[2][k]+t*t*t*p[3][k]))}return o}
const spiral=(x,y,r,a,turn,dir)=>{const o=[];for(let i=0;i<=46;i++){const t=i/46,R=r*(1-t)**.8+.4,A=a+dir*t*turn*2*Math.PI;o.push([x+R*Math.cos(A),y+R*Math.sin(A)])}return o}
const d=p=>'M'+p.map(q=>q.map(f).join(' ')).join('L')
const inside=(p,x,y)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>y)!=(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c}
const near=(P,x,y)=>Math.min(...P.map(q=>Math.hypot(q[0]-x,q[1]-y)))
// wing outline, as the praba on a puppet's back
const wing=[...bez([[178,10],[204,12],[236,14],[262,-6]]),...bez([[262,-6],[274,-10],[279,1],[271,4]],10),...bez([[271,4],[272,30],[262,52],[238,66]]),...bez([[238,66],[222,78],[200,80],[178,76]])]
const cuts=[bez([[184,68],[206,66],[214,44],[205,30]]),spiral(214,30,9.500,Math.PI,1.700,1),bez([[200,69],[226,70],[238,54],[233,42]]),spiral(241,39,8.500,Math.PI,1.600,1),bez([[233,62],[252,50],[262,34],[264,12]]),spiral(258,11,5.500,0,1.300,-1),spiral(192,46,6.500,.4,1.500,-1),spiral(228,58,4,2.600,1.200,-1),spiral(188,24,5.500,1.200,1.300,1),spiral(236,20,5,2.200,1.300,1)]
const pts=cuts.flat(),dots=[];for(let y=-4;y<78;y+=3.300)for(let x=180+(Math.round(y/3.300)%2)*1.650;x<276;x+=3.300)if(inside(wing,x,y)&&near(wing,x,y)>3.400&&near(pts,x,y)>2.700)dots.push([x,y])
const rim=[];let L=0;for(let i=1;i<wing.length;i++){const s=Math.hypot(wing[i][0]-wing[i-1][0],wing[i][1]-wing[i-1][1]);L+=s;if(L>3.600&&near(pts,...wing[i])>2.500){rim.push(wing[i]);L=0}}
const beads=rim.map(([x,y])=>`<circle cx="${f(x)}" cy="${f(y)}" r="2"/>`).join('')
const half=`<g fill="#1d120b"><path d="${d(wing)}Z"/>${beads}</g><g fill="none" stroke="#ffb43a" stroke-width="1.500" stroke-linecap="round">${cuts.map(c=>`<path d="${d(c)}"/>`).join('')}</g><g fill="#ffb43a">${dots.map(([x,y])=>`<circle cx="${f(x)}" cy="${f(y)}" r=".75"/>`).join('')}</g>`
const row=(x0,x1,y)=>{let s='';for(let x=x0,i=0;x<=x1;x+=5,i++)s+=i%4==2?`<path d="M${f(x-2.600)} ${y}l2.600-2.200 2.600 2.200-2.600 2.200z"/>`:`<circle cx="${f(x)}" cy="${y}" r="1"/>`;return s}
const scallop=(x0,x1,y,r)=>{let s=`M${x0} ${y-8}V${y}`;for(let x=x0;x<x1-.1;x+=2*r)s+=`a${r} ${r} 0 0 0 ${2*r} 0`;return s+`V${y-8}z`}
const scales=(x0,x1,y,r)=>{let s='';for(let x=x0;x<x1-.1;x+=2*r)s+=`<path d="M${f(x+2)} ${y-1}a${r-2} ${r-2} 0 0 0 ${2*r-4} 0z"/>`;return s}
export const dock=`<svg class="tatah" viewBox="-284 -14 568 106" aria-hidden="true"><path fill="#1d120b" d="M-180 10H180V77H-180z"/><path fill="#1d120b" d="${scallop(-180,180,76,6)}"/>${half}<g transform="scale(-1 1)">${half}</g><g fill="#ffb43a">${row(-175,176,15)}${row(-175,176,70)}${scales(-180,180,76,6)}</g></svg>`
export const strip=(w,cls)=>`<svg class="${cls}" viewBox="0 0 ${w} 20" aria-hidden="true"><path fill="#1d120b" d="M0 8h${w}v12H0z"/><g fill="#1d120b">${Array.from({length:Math.floor(w/8)},(_,i)=>`<circle cx="${4+i*8}" cy="8" r="4"/>`).join('')}</g><g fill="#ffb43a">${Array.from({length:Math.floor(w/8)},(_,i)=>`<circle cx="${4+i*8}" cy="7.500" r="1.400"/>`).join('')}${row(6,w-4,15)}</g></svg>`
export const sulur=`<svg class="sul" viewBox="0 0 64 34" aria-hidden="true"><g fill="none" stroke="#ffb43a" stroke-width="1.600" stroke-linecap="round">${[bez([[2,32],[24,32],[34,26],[33,15]]),spiral(43,15,10,Math.PI,1.700,1),spiral(20,20,8,.9,1.600,-1),bez([[36,31],[48,33],[56,28],[58,20]]),spiral(60,8,3.500,1.600,1.100,-1),spiral(7,24,4,.9,1.200,-1)].map(c=>`<path d="${d(c)}"/>`).join('')}</g></svg>`
