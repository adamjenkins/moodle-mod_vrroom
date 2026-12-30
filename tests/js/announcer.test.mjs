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
 * Announcements from a place in the room (announcer.js, graph.js): a say with "from" is carried to the room, shown in
 * a banner that stays until the next one or until closed, read once, and its chime comes from the spot's side.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnnouncer, spotOf, chimeFrom, MAX_PAN, MIN_LEVEL} from 'vrroomruntime_builtin/announcer';
import {evaluate, validate} from 'vrroomruntime_builtin/graph';
import {english} from './support/lang-en.mjs';

/**
 * A minimal element: what announcer.js and util.announce use.
 *
 * @param {string} tag The tag name.
 * @returns {Object}
 */
const element = (tag) => {
    const classes = new Set();
    const el = {
        tag: tag, children: [], dataset: {}, attributes: {}, listeners: {}, textContent: '', removed: false,
        classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c)},
        set className(value) {
            classes.clear();
            value.split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        },
        append: (...kids) => el.children.push(...kids),
        appendChild: (kid) => el.children.push(kid),
        setAttribute: (name, value) => {
            el.attributes[name] = value;
        },
        addEventListener: (type, fn) => {
            el.listeners[type] = fn;
        },
        remove: () => {
            el.removed = true;
        },
    };
    return el;
};

globalThis.document = {createElement: element};
let timers = [];
globalThis.window = Object.assign(globalThis.window || {}, {setTimeout: (fn, ms) => {
    timers.push({fn: fn, ms: ms || 0});
    return timers[timers.length - 1];
}, clearTimeout: (timer) => {
    timers = timers.filter((one) => one !== timer);
}});
/** Let a number of milliseconds pass: what was to come within them comes. */
const pass = (ms) => {
    const due = timers.filter((timer) => timer.ms <= ms);
    timers = timers.filter((timer) => timer.ms > ms);
    due.forEach((timer) => timer.fn());
};

/**
 * A room's root with its live region, counting what the live region was given to read.
 *
 * @returns {Object} {root, live, reads}
 */
const page = () => {
    const live = element('div');
    const reads = [];
    const root = {querySelector: (selector) => (selector === '[data-region="vrroom-live"]' ? live : null)};
    // Each announce() writes the live region once, after a moment (util.announce): one write is one reading.
    const flush = () => {
        const count = timers.filter((timer) => timer.ms < 1000).length;
        pass(999);
        reads.push(...Array(count).fill(live.textContent));
    };
    return {root, live, reads, flush};
};

test('a say from a spot is valid and carried to the room; a from that is not a name is refused', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [{id: 'o', type: 'interact', target: 'x', title: 'o', points: 1}],
        rules: [{id: 'call', on: {on: 'objective_completed', objective: 'o'},
            actions: [{do: 'say', from: 'pa', text: 'Flight VR 214 is now boarding.'}]}]};
    assert.deepEqual(validate(graph), []);
    const result = evaluate(graph, [{verb: 'interacted', type: 'object', id: 'x'}]);
    const say = result.effects.find((e) => e.do === 'say');
    assert.equal(say.from, 'pa');
    assert.equal(say.text, 'Flight VR 214 is now boarding.');
    graph.rules[0].actions[0].from = 'the PA!';
    assert.deepEqual(english(validate(graph)), ['rules[0].actions[0].from is not the name of a spot']);
});

test('the banner stays until the next announcement, until closed or until it was read, and each is read once', () => {
    const {root, reads, flush} = page();
    timers.splice(0);
    const stage = element('div');
    const announcer = createAnnouncer(root, stage);
    const banner = stage.children[0];
    assert.equal(banner.dataset.region, 'vrroom-announcement');
    assert.equal(banner.classList.contains('d-none'), true);
    // The banner is no live region of its own: only the page's live region reads it, once.
    assert.equal(banner.attributes['aria-live'], undefined);
    assert.equal(banner.attributes.role, undefined);

    announcer.show('Flight VR 214 is now boarding.');
    flush();
    assert.equal(banner.classList.contains('d-none'), false);
    assert.equal(announcer.text(), 'Flight VR 214 is now boarding.');
    assert.deepEqual(reads, ['Flight VR 214 is now boarding.']);
    // It is not read again.
    flush();
    assert.equal(announcer.text(), 'Flight VR 214 is now boarding.');
    assert.deepEqual(reads, ['Flight VR 214 is now boarding.']);

    announcer.show('Last call for VR 214.');
    flush();
    assert.equal(announcer.text(), 'Last call for VR 214.');
    assert.deepEqual(reads, ['Flight VR 214 is now boarding.', 'Last call for VR 214.']);

    const close = banner.children.find((c) => c.dataset.action === 'vrroom-announcement-close');
    close.listeners.click({stopPropagation: () => null});
    assert.equal(announcer.text(), '');
    assert.equal(banner.classList.contains('d-none'), true);

    // It goes by itself once it was read, but not under the hands of somebody about to close it.
    const long = 'Flight VR 214 to Sendai is now boarding at gate twelve. Please have your boarding pass and your passport ready.';
    announcer.show(long);
    pass(5000);
    assert.equal(announcer.text(), long);
    document.activeElement = close;
    pass(20000);
    assert.equal(announcer.text(), long);
    document.activeElement = null;
    pass(20000);
    assert.equal(announcer.text(), '');
    announcer.dispose();
    assert.equal(banner.removed, true);
});

test('the chime comes from the spot: panned to its side, quieter the farther it is, never silent', () => {
    const places = {spots: [{name: 'cafe_queue_1', position: [11.35, 3.8, -8.45]}, {name: 'pa', position: [0.5, 3.8, -5.5]}]};
    assert.deepEqual(spotOf(places, 'pa'), [0.5, 3.8, -5.5]);
    assert.equal(spotOf(places, 'tannoy'), null);
    assert.equal(spotOf(null, 'pa'), null);

    const ahead = chimeFrom([0, 0, -2]);
    assert.equal(ahead.pan, 0);
    const right = chimeFrom([5, 0, 0]);
    assert.equal(right.pan, MAX_PAN);
    assert.equal(chimeFrom([-5, 0, 0]).pan, -MAX_PAN);
    assert.ok(chimeFrom([0, 0, -30]).level < ahead.level);
    assert.equal(chimeFrom([0, 0, -10000]).level, MIN_LEVEL);
    assert.equal(chimeFrom([0, 0, 0]).level, 1);
});
