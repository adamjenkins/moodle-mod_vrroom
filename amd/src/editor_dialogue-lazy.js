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
 * A character's conversation as a teacher edits it (the room editor's form, editor_characters.js): pure functions over
 * the scene's dialogue {start, lines: {id: {text, gesture?, point?, glitch?: {kind, text, lang?},
 * replies?: [{text, next, counts?} | {text, end}]}}}, with
 * the same limits as scene_validator.
 *
 * A line can ask one of the activity's questions: {text, asks: <slot>, replies: [{on: 'right', text: '', next | end},
 * {on: 'wrong', text: '', next | end}]}, always those two ways on, in that order. Its text may be empty: the room then
 * shows the question's own.
 *
 * Endings are named by the teacher ("Checked in"); they are stored as ids with underscores for spaces ("Checked_in")
 * and shown back with spaces. A reached ending is the task target '<character id>-<ending>'.
 *
 * @module     mod_vrroom/editor_dialogue-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Most lines, replies to a line, characters of a text (scene_validator MAX_LINES, MAX_REPLIES, MAX_LINE_TEXT). */
export const MAX_LINES = 30;
export const MAX_REPLIES = 4;
export const MAX_TEXT = 1000;

/** @var {string[]} How a line may come through wrong the first time (scene_validator::GLITCHES). */
export const GLITCHES = Object.freeze(['garbled', 'fast', 'language', 'static']);

/** @var {string[]} What a reply may count as, as the form offers it (counted::STRATEGIES; a file may name others). */
export const STRATEGIES = Object.freeze(['ask-again', 'slower', 'not-understood', 'check-understanding', 'ask-for-help',
    'recast', 'encourage', 'persuade']);

/** @var {string[]} Those the AI listens for in what a student says (counted::HEARD). */
const HEARD = Object.freeze(['ask-again', 'slower', 'not-understood']);

/** @var {string[]} The two ways on from a line that asks a question, in the order they are stored. */
export const WAYS = Object.freeze(['right', 'wrong']);

/** @var {RegExp} An id of a line or an ending (scene_validator ID_PATTERN). */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The title an ending has for the student, of a reply that ends the talk.
 *
 * @param {Object} reply The reply, or a way on.
 * @returns {Object} {title}, or {} without one
 */
const titleOfEnd = (reply) => (typeof reply.title === 'string' && reply.title.trim() !== '' ? {title: reply.title} : {});

/**
 * One way on from a line that asks, leading where a reply led; nowhere yet (next: '') without one.
 *
 * @param {string} on 'right' or 'wrong'.
 * @param {Object} [reply] The reply whose target it takes.
 * @returns {Object}
 */
const wayOn = (on, reply) => Object.assign({on: on, text: ''},
    reply && reply.end !== undefined ? {end: String(reply.end), ...titleOfEnd(reply)}
        : {next: String((reply && reply.next) || '')});

/**
 * What makes a line one that asks a question: its slot and its two ways on.
 *
 * @param {Object} line The line.
 * @returns {Object} {asks, replies}
 */
const cleanAsking = (line) => {
    const replies = Array.isArray(line.replies) ? line.replies : [];
    return {asks: Number(line.asks) || 0, replies: WAYS.map((on) => wayOn(on, replies.find((r) => r && r.on === on)))};
};

/**
 * A copy of an ordinary reply, with only what a reply may have.
 *
 * @param {Object} r The reply.
 * @returns {Object}
 */
const cleanReply = (r) => {
    const reply = r.end !== undefined ? {text: String(r.text || ''), end: String(r.end), ...titleOfEnd(r)}
        : {text: String(r.text || ''), next: String(r.next || '')};
    // Carry and show: a reply offered by condition (when) or showing an item (show) keeps both, so
    // saving the conversation here never drops them (DESIGN-carry-and-show §2; agreed with VRRoom).
    if (r.when !== undefined && r.when !== null) {
        reply.when = JSON.parse(JSON.stringify(r.when));
    }
    if (typeof r.show === 'string' && r.show !== '') {
        reply.show = r.show;
    }
    if (typeof r.counts === 'string' && r.counts !== '' && r.end === undefined) {
        reply.counts = r.counts;
    }
    return reply;
};

/**
 * A copy of a dialogue, made whole: a start line that exists, replies as lists.
 *
 * A start chosen by condition (a list [{when, line}, ..., {line}], DESIGN-airport-round §5) is kept as starts, and the
 * form opens on its last entry's line (the one that holds when nothing else does); saved() puts it back.
 *
 * @param {Object|null} dialogue The dialogue.
 * @param {string} [first] The text of a new first line.
 * @returns {Object}
 */
export const normalise = (dialogue, first = '') => {
    const lines = {};
    const source = dialogue && dialogue.lines && typeof dialogue.lines === 'object' ? dialogue.lines : {};
    Object.keys(source).forEach((id) => {
        const line = source[id] || {};
        lines[id] = {text: String(line.text || '')};
        if (line.gesture) {
            lines[id].gesture = String(line.gesture);
        }
        if (line.point !== undefined && line.point !== null && line.point !== '') {
            // What a pointing line points at (a door zone, a thing, or [x, y, z]): kept, so saving here never drops it.
            lines[id].point = JSON.parse(JSON.stringify(line.point));
        }
        if (line.lead === true && line.gesture === 'point' && typeof line.point === 'string') {
            // "Lead the way" there, not only a point at it.
            lines[id].lead = true;
        }
        if ((line.asks ?? null) !== null) {
            // It asks a question: exactly two ways on. One that is missing leads nowhere yet, and problems() says so.
            Object.assign(lines[id], cleanAsking(line));
            return;
        }
        if (line.glitch && typeof line.glitch === 'object') {
            lines[id].glitch = Object.assign({kind: String(line.glitch.kind || ''), text: String(line.glitch.text || '')},
                line.glitch.lang ? {lang: String(line.glitch.lang)} : {});
        }
        if (Array.isArray(line.replies) && line.replies.length) {
            lines[id].replies = line.replies.map(cleanReply);
        }
    });
    const list = dialogue && Array.isArray(dialogue.start) && dialogue.start.length ? dialogue.start : null;
    let named = dialogue ? dialogue.start : '';
    if (list) {
        named = String((list[list.length - 1] || {}).line || '');
    }
    let start = lines[named] ? String(named) : Object.keys(lines)[0];
    if (!start) {
        start = 'a';
        lines.a = {text: first};
    }
    const d = {start: start, lines: lines};
    if (list) {
        d.starts = JSON.parse(JSON.stringify(list));
    }
    return d;
};

/**
 * A normalise()d dialogue as it is stored: a start chosen by condition back as the start.
 *
 * @param {Object} dialogue normalise()d.
 * @returns {Object}
 */
export const saved = (dialogue) => {
    // Only a reply that goes on counts: one that ends the talk has its ending.
    Object.values(dialogue.lines).forEach((line) => (line.replies || []).filter((r) => r.end !== undefined).forEach((r) => {
        delete r.counts;
    }));
    return {start: dialogue.starts || dialogue.start, lines: dialogue.lines};
};

/**
 * The lines the conversation may open on: the start, and every line a start chosen by condition names.
 *
 * @param {Object} dialogue normalise()d.
 * @returns {string[]}
 */
const openers = (dialogue) => [dialogue.start].concat((dialogue.starts || []).map((s) => String((s || {}).line || ''))
    .filter((id) => id !== dialogue.start && dialogue.lines[id]));

/**
 * The lines in the order the form shows them: the first line, then the others as they were added.
 *
 * @param {Object} dialogue normalise()d.
 * @returns {string[]}
 */
export const order = (dialogue) => [dialogue.start].concat(Object.keys(dialogue.lines).filter((id) => id !== dialogue.start));

/**
 * A short title for a line in "goes to" lists: its number and its first words.
 *
 * @param {Object} dialogue normalise()d.
 * @param {string} id The line.
 * @returns {string}
 */
export const lineTitle = (dialogue, id) => {
    const n = order(dialogue).indexOf(id) + 1;
    const text = String((dialogue.lines[id] || {}).text || '').trim();
    return `${n}. ${text.length > 40 ? text.slice(0, 39) + '…' : text}`;
};

/**
 * An ending's id from the name a teacher types ("Checked in" → "Checked_in"), or '' when nothing is left.
 *
 * @param {string} name The name.
 * @returns {string}
 */
export const endingId = (name) => String(name || '').trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);

/**
 * An ending's name as a teacher reads it ("Checked_in" → "Checked in").
 *
 * @param {string} id The ending's id.
 * @returns {string}
 */
export const endingName = (id) => String(id || '').replace(/_/g, ' ');

/**
 * Add a line (with no replies) and return its id, or '' at the limit.
 *
 * @param {Object} dialogue normalise()d (changed).
 * @param {string} text Its text.
 * @returns {string}
 */
export const addLine = (dialogue, text) => {
    const ids = Object.keys(dialogue.lines);
    if (ids.length >= MAX_LINES) {
        return '';
    }
    let n = ids.length + 1;
    while (dialogue.lines[`l${n}`]) {
        n++;
    }
    const id = `l${n}`;
    dialogue.lines[id] = {text: text};
    return id;
};

/**
 * Remove a line (never the first). Replies that went to it end the conversation instead, as "End".
 *
 * @param {Object} dialogue normalise()d (changed).
 * @param {string} id The line.
 * @returns {boolean}
 */
export const removeLine = (dialogue, id) => {
    if (openers(dialogue).includes(id) || !dialogue.lines[id]) {
        return false;
    }
    delete dialogue.lines[id];
    Object.values(dialogue.lines).forEach((line) => (line.replies || []).forEach((r) => {
        if (r.next === id) {
            delete r.next;
            r.end = 'End';
        }
    }));
    return true;
};

/**
 * Let a line ask a question. Its first two replies become the ways on after a right and a wrong answer (they keep where
 * they led); a line that asks already keeps its ways and only changes its question.
 *
 * @param {Object} dialogue normalise()d (changed).
 * @param {string} lineid The line.
 * @param {number} slot The question's slot.
 * @returns {boolean} whether it was set (false: no such line, or no slot)
 */
export const setAsks = (dialogue, lineid, slot) => {
    const line = dialogue.lines[lineid];
    if (!line || !Number.isInteger(slot) || slot < 1) {
        return false;
    }
    const replies = line.replies || [];
    line.replies = WAYS.map((on, i) => wayOn(on, replies[i]));
    line.asks = slot;
    // What a question asks is never shown wrong first.
    delete line.glitch;
    return true;
};

/**
 * Make a line that asks an ordinary line again: its question and its two ways on go, its words stay.
 *
 * @param {Object} dialogue The dialogue (changed).
 * @param {string} lineid The line.
 * @returns {boolean} whether it asked
 */
export const clearAsks = (dialogue, lineid) => {
    const line = dialogue.lines[lineid];
    if (!line || line.asks === undefined) {
        return false;
    }
    delete line.asks;
    delete line.replies;
    return true;
};

/**
 * A question taken out of the activity: the lines that asked it are ordinary lines again.
 *
 * @param {Object[]} scenes The scenes (changed).
 * @param {number} slot The question's slot.
 */
export const forgetQuestion = (scenes, slot) => (Array.isArray(scenes) ? scenes : []).forEach((scene) => {
    (scene && Array.isArray(scene.characters) ? scene.characters : []).forEach((c) => {
        const lines = (c && c.dialogue && c.dialogue.lines) || {};
        Object.keys(lines).filter((id) => lines[id] && lines[id].asks !== undefined && Number(lines[id].asks) === slot)
            .forEach((id) => clearAsks(c.dialogue, id));
    });
});

/**
 * Whether somebody is only there to be seen: no conversation, and no AI that talks for them (room_characters::is_silent()).
 *
 * @param {Object|null} c The person.
 * @returns {boolean}
 */
export const isSilent = (c) => !(c && c.dialogue && typeof c.dialogue === 'object') && !(c && c.ai && c.ai.enabled);

/**
 * Store what a walker does at each point of the round: an empty entry as null, none after the last that says something.
 *
 * @param {Object} routine The routine (changed).
 * @param {Array} stops One entry for each point: {do, look, pause}, {} or null.
 */
export const putStops = (routine, stops) => {
    const kept = stops.map((stop) => (stop && Object.keys(stop).length ? stop : null));
    while (kept.length && !kept[kept.length - 1]) {
        kept.pop();
    }
    if (kept.length) {
        routine.stops = kept;
    } else {
        delete routine.stops;
    }
};

/**
 * Things, zones or people taken out of the activity: no line points at them or leads the way to them any more, no walker
 * looks at them, and the scenes have no name for them. The lines keep their words.
 *
 * @param {Object[]} scenes The scenes (changed).
 * @param {string[]} ids The ids gone.
 */
export const forgetPlaces = (scenes, ids) => (Array.isArray(scenes) ? scenes : []).forEach((scene) => {
    (scene && Array.isArray(scene.characters) ? scene.characters : []).forEach((c) => {
        Object.values((c && c.dialogue && c.dialogue.lines) || {}).forEach((line) => {
            if (line && ids.includes(line.point)) {
                delete line.point;
                delete line.lead;
            }
        });
        const stops = c && c.routine && Array.isArray(c.routine.stops) ? c.routine.stops : [];
        const gone = stops.filter((stop) => stop && ids.includes(stop.look));
        if (gone.length) {
            gone.forEach((stop) => delete stop.look);
            putStops(c.routine, stops);
        }
    });
    if (scene && Array.isArray(scene.places)) {
        scene.places = scene.places.filter((place) => !place || !ids.includes(place.id));
    }
});

/**
 * Every ending of a dialogue, once each, in the form's order.
 *
 * @param {Object|null} dialogue The dialogue.
 * @returns {string[]} Ending ids.
 */
export const endings = (dialogue) => {
    const d = normalise(dialogue);
    const found = [];
    order(d).forEach((id) => (d.lines[id].replies || []).forEach((r) => {
        if (r.end !== undefined && ID.test(r.end) && !found.includes(r.end)) {
            found.push(r.end);
        }
    }));
    return found;
};

/**
 * What a person's conversation counts while it goes on: the names of its replies that count, and asking again where a line
 * comes through wrong; with the AI, those it listens for (counted::names()).
 *
 * @param {Object} character
 * @returns {string[]}
 */
export const countedNames = (character) => {
    const lines = Object.values(normalise(character && character.dialogue).lines);
    return Array.from(new Set(lines.flatMap((line) => (line.glitch ? [STRATEGIES[0]] : [])
        .concat((line.replies || []).map((r) => r.counts || ''))).filter((name) => name)
        .concat(character && character.ai && character.ai.enabled ? HEARD : [])));
};

/**
 * Lines no reply leads to (other than the first): the form warns of them; they are allowed.
 *
 * @param {Object} dialogue normalise()d.
 * @returns {string[]}
 */
export const unreachable = (dialogue) => {
    // Walk the replies from the first line (each line once).
    const reached = new Set(openers(dialogue));
    const queue = [...reached];
    while (queue.length) {
        const line = dialogue.lines[queue.shift()];
        for (const r of (line && line.replies) || []) {
            if (r.next && dialogue.lines[r.next] && !reached.has(r.next)) {
                reached.add(r.next);
                queue.push(r.next);
            }
        }
    }
    return order(dialogue).filter((id) => !reached.has(id));
};

/**
 * What the server would refuse (scene_validator's rules for a dialogue), so the form can say it before saving.
 *
 * @param {Object} dialogue normalise()d.
 * @param {number[]|null} [slots] The slots of the activity's questions; without them only the slot's form is checked.
 * @returns {Object[]} [{line, reply (index or -1), problem: 'text' | 'long' | 'ending' | 'next' | 'glitch' | 'asks' | 'way'}]
 */
export const problems = (dialogue, slots = null) => {
    const found = [];
    order(dialogue).forEach((id) => {
        const line = dialogue.lines[id];
        const text = String(line.text || '').trim();
        const asks = line.asks !== undefined;
        if (asks && (!Number.isInteger(line.asks) || line.asks < 1 || (slots && !slots.includes(line.asks)))) {
            found.push({line: id, reply: -1, problem: 'asks'});
        }
        if (!text && !asks) {
            found.push({line: id, reply: -1, problem: 'text'});
        } else if (text.length > MAX_TEXT) {
            found.push({line: id, reply: -1, problem: 'long'});
        }
        if (line.glitch && !line.glitch.text.trim()) {
            found.push({line: id, reply: -1, problem: 'glitch'});
        } else if (line.glitch && line.glitch.text.length > MAX_TEXT) {
            found.push({line: id, reply: -1, problem: 'long'});
        }
        (line.replies || []).forEach((r, i) => {
            if (!asks && !String(r.text || '').trim()) {
                found.push({line: id, reply: i, problem: 'text'});
            } else if (String(r.text).length > MAX_TEXT) {
                found.push({line: id, reply: i, problem: 'long'});
            }
            if (r.end !== undefined && !ID.test(r.end)) {
                found.push({line: id, reply: i, problem: 'ending'});
            }
            if (r.end === undefined && !dialogue.lines[r.next]) {
                found.push({line: id, reply: i, problem: asks ? 'way' : 'next'});
            }
        });
    });
    return found;
};

/** @var {string[]} The endings the server records for a person who talks with the AI (host::SERVER_ENDINGS). */
export const AI_ENDINGS = Object.freeze(['goal', 'effort']);

/**
 * The task targets of a scene's characters: each person who talks ("talk to") and each of their endings ("reach this
 * ending").
 *
 * @param {Object[]} characters The scene's characters.
 * @returns {Object[]} [{value, label, ending}]
 */
export const targets = (characters) => {
    const found = [];
    (Array.isArray(characters) ? characters : []).filter((c) => c && typeof c === 'object' && !isSilent(c)).forEach((c) => {
        const name = String(c.name || c.id);
        found.push({value: String(c.id), label: name, ending: ''});
        const ends = endings(c.dialogue);
        // A person who talks with the AI reaches goal and effort through it, whatever the scripted dialogue offers.
        if (c.ai && c.ai.enabled) {
            AI_ENDINGS.filter((end) => !ends.includes(end)).forEach((end) => ends.push(end));
        }
        ends.forEach((end) => found.push({value: `${c.id}-${end}`, label: `${name}: ${endingName(end)}`, ending: end}));
        countedNames(c).forEach((counts) => found.push({value: `${c.id}-${counts}`,
            label: `${name}: ${counts.replace(/[_-]/g, ' ')}`, ending: counts}));
    });
    return found;
};

// Openings chosen by condition (the story editor, DESIGN-story-editor.md stage 2) -------------------------------------

/** Most openings a start may list, the last one included (conditions.php MAX_CHOICES). */
export const MAX_OPENINGS = 8;

/** The condition kinds a start may test (conditions.php: rule and cleared belong to house rules). */
export const OPENING_ATOMS = Object.freeze(['ending', 'objective', 'time', 'activity', 'object', 'has', 'round', 'shuffle']);

/**
 * How a conversation opens: the openings chosen by condition, in order, and the line it opens on otherwise.
 *
 * @param {Object} dialogue normalise()d.
 * @returns {Object} {rules: [{when, line}], otherwise: line id}
 */
export const openingsOf = (dialogue) => ({
    rules: (dialogue.starts || []).slice(0, -1).map((s) => ({when: (s || {}).when, line: String((s || {}).line || '')})),
    otherwise: dialogue.start,
});

/**
 * Set how a conversation opens (to be called inside a change): with no opening by condition the start is a line again.
 *
 * @param {Object} dialogue normalise()d (changed).
 * @param {Object[]} rules [{when, line}]: each needs a condition and a line of the conversation.
 * @param {string} otherwise The line it opens on when no rule holds.
 * @returns {boolean} whether it was set (false: a rule without a condition or line, too many, a missing line)
 */
export const setOpenings = (dialogue, rules, otherwise) => {
    if (!dialogue.lines[otherwise] || rules.length > MAX_OPENINGS - 1
            || rules.some((r) => !r || !r.when || typeof r.when !== 'object' || !dialogue.lines[r.line])) {
        return false;
    }
    dialogue.start = otherwise;
    if (rules.length) {
        dialogue.starts = rules.map((r) => ({when: JSON.parse(JSON.stringify(r.when)), line: r.line}))
            .concat([{line: otherwise}]);
    } else {
        delete dialogue.starts;
    }
    return true;
};
