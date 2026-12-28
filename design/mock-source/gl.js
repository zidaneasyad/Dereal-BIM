// ---------- 3D and isometric: a small WebGL painter. Draws one frame when asked, then stops.
let gl=null,geo=null,ink=null,PG={},BUF={};
const Tz=1000,FOV=Math.tan(17*Math.PI/180);
const angles=()=>view=='iso'?[(45+90*cam.corner)*Math.PI/180,Math.asin(1/Math.sqrt(3))]:[cam.yaw*Math.PI/180,cam.pitch*Math.PI/180];
function eye(){const[a,p]=angles(),d=[Math.cos(p)*Math.sin(a),-Math.cos(p)*Math.cos(a),Math.sin(p)],r=[Math.cos(a),Math.sin(a),0],u=[-Math.sin(p)*Math.sin(a),Math.sin(p)*Math.cos(a),Math.cos(p)];
  return{d,r,u,T:[cam.x,-cam.y,Tz],k:view=='iso'?0:1/(HH/2/FOV/cam.S)}} // k = 1 / distance; 0 = parallel
function ground(px,py){const[a,p]=angles(),e=eye(),x=(px-MX)/cam.S,y=(MY-py)/cam.S,q=Math.sin(p)-y*Math.cos(p)*e.k;if(q<.05)return null;
  const b=y/q,w=1+b*Math.cos(p)*e.k;if(w<.05||w>6)return null;const s=x*w;return[cam.x+Math.cos(a)*s-Math.sin(a)*b,cam.y-Math.sin(a)*s-Math.cos(a)*b]}
// solid pieces of one wall around its openings: [from, to, low, high]
function pieces(w){const o=D.ops.filter(q=>q.w==w.id).map(q=>[q.s-(w.x1==w.x2?w.y1:w.x1),q.l,q.z0,q.z1]).sort((a,b)=>a[0]-b[0]),r=[];let u=w.lo??Math.max(0,meet(w,0).face);
  for(const[s,l,a,b]of o){if(s>u)r.push([u,s,0,D.H]);if(a)r.push([s,s+l,0,a]);r.push([s,s+l,b,D.H]);u=s+l}r.push([u,w.hi??frame(w).l-Math.max(0,meet(w,1).face),0,D.H]);return r}
function pick3(x,y){const e=eye(),a=(x-MX)/cam.S,b=(MY-y)/cam.S,at=i=>e.T[i]+e.r[i]*a+e.u[i]*b;let O,V;
  if(e.k){O=[0,1,2].map(i=>e.T[i]+e.d[i]/e.k);V=[0,1,2].map(i=>at(i)-O[i])}else{O=[0,1,2].map(i=>at(i)+e.d[i]*1e5);V=e.d.map(v=>-v)}
  let best=1e9,id=null;
  const box=(w,u0,u1,h,z0,z1,n)=>{const f=frame(w),o=[(O[0]-w.x1)*f.u[0]+(-O[1]-w.y1)*f.u[1],(O[0]-w.x1)*f.n[0]+(-O[1]-w.y1)*f.n[1],O[2]],v=[V[0]*f.u[0]-V[1]*f.u[1],V[0]*f.n[0]-V[1]*f.n[1],V[2]],lo=[u0,-h,z0],hi=[u1,h,z1];let t0=0,t1=1e9;
    for(let i=0;i<3;i++){const p=(lo[i]-o[i])/v[i],q=(hi[i]-o[i])/v[i];t0=Math.max(t0,Math.min(p,q));t1=Math.min(t1,Math.max(p,q))}if(t0<t1&&t0<best){best=t0;id=n}};
  for(const w of walls())for(const p of pieces(w))box(w,p[0],p[1],w.t/2,p[2],p[3],w.id);
  for(const o of D.ops){const w=wall(o.w),s=o.s-(w.x1==w.x2?w.y1:w.x1);box(w,s,s+o.l,50,o.z0,o.z1,o.id)}
  return id}
const C={face:0,top:1,floor:2,slab:3,soft:4,edge:5,sel:6,selTop:7,selEdge:8,frame:9,warn:10,fine:11};
function build(){
  const t=[],fl=[],l=[],s=[],g=[],V=(a,p,n,c)=>a.push(p[0],-p[1],p[2],n[0],-n[1],n[2],c);
  const quad=(a,p,q,r,o,n,c)=>{for(const v of[p,q,r,p,r,o])V(a,v,n,c)};
  const line=(p,q,c,a=l)=>{for(const[A,B,k]of[[p,q,1],[p,q,-1],[q,p,-1],[p,q,-1],[q,p,-1],[q,p,1]])a.push(A[0],-A[1],A[2],B[0],-B[1],B[2],k,c)};
  // box from four plan corners
  const box=(a,c4,z0,z1,cs,ct,ce,out=l)=>{const P=(i,z)=>[...c4[i%4],z];
    for(let i=0;i<4;i++){const d=[c4[(i+1)%4][0]-c4[i][0],c4[(i+1)%4][1]-c4[i][1]],m=Math.hypot(...d);quad(a,P(i,z0),P(i+1,z0),P(i+1,z1),P(i,z1),[-d[1]/m,d[0]/m,0],cs);
      if(ce!=null){line(P(i,z0),P(i+1,z0),ce,out);line(P(i,z1),P(i+1,z1),ce,out);line(P(i,z0),P(i,z1),ce,out)}}
    quad(a,P(0,z1),P(1,z1),P(2,z1),P(3,z1),ct==C.top||ct==C.selTop?[0,0,0]:[0,0,1],ct)};
  const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const inWall=(w,u0,u1,v0,v1)=>{const f=frame(w),p=(u,v)=>[w.x1+f.u[0]*u+f.n[0]*v,w.y1+f.u[1]*u+f.n[1]*v];return[p(u0,v0),p(u1,v0),p(u1,v1),p(u0,v1)]};
  // floors first
  const gz=set.ground?Math.min(set.gh,-20):-300;
  const bodies=[];const slab=(x,y,w,h,z,c)=>{const b=[];box(b,rect(x,y,w,h),gz,z,C.slab,c,C.edge);bodies.push([b,z])};
  slab(-90,-90,9180,6180,0,C.floor);if(gz<-60){slab(2600,6090,2900,1010,-50,C.floor)}if(gz<-170)slab(3650,7100,1400,300,-160,C.floor);
  // walls, joined: the same outline as the plan, in four height bands
  D.bands.forEach(([z0,z1,rings],bi)=>rings.forEach(r=>{const n=r.length/2,p=i=>[r[(i+n)%n*2],r[(i+n)%n*2+1]];
    for(let i=0;i<n;i++){const a=p(i),b=p(i+1),d=[b[0]-a[0],b[1]-a[1]],m=Math.hypot(...d),e=p(i-1),turn=Math.abs((a[0]-e[0])*d[1]-(a[1]-e[1])*d[0])>1;
      const zt=bi<3?z1+4:z1;quad(t,[...a,z0],[...b,z0],[...b,zt],[...a,zt],[-d[1]/m,d[0]/m,0],C.face);
      if(turn)line([...a,z0],[...a,z1],C.edge);if(!bi)line([...a,0],[...b,0],C.edge);if(bi==3)line([...a,z1],[...b,z1],C.edge)}}));
  D.cap.forEach(c=>{for(let i=0;i<6;i+=2)V(t,[c[i],c[i+1],D.H],[0,0,0],C.top)});
  for(const w of added)for(const p of pieces(w))box(t,inWall(w,p[0],p[1],-w.t/2,w.t/2),p[2],p[3],C.face,C.top,C.edge);
  box(t,rect(2625,6925,150,150),-50,2800,C.face,C.top,C.edge);
  const cast=t.length/7;
  // doors and windows
  for(const o of D.ops){const w=wall(o.w),on=sel.includes(o.id),br=bad&&o.id=='P3',cf=br?C.warn:on?C.sel:C.frame,ce=br?C.warn:on?C.selEdge:C.fine,a=o.s-(w.x1==w.x2?w.y1:w.x1),f=(u0,u1,v0,v1,z0,z1)=>box(t,inWall(w,u0,u1,v0,v1),z0,z1,cf,cf,ce),h=w.t/2;
    const c=inWall(w,a,a+o.l,-h,h);for(const z of[o.z0,o.z1])if(z){quad(t,[...c[0],z],[...c[1],z],[...c[2],z],[...c[3],z],[0,0,1],C.face);line([...c[0],z],[...c[1],z],C.edge);line([...c[2],z],[...c[3],z],C.edge)}
    if(o.k=='win'){const n=o.n,lw=(o.l-45)/n;for(let i=0;i<=n;i++)f(a+i*lw,a+i*lw+45,-50,50,o.z0,o.z1);f(a,a+o.l,-50,50,o.z0,o.z0+45);f(a,a+o.l,-50,50,o.z1-45,o.z1);
      const q=inWall(w,a+45,a+o.l-45,0,1);quad(g,[...q[0],o.z0+45],[...q[1],o.z0+45],[...q[1],o.z1-45],[...q[0],o.z1-45],[0,0,0],0)}
    else{const sd=(w.x1==w.x2?-1:1)*o.side,v1=sd*(h+6),v0=v1-sd*106,m=o.hinge=='lo'?1:-1,H=(o.hinge=='lo'?a:a+o.l)+m*45;f(a,a+45,v0,v1,0,o.z1);f(a+o.l-45,a+o.l,v0,v1,0,o.z1);f(a,a+o.l,v0,v1,o.z1-45,o.z1);f(H,H+m*40,v1,v1+sd*(o.l-90),10,o.z1-50)}}
  // furniture as plain volumes
  for(const[x,y,w,h,z1,z0=0]of[[90,90,2660,600,850],[90,690,600,1310,850],[2790,90,640,660,1700],[3960,95,340,630,400],[4640,95,520,430,820],[6895,105,2000,1000,450],[5575,100,600,1350,2000],[7690,2150,1210,580,740,700],[8080,1760,430,430,450],[6895,3900,2000,1600,450],[8445,3430,450,430,450],[6640,2875,1700,600,2000],[2550,3330,1500,800,750,710],[2750,3090,420,400,450],[3430,3090,420,400,450],[2750,3970,420,400,450],[3430,3970,420,400,450],[105,4440,860,1440,400],[105,4440,240,1440,750],[1300,4700,560,920,350]])box(t,rect(x,y,w,h),z0,z1,C.soft,C.soft,C.fine);
  // selected walls, in blue ink over the joined ones
  for(const i of sel.filter(isW)){const w=wall(i);for(const p of pieces(w))box(s,inWall(w,p[0],p[1],-w.t/2,w.t/2),p[2],p[3],C.sel,C.selTop)
    const lo=pieces(w)[0][0],hi=pieces(w).at(-1)[1],c=inWall(w,lo,hi,-w.t/2,w.t/2);for(let j=0;j<4;j++){line([...c[j],D.H],[...c[(j+1)%4],D.H],C.selEdge);line([...c[j],0],[...c[j],D.H],C.selEdge)}}
  const disc=[];for(let i=0;i<48;i++){const a=i/24*Math.PI,b=(i+1)/24*Math.PI,R=70000;V(disc,[4500,3500,gz],[0,0,0],0);V(disc,[4500+R*Math.cos(a),3500+R*Math.sin(a),gz],[0,0,0],0);V(disc,[4500+R*Math.cos(b),3500+R*Math.sin(b),gz],[0,0,0],0)}
  const up=(k,a)=>{BUF[k]??=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,BUF[k]);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW)};
  up('t',t);up('s',s);up('g',g);up('l',l);up('disc',disc);bodies.forEach((b,i)=>up('b'+i,b[0]));
  geo={t:t.length/7,s:s.length/7,g:g.length/7,l:l.length/8,cast,gz,bodies:bodies.map(b=>[b[0].length/7,b[1]])};
}
function prog(v,f){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,'precision highp float;'+f]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);const u={};return{p,a:n=>gl.getAttribLocation(p,n),u:n=>u[n]??=gl.getUniformLocation(p,n)}}
function begin(){
  gl=$('#c3').getContext('webgl',{alpha:true,antialias:true,stencil:true});if(!gl)return;
  PG.f=prog(`attribute vec3 p,n;attribute float c;uniform mat4 M;uniform vec3 C[12],E,L;uniform vec4 flatten;uniform float par,low;uniform vec3 Z;varying vec3 k;varying vec2 q;varying float h;
   void main(){vec3 a=p;if(flatten.w>.5){a.xy-=L.xy/L.z*(p.z-flatten.z);a.z=flatten.z;}gl_Position=M*vec4(a,1.);gl_Position.z=par>.5?gl_Position.z-Z.z/90000.:(Z.x+Z.y/(gl_Position.w-Z.z))*gl_Position.w;
   vec3 v=par>.5?E:E-p;vec3 m=dot(n,v)<0.?-n:n;float s=1.;if(dot(n,n)>.1){s=mix(low,1.,clamp(dot(m,L)*.95+.22,0.,1.));}h=abs(n.z)<.5&&dot(n,n)>.1?p.z:9e3;
   k=C[int(c+.5)]*s;q=a.xy;}`,`varying vec3 k;varying vec2 q;varying float h;uniform vec4 tint;uniform float fade;
   void main(){float a=tint.a;if(fade>.5)a*=1.-smoothstep(6000.,19000.,distance(q,vec2(4500.,-3500.)));if(fade>.5)a=clamp(a+(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)/160.*step(.001,a),0.,1.);vec3 c=tint.a<1.||fade>.5?tint.rgb:k*mix(.95,1.,smoothstep(0.,1100.,h));gl_FragColor=vec4(c*a,a);}`);
  PG.l=prog(`attribute vec3 p,q;attribute float s,c;uniform mat4 M;uniform vec3 C[12];uniform vec2 R;uniform vec3 Z;uniform float w,par;varying vec3 k;
   void main(){vec4 a=M*vec4(p,1.),b=M*vec4(q,1.);if(b.w<.02)b=mix(a,b,(a.w-.02)/max(a.w-b.w,.001));vec2 d=(b.xy/b.w-a.xy/max(a.w,.02))*R;float m=length(d);d=m>0.?d/m:vec2(1.,0.);float t=c>10.5?w*.6:c>7.5&&c<8.5?w*1.7:w;
   a.xy+=vec2(-d.y,d.x)*s*t/R*a.w;float h=Z.z*(c>7.5&&c<8.5?1.7:1.);a.z=par>.5?a.z-h/90000.:(Z.x+Z.y/(a.w-h))*a.w;gl_Position=a;k=C[int(c+.5)];}`,`varying vec3 k;void main(){gl_FragColor=vec4(k,1.);}`);
}
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
function scene(){
  if(!gl)begin();if(!gl)return;if(!geo)build();
  ink??={C:['face','top','floor','slab','soft','edge','sel','sel-top','sel-edge','frame','warn','fine'].flatMap(n=>rgb(css('--v-'+n))),ground:rgb(set.groundc||css('--v-ground')),shadow:rgb(css('--v-shadow')),sa:px('--v-shadow-a'),glass:rgb(css('--v-glass')),low:px('--v-low')};
  const c=$('#c3'),r=devicePixelRatio||1;if(c.width!=Math.round(W*r)||c.height!=Math.round(HH*r)){c.width=Math.round(W*r);c.height=Math.round(HH*r)}
  c.style.background=set.sky=='plain'?'var(--v-sky-low)':set.sky=='soft'?'linear-gradient(var(--v-sky-top),var(--v-sky-low) 62%)':set.skyc;
  gl.viewport(0,0,c.width,c.height);
  // one matrix for both cameras: w = 1 - depth * k
  const e=eye(),S2=cam.S,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],wr=[...e.d.map(v=>-v*e.k),1+dot(e.d,e.T)*e.k],xr=[...e.r,-dot(e.r,e.T)],yr=[...e.u,-dot(e.u,e.T)],zr=[...e.d,-dot(e.d,e.T)];
  const ax=2*MX/W-1,ay=1-2*MY/HH,bx=2*S2/W,by=2*S2/HH;
  let z,A=0,B=0;if(e.k){const n=.03,f=1+90000*e.k;B=2/(1/f-1/n);A=1-B/f;z=wr.map((v,i)=>A*v+(i==3?B:0))}else z=zr.map(v=>-v/90000);
  const rows=[xr.map((v,i)=>v*bx+wr[i]*ax),yr.map((v,i)=>v*by+wr[i]*ay),z,wr],M=new Float32Array(16);rows.forEach((r,i)=>r.forEach((v,j)=>M[j*4+i]=v));
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.STENCIL_TEST);gl.depthMask(true);
  const P=PG.f,L=[-.42,-.5,.76];gl.useProgram(P.p);gl.uniformMatrix4fv(P.u('M'),false,M);gl.uniform3fv(P.u('C'),ink.C);gl.uniform3fv(P.u('L'),L);gl.uniform1f(P.u('low'),ink.low);
  gl.uniform1f(P.u('par'),e.k?0:1);gl.uniform3fv(P.u('E'),e.k?e.d.map((v,i)=>e.T[i]+v/e.k):e.d);
  const go=(b,n,o={})=>{gl.bindBuffer(gl.ARRAY_BUFFER,BUF[b]);for(const[a,s,f]of[['p',3,0],['n',3,12],['c',1,24]]){const i=P.a(a);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,s,gl.FLOAT,false,28,f)}
    gl.uniform4fv(P.u('tint'),o.tint||[0,0,0,1]);gl.uniform1f(P.u('fade'),o.fade?1:0);gl.uniform3f(P.u('Z'),A,B,(o.bias||0)*(e.k||1));gl.uniform4fv(P.u('flatten'),o.z!=null?[0,0,o.z,1]:[0,0,0,0]);gl.drawArrays(gl.TRIANGLES,0,n)};
  // each surface is darkened once, however many walls shade it
  const shade=(z,ref,fade)=>{if(!set.shadow)return;gl.enable(gl.STENCIL_TEST);gl.stencilFunc(gl.EQUAL,ref,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.INCR);gl.depthMask(false);go('t',geo.cast,{z:z,bias:5,tint:[...ink.shadow,ink.sa],fade});gl.depthMask(true);gl.disable(gl.STENCIL_TEST)};
  if(set.ground){go('disc',144,{tint:[...ink.ground,1],fade:1});shade(geo.gz,0,1)}
  geo.bodies.forEach(([n,z],i)=>{gl.clear(gl.STENCIL_BUFFER_BIT);gl.enable(gl.STENCIL_TEST);gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);go('b'+i,n);gl.disable(gl.STENCIL_TEST);shade(z,1)});
  go('t',geo.t);if(geo.s)go('s',geo.s,{bias:3});
  const Q=PG.l;gl.useProgram(Q.p);gl.uniformMatrix4fv(Q.u('M'),false,M);gl.uniform3fv(Q.u('C'),ink.C);gl.uniform2f(Q.u('R'),W,HH);gl.uniform1f(Q.u('par'),e.k?0:1);gl.uniform3f(Q.u('Z'),A,B,clamp(1.1/S2,4,40)*(e.k||1));gl.uniform1f(Q.u('w'),clamp(S2/.07,.55,1)*1.05);
  gl.bindBuffer(gl.ARRAY_BUFFER,BUF.l);for(const[a,s,f]of[['p',3,0],['q',3,12],['s',1,24],['c',1,28]]){const i=Q.a(a);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,s,gl.FLOAT,false,32,f)}gl.drawArrays(gl.TRIANGLES,0,geo.l);
  gl.useProgram(P.p);gl.disableVertexAttribArray(3);gl.depthMask(false);go('g',geo.g,{tint:[...ink.glass,.38]});gl.depthMask(true);
}
