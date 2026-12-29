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
 * What hands do (vrroomruntime_builtin/handmoves), told by bodymoves.js: every gesture along a computed path, and what hands do all
 * day, which must be no gesture.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/handmoves.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMoves, endsWith, moveEvents, movesOf} from '../../runtime/builtin/amd/src/bodymoves.js';

const GESTURES = [{id: 'up', is: 'arms-up', name: 'Raise both arms'}, {id: 'down', is: 'arms-down', name: 'Lower your arms'},
    {id: 'out', is: 'arms-out', name: 'Hold your arms out'}, {id: 'hello', is: 'wave', name: 'Wave'},
    {id: 'drums-in', is: 'toward', at: 'drums', name: 'Bring in the drums'},
    {id: 'flutes-in', is: 'toward', at: 'flutes', name: 'Bring in the flutes'}];
const STILL = {id: 'hush', is: 'still', name: 'Keep still'};
// Where the two are on the floor: 27 degrees to the right and to the left.
const PLACES = {drums: [1.5, -3], flutes: [-1.5, -3]};

/** Whoever it is: how high the eyes are, and which hands there are. */
const PEOPLE = {'standing, tall': [1.65], 'standing, small': [1.35], 'sitting': [1.15], 'one controller': [1.6, ['right']],
    'sitting, one controller': [1.15, ['right']]};

/**
 * Somebody in a headset. Hands are given as [to the right, up, forward] in metres from the eyes.
 *
 * @param {string} who One of PEOPLE.
 * @param {Object[]} [gestures] The room's.
 * @returns {Object}
 */
const person = (who, gestures = GESTURES) => {
    const [height, sides = ['left', 'right']] = PEOPLE[who];
    const rest = {left: [-0.2, -0.75, 0.05], right: [0.2, -0.75, 0.05]};
    const it = {said: [], ms: 0, eyes: [0, height, 0], ahead: [0, -1], hands: {}, places: {...PLACES}, now: {}, busy: [], lies: []};
    sides.forEach((side) => {
        it.hands[side] = rest[side];
    });
    it.moves = createMoves(movesOf({gestures: gestures}), {say: (event) => it.said.push(event), now: () => it.ms});
    const step = (sway) => {
        it.ms += 50;
        const t = it.ms / 1000;
        const hands = Object.entries(it.hands).map(([side, at]) => {
            // No hand is quite still; what lies on a table is.
            const [x, y, z] = at.map((v, axis) => v + (it.lies.includes(side) ? 0
                : 0.003 * Math.sin(18 * t + axis * 2 + side.length) + sway(t, side)[axis]));
            return {at: [it.eyes[0] + x, it.eyes[1] + y, it.eyes[2] - z], side: side, busy: it.busy.includes(side),
                joints: it.bare ? {} : null};
        });
        it.moves.step({eyes: it.eyes, ahead: it.ahead, hands: hands}, () => true, 0.05,
            {asks: false, walks: false, at: (id) => it.places[id] || null, ...it.now});
    };
    // Hands (those there are) to places in so many seconds, twenty times a second; the sway comes on top.
    it.go = (to, seconds, sway = () => [0, 0, 0]) => {
        const from = {...it.hands};
        const steps = Math.round(seconds * 20);
        for (let i = 1; i <= steps; i++) {
            Object.keys(it.hands).filter((side) => to[side]).forEach((side) => {
                it.hands[side] = from[side].map((v, axis) => v + (to[side][axis] - v) * i / steps);
            });
            step(sway);
        }
    };
    it.stay = (seconds, sway) => it.go({}, seconds, sway);
    it.rest = (seconds = 0.7) => it.go(rest, seconds);
    it.heard = () => it.said.splice(0);
    // One's hands are known, and that there is only one.
    it.stay(6);
    it.heard();
    return it;
};

/** Every gesture: how it is made, and what is said of it. */
const MADE = {
    'arms up, and down again': [(it) => {
        it.go({left: [-0.25, 0.15, 0.1], right: [0.25, 0.15, 0.1]}, 0.8);
        it.stay(1.5);
        it.rest();
    }, ['up', 'up-over', 'down']],
    'arms out': [(it) => {
        it.go({left: [-0.65, -0.25, 0.05], right: [0.65, -0.25, 0.05]}, 0.8);
        it.stay(3);
        it.rest();
    }, ['out', 'out-over']],
    'a hand held out to the drums': [(it) => {
        it.go({right: [0.27, -0.2, 0.54]}, 0.7);
        it.stay(2);
        it.rest();
    }, ['drums-in']],
    'the other hand, or the same one across, to the flutes': [(it) => {
        it.go(it.hands.left ? {left: [-0.27, -0.2, 0.54]} : {right: [-0.27, -0.2, 0.54]}, 0.7);
        it.stay(2);
        it.rest();
    }, ['flutes-in']],
    'a wave': [(it) => {
        it.go({right: [0.35, 0, 0.15]}, 0.6);
        const from = it.ms / 1000;
        it.stay(2.5, (t) => [0.12 * Math.sin(9.4 * (t - from)), 0, 0]);
        it.rest();
    }, ['hello']],
};

/** What hands do all day. */
const EVERYDAY = {
    'walking with swinging arms': (it) => it.stay(20, (t, side) => [0, 0.03 * Math.cos(12 * t),
        (side === 'left' ? 0.25 : -0.25) * Math.sin(6 * t)]),
    'reaching for something, and back': (it) => {
        it.go({right: [0.15, -0.35, 0.6]}, 0.5);
        it.stay(0.2);
        it.rest(0.5);
    },
    'taking something from a shelf': (it) => {
        it.go({right: [0.2, 0, 0.5]}, 0.6);
        it.stay(0.2);
        it.rest(0.6);
    },
    'carrying a box before the chest': (it) => {
        if (it.hands.left) {
            it.go({left: [-0.15, -0.4, 0.5], right: [0.15, -0.4, 0.5]}, 0.6);
            it.stay(3);
            it.rest();
        }
    },
    'scratching one\'s head': (it) => {
        it.go({right: [0.1, 0.05, 0]}, 0.6);
        it.stay(3, (t) => [0.03 * Math.sin(20 * t), 0.02 * Math.cos(20 * t), 0]);
        it.rest(0.6);
    },
    'pushing the headset straight': (it) => {
        it.go({left: [-0.12, 0, 0.05], right: [0.12, 0, 0.05]}, 0.6);
        it.stay(2);
        it.rest(0.6);
    },
    'five minutes of talking hands': (it) => {
        it.go({left: [-0.2, -0.4, 0.35], right: [0.2, -0.4, 0.35]}, 0.5);
        it.stay(300, (t, side) => {
            const at = t * 2 * Math.PI * (side === 'left' ? 1.1 : 1.3);
            return [0.03 * Math.sin(at * 0.9), 0.08 * Math.sin(at), 0.08 * Math.cos(at)];
        });
        it.rest(0.5);
    },
    'putting the controllers down on a table': (it) => {
        it.go({right: [0.2, -0.45, 0.5]}, 0.7);
        it.lies = ['right'];
        it.stay(3);
        it.go({left: [-0.05, -0.45, 0.5]}, 0.7);
        it.lies = ['left', 'right'];
        it.stay(10);
    },
    'pointing at a panel that is open': (it) => {
        it.now = {asks: true};
        it.go({right: [0.27, -0.2, 0.54]}, 0.6);
        it.stay(4);
        it.now = {};
        it.stay(0.5);
        it.rest();
    },
};

Object.keys(PEOPLE).forEach((who) => {
    test(`${who}: every gesture is told, and none for another`, () => {
        Object.entries(MADE).forEach(([what, [make, events]]) => {
            const it = person(who);
            make(it);
            it.stay(2);
            assert.deepEqual(it.heard(), events, what);
            make(it);
            it.stay(2);
            assert.deepEqual(it.heard(), events, `${what}, a second time`);
        });
    });

    test(`${who}: what hands do all day is no gesture`, () => {
        Object.entries(EVERYDAY).forEach(([what, make]) => {
            const it = person(who);
            make(it);
            it.stay(2);
            assert.deepEqual(it.heard(), [], what);
        });
    });
});

test('Arms that hang are out of the sight of a headset: gone on their way down, they are down', () => {
    const it = person('standing, tall');
    it.go({left: [-0.25, 0.15, 0.1], right: [0.25, 0.15, 0.1]}, 0.8);
    it.stay(1);
    it.go({left: [-0.22, -0.46, 0.1], right: [0.22, -0.46, 0.1]}, 0.5);
    it.hands = {};
    it.stay(2);
    assert.deepEqual(it.heard(), ['up', 'up-over', 'down']);
});

test('A hand that carries something does not count, and arms that were never up are not let down', () => {
    const it = person('standing, tall');
    it.busy = ['right'];
    it.go({left: [-0.25, 0.15, 0.1], right: [0.25, 0.15, 0.1]}, 0.8);
    it.stay(2);
    it.rest();
    it.stay(2);
    assert.deepEqual(it.heard(), []);
});

test('Easier when the author says so', () => {
    const half = (ease) => {
        const it = person('sitting', [{...GESTURES[0], ease: ease}]);
        it.go({left: [-0.25, -0.4, 0.2], right: [0.25, -0.4, 0.2]}, 0.8);
        it.stay(1);
        return it.heard();
    };
    assert.deepEqual([half(1), half(0.5)], [[], ['up']]);
});

test('Between two things that are close together the one that is looked at is meant; when that is no clearer, none', () => {
    const at = (degrees, far) => [Math.sin(degrees * Math.PI / 180) * far, -Math.cos(degrees * Math.PI / 180) * far];
    const heard = (looks) => {
        const it = person('standing, tall', GESTURES.slice(4));
        it.places = {drums: at(12, 10), flutes: at(0, 10)};
        it.ahead = at(looks, 1);
        it.go({right: [at(6, 0.6)[0], -0.2, -at(6, 0.6)[1]]}, 0.7);
        it.stay(2);
        return it.heard();
    };
    assert.deepEqual([heard(0), heard(6), heard(12)], [['flutes-in'], [], ['drums-in']]);
});

test('A hand is not held out to what is not there', () => {
    const it = person('standing, tall');
    it.places = {};
    MADE['a hand held out to the drums'][0](it);
    assert.deepEqual(it.heard(), []);
    assert.deepEqual(movesOf({gestures: [{id: 'x', is: 'toward', name: 'Point'}]}), [], 'one that names nothing is none');
});

test('A controller that is switched off leaves one hand, a bare hand out of sight does not', () => {
    const up = (bare) => {
        const it = person('standing, tall');
        it.bare = bare;
        delete it.hands.left;
        it.stay(4);
        it.go({right: [0.25, 0.15, 0.1]}, 0.5);
        it.rest(0.5);
        assert.deepEqual(it.heard(), [], 'too early to know');
        it.stay(2);
        it.go({right: [0.25, 0.15, 0.1]}, 0.8);
        it.stay(1.5);
        it.rest();
        it.stay(1);
        return it.heard();
    };
    assert.deepEqual(up(false), ['up', 'up-over', 'down']);
    assert.deepEqual(up(true), []);
});

test('Still: for two seconds, until one moves, and not while one goes', () => {
    const it = person('standing, tall', [STILL]);
    it.go({right: [0.3, -0.4, 0.3]}, 0.4);
    it.heard();
    it.stay(1.5);
    assert.deepEqual(it.heard(), []);
    it.stay(1.5);
    assert.deepEqual(it.heard(), ['hush']);
    it.stay(5, (t) => [0.02 * Math.sin(3 * t), 0, 0]);
    assert.deepEqual(it.heard(), [], 'a hand that sways is still');
    it.rest(0.5);
    assert.deepEqual(it.heard(), ['hush-over']);
    it.stay(3);
    assert.deepEqual(it.heard(), ['hush']);
    it.now = {walks: true};
    it.stay(3);
    assert.deepEqual(it.heard(), ['hush-over']);
});

test('What is done in a moment has no end, and buttons of one kind end each other', () => {
    const moves = movesOf({gestures: GESTURES.concat([STILL, {id: 'duck', is: 'ducked', name: 'Get down'}])});
    assert.deepEqual(moves.flatMap(moveEvents), ['up', 'up-over', 'down', 'out', 'out-over', 'hello', 'drums-in', 'flutes-in',
        'hush', 'hush-over', 'duck', 'duck-over']);
    const of = (id) => moves.find((move) => move.id === id);
    assert.deepEqual([endsWith(of('up'), of('down')), endsWith(of('up'), of('duck')), endsWith(of('hush'), of('hello')),
        endsWith(of('up'), of('hello'))], [true, false, true, false]);
    const said = [];
    const buttons = createMoves(moves, {say: (event) => said.push(event), now: () => 0});
    ['up', 'duck', 'down', 'hush', 'hello', 'hello'].forEach((id) => buttons.choose(id));
    assert.deepEqual(said, ['up', 'duck', 'up-over', 'down', 'hush', 'hush-over', 'hello', 'hello']);
    assert.deepEqual(buttons.shown(() => true).filter(({on}) => on).map(({move}) => move.id), ['duck']);
});
