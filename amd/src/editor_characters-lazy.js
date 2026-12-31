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
 * The room editor's people: scripted characters a teacher puts in a room (the scene's 'characters').
 *
 * Below the 3D view (after the picture slots) each person of the room being edited is a row with their name,
 * their clothes (a costume of the avatar wardrobe; the body, face and hair follow from the costume and the
 * person's id, so two people in the same costume differ), their place (one of the room's role-play sides or
 * seats, a counter's staff side first, or "Here", where the view is looking) and what they say first. "Add a
 * person" adds one; Remove takes one out. Every change is one undoable step of the editor model; the save checks
 * the whole room (scene_validator). A room with example people (room_characters, the airport's) offers "Add this
 * room's example people", which copies them in; a person on a role-play place is noted (students taking that place
 * stand there too).
 *
 * Under each person, "Conversation" opens what they say as a list of lines (the first line first), each with the
 * visitor's replies under it: a reply goes to another line or ends the conversation with an ending the teacher names
 * (a task can ask for it). A preview shows the bubble and its reply buttons as a student sees them, and can be played
 * through. A line no reply leads to is warned of, not refused; what the server would refuse is said by the field.
 * A person with only a first line and no replies behaves as a one-line person. A line can ask one of the activity's
 * questions: in place of the replies it then has two ways on, for a right and for a wrong answer.
 *
 * "Talks with visitors" off, the person is only there to be seen: no conversation, and a line in passing if one is given.
 * Each point of a walk has what they do there, what they look at and how long they stay.
 *
 * "Tour" makes the person a guide: how the visitors go along, and the stops in order, each with what they say there, what
 * they point at, where they stand and the question they wait for (editor_tour, which keeps the conversation right).
 *
 * @module     mod_vrroom/editor_characters-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getString, getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model-lazy';
import {normalise, order, lineTitle, endingId, endingName, addLine, removeLine, unreachable, problems, forgetPlaces, MAX_REPLIES,
    GLITCHES, STRATEGIES, MAX_LINES, saved, openingsOf, setOpenings, MAX_OPENINGS,
    OPENING_ATOMS, setAsks, clearAsks, isSilent, putStops} from 'mod_vrroom/editor_dialogue-lazy';
import {ALONG, MAX_STOPS, PACES, addStop, dropTask, endingOf, isStop, moveStop, passBy, questionsOf, removeStop, renameEnding,
    retour, rowsOf, standAt, stopsOf, taskOf, tidyWays, waitFor, waysOf} from 'mod_vrroom/editor_tour-lazy';
import {conditionPicker, registerAtom} from 'mod_vrroom/editor_conditions-lazy';
import {forgetEndings, forgetPerson} from 'mod_vrroom/editor_houserules-lazy';
import {talkReferences} from 'mod_vrroom/editor_layout-lazy';
import {forgetTalks, goalRows, wantsField, withGoals, withWant} from 'mod_vrroom/editor_goals-lazy';
import {idsOf, needsTarget} from 'vrroomruntime_builtin/actions';
import {placeOf} from 'vrroomruntime_builtin/characters';
import {ROUND_ACTS} from 'vrroomruntime_builtin/roundmoves';
import {nameablePlaces} from 'vrroomruntime_builtin/places';
import {helpFor, withHelp} from 'mod_vrroom/editor_help';
import {propLabel} from 'mod_vrroom/editor_inspector-lazy';
import {placesOf} from 'mod_vrroom/editor_people-lazy';
import {registerAtoms as registerItemAtoms, replyControls} from 'mod_vrroom/editor_items-lazy';

// The condition "Has an item" (VR Assign's carry and show) for the pickers of openings and replies.
registerItemAtoms(registerAtom);

/** @var {string[]} The gestures a walker may make at a point of the round (scene_validator::ROUND_GESTURES). */
export const ROUND_GESTURES = Object.freeze(['wave', 'nod', 'shake', 'shrug', 'beckon']);

/** @var {number} Longest line said in passing, in characters (scene_validator::MAX_PASSING). */
export const MAX_PASSING = 200;

/** @var {string[]} Lang strings (mod_vrroom). */
const STRINGS = ['editorcharacterai', 'editorcharacterai_help', 'editorcharactergoal', 'editorcharactergoal_help',
    'editorcharacterpersona', 'editorcharacterpersona_help',
    'editorcharacterlook', 'editorcharacterlookdefault', 'editorcharactercrowded', 'editorpositionx',
    'editorpositiony', 'editorpositionz', 'editoryaw',
    'editorcharacters', 'editorcharacters_help', 'editorcharacteradd', 'editorcharactername',
    'editorcharactercostume', 'editorcharacterfigure', 'editorcharacterfigurenone', 'editorcharacterrest',
    'editorcharacterrestusual',
    'editorcharacterplace', 'editorcharacterhere', 'editorcharacterline', 'editorcharacterremove',
    'editorcharacterdefaultline', 'editorcharacterstaff', 'editorcats', 'editorcats_help', 'editoranimaladd', 'editoranimalgone',
    'editoranimalhere', 'editoranimaln', 'editoranimalperch', 'editoranimalperches', 'editoranimalperchremove',
    'editoranimalremove', 'editoranimalroom', 'editoranimalwords', 'editorcatcoat', 'editorcatsurprise',
    'editorconversation', 'editorconversationlines', 'editorlinetext',
    'editorcharacterdirections', 'editorcharacterguide', 'editorlinepoint', 'editorlinepointnone', 'editorlinepointposition',
    'editorlinegesture', 'editorgesturenone', 'editorlineremove', 'editorlineadd', 'editorreplytext', 'editorreplygoesto',
    'editorreplyends', 'editorendingname', 'editorendingtitle', 'editorreplyadd',
    'editorreplyremove', 'editorlineunreached', 'editorproblem_text',
    'editorproblem_long', 'editorproblem_ending', 'editorproblem_next', 'editorbubblepreview', 'editorpreviewrestart',
    'editorpreviewended', 'editorreplydefault', 'editorendingdefault', 'editorcharacterexamples', 'editorcharacterroleplay',
    'editorcharacterseattaken', 'editorcharactersmany',
    'editorroutine', 'editorroutine_stand', 'editorroutine_patrol', 'editorroutine_companion',
    'editorpatrolpoint', 'editorpatroladd', 'editorpatrolremove',
    'editorpatrolpause', 'editorpatrolpick', 'editorpatrolpickadd', 'editorpatrolpicked', 'editorpatrolpickhint',
    'editorpatroltwo', 'storyopeningadd', 'storyopeningfirst', 'storyopeningif', 'storyopeningotherwise',
    'storyopeningremove', 'storyopenings', 'storyopeningshelp', 'storyopeningsays', 'editorcharacterleads',
    'editorcharacternametag', 'editorcharactersize', 'editorcharactertalks', 'editorcharacterpassing',
    'editorstopdo', 'editorstoplook', 'editorstoplookhint', 'editorstoppause',
    'editorgesture_lead',
    'editortour', 'editortour_own', 'editortour_stay', 'editortour_taken', 'editortouradd', 'editortourauto', 'editortourdown',
    'editortourafter', 'editortourbegins', 'editortourpace', 'editortourpace_run', 'editortourpace_walk', 'editortourway',
    'editortourending', 'editortourfull', 'editortournext', 'editortourpick', 'editortourplace', 'editortourremove',
    'editortoursays', 'editortourstands', 'editortourstart', 'editortourstop', 'editortourtask', 'editortourtasktitle',
    'editortourthanks', 'editortourtry', 'editortourtryfrom', 'editortourup', 'editortourvisitors', 'editortourwait',
    'editortourwaitnone', 'editortourwaitother', 'editorreplycounts', 'editorreplycountsno', 'editorglitch', 'editorglitchnone',
    'editorglitchtext', 'editorglitchlang', 'editorglitchhelp', 'editorproblem_glitch',
    'editorgoaladd', 'editorgoalleads', 'editorgoallong', 'editorgoaln', 'editorgoaloptional', 'editorgoalremove',
    'editorgoalsopening',
    'editorgoalsrequired', 'editorgoaltwice',
    'editorasks', 'editorasksgone', 'editorasksnewline', 'editorasksnone', 'editorasksnotask', 'editorasksnowhere',
    'editorasksright', 'editoraskswrong', 'editorproblem_asks', 'editorproblem_way', 'logicobjective', 'logicslotoption']
    .concat(STRATEGIES.map((name) => `editorcounts_${name}`), GLITCHES.map((kind) => `editorglitch_${kind}`))
    .concat(Object.keys(ROUND_ACTS).map((id) => `editorroundact_${id}`))
    .concat(idsOf('gesture').map((g) => `editorgesture_${g}`));

/** @var {Object} The animals there are, and each one's coats (runtime creatureways.js KIND_COATS). */
export const ANIMALS = {
    cat: ['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese'],
    dog: ['shiba', 'golden', 'brown', 'black', 'white', 'spotted'],
    parrot: ['scarlet', 'bluegold', 'green', 'grey', 'white'],
    songbird: ['sparrow', 'robin', 'bluetit', 'canary'],
    hen: ['brown', 'white', 'black', 'speckled'],
};

/** @var {number} Most animals in a room (scene_validator::MAX_CREATURES). */
const MAX_CATS = 6;

/** @var {number} Longest title of an ending (scene_validator::MAX_ENDING_TITLE). */
const TITLE_LENGTH = 120;

/** @var {number} Most further perches of a parrot (scene_validator::MAX_CREATURE_PERCHES). */
const MAX_PERCHES = 4;

/**
 * The string of a coat's name.
 *
 * @param {string} kind The kind of animal.
 * @param {string} coat Its coat.
 * @returns {string} The string's key
 */
const coatKey = (kind, coat) => (kind === 'cat' ? 'catcoat_' + coat : `animalcoat_${kind}_${coat}`);

/**
 * What a parrot says, from the one line it is typed in: up to three words or phrases of up to 40 letters.
 *
 * @param {string} text As typed, separated by commas.
 * @returns {string[]}
 */
export const wordsFrom = (text) => String(text).split(/[,\u3001\uff0c]/).map((w) => Array.from(w.trim()).slice(0, 40).join(''))
    .filter(Boolean).slice(0, 3);

/** @var {number} People in one room the editor advises at most (scene_validator::MAX_CHARACTERS); more are warned of. */
const ADVISED_PEOPLE = 20;

/** @var {string[]} Costumes offered (the avatar wardrobe's working clothes first). */
export const COSTUMES = ['groundstaff', 'security', 'cabincrew', 'pilot', 'police', 'firefighter', 'waiter', 'chef',
    'barista', 'receptionist', 'porter', 'postal', 'shop', 'market', 'guide', 'doctor', 'nurse', 'scrubs', 'labcoat',
    'teacher', 'librarian', 'builder', 'farmer', 'office', 'suit', 'summer', 'hoodie', 'cardigan', 'dress',
    'greekteacher', 'greekstudent', 'greekdress', 'renaissancetunic', 'apprentice', 'scholargown', 'oldgown', 'ridingcoat',
    'housekeeper', 'frockcoat', 'eveningdress', 'workdress', 'shirtsleeves', 'workapron', 'workcoat', 'oldsuit',
    'olduniform', 'labapron', 'overcoat', 'suit1940', 'dress1940', 'tweed', 'coat1940', 'cookapron', 'kappogi', 'workjacket',
    'showaschool', 'longcoat', 'borrowedcoat'];

/**
 * Keep the figure of a look that is replaced, how it rests, and the person's size.
 *
 * @param {Object} c The person (changed).
 * @param {Object} look Their look before.
 */
const keepFigure = (c, look) => {
    ['figure', 'rest'].forEach((key) => {
        if (typeof look[key] === 'string') {
            c.look[key] = look[key];
        }
    });
    if (look.size !== undefined) {
        c.look.size = look.size;
    }
};

/**
 * Change a person's clothes, keeping their avatar: a person with an avatar design wears the costume as its outfit; a
 * person without one is a costume only (their face and hair follow from it, as before).
 *
 * @param {Object} c The person (changed).
 * @param {string} costume The costume id.
 */
export const setClothes = (c, costume) => {
    const look = c.look && typeof c.look === 'object' ? c.look : {};
    if (look.avatar && typeof look.avatar === 'object') {
        c.look = {avatar: Object.assign({}, look.avatar, {outfit: costume})};
    } else {
        c.look = {costume: costume};
    }
    keepFigure(c, look);
};

/**
 * Make somebody one of the room's figures, or a person again. Their clothes and avatar stay: an ordinary avatar wears them where
 * the figure cannot be shown.
 *
 * @param {Object} c The person (changed).
 * @param {string} name The figure's name, '' for none.
 */
export const setFigure = (c, name) => {
    const look = Object.assign({}, c.look && typeof c.look === 'object' ? c.look : {});
    delete look.figure;
    delete look.rest;
    c.look = name ? Object.assign(look, {figure: name}) : look;
};

/**
 * Give somebody who is a figure a resting movement of their own.
 *
 * @param {Object} c The person (changed).
 * @param {string} name The movement's name, '' for the usual one.
 */
export const setRest = (c, name) => {
    c.look = Object.assign({}, c.look);
    delete c.look.rest;
    if (name) {
        c.look.rest = name;
    }
};

/** The sizes somebody can have, in hundredths of a grown-up's (scene_validator::PERSON_SIZES). */
export const SIZES = Object.freeze([50, 125]);

/**
 * Make somebody smaller or larger: a child.
 *
 * @param {Object} c The person (changed).
 * @param {string|number} percent Of a grown-up's size, or of their figure's; 100, or no number: as they are.
 */
export const setSize = (c, percent) => {
    const size = Math.round(Math.max(SIZES[0], Math.min(SIZES[1], Number(percent) || 100)));
    c.look = Object.assign({}, c.look);
    delete c.look.size;
    if (size !== 100) {
        c.look.size = size / 100;
    }
};

/**
 * The resting movements somebody can be given: those their figure names, and the one they have.
 *
 * @param {Object} c The person.
 * @param {Object|null} def The room's definition (figures: [{name, rests}]).
 * @returns {string[]}
 */
export const restsFor = (c, def) => {
    const look = (c && c.look) || {};
    const figure = (def && Array.isArray(def.figures) ? def.figures : []).find((f) => look.figure && f.name === look.figure);
    const names = figure && Array.isArray(figure.rests) ? figure.rests.map(String) : [];
    return look.figure && typeof look.rest === 'string' && !names.includes(look.rest) ? names.concat(look.rest) : names;
};

/**
 * What somebody can look like in this room: a person, or one of its figures. A figure the room does not have (any more) stays
 * in the list while somebody has it.
 *
 * @param {Object} c The person.
 * @param {Object|null} def The room's definition (figures: [{name}]).
 * @returns {Object} {names: string[], gone: whether theirs is not in this room}
 */
export const figuresFor = (c, def) => {
    const names = (def && Array.isArray(def.figures) ? def.figures : []).map((f) => String(f.name));
    const own = c && c.look && typeof c.look.figure === 'string' ? c.look.figure : '';
    const gone = own !== '' && !names.includes(own);
    return {names: gone ? names.concat(own) : names, gone: gone};
};

/**
 * The clothes a person can be given in the editor: a person with an avatar design, the whole wardrobe of the avatar
 * designer (traditional clothes such as the airport's sari too); a costume-only person, the costumes. What the person
 * wears is offered even when the list lacks it, so the list never shows another's clothes and loses theirs.
 *
 * @param {Object} c The person.
 * @param {Object|null} avatar The avatar designer's parts (editor_manager::avatar_parts()), or null.
 * @returns {Object[]} [{value, label}] (label null: the costume's name, when it arrives)
 */
export const clothesFor = (c, avatar) => {
    const look = (c && c.look) || {};
    const design = look.avatar && typeof look.avatar === 'object';
    const list = design && avatar && Array.isArray(avatar.outfits) && avatar.outfits.length
        ? avatar.outfits.map((o) => ({value: String(o.value), label: o.label || null}))
        : COSTUMES.map((id) => ({value: id, label: null}));
    const wearing = look.costume || (design ? look.avatar.outfit : null);
    if (wearing && !list.some((o) => o.value === wearing)) {
        list.push({value: String(wearing), label: null});
    }
    return list;
};

/**
 * Change one part of a person's avatar (hair, skin, eyes ...). A person who had only a costume gets an avatar design
 * first: the designer's default, wearing that costume, so the clothes stay as they were.
 *
 * @param {Object} c The person (changed).
 * @param {string} key The part (a "vrroom-avatar/1" key).
 * @param {string|boolean} value Its value.
 * @param {Object} defaults The designer's default design.
 */
export const setLookPart = (c, key, value, defaults) => {
    const look = c.look && typeof c.look === 'object' ? c.look : {};
    const avatar = look.avatar && typeof look.avatar === 'object' ? Object.assign({}, look.avatar)
        : Object.assign({}, defaults || {}, look.costume ? {outfit: look.costume} : {});
    avatar[key] = value;
    c.look = {avatar: avatar};
    keepFigure(c, look);
};

/**
 * Type one coordinate of a walker's patrol point: x or z (metres, across the floor). Not a number: nothing changes.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The point's index.
 * @param {string} axis x or z.
 * @param {string|number} value What was typed.
 * @returns {boolean} Whether it changed.
 */
export const setPatrolPoint = (c, i, axis, value) => {
    const points = c.routine && Array.isArray(c.routine.points) ? c.routine.points : [];
    const k = {x: 0, z: 2}[axis];
    const n = Number(String(value).trim().replace(',', '.'));
    if (!points[i] || k === undefined || String(value).trim() === '' || !Number.isFinite(n)) {
        return false;
    }
    points[i] = points[i].slice();
    points[i][k] = Math.round(n * 100) / 100;
    return true;
};

/** @var {number} Most points a patrol has. */
export const MAX_PATROL = 6;

/**
 * Put a walker's patrol point where a point in the room was clicked (editor_view pickPoint): point i moved there, or
 * (i the number of points) a new last point. Rounded to the centimetre.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The point's index.
 * @param {number[]|null} at [x, y, z] in the room.
 * @returns {boolean} Whether it changed.
 */
export const placePatrolPoint = (c, i, at) => {
    const points = c.routine && Array.isArray(c.routine.points) ? c.routine.points : null;
    if (!points || !Array.isArray(at) || at.length < 3 || !at.slice(0, 3).every((v) => Number.isFinite(Number(v)))
        || !(i >= 0 && i <= points.length) || i >= MAX_PATROL) {
        return false;
    }
    points[i] = at.slice(0, 3).map((v) => Math.round(Number(v) * 100) / 100 + 0);
    return true;
};

/**
 * Take a point out of a walker's round, with what they do there.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The point's index.
 * @returns {boolean} Whether it was there.
 */
export const removePatrolPoint = (c, i) => {
    const points = c.routine && Array.isArray(c.routine.points) ? c.routine.points : [];
    if (!points[i]) {
        return false;
    }
    points.splice(i, 1);
    if (Array.isArray(c.routine.stops)) {
        putStops(c.routine, c.routine.stops.filter((stop, k) => k !== i));
    }
    return true;
};

/**
 * Set what a walker does at a point of the round, what they look at there, or how long they stay.
 *
 * @param {Object} c The person (changed).
 * @param {number} i The point's index.
 * @param {string} key do, look or pause.
 * @param {string|number|number[]} value An act or a gesture, an id or [x, y, z], seconds; '' takes it away.
 * @returns {boolean} Whether it could be set.
 */
export const setStop = (c, i, key, value) => {
    const points = c.routine && Array.isArray(c.routine.points) ? c.routine.points : [];
    if (!points[i] || !['do', 'look', 'pause'].includes(key)) {
        return false;
    }
    let now = value;
    if (key === 'pause' && String(value).trim() !== '') {
        const n = Number(String(value).trim().replace(',', '.'));
        if (!Number.isFinite(n)) {
            return false;
        }
        now = Math.max(0, Math.min(120, n));
    } else if (Array.isArray(value)) {
        if (value.length < 3 || !value.slice(0, 3).every((v) => Number.isFinite(Number(v)))) {
            return false;
        }
        now = value.slice(0, 3).map((v) => Math.round(Number(v) * 100) / 100 + 0);
    }
    const had = Array.isArray(c.routine.stops) ? c.routine.stops : [];
    const stops = points.map((point, k) => Object.assign({}, had[k]));
    if (typeof now === 'string' && now.trim() === '') {
        delete stops[i][key];
    } else {
        stops[i][key] = now;
    }
    putStops(c.routine, stops);
    return true;
};

/**
 * What a walker can look at: the room's things, its other people and its zones, by name.
 *
 * @param {Object} scene The room.
 * @param {string} id The walker's id.
 * @returns {Object[]} [{id, name}]
 */
export const lookablesOf = (scene, id) => ['interactables', 'characters', 'zones']
    .flatMap((key) => (scene && Array.isArray(scene[key]) ? scene[key] : []))
    .filter((o) => o && o.id && o.id !== id)
    .map((o) => ({id: String(o.id), name: String(o.name || o.label || o.id)}));

/**
 * Make somebody talk with visitors, or be only there to be seen: then their conversation, their tour and what they would do
 * for a visitor go, and an AI is off; talking again, their line in passing goes.
 *
 * @param {Object} c The person (changed).
 * @param {boolean} talks Whether they talk.
 * @param {string} [line] What they say first, for one who had no conversation.
 */
export const setTalks = (c, talks, line = '') => {
    if (talks) {
        if (!c.dialogue || typeof c.dialogue !== 'object') {
            c.dialogue = {start: 'a', lines: {a: {text: line}}};
        }
        delete c.passing;
        return;
    }
    forgetTalks(c, Object.keys((c.dialogue && c.dialogue.lines) || {}));
    ['dialogue', 'tour', 'directions', 'leads', 'guide'].forEach((key) => delete c[key]);
    if (c.ai && c.ai.enabled) {
        c.ai.enabled = false;
    }
};

/**
 * The tasks and rules in the way of somebody no longer talking. The task of their own tour is not: it goes with the tour.
 *
 * @param {Object} doc The document.
 * @param {Object} c The person.
 * @returns {Object[]} As graphReferences().
 */
export const talkNeeds = (doc, c) => {
    const own = taskOf(doc.graph, c);
    return talkReferences(doc, c).filter((ref) => ref.type !== 'objective' || doc.graph.objectives[ref.index] !== own);
};

/** @var {number} People closer than this (metres, across the floor) stand in each other. */
export const CROWDED = 0.5;

/**
 * Set a person's place by number: position x, y or z (metres) or facing (degrees). Typing a place is "Here": the
 * person leaves any spot. Not a number: nothing changes.
 *
 * @param {Object} c The person (changed).
 * @param {string} key x, y, z or yaw.
 * @param {string|number} value What was typed.
 * @returns {boolean} Whether it changed.
 */
export const setPlaceNumber = (c, key, value) => {
    const n = Number(String(value).trim().replace(',', '.'));
    if (String(value).trim() === '' || !Number.isFinite(n)) {
        return false;
    }
    const place = c.place && typeof c.place === 'object' ? c.place : {};
    const position = Array.isArray(place.position) && place.position.length === 3 ? place.position.map(Number) : [0, 0, 0];
    const round = (v) => Math.round(v * 100) / 100;
    if (key === 'yaw') {
        c.place = {position: position, yaw: round(((n + 180) % 360 + 360) % 360 - 180)};
    } else {
        const i = {x: 0, y: 1, z: 2}[key];
        if (i === undefined) {
            return false;
        }
        position[i] = round(n);
        c.place = {position: position, yaw: Number(place.yaw) || 0};
    }
    return true;
};

/**
 * The people standing within CROWDED of a person, on the same floor (heights less than a metre apart).
 *
 * @param {Object[]} people The room's people.
 * @param {Object} c The person.
 * @returns {Object[]} The others too close.
 */
export const crowdedWith = (people, c) => {
    const at = (x) => (x && x.place && Array.isArray(x.place.position) ? x.place.position.map(Number) : null);
    const p = at(c);
    if (!p) {
        return [];
    }
    return people.filter((o) => {
        const q = at(o);
        return o !== c && o.id !== c.id && q && Math.abs(q[1] - p[1]) < 1
            && Math.hypot(q[0] - p[0], q[2] - p[2]) < CROWDED;
    });
};

/**
 * Take a person out of a scene, and out of its house rules (forgetPerson()).
 *
 * @param {Object} scene The scene (changed).
 * @param {string} id The person's id.
 * @returns {boolean} Whether they were there.
 */
export const removePerson = (scene, id) => {
    const people = Array.isArray(scene.characters) ? scene.characters : [];
    const i = people.findIndex((x) => x.id === id);
    if (i < 0) {
        return false;
    }
    people.splice(i, 1);
    forgetPerson(scene, id, people.map((x) => x.id));
    forgetPlaces([scene], [id]);
    return true;
};

/**
 * A new character's document.
 *
 * @param {string} id New id.
 * @param {string} name Its name.
 * @param {Object} place {position, yaw} or {spot, position, yaw}.
 * @param {string} line What it says.
 * @returns {Object}
 */
export const newCharacter = (id, name, place, line) => ({
    id: id,
    name: name,
    look: {costume: 'groundstaff'},
    place: place,
    routine: {kind: 'stand'},
    // People made from now on give directions ("Where is...?") and lead the way; one made before does once it is ticked.
    directions: true,
    leads: true,
    dialogue: {start: 'a', lines: {a: {text: line}}},
});

/**
 * Set up the people list.
 *
 * @param {HTMLElement} region Where it goes.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context {presets}.
 * @param {Object} deps {view (or null), announce(text), tryTour(person, line) (or null: no preview here),
 *     tellTalkUses(refs, name): says which tasks and rules (graphReferences()) need somebody to talk,
 *     forgetTask(graph, id): nothing in the graph names that task any more, needed(id, name) → whether the tasks or rules need
 *     that person (the teacher is told), forget(draft, id): the graph's list of what is hidden no longer names them}
 * @returns {{refresh: Function}}
 */
export const init = (region, model, context, deps) => {
    const str = {};
    let costumes = {};
    const catnames = {};
    let ready = false;
    // Conversations open in the form, and where each one's preview is (line id, or 'end:<ending>').
    const opened = new Set();
    // People whose "Look" is open: it stays open while its parts are changed (the list is redrawn on each change).
    const lookopen = new Set();
    // People whose AI card is open (the same).
    const aiopen = new Set();
    // People whose Tour is open (the same).
    const touropen = new Set();
    const previewat = new Map();

    const sceneNow = () => model.getActiveScene();
    // The room's example people (room_characters): an offer, "Add this room's example people", which copies those not
    // yet in the room into it in the teacher's language. Only the people the room holds are ever shown to students.
    const defOf = (scene) => {
        const env = scene && scene.environment;
        return (env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null) || null;
    };
    const examplesOf = (scene) => {
        const def = defOf(scene);
        return def && Array.isArray(def.characters) ? def.characters : [];
    };
    const peopleOf = (scene) => (Array.isArray(scene.characters) ? scene.characters : []);
    const offerOf = (scene) => examplesOf(scene).filter((e) => !peopleOf(scene).some((c) => c.id === e.id));
    const templatesOf = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        return def && Array.isArray(def.creatures) ? def.creatures : [];
    };
    // The cats chosen for the room: the scene's list, or (absent) one of each template, the room's default.
    const catsOf = (scene) => (Array.isArray(scene.creatures) ? scene.creatures
        : templatesOf(scene).map((t) => ({template: t.name})));
    const setCats = (mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        const label = str.editorcats;
        model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target) {
                return false;
            }
            const list = catsOf(target).map((c) => Object.assign({}, c));
            mutate(list);
            target.creatures = list.slice(0, MAX_CATS);
            return true;
        });
    };
    // Where the teacher stands in the preview, to the centimetre: always a floor; the place in front, where other things go,
    // may be a fountain. That one only without a place to stand (seen from above).
    const hereNow = () => {
        const view = deps.view || {};
        const p = (view.getStanding && view.getStanding()) || (view.getPlacement ? view.getPlacement() : [0, 0, 0]);
        return [0, 1, 2].map((k) => Math.round((Number(p[k]) || 0) * 100) / 100);
    };
    // The list is drawn again after a change: the field with this key gets the focus.
    const focusOn = (key) => {
        const next = region.querySelector(`[data-key="${key}"]`);
        if (next) {
            next.focus();
        }
    };
    const button = (text, action, key, onclick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm btn-outline-secondary mb-1 me-1';
        b.dataset.action = action;
        b.dataset.key = key;
        b.textContent = text;
        b.addEventListener('click', onclick);
        return b;
    };
    /**
     * A parrot's own fields: its words, and further perches.
     *
     * @param {Object} animal The animal.
     * @param {number} i Its place in the list.
     * @returns {HTMLElement[]}
     */
    const parrotFields = (animal, i) => {
        const words = document.createElement('input');
        words.type = 'text';
        words.className = 'form-control form-control-sm';
        words.dataset.region = 'vrroom-animal-words';
        words.dataset.key = `animal|${i}|words`;
        words.maxLength = 130;
        words.value = (animal.says || []).join(', ');
        words.addEventListener('change', () => setCats((list) => {
            list[i].says = wordsFrom(words.value);
        }));
        const perches = animal.perches || [];
        const more = button(str.editoranimalperch, 'vrroom-animal-perch', `animal|${i}|perch`, () => setCats((list) => {
            list[i].perches = (list[i].perches || []).concat([hereNow()]).slice(0, MAX_PERCHES);
        }));
        more.disabled = perches.length >= MAX_PERCHES;
        const out = [field(str.editoranimalwords, words), more];
        if (perches.length) {
            const count = document.createElement('span');
            count.className = 'small me-2 mb-1';
            count.textContent = str.editoranimalperches.replace('{$a}', String(perches.length + 1));
            out.push(count, button(str.editoranimalperchremove, 'vrroom-animal-perch-remove', `animal|${i}|perchremove`, () => {
                setCats((list) => {
                    list[i].perches = list[i].perches.slice(0, -1);
                });
                focusOn(`animal|${i}|perch`);
            }));
        }
        return out;
    };
    /**
     * One animal: which kind (or the room's own), its coat, and where it lives.
     *
     * @param {Object} animal {template, coat}, or {kind, position, coat, perches, says}.
     * @param {number} i Its place in the list.
     * @param {Object[]} templates The room's own animals.
     * @returns {HTMLElement}
     */
    const animalRow = (animal, i, templates) => {
        const template = templates.find((t) => t.name === animal.template);
        const kind = animal.kind || (template && template.kind) || 'cat';
        const name = str.editoranimaln.replace('{$a}', String(i + 1));
        const row = document.createElement('div');
        row.className = 'd-flex flex-wrap align-items-end';
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', name);
        row.dataset.region = 'vrroom-animal';
        const kinds = document.createElement('select');
        kinds.className = 'form-select form-select-sm';
        kinds.dataset.region = 'vrroom-animal-kind';
        kinds.dataset.key = `animal|${i}|kind`;
        // The own animal of surroundings the room no longer has: nobody sees it, until a kind is chosen.
        const gone = !animal.kind && !template;
        if (gone) {
            kinds.add(new Option(str.editoranimalgone, '', false, true));
        }
        templates.forEach((t) => kinds.add(new Option(str.editoranimalroom.replace('{$a}', catnames[t.kind] || t.kind),
            'room:' + t.name, false, !animal.kind && animal.template === t.name)));
        Object.keys(ANIMALS).forEach((k) => kinds.add(new Option(catnames[k] || k, k, false, animal.kind === k)));
        kinds.addEventListener('change', () => setCats((list) => {
            const own = kinds.value.startsWith('room:');
            list[i] = own ? {template: kinds.value.slice(5), coat: 'surprise'}
                : {kind: kinds.value, position: list[i].position || hereNow(), coat: 'surprise'};
        }));
        const coat = document.createElement('select');
        coat.className = 'form-select form-select-sm';
        coat.dataset.region = 'vrroom-animal-coat';
        coat.dataset.key = `animal|${i}|coat`;
        const coats = ANIMALS[kind] || ANIMALS.cat;
        coat.add(new Option(str.editorcatsurprise, 'surprise', false, !coats.includes(animal.coat)));
        coats.forEach((c) => coat.add(new Option(catnames[coatKey(kind, c)] || c, c, false, animal.coat === c)));
        coat.addEventListener('change', () => setCats((list) => {
            list[i].coat = coat.value;
        }));
        row.append(field(name, kinds), ...(gone ? [] : [field(name + ' · ' + str.editorcatcoat, coat)]));
        if (animal.kind) {
            row.append(button(str.editoranimalhere, 'vrroom-animal-here', `animal|${i}|here`, () => setCats((list) => {
                list[i].position = hereNow();
            })));
        }
        if (animal.kind === 'parrot') {
            row.append(...parrotFields(animal, i));
        }
        row.append(button(str.editoranimalremove.replace('{$a}', name), 'vrroom-animal-remove', `animal|${i}|remove`, () => {
            setCats((list) => {
                list.splice(i, 1);
            });
            focusOn('animal|add');
        }));
        return row;
    };
    /**
     * The room's animals: those there are, and a button for one more.
     *
     * @param {Object} scene The room.
     * @returns {HTMLElement}
     */
    const animalsBlock = (scene) => {
        const block = document.createElement('div');
        const heading = document.createElement('h3');
        heading.className = 'h6 mt-3 mb-1';
        heading.textContent = str.editorcats;
        const animals = catsOf(scene);
        const templates = templatesOf(scene);
        const more = button(str.editoranimaladd, 'vrroom-animal-add', 'animal|add', () => {
            setCats((list) => {
                list.push({kind: 'dog', position: hereNow(), coat: 'surprise'});
            });
            focusOn(`animal|${animals.length}|kind`);
        });
        block.append(withHelp(heading, str.editorcats_help), ...animals.map((animal, i) => animalRow(animal, i, templates)));
        if (animals.length < MAX_CATS) {
            block.append(more);
        }
        return block;
    };
    // Where a character can stand: the room's seats, and the role-play places as this activity has them
    // (scene.roleplaces: moved, re-worded, added), else the room's own role-play sides.
    const spotsOf = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        const spots = def && Array.isArray(def.spots) ? def.spots : [];
        if (!scene || !Array.isArray(scene.roleplaces)) {
            return spots;
        }
        const own = scene.roleplaces.filter((p) => p && p.pair && p.side).map((p) => ({spot: `roleplay:${p.pair}:${p.side}`,
            label: `${p.pair} (${p.side})`, position: p.position, yaw: Number(p.yaw) || 0, staff: !!p.staff}));
        return own.concat(spots.filter((s) => !String(s.spot).startsWith('roleplay:')));
    };
    /**
     * What a person's place calls for (said, not refused): on a role-play place, students taking it stand there too;
     * on a seat an earlier person takes (noted in seated, a seat → that person's name), this one stands beside it.
     *
     * @param {Object} c The person.
     * @param {Object[]} spots spotsOf() of the room.
     * @param {Map<string, string>} seated Seats taken so far, filled in.
     * @returns {HTMLElement[]} the notes
     */
    const placeNotes = (c, spots, seated) => {
        const spot = c.place && typeof c.place.spot === 'string' ? c.place.spot : '';
        const note = (text) => {
            const p = document.createElement('p');
            p.className = 'small text-warning-emphasis w-100 mb-1';
            p.textContent = text;
            return p;
        };
        const notes = [];
        const place = spot.startsWith('roleplay:') ? spots.find((s) => s.spot === spot) : null;
        if (place) {
            notes.push(note(str.editorcharacterroleplay.replace('{$a}', place.label)));
        }
        if (spot.startsWith('seat:') && seated.has(spot)) {
            notes.push(note(str.editorcharacterseattaken.replace('{$a}', seated.get(spot))));
        } else if (spot.startsWith('seat:')) {
            seated.set(spot, c.name || '');
        }
        return notes;
    };
    const change = (label, mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return false;
        }
        return model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target) {
                return false;
            }
            target.characters = Array.isArray(target.characters) ? target.characters : [];
            return mutate(target.characters, draft);
        });
    };

    const add = () => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        const list = peopleOf(scene);
        const spots = spotsOf(scene);
        const p = deps.view && deps.view.getPlacement ? deps.view.getPlacement() : [0, 0, 0];
        const free = spots.find((s) => !list.some((c) => c.place && c.place.spot === s.spot));
        const place = free ? {spot: free.spot, position: free.position.map(Number), yaw: Number(free.yaw) || 0}
            : {position: [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0], yaw: 0};
        getString('editorcharacternew', 'mod_vrroom', list.length + 1).then((name) => {
            const label = str.editorcharacteradd;
            if (change(label, (characters) => {
                characters.push(newCharacter(model.newId('c'), name, place, str.editorcharacterdefaultline));
                return true;
            })) {
                deps.announce(label + ': ' + name);
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Change a person's routine: what they do, and a walker's points, pause and what they do at each point.
     *
     * @param {Object} c The person (in the draft).
     * @param {string} field routine, addpoint, pointat, pointcoord, removepoint, stop or pause.
     * @param {*} value The new value.
     * @returns {boolean} False when nothing could change (a typed point that is not a number).
     */
    const editRoutine = (c, field, value) => {
        if (field === 'routine') {
            c.routine = value === 'patrol'
                ? {kind: 'patrol', points: (c.routine && c.routine.points) || [], pause: (c.routine && c.routine.pause) || 6}
                : {kind: value === 'companion' ? 'companion' : 'stand'};
        } else if (field === 'addpoint') {
            const p = deps.view && deps.view.getPlacement ? deps.view.getPlacement() : [0, 0, 0];
            const point = [0, 1, 2].map((k) => Math.round((Number(p[k]) || 0) * 100) / 100);
            c.routine.points = (c.routine.points || []).concat([point]).slice(0, MAX_PATROL);
        } else if (field === 'pointat') {
            return placePatrolPoint(c, value.i, value.at);
        } else if (field === 'pointcoord') {
            return setPatrolPoint(c, value.i, value.axis, value.value);
        } else if (field === 'removepoint') {
            return removePatrolPoint(c, value);
        } else if (field === 'stop') {
            return setStop(c, value.i, value.key, value.value);
        } else if (field === 'pause') {
            c.routine.pause = Math.max(0, Math.min(120, Number(value) || 0));
        }
        return true;
    };

    /**
     * Somebody who talks with the AI has a conversation too: it runs whenever the AI cannot.
     *
     * @param {Object} c The person (in the draft).
     */
    const withFallback = (c) => {
        if (!c.dialogue && !isSilent(c)) {
            setTalks(c, true, str.editorcharacterdefaultline);
        }
    };

    /**
     * Let somebody talk with visitors, or be silent: then their tour's task and the house rules' waiting for them go too.
     *
     * @param {Object} c The person (in the draft).
     * @param {boolean} talks Whether they talk.
     * @param {Object[]} characters The room's people (in the draft).
     * @param {Object} draft The document (the draft's).
     */
    const editTalks = (c, talks, characters, draft) => {
        const ending = endingOf(c);
        setTalks(c, talks, str.editorcharacterdefaultline);
        if (talks) {
            return;
        }
        forgetEndings(findScene(draft, sceneNow().id), c.id, characters.map((x) => x.id));
        const task = dropTask(draft.graph, c, ending);
        if (task) {
            deps.forgetTask(draft.graph, task);
        }
    };

    const edit = (id, field, value) => {
        change(str.editorcharacters, (characters, draft) => { // eslint-disable-line complexity
            const c = characters.find((x) => x.id === id);
            if (!c) {
                return false;
            }
            if (field === 'name') {
                c.name = value;
            } else if (['x', 'y', 'z', 'yaw'].includes(field)) {
                return setPlaceNumber(c, field, value);
            } else if (field === 'costume') {
                setClothes(c, value);
            } else if (field === 'figure') {
                setFigure(c, value);
            } else if (field === 'rest') {
                setRest(c, value);
            } else if (field === 'size') {
                setSize(c, value);
            } else if (field.startsWith('look:')) {
                const avatar = context.info && context.info.avatar;
                if (!avatar) {
                    return false;
                }
                setLookPart(c, field.slice(5), value, avatar.defaults);
            } else if (field === 'line') {
                c.dialogue = c.dialogue && c.dialogue.lines ? c.dialogue : {start: 'a', lines: {a: {text: ''}}};
                // The line the conversation opens on (a start chosen by condition: its last entry's).
                c.dialogue.lines[normalise(c.dialogue).start].text = value;
            } else if (['routine', 'addpoint', 'pointat', 'pointcoord', 'removepoint', 'stop', 'pause'].includes(field)) {
                return editRoutine(c, field, value);
            } else if (field === 'talks') {
                editTalks(c, value === true, characters, draft);
            } else if (field === 'passing') {
                if (value === '') {
                    delete c.passing;
                } else {
                    c.passing = value;
                }
            } else if (field === 'directions' || field === 'leads' || field === 'guide') {
                c[field] = value === true;
            } else if (field === 'nametag') {
                // Shown unless the teacher takes it away: nothing is stored for a name tag that shows.
                if (value === true) {
                    delete c.nametag;
                } else {
                    c.nametag = false;
                }
            } else if (field === 'persona' || field === 'goal') {
                // A character brain's conversation (DESIGN vrroomcharacter_ai): never shown to students.
                if (value === '') {
                    delete c[field];
                } else {
                    c[field] = value;
                }
            } else if (field === 'brain') {
                // A brain's own field, stored under its key; the card's first change stores every default with it.
                const own = c[value.key] && typeof c[value.key] === 'object' && !Array.isArray(c[value.key])
                    ? c[value.key] : {};
                c[value.key] = Object.assign({}, value.defaults, own, {[value.name]: value.value});
                withFallback(c);
            } else if (field === 'place') {
                const spot = spotsOf(sceneNow()).find((s) => s.spot === value);
                if (spot) {
                    c.place = {spot: spot.spot, position: spot.position.map(Number), yaw: Number(spot.yaw) || 0};
                } else {
                    const p = deps.view && deps.view.getPlacement ? deps.view.getPlacement() : [0, 0, 0];
                    // Facing as they stood: a role-play place's own yaw is a visitor's (characters.js placeOf()).
                    const scene = sceneNow();
                    c.place = {position: [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0],
                        yaw: placeOf(c, placesOf(scene, spotsOf(scene))).yaw};
                }
            }
            return true;
        });
    };

    const addExamples = () => {
        const offer = offerOf(sceneNow());
        if (!offer.length) {
            return;
        }
        const label = str.editorcharacterexamples;
        if (change(label, (characters) => {
            offer.forEach((e) => characters.push(JSON.parse(JSON.stringify(e))));
            return true;
        })) {
            deps.announce(`${label}: ${offer.map((e) => e.name).join(', ')}`);
        }
    };

    const remove = (id) => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        // One the tasks and rules need is not removed: the save would be refused.
        if (deps.needed(id, ((scene.characters || []).find((c) => c.id === id) || {}).name || id)) {
            return;
        }
        model.transact(str.editorcharacterremove, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target || !removePerson(target, id)) {
                return false;
            }
            deps.forget(draft, id);
            return true;
        });
    };

    // The words of the replies a tour adds, and its ending's name.
    const tourWords = () => ({start: str.editortourstart, next: str.editortournext, thanks: str.editortourthanks,
        ending: str.editortourending});

    /**
     * Change a person's tour (one undoable step).
     *
     * @param {string} id The person.
     * @param {Function} mutate Gets the person and the document (the draft's); returns false for no change.
     */
    const tour = (id, mutate) => {
        change(str.editortour, (characters, draft) => {
            const c = characters.find((x) => x.id === id);
            if (!c) {
                return false;
            }
            c.dialogue = saved(normalise(c.dialogue, str.editorcharacterdefaultline));
            const before = Object.keys(c.dialogue.lines);
            const ending = endingOf(c);
            if (mutate(c, draft) === false) {
                return false;
            }
            renameEnding(draft.graph, c.id, ending, endingOf(c));
            const task = dropTask(draft.graph, c, ending);
            if (task) {
                deps.forgetTask(draft.graph, task);
            }
            // The tour writes ordinary replies: a line that asks keeps only its two ways on.
            c.dialogue = saved(normalise(c.dialogue));
            forgetTalks(c, before.filter((line) => !c.dialogue.lines[line]));
            return true;
        });
    };

    /**
     * Change a person's conversation (one undoable step).
     *
     * @param {string} id The person.
     * @param {Function} mutate Gets the normalised dialogue to change; returns false for no change.
     * @param {boolean} [ending] The change is an ending's name: a tour whose ending it is takes it.
     */
    const talk = (id, mutate, ending = false) => {
        change(str.editorconversation, (characters, draft) => {
            const c = characters.find((x) => x.id === id);
            if (!c) {
                return false;
            }
            const d = normalise(c.dialogue, str.editorcharacterdefaultline);
            const was = stopsOf(c).map((stop) => stop.line);
            const had = endingOf(c);
            const before = Object.keys(d.lines);
            if (mutate(d) === false) {
                return false;
            }
            c.dialogue = saved(d);
            forgetTalks(c, before.filter((line) => !d.lines[line]));
            if (was.length) {
                // The tour runs over these lines: its stops still lead on to each other.
                retour(c, was, tourWords(), had, ending ? endingOf(c) : '');
                renameEnding(draft.graph, c.id, had, endingOf(c));
                // The tour writes ordinary replies: a line that asks keeps only its two ways on.
                c.dialogue = saved(normalise(c.dialogue));
            } else {
                tidyWays(c);
                renameEnding(draft.graph, c.id, had, endingOf(c));
            }
            return true;
        });
    };

    /**
     * The room's places a person can point at or take someone to, by name (places.js).
     *
     * @param {Object} c The person.
     * @returns {Object[]} [{id, name}]
     */
    const placesFor = (c) => {
        const doc = model.getDocument();
        return nameablePlaces(sceneNow(), doc.scenes, doc.graph).filter((place) => place.id !== c.id);
    };

    /**
     * What a pointing line points at: the room's places by name (places.js), nothing in particular, or the spot of the
     * room a line was given.
     *
     * @param {Object} c The person.
     * @param {string} lineid The line's id.
     * @param {Object} line The line.
     * @param {string} [key] The field's name in data-key.
     * @returns {HTMLElement}
     */
    const pointsAt = (c, lineid, line, key = 'point') => {
        const select = document.createElement('select');
        select.className = 'form-select form-select-sm w-auto';
        select.dataset.key = `${c.id}|${lineid}|${key}`;
        if (!line.lead) {
            // One who leads the way goes to a place: there is no "nothing in particular".
            select.add(new Option(str.editorlinepointnone, '', false, line.point === undefined));
        }
        if (Array.isArray(line.point)) {
            select.add(new Option(str.editorlinepointposition, '@', false, true));
        }
        const places = placesFor(c);
        if (typeof line.point === 'string' && !places.some((place) => place.id === line.point)) {
            places.push({id: line.point, name: line.point});
        }
        places.forEach((place) => select.add(new Option(place.name, place.id, false, line.point === place.id)));
        select.addEventListener('change', () => talk(c.id, (x) => {
            if (select.value === '@') {
                return false;
            }
            if (select.value) {
                x.lines[lineid].point = select.value;
                x.lines[lineid].gesture = 'point';
            } else {
                delete x.lines[lineid].point;
            }
            return true;
        }));
        return select;
    };

    /**
     * What a reply that goes on counts as (a rule may move a meter by it).
     *
     * @param {Object} c The person.
     * @param {string} lineid The line.
     * @param {Object} reply The reply.
     * @param {number} i Its place under the line.
     * @returns {HTMLElement}
     */
    const countsPick = (c, lineid, reply, i) => {
        const pick = document.createElement('select');
        pick.className = 'form-select form-select-sm w-auto';
        pick.dataset.key = `${c.id}|${lineid}|${i}|counts`;
        pick.add(new Option(str.editorreplycountsno, '', false, !reply.counts));
        // A name the form does not offer (from a file) stays as it is.
        STRATEGIES.concat(reply.counts && !STRATEGIES.includes(reply.counts) ? [reply.counts] : []).forEach((name) =>
            pick.add(new Option(str[`editorcounts_${name}`] || name, name, false, reply.counts === name)));
        pick.addEventListener('change', () => talk(c.id, (x) => {
            const one = x.lines[lineid].replies[i];
            if (pick.value) {
                one.counts = pick.value;
            } else {
                delete one.counts;
            }
        }));
        return pick;
    };

    /**
     * Whether a line comes through wrong the first time, how, and the words shown instead.
     *
     * @param {Object} c The person.
     * @param {string} lineid The line.
     * @param {Object} line The line.
     * @returns {HTMLElement}
     */
    const glitchFields = (c, lineid, line) => {
        const wrap = document.createElement('div');
        const kind = document.createElement('select');
        kind.className = 'form-select form-select-sm w-auto';
        kind.dataset.key = `${c.id}|${lineid}|glitch`;
        const now = line.glitch || null;
        kind.add(new Option(str.editorglitchnone, '', false, !now));
        GLITCHES.forEach((one) => kind.add(new Option(str[`editorglitch_${one}`] || one, one, false, !!now && now.kind === one)));
        kind.addEventListener('change', () => talk(c.id, (x) => {
            if (kind.value) {
                x.lines[lineid].glitch = Object.assign({text: ''}, x.lines[lineid].glitch, {kind: kind.value});
            } else {
                delete x.lines[lineid].glitch;
            }
        }));
        wrap.append(field(str.editorglitch, kind));
        if (!now) {
            return wrap;
        }
        const text = document.createElement('textarea');
        text.className = 'form-control form-control-sm';
        text.rows = 2;
        text.value = now.text;
        text.dataset.key = `${c.id}|${lineid}|glitchtext`;
        text.addEventListener('change', () => talk(c.id, (x) => {
            x.lines[lineid].glitch.text = text.value.trim();
        }));
        const lang = document.createElement('input');
        lang.className = 'form-control form-control-sm';
        lang.value = now.lang || '';
        lang.dataset.key = `${c.id}|${lineid}|glitchlang`;
        lang.addEventListener('change', () => talk(c.id, (x) => {
            if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang.value.trim())) {
                x.lines[lineid].glitch.lang = lang.value.trim();
            } else {
                delete x.lines[lineid].glitch.lang;
            }
        }));
        wrap.append(field(str.editorglitchtext, text), field(str.editorglitchlang, lang),
            helpFor(str.editorglitchtext, str.editorglitchhelp));
        return wrap;
    };

    /**
     * The activity's questions a line can ask: each question task, labelled as the logic editor labels it.
     *
     * @returns {Object[]} [{slot, label}]
     */
    const questionSlots = () => {
        const graph = model.getDocument().graph;
        return (graph && Array.isArray(graph.objectives) ? graph.objectives : []).filter((o) => o && typeof o === 'object')
            .map((o, i) => ({type: o.type, slot: o.slot, title: String(o.title || '').trim() !== '' ? String(o.title)
                : str.logicobjective.replace('{$a}', String(i + 1))}))
            .filter((o) => o.type === 'answer_question' && Number.isInteger(o.slot))
            // (A function as the replacement: a title may have a "$" in it.)
            .map((o) => ({slot: o.slot, label: str.logicslotoption.replace('{$a->title}', () => o.title)
                .replace('{$a->slot}', String(o.slot))}));
    };

    /**
     * The name of the question a line asks.
     *
     * @param {number} slot The question's slot.
     * @returns {string}
     */
    const questionLabel = (slot) => (questionSlots().find((q) => q.slot === slot)
        || {label: str.editorasksgone.replace('{$a}', String(slot))}).label;

    /**
     * A line's title in lists; one that asks and has no words of its own goes by its question.
     *
     * @param {Object} d The conversation, normalise()d.
     * @param {string} id The line.
     * @returns {string}
     */
    const titleOf = (d, id) => lineTitle(d, id)
        + (d.lines[id].asks !== undefined && !d.lines[id].text.trim() ? questionLabel(d.lines[id].asks) : '');

    /**
     * Which question a line asks, if any; a short text instead while the activity has no question.
     *
     * @param {Object} c The person.
     * @param {string} lineid The line.
     * @param {Object} line The line.
     * @returns {HTMLElement}
     */
    const asksField = (c, lineid, line) => {
        const questions = questionSlots();
        const asks = line.asks !== undefined;
        if (!questions.length && !asks) {
            const none = document.createElement('p');
            none.className = 'small text-body-secondary mb-1';
            none.textContent = str.editorasksnotask;
            return none;
        }
        const select = document.createElement('select');
        select.className = 'form-select form-select-sm w-auto';
        select.dataset.key = `${c.id}|${lineid}|asks`;
        select.add(new Option(str.editorasksnone, '', false, !asks));
        questions.forEach((q) => select.add(new Option(q.label, String(q.slot), false, line.asks === q.slot)));
        if (asks && !questions.some((q) => q.slot === line.asks)) {
            select.add(new Option(questionLabel(line.asks), String(line.asks), false, true));
        }
        select.addEventListener('change', () => talk(c.id, (x) => (select.value
            ? setAsks(x, lineid, Number(select.value)) : clearAsks(x, lineid))));
        return field(str.editorasks, select);
    };

    /**
     * Where a reply, or a way on after an answer, leads: another line, or an ending and its name.
     *
     * @param {Object} c The person.
     * @param {Object} d The conversation, normalise()d.
     * @param {string} lineid The line.
     * @param {number} i The reply's place under the line.
     * @param {string} [label] The choice's label.
     * @returns {HTMLElement[]}
     */
    const goesFields = (c, d, lineid, i, label = str.editorreplygoesto) => {
        const r = d.lines[lineid].replies[i];
        const goes = document.createElement('select');
        goes.className = 'form-select form-select-sm w-auto';
        goes.dataset.key = `${c.id}|${lineid}|${i}|goes`;
        if (r.on && r.end === undefined && !d.lines[r.next]) {
            // Nothing chosen yet: said so, or the first line would look chosen.
            goes.add(new Option(str.editorasksnowhere, '?', false, true));
        }
        order(d).forEach((target) => goes.add(new Option(titleOf(d, target), target, false, r.next === target)));
        if (r.on && Object.keys(d.lines).length < MAX_LINES) {
            goes.add(new Option(str.editorasksnewline, '+'));
        }
        goes.add(new Option(str.editorreplyends, '', false, r.end !== undefined));
        goes.addEventListener('change', () => talk(c.id, (x) => {
            const reply = x.lines[lineid].replies[i];
            const target = goes.value === '+' ? addLine(x, '') : goes.value;
            if (goes.value === '?' || (goes.value && !target)) {
                return false;
            }
            if (target) {
                delete reply.end;
                delete reply.title;
                reply.next = target;
            } else {
                delete reply.next;
                reply.end = endingId(str.editorendingdefault) || 'End';
            }
            return true;
        }));
        if (r.end === undefined) {
            return [field(label, goes)];
        }
        const end = document.createElement('input');
        end.className = 'form-control form-control-sm';
        end.value = endingName(r.end);
        end.dataset.key = `${c.id}|${lineid}|${i}|end`;
        end.addEventListener('change', () => talk(c.id, (x) => {
            x.lines[lineid].replies[i].end = endingId(end.value);
        }, true));
        const title = document.createElement('input');
        title.className = 'form-control form-control-sm';
        title.maxLength = TITLE_LENGTH;
        title.value = r.title || '';
        title.dataset.key = `${c.id}|${lineid}|${i}|title`;
        title.addEventListener('change', () => talk(c.id, (x) => {
            const reply = x.lines[lineid].replies[i];
            if (title.value.trim()) {
                reply.title = title.value.trim();
            } else {
                delete reply.title;
            }
        }));
        return [field(label, goes), field(str.editorendingname, end), field(str.editorendingtitle, title)];
    };

    /** @var {Map} Openings being added, per person: [{line}] until a condition is picked (then they are stored). */
    const pendingOpenings = new Map();
    const storyNow = () => ({doc: model.getDocument(), scene: sceneNow(),
        activities: (context.info && context.info.activities) || [], spots: []});
    const pick = conditionPicker(storyNow, {allowed: OPENING_ATOMS, idprefix: 'vrroom-opening'});
    const replyPick = conditionPicker(storyNow, {allowed: OPENING_ATOMS, idprefix: 'vrroom-replywhen'});

    /**
     * How one person's conversation opens: lines chosen by condition, in order, and the line otherwise.
     *
     * @param {Object} c The person.
     * @param {Object} d The conversation, normalise()d.
     * @returns {HTMLElement}
     */
    const openings = (c, d) => {
        const {rules, otherwise} = openingsOf(d);
        const extra = pendingOpenings.get(c.id) || [];
        const fieldset = document.createElement('fieldset');
        fieldset.className = 'border rounded p-2 mb-2 vrroom-editor-openings';
        const legend = document.createElement('legend');
        legend.className = 'small fw-bold float-none w-auto px-1 mb-0';
        legend.textContent = str.storyopenings;
        legend.append(' ', helpFor(str.storyopenings, str.storyopeningshelp));
        fieldset.append(legend);
        const store = (list, other) => talk(c.id, (x) => setOpenings(x, list, other));
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const lineSelect = (current, key, onchange) => {
            const select = document.createElement('select');
            select.className = 'form-select form-select-sm w-auto';
            select.dataset.key = key;
            order(d).forEach((id) => select.add(new Option(titleOf(d, id), id, false, id === current)));
            select.addEventListener('change', () => onchange(select.value));
            return select;
        };
        const removeButton = (key, onclick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm btn-outline-secondary';
            b.textContent = str.storyopeningremove;
            b.dataset.key = key;
            b.addEventListener('click', onclick);
            return b;
        };
        const row = (n, when, line, onwhen, online, onremove) => {
            const div = document.createElement('div');
            div.className = 'd-flex flex-wrap align-items-start gap-2 mb-2 border-bottom pb-2';
            const label = document.createElement('span');
            label.className = 'small fw-bold pt-1';
            label.textContent = str.storyopeningif;
            const says = document.createElement('span');
            says.className = 'small pt-1';
            says.textContent = str.storyopeningsays;
            div.append(label, pick(when, onwhen), says, lineSelect(line, `${c.id}|opening|${n}|line`, online),
                removeButton(`${c.id}|opening|${n}|remove`, onremove));
            return div;
        };
        rules.forEach((r, i) => fieldset.append(row(i, r.when, r.line, (when) => {
            if (when && !same(when, r.when)) {
                store(rules.map((x, j) => (j === i ? {when: when, line: x.line} : x)), otherwise);
            }
        }, (line) => store(rules.map((x, j) => (j === i ? {when: x.when, line: line} : x)), otherwise),
        () => store(rules.filter((x, j) => j !== i), otherwise))));
        extra.forEach((r, k) => fieldset.append(row(rules.length + k, null, r.line, (when) => {
            if (when) {
                extra.splice(k, 1);
                store(rules.concat([{when: when, line: r.line}]), otherwise);
            }
        }, (line) => {
            r.line = line;
        }, () => {
            extra.splice(k, 1);
            refresh();
        })));
        const last = document.createElement('div');
        last.className = 'd-flex flex-wrap align-items-center gap-2';
        const lastlabel = document.createElement('span');
        lastlabel.className = 'small fw-bold';
        lastlabel.textContent = rules.length || extra.length ? str.storyopeningotherwise : str.storyopeningfirst;
        last.append(lastlabel, lineSelect(otherwise, `${c.id}|opening|otherwise`, (line) => store(rules, line)));
        if (rules.length + extra.length < MAX_OPENINGS - 1 && Object.keys(d.lines).length > 1) {
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'btn btn-sm btn-outline-primary';
            add.textContent = str.storyopeningadd;
            add.dataset.key = `${c.id}|opening|add`;
            add.addEventListener('click', () => {
                extra.push({line: order(d).find((id) => id !== otherwise) || otherwise});
                pendingOpenings.set(c.id, extra);
                refresh();
            });
            last.append(add);
        }
        fieldset.append(last);
        return fieldset;
    };

    /**
     * The conversation form of one person: the preview, then each line with its replies.
     *
     * @param {Object} c The person.
     * @returns {HTMLElement}
     */
    const conversation = (c) => {
        const d = normalise(c.dialogue, '');
        const box = document.createElement('details');
        box.className = 'vrroom-editor-conversation w-100 mt-1';
        box.open = opened.has(c.id);
        box.addEventListener('toggle', () => (box.open ? opened.add(c.id) : opened.delete(c.id)));
        const summary = document.createElement('summary');
        summary.className = 'small';
        summary.dataset.key = `${c.id}|summary`;
        summary.textContent = `${str.editorconversation} (${str.editorconversationlines.replace('{$a}',
            String(Object.keys(d.lines).length))})`;
        box.append(summary, preview(c, d), openings(c, d));
        const issues = problems(d, questionSlots().map((q) => q.slot));
        const lost = unreachable(d);
        const say = (where, problem) => {
            const p = document.createElement('p');
            p.className = 'small text-danger mb-1';
            p.textContent = str[`editorproblem_${problem}`];
            where.append(p);
        };
        order(d).forEach((lineid, n) => {
            const line = d.lines[lineid];
            const fieldset = document.createElement('fieldset');
            fieldset.className = 'border rounded p-2 mb-2';
            fieldset.dataset.line = lineid;
            const legend = document.createElement('legend');
            legend.className = 'small fw-bold float-none w-auto px-1 mb-0';
            legend.textContent = titleOf(d, lineid);
            const text = document.createElement('textarea');
            text.className = 'form-control form-control-sm';
            text.rows = 2;
            text.value = line.text;
            text.dataset.key = `${c.id}|${lineid}|text`;
            text.addEventListener('change', () => talk(c.id, (x) => {
                x.lines[lineid].text = text.value.trim();
            }));
            const gesture = document.createElement('select');
            gesture.className = 'form-select form-select-sm w-auto';
            gesture.dataset.key = `${c.id}|${lineid}|gesture`;
            gesture.add(new Option(str.editorgesturenone, '', false, !line.gesture));
            idsOf('gesture').forEach((g) => gesture.add(new Option(str[`editorgesture_${g}`] || g, g, false,
                line.gesture === g && !line.lead)));
            // "Lead the way" is a point at a place with lead: true, so a site without it still points. Not on a tour's stop.
            const leadsto = isStop(c, lineid) ? [] : placesFor(c);
            if (line.lead || leadsto.length) {
                gesture.add(new Option(str.editorgesture_lead, 'lead', false, line.lead === true));
            }
            gesture.addEventListener('change', () => talk(c.id, (x) => {
                delete x.lines[lineid].lead;
                if (gesture.value === 'lead') {
                    x.lines[lineid].gesture = 'point';
                    x.lines[lineid].lead = true;
                    if (typeof x.lines[lineid].point !== 'string') {
                        x.lines[lineid].point = leadsto[0].id;
                    }
                    return;
                }
                if (gesture.value) {
                    x.lines[lineid].gesture = gesture.value;
                } else {
                    delete x.lines[lineid].gesture;
                }
                if (!needsTarget(gesture.value) && !isStop(c, lineid)) {
                    // (A stop of a tour keeps its place whatever the guide does there.)
                    delete x.lines[lineid].point;
                }
            }));
            fieldset.append(legend, field(str.editorlinetext, text));
            issues.filter((i) => i.line === lineid && i.reply < 0).forEach((i) => say(fieldset, i.problem));
            if (n > 0 && lost.includes(lineid)) {
                const warn = document.createElement('p');
                warn.className = 'small text-warning-emphasis mb-1';
                warn.textContent = str.editorlineunreached;
                fieldset.append(warn);
            }
            fieldset.append(field(str.editorlinegesture, gesture));
            if (needsTarget(line.gesture)) {
                fieldset.append(field(str.editorlinepoint, pointsAt(c, lineid, line)));
            }
            const asks = line.asks !== undefined;
            // A stop of a tour waits for a question in the tour's own form: its replies are the tour's.
            if (asks || !isStop(c, lineid)) {
                fieldset.append(asksField(c, lineid, line));
            }
            if (!asks) {
                fieldset.append(glitchFields(c, lineid, line));
            }
            const replies = document.createElement('ol');
            replies.className = 'ps-3 mb-1';
            (line.replies || []).forEach((r, i) => {
                const li = document.createElement('li');
                li.className = 'd-flex flex-wrap align-items-end mb-1';
                if (asks) {
                    li.append(...goesFields(c, d, lineid, i, r.on === 'right' ? str.editorasksright : str.editoraskswrong));
                    issues.filter((p) => p.line === lineid && p.reply === i).forEach((p) => say(li, p.problem));
                    replies.append(li);
                    return;
                }
                const rt = document.createElement('input');
                rt.className = 'form-control form-control-sm';
                rt.value = r.text;
                rt.dataset.key = `${c.id}|${lineid}|${i}|text`;
                rt.addEventListener('change', () => talk(c.id, (x) => {
                    x.lines[lineid].replies[i].text = rt.value.trim();
                }));
                li.append(field(str.editorreplytext, rt), ...goesFields(c, d, lineid, i));
                if (r.end === undefined) {
                    li.append(field(str.editorreplycounts, countsPick(c, lineid, r, i)));
                }
                const del = document.createElement('button');
                del.type = 'button';
                del.className = 'btn btn-sm btn-outline-secondary mb-1';
                del.textContent = str.editorreplyremove;
                del.dataset.key = `${c.id}|${lineid}|${i}|remove`;
                del.addEventListener('click', () => talk(c.id, (x) => {
                    x.lines[lineid].replies.splice(i, 1);
                    if (!x.lines[lineid].replies.length) {
                        delete x.lines[lineid].replies;
                    }
                }));
                li.append(del);
                // Carry and show: the reply shows an item, and is offered only if a condition holds (VR Assign).
                const more = document.createElement('div');
                more.className = 'w-100';
                more.append(replyControls(r, (reply) => talk(c.id, (x) => {
                    x.lines[lineid].replies[i] = reply;
                }), {story: sceneNow(), conditionPicker: replyPick}));
                li.append(more);
                issues.filter((p) => p.line === lineid && p.reply === i).forEach((p) => say(li, p.problem));
                replies.append(li);
            });
            fieldset.append(replies);
            const buttons = document.createElement('div');
            buttons.className = 'd-flex flex-wrap gap-1';
            if (!asks && (line.replies || []).length < MAX_REPLIES) {
                const addreply = document.createElement('button');
                addreply.type = 'button';
                addreply.className = 'btn btn-sm btn-outline-primary';
                addreply.textContent = str.editorreplyadd;
                addreply.dataset.key = `${c.id}|${lineid}|addreply`;
                addreply.addEventListener('click', () => talk(c.id, (x) => {
                    x.lines[lineid].replies = (x.lines[lineid].replies || []).concat([{text: str.editorreplydefault,
                        end: endingId(str.editorendingdefault) || 'End'}]);
                }));
                buttons.append(addreply);
            }
            if (n > 0) {
                const removeline = document.createElement('button');
                removeline.type = 'button';
                removeline.className = 'btn btn-sm btn-outline-danger';
                removeline.textContent = str.editorlineremove;
                removeline.dataset.key = `${c.id}|${lineid}|removeline`;
                removeline.addEventListener('click', () => {
                    const stop = stopsOf(c).findIndex((s) => s.line === lineid);
                    if (stop >= 0) {
                        tour(c.id, (x) => removeStop(x, stop, tourWords()));
                    } else {
                        talk(c.id, (x) => {
                            // A line said on a tour: what led to it goes on where it led.
                            passBy({dialogue: x, tour: c.tour}, lineid);
                            return removeLine(x, lineid);
                        });
                    }
                });
                buttons.append(removeline);
            }
            fieldset.append(buttons);
            box.append(fieldset);
        });
        if (Object.keys(d.lines).length < MAX_LINES) {
            const addline = document.createElement('button');
            addline.type = 'button';
            addline.className = 'btn btn-sm btn-outline-primary';
            addline.textContent = str.editorlineadd;
            addline.dataset.key = `${c.id}|addline`;
            addline.addEventListener('click', () => talk(c.id, (x) => (addLine(x, '') ? true : false)));
            box.append(addline);
        }
        return box;
    };

    /**
     * The bubble as a student sees it, and played through: its reply buttons go on as in the room.
     *
     * @param {Object} c The person.
     * @param {Object} d Their normalised dialogue.
     * @returns {HTMLElement}
     */
    const preview = (c, d) => {
        const wrap = document.createElement('div');
        wrap.className = 'vrroom-editor-bubblepreview my-2';
        const label = document.createElement('p');
        label.className = 'small text-body-secondary mb-1';
        label.textContent = str.editorbubblepreview;
        const bubble = document.createElement('div');
        bubble.className = 'vrroom-editor-bubble';
        bubble.setAttribute('role', 'group');
        bubble.setAttribute('aria-label', `${str.editorbubblepreview}: ${c.name || ''}`);
        let at = previewat.get(c.id) || d.start;
        if (!at.startsWith('end:') && !d.lines[at]) {
            at = d.start;
        }
        const name = document.createElement('strong');
        name.textContent = c.name || '';
        const said = document.createElement('p');
        said.className = 'mb-1';
        const buttons = document.createElement('div');
        buttons.className = 'vrroom-npc-replies d-flex flex-wrap gap-1';
        const go = (where) => {
            previewat.set(c.id, where);
            refresh();
        };
        if (at.startsWith('end:')) {
            said.textContent = str.editorpreviewended.replace('{$a}', endingName(at.slice(4)));
        } else {
            said.textContent = d.lines[at].text || (d.lines[at].asks !== undefined ? questionLabel(d.lines[at].asks) : '');
            (d.lines[at].replies || []).forEach((r, i) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'btn btn-sm btn-outline-primary';
                // (After a question the student answers it; here both ways can be tried.)
                const way = r.on === 'right' ? str.editorasksright : str.editoraskswrong;
                b.textContent = r.on ? way : `${i + 1}. ${r.text}`;
                b.dataset.key = `${c.id}|preview|${i}`;
                const next = d.lines[r.next] ? r.next : d.start;
                b.addEventListener('click', () => go(r.end !== undefined ? `end:${r.end}` : next));
                buttons.append(b);
            });
        }
        if (at !== d.start) {
            const again = document.createElement('button');
            again.type = 'button';
            again.className = 'btn btn-sm btn-link';
            again.textContent = str.editorpreviewrestart;
            again.dataset.key = `${c.id}|preview|restart`;
            again.addEventListener('click', () => go(d.start));
            buttons.append(again);
        }
        bubble.append(name, said, buttons);
        wrap.append(label, bubble);
        return wrap;
    };

    /**
     * A person's routine: standing at their place, or walking between points (placed where the view is looking), with
     * a pause at each.
     *
     * @param {Object} c The person.
     * @returns {HTMLElement}
     */
    // The avatar, part by part (when the avatar designer is installed): a closed "Look" under the person.
    const lookOf = (c) => {
        const avatar = context.info && context.info.avatar;
        const box = document.createElement('details');
        box.className = 'w-100 mb-1';
        if (!avatar || !Array.isArray(avatar.parts)) {
            return document.createDocumentFragment();
        }
        box.open = lookopen.has(c.id);
        box.addEventListener('toggle', () => (box.open ? lookopen.add(c.id) : lookopen.delete(c.id)));
        const summary = document.createElement('summary');
        summary.className = 'small';
        summary.textContent = str.editorcharacterlook;
        summary.dataset.key = `${c.id}|look`;
        box.append(summary);
        const design = (c.look && c.look.avatar) || null;
        if (!design) {
            const hint = document.createElement('p');
            hint.className = 'small text-body-secondary mb-1';
            hint.textContent = str.editorcharacterlookdefault;
            box.append(hint);
        }
        const now = design || Object.assign({}, avatar.defaults || {});
        const row = document.createElement('div');
        row.className = 'd-flex flex-wrap';
        avatar.parts.forEach((part) => {
            let input;
            if (part.flag) {
                input = document.createElement('input');
                input.type = 'checkbox';
                input.className = 'form-check-input';
                input.checked = now[part.key] === true;
                input.addEventListener('change', () => edit(c.id, 'look:' + part.key, input.checked));
            } else {
                input = document.createElement('select');
                input.className = 'form-select form-select-sm';
                (part.options || []).forEach((o) => input.add(new Option(o.label, o.value, false,
                    String(now[part.key]) === o.value)));
                input.addEventListener('change', () => edit(c.id, 'look:' + part.key, input.value));
            }
            input.dataset.key = `${c.id}|look|${part.key}`;
            row.append(field(part.label, input));
        });
        box.append(row);
        return box;
    };

    /**
     * A button that puts patrol point i (or a new last point) where the teacher next clicks the room in the 3D view,
     * or, with Enter in the view, in front of where they stand there (editor_view pickPoint). The typed fields stay.
     *
     * @param {Object} c The person.
     * @param {number} i The point's index.
     * @param {string} label Its accessible name.
     * @param {string} text Its text.
     * @returns {HTMLElement|null} null without a 3D view
     */
    const pickButton = (c, i, label, text) => {
        if (!deps.view || !deps.view.pickPoint) {
            return null;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.setAttribute('aria-label', label);
        button.dataset.key = `${c.id}|pick|${i}`;
        button.addEventListener('click', () => {
            if (deps.announce) {
                deps.announce(str.editorpatrolpickhint);
            }
            const key = button.dataset.key;
            deps.view.pickPoint().then((at) => {
                if (at === undefined) {
                    // Another pick took over: it has the focus.
                    return null;
                }
                if (at) {
                    edit(c.id, 'pointat', {i: i, at: at});
                }
                // Back to the card: the same button (redrawn), or the person's patrol list.
                const back = region.querySelector(`[data-key="${CSS.escape(key)}"]`)
                    || region.querySelector(`[data-key="${CSS.escape(c.id + '|addpoint')}"]`);
                if (back) {
                    back.focus();
                }
                if (at && deps.announce) {
                    const words = {number: String(i + 1), x: at[0].toFixed(1), z: at[2].toFixed(1)};
                    deps.announce(str.editorpatrolpicked.replace(/\{\$a->(number|x|z)\}/g, (m, k) => words[k]));
                }
                return null;
            }).catch(() => null);
        });
        return button;
    };

    /**
     * What a walker does at a point of the round, what they look at there and how long they stay.
     *
     * @param {Object} c The person.
     * @param {number} i The point's index.
     * @returns {HTMLElement}
     */
    const stopFields = (c, i) => {
        const stop = (Array.isArray(c.routine.stops) && c.routine.stops[i]) || {};
        const store = (key, value) => edit(c.id, 'stop', {i: i, key: key, value: value});
        const wrap = document.createElement('div');
        wrap.className = 'd-flex flex-wrap align-items-end';
        const named = (key, label, input) => {
            input.setAttribute('aria-label', `${str.editorpatrolpoint} ${i + 1}: ${label}`);
            input.dataset.key = `${c.id}|stop|${i}|${key}`;
            wrap.append(field(label, input));
        };
        const act = document.createElement('select');
        act.className = 'form-select form-select-sm w-auto';
        act.add(new Option(str.editorgesturenone, '', false, !stop.do));
        Object.keys(ROUND_ACTS).map((id) => [id, str[`editorroundact_${id}`]])
            .concat(ROUND_GESTURES.map((id) => [id, str[`editorgesture_${id}`]]))
            .forEach(([id, label]) => act.add(new Option(label || id, id, false, stop.do === id)));
        act.addEventListener('change', () => store('do', act.value));
        named('do', str.editorstopdo, act);

        const look = document.createElement('select');
        look.className = 'form-select form-select-sm w-auto';
        look.add(new Option(str.editorlinepointnone, '', false, !stop.look));
        if (Array.isArray(stop.look)) {
            look.add(new Option(`${str.editorlinepointposition} (${stop.look.map((v) => Number(v).toFixed(1)).join(', ')})`,
                '@', false, true));
        }
        const things = lookablesOf(sceneNow(), c.id);
        if (typeof stop.look === 'string' && !things.some((thing) => thing.id === stop.look)) {
            things.push({id: stop.look, name: stop.look});
        }
        things.forEach((thing) => look.add(new Option(thing.name, `id:${thing.id}`, false, stop.look === thing.id)));
        if (deps.view && deps.view.pickPoint) {
            look.add(new Option(str.editorpatrolpick, 'pick'));
        }
        look.addEventListener('change', () => {
            if (look.value === 'pick') {
                pickLook(c, i, look.dataset.key);
            } else if (look.value !== '@') {
                store('look', look.value.slice(3));
            }
        });
        named('look', str.editorstoplook, look);

        const pause = document.createElement('input');
        pause.type = 'number';
        pause.min = '0';
        pause.max = '120';
        pause.className = 'form-control form-control-sm';
        pause.style.width = '6rem';
        pause.placeholder = String(c.routine.pause === undefined ? 6 : c.routine.pause);
        pause.value = stop.pause === undefined ? '' : String(stop.pause);
        pause.addEventListener('change', () => store('pause', pause.value));
        named('pause', str.editorstoppause, pause);
        return wrap;
    };

    /**
     * Let the teacher click the spot of the room a walker looks at from a point of the round.
     *
     * @param {Object} c The person.
     * @param {number} i The point's index.
     * @param {string} key The field's data-key, which gets the focus back.
     */
    const pickLook = (c, i, key) => {
        if (deps.announce) {
            deps.announce(str.editorstoplookhint);
        }
        deps.view.pickPoint().then((at) => {
            if (at === undefined) {
                // Another pick took over: it has the focus.
                return null;
            }
            if (at) {
                edit(c.id, 'stop', {i: i, key: 'look', value: at});
            } else {
                refresh();
            }
            const back = region.querySelector(`[data-key="${CSS.escape(key)}"]`);
            if (back) {
                back.focus();
            }
            return null;
        }).catch(() => null);
    };

    const routineOf = (c) => {
        const wrap = document.createElement('div');
        wrap.className = 'd-flex flex-wrap align-items-end w-100';
        const kind = document.createElement('select');
        kind.className = 'form-select form-select-sm w-auto';
        kind.dataset.key = `${c.id}|routine`;
        const patrol = (c.routine || {}).kind === 'patrol';
        const along = (c.routine || {}).kind === 'companion';
        kind.add(new Option(str.editorroutine_stand, 'stand', false, !patrol && !along));
        kind.add(new Option(str.editorroutine_patrol, 'patrol', false, patrol));
        kind.add(new Option(str.editorroutine_companion, 'companion', false, along));
        kind.addEventListener('change', () => edit(c.id, 'routine', kind.value));
        wrap.append(field(str.editorroutine, kind));
        if (!patrol) {
            return wrap;
        }
        const points = c.routine.points || [];
        const list = document.createElement('ol');
        list.className = 'small mb-1 ps-3 w-100';
        points.forEach((q, i) => {
            const li = document.createElement('li');
            li.className = 'mb-1';
            li.append(str.editorpatrolpoint, ' ');
            // Where the point is, typed (X and Z across the floor); "Add a point" fills them from the 3D view.
            [['x', 0, str.editorpositionx], ['z', 2, str.editorpositionz]].forEach(([axis, k, label]) => {
                const n = document.createElement('input');
                n.type = 'number';
                n.step = '0.1';
                n.className = 'form-control form-control-sm d-inline-block me-1';
                n.style.width = '5.5rem';
                n.value = String(Number(q[k]) || 0);
                n.setAttribute('aria-label', `${str.editorpatrolpoint} ${i + 1}: ${label}`);
                n.dataset.key = `${c.id}|point|${i}|${axis}`;
                n.addEventListener('change', () => edit(c.id, 'pointcoord', {i: i, axis: axis, value: n.value}));
                li.append(n);
            });
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'btn btn-link btn-sm p-0';
            del.textContent = str.editorpatrolremove;
            del.dataset.key = `${c.id}|point|${i}`;
            del.addEventListener('click', () => edit(c.id, 'removepoint', i));
            const pick = pickButton(c, i, `${str.editorpatrolpick}: ${str.editorpatrolpoint} ${i + 1}`, str.editorpatrolpick);
            if (pick) {
                pick.className = 'btn btn-link btn-sm p-0 me-2';
                li.append(pick);
            }
            li.append(del, stopFields(c, i));
            list.append(li);
        });
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'btn btn-sm btn-outline-primary mb-1 me-2';
        add.textContent = str.editorpatroladd;
        add.dataset.key = `${c.id}|addpoint`;
        add.disabled = points.length >= 6;
        add.addEventListener('click', () => edit(c.id, 'addpoint', ''));
        const addpick = points.length < MAX_PATROL ? pickButton(c, points.length, str.editorpatrolpickadd, str.editorpatrolpickadd)
            : null;
        if (addpick) {
            addpick.className = 'btn btn-sm btn-outline-secondary mb-1 me-2';
        }
        const pause = document.createElement('input');
        pause.type = 'number';
        pause.min = '0';
        pause.max = '120';
        pause.className = 'form-control form-control-sm';
        pause.value = String(c.routine.pause === undefined ? 6 : c.routine.pause);
        pause.dataset.key = `${c.id}|pause`;
        pause.addEventListener('change', () => edit(c.id, 'pause', pause.value));
        wrap.append(...[add, addpick].filter((el) => el), field(str.editorpatrolpause, pause), list);
        if (points.length < 2) {
            const note = document.createElement('p');
            note.className = 'small text-danger mb-1 w-100';
            note.textContent = str.editorpatroltwo;
            wrap.append(note);
        }
        return wrap;
    };

    /**
     * A small button of the tour's form.
     *
     * @param {string} text Its text.
     * @param {string} key Its data-key.
     * @param {Function} onclick What it does.
     * @param {string} [look] Its Bootstrap look.
     * @param {string[]} [then] Where the focus goes when the button itself is gone or can do no more (data-keys, first found).
     * @returns {HTMLElement}
     */
    const tourButton = (text, key, onclick, look = 'btn-outline-secondary', then = []) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `btn btn-sm ${look}`;
        button.textContent = text;
        button.dataset.key = key;
        button.addEventListener('click', () => {
            onclick();
            const next = [key].concat(then).map((k) => region.querySelector(`[data-key="${CSS.escape(k)}"]`))
                .find((el) => el && !el.disabled);
            if (next && !region.contains(document.activeElement)) {
                next.focus();
            }
        });
        return button;
    };

    /**
     * Where the guide stands at a stop: found by the room, or a spot picked in the 3D view.
     *
     * @param {Object} c The person.
     * @param {number} i The stop's index.
     * @param {Object} row The stop (rowsOf()).
     * @returns {HTMLElement}
     */
    const standsAt = (c, i, row) => {
        const select = document.createElement('select');
        select.className = 'form-select form-select-sm w-auto';
        select.dataset.key = `${c.id}|tour|${row.line}|at`;
        select.add(new Option(str.editortourauto, '', false, !row.at));
        if (row.at) {
            select.add(new Option(`${str.editortourplace} (${row.at[0].toFixed(1)}, ${row.at[2].toFixed(1)})`, '@', false, true));
        }
        if (deps.view && deps.view.pickPoint) {
            select.add(new Option(str.editortourpick, 'pick'));
        }
        select.addEventListener('change', () => {
            if (select.value !== 'pick') {
                tour(c.id, (x) => (select.value === '' ? standAt(x, i, null) : false));
                return;
            }
            if (deps.announce) {
                deps.announce(str.editorpatrolpickhint);
            }
            deps.view.pickPoint().then((at) => {
                if (at === undefined) {
                    // Another pick took over: it has the focus.
                    return null;
                }
                if (at) {
                    // The stop may have moved while the spot was picked.
                    tour(c.id, (x) => standAt(x, stopsOf(x).findIndex((stop) => stop.line === row.line), at));
                } else {
                    refresh();
                }
                const back = region.querySelector(`[data-key="${CSS.escape(select.dataset.key)}"]`);
                if (back) {
                    back.focus();
                }
                return null;
            }).catch(() => null);
        });
        return select;
    };

    /**
     * The question a stop waits for: one of the activity's question tasks, or nothing.
     *
     * @param {Object} c The person.
     * @param {number} i The stop's index.
     * @param {Object} row The stop (rowsOf()).
     * @returns {HTMLElement}
     */
    const waitsFor = (c, i, row) => {
        const select = document.createElement('select');
        select.className = 'form-select form-select-sm w-auto';
        select.dataset.key = `${c.id}|tour|${row.line}|wait`;
        const questions = questionsOf(model.getDocument().graph);
        if (row.wait && !questions.some((q) => q.id === row.wait)) {
            questions.push({id: row.wait, title: row.wait});
        }
        select.add(new Option(str.editortourwaitnone, '', false, !row.wait && !row.other));
        if (row.other) {
            // A condition of the author's own on the reply (set in the conversation).
            select.add(new Option(str.editortourwaitother, '@', false, true));
        }
        questions.forEach((q) => select.add(new Option(q.title, q.id, false, q.id === row.wait)));
        select.addEventListener('change', () => tour(c.id, (x) => (select.value === '@' ? false
            : waitFor(x, i, select.value))));
        return select;
    };

    /**
     * One stop of a tour.
     *
     * @param {Object} c The person.
     * @param {number} i The stop's index.
     * @param {Object[]} rows The stops (rowsOf()).
     * @returns {HTMLElement}
     */
    const stopOf = (c, i, rows) => {
        const row = rows[i];
        const key = `${c.id}|tour|${row.line}`;
        const beside = rows[i + 1] || rows[i - 1];
        const li = document.createElement('li');
        const fieldset = document.createElement('fieldset');
        fieldset.className = 'border rounded p-2 mb-2';
        const legend = document.createElement('legend');
        legend.className = 'small fw-bold float-none w-auto px-1 mb-0';
        legend.textContent = str.editortourstop.replace('{$a}', String(i + 1));
        const text = document.createElement('textarea');
        text.className = 'form-control form-control-sm';
        text.rows = 2;
        text.value = row.text;
        text.dataset.key = `${key}|text`;
        text.addEventListener('change', () => talk(c.id, (x) => {
            x.lines[row.line].text = text.value.trim();
        }));
        const fields = document.createElement('div');
        fields.className = 'd-flex flex-wrap align-items-end';
        const pointed = {point: row.point === null ? undefined : row.point};
        fields.append(field(str.editorlinepoint, pointsAt(c, row.line, pointed, 'tourpoint')),
            field(str.editortourstands, standsAt(c, i, row)), field(str.editortourwait, waitsFor(c, i, row)));
        const buttons = document.createElement('div');
        buttons.className = 'd-flex flex-wrap gap-1';
        const up = tourButton(str.editortourup, `${key}|up`, () => tour(c.id, (x) => moveStop(x, i, -1, tourWords())),
            undefined, [`${key}|down`]);
        up.disabled = i === 0;
        const down = tourButton(str.editortourdown, `${key}|down`, () => tour(c.id, (x) => moveStop(x, i, 1, tourWords())),
            undefined, [`${key}|up`]);
        down.disabled = i === rows.length - 1;
        buttons.append(up, down, tourButton(str.editortourremove, `${key}|remove`,
            () => tour(c.id, (x) => removeStop(x, i, tourWords())), 'btn-outline-danger',
            [beside ? `${c.id}|tour|${beside.line}|remove` : '', `${c.id}|tour|add`]));
        if (deps.tryTour && i > 0) {
            buttons.append(tourButton(str.editortourtryfrom, `${key}|try`, () => deps.tryTour(c.id, row.line)));
        }
        fieldset.append(legend, field(str.editortoursays, text), fields);
        const line = normalise(c.dialogue).lines[row.line];
        if (line && (line.replies || []).length > MAX_REPLIES) {
            fieldset.append(tooMany());
        }
        fieldset.append(buttons);
        li.append(fieldset);
        return li;
    };

    const tooMany = () => {
        const p = document.createElement('p');
        p.className = 'small text-danger mb-1';
        p.textContent = str.editortourfull;
        return p;
    };

    /**
     * How fast the guide of a tour goes who takes the visitors along.
     *
     * @param {Object} c The person.
     * @returns {HTMLElement}
     */
    const tourPace = (c) => {
        const pace = document.createElement('select');
        pace.className = 'form-select form-select-sm w-auto';
        pace.dataset.key = `${c.id}|tour|pace`;
        PACES.forEach((name) => pace.add(new Option(str[`editortourpace_${name}`], name, false,
            (c.tour.pace || PACES[0]) === name)));
        pace.addEventListener('change', () => tour(c.id, (x) => {
            if (pace.value === PACES[0]) {
                delete x.tour.pace;
            } else {
                x.tour.pace = pace.value;
            }
        }));
        return field(str.editortourpace, pace);
    };

    /**
     * A tick for something a tour has with one value, or not at all.
     *
     * @param {Object} c The person.
     * @param {string} key The tour's key.
     * @param {string} value Its value.
     * @param {string} title
     * @returns {HTMLElement}
     */
    const tourTick = (c, key, value, title) => {
        const tick = document.createElement('input');
        tick.type = 'checkbox';
        tick.className = 'form-check-input';
        tick.checked = c.tour[key] === value;
        tick.dataset.key = `${c.id}|tour|${key}`;
        tick.addEventListener('change', () => tour(c.id, (x) => {
            if (tick.checked) {
                x.tour[key] = value;
            } else {
                delete x.tour[key];
            }
        }));
        return field(title, tick);
    };

    /**
     * The ways of a tour that has several: how many stops each has, and trying it. Their lines are in the conversation.
     *
     * @param {Object} c The person.
     * @param {Object[][]} ways The stops of each.
     * @returns {HTMLElement}
     */
    const waysList = (c, ways) => {
        const list = document.createElement('ol');
        list.className = 'list-unstyled mb-1';
        ways.forEach((stops, i) => {
            const li = document.createElement('li');
            li.className = 'd-flex flex-wrap align-items-center gap-2 mb-1';
            const name = document.createElement('span');
            name.textContent = `${str.editortourway.replace('{$a}', String(i + 1))} (${stops.length})`;
            li.append(name);
            if (deps.tryTour && stops.length) {
                const button = tourButton(str.editortourtry, `${c.id}|tour|try|${i}`, () => deps.tryTour(c.id, stops[0].line));
                button.setAttribute('aria-label', `${str.editortourtry}: ${name.textContent}`);
                li.append(button);
            }
            list.append(li);
        });
        return list;
    };

    /**
     * A person's tour: how the visitors go along, the stops, whether it counts as a task, and a way to try it. Closed until
     * it is opened; a person with no tour has only "Add a stop" in it.
     *
     * @param {Object} c The person.
     * @returns {HTMLElement|null} null in a room with nothing to stop at
     */
    const tourOf = (c) => {
        const places = placesFor(c);
        const rows = rowsOf(c);
        const ways = waysOf(c);
        const count = rows.length + ways.flat().length;
        if (!places.length && !count) {
            return null;
        }
        const box = document.createElement('details');
        box.className = 'vrroom-editor-tour w-100 mt-1';
        box.open = touropen.has(c.id);
        box.addEventListener('toggle', () => (box.open ? touropen.add(c.id) : touropen.delete(c.id)));
        const summary = document.createElement('summary');
        summary.className = 'small';
        summary.dataset.key = `${c.id}|tour`;
        summary.textContent = count ? `${str.editortour} (${count})` : str.editortour;
        box.append(summary);
        if (count) {
            const along = document.createElement('select');
            along.className = 'form-select form-select-sm w-auto';
            along.dataset.key = `${c.id}|tour|along`;
            ALONG.forEach((way) => along.add(new Option(str[`editortour_${way}`], way, false, c.tour.along === way)));
            along.addEventListener('change', () => tour(c.id, (x) => {
                x.tour.along = along.value;
            }));
            const list = document.createElement('ol');
            list.className = 'list-unstyled mb-1';
            rows.forEach((row, i) => list.append(stopOf(c, i, rows)));
            box.append(field(str.editortourvisitors, along), ...(c.tour.along === 'own' ? [] : [tourPace(c)]),
                tourTick(c, 'begins', 'arrival', str.editortourbegins), tourTick(c, 'after', 'stay', str.editortourafter));
            const d = normalise(c.dialogue);
            if ((d.lines[d.start].replies || []).length > MAX_REPLIES) {
                box.append(tooMany());
            }
            box.append(rows.length ? list : waysList(c, ways));
        }
        if (places.length && !ways.length && rows.length < MAX_STOPS
                && Object.keys(normalise(c.dialogue).lines).length < MAX_LINES) {
            const row = document.createElement('div');
            row.className = 'd-flex flex-wrap align-items-end gap-1 mb-2';
            const place = document.createElement('select');
            place.className = 'form-select form-select-sm w-auto';
            place.setAttribute('aria-label', str.editorlinepoint);
            place.dataset.key = `${c.id}|tour|place`;
            const used = rows.map((r) => r.point);
            places.forEach((p) => place.add(new Option(p.name, p.id)));
            const fresh = places.find((p) => !used.includes(p.id));
            place.value = (fresh || places[0]).id;
            row.append(place, tourButton(str.editortouradd, `${c.id}|tour|add`, () => tour(c.id, (x) =>
                addStop(x, places.find((p) => p.id === place.value), tourWords())), 'btn-outline-primary'));
            box.append(row);
        }
        if (count) {
            const counts = document.createElement('input');
            counts.type = 'checkbox';
            counts.className = 'form-check-input';
            counts.checked = !!taskOf(model.getDocument().graph, c);
            counts.dataset.key = `${c.id}|tour|task`;
            counts.addEventListener('change', () => tour(c.id, (x, draft) => {
                draft.graph.objectives = Array.isArray(draft.graph.objectives) ? draft.graph.objectives : [];
                const task = taskOf(draft.graph, x);
                if (counts.checked && !task) {
                    draft.graph.objectives.push({id: model.newId('o'), type: 'interact', target: `${x.id}-${endingOf(x)}`,
                        title: str.editortourtasktitle.replace('{$a}', x.name || ''), points: 1, required: true});
                } else if (!counts.checked && task) {
                    draft.graph.objectives.splice(draft.graph.objectives.indexOf(task), 1);
                    deps.forgetTask(draft.graph, task.id);
                }
            }));
            box.append(field(str.editortourtask, counts));
            if (deps.tryTour && rows.length) {
                box.append(tourButton(str.editortourtry, `${c.id}|tour|try`, () => deps.tryTour(c.id, rows[0].line)));
            }
        }
        return box;
    };

    // The goal lists of the AI cards, with their rows not filled in yet.
    const goals = goalRows({str: str, redraw: () => refresh(), announce: (text) => deps.announce(text), focus: (key) => {
        const input = region.querySelector(`[data-key="${CSS.escape(key)}"]`);
        if (input) {
            input.focus();
        }
    }});

    /**
     * Store a list of a person's AI card; an empty one is no list.
     *
     * @param {Object} c The person.
     * @param {Object} brain The brain {key}.
     * @param {Object} f The field {name}.
     * @param {Object} defaults The defaults of the brain's other fields, stored with the card's first change.
     * @param {Function} make Given the list as stored, the new one.
     * @returns {boolean} Whether anything changed.
     */
    const storeList = (c, brain, f, defaults, make) => change(str.editorcharacters, (characters) => {
        const person = characters.find((x) => x.id === c.id);
        if (!person) {
            return false;
        }
        const now = person[brain.key];
        const own = Object.assign({}, defaults, now && typeof now === 'object' && !Array.isArray(now) ? now : {});
        const list = make(own[f.name]);
        if (list.length) {
            own[f.name] = list;
        } else {
            delete own[f.name];
        }
        person[brain.key] = own;
        withFallback(person);
        return true;
    });

    /**
     * A brain's field of type "goals": the person's goal list (editor_goals). With no goal left the list goes.
     *
     * @param {Object} c The person.
     * @param {Object} brain The brain {key}.
     * @param {Object} f The field {name, label, help, max, maxlength}.
     * @param {Object} defaults The defaults of the brain's other fields, stored with the card's first change.
     * @returns {HTMLElement}
     */
    const goalsField = (c, brain, f, defaults) => goals.field({
        key: `${c.id}|${brain.key}|${f.name}`,
        label: f.label,
        help: f.help,
        max: Number(f.max) || 8,
        maxlength: Number(f.maxlength) || 120,
        leads: Number(f.leads) || 0,
        leadlength: Number(f.leadlength) || 200,
        list: (c[brain.key] || {})[f.name],
        old: c.goal,
        lines: (c.dialogue || {}).lines,
        store: (opening, rows) => storeList(c, brain, f, defaults, (list) => withGoals(list, opening, rows)),
    });

    /**
     * A brain's field of type "wants": what the person wants from the talks (editor_goals).
     *
     * @param {Object} c The person.
     * @param {Object} brain The brain {key, fields}.
     * @param {Object} f The field {name, label, help, maxlength}.
     * @param {Object} defaults As goalsField().
     * @returns {HTMLElement}
     */
    const wishes = (c, brain, f, defaults) => {
        const own = c[brain.key] || {};
        return wantsField({
            key: `${c.id}|${brain.key}|${f.name}`,
            label: f.label,
            help: f.help,
            maxlength: Number(f.maxlength) || 300,
            list: own[f.name],
            goals: own[(brain.fields.find((one) => one.type === 'goals') || {}).name],
            lines: (c.dialogue || {}).lines,
            str: str,
            store: (opening, text) => storeList(c, brain, f, defaults, (list) => withWant(list, opening, text)),
        });
    };

    /**
     * A person's AI card: persona and goal, and each enabled character brain's own fields (context.info.brains, from
     * brain::editor_fields()). Shown only while a brain is enabled; the scripted conversation stays as the fallback.
     * With a brain that has a goal list the old goal text is not shown: it stands in the list's first row until there is one.
     *
     * @param {Object} c The person.
     * @returns {HTMLElement|null}
     */
    const aiCardOf = (c) => {
        const brains = (context.info && Array.isArray(context.info.brains)) ? context.info.brains : [];
        if (!brains.length) {
            return null;
        }
        const max = Number(context.info.personamax) || 1000;
        const card = document.createElement('details');
        card.className = 'w-100 mt-1 vrroom-character-ai';
        card.dataset.region = 'vrroom-character-ai';
        card.open = aiopen.has(c.id);
        card.addEventListener('toggle', () => (card.open ? aiopen.add(c.id) : aiopen.delete(c.id)));
        const summary = document.createElement('summary');
        summary.className = 'small';
        summary.textContent = str.editorcharacterai;
        card.append(summary, helpFor(str.editorcharacterai, str.editorcharacterai_help));
        const area = (key, label, hint) => {
            const box = document.createElement('textarea');
            box.className = 'form-control form-control-sm';
            box.rows = 3;
            box.maxLength = max;
            box.value = typeof c[key] === 'string' ? c[key] : '';
            box.dataset.key = `${c.id}|${key}`;
            box.addEventListener('change', () => edit(c.id, key, box.value.trim()));
            // Beside the label, not in it: the icon is a button of its own.
            const wrap = document.createElement('div');
            wrap.className = 'd-flex align-items-start w-100';
            const labelled = field(label, box);
            labelled.classList.add('flex-grow-1');
            const help = helpFor(label, hint);
            help.dataset.key = `${c.id}|${key}|help`;
            wrap.append(labelled, help);
            return wrap;
        };
        card.append(area('persona', str.editorcharacterpersona, str.editorcharacterpersona_help));
        if (!brains.some((brain) => brain.fields.some((f) => f.type === 'goals'))) {
            card.append(area('goal', str.editorcharactergoal, str.editorcharactergoal_help));
        }
        brains.forEach((brain) => {
            const own = c[brain.key] && typeof c[brain.key] === 'object' ? c[brain.key] : {};
            const defaults = {};
            // Never a list: an empty one is no list.
            brain.fields.filter((f) => !['goals', 'wants'].includes(f.type)).forEach((f) => {
                defaults[f.name] = f.default;
            });
            const group = document.createElement('fieldset');
            group.className = 'd-flex flex-wrap align-items-end border-top pt-1';
            group.dataset.brain = brain.key;
            const legend = document.createElement('legend');
            legend.className = 'small fw-bold mb-1';
            legend.textContent = brain.label;
            group.append(legend);
            brain.fields.forEach((f) => {
                if (f.type === 'goals') {
                    group.append(goalsField(c, brain, f, defaults));
                    return;
                }
                if (f.type === 'wants') {
                    group.append(wishes(c, brain, f, defaults));
                    return;
                }
                const now = Object.prototype.hasOwnProperty.call(own, f.name) ? own[f.name] : f.default;
                const store = (value) => edit(c.id, 'brain', {key: brain.key, name: f.name, value: value, defaults: defaults});
                let input;
                if (f.type === 'checkbox') {
                    input = document.createElement('input');
                    input.type = 'checkbox';
                    input.className = 'form-check-input';
                    input.checked = !!now;
                    input.addEventListener('change', () => store(input.checked));
                } else if (f.type === 'select') {
                    input = document.createElement('select');
                    input.className = 'form-select form-select-sm';
                    f.options.forEach((o) => input.add(new Option(o.label, o.value, false, String(now) === o.value)));
                    input.addEventListener('change', () => store(input.value));
                } else if (f.type === 'number') {
                    input = document.createElement('input');
                    input.type = 'number';
                    input.className = 'form-control form-control-sm';
                    input.style.width = '7rem';
                    ['min', 'max'].forEach((bound) => {
                        if (f[bound] !== undefined) {
                            input[bound] = String(f[bound]);
                        }
                    });
                    input.value = String(Number(now) || 0);
                    input.addEventListener('change', () => store(Number(input.value) || 0));
                } else {
                    input = document.createElement(f.type === 'textarea' ? 'textarea' : 'input');
                    input.className = 'form-control form-control-sm';
                    input.maxLength = Number(f.maxlength) || 1000;
                    if (f.type === 'textarea') {
                        input.rows = 2;
                    }
                    input.value = now === null || now === undefined ? '' : String(now);
                    input.addEventListener('change', () => store(input.value.trim()));
                }
                input.dataset.key = `${c.id}|${brain.key}|${f.name}`;
                const wrap = field(f.label, input);
                if (f.type === 'textarea') {
                    wrap.classList.add('w-100');
                }
                if (f.help) {
                    const note = document.createElement('span');
                    note.className = 'text-body-secondary';
                    note.textContent = f.help;
                    wrap.append(note);
                }
                group.append(wrap);
            });
            card.append(group);
        });
        return card;
    };

    const field = (labeltext, input) => {
        const wrap = document.createElement('label');
        wrap.className = 'd-flex flex-column small me-2 mb-1';
        wrap.append(labeltext, input);
        return wrap;
    };

    // A change made by leaving a field is stored while the mouse button is still down on another: drawing the list again then
    // would take the button away before its click. It waits until the button is up and the click is done.
    let pressed = false;
    let waiting = false;
    region.addEventListener('pointerdown', () => {
        pressed = true;
    });
    const released = () => {
        if (pressed) {
            pressed = false;
            window.setTimeout(() => {
                if (waiting) {
                    refresh();
                }
            }, 0);
        }
    };
    window.addEventListener('pointerup', released);
    window.addEventListener('pointercancel', released);
    // The same with the Tab key: a field says it changed before the next one has the focus, and would take that one away.
    let changing = false;
    region.addEventListener('change', () => {
        changing = true;
        window.setTimeout(() => {
            changing = false;
            if (waiting) {
                refresh();
            }
        }, 0);
    }, true);

    const refresh = () => {
        waiting = pressed || changing;
        if (!ready || waiting) {
            return;
        }
        const scene = sceneNow();
        const env = scene && scene.environment;
        const pack = env && env.type === 'pack';
        // The field that had the focus gets it back after the list is drawn again (data-key; a help icon's is its place's).
        const active = region.contains(document.activeElement) ? document.activeElement : null;
        const held = active && !(active.dataset && active.dataset.key) && active.closest
            ? active.closest('[data-key]') : active;
        const focused = held && held.dataset ? held.dataset.key : '';
        region.classList.toggle('d-none', !pack);
        region.replaceChildren();
        if (!pack) {
            return;
        }
        const heading = document.createElement('h3');
        heading.className = 'h6 mt-2 mb-1';
        heading.id = (region.id || 'vrroom-editor-characters') + '-heading';
        // Named by its heading once the heading is there (the page's template has none to point at).
        region.setAttribute('aria-labelledby', heading.id);
        heading.textContent = str.editorcharacters;
        const list = document.createElement('ul');
        list.className = 'list-unstyled mb-2';
        list.setAttribute('aria-labelledby', heading.id);
        // One tab stop for the whole list (editor_keyboard): arrows between people, Enter to edit one.
        list.dataset.roving = 'people';
        const spots = spotsOf(scene);
        // One person a seat: a later person on a seat an earlier one takes stands beside it in the room (characters.js).
        const seated = new Map();
        /**
         * Where a person off a spot stands and faces, typed: x, y, z and yaw.
         *
         * @param {HTMLElement} li Their row (the fields are added to it).
         * @param {Object} c The person.
         */
        const addPosition = (li, c) => {
            const pos = (c.place && Array.isArray(c.place.position)) ? c.place.position : [0, 0, 0];
            [['x', 0, str.editorpositionx], ['y', 1, str.editorpositiony], ['z', 2, str.editorpositionz],
                ['yaw', -1, str.editoryaw]].forEach(([key, i, label]) => {
                const n = document.createElement('input');
                n.type = 'number';
                n.step = key === 'yaw' ? '1' : '0.1';
                n.className = 'form-control form-control-sm';
                n.style.width = '6rem';
                n.value = String(i < 0 ? Number(c.place && c.place.yaw) || 0 : Number(pos[i]) || 0);
                n.dataset.key = `${c.id}|${key}`;
                n.addEventListener('change', () => edit(c.id, key, n.value));
                li.append(field(label, n));
            });
        };
        const def = defOf(scene);
        // Which of the room's figures they are; not asked where the room has none.
        const addFigure = (li, c) => {
            const {names, gone} = figuresFor(c, def);
            if (!names.length) {
                return;
            }
            const now = (c.look && c.look.figure) || '';
            const figure = document.createElement('select');
            figure.className = 'form-select form-select-sm';
            figure.add(new Option(str.editorcharacterfigurenone, '', false, now === ''));
            names.forEach((n) => figure.add(new Option(propLabel(n), n, false, now === n)));
            figure.dataset.key = `${c.id}|figure`;
            figure.addEventListener('change', () => edit(c.id, 'figure', figure.value));
            li.append(field(str.editorcharacterfigure, figure));
            const rests = restsFor(c, def);
            if (rests.length) {
                const chosen = c.look.rest || '';
                const rest = document.createElement('select');
                rest.className = 'form-select form-select-sm';
                rest.add(new Option(str.editorcharacterrestusual, '', false, chosen === ''));
                rests.forEach((n) => rest.add(new Option(propLabel(n), n, false, chosen === n)));
                rest.dataset.key = `${c.id}|rest`;
                rest.addEventListener('change', () => edit(c.id, 'rest', rest.value));
                li.append(field(str.editorcharacterrest, rest));
            }
            if (gone) {
                const warning = document.createElement('p');
                warning.className = 'small text-danger w-100 mb-1';
                warning.dataset.region = 'figure-gone';
                getString('editorcharacterfiguregone', 'mod_vrroom', {name: c.name || '', figure: propLabel(now)})
                    .then((text) => {
                        warning.textContent = text;
                        return null;
                    }).catch(Notification.exception);
                li.append(warning);
            }
        };
        peopleOf(scene).forEach((c) => { // eslint-disable-line complexity
            const li = document.createElement('li');
            li.className = 'd-flex flex-wrap align-items-end py-1 border-bottom';
            li.dataset.character = c.id;
            const name = document.createElement('input');
            name.className = 'form-control form-control-sm';
            name.value = c.name || '';
            name.addEventListener('change', () => edit(c.id, 'name', name.value.trim() || c.name));
            const costume = document.createElement('select');
            costume.className = 'form-select form-select-sm';
            const wearing = (c.look || {}).costume || ((c.look || {}).avatar || {}).outfit;
            clothesFor(c, (context.info && context.info.avatar) || null).forEach((o) => costume.add(
                new Option(o.label || costumes[o.value] || o.value, o.value, false, wearing === o.value)));
            costume.addEventListener('change', () => edit(c.id, 'costume', costume.value));
            const place = document.createElement('select');
            place.className = 'form-select form-select-sm';
            place.add(new Option(str.editorcharacterhere, ''));
            spots.forEach((s) => place.add(new Option(s.label + (s.staff ? ' · ' + str.editorcharacterstaff : ''), s.spot,
                false, c.place && c.place.spot === s.spot)));
            place.addEventListener('change', () => edit(c.id, 'place', place.value));
            const line = document.createElement('input');
            line.className = 'form-control form-control-sm';
            const lines = (c.dialogue && c.dialogue.lines) || {};
            line.value = ((lines[c.dialogue ? normalise(c.dialogue).start : ''] || {}).text) || '';
            line.addEventListener('change', () => edit(c.id, 'line', line.value));
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'btn btn-sm btn-outline-danger mb-1';
            del.textContent = str.editorcharacterremove;
            del.setAttribute('aria-label', str.editorcharacterremove + ': ' + (c.name || ''));
            del.addEventListener('click', () => remove(c.id));
            name.dataset.key = `${c.id}|name`;
            costume.dataset.key = `${c.id}|costume`;
            place.dataset.key = `${c.id}|place`;
            line.dataset.key = `${c.id}|line`;
            li.append(field(str.editorcharactername, name));
            addFigure(li, c);
            const size = document.createElement('input');
            size.type = 'number';
            size.className = 'form-control form-control-sm';
            size.style.width = '5rem';
            [size.min, size.max] = SIZES.map(String);
            size.step = '5';
            size.value = String(Math.round((Number(c.look && c.look.size) || 1) * 100));
            size.dataset.key = `${c.id}|size`;
            size.addEventListener('change', () => edit(c.id, 'size', size.value));
            li.append(field(str.editorcharactersize, size));
            li.append(field(str.editorcharactercostume, costume), field(str.editorcharacterplace, place));
            // Off a spot: where they stand and face, typed (the 3D view's "Here" fills them in too).
            if (!(c.place && c.place.spot)) {
                addPosition(li, c);
            }
            const directions = document.createElement('input');
            directions.type = 'checkbox';
            directions.className = 'form-check-input';
            directions.checked = c.directions === true;
            directions.dataset.key = `${c.id}|directions`;
            directions.addEventListener('change', () => edit(c.id, 'directions', directions.checked));
            const leads = document.createElement('input');
            leads.type = 'checkbox';
            leads.className = 'form-check-input';
            leads.checked = c.leads === true;
            leads.dataset.key = `${c.id}|leads`;
            leads.addEventListener('change', () => edit(c.id, 'leads', leads.checked));
            const guide = document.createElement('input');
            guide.type = 'checkbox';
            guide.className = 'form-check-input';
            guide.checked = c.guide === true;
            guide.dataset.key = `${c.id}|guide`;
            guide.addEventListener('change', () => edit(c.id, 'guide', guide.checked));
            const nametag = document.createElement('input');
            nametag.type = 'checkbox';
            nametag.className = 'form-check-input';
            nametag.checked = c.nametag !== false;
            nametag.dataset.key = `${c.id}|nametag`;
            nametag.addEventListener('change', () => edit(c.id, 'nametag', nametag.checked));
            const silent = isSilent(c);
            const talks = document.createElement('input');
            talks.type = 'checkbox';
            talks.className = 'form-check-input';
            talks.checked = !silent;
            // The AI needs a conversation to fall back on. Without its card here, nothing else could switch it off.
            talks.disabled = !!(c.ai && c.ai.enabled)
                && ((context.info && context.info.brains) || []).some((brain) => brain.key === 'ai');
            talks.dataset.key = `${c.id}|talks`;
            talks.addEventListener('change', () => {
                // Not when tasks or rules need the conversation: the save would be refused.
                const needs = talks.checked ? [] : talkNeeds(model.getDocument(), c);
                if (needs.length) {
                    talks.checked = true;
                    deps.tellTalkUses(needs, c.name || c.id);
                    return;
                }
                edit(c.id, 'talks', talks.checked);
            });
            li.append(field(str.editorcharactertalks, talks));
            if (silent) {
                const passing = document.createElement('input');
                passing.className = 'form-control form-control-sm';
                passing.maxLength = MAX_PASSING;
                passing.value = typeof c.passing === 'string' ? c.passing : '';
                passing.dataset.key = `${c.id}|passing`;
                passing.addEventListener('change', () => edit(c.id, 'passing', passing.value.trim()));
                li.append(field(str.editorcharacterpassing, passing));
            } else {
                li.append(field(str.editorcharacterline, line), field(str.editorcharacterdirections, directions),
                    field(str.editorcharacterleads, leads), field(str.editorcharacterguide, guide));
            }
            li.append(field(str.editorcharacternametag, nametag), del);
            const near = crowdedWith(scene.characters || [], c);
            if (near.length) {
                const warn = document.createElement('p');
                warn.className = 'small text-warning-emphasis w-100 mb-1';
                warn.dataset.region = 'vrroom-character-crowded';
                warn.textContent = str.editorcharactercrowded.replace('{$a}', near.map((o) => o.name || o.id).join(', '));
                li.append(warn);
            }
            li.append(lookOf(c));
            li.append(routineOf(c));
            li.append(...[silent ? null : tourOf(c)].filter((el) => el));
            li.append(...placeNotes(c, spots, seated));
            if (!silent) {
                li.append(conversation(c));
            }
            const ai = aiCardOf(c);
            if (ai) {
                li.append(ai);
            }
            list.appendChild(li);
        });
        // A crowd is allowed, but every person is drawn and animated on every visitor's device.
        const crowd = document.createElement('p');
        crowd.className = 'small text-warning-emphasis mb-1';
        crowd.dataset.region = 'vrroom-characters-many';
        const people = peopleOf(scene).length;
        crowd.textContent = people > ADVISED_PEOPLE
            ? str.editorcharactersmany.replace('{$a->count}', String(people)).replace('{$a->advised}', String(ADVISED_PEOPLE))
            : '';
        crowd.classList.toggle('d-none', people <= ADVISED_PEOPLE);
        const catblock = animalsBlock(scene);
        const addbutton = document.createElement('button');
        addbutton.type = 'button';
        addbutton.className = 'btn btn-sm btn-secondary';
        addbutton.dataset.action = 'vrroom-character-add';
        addbutton.textContent = str.editorcharacteradd;
        addbutton.addEventListener('click', add);
        const buttons = document.createElement('div');
        buttons.className = 'd-flex flex-wrap gap-2';
        buttons.append(addbutton);
        const offer = offerOf(scene);
        if (offer.length) {
            const examples = document.createElement('button');
            examples.type = 'button';
            examples.className = 'btn btn-sm btn-outline-secondary';
            examples.dataset.action = 'vrroom-character-examples';
            examples.textContent = `${str.editorcharacterexamples} (${offer.map((e) => e.name).join(', ')})`;
            examples.addEventListener('click', addExamples);
            buttons.append(examples);
        }
        region.append(withHelp(heading, str.editorcharacters_help), list, crowd, buttons, catblock);
        if (focused) {
            const again = region.querySelector(`[data-key="${CSS.escape(focused)}"]`);
            if (again) {
                (again.querySelector('.help-icon') || again).focus();
            }
        }
    };

    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        ready = true;
        refresh();
        // The costumes' names: this plugin's own, as costumes are worn without the avatar designer (local_vravatar) too.
        return getStrings(COSTUMES.map((id) => ({key: 'costume_' + id, component: 'mod_vrroom'})));
    }).then((names) => {
        COSTUMES.forEach((id, i) => {
            costumes[id] = names[i];
        });
        refresh();
        return null;
    }).catch(() => {
        costumes = {};
    });
    // The animals' and their coats' names (a separate chain: the list shows the ids until they arrive).
    const names = Object.keys(ANIMALS).flatMap((kind) => [{as: kind, key: 'animal_' + kind}]
        .concat(ANIMALS[kind].map((c) => ({as: coatKey(kind, c), key: coatKey(kind, c)}))));
    getStrings(names.map(({key}) => ({key: key, component: 'mod_vrroom'}))).then((texts) => {
        names.forEach(({as}, i) => {
            catnames[as] = texts[i];
        });
        refresh();
        return null;
    }).catch(() => null);
    model.on('change', refresh);
    model.on('scene', refresh);
    return {refresh: refresh};
};
