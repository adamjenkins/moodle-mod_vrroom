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
 * Carried pieces (vrroomruntime_builtin/deliveries): took on each pick-up, carried once when a piece let go of lands in
 * a zone within WATCH_SECONDS, used-up pieces hidden and back after their thing's respawn, and the same after a reload.
 * The whole loop runs through the real client evaluator (graph.js) with the room's rule, so a refused delivery is seen
 * as the server sees it.
 *
 * Run from the repository root: node --test tests/js/deliveries.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeliveries, usedUp, thingOf, WATCH_SECONDS} from '../../runtime/builtin/amd/src/deliveries.js';
import {evaluate} from '../../runtime/builtin/amd/src/graph.js';

/** The campfire: logs carried into the pit feed the fire and are used up; the bucket damps it and stays. */
const GRAPH = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'fire', name: 'The fire', start: 40, min: 0, max: 100, decay: 0, thresholds: []}],
    objectives: [],
    rules: [{id: 'feed', once: false, on: {on: 'carried_into', object: 'wood', zone: 'pit'},
        actions: [{do: 'meter_add', meter: 'fire', amount: 10}, {do: 'remove_object', object: 'carried'}]},
    // Water from the bucket damps the fire; the bucket is never used up.
    {id: 'douse', once: false, on: {on: 'carried_into', object: 'bucket', zone: 'pit'},
        actions: [{do: 'meter_add', meter: 'fire', amount: -5}]}],
};

/**
 * A room with three logs (wood, wood#1, wood#2) and a bucket, a pit zone, a clock, and the session's record: each
 * event goes through the evaluator, and its new effects come back to the deliveries, as the viewer does.
 *
 * @param {number|null} every The wood's respawn (seconds), or null.
 * @returns {Object}
 */
const room = (every = 30) => {
    const world = {clock: 0, at: new Map(), shown: new Set(['wood', 'wood#1', 'wood#2', 'bucket']), events: [], sent: [],
        seen: 0};
    const d = createDeliveries({
        record: (verb, type, id, piece) => {
            world.sent.push([verb, type, id, piece]);
            world.events.push({verb, type, id, scene: 's', fraction: null, t: world.clock, related: piece});
            const r = evaluate(GRAPH, world.events, {now: world.clock});
            const fresh = r.effects.slice(world.seen);
            world.seen = r.effects.length;
            world.result = r;
            d.effects(fresh);
            return r.eventstatus[r.eventstatus.length - 1];
        },
        zoneAt: (piece) => (world.at.get(piece) === 'pit' ? 'pit' : null),
        remove: (piece) => world.shown.delete(piece),
        restore: (piece) => !world.shown.has(piece) && !!world.shown.add(piece),
        pieces: () => ['wood', 'wood#1', 'wood#2', 'bucket'],
        respawnOf: (thing) => (thing === 'wood' ? every : null),
        now: () => world.clock,
    });
    return {d, world};
};

test('a piece is its thing, or the part before #', () => {
    assert.equal(thingOf('wood#2'), 'wood');
    assert.equal(thingOf('wood'), 'wood');
});

test('took on each pick-up, carried once when a let-go piece lands in the zone; the room uses it up', () => {
    const {d, world} = room(30);
    d.taken('wood#1');
    assert.deepEqual(world.sent[0], ['took', 'object', 'wood', 'wood#1']);
    // Put down beside the pit: watched, nothing yet.
    d.released('wood#1');
    d.step();
    assert.equal(world.sent.length, 1);
    // It rolls into the pit within the watch: carried, once.
    world.clock = 1;
    world.at.set('wood#1', 'pit');
    d.step();
    d.step();
    assert.deepEqual(world.sent[1], ['carried', 'zone', 'pit', 'wood#1']);
    assert.equal(world.sent.length, 2);
    // The rule fed the fire and used the log up: hidden.
    assert.equal(world.result.meters.fire, 50);
    assert.equal(world.shown.has('wood#1'), false);
    assert.equal(d.isUsedUp('wood#1'), true);
    // Back after the wood's respawn, not before.
    world.clock = 30.5;
    d.step();
    assert.equal(world.shown.has('wood#1'), false);
    world.clock = 31;
    d.step();
    assert.equal(world.shown.has('wood#1'), true);
    assert.equal(d.isUsedUp('wood#1'), false);
});

test('a piece let go of that does not reach a zone within the watch is not carried', () => {
    const {d, world} = room();
    d.taken('wood');
    d.released('wood');
    for (let i = 0; i <= (WATCH_SECONDS + 0.2) * 10; i++) {
        world.clock = i / 10;
        d.step();
    }
    world.at.set('wood', 'pit');
    d.step();
    assert.deepEqual(world.sent.map((s) => s[0]), ['took']);
});

test('on a slow computer a piece still falling when the watch is over by the clock is carried all the same', () => {
    const {d, world} = room();
    d.taken('bucket');
    d.released('bucket');
    // Two seconds between frames; physics.js moves things on by a quarter of a second at most in each. The piece needs
    // three frames (0.75 s of its own time) to fall into the zone.
    for (let frame = 1; frame <= 4; frame++) {
        world.clock = frame * 2;
        if (frame === 3) {
            world.at.set('bucket', 'pit');
        }
        d.step();
    }
    assert.deepEqual(world.sent.map((s) => s[0]), ['took', 'carried']);
});

test('a burst of put-downs without picking up again is refused by the evaluator and uses nothing up', () => {
    const {d, world} = room();
    // A room that never takes the bucket away: carried into the pit again and again from where it lies.
    world.at.set('bucket', 'pit');
    d.taken('bucket');
    d.released('bucket');
    d.step();
    for (let i = 0; i < 5; i++) {
        world.clock += 0.5;
        d.released('bucket');
        d.step();
    }
    assert.equal(world.sent.filter((s) => s[0] === 'carried').length, 6);
    assert.deepEqual(world.result.eventstatus, ['ignored', 'ignored', 'refused', 'refused', 'refused', 'refused',
        'refused']);
    // Damped once: 40 - 5.
    assert.equal(world.result.meters.fire, 35);
    assert.equal(world.shown.has('bucket'), true);
});

test('without a respawn a used-up piece stays gone', () => {
    const {d, world} = room(null);
    d.taken('wood#2');
    d.released('wood#2');
    world.at.set('wood#2', 'pit');
    d.step();
    world.clock = 100000;
    d.step();
    assert.equal(world.shown.has('wood#2'), false);
});

test('after a reload the pieces used up and not back yet are hidden again', () => {
    const events = [
        {verb: 'took', type: 'object', id: 'wood', t: 1, related: 'wood'},
        {verb: 'carried', type: 'zone', id: 'pit', t: 2, related: 'wood'},
        {verb: 'took', type: 'object', id: 'wood', t: 10, related: 'wood#1'},
        {verb: 'carried', type: 'zone', id: 'pit', t: 40, related: 'wood#1'},
    ];
    const effects = evaluate(GRAPH, events, {now: 50}).effects;
    assert.deepEqual(effects.map((e) => e.target), ['wood', 'wood#1']);
    // wood was used up at 2 s and is back at 32 s; wood#1, used up at 40 s, is back at 70 s.
    const back = usedUp(effects, events, ['wood', 'wood#1', 'wood#2'], () => 30, 50);
    assert.deepEqual([...back], [['wood#1', 70]]);
    const {d, world} = room(30);
    world.clock = 50;
    d.replay(effects, events);
    assert.deepEqual([...world.shown].sort(), ['bucket', 'wood', 'wood#2']);
    world.clock = 70;
    d.step();
    assert.equal(world.shown.has('wood#1'), true);
});

test('remove_object names one piece: the id of a thing is its first piece, not the whole set', () => {
    const {d, world} = room(null);
    d.effects([{event: 0, rule: 'tidy', do: 'remove_object', target: 'wood'}]);
    assert.deepEqual([...world.shown].sort(), ['bucket', 'wood#1', 'wood#2']);
    assert.deepEqual(d.usedUp(), ['wood']);
});

test('once the room has started again no piece is used up any more', () => {
    const events = [{verb: 'carried', type: 'zone', id: 'pit', t: 2, related: 'wood'},
        {verb: 'interacted', type: 'object', id: 'bell', t: 3},
        {verb: 'carried', type: 'zone', id: 'pit', t: 9, related: 'wood#1'}];
    const gone = (event, target) => ({event: event, rule: 'burn', 'do': 'remove_object', target: target});
    const effects = [gone(0, 'wood'), {event: 1, rule: 'r', 'do': 'start_again', target: 'bench'}, gone(2, 'wood#1')];
    assert.deepEqual([...usedUp(effects, events, ['wood', 'wood#1'], () => null, 50).keys()], ['wood#1']);
});
