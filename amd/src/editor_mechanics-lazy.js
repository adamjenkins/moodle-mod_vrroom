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
 * The room editor's Mechanics panel, at the top of the Tasks tab (room mechanics, step 4): ready-made mechanics a
 * teacher adds in one go, the activity's meters, and the room's things students carry and show (editor_items).
 *
 * Presets: "Keep it going" (a meter that runs down, fed by carrying a thing into a zone, an object that grows and
 * glows with it, a warning when it is low, and, if wanted, the attempt failing when it runs out), "Collect into a
 * zone" (a collect task counted by carrying), and the house-rule presets, "a guarded zone" and "No entry until...",
 * which open the room's own house rules (editor_houserules). A preset writes plain meters, tasks and rules into the
 * task graph, which the rules list below shows and edits like any other.
 *
 * In a live room a meter can be each student's own (the default) or one for the whole room (scope room), and a collect
 * task can count everyone's deliveries (DESIGN-shared-state.md section 3). Under a meter the panel says when one person
 * cannot keep it up: "about N people needed" (section 7, "Too fast for one"; peopleNeeded()).
 *
 * The Roles card (section 6, "Stage 3 contract: roles"): the room's roles (name, prompt, how many can hold one, the
 * role-play side that takes it) and what a student working alone holds. Each task's "For: everyone / these roles" is
 * on the task, in the logic editor (editor_logic), with setTaskRoles().
 *
 * Edits go through model.transact(), so undo covers them; the server validates the graph again on save.
 *
 * @module     mod_vrroom/editor_mechanics-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getStrings} from 'core/str';
import {carryable, piecesOf} from 'vrroomruntime_builtin/listcarry';
import {init as initItems} from 'mod_vrroom/editor_items-lazy';
import {init as initShuffles} from 'mod_vrroom/editor_shuffles-lazy';
import {COSTUMES} from 'mod_vrroom/editor_characters-lazy';
import {helpFor, withHelp} from 'mod_vrroom/editor_help';
import {thresholdInWords} from 'mod_vrroom/editor_words-lazy';

/** @var {number} Most meters in a graph (graph.js MAX_METERS). */
export const MAX_METERS = 8;

/** @var {string[]} How a meter is shown, in menu order (graph.js METER_SHOWN). */
const SHOWN = ['bar', 'number', 'none'];

/** @var {string[]} Whose a meter is in a live room, in menu order: each their own (no scope stored) or the room's. */
const SCOPES = ['personal', 'room'];

/** @var {string[]} What a student's own meter does while they are away, in menu order: run on (no key stored) or wait. */
const AWAY = ['run', 'wait'];

/** @var {number} Seconds before a piece's next delivery into the same zone counts, when a rule sets none (graph.js). */
const DEFAULT_MIN_INTERVAL = 5;

/** @var {Object} A new "Keep it going" meter, as the campground fire (DESIGN-room-mechanics.md section 3). */
export const KEEP_DEFAULTS = Object.freeze({start: 60, decay: 1, amount: 15, low: 20});

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * A number from a form value, within bounds, or the fallback.
 *
 * @param {*} value
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
const bounded = (value, fallback, min, max) => {
    const n = Number(value);
    return Number.isFinite(n) && String(value).trim() !== '' ? Math.min(max, Math.max(min, n)) : fallback;
};

/**
 * Whose a meter (or task) is in a live room: 'room' for scope room or its synonym shared, else 'personal'.
 *
 * @param {Object} node a meter or objective
 * @returns {string} 'personal' or 'room'
 */
export const scopeOf = (node) => (isObject(node) && (node.scope === 'room' || node.scope === 'shared') ? 'room' : 'personal');

/**
 * How many people it takes to keep a meter that runs down from running out (DESIGN-shared-state.md section 7, "Too
 * fast for one"). The most one person can add a second is the best of the rules that may fire again and again
 * (once: false) on carrying a thing into a zone (carried_into) and add to this meter (meter_add, amount above 0): that
 * amount every max(the thing's respawn pace physics.respawn.every, the rule's min_interval, 5 s when it has none)
 * seconds; a thing that does not come back: every min_interval seconds.
 *
 * @param {Object} graph the task graph
 * @param {Object} meter one of its meters
 * @param {Object[]} scenes the rooms' scenes (their props and interactables say how fast a thing comes back)
 * @returns {Object|null} {perSecond, decay, people}: people is null when no rule adds to the meter, 1 when one person
 *     can keep up; null for a meter that does not run down
 */
export const peopleNeeded = (graph, meter, scenes = []) => {
    const decay = isObject(meter) ? Number(meter.decay) : NaN;
    if (!Number.isFinite(decay) || decay <= 0) {
        return null;
    }
    const id = String(meter.id);
    const respawn = new Map();
    list(scenes).filter(isObject).flatMap((scene) => list(scene.props).concat(list(scene.interactables)))
        .filter((t) => isObject(t) && t.id !== undefined && isObject(t.physics) && isObject(t.physics.respawn))
        .forEach((t) => {
            const every = Number(t.physics.respawn.every);
            if (every > 0 && !respawn.has(String(t.id))) {
                respawn.set(String(t.id), every);
            }
        });
    let perSecond = null;
    list(graph && graph.rules).filter((r) => isObject(r) && r.once === false && isObject(r.on)
        && r.on.on === 'carried_into').forEach((rule) => {
        const amount = list(rule.actions).filter((a) => isObject(a) && a.do === 'meter_add' && String(a.meter) === id)
            .map((a) => Number(a.amount)).filter((a) => Number.isFinite(a) && a > 0).reduce((sum, a) => sum + a, 0);
        if (amount <= 0) {
            return;
        }
        const given = rule.on.min_interval;
        const interval = given !== undefined && given !== null && Number.isFinite(Number(given)) && Number(given) >= 0
            ? Number(given) : DEFAULT_MIN_INTERVAL;
        const wait = Math.max(respawn.get(String(rule.on.object).split('#')[0]) || 0, interval);
        const rate = wait > 0 ? amount / wait : Infinity;
        perSecond = perSecond === null ? rate : Math.max(perSecond, rate);
    });
    if (perSecond === null) {
        return {perSecond: 0, decay, people: null};
    }
    return {perSecond, decay, people: perSecond >= decay ? 1 : Math.ceil(decay / perSecond)};
};

/**
 * The group tasks of an activity (DESIGN-shared-state §7, stage 4) and the people each takes: together tasks and
 * triggers (people, or as many as their objects, at least 2) and things too heavy for one (physics.needs).
 *
 * @param {Object} graph the task graph
 * @param {Object[]} scenes the rooms' scenes
 * @returns {Object[]} [{name, people, kind: together|heavy}] in graph then scene order
 */
export const groupTasksOf = (graph, scenes = []) => {
    const size = (node) => (Number.isInteger(node.people) ? node.people
        : Math.max(2, Math.min(8, list(node.objects).length)));
    const out = [];
    list(graph && graph.objectives).filter((o) => isObject(o) && o.type === 'together')
        .forEach((o) => out.push({name: String(o.title || o.id), people: size(o), kind: 'together'}));
    list(graph && graph.rules).filter((r) => isObject(r) && isObject(r.on) && r.on.on === 'together')
        .forEach((r) => out.push({name: String(r.id), people: size(r.on), kind: 'together'}));
    list(scenes).filter(isObject).flatMap((scene) => list(scene.props).concat(list(scene.interactables)))
        .filter((t) => isObject(t) && isObject(t.physics) && Number.isInteger(t.physics.needs) && t.physics.needs > 1)
        .forEach((t) => out.push({name: String(t.name || t.id), people: t.physics.needs, kind: 'heavy'}));
    return out;
};

/**
 * The group tasks named for the Tasks tab's notice, each with what its number is: "Lift a log: 2 people at once; Log:
 * 2 people to carry" (the Story tab's words, storytasktogether and storytaskheavy).
 *
 * @param {Object[]} groups from groupTasksOf()
 * @param {Object} str the editor's strings
 * @returns {string}
 */
export const groupTasksLine = (groups, str) => groups.map((g) => {
    const words = String(g.kind === 'heavy' ? str.storytaskheavy : str.storytasktogether);
    return `${g.name}: ${words.split('{$a->people}').join(String(g.people))}`;
}).join('; ');

/**
 * An id not yet taken, from a base: "fire", then "fire2", "fire3"...
 *
 * @param {string} base Letters, digits, - and _.
 * @param {Set<string>} taken
 * @returns {string}
 */
export const uniqueId = (base, taken) => {
    const clean = String(base).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'm';
    const start = /^[a-z]/.test(clean) ? clean : `m_${clean}`;
    let id = start;
    for (let n = 2; taken.has(id); n++) {
        id = `${start}${n}`;
    }
    return id;
};

/**
 * The things of a room that can be carried, by name.
 *
 * @param {Object} scene
 * @returns {Object[]} [{value, label, pieces}]
 */
export const carryablesOf = (scene) => list(scene && scene.props)
    .filter((p) => isObject(p) && p.id !== undefined && carryable(p.physics))
    .map((p) => ({value: String(p.id), label: String(p.name || p.id), pieces: piecesOf(p).length}));

/**
 * The things of a room a meter can size and light: its props and objects.
 *
 * @param {Object} scene
 * @returns {Object[]} [{value, label}]
 */
export const lookablesOf = (scene) => list(scene && scene.props).concat(list(scene && scene.interactables))
    .filter((t) => isObject(t) && t.id !== undefined)
    .map((t) => ({value: String(t.id), label: String(t.name || t.id)}));

/**
 * The zones of a room.
 *
 * @param {Object} scene
 * @returns {Object[]} [{value, label}]
 */
export const zonesOf = (scene) => list(scene && scene.zones).filter((z) => isObject(z) && z.id !== undefined)
    .map((z) => ({value: String(z.id), label: String(z.name || z.id)}));

/**
 * The zone a thing is already carried into by the graph's rules or tasks, or null.
 *
 * @param {Object} graph
 * @param {string} thing
 * @returns {string|null}
 */
export const zoneOfThing = (graph, thing) => {
    const rule = list(graph && graph.rules).find((r) => isObject(r) && isObject(r.on) && r.on.on === 'carried_into'
        && String(r.on.object).split('#')[0] === thing && typeof r.on.zone === 'string');
    if (rule) {
        return rule.on.zone;
    }
    const task = list(graph && graph.objectives).find((o) => isObject(o) && o.type === 'collect' && typeof o.into === 'string'
        && o.into !== '' && list(o.targets).some((t) => String(t).split('#')[0] === thing));
    return task ? task.into : null;
};

/**
 * Every id the graph uses for its meters, tasks and rules.
 *
 * @param {Object} graph
 * @returns {Set<string>}
 */
const idsOf = (graph) => new Set([...list(graph.meters), ...list(graph.objectives), ...list(graph.rules)]
    .filter(isObject).map((x) => String(x.id)));

/**
 * Add a "Keep it going" mechanic to a graph: a meter that runs down; carrying the thing into the zone adds to it and
 * uses the piece up (it comes back by the thing's own respawn); an object, if named, grows and glows with it; a
 * warning when it is low; when it runs out, a notice and, if fail is set, the attempt fails with the reason.
 *
 * @param {Object} graph The task graph (changed in place).
 * @param {Object} o {name, thing, zone, look, start, decay, amount, low, lowtext, outtext, fail, reason, scope}: scope
 *     'room' makes the meter one for the whole live room; anything else leaves it each their own (no scope written)
 * @returns {string} the new meter's id
 */
export const keepGoing = (graph, o) => {
    graph.meters = list(graph.meters);
    graph.rules = list(graph.rules);
    const taken = idsOf(graph);
    const name = String(o.name || '').trim();
    const id = uniqueId(name || 'meter', taken);
    taken.add(id);
    const ruleId = (what) => {
        const rid = uniqueId(`${id}_${what}`, taken);
        taken.add(rid);
        return rid;
    };
    const start = bounded(o.start, KEEP_DEFAULTS.start, 1, 100);
    const low = bounded(o.low, KEEP_DEFAULTS.low, 1, 99);
    const meter = {
        id, name, start, min: 0, max: 100,
        decay: bounded(o.decay, KEEP_DEFAULTS.decay, 0, 100),
        shown: 'bar',
        thresholds: [{id: 'low', at: low, direction: 'down'}, {id: 'out', at: 0, direction: 'down'}],
    };
    if (o.scope === 'room') {
        meter.scope = 'room';
    }
    graph.meters.push(meter);
    graph.rules.push({id: ruleId('feed'), once: false, on: {on: 'carried_into', object: String(o.thing), zone: String(o.zone)},
        actions: [{'do': 'meter_add', meter: id, amount: bounded(o.amount, KEEP_DEFAULTS.amount, 1, 100)},
            {'do': 'remove_object', object: 'carried'}]});
    if (o.look) {
        graph.rules.push({id: ruleId('look'), once: true, on: {on: 'start'}, actions: [
            {'do': 'scale', object: String(o.look), meter: id},
            {'do': 'light', object: String(o.look), meter: id, color: '#ffa040'}]});
    }
    const lowtext = String(o.lowtext || '').trim();
    if (lowtext) {
        graph.rules.push({id: ruleId('low'), once: false, on: {on: 'meter', meter: id, threshold: 'low'},
            actions: [{'do': 'say', text: lowtext}]});
    }
    const outtext = String(o.outtext || '').trim();
    const reason = String(o.reason || '').trim();
    const out = [];
    if (outtext) {
        out.push({'do': 'say', text: outtext});
    }
    if (o.fail && reason) {
        out.push({'do': 'fail_attempt', reason: reason});
    }
    if (out.length) {
        graph.rules.push({id: ruleId('out'), once: true, on: {on: 'meter', meter: id, threshold: 'out'}, actions: out});
    }
    return id;
};

/**
 * Add a "Collect into a zone" task to a graph: carry count pieces of a thing into a zone.
 *
 * @param {Object} graph The task graph (changed in place).
 * @param {Object} o {title, thing, zone, count, required, scope}: scope 'room' counts everyone's deliveries in a live
 *     room; anything else leaves the task each their own (no scope written)
 * @returns {string} the new task's id
 */
export const collectInto = (graph, o) => {
    graph.objectives = list(graph.objectives);
    const id = uniqueId(`collect_${o.thing}`, idsOf(graph));
    const task = {id, type: 'collect', title: String(o.title || '').trim(), targets: [String(o.thing)],
        count: Math.round(bounded(o.count, 1, 1, 100)), into: String(o.zone), points: 1, required: o.required !== false};
    if (o.scope === 'room') {
        task.scope = 'room';
    }
    graph.objectives.push(task);
    return id;
};

/**
 * Set a meter's scope in a live room. Each their own is the default: no scope stored, so a meter left so is unchanged
 * in the graph.
 *
 * @param {Object} meter (changed in place)
 * @param {string} value room or personal
 */
const setScope = (meter, value) => {
    if (value === 'room') {
        meter.scope = 'room';
    } else if (value === 'personal') {
        delete meter.scope;
    }
};

/** @var {string[]} What a meter is when another world is added, in menu order: apart (nothing stored), or one with theirs. */
const COMMON = ['apart', 'same', 'sum'];

/**
 * Whether a meter is one with the worlds' that are added (common_meters.php). Apart is the default: nothing stored.
 *
 * @param {Object} meter (changed in place)
 * @param {string} value apart, same or sum
 */
const setCommon = (meter, value) => {
    if (value === 'apart') {
        delete meter.common;
    } else if (COMMON.includes(value)) {
        meter.common = value;
    }
};

/**
 * Whether a meter waits while the student is away. Only a student's own meter can; not waiting is the default: nothing stored.
 *
 * @param {Object} meter (changed in place)
 * @param {string} value wait, or anything else
 */
const setAway = (meter, value) => {
    if (value === 'wait' && scopeOf(meter) === 'personal') {
        meter.away = value;
    } else {
        delete meter.away;
    }
};

/**
 * Move one end of a meter; its start and thresholds are kept between the two. An end that is no number, or beyond the other
 * end, changes nothing.
 *
 * @param {Object} meter (changed in place)
 * @param {string} field min or max
 * @param {string} value the form value
 * @param {number} min the lower end now
 * @param {number} max the upper end now
 */
const setEnd = (meter, field, value, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n) || String(value).trim() === '' || (field === 'min' ? n >= max : n <= min)) {
        return;
    }
    meter[field] = n;
    const lo = field === 'min' ? n : min;
    const hi = field === 'max' ? n : max;
    meter.start = Math.min(hi, Math.max(lo, Number(meter.start) || lo));
    list(meter.thresholds).filter(isObject).forEach((t) => {
        t.at = Math.min(hi, Math.max(lo, Number(t.at) || 0));
    });
};

/**
 * Change one field of a meter, keeping it valid: min below max, start and thresholds within them.
 *
 * @param {Object} meter (changed in place)
 * @param {string} field name, start, decay, shown, scope, common, away, low, min or max
 * @param {string} value the form value
 */
export const setMeterField = (meter, field, value) => {
    const min = Number.isFinite(meter.min) ? meter.min : 0;
    const max = Number.isFinite(meter.max) ? meter.max : 100;
    switch (field) {
        case 'name':
            meter.name = String(value).trim();
            break;
        case 'shown':
            if (SHOWN.includes(value)) {
                meter.shown = value;
            }
            break;
        case 'scope':
            setScope(meter, value);
            if (scopeOf(meter) === 'room') {
                delete meter.away;
            }
            break;
        case 'away':
            setAway(meter, value);
            break;
        case 'common':
            setCommon(meter, value);
            break;
        case 'start':
            meter.start = bounded(value, meter.start, min, max);
            break;
        case 'decay':
            meter.decay = bounded(value, Number(meter.decay) || 0, 0, 1000);
            break;
        case 'min':
        case 'max':
            setEnd(meter, field, value, min, max);
            break;
    }
};

// Roles (DESIGN-shared-state.md section 6 and "Stage 3 contract: roles") ------------------------------------------
// graph.roles [{id, name, prompt?, max?, spot?, costume?}], graph.roles_alone 'one' (absent: all), objectives[].roles [ids].
// A role's costume (owner, 2026-12-22): the clothes a student wears while holding it, over their own avatar.
// A graph without roles is never given any of these keys; removing the last role takes them away again.

/** @var {RegExp} A role's spot: a role-play place's name and side, "pair1#a" (graph.js). */
const SPOT_PATTERN = /^[^#\s]+#[ab]$/;

/** @var {RegExp} A costume id of the avatar wardrobe (scene_validator::COSTUME_PATTERN, graph.js). */
const COSTUME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @var {string[]} What a student working alone holds, in menu order: every role (no key stored) or one they choose. */
const ALONE = ['all', 'one'];

/**
 * Fill {$a->key} placeholders.
 *
 * @param {string} text
 * @param {Object} a
 * @returns {string}
 */
const fillWords = (text, a) => Object.keys(a).reduce((t, key) => t.split(`{$a->${key}}`).join(String(a[key])), String(text));

/**
 * The graph's roles (entries that are objects).
 *
 * @param {Object} graph
 * @returns {Object[]}
 */
export const rolesOf = (graph) => list(graph && graph.roles).filter(isObject);

/**
 * What a student working alone holds: 'one' when the room says so, else 'all'.
 *
 * @param {Object} graph
 * @returns {string} 'all' or 'one'
 */
export const rolesAloneOf = (graph) => (isObject(graph) && graph.roles_alone === 'one' ? 'one' : 'all');

/**
 * Add a role to a graph, its id made from its name: new among the graph's roles and a valid id.
 *
 * @param {Object} graph The task graph (changed in place).
 * @param {string} name The role's name.
 * @returns {string} the new role's id
 */
export const addRole = (graph, name) => {
    const label = String(name || '').trim() || 'role';
    const taken = new Set(rolesOf(graph).map((r) => String(r.id)));
    // A name that does not start with a Latin letter (a number, another script) gets "role" in front, not "m_".
    const id = uniqueId(/^[A-Za-z]/.test(label) ? label : `role_${label}`, taken);
    graph.roles = list(graph.roles).concat([{id, name: label}]);
    return id;
};

/**
 * Change one field of a role, keeping it valid: a name is never emptied; an empty prompt, max, spot or costume is left
 * out (max then counts as 1; no costume: students keep their own clothes); max is a whole number of 0 or more (0: any
 * number); a spot is "place#a" or "place#b"; a costume is a costume id. The id never changes, so the tasks that name
 * it keep it.
 *
 * @param {Object} role (changed in place)
 * @param {string} field name, prompt, max, spot or costume
 * @param {string} value the form value
 */
export const setRoleField = (role, field, value) => {
    const text = String(value ?? '').trim();
    switch (field) {
        case 'name':
            if (text !== '') {
                role.name = text;
            }
            break;
        case 'prompt':
        case 'spot':
        case 'costume':
            if (text === '') {
                delete role[field];
            } else if (field === 'prompt' || (field === 'spot' ? SPOT_PATTERN : COSTUME_PATTERN).test(text)) {
                role[field] = text;
            }
            break;
        case 'max': {
            const n = Number(text);
            if (text === '') {
                delete role.max;
            } else if (Number.isFinite(n)) {
                role.max = Math.max(0, Math.round(n));
            }
            break;
        }
    }
};

/**
 * The costumes a role can be given in the editor: none (their own clothes) first, then the avatar wardrobe's costumes
 * by name when the names have come (else the ids); the role's own costume stays listed when the list lacks it.
 *
 * @param {Object} role
 * @param {Object} names costume id → its name (the string costume_<id>), maybe empty
 * @param {string} none the label of "their own clothes"
 * @returns {Object[]} [{value, label}]
 */
export const roleCostumeOptions = (role, names, none) => {
    const options = [{value: '', label: none}].concat(COSTUMES.map((id) => ({value: id,
        label: (names && typeof names[id] === 'string' && names[id]) || id})));
    const current = role && typeof role.costume === 'string' ? role.costume : '';
    if (current && !options.some((o) => o.value === current)) {
        options.push({value: current, label: current});
    }
    return options;
};

/**
 * Set which roles a task is for, in the order the graph declares them; only roles of the graph are kept, and a task
 * for no role (for everyone) has no roles key.
 *
 * @param {Object} objective (changed in place)
 * @param {string[]} ids
 * @param {Object} graph
 */
export const setTaskRoles = (objective, ids, graph) => {
    const wanted = new Set(list(ids).map(String));
    const kept = rolesOf(graph).map((r) => String(r.id)).filter((id, i, all) => wanted.has(id) && all.indexOf(id) === i);
    if (kept.length) {
        objective.roles = kept;
    } else {
        delete objective.roles;
    }
};

/**
 * Remove a role: from the graph's roles and from every task's roles (a task left with none is for everyone again,
 * its key gone). With the last role gone, the graph loses roles and roles_alone, as if it never had them.
 *
 * @param {Object} graph The task graph (changed in place).
 * @param {number} index The role's place in graph.roles.
 * @returns {string|null} the removed role's id
 */
export const removeRole = (graph, index) => {
    const roles = list(graph.roles);
    if (index < 0 || index >= roles.length) {
        return null;
    }
    const removed = isObject(roles[index]) ? String(roles[index].id) : null;
    graph.roles = roles.filter((r, i) => i !== index);
    list(graph.objectives).filter((o) => isObject(o) && Object.hasOwn(o, 'roles')).forEach((o) => {
        const left = list(o.roles).filter((id) => String(id) !== removed);
        if (left.length) {
            o.roles = left;
        } else {
            delete o.roles;
        }
    });
    if (graph.roles.length === 0) {
        delete graph.roles;
        delete graph.roles_alone;
    }
    return removed;
};

/**
 * Set what a student working alone holds: 'one' is stored, 'all' (the default) is left out.
 *
 * @param {Object} graph (changed in place)
 * @param {string} value all or one
 */
export const setRolesAlone = (graph, value) => {
    if (value === 'one') {
        graph.roles_alone = 'one'; // eslint-disable-line camelcase
    } else if (value === 'all') {
        delete graph.roles_alone;
    }
};

/**
 * The role-play places' sides a role's spot can name, from the rooms the editor holds: each scene's roleplaces (the
 * editor's document lists a pack room's own places there when the activity has none of its own; editor_manager
 * with_roleplaces()). One per place and side, "pair1#a", the first room's label where two rooms share a name.
 *
 * @param {Object[]} scenes
 * @param {Object} words {role: '{$a->place} ({$a->side}): {$a->role}', side: '{$a->place} ({$a->side})'}
 * @returns {Object[]} [{value, label}]
 */
export const roleSpotsOf = (scenes, words = {}) => {
    const found = [];
    const seen = new Set();
    list(scenes).filter(isObject).forEach((scene) => list(scene.roleplaces).filter((p) => isObject(p)
        && typeof p.pair === 'string' && p.pair !== '' && !/[#\s]/.test(p.pair) && (p.side === 'a' || p.side === 'b'))
        .forEach((p) => {
            const value = `${p.pair}#${p.side}`;
            if (seen.has(value)) {
                return;
            }
            seen.add(value);
            const a = {place: p.pair, side: p.side.toUpperCase(), role: String(p.name || '').trim()};
            found.push({value, label: a.role ? fillWords(words.role || '{$a->place} ({$a->side}): {$a->role}', a)
                : fillWords(words.side || '{$a->place} ({$a->side})', a)});
        }));
    return found;
};

/**
 * Create the Mechanics panel in a container.
 *
 * @param {HTMLElement} container The data-region="vrroom-editor-mechanics" element.
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @param {Object} hooks {houseRule(), barrier(), announce(text)}: open the room's house rules / add a no-entry block.
 * @returns {Object} {refresh(), destroy()}
 */
export const init = (container, model, hooks = {}) => {
    const keys = ['mechanics', 'mechanics_help', 'mechanicsmeters', 'mechanicsnometers', 'mechanicsmetername',
        'mechanicsstart', 'mechanicsdecay', 'mechanicsmin', 'mechanicsmax', 'mechanicsshown', 'mechanicsshown_bar',
        'mechanicsshown_number', 'mechanicsshown_none', 'mechanicsremovemeter', 'mechanicsinuse', 'mechanicspresets',
        'mechanicskeep', 'mechanicskeep_help', 'mechanicscollect', 'mechanicscollect_help', 'mechanicsthing',
        'mechanicsaway', 'mechanicsaway_run', 'mechanicsaway_wait', 'mechanicszone', 'mechanicslook', 'mechanicsamount',
        'mechanicslow', 'mechanicslowtext', 'mechanicslowtext_default',
        'mechanicsouttext', 'mechanicsouttext_default', 'mechanicsfail', 'mechanicsreason', 'mechanicsreason_default',
        'mechanicscount', 'mechanicstitle', 'mechanicsadd', 'mechanicsnothing', 'mechanicsnozone', 'mechanicsguarded',
        'mechanicsguarded_help', 'mechanicsbarrier', 'mechanicsbarrier_help', 'mechanicsadded', 'mechanicskeepname',
        'mechanicsnone', 'mechanicsthresholds', 'mechanicsrisesto', 'mechanicsfallsto',
        'mechanicsscope', 'mechanicsscope_personal', 'mechanicsscope_room',
        'mechanicsscope_help', 'mechanicscollectroom', 'mechanicspeople', 'mechanicspeople_personal', 'mechanicsgroup',
        'mechanicscommon', 'mechanicscommon_apart', 'mechanicscommon_same', 'mechanicscommon_sum', 'mechanicscommon_help',
        'storytaskheavy', 'storytasktogether',
        'editorchange_add',
        'editorchange_edit', 'editorchange_delete', 'mechanicsroles', 'mechanicsroles_help', 'mechanicsnoroles',
        'mechanicsaddrole', 'mechanicsnewrole', 'mechanicsremoverole', 'mechanicsrolename', 'mechanicsroleprompt',
        'mechanicsrolemax', 'mechanicsrolemax_help', 'mechanicsrolespot', 'mechanicsrolespot_help', 'mechanicsrolespot_none',
        'mechanicsrolespot_role', 'mechanicsrolespot_side', 'mechanicsrolespot_text', 'mechanicsrolesalone',
        'mechanicsrolecostume', 'mechanicsrolecostume_help', 'mechanicsrolecostume_none',
        'mechanicsrolesalone_all', 'mechanicsrolesalone_one', 'mechanicsrolesalone_help'];
    const str = {};
    // The costumes' names, when they have come; the ids are shown until then.
    let costumenames = {};
    let ready = false;
    let destroyed = false;
    const uid = `vrroom-mech-${Math.random().toString(36).slice(2, 8)}`;
    // Things students carry and show (DESIGN-carry-and-show §5): the room's Items list, its own module in its own
    // section of this panel, kept across this panel's redraws (it draws itself).
    const itemsbox = document.createElement('section');
    itemsbox.className = 'vrroom-editor-items mt-3';
    itemsbox.dataset.region = 'vrroom-editor-items';
    const items = initItems(itemsbox, model, {announce: hooks.announce});
    // What comes in a random order: a section of its own too.
    const shufflesbox = document.createElement('section');
    shufflesbox.className = 'mb-3';
    shufflesbox.dataset.region = 'vrroom-editor-shuffles';
    const shuffles = initShuffles(shufflesbox, model);

    const doc = () => model.getDocument();
    const graphOf = (d) => (isObject(d.graph) ? d.graph : {});
    const metersOf = (d) => list(graphOf(d).meters).filter(isObject);
    const fill = (text, a) => String(text).split('{$a}').join(String(a));
    const fillAll = (text, a) => Object.keys(a).reduce((t, key) => t.split(`{$a->${key}}`).join(String(a[key])), String(text));
    const oneDecimal = (x) => String(Math.round(x * 10) / 10);
    const scenes = () => list(doc().scenes).filter(isObject);
    const pick = (fn) => scenes().flatMap((scene) => fn(scene));

    const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    };
    const field = (label, control, col = 'col-12 col-md-6') => {
        const wrap = el('div', col);
        const lab = el('label', 'form-label', label);
        lab.htmlFor = control.id;
        wrap.append(lab, control);
        return wrap;
    };
    let n = 0;
    const input = (type, value, extra = {}) => {
        const node = el('input', type === 'checkbox' ? 'form-check-input' : 'form-control');
        node.type = type;
        node.id = `${uid}-${n++}`;
        if (type === 'checkbox') {
            node.checked = !!value;
        } else {
            node.value = value === undefined || value === null ? '' : String(value);
        }
        Object.assign(node, extra);
        return node;
    };
    const select = (options, selected) => {
        const node = el('select', 'form-select');
        node.id = `${uid}-${n++}`;
        options.forEach((o) => {
            const option = el('option', '', o.label);
            option.value = o.value;
            option.selected = o.value === selected;
            node.append(option);
        });
        return node;
    };

    /**
     * The "In a live room" choice, with its help.
     *
     * @param {string} selected 'personal' or 'room'
     * @returns {Object} {control, wrap}: the select, and the field holding it and its help
     */
    const scopeField = (selected) => {
        const control = select(SCOPES.map((s) => ({value: s, label: str[`mechanicsscope_${s}`]})), selected);
        const wrap = helped(str.mechanicsscope, control, str.mechanicsscope_help, 'col-12');
        return {control, wrap};
    };

    const transact = (key, what, mutate) => {
        model.transact(fill(str[key], what), (draft) => {
            if (!isObject(draft.graph)) {
                draft.graph = {schema: 'vrroom-graph/1', hidden: [], objectives: [], rules: []};
            }
            mutate(draft.graph);
        });
    };

    /**
     * Where a meter is used, by rule or task (a meter in use is not removed from here).
     *
     * @param {Object} graph
     * @param {string} id
     * @returns {boolean}
     */
    const inUse = (graph, id) => JSON.stringify([list(graph.rules), list(graph.objectives)])
        .includes(`"meter":${JSON.stringify(id)}`) || list(graph.rules).filter(isObject).flatMap((rule) => list(rule.actions))
        .some((action) => isObject(action) && ['show', 'hide'].includes(action.do) && String(action.target) === id);

    const meterCard = (meter, index, graph) => {
        const card = el('li', 'card mb-2');
        card.dataset.meterIndex = String(index);
        const body = el('fieldset', 'card-body row g-2');
        const legend = el('legend', 'h6 col-12 mb-0', meter.name || meter.id);
        body.append(legend);
        const change = (key) => (e) => transact('editorchange_edit', meter.name || meter.id, (g) => {
            const m = list(g.meters).filter(isObject)[index];
            if (m) {
                setMeterField(m, key, e.target.value);
            }
        });
        const nameinput = input('text', meter.name, {maxLength: 100});
        nameinput.dataset.key = 'name';
        nameinput.addEventListener('change', change('name'));
        body.append(field(str.mechanicsmetername, nameinput));
        const shown = select(SHOWN.map((s) => ({value: s, label: str[`mechanicsshown_${s}`]})), meter.shown || 'bar');
        shown.addEventListener('change', change('shown'));
        body.append(field(str.mechanicsshown, shown));
        [['start', meter.start, 'any'], ['decay', meter.decay ?? 0, 'any'], ['min', meter.min ?? 0, 'any'],
            ['max', meter.max ?? 100, 'any']].forEach(([key, value, step]) => {
            const box = input('number', value, {step});
            box.dataset.key = key;
            if (key === 'decay') {
                box.min = '0';
            }
            box.addEventListener('change', change(key));
            body.append(field(str[`mechanics${key}`], box, 'col-6 col-md-3'));
        });
        const scope = scopeOf(meter);
        const scopefield = scopeField(scope);
        scopefield.control.addEventListener('change', change('scope'));
        body.append(scopefield.wrap);
        if (scope === 'personal') {
            const away = select(AWAY.map((s) => ({value: s, label: str[`mechanicsaway_${s}`]})), meter.away || 'run');
            away.addEventListener('change', change('away'));
            body.append(field(str.mechanicsaway, away));
        }
        const common = select(COMMON.map((s) => ({value: s, label: str[`mechanicscommon_${s}`]})), meter.common || 'apart');
        common.addEventListener('change', change('common'));
        body.append(helped(str.mechanicscommon, common, str.mechanicscommon_help, 'col-12'));
        const need = peopleNeeded(graph, meter, scenes());
        if (need && need.people !== null && need.people > 1) {
            let text = fillAll(str.mechanicspeople, {add: oneDecimal(need.perSecond), lose: oneDecimal(need.decay),
                people: need.people});
            if (scope === 'personal') {
                text += ` ${str.mechanicspeople_personal}`;
            }
            const note = el('p', 'small col-12 mb-0', text);
            note.dataset.region = 'vrroom-mechanics-people';
            body.append(note);
        }
        const thresholds = list(meter.thresholds).filter(isObject);
        if (thresholds.length) {
            body.append(el('p', 'small text-body-secondary col-12 mb-0', `${str.mechanicsthresholds} ${thresholds
                .map((t) => thresholdInWords(t, str)).join(', ')}`));
        }
        const foot = el('div', 'col-12 d-flex justify-content-end');
        const used = inUse(graph, String(meter.id));
        const remove = el('button', 'btn btn-outline-danger btn-sm', str.mechanicsremovemeter);
        remove.type = 'button';
        remove.dataset.action = 'vrroom-mechanics-remove-meter';
        remove.disabled = used;
        if (used) {
            remove.title = str.mechanicsinuse;
            const note = el('span', 'small text-body-secondary me-2 align-self-center', str.mechanicsinuse);
            foot.append(note);
        }
        remove.addEventListener('click', () => transact('editorchange_delete', meter.name || meter.id, (g) => {
            g.meters = list(g.meters).filter((m, i) => i !== index);
            if (Array.isArray(g.hidden)) {
                g.hidden = g.hidden.filter((ref) => String(ref) !== String(meter.id));
            }
        }));
        foot.append(remove);
        body.append(foot);
        card.append(body);
        return card;
    };

    /**
     * A field with a help icon beside its label.
     *
     * @param {string} label
     * @param {HTMLElement} control
     * @param {string} text the help
     * @param {string} col
     * @returns {HTMLElement}
     */
    const helped = (label, control, text, col) => {
        const wrap = field(label, control, col);
        control.before(helpFor(label, text));
        return wrap;
    };

    /**
     * Focus a control of the panel after it was drawn again, or its roles heading.
     *
     * @param {string} selector
     */
    const focusAfter = (selector) => {
        const target = container.querySelector(selector) || document.getElementById(`${uid}-roles`);
        if (target) {
            if (target.id === `${uid}-roles`) {
                target.tabIndex = -1;
            }
            target.focus();
        }
    };

    /**
     * One role: its name, prompt, how many can hold it, its spot, and its removal (which takes it off every task).
     *
     * @param {Object} role
     * @param {number} index its place in graph.roles
     * @param {Object[]} spots the rooms' role-play sides [{value, label}]
     * @returns {HTMLElement}
     */
    const roleCard = (role, index, spots) => {
        const card = el('li', 'card mb-2');
        card.dataset.roleIndex = String(index);
        const body = el('fieldset', 'card-body row g-2');
        body.append(el('legend', 'h6 col-12 mb-0', role.name || role.id));
        const change = (key) => (e) => transact('editorchange_edit', role.name || role.id, (g) => {
            const r = list(g.roles)[index];
            if (isObject(r)) {
                setRoleField(r, key, e.target.value);
            }
        });
        const name = input('text', role.name, {maxLength: 100});
        name.dataset.key = 'name';
        name.addEventListener('change', change('name'));
        const max = input('number', Number.isFinite(role.max) ? role.max : 1, {min: 0, step: 1});
        max.dataset.key = 'max';
        max.addEventListener('change', change('max'));
        const prompt = input('text', role.prompt, {maxLength: 500});
        prompt.dataset.key = 'prompt';
        prompt.addEventListener('change', change('prompt'));
        body.append(field(str.mechanicsrolename, name, 'col-12 col-md-8'),
            helped(str.mechanicsrolemax, max, str.mechanicsrolemax_help, 'col-12 col-md-4'),
            field(str.mechanicsroleprompt, prompt, 'col-12'));
        // The spot: the rooms' role-play sides when the editor knows them (a spot not among them stays listed), else
        // typed as name#a or name#b.
        const current = typeof role.spot === 'string' ? role.spot : '';
        let spot;
        if (spots.length) {
            const options = [{value: '', label: str.mechanicsrolespot_none}].concat(spots);
            if (current && !spots.some((s) => s.value === current)) {
                options.push({value: current, label: current});
            }
            spot = select(options, current);
            body.append(helped(str.mechanicsrolespot, spot, str.mechanicsrolespot_help, 'col-12'));
        } else {
            spot = input('text', current, {maxLength: 100, placeholder: 'pair1#a'});
            body.append(helped(str.mechanicsrolespot, spot, `${str.mechanicsrolespot_help} ${str.mechanicsrolespot_text}`,
                'col-12'));
        }
        spot.dataset.key = 'spot';
        spot.addEventListener('change', change('spot'));
        // The costume worn while holding it (none: their own clothes); one not in the wardrobe's list stays listed.
        const costume = select(roleCostumeOptions(role, costumenames, str.mechanicsrolecostume_none),
            typeof role.costume === 'string' ? role.costume : '');
        costume.dataset.key = 'costume';
        costume.addEventListener('change', change('costume'));
        body.append(helped(str.mechanicsrolecostume, costume, str.mechanicsrolecostume_help, 'col-12'));
        const foot = el('div', 'col-12 d-flex justify-content-end');
        const remove = el('button', 'btn btn-outline-danger btn-sm', str.mechanicsremoverole);
        remove.type = 'button';
        remove.dataset.action = 'vrroom-mechanics-remove-role';
        remove.addEventListener('click', () => {
            transact('editorchange_delete', role.name || role.id, (g) => {
                removeRole(g, index);
            });
            refresh(true);
            focusAfter(`#${uid}-roles`);
        });
        foot.append(remove);
        body.append(foot);
        card.append(body);
        return card;
    };

    /**
     * The Roles card: the roles, "Add a role", and what a student working alone holds.
     *
     * @param {Object} graph
     * @returns {HTMLElement}
     */
    const rolesCard = (graph) => {
        const section = el('section', 'mb-3');
        section.dataset.region = 'vrroom-mechanics-roles';
        const heading = el('h4', 'h6', str.mechanicsroles);
        heading.id = `${uid}-roles`;
        section.setAttribute('aria-labelledby', heading.id);
        section.append(withHelp(heading, str.mechanicsroles_help));
        const roles = list(graph.roles);
        const spots = roleSpotsOf(scenes(), {role: str.mechanicsrolespot_role, side: str.mechanicsrolespot_side});
        if (roles.length) {
            const rolelist = el('ul', 'list-unstyled');
            rolelist.setAttribute('aria-labelledby', heading.id);
            roles.forEach((r, i) => {
                if (isObject(r)) {
                    rolelist.append(roleCard(r, i, spots));
                }
            });
            section.append(rolelist);
            const alone = select(ALONE.map((a) => ({value: a, label: str[`mechanicsrolesalone_${a}`]})), rolesAloneOf(graph));
            alone.dataset.key = 'roles_alone';
            alone.addEventListener('change', (e) => transact('editorchange_edit', str.mechanicsrolesalone, (g) => {
                setRolesAlone(g, e.target.value);
            }));
            const row = el('div', 'row g-2 mb-2');
            row.append(helped(str.mechanicsrolesalone, alone, str.mechanicsrolesalone_help, 'col-12 col-md-6'));
            section.append(row);
        } else {
            section.append(el('p', 'text-body-secondary', str.mechanicsnoroles));
        }
        const add = el('button', 'btn btn-secondary btn-sm', str.mechanicsaddrole);
        add.type = 'button';
        add.dataset.action = 'vrroom-mechanics-add-role';
        add.addEventListener('click', () => {
            let index = 0;
            transact('editorchange_add', str.mechanicsnewrole, (g) => {
                addRole(g, str.mechanicsnewrole);
                index = g.roles.length - 1;
            });
            refresh(true);
            // The new role's name is next to fill in.
            focusAfter(`[data-role-index="${index}"] input[data-key="name"]`);
            if (hooks.announce) {
                hooks.announce(fill(str.mechanicsadded, str.mechanicsnewrole));
            }
        });
        section.append(add);
        return section;
    };

    /**
     * A preset's zone starts as the one the room already carries the chosen thing into, if any.
     *
     * @param {HTMLSelectElement} thing
     * @param {HTMLSelectElement} zone
     */
    const followThing = (thing, zone) => {
        const pickZone = () => {
            const known = zoneOfThing(graphOf(doc()), thing.value);
            if (known && Array.from(zone.options).some((o) => o.value === known)) {
                zone.value = known;
            }
        };
        thing.addEventListener('change', pickZone);
        pickZone();
    };

    const presetCard = (title, help) => {
        const card = el('section', 'card mb-2');
        const body = el('div', 'card-body');
        const heading = el('h4', 'h6', title);
        heading.id = `${uid}-${n++}`;
        card.setAttribute('aria-labelledby', heading.id);
        body.append(withHelp(heading, help));
        card.append(body);
        return {card, body};
    };

    const keepForm = () => {
        const {card, body} = presetCard(str.mechanicskeep, str.mechanicskeep_help);
        card.dataset.preset = 'keep';
        const things = pick(carryablesOf);
        const zones = pick(zonesOf);
        if (!things.length || !zones.length) {
            body.append(el('p', 'mb-0', things.length ? str.mechanicsnozone : str.mechanicsnothing));
            return card;
        }
        const row = el('div', 'row g-2');
        const name = input('text', str.mechanicskeepname, {maxLength: 100});
        const thing = select(things, things[0].value);
        const zone = select(zones, zones[0].value);
        followThing(thing, zone);
        const look = select([{value: '', label: str.mechanicsnone}].concat(pick(lookablesOf)), '');
        const start = input('number', KEEP_DEFAULTS.start, {min: 1, max: 100, step: 'any'});
        const decay = input('number', KEEP_DEFAULTS.decay, {min: 0, step: 'any'});
        const amount = input('number', KEEP_DEFAULTS.amount, {min: 1, max: 100, step: 'any'});
        const low = input('number', KEEP_DEFAULTS.low, {min: 1, max: 99, step: 'any'});
        const lowtext = input('text', str.mechanicslowtext_default, {maxLength: 500});
        const outtext = input('text', str.mechanicsouttext_default, {maxLength: 500});
        const fail = input('checkbox', true);
        const reason = input('text', str.mechanicsreason_default, {maxLength: 255});
        const scope = scopeField('personal');
        row.append(field(str.mechanicsmetername, name), field(str.mechanicsthing, thing), field(str.mechanicszone, zone),
            field(str.mechanicslook, look), field(str.mechanicsstart, start, 'col-6 col-md-3'),
            field(str.mechanicsdecay, decay, 'col-6 col-md-3'), field(str.mechanicsamount, amount, 'col-6 col-md-3'),
            field(str.mechanicslow, low, 'col-6 col-md-3'), field(str.mechanicslowtext, lowtext, 'col-12'),
            field(str.mechanicsouttext, outtext, 'col-12'));
        const check = el('div', 'col-12 form-check ms-2');
        const checklabel = el('label', 'form-check-label', str.mechanicsfail);
        checklabel.htmlFor = fail.id;
        check.append(fail, checklabel);
        row.append(check, field(str.mechanicsreason, reason, 'col-12'), scope.wrap);
        fail.addEventListener('change', () => {
            reason.disabled = !fail.checked;
        });
        const add = el('button', 'btn btn-secondary btn-sm mt-2', str.mechanicsadd);
        add.type = 'button';
        add.dataset.action = 'vrroom-mechanics-add-keep';
        add.disabled = metersOf(doc()).length >= MAX_METERS;
        add.addEventListener('click', () => {
            const label = name.value.trim() || str.mechanicskeepname;
            transact('editorchange_add', label, (g) => {
                keepGoing(g, {name: label, thing: thing.value, zone: zone.value, look: look.value, start: start.value,
                    decay: decay.value, amount: amount.value, low: low.value, lowtext: lowtext.value,
                    outtext: outtext.value, fail: fail.checked, reason: reason.value, scope: scope.control.value});
            });
            added(label);
        });
        body.append(row, add);
        return card;
    };

    const collectForm = () => {
        const {card, body} = presetCard(str.mechanicscollect, str.mechanicscollect_help);
        card.dataset.preset = 'collect';
        const things = pick(carryablesOf);
        const zones = pick(zonesOf);
        if (!things.length || !zones.length) {
            body.append(el('p', 'mb-0', things.length ? str.mechanicsnozone : str.mechanicsnothing));
            return card;
        }
        const row = el('div', 'row g-2');
        const title = input('text', '', {maxLength: 255});
        const thing = select(things, things[0].value);
        const zone = select(zones, zones[0].value);
        followThing(thing, zone);
        const count = input('number', 3, {min: 1, max: 100, step: 1});
        const room = input('checkbox', false);
        const roomcheck = el('div', 'col-12 form-check ms-2');
        const roomlabel = el('label', 'form-check-label', str.mechanicscollectroom);
        roomlabel.htmlFor = room.id;
        roomcheck.append(room, roomlabel);
        row.append(field(str.mechanicstitle, title, 'col-12'), field(str.mechanicsthing, thing),
            field(str.mechanicszone, zone), field(str.mechanicscount, count, 'col-6 col-md-3'), roomcheck);
        const add = el('button', 'btn btn-secondary btn-sm mt-2', str.mechanicsadd);
        add.type = 'button';
        add.dataset.action = 'vrroom-mechanics-add-collect';
        add.addEventListener('click', () => {
            const label = title.value.trim() || str.mechanicscollect;
            transact('editorchange_add', label, (g) => {
                collectInto(g, {title: title.value, thing: thing.value, zone: zone.value, count: count.value,
                    scope: room.checked ? 'room' : 'personal'});
            });
            added(label);
        });
        body.append(row, add);
        return card;
    };

    /**
     * After a preset was added: the panel drawn again (its forms fresh), focus on the meters' heading, and said.
     *
     * @param {string} label
     */
    const added = (label) => {
        refresh(true);
        const heading = document.getElementById(`${uid}-meters`);
        if (heading) {
            heading.tabIndex = -1;
            heading.focus();
        }
        if (hooks.announce) {
            hooks.announce(fill(str.mechanicsadded, label));
        }
    };

    const houseCard = (title, help, action, run) => {
        const {card, body} = presetCard(title, help);
        const button = el('button', 'btn btn-outline-secondary btn-sm', title);
        button.type = 'button';
        button.dataset.action = action;
        button.addEventListener('click', run);
        body.append(button);
        return card;
    };

    const refresh = (force = false) => {
        if (!ready || destroyed) {
            return;
        }
        // A form being filled in is kept: the panel is drawn again only for changes from elsewhere.
        const active = document.activeElement;
        if (!force && active && container.contains(active)
                && (active.closest('[data-preset]') || itemsbox.contains(active) || shufflesbox.contains(active))) {
            return;
        }
        // A role's field just changed keeps the focus when the panel is drawn again.
        const rolecard = active && container.contains(active) && active.dataset && active.dataset.key
            ? active.closest('[data-role-index]') : null;
        const keep = rolecard ? `[data-role-index="${rolecard.dataset.roleIndex}"] [data-key="${active.dataset.key}"]` : '';
        const d = doc();
        const graph = graphOf(d);
        container.replaceChildren();
        const heading = el('h3', 'h5', str.mechanics);
        heading.id = `${uid}-heading`;
        container.setAttribute('aria-labelledby', heading.id);
        container.append(withHelp(heading, str.mechanics_help));
        // Group tasks (stage 4): about how many people the room needs at once, and the override for those alone.
        const groups = groupTasksOf(graph, scenes());
        if (groups.length) {
            const most = Math.max(...groups.map((g) => g.people));
            const note = el('p', 'small', fillAll(str.mechanicsgroup, {people: most,
                tasks: groupTasksLine(groups, str)}));
            note.dataset.region = 'vrroom-mechanics-group';
            container.append(note);
        }

        const presets = el('div', 'mb-3');
        presets.append(el('h4', 'h6 visually-hidden', str.mechanicspresets), keepForm(), collectForm());
        if (hooks.houseRule) {
            presets.append(houseCard(str.mechanicsguarded, str.mechanicsguarded_help, 'vrroom-mechanics-guarded',
                hooks.houseRule));
        }
        if (hooks.barrier) {
            presets.append(houseCard(str.mechanicsbarrier, str.mechanicsbarrier_help, 'vrroom-mechanics-barrier',
                hooks.barrier));
        }
        const meters = metersOf(d);
        const meterheading = el('h4', 'h6', str.mechanicsmeters);
        meterheading.id = `${uid}-meters`;
        const meterlist = el('ul', 'list-unstyled');
        meterlist.setAttribute('aria-labelledby', meterheading.id);
        meters.forEach((m, i) => meterlist.append(meterCard(m, i, graph)));
        container.append(meterheading, meters.length ? meterlist : el('p', 'text-body-secondary', str.mechanicsnometers),
            rolesCard(graph), shufflesbox, presets, itemsbox);
        const again = keep ? container.querySelector(keep) : null;
        if (again) {
            again.focus();
        }
    };

    const unsubscribe = model.on('change', () => refresh());
    getStrings(keys.map((key) => ({key, component: 'mod_vrroom'}))).then((values) => {
        keys.forEach((key, i) => {
            str[key] = values[i];
        });
        ready = true;
        refresh();
        return undefined;
    }).catch(Notification.exception);
    // The costumes' names; a separate chain, so the
    // panel never waits for them.
    getStrings(COSTUMES.map((id) => ({key: 'costume_' + id, component: 'mod_vrroom'}))).then((names) => {
        costumenames = {};
        COSTUMES.forEach((id, i) => {
            costumenames[id] = names[i];
        });
        if (ready && !destroyed) {
            refresh();
        }
        return undefined;
    }).catch(() => {
        costumenames = {};
    });

    return {
        refresh,
        destroy: () => {
            destroyed = true;
            unsubscribe();
            items.destroy();
            shuffles.destroy();
            container.replaceChildren();
        },
    };
};
