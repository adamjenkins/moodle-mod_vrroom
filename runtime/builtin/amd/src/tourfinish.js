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
 * What the finish of a group's tour still waits for. A group goes past what one of them has not answered; the server takes an
 * ending only when every condition on one way to it holds (local\graph\evaluator dialogue_paths()), so the page asks the same
 * before it records one, and can say what is missing. Pure.
 *
 * @module     vrroomruntime_builtin/tourfinish
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {holds} from 'vrroomruntime_builtin/conditions';

/** As the server: at most so many ways to a line. */
const MAX_WAYS = 32;

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * The conditions a conversation may begin with: none for a start line, and for the last entry of a start list.
 *
 * @param {string|Object[]} start
 * @returns {Object[]} [{line, way: conditions by their JSON}]
 */
const beginnings = (start) => (typeof start === 'string' ? [{line: start, way: new Map()}]
    : listOf(start).map((entry, i, all) => ({line: String((entry || {}).line || ''),
        way: new Map(i < all.length - 1 && isObject((entry || {}).when) ? [[JSON.stringify(entry.when), entry.when]] : [])})));

/**
 * The conditions a reply adds to the way it is on.
 *
 * @param {Map} way
 * @param {Object} reply
 * @returns {Map}
 */
const withReply = (way, reply) => {
    const next = new Map(way);
    const shown = {shown: reply.show};
    [reply.when, typeof reply.show === 'string' ? shown : null].filter(isObject).forEach((c) => next.set(JSON.stringify(c), c));
    return next;
};

/**
 * The ways a conversation comes to an ending, each the conditions met on it.
 *
 * @param {Object} dialogue {start, lines}
 * @param {string} ending
 * @returns {Object[][]} Lists of conditions; an empty list is a way with none.
 */
export const waysTo = (dialogue, ending) => {
    const lines = (dialogue || {}).lines || {};
    const reached = new Map();
    const found = [];
    // Kept unless a way with the same conditions or fewer is there.
    const add = (ways, way) => {
        if (ways.length >= MAX_WAYS || ways.some((other) => Array.from(other.keys()).every((key) => way.has(key)))) {
            return false;
        }
        ways.push(way);
        return true;
    };
    const todo = beginnings((dialogue || {}).start);
    while (todo.length) {
        const {line, way} = todo.shift();
        if (!reached.has(line)) {
            reached.set(line, []);
        }
        if (lines[line] && add(reached.get(line), way)) {
            listOf(lines[line].replies).filter(isObject).forEach((reply) => {
                const next = withReply(way, reply);
                if (reply.end === ending) {
                    add(found, next);
                } else if (typeof reply.end !== 'string' && typeof reply.next === 'string') {
                    todo.push({line: reply.next, way: next});
                }
            });
        }
    }
    return found.map((way) => Array.from(way.values()));
};

/**
 * What an ending still waits for: the conditions that do not hold on the way nearest to it.
 *
 * @param {Object} dialogue
 * @param {string} ending
 * @param {Object} facts The condition facts now.
 * @returns {Object[]} Empty: it counts now.
 */
export const missingFor = (dialogue, ending, facts) => waysTo(dialogue, ending)
    .map((way) => way.filter((c) => !holds(c, facts))).sort((a, b) => a.length - b.length)[0] || [];

/**
 * The first task in a condition that is not done yet.
 *
 * @param {Object} c The condition, which does not hold.
 * @param {Object} facts
 * @returns {string} Its id; '' when it waits for something else.
 */
export const taskIn = (c, facts) => {
    if (!isObject(c) || holds(c, facts)) {
        return '';
    }
    return typeof c.objective === 'string' ? c.objective
        : listOf(c.all).concat(listOf(c.any)).map((one) => taskIn(one, facts)).find((id) => id) || '';
};
