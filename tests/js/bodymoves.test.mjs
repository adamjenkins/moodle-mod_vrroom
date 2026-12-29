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
 * What the body does (vrroomruntime_builtin/bodymoves) and the gestures of a room (vrroomruntime_builtin/gestures).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/bodymoves.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMoves, doneBy, moveEvents, movesOf} from '../../runtime/builtin/amd/src/bodymoves.js';
import {createGestures} from '../../runtime/builtin/amd/src/gestures.js';

const DUCK = {id: 'duck', is: 'ducked', name: 'Get down', after: 'Stand up', zone: 'mirror'};
const LEFT = {id: 'left', is: 'leaned-left', name: 'Lean to the left'};
const RIGHT = {id: 'right', is: 'leaned-right', name: 'Lean to the right'};

/**
 * Somebody in a headset.
 *
 * @param {Object[]} gestures The room's.
 * @returns {Object}
 */
const body = (gestures) => {
    const it = {said: [], ms: 0, eyes: [0, 1.6, 0], ahead: [0, -1], here: true};
    it.moves = createMoves(movesOf({gestures: gestures}), {say: (event) => it.said.push(event), now: () => it.ms});
    // To a place in so many seconds, twenty times a second.
    it.go = (to, seconds) => {
        const from = it.eyes;
        const steps = Math.round(seconds * 20);
        for (let i = 1; i <= steps; i++) {
            it.ms += 50;
            it.eyes = from.map((v, axis) => v + (to[axis] - v) * i / steps);
            it.moves.step({eyes: it.eyes, ahead: it.ahead}, () => it.here, 0.05);
        }
    };
    it.stay = (seconds) => it.go(it.eyes, seconds);
    it.heard = () => it.said.splice(0);
    return it;
};

test('A room\'s gestures are read, with their events', () => {
    const [duck] = movesOf({gestures: [DUCK, {id: 'x', is: 'flies', name: 'Fly'}]});
    assert.deepEqual([duck.lasts, duck.ease], [0.25, 1]);
    assert.deepEqual(moveEvents(duck), ['duck', 'duck-over']);
    assert.equal(doneBy({gestures: [DUCK]}, 'duck-over').name, 'Stand up');
    assert.equal(doneBy({gestures: [DUCK]}, 'duck-off'), null);
    assert.deepEqual(movesOf({}), []);
});

test('Getting down, standing or sitting, whoever it is, and up again', () => {
    [1.6, 1.15, 0.95].forEach((height) => {
        const it = body([DUCK]);
        it.eyes = [0, height, 0];
        it.stay(2);
        it.go([0, height * 0.92, 0], 0.5);
        it.stay(1);
        assert.deepEqual(it.heard(), [], 'nodding');
        it.go([0, height * 0.8, 0], 0.5);
        it.stay(1);
        assert.deepEqual(it.heard(), ['duck']);
        it.go([0, height * 0.88, 0], 0.5);
        assert.deepEqual(it.heard(), [], 'still down');
        it.go([0, height, 0], 0.5);
        assert.deepEqual(it.heard(), ['duck-over']);
    });
});

test('Somebody who has sat down is not down for ever', () => {
    const it = body([DUCK]);
    it.stay(2);
    it.go([0, 1.2, 0], 1);
    assert.deepEqual(it.heard(), ['duck']);
    it.stay(32);
    assert.deepEqual(it.heard(), ['duck-over']);
    it.go([0, 0.95, 0], 0.5);
    it.stay(0.5);
    assert.deepEqual(it.heard(), ['duck']);
});

test('Whoever sits is not down because the first pictures had the eyes of the screen', () => {
    const it = body([DUCK]);
    it.stay(0.1);
    it.eyes = [0, 1.2, 0];
    it.stay(3);
    assert.deepEqual(it.heard(), []);
    it.go([0, 0.94, 0], 0.5);
    it.stay(0.5);
    assert.deepEqual(it.heard(), ['duck']);
});

test('Nothing in the first second, after lost tracking, or elsewhere; easier when the author says so', () => {
    const it = body([DUCK]);
    it.stay(0.5);
    it.go([0, 1.2, 0], 0.2);
    assert.deepEqual(it.heard(), []);
    const other = body([DUCK]);
    other.here = false;
    other.stay(2);
    other.go([0, 1.2, 0], 0.5);
    other.stay(1);
    assert.deepEqual(other.heard(), []);
    other.here = true;
    other.stay(0.5);
    assert.deepEqual(other.heard(), ['duck']);
    other.here = false;
    other.stay(0.1);
    assert.deepEqual(other.heard(), ['duck-over'], 'one has left the place');
    const easy = body([{...DUCK, ease: 0.5}]);
    easy.stay(2);
    easy.go([0, 1.45, 0], 0.5);
    easy.stay(0.5);
    assert.deepEqual(easy.heard(), ['duck']);
});

test('Leaning to one side and back is one lean, and no lean to the other', () => {
    const it = body([LEFT, RIGHT]);
    it.stay(2);
    it.go([-0.25, 1.55, 0], 0.6);
    it.stay(1);
    assert.deepEqual(it.heard(), ['left']);
    it.go([0, 1.6, 0], 0.6);
    it.stay(2);
    assert.deepEqual(it.heard(), ['left-over']);
    it.go([0.25, 1.55, 0], 0.6);
    it.stay(0.5);
    assert.deepEqual(it.heard(), ['right']);
});

test('To the side is as one looks; forward, slowly and a turn of the head are no lean', () => {
    const it = body([LEFT, RIGHT]);
    it.stay(2);
    it.go([0, 1.5, -0.5], 1);
    it.stay(2);
    it.go([0.4, 1.6, -0.5], 6);
    it.stay(2);
    assert.deepEqual(it.heard(), []);
    // The eyes go round the neck.
    it.ahead = [1, 0];
    it.go([it.eyes[0] + 0.1, 1.6, it.eyes[2] + 0.1], 0.3);
    it.stay(2);
    assert.deepEqual(it.heard(), []);
    // Looking along x, the right hand is at +z.
    it.go([it.eyes[0], 1.6, it.eyes[2] + 0.25], 0.5);
    it.stay(0.5);
    assert.deepEqual(it.heard(), ['right']);
});

test('A lean that lasts is over after eight seconds, and standing up straight then is none', () => {
    const it = body([LEFT, RIGHT]);
    it.stay(2);
    it.go([-0.25, 1.6, 0], 0.5);
    it.stay(9);
    assert.deepEqual(it.heard(), ['left', 'left-over']);
    it.go([0, 1.6, 0], 0.5);
    it.stay(2);
    assert.deepEqual(it.heard(), []);
});

test('A button does it until it is pressed again, whatever the body does, and one at a time', () => {
    const it = body([DUCK, LEFT, RIGHT]);
    assert.equal(it.moves.choose('duck'), 'duck');
    assert.deepEqual(it.moves.stance(), {low: true, aside: 0});
    it.moves.step(null, () => true, 0.05);
    it.stay(2);
    assert.deepEqual(it.heard(), ['duck']);
    it.moves.choose('left');
    assert.deepEqual(it.heard(), ['duck-over', 'left']);
    assert.deepEqual(it.moves.stance(), {low: false, aside: -1});
    assert.equal(it.moves.choose('left'), 'left-over');
    assert.equal(it.moves.choose('nothing'), '');
    it.moves.choose('right');
    it.heard();
    it.moves.stop();
    assert.deepEqual(it.heard(), ['right-over']);
});

/**
 * A room on a screen.
 *
 * @param {Object[]} gestures The room's.
 * @param {string[]} waits What its rules wait for.
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const room = (gestures, waits, events = []) => {
    const it = {sent: [], stance: [], locked: [], shown: [], feet: [0, 0, 0], zones: new Set(), paused: false,
        gone: [], resets: 0, ms: 0};
    const scene = {id: 'hall', gestures: gestures};
    it.gestures = createGestures({graph: {rules: waits.map((id) => ({on: {id: id}}))}, scenes: [scene], events: () => events,
        record: (event) => {
            it.sent.push(event);
            return 'recorded';
        }, locked: (id) => it.locked.includes(id), showLocked: (id) => it.shown.push(id), said: () => undefined,
        words: {stop: 'Stop'}, pose: () => null, paused: () => it.paused, inZone: (id) => it.zones.has(id), feet: () => it.feet,
        there: (id) => !it.gone.includes(id), at: () => null, asks: () => false, yaw: () => 0, carried: () => false,
        seated: () => false, setStance: (low, aside) => it.stance.push([low, aside]), screen: () => true,
        resets: () => it.resets, now: () => it.ms});
    it.gestures.enter(scene);
    it.names = () => it.gestures.shown().map((one) => one.name);
    return it;
};

test('There are buttons where it counts and for what the story waits for; they bend the view and say how it ends', () => {
    const it = room([DUCK, LEFT, RIGHT], ['duck', 'right-over']);
    assert.deepEqual(it.names(), ['Lean to the right']);
    it.zones.add('mirror');
    assert.deepEqual(it.names(), ['Get down', 'Lean to the right']);
    it.gestures.choose('duck');
    assert.deepEqual(it.names(), ['Stand up', 'Lean to the right']);
    it.gestures.choose('right');
    assert.deepEqual(it.names(), ['Get down', 'Stop']);
    assert.deepEqual(it.stance, [[0.5, 0], [0, 0.35]]);
    assert.deepEqual(it.sent, ['duck'], 'what nobody waits for is not recorded');
    it.feet = [1, 0, 0];
    it.gestures.update(0.05);
    assert.deepEqual(it.sent, ['duck', 'right-over'], 'one has walked away');
    assert.deepEqual(it.stance.pop(), [0, 0]);
    it.gestures.choose('duck');
    it.zones.clear();
    it.gestures.update(0.05);
    assert.deepEqual(it.stance.pop(), [0, 0], 'out of its place one stands upright');
});

test('What is done in a moment is a button that does it again; to what is hidden no hand is held out', () => {
    const it = room([{id: 'flutes-in', is: 'toward', at: 'flutes', name: 'Bring in the flutes'},
        {id: 'up', is: 'arms-up', name: 'Raise both arms'}], ['flutes-in', 'up'],
    [{verb: 'interacted', id: 'flutes-in', scene: 'hall'}]);
    assert.deepEqual(it.sent, [], 'nothing of it goes on after the page was left');
    it.gestures.choose('flutes-in');
    it.gestures.choose('flutes-in');
    assert.deepEqual([it.sent, it.names()], [['flutes-in', 'flutes-in'], ['Bring in the flutes', 'Raise both arms']]);
    assert.deepEqual(it.stance, [], 'the view stays as it is');
    it.gone = ['flutes'];
    assert.deepEqual(it.names(), ['Raise both arms']);
});

test('When the room starts again one stands upright, and nothing ends in the new round', () => {
    const it = room([LEFT], ['left', 'left-over']);
    const begin = () => {
        it.gestures.choose('left');
        assert.deepEqual([it.sent.splice(0), it.stance.pop()], [['left'], [0, -0.35]]);
    };
    begin();
    it.gestures.forget();
    assert.deepEqual([it.sent, it.stance.pop()], [[], [0, 0]], 'the viewer says so');
    begin();
    it.resets = 1;
    it.ms = 1000;
    it.gestures.update(0.05);
    assert.deepEqual([it.sent, it.stance.pop()], [[], [0, 0]], 'a rule did it');
    begin();
    it.resets = 2;
    it.gestures.enter({id: 'hall', gestures: [LEFT]});
    assert.deepEqual([it.sent, it.stance.pop()], [[], [0, 0]], 'and the first room is shown again at once');
    begin();
    it.gestures.stop();
    assert.deepEqual(it.sent, ['left-over'], 'a headset put on is no new round');
});

test('Locked it says so; in a cut scene there is none; what the page was left with is over', () => {
    const it = room([LEFT], ['left', 'left-over'], [{verb: 'interacted', id: 'left', scene: 'hall'}]);
    assert.deepEqual(it.sent, ['left-over']);
    it.locked = ['left', 'left-over'];
    it.gestures.choose('left');
    assert.deepEqual(it.shown, ['left']);
    it.locked = [];
    it.paused = true;
    assert.deepEqual(it.names(), []);
    it.gestures.choose('left');
    assert.equal(it.sent.length, 1);
});
