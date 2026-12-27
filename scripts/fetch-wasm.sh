#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
base=https://michidk.github.io/divecomputer-rs/tools/pkg
curl -fsSL "$base/divecomputer_wasm.js" -o "$stage/divecomputer_wasm.js"
curl -fsSL "$base/divecomputer_wasm_bg.wasm" -o "$stage/divecomputer_wasm_bg.wasm"
(cd "$stage" && sha256sum -c) <<'CHECKSUMS'
6d0571c49fc1c4ba115f586454630e3e6922fa1f15f6674f4841840057b76c2a  divecomputer_wasm.js
be08c571e4bbdf48bbec2358790f4e3fd82e3633e45f8af27a88455bfcba46e2  divecomputer_wasm_bg.wasm
CHECKSUMS
mkdir -p public/pkg
cp "$stage"/* public/pkg/
