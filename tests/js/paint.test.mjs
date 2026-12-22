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
 * Painting on walls (vrroomruntime_builtin/paint, mod_vrroom/editor_paint-lazy): the same line gives the same picture
 * everywhere; drips run down whichever way a painting is turned, and not on a floor; the sheet holds all the paint; a
 * painting lies flat on any wall, floor or ceiling; lines go on one painting while the surface is the same; rubbing out;
 * sizing; and what the editor makes the server's limits take (room_paint.php read here).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/paint.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STRINGS} from './support/lang-en.mjs';

globalThis.window = globalThis.window || globalThis;

/** What was drawn: every call on every canvas, in order. */
let calls = [];
const context = (canvas) => new Proxy({canvas}, {
    get: (t, k) => {
        if (k in t) {
            return t[k];
        }
        return (...args) => {
            calls.push([k, ...args.filter((a) => typeof a === 'number').map((a) => Math.round(a * 1000) / 1000)]);
            return k === 'createImageData' ? {data: new Uint8ClampedArray(args[0] * args[1] * 4)} : {addColorStop: () => undefined};
        };
    },
    set: (t, k, v) => {
        t[k] = v;
        return true;
    },
});
globalThis.document = {createElement: () => {
    const canvas = {width: 0, height: 0, toJSON: () => ({})};
    canvas.getContext = () => context(canvas);
    return canvas;
}};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const PAINT = await import('../../runtime/builtin/amd/src/paint.js');
const EDITOR = await import('../../amd/src/editor_paint-lazy.js');

const MARKS = await import('../../runtime/builtin/amd/src/paintmarks.js');

/** Every thickness the editor gives a mark or a word. */
const thicknesses = () => PAINT.TOOLS.flatMap((tool) => Object.entries(PAINT.HIGH).flatMap(([sort, highs]) =>
    highs.map((high) => Math.round(high * PAINT.THICK[sort][tool]))));

const {textOf} = await import('../../runtime/builtin/amd/src/listview.js');
const {messageText} = await import('../../amd/src/editor_labels-lazy.js');

const V = (...p) => new THREE.Vector3(...p);
const spray = (points, more = {}) => ({tool: 'spray', colour: '#d3202f', size: 80, seed: 1234, points, ...more});

test('the same line and seed are drawn the same, another seed otherwise', () => {
    const draw = (seed) => {
        calls = [];
        const lines = [spray([0, 0, 900, 100, 1200, 700], {seed})];
        PAINT.drawLines(lines, PAINT.sheetOf(lines, [0, -1]), 0.4, [0, -1]);
        return JSON.stringify(calls);
    };
    assert.equal(draw(77), draw(77));
    assert.notEqual(draw(77), draw(78));
});

test('a line that grows keeps the steps, so the speckles and drips, it has', () => {
    const short = PAINT.along([[0, 0], [100, 0]], 7);
    const long = PAINT.along([[0, 0], [100, 0], [160, 80]], 7);
    assert.deepEqual(long.slice(0, short.length - 1), short.slice(0, -1));
    // Even steps, whatever points the line is given by.
    assert.deepEqual(PAINT.along([[0, 0], [33, 0], [100, 0]], 7).map((p) => Math.round(p[0])), short.map((p) => Math.round(p[0])));
});

test('down on a painting is the room\'s down, however it is turned; none on a floor or a ceiling', () => {
    const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));
    near(PAINT.downOn([0, 0, 0]), [0, -1]);
    near(PAINT.downOn([0, 90, 0]), [0, -1]);
    near(PAINT.downOn([0, 0, 90]), [-1, 0]);
    near(PAINT.downOn([0, 137, 180]), [0, 1]);
    near(PAINT.downOn([-90, 0, 0]), [0, 0]);
    near(PAINT.downOn([90, 0, 0]), [0, 0]);
    // And as three.js turns it.
    [[12, 40, 77], [-30, 200, 10]].forEach((rotation) => {
        const frame = EDITOR.frameOf(THREE, {position: [0, 0, 0], rotation});
        const down = V(0, -1, 0).applyMatrix4(frame.invert());
        near(PAINT.downOn(rotation), [down.x, down.y]);
    });
});

test('a sheet holds what goes beyond the line: the spray\'s cloud, its drips below', () => {
    const box = PAINT.sheetOf([spray([0, 0, 500, 0])], [0, -1]);
    assert.ok(box.left <= -128 && box.right >= 628 && box.top >= 128, JSON.stringify(box));
    assert.ok(box.bottom <= -80 * 3, 'room for a drip');
    assert.ok(PAINT.sheetOf([spray([0, 0, 500, 0])], [0, 0]).bottom > -200, 'none on a floor');
    assert.equal(PAINT.sheetOf([], [0, -1]), null);
});

test('fewer points for the same line', () => {
    const wave = Array.from({length: 200}, (_, i) => [i * 5, Math.round(100 * Math.sin(i / 20))]);
    const few = PAINT.simplify(wave, 2);
    assert.ok(few.length < 60 && few.length > 8, `${few.length} points`);
    assert.deepEqual([few[0], few[few.length - 1]], [wave[0], wave[199]]);
    assert.deepEqual(PAINT.simplify([[0, 0], [5, 0], [9, 0]], 1), [[0, 0], [9, 0]]);
    // Out and back again is no point at all, but a line.
    assert.equal(PAINT.simplify([[0, 0], [50, 0], [0, 0]], 1).length, 3);
});

test('a painting faces out of any wall, upright; on a floor its top is the way one looks', () => {
    const axes = (rotation) => {
        const frame = EDITOR.frameOf(THREE, {position: [0, 0, 0], rotation});
        return [0, 1, 2].map((i) => V().setFromMatrixColumn(frame, i));
    };
    [V(0, 0, 1), V(1, 0, 0), V(-1, 0, 0.3), V(0.2, 0.3, -1)].forEach((normal) => {
        const [x, y, z] = axes(EDITOR.rotationOn(THREE, normal, V(0, 0, -1)));
        assert.ok(z.dot(normal.clone().normalize()) > 0.99999, 'out of the wall');
        assert.ok(y.y > 0.9 && Math.abs(x.y) < 1e-4, 'upright');
    });
    const [, top, out] = axes(EDITOR.rotationOn(THREE, V(0, 1, 0), V(1, -0.4, 0)));
    assert.ok(out.y > 0.99999 && top.x > 0.99999);
    const [, near, below] = axes(EDITOR.rotationOn(THREE, V(0, -1, 0), V(1, 0.4, 0)));
    assert.ok(below.y < -0.99999 && near.x < -0.99999, 'on a ceiling the near side is up');
    // Looking straight down there is still a way up.
    assert.ok(EDITOR.rotationOn(THREE, V(0, 1, 0), V(0, -1, 0)).every(Number.isFinite));
});

test('one paints in the room and near it, not on the sky or the hills round it', () => {
    // The fire station's bounds, and where its sky took an arrow.
    const bounds = {min: [-9, 0, -9], max: [14, 3.6, 14]};
    assert.equal(EDITOR.canPaintAt(V(1, 3.2, 6.3), bounds), true, 'its front wall');
    assert.equal(EDITOR.canPaintAt(V(-25, 1, 30), bounds), true, 'a fence across the yard');
    assert.equal(EDITOR.canPaintAt(V(-174.25, 51.95, -162.39), bounds), false, 'the sky');
    assert.equal(EDITOR.canPaintAt(V(0, 1, 900), null), true, 'a room without bounds');
});

test('a line goes on the painting begun on that wall; another wall, a step in it or a full painting begins one', () => {
    const item = {kind: 'paint', position: [2, 1.5, -3], rotation: [0, 0, 0], lines: [spray([0, 0, 100, 0])]};
    const on = (point, normal = V(0, 0, 1)) => EDITOR.goesOn(THREE, item, {point, normal});
    assert.equal(on(V(3, 1, -3)), true);
    assert.equal(on(V(3, 1, -2.9)), false, 'a step in the wall');
    assert.equal(on(V(3, 1, -3), V(1, 0, 0)), false, 'round the corner');
    assert.equal(on(V(12, 1, -3)), false, 'too far along');
    assert.equal(EDITOR.goesOn(THREE, {...item, lines: Array.from({length: PAINT.LIMITS.lines}, () => spray([0, 0]))},
        {point: V(3, 1, -3), normal: V(0, 0, 1)}), false, 'full');
    // Whole millimetres from its middle.
    assert.deepEqual(EDITOR.pointsOn(THREE, item, [V(2.25, 1.4, -3), V(3, 1.4, -3)], 80), [250, -100, 1000, -100]);
});

test('a room\'s paintings: a new one, a line more on it, rubbed out line by line; no more than the most', () => {
    const scene = {};
    const fresh = {id: 'pa-1', name: 'Paint 1', position: [0, 1, 0], rotation: [0, 0, 0], light: 0.4, unlit: false};
    assert.equal(EDITOR.addLine(scene, null, fresh, spray([0, 0])), 'pa-1');
    assert.equal(EDITOR.addLine(scene, 'pa-1', fresh, spray([5, 5])), 'pa-1');
    assert.equal(scene.interactables.length, 1);
    assert.equal(scene.interactables[0].lines.length, 2);
    assert.equal(EDITOR.rubOut(scene, 'pa-1', 7), false);
    assert.equal(EDITOR.rubOut(scene, 'pa-1', 0), true);
    assert.deepEqual(scene.interactables[0].lines[0].points, [5, 5]);
    assert.equal(EDITOR.rubOut(scene, 'pa-1', 0), true);
    assert.equal(scene.interactables.length, 0, 'gone with its last line');
    for (let i = 0; i < PAINT.LIMITS.paintings; i++) {
        assert.ok(EDITOR.addLine(scene, null, {...fresh, id: `pa-${i}`}, spray([0, 0])));
    }
    assert.equal(EDITOR.addLine(scene, null, fresh, spray([0, 0])), null);
});

test('a new painting has its handle in its middle, its lines where they were drawn', () => {
    const fresh = {position: [2, 1, -3], rotation: [0, 90, 0]};
    const lines = [spray([0, 0, 1000, 200]), spray([1000, 200, 600, 600])];
    const where = (item, line, i) => V(line.points[i] / 1000, line.points[i + 1] / 1000, 0)
        .applyMatrix4(EDITOR.frameOf(THREE, item));
    const before = where(fresh, lines[1], 2);
    EDITOR.centre(THREE, fresh, lines);
    assert.deepEqual(fresh.position, [2, 1.3, -3.5]);
    assert.deepEqual(lines[0].points, [-500, -300, 500, -100]);
    assert.ok(where(fresh, lines[1], 2).distanceTo(before) < 0.002);
});

test('the line under a point, the last drawn first', () => {
    const lines = [spray([0, 0, 1000, 0]), spray([500, -300, 500, 300])];
    assert.equal(PAINT.lineAt(lines, 500, 0), 1);
    assert.equal(PAINT.lineAt(lines, 100, 30), 0);
    assert.equal(PAINT.lineAt(lines, 100, 200), -1);
});

test('a mark and a word are lines of the hand; the same seed the same ones; unknown ones none', () => {
    const made = (more) => ({kind: 'paint', tool: 'spray', colour: '#d3202f', size: 78, seed: 99, high: 600, ...more});
    assert.equal(MARKS.MARKS[0], 'arrow', 'the arrow is offered first');
    MARKS.MARKS.forEach((mark) => {
        const lines = PAINT.linesOf(made({mark}));
        assert.ok(lines.length > 0, mark);
        const box = PAINT.sheetOf(lines.map((line) => ({...line, tool: 'marker', size: 1})), [0, 0]);
        assert.ok(Math.max(box.right, -box.left, box.top, -box.bottom) < 340, `${mark} is about its height across`);
    });
    // An arrow's head is at its right: that is the way it is pulled.
    const head = PAINT.linesOf(made({mark: 'arrow'}))[1].points;
    assert.ok(head[2] > 280 && Math.abs(head[3]) < 30);
    assert.deepEqual(PAINT.linesOf(made({text: 'Look up!'})), PAINT.linesOf(made({text: ' Look up! '})));
    assert.notDeepEqual(PAINT.linesOf(made({text: 'Look'})), PAINT.linesOf(made({text: 'Look', seed: 5})));
    assert.equal(MARKS.canLetter('Which way? 3 km (left)'), true);
    // Letters without strokes: the whole word in one, with a box to be hit in.
    const word = PAINT.linesOf(made({text: '左へ'}));
    assert.deepEqual([word.length, word[0].text], [1, '左へ']);
    assert.equal(PAINT.lineAt(word, 10, 10), 0);
    assert.ok(PAINT.sheetOf(word, [0, -1]).right >= word[0].wide / 2);
    [{mark: 'skull'}, {mark: 'toString'}, {text: '   '}, {}].forEach((more) => assert.deepEqual(PAINT.linesOf(made(more)), []));
});

test('an arrow turned on its wall still lies on it; a mark is put, sized and rubbed out as one', () => {
    [V(0, 0, 1), V(1, 0, 0.2), V(0, 1, 0)].forEach((normal) => {
        const flat = EDITOR.rotationOn(THREE, normal, V(0, 0, -1));
        const frame = (rotation) => EDITOR.frameOf(THREE, {position: [0, 0, 0], rotation});
        const axis = (rotation, i) => V().setFromMatrixColumn(frame(rotation), i);
        const now = EDITOR.turned(THREE, flat, Math.PI / 3);
        assert.ok(axis(now, 2).dot(axis(flat, 2)) > 0.999999);
        assert.ok(Math.abs(axis(now, 0).dot(axis(flat, 0)) - 0.5) < 1e-4);
    });
    const scene = {};
    const made = {id: 'pa-1', kind: 'paint', mark: 'arrow', tool: 'chalk', colour: '#f4f4ef', size: 30, seed: 4, high: 600};
    assert.equal(EDITOR.addMade(scene, {...made}), true);
    assert.equal(PAINT.scalePaint(scene.interactables[0], 1.5), true);
    assert.deepEqual([scene.interactables[0].high, scene.interactables[0].size], [900, 45]);
    assert.equal(PAINT.scalePaint(scene.interactables[0], 0.001), false);
    // No hand-drawn line goes on it.
    assert.equal(EDITOR.goesOn(THREE, {...made, position: [0, 0, 0], rotation: [0, 0, 0]}, {point: V(0, 0, 0), normal: V(0, 0, 1)}),
        false);
    assert.equal(EDITOR.rubOut(scene, 'pa-1', 0), true);
    assert.equal(scene.interactables.length, 0);
});

/** A wall that is a round pillar of radius 0.4 m, seen from a painting on its front (z 0 there), 1.5 m wide at most. */
const pillar = (point, out) => (out.z > 0.99 && Math.abs(point.x) < 0.4 ?
    Math.sqrt(0.16 - point.x * point.x) - 0.4 - point.z : null);

test('an even wall gives no relief, a poster on it none either; a pillar does, with nothing beside it', () => {
    const item = {kind: 'paint', position: [0, 1, 0], rotation: [0, 0, 0], lines: [spray([-450, 0, 450, 0])]};
    assert.equal(EDITOR.reliefOf(THREE, item, null, () => 0), null);
    assert.equal(EDITOR.reliefOf(THREE, item, null, (p) => (Math.abs(p.x) < 0.1 ? 0.03 : 0)), null, 'a poster');
    const relief = EDITOR.reliefOf(THREE, item, null, pillar);
    assert.equal(relief.z.length, relief.cols * relief.rows);
    assert.ok(relief.cols <= PAINT.LIMITS.reliefside && relief.rows >= 3);
    assert.ok(Math.abs(PAINT.reliefAt(relief, 0, 0)) < 12, 'on the pillar\'s front');
    const side = PAINT.reliefAt(relief, 250, 0);
    assert.ok(side < -60 && side > -110, `round its side: ${side}`);
    assert.equal(PAINT.reliefAt(relief, 560, 0), null, 'past it there is no wall');
    // On something small, a rail: flat, or nothing of it would be seen.
    assert.equal(EDITOR.reliefOf(THREE, item, null, (p) => (Math.abs(p.y - 1) < 0.02 ? -0.02 : null)), null);
    // Laid on, and taken off again on an even wall.
    EDITOR.layOn(THREE, item, null, pillar);
    assert.deepEqual(item.relief, relief);
    EDITOR.layOn(THREE, item, null, () => 0.001);
    assert.equal('relief' in item, false);
});

test('a word or a picture over a deep step stays in one plane, in front; over small steps and round a pillar it follows', () => {
    const word = {kind: 'paint', text: 'Well done!', tool: 'spray', colour: '#f4f4ef', size: 38, seed: 4, high: 250,
        position: [0, 1, 0], rotation: [0, 0, 0]};
    const depths = (item, probe, image = null) => {
        const relief = EDITOR.reliefOf(THREE, item, image, probe);
        return relief ? [...new Set(relief.z)].sort((a, b) => a - b) : [0];
    };
    // A window 12 cm deep in the wall: painted on the wall, and painted on the glass.
    assert.deepEqual(depths(word, (p) => (p.x > 0.05 ? -0.12 : 0)), [0]);
    assert.deepEqual(depths(word, (p) => (p.x > -0.05 ? 0 : 0.12)), [120]);
    // One above the other counts too.
    assert.deepEqual(depths(word, (p) => (p.y > 1 ? -0.12 : 0)), [0]);
    const picture = {kind: 'paint', file: {}, tool: 'brush', wide: 1000, position: [0, 1, 0], rotation: [0, 0, 0]};
    assert.deepEqual(depths(picture, (p) => (p.x > 0.05 ? -0.12 : 0), {width: 200, height: 100}), [0]);
    // Frames and logs: small steps are followed.
    assert.deepEqual(depths(word, (p) => (p.x > 0.05 ? -0.03 : 0)), [-30, 0]);
    // A pillar goes back as far, but not in a step.
    assert.ok(depths({...word, text: 'Go'}, pillar).length > 3);
    // A line drawn by hand goes where the hand went.
    const drawn = {kind: 'paint', lines: [spray([-450, 0, 450, 0])], position: [0, 1, 0], rotation: [0, 0, 0]};
    assert.deepEqual(depths(drawn, (p) => (p.x > 0.05 ? -0.12 : 0)), [-120, 0]);
});

test('the sheet lies on the relief and leaves out what has no wall', () => {
    const item = {rotation: [0, 0, 0], lines: [spray([-450, 0, 450, 0])]};
    const flat = PAINT.paintMesh(THREE, item).geometry;
    item.relief = EDITOR.reliefOf(THREE, {...item, position: [0, 0, 0]}, null, pillar);
    const laid = PAINT.paintMesh(THREE, item).geometry;
    const p = laid.attributes.position;
    const depths = Array.from({length: p.count}, (_, i) => p.getZ(i));
    assert.ok(Math.min(...depths) < -0.15 && Math.max(...depths) < 0.001);
    assert.ok(laid.index.count < (item.relief.cols - 1) * (item.relief.rows - 1) * 6, 'some of it is bare');
    assert.equal(flat.index.count, 6);
    // A relief that is none is not used.
    assert.equal(PAINT.paintMesh(THREE, {...item, relief: {cols: 3, rows: 3, box: [0, 0, 1, 1], z: [1]}}).geometry.index.count, 6);
});

test('a picture: its plain background goes, and only a plain one; as wide as it says, in its own shape', () => {
    // 3 by 3: a red dot on nearly white paper.
    const dots = (corner) => new Uint8ClampedArray(Array.from({length: 9}, (_, i) => {
        if (i === 0 && corner) {
            return corner;
        }
        const paper = i % 2 ? [250, 252, 249, 255] : [255, 255, 255, 255];
        return i === 4 ? [200, 20, 20, 255] : paper;
    }).flat());
    const white = dots(null);
    assert.equal(PAINT.cutOut(white, 3, 3), true);
    assert.deepEqual([white[3], white[7], white[4 * 4 + 3]], [0, 0, 255]);
    const photo = dots([20, 60, 200, 255]);
    assert.equal(PAINT.cutOut(photo, 3, 3), false, 'a photo keeps all of itself');
    assert.equal(photo[7], 255);
    assert.equal(PAINT.cutOut(dots([255, 255, 255, 0]), 3, 3), false, 'see-through already');
    assert.deepEqual(PAINT.pictureSheet({wide: 1000}, {width: 400, height: 200}), {left: -500, right: 500, bottom: -250, top: 250});
    const item = {file: {}, wide: 1000, tool: 'spray'};
    assert.equal(PAINT.scalePaint(item, 1.5), true);
    assert.equal(item.wide, 1500);
    assert.equal(PAINT.scalePaint(item, 0.01), false);
});

test('sizing makes lines and thicknesses bigger together, never past the limits', () => {
    const item = {lines: [spray([0, 0, 1000, -500])]};
    assert.equal(PAINT.scalePaint(item, 2), true);
    assert.deepEqual([item.lines[0].size, item.lines[0].points], [160, [0, 0, 2000, -1000]]);
    PAINT.scalePaint(item, 100);
    assert.ok(item.lines[0].size <= PAINT.LIMITS.maxsize && Math.max(...item.lines[0].points) <= PAINT.LIMITS.reach);
    assert.equal(PAINT.scalePaint(item, 0.0001), false);
});

test('paint is as dark as the wall: from the surface\'s own colours', () => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({vertexColors: true}));
    wall.geometry.setAttribute('color', new THREE.Float32BufferAttribute([0, 0, 0, 0.4, 0.4, 0.4, 0, 0, 0, 0.4, 0.4, 0.4], 3));
    wall.updateMatrixWorld(true);
    const light = (x) => EDITOR.lightAt(THREE, new THREE.Raycaster(V(x, 0.3, 5), V(0, 0, -1)).intersectObject(wall)[0]);
    assert.deepEqual(light(1), {light: 0.3, unlit: false});
    assert.deepEqual(light(-1), {light: 0.1, unlit: false});
    wall.material = new THREE.MeshBasicMaterial();
    assert.deepEqual(light(1), {light: 1, unlit: true});
});

test('a click in the room goes past a painting; in the editor its paint is hit, not its bare sheet', () => {
    const item = {rotation: [0, 0, 0], lines: [spray([0, 0, 1000, 0])]};
    const hits = (pickable, x, y) => {
        const group = new THREE.Group();
        group.add(PAINT.paintMesh(THREE, item, {pickable}));
        group.updateMatrixWorld(true);
        return new THREE.Raycaster(V(x, y, 2), V(0, 0, -1)).intersectObject(group, true).length;
    };
    assert.equal(hits(false, 0.5, 0), 0);
    assert.equal(hits(true, 0.5, 0), 1);
    assert.equal(hits(true, 0.5, -0.25), 0);
    assert.equal(PAINT.paintMesh(THREE, {rotation: [0, 0, 0], lines: [{tool: 'laser'}]}), null, 'nothing it knows: no sheet');
});

test('the list view gives a painting its description, else its word; a text board its text; other things nothing', () => {
    assert.equal(textOf({kind: 'paint', alt: 'An arrow to the door', text: 'Exit'}), 'An arrow to the door');
    assert.equal(textOf({kind: 'paint', text: 'Exit'}), 'Exit');
    assert.equal(textOf({kind: 'paint', mark: 'arrow'}), '');
    assert.equal(textOf({kind: 'text', text: 'Welcome'}), 'Welcome');
    assert.equal(textOf({kind: 'image', alt: 'A vase', text: 'x'}), '');
});

test('a room with the most paintings: the message says how many', async() => {
    globalThis.vrroomTestStrings = STRINGS;
    const words = await messageText({key: 'editorpainttoomany', component: 'mod_vrroom', param: PAINT.LIMITS.paintings});
    assert.equal(words, 'This room already has the most paintings allowed (60). Delete one before adding another.');
    // The editor shows it through that.
    const app = readFileSync(new URL('../../amd/src/editor_app-lazy.js', import.meta.url), 'utf8');
    assert.match(app, /showMessage: \(message\) => \{\s*messageText\(message\)\.then\(showMessage\)/);
});

test('the limits and tools are the server\'s', () => {
    const php = readFileSync(new URL('../../classes/local/scene/room_paint.php', import.meta.url), 'utf8');
    const of = (name) => Number(php.match(new RegExp(`const ${name} = (\\d+)`))[1]);
    assert.deepEqual({...PAINT.LIMITS}, {paintings: of('MAX_PAINTINGS'), lines: of('MAX_LINES'), points: of('MAX_POINTS'),
        reach: of('MAX_REACH'), minsize: of('MIN_SIZE'), maxsize: of('MAX_SIZE'),
        minhigh: of('MIN_HIGH'), maxhigh: of('MAX_HIGH'), text: of('MAX_TEXT'), minwide: of('MIN_WIDE'),
        maxwide: of('MAX_WIDE'), reliefside: of('MAX_RELIEF'), reliefdeep: of('MAX_DEEP'), nowall: of('NO_WALL')});
    assert.deepEqual(php.match(/const MARKS = \[([^\]]+)\]/)[1].match(/\w+/g), [...MARKS.MARKS]);
    thicknesses().forEach((size) => assert.ok(size >= PAINT.LIMITS.minsize && size <= PAINT.LIMITS.maxsize, `${size} mm`));
    assert.deepEqual(php.match(/const TOOLS = \[([^\]]+)\]/)[1].match(/\w+/g), [...PAINT.TOOLS]);
    Object.values(PAINT.SIZES).flat().forEach((size) => assert.ok(size >= PAINT.LIMITS.minsize && size <= PAINT.LIMITS.maxsize));
});
