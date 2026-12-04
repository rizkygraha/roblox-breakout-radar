// All features are snapshot-local; identifiers, names and dates are excluded.
export const mean = a => a.reduce((s,x)=>s+x,0)/Math.max(1,a.length);
export function slope(a) {
  if(a.length<2) return 0;
  const y=a.map(x=>Math.log1p(x)), center=(a.length-1)/2, avg=mean(y);
  let top=0,bottom=0;
  y.forEach((v,i)=>{top+=(i-center)*(v-avg);bottom+=(i-center)**2;});
  return top/bottom;
}
export function context(games) {
  const established=games.filter(g=>g.visits>=25000 && g.days_since_release>=14);
  const trends=established.map(g=>slope(g.daily_visits)).sort((a,b)=>a-b);
  return [trends.length?trends[Math.floor(trends.length/2)]:0,mean(trends)];
}
export function features(g,c) {
  const d=g.daily_visits, live=d.filter(x=>x>0), tail=d.slice(-7);
  const a=mean(d.slice(-3)), b=mean(d.slice(-7,-3)), m=mean(tail), v=g.visits;
  const logs=tail.map(x=>Math.log1p(x)), sd=Math.sqrt(mean(logs.map(x=>(x-mean(logs))**2)));
  const s=slope(live), s7=slope(tail), quality=g.favorites/Math.max(1,v);
  return [Math.log1p(v),quality,g.avg_session_min,Math.log1p(g.days_since_release),
    Math.log1p(a),Math.log1p(m),Math.log1p(mean(d)),s,s7,
    Math.log((a+1)/(b+1)),sd,Math.max(...d)/Math.max(1,mean(d)),
    Math.log((d.at(-1)+1)/(a+1)),live.length/d.length,
    v/Math.max(1,d.reduce((x,y)=>x+y,0)),
    Math.log((v+30*a)/100000),Math.log((v+30*a*Math.exp(Math.max(-2,Math.min(3,s7*15))))/100000),
    s7-s,c[0],c[1],quality*g.avg_session_min,
    Math.log1p(g.favorites),Math.log1p(d.at(-1)),slope(d.slice(-4)),
    Math.log((mean(d.slice(-7))+1)/(mean(d.slice(0,-7))+1))];
}
export function predict(model,x) {
  let score=model.base;
  for(const tree of model.trees) {
    let node=tree;
    while(node.length>1) node=x[node[0]]<=node[1]?node[2]:node[3];
    score+=model.rate*node[0];
  }
  return score;
}
