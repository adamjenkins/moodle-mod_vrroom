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
 * A bow tie, necktie or bolo chosen with a costume that has a tie of its own takes that tie's place (the owner,
 * 2026-12-22: "I just don't see anything when it comes to bow tie or necktie even, actually. They just look
 * identical"): it is drawn, in front of the shirt, the collar and the lapels, and the costume's own tie is gone. With no
 * neckwear chosen the costume keeps its own.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatartie.test.mjs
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

const TIES = ['bowtie', 'necktie', 'bolo'];
/** The costumes with a tie of their own. */
const OWN = ['suit', 'tailcoat', 'waiter', 'pilot', 'security', 'receptionist', 'groundstaff', 'librarian', 'gown', 'detective'];

/**
 * Dress an avatar and look at its front.
 *
 * @param {Object} look The look.
 * @param {Function} see Called with (tie: the drawn accessories mesh or null, front: (x, y) => the nearest other surface
 *     there, {z, name}, or null).
 */
const wearing = (look, see) => {
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn', hands: 'natural', ...look}, {seed: 'tie'});
    for (let i = 0; i < 3; i++) {
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    }
    a.group.updateMatrixWorld(true);
    const others = [];
    a.group.traverse((o) => {
        if (o.isMesh && ['torsobody', 'costumepart'].includes(o.name)) {
            // The avatar's meshes are never picked in a room (their raycast() does nothing): here they are, from both sides.
            delete o.raycast;
            o.material.side = THREE.DoubleSide;
            others.push(o);
        }
    });
    const ray = new THREE.Raycaster();
    const front = (x, y) => {
        ray.set(new THREE.Vector3(x, y, -2), new THREE.Vector3(0, 0, 1));
        const hit = ray.intersectObjects(others, false)[0];
        return hit ? {z: hit.point.z, name: hit.object.name} : null;
    };
    try {
        see(a.group.getObjectByName('accessories') || null, front);
    } finally {
        a.dispose();
    }
};

/**
 * The points of a tie that face the viewer.
 *
 * @param {Object} mesh The accessories mesh.
 * @returns {Object[]} THREE.Vector3s in the world.
 */
const facing = (mesh) => {
    const p = mesh.geometry.attributes.position;
    const n = mesh.geometry.attributes.normal;
    return Array.from({length: p.count}, (_, i) => i).filter((i) => n.getZ(i) < -0.5)
        .map((i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};

for (const outfit of OWN) {
    test(`${outfit}: a tie chosen is drawn in front of the shirt, the collar and the lapels`, () => {
        for (const body of ['capsule', 'slim', 'broad']) {
            for (const neckwear of TIES) {
                wearing({outfit, neckwear, body}, (tie, front) => {
                    assert.ok(tie, `the ${neckwear} is drawn on the ${outfit} (${body})`);
                    const seen = facing(tie);
                    const shown = seen.filter((v) => {
                        const hit = front(v.x, v.y);
                        return !hit || hit.z > v.z;
                    });
                    // (A bolo's cord comes out from under the collar's points.)
                    assert.ok(shown.length >= 0.8 * seen.length,
                        `${neckwear}, ${outfit}, ${body}: ${shown.length} of ${seen.length} points facing the viewer are seen`);
                });
            }
        }
    });
}

test('the costume\'s own tie goes when another is worn, and stays with none chosen or a necklace', () => {
    // How many points the costume's sewn-on parts have (the pilot's, the gown's and the detective's ties are painted on the shirt).
    const points = (outfit, neckwear) => {
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', outfit, neckwear}, {seed: 'tie'});
        let count = 0;
        a.group.traverse((o) => {
            count += o.isMesh && o.name === 'costumepart' ? o.geometry.attributes.position.count : 0;
        });
        a.dispose();
        return count;
    };
    for (const outfit of OWN.filter((id) => !['pilot', 'gown', 'detective'].includes(id))) {
        const own = points(outfit, 'none');
        assert.equal(points(outfit, 'chain'), own, `${outfit}: its own tie under a chain`);
        for (const neckwear of TIES) {
            assert.ok(points(outfit, neckwear) < own, `${outfit}: no tie of its own under a ${neckwear}`);
        }
    }
});

test('what covers an item chosen is told, and only when it covers it', () => {
    const covered = (look) => AM.coveredItems({schema: 'vrroom-avatar/1', ...look});
    assert.deepEqual(covered({outfit: 'suit', neckwear: 'bowtie'}), {});
    assert.deepEqual(covered({outfit: 'astronaut', neckwear: 'bowtie', wristleft: 'watch'}),
        {neckwear: 'costume', wristleft: 'costume'});
    assert.deepEqual(covered({outfit: 'astronaut'}), {}, 'nothing chosen, nothing covered');
    assert.deepEqual(covered({hair: 'long', earrings: 'hoops'}), {earrings: 'hair'});
    assert.deepEqual(covered({hat: 'hijab', earrings: 'hoops', hairflower: 'rose'}), {earrings: 'hat', hairflower: 'hat'});
    assert.deepEqual(covered({hands: 'glove', wristright: 'watch'}), {wristright: 'hands'});
    assert.deepEqual(covered({ankleleft: 'bells'}), {ankleleft: 'clothes'});
    assert.deepEqual(covered({outfit: 'summer', ankleleft: 'bells'}), {});
    assert.deepEqual(covered({outfit: 'device-laptop', neckwear: 'scarf'}), {neckwear: 'costume'});
});
