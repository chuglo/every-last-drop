const fs=require('fs');
const DATA=JSON.parse(fs.readFileSync(__dirname+'/data.json'));
eval(fs.readFileSync(__dirname+'/core.js','utf8')+`
function run(sup, alts, label){
  const supply=new Map(sup.map(([n,v])=>[ITEMS.findIndex(i=>i.name===n),v]));
  const free=new Set([WATER]); const allowed=r=>alts||!r.alt;
  const t0=Date.now(); const out=[];
  for(const t of candidates(supply,free,allowed)){ const p=plan(supply,free,allowed,t); if(p&&!p.unbounded) out.push(p); else if(p) out.push({target:t,rate:Infinity,steps:[]}); }
  console.log('\\n==',label,out.length,'targets',Date.now()-t0,'ms');
  return out;
}
function show(p){ console.log(ITEMS[p.target].name,p.rate.toFixed(3),'use',p.powerUse.toFixed(1),'MW gen',p.powerGen);
  for(const s of p.steps) console.log('   ',s.x.toFixed(3),s.r.bld,'|',s.r.name);
  console.log('    used',[...p.used].map(([i,v])=>ITEMS[i].name+' '+v.toFixed(2)).join(', '),'| surplus',[...p.surplus].map(([i,v])=>ITEMS[i].name+' '+v.toFixed(2)).join(', ')); }
let o=run([['Crude Oil',300]],true,'oil alts');
o.sort((a,b)=>b.rate*ITEMS[b.target].pts-a.rate*ITEMS[a.target].pts).forEach(p=>console.log(ITEMS[p.target].name,p.rate.toFixed(2),(p.rate*ITEMS[p.target].pts).toFixed(0),p.steps.length));
for(const n of ['Plastic','Power','Fuel','Rubber']) show(o.find(p=>ITEMS[p.target].name===n));
o=run([['Crude Oil',300]],false,'oil std'); for(const n of ['Plastic','Power']) show(o.find(p=>ITEMS[p.target].name===n));
o=run([["Iron Ore",240]],false,"iron std"); o.filter(p=>p.rate<Infinity).forEach(p=>console.log(ITEMS[p.target].name,p.rate.toFixed(2)));
o=run(ITEMS.filter(i=>i.raw&&i.id!==WATER).map(i=>[i.name,1000]),true,'everything');
console.log(o.filter(p=>p.rate===Infinity).map(p=>ITEMS[p.target].name));
show(o.find(p=>ITEMS[p.target].name==='Supercomputer')); show(o.find(p=>ITEMS[p.target].name==='Power'));
`);
