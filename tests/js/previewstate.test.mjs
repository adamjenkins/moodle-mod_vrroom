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
 * The teacher preview's controls (previewstate.js, ROADMAP-platform §4 item 3), on the airport story as exported from
 * the showcase (tests/fixtures/story/showcase-cm1146.json): why each house rule is or is not in force (from, until,
 * {rule}), the room clock moved on to its next time (so {time, is: after} holds and its rule fires), a meter set, a task
 * marked done, the preview started again, and nothing sent or recorded by any of it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/previewstate.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};

// Anything that could reach the network counts here: no preview control may make one.
const network = {count: 0};
globalThis.fetch = () => {
    network.count++;
    return Promise.reject(new Error('no network in a preview'));
};
globalThis.XMLHttpRequest = class {
    constructor() {
        network.count++;
    }
};
try {
    Object.defineProperty(globalThis, 'navigator', {value: Object.assign({}, globalThis.navigator || {}, {
        sendBeacon: () => {
            network.count++;
            return true;
        },
    }), configurable: true, writable: true});
} catch (e) {
    // A runtime whose navigator cannot be replaced: fetch and XMLHttpRequest still count.
}

const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {holds} = await import('../../runtime/builtin/amd/src/conditions.js');
const {PREVIEW_VERB} = await import('../../runtime/builtin/amd/src/graph.js');
const {ruleRows, clockRows, nextJump, meterRows, durationText, namesOf, describe, snapshot, createPreviewControls,
    createPreviewClock, fmt, JUMP_PAST, applyStart, startSpot, countKey, restartRoom} = await import('../../runtime/builtin/amd/src/previewstate.js');

const AIRPORT = JSON.parse(readFileSync(new URL('../fixtures/story/showcase-cm1146.json', import.meta.url), 'utf8'));
const SCENE = AIRPORT.scenes[0];

/** The panel's words, as English with the placeholders previewpanel.js loads them with. */
const WORDS = {
    condactivity: 'activity {a} done', condafter: 'after {a}', condall: 'all of ({a})', condany: 'any of ({a})',
    condbefore: 'before {a}', condcleared: 'let through at {a}', condending: 'ending {a}', condnot: 'not ({a})',
    condobject: '{a} used', condobjective: 'task {a} done', condrule: '{a} cleared', condunknown: '?',
    whyalways: 'In force from the start.', whycleared: 'Cleared by {a}.', whyfrom: 'In force: its from holds: {a}.',
    whyletthrough: 'Let through.', whynountil: 'Nothing clears it.', whyuntil: 'Cleared by any of: {a}.',
    whywaiting: 'Waiting for: {a}.',
};

const ev = (verb, type, id) => ({verb: verb, type: type, id: id, scene: SCENE.id, fraction: null});

/**
 * The airport's rules as the panel shows them after some events.
 *
 * @param {Object[]} events The events.
 * @param {string[]} [done] Tasks completed.
 * @returns {Object} rule id → row
 */
const rowsAfter = (events, done = []) => {
    const names = namesOf(AIRPORT.scenes, AIRPORT.graph.objectives);
    const rows = ruleRows(SCENE, {events: events, completed: new Set(done), activities: new Set(), facts: {},
        times: {}, now: 0}, names, WORDS);
    return Object.fromEntries(rows.map((r) => [r.id, r]));
};

/**
 * A preview session of an activity whose clock the test moves (Date.now) and what it told its listeners.
 *
 * @param {Object} graph The graph.
 * @param {Object[]} scenes The scenes.
 * @returns {Object} {session, messages, at(seconds, fn)}
 */
const preview = (graph = AIRPORT.graph, scenes = AIRPORT.scenes) => {
    const realnow = Date.now;
    const at = (seconds, fn) => {
        Date.now = () => 1_000_000 + seconds * 1000;
        try {
            return fn();
        } finally {
            Date.now = realnow;
        }
    };
    const session = at(0, () => createSession({graph: graph, scenes: scenes, cmid: 1, attemptid: 0, contextid: 1,
        preview: true}));
    const messages = [];
    session.on((message) => messages.push(message));
    at(0, () => session.start('builtin-3d', scenes[0].id));
    return {session, messages, at};
};

test('at the start: security and check-in in force, no going back not yet, and why', () => {
    const rows = rowsAfter([]);
    assert.equal(rows['hr-security'].state, 'inforce');
    assert.match(rows['hr-security'].why, /^In force from the start\. Cleared by any of: /);
    assert.match(rows['hr-security'].why, /ending Security officer: Through security/);
    assert.match(rows['hr-security'].why, /let through at roleplay:security:b/);
    assert.equal(rows['hr-checkin-first'].state, 'inforce');
    assert.equal(rows['hr-no-return'].state, 'waiting');
    assert.equal(rows['hr-no-return'].why, 'Waiting for: Go through security properly cleared.');
});

test('through security: security cleared by its ending, no going back in force because its from holds', () => {
    const rows = rowsAfter([ev('interacted', 'object', 'c-airport-security-officer-Through_security')]);
    assert.equal(rows['hr-security'].state, 'cleared');
    assert.equal(rows['hr-security'].why, 'Cleared by ending Security officer: Through security.');
    assert.equal(rows['hr-no-return'].state, 'inforce');
    assert.match(rows['hr-no-return'].why, /^In force: its from holds: Go through security properly cleared\./);
    assert.match(rows['hr-no-return'].why, /Nothing clears it\.$/);
});

test('checked in: check-in-first cleared by the ending; let through by a person in the role says so', () => {
    assert.equal(rowsAfter([ev('interacted', 'object', 'c-airport-checkin-agent-Checked_in')])['hr-checkin-first'].why,
        'Cleared by ending Check-in agent: Checked in.');
    const through = rowsAfter([ev('interacted', 'rule', 'hr-checkin-first')])['hr-checkin-first'];
    assert.equal(through.state, 'cleared');
    assert.equal(through.why, 'Let through.');
});

test('a reset puts every rule back: the ending made before it no longer counts', () => {
    const rows = rowsAfter([ev('interacted', 'object', 'c-airport-security-officer-Through_security'),
        ev('reset', 'rule', 'hr-checkin-first')]);
    assert.equal(rows['hr-security'].state, 'inforce');
    assert.equal(rows['hr-no-return'].state, 'waiting');
});

test('strikes are counted in the row', () => {
    const rows = rowsAfter([ev('entered', 'rule', 'hr-security'), ev('entered', 'rule', 'hr-security')]);
    assert.equal(rows['hr-security'].strikes, 2);
    assert.equal(rows['hr-security'].max, 3);
});

test('conditions in words: logic forms, time, task, activity', () => {
    const names = namesOf(AIRPORT.scenes, AIRPORT.graph.objectives);
    assert.equal(describe({all: [{time: 'boarding', is: 'after'}, {not: {objective: 'ready'}}]}, names, WORDS),
        'all of (after boarding; not (task Show your boarding pass at the gate when your flight is boarding done))');
    assert.equal(describe({any: [{activity: 42}, {rule: 'hr-no-return'}]}, names, WORDS),
        'any of (activity 42 done; No going back out after security cleared)');
    assert.equal(describe({nonsense: 1}, names, WORDS), '?');
    assert.equal(fmt('{a} and {b} and {c}', {a: 1, b: 'two'}), '1 and two and {c}');
});

test('a role-play place and a course activity by name, when the view and the server know them', () => {
    const names = namesOf(AIRPORT.scenes, AIRPORT.graph.objectives, {
        places: new Map([['roleplay:security:b', 'security: Officer']]), activities: {42: 'Safety quiz'}});
    assert.equal(describe({any: [{cleared: 'roleplay:security:b'}, {activity: 42}]}, names, WORDS),
        'any of (let through at security: Officer; activity Safety quiz done)');
    // An id neither knows is shown as it is.
    assert.equal(describe({any: [{cleared: 'roleplay:gate:a'}, {activity: 7}]}, names, WORDS),
        'any of (let through at roleplay:gate:a; activity 7 done)');
});

test('room time in minutes and seconds', () => {
    const words = {durs: '{s} s', durm: '{m} min', durms: '{m} min {s} s'};
    assert.equal(durationText(40.4, words), '40 s');
    assert.equal(durationText(480, words), '8 min');
    assert.equal(durationText(440, words), '7 min 20 s');
    assert.equal(durationText(-5, words), '0 s');
});

test('a meter that runs down is shown to a tenth', () => {
    assert.deepEqual(meterRows([{id: 'fire', name: 'The fire', value: 57.7234, max: 100}]),
        [{id: 'fire', name: 'The fire', min: 0, max: 100, value: 57.7}]);
});

test('the snapshot passes the places and the activity names of the launch config on', () => {
    const session = {
        getState: () => ({objectives: []}), conditionFacts: () => ({activities: new Set(), times: {}, now: 0}),
        getScene: () => ({houserules: [{id: 'hr1', name: 'Wait', zone: 'z',
            until: [{cleared: 'roleplay:desk:a'}, {activity: 5}]}]}),
        scenes: [], allEvents: () => [], roundStart: () => 0, clockScene: () => null, getMeters: () => [],
        config: {activitynames: {5: 'Reading'}},
    };
    const now = snapshot(session, WORDS, new Map([['roleplay:desk:a', 'desk: Clerk']]));
    assert.match(now.rules[0].why, /desk: Clerk/);
    assert.match(now.rules[0].why, /Reading/);
});

test('clock rows in the order they come, deadlines marked; the next jump', () => {
    const rows = clockRows(SCENE.clock, {boarding: 480, departure: 720}, 500);
    assert.deepEqual(rows.map((r) => [r.name, r.came, r.deadline, r.left]),
        [['boarding', true, false, 0], ['departure', false, true, 220]]);
    assert.deepEqual(nextJump({boarding: 480, departure: 720}, 100), {name: 'boarding', seconds: 380 + JUMP_PAST});
    assert.equal(nextJump({boarding: 480, departure: null}, 600), null);
    assert.equal(clockRows(SCENE.clock, {boarding: 960, departure: null}, 0)[1].at, null);
});

test('the preview clock moves on, holds and runs again', () => {
    const clock = createPreviewClock();
    assert.equal(clock.at(10), 10);
    clock.jump(60);
    assert.equal(clock.at(10), 70);
    clock.hold(20);
    assert.equal(clock.at(500), 80);
    clock.jump(5);
    assert.equal(clock.at(900), 85);
    clock.run(1000);
    assert.equal(clock.at(1010), 95);
    assert.equal(clock.held(), false);
    clock.jump(-30);
    assert.equal(clock.at(1010), 95, 'never back');
});

test('jumping the clock to the next time: {time: boarding, is: after} holds and the boarding call is said', () => {
    const {session, messages, at} = preview();
    const controls = createPreviewControls(session);
    const before = at(10, () => session.conditionFacts());
    assert.equal(holds({time: 'boarding', is: 'after'}, before), false);
    const next = at(10, () => controls.jumpNext());
    assert.equal(next.name, 'boarding');
    const after = at(10, () => session.conditionFacts());
    assert.equal(holds({time: 'boarding', is: 'after'}, after), true);
    assert.equal(holds({time: 'departure', is: 'before'}, after), true);
    const said = messages.filter((m) => m.type === 'change').flatMap((m) => m.effects).filter((e) => e.do === 'say');
    assert.equal(said.length, 1);
    assert.match(said[0].text, /now boarding/);
    // The panel's clock rows agree.
    const shown = at(10, () => snapshot(session, WORDS)).clock;
    assert.deepEqual(shown.rows.map((r) => [r.name, r.came]), [['boarding', true], ['departure', false]]);
    // And by minutes: five more.
    const was = at(10, () => session.attemptSeconds());
    at(10, () => controls.jumpBy(5));
    assert.ok(Math.abs(at(10, () => session.attemptSeconds()) - was - 300) < 1e-6);
});

test('a held clock stays where it is while real time passes', () => {
    const {session, at} = preview();
    const controls = createPreviewControls(session);
    at(30, () => controls.hold(true));
    assert.equal(at(300, () => session.attemptSeconds()), 30);
    at(300, () => controls.hold(false));
    assert.equal(at(310, () => session.attemptSeconds()), 40);
});

test('the departure deadline ends the preview; the controls then offer only a reload', () => {
    const {session, messages, at} = preview();
    let reloaded = 0;
    const controls = createPreviewControls(session, {reload: () => reloaded++});
    at(0, () => controls.jumpNext());
    at(0, () => controls.jumpNext());
    const closed = messages.find((m) => m.type === 'closed');
    assert.ok(closed, 'the preview closed');
    assert.equal(closed.failed, 'You missed your flight');
    assert.equal(at(0, () => controls.markDone('ready')), false);
    assert.equal(controls.restart(), 'reload');
    assert.equal(reloaded, 1);
});

test('marking a task done completes it (a locked one too) and fires what it fires', () => {
    const {session, at} = preview();
    const controls = createPreviewControls(session);
    assert.equal(at(5, () => controls.markDone('talk-checkin-agent-checked-in')), true);
    const view = session.getState();
    assert.equal(view.byid['talk-checkin-agent-checked-in'].status, 'completed');
    assert.equal(at(5, () => controls.markDone('talk-checkin-agent-checked-in')), false, 'already done');
    assert.equal(view.byid.board.status, 'locked');
    // Board is locked until ready: marked done all the same, and its rule ends the preview as boarded.
    assert.equal(at(6, () => controls.markDone('board')), true);
    assert.equal(session.getState().byid.board.status, 'completed');
    assert.equal(session.getState().ended, true);
    const tasks = at(6, () => snapshot(session, WORDS)).tasks;
    assert.deepEqual(tasks.filter((t) => t.done).map((t) => t.id), ['talk-checkin-agent-checked-in', 'board']);
    assert.equal(controls.markDone('no-such-task'), false);
});

test('a task marked done is a fact the house rules see: an until on it clears the rule', () => {
    const scene = Object.assign({}, SCENE, {houserules: [{id: 'hr-gate', name: 'Gate', zone: 'gate',
        until: [{objective: 'ready'}]}]});
    const {session, at} = preview(AIRPORT.graph, [scene]);
    const controls = createPreviewControls(session);
    assert.equal(at(1, () => snapshot(session, WORDS)).rules[0].state, 'inforce');
    at(1, () => controls.markDone('ready'));
    const row = at(1, () => snapshot(session, WORDS)).rules[0];
    assert.equal(row.state, 'cleared');
    assert.equal(row.why, 'Cleared by task Show your boarding pass at the gate when your flight is boarding done.');
});

// The fire of the campground's kind: starts at 10, loses 1 a second; low at 5 (a say).
const FIRE = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'fire', name: 'The fire', start: 10, min: 0, max: 100, decay: 1, max_rate: 1, shown: 'number',
        thresholds: [{id: 'low', at: 5, direction: 'down'}, {id: 'out', at: 0, direction: 'down'}]}],
    objectives: [{id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1}],
    rules: [{id: 'warn', on: {on: 'meter', meter: 'fire', threshold: 'low'}, actions: [{do: 'say', text: 'Low.'}]}],
};

test('setting a meter: its value at once (max_rate does not hold a teacher back), then it runs down from there', () => {
    const {session, messages, at} = preview(FIRE, [{id: 's1', name: 'Camp'}]);
    const controls = createPreviewControls(session);
    assert.equal(at(2, () => controls.setMeter('fire', 60)), true);
    assert.equal(at(2, () => session.evaluateLocal()).meters.fire, 60);
    assert.equal(at(12, () => session.evaluateLocal()).meters.fire, 50);
    // Down past the low mark: its rule says so.
    at(12, () => controls.setMeter('fire', 3));
    const said = messages.filter((m) => m.type === 'change').flatMap((m) => m.effects).filter((e) => e.do === 'say');
    assert.deepEqual(said.map((e) => e.text), ['Low.']);
    assert.equal(at(12, () => snapshot(session, WORDS)).meters[0].value, 3);
    assert.equal(controls.setMeter('nosuchmeter', 3), false);
    assert.equal(controls.setMeter('fire', 'lots'), false);
});

test('starting the preview again: tasks, meters, clock and events back to the start, and the visitor back home', () => {
    const {session, at} = preview(FIRE, [{id: 's1', name: 'Camp'}]);
    let home = 0;
    const controls = createPreviewControls(session, {home: () => home++});
    at(3, () => {
        controls.markDone('o1');
        controls.setMeter('fire', 80);
        controls.jumpBy(2);
    });
    assert.equal(session.getState().byid.o1.status, 'completed');
    assert.equal(at(100, () => controls.restart()), 'restarted');
    assert.equal(home, 1);
    assert.equal(session.getState().byid.o1.status, 'available');
    assert.equal(at(100, () => session.attemptSeconds()), 0);
    assert.equal(at(100, () => session.evaluateLocal()).meters.fire, 10);
    assert.deepEqual(session.allEvents().map((e) => e.verb), ['initialized', 'entered']);
    assert.ok(!session.allEvents().some((e) => e.verb === PREVIEW_VERB));
});

test('nothing is sent or recorded: no statement queue, no statement ids, no request of any kind', () => {
    network.count = 0;
    const {session, at} = preview();
    const controls = createPreviewControls(session, {home: () => null});
    at(1, () => {
        controls.jumpNext();
        controls.markDone('talk-checkin-agent-checked-in');
        controls.jumpBy(1);
        controls.hold(true);
        controls.hold(false);
        controls.restart();
        controls.markDone('ready');
    });
    assert.equal(session.queue, null, 'a preview session has no statement queue');
    assert.ok(session.pendingevents.every((p) => p.statementid === null), 'no statement was built');
    assert.equal(network.count, 0, 'no fetch, XMLHttpRequest or beacon');
    assert.equal(session.config.attemptid, 0);
});

test('in an attempt the preview controls do nothing: no clock offset, no preview event', () => {
    const session = createSession({graph: FIRE, scenes: [{id: 's1'}], cmid: 1, attemptid: 7, contextid: 1,
        preview: false, timestart: 0});
    assert.equal(session.previewClock(), null);
    assert.equal(session.previewRecord('meter', 'fire', 99), false);
    assert.equal(session.previewJump(600), false);
    session.previewRestart();
    assert.equal(session.previewclock, null);
    const controls = createPreviewControls(session);
    assert.equal(controls.setMeter('fire', 99), false);
    assert.equal(controls.jumpBy(10), 0);
    assert.equal(controls.markDone('o1'), false);
    assert.ok(!session.allEvents().some((e) => e.verb === PREVIEW_VERB));
    session.destroy();
});

test('a start from the Story tab ("Preview from here"): the clock at its time, the steps before it done here only', () => {
    const {session, at} = preview();
    // Board (the airport, editor_storypreview startPlan): ready done as the gate agent's conversation ends, at boarding.
    const plan = {from: {kind: 'objective', id: 'board'}, steps: [{ending: 'c-airport-gate-agent-Ready_to_board'}],
        time: 'boarding', place: {kind: 'objective', id: 'board'}, unmet: []};
    const result = at(5, () => applyStart(session, plan));
    assert.deepEqual(result, {time: 'boarding', done: ['c-airport-gate-agent-Ready_to_board'], refused: []});
    const facts = at(5, () => session.conditionFacts());
    assert.equal(holds({time: 'boarding', is: 'after'}, facts), true);
    assert.equal(holds({time: 'departure', is: 'before'}, facts), true);
    assert.equal(holds({ending: 'c-airport-gate-agent-Ready_to_board'}, facts), true);
    const status = (id) => session.getState().objectives.find((o) => o.id === id).status;
    assert.equal(status('ready'), 'completed');
    assert.notEqual(status('board'), 'completed', 'the item itself is left to do');
    assert.notEqual(status('talk-checkin-agent-checked-in'), 'completed', 'nothing else');
    // A plain task is a preview task; one the room refuses (locked, or not there) is said, not forced.
    const more = at(6, () => applyStart(session, {steps: [{objective: 'board'}, {objective: 'nope'}], time: null}));
    assert.deepEqual(more, {time: null, done: ['board'], refused: ['nope']});
    assert.ok(session.allEvents().some((e) => e.verb === PREVIEW_VERB && e.id === 'board'));
    session.destroy();
});

test('a start is refused outside a live preview, and a time already past is not jumped back to', () => {
    const {session, at} = preview();
    const at0 = at(700, () => session.attemptSeconds());
    const plan = {steps: [], time: 'boarding'};
    assert.deepEqual(at(700, () => applyStart(session, plan)), {time: null, done: [], refused: []});
    assert.equal(at(700, () => session.attemptSeconds()), at0);
    // The preview over (the room finished or failed: session.js closes it).
    session.closed = true;
    assert.deepEqual(applyStart(session, {steps: [{objective: 'board'}], time: 'departure'}),
        {time: null, done: [], refused: ['board']});
    assert.deepEqual(applyStart(null, null), {time: null, done: [], refused: []});
    session.destroy();
});

test('from a "visit a zone" task the visitor starts just outside the zone, facing it, not in it (Board, 2026-12-15)', () => {
    // The frame from Board finished the walk: put at the zone's floor centre, the visitor visited the zone at once.
    const zone = {id: 'gate', center: [10, 1, -4], size: [4, 2, 3]};
    const spot = {position: [10, 0, -4], face: null};
    const inside = (p) => Math.abs(p[0] - 10) < 2 && Math.abs(p[2] + 4) < 1.5;
    for (const here of [[0, 1.6, -4], [10, 1.6, 10], [13, 1.6, -9], [10, 1.6, -4]]) {
        const {target, look} = startSpot(spot, zone, here);
        assert.ok(!inside(target), `from ${here}: ${target} is in the zone`);
        assert.ok(Math.max(Math.abs(target[0] - 10) - 2, Math.abs(target[2] + 4) - 1.5) <= 1, 'close to it');
        assert.equal(target[1], 0, 'on its floor');
        assert.deepEqual(look, [10, 0, -4], 'facing the zone');
    }
    // On the side the visitor comes from.
    assert.ok(startSpot(spot, zone, [0, 1.6, -4]).target[0] < 8);
    // A station marker's spot (in front of it, inside the zone too): out as well.
    assert.ok(!inside(startSpot({position: [10.5, 0, -3.5], face: [10.5, 1, -3]}, zone, [0, 1.6, -4]).target));
    // Not a zone task: the task's place and what it faces, as before.
    assert.deepEqual(startSpot({position: [1, 0, 2], face: [1, 1, 3]}, null, [0, 0, 0]), {target: [1, 0, 2], look: [1, 1, 3]});
});

test('from a deadline the clock stops short of it, so the attempt is still running (departure, 2026-12-15)', () => {
    const {session, at} = preview();
    const result = at(5, () => applyStart(session, {steps: [], time: 'departure', lead: 30}));
    assert.equal(result.time, 'departure');
    const facts = at(5, () => session.conditionFacts());
    assert.equal(holds({time: 'departure', is: 'before'}, facts), true, 'not yet missed');
    assert.ok(Math.abs(facts.now - (720 - 30)) < 1, `${facts.now} s in`);
    assert.equal(session.closed, false, 'the preview still runs');
    session.destroy();
});

test('the "from here" notice has its own string for none, for one and for any other number, each in the lang file', () => {
    assert.equal(countKey('previewfromhere', 0), 'previewfromherenone');
    assert.equal(countKey('previewfromhere', 1), 'previewfromhereone');
    assert.equal(countKey('previewfromhere', 2), 'previewfromhere');
    assert.equal(countKey('previewfromhere', 11), 'previewfromhere');
    const lang = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
    ['previewfromhere', 'previewfromheresaved'].forEach((key) => [0, 1, 2].forEach((n) =>
        assert.match(lang, new RegExp(`\\$string\\['${countKey(key, n)}'\\]`), countKey(key, n))));
    ['previewfromhereleft'].forEach((key) => [1, 2].forEach((n) =>
        assert.match(lang, new RegExp(`\\$string\\['${countKey(key, n)}'\\]`), countKey(key, n))));
});

test('Start the preview again goes back to the first room of a multi-room activity, else stays in this room', () => {
    // The rough edge left by stage 2 (DESIGN-story-checker.md, "Rough"): in a multi-room activity "Start the preview
    // again" walked the teacher to the start of the room they were in, not back to where a student starts.
    const scenes = [{id: 'landside'}, {id: 'airside'}, {id: 'gate'}];
    assert.equal(restartRoom({scenes}, 'gate'), 'landside', 'from the last room, the first');
    assert.equal(restartRoom({scenes}, 'landside'), null, 'in the first room: stay, back to its start point');
    assert.equal(restartRoom({scenes, startscene: 'airside'}, 'gate'), 'airside', 'the activity\'s own start room');
    assert.equal(restartRoom({scenes, startscene: 'airside'}, 'airside'), null);
    assert.equal(restartRoom({scenes, startscene: 'gone'}, 'gate'), 'landside', 'a start room that is gone: the first');
    assert.equal(restartRoom({scenes: [{id: 'one'}]}, 'one'), null, 'one room');
    assert.equal(restartRoom({}, 'x'), null, 'no rooms');
    assert.equal(restartRoom(null, 'x'), null);
    // An exhibit's inside (not one of the activity's rooms): back out to the first room.
    assert.equal(restartRoom({scenes}, 'exhibit-heart-inside'), 'landside');
});

test('the viewer\'s preview home goes to restartRoom()\'s room before putting things back', () => {
    const src = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const home = src.slice(src.indexOf('previewHome: () => {'), src.indexOf('previewStartAt:'));
    assert.match(home, /const first = restartRoom\(config, sceneid\(\)\);\s*if \(first\) \{\s*return goTo\(first, null\);/);
    assert.ok(home.indexOf('restartRoom') < home.indexOf('worldsync.reset()'), 'the room first, then the reset');
});
