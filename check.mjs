import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const kit = resolve(process.argv[2] || '');
const inputs = join(kit, 'examples/input');
const references = join(kit, 'examples/reference');
const checker = join(references, 'checker/pack/main.ts');
const runRoot = mkdtempSync('/root/.hermes/cache/scratch/radar-official-check-');
const outputs = [join(runRoot, 'first'), join(runRoot, 'second')];
const files = readdirSync(inputs).filter(file => file.endsWith('.in')).sort();
const runEntry = outputDir => {
  const started = performance.now();
  const result = spawnSync(process.execPath, ['main.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, MAKEFUN_INPUT_DIR: inputs, MAKEFUN_OUTPUT_DIR: outputDir },
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, `entry process failed: ${result.stderr}`);
  return performance.now() - started;
};
const elapsed = outputs.map(runEntry);
let passed = 0;
for (const file of files) {
  const outputName = file.slice(0, -3) + '.out';
  const firstAnswer = readFileSync(join(outputs[0], outputName));
  const secondAnswer = readFileSync(join(outputs[1], outputName));
  assert.deepEqual(firstAnswer, secondAnswer, `${file}: output differs between repeated runs`);
  const decoded = JSON.parse(firstAnswer.toString('utf8'));
  const ranked = Array.isArray(decoded) ? decoded : decoded?.ranked;
  assert.ok(Array.isArray(ranked) && ranked.length <= 10, `${file}: malformed answer or too many picks`);
  assert.equal(new Set(ranked).size, ranked.length, `${file}: repeated ID`);
  const snapshot = JSON.parse(readFileSync(join(inputs, file), 'utf8'));
  const games = new Map(snapshot.games.map(game => [game.id, game.visits]));
  assert.ok(ranked.every(id => typeof id === 'string' && games.has(id) && games.get(id) < 25000), `${file}: ineligible ID`);

  const result = spawnSync(process.execPath, [checker, join(inputs, file), join(references, outputName), join(outputs[0], outputName)], { encoding: 'utf8' });
  const ok = result.status === 0;
  if (ok) passed++;
  console.log(`${file}: ${result.stdout.trim() || (ok ? 'pass' : `fail (exit ${result.status})`)}`);
  if (!ok) process.exitCode = 1;
}
assert.deepEqual(readdirSync(outputs[0]).sort(), files.map(file => file.slice(0, -3) + '.out').sort(), 'wrong output file count');
assert.deepEqual(readdirSync(outputs[1]).sort(), readdirSync(outputs[0]).sort(), 'repeated run output set differs');
console.log(`official public cases: ${passed}/${files.length}; identical repeated bytes; ${files.length} eligible/count-checked outputs`);
console.log(`whole-pack runtimes: ${elapsed.map(ms => `${ms.toFixed(1)} ms`).join(', ')}; worst ${Math.max(...elapsed).toFixed(1)} ms`);
