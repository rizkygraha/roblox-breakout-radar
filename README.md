Undervisited Radar

This is an offline Node entry for the public-data forecasting competition. main.ts reads every .in file from MAKEFUN_INPUT_DIR (default /input) and writes the matching .out file under MAKEFUN_OUTPUT_DIR (default /output). It emits at most ten distinct eligible ids and never uses network access.

Model

train.py is the reproducible fitting source. It reads only the official kit's twelve public practice snapshots and their labeled outcomes. It trains HistGradientBoostingRegressor with max_iter=24, max_leaf_nodes=7, learning_rate=0.15, min_samples_leaf=25, l2_regularization=3, random_state=7, and early_stopping=False. The target is log(max(1, outcome_visits_after_30_days - current_visits)); established games are included in training.

Features are numerical history and context only: log visits/favorites/age, favorite rate, session length, trailing daily means, slopes, active-history slope, growth ratios, peak and variance, nonzero fraction, robust pairwise slopes, recent volume extrapolation, a capped smooth forecast, and established-market growth context. Names, ids, creators, dates, and filenames are not features. The same ordered feature calculations are implemented in train.py and main.ts. model.json is the compact text export of the fitted logical trees and is traversed without third-party runtime dependencies.

Selection uses current visits plus exp(predicted future-increment log), with the public market policy: no picks below -0.11 growth, three below -0.005, ten at or above 0.08, otherwise six. Empty eligible sets produce an empty list.

Validation

A leave-one-public-week-out validation was run before the full fit: 3,608 labeled rows, 32 features, mean log-target RMSE 0.6179738905 across 12 held-out weeks (individual week RMSE ranged from 0.4524959824 to 0.8771162990). These are tuned public validation results, not an independent hidden-performance guarantee.

Reproduce the fit (with the competition's public kit and the supplied tooling):

PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/root/bounty/radar-research/vendor /usr/bin/python3 train.py --kit /path/to/official-kit --model model.json --report /path/to/validation.json

The repository intentionally contains no dependency installation step, cache, bytecode, test output, or external dataset.
