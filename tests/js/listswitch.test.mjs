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
 * The 3D room, the list view, then the 3D room again (2026-12-15: the page hung on the way back). The exhibit panel is
 * the page's own and stays when the room stops; the room's exhibits gave its body a pair of scroll cues and never took
 * them away, so the second start gave it a second pair. Each pair moved its own cues to the very top and bottom, each
 * move a change the other pair's observer saw, without end: the page never drew another frame. These tests run the
 * room's exhibits (exhibit.js createExhibits) start, stop, start on a small stand-in page whose MutationObserver
 * delivers its records until the page is quiet, and count what is left on the panel. The other modules a room starts
 * that can be built on that page (the HUD's layout, the keyboard capture) are started and stopped the same way, and
 * one test reads the runtime's sources for listeners given to the page's own elements that nothing takes away (the
 * viewer itself needs WebGL to start).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/listswitch.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

/** @var {Object[]} The observers alive: {kind, callback, targets, records, live}. */
const observers = [];
/** @var {number} How many rounds of records one settle() may deliver before the page counts as hung. */
const ROUNDS = 200;

/**
 * Whether an observer watching target with options sees a change made on node.
 *
 * @param {Object} watch {target, options}
 * @param {Object} node The node changed.
 * @param {string} type 'childList' or 'attributes'.
 * @param {string|null} name The attribute.
 * @returns {boolean}
 */
const sees = (watch, node, type, name) => {
    const o = watch.options;
    if (!o[type] || (type === 'attributes' && o.attributeFilter && !o.attributeFilter.includes(name))) {
        return false;
    }
    for (let n = node; n; n = n.parentNode) {
        if (n === watch.target) {
            return true;
        }
        if (!o.subtree) {
            return false;
        }
    }
    return false;
};

/**
 * Queue a record for every mutation observer that sees it.
 *
 * @param {Object} record {type, target, attributeName, addedNodes, removedNodes}
 */
const note = (record) => observers.forEach((ob) => {
    if (ob.kind === 'mutation' && ob.live && ob.targets.some((w) => sees(w, record.target, record.type,
            record.attributeName))) {
        ob.records.push(record);
    }
});

/**
 * Deliver the queued records until the page is quiet.
 *
 * @returns {number} The rounds it took, or Infinity: still busy after ROUNDS.
 */
const settle = () => {
    for (let round = 0; round < ROUNDS; round++) {
        const due = observers.filter((ob) => ob.live && ob.records.length);
        if (!due.length) {
            return round;
        }
        due.forEach((ob) => {
            const records = ob.records.splice(0);
            if (ob.live) {
                ob.callback(records, ob);
            }
        });
    }
    return Infinity;
};

/** A class list that records a change of the class attribute. */
class ClassList {
    constructor(el) {
        this.el = el;
        this.names = new Set();
    }
    set(value) {
        this.names = new Set(String(value).split(/\s+/).filter((c) => c));
    }
    toString() {
        return [...this.names].join(' ');
    }
    contains(c) {
        return this.names.has(c);
    }
    add(...cs) {
        const before = this.toString();
        cs.forEach((c) => this.names.add(c));
        this.changed(before);
    }
    remove(...cs) {
        const before = this.toString();
        cs.forEach((c) => this.names.delete(c));
        this.changed(before);
    }
    toggle(c, force) {
        const on = force === undefined ? !this.names.has(c) : !!force;
        if (on) {
            this.add(c);
        } else {
            this.remove(c);
        }
        return on;
    }
    changed(before) {
        if (before !== this.toString()) {
            note({type: 'attributes', target: this.el, attributeName: 'class', addedNodes: [], removedNodes: []});
        }
    }
}

/** An element with the DOM calls the exhibits, the scroll cues and the tooltips use. */
class El {
    constructor(doc, tag) {
        this.ownerDocument = doc;
        this.tagName = String(tag).toUpperCase();
        this.nodeType = 1;
        this.children = [];
        this.parentNode = null;
        this.attrs = {};
        this.dataset = {};
        this.style = {setProperty: () => null};
        this.classList = new ClassList(this);
        this.listeners = [];
        this.scrollHeight = 300;
        this.clientHeight = 100;
        this.scrollTop = 0;
        this.isConnected = true;
    }
    set className(v) {
        this.classList.set(v);
    }
    get className() {
        return this.classList.toString();
    }
    get firstChild() {
        return this.children[0] || null;
    }
    get firstElementChild() {
        return this.firstChild;
    }
    get lastElementChild() {
        return this.children[this.children.length - 1] || null;
    }
    get childElementCount() {
        return this.children.length;
    }
    setAttribute(k, v) {
        this.attrs[k] = String(v);
        if (k === 'class') {
            this.classList.set(v);
        }
    }
    getAttribute(k) {
        return k in this.attrs ? this.attrs[k] : null;
    }
    hasAttribute(k) {
        return k in this.attrs;
    }
    detach() {
        const parent = this.parentNode;
        if (parent) {
            parent.children.splice(parent.children.indexOf(this), 1);
            this.parentNode = null;
            note({type: 'childList', target: parent, attributeName: null, addedNodes: [], removedNodes: [this]});
        }
    }
    remove() {
        this.detach();
    }
    insertBefore(node, ref) {
        node.detach();
        const at = ref ? this.children.indexOf(ref) : -1;
        this.children.splice(at < 0 ? this.children.length : at, 0, node);
        node.parentNode = this;
        note({type: 'childList', target: this, attributeName: null, addedNodes: [node], removedNodes: []});
        return node;
    }
    appendChild(node) {
        return this.insertBefore(node, null);
    }
    append(...nodes) {
        nodes.forEach((n) => this.appendChild(n));
    }
    replaceChildren(...nodes) {
        [...this.children].forEach((c) => c.detach());
        this.append(...nodes);
    }
    all() {
        return this.children.flatMap((c) => [c, ...c.all()]);
    }
    matchOne(selector) {
        return selector.split(',').map((s) => s.trim()).some((s) => {
            const m = s.match(/^\[data-([a-z]+)="([^"]+)"\]$/);
            if (m) {
                return this.dataset[m[1]] === m[2];
            }
            return s.startsWith('.') && this.classList.contains(s.slice(1));
        });
    }
    querySelector(selector) {
        return this.all().find((el) => el.matchOne(selector)) || null;
    }
    querySelectorAll(selector) {
        return this.all().filter((el) => el.matchOne(selector));
    }
    closest() {
        return null;
    }
    contains(node) {
        return node === this || this.all().includes(node);
    }
    addEventListener(type, fn, options) {
        const signal = options && typeof options === 'object' ? options.signal : null;
        if (signal && signal.aborted) {
            return;
        }
        const entry = {type, fn};
        this.listeners.push(entry);
        if (signal) {
            signal.addEventListener('abort', () => this.listeners.splice(this.listeners.indexOf(entry), 1));
        }
    }
    removeEventListener(type, fn) {
        const i = this.listeners.findIndex((l) => l.type === type && l.fn === fn);
        if (i >= 0) {
            this.listeners.splice(i, 1);
        }
    }
    getBoundingClientRect() {
        return {left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100};
    }
    scrollBy() {
        return null;
    }
}

/**
 * A page with the room's root, its canvas, and the exhibit panel with its body (shell.mustache), and the globals the
 * code uses (window, document, the observers).
 *
 * @returns {Object} {doc, root, canvas, panel, body}
 */
const page = () => {
    observers.length = 0;
    const doc = {
        listeners: [],
        createElement: (tag) => new El(doc, tag),
        createElementNS: (ns, tag) => new El(doc, tag),
        defaultView: null,
    };
    doc.addEventListener = El.prototype.addEventListener.bind(doc);
    doc.removeEventListener = El.prototype.removeEventListener.bind(doc);
    const root = new El(doc, 'div');
    const canvas = new El(doc, 'canvas');
    const panel = new El(doc, 'div');
    panel.dataset.region = 'vrroom-exhibit';
    const body = new El(doc, 'div');
    body.dataset.region = 'vrroom-exhibit-body';
    panel.appendChild(body);
    root.append(canvas, panel);
    const win = {
        innerWidth: 1280,
        innerHeight: 800,
        localStorage: {getItem: () => null, setItem: () => null},
        matchMedia: () => ({matches: false}),
        listeners: [],
        getComputedStyle: () => ({overflowY: 'auto', overflowX: 'hidden'}),
    };
    win.addEventListener = El.prototype.addEventListener.bind(win);
    win.removeEventListener = El.prototype.removeEventListener.bind(win);
    doc.defaultView = win;
    globalThis.window = win;
    globalThis.document = doc;
    globalThis.MutationObserver = class {
        constructor(callback) {
            this.ob = {kind: 'mutation', callback, targets: [], records: [], live: true};
            observers.push(this.ob);
        }
        observe(target, options) {
            this.ob.live = true;
            this.ob.targets.push({target, options});
        }
        disconnect() {
            this.ob.live = false;
            this.ob.targets = [];
            this.ob.records = [];
        }
    };
    globalThis.ResizeObserver = class {
        constructor(callback) {
            this.ob = {kind: 'resize', callback, targets: [], records: [], live: true};
            observers.push(this.ob);
        }
        observe(target) {
            this.ob.targets.push({target, options: {}});
        }
        disconnect() {
            this.ob.live = false;
            this.ob.targets = [];
        }
    };
    // hudlayout.js takes them from the window.
    win.MutationObserver = globalThis.MutationObserver;
    win.ResizeObserver = globalThis.ResizeObserver;
    return {doc, root, canvas, panel, body};
};

/**
 * Three.js as far as the exhibits use it before any exhibit is placed: classes whose objects take any call.
 *
 * @returns {Object}
 */
const three = () => {
    const anything = () => new Proxy(function() {
        return undefined;
    }, {get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything()});
    return new Proxy({}, {get: () => class {
        constructor() {
            return anything();
        }
    }});
};

/**
 * What is left on the page that the room's exhibits gave it.
 *
 * @param {Object} p The page.
 * @returns {Object} {cues, tips, observers (live, on the panel), documentlisteners}
 */
const leftOn = (p) => ({
    cues: p.body.children.filter((c) => c.classList.contains('vrroom-scrollcue')).length,
    tips: p.panel.children.filter((c) => c.classList.contains('vrroom-exhibit-tip')).length,
    observers: observers.filter((ob) => ob.live && ob.targets.some((w) => p.panel.contains(w.target))).length,
    documentlisteners: p.doc.listeners.length,
});

test('the exhibits give the panel back as it was when the room stops', async() => {
    const {createExhibits} = await import('../../runtime/builtin/amd/src/exhibit.js');
    const p = page();
    const env = {camera: {userData: {}}, canvas: p.canvas, root: p.root, renderer: null};
    const exhibits = createExhibits(three(), env);
    assert.equal(settle() < ROUNDS, true, 'the first start settles');
    assert.equal(leftOn(p).cues, 2, 'the first start gives the body its two scroll cues');
    exhibits.dispose();
    assert.deepEqual(leftOn(p), {cues: 0, tips: 0, observers: 0, documentlisteners: 0},
        'nothing of the room is left on the panel or the page');
});

test('the room, the list view, then the room again: the page settles, with one pair of cues', async() => {
    const {createExhibits} = await import('../../runtime/builtin/amd/src/exhibit.js');
    const p = page();
    const env = {camera: {userData: {}}, canvas: p.canvas, root: p.root, renderer: null};
    for (let start = 1; start <= 3; start++) {
        const exhibits = createExhibits(three(), env);
        const rounds = settle();
        assert.notEqual(rounds, Infinity, `start ${start}: the page settles (it hung here before the fix)`);
        assert.equal(leftOn(p).cues, 2, `start ${start}: one pair of scroll cues on the body`);
        assert.equal(leftOn(p).tips, 1, `start ${start}: one tooltip on the panel`);
        exhibits.dispose();
    }
});

test('a list given scroll cues twice keeps one pair and settles', async() => {
    const {attachScrollCue} = await import('../../runtime/builtin/amd/src/scrollcue.js');
    const p = page();
    attachScrollCue(p.body);
    attachScrollCue(p.body);
    assert.notEqual(settle(), Infinity, 'the page settles');
    assert.equal(leftOn(p).cues, 2, 'one pair');
});

/**
 * The listeners on the page's own elements and on the document and window.
 *
 * @param {Object} p The page.
 * @returns {number}
 */
const pageListeners = (p) => [p.root, ...p.root.all()].reduce((n, el) => n + el.listeners.length, 0)
    + p.doc.listeners.length + window.listeners.length;

/**
 * The observers still watching something.
 *
 * @returns {number}
 */
const watching = () => observers.filter((ob) => ob.live && ob.targets.length).length;

test('the HUD layout and the keyboard capture leave nothing behind when the room stops', async() => {
    const {keepClear} = await import('../../runtime/builtin/amd/src/hudlayout.js');
    const {createKeyCapture} = await import('../../runtime/builtin/amd/src/keycapture.js');
    const p = page();
    const stage = new El(p.doc, 'div');
    stage.dataset.region = 'vrroom-stage';
    const bar = new El(p.doc, 'div');
    bar.className = 'vrroom-hud-buttons';
    const corner = new El(p.doc, 'div');
    corner.className = 'vrroom-hud-topleft';
    stage.append(bar, corner);
    p.root.appendChild(stage);
    window.requestAnimationFrame = () => 0;
    window.getComputedStyle = () => ({top: '0px', bottom: '0px', overflowY: 'visible', overflowX: 'visible'});
    const before = pageListeners(p);
    for (let start = 1; start <= 2; start++) {
        const stopClear = keepClear(stage);
        const keys = createKeyCapture({root: p.root, canvas: p.canvas, stage: stage,
            strings: {hint: 'h', leave: 'l', on: 'on', off: 'off'}, announce: () => null, busy: () => false});
        assert.notEqual(settle(), Infinity, `start ${start}: the page settles`);
        assert.equal(stage.dataset.vrroomHudlayout, '1', `start ${start}: the HUD layout runs`);
        assert.ok(watching() >= 4, `start ${start}: its observers watch the stage`);
        keys.dispose();
        stopClear();
        assert.deepEqual({observers: watching(), listeners: pageListeners(p) - before, hints: stage.children.length - 2},
            {observers: 0, listeners: 0, hints: 0}, `start ${start}: nothing left`);
    }
});

/**
 * The text of a call from its opening parenthesis to the one that closes it.
 *
 * @param {string} source The file.
 * @param {number} open Where the opening parenthesis is.
 * @returns {string}
 */
const callText = (source, open) => {
    let depth = 0;
    for (let i = open; i < source.length; i++) {
        depth += source[i] === '(' ? 1 : (source[i] === ')' ? -1 : 0);
        if (depth === 0) {
            return source.slice(open, i + 1);
        }
    }
    return source.slice(open);
};

test('what a room gives the page\'s own elements is taken away when it stops', () => {
    // Started once per page, not once per room (the launcher, the stand-alone page), or rendered into a host the
    // module empties when it stops (the list view): their listeners go with the page or with that content.
    const PERPAGE = new Set(['launch.js', 'standalone.js', 'listview.js']);
    const dir = new URL('../../runtime/builtin/amd/src/', import.meta.url);
    const files = readdirSync(dir, {recursive: true}).filter((f) => f.endsWith('.js') && !f.startsWith('three')
        && !PERPAGE.has(f));
    const PAGE = '(?:root|stage|canvas|viewport|document|window|doc|env\\.root|env\\.stage|env\\.canvas)';
    const leaks = [];
    files.forEach((file) => {
        const source = readFileSync(new URL(file, dir), 'utf8');
        // The page's elements by name: the page itself, and what is looked up in it.
        const names = new Set(['root', 'stage', 'canvas', 'viewport', 'document', 'window', 'env.root', 'env.stage',
            'env.canvas']);
        const lookup = new RegExp(`(?:const|let)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(?:${PAGE}\\.querySelector\\(|region\\(${PAGE},)`, 'g');
        for (const m of source.matchAll(lookup)) {
            names.add(m[1]);
        }
        const add = /([A-Za-z_$][\w$.]*)\.addEventListener\(/g;
        for (const m of source.matchAll(add)) {
            if (!names.has(m[1])) {
                continue;
            }
            const call = callText(source, m.index + m[0].length - 1);
            if (/signal|once:\s*true/.test(call)) {
                continue;
            }
            const [, type, handler] = call.match(/^\(\s*([^,()]+?)\s*,\s*([A-Za-z_$][\w$]*)?/) || [];
            // Taken away for the same handler (the event's name may come from a list, as it is given).
            const removed = handler && (source.includes(`${m[1]}.removeEventListener(${type}, ${handler}`)
                || new RegExp(`${m[1].replace('.', '\\.')}\\.removeEventListener\\([^,()]+, ${handler}\\b`).test(source));
            if (!removed) {
                const line = source.slice(0, m.index).split('\n').length;
                leaks.push(`${file}:${line} ${m[1]}.addEventListener${call.slice(0, 40)}`);
            }
        }
    });
    assert.deepEqual(leaks, [], 'listeners on the page that stay when the room stops');
});

test('every repeating timer a room starts is stopped with it', () => {
    // A live room's keep-alive (viewer.js) ran on from every start, forever: each round trip to the list view and back
    // left one more, holding that start's live-room state (2026-12-15). A setInterval keeps its id and clears it.
    const PERPAGE = new Set(['launch.js', 'standalone.js', 'listview.js']);
    const dir = new URL('../../runtime/builtin/amd/src/', import.meta.url);
    const files = readdirSync(dir, {recursive: true}).filter((f) => f.endsWith('.js') && !f.startsWith('three')
        && !PERPAGE.has(f));
    const running = [];
    files.forEach((file) => {
        const source = readFileSync(new URL(file, dir), 'utf8');
        source.split('\n').forEach((line, i) => {
            if (!/\bsetInterval\(/.test(line) || /^\s*(\/\/|\*)/.test(line)) {
                return;
            }
            // Kept by name, also when started only on a condition (`x = cond ? setInterval(...) : null`).
            const kept = line.match(/([A-Za-z_$][\w$.]*)\s*=\s*(?:[^=;?]+\?\s*)?(?:window\.)?setInterval\(/);
            const name = kept ? kept[1] : null;
            if (!name || !new RegExp(`clearInterval\\(${name.replace(/[.$]/g, '\\$&')}\\)`).test(source)) {
                running.push(`${file}:${i + 1} ${line.trim()}`);
            }
        });
    });
    assert.deepEqual(running, [], 'intervals that outlive the room');
});
