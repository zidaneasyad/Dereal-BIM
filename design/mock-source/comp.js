// composite drawn at one shared scale, .25 px per mm
let uid=0;
function comp(skins,w=218){const k=.25,H=skins.reduce((a,s)=>a+s[1],0)*k;let y=0,b='',id='q'+(uid++);
  for(const [t,mm] of skins){const h=mm*k;
    if(t=='pl')b+=`<path class="c-pl" d="M0 ${y}h${w}v${h}H0z"/>`;
    else if(t=='so')b+=`<path class="c-so" d="M0 ${y}h${w}v${h}H0z"/>`;
    else{const st=t=='bm'?6:11;let p='';for(let x=-H;x<w+H;x+=st){p+=`M${x} ${y+h}l${h} ${-h}`;if(t=='bm')p+=`M${x+1.800} ${y+h}l${h} ${-h}`}
      if(t=='gy')p=Array.from({length:7},(_,i)=>`M${14+i*36} ${y}v${h}M${19+i*36} ${y}v${h}`).join('');
      b+=`<path class="c-co" d="M0 ${y}h${w}v${h}H0z"/><clipPath id="${id}${y|0}"><path d="M0 ${y}h${w}v${h}H0z"/></clipPath><path class="c-h" clip-path="url(#${id}${y|0})" d="${p}"/>`}
    y+=h}
  y=0;const n=skins.length;skins.forEach(([t,mm],i)=>{const h=mm*k;if(t!='pl')b+=`<path class="c-c" d="M0 ${y+.8}h${w}M0 ${y+h-.8}h${w}"/>`;y+=h});
  b+=`<path class="c-l" d="M0 .4h${w}M0 ${H-.4}h${w}"/>`;
  return `<svg viewBox="0 0 ${w} ${H}" height="${H}" preserveAspectRatio="none">${b}</svg>`}
const COMPS=[['Bata ringan 100',130,[['pl',15],['br',100],['pl',15]]],['Bata ringan 150',180,[['pl',15],['br',150],['pl',15]]],['Bata merah 1/2 bata',150,[['pl',15],['bm',120],['pl',15]]],['Beton 200',200,[['so',200]]],['Partisi gypsum 100',100,[['pl',12],['gy',76],['pl',12]]]];
const card=i=>`<button class="comp g2" id="compbtn" aria-label="Composite">${comp(COMPS[i][2])}<div class="t">${COMPS[i][0]}<span>${show(COMPS[i][1])} finished</span></div></button>`;
