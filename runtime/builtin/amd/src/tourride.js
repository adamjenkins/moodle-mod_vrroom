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
 * stop. Kept by distance along that way, on a clock of its own, so that a slow computer is not left behind. They look and turn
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
 * How it goes. behind: how far along the way behind the guide (m); most: the fastest it goes (m/s), and hurry when it is
 * more than far (m) behind that; push: how long (s) a push of the keys or the stick must last to step off; turn: how
 * fast the view eases round.
 */
export const RIDE = Object.freeze({behind: 2, most: 3, far: 4, hurry: 6, push: 0.3, turn: 1.8});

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
 * The ride of one visitor.
 *
 * @param {Object} env {controls, vector(x, y, z) → THREE.Vector3, findPath(from, to), canStand(point), sight(from, to) → whether
 *     nothing solid is between, reduced() → whether nothing may glide, fade(move) → whether it began (fades to black, moves,
 *     fades in), now() (ms)}
 * @returns {Object} {board({at() (the guide's feet), stays, off()}) → whether they are carried now, leave() (the guide sets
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
        const goal = there ? ride.look : ride.rail.at(ride.gone + 1.5);
        let turned = 0;
        if (!ride.theirs && goal && far(goal, ride.feet) > 0.3) {
            turned = turnTo(now, lookTo(ride.feet, goal)) * (1 - Math.exp(-RIDE.turn * seconds));
        }
        ride.yaw = now + turned;
        return turned;
    };

    /**
     * Go on along the way for a frame.
     *
     * @param {number} seconds
     * @returns {boolean} Whether there is nowhere further to go now.
     */
    const goOn = (seconds) => {
        if (ride.behind) {
            ride.rail.add(ride.guide());
        }
        const goal = Math.max(ride.gone, ride.rail.length() - (ride.behind ? RIDE.behind : 0));
        const left = goal - ride.gone;
        const want = Math.min(left > RIDE.far ? RIDE.hurry : RIDE.most, left * 1.8);
        ride.speed += (want - ride.speed) * Math.min(1, seconds * 4);
        ride.gone = Math.min(goal, ride.gone + ride.speed * seconds);
        ride.feet = ride.rail.smooth(ride.gone);
        if (env.canStand(ride.feet)) {
            ride.good = ride.feet.slice();
        }
        return left < 0.05;
    };

    const over = () => {
        const was = ride;
        ride = null;
        was.off();
    };

    const passenger = {
        passenger: true,
        drive(input) {
            const now = env.now();
            const seconds = Math.min(1, Math.max(0, (now - ride.clock) / 1000));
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
            if (ride.jump) {
                doJump();
            } else if (!ride.held && !ride.fades) {
                there = goOn(seconds);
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
        board({at, stays, off}) {
            const feet = feetNow();
            ride = {guide: at, stays: !!stays, off: off, feet: feet, good: feet.slice(), rail: createRail([feet]), gone: 0,
                speed: 0, behind: true, look: null, held: false, jump: null, fades: env.reduced(), theirs: false,
                yaw: null, pushed: 0, clock: env.now()};
            if (!env.controls.mount(passenger)) {
                ride = null;
                return false;
            }
            ride.feet = feetNow();
            const way = far(at(), feet) > RIDE.behind ? wayTo(at()) : [feet];
            if (way) {
                ride.rail = createRail(way);
            } else if (!ride.fades) {
                jump(at(), null);
            }
            return true;
        },

        leave() {
            if (!ride || ride.fades) {
                return;
            }
            const guide = ride.guide();
            const way = far(guide, ride.feet) > 0.3 ? wayTo(guide) : [ride.feet];
            ride.rail = createRail(way || [ride.feet, guide]);
            Object.assign(ride, {gone: 0, behind: true, look: null});
        },

        arrive(guide, shows, place = 0) {
            if (!ride) {
                return;
            }
            const chest = (p) => [p[0], p[1] + 1.4, p[2]];
            const spots = tourPlaces({guide: guide, shows: shows, faces: 0}, place + 1,
                {canStand: env.canStand, reaches: (p) => env.sight(chest(p), chest(guide))});
            const spot = spots[place] || spots[spots.length - 1];
            ride.look = spot ? spot.look : (shows || guide);
            if (ride.fades) {
                jump(spot ? spot.at : guide, ride.look);
                return;
            }
            const way = spot ? wayTo(spot.at) : null;
            if (way) {
                ride.rail = createRail(way);
                ride.gone = 0;
            }
            ride.behind = false;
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

        riding: () => !!ride,
    };
};
