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
 * What a guide says when a student asks what to do: the next open main task, worked out from the activity's tasks and the
 * student's own state, as one more reply under the line the guide's scripted conversation opens with. The server's twin, for
 * a character that talks freely, is classes/local/character/story.php. Pure functions.
 *
 * The people of a story guide the visitor through it, so that nobody has to work out like a detective what is going on
 * (2026-12-23).
 *
 * @module     vrroomruntime_builtin/guide
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {doneBy} from 'vrroomruntime_builtin/bodymoves';
import {handledBy} from 'vrroomruntime_builtin/handlesteps';
import {heldBy} from 'vrroomruntime_builtin/held';
import {shadowBy} from 'vrroomruntime_builtin/shadowplay';

const listOf = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);

/** @var {string[]} The strings a guide speaks with (vrroomruntime_builtin). */
export const GUIDE_KEYS = Object.freeze(['guideask', 'guidenext', 'guidenextat', 'guidenextwith', 'guidenextroom', 'guideonward',
    'guideonwardat']);

/**
 * The thing a task's target is: the target itself, the machine whose goal it is ("pizza-machine-goal-g3", the event a
 * machine sends when a goal of its is reached: exhibit.js eventId()), or the thing whose handle is to be worked
 * ("lever-at-down": handlesteps.js) or carried in some way ("tray-spilt": held.js). What really has such an id keeps it.
 *
 * @param {string|null} target The task's target.
 * @param {Object[]} things A room's things ({id, kind}).
 * @returns {Object|null}
 */
export const thingOf = (target, things) => {
    const id = String(target || '');
    return things.find((thing) => String(thing.id) === id)
        || things.find((thing) => thing.kind === 'exhibit' && id.startsWith(`${thing.id}-goal-`))
        || (handledBy(things, id) || heldBy(things, id) || {thing: null}).thing;
};

/**
 * The zone in which a gesture is made that a task asks for ("duck": bodymoves.js); a shadow is cast wherever the lamp is
 * ("beam-hands-two": shadowplay.js).
 *
 * @param {string|null} target The task's target.
 * @param {Object} scene A room.
 * @returns {Object|null} {zone (its document, or null: anywhere in the room)}; null when the room has no such gesture
 */
export const gesturePlace = (target, scene) => {
    const done = doneBy(scene, String(target || ''));
    if (!done && shadowBy(scene, String(target || ''))) {
        return {zone: null};
    }
    return done ? {zone: listOf(scene.zones).find((zone) => String(zone.id) === done.move.zone) || null} : null;
};

/**
 * The person, thing or place a task is done with.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} task The task.
 * @returns {Object} {target (id, '' for none), name, scene (its room, or null)}
 */
const whereOf = (scenes, task) => {
    const ids = [task.target, task.zone].concat(Array.isArray(task.targets) ? task.targets : [])
        .filter((id) => typeof id === 'string' && id);
    for (const id of ids) {
        // The ending of a conversation is "<person>-<ending>".
        const person = id.slice(0, Math.max(0, id.lastIndexOf('-')));
        for (const scene of scenes) {
            const found = listOf(scene.characters).find((c) => String(c.id) === id)
                || listOf(scene.characters).find((c) => String(c.id) === person)
                || thingOf(id, listOf(scene.interactables).concat(listOf(scene.zones)));
            if (found) {
                return {target: String(found.id), name: String(found.name || ''), scene: scene};
            }
            const shadow = shadowBy(scene, id);
            if (shadow && shadow.caster.id !== 'hands') {
                // One needs the cut-out first.
                return {target: shadow.caster.id, name: shadow.caster.name, scene: scene};
            }
            const place = gesturePlace(id, scene);
            if (place) {
                return {target: place.zone ? String(place.zone.id) : '', name: String((place.zone || {}).name || ''), scene: scene};
            }
        }
    }
    return {target: '', name: '', scene: null};
};

/**
 * The way on from a room: an open door to a room that comes after it.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} room The room.
 * @param {Function} gone (thing id) → whether it is not to be had now.
 * @returns {Object|null} {onward: true, target (the door), name}
 */
const wayOn = (scenes, room, gone) => {
    const after = scenes.slice(scenes.indexOf(room) + 1).map((scene) => String(scene.id));
    const door = listOf(room.interactables).find((thing) => thing.kind === 'portal' && thing.target
        && after.includes(String(thing.target.scene)) && !gone(String(thing.id)));
    return door ? {onward: true, target: String(door.id), name: String(door.name || '')} : null;
};

/**
 * The next open main task: the first required one, in the author's order, that can be done now and is not hidden. A guide of a
 * room whose guides speak of it only (its guides: 'room') knows its own tasks, and when none is open there, the way on.
 *
 * @param {Object} about {graph, scenes, open: (task id) → whether it can be done now and shows, gone: (thing id) → whether it
 *     is not to be had now}
 * @param {Object} [me] {sceneid} of the guide.
 * @returns {Object|null} {title, target (id or ''), name, scene (the room it is in, or null)}, or wayOn()
 */
export const nextTask = (about, me = {}) => {
    const scenes = listOf(about.scenes);
    const own = scenes.find((scene) => scene.guides === 'room' && String(scene.id) === String(me.sceneid));
    const open = listOf(about.graph && about.graph.objectives).filter((o) => o.required === true && String(o.title || '').trim()
        && about.open(String(o.id)));
    for (const task of open) {
        const where = whereOf(scenes, task);
        if (!own || where.scene === own) {
            return Object.assign({title: String(task.title).trim()}, where);
        }
    }
    return own ? wayOn(scenes, own, about.gone) : null;
};

/** @var {number} The most replies an opening line has with the guide's own. */
const MOST_REPLIES = 4;

/**
 * What the guide answers.
 *
 * @param {Object|null} task nextTask().
 * @param {Object} me {id, sceneid} of the guide.
 * @param {Object[]} places placesOf() for the guide now: {id, name, words}.
 * @param {Object} words The strings, by key, with {title}, {name}, {words} and {place} in them.
 * @returns {Object|null} {text, gesture, point}; null when nothing is next, or it is with the guide: the talk itself is it
 */
export const answerOf = (task, me, places, words) => {
    if (!task || task.target === String(me.id)) {
        return null;
    }
    const place = places.find((p) => p.id === task.target);
    if (task.onward) {
        return place ? {text: String(words.guideonwardat).replace('{name}', () => place.name).replace('{words}', () => place.words),
            gesture: 'point', point: place.id} : {text: String(words.guideonward), gesture: '', point: undefined};
    }
    const elsewhere = task.scene && String(task.scene.id) !== String(me.sceneid);
    const key = (elsewhere && 'guidenextroom') || (place && 'guidenextat') || (task.name && 'guidenextwith') || 'guidenext';
    const text = String(words[key]).replace('{title}', () => task.title).replace('{name}', () => (place ? place.name : task.name))
        .replace('{words}', () => (place ? place.words : ''))
        .replace('{place}', () => (elsewhere ? String(task.scene.name || '') : ''));
    return key === 'guidenextat' ? {text: text, gesture: 'point', point: place.id} : {text: text, gesture: '', point: undefined};
};

/**
 * A scripted conversation of a guide: under the line it opens with, one more reply, "What should I do now?", when there is
 * something to answer and room for it. In the middle of a talk, or in the very talk the story needs next, it would only
 * disturb. The answer comes with the opening line's own replies under it, and there, behind it, "Where is...?" may stand
 * (places.js withDirections(), asked by hasanswered()). The conversation beneath never hears of it: no line, ending, task or
 * score of its own is touched.
 *
 * @param {Object} source characters.js scriptedSource().
 * @param {Function} answer () → answerOf() now.
 * @param {string} ask The reply's words.
 * @returns {Object} The same {start, choose, answered, again, at, refresh}, and
 *     hasanswered() → whether its answer is what is shown.
 */
export const withGuide = (source, answer, ask) => {
    let line = null;
    // Whether the line shown is the one the talk opened with, and whether the reply is under it.
    let opening = false;
    let offered = false;
    let answered = false;
    const offer = (turn) => {
        line = turn;
        answered = false;
        offered = !!turn && opening && !turn.ending && !turn.asks && turn.replies.length > 0
            && turn.replies.length < MOST_REPLIES && !!answer();
        return offered ? Object.assign({}, turn, {replies: turn.replies.concat(ask)}) : turn;
    };
    const elsewhere = (turn) => {
        opening = false;
        return offer(turn);
    };
    return {
        start: () => {
            opening = true;
            return offer(source.start());
        },
        choose: (index) => {
            if (!offered || index !== line.replies.length) {
                return elsewhere(source.choose(index));
            }
            offered = false;
            answered = true;
            // An item shown belongs to the line when it was said, not to coming back to it.
            return Object.assign({}, line, {shown: '', gesture: '', point: undefined}, answer() || {});
        },
        hasanswered: () => answered,
        // A question asked in the talk (talkquestion.js) goes on as in the source.
        answered: (right) => elsewhere(source.answered(right)),
        again: () => offer(source.again()),
        at: (id) => elsewhere(source.at(id)),
        refresh: () => {
            const now = line && !line.ending && typeof source.refresh === 'function' ? source.refresh() : null;
            if (!now) {
                return null;
            }
            if (answered) {
                line = Object.assign({}, line, now);
                return now;
            }
            return Object.assign({}, now, {replies: offer(Object.assign({}, line, now)).replies});
        },
    };
};
