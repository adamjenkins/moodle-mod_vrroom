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
 * While one works at a machine on a phone, nothing of the interface lies over a handle, a number or a picture of it (24 Dec 2026:
 * the button bar lay over the coin machine's total, the meters over its left half, the keeper's bubble over its big square).
 *
 * The five machines of sim/numbers are built as in the room and seen as in the pictures of that day; the interface's rectangles
 * are those of the pictures (844 x 390) and of the stylesheet, the bubble is the one characters.js opens.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/workview.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {El} from './support/bubblepage.mjs';

const noop = () => undefined;
// Figures are drawn 150 px high on their plates: some 82 px a letter.
const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : (text) => ({width: 82 * String(text || '').length, addColorStop: noop})),
    set: (o, k, x) => {
        o[k] = x;
        return true;
    }});
const makeElement = document.createElement;
document.createElement = (tag) => (tag === 'canvas' ? {width: 0, height: 0, getContext: () => pen} : makeElement(tag));
let phone = true;
window.matchMedia = () => ({matches: phone, addEventListener: noop, removeEventListener: noop});

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {run} = await import('../../sim/numbers/amd/src/sim.js');
const work = await import('../../runtime/builtin/amd/src/workview.js').catch(() => null);
const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
const list = JSON.parse(readFileSync(new URL('../../sim/numbers/machines.json', import.meta.url), 'utf8'));

const NAMES = ['pizza', 'juice', 'coins', 'ribbons', 'engine'];
const SCREENS = {sideways: {width: 844, height: 390}, upright: {width: 390, height: 844}};
// From the machine's middle: where the pictures were taken, and its ring on the floor (2.3 m before its front).
const PLACES = [2.3, 2.84];
const QUESTION = 'Which is more, 0.45 or 0.6? Show the bigger one, and look at the big square.';
const LONG = Array(6).fill(QUESTION).join(' ');

const rect = (left, top, width, height) => ({left, top, width, height, right: left + width, bottom: top + height});
const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const told = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(',');

/**
 * What a rule of the stylesheet says, or '' when there is none.
 *
 * @param {string} selector One of the rule's selectors, as it is written there.
 * @param {string} property
 * @returns {string}
 */
const known = new Map();
const says = (selector, property) => {
    const key = selector + '|' + property;
    if (!known.has(key)) {
        known.set(key, readRule(selector, property));
    }
    return known.get(key);
};
const readRule = (selector, property) => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',')
        .some((one) => one.trim() === selector));
    const found = rules.map((m) => m[2].match(new RegExp('(?:^|[;\\s])' + property + ':\\s*([^;]+);'))).filter((m) => m).pop();
    return found ? found[1].trim() : '';
};

/**
 * Whether an element is what a simple selector names.
 *
 * @param {El} el
 * @param {string} what '.class' or '[data-action="..."]' or '[data-region="..."]'
 * @returns {boolean}
 */
const isIt = (el, what) => {
    const data = what.match(/^\[data-(\w+)="([^"]+)"\]$/);
    return data ? el.dataset[data[1]] === data[2] : /^\.[\w-]+$/.test(what) && el.classes.has(what.slice(1));
};

/**
 * A machine as it stands in the room, its front to +z.
 *
 * @param {string} name
 * @param {string} at 'start', 'most' or 'half': how its handles stand.
 * @returns {Promise<Object>} {id, parent, handles, size, front}
 */
const machineOf = async(name, at) => {
    const module = await import(`../../sim/numbers/amd/src/machines/${name}.js`);
    const parent = new THREE.Group();
    const works = run(THREE, module, parent);
    const values = {start: module.PARAMS.map((p) => p.start), most: module.PARAMS.map((p) => p.max),
        half: module.PARAMS.map((p) => p.min + Math.round((p.max - p.min) / 2 / p.step) * p.step)}[at];
    works.draw([], works.limit(values, module.PARAMS.map((p) => p.start)), {still: true});
    parent.updateMatrixWorld(true);
    return {id: name, parent: parent, handles: works.handles, size: list[name].size, front: 2.84};
};

/**
 * The camera of the room's page (viewer.js: 70 degrees, on an upright screen 72 across but 110 at most), looking at a machine.
 *
 * @param {Object} screen {width, height}
 * @param {number} far From the machine's middle (m).
 * @returns {Object} THREE.PerspectiveCamera
 */
const cameraAt = (screen, far) => {
    const across = 2 * Math.atan(Math.tan(Math.PI / 5) * screen.height / screen.width) * 180 / Math.PI;
    const camera = new THREE.PerspectiveCamera(Math.min(110, Math.max(70, across)), screen.width / screen.height, 0.05, 100);
    camera.position.set(0, 1.6, far);
    camera.lookAt(0, 1.15, 0);
    camera.updateMatrixWorld(true);
    return camera;
};

/**
 * Its handles, numbers and pictures as they are seen: all that is shown but what stands on the floor (the cabinet).
 *
 * @param {Object} machine As machineOf().
 * @param {Object} camera
 * @param {Object} screen
 * @returns {Object[]} [{what, left, top, right, bottom}]
 */
const partsOf = (machine, camera, screen) => {
    const parts = [];
    const isIn = (object, test) => {
        for (let o = object; o; o = o.parent) {
            if (test(o)) {
                return true;
            }
        }
        return false;
    };
    machine.parent.traverseVisible((o) => {
        if (!o.isMesh) {
            return;
        }
        const handle = isIn(o, (q) => machine.handles.some((h) => h.object === q));
        const figure = isIn(o, (q) => q.userData.figure !== undefined);
        const points = [];
        const matrix = new THREE.Matrix4();
        const {position} = o.geometry.attributes;
        for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
            matrix.identity();
            if (o.isInstancedMesh) {
                o.getMatrixAt(i, matrix);
            }
            matrix.premultiply(o.matrixWorld);
            for (let k = 0; k < position.count; k++) {
                points.push(new THREE.Vector3().fromBufferAttribute(position, k).applyMatrix4(matrix));
            }
        }
        const low = points.reduce((least, p) => Math.min(least, p.y), Infinity);
        // What is put away lies under the floor.
        if (!points.length || low < -0.1 || (!handle && !figure && low < 0.3)) {
            return;
        }
        const seen = points.map((p) => p.project(camera));
        const xs = seen.map((p) => (p.x + 1) / 2 * screen.width);
        const ys = seen.map((p) => (1 - p.y) / 2 * screen.height);
        const most = (all) => all.reduce((a, b) => Math.max(a, b), -Infinity);
        const least = (all) => all.reduce((a, b) => Math.min(a, b), Infinity);
        parts.push({what: (handle && 'handle') || (figure && 'number') || 'picture', left: least(xs), right: most(xs),
            top: least(ys), bottom: most(ys)});
    });
    return parts;
};

const WORKING = '.vrroom-stage.vrroom-working ';
const NOBAR = '.vrroom-stage.vrroom-working:not(:has(.vrroom-tourbar:not(.d-none))) ';

/**
 * The page of the room on a screen: what of the interface shows, and where.
 *
 * @param {Object} screen {width, height}
 * @param {Object} machine As machineOf().
 * @param {Object} camera
 * @param {Object} [how] {line (what the keeper says), keeper ([x, y, z]), notice (whether one shows)}
 * @returns {Promise<Object>} {stage, view, frames(n), rects() → {name: rectangle}, bubble, buttons}
 */
const pageOf = async(screen, machine, camera, how = {}) => {
    const {width, height} = screen;
    const upright = width < height;
    const stage = new El('div');
    stage.classList.add('vrroom-stage');
    stage.offsetParent = stage;
    stage.closest = () => null;
    stage.style.setProperty = noop;
    stage.style.removeProperty = noop;
    const canvas = new El('canvas');
    [stage, canvas].forEach((el) => (el.getBoundingClientRect = () => rect(0, 0, width, height)));
    const all = (el) => el.kids.filter((k) => k instanceof El).flatMap((k) => [k].concat(all(k)));
    stage.querySelectorAll = (what) => all(stage).filter((el) => what.split(',').some((one) => isIt(el, one.trim())));
    const working = () => stage.classes.has('vrroom-working');
    const put = (parent, name, data, box) => {
        const el = new El(name === 'button' ? 'button' : 'div');
        el.className = name;
        Object.assign(el.dataset, data);
        el.getBoundingClientRect = box;
        Object.defineProperty(el, 'offsetParent', {get: () => (el.getBoundingClientRect().width ? stage : null)});
        parent.appendChild(el);
        return el;
    };
    const none = rect(0, 0, 0, 0);
    // The bar as in the pictures: 339 px of buttons; its "..." alone is 44 px, its padding and its edge.
    const folded = () => working() && says(WORKING
        + '.vrroom-hud-buttons > :not(.vrroom-hud-more):not(.vrroom-hud-live)'
        + ':not(.vrroom-stagechip)', 'display') === 'none';
    const bar = put(stage, 'vrroom-hud-buttons', {}, () => (folded() ? rect(width - 66, 12, 54, 54)
        : rect(width - 351, 12, 339, 54)));
    const walk = put(bar, 'vrroom-gbtn', {action: 'vrroom-fly-toggle'}, () => (folded() ? none : rect(width - 346, 17, 87, 44)));
    const more = put(bar, 'vrroom-hud-more', {action: 'vrroom-more-toggle'}, () => (folded() ? rect(width - 61, 17, 44, 44)
        : rect(width - 111, 17, 44, 44)));
    put(stage, 'vrroom-pill', {action: 'vrroom-toggle-progress'}, () => rect(12, 72, 159, 44));
    const away = () => working() && says(WORKING + '.vrroom-hud-pills > .vrroom-meter', 'position') === 'absolute'
        && says(WORKING + '.vrroom-hud-pills > .vrroom-meter', 'width') === '1px';
    put(stage, 'vrroom-meter', {}, () => (away() ? rect(12, 122, 1, 1) : rect(12, 122, 167, 30)));
    put(stage, 'vrroom-meter', {}, () => (away() ? rect(12, 122, 1, 1) : rect(upright ? 12 : 185, upright ? 158 : 122, 247, 30)));
    const foot = () => (working() && upright && parseFloat(says(NOBAR + '.vrroom-stick', 'bottom'))) || 25;
    const stick = put(stage, 'vrroom-stick', {region: 'vrroom-stick'}, () => rect(16, height * (1 - foot() / 100) - 120, 120, 120));
    const words = (w, text, least) => least + Math.ceil(String(text).length / ((w - 34) / 7.6)) * 25.6;
    const vars = (el, name) => {
        el.vars = {};
        el.style.setProperty = (key, value) => (el.vars[key] = value);
        el.style.removeProperty = (key) => delete el.vars[key];
        return (key) => parseFloat(el.vars[name + key]);
    };
    // The notices: 480 px at most under the pill; hudlayout.js moves them off the joystick.
    const note = 'The coin lamp on the Big Wheel lights up. Go and see.';
    let given = noop;
    const notices = put(stage, 'vrroom-notices', {region: 'vrroom-notices'}, () => {
        if (!how.notice) {
            return none;
        }
        if (notices.classes.has('vrroom-besidework')) {
            return rect(given('-left'), given('-top'), given('-width'),
                Math.min(given('-height'), words(given('-width'), note, 14)));
        }
        const w = Math.min(480, width - 32);
        return rect((width - w) / 2, 124, w, words(w, note, 14));
    });
    given = vars(notices, '--vrroom-work');
    const wide = {get: () => notices.getBoundingClientRect().width};
    Object.defineProperties(notices, {offsetWidth: wide, offsetHeight: {get: () => notices.getBoundingClientRect().height}});

    const view = work ? work.createWorkview(THREE, {stage: stage, canvas: canvas, camera: () => camera, machines: () => [machine],
        eyes: () => camera.position.toArray()}) : null;
    const people = createCharacters(THREE, {camera: camera, canvas: canvas, stage: stage, work: view,
        position: () => [camera.position.x, 0, camera.position.z], announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop, lookAt: noop,
            dispose: noop, setTalking: noop})})});
    people.setRoom(new THREE.Group(), {characters: [{id: 'bea', name: 'Bea', place: {position: how.keeper || [3, 0, 0.3]},
        dialogue: {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}}}]});
    await new Promise((resolve) => setTimeout(resolve, 5));
    const bubble = stage.querySelector('.vrroom-npc-bubble');
    const narrowed = vars(bubble, '--vrroom-work');
    const isBeside = () => bubble.classes.has('vrroom-npc-besidework');
    const bubbleWidth = () => (isBeside() ? narrowed('-width') : Math.min(352, width - 16));
    const full = () => words(bubbleWidth(), how.line || '', 60);
    Object.defineProperties(bubble, {offsetWidth: {get: bubbleWidth}, scrollHeight: {get: full}, offsetHeight: {get: () =>
        Math.min(full(), isBeside() ? narrowed('-height') : parseFloat(bubble.style.maxHeight) || Infinity)}});
    bubble.getBoundingClientRect = () => (bubble.classes.has('d-none') ? none : rect(parseFloat(bubble.style.left)
        - bubble.offsetWidth / 2, parseFloat(bubble.style.top) - bubble.offsetHeight, bubble.offsetWidth, bubble.offsetHeight));
    if (how.line) {
        people.warn('bea', how.line, '');
    }
    let now = 1000;
    const frames = (n) => {
        for (let i = 0; i < n; i++) {
            now += 50;
            people.update(0.05, now);
            if (view) {
                view.update(now);
            }
        }
    };
    const rects = () => Object.fromEntries(Object.entries({'the bar': [bar],
        'the task chip': stage.querySelectorAll('.vrroom-pill'),
        'a meter': stage.querySelectorAll('.vrroom-meter'), 'the joystick': [stick], 'the bubble': [bubble], 'a notice': [notices]})
        .flatMap(([name, els]) => els.map((el, i) => [els.length > 1 ? name + ' ' + (i + 1) : name, el.getBoundingClientRect()]))
        .filter(([, r]) => r.width > 1));
    return {stage, view, frames, rects, bubble, buttons: {bar, walk, more}, stick, camera};
};

for (const [way, screen] of Object.entries(SCREENS)) {
    for (const name of NAMES) {
        test(`${name}, a phone ${way}: nothing lies over a handle, a number or a picture`, async() => {
            const over = [];
            for (const far of PLACES) {
                for (const at of ['start', 'half', 'most']) {
                    for (const keeper of [[3, 0, 0.3], [-3, 0, 0.3], [1.5, 0, 0.6]]) {
                        const machine = await machineOf(name, at);
                        const camera = cameraAt(screen, far);
                        const page = await pageOf(screen, machine, camera, {line: QUESTION, notice: true, keeper: keeper});
                        page.frames(40);
                        const rects = page.rects();
                        assert.ok(rects['the bubble'], 'somebody speaks');
                        const parts = partsOf(machine, camera, screen);
                        assert.ok(parts.some((p) => p.what === 'handle'), 'its handles are seen');
                        Object.entries(rects).forEach(([what, r]) => {
                            const hit = parts.find((p) => meets(r, p));
                            if (hit) {
                                over.push(`${what} ${told(r)} over a ${hit.what} ${told(hit)} (${far} m, ${at}, ${keeper[0]})`);
                            }
                            assert.ok(r.left >= 0 && r.top >= 0 && r.right <= screen.width && r.bottom <= screen.height,
                                `${what} is in the picture: ${told(r)}`);
                        });
                        if (page.stage.classes.has('vrroom-working')) {
                            const others = Object.entries(rects);
                            others.forEach(([a, p], i) => others.slice(i + 1).forEach(([b, q]) =>
                                assert.ok(!meets(p, q), `${a} ${told(p)} over ${b} ${told(q)}`)));
                            assert.ok(rects['the bubble'].width >= 200, 'wide enough to read');
                            assert.ok(rects['the bubble'].height >= page.bubble.scrollHeight, 'all of the question is seen');
                        }
                    }
                }
            }
            assert.deepEqual(over, [], over.length + ' lie over it');
        });
    }
}

/** A coin machine before the visitor, and a page that has seen it for two seconds. */
const atCoins = async(screen, how) => {
    const machine = await machineOf('coins', 'start');
    const camera = cameraAt(screen, 2.3);
    const page = await pageOf(screen, machine, camera, how);
    page.frames(40);
    return Object.assign(page, {machine});
};

test('a talk too long for its place is scrolled to, and lies over nothing either', async() => {
    for (const screen of Object.values(SCREENS)) {
        const page = await atCoins(screen, {line: LONG});
        const {bubble} = page;
        const box = bubble.getBoundingClientRect();
        assert.ok(bubble.scrollHeight > box.height, 'it does not fit');
        assert.ok(box.width >= 200 && box.height >= 96, told(box));
        const hit = partsOf(page.machine, page.camera, screen).concat(page.stick.getBoundingClientRect(),
            page.buttons.bar.getBoundingClientRect()).find((r) => meets(r, box));
        assert.equal(hit, undefined, told(box));
    }
});

test('the bubble stays where it is from frame to frame', async() => {
    for (const screen of Object.values(SCREENS)) {
        const page = await atCoins(screen, {line: QUESTION, notice: true});
        const was = page.rects();
        for (let i = 0; i < 30; i++) {
            page.frames(1);
            assert.deepEqual(page.rects(), was);
        }
    }
});

test('all comes back when one turns away or steps back, not at once, and never under a thumb on the joystick', async() => {
    const page = await atCoins(SCREENS.upright, {});
    const isFolded = () => page.stage.classes.has('vrroom-working');
    assert.ok(isFolded());
    page.camera.rotation.set(0, Math.PI / 2, 0);
    page.camera.updateMatrixWorld(true);
    page.frames(6);
    assert.ok(isFolded(), 'a glance aside');
    page.stick.on.pointerdown();
    page.frames(40);
    assert.ok(isFolded(), 'the joystick would move under the thumb');
    page.stick.on.pointerup();
    page.frames(4);
    assert.ok(!isFolded());
    assert.equal(Math.round(page.rects()['the bar'].width), 339);
});

test('the keyboard\'s place is not lost when the button it is on folds away', async() => {
    const machine = await machineOf('coins', 'start');
    const page = await pageOf(SCREENS.sideways, machine, cameraAt(SCREENS.sideways, 2.3));
    page.buttons.walk.focus();
    page.frames(40);
    assert.ok(page.stage.classes.has('vrroom-working'));
    assert.equal(document.activeElement, page.buttons.more);
});

test('the "..." button of the folded bar has all the others but the microphone, which stays', async() => {
    const {menuButtons} = await import('../../runtime/builtin/amd/src/stagebar.js');
    const button = (action, name = '') => {
        const el = new El('button');
        el.className = name;
        el.dataset.action = action;
        return el;
    };
    const live = new El('span');
    live.append(button('vrroom-hud-mic'), button('vrroom-hud-people'));
    const bar = [button('vrroom-fly-toggle'), button('vrroom-home', 'vrroom-hud-extra'), button('vrroom-fullscreen', 'd-none'),
        button('vrroom-more-toggle'), button('vrroom-exit')];
    const root = {querySelector: () => live, querySelectorAll: (what) => bar.concat(live.kids)
        .filter((el) => !what.includes('extra') || el.classes.has('vrroom-hud-extra'))};
    let display = 'none';
    window.getComputedStyle = () => ({display: display});
    const names = (folded) => menuButtons(root, folded).map((el) => el.dataset.action.replace('vrroom-', ''));
    assert.deepEqual(names(false), ['home']);
    assert.deepEqual(names(true), ['fly-toggle', 'home', 'exit']);
    display = 'inline-flex';
    assert.deepEqual(names(true), ['fly-toggle', 'home', 'exit', 'hud-people']);
});

test('on a wide screen nothing folds, and only a bubble that would lie over the machine goes beside it', async() => {
    phone = false;
    try {
        const screen = {width: 1280, height: 720};
        for (const [keeper, moves] of [[[1.2, 0, 0.6], true], [[3.2, 0, -0.5], false]]) {
            const page = await atCoins(screen, {line: QUESTION, keeper: keeper});
            assert.ok(!page.stage.classes.has('vrroom-working'));
            const {bubble} = page;
            const box = bubble.getBoundingClientRect();
            assert.equal(bubble.classes.has('vrroom-npc-besidework'), moves, told(box));
            assert.equal(partsOf(page.machine, page.camera, screen).find((r) => meets(r, box)), undefined, told(box));
        }
    } finally {
        phone = true;
    }
});

test('beside, over or under each machine there is a place for a bubble, and its box holds all its parts', async() => {
    const {freePlaces, piecesOf, seenAs} = work;
    for (const [way, screen] of Object.entries(SCREENS)) {
        for (const name of NAMES) {
            for (const far of PLACES) {
                const machine = await machineOf(name, 'start');
                const camera = cameraAt(screen, far);
                const box = seenAs(THREE, piecesOf(THREE, machine), machine.parent.matrixWorld, camera, {left: 0, top: 0,
                    ...screen});
                partsOf(machine, camera, screen).forEach((p) => assert.ok(p.left >= box.left - 1 && p.right <= box.right + 1
                    && p.top >= box.top - 1 && p.bottom <= box.bottom + 1, `${p.what} ${told(p)} is in ${told(box)}`));
                const page = await pageOf(screen, machine, camera);
                page.frames(40);
                const places = freePlaces(screen, Object.values(page.rects()).concat(box), 200, 96);
                assert.ok(places.length, `${name} ${way}: the machine ${told(box)} leaves no place 200 px wide`);
            }
        }
    }
});

test('bug: the joystick stays up while a tour\'s bar is under it, all hear you stays in sight, and nothing is mirrored', () => {
    assert.equal(says(NOBAR + '.vrroom-stick', 'bottom'), '12%');
    assert.equal(says(WORKING + '.vrroom-stick', 'bottom'), '');
    assert.match(css, /\.vrroom-working \.vrroom-hud-buttons > :not\([^{]*:not\(\.vrroom-stagechip\)[^{]*\{\s*display: none;/);
    // Reckoned from the left in every language: Moodle turns left into right for one written from the right.
    assert.match(css, /\/\*rtl:ignore\*\/\s*left: var\(--vrroom-work-left\);/);
});
