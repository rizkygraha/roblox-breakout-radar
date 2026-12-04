import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const kit = resolve(process.argv[2]);
const out = mkdtempSync('/root/.hermes/cache/scratch/radar-check-');
const run = spawnSync(process.execPath,['main.ts'],{env:{...process.env,MAKEFUN_INPUT_DIR:join(kit,'examples/input'),MAKEFUN_OUTPUT_DIR:out},encoding:'utf8'});
if(run.status!==0) throw new Error(run.stderr);
let passed=0;
const names=readdirSync(join(kit,'examples/input')).filter(n=>n.endsWith('.in')).sort();
for(const name of names) {
  const answer=join(out,name.replace(/\.in$/,'.out'));
  const check=spawnSync(process.execPath,[join(kit,'examples/reference/checker/pack/main.ts'),join(kit,'examples/input',name),join(kit,'examples/reference',name.replace(/\.in$/,'.out')),answer],{encoding:'utf8'});
  passed+=check.status===0;
  console.log(name,check.stdout.trim(),readFileSync(answer,'utf8').trim());
}
console.log(JSON.stringify({passed,total:names.length,output:out}));
