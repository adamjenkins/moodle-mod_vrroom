// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * What a headset's own lens and picture are, for a teacher who asks for it in the address (?headseteye=1).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {eyeNumbers} from '../../runtime/builtin/amd/src/xr.js';

test('the numbers of one eye: how high its picture is, how much the lens sees up and down, and the projection\'s own', () => {
    // A headset's lens sees further down than up.
    const eye = new THREE.PerspectiveCamera();
    const [up, down] = [44, 52].map((degrees) => Math.tan(degrees * Math.PI / 180) * 0.1);
    eye.projectionMatrix.makePerspective(-0.1, 0.1, up, -down, 0.1, 100);
    eye.viewport = new THREE.Vector4(1680, 0, 1680, 1760);
    assert.equal(eyeNumbers({cameras: [eye]}, '?id=7&headseteye=1'), '1760 px, 96°, 0.89');
    assert.equal(eyeNumbers({cameras: [eye]}, '?id=7'), '', 'nobody asked');
    assert.equal(eyeNumbers({cameras: []}, '?headseteye=1'), '', 'no headset was on');
});
