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
 * A visit task that opens while the visitor stands in its place counts with their next step in it, not at once
 * (vrroomruntime_builtin/underfoot, used by the viewer).
 *
 * The Inventors' Timeline, 2026-12-23: "Step into the frame" opens when Kuba's talk ends. Whoever stood before the frame
 * while he talked was taken to 1684 in the second he stopped, without a step of their own.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/underfoot.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const util = await import('../../runtime/builtin/amd/src/util.js');
const {createUnderfoot, STEP} = await import('../../runtime/builtin/amd/src/underfoot.js').catch(() => ({}));

const FRAME = {id: 'frame-front', center: [4, 1, 5], size: [2, 2, 2]};
const TASK = {id: 'step-in', type: 'visit_zone', zone: 'frame-front', title: 'Step into the frame'};

/**
 * The viewer's own two pieces of code, cut out of viewer.js and run with stand-ins: what a task's opening does, and what
 * each frame does for the places.
 *
 * @param {Object} o {station: the place is a station's, panorama: a photo room}
 * @returns {Object} {open(tasks), frame(), at (the feet, to be set), entered[], said[], hushed[]}
 */
const viewer = (o = {}) => {
    const source = fs.readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const cut = (from, to) => {
        const start = source.indexOf(from);
        assert.ok(start >= 0, `viewer.js has "${from}"`);
        return source.slice(start, source.indexOf(to, start));
    };
    const view = {at: [4, 0, 5], entered: [], said: [], hushed: []};
    const inside = new Set();
    const underfoot = createUnderfoot ? createUnderfoot({say: (title) => view.said.push(title), hush: () => view.hushed.push(true)}) : null;
    const given = {inside, underfoot, enteredrecorded: new Set(), awaiting: new Set(), current: {doc: {}}, session: {record: () => ''},
        zonePoint: () => view.at, zonesOf: () => [FRAME], zoneContains: util.zoneContains, sceneid: () => 's',
        zoneHidden: () => false,
        stations: {isStationZone: () => !!o.station}, isPanorama: () => !!o.panorama, restarting: false, arriveInZone: (zone) => view.entered.push(zone.id)};
    const names = Object.keys(given);
    const make = (code) => new Function(...names, 'message', code);
    const opened = make(cut('const point = zonePoint();\n        message.unlocked.forEach', 'if (!again) {'));
    const frame = make(cut('const testZones = () => {', '// A tap on a zone box in AR') + '\ntestZones();');
    const run = (fn, message) => fn(...names.map((n) => given[n]), message);
    view.open = (tasks) => run(opened, {unlocked: tasks});
    view.frame = () => run(frame);
    return view;
};

test('the task opens under the visitor: nothing happens until they take a step, then it counts once', () => {
    const v = viewer();
    v.frame();
    v.entered.length = 0;      // walked in while the task was locked
    v.open([TASK]);
    v.frame();
    assert.deepEqual(v.entered, [], 'taken away without a step');
    v.at = [4.1, 0, 5];        // a sway, no step
    v.frame();
    assert.deepEqual(v.entered, [], 'a sway is not a step');
    v.at = [4.4, 0, 5];
    v.frame();
    v.frame();
    assert.deepEqual(v.entered, ['frame-front'], 'one step inside the place counts, once');
});

test('they are told that they are there, and the notice goes with the step', () => {
    const v = viewer();
    v.frame();
    v.open([TASK]);
    assert.deepEqual(v.said, ['Step into the frame']);
    assert.equal(v.hushed.length, 0);
    v.at = [4.4, 0, 5];
    v.frame();
    assert.equal(v.hushed.length, 1);
});

test('who leaves the place and comes back in enters it as always', () => {
    const v = viewer();
    v.frame();
    v.entered.length = 0;
    v.open([TASK]);
    v.at = [8, 0, 5];
    v.frame();
    assert.deepEqual(v.entered, [], 'outside');
    assert.equal(v.hushed.length, 1, 'the notice goes when they leave');
    v.at = [4, 0, 5];
    v.frame();
    assert.deepEqual(v.entered, ['frame-front']);
});

test('a station waits for its own deliberate act, and in a photo room nobody can step: both as before', () => {
    ['station', 'panorama'].forEach((kind) => {
        const v = viewer({[kind]: true});
        v.frame();
        v.entered.length = 0;
        v.open([TASK]);
        assert.deepEqual(v.entered, ['frame-front'], kind);
    });
});

test('a place the visitor does not stand in is not touched by its task opening', () => {
    const v = viewer();
    v.at = [8, 0, 5];
    v.frame();
    v.open([TASK]);
    v.frame();
    assert.deepEqual([v.entered, v.said], [[], []]);
});

test('a step is shorter than the smallest place anybody would make, and longer than a head sways', () => {
    assert.ok(STEP >= 0.25 && STEP <= 0.35);
});
