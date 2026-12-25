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
 * A click on a plain slope walks to the place clicked; one on stairs goes to their end.
 *
 * The walk mesh says the same of both: a ramp steeper than 20 degrees. What is drawn there tells them apart: stairs have level
 * treads, a hillside, a ramp or a gangplank is tilted.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/slopeclick.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

/** @var {number} The slope rises this much (m) from z 0 to z -LONG. */
const RISE = 4;
const LONG = 9;

const mesh = (corners) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
};
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
const height = (z) => RISE * Math.max(0, Math.min(1, -z / LONG));
/** Ground, slope and hilltop, 4 m wide. */
const ground = () => [[8, 0], [0, -LONG], [-LONG, -LONG - 6]].flatMap(([from, to]) =>
    quad([-2, height(from), from], [2, height(from), from], [2, height(to), to], [-2, height(to), to]));
/** What is drawn: the same ground; or with a hump and a dip every metre; or with steps in place of the slope. */
const DRAWN = {
    slope: () => [mesh(ground())],
    bumpy: () => {
        const at = (x, z) => [x, height(z) + (z < 0 && z > -LONG ? 0.12 * Math.sin(z * 5 + x * 3) : 0), z];
        const rows = Array.from({length: 46}, (none, i) => 8 - i * 0.5);
        return [mesh(rows.slice(1).flatMap((z, i) => [-2, -1, 0, 1].flatMap((x) =>
            quad(at(x, rows[i]), at(x + 1, rows[i]), at(x + 1, z), at(x, z)))))];
    },
    stairs: () => {
        const steps = 20;
        const all = Array.from({length: steps}, (none, i) => {
            const box = new THREE.Mesh(new THREE.BoxGeometry(4, RISE / steps, LONG / steps), new THREE.MeshBasicMaterial());
            box.position.set(0, RISE * (i + 0.5) / steps, -LONG * (i + 0.5) / steps);
            box.updateMatrixWorld(true);
            return box;
        });
        return all.concat(mesh(quad([-2, 0, 8], [2, 0, 8], [2, 0, 0], [-2, 0, 0])),
            mesh(quad([-2, RISE, -LONG], [2, RISE, -LONG], [2, RISE, -LONG - 6], [-2, RISE, -LONG - 6])));
    },
    nothing: () => [],
};

const world = (drawn, stairs = null) => {
    const canvas = {addEventListener: noop, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop,
        focus: noop, style: {}, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600})};
    const root = new THREE.Group();
    root.add(mesh(ground()));
    const walk = createWalk(THREE, root);
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const obstacles = DRAWN[drawn]();
    const walker = attach(camera, canvas, {obstacles: () => obstacles, walkmesh: () => walk, isRoom: () => true,
        stairs: () => stairs});
    walker.setBounds({min: [-20, -1, -20], max: [20, 9, 20]});
    return {walker: walker, camera: camera};
};
/** Where somebody ends who clicks a point of the ground. */
const clicks = ({walker, camera}, from, z, pitch = 0) => {
    walker.teleport([0, height(from), from], 0);
    walker.setLook(0, pitch);
    walker.update(1 / 60);
    const ndc = new THREE.Vector3(0, height(z), z).project(camera);
    walker.click({x: ndc.x, y: ndc.y});
    for (let i = 0; i < 900; i++) {
        walker.update(1 / 60);
    }
    const p = walker.getPosition();
    return Array.isArray(p) ? p : [p.x, p.y, p.z];
};

['slope', 'bumpy'].forEach((drawn) => test(`bug: a click on a ${drawn} hillside walks to the place clicked`, () => {
    const place = world(drawn);
    [[2, -3], [-2, -5]].forEach(([from, to]) => {
        const at = clicks(place, from, to);
        assert.ok(Math.abs(at[2] - to) < 0.7, `${from} to ${to}: ends at ${at.map((n) => n.toFixed(2))}`);
    });
}));

test('a click on stairs still goes to their end, and so does one on what the room itself calls stairs', () => {
    const declared = [{name: 'ramp', foot: [0, 0, 0], head: [0, RISE, -LONG], width: 4}];
    [world('stairs'), world('nothing'), world('slope', declared)].forEach((place, i) => {
        const at = clicks(place, 2, -3);
        assert.ok(at[2] < -LONG && Math.abs(at[1] - RISE) < 0.1, `${i}: at the top, ${at.map((n) => n.toFixed(2))}`);
    });
});

test('the headset\'s landing and the pointer\'s hint ask the same: no stairs on a plain slope', () => {
    const point = [0, height(-3), -3];
    assert.equal(world('slope').walker.stairAt(point), null);
    assert.ok(world('stairs').walker.stairAt(point));
});
