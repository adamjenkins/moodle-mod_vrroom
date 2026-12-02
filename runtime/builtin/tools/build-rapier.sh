#!/usr/bin/env bash
# This file is part of Moodle - http://moodle.org/
#
# Moodle is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Moodle is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Moodle.  If not, see <http://www.gnu.org/licenses/>.
#
# Builds runtime/builtin/amd/src/rapier-lazy.js: the Rapier 3D physics engine (@dimforge/rapier3d-compat, whose
# WebAssembly is inlined as base64, so no .wasm file has to be served) as one ES module, which Moodle's grunt then
# turns into an AMD module like any other file in amd/src. Loaded only by rooms that have physical things (physics.js).
#
# Usage: runtime/builtin/tools/build-rapier.sh
#   The npm work happens in a temporary directory (mktemp -d under ${TMPDIR:-/tmp}) that is removed on exit. Nothing is
#   written into the repository except amd/src/rapier-lazy.js. After running it, update thirdpartylibs.xml if the
#   version changed, then rebuild amd/build.
#
# @copyright  2026 Adam Jenkins <adam@wisecat.net>
# @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -euo pipefail

RAPIER_VERSION="0.21.0"
ESBUILD_VERSION="0.28.2"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$(cd "${SCRIPT_DIR}/.." && pwd)/amd/src/rapier-lazy.js"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/vrroom-rapier-build.XXXXXX")"
cleanup() {
    rm -rf "${WORK}"
}
trap cleanup EXIT

cd "${WORK}"
npm init -y >/dev/null
npm install --prefer-offline --no-audit --no-fund --save-exact "@dimforge/rapier3d-compat@${RAPIER_VERSION}" \
    "esbuild@${ESBUILD_VERSION}" >/dev/null

cat > "${WORK}/entry.js" <<'EOF'
import RAPIER from '@dimforge/rapier3d-compat';
export default RAPIER;
EOF

npx --no-install esbuild "${WORK}/entry.js" --bundle --format=esm --target=es2020 \
    --legal-comments=inline --outfile="${WORK}/bundle.js" --log-level=warning

{
    echo "/* eslint-disable */"
    echo "/**"
    echo " * Rapier ${RAPIER_VERSION} (@dimforge/rapier3d-compat, 3D physics, WebAssembly inlined) bundled as one ES module."
    echo " *"
    echo " * Named -lazy so that Moodle leaves it out of core/first.js and loads it only where it is imported."
    echo " *"
    echo " * GENERATED FILE - do not edit. Rebuild with runtime/builtin/tools/build-rapier.sh"
    echo " * (esbuild ${ESBUILD_VERSION}, --format=esm --target=es2020)."
    echo " *"
    echo " * Apache License 2.0. Copyright Sébastien Crozet, Dimforge EURL and the Rapier contributors"
    echo " * https://github.com/dimforge/rapier (JavaScript bindings: rapier.js)"
    echo " * The licence text: runtime/builtin/thirdparty/rapier/LICENSE.txt"
    echo " */"
    cat "${WORK}/bundle.js"
} > "${WORK}/rapier-lazy.js"

mv "${WORK}/rapier-lazy.js" "${OUT}"
echo "Wrote ${OUT}"
