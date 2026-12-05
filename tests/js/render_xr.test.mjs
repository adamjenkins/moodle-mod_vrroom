// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Tests of how the viewer's renderer is set up for a headset (vrroomruntime_builtin/render configureRenderer()):
 * fixed foveation is moderate, not three.js's default of 1 (the most), which drew the edge of the view at low
 * resolution so thin, high-contrast lines crawled as the head turned (dev-docs FLICKER-2026-11-23, foveation).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/render_xr.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureRenderer} from '../../runtime/builtin/amd/src/render.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/**
 * A renderer stand-in with three.js's XR manager defaults (foveation 1).
 *
 * @returns {Object}
 */
const fakeRenderer = () => {
    let foveation = 1;
    return {
        xr: {
            getFoveation: () => foveation,
            setFoveation: (value) => {
                foveation = value;
            },
        },
    };
};

test('a headset session gets moderate fixed foveation, not three.js\'s most', () => {
    const renderer = fakeRenderer();
    configureRenderer(THREE, renderer);
    const foveation = renderer.xr.getFoveation();
    assert.ok(foveation < 1, `foveation ${foveation} is not three.js's default 1`);
    assert.ok(foveation >= 0 && foveation <= 0.5, `foveation ${foveation} is moderate (0 to 0.5)`);
});

test('the renderer keeps its tone mapping and colour space', () => {
    const renderer = fakeRenderer();
    configureRenderer(THREE, renderer);
    assert.equal(renderer.toneMapping, THREE.NeutralToneMapping);
    assert.equal(renderer.outputColorSpace, THREE.SRGBColorSpace);
});
