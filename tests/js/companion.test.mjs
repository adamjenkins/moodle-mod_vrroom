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
 * Somebody who walks with the visitor (vrroomruntime_builtin/companion): who is in which room, where they stand, how they walk
 * and wait, that they are never in the middle of the picture or in the visitor's way, and how they come back when there is no
 * way for them.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/companion.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const {WITH, HOME, STEPS, isWith, isHere, guestsOf, besideVisitor, createCompanion} =
    await import('../../runtime/builtin/amd/src/companion.js');

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const FIGURES = [{name: 'brae', eye: 2.5, height: 2.7, url: '/brae.glb'}];
const HARRAND = {id: 'harrand', name: 'Harrand', look: {figure: 'brae'}, routine: {kind: 'companion', from: 'rule'},
    place: {position: [1, 0, 1]}};
const ROOMS = [
    {id: 'road', characters: [HARRAND, {id: 'ada', name: 'Ada', place: {position: [0, 0, 0]}}], spawn: [{id: 'start'}],
        environment: {figures: FIGURES}},
    {id: 'inn', characters: [{id: 'host', name: 'Host', look: {figure: 'brae'}, place: {position: [0, 0, 0]}}],
        spawn: [{id: 'door'}], zones: [{id: 'hearth'}], environment: {figures: [{name: 'brae', eye: 1, height: 1.2, url: '/small.glb'}]}},
];
const ids = (room, places) => room.characters.filter((one) => isHere(one, room, room, ROOMS, places))
    .concat(guestsOf(room, ROOMS, places).map((one) => one.data)).map((one) => one.id);

test('who walks with the visitor: from the start, or once a rule says so, until one sends them elsewhere', () => {
    assert.equal(isWith(HARRAND, {}), false);
    assert.equal(isWith({...HARRAND, routine: {kind: 'companion', from: 'start'}}, {}), true);
    assert.equal(isWith(HARRAND, {harrand: WITH}), true);
    assert.equal(isWith({...HARRAND, routine: {kind: 'companion', from: 'start'}}, {harrand: HOME}), false);
    assert.equal(isWith(HARRAND, {harrand: 'hearth'}), false);
});

test('a companion comes into the next room waits where they are left, and is in one room only', () => {
    assert.deepEqual([ids(ROOMS[0], {}), ids(ROOMS[1], {})], [['harrand', 'ada'], ['host']]);
    assert.deepEqual(ids(ROOMS[1], {harrand: WITH}), ['host', 'harrand']);
    assert.equal(guestsOf(ROOMS[1], ROOMS, {harrand: WITH})[0].home, ROOMS[0], 'whose figures theirs is one of');
    // Left at the hearth: there when one comes back to the inn, not on the road.
    assert.deepEqual([ids(ROOMS[0], {harrand: 'hearth'}), ids(ROOMS[1], {harrand: 'hearth'})], [['ada'], ['host', 'harrand']]);
    assert.deepEqual([ids(ROOMS[0], {harrand: HOME}), ids(ROOMS[1], {harrand: HOME})], [['harrand', 'ada'], ['host']]);
});

test('two visitors with the same companion each have one of their own: nothing about them comes from the other', () => {
    const [ana, ben] = [{harrand: WITH}, {harrand: WITH}].map((places) => ids(ROOMS[1], places).filter((id) => id === 'harrand'));
    assert.deepEqual([ana, ben], [['harrand'], ['harrand']]);
    // One of them has not met him yet: he still stands on the road there.
    assert.deepEqual([ids(ROOMS[1], {}), ids(ROOMS[0], {})], [['host'], ['harrand', 'ada']]);
});

/**
 * A visitor and a companion on an open floor.
 *
 * @param {Object} [more] {half, fits, way, calm, sees}: what is different.
 * @returns {Object} {visitor, who, run(seconds, vx, vz, each), log}
 */
const walk = (more = {}) => {
    const visitor = {at: [0, 0, 0], yaw: 0, onfoot: true};
    const who = {at: [1, 0, 1], half: more.half || 0.3, tall: more.tall || 1.8};
    const log = {puts: 0, looks: null, fastest: 0};
    const fits = more.fits || (() => true);
    const companion = createCompanion({visitor: () => visitor, fits: fits, way: more.way || ((from, to) => [to.slice()]),
        seen: (point) => (more.sees ? more.sees(point) : true), calm: () => !!more.calm,
        walk: (path, dt, pace) => {
            log.fastest = Math.max(log.fastest, pace);
            const left = flat(who.at, path[0]);
            const t = left > 0 ? Math.min(1, pace * dt / left) : 1;
            who.at = who.at.map((v, i) => v + (path[0][i] - v) * t);
            const on = t >= 1 ? path.slice(1) : path;
            return {path: on, there: !on.length};
        },
        put: (point) => {
            log.puts++;
            who.at = point.slice();
        },
        stand: (dt, point) => {
            log.looks = point;
        }});
    const run = (seconds, vx = 0, vz = 0, each = () => undefined) => {
        const dt = more.frame || 0.033;
        for (let t = 0; t < seconds; t += dt) {
            visitor.at = [visitor.at[0] + vx * dt, visitor.at[1], visitor.at[2] + vz * dt];
            log.step = companion.step(who, dt);
            each(t);
        }
    };
    return {visitor, who, run, log, companion};
};
// Degrees between where the visitor looks and somebody.
const aside = (visitor, at) => {
    const a = Math.atan2(-(at[0] - visitor.at[0]), -(at[2] - visitor.at[2])) - visitor.yaw;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI;
};

test('they are at the visitor\'s side when a room is entered, and stand while the visitor looks round, looking there too', () => {
    const w = walk();
    w.run(0.5);
    assert.equal(w.log.puts, 1);
    assert.ok(Math.abs(flat(w.visitor.at, w.who.at) - STEPS.apart - 0.3) < 0.01);
    assert.ok(aside(w.visitor, w.who.at) > 35 && aside(w.visitor, w.who.at) < 52, 'at the edge of the picture, to be seen');
    const stood = w.who.at.slice();
    w.visitor.yaw = Math.PI / 2;
    w.run(3);
    assert.deepEqual(w.who.at, stood);
    assert.ok(w.log.looks[0] < -7 && Math.abs(w.log.looks[2]) < 0.1, 'where the visitor looks');
});

test('they keep up with a visitor who walks or runs, a little ahead at the edge of the picture and never in its middle, and stand again when the visitor does', () => {
    [[1.4, 5], [2.5, 6]].forEach(([speed, most]) => {
        const w = walk();
        w.run(1);
        w.run(12, 0, -speed, (t) => {
            const gap = flat(w.visitor.at, w.who.at);
            assert.ok(gap < most && gap > 0.7, `${gap} m apart after ${t} s at ${speed} m/s`);
            const by = aside(w.visitor, w.who.at);
            assert.ok(by > 35, `${by} degrees aside after ${t} s`);
            assert.ok(t < 3 || by < 70, `to be seen: ${by} degrees aside after ${t} s at ${speed} m/s`);
            assert.ok(t < 3 || w.log.step === 'walk', 'they do not stop and go');
        });
        w.run(4);
        const stood = w.who.at.slice();
        w.run(2);
        assert.equal(w.log.step, 'stand');
        assert.deepEqual(w.who.at, stood);
        assert.equal(w.log.puts, 1, 'they walked');
        assert.ok(w.log.fastest <= STEPS.fast);
    });
});

test('the taller they are the further off, so that their face is in the picture', () => {
    // As wide and high as a view of 70 degrees at 16 to 9 shows, seen from 1.6 m up.
    [[1.8, 0.3, 1.6, 2], [3, 0.6, 2.8, 4], [4, 0.8, 3.75, 5.2]].forEach(([tall, half, eyes, most]) => {
        const w = walk({half: half, tall: tall});
        w.run(1);
        const check = () => {
            const [far, a] = [flat(w.visitor.at, w.who.at), aside(w.visitor, w.who.at) * Math.PI / 180];
            assert.ok(far < most, `${far} m off, ${tall} m tall`);
            const up = (eyes - 1.6) / (far * Math.cos(a)) / Math.tan(35 * Math.PI / 180);
            assert.ok(up < 1, `${tall} m tall, ${far} m off: the eyes at ${up} of the upper half`);
        };
        check();
        w.run(8, 0, -1.4);
        check();
    });
});

test('a visitor who walks has them in the picture all the while, on a slow computer too', () => {
    // Half as wide as 16 to 9 shows: 51 degrees.
    [[1.4, 0.033], [2.5, 0.033], [1.4, 0.3], [2.5, 0.3]].forEach(([speed, frame]) =>
        [{half: 0.3, tall: 1.8}, {half: 0.8, tall: 4}].forEach((size) => {
            const w = walk({...size, frame: frame});
            w.run(1);
            let most = 0;
            let least = 90;
            w.run(15, 0, -speed, (t) => {
                most = t < 4 ? 0 : Math.max(most, aside(w.visitor, w.who.at));
                least = Math.min(least, aside(w.visitor, w.who.at));
            });
            assert.ok(most < 52 && least > 28, `${least} to ${most} degrees aside, ${size.tall} m tall at ${speed} m/s, ${frame} s a frame`);
        }));
});

test('they keep to their side: with a wall ahead there they fall back on it, and do not cross before the visitor', () => {
    const visitor = {at: [0, 0, 0], way: 0};
    const at = besideVisitor(visitor, {at: [1.5, 0, 0], half: 0.3, tall: 1.8}, (point) => point[2] > -0.5);
    assert.ok(at[0] > 1, `${at}`);
});

test('they step out of the way of a visitor who walks into them', () => {
    const w = walk({half: 0.8});
    w.run(1);
    const [dx, dz] = [w.who.at[0], w.who.at[2]].map((v) => v / flat([0, 0, 0], w.who.at) * 1.2);
    let least = 9;
    w.run(4, dx, dz, () => {
        least = Math.min(least, flat(w.visitor.at, w.who.at));
    });
    assert.ok(least < 2 && flat(w.visitor.at, w.who.at) > 1, `${least} m at the nearest`);
});

test('where no way is wide enough they wait, and are at the visitor\'s side again beyond it while nobody looks', () => {
    // A gap at z = -6 that somebody 1.6 m wide cannot pass.
    let looks = true;
    const w = walk({half: 0.8, sees: () => looks,
        way: (from, to, who) => ((from[2] > -6) === (to[2] > -6) || who.half < 0.5 ? [to.slice()] : null)});
    w.run(1);
    w.run(6, 0, -1.8);
    assert.ok(w.who.at[2] > -6, 'before the gap');
    assert.equal(w.log.puts, 1);
    w.run(1);
    assert.equal(w.log.step, 'lost');
    looks = false;
    w.run(2);
    assert.equal(w.log.puts, 2);
    assert.ok(w.who.at[2] < -6 && flat(w.visitor.at, w.who.at) < 3);
});

test('a place against a wall is not taken: they stand on the other side, or nowhere', () => {
    const wall = (point, half) => point[0] + half < 1;
    const visitor = {at: [0, 0, 0], way: 0};
    assert.ok(besideVisitor(visitor, {at: [1, 0, 1], half: 0.5}, wall)[0] < 0.5);
    assert.equal(besideVisitor(visitor, {at: [1, 0, 1], half: 0.5}, () => false), null);
});

test('with less movement nobody walks: they are there once the visitor stands', () => {
    const w = walk({calm: true});
    w.run(1);
    const before = w.who.at.slice();
    w.run(4, 0, -2);
    assert.deepEqual(w.who.at, before);
    w.run(1.5);
    assert.equal(w.log.fastest, 0);
    assert.ok(flat(w.visitor.at, w.who.at) < 2.5);
});

test('they wait where the visitor gets on a ride, and come after it', () => {
    const w = walk({sees: () => false});
    w.run(1);
    const before = w.who.at.slice();
    w.visitor.onfoot = false;
    w.run(5, 0, -4);
    assert.deepEqual(w.who.at, before);
    w.visitor.onfoot = true;
    w.run(3);
    assert.ok(flat(w.visitor.at, w.who.at) < 2.5);
});
