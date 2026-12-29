# Chezmoi agent skills

[![CI](https://github.com/mkobit/chezmoi-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/mkobit/chezmoi-skills/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/mkobit/chezmoi-skills)](https://github.com/mkobit/chezmoi-skills/releases)
[![CalVer](https://img.shields.io/badge/CalVer-YYYY.MMDD.N-blue)](#release-versions)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-compatible-blue)](https://agentskills.io/)
[![Plugin manifest](https://img.shields.io/badge/plugin%20manifest-Claude-blue)](https://docs.anthropic.com/en/docs/agents-and-tools/claude-code/overview)
[![chezmoi](https://img.shields.io/badge/chezmoi-tools-blue)](https://github.com/twpayne/chezmoi)
[![chezmoi docs baseline](https://img.shields.io/badge/chezmoi%20docs%20baseline-v2.74.2-blue)](https://github.com/twpayne/chezmoi/releases/tag/v2.74.2)

Agent skills for use with chezmoi.

These skills follow the [agent skills specification](https://agentskills.io/specification) and use progressive disclosure so agents load detailed references only when needed.

## Install

Each directory under [`skills/`](skills/) is a portable skill source with a `SKILL.md` entry point.

### Claude Code

Add the marketplace with `claude plugin marketplace add mkobit/chezmoi-skills`.

Install the plugin with `claude plugin install chezmoi@chezmoi-skills`.

### Codex

Add the marketplace with `codex plugin marketplace add mkobit/chezmoi-skills`.

Launch `codex`, run `/plugins`, and install Chezmoi from the marketplace UI.

### Cursor and other skill hosts

Copy or symlink the required directories from [`skills/`](skills/) into the host's documented skill-discovery location.

Cursor discovers project skills from `.agents/skills/` and `.cursor/skills/`, including nested directories.

AGY and other Agent Skills consumers require their own documented discovery or packaging steps.

## Skills by task

| Task | Skill |
| --- | --- |
| Look up or run `chezmoi` CLI subcommands | [`chezmoi-cli-commands`](skills/chezmoi-cli-commands/) |
| Configure `chezmoi` settings, data, tools, hooks, and git integration | [`chezmoi-configuration`](skills/chezmoi-configuration/) |
| Include external files, archives, and git repositories | [`chezmoi-externals`](skills/chezmoi-externals/) |
| Manage target file attributes, path mapping, and root control files | [`chezmoi-file-attributes`](skills/chezmoi-file-attributes/) |
| Bootstrap `chezmoi`, clone dotfiles, migrate, or run init scripts | [`chezmoi-init`](skills/chezmoi-init/) |
| Manage multi-machine dotfiles with conditionals and ignores | [`chezmoi-machine-config`](skills/chezmoi-machine-config/) |
| Manage `run_`, `run_once_`, `run_onchange_`, `run_before_`, and `run_after_` scripts | [`chezmoi-scripts`](skills/chezmoi-scripts/) |
| Integrate password managers and `age` or `gpg` encryption | [`chezmoi-secrets-management`](skills/chezmoi-secrets-management/) |
| Write Go templates, Sprig functions, shared fragments, and prompts | [`chezmoi-templating`](skills/chezmoi-templating/) |

## First-use check

Run a read-only prompt in your agent host to confirm skill discovery without changing files:

> Which `chezmoi` commands list changed files and show what would change? Answer without running commands or editing files.

The agent should load [`chezmoi-cli-commands`](skills/chezmoi-cli-commands/) and explain that `chezmoi status` lists changed files and `chezmoi diff` shows their changes.
It can also name `chezmoi apply --dry-run --verbose` to preview an apply.

If the host does not load the skill, check its discovery location:

- Verify that each copied or symlinked directory in the host's skill path (such as `.agents/skills/` or `.cursor/skills/`) contains `SKILL.md` directly inside a directory whose name matches the `name` field in frontmatter (for example, `.agents/skills/chezmoi-cli-commands/SKILL.md`).
- Confirm that symlinks resolve to readable files and are not broken.
- Restart or reload the host session so it re-indexes newly added skill directories.

## Compatibility status

The repository contains a Claude marketplace manifest at [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), a portable [Agent Plugins manifest](plugin.json), and a Codex compatibility manifest at [`.codex-plugin/plugin.json`](.codex-plugin/plugin.json).

| Host | Current status |
| --- | --- |
| Claude Code | Marketplace add (`mkobit/chezmoi-skills`), plugin install (`chezmoi@chezmoi-skills`), and discovery of all 9 skills verified in isolated state on Claude Code `2.1.327`; live prompt execution requires auth and was not run. |
| Codex | Marketplace add (`mkobit/chezmoi-skills`) and CLI plugin install (`codex plugin add chezmoi@chezmoi-skills`) verified in isolated state on `codex-cli 0.171.0` with all 9 skill directories cached; interactive `/plugins` UI and live prompt execution require auth and were not run. |
| Cursor | The skill layout now satisfies Cursor's documented `name`-to-directory requirement, but this package has not yet passed an end-to-end Cursor installation test. |
| AGY | Plugin validation (`agy plugin validate .`), remote install (`agy plugin install https://github.com/mkobit/chezmoi-skills`), and discovery of all 9 skills (`agy plugin list --json`) verified in isolated state on `agy 1.5.20`; live prompt execution requires auth and was not run. |
| Other Agent Skills consumers | The skills follow the open specification, but each host's discovery, packaging, and frontmatter requirements must be verified before claiming support. |

Do not treat the table as a support guarantee.

## Local development

To work in a Docker sandbox, follow the [fresh-clone setup](.sbx/README.md).

Install the pinned Bun version and project tools with `mise install`.

Install locked dependencies with `bun install --frozen-lockfile`.

Run the structural checks with `mise run validate`.

Run static eval contract checks with `mise run validate:contracts`.

Run unit tests with `mise run test`.

Run markdown, spelling, and formatting checks with `mise run lint`, and run TypeScript type checking with `mise run typecheck`.

Validate the eval corpus schema offline with `mise run validate:evals`; this path does not call models.

Run live model-calling evaluations against `codex` or `agy` with `mise run eval:live` (or `bun run eval:live`).

Credentialed evaluations are sparse, manual, and reviewed, and they are not routine continuous-integration or release checks.

See the [evaluation strategy and local harness runner](docs/live-benchmark.md) for running local `codex` or `agy` evaluations, tracking longitudinal history, and comparing against baseline summaries.

## Contributing and releases

Keep skill entry points concise and move detailed material into linked `references/` files. Follow the [progressive disclosure pattern](https://developers.googleblog.com/developers-guide-to-building-adk-agents-with-skills/).

Use conventional commits and semantic pull-request titles.

Use `feat` or `fix` for skill-content changes that should produce a release, and use `docs` only for repository documentation.

Open a pull request against `main` and wait for the required checks. When you squash merge, use the pull request title as the commit title so Release Please receives the intended commit type.

A push to `main` runs **Release Please** to open or update the rolling release pull request for the UTC date; manifest-changing pushes publish the merged release. Release Please decides whether commits qualify for a candidate.

### Release versions

Stable tags use [CalVer](https://calver.org/) in the form `YYYY.MMDD.N`:

- `YYYY` is the UTC year.
- `MMDD` is the UTC month and day, with no leading zero before the month.
- `N` is the release number for that UTC date. It starts at `1` and increments after each stable tag.

For example, `2027.105.2` is the second release on January 5, 2027. A retry uses the open stable release pull request's untagged version, even after UTC midnight.
Run the workflow manually with a release-candidate number to create `-rc.N`, or choose `dev` to publish a GitHub prerelease from the dispatched main commit as `YYYY.MMDD.N-dev.g<full-sha>`. Repeating the dev dispatch for the same commit reuses its tag.

The tag has no `v` prefix. Release Please updates the manifests and creates a GitHub release when the release pull request merges. Legacy manifest-changing pushes can still publish the version recorded in `.release-please-manifest.json`.
Use the [GitHub release list](https://github.com/mkobit/chezmoi-skills/releases) to find releases in order.

## License

This project is licensed under the [MIT License](LICENSE).
