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
 * Tests of a machine worked by hand in its exhibit (vrroomruntime_builtin/exhibit): what is recorded, said and drawn, and a hand
 * whose end the page never hears of.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibithands.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/** A small page: elements in a tree, simple selectors ([attr="v"], tag, both), closest(), click events that bubble. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' || key === 'height' ? 10 : nothing), apply: () => nothing});
const matches = (el, selector) => selector.split(',').some((one) => {
    if (one.trim().startsWith('.')) {
        return el.classList.contains(one.trim().slice(1));
    }
    const m = one.trim().match(/^([a-z0-9]*)((?:\[[a-z-]+(?:="[^"]*")?\])*)$/i);
    if (!m) {
        return false;
    }
    if (m[1] && el.tagName !== m[1].toUpperCase()) {
        return false;
    }
    return [...m[2].matchAll(/\[([a-z-]+)(?:="([^"]*)")?\]/gi)].every(([, name, value]) =>
        (value === undefined ? el.getAttribute(name) !== null : el.getAttribute(name) === value));
});
const element = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    const el = {
        tagName: String(tag).toUpperCase(), children: [], parentNode: null, listeners: {}, style: {}, hidden: false,
        textContent: '', value: '', checked: false, disabled: false, type: '', tabIndex: 0, offsetWidth: 100,
        offsetHeight: 20, scrollTop: 0, scrollHeight: 0, clientHeight: 0,
        get className() {
            return [...classes].join(' ');
        },
        set className(v) {
            classes.clear();
            String(v).split(/\s+/).filter((c) => c).forEach((c) => classes.add(c));
        },
        classList: {
            add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c),
            toggle: (c, on) => {
                const v = on === undefined ? !classes.has(c) : !!on;
                if (v) {
                    classes.add(c);
                } else {
                    classes.delete(c);
                }
                return v;
            },
        },
        dataset: new Proxy({}, {
            get: (t, k) => attrs.get('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())),
            set: (t, k, v) => {
                attrs.set('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(v));
                return true;
            },
            deleteProperty: (t, k) => {
                attrs.delete('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()));
                return true;
            },
            has: (t, k) => attrs.has('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())),
        }),
        setAttribute: (n, v) => attrs.set(n, String(v)),
        getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
        removeAttribute: (n) => attrs.delete(n),
        hasAttribute: (n) => attrs.has(n),
        append(...kids) {
            kids.forEach((k) => {
                if (k && typeof k === 'object') {
                    if (k.parentNode) {
                        k.remove();
                    }
                    k.parentNode = el;
                    el.children.push(k);
                }
            });
        },
        appendChild(k) {
            el.append(k);
            return k;
        },
        prepend(...kids) {
            el.append(...kids);
        },
        before() {
            return undefined;
        },
        after(...kids) {
            if (el.parentNode) {
                el.parentNode.append(...kids);
            }
        },
        insertBefore(k) {
            el.append(k);
            return k;
        },
        replaceChildren(...kids) {
            el.children.forEach((k) => {
                k.parentNode = null;
            });
            el.children = [];
            el.append(...kids);
        },
        remove() {
            if (el.parentNode) {
                el.parentNode.children = el.parentNode.children.filter((k) => k !== el);
                el.parentNode = null;
            }
        },
        get firstChild() {
            return el.children[0] || null;
        },
        get firstElementChild() {
            return el.children[0] || null;
        },
        get lastElementChild() {
            return el.children[el.children.length - 1] || null;
        },
        get nextElementSibling() {
            const sibs = el.parentNode ? el.parentNode.children : [];
            return sibs[sibs.indexOf(el) + 1] || null;
        },
        get previousElementSibling() {
            const sibs = el.parentNode ? el.parentNode.children : [];
            return sibs[sibs.indexOf(el) - 1] || null;
        },
        get isConnected() {
            return true;
        },
        get ownerDocument() {
            return globalThis.document;
        },
        all() {
            return el.children.flatMap((k) => [k, ...k.all()]);
        },
        querySelectorAll: (s) => el.all().filter((k) => matches(k, s)),
        querySelector: (s) => el.all().find((k) => matches(k, s)) || null,
        closest(s) {
            for (let n = el; n; n = n.parentNode) {
                if (matches(n, s)) {
                    return n;
                }
            }
            return null;
        },
        contains(k) {
            for (let n = k; n; n = n.parentNode) {
                if (n === el) {
                    return true;
                }
            }
            return false;
        },
        addEventListener(type, fn) {
            (el.listeners[type] = el.listeners[type] || []).push(fn);
        },
        removeEventListener(type, fn) {
            el.listeners[type] = (el.listeners[type] || []).filter((f) => f !== fn);
        },
        click() {
            const e = {type: 'click', target: el, preventDefault() {}, stopPropagation() {}};
            for (let n = el; n; n = n.parentNode) {
                (n.listeners.click || []).forEach((fn) => fn(e));
            }
        },
        focus() {
            globalThis.document.activeElement = el;
        },
        blur() {},
        scrollIntoView() {},
        scrollTo() {},
        getBoundingClientRect: () => ({left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600}),
        getContext: () => nothing,
        animate: () => ({finished: Promise.resolve(), cancel() {}}),
    };
    return el;
};
class Observer {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() {
        return [];
    }
}
globalThis.MutationObserver = Observer;
globalThis.ResizeObserver = Observer;
globalThis.IntersectionObserver = Observer;
const docel = element('html');
globalThis.document = {
    createElement: element, createElementNS: (ns, tag) => element(tag), documentElement: docel, body: element('body'),
    activeElement: null, addEventListener() {}, removeEventListener() {}, querySelector: () => null,
    querySelectorAll: () => [], getElementById: () => null, hidden: false,
};
globalThis.window = globalThis.window || globalThis;
globalThis.window.addEventListener = globalThis.window.addEventListener || (() => undefined);
globalThis.window.removeEventListener = globalThis.window.removeEventListener || (() => undefined);
globalThis.window.matchMedia = globalThis.window.matchMedia || (() => ({matches: false, addEventListener() {}}));
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || ((fn) => setTimeout(fn, 0));
globalThis.getComputedStyle = globalThis.getComputedStyle || (() => ({}));

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createExhibits} = await import('../../runtime/builtin/amd/src/exhibit.js');

/** The panel's regions (shell.mustache's data-region="vrroom-exhibit-<name>"). */
const REGIONS = ['title', 'body', 'time', 'scrub', 'readouts', 'speed', 'simlist', 'sim', 'markers', 'clock', 'card',
    'xraylist', 'xray', 'speedvalue', 'speedticks', 'simnote', 'playlabel', 'partsbox', 'parts', 'layers', 'layerlist',
    'insidecount', 'insidebox', 'following', 'followbox', 'follow', 'explodebox', 'explode', 'cuton', 'cutat', 'cut',
    'cardtitle', 'cardtext'];

/**
 * A room with a machine: one grip in the middle of the view, slid upwards, 0 to 10; the machine itself stops at 4.
 *
 * @param {Object} [more] {env, goals, rests: places its handle rests at, most: where it stops instead of at 4}
 * @returns {Object} {exhibits, panel, recorded, said, drawn, grip, send(type, y, more), value(), machine}
 */
const room = (more = {}) => {
    const root = element('div');
    const panel = element('section');
    panel.setAttribute('data-region', 'vrroom-exhibit');
    REGIONS.forEach((name) => {
        const r = element('div');
        r.setAttribute('data-region', `vrroom-exhibit-${name}`);
        panel.append(r);
    });
    const play = element('button');
    play.setAttribute('data-action', 'vrroom-exhibit-play');
    panel.append(play);
    root.append(panel);
    const reopen = element('button');
    reopen.setAttribute('data-action', 'vrroom-exhibit-reopen');
    root.append(reopen);
    const recorded = [];
    const said = [];
    const drawn = [];
    const grip = new THREE.Group();
    grip.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial()));
    let outputs = [];
    window.require = (names, ready) => ready({ACCUMULATORS: [], hashSeed: () => 1, accumulate: () => [], create: (T, {parent}) => {
        parent.add(grip);
        parent.updateMatrixWorld(true);
        return {handles: [{object: grip, param: 'a', kind: 'slide', axis: [0, 1, 0], from: 0, to: 1, rests: more.rests}],
            draw: (acc, values, how) => drawn.push([values[0], how.hand && how.hand.held]), dispose() {},
            limit: more.limit || ((v) => [Math.min(more.most || 4, v[0])]), outputs: (acc, values) => {
                outputs = values.slice();
                return {a: values[0]};
            }};
    }});
    const camera = new THREE.PerspectiveCamera(60, 800 / 600, 0.1, 50);
    camera.position.set(0, 0, 3);
    camera.updateMatrixWorld(true);
    const canvas = element('canvas');
    const calls = [];
    canvas.focus = () => calls.push('focus');
    if (more.stage) {
        canvas.parentElement = more.stage;
    }
    const exhibits = createExhibits(THREE, Object.assign({camera: camera, canvas: canvas, root: root,
        announce: (text) => said.push(text), stopWalk: () => calls.push('stopWalk'), record: (id) => recorded.push(id), position: () => [0, 0, 3], live: null,
        renderer: null}, more.env));
    const model = new THREE.Group();
    const group = new THREE.Group();
    group.add(model);
    const record = {kind: 'exhibit', item: {id: 'machine', name: 'Machine', goals: more.goals, drives: more.drives, stuck: more.stuck}, model: model, group: group,
        clips: [], exhibit: {title: 'Machine', size: [1, 1, 1], builtin: true, readouts: [],
            sim: {module: 'test', available: true, box: {size: [1, 1, 1], centre: [0, 0, 0]},
                params: [{id: 'a', title: 'A', unit: '', min: 0, max: 10, step: 1, default: 0, said: more.said}],
                outputs: [{id: 'a', title: 'A'}]},
            time: {loop: 0, speeds: [1], clips: []}}};
    const items = new Map([['machine', record]]);
    // Another exhibit, beside the visitor: nearer to the feet, but not looked at.
    if (more.beside) {
        const other = new THREE.Group();
        other.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial()));
        const place = new THREE.Group();
        place.add(other);
        place.position.set(1.5, 0, 3);
        place.updateMatrixWorld(true);
        items.set('beside', {kind: 'exhibit', item: {id: 'beside', name: 'Beside'}, model: other, group: place, clips: [],
            exhibit: {title: 'Beside', size: [1, 1, 1], builtin: true, readouts: [], time: {loop: 0, speeds: [1], clips: []}}});
    }
    exhibits.setRoom({items: items, pickTargets: () => [], root: new THREE.Group()});
    exhibits.update();
    const send = (type, y, how = {}) => {
        // Metres up from the middle of the view, 3 m away.
        const e = Object.assign({type: type, target: canvas, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 400,
            clientY: 300 - y / (3 * Math.tan(Math.PI / 6)) * 300, stopped: false, preventDefault() {}, stopPropagation() {
                e.stopped = true;
            }}, how);
        ((more.stage && more.stage.listeners[type]) || []).concat(canvas.listeners[type] || [])
            .forEach((fn) => e.stopped || fn(e));
        exhibits.update();
        return e;
    };
    return {exhibits, root, canvas, panel, reopen, recorded, said, drawn, grip, calls, send, value: () => outputs[0]};
};

test('Working a machine by its handle records the exhibit as used', () => {
    const r = room();
    r.send('pointerdown', 0);
    r.send('pointermove', 0.2);
    r.send('pointerup', 0.2);
    assert.equal(r.value(), 2);
    assert.deepEqual(r.recorded, ['machine']);
    r.exhibits.dispose();
});

test('A machine a simulation brings itself, as all those of a fair, is among those worked by hand; one without a grip is not', () => {
    const r = room({beside: true});
    const machines = r.exhibits.machines();
    assert.deepEqual(machines.map((machine) => machine.id), ['machine']);
    assert.equal(machines[0].handles[0].object, r.grip);
    assert.ok(machines[0].front > 0);
    r.exhibits.dispose();
});

test('What is said after a change is what the machine holds, not what was asked for; its slider goes back there', () => {
    const r = room();
    r.exhibits.clickItem('machine');
    r.exhibits.update();
    const input = r.panel.querySelector('[data-region="vrroom-exhibit-simparam"]');
    input.focus();
    input.value = '8';
    (r.panel.listeners.input || []).forEach((fn) => fn({target: input}));
    assert.equal(input.value, '4');
    input.value = '8';
    r.said.length = 0;
    (r.panel.listeners.change || []).forEach((fn) => fn({target: input}));
    assert.equal(input.value, '4');
    assert.equal(r.value(), 4);
    assert.ok(!JSON.stringify(r.said).includes('8'), JSON.stringify(r.said));
    r.exhibits.dispose();
});

test('A slider dragged fast and let go rests where its handle rests, and a key goes on to the next place', () => {
    const r = room({rests: [0, 3, 6, 10], most: 10});
    r.exhibits.clickItem('machine');
    r.exhibits.update();
    const input = r.panel.querySelector('[data-region="vrroom-exhibit-simparam"]');
    input.focus();
    const to = (value, type) => {
        input.value = String(value);
        (r.panel.listeners[type] || []).forEach((fn) => fn({target: input}));
        r.exhibits.update();
    };
    to(5, 'input');
    assert.equal(r.value(), 5, 'under the hand it goes everywhere');
    to(5, 'change');
    assert.equal(r.value(), 6, 'let go');
    assert.equal(input.value, '6');
    // A key is a step and its end at once: it must get away from where it stands.
    to(7, 'input');
    to(7, 'change');
    assert.equal(r.value(), 10);
    to(9, 'input');
    to(9, 'change');
    assert.equal(r.value(), 6);
    // Out and back again in one drag: where it was.
    to(9, 'input');
    to(6, 'input');
    to(6, 'change');
    assert.equal(r.value(), 6);
    r.exhibits.dispose();
});

test('A mouse button let go outside the page: the handle is let go, and the next press is a new one', () => {
    const r = room();
    r.send('pointerdown', 0);
    r.send('pointermove', 0.2);
    const back = r.send('pointermove', 0.35, {buttons: 0});
    assert.equal(r.value(), 2, 'it follows no hand');
    assert.equal(back.stopped, false);
    assert.equal(r.send('pointermove', 0.1, {buttons: 0}).stopped, false);
    r.send('pointerdown', 0);
    r.send('lostpointercapture', 0);
    assert.equal(r.send('pointerup', 0).stopped, false, 'its end is the page\'s again');
    r.exhibits.dispose();
});

test('With reduced motion a handle under a finger is drawn as it is held, and once more when it is let go', () => {
    const r = room({env: {reducedMotion: () => true}});
    const finger = {pointerType: 'touch'};
    r.send('pointerdown', 0, finger);
    assert.equal(r.drawn[r.drawn.length - 1][1], r.grip);
    r.send('pointerup', 0, finger);
    assert.equal(r.drawn[r.drawn.length - 1][1], null);
    r.exhibits.dispose();
});

test('What a goal sets goes through the machine\'s own limit', () => {
    const r = room({goals: [{id: 'g1', when: [{of: 'a', is: 9}], set: {a: 7}, asked: 'anna-Job'}], env: {recorded: (id) => id === 'anna-Job'}});
    for (let i = 0; i < 5; i++) {
        r.exhibits.update();
    }
    assert.equal(r.value(), 4);
    r.exhibits.dispose();
});

test('A handle behind a wall or a person is not taken: the press is the page\'s', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.1), new THREE.MeshBasicMaterial());
    wall.position.set(0, 0, 1);
    wall.updateMatrixWorld(true);
    const r = room({env: {obstacles: () => [wall]}});
    assert.equal(r.send('pointerdown', 0).stopped, false);
    r.exhibits.dispose();
});

test('A finger beside a grip takes it (a mouse does not); one far from it turns the view', () => {
    const r = room();
    // The grip is 0.1 m high on each side of the middle, some 18 px; a finger comes down 12 px above it.
    const beside = 0.1 + 12 / 300 * 3 * Math.tan(Math.PI / 6);
    assert.equal(r.send('pointerdown', beside).stopped, false);
    assert.equal(r.send('pointerdown', beside + 0.3, {pointerType: 'touch'}).stopped, false);
    assert.equal(r.send('pointerdown', beside, {pointerType: 'touch'}).stopped, true);
    r.send('pointermove', beside + 0.2, {pointerType: 'touch'});
    r.send('pointerup', beside + 0.2, {pointerType: 'touch'});
    assert.equal(r.value(), 2);
    r.exhibits.dispose();
});

test('Taking a handle ends a walk on its way and takes the keyboard into the room; the stage hears of the press', () => {
    const heard = [];
    const stage = Object.assign(element('div'), {dispatchEvent: (e) => heard.push(e.type)});
    const r = room({stage: stage});
    r.send('pointerdown', 0);
    assert.deepEqual(r.calls.sort(), ['focus', 'stopWalk']);
    assert.deepEqual(heard, ['pointerdown']);
    r.send('pointerup', 0);
    r.send('pointerdown', 0.9);
    assert.equal(heard.length, 1, 'a press beside it goes its own way');
    r.exhibits.dispose();
});

test('bug: the press the stage hears of says it was a finger, or the line about the keyboard shows on a phone', () => {
    const heard = [];
    const stage = Object.assign(element('div'), {dispatchEvent: (e) => heard.push(e.pointerType)});
    const r = room({stage: stage});
    r.send('pointerdown', 0, {pointerType: 'touch'});
    r.send('pointerup', 0, {pointerType: 'touch'});
    r.send('pointerdown', 0);
    assert.deepEqual(heard, ['touch', 'mouse']);
    r.exhibits.dispose();
});

test('A click beside the grips of a machine opens no panel, and counts as its use; Enter on it opens the panel', () => {
    const r = room();
    const hidden = () => r.panel.classList.contains('d-none');
    r.panel.classList.add('d-none');
    assert.equal(r.exhibits.click({x: 0, y: 0}), true, 'nobody walks through it');
    assert.equal(hidden(), true);
    assert.deepEqual(r.recorded, ['machine']);
    assert.equal(r.exhibits.activate({x: 0, y: 0}), true);
    assert.equal(hidden(), false);
    assert.equal(r.exhibits.activate({x: 0.9, y: 0.9}), false);
    r.exhibits.dispose();
});

test('After a house rule has started the room again, a machine is recorded as used again', async() => {
    let resets = 0;
    const r = room({env: {resets: () => resets}});
    const work = () => {
        r.send('pointerdown', 0);
        r.send('pointermove', 0.2);
        r.send('pointerup', 0.2);
    };
    work();
    work();
    assert.deepEqual(r.recorded, ['machine']);
    resets = 1;
    // It looks for a reset twice a second.
    await new Promise((resolve) => setTimeout(resolve, 550));
    r.exhibits.update();
    work();
    assert.deepEqual(r.recorded, ['machine', 'machine']);
    r.exhibits.dispose();
});

test('A machine that was still locked when it was worked is recorded once it has opened', () => {
    let open = false;
    const got = [];
    const r = room({env: {record: (id) => {
        if (open) {
            got.push(id);
        }
        return open ? 'applied' : 'locked';
    }}});
    const work = () => {
        r.send('pointerdown', 0);
        r.send('pointermove', 0.2);
        r.send('pointerup', 0.2);
    };
    work();
    open = true;
    work();
    work();
    assert.deepEqual(got, ['machine']);
    r.exhibits.dispose();
});

test('A machine set for a goal goes on following the teacher; one worked by hand explores alone', () => {
    const live = {setExhibit: () => null};
    const r = room({goals: [{id: 'g1', when: [{of: 'a', is: 9}], set: {a: 3}, asked: 'anna-Job'}],
        env: {live: live, mayPresent: () => false, canFollow: true, recorded: (id) => id === 'anna-Job'}});
    for (let i = 0; i < 5; i++) {
        r.exhibits.update();
    }
    assert.equal(r.value(), 3, 'set');
    assert.equal(r.exhibits.state('machine').following, true);
    r.send('pointerdown', 0);
    r.send('pointermove', 0.2);
    r.send('pointerup', 0.2);
    assert.equal(r.exhibits.state('machine').following, false);
    r.exhibits.dispose();
});

test('Enter opens the panel of the machine one looks at: it is a thing of the room too; not from afar, nor behind a nearer thing', () => {
    const r = room();
    const hidden = () => r.panel.classList.contains('d-none');
    r.panel.classList.add('d-none');
    assert.equal(r.exhibits.activate({x: 0, y: 0}, {kind: 'model', id: 'vase'}, 6), false);
    assert.equal(r.exhibits.activate({x: 0, y: 0}, null, 1), false);
    assert.equal(hidden(), true);
    assert.equal(r.exhibits.activate({x: 0, y: 0}, {kind: 'exhibit', id: 'machine'}, 6), true);
    assert.equal(hidden(), false);
    r.exhibits.dispose();
});

test('The toolbar\'s button opens the exhibit one faces, before the last one and the nearest', () => {
    const r = room({beside: true});
    const title = () => r.panel.querySelector('[data-region="vrroom-exhibit-title"]').textContent;
    const press = () => r.reopen.listeners.click.forEach((fn) => fn({}));
    press();
    assert.equal(title(), 'Machine', 'the other one is nearer to the feet, but it is not in view');
    press();
    // The last one opened was the other; one still faces the machine.
    r.exhibits.clickItem('beside');
    assert.equal(title(), 'Beside');
    press();
    press();
    assert.equal(title(), 'Machine');
    r.exhibits.dispose();
});

/** A machine that sets a wheel going: turned from 0 to 10, held as the crank is. */
const driver = (env, hint) => {
    const wheel = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const room1 = room({goals: [{id: 'runs', when: [{of: 'a', min: 10}], hold: 0, set: {a: 0}, hint: hint}],
        drives: [{object: 'wheel', axis: 'z', speed: 120}], stuck: 'The crank is stuck.',
        limit: (v, before, how = {}) => (how.locked ? [how.letgo ? 0 : Math.min(0.5, v[0])] : v),
        env: Object.assign({objectOf: (id) => (id === 'wheel' ? wheel : null), reducedMotion: () => false}, env)});
    return Object.assign(room1, {wheel});
};
const wait = (ms) => new Promise((resolve) => {
    setTimeout(resolve, ms);
});

test('A machine that drives something is held while its goal\'s task is locked', () => {
    let locked = true;
    const r = driver({locked: (id) => locked && id === 'machine-goal-runs', recorded: () => false});
    r.send('pointerdown', 0);
    r.send('pointermove', 0.8);
    assert.equal(r.value(), 0.5);
    r.send('pointerup', 0.8);
    assert.equal(r.value(), 0);
    locked = false;
    r.exhibits.dispose();
    const free = driver({locked: () => false, recorded: () => false});
    free.send('pointerdown', 0);
    free.send('pointermove', 0.8);
    assert.ok(free.value() > 7);
    free.exhibits.dispose();
});

test('Turned all the way its goal is reached with the hand still on it, and what it drives runs on', async() => {
    const r = driver({locked: () => false, recorded: () => false});
    r.send('pointerdown', 0);
    r.send('pointermove', 1.1);
    r.exhibits.update();
    assert.ok(r.recorded.includes('machine-goal-runs'));
    await wait(60);
    r.exhibits.update();
    const one = r.wheel.quaternion.clone();
    await wait(60);
    r.exhibits.update();
    assert.ok(one.angleTo(r.wheel.quaternion) > 0);
    r.exhibits.dispose();
});

test('Coming back after the goal was reached: it stands turned, and what it drives runs', async() => {
    const r = driver({locked: () => false, recorded: (id) => id === 'machine-goal-runs'});
    r.exhibits.update();
    assert.equal(r.value(), 10);
    const one = r.wheel.quaternion.clone();
    await wait(60);
    r.exhibits.update();
    assert.ok(one.angleTo(r.wheel.quaternion) > 0.3, 'at its speed at once');
    r.exhibits.dispose();
});

test('The hint of a machine that is held is not said: it would ask for what cannot be done yet', () => {
    const clock = Date.now;
    const hintsWhen = (locked) => {
        const hints = [];
        const r = driver({locked: () => locked, recorded: () => false, hint: (text) => hints.push(text)}, {text: 'Pull it round.', after: 5});
        let now = clock();
        Date.now = () => now;
        for (let i = 0; i < 30; i++) {
            now += 400;
            r.exhibits.update();
        }
        Date.now = clock;
        r.exhibits.dispose();
        return hints;
    };
    assert.deepEqual(hintsWhen(true), []);
    assert.deepEqual(hintsWhen(false), ['Pull it round.']);
});

test('Whoever tries a machine that is held sees why, at the first pull and then not more often than every ten seconds', () => {
    const clock = Date.now;
    let now = clock();
    Date.now = () => now;
    const shown = [];
    const r = driver({locked: () => true, recorded: () => false, showLocked: (id, text) => shown.push([id, text])});
    const pull = () => {
        r.send('pointerdown', 0);
        r.send('pointermove', 0.8);
        r.send('pointerup', 0.8);
    };
    pull();
    now += 3000;
    pull();
    assert.deepEqual(shown, [['machine-goal-runs', 'The crank is stuck.']]);
    now += 8000;
    pull();
    assert.equal(shown.length, 2);
    Date.now = clock;
    r.exhibits.dispose();
});

test('bug: Enter at a machine gives its first slider the keyboard, so that the arrow keys work it; Escape there closes the panel and '
        + 'goes back to the room', () => {
    const r = room();
    document.activeElement = null;
    assert.equal(r.exhibits.activate({x: 0, y: 0}), true);
    const input = r.panel.querySelector('[data-region="vrroom-exhibit-simparam"]');
    assert.ok(input);
    // (Not assert.equal(): to print two elements of this page has no end.)
    assert.ok(document.activeElement === input, 'the slider has the keyboard');
    const press = (key, target, prevented = false) => {
        const e = {key: key, code: key, target: target, defaultPrevented: prevented, preventDefault: () => (e.defaultPrevented = true)};
        (r.root.listeners.keydown || []).forEach((fn) => fn(e));
        return e.defaultPrevented;
    };
    r.calls.length = 0;
    press('Escape', input, true);
    assert.ok(!r.panel.classList.contains('d-none'), 'something in the panel used it (a tip)');
    assert.equal(press('Escape', input), true, 'used: the room keeps the keyboard');
    assert.ok(r.panel.classList.contains('d-none'));
    assert.deepEqual(r.calls, ['focus']);
    assert.equal(press('Escape', input), false, 'nothing is open');
    // With the keys back in the room meanwhile (a talk, a click there): Escape closes the open panel first all the same.
    r.exhibits.activate({x: 0, y: 0});
    assert.equal(press('Escape', r.canvas), true);
    assert.ok(r.panel.classList.contains('d-none'));
    r.exhibits.dispose();
});

test('bug: a slider is read out as its name and its value in words, not as a decimal number twice', () => {
    const said = ['0', '1 quarter', '1 half', '3 quarters', '1', '5', '6', '7', '8', '9', '10'];
    const r = room({said: said});
    r.exhibits.activate({x: 0, y: 0});
    const input = r.panel.querySelector('[data-region="vrroom-exhibit-simparam"]');
    assert.equal(input.getAttribute('aria-label'), 'A');
    input.value = '3';
    (r.panel.listeners.change || []).forEach((fn) => fn({target: input}));
    r.exhibits.update();
    assert.equal(input.getAttribute('aria-valuetext'), '3 quarters');
    r.exhibits.dispose();
    const plain = room();
    plain.exhibits.activate({x: 0, y: 0});
    assert.equal(plain.panel.querySelector('[data-region="vrroom-exhibit-simparam"]').getAttribute('aria-valuetext'), '0');
    plain.exhibits.dispose();
});

/**
 * A live room as the exhibits hear it: people who stand at the machine, one of whom may present.
 *
 * @returns {Object} {live, tell(type, event)}
 */
const liveRoom = () => {
    const heard = {};
    return {tell: (type, event) => (heard[type] || []).forEach((fn) => fn(event)), live: {
        on: (type, fn) => {
            (heard[type] = heard[type] || []).push(fn);
            return () => undefined;
        },
        canPresent: (id) => id === 'teacher', setExhibit() {}, nameOf: (id) => id}};
};
const record = (id, n) => ({i: id, n: n, t: [0, 1, 1000], l: 255, h: -1, m: -1});

test('Who may present only by standing at the machine cannot count so far ahead that nobody\'s change comes after it', () => {
    const {live, tell} = liveRoom();
    const r = room({env: {live: live, presentersAtExhibit: () => true}});
    ['student', 'teacher'].forEach((id) => tell('pose', {peerid: id, pose: {h: [0, 1.6, 0.6]}}));
    tell('peerstate', {peerid: 'student', state: {ex: [record('machine', 1)]}});
    assert.equal(r.exhibits.get('machine').latest.from, 'student', 'an honest change counts');
    tell('peerstate', {peerid: 'student', state: {ex: [record('machine', 2147483647)]}});
    tell('peerstate', {peerid: 'teacher', state: {ex: [record('machine', 2)]}});
    assert.equal(r.exhibits.get('machine').latest.from, 'teacher');
    assert.equal(r.exhibits.get('machine').seen, 2);
    r.exhibits.dispose();
});

test('Who comes in late sees an exhibit that was changed thousands of times, from somebody who only stands there', () => {
    const {live, tell} = liveRoom();
    const r = room({env: {live: live, presentersAtExhibit: () => true}});
    tell('pose', {peerid: 'student', pose: {h: [0, 1.6, 0.6]}});
    [1500, 1501].forEach((n) => tell('peerstate', {peerid: 'student', state: {ex: [record('machine', n)]}}));
    assert.equal(r.exhibits.get('machine').seen, 1501);
    r.exhibits.dispose();
});

test('Records of exhibits that are not there yet: the last three of a person are kept, and none once they have left', () => {
    const {live, tell} = liveRoom();
    const r = room({env: {live: live}});
    const say = (id) => tell('peerstate', {peerid: 'teacher', state: {ex: [record(id, 7)]}});
    const load = (ids) => {
        const items = new Map(ids.map((id) => [id, {kind: 'exhibit', item: {id: id, name: id}, model: new THREE.Group(),
            group: new THREE.Group(), clips: [], exhibit: {title: id, size: [1, 1, 1], builtin: true, readouts: [],
                time: {loop: 0, speeds: [1], clips: []}}}]));
        r.exhibits.setRoom({items: items, pickTargets: () => [], root: new THREE.Group()});
        r.exhibits.update();
        return ids.map((id) => r.exhibits.get(id).seen);
    };
    for (let i = 0; i < 100; i++) {
        say(`x-${i}`);
    }
    assert.deepEqual(load(['x-0', 'x-50', 'x-97', 'x-99']), [0, 0, 7, 7]);
    say('x-later');
    tell('peerleft', {peerid: 'teacher'});
    assert.deepEqual(load(['x-later']), [0]);
    r.exhibits.dispose();
});
