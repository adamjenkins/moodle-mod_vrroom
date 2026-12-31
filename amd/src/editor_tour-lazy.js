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
 * A person's guided tour (DESIGN-guided-tour-2026-12-22), as the room editor changes it: pure functions, no page.
 *
 * What is stored: tour {along, stops: [{line, at?}]} on the person, over their own conversation. A stop is a line; following
 * first replies from it leads to the next stop (at most MAX_BETWEEN lines between), and from the last one to an ending. A
 * question a stop waits for is the condition of the stop's own first reply. Any reply outside the tour that leads to the
 * first stop starts it.
 *
 * A tour may have several ways instead ({ways: [{stops}]}, a tour in two languages): those are kept as they are written, and
 * only follow a line that is removed (tidyWays()).
 *
 * Nobody writes those replies by hand: retour() puts them right after every change, inside the same undo step.
 *
 * @module     mod_vrroom/editor_tour-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {endingId, MAX_LINES, MAX_REPLIES} from 'mod_vrroom/editor_dialogue-lazy';

/** @var {string[]} How the visitors go along (tours::ALONG): on their own, taken along, must stay with the guide. */
export const ALONG = Object.freeze(['own', 'taken', 'stay']);

/** @var {string[]} How fast a guide goes who takes the visitors along (tours::PACES). */
export const PACES = Object.freeze(['walk', 'run']);

/** @var {number} Most stops of a tour (tours::MAX_STOPS). */
export const MAX_STOPS = 12;

/** @var {number} Most lines between two stops (tours::MAX_BETWEEN). */
export const MAX_BETWEEN = 3;

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * The lines of a person's conversation.
 *
 * @param {Object} c The person.
 * @returns {Object} line id => line
 */
const linesOf = (c) => ((c && c.dialogue && c.dialogue.lines) || {});

/**
 * The stops of a person's tour.
 *
 * @param {Object} c The person.
 * @returns {Object[]} [{line, at?}]
 */
export const stopsOf = (c) => (c && c.tour && Array.isArray(c.tour.stops) ? c.tour.stops.filter((s) => s && s.line) : []);

/**
 * The stops of each way of a tour that has several.
 *
 * @param {Object} c The person.
 * @returns {Object[][]} [] for a tour with one row of stops, or none
 */
export const waysOf = (c) => (c && c.tour && Array.isArray(c.tour.ways) ? c.tour.ways : [])
    .map((way) => (way && Array.isArray(way.stops) ? way.stops.filter((s) => s && s.line) : []));

/**
 * The lines that are stops, of every way.
 *
 * @param {Object} c The person.
 * @returns {string[]}
 */
const stopLines = (c) => stopsOf(c).concat(...waysOf(c)).map((s) => s.line);

/**
 * Whether a line is a stop of the person's tour.
 *
 * @param {Object} c The person.
 * @param {string} line
 * @returns {boolean}
 */
export const isStop = (c, line) => stopLines(c).includes(line);

/**
 * After a change of the conversation under a tour with several ways: a stop whose line is gone is taken out, and a way
 * without stops; one way left is a tour with one row of stops again.
 *
 * @param {Object} c The person (changed).
 */
export const tidyWays = (c) => {
    if (!waysOf(c).length) {
        return;
    }
    const lines = linesOf(c);
    const ways = waysOf(c).map((stops, i) => Object.assign({}, c.tour.ways[i], {stops: stops.filter((s) => lines[s.line])}))
        .filter((way) => way.stops.length);
    if (ways.length > 1) {
        c.tour.ways = ways;
        return;
    }
    delete c.tour.ways;
    if (ways.length) {
        c.tour.stops = ways[0].stops;
    } else {
        delete c.tour;
    }
};

/**
 * The lines the conversation may open on, the one it opens on when no condition holds first.
 *
 * @param {Object} c The person.
 * @returns {string[]}
 */
const openersOf = (c) => {
    const start = c.dialogue ? c.dialogue.start : '';
    return (Array.isArray(start) ? start.map((s) => String((s || {}).line || '')).reverse() : [String(start || '')])
        .filter((id) => linesOf(c)[id]);
};

/**
 * The opening side of the conversation: the lines a visitor can be at before the tour starts.
 *
 * @param {Object} c The person.
 * @param {string[]} stops The lines that are stops: the walk does not go past them.
 * @returns {string[]}
 */
export const openingSide = (c, stops) => {
    const lines = linesOf(c);
    const found = openersOf(c).filter((id) => !stops.includes(id));
    for (let i = 0; i < found.length; i++) {
        (lines[found[i]].replies || []).forEach((r) => {
            if (r.next && lines[r.next] && !stops.includes(r.next) && !found.includes(r.next)) {
                found.push(r.next);
            }
        });
    }
    return found;
};

/**
 * The lines that belong to one stop only: said after it and before another stop, and reached neither from the opening side
 * nor from another stop. The tour may re-point their replies; a line others share stays as it is.
 *
 * @param {Object} c The person.
 * @param {string} id The stop's line.
 * @param {string[]} stops The lines that are stops.
 * @returns {string[]} Line ids, the stop's own first.
 */
export const ownLines = (c, id, stops) => {
    const lines = linesOf(c);
    const after = (from) => {
        const found = [from];
        for (let i = 0; i < found.length; i++) {
            (lines[found[i]].replies || []).forEach((r) => {
                if (r.next && lines[r.next] && !stops.includes(r.next) && !found.includes(r.next)) {
                    found.push(r.next);
                }
            });
        }
        return found;
    };
    const others = new Set(openingSide(c, stops));
    stops.filter((other) => other !== id && lines[other]).forEach((other) => after(other).forEach((line) => others.add(line)));
    return lines[id] ? after(id).filter((line) => line === id || !others.has(line)) : [];
};

/**
 * Where the tour goes on from a stop: following first replies through its own lines, the line and the reply that leads out of
 * them (to a stop, an ending, a line others share, or a line that is gone).
 *
 * @param {Object} c The person.
 * @param {string} id The stop's line.
 * @param {string[]} stops The lines that are stops.
 * @returns {Object|null} {line, reply (null: that line has no reply yet)}; null: more than MAX_BETWEEN lines, or a circle
 */
const onward = (c, id, stops) => {
    const lines = linesOf(c);
    const own = ownLines(c, id, stops);
    let line = id;
    for (let between = 0; own.length && between <= MAX_BETWEEN; between++) {
        const reply = (lines[line].replies || [])[0] || null;
        if (!reply || reply.next === undefined || stops.includes(reply.next) || !own.includes(reply.next)) {
            return {line, reply};
        }
        line = reply.next;
    }
    return null;
};

/**
 * Where following first replies from a line leads: a stop, or an ending ("end:<id>"), or '' for neither.
 *
 * @param {Object} c The person.
 * @param {Object|null} reply The reply to start with.
 * @param {string[]} stops The lines that are stops.
 * @returns {string}
 */
const reaches = (c, reply, stops) => {
    const lines = linesOf(c);
    let r = reply;
    for (let between = 0; r && between <= MAX_BETWEEN; between++) {
        if (r.end !== undefined) {
            return `end:${r.end}`;
        }
        if (stops.includes(r.next)) {
            return r.next;
        }
        r = ((lines[r.next] || {}).replies || [])[0];
    }
    return '';
};

/**
 * The name of the ending a tour finishes with (its first way, where it has several), or '' without one.
 *
 * @param {Object} c The person.
 * @returns {string}
 */
export const endingOf = (c) => {
    const row = waysOf(c)[0] || stopsOf(c);
    const last = linesOf(c)[(row[row.length - 1] || {}).line];
    const end = last ? reaches(c, (last.replies || [])[0], stopLines(c)) : '';
    return end.startsWith('end:') ? end.slice(4) : '';
};

/**
 * Point a reply at the next stop, or, at the last one, at the ending.
 *
 * @param {Object} reply (changed)
 * @param {string} next The next stop's line, or ''.
 * @param {string} ending The ending's id.
 */
const point = (reply, next, ending) => {
    if (next) {
        delete reply.end;
        delete reply.title;
        reply.next = next;
    } else {
        delete reply.next;
        // Only a reply that goes on counts.
        delete reply.counts;
        reply.end = ending;
    }
};

/**
 * Put a new first reply before a stop's own, one that leads on; it waits for what the first one waited for.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {Object} reply The new reply.
 */
const goFirst = (c, i, reply) => {
    const line = linesOf(c)[stopsOf(c)[i].line];
    line.replies = Array.isArray(line.replies) ? line.replies : [];
    if (waitOf(c, i)) {
        reply.when = line.replies[0].when;
        delete line.replies[0].when;
    }
    line.replies.unshift(reply);
};

/**
 * Whether the way out of a stop's own lines is the tour's, not a reply of the author's that goes elsewhere: it led where the
 * tour went before the change (through a line others share, too), its line is gone, or it ended the last stop.
 *
 * @param {Object} c The person.
 * @param {Object|null} out onward()'s, with a reply.
 * @param {string[]} was The stops' lines before the change.
 * @param {number} k The stop's index in was, or -1.
 * @param {string} led Where that reply led (reaches()).
 * @param {string} before Where the tour went from this stop before the change.
 * @returns {boolean}
 */
const isWay = (c, out, was, k, led, before) => !!out && ((out.reply.next !== undefined && !linesOf(c)[out.reply.next])
    || (out.reply.end !== undefined && k >= 0 && k === was.length - 1) || (before !== '' && led === before));

/**
 * Make one stop lead on: every reply of its own lines that led to the next stop (or to the tour's ending) leads to the next
 * stop there is now, and the way of first replies leads there too, with a new reply where there is none that does.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {string[]} was The stops' lines before the change.
 * @param {Object} ending {was, now}: the ending's id before the change and now.
 * @param {Object} words {next, thanks}
 */
const chain = (c, i, was, ending, words) => {
    const lines = linesOf(c);
    const ids = stopsOf(c).map((s) => s.line);
    const all = was.concat(ids);
    const next = ids[i + 1] || '';
    const k = was.indexOf(ids[i]);
    const before = k >= 0 ? was[k + 1] || `end:${ending.was}` : '';
    const [text, other] = next ? [words.next, words.thanks] : [words.thanks, words.next];
    const fresh = () => Object.assign({text: text}, next ? {next: next} : {end: ending.now});
    const lead = (reply) => {
        point(reply, next, ending.now);
        // The words nobody changed follow the stop: "Next" at the last stop thanks, and the other way round.
        reply.text = reply.text === other ? text : reply.text;
    };
    const out = onward(c, ids[i], all);
    const led = out && out.reply ? reaches(c, out.reply, all) : '';
    ownLines(c, ids[i], all).forEach((id) => (lines[id].replies || [])
        .filter((r) => before && (r.next === before || `end:${r.end}` === before)).forEach(lead));
    if (out && !out.reply) {
        // A line said on the way that has no reply yet, or a stop with none.
        lines[out.line].replies = [fresh()];
    } else if (isWay(c, out, was, k, led, before)) {
        lead(out.reply);
    } else if (!out || reaches(c, out.reply, ids) !== (next || `end:${ending.now}`)) {
        goFirst(c, i, fresh());
    }
};

/**
 * The question a stop waits for.
 *
 * @param {Object} c The person.
 * @param {number} i The stop's index.
 * @returns {string} The task's id, or ''.
 */
export const waitOf = (c, i) => {
    const line = linesOf(c)[(stopsOf(c)[i] || {}).line];
    const when = line && line.replies && line.replies[0] ? line.replies[0].when : null;
    return when && typeof when.objective === 'string' ? when.objective : '';
};

/**
 * The ways into the tour lead to the first stop, whichever it is now; with no tour left there are none.
 *
 * @param {Object} c The person (changed).
 * @param {string[]} was The stops' lines before the change.
 * @param {string[]} ids The stops' lines now.
 */
const enter = (c, was, ids) => {
    if (!was.length || was[0] === ids[0]) {
        return;
    }
    const lines = linesOf(c);
    openingSide(c, was.concat(ids)).filter((id) => lines[id].replies).forEach((id) => {
        const line = lines[id];
        if (ids.length) {
            line.replies.filter((r) => r.next === was[0]).forEach((r) => {
                r.next = ids[0];
            });
            return;
        }
        line.replies = line.replies.filter((r) => r.next !== was[0]);
        if (!line.replies.length) {
            delete line.replies;
        }
    });
};

/**
 * Put a person's conversation right after a change of their tour, or of the conversation under it: every stop leads to
 * the next one, the last one ends, and the conversation has a way into the first stop. Reworded replies, the questions
 * waited for and the ending's name are kept; a stop whose line is gone is taken out. No stop left: no tour.
 *
 * @param {Object} c The person (changed).
 * @param {string[]} was The stops' lines before the change, in order ([] for a new tour).
 * @param {Object} words {start, next, thanks, ending}: the words of new replies, and a new ending's name.
 * @param {string} [ending] The ending the tour had before the change (it keeps it).
 * @param {string} [renamed] The name the author gave the ending just now.
 * @returns {Object} {full: [line ids whose replies are more than a line may have]}: such a line must lose one by hand
 */
export const retour = (c, was, words, ending = '', renamed = '') => {
    const lines = linesOf(c);
    const seen = new Set();
    const stops = stopsOf(c).filter((s) => lines[s.line] && !seen.has(s.line) && seen.add(s.line));
    const ids = stops.map((s) => s.line);
    const old = ending || endingId(words.ending) || 'Tour_done';
    const ends = (id) => Object.values(lines).flatMap((line) => line.replies || []).filter((r) => r.end === id);
    // What the student is told of the ending stays, whichever stop is the last.
    const title = (ends(old).find((r) => r.title) || {}).title;
    enter(c, was, ids);
    if (!ids.length) {
        delete c.tour;
        return {full: []};
    }
    c.tour.stops = stops;
    ids.forEach((id, i) => chain(c, i, was, {was: old, now: renamed || old}, words));
    if (title) {
        ends(renamed || old).filter((r) => !r.title).forEach((r) => {
            r.title = title;
        });
    }
    // Any other reply to a stop taken out goes to the one after it.
    was.filter((id) => !ids.includes(id)).forEach((gone) => {
        const after = was.slice(was.indexOf(gone) + 1).find((id) => ids.includes(id)) || ids[ids.length - 1];
        Object.values(lines).forEach((line) => (line.replies || []).filter((r) => r.next === gone).forEach((r) => {
            r.next = after;
        }));
    });
    const opening = openingSide(c, ids);
    if (opening.length && !opening.some((id) => (lines[id].replies || []).some((r) => r.next === ids[0]))) {
        const line = lines[opening[0]];
        line.replies = (line.replies || []).concat([{text: words.start, next: ids[0]}]);
    }
    return {full: ids.concat(opening).filter((id) => (lines[id].replies || []).length > MAX_REPLIES)};
};

/**
 * Before a line said on the tour is removed: the replies that led to it go where it led, so the tour still goes on.
 *
 * @param {Object} c The person (changed).
 * @param {string} id The line (a stop's only in a tour with several ways).
 */
export const passBy = (c, id) => {
    const lines = linesOf(c);
    const stops = stopLines(c);
    const way = ((lines[id] || {}).replies || [])[0];
    if (!way || way.next === id || stopsOf(c).some((s) => s.line === id)
            || !stops.some((stop) => ownLines(c, stop, stops).includes(id))) {
        return;
    }
    Object.values(lines).forEach((line) => (line.replies || []).filter((r) => r.next === id).forEach((r) => {
        delete r.next;
        if (way.end !== undefined) {
            delete r.counts;
        }
        Object.assign(r, way.end === undefined ? {next: way.next} : {end: way.end, ...(way.title ? {title: way.title} : {})});
    }));
};

/**
 * Add a stop at the end of a person's tour (the first one makes the tour): a new line that says the place's name and
 * points at it, so the tour can be tried at once.
 *
 * @param {Object} c The person (changed; with a conversation).
 * @param {Object} place {id, name}
 * @param {Object} words As retour().
 * @returns {boolean} false at the limit of stops or lines
 */
export const addStop = (c, place, words) => {
    const lines = linesOf(c);
    const stops = stopsOf(c);
    if (stops.length >= MAX_STOPS || Object.keys(lines).length >= MAX_LINES) {
        return false;
    }
    let n = stops.length + 1;
    while (lines[`stop${n}`]) {
        n++;
    }
    const id = `stop${n}`;
    lines[id] = {text: String(place.name || place.id), gesture: 'point', point: String(place.id)};
    const was = stops.map((s) => s.line);
    const ending = endingOf(c);
    c.tour = Object.assign({along: 'taken'}, c.tour, {stops: stops.concat([{line: id}])});
    retour(c, was, words, ending);
    return true;
};

/**
 * Take a stop out of the tour, and its line out of the conversation (unless the conversation opens on it).
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {Object} words As retour().
 * @returns {boolean}
 */
export const removeStop = (c, i, words) => {
    const stops = stopsOf(c);
    if (!stops[i]) {
        return false;
    }
    const was = stops.map((s) => s.line);
    const ending = endingOf(c);
    const gone = stops[i].line;
    c.tour.stops = stops.filter((s, k) => k !== i);
    retour(c, was, words, ending);
    if (!openersOf(c).includes(gone)) {
        delete linesOf(c)[gone];
        // Only the last stop of all leaves replies to it: they end the conversation, as removeLine() has it.
        Object.values(linesOf(c)).forEach((line) => (line.replies || []).filter((r) => r.next === gone).forEach((r) => {
            delete r.next;
            delete r.counts;
            r.end = 'End';
        }));
    }
    return true;
};

/**
 * Move a stop up or down.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {number} by -1 up, 1 down.
 * @param {Object} words As retour().
 * @returns {boolean}
 */
export const moveStop = (c, i, by, words) => {
    const stops = stopsOf(c);
    if (!stops[i] || !stops[i + by]) {
        return false;
    }
    const was = stops.map((s) => s.line);
    const ending = endingOf(c);
    const moved = stops.slice();
    [moved[i], moved[i + by]] = [moved[i + by], moved[i]];
    c.tour.stops = moved;
    retour(c, was, words, ending);
    return true;
};

/**
 * Where the guide stands at a stop.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {number[]|null} at [x, y, z], or null: found by the room, near what the line points at.
 * @returns {boolean}
 */
export const standAt = (c, i, at) => {
    const stop = stopsOf(c)[i];
    if (!stop || (at && (at.length !== 3 || !at.every((v) => Number.isFinite(Number(v)))))) {
        return false;
    }
    if (at) {
        stop.at = at.map((v) => Math.round(Number(v) * 100) / 100);
    } else {
        delete stop.at;
    }
    return true;
};

/**
 * The questions a stop can wait for: the activity's question tasks.
 *
 * @param {Object} graph The task graph.
 * @returns {Object[]} [{id, title}]
 */
export const questionsOf = (graph) => (graph && Array.isArray(graph.objectives) ? graph.objectives : [])
    .filter((o) => o && typeof o.id === 'string' && o.type === 'answer_question')
    .map((o) => ({id: o.id, title: String(o.title || o.id)}));

/**
 * Let a stop wait until a question is answered, or for nothing.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The stop's index.
 * @param {string} objective The question's task, or ''.
 * @returns {boolean}
 */
export const waitFor = (c, i, objective) => {
    const line = linesOf(c)[(stopsOf(c)[i] || {}).line];
    if (!line || !line.replies || !line.replies[0]) {
        return false;
    }
    if (objective) {
        line.replies[0].when = {objective: String(objective)};
    } else {
        delete line.replies[0].when;
    }
    return true;
};

/**
 * Forget a task that is being removed: no stop of any tour waits for it any more.
 *
 * @param {Object[]} scenes The activity's scenes (changed).
 * @param {string} objective The task's id.
 */
export const forgetTask = (scenes, objective) => (Array.isArray(scenes) ? scenes : []).forEach((scene) =>
    (scene && Array.isArray(scene.characters) ? scene.characters : []).forEach((c) => stopLines(c).forEach((id) => {
        const first = ((linesOf(c)[id] || {}).replies || [])[0];
        if (first && first.when && first.when.objective === objective) {
            delete first.when;
        }
    })));

/**
 * The task that is done by finishing a person's tour, or null.
 *
 * @param {Object} graph The task graph.
 * @param {Object} c The person.
 * @returns {Object|null}
 */
export const taskOf = (graph, c) => {
    const target = `${c.id}-${endingOf(c)}`;
    return (graph && Array.isArray(graph.objectives) ? graph.objectives : [])
        .find((o) => o && o.type === 'interact' && o.target === target) || null;
};

/**
 * Keep the tour's task on its ending after a change that gave the ending another name.
 *
 * @param {Object} graph The task graph (changed).
 * @param {string} person The person's id.
 * @param {string} from The ending before.
 * @param {string} to The ending now.
 */
export const renameEnding = (graph, person, from, to) => {
    if (from && to && from !== to) {
        (graph && Array.isArray(graph.objectives) ? graph.objectives : [])
            .filter((o) => o && o.type === 'interact' && o.target === `${person}-${from}`).forEach((o) => {
                o.target = `${person}-${to}`;
            });
    }
};

/**
 * After the last stop is gone: the tour's task goes too, unless another reply still has its ending.
 *
 * @param {Object} graph The task graph (changed).
 * @param {Object} c The person, without a tour.
 * @param {string} ending The ending the tour had.
 * @returns {string} The task's id, or '' when none was removed.
 */
export const dropTask = (graph, c, ending) => {
    if (!ending || stopLines(c).length
            || Object.values(linesOf(c)).some((line) => (line.replies || []).some((r) => r.end === ending))) {
        return '';
    }
    const list = graph && Array.isArray(graph.objectives) ? graph.objectives : [];
    const i = list.findIndex((o) => o && o.type === 'interact' && o.target === `${c.id}-${ending}`);
    return i < 0 ? '' : String(list.splice(i, 1)[0].id);
};

/**
 * A copy of a person's tour lines, as a list for the form.
 *
 * @param {Object} c The person.
 * @returns {Object[]} [{line, text, point, at, wait, other}] (other: it waits for something else than a question)
 */
export const rowsOf = (c) => stopsOf(c).map((stop, i) => {
    const line = linesOf(c)[stop.line] || {};
    return {line: stop.line, text: String(line.text || ''), point: line.point === undefined ? null : clone(line.point),
        at: Array.isArray(stop.at) ? stop.at.slice() : null, wait: waitOf(c, i),
        other: !!((line.replies || [])[0] || {}).when && !waitOf(c, i)};
});
