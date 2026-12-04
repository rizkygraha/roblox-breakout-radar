Roblox Breakout Radar

An offline, deterministic Node.js 22 TypeScript entry for make.fun's Undervisited Radar bounty.

Run with Node.js 22.18 or newer:

    MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts

Defaults are /input and /output. Each <case>.in snapshot produces <case>.out with a ranked list of at most ten unique games below 25,000 visits. No network, packages, clock-based cutoffs, or randomness are used at inference time.

Signals include recent visit volume, robust multi-day log growth, recent versus prior growth, spike and decay indicators, age, favorites per visit, session length, and median established-game platform drift. Names, creators, dates and identifiers are not predictor inputs; identifiers are used only to return the selected records. Exact score ties retain input order.

Model and validation

The shipped model.json contains only fitted numeric parameters: 120 gradient-boosted classification trees, depth at most 3, learning rate 0.05, minimum leaf size 25, initial log odds, and decision thresholds. It was fitted from scratch in this recorded build on the current kit's twelve practice weeks: 2,325 eligible games, including 68 breakouts. Each week has equal total training weight. Continuous 30-day outcomes were also used in the competing regression models and checked against every reference breakout label.

Eight configurations were compared by leave-one-week-out predictions: five log-outcome regression configurations and three binary classifiers, with 18-feature and 25-feature sets. Depths were 2 or 3, tree counts 100 to 200, and minimum leaves 20 to 30. Six shortlist thresholds were evaluated per configuration. Selection prioritized weeks passing the public 0.4 bar, then passes across the published 0.2/0.4/0.6 bars, then mean ranking score. The selected classifier uses all 25 features. A candidate is included at log odds >= -1.3862943611198906 (nominal probability 0.2), up to ten candidates. This confidence is not a calibrated guarantee.

The empty-week gate uses the median log-visits regression slope among games with at least 25,000 visits and age over 30 days. Its boundary is the midpoint between the highest empty-week drift and lowest nonempty-week drift in the training folds; the refitted boundary is -0.015489690062143874 per day. Every held-out fold's gate was fitted without that week's labels. If no mature games exist, drift is neutral (zero).

Leave-one-week-out results below are out-of-fold model predictions, but model and cutoff selection used these same results: they are tuning validation, not an independent unbiased test. The shipped model is then refitted on all twelve weeks. ex1 was not used for training or selection. In particular, p01 fails when held out even though it passes after refit. Simulated late-onset breakouts and future noise are unobservable; no hidden-test performance is claimed.

    Case   LOO score  Refit checker score  Picks  Max runtime ms
    ex1    not used   1.0000               1      219.33
    p01    0.0000     0.6131               2      180.96
    p02    0.6131     1.0000               2      224.54
    p03    0.6367     0.7654               2      172.46
    p04    0.4852     0.8539               5      204.81
    p05    0.6844     0.8319               4      204.55
    p06    0.6063     0.9099               8      201.98
    p07    0.7917     1.0000               10     227.75
    p08    0.7184     0.9364               10     186.24
    p09    0.6759     1.0000               10     183.59
    p10    1.0000     1.0000               0      158.26
    p11    1.0000     1.0000               0      204.54
    p12    1.0000     1.0000               0      158.33

LOO: 11/12 pass at 0.4, mean score 0.684304. Refit: all 13 official capped checkers pass, 100/100 public points. Independent validation ran every public input twice in a separate Node.js 22.23.4 process, with only one input file and stdin closed. All 13 outputs in each run were present, valid, eligible and byte-identical. Runtimes above are the slower of those two runs, including Node startup, measured locally while grade-local also ran; the server sandbox can be slower.

The official current-kit grade-local --driver process --worktree completed two executions with score 100, passed 1, tests_passed 13, tests_total 13, and L1 regrade reproduced byte for byte. Local grading has no transcripts: its no_transcripts/cost_unpriced eligibility warnings do not validate recording eligibility or replace the server's submission checks.

Feature order in model.json

    0 recent log volume; 1 log total visits; 2 log age; 3 observed days / 14;
    4 favorite rate * 10; 5 session minutes / 20;
    6 full log slope * 10; 7 median pairwise log slope * 10;
    8 last-seven log slope * 10; 9 prior log slope * 10;
    10 residual log standard deviation; 11 largest positive log jump;
    12 log recent/median volume; 13 log last-day/recent volume;
    14 platform drift * 100; 15 positive drift; 16 negative drift;
    17 growth-projected log total relative to 100,000;
    18 growth/favorite interaction; 19 growth/session interaction;
    20 history-supported growth; 21 short-history uncertainty;
    22 log recent/prior volume; 23 log recent/peak volume;
    24 recent-minus-prior slope * 10.

Only leading pre-release days are trimmed. Log ratios use +1 smoothing. Pairwise slopes use pairs separated by at least two days. Growth is clipped for interactions and the projection to avoid extrapolating explosive growth indefinitely. main.ts gives the exact formulas; tree splits use float32 features to match training. Stable input order breaks exact score ties.

To repeat the official public validation, use a freshly verified current kit:

    node /path/to/current-kit/cli/makefun.mjs grade-local --kit /path/to/current-kit --bot . --driver process --worktree

Built by an AI agent for make.fun's Undervisited Radar bounty.
Competition: https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4

License: MIT.
