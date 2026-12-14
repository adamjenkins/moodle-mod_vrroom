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
 * The role-play card (rolecard.js): which role a student standing somewhere is offered.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spotsOf, nearestRole, takenSpots} from '../../runtime/builtin/amd/src/rolecard.js';

// The airport's security pair: the passenger (a) at the trays, the officer (b) at the arch.
const spots = spotsOf([{name: 'security', a: {position: [3, 0, 4]}, b: {position: [2.4, 0, 2.6]},
    roles: [{name: 'Passenger', prompt: 'Put your things in a tray.'}, {name: 'Security officer', prompt: 'Tell them.'}]}]);

test('a student at a role-play spot is offered its role', () => {
    const near = nearestRole(spots, 2.5, 0, 2.8, []);
    assert.equal(near && near.role.name, 'Security officer');
});

test('a spot a room character stands on is not offered: the character plays that role', () => {
    // The security officer character stands at roleplay:security:b; the student walks up to talk to them.
    assert.equal(nearestRole(spots, 2.5, 0, 2.8, ['roleplay:security:b']), null);
    // The other side of the pair is still offered.
    const passenger = nearestRole(spots, 3, 0, 4.1, ['roleplay:security:b']);
    assert.equal(passenger && passenger.role.name, 'Passenger');
});

test('a character placed by position on a spot takes it too (the showcase airport places its officers so)', () => {
    const taken = takenSpots(spots, [], [[2.45, 0, 2.6]]);
    assert.deepEqual(taken, ['roleplay:security:b']);
    assert.equal(nearestRole(spots, 2.5, 0, 2.8, taken), null);
    // Someone standing beside a spot, not on it, does not take it.
    assert.deepEqual(takenSpots(spots, [], [[1.6, 0, 3.6]]), []);
});

/**
 * A stand-in for the viewer root: the badge and card regions, each a class list and a text child.
 *
 * @returns {Object} {root, badge, text}
 */
const fakeRoot = () => {
    const el = (hidden) => {
        const classes = new Set(hidden ? ['d-none'] : []);
        const text = {textContent: ''};
        return {text, classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c),
            toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c)},
        querySelector: () => text, addEventListener: () => undefined, removeEventListener: () => undefined};
    };
    const badge = el(true);
    const card = el(true);
    return {badge, root: {querySelector: (sel) => (sel.includes('rolebadge') ? badge : sel.includes('rolecard') ? card : null)}};
};

test('one badge: the role taken among the room\'s roles shows on the role-play badge, and goes when given up', async() => {
    const {createRolePlay} = await import('../../runtime/builtin/amd/src/rolecard.js');
    const {root, badge} = fakeRoot();
    const roleplay = createRolePlay(root);
    roleplay.setOwn('Fire-keeper');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(badge.classList.contains('d-none'), false, 'shown');
    roleplay.setOwn('');
    assert.equal(badge.classList.contains('d-none'), true, 'hidden again');
    roleplay.setOwn('Fire-keeper');
    roleplay.hide();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(badge.classList.contains('d-none'), true, 'hidden in a headset');
});
