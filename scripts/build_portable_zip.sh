#!/usr/bin/env bash
set -euo pipefail

# Derive version from wails.json without requiring jq
V=$(sed -nE 's/.*"productVersion"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' wails.json | head -n1)
if [[ -z "${V}" ]]; then
	echo "Failed to detect productVersion from wails.json" >&2
	exit 1
fi

OUTDIR="build/bin"
EXE="${OUTDIR}/g00dApp.exe"

# Build from current sources unless artifact reuse is explicitly requested.
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--reuse-existing" ) ]]; then
    echo "Usage: $0 [--reuse-existing]" >&2
    exit 1
fi
if [[ "${1:-}" == "--reuse-existing" ]]; then
    if [[ ! -f "${EXE}" ]]; then
        echo "No executable to reuse: ${EXE}" >&2
        exit 1
    fi
    echo "Reusing existing executable: ${EXE}"
else
    echo "Building portable binary from current sources..."
    wails build -trimpath -webview2 embed -ldflags "-s -w" -platform windows/amd64
fi

STAGE="build/portable"
rm -rf "${STAGE}"
mkdir -p "${STAGE}"

# Always clean up the staging directory on exit (success or failure)
trap 'rm -rf "${STAGE}"' EXIT

cp "${EXE}" "${STAGE}/g00dApp.exe"
cp LICENSE ATTRIBUTION.md "${STAGE}/"
cp -r licenses "${STAGE}/"

# README for the portable build
cat > "${STAGE}/README-portable.txt" << 'EOF'
g00dApp (portable build)

This ZIP contains the Windows portable build. Extract anywhere and run g00dApp.exe.

Notes:
- If Microsoft WebView2 Runtime is not installed, please install it for the UI to work:
	https://developer.microsoft.com/en-us/microsoft-edge/webview2/
- Portable builds do not create Start menu entries or handle uninstall.

License: see LICENSE in this archive.
EOF

# Normalize timestamps for reproducibility
# We set the file dates to the last git commit time (or a fixed date if not in git).
# This ensures that the zip file checksum remains the same regardless of when the build runs,
# as long as the source code (commit) hasn't changed.
if git rev-parse --verify HEAD >/dev/null 2>&1; then
    TIMESTAMP=$(git log -1 --format=%cd --date=format:%Y%m%d%H%M)
else
    TIMESTAMP="202001010000"
fi
find "${STAGE}" -exec touch -t "${TIMESTAMP}" {} +

# Zip portable package
# Remove any previous archive so removed staging files cannot survive an update.
rm -f "${OUTDIR}/g00dApp-${V}-windows-amd64-portable.zip"
mkdir -p "${OUTDIR}"
(
	cd "${STAGE}" && zip -9 -r -X ../bin/g00dApp-"${V}"-windows-amd64-portable.zip . >/dev/null
)

ZIP="${OUTDIR}/g00dApp-${V}-windows-amd64-portable.zip"
if [[ -f "${ZIP}" ]]; then
	echo "Created ${ZIP}"
else
	echo "Failed to create ${ZIP}" >&2
	exit 1
fi

# Use download filenames so the checksum file works beside the released assets.
SUMS="g00dApp-${V}-checksums.txt"
(
    cd "${OUTDIR}"
    sha256sum g00dApp.exe "g00dApp-${V}-windows-amd64-portable.zip" > "${SUMS}"
)
echo "Wrote checksums to ${OUTDIR}/${SUMS}"
