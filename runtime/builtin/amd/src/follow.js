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
 * Following another person in a live room (the person menu's Follow, and a teacher's "Everyone follow me"): walk about
 * GAP metres behind them along the way they went, and turn to face them once they have stood still for a moment.
 *
 * The leader's way is a trail of their positions; the goal is the point GAP metres back along it from where they are,
 * so a follower goes round the same corners rather than cutting through a wall. The walk itself is the controls' own
 * (walkToGoal: the navigation grid's path, stairs, walls stop it unless flying through walls). When no walk reaches the
 * goal (they flew up, jumped or went far ahead), the follower arrives beside them with the usual fade.
 *
 * @module     vrroomruntime_builtin/follow
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How far behind the leader a follower keeps (m). */
export const GAP = 3;

/** A follower nearer than this to the goal does not walk (m). */
const NEAR = 0.6;

/** Trail points are kept at least this far apart (m). */
const STEP = 0.4;

/** Most trail points kept. */
const MAX_TRAIL = 120;

/** How long the leader must stand still before the follower turns to face them (ms). */
const STILL_MS = 1000;

/** The leader counts as moving when they went this far since the last frame looked at (m). */
const MOVED = 0.05;

/** Further than this from the leader, or a walk refused, means arriving beside them instead (m). */
const JUMP_FAR = 25;

/** How often a new walk goal is chosen while the leader moves (ms). */
const REPLAN_MS = 500;

/**
 * Horizontal distance between two points [x, y, z].
 *
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Whether somebody may follow into another room: one they could go to themselves. They were there before, or open doors lead
 * there from a room they were in, one after the other. A room no door leads to is one a rule takes people to, and a teacher
 * takes them along through any door.
 *
 * @param {string} scene The room.
 * @param {Object} facts What is known.
 * @param {Object[]} facts.scenes The activity's rooms.
 * @param {boolean} facts.teacher Whether the one they follow is a teacher, by the server's list.
 * @param {Function} facts.visited visited(scene id) → whether they were there.
 * @param {Function} facts.locked locked(portal id) → whether the door is closed to them.
 * @returns {boolean}
 */
export const mayFollowTo = (scene, {scenes, teacher, visited, locked}) => {
    if (teacher || visited(scene)) {
        return true;
    }
    const doors = scenes.flatMap((room) => (Array.isArray(room.interactables) ? room.interactables : [])
        .filter((item) => item && item.kind === 'portal' && item.target && item.target.scene)
        .map((item) => ({id: item.id, from: room.id, to: item.target.scene})));
    if (!doors.some((door) => door.to === scene)) {
        return true;
    }
    const reached = new Set(scenes.map((room) => room.id).filter(visited));
    // Rooms join the set while it is gone through, until no open door leads to a new one.
    reached.forEach((from) => doors.filter((door) => door.from === from && !reached.has(door.to) && !locked(door.id))
        .forEach((door) => reached.add(door.to)));
    return reached.has(scene);
};

/**
 * A follower of one person.
 *
 * @returns {Object} {reset(), step(leader, self, now, walking) => action|null, trail()}
 */
export const createFollower = () => {
    let trail = [];
    let last = null;
    let stillsince = 0;
    let planned = 0;
    let faced = false;

    /**
     * The point GAP metres back along the trail from its end (the leader), or the trail's start when it is shorter.
     *
     * @returns {number[]|null}
     */
    const goalOnTrail = () => {
        if (!trail.length) {
            return null;
        }
        let left = GAP;
        for (let i = trail.length - 1; i > 0; i--) {
            const a = trail[i];
            const b = trail[i - 1];
            const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            if (d >= left) {
                const t = left / d;
                return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            }
            left -= d;
        }
        return trail[0].slice();
    };

    return {
        /**
         * Forget the trail (a new leader, or following again).
         */
        reset() {
            trail = [];
            last = null;
            stillsince = 0;
            planned = 0;
            faced = false;
        },

        /**
         * One frame: what the follower should do.
         *
         * @param {number[]} leader Where the leader stands [x, y, z] (their feet), in the follower's room.
         * @param {number[]} self Where the follower stands [x, y, z].
         * @param {number} now Milliseconds.
         * @param {boolean} walking Whether the follower is walking already.
         * @returns {Object|null} {do: 'walk', goal: [x, y, z]}, {do: 'face', at: [x, y, z]}, {do: 'jump', near:
         *     [x, y, z]} or null (nothing to do).
         */
        step(leader, self, now, walking) {
            if (!Array.isArray(leader) || !Array.isArray(self)) {
                return null;
            }
            const moved = !last || flat(last, leader) > MOVED || Math.abs(last[1] - leader[1]) > MOVED;
            last = leader.slice();
            if (moved) {
                stillsince = now;
                faced = false;
            }
            const end = trail[trail.length - 1];
            if (!end) {
                // The first sight of the leader: the way starts from the follower.
                trail.push(self.slice());
            }
            if (!end || Math.hypot(end[0] - leader[0], end[1] - leader[1], end[2] - leader[2]) >= STEP) {
                trail.push(leader.slice());
                if (trail.length > MAX_TRAIL) {
                    trail = trail.slice(-MAX_TRAIL);
                }
            }
            const distance = flat(self, leader);
            if (distance > JUMP_FAR) {
                trail = [leader.slice()];
                return {'do': 'jump', near: leader.slice()};
            }
            const still = now - stillsince >= STILL_MS;
            if (distance <= GAP + NEAR) {
                if (still && !faced && !walking) {
                    faced = true;
                    return {'do': 'face', at: leader.slice()};
                }
                return null;
            }
            if (walking && now - planned < REPLAN_MS) {
                return null;
            }
            const goal = goalOnTrail();
            if (!goal || flat(goal, self) < NEAR) {
                return null;
            }
            planned = now;
            return {'do': 'walk', goal: goal};
        },

        /**
         * The trail kept (tests).
         *
         * @returns {number[][]}
         */
        trail() {
            return trail.map((p) => p.slice());
        },
    };
};
