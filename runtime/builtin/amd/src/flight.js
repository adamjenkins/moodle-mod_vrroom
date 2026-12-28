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
 * How one flies in a room: the numbers the screen (controls.js), a headset (xrinput.js) and the drawing of the others
 * (live/avatars-lazy.js) share, and what a room says about it itself, its key "flight" (environment_registry::def_flight()):
 * {speed, allow, ceiling, start}, each optional. A room without the key is flown in as rooms always were.
 *
 * No DOM and no three.js, so it is tested under node (tests/js/flight.test.mjs).
 *
 * @module     vrroomruntime_builtin/flight
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * @var {Object} Flying in a room that says nothing about it: speed (m/s); boost, what Shift or a pressed thumbstick makes of
 *     it; walls, how far flight through walls may leave the bounds on x and z (m), and its lowest and highest feet height low
 *     and high (m); above and under, how far plain flight may leave the top and the bottom of the bounds (m).
 */
export const FLIGHT = Object.freeze({speed: 5, boost: 1.5, walls: 50, low: -5, high: 100, above: 50, under: 2});

/** @var {number} The others' heads that move faster than this jump instead of gliding (m/s), those of fliers a little later. */
const SNAP = 8;

/** @var {number} How far over a flier's fastest that is (as 8 is over 7.5). */
const SNAP_OVER = 0.5;

/** @var {Object} Seconds from the usual speed to a fast room's own: on a screen, and in a headset. */
export const SPEEDUP = Object.freeze({screen: 1, headset: 3});

/**
 * A room's flying, with what it does not say filled in.
 *
 * @param {Object|null} environment The room's surroundings (launch config), its flight and movement.
 * @returns {Object} {speed, allowed, bounded (flight through walls ends over the bounds too), start: 'view', a height in
 *     metres, or null}
 */
export const roomFlight = (environment) => {
    const own = (environment && environment.flight) || {};
    const speed = Number(own.speed);
    const height = Number(own.start);
    const high = height > 0 ? height : null;
    return {
        speed: speed > 0 ? speed : FLIGHT.speed,
        allowed: own.allow !== false,
        bounded: own.ceiling === 'bounds',
        start: own.start === 'view' ? 'view' : high,
    };
};

/** @var {Object} The flying of a room without the key. */
export const USUAL = Object.freeze(roomFlight(null));

/**
 * The lowest and highest the feet of a flier may be.
 *
 * @param {boolean} noclip Whether they fly through walls.
 * @param {Object|null} bounds The room's {min, max}.
 * @param {Object} flight roomFlight()
 * @returns {number[]} [lowest, highest]
 */
export const flightHeights = (noclip, bounds, flight) => {
    const bottom = bounds ? bounds.min[1] : 0;
    const top = (bounds ? bounds.max[1] : 0) + FLIGHT.above;
    if (!noclip) {
        return [bottom - FLIGHT.under, top];
    }
    return flight.bounded ? [bottom + FLIGHT.low, top] : [FLIGHT.low, FLIGHT.high];
};

/**
 * The speed a flier comes to.
 *
 * @param {Object} flight roomFlight()
 * @param {boolean} faster Whether they ask for more (Shift, a pressed thumbstick).
 * @param {boolean} [gentle] In a headset, for somebody who wants less movement: a fast room is flown through at the usual
 *     speed, and at its own only while they ask for more.
 * @returns {number} m/s
 */
export const topSpeed = (flight, faster, gentle = false) => {
    if (gentle && flight.speed > FLIGHT.speed) {
        return faster ? flight.speed : FLIGHT.speed;
    }
    return flight.speed * (faster ? FLIGHT.boost : 1);
};

/**
 * How fast one flies now. In a room of the usual speed (or a slower one) at once at full speed, as always; in a fast one the
 * speed grows from the usual one, evenly, and it ends at once when they let go.
 *
 * @param {number} seconds How long it takes to grow (SPEEDUP).
 * @returns {Object} {step(dt, moving, top) → m/s, now() → m/s}
 */
export const createThrottle = (seconds) => {
    let speed = 0;
    return {
        step(dt, moving, top) {
            if (!moving) {
                speed = 0;
            } else if (top <= FLIGHT.speed * FLIGHT.boost) {
                speed = top;
            } else {
                const more = (top - FLIGHT.speed) / seconds * Math.max(0, dt);
                speed = speed > top ? Math.max(top, speed - more) : Math.min(top, Math.max(FLIGHT.speed, speed) + more);
            }
            return speed;
        },
        now: () => speed,
    };
};

/**
 * From which speed on somebody else is taken to have jumped, not moved.
 *
 * @param {boolean} flying Whether they fly.
 * @param {Object|null} flight The room's roomFlight().
 * @returns {number} m/s
 */
export const snapSpeed = (flying, flight) => (flying && flight ? Math.max(SNAP, flight.speed * FLIGHT.boost + SNAP_OVER) : SNAP);

/**
 * Where a visitor begins in the air, in a room that says so.
 *
 * @param {Object} flight roomFlight()
 * @param {Object|null} view The room's opening view {position (the eyes), look}, or null.
 * @param {Object} spot The start point {position, yaw (degrees)}.
 * @param {number} eye How high the eyes are above the feet (m).
 * @returns {Object|null} {position: the feet, yaw, pitch (degrees)}, or null: on the ground
 */
export const airPlace = (flight, view, spot, eye) => {
    if (flight.start === null) {
        return null;
    }
    if (flight.start !== 'view') {
        const [x, y, z] = spot.position.map(Number);
        return {position: [x, y + flight.start, z], yaw: Number(spot.yaw) || 0, pitch: 0};
    }
    if (!view || !Array.isArray(view.position) || !Array.isArray(view.look)) {
        return null;
    }
    const [x, y, z] = view.position.map(Number);
    const [dx, dy, dz] = view.look.map((v, axis) => Number(v) - Number(view.position[axis]));
    const degrees = 180 / Math.PI;
    return {position: [x, y - eye, z], yaw: Math.atan2(-dx, -dz) * degrees, pitch: Math.atan2(dy, Math.hypot(dx, dz)) * degrees};
};
