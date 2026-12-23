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
 * Tests of the name tag over a person's head (vrroomruntime_builtin/live/avatarmodel-lazy): a long name stands whole on two
 * lines, a short one on one line as before.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/nametag.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/** What was written on every canvas, newest last: {canvas, text, y, size}. */
const written = [];
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' ? 10 : nothing), apply: () => nothing});
// A page whose letters are 0.6 of their size wide, and a Japanese one as wide as it is high.
const widthOf = (text, size) => Array.from(text).reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2fff ? 1 : 0.6) * size, 0);
const contextOf = (canvas) => {
    const own = {font: '600 10px sans-serif'};
    const size = () => Number(/(\d+)px/.exec(own.font)[1]);
    own.measureText = (text) => ({width: widthOf(text, size())});
    own.fillText = (text, x, y) => written.push({canvas, text, y, size: size()});
    own.clearRect = () => {
        written.splice(0, written.length, ...written.filter((w) => w.canvas !== canvas));
    };
    return new Proxy(own, {get: (target, key) => (key in target ? target[key] : nothing), set: (target, key, value) => {
        target[key] = value;
        return true;
    }});
};
globalThis.document = {createElement: () => {
    const canvas = {width: 0, height: 0};
    const context = contextOf(canvas);
    canvas.getContext = () => context;
    return canvas;
}};
globalThis.window = globalThis.window || globalThis;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createAvatar} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

const still = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
const person = (name) => {
    const avatar = createAvatar(THREE, null, {seed: 'tag', name});
    avatar.setPose(still, '3d');
    const label = avatar.group.getObjectByName('label');
    const lines = () => written.filter((w) => w.canvas === label.material.map.image);
    const from = (distance) => {
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(0, 1.9, -distance);
        camera.updateMatrixWorld(true);
        label.onBeforeRender(null, null, camera);
        return {foot: label.position.y - label.scale.y * label.center.y,
            top: label.position.y + label.scale.y * (1 - label.center.y), wide: label.scale.x, tall: label.scale.y};
    };
    return {avatar, label, lines, from};
};

test('a long name stands whole on two lines, broken between words, and is not cut', () => {
    const p = person('The Keeper of the Unwritten Library');
    try {
        const lines = p.lines();
        assert.deepEqual(lines.map((l) => l.text), ['The Keeper of the', 'Unwritten Library']);
        assert.ok(lines[1].y - lines[0].y >= lines[0].size, 'the lines stand clear of each other');
        assert.equal(lines[0].size, lines[1].size);
        assert.ok(lines[0].size >= 18, 'and can be read: ' + lines[0].size);
    } finally {
        p.avatar.dispose();
    }
});

test('a name without spaces is broken too; only one too long for two lines ends in an ellipsis', () => {
    [['アレクサンドラ・コンスタンチノープル先生', 2], ['x'.repeat(90), 2]].forEach(([name, count]) => {
        const p = person(name);
        try {
            const lines = p.lines();
            assert.equal(lines.length, count);
            const all = lines.map((l) => l.text).join('');
            assert.equal(all, name.length < 48 ? name : 'x'.repeat(48) + '…');
            lines.forEach((l) => assert.ok(widthOf(l.text, l.size) <= 256 - 48 + 1e-6 || l.size === 14, 'on the plate'));
        } finally {
            p.avatar.dispose();
        }
    });
});

test('a short name keeps its one line and its size', () => {
    const p = person('Ticket inspector');
    try {
        assert.deepEqual(p.lines().map((l) => [l.text, l.y]), [['Ticket inspector', 33]]);
        const near = p.from(1.6);
        assert.deepEqual([near.wide, near.tall], [0.6, 0.15]);
        assert.equal(p.label.material.map.image.height, 128);
    } finally {
        p.avatar.dispose();
    }
});

test('a tag of two lines grows upwards: its foot stays over the head, the marks and the ring go above it', () => {
    const one = person('Ana');
    const two = person('The Keeper of the Unwritten Library');
    try {
        two.avatar.setMutedMark('everyone');
        two.avatar.setPose(still, '3d');
        const marks = two.avatar.group.getObjectByName('marks');
        const ring = two.avatar.group.getObjectByName('ring');
        [1.6, 6, 9].forEach((d) => {
            const a = one.from(d);
            const b = two.from(d);
            assert.ok(Math.abs(a.foot - b.foot) < 1e-9, d + ' m: the foot where it was');
            assert.ok(b.top > a.top + 0.03, d + ' m: higher');
            assert.ok(marks.position.y > b.top, d + ' m: the marks above it');
            assert.ok(ring.position.y > b.top, d + ' m: the ring above it');
            const image = two.label.material.map.image;
            assert.ok(Math.abs(b.wide / b.tall - image.width / image.height) < 1e-9, 'the letters keep their shape');
        });
        // Another name, one line again.
        two.avatar.setName('Ana');
        const a = one.from(1.6);
        const b = two.from(1.6);
        assert.deepEqual([b.foot, b.top, b.tall], [a.foot, a.top, a.tall]);
        assert.deepEqual(two.lines().map((l) => l.text), ['Ana']);
    } finally {
        one.avatar.dispose();
        two.avatar.dispose();
    }
});

test('a very long name with spaces is broken at one of them, never inside a word', () => {
    ['Christopher Montgomery-Featherstonehaugh', 'María Fernanda de los Ángeles Rodríguez Echeverría'].forEach((name) => {
        const p = person(name);
        try {
            const [first, second] = p.lines();
            assert.ok(name.startsWith(first.text + ' '), 'whole words: ' + first.text);
            const rest = name.slice(first.text.length + 1);
            const begins = second.text.replace(/…$/, '');
            assert.ok(rest.startsWith(begins) && begins.length > 15, second.text);
            assert.ok(widthOf(second.text, second.size) <= 218, 'on the plate: ' + second.text);
        } finally {
            p.avatar.dispose();
        }
    });
});
