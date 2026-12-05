#!/usr/bin/env python3
"""Train the compact public-data forecaster used by main.ts.

The input is the competition kit's public examples directory.  Each practice
snapshot is a grouped validation unit; the final fit uses all twelve weeks.
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

WINDOWS = (1, 2, 3, 5, 7, 10, 14)


def finite(value):
    return float(value) if math.isfinite(float(value)) else 0.0


def mean(values):
    return float(sum(values) / len(values)) if values else 0.0


def median(values):
    return float(np.median(values)) if values else 0.0


def slope(values):
    if len(values) < 2:
        return 0.0
    x = np.arange(len(values), dtype=float)
    y = np.log1p(np.asarray(values, dtype=float))
    xm = float(x.mean())
    ym = float(y.mean())
    den = float(np.sum((x - xm) ** 2))
    return float(np.sum((x - xm) * (y - ym)) / den) if den else 0.0


def active_slope(values):
    active = [v for v in values if v > 0]
    return slope(active) if len(active) >= 2 else 0.0


def robust_pair_slope(values):
    logs = np.log1p(np.asarray(values, dtype=float))
    pairs = []
    for i in range(len(values)):
        for j in range(i + 3, len(values)):
            pairs.append(float((logs[j] - logs[i]) / (j - i)))
    return median(pairs)


def context(snapshot):
    ratios = []
    slopes = []
    for game in snapshot.get("games", []):
        if int(game.get("visits", 0)) >= 25000 and int(game.get("days_since_release", 0)) >= 30:
            daily = [max(0.0, float(x)) for x in game.get("daily_visits", [])]
            if daily:
                first = mean(daily[:7])
                last = mean(daily[-7:])
                ratios.append(math.log((last + 3.0) / (first + 3.0)))
                slopes.append(slope(daily))
    return (median(ratios), median(slopes), mean(ratios))


def feature_names():
    names = ["log_visits", "log_favorites", "log_age", "favorite_rate", "session"]
    names += [f"log_mean_{w}" for w in WINDOWS]
    names += ["slope_all", "slope_recent7", "slope_active", "last_mean_growth", "last3_prev4_growth",
              "peak_mean", "log_variance", "nonzero_fraction", "last7_first7_growth", "robust_pair_slope",
              "log_median_recent7", "log_15day_recent_volume", "recent_volume_ratio", "forecast_total",
              "market_growth", "market_slope", "market_mean_growth", "growth_market_interaction",
              "log_visits_market_interaction", "favorite_market_interaction"]
    return names


def features(game, market):
    visits = max(0.0, float(game.get("visits", 0)))
    favorites = max(0.0, float(game.get("favorites", 0)))
    age = max(1.0, float(game.get("days_since_release", 1)))
    session = max(0.0, float(game.get("avg_session_min", 0)))
    daily = [max(0.0, float(x)) for x in game.get("daily_visits", [])]
    if not daily:
        daily = [0.0]
    recent7 = daily[-7:]
    first7 = daily[:7]
    vals = [
        math.log1p(visits), math.log1p(favorites), math.log1p(age),
        favorites / max(1.0, visits), session,
    ]
    for w in WINDOWS:
        vals.append(math.log1p(mean(daily[-min(w, len(daily)):]) * 1.0))
    all_slope = slope(daily)
    recent_slope = slope(recent7)
    active = active_slope(daily)
    last = mean(daily[-1:])
    prior3 = mean(daily[-4:-1])
    last3 = mean(daily[-3:])
    prev4 = mean(daily[-7:-3])
    peak = max(daily)
    overall = mean(daily)
    logs = np.log1p(np.asarray(daily, dtype=float))
    recent_growth = math.log((last + 1.0) / (prior3 + 1.0))
    last3_growth = math.log((last3 + 1.0) / (prev4 + 1.0))
    first_mean = mean(first7)
    recent_mean = mean(recent7)
    capped_slope = max(-0.08, min(0.08, recent_slope))
    smooth_forecast = visits + 30.0 * recent_mean * math.exp(capped_slope * 15.0)
    vals += [
        all_slope, recent_slope, active, recent_growth, last3_growth,
        math.log((peak + 1.0) / (overall + 1.0)),
        float(np.var(logs)), sum(1 for x in daily if x > 0) / len(daily),
        math.log((recent_mean + 3.0) / (first_mean + 3.0)), robust_pair_slope(daily),
        math.log1p(median(recent7)), math.log1p(median(recent7) * 15.0),
        math.log((recent_mean + 1.0) / (overall + 1.0)), math.log1p(max(0.0, smooth_forecast)),
    ]
    mg, ms, mm = market
    vals += [mg, ms, mm, recent_growth * mg, math.log1p(visits) * mg, (favorites / max(1.0, visits)) * mg]
    return [finite(x) for x in vals]


def dataset(kit):
    inputs = sorted((kit / "examples" / "input").glob("p*.in"))
    rows = []
    groups = []
    for group, path in enumerate(inputs):
        snapshot = json.loads(path.read_text())
        reference = json.loads((kit / "examples" / "reference" / f"{path.stem}.out").read_text())
        outcomes = reference["outcomes"]
        market = context(snapshot)
        for game in snapshot["games"]:
            current = float(game.get("visits", 0))
            outcome = float(outcomes[str(game["id"])])
            rows.append((features(game, market), math.log(max(1.0, outcome - current))))
            groups.append(group)
    x = np.asarray([r[0] for r in rows], dtype=float)
    y = np.asarray([r[1] for r in rows], dtype=float)
    return x, y, np.asarray(groups, dtype=int)


def fit(x, y):
    return HistGradientBoostingRegressor(
        max_iter=24, max_leaf_nodes=7, learning_rate=0.15,
        min_samples_leaf=25, l2_regularization=3, random_state=7,
        early_stopping=False,
    ).fit(x, y)


def export_model(model, out, feature_list):
    trees = []
    for predictors in model._predictors:
        tree = predictors[0]
        nodes = []
        for node in tree.nodes:
            if int(node["is_leaf"]):
                nodes.append({"f": -1, "v": float(node["value"])})
            else:
                nodes.append({"f": int(node["feature_idx"]), "t": float(node["num_threshold"]),
                              "l": int(node["left"].item()), "r": int(node["right"].item()),
                              "v": float(node["value"])})
        trees.append({"nodes": nodes})
    baseline = float(model._baseline_prediction[0, 0])
    payload = {
        "feature_names": feature_list,
        "baseline": baseline,
        "learning_rate": float(model.learning_rate),
        "trees": trees,
    }
    out.write_text(json.dumps(payload, separators=(",", ":")) + "\n")


def validation(x, y, groups):
    lines = []
    preds = np.zeros_like(y)
    for group in sorted(set(groups.tolist())):
        train = groups != group
        test = groups == group
        model = fit(x[train], y[train])
        preds[test] = model.predict(x[test])
        lines.append({"week": int(group + 1), "n": int(test.sum()),
                      "rmse": float(np.sqrt(np.mean((preds[test] - y[test]) ** 2)))})
    lines.append({"mean_rmse": float(np.sqrt(np.mean((preds - y) ** 2))), "weeks": len(lines)})
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kit", type=Path, required=True)
    ap.add_argument("--model", type=Path, required=True)
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()
    x, y, groups = dataset(args.kit)
    report = {"rows": int(len(y)), "features": int(x.shape[1]), "feature_names": feature_names(),
              "validation": validation(x, y, groups)}
    model = fit(x, y)
    args.model.parent.mkdir(parents=True, exist_ok=True)
    export_model(model, args.model, feature_names())
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
