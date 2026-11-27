#!/bin/sh
# Mac/Linux: ./start.sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js is not installed (https://nodejs.org)"; exit 1; }
node scripts/prepare.mjs deps || exit 1
npm run setup || exit 1
npm run create-admin
node scripts/prepare.mjs build || exit 1
echo "Starting on http://localhost:3003"
npm start
