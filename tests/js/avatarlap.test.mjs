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
 * Seated in a skirt the knees are together, and the lap of any skirt, tunic, apron or buttoned coat is as wide as the legs
 * (2026-12-23: the knees were apart and the cloth stood out at the lap's corners, like a table with its cloth on).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarlap.test.mjs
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

/** How wide a lap may be on each body (m): the two thighs with their cloth and a little ease. */
const WIDEST = {capsule: 0.52, slim: 0.49, broad: 0.6};

/** The same with the knees apart, as in an apron, a tunic or a buttoned coat (m). */
const APART = {capsule: 0.61, slim: 0.57, broad: 0.69};

for (const [body, outfit, widest] of Object.keys(WIDEST).flatMap((b) => [
    ...['dress', 'skirt', 'dress1940', 'workdress', 'eveningdress', 'housekeeper', 'kappogi'].map((o) => [b, o, WIDEST[b]]),
    ...['renaissancetunic', 'apprentice', 'cookapron', 'workapron', 'waiter', 'chef', 'kilt', 'overcoat', 'olduniform']
        .map((o) => [b, o, APART[b]])])) {
    test(`${outfit}: seated, the lap is as wide as the legs, on the ${body} body`, () => {
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', outfit, body},
            {seed: 'x', mode: 'npc'});
        a.setGround(0);
        a.setIdle(true);
        a.sit({position: [0, 0.45, 0], yaw: 0, wide: false, back: true, ground: 0, way: 'settled'});
        for (let k = 0; k < 40; k++, clock += 33) {
            a.setPose({h: [0, 1.24, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
        }
        a.group.updateMatrixWorld(true);
        const knees = [0, 1].map((side) => a.group.getObjectByName(`${['left', 'right'][side]}knee`))
            .map((knee) => knee.getWorldPosition(new THREE.Vector3()));
        const ahead = (knees[0].z + knees[1].z) / 2;
        let [least, most] = [0, 0];
        a.group.traverse((o) => {
            const pos = o.isMesh && o.name === 'costumecloth' && o.geometry.attributes.position;
            for (let i = 0; pos && i < pos.count; i++) {
                const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
                // The lap from half way along the thighs to the knees, at its top.
                if (p.z < ahead / 2 && p.z > ahead - 0.03 && p.y > knees[0].y) {
                    [least, most] = [Math.min(least, p.x), Math.max(most, p.x)];
                }
            }
        });
        assert.ok(most - least < widest, `the lap is ${(most - least).toFixed(2)} m wide`);
        a.dispose();
    });
}
