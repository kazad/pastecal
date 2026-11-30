#!/usr/bin/env bash
# pastecal R2 Backup CLI tool
# Usage:
#   ./scripts/backup.sh list                              # List backups in Cloudflare R2
#   ./scripts/backup.sh download <key> [dest_file]        # Download a backup (e.g. daily/2026-10-05.json.gz)
#   ./scripts/backup.sh trigger [hourly|daily|monthly]    # Trigger an immediate on-demand backup

set -eo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
IMPORT_SECRET="${IMPORT_SECRET:-$(security find-generic-password -s pastecal-import-secret -w)}"

export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
    \. "$NVM_DIR/nvm.sh"
    nvm use 22 >/dev/null 2>&1
fi

ACTION="${1:-list}"

case "$ACTION" in
    list)
        echo "📦 Listing backups in Cloudflare R2 bucket 'pastecal-backups'..."
        curl -s -X GET "https://pastecal.com/api/backup/list" \
            -H "Authorization: Bearer ${IMPORT_SECRET}" | python3 -m json.tool
        ;;
    trigger)
        TIER="${2:-daily}"
        echo "🚀 Triggering on-demand '${TIER}' backup to Cloudflare R2..."
        curl -s -X POST "https://pastecal.com/api/backup/run" \
            -H "Authorization: Bearer ${IMPORT_SECRET}" \
            -H "Content-Type: application/json" \
            -d "{\"tier\": \"${TIER}\"}" | python3 -m json.tool
        ;;
    download)
        KEY="$2"
        if [ -z "$KEY" ]; then
            echo "Usage: ./scripts/backup.sh download <key> [dest_file]"
            exit 1
        fi
        DEST="${3:-./$(basename "$KEY")}"
        echo "⬇️  Downloading '${KEY}' from R2 to '${DEST}'..."
        (cd "$ROOT/cloudflare" && npx wrangler r2 object get "pastecal-backups/${KEY}" --file "$DEST" --remote)
        echo "✅ Download complete: ${DEST} ($(wc -c < "$DEST" | tr -d ' ') bytes)"
        ;;
    *)
        echo "Usage: ./scripts/backup.sh [list | trigger [hourly|daily|monthly] | download <key> [dest]]"
        exit 1
        ;;
esac
