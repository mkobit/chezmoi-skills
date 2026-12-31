# Agent instructions

- Read [Contributing and releases](README.md#contributing-and-releases) before adding or changing skills, changing release automation, or submitting changes. Preserve the documented release behavior when changing the workflow. See [release configuration](release-please-config.json) for the commit types and their changelog sections.
- See [chezmoi maintenance](.agents/skills/chezmoi-maintenance/SKILL.md) when you need upstream chezmoi documentation.
- Keep scratch files and one-shot helper scripts out of commits.
- Track issues in Beads. Run `mise exec -- bd prime` for the current workflow.
