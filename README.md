# Roblox Breakout Radar

A deterministic, offline Node.js entry for make.fun's Undervisited Radar program/v1 competition.

Run with Node.js 22.18 or later:

    node main.ts

By default, the entry reads each `.in` file in `/input` and writes the corresponding `.out` file to `/output`. Set `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` to override those directories for local runs. Each answer is JSON with a `ranked` array containing at most ten distinct game IDs whose recorded visits are below 25,000.

## Forecasting

The model combines within-game visit level and recent log-growth patterns with favorite conversion, session duration, release age, volatility and a platform-trend context calculated from established games in the same snapshot. Names, creator names, IDs and snapshot dates do not affect predictions; exact score ties retain input order. Inference reads only files in its own repository and the supplied input; it uses no network, clock, or random-number generator.

`features.mjs` defines the shared measurements. `train.mjs` initializes a regularized logistic model and refines its weights with within-week hard-negative pairwise ranking, using the 12 practice inputs and their public breakout labels. It writes `model.json` and `training-report.json`. Reproduce it with:

    node train.mjs /path/to/current-kit

The training script performs leave-one-week-out checks, then tunes regime boundaries and the number of picks per regime against those held-out weeks. That selection is based on the same twelve weeks, so these cross-validation scores are tuning results, not an independent estimate of final performance. The official public checker results are reported separately by `check.mjs`.

## Validation

Run the official current-kit checker on every public example with:

    node check.mjs /path/to/current-kit

`test.mjs` exercises directory overrides, repeated-run byte stability, the eligibility boundary, empty input, unique IDs and the ten-pick limit. The public practice snapshots are the only labeled data used. The selected leave-one-week-out configuration passed 11/12 practice-week bars; because the configuration itself was tuned on those same folds, that is not an independent estimate. The official checker currently passes 12/13 public cases (the sponsor example plus 11 of 12 practice cases); the miss is p01. The practice set is small, and late-growing games cannot be identified reliably from a snapshot alone. Passing dev cases is not a guarantee of hidden-test performance or recording eligibility.

The repository's existing `.makefun/owner.json` and `LICENSE` are retained unchanged. MIT license.
