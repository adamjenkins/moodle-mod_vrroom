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
 * No leg comes through a skirt or a robe in a stride (2026-12-22: the cloth ran straight from the waist to the legs'
 * outermost part and cut the bent knee above it, so walking showed bare skin through a yukata, a qipao and a kilt).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarstride.test.mjs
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

/** The cells people are looked at in (m). */
const CELL = 0.012;

/** Costumes that hang closed all round, and what of a leg may show (cells of CELL in one view). */
const CLOSED = ['yukata', 'hanbok', 'sari', 'kilt', 'skirt', 'dress', 'greekstudent', 'greekdress', 'greekteacher',
    'renaissancetunic', 'scholargown', 'housekeeper', 'eveningdress', 'workdress', 'dress1940', 'kappogi', 'coat1940'];
const MOST = 2;

/**
 * Someone walking, a time after they set out.
 *
 * @param {string} outfit Costume.
 * @param {string} body Body shape.
 * @param {number} ms How long they have walked.
 * @returns {Object} The avatar.
 */
const walking = (outfit, body, ms) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', outfit, body}, {seed: 'w'});
    a.setGround(0);
    a.setIdle(true);
    for (let z = 0; clock < 1000 + ms; clock += 33) {
        z -= 0.033 * 1.2;
        a.setPose({h: [0, 1.6, z, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
    }
    a.group.updateMatrixWorld(true);
    return a;
};

/**
 * Whether a mesh is hanging cloth.
 *
 * @param {Object} o THREE.Mesh.
 * @returns {boolean}
 */
const isCloth = (o) => o.name === 'costumecloth' || o.parent?.name === 'costumecloth';

/**
 * How many cells show a leg in front of cloth, seen level from a direction: a depth buffer of the legs and one of the
 * cloth, where the leg is nearer than cloth that is there too, below the cloth's top and above its hem.
 *
 * @param {Object} a The avatar.
 * @param {number} turn The direction (radians; 0 from in front).
 * @param {Function} under (mesh) → whether it is what must not show (default a leg).
 * @param {Function} over (mesh) → whether it is what covers it (default cloth).
 * @returns {number}
 */
const showing = (a, turn, under = (o) => ['leftleg', 'rightleg'].includes(o.name), over = isCloth) => {
    const buffers = {leg: new Map(), cloth: new Map()};
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = new THREE.Vector3();
    a.group.traverse((o) => {
        const cloth = o.isMesh && over(o);
        const leg = o.isMesh && under(o);
        if (!(cloth || leg) || !o.visible) {
            return;
        }
        const buffer = buffers[cloth ? 'cloth' : 'leg'];
        const p = o.geometry.attributes.position;
        const middle = o.position.x * s + o.position.z * c;
        const seen = Array.from({length: p.count}, (_, i) => {
            at.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
            return [at.x * c - at.z * s, at.y, at.x * s + at.z * c];
        });
        const index = o.geometry.index.array;
        for (let k = 0; k + 2 < index.length; k += 3) {
            const [p0, p1, p2] = [seen[index[k]], seen[index[k + 1]], seen[index[k + 2]]];
            const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
            // Of the cloth its near side only: under a lifted hem a leg is seen before its far side, as it should be.
            const far = (cloth || isCloth(o)) && (p0[2] + p1[2] + p2[2]) / 3 > middle;
            if (far || Math.abs(area) < 1e-9) {
                continue;
            }
            const [x0, x1] = [Math.min(p0[0], p1[0], p2[0]), Math.max(p0[0], p1[0], p2[0])];
            const [y0, y1] = [Math.min(p0[1], p1[1], p2[1]), Math.max(p0[1], p1[1], p2[1])];
            for (let i = Math.ceil(x0 / CELL); i * CELL <= x1; i++) {
                for (let j = Math.ceil(y0 / CELL); j * CELL <= y1; j++) {
                    const [x, y] = [i * CELL, j * CELL];
                    const v = ((x - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (y - p0[1])) / area;
                    const w = ((p1[0] - p0[0]) * (y - p0[1]) - (x - p0[0]) * (p1[1] - p0[1])) / area;
                    if (v >= 0 && w >= 0 && v + w <= 1) {
                        const z = p0[2] + v * (p1[2] - p0[2]) + w * (p2[2] - p0[2]);
                        const key = i + ',' + j;
                        if (!(buffer.get(key) <= z)) {
                            buffer.set(key, z);
                        }
                    }
                }
            }
        }
    });
    assert.ok(buffers.leg.size && buffers.cloth.size, 'legs and cloth seen');
    let count = 0;
    buffers.leg.forEach((z, key) => {
        const cloth = buffers.cloth.get(key);
        if (cloth !== undefined && z < cloth - 0.0005 && cloth - z < 0.09) {
            count++;
        }
    });
    return count;
};

['capsule', 'slim', 'broad'].forEach((body) => {
    test(`Walking, no leg comes through a closed skirt or robe on the ${body} body`, () => {
        const wrong = [];
        CLOSED.forEach((outfit) => {
            [2200, 2400, 2600, 2800, 3000].forEach((ms) => {
                const a = walking(outfit, body, ms);
                const most = Math.max(...[0, 0.5, -0.5, 1.57, -1.57, 3.14].map((turn) => showing(a, turn)));
                a.dispose();
                if (most > MOST) {
                    wrong.push(`${outfit} at ${ms} ms: ${most} cells (${(most * CELL * CELL * 1e4).toFixed(0)} cm²)`);
                }
            });
        });
        assert.deepEqual(wrong, []);
    });
});

test('Standing and walking, a Greek teacher\'s tunic never comes through the mantle over it', () => {
    const wrong = [];
    ['capsule', 'slim', 'broad'].forEach((body) => {
        [33, 2200, 2400, 2600, 2800, 3000].forEach((ms) => {
            const a = walking('greekteacher', body, ms);
            const [tunic, mantle] = a.group.getObjectByName('costumecloth').children;
            const most = Math.max(...[0, 0.5, -0.5, 1.57, -1.57, 3.14].map((turn) => showing(a, turn, (o) => o === tunic,
                (o) => o === mantle)));
            a.dispose();
            if (most > MOST) {
                wrong.push(`${body} at ${ms} ms: ${most} cells`);
            }
        });
    });
    assert.deepEqual(wrong, []);
});

test('A Greek teacher\'s mantle covers the left shoulder and arm and leaves the right in the tunic; others have both alike', () => {
    const sleeves = (outfit) => {
        const a = walking(outfit, 'capsule', 33);
        const colours = ['leftarm', 'rightarm'].map((name) => [].concat(a.group.getObjectByName(name).material).slice(0, 2)
            .map((m) => m.color.getHexString()));
        a.dispose();
        return colours;
    };
    const [left, right] = sleeves('greekteacher');
    assert.notDeepEqual(left, right);
    const [one, other] = sleeves('greekstudent');
    assert.deepEqual(one, other);
});
