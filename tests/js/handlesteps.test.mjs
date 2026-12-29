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
 * Tests of a handle's stops (vrroomruntime_builtin/handlesteps): what tasks and rules hear of a lever, a line that springs back
 * and a pipe that is kept turning.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/handlesteps.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {askedBy, createSteps, createTeller, eventsOf, handleSpec, lastDone} from '../../runtime/builtin/amd/src/handlesteps.js';

/**
 * A handle, a clock, and what was heard.
 *
 * @param {Object} handle The author's.
 * @returns {Object} {steps, spec, heard() (since the last time), run(seconds, still), hold(...shares) (0.1 s apart)}
 */
const worked = (handle) => {
    const spec = handleSpec({id: 'it', kind: 'model', handle: handle});
    let ms = 1000;
    let told = [];
    const steps = createSteps(spec, {tell: (event) => told.push(event), now: () => ms});
    return {spec, steps, heard: () => {
        const all = told.map((event) => event.replace(/^it-(at-)?/, ''));
        told = [];
        return all.join(' ');
    }, run: (seconds, still) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            ms += 50;
            steps.update(0.05, still);
        }
    }, hold: (...shares) => shares.forEach((share) => {
        ms += 100;
        steps.hold(share);
    })};
};
const stop = (id, at) => ({id: id, name: id, at: at});
const LEVER = {kind: 'turn', axis: 'x', from: 0, to: 60, stops: [stop('up', 0), stop('half', 30), stop('down', 60)]};
const LINE = {kind: 'slide', axis: 'z', from: 0, to: 0.4, spring: true, stops: [stop('slack', 0), stop('pulled', 0.32)]};
const BELL = {kind: 'slide', axis: 'y', from: 0, to: -0.3, spring: true, stops: [stop('rung', -0.25)]};
const PIPE = {kind: 'turn', axis: 'z', round: true, runs: 8, name: 'Turn the pipe'};

test('Every stop that is passed is heard, once, both ways', () => {
    const it = worked(LEVER);
    it.hold(0.2, 0.4);
    assert.equal(it.heard(), '');
    it.hold(0.52);
    assert.equal(it.heard(), 'half');
    it.hold(0.49, 0.51, 0.48, 0.52);
    assert.equal(it.heard(), '', 'a trembling hand');
    it.hold(1);
    assert.equal(it.heard(), 'down');
    it.hold(0);
    assert.equal(it.heard(), 'half up', 'in one sweep, in the order they were passed');
});

test('Let go between two stops it settles on the nearer one', () => {
    const it = worked(LEVER);
    it.hold(0.4);
    it.steps.release();
    it.run(1);
    assert.equal(it.heard(), 'half');
    assert.equal(it.steps.stands(), 'half');
    assert.equal(it.steps.amount(), 30);
    it.hold(0.6);
    it.steps.release();
    it.run(1);
    assert.equal(it.heard(), '', 'it was there already');
});

test('A click goes to the next stop and turns round at the end; Shift+Enter goes back', () => {
    const it = worked(LEVER);
    ['half', 'down', 'half', 'up', 'half'].forEach((name) => {
        it.steps.step();
        it.run(1);
        assert.equal(it.heard(), name);
    });
    it.steps.step(-1);
    it.run(1);
    assert.equal(it.heard(), 'up');
    it.steps.step(-1);
    it.run(1);
    assert.equal(it.heard(), '', 'there is none before it');
    it.steps.choose('down');
    assert.deepEqual(it.steps.choices().map((choice) => choice.on), [false, false, true]);
    it.run(0.05, true);
    assert.equal(it.steps.stands(), 'down', 'at once with less movement');
});

test('A line springs back; half a pull is none, and letting go of it is nothing either', () => {
    const it = worked(LINE);
    it.hold(0.5);
    it.steps.release();
    it.run(1);
    assert.equal(it.heard(), '');
    it.hold(0.5, 0.9);
    it.steps.release();
    it.run(1);
    assert.equal(it.heard(), 'pulled slack');
    assert.equal(it.steps.value(), 0);
});

test('Clicked, a line stays pulled until the next click', () => {
    const it = worked(LINE);
    it.steps.step();
    it.run(3);
    assert.equal(it.heard(), 'pulled');
    // As a mouse clicks it: taken, let go, and only then known for a click.
    const was = it.steps.where();
    it.steps.hold(it.steps.value());
    it.steps.release();
    it.steps.step(1, was);
    it.run(1);
    assert.equal(it.heard(), 'slack');
});

test('A bell rope rings at every pull and every click', () => {
    const it = worked(BELL);
    for (let i = 0; i < 3; i++) {
        it.hold(0.5, 1);
        // Held at its end a while.
        it.run(1);
        it.steps.release();
        it.run(1);
        assert.equal(it.heard(), 'rung');
        it.steps.step();
        it.run(2);
        assert.equal(it.heard(), 'rung');
        assert.equal(it.steps.value(), 0);
    }
});

test('Three times round, given from its end to its start', () => {
    const it = worked({kind: 'turn', axis: 'y', from: 1080, to: 0, stops: [stop('open', 0)]});
    assert.equal(it.steps.amount(), 1080);
    it.hold(0.5, 1);
    assert.equal(it.heard(), 'open');
    assert.equal(it.steps.amount(), 0);
});

test('A pipe turns on by itself after a push, longer with each, and stops', () => {
    const it = worked(PIPE);
    it.hold(10, 25);
    assert.equal(it.heard(), '');
    it.hold(35);
    it.steps.release();
    assert.equal(it.heard(), 'turning');
    it.run(6);
    const angle = it.steps.amount();
    it.steps.step();
    it.run(5.5);
    assert.notEqual(it.steps.amount(), angle);
    assert.equal(it.heard(), '', 'it never stopped');
    it.run(2.7);
    assert.equal(it.heard(), 'stopped');
    assert.equal(it.steps.isGoing(), false);
});

test('With less movement a pipe stands still, and stops all the same', () => {
    const it = worked(PIPE);
    it.steps.step();
    it.run(4, true);
    assert.equal(it.steps.amount(), 0);
    it.run(5, true);
    assert.equal(it.heard(), 'turning stopped');
});

test('A pipe one goes away from has stopped; one the page was left on runs out', () => {
    const it = worked(PIPE);
    it.steps.step();
    it.steps.leave();
    assert.equal(it.heard(), 'turning stopped');
    it.steps.stand('turning');
    assert.equal(it.heard(), '');
    it.run(9);
    assert.equal(it.heard(), 'stopped');
});

test('Put somewhere it says nothing, and the next stop is heard', () => {
    const it = worked(LEVER);
    it.steps.stand('down');
    assert.equal(it.steps.value(), 1);
    it.hold(0.5);
    assert.equal(it.heard(), 'half');
    it.steps.stand('');
    assert.equal(it.steps.value(), 0);
    it.steps.stand('gone');
    assert.equal(it.steps.value(), 0);
    assert.equal(it.heard(), '');
});

test('What was last done with it', () => {
    const {spec} = worked(LEVER);
    const did = (...ids) => ids.map((id) => ({verb: 'interacted', id: id}));
    assert.equal(lastDone(spec, did('it', 'it-at-down', 'other-at-up', 'it-at-half', 'it')), 'half');
    assert.equal(lastDone(spec, did('it')), '');
    assert.equal(lastDone(worked(PIPE).spec, did('it-turning')), 'turning');
});

test('Recorded is only what somebody waits for, then all of its stops, and the thing itself once', () => {
    const {spec} = worked(LEVER);
    const graph = {objectives: [], rules: [{id: 'r', on: {on: 'event', verb: 'interacted', type: 'object', id: 'it-at-down'}}]};
    const teller = (given, scenes = [], locked = []) => {
        const sent = [];
        return Object.assign(createTeller(spec, {asked: askedBy(given, scenes), record: (id) => sent.push(id),
            used: (id) => sent.includes(id), locked: (id) => locked.includes(id)}), {sent: sent});
    };
    const waited = teller(graph);
    waited.touch();
    waited.touch();
    eventsOf(spec).forEach((event) => waited.tell(event));
    assert.deepEqual(waited.sent, ['it', 'it-at-up', 'it-at-half', 'it-at-down']);
    const alone = teller({objectives: [], rules: []});
    alone.touch();
    alone.tell('it-at-down');
    assert.deepEqual(alone.sent, ['it']);
    const talked = teller(null, [{id: 'a', characters: [{id: 'c', talk: {if: {object: 'it-at-up'}}}]}]);
    talked.tell('it-at-up');
    assert.deepEqual(talked.sent, ['it-at-up']);
    assert.equal(teller(graph, [], ['it']).lockedBy(), 'it');
    assert.equal(teller(graph, [], ['it-at-down']).lockedBy(), 'it-at-down');
    assert.equal(teller(graph).lockedBy(), '');
});

test('Only a model or a thing to pick up, that nothing else moves, has one', () => {
    assert.equal(handleSpec({id: 'a', kind: 'model'}), null);
    assert.equal(handleSpec({id: 'a', kind: 'hotspot', handle: LEVER}), null);
    assert.equal(handleSpec({id: 'a', kind: 'grabbable', handle: LEVER, physics: {body: 'dynamic'}}), null);
    assert.equal(handleSpec({id: 'a', kind: 'grabbable', handle: LEVER}).stops.length, 3);
});
