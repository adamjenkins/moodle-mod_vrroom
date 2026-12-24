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
 * Tests of the phenomena's common ground: the contract (vrroomsim_phenomena/sim), the toolbox (kit), and an exhibit that draws
 * itself having moments, parts and a cutaway (vrroomruntime_builtin/exhibit, listview). The phenomenon here is made up.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_kit.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/smallpage.mjs';
import {solid} from './support/phenomenon.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const sim = await import('../../sim/phenomena/amd/src/sim.js');
const {createRest} = await import('../../sim/phenomena/amd/src/rest.js');
const {createKit} = await import('../../sim/phenomena/amd/src/kit.js');
const {createExhibits} = await import('../../runtime/builtin/amd/src/exhibit.js');
const listview = await import('../../runtime/builtin/amd/src/listview.js');
const {headings} = await import('../../runtime/builtin/amd/src/exhibitreadouts.js');

/** A made-up phenomenon: a disc that goes round once in 8 seconds of the truth, "up" at the start and "down" half way. */
const model = {
    PARAMS: [{id: 'pace', min: 1, max: 4, step: 1, start: 2}],
    rate: (v) => v.pace / 16,
    real: () => 4,
    // At its fastest it is never seen "down".
    moments: (v) => (v.pace === 4 ? {up: 0} : {up: 0, down: 0.5}),
    state: (turn, v) => ({angle: turn % 1 * 360, pace: v.pace}),
    measure: (s) => ({angle: Math.round(s.angle * 10) / 10, height: s.pace === 3 ? null : 2}),
};
/** What it offers and shows, for a test of that. */
const some = {offers: null, shows: null};
Object.defineProperties(model, Object.fromEntries(['offers', 'shows'].map((what) => [what, {get: () => some[what] || undefined}])));
const scene = {create: (T, {parent, kit, words}) => {
    scene.words = words;
    const shell = kit.mesh(kit.shape.box(1, 1, 1), kit.paint(0x888888));
    const disc = kit.mesh(kit.shape.rod(0.2, 0.1), kit.paint(0xcc3333));
    const arrow = kit.mesh(kit.shape.box(0.1, 0.1, 0.1), kit.paint(0x33cc33));
    arrow.userData.plain = true;
    parent.add(shell, disc, arrow);
    scene.last = {shell, disc, arrow};
    return {nodes: {shell, disc}, draw: (s) => {
        disc.rotation.z = s.angle * Math.PI / 180;
        scene.angle = s.angle;
    }, dispose() {}};
}};
window.require = (names, done, failed) => {
    const known = {'vrroomsim_phenomena/sim': sim, 'vrroomsim_phenomena/wheel/model': model, 'vrroomsim_phenomena/wheel/scene': scene};
    Promise.resolve().then(() => (known[names[0]] ? done(known[names[0]]) : failed(new Error(names[0]))));
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/**
 * An angle as it should be; at a moment it is shown a hair after it (sim.js, settle()).
 *
 * @param {number} angle
 * @param {number} wanted
 * @param {string} [why]
 */
const near = (angle, wanted, why) => assert.ok(Math.abs(angle - wanted) < 1e-6, `${why || 'the angle'}: ${angle}, not ${wanted}`);

test('a phenomenon goes on by its own rate, says how much slower it is, and has its moments', async() => {
    const wheel = sim.bind('wheel');
    assert.deepEqual(wheel.accumulate([0.25], [2], 4), [0.25], 'it waits for its model');
    const reader = wheel.reader();
    await reader.ready;
    assert.deepEqual(wheel.accumulate([0.25], [2], 4), [0.75]);
    assert.deepEqual(wheel.accumulate([0.25], [2], -4), [0], 'never before its beginning');
    // A cycle takes 4 s, and here 8 s.
    assert.deepEqual(reader.outputs([1.25], [2]), {angle: 90, height: 2, faster: 0.5, slower: 2});
    assert.deepEqual(wheel.at('down', [3.75], [2]), [3.5]);
    assert.deepEqual(wheel.at('down', wheel.at('down', [3.9999999], [2]), [2]), [4.5], 'a turn rounded for sending');
    assert.equal(wheel.at('constructor', [0], [2]), null);
    // A point in time is named at it and just after: a second of the screen at most, and never more than a fiftieth of the cycle.
    const said = (how) => [0, 0.019, 0.021, 0.49, 0.5, 0.6, 1, 1.2].map((turn) => wheel.now([turn], [2], how));
    assert.deepEqual(said(), ['up', 'up', '', '', 'down', '', 'up', '']);
    assert.deepEqual(said({speed: 0.1}), ['up', '', '', '', 'down', '', 'up', '']);
    assert.deepEqual(said({stages: ['up']}), ['up', 'up', 'up', 'up', 'down', '', 'up', 'up'], 'a stage, until the next moment');
});

test('a name that is no phenomenon\'s is never asked for', async() => {
    const asked = [];
    const before = window.require;
    window.require = (names) => asked.push(names[0]);
    await assert.rejects(sim.bind('../wheel').reader().ready);
    await assert.rejects(sim.bind(undefined).reader().ready.then(() => {
        throw new Error('loaded');
    }));
    window.require = before;
    assert.deepEqual(asked.filter((n) => n.includes('..')), []);
});

test('the toolbox\'s solids are closed, with their outsides out', () => {
    const {shape} = createKit(THREE);
    const solids = {box: [shape.box(1, 2, 3), 6], ball: [shape.ball(1, null, 48), 4.18], rod: [shape.rod(1, 2), 6.28],
        cone: [shape.rod(1, 3, null, null, {top: 0}), 3.14], pipe: [shape.pipe(1, 2, 1), 9.42],
        turned: [shape.pipe(1, 2, 1, [3, 0, 0], [Math.PI / 2, 0, 0]), 9.42],
        lathe: [shape.lathe([[0, 0], [1, 0], [1, 1], [0, 1]], null, null, {sharp: true}), 3.14],
        plate: [shape.plate([[0, 0], [2, 0], [2, 2], [0, 2]], 1, {holes: [[[0.5, 0.5], [0.5, 1.5], [1.5, 1.5], [1.5, 0.5]]]}), 3]};
    Object.entries(solids).forEach(([name, [geometry, volume]]) => {
        const got = solid(geometry);
        assert.equal(got.open, 0, `${name}: ${got.open} open edges`);
        assert.ok(Math.abs(got.volume - volume) < volume * 0.03, `${name}: volume ${got.volume}`);
    });
    assert.ok(solid(shape.tube([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.1)).open > 0, 'and an open one is found out');
});

/** The panel's regions (shell.mustache). */
const REGIONS = ['title', 'body', 'time', 'scrub', 'readouts', 'speed', 'simlist', 'sim', 'markers', 'clock', 'card', 'about',
    'xraylist', 'xray', 'speedvalue', 'speedticks', 'simnote', 'playlabel', 'partsbox', 'parts', 'layers', 'layerlist',
    'insidecount', 'insidebox', 'following', 'followbox', 'follow', 'explodebox', 'explode', 'cuton', 'cutat', 'cut',
    'cardtitle', 'cardtext'];

const EXHIBIT = {title: 'Wheel', words: {axis: 'Angle'}, about: 'Made up.', size: [1, 1, 1], builtin: 'phenomena', variant: 'wheel',
    layers: [{id: 'case', title: 'Case', xray: true, default: true}, {id: 'works', title: 'Works', xray: false, default: true}],
    parts: [{node: 'shell', title: 'Shell', text: '', layer: 'case'}, {node: 'disc', title: 'Disc', text: '', layer: 'works'}],
    cut: {planes: [{axis: 'z', min: -0.5, max: 0.5}], keep: ['disc'], cap: '#c0392b'},
    readouts: [{id: 'angle', title: 'Angle', source: 'sim', output: 'angle', unit: '°', show: ['card']},
        {id: 'height', title: 'Height', source: 'sim', output: 'height', unit: 'm', none: 'None', group: 'Example wheel',
            show: ['card']}],
    time: {clips: [], loop: 3600, unit: '', speeds: [0.5, 1, 2], bysim: true, clock: true,
        markers: [{id: 'up', title: 'Up', t: 0}, {id: 'down', title: 'Down', t: 0}]},
    sim: {module: 'phenomena', variant: 'wheel', available: true, box: {centre: [0, 0.5, 0], size: [1, 1, 1]}, outputs: [],
        params: [{id: 'pace', title: 'Pace', unit: '', min: 1, max: 4, step: 1, default: 2}, {id: 'labels', title: 'Names',
            unit: '', min: 0, max: 1, step: 1, default: 1, local: true, choices: [{value: 1, title: 'On'}, {value: 0, title: 'Off'}]}]}};

const room = async(env = {}, opens = null) => {
    const root = element('div');
    const panel = element('section');
    panel.setAttribute('data-region', 'vrroom-exhibit');
    REGIONS.forEach((name) => {
        const r = element('div');
        r.setAttribute('data-region', `vrroom-exhibit-${name}`);
        panel.append(r);
    });
    ['play', 'about'].forEach((name) => {
        const b = element('button');
        b.setAttribute('data-action', `vrroom-exhibit-${name}`);
        panel.append(b);
    });
    root.append(panel);
    const recorded = [];
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
    camera.position.set(0, 0, 3);
    camera.updateMatrixWorld(true);
    const exhibits = createExhibits(THREE, Object.assign({camera, canvas: element('canvas'), root, announce() {}, stopWalk() {},
        record: (id) => recorded.push(id), position: () => [0, 0, 3], live: null, renderer: null}, env));
    const group = new THREE.Group();
    const empty = new THREE.Group();
    group.add(empty);
    const items = new Map([['w', {kind: 'exhibit', item: {id: 'w', name: 'Wheel', opens_with: opens}, model: empty, group, clips: [], exhibit: EXHIBIT}]]);
    exhibits.setRoom({items, pickTargets: () => [], root: new THREE.Group()});
    exhibits.update();
    await settle();
    exhibits.update();
    // As a headset's button does it.
    const press = (action) => {
        let button = null;
        group.traverse((o) => {
            button = o.name === `vrroom-exhibit-button-${action}` ? o : button;
        });
        assert.ok(button, `a button for ${action}`);
        exhibits.select(button);
        exhibits.update();
    };
    return {exhibits, panel, root, recorded, press};
};

test('what an exhibit runs through by itself is nothing the student did; a moment they choose is, once', async() => {
    const clock = Date.now;
    let now = clock();
    Date.now = () => now;
    const r = await room();
    // More than a whole round, frame by frame.
    for (let i = 0; i < 100; i++) {
        now += 100;
        r.exhibits.update();
    }
    assert.ok(scene.angle > 0 && r.exhibits.state('w').t > 8, 'it has gone round');
    assert.deepEqual(r.recorded, []);
    r.press('next');
    r.press('play');
    for (let i = 0; i < 100; i++) {
        now += 100;
        r.exhibits.update();
    }
    Date.now = clock;
    assert.equal(r.recorded.filter((id) => id.includes('-marker-')).length, 1, r.recorded.join());
    r.exhibits.dispose();
});

test('an exhibit that draws itself is stopped at a moment, has a cutaway, and sees through a layer', async() => {
    const r = await room();
    const {shell, disc, arrow} = scene.last;
    assert.deepEqual(scene.words, {axis: 'Angle'}, 'what is written in the picture');
    r.press('next');
    near(scene.angle, 180, 'the next moment');
    await settle();
    r.exhibits.update();
    near(scene.angle, 180, 'it stands still there');
    assert.ok(r.recorded.includes('w-marker-down'), r.recorded.join());
    r.press('cut');
    assert.ok(shell.material.clippingPlanes && shell.material.clippingPlanes.length === 1, 'the shell is cut');
    assert.ok(!(disc.material.clippingPlanes || []).length, 'the disc is kept whole');
    assert.ok(!(arrow.material.clippingPlanes || []).length, 'an arrow is no part');
    r.press('xray');
    assert.equal(shell.material.transparent, true);
    r.exhibits.dispose();
});

test('the cut face follows a shape that moves between key shapes, and stands wherever one of many does', async() => {
    const {createTools} = await import('../../runtime/builtin/amd/src/exhibittools.js');
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const wide = geometry.attributes.position.clone();
    wide.applyMatrix4(new THREE.Matrix4().makeScale(2, 1, 1));
    geometry.morphAttributes.position = [wide];
    const wall = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    const many = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 3);
    const model3d = new THREE.Group();
    model3d.add(wall, many);
    const x = {model: model3d, parts: [], ex: {cut: EXHIBIT.cut, layers: []}};
    const tools = createTools(THREE, null);
    tools.setup(x);
    tools.apply(x, {plane: 0, xray: 0, highlight: -1}, -1);
    const cap = wall.children[0];
    wall.morphTargetInfluences[0] = 1;
    assert.equal(cap.morphTargetInfluences[0], 1);
    assert.equal(solid(wall).open, 0);
    assert.ok(Math.abs(solid(wall).volume - 2) < 1e-6, 'and a test measures it as it stands');
    assert.ok(many.children[0].isInstancedMesh && many.children[0].instanceMatrix === many.instanceMatrix);
});

test('a part\'s name goes where its place goes, and only while there is something of the part', async() => {
    const page = globalThis.document.createElement;
    const pen = new Proxy({}, {get: (t, key) => (key === 'measureText' ? () => ({width: 100}) : () => undefined), set: () => true});
    globalThis.document.createElement = (tag) => (tag === 'canvas' ? {getContext: () => pen} : page(tag));
    const parent = new THREE.Group();
    const core = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshBasicMaterial());
    wall.position.z = 2;
    wall.visible = false;
    const iron = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    core.add(iron);
    parent.add(core, wall);
    const places = {core: {at: [1, 0, 0]}};
    const tags = createKit(THREE).tags(parent, {core, wall}, places, {core: 'Core'}, {before: 0.7, minor: ['core']});
    globalThis.document.createElement = page;
    const sprite = parent.children[2].children.find((o) => o.isSprite);
    tags.show(true);
    assert.equal(sprite.visible, false, 'it is not one of the main ones');
    tags.show(true, {all: true});
    assert.deepEqual([sprite.visible, sprite.position.x], [true, 1]);
    // From behind a wall one is not told what one doesn't see.
    const seen = async(from) => {
        await new Promise((resolve) => setTimeout(resolve, 70));
        tags.show(true, {all: true, eye: new THREE.Vector3(...from)});
        return sprite.visible;
    };
    wall.visible = true;
    assert.deepEqual([await seen([0, 0, 5]), await seen([0, 0, -5])], [false, true]);
    wall.material.transparent = true;
    wall.material.opacity = 0.5;
    assert.equal(await seen([0, 0, 5]), true, 'through glass one does');
    assert.ok(sprite.scale.y > 0.05, 'larger from afar');
    places.core.at[0] = 2;
    iron.visible = false;
    tags.show(true, {all: true});
    assert.deepEqual([sprite.visible, sprite.position.x], [false, 2]);
    // Its depth is that of a place so much nearer, and no wall between is looked through.
    const shader = {vertexShader: THREE.ShaderChunk.sprite_vert};
    sprite.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /mvPosition\.z \+ 0\.700/);
    tags.dispose();
    assert.equal(sim.signAt({size: [1, 1, 1]}, {}), 1.2);
    assert.equal(sim.signAt({size: [1, 1, 1]}, {a: {at: [0, 1.5, 0]}}), 1.7, 'over the names');
});

test('a click into the gaps of a closed exhibit opens it, unless something stands before it', async() => {
    const walls = [];
    const r = await room({obstacles: () => walls});
    // Within its box, beside all its parts.
    const gap = {x: 0, y: 0};
    const {shell, disc, arrow} = scene.last;
    [shell, disc, arrow].forEach((o) => {
        o.raycast = () => null;
    });
    const isOpen = () => r.exhibits.opened('w');
    assert.equal(r.exhibits.click(gap), false, 'no part is there');
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    wall.position.z = 2;
    wall.updateMatrixWorld(true);
    walls.push(wall);
    assert.equal(r.exhibits.clickOutline(gap), false, 'behind a wall');
    walls.pop();
    assert.equal(r.exhibits.clickOutline({x: 0.95, y: 0.95}), false, 'beside it');
    assert.equal(isOpen(), false);
    assert.equal(r.exhibits.clickOutline(gap), true);
    assert.equal(isOpen(), true);
    assert.equal(r.exhibits.clickOutline(gap), false, 'once open, its parts take the clicks');
    r.exhibits.dispose();
});

test('one points at what one sees: not at what is cut away, hidden or see-through', async() => {
    const r = await room();
    const {shell} = scene.last;
    r.exhibits.click({x: 0, y: 0});
    assert.deepEqual(r.recorded.filter((id) => id.includes('-part-')), [], 'the click that opens it chooses nothing');
    const on = () => {
        r.exhibits.update();
        r.recorded.length = 0;
        r.exhibits.click({x: 0, y: 0});
        return r.recorded.filter((id) => id.includes('-part-'))[0];
    };
    assert.equal(on(), 'w-part-shell');
    shell.visible = false;
    assert.equal(on(), 'w-part-disc', 'nobody sees the shell');
    shell.visible = true;
    r.exhibits.dispose();
    const cut = await room();
    cut.exhibits.click({x: 0, y: 0});
    cut.press('cut');
    cut.recorded.length = 0;
    cut.exhibits.click({x: 0, y: 0});
    assert.ok(cut.recorded.includes('w-part-disc'), `cut open: ${cut.recorded}`);
    cut.exhibits.dispose();
    const clear = await room();
    clear.exhibits.click({x: 0, y: 0});
    clear.press('xray');
    clear.recorded.length = 0;
    clear.exhibits.click({x: 0, y: 0});
    assert.ok(clear.recorded.includes('w-part-disc'), `see-through: ${clear.recorded}`);
    clear.exhibits.dispose();
});

test('only the moments there are with its settings are offered', async() => {
    const r = await room();
    r.exhibits.clickItem('w');
    const offered = () => r.panel.querySelectorAll('button[data-action="vrroom-exhibit-marker"]')
        .filter((b) => !b.classList.contains('d-none')).map((b) => b.textContent);
    assert.deepEqual(offered(), ['Up', 'Down']);
    const pace = r.panel.querySelector('input[data-index="0"]');
    pace.value = '4';
    (pace.listeners.change || pace.listeners.input || []).forEach((fn) => fn({type: 'change', target: pace}));
    r.panel.listeners.change.forEach((fn) => fn({type: 'change', target: pace}));
    r.exhibits.update();
    assert.deepEqual(offered(), ['Up']);
    r.press('next');
    near(scene.angle, 0, 'the next moment is the only one');
    r.exhibits.dispose();
});

test('a readout that has no value with some settings is not shown with them', async() => {
    const r = await room();
    r.exhibits.clickItem('w');
    const line = () => r.panel.querySelectorAll('button[data-readout="height"]').map((b) => b.textContent);
    r.exhibits.update();
    assert.deepEqual(r.panel.querySelectorAll('dt').map((dt) => dt.textContent), ['Angle', 'Example wheel', 'Height']);
    assert.deepEqual(line(), ['2 m']);
    const pace = r.panel.querySelector('input[data-index="0"]');
    pace.value = '3';
    r.panel.listeners.change.forEach((fn) => fn({type: 'change', target: pace}));
    r.exhibits.update();
    assert.deepEqual(line(), []);
    assert.ok(!r.panel.querySelectorAll('dt').some((dt) => dt.textContent === 'Height'));
    r.exhibits.dispose();
});

test('one that nobody is near stands still for a tenth of the cost, and wakes at the place it stood, then catches up', async() => {
    let feet = [0, 0, 6];
    const r = await room({position: () => feet});
    const stage = scene.last.shell.parent;
    const group = stage.parent;
    for (let i = 0; i < 20; i++) {
        r.exhibits.update();
    }
    const rest = group.children.find((o) => o.name === 'vrroomsim-phenomena-rest');
    assert.ok(rest, 'it rests');
    assert.equal(stage.visible, false);
    assert.equal(rest.children.length, 1, 'three dull bodies are one piece');
    const box = new THREE.Box3().setFromObject(rest);
    const was = new THREE.Box3().setFromObject(stage);
    assert.ok(box.min.distanceTo(was.min) < 1e-5 && box.max.distanceTo(was.max) < 1e-5, 'as large as it was');
    const stood = scene.angle;
    r.press('cut');
    for (let i = 0; i < 20; i++) {
        r.exhibits.update();
    }
    const again = group.children.find((o) => o.name === 'vrroomsim-phenomena-rest');
    assert.ok(again && again !== rest, 'cut from afar, it is seen cut');
    assert.equal(again.children.filter((o) => o.material.clippingPlanes).length, 2, 'the cut body and its cut face');
    assert.ok(scene.angle - stood < 45);
    feet = [0, 0, 1];
    const last = scene.angle;
    r.exhibits.update();
    assert.ok(!group.children.some((o) => o.name === 'vrroomsim-phenomena-rest') && stage.visible, 'awake');
    assert.ok(Math.abs(scene.angle - last) < 5, 'without a jump');
    r.press('cut');
    feet = [0, 0, 6];
    for (let i = 0; i < 20; i++) {
        r.exhibits.update();
    }
    assert.equal(stage.visible, false);
    r.recorded.length = 0;
    assert.equal(r.exhibits.click({x: 0, y: 0}), true, 'at rest it can be pointed at');
    r.exhibits.dispose();
});

test('how far behind a waking one is', () => {
    assert.ok(Math.abs(sim.behind(7.75, 2.25, 1) - 0.5) < 1e-9);
    assert.ok(Math.abs(sim.behind(7.1, 2.2, 1) - 0.9) < 1e-9, 'a short cycle goes on forwards');
    assert.ok(Math.abs(sim.behind(7.1, 2.2, 0.01) + 0.1) < 1e-9, 'a long one the shorter way');
});

test('with less motion asked for it does not start by itself, and goes when it is told to', async() => {
    const r = await room({reducedMotion: () => true});
    await settle();
    r.exhibits.update();
    near(scene.angle, 0);
    r.press('play');
    await settle();
    r.exhibits.update();
    assert.ok(scene.angle > 0);
    r.exhibits.dispose();
});

test('the list view has its moments to choose from, and the readouts are those of the moment', async() => {
    const item = {id: 'w', kind: 'exhibit', name: 'Wheel', exhibit: EXHIBIT};
    const s = listview.listSim(item);
    assert.deepEqual(s.moments, [{id: 'up', title: 'Up'}, {id: 'down', title: 'Down'}]);
    assert.deepEqual(s.controls.map((c) => c.id), ['pace']);
    assert.deepEqual(s.readouts.map((r) => r.head), ['', 'Example wheel']);
    globalThis.CSS = globalThis.CSS || {escape: String};
    const cell = {dataset: {output: 'angle'}, textContent: '', previousElementSibling: null, away: false,
        classList: {toggle: (name, on) => {
            cell.away = on;
        }}};
    const pace = {dataset: {index: '0'}, value: '2', addEventListener(type, handler) {
        this.change = handler;
    }};
    const choice = {value: 'up', options: [{value: 'up'}, {value: 'down'}], addEventListener(type, handler) {
        this.change = handler;
    }};
    const block = {querySelectorAll: (sel) => (sel.includes('simparam') ? [pace] : []), querySelector: () => choice};
    const list = {dataset: {}, closest: (sel) => (sel.includes('list-sim') ? block : null),
        querySelector: (sel) => (sel.includes(`"${cell.dataset.output}"`) ? cell : null)};
    const events = [];
    listview.wireSim(list, {item, live: () => true, read() {}, record: (id) => events.push(id),
        load: (name, done) => window.require([name], done)});
    await settle();
    assert.equal(cell.textContent, '0°');
    choice.value = 'down';
    choice.change();
    assert.equal(cell.textContent, '180°');
    assert.deepEqual(events, ['w-marker-down']);
    pace.value = '4';
    pace.change();
    assert.deepEqual(choice.options.map((o) => o.hidden), [false, true], 'a moment there is not with this setting');
    assert.equal(choice.value, 'up');
    assert.equal(cell.textContent, '0°');
    assert.equal(cell.away, false);
    cell.dataset.output = 'height';
    pace.value = '3';
    pace.change();
    assert.equal(cell.away, true, 'without a value it is not there');
});

test('a heading stands once over the readouts in a row that share it', () => {
    assert.deepEqual(headings([{}, {group: 'A'}, {group: 'A'}, {group: 'B'}, {}, {group: 'A'}]), ['', 'A', '', 'B', '', 'A']);
});

test('the list tells what can be changed: choices by their words, and nothing that only the 3D picture has', () => {
    const params = EXHIBIT.sim.params.concat({id: 'side', title: 'Side', unit: '', min: 0, max: 2, step: 1, default: 1,
        names: ['Left', 'Middle', 'Right']});
    const got = listview.simContext(Object.assign({}, EXHIBIT.sim, {params})).simparams;
    assert.deepEqual(got, [{title: 'Pace', range: '1–4', start: '2'}, {title: 'Side', range: 'Left, Middle, Right', start: 'Middle'}]);
});

test('controls that do nothing now, and readouts that say nothing, are not there', async() => {
    some.offers = (v) => (v.pace === 2 ? [] : ['pace']);
    const turns = [];
    some.shows = (v, turn) => turns.push(turn) && (v.pace === 2 ? ['angle'] : ['angle', 'height']);
    const r = await room();
    r.exhibits.clickItem('w');
    r.exhibits.update();
    const rows = () => r.panel.querySelectorAll('dt').map((dt) => dt.textContent);
    const pace = r.panel.querySelector('input[data-index="0"]');
    assert.equal(pace.parentNode.classList.contains('d-none'), true);
    assert.deepEqual(rows(), ['Angle']);
    pace.value = '4';
    r.panel.listeners.change.forEach((fn) => fn({type: 'change', target: pace}));
    r.exhibits.update();
    assert.equal(r.panel.querySelector('input[data-index="0"]').parentNode.classList.contains('d-none'), false);
    assert.deepEqual(rows(), ['Angle', 'Example wheel', 'Height']);
    assert.ok(turns.every(Number.isFinite), 'it is told when');
    r.exhibits.dispose();
    Object.assign(some, {offers: null, shows: null});
});

test('a moment that is seen inside only opens the exhibit, unless one has shut it oneself; open, it has no rim', async() => {
    EXHIBIT.cut.moments = true;
    const r = await room();
    const {shell} = scene.last;
    const cut = () => shell.material.clippingPlanes !== null && (shell.material.clippingPlanes || []).length > 0;
    assert.equal(r.exhibits.opened('w'), false);
    assert.equal(cut(), false);
    r.press('next');
    assert.equal(cut(), true);
    r.press('cut');
    r.press('next');
    assert.equal(cut(), false, 'one wants it shut');
    r.exhibits.clickItem('w');
    assert.equal(r.exhibits.opened('w'), true);
    r.exhibits.dispose();
    delete EXHIBIT.cut.moments;
});

test('a part that is chosen keeps its own colour: light passes over it, and its name stands out', async() => {
    const r = await room();
    const {shell} = scene.last;
    const colour = shell.material.color.getHex();
    r.exhibits.clickItem('w');
    r.exhibits.click({x: 0, y: 0});
    const lit = [];
    for (let i = 0; i < 12; i++) {
        r.exhibits.update();
        lit.push(shell.material.emissive.r);
        assert.equal(shell.material.emissive.r, shell.material.emissive.b, 'white light');
        await new Promise((resolve) => setTimeout(resolve, 60));
    }
    assert.ok(Math.max(...lit) > 0.1, String(lit));
    assert.equal(lit[lit.length - 1], 0);
    assert.equal(shell.material.color.getHex(), colour);
    r.exhibits.dispose();
});

test('a material with a shader of its own is drawn by it in the room and at rest', async() => {
    const own = (shader) => shader;
    const key = () => 'own';
    const was = scene.create;
    scene.create = (T, options) => {
        const made = was(T, options);
        Object.assign(made.nodes.disc.material, {onBeforeCompile: own, customProgramCacheKey: key});
        return made;
    };
    const r = await room();
    scene.create = was;
    const {material} = scene.last.disc;
    assert.equal(material.onBeforeCompile, own);
    assert.equal(material.customProgramCacheKey(), 'own');
    const stage = new THREE.Group();
    const parent = new THREE.Group();
    parent.add(stage);
    stage.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
    const rest = createRest(THREE, parent, stage);
    for (let i = 0; i < 50; i++) {
        rest.step();
    }
    const kept = [];
    parent.children.filter((o) => o !== stage).forEach((o) => o.traverse((m) => m.isMesh && kept.push(m.material)));
    assert.ok(kept.length > 0);
    assert.ok(kept.every((m) => m.onBeforeCompile === own && m.customProgramCacheKey() === 'own'));
    rest.dispose();
    r.exhibits.dispose();
});

test('the click that opens it lets one see all of it beside the panel; later clicks leave the view as it is', async() => {
    const walks = [];
    const r = await room({walkTo: (to, look, tilt) => walks.push({to, look, tilt}), room: () => null});
    const canvas = r.panel.parentNode;
    r.panel.getBoundingClientRect = () => ({left: 12, right: 320, top: 0, bottom: 600, width: 308, height: 600});
    assert.ok(canvas);
    r.exhibits.click({x: 0, y: 0});
    assert.equal(walks.length, 1);
    const {to, look, tilt} = walks[0];
    assert.equal(tilt, true);
    // Seen from there the exhibit's middle is in the middle of what the panel leaves free.
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
    camera.position.set(to[0], look[1], to[2]);
    camera.lookAt(new THREE.Vector3(...look));
    camera.updateMatrixWorld();
    const middle = new THREE.Vector3(0, look[1], 0).project(camera).x;
    assert.ok(Math.abs(middle - 0.4) < 0.01, `it is at ${middle}`);
    r.exhibits.click({x: 0, y: 0});
    r.exhibits.click({x: 0, y: 0});
    assert.equal(walks.length, 1);
    r.exhibits.dispose();
});

test('on a phone held sideways the panel opens folded, on an upright one as a sheet; and it stays as one has it', async() => {
    const before = window.matchMedia;
    for (const upright of [false, true]) {
        window.matchMedia = (query) => ({matches: upright || !query.includes('portrait'), addEventListener() {}, removeEventListener() {}});
        const r = await room();
        r.exhibits.click({x: 0, y: 0});
        assert.equal(r.panel.classList.contains('vrroom-exhibit-collapsed'), !upright);
        r.panel.classList.toggle('vrroom-exhibit-collapsed', upright);
        r.exhibits.click({x: 0, y: 0});
        assert.equal(r.panel.classList.contains('vrroom-exhibit-collapsed'), upright);
        r.exhibits.dispose();
    }
    window.matchMedia = before;
});

test('in a headset opening it neither turns nor moves anybody; nor does it who sees all of it already', async() => {
    const walks = [];
    const env = {walkTo: (...to) => walks.push(to), room: () => null};
    const worn = await room({...env, isXr: () => true});
    worn.panel.getBoundingClientRect = () => ({left: 12, right: 320, top: 0, bottom: 600, width: 308, height: 600});
    worn.exhibits.clickItem('w');
    worn.exhibits.dispose();
    assert.equal(walks.length, 0);
    const far = await room(env);
    far.panel.classList.add('vrroom-exhibit-collapsed');
    far.exhibits.click({x: 0, y: 0});
    assert.equal(walks.length, 0, 'folded, it hides nothing');
    far.exhibits.dispose();
});

test('a part\'s card goes with the exhibit it belongs to', async() => {
    const r = await room();
    const card = r.panel.querySelector('[data-region="vrroom-exhibit-card"]');
    r.exhibits.click({x: 0, y: 0});
    r.exhibits.click({x: 0, y: 0});
    assert.equal(card.classList.contains('d-none'), false);
    const escape = {type: 'keydown', key: 'Escape', target: r.panel.children[0], defaultPrevented: false, preventDefault() {}, stopPropagation() {}};
    r.panel.contains = () => true;
    r.panel.focus = () => undefined;
    (r.panel.listeners.keydown || []).concat(r.root.listeners.keydown || []).forEach((fn) => fn(escape));
    assert.equal(r.panel.classList.contains('d-none'), true);
    r.exhibits.click({x: 0, y: 0});
    assert.equal(card.classList.contains('d-none'), true, 'opened anew, it is of no part');
    r.exhibits.dispose();
});

test('names grow with the distance only as far as there is room beside the next', () => {
    const page = globalThis.document.createElement;
    const pen = new Proxy({}, {get: (t, key) => (key === 'measureText' ? () => ({width: 400}) : () => undefined), set: () => true});
    globalThis.document.createElement = (tag) => (tag === 'canvas' ? {getContext: () => pen} : page(tag));
    const parent = new THREE.Group();
    const [one, two] = [1, 2].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)));
    const nodes = {one, two};
    nodes.two.position.x = 1;
    parent.add(nodes.one, nodes.two);
    const tags = createKit(THREE).tags(parent, nodes, {one: {at: [-0.2, 1, 0]}, two: {at: [0.2, 1, 0]}}, {one: 'One', two: 'Two'});
    globalThis.document.createElement = page;
    const [first, second] = parent.children[2].children.filter((o) => o.isSprite);
    for (let i = 0; i < 3; i++) {
        tags.show(true, {eye: new THREE.Vector3(0, 1, 6)});
    }
    assert.ok((first.scale.x + second.scale.x) / 2 <= 0.4, `${first.scale.x} and ${second.scale.x} wide, 0.4 apart`);
    tags.dispose();
});

test('nobody makes an exhibit go faster than it offers: neither the teacher\'s start nor somebody else\'s record', async() => {
    const heard = {};
    const live = {on: (type, fn) => {
        heard[type] = fn;
        return () => undefined;
    }, canPresent: () => true, sendState() {}, setState() {}};
    const r = await room({live, canFollow: true}, {speed: 4});
    assert.equal(r.exhibits.state('w').speed, 2, 'the made-up one goes twice as fast at most');
    heard.peerstate({peerid: 'p', state: {ex: [{i: 'w', n: 5, t: [0, 4, Date.now()], l: 3, h: -1, m: -1}]}});
    assert.deepEqual([r.exhibits.state('w').from, r.exhibits.state('w').rate], ['p', 2]);
    r.exhibits.dispose();
});

test('what is written on a diagram stays on its board, and the names along an axis beside each other', async() => {
    const {createDiagram} = await import('../../sim/phenomena/amd/src/diagram.js');
    const page = globalThis.document.createElement;
    const written = [];
    let canvas = null;
    globalThis.document.createElement = (tag) => {
        if (tag !== 'canvas') {
            return page(tag);
        }
        let at = [0, 0];
        const pen = {font: '', save() {}, restore() {}, rotate() {}, translate: (...to) => {
            at = to;
        }, measureText: (text) => ({width: text.length * 0.65 * parseInt(pen.font.match(/(\d+)px/)[1])}),
        fillText: (text) => written.push({text, middle: at[0], wide: pen.measureText(text).width})};
        canvas = {getContext: () => pen};
        return canvas;
    };
    const names = ['Intake', 'Compression', 'Power', 'Exhaust'];
    createDiagram(THREE, createKit(THREE), {wide: 0.46, tall: 0.3, across: {word: 'One cycle: two turns of the crankshaft'},
        up: {}, notes: names.map((text, i) => [(i + 0.5) / 4, -0.07, text, 0.23])});
    globalThis.document.createElement = page;
    assert.equal(written.length, 5);
    written.forEach((w) => assert.ok(w.middle - w.wide / 2 >= 0 && w.middle + w.wide / 2 <= canvas.width, `${w.text} is cut`));
    const row = written.slice(1);
    row.slice(1).forEach((w, i) => assert.ok(row[i].middle + row[i].wide / 2 < w.middle - w.wide / 2, `${row[i].text}|${w.text}`));
});
