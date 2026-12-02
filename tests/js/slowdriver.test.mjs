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
 * Slow browsers and the shared driver: two browsers in one room for 60 s, each with its own frame times, the slow meter
 * and the driver rule of live/driver as the viewer, controller and worldsync use them (a driver's messages reach the
 * other 50 ms later; a driver turning slow says aw once, with the other there).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseDriver, createSlowMeter, SLOW_DWELL, STALE} from '../../runtime/builtin/amd/src/live/driver.js';

/**
 * A repeatable random number source.
 *
 * @param {number} seed
 * @returns {Function} () => [0, 1)
 */
const random = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};

/**
 * Run two browsers for a while.
 *
 * @param {Function} frameA Frame time (ms) of browser a, the lower id.
 * @param {Function} frameB Frame time (ms) of browser b.
 * @param {number} ms How long.
 * @returns {Object[]} Each 10 ms: {t, drivers: the ids that drive}.
 */
const simulate = (frameA, frameB, ms) => {
    const LATENCY = 50;
    const make = (id, frame) => ({id, frame, meter: createSlowMeter(), slowsince: 0, drovescene: false, next: 0,
        actorsat: 0, drives: false});
    const a = make('a', frameA);
    const b = make('b', frameB);
    const other = (x) => (x === a ? b : a);
    const queue = [];
    const out = [];
    for (let t = 0; t <= ms; t += 10) {
        // Messages arriving now.
        for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].at <= t) {
                const m = queue.splice(i, 1)[0];
                m.to.actorsat = m.aw ? 0 : m.sent;
            }
        }
        for (const x of [a, b]) {
            if (t < x.next) {
                continue;
            }
            const dt = x.frame();
            x.next = t + dt;
            const wasslow = x.meter.slow();
            const slow = x.meter.sample(dt, t);
            if (slow !== wasslow) {
                x.slowsince = slow ? t : 0;
                if (slow && x.drives) {
                    queue.push({to: other(x), aw: true, at: t + LATENCY});
                }
            }
            const driver = chooseDriver({self: x.id, hidden: false, backat: 0, now: t, joinedat: -10000,
                peers: [{peerid: other(x).id, actorsat: x.actorsat}], slowsince: x.slowsince, driving: x.drives});
            x.drives = driver === x.id;
            if (x.drives) {
                queue.push({to: other(x), sent: t, at: t + LATENCY});
            }
        }
        out.push({t, drivers: [a, b].filter((x) => x.drives).map((x) => x.id)});
    }
    return out;
};

test('two browsers both at 167-233 ms a frame: one driver throughout 60 s, never none, never both', () => {
    const ra = random(7);
    const rb = random(11);
    const log = simulate(() => 167 + ra() * 66, () => 167 + rb() * 66, 60000);
    const settled = log.filter((x) => x.t >= 500);
    assert.equal(settled.filter((x) => x.drivers.length !== 1).length, 0);
    // And no flapping: the driver changes at most once in the minute.
    const changes = settled.filter((x, i) => i && x.drivers[0] !== settled[i - 1].drivers[0]).length;
    assert.ok(changes <= 1, `${changes} changes`);
});

test('one slow (200-260 ms) and one fast: the fast one drives from when the slow one knows it is slow, throughout', () => {
    const ra = random(3);
    const log = simulate(() => 200 + ra() * 60, () => 16, 60000);
    // a, the lower id, drives until its frames have been slow for SLOW_DWELL (and the average has climbed to them).
    const from = SLOW_DWELL + 2000;
    const after = log.filter((x) => x.t >= from);
    assert.equal(after.filter((x) => x.drivers.length !== 1 || x.drivers[0] !== 'b').length, 0);
    // The hand-over: never nobody; both at most while b's first messages are on their way.
    const before = log.filter((x) => x.t >= 500 && x.t < from);
    assert.equal(before.filter((x) => x.drivers.length === 0).length, 0);
    assert.ok(before.filter((x) => x.drivers.length === 2).length * 10 <= STALE / 5);
});

test('the slow meter has hysteresis: frames about 200 ms turn it on once and it stays on; quick frames turn it off', () => {
    const r = random(5);
    const meter = createSlowMeter();
    let t = 0;
    let flips = 0;
    let was = false;
    while (t < 60000) {
        const dt = 167 + r() * 66;
        t += dt;
        const now = meter.sample(dt, t);
        flips += now !== was ? 1 : 0;
        was = now;
    }
    assert.ok(flips <= 1, `${flips} flips`);
    // Quick frames for a while: off, once.
    const off = t + SLOW_DWELL + 2000;
    while (t < off) {
        t += 16;
        meter.sample(16, t);
    }
    assert.equal(meter.slow(), false);
});
