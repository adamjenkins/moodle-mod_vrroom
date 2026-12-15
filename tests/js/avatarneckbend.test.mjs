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
 * The neck never folds where it bends: a tube bent tighter than its own radius folds on the inside of the bend, and its
 * rings there hang back past the ring before them (dev-docs OPEN-BUG-neck-back-jump-2026-12-15: the qipao seated back
 * with a neck x 1.08, its back folding down over the collar's top edge, 6-10 mm outside it).
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarneckbend.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const BODY = await import('../../runtime/builtin/amd/src/live/avatarbody-lazy.js');

/**
 * How far the neck folds back at its worst, outside the head: how far any point of a ring lies behind the plane of the
 * ring before it (m; 0 when every ring is wholly beyond the one before).
 *
 * @param {Object} s The neck's state (place()).
 * @returns {{fold: number, ring: number}}
 */
const foldOf = (s) => {
    const {neck, bend} = BODY.createNeck(THREE);
    bend.place(s);
    const p = neck.geometry.attributes.position;
    const sides = 18;
    const rings = (p.count - 1) / sides;
    const at = (r, i) => new THREE.Vector3().fromBufferAttribute(p, r * sides + i);
    const centre = (r) => Array.from({length: sides}, (_, i) => at(r, i)).reduce((a, v) => a.add(v), new THREE.Vector3())
        .multiplyScalar(1 / sides);
    const head = new THREE.Vector3(...s.head);
    let fold = 0;
    let ring = -1;
    for (let r = 0; r + 1 < rings; r++) {
        // The way on along the neck at this ring: square to the ring, towards the next.
        const normal = new THREE.Vector3().crossVectors(at(r, 0).sub(centre(r)), at(r, Math.floor(sides / 4)).sub(centre(r))).normalize();
        if (normal.dot(centre(r + 1).sub(centre(r))) < 0) {
            normal.negate();
        }
        // Every point of the next ring lies beyond this ring's plane; one behind it is a fold.
        // Inside the head no one sees it (the neck's top end is closed in there).
        for (let i = 0; i < sides; i++) {
            if (at(r + 1, i).distanceTo(head) < s.headradius) {
                continue;
            }
            const back = -at(r + 1, i).sub(centre(r)).dot(normal);
            if (back > fold) {
                fold = back;
                ring = r + 1;
            }
        }
    }
    neck.geometry.dispose();
    assert.ok(Number.isFinite(fold) && ring !== -2, 'the fold is measured');
    return {fold: fold, ring: ring};
};

// The qipao seated back, reading its watch (seed neck-n, 9.7 s): the neck's state then, its radius x 1.08 (probe of
// 2026-12-15). Its back folded down over the collar's top edge.
const QIPAO_BACK = {foot: [-0.0148, 1.0933, 0.1427], up: [-0.0461, 0.9805, 0.1911], side: [0.9989, 0.0471, -0.0005],
    head: [-0.0252, 1.2912, 0.2080], headradius: 0.132, turn: [-0.1798, 0.0036, 0.0482, 0.9825]};

test('the neck does not fold seated back at a neck 8 % wider (the qipao on a bench reading its watch)', () => {
    [1.0, 1.08, 1.13].forEach((k) => {
        const {fold, ring} = foldOf({...QIPAO_BACK, radius: 0.056 * k});
        assert.ok(fold <= 0, `x ${k}: ring ${ring} folds back ${(fold * 1000).toFixed(1)} mm past the one before`);
    });
});

test('the neck does not fold for any head within reach: behind, ahead, aside, nodding, at any neck width', () => {
    const bad = [];
    const foot = [0, 1.1, 0];
    [0.9, 1.0, 1.08, 1.15, 1.3].forEach((k) => {
        [-0.08, -0.04, 0, 0.04, 0.08].forEach((dz) => {
            [-0.06, 0, 0.06].forEach((dx) => {
                [-0.5, -0.25, 0, 0.25, 0.5].forEach((pitch) => {
                    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, dx * 4));
                    const s = {foot: foot, up: [0, 1, 0], side: [1, 0, 0], head: [dx, 1.29, dz], headradius: 0.132,
                        turn: turn.toArray(), radius: 0.056 * k};
                    const {fold, ring} = foldOf(s);
                    if (fold > 0) {
                        bad.push(`x${k} head ${dx},${dz} pitch ${pitch}: ring ${ring} ${(fold * 1000).toFixed(1)} mm`);
                    }
                });
            });
        });
    });
    assert.equal(bad.length, 0, `${bad.length} folds: ${bad.slice(0, 8).join('; ')}`);
});
