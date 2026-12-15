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
 * A seated jumper's hem lies on the hips (pose audit fault 6, 2026-12-15: "seated, arms folded", the hoodie and the
 * default jumper showed a ring floating at the waist, 55 mm off the body behind the hips).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarhemlip.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;
const SAT = [0, 1.2, -0.05, 0, 0, 0, 1];
const STAND = [0, 1.6, 0, 0, 0, 0, 1];
const BODY = ['torsohips', 'torsobody', 'leftthigh', 'rightthigh', 'leftleg', 'rightleg', 'leftshin', 'rightshin'];

/**
 * A mesh's points in the world.
 *
 * @param {Object} mesh The mesh.
 * @returns {Object[]} THREE.Vector3s.
 */
const points = (mesh) => {
    const p = mesh.geometry.attributes.position;
    return Array.from({length: p.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};

/**
 * How far the hem's cloth behind the hips' middle stands off the body, at its worst (m), seated or standing.
 *
 * @param {Object} look The avatar's look.
 * @param {boolean} seated Seated on a chair.
 * @returns {Object} {gap, at, cloth (point count)}
 */
const hemGap = (look, seated) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', ...look}, {seed: 'audit'});
    new THREE.Scene().add(a.group);
    a.setGround(0);
    a.setIdle(true);
    if (seated) {
        a.sit({position: [0, 0.45, 0], yaw: 0, wide: false, back: true, ground: 0, way: 'settled'});
    }
    for (const start = clock; clock < start + 6000; clock += 33) {
        a.setPose({h: seated ? SAT : STAND, l: null, r: null}, '3d');
        a.update(clock);
    }
    a.group.updateMatrixWorld(true);
    const cloth = [];
    const body = [];
    a.group.traverse((o) => {
        if (o.isMesh && o.visible && o.name === 'costumecloth') {
            cloth.push(...points(o));
        } else if (o.isMesh && o.visible && BODY.includes(o.name)) {
            body.push(...points(o));
        }
    });
    let worst = {gap: 0, at: null, cloth: cloth.length};
    cloth.filter((p) => p.z > 0.02).forEach((p) => {
        const gap = Math.min(...body.map((q) => q.distanceTo(p)));
        if (gap > worst.gap) {
            worst = {gap, at: p.toArray().map((v) => +v.toFixed(3)), cloth: cloth.length};
        }
    });
    a.dispose();
    return worst;
};

test('seated, the default jumper\'s and the hoodie\'s hem lie on the hips behind (within 30 mm), as standing does', () => {
    const bad = [];
    [{}, {outfit: 'hoodie'}].forEach((look) => {
        [false, true].forEach((seated) => {
            const w = hemGap(look, seated);
            const name = `${look.outfit || 'default'} ${seated ? 'seated' : 'standing'}`;
            console.log(name, JSON.stringify(w));
            assert.ok(w.cloth > 0, `${name}: no costumecloth`);
            if (w.gap > 0.03) {
                bad.push(`${name}: ${(w.gap * 1000).toFixed(0)} mm off at ${w.at}`);
            }
        });
    });
    assert.deepEqual(bad, [], `the hem stands off the hips: ${bad.join('; ')}`);
});
