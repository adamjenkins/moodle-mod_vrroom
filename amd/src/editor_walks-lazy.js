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
 * The rule editor's settings of people who walk (graph_validator::WALKS, WALKS_SLOWLY): whether a person who is moved walks
 * there, by which door one leaves or comes in, slowly or not, and what waits until somebody has arrived or has said their line.
 *
 * @module     mod_vrroom/editor_walks-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} The settings' strings. */
export const WALK_STRINGS = ['logicdoneby', 'logiccomesby', 'logiccomesbynone', 'logicleavesby',
    'logicleavesbynone', 'logicgoeson', 'logicsaidto', 'logicslow', 'logicwalk', 'logicwalkplaces', 'logicwalkstarts',
    'logicwithvisitor', 'logicownplace'];

const list = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []);
const named = (one) => ({value: String(one.id), label: String(one.name || one.id)});

/**
 * The room a person is in.
 *
 * @param {Object} doc The document.
 * @param {string} id
 * @returns {Object|null}
 */
const roomOf = (doc, id) => list(doc && doc.scenes).find((scene) => list(scene.characters).some((c) => String(c.id) === String(id)))
    || null;

/**
 * Whom an action gives something to do that others can wait for: a walk, or a line to say.
 *
 * @param {Object} action
 * @returns {string} Their id, or ''
 */
export const walkerOf = (action) => {
    if (!action || typeof action !== 'object') {
        return '';
    }
    if (action.do === 'teleport') {
        return action.walk === true ? String(action.character || '') : '';
    }
    if (action.do === 'say') {
        return String(action.character || '');
    }
    return (action.do === 'show' || action.do === 'hide') && action.by ? String(action.target || '') : '';
};

/**
 * The places somebody can leave or come in by: the zones of their room (its doors among them), then its start points.
 *
 * @param {Object|null} room
 * @returns {Object[][]} two lists of {value, label}
 */
const placesOf = (room) => (room ? [list(room.zones).map(named), list(room.spawn).map(named)] : [[], []]);

/**
 * A choice of one, with what it is without any; one that is no longer there stays listed, so that it can be changed.
 *
 * @param {string} none The word for none.
 * @param {Object[]} groups [{label, options: [{value, label}]}]
 * @param {string} chosen
 * @returns {Object[]} The groups of a select.
 */
const choice = (none, groups, chosen) => {
    const marked = groups.filter((group) => group.options.length).map((group) => ({label: group.label,
        options: group.options.map((one) => ({...one, selected: one.value === chosen}))}));
    const known = !chosen || marked.some((group) => group.options.some((one) => one.selected));
    return [{label: '', options: [{value: '', label: none, selected: !chosen}]
        .concat(known ? [] : [{value: chosen, label: chosen, selected: true}])}].concat(marked);
};

/** Where a rule sends somebody who joins the visitor, and one who goes back to their own place (companion.js). */
const WITH = '@visitor';
const HOME = '@home';

/**
 * Whether somebody of the rooms walks with the visitor at some time: from the start, or once a rule sends them there.
 *
 * @param {Object} doc The document.
 * @param {string} who Their id.
 * @returns {boolean}
 */
export const comesAlong = (doc, who) => {
    const own = list(doc.scenes).flatMap((scene) => list(scene.characters)).find((c) => String(c.id) === String(who));
    const joins = (a) => a.do === 'teleport' && String(a.character) === String(who) && a.target === WITH;
    return !!own && ((own.routine || {}).kind === 'companion'
        || list((doc.graph || {}).rules).some((rule) => list(rule.actions).some(joins)));
};

/**
 * Where a person can be sent in a room: its start points and zones, when it is theirs or they come along with the visitor.
 *
 * @param {Object} doc The document.
 * @param {Object} scene The room.
 * @param {string} who The person's id.
 * @returns {Object[]} [{value, label}]
 */
export const personPlaces = (doc, scene, who) => (scene === roomOf(doc, who) || comesAlong(doc, who)
    ? [...list(scene.spawn).map(named), ...list(scene.zones).map(named)] : []);

/**
 * Where a person can be sent, whichever the room: to the visitor, and home.
 *
 * @param {Object} str WALK_STRINGS
 * @param {string} chosen The target now.
 * @returns {Object} A group of a select.
 */
export const personSpecials = (str, chosen) => ({label: '', options: [[WITH, str.logicwithvisitor], [HOME, str.logicownplace]]
    .map(([value, label]) => ({value, label, selected: value === chosen}))});

/**
 * Whether a target is one of personSpecials().
 *
 * @param {*} target
 * @returns {boolean}
 */
export const isSpecialPlace = (target) => target === WITH || target === HOME;

/**
 * The settings of an action that moves, hides or shows a person; none for a thing, a task or the student.
 *
 * @param {Object} doc The document.
 * @param {Object} action
 * @param {Object} str WALK_STRINGS
 * @returns {Object[]} [{key, label, spec}] as the editor's fields take them
 */
export const walkFields = (doc, action, str) => {
    const slow = {key: 'slow', label: str.logicslow, spec: {checkbox: action.slow === true, col: 'col-6 col-md-3'}};
    if (action.do === 'teleport') {
        const walks = action.walk === true;
        return !action.character || action.target === WITH ? [] : [{key: 'walk',
            label: str.logicwalk, spec: {checkbox: walks, col: 'col-6 col-md-3'}}]
            .concat(walks ? [slow] : []);
    }
    const room = ['show', 'hide'].includes(action.do) ? roomOf(doc, action.target) : null;
    if (!room) {
        return [];
    }
    const comes = action.do === 'show';
    const by = action.by ? String(action.by) : '';
    const [zones, starts] = placesOf(room);
    const others = comes ? list(room.characters).filter((c) => String(c.id) !== String(action.target)).map(named) : [];
    return [{key: 'by', label: comes ? str.logiccomesby : str.logicleavesby, spec: {select: choice(
        comes ? str.logiccomesbynone : str.logicleavesbynone,
        [{label: str.logicwalkplaces, options: zones}, {label: str.logicwalkstarts, options: starts},
            {label: str.logicgoeson, options: others}], by)}}]
        .concat(by ? [slow] : []);
};

/**
 * "When this person is done": those whom the actions before this one send on a walk or let say something. No setting when there
 * are none.
 *
 * @param {Object} doc The document.
 * @param {Object[]} actions The rule's.
 * @param {number} index Which one.
 * @param {Object} str WALK_STRINGS and logicnone
 * @returns {Object[]} [{key, label, spec}]
 */
export const afterField = (doc, actions, index, str) => {
    const after = String((actions[index] || {}).after || '');
    const walkers = actions.slice(0, index).map(walkerOf).filter((id, i, ids) => id && ids.indexOf(id) === i);
    if (!walkers.length && !after) {
        return [];
    }
    const nameOf = (id) => named(list((roomOf(doc, id) || {}).characters).find((c) => String(c.id) === id) || {id: id});
    return [{key: 'after', label: str.logicdoneby, spec: {select: choice(str.logicnone,
        [{label: '', options: walkers.map(nameOf)}], after)}}];
};

/**
 * Whom a line is said to: another person of the speaker's room; both look at each other while it is said. No setting for a
 * notice, or in a room with nobody else.
 *
 * @param {Object} doc The document.
 * @param {Object} action A say action.
 * @param {Object} str WALK_STRINGS and logicnone
 * @returns {Object[]} [{key, label, spec}]
 */
export const saidToField = (doc, action, str) => {
    const speaker = String(action.character || '');
    const to = String(action.to || '');
    const others = speaker ? list((roomOf(doc, speaker) || {}).characters).filter((c) => String(c.id) !== speaker).map(named) : [];
    return !others.length && !to ? []
        : [{key: 'to', label: str.logicsaidto, spec: {select: choice(str.logicnone, [{label: '', options: others}], to)}}];
};

/**
 * Somebody else says a line: it is still said to the same person only when that is another one of the new speaker's room.
 *
 * @param {Object} doc The document.
 * @param {Object} action The action, changed.
 */
const settleSaidTo = (doc, action) => {
    const others = list((roomOf(doc, action.character) || {}).characters).filter((c) => c.id !== action.character);
    if (action.do === 'say' && !others.some((c) => String(c.id) === String(action.to))) {
        delete action.to;
    }
};

/**
 * Put an action's settings in order after one of them has changed. Somebody chosen walks, unless the author says otherwise:
 * one who is moved walks there, one who is hidden or shown goes by the first place of their room.
 *
 * @param {Object} doc The document.
 * @param {Object} action The action, changed.
 * @param {string} key What has changed: target, character, to, walk, by, slow or after.
 * @param {string} was What it was before.
 */
export const settleWalk = (doc, action, key, was = '') => {
    const drop = (...keys) => keys.forEach((one) => delete action[one]);
    ['walk', 'slow'].filter((one) => action[one] === false).forEach((one) => drop(one));
    if (action.after) {
        drop('delay');
    }
    if (action.do === 'teleport') {
        if (!action.character || action.target === WITH) {
            drop('walk', 'slow');
        } else if (key === 'character' && !was) {
            action.walk = true;
        } else if (!action.walk) {
            drop('slow');
        }
        return;
    }
    if (key === 'character') {
        settleSaidTo(doc, action);
    }
    if (action.do !== 'show' && action.do !== 'hide') {
        return;
    }
    const room = roomOf(doc, action.target);
    if (key === 'target') {
        const places = placesOf(room).flat();
        const stays = room && action.by && places.some((place) => place.value === String(action.by));
        if (!stays && (action.by || !roomOf(doc, was)) && places.length) {
            action.by = places[0].value;
        } else if (!stays) {
            drop('by');
        }
    }
    if (action.by) {
        drop('over');
    } else {
        drop('slow');
    }
};
