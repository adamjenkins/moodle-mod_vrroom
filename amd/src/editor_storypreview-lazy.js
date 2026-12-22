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
 * The Story tab's "Preview from here" (editor_story registerPreview): the teacher preview opened in a new tab with the
 * unsaved document, starting at a time, a task or a person of the flow, the steps before it counted as done in that
 * preview only (the runtime's previewstate applyStart(): preview events, kept in the page, never sent; a preview has
 * no attempt).
 *
 * What counts as before, from the story itself (startPlan()):
 * - a task: its "after" tasks, each with what it needs, and how the person whose conversation completes it opens;
 * - a person: how they open. Their openings are tried in order and the first that holds is said, so the one taken is
 *   the first the steps before can bring about: not one that needs their own conversation finished, not one after a
 *   deadline (the gate is closed), not one only the student can bring about (a course activity, a thing, a place);
 * - a time: the clock at it.
 * A conversation's ending is done as it is when the conversation ends (its 'interacted' event: the task it completes,
 * and the ending a later opening asks for); another task is done as a preview task. What the preview cannot bring
 * about is listed (unmet), never guessed.
 *
 * @module     mod_vrroom/editor_storypreview-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BACKGROUND, endingOf, storySceneOf} from 'mod_vrroom/editor_storyflow-lazy';

/** @var {string} sessionStorage key (+ cmid) the new tab reads the draft and its start from (runtime launch.js). */
export const PREVIEW_KEY = 'mod_vrroom_story_preview_';

/** @var {number} Seconds short of a deadline a preview from it starts: at the deadline the attempt ends (missed). */
export const DEADLINE_LEAD = 30;

/** @var {string[]} The flow's items a preview starts from. */
export const KINDS = Object.freeze(['time', 'objective', 'person']);

/**
 * What it takes to bring about something: steps in order, times the clock must reach, what cannot be brought about.
 *
 * @param {Object[]} [steps] [{ending}|{objective}]
 * @param {string[]} [times]
 * @param {Object[]} [unmet] The conditions the preview cannot bring about.
 * @param {boolean} [late] It needs a deadline passed.
 * @returns {Object}
 */
const need = (steps = [], times = [], unmet = [], late = false) => ({steps, times, unmet, late});

/**
 * Two needs together: the first's steps first, each step once.
 *
 * @param {Object} a
 * @param {Object} b
 * @returns {Object}
 */
const both = (a, b) => {
    const key = (s) => (s.ending !== undefined ? 'e:' + s.ending : 'o:' + s.objective);
    const steps = a.steps.slice();
    b.steps.forEach((s) => {
        if (!steps.some((t) => key(t) === key(s))) {
            steps.push(s);
        }
    });
    return need(steps, [...new Set([...a.times, ...b.times])], [...a.unmet, ...b.unmet], a.late || b.late);
};

/**
 * Whether a need can be met here without a deadline passing.
 *
 * @param {Object} n
 * @returns {boolean}
 */
const clean = (n) => !n.unmet.length && !n.late;

/**
 * What an item of the flow needs before it, and where the preview starts for it.
 *
 * @param {Object|null} from {kind, id}
 * @param {Object} story {taskOf(id), before(task), opening(person), characters} (startPlan's)
 * @returns {Object} {n: the need, place: {kind, id}|null}
 */
const startOf = (from, story) => {
    const kind = from && from.kind;
    const id = from ? String(from.id) : '';
    if (kind === 'time') {
        return {n: need([], [id]), place: null};
    }
    if (kind === 'objective') {
        const o = story.taskOf(id);
        return o ? {n: story.before(o), place: {kind: 'objective', id: id}} : {n: need(), place: null};
    }
    const person = kind === 'person' && id !== BACKGROUND ? story.characters.find((c) => c && c.id === id) : null;
    return person ? {n: story.opening(person), place: {kind: 'person', id: id}} : {n: need(), place: null};
};

/**
 * Where a preview of a document starts for an item of its flow, and what is done before it.
 *
 * @param {Object} doc The editor document (vrroom-editdoc/1: scenes, graph); not changed.
 * @param {Object} from {kind: 'time'|'objective'|'person', id}
 * @returns {Object} {from, steps: [{ending}|{objective}] in order, time: the clock time to be at or null, lead: seconds
 *     short of it (a deadline, DEADLINE_LEAD) or 0, place:
 *     {kind: 'objective'|'person', id} or null (the room's start), unmet: [conditions the preview cannot bring about]}
 */
export const startPlan = (doc, from) => {
    const scene = storySceneOf(doc || {});
    const characters = scene && Array.isArray(scene.characters) ? scene.characters : [];
    const graph = (doc && doc.graph) || {};
    const objectives = Array.isArray(graph.objectives) ? graph.objectives.filter((o) => o && typeof o.id === 'string') : [];
    const clock = scene && scene.clock && typeof scene.clock === 'object' ? scene.clock : {};
    const times = clock.times && typeof clock.times === 'object' ? clock.times : {};
    const deadlines = Array.isArray(clock.deadlines) ? clock.deadlines : [];
    const visiting = new Set();

    const taskOf = (id) => objectives.find((o) => o.id === id) || null;
    const endingTask = (ending) => objectives.find((o) => o.type === 'interact' && o.target === ending) || null;
    const stepOf = (o) => (o.type === 'interact' && endingOf(characters, o.target) ? {ending: o.target} : {objective: o.id});

    // What a condition takes. Logic: all of a list; the first alternative of an "any" that can be met; "not" holds at
    // the start, when nothing is done.
    const ofCondition = (c) => {
        if (Array.isArray(c)) {
            return c.reduce((n, part) => both(n, ofCondition(part)), need());
        }
        if (!c || typeof c !== 'object') {
            return need();
        }
        if (Array.isArray(c.all)) {
            return ofCondition(c.all);
        }
        if (Array.isArray(c.any)) {
            const options = c.any.map(ofCondition);
            return options.find(clean) || options[0] || need();
        }
        if (Object.prototype.hasOwnProperty.call(c, 'not')) {
            return need();
        }
        if (Object.prototype.hasOwnProperty.call(c, 'time')) {
            return c.is === 'before' ? need() : need([], [String(c.time)], [], deadlines.includes(c.time));
        }
        if (typeof c.ending === 'string') {
            return ofEnding(c.ending);
        }
        if (typeof c.objective === 'string') {
            return ofTask(c.objective);
        }
        return need([], [], [c]);
    };
    // A task done: what it needs, then itself.
    const ofTask = (id) => {
        if (visiting.has('o:' + id)) {
            // The task being worked out (a loop of "after"s, or the item itself): not done before itself.
            return need();
        }
        const o = taskOf(id);
        if (!o) {
            return need([], [], [{objective: id}]);
        }
        return both(before(o), need([stepOf(o)]));
    };
    // A conversation's ending: the task it completes (if any), else the person opened and the ending.
    const ofEnding = (ending) => {
        const o = endingTask(ending);
        if (o) {
            return ofTask(o.id);
        }
        const who = endingOf(characters, ending);
        return who ? both(opening(who.person), need([{ending: ending}])) : need([], [], [{ending: ending}]);
    };
    // What a task needs before it: its "after" tasks, and the opening of the person whose conversation completes it.
    const before = (o) => {
        if (visiting.has('o:' + o.id)) {
            return need();
        }
        visiting.add('o:' + o.id);
        const after = o.unlock && Array.isArray(o.unlock.after) ? o.unlock.after : [];
        let n = after.reduce((acc, id) => both(acc, ofTask(String(id))), need());
        const who = o.type === 'interact' ? endingOf(characters, o.target) : null;
        if (who) {
            n = both(n, opening(who.person));
        }
        visiting.delete('o:' + o.id);
        return n;
    };
    // How a person opens: the first of their openings, in order, the steps before can bring about.
    const opening = (person) => {
        if (!person || visiting.has('p:' + person.id)) {
            return need();
        }
        const start = person.dialogue && Array.isArray(person.dialogue.start) ? person.dialogue.start : [];
        const own = (c) => JSON.stringify(c || null).includes('"ending":"' + person.id + '-');
        visiting.add('p:' + person.id);
        let chosen = null;
        let blocked = null;
        for (const entry of start) {
            if (!entry || !entry.when) {
                // An opening with no condition: the ones after it are never said.
                break;
            }
            if (own(entry.when)) {
                continue;
            }
            const n = ofCondition(entry.when);
            if (clean(n)) {
                chosen = n;
                break;
            }
            blocked = blocked || (n.unmet.length ? n : null);
        }
        visiting.delete('p:' + person.id);
        return chosen || (blocked ? need([], [], blocked.unmet) : need());
    };

    const {n, place} = startOf(from, {taskOf, before, opening, characters});
    // The latest time it needs; a time not on the clock is left out.
    const known = n.times.filter((t) => typeof times[t] === 'number' && Number.isFinite(times[t]));
    const time = known.reduce((best, t) => (best === null || times[t] > times[best] ? t : best), null);
    const lead = time !== null && deadlines.includes(time) ? DEADLINE_LEAD : 0;
    return {from: from || null, steps: n.steps, time: time, lead: lead, place: place, unmet: n.unmet};
};

/**
 * A function that opens a preview of the unsaved document in a new tab, or null where there is none (a plugin embedding
 * the editor has no view page).
 *
 * @param {Object} api The editor's api {own, cmid}.
 * @param {Object} info The editor's info {viewurl: the activity's view page}.
 * @returns {Function|null} (doc, from, more): from as startPlan(); more is added to the plan, such as tour: [person, line]
 *     (a guide's tour, started at that stop)
 */
export const opener = (api, info) => {
    const cmid = api && api.own ? api.cmid : 0;
    const viewurl = info ? info.viewurl : '';
    if (!cmid || !viewurl) {
        return null;
    }
    return (doc, from, more = {}) => {
        const plan = Object.assign(startPlan(doc, from), more);
        try {
            window.sessionStorage.setItem(PREVIEW_KEY + cmid, JSON.stringify({document: doc, plan: plan}));
        } catch (e) {
            // No room in sessionStorage (a very large document): the activity's page opens as it is.
            window.sessionStorage.removeItem(PREVIEW_KEY + cmid);
        }
        const url = new URL(viewurl, window.location.href);
        url.searchParams.set('storypreview', '1');
        window.open(url.href, '_blank');
    };
};

/**
 * A function that tries a guide's tour in a preview, or null where there is none (opener()).
 *
 * @param {Object} api As opener().
 * @param {Object} info As opener().
 * @param {Function} docOf Gives the document being edited.
 * @returns {Function|null} (person, line): the guide's id and the line of the stop to start at (the first: the whole tour)
 */
export const tourTrier = (api, info, docOf) => {
    const open = opener(api, info);
    return open && ((person, line) => open(docOf(), {kind: 'person', id: person}, {tour: [person, line]}));
};

/**
 * Register "Preview from here" on the Story tab (editor_story registerPreview): the preview opens in a new tab with the
 * unsaved document and the start (the view page reads them from this tab's sessionStorage, copied to the new tab). Only
 * for an activity's own editor (api.own): a plugin embedding the editor has no view page to preview on.
 *
 * @param {Object} story editor_story's {registerPreview}
 * @param {Object} api The editor's api {own, cmid}.
 * @param {Object} info The editor's info {viewurl: the activity's view page}.
 */
export const init = (story, api, info) => {
    const open = opener(api, info);
    if (!story || typeof story.registerPreview !== 'function' || !open) {
        return;
    }
    story.registerPreview({
        kinds: KINDS.slice(),
        // Not the background people's box: there is nobody in it to start at (editor_story, when it asks).
        accepts: (node) => !!node && node.id !== BACKGROUND,
        open: (doc, from) => open(doc, from),
    });
};
