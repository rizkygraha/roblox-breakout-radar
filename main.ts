// @ts-nocheck -- Node 22 executes this file directly without a TypeScript build step.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractFeatures, marketContext, scoreVector } from './features.mjs';

const model = JSON.parse(readFileSync(new URL('./model.json', import.meta.url), 'utf8'));

function shortHistoryScore(game) {
  const daily = game.daily_visits || [];
  const first = daily.slice(0, Math.max(1, daily.length - 3));
  const recent = daily.slice(-3);
  const mean = values => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const momentum = Math.log((mean(recent) + 1) / (mean(first) + 1));
  return 2.4 * momentum + 0.18 * Math.log1p(game.visits) + 0.1 * (game.favorites / Math.max(1, game.visits));
}

function rankSnapshot(snapshot) {
  const context = marketContext(snapshot.games);
  if (context[0] < model.zero_floor) return [];

  const band = context[0] < model.quiet_ceiling ? 'quiet'
    : context[0] >= model.viral_floor ? 'viral' : 'normal';

  const candidates = snapshot.games.filter(game => Number(game.visits) < 25000).map((game, order) => {
    const score = game.daily_visits.length < 14
      ? shortHistoryScore(game)
      : scoreVector(model.classifier, extractFeatures(game, context));
    return { id: game.id, score, order };
  });
  candidates.sort((a, b) => b.score - a.score || a.order - b.order);
  const selected = candidates.slice(0, model.counts[band]);
  return [...new Set(selected.map(item => item.id))];
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outputDir, { recursive: true });
for (const file of readdirSync(inputDir).filter(name => name.endsWith('.in')).sort()) {
  const snapshot = JSON.parse(readFileSync(join(inputDir, file), 'utf8'));
  const answer = { ranked: rankSnapshot(snapshot) };
  writeFileSync(join(outputDir, file.slice(0, -3) + '.out'), JSON.stringify(answer) + '\n');
}
