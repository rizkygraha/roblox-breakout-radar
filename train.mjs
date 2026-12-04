// Reproducible logistic ranking fit, using only the kit's twelve labeled practice weeks.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extractFeatures, marketContext, scoreVector } from './features.mjs';

const kit = resolve(process.argv[2] || '.');
const cases = [];
for (let week = 1; week <= 12; week++) {
  const id = `p${String(week).padStart(2, '0')}`;
  const snapshot = JSON.parse(readFileSync(join(kit, 'examples/input', `${id}.in`), 'utf8'));
  const reference = JSON.parse(readFileSync(join(kit, 'examples/reference', `${id}.out`), 'utf8'));
  const context = marketContext(snapshot.games);
  const positive = new Set(reference.breakouts || reference.ranked);
  const rows = snapshot.games.filter(game => game.visits < 25000).map((game, order) => ({
    week: id,
    id: game.id,
    order,
    x: extractFeatures(game, context),
    y: positive.has(game.id) ? 1 : 0
  }));
  cases.push({ id, context, truth: [...positive], rows });
}

function fit(rows) {
  const count = rows.length;
  const width = rows[0].x.length;
  const center = Array(width).fill(0);
  for (const row of rows) for (let j = 0; j < width; j++) center[j] += row.x[j] / count;
  const scale = Array(width).fill(0);
  for (const row of rows) for (let j = 0; j < width; j++) scale[j] += (row.x[j] - center[j]) ** 2 / count;
  for (let j = 0; j < width; j++) scale[j] = Math.sqrt(scale[j]) || 1;

  const positiveCount = rows.reduce((sum, row) => sum + row.y, 0);
  const positiveWeight = 2.5;
  const negatives = count - positiveCount;
  const bias = Math.log((positiveWeight * positiveCount + 0.5) / (negatives + 0.5));
  const weights = Array(width).fill(0);
  const samples = rows.map(row => ({
    x: row.x.map((value, j) => (value - center[j]) / scale[j]), y: row.y,
    weight: row.y ? positiveWeight : 1
  }));
  let intercept = bias;
  const step = 0.045;
  const penalty = 0.055;
  for (let epoch = 0; epoch < 900; epoch++) {
    const gradient = Array(width).fill(0);
    let interceptGradient = 0;
    for (const row of samples) {
      let z = intercept;
      for (let j = 0; j < width; j++) z += weights[j] * row.x[j];
      const probability = z > 30 ? 1 : z < -30 ? 0 : 1 / (1 + Math.exp(-z));
      const error = (row.y - probability) * row.weight;
      interceptGradient += error;
      for (let j = 0; j < width; j++) gradient[j] += error * row.x[j];
    }
    const divisor = count;
    intercept += step * interceptGradient / divisor;
    for (let j = 0; j < width; j++) weights[j] += step * (gradient[j] / divisor - penalty * weights[j]);
  }
  const standardized = rows.map(row => row.x.map((value, j) => (value - center[j]) / scale[j]));
  const groups = new Map();
  rows.forEach((row, index) => {
    if (!groups.has(row.week)) groups.set(row.week, { positives: [], negatives: [] });
    groups.get(row.week)[row.y ? 'positives' : 'negatives'].push(index);
  });
  for (let epoch = 0; epoch < 140; epoch++) {
    const scores = standardized.map(vector => vector.reduce((sum, value, j) => sum + value * weights[j], 0));
    const gradient = Array(width).fill(0);
    let pairCount = 0;
    for (const group of groups.values()) {
      const hardNegatives = [...group.negatives].sort((a, b) => scores[b] - scores[a] || rows[a].order - rows[b].order).slice(0, 16);
      for (const positive of group.positives) for (const negative of hardNegatives) {
        const difference = scores[positive] - scores[negative];
        const pairError = difference > 30 ? 0 : difference < -30 ? 1 : 1 / (1 + Math.exp(difference));
        for (let j = 0; j < width; j++) gradient[j] += pairError * (standardized[positive][j] - standardized[negative][j]);
        pairCount++;
      }
    }
    const step = 0.035 * (1 - 0.45 * epoch / 140);
    for (let j = 0; j < width; j++) weights[j] += step * (gradient[j] / Math.max(1, pairCount) - 0.035 * weights[j]);
  }
  return { center, scale, weights, bias: 0, positive_weight: positiveWeight, objective: 'within-week-hard-negative-pairwise' };
}

function discountedScore(picks, truth) {
  if (picks.length === 0) return truth.length === 0 ? 1 : 0;
  const idealCount = Math.max(picks.length, Math.min(truth.length, 10));
  let ideal = 0;
  for (let index = 0; index < idealCount; index++) ideal += 1 / Math.log2(index + 2);
  let earned = 0;
  picks.forEach((item, index) => { if (truth.includes(item.id)) earned += 1 / Math.log2(index + 2); });
  return earned / ideal;
}

const heldOut = cases.map((held, index) => {
  const trainingRows = cases.filter((_, i) => i !== index).flatMap(item => item.rows);
  const model = fit(trainingRows);
  const predictions = held.rows.map(row => ({ id: row.id, order: row.order, score: scoreVector(model, row.x) }));
  return { id: held.id, context: held.context, truth: held.truth, predictions };
});

for (const week of heldOut) week.predictions.sort((a, b) => b.score - a.score || a.order - b.order);
const zeroFloors = [-0.12, -0.10, -0.09];
const quietCeilings = [-0.02, -0.005, 0.01];
const viralFloors = [0.08, 0.12, 0.16];
let selection = null;
for (const zeroFloor of zeroFloors) for (const quietCeiling of quietCeilings) for (const viralFloor of viralFloors) {
  if (quietCeiling <= zeroFloor || viralFloor <= quietCeiling) continue;
  const category = week => week.context[0] < zeroFloor ? 'zero'
    : week.context[0] < quietCeiling ? 'quiet'
      : week.context[0] >= viralFloor ? 'viral' : 'normal';
  const counts = { quiet: 0, normal: 0, viral: 0 };
  for (const label of ['quiet', 'normal', 'viral']) {
    const group = heldOut.filter(week => category(week) === label);
    let best = null;
    for (let count = 0; count <= 10; count++) {
      const scores = group.map(week => discountedScore(week.predictions.slice(0, count), week.truth));
      const passed = scores.filter(score => score >= 0.4 - 1e-9).length;
      const total = scores.reduce((sum, score) => sum + score, 0);
      const objective = passed + total * 0.5 / heldOut.length;
      if (!best || objective > best.objective || (objective === best.objective && count < best.count)) {
        best = { count, objective };
      }
    }
    counts[label] = best.count;
  }
  const scores = heldOut.map(week => {
    const kind = category(week);
    const picks = kind === 'zero' ? [] : week.predictions.slice(0, counts[kind]);
    return discountedScore(picks, week.truth);
  });
  const passed = scores.filter(score => score >= 0.4 - 1e-9).length;
  const meanScore = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const objective = passed + meanScore * 0.5;
  if (!selection || objective > selection.objective ||
      (objective === selection.objective && counts.quiet + counts.normal + counts.viral < selection.counts.quiet + selection.counts.normal + selection.counts.viral)) {
    selection = { zero_floor: zeroFloor, quiet_ceiling: quietCeiling, viral_floor: viralFloor, counts, passed, mean_score: meanScore, scores, objective };
  }
}

const model = { format: 'radar-logistic/v1', ...selection,
  classifier: fit(cases.flatMap(item => item.rows)) };
writeFileSync(new URL('./model.json', import.meta.url), JSON.stringify(model) + '\n');
const report = {
  method: 'Leave-one-week-out logistic ranking fit; features computed from numerical snapshot fields only.',
  data: { practice_weeks: cases.length, eligible_game_rows: cases.reduce((sum, item) => sum + item.rows.length, 0), positive_examples: cases.reduce((sum, item) => sum + item.truth.length, 0) },
  selection,
  weeks: heldOut.map((week, index) => ({ id: week.id, breakouts: week.truth.length, context_growth: week.context[0], held_out_score: selection.scores[index] }))
};
writeFileSync(new URL('./training-report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
