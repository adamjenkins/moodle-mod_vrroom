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
 * Client evaluator and validator for vrroom-graph/1 task graphs.
 *
 * Twin of \mod_vrroom\local\graph\evaluator and \mod_vrroom\local\graph\graph_validator (PHP):
 * same semantics (contract §4.4.1, normative), same validation messages in the same order. validate() returns
 * problems {key, a}: key is a lang string id of mod_vrroom, the one the PHP twin passes to get_string() for the same
 * message, and a its value; vrroomruntime_builtin/problems renders them (text(), fill()) in the same words.
 * The golden fixtures in mod/vrroom/tests/fixtures/graph are run against both; any change here
 * must be made there too.
 *
 * It imports only conditions.js and shuffles.js, which have no imports, so that both grunt (AMD build) and node --test load it.
 *
 * A rule's when (a condition, conditions.js) is looked at the moment its trigger comes, before its once: a rule whose
 * when does not hold then has not run, and may run at a later trigger. All the rules of one trigger see the same moment.
 *
 * @module     vrroomruntime_builtin/graph
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {holds, ofRule, roundsOf} from 'vrroomruntime_builtin/conditions';
import {Shuffles, shufflesOf, variants, cardRefs, MAX_SHUFFLES, MAX_CARDS, MAX_KEYS, MAX_WORDS, MAX_REFS, KEY, THING}
    from 'vrroomruntime_builtin/shuffles';

/** Event statuses. */
export const STATUS = Object.freeze({
    APPLIED: 'applied',
    IGNORED: 'ignored',
    LOCKED: 'locked',
    REFUSED: 'refused',
});

/** @var {number} Seconds before the same piece's next delivery into the same zone counts, unless a trigger says. */
export const DEFAULT_MIN_INTERVAL = 5;

/** @var {number} A meter with max_rate rises at most max_rate times this many seconds at once (its bucket). */
export const METER_WINDOW = 10;

/** Objective statuses. */
export const OBJECTIVE = Object.freeze({
    LOCKED: 'locked',
    AVAILABLE: 'available',
    COMPLETED: 'completed',
});

/**
 * @var {string} The verb of a teacher preview's own events (previewstate.js): {verb, type: 'meter', id, fraction: the
 * value} sets a meter, {verb, type: 'objective', id} marks a task done. Only a preview session makes them and keeps
 * them in the page (it sends no statements); the server never sees one (the xAPI handler takes client verbs only), so
 * the PHP evaluator has no twin of this.
 */
export const PREVIEW_VERB = 'previewed';

/** Most rule triggers processed for one event; the rest are dropped. */
export const TRIGGER_CAP = 100;

/**
 * @var {number} Most steps the clock may take in one evaluation (a threshold passed as time runs is one, and so is every
 *     action its rules run); what the clock's rules leave in memory is bounded with it. One stretch, from an event to the
 *     next, takes at most MAX_STRETCH_STEPS of them (MAX_ABSENCE_STEPS when it is long), or a quarter of what is left, step by
 *     step; the rest of its repeats are made up for at once (Run.lookForRepeat()). The PHP evaluator has the same number.
 */
export const MAX_CLOCK_STEPS = 300000;

/**
 * @var {number} Most of them a stretch of up to LONG_STRETCH seconds may take step by step (fewer when it is over a quarter of
 *     what is left): enough for a timer of one second to ring all the while somebody sits and listens.
 */
export const MAX_STRETCH_STEPS = 30000;

/** @var {number} Seconds: a longer stretch is an absence. */
export const LONG_STRETCH = 7200;

/** @var {number} Most steps an absence may take, so that a visit every day for months leaves enough for the visits. */
export const MAX_ABSENCE_STEPS = 1000;

/** @var {number} Thresholds passed after that share in which a stretch's repeat is looked for, before it settles. */
export const MAX_LOOKS = 300;

/** @var {number} How long (s) after the student's last event a meter that waits for them still runs (evaluator::AWAY_AFTER). */
export const AWAY_AFTER = 900;

/** @var {number} What two meter values may differ by and still be the same (values are kept to 7 decimals). */
const SAME_VALUE = 2e-7;

/** @var {number} The smallest repeat, in seconds, and what two repeats may differ by and still be the same. */
const SAME_TIME = 1e-6;

/** @var {number} Most a meter may lose a second (graph_validator::MAX_DECAY). */
export const MAX_DECAY = 1000;

/** @var {number} Fewest seconds a rule that sets its own meter back up must take to come round (graph_validator::MIN_REPEAT). */
export const MIN_REPEAT = 1;

const SCHEMA = 'vrroom-graph/1';
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// Where a teleport may send a person besides a place: to the visitor's side, and home (companion.js).
const isAlong = (value) => value === '@visitor' || value === '@home';
const OBJECTIVE_TYPES = ['visit_zone', 'interact', 'answer_question', 'collect', 'sequence', 'meter_reached', 'together'];
const TRIGGERS = ['start', 'event', 'objective_completed', 'objective_unlocked', 'all_required_completed', 'meter', 'carried_into',
    'laid_wrong', 'time_reached', 'together', 'card_done'];
/** @var {RegExp} The name of a time on a scene's room clock (time_reached; scene_validator WORD). */
const TIME_NAME_PATTERN = /^[a-z][a-z0-9_]{0,23}$/;
const ACTIONS = ['show', 'hide', 'unlock', 'finish', 'teleport', 'play_media', 'open_question', 'meter_add', 'meter_set',
    'meter_decay', 'fail_attempt', 'remove_object', 'scale', 'light', 'say', 'sound', 'end_attempt', 'give', 'take',
    'weather', 'turn', 'move', 'ride', 'show_item', 'strike', 'draw', 'dark', 'start_again'];
/** What the rules hear while its task is still locked, with rules_while_locked (evaluator HEARD_LOCKED). */
const HEARD_LOCKED = ['interacted', 'entered', 'took', 'carried'];
/** What a start_again may keep: each 'all' or a list of ids (graph_validator KEEPS). */
const KEEPS = ['items', 'tasks'];
/** @var {RegExp} An item's id (conditions.php ITEM_PATTERN): a scene's items, give, take and the has condition. */
const ITEM_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
/**
 * Whether something is an item's id.
 *
 * @param {*} id
 * @returns {boolean}
 */
const isItemId = (id) => typeof id === 'string' && ITEM_PATTERN.test(id);
const METER_SHOWN = ['none', 'bar', 'number'];
const METER_SCOPES = ['personal', 'room', 'shared'];
// What a meter does while its student is away (graph_validator METER_AWAY).
const METER_AWAY = ['run', 'wait'];
// Of all the worlds of an activity (common_meters.php): the same meter, or one for what they give together.
const METER_COMMON = ['same', 'sum'];
/** Whose a collect or meter_reached task is in a live room (graph_validator OBJECTIVE_SCOPES). */
const OBJECTIVE_SCOPES = ['personal', 'room'];
/** Who earns a room task (graph_validator OBJECTIVE_CREDITS). */
const OBJECTIVE_CREDITS = ['contributed', 'present'];

/** @var {number} Most meters in a graph. */
export const MAX_METERS = 8;

/** @var {number} Most thresholds on one meter. */
export const MAX_THRESHOLDS = 8;

/** @var {number} Longest reason a fail_attempt gives, in Unicode code points. */
export const MAX_FAIL_REASON = 255;

/** @var {number} Longest label of a carried_into rule's list-view button, in Unicode code points. */
export const MAX_CARRY_LABEL = 100;

/** @var {number} Longest text a say effect speaks, in Unicode code points. */
export const MAX_SAY = 500;

/** @var {number} Largest fixed size a scale effect gives (times the object's own). */
export const MAX_SCALE = 100;

/** @var {string} A light effect's colour when it names none: firelight. */
export const DEFAULT_LIGHT_COLOR = '#ffa040';

/** @var {string[]} What a weather action may turn the weather to (graph_validator::WEATHER_TO). */
export const WEATHER_TO = ['clear', 'rain', 'snow', 'autumn', 'winter', 'spring', 'summer', 'storm', 'mist', 'sand',
    'ash'];

/** @var {number} Longest fade of a weather action, in seconds (graph_validator::MAX_WEATHER_FADE). */
export const MAX_WEATHER_FADE = 120;

/** @var {number} Longest the page keeps an action back, in seconds (graph_validator::MAX_DELAY). */
export const MAX_DELAY = 30;

/** @var {number} Longest a person takes to come or go (a thing does so at once), in seconds (graph_validator::MAX_FADE). */
export const MAX_FADE = 10;

/** @var {string[]} The actions the page can keep back for some seconds (graph_validator::DELAYED). */
export const DELAYED = ['show', 'hide', 'give', 'take', 'teleport', 'play_media', 'open_question', 'say', 'sound', 'light',
    'scale', 'turn', 'move', 'ride', 'show_item', 'strike', 'draw'];

/** @var {number} Fastest a turn action turns a thing, in turns a minute: one bright mark never flickers. */
export const MAX_TURN_SPEED = 120;

/** @var {number} Fastest a turn action plays a model's own animation, times its own pace. */
export const MAX_CLIP_SPEED = 10;

/** @var {number} Longest a turning thing takes to reach its speed, in seconds (graph_validator::MAX_TURN_TIME). */
export const MAX_TURN_TIME = 10;

/** @var {number} Most other tasks a rule waits for besides its own (graph_validator::MAX_AND). */
export const MAX_AND = 7;

/** @var {number} Latest moment an animation stands at for whoever wants less movement, in seconds (graph_validator::MAX_STILL). */
export const MAX_STILL = 600;

/** @var {number} Longest name of a model's part or animation, in Unicode code points. */
export const MAX_PART = 100;

/** @var {string[]} The axes a thing turns about: the part's own. */
export const TURN_AXES = ['x', 'y', 'z'];

/** @var {number} Longest a thing takes to its place, in seconds (graph_validator::MAX_MOVE_TIME). */
export const MAX_MOVE_TIME = 60;

/** @var {number} Longest a scale action takes to reach its size, in seconds (graph_validator::MAX_SCALE_TIME). */
export const MAX_SCALE_TIME = 10;

/** @var {RegExp} A thing that can be carried: an id, or one piece of a set, <id>#<n> (physics.set). */
const PIECE_PATTERN = /^[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,4})?$/;

/** @var {number} Longest min_interval of a delivery, in seconds. */
export const MAX_MIN_INTERVAL = 3600;
const VERBS = ['launched', 'initialized', 'terminated', 'entered', 'exited', 'interacted', 'answered',
    'completed', 'passed', 'failed', 'requested', 'reset', 'took', 'carried', 'showed'];
const OBJECT_TYPES = ['activity', 'scene', 'zone', 'object', 'question', 'objective', 'hint', 'rule', 'item'];
const DIGITS_PATTERN = /^[0-9]+$/;

/** Longest time limit in seconds (seven days). */
export const MAX_TIMELIMIT = 604800;

/** Most hints on one objective. */
export const MAX_HINTS = 5;

/** Longest hint text, in Unicode code points. */
export const MAX_HINT_TEXT = 1000;

/**
 * @var {string[]} Every problem key validate() can return: mod_vrroom lang string ids, the PHP graph_validator's,
 * sorted. The editor prefetches them, so a problem is never shown as its id while strings load.
 */
export const PROBLEM_KEYS = Object.freeze([
    'graphcheck_againshared', 'graphcheck_againstart',
    'graphcheck_alldigits', 'graphcheck_andtasks', 'graphcheck_awayown', 'graphcheck_axis', 'graphcheck_carriedtrigger',
    'graphcheck_colour',
    'graphcheck_counttargets', 'graphcheck_cycle', 'graphcheck_distinctids', 'graphcheck_duphint',
    'graphcheck_dupmeter', 'graphcheck_dupobjective', 'graphcheck_duprule', 'graphcheck_dupslot',
    'graphcheck_dupthreshold', 'graphcheck_frommintomax', 'graphcheck_hidden', 'graphcheck_hints',
    'graphcheck_hintssequence', 'graphcheck_idarray', 'graphcheck_integernonneg', 'graphcheck_integerpositive',
    'graphcheck_itemid', 'graphcheck_keep', 'graphcheck_meterorvalue', 'graphcheck_meterroom', 'graphcheck_meters',
    'graphcheck_minmax',
    'graphcheck_movewhere', 'graphcheck_needsclip', 'graphcheck_nonemptyarray', 'graphcheck_notbool', 'graphcheck_notid',
    'graphcheck_notnegative',
    'graphcheck_notobject', 'graphcheck_notspot', 'graphcheck_notstring', 'graphcheck_notunique', 'graphcheck_number',
    'graphcheck_numberfromzero', 'graphcheck_numberornull', 'graphcheck_numberpositive', 'graphcheck_objectives',
    'graphcheck_partorclip', 'graphcheck_passfraction', 'graphcheck_passfractiononly', 'graphcheck_repeat',
    'graphcheck_rolecostume',
    'graphcheck_roles', 'graphcheck_rolesalone', 'graphcheck_rolespot', 'graphcheck_roomneedsinto',
    'graphcheck_rules', 'graphcheck_saidto', 'graphcheck_scalevalue', 'graphcheck_schema', 'graphcheck_shufflecard',
    'graphcheck_shufflecards', 'graphcheck_shuffleeach', 'graphcheck_shufflekey', 'graphcheck_shuffleplace',
    'graphcheck_shuffleref', 'graphcheck_shufflerefs', 'graphcheck_shuffles', 'graphcheck_shufflesame', 'graphcheck_shufflestep',
    'graphcheck_shuffletake', 'graphcheck_shuffletask', 'graphcheck_slotnoquestion',
    'graphcheck_stepsself', 'graphcheck_stepssequence', 'graphcheck_taskroles', 'graphcheck_text',
    'graphcheck_textlength', 'graphcheck_thresholds', 'graphcheck_timelimit', 'graphcheck_timename',
    'graphcheck_togetherpeople', 'graphcheck_togetherwhat', 'graphcheck_togetherwithin', 'graphcheck_turnspeed',
    'graphcheck_unknown', 'graphcheck_unknownaction', 'graphcheck_unknownmeter', 'graphcheck_unknownobjective',
    'graphcheck_unknownshuffle', 'graphcheck_unknownthreshold', 'graphcheck_unknowntrigger', 'graphcheck_updown',
    'graphcheck_vector', 'graphcheck_weatherfade',
    'graphcheck_weatherto',
]);

/**
 * Round half-up to 7 decimal places (PHP: round($x, 7)).
 *
 * @param {number} value
 * @returns {number}
 */
export const round7 = (value) => Math.round(value * 1e7) / 1e7;

/**
 * Round half-up to 5 decimal places (PHP: round($x, 5)).
 *
 * @param {number} value
 * @returns {number}
 */
export const round5 = (value) => Math.round(value * 1e5) / 1e5;

/**
 * Whether a value is a JSON number.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isNum = (value) => typeof value === 'number';

/**
 * Whether a value is a plain (non-array, non-null) object.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Values of an array if it is one, else an empty list.
 *
 * @param {*} value
 * @returns {Array}
 */
const asList = (value) => (Array.isArray(value) ? value.slice() : []);

/**
 * String form of a scalar id (null and non-scalars become '').
 *
 * @param {*} value
 * @returns {string}
 */
const str = (value) => {
    if (typeof value === 'string') {
        return value;
    }
    if (typeof value === 'number') {
        return String(value);
    }
    return '';
};

/**
 * String form of a question slot number (truncated to an integer); '' when not a number.
 *
 * @param {*} slot
 * @returns {string}
 */
const slotString = (slot) => (isNum(slot) ? String(Math.trunc(slot)) : '');

/**
 * Normalise one event to {verb, type, id, scene, fraction} with string ids.
 *
 * @param {Object} event raw event
 * @returns {Object}
 */
const normaliseEvent = (event) => {
    const e = isObject(event) ? event : {};
    const scene = e.scene === undefined ? null : e.scene;
    return {
        verb: str(e.verb),
        type: str(e.type),
        id: str(e.id),
        scene: scene === null ? null : str(scene),
        fraction: isNum(e.fraction) ? e.fraction : null,
        t: isNum(e.t) ? e.t : null,
        related: str(e.related),
    };
};

/**
 * The group a piece belongs to: "wood" for "wood#3", the id itself otherwise.
 *
 * @param {string} piece
 * @returns {string}
 */
const groupOf = (piece) => {
    const hash = piece.indexOf('#');
    return hash === -1 ? piece : piece.slice(0, hash);
};

/**
 * Whether a trigger's field is given.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isGiven = (value) => value !== undefined && value !== null;

/**
 * Whether a laid_wrong rule's thing and zone, where it names them, are the ones of a thing laid wrong.
 *
 * @param {Object} on the rule's trigger
 * @param {Object} trigger the queued trigger (piece, zone)
 * @returns {boolean}
 */
const namesWrong = (on, trigger) => (!isGiven(on.zone) || str(on.zone) === trigger.zone)
    && (!isGiven(on.object) || [trigger.piece, groupOf(trigger.piece)].includes(str(on.object)));

/**
 * Whether a zone is the wrong goal for a piece: it is the goal of other things, and the piece has one elsewhere. A piece
 * without a goal, and a zone that is nobody's, are never wrong.
 *
 * @param {Map<string, Set<string>>} goals zone => the things and pieces that belong there
 * @param {string} piece
 * @param {string} zone
 * @returns {boolean}
 */
const isWrongGoal = (goals, piece, zone) => {
    const owns = (things) => things.has(piece) || things.has(groupOf(piece));
    return goals.has(zone) && !owns(goals.get(zone)) && Array.from(goals.values()).some(owns);
};

/**
 * Whether an event counts for a collect task: a target touched, or (with into) one of them carried into its zone.
 *
 * @param {Object} objective normalised collect objective
 * @param {Object} event normalised event
 * @returns {boolean}
 */
const collectMatches = (objective, event) => {
    if (objective.into === '') {
        return event.verb === 'interacted' && event.type === 'object' && objective.targets.includes(event.id);
    }
    return event.verb === 'carried' && event.type === 'zone' && event.id === objective.into && event.related !== ''
        && (objective.targets.includes(event.related) || objective.targets.includes(groupOf(event.related)));
};

/**
 * A min_interval as given, or null when it is missing or not a number from 0 up.
 *
 * @param {*} value
 * @returns {number|null}
 */
const interval = (value) => (isNum(value) && value >= 0 ? value : null);

/**
 * A finite number, else a default.
 *
 * @param {*} value
 * @param {number} fallback
 * @returns {number}
 */
const num = (value, fallback) => (isNum(value) && Number.isFinite(value) ? value : fallback);

/**
 * What an action shows, hides, gives or takes.
 *
 * @param {Object} action
 * @returns {string} "see:<id>" or "have:<item>"; empty for any other action
 */
const changedBy = (action) => {
    const what = str(action.do);
    if (what === 'show' || what === 'hide') {
        return 'see:' + str(action.target);
    }
    return what === 'give' || what === 'take' ? 'have:' + str(action.item) : '';
};

/**
 * Whether a value is three numbers in a list: a place, or a turn.
 *
 * @param {*} value the value
 * @returns {boolean}
 */
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(v));

/**
 * An action's seconds that only the page waits or takes (session.js, meterview.js); the rule itself is done at once.
 *
 * @param {Object} action the action
 * @param {string} key its property: delay or over
 * @returns {Object} {[key]: seconds}, or {} when it has none
 */
const secondsOf = (action, key) => (num(action[key], 0) > 0 ? {[key]: num(action[key], 0)} : {});

/**
 * What the page waits for before it does an action: the end of a person's walk (after), else some seconds (delay).
 *
 * @param {Object} action the action
 * @returns {Object} {after: person id}, {delay: seconds}, or {} when it waits for nothing
 */
const waitOf = (action) => (str(action.after) !== '' ? {after: str(action.after)} : secondsOf(action, 'delay'));

/**
 * How slowly somebody walks: hesitating, or as everybody.
 *
 * @param {Object} action an action that sends somebody on a walk
 * @returns {Object} {slow: true} or {}
 */
const slowOf = (action) => (action.slow === true ? {slow: true} : {});

/**
 * The way somebody comes or goes: the place they walk from or to, or the person they were until now.
 *
 * @param {Object} action a show or a hide
 * @returns {Object} {by: id} (slow: true), or {} when they come or go where they stand
 */
const byOf = (action) => (str(action.by) !== '' ? {by: str(action.by), ...slowOf(action)} : {});

/**
 * A together task's or trigger's definition (evaluator.php together_def()), clamped as validated.
 *
 * @param {Object} raw the task or the trigger
 * @returns {Object} {objects, zones, within, people}
 */
const togetherDef = (raw) => {
    const objects = asList(raw.objects).map(str).filter((id) => id !== '');
    return {
        objects,
        zones: asList(raw.zones).map(str).filter((id) => id !== ''),
        within: isNum(raw.within) ? Math.max(1, Math.min(30, raw.within)) : 2,
        // None given: as many people as objects, at least 2 (DESIGN-shared-state §7.2).
        people: Number.isInteger(raw.people) ? Math.max(1, Math.min(8, raw.people)) : Math.max(2, Math.min(8, objects.length)),
    };
};

/**
 * Whether an event is a part in a together: interacted on one of its objects, or carried into one of its zones.
 *
 * @param {Object|undefined} def togetherDef()
 * @param {Object} event normalised event
 * @returns {boolean}
 */
const togetherMatch = (def, event) => {
    if (!def) {
        return false;
    }
    // A take is a use too: a helper's take, and every take after the first touch, come only as took.
    if ((event.verb === 'interacted' || event.verb === 'took') && event.type === 'object') {
        return def.objects.includes(event.id);
    }
    return event.verb === 'carried' && event.type === 'zone' && def.zones.includes(event.id);
};

/**
 * Normalise one objective, applying the §4.4 defaults.
 *
 * @param {Object} raw objective from the graph
 * @returns {Object}
 */
const normaliseObjective = (raw) => {
    const unlock = isObject(raw.unlock) ? raw.unlock : {};
    const scoreAtLeast = unlock.score_at_least;
    const hints = [];
    const penalties = new Map();
    asList(raw.hints).forEach((hint) => {
        if (!isObject(hint) || !has(hint, 'id')) {
            return;
        }
        const hintId = str(hint.id);
        if (penalties.has(hintId)) {
            return;
        }
        hints.push(hintId);
        penalties.set(hintId, isNum(hint.penalty) ? hint.penalty : 0);
    });
    return {
        id: str(raw.id),
        type: str(raw.type),
        points: isNum(raw.points) ? raw.points : 0,
        required: raw.required === true,
        after: asList(unlock.after).map(str),
        scoreAtLeast: isNum(scoreAtLeast) ? scoreAtLeast : null,
        zone: str(raw.zone),
        target: str(raw.target),
        slot: slotString(raw.slot),
        targets: asList(raw.targets).map(str),
        count: isNum(raw.count) ? Math.trunc(raw.count) : 0,
        steps: asList(raw.steps).map(str),
        hints,
        penalties,
        passFraction: isNum(raw.pass_fraction) ? raw.pass_fraction : null,
        meter: str(raw.meter),
        threshold: str(raw.threshold),
        scope: raw.scope === 'room' || raw.scope === 'shared' ? 'room' : 'personal',
        credit: raw.credit === 'present' ? 'present' : 'contributed',
        into: str(raw.into),
        minInterval: interval(raw.min_interval),
        // The roles whose holders the task is for (DESIGN-shared-state, "Stage 3 contract"); empty: everyone's.
        roles: Array.from(new Set(asList(raw.roles).map(str))),
    };
};

/**
 * Whether an event is a hint request (verb requested, object type hint).
 *
 * @param {Object} event normalised event
 * @returns {boolean}
 */
const isHintEvent = (event) => event.verb === 'requested' && event.type === 'hint';

/**
 * The room clock's times that come, earliest first (equal times in name order).
 *
 * @param {Object} times name → seconds into the attempt, or null for a time that never comes
 * @returns {Object[]} [{time, when}]
 */
const clockList = (times) => Object.keys(times)
    .filter((name) => isNum(times[name]) && Number.isFinite(times[name]))
    .map((name) => ({time: name, when: times[name]}))
    .sort((a, b) => {
        if (a.when !== b.when) {
            return a.when - b.when;
        }
        return a.time < b.time ? -1 : 1;
    });

/**
 * Normalise a graph into objectives, an id index, rules and the initial hidden list.
 *
 * @param {Object} graph decoded, validated vrroom-graph/1
 * @returns {Object}
 */
const compile = (graph) => {
    const g = isObject(graph) ? graph : {};
    // Together tasks and triggers (stage 4): key ('o:<pos>' a task, 'r:<rule pos>' a trigger) => definition.
    const together = new Map();
    const objectives = [];
    const index = new Map();
    asList(g.objectives).forEach((raw) => {
        if (!isObject(raw) || raw.id === undefined || raw.id === null) {
            return;
        }
        const objective = normaliseObjective(raw);
        if (index.has(objective.id)) {
            return;
        }
        if (objective.type === 'together') {
            together.set(`o:${objectives.length}`, togetherDef(raw));
        }
        index.set(objective.id, objectives.length);
        objectives.push(objective);
    });
    const rules = [];
    asList(g.rules).forEach((raw) => {
        if (!isObject(raw)) {
            return;
        }
        let on = isObject(raw.on) ? raw.on : {};
        if (on.on === 'together') {
            // Its firing is this rule's own (triggerMatches by key).
            on = {...on, _key: `r:${rules.length}`};
            together.set(on._key, togetherDef(on));
        }
        rules.push({
            id: str(raw.id),
            on,
            when: raw.when === null || raw.when === undefined ? null : ofRule(raw.when),
            // A rule on every card reached runs at each of them, unless it says once.
            once: on.on === 'card_done' && raw.once === undefined ? isGiven(on.card) || isGiven(on.place) : raw.once !== false,
            actions: asList(raw.actions).filter(isObject),
        });
    });
    const hidden = asList(g.hidden).map(str);
    const meters = new Map();
    asList(g.meters).forEach((raw) => {
        if (!isObject(raw) || raw.id === undefined || raw.id === null || meters.has(str(raw.id))) {
            return;
        }
        const min = num(raw.min, 0);
        const max = num(raw.max, 100);
        meters.set(str(raw.id), {min, max, start: Math.max(min, Math.min(max, num(raw.start, min))),
            decay: Math.max(0, num(raw.decay, 0)),
            maxRate: num(raw.max_rate, 0) > 0 ? num(raw.max_rate, 0) : null,
            room: raw.scope === 'room' || raw.scope === 'shared',
            waits: raw.away === 'wait' && raw.scope !== 'room' && raw.scope !== 'shared',
            thresholds: asList(raw.thresholds).filter((t) => isObject(t) && t.id !== undefined && t.id !== null)
                .map((t) => ({id: str(t.id), at: num(t.at, 0), up: t.direction === 'up'}))});
    });
    // Roles (stage 3): id => {max (0: any number)}, in graph order; roles_alone 'one' or 'all'.
    const roles = new Map();
    asList(g.roles).forEach((raw) => {
        if (isObject(raw) && raw.id !== undefined && raw.id !== null && !roles.has(str(raw.id))) {
            roles.set(str(raw.id), {max: Number.isInteger(raw.max) && raw.max >= 0 ? raw.max : 1});
        }
    });
    // A laid_wrong rule that names no thing leaves the things the others name to them.
    const named = rules.map((rule) => rule.on).filter((on) => on.on === 'laid_wrong' && isGiven(on.object));
    rules.filter((rule) => rule.on.on === 'laid_wrong' && !isGiven(rule.on.object)).forEach((rule) => {
        rule.on = {...rule.on, _named: named};
    });
    // Whose goal a zone is: zone => the things and pieces that belong there (carried_into rules, collect tasks with into).
    const goals = new Map();
    const belongs = (zone, thing) => goals.set(zone, (goals.get(zone) || new Set()).add(thing));
    rules.filter((rule) => rule.on.on === 'carried_into').forEach((rule) => belongs(str(rule.on.zone), str(rule.on.object)));
    objectives.filter((o) => o.type === 'collect' && o.into !== '')
        .forEach((o) => Array.from(o.targets).forEach((target) => belongs(o.into, target)));
    return {objectives, index, rules, hidden, meters, goals, roles, rolesAlone: g.roles_alone === 'one' ? 'one' : 'all', together,
        rulesWhileLocked: g.rules_while_locked === true, shuffles: shufflesOf(g)};
};

/**
 * The browser's form of the evaluator's shared option (DESIGN-shared-state §5, "Stage 1 log"): the room meters, this
 * visitor's time in the live room ([[from, to]], seconds into the attempt) and the driver's checkpoints of each room meter
 * as a track ([[t, value, decay a second]], sorted). The server's form (others, sessions: its rebuild from everyone's
 * events, room_timeline.php) is not read here: the browser has no other students' events, and what it shows is only shown.
 * Null when there is nothing to share (no room meter of the graph named): the run is then exactly as without it.
 *
 * Room collect tasks (stage 2) are named in raw.objectives and read from the track as 'o:<task id>': [[t, count]].
 *
 * @param {*} raw options.shared
 * @param {Map} meters the compiled meters
 * @param {Object[]} objectives the compiled objectives
 * @param {boolean} hasRoles whether the graph has roles (the option is kept for its presence)
 * @returns {Object|null} {ids: Set, cids: Set, present: number[][], track: Map}
 */
const normaliseShared = (raw, meters, objectives, hasRoles = false) => {
    if (!isObject(raw)) {
        return null;
    }
    const ids = new Set(asList(raw.meters).map(str).filter((id) => meters.has(id) && meters.get(id).room));
    const named = new Set(asList(raw.objectives).map(str));
    const cids = new Set(objectives.filter((o) => o.type === 'collect' && o.scope === 'room' && o.into !== ''
        && named.has(o.id)).map((o) => o.id));
    // A graph with roles keeps the option for its presence alone (alone or in a live room decides the roles held).
    if (!ids.size && !cids.size && !hasRoles) {
        return null;
    }
    const present = asList(raw.present).filter((p) => Array.isArray(p) && isNum(p[0]))
        .map((p) => [Math.max(0, p[0]), isNum(p[1]) ? p[1] : Infinity]).filter((p) => p[1] > p[0])
        .sort((a, b) => a[0] - b[0]);
    const track = new Map();
    const raws = isObject(raw.track) ? raw.track : {};
    ids.forEach((id) => {
        track.set(id, asList(raws[id]).filter((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))
            .map((p) => [p[0], p[1], isNum(p[2]) ? Math.max(0, p[2]) : 0]).sort((a, b) => a[0] - b[0]));
    });
    cids.forEach((id) => {
        track.set(`o:${id}`, asList(raws[`o:${id}`]).filter((p) => Array.isArray(p) && isNum(p[0]) && Number.isInteger(p[1])
            && p[1] >= 0).map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0]));
    });
    // Waiting for the room's values (a driver asking the server, a follower before the driver's first checkpoint): the
    // room meters and counts are held, so nothing fires on a value about to be replaced.
    // Others' role claims (stage 3), when given ({verb, type, id, by, t}): the browser has none, the server's rebuild does.
    const others = Array.isArray(raw.others) ? raw.others.filter((e) => isObject(e) && e.verb === 'took_role'
        && isNum(e.t)).map((e) => ({verb: 'took_role', type: str(e.type), id: str(e.id), by: e.by, t: e.t})) : [];
    return {ids, cids, present, track, others, hold: raw.hold === true};
};

/**
 * Whether a list of what a start_again keeps has an id.
 *
 * @param {*} list 'all', a list of ids, or nothing
 * @param {string} id
 * @returns {boolean}
 */
const keeps = (list, id) => list === 'all' || asList(list).map(str).includes(id);

/**
 * One evaluation run over a compiled graph (mirrors the PHP evaluator's run state).
 */
class Run {
    /**
     * Initialise the run state (§4.4.1 Initialisation).
     *
     * @param {Object} compiled result of compile()
     * @param {Object} options {retry, retrypenalty}: the activity's question mode (none = one try per question); also
     *     timepressure (0..1: how fast meters decay, default 1) and times (the room clock's times: name → seconds into
     *     the attempt, already scaled by the time pressure, or null for one that never comes; conditions.js clockTimes())
     */
    constructor(compiled, options = {}) {
        const pressure = options && isNum(options.timepressure) ? options.timepressure : 1;
        this.timePressure = Math.max(0, Math.min(1, pressure));
        // The room clock's times that come (time_reached), earliest first; each fires once an attempt, a reset or not.
        this.times = clockList(options && isObject(options.times) ? options.times : {});
        this.timesFired = new Set();
        this.meters = compiled.meters;
        this.clock = 0;
        this.failed = null;
        // A live room's meters for the whole room (normaliseShared), or null: then nothing below changes the run.
        this.shared = normaliseShared(options ? options.shared : null, this.meters, compiled.objectives,
            compiled.roles.size > 0 || compiled.together.size > 0);
        // Together (stage 4): the definitions, each one's parts in its window and the second its parts were spent up to;
        // the teacher's "can do group tasks alone" (option groupalone) makes this student enough.
        this.together = compiled.together;
        this.togetherLog = new Map();
        this.togetherSpent = new Map();
        this.groupAlone = !!(options && options.groupalone);
        // Roles (DESIGN-shared-state, "Stage 3 contract"): alone (never in a live room) or not is decided once for the
        // run; the claimed role changes only with an accepted claim, never after a part in a role task.
        this.roles = compiled.roles;
        this.rolesAlone = compiled.rolesAlone;
        this.alone = !this.shared || this.shared.present.length === 0;
        this.claimed = null;
        this.claimHistory = [];
        this.roleContributed = false;
        // Room collect tasks: position => own count carried from the room's when this visitor left.
        this.collectBase = new Map();
        this.wasPresent = false;
        this.causeEvent = false;
        this.actionCount = new Map();
        this.sharedActions = [];
        this.contributed = new Set();
        this.pending = new Set();
        // The clock's steps so far, and whether the rules running are those of a threshold passed as time ran.
        this.clockSteps = 0;
        this.byClock = false;
        this.beginStretch();
        this.resetMeters();
        // How often the room has started, and the last start_again: {since: the first event after it, target}.
        this.round = 1;
        this.startedAgain = null;
        // The start_again asked for in this moment (rule, target, keep), until the moment is over.
        this.again = null;
        this.nextOwn = 0;
        /** @type {Map<number, number>} Tasks done in a round that start_again ended: position => the most they earned. */
        this.banked = new Map();
        /** @type {Set<number>} Those whose place in an order earned it, not they themselves (settlePlaces()). */
        this.placed = new Set();
        this.cards = new Shuffles(compiled.shuffles, options ? options.seeds : {});
        // The student left the page (gone), or nothing has come from them for AWAY_AFTER seconds (quiet): some meters wait.
        this.waiting = Array.from(this.meters.values()).some((meter) => meter.waits);
        this.gone = false;
        this.quiet = false;
        this.lastOwn = 0;
        // Deliveries: piece => index of the event that last took it; "scope|piece|zone" => {i, t} last counted.
        this.tookAt = new Map();
        this.delivered = new Map();
        // Things laid wrong: rule, piece and zone => {i, t} of the last time it fired.
        this.laidWrong = new Map();
        this.goals = compiled.goals;
        this.deliveryCounted = false;
        this.deliveryRefused = false;
        this.carriedPiece = null;
        this.retry = !!(options && options.retry);
        const penalty = options && isNum(options.retrypenalty) ? options.retrypenalty : 0;
        this.retryPenalty = this.retry ? Math.max(0, Math.min(1, penalty)) : 0;
        this.objectives = compiled.objectives;
        this.index = compiled.index;
        this.rules = compiled.rules;
        // What a rule's when is held against besides this run's own state (ruleFacts()).
        this.hasWhen = this.rules.some((rule) => rule.when !== null);
        // The highest round a rule asks for, and one more; 0 when none does.
        this.roundCap = Math.max(0, ...this.rules.flatMap((rule) => roundsOf(rule.when)).map((round) => round + 1));
        this.clockTimes = options && isObject(options.times) ? options.times : {};
        this.activities = asList(options ? options.activities : null).filter(Number.isInteger);
        this.used = new Set();
        /** @type {Set<string>} What some rule shows, hides, gives or takes after a delay (changedBy()). */
        this.delayed = new Set(this.rules.flatMap((rule) => rule.actions)
            .flatMap((action) => variants(action, compiled.shuffles)).filter((action) => Object.keys(waitOf(action)).length)
            .map(changedBy).filter((what) => what));
        this.status = this.objectives.map(() => OBJECTIVE.LOCKED);
        this.earned = this.objectives.map(() => 0);
        this.collected = this.objectives.map(() => new Set());
        this.pointer = this.objectives.map(() => 0);
        this.hintsUsed = this.objectives.map(() => new Set());
        this.penalty = this.objectives.map(() => 0);
        this.initialHidden = compiled.hidden;
        this.rulesWhileLocked = compiled.rulesWhileLocked;
        // Whether the last event found its task locked (weigh()), and how many actions it made the rules run.
        this.atLocked = false;
        this.lastRan = 0;
        // Optional tasks a rule has withdrawn (hide with withdraw): out of the points while they are open.
        this.withdrawn = new Set();
        this.hidden = new Set(compiled.hidden);
        this.finished = false;
        this.ended = false;
        // Items the student holds (given and not taken back since the last reset; DESIGN-carry-and-show §1).
        this.items = new Set();
        /** @type {Map<string, string>} People a rule moved: where they stand now (a start point or a zone). */
        this.people = new Map();
        /** @type {string|null} The weather the rules set last (clear, a weather or a season), null while none has. */
        this.weather = null;
        /** @type {Object} How dark the rules have made the rooms: scene id → 0 to 1; '' for all of them. */
        this.dark = {};
        this.effects = [];
        this.allReqFired = false;
        this.fired = this.rules.map(() => false);
        this.queue = [];
        this.eventStatus = [];
        // House rules (scene houserules): rule id => {strikes, resets, cleared}, in the order first named.
        this.houseRules = new Map();
        // Replies that counted, as "<id>\n<line>", since the last reset.
        this.countedOn = new Set();

        this.drawCards();
        this.unlockPass(false);
        this.queue.push({on: 'start'});
        this.processQueue(-1);
    }

    /**
     * Whether the attempt has stopped in the replay: a fail_attempt failed it or an end_attempt ended it.
     *
     * @returns {boolean}
     */
    stopped() {
        return this.failed !== null || this.ended;
    }

    /**
     * Whether an event shows an item the student does not hold (DESIGN-carry-and-show §3).
     *
     * @param {Object} event The event.
     * @returns {boolean}
     */
    showsUnheld(event) {
        return event.verb === 'showed' && event.type === 'item' && !this.items.has(event.id);
    }

    /**
     * Process one event (§4.4.1 Process, steps 1-6).
     *
     * @param {number} i event index
     * @param {Object} event normalised event
     */
    process(i, event) { // eslint-disable-line complexity
        if (event.t !== null) {
            this.advance(event.t, i);
        }
        this.nextOwn = i + 1;
        this.seenStudent(event);
        if (this.stopped()) {
            // The attempt failed or ended: nothing after that counts.
            this.eventStatus.push(STATUS.IGNORED);
            return;
        }
        if (this.handledApart(i, event)) {
            return;
        }
        if (event.verb === 'interacted' && event.type === 'object') {
            this.used.add(event.id);
        }
        const matches = this.matching(event);
        const status = this.heard(event, this.classifyMatches(matches));
        this.eventStatus.push(status);
        if (status === STATUS.LOCKED) {
            return;
        }
        if (event.type === 'rule') {
            this.houseRule(i, event);
        }
        if (event.verb === 'took' && event.type === 'object') {
            // The piece taken (related), or the object itself when it is not one of a set.
            this.tookAt.set(event.related !== '' ? event.related : event.id, i);
        }
        const delivery = event.verb === 'carried' && event.type === 'zone' && event.related !== '';
        this.deliveryCounted = false;
        this.deliveryRefused = false;
        this.queue = [];
        this.queue.push({on: 'event', event});
        if (delivery) {
            this.queue.push({on: 'carried_into', piece: event.related, zone: event.id, t: event.t, i});
            if (isWrongGoal(this.goals, event.related, event.id)) {
                this.queue.push({on: 'laid_wrong', piece: event.related, zone: event.id, t: event.t, i});
            }
        }
        // Together tasks and triggers (stage 4): this visitor's own part (the browser has no others').
        this.togetherSeen('', event);

        if (status === STATUS.APPLIED) {
            const hintEvent = isHintEvent(event);
            matches.forEach((pos) => {
                if (this.status[pos] !== OBJECTIVE.AVAILABLE) {
                    return;
                }
                const objective = this.objectives[pos];
                if (hintEvent) {
                    // A hint only costs points; it never completes anything.
                    if (!this.hintsUsed[pos].has(event.id)) {
                        this.hintsUsed[pos].add(event.id);
                        const cost = objective.penalties.has(event.id) ? objective.penalties.get(event.id) : 0;
                        this.penalty[pos] = round7(this.penalty[pos] + cost);
                    }
                    return;
                }
                switch (objective.type) {
                    case 'visit_zone':
                    case 'interact':
                        this.complete(pos, objective.points);
                        break;
                    case 'answer_question': {
                        const fraction = Math.max(0, Math.min(1, event.fraction === null ? 0 : event.fraction));
                        // Retry mode needs a fully correct answer; otherwise the objective's own pass_fraction.
                        const threshold = this.retry ? 1 : objective.passFraction;
                        if (threshold !== null && fraction < threshold - 1e-9) {
                            // Not good enough: the objective stays available for another try, which in
                            // retry mode costs a share of its points.
                            if (this.retryPenalty > 0) {
                                this.penalty[pos] = round7(this.penalty[pos] + objective.points * this.retryPenalty);
                            }
                            break;
                        }
                        this.complete(pos, round7(objective.points * fraction));
                        break;
                    }
                    case 'collect':
                        this.collect(pos, objective, event, i);
                        break;
                }
            });
        }

        this.unlockPass(true);

        if (!this.allReqFired && this.allRequiredCompleted()) {
            this.allReqFired = true;
            this.queue.push({on: 'all_required_completed'});
        }

        this.causeEvent = true;
        this.lastRan = this.processQueue(i);
        this.causeEvent = false;
        if (delivery && this.deliveryRefused && !this.deliveryCounted) {
            this.eventStatus[this.eventStatus.length - 1] = STATUS.REFUSED;
        }
    }

    /**
     * A teacher preview's own event (PREVIEW_VERB): a meter set to a value (no max_rate: the teacher's say), or a task
     * marked done (even one still locked); each fires what it would fire in the room (thresholds, objective_completed,
     * unlocks, all_required_completed).
     *
     * @param {number} i event index
     * @param {Object} event normalised event {type: meter|objective, id, fraction}
     */
    previewed(i, event) {
        this.queue = [];
        if (event.type === 'meter' && this.meterState.has(event.id) && event.fraction !== null) {
            this.changeMeter(event.id, event.fraction, false);
        } else if (event.type === 'objective' && this.index.has(event.id)) {
            const pos = this.index.get(event.id);
            if (this.status[pos] === OBJECTIVE.COMPLETED) {
                return;
            }
            this.complete(pos, this.objectives[pos].points);
            this.unlockPass(true);
            if (!this.allReqFired && this.allRequiredCompleted()) {
                this.allReqFired = true;
                this.queue.push({on: 'all_required_completed'});
            }
        } else {
            return;
        }
        this.processQueue(i);
    }

    /**
     * A collect task's event: a target touched, or (with into) a counted delivery into its zone, each counting.
     *
     * @param {number} pos the objective's position
     * @param {Object} objective the objective
     * @param {Object} event the event
     * @param {number} i its index
     */
    collect(pos, objective, event, i) {
        if (objective.into !== '') {
            const wait = objective.minInterval === null ? DEFAULT_MIN_INTERVAL : objective.minInterval;
            if (!this.deliveryCounts(`o:${objective.id}`, event, wait, i)) {
                return;
            }
            if (this.countRoomMode(objective.id)) {
                // In the live room the count is the room's (the driver's): this delivery goes to it, and is this
                // visitor's part in the task.
                const n = (this.actionCount.get(i) || 0) + 1;
                this.actionCount.set(i, n);
                this.sharedActions.push({i, n, cause: 'event', 'do': 'collect', objective: objective.id, t: this.clock});
                this.contributed.add(objective.id);
                if (objective.roles.length) {
                    this.roleContributed = true;
                }
                this.checkRoomCollect(pos, false);
                return;
            }
            this.collected[pos].add(`#${i}`);
        } else {
            this.collected[pos].add(event.id);
        }
        if (objective.roles.length) {
            this.roleContributed = true;
        }
        if (this.collected[pos].size + (this.collectBase.get(pos) || 0) >= objective.count) {
            this.complete(pos, objective.points);
        }
    }

    /**
     * Whether a task's count is the room's for this visitor now: a room collect task, present, with a room count.
     *
     * @param {string} id The task.
     * @returns {boolean}
     */
    countRoomMode(id) {
        return !!this.shared && this.shared.cids.has(id) && this.isPresent(this.clock)
            && (this.shared.hold || this.trackPoint(`o:${id}`, this.clock) !== null);
    }

    /**
     * A room collect task in the live room: complete when the room's count reaches it, under the credit rule (else it
     * waits for this visitor's first counted delivery while still present).
     *
     * @param {number} pos The task's position.
     * @param {boolean} chain Whether to unlock and check all_required here (outside an event's own processing).
     */
    checkRoomCollect(pos, chain) {
        const objective = this.objectives[pos];
        const point = this.trackPoint(`o:${objective.id}`, this.clock);
        if (this.status[pos] !== OBJECTIVE.AVAILABLE || !point || point[1] < objective.count) {
            return;
        }
        if (objective.credit !== 'present' && !this.contributed.has(objective.id)) {
            this.pending.add(pos);
            return;
        }
        this.pending.delete(pos);
        this.complete(pos, objective.points);
        if (chain) {
            this.unlockPass(true);
            if (!this.allReqFired && this.allRequiredCompleted()) {
                this.allReqFired = true;
                this.queue.push({on: 'all_required_completed'});
            }
        }
    }

    /**
     * Whether a delivery counts for one rule or task (its scope), and if so note it. It counts when the piece was
     * taken after its last counted delivery into that zone for that scope, and min_interval seconds have passed since
     * (by the events' times; without them, the taking alone). A delivery that does not count is refused.
     *
     * @param {string} scope "r:<rule position>" or "o:<objective id>"
     * @param {Object} event the carried event (id: the zone, related: the piece, t)
     * @param {number} wait min_interval in seconds
     * @param {number} i the event's index
     * @returns {boolean}
     */
    deliveryCounts(scope, event, wait, i) {
        const piece = event.related;
        const key = `${scope}|${piece}|${event.id}`;
        const took = this.tookAt.has(piece) ? this.tookAt.get(piece) : null;
        const last = this.delivered.has(key) ? this.delivered.get(key) : null;
        const ok = took !== null && (last === null || (took > last.i
            && (event.t === null || last.t === null || event.t - last.t >= wait - 1e-9)));
        if (ok) {
            this.delivered.set(key, {i, t: event.t});
            this.deliveryCounted = true;
        } else {
            this.deliveryRefused = true;
        }
        return ok;
    }

    /**
     * Whether a thing laid wrong fires a laid_wrong rule: paced as a delivery is (taken since it last fired it there, and
     * min_interval seconds since), but kept apart from the deliveries: it neither counts nor refuses one.
     *
     * @param {number} rpos the rule's position
     * @param {Object} on the rule's trigger
     * @param {Object} trigger the queued trigger (piece, zone, t, i)
     * @returns {boolean}
     */
    laidWrongAgain(rpos, on, trigger) {
        const given = interval(on.min_interval);
        const wait = given === null ? DEFAULT_MIN_INTERVAL : given;
        const key = `${rpos}|${trigger.piece}|${trigger.zone}`;
        const took = this.tookAt.has(trigger.piece) ? this.tookAt.get(trigger.piece) : null;
        const last = this.laidWrong.has(key) ? this.laidWrong.get(key) : null;
        const ok = took !== null && (last === null || (took > last.i
            && (trigger.t === null || last.t === null || trigger.t - last.t >= wait - 1e-9)));
        if (ok) {
            this.laidWrong.set(key, {i: trigger.i, t: trigger.t});
        }
        return ok;
    }

    /**
     * A house rule's event: a strike (entered), cleared by someone in an enforcer's role (interacted), or the reset.
     *
     * @param {number} i event index
     * @param {Object} event normalised event of type rule
     */
    houseRule(i, event) {
        if (!this.houseRules.has(event.id)) {
            this.houseRules.set(event.id, {strikes: 0, resets: 0, cleared: false});
        }
        const rule = this.houseRules.get(event.id);
        if (event.verb === 'entered' && !rule.cleared) {
            rule.strikes++;
        } else if (event.verb === 'interacted') {
            rule.cleared = true;
        } else if (event.verb === 'reset') {
            rule.resets++;
            this.restart();
            this.processQueue(i);
        }
    }

    /**
     * Whether the student is there, by an event of theirs: they left with a terminated and are back with anything else. What the
     * server itself notes says nothing of that.
     *
     * @param {Object} event normalised event
     */
    seenStudent(event) {
        if (!this.waiting || ['present', 'completed', 'passed', 'failed'].includes(event.verb)) {
            return;
        }
        this.gone = event.verb === 'terminated' && event.type === 'activity';
        this.quiet = false;
        this.lastOwn = Math.max(this.lastOwn, event.t === null ? this.clock : event.t);
    }

    /**
     * The start_again asked for in the moment that is over now: said to the page, then done.
     *
     * @param {number} i index of the event being processed
     */
    startAgain(i) {
        const {rule, target, keep} = this.again;
        this.again = null;
        this.effects.push({event: i, rule, 'do': 'start_again', target});
        this.startedAgain = {since: this.nextOwn, target};
        this.restart(keep);
        this.meterState.forEach((state, id) => this.noteValue(id, state.value, true));
    }

    /**
     * Whether a task is the live room's while this visitor is in it: its count or its meter is everybody's.
     *
     * @param {number} pos objective position
     * @returns {boolean}
     */
    isRoomsTask(pos) {
        const {id, meter} = this.objectives[pos];
        return !!this.shared && this.isPresent(this.clock) && (this.shared.cids.has(id) || this.shared.ids.has(meter));
    }

    /**
     * A sequence goes on after those of its first steps that are still done, for they do not come again; one with all of them
     * still done is done itself.
     */
    keepSteps() {
        this.objectives.forEach((objective, pos) => {
            if (objective.type !== 'sequence' || this.status[pos] === OBJECTIVE.COMPLETED) {
                return;
            }
            const behind = objective.steps.slice(0, this.pointer[pos]);
            const open = behind.findIndex((id) => this.status[this.index.get(id)] !== OBJECTIVE.COMPLETED);
            this.pointer[pos] = open < 0 ? behind.length : open;
            if (this.pointer[pos] > 0 && this.pointer[pos] === objective.steps.length) {
                this.status[pos] = OBJECTIVE.COMPLETED;
                this.earned[pos] = this.banked.get(pos) || 0;
            }
        });
    }

    /**
     * The room starts again within the same attempt, as if just entered: a house rule's reset, or a start_again action. What the
     * start does waits in the queue afterwards.
     *
     * Kept: questions already answered (an answer_question objective completed keeps its answer and mark, so a reset can
     * never be used to answer again for a better mark), hints already taken and what they cost, and a finish. Everything
     * else starts again: objectives, things collected, sequences, what is shown and hidden, rules that fired, and every
     * house rule's strikes and clearance.
     *
     * A start_again also keeps what its author lists, and the marks of every task done: the best of all rounds counts, once.
     *
     * @param {Object|null} keep what a start_again keeps: items and tasks, each 'all' or ids; null for a house rule's reset
     */
    restart(keep = null) {
        this.objectives.forEach((objective, pos) => {
            const done = this.status[pos] === OBJECTIVE.COMPLETED;
            const pooled = this.cards.isPooled(objective.id);
            if (pooled && done && (keep || objective.type === 'answer_question')) {
                this.cards.bank(objective.id, this.earned[pos]);
            }
            if (objective.type === 'answer_question' && done) {
                return;
            }
            if (keep) {
                if ((done && keeps(keep.tasks, objective.id)) || this.isRoomsTask(pos)) {
                    return;
                }
                if (done && !pooled) {
                    this.banked.set(pos, Math.max(this.banked.get(pos) || 0, this.earned[pos]));
                }
                this.collectBase.delete(pos);
            } else {
                this.pointer[pos] = 0;
            }
            this.status[pos] = OBJECTIVE.LOCKED;
            this.earned[pos] = 0;
            this.collected[pos] = new Set();
        });
        if (keep) {
            this.keepSteps();
            // What was carried is back in its place: it counts as delivered once it is taken again.
            this.tookAt = new Map();
            this.delivered = new Map();
            this.laidWrong = new Map();
        }
        this.round++;
        this.hidden = new Set(this.initialHidden);
        this.withdrawn = new Set();
        this.countedOn = new Set();
        // The room starts again as just entered: no items but those kept, and a start rule gives its items again.
        this.items = new Set(keep ? Array.from(this.items).filter((id) => keeps(keep.items, id)) : []);
        this.used = new Set();
        // The weather goes back to the activity's own, as just entered, and everybody to their places.
        this.weather = null;
        this.dark = {};
        this.people = new Map();
        this.allReqFired = false;
        this.fired = this.rules.map(() => false);
        this.houseRules.forEach((rule) => {
            rule.strikes = 0;
            rule.cleared = false;
        });
        this.resetMeters();
        this.queue = [];
        this.drawCards();
        this.unlockPass(false);
        this.queue.push({on: 'start'});
    }

    /**
     * Draw the round's orders. Where not every card is drawn, the places keep the marks of the rounds before: what the third
     * checkpoint earned stays, though another one is the third now.
     */
    drawCards() {
        this.cards.draw(this.round, (id) => this.index.has(id) && this.status[this.index.get(id)] === OBJECTIVE.COMPLETED);
        this.objectives.forEach((objective, pos) => {
            if (this.cards.isPooled(objective.id)) {
                const earned = this.cards.bankedAt(objective.id);
                this.banked.delete(pos);
                this.placed.delete(pos);
                if (earned !== null) {
                    this.banked.set(pos, earned);
                    this.placed.add(pos);
                }
            }
        });
    }

    /**
     * Positions of the objectives the event matches, in graph order (§4.4.1 Matching).
     *
     * @param {Object} event normalised event
     * @returns {number[]}
     */
    matching(event) {
        const matches = [];
        this.objectives.forEach((objective, pos) => {
            if (!this.mine(pos)) {
                // A task of another role: nothing advances it.
                return;
            }
            let match = false;
            switch (objective.type) {
                case 'visit_zone':
                    match = (event.verb === 'entered' || event.verb === 'interacted')
                        && event.type === 'zone' && event.id === objective.zone;
                    break;
                case 'interact':
                    match = event.verb === 'interacted' && event.type === 'object'
                        && event.id === objective.target;
                    break;
                case 'answer_question':
                    match = event.verb === 'answered' && event.type === 'question'
                        && event.id === objective.slot;
                    break;
                case 'collect':
                    match = collectMatches(objective, event);
                    break;
                case 'together':
                    match = togetherMatch(this.together.get(`o:${pos}`), event);
                    break;
            }
            if (!match && objective.type !== 'sequence' && isHintEvent(event)) {
                match = objective.hints.includes(event.id);
            }
            if (match) {
                matches.push(pos);
            }
        });
        return matches;
    }

    /**
     * Classify a set of matching objectives against the current state (§4.4.1 Classify).
     *
     * @param {number[]} matches objective positions
     * @returns {string} a STATUS value
     */
    classifyMatches(matches) {
        if (matches.length === 0) {
            return STATUS.IGNORED;
        }
        for (const pos of matches) {
            if (this.status[pos] === OBJECTIVE.AVAILABLE || this.status[pos] === OBJECTIVE.COMPLETED) {
                return STATUS.APPLIED;
            }
        }
        return STATUS.LOCKED;
    }

    /**
     * With rules_while_locked the rules hear a touch, a visit or a delivery whose task is still locked: it is ignored
     * as far as the tasks go, not refused.
     *
     * @param {Object} event normalised event
     * @param {string} status what the tasks make of it
     * @returns {string} a STATUS value
     */
    heard(event, status) {
        const heard = status === STATUS.LOCKED && this.rulesWhileLocked && HEARD_LOCKED.includes(event.verb);
        this.atLocked = status === STATUS.LOCKED && !(heard && ['took', 'carried'].includes(event.verb));
        return heard ? STATUS.IGNORED : status;
    }

    /**
     * Complete an objective, then advance sequences that wait for it (depth-first).
     *
     * The points earned are the base points less the hint penalty, never below zero.
     *
     * @param {number} pos objective position
     * @param {number} base points earned before hint penalties
     */
    complete(pos, base) {
        this.status[pos] = OBJECTIVE.COMPLETED;
        if (this.objectives[pos].roles.length) {
            this.roleContributed = true;
        }
        this.earned[pos] = Math.max(0, round7(base - this.penalty[pos]));
        const id = this.objectives[pos].id;
        this.queue.push({on: 'objective_completed', objective: id});
        const reached = this.cards.reach(id);
        if (reached) {
            this.queue.push(reached);
        }
        this.objectives.forEach((sequence, spos) => {
            if (sequence.type !== 'sequence' || this.status[spos] !== OBJECTIVE.AVAILABLE) {
                return;
            }
            const steps = sequence.steps;
            if (steps[this.pointer[spos]] !== id) {
                return;
            }
            this.pointer[spos]++;
            if (this.pointer[spos] === steps.length) {
                this.complete(spos, sequence.points);
            }
        });
    }

    /**
     * Sum of earned points of completed objectives, rounded to 7 places.
     *
     * @returns {number}
     */
    earnedPoints() {
        let sum = 0;
        this.objectives.forEach((objective, pos) => {
            if (this.mine(pos)) {
                sum += this.earnedOf(pos);
            }
        });
        return round7(sum);
    }

    /**
     * What a task has earned: now, or in a round that start_again ended when that was more.
     *
     * @param {number} pos objective position
     * @returns {number}
     */
    earnedOf(pos) {
        return Math.max(this.status[pos] === OBJECTIVE.COMPLETED ? this.earned[pos] : 0, this.banked.get(pos) || 0);
    }

    /**
     * Whether an objective's unlock conditions are met (§4.4.1 Conditions met).
     *
     * @param {Object} objective normalised objective
     * @param {number} earnedPoints current earned points
     * @returns {boolean}
     */
    conditionsMet(objective, earnedPoints) {
        if (!this.cards.isOpen(objective.id)) {
            return false;
        }
        for (const id of objective.after.filter((one) => this.cards.isDrawn(one))) {
            if (!this.index.has(id) || this.status[this.index.get(id)] !== OBJECTIVE.COMPLETED) {
                return false;
            }
        }
        return objective.scoreAtLeast === null || earnedPoints >= objective.scoreAtLeast;
    }

    /**
     * Unlock pass: make locked objectives with met conditions available until nothing changes.
     *
     * @param {boolean} triggers whether to enqueue objective_unlocked triggers
     */
    unlockPass(triggers) {
        let changed;
        do {
            changed = false;
            const earnedPoints = this.earnedPoints();
            for (let pos = 0; pos < this.objectives.length; pos++) {
                const objective = this.objectives[pos];
                if (this.status[pos] !== OBJECTIVE.LOCKED || !this.mine(pos) || !this.conditionsMet(objective, earnedPoints)) {
                    continue;
                }
                this.status[pos] = OBJECTIVE.AVAILABLE;
                changed = true;
                if (triggers) {
                    this.queue.push({on: 'objective_unlocked', objective: objective.id});
                }
            }
        } while (changed);
    }

    /**
     * Counts of required objectives.
     *
     * @param {boolean} [ever] whether one done in a round that start_again ended counts too
     * @returns {{done: number, total: number}}
     */
    requiredCounts(ever = false) {
        let done = 0;
        let total = 0;
        this.objectives.forEach((objective, pos) => {
            if (objective.required && this.mine(pos)) {
                total++;
                if (this.status[pos] === OBJECTIVE.COMPLETED || (ever && this.banked.has(pos))) {
                    done++;
                }
            }
        });
        return {done, total};
    }

    /**
     * Whether there is at least one required objective and all are completed.
     *
     * @returns {boolean}
     */
    allRequiredCompleted() {
        const {done, total} = this.requiredCounts();
        return total > 0 && done === total;
    }

    /**
     * Whether a trigger is the last of several tasks a rule waits for (and). Of several done by one event it is the last in turn.
     *
     * @param {Object} trigger queued trigger
     * @param {Object} on rule trigger definition
     * @returns {boolean}
     */
    lastDone(trigger, on) {
        if (trigger.on !== 'objective_completed' || on.on !== trigger.on || !Array.isArray(on.and)) {
            return false;
        }
        const tasks = [on.objective].concat(on.and).map(str).filter((id) => this.cards.isDrawn(id));
        return tasks.includes(trigger.objective)
            && tasks.every((id) => this.index.has(id) && this.status[this.index.get(id)] === OBJECTIVE.COMPLETED)
            && !this.queue.some((next) => next.on === 'objective_completed' && tasks.includes(next.objective));
    }

    /**
     * The facts a rule's when is held against at a trigger (as evaluator::rule_facts() on the server).
     *
     * @param {Object} trigger
     * @returns {Object}
     */
    ruleFacts(trigger) {
        return {
            used: new Set(this.used),
            objectives: new Set(this.objectives.filter((o, pos) => this.status[pos] === OBJECTIVE.COMPLETED).map((o) => o.id)),
            activities: this.activities,
            items: new Set(this.items),
            times: this.clockTimes,
            now: this.clock,
            round: this.round,
            shuffles: trigger.states || this.cards.states(),
        };
    }

    /**
     * Process the trigger queue FIFO, at most TRIGGER_CAP triggers; the rest are dropped. Then the room starts again if one of
     * the rules asked for it (start_again), once in one moment, and what its start does runs.
     *
     * @param {number} i index of the event being processed (-1 during initialisation)
     * @returns {number} how many actions ran
     */
    processQueue(i) {
        let processed = 0;
        const ran = {count: 0};
        let restarted = false;
        while (!this.stopped()) {
            if (!this.queue.length || processed >= TRIGGER_CAP) {
                if (!this.again || restarted) {
                    break;
                }
                restarted = true;
                processed = 0;
                this.startAgain(i);
            }
            const trigger = this.queue.shift();
            processed++;
            // Every rule of one trigger sees the moment it came, not what a rule before it has done since.
            const facts = this.hasWhen ? this.ruleFacts(trigger) : null;
            this.rules.forEach((rule, rpos) => {
                if (!triggerMatches(trigger, rule.on) && !this.lastDone(trigger, rule.on)) {
                    return;
                }
                if (rule.once && this.fired[rpos]) {
                    return;
                }
                if (rule.when !== null && !holds(rule.when, facts)) {
                    // Not now: neither its once nor a delivery's interval is used up.
                    return;
                }
                if (trigger.on === 'carried_into') {
                    const wait = interval(rule.on.min_interval);
                    const event = {id: trigger.zone, related: trigger.piece, t: trigger.t};
                    if (!this.deliveryCounts(`r:${rpos}`, event, wait === null ? DEFAULT_MIN_INTERVAL : wait, trigger.i)) {
                        return;
                    }
                }
                if (trigger.on === 'laid_wrong' && !this.laidWrongAgain(rpos, rule.on, trigger)) {
                    return;
                }
                this.fired[rpos] = true;
                this.carriedPiece = trigger.on === 'carried_into' || trigger.on === 'laid_wrong' ? trigger.piece : null;
                rule.actions.forEach((raw) => {
                    const action = this.stopped() ? null : this.cards.fill(raw, trigger.states);
                    if (action) {
                        this.runTimed(i, rule.id, action);
                        ran.count++;
                    }
                });
                this.carriedPiece = null;
            });
        }
        this.again = null;
        this.queue = [];
        return ran.count;
    }

    /**
     * Hide a thing or a task.
     *
     * @param {string} id
     * @param {boolean} keepdone Whether a task that is completed stays in the student's list.
     * @param {boolean} [withdraw] Whether an optional task still open leaves the points, too.
     */
    hide(id, keepdone, withdraw = false) {
        const done = this.index.has(id) && this.status[this.index.get(id)] === OBJECTIVE.COMPLETED;
        if (!done || !keepdone) {
            this.hidden.add(id);
        }
        if (withdraw && this.index.has(id)) {
            this.withdrawn.add(id);
        }
    }

    /**
     * Whether a task is withdrawn now: a required one never is, nor one that has earned its points.
     *
     * @param {number} pos objective position
     * @returns {boolean}
     */
    isWithdrawn(pos) {
        const objective = this.objectives[pos];
        return this.withdrawn.has(objective.id) && !objective.required && this.status[pos] !== OBJECTIVE.COMPLETED
            && !this.banked.has(pos);
    }

    /**
     * Run one rule action. Its delay is the page's alone: the state changes at once, and the effect tells how many seconds
     * to keep it back (session.js), or whose walk it waits for (after). Showing, hiding, giving and taking are effects only then,
     * when a person is to come or go slowly (over) or on foot (by), or when another action does it to the same thing after a
     * delay (what to show until that one).
     *
     * @param {number} i event index
     * @param {string} ruleId rule id
     * @param {Object} action action definition
     */
    runTimed(i, ruleId, action) {
        const before = this.effects.length;
        this.runAction(i, ruleId, action);
        const wait = waitOf(action);
        const what = str(action.do);
        const changes = what === 'show' || what === 'hide';
        const how = changes ? {...secondsOf(action, 'over'), ...byOf(action)} : {};
        if (!Object.keys({...wait, ...how}).length && !this.delayed.has(changedBy(action))) {
            return;
        }
        if (what === 'hide' && !this.hidden.has(str(action.target))) {
            // It left a finished task in the list (keepdone): nothing for the page to do.
            return;
        }
        if (changes || what === 'give' || what === 'take') {
            this.effects.push({event: i, rule: ruleId, 'do': what, target: str(changes ? action.target : action.item), ...how});
        }
        this.effects.slice(before).filter((effect) => DELAYED.includes(effect.do)).forEach((effect) => Object.assign(effect, wait));
    }

    /**
     * Run one rule action.
     *
     * @param {number} i event index
     * @param {string} ruleId rule id
     * @param {Object} action action definition
     */
    runAction(i, ruleId, action) {
        const what = str(action.do);
        switch (what) {
            case 'show':
                this.hidden.delete(str(action.target));
                this.withdrawn.delete(str(action.target));
                break;
            case 'hide':
                this.hide(str(action.target), action.keepdone === true, action.withdraw === true);
                break;
            case 'unlock':
                this.unlockObjective(str(action.objective));
                break;
            case 'finish':
                this.finished = true;
                break;
            case 'start_again':
                // Once the moment is over (processQueue()); the first asked for counts.
                this.again = this.again || {rule: ruleId, target: str(action.target),
                    keep: isObject(action.keep) ? action.keep : {}};
                break;
            case 'end_attempt':
                // Ended as complete: no later event, trigger, clock time or fail counts (evaluator.php).
                this.ended = true;
                break;
            case 'teleport':
                this.moveSomebody(i, ruleId, action);
                break;
            case 'play_media':
                this.effects.push({event: i, rule: ruleId, 'do': what, target: str(action.target)});
                break;
            case 'open_question':
                this.effects.push({event: i, rule: ruleId, 'do': what, target: slotString(action.slot)});
                break;
            case 'meter_add':
            case 'meter_set':
            case 'meter_decay':
                this.meterAction(i, what, action);
                break;
            case 'fail_attempt':
                this.failed = str(action.reason);
                break;
            case 'give':
                // An item the student now holds (held already: still once).
                this.items.add(str(action.item));
                break;
            case 'take':
                // Taken back or used up (not held: nothing happens).
                this.items.delete(str(action.item));
                break;
            case 'remove_object':
                this.removeObject(i, ruleId, str(action.object));
                break;
            default:
                this.presentationEffect(i, ruleId, what, action);
        }
    }

    /**
     * A rule opens a task: one that is locked, and this student's to do.
     *
     * @param {string} id the objective's id
     */
    unlockObjective(id) {
        if (this.index.has(id) && this.status[this.index.get(id)] === OBJECTIVE.LOCKED && this.mine(this.index.get(id))
                && this.cards.isOpen(id)) {
            this.status[this.index.get(id)] = OBJECTIVE.AVAILABLE;
            this.queue.push({on: 'objective_unlocked', objective: id});
        }
    }

    /**
     * A move: of the student, or of a person of the room (character), who stands there from now on.
     *
     * @param {number} i event index
     * @param {string} ruleId rule id
     * @param {Object} action the action
     */
    moveSomebody(i, ruleId, action) {
        const effect = {event: i, rule: ruleId, 'do': 'teleport', target: str(action.target)};
        const who = str(action.character);
        if (who !== '') {
            this.people.set(who, effect.target);
            effect.character = who;
            if (action.walk === true) {
                Object.assign(effect, {walk: true, ...slowOf(action)});
            }
        }
        this.effects.push(effect);
    }

    /**
     * A meter action: the room's while this visitor is in a live room whose meter it is (roomAction), else this
     * attempt's own meter.
     *
     * @param {number} i event index
     * @param {string} what meter_add, meter_set or meter_decay
     * @param {Object} action the action
     */
    meterAction(i, what, action) {
        const id = str(action.meter);
        if (!this.meterState.has(id) || this.roomAction(i, what, action)) {
            return;
        }
        if (what === 'meter_decay') {
            this.meterState.get(id).rate = Math.max(0, num(action.rate, 0));
        } else {
            this.changeMeter(id, what === 'meter_add' ? this.meterState.get(id).value + num(action.amount, 0)
                : num(action.value, 0));
        }
    }

    /**
     * An action that changes only what the student sees or hears (scale, light, turn, say, sound, weather, dark): passed on as an
     * effect. A weather is also kept as the weather in effect from now on (as the server's evaluator), and its effect
     * carries the fade.
     *
     * @param {number} i event index
     * @param {string} ruleId rule id
     * @param {string} what the action's do
     * @param {Object} action the action
     */
    presentationEffect(i, ruleId, what, action) { // eslint-disable-line complexity
        const effect = {event: i, rule: ruleId, 'do': what};
        if (what === 'scale') {
            Object.assign(effect, {target: str(action.object), meter: str(action.meter),
                value: Object.hasOwn(action, 'meter') ? null : num(action.value, 1), ...secondsOf(action, 'over')});
        } else if (what === 'light') {
            Object.assign(effect, {target: str(action.object), meter: str(action.meter),
                color: str(action.color ?? DEFAULT_LIGHT_COLOR).toLowerCase()});
        } else if (what === 'turn') {
            Object.assign(effect, {target: str(action.object), part: str(action.part), clip: str(action.clip),
                axis: str(action.axis ?? 'z'), speed: num(action.speed, 0), ...secondsOf(action, 'over')},
            action.once === true ? {once: true} : {}, isGiven(action.still) ? {still: num(action.still, 0)} : {});
        } else if (what === 'move') {
            Object.assign(effect, {target: str(action.object)});
            ['position', 'rotation'].filter((key) => isVector(action[key])).forEach((key) => {
                effect[key] = action[key];
            });
            Object.assign(effect, secondsOf(action, 'size'), secondsOf(action, 'over'));
        } else if (what === 'ride') {
            Object.assign(effect, {target: str(action.object), stop: str(action.stop)});
        } else if (what === 'strike') {
            effect.target = str(action.target);
        } else if (what === 'draw') {
            Object.assign(effect, {target: str(action.target), on: action.on !== false, next: action.next === true});
        } else if (what === 'say') {
            // Whom it is said to (to): another person of the room.
            Object.assign(effect, {target: str(action.character), text: str(action.text), from: str(action.from)},
                str(action.to) ? {to: str(action.to)} : {});
        } else if (what === 'sound') {
            Object.assign(effect, {target: str(action.media), loop: action.loop === true});
        } else if (what === 'weather') {
            this.weather = str(action.to ?? 'clear');
            Object.assign(effect, {target: this.weather, fade: Math.max(0, Math.min(MAX_WEATHER_FADE, num(action.fade, 0)))});
        } else if (what === 'dark') {
            const scene = str(action.scene);
            const level = Math.max(0, Math.min(1, num(action.level, 1)));
            this.dark = {...(scene ? this.dark : {}), [scene]: level};
            Object.assign(effect, {target: scene, level: level,
                fade: Math.max(0, Math.min(MAX_WEATHER_FADE, num(action.fade, 0)))});
        } else if (what === 'show_item' && this.items.has(str(action.item))) {
            // The page opens the bag at it; what the student does not hold cannot be shown.
            effect.target = str(action.item);
        } else {
            return;
        }
        this.effects.push(effect);
    }

    /**
     * A remove_object action: the piece (or "carried", the piece of the carried_into trigger running it) is used up.
     *
     * @param {number} i event index
     * @param {string} ruleId rule id
     * @param {string} object the action's object
     */
    removeObject(i, ruleId, object) {
        const piece = object === 'carried' ? this.carriedPiece : object;
        if (piece !== null && piece !== '') {
            this.effects.push({event: i, rule: ruleId, 'do': 'remove_object', target: piece});
        }
    }

    /**
     * Put every meter back at its start, decaying at its own rate.
     */
    resetMeters() {
        this.meterState = new Map();
        this.meters.forEach((meter, id) => this.meterState.set(id, {value: meter.start, rate: meter.decay,
            bucket: meter.maxRate === null ? 0 : meter.maxRate * METER_WINDOW, filled: this.clock}));
    }

    /**
     * Let time run to a moment: meters decay (time pressure applied), and each threshold passed on the way down fires
     * its trigger at the moment it is passed, and each time of the room clock that comes its time_reached (once an
     * attempt; before a threshold passed at the same moment), all in time order. Never backwards; nothing after a fail.
     * However long the stretch, it ends in a bounded number of steps: see lookForRepeat().
     *
     * A meter that waits for the student stands still from AWAY_AFTER seconds after their last event.
     *
     * @param {number} to Seconds into the attempt.
     * @param {number} i Index of the event about to be processed (the number of events, after them).
     */
    advance(to, i) {
        const still = this.lastOwn + AWAY_AFTER;
        if (this.waiting && !this.quiet && !this.gone && to > still) {
            this.advanceTo(Math.max(still, this.clock), i);
            this.quiet = true;
        }
        this.advanceTo(to, i);
    }

    /**
     * As advance(), over a stretch in which the student is there or away all the time.
     *
     * @param {number} to Seconds into the attempt.
     * @param {number} i Index of the event about to be processed (the number of events, after them).
     */
    advanceTo(to, i) {
        this.beginStretch(to - this.clock);
        if (this.shared) {
            this.advanceShared(to, i);
            return;
        }
        this.advanceCore(to, i);
    }

    /**
     * What advance() does without a live room's meters (the whole of it then), or one stretch with no change of presence or of
     * the room's track.
     *
     * @param {number} to Seconds into the attempt.
     * @param {number} i Index of the event about to be processed.
     */
    advanceCore(to, i) {
        // A time due at the very moment reached still fires (several may share it).
        while (!this.stopped() && (to > this.clock || this.nextTime(to) !== null)) {
            let next = this.nextTime(to);
            this.meters.forEach((meter, id) => {
                const state = this.meterState.get(id);
                const rate = this.rateOf(id, state);
                if (rate <= 0) {
                    return;
                }
                meter.thresholds.forEach((threshold) => {
                    if (threshold.up || threshold.at >= state.value || threshold.at < meter.min) {
                        return;
                    }
                    const when = this.clock + (state.value - threshold.at) / rate;
                    if (when <= to && (next === null || when < next.when - 1e-9)) {
                        next = {when, meter: id, threshold};
                    }
                });
            });
            const until = next === null ? to : Math.max(this.clock, next.when);
            this.decayMeters(until - this.clock);
            this.clock = until;
            if (next === null) {
                return;
            }
            if (next.time !== undefined) {
                this.queue = [];
                this.timesFired.add(next.time);
                this.sightings = [];
                this.queue.push({on: 'time_reached', time: next.time});
                this.processQueue(i);
            } else {
                this.meterState.get(next.meter).value = next.threshold.at;
                this.passedByClock(next.meter, next.threshold.id, i, to);
            }
        }
    }

    /**
     * Start a stretch of time (from one event to the next, or to now): it may take MAX_STRETCH_STEPS
     * (MAX_ABSENCE_STEPS when it is longer than LONG_STRETCH), or a quarter of the steps the evaluation has left. With none
     * left it settles from the start.
     *
     * @param {number} [seconds] How long it is.
     */
    beginStretch(seconds = 0) {
        const left = Math.max(0, MAX_CLOCK_STEPS - this.clockSteps);
        this.allowance = this.clockSteps + Math.min(seconds > LONG_STRETCH ? MAX_ABSENCE_STEPS : MAX_STRETCH_STEPS,
            Math.floor(left / 4));
        this.looks = 0;
        // What was found at each threshold looked at since the last skip, and each meter's [lowest, highest] since then.
        this.sightings = [];
        this.ranges = new Map();
        // The meters the clock's rules changed since this stretch had its share: once it has settled they stand still.
        this.keptGoing = new Set();
        this.settled = this.clockSteps >= MAX_CLOCK_STEPS;
    }

    /**
     * A meter passed a threshold as time ran: its rules run, and count as the clock's steps.
     *
     * @param {string} meter The meter.
     * @param {string} threshold The threshold.
     * @param {number} i Index of the event about to be processed.
     * @param {number} horizon The second up to which nothing but the meters changes the room.
     */
    passedByClock(meter, threshold, i, horizon) {
        this.queue = [];
        this.byClock = true;
        this.crossed(meter, threshold);
        this.clockSteps += 1 + this.processQueue(i);
        this.byClock = false;
        if (!this.stopped()) {
            this.lookForRepeat(`${meter}|${threshold}`, horizon);
        }
    }

    /**
     * Once a stretch has had its share of steps: find the repeat the room is in (a timer that sets itself back up, several
     * of them, a meter others keep going), and let whole repeats go by at once. A repeat is the same thresholds in the same
     * order, twice in the same time, that leave everything as it was but for meters that moved on by the same amount; those
     * move on by that amount for each repeat, and never as far as a threshold, their minimum or their maximum: what
     * happens there is run step by step again. So a fail, an end or a task a meter leads to comes at its own second.
     *
     * What repeats says and shows nothing for the time that went by at once. When no repeat shows in MAX_LOOKS thresholds,
     * or the evaluation has no steps left, the stretch settles: the meters the clock's rules keep going stand still until
     * the next event, and all others run on, thresholds and all. A meter that nothing puts back up passes each of its
     * thresholds once, so that ends too. The PHP evaluator's look_for_repeat(), step by step.
     *
     * @param {string} key The meter and threshold passed.
     * @param {number} horizon The second up to which nothing but the meters changes the room.
     */
    lookForRepeat(key, horizon) {
        if (this.settled || this.clockSteps < this.allowance) {
            return;
        }
        if (this.looks >= MAX_LOOKS || this.clockSteps >= MAX_CLOCK_STEPS) {
            this.settled = true;
            this.sightings = [];
            return;
        }
        this.looks++;
        const {values, buckets} = this.meterValues();
        this.sightings.push({key, t: this.clock, state: this.roomAsText(), values, buckets, ranges: this.ranges,
            round: this.round});
        this.ranges = new Map(Array.from(values, ([id, value]) => [id, [value, value]]));
        const last = this.sightings.length - 1;
        for (let gap = 1; 2 * gap <= last; gap++) {
            if (this.isRepeat(last, gap)) {
                const time = this.nextTime(horizon);
                this.skipRepeats(last, gap, time === null ? horizon : Math.max(this.clock, time.when));
                return;
            }
        }
    }

    /**
     * Whether the last thresholds passed are the same as those before them, and left the room the same.
     *
     * @param {number} last The last sighting.
     * @param {number} gap How many thresholds a repeat has.
     * @returns {boolean}
     */
    isRepeat(last, gap) {
        const now = this.sightings[last];
        const before = this.sightings[last - gap];
        const first = this.sightings[last - 2 * gap];
        const time = now.t - before.t;
        if (now.key !== before.key || before.key !== first.key || time < SAME_TIME
                || Math.abs(time - (before.t - first.t)) > SAME_TIME
                || now.state !== before.state || before.state !== first.state) {
            return false;
        }
        for (const [id, value] of now.values) {
            const moved = value - before.values.get(id);
            if (Math.abs(moved - (before.values.get(id) - first.values.get(id))) > SAME_VALUE
                    || Math.abs(now.buckets.get(id) - before.buckets.get(id)) > SAME_VALUE) {
                return false;
            }
        }
        for (let k = 1; k < gap; k++) {
            if (this.sightings[last - k].key !== this.sightings[last - gap - k].key) {
                return false;
            }
        }
        return true;
    }

    /**
     * Let as many whole repeats go by at once as fit before the horizon and before a moving meter comes to a threshold, its
     * minimum or its maximum.
     *
     * @param {number} last The last sighting.
     * @param {number} gap How many thresholds the repeat has.
     * @param {number} horizon The second up to which nothing but the meters changes the room.
     */
    skipRepeats(last, gap, horizon) {
        const now = this.sightings[last];
        const before = this.sightings[last - gap];
        const time = now.t - before.t;
        const moves = new Map();
        let times = Math.floor((horizon - this.clock) / time);
        for (const [id, value] of now.values) {
            const move = round7(value - before.values.get(id));
            if (Math.abs(move) <= SAME_VALUE) {
                continue;
            }
            moves.set(id, move);
            const ranges = this.sightings.slice(-gap).map((sighting) => sighting.ranges.get(id));
            const low = Math.min(...ranges.map((range) => range[0]));
            const high = Math.max(...ranges.map((range) => range[1]));
            const meter = this.meters.get(id);
            for (const edge of [meter.min, meter.max, ...meter.thresholds.map((threshold) => threshold.at)]) {
                if (edge >= low && edge <= high) {
                    return;
                }
                if (move < 0 && edge < low) {
                    times = Math.min(times, Math.floor((low - edge) / -move) - 1);
                } else if (move > 0 && edge > high) {
                    times = Math.min(times, Math.floor((edge - high) / move) - 1);
                }
            }
        }
        if (times < 1) {
            return;
        }
        const until = Math.min(horizon, this.clock + times * time);
        this.round += (now.round - before.round) * times;
        this.meterState.forEach((state, id) => {
            state.value = round7(state.value + (moves.get(id) || 0) * times);
            state.filled += until - this.clock;
        });
        this.clock = until;
        this.sightings = [];
        this.ranges = new Map();
    }

    /**
     * Every meter's value now, and what its max_rate bucket holds.
     *
     * @returns {{values: Map<string, number>, buckets: Map<string, number>}}
     */
    meterValues() {
        const values = new Map();
        const buckets = new Map();
        this.meterState.forEach((state, id) => {
            const rate = this.meters.get(id).maxRate;
            values.set(id, state.value);
            buckets.set(id, rate === null ? 0
                : Math.min(rate * METER_WINDOW, state.bucket + rate * Math.max(0, this.clock - state.filled)));
        });
        return {values, buckets};
    }

    /**
     * Everything the clock's rules can change but the meters' values, as text to compare. Of the round only what a rule asks
     * for: past the last one named, one round is like another.
     *
     * @returns {string}
     */
    roomAsText() {
        return JSON.stringify([
            Array.from(this.hidden).sort(), Array.from(this.items).sort(), Array.from(this.pending).sort((a, b) => a - b),
            Array.from(this.people.keys()).sort().map((id) => [id, this.people.get(id)]),
            this.status, this.pointer, this.fired, this.finished, this.allReqFired, this.weather,
            Object.keys(this.dark).sort().map((id) => [id, this.dark[id]]),
            Array.from(this.meterState, ([id, state]) => [state.rate, this.rateOf(id, state)]),
            Math.min(this.round, this.roundCap), this.cards.states(),
        ]);
    }

    /**
     * Note a meter's value while a repeat is looked for, and that the clock's rules changed it.
     *
     * @param {string} id The meter.
     * @param {number} value Its value.
     * @param {boolean} [changed] Whether an action changed it (not only time).
     */
    noteValue(id, value, changed = false) {
        const range = this.ranges.get(id);
        if (range) {
            this.ranges.set(id, [Math.min(range[0], value), Math.max(range[1], value)]);
        }
        if (changed && this.byClock && this.clockSteps >= this.allowance) {
            this.keptGoing.add(id);
        }
    }

    /**
     * The room clock's next time not fired yet, if it comes by a moment.
     *
     * @param {number} to Seconds into the attempt.
     * @returns {{when: number, time: string}|null}
     */
    nextTime(to) {
        const time = this.times.find((t) => !this.timesFired.has(t.time));
        return time && time.when <= to ? {when: time.when, time: time.time} : null;
    }

    /**
     * Every meter down by its decay over some seconds (time pressure applied), never below its minimum.
     *
     * @param {number} seconds How long.
     */
    decayMeters(seconds) {
        this.meters.forEach((meter, id) => {
            const state = this.meterState.get(id);
            const rate = this.rateOf(id, state);
            if (rate > 0 && seconds > 0) {
                state.value = round7(Math.max(meter.min, state.value - rate * seconds));
                this.noteValue(id, state.value);
            }
        });
    }

    /**
     * Set a meter (kept within its range); each threshold it passes, in the order passed, fires its trigger.
     *
     * @param {string} id The meter.
     * @param {number} value Its new value.
     * @param {boolean} [limited] Whether max_rate holds it back (false only for a teacher preview's own set).
     */
    changeMeter(id, value, limited = true) {
        const meter = this.meters.get(id);
        const state = this.meterState.get(id);
        const old = state.value;
        let now = round7(Math.max(meter.min, Math.min(meter.max, value)));
        if (limited && now > old && meter.maxRate !== null) {
            // It rises no faster than max_rate: a bucket of max_rate x METER_WINDOW, refilled at max_rate a second.
            state.bucket = Math.min(meter.maxRate * METER_WINDOW,
                state.bucket + meter.maxRate * Math.max(0, this.clock - state.filled));
            state.filled = this.clock;
            const rise = Math.min(now - old, state.bucket);
            state.bucket = round7(state.bucket - rise);
            now = round7(old + rise);
        }
        state.value = now;
        this.noteValue(id, now, true);
        const passed = meter.thresholds.filter((t) => (t.up ? old < t.at && now >= t.at : old > t.at && now <= t.at));
        passed.sort((a, b) => (now >= old ? a.at - b.at : b.at - a.at));
        passed.forEach((threshold) => this.crossed(id, threshold.id));
    }

    /**
     * A meter passed a threshold: its trigger, and any meter_reached task waiting on it completes.
     *
     * @param {string} meter The meter.
     * @param {string} threshold The threshold.
     */
    crossed(meter, threshold) {
        this.queue.push({on: 'meter', meter, threshold});
        let done = false;
        this.objectives.forEach((objective, pos) => {
            if (objective.type === 'meter_reached' && objective.meter === meter && objective.threshold === threshold
                    && this.status[pos] === OBJECTIVE.AVAILABLE && this.mine(pos)) {
                if (objective.scope === 'room' && objective.credit !== 'present' && this.roomMode(meter)
                        && !this.contributed.has(meter)) {
                    // The room reached it: this visitor earns it at their first part in it while still past it.
                    this.pending.add(pos);
                    return;
                }
                this.complete(pos, objective.points);
                done = true;
            }
        });
        if (done) {
            this.unlockPass(true);
            if (!this.allReqFired && this.allRequiredCompleted()) {
                this.allReqFired = true;
                this.queue.push({on: 'all_required_completed'});
            }
        }
    }

    /**
     * The decay a second of a meter now: in a live room while present, the room's (its track, time pressure already
     * the room's), else its own rate times this student's time pressure; nothing for one the clock's rules keep going, once
     * the stretch has settled, and nothing for one that waits while the student is away.
     *
     * @param {string} id
     * @param {Object} state
     * @returns {number}
     */
    rateOf(id, state) {
        if (this.shared && this.roomMode(id)) {
            const point = this.trackPoint(id, this.clock);
            return point ? point[2] : 0;
        }
        const still = (this.settled && this.keptGoing.has(id)) || (this.meters.get(id).waits && (this.gone || this.quiet));
        return still ? 0 : state.rate * this.timePressure;
    }

    /**
     * Whether this visitor is in the live room at a moment.
     *
     * @param {number} t
     * @returns {boolean}
     */
    isPresent(t) {
        return this.shared.present.some(([from, to]) => from <= t && t < to);
    }

    /**
     * The last point of a room meter's track at or before a moment, or null.
     *
     * @param {string} id
     * @param {number} t
     * @returns {number[]|null}
     */
    trackPoint(id, t) {
        const list = this.shared.track.get(id) || [];
        let found = null;
        for (const point of list) {
            if (point[0] > t + 1e-9) {
                break;
            }
            found = point;
        }
        return found;
    }

    /**
     * The room's value of a room meter at a moment, from its track, or null before its first point.
     *
     * @param {string} id
     * @param {number} t
     * @returns {number|null}
     */
    roomAt(id, t) {
        const point = this.trackPoint(id, t);
        if (!point) {
            return null;
        }
        const meter = this.meters.get(id);
        return round7(Math.max(meter.min, Math.min(meter.max, point[1] - point[2] * Math.max(0, t - point[0]))));
    }

    /**
     * Whether a meter is the room's for this visitor now: a room meter, present, with a track.
     *
     * @param {string} id
     * @returns {boolean}
     */
    roomMode(id) {
        return !!this.shared && this.shared.ids.has(id) && this.isPresent(this.clock)
            && (this.shared.hold || this.trackPoint(id, this.clock) !== null);
    }

    /**
     * What advance() does in a live room: in stretches between the changes of presence and the room's checkpoints, at each of
     * which the room meters take the room's value (thresholds passed by the jump fire, in its direction).
     *
     * @param {number} to Seconds into the attempt.
     * @param {number} i Index of the event about to be processed.
     */
    advanceShared(to, i) {
        this.syncRoom(i);
        while (!this.stopped()) {
            let next = null;
            const consider = (t) => {
                if (t > this.clock + 1e-9 && t <= to && (next === null || t < next)) {
                    next = t;
                }
            };
            this.shared.present.forEach(([from, until]) => {
                consider(from);
                consider(until);
            });
            this.shared.track.forEach((list) => list.forEach((point) => consider(point[0])));
            this.advanceCore(next === null ? to : next, i);
            if (next === null || this.stopped()) {
                return;
            }
            this.sightings = [];
            this.syncRoom(i);
        }
    }

    /**
     * Take the room's values now: on coming into the live room and at each checkpoint. On leaving, the own value carries
     * on from the room's (it is already there), and a task waiting for this visitor's part is no longer waiting.
     *
     * @param {number} i Index of the event about to be processed.
     */
    syncRoom(i) {
        const present = this.isPresent(this.clock);
        if (!present && this.wasPresent) {
            this.pending.clear();
            // Leaving: a room collect's own count carries on from the room's.
            this.shared.cids.forEach((id) => {
                const pos = this.index.get(id);
                const point = this.trackPoint(`o:${id}`, this.clock);
                if (pos !== undefined && point) {
                    this.collectBase.set(pos, point[1] - this.collected[pos].size);
                }
            });
        }
        this.wasPresent = present;
        if (!present) {
            return;
        }
        this.queue = [];
        this.shared.cids.forEach((id) => {
            const pos = this.index.get(id);
            if (pos !== undefined && this.countRoomMode(id)) {
                this.checkRoomCollect(pos, true);
            }
        });
        this.shared.ids.forEach((id) => {
            const value = this.roomAt(id, this.clock);
            const state = this.meterState.get(id);
            if (value === null || Math.abs(value - state.value) < 1e-7) {
                return;
            }
            const meter = this.meters.get(id);
            const old = state.value;
            state.value = value;
            const passed = meter.thresholds.filter((t) => (t.up ? old < t.at && value >= t.at : old > t.at && value <= t.at));
            passed.sort((a, b) => (value >= old ? a.at - b.at : b.at - a.at));
            passed.forEach((threshold) => this.crossed(id, threshold.id));
        });
        if (this.queue.length) {
            this.processQueue(i);
        }
    }

    /**
     * A meter action on a room meter while this visitor is in the live room: the room's value is the driver's (the
     * track), so it is not changed here but listed (result shared.actions) for the browser to send to the driver; a rise
     * or a set by this visitor's own event is their part (credit). False when the meter is not the room's now.
     *
     * @param {number} i event index (the number of events, for the clock)
     * @param {string} what meter_add, meter_set or meter_decay
     * @param {Object} action the action
     * @returns {boolean} whether it was taken as the room's
     */
    roomAction(i, what, action) {
        const id = str(action.meter);
        if (!this.shared || !this.roomMode(id)) {
            return false;
        }
        const n = (this.actionCount.get(i) || 0) + 1;
        this.actionCount.set(i, n);
        const entry = {i: this.causeEvent ? i : -1, n: this.causeEvent ? n : this.sharedActions.length,
            cause: this.causeEvent ? 'event' : 'clock', 'do': what, meter: id, t: this.clock};
        const key = {'meter_add': 'amount', 'meter_set': 'value', 'meter_decay': 'rate'}[what];
        entry[key] = num(action[key], 0);
        this.sharedActions.push(entry);
        if (this.causeEvent && ((what === 'meter_add' && entry.amount > 0) || what === 'meter_set')) {
            this.contributed.add(id);
            this.completePending(id);
        }
        return true;
    }

    /**
     * Tasks the room reached before this visitor's first part in them: earned now if the meter is still past it.
     *
     * @param {string} id The meter.
     */
    completePending(id) {
        let done = false;
        Array.from(this.pending).forEach((pos) => {
            const objective = this.objectives[pos];
            if (objective.type !== 'meter_reached' || objective.meter !== id) {
                return;
            }
            this.pending.delete(pos);
            const threshold = this.meters.get(id).thresholds.find((t) => t.id === objective.threshold);
            const value = this.meterState.get(id).value;
            if (threshold && this.status[pos] === OBJECTIVE.AVAILABLE
                    && (threshold.up ? value >= threshold.at : value <= threshold.at)) {
                this.complete(pos, objective.points);
                done = true;
            }
        });
        if (done) {
            this.unlockPass(true);
            if (!this.allReqFired && this.allRequiredCompleted()) {
                this.allReqFired = true;
                this.queue.push({on: 'all_required_completed'});
            }
        }
    }

    /**
     * Events handled apart from tasks and rules: a teacher preview's (previewstate.js: a meter set or a task marked
     * done, in the page only), an item shown that the student does not hold (DESIGN-carry-and-show §3: counted for
     * nothing) and a claim of a role (stage 3).
     *
     * @param {number} i event index
     * @param {Object} event normalised event
     * @returns {boolean} whether the event was handled here
     */
    handledApart(i, event) {
        if (event.verb === PREVIEW_VERB) {
            this.eventStatus.push(STATUS.APPLIED);
            this.previewed(i, event);
            return true;
        }
        if (this.showsUnheld(event)) {
            this.eventStatus.push(STATUS.REFUSED);
            return true;
        }
        if (event.verb === 'interacted' && event.type === 'object' && event.related !== '') {
            // A reply that counts (scriptedSource() count): once on each line.
            const key = event.id + '\n' + event.related;
            if (this.countedOn.has(key)) {
                this.eventStatus.push(STATUS.IGNORED);
                return true;
            }
            this.countedOn.add(key);
        }
        if (this.roles.size > 0 && event.verb === 'took_role' && event.type === 'role') {
            this.claim(i, event);
            return true;
        }
        return false;
    }

    /**
     * The roles held now: alone (never in a live room) every role unless roles_alone is one; else the claimed one.
     *
     * @returns {Set<string>}
     */
    heldRoles() {
        if (this.alone && this.rolesAlone === 'all') {
            return new Set(this.roles.keys());
        }
        return new Set(this.claimed === null ? [] : [this.claimed]);
    }

    /**
     * Whether a task is this student's now: it has no roles, or one of them is held.
     *
     * @param {number} pos
     * @returns {boolean}
     */
    mine(pos) {
        if (!this.cards.isDrawn(this.objectives[pos].id)) {
            return false;
        }
        const roles = this.objectives[pos].roles;
        if (!roles.length || this.roles.size === 0) {
            return true;
        }
        const held = this.heldRoles();
        return roles.some((role) => held.has(role));
    }

    /**
     * Note this visitor's part in each together it matches and fire those that now hold (evaluator.php together_seen()):
     * at least `people` distinct people made a part in the last `within` seconds, this visitor one of them. The browser
     * has no others' parts, so here it holds only for a student who "can do group tasks alone" (option groupalone); the
     * server's own replay decides for a group. A firing spends the parts up to then; a task completes, a trigger is
     * queued.
     *
     * @param {string} who '' this visitor
     * @param {Object} event normalised event
     * @returns {boolean} whether any fired
     */
    togetherSeen(who, event) {
        if (!this.together.size) {
            return false;
        }
        const t = event.t === null || event.t === undefined ? this.clock : event.t;
        const inroom = !!this.shared && !this.alone && this.isPresent(t);
        if (!inroom && !(who === '' && this.groupAlone)) {
            return false;
        }
        let fired = false;
        this.together.forEach((def, key) => {
            if (!togetherMatch(def, event)) {
                return;
            }
            const pos = key[0] === 'o' ? Number(key.slice(2)) : null;
            if (pos !== null && (this.status[pos] !== OBJECTIVE.AVAILABLE || !this.mine(pos))) {
                return;
            }
            const spent = this.togetherSpent.has(key) ? this.togetherSpent.get(key) : -Infinity;
            const from = Math.max(t - def.within, spent);
            const log = (this.togetherLog.get(key) || []).filter(([, at]) => at >= from - 1e-9 && at > spent);
            log.push([who, t]);
            const people = new Set(log.map(([by]) => by));
            if (!people.has('') || (people.size < def.people && !this.groupAlone)) {
                this.togetherLog.set(key, log);
                return;
            }
            this.togetherSpent.set(key, t);
            this.togetherLog.set(key, []);
            fired = true;
            if (pos !== null) {
                this.complete(pos, this.objectives[pos].points);
            } else {
                this.queue.push({on: 'together', key});
            }
        });
        return fired;
    }

    /**
     * This visitor's role at a moment, by its applied claims (null before the first).
     *
     * @param {number} t
     * @returns {string|null}
     */
    ownRoleAt(t) {
        let role = null;
        this.claimHistory.forEach(([when, id]) => {
            if (when <= t) {
                role = id;
            }
        });
        return role;
    }

    /**
     * Others present in the live room at a moment who hold a role: each other's last claim at or before it that the claim
     * rules accept, replayed in order (evaluator.php others_roles(): a claim of an unknown role, or of one full then,
     * leaves the other its role). The browser has no others, so only the server counts them.
     *
     * @param {string} role
     * @param {number} t
     * @returns {number}
     */
    othersHolding(role, t) {
        const others = this.shared && Array.isArray(this.shared.others) ? this.shared.others : [];
        const last = new Map();
        others.forEach((event) => {
            if (event.verb !== 'took_role' || event.type !== 'role' || event.t === null || event.t > t
                    || !this.roles.has(event.id) || last.get(event.by) === event.id) {
                return;
            }
            const max = this.roles.get(event.id).max;
            if (max > 0) {
                let holders = this.ownRoleAt(event.t) === event.id && this.isPresent(event.t) ? 1 : 0;
                last.forEach((id, by) => {
                    holders += by !== event.by && id === event.id ? 1 : 0;
                });
                if (holders >= max) {
                    return;
                }
            }
            last.set(event.by, event.id);
        });
        let n = 0;
        last.forEach((id) => {
            if (id === role) {
                n++;
            }
        });
        return n;
    }

    /**
     * A claim of a role (took_role): applied (the role is held from now), ignored (already held) or refused (no such
     * role; a part in a role task already made; full in the live room). Its triggers and the unlock pass follow.
     *
     * @param {number} i event index
     * @param {Object} event the normalised took_role event
     */
    claim(i, event) {
        const role = event.id;
        let status = STATUS.APPLIED;
        if (!this.roles.has(role)) {
            status = STATUS.REFUSED;
        } else if (this.claimed === role) {
            status = STATUS.IGNORED;
        } else if (this.roleContributed) {
            status = STATUS.REFUSED;
        } else if (!this.alone && this.roles.get(role).max > 0 && this.isPresent(this.clock)
                && this.othersHolding(role, this.clock) >= this.roles.get(role).max) {
            status = STATUS.REFUSED;
        }
        this.eventStatus.push(status);
        if (status === STATUS.APPLIED) {
            this.claimed = role;
            this.claimHistory.push([this.clock, role]);
            // Tasks of the role given up go back to locked (no progress: no part was made in a role task).
            this.objectives.forEach((objective, pos) => {
                if (objective.roles.length && this.status[pos] === OBJECTIVE.AVAILABLE && !this.mine(pos)) {
                    this.status[pos] = OBJECTIVE.LOCKED;
                }
            });
        }
        // Applied, ignored or refused, the claim's own triggers and the unlock pass run (evaluator.php claim_role()).
        this.queue = [{on: 'event', event}];
        this.unlockPass(true);
        if (!this.allReqFired && this.allRequiredCompleted()) {
            this.allReqFired = true;
            this.queue.push({on: 'all_required_completed'});
        }
        this.causeEvent = true;
        this.processQueue(i);
        this.causeEvent = false;
    }

    /**
     * Build the result from the current run state (§4.4.1 Outputs).
     *
     * @returns {Object} the shape of evaluation_result::to_array()
     */
    result() {
        const objectives = {};
        let maxPoints = 0;
        const notyours = [];
        const notdrawn = [];
        const withdrawn = [];
        this.objectives.forEach((objective, pos) => {
            const yours = this.mine(pos);
            if (!this.cards.isDrawn(objective.id)) {
                notdrawn.push(objective.id);
            } else if (!yours) {
                notyours.push(objective.id);
            } else if (this.isWithdrawn(pos)) {
                withdrawn.push(objective.id);
            } else {
                maxPoints += objective.points;
            }
            objectives[objective.id] = {
                status: yours ? this.status[pos] : OBJECTIVE.LOCKED,
                earned: yours ? this.earnedOf(pos) : 0,
                points: objective.points,
                required: objective.required,
                hintsused: this.hintsUsed[pos].size,
                ...(yours && this.banked.has(pos) ? {before: true} : {}),
                ...(yours && this.placed.has(pos) ? {placed: true} : {}),
            };
        });
        maxPoints = round7(maxPoints);
        const earnedPoints = this.earnedPoints();
        const {done, total} = this.requiredCounts(true);
        let score = 0;
        if (maxPoints > 0) {
            score = round5(earnedPoints / maxPoints);
        } else if (total > 0) {
            score = round5(done / total);
        }
        const hidden = Array.from(new Set([...this.hidden, ...this.cards.heldBack()]));
        hidden.sort((a, b) => {
            if (a === b) {
                return 0;
            }
            return a < b ? -1 : 1;
        });
        return {
            eventstatus: this.eventStatus.slice(),
            objectives,
            earnedpoints: earnedPoints,
            maxpoints: maxPoints,
            score,
            requireddone: done,
            requiredtotal: total,
            finished: this.finished,
            allrequiredcompleted: total > 0 && done === total,
            hidden,
            effects: this.effects.slice(),
            houserules: Object.fromEntries(Array.from(this.houseRules, ([id, rule]) => [id, {...rule}])),
            meters: Object.fromEntries(Array.from(this.meterState, ([id, state]) => [id, round7(state.value)])),
            failed: this.failed,
            ended: this.ended,
            items: Array.from(this.items).sort(), // Ids are a-z, 0-9 and _: byte order, as the server's.
            ...(this.shared ? {shared: this.sharedResult()} : {}),
            ...(this.roles.size > 0 ? {roles: {held: Array.from(this.heldRoles()).sort(), notyours: notyours.sort(),
                claimed: this.claimed, alone: this.alone}} : {}),
            // Only once a rule has set the weather, so a result without one keeps today's shape (evaluation_result).
            ...(this.weather === null ? {} : {weather: this.weather}),
            ...(Object.keys(this.dark).length ? {dark: this.dark} : {}),
            ...(this.people.size ? {people: Object.fromEntries(this.people)} : {}),
            ...(this.startedAgain ? {again: {round: this.round, ...this.startedAgain}} : {}),
            ...(withdrawn.length ? {withdrawn: withdrawn.sort()} : {}),
            // Only in a graph with shuffles: the orders drawn, how far they are, and the tasks that are not in the game.
            ...(this.cards.defs.size ? {shuffles: this.cards.states(), notdrawn: notdrawn.sort()} : {}),
        };
    }

    /**
     * The result's shared part: the room meters this visitor has played a part in, the room's values now (while in the
     * live room), and this visitor's actions on them (for the driver).
     *
     * @returns {Object}
     */
    sharedResult() {
        const room = {};
        const collect = {};
        if (this.isPresent(this.clock)) {
            this.shared.ids.forEach((id) => {
                const value = this.roomAt(id, this.clock);
                if (value !== null) {
                    room[id] = value;
                }
            });
            this.shared.cids.forEach((id) => {
                const point = this.trackPoint(`o:${id}`, this.clock);
                if (point) {
                    collect[id] = point[1];
                }
            });
        }
        return {contributed: Array.from(this.contributed).sort(), room, collect,
            actions: this.sharedActions.map((a) => ({...a}))};
    }
}

/**
 * Whether a trigger matches a rule's "on" definition.
 *
 * @param {Object} trigger queued trigger
 * @param {Object} on rule trigger definition
 * @returns {boolean}
 */
const triggerMatches = (trigger, on) => { // eslint-disable-line complexity
    const kind = on.on;
    if (kind !== trigger.on) {
        return false;
    }
    switch (kind) {
        case 'event':
            for (const field of ['verb', 'type', 'id']) {
                if (on[field] !== undefined && on[field] !== null && str(on[field]) !== trigger.event[field]) {
                    return false;
                }
            }
            return true;
        case 'objective_completed':
        case 'objective_unlocked':
            // One that waits for several tasks: Run.lastDone().
            return str(on.objective) === trigger.objective && !(kind === 'objective_completed' && Array.isArray(on.and));
        case 'meter':
            return str(on.meter) === trigger.meter && str(on.threshold) === trigger.threshold;
        case 'carried_into': {
            const object = str(on.object);
            return str(on.zone) === trigger.zone && (object === trigger.piece || object === groupOf(trigger.piece));
        }
        case 'laid_wrong':
            // A rule that names the thing answers for it instead of the ones that name none (compile(): _named).
            return namesWrong(on, trigger) && !asList(on._named).some((other) => namesWrong(other, trigger));
        case 'time_reached':
            return str(on.time) === trigger.time;
        case 'together':
            return on._key === trigger.key;
        case 'card_done':
            return str(on.shuffle) === trigger.shuffle && (!isGiven(on.card) || str(on.card) === trigger.card)
                && (!isGiven(on.place) || (on.place === 'last' ? trigger.last : on.place === trigger.place));
        case 'start':
        case 'all_required_completed':
            return true;
    }
    return false;
};

/**
 * Run a graph over a list of events.
 *
 * @param {Object} graph decoded vrroom-graph/1
 * @param {Object[]} events §4.4.1 events in order
 * @param {Object} options {retry, retrypenalty} (see Run)
 * @returns {Run}
 */
const runEvents = (graph, events, options = {}) => {
    const run = new Run(compile(graph), options);
    const list = asList(events);
    list.forEach((event, i) => run.process(i, normaliseEvent(event)));
    return run;
};

/**
 * Evaluate a graph against an ordered event list.
 *
 * @param {Object} graph decoded, validated vrroom-graph/1
 * @param {Object[]} events §4.4.1 events {verb, type, id, scene, fraction} in order
 * @param {Object} options {retry, retrypenalty}: the activity's question mode (none = one try per question)
 * @returns {Object} same shape as \mod_vrroom\local\graph\evaluation_result::to_array()
 */
export const evaluate = (graph, events, options = {}) => {
    const run = runEvents(graph, events, options);
    if (options && isNum(options.now)) {
        run.advance(options.now, asList(events).length);
    }
    return run.result();
};

/**
 * What a candidate event would do after the given events: its status, whether its task is still locked (with
 * rules_while_locked it is not refused then), and how many actions it makes the rules run.
 *
 * @param {Object} graph decoded, validated vrroom-graph/1
 * @param {Object[]} events events already accepted, in order
 * @param {Object} event the candidate event
 * @param {Object} options as classify()
 * @returns {Object} {status, locked, ran}
 */
export const weigh = (graph, events, event, options = {}) => {
    // Processed exactly as evaluate() would process it: a delivery's refusal depends on the run, not only on matches.
    const run = runEvents(graph, events, options);
    run.atLocked = false;
    run.lastRan = 0;
    run.process(asList(events).length, normaliseEvent(event));
    return {status: run.eventStatus[run.eventStatus.length - 1], locked: run.atLocked, ran: run.lastRan};
};

/**
 * Status a candidate event would get after the given events (§4.4.1 Classify): the status evaluate() records for it.
 *
 * @param {Object} graph decoded, validated vrroom-graph/1
 * @param {Object[]} events events already accepted, in order
 * @param {Object} event the candidate event
 * @param {Object} options {retry, retrypenalty}: the activity's question mode (none = one try per question)
 * @returns {string} a STATUS value
 */
export const classify = (graph, events, event, options = {}) => weigh(graph, events, event, options).status;

/**
 * Whether a value is a valid id string.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isId = (value) => typeof value === 'string' && ID_PATTERN.test(value);

/**
 * Whether a value is a list of distinct valid ids.
 *
 * @param {*} value
 * @param {boolean} allowEmpty whether an empty list is accepted
 * @returns {boolean}
 */
const isIdList = (value, allowEmpty) => {
    if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
        return false;
    }
    const seen = new Set();
    for (const id of value) {
        if (!isId(id) || seen.has(id)) {
            return false;
        }
        seen.add(id);
    }
    return true;
};

/**
 * Whether a value is a finite JSON number.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isFiniteNumber = (value) => isNum(value) && Number.isFinite(value);

/**
 * Whether an object has an own property.
 *
 * @param {Object} object
 * @param {string} key
 * @returns {boolean}
 */
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * Validate an objective's hints list.
 *
 * @param {*} hints the objective's hints value
 * @param {*} type the objective's type value
 * @param {string} where path for messages
 * @param {Set} hintIds hint ids over all objectives seen so far, added to
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateHints = (hints, type, where, hintIds, errors) => {
    if (!Array.isArray(hints) || hints.length > MAX_HINTS) {
        errors.push({key: 'graphcheck_hints', a: {where: `${where}.hints`, max: MAX_HINTS}});
        return;
    }
    if (type === 'sequence' && hints.length > 0) {
        errors.push({key: 'graphcheck_hintssequence', a: `${where}.hints`});
        return;
    }
    hints.forEach((hint, j) => {
        if (!isObject(hint)) {
            errors.push({key: 'graphcheck_notobject', a: `${where}.hints[${j}]`});
            return;
        }
        const hintId = hint.id;
        if (!isId(hintId)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.hints[${j}].id`});
        } else if (hintIds.has(hintId)) {
            errors.push({key: 'graphcheck_duphint', a: hintId});
        } else {
            hintIds.add(hintId);
        }
        const text = hint.text;
        if (typeof text !== 'string' || text === '' || [...text].length > MAX_HINT_TEXT) {
            errors.push({key: 'graphcheck_textlength', a: {where: `${where}.hints[${j}].text`, max: MAX_HINT_TEXT}});
        }
        if (has(hint, 'penalty') && (!isFiniteNumber(hint.penalty) || hint.penalty < 0)) {
            errors.push({key: 'graphcheck_notnegative', a: `${where}.hints[${j}].penalty`});
        }
    });
};

/**
 * Validate the other tasks a rule waits for: it starts when all are done.
 *
 * @param {Object} on trigger definition
 * @param {string} where path of the list, for messages
 * @param {Map} types objective id => type
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateAnd = (on, where, types, errors) => {
    const others = on.and;
    if (!Array.isArray(others) || !others.length || others.length > MAX_AND || others.includes(on.objective)
        || new Set(others).size !== others.length) {
        errors.push({key: 'graphcheck_andtasks', a: {where: where, max: MAX_AND}});
        return;
    }
    others.forEach((ref, i) => {
        if (!isId(ref)) {
            errors.push({key: 'graphcheck_notid', a: `${where}[${i}]`});
        } else if (!types.has(ref)) {
            errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}[${i}]`, ref}});
        }
    });
};

/**
 * Validate a rule trigger.
 *
 * @param {*} on trigger definition
 * @param {string} where path for messages
 * @param {Map} types objective id => type
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @param {Map} shuffles shuffle id => Set of its cards' ids
 */
const validateTrigger = (on, where, types, meters, errors, shuffles = new Map()) => { // eslint-disable-line complexity
    if (!isObject(on)) {
        errors.push({key: 'graphcheck_notobject', a: where});
        return;
    }
    const kind = on.on;
    if (typeof kind !== 'string' || !TRIGGERS.includes(kind)) {
        errors.push({key: 'graphcheck_unknowntrigger', a: `${where}.on`});
        return;
    }
    switch (kind) {
        case 'event':
            validateEventTrigger(on, where, errors);
            break;
        case 'objective_completed':
        case 'objective_unlocked': {
            validateObjectiveRef(on.objective, where, types, errors);
            if (kind === 'objective_completed' && Object.hasOwn(on, 'and')) {
                validateAnd(on, `${where}.and`, types, errors);
            }
            break;
        }
        case 'meter':
            validateMeterRef(on, where, meters, true, errors);
            break;
        case 'carried_into':
            validateCarriedInto(on, where, errors);
            break;
        case 'laid_wrong':
            // A thing let go in the goal of another: one thing or any, in one zone or in any.
            if (isGiven(on.object) && (typeof on.object !== 'string' || !PIECE_PATTERN.test(on.object))) {
                errors.push({key: 'graphcheck_notid', a: `${where}.object`});
            }
            if (isGiven(on.zone) && !isId(on.zone)) {
                errors.push({key: 'graphcheck_notid', a: `${where}.zone`});
            }
            validateMinInterval(on, where, errors);
            break;
        case 'time_reached':
            if (typeof on.time !== 'string' || !TIME_NAME_PATTERN.test(on.time)) {
                errors.push({key: 'graphcheck_timename', a: `${where}.time`});
            }
            break;
        case 'together':
            validateTogether(on, where, errors);
            break;
        case 'card_done': {
            const cards = shuffles.get(on.shuffle);
            if (!cards) {
                errors.push({key: 'graphcheck_unknownshuffle', a: {where: `${where}.shuffle`, ref: str(on.shuffle)}});
                break;
            }
            if (isGiven(on.card) && !cards.has(on.card)) {
                errors.push({key: 'graphcheck_shufflecard', a: `${where}.card`});
            }
            if (isGiven(on.place) && on.place !== 'last'
                    && (!Number.isInteger(on.place) || on.place < 1 || on.place > cards.size)) {
                errors.push({key: 'graphcheck_shuffleplace', a: `${where}.place`});
            }
            break;
        }
    }
};

/**
 * Validate what a card holds: its things (ids and numbers) and its words (graph_validator validate_card_fields()).
 *
 * @param {Object} card the card
 * @param {string} where path of the card
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateCardFields = (card, where, errors) => {
    const seen = new Set();
    ['things', 'words'].filter((list) => isGiven(card[list])).forEach((list) => {
        if (!isObject(card[list]) && !(Array.isArray(card[list]) && !card[list].length)) {
            errors.push({key: 'graphcheck_notobject', a: `${where}.${list}`});
            return;
        }
        Object.entries(card[list]).forEach(([key, value]) => {
            const right = list === 'words' ? typeof value === 'string' && Array.from(value).length <= MAX_WORDS
                : isFiniteNumber(value) || (typeof value === 'string' && THING.test(value));
            if (!KEY.test(key) || !right || seen.has(key) || seen.size >= MAX_KEYS) {
                errors.push({key: 'graphcheck_shufflekey', a: `${where}.${list}.${key}`});
            }
            seen.add(key);
        });
    });
};

/**
 * Validate one card of a shuffle.
 *
 * @param {*} card the card
 * @param {string} where path of the card
 * @param {Map} types objective id => type
 * @param {{ids: Set, tasks: Set}} seen the shuffle's cards and every shuffle's tasks so far, filled here
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateCard = (card, where, types, seen, errors) => {
    if (!isObject(card)) {
        errors.push({key: 'graphcheck_notobject', a: where});
        return;
    }
    if (!isId(card.id)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.id`});
    } else if (seen.ids.has(card.id)) {
        errors.push({key: 'graphcheck_notunique', a: `${where}.id`});
    } else {
        seen.ids.add(card.id);
    }
    if (isGiven(card.task)) {
        if (!isId(card.task)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.task`});
        } else if (!types.has(card.task)) {
            errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}.task`, ref: card.task}});
        } else if (seen.tasks.has(card.task)) {
            errors.push({key: 'graphcheck_shuffletask', a: `${where}.task`});
        }
        seen.tasks.add(card.task);
    }
    if (isGiven(card.shows) && !isIdList(card.shows, true)) {
        errors.push({key: 'graphcheck_idarray', a: `${where}.shows`});
    }
    validateCardFields(card, where, errors);
};

/**
 * Validate how a shuffle is drawn: how many cards, the first and the last, and whether what the draw may swap is worth the same.
 *
 * @param {Object} shuffle the shuffle, its cards checked
 * @param {string} where path of the shuffle
 * @param {Array} objectives the graph's objectives
 * @param {Set} ids its cards
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateDraw = (shuffle, where, objectives, ids, errors) => {
    const ends = ['first', 'last'].filter((end) => isGiven(shuffle[end]));
    ends.forEach((end) => {
        if (!ids.has(shuffle[end]) || (end === 'last' && shuffle.last === shuffle.first)) {
            errors.push({key: 'graphcheck_shufflecard', a: `${where}.${end}`});
        }
    });
    const least = Math.max(1, ends.length);
    const cards = shuffle.cards.filter(isObject);
    if (isGiven(shuffle.take) && (!Number.isInteger(shuffle.take) || shuffle.take < least || shuffle.take > cards.length)) {
        errors.push({key: 'graphcheck_shuffletake', a: {where: `${where}.take`, min: least, max: cards.length}});
    }
    if (isGiven(shuffle.reveal) && !['next', 'all'].includes(shuffle.reveal)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.reveal`});
    }
    ['clears', 'same'].filter((key) => isGiven(shuffle[key]) && typeof shuffle[key] !== 'boolean')
        .forEach((key) => errors.push({key: 'graphcheck_notbool', a: `${where}.${key}`}));
    if (shuffle.reveal !== 'all' && cards.some((card) => !isGiven(card.task))) {
        errors.push({key: 'graphcheck_shuffleeach', a: where});
    }
    if (Number.isInteger(shuffle.take) && shuffle.take < cards.length) {
        const worth = cards.filter((card) => card.id !== shuffle.first && card.id !== shuffle.last).map((card) => {
            const task = objectives.find((one) => isObject(one) && isGiven(card.task) && one.id === card.task);
            return task ? `${num(task.points, 0)} ${task.required === true}` : '';
        });
        if (new Set(worth).size > 1) {
            errors.push({key: 'graphcheck_shufflesame', a: where});
        }
    }
};

/**
 * Validate the graph's shuffles (graph_validator validate_shuffles(), the same messages).
 *
 * @param {Object} graph the graph
 * @param {Array} objectives its objectives
 * @param {Map} types objective id => type
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {Map} shuffle id => Set of its cards' ids
 */
const validateShuffles = (graph, objectives, types, errors) => {
    const known = new Map();
    if (!has(graph, 'shuffles')) {
        return known;
    }
    if (!Array.isArray(graph.shuffles) || graph.shuffles.length > MAX_SHUFFLES) {
        errors.push({key: 'graphcheck_shuffles', a: MAX_SHUFFLES});
        return known;
    }
    const tasks = new Set();
    graph.shuffles.forEach((shuffle, k) => {
        const where = `shuffles[${k}]`;
        if (!isObject(shuffle)) {
            errors.push({key: 'graphcheck_notobject', a: where});
            return;
        }
        const ids = new Set();
        if (!isId(shuffle.id)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.id`});
        } else if (DIGITS_PATTERN.test(shuffle.id)) {
            errors.push({key: 'graphcheck_alldigits', a: `${where}.id`});
        } else if (known.has(shuffle.id)) {
            errors.push({key: 'graphcheck_notunique', a: `${where}.id`});
        } else {
            known.set(shuffle.id, ids);
        }
        if (isGiven(shuffle.name) && typeof shuffle.name !== 'string') {
            errors.push({key: 'graphcheck_notstring', a: `${where}.name`});
        }
        if (!Array.isArray(shuffle.cards) || !shuffle.cards.length || shuffle.cards.length > MAX_CARDS) {
            errors.push({key: 'graphcheck_shufflecards', a: {where: `${where}.cards`, max: MAX_CARDS}});
            return;
        }
        shuffle.cards.forEach((card, c) => validateCard(card, `${where}.cards[${c}]`, types, {ids, tasks}, errors));
        validateDraw(shuffle, where, objectives, ids, errors);
    });
    objectives.forEach((objective, k) => {
        if (isObject(objective) && objective.type === 'sequence' && asList(objective.steps).some((ref) => tasks.has(ref))) {
            errors.push({key: 'graphcheck_shufflestep', a: `objectives[${k}].steps`});
        }
    });
    return known;
};

/**
 * Validate the card references of an action (graph_validator validate_card_refs()): no more than MAX_REFS, and some card must have
 * them all.
 *
 * @param {*} action the action
 * @param {string} where path of the action
 * @param {Map} defs shufflesOf() the graph
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {boolean} whether the action itself can be checked
 */
const validateCardRefs = (action, where, defs, errors) => {
    const refs = cardRefs(action);
    if (refs.length > MAX_REFS) {
        errors.push({key: 'graphcheck_shufflerefs', a: {where, max: MAX_REFS}});
        return false;
    }
    const before = errors.length;
    refs.forEach(({ref, parts}) => {
        const def = parts ? defs.get(parts[0]) : undefined;
        if (parts && !def) {
            errors.push({key: 'graphcheck_unknownshuffle', a: {where, ref: parts[0]}});
        } else if (!parts || (!parts[1] && !Array.from(def.cards.values()).some((card) => card.fields.has(parts[3])))) {
            errors.push({key: 'graphcheck_shuffleref', a: {where, ref}});
        }
    });
    if (!refs.length || variants(action, defs).length) {
        return true;
    }
    if (errors.length === before) {
        // Each is on a card, but no card has them all.
        errors.push({key: 'graphcheck_shuffleref', a: {where, ref: Array.from(new Set(refs.map(({ref}) => ref))).join(' ')}});
    }
    return false;
};

/**
 * Validate a together task or trigger (graph_validator validate_together(), the same messages): objects and/or zones,
 * within 1-30 s, people an integer 2-8.
 *
 * @param {Object} node the task or trigger
 * @param {string} where error prefix
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateTogether = (node, where, errors) => {
    let any = false;
    ['objects', 'zones'].forEach((field) => {
        if (!has(node, field)) {
            return;
        }
        if (!isIdList(node[field], false)) {
            errors.push({key: 'graphcheck_distinctids', a: `${where}.${field}`});
        }
        any = true;
    });
    if (!any) {
        errors.push({key: 'graphcheck_togetherwhat', a: where});
    }
    if (has(node, 'within') && (!isNum(node.within) || node.within < 1 || node.within > 30)) {
        errors.push({key: 'graphcheck_togetherwithin', a: `${where}.within`});
    }
    if (has(node, 'people') && (!Number.isInteger(node.people) || node.people < 2 || node.people > 8)) {
        errors.push({key: 'graphcheck_togetherpeople', a: `${where}.people`});
    }
};

/**
 * Validate an event trigger: its verb, type and id, each optional.
 *
 * @param {Object} on the trigger
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateEventTrigger = (on, where, errors) => {
    if (has(on, 'verb') && on.verb !== null && (typeof on.verb !== 'string' || !VERBS.includes(on.verb))) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.verb`});
    }
    if (has(on, 'type') && on.type !== null && (typeof on.type !== 'string' || !OBJECT_TYPES.includes(on.type))) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.type`});
    }
    if (has(on, 'id') && on.id !== null && !isId(on.id)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.id`});
    }
};

/**
 * Validate a carried_into trigger: a piece or group (object), a zone, an optional min_interval and list-view label.
 *
 * @param {Object} on the trigger
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateCarriedInto = (on, where, errors) => {
    if (typeof on.object !== 'string' || !PIECE_PATTERN.test(on.object)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.object`});
    }
    if (!isId(on.zone)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.zone`});
    }
    validateMinInterval(on, where, errors);
    // What the list view's button says (else "Carry <thing> to <zone>").
    if (Object.hasOwn(on, 'label') && (typeof on.label !== 'string' || on.label.trim() === ''
            || Array.from(on.label).length > MAX_CARRY_LABEL)) {
        errors.push({key: 'graphcheck_textlength', a: {where: `${where}.label`, max: MAX_CARRY_LABEL}});
    }
};

/**
 * Validate a collect task: its targets, its count and, when its pieces are delivered into a zone, that zone.
 *
 * @param {Object} objective the objective
 * @param {string} where error prefix
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateCollect = (objective, where, errors) => {
    const targets = objective.targets;
    if (!isIdList(targets, false)) {
        errors.push({key: 'graphcheck_distinctids', a: `${where}.targets`});
        return;
    }
    // Delivered into a zone (into), each delivery counts: the count may exceed the targets.
    const into = objective.into !== undefined && objective.into !== null;
    const count = objective.count;
    if (!Number.isInteger(count) || count < 1 || (!into && count > targets.length)) {
        errors.push({key: into ? 'graphcheck_integerpositive' : 'graphcheck_counttargets', a: `${where}.count`});
    }
    if (into && !isId(objective.into)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.into`});
    }
    validateMinInterval(objective, where, errors);
};

/**
 * Validate an optional min_interval: seconds before the same piece's next delivery into the same zone counts.
 *
 * @param {Object} node the trigger or objective
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateMinInterval = (node, where, errors) => {
    const value = node.min_interval;
    if (value === undefined || value === null) {
        return;
    }
    if (!isFiniteNumber(value) || value < 0 || value > MAX_MIN_INTERVAL) {
        errors.push({key: 'graphcheck_numberfromzero', a: {where: `${where}.min_interval`, max: MAX_MIN_INTERVAL}});
    }
};

/**
 * Validate a reference to a meter (and to one of its thresholds).
 *
 * @param {Object} node the objective, trigger or action holding meter (and threshold)
 * @param {string} where path for messages
 * @param {Map} meters meter id => Set of threshold ids
 * @param {boolean} threshold whether a threshold is named too
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateMeterRef = (node, where, meters, threshold, errors) => {
    const ref = node.meter;
    if (!isId(ref)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.meter`});
        return;
    }
    if (!meters.has(ref)) {
        errors.push({key: 'graphcheck_unknownmeter', a: {where: `${where}.meter`, ref}});
        return;
    }
    if (!threshold) {
        return;
    }
    const tid = node.threshold;
    if (!isId(tid)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.threshold`});
    } else if (!meters.get(ref).has(tid)) {
        errors.push({key: 'graphcheck_unknownthreshold', a: {where: `${where}.threshold`, threshold: tid, meter: ref}});
    }
};

/**
 * Validate one meter's thresholds.
 *
 * @param {*} list the thresholds value
 * @param {string} where path of the meter
 * @param {boolean} range whether min and max are good (each at is checked against them)
 * @param {number} min
 * @param {number} max
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {Set} the threshold ids, the first of a repeated one kept
 */
const validateThresholds = (list, where, range, min, max, errors) => {
    const ids = new Set();
    if (!Array.isArray(list) || list.length > MAX_THRESHOLDS) {
        errors.push({key: 'graphcheck_thresholds', a: {where: `${where}.thresholds`, max: MAX_THRESHOLDS}});
        return ids;
    }
    list.forEach((threshold, j) => {
        const at = `${where}.thresholds[${j}]`;
        if (!isObject(threshold)) {
            errors.push({key: 'graphcheck_notobject', a: at});
            return;
        }
        if (!isId(threshold.id)) {
            errors.push({key: 'graphcheck_notid', a: `${at}.id`});
        } else if (ids.has(threshold.id)) {
            errors.push({key: 'graphcheck_dupthreshold', a: {id: threshold.id, where}});
        } else {
            ids.add(threshold.id);
        }
        if (!isFiniteNumber(threshold.at) || (range && (threshold.at < min || threshold.at > max))) {
            errors.push({key: 'graphcheck_frommintomax', a: `${at}.at`});
        }
        if (threshold.direction !== 'up' && threshold.direction !== 'down') {
            errors.push({key: 'graphcheck_updown', a: `${at}.direction`});
        }
    });
    return ids;
};

/**
 * Validate the roles list (stage 3); returns the role ids.
 *
 * @param {*} list
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {Set<string>}
 */
const validateRoles = (list, errors) => {
    const ids = new Set();
    if (!Array.isArray(list)) {
        errors.push({key: 'graphcheck_roles'});
        return ids;
    }
    list.forEach((role, k) => {
        const where = `roles[${k}]`;
        if (!isObject(role)) {
            errors.push({key: 'graphcheck_notobject', a: where});
            return;
        }
        if (!isId(role.id)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.id`});
        } else if (ids.has(role.id)) {
            errors.push({key: 'graphcheck_notunique', a: `${where}.id`});
        } else {
            ids.add(role.id);
        }
        if (typeof role.name !== 'string' || role.name.trim() === '') {
            errors.push({key: 'graphcheck_text', a: `${where}.name`});
        }
        if (has(role, 'prompt') && typeof role.prompt !== 'string') {
            errors.push({key: 'graphcheck_text', a: `${where}.prompt`});
        }
        if (has(role, 'max') && (!Number.isInteger(role.max) || role.max < 0)) {
            errors.push({key: 'graphcheck_integernonneg', a: `${where}.max`});
        }
        if (has(role, 'spot') && (typeof role.spot !== 'string' || !/^.+#[ab]$/.test(role.spot))) {
            errors.push({key: 'graphcheck_rolespot', a: `${where}.spot`});
        }
        // The clothes worn while holding the role: a costume id (scene_validator::COSTUME_PATTERN).
        if (has(role, 'costume') && (typeof role.costume !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(role.costume))) {
            errors.push({key: 'graphcheck_rolecostume', a: `${where}.costume`});
        }
    });
    return ids;
};

/**
 * Validate the graph's meters.
 *
 * @param {*} list the meters value
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {Map} meter id => Set of threshold ids, the first of a repeated meter id kept
 */
const validateMeters = (list, errors) => {
    const meters = new Map();
    if (!Array.isArray(list) || list.length > MAX_METERS) {
        errors.push({key: 'graphcheck_meters', a: MAX_METERS});
        return meters;
    }
    list.forEach((meter, k) => {
        const where = `meters[${k}]`;
        if (!isObject(meter)) {
            errors.push({key: 'graphcheck_notobject', a: where});
            return;
        }
        let first = false;
        if (!isId(meter.id)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.id`});
        } else if (meters.has(meter.id)) {
            errors.push({key: 'graphcheck_dupmeter', a: meter.id});
        } else {
            first = true;
        }
        const thresholds = validateMeter(meter, where, errors);
        if (first) {
            meters.set(meter.id, thresholds);
        }
    });
    return meters;
};

/**
 * Validate a meter's decay: a number from 0 to MAX_DECAY.
 *
 * @param {Object} meter the meter
 * @param {string} where its path
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateDecay = (meter, where, errors) => {
    if (!has(meter, 'decay')) {
        return;
    }
    if (!isFiniteNumber(meter.decay) || meter.decay < 0) {
        errors.push({key: 'graphcheck_notnegative', a: `${where}.decay`});
    } else if (meter.decay > MAX_DECAY) {
        errors.push({key: 'graphcheck_numberfromzero', a: {where: `${where}.decay`, max: MAX_DECAY}});
    }
};

/**
 * Validate what a meter does while its student is away: only their own can wait for them.
 *
 * @param {Object} meter the meter
 * @param {string} where its path
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateAway = (meter, where, errors) => {
    if (has(meter, 'away') && !METER_AWAY.includes(meter.away)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.away`});
    } else if (meter.away === 'wait' && (meter.scope === 'room' || meter.scope === 'shared')) {
        errors.push({key: 'graphcheck_awayown', a: `${where}.away`});
    }
};

/**
 * Validate one meter's fields after its id: name, range, start, decay, shown, scope, common, thresholds.
 *
 * @param {Object} meter the meter
 * @param {string} where its path
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @returns {Set} its threshold ids
 */
const validateMeter = (meter, where, errors) => {
    if (typeof meter.name !== 'string') {
        errors.push({key: 'graphcheck_notstring', a: `${where}.name`});
    }
    const min = orDefault(meter.min, 0);
    const max = orDefault(meter.max, 100);
    const range = isFiniteNumber(min) && isFiniteNumber(max) && min < max;
    if (!range) {
        errors.push({key: 'graphcheck_minmax', a: `${where}.min`});
    } else if (!isFiniteNumber(meter.start) || meter.start < min || meter.start > max) {
        errors.push({key: 'graphcheck_frommintomax', a: `${where}.start`});
    }
    validateDecay(meter, where, errors);
    if (has(meter, 'max_rate') && meter.max_rate !== null && (!isFiniteNumber(meter.max_rate) || meter.max_rate <= 0)) {
        errors.push({key: 'graphcheck_numberpositive', a: `${where}.max_rate`});
    }
    if (has(meter, 'shown') && !METER_SHOWN.includes(meter.shown)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.shown`});
    }
    if (has(meter, 'scope') && !METER_SCOPES.includes(meter.scope)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.scope`});
    }
    if (has(meter, 'common') && !METER_COMMON.includes(meter.common)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.common`});
    }
    validateAway(meter, where, errors);
    return validateThresholds(orDefault(meter.thresholds, []), where, range, min, max, errors);
};

/**
 * A value, or a default when it is missing (undefined or null), as PHP's ?? reads it.
 *
 * @param {*} value
 * @param {*} fallback
 * @returns {*}
 */
const orDefault = (value, fallback) => (value === undefined || value === null ? fallback : value);

/**
 * Validate an action's optional seconds: a teleport's delay, a scale's over.
 *
 * @param {Object} action the action
 * @param {string} key its property
 * @param {string} where path for messages
 * @param {number} max the most seconds
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateSeconds = (action, key, where, max, errors) => {
    if (Object.hasOwn(action, key) && (!isFiniteNumber(action[key]) || action[key] < 0 || action[key] > max)) {
        errors.push({key: 'graphcheck_weatherfade', a: {where: `${where}.${key}`, max: max}});
    }
};

/**
 * Validate a hide's keepdone and withdraw: true or false.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateKeepdone = (action, where, errors) => {
    if (Object.hasOwn(action, 'keepdone') && typeof action.keepdone !== 'boolean') {
        errors.push({key: 'graphcheck_notbool', a: `${where}.keepdone`});
    }
    if (Object.hasOwn(action, 'withdraw') && typeof action.withdraw !== 'boolean') {
        errors.push({key: 'graphcheck_notbool', a: `${where}.withdraw`});
    }
};

/**
 * Validate whose walk an action waits for.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateAfter = (action, where, errors) => {
    if (DELAYED.includes(action.do) && Object.hasOwn(action, 'after') && !isId(action.after)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.after`});
    }
};

/**
 * Validate what only some actions with a target have: whom a teleport moves, how long a show or hide takes.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateMoveOrFade = (action, where, errors) => {
    if (action.do === 'teleport' && Object.hasOwn(action, 'character') && !isId(action.character)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.character`});
    }
    const known = {teleport: ['walk', 'slow'], show: ['slow'], hide: ['slow']}[action.do] || [];
    known.filter((key) => Object.hasOwn(action, key) && typeof action[key] !== 'boolean').forEach((key) => {
        errors.push({key: 'graphcheck_notbool', a: `${where}.${key}`});
    });
    if (['show', 'hide'].includes(action.do) && Object.hasOwn(action, 'by') && !isId(action.by)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.by`});
    }
    validateSeconds(['show', 'hide'].includes(action.do) ? action : {}, 'over', where, MAX_FADE, errors);
};

/**
 * Validate a rule action.
 *
 * @param {*} action action definition
 * @param {string} where path for messages
 * @param {Map} types objective id => type
 * @param {Set} slots question slots in use
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateAction = (action, where, types, slots, meters, errors) => { // eslint-disable-line complexity
    if (!isObject(action)) {
        errors.push({key: 'graphcheck_notobject', a: where});
        return;
    }
    const what = action.do;
    if (typeof what !== 'string' || !ACTIONS.includes(what)) {
        errors.push({key: 'graphcheck_unknownaction', a: `${where}.do`});
        return;
    }
    validateSeconds(DELAYED.includes(what) ? action : {}, 'delay', where, MAX_DELAY, errors);
    validateAfter(action, where, errors);
    if (what === 'hide') {
        validateKeepdone(action, where, errors);
    }
    switch (what) {
        case 'show':
        case 'hide':
        case 'teleport':
        case 'play_media':
            if (!isId(action.target) && !(what === 'teleport' && Object.hasOwn(action, 'character') && isAlong(action.target))) {
                errors.push({key: 'graphcheck_notid', a: `${where}.target`});
            }
            validateMoveOrFade(action, where, errors);
            break;
        case 'unlock':
            validateObjectiveRef(action.objective, where, types, errors);
            break;
        case 'give':
        case 'take':
        case 'show_item':
            // An item the student holds (DESIGN-carry-and-show §2); the room's items are checked with its scenes.
            if (!isItemId(action.item)) {
                errors.push({key: 'graphcheck_itemid', a: `${where}.item`});
            }
            break;
        case 'open_question': {
            const slot = action.slot;
            if (!Number.isInteger(slot) || slot < 1) {
                errors.push({key: 'graphcheck_integerpositive', a: `${where}.slot`});
            } else if (!slots.has(slot)) {
                errors.push({key: 'graphcheck_slotnoquestion', a: {where: `${where}.slot`, slot}});
            }
            break;
        }
        default:
            validateMechanicsAction(action, what, where, meters, errors);
    }
};

/**
 * Validate a scale or light action: an object, sized from a meter or a fixed value, lit from a meter in a colour.
 *
 * @param {Object} action the action
 * @param {string} what scale or light
 * @param {string} where path for messages
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateLook = (action, what, where, meters, errors) => {
    const has = (key) => Object.hasOwn(action, key);
    if (!isId(action.object)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.object`});
        return;
    }
    validateSeconds(what === 'scale' ? action : {}, 'over', where, MAX_SCALE_TIME, errors);
    if (what === 'scale' && has('meter') === has('value')) {
        errors.push({key: 'graphcheck_meterorvalue', a: where});
    } else if (what === 'scale' && has('value')) {
        if (!isFiniteNumber(action.value) || action.value <= 0 || action.value > MAX_SCALE) {
            errors.push({key: 'graphcheck_scalevalue', a: {where: `${where}.value`, max: MAX_SCALE}});
        }
    } else {
        validateMeterRef(action, where, meters, false, errors);
    }
    if (what === 'light' && has('color') && (typeof action.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(action.color))) {
        errors.push({key: 'graphcheck_colour', a: `${where}.color`});
    }
};

/**
 * Validate a move action: an object, and where to: a place, a turn, a size, or more than one of them.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateMove = (action, where, errors) => {
    const has = (key) => Object.hasOwn(action, key);
    if (!isId(action.object)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.object`});
        return;
    }
    if (!['position', 'rotation', 'size'].some(has)) {
        errors.push({key: 'graphcheck_movewhere', a: where});
    }
    ['position', 'rotation'].filter((key) => has(key) && !isVector(action[key])).forEach((key) =>
        errors.push({key: 'graphcheck_vector', a: `${where}.${key}`}));
    if (has('size') && (!isFiniteNumber(action.size) || action.size <= 0 || action.size > MAX_SCALE)) {
        errors.push({key: 'graphcheck_scalevalue', a: {where: `${where}.size`, max: MAX_SCALE}});
    }
    validateSeconds(action, 'over', where, MAX_MOVE_TIME, errors);
};

/**
 * Validate a turn action: an object, one of its model's parts or animations (neither: the whole object), an axis, a speed.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateTurn = (action, where, errors) => {
    const has = (key) => Object.hasOwn(action, key);
    if (!isId(action.object)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.object`});
        return;
    }
    if (has('part') && has('clip')) {
        errors.push({key: 'graphcheck_partorclip', a: where});
    }
    ['part', 'clip'].filter(has).forEach((key) => {
        const name = action[key];
        if (typeof name !== 'string' || name.trim() === '' || Array.from(name).length > MAX_PART) {
            errors.push({key: 'graphcheck_textlength', a: {where: `${where}.${key}`, max: MAX_PART}});
        }
    });
    if (has('axis') && !TURN_AXES.includes(action.axis)) {
        errors.push({key: 'graphcheck_axis', a: `${where}.axis`});
    }
    const max = has('clip') ? MAX_CLIP_SPEED : MAX_TURN_SPEED;
    if (!isFiniteNumber(action.speed) || Math.abs(action.speed) > max) {
        errors.push({key: 'graphcheck_turnspeed', a: {where: `${where}.speed`, max: max}});
    }
    validateSeconds(action, 'over', where, MAX_TURN_TIME, errors);
    // An animation plays once and then stands, or says where it stands for whoever wants less movement.
    if (has('once') && !(has('clip') && typeof action.once === 'boolean')) {
        errors.push({key: has('clip') ? 'graphcheck_notbool' : 'graphcheck_needsclip', a: `${where}.once`});
    }
    if (has('still') && !has('clip')) {
        errors.push({key: 'graphcheck_needsclip', a: `${where}.still`});
    } else {
        validateSeconds(action, 'still', where, MAX_STILL, errors);
    }
};

/**
 * Validate a weather action (DESIGN-weather-moods stage 4): a weather to turn to, and a fade of 0 to 120 seconds.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {string[]} errors errors, appended to
 */
const validateWeather = (action, where, errors) => {
    if (!WEATHER_TO.includes(action.to)) {
        errors.push({key: 'graphcheck_weatherto', a: {where: `${where}.to`, list: WEATHER_TO.join(', ')}});
    }
    const fade = action.fade;
    if (Object.hasOwn(action, 'fade') && (!isFiniteNumber(fade) || fade < 0 || fade > MAX_WEATHER_FADE)) {
        errors.push({key: 'graphcheck_weatherfade', a: {where: `${where}.fade`, max: MAX_WEATHER_FADE}});
    }
};

/**
 * Validate a dark action: how dark a room is from now on, which room, and how long the change takes.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {string[]} errors errors, appended to
 */
const validateDark = (action, where, errors) => {
    if (!isFiniteNumber(action.level) || action.level < 0 || action.level > 1) {
        errors.push({key: 'graphcheck_numberfromzero', a: {where: `${where}.level`, max: 1}});
    }
    if (Object.hasOwn(action, 'scene') && !isId(action.scene)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.scene`});
    }
    validateSeconds(action, 'fade', where, MAX_WEATHER_FADE, errors);
};

/**
 * Validate a say action: who says it, to whom, from which spot, and the text.
 *
 * @param {Object} action the action
 * @param {string} where path for messages
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateSay = (action, where, errors) => {
    const has = (key) => Object.hasOwn(action, key);
    if (has('character') && !isId(action.character)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.character`});
    }
    if (has('to') && (!isId(action.to) || !isId(action.character) || action.to === action.character)) {
        errors.push({key: 'graphcheck_saidto', a: `${where}.to`});
    }
    if (has('from') && !isId(action.from)) {
        errors.push({key: 'graphcheck_notspot', a: `${where}.from`});
    }
    const text = action.text;
    if (typeof text !== 'string' || text.trim() === '' || Array.from(text).length > MAX_SAY) {
        errors.push({key: 'graphcheck_textlength', a: {where: `${where}.text`, max: MAX_SAY}});
    }
};

/**
 * Validate an action that changes only what the student sees or hears: scale and light (from a meter, or a fixed
 * size), say, weather and sound.
 *
 * @param {Object} action the action
 * @param {string} what its do
 * @param {string} where path for messages
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validatePresentationAction = (action, what, where, meters, errors) => {
    const has = (key) => Object.hasOwn(action, key);
    if (what === 'scale' || what === 'light') {
        validateLook(action, what, where, meters, errors);
    } else if (what === 'turn') {
        validateTurn(action, where, errors);
    } else if (what === 'move') {
        validateMove(action, where, errors);
    } else if (what === 'ride') {
        // A ride along a line sent to one of its stops (lineride.js).
        ['object', 'stop'].filter((key) => !isId(action[key])).forEach((key) =>
            errors.push({key: 'graphcheck_notid', a: `${where}.${key}`}));
    } else if (what === 'strike' || what === 'draw') {
        // Lightning on a place of the room, or a place that draws it from now on or no longer (strikes.js).
        if (!isId(action.target)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.target`});
        }
        (what === 'draw' ? ['on', 'next'] : []).filter((key) => has(key) && typeof action[key] !== 'boolean').forEach((key) =>
            errors.push({key: 'graphcheck_notbool', a: `${where}.${key}`}));
    } else if (what === 'say') {
        validateSay(action, where, errors);
    } else if (what === 'weather') {
        validateWeather(action, where, errors);
    } else if (what === 'dark') {
        validateDark(action, where, errors);
    } else if (what === 'sound') {
        if (!isId(action.media)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.media`});
        }
        if (has('loop') && typeof action.loop !== 'boolean') {
            errors.push({key: 'graphcheck_notbool', a: `${where}.loop`});
        }
    }
};

/**
 * Validate an action of a room's mechanics: a meter change, or failing the attempt.
 *
 * @param {Object} action the action
 * @param {string} what its do
 * @param {string} where path for messages
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateMechanicsAction = (action, what, where, meters, errors) => {
    if (what === 'fail_attempt') {
        const reason = action.reason;
        if (typeof reason !== 'string' || reason.trim() === '' || Array.from(reason).length > MAX_FAIL_REASON) {
            errors.push({key: 'graphcheck_textlength', a: {where: `${where}.reason`, max: MAX_FAIL_REASON}});
        }
        return;
    }
    const field = {'meter_add': 'amount', 'meter_set': 'value', 'meter_decay': 'rate'}[what];
    if (field === undefined) {
        validatePresentationAction(action, what, where, meters, errors);
        return;
    }
    validateMeterRef(action, where, meters, false, errors);
    if (!isFiniteNumber(action[field]) || (what === 'meter_decay' && action[field] < 0)) {
        errors.push({key: what === 'meter_decay' ? 'graphcheck_notnegative' : 'graphcheck_number', a: `${where}.${field}`});
    } else if (what === 'meter_decay' && action[field] > MAX_DECAY) {
        errors.push({key: 'graphcheck_numberfromzero', a: {where: `${where}.${field}`, max: MAX_DECAY}});
    }
};

/**
 * Whether a rule starts the room again.
 *
 * @param {*} rule
 * @returns {boolean}
 */
const restarts = (rule) => isObject(rule) && asList(rule.actions).some((action) => isObject(action) && action.do === 'start_again');

/**
 * Whether some rule of a graph starts the room again (graph_validator::starts_again()).
 *
 * @param {Object} graph
 * @returns {boolean}
 */
export const startsAgain = (graph) => isObject(graph) && asList(graph.rules).some(restarts);

/**
 * Validate a start_again: where the student begins, and what is kept.
 *
 * @param {Object} action the action
 * @param {string} where path of the action
 * @param {Map} types objective id => type
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateStartAgain = (action, where, types, errors) => {
    if (!isId(action.target)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.target`});
    }
    if (!has(action, 'keep')) {
        return;
    }
    if (!isObject(action.keep)) {
        errors.push({key: 'graphcheck_notobject', a: `${where}.keep`});
        return;
    }
    Object.entries(action.keep).forEach(([what, list]) => {
        if (!KEEPS.includes(what)) {
            errors.push({key: 'graphcheck_unknown', a: `${where}.keep.${what}`});
        } else if (list !== 'all' && !isIdList(list, true)) {
            errors.push({key: 'graphcheck_keep', a: `${where}.keep.${what}`});
        } else if (what === 'tasks' && Array.isArray(list)) {
            list.filter((ref) => !types.has(ref)).forEach((ref) =>
                errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}.keep.tasks`, ref}}));
        }
    });
};

/**
 * The rules that come round too fast: run every time their meter runs down to a threshold, they put it back up to where it
 * is down again in under MIN_REPEAT seconds, at the fastest it ever runs down. One that starts the room again puts it at its
 * start, and runs every time.
 *
 * @param {*} list the graph's meters
 * @param {Array} rules the graph's rules
 * @returns {number[]} their positions
 */
const fastRepeats = (list, rules) => {
    const meters = new Map();
    asList(list).filter((meter) => isObject(meter) && isId(meter.id)).forEach((meter) => {
        if (!meters.has(meter.id)) {
            meters.set(meter.id, {meter, rate: isFiniteNumber(meter.decay) ? meter.decay : 0});
        }
    });
    const actionsOf = (rule) => (isObject(rule) ? asList(rule.actions).filter(isObject) : []);
    rules.flatMap(actionsOf).filter((action) => action.do === 'meter_decay' && isFiniteNumber(action.rate)).forEach((action) => {
        const found = meters.get(action.meter);
        if (found) {
            found.rate = Math.max(found.rate, action.rate);
        }
    });
    return Array.from(rules.keys()).filter((k) => {
        const again = restarts(rules[k]);
        const on = isObject(rules[k]) && (again || rules[k].once === false) && isObject(rules[k].on) ? rules[k].on : {};
        const found = on.on === 'meter' ? meters.get(on.meter) : undefined;
        const threshold = found && asList(found.meter.thresholds).find((t) => isObject(t) && t.id === on.threshold);
        if (!threshold || threshold.direction !== 'down' || !isFiniteNumber(threshold.at) || found.rate <= 0) {
            return false;
        }
        const max = isFiniteNumber(found.meter.max) ? found.meter.max : 100;
        let value = threshold.at;
        actionsOf(rules[k]).filter((action) => action.meter === on.meter).forEach((action) => {
            if (action.do === 'meter_set' && isFiniteNumber(action.value)) {
                value = Math.min(max, action.value);
            } else if (action.do === 'meter_add' && isFiniteNumber(action.amount)) {
                value = Math.min(max, value + action.amount);
            }
        });
        if (again) {
            value = isFiniteNumber(found.meter.start) ? found.meter.start : threshold.at;
        }
        return value > threshold.at && (value - threshold.at) / found.rate < MIN_REPEAT;
    });
};

/**
 * Validate a remove_object's object: a piece, a group, or "carried" (the piece of a carried_into trigger).
 *
 * @param {*} object the object given
 * @param {string} where path of the action
 * @param {boolean} carried whether the rule's trigger is carried_into
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateRemoveObject = (object, where, carried, errors) => {
    if (object === 'carried' && !carried) {
        errors.push({key: 'graphcheck_carriedtrigger', a: `${where}.object`});
    } else if (object !== 'carried' && (typeof object !== 'string' || !PIECE_PATTERN.test(object))) {
        errors.push({key: 'graphcheck_notid', a: `${where}.object`});
    }
};

/**
 * Validate a reference to an objective.
 *
 * @param {*} ref the objective id given
 * @param {string} where path of the node holding it
 * @param {Map} types objective id => type
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateObjectiveRef = (ref, where, types, errors) => {
    if (!isId(ref)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.objective`});
    } else if (!types.has(ref)) {
        errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}.objective`, ref}});
    }
};

/**
 * Depth-first search for cycles in the unlock.after graph; one error per back edge.
 *
 * @param {string} node objective id
 * @param {Map} after objective id => ids it waits for
 * @param {Map} state objective id => 1 (on the stack) or 2 (done)
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const findCycles = (node, after, state, errors) => {
    if (state.has(node)) {
        return;
    }
    state.set(node, 1);
    (after.get(node) || []).forEach((next) => {
        const seen = state.get(next) || 0;
        if (seen === 1) {
            errors.push({key: 'graphcheck_cycle', a: {node, next}});
        } else if (seen === 0) {
            findCycles(next, after, state, errors);
        }
    });
    state.set(node, 2);
};

/**
 * Pass 1 checks of one objective's id, type, title, points, required flag and unlock block.
 *
 * @param {Object} objective the objective
 * @param {string} where error prefix, e.g. "objectives[0]"
 * @param {Map} types objective id => type, filled here
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateObjectiveFields = (objective, where, types, errors) => {
    const id = objective.id;
    if (!isId(id)) {
        errors.push({key: 'graphcheck_notid', a: `${where}.id`});
    } else if (DIGITS_PATTERN.test(id)) {
        // An all-digit id would turn the objectives map into a JSON list in PHP.
        errors.push({key: 'graphcheck_alldigits', a: `${where}.id`});
    } else if (types.has(id)) {
        errors.push({key: 'graphcheck_dupobjective', a: id});
    } else {
        types.set(id, typeof objective.type === 'string' ? objective.type : '');
    }
    const type = objective.type;
    if (typeof type !== 'string' || !OBJECTIVE_TYPES.includes(type)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.type`});
    }
    if (typeof objective.title !== 'string') {
        errors.push({key: 'graphcheck_notstring', a: `${where}.title`});
    }
    if (has(objective, 'points') && (!isFiniteNumber(objective.points) || objective.points < 0)) {
        errors.push({key: 'graphcheck_notnegative', a: `${where}.points`});
    }
    if (has(objective, 'required') && typeof objective.required !== 'boolean') {
        errors.push({key: 'graphcheck_notbool', a: `${where}.required`});
    }
    if (has(objective, 'unlock')) {
        validateUnlock(objective.unlock, where, errors);
    }
};

/**
 * Pass 1 checks of an objective's unlock block.
 *
 * @param {*} unlock the unlock value
 * @param {string} where error prefix
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validateUnlock = (unlock, where, errors) => {
    if (!isObject(unlock)) {
        errors.push({key: 'graphcheck_notobject', a: `${where}.unlock`});
        return;
    }
    if (has(unlock, 'after') && !isIdList(unlock.after, true)) {
        errors.push({key: 'graphcheck_idarray', a: `${where}.unlock.after`});
    }
    if (has(unlock, 'score_at_least') && unlock.score_at_least !== null
            && !isFiniteNumber(unlock.score_at_least)) {
        errors.push({key: 'graphcheck_numberornull', a: `${where}.unlock.score_at_least`});
    }
};

/**
 * Pass 1 check of an objective's pass_fraction.
 *
 * @param {Object} objective the objective
 * @param {string} where error prefix
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 */
const validatePassFraction = (objective, where, errors) => {
    if (!has(objective, 'pass_fraction') || objective.pass_fraction === null) {
        return;
    }
    const passFraction = objective.pass_fraction;
    if (objective.type !== 'answer_question') {
        errors.push({key: 'graphcheck_passfractiononly', a: `${where}.pass_fraction`});
    } else if (!isFiniteNumber(passFraction) || passFraction <= 0 || passFraction > 1) {
        errors.push({key: 'graphcheck_passfraction', a: `${where}.pass_fraction`});
    }
};

/**
 * Pass 1 checks of the type-specific fields of an objective.
 *
 * @param {Object} objective the objective
 * @param {string} where error prefix
 * @param {Set} slots question slots seen so far, filled here
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @param {Set} roomMeters ids of the room-scoped meters
 */
const validateObjectiveTarget = (objective, where, slots, meters, errors, roomMeters = new Set()) => {
    switch (objective.type) {
        case 'visit_zone':
            if (!isId(objective.zone)) {
                errors.push({key: 'graphcheck_notid', a: `${where}.zone`});
            }
            if (has(objective, 'scene') && objective.scene !== null && !isId(objective.scene)) {
                errors.push({key: 'graphcheck_notid', a: `${where}.scene`});
            }
            break;
        case 'interact':
            if (!isId(objective.target)) {
                errors.push({key: 'graphcheck_notid', a: `${where}.target`});
            }
            break;
        case 'answer_question': {
            const slot = objective.slot;
            if (!Number.isInteger(slot) || slot < 1) {
                errors.push({key: 'graphcheck_integerpositive', a: `${where}.slot`});
            } else if (slots.has(slot)) {
                errors.push({key: 'graphcheck_dupslot', a: slot});
            } else {
                slots.add(slot);
            }
            break;
        }
        case 'collect':
            validateCollect(objective, where, errors);
            break;
        case 'sequence':
            if (!isIdList(objective.steps, false)) {
                errors.push({key: 'graphcheck_distinctids', a: `${where}.steps`});
            }
            break;
        case 'meter_reached':
            validateMeterRef(objective, where, meters, true, errors);
            break;
        case 'together':
            validateTogether(objective, where, errors);
            break;
    }
    validateRoomTask(objective, where, meters, errors, roomMeters);
};

/**
 * Scope and credit of a collect or meter_reached task (DESIGN-shared-state §3; ignored on other types), and a room
 * meter_reached's meter must be a room meter (graph_validator, the same messages).
 *
 * @param {Object} objective the objective
 * @param {string} where error prefix
 * @param {Map} meters meter id => Set of threshold ids
 * @param {Array<{key: string, a: *}>} errors problems, appended to
 * @param {Set} roomMeters ids of the room-scoped meters
 */
const validateRoomTask = (objective, where, meters, errors, roomMeters) => {
    if (objective.type !== 'collect' && objective.type !== 'meter_reached') {
        return;
    }
    if (objective.type === 'collect' && objective.scope === 'room' && !(typeof objective.into === 'string'
            && objective.into !== '')) {
        errors.push({key: 'graphcheck_roomneedsinto', a: `${where}.scope`});
    }
    if (objective.type === 'meter_reached' && objective.scope === 'room' && isId(objective.meter)
            && meters.has(objective.meter) && !roomMeters.has(objective.meter)) {
        errors.push({key: 'graphcheck_meterroom', a: `${where}.meter`});
    }
    if (has(objective, 'scope') && !OBJECTIVE_SCOPES.includes(objective.scope)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.scope`});
    }
    if (has(objective, 'credit') && !OBJECTIVE_CREDITS.includes(objective.credit)) {
        errors.push({key: 'graphcheck_unknown', a: `${where}.credit`});
    }
};

/**
 * Validate a decoded graph (same checks, order and messages as the PHP graph_validator).
 *
 * @param {Object} graph decoded vrroom-graph/1 document
 * @returns {Array<{key: string, a: *}>} problems {key, a}: key a lang string id of mod_vrroom (the PHP twin's, one of
 *     PROBLEM_KEYS), a its value; rendered by vrroomruntime_builtin/problems. [] = valid
 */
export const validate = (graph) => {
    const errors = [];
    if (!isObject(graph)) {
        return [{key: 'graphcheck_schema', a: SCHEMA}, {key: 'graphcheck_objectives'}];
    }

    if (graph.schema !== SCHEMA) {
        errors.push({key: 'graphcheck_schema', a: SCHEMA});
    }

    if (has(graph, 'hidden')) {
        if (!Array.isArray(graph.hidden)) {
            errors.push({key: 'graphcheck_hidden'});
        } else {
            graph.hidden.forEach((id, k) => {
                if (!isId(id)) {
                    errors.push({key: 'graphcheck_notid', a: `hidden[${k}]`});
                }
            });
        }
    }

    if (has(graph, 'timelimit')) {
        const timelimit = graph.timelimit;
        if (!Number.isInteger(timelimit) || timelimit < 0 || timelimit > MAX_TIMELIMIT) {
            errors.push({key: 'graphcheck_timelimit', a: MAX_TIMELIMIT});
        }
    }

    ['hide_locked', 'rules_while_locked', 'quiet_take'].filter((key) => has(graph, key) && typeof graph[key] !== 'boolean')
        .forEach((key) => errors.push({key: 'graphcheck_notbool', a: key}));

    let objectives = [];
    if (!Array.isArray(graph.objectives)) {
        errors.push({key: 'graphcheck_objectives'});
    } else {
        objectives = graph.objectives;
    }

    let rules = [];
    if (has(graph, 'rules')) {
        if (!Array.isArray(graph.rules)) {
            errors.push({key: 'graphcheck_rules'});
        } else {
            rules = graph.rules;
        }
    }

    // Meters: meter id => Set of threshold ids.
    const meters = has(graph, 'meters') ? validateMeters(graph.meters, errors) : new Map();
    // Room-scoped meters (scope room or its synonym shared), for a room task's meter (graph_validator room_meters()).
    const roomMeters = new Set((Array.isArray(graph.meters) ? graph.meters : [])
        .filter((m) => isObject(m) && isId(m.id) && (m.scope === 'room' || m.scope === 'shared')).map((m) => m.id));

    // Roles (DESIGN-shared-state, "Stage 3 contract"): who a task is for.
    const roleIds = has(graph, 'roles') ? validateRoles(graph.roles, errors) : new Set();
    if (has(graph, 'roles_alone') && graph.roles_alone !== 'all' && graph.roles_alone !== 'one') {
        errors.push({key: 'graphcheck_rolesalone'});
    }
    objectives.forEach((objective, k) => {
        if (isObject(objective) && has(objective, 'roles')) {
            const list = objective.roles;
            if (!Array.isArray(list) || !list.length || new Set(list).size !== list.length
                    || list.some((id) => !roleIds.has(id))) {
                errors.push({key: 'graphcheck_taskroles', a: `objectives[${k}].roles`});
            }
        }
    });

    // Pass 1: objective ids, types and fields.
    const types = new Map();
    const slots = new Set();
    const hintIds = new Set();
    objectives.forEach((objective, k) => {
        const where = `objectives[${k}]`;
        if (!isObject(objective)) {
            errors.push({key: 'graphcheck_notobject', a: where});
            return;
        }
        validateObjectiveFields(objective, where, types, errors);
        if (has(objective, 'hints')) {
            validateHints(objective.hints, objective.type, where, hintIds, errors);
        }
        validatePassFraction(objective, where, errors);
        validateObjectiveTarget(objective, where, slots, meters, errors, roomMeters);
    });

    // Pass 2: objective references.
    const after = new Map();
    objectives.forEach((objective, k) => {
        if (!isObject(objective) || !isId(objective.id)) {
            return;
        }
        const where = `objectives[${k}]`;
        const id = objective.id;
        const edges = [];
        const unlock = objective.unlock;
        if (isObject(unlock) && isIdList(unlock.after === undefined ? [] : unlock.after, true)) {
            asList(unlock.after).forEach((ref) => {
                if (!types.has(ref)) {
                    errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}.unlock.after`, ref}});
                } else {
                    edges.push(ref);
                }
            });
        }
        if (!after.has(id)) {
            after.set(id, edges);
        }
        if (objective.type === 'sequence' && isIdList(objective.steps, false)) {
            objective.steps.forEach((ref) => {
                if (ref === id) {
                    errors.push({key: 'graphcheck_stepsself', a: `${where}.steps`});
                } else if (!types.has(ref)) {
                    errors.push({key: 'graphcheck_unknownobjective', a: {where: `${where}.steps`, ref}});
                } else if (types.get(ref) === 'sequence') {
                    errors.push({key: 'graphcheck_stepssequence', a: {where: `${where}.steps`, ref}});
                }
            });
        }
    });

    // Pass 3: no cycle in the unlock.after graph (depth-first search in graph order).
    const state = new Map();
    after.forEach((edges, start) => findCycles(start, after, state, errors));

    // Things in a random order: shuffle id => its cards' ids.
    const shuffles = validateShuffles(graph, objectives, types, errors);
    const defs = shufflesOf(graph);

    // Rules.
    const ruleIds = new Set();
    const again = rules.some(restarts);
    rules.forEach((rule, k) => {
        const where = `rules[${k}]`;
        if (!isObject(rule)) {
            errors.push({key: 'graphcheck_notobject', a: where});
            return;
        }
        const id = rule.id;
        if (!isId(id)) {
            errors.push({key: 'graphcheck_notid', a: `${where}.id`});
        } else if (ruleIds.has(id)) {
            errors.push({key: 'graphcheck_duprule', a: id});
        } else {
            ruleIds.add(id);
        }
        if (has(rule, 'once') && typeof rule.once !== 'boolean') {
            errors.push({key: 'graphcheck_notbool', a: `${where}.once`});
        }
        validateTrigger(rule.on, `${where}.on`, types, meters, errors, shuffles);
        const actions = rule.actions;
        if (!Array.isArray(actions) || actions.length === 0) {
            errors.push({key: 'graphcheck_nonemptyarray', a: `${where}.actions`});
            return;
        }
        const carried = isObject(rule.on) && ['carried_into', 'laid_wrong'].includes(rule.on.on);
        const check = (action, a, out) => {
            validateAction(action, `${where}.actions[${a}]`, types, slots, meters, out);
            if (isObject(action) && action.do === 'remove_object') {
                validateRemoveObject(action.object, `${where}.actions[${a}]`, carried, out);
            }
            const onstart = isObject(rule.on) && rule.on.on === 'start';
            if (again && (onstart || restarts(rule)) && isObject(action) && roomMeters.has(action.meter)
                    && ['meter_add', 'meter_set', 'meter_decay'].includes(action.do)) {
                out.push({key: 'graphcheck_againshared', a: `${where}.actions[${a}].meter`});
            }
            if (isObject(action) && action.do === 'start_again') {
                if (onstart) {
                    out.push({key: 'graphcheck_againstart', a: `${where}.actions[${a}]`});
                }
                validateStartAgain(action, `${where}.actions[${a}]`, types, out);
            }
        };
        actions.forEach((action, a) => {
            if (!validateCardRefs(action, `${where}.actions[${a}]`, defs, errors)) {
                return;
            }
            // One that asks for a card is checked with what each card would put into it; the same problem is told once.
            const found = [];
            variants(action, defs).forEach((one) => check(one, a, found));
            const told = new Set();
            errors.push(...found.filter((problem) => !told.has(JSON.stringify(problem)) && told.add(JSON.stringify(problem))));
        });
    });
    fastRepeats(graph.meters, rules).forEach((k) => errors.push({key: 'graphcheck_repeat',
        a: {where: `rules[${k}]`, min: MIN_REPEAT}}));

    return errors;
};
