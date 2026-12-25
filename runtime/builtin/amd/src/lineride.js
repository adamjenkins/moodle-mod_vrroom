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
 * Rides along a line: a boat, a whale, a cart, a basket or a lift of the room that goes from stop to stop along a line of points
 * (an item's line; linecourse.js reckons its way) and carries one visitor. It goes when somebody gets on, when a rule sends it, or
 * by its timetable. One gets on and off at its stops only, and the view stays the visitor's: only the place moves. For
 * whoever asks for less movement nothing glides, a fade goes from stop to stop, unless they choose to ride all the same. A thing
 * that stands at a stop as its gate is there while the ride is away.
 *
 * The visitor is a passenger of the controls (controls.js mount()). Where a ride is follows from the time alone, so that a slow
 * computer arrives when a fast one does.
 *
 * @module     vrroomruntime_builtin/lineride
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createCourse, REST} from 'vrroomruntime_builtin/linecourse';
import {createLineCopies} from 'vrroomruntime_builtin/linecopies';
import {eventId} from 'vrroomruntime_builtin/exhibit';
import {SEATED_EYE} from 'vrroomruntime_builtin/seats';

/**
 * Reach: from so near (m) one gets on; call: so near a stop one calls it there; worn: the fastest (m/s) with a headset on, and by
 * a timetable, which is the same for everybody; turn: how fast the thing turns to its way (radians a second); settle: how long
 * (ms) the eyes take to the seat, and the ride waits before it goes.
 */
export const LINE = Object.freeze({reach: 3, call: 4, worn: 2, turn: 0.8, settle: 900});

/** The rider's eyes over the thing's place (m), where it does not say. */
export const SEAT = [0, 1.2, 0];

/** From this eye height on (m, over the thing's place) one stands in it: a seat for sitting is 0.6 m high at most. */
const STANDS = 1.4;

/** Height of the eyes over the feet (m), as controls.js takes it back off. */
const EYE = 1.6;

/** Where to stand beside a stop that names no place: so far off (m), all round. */
const BESIDE = [1.5, 2.2, 3, 4];

const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const wrapped = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * What a ride's stop is called in tasks and rules (as room_lines::event_ids()).
 *
 * @param {string} itemid The thing's id.
 * @param {string} what 'at' (arrived there) or 'left' (set off from there).
 * @param {string} stop The stop's id.
 * @returns {string}
 */
export const stopEvent = (itemid, what, stop) => eventId(itemid, what, stop);

/**
 * The rides of a room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {controls, items() → the room's items, objectOf(id) → its three.js object or null, isThere(id) → whether no
 *     rule hides it, record(id) (it was used, or an event of it) → the status, locked(id) (say so), now() (ms), clock() (s, the
 *     same for everybody), reduced(), isWorn() (a headset), fade(move) → whether it began, changed() (what stands in the way is
 *     another now), carried(on) (the picture moves with somebody in it), bar(on, choice) (the button that gets off; choice: whether
 *     somebody who asks for less movement rides all the same, null for everybody else), ask() → Promise of that choice, in a
 *     headset, null when unanswered}
 * @returns {Object} {load(), leave(), update(), click(id), enter(), getOff(), choose(along), send(id, stop), gates() → the ids
 *     of the gates that are open, moves(id), other(id, head) and seatOf(id, head) (somebody else of a live room),
 *     riding() → {id} or null,
 *     stands(), dispose()}
 */
export const createLineRides = (THREE, env) => {
    let lines = [];
    // Who rides: {line, from (the stop they got on at), since, eye (where their eyes were)}.
    let rider = null;
    let told = {bar: false, carried: false, choice: null};
    // Whether somebody who asks for less movement has chosen to ride all the same.
    let along = false;
    const isCalm = () => env.reduced() && !along;
    const up = new THREE.Vector3(0, 1, 0);
    // What others of a live room ride in, shown under them.
    const copies = createLineCopies(THREE, {objectOf: env.objectOf, now: env.now, seatOf: (line) => line.item.line.seat || SEAT,
        sits: (line, at, yaw) => seatOn(line, at, yaw), turn: LINE.turn});

    /**
     * The seat of a ride one sits in: with the eyes as low as on a chair. In a lift, with them higher, one stands.
     *
     * @param {Object} line One of lines.
     * @param {number[]} at Where it is.
     * @param {number} yaw Which way it looks (radians).
     * @returns {Object|null} {position (the seat's top), yaw (radians, 0 looks along -Z), ground}
     */
    const seatOn = (line, at, yaw) => {
        const seat = line.item.line.seat || SEAT;
        if (seat[1] >= STANDS) {
            return null;
        }
        const over = new THREE.Vector3(...seat).applyAxisAngle(up, yaw);
        return {position: [at[0] + over.x, at[1] + over.y - SEATED_EYE, at[2] + over.z], yaw: yaw + Math.PI, ground: at[1]};
    };

    const lineOf = (id) => lines.find((line) => line.item.id === id) || null;
    const isAlways = (line) => line.item.line.starts === 'always';
    const isAway = (line) => !!line.leg || !!line.fading;
    const isGone = (line) => !env.isThere(line.item.id) || !env.objectOf(line.item.id);
    const say = (line, what, stop) => {
        if (rider && rider.line === line && line.course.stops[stop].id) {
            env.record(stopEvent(line.item.id, what, line.course.stops[stop].id));
        }
    };

    /**
     * Where one stands beside a stop.
     *
     * @param {Object} line
     * @param {number} stop
     * @returns {number[]} [x, y, z]
     */
    const standsAt = (line, stop) => {
        const {at, off} = line.course.stops[stop];
        if (off) {
            return off;
        }
        const ring = BESIDE.flatMap((r) => Array.from({length: 12}, (_, i) => [at[0] + Math.sin(i * Math.PI / 6) * r, at[1],
            at[2] + Math.cos(i * Math.PI / 6) * r]));
        return ring.find((spot) => env.controls.canStand(spot)) || at;
    };

    const tell = () => {
        const now = {bar: !!rider && !isAway(rider.line), carried: !!rider && !!rider.line.leg && !isCalm()};
        now.choice = now.bar && env.reduced() ? along : null;
        if (now.bar !== told.bar || now.choice !== told.choice) {
            env.bar(now.bar, now.choice);
        }
        if (now.carried !== told.carried) {
            env.carried(now.carried);
        }
        told = now;
    };

    /**
     * The rider stands beside the stop the ride is at, or was at last, on their own feet.
     */
    const setDown = () => {
        const {line} = rider;
        const spot = standsAt(line, line.stop);
        rider = null;
        line.goes = null;
        env.controls.unmount(spot);
        tell();
    };

    const arrive = (line, to) => {
        line.stop = to;
        line.leg = null;
        line.fading = null;
        env.changed();
        say(line, 'at', to);
        if (line.sent !== null) {
            const sent = line.sent;
            line.sent = null;
            depart(line, sent);
            return;
        }
        if (!rider || rider.line !== line || line.item.line.starts !== 'on') {
            return;
        }
        const next = line.course.next(to, line.way);
        if (!next || (line.course.round ? to === rider.from : next.way !== line.way)) {
            setDown();
        } else {
            line.goes = {to: next.to, way: next.way, when: env.now() + REST * 1000};
        }
    };

    /**
     * It sets off to a stop.
     *
     * @param {Object} line
     * @param {number} to
     */
    function depart(line, to) {
        line.goes = null;
        if (to === line.stop) {
            return;
        }
        say(line, 'left', line.stop);
        if (!isAlways(line) && env.isWorn() !== line.isWorn) {
            line.isWorn = env.isWorn();
            line.course = createCourse(line.item.line, line.isWorn ? LINE.worn : Infinity);
        }
        if (isCalm()) {
            line.fading = {to: to, began: false};
        } else {
            line.leg = {from: line.stop, to: to, since: env.now()};
        }
        env.changed();
    }

    // With less movement: there at once, seen by whoever rides in a fade.
    const fadeOver = (line) => {
        const {fading} = line;
        const move = () => {
            if (line.fading === fading) {
                arrive(line, fading.to);
                draw(line, 0);
            }
        };
        if (!rider || rider.line !== line) {
            move();
        } else if (!fading.began) {
            fading.began = env.fade(move);
        }
    };

    const byTimetable = (line) => {
        const now = line.course.when(env.clock());
        if (now.stop !== undefined) {
            if (line.stop !== now.stop || line.leg) {
                if (isCalm() && line.stop !== now.stop) {
                    line.fading = line.fading || {to: now.stop, began: false};
                } else {
                    arrive(line, now.stop);
                }
            }
            return;
        }
        if (!line.leg && !line.fading) {
            line.stop = now.from;
            say(line, 'left', now.from);
            line.leg = {from: now.from, to: now.to, since: 0};
            env.changed();
        } else if (line.leg && line.leg.from !== now.from) {
            // A page that slept: it is on another leg by now.
            arrive(line, now.from);
            return;
        }
        if (line.leg) {
            line.leg.seconds = now.seconds;
        }
    };

    /**
     * Where it is now.
     *
     * @param {Object} line
     */
    const step = (line) => {
        if (isAlways(line)) {
            byTimetable(line);
        } else if (line.leg) {
            line.leg.seconds = (env.now() - line.leg.since) / 1000;
            if (line.leg.seconds >= line.course.legs(line.leg.from, line.leg.to)) {
                arrive(line, line.leg.to);
            }
        } else if (line.goes && !line.fading && env.now() >= line.goes.when) {
            line.way = line.goes.way;
            depart(line, line.goes.to);
        }
        if (line.fading) {
            fadeOver(line);
        }
    };

    /**
     * Put the thing there, turned to its way.
     *
     * @param {Object} line
     * @param {number} seconds Since it was last drawn.
     */
    function draw(line, seconds) {
        const {course, leg, item} = line;
        const now = leg && !isCalm() ? course.place(leg.from, leg.to, leg.seconds || 0) : null;
        line.at = now ? now.at : course.stops[line.stop].at;
        if (item.line.faces !== false) {
            if (now && Math.hypot(now.ahead[0], now.ahead[2]) > 0.1) {
                line.want = Math.atan2(now.ahead[0], now.ahead[2]);
            }
            const most = isCalm() ? Math.PI : LINE.turn * seconds;
            line.yaw = wrapped(line.yaw + Math.max(-most, Math.min(most, wrapped(line.want - line.yaw))));
        }
        const object = env.objectOf(item.id);
        if (object) {
            line.own = line.own || object.quaternion.clone();
            object.position.set(...line.at);
            object.quaternion.setFromAxisAngle(up, line.yaw).multiply(line.own);
            object.updateMatrixWorld(true);
        }
    }

    // Once a frame, whoever asks first: the controls for the rider's eyes, or the viewer.
    const advance = () => {
        const now = env.now();
        const seconds = lines.last === undefined ? 0 : Math.min(0.25, Math.max(0, (now - lines.last) / 1000));
        lines.last = now;
        lines.forEach((line) => {
            step(line);
            draw(line, seconds);
        });
        if (rider && isGone(rider.line)) {
            // It cannot go on: nobody is left hanging.
            setDown();
        }
        tell();
    };

    const passenger = {
        passenger: true,
        drive() {
            advance();
            if (!rider) {
                return null;
            }
            const {line} = rider;
            const seat = new THREE.Vector3(...(line.item.line.seat || SEAT)).applyAxisAngle(up, line.yaw)
                .add(new THREE.Vector3(...line.at));
            const t = env.reduced() ? 1 : Math.min(1, (env.now() - rider.since) / LINE.settle);
            return {eye: rider.eye.clone().lerp(seat, t * t * (3 - 2 * t)), turned: 0};
        },
        onLeave() {
            // A teleport, a seat, another ride: the visitor is somewhere else now. It goes on empty to its stop.
            if (rider) {
                rider.line.goes = null;
                rider = null;
                tell();
            }
        },
        onFloor: () => false,
    };

    /**
     * In a headset there is no bar to choose in: asked, and the ride waits for the answer.
     *
     * @param {Object} who The rider.
     */
    const askHow = (who) => {
        const {goes} = who.line;
        if (goes) {
            goes.when = Infinity;
        }
        Promise.resolve(env.ask()).catch(() => null).then((yes) => {
            along = yes === true;
            if (goes && who === rider) {
                goes.when = env.now();
            }
            return tell();
        }).catch(() => null);
    };

    const board = (line) => {
        const {starts} = line.item.line;
        const next = starts === 'rule' || isAlways(line) ? null : line.course.next(line.stop, line.way);
        if (!next && starts !== 'rule' && !isAlways(line)) {
            // It went once, and is there.
            return false;
        }
        const status = env.record(line.item.id);
        if (status === 'locked') {
            env.locked(line.item.id);
            return true;
        }
        if (status === 'closed') {
            return true;
        }
        const feet = env.controls.getPosition();
        rider = {line: line, from: line.stop, since: env.now(), eye: new THREE.Vector3(feet[0], feet[1] + EYE, feet[2])};
        if (!env.controls.mount(passenger)) {
            rider = null;
            return true;
        }
        if (next) {
            // Whoever may choose how to go has the time for it.
            line.goes = {to: next.to, way: next.way, when: env.now() + (isCalm() ? REST * 1000 : LINE.settle)};
        }
        if (env.reduced() && env.isWorn()) {
            askHow(rider);
        }
        tell();
        return true;
    };

    // The stop the visitor stands at, or -1.
    const stopHere = (line) => {
        const feet = env.controls.getPosition();
        const all = line.course.stops.map((stop) => Math.min(far(stop.at, feet), stop.off ? far(stop.off, feet) : Infinity));
        const least = Math.min(...all);
        return least <= LINE.call ? all.indexOf(least) : -1;
    };

    const isNear = (line) => {
        const object = env.objectOf(line.item.id);
        const feet = env.controls.getPosition();
        return !!object && new THREE.Box3().setFromObject(object)
            .distanceToPoint(new THREE.Vector3(feet[0], feet[1] + EYE, feet[2])) <= LINE.reach;
    };

    /**
     * Get on, or call it to the stop one stands at.
     *
     * @param {Object} line
     * @returns {boolean} Whether anything came of it
     */
    const use = (line) => {
        if (isGone(line)) {
            return false;
        }
        if (isAway(line)) {
            // On its way: it comes, or it does not.
            return true;
        }
        if (isNear(line)) {
            return board(line);
        }
        const here = stopHere(line);
        if (line.item.line.starts !== 'on' || here < 0 || here === line.stop) {
            return false;
        }
        depart(line, here);
        return true;
    };

    const drop = () => {
        if (rider) {
            rider = null;
            env.controls.unmount(null);
        }
        lines = [];
        copies.clear();
        tell();
    };

    return {
        /** Take this room's rides: each at its first stop. Whoever rides in a room that is changed stands at the last stop. */
        load() {
            if (rider) {
                setDown();
            }
            copies.clear();
            lines = env.items().filter((item) => item && item.kind === 'model' && item.line && Array.isArray(item.line.points)
                && item.line.points.length > 1).map((item) => {
                const most = env.isWorn() || item.line.starts === 'always' ? LINE.worn : Infinity;
                const course = createCourse(item.line, most);
                const next = course.next(0, 1);
                const {ahead} = next ? course.place(0, next.to, 0) : {ahead: [0, 0, 1]};
                const yaw = item.line.faces === false ? 0 : Math.atan2(ahead[0], ahead[2]);
                return {item: item, course: course, stop: 0, way: 1, leg: null, fading: null, goes: null, sent: null,
                    isWorn: env.isWorn(), yaw: yaw, want: yaw, at: course.stops[0].at, own: null};
            });
            lines.forEach((line) => {
                step(line);
                draw(line, 0);
            });
            env.changed();
        },

        /** The visitor leaves the room. */
        leave: drop,

        /** Each frame. */
        update() {
            if (lines.length) {
                advance();
                copies.update();
            }
        },

        /**
         * Somebody else of a live room, each frame they are drawn: one who rides has what they ride in under them, since here
         * the thing itself may stand at a stop (everybody rides for themselves). One in the same place as the visitor's own, or
         * as another's, is shown beside it.
         *
         * @param {string} id Who.
         * @param {number[]} head Where their head is.
         * @returns {number[]|null} [dx, 0, dz]: so far from there they are shown.
         */
        other(id, head) {
            const shared = lines.filter((line) => !isAlways(line) && !isGone(line));
            return shared.length ? copies.see(id, head, shared.map((line) => ({line: line, stands: !isAway(line),
                ridden: !!rider && rider.line === line}))) : null;
        },

        /**
         * The seat somebody else of a live room rides on, after other() was asked for them.
         *
         * @param {string} id Who.
         * @param {number[]} head Where their head is.
         * @returns {Object|null} {position, yaw, ground} (seatOn()); null: they do not ride, or stand
         */
        seatOf(id, head) {
            const own = copies.seatOf(id);
            if (own) {
                return own;
            }
            // One that goes by a timetable is there for everybody: whoever has their eyes at its seat.
            const line = lines.filter((one) => isAlways(one) && !isGone(one)).find((one) => {
                const over = new THREE.Vector3(...(one.item.line.seat || SEAT)).applyAxisAngle(up, one.yaw);
                return Math.hypot(head[0] - one.at[0] - over.x, head[1] - one.at[1] - over.y, head[2] - one.at[2] - over.z) < 0.3;
            });
            return line ? seatOn(line, line.at, line.yaw) : null;
        },

        /**
         * A click on a thing of the room.
         *
         * @param {string} id
         * @returns {boolean} Whether it was for a ride.
         */
        click(id) {
            const line = lineOf(id) || lines.find((one) => one.course.stops.some((stop) => stop.gate === id));
            if (!line) {
                return false;
            }
            if (rider) {
                return rider.line === line && (this.getOff() || true);
            }
            return use(line);
        },

        /**
         * Enter, with nothing else to use: off the ride one is on, or onto the one beside one, or it is called.
         *
         * @returns {boolean}
         */
        enter() {
            if (rider) {
                this.getOff();
                return true;
            }
            const line = lines.find((one) => !isGone(one) && isNear(one)) || lines.find((one) => stopHere(one) >= 0);
            return !!line && use(line);
        },

        /**
         * Get off: at a stop only.
         *
         * @returns {boolean} Whether one stands beside it now.
         */
        getOff() {
            if (!rider || isAway(rider.line)) {
                return false;
            }
            setDown();
            return true;
        },

        /**
         * Somebody who asks for less movement chooses: ride along, or a fade from stop to stop.
         *
         * @param {boolean} on Whether to ride along.
         */
        choose(on) {
            along = on;
            tell();
        },

        /**
         * A rule sends it to a stop. One under way goes there after the stop it is going to.
         *
         * @param {string} id The thing's id.
         * @param {string} stop The stop's id.
         */
        send(id, stop) {
            const line = lineOf(id);
            const to = line ? line.course.stops.findIndex((one) => one.id === stop) : -1;
            if (to < 0 || isAlways(line)) {
                return;
            }
            if (isAway(line)) {
                line.sent = to;
            } else {
                depart(line, to);
            }
        },

        // The gates of the stops where the ride is now.
        gates: () => lines.filter((line) => !isAway(line) && !isGone(line))
            .map((line) => line.course.stops[line.stop].gate).filter(Boolean),

        // Whether it is under way: nobody's wall.
        moves: (id) => {
            const line = lineOf(id);
            return !!line && isAway(line);
        },

        riding: () => (rider ? {id: rider.line.item.id} : null),

        // Where whoever rides would stand if the room stopped now: at the last stop, never over the water.
        stands: () => (rider ? standsAt(rider.line, rider.line.stop).slice() : null),

        dispose: drop,
    };
};
