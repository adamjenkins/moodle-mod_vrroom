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
 * Carried behind a guide (tour.js): the visitor's eyes go along the way the guide went, BEHIND it, to a viewing place at each
 * stop. Kept by distance along that way, so that a slow computer is not left behind, and never leaping. They look and turn
 * as they like; until they do, the view eases along the way and to what is shown. With reduced motion nothing glides: a fade to
 * each stop.
 *
 * It is a passenger of the controls (controls.js mount()): they hand over the visitor's own push, which steps off when the tour
 * lets them.
 *
 * @module     vrroomruntime_builtin/tourride
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {tourPlaces} from 'vrroomruntime_builtin/tourplaces';

/**
 * How it goes. behind: how far along the way behind the guide (m); most: the fastest it goes (m/s; runs: behind a guide who
 * runs, a little faster than she, so that it never drops back and catches up in jerks), and hurry when it is
 * more than far (m) behind that; push: how long (s) a push of the keys or the stick must last to step off; turn: how
 * fast the view eases round, never faster than spin (radians a second; runturn, runspin: behind a guide who runs, or she
 * would be out of the view); before: how far (m) before a place closed to the visitor they are let down.
 */
export const RIDE = Object.freeze({behind: 2, most: 3, runs: 4, far: 4, hurry: 6, push: 0.3, turn: 1.8, spin: 0.9,
    runturn: 3, runspin: 1.5, before: 0.5});

// So many places more are looked for, for one whose own is closed to them.
const ELSEWHERE = 6;

/**
 * The visitor stands where they are, and looks round as they like (tourgreet.js): a passenger of the controls who goes nowhere.
 *
 * @param {Object} controls The walker (controls.js).
 * @param {Function} vector (x, y, z) → a THREE.Vector3
 * @returns {Object} {hold(on), on() → whether they stand so}
 */
export const createStand = (controls, vector) => {
    let on = false;
    const passenger = {
        passenger: true,
        drive() {
            const [x, y, z] = controls.getPosition();
            return {eye: vector(x, y + EYE, z), turned: 0};
        },
        onLeave() {
            on = false;
        },
        onFloor: () => false,
    };
    return {
        hold(wanted) {
            if (wanted && !on) {
                on = controls.mount(passenger);
            } else if (!wanted && on) {
                on = false;
                controls.unmount(null);
            }
        },
        on: () => on,
    };
};

/** The most of one frame's time that counts (s). */
const FRAME = 0.1;

/** How long (ms) a way to the guide is asked for before a fade. */
const SEEK = 3000;

/** How long the search for viewing places may take of a frame: so many ms, or this share of a slow page's long one. */
const BUDGET = 3;
const BUDGET_SHARE = 0.1;

/** Height of the eyes over the floor (m), as controls.js takes it back off. */
const EYE = 1.6;

/** How much of the way before and after a point is evened out into it (m): corners are rounded. */
const SMOOTH = 0.35;

/** A look that has changed by more than this (radians) without the ride is the visitor's. */
const TOUCHED = 0.02;

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * A way that grows at its end: [x, y, z] points, and where one is after so many metres.
 *
 * @param {number[][]} points The first ones.
 * @returns {Object} {add(point), length(), at(metres)}
 */
export const createRail = (points) => {
    const rail = points.map((p) => p.slice());
    const marks = [0];
    rail.slice(1).forEach((p, i) => marks.push(marks[i] + far(rail[i], p)));
    const length = () => marks[marks.length - 1];
    const at = (metres) => {
        const m = Math.max(0, Math.min(length(), metres));
        let i = marks.length - 1;
        while (i > 0 && marks[i - 1] >= m) {
            i--;
        }
        if (i === 0) {
            return rail[0].slice();
        }
        const t = (m - marks[i - 1]) / ((marks[i] - marks[i - 1]) || 1);
        return rail[i - 1].map((v, axis) => v + (rail[i][axis] - v) * t);
    };
    return {
        add(point) {
            const step = far(rail[rail.length - 1], point);
            if (step > 0.05) {
                marks.push(length() + step);
                rail.push(point.slice());
            }
        },
        length: length,
        at: at,
        // The same, with the corners rounded.
        smooth(metres) {
            const some = [-1, -0.5, 0, 0.5, 1].map((k) => at(metres + k * Math.min(SMOOTH, metres, length() - metres)));
            return [0, 1, 2].map((axis) => some.reduce((sum, p) => sum + p[axis], 0) / some.length);
        },
    };
};

/**
 * The shorter way round from one angle to another.
 *
 * @param {number} from Radians.
 * @param {number} to Radians.
 * @returns {number}
 */
const turnTo = (from, to) => ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;

/**
 * The look from one point to another.
 *
 * @param {number[]} from [x, y, z]
 * @param {number[]} to [x, y, z]
 * @returns {number} Radians, as controls.js: 0 looks along -Z.
 */
const lookTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));

/**
 * How something is shown: the guide beside it, the visitor before it, neither in the other's way (m, degrees): the visitor's
 * distance, tried in this order; how far off and how far round to one side the guide stands.
 */
const SHOW = Object.freeze({view: [2.3, 1.9, 2.8, 1.5], beside: [1.5, 1.8, 1.25], round: [50, 62, 40, 75]});

/**
 * Look for where a guide and a visitor stand to look at a thing, a step of the search at a time: every spot tried costs a
 * dozen looks through the room.
 *
 * @param {number[]} shows The thing.
 * @param {number[]} from Where the guide comes from.
 * @param {Object} room As createShowing().
 * @param {number} near How far before it (m) the look at it ends: a picture is seen from its front only when that is little,
 *     and a statue, whose own body is in the way, when it is more.
 * @yields {undefined}
 * @returns {Object|null} As createShowing() of().
 */
const search = function* (shows, from, room, near) {
    const seen = (angle, radius) => {
        const x = shows[0] + Math.sin(angle) * radius;
        const z = shows[2] + Math.cos(angle) * radius;
        const y = room.floor(x, z, shows[1] - EYE);
        if (y === null || y === undefined || Math.abs(shows[1] - EYE - y) > 1.5) {
            return null;
        }
        const front = [shows[0] + Math.sin(angle) * near, Math.max(shows[1], y + 1.2), shows[2] + Math.cos(angle) * near];
        return room.sight([x, y + EYE, z], front) ? [x, y, z] : null;
    };
    const open = [];
    for (let i = 0; i < 16; i++) {
        if (seen(i * Math.PI / 8, 1.7)) {
            open.push(i * Math.PI / 8);
        }
        yield;
    }
    if (!open.length) {
        return null;
    }
    const mean = [0, 1].map((axis) => open.reduce((sum, a) => sum + (axis ? Math.cos(a) : Math.sin(a)), 0) / open.length);
    // Open all round (a statue): from the side the guide comes from.
    const way = Math.hypot(...mean) > 0.25 ? Math.atan2(...mean) : Math.atan2(from[0] - shows[0], from[2] - shows[2]);
    const first = function* (tries) {
        for (const [angle, radius] of tries) {
            const spot = seen(angle, radius);
            if (spot && room.canStand(spot)) {
                return spot;
            }
            yield;
        }
        return null;
    };
    const visitor = yield* first(SHOW.view.flatMap((radius) => [0, 0.2, -0.2].map((off) => [way + off, radius])));
    if (!visitor) {
        return null;
    }
    const sides = [1, -1].map((side) => [side, far([shows[0] + Math.sin(way + side) * 1.5, from[1],
        shows[2] + Math.cos(way + side) * 1.5], from)]).sort((a, b) => a[1] - b[1]).map(([side]) => side);
    const guide = yield* first(SHOW.round.flatMap((round) => sides.flatMap((side) =>
        SHOW.beside.map((radius) => [way + side * round * Math.PI / 180, radius]))));
    // The visitor's view comes first: with no room beside the thing the guide stands where it fits.
    return {guide: guide && far(visitor, guide) > 0.9 ? guide : null, visitor: visitor};
};

/**
 * Where a guide and a visitor stand to look at a thing: found from the room itself, as nothing says which way a thing faces.
 * Its open side is where it is seen from. The search runs a little each frame (tick()), long before the place is needed.
 *
 * @param {Object} room {canStand(point), sight(from, to), floor(x, z, near) → the floor's height there, or null, now() (ms)}
 * @returns {Object} {prepare(shows, from), ready(shows) → whether its search is over, of(shows, from) → {visitor: [x, y, z],
 *     guide: [x, y, z] or null (no room beside it)} or null (nobody can stand before it), tick(dt) (a frame, in s),
 *     forget()}
 */
export const createShowing = (room) => {
    const found = new Map();
    const searches = new Map();
    const both = function* (shows, from) {
        return (yield* search(shows, from, room, 0.08)) || (yield* search(shows, from, room, 0.4));
    };
    const advance = (key) => {
        const {done, value} = searches.get(key).next();
        if (done) {
            searches.delete(key);
            found.set(key, value);
        }
        return done;
    };
    return {
        prepare(shows, from) {
            const key = String(shows);
            if (!found.has(key) && !searches.has(key)) {
                searches.set(key, both(shows, from));
            }
        },
        ready: (shows) => !searches.has(String(shows)),
        of(shows, from) {
            const key = String(shows);
            this.prepare(shows, from);
            while (searches.has(key)) {
                advance(key);
            }
            return found.get(key);
        },
        tick(dt = 0) {
            const start = room.now();
            const most = Math.max(BUDGET, dt * 1000 * BUDGET_SHARE);
            // One spot at least, and no more than a small part of a frame.
            while (searches.size) {
                advance(searches.keys().next().value);
                if (room.now() - start > most) {
                    return;
                }
            }
        },
        forget() {
            found.clear();
            searches.clear();
        },
    };
};

/**
 * The ride of one visitor.
 *
 * @param {Object} env {controls, vector(x, y, z) → THREE.Vector3, findPath(from, to), canStand(point), sight(from, to) → whether
 *     nothing solid is between, showing (createShowing()), reduced() → whether nothing may glide, closed(point) → whether
 *     the visitor may not go there (a house rule of theirs in force, a zone still locked),
 *     refused(point) (say why), fade(move) → whether it
 *     began (fades to black, moves,
 *     fades in), now() (ms)}
 * @returns {Object} {board({at() (the guide's feet), stays, runs, off()}) → whether they are carried now, leave() (the guide sets
 *     off), arrive(guide, shows, place) (it is at a stop: the place-th viewing place), hold(on), setDown(), riding()}
 */
export const createTourRide = (env) => {
    let ride = null;

    const eyeAt = (feet) => env.vector(feet[0], feet[1] + EYE, feet[2]);
    const feetNow = () => env.controls.getPosition().slice(0, 3);

    /**
     * The way from where the visitor is to a point.
     *
     * @param {number[]} point [x, y, z]
     * @returns {number[][]|null}
     */
    const wayTo = (point) => {
        const found = env.findPath(ride.feet, point);
        return found && Array.isArray(found.points) && found.points.length > 1 ? found.points : null;
    };

    /**
     * The way from where the visitor is to the guide. Looked for from the guide's end: who stands on a spot is in the way of
     * everybody but themselves.
     *
     * @returns {number[][]|null}
     */
    const wayToGuide = () => {
        const found = env.findPath(ride.guide(), ride.feet);
        return found && Array.isArray(found.points) && found.points.length > 1
            ? [ride.feet].concat(found.points.slice().reverse().slice(1)) : wayTo(ride.guide());
    };

    /**
     * Find the way to the guide. The paths are worked out anew while people walk, and there is none for a moment then: asked
     * again a few times a second, and only after SEEK is the visitor put beside the guide, in a fade.
     *
     * @returns {boolean} false while it is not known
     */
    const seek = () => {
        const now = env.now();
        if (now - ride.seeks.tried < 200) {
            return false;
        }
        ride.seeks.tried = now;
        const way = far(ride.guide(), ride.feet) > 0.3 ? wayToGuide() : [ride.feet];
        if (way) {
            ride.rail = createRail(way);
            ride.gone = 0;
        } else if (now - ride.seeks.since > SEEK) {
            jump(beside(ride.guide()), ride.guide());
        } else {
            return false;
        }
        ride.seeks = null;
        return true;
    };

    /**
     * A place beside someone, never the one they stand on.
     *
     * @param {number[]} at Their feet.
     * @returns {number[]}
     */
    const beside = (at) => [1.2, 1.6, 2].flatMap((wide) => Array.from({length: 8}, (one, i) => [
        at[0] + Math.sin(i * Math.PI / 4) * wide, at[1], at[2] + Math.cos(i * Math.PI / 4) * wide,
    ])).find((spot) => env.canStand(spot)) || behind(at);

    /**
     * Where there is no place beside someone: this side of them on the line from the visitor, never in them.
     *
     * @param {number[]} at Their feet.
     * @returns {number[]}
     */
    const behind = (at) => {
        const flat = Math.hypot(ride.feet[0] - at[0], ride.feet[2] - at[2]);
        const wide = Math.min(1.6, flat);
        return flat > 0.01 ? [at[0] + (ride.feet[0] - at[0]) / flat * wide, at[1], at[2] + (ride.feet[2] - at[2]) / flat * wide]
            : ride.feet.slice();
    };

    /**
     * Put the visitor somewhere at once, in a fade; tried again each frame until a fade that runs already is over.
     *
     * @param {number[]} spot Their feet.
     * @param {number[]|null} look What they then look at.
     */
    const jump = (spot, look) => {
        ride.jump = {spot: spot, look: look};
    };

    const doJump = () => {
        const mine = ride;
        const {spot, look} = ride.jump;
        const began = env.fade(() => {
            if (ride !== mine) {
                return;
            }
            ride.feet = spot.slice();
            ride.rail = createRail([spot]);
            ride.gone = 0;
            if (look) {
                env.controls.setLook(lookTo(spot, look) * 180 / Math.PI, 0);
                ride.yaw = env.controls.getLook().yaw;
            }
        });
        if (began) {
            ride.jump = null;
        }
    };

    /**
     * How the view turns by itself this frame: along the way while going, to what is shown once there. Nothing once the
     * visitor has turned it themselves.
     *
     * @param {number} seconds
     * @param {boolean} there Whether the ride stands.
     * @returns {number} radians
     */
    const easeView = (seconds, there) => {
        const now = env.controls.getLook().yaw;
        if (!ride.theirs && ride.yaw !== null && Math.abs(turnTo(ride.yaw, now)) > TOUCHED) {
            ride.theirs = true;
        }
        // On the last bit to a viewing place already to what is shown.
        const goal = there || !ride.behind ? ride.look : ride.rail.at(ride.gone + (ride.runs ? RIDE.behind + 1 : 1.5));
        const [turn, spin] = ride.runs ? [RIDE.runturn, RIDE.runspin] : [RIDE.turn, RIDE.spin];
        let turned = 0;
        if (!ride.theirs && goal && far(goal, ride.feet) > 0.3) {
            turned = turnTo(now, lookTo(ride.feet, goal)) * (1 - Math.exp(-turn * seconds));
            turned = Math.max(-spin * seconds, Math.min(spin * seconds, turned));
        }
        ride.yaw = now + turned;
        return turned;
    };

    /**
     * Go to the place at the stop, as soon as there is a way: there is none for a moment while the paths are worked out anew. After
     * SEEK the visitor is put there in a fade.
     */
    const seekSpot = () => {
        const now = env.now();
        if (now - ride.spot.tried < 200) {
            return;
        }
        ride.spot.tried = now;
        const {at, since} = ride.spot;
        const way = far(at, ride.feet) > 0.05 ? wayTo(at) : [ride.feet];
        if (way) {
            Object.assign(ride, {rail: createRail(way), gone: 0, own: true, spot: null});
        } else if (now - since > SEEK) {
            Object.assign(ride, {own: true, spot: null});
            jump(at, ride.look);
        }
    };

    /**
     * Go on along the way for a frame.
     *
     * @param {number} seconds
     * @returns {boolean} Whether there is nowhere further to go now.
     */
    const goOn = (seconds) => {
        if (ride.seeks && !seek()) {
            ride.speed = 0;
            return false;
        }
        if (ride.behind) {
            ride.rail.add(ride.guide());
        }
        if (ride.spot) {
            seekSpot();
        }
        // The way behind the guide ends where the guide stands: only one to a place of one's own is gone to its end.
        const goal = Math.max(ride.gone, ride.rail.length() - (ride.behind || !ride.own ? RIDE.behind : 0));
        const left = goal - ride.gone;
        const want = Math.min(left > RIDE.far ? RIDE.hurry : ride.most, left * 1.8);
        ride.speed += (want - ride.speed) * Math.min(1, seconds * 4);
        const on = Math.min(goal, ride.gone + ride.speed * seconds);
        if (shut(ride.rail.smooth(on)) || shut(ride.rail.smooth(Math.min(goal, on + RIDE.before)))) {
            // Everyone has their own rules: the guide may pass here, and others with her, and this visitor not. Down before it.
            ride.barred = ride.rail.smooth(Math.min(goal, on + RIDE.before));
            return false;
        }
        ride.gone = on;
        ride.feet = ride.rail.smooth(ride.gone);
        if (env.canStand(ride.feet)) {
            ride.good = ride.feet.slice();
        }
        return left < 0.05 && !ride.spot;
    };

    /**
     * Whether the visitor may not be carried to a place now (one they stand in already does not count, env.closed()).
     *
     * @param {number[]} point
     * @returns {boolean}
     */
    const shut = (point) => !!env.closed && env.closed(point);

    /**
     * The ride ends where the visitor may still be: they stand there, are told why, and may follow by themselves.
     *
     * @param {number[]} point The place closed to them.
     * @returns {null}
     */
    const letDown = (point) => {
        const {good} = ride;
        if (env.refused) {
            env.refused(point);
        }
        over('barred', point);
        // A key they hold must not walk them in.
        env.controls.stepOff(good, true);
        return null;
    };

    const over = (why = '', point = null) => {
        const was = ride;
        ride = null;
        was.off(why, point);
    };

    const passenger = {
        passenger: true,
        drive(input) {
            const now = env.now();
            // A frame that came late is no reason to leap: the guide and the walker count no more than this of one either.
            const seconds = Math.min(FRAME, Math.max(0, (now - ride.clock) / 1000));
            ride.clock = now;
            const pushed = Math.max(Math.abs(input.forward), Math.abs(input.right)) > 0.3;
            ride.pushed = pushed ? ride.pushed + seconds : 0;
            if (!ride.stays && ride.pushed >= RIDE.push) {
                const {good} = ride;
                over();
                env.controls.stepOff(good);
                return null;
            }
            let there = true;
            if (ride.jump && shut(ride.jump.spot)) {
                return letDown(ride.jump.spot);
            }
            if (ride.jump) {
                doJump();
            } else if (!ride.held && !ride.fades) {
                there = goOn(seconds);
                if (ride.barred) {
                    return letDown(ride.barred);
                }
                ride.settled = there && !ride.behind;
            }
            return {eye: eyeAt(ride.feet), turned: easeView(seconds, there)};
        },
        onLeave() {
            // A teleport, a seat, another ride: the visitor is somewhere else now.
            if (ride) {
                over();
            }
        },
        /**
         * A click on the floor.
         *
         * @returns {boolean} Whether the visitor walks there now, on their own.
         */
        onFloor() {
            if (ride.stays) {
                return false;
            }
            const {good} = ride;
            over();
            env.controls.unmount(null);
            env.controls.stepOff(good);
            return true;
        },
    };

    return {
        board({at, stays, runs = false, off}) {
            const feet = feetNow();
            ride = {guide: at, stays: !!stays, off: off, feet: feet, good: feet.slice(), rail: createRail([feet]), gone: 0,
                speed: 0, runs: runs, most: runs ? RIDE.runs : RIDE.most, behind: true, own: false, spot: null,
                look: null, held: false, jump: null,
                fades: env.reduced(), theirs: false, yaw: null, pushed: 0, clock: env.now()};
            if (!env.controls.mount(passenger)) {
                ride = null;
                return false;
            }
            ride.feet = feetNow();
            if (!ride.fades && far(at(), feet) > RIDE.behind) {
                ride.seeks = {since: ride.clock, tried: -Infinity};
            }
            return true;
        },

        leave() {
            if (!ride || ride.fades) {
                return;
            }
            Object.assign(ride, {rail: createRail([ride.feet]), gone: 0, behind: true, own: false, spot: null, look: null,
                seeks: {since: env.now(), tried: -Infinity}});
        },

        arrive(guide, shows, place = 0, others = [], of = 0) {
            if (!ride) {
                return;
            }
            // One visitor stands right before what is shown; a group shares the room round the guide.
            const alone = place === 0 && shows ? env.showing.of(shows, guide) : null;
            const best = alone && !shut(alone.visitor) ? alone : null;
            const chest = (p) => [p[0], p[1] + 1.4, p[2]];
            // Every browser works out the same places, whatever is closed to its own visitor. Theirs is the first from their
            // number on that nobody stands on (two may come in late, and count the same); one whose place is closed to them
            // takes one after those of the others.
            const placesFor = (count) => tourPlaces({guide: guide, shows: shows, faces: 0}, count,
                {canStand: env.canStand, reaches: (p) => env.sight(chest(p), chest(guide))});
            const spots = best ? [{at: best.visitor, look: shows}] : placesFor(place + 1 + others.length);
            const free = (one) => others.every((q) => Math.hypot(q[0] - one.at[0], q[2] - one.at[2]) >= 0.5);
            const own = spots.slice(place).find(free) || spots[place] || spots[spots.length - 1];
            const after = Math.max(2 * of, place) + 1;
            const spot = own && shut(own.at)
                ? placesFor(after + ELSEWHERE).slice(after).find((one) => free(one) && !shut(one.at)) : own;
            ride.look = spot ? spot.look : (shows || guide);
            ride.seeks = null;
            if (ride.fades) {
                jump(spot ? spot.at : beside(guide), ride.look);
                return;
            }
            Object.assign(ride, {behind: false, own: false, settled: false,
                spot: spot ? {at: spot.at, since: env.now(), tried: -Infinity} : null});
            if (spot) {
                seekSpot();
            }
        },

        hold(on) {
            if (ride) {
                ride.held = !!on;
                ride.clock = env.now();
            }
        },

        setDown() {
            if (ride) {
                const {good} = ride;
                ride = null;
                env.controls.unmount(null);
                env.controls.stepOff(good);
            }
        },

        // At its viewing place, or on no way at all.
        settled: () => !ride || (ride.fades ? !ride.jump : !!ride.settled),

        riding: () => !!ride,

        // Whether the visitor may be carried to a place now.
        may: (point) => !env.closed || !env.closed(point),
    };
};
