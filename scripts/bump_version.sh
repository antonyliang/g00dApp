#!/usr/bin/env bash
set -euo pipefail
[[ $# == 1 && -n "$1" ]] || { echo "Usage: $0 <semver>" >&2; exit 1; }
node scripts/product.mjs "$1"
