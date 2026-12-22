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
 * Portals: walking through one, and the question before a way of no return.
 *
 * - isOneWay(scenes, graph, from, to): whether nothing leads back from a room: every portal and every rule that moves the
 *   visitor is followed from the room beyond, hidden and locked ones included (a door that appears after a task is a way
 *   back).
 * - tasksLeftIn(objectives, graph, scene, except): the required tasks still open in a room.
 * - createPortalWalk(options): each frame, whether the visitor's body has just crossed a portal's opening. Only a crossing
 *   counts, not standing near or passing beside; a portal one is put down in or right in front of does nothing until one
 *   has stepped away from it. A portal against a wall, whose opening nobody can get to, is crossed on reaching the wall.
 * - askToLeave(texts): the question as a Moodle dialog (a headset has xrpanel.js ask()).
 *
 * @module     vrroomruntime_builtin/portals
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import ModalEvents from 'core/modal_events';
import ModalSaveCancel from 'core/modal_save_cancel';

/** Width of a portal with none of its own, and its height (m), as scenebuilder.js draws it. */
const SIZE = {width: 1.2, height: 2.2};

/** Put down this near a portal's opening (in front or behind, and to the side of it), one is in it (m). */
const NEAR = {depth: 0.8, side: 0.3};

/** Further than this from it, one has left it (m): after being put down there, and after "Stay here". */
const LEFT = {placed: 1, stayed: 1.5};

/** A jump that lands this near the opening goes through (m). */
const LANDING = 0.4;

/** A longer way in one frame is no walking (m): something else moved the visitor. */
const LONGEST = 3;

/**
 * How a portal against a wall is found: from this far in front, in steps of this size, the reach past the last one, and
 * the furthest a wall stops a person from it: further off it is something else in the way (m).
 */
const WALL = {from: 1.2, step: 0.1, reach: 0.1, most: 0.7};

const listOf = (value) => (Array.isArray(value) ? value : []);

/** Parts of a rule or a task that never name a thing of a room. */
const WORDS = ['title', 'text', 'hints', 'unlock', 'id'];

/**
 * Every text value in a rule's trigger or a task, its words apart: the ids it is about.
 *
 * @param {*} value The trigger or task.
 * @param {Set} found Added to.
 * @param {string[]} [skip] Keys left out.
 * @returns {Set}
 */
const idsIn = (value, found, skip = []) => {
    if (typeof value === 'string') {
        found.add(value);
    } else if (Array.isArray(value)) {
        value.forEach((one) => idsIn(one, found, skip));
    } else if (value && typeof value === 'object') {
        Object.keys(value).filter((key) => !skip.includes(key)).forEach((key) => idsIn(value[key], found, skip));
    }
    return found;
};

/**
 * Whether one of the ids is a thing of a room (or a line of one of its characters: 'c-queen-Note').
 *
 * @param {Object} scene The room.
 * @param {Set} ids The ids.
 * @returns {boolean}
 */
const holdsAny = (scene, ids) => {
    const people = listOf(scene.characters).map((c) => String(c.id));
    const things = ['zones', 'interactables', 'props', 'houserules'].flatMap((key) => listOf(scene[key]))
        .map((thing) => String(thing.id)).concat(people, [String(scene.id)]);
    return things.some((id) => ids.has(id))
        || Array.from(ids).some((id) => people.some((person) => id.startsWith(person + '-')));
};

/**
 * The ids a task is about.
 *
 * @param {Object} graph The activity's graph.
 * @param {string} id The task.
 * @returns {Set}
 */
const idsOfTask = (graph, id) => {
    const task = listOf(graph && graph.objectives).find((o) => String(o.id) === String(id));
    return task ? idsIn(task, new Set(), WORDS.concat('type')) : new Set();
};

/**
 * The rooms one can go to from each room, by its portals and by the rules that move the visitor.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} graph Its graph.
 * @returns {Map} room id → Set of room ids
 */
export const waysBetween = (scenes, graph) => {
    const ways = new Map(listOf(scenes).map((scene) => [String(scene.id), new Set()]));
    listOf(scenes).forEach((scene) => listOf(scene.interactables).forEach((item) => {
        if (item && item.kind === 'portal' && item.target && item.target.scene) {
            ways.get(String(scene.id)).add(String(item.target.scene));
        }
    }));
    listOf(graph && graph.rules).forEach((rule) => {
        const goals = listOf(rule && rule.actions).filter((action) => action && action.do === 'teleport')
            .map((action) => listOf(scenes).find((s) => listOf(s.spawn).some((sp) => String(sp.id) === String(action.target))))
            .filter((scene) => !!scene);
        if (!goals.length) {
            return;
        }
        // The rule fires in the room of what it waits for (a task: what the task is about); in any room when that is
        // nowhere in particular (a time, a meter).
        const ids = idsIn(rule.on, new Set());
        Array.from(ids).forEach((id) => idsOfTask(graph, id).forEach((one) => ids.add(one)));
        const rooms = listOf(scenes).filter((scene) => holdsAny(scene, ids));
        (rooms.length ? rooms : scenes).forEach((scene) => goals.forEach((goal) => {
            ways.get(String(scene.id)).add(String(goal.id));
        }));
    });
    return ways;
};

/**
 * Whether going from one room to another is a way of no return.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} graph Its graph.
 * @param {string} from The room left.
 * @param {string} to The room gone to.
 * @returns {boolean} False for the same room, and for a room the activity does not have.
 */
export const isOneWay = (scenes, graph, from, to) => {
    const ways = waysBetween(scenes, graph);
    const start = String(to);
    if (String(from) === start || !ways.has(String(from)) || !ways.has(start)) {
        return false;
    }
    const seen = new Set([start]);
    const open = [start];
    while (open.length) {
        for (const next of ways.get(open.pop())) {
            if (next === String(from)) {
                return false;
            }
            if (!seen.has(next) && ways.has(next)) {
                seen.add(next);
                open.push(next);
            }
        }
    }
    return true;
};

/**
 * How many required tasks are still open in a room.
 *
 * @param {Object[]} objectives The tasks as they stand (session.getState().objectives).
 * @param {Object} graph The activity's graph (what each task is about).
 * @param {Object} scene The room.
 * @param {string} except The portal gone through: a task that is just that is no reason to stay.
 * @returns {number}
 */
export const tasksLeftIn = (objectives, graph, scene, except) => listOf(objectives).filter((o) => {
    if (!o.required || o.status === 'completed' || (o.target && String(o.target) === String(except))) {
        return false;
    }
    const ids = idsOfTask(graph, o.id);
    const asks = o.slot !== null && o.slot !== undefined && listOf(scene.interactables).some((item) => item.content
        && item.content.question !== null && item.content.question !== undefined
        && Number(item.content.question) === Number(o.slot));
    return asks || holdsAny(scene, ids);
}).length;

const sizeOf = (item) => ({
    width: Number(item.width) > 0 ? Number(item.width) : SIZE.width,
    height: Number(item.height) > 0 ? Number(item.height) : SIZE.height,
});

/**
 * Whether a way from one point to another goes through an upright opening.
 *
 * @param {number[]} from [x, y, z] in the portal's own axes (z through it, y up from its foot).
 * @param {number[]} to The same.
 * @param {Object} size {width, height}
 * @param {number} [at] Where along z the opening is (a portal against a wall: in front of it).
 * @returns {boolean}
 */
export const crosses = (from, to, size, at = 0) => {
    const a = from[2] - at;
    const b = to[2] - at;
    if (a === b || a * b > 0 || a === 0) {
        return false;
    }
    const t = a / (a - b);
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    return Math.abs(x) <= size.width / 2 && y >= 0 && y <= size.height;
};

/**
 * Watch the visitor's body for a portal it goes through.
 *
 * @param {Object} options portals() → [{id, item, ...}] the ones shown; body() → [x, y, z] the visitor's chest in the
 *     world, or null when there is nobody to walk; feet() → [x, y, z]; toLocal(portal, point) → [x, y, z] in the portal's
 *     own axes; toWorld(portal, point) → [x, y, z]; canStand(point) → whether a person fits there; blocked() → whether
 *     nothing may happen now (seated, a cut scene, a dialog); through(portal, back): one was gone through; back is where
 *     the feet last were clear of it, or null.
 * @returns {Object} {update(), placed(), jumped(from), stay(portal)}
 */
export const createPortalWalk = (options) => {
    let last = null;
    // The feet where they were last clear of every portal.
    let clear = null;
    // Put down by the room since the last frame.
    let fresh = true;
    // Portal id → how far one must be from it before it works again (m).
    const waiting = new Map();
    let shown = new Set();
    let walls = new Map();

    const isNear = (portal, at) => {
        const size = sizeOf(portal.item);
        return Math.abs(at[2]) <= NEAR.depth && Math.abs(at[0]) <= size.width / 2 + NEAR.side
            && at[1] >= 0 && at[1] <= size.height + 1;
    };
    const hasLeft = (portal, at, distance) => {
        const size = sizeOf(portal.item);
        return Math.abs(at[2]) > distance || Math.abs(at[0]) > size.width / 2 + distance / 2
            || at[1] < 0 || at[1] > size.height + 1;
    };

    /**
     * How far in front of a portal the walls stop a person on one side of it: 0 when one can stand in its opening.
     *
     * @param {Object} portal The portal.
     * @param {number} side 1 or -1.
     * @returns {number}
     */
    const wallAt = (portal, side) => {
        const key = portal.id + '/' + side;
        if (!walls.has(key)) {
            let reached = null;
            for (let z = WALL.from; z > -WALL.step * 2; z -= WALL.step) {
                if (options.canStand(options.toWorld(portal, [0, 0, z * side]))) {
                    reached = z;
                } else if (reached !== null) {
                    break;
                }
            }
            walls.set(key, reached === null || reached <= WALL.step || reached > WALL.most ? 0
                : reached + WALL.reach);
        }
        return walls.get(key);
    };

    /**
     * Whether a step goes through a portal.
     *
     * @param {Object} portal The portal.
     * @param {number[]} from In its axes.
     * @param {number[]} to In its axes.
     * @returns {boolean}
     */
    const goesThrough = (portal, from, to) => {
        const size = sizeOf(portal.item);
        if (crosses(from, to, size)) {
            return true;
        }
        const side = from[2] >= 0 ? 1 : -1;
        const inwards = (from[2] - to[2]) * side;
        if (inwards <= 0 || Math.abs(to[2]) > WALL.from + WALL.reach || inwards < Math.abs(to[0] - from[0])) {
            return false;
        }
        const wall = wallAt(portal, side);
        return wall > 0 && crosses(from, to, size, wall * side);
    };

    return {
        /** Each frame. */
        update() {
            const now = options.body();
            if (!now) {
                last = null;
                return;
            }
            const portals = options.portals();
            const before = last;
            last = now;
            let near = false;
            let found = null;
            const walked = before && !fresh && !options.blocked()
                && Math.hypot(now[0] - before[0], now[1] - before[1], now[2] - before[2]) <= LONGEST;
            portals.forEach((portal) => {
                const at = options.toLocal(portal, now);
                const isnear = isNear(portal, at);
                near = near || isnear;
                if (isnear && (fresh || !shown.has(portal.id))) {
                    waiting.set(portal.id, LEFT.placed);
                }
                if (waiting.has(portal.id)) {
                    if (hasLeft(portal, at, waiting.get(portal.id))) {
                        waiting.delete(portal.id);
                    }
                } else if (walked && !found && goesThrough(portal, options.toLocal(portal, before), at)) {
                    found = portal;
                }
            });
            shown = new Set(portals.map((portal) => portal.id));
            fresh = false;
            if (found) {
                options.through(found, clear);
            } else if (!near) {
                clear = options.feet();
            }
        },

        /** The room has put the visitor somewhere: a portal they are in now waits until they have left it. */
        placed() {
            fresh = true;
            last = null;
            clear = null;
            waiting.clear();
            walls = new Map();
        },

        /**
         * The visitor jumped somewhere themselves (a headset's teleport, a far floor point clicked): through a portal when
         * it stands in the way or they land in its opening.
         *
         * @param {number[]|null} from The chest before.
         * @param {number[]|null} feet The feet before.
         */
        jumped(from, feet) {
            const now = options.body();
            fresh = false;
            last = now;
            clear = feet;
            if (!from || !now || options.blocked()) {
                return;
            }
            const portal = options.portals().find((one) => {
                const size = sizeOf(one.item);
                const at = options.toLocal(one, now);
                return crosses(options.toLocal(one, from), at, size) || (Math.abs(at[0]) <= size.width / 2 && at[1] >= 0
                    && at[1] <= size.height && Math.abs(at[2]) <= Math.max(LANDING, wallAt(one, at[2] >= 0 ? 1 : -1)));
            });
            if (portal) {
                options.through(portal, feet);
            }
        },

        /**
         * "Stay here": the portal does nothing until the visitor has stepped away from it.
         *
         * @param {string} id The portal.
         */
        stay(id) {
            waiting.set(id, LEFT.stayed);
            fresh = false;
        },
    };
};

/**
 * Ask in a dialog whether to go on. Escape, the cross and "Stay here" are a no.
 *
 * @param {Object} texts {title, lines, yes, no} plain texts.
 * @param {HTMLElement} [focus] What has the focus once the dialog has closed.
 * @returns {Object} {answer: Promise<boolean>, close()}
 */
export const askToLeave = (texts, focus) => {
    const escaped = (text) => {
        const span = document.createElement('span');
        span.textContent = text;
        return span.innerHTML;
    };
    let dialog = null;
    let closed = false;
    const answer = ModalSaveCancel.create({
        title: escaped(texts.title),
        body: texts.lines.map((line) => '<p>' + escaped(line) + '</p>').join(''),
        buttons: {save: escaped(texts.yes), cancel: escaped(texts.no)},
        removeOnClose: true,
        returnElement: focus,
    }).then((modal) => new Promise((resolve) => {
        dialog = modal;
        modal.getRoot().on(ModalEvents.save, () => resolve(true));
        modal.getRoot().on(ModalEvents.hidden, () => resolve(false));
        if (closed) {
            modal.destroy();
            resolve(false);
            return;
        }
        modal.show();
    }));
    return {
        answer: answer,
        close: () => {
            closed = true;
            if (dialog) {
                dialog.hide();
            }
        },
    };
};
