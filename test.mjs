import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const dir = mkdtempSync('/root/.hermes/cache/scratch/radar-test-');
try {
  const input = join(dir, 'input'), output = join(dir, 'output');
  mkdirSync(input); mkdirSync(output);
  const game = (id, visits, daily) => ({ id, visits, favorites: 600, avg_session_min: 12, days_since_release: 14, daily_visits: daily });
  writeFileSync(join(input, 'test.in'), JSON.stringify({games: [game('g1',8400,[210,260,300,420,610,900,1300]),game('g2',25000,[2000,2500,3000,4000,5000,6000,7000])]}));
  const run = () => spawnSync(process.execPath, ['main.ts'], {env: {...process.env,MAKEFUN_INPUT_DIR:input,MAKEFUN_OUTPUT_DIR:output}, encoding:'utf8'});
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const answer = readFileSync(join(output,'test.out'),'utf8');
  assert.deepEqual(JSON.parse(answer), {ranked:['g1']});
  assert.equal(run().status,0);
  assert.equal(readFileSync(join(output,'test.out'),'utf8'),answer);
  console.log('PASS: environment paths, eligibility boundary, short history, deterministic bytes');
  writeFileSync(join(input,'test.in'),JSON.stringify({games:[]}));
  assert.equal(run().status,0);
  assert.deepEqual(JSON.parse(readFileSync(join(output,'test.out'),'utf8')),{ranked:[]});
  const many=Array.from({length:20},(_,i)=>game('g'+String(i).padStart(2,'0'),10000,[100,200,300,500,800,1200,1800]));
  writeFileSync(join(input,'test.in'),JSON.stringify({games:[...many,many[0],game('g999',25000,[1000,2000,4000,8000,16000,32000,64000])]}));
  assert.equal(run().status,0);
  const limited=JSON.parse(readFileSync(join(output,'test.out'),'utf8')).ranked;
  assert.deepEqual(limited,Array.from({length:10},(_,i)=>'g'+String(i).padStart(2,'0')));
  console.log('PASS: empty snapshot, maximum ten unique eligible IDs, stable score ties');
} finally { rmSync(dir,{recursive:true,force:true}); }
