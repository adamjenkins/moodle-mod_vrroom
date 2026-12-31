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
 * The guided tour's ways, its pace and its beginning on arrival (vrroomruntime_builtin/tour, tourgreet, tourride, tourwalk), in
 * the same room as tour.test.mjs.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourways.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {page} from './support/page.mjs';
import {
    THREE, LINES, talkTo, createStand, runningPace, WALK, newGait, stepGait, footStep, walkLean, startsTour, tourOf, GUIDE, room, away
} from './support/tourroom.mjs';

// Two languages: the first reply starts one way, the second the other.
const TWO = {
    hello: {text: 'English or Japanese?', replies: [{text: 'English', next: 's1'}, {text: 'Japanese', next: 'j1'},
        {text: 'Not now', end: 'Later'}]},
    j1: {text: 'Hotel (ja).', gesture: 'point', point: 'hotel', replies: [{text: 'Next (ja)', next: 'j2'}]},
    j2: {text: 'Kitchen (ja).', gesture: 'point', point: 'kitchen', replies: [{text: 'Thanks (ja)', end: 'Tour_done'}]},
};
const WAYS = [{stops: GUIDE.tour.stops}, {stops: [{line: 'j1'}, {line: 'j2'}]}];
const holding = (controls, recorded) => {
    const stand = createStand(controls, (x, y, z) => new THREE.Vector3(x, y, z));
    return {recorded: (id) => recorded.includes(id), hold: (on) => stand.hold(on)};
};

test('A tour with two ways: the reply chosen starts its own, with its own stops, to its end', async() => {
    const data = {...GUIDE, dialogue: {start: 'hello', lines: {...LINES, ...TWO}}, tour: {along: 'taken', ways: WAYS}};
    assert.deepEqual([tourOf(data).stops.length, tourOf(data, 1).stops.length, tourOf(data, 2)], [4, 2, null]);
    assert.deepEqual(['s1', 'j1', 'j2'].map((to) => startsTour(data, to, 'hello')), [true, true, false]);
    assert.equal(startsTour(data, 'j1', 's2'), false, 'from the other way');
    const r = await room({lines: TWO, ways: WAYS});
    r.c.activate();
    r.choose('Japanese');
    assert.equal(r.bar().of, 2);
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say'));
    assert.equal(r.tour().line, 'j1');
    assert.ok(r.run(900, () => !r.tour()));
    assert.deepEqual(r.recorded.filter((id) => id !== 'anna'), ['anna-Tour_done']);
});

test('A guide who runs is much sooner there, slower on the stairs, and the visitor is never far behind nor jerked', async() => {
    const r = await room({how: {pace: 'run'}});
    r.start();
    let most = 0;
    let climbing = 0;
    let gap = 0;
    let seen = 0;
    let going = 0;
    let me = r.controls.getPosition();
    let her = r.guide().at;
    assert.ok(r.run(900, () => {
        const [now, at] = [r.controls.getPosition(), r.guide().at];
        const speed = Math.hypot(at[0] - her[0], at[2] - her[2]) * 30;
        most = Math.max(most, speed);
        if (Math.abs(at[1] - her[1]) * 30 > 0.8) {
            climbing = Math.max(climbing, speed);
        }
        assert.ok(away(now, me) * 30 < 6.5, 'the ride: ' + away(now, me) * 30);
        gap = Math.max(gap, away(now, at));
        if ((r.tour() || {}).step === 'go') {
            const want = Math.atan2(now[0] - at[0], now[2] - at[2]) * 180 / Math.PI;
            const aside = Math.abs(((want - r.controls.getYaw() + 540) % 360 + 360) % 360 - 180);
            going++;
            seen += aside < 45 ? 1 : 0;
        }
        [me, her] = [now, at];
        if ((r.tour() || {}).line === 's2' && r.tour().step === 'say' && r.labels().includes('A suitcase.')) {
            r.choose('A suitcase.');
        }
        return (r.tour() || {}).step === 'say' && r.tour().line === 's4';
    }));
    assert.ok(most > 2.4 && most < 3.7, 'she runs: ' + most);
    assert.ok(climbing < 2.4, 'on the stairs: ' + climbing);
    assert.ok(going / 30 < 22, 'on the way for 32 s at a walk: ' + going / 30);
    assert.ok(gap < 6, 'behind her: ' + gap);
    assert.ok(seen / going > 0.6, 'in the view: ' + seen / going);
    assert.equal(runningPace([0, 0, 0], [[20, 0, 0]]), WALK.run);
    assert.ok(runningPace([0, 0, 0], [[0.5, 0, 0]]) < 2, 'the last steps');
    assert.equal(runningPace([0, 0, 0], [[4, 2, 0], [20, 2, 0]]), WALK.stairs);
});

test('One who runs steps longer, lifts the feet higher and leans further; nobody else does', () => {
    const at = (runs, speed) => {
        const gait = Object.assign(newGait(), {runs: runs});
        let lift = 0;
        for (let i = 0; i < 180; i++) {
            stepGait(gait, [0, 1.6, -speed * i / 60], 0, i * 1000 / 60);
            lift = i > 90 ? Math.max(lift, footStep(gait, 0).lift) : 0;
        }
        return {step: gait.step, lift: lift, lean: walkLean(gait), run: gait.run};
    };
    const [walks, runs, slow] = [at(false, 3.2), at(true, 3.2), at(true, 1.2)];
    assert.deepEqual([walks.run, runs.run, slow.run], [0, 1, 0]);
    assert.ok(runs.step > walks.step && runs.lift > walks.lift * 1.8 && runs.lean > walks.lean * 1.3);
    assert.deepEqual(slow, at(false, 1.2));
});

test('It begins by itself: the question stays until it is answered, and the visitor stands but looks round', async() => {
    const r = await room({lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}, greet: holding});
    const from = r.controls.getPosition();
    r.run(1);
    assert.deepEqual(r.labels(), ['English', 'Japanese', 'Not now'], 'nobody clicked');
    assert.equal(r.c.tour.asks(), true);
    r.key('KeyW');
    r.run(1);
    r.key('KeyW', false);
    assert.ok(away(from, r.controls.getPosition()) < 0.01, 'no step');
    assert.equal(r.c.tour.stepOff(), false, 'nor Home');
    const yaw = r.controls.getYaw();
    r.key('ArrowLeft');
    r.run(0.5);
    r.key('ArrowLeft', false);
    assert.notEqual(r.controls.getYaw(), yaw, 'looking round');
    const {close} = page.bubble();
    assert.equal(close.classList.contains('d-none'), true, 'no cross');
    close.click();
    r.run(0.2);
    assert.equal(r.labels().length, 3, 'the cross does not close it');
    r.controls.teleport([-6.4, 0, 2.7], 90);
    r.run(0.2);
    assert.equal(r.controls.isMounted(), true, 'moved by the room, held again');
    r.choose('Japanese');
    assert.equal(r.c.tour.asks(), false);
    assert.equal(r.bar().aboard, true, 'the ride has the visitor now');
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say'));
    assert.equal(close.classList.contains('d-none'), false, 'and the cross is back');
    assert.ok(r.run(900, () => !r.tour()));
    r.run(5);
    assert.equal(r.controls.isMounted(), false);
    assert.equal(r.c.tour.asks(), false, 'once');
});

test('An answer without a tour lets the visitor go; a finished tour, or a closed attempt, asks nobody', async() => {
    const how = {lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}};
    const r = await room({...how, greet: holding});
    r.run(1);
    r.choose('Not now');
    r.run(1);
    assert.deepEqual([r.c.tour.asks(), r.controls.isMounted()], [false, false]);
    for (const more of [{recorded: (id) => id === 'anna-Tour_done'}, {closed: () => true}]) {
        const quiet = await room({...how, greet: (...env) => ({...holding(...env), ...more})});
        quiet.run(2);
        assert.deepEqual([quiet.c.tour.asks(), quiet.controls.isMounted(), quiet.c.isTalking()], [false, false, false]);
    }
});

test('Where no tour can run (a headset) the question is asked all the same, and any answer lets the visitor go', async() => {
    const r = await room({lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}, may: () => false,
        greet: (...env) => ({...holding(...env), may: () => true})});
    r.run(1);
    assert.equal(r.c.tour.asks(), true);
    assert.equal(r.c.speaking().unasked, true, 'its panel comes into the view, wherever the guide stands');
    r.choose('Japanese');
    assert.equal(r.tour(), null);
    r.run(0.2);
    assert.deepEqual([r.c.tour.asks(), r.controls.isMounted(), r.labels()[0]], [false, false, 'Next (ja)']);
});

test('A tour one may leave only opens the talk, once: it can be closed, and nobody is held', async() => {
    const r = await room({how: {begins: 'arrival'}, greet: holding});
    r.run(1);
    assert.deepEqual([r.c.isTalking(), r.c.tour.asks(), r.controls.isMounted()], [true, false, false]);
    page.bubble().close.click();
    r.run(2);
    assert.equal(r.c.isTalking(), false);
});

// After the tour the guide is asked for the way: the post office is on the same floor, the kitchen down the stairs.
const ASKED = {hello: {text: 'Welcome!', replies: [...LINES.hello.replies, {text: 'The post office?', next: 'post'},
    {text: 'The kitchen?', next: 'kitchen'}]},
post: {text: 'This way.', gesture: 'point', point: 'post', lead: true, replies: []},
kitchen: {text: 'This way.', gesture: 'point', point: 'kitchen', lead: true, replies: []}};
const HOME = [-9.2, 0, 2.7];
const SPOT = {id: 'spot', center: [-5, 1, 3], size: [1, 2, 1]};

/**
 * The tour to its end.
 *
 * @param {Object} how The tour's keys.
 * @returns {Promise<Object>} the room, with atend (where the guide said the last line)
 */
const toured = async(how) => {
    const r = await room({how: how, guide: {leads: true}, scene: {zones: [SPOT]}, lines: ASKED, along: 'stay', stops: [{line: 's3'}, {line: 's4'}]});
    // The first reply that leads to a stop.
    r.c.tour.begin({...GUIDE, id: 'anna'}, 's3');
    assert.ok(r.run(900, () => {
        r.atend = r.guide().at.slice();
        if ((r.tour() || {}).step === 'say' && r.tour().line === 's4' && r.labels().includes('Thank you')) {
            r.choose('Thank you');
        }
        return r.recorded.includes('anna-Tour_done');
    }));
    r.run(0.1);
    return r;
};

/**
 * Ask the guide for a place and go along, or stay behind.
 *
 * @param {Object} r
 * @param {string} question
 * @param {boolean} comes
 */
const askFor = (r, question, comes) => {
    talkTo(r, 'anna');
    r.choose(question);
    r.run(90, () => {
        const at = r.guide().at;
        if (comes && away(r.controls.getPosition(), at) > 2) {
            r.controls.teleport([at[0] + 0.9, at[1], at[2]], 0);
        }
        return false;
    }, 10);
};

test('A guide who stays after the tour is where it ended, turned to the visitor, to be talked to at once', async() => {
    const r = await toured({after: 'stay'});
    assert.ok(away(r.atend, HOME) > 5, 'far from her post');
    assert.equal(r.c.isTalking(), false, 'the last line is closed');
    talkTo(r, 'anna');
    assert.ok(r.labels().includes('The kitchen?'), 'at once');
    r.c.close();
    r.run(20);
    assert.ok(away(r.guide().at, r.atend) < 2.1, 'she stays: ' + r.guide().at);
    const [me, at] = [r.controls.getPosition(), r.guide().at];
    const want = Math.atan2(me[0] - at[0], me[2] - at[2]) * 180 / Math.PI;
    assert.ok(Math.abs(((want - r.guide().facing + 540) % 360 + 360) % 360 - 180) < 20, 'to the visitor');
    assert.ok(away(me, at) >= 0.6, 'on top of nobody');
    assert.ok(away(r.c.postPlaceOf('anna'), at) < 0.02, 'that is her post');

    const goes = await toured({});
    goes.run(60);
    assert.ok(away(goes.guide().at, HOME) < 0.1, 'without it she goes home: ' + goes.guide().at);
});

test('Where she leads somebody she stays too; from a way they leave she comes back to where she stayed last', async() => {
    const r = await toured({after: 'stay'});
    r.run(3);
    askFor(r, 'The kitchen?', true);
    const there = r.guide().at.slice();
    assert.ok(there[1] < 0.1 && away(there, [-3.6, 0, -0.963]) < 4, 'at the kitchen: ' + there);
    assert.ok(away(there, HOME) > 2, 'not at her first post');
    assert.equal(r.c.isTalking(), false, 'a click asks her again');
    talkTo(r, 'anna');
    r.choose('The post office?');
    r.run(3);
    r.controls.teleport([-9, 0, 5], 0);
    r.run(120, () => false, 10);
    assert.ok(away(r.guide().at, there) < 0.1, 'back at the kitchen: ' + r.guide().at);
});

test('A tour left on the way, rules and a live room: she is where she belongs', async() => {
    const left = await room({how: {after: 'stay'}});
    left.start();
    left.run(2);
    assert.equal(left.tour().step, 'go');
    left.c.tour.leave();
    left.controls.teleport([-4, 0, 2.7], 90);
    left.run(40);
    assert.ok(away(left.guide().at, HOME) < 0.1, 'left between two stops: ' + left.guide().at);

    const r = await toured({after: 'stay'});
    r.run(3);
    r.c.setState(new Set(), {anna: 'spot'});
    assert.ok(away(r.guide().at, [-5, 0, 3]) < 0.1, 'where a rule sent her: ' + r.guide().at);
    r.c.setState(new Set(), {});
    assert.ok(away(r.guide().at, HOME) < 0.1, 'her own place is the first one: ' + r.guide().at);

    const met = await toured({after: 'stay'});
    met.run(3);
    met.live.on = true;
    met.run(1);
    assert.ok(away(met.guide().at, HOME) < 0.1, 'where the others see her: ' + met.guide().at);
});
