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
 * The moves a rule makes (its teleport action), at once or after a few seconds (delay): the light and the sound of the same
 * rule are seen and heard first, then the student is taken away.
 *
 * Only the page waits. For the grader the rule is done the moment it fires, and a rule that fires once does not fire again,
 * so a waiting move is never dropped: a second move takes its place, leaving the room makes it at once (now()), and a page
 * left meanwhile remembers its goal as the place to come back to (waiting(), viewer.js here()).
 *
 * @module     vrroomruntime_builtin/moves
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The longest wait in seconds (graph_validator::MAX_MOVE_DELAY). */
export const LONGEST = 10;

/**
 * The moves of a view.
 *
 * @param {Function} go go(target): takes the student to a start point.
 * @param {Object} [timers] {set(fn, ms), clear(id)}: the clock, for tests.
 * @returns {Object} {ask(target, delay), waiting() → the start point a move waits to go to or null, now(), dispose()}
 */
export const createMoves = (go, timers = {set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id)}) => {
    let due = null;
    const take = () => {
        const target = due ? due.target : null;
        if (due) {
            timers.clear(due.timer);
            due = null;
        }
        return target;
    };
    const now = () => {
        const target = take();
        if (target !== null) {
            go(target);
        }
    };
    return {
        ask(target, delay) {
            take();
            const seconds = Math.min(LONGEST, Number(delay) || 0);
            if (seconds > 0) {
                due = {target: target, timer: timers.set(now, seconds * 1000)};
            } else {
                go(target);
            }
        },
        waiting: () => (due ? due.target : null),
        now: now,
        dispose: () => {
            take();
        },
    };
};
