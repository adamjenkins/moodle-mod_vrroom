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
 * The arrival sweep (arrival.js startAtView) with a label sprite under a wall or ceiling mesh: three.js Sprite.raycast()
 * reads raycaster.camera, which a ray set with Raycaster.set() lacks, so a recursive cast that reaches a sprite throws
 * (the same fault as seats.js 33ff6fb and selfview.js 758e49f).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {startAtView} = await import('../../runtime/builtin/amd/src/arrival.js');

test('bug: a label sprite under the ceiling does not throw in the arrival sweep, and the ceiling still stops it', () => {
    // A ceiling 3 m up, with a room label (a sprite) hung under it, right above where the visitor stands.
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20), new THREE.MeshBasicMaterial());
    ceiling.position.set(0, 3, 0);
    const label = new THREE.Sprite(new THREE.SpriteMaterial());
    label.position.set(0, -0.6, 0);
    ceiling.add(label);
    ceiling.updateMatrixWorld(true);
    let at = [0, 0, 0];
    const controls = {findStart: (p) => ({position: p}), teleport: (p) => {
        at = p;
    }, getPosition: () => at, setLook: noop};
    const swept = [];
    const director = {sweepFrom: (start) => swept.push(start.clone())};
    let put;
    assert.doesNotThrow(() => {
        put = startAtView(THREE, {position: [0, 1.6, 0], look: [0, 1.6, -5]}, {controls, director, eye: 1.6,
            blockers: [ceiling]});
    });
    assert.equal(put, true);
    // The sweep rose no higher than under the ceiling (its underside is at 2.9 m).
    swept.forEach((s) => assert.ok(s.y < 2.9, `sweep starts at ${s.y}`));
});
