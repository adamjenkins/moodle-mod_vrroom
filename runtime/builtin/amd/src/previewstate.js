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
 * The teacher preview's controls, without the page (ROADMAP-platform §4 item 3; dev-docs mavr moodle-mod_vrroom
 * DESIGN-story-checker §2): what the side panel shows and what its buttons do, worked out here so that node --test
 * checks it; previewpanel.js draws it.
 *
 * What it shows, for any activity (nothing here knows a room): the current room's house rules, each in force, not yet
 * in force or cleared, and why, in the words of the conditions the runtime itself holds them by (conditions.js holds(),
 * houserules.js ruleStatus(), inForce(), fromFacts()); the meters (session getMeters()); the room clock's named times,
 * whether each has come and in how many minutes, deadlines marked; the tasks and their status.
 *
 * What the buttons do, in the browser's preview state only: move the room clock on (to its next named time, or by some
 * minutes) or hold it (a clock offset read by session attemptSeconds()); set a meter; mark a task done (both a preview
 * event the client evaluator applies, graph.js PREVIEW_VERB, kept in the page and never sent: a preview session has no
 * statement queue); start the preview again. A preview creates no attempt (config_builder: attempt id 0) and its
 * session sends nothing, so none of this can reach a grade or a report.
 *
 * Imports only dependency-free modules so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/previewstate
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {holds, clockOf} from 'vrroomruntime_builtin/conditions';
import {rulesOf, ruleStatus, inForce, fromFacts} from 'vrroomruntime_builtin/houserules';
import {startScene} from 'vrroomruntime_builtin/util';

/** @var {number} A jump to a named time lands this many seconds after it, so that the time has surely come. */
export const JUMP_PAST = 0.001;

/** @var {number} Most minutes one jump moves the clock on (the clock's own longest time, conditions.js MAX_MINUTES). */
export const MAX_JUMP_MINUTES = 600;

/**
 * Whether a value is a plain object.
 *
 * @param {*} value The value.
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A text with {name} placeholders filled (the words are loaded with such placeholders as their parameters).
 *
 * @param {string} template The text.
 * @param {Object} values name → value
 * @returns {string}
 */
export const fmt = (template, values = {}) => String(template || '').replace(/\{([a-z]+)\}/g, (whole, key) =>
    (Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole));

/**
 * Minutes as shown in the panel: whole minutes, or one decimal under ten.
 *
 * @param {number} seconds Seconds.
 * @returns {string}
 */
export const minutesText = (seconds) => {
    const minutes = Math.max(0, Number(seconds) || 0) / 60;
    return minutes < 10 ? String(Math.round(minutes * 10) / 10) : String(Math.round(minutes));
};

/**
 * A span of room time in words: "40 s", "8 min", "7 min 20 s" (whole seconds).
 *
 * @param {number} seconds
 * @param {Object} words {durs: '{s} s', durm: '{m} min', durms: '{m} min {s} s'}
 * @returns {string}
 */
export const durationText = (seconds, words) => {
    const whole = Math.round(Math.max(0, Number(seconds) || 0));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    if (!m) {
        return fmt(words.durs, {s: s});
    }
    return s ? fmt(words.durms, {m: m, s: s}) : fmt(words.durm, {m: m});
};

/**
 * The room clock of a preview: the real seconds since the preview started, moved on by the teacher's jumps, or held.
 *
 * @returns {Object} {at(real) → seconds the room reads, jump(seconds), hold(real), run(real), held()}
 */
export const createPreviewClock = () => {
    let shift = 0;
    let frozen = null;
    return {
        /**
         * The seconds the room reads now.
         *
         * @param {number} real The real seconds since the preview started.
         * @returns {number}
         */
        at(real) {
            return frozen === null ? real + shift : frozen;
        },
        /**
         * Move the clock on (never back).
         *
         * @param {number} seconds How far.
         */
        jump(seconds) {
            const s = Math.max(0, Number(seconds) || 0);
            shift += s;
            if (frozen !== null) {
                frozen += s;
            }
        },
        /**
         * Hold the clock where it is (WCAG 2.2.1: as long as the teacher needs).
         *
         * @param {number} real The real seconds now.
         */
        hold(real) {
            if (frozen === null) {
                frozen = real + shift;
            }
        },
        /**
         * Let a held clock run on from where it was held.
         *
         * @param {number} real The real seconds now.
         */
        run(real) {
            if (frozen !== null) {
                shift = frozen - real;
                frozen = null;
            }
        },
        /**
         * Whether the clock is held.
         *
         * @returns {boolean}
         */
        held() {
            return frozen !== null;
        },
    };
};

/**
 * Names of what conditions name, for one activity: endings (the person's name and the ending, _ as spaces), tasks, house rules,
 * things and course activities; an id the activity has not is shown as it is.
 *
 * @param {Object[]} scenes The activity's scenes.
 * @param {Object[]} objectives The tasks [{id, title}] (session view).
 * @param {Object} [extra] {places: Map of role-play place id → its name, activities: {cmid: name}} (the view's and the
 *     server's; an id not among them is shown as it is).
 * @returns {Object} {ending(id), objective(id), rule(id), object(id), activity(id), cleared(id), time(name)}
 */
export const namesOf = (scenes, objectives, extra = {}) => {
    const list = Array.isArray(scenes) ? scenes.filter(isObject) : [];
    const people = [];
    const rules = new Map();
    const things = new Map();
    list.forEach((scene) => {
        (Array.isArray(scene.characters) ? scene.characters : []).filter(isObject).forEach((c) => {
            if (typeof c.id === 'string') {
                people.push({id: c.id, name: String(c.name || c.id)});
            }
        });
        rulesOf(scene).forEach((r) => rules.set(r.id, r.name || r.id));
        (Array.isArray(scene.interactables) ? scene.interactables : []).filter(isObject).forEach((item) => {
            if (typeof item.id === 'string') {
                things.set(item.id, String(item.name || item.id));
            }
        });
    });
    // Longest id first: "guard-2" before "guard" for "guard-2-Through".
    people.sort((a, b) => b.id.length - a.id.length);
    const places = isObject(extra) ? extra.places : null;
    const activities = isObject(extra) ? extra.activities : null;
    const tasks = new Map((Array.isArray(objectives) ? objectives : []).filter(isObject)
        .map((o) => [String(o.id), String(o.title || o.id)]));
    return {
        ending: (id) => {
            const person = people.find((p) => id.startsWith(p.id + '-'));
            return person ? person.name + ': ' + id.slice(person.id.length + 1).replace(/_/g, ' ') : id;
        },
        objective: (id) => tasks.get(id) || id,
        rule: (id) => rules.get(id) || id,
        object: (id) => things.get(id) || id,
        activity: (id) => (isObject(activities) && typeof activities[id] === 'string' ? activities[id] : String(id)),
        cleared: (id) => (places instanceof Map && places.has(id) ? places.get(id) : String(id)),
        time: (name) => String(name),
    };
};

/**
 * A condition in words (the vocabulary of conditions.js).
 *
 * @param {Object} c The condition.
 * @param {Object} names namesOf().
 * @param {Object} words The panel's words (lang strings with {a} for their parameter).
 * @returns {string}
 */
export const describe = (c, names, words) => {
    if (!isObject(c)) {
        return words.condunknown || '';
    }
    const join = (list) => list.map((x) => describe(x, names, words)).join('; ');
    if (Object.prototype.hasOwnProperty.call(c, 'time')) {
        return fmt(c.is === 'after' ? words.condafter : words.condbefore, {a: names.time(String(c.time))});
    }
    if (Object.prototype.hasOwnProperty.call(c, 'round')) {
        return fmt(c.is === 'only' ? words.condroundonly : words.condroundfrom, {a: String(c.round)});
    }
    if (Object.prototype.hasOwnProperty.call(c, 'shuffle')) {
        const word = c.card === undefined ? 'condshuffleover' : 'condcard' + (c.place === undefined ? c.is : 'place');
        const card = String(c.card === undefined ? c.shuffle : c.card);
        return fmt(words[word], {a: card, card: card, place: String(c.place)});
    }
    if (isObject(c.not)) {
        return fmt(words.condnot, {a: describe(c.not, names, words)});
    }
    if (Array.isArray(c.all)) {
        return fmt(words.condall, {a: join(c.all)});
    }
    if (Array.isArray(c.any)) {
        return fmt(words.condany, {a: join(c.any)});
    }
    const atoms = [['ending', 'condending'], ['object', 'condobject'], ['objective', 'condobjective'],
        ['rule', 'condrule'], ['cleared', 'condcleared'], ['activity', 'condactivity']];
    for (const [key, word] of atoms) {
        if (Object.prototype.hasOwnProperty.call(c, key)) {
            const name = names[key](typeof c[key] === 'number' ? c[key] : String(c[key]));
            return fmt(words[word], {a: name});
        }
    }
    return words.condunknown || '';
};

/**
 * The room clock of a panel state, as ruleStatus() takes it.
 *
 * @param {Object} state {times, now, facts}
 * @returns {{times: Object, now: number, shuffles: Object}}
 */
const clockOfState = (state) => ({times: isObject(state.times) ? state.times : {}, now: Number(state.now) || 0,
    shuffles: (isObject(state.facts) && state.facts.shuffles) || {}});

/**
 * What was used since the last house-rule reset (ids of interacted objects: things, and endings '<person>-<End>').
 *
 * @param {Object[]} events The events in order.
 * @returns {Set<string>}
 */
const usedSinceReset = (events) => {
    let used = new Set();
    (Array.isArray(events) ? events : []).forEach((e) => {
        if (!e) {
            return;
        }
        if (e.type === 'rule' && e.verb === 'reset') {
            used = new Set();
        } else if (e.type === 'object' && e.verb === 'interacted') {
            used.add(e.id);
        }
    });
    return used;
};

/**
 * The current room's house rules: each in force, not yet in force or cleared, and why.
 *
 * @param {Object|null} scene The room (scene) shown.
 * @param {Object} state {events (all, in order), completed (Set of task ids), activities (Set), facts (session
 *     conditionFacts()), times, now}
 * @param {Object} names namesOf().
 * @param {Object} words The panel's words.
 * @returns {Object[]} [{id, name, state: 'inforce'|'waiting'|'cleared', why, strikes, max}]
 */
export const ruleRows = (scene, state, names, words) => {
    const rules = rulesOf(scene);
    const clock = clockOfState(state);
    const statusOf = (rule) => ruleStatus(rule, state.events, state.completed, state.activities, clock);
    const facts = Object.assign({}, state.facts || {}, {times: clock.times, now: clock.now});
    return rules.map((rule) => {
        const status = statusOf(rule);
        const row = {id: rule.id, name: rule.name || rule.id, strikes: status.strikes, max: rule.strikes};
        if (status.cleared) {
            // An until that holds says why; with none, someone in an enforcer's role let the student through.
            const untilfacts = {used: usedSinceReset(state.events), objectives: state.completed,
                activities: state.activities, times: clock.times, now: clock.now, shuffles: clock.shuffles};
            const met = rule.until.find((c) => holds(c, untilfacts));
            row.state = 'cleared';
            row.why = met ? fmt(words.whycleared, {a: describe(met, names, words)}) : words.whyletthrough;
            return row;
        }
        const own = fromFacts(rule, rules, statusOf, facts);
        if (inForce(rule, status, own)) {
            const from = rule.from.find((c) => holds(c, own));
            const why = from ? fmt(words.whyfrom, {a: describe(from, names, words)}) : words.whyalways;
            const until = rule.until.length ? fmt(words.whyuntil, {a: rule.until.map((c) => describe(c, names, words))
                .join('; ')}) : words.whynountil;
            row.state = 'inforce';
            row.why = why + ' ' + until;
            return row;
        }
        row.state = 'waiting';
        row.why = fmt(words.whywaiting, {a: rule.from.map((c) => describe(c, names, words)).join('; ')});
        return row;
    });
};

/**
 * The room clock's named times in the order they come: whether each has come, in how many seconds, deadlines marked.
 *
 * @param {Object|null} clock The scene's clock {times: {name: minutes}, deadlines}.
 * @param {Object} times name → seconds into the attempt, or null: never (session clockTimes()).
 * @param {number} now Seconds into the attempt now.
 * @returns {Object[]} [{name, minutes (as written), at (seconds or null), came, left (seconds, 0 once come), deadline}]
 */
export const clockRows = (clock, times, now) => {
    const {deadlines} = clockOf(clock);
    const t = isObject(times) ? times : {};
    return Object.keys(clockOf(clock).times).map((name) => {
        const at = typeof t[name] === 'number' && Number.isFinite(t[name]) ? t[name] : null;
        const came = at !== null && now >= at;
        return {name: name, minutes: clockOf(clock).times[name], at: at, came: came,
            left: at === null || came ? 0 : at - now, deadline: deadlines.includes(name)};
    }).sort((a, b) => {
        if (a.at === null && b.at === null) {
            return 0;
        }
        if (a.at === null || b.at === null) {
            return a.at === null ? 1 : -1;
        }
        return a.at - b.at || (a.name < b.name ? -1 : 1);
    });
};

/**
 * Where "Start the preview again" takes the visitor: the activity's first room (where a student starts) when they are
 * in another room of it, so a multi-room activity starts again from its beginning; null to stay in this room and go
 * back to its start point.
 *
 * @param {Object} config Launch config ({scenes, startscene}).
 * @param {string|null} here The id of the room the visitor is in.
 * @returns {string|null} The first room's id, or null.
 */
export const restartRoom = (config, here) => {
    const first = startScene(config || {});
    return first && first.id !== here ? first.id : null;
};

/**
 * How far to move the clock on to reach its next named time not come yet.
 *
 * @param {Object} times name → seconds, or null (session clockTimes()).
 * @param {number} now Seconds into the attempt now.
 * @returns {{name: string, seconds: number}|null} null when every time has come (or never comes)
 */
export const nextJump = (times, now) => {
    let best = null;
    Object.keys(isObject(times) ? times : {}).forEach((name) => {
        const at = times[name];
        if (typeof at !== 'number' || !Number.isFinite(at) || at <= now) {
            return;
        }
        if (!best || at < best.at || (at === best.at && name < best.name)) {
            best = {name: name, at: at};
        }
    });
    return best ? {name: best.name, seconds: best.at - now + JUMP_PAST} : null;
};

/**
 * The tasks and their status (session view objectives).
 *
 * @param {Object[]} objectives The view's objectives [{id, title, status, required}].
 * @returns {Object[]} [{id, title, status, required, done}]
 */
export const taskRows = (objectives) => (Array.isArray(objectives) ? objectives : []).filter(isObject)
    .map((o) => ({id: String(o.id), title: String(o.title || o.id), status: String(o.status || 'locked'),
        required: !!o.required, done: o.status === 'completed'}));

/**
 * The meters and their values now (session getMeters()).
 *
 * @param {Object[]} meters [{id, name, min, max, value}]
 * @returns {Object[]} [{id, name, min, max, value}] value rounded to two decimals
 */
export const meterRows = (meters) => (Array.isArray(meters) ? meters : []).filter(isObject)
    .map((m) => ({id: String(m.id), name: String(m.name || m.id), min: Number(m.min) || 0,
        max: Number.isFinite(Number(m.max)) ? Number(m.max) : 100, value: Math.round((Number(m.value) || 0) * 10) / 10}));

/**
 * Everything the panel shows now, from a preview session.
 *
 * @param {Object} session The preview session (session.js).
 * @param {Object} words The panel's words.
 * @param {Map|null} [places] The room's role-play places, id → name (the view's previewPlaces()).
 * @returns {Object} {rules, tasks, meters, clock: {rows, now, held, has}, weather: weatherRow(), closed}
 */
export const snapshot = (session, words, places = null) => {
    const view = session.getState() || {};
    const objectives = view.objectives || [];
    const facts = session.conditionFacts();
    const scene = session.getScene(session.sceneid);
    const names = namesOf(session.scenes, objectives, {places: places,
        activities: session.config ? session.config.activitynames : null});
    const completed = new Set(objectives.filter((o) => o.status === 'completed').map((o) => o.id));
    const events = session.allEvents().slice(session.roundStart());
    const rules = ruleRows(scene, {events: events, completed: completed, activities: facts.activities, facts: facts,
        times: facts.times, now: facts.now}, names, words);
    const clockscene = session.clockScene();
    const clock = session.previewclock || null;
    return {
        rules: rules,
        tasks: taskRows(objectives),
        meters: meterRows(session.getMeters()),
        clock: {rows: clockRows(clockscene ? clockscene.clock : null, facts.times, facts.now), now: facts.now,
            held: !!(clock && clock.held()), has: !!clockscene},
        weather: weatherRow(session.config, view),
        closed: !!session.closed,
    };
};

/**
 * The preview's weather line: the weather in effect (the one the rules set last, else the activity's own), shown only
 * in an activity with a weather or a rule that sets one.
 *
 * @param {Object|null} config The launch config (weather, graph).
 * @param {Object} view The session's view (weather).
 * @returns {Object} {has, name: '' (clear), rain, snow, autumn, winter, spring, summer, storm, mist, sand or ash}
 */
export const weatherRow = (config, view) => {
    const own = config && typeof config.weather === 'string' ? config.weather : '';
    const rules = config && config.graph && Array.isArray(config.graph.rules) ? config.graph.rules : [];
    const ruled = rules.some((rule) => rule && Array.isArray(rule.actions)
        && rule.actions.some((action) => action && action.do === 'weather'));
    const set = view && typeof view.weather === 'string' ? view.weather : null;
    let name = set === null ? own : set;
    if (name === 'clear') {
        name = '';
    }
    return {has: own !== '' || ruled, name: name};
};

/**
 * The preview's controls: each changes only this page's preview session and sends nothing.
 *
 * @param {Object} session The preview session (session.js; its preview* methods).
 * @param {Object} [hooks] {home() (the view puts the visitor back at the room's start), reload() (load the page again)}
 * @returns {Object} {jumpNext() → {name, seconds}|null, jumpBy(minutes) → seconds, hold(on), setMeter(id, value) →
 *     boolean, markDone(id) → boolean, restart() → 'restarted'|'reload'}
 */
export const createPreviewControls = (session, hooks = {}) => {
    const live = () => !!session && session.preview === true && !session.closed;
    return {
        jumpNext() {
            if (!live()) {
                return null;
            }
            const facts = session.conditionFacts();
            const next = nextJump(facts.times, facts.now);
            if (next) {
                session.previewJump(next.seconds);
            }
            return next;
        },
        jumpBy(minutes) {
            const m = Number(minutes);
            if (!live() || !Number.isFinite(m) || m <= 0) {
                return 0;
            }
            const seconds = Math.min(m, MAX_JUMP_MINUTES) * 60;
            session.previewJump(seconds);
            return seconds;
        },
        hold(on) {
            if (live()) {
                session.previewHold(!!on);
            }
        },
        setMeter(id, value) {
            const v = Number(value);
            if (!live() || !Number.isFinite(v) || !session.getMeters().some((m) => m.id === id)) {
                return false;
            }
            return session.previewRecord('meter', id, v);
        },
        markDone(id) {
            const task = ((session.getState() || {}).objectives || []).find((o) => o.id === id);
            if (!live() || !task || task.status === 'completed') {
                return false;
            }
            return session.previewRecord('objective', id, null);
        },
        restart() {
            if (!live()) {
                // A preview the room failed or ended has stopped in this page: load it again.
                if (typeof hooks.reload === 'function') {
                    hooks.reload();
                }
                return 'reload';
            }
            session.previewRestart();
            if (typeof hooks.home === 'function') {
                hooks.home();
            }
            return 'restarted';
        },
    };
};

/**
 * The string for a count: its own for none and for one, the plain key for any other number (no English plural is
 * made in code; each language words its own).
 *
 * @param {string} key The string for any other number
 * @param {number} n The count
 * @returns {string} key + 'none', key + 'one', or key
 */
export const countKey = (key, n) => {
    if (n === 0) {
        return key + 'none';
    }
    return n === 1 ? key + 'one' : key;
};

/**
 * Start a teacher preview from an item of the story (the Story tab's "Preview from here", mod_vrroom
 * editor_storypreview startPlan()): the room clock moved on to the plan's time, then the steps before the item done in
 * order, each as it happens in the room: a conversation's ending as its 'interacted' event (the task it completes and
 * the ending a later opening asks for), another task as a preview task (PREVIEW_VERB). All of it stays in this page's
 * preview session, which sends nothing. A step the room refuses (a locked task, one not in this room) is left undone
 * and listed. A time that has already come is not jumped back to.
 *
 * @param {Object} session The preview session (session.js).
 * @param {Object} plan {steps: [{ending}|{objective}], time: name|null, lead: seconds short of a deadline}
 * @returns {Object} {time: the time jumped to or null, done: [the ending or task ids done], refused: [ids]}
 */
export const applyStart = (session, plan) => {
    const out = {time: null, done: [], refused: []};
    const steps = plan && Array.isArray(plan.steps) ? plan.steps.filter(isObject) : [];
    const live = !!session && session.preview === true && !session.closed;
    if (!live) {
        steps.forEach((s) => out.refused.push(String(s.ending !== undefined ? s.ending : s.objective)));
        return out;
    }
    if (plan && typeof plan.time === 'string') {
        const facts = session.conditionFacts();
        const at = facts.times ? facts.times[plan.time] : null;
        // A deadline: some seconds short of it (plan.lead), so the attempt is still running; another time: just past.
        const lead = Number.isFinite(plan.lead) && plan.lead > 0 ? plan.lead : 0;
        const known = typeof at === 'number' && Number.isFinite(at);
        const to = lead ? at - lead : at + JUMP_PAST;
        if (known && to > facts.now) {
            session.previewJump(to - facts.now);
            out.time = plan.time;
        }
    }
    const controls = createPreviewControls(session);
    steps.forEach((s) => {
        if (typeof s.ending === 'string') {
            const status = session.record('interacted', 'object', s.ending, session.sceneid);
            (status === 'locked' || status === 'closed' ? out.refused : out.done).push(s.ending);
        } else if (typeof s.objective === 'string') {
            (controls.markDone(s.objective) ? out.done : out.refused).push(s.objective);
        }
    });
    return out;
};

/** @var {number} How far outside a zone (m) a preview started from a "visit a zone" task puts the visitor. */
export const ZONE_STEP_OUT = 0.6;

/**
 * Where a teacher preview started from a task puts the visitor (viewer.js previewStartAt): the task's place, as "Take me
 * there" finds it (guide3d placeOf()). For a "visit a zone" task whose place is in the zone, just outside it on the
 * visitor's side, facing it: put in the zone, the visitor would visit it at once and the task (and what it starts, the
 * walk's end at the airport's gate) would be done before the teacher sees it.
 *
 * @param {Object} spot {position: [x, y, z], face: [x, y, z]|null} (guide3d placeOf())
 * @param {Object|null} zone The task's zone, for a "visit a zone" task ({center, size}), else null.
 * @param {number[]} here Where the visitor stands now.
 * @returns {Object} {target: [x, y, z], look: [x, y, z]|null}
 */
export const startSpot = (spot, zone, here) => {
    const c = zone && Array.isArray(zone.center) ? zone.center.map(Number) : null;
    const s = zone && Array.isArray(zone.size) ? zone.size.map(Number) : null;
    const p = spot.position;
    const hx = s ? Math.abs(s[0]) / 2 : 0;
    const hz = s ? Math.abs(s[2]) / 2 : 0;
    if (!c || !s || ![c[0], c[2], hx, hz].every(Number.isFinite) || Math.abs(p[0] - c[0]) > hx || Math.abs(p[2] - c[2]) > hz) {
        return {target: p, look: spot.face || null};
    }
    // From the zone's centre towards the visitor (else towards +z), to its edge and a step beyond.
    let dx = Array.isArray(here) ? here[0] - c[0] : 0;
    let dz = Array.isArray(here) ? here[2] - c[2] : 0;
    const far = Math.hypot(dx, dz);
    [dx, dz] = far > 0.01 ? [dx / far, dz / far] : [0, 1];
    const edge = Math.min(Math.abs(dx) > 1e-9 ? hx / Math.abs(dx) : Infinity, Math.abs(dz) > 1e-9 ? hz / Math.abs(dz) : Infinity);
    const out = edge + ZONE_STEP_OUT;
    return {target: [c[0] + dx * out, p[1], c[2] + dz * out], look: [c[0], p[1], c[2]]};
};
