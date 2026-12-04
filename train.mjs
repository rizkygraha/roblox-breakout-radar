// Dependency-free deterministic histogram gradient boosting on public practice data.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { context, features, predict, mean } from './features.mjs';
const kit=resolve(process.argv[2]);
const weeks=[];
for(let i=1;i<=12;i++) {
  const name='p'+String(i).padStart(2,'0');
  const snapshot=JSON.parse(readFileSync(join(kit,'examples/input',name+'.in'),'utf8'));
  const ref=JSON.parse(readFileSync(join(kit,'examples/reference',name+'.out'),'utf8'));
  const c=context(snapshot.games);
  const rows=snapshot.games.filter(g=>g.visits<25000).map(g=>({id:g.id,x:features(g,c),y:Math.log(Math.max(1,ref.outcomes[g.id])/100000),hit:Number(ref.breakouts.includes(g.id))}));
  weeks.push({name,c,truth:ref.breakouts,rows});
}
function train(rows,kind,rounds=160) {
  const nf=rows[0].x.length, bins=40;
  const cuts=Array.from({length:nf},(_,f)=>{
    const a=rows.map(r=>r.x[f]).sort((a,b)=>a-b);
    return [...new Set(Array.from({length:bins-1},(_,i)=>a[Math.floor((i+1)*a.length/bins)]))];
  });
  const encoded=rows.map(r=>r.x.map((x,f)=>{let b=0;while(b<cuts[f].length&&x>cuts[f][b])b++;return b;}));
  const y=rows.map(r=>kind==='class'?r.hit:r.y);
  const base=kind==='class'?Math.log((y.reduce((a,b)=>a+b,0)+1)/(y.length-y.reduce((a,b)=>a+b,0)+1)):mean(y);
  const score=rows.map(()=>base),rate=0.065, trees=[];
  for(let step=0;step<rounds;step++) {
    const grad=[],hess=[];
    for(let i=0;i<rows.length;i++) {
      if(kind==='class') {
        const p=1/(1+Math.exp(-score[i])); grad.push(y[i]-p);hess.push(Math.max(.015,p*(1-p)));
      } else {grad.push(y[i]-score[i]);hess.push(1);}
    }
    function grow(ids,depth) {
      let G=0,H=0;for(const i of ids){G+=grad[i];H+=hess[i];}
      const leaf=[G/(H+(kind==='class'?2:5))];
      if(depth===0||ids.length<24) return leaf;
      let best=0,bf=-1,bb=0;
      for(let f=0;f<nf;f++) {
        const gs=new Float64Array(cuts[f].length+1),hs=new Float64Array(gs.length),ns=new Int32Array(gs.length);
        for(const i of ids){const b=encoded[i][f];gs[b]+=grad[i];hs[b]+=hess[i];ns[b]++;}
        let gl=0,hl=0,nl=0;
        for(let b=0;b<cuts[f].length;b++) {
          gl+=gs[b];hl+=hs[b];nl+=ns[b];
          if(nl<10||ids.length-nl<10)continue;
          const gain=gl*gl/(hl+3)+(G-gl)**2/(H-hl+3)-G*G/(H+3);
          if(gain>best){best=gain;bf=f;bb=b;}
        }
      }
      if(bf<0)return leaf;
      const left=[],right=[];for(const i of ids)(encoded[i][bf]<=bb?left:right).push(i);
      return [bf,cuts[bf][bb],grow(left,depth-1),grow(right,depth-1)];
    }
    const tree=grow(rows.map((_,i)=>i),3);trees.push(tree);
    for(let i=0;i<rows.length;i++)score[i]+=rate*predict({base:0,rate:1,trees:[tree]},rows[i].x);
  }
  return {base,rate,trees};
}
function metric(picks,truth) {
  if(!picks.length)return truth.length?0:1;
  const discount=i=>1/Math.log2(i+2);
  let gain=0,ideal=0;
  for(let i=0;i<Math.max(picks.length,Math.min(10,truth.length));i++)ideal+=discount(i);
  picks.forEach((r,i)=>{if(truth.includes(r.id))gain+=discount(i);});
  return gain/ideal;
}
const cross=[];
for(let held=0;held<weeks.length;held++) {
  const rows=weeks.filter((_,i)=>i!==held).flatMap(w=>w.rows);
  const regression=train(rows,'reg'),classifier=train(rows,'class');
  const w=weeks[held];
  const ranked=w.rows.map(r=>({...r,reg:predict(regression,r.x),logit:predict(classifier,r.x)}));
  cross.push({name:w.name,c:w.c,truth:w.truth,ranked});
  console.log(w.name,'breakouts',w.truth.length,'platform',w.c.map(x=>x.toFixed(4)).join(','));
}
// Select one simple, week-independent confidence cutoff using held-out weeks.
let best=null;
for(const mix of [0,.25,.5,.75,1])for(const cutoff of [-2,-1.5,-1,-.5,0,.5,1]) {
  const results=cross.map(w=>{
    const ranked=w.ranked.map(r=>({...r,s:mix*r.logit+(1-mix)*r.reg*3})).sort((a,b)=>b.s-a.s);
    const picks=ranked.filter(r=>r.s>=cutoff).slice(0,10);
    return metric(picks,w.truth);
  });
  const passed=results.filter(x=>x>=.4-1e-9).length;
  const value=passed+mean(results)*.5;
  if(!best||value>best.value)best={mix,cutoff,results,passed,value};
}
console.log('LEAVE-ONE-WEEK-OUT',JSON.stringify(best));
const all=weeks.flatMap(w=>w.rows);
const model={version:1,mix:best.mix,cutoff:best.cutoff,regression:train(all,'reg'),classifier:train(all,'class')};
writeFileSync('model.json',JSON.stringify(model)+'\n');
writeFileSync('training-report.json',JSON.stringify({method:'leave-one-week-out; 12 public snapshots; no identifiers as features',selection:best,weeks:cross.map(w=>({name:w.name,breakouts:w.truth.length,platform:w.c}))},null,2)+'\n');
