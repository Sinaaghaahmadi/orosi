#!/bin/sh
# Check the production branch without starting a build or connecting to a database.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export TRACE="$tmp/trace" VERCEL_ENV=production
cat > "$tmp/pnpm" <<'STUB'
#!/bin/sh
echo "$*" >> "$TRACE"
if [ "$*" = "exec nest build" ]; then exit "$BUILD_RESULT"; fi
STUB
chmod +x "$tmp/pnpm"
export PATH="$tmp:$PATH"
if BUILD_RESULT=1 sh scripts/vercel-build.sh; then exit 1; fi
test "$(cat "$TRACE")" = "exec prisma generate
exec nest build"
: > "$TRACE"
BUILD_RESULT=0 sh scripts/vercel-build.sh
test "$(cat "$TRACE")" = "exec prisma generate
exec nest build
exec prisma migrate deploy"
echo 'Verified migration order on failed and successful builds'
