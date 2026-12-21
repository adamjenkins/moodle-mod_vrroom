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
 * Parts worn together (a design's "layers", 2026-12-22): cleanAppearance() of the lists and the value standing for
 * each, facial hair built from a list (a goatee without a moustache, a horseshoe with mutton chops), and the face
 * drawing every listed cheek, the lines of them all and the make-up merged.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarlayers.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/** Every canvas the builder made: {width, height, log}. */
const canvases = [];

/** Prototype of the stand-in canvas gradients: their colour stops go to the log of their canvas. */
const GRADIENT = {
    addColorStop(...args) {
        this.log.push(['addColorStop', ...args]);
    },
};

/**
 * A stand-in 2D context that logs every call and every property set.
 *
 * @param {Array[]} log Where the calls go: [name, ...arguments].
 * @returns {Object}
 */
const context = (log) => new Proxy({}, {
    get: (target, key) => {
        if (key in target) {
            return target[key];
        }
        if (key === 'measureText') {
            return () => ({width: 10});
        }
        if (key === 'createRadialGradient' || key === 'createLinearGradient') {
            return (...args) => {
                log.push([key, ...args]);
                const gradient = Object.create(GRADIENT);
                Object.defineProperty(gradient, 'log', {value: log, enumerable: false});
                return gradient;
            };
        }
        return (...args) => {
            log.push([key, ...args]);
        };
    },
    set: (target, key, value) => {
        target[key] = value;
        log.push(['set', key, value]);
        return true;
    },
});

globalThis.document = {
    createElement: () => {
        const canvas = {width: 0, height: 0, log: []};
        canvas.getContext = () => context(canvas.log);
        canvas.toJSON = () => ({canvas: [canvas.width, canvas.height]});
        canvases.push(canvas);
        return canvas;
    },
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

/** Width of the face canvas (px), which tells it from the label and mask canvases. */
const FACE_CANVAS_WIDTH = 192;

/**
 * A design: the defaults with some changes.
 *
 * @param {Object} changes Keys to change.
 * @returns {Object}
 */
const design = (changes) => ({...AM.DEFAULT_APPEARANCE, ...changes});

/**
 * Build an avatar and the calls of the last drawing of its face canvas.
 *
 * @param {Object} appearance Appearance.
 * @returns {{avatar: Object, ops: Array[]}}
 */
const build = (appearance) => {
    const before = canvases.length;
    const avatar = AM.createAvatar(THREE, appearance, {name: 'Test person', seed: '0123456789abcdef'});
    const face = canvases.slice(before).find((canvas) => canvas.width === FACE_CANVAS_WIDTH);
    const last = face.log.map((op) => op[0]).lastIndexOf('clearRect');
    return {avatar, ops: face.log.slice(last)};
};

/**
 * The vertices of every mesh in an object (or 0 for none).
 *
 * @param {Object|undefined} object THREE.Object3D
 * @returns {number}
 */
const vertices = (object) => {
    let count = 0;
    if (object) {
        object.traverse((child) => {
            if (child.isMesh) {
                count += child.geometry.attributes.position.count;
            }
        });
    }
    return count;
};

/**
 * The facial hair of a design: its face and lower objects, and their vertex counts.
 *
 * @param {Object} changes Keys of the design.
 * @returns {Object} {face, lower, facecount, lowercount, avatar}
 */
const beardOf = (changes) => {
    const avatar = AM.createAvatar(THREE, design({face: 'drawn', ...changes}), {name: '', seed: 'beard'});
    const face = avatar.group.getObjectByName('beardface');
    const lower = avatar.group.getObjectByName('beardlower');
    return {face, lower, facecount: vertices(face), lowercount: vertices(lower), avatar};
};

test('LAYERS has the five sets, each value of each set allowed and each allowed value in a slot', () => {
    assert.deepEqual(Object.keys(AM.LAYERS).sort(), ['beard', 'cheeks', 'lines', 'makeup', 'marks']);
    Object.entries(AM.LAYERS).forEach(([key, set]) => {
        const listed = Object.keys(set.values).sort();
        const allowed = AM.CHOICES[key].filter((value) => value !== 'none').sort();
        assert.deepEqual(listed, allowed, key);
        Object.values(set.values).forEach((slots) => slots.forEach((slot) => assert.ok(set.slots.includes(slot), key)));
    });
    assert.deepEqual([...AM.LAYERS.beard.values.full], ['beard', 'chin', 'sides']);
    assert.deepEqual([...AM.LAYERS.lines.values.deep], ['smile', 'crow', 'forehead', 'bags', 'mouth', 'frown']);
    assert.deepEqual([...AM.LAYERS.marks.values.whiskers], ['paint']);
});

test('a design without layers is cleaned as before: no layers key, its single values kept', () => {
    const old = design({beard: 'goatee', cheeks: 'pink', marks: 'mole', lines: 'laugh', makeup: 'smoky'});
    const clean = AM.cleanAppearance(old);
    assert.equal('layers' in clean, false);
    assert.deepEqual(Object.keys(clean).sort(), Object.keys(AM.DEFAULT_APPEARANCE).sort());
    assert.equal(clean.beard, 'goatee');
    assert.equal(clean.makeup, 'smoky');
    // Layers that end with no set are no layers at all: the same document as without them.
    [{}, {hair: ['short']}, {beard: 'goatee'}, {beard: null}, [], 'beard'].forEach((layers) => {
        assert.deepEqual(AM.cleanAppearance({...old, layers}), clean, JSON.stringify(layers));
    });
});

test('cleaning a list keeps only the set\'s values, once each, never none', () => {
    const clean = AM.cleanAppearance(design({layers: {beard: ['none', 'goatee', 'bogus', 5, 'goatee', null],
        cheeks: ['pink', 'pink', 'hearts'], unknown: ['x']}}));
    assert.deepEqual(clean.layers, {beard: ['goatee'], cheeks: ['pink', 'hearts']});
    // From JSON text too.
    const text = JSON.stringify(design({layers: {marks: ['mole', 'star', 'scar']}}));
    assert.deepEqual(AM.parseAppearance(text).layers, {marks: ['mole', 'star', 'scar']});
});

test('the newer of two values sharing a slot replaces the older, the order kept', () => {
    const layers = (key, list) => AM.cleanAppearance(design({layers: {[key]: list}})).layers[key];
    assert.deepEqual(layers('beard', ['goatee', 'vandyke']), ['vandyke']);
    assert.deepEqual(layers('beard', ['muttonchops', 'full']), ['full']);
    assert.deepEqual(layers('beard', ['full', 'moustache', 'sideburns']), ['moustache', 'sideburns']);
    assert.deepEqual(layers('beard', ['heavystubble', 'horseshoe', 'muttonchops']), ['heavystubble', 'horseshoe',
        'muttonchops']);
    assert.deepEqual(layers('beard', ['stubble', 'goatee', 'heavystubble']), ['goatee', 'heavystubble']);
    assert.deepEqual(layers('cheeks', ['pink', 'dimples', 'peach']), ['dimples', 'peach']);
    assert.deepEqual(layers('marks', ['star', 'mole', 'heart']), ['mole', 'heart']);
    assert.deepEqual(layers('lines', ['laugh', 'crinkle']), ['crinkle']);
    assert.deepEqual(layers('lines', ['smile', 'forehead', 'deep']), ['deep']);
    assert.deepEqual(layers('makeup', ['smoky', 'liner', 'gold', 'wing', 'lashes']), ['gold', 'wing', 'lashes']);
});

test('the single key holds the value standing for the list: most slots, ties to the earlier slot; none when empty', () => {
    const clean = (layers) => AM.cleanAppearance(design({beard: 'walrus', cheeks: 'glow', lines: 'deep', layers}));
    assert.equal(clean({beard: ['heavystubble', 'horseshoe', 'muttonchops']}).beard, 'horseshoe');
    assert.equal(clean({beard: ['moustache', 'full']}).beard, 'full');
    assert.equal(clean({beard: ['sideburns', 'soulpatch']}).beard, 'soulpatch');
    const empty = clean({beard: []});
    assert.equal(empty.beard, 'none');
    assert.deepEqual(empty.layers, {beard: []});
    assert.equal(clean({cheeks: ['hearts', 'dimples', 'pink']}).cheeks, 'pink');
    assert.equal(clean({lines: ['smile', 'crinkle']}).lines, 'crinkle');
    assert.equal(clean({lines: ['frown', 'smile']}).lines, 'smile');
    // A set without a list keeps its own value.
    assert.equal(clean({beard: ['goatee']}).cheeks, 'glow');
    assert.equal(AM.layerRepresentative('makeup', ['lashes', 'wing', 'pink']), 'pink');
});

test('a goatee worn in a list has no moustache; the same goatee alone keeps its moustache', () => {
    const alone = beardOf({beard: 'goatee'});
    const listed = beardOf({layers: {beard: ['goatee']}});
    assert.ok(alone.face && alone.face.isMesh, 'alone: a moustache on the face');
    assert.equal(listed.face, undefined, 'listed: nothing on the face');
    assert.ok(listed.lower && listed.lower.isMesh);
    assert.equal(listed.lowercount, alone.lowercount, 'the chin beard is the same');
    alone.avatar.dispose();
    listed.avatar.dispose();
});

test('a list of one moustache style is the same facial hair as the style alone', () => {
    const alone = beardOf({beard: 'horseshoe'});
    const listed = beardOf({layers: {beard: ['horseshoe']}});
    ['face', 'lower'].forEach((key) => {
        assert.ok(alone[key] && alone[key].isMesh, key);
        assert.deepEqual(Array.from(listed[key].geometry.attributes.position.array),
            Array.from(alone[key].geometry.attributes.position.array), key);
    });
    alone.avatar.dispose();
    listed.avatar.dispose();
});

test('a horseshoe with mutton chops has the parts of both', () => {
    const horseshoe = beardOf({beard: 'horseshoe'});
    const chops = beardOf({beard: 'muttonchops'});
    const both = beardOf({layers: {beard: ['horseshoe', 'muttonchops']}});
    assert.equal(both.facecount, horseshoe.facecount + chops.facecount);
    assert.equal(both.lowercount, horseshoe.lowercount + chops.lowercount);
    // One material (hair): one mesh a side.
    assert.ok(both.face.isMesh && both.lower.isMesh);
    [horseshoe, chops, both].forEach((made) => made.avatar.dispose());
});

test('stubble with a beard style is a group of two meshes, named as the mesh, each with the jaw', () => {
    const both = beardOf({layers: {beard: ['heavystubble', 'muttonchops']}});
    assert.equal(both.face, undefined);
    assert.ok(both.lower.isGroup);
    assert.equal(both.lower.children.length, 2);
    both.lower.children.forEach((mesh) => {
        assert.ok(mesh.isMesh);
        assert.equal(mesh.name, 'beardlower');
        assert.equal(mesh.geometry.morphAttributes.position.length, 1);
        assert.equal(mesh.morphTargetInfluences.length, 1);
    });
    assert.notEqual(both.lower.children[0].material, both.lower.children[1].material);
    both.avatar.dispose();
});

test('an empty beard list draws no facial hair, whatever the single key said', () => {
    const none = beardOf({beard: 'full', layers: {beard: []}});
    assert.equal(none.face, undefined);
    assert.equal(none.lower, undefined);
    none.avatar.dispose();
});

test('the mouth keeps its moustached place only under a moustache: a listed goatee has none', () => {
    const mouth = (changes) => AM.faceHeights(AM.cleanAppearance(design(changes))).MOUTH_Y;
    const bare = mouth({beard: 'none'});
    assert.notEqual(mouth({beard: 'goatee'}), bare);
    assert.equal(mouth({layers: {beard: ['goatee']}}), bare);
    assert.equal(mouth({layers: {beard: ['goatee', 'moustache']}}), mouth({beard: 'goatee'}));
    assert.equal(mouth({layers: {beard: ['heavystubble', 'muttonchops']}}), bare);
});

test('every listed cheek is drawn', () => {
    const count = (changes) => {
        const made = build(design(changes));
        made.avatar.dispose();
        return made.ops.length;
    };
    const none = count({cheeks: 'none'});
    const pink = count({cheeks: 'pink'}) - none;
    const dimples = count({cheeks: 'dimples'}) - none;
    assert.ok(pink > 0 && dimples > 0);
    assert.equal(count({layers: {cheeks: ['pink', 'dimples']}}) - none, pink + dimples);
});

test('every listed mark is drawn', () => {
    const count = (changes) => {
        const made = build(design(changes));
        made.avatar.dispose();
        return made.ops.length;
    };
    const none = count({marks: 'none'});
    const mole = count({marks: 'mole'}) - none;
    const star = count({marks: 'star'}) - none;
    assert.ok(mole > 0 && star > 0);
    assert.equal(count({layers: {marks: ['mole', 'star']}}) - none, mole + star);
});

test('listed lines draw the parts of them all: smile and crow\'s feet are the laugh lines', () => {
    const ops = (changes) => {
        const made = build(design(changes));
        made.avatar.dispose();
        return made.ops;
    };
    assert.deepEqual(ops({layers: {lines: ['smile', 'crow']}}), ops({lines: 'laugh'}));
    assert.notDeepEqual(ops({layers: {lines: ['smile', 'crow']}}), ops({lines: 'smile'}));
});

test('listed make-up merges: the shadow, the liner\'s colour over it, then the lashes', () => {
    const ops = (changes) => {
        const made = build(design(changes));
        made.avatar.dispose();
        return made.ops;
    };
    const has = (list, key, value) => list.some((op) => op[0] === 'set' && op[1] === key && op[2] === value);
    const both = ops({layers: {makeup: ['pink', 'graphic']}});
    assert.ok(has(both, 'fillStyle', '#e88aae'), 'the pink shadow');
    assert.ok(has(both, 'strokeStyle', '#1fa3c8'), 'the graphic liner\'s colour');
    assert.equal(has(ops({makeup: 'graphic'}), 'fillStyle', '#e88aae'), false);
    assert.equal(has(ops({makeup: 'pink'}), 'strokeStyle', '#1fa3c8'), false);
    assert.ok(ops({layers: {makeup: ['wing', 'lashes']}}).length > ops({makeup: 'wing'}).length, 'the lashes added');
    // A list of one is the value alone.
    assert.deepEqual(ops({layers: {makeup: ['smoky']}}), ops({makeup: 'smoky'}));
});
