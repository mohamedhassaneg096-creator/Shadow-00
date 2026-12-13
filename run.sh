#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "============================================"
echo "  Mobda3 Studio - Local Launcher"
echo "============================================"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js is not installed."
  echo "Please install Node.js LTS from: https://nodejs.org"
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] npm was not found. Please reinstall Node.js LTS."
  exit 1
fi

if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp ".env.example" ".env"
  echo "[INFO] Created .env from .env.example."
  echo "[INFO] Open .env to add UNIFIED_API_KEY and OPENAI_BASE_URL if needed."
  echo
fi

PORT="${PORT:-}"
if [[ -z "$PORT" && -f ".env" ]]; then
  env_port="$(grep -E '^PORT=' .env | tail -n 1 | cut -d '=' -f2- | tr -d '[:space:]\r' || true)"
  if [[ -n "$env_port" ]]; then
    PORT="$env_port"
  fi
fi
PORT="${PORT:-3000}"

if [[ ! -d "node_modules" ]]; then
  echo "[INFO] Installing dependencies for the first time..."
  npm install
  echo
fi

echo "[INFO] Starting Mobda3 Studio on http://localhost:${PORT}"
echo "[INFO] Press Ctrl+C to stop the server."
echo

open_browser() {
  local url="http://localhost:${PORT}"
  for _ in $(seq 1 45); do
    if node -e "const net=require('net');const s=net.connect(${PORT},'127.0.0.1');s.on('connect',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1));" >/dev/null 2>&1; then
      if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$url" >/dev/null 2>&1 || true
      elif command -v open >/dev/null 2>&1; then
        open "$url" >/dev/null 2>&1 || true
      fi
      break
    fi
    sleep 1
  done
}

open_browser &
exec npm run dev
