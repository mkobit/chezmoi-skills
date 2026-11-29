# Chezmoi chattr command

[chezmoi chattr](https://www.chezmoi.io/reference/commands/chattr/): Modify source state attributes of existing targets directly.

## Usage

```bash
chezmoi chattr attributes target...
```

## Attributes

Attributes are passed as comma-separated positional modifiers (or `-r`/`--recursive` to recurse into directories, default `false`).
Prefix attributes with `+` to add them or `no` (or `-` after `--` to avoid flag parsing) to remove them.

| Attribute (abbrev.) | Description |
| --- | --- |
| `after` (`a`) | Run script after target updates |
| `before` (`b`) | Run script before target updates |
| `empty` (`e`) | Create empty target file |
| `encrypted` | Encrypt target file using configured encryption backend |
| `exact` | Mark directory as exact state |
| `executable` (`x`) | Mark target file as executable |
| `once` (`o`) | Run script only once |
| `onchange` | Run script when its contents change |
| `private` (`p`) | Mark target file with private permissions (`0600` for files, `0700` for directories) |
| `readonly` (`r`) | Mark target file as read-only |
| `remove` | Remove target entry |
| `template` (`t`) | Treat target file as a Go template |

## Examples

```bash
chezmoi chattr +template ~/.bashrc
chezmoi chattr +private,+executable ~/.local/bin/deploy
chezmoi chattr -- -template ~/.zshrc
```
