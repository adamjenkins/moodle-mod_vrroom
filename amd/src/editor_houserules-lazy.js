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
 * The room editor's house rules (the scene's 'houserules'; runtime houserules.js): a zone of the room a student must
 * not walk into until something has happened, with warnings and then a reset.
 *
 * Below the people of the room, each rule is a row: its name, its zone (one of the room's zones), what clears it
 * (endings of the room's people's conversations, things to use, a role-play place whose player lets people through),
 * who enforces it (the room's people: the nearest says the warning), the strikes (1-5: the last brings the reset), a
 * warning for each strike before the last, and the reset: a fade, or a cut scene (a built-in or one of the activity's
 * own: editor_cutscenes picker()), the start point to land on and a line to say. A room with example rules
 * (room_houserules: the airport's, the fire station's) offers "Add
 * this room's house rules", which copies a rule in with the zone, the landing start point and anything else it needs
 * that the room lacks. Every change is one undoable step of the editor model; the save checks the whole room.
 *
 * @module     mod_vrroom/editor_houserules-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model-lazy';
import {picker as cutscenePicker} from 'mod_vrroom/editor_cutscenes-lazy';
import {conditionPicker} from 'mod_vrroom/editor_conditions-lazy';

/** The condition kinds a house rule's from may test (scene_validator: the usual ones and another rule cleared). */
export const FROM_ATOMS = Object.freeze(['ending', 'objective', 'time', 'activity', 'object', 'has', 'rule']);

/** @var {string[]} Lang strings (mod_vrroom). */
const STRINGS = ['storyhouserulefrom', 'editorhouserules', 'editorhouserules_help', 'editorhouseruleexamples', 'editorhouseruleadd',
    'editorhouserulename', 'editorhouserulezone', 'editorhouseruleuntil', 'editorhouseruleenforcers',
    'editorhouserulestrikes', 'editorhouserulewarning', 'editorhouseruleshow', 'editorhouseruleshow_fade',
    'editorhouseruleshow_cutscene', 'editorhouserulecameras', 'editorhouserulecamerasusual', 'editorhouserulelanding',
    'editorhouserulelandingstart', 'editorhouseruleline',
    'editorhouseruleremove', 'editorhouserulenozone', 'editorhouserulenew', 'editorhouseruletape',
    'editorhouserulenountil', 'editorhouseruleactivity', 'editorhouseruleactivitymissing', 'editorbarriername',
    'editorbarrierwarning', 'editoraddbarrier', 'logicobjective', 'editorhouseruleending', 'editorhouserulegroup_activity',
    'editorhouserulegroup_cleared', 'editorhouserulegroup_ending', 'editorhouserulegroup_object',
    'editorhouserulegroup_objective', 'editorhouserulelandingnamed', 'editorhouserulelandingnumber',
    'editorhouseruleroleplay', 'editorhouseruleroleplayside', 'editorhouseruleshowall'];

/** @var {number} Most strikes of a rule (scene_validator::MAX_STRIKES). */
export const MAX_STRIKES = 5;

/** @var {number[]} A "No entry until..." block's size: 3 m across, 2.5 m high, 0.6 m deep (a slab across a way). */
export const BARRIER_SIZE = [3, 2.5, 0.6];

/**
 * A "No entry until..." block: a slab zone standing on the floor at a point, and a house rule on it with the usual
 * defaults (3 strikes, a warning before each of the first two, a fade back to the start point), nothing yet chosen to
 * let them through, and no tape.
 *
 * @param {Object} o {zone, rule (ids), name, warning (text), centre (the floor point), landing (start point id or '')}
 * @returns {{zone: Object, rule: Object}}
 */
export const barrierFor = (o) => {
    const reset = {show: 'fade', line: ''};
    if (o.landing) {
        reset.landing = o.landing;
    }
    return {
        zone: {id: o.zone, name: o.name, center: [o.centre[0], o.centre[1] + BARRIER_SIZE[1] / 2, o.centre[2]],
            size: BARRIER_SIZE.slice()},
        rule: {id: o.rule, name: o.name, zone: o.zone, until: [], enforcers: [], roles: [], strikes: 3,
            warnings: o.warning ? [o.warning, o.warning] : [], reset: reset, tape: false},
    };
};

/**
 * When a zone is deleted, the house rules on it go too (a rule must name a zone of the room); a "No entry until..."
 * block is its zone.
 *
 * @param {Object} scene The scene (changed in place).
 * @param {string} zoneid The zone gone.
 * @returns {number} how many rules went
 */
export const forgetZone = (scene, zoneid) => {
    const before = Array.isArray(scene.houserules) ? scene.houserules : [];
    scene.houserules = before.filter((r) => r.zone !== zoneid);
    return before.length - scene.houserules.length;
};

/**
 * When a person is taken out of a room, the house rules forget them: they no longer say the warnings (the server
 * refuses an enforcer who is not in the room), and their conversation endings are no longer waited for (an ending of
 * someone gone can never be reached). Endings are <person id>-<name>, so another person whose id merely begins the
 * same way keeps theirs.
 *
 * @param {Object} scene The scene (changed).
 * @param {string} personid The person's id.
 * @param {string[]} others The ids of the people still in the room.
 */
export const forgetPerson = (scene, personid, others) => {
    (Array.isArray(scene.houserules) ? scene.houserules : []).filter((r) => Array.isArray(r.enforcers)).forEach((r) => {
        r.enforcers = r.enforcers.filter((id) => id !== personid);
    });
    forgetEndings(scene, personid, others);
};

/**
 * When a person has no conversation any more, no house rule waits for one of its endings. They may still say the warnings.
 *
 * @param {Object} scene The scene (changed).
 * @param {string} personid The person's id.
 * @param {string[]} others The ids of the people in the room.
 */
export const forgetEndings = (scene, personid, others) => {
    const longer = others.filter((id) => id !== personid && id.startsWith(personid + '-'));
    const theirs = (ending) => typeof ending === 'string' && ending.startsWith(personid + '-')
        && !longer.some((id) => ending.startsWith(id + '-'));
    (Array.isArray(scene.houserules) ? scene.houserules : []).forEach((r) => {
        if (Array.isArray(r.until)) {
            r.until = r.until.filter((c) => !(c && theirs(c.ending)));
        }
    });
};

/**
 * Whether a conversation ending's name says it went wrong ("Refused", "No_passport", "Not_flying", "Turned_away",
 * "Failed_check"). Endings carry no mark of their own, so the name is all there is; the teacher can still tick one.
 *
 * @param {string} end The ending's name.
 * @returns {boolean}
 */
export const failureEnding = (end) => /(^|_)(no|not|never|refus\w*|fail\w*|denied|deny|reject\w*|turned|lost|wrong|bad)(_|$)/i
    .test(String(end).replace(/[\s-]+/g, '_'));

/**
 * A rule's until conditions, with each conversation ending widened to that person's other endings that don't mean
 * failure: a conversation that ends another way (the security officer's hand search instead of the detector) still
 * lets the visitor through, and one that ends in a refusal does not.
 *
 * @param {Object} scene The scene.
 * @param {Object[]} until The rule's conditions.
 * @returns {Object[]} the conditions, each once
 */
export const everyEnding = (scene, until) => {
    // Each person's own endings, as conditions name them ("<person id>-<ending>").
    const byperson = (Array.isArray(scene.characters) ? scene.characters : []).map((person) => {
        const ends = clearersOf({characters: [person]}, []).map((c) => c.condition.ending);
        const good = ends.filter((e) => !failureEnding(e.slice(String(person.id).length + 1)));
        return {id: String(person.id), ends: ends, good: good};
    });
    const out = [];
    const seen = new Set();
    const push = (c) => {
        const key = keyOf(c);
        if (!seen.has(key)) {
            seen.add(key);
            out.push(c);
        }
    };
    until.forEach((c) => {
        push(c);
        const person = c && typeof c.ending === 'string' ? byperson.find((p) => p.ends.includes(c.ending)) : null;
        if (person) {
            person.good.forEach((e) => push({ending: e}));
        }
    });
    return out;
};

/**
 * Copy one of the room's example rules into a scene: the rule, and the zone, landing start point and things it needs
 * that the scene lacks. Enforcers the scene has no person for are left out (the warning then comes as a notice).
 *
 * @param {Object} scene The scene (changed in place).
 * @param {Object} example {rule, zone, spawn, interactables} (room_houserules::examples_for()).
 * @returns {boolean} false when the scene has the rule already
 */
export const addExample = (scene, example) => {
    scene.houserules = Array.isArray(scene.houserules) ? scene.houserules : [];
    if (scene.houserules.some((r) => r.id === example.rule.id)) {
        return false;
    }
    const copy = (v) => JSON.parse(JSON.stringify(v));
    scene.zones = Array.isArray(scene.zones) ? scene.zones : [];
    if (example.zone && !scene.zones.some((z) => z.id === example.zone.id)) {
        scene.zones.push(copy(example.zone));
    }
    scene.spawn = Array.isArray(scene.spawn) ? scene.spawn : [];
    if (example.spawn && !scene.spawn.some((s) => s.id === example.spawn.id)) {
        scene.spawn.push(copy(example.spawn));
    }
    scene.interactables = Array.isArray(scene.interactables) ? scene.interactables : [];
    (example.interactables || []).forEach((item) => {
        if (!scene.interactables.some((i) => i.id === item.id)) {
            scene.interactables.push(copy(item));
        }
    });
    const people = new Set((Array.isArray(scene.characters) ? scene.characters : []).map((c) => c.id));
    const rule = copy(example.rule);
    rule.enforcers = (rule.enforcers || []).filter((id) => people.has(id));
    rule.until = everyEnding(scene, Array.isArray(rule.until) ? rule.until : []);
    scene.houserules.push(rule);
    return true;
};

/**
 * An id as words: "checked_in" → "Checked in", "cafe-bar" → "Cafe bar".
 *
 * @param {string} id The id.
 * @returns {string}
 */
const readable = (id) => {
    const words = String(id).replace(/[_-]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/** @var {string[]} The until list's groups, in the order shown. */
const GROUPS = ['objective', 'activity', 'ending', 'object', 'cleared'];

/** @var {number} How many of a group are shown before "Show all". */
const FOLD_AFTER = 6;

/**
 * The until list in groups under headings: the first six of each shown, and any ticked one past them; the rest folded
 * behind "Show all (n)". Empty groups are left out.
 *
 * @param {Object[]} list clearersOf() (and withMissing()).
 * @param {Object} heads The heading of each kind.
 * @param {Set<string>} chosen The keys ticked.
 * @returns {Object[]} [{kind, heading, shown, folded}]
 */
export const groupsOf = (list, heads, chosen) => GROUPS.map((kind) => {
    const items = list.filter((c) => c.kind === kind);
    return {kind: kind, heading: heads[kind] || kind,
        shown: items.filter((c, i) => i < FOLD_AFTER || chosen.has(c.key)),
        folded: items.filter((c, i) => i >= FOLD_AFTER && !chosen.has(c.key))};
}).filter((g) => g.shown.length + g.folded.length > 0);

/**
 * What can clear a rule in a scene: each ending of its people's conversations, each thing to use, each role-play place.
 *
 * @param {Object} scene The scene.
 * @param {Object[]} spots Role-play places {spot, label}.
 * @param {Object[]} objectives The activity's tasks (graph.objectives), listed first.
 * @param {string} untitled The label of a task without a title ("Task {$a}").
 * @param {Object[]} activities The course's activities with completion tracking ({cmid, name}), listed after the tasks.
 * @param {string} completedin The label of one ("{$a} (completed)").
 * @param {Object} words Labels: ending ("{$a->who}: … {$a->end}"), roleplay ("… {$a->place}: {$a->role}") and roleplayside
 *     ("… {$a->place}, side {$a->side}", for a side whose role has no name).
 * @returns {Object[]} [{key, condition, kind ('objective', 'activity', 'ending', 'object' or 'cleared'), label}]
 */
export const clearersOf = (scene, spots, objectives = [], untitled = 'Task {$a}', activities = [],
        completedin = '{$a}', words = {}) => {
    const fill = (text, values) => Object.keys(values).reduce((t, name) => t.split(`{$a->${name}}`).join(values[name]),
        text);
    const list = [];
    (Array.isArray(objectives) ? objectives : []).forEach((o, i) => {
        if (o && typeof o.id === 'string' && o.id) {
            const title = typeof o.title === 'string' ? o.title.trim() : '';
            list.push({key: `objective:${o.id}`, condition: {objective: o.id}, kind: 'objective',
                label: title || untitled.replace('{$a}', String(i + 1))});
        }
    });
    (Array.isArray(activities) ? activities : []).forEach((a) => {
        if (a && Number.isInteger(a.cmid) && a.cmid > 0) {
            list.push({key: `activity:${a.cmid}`, condition: {activity: a.cmid}, kind: 'activity',
                label: completedin.replace('{$a}', String(a.name || a.cmid))});
        }
    });
    (Array.isArray(scene.characters) ? scene.characters : []).forEach((c) => {
        const lines = c.dialogue && c.dialogue.lines ? c.dialogue.lines : {};
        const endings = new Set();
        Object.values(lines).forEach((line) => (Array.isArray(line.replies) ? line.replies : []).forEach((r) => {
            if (typeof r.end === 'string' && r.end) {
                endings.add(r.end);
            }
        }));
        endings.forEach((end) => {
            const id = `${c.id}-${end}`;
            list.push({key: `ending:${id}`, condition: {ending: id}, kind: 'ending',
                label: fill(words.ending || '{$a->who}: {$a->end}', {who: c.name || c.id, end: readable(end)})});
        });
    });
    (Array.isArray(scene.interactables) ? scene.interactables : []).forEach((i) => {
        if (i && i.id && i.kind !== 'orb') {
            list.push({key: `object:${i.id}`, condition: {object: i.id}, kind: 'object', label: String(i.name || i.id)});
        }
    });
    (spots || []).filter((s) => String(s.spot).startsWith('roleplay:')).forEach((s) => {
        const [, pair = '', side = ''] = String(s.spot).split(':');
        const role = typeof s.role === 'string' ? s.role.trim() : '';
        // The room's own name for the place (its pair's label), else its id as words.
        const place = typeof s.place === 'string' && s.place.trim() ? s.place.trim() : readable(pair);
        const label = role ? fill(words.roleplay || '{$a->place}: {$a->role}', {place: place, role: role})
            : fill(words.roleplayside || '{$a->place}, side {$a->side}', {place: place, side: side.toUpperCase()});
        list.push({key: `cleared:${s.spot}`, condition: {cleared: s.spot}, kind: 'cleared', label: label});
    });
    return list;
};

/**
 * The key of an until condition (as clearersOf() names them).
 *
 * @param {Object} c The condition.
 * @returns {string}
 */
const keyOf = (c) => {
    if (c.ending) {
        return `ending:${c.ending}`;
    }
    if (c.object) {
        return `object:${c.object}`;
    }
    if (c.objective) {
        return `objective:${c.objective}`;
    }
    if (Number.isInteger(c.activity)) {
        return `activity:${c.activity}`;
    }
    return `cleared:${c.cleared}`;
};

/**
 * The until choices, plus any activity the rule still waits on that is no longer in this course (deleted, or not in a
 * restored copy): shown so it can be unticked; until then it stops everyone.
 *
 * @param {Object[]} offered clearersOf().
 * @param {Object} rule The rule.
 * @param {string} missing The label of such an activity.
 * @returns {Object[]}
 */
export const withMissing = (offered, rule, missing) => {
    const list = offered.slice();
    (Array.isArray(rule.until) ? rule.until : []).filter((c) => c && Number.isInteger(c.activity)
        && !list.some((o) => o.key === keyOf(c))).forEach((c) => list.push({key: keyOf(c), condition: c, kind: 'activity',
        label: missing}));
    return list;
};

/**
 * Set up the house rules list.
 *
 * @param {HTMLElement} region Where it goes.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context {presets}.
 * @param {Object} deps {announce(text)}
 * @returns {{refresh: Function}}
 */
export const init = (region, model, context, deps) => {
    const str = {};
    // Words for the until list's labels (clearersOf()).
    const labelwords = {};
    // The course's activities with completion tracking (editor_manager info, activity_gates::choices()).
    const courseactivities = (context.info && context.info.activities) || [];
    let ready = false;
    const sceneNow = () => model.getActiveScene();
    const defOf = (scene) => {
        const env = scene && scene.environment;
        return env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] || null : null;
    };
    const rulesOf = (scene) => (Array.isArray(scene.houserules) ? scene.houserules : []);
    const offerOf = (scene) => {
        const def = defOf(scene);
        const examples = def && Array.isArray(def.houserules) ? def.houserules : [];
        return examples.filter((e) => !rulesOf(scene).some((r) => r.id === e.rule.id));
    };
    const spotsOf = (scene) => {
        const def = defOf(scene);
        const spots = def && Array.isArray(def.spots) ? def.spots : [];
        if (Array.isArray(scene.roleplaces)) {
            // The activity's own copy keeps the room's name for each place (the room's spot of the same pair).
            const placeOf = (pair) => (spots.find((s) => String(s.spot).startsWith(`roleplay:${pair}:`)) || {}).place || '';
            return scene.roleplaces.filter((p) => p && p.pair && p.side)
                .map((p) => ({spot: `roleplay:${p.pair}:${p.side}`, label: `${p.pair} (${p.side})`, role: p.name || '',
                    place: placeOf(p.pair)}));
        }
        return spots;
    };
    const change = (label, mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return false;
        }
        return model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            return target ? mutate(target) : false;
        });
    };
    // Story editor: the picker of a rule's from (a list: any one holding puts the rule in force).
    const pickFrom = conditionPicker(() => ({doc: model.getDocument(), scene: model.getActiveScene(),
        activities: courseactivities, spots: []}), {allowed: FROM_ATOMS, list: true, idprefix: 'vrroom-houserule-from'});
    const edit = (id, mutate) => change(str.editorhouserules, (target) => {
        const rule = rulesOf(target).find((r) => r.id === id);
        return rule ? mutate(rule, target) !== false : false;
    });

    const addExamples = () => {
        const offer = offerOf(sceneNow());
        if (offer.length && change(str.editorhouseruleexamples, (target) => {
            let added = false;
            offer.forEach((e) => {
                added = addExample(target, e) || added;
            });
            return added;
        })) {
            deps.announce(`${str.editorhouseruleexamples}: ${offer.map((e) => e.rule.name).join(', ')}`);
        }
    };
    const addRule = () => {
        const scene = sceneNow();
        const zones = Array.isArray(scene.zones) ? scene.zones : [];
        if (!zones.length) {
            deps.announce(str.editorhouserulenozone);
            return;
        }
        change(str.editorhouseruleadd, (target) => {
            target.houserules = rulesOf(target);
            target.houserules.push({id: model.newId('hr'), name: str.editorhouserulenew, zone: zones[0].id, until: [],
                enforcers: [], roles: [], strikes: 3, warnings: [], reset: {show: 'fade', line: ''}});
            return true;
        });
    };
    const remove = (id) => change(str.editorhouseruleremove, (target) => {
        const i = rulesOf(target).findIndex((r) => r.id === id);
        if (i < 0) {
            return false;
        }
        target.houserules.splice(i, 1);
        return true;
    });

    const field = (labeltext, input) => {
        const wrap = document.createElement('label');
        wrap.className = 'd-flex flex-column small me-2 mb-1';
        wrap.append(labeltext, input);
        return wrap;
    };
    const input = (key, value, onchange, type = 'text') => {
        const el = document.createElement('input');
        el.type = type;
        el.className = 'form-control form-control-sm';
        el.value = value;
        el.dataset.key = key;
        el.addEventListener('change', () => onchange(el.value));
        return el;
    };
    const select = (key, options, value, onchange) => {
        const el = document.createElement('select');
        el.className = 'form-select form-select-sm';
        el.dataset.key = key;
        options.forEach(([v, label]) => el.add(new Option(label, v, false, v === value)));
        el.addEventListener('change', () => onchange(el.value));
        return el;
    };
    const checks = (legendtext, items, chosen, onchange) => {
        const box = document.createElement('fieldset');
        box.className = 'small me-2 mb-1';
        const legend = document.createElement('legend');
        legend.className = 'small mb-0 fs-6';
        legend.textContent = legendtext;
        box.append(legend);
        items.forEach((item) => {
            const label = document.createElement('label');
            label.className = 'form-check';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'form-check-input';
            cb.checked = chosen.has(item.key);
            cb.dataset.key = item.key;
            cb.addEventListener('change', () => onchange(item, cb.checked));
            const text = document.createElement('span');
            text.className = 'form-check-label';
            text.textContent = item.label;
            label.append(cb, text);
            box.append(label);
        });
        return box;
    };

    // The groups a teacher opened with "Show all" (rule id and kind), kept while the list is drawn again.
    const unfolded = new Set();
    const groupedChecks = (legendtext, list, chosen, ruleid, onchange) => {
        const box = document.createElement('fieldset');
        box.className = 'small me-2 mb-1 w-100';
        box.dataset.region = 'vrroom-houserule-until';
        const legend = document.createElement('legend');
        legend.className = 'small mb-0 fs-6';
        legend.textContent = legendtext;
        box.append(legend);
        const heads = {objective: str.editorhouserulegroup_objective, activity: str.editorhouserulegroup_activity,
            ending: str.editorhouserulegroup_ending, object: str.editorhouserulegroup_object,
            cleared: str.editorhouserulegroup_cleared};
        groupsOf(list, heads, chosen).forEach((g) => {
            const open = unfolded.has(`${ruleid}:${g.kind}`);
            const group = checks(g.heading, open ? g.shown.concat(g.folded) : g.shown, chosen, onchange);
            group.className = 'small ms-2 mb-1';
            group.dataset.group = g.kind;
            group.querySelector('legend').className = 'small mb-0 fw-semibold';
            if (g.folded.length && !open) {
                const more = document.createElement('button');
                more.type = 'button';
                more.className = 'btn btn-link btn-sm p-0';
                more.dataset.action = 'vrroom-houserule-showall';
                more.textContent = str.editorhouseruleshowall.replace('{$a}', String(g.shown.length + g.folded.length));
                more.addEventListener('click', () => {
                    unfolded.add(`${ruleid}:${g.kind}`);
                    refresh();
                });
                group.append(more);
            }
            box.append(group);
        });
        return box;
    };

    // The reset: shown as a fade or a cut scene (which one), where the visitor lands, and the line they say.
    const resetFields = (li, rule, scene, k) => {
            const reset = rule.reset || {};
            const shows = [['fade', str.editorhouseruleshow_fade]];
            if (reset.cutscene) {
                shows.push(['cutscene', str.editorhouseruleshow_cutscene]);
            }
            li.append(field(str.editorhouseruleshow, select(k('show'), shows, reset.show || 'fade', (v) => edit(rule.id, (r) => {
                r.reset = Object.assign({}, r.reset, {show: v});
            }))));
            // Which cut scene: a built-in or one of the activity's own (editor_cutscenes); none is a fade.
            li.append(cutscenePicker(null, {scene: scene, current: reset.cutscene || '', key: k('cutscene'),
                onChange: (name) => edit(rule.id, (r) => {
                    r.reset = Object.assign({}, r.reset, {show: name ? 'cutscene' : 'fade'});
                    if (name) {
                        r.reset.cutscene = name;
                    } else {
                        delete r.reset.cutscene;
                    }
                })}).element);
            // Which of the room's camera sets films the cut scene (cutscene_<set>_<beat>); none: the room's usual shots.
            const def = defOf(scene);
            const sets = def && Array.isArray(def.camerasets) ? def.camerasets.slice() : [];
            if (reset.cameras && !sets.includes(reset.cameras)) {
                sets.push(reset.cameras);
            }
            if (reset.cutscene && sets.length) {
                li.append(field(str.editorhouserulecameras, select(k('cameras'),
                    [['', str.editorhouserulecamerasusual]].concat(sets.map((n) => [n, n])), reset.cameras || '',
                    (v) => edit(rule.id, (r) => {
                        r.reset = Object.assign({}, r.reset);
                        if (v) {
                            r.reset.cameras = v;
                        } else {
                            delete r.reset.cameras;
                        }
                    }))));
            }
            const landings = [['', str.editorhouserulelandingstart]]
                .concat((Array.isArray(scene.spawn) ? scene.spawn : []).map((s, i) => [s.id, s.name
                    ? str.editorhouserulelandingnamed.replace('{$a}', s.name)
                    : str.editorhouserulelandingnumber.replace('{$a}', String(i + 1))]));
            li.append(field(str.editorhouserulelanding, select(k('landing'), landings, reset.landing || '', (v) => edit(rule.id,
                (r) => {
                    r.reset = Object.assign({}, r.reset);
                    if (v) {
                        r.reset.landing = v;
                    } else {
                        delete r.reset.landing;
                    }
                }))));
            li.append(field(str.editorhouseruleline, input(k('line'), reset.line || '', (v) => edit(rule.id, (r) => {
                r.reset = Object.assign({}, r.reset, {line: v});
            }))));
    };

    const row = (rule, scene) => {
        const li = document.createElement('li');
        li.className = 'd-flex flex-wrap align-items-end py-1 border-bottom';
        li.dataset.houserule = rule.id;
        const k = (name) => `${rule.id}-${name}`;
        li.append(field(str.editorhouserulename, input(k('name'), rule.name || '', (v) => edit(rule.id, (r) => {
            r.name = v;
        }))));
        const zones = (Array.isArray(scene.zones) ? scene.zones : []).map((z) => [z.id, z.name || z.id]);
        li.append(field(str.editorhouserulezone, select(k('zone'), zones, rule.zone, (v) => edit(rule.id, (r) => {
            r.zone = v;
        }))));
        const strikes = [];
        for (let n = 1; n <= MAX_STRIKES; n++) {
            strikes.push([String(n), String(n)]);
        }
        const count = Number.isInteger(rule.strikes) ? rule.strikes : 3;
        li.append(field(str.editorhouserulestrikes, select(k('strikes'), strikes, String(count), (v) => edit(rule.id, (r) => {
            r.strikes = Number(v);
            r.warnings = (r.warnings || []).slice(0, r.strikes - 1);
        }))));
        for (let n = 0; n < count - 1; n++) {
            const warnings = Array.isArray(rule.warnings) ? rule.warnings : [];
            li.append(field(str.editorhouserulewarning.replace('{$a}', String(n + 1)), input(k(`warning${n}`),
                warnings[n] || '', (v) => edit(rule.id, (r) => {
                    r.warnings = Array.isArray(r.warnings) ? r.warnings : [];
                    while (r.warnings.length < n) {
                        r.warnings.push(r.warnings[r.warnings.length - 1] || v);
                    }
                    r.warnings[n] = v;
                    r.warnings = r.warnings.filter((w) => w.trim() !== '');
                }))));
        }
        resetFields(li, rule, scene, k);
        // Story editor: in force only from when one of these holds (none: from the start), like the airport's "no
        // going back out", which starts once security is cleared.
        const fromrow = document.createElement('div');
        fromrow.className = 'w-100 mb-1';
        fromrow.dataset.region = 'vrroom-houserule-from';
        const fromlabel = document.createElement('div');
        fromlabel.className = 'small';
        fromlabel.textContent = str.storyhouserulefrom;
        fromrow.append(fromlabel, pickFrom(Array.isArray(rule.from) ? rule.from : [], (list) => {
            const now = Array.isArray(rule.from) ? rule.from : [];
            if (JSON.stringify(list) === JSON.stringify(now)) {
                return;
            }
            edit(rule.id, (r) => {
                if (list.length) {
                    r.from = list;
                } else {
                    delete r.from;
                }
            });
        }));
        li.append(fromrow);
        // What clears it, and who enforces it.
        const until = new Set((Array.isArray(rule.until) ? rule.until : []).map(keyOf));
        const graph = (model.getDocument() || {}).graph || {};
        const offered = withMissing(clearersOf(scene, spotsOf(scene), graph.objectives, str.logicobjective,
            courseactivities, str.editorhouseruleactivity, labelwords), rule, str.editorhouseruleactivitymissing);
        li.append(groupedChecks(str.editorhouseruleuntil, offered, until, rule.id, (item, on) => edit(rule.id,
            (r) => {
                const list = (Array.isArray(r.until) ? r.until : []).filter((c) => keyOf(c) !== item.key);
                if (on) {
                    list.push(item.condition);
                }
                r.until = list;
                // A role-play place that clears the rule is also one whose player enforces it.
                if (item.kind === 'cleared') {
                    const roles = new Set(Array.isArray(r.roles) ? r.roles : []);
                    if (on) {
                        roles.add(item.condition.cleared);
                    } else {
                        roles.delete(item.condition.cleared);
                    }
                    r.roles = Array.from(roles);
                }
            })));
        const people = (Array.isArray(scene.characters) ? scene.characters : [])
            .map((c) => ({key: c.id, label: c.name || c.id}));
        // Who says the warnings, and the tape students see: one group.
        const enforcing = document.createElement('div');
        enforcing.className = 'd-flex flex-column align-items-start w-100';
        enforcing.dataset.region = 'vrroom-houserule-enforcing';
        enforcing.append(checks(str.editorhouseruleenforcers, people, new Set(rule.enforcers || []), (item, on) => edit(rule.id,
            (r) => {
                const list = (Array.isArray(r.enforcers) ? r.enforcers : []).filter((id) => id !== item.key);
                if (on) {
                    list.push(item.key);
                }
                r.enforcers = list;
            })));
        // A block's tape line, shown to students until the rule lets them through.
        const tape = document.createElement('label');
        tape.className = 'form-check small me-2 mb-1';
        const tapebox = document.createElement('input');
        tapebox.type = 'checkbox';
        tapebox.className = 'form-check-input';
        tapebox.checked = rule.tape === true;
        tapebox.dataset.key = k('tape');
        tapebox.addEventListener('change', () => edit(rule.id, (r) => {
            r.tape = tapebox.checked;
        }));
        const tapetext = document.createElement('span');
        tapetext.className = 'form-check-label';
        tapetext.textContent = str.editorhouseruletape;
        tape.append(tapebox, tapetext);
        enforcing.append(tape);
        li.append(enforcing);
        if (!until.size) {
            const none = document.createElement('p');
            none.className = 'small text-warning-emphasis w-100 mb-1';
            none.dataset.region = 'vrroom-houserule-nountil';
            none.textContent = str.editorhouserulenountil;
            li.append(none);
        }
        const removebutton = document.createElement('button');
        removebutton.type = 'button';
        removebutton.className = 'btn btn-sm btn-outline-danger mb-1';
        removebutton.dataset.action = 'vrroom-houserule-remove';
        removebutton.textContent = str.editorhouseruleremove;
        removebutton.addEventListener('click', () => remove(rule.id));
        const foot = document.createElement('div');
        foot.className = 'd-flex justify-content-end w-100';
        foot.append(removebutton);
        li.append(foot);
        return li;
    };

    const refresh = () => {
        if (!ready) {
            return;
        }
        const scene = sceneNow();
        const env = scene && scene.environment;
        const room = !!env && env.type !== 'panorama';
        const focused = region.contains(document.activeElement) && document.activeElement.dataset
            ? document.activeElement.dataset.key : '';
        region.classList.toggle('d-none', !room);
        region.replaceChildren();
        if (!room) {
            return;
        }
        const heading = document.createElement('h3');
        heading.className = 'h6 mt-2 mb-1';
        heading.id = (region.id || 'vrroom-editor-houserules') + '-heading';
        region.setAttribute('aria-labelledby', heading.id);
        heading.textContent = str.editorhouserules;
        const help = document.createElement('p');
        help.className = 'small text-body-secondary mb-1';
        help.textContent = str.editorhouserules_help;
        const list = document.createElement('ul');
        list.className = 'list-unstyled mb-2';
        list.setAttribute('aria-labelledby', heading.id);
        // One tab stop for the whole list (editor_keyboard): arrows between rules, Enter to edit one.
        list.dataset.roving = 'houserules';
        rulesOf(scene).forEach((rule) => list.append(row(rule, scene)));
        const buttons = document.createElement('div');
        buttons.className = 'd-flex flex-wrap gap-2';
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'btn btn-sm btn-secondary';
        add.dataset.action = 'vrroom-houserule-add';
        add.textContent = str.editorhouseruleadd;
        add.addEventListener('click', addRule);
        buttons.append(add);
        const offer = offerOf(scene);
        if (offer.length) {
            const examples = document.createElement('button');
            examples.type = 'button';
            examples.className = 'btn btn-sm btn-outline-secondary';
            examples.dataset.action = 'vrroom-houserule-examples';
            examples.textContent = `${str.editorhouseruleexamples} (${offer.map((e) => e.rule.name).join(', ')})`;
            examples.addEventListener('click', addExamples);
            buttons.append(examples);
        }
        region.append(heading, help, list, buttons);
        if (focused) {
            const again = region.querySelector(`[data-key="${CSS.escape(focused)}"]`);
            if (again) {
                again.focus();
            }
        }
    };

    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        Object.assign(labelwords, {ending: str.editorhouseruleending, roleplay: str.editorhouseruleroleplay,
            roleplayside: str.editorhouseruleroleplayside});
        ready = true;
        refresh();
        return null;
    }).catch(() => null);
    // Selecting a block's zone brings its rule into view.
    const showRuleOf = () => {
        const ref = model.getSelection();
        region.querySelectorAll('[data-houserule]').forEach((li) => li.classList.remove('bg-primary-subtle'));
        const scene = sceneNow();
        if (!ref || ref.kind !== 'zone' || !scene) {
            return;
        }
        const rule = rulesOf(scene).find((r) => r.zone === ref.id);
        const li = rule ? region.querySelector(`[data-houserule="${CSS.escape(rule.id)}"]`) : null;
        if (li) {
            li.classList.add('bg-primary-subtle');
            li.scrollIntoView({block: 'nearest'});
        }
    };

    /**
     * Add a "No entry until..." block standing at a floor point: its zone and its rule, the zone selected (to move and
     * size it with the usual handles).
     *
     * @param {number[]} at The floor point.
     * @returns {boolean} whether it was added
     */
    const addBarrier = (at) => {
        const scene = sceneNow();
        if (!scene || !ready) {
            return false;
        }
        const spawns = Array.isArray(scene.spawn) ? scene.spawn : [];
        const made = barrierFor({zone: model.newId('z'), rule: model.newId('hr'), name: str.editorbarriername,
            warning: str.editorbarrierwarning, centre: at, landing: spawns.length ? spawns[0].id : ''});
        const added = change(str.editoraddbarrier, (target) => {
            target.zones = Array.isArray(target.zones) ? target.zones : [];
            target.houserules = rulesOf(target);
            target.zones.push(made.zone);
            target.houserules.push(made.rule);
            return true;
        });
        if (added) {
            model.select({scene: scene.id, kind: 'zone', id: made.zone.id});
            deps.announce(str.editoraddbarrier);
        }
        return added;
    };

    model.on('change', () => {
        refresh();
        showRuleOf();
    });
    model.on('scene', refresh);
    model.on('select', showRuleOf);
    return {refresh: refresh, addBarrier: addBarrier};
};
