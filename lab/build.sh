#!/bin/bash
# Package the public site into dist/ (the folder the server exposes at /).
# assets/ (photos, the avatar, the CVs and the screenshots) is personal and not in the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist/assets
cp index.html site.css site.js agent-chat.js agent-chat.css scrollcraft.css scrollcraft.js dist/
if [ -d assets ]; then rsync -a --delete assets/ dist/assets/; fi
rsync -a --delete projetos/ dist/projetos/
echo "dist ok: $(du -sh dist | cut -f1)"
