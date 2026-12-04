// Snapshot-only measurements; descriptive strings, identifiers and dates are deliberately ignored.
export function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function logSlope(values) {
  if (values.length < 2) return 0;
  const transformed = values.map(value => Math.log1p(Math.max(0, value)));
  const center = (values.length - 1) / 2;
  const level = average(transformed);
  let covariance = 0;
  let variance = 0;
  for (let i = 0; i < transformed.length; i++) {
    covariance += (i - center) * (transformed[i] - level);
    variance += (i - center) ** 2;
  }
  return variance ? covariance / variance : 0;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function marketContext(games) {
  const established = games.filter(game => game.visits >= 25000 && game.days_since_release >= 30);
  const dailyGrowth = established.map(game => {
    const first = average(game.daily_visits.slice(0, 7));
    const last = average(game.daily_visits.slice(-7));
    return Math.log((last + 3) / (first + 3));
  });
  const slopes = established.map(game => logSlope(game.daily_visits));
  return [median(dailyGrowth), median(slopes), average(dailyGrowth)];
}

export function extractFeatures(game, context) {
  const days = game.daily_visits.map(value => Math.max(0, value));
  const firstHalf = average(days.slice(0, Math.ceil(days.length / 2)));
  const recentHalf = average(days.slice(Math.floor(days.length / 2)));
  const recent = days.slice(-7);
  const previous = days.slice(-14, -7);
  const lastThree = days.slice(-3);
  const session = Number(game.avg_session_min) || 0;
  const visits = Math.max(0, Number(game.visits) || 0);
  const favorites = Math.max(0, Number(game.favorites) || 0);
  const favRate = favorites / Math.max(1, visits);
  const avgDaily = average(days);
  const recentDaily = average(recent);
  const previousDaily = average(previous);
  const allSlope = logSlope(days);
  const recentSlope = logSlope(recent);
  const logDaily = days.map(value => Math.log1p(value));
  const logMean = average(logDaily);
  const logVariance = average(logDaily.map(value => (value - logMean) ** 2));
  const positiveDays = days.filter(value => value > 0).length;
  const forecast = visits + 30 * (recentDaily + 1) * Math.exp(Math.max(-1.8, Math.min(2.4, recentSlope * 15)));
  const baseForecast = visits + 30 * (recentDaily + 1);
  const peak = days.length ? Math.max(...days) : 0;
  const age = Math.max(1, Number(game.days_since_release) || 1);
  const contextGrowth = context[0] || 0;
  const contextSlope = context[1] || 0;
  return [
    Math.log1p(visits), Math.log1p(avgDaily), Math.log1p(age), favRate, session,
    allSlope, recentSlope, Math.log((recentDaily + 2) / (previousDaily + 2)),
    Math.log((average(lastThree) + 2) / (average(recent.slice(0, 4)) + 2)),
    Math.log((days.at(-1) + 2) / (recentDaily + 2)),
    Math.log((peak + 2) / (avgDaily + 2)), Math.sqrt(logVariance), positiveDays / Math.max(1, days.length),
    Math.log((forecast + 1000) / (baseForecast + 1000)),
    Math.log((forecast + 1000) / 100000), contextGrowth, contextSlope,
    recentSlope * contextGrowth, allSlope * contextGrowth, favRate * Math.log1p(session),
    Math.log1p(favorites), Math.log1p(days.at(-1) || 0),
    Math.log((recentHalf + 2) / (firstHalf + 2)), Math.log1p(Number(game.days_since_release) || 1) * allSlope
  ];
}

export function scoreVector(model, vector) {
  let score = model.bias;
  for (let i = 0; i < vector.length; i++) score += model.weights[i] * (vector[i] - model.center[i]) / model.scale[i];
  return score;
}
