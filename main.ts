import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type Game = {
  id: string; visits: number; favorites: number; avg_session_min: number;
  days_since_release: number; daily_visits: number[];
};
type Snapshot = { games: Game[] };
type Tree = { left: number[]; right: number[]; feature: number[]; threshold: number[]; value: number[] };
type Model = { intercept: number; rate: number; trees: Tree[]; cutoff: number; emptyDrift: number };

const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
const clip = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
function median(a: number[]): number {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2 : 0;
}
function slope(y: number[]): number {
  const xbar = (y.length - 1) / 2;
  let numerator = 0, denominator = 0;
  y.forEach((v, i) => { numerator += (i - xbar) * v; denominator += (i - xbar) ** 2; });
  return denominator ? numerator / denominator : 0;
}
function history(g: Game): number[] {
  return g.daily_visits.slice(-Math.max(1, Math.min(g.days_since_release, g.daily_visits.length)));
}
export function platformDrift(games: Game[]): number {
  const mature = games.filter(g => g.visits >= 25000 && g.days_since_release > 30);
  return median(mature.map(g => slope(history(g).map(Math.log1p))));
}

// Identifiers and descriptive strings are deliberately absent from the feature vector.
export function features(g: Game, drift: number): number[] {
  const d = history(g), n = d.length, y = d.map(Math.log1p);
  const recent = mean(d.slice(-3)), previous = mean(d.slice(-7, -3));
  const full = slope(y), last = slope(y.slice(-7)), prior = slope(y.slice(0, Math.max(2, n - 3)));
  const pairs: number[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) pairs.push((y[j] - y[i]) / (j - i));
  const robust = median(pairs), residual = y.map((v, i) => v - mean(y) - full * (i - (n - 1) / 2));
  const growth = clip(robust, -0.15, 0.3), favorite = g.favorites / Math.max(1, g.visits);
  const jumps = y.slice(1).map((v, i) => v - y[i]);
  return [
    Math.log1p(recent), Math.log1p(g.visits), Math.log1p(g.days_since_release), n / 14,
    favorite * 10, g.avg_session_min / 20, full * 10, robust * 10, last * 10, prior * 10,
    Math.sqrt(mean(residual.map(v => v * v))), Math.max(0, ...jumps),
    Math.log((recent + 1) / (median(d) + 1)), Math.log((d[n - 1] + 1) / (recent + 1)),
    drift * 100, Math.max(0, drift) * 100, Math.min(0, drift) * 100,
    Math.log1p(g.visits + recent * 30 * Math.exp(clip(robust * 12, -3, 5))) - Math.log(100000),
    growth * favorite * 100, growth * g.avg_session_min / 2, Math.min(1, n / 7) * growth * 10,
    Math.max(0, 7 - n) / 7, Math.log((recent + 1) / (previous + 1)),
    Math.log((recent + 1) / (Math.max(...d) + 1)), (last - prior) * 10,
  ];
}
function estimate(values: number[], model: Model): number {
  // The training implementation evaluates split features as IEEE float32.
  const x = values.map(Math.fround);
  let score = model.intercept;
  for (const t of model.trees) {
    let node = 0;
    while (t.left[node] >= 0) node = x[t.feature[node]] <= t.threshold[node] ? t.left[node] : t.right[node];
    score += model.rate * t.value[node];
  }
  return score;
}
export function rank(snapshot: Snapshot, model: Model): string[] {
  const drift = platformDrift(snapshot.games);
  if (drift < model.emptyDrift) return [];
  const candidates = snapshot.games.filter(g => g.visits < 25000).map((g, index) => {
    const score = estimate(features(g, drift), model);
    return { id: g.id, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates.filter(g => g.score >= model.cutoff).slice(0, 10).map(g => g.id);
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const modelPath = join(here, 'model.json');
  const model: Model = JSON.parse(readFileSync(modelPath, 'utf8'));
  mkdirSync(output, { recursive: true });
  for (const name of readdirSync(input).filter(n => n.endsWith('.in')).sort()) {
    const snapshot: Snapshot = JSON.parse(readFileSync(join(input, name), 'utf8'));
    writeFileSync(join(output, name.slice(0, -3) + '.out'), JSON.stringify({ ranked: rank(snapshot, model) }) + '\n');
  }
}
