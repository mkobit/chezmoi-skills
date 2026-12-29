#!/bin/sh
set -eu

export PATH="/home/agent/.local/bin:$PATH"
export MISE_YES=1

cd "${WORKSPACE_DIR:?Missing workspace directory}"
mise trust .mise/config.toml
mise install --locked
mise reshim
