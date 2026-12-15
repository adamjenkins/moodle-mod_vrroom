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
 * Walking along a row of seats past someone sitting in it (MAVR Overseer, 2026-12-15: "the ride-in fallback goes over the
 * seat backs ... find why the walk finds no way from the row behind, and fix the route so it walks via the aisle").
 * In the raked lecture hall (cm 1152) two of the audience sit in row 2, at x -3.68 and 3.68: each character was a post of
 * a standing person's radius at its seat, and with the walker's own radius that closed the strip in front of the row on
 * both sides. From seat 23's standing point no walk reached either aisle, and a click on seat 8, the row in front, rode
 * there over the backrests; from the aisle the same click walked. Here: the room's own walk mesh and model, the grid as
 * controls.js builds it, and the audience's posts as characters.js gives them.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/rowpast.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.self = globalThis;
globalThis.window = globalThis;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createWalk, WALK_STEP} = await import('../../runtime/builtin/amd/src/environment.js');
const {createNav} = await import('../../runtime/builtin/amd/src/nav.js');
const {postOf} = await import('../../runtime/builtin/amd/src/characters.js');

const ROOT = new URL('../../environments/builtin/', import.meta.url);
const hall = JSON.parse(readFileSync(new URL('environments.json', ROOT))).rooms['raked-lecture-hall'];

/**
 * A model of the room's.
 *
 * @param {string} file Its file name.
 * @returns {Promise<Object>} The glTF.
 */
const load = (file) => new Promise((resolve, reject) => {
    const buf = readFileSync(new URL(hall.file.replace(/room\.glb$/, file), ROOT));
    new THREE.GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject);
});

const walk = createWalk(THREE, (await load('walk.glb')).scene);
const model = (await load('room.glb')).scene;
model.updateMatrixWorld(true);
const meshes = [];
model.traverseVisible((n) => n.isMesh && meshes.push(n));

// The audience of cm 1152 where it sits in rows 1 to 4 (seats 15, 17, 29, 44, 47, 48, 55; the technician on seat 1), as
// characters.js places a seated character: at the seat's point, its floor the seat's standing point's.
const seated = [1, 15, 17, 29, 44, 47, 48, 55].map((n) => {
    const seat = hall.seats[n - 1];
    return {at: seat.position.slice(), seated: true, floor: Number(seat.approach[1])};
});

/**
 * The walker's grid with these people in the room, built (as controls.js's: its rays, step and the room's walkclear).
 *
 * @param {Object[]} people Characters {at, seated, floor}.
 * @returns {Promise<Object>} The nav.
 */
const grid = async(people) => {
    const posts = people.map(postOf);
    const nav = createNav(THREE, {obstacles: () => meshes, posts: () => posts, walkmesh: () => walk, bounds: () => hall.bounds,
        step: WALK_STEP, rays: () => [0.5, 1.1], walkclear: () => Number(hall.walkclear) || 0, isRoom: () => true});
    for (let i = 0; i < 600 && !nav.isReady(); i++) {
        nav.ensure();
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(nav.isReady(), 'the grid is built');
    return nav;
};

/**
 * The walk from one seat's standing point to another's (as seats.js asks for it: the goal's floor near its height).
 *
 * @param {Object} nav The grid.
 * @param {number} from The seat number stood at.
 * @param {number} to The seat number clicked.
 * @returns {Object|null} The path.
 */
const between = (nav, from, to) => {
    const a = hall.seats[from - 1].approach.map(Number);
    const b = hall.seats[to - 1].approach.map(Number);
    const ay = walk.heightAt(a[0], a[2], a[1]);
    const by = walk.heightAt(b[0], b[2], b[1]);
    return nav.findPath([a[0], ay, a[2]], [b[0], by, b[2]]);
};

test('in the lecture hall with its audience seated, a walk from a row to a seat in another row goes along the row past '
    + 'the people sitting in it and round by an aisle', async() => {
    const nav = await grid(seated);
    const bad = [];
    // Row 2 (seat 23) to row 1 (seat 8); row 4 (seat 50) to row 3 (seat 37, in front of it); row 1 to row 2.
    [[23, 8], [50, 37], [8, 23]].forEach(([from, to]) => {
        const path = between(nav, from, to);
        if (!path) {
            bad.push(`seat ${from} to seat ${to}: no way`);
            return;
        }
        // By an aisle: the hall's aisles are beyond the rows' ends (|x| over 4.2 m); never straight over a row's backs.
        const aisle = Math.max(...path.points.map((p) => Math.abs(p[0])));
        console.log(`seat ${from} to seat ${to}: ${path.points.length} points, ${path.length.toFixed(1)} m, out to |x| ` +
            `${aisle.toFixed(2)}`);
        if (aisle < 4.2) {
            bad.push(`seat ${from} to seat ${to}: not by an aisle (|x| ${aisle.toFixed(2)} at most)`);
        }
        // Past the people sitting there, never through them (MAVR Overseer, 2026-12-15: "a route never passes within
        // 0.25 m of a seated audience member's seat point"): every straight stretch, in plan.
        const pts = path.points;
        seated.forEach((person) => {
            for (let k = 1; k < pts.length; k++) {
                const [ax, az, bx, bz] = [pts[k - 1][0], pts[k - 1][2], pts[k][0], pts[k][2]];
                const len2 = (bx - ax) ** 2 + (bz - az) ** 2;
                const t = len2 > 0 ? Math.max(0, Math.min(1, ((person.at[0] - ax) * (bx - ax) + (person.at[2] - az) *
                    (bz - az)) / len2)) : 0;
                const gap = Math.hypot(ax + (bx - ax) * t - person.at[0], az + (bz - az) * t - person.at[2]);
                if (gap < 0.25) {
                    bad.push(`seat ${from} to seat ${to}: ${gap.toFixed(2)} m from someone seated at ${person.at[0]}, ` +
                        `${person.at[2]}`);
                }
            }
        });
    });
    nav.dispose();
    assert.deepEqual(bad, [], bad.join('; '));
});
