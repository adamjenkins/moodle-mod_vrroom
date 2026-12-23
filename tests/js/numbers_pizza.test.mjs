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
 * Tests of the pizza machine's arithmetic: amounts in 24ths, cuts, adding and taking away (node --test).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test'; import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createKit} from '../../sim/numbers/amd/src/kit.js'; import {counted, create, CUTS, measure, OUTPUTS, PARAMS, state, WHOLE} from '../../sim/numbers/amd/src/machines/pizza.js';
const v = (n, first, second, take = 0) => ({cut: CUTS.indexOf(n), first, second, take});
test('a quarter and a half are three quarters', () => assert.deepEqual(measure(v(4, .25, .5)), {first: .25, second: .5, cut: 4, sum: .75, missing: 0, fits: 1}));
test('in halves a quarter is no whole piece', () => assert.equal(measure(v(2, .25, .5)).fits, 0));
test('three quarters less an eighth are five eighths, only from eighths on', () => { const s = state(v(8, .75, .125, 1)); assert.deepEqual(counted(s.total, s.n), {num: 5, den: 8}); assert.equal(measure(v(8, .75, .125, 1)).sum, .625); assert.equal(measure(v(4, .75, .125, 1)).fits, 0); });
test('a third and a quarter need twelfths', () => { CUTS.forEach((n) => assert.equal(measure(v(n, 1 / 3, .25)).fits, n === 12 ? 1 : 0)); const s = state(v(12, 1 / 3, .25)); assert.deepEqual(counted(s.total, 12), {num: 7, den: 12}); });
test('a value between two steps, as a hand gives it, is counted whole', () => assert.equal(measure(v(4, .2553, .49)).first, .25));
test('more cannot be taken than is there', () => { const s = state(v(4, .25, .5, 1)); assert.equal(s.enough, false); assert.equal(s.total, 0); assert.equal(measure(v(4, .25, .5, 1)).fits, 0); });
test('every output is a number at every setting, but the sum when its pieces cannot be counted', () => { for (let c = 0; c < 6; c++) for (let a = 0; a <= WHOLE; a++) for (let b = 0; b <= WHOLE; b += 3) for (const t of [0, 1]) { const m = measure({cut: c, first: a / WHOLE, second: b / WHOLE, take: t}); OUTPUTS.forEach((o) => (o === 'sum' && !m.fits ? assert.equal(m[o], '?') : assert.ok(Number.isFinite(m[o])))); } });
test('the parameters start in their steps', () => PARAMS.forEach((p) => assert.ok(Math.abs((p.start - p.min) / p.step - Math.round((p.start - p.min) / p.step)) < 1e-9)));

/**
 * The machine built without a page: its figures from left to right, as they are set, and what is drawn.
 *
 * @returns {Object} {draw(v), figures() (texts), third (the drawn things on the third plate, by their colours)}
 */
const built = () => {
    const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : () => ({width: 10})), set: (o, k, x) => {
        o[k] = x;
        return true;
    }});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const it = create(THREE, {parent, kit: createKit(THREE)});
    delete globalThis.document;
    return {parent, handles: it.handles, draw: (v) => it.draw(v, 0, true), figures: () => {
        const all = [];
        parent.traverse((o) => 'figure' in o.userData && o.position.y > 1.5 && all.push([o.position.x, o.userData.figure]));
        return all.sort((p, q) => p[0] - q[0]).map((f) => f[1]);
    }};
};

test('no figure ever vanishes: an amount that no cut names is a question', () => {
    const m = built();
    for (let a = 0; a <= WHOLE; a++) {
        m.draw(v(4, a / WHOLE, 0.5));
        assert.notEqual(m.figures()[0], '', a + '/24');
    }
    m.draw(v(4, 7 / WHOLE, 0.5));
    assert.equal(m.figures()[0], '?');
});

test('the result has a name only when its pieces can be counted; what is missing has its size', () => {
    const told = (...values) => (({sum, missing}) => [sum, missing])(measure(v(...values)));
    assert.deepEqual(told(4, 0.25, 0.5), [0.75, 0]);
    assert.deepEqual(told(2, 0.25, 0.5), ['?', 0], 'an edge meets no cut');
    assert.deepEqual(told(4, 0.25, 0.5, 1), ['?', 0.25], 'more is taken than there is');
    assert.deepEqual(told(4, 0.5, 0.5, 1), [0, 0]);
});

test('a whole pizza is one, and more than one is said so too', () => {
    const m = built();
    m.draw(v(4, 0.75, 0.25));
    assert.deepEqual(m.figures().slice(-3), ['/4/4', '=', '1']);
    m.draw(v(4, 0.75, 0.5));
    assert.deepEqual(m.figures().slice(-3), ['/5/4', '=', '1/1/4']);
});

test('no green light at a sum that only fits: whether it is the one asked for, the machine does not know', () => {
    const m = built();
    m.draw(v(4, 0.75, 0.75));
    const lights = [];
    m.parent.traverse((o) => o.isMesh && o.visible && o.material.emissive && o.material.emissiveIntensity > 0.9
        && lights.push(o.material.color.getHexString()));
    assert.deepEqual(lights.filter((c) => c === '8dff6a'), []);
});

test('all pizzas have one size, also when the answer is more than one', () => {
    const m = built();
    const sizes = () => {
        const all = [];
        m.parent.traverse((o) => {
            if (o.isInstancedMesh && o.geometry.type === 'CylinderGeometry') {
                const at = new THREE.Matrix4();
                for (let k = 0; k < o.count; k++) {
                    o.getMatrixAt(k, at);
                    all.push(Math.round(at.getMaxScaleOnAxis() * 100));
                }
            }
        });
        return all;
    };
    m.draw(v(4, 0.25, 0.5));
    assert.deepEqual(sizes(), [100, 100, 100]);
    m.draw(v(4, 0.75, 0.75));
    assert.equal(sizes().length, 4);
    assert.equal(new Set(sizes()).size, 1, sizes().join());
});

test('what is taken away is gone: the answer has as much pizza as its figure says, and a rim shows where the rest lay', () => {
    const m = built();
    const parts = (o) => o.geometry.drawRange.count / o.geometry.userData.part;
    // The 24ths of pizza that lie on the answer's plates, and those that the rim marks.
    const answer = () => {
        m.parent.updateMatrixWorld(true);
        const found = {pizza: 0, rim: 0};
        m.parent.traverse((o) => {
            if (o.isMesh && o.visible && o.getWorldPosition(new THREE.Vector3()).x > 0.4) {
                found.pizza += o.material.vertexColors ? parts(o) : 0;
                found.rim += o.name === 'taken' ? parts(o) : 0;
            }
        });
        return found;
    };
    m.draw(v(8, 0.75, 0.125, 1));
    assert.deepEqual(answer(), {pizza: 15, rim: 3});
    m.draw(v(4, 1, 1, 1));
    assert.deepEqual(answer(), {pizza: 0, rim: 24}, 'a whole less a whole is an empty plate');
    m.draw(v(4, 0.25, 0.5, 1));
    assert.deepEqual(answer(), {pizza: 0, rim: 6}, 'more is taken than there is');
    m.draw(v(8, 0.625, 0.125));
    assert.deepEqual(answer(), {pizza: 18, rim: 0});
    // The rim lies where the piece was: from the end of what is left to the edge of the first amount, clockwise from the top.
    m.draw(v(8, 0.75, 0.125, 1));
    const rim = m.parent.getObjectByName('taken');
    rim.updateMatrixWorld(true);
    const {position} = rim.geometry.attributes;
    for (let k = 0; k < rim.geometry.drawRange.count; k++) {
        const at = new THREE.Vector3().fromBufferAttribute(position, rim.geometry.index.getX(k)).applyMatrix4(rim.matrix);
        const turn = (Math.atan2(at.x, at.y) / (2 * Math.PI) + 1) % 1;
        assert.ok(turn > 0.624 && turn < 0.751, `${turn} of a turn`);
    }
});

test('a hand lets go of a slice only where some cut meets it', () => {
    const {handles} = built();
    ['first', 'second'].forEach((id) => {
        const {rests} = handles.find((h) => h.param === id);
        assert.ok(Array.isArray(rests), id);
        rests.forEach((x) => assert.ok(CUTS.some((n) => Math.abs(x * n - Math.round(x * n)) < 1e-9), `${id} ${x}`));
        [0, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1].forEach((x) => assert.ok(rests.some((y) => Math.abs(x - y) < 1e-9), `${x}`));
    });
});

test('the ring\'s numbers stand upright at every cut, the one in use at the top', () => {
    const m = built();
    CUTS.forEach((n, cut) => {
        m.draw(v(n, 0, 0));
        m.parent.updateMatrixWorld(true);
        const mesh = m.parent.getObjectByName('ring-numbers');
        const at = (i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld);
        const middles = CUTS.map((_, k) => {
            assert.ok(Math.abs(at(4 * k).y - at(4 * k + 1).y) < 1e-6 && at(4 * k + 1).x > at(4 * k).x, `${CUTS[k]} at cut ${n}`);
            return at(4 * k).add(at(4 * k + 2)).y / 2;
        });
        assert.equal(middles.indexOf(Math.max(...middles)), cut);
    });
});

test('at a glance: once every edge meets a cut, the pieces of the answer stand apart, and only then', () => {
    const m = built();
    const gaps = () => {
        const mesh = m.parent.getObjectByName('gaps');
        return mesh && mesh.visible ? mesh.count : 0;
    };
    m.draw(v(2, 0.25, 0.5));
    assert.equal(gaps(), 0, 'halves: a quarter meets no cut');
    m.draw(v(4, 0.25, 0.5));
    assert.equal(gaps(), 4, 'three pieces have four sides');
    m.draw(v(4, 0.5, 0.5));
    assert.equal(gaps(), 4, 'a whole pizza');
    m.draw(v(4, 0.75, 0.5));
    assert.equal(gaps(), 6, 'a whole one and a quarter');
    m.draw(v(4, 0.25, 0.5, 1));
    assert.equal(gaps(), 0, 'more is taken than there is');
});
