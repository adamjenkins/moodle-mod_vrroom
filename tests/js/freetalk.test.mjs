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
 * Tests of a free conversation with a character a character brain runs (vrroomruntime_builtin/freetalk): turns are
 * checked before they are shown, a line is trimmed and cut at 1000 characters, and any failure (no module, no
 * createSource, a start or a say that throws or takes too long) ends in one onFail, so the bubble runs the script.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/freetalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brainTalks, createFreeTalk, normaliseTurn, cleanLine, MAX_SAY} from '../../runtime/builtin/amd/src/freetalk.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async() => {
    for (let i = 0; i < 10; i++) {
        await tick();
    }
};

/**
 * A conversation over a source, with what it reported.
 *
 * @param {Object} source The source createSource gives (or a module, with module: true).
 * @param {Object} [extra] More options.
 * @returns {Object} {talk, turns, fails, busy, contexts}
 */
const conversation = (source, extra = {}) => {
    const seen = {turns: [], fails: [], busy: [], contexts: []};
    const module = extra.module || {createSource: (config, context) => {
        seen.contexts.push({config, context});
        return source;
    }};
    seen.talk = createFreeTalk(Object.assign({
        load: () => Promise.resolve(module),
        config: {opening: 'Next.'},
        context: {cmid: 5, attemptid: 7, characterid: 'c-officer', sceneid: 's1', name: 'Officer', preview: false},
        onTurn: (turn) => seen.turns.push(turn),
        onFail: (error, stage) => seen.fails.push(stage),
        onBusy: (busy) => seen.busy.push(busy),
    }, extra.options || {}));
    return seen;
};

test('a turn is checked: plain text kept, progress clamped, unknown gesture and done dropped', () => {
    assert.deepEqual(normaliseTurn({text: '<b>Hi</b>', gesture: 'wave', mood: 'happy', progress: 2, done: false}),
        {text: '<b>Hi</b>', gesture: 'wave', mood: 'happy', progress: 1, done: false, listen: true});
    assert.deepEqual(normaliseTurn({text: 'Go on', gesture: 'dab', mood: 'evil', progress: -1, done: 'completed',
        listen: false}), {text: 'Go on', gesture: '', mood: '', progress: 0, done: false, listen: false});
    assert.equal(normaliseTurn({text: 'Well done', progress: 0.9, done: 'goal'}).listen, false);
    assert.equal(normaliseTurn({text: 'Good effort', progress: 'x', done: 'effort'}).progress, 0);
    assert.throws(() => normaliseTurn({reply: 'no text'}));
    assert.throws(() => normaliseTurn(null));
});

test('a brain talks only when the opening that holds now can lead to the goal', () => {
    // As Lykon of a story course: a greeting, the talk that counts, a line between, and one after it.
    const dialogue = {start: [{when: {objective: 'told'}, line: 'after'}, {when: {objective: 'found'}, line: 'waiting'},
        {when: {objective: 'arrived'}, line: 'tiles'}, {line: 'hello'}],
    lines: {hello: {text: 'Oh.', replies: [{text: 'Bye', end: 'Bye'}, {text: 'What?', next: 'busy'}]},
        busy: {text: 'Busy.', replies: [{text: 'Oh', next: 'hello'}]},
        tiles: {text: 'This tile...', replies: [{text: 'Yes?', next: 'question'}]},
        question: {text: 'How?', replies: [{text: 'I will ask.', end: 'goal'}]},
        waiting: {text: 'Did you?', replies: [{text: 'Not yet', end: 'Bye'}]}, after: {text: 'Look.'}}};
    assert.deepEqual(['hello', 'tiles', 'waiting', 'after'].map((line) => brainTalks(dialogue, line)),
        [false, true, false, false]);
    // One opening only, a script that has no goal, or no script at all: the brain talks, as ever.
    assert.equal(brainTalks({...dialogue, start: 'hello'}, 'hello'), true);
    assert.equal(brainTalks({start: [{when: {}, line: 'a'}, {line: 'b'}], lines: {a: {}, b: {}}}, 'b'), true);
    assert.equal(brainTalks(null, ''), true);
});

test('a line is trimmed and cut at MAX_SAY whole characters', () => {
    assert.equal(cleanLine('  hello  '), 'hello');
    assert.equal(cleanLine(null), '');
    assert.equal(Array.from(cleanLine('😀'.repeat(MAX_SAY + 5))).length, MAX_SAY);
});

test('start, say and the goal: turns in order, the context and config given, nothing after done', async() => {
    const said = [];
    const source = {
        start: () => Promise.resolve({text: 'Laptops out, please.', progress: 0}),
        say: (text) => {
            said.push(text);
            return Promise.resolve({text: 'Thank you.', progress: 1, done: 'goal', gesture: 'nod'});
        },
        close: () => {
            said.push('closed');
        },
    };
    const c = conversation(source);
    c.talk.begin();
    await settle();
    assert.deepEqual(c.contexts[0].config, {opening: 'Next.'});
    assert.equal(c.contexts[0].context.characterid, 'c-officer');
    assert.equal(c.turns.length, 1);
    assert.equal(c.turns[0].text, 'Laptops out, please.');
    assert.equal(c.talk.say('   '), false, 'an empty line is not sent');
    assert.equal(c.talk.say('  Here it is  '), true);
    assert.equal(c.talk.isBusy(), true);
    assert.equal(c.talk.say('again'), false, 'one line at a time');
    await settle();
    assert.deepEqual(said, ['Here it is']);
    assert.equal(c.turns[1].done, 'goal');
    assert.equal(c.talk.isDone(), true);
    assert.equal(c.talk.say('more'), false, 'nothing after the end');
    assert.deepEqual(c.fails, []);
    c.talk.close();
    assert.deepEqual(said, ['Here it is', 'closed']);
});

test('no module, no createSource, no source: one onFail at start', async() => {
    let c = conversation(null, {options: {load: () => Promise.reject(new Error('404'))}});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start']);

    c = conversation(null, {module: {}});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start']);

    c = conversation({start: () => null});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start'], 'a source without say() is no source');
    assert.equal(c.turns.length, 0);
});

test('a start that throws or gives no turn, and a say that fails: onFail once, the source closed', async() => {
    let closed = 0;
    let c = conversation({start: () => {
        throw new Error('no provider');
    }, say: () => null, close: () => closed++});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start']);
    assert.equal(closed, 1);

    c = conversation({start: () => ({nothing: true}), say: () => null});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start']);

    c = conversation({start: () => ({text: 'Hi'}), say: () => Promise.reject(new Error('rate limited'))});
    c.talk.begin();
    await settle();
    c.talk.say('hello');
    await settle();
    assert.deepEqual(c.fails, ['say']);
    assert.equal(c.talk.say('hello again'), false, 'nothing after a failure');
    assert.equal(c.busy.at(-1), false);
});

test('a start that takes too long fails; a late turn is not shown', async() => {
    const timers = [];
    const fake = {setTimeout: (fn) => timers.push(fn), clearTimeout: () => undefined};
    let answer = null;
    const c = conversation({start: () => new Promise((resolve) => {
        answer = resolve;
    }), say: () => null}, {options: {timers: fake}});
    c.talk.begin();
    await settle();
    // Every pending timeout fires: the load and the source are done; the start's runs out.
    timers.forEach((fn) => fn());
    await settle();
    assert.deepEqual(c.fails, ['start']);
    answer({text: 'too late'});
    await settle();
    assert.equal(c.turns.length, 0);
});

test('closed while the brain thinks: no turn, no failure, the source closed', async() => {
    let answer = null;
    let closed = 0;
    const c = conversation({start: () => new Promise((resolve) => {
        answer = resolve;
    }), say: () => null, close: () => closed++});
    c.talk.begin();
    await settle();
    c.talk.close();
    answer({text: 'Hello?'});
    await settle();
    assert.equal(c.turns.length, 0);
    assert.deepEqual(c.fails, []);
    assert.equal(closed, 1);
});

test('listening: only a source with listen() can; what it heard comes back cleaned; speak is never waited on',
        async() => {
    let spoken = 0;
    // Timers that never fire: the voice that never ends must not keep the test waiting SPEAK_TIMEOUT.
    const still = {setTimeout: () => 0, clearTimeout: () => undefined};
    const c = conversation({start: () => ({text: 'Hi'}), say: () => ({text: 'Yes'}), listen: () => '  my laptop  ',
        speak: () => {
            spoken++;
            return new Promise(() => undefined);
        }}, {options: {timers: still}});
    c.talk.begin();
    await settle();
    assert.equal(c.talk.canListen(), true);
    assert.equal(await c.talk.listen(), 'my laptop');
    c.talk.speak(c.turns[0]);
    assert.equal(spoken, 1, 'spoken at once, in the same tick');
    c.talk.close();

    const d = conversation({start: () => ({text: 'Hi'}), say: () => ({text: 'Yes'})}, {options: {timers: still}});
    d.talk.begin();
    await settle();
    assert.equal(d.talk.canListen(), false);
    await assert.rejects(d.talk.listen());
    d.talk.speak(d.turns[0]);
});

test('a held start (the AI policy being read) does not time out; the clock starts again when the hold ends', async() => {
    let pending = [];
    const fake = {setTimeout: (fn) => pending.push(fn), clearTimeout: () => undefined};
    const fire = () => {
        const now = pending;
        pending = [];
        now.forEach((fn) => fn());
    };
    let accept = null;
    let answer = null;
    const c = conversation({start: () => null, say: () => null}, {options: {timers: fake}, module: {createSource: (config,
        context) => ({
        start: () => context.hold(new Promise((resolve) => {
            accept = resolve;
        })).then(() => new Promise((resolve) => {
            answer = resolve;
        })),
        say: () => null,
    })}});
    c.talk.begin();
    await settle();
    assert.equal(typeof accept, 'function', 'the policy is being asked');
    fire();
    await settle();
    assert.deepEqual(c.fails, [], 'no timeout while the policy is open');
    accept(true);
    await settle();
    fire();
    await settle();
    assert.deepEqual(c.fails, ['start'], 'after the hold the clock runs again');
    answer({text: 'too late'});
    await settle();
    assert.equal(c.turns.length, 0);
});

test('a policy declined: the held promise rejects, the start fails, the script runs', async() => {
    const c = conversation(null, {module: {createSource: (config, context) => ({
        start: () => context.hold(Promise.reject(new Error('declined'))),
        say: () => null,
    })}});
    c.talk.begin();
    await settle();
    assert.deepEqual(c.fails, ['start']);
    assert.equal(c.turns.length, 0);
});

test('a turn points only at a place it was offered; any other point is no gesture', () => {
    const offered = new Set(['door-cafe']);
    const turn = (raw) => normaliseTurn(Object.assign({text: 'That way.', gesture: 'point'}, raw), offered);
    assert.equal(turn({point: 'door-cafe'}).point, 'door-cafe');
    assert.equal(turn({point: 'door-cafe'}).gesture, 'point');
    [{}, {point: 'vase'}, {point: ['door-cafe']}, {point: null}].forEach((raw) => {
        assert.equal(turn(raw).gesture, '', JSON.stringify(raw));
        assert.ok(!('point' in turn(raw)));
    });
    const waved = turn({gesture: 'wave', point: 'door-cafe'});
    assert.equal(waved.gesture, 'wave');
    assert.ok(!('point' in waved), 'a point goes only with the point gesture');
});

test('the source reads the places as each line is sent, and its turn is checked against those', async() => {
    let now = [{id: 'a', name: 'A', words: 'ahead'}];
    let sent = new Set();
    const places = () => {
        sent = new Set(now.map((p) => p.id));
        return now;
    };
    let context = null;
    const point = (id) => ({text: 'There.', gesture: 'point', point: id});
    const module = {createSource: (config, given) => {
        context = given;
        return {start: () => Promise.resolve({text: 'Hello'}), say: () => Promise.resolve(point(context.places()[0].id))};
    }};
    const seen = conversation(null, {module, options: {context: {places}, pointable: () => sent}});
    seen.talk.begin();
    await settle();
    seen.talk.say('Where is A?');
    await settle();
    now = [{id: 'b', name: 'B', words: 'behind you'}];
    seen.talk.say('And B?');
    await settle();
    assert.deepEqual(seen.turns.map((t) => t.point), [undefined, 'a', 'b']);
});

/**
 * A talk whose voice is only told of, on a clock of its own.
 *
 * @returns {Promise<Object>} {speak() → {over, end()}, sounding(seconds), pass(seconds), hushed() → how often}
 */
const voice = async() => {
    let now = 0;
    let timers = [];
    const fake = {setTimeout: (fn, ms) => {
        const timer = {fn, at: now + ms};
        timers.push(timer);
        return timer;
    }, clearTimeout: (timer) => {
        timers = timers.filter((one) => one !== timer);
    }};
    let hushed = 0;
    let end = null;
    const c = conversation({start: () => ({text: 'Hi'}), say: () => ({text: 'Yes'}), hush: () => hushed++,
        speak: () => new Promise((resolve) => {
            end = resolve;
        })}, {options: {timers: fake}});
    c.talk.begin();
    await settle();
    return {hushed: () => hushed, sounding: (...seconds) => c.contexts[0].context.sounding(...seconds), speak: () => {
        const line = {over: false};
        c.talk.speak(c.turns[0]).then(() => {
            line.over = true;
            return undefined;
        });
        line.end = end;
        return line;
    }, pass: async(seconds) => {
        now += seconds * 1000;
        const due = timers.filter((timer) => timer.at <= now);
        timers = timers.filter((timer) => timer.at > now);
        due.forEach((timer) => timer.fn());
        await settle();
    }};
};

test('a voice keeps the floor as long as its sound moves on, and is stopped after 90 s all the same', async() => {
    const v = await voice();
    const line = v.speak();
    for (let s = 0; s < 88; s += 4) {
        v.sounding();
        await v.pass(4);
    }
    assert.deepEqual([line.over, v.hushed()], [false, 0], 'a long line, 88 s');
    v.sounding();
    await v.pass(2);
    assert.deepEqual([line.over, v.hushed()], [true, 1]);
});

test('a voice that stands still is stopped after 5 s, one that does not begin after the 20 s it asked for', async() => {
    const v = await voice();
    const still = v.speak();
    v.sounding();
    await v.pass(4);
    assert.equal(still.over, false);
    await v.pass(1);
    assert.deepEqual([still.over, v.hushed()], [true, 1]);
    const late = v.speak();
    v.sounding(20);
    await v.pass(19);
    assert.deepEqual([late.over, v.hushed()], [false, 1], 'the next part may take its time');
    await v.pass(1);
    assert.deepEqual([late.over, v.hushed()], [true, 2]);
});

test('a voice that tells nothing has 30 s, as ever, and is then stopped, not let go', async() => {
    const v = await voice();
    const line = v.speak();
    await v.pass(29);
    assert.deepEqual([line.over, v.hushed()], [false, 0]);
    await v.pass(1);
    assert.deepEqual([line.over, v.hushed()], [true, 1]);
});

test('one voice\'s time does not stop the next; one that has ended is not stopped', async() => {
    const v = await voice();
    v.speak();
    v.sounding(20);
    await v.pass(10);
    const next = v.speak();
    v.sounding(20);
    await v.pass(12);
    assert.deepEqual([next.over, v.hushed()], [false, 0], 'the newer one speaks on');
    next.end();
    await settle();
    assert.equal(next.over, true);
    v.sounding();
    await v.pass(90);
    assert.equal(v.hushed(), 0);
});
