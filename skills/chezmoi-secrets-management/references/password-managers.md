# Password manager functions

chezmoi provides template functions to retrieve secrets dynamically from primary password managers at apply time.

## 1Password

1Password integration uses the official `op` CLI to retrieve secrets, item fields, and documents.

| Function | Signature | Output format |
| --- | --- | --- |
| `onepasswordRead` | `onepasswordRead url [account]` | String |
| `onepassword` | `onepassword uuid [vault [account]]` | Map object |
| `onepasswordDetailsFields` | `onepasswordDetailsFields uuid [vault [account]]` | Map object |
| `onepasswordItemFields` | `onepasswordItemFields uuid [vault [account]]` | Map object |
| `onepasswordDocument` | `onepasswordDocument uuid [vault [account]]` | Raw string |

```gotmpl
{{ onepasswordRead "op://vault/item/field" }}
{{ (onepassword "$UUID").fields }}
{{ (onepasswordDetailsFields "$UUID").password.value }}
{{ (onepasswordItemFields "$UUID").exampleLabel.value }}
{{- onepasswordDocument "$UUID" -}}
```

`onepasswordRead` accepts Secret Reference URIs in the format `op://vault/item/field` or `op://vault/item/section/field`.
`onepassword` returns structured data from `op item get --format=json`.
`onepasswordDetailsFields` maps `details.sections` fields by label; `onepasswordItemFields` maps `fields` across `details.sections` by label (`n`).
If `op` is locked, chezmoi prompts interactively to sign in unless `op` desktop app integration is active.

## Bitwarden

Bitwarden integration uses the `bw`, `bws` (Secrets Manager), or `rbw` CLI to access logins, fields, secrets, and attachments.

| Function | Signature | Description |
| --- | --- | --- |
| `bitwarden` | `bitwarden "item" "$ITEMID"` | Returns parsed item JSON object |
| `bitwardenFields` | `bitwardenFields "item" "$ITEMID"` | Returns map of custom fields indexed by name |
| `bitwardenAttachment` | `bitwardenAttachment "$FILENAME" "$ITEMID"` | Returns raw attachment content as string |
| `bitwardenAttachmentByRef` | `bitwardenAttachmentByRef "$FILENAME" "$ARGS..."` | Resolves item ID via `bw get` and returns attachment |
| `bitwardenSecrets` | `bitwardenSecrets "$SECRET_ID" ["$ACCESS_TOKEN"]` | Returns parsed `bws secret get` JSON object |
| `rbw` | `rbw "$NAME" ["$ARGS..."]` | Returns parsed `rbw get --raw` JSON object |
| `rbwFields` | `rbwFields "$NAME" ["$ARGS..."]` | Returns `rbw` custom `fields` map indexed by name |

```gotmpl
{{ (bitwarden "item" "$ITEMID").login.password }}
{{ (bitwardenFields "item" "$ITEMID").token.value }}
{{- bitwardenAttachment "$FILENAME" "$ITEMID" -}}
{{- bitwardenAttachmentByRef "id_rsa" "item" "example.com" -}}
{{ (bitwardenSecrets "$SECRET_ID").value }}
{{ (rbw "test-entry" "--folder" "my-folder").data.password }}
{{ (rbwFields "item").name.value }}
```

### Bitwarden session management

chezmoi requires a valid `BW_SESSION` environment variable or automated unlock configuration in `.chezmoi.toml`.

```toml
[bitwarden]
    unlock = "auto"
```

Setting `unlock = "auto"` causes chezmoi to invoke `bw unlock --raw` automatically when a Bitwarden session is inactive.

## HashiCorp Vault

HashiCorp Vault integration fetches secret keys by invoking `vault kv get -format=json $KEY`.

| Function | Signature | Description |
| --- | --- | --- |
| `vault` | `vault "$KEY"` | Parses `vault kv get -format=json $KEY` output |

```gotmpl
{{ (vault "secret/data/myapp").data.data.password }}
```

### Vault configuration and environment variables

Configure the `vault` CLI binary path in `chezmoi.toml` if needed, and use `VAULT_ADDR` and `VAULT_TOKEN` environment variables for server address and authentication:

```toml
[vault]
    command = "vault"
```

## KeePassXC

KeePassXC integration retrieves passwords, entry attributes, and file attachments from `.kdbx` databases using `keepassxc-cli`.

| Function | Signature | Description |
| --- | --- | --- |
| `keepassxc` | `keepassxc "Entry Name"` | Returns entry object with `.UserName`, `.Password`, and `.URL` |
| `keepassxcAttribute` | `keepassxcAttribute "Entry Name" "attribute"` | Returns specific attribute string |
| `keepassxcAttachment` | `keepassxcAttachment "Entry Name" "filename"` | Returns raw attachment content |

```gotmpl
{{ (keepassxc "Entry Name").Password }}
{{ keepassxcAttribute "Entry Name" "attribute" }}
{{- keepassxcAttachment "Entry Name" "filename" -}}
```

### KeePassXC database configuration

Configure the database file path in `.chezmoi.toml`:

```toml
[keepassxc]
    database = "/path/to/passwords.kdbx"
```

## Upstream documentation links

- [1Password functions](https://www.chezmoi.io/reference/templates/1password-functions/): Template functions for fetching secrets, documents, and item details from 1Password.
- [Bitwarden functions](https://www.chezmoi.io/reference/templates/bitwarden-functions/): Template functions for accessing secrets, fields, and attachments from Bitwarden.
- [KeePassXC functions](https://www.chezmoi.io/reference/templates/keepassxc-functions/): Template functions for retrieving attributes and attachments from KeePassXC.
- [Vault functions](https://www.chezmoi.io/reference/templates/vault-functions/vault/): Template function for fetching secrets from HashiCorp Vault.
