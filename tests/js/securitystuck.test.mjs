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
 * Stuck at the security lane (the owner, 2026-12-14: "I can't go in and I can't leave to check in"). Not checked in, the
 * student walks from the check-in hall into the lane: the officer's warning must step them back to where they stood
 * (houserules.js), and the warning must leave the keyboard with the room (characters.js), so they can walk away.
 *
 * Before: the hall is the no-return rule's zone, so the place "last stood outside every rule's zone" was never set while
 * in it (that rule is not in force before security), and nobody was stepped back; and the warning's bubble took the
 * keyboard focus (its close button), so the arrow keys no longer walked.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
let focused = null;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
const element = (tag = 'div') => {
    const el = {tag: tag, className: '', classList: {add: noop, remove: noop, toggle: noop, contains: () => false},
        setAttribute: noop, append: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, style: {},
        dataset: {}, querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, textContent: '',
        contains: () => false, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800,
            bottom: 600})};
    el.focus = () => {
        focused = el;
    };
    return el;
};
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {rulesOf, createHouseRules, stepBack, STEP_MARGIN} = await import('../../runtime/builtin/amd/src/houserules.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');

// The airport's rules and zones as cm 1146 has them (VRSHOW, 2026-12-14).
const SCENE = {houserules: [
    {id: 'hr-security', name: 'Go through security properly', zone: 'airside', until: [{ending: 'c-officer-Through'}],
        strikes: 3, warnings: ['Stop! You can\'t go through there.', 'Last warning.']},
    {id: 'hr-checkin-first', name: 'Check in before security', zone: 'security_lane',
        until: [{ending: 'c-agent-Checked_in'}], strikes: 3,
        warnings: ['Have you checked in? Please go to the check-in desk first.', 'Last warning.']},
    {id: 'hr-no-return', name: 'No going back out after security', zone: 'landside', from: [{rule: 'hr-security'}],
        until: [], strikes: 3, warnings: ['Once you\'ve been through security, you can\'t go back out.', 'Again...']},
]};
const ZONES = {
    airside: {id: 'airside', center: [0, 2, -3.9], size: [30, 4.4, 12.2]},
    // eslint-disable-next-line camelcase
    security_lane: {id: 'security_lane', center: [3.75, 1.15, 4.85], size: [1.7, 2.7, 1.1]},
    landside: {id: 'landside', center: [0, 1.15, 11.25], size: [30, 2.7, 13.9]},
};
const inside = (zone, p) => [0, 1, 2].every((k) => Math.abs(p[k] - zone.center[k]) <= zone.size[k] / 2);

test('not checked in, walking from the hall into the lane: the warning steps the student back into the hall', () => {
    const events = [];
    const backs = [];
    let feet = [3.75, 0, 8.5];
    let clock = 0;
    const rules = createHouseRules({
        rules: () => rulesOf(SCENE),
        events: () => events,
        completed: () => new Set(),
        zone: (id) => ZONES[id] || null,
        inside: inside,
        feet: () => feet,
        record: (verb, ruleid) => events.push({verb: verb, type: 'rule', id: ruleid}),
        placeOf: () => [2.6, 0, 4.7],
        warn: noop,
        back: (place) => backs.push(place.position),
        reset: noop,
        now: () => {
            clock += 1000;
            return clock;
        },
        busy: () => false,
        facts: () => ({}),
    });
    // Walking up to the lane through the hall, a frame at a time.
    for (const z of [10, 9, 8.5, 7, 6]) {
        feet = [3.75, 0, z];
        rules.update();
    }
    assert.equal(rules.inForce('hr-no-return'), false);
    feet = [3.75, 0, 5.25];
    rules.update();
    assert.equal(rules.entered('security_lane'), true);
    assert.deepEqual(backs, [[3.75, 0, 6]], 'stepped back to the last place in the hall');
    // And back in the hall the way to check-in is open: walking about there is no strike.
    feet = [3.75, 0, 6];
    rules.update();
    assert.equal(rules.entered('landside'), false);
    assert.deepEqual(events.map((e) => e.id + ':' + e.verb), ['hr-checkin-first:entered']);
});

test('a warning, or any line nobody asked for, leaves the keyboard with the room; a talk the student opened takes it', () => {
    const canvas = element('canvas');
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: canvas, stage: element(),
        position: () => [0, 0, 0], announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => new Promise(noop), findPath: () => null, drives: () => true, publish: noop, people: () => []});
    canvas.focus();
    c.say('Security officer', 'Have you checked in? Please go to the check-in desk first.', [2.6, 0, 4.7]);
    assert.equal(focused, canvas, 'the arrow keys still walk');
    c.hush();
    assert.equal(focused, canvas);
});

test('stepped back from the very edge of the lane, the student lands clearly outside it, so the next step in is a strike', () => {
    // The last frame outside was on the lane's line (z 5.4, its edge): stepped back there, a step in did not count as
    // walking in again, and the student walked into the lane with no warning (the re-walk, 2026-12-14).
    const lane = ZONES.security_lane;
    const back = stepBack(lane, [3.75, 0, 5.4]);
    assert.ok(back.position[2] >= 5.4 + STEP_MARGIN - 1e-9, `z ${back.position[2]}`);
    assert.equal(inside(lane, back.position), false);
    assert.deepEqual([back.position[0], back.position[1]], [3.75, 0]);
    // From well outside, where they stood.
    assert.deepEqual(stepBack(lane, [3.75, 0, 7]).position, [3.75, 0, 7]);
    // Beside the lane (x), out the side they came from.
    const side = stepBack(lane, [4.65, 0, 4.9]);
    assert.ok(side.position[0] >= 4.6 + STEP_MARGIN - 1e-9);
    assert.equal(side.position[2], 4.9);
});
