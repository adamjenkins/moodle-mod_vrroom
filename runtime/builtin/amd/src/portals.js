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
 * - isOneWay(scenes, graph, from, to, used): whether nothing leads back from a room: every portal and every rule that moves
 *   the visitor is followed from the room beyond, locked ones and doors a rule shows later included. What is not certain
 *   to lead back does not count: better a question too many than a way back that is none.
 * - tasksLeftIn(objectives, graph, scene, except): the required tasks still open in a room.
 * - createPortalWalk(options): each frame, whether the visitor's body has just crossed a portal's opening. Only a crossing
 *   counts, not standing near or passing beside; a portal one is put down in or right in front of does nothing until one
 *   has stepped away from it. A portal against a wall, which nobody can cross, is gone through by pushing straight at it.
 * - askToLeave(texts): the question as a Moodle dialog (a headset has xrpanel.js ask()).
 *
 * @module     vrroomruntime_builtin/portals
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import ModalEvents from 'core/modal_events';
import ModalSaveCancel from 'core/modal_save_cancel';
import {gesturePlace, thingOf} from 'vrroomruntime_builtin/guide';
import {spelledOut} from 'vrroomruntime_builtin/shuffles';
import {isDecal} from 'vrroomruntime_builtin/util';

/** Width of a portal with none of its own, and its height (m), as scenebuilder.js draws it. */
const SIZE = {width: 1.2, height: 2.2};

/** Put down this near a portal's opening (in front or behind, and to the side of it), one is in it (m). */
const NEAR = {depth: 0.8, side: 0.3};

/** Further than this from it, one has left it (m). */
const LEFT = 1;

/** A jump that lands this near the opening goes through (m). */
const LANDING = 0.5;

/** The chest may pass this much under the opening's foot (m): a flier's eyes still go through it. */
const UNDER = 0.6;

/** A longer way in one frame is no walking (m): something else moved the visitor. */
const LONGEST = 3;

/**
 * A portal nobody can cross, a wall behind it: gone through by one who pushes straight at it (this share of the step asked
 * for) this near (m) and gets hardly any further (this share of it).
 */
const PUSH = {straight: 0.8, reach: 0.8, stopped: 0.25};

/** Nothing solid may be between the body and an opening at these heights from the chest (m). */
const BODY = [-0.75, -0.35, 0.3];

/** A portal set this deep in a wall's face is still in front of it (m). */
const SKIN = 0.05;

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
        || Array.from(ids).some((id) => thingOf(id, listOf(scene.interactables)) || gesturePlace(id, scene))
        || Array.from(ids).some((id) => people.some((person) => id.startsWith(person + '-')));
};

/**
 * The rooms where a task can be done: by the things it names, the hotspot of its question, or the tasks of its sequence.
 *
 * @param {Object[]} scenes The rooms to look in.
 * @param {Object} graph The activity's graph.
 * @param {string} id The task.
 * @param {string[]} [above] The sequences it was reached by.
 * @returns {Object[]}
 */
const roomsOfTask = (scenes, graph, id, above = []) => {
    const task = listOf(graph && graph.objectives).find((o) => String(o.id) === String(id));
    if (!task || above.includes(String(id))) {
        return [];
    }
    const ids = idsIn(task, new Set(), WORDS.concat('type'));
    const slot = task.slot;
    const steps = Array.from(ids).flatMap((one) => roomsOfTask(scenes, graph, one, above.concat(String(id))));
    return scenes.filter((scene) => steps.includes(scene) || holdsAny(scene, ids)
        || (slot !== null && slot !== undefined && listOf(scene.interactables).some((item) => item.content
            && item.content.question !== null && item.content.question !== undefined
            && Number(item.content.question) === Number(slot))));
};

/** Triggers that come in whatever room the visitor is. */
const ANYWHERE = ['time_reached', 'meter', 'all_required_completed'];

/**
 * The rooms a rule can fire in. None for the start of an attempt, and for one that names nothing known: a way back that
 * is not certain is none, so the visitor is asked.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} graph Its graph.
 * @param {Object} rule The rule.
 * @returns {Object[]}
 */
const roomsOfRule = (scenes, graph, rule) => {
    const on = rule.on || {};
    if (ANYWHERE.includes(on.on)) {
        return scenes;
    }
    if (on.objective !== undefined) {
        // Of several tasks any may be the last.
        return [on.objective].concat(listOf(on.and)).flatMap((id) => roomsOfTask(scenes, graph, id));
    }
    const ids = idsIn(on, new Set());
    return on.on === 'start' ? [] : scenes.filter((scene) => holdsAny(scene, ids));
};

/**
 * Whether a portal can be there at all: not one hidden from the start, or closed by a rule, that no rule shows.
 *
 * @param {Object} graph The activity's graph.
 * @param {string} id The portal.
 * @returns {boolean}
 */
const canOpen = (graph, id) => {
    const does = (what) => listOf(graph && graph.rules).some((rule) => listOf(rule && rule.actions)
        .some((action) => action && action.do === what && String(action.target) === String(id)));
    return does('show') || !(listOf(graph && graph.hidden).map(String).includes(String(id)) || does('hide'));
};

/**
 * The rooms one can go to from each room, by its portals and by the rules that move the visitor.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} plan Its graph.
 * @param {Set} [used] The rules that have moved the visitor already in this attempt: once only, unless they say otherwise.
 * @returns {Map} room id → Set of room ids
 */
export const waysBetween = (scenes, plan, used = new Set()) => {
    const graph = spelledOut(plan);
    const ways = new Map(listOf(scenes).map((scene) => [String(scene.id), new Set()]));
    listOf(scenes).forEach((scene) => listOf(scene.interactables).forEach((item) => {
        if (item && item.kind === 'portal' && item.target && item.target.scene && canOpen(graph, item.id)) {
            ways.get(String(scene.id)).add(String(item.target.scene));
        }
    }));
    listOf(graph && graph.rules).filter((rule) => rule && (rule.once === false || !used.has(String(rule.id)))).forEach((rule) => {
        const goals = listOf(rule.actions).filter((action) => action && action.do === 'teleport' && !action.character)
            .map((action) => listOf(scenes).find((s) => listOf(s.spawn).some((sp) => String(sp.id) === String(action.target))))
            .filter((scene) => !!scene);
        if (goals.length) {
            roomsOfRule(scenes, graph, rule).forEach((scene) => goals.forEach((goal) => {
                ways.get(String(scene.id)).add(String(goal.id));
            }));
        }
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
 * @param {Set} [used] The rules used up (waysBetween).
 * @returns {boolean} False for the same room, and for a room the activity does not have.
 */
export const isOneWay = (scenes, graph, from, to, used) => {
    const ways = waysBetween(scenes, graph, used);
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
 * @param {Object} [seen] {hidden: Set of ids the visitor is not shown, collected: Set of things used or picked up}
 * @returns {number}
 */
export const tasksLeftIn = (objectives, graph, scene, except, seen = {}) => listOf(objectives).filter((o) => {
    if (!o.required || o.status === 'completed' || (o.target && String(o.target) === String(except))
            || (seen.hidden && seen.hidden.has(o.id))) {
        return false;
    }
    const task = listOf(graph && graph.objectives).find((one) => String(one.id) === String(o.id)) || {};
    if (task.type === 'collect' && seen.collected && Array.isArray(task.targets)) {
        return holdsAny(scene, new Set(task.targets.map(String).filter((id) => !seen.collected.has(id))));
    }
    return roomsOfTask([scene], graph, o.id).length > 0;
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
    return Math.abs(x) <= size.width / 2 && y >= -UNDER && y <= size.height;
};

/**
 * Whether nothing solid, and nobody of the room, is between two points: looked at from both ends, as a room's walls may
 * have one side only.
 *
 * @param {Object} THREE The three.js module.
 * @param {Function} obstacles () → the meshes nobody walks through.
 * @param {Function} posts () → [{x, z, r, y0, y1}] who and what stands in the way.
 * @returns {Function} (from, to) → boolean; points are [x, y, z] in the world
 */
export const createOpenBetween = (THREE, obstacles, posts) => {
    const ray = new THREE.Raycaster();
    return (from, to) => {
        const start = new THREE.Vector3(...from);
        const way = new THREE.Vector3(...to).sub(start);
        const far = way.length() - SKIN;
        if (far <= 0) {
            return true;
        }
        way.normalize();
        const solids = obstacles().filter((mesh) => !isDecal(mesh));
        const hits = (point, direction) => {
            ray.set(point, direction);
            ray.far = far;
            return ray.intersectObjects(solids, false).length > 0;
        };
        return !hits(start, way) && !hits(start.clone().addScaledVector(way, far), way.clone().negate())
            && !posts().some((post) => {
                const along = Math.max(0, Math.min(far, (post.x - from[0]) * way.x + (post.z - from[2]) * way.z));
                return from[1] > post.y0 && from[1] < post.y1
                    && Math.hypot(from[0] + way.x * along - post.x, from[2] + way.z * along - post.z) < post.r;
            });
    };
};

/**
 * Watch the visitor's body for a portal it goes through.
 *
 * @param {Object} options portals() → [{id, item, ...}] the ones shown; body() → [x, y, z] the visitor's chest in the
 *     world, or null when there is nobody to walk; feet() → [x, y, z]; toLocal(portal, point) → [x, y, z] in the portal's
 *     own axes; toWorld(portal, point) → [x, y, z]; want() → [x, z] the step asked for since
 *     the last frame, or null; open(from, to) → whether nothing solid is between two points; blocked() → whether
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
    // The portals that work again only once the visitor has left them.
    let waiting = new Set();
    // The same as it was before the room put the visitor somewhere: a jump of their own is made that way on the screen.
    let before = null;
    let shown = new Set();

    const isNear = (portal, at) => {
        const size = sizeOf(portal.item);
        return Math.abs(at[2]) <= NEAR.depth && Math.abs(at[0]) <= size.width / 2 + NEAR.side
            && at[1] >= -UNDER && at[1] <= size.height + 1;
    };
    const hasLeft = (portal, at) => {
        const size = sizeOf(portal.item);
        return Math.abs(at[2]) > LEFT || Math.abs(at[0]) > size.width / 2 + LEFT / 2
            || at[1] < -UNDER || at[1] > size.height + 1;
    };

    /**
     * Whether nothing solid is between the body and the portal's opening right in front of it.
     *
     * @param {Object} portal The portal.
     * @param {number[]} now The chest in the world.
     * @param {number[]} at The chest in the portal's axes.
     * @returns {boolean}
     */
    const reaches = (portal, now, at) => BODY.every((up) => options.open([now[0], now[1] + up, now[2]],
        options.toWorld(portal, [at[0], at[1] + up, 0])));

    /**
     * Whether the visitor pushes straight at an opening that something behind it keeps them from crossing.
     *
     * @param {Object} portal The portal.
     * @param {number[]} from Where the chest was, in its axes.
     * @param {number[]} at Where it is, in its axes.
     * @param {number[]} now Where it is, in the world.
     * @param {number[]|null} want The step asked for, [x, z] in the world.
     * @returns {boolean}
     */
    const pushes = (portal, from, at, now, want) => {
        const size = sizeOf(portal.item);
        if (!want || Math.abs(at[2]) > PUSH.reach || Math.abs(at[0]) > size.width / 2 || at[1] < -UNDER || at[1] > size.height) {
            return false;
        }
        const goal = options.toLocal(portal, [now[0] + want[0], now[1], now[2] + want[1]]);
        const side = at[2] >= 0 ? 1 : -1;
        const inwards = (at[2] - goal[2]) * side;
        const asked = Math.hypot(goal[0] - at[0], goal[2] - at[2]);
        return asked > 1e-4 && inwards >= PUSH.straight * asked && (from[2] - at[2]) * side <= PUSH.stopped * inwards
            && reaches(portal, now, at);
    };

    const goesThrough = (portal, from, at, now, want) => crosses(from, at, sizeOf(portal.item))
        || pushes(portal, from, at, now, want);

    return {
        /** Each frame. */
        update() {
            const now = options.body();
            const want = options.want();
            if (!now) {
                last = null;
                return;
            }
            const portals = options.portals();
            const from = last;
            before = null;
            last = now;
            let near = false;
            let found = null;
            const walked = from && !fresh && !options.blocked()
                && Math.hypot(now[0] - from[0], now[1] - from[1], now[2] - from[2]) <= LONGEST;
            portals.forEach((portal) => {
                const at = options.toLocal(portal, now);
                const isnear = isNear(portal, at);
                near = near || isnear;
                if (isnear && (fresh || !shown.has(portal.id))) {
                    waiting.add(portal.id);
                }
                if (waiting.has(portal.id)) {
                    if (hasLeft(portal, at)) {
                        waiting.delete(portal.id);
                    }
                } else if (walked && !found && goesThrough(portal, options.toLocal(portal, from), at, now, want)) {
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
            before = before || waiting;
            waiting = new Set();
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
            waiting = before || waiting;
            before = null;
            if (!from || !now || options.blocked()) {
                return;
            }
            const portal = options.portals().find((one) => {
                const size = sizeOf(one.item);
                const at = options.toLocal(one, now);
                if (waiting.has(one.id)) {
                    // One they were put down in, or stayed at: this jump is how they leave it.
                    if (hasLeft(one, at)) {
                        waiting.delete(one.id);
                    }
                    return false;
                }
                const start = options.toLocal(one, from);
                if (crosses(start, at, size)) {
                    const share = start[2] / (start[2] - at[2]);
                    const middle = options.toWorld(one, [0, 1, 2].map((i) => start[i] + (at[i] - start[i]) * share));
                    return options.open(from, middle) && options.open(now, middle);
                }
                return Math.abs(at[0]) <= size.width / 2 && at[1] >= -UNDER && at[1] <= size.height
                    && Math.abs(at[2]) <= LANDING && reaches(one, now, at);
            });
            if (portal) {
                options.through(portal, feet);
            }
        },

        /**
         * "Stay here": moved back in front of the portal, the visitor is asked again on walking into it again; left where
         * they are, once they have stepped away from it.
         *
         * @param {string} id The portal.
         * @param {boolean} moved Whether they were moved back.
         */
        stay(id, moved) {
            last = null;
            if (!moved) {
                waiting.add(id);
            }
        },
    };
};

/**
 * Ask in a dialog whether to go on. Escape, the cross and "Stay here" are a no.
 *
 * @param {Object} texts {title, lines, yes, no} plain texts.
 * @param {HTMLElement} [focus] What has the focus once the dialog has closed.
 * @param {Function} [onopen] Called once it is open.
 * @returns {Object} {answer: Promise<boolean>, close()}
 */
export const askToLeave = (texts, focus, onopen = () => undefined) => {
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
        // The room lets go of the keyboard, and the filled window closes, on an Escape nobody has used: this one is used.
        modal.getRoot()[0].addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
            }
        }, true);
        modal.getRoot().on(ModalEvents.save, () => resolve(true));
        modal.getRoot().on(ModalEvents.hidden, () => resolve(false));
        if (closed) {
            modal.destroy();
            resolve(false);
            return;
        }
        modal.show();
        onopen();
    }));
    // The browser takes Escape for itself in full screen: leaving full screen is a no as well.
    const left = () => {
        if (!document.fullscreenElement && !document.webkitFullscreenElement && dialog) {
            dialog.hide();
        }
    };
    const events = ['fullscreenchange', 'webkitfullscreenchange'];
    events.forEach((name) => document.addEventListener(name, left));
    const over = () => events.forEach((name) => document.removeEventListener(name, left));
    answer.then(over, over).catch(over);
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
