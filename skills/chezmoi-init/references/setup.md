# Setup and installation

## Setup overview

chezmoi generates your dotfiles for your local machine.
It combines two main sources of data:

1. **The source directory** (`~/.local/share/chezmoi`), which is common to all your machines, and is a clone of your dotfiles repo.
Each file that chezmoi manages has a corresponding file in the source directory.
2. **The config file**, typically `~/.config/chezmoi/chezmoi.toml` (although you can use JSON or YAML if you prefer), which is specific to the local machine.

## Automatic config file generation

`chezmoi init` can create a config file automatically, if one does not already exist.
If your repo contains a file called `.chezmoi.$FORMAT.tmpl` where `$FORMAT` is one of the supported config file formats (json, jsonc, toml, or yaml) then `chezmoi init` will execute that template to generate your initial config file.

Specifically, if you have `.chezmoi.toml.tmpl` that looks like this:

```toml
{{- $email := promptStringOnce . "email" "Email address" -}}

[data]
    email = {{ $email | quote }}
```

Then `chezmoi init` will create an initial `chezmoi.toml` using this template.
`promptStringOnce` is a special function that prompts the user for a value if it is not already set in your data.

## Re-create your config file

If you change your config file template, chezmoi will warn you if your current config file was not generated from that template.
You can re-generate your config file by running:

```sh
chezmoi init
```

## Install

### One-line binary install

Install the correct binary for your operating system and architecture in `./bin` with a single command:

```sh
# curl
sh -c "$(curl -fsLS https://get.chezmoi.io)"

# wget
sh -c "$(wget -qO- https://get.chezmoi.io)"

# PowerShell
iex "&{$(irm 'https://get.chezmoi.io/ps1')}"
```

### One-shot bootstrap script variants

If you already have a dotfiles repo using chezmoi on GitHub at `https://github.com/$GITHUB_USERNAME/dotfiles` then you can install chezmoi and your dotfiles with the single command:

```sh
sh -c "$(curl -fsLS https://get.chezmoi.io)" -- init --apply $GITHUB_USERNAME
```

Private GitHub repos require other authentication methods:

```sh
sh -c "$(curl -fsLS https://get.chezmoi.io)" -- init --apply git@github.com:$GITHUB_USERNAME/dotfiles.git
```

To install the chezmoi binary in a different directory, use the `-b` option:

```sh
sh -c "$(curl -fsLS get.chezmoi.io)" -- -b $HOME/.local/bin
```

### Password manager pre-installation hook

To install a password manager or prerequisite tools before chezmoi evaluates source state during `init`, use a `read-source-state.pre` hook in `.chezmoi.$FORMAT.tmpl`.

```toml
[hooks.read-source-state.pre]
command = ".local/share/chezmoi/.install-password-manager.sh"
```

### Non-Git VCS repositories

When using non-Git version control systems (such as Mercurial or Jujutsu), create an empty `.git` directory in the source location (`mkdir -p ~/.local/share/chezmoi/.git`) to bypass automatic Git clone behavior during initialization.

### Migrating existing dotfiles

Initialize an empty source repository with `chezmoi init`, then add existing files with `chezmoi add ~/.bashrc`.
When migrating from a symlink-based dotfile manager, pass `--follow` so chezmoi tracks the target file contents instead of the symlink itself:

```sh
chezmoi add --follow ~/.bashrc
```

### init flags

See the flags table in [commands.md](commands.md).
