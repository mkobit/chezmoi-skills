# Single-skill handoff spike

Beads issue `cz-skl-n00`.

One agent trial completed an OS-specific template task with only `chezmoi-templating` available.
The agent read the [templating skill](../../skills/chezmoi-templating/SKILL.md).
It proposed a source file, three OS branches, and a preview command.
The template worked without the separate machine configuration skill, so this trial found no repair to file.

## Fixture

The task was to set `platform` to `mac` on Darwin, `linux` on Linux, and `other` elsewhere.
The agent placed the template at `dot_config/example/config.tmpl`, which maps to `.config/example/config`.

```gotmpl
{{- if eq .chezmoi.os "darwin" }}
platform=mac
{{- else if eq .chezmoi.os "linux" }}
platform=linux
{{- else }}
platform=other
{{- end }}
```

The agent gave `chezmoi execute-template < dot_config/example/config.tmpl` as the preview command.

## Results

The render check used `chezmoi execute-template` with real template evaluation.
It used `--override-data` to set `.chezmoi.os` for each case.

| OS value | Rendered setting |
| --- | --- |
| `darwin` | `platform=mac` |
| `linux` | `platform=linux` |
| `freebsd` | `platform=other` |
