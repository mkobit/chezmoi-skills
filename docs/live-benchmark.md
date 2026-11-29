# Evaluation strategy and local harness runner

The checked-in JSON files under `tests/evals/` are the evaluation corpus source of truth; see [the eval corpus guide](eval-corpus.md) for adding or promoting cases.

Raw harness transcripts, shim logs, and run summaries under `eval_results/` are gitignored, disposable local artifacts.

## Evaluation lanes

This project keeps continuous integration credential-free and runs live agent evaluations on demand through local coding harnesses.

| Lane | Cadence | Measurement | Status |
| --- | --- | --- | --- |
| Static CI validation | Every pull request | Markdown, spelling, formatting, typecheck, skill manifests, corpus schema (`validate:evals`), contract checks (`validate:contracts`), and unit tests (`bun test`) | Active in GitHub Actions |
| Local harness smoke run | On demand after skill or corpus edits | Skill discovery, reference reads, mocked `chezmoi` command invocations, and answer quality via `codex` or `agy` | Active via `bun run eval:live --smoke` |
| Targeted or full local harness run | Before major releases or targeted skill refactors | Filtered or full corpus execution against `codex` or `agy` with baseline comparison | Active via `bun run eval:live` |

Do not automate personal `codex` or `agy` allowances in scheduled jobs, background daemons, or CI workflows.

## Running local harness evaluations

Run evaluations inside an isolated sandbox such as `.sbx/` ([sbxenv.yaml](../.sbx/sbxenv.yaml)) when possible.

The runner isolates each case in a temporary `/tmp/chezmoi-evals-<run_id>/cases/<case_id>/` workspace with `skills/` copied to `.agents/skills/`, overridden `HOME`/`XDG_*`/`CHEZMOI_*` environment variables, and a `PATH`-shimmed `chezmoi` binary.

```sh
# Preview matched cases without invoking a harness
bun run eval:live --smoke --dry-run

# Run smoke cases with codex (default) or agy
bun run eval:live --smoke
bun run eval:live --harness agy --smoke

# Filter by skill or case ID
bun run eval:live --skill chezmoi-templating
bun run eval:live --case TC-CLI-CMD-001

# Compare against a prior summary.json
bun run eval:live --smoke --baseline eval_results/runs/<timestamp>/summary.json

# Record an aggregate run entry to tests/evals/history.jsonl
bun run eval:live --smoke --record-history

# Run post-hoc LLM-as-a-judge grading after completion
bun run eval:live --smoke --judge

# Include multi-turn simulation cases in a run
bun run eval:live --include-multi-turn
```

Each run writes `summary.json` (`schema_version: "1"`) and per-case logs under `eval_results/runs/<timestamp>/`.

## Post-hoc judge and multi-turn simulation

Use `eval:live:judge` (`scripts/evals/cli.ts judge`) to run post-hoc LLM-as-a-judge rubric grading on a saved run or calibrate against golden fixtures:

```sh
# Grade a saved run directory
bun run eval:live:judge --run eval_results/runs/<timestamp>

# Grade only cases that passed deterministic T2 checks, with 3-run majority voting
bun run eval:live:judge --run eval_results/runs/<timestamp> --only-passed --judge-runs 3

# Calibrate the judge against golden fixture verdicts
bun run eval:live:judge --calibrate
```

Supported `eval:live:judge` flags include `--run <dir>`, `--judge-harness <name>`, `--judge-model <model>`, `--rubric <file>`, `--skill <skill>`, `--case <id>`, `--only-passed`, `--judge-runs <n>` (`1` or `3`), `--max-cases <n>`, `--timeout <ms>`, `--calibrate`, `--calibration-file <path>`, `--dry-run`, and `--keep-workdir`.

Use `eval:live:simulate` (`scripts/evals/cli.ts simulate`) to run multi-turn simulated user evaluations:

```sh
# Preview matched multi-turn simulation cases
bun run eval:live:simulate --dry-run

# Run multi-turn simulations and follow with post-hoc judge grading
bun run eval:live:simulate --harness codex --sim-harness codex --judge
```

Supported `eval:live:simulate` flags include `--harness <name>`, `--sim-harness <name>`, `--sim-model <model>`, `--skill <skill>`, `--case <id>`, `--max-turns <n>` (clamped to `2..8`), `--timeout <ms>`, `--case-timeout <ms>`, `--judge`, `--judge-harness <name>`, `--judge-model <model>`, `--judge-runs <n>`, `--judge-timeout <ms>`, `--dry-run`, and `--keep-workdir`.

Pass `--judge` (with optional `--judge-harness`, `--judge-model`, `--judge-runs`, and `--judge-timeout`) or `--include-multi-turn` directly to `eval:live` to combine these steps in a single run.

## Longitudinal eval history

Pass `--record-history` on a `full` or `--smoke` run to append a single aggregate JSONL entry to `tests/evals/history.jsonl` (override the path with `--history-file <path>`).

* **Guardrails**: `--record-history` rejects `--skill`, `--case`, and `--origin` filters (exit code `2`), requires a valid git commit SHA, skips writing on `--dry-run` or `aborted_early` runs, and warns on dirty working trees while still recording completed failing suites.
* **Deduplication**: `record_id` hashes commit SHA, dirty state, harness/model identity, `skill_source_sha256`, `corpus_sha256`, `run_scope`, and optional judge identity; duplicate entries are skipped.
* **Validation**: `bun run validate:evals` validates every non-empty line in `tests/evals/history.jsonl` against `HistoryRecordSchema` and rejects duplicate `record_id` entries when the file exists.

## Baseline comparisons and drift warnings

Passing `--baseline <summary.json>` compares the current run against a prior `summary.json` and reports:

* `new_failures`: Cases that failed in the current run after passing in the baseline (or newly added failing cases).
* `new_passes`: Cases that passed in the current run after failing in the baseline.
* `unchanged_failures`: Cases that failed in both the baseline and the current run.

The runner warns when `corpus_sha256`, `harness_name`, or `harness_version` differs between the current run and the baseline.

## Corpus and failure review

Review every failed assertion using the per-case `codex-events.jsonl` or `agy-events.jsonl`, `shim.jsonl`, and `summary.json` artifacts.

Classify each failure as a corpus defect, assertion defect, skill defect, harness behavior change, or infrastructure error before editing expectations.

Do not weaken corpus assertions merely to make an observed output pass; update expectations only when equivalent valid syntax (such as `--exclude=scripts` vs. `--exclude scripts`) or skill guidance justifies it.
