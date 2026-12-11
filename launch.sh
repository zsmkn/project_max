#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"
echo "[CAF-26M] 正在啟動本機模組工作坊啟動器..."
exec node cli/launcher.mjs "$@"
