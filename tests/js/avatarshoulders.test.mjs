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
 * What a costume wears on the shoulders lies on them, on every body: the pilot's gold bars floated beside the ears, vest
 * straps and bag straps stood on edge at the top of the shoulder, shoulder boards were tilted against its slope, so
 * that only their corners were seen, and the knight's shoulder plates hung above the arms (2026-12-22).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarshoulders.test.mjs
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
const AB = await import('../../runtime/builtin/amd/src/live/avatarbody-lazy.js');
const AW = await import('../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js');

/** The bodies (avatarmodel BODIES). */
const BODIES = {capsule: {radius: 0.18, length: 0.34}, slim: {radius: 0.145, length: 0.42},
    broad: {radius: 0.225, length: 0.26}};

/** The furthest anything on the shoulders may be from them (m), and the deepest a board's corner may be inside (m). */
const MOST = 0.025;
const DEEPEST = 0.002;

/** The costumes with shoulder boards. */
const BOARDS = ['pilot', 'security', 'police', 'detective', 'explorer', 'porter'];

/** Worn further out, on purpose: a stand-up collar, a hood down the back, a scarf's roll, a pack, plates over the arm's joint (its own test). */
const OWNSHAPE = ['knight', 'wizard', 'astronaut', 'hoodie', 'wintercoat', 'cabincrew'];

/**
 * How far a point is from the torso's surface (m, negative inside), measured on its outline.
 *
 * @param {Object} body {radius, length}.
 * @param {Object} p THREE.Vector3 in the torso's frame.
 * @returns {number}
 */
const offTorso = (body, p) => {
    const half = body.length / 2 + body.radius;
    const round = Math.hypot(p.x, p.z / AB.TORSO_DEPTH);
    let far = Infinity;
    for (let k = 1; k < AB.TORSO.length; k++) {
        const [a, b] = [AB.TORSO[k - 1], AB.TORSO[k]].map(([r, t]) => [r * body.radius, t * half]);
        const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
        const g = Math.max(0, Math.min(1, ((round - a[0]) * dr + (p.y - a[1]) * dy) / (dr * dr + dy * dy)));
        far = Math.min(far, Math.hypot(round - a[0] - g * dr, p.y - a[1] - g * dy));
    }
    return round < AB.torsoRadiusAt(body, p.y) ? -far : far;
};

/**
 * The corners of a costume's parts on the shoulders, in the torso's frame.
 *
 * @param {string} outfit Costume id.
 * @param {string} shape Body shape.
 * @returns {Object[]} THREE.Vector3 each
 */
const onShoulders = (outfit, shape) => {
    const body = BODIES[shape];
    const half = body.length / 2 + body.radius;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn', body: shape, outfit: outfit}, {seed: 'sh'});
    a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    a.group.updateMatrixWorld(true);
    const torso = a.group.getObjectByName('torso');
    const back = torso.matrixWorld.clone().invert();
    const found = [];
    torso.traverse((o) => {
        if (o.isMesh && !['torsobody', 'torsohips', 'accessories'].includes(o.name)) {
            const pos = o.geometry.attributes.position;
            const to = back.clone().multiply(o.matrixWorld);
            for (let i = 0; i < pos.count; i++) {
                const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(to);
                // Clear of the collar (it stands up the neck), above the chest pockets; or anywhere above the body.
                if ((Math.abs(p.x) > body.radius * 0.35 && Math.hypot(p.x, p.z) > 0.09 && p.y > half * 0.66) || p.y > half * 1.25) {
                    found.push(p);
                }
            }
        }
    });
    a.dispose();
    return found;
};

Object.keys(BODIES).forEach((shape) => {
    test(`Nothing worn on the shoulders of the ${shape} body stands off them, in any costume`, () => {
        const wrong = [];
        AW.COSTUMES.filter((id) => !OWNSHAPE.includes(id)).forEach((id) => {
            const off = onShoulders(id, shape).map((p) => offTorso(BODIES[shape], p));
            const most = Math.max(0, ...off);
            if (most > MOST) {
                wrong.push(`${id}: ${(most * 100).toFixed(1)} cm off`);
            }
        });
        assert.deepEqual(wrong, []);
    });

    test(`Shoulder boards lie on the ${shape} body's shoulders whole, no corner inside them`, () => {
        const wrong = [];
        BOARDS.forEach((id) => {
            const boards = onShoulders(id, shape).filter((p) => Math.abs(p.x) > BODIES[shape].radius * 0.5);
            const least = Math.min(...boards.map((p) => offTorso(BODIES[shape], p)));
            if (!boards.length || least < -DEEPEST) {
                wrong.push(`${id}: ${(-least * 100).toFixed(1)} cm inside`);
            }
        });
        assert.deepEqual(wrong, []);
    });

    test(`A strap lies flat over the shoulder of the ${shape} body, not on edge`, () => {
        const half = BODIES[shape].length / 2 + BODIES[shape].radius;
        const wrong = [];
        ['security', 'police', 'builder', 'farmer', 'postal', 'captain', 'sari'].forEach((id) => {
            const top = onShoulders(id, shape).filter((p) => p.y > half * 0.8);
            assert.ok(top.length > 8, `${id} has something on the shoulder`);
            const worst = Math.max(...top.map((p) => offTorso(BODIES[shape], p)));
            if (worst > 0.02) {
                wrong.push(`${id}: an edge ${(worst * 100).toFixed(1)} cm off the shoulder`);
            }
        });
        assert.deepEqual(wrong, []);
    });

    test(`The knight's shoulder plates sit on the arms of the ${shape} body`, () => {
        const body = BODIES[shape];
        const [x, y] = AB.shoulderPoint(body);
        const plates = onShoulders('knight', shape).filter((p) => Math.abs(p.x) > body.radius * 0.87);
        assert.ok(plates.length > 20, 'the plates are there');
        const reach = plates.map((p) => Math.hypot(Math.abs(p.x) + x, p.y - y, p.z));
        const highest = Math.max(...plates.map((p) => p.y - y));
        const lowest = Math.min(...plates.map((p) => p.y - y));
        assert.ok(Math.max(...reach) < 0.085, `a plate reaches ${(Math.max(...reach) * 100).toFixed(1)} cm from the joint`);
        assert.ok(highest < 0.066, `a plate is ${(highest * 100).toFixed(1)} cm above the joint`);
        assert.ok(lowest < 0.02, `a plate's edge hangs ${(lowest * 100).toFixed(1)} cm above the joint`);
    });
});
