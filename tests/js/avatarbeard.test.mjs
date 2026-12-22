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
 * No bald patch under the mouth (the owner, 2026-12-22: "When you have a full beard or a goatee or something like that,
 * there's a patch just underneath the mouth that remains bald. And it sort of looks like there's a gap in the beard").
 * The beard was built there, but inside the head: it was pressed back behind the first version's flat face screen, which
 * lies up to 6 mm under the chin of a drawn face. Every beard that covers the chin has its hair outside the skin from
 * just under the lower lip down, and none of it over the lips.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarbeard.test.mjs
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

/** How far under the mouth's height the lower lip ends (m), as avatarface draws a few mouths, small and big. */
const LIP = {neutral: 0.011, full: 0.012, smile: 0.021, teeth: 0.02};

/** The beards that cover the chin. */
const CHIN = ['goatee', 'vandyke', 'circle', 'boxed', 'full', 'long'];

/**
 * What is seen of a face from the front.
 *
 * @param {Object} look The look.
 * @param {Function} see Called with (x, y) => {hair, skin, face}: how far forward (m) the beard, the head and the drawn
 *     face are there, from the head's middle, or null.
 */
const facing = (look, see) => {
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn', hair: 'none', ...look}, {seed: 'beard'});
    a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    a.group.updateMatrixWorld(true);
    const lists = {hair: [], skin: [], face: [a.group.getObjectByName('facescreen')]};
    ['beardface', 'beardlower'].forEach((name) => {
        const part = a.group.getObjectByName(name);
        if (part) {
            part.traverse((o) => o.isMesh && lists.hair.push(o));
        }
    });
    lists.skin.push(a.group.getObjectByName('skull'));
    // The avatar's meshes are never picked in a room (their raycast() does nothing): here they are, from both sides.
    Object.values(lists).flat().forEach((mesh) => {
        delete mesh.raycast;
        mesh.material.side = THREE.DoubleSide;
    });
    // Heights and widths are the head's own (m), which is drawn a little bigger than made.
    const size = lists.skin[0].getWorldScale(new THREE.Vector3()).x;
    const ray = new THREE.Raycaster();
    const at = (list, x, y) => {
        ray.set(new THREE.Vector3(x * size, 1.6 + y * size, -2), new THREE.Vector3(0, 0, 1));
        const hit = ray.intersectObjects(list, false)[0];
        return hit ? -hit.point.z / size : null;
    };
    try {
        see((x, y) => ({hair: at(lists.hair, x, y), skin: at(lists.skin, x, y), face: at(lists.face, x, y)}));
    } finally {
        a.dispose();
    }
};

for (const beard of CHIN) {
    test(`${beard}: hair from under the lower lip down to the chin, outside the skin`, () => {
        const bald = [];
        let turn = 0;
        for (const head of AM.CHOICES.head) {
            for (const facelayout of AM.CHOICES.facelayout) {
                // A mouth for each layout and head by turns: every pair of them would take minutes.
                const mouth = Object.keys(LIP)[turn++ % 4];
                facing({beard, head, facelayout, mouth}, (at) => {
                    const height = AM.faceHeights({head, facelayout, beard}).MOUTH_Y;
                    // The chin turns under from -0.088 m.
                    for (let y = height - LIP[mouth] - 0.001; y > -0.088; y -= 0.004) {
                        for (const x of [-0.008, 0, 0.008]) {
                            const {hair, skin} = at(x, y);
                            if (hair === null || hair < skin) {
                                bald.push(`${head}/${facelayout}/${mouth} at ${x}, ${y.toFixed(3)}`);
                            }
                        }
                    }
                });
            }
        }
        assert.deepEqual(bald.slice(0, 5), [], `${bald.length} places under the mouth are bare skin`);
    });
}

test('no beard comes over the lips, whatever the mouth', () => {
    const over = [];
    for (const mouth of AM.CHOICES.mouth) {
        for (const beard of CHIN) {
            facing({beard, mouth}, (at) => {
                const height = AM.faceHeights({beard}).MOUTH_Y;
                // From the mouth's height to 2 mm above the end of its lower lip.
                for (let y = height; y > height - (LIP[mouth] || 0.01) + 0.002; y -= 0.002) {
                    const {hair, face} = at(0, y);
                    if (hair !== null && hair >= face) {
                        over.push(`${beard}, ${mouth} at ${y.toFixed(3)}`);
                    }
                }
            });
        }
    }
    assert.deepEqual(over.slice(0, 5), []);
});

test('the soul patch is seen, under every mouth', () => {
    for (const mouth of AM.CHOICES.mouth) {
        facing({beard: 'soulpatch', mouth}, (at) => {
            const height = AM.faceHeights({beard: 'soulpatch'}).MOUTH_Y;
            const seen = [];
            for (let y = height; y > height - 0.04; y -= 0.001) {
                const {hair, skin} = at(0, y);
                seen.push(hair !== null && hair > skin);
            }
            assert.ok(seen.filter(Boolean).length >= 4, `${mouth}: at least 4 mm of it`);
        });
    }
});
