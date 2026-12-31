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
 * The accessible list view: the stations of every room as ordinary page sections, usable with a
 * keyboard and a screen reader, emitting the same statements as the 3D room.
 *
 * Objects the tasks ask for (keys, things to use, objects to pick up) get a button, audio and
 * video play in the page, and portals say where they lead.
 *
 * @module     vrroomruntime_builtin/listview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import Notification from 'core/notification';
import Pending from 'core/pending';
import Templates from 'core/templates';
import {movedThings} from 'vrroomruntime_builtin/moving';
import {createListStrikes} from 'vrroomruntime_builtin/strikeroom';
import {scriptedSource, startLineOf} from 'vrroomruntime_builtin/characters';
import {isSilent} from 'vrroomruntime_builtin/rounds';
import {onFootWords, showAlong, showPeople, whereaboutsOf} from 'vrroomruntime_builtin/listpeople';
import {brainTalks, loadBrain, loadGoalWords} from 'vrroomruntime_builtin/freetalk';
import {createListFree} from 'vrroomruntime_builtin/listfree';
import {createVoices} from 'vrroomruntime_builtin/voices';
import {bindSoundButton, isMuted, onMuted, setMuted} from 'vrroomruntime_builtin/sound';
import {refreshReplies, replyKey} from 'vrroomruntime_builtin/replies';
import {answerOf, nextTask, withGuide} from 'vrroomruntime_builtin/guide';
import {guidanceOf, loadWords, placesOf, withDirections} from 'vrroomruntime_builtin/places';
import {screensOf, chooseFields, screenLines} from 'vrroomruntime_builtin/textscreens';
import {getString, getStrings} from 'core/str';
import {createProgress, fillItemList, markItem} from 'vrroomruntime_builtin/panels';
import {itemChangeTexts} from 'vrroomruntime_builtin/announcer';
import {createItemIcon} from 'vrroomruntime_builtin/inventory';
import {cleanGlitch, glitchWords, writeGlitch} from 'vrroomruntime_builtin/glitch';
import {renderQuestion} from 'vrroomruntime_builtin/question';
import {askInList} from 'vrroomruntime_builtin/listquestion';
import {createTalkQuestions, saidOf} from 'vrroomruntime_builtin/talkquestion';
import {mediaItems} from 'vrroomruntime_builtin/media';
import {headings, readoutText, shown, shownValue, valueAt} from 'vrroomruntime_builtin/exhibitreadouts';
import {goalsAt, heldBy} from 'vrroomruntime_builtin/exhibitgoals';
import {simModule} from 'vrroomruntime_builtin/modulenames';
import {settled, slid} from 'vrroomruntime_builtin/handles';
import {eventId} from 'vrroomruntime_builtin/exhibit';
import {createDrawers} from 'vrroomruntime_builtin/listdrawer';
import {placeAt} from 'vrroomruntime_builtin/listmoved';
import {createNotices} from 'vrroomruntime_builtin/notices';
import {BADGES, region, plainText, announce, showMessage, clearMessage, startScene} from 'vrroomruntime_builtin/util';
import {createMeterHud} from 'vrroomruntime_builtin/meterview';
import {createRoleChoice} from 'vrroomruntime_builtin/rolechoice';
import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {createPaintings} from 'vrroomruntime_builtin/handwork';
import {hiddenWith} from 'vrroomruntime_builtin/lieswith';
import {carryable, carryActions, carryOnce, carryShown} from 'vrroomruntime_builtin/listcarry';
import {createListHeld, heldChoices, moveChoices, shadowChoices} from 'vrroomruntime_builtin/listheld';
import {choicesOf, createListWorked} from 'vrroomruntime_builtin/listworked';
import {hasCanvas, hasTools, toolSpec} from 'vrroomruntime_builtin/toolrules';

/** @var {number} So many lines the rules say stand over the list at a time: there is room, and nothing comes late. */
const LINES_MOST = 6;

/** @var {number} Up to so many choices are named one by one, more as from the first to the last. */
const NAMED_MOST = 6;

/**
 * Let something go on by itself: nobody waits for it, and a failure is only logged.
 *
 * @param {Promise} promise
 */
const quietly = (promise) => {
    promise.catch((e) => Log.debug(e));
};

/**
 * Fill a labels object with this runtime's strings when they come (it is used at once with its defaults).
 *
 * @param {Object} labels name => default text
 * @param {Object} keys name => string key in vrroomruntime_builtin
 * @param {Function} [loaded] Called once the strings are in (to draw again what showed the defaults)
 * @returns {Object} labels
 */
const loadStrings = (labels, keys, loaded = null) => {
    const names = Object.keys(keys);
    getStrings(names.map((name) => ({key: keys[name], component: 'vrroomruntime_builtin'}))).then((texts) => {
        names.forEach((name, k) => {
            labels[name] = texts[k];
        });
        if (loaded) {
            loaded();
        }
        return undefined;
    }).catch(() => undefined);
    return labels;
};

/**
 * Ids the tasks ask the student to use: interact targets and collect targets.
 *
 * @param {Object} graph The client graph.
 * @returns {Set<string>}
 */
const usableIds = (graph) => {
    const ids = new Set();
    const objectives = graph && Array.isArray(graph.objectives) ? graph.objectives : [];
    objectives.forEach((o) => {
        if (!o) {
            return;
        }
        if (o.type === 'interact' && o.target) {
            ids.add(String(o.target));
        } else if (o.type === 'collect' && Array.isArray(o.targets)) {
            o.targets.forEach((t) => ids.add(String(t)));
        }
    });
    return ids;
};

/**
 * The scenes of the launch config, start room first, then the others in their order.
 *
 * @param {Object} config Launch config.
 * @returns {Object[]}
 */
const orderedScenes = (config) => {
    const scenes = Array.isArray(config.scenes) ? config.scenes.filter((s) => s && s.id) : [];
    const first = startScene(config);
    if (!first) {
        return scenes;
    }
    return [first].concat(scenes.filter((s) => s.id !== first.id));
};

/**
 * The file URL of an item of the given kind.
 *
 * @param {Object} item Interactable.
 * @param {string} kind The kind that carries a file ('image', 'media').
 * @returns {string} URL or ''
 */
const fileUrl = (item, kind) => (item.kind === kind && item.file && item.file.url ? item.file.url : '');

/**
 * The picture an item shows: a picture's, or one painted on a wall.
 *
 * @param {Object} item Interactable.
 * @returns {string} '' for none
 */
const pictureUrl = (item) => fileUrl(item, 'image') || fileUrl(item, 'paint');

/**
 * The question slot a hotspot opens.
 *
 * @param {Object} item Interactable.
 * @param {Object} content Its content.
 * @returns {number|null}
 */
const questionSlot = (item, content) => {
    if (item.kind !== 'hotspot' || content.question === null || content.question === undefined) {
        return null;
    }
    return Number(content.question);
};

/**
 * An exhibit in the list: what it is, its parts and what each does, its marked moments (the 3D tools' words), and its
 * readouts' values at each marked moment (the gauges' table; slice 4). The table read (its card or station opened)
 * counts as each of its readouts read, as a click on a gauge or on a line of the panel does in 3D (readevents).
 *
 * @param {Object} item Interactable.
 * @returns {Object|null}
 */
const exhibitContext = (item) => {
    if (item.kind !== 'exhibit' || !item.exhibit) {
        return null;
    }
    const markers = (item.exhibit.time && item.exhibit.time.markers) || [];
    const offered = !item.tools || item.tools.readouts !== false;
    // A simulation's readouts have no table over moments (they come from the running simulation, in 3D only).
    const readouts = offered ? (item.exhibit.readouts || []).filter((r) => r.source !== 'sim') : [];
    const sim = item.exhibit.sim && item.exhibit.sim.available ? item.exhibit.sim : null;
    const inside = (!item.tools || item.tools.inside !== false) ? item.exhibit.inside || null : null;
    return {
        summary: plainText(item.exhibit.summary || ''),
        about: plainText(item.exhibit.about || ''),
        parts: (item.exhibit.parts || []).map((p) => ({title: plainText(p.title || p.node), text: plainText(p.text || '')})),
        hasmoments: markers.length > 0,
        moments: markers.map((m) => ({title: plainText(m.title || m.id)})),
        hasreadouts: readouts.length > 0 && markers.length > 0,
        readoutheads: readouts.map((r) => ({title: plainText(r.unit ? `${r.title || r.id} (${r.unit})` : r.title || r.id)})),
        readoutrows: markers.map((m) => ({moment: plainText(m.title || m.id),
            cells: readouts.map((r) => ({value: shown(valueAt(r.table, m.t))}))})),
        readevents: readouts.map((r) => eventId(item.id, 'readout', r.id)).join(' '),
        readitem: item.id,
        ...insideContext(inside),
        ...simContext(sim),
        ...simReadoutsContext(item),
    };
};

/**
 * An exhibit's inside in the list (slice 5): how much bigger, and the rides (the list view cannot go in: it says what
 * is there).
 *
 * @param {Object|null} inside The exhibit's inside.
 * @returns {Object}
 */
const insideContext = (inside) => ({
    hasinside: !!inside,
    insidescale: inside ? Math.round(inside.scale || 1) : 0,
    insiderides: inside ? (inside.rides || []).map((r) => ({title: plainText(r.title || r.id)})) : [],
});

/**
 * An exhibit's simulation in the list (slice 7): it runs in the 3D room only; the list says what can be changed, and
 * how far.
 *
 * @param {Object|null} sim The exhibit's simulation.
 * @returns {Object}
 */
/**
 * A setting's value as its field in the list holds it: hundredths kept as whole numbers are written as decimals.
 *
 * @param {Object} p The parameter.
 * @param {number} value Its value.
 * @returns {number|string}
 */
const inField = (p, value) => (p.scale && !Array.isArray(p.names) ? (value * p.scale).toFixed(p.decimals || 0) : value);

/**
 * A setting's field in the list: a number, or a choice by name where its steps have names (a gear's steps).
 *
 * @param {Object} p The parameter.
 * @param {number} value Its value.
 * @returns {Object} {min, max, step, value, options (with names only: [{value, label, selected}])}
 */
const fieldOf = (p, value) => {
    const field = {min: inField(p, p.min), max: inField(p, p.max), step: p.step ? inField(p, p.step) : 'any',
        value: inField(p, value)};
    if (Array.isArray(p.names)) {
        field.options = p.names.map((name, i) => {
            const v = p.min + i * (p.step || 1);
            return {value: v, label: plainText(name), selected: v === value};
        });
    }
    return field;
};

/**
 * What a setting can be set to: a few choices by their words, else from the least to the most.
 *
 * @param {Object} p The parameter.
 * @returns {string}
 */
const rangeText = (p) => {
    if (!p.unit && Array.isArray(p.names) && p.names.length <= NAMED_MOST) {
        return p.names.join(', ');
    }
    return p.names || p.scale ? `${shownValue(p, p.min)}–${shownValue(p, p.max)}` : `${p.min}–${p.max} ${p.unit || ''}`.trim();
};

/**
 * A simulation exhibit's part of the list view (the list is the accessible way through a room: every task in it must
 * be doable there, a simulation's readouts too): the settings the student can change in the list (a number each: a
 * parameter that is not a choice and not the student's own view), its readouts (source 'sim'), their event ids, and the
 * values it opens with (the package's defaults, the teacher's opens_with.sim within the limits, as in 3D). The values
 * come from the module's reader() (the simulation contract's optional THREE-free part); a module without one shows
 * the settings as text only, as before.
 *
 * @param {Object} item Interactable.
 * @returns {Object|null} {module, variant, values, controls: [{index, id, title, min, max, step, value, options}],
 *     readouts: [{id, title, unit, output}], events: [event id]}
 */
export const listSim = (item) => {
    const ex = item && item.kind === 'exhibit' ? item.exhibit : null;
    const sim = ex && ex.sim && ex.sim.available && Array.isArray(ex.sim.params) ? ex.sim : null;
    if (!sim) {
        return null;
    }
    const opens = item.opens_with && item.opens_with.sim && typeof item.opens_with.sim === 'object' ? item.opens_with.sim : {};
    const values = sim.params.map((p) => (Number.isFinite(Number(opens[p.id]))
        ? Math.min(p.max, Math.max(p.min, Number(opens[p.id]))) : p.default));
    const offered = !item.tools || item.tools.readouts !== false;
    const readouts = offered ? (ex.readouts || []).filter((r) => r.source === 'sim' && r.output) : [];
    return {
        module: String(sim.module),
        variant: sim.variant,
        values: values,
        controls: sim.params.map((p, index) => ({p: p, index: index}))
            .filter(({p}) => !(Array.isArray(p.choices) && p.choices.length) && !p.local)
            .map(({p, index}) => Object.assign({index: index, id: p.id,
                title: plainText(p.unit ? `${p.title || p.id} (${p.unit})` : p.title || p.id)}, fieldOf(p, values[index]))),
        readouts: readouts.map((r, i) => ({id: r.id, title: plainText(r.title || r.id), unit: r.unit || '', output: r.output,
            names: r.names, none: r.none, group: r.group || '', head: plainText(headings(readouts)[i])})),
        events: readouts.map((r) => eventId(item.id, 'readout', r.id)),
        moments: ex.time && ex.time.bysim && (!item.tools || item.tools.time !== false)
            ? ex.time.markers.map((m) => ({id: m.id, title: plainText(m.title || m.id)})) : [],
    };
};

export const simContext = (sim) => ({
    hassim: !!sim,
    // (What each sees for themselves in the 3D room only, the names in the picture, is nothing to the list.)
    simparams: sim ? sim.params.filter((p) => !p.local).map((p) => ({title: plainText(p.title || p.id),
        range: plainText(rangeText(p)),
        start: plainText(p.names || p.scale ? shownValue(p, p.default) : `${p.default} ${p.unit || ''}`.trim())}))
        : [],
});

/**
 * A simulation's settings and readouts in the list (listSim()): filled by wireSims() once its module is loaded.
 *
 * @param {Object} item Interactable.
 * @returns {Object} {hassimreadouts, simcontrols, simreadouts, simevents}
 */
const simReadoutsContext = (item) => {
    const sim = listSim(item);
    return {
        hassimreadouts: !!sim && sim.readouts.length > 0,
        simcontrols: sim ? sim.controls.map((c) => Object.assign({}, c, {isnumber: !c.options, options: c.options || []})) : [],
        simreadouts: sim ? sim.readouts : [],
        simevents: sim ? sim.events.join(' ') : '',
        // A phenomenon's named moments, to choose from: the readouts are those of the moment chosen.
        hassimmoments: !!sim && sim.moments.length > 0,
        simmoments: sim ? sim.moments : [],
    };
};

/**
 * One simulation exhibit's settings and readouts in the list (listSim(), the listview template's
 * vrroom-list-simreadouts): its module's reader() gives the values, again as the student changes a setting (the module's
 * rebase() as in 3D: a new date starts the days from it). Shown once there are values; read then if its card is open
 * (else when it is opened, readTables()). The goals set for the exhibit are followed as at the machine itself, while its card is
 * open: the list is a way through the room of its own.
 *
 * @param {Element} list The readouts list (dl data-region="vrroom-list-simreadouts").
 * @param {Object} how {item, timezone, read(block, sceneid), live() still running, load(name, done) the AMD loader,
 *     say(title, value) a number was not taken as it was typed; for its goals: recorded(event), locked(event) and
 *     refused(event, text) (its task is still locked: say so), record(event, sceneid) → false when not taken, hint(text, by),
 *     resets(), often(step(now)): call it a few times a second}
 */
export const wireSim = (list, how) => {
    const block = list.closest('[data-region="vrroom-list-sim"]');
    const item = how.item;
    const sim = listSim(item);
    const name = sim ? simModule(sim.module) : '';
    if (name === '' || !block || typeof how.load !== 'function') {
        return;
    }
    // Closed while the module or its strings loaded: nothing more is shown or read (no 'interacted' after the
    // session's 'terminated'; review of list-sim 2026-12-15, finding 1).
    const live = () => how.live() && list.isConnected !== false;
    how.load(name, (loaded) => {
        const module = typeof loaded.bind === 'function' ? loaded.bind(sim.variant) : loaded;
        if (!live() || typeof module.reader !== 'function') {
            return;
        }
        const reader = module.reader({timezone: how.timezone || '', variant: sim.variant});
        let values = sim.values.slice();
        let acc = [];
        if (typeof module.opening === 'function') {
            const start = item.opens_with && item.opens_with.sim && typeof item.opens_with.sim === 'object'
                ? item.opens_with.sim : {};
            const done = module.opening(start, values.slice());
            if (done && Array.isArray(done.acc) && Array.isArray(done.values)) {
                acc = done.acc;
                values = done.values;
            }
        }
        // What counts with the settings and at the moment there is now, for a module that says so (null: all).
        const counting = (what) => (typeof module[what] === 'function' ? module[what](values, acc) : null);
        const fill = () => {
            if (!live()) {
                return;
            }
            const out = reader.outputs(acc, values) || {};
            sim.readouts.forEach((r) => {
                const dd = list.querySelector(`dd[data-output="${CSS.escape(String(r.output))}"]`);
                const v = out[r.output];
                if (dd) {
                    // Only a value: the module's other outputs (its tips, an object) are not readouts.
                    const says = typeof v === 'number' || typeof v === 'string' || (v === null && r.none);
                    dd.textContent = says ? readoutText(r, v) : '';
                }
            });
            const shows = counting('shows');
            if (shows) {
                // A row away goes with its name; a heading, when nothing is under it.
                let head = null;
                let under = 0;
                const away = (element, on) => element && element.classList.toggle('d-none', on);
                sim.readouts.forEach((r, i) => {
                    const dd = list.querySelector(`dd[data-output="${CSS.escape(String(r.output))}"]`);
                    const dt = dd ? dd.previousElementSibling : null;
                    if (!i || r.head || !r.group) {
                        head = r.head && dt ? dt.previousElementSibling : null;
                        under = 0;
                    }
                    under += shows.includes(r.output) ? 1 : 0;
                    [dd, dt].forEach((element) => away(element, !shows.includes(r.output)));
                    away(head, !under);
                });
            }
            const offers = counting('offers');
            if (offers) {
                block.querySelectorAll('[data-region="vrroom-list-simparam"]').forEach((input) => {
                    const p = item.exhibit.sim.params[Number(input.dataset.index)];
                    input.closest('label').classList.toggle('d-none', !!p && !offers.includes(p.id));
                });
            }
        };
        const params = item.exhibit.sim.params;
        const inputs = Array.from(block.querySelectorAll('[data-region="vrroom-list-simparam"]'));
        // The moment chosen (a phenomenon's), kept when a setting changes.
        const choice = sim.moments.length ? block.querySelector('[data-region="vrroom-list-simmoment"]') : null;
        const stand = () => {
            if (choice) {
                // Only the moments there are with these settings; where the chosen one is gone, the first.
                const now = Object.keys(module.moments(values));
                const options = Array.from(choice.options);
                options.forEach((o) => {
                    o.hidden = !now.includes(o.value);
                    o.disabled = o.hidden;
                });
                const first = options.find((o) => !o.hidden);
                choice.value = now.includes(choice.value) || !first ? choice.value : first.value;
            }
            acc = (choice && module.at(choice.value, [0], values)) || acc;
        };
        if (choice) {
            choice.addEventListener('change', () => {
                stand();
                fill();
                const scene = list.closest('[data-scene]');
                how.record(eventId(item.id, 'marker', choice.value), scene ? scene.dataset.scene : null);
            });
        }
        const limit = typeof reader.limit === 'function' ? reader.limit : null;
        let touched = false;
        // Where a typed number comes to rest: where the machine's handle does, for one that says where that is.
        const rested = (i, v) => {
            if (typeof reader.rests !== 'function') {
                return v;
            }
            const rests = reader.rests(values)[i];
            const handle = {min: params[i].min, max: params[i].max, grain: params[i].step || 0, rests: rests};
            return rests ? slid(handle, v, values[i]) : settled(handle, v);
        };
        // The machine stands so now: its fields say it, and its readouts.
        const put = (next) => {
            acc = typeof module.rebase === 'function' ? module.rebase(acc, values, next) : acc;
            values = next;
            stand();
            inputs.forEach((input) => {
                const i = Number(input.dataset.index);
                if (params[i]) {
                    input.value = String(inField(params[i], values[i]));
                }
            });
            fill();
        };
        inputs.forEach((input) => {
            input.addEventListener('change', () => {
                const i = Number(input.dataset.index);
                const p = params[i];
                const typed = Number(input.value);
                const v = p && p.scale && !Array.isArray(p.names) ? Math.round(typed / p.scale) : typed;
                if (!p || !Number.isFinite(v)) {
                    return;
                }
                const next = values.slice();
                next[i] = rested(i, Math.min(p.max, Math.max(p.min, v)));
                touched = true;
                // A machine that drives something is held while its goal's task is locked, as in the room.
                const held = Array.isArray(item.drives) && typeof how.recorded === 'function'
                    ? heldBy(item.goals, {idOf: (id) => eventId(item.id, 'goal', id), recorded: how.recorded,
                        locked: how.locked}) : null;
                put(limit ? limit(next, values, {byhand: true, letgo: true, locked: !!held}) : next);
                const got = shownValue(p, values[i]);
                // One thing is said: what comes first, or else where the number came to rest.
                if (held && typeof how.refused === 'function') {
                    how.refused(held, item.stuck || '');
                } else if (got !== shownValue(p, v) && typeof how.say === 'function') {
                    how.say(plainText(p.title || p.id), got);
                }
            });
        });
        const follow = () => {
            if (!Array.isArray(item.goals) || !item.goals.length || typeof how.often !== 'function') {
                return;
            }
            const scene = list.closest('[data-scene]');
            const goals = goalsAt(item.goals, {params: params, values: () => values, shows: () => reader.outputs(acc, values),
                limit: limit, put: put, untouched: () => !touched}, {
                idOf: (id) => eventId(item.id, 'goal', id),
                recorded: how.recorded,
                record: (id) => how.record(id, scene ? scene.dataset.scene : null),
                hint: how.hint,
                resets: how.resets,
                nextLine: how.nextLine,
            });
            how.often((now) => {
                if (live() && !list.closest('[hidden]')) {
                    goals.step(false, now);
                }
            });
        };
        reader.ready.then(() => {
            if (!live()) {
                return null;
            }
            stand();
            fill();
            block.querySelectorAll('.d-none[data-region="vrroom-list-simset"], .d-none[data-region='
                + '"vrroom-list-simreadouts"]').forEach((e) => e.classList.remove('d-none'));
            delete list.dataset.pending;
            follow();
            const body = list.closest('[hidden]');
            const scene = list.closest('[data-scene]');
            if (!body && scene) {
                how.read(block, scene.dataset.scene);
            }
            return null;
        }).catch(() => null);
    });
};

/**
 * The words an item shows in the list: a text board's text; of a painting, whose paint the list does not show, what its
 * description says, or its word.
 *
 * @param {Object} item Interactable.
 * @returns {string} plain text, '' for any other kind
 */
export const textOf = (item) => {
    if (item.kind === 'paint') {
        return plainText(item.alt || item.text || '');
    }
    return item.kind === 'text' ? plainText(item.text || '') : '';
};

// What is picked up, what has a word of its own for it, and what a task asks for has a button.
const isUsed = (item, usable) => item.kind === 'grabbable' || !!item.button || usable.has(String(item.id));

/**
 * Template context of one item (labels that need strings are filled in later).
 *
 * @param {Object} item Interactable.
 * @param {Object} scene Its room.
 * @param {Set} hidden Hidden ids.
 * @param {Set} usable Ids the tasks ask for.
 * @returns {Object}
 */
const itemContext = (item, scene, hidden, usable) => { // eslint-disable-line complexity
    const content = item.content || {};
    const slot = questionSlot(item, content);
    const mediaurl = fileUrl(item, 'media');
    // A plate (physics, 0.2.6) is pressed by weight in the 3D room only: the list says so and offers no button.
    const plate = !!(item.physics && item.physics.plate);
    // A thing with a handle has a button for each of its stops instead (listworked.js).
    const stops = choicesOf(item).map((choice) => Object.assign({toggles: true}, choice));
    // (A tool and what is done with it, and a canvas, have a place of their own: listtools-lazy.js.)
    const usebutton = !plate && !stops.length && !toolSpec(item) && item.kind !== 'canvas' && isUsed(item, usable);
    const title = plainText(item.kind === 'hotspot' ? (content.title || item.name) : item.name);
    return {
        id: item.id,
        sceneid: scene.id,
        kind: item.kind,
        name: plainText(item.name || ''),
        title: title,
        html: item.kind === 'hotspot' ? (content.html || '') : '',
        contentmedia: item.kind === 'hotspot' ? mediaItems(content, title) : [],
        text: textOf(item),
        imageurl: pictureUrl(item),
        // A picture's own description when the teacher wrote one, else its title.
        alt: plainText(item.kind === 'image' && item.alt ? item.alt : title),
        ismodel: item.kind === 'model',
        exhibit: exhibitContext(item),
        isaudio: !!mediaurl && item.media === 'audio',
        isvideo: !!mediaurl && item.media === 'video',
        mediaurl: mediaurl,
        portaltarget: item.kind === 'portal' && item.target ? String(item.target.scene || '') : '',
        portaltext: '',
        usebutton: usebutton,
        // What is done with it in the hand has buttons too (listheld.js).
        choices: stops.concat(heldChoices(item)).map((choice) => Object.assign({itemid: item.id, sceneid: scene.id}, choice)),
        // The author's own words for it, else "Take" or "Use" (fillLabels()).
        uselabel: plainText(usebutton ? item.button : ''),
        isplate: plate,
        only3d: '',
        hidden: hidden.has(item.id),
        slot: slot,
    };
};

/**
 * Fill in the labels of item contexts that need a string with a parameter.
 *
 * @param {Object[]} items Item contexts (changed in place).
 * @param {Map} scenenames Scene id => plain-text room name.
 * @returns {Promise}
 */
const fillLabels = (items, scenenames) => {
    const requests = [];
    const targets = [];
    items.forEach((item) => {
        if (item.usebutton && !item.uselabel) {
            requests.push({key: item.kind === 'grabbable' ? 'pickup' : 'useitem', component: 'vrroomruntime_builtin',
                param: item.name || item.title});
            targets.push([item, 'uselabel']);
        }
        if (item.isplate) {
            requests.push({key: 'listonly3d', component: 'vrroomruntime_builtin'});
            targets.push([item, 'only3d']);
        }
        if (item.portaltarget && scenenames.has(item.portaltarget)) {
            requests.push({key: 'leadsto', component: 'vrroomruntime_builtin', param: scenenames.get(item.portaltarget)});
            targets.push([item, 'portaltext']);
        }
    });
    if (requests.length === 0) {
        return Promise.resolve();
    }
    return getStrings(requests).then((strings) => {
        strings.forEach((text, i) => {
            const [item, field] = targets[i];
            item[field] = text;
        });
        return undefined;
    });
};

/**
 * Say to screen readers which value a setting has taken.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} title The setting.
 * @param {string} value Its value, as it is shown.
 */
const announceSet = (root, title, value) => {
    getString('exhibitsimset', 'vrroomruntime_builtin', {title, value})
        .then((text) => announce(root, text))
        .catch((e) => Log.debug(e));
};

/**
 * Announce an objective status change to screen readers.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} title Objective title.
 * @param {string} status Status label.
 */
const announceStatus = (root, title, status) => {
    getString('objectivestatuschanged', 'vrroomruntime_builtin', {title, status})
        .then((text) => announce(root, text))
        .catch(() => null);
};

/**
 * Play a media element, ignoring a refused autoplay.
 *
 * @param {HTMLMediaElement} media The element.
 */
const playMedia = (media) => {
    Promise.resolve(media.play()).catch(() => null);
};

/**
 * The weather in effect for the list view (DESIGN-weather-moods stages 1 and 4): the one the room's rules set last (the
 * session view's weather, the server's once it says), else the activity's own; '' when clear, null when the first room
 * does not declare it (nothing is said then, as the 3D room shows nothing).
 *
 * @param {Object[]} scenes The activity's scenes.
 * @param {string} own config.weather ('' = clear)
 * @param {string|null|undefined} set the session view's weather (null while no rule has set one)
 * @returns {string|null}
 */
export const listWeather = (scenes, own, set) => {
    const env = Array.isArray(scenes) && scenes[0] ? scenes[0].environment : null;
    const declared = env && Array.isArray(env.weathers) ? env.weathers.map((w) => w && w.name) : [];
    let name = typeof set === 'string' ? set : (own || '');
    if (name === 'clear') {
        name = '';
    }
    return name === '' || declared.includes(name) ? name : null;
};

/**
 * The weather in words at the top of the list view: on entering, the weather in effect ("It is raining."); when a rule
 * changes it, the same line as screen readers are told in the 3D room ("It starts to rain."), said to them here too.
 *
 * @param {HTMLElement} root The runtime root (its live region).
 * @param {HTMLElement} listview The list view.
 * @param {Object[]} scenes The activity's scenes.
 * @param {string} own config.weather
 * @param {Object} session The session (getState().weather).
 * @returns {Function} call on each change: says a new weather
 */
const buildWeather = (root, listview, scenes, own, session) => {
    const line = document.createElement('p');
    line.className = 'vrroom-list-weather text-muted d-none';
    listview.prepend(line);
    const say = (key, live) => getString(key, 'vrroomruntime_builtin').then((text) => {
        line.textContent = text;
        line.classList.remove('d-none');
        if (live) {
            announce(root, text);
        }
        return undefined;
    }).catch((e) => Log.debug(e));
    let shown = listWeather(scenes, own, (session.getState() || {}).weather);
    if (shown) {
        say('weathernow_' + shown, false);
    }
    return () => {
        const now = listWeather(scenes, own, (session.getState() || {}).weather);
        if (now === null || now === shown) {
            return;
        }
        shown = now;
        say('weatherstarts_' + (now || 'clear'), true);
    };
};

/**
 * What the list says when a talk has ended: with the title its maker gave the ending. An ending's id is nothing to a student.
 *
 * @param {Object} turn The talk's last turn (characters.js scriptedSource()).
 * @param {string} over That it has ended.
 * @param {string} ended The same, with the ending's title in place of {$a}.
 * @returns {string}
 */
export const endedText = (turn, over, ended) => (turn.title ? ended.replace('{$a}', () => plainText(turn.title)) : over);

/**
 * The things a rule has moved, in words: a line for each at the top, which says where it is now when that place has a name
 * (listmoved.js), said to screen readers as it happens.
 *
 * @param {HTMLElement} root The runtime root (its live region).
 * @param {HTMLElement} listview The list view.
 * @param {Object[]} scenes The activity's scenes.
 * @param {Object} session The session.
 * @param {Function} [words] fn(key, a) → the promise of a string of this runtime.
 * @returns {Function} fn(effects): what the rules have just done.
 */
export const buildMoved = (root, listview, scenes, session, words = (key, a) => getString(key, 'vrroomruntime_builtin', a)) => {
    const things = new Map(scenes.flatMap((scene) => [scene.interactables, scene.props].flat()
        .filter((thing) => thing && (thing.title || thing.name))
        .map((thing) => [String(thing.id), {name: thing.title || thing.name, scene: scene}])));
    const lines = new Map();
    const tell = (effects, aloud) => movedThings(effects).filter((id) => things.has(id)).forEach((id) => {
        const {name, scene} = things.get(id);
        const last = effects.filter((effect) => effect.do === 'move' && String(effect.target) === id && effect.position).pop();
        const at = placeAt(scene, last ? last.position : null, session, scenes);
        if (!lines.has(id)) {
            const line = document.createElement('p');
            line.className = 'vrroom-list-moved text-muted';
            line.dataset.interactable = id;
            line.hidden = session.getState().hidden.has(id);
            lines.set(id, {line: line, said: 0});
            listview.prepend(line);
        }
        const entry = lines.get(id);
        const mine = ++entry.said;
        words(at ? at.key : 'thingmoved', at ? {thing: name, place: at.place} : name).then((text) => {
            if (mine !== entry.said) {
                // Moved again meanwhile.
                return undefined;
            }
            entry.line.textContent = text;
            if (aloud && !entry.line.hidden) {
                announce(root, text);
            }
            return undefined;
        }).catch((e) => Log.debug(e));
    });
    tell(session.standing(), false);
    return (effects) => tell(effects, true);
};

/**
 * The lightning of the story in words: where it strikes, as a line at the top and said to screen readers.
 *
 * @param {HTMLElement} root The runtime root (its live region).
 * @param {HTMLElement} listview The list view.
 * @param {Object} config The launch config.
 * @param {Object[]} scenes The activity's scenes.
 * @param {Object} session The session.
 * @returns {Object|null} createListStrikes()
 */
const buildStrikes = (root, listview, config, scenes, session) => {
    const line = document.createElement('p');
    line.className = 'vrroom-list-strike text-muted d-none';
    const strikes = createListStrikes(scenes, {
        graph: session.graph,
        standing: () => session.standing(),
        events: () => session.allEvents(),
        record: (event, sceneid) => session.record('interacted', 'object', event, sceneid),
        now: () => (Date.now() + (Number(session.clockoffset) || 0)) / 1000,
        storm: () => listWeather(scenes, config.weather, (session.getState() || {}).weather) === 'storm',
        say: (name) => getString('strikes', 'vrroomruntime_builtin', name).then((text) => {
            line.textContent = text;
            line.classList.remove('d-none');
            announce(root, text);
            return undefined;
        }).catch((e) => Log.debug(e)),
    });
    if (strikes) {
        listview.prepend(line);
    }
    return strikes;
};

/**
 * The things with a handle, in the list view (listworked.js), what is done with things in the hand and with the body
 * (listheld.js): which of a thing's buttons is where it stands now is marked.
 *
 * @param {HTMLElement} listview The list view.
 * @param {Object[]} scenes The rooms.
 * @param {Object} session The session.
 * @param {string} stop What a button says that ends a gesture without a name for that.
 * @returns {Object|null} {press(button) → what came of it (listworked.js press()), update()}; null when no room has any
 */
const buildWorked = (listview, scenes, session, stop) => {
    const env = {
        graph: session.graph,
        events: () => session.allEvents().slice(session.roundStart()),
        record: (event, sceneid) => session.record('interacted', 'object', event, sceneid),
        used: (id) => session.wasUsed(id),
        locked: (id) => session.isObjectLocked(id),
        hidden: (id) => hiddenWith(scenes, session.getState().hidden).has(id),
        resets: () => session.resets(),
        now: () => performance.now(),
        stop: () => stop,
    };
    const worked = createListWorked(scenes, env);
    const heldones = createListHeld(scenes, env);
    if (!worked && !heldones) {
        return null;
    }
    // (A stop of a handle has no colon in its id, and a gesture is no thing.)
    const of = (item, choice) => (!item || choice.includes(':') ? heldones : worked);
    const show = () => listview.querySelectorAll('[data-action="vrroom-work-item"]').forEach((button) => {
        const {item, scene, choice} = button.dataset;
        const now = of(item, choice).choices(scene, item).find((one) => one.id === choice);
        const pressed = now && now.on ? 'true' : 'false';
        if (button.hasAttribute('aria-pressed') && button.getAttribute('aria-pressed') !== pressed) {
            button.setAttribute('aria-pressed', pressed);
        }
        if (!item && now && button.textContent !== plainText(now.name)) {
            button.textContent = plainText(now.name);
        }
        if (!item && now) {
            // Nobody points at what is not there, or holds it into the light.
            button.hidden = !!now.gone;
        }
    });
    show();
    return {
        press(button) {
            const {item, scene, choice} = button.dataset;
            const result = of(item, choice).press(scene, item, choice);
            show();
            return result;
        },
        update() {
            [worked, heldones].filter((one) => one).forEach((one) => one.update());
            show();
        },
    };
};

/**
 * Tools in the hand, lanes and canvases, in an activity that has any (listtools-lazy.js).
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {HTMLElement} listview The list view.
 * @param {Object} config Launch config.
 * @param {Object[]} scenes The rooms.
 * @param {Object} session The session.
 * @param {Function} showlocked fn(id)
 * @returns {Function} Stops it.
 */
const buildTools = (root, listview, config, scenes, session, showlocked) => {
    if (!scenes.some((scene) => hasTools(scene) || hasCanvas(scene))) {
        return () => undefined;
    }
    let timer = null;
    let stopped = false;
    const env = {
        root: root,
        graph: session.graph,
        scenes: scenes,
        attemptid: session.preview ? 0 : Number(config.attemptid) || 0,
        small: true,
        events: () => session.allEvents().slice(session.roundStart()),
        record: (event, sceneid) => session.record('interacted', 'object', event, sceneid),
        locked: (id) => session.isObjectLocked(id),
        showLocked: showlocked,
        hidden: (id) => hiddenWith(scenes, session.getState().hidden).has(id),
        resets: () => session.resets(),
        said: (text) => announce(root, text),
        fileUrl: (item) => (item.file || {}).url || '',
    };
    env.paintings = scenes.some(hasCanvas) ? createPaintings(env) : null;
    new Promise((resolve, reject) => {
        window.require(['vrroomruntime_builtin/listtools-lazy'], resolve, reject);
    }).then((module) => module.buildListTools(listview, scenes, env)).then((tools) => {
        if (!stopped) {
            timer = window.setInterval(tools.update, 500);
        }
        return undefined;
    }).catch((error) => Log.debug(error));
    return () => {
        stopped = true;
        window.clearInterval(timer);
        if (env.paintings) {
            env.paintings.close();
        }
    };
};

/**
 * Who holds which thing, from a live room's holds (world messages "h": [[key, holder peer id]]), for the list view:
 * the name tag the 3D room shows over a held thing, in words. A key is a thing's id, or its id, '#' and the copy's
 * number for a set (the rods): named by the thing's name in the room's scenes, else its id.
 *
 * @param {Array[]} holds [[key, peerid]].
 * @param {Object[]} scenes The activity's scenes ({interactables, props: [{id, name}]}).
 * @param {Function} nameOf peer id → the person's name ('' unknown).
 * @returns {Object[]} [{key, name (the person), thing}], in the order of the holds, unknown people left out
 */
export const holdLines = (holds, scenes, nameOf) => {
    const things = new Map();
    (Array.isArray(scenes) ? scenes : []).forEach((scene) => (scene ? [scene.interactables, scene.props] : [])
        .filter(Array.isArray).flat().forEach((item) => {
            if (item && item.id !== undefined && !things.has(String(item.id))) {
                things.set(String(item.id), plainText(String(item.name || item.id)));
            }
        }));
    return (Array.isArray(holds) ? holds : []).filter((h) => Array.isArray(h) && typeof h[0] === 'string'
        && typeof h[1] === 'string').map(([key, peerid]) => {
        const id = key.split('#')[0];
        return {key: key, name: String(nameOf(peerid) || ''), thing: things.has(id) ? things.get(id) : id};
    }).filter((line) => line.name !== '');
};

/**
 * In a live room, the list view says who holds what (the 3D room's name tags over held things, REVIEW-rods-readiness
 * C.11): a "Held by others" list, shown while someone holds something, and each new hold said once to screen readers.
 * It reads the world messages of the room's driver (their holds list), which reach the list view too.
 *
 * @param {HTMLElement} root The VR room root element (its live region).
 * @param {HTMLElement} listview The list view's element.
 * @param {Object} live The live controller, or null (no live room: nothing is shown).
 * @param {Object[]} scenes The activity's scenes.
 * @returns {Function} Stops listening.
 */
const buildHolds = (root, listview, live, scenes) => {
    if (!live || typeof live.on !== 'function') {
        return () => null;
    }
    const box = document.createElement('section');
    box.className = 'vrroom-list-holds mb-3 d-none';
    box.dataset.region = 'vrroom-list-holds';
    const heading = document.createElement('h3');
    heading.className = 'h6';
    const list = document.createElement('ul');
    list.className = 'mb-0';
    box.append(heading, list);
    listview.append(box);
    getString('listholdsheading', 'vrroomruntime_builtin').then((text) => {
        heading.textContent = text;
        return undefined;
    }).catch((e) => Log.debug(e));
    const nameOf = (peerid) => (typeof live.getPeerName === 'function' ? live.getPeerName(peerid) : '');
    let shown = new Set();
    let parts = [];
    const show = (holds) => {
        const lines = holdLines(holds, scenes, nameOf);
        const now = new Set(lines.map((line) => line.key + '|' + line.name));
        Promise.all(lines.map((line) => getString('listholding', 'vrroomruntime_builtin', {name: line.name,
            thing: line.thing}))).then((texts) => {
            list.replaceChildren(...texts.map((text) => {
                const li = document.createElement('li');
                li.textContent = text;
                return li;
            }));
            box.classList.toggle('d-none', texts.length === 0);
            texts.filter((text, i) => !shown.has(lines[i].key + '|' + lines[i].name)).forEach((text) => announce(root, text));
            shown = now;
            return undefined;
        }).catch((e) => Log.debug(e));
    };
    const unsubscribe = live.on('world', (detail) => {
        const message = detail && detail.message;
        if (!message || !Array.isArray(message.h)) {
            return;
        }
        if (Array.isArray(message.pt)) {
            // A holds list in parts: taken when its last part arrives.
            parts = message.pt[0] === 0 ? message.h.slice() : parts.concat(message.h);
            if (message.pt[0] === message.pt[1] - 1) {
                show(parts);
                parts = [];
            }
            return;
        }
        show(message.h);
    });
    return () => {
        if (typeof unsubscribe === 'function') {
            unsubscribe();
        }
    };
};

/**
 * Carrying in the list view: a button for each thing the room's rules take into a zone (listcarry.js), recording the
 * same took and carried as walking it there, so the same rules count it, and refuse it as fast. Said as a message and
 * to screen readers: carried, too soon, or none free until one is back.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {HTMLElement} listview The list view.
 * @param {Object} session The session.
 * @param {Object[]} scenes The rooms.
 * @returns {Function} Call on each change: the buttons of what is in play now are there.
 */
export const buildCarry = (root, listview, session, scenes) => {
    const actions = carryActions(session.graph, scenes);
    if (!actions.length) {
        return () => undefined;
    }
    const box = document.createElement('section');
    box.className = 'vrroom-list-carry mb-3';
    box.dataset.region = 'vrroom-list-carry';
    const heading = document.createElement('h3');
    heading.className = 'h5';
    const row = document.createElement('div');
    row.className = 'd-flex flex-wrap gap-2';
    box.append(heading, row);
    const meters = listview.querySelector('[data-region="vrroom-list-meters"]');
    if (meters) {
        meters.after(box);
    } else {
        listview.prepend(box);
    }
    const say = (key, a, level) => getString(key, 'vrroomruntime_builtin', a).then((text) => {
        showMessage(root, text, level);
        announce(root, text);
        return undefined;
    }).catch(() => undefined);
    const buttons = actions.map((action) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary';
        button.dataset.action = 'vrroom-list-carry';
        button.dataset.rule = action.rule;
        const names = {thing: action.thingname, zone: action.zonename};
        button.addEventListener('click', () => {
            const result = carryOnce(session, action, actions);
            if (result.status === 'none') {
                say('listcarrynone', action.thingname, 'warning');
            } else if (result.status === 'refused') {
                say('listcarryrefused', null, 'warning');
            } else if (result.status === 'locked') {
                say('listcarrylocked', null, 'warning');
            } else if (result.status !== 'closed') {
                say('listcarrydone', names, 'success');
            }
        });
        row.append(button);
        return button;
    });
    const refresh = () => {
        const gone = hiddenWith(scenes, session.getState().hidden);
        const focused = buttons.indexOf(document.activeElement);
        buttons.forEach((button, i) => {
            button.hidden = !carryShown(session, actions[i], gone);
        });
        const left = buttons.filter((button) => !button.hidden);
        box.hidden = !left.length;
        if (focused >= 0 && buttons[focused].hidden) {
            // The button just pressed is gone: the keyboard goes on from the next one, or from the list's heading.
            const title = listview.querySelector('h2');
            const next = buttons.slice(focused).find((button) => !button.hidden) || left[left.length - 1] || title;
            if (next) {
                next.focus();
            }
        }
    };
    refresh();
    const requests = [{key: 'listcarryheading', component: 'vrroomruntime_builtin'}].concat(actions.map((action) => (
        {key: 'listcarrylabel', component: 'vrroomruntime_builtin', param: {thing: action.thingname, zone: action.zonename}})));
    getStrings(requests).then(([title, ...labels]) => {
        heading.textContent = title;
        buttons.forEach((button, i) => {
            button.textContent = actions[i].label || labels[i];
        });
        return undefined;
    }).catch(() => undefined);
    return refresh;
};

/**
 * The things a student carries, in the list view (DESIGN-carry-and-show §4): a "Things you carry" section with each item
 * held (its picture, name and text; the same list as the 3D room's), drawn again when the items held change, and each
 * item given or taken back said once (a message read by the page's live region). The page's first state says nothing.
 * Nothing at all for an activity whose rooms declare no items.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {HTMLElement} listview The list view.
 * @param {Object} session The session.
 * @returns {Object|null} {change(message): a session change message, show(id): a rule shows this item}; null when the rooms
 *     declare no items
 */
export const buildItems = (root, listview, session) => {
    if (typeof session.hasItems !== 'function' || !session.hasItems()) {
        return null;
    }
    const box = document.createElement('section');
    box.className = 'vrroom-list-items mb-3';
    box.dataset.region = 'vrroom-list-items';
    const heading = document.createElement('h3');
    heading.className = 'h5';
    const list = document.createElement('ul');
    list.className = 'list-unstyled vrroom-item-list mb-0';
    list.dataset.region = 'vrroom-list-itemlist';
    const empty = document.createElement('p');
    empty.className = 'small mb-0';
    box.append(heading, list, empty);
    const after = listview.querySelector('[data-region="vrroom-list-carry"]')
        || listview.querySelector('[data-region="vrroom-list-meters"]');
    if (after) {
        after.after(box);
    } else {
        listview.prepend(box);
    }
    let notesheading = '';
    const draw = () => {
        const items = session.getItems();
        fillItemList(list, items, notesheading);
        list.hidden = items.length === 0;
        empty.hidden = items.length > 0;
    };
    getStrings([{key: 'inventory', component: 'vrroomruntime_builtin'},
        {key: 'inventoryempty', component: 'vrroomruntime_builtin'},
        {key: 'inventorynotes', component: 'vrroomruntime_builtin'}]).then(([title, nothing, notestitle]) => {
        heading.textContent = title;
        empty.textContent = nothing;
        notesheading = notestitle || '';
        draw();
        return undefined;
    }).catch(() => undefined);
    draw();
    // Changes whose words are still coming, and the notes shown meanwhile, read out with them.
    let waiting = 0;
    const notes = [];
    const change = (message) => {
        const before = message.previous && message.previous.items;
        const now = message.state && message.state.items;
        if ((before || []).join(',') === (now || []).join(',')) {
            return;
        }
        draw();
        if (message.effects && message.effects.some((effect) => effect.do === 'start_again')) {
            // The room has started again: what went back to its place is not taken from anybody.
            return;
        }
        waiting++;
        itemChangeTexts(before, now, session.getItemDefs(), session.isTakeQuiet()).catch(() => []).then((texts) => {
            waiting--;
            if (texts.length) {
                showMessage(root, texts.join(' '), 'info');
            }
            // The live region holds one message: what was given and the note shown with it are one.
            announce(root, texts.concat(notes.splice(0)).join(' '));
            return undefined;
        }).catch(() => undefined);
    };
    return {
        change: change,
        // Beside a talk, which stands in the list itself: nothing is covered and the keyboard stays where it is.
        show: (id) => {
            const item = session.getItems().find((one) => one.id === id);
            Array.from(list.children).forEach((entry) => {
                entry.classList.remove('vrroom-item-shown');
                if (entry.dataset.item === id) {
                    markItem(entry);
                    entry.scrollIntoView({block: 'nearest'});
                }
            });
            if (item) {
                notes.push([item.name, item.text].filter((part) => part).join(': '));
                if (!waiting) {
                    announce(root, notes.splice(0).join(' '));
                }
            }
        },
    };
};

/** @var {number} How often (ms) the list view looks at the room clock and the text screens again. */
const CLOCK_MS = 1000;

/**
 * The room clock and the live text screens in the list view (DESIGN-airport-round §2, §7): each time of the clock as
 * the time it comes (or "no time limit"), and each text screen of the rooms with what it shows now. Looked at again
 * every second; a screen whose text changes is announced. Nothing at all for rooms with neither.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {HTMLElement} listview The list view.
 * @param {Object} session The session.
 * @param {Object[]} scenes The rooms, in the list's order.
 * @returns {Function} stop: the timer goes
 */
const buildClock = (root, listview, session, scenes) => {
    const times = Object.keys(session.clockTimes());
    const screens = [];
    scenes.forEach((scene) => screensOf(scene).forEach((screen) => screens.push(screen)));
    if (!times.length && !screens.length) {
        return () => null;
    }
    const box = document.createElement('section');
    box.className = 'vrroom-list-clock mb-3';
    box.dataset.region = 'vrroom-list-clock';
    const clockheading = document.createElement('h3');
    clockheading.className = 'h5';
    const clocklist = document.createElement('ul');
    clocklist.dataset.region = 'vrroom-list-times';
    const screenheading = document.createElement('h3');
    screenheading.className = 'h5';
    const screenlist = document.createElement('ul');
    screenlist.dataset.region = 'vrroom-list-textscreens';
    if (times.length) {
        box.append(clockheading, clocklist);
    }
    if (screens.length) {
        box.append(screenheading, screenlist);
    }
    listview.prepend(box);
    const words = {time: '{name}: {time}', screen: '{name}: {text}'};
    const items = new Map();
    const said = new Map();
    const itemOf = (list, key) => {
        if (!items.has(key)) {
            const li = document.createElement('li');
            li.dataset.name = key;
            list.append(li);
            items.set(key, li);
        }
        return items.get(key);
    };
    const refresh = () => {
        times.forEach((name) => {
            itemOf(clocklist, 't:' + name).textContent = words.time.replace('{name}', name.replace(/_/g, ' '))
                .replace('{time}', session.fill('{time:' + name + '}'));
        });
        const facts = session.conditionFacts();
        screens.forEach((screen) => {
            const lines = screenLines(chooseFields(screen, facts).fields, (t) => session.fill(t)).filter((l) => l !== '');
            const text = words.screen.replace('{name}', screen.name.replace(/_/g, ' ')).replace('{text}', lines.join(' · '));
            const li = itemOf(screenlist, 's:' + screen.name);
            if (li.textContent !== text) {
                li.textContent = text;
                if (said.has(screen.name) && said.get(screen.name) !== text) {
                    announce(root, text);
                }
                said.set(screen.name, text);
            }
        });
    };
    getStrings([{key: 'listclock', component: 'vrroomruntime_builtin'},
        {key: 'listtextscreens', component: 'vrroomruntime_builtin'},
        {key: 'listclocktime', component: 'vrroomruntime_builtin', param: {name: '{name}', time: '{time}'}},
        {key: 'listtextscreen', component: 'vrroomruntime_builtin', param: {name: '{name}', text: '{text}'}}])
        .then(([clock, screenwords, time, screen]) => {
            clockheading.textContent = clock;
            screenheading.textContent = screenwords;
            words.time = time || words.time;
            words.screen = screen || words.screen;
            // Written again in the words of the language; not a change, so not announced.
            said.clear();
            refresh();
            return undefined;
        }).catch(() => undefined);
    refresh();
    const timer = window.setInterval(refresh, CLOCK_MS);
    return () => window.clearInterval(timer);
};

/**
 * The labels of the rooms (scene.labels, DESIGN-room-labels §4), room by room: the ones the 3D room draws (with an id
 * and some text). The text is plain text from the server and is kept as it is, never read as HTML.
 *
 * @param {Object[]} scenes The rooms, in the list's order.
 * @returns {Object[]} [{scene: the room, labels: [{id, text}]}], only rooms that have labels
 */
export const roomLabelLists = (scenes) => (Array.isArray(scenes) ? scenes : []).map((scene) => ({
    scene: scene,
    labels: (scene && Array.isArray(scene.labels) ? scene.labels : [])
        .filter((label) => label && typeof label.id === 'string' && typeof label.text === 'string' && label.text.trim() !== '')
        .map((label) => ({id: label.id, text: label.text})),
})).filter((entry) => entry.labels.length > 0);

/**
 * The rooms' labels in the list view (DESIGN-room-labels §4): under their own heading, "Labels in this room", each
 * label's text set as text. In an activity of several rooms, each room's labels under its name. Nothing at all for
 * rooms without labels.
 *
 * @param {HTMLElement} listview The list view.
 * @param {Object[]} scenes The rooms, in the list's order.
 * @param {boolean} multiroom Whether the activity has several rooms.
 * @returns {HTMLElement|null} The section, or null when no room has labels.
 */
export const buildLabels = (listview, scenes, multiroom) => {
    const lists = roomLabelLists(scenes);
    if (!listview || !lists.length) {
        return null;
    }
    const box = document.createElement('section');
    box.className = 'vrroom-list-labels mb-3';
    box.dataset.region = 'vrroom-list-labels';
    const heading = document.createElement('h3');
    heading.className = 'h5';
    box.append(heading);
    const requests = [{key: multiroom ? 'listlabelsrooms' : 'listlabels', component: 'vrroomruntime_builtin'}];
    const roomheadings = [];
    lists.forEach((entry) => {
        if (multiroom) {
            const roomheading = document.createElement('h4');
            roomheading.className = 'h6';
            box.append(roomheading);
            roomheadings.push(roomheading);
            requests.push({key: 'roomlabel', component: 'vrroomruntime_builtin', param: plainText(entry.scene.name || '')});
        }
        const list = document.createElement('ul');
        list.dataset.region = 'vrroom-list-labels-room';
        list.dataset.scene = String(entry.scene.id);
        entry.labels.forEach((label) => {
            const li = document.createElement('li');
            li.dataset.label = label.id;
            li.textContent = label.text;
            list.append(li);
        });
        box.append(list);
    });
    // Before the progress panel, after the stations and the other things of the rooms.
    const progress = listview.querySelector('[data-region="vrroom-list-progress"]');
    if (progress) {
        progress.before(box);
    } else {
        listview.append(box);
    }
    getStrings(requests).then(([title, ...rooms]) => {
        heading.textContent = title;
        roomheadings.forEach((roomheading, i) => {
            roomheading.textContent = rooms[i];
        });
        return undefined;
    }).catch(() => undefined);
    return box;
};

/**
 * Says which room the student is in now.
 *
 * @param {HTMLElement} root The activity's region.
 * @param {Object} scene The room.
 * @returns {Promise}
 */
const sayScene = (root, scene) => getString('scenechanged', 'vrroomruntime_builtin', plainText(scene.name || ''))
    .then((text) => showMessage(root, text, 'info')).catch((e) => Log.debug(e));

/**
 * Says "You show: <item>" once (DESIGN-carry-and-show §4).
 *
 * @param {HTMLElement} root The list view's root, holding its live region.
 * @param {string} name The item's name.
 */
const sayShowing = (root, name) => {
    getString('itemshowing', 'vrroomruntime_builtin', name).then((text) => {
        announce(root, text);
        return undefined;
    }).catch(() => undefined);
};

/**
 * Start the list view.
 *
 * @param {HTMLElement} root The VR room root element (holding the shell).
 * @param {Object} session The session.
 * @param {Object} config Launch config; config.canswitch3d shows the switch button,
 *     config.onFinish finishes the attempt, config.onSwitch3d switches to the 3D room;
 *     config.standalone (shown by another plugin) leaves out the progress panel.
 * @returns {Promise<Object>} {stop()}
 */
export const start = (root, session, config) => {
    const pending = new Pending('vrroomruntime_builtin/listview:start');
    const startscene = startScene(config);
    const scenes = orderedScenes(config);
    const multiroom = scenes.length > 1;
    const host = region(root, 'vrroom-list');
    let stopped = false;
    let progress = null;
    let unsubscribe = () => null;
    let stopclock = () => null;
    let stoptools = () => null;
    let updateTalks = () => null;
    let stopholds = () => null;
    let unbindsound = () => null;
    let story = null;
    let forgetstory = () => null;
    // Of each line said lately, whether it is still to be read.
    let unreadlines = [];
    // The lines of the script read aloud, where a character brain can.
    const voices = createVoices(config.reader, {load: loadBrain, rules: (config.graph && config.graph.rules) || [],
        cmid: Number(config.cmid) || 0, attemptid: Number(config.attemptid) || 0,
        muted: isMuted, onMuted: onMuted, fill: (text) => session.fill(text)});
    let meterhud = null;
    let lockedtimer = null;
    let listcontext = null;
    let wire = null;

    // The words directions are given with (places.js).
    const placewords = {};
    loadWords(getStrings).then((loaded) => Object.assign(placewords, loaded)).catch((e) => Log.debug(e));

    const stringrequests = [
        {key: 'objectivestatus_locked', component: 'vrroomruntime_builtin'},
        {key: 'objectivestatus_available', component: 'vrroomruntime_builtin'},
        {key: 'objectivestatus_completed', component: 'vrroomruntime_builtin'},
        {key: 'stationlocked', component: 'vrroomruntime_builtin'},
        {key: 'listtalk', component: 'vrroomruntime_builtin'},
        {key: 'listtalkended', component: 'vrroomruntime_builtin'},
        {key: 'listtalkagain', component: 'vrroomruntime_builtin'},
        {key: 'characterreplygone', component: 'vrroomruntime_builtin', param: '{reply}'},
        {key: 'characterthinking', component: 'vrroomruntime_builtin'},
        {key: 'charactersend', component: 'vrroomruntime_builtin'},
        {key: 'charactersaybox', component: 'vrroomruntime_builtin'},
        {key: 'characterprogress', component: 'vrroomruntime_builtin'},
        {key: 'persongone', component: 'vrroomruntime_builtin', param: '{name}'},
        {key: 'personhere', component: 'vrroomruntime_builtin', param: '{name}'},
        {key: 'talkquestionright', component: 'vrroomruntime_builtin'},
        {key: 'talkquestionwrong', component: 'vrroomruntime_builtin'},
        {key: 'talkquestionfailed', component: 'vrroomruntime_builtin'},
        {key: 'listtalkover', component: 'vrroomruntime_builtin'},
        {key: 'gesturestop', component: 'vrroomruntime_builtin'},
    ];
    // Each person's conversation by their id (played in the list by "Talk to").
    const dialogues = new Map();
    // The people a character brain runs here (their launch config), and their free conversations (listfree.js).
    const brains = new Map();
    const freetalks = new Map();
    const freewords = {thinking: '', moment: '', send: '', saybox: '', progress: '', close: '', ask: ''};
    // Somebody a rule sends off on foot (onfoot.js): the list says it.
    const footwords = {walks: '', walksto: '', leaves: '', comes: '', joins: ''};
    Object.keys(footwords).forEach((key) => getString('person' + key, 'vrroomruntime_builtin',
        key === 'walksto' ? {name: '{name}', place: '{place}'} : '{name}').then((word) => {
        footwords[key] = word;
        return undefined;
    }).catch((e) => Log.debug(e)));
    let withword = '';
    getString('personwith', 'vrroomruntime_builtin').then((word) => {
        withword = word;
        showAlong(root, scenes, session.getState().people, word);
        return undefined;
    }).catch((e) => Log.debug(e));
    loadGoalWords(getStrings).then((loaded) => Object.assign(freewords, loaded)).catch((e) => Log.debug(e));
    getString('characterask', 'vrroomruntime_builtin').then((word) => {
        freewords.ask = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    getString('charactermoment', 'vrroomruntime_builtin').then((word) => {
        freewords.moment = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    getString('closebuttontitle', 'core').then((word) => {
        freewords.close = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    scenes.forEach((scene) => {
        stringrequests.push({key: 'roomlabel', component: 'vrroomruntime_builtin', param: plainText(scene.name || '')});
    });

    return getStrings(stringrequests).then((strings) => {
        const [locked, available, completed, stationlocked, talk, talkended, talkagain, replygone] = strings;
        [freewords.thinking, freewords.send, freewords.saybox, freewords.progress] = strings.slice(8, 12);
        const [persongone, personhere] = strings.slice(12, 14);
        const askwords = {right: strings[14], wrong: strings[15], failed: strings[16]};
        const talkover = strings[17];
        const stopword = strings[18];
        const roomlabels = strings.slice(19);
        const labels = {locked: locked, available: available, completed: completed};
        const state = session.getState();
        const usable = usableIds(session.graph);
        const asked = askedBy(session.graph, scenes);
        const hiddennow = hiddenWith(scenes, state.hidden);
        const movesIn = (scene, zoneid) => moveChoices(scene, asked, zoneid)
            .map((choice) => ({id: choice.id, name: plainText(choice.name), itemid: '', sceneid: scene.id, toggles: false}));
        const scenenames = new Map(scenes.map((s) => [s.id, plainText(s.name || '')]));
        const allitems = [];

        const zoneStatus = (zoneid) => {
            const objective = session.getObjectiveForZone(zoneid);
            if (objective) {
                return objective.status;
            }
            return session.isZoneLocked(zoneid) ? 'locked' : 'available';
        };

        // A visited station is only done once the questions it holds are answered too.
        const stationStatus = (zoneid, slots) => {
            const status = zoneStatus(zoneid);
            if (status !== 'completed') {
                return status;
            }
            const open = slots.some((slot) => {
                const objective = session.getObjectiveForSlot(slot);
                return !!objective && objective.status !== 'completed';
            });
            return open ? 'available' : status;
        };

        const stations = [];
        const others = [];
        const roommoves = [];
        scenes.forEach((scene, index) => {
            const zones = Array.isArray(scene.zones) ? scene.zones : [];
            const interactables = Array.isArray(scene.interactables) ? scene.interactables : [];
            zones.forEach((zone) => {
                const items = interactables.filter((i) => i.zone === zone.id)
                    .map((i) => itemContext(i, scene, hiddennow, usable));
                const slots = [];
                items.forEach((ctx) => {
                    if (ctx.slot !== null && !slots.some((s) => s.slot === ctx.slot)) {
                        slots.push({slot: ctx.slot});
                    }
                });
                const status = stationStatus(zone.id, slots.map((s) => s.slot));
                allitems.push(...items);
                stations.push({
                    zoneid: zone.id,
                    sceneid: scene.id,
                    name: plainText(zone.name),
                    roomlabel: multiroom ? roomlabels[index] : '',
                    status: status,
                    statuslabel: labels[status],
                    badgeclass: BADGES[status],
                    hidden: state.hidden.has(zone.id),
                    items: items,
                    bodymoves: movesIn(scene, zone.id),
                    slots: slots,
                });
            });
            interactables.filter((i) => !i.zone || !zones.some((z) => z.id === i.zone)).forEach((i) => {
                const ctx = itemContext(i, scene, hiddennow, usable);
                ctx.roomlabel = multiroom ? roomlabels[index] : '';
                others.push(ctx);
                allitems.push(ctx);
            });
            const choices = movesIn(scene, '').concat(shadowChoices(scene).map((choice) => ({id: choice.id,
                name: plainText(choice.name), itemid: '', sceneid: scene.id, toggles: true})));
            if (choices.length) {
                roommoves.push({roomlabel: multiroom ? roomlabels[index] : '', choices: choices});
            }
        });

        // The slides on the rooms' screens, page by page (lazy-loaded pictures).
        const decks = config.decks || {};
        const screens = [];
        scenes.forEach((scene) => {
            const slots = scene.environment && Array.isArray(scene.environment.slots) ? scene.environment.slots : [];
            slots.forEach((slot) => {
                const deck = decks[slot.name];
                if (slot.kind !== 'screen' || !deck || !(deck.pages > 0) || !deck.pageurl
                        || screens.some((s) => s.screen === slot.name)) {
                    return;
                }
                const pages = [];
                for (let n = 1; n <= deck.pages; n++) {
                    pages.push({n: n, count: deck.pages, url: String(deck.pageurl).replace('{n}', String(n))});
                }
                screens.push({screen: slot.name, title: plainText(deck.title || ''), pages: pages});
            });
        });

        // The characters of the rooms one can talk to, with what they say first; "Talk to" plays their conversation in place.
        const people = [];
        scenes.forEach((scene) => {
            (Array.isArray(scene.characters) ? scene.characters : []).filter((c) => !isSilent(c)).forEach((c) => {
                const lines = (c.dialogue && c.dialogue.lines) || {};
                // The line it opens with now (a start chosen by condition: the first that holds), its times written out.
                const opens = startLineOf(c.dialogue || null, session.conditionFacts());
                const first = lines[opens] || {};
                // One that comes through wrong first is not read here before they are talked to.
                const wrong = !!cleanGlitch(first.glitch) && session.glitchDue(String(c.id), opens);
                const name = plainText(c.name || '');
                people.push({id: String(c.id), sceneid: String(scene.id), name: name,
                    text: wrong ? '' : plainText(session.fill(first.text || '')),
                    talk: talk.replace('{$a}', name)});
                dialogues.set(String(c.id), c.dialogue || null);
                if (c.brain && typeof c.brain.module === 'string') {
                    brains.set(String(c.id), {brain: c.brain, name: name});
                }
            });
        });

        const context = {
            haspeople: people.length > 0,
            people: people,
            canswitch: !!config.canswitch3d,
            hasvoices: !!config.reader || brains.size > 0,
            stations: stations,
            hasothers: others.length > 0,
            others: others,
            hasmoves: roommoves.length > 0,
            moves: roommoves,
            hasscreens: screens.length > 0,
            screens: screens,
        };

        listcontext = context;
        // Wired up after the template has rendered (kept out of nested promise chains).
        wire = ({html, js}) => {
            Templates.replaceNodeContents(host, html, js);
            host.classList.remove('d-none');

            let lockedsaid = '';
            const showLocked = (station, id, text = '') => {
                const type = scenes.some((one) => (one.zones || []).some((zone) => zone.id === id)) ? 'zone' : 'object';
                if (session.lockedAnswered('interacted', type, id, session.sceneid)) {
                    return;
                }
                lockedsaid = text || session.lockedText({id: id}) || stationlocked;
                const note = station ? station.querySelector('[data-region="vrroom-station-locked"]') : null;
                if (note) {
                    note.textContent = lockedsaid;
                    note.hidden = false;
                }
                showMessage(root, lockedsaid, 'warning');
                announce(root, lockedsaid);
                if (lockedtimer) {
                    window.clearTimeout(lockedtimer);
                }
                lockedtimer = window.setTimeout(() => clearMessage(root, lockedsaid), 4000);
            };

            const renderQuestions = (container) => {
                container.querySelectorAll('[data-region="vrroom-question"]').forEach((qhost) => {
                    const qstate = qhost.dataset.vrroomQuestionState;
                    if (!qstate || (qstate === 'locked' && session.isSlotAvailable(qhost.dataset.slot))) {
                        renderQuestion(qhost, session, qhost.dataset.slot);
                    }
                });
            };

            // A person's conversation in the list, as in the 3D bubble: "Talk to" counts as talking to them; each
            // reply is a button; an ending is recorded as '<person>-<ending>' (a task can ask for it).
            const talks = new Map();
            // The question a person has just asked in their talk, by the person (listquestion.js).
            const questions = createTalkQuestions(session);
            const askings = new Map();
            const glitchwords = glitchWords();
            const labelReply = (button, turn, index) => {
                button.dataset.index = String(index);
                button.textContent = plainText(turn.replies[index]);
                const shows = Array.isArray(turn.shows) ? turn.shows[index] : '';
                const def = shows ? session.getItemDefs().get(shows) : null;
                if (def) {
                    // A reply that shows an item carries its picture (the author's words say what it is).
                    button.prepend(createItemIcon(def.icon), ' ');
                }
            };
            const replyButton = (turn, index) => {
                const reply = document.createElement('button');
                reply.type = 'button';
                reply.className = 'btn btn-light btn-sm border';
                reply.dataset.action = 'vrroom-list-reply';
                reply.dataset.reply = replyKey(turn, index);
                labelReply(reply, turn, index);
                return reply;
            };
            // The replies of every conversation begun, as a task is done or a time comes (the box is a live region: a new
            // button is read by itself, one that goes is said).
            updateTalks = () => listview.querySelectorAll('[data-region="vrroom-list-person"]').forEach((person) => {
                if (askings.has(person.dataset.person)) {
                    askings.get(person.dataset.person).check();
                    return;
                }
                const group = person.querySelector('[data-region="vrroom-list-replies"]');
                if (group && !group.dataset.glitch && talks.has(person.dataset.person)) {
                    refreshReplies(talks.get(person.dataset.person), group, {make: replyButton, label: labelReply,
                        home: person.querySelector('[data-action="vrroom-list-talk"]'), say: (news) => {
                            group.nextElementSibling.textContent = news.gone.map((reply) =>
                                replygone.replace('{reply}', () => plainText(reply))).join(' ');
                        }});
                }
            });
            // A person who gives directions says where things are as if the student stood in front of them.
            const placesFor = (id, sceneid, flag = 'directions') => {
                const scene = scenes.find((s) => String(s.id) === sceneid);
                const whereabouts = whereaboutsOf(scene, session.getState(), scenes);
                const own = whereabouts.find((c) => c.id === id);
                if (!own || !own[flag] || !placewords.directions) {
                    return null;
                }
                const silent = new Set(scene.characters.filter(isSilent).map((c) => String(c.id)));
                const front = [own.at[0] + 1.5 * Math.sin(own.yaw), own.at[1], own.at[2] + 1.5 * Math.cos(own.yaw)];
                return () => placesOf(Object.assign({scene: scene,
                    people: whereabouts.filter((c) => !silent.has(c.id) && !c.away), self: id,
                    at: own.at, visitor: front, words: placewords}, guidanceOf(session, config)));
            };
            const directed = (source, id, sceneid) => {
                const places = placesFor(id, sceneid);
                const guided = placesFor(id, sceneid, 'guide');
                const me = {id: id, sceneid: sceneid};
                const talk = guided && placewords.guideask ? withGuide(source, () => answerOf(
                    nextTask(guidanceOf(session, config), me), me, guided(), placewords), placewords.guideask) : source;
                return places ? withDirections(talk, places, placewords, undefined, talk.hasanswered) : talk;
            };
            // A person a character brain runs talks freely here too; on any failure the script takes over.
            const talkFreely = (button, box, id, sceneid) => {
                const {brain, name} = brains.get(id);
                if (freetalks.has(id)) {
                    freetalks.get(id).close();
                }
                talks.delete(id);
                voices.stop();
                session.setScene(sceneid);
                session.record('interacted', 'object', id, sceneid);
                if (isGone(id)) {
                    return;
                }
                freetalks.set(id, createListFree({
                    box: box,
                    words: freewords,
                    glitchwords: glitchwords,
                    voices: voices,
                    onCounted: (counted) => quietly(session.brainCounted(id, counted, sceneid)),
                    load: () => loadBrain(brain.module),
                    config: brain.config || {},
                    context: {cmid: Number(config.cmid) || 0, attemptid: Number(config.attemptid) || 0,
                        preview: !!config.preview, sceneid: sceneid, characterid: id, name: name, muted: isMuted,
                        opening: startLineOf(dialogues.get(id), session.conditionFacts()),
                        places: () => (placesFor(id, sceneid) || (() => []))()
                            .map(({id: place, name: called, words}) => ({id: place, name: called, words: words}))},
                    onEnd: (ending) => {
                        button.textContent = talkagain;
                        button.focus();
                        quietly(session.brainEnded(`${id}-${ending}`, sceneid));
                    },
                    onOver: () => {
                        // Without its goal: the talk can go on from here, and nothing is recorded.
                        button.textContent = talkagain;
                        button.focus();
                    },
                    onFail: (error) => {
                        Log.debug(error);
                        freetalks.delete(id);
                        if (!stopped) {
                            talkTo(button, true);
                        }
                    },
                }));
            };
            // Somebody a rule hides is not in the list (listpeople.js), and nothing goes on with them.
            const isGone = (id) => session.getState().hidden.has(id);
            const updatePeople = (say) => {
                showAlong(listview, scenes, session.getState().people, withword);
                showPeople(listview, session.getState().hidden, {
                    end: (id) => {
                        if (freetalks.has(id)) {
                            freetalks.get(id).close();
                            freetalks.delete(id);
                        }
                        talks.delete(id);
                    },
                    say: say,
                });
            };
            // The room has started again: every talk is over, a sound counts again as it is played, and the student is in the
            // room of the start point.
            const startAgain = (effect) => {
                played.clear();
                voices.stop();
                listview.querySelectorAll('[data-region="vrroom-list-person"]').forEach((person) => {
                    const id = person.dataset.person;
                    const box = person.querySelector('[data-region="vrroom-list-talk"]');
                    if (!talks.has(id) && !freetalks.has(id) && !askings.has(id)) {
                        return;
                    }
                    if (box.contains(document.activeElement)) {
                        person.querySelector('[data-action="vrroom-list-talk"]').focus();
                    }
                    stopAsking(id);
                    if (freetalks.has(id)) {
                        freetalks.get(id).close();
                        freetalks.delete(id);
                    }
                    talks.delete(id);
                    box.replaceChildren();
                });
                const scene = scenes.find((s) => (Array.isArray(s.spawn) ? s.spawn : []).some((one) => one.id === effect.target));
                if (scene && scene.id !== session.sceneid) {
                    session.setScene(scene.id);
                    sayScene(root, scene);
                }
            };
            const stopAsking = (id) => {
                if (askings.has(id)) {
                    askings.get(id).stop();
                    askings.delete(id);
                }
            };
            // The line just shown asks a question: its answers under it, then the talk goes on.
            const askUnder = (id, slot, parts) => askings.set(id, askInList(slot, Object.assign({
                questions: questions, words: askwords, page: (host) => renderQuestion(host, session, slot),
                goOn: (right, result, from) => {
                    const source = talks.get(id);
                    const turn = source ? source.answered(right) : null;
                    talkTo(from, false, {turn: turn, said: result ? saidOf(result, turn ? turn.text : '') : ''});
                }}, parts)));
            // What a button of a person's talk leads to: the talk begun, the line again, or on by the reply chosen.
            // Whether the reply chosen asked for slower words: the next line is read more slowly.
            let slower = false;
            const speakLine = (id, words, glitch = '') => {
                voices.line({id: id, dialogue: dialogues.get(id)}, words, glitch || (slower ? 'slower' : ''));
                slower = false;
            };
            const nextTurn = (button, id, sceneid, scripted) => {
                if (button.dataset.action !== 'vrroom-list-talk') {
                    const source = talks.get(id);
                    const answer = () => (button.dataset.action === 'vrroom-list-again' ? source.again()
                        : source.choose(Number(button.dataset.index)));
                    return source ? answer() : null;
                }
                const source = directed(scriptedSource(dialogues.get(id), {facts: () => session.conditionFacts(),
                    fill: (t) => session.fill(t),
                    // A reply that shows an item records "showed item <id>" (DESIGN-carry-and-show §4).
                    show: (itemid) => session.showItem(itemid),
                    count: (name, line) => {
                        slower = name === 'slower';
                        return session.countReply(id, name, line, sceneid);
                    },
                    asked: (slot) => questions.state(slot),
                    soon: (slot) => questions.prepare(slot),
                    glitch: (line) => session.takeGlitch(id, line)}), id, sceneid);
                talks.set(id, source);
                if (!scripted) {
                    session.setScene(sceneid);
                    session.record('interacted', 'object', id, sceneid);
                }
                return isGone(id) ? null : source.start();
            };
            const talkTo = (button, scripted = false, given = null) => {
                const person = button.closest('[data-region="vrroom-list-person"]');
                const id = person.dataset.person;
                const sceneid = person.dataset.scene;
                const box = person.querySelector('[data-region="vrroom-list-talk"]');
                stopAsking(id);
                if (!given && button.dataset.action === 'vrroom-list-talk' && brains.has(id) && !scripted
                        && brainTalks(dialogues.get(id), startLineOf(dialogues.get(id), session.conditionFacts()))) {
                    talkFreely(button, box, id, sceneid);
                    return;
                }
                voices.stop();
                // On from a question just answered, or by the button.
                const turn = given ? given.turn : nextTurn(button, id, sceneid, scripted);
                if (!turn) {
                    return;
                }
                const note = document.createElement('p');
                note.className = 'mb-1 fst-italic';
                note.textContent = given ? given.said : '';
                const said = document.createElement('p');
                said.className = 'mb-1';
                const replies = document.createElement('div');
                replies.className = 'd-flex flex-wrap gap-1 mb-1';
                replies.dataset.region = 'vrroom-list-replies';
                const replynews = document.createElement('p');
                replynews.className = 'visually-hidden';
                // The item the chosen reply showed: its card above the answer, said once (DESIGN-carry-and-show §4).
                const shown = turn.shown ? session.getItems().find((i) => i.id === turn.shown)
                    || session.getItemDefs().get(turn.shown) || null : null;
                const card = document.createElement('div');
                if (shown) {
                    card.className = 'vrroom-list-shown mb-1';
                    const cardlist = document.createElement('ul');
                    cardlist.className = 'list-unstyled vrroom-item-list mb-0';
                    fillItemList(cardlist, [shown]);
                    card.append(cardlist);
                    sayShowing(root, shown.name);
                }
                if (turn.ending) {
                    session.record('interacted', 'object', `${id}-${turn.ending}`, sceneid);
                    if (isGone(id)) {
                        return;
                    }
                    said.textContent = endedText(turn, talkover, talkended);
                } else if (turn.glitch) {
                    // It comes through wrong: one button asks for the line itself.
                    speakLine(id, turn.glitch.text, turn.glitch.kind);
                    writeGlitch(said, Object.assign({}, turn.glitch, {text: plainText(turn.glitch.text)}), glitchwords);
                    replies.dataset.glitch = '1';
                    const again = document.createElement('button');
                    again.type = 'button';
                    again.className = 'btn btn-light btn-sm border';
                    again.dataset.action = 'vrroom-list-again';
                    again.textContent = glitchwords.again;
                    replies.append(again);
                } else {
                    said.textContent = plainText(turn.text);
                    speakLine(id, turn.text);
                    turn.replies.forEach((text, i) => replies.append(replyButton(turn, i)));
                }
                box.replaceChildren(...(shown ? [card] : []), note, said, replies, replynews);
                const talkbutton = person.querySelector('[data-action="vrroom-list-talk"]');
                talkbutton.textContent = talkagain;
                const first = replies.querySelector('button');
                (first || talkbutton).focus();
                if (turn.asks) {
                    askUnder(id, turn.asks, {said: said, note: note, group: replies, home: talkbutton});
                }
            };

            // An exhibit's readouts table shown (its card or its station opened): each of its readouts counts as read, as
            // in 3D a click on its gauge or on its line of the panel (exhibit.js readReadout); not a locked exhibit's.
            const readTables = (body, sceneid) => {
                body.querySelectorAll('[data-readouts]').forEach((table) => {
                    // A simulation's readouts count once their values are shown (wireSims()).
                    if (!table.dataset.pending && !session.isObjectLocked(table.dataset.item)) {
                        table.dataset.readouts.split(' ').filter((id) => id).forEach((id) => {
                            session.record('interacted', 'object', id, sceneid);
                        });
                    }
                });
            };
            // What somebody of the room says, as a message (the list has no speech bubbles), the room clock's times written.
            const sayLine = (effect) => {
                const line = session.saidBy(effect.target, session.fill(String(effect.text)));
                announce(root, line);
                const unread = story.say(line, {story: true, holds: voices.call(effect, 0)});
                unreadlines = unreadlines.filter((one) => one()).concat(unread);
            };
            // Each simulation exhibit's settings and readouts (wireSim()), read only while the list view runs.
            const simtimers = [];
            const wireSims = (within) => {
                within.querySelectorAll('[data-region="vrroom-list-simreadouts"]').forEach((list) => {
                    const item = scenes.flatMap((sc) => (Array.isArray(sc.interactables) ? sc.interactables : []))
                        .find((i) => String(i.id) === list.dataset.item);
                    wireSim(list, {
                        item: item,
                        timezone: config.timezone || '',
                        read: readTables,
                        live: () => !stopped,
                        recorded: (id) => session.wasUsed(id),
                        locked: (id) => session.isObjectLocked(id),
                        refused: (id, text) => showLocked(null, id, text),
                        record: (id, sceneid) => !['locked', 'closed'].includes(
                            session.record('interacted', 'object', id, sceneid)),
                        say: (title, value) => announceSet(root, title, value),
                        hint: (text, by) => sayLine({text: text, target: by}),
                        resets: () => session.resets(),
                        nextLine: () => session.late.nextLine(),
                        often: (step) => simtimers.push(window.setInterval(() => step(Date.now()), 250)),
                        load: typeof window.require === 'function'
                            ? (name, done) => window.require([name], done, () => null) : null,
                    });
                });
            };
            const drawers = createDrawers({session: session, scenes: scenes, showLocked: showLocked, readTables: readTables,
                renderQuestions: renderQuestions});

            const useItem = (button) => {
                const itemid = button.dataset.item;
                if (session.isObjectLocked(itemid)) {
                    showLocked(button.closest('[data-region="vrroom-station"]'), itemid);
                    return;
                }
                session.setScene(button.dataset.scene);
                session.record('interacted', 'object', itemid, button.dataset.scene);
                // Taken is taken, for a rule that waits for it.
                const scene = scenes.find((one) => String(one.id) === button.dataset.scene);
                const item = scene ? (scene.interactables || []).find((one) => String(one.id) === itemid) : null;
                if (item && carryable(item.physics) && (session.graph && session.graph.rules ? session.graph.rules : [])
                    .some((rule) => rule && rule.on && rule.on.verb === 'took' && rule.on.id === itemid)) {
                    session.record('took', 'object', itemid, button.dataset.scene, itemid);
                }
            };

            // A button of a thing with a handle: "Pull the lever down".
            let worked = null;
            const workItem = (button) => {
                if (!worked) {
                    return;
                }
                session.setScene(button.dataset.scene);
                const result = worked.press(button);
                if (result.locked) {
                    showLocked(button.closest('[data-region="vrroom-station"]'), result.locked);
                }
            };

            const listview = region(root, 'vrroom-listview');
            // What rules say, over the list: the last lines, each until it was read and the next has come.
            const saidbox = document.createElement('div');
            saidbox.dataset.region = 'vrroom-list-said';
            listview.before(saidbox);
            story = createNotices({stays: true, most: LINES_MOST, crowded: () => false, show: (text) => {
                const line = document.createElement('div');
                line.className = 'alert alert-info mb-2';
                line.textContent = text;
                saidbox.append(line);
                return {close: () => line.remove(), shorten: () => undefined};
            }});
            forgetstory = () => {
                story.close();
                saidbox.remove();
            };
            const soundbutton = listview.querySelector('[data-action="vrroom-list-sound"]');
            if (soundbutton) {
                unbindsound = bindSoundButton(soundbutton);
                soundbutton.addEventListener('click', () => {
                    setMuted(!isMuted());
                });
            }
            updatePeople(() => null);
            wireSims(listview);
            listview.addEventListener('click', (e) => {
                const stationbutton = e.target.closest('[data-action="vrroom-open-station"]');
                if (stationbutton) {
                    e.preventDefault();
                    drawers.station(stationbutton, false);
                    return;
                }
                const talkbutton = e.target.closest('[data-action="vrroom-list-talk"], [data-action="vrroom-list-reply"], '
                    + '[data-action="vrroom-list-again"]');
                if (talkbutton) {
                    e.preventDefault();
                    talkTo(talkbutton);
                    return;
                }
                const itembutton = e.target.closest('[data-action="vrroom-open-item"]');
                if (itembutton) {
                    e.preventDefault();
                    drawers.item(itembutton);
                    return;
                }
                const workbutton = e.target.closest('[data-action="vrroom-work-item"]');
                if (workbutton) {
                    e.preventDefault();
                    workItem(workbutton);
                    return;
                }
                const usebutton = e.target.closest('[data-action="vrroom-use-item"]');
                if (usebutton) {
                    e.preventDefault();
                    useItem(usebutton);
                    return;
                }
                const switchbutton = e.target.closest('[data-action="vrroom-switch-3d"]');
                if (switchbutton && config.onSwitch3d) {
                    e.preventDefault();
                    config.onSwitch3d();
                }
            });

            // The first play of an audio or video counts as interacting with it.
            const played = new Set();
            listview.querySelectorAll('[data-region="vrroom-media"]').forEach((media) => {
                media.addEventListener('play', () => {
                    const itemid = media.dataset.item;
                    if (stopped || played.has(itemid)) {
                        return;
                    }
                    played.add(itemid);
                    session.setScene(media.dataset.scene);
                    session.record('interacted', 'object', itemid, media.dataset.scene);
                });
            });

            // Keep badges, hidden items and questions in step with the state.
            const update = (message) => {
                const current = message.state;
                if (message.unlocked.length) {
                    // A station may be open now: the message what comes first goes.
                    clearMessage(root, lockedsaid);
                }
                listview.querySelectorAll('[data-region="vrroom-station"]').forEach((station) => {
                    const zoneid = station.dataset.zone;
                    const slots = Array.from(station.querySelectorAll('[data-region="vrroom-question"][data-slot]'))
                        .map((qhost) => Number(qhost.dataset.slot));
                    const status = stationStatus(zoneid, slots);
                    const badge = station.querySelector('[data-region="vrroom-station-status"]');
                    if (badge.dataset.status !== status) {
                        badge.dataset.status = status;
                        badge.className = `badge ${BADGES[status]}`;
                        badge.textContent = labels[status];
                    }
                    if (status !== 'locked') {
                        station.querySelector('[data-region="vrroom-station-locked"]').hidden = true;
                    }
                    const item = station.closest('[data-region="vrroom-station-item"]');
                    if (item) {
                        item.hidden = current.hidden.has(zoneid);
                    }
                });
                const hiddenthings = hiddenWith(scenes, current.hidden);
                listview.querySelectorAll('[data-interactable]').forEach((el) => {
                    el.hidden = hiddenthings.has(el.dataset.interactable);
                });
                const footsay = onFootWords(scenes, message.effects, footwords);
                updatePeople((name, gone, id) => {
                    if (!footsay.told.has(id)) {
                        announce(root, (gone ? persongone : personhere).replace('{name}', () => name));
                    }
                });
                footsay.words.forEach((word) => announce(root, word));
                listview.querySelectorAll('[data-region="vrroom-station-body"]:not([hidden]),' +
                    '[data-region="vrroom-item-body"]:not([hidden])').forEach((body) => renderQuestions(body));
                message.completed.concat(message.unlocked, message.revealed || []).filter((o) => !current.hidden.has(o.id))
                    .forEach((objective) => {
                    announceStatus(root, objective.title, labels[objective.status]);
                });
                message.effects.forEach((effect) => {
                    if (effect.do === 'play_media' || effect.do === 'sound') {
                        const media = listview.querySelector(
                            `[data-region="vrroom-media"][data-item="${CSS.escape(String(effect.target))}"]`);
                        if (media) {
                            media.loop = effect.do === 'sound' && effect.loop === true;
                            playMedia(media);
                        }
                        return;
                    }
                    if (effect.do === 'say' && effect.text) {
                        if (effect.target && current.hidden.has(String(effect.target))) {
                            return;
                        }
                        sayLine(effect);
                        return;
                    }
                    if (effect.do !== 'open_question') {
                        return;
                    }
                    const qhost = listview.querySelector(
                        `[data-region="vrroom-question"][data-slot="${Number(effect.target)}"]`);
                    if (!qhost) {
                        return;
                    }
                    const station = qhost.closest('[data-region="vrroom-station"]');
                    const button = station ? station.querySelector('[data-action="vrroom-open-station"]') : null;
                    const closed = button && button.getAttribute('aria-expanded') !== 'true';
                    if (button) {
                        drawers.station(button, true);
                    }
                    if (!closed) {
                        renderQuestions(qhost.parentElement);
                    }
                });
            };
            // The room's meters, as bars above the tasks (read at thresholds only, as in the 3D room).
            if (session.getMeters().some((meter) => meter.shown !== 'none')) {
                const meterbox = document.createElement('div');
                meterbox.className = 'vrroom-list-meters';
                meterbox.dataset.region = 'vrroom-list-meters';
                listview.prepend(meterbox);
                const meterlabels = loadStrings({waiting: '…'}, {waiting: 'meterwaiting'});
                meterhud = createMeterHud(meterbox, (meter, threshold) => getString('meterat', 'vrroomruntime_builtin',
                    {name: meter.name, value: Math.round(meter.value), max: meter.max, threshold: threshold.id}), meterlabels);
                meterhud.update(session.getMeters());
            }
            // The room's roles (shared state stage 3), above the tasks.
            // No English of its own before the strings arrive: drawn again once they have.
            const rolelabels = loadStrings(
                {heading: '', take: '', yours: '', alone: '', hidden: '', refused: ''},
                {heading: 'roleschoose', take: 'roletake', yours: 'roleyours', alone: 'rolealone', hidden: 'roleshidden',
                    refused: 'rolerefused'},
                () => showRoles());
            const rolechoice = createRoleChoice(null, (id) => session.takeRole(id), rolelabels);
            listview.prepend(rolechoice.element);
            const showRoles = () => rolechoice.update(session.getRoles(), (session.getState() || {}).hiddentasks || 0);
            showRoles();
            const refreshcarry = buildCarry(root, listview, session, Array.isArray(config.scenes) ? config.scenes : []);
            // Carry and show (DESIGN-carry-and-show §4): the things carried, under the carry buttons.
            const itemsview = buildItems(root, listview, session);
            const weatherchanged = buildWeather(root, listview, Array.isArray(config.scenes) ? config.scenes : [],
                config.weather, session);
            const strikes = buildStrikes(root, listview, config, scenes, session);
            worked = buildWorked(listview, scenes, session, stopword);
            stoptools = buildTools(root, listview, config, scenes, session, (id) => showLocked(null, id));
            const tellmoved = buildMoved(root, listview, scenes, session);
            stopclock = buildClock(root, listview, session, scenes);
            // In a live room: who holds which thing (the 3D room's name tags), in words.
            stopholds = buildHolds(root, listview, config.live || null, Array.isArray(config.scenes) ? config.scenes : []);
            // The rooms' labels (DESIGN-room-labels §4): the names the 3D room shows, as a list.
            buildLabels(listview, scenes, multiroom);
            unsubscribe = session.on((message) => {
                if (message.type === 'meters' && !stopped && meterhud) {
                    meterhud.update(message.meters);
                }
                if (message.type === 'change' && !stopped) {
                    const again = message.effects.find((effect) => effect.do === 'start_again');
                    if (again) {
                        startAgain(again);
                    }
                    update(message);
                    refreshcarry();
                    updateTalks();
                    showRoles();
                    weatherchanged();
                    tellmoved(message.effects);
                    if (strikes) {
                        message.effects.filter((effect) => ['strike', 'draw'].includes(effect.do)).forEach(strikes.run);
                    }
                    if (itemsview) {
                        itemsview.change(message);
                        // After the list is drawn again: a rule may show what it has just given.
                        message.effects.filter((effect) => effect.do === 'show_item')
                            .forEach((effect) => itemsview.show(String(effect.target)));
                    }
                }
            });

            // A reply may wait for a time of the room's clock.
            const talktimer = window.setInterval(() => updateTalks(), 1000);
            const striketimer = window.setInterval(() => strikes && strikes.update(), 500);
            const worktimer = window.setInterval(() => worked && worked.update(), 500);
            const stopmessages = unsubscribe;
            unsubscribe = () => {
                window.clearInterval(talktimer);
                window.clearInterval(striketimer);
                window.clearInterval(worktimer);
                simtimers.forEach((timer) => window.clearInterval(timer));
                stopmessages();
            };

            session.start('builtin-list', startscene ? startscene.id : null);

            if (config.standalone) {
                // No tasks and no attempt to finish.
                return null;
            }
            return createProgress(region(root, 'vrroom-list-progress'), session, {
                root: root,
                onFinish: config.onFinish,
            });
        };
        return fillLabels(allitems, scenenames);
    }).then(() => Templates.renderForPromise('vrroomruntime_builtin/listview', listcontext))
    .then((rendered) => wire(rendered))
    .then((created) => {
        progress = created;
        root.dataset.vrroomReady = 'list';
        session.seen();
        const heading = host.querySelector('h2');
        if (heading) {
            heading.setAttribute('tabindex', '-1');
            heading.focus();
        }
        pending.resolve();
        return {
            /** @returns {boolean} Whether something is still to be said or read: the end of an attempt waits for it. */
            stillSaying: () => !stopped && (session.late.saying() || unreadlines.some((one) => one())),
            /** Stop the list view. */
            stop: () => {
                if (stopped) {
                    return;
                }
                stopped = true;
                freetalks.forEach((talk) => talk.close());
                voices.dispose();
                unbindsound();
                forgetstory();
                unsubscribe();
                stopclock();
                stopholds();
                stoptools();
                if (meterhud) {
                    meterhud.destroy();
                }
                if (progress) {
                    progress.destroy();
                }
                if (lockedtimer) {
                    window.clearTimeout(lockedtimer);
                }
                host.querySelectorAll('audio, video').forEach((media) => media.pause());
                session.stop();
                host.replaceChildren();
                host.classList.add('d-none');
                delete root.dataset.vrroomReady;
            },
        };
    }).catch((error) => {
        pending.resolve();
        Notification.exception(error);
        throw error;
    });
};
