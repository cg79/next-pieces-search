#!/bin/zsh
# Pull main, install deps, run dev in foreground (launchd supervises it).
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:/usr/bin:/bin:/usr/sbin:/sbin"
git pull --ff-only origin main || echo "git pull failed, continuing with current code"
npm install --legacy-peer-deps || echo "npm install failed, continuing"
exec npm run dev
