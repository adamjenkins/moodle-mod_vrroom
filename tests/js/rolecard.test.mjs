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
import {setTimeout as wait} from 'node:timers/promises';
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
        const attributes = {};
        const listeners = {};
        return {text, attributes, disabled: false,
            press: () => listeners.click && listeners.click({target: {closest: () => null}}),
            setAttribute: (name, value) => {
                attributes[name] = value;
            },
            removeAttribute: (name) => delete attributes[name],
            classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c),
            toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c)},
        querySelector: () => text, addEventListener: (type, fn) => {
            listeners[type] = fn;
        }, removeEventListener: () => undefined};
    };
    const badge = el(true);
    const card = el(true);
    const regions = {'vrroom-rolebadge': badge, 'vrroom-rolecard': card};
    return {badge, card, root: {querySelector: (sel) => regions[Object.keys(regions).find((name) => sel.includes(name))] || null}};
};

test('one badge: the role taken among the room\'s roles shows on the role-play badge, and goes when given up', async() => {
    const {createRolePlay} = await import('../../runtime/builtin/amd/src/rolecard.js');
    const {root, badge} = fakeRoot();
    const roleplay = createRolePlay(root);
    roleplay.setOwn('Fire-keeper');
    await wait(0);
    assert.equal(badge.classList.contains('d-none'), false, 'shown');
    roleplay.setOwn('');
    assert.equal(badge.classList.contains('d-none'), true, 'hidden again');
    roleplay.setOwn('Fire-keeper');
    roleplay.hide();
    await wait(0);
    assert.equal(badge.classList.contains('d-none'), true, 'hidden in a headset');
});

/**
 * The role card of a student standing at the passenger's place of the security line.
 *
 * @returns {Promise<Object>} {roleplay, badge, isOpen()}
 */
const atSecurity = async() => {
    const {createRolePlay} = await import('../../runtime/builtin/amd/src/rolecard.js');
    const THREE = await import('vrroomruntime_builtin/three-lazy');
    const {root, badge} = fakeRoot();
    const roleplay = createRolePlay(root);
    roleplay.setRoom(new THREE.Group(), {roleplay: [{name: 'security', a: {position: [3, 0, 4]}, b: {position: [2.4, 0, 2.6]},
        roles: [{name: 'Passenger', prompt: 'Put your things in a tray.'}, {name: 'Security officer', prompt: 'Tell them.'}]}]});
    roleplay.update([3, 0, 4]);
    await wait(0);
    return {roleplay, badge, isOpen: () => roleplay.isOpen()};
};

test('with no room for a speech bubble the card folds to its badge, and is back once the bubble closes', async() => {
    const {roleplay, badge, isOpen} = await atSecurity();
    assert.equal(isOpen(), true);
    assert.equal(badge.attributes['aria-expanded'], 'true');
    roleplay.setFolded(true);
    assert.equal(isOpen(), false);
    assert.equal(badge.classList.contains('d-none'), false, 'the badge stays');
    assert.equal(badge.attributes['aria-expanded'], 'false');
    roleplay.setFolded(false);
    assert.equal(isOpen(), true);
});

test('the badge opens a folded card again, and the bubble does not fold it a second time', async() => {
    const {roleplay, badge, isOpen} = await atSecurity();
    roleplay.setFolded(true);
    badge.press();
    assert.equal(isOpen(), true);
    // The bubble still covers it, and says so every frame.
    roleplay.setFolded(true);
    assert.equal(isOpen(), true);
    badge.press();
    assert.equal(isOpen(), false);
    roleplay.setFolded(false);
    assert.equal(isOpen(), true, 'only folded for the talk, not closed');
});

test('a card the student closed stays closed after a talk, until the badge is pressed', async() => {
    const {roleplay, badge, isOpen} = await atSecurity();
    badge.press();
    assert.equal(isOpen(), false);
    roleplay.setFolded(true);
    roleplay.setFolded(false);
    assert.equal(isOpen(), false);
    badge.press();
    assert.equal(isOpen(), true);
});

test('a badge with no prompt behind it (a role taken in the room) cannot be pressed', async() => {
    const {roleplay, badge} = await atSecurity();
    assert.equal(badge.disabled, false);
    roleplay.setOwn('Fire-keeper');
    roleplay.update([20, 0, 20]);
    assert.equal(badge.disabled, true);
    assert.equal('aria-expanded' in badge.attributes, false);
});

test('a card closed before a talk opens with one press during it, and stays when a warning takes the bubble\'s place', async() => {
    const {roleplay, badge, isOpen} = await atSecurity();
    badge.press();
    roleplay.setFolded(false, true);
    badge.press();
    assert.equal(isOpen(), true);
    // The bubble has no room beside it now.
    roleplay.setFolded(true);
    assert.equal(isOpen(), true, 'over the bubble');
    roleplay.setFolded(false);
    roleplay.setFolded(true);
    assert.equal(isOpen(), true, 'the warning\'s bubble');
    // The next talk folds it like any other.
    roleplay.setFolded(false, true);
    assert.equal(isOpen(), true);
    roleplay.setFolded(true);
    assert.equal(isOpen(), false);
});

test('at a lectern a prompt opened with the badge is there again after a talk', async() => {
    const {roleplay, badge, isOpen} = await atSecurity();
    roleplay.setCompact(true);
    assert.equal(isOpen(), false);
    badge.press();
    roleplay.setFolded(false, true);
    roleplay.setFolded(true);
    roleplay.setFolded(false);
    assert.equal(isOpen(), true);
});
