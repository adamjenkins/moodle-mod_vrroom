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
 * The dark rim round the view while a visitor is carried in a headset (vrroomruntime_builtin/comfortrim).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.window = globalThis.window || globalThis;
const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createComfortRim, RIM} = await import('../../runtime/builtin/amd/src/comfortrim.js');

test('the rim is open in front, dark at the edge, goes with the head and is no thing one can point at', () => {
    const camera = new THREE.PerspectiveCamera();
    const {mesh} = createComfortRim(THREE, camera);
    assert.equal(mesh.parent, camera);
    assert.equal(mesh.visible, false);
    const {position, color} = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        const ahead = Math.acos(-position.getZ(i) / RIM.radius) * 180 / Math.PI;
        assert.ok(ahead > 20, 'nothing straight ahead');
        assert.equal(color.getW(i) > 0.5, ahead > 30);
    }
    camera.updateMatrixWorld(true);
    mesh.visible = true;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(1, 0, -0.5).normalize());
    assert.deepEqual(ray.intersectObject(mesh), []);
    assert.ok(mesh.renderOrder < 1000, 'the fade to black lies over it');
});

test('the rim comes and goes softly, and is not drawn when it is away', () => {
    const rim = createComfortRim(THREE, new THREE.PerspectiveCamera());
    rim.update(0.1, true);
    assert.ok(rim.mesh.visible && rim.mesh.material.opacity > 0 && rim.mesh.material.opacity < 1);
    rim.update(1, true);
    assert.equal(rim.mesh.material.opacity, 1);
    rim.update(0.1, false);
    assert.ok(rim.mesh.visible && rim.mesh.material.opacity < 1);
    rim.update(1, false);
    assert.equal(rim.mesh.visible, false);
});

test('it is a comfort, so it is there for whoever asks for less movement too', () => {
    const viewer = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const [call] = viewer.match(/rim\.update\(.*\);/);
    assert.ok(call.includes('xrmode'));
    assert.ok(!/reduced/i.test(call), call);
});
