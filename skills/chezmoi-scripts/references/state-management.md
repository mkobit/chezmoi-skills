# Script state management

Reference: <https://www.chezmoi.io/reference/commands/state/>
chezmoi tracks the execution of `run_once_` and `run_onchange_` scripts in a persistent state database.

## State subcommands

Interact with the persistent state using `chezmoi state`:

| Subcommand | Purpose |
| --- | --- |
| `data` | Print the raw data in the persistent state |
| `delete` | Delete a value (`--bucket=$BUCKET --key=$KEY`) |
| `delete-bucket` | Delete an entire bucket (`--bucket=$BUCKET`) |
| `dump` | Generate a dump of the persistent state |
| `get` | Get a value (`--bucket=$BUCKET --key=$KEY`) |
| `get-bucket` | Get a bucket (`--bucket=$BUCKET`) |
| `reset` | Reset the persistent state |
| `set` | Set a value (`--bucket=$BUCKET --key=$KEY --value=$VALUE`) |

## Buckets and keys

chezmoi uses two state buckets for scripts, keyed differently depending on the script mode:

- `scriptState`: tracks `run_once_` scripts, keyed by the SHA256 hex digest of the rendered script contents (with `name` and `runAt` values).
- `entryState`: tracks `run_onchange_` scripts, keyed by the destination target path (with `type` and `contentsSHA256` values).
  This bucket also stores state for all other managed entries (ordinary files, directories, and symlinks).

## Inspecting script state

Dump the full persistent state:

```sh
chezmoi state dump
```

Retrieve a specific bucket:

```sh
chezmoi state get-bucket --bucket=scriptState    # run_once_ state (SHA256 keys)
chezmoi state get-bucket --bucket=entryState     # run_onchange_ and managed entry state (target path keys)
```

## Resetting script state

Delete a single key to re-run one script without affecting other entries:

```sh
chezmoi state delete --bucket=scriptState --key=<sha256>                 # re-run one run_once_ script
chezmoi state delete --bucket=entryState --key=/path/to/target-script    # re-run one run_onchange_ script
```

### Bucket deletion scope

- `chezmoi state delete-bucket --bucket=scriptState`: clears all `run_once_` execution history so every `run_once_` script runs again on the next `chezmoi apply`.
- `chezmoi state delete-bucket --bucket=entryState`: clears state for ordinary managed files, directories, and symlinks in addition to `run_onchange_` scripts.
  Prefer `chezmoi state delete --bucket=entryState --key=<target-path>` for individual `run_onchange_` scripts unless you intend to reset state for all managed entries.

## State database path

chezmoi stores its persistent state in `chezmoistate.boltdb` in the same directory as its config file (default `~/.config/chezmoi/chezmoistate.boltdb`).
Override the location with the `--persistent-state` global flag or the `persistentState` configuration option.
