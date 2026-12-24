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
 * Rides along a line (lineride.js): on and off at stops only, the view never turned, the same time on a slow page, a fade with
 * reduced motion, the gates, and nobody left hanging.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/lineride.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createLineRides, LINE, stopEvent} = await import('../../runtime/builtin/amd/src/lineride.js');
const {createCourse, REST} = await import('../../runtime/builtin/amd/src/linecourse.js');

const BOAT = {points: [[0, 0, 0], [0, 0, -20], [10, 0, -40]], speed: 2, goes: 'back', starts: 'on', stops: [
    {id: 'pier', at: 0, off: [2, 0, 0], gate: 'bar1'}, {id: 'rock', at: 1, off: [2, 0, -20]},
    {id: 'isle', at: 2, off: [13, 0, -40], gate: 'bar2'}]};

/**
 * A room with a boat, and a visitor beside it.
 *
 * @param {Object} line What is different about its line.
 * @param {Object} more {reduced, worn, answer (a headset's: whether to ride along)}
 * @returns {Object}
 */
const room = (line = {}, more = {}) => {
    const item = {id: 'boat', kind: 'model', line: {...BOAT, ...line}};
    const boat = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshBasicMaterial());
    const r = {time: 0, feet: [2, 0, 0], yaw: 0.7, hidden: new Set(), seen: [], log: [], mounted: null, boat, item, bar: false,
        there: true, status: 'open', fades: [], reduced: false, worn: false, ...more};
    const go = (handler) => {
        r.mounted = handler;
        return true;
    };
    r.controls = {mount: go, getPosition: () => r.feet.slice(), canStand: () => true, unmount: (point) => {
        r.mounted = null;
        if (point) {
            r.feet = point.slice();
        }
    }};
    r.rides = createLineRides(THREE, {controls: r.controls, items: () => [item], objectOf: () => (r.there ? boat : null),
        isThere: (id) => !r.hidden.has(id), record: (id) => {
            r.log.push(id);
            return r.status;
        }, locked: (id) => r.log.push(`${id} locked`), now: () => r.time, clock: () => r.time / 1000,
        reduced: () => r.reduced, isWorn: () => r.worn, fade: (move) => {
            r.fades.push(move);
            return true;
        }, changed: () => undefined, carried: (on) => {
            r.carried = on;
        }, bar: (on, choice) => {
            r.bar = on;
            r.choice = choice;
        }, ask: () => r.answer});
    // One frame, as controls.js and viewer.js make it.
    r.frame = (ms = 16) => {
        r.time += ms;
        if (r.mounted) {
            const out = r.mounted.drive({forward: 0, right: 0});
            if (out) {
                r.feet = [out.eye.x, out.eye.y - 1.6, out.eye.z];
                r.yaw += out.turned;
                r.seen.push(r.feet);
            }
        }
        r.rides.update();
    };
    r.until = (what, ms = 16, most = 300000) => {
        const end = r.time + most;
        while (!what()) {
            assert.ok(r.time < end, 'it never came to that');
            r.frame(ms);
        }
    };
    r.rides.load();
    return r;
};
const near = (a, b, by = 0.01) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${a} is not ${b}`));

test('one gets on, is carried to the last stop over the one between, and stands beside it; the view is never turned', () => {
    const r = room();
    assert.equal(r.rides.click('boat'), true);
    assert.equal(r.rides.riding().id, 'boat');
    r.until(() => !r.rides.riding());
    near(r.feet, [13, 0, -40]);
    near(r.boat.position.toArray(), [10, 0, -40]);
    assert.equal(r.yaw, 0.7);
    assert.deepEqual(r.log, ['boat', stopEvent('boat', 'left', 'pier'), stopEvent('boat', 'at', 'rock'),
        stopEvent('boat', 'left', 'rock'), stopEvent('boat', 'at', 'isle')]);
    // And back again.
    assert.equal(r.rides.enter(), true);
    r.until(() => !r.rides.riding());
    near(r.feet, [2, 0, 0]);
});

test('one gets off at stops only', () => {
    const r = room();
    r.rides.click('boat');
    assert.equal(r.bar, true, 'not gone yet');
    r.until(() => r.log.includes(stopEvent('boat', 'left', 'pier')));
    for (let i = 0; i < 100; i++) {
        r.frame(50);
        assert.equal(r.bar, false);
        assert.equal(r.rides.getOff(), false);
        r.rides.click('boat');
        r.rides.enter();
        assert.equal(r.mounted.onFloor(), false);
        assert.ok(r.rides.riding());
    }
    r.until(() => r.log.includes(stopEvent('boat', 'at', 'rock')));
    assert.equal(r.bar, true);
    assert.equal(r.rides.getOff(), true);
    near(r.feet, [2, 0, -20]);
    assert.equal(r.bar, false);
    // It stays there without them.
    r.frame(20000);
    near(r.boat.position.toArray(), [0, 0, -20]);
});

test('a slow page arrives when a fast one does, and no frame leaps', () => {
    const times = [16, 200].map((ms) => {
        const r = room();
        r.rides.click('boat');
        r.until(() => r.log.includes(stopEvent('boat', 'at', 'rock')), ms);
        if (ms === 16) {
            r.seen.slice(1).forEach((p, i) => assert.ok(Math.hypot(...p.map((v, k) => v - r.seen[i][k])) < 0.2));
        }
        return r.time;
    });
    assert.ok(Math.abs(times[0] - times[1]) <= 400, String(times));
});

test('with reduced motion nothing between two stops is ever seen', () => {
    const r = room({}, {reduced: true});
    r.rides.click('boat');
    const places = new Set();
    for (let i = 0; i < 3000 && r.rides.riding(); i++) {
        r.frame(20);
        if (r.fades.length) {
            r.fades.pop()();
        }
        places.add(r.boat.position.toArray().join(' '));
    }
    assert.equal(r.rides.riding(), null);
    assert.deepEqual([...places], ['0 0 0', '0 0 -20', '10 0 -40']);
    near(r.feet, [13, 0, -40]);
});

/**
 * Get on, and what is seen on the way to the last stop.
 *
 * @param {Object} r room().
 * @returns {Object} {places: Set of where the boat was, dark: whether the edge of the view was dark while it moved}
 */
const ridden = (r) => {
    const [places, dark] = [new Set(), new Set()];
    for (let i = 0; i < 6000 && r.rides.riding(); i++) {
        r.frame(20);
        if (r.fades.length) {
            r.fades.pop()();
        }
        places.add(r.boat.position.toArray().join(' '));
        dark.add(r.carried === true);
    }
    assert.equal(r.rides.riding(), null);
    near(r.feet, [13, 0, -40]);
    return {places, dark: dark.has(true)};
};

test('whoever asks for less movement may choose to ride all the same, with the edge of the view dark', () => {
    const r = room({}, {reduced: true});
    r.rides.click('boat');
    assert.equal(r.choice, false, 'offered, and not chosen yet');
    r.frame(2000);
    near(r.boat.position.toArray(), [0, 0, 0]);
    r.rides.choose?.(true);
    const seen = ridden(r);
    assert.ok(seen.places.size > 100, `it was seen in ${seen.places.size} places`);
    assert.ok(seen.dark);
    const most = room();
    most.rides.click('boat');
    assert.equal(most.choice, null, 'nobody else is asked');
});

test('in a headset whoever asks for less movement is asked as they get on, and it waits for the answer', async() => {
    for (const [answer, many] of [[true, true], [false, false], [null, false]]) {
        let give = null;
        const r = room({}, {reduced: true, worn: true, answer: new Promise((resolve) => {
            give = resolve;
        })});
        r.rides.click('boat');
        r.frame(60000);
        near(r.boat.position.toArray(), [0, 0, 0]);
        assert.ok(!r.fades.length, 'it waits');
        give(answer);
        await new Promise((resolve) => setImmediate(resolve));
        const seen = ridden(r);
        assert.equal(seen.places.size > 100, many);
        assert.equal(seen.dark, many);
    }
});

test('the edge of the view is not dark while a timetable ride fades from stop to stop', () => {
    const r = room({starts: 'always'}, {reduced: true});
    r.rides.click('boat');
    for (let i = 0; i < 1000; i++) {
        r.frame(20);
        if (r.fades.length) {
            r.fades.pop()();
        }
        assert.ok(!r.carried);
    }
});

test('if it cannot go on, the rider stands at the last stop: the thing gone, hidden by a rule, or the room changed', () => {
    [(r) => {
        r.there = false;
    }, (r) => r.hidden.add('boat'), (r) => r.rides.load()].forEach((what) => {
        const r = room();
        r.rides.click('boat');
        r.until(() => r.log.includes(stopEvent('boat', 'left', 'rock')));
        r.frame(3000);
        assert.ok(r.rides.riding());
        what(r);
        r.frame();
        assert.equal(r.rides.riding(), null);
        assert.equal(r.mounted, null);
        near(r.feet, [2, 0, -20]);
    });
});

test('a teleport ends the ride where it takes one, and the boat goes on to its stop', () => {
    const r = room();
    r.rides.click('boat');
    r.until(() => r.log.includes(stopEvent('boat', 'left', 'pier')));
    r.frame(1000);
    const was = r.mounted;
    r.mounted = null;
    r.feet = [50, 0, 50];
    was.onLeave('teleport');
    assert.equal(r.rides.riding(), null);
    r.frame(60000);
    near(r.feet, [50, 0, 50]);
    near(r.boat.position.toArray(), [0, 0, -20]);
    assert.ok(!r.log.includes(stopEvent('boat', 'at', 'rock')), 'nobody arrived');
});

test('from another stop it is called, by its gate too, and from nowhere it is not', () => {
    ['boat', 'bar2'].forEach((what) => {
        const r = room();
        r.feet = [13, 0, -40];
        assert.equal(r.rides.click(what), true);
        assert.equal(r.rides.riding(), null);
        r.frame(60000);
        near(r.boat.position.toArray(), [10, 0, -40]);
        assert.deepEqual(r.log, []);
    });
    const r = room();
    r.feet = [100, 0, 100];
    assert.equal(r.rides.click('boat'), false);
    assert.equal(r.rides.enter(), false);
    assert.equal(r.rides.click('chair'), false);
});

test('a gate is open only while the ride is at its stop', () => {
    const r = room();
    assert.deepEqual(r.rides.gates(), ['bar1']);
    r.rides.click('boat');
    r.until(() => r.log.includes(stopEvent('boat', 'left', 'pier')));
    assert.deepEqual(r.rides.gates(), []);
    assert.equal(r.rides.moves('boat'), true);
    r.until(() => !r.rides.riding());
    assert.deepEqual(r.rides.gates(), ['bar2']);
    r.hidden.add('boat');
    assert.deepEqual(r.rides.gates(), []);
});

test('one that waits for a rule goes when the rule sends it, and the rider stays on until they get off', () => {
    const r = room({starts: 'rule'});
    r.rides.click('boat');
    r.frame(20000);
    near(r.boat.position.toArray(), [0, 0, 0]);
    r.rides.send('boat', 'nowhere');
    r.rides.send('boat', 'isle');
    r.until(() => r.log.includes(stopEvent('boat', 'at', 'isle')));
    assert.ok(r.rides.riding());
    // Sent back on its way there, it goes there first.
    r.rides.send('boat', 'pier');
    r.rides.send('boat', 'rock');
    r.until(() => r.log.includes(stopEvent('boat', 'at', 'rock')));
    assert.ok(r.log.includes(stopEvent('boat', 'at', 'pier')));
    assert.equal(r.rides.getOff(), true);
});

test('one with a timetable is at the same place for everybody, and never faster than a headset may go', () => {
    const [a, b] = [room({starts: 'always', speed: 5}), room({starts: 'always', speed: 5})];
    a.frame(9000);
    for (let i = 0; i < 90; i++) {
        b.frame(100);
    }
    near(a.boat.position.toArray(), b.boat.position.toArray());
    assert.ok(a.boat.position.z < -1);
    a.feet = [0, 0, 0];
    assert.equal(a.rides.riding(), null);
    const c = room({starts: 'always', speed: 5});
    c.rides.click('boat');
    c.until(() => c.log.includes(stopEvent('boat', 'at', 'rock')));
    c.seen.slice(1).forEach((p, i) => assert.ok(Math.hypot(...p.map((v, k) => v - c.seen[i][k])) < 0.016 * LINE.worn + 0.06));
    assert.ok(c.time / 1000 >= REST + createCourse(c.item.line, LINE.worn).legs(0, 1) - 0.1);
    assert.ok(c.rides.riding(), 'it goes on with them until they get off');
    assert.equal(c.rides.getOff(), true);
});

test('a loop is ridden round to where one got on; one that goes once is not boarded at its end; a locked one stays put', () => {
    const r = room({goes: 'round'});
    r.rides.click('boat');
    r.until(() => !r.rides.riding());
    near(r.feet, [2, 0, 0]);
    assert.equal(r.log.filter((id) => id.includes('-at-')).length, 3);
    const once = room({goes: 'once'});
    once.rides.click('boat');
    once.until(() => !once.rides.riding());
    near(once.feet, [13, 0, -40]);
    assert.equal(once.rides.click('boat'), false);
    const locked = room({}, {status: 'locked'});
    assert.equal(locked.rides.click('boat'), true);
    assert.equal(locked.rides.riding(), null);
    assert.deepEqual(locked.log, ['boat', 'boat locked']);
});

test('a stop that says nothing of where one stands has a free place beside it', () => {
    const r = room({stops: []});
    r.controls.canStand = (p) => p[0] > 2;
    r.rides.click('boat');
    r.until(() => !r.rides.riding());
    assert.ok(r.feet[0] > 2 && Math.hypot(r.feet[0] - 10, r.feet[2] + 40) < 5, String(r.feet));
});

test('it turns to its way and keeps its own turn; a lift keeps its facing', () => {
    const front = (r) => new THREE.Vector3(0, 0, 1).applyQuaternion(r.boat.quaternion);
    const r = room();
    near(front(r).toArray(), [0, 0, -1]);
    r.rides.click('boat');
    r.until(() => r.log.includes(stopEvent('boat', 'left', 'rock')));
    r.frame(200);
    for (let i = 0; i < 400; i++) {
        r.frame();
    }
    near(front(r).toArray(), [0.447, 0, -0.894], 0.05);
    const lift = room({points: [[0, 0, 0], [0, 6, 0]], stops: [], faces: false});
    near(front(lift).toArray(), [0, 0, 1]);
    lift.rides.click('boat');
    lift.frame(3000);
    lift.frame(1000);
    near(front(lift).toArray(), [0, 0, 1]);
    assert.ok(lift.boat.position.y > 0);
});

/**
 * A room with a boat, and somebody else of a live room, whose head is told each frame as live/avatars-lazy.js does.
 *
 * @param {Object} line What is different about its line.
 * @returns {Object} The room, with other(id, head) and frames(ms, heads).
 */
const shared = (line = {}) => {
    const r = room(line);
    r.root = new THREE.Group();
    r.boat.userData.record = {round: r.boat.userData};
    r.boat.userData.record.self = r.boat.userData.record;
    r.root.add(r.boat);
    r.copies = () => r.root.children.filter((o) => o !== r.boat);
    // heads: () => {id: [x, y, z] of a head}, asked each frame.
    r.frames = (ms, heads) => {
        const end = r.time + ms;
        while (r.time < end) {
            r.frame(33);
            r.shift = Object.fromEntries(Object.entries(heads()).map(([id, head]) => [id, r.rides.other(id, head)]));
        }
    };
    return r;
};
// Where a rider's head is, so long after their own boat set off from the pier.
const headAt = (seconds) => {
    const {at} = createCourse(BOAT).place(0, 1, Math.max(0, seconds));
    return [at[0], at[1] + 1.2, at[2]];
};

test('a boat goes along under somebody else who rides, while the own one stays at the pier', () => {
    const r = shared();
    const start = r.time;
    const ana = () => ({ana: headAt((r.time - start) / 1000 - 1)});
    r.frames(900, ana);
    assert.equal(r.copies().length, 0, 'they sit in the one that is there');
    r.frames(6000, ana);
    assert.equal(r.copies().length, 1);
    const head = headAt((r.time - start) / 1000 - 1);
    near(r.copies()[0].position.toArray(), [head[0], head[1] - 1.2, head[2]], 0.05);
    assert.ok(r.copies()[0].position.z < -4);
    near(r.boat.position.toArray(), [0, 0, 0]);
    // Nobody clicks it, and nothing of the room hangs on it.
    const ray = new THREE.Raycaster(new THREE.Vector3(head[0], 5, head[2]), new THREE.Vector3(0, -1, 0));
    assert.equal(ray.intersectObject(r.copies()[0], true).length, 0);
});

test('the boat fades with whoever gets off, and is gone at once with a lost connection', () => {
    const r = shared();
    const start = r.time;
    const ana = () => ({ana: headAt((r.time - start) / 1000 - 1)});
    r.frames(6000, ana);
    const shared1 = r.boat.material;
    r.frames(700, () => ({ana: [2, 1.6, -20]}));
    assert.equal(r.copies().length, 1, 'still fading');
    assert.ok(r.copies()[0].material.opacity < 1);
    assert.equal(shared1.opacity, 1, 'the own one does not fade');
    r.frames(1000, () => ({ana: [2, 1.6, -20]}));
    assert.equal(r.copies().length, 0);
    const again = r.time;
    r.frames(6000, () => ({ana: headAt((r.time - again) / 1000 - 1)}));
    assert.equal(r.copies().length, 1);
    r.frames(66, () => ({}));
    assert.equal(r.copies().length, 0);
});

test('nobody who walks or stands there gets a boat', () => {
    const r = shared();
    r.frames(3000, () => ({ben: [0, 1.6, -10]}));
    assert.equal(r.copies().length, 0, 'standing on the line');
    const start = r.time;
    r.frames(4000, () => ({ben: [-3 + 1.4 * (r.time - start) / 1000, 1.2, -10]}));
    assert.equal(r.copies().length, 0, 'a small person crossing it');
});

test('two in the same boat: the other sits in one beside it', () => {
    const r = shared();
    assert.equal(r.rides.click('boat'), true);
    const start = r.time;
    r.frames(4000, () => ({ana: headAt((r.time - start) / 1000 - 0.9)}));
    assert.equal(r.copies().length, 1);
    const [copy] = r.copies();
    const by = Math.hypot(copy.position.x - r.boat.position.x, copy.position.z - r.boat.position.z);
    assert.ok(by > 1, `${by} m from the own one`);
    near([r.shift.ana[0], r.shift.ana[2]], [copy.position.x - r.boat.position.x, copy.position.z - r.boat.position.z], 0.1);
});

test('somebody else sits in the boat they ride in, along with it, and stands in a lift and after getting off', () => {
    const r = shared();
    const start = r.time;
    const seat = (head) => r.rides.seatOf('ana', head);
    const ana = () => ({ana: headAt((r.time - start) / 1000 - 1)});
    r.frames(6000, ana);
    const on = seat(ana().ana);
    const [boat] = r.copies();
    near(on.position, [boat.position.x, boat.position.y + 0.4, boat.position.z], 0.05);
    near([on.ground], [boat.position.y], 0.01);
    // An avatar looks along -Z where a thing's front is +Z.
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(boat.quaternion);
    const looks = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), on.yaw);
    assert.ok(front.dot(looks) > 0.99);
    r.frames(33, () => ({ana: [2, 1.6, -20]}));
    assert.equal(seat([2, 1.6, -20]), null, 'they got off');
    const lift = shared({seat: [0, 1.6, 0]});
    const from = lift.time;
    const high = () => headAt((lift.time - from) / 1000 - 1).map((v, i) => v + (i === 1 ? 0.4 : 0));
    lift.frames(6000, () => ({ana: high()}));
    assert.equal(lift.copies().length, 1);
    assert.equal(lift.rides.seatOf('ana', high()), null, 'they stand');
});

test('somebody else sits in one that goes by a timetable, and whoever stands beside it stands', () => {
    const r = shared({starts: 'always'});
    const head = () => [r.boat.position.x, r.boat.position.y + 1.2, r.boat.position.z];
    r.frames(9000, () => ({ana: head()}));
    near(r.rides.seatOf('ana', head()).position, [r.boat.position.x, r.boat.position.y + 0.4, r.boat.position.z], 0.05);
    assert.equal(r.rides.seatOf('ben', [head()[0] + 1, 1.6, head()[2]]), null);
});

test('one by a timetable is the same for all: no other is made, and a room left has none', () => {
    const r = shared({starts: 'always'});
    r.frames(12000, () => ({ana: [r.boat.position.x, 1.2, r.boat.position.z]}));
    assert.equal(r.copies().length, 0);
    const s = shared();
    const start = s.time;
    s.frames(6000, () => ({ana: headAt((s.time - start) / 1000 - 1)}));
    assert.equal(s.copies().length, 1);
    s.rides.leave();
    assert.equal(s.copies().length, 0);
});
