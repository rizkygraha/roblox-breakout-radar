import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const model = JSON.parse(readFileSync(new URL("./model.json", import.meta.url), "utf8"));
const WINDOWS = [1, 2, 3, 5, 7, 10, 14];

function mean(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}
function median(values) {
  if (!values.length) return 0;
  const a = values.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function slope(values) {
  if (values.length < 2) return 0;
  const logs = values.map((x) => Math.log1p(x));
  const xm = (values.length - 1) / 2;
  const ym = mean(logs);
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i += 1) {
    num += (i - xm) * (logs[i] - ym);
    den += (i - xm) * (i - xm);
  }
  return den ? num / den : 0;
}
function activeSlope(values) {
  const active = values.filter((x) => x > 0);
  return active.length >= 2 ? slope(active) : 0;
}
function robustPairSlope(values) {
  const logs = values.map((x) => Math.log1p(x));
  const pairs = [];
  for (let i = 0; i < values.length; i += 1) {
    for (let j = i + 3; j < values.length; j += 1) pairs.push((logs[j] - logs[i]) / (j - i));
  }
  return median(pairs);
}
function marketContext(snapshot) {
  const ratios = [];
  const slopes = [];
  for (const game of snapshot.games || []) {
    if (Number(game.visits) >= 25000 && Number(game.days_since_release) >= 30) {
      const daily = (game.daily_visits || []).map((x) => Math.max(0, Number(x)));
      if (daily.length) {
        ratios.push(Math.log((mean(daily.slice(-7)) + 3) / (mean(daily.slice(0, 7)) + 3)));
        slopes.push(slope(daily));
      }
    }
  }
  // The ratio above is last/first, written this way to keep the operation explicit.
  const growth = ratios.map((x) => x);
  return [median(growth), median(slopes), mean(growth)];
}
function features(game, market) {
  const visits = Math.max(0, Number(game.visits || 0));
  const favorites = Math.max(0, Number(game.favorites || 0));
  const age = Math.max(1, Number(game.days_since_release || 1));
  const session = Math.max(0, Number(game.avg_session_min || 0));
  let daily = (game.daily_visits || []).map((x) => Math.max(0, Number(x)));
  if (!daily.length) daily = [0];
  const recent7 = daily.slice(-7);
  const first7 = daily.slice(0, 7);
  const values = [Math.log1p(visits), Math.log1p(favorites), Math.log1p(age),
    favorites / Math.max(1, visits), session];
  for (const w of WINDOWS) values.push(Math.log1p(mean(daily.slice(-Math.min(w, daily.length)))));
  const allSlope = slope(daily);
  const recentSlope = slope(recent7);
  const active = activeSlope(daily);
  const last = mean(daily.slice(-1));
  const prior3 = mean(daily.slice(-4, -1));
  const last3 = mean(daily.slice(-3));
  const prev4 = mean(daily.slice(-7, -3));
  const peak = Math.max(...daily);
  const overall = mean(daily);
  const logs = daily.map((x) => Math.log1p(x));
  const recentGrowth = Math.log((last + 1) / (prior3 + 1));
  const last3Growth = Math.log((last3 + 1) / (prev4 + 1));
  const firstMean = mean(first7);
  const recentMean = mean(recent7);
  const cappedSlope = Math.max(-0.08, Math.min(0.08, recentSlope));
  const smoothForecast = visits + 30 * recentMean * Math.exp(cappedSlope * 15);
  const varianceMean = mean(logs);
  const variance = mean(logs.map((x) => (x - varianceMean) ** 2));
  values.push(allSlope, recentSlope, active, recentGrowth, last3Growth,
    Math.log((peak + 1) / (overall + 1)), variance, daily.filter((x) => x > 0).length / daily.length,
    Math.log((recentMean + 3) / (firstMean + 3)), robustPairSlope(daily), Math.log1p(median(recent7)),
    Math.log1p(median(recent7) * 15), Math.log((recentMean + 1) / (overall + 1)), Math.log1p(Math.max(0, smoothForecast)));
  const [marketGrowth, marketSlope, marketMean] = market;
  values.push(marketGrowth, marketSlope, marketMean, recentGrowth * marketGrowth,
    Math.log1p(visits) * marketGrowth, (favorites / Math.max(1, visits)) * marketGrowth);
  return values.map((x) => Number.isFinite(x) ? x : 0);
}
function predict(values) {
  let answer = Number(model.baseline);
  for (const tree of model.trees) {
    let index = 0;
    while (tree.nodes[index].f >= 0) {
      const node = tree.nodes[index];
      index = values[node.f] <= node.t ? node.l : node.r;
    }
    // sklearn stores the learning-rate-scaled leaf value in each predictor.
    answer += Number(tree.nodes[index].v);
  }
  return answer;
}
function pickCount(marketGrowth) {
  if (marketGrowth < -0.11) return 0;
  if (marketGrowth < -0.005) return 3;
  if (marketGrowth >= 0.08) return 10;
  return 6;
}
function rank(snapshot) {
  const market = marketContext(snapshot);
  const count = pickCount(market[0]);
  if (!count) return [];
  const eligible = [];
  (snapshot.games || []).forEach((game, index) => {
    if (Number(game.visits) < 25000) {
      const predicted = Math.max(-20, Math.min(20, predict(features(game, market))));
      eligible.push({ id: String(game.id), score: Number(game.visits) + Math.exp(predicted), index });
    }
  });
  eligible.sort((a, b) => (b.score - a.score) || (a.index - b.index));
  return eligible.slice(0, Math.min(count, 10)).map((x) => x.id);
}

mkdirSync(outputDir, { recursive: true });
for (const name of readdirSync(inputDir).filter((x) => x.endsWith(".in")).sort()) {
  const snapshot = JSON.parse(readFileSync(join(inputDir, name), "utf8"));
  writeFileSync(join(outputDir, name.slice(0, -3) + ".out"), JSON.stringify({ ranked: rank(snapshot) }));
}
