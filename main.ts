import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { context, features, predict, mean, slope } from './features.mjs';

type Game = { id:string; visits:number; favorites:number; avg_session_min:number; days_since_release:number; daily_visits:number[] };
const model = JSON.parse(readFileSync(new URL('./model.json',import.meta.url),'utf8'));

// Blend sustained-demand regression with a rare-event classifier. Platform-wide
// established-game drift informs both models, including the decision to abstain.
function rank(snapshot: {games:Game[]}): string[] {
  const c=context(snapshot.games);
  const scored=snapshot.games.filter(g=>g.visits<25000).map(g=>{
    let score:number;
    if(g.daily_visits.length<14) {
      // The brief's shortened format is outside the training distribution.
      const daily=mean(g.daily_visits.slice(-3));
      const growth=Math.max(-.1,Math.min(.12,slope(g.daily_visits)));
      score=Math.log((g.visits+30*daily*Math.exp(15*growth))/100000)*3;
    } else {
      const x=features(g,c);
      score=model.mix*predict(model.classifier,x)+(1-model.mix)*3*predict(model.regression,x);
    }
    return {id:g.id,score};
  }).filter(g=>g.score>=model.cutoff).sort((a,b)=>b.score-a.score || (a.id<b.id?-1:a.id>b.id?1:0));
  return [...new Set(scored.map(g=>g.id))].slice(0,10);
}
const input = process.env.MAKEFUN_INPUT_DIR || '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(output,{recursive:true});
for (const name of readdirSync(input).filter(n => n.endsWith('.in')).sort()) {
  const snapshot = JSON.parse(readFileSync(join(input,name),'utf8'));
  writeFileSync(join(output,name.slice(0,-3)+'.out'),JSON.stringify({ranked:rank(snapshot)})+'\n');
}
