# Start a Docker sandbox

<!-- cspell:words mktemp -->

Use a fresh clone for each sandbox. The guest can read and write every file in the mounted directory, including ignored files such as `.env`. Keep credentials outside that directory.

The shared [SBX kits from dotfiles](https://github.com/mkobit/dotfiles/tree/main/src/chezmoi/dot_local/share/sbx-kits) must be available on the host. The `personal-base` layer provides a pinned mise. The project kit installs the repository's tools from the mise lockfile. The Codex environment also uses the shared `agent-codex` layer.

```sh
checkout=$(mktemp -d)
git clone https://github.com/mkobit/chezmoi-skills.git "$checkout"
cd "$checkout"
kits_dir="$HOME/.local/share/sbx-kits"
sandbox=chezmoi-skills-clean
sbx env plan .sbx/sbxenv.yaml --name "$sandbox" --env-arg "kitsDir=$kits_dir"
sbx env create .sbx/sbxenv.yaml --name "$sandbox" --env-arg "kitsDir=$kits_dir"
sbx run --name "$sandbox"
```

For Claude or Antigravity, use `sbxenv.claude.yaml` or `sbxenv.agy.yaml` in the same commands.

## Check the task environment

After creation, run the project's normal checks in the guest.

```sh
sbx exec "$sandbox" mise exec -- bun install --frozen-lockfile
sbx exec "$sandbox" sh -c 'mise run lint && mise run validate && mise run test'
```

When you finish, save your changes before you remove the sandbox.

```sh
sbx rm "$sandbox"
```
