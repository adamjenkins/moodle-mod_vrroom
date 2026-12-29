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
 * How a thing is held that somebody carries (vrroomruntime_builtin/held): level, tilted, spilt, hasty, tipped, and a hand
 * beside it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/heldhands.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHaste, createLean, createLevel, createRush, createShield, createTips, heldBy, heldEvents, heldSpec, unended, WAYS}
    from '../../runtime/builtin/amd/src/held.js';

const DEG = Math.PI / 180;
const TRAY = {id: 'tray', kind: 'grabbable', name: 'The tray', physics: {mass: 1}, held: {level: [], fast: 0.9,
    names: {hasty: 'Hurry with the tray'}, tips: [{way: 'away', name: 'Nod'}], shield: {left: 'Hand to the left'}}};

/**
 * Do something for a while, twenty times a second.
 *
 * @param {number} seconds
 * @param {Function} step fn(dt, seconds gone)
 */
const during = (seconds, step) => {
    for (let i = 1; i <= Math.round(seconds * 20); i++) {
        step(0.05, i * 0.05);
    }
};
// A turn about an axis, as [x, y, z, w].
const turn = (axis, degrees) => [...axis.map((v) => v * Math.sin(degrees * DEG / 2)), Math.cos(degrees * DEG / 2)];

test('What is said of a thing is read, with the usual numbers, and only what can be carried is tilted', () => {
    const spec = heldSpec(TRAY);
    assert.deepEqual(spec.level, {tilted: 20, spilt: 40});
    assert.deepEqual(heldEvents(spec).map((event) => event.id), ['tray-tilted', 'tray-level', 'tray-spilt', 'tray-hasty',
        'tray-tipped-away', 'tray-shield-left', 'tray-shield-off']);
    assert.equal(heldBy([TRAY], 'tray-hasty').name, 'Hurry with the tray');
    assert.equal(heldBy([TRAY], 'tray-shield-right'), null);
    const still = heldSpec({...TRAY, physics: undefined});
    assert.deepEqual([still.level, still.fast, still.tips.length, still.shield.length], [null, null, 0, 1]);
    assert.equal(heldSpec({id: 'a', kind: 'model'}), null);
    assert.equal(heldSpec({...TRAY, kind: 'hotspot'}), null);
});

test('Tilted, spilt and level again, each once; a jerk is nothing, and neither is what was taken up crooked', () => {
    const said = [];
    const level = createLevel({tilted: 20, spilt: 40}, (what) => said.push(what));
    during(1, (dt) => level.step(60, dt));
    assert.deepEqual(said, [], 'it has not been level yet');
    during(0.2, (dt) => level.step(2, dt));
    during(0.2, (dt) => level.step(30, dt));
    during(0.2, (dt) => level.step(2, dt));
    assert.deepEqual(said, [], 'a jerk');
    during(1, (dt) => level.step(30, dt));
    assert.deepEqual(said, ['tilted']);
    during(1, (dt) => level.step(15, dt));
    assert.deepEqual(said, ['tilted'], 'not level yet');
    during(1, (dt) => level.step(50, dt));
    assert.deepEqual(said, ['tilted', 'spilt']);
    during(0.5, (dt) => level.step(5, dt));
    assert.deepEqual(said, ['tilted', 'spilt', 'level']);
    during(1, (dt) => level.step(30, dt));
    level.end();
    assert.deepEqual(said, ['tilted', 'spilt', 'level', 'tilted', 'level'], 'let go of, it is over');
    level.end();
    assert.equal(said.length, 5);
});

test('A hasty hand is told every two seconds at most; one that goes along with the body, trembles or jumps is none', () => {
    let said = 0;
    let ms = 0;
    const haste = createHaste(0.9, () => said++, () => ms);
    const move = (seconds, hand, head = () => [0, 1.6, 0]) => during(seconds, (dt, at) => {
        ms += dt * 1000;
        haste.step(hand(at), head(at), dt);
    });
    move(2, (at) => [at * 0.5, 1, 0]);
    assert.equal(said, 0, 'an arm that places a cup');
    haste.end();
    move(1, (at) => [at * 2, 1, 0], (at) => [at * 2, 1.6, 0]);
    assert.equal(said, 0, 'one walks through one\'s own room');
    haste.end();
    move(1, (at) => [Math.round(at * 20) % 2 * 0.1, 1, 0]);
    assert.equal(said, 0, 'a trembling hand gets nowhere');
    haste.end();
    move(0.5, (at) => [at > 0.2 ? 3 : 0, 1, 0]);
    assert.equal(said, 0, 'tracking lost and found');
    haste.end();
    move(1.5, (at) => [at * 1.2, 1, 0]);
    assert.equal(said, 1);
    move(2, (at) => [1.8 + at * 1.2, 1, 0]);
    assert.equal(said, 2);
});

test('On a screen, running makes a thing sway, then lean over, then spill; a moment of it does nothing', () => {
    const said = [];
    const rush = createRush();
    const lean = createLean({tilted: 20, spilt: 40});
    const level = createLevel({tilted: 20, spilt: 40}, (what) => said.push(what));
    const go = (seconds, running, turning = 0) => during(seconds, (dt) => level.step(lean.step(rush.step(running, turning, dt), dt),
        dt));
    go(1, false);
    go(0.3, true);
    assert.equal(lean.step(0, 0), 0);
    go(1, false);
    go(0.9, true);
    assert.ok(lean.step(0.5, 0) > 0, 'it is seen to sway');
    assert.deepEqual(said, []);
    go(1, true);
    assert.deepEqual(said, ['tilted']);
    go(2, true);
    assert.deepEqual(said, ['tilted', 'spilt']);
    go(1.5, false);
    assert.deepEqual(said, ['tilted', 'spilt', 'level']);
    go(1.8, false, 200);
    assert.equal(said.pop(), 'tilted', 'and spinning round');
});

test('Each way of tipping, by where one looks, and nothing until the hand is back', () => {
    const said = [];
    const tips = createTips(WAYS, (way) => said.push(way));
    const ahead = [0, -1];
    const hold = (q, height = -0.4, seconds = 0.6, look = ahead) => during(seconds, (dt) => tips.step({turn: q, height: height,
        ahead: look}, dt));
    const rest = turn([0, 1, 0], 0);
    hold(rest);
    [['away', turn([1, 0, 0], -35)], ['back', turn([1, 0, 0], 35)], ['right', turn([0, 0, 1], -35)], ['left', turn([0, 0, 1], 35)],
        ['turned', turn([0, 1, 0], 40)], ['turned', turn([0, 1, 0], -40)]].forEach(([way, q]) => {
        hold(q);
        assert.equal(said.pop(), way);
        assert.equal(said.length, 0, 'once');
        hold(rest);
    });
    hold(rest, -0.2);
    hold(rest);
    hold(rest, -0.6);
    hold(rest);
    assert.deepEqual(said.splice(0), ['raised', 'lowered']);
    hold(turn([1, 0, 0], -15));
    assert.deepEqual(said, [], 'not far enough');
    hold(rest);
    // Turned right round with what one holds: that is the body, not the hand.
    hold(turn([0, 1, 0], 90), -0.4, 0.6, [-1, 0]);
    assert.deepEqual(said, []);
});

test('Of the ways the author wants only, the clearest; and a hand that stays elsewhere is at rest there', () => {
    const said = [];
    const tips = createTips(['away', 'lowered'], (way) => said.push(way));
    const hold = (q, height, seconds) => during(seconds, (dt) => tips.step({turn: q, height: height, ahead: [0, -1]}, dt));
    hold(turn([1, 0, 0], 0), -0.4, 0.6);
    hold(turn([0, 0, 1], 40), -0.4, 0.6);
    assert.deepEqual(said, []);
    hold(turn([1, 0, 0], 0), -0.4, 0.6);
    hold(turn([1, 0, 0], -30), -0.65, 5);
    assert.deepEqual(said, ['lowered'], '25 cm are more than 30 degrees');
    hold(turn([1, 0, 0], -60), -0.65, 0.6);
    assert.deepEqual(said, ['lowered', 'away'], 'from where it had come to rest');
});

test('A hand beside a thing: left and right as seen from the head, off after a while, and one side at a time', () => {
    const said = [];
    const shield = createShield(['left', 'right'], (side) => said.push(side));
    const thing = {at: [0, 1.2, -0.5], half: 0.05};
    const hold = (hands, seconds = 0.5, head = [0, 1.6, 0]) => during(seconds, (dt) => shield.step(hands, thing, head, dt));
    hold([[-0.15, 1.2, -0.5]]);
    assert.deepEqual(said, ['left']);
    hold([], 0.3);
    hold([[-0.15, 1.2, -0.5]]);
    assert.deepEqual(said, ['left'], 'a moment away');
    hold([[0.15, 1.2, -0.5]]);
    assert.deepEqual(said, ['left', 'right']);
    hold([], 0.6);
    assert.deepEqual(said, ['left', 'right', 'off']);
    hold([[-0.15, 1.6, -0.5], [0.6, 1.2, -0.5], [0, 1.2, -0.5], [0.1, 1.2, 0]]);
    assert.equal(said.length, 3, 'too high, too far, in it, before it');
    // From behind it is the other side.
    hold([[-0.15, 1.2, -0.5]], 0.5, [0, 1.6, -1]);
    assert.equal(said.pop(), 'right');
});

test('A button keeps the hand there until it is pressed again', () => {
    const said = [];
    const shield = createShield(['left', 'right'], (side) => said.push(side));
    shield.choose('left');
    shield.step([], {at: [0, 1, -1], half: 0}, [0, 1.6, 0], 5);
    assert.equal(shield.side(), 'left');
    shield.choose('right');
    shield.choose('right');
    shield.choose('left');
    shield.end();
    shield.end();
    assert.deepEqual(said, ['left', 'right', 'off', 'left', 'off']);
});

test('What never ended as the page was left', () => {
    const spec = heldSpec(TRAY);
    const events = (...ids) => ids.map((id) => ({verb: 'interacted', id: id}));
    assert.deepEqual(unended(spec, events('tray-tilted', 'tray-spilt')), ['tray-level']);
    assert.deepEqual(unended(spec, events('tray-tilted', 'tray-level', 'tray-shield-left')), ['tray-shield-off']);
    assert.deepEqual(unended(spec, events('tray', 'tray-hasty')), []);
});
