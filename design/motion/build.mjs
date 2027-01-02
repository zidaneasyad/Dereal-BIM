import {readFileSync as r,writeFileSync as w,statSync} from 'node:fs';
const app=process.argv[2],out=process.argv[3];
const css=r(app+'/src/ui/tokens.css','utf8'),ic=r(app+'/src/ui/icons.tsx','utf8'),P={};
for(const n of ['select','measure','wall','door','window','column','beam','slab','roof','stair','zone','object','move','rotate','mirror','split','pick','syringe','trash','chev']){const m=ic.match(new RegExp(`^\\s*${n}: '([^']+)'`,'m'));if(!m)console.log('no icon',n);else P[n]=m[1]}
const h=r('motion.src.html','utf8').replace('/*TOKENS*/',()=>css).replace('/*ICONS*/',()=>JSON.stringify(P)).replace(/const FONT=.*\n/,'');
w(out,h);const js=h.split('<script>')[1].split('</script>')[0];new Function(js);console.log('ok',statSync(out).size);
