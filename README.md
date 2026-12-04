# Roblox Breakout Radar

An offline Node.js 22 forecaster for [make.fun's Undervisited Radar](https://make.fun/c/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4).

## Run

```sh
node main.ts
# Optional process-driver paths:
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

The default directories are `/input` and `/output`. Each `name.in` snapshot produces `name.out`, containing `{"ranked":[...]}`. Picks are unique, strictly below 25,000 visits, and capped at ten. Output can be empty. The entry uses only local shipped source/model files and input snapshots, with no dependencies, network, time-based decisions or random draws.

## Forecast

The 25 numeric features describe recent demand, log-linear growth, acceleration, volatility, favorite conversion, engagement, release age and platform conditions. Established games estimate the week's platform trend. Names, creators, IDs and dates are not model inputs; IDs only break exact ranking ties. A shortened-history fallback handles the brief's seven-day format using capped growth extrapolation rather than a stored example answer.

Two deterministic, shallow histogram-boosted models estimate log final visits and breakout confidence. The ranking blends their outputs and abstains below a confidence threshold. Quiet and zero-breakout weeks therefore do not automatically receive ten picks.

## Reproduce training

```sh
node train.mjs /path/to/current-kit
node test.mjs
node check.mjs /path/to/current-kit
```

`train.mjs` reads the **12 public practice snapshots and their official outcomes**, computes features through the same `features.mjs` used by the entry, and writes `model.json` and `training-report.json`. No external model or another solution is imported. Tree fitting, split candidates, iteration count and tie order are deterministic. The shipped model was generated from this source during the recorded build.

Training uses leave-one-week-out predictions to select one blend and threshold, then fits the final model on all twelve weeks. The selected cross-validation setting passes 11/12 practice weeks at the public 0.4 bar; its per-week scores are in the report. Because this same cross-validation chooses the settings, it is not an independent final evaluation.

## Validation and limitations

The initial momentum-only baseline passed 1/13 public cases. After the recorded model-based revision, the official per-case checker passes 13/13, including all three empty weeks. Node.js 22.23.5 was exercised directly. Public practice cases are training data, not evidence of perfect hidden performance: the final hidden snapshots are unseen, use different bars, and include unpredictable late growers. Final acceptance also depends on the separately sealed live recording and the server's authorship checks; a local grade without a recording does not establish prize eligibility.

`test.mjs` checks environment-directory handling, the 25,000-visit boundary, short histories, abstention on empty input, stable score ties, deduplication, the ten-ID cap and repeated output bytes. `check.mjs` invokes the kit's official checker against every public example.

MIT licensed; existing ownership proof and LICENSE are preserved.
