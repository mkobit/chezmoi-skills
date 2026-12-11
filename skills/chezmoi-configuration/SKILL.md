---
name: chezmoi-configuration
description: Configure chezmoi settings including file locations, template data, tools, hooks, and git integration.
---

When you need detailed configuration keys, schema tables, or advanced options, scan the `references/` directory.

## Config file location

chezmoi reads its config file from `~/.config/chezmoi/chezmoi.$FORMAT`, where `$FORMAT` is `json`, `jsonc`, `toml`, or `yaml`.
Use `chezmoi doctor` to confirm the active configuration path.
Use `chezmoi source-path` to print the active source directory.

## Inspecting and regenerating configuration

```sh
chezmoi execute-template "{{ .chezmoi.config }}"    # print computed configuration
chezmoi init --prompt                                 # rerun configuration prompts
```

## Key configuration areas

- [core.md](references/core.md): Top-level configuration options (`sourceDir`, `destDir`, `umask`, `pager`, `color`, `mode`).
- [data.md](references/data.md): Data injection options (`[data]`, `.chezmoidata.$FORMAT` files).
- [tools.md](references/tools.md): Tool integration for editing (`[edit]`), diffing (`[diff]`), and three-way merging (`[merge]`).
- [hooks.md](references/hooks.md): Operation lifecycle hooks (`.pre` and `.post`) for commands and git events.
- [git.md](references/git.md): Git integration options (`autoCommit`, `autoPush`, `commitMessageTemplate`).
- [interpreters.md](references/interpreters.md): Custom script interpreter mappings and extension rules.
- [pinentry-textconv-warnings.md](references/pinentry-textconv-warnings.md): GnuPG pinentry settings, textconv diff transformers, and warning suppression.

## Related skills

- Consult `chezmoi-secrets-management` for `encryption` (`age` or `gpg`) setup.
- For `.chezmoi.$FORMAT.tmpl`, use this skill for config generation and prompts; use `chezmoi-machine-config` for machine-dependent data or branching, and `chezmoi-templating` for Go template syntax.
