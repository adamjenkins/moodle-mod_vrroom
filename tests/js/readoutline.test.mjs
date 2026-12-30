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
 * A "read the readout" task (<item>-readout-<id>) must be completable for every readout, not only one shown as a gauge
 * (2026-12-15: the orrery's daylight, noon height and distance have no gauge, so their tasks could not be done by
 * anyone): a click or Enter on the readout's line in the exhibit panel reads it, as a click on its gauge does; and in
 * the list view the readouts table, once shown, counts as read.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/readoutline.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

/** A small page: elements in a tree, simple selectors ([attr="v"], tag, both), closest(), click events that bubble. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' || key === 'height' ? 10 : nothing), apply: () => nothing});
const matches = (el, selector) => selector.split(',').some((one) => {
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
 * A room with one exhibit whose one readout has a table and no gauge (show: none), its panel opened.
 *
 * @returns {Object} {exhibits, panel, recorded}
 */
const room = () => {
    const root = element('div');
    const panel = element('section');
    panel.setAttribute('data-region', 'vrroom-exhibit');
    REGIONS.forEach((name) => {
        const r = element(name === 'readouts' ? 'dl' : 'div');
        r.setAttribute('data-region', `vrroom-exhibit-${name}`);
        panel.append(r);
    });
    root.append(panel);
    const recorded = [];
    const exhibits = createExhibits(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element('canvas'), root: root,
        announce() {}, record: (id) => recorded.push(id), position: () => [0, 0, 3], live: null, renderer: null});
    const model = new THREE.Group();
    const group = new THREE.Group();
    group.add(model);
    const record = {kind: 'exhibit', item: {id: 'orrery', name: 'Orrery'}, model: model, group: group, clips: [],
        exhibit: {title: 'Orrery', size: [1, 1, 1], builtin: true,
            readouts: [{id: 'daylight', title: 'Daylight', unit: 'h', table: [[0, 14], [10, 10]]}]}};
    exhibits.setRoom({items: new Map([['orrery', record]]), pickTargets: () => [], root: new THREE.Group()});
    exhibits.update();
    exhibits.clickItem('orrery');
    exhibits.update();
    return {exhibits, panel, recorded};
};

test('a readout with no gauge is read by a click on its line in the exhibit panel (its task can be done)', () => {
    const {exhibits, panel, recorded} = room();
    assert.equal(exhibits.gaugeAt('orrery', 'daylight'), null, 'no gauge: nothing in 3D to click');
    const dd = panel.querySelector('dd[data-readout="daylight"]');
    assert.ok(dd, 'the panel lists the readout');
    const line = dd.querySelector('[data-action="vrroom-exhibit-readout"]');
    (line || dd).click();
    assert.ok(recorded.includes('orrery-readout-daylight'), `read by its line: ${JSON.stringify(recorded)}`);
    assert.equal(line.tagName, 'BUTTON', 'a button: Enter and Space read it from the keyboard');
    assert.equal(line.type, 'button');
    assert.match(line.textContent, /14/, 'the line shows the value');
    exhibits.dispose();
});

test('the list view counts an exhibit\'s readouts table, once shown, as each of its readouts read', () => {
    const src = readFileSync(new URL('../../runtime/builtin/amd/src/listview.js', import.meta.url), 'utf8');
    const tpl = readFileSync(new URL('../../runtime/builtin/templates/listview.mustache', import.meta.url), 'utf8');
    assert.match(src, /readevents: readouts\.map\(\(r\) => eventId\(item\.id, 'readout', r\.id\)\)\.join\(' '\)/);
    assert.equal((tpl.match(/vrroom-list-readouts" data-readouts="\{\{readevents\}\}" data-item="\{\{readitem\}\}"/g)
        || []).length, 2, 'both tables (a station\'s, an item\'s) carry their readouts');
    const drawers = readFileSync(new URL('../../runtime/builtin/amd/src/listdrawer.js', import.meta.url), 'utf8');
    assert.match(src, /createDrawers\(\{[^}]*readTables: readTables/, 'the drawers count with it');
    assert.equal((drawers.match(/env\.readTables\(body, /g) || []).length, 2, 'a station opened and an item opened');
});
