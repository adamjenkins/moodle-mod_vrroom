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
 * The logic editor on the Tasks tab of the room editor: settings, objectives (with hints and
 * question-bank questions) and rules of the activity's vrroom-graph/1 task graph.
 *
 * It edits the shared editor document only through model.transact(), so the room editor's undo
 * history covers it, and it keeps the question bindings in step with the answer_question
 * objectives. Every select lists names from the document; only titles and hint texts are free
 * text. The server validates everything again on save.
 *
 * @module     mod_vrroom/editor_logic-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {forgetQuestion, targets as dialogueTargets} from 'mod_vrroom/editor_dialogue-lazy';
import Pending from 'core/pending';
import {handleTargets} from 'mod_vrroom/editor_handles-lazy';
import {heldTargets} from 'mod_vrroom/editor_held-lazy';
import {exhibitTargets, rideTargets} from 'mod_vrroom/editor_model-lazy';
import {MOVE_PLACE, movablesOf, moveOf, movePlaces, setMove} from 'mod_vrroom/editor_moves-lazy';
import {hasLine} from 'mod_vrroom/editor_lines-lazy';
import {shadowTargets} from 'mod_vrroom/editor_shadow-lazy';
import {toolTargets} from 'mod_vrroom/editor_tools-lazy';
import {strikeOptions, strikeTargets} from 'mod_vrroom/editor_strikes-lazy';
import Templates from 'core/templates';
import {getStrings} from 'core/str';
import {carryablesOf, lookablesOf, rolesOf, setTaskRoles} from 'mod_vrroom/editor_mechanics-lazy';
import {itemOptions} from 'mod_vrroom/editor_items-lazy';
import {loadWords, picker} from 'mod_vrroom/editor_conditions-lazy';
import {cardName, cardOptions, forgetCardTask, shufflesIn} from 'mod_vrroom/editor_shuffles-lazy';
import {WALK_STRINGS, afterField, isSpecialPlace, personPlaces, personSpecials, saidToField, settleWalk,
    walkFields} from 'mod_vrroom/editor_walks-lazy';
import {validate, PROBLEM_KEYS, MAX_CLIP_SPEED, MAX_DELAY, MAX_MIN_INTERVAL, MAX_MOVE_TIME, MAX_SCALE, MAX_STILL,
    MAX_TURN_SPEED} from 'vrroomruntime_builtin/graph';
import {numberWithin, problemInWords, thresholdInWords, WORD_KEYS} from 'mod_vrroom/editor_words-lazy';
import {forgetTask} from 'mod_vrroom/editor_tour-lazy';
import {drawHelp} from 'mod_vrroom/editor_help';

/** Objective types, in menu order. */
const TYPES = ['visit_zone', 'interact', 'answer_question', 'collect', 'sequence', 'meter_reached', 'together'];

/** Rule triggers, in menu order. */
const TRIGGERS = ['start', 'event', 'objective_completed', 'objective_unlocked', 'all_required_completed', 'meter',
    'carried_into', 'laid_wrong', 'showed_item', 'time_reached', 'together', 'card_done'];

/** Rule actions, in menu order. */
const ACTIONS = ['show', 'hide', 'unlock', 'finish', 'teleport', 'play_media', 'open_question', 'meter_add', 'meter_set',
    'meter_decay', 'fail_attempt', 'remove_object', 'scale', 'light', 'say', 'sound', 'end_attempt', 'give', 'take', 'show_item',
    'start_again', 'weather', 'turn', 'move', 'ride', 'strike', 'draw', 'dark'];

/** The actions of a room's mechanics, edited with fields (mechanicsFields()) rather than one target. */
const FIELD_ACTIONS = ['meter_add', 'meter_set', 'meter_decay', 'fail_attempt', 'remove_object', 'scale', 'light', 'say',
    'sound', 'give', 'take', 'show_item', 'weather', 'turn', 'move', 'ride', 'strike', 'draw', 'dark'];

/** The actions with one target and a field besides: how long somebody or something takes; who is moved; what is kept. */
const TARGET_FIELDS = ['show', 'hide', 'teleport', 'start_again'];

// What a rule can do some seconds later (graph_validator::DELAYED): what a student sees, hears or is told.
export const DELAYED = ['show', 'hide', 'give', 'take', 'teleport', 'play_media', 'open_question', 'say', 'sound', 'light',
    'scale', 'turn', 'move', 'ride', 'show_item', 'strike', 'draw', 'dark'];

/** @var {string[]} The task types and rule triggers the editor offers, for the tests. */
export const TASK_TYPES = TYPES;
export const TRIGGER_TYPES = TRIGGERS;

/** Strings of the mechanics' fields. */
/** @var {string[]} The weathers a room can change to: clear always, the others when the room has them (pack weathers). */
export const WEATHERS = ['clear', 'rain', 'snow', 'autumn', 'winter', 'spring', 'summer', 'storm', 'mist', 'sand',
    'ash'];

/** @var {number} The longest fade into a new weather, in seconds (graph.js weather). */
export const MAX_WEATHER_FADE = 120;

/**
 * The weathers a rule can change to in a document's rooms: clear, then each weather one of its pack rooms has.
 *
 * @param {Object} doc The document.
 * @param {Object} presets The room presets by "pack/room" (each with weathers).
 * @returns {string[]}
 */
export const weathersOf = (doc, presets) => {
    const found = new Set(['clear']);
    (Array.isArray(doc && doc.scenes) ? doc.scenes : []).forEach((scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (presets || {})[`${env.pack}/${env.room}`] : null;
        (def && Array.isArray(def.weathers) ? def.weathers : []).forEach((w) => found.add(String(w)));
    });
    return WEATHERS.filter((w) => found.has(w));
};

/**
 * Whether a rule runs the first time only. One on every card of a random order runs at each, unless it says once (graph.js).
 *
 * @param {Object} rule
 * @param {Object} on Its trigger.
 * @returns {boolean}
 */
const runsOnce = (rule, on) => (on.on === 'card_done' && rule.once === undefined ? !!(on.card || on.place) : rule.once !== false);

/** @var {string[]} What of an action names a thing, a place or a person: a card of a random order can say which. */
const CARD_FIELDS = ['target', 'object', 'character', 'zone', 'item', 'media', 'by', 'to', 'meter', 'objective'];

/** @var {Object} The settings that are on or off: the field of each, and its key in the graph. */
const SWITCHES = {hidelocked: 'hide_locked', heardlocked: 'rules_while_locked', quiettake: 'quiet_take'};

/** What tasks and rules hear of tools, lanes and canvases (editor_tools toolTargets()) => its string. */
const TOOLWORDS = {hit: 'toolhit', wrong: 'toolwrong', taken: 'tooltaken', put: 'toolput', 'struck-hit': 'struckhit',
    'struck-hit-left': 'struckhitleft', 'struck-hit-right': 'struckhitright', 'struck-wrong': 'struckwrong',
    'struck-lit': 'strucklit', 'struck-lit-by': 'strucklitby',
    started: 'lanestarted', done: 'lanedone', 'lane-hit': 'lanehit', 'lane-wrong': 'lanewrong', missed: 'lanemissed',
    round: 'laneround', begun: 'canvasbegun', strokes: 'canvasstrokes', finished: 'canvasfinished'};

const FIELD_STRINGS = ['logicdark', 'logicdarkroom', 'logicdarkall', 'logicweather', 'logicfade',
    ...WEATHERS.map((w) => `weather_${w}`),
    'logicandtasks', 'logicmeter', 'logicthreshold', 'mechanicsrisesto', 'mechanicsfallsto',
    'logicthing', 'logicinto', 'logicmininterval', 'logicbuttonlabel',
    'logicobjects', 'logiczone', 'logiczones', 'logicwithdraw', 'logicdelay', 'logicobjectives', 'logicover',
    'logicwithin', 'logicpeople', 'logicpeopledefault',
    'logicamount', 'logicvalue', 'logicrate', 'logicreason', 'logiccarried', 'logicobject', 'logicfixedsize', 'logicsize',
    'logiccolor', 'logicperson', 'logicstudent', 'logicwho', 'logicnotice', 'logictext', 'logicmedia', 'logicloop', 'logicanywhere',
    'logicanygoal',
    'mechanicscollectroom', 'logicitem', 'logictime', 'logicfrom', 'logicfromnone', 'logicfrompa', 'logicfor',
    'handleturning', 'handlestopped', 'heldtilted', 'heldlevel', 'heldspilt', 'heldhasty', 'heldshieldoff', 'gestureover',
    'shadowoff', 'shadowhandsoff', ...Object.values(TOOLWORDS),
    'logicstrikeplace', 'logicstruck', 'logicdrawon', 'logicdrawnext',
    'logicrideat', 'logicrideleft', 'logicridestop', 'logicridestopn',
    'logicmoveplace', 'logicmoveover', 'editorpositionx', 'editorpositiony', 'editorpositionz',
    'editorrotationx', 'editorrotationy', 'editorrotationz',
    'logicturnpart', 'logicturnclip', 'logicturnaxis', 'logicturnspeed', 'logicclipspeed', 'logicturnonce',
    'logicturnstill',
    'shuffles', 'shuffleref_next', 'shuffleref_here', 'shuffleorder', 'shufflewhich', 'shuffleplace', 'shuffleanycard',
    'shuffleanyplace', 'shuffleplacelast', 'logicfor_everyone', 'logicfor_roles', 'logicforrole',
    'logickeepall', 'logickeepitems', 'logickeeptasks', ...WALK_STRINGS];

// The story editor (DESIGN-story-editor.md stage 3) ---------------------------------------------------------------
// A rule may start when a time of the room clock comes (time_reached {time}), and an announcement may come from a
// named spot of the room (say {from}: the airport's "pa"), as the airport's own rules do.

/**
 * The room clock's times of every room of a document, in the order they come.
 *
 * @param {Object} doc The editor document.
 * @returns {string[]}
 */
export const clockTimesOf = (doc) => {
    const all = [];
    (Array.isArray(doc && doc.scenes) ? doc.scenes : []).forEach((scene) => {
        const times = scene && scene.clock && scene.clock.times && typeof scene.clock.times === 'object'
            ? scene.clock.times : {};
        Object.keys(times).forEach((name) => all.push([name, Number(times[name])]));
    });
    return all.sort((a, b) => a[1] - b[1]).map(([name]) => name).filter((n, i, names) => names.indexOf(n) === i);
};

/** The key prefix of a task's checkbox for one role ("forrole-<role id>"). */
const FORROLE = 'forrole-';

// Things students carry and show (DESIGN-carry-and-show §5) -------------------------------------------------------
// "Give an item" and "Take an item back" are actions with one field, the item (give/take {item}); "an item is shown"
// is a trigger of the menu that is stored as the event {on: event, verb: showed, type: item, id?} (no id: any item).

/**
 * Whether a trigger is "an item is shown".
 *
 * @param {Object} on The rule's trigger.
 * @returns {boolean}
 */
const isShowedItem = (on) => isObject(on) && on.on === 'event' && on.verb === 'showed' && on.type === 'item';

/**
 * The trigger's kind as the menu names it: "an item is shown" for the event it is stored as.
 *
 * @param {Object} on The rule's trigger.
 * @returns {string}
 */
const triggerKind = (on) => (isShowedItem(on) ? 'showed_item' : String((isObject(on) && on.on) || ''));

/** Verbs an event trigger can name (the derived completed/passed/failed are never evaluated). */
const EVENT_VERBS = ['entered', 'exited', 'interacted', 'answered', 'requested', 'initialized', 'terminated', 'launched'];

/** Object types an event trigger can name. */
const EVENT_TYPES = ['zone', 'object', 'scene', 'question', 'hint', 'activity'];

/** Most hints on one objective. */
const MAX_HINTS = 5;

/** Longest time limit, in minutes (seven days). */
const MAX_TIMELIMIT_MINUTES = 10080;

/** Most problems listed at the top of the panel. */
const MAX_PROBLEMS = 10;

/**
 * Replace {$a} in a raw language string.
 *
 * @param {string} raw The string as loaded without a parameter.
 * @param {string|number} value The value.
 * @returns {string}
 */
const fill = (raw, value) => String(raw).split('{$a}').join(String(value));

/**
 * Replace {$a->name} placeholders in a raw language string.
 *
 * @param {string} raw The string as loaded without a parameter.
 * @param {Object} values name => value.
 * @returns {string}
 */
const fillAll = (raw, values) => Object.keys(values).reduce(
    (text, key) => text.split(`{$a->${key}}`).join(String(values[key])), String(raw));

/**
 * Whether a value is a plain object.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A list, or [] for anything else.
 *
 * @param {*} value
 * @returns {Array}
 */
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * A finite number from a form value, or the fallback.
 *
 * @param {string} value Field value.
 * @param {number} fallback Returned for an empty or invalid value.
 * @returns {number}
 */
const numberFrom = (value, fallback) => {
    if (value === '' || value === null || value === undefined) {
        return fallback;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

/**
 * Round to 7 decimals (as the evaluators do).
 *
 * @param {number} value
 * @returns {number}
 */
const round7 = (value) => Math.round(value * 1e7) / 1e7;

/**
 * The max mark of a question binding for an objective's points (the gallery rule).
 *
 * @param {*} points Objective points.
 * @returns {number}
 */
const maxmarkFor = (points) => {
    const n = Number(points);
    return Number.isFinite(n) && n > 0 ? n : 1;
};

/**
 * Make sure a draft document has a graph with the lists the editor writes to.
 *
 * @param {Object} draft The draft document.
 * @returns {Object} the draft graph
 */
const ensureGraph = (draft) => {
    if (!isObject(draft.graph)) {
        draft.graph = {schema: 'vrroom-graph/1'};
    }
    const graph = draft.graph;
    graph.schema = graph.schema || 'vrroom-graph/1';
    ['hidden', 'objectives', 'rules'].forEach((key) => {
        if (!Array.isArray(graph[key])) {
            graph[key] = [];
        }
    });
    if (!Array.isArray(draft.bindings)) {
        draft.bindings = [];
    }
    return graph;
};

/**
 * Every question slot in use (answer_question objectives and bindings).
 *
 * @param {Object} doc The document.
 * @returns {number[]}
 */
const usedSlots = (doc) => {
    const slots = [];
    list(doc.graph && doc.graph.objectives).forEach((o) => {
        if (isObject(o) && o.type === 'answer_question' && Number.isInteger(o.slot)) {
            slots.push(o.slot);
        }
    });
    list(doc.bindings).forEach((b) => {
        if (isObject(b) && Number.isInteger(b.slot)) {
            slots.push(b.slot);
        }
    });
    return slots;
};

/**
 * Remove everything that refers to a question slot: its binding, open_question actions (and
 * rules left without actions), hotspot questions in every room, and the lines of people's talk that ask it.
 *
 * @param {Object} draft The draft document.
 * @param {number} slot The slot.
 */
export const removeSlot = (draft, slot) => {
    const graph = ensureGraph(draft);
    draft.bindings = draft.bindings.filter((b) => !(isObject(b) && b.slot === slot));
    graph.rules = graph.rules.filter((rule) => {
        if (!isObject(rule)) {
            return true;
        }
        const actions = list(rule.actions);
        const kept = actions.filter((a) => !(isObject(a) && a.do === 'open_question' && Number(a.slot) === slot));
        rule.actions = kept;
        return kept.length > 0 || actions.length === 0;
    });
    list(draft.scenes).forEach((scene) => {
        list(scene && scene.interactables).forEach((item) => {
            if (isObject(item) && item.kind === 'hotspot' && isObject(item.content)
                    && item.content.question !== null && Number(item.content.question) === slot) {
                item.content.question = null;
            }
        });
    });
    forgetQuestion(draft.scenes, slot);
};

/** @var {string[]} What a rule's "when" may ask: what a conversation may (conditions.js); the rest nobody knows there. */
export const RULE_ATOMS = Object.freeze(['objective', 'object', 'ending', 'has', 'time', 'activity', 'round', 'shuffle']);

/**
 * A condition without what asks for a task that is being removed: what is left of an "all" or "any" still counts.
 *
 * @param {*} condition A condition.
 * @param {string} id The task's id.
 * @returns {*} The condition, or null when nothing is left of it.
 */
export const withoutTask = (condition, id) => {
    if (!isObject(condition)) {
        return condition;
    }
    if (condition.objective === id && Object.keys(condition).length === 1) {
        return null;
    }
    if (isObject(condition.not)) {
        const inner = withoutTask(condition.not, id);
        return inner === null ? null : {...condition, not: inner};
    }
    const key = ['all', 'any'].find((k) => Array.isArray(condition[k]));
    if (!key) {
        return condition;
    }
    const left = condition[key].map((c) => withoutTask(c, id)).filter((c) => c !== null);
    return left.length || !condition[key].length ? {...condition, [key]: left} : null;
};

/**
 * What a rule's condition can name, from all the rooms: the rules are the activity's, not one room's.
 *
 * @param {Object} doc The editor document.
 * @param {Object[]} activities The course's activities [{cmid, name}].
 * @returns {Object} the condition picker's story
 */
export const ruleStory = (doc, activities) => {
    const scenes = list(doc.scenes).filter(isObject);
    return {doc: doc, activities: list(activities), spots: [], scene: {
        characters: scenes.flatMap((s) => list(s.characters)),
        interactables: scenes.flatMap((s) => list(s.interactables)),
        items: scenes.flatMap((s) => list(s.items)),
        clock: {times: Object.assign({}, ...scenes.map((s) => (isObject(s.clock) && s.clock.times) || {}))},
    }};
};

/** The key prefix of what a start_again keeps ("keep.items", "keep.tasks"), and the choice of everything. */
const KEEP = 'keep.';
const KEEP_ALL = '*';

/**
 * Set what a start_again keeps of the things carried or the tasks: everything, some, or nothing (no list stored).
 *
 * @param {Object} action The action (changed in place).
 * @param {string} key keep.items or keep.tasks
 * @param {string[]} values The ids, or KEEP_ALL among them.
 */
export const setKeep = (action, key, values) => {
    const what = key.slice(KEEP.length);
    const keep = Object.assign({}, isObject(action.keep) ? action.keep : {});
    delete keep[what];
    if (values.includes(KEEP_ALL)) {
        keep[what] = 'all';
    } else if (values.length) {
        keep[what] = values;
    }
    if (Object.keys(keep).length) {
        action.keep = keep;
    } else {
        delete action.keep;
    }
};

/**
 * Remove every reference to an objective: unlock.after entries, sequence steps, unlock, show and hide actions, its
 * place among what is hidden at the start, rules' conditions on it, and rules triggered by it.
 *
 * @param {Object} graph The draft graph.
 * @param {string} id Objective id.
 * @param {Set<string>} [things] The ids of the rooms' things: one with the objective's id keeps what names it.
 */
export const removeObjectiveRefs = (graph, id, things = new Set()) => {
    if (Array.isArray(graph.hidden) && !things.has(id)) {
        graph.hidden = graph.hidden.filter((ref) => ref !== id);
    }
    forgetCardTask(graph, id);
    graph.objectives.forEach((o) => {
        if (!isObject(o)) {
            return;
        }
        if (isObject(o.unlock) && Array.isArray(o.unlock.after)) {
            o.unlock.after = o.unlock.after.filter((ref) => ref !== id);
            if (o.unlock.after.length === 0) {
                delete o.unlock.after;
            }
            if (Object.keys(o.unlock).length === 0) {
                delete o.unlock;
            }
        }
        if (Array.isArray(o.steps)) {
            o.steps = o.steps.filter((ref) => ref !== id);
        }
    });
    graph.rules = graph.rules.filter((rule) => {
        if (!isObject(rule)) {
            return true;
        }
        const on = isObject(rule.on) ? rule.on : {};
        if (on.on === 'objective_completed' && list(on.and).length) {
            // One that waits for several tasks waits for the others.
            const left = [on.objective].concat(on.and).filter((ref) => ref !== id);
            on.objective = left[0];
            on.and = left.slice(1);
            if (!on.and.length) {
                delete on.and;
            }
        } else if ((on.on === 'objective_completed' || on.on === 'objective_unlocked') && on.objective === id) {
            return false;
        }
        const when = withoutTask(rule.when, id);
        if (when === null) {
            delete rule.when;
        } else if (when !== undefined) {
            rule.when = when;
        }
        const actions = list(rule.actions);
        const kept = actions.filter((a) => !(isObject(a) && ((a.do === 'unlock' && a.objective === id)
            || ((a.do === 'show' || a.do === 'hide') && a.target === id && !things.has(id)))));
        rule.actions = kept;
        kept.filter((a) => isObject(a) && a.do === 'start_again' && isObject(a.keep) && Array.isArray(a.keep.tasks))
            .forEach((a) => setKeep(a, `${KEEP}tasks`, a.keep.tasks.filter((ref) => ref !== id)));
        return kept.length > 0 || actions.length === 0;
    });
};

/**
 * Ids of the objectives that wait for an objective, directly or through others (unlock.after).
 *
 * @param {Object[]} objectives Graph objectives.
 * @param {string} id Objective id.
 * @returns {Set<string>}
 */
const dependentsOf = (objectives, id) => {
    const waitsfor = new Map();
    objectives.forEach((o) => {
        if (isObject(o) && typeof o.id === 'string') {
            waitsfor.set(o.id, isObject(o.unlock) ? list(o.unlock.after) : []);
        }
    });
    const found = new Set();
    let changed = true;
    while (changed) {
        changed = false;
        for (const [candidate, after] of waitsfor) {
            if (found.has(candidate) || candidate === id) {
                continue;
            }
            if (after.some((ref) => ref === id || found.has(ref))) {
                found.add(candidate);
                changed = true;
            }
        }
    }
    return found;
};

/**
 * Render the panel and wire its events, once the strings are loaded.
 *
 * @param {HTMLElement} container The data-region="vrroom-editor-logic" element.
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @param {Object} str Strings by key.
 * @param {Object} options {questions, maxhints, uid, pending, exhibits, activities, presets}
 * @param {Object[]} options.questions [{id, label, available}]
 * @param {number} options.maxhints Most hints per objective.
 * @param {string} options.uid Prefix for element ids.
 * @param {Object} options.pending The init Pending, resolved once the panel is drawn.
 * @param {Function} options.exhibits () → the exhibits the activity may place (their parts and moments are targets).
 * @param {Function} options.activities () → the course's activities [{cmid, name}] a rule's condition can name.
 * @param {Function} options.presets () → the room presets by "pack/room" (their weathers).
 * @returns {Promise<Object>} {refresh(), destroy()}
 */
const build = (container, model, str, {questions, maxhints, uid, pending, exhibits, activities, presets}) => {
    let destroyed = false;
    let sequence = 0;

    // Names from the document --------------------------------------------------------------

    const scenesOf = (doc) => list(doc.scenes).filter(isObject);
    const roomLabel = (doc, scene, i) => (scenesOf(doc).length > 1 ? fill(str.logicroom, scene.name || i + 1) : '');
    const objectiveLabel = (o, i) => (o.title && String(o.title).trim() !== ''
        ? String(o.title) : fill(str.logicobjective, i + 1));

    /**
     * Option groups (one per room) of the things a picker lists.
     *
     * @param {Object} doc The document.
     * @param {Function} pick (scene) => [{value, label}]
     * @param {Set<string>|string|null} selected Selected value(s).
     * @param {boolean} placeholder Whether a "None" option comes first (single selects).
     * @param {Object[]} [more] More options after the rooms' things, {value, label}: the tasks.
     * @returns {Object[]}
     */
    const groups = (doc, pick, selected, placeholder, more = []) => {
        const isSelected = (value) => (selected instanceof Set ? selected.has(value) : selected === value);
        const result = [];
        const known = new Set();
        scenesOf(doc).forEach((scene, i) => {
            const options = pick(scene).map((o) => {
                known.add(o.value);
                return {value: o.value, label: o.label, selected: isSelected(o.value)};
            });
            if (options.length > 0) {
                result.push({label: roomLabel(doc, scene, i), options: options});
            }
        });
        // What is in no room: the tasks, and what else has a group of its own.
        const others = more.filter((o) => !known.has(o.value));
        new Set(others.map((o) => o.group || str.logicobjectives)).forEach((label) => {
            const rest = others.filter((o) => (o.group || str.logicobjectives) === label && !known.has(o.value));
            rest.forEach((o) => known.add(o.value));
            result.push({label: label,
                options: rest.map((o) => ({value: o.value, label: o.label, selected: isSelected(o.value)}))});
        });
        const extra = [];
        if (placeholder) {
            extra.push({value: '', label: str.logicnone, selected: !selected});
        }
        // A reference to something that no longer exists stays visible (the save reports it).
        let missing = selected ? [selected] : [];
        if (selected instanceof Set) {
            missing = Array.from(selected);
        }
        missing.filter((value) => !known.has(value)).forEach((value) => {
            extra.push({value: value, label: value, selected: true});
        });
        if (extra.length > 0) {
            result.unshift({label: '', options: extra});
        }
        return result;
    };

    const zonesOf = (scene) => list(scene.zones).filter(isObject)
        .map((z) => ({value: String(z.id), label: String(z.name || z.id)}));
    const interactablesOf = (scene) => list(scene.interactables).filter(isObject)
        .map((item) => ({value: String(item.id), label: String(item.name || item.id)}));
    const exhibitTargetsOf = (scene) => exhibitTargets(scene, exhibits(),
        (n) => str.editorgoaln.replace('{$a}', n));
    // What an "interact" task can name: the room's objects, its people ("talk to") and its exhibits' parts and moments.
    // A person is "talk to"; each ending of their conversation is "reach this ending", by the name the teacher gave it.
    // Only the people the room holds (a teacher places them; the room's examples are an offer in the people list).
    const peopleOf = (scene) => (Array.isArray(scene.characters) ? scene.characters : []);
    // A floor plate is pressed for everyone in the room ("press the plate", 0.2.6): a prop with a plate.
    const platesOf = (scene) => list(scene.props).filter((p) => isObject(p) && isObject(p.physics) && isObject(p.physics.plate))
        .map((p) => ({value: String(p.id), label: String(p.name || p.id)}));
    const talkablesOf = (scene) => interactablesOf(scene).concat(platesOf(scene), dialogueTargets(peopleOf(scene))
        .map((t) => ({value: t.value, label: t.label})), exhibitTargetsOf(scene), rideTargets(scene, {
        at: str.logicrideat.replace('{$a->thing}', '{thing}').replace('{$a->stop}', '{stop}'),
        left: str.logicrideleft.replace('{$a->thing}', '{thing}').replace('{$a->stop}', '{stop}'), stop: str.logicridestopn}),
        strikeTargets(scene, str.logicstruck),
        handleTargets(scene, {turning: str.handleturning, stopped: str.handlestopped}),
        heldTargets(scene, {tilted: str.heldtilted, level: str.heldlevel, spilt: str.heldspilt, hasty: str.heldhasty,
            shieldoff: str.heldshieldoff, over: str.gestureover}),
        shadowTargets(scene, {off: str.shadowoff, handsoff: str.shadowhandsoff}).map(({value, label}) => ({value, label})),
        toolTargets(scene, Object.fromEntries(Object.entries(TOOLWORDS).map(([key, string]) => [key, str[string]]))));
    // The things that go along a line, and the stops of one.
    const ridesOf = (scene) => interactablesOf({interactables: list(scene.interactables).filter(hasLine)});
    const rideStops = (doc, id) => {
        const ride = list(doc.scenes).flatMap((scene) => list(scene.interactables)).find((o) => hasLine(o) && String(o.id) === id);
        return list(ride && ride.line.stops).map((stop, i) => ({value: String(stop.id),
            label: stop.name || str.logicridestopn.replace('{$a}', String(i + 1))}));
    };
    const hideablesOf = (scene) => interactablesOf(scene).concat(list(scene.props).filter(isObject)
        .map((p) => ({value: String(p.id), label: String(p.name || p.id)}))).concat(peopleOptionsOf(scene),
        zonesOf(scene).map((zone) => ({value: zone.value, label: `${str.logiczone}: ${zone.label}`})));
    // Where a move may lead: the student to any room's start point, a person to a place of their own room (of any, when they
    // walk with the visitor), to the visitor or home.
    const standsOf = (doc, scene, who) => (who ? personPlaces(doc, scene, who) : spawnsOf(scene));
    const mediaOf = (scene) => list(scene.interactables).filter((i) => isObject(i) && i.kind === 'media')
        .map((item) => ({value: String(item.id), label: String(item.name || item.id)}));
    const spawnsOf = (scene) => list(scene.spawn).filter(isObject)
        .map((s) => ({value: String(s.id), label: String(s.name || s.id)}));
    const metersOf = (doc) => list(doc.graph && doc.graph.meters).filter(isObject);
    const peopleOptionsOf = (scene) => peopleOf(scene).filter(isObject)
        .map((c) => ({value: String(c.id), label: String(c.name || c.id)}));
    const thingsOf = (scene) => carryablesOf(scene).map((t) => ({value: t.value, label: t.label}));
    // The items a room declares (carry and show): give, take and "an item is shown" choose one.
    const itemsOfScene = (scene) => itemOptions(scene);

    /**
     * One field of a trigger, action or task (mod_vrroom/editor_logic_field).
     *
     * @param {string} where trigger, action or objective
     * @param {string} id the control's id
     * @param {string} key the property it edits
     * @param {string} label
     * @param {Object} spec {select: groups} | {number: value, min, placeholder} | {text: value, maxlength} |
     *     {color: value} | {checkbox: checked}; col
     * @returns {Object}
     */
    const fieldOf = (where, id, key, label, spec) => ({
        id: `${id}-${key}`, field: where, key, label, col: spec.col || 'col-12 col-md-4',
        isselect: spec.select !== undefined, groups: spec.select,
        isnumber: spec.number !== undefined, value: spec.number ?? spec.text ?? spec.color ?? '', step: 'any',
        // As texts: the template leaves a bare 0 out.
        min: String(spec.min ?? ''), max: String(spec.max ?? ''), placeholder: spec.placeholder ?? '',
        istext: spec.text !== undefined, maxlength: spec.maxlength || 255,
        // Several values (a together task's things and zones): stored as a list.
        multiple: !!spec.multiple,
        iscolor: spec.color !== undefined,
        ischeckbox: spec.checkbox !== undefined, checked: !!spec.checkbox,
    });
    const meterGroups = (doc, selected, none) => [{label: '', options: (none ? [{value: '', label: none,
        selected: !selected}] : []).concat(metersOf(doc).map((m) => ({value: String(m.id), label: String(m.name || m.id),
        selected: String(m.id) === selected})))
        .concat(selected && !metersOf(doc).some((m) => String(m.id) === selected)
            ? [{value: selected, label: selected, selected: true}] : [])}];
    const thresholdGroups = (doc, meterid, selected) => {
        const meter = metersOf(doc).find((m) => String(m.id) === meterid);
        const options = list(meter && meter.thresholds).filter(isObject).map((t) => ({value: String(t.id),
            label: thresholdInWords(t, str), selected: String(t.id) === selected}));
        if (selected && !options.some((o) => o.selected)) {
            options.push({value: selected, label: selected, selected: true});
        }
        return [{label: '', options}];
    };

    /**
     * The fields of a turn action: the thing, one of its model's animations or a part and its axis, and the speed.
     *
     * @param {Function} f (key, label, spec) → a field
     * @param {Function} v (key) → the action's value as text
     * @param {Function} num (key) → its number, or ''
     * @param {Object} doc The document.
     * @returns {Object[]}
     */
    const turnFields = (f, v, num, doc) => {
        const clip = v('clip');
        const axis = v('axis') || 'z';
        return [f('object', str.logicobject, {select: groups(doc, lookablesOf, v('object') || null, false)})]
            .concat(clip ? [] : [f('part', str.logicturnpart, {text: v('part'), maxlength: 100}),
                f('axis', str.logicturnaxis, {select: [{label: '', options: ['x', 'y', 'z'].map((a) => ({value: a, label: a,
                    selected: a === axis}))}], col: 'col-6 col-md-3'})])
            .concat([f('clip', str.logicturnclip, {text: clip, maxlength: 100}),
                f('speed', clip ? str.logicclipspeed : str.logicturnspeed, {number: num('speed'),
                    min: clip ? -MAX_CLIP_SPEED : -MAX_TURN_SPEED,
                    max: clip ? MAX_CLIP_SPEED : MAX_TURN_SPEED, col: 'col-6 col-md-3'}),
                f('over', str.logicover, {number: num('over'), min: 0, max: 10,
                        placeholder: 0, col: 'col-6 col-md-3'})])
            .concat(clip ? [f('once', str.logicturnonce, {checkbox: v('once') === 'true'})] : [])
            .concat(clip && v('once') !== 'true' ? [f('still', str.logicturnstill, {number: num('still'), min: 0, max: MAX_STILL,
                col: 'col-6 col-md-3'})] : []);
    };

    /**
     * The fields of a move action: the thing, a place to take over, the place and the turn in numbers, the size, the seconds.
     *
     * @param {Function} f (key, label, spec) → a field
     * @param {Function} v (key) → the action's value as text
     * @param {Function} num (key) → its number, or ''
     * @param {Object} node The action.
     * @param {Object} doc The document.
     * @returns {Object[]}
     */
    const moveFields = (f, v, num, node, doc) => {
        const three = (key, labels) => labels.map((label, axis) => f(`${key}.${axis}`, label, {
            number: Number.isFinite(list(node[key])[axis]) ? node[key][axis] : '', col: 'col-4 col-md-2'}));
        return [f('object', str.logicobject, {select: groups(doc, movablesOf, v('object') || null, false)}),
            f(MOVE_PLACE, str.logicmoveplace, {select: [{label: '', options: [{value: '', label: '', selected: true}]
                .concat(movePlaces(doc, v('object')).map((p) => ({value: p.id, label: p.name})))}]})]
            .concat(three('position', [str.editorpositionx, str.editorpositiony, str.editorpositionz]),
                three('rotation', [str.editorrotationx, str.editorrotationy, str.editorrotationz]),
                [f('size', str.logicsize, {number: num('size'), min: 0, max: MAX_SCALE, placeholder: 1, col: 'col-6 col-md-3'}),
                    f('over', str.logicmoveover, {number: num('over'), min: 0, max: MAX_MOVE_TIME, placeholder: 0,
                        col: 'col-6 col-md-3'})]);
    };

    /**
     * The fields of a meter, carried_into or laid_wrong trigger, a mechanics action or a collect or meter_reached task.
     *
     * @param {Object} doc The document.
     * @param {string} where trigger, action or objective
     * @param {string} id the id prefix of the controls
     * @param {string} kind the trigger, action or task type
     * @param {Object} node the trigger, action or task
     * @returns {Object[]}
     */
    const mechanicsFields = (doc, where, id, kind, node) => { // eslint-disable-line complexity
        const f = (key, label, spec) => fieldOf(where, id, key, label, spec);
        const v = (key) => (node[key] === undefined || node[key] === null ? '' : String(node[key]));
        const num = (key) => (Number.isFinite(node[key]) ? node[key] : '');
        switch (kind) {
            case 'meter':
            case 'meter_reached':
                return [f('meter', str.logicmeter, {select: meterGroups(doc, v('meter'))}),
                    f('threshold', str.logicthreshold, {select: thresholdGroups(doc, v('meter'), v('threshold'))})];
            case 'carried_into':
                return [f('object', str.logicthing, {select: groups(doc, thingsOf, v('object') || null, false)}),
                    f('zone', str.logicinto, {select: groups(doc, zonesOf, v('zone') || null, false)}),
                    f('min_interval', str.logicmininterval, {number: num('min_interval'), min: 0, max: MAX_MIN_INTERVAL,
                        placeholder: 5,
                        col: 'col-6 col-md-4'}),
                    f('label', str.logicbuttonlabel, {text: v('label'), maxlength: 100, col: 'col-12 col-md-8'})];
            case 'laid_wrong':
                // A thing let go in the goal of another thing: any thing or one, in any goal or in one.
                return [f('object', str.logicthing, {select: [{label: '', options: [{value: '', label: str.logicanything,
                    selected: !v('object')}]}].concat(groups(doc, thingsOf, v('object') || null, false))}),
                    f('zone', str.logicinto, {select: [{label: '', options: [{value: '', label: str.logicanygoal,
                    selected: !v('zone')}]}].concat(groups(doc, zonesOf, v('zone') || null, false))}),
                    f('min_interval', str.logicmininterval, {number: num('min_interval'), min: 0, max: MAX_MIN_INTERVAL,
                        placeholder: 5,
                        col: 'col-6 col-md-4'})];
            case 'objective_completed': {
                // The other tasks that must be done too, in any order; nothing to choose while there is only one task.
                const others = objectivesOf(doc).map((o, i) => ({value: String(o.id), label: objectiveLabel(o, i),
                    selected: list(node.and).includes(o.id)})).filter((o) => o.value !== v('objective'));
                return others.length ? [f('and', str.logicandtasks, {select: [{label: '', options: others}], multiple: true,
                    col: 'col-12 col-md-6'})] : [];
            }
            case 'together': {
                // Several people at once (DESIGN-shared-state stage 4): using these things or carrying them into these
                // zones, within so many seconds of each other.
                const objects = new Set(list(node.objects).map(String));
                const zones = new Set(list(node.zones).map(String));
                return [f('objects', str.logicobjects, {select: groups(doc, interactablesOf, objects, false), multiple: true,
                        col: 'col-12 col-md-6'}),
                    f('zones', str.logiczones, {select: groups(doc, zonesOf, zones, false), multiple: true,
                        col: 'col-12 col-md-6'}),
                    f('within', str.logicwithin, {number: num('within'), min: 1, max: 30, placeholder: 2, col: 'col-6 col-md-3'}),
                    f('people', str.logicpeople, {number: num('people'), min: 2, max: 8, placeholder: str.logicpeopledefault,
                        col: 'col-6 col-md-5'})];
            }
            case 'collect':
                // A delivery task may count everyone's deliveries in a live room (DESIGN-shared-state §3).
                return [f('into', str.logicinto, {select: [{label: '', options: [{value: '', label: str.logicanywhere,
                    selected: !v('into')}]}].concat(groups(doc, zonesOf, v('into') || null, false))})].concat(v('into')
                    ? [f('roomscope', str.mechanicscollectroom, {checkbox: node.scope === 'room' || node.scope === 'shared'})]
                    : []);
            case 'meter_add':
            case 'meter_set':
            case 'meter_decay': {
                const key = {'meter_add': 'amount', 'meter_set': 'value', 'meter_decay': 'rate'}[kind];
                const label = {'meter_add': str.logicamount, 'meter_set': str.logicvalue, 'meter_decay': str.logicrate}[kind];
                return [f('meter', str.logicmeter, {select: meterGroups(doc, v('meter'))}),
                    f(key, label, {number: num(key), min: kind === 'meter_decay' ? 0 : '', col: 'col-6 col-md-3'})];
            }
            case 'time_reached': {
                // Story editor: the time of the room clock it starts at (a time named here but gone stays visible).
                const times = clockTimesOf(doc);
                const current = v('time');
                const options = times.concat(current && !times.includes(current) ? [current] : [])
                    .map((t) => ({value: t, label: t, selected: t === current}));
                return [f('time', str.logictime, {select: [{label: '', options: options}]})];
            }
            case 'fail_attempt':
                return [f('reason', str.logicreason, {text: v('reason'), maxlength: 255, col: 'col-12'})];
            case 'remove_object':
                return [f('object', str.logicthing, {select: [{label: '', options: [{value: 'carried', label: str.logiccarried,
                    selected: v('object') === 'carried'}]}].concat(groups(doc, thingsOf,
                    v('object') === 'carried' ? null : v('object') || null, false))})];
            case 'scale':
            case 'light': {
                const fields = [f('object', str.logicobject, {select: groups(doc, lookablesOf, v('object') || null, false)}),
                    f('meter', str.logicmeter,
                        {select: meterGroups(doc, v('meter'), kind === 'scale' ? str.logicfixedsize : null)})];
                if (kind === 'scale' && !v('meter')) {
                    fields.push(f('value', str.logicsize, {number: num('value'), min: 0, max: MAX_SCALE, col: 'col-6 col-md-3'}));
                }
                if (kind === 'scale') {
                    fields.push(f('over', str.logicover, {number: num('over'), min: 0, max: 10,
                        placeholder: 0, col: 'col-6 col-md-3'}));
                }
                if (kind === 'light') {
                    fields.push(f('color', str.logiccolor, {color: v('color') || '#ffa040', col: 'col-6 col-md-3'}));
                }
                return fields;
            }
            case 'turn':
                return turnFields(f, v, num, doc);
            case 'move':
                return moveFields(f, v, num, node, doc);
            case 'strike':
            case 'draw':
                return [f('target', str.logicstrikeplace, {select: groups(doc, strikeOptions, v('target') || null, false)})]
                    .concat(kind === 'draw' ? [f('on', str.logicdrawon, {checkbox: node.on !== false}),
                        f('next', str.logicdrawnext, {checkbox: node.next === true})] : []);
            case 'ride': {
                const stops = rideStops(doc, v('object'));
                const lost = !v('stop') || stops.some((stop) => stop.value === v('stop')) ? []
                    : [{value: v('stop'), label: v('stop')}];
                return [f('object', str.logicobject, {select: groups(doc, ridesOf, v('object') || null, false)}),
                    f('stop', str.logicridestop, {select: [{label: '', options: lost.concat(stops)
                        .map((stop) => ({...stop, selected: stop.value === v('stop')}))}], col: 'col-6 col-md-3'})];
            }
            case 'show':
            case 'hide':
                if (optionalTask(doc, node)) {
                    return [f('withdraw', str.logicwithdraw, {checkbox: node.withdraw === true})];
                }
                // Things come and go at once; people on foot, or over some seconds where they stand.
                if (!list(doc.scenes).some((scene) => peopleOf(scene).some((c) => c && String(c.id) === v('target')))) {
                    return [];
                }
                return walkFields(doc, node, str).map((one) => f(one.key, one.label, one.spec)).concat(v('by') ? []
                    : [f('over', str.logicover, {number: num('over'), min: 0, max: 10,
                        placeholder: 0, col: 'col-6 col-md-3'})]);
            case 'teleport':
                return [f('character', str.logicwho, {select: [{label: '', options: [{value: '', label: str.logicstudent,
                    selected: !v('character')}]}].concat(groups(doc, peopleOptionsOf, v('character') || null, false))})]
                    .concat(walkFields(doc, node, str).map((one) => f(one.key, one.label, one.spec)));
            case 'start_again': {
                // What the student keeps in the next round: everything, or some of it.
                const keep = isObject(node.keep) ? node.keep : {};
                const all = (what) => ({label: '', options: [{value: KEEP_ALL, label: str.logickeepall,
                    selected: keep[what] === 'all'}]});
                const kept = (what) => new Set(list(keep[what]).map(String));
                const tasks = objectivesOf(doc).map((o, i) => ({value: String(o.id), label: objectiveLabel(o, i),
                    selected: kept('tasks').has(String(o.id))}));
                return [f(`${KEEP}items`, str.logickeepitems, {select: [all('items')]
                        .concat(groups(doc, itemsOfScene, kept('items'), false)), multiple: true, col: 'col-12 col-md-6'}),
                    f(`${KEEP}tasks`, str.logickeeptasks, {select: [all('tasks'), {label: str.logicobjectives, options: tasks}],
                        multiple: true, col: 'col-12 col-md-6'})];
            }
            case 'say': {
                // Story editor: an announcement from the room's PA (a named spot), else a person or a notice.
                const from = v('from');
                const fromoptions = [{value: '', label: str.logicfromnone, selected: !from},
                    {value: 'pa', label: str.logicfrompa, selected: from === 'pa'}]
                    .concat(from && from !== 'pa' ? [{value: from, label: from, selected: true}] : []);
                return [f('character', str.logicperson, {select: [{label: '', options: [{value: '', label: str.logicnotice,
                    selected: !v('character')}]}].concat(groups(doc, peopleOptionsOf, v('character') || null, false))})]
                    .concat(saidToField(doc, node, str).map((one) => f(one.key, one.label, one.spec)), [
                    f('from', str.logicfrom, {select: [{label: '', options: fromoptions}]}),
                    f('text', str.logictext, {text: v('text'), maxlength: 500, col: 'col-12 col-md-8'})]);
            }
            case 'weather': {
                // The room's weathers (clear always); a weather the rooms no longer have stays listed, to be changed.
                const weathers = weathersOf(doc, presets());
                const to = v('to') || 'clear';
                const options = weathers.concat(weathers.includes(to) ? [] : [to])
                    .map((w) => ({value: w, label: str[`weather_${w}`] || w, selected: w === to}));
                return [f('to', str.logicweather, {select: [{label: '', options: options}]}),
                    f('fade', str.logicfade, {number: v('fade'), min: 0, max: MAX_WEATHER_FADE, col: 'col-6 col-md-3'})];
            }
            case 'dark':
                return [f('level', str.logicdark, {number: v('level') ?? 1, min: 0, max: 1, step: '0.05', col: 'col-6 col-md-3'}),
                    f('fade', str.logicfade, {number: v('fade'), min: 0, max: MAX_WEATHER_FADE, col: 'col-6 col-md-3'}),
                    ...(doc.scenes.length > 1 || v('scene') ? [f('scene', str.logicdarkroom, {select: [{label: '', options: [
                        {value: '', label: str.logicdarkall, selected: !v('scene')},
                        ...doc.scenes.map((one) => ({value: one.id, label: String(one.name || one.id),
                            selected: one.id === v('scene')}))]}]})] : [])];
            case 'sound':
                return [f('media', str.logicmedia, {select: groups(doc, mediaOf, v('media') || null, false)}),
                    f('loop', str.logicloop, {checkbox: node.loop === true})];
            // Carry and show: the item given, taken back or opened for the student, or the item shown (none chosen: any item).
            case 'give':
            case 'take':
            case 'show_item':
                return [f('item', str.logicitem, {select: groups(doc, itemsOfScene, v('item') || null, true)})];
            case 'card_done': {
                // Which random order, which of its cards, and how many are done with it.
                const all = shufflesIn(doc.graph);
                const shuffle = all.find((one) => String(one.id) === v('shuffle'));
                const cards = list(shuffle && shuffle.cards).filter(isObject);
                const choose = (key, first, options) => {
                    const lost = v(key) && !options.some((o) => o.value === v(key)) ? [{value: v(key), label: v(key)}] : [];
                    return {select: [{label: '', options: first.concat(lost, options)
                        .map((o) => ({...o, selected: o.value === v(key)}))}]};
                };
                return [f('shuffle', str.shuffleorder, choose('shuffle', [],
                    all.map((one) => ({value: String(one.id), label: String(one.name || one.id)})))),
                    f('card', str.shufflewhich, choose('card', [{value: '', label: str.shuffleanycard}],
                        cards.map((card) => ({value: String(card.id), label: cardName(doc.graph, card)})))),
                    f('place', str.shuffleplace, choose('place', [{value: '', label: str.shuffleanyplace}],
                        cards.map((card, i) => ({value: String(i + 1), label: String(i + 1)}))
                            .concat({value: 'last', label: str.shuffleplacelast})))];
            }
            case 'showed_item':
                return [f('id', str.logicitem, {select: [{label: '', options: [{value: '', label: str.logicanything,
                    selected: !v('id')}]}].concat(groups(doc, itemsOfScene, v('id') || null, false))})];
        }
        return [];
    };

    /**
     * A task's "For: everyone / these roles" (DESIGN-shared-state "Stage 3 contract: roles"), when the graph has roles
     * or the task names some: a choice, then, for "these roles", a checkbox per role (a role the graph no longer has
     * stays listed, so it can be taken off).
     *
     * @param {Object} doc The document.
     * @param {string} id the id prefix of the controls
     * @param {Object} o the task
     * @returns {Object[]}
     */
    const roleFields = (doc, id, o) => {
        const roles = rolesOf(doc.graph).map((r) => ({id: String(r.id), name: String(r.name || r.id)}));
        const mine = list(o.roles).map(String);
        if (!roles.length && !mine.length) {
            return [];
        }
        const f = (key, label, spec) => fieldOf('objective', id, key, label, spec);
        const fields = [f('forroles', str.logicfor, {select: [{label: '', options: [
            {value: 'everyone', label: str.logicfor_everyone, selected: mine.length === 0},
            {value: 'roles', label: str.logicfor_roles, selected: mine.length > 0}]}]})];
        if (mine.length) {
            roles.concat(mine.filter((r) => !roles.some((known) => known.id === r)).map((r) => ({id: r, name: r})))
                .forEach((r) => fields.push(f(`${FORROLE}${r.id}`, fill(str.logicforrole, r.name),
                    {checkbox: mine.includes(r.id), col: 'col-6 col-md-4'})));
        }
        return fields;
    };

    const scenesAsOptions = (doc) => scenesOf(doc).map((s, i) => ({value: String(s.id), label: String(s.name || i + 1)}));

    const firstOf = (doc, pick) => {
        for (const scene of scenesOf(doc)) {
            const options = pick(scene);
            if (options.length > 0) {
                return options[0].value;
            }
        }
        return '';
    };

    const sceneOfZone = (doc, zoneid) => {
        const scene = scenesOf(doc).find((s) => list(s.zones).some((z) => isObject(z) && z.id === zoneid));
        return scene ? String(scene.id) : null;
    };

    const objectivesOf = (doc) => list(doc.graph && doc.graph.objectives).filter(isObject);
    // What can be hidden at the start, shown or hidden by a rule: the rooms' things and zones, the tasks (out of the student's
    // list), and the meters (no bar).
    const hideableGroups = (doc, selected, placeholder) => groups(doc, hideablesOf, selected, placeholder,
        objectivesOf(doc).map((o, i) => ({value: String(o.id), label: objectiveLabel(o, i)})).concat(metersOf(doc)
            .map((m) => ({value: String(m.id), label: String(m.name || m.id), group: str.logicmeter}))));
    // The optional task a hide action names, which a rule may withdraw.
    const optionalTask = (doc, action) => (action.do === 'hide'
        && !scenesOf(doc).flatMap(hideablesOf).some((t) => t.value === action.target)
        && objectivesOf(doc).find((o) => String(o.id) === action.target && o.required !== true)) || null;

    const slotOptions = (doc, selected) => {
        const objectives = objectivesOf(doc);
        return objectives.filter((o) => o.type === 'answer_question' && Number.isInteger(o.slot))
            .map((o) => ({
                value: String(o.slot),
                label: fillAll(str.logicslotoption, {title: objectiveLabel(o, objectives.indexOf(o)), slot: o.slot}),
                selected: String(o.slot) === String(selected),
            }));
    };

    const hintOptions = (doc, selected) => {
        const options = [];
        objectivesOf(doc).forEach((o, i) => {
            list(o.hints).forEach((h, j) => {
                if (isObject(h) && typeof h.id === 'string') {
                    options.push({
                        value: h.id,
                        label: `${objectiveLabel(o, i)}: ${fill(str.logichint, j + 1)}`,
                        selected: h.id === selected,
                    });
                }
            });
        });
        return options;
    };

    // Template context ----------------------------------------------------------------------

    const bindingFor = (doc, slot) => list(doc.bindings).find((b) => isObject(b) && b.slot === slot) || null;

    /**
     * Whether an objective's target is a physical thing (or one copy of a set, '<id>#<n>'): it can only be done in the
     * 3D room, so visitors using the list view cannot complete it.
     *
     * @param {Object} doc Document.
     * @param {Object} o Objective.
     * @returns {boolean}
     */
    const targetsPhysical = (doc, o) => {
        const physical = new Set();
        scenesOf(doc).forEach((scene) => {
            list(scene.interactables).concat(list(scene.props)).forEach((thing) => {
                if (isObject(thing) && isObject(thing.physics)) {
                    physical.add(String(thing.id));
                }
            });
        });
        // A thing carried into a zone is not: the list view has a button for it (listcarry.js).
        if (o.type === 'collect' && typeof o.into === 'string' && o.into !== '') {
            scenesOf(doc).forEach((scene) => carryablesOf(scene).forEach((t) => physical.delete(t.value)));
        }
        const ids = list(o.targets).concat(o.target === undefined || o.target === null ? [] : [o.target]);
        return ids.some((id) => physical.has(String(id).split('#')[0]));
    };

    /**
     * How many pieces a collect task's targets have: a set of carried things counts each piece.
     *
     * @param {Object} doc The document.
     * @param {string[]} targets
     * @returns {number}
     */
    const piecesIn = (doc, targets) => {
        const pieces = new Map();
        scenesOf(doc).forEach((scene) => carryablesOf(scene).forEach((t) => pieces.set(t.value, t.pieces)));
        return targets.reduce((sum, t) => sum + (t.includes('#') ? 1 : pieces.get(t) || 1), 0);
    };

    const objectiveContext = (doc, o, index, count) => { // eslint-disable-line complexity
        const objectives = objectivesOf(doc);
        const type = String(o.type || '');
        const unlock = isObject(o.unlock) ? o.unlock : {};
        const after = new Set(list(unlock.after).map(String));
        const excluded = dependentsOf(objectives, String(o.id));
        excluded.add(String(o.id));
        const afteroptions = objectives.filter((other) => !excluded.has(String(other.id)))
            .map((other) => ({value: String(other.id), label: objectiveLabel(other, objectives.indexOf(other)),
                selected: after.has(String(other.id))}));
        list(unlock.after).map(String).filter((ref) => !objectives.some((other) => String(other.id) === ref))
            .forEach((ref) => afteroptions.push({value: ref, label: ref, selected: true}));
        const ctx = {
            uid: uid,
            index: index,
            heading: fill(str.logicobjective, index + 1),
            title: typeof o.title === 'string' ? o.title : '',
            typeoptions: TYPES.map((t) => ({value: t, label: str[`logictype_${t}`], selected: t === type})),
            points: Number.isFinite(Number(o.points)) ? Number(o.points) : 0,
            required: o.required === true,
            // A required task only the 3D room can do: the maker is warned (the list view cannot complete it).
            onlyin3d: o.required === true && targetsPhysical(doc, o),
            isfirst: index === 0,
            islast: index === count - 1,
            isvisit: type === 'visit_zone',
            isinteract: type === 'interact',
            iscollect: type === 'collect',
            isquestion: type === 'answer_question',
            issequence: type === 'sequence',
            aftergroups: afteroptions.length > 0 ? [{label: '', options: afteroptions}] : [],
            score: Number.isFinite(unlock.score_at_least) ? unlock.score_at_least : '',
            unlockalways: after.size === 0 && !Number.isFinite(unlock.score_at_least),
            canhints: type !== 'sequence',
            hints: [],
            canaddhint: false,
        };
        if (ctx.isvisit) {
            ctx.zonegroups = groups(doc, zonesOf, o.zone ? String(o.zone) : null, true);
        }
        if (ctx.isinteract) {
            ctx.targetgroups = groups(doc, talkablesOf, o.target ? String(o.target) : null, true);
        }
        if (ctx.iscollect) {
            const targets = list(o.targets).map(String);
            // Objects, and things to carry (a set's pieces each count: "3 of the logs").
            ctx.targetsgroups = groups(doc, (scene) => interactablesOf(scene).concat(thingsOf(scene)), new Set(targets),
                false);
            ctx.count = Number.isInteger(o.count) ? o.count : 1;
            ctx.countmax = Math.max(1, piecesIn(doc, targets));
        }
        ctx.objectivefields = (type === 'collect' || type === 'meter_reached' || type === 'together'
            ? mechanicsFields(doc, 'objective', `vrroom-logic-${uid}-o${index}`, type, o) : [])
            .concat(roleFields(doc, `vrroom-logic-${uid}-o${index}`, o));
        if (ctx.isquestion) {
            const binding = Number.isInteger(o.slot) ? bindingFor(doc, o.slot) : null;
            const qbeid = binding ? Number(binding.questionbankentryid) || 0 : 0;
            ctx.questionoptions = [{value: '0', label: str.logicnone, selected: qbeid === 0}]
                .concat(questions.map((q) => ({
                    value: String(q.id), label: String(q.label), selected: Number(q.id) === qbeid,
                })));
            if (qbeid > 0 && !questions.some((q) => Number(q.id) === qbeid)) {
                ctx.questionoptions.push({value: String(qbeid), label: String(qbeid), selected: true});
            }
            ctx.passfraction = o.pass_fraction !== null && o.pass_fraction !== undefined;
        }
        if (ctx.issequence) {
            const candidates = objectives.filter((other) => other.type !== 'sequence' && other.id !== o.id);
            ctx.steps = list(o.steps).map((step, s) => {
                const options = candidates.map((other) => ({value: String(other.id),
                    label: objectiveLabel(other, objectives.indexOf(other)), selected: String(other.id) === String(step)}));
                if (!candidates.some((other) => String(other.id) === String(step))) {
                    options.unshift({value: String(step), label: String(step), selected: true});
                }
                return {index: s, objectiveindex: index, number: s + 1, options: options};
            });
            ctx.canaddstep = candidates.length > ctx.steps.length;
        }
        if (ctx.canhints) {
            ctx.hints = list(o.hints).filter(isObject).map((h, j) => ({
                index: j,
                objectiveindex: index,
                number: j + 1,
                text: typeof h.text === 'string' ? h.text : '',
                penalty: Number.isFinite(Number(h.penalty)) ? Number(h.penalty) : 0,
            }));
            ctx.canaddhint = ctx.hints.length < maxhints;
        }
        return ctx;
    };

    /**
     * When an action is done: after somebody's walk, else after some seconds.
     *
     * @param {Object} doc The document.
     * @param {Object[]} actions The rule's.
     * @param {number} index Which one.
     * @param {string} id The id prefix of its controls.
     * @returns {Object[]} fields
     */
    const waitFields = (doc, actions, index, id) => {
        const {after, delay} = actions[index];
        const f = (one) => fieldOf('action', id, one.key, one.label, one.spec);
        return afterField(doc, actions, index, str).map(f).concat(after ? [] : [f({key: 'delay', label: str.logicdelay,
            spec: {number: Number.isFinite(delay) ? delay : '', min: 0, max: MAX_DELAY, placeholder: 0, col: 'col-6 col-md-3'}})]);
    };

    /**
     * What an action can be done to, for its menu.
     *
     * @param {Object} doc The document.
     * @param {string} what The action's do ('' when it has none).
     * @param {Object} action The action.
     * @returns {Object[]} groups (none for an action without a target)
     */
    const targetGroups = (doc, what, action) => {
        const target = what && action.target ? String(action.target) : null;
        switch (what) {
            case 'show':
            case 'hide':
                return hideableGroups(doc, target, true);
            case 'teleport': {
                const special = isSpecialPlace(action.target);
                const stands = groups(doc, (scene) => standsOf(doc, scene, action.character), special ? null : target, !special);
                return action.character ? [personSpecials(str, action.target)].concat(stands) : stands;
            }
            case 'start_again':
                return groups(doc, spawnsOf, target, true);
            case 'play_media':
                return groups(doc, mediaOf, target, true);
            case 'unlock': {
                const objectives = objectivesOf(doc);
                const options = [{value: '', label: str.logicnone, selected: !action.objective}]
                    .concat(objectives.map((o, i) => ({value: String(o.id), label: objectiveLabel(o, i),
                        selected: String(o.id) === String(action.objective)})));
                return [{label: '', options: options}];
            }
            case 'open_question': {
                const options = slotOptions(doc, action.slot);
                options.unshift({value: '', label: str.logicnone, selected: !options.some((o) => o.selected)});
                return [{label: '', options: options}];
            }
            default:
                return [];
        }
    };

    /**
     * The choices of an action's menu with what the cards of the random orders have after them.
     *
     * @param {Object} doc The document.
     * @param {Object[]} choices The menu's groups.
     * @param {string} current What is chosen.
     * @returns {Object[]}
     */
    const withCards = (doc, choices, current) => {
        const options = cardOptions(doc.graph, ['thing'], str).map((o) => ({...o, selected: o.value === current}));
        return options.length ? choices.map((group) => ({...group,
            options: group.options.filter((o) => !options.some((one) => one.value === o.value))}))
            .filter((group) => group.options.length).concat({label: str.shuffles, options}) : choices;
    };

    const actionContext = (doc, actions, index, ruleindex) => {
        const action = actions[index];
        const what = isObject(action) ? String(action.do || '') : '';
        const ctx = {
            index: index,
            ruleindex: ruleindex,
            number: index + 1,
            uid: uid,
            dooptions: ACTIONS.map((a) => ({value: a, label: str[`logicaction_${a}`], selected: a === what})),
            hastarget: what !== 'finish' && what !== 'end_attempt' && what !== '' && !FIELD_ACTIONS.includes(what),
            targetgroups: withCards(doc, targetGroups(doc, what, action), what === 'unlock' ? action.objective : action.target),
            fields: (FIELD_ACTIONS.includes(what) || TARGET_FIELDS.includes(what)
                ? mechanicsFields(doc, 'action', `vrroom-logic-${uid}-r${ruleindex}-a${index}`, what, action) : [])
                .concat(DELAYED.includes(what)
                    ? waitFields(doc, actions, index, `vrroom-logic-${uid}-r${ruleindex}-a${index}`) : []),
        };
        ctx.fields.filter((one) => one.isselect && !one.multiple && CARD_FIELDS.includes(one.key) && what !== 'weather')
            .forEach((one) => {
                one.groups = withCards(doc, one.groups, action[one.key]);
            });
        ctx.hasfields = ctx.fields.length > 0;
        return ctx;
    };

    const ruleContext = (doc, rule, index, count) => {
        const on = isObject(rule.on) ? rule.on : {};
        const kind = triggerKind(on);
        const ctx = {
            uid: uid,
            index: index,
            heading: fill(str.logicrule, index + 1),
            isfirst: index === 0,
            islast: index === count - 1,
            once: runsOnce(rule, on),
            triggeroptions: TRIGGERS.map((t) => ({value: t, label: str[`logictrigger_${t}`], selected: t === kind})),
            isevent: kind === 'event',
            isobjectivetrigger: kind === 'objective_completed' || kind === 'objective_unlocked',
            triggerfields: ['objective_completed', 'meter', 'carried_into', 'laid_wrong', 'showed_item', 'time_reached',
                'together', 'card_done'].includes(kind)
                ? mechanicsFields(doc, 'trigger', `vrroom-logic-${uid}-r${index}`, kind, on) : [],
            actions: list(rule.actions).map((a, i, all) => actionContext(doc, all, i, index)),
        };
        if (ctx.isobjectivetrigger) {
            const objectives = objectivesOf(doc);
            ctx.objectiveoptions = [{value: '', label: str.logicnone, selected: !on.objective}]
                .concat(objectives.map((o, i) => ({value: String(o.id), label: objectiveLabel(o, i),
                    selected: String(o.id) === String(on.objective)})));
        }
        if (ctx.isevent) {
            const verb = on.verb ? String(on.verb) : '';
            const type = on.type ? String(on.type) : '';
            const id = on.id === null || on.id === undefined ? '' : String(on.id);
            ctx.verboptions = [{value: '', label: str.logicanything, selected: verb === ''}]
                .concat(EVENT_VERBS.map((v) => ({value: v, label: str[`verb_${v}`], selected: v === verb})));
            ctx.kindoptions = [{value: '', label: str.logicanything, selected: type === ''}]
                .concat(EVENT_TYPES.map((t) => ({value: t, label: str[`objecttype_${t}`], selected: t === type})));
            ctx.hasid = type !== '' && type !== 'activity';
            if (ctx.hasid) {
                const anything = {value: '', label: str.logicanything, selected: id === ''};
                let options = [];
                switch (type) {
                    case 'zone':
                        ctx.idgroups = groups(doc, zonesOf, id || null, false);
                        break;
                    case 'object':
                        ctx.idgroups = groups(doc, interactablesOf, id || null, false);
                        break;
                    case 'scene':
                        options = scenesAsOptions(doc).map((o) => Object.assign(o, {selected: o.value === id}));
                        break;
                    case 'question':
                        options = slotOptions(doc, id);
                        break;
                    case 'hint':
                        options = hintOptions(doc, id);
                        break;
                }
                if (!ctx.idgroups) {
                    ctx.idgroups = [{label: '', options: options}];
                }
                ctx.idgroups.unshift({label: '', options: [anything]});
            }
        }
        return ctx;
    };

    const problemsOf = (doc) => {
        const problems = [];
        const graph = isObject(doc.graph) ? doc.graph : {};
        // Each a problem {key, a}: its string was prefetched with PROBLEM_KEYS (setup()), so it shows in words.
        validate(graph).slice(0, MAX_PROBLEMS).forEach((error) => {
            problems.push({text: fill(str.logicinvalid, problemInWords(error, graph, str))});
        });
        objectivesOf(doc).forEach((o, i) => {
            if (o.type !== 'answer_question') {
                return;
            }
            const binding = Number.isInteger(o.slot) ? bindingFor(doc, o.slot) : null;
            if (!binding || !(Number(binding.questionbankentryid) > 0)) {
                problems.push({text: fill(str.logicnoquestion, objectiveLabel(o, i))});
            }
        });
        return problems;
    };

    const buildContext = (doc) => {
        const graph = isObject(doc.graph) ? doc.graph : {};
        const objectives = list(graph.objectives).filter(isObject);
        const rules = list(graph.rules).filter(isObject);
        const timelimit = Number.isFinite(graph.timelimit) ? graph.timelimit : 0;
        const problems = problemsOf(doc);
        return {
            uid: uid,
            hasproblems: problems.length > 0,
            problems: problems,
            timelimit: Math.round((timelimit / 60) * 100) / 100,
            hidelocked: graph.hide_locked === true,
            heardlocked: graph.rules_while_locked === true,
            quiettake: graph.quiet_take === true,
            hiddengroups: hideableGroups(doc, new Set(list(graph.hidden).map(String)), false),
            hasobjectives: objectives.length > 0,
            objectives: objectives.map((o, i) => objectiveContext(doc, o, i, objectives.length)),
            hasrules: rules.length > 0,
            rules: rules.map((r, i) => ruleContext(doc, r, i, rules.length)),
        };
    };

    // Under each rule's trigger: what must hold for it to run.
    const drawWhens = (words) => {
        const doc = model.getDocument();
        const story = ruleStory(doc, activities());
        const rules = list(doc.graph && doc.graph.rules).filter(isObject);
        container.querySelectorAll('[data-rule-index]').forEach((card) => {
            const index = Number(card.dataset.ruleIndex);
            const box = card.querySelector('[data-region="vrroom-logic-when"]');
            if (!box || !rules[index]) {
                return;
            }
            picker(box, {story: story, allowed: RULE_ATOMS, value: rules[index].when, words: words,
                idprefix: `vrroom-logic-${uid}-r${index}-when`, onChange: (when) => {
                    edit('editorchange_edit', fill(str.logicrule, index + 1), (draft, graph) => {
                        const rule = graph.rules.filter(isObject)[index];
                        if (rule && when) {
                            rule.when = when;
                        } else if (rule) {
                            delete rule.when;
                        }
                    });
                }});
        });
    };

    const render = () => {
        sequence++;
        const mine = sequence;
        const renderpending = new Pending('mod_vrroom/editor_logic:render');
        const active = document.activeElement;
        const focusid = active && container.contains(active) ? active.id : '';
        return Promise.all([Templates.renderForPromise('mod_vrroom/editor_logic', buildContext(model.getDocument())), loadWords()])
            .then(([{html, js}, words]) => {
                if (destroyed || mine !== sequence) {
                    return undefined;
                }
                Templates.replaceNodeContents(container, html, js);
                drawHelp(container);
                drawWhens(words);
                if (focusid) {
                    const target = document.getElementById(focusid);
                    if (target && container.contains(target)) {
                        target.focus({preventScroll: true});
                    }
                }
                return undefined;
            })
            .catch(Notification.exception)
            .then(() => renderpending.resolve());
    };

    // Edits -----------------------------------------------------------------------------------

    const edit = (key, what, mutate) => {
        model.transact(fill(str[key], what), (draft) => {
            mutate(draft, ensureGraph(draft));
        });
    };

    const objectiveName = (index) => {
        const o = objectivesOf(model.getDocument())[index];
        return o ? objectiveLabel(o, index) : fill(str.logicobjective, index + 1);
    };

    const newSlot = (draft) => {
        const slots = usedSlots(draft);
        return (slots.length > 0 ? Math.max(...slots) : 0) + 1;
    };

    const setType = (draft, o, type) => {
        const doc = draft;
        if (o.type === 'answer_question' && type !== 'answer_question' && Number.isInteger(o.slot)) {
            removeSlot(draft, o.slot);
        }
        ['zone', 'scene', 'target', 'targets', 'count', 'steps', 'slot', 'pass_fraction', 'into', 'min_interval', 'meter',
            'threshold', 'scope', 'credit', 'objects', 'zones', 'within', 'people'].forEach((key) => {
            delete o[key];
        });
        o.type = type;
        switch (type) {
            case 'visit_zone':
                o.zone = firstOf(doc, zonesOf);
                break;
            case 'interact':
                o.target = firstOf(doc, interactablesOf);
                break;
            case 'collect':
                o.targets = [];
                o.count = 1;
                break;
            case 'sequence':
                o.steps = [];
                delete o.hints;
                break;
            case 'together': {
                // The first thing of the rooms; the teacher adds the others (at least one thing or zone).
                const first = firstOf(doc, interactablesOf);
                o.objects = first ? [first] : [];
                break;
            }
            case 'meter_reached': {
                const meter = list(doc.graph && doc.graph.meters).find((m) => isObject(m) && list(m.thresholds).length);
                o.meter = meter ? String(meter.id) : '';
                o.threshold = meter ? String(list(meter.thresholds)[0].id) : '';
                break;
            }
            case 'answer_question': {
                const slot = newSlot(draft);
                o.slot = slot;
                draft.bindings.push({slot: slot, questionbankentryid: 0, maxmark: maxmarkFor(o.points)});
                break;
            }
        }
    };

    const selectedValues = (select) => Array.from(select.selectedOptions).map((option) => option.value)
        .filter((value) => value !== '');

    const onObjectiveChange = (field, target, index) => {
        const name = objectiveName(index);
        edit('editorchange_edit', name, (draft, graph) => { // eslint-disable-line complexity
            const o = graph.objectives.filter(isObject)[index];
            if (!o) {
                return;
            }
            const value = target.value;
            switch (field) {
                case 'title':
                    o.title = value.trim();
                    break;
                case 'objectivefield':
                    setField(draft, o, target);
                    break;
                case 'type':
                    if (TYPES.includes(value) && value !== o.type) {
                        setType(draft, o, value);
                    }
                    break;
                case 'zone':
                    o.zone = value;
                    if (Object.prototype.hasOwnProperty.call(o, 'scene')) {
                        o.scene = sceneOfZone(draft, value);
                    }
                    break;
                case 'target':
                    o.target = value;
                    break;
                case 'targets':
                    o.targets = selectedValues(target);
                    o.count = Math.min(Math.max(1, Number.isInteger(o.count) ? o.count : 1),
                        Math.max(1, piecesIn(draft, o.targets)));
                    break;
                case 'count':
                    o.count = Math.max(1, Math.round(numberFrom(value, 1)));
                    break;
                case 'question': {
                    if (!Number.isInteger(o.slot)) {
                        o.slot = newSlot(draft);
                    }
                    const qbeid = Math.max(0, Math.round(numberFrom(value, 0)));
                    let binding = draft.bindings.find((b) => isObject(b) && b.slot === o.slot);
                    if (!binding) {
                        binding = {slot: o.slot, questionbankentryid: 0, maxmark: maxmarkFor(o.points)};
                        draft.bindings.push(binding);
                    }
                    binding.questionbankentryid = qbeid;
                    break;
                }
                case 'passfraction':
                    if (target.checked) {
                        o.pass_fraction = 1; // eslint-disable-line camelcase
                    } else {
                        delete o.pass_fraction;
                    }
                    break;
                case 'step': {
                    const step = Number(target.closest('[data-step-index]').dataset.stepIndex);
                    if (Array.isArray(o.steps) && step >= 0 && step < o.steps.length) {
                        o.steps[step] = value;
                    }
                    break;
                }
                case 'points':
                    o.points = round7(Math.max(0, numberFrom(value, 0)));
                    if (o.type === 'answer_question' && Number.isInteger(o.slot)) {
                        draft.bindings.filter((b) => isObject(b) && b.slot === o.slot).forEach((b) => {
                            b.maxmark = maxmarkFor(o.points);
                        });
                    }
                    break;
                case 'required':
                    o.required = target.checked;
                    break;
                case 'after': {
                    const unlock = isObject(o.unlock) ? o.unlock : {};
                    const after = selectedValues(target);
                    if (after.length > 0) {
                        unlock.after = after;
                    } else {
                        delete unlock.after;
                    }
                    o.unlock = unlock;
                    if (Object.keys(unlock).length === 0) {
                        delete o.unlock;
                    }
                    break;
                }
                case 'score': {
                    const unlock = isObject(o.unlock) ? o.unlock : {};
                    if (value === '') {
                        delete unlock.score_at_least;
                    } else {
                        unlock.score_at_least = round7(Math.max(0, numberFrom(value, 0))); // eslint-disable-line camelcase
                    }
                    o.unlock = unlock;
                    if (Object.keys(unlock).length === 0) {
                        delete o.unlock;
                    }
                    break;
                }
                case 'hinttext':
                case 'hintpenalty': {
                    const hint = Number(target.closest('[data-hint-index]').dataset.hintIndex);
                    const hints = list(o.hints);
                    if (!isObject(hints[hint])) {
                        break;
                    }
                    if (field === 'hinttext') {
                        hints[hint].text = value.trim();
                    } else {
                        hints[hint].penalty = round7(Math.max(0, numberFrom(value, 0)));
                    }
                    break;
                }
            }
        });
    };

    /**
     * A field's value as text, trimmed ('' for a checkbox, which is read by its checked state).
     *
     * @param {HTMLElement} target The field.
     * @returns {string}
     */
    const fieldValue = (target) => (target.dataset.kind === 'checkbox' ? '' : String(target.value).trim());

    /**
     * A task's "For" fields (shared state stage 3): everyone (no roles key) or these roles.
     *
     * @param {Object} draft The document being edited.
     * @param {Object} node The task.
     * @param {string} key The field's key.
     * @param {string} raw The field's value, trimmed.
     * @param {HTMLElement} target The field.
     * @returns {boolean} whether the field was a "For" field
     */
    const setRoleField = (draft, node, key, raw, target) => {
        if (key === 'forroles') {
            // For everyone: no roles key. For these roles: the first role ticked to begin with (an empty list is
            // everyone again).
            const kept = list(node.roles);
            const first = rolesOf(draft.graph).map((r) => String(r.id)).slice(0, 1);
            const chosen = kept.length ? kept : first;
            setTaskRoles(node, raw === 'roles' ? chosen : [], draft.graph);
            return true;
        }
        if (!key.startsWith(FORROLE)) {
            return false;
        }
        const role = key.slice(FORROLE.length);
        const others = list(node.roles).map(String).filter((r) => r !== role);
        setTaskRoles(node, target.checked ? others.concat([role]) : others, draft.graph);
        return true;
    };

    /**
     * Set one property of a trigger, action or task from its field: an empty field removes it (an optional setting
     * left out; a required one the problems list names). A meter changed resets its threshold, and a scale's size
     * comes and goes with "a fixed size".
     *
     * @param {Object} draft The document being edited.
     * @param {Object} node The trigger, action or task.
     * @param {HTMLElement} target The field.
     */
    const setField = (draft, node, target) => { // eslint-disable-line complexity
        const key = target.dataset.key;
        const kind = target.dataset.kind;
        const raw = fieldValue(target);
        if (setRoleField(draft, node, key, raw, target) || setMove(draft, node, key, raw)) {
            return;
        }
        if (key === 'roomscope') {
            // Stored as scope: room, absent for each their own (so an untouched task stays as it was).
            if (target.checked) {
                node.scope = 'room';
            } else {
                delete node.scope;
            }
            return;
        }
        if (kind === 'multiselect') {
            const values = selectedValues(target);
            if (key.startsWith(KEEP)) {
                setKeep(node, key, values);
            } else if (values.length) {
                node[key] = values;
            } else {
                delete node[key];
            }
            return;
        }
        if (kind === 'checkbox') {
            node[key] = target.checked;
            if (key === 'withdraw' && !target.checked) {
                delete node.withdraw;
            }
        } else if (raw === '') {
            delete node[key];
        } else if (kind === 'number') {
            const n = numberWithin(target);
            if (Number.isFinite(n)) {
                // Shown at once: nothing is drawn anew where the number stays what it was.
                target.value = String(n);
                node[key] = n;
            }
        } else {
            node[key] = kind === 'text' ? String(target.value) : raw;
        }
        if (node.on === 'card_done') {
            if (key === 'shuffle') {
                // Another order has other cards.
                delete node.card;
                delete node.place;
            } else if (key === 'place' && /^[0-9]+$/.test(raw)) {
                node.place = Number(raw);
            }
        }
        if (key === 'into' && raw === '' && node.type === 'collect') {
            // A room count needs a zone to count deliveries into: without one the task is each student's own again.
            delete node.scope;
        }
        if (key === 'meter' && Object.hasOwn(node, 'threshold')) {
            const meter = list(draft.graph && draft.graph.meters).find((m) => isObject(m) && String(m.id) === raw);
            const first = meter ? list(meter.thresholds).find(isObject) : null;
            node.threshold = first ? String(first.id) : '';
        }
        if (node.do === 'teleport' && key === 'character' && !(node.character && isSpecialPlace(node.target))
            && !scenesOf(draft).flatMap((scene) => standsOf(draft, scene, node.character))
                .some((stand) => stand.value === node.target)) {
            // Somebody else is moved: to the first place that is one for them.
            node.target = firstOf(draft, (scene) => standsOf(draft, scene, node.character));
        }
        if (node.do === 'ride' && key === 'object') {
            // Another ride has stops of its own.
            node.stop = (rideStops(draft, raw)[0] || {value: ''}).value;
        }
        if (node.do === 'turn' && key === 'once') {
            // Played once it stands at its end, with less movement too.
            delete node.still;
            if (!node.once) {
                delete node.once;
            }
        }
        if (node.do === 'turn' && key === 'clip') {
            // An animation instead of a part, or a part again: each has a speed of its own kind.
            if (node.clip) {
                delete node.part;
                delete node.axis;
            } else {
                delete node.once;
                delete node.still;
            }
            node.speed = node.clip ? 1 : 30;
        }
        if (node.do === 'scale' && key === 'meter') {
            if (raw === '') {
                node.value = 1;
            } else {
                delete node.value;
            }
        }
    };

    const onRuleChange = (field, target, index) => {
        edit('editorchange_edit', fill(str.logicrule, index + 1), (draft, graph) => { // eslint-disable-line complexity
            const rule = graph.rules.filter(isObject)[index];
            if (!rule) {
                return;
            }
            const value = target.value;
            const on = isObject(rule.on) ? rule.on : {};
            rule.on = on;
            switch (field) {
                case 'trigger':
                    if (!TRIGGERS.includes(value)) {
                        break;
                    }
                    rule.on = {on: value};
                    if (value === 'objective_completed' || value === 'objective_unlocked') {
                        const first = graph.objectives.find((o) => isObject(o) && typeof o.id === 'string');
                        rule.on.objective = first ? first.id : '';
                    } else if (value === 'meter') {
                        const meter = list(graph.meters).find((m) => isObject(m) && list(m.thresholds).length);
                        rule.on.meter = meter ? String(meter.id) : '';
                        rule.on.threshold = meter ? String(list(meter.thresholds)[0].id) : '';
                        rule.once = false;
                    } else if (value === 'together') {
                        const first = firstOf(draft, interactablesOf);
                        rule.on.objects = first ? [first] : [];
                        rule.once = false;
                    } else if (value === 'carried_into') {
                        rule.on.object = firstOf(draft, thingsOf);
                        rule.on.zone = firstOf(draft, zonesOf);
                        rule.once = false;
                    } else if (value === 'laid_wrong') {
                        rule.once = false;
                    } else if (value === 'card_done') {
                        const first = shufflesIn(graph)[0];
                        rule.on.shuffle = first ? String(first.id) : '';
                        rule.once = false;
                    } else if (value === 'time_reached') {
                        // Story editor: the first time of the room clock (none yet: chosen once the clock has one).
                        const time = clockTimesOf(draft)[0];
                        if (time) {
                            rule.on.time = time;
                        }
                    } else if (value === 'showed_item') {
                        // Carry and show: stored as the event it is; the first item of the rooms, if any.
                        rule.on = {on: 'event', verb: 'showed', type: 'item'};
                        const item = firstOf(draft, itemsOfScene);
                        if (item) {
                            rule.on.id = item;
                        }
                    }
                    break;
                case 'triggerobjective':
                    on.objective = value;
                    if (Array.isArray(on.and)) {
                        on.and = on.and.filter((id) => id !== value);
                        if (!on.and.length) {
                            delete on.and;
                        }
                    }
                    break;
                case 'verb':
                    if (value === '') {
                        delete on.verb;
                    } else {
                        on.verb = value;
                    }
                    break;
                case 'kind':
                    delete on.id;
                    if (value === '') {
                        delete on.type;
                    } else {
                        on.type = value;
                    }
                    break;
                case 'eventid':
                    if (value === '') {
                        delete on.id;
                    } else {
                        on.id = value;
                    }
                    break;
                case 'once':
                    rule.once = target.checked;
                    break;
                case 'triggerfield':
                    setField(draft, on, target);
                    break;
                case 'actionfield': {
                    const a = Number(target.closest('[data-action-index]').dataset.actionIndex);
                    const action = list(rule.actions)[a];
                    if (isObject(action)) {
                        const was = action[target.dataset.key];
                        setField(draft, action, target);
                        settleWalk(draft, action, target.dataset.key, was);
                    }
                    break;
                }
                case 'do':
                case 'actiontarget': {
                    const a = Number(target.closest('[data-action-index]').dataset.actionIndex);
                    const actions = list(rule.actions);
                    if (a < 0 || a >= actions.length) {
                        break;
                    }
                    if (field === 'do') {
                        actions[a] = newAction(draft, value);
                        break;
                    }
                    const action = isObject(actions[a]) ? actions[a] : {};
                    if (action.do === 'unlock') {
                        action.objective = value;
                    } else if (action.do === 'open_question') {
                        action.slot = Math.round(numberFrom(value, 0));
                    } else {
                        const was = action.target;
                        action.target = value;
                        keepDone(draft, action);
                        settleWalk(draft, action, 'target', was);
                    }
                    actions[a] = action;
                    break;
                }
            }
        });
    };

    /**
     * A new mechanics action's settings: the first meter, thing, object or media of the rooms.
     *
     * @param {Object} doc The document.
     * @param {string} what Its do.
     * @returns {Object}
     */
    const newMechanicsAction = (doc, what) => { // eslint-disable-line complexity
        const meter = metersOf(doc)[0];
        const meterid = meter ? String(meter.id) : '';
        switch (what) {
            case 'meter_add':
                return {meter: meterid, amount: 10};
            case 'meter_set':
                return {meter: meterid, value: Number.isFinite(meter && meter.start) ? meter.start : 0};
            case 'meter_decay':
                return {meter: meterid, rate: 0};
            case 'fail_attempt':
                return {reason: ''};
            case 'remove_object':
                return {object: 'carried'};
            case 'scale':
                return meterid ? {object: firstOf(doc, lookablesOf), meter: meterid}
                    : {object: firstOf(doc, lookablesOf), value: 1};
            case 'light':
                return {object: firstOf(doc, lookablesOf), meter: meterid, color: '#ffa040'};
            case 'turn':
                return {object: firstOf(doc, lookablesOf), speed: 30};
            case 'move':
                return {...moveOf(doc, firstOf(doc, movablesOf)), over: 3};
            case 'strike':
                return {target: firstOf(doc, strikeOptions)};
            case 'draw':
                return {target: firstOf(doc, strikeOptions), on: true, next: true};
            case 'ride': {
                const object = firstOf(doc, ridesOf);
                return {object: object, stop: (rideStops(doc, object)[0] || {value: ''}).value};
            }
            case 'say':
                return {text: ''};
            case 'weather':
                return {to: 'clear'};
            case 'dark':
                return {level: 1, fade: 2};
            case 'sound':
                return {media: firstOf(doc, mediaOf), loop: false};
            case 'give':
            case 'take':
            case 'show_item':
                // Carry and show: the first item of the rooms (none: the problems list says so).
                return {item: firstOf(doc, itemsOfScene)};
        }
        return {};
    };

    // A rule that hides a task leaves one that is done in the student's list.
    const keepDone = (doc, action) => {
        if (action.do === 'hide' && objectivesOf(doc).some((o) => String(o.id) === action.target)
                && !scenesOf(doc).flatMap(hideablesOf).some((t) => t.value === action.target)) {
            action.keepdone = true;
        } else {
            delete action.keepdone;
        }
        if (!optionalTask(doc, action)) {
            delete action.withdraw;
        }
    };

    const newAction = (doc, what) => {
        const action = {'do': ACTIONS.includes(what) ? what : 'show'};
        switch (action.do) {
            case 'show':
            case 'hide':
                action.target = firstOf(doc, hideablesOf);
                break;
            case 'teleport':
            case 'start_again':
                action.target = firstOf(doc, spawnsOf);
                break;
            case 'play_media':
                action.target = firstOf(doc, mediaOf);
                break;
            case 'unlock': {
                const first = list(doc.graph && doc.graph.objectives).find((o) => isObject(o) && typeof o.id === 'string');
                action.objective = first ? first.id : '';
                break;
            }
            case 'open_question': {
                const first = list(doc.graph && doc.graph.objectives)
                    .find((o) => isObject(o) && o.type === 'answer_question' && Number.isInteger(o.slot));
                action.slot = first ? first.slot : 0;
                break;
            }
            default:
                Object.assign(action, newMechanicsAction(doc, action.do));
        }
        return action;
    };

    const onChange = (e) => {
        const target = e.target;
        const field = target && target.dataset ? target.dataset.field : null;
        if (!field) {
            return;
        }
        const objectivecard = target.closest('[data-objective-index]');
        const rulecard = target.closest('[data-rule-index]');
        if (objectivecard) {
            onObjectiveChange(field, target, Number(objectivecard.dataset.objectiveIndex));
            return;
        }
        if (rulecard) {
            onRuleChange(field, target, Number(rulecard.dataset.ruleIndex));
            return;
        }
        if (field === 'timelimit') {
            const minutes = Math.min(MAX_TIMELIMIT_MINUTES, Math.max(0, numberFrom(target.value, 0)));
            edit('editorchange_edit', str.logicsettings, (draft, graph) => {
                const seconds = Math.round(minutes * 60);
                if (seconds > 0) {
                    graph.timelimit = seconds;
                } else {
                    delete graph.timelimit;
                }
            });
        } else if (Object.hasOwn(SWITCHES, field)) {
            edit('editorchange_edit', str.logicsettings, (draft, graph) => {
                if (target.checked) {
                    graph[SWITCHES[field]] = true;
                } else {
                    delete graph[SWITCHES[field]];
                }
            });
        } else if (field === 'hidden') {
            const hidden = selectedValues(target);
            edit('editorchange_edit', str.logicsettings, (draft, graph) => {
                graph.hidden = hidden;
            });
        }
    };

    const move = (items, index, delta) => {
        const other = index + delta;
        if (index < 0 || other < 0 || index >= items.length || other >= items.length) {
            return;
        }
        const item = items[index];
        items[index] = items[other];
        items[other] = item;
    };

    const onObjectiveClick = (action, index, button) => {
        const name = objectiveName(index);
        switch (action) {
            case 'vrroom-logic-objective-up':
            case 'vrroom-logic-objective-down':
                edit('editorchange_edit', name, (draft, graph) => {
                    graph.objectives = graph.objectives.filter(isObject);
                    move(graph.objectives, index, action === 'vrroom-logic-objective-up' ? -1 : 1);
                });
                break;
            case 'vrroom-logic-remove-objective':
                edit('editorchange_delete', name, (draft, graph) => {
                    graph.objectives = graph.objectives.filter(isObject);
                    const o = graph.objectives[index];
                    if (!o) {
                        return;
                    }
                    graph.objectives.splice(index, 1);
                    if (o.type === 'answer_question' && Number.isInteger(o.slot)) {
                        removeSlot(draft, o.slot);
                    }
                    if (typeof o.id === 'string') {
                        removeObjectiveRefs(graph, o.id, new Set(scenesOf(draft).flatMap(hideablesOf).map((t) => t.value)));
                        // No stop of a tour waits for it any more.
                        forgetTask(draft.scenes, o.id);
                    }
                });
                break;
            case 'vrroom-logic-add-hint':
                edit('editorchange_edit', name, (draft, graph) => {
                    const o = graph.objectives.filter(isObject)[index];
                    if (!o || o.type === 'sequence') {
                        return;
                    }
                    o.hints = list(o.hints);
                    if (o.hints.length < maxhints) {
                        o.hints.push({id: model.newId('hn'), text: '', penalty: 0});
                    }
                });
                break;
            case 'vrroom-logic-remove-hint': {
                const hint = Number(button.closest('[data-hint-index]').dataset.hintIndex);
                edit('editorchange_edit', name, (draft, graph) => {
                    const o = graph.objectives.filter(isObject)[index];
                    if (!o || !Array.isArray(o.hints)) {
                        return;
                    }
                    const removed = o.hints.splice(hint, 1)[0];
                    if (o.hints.length === 0) {
                        delete o.hints;
                    }
                    // A rule waiting for that hint would never fire again.
                    if (isObject(removed) && typeof removed.id === 'string') {
                        graph.rules.forEach((rule) => {
                            if (isObject(rule) && isObject(rule.on) && rule.on.type === 'hint' && rule.on.id === removed.id) {
                                delete rule.on.id;
                            }
                        });
                    }
                });
                break;
            }
            case 'vrroom-logic-add-step':
                edit('editorchange_edit', name, (draft, graph) => {
                    const o = graph.objectives.filter(isObject)[index];
                    if (!o || o.type !== 'sequence') {
                        return;
                    }
                    o.steps = list(o.steps);
                    const candidate = graph.objectives.find((other) => isObject(other) && other.type !== 'sequence'
                        && other.id !== o.id && !o.steps.includes(other.id));
                    if (candidate) {
                        o.steps.push(candidate.id);
                    }
                });
                break;
            case 'vrroom-logic-remove-step': {
                const step = Number(button.closest('[data-step-index]').dataset.stepIndex);
                edit('editorchange_edit', name, (draft, graph) => {
                    const o = graph.objectives.filter(isObject)[index];
                    if (o && Array.isArray(o.steps)) {
                        o.steps.splice(step, 1);
                    }
                });
                break;
            }
        }
    };

    const onRuleClick = (action, index, button) => {
        const name = fill(str.logicrule, index + 1);
        switch (action) {
            case 'vrroom-logic-rule-up':
            case 'vrroom-logic-rule-down':
                edit('editorchange_edit', name, (draft, graph) => {
                    graph.rules = graph.rules.filter(isObject);
                    move(graph.rules, index, action === 'vrroom-logic-rule-up' ? -1 : 1);
                });
                break;
            case 'vrroom-logic-remove-rule':
                edit('editorchange_delete', name, (draft, graph) => {
                    graph.rules = graph.rules.filter(isObject);
                    graph.rules.splice(index, 1);
                });
                break;
            case 'vrroom-logic-add-action':
                edit('editorchange_edit', name, (draft, graph) => {
                    const rule = graph.rules.filter(isObject)[index];
                    if (rule) {
                        rule.actions = list(rule.actions);
                        rule.actions.push(newAction(draft, 'show'));
                    }
                });
                break;
            case 'vrroom-logic-remove-action': {
                const a = Number(button.closest('[data-action-index]').dataset.actionIndex);
                edit('editorchange_edit', name, (draft, graph) => {
                    const rule = graph.rules.filter(isObject)[index];
                    if (rule && Array.isArray(rule.actions)) {
                        rule.actions.splice(a, 1);
                    }
                });
                break;
            }
        }
    };

    const onClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || !container.contains(button) || button.disabled) {
            return;
        }
        const action = button.dataset.action;
        if (!action.startsWith('vrroom-logic-')) {
            return;
        }
        e.preventDefault();
        const objectivecard = button.closest('[data-objective-index]');
        const rulecard = button.closest('[data-rule-index]');
        if (objectivecard) {
            onObjectiveClick(action, Number(objectivecard.dataset.objectiveIndex), button);
        } else if (rulecard) {
            onRuleClick(action, Number(rulecard.dataset.ruleIndex), button);
        } else if (action === 'vrroom-logic-add-objective') {
            const number = objectivesOf(model.getDocument()).length + 1;
            const title = fill(str.logicobjective, number);
            edit('editorchange_add', title, (draft, graph) => {
                graph.objectives.push({
                    id: model.newId('o'),
                    type: 'visit_zone',
                    title: title,
                    zone: firstOf(draft, zonesOf),
                    points: 1,
                    required: true,
                });
            });
        } else if (action === 'vrroom-logic-add-rule') {
            const number = list(model.getDocument().graph && model.getDocument().graph.rules).length + 1;
            edit('editorchange_add', fill(str.logicrule, number), (draft, graph) => {
                graph.rules.push({id: model.newId('r'), on: {on: 'start'}, once: true, actions: [newAction(draft, 'show')]});
            });
        }
    };

    container.addEventListener('change', onChange);
    container.addEventListener('click', onClick);
    const unsubscribe = model.on('change', () => {
        if (!destroyed) {
            render();
        }
    });

    return render().then(() => {
        pending.resolve();
        return {
            refresh: render,
            destroy: () => {
                destroyed = true;
                unsubscribe();
                container.removeEventListener('change', onChange);
                container.removeEventListener('click', onClick);
                container.replaceChildren();
            },
        };
    });
};

/**
 * Load the strings, render the panel and wire its events.
 *
 * @param {HTMLElement} container The data-region="vrroom-editor-logic" element.
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @param {Object} context {questions: [{id, label, available}], presets, info}
 * @returns {Promise<Object>} {refresh(), destroy()}
 */
const setup = (container, model, context) => {
    const questions = list(context && context.questions);
    const info = (context && context.info) || {};
    const maxhints = Math.min(MAX_HINTS, Number(info.maxhints) || MAX_HINTS);
    const uid = String(info.cmid || 'editor');

    const keys = [
        ...TYPES.map((t) => `logictype_${t}`),
        ...TRIGGERS.map((t) => `logictrigger_${t}`),
        ...ACTIONS.map((a) => `logicaction_${a}`),
        ...FIELD_STRINGS,
        ...EVENT_VERBS.map((v) => `verb_${v}`),
        ...EVENT_TYPES.map((t) => `objecttype_${t}`),
        'logicanything', 'logicnone', 'logicobjective', 'logicrule', 'logichint', 'logicsettings',
        'logicinvalid', 'logicnoquestion', 'editorchange_add', 'editorchange_delete', 'editorchange_edit',
        'logicroom', 'logicslotoption', 'editorgoaln',
        // The task graph check's problems (graph.js validate()), shown in words by problemsOf().
        ...PROBLEM_KEYS, ...WORD_KEYS,
    ];
    const pending = new Pending('mod_vrroom/editor_logic:init');

    return getStrings(keys.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        const str = {};
        keys.forEach((key, i) => {
            str[key] = values[i];
        });
        return build(container, model, str, {questions: questions, maxhints: maxhints, uid: uid, pending: pending,
            exhibits: () => info.exhibits, activities: () => info.activities, presets: () => (context && context.presets) || {}});
    }).catch((error) => {
        pending.resolve();
        Notification.exception(error);
        throw error;
    });
};

/**
 * Create the logic editor in a container.
 *
 * The panel appears once its strings are loaded; refresh() before that waits for it.
 *
 * @param {HTMLElement} container The data-region="vrroom-editor-logic" element.
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @param {Object} context {questions: [{id, label, available}], presets, info}
 * @returns {Object} {refresh() → Promise, destroy(), ready: Promise}
 */
export const init = (container, model, context) => {
    let handle = null;
    let destroyed = false;
    const ready = setup(container, model, context).then((created) => {
        if (destroyed) {
            created.destroy();
            return null;
        }
        handle = created;
        return created;
    }).catch(() => null);
    return {
        refresh: () => (handle ? handle.refresh() : ready.then(() => undefined)),
        destroy: () => {
            destroyed = true;
            if (handle) {
                handle.destroy();
                handle = null;
            }
        },
        ready: ready,
    };
};
