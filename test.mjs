import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = mkdtempSync('/root/.hermes/cache/scratch/radar-contract-test-');
const input = join(root, 'in');
const output = join(root, 'out');
mkdirSync(input);
mkdirSync(output);
const record = (id, visits, daily) => ({ id, visits, favorites: Math.floor(visits * 0.04), avg_session_min: 9.5, days_since_release: 24, daily_visits: daily });
const candidates = Array.from({ length: 14 }, (_, i) => record(`g${String(i).padStart(3, '0')}`, 9000 + i, [40, 60, 75, 110, 150, 230, 340, 480, 610, 850, 1100, 1500, 1900, 2400]));
candidates.push(record('boundary', 25000, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]));
const invoke = () => spawnSync(process.execPath, ['main.ts'], { cwd: process.cwd(), env: { ...process.env, MAKEFUN_INPUT_DIR: input, MAKEFUN_OUTPUT_DIR: output }, encoding: 'utf8' });

writeFileSync(join(input, 'rank.in'), JSON.stringify({ snapshot_date: '2030-01-01', games: candidates }));
const tieDaily = [100, 140, 190, 260, 350, 470, 620, 810, 1050, 1340, 1700, 2100, 2500, 2900];
writeFileSync(join(input, 'ties.in'), JSON.stringify({ games: [record('z-first', 9000, tieDaily), record('a-second', 9000, tieDaily)] }));
assert.equal(invoke().status, 0);
const first = readFileSync(join(output, 'rank.out'));
const firstTies = readFileSync(join(output, 'ties.out'));
assert.equal(invoke().status, 0);
assert.deepEqual(readFileSync(join(output, 'rank.out')), first, 'same input must produce byte-identical output');
assert.deepEqual(readFileSync(join(output, 'ties.out')), firstTies, 'ties must be byte-stable');
assert.deepEqual(JSON.parse(firstTies.toString()).ranked, ['z-first', 'a-second']);
const ranked = JSON.parse(first.toString()).ranked;
assert.ok(ranked.length <= 10);
assert.equal(new Set(ranked).size, ranked.length);
assert.ok(ranked.every(id => candidates.some(game => game.id === id && game.visits < 25000)));
assert.ok(!ranked.includes('boundary'));

writeFileSync(join(input, 'rank.in'), JSON.stringify({ games: [] }));
assert.equal(invoke().status, 0);
assert.deepEqual(JSON.parse(readFileSync(join(output, 'rank.out'), 'utf8')), { ranked: [] });
console.log('PASS: path overrides, deterministic bytes, eligible unique IDs, <10 cap and empty snapshot');
