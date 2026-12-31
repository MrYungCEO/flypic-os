#!/bin/bash

# ============================================================
# Database Migration Script
# Transfers all data from OLD Neon DB to NEW Neon DB
# ============================================================

set -e

echo "🚀 Nanocanvas Database Migration Tool"
echo "======================================"

# --- Configuration ---
# Required environment variables (fail closed if unset; never hardcode credentials):
#   SOURCE_DATABASE_URL  Source Postgres connection URL to dump from
#   DATABASE_URL         Destination Postgres connection URL (use direct connection, not pooler)
if [ -z "${SOURCE_DATABASE_URL:-}" ]; then
    echo "❌ Missing required environment variable: SOURCE_DATABASE_URL" >&2
    echo "   Set SOURCE_DATABASE_URL to the source Postgres connection string and re-run." >&2
    exit 1
fi

if [ -z "${DATABASE_URL:-}" ]; then
    echo "❌ Missing required environment variable: DATABASE_URL" >&2
    echo "   Set DATABASE_URL to the destination Postgres connection string and re-run." >&2
    exit 1
fi

OLD_DB_URL="$SOURCE_DATABASE_URL"
NEW_DB_URL="$DATABASE_URL"

BACKUP_FILE="${BACKUP_FILE:-./database_backup.sql}"

# --- Step 1: Export from OLD database ---
echo ""
echo "📦 Step 1: Exporting data from OLD database..."
echo "   This may take a moment..."

/usr/lib/postgresql/17/bin/pg_dump "$OLD_DB_URL" --no-owner --no-acl -F p > "$BACKUP_FILE"

if [ $? -eq 0 ]; then
    echo "   ✅ Export complete! Saved to $BACKUP_FILE"
else
    echo "   ❌ Export failed. Check your OLD_DB_URL."
    exit 1
fi

# --- Step 2: Import to NEW database ---
echo ""
echo "📥 Step 2: Importing data to NEW database..."
echo "   This may take a moment..."

/usr/lib/postgresql/17/bin/psql "$NEW_DB_URL" < "$BACKUP_FILE"

if [ $? -eq 0 ]; then
    echo "   ✅ Import complete!"
else
    echo "   ❌ Import failed. Check your NEW_DB_URL."
    exit 1
fi

# --- Done ---
echo ""
echo "🎉 Migration Complete!"
echo ""
echo "Next steps:"
echo "1. Update your .env file with the NEW database URLs"
echo "2. Run 'npx prisma generate' to update client"
echo "3. Restart your dev server"
