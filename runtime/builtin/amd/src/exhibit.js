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
 * Exhibits in a room (DESIGN-exhibit-framework-BUILD sections 3 and 4, slice 2): a package's model placed by the
 * teacher, whose named parts can be pointed at and read about, whose layers can be shown or hidden, and whose time
 * (its animation) can be played, paused, slowed, scrubbed and jumped to its marked moments.
 *
 * Every exhibit's look is a pure function of one record, {n, phase, rate, t0, layers, highlight, marker}: time is
 * t = (phase + rate · (now − t0)) mod loop. Play, pause, speed and scrub only change (phase, rate, t0). In a live room
 * the record travels in the state message ("exhibit1", codec.js ex): a presenter's change goes to everyone, a late
 * joiner lands mid-stroke, the newest record by (n, sender) wins, and a student may stop following the presenter
 * when the teacher allows it.
 *
 * Events (as 'interacted' with an object): the exhibit on first use, <id>-part-<node> for each part read about,
 * <id>-marker-<id> for each marked moment reached (of a simulation, which runs by itself: each one chosen),
 * <id>-readout-<id> for each readout read (its gauge clicked, or its line in the panel; slice 4), <id>-goal-<id> for
 * each goal set for it in the room and reached (exhibitgoals.js; exhibit_view::event_id() makes the same ids).
 * Readouts (exhibitreadouts.js) are read off the shared time, so every browser shows the same value; the panel lists
 * each one's value, the gauges' words for every reader.
 *
 * @module     vrroomruntime_builtin/exhibit
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString, getStrings} from 'core/str';
import {createTools, meant} from 'vrroomruntime_builtin/exhibittools';
import {copyMaterial} from 'vrroomruntime_builtin/util';
import {PHONE} from 'vrroomruntime_builtin/hudlayout';
import {createSheet, isSheet, middleOf} from 'vrroomruntime_builtin/exhibitsheet';
import {createStrip} from 'vrroomruntime_builtin/exhibitxr';
import {boardOf, BOARDWORDS} from 'vrroomruntime_builtin/exhibitboard';
import {createGauges, headings, saidValue, shownValue} from 'vrroomruntime_builtin/exhibitreadouts';
import {createDrives} from 'vrroomruntime_builtin/drives';
import {goalsAt, heldBy} from 'vrroomruntime_builtin/exhibitgoals';
import {simModule} from 'vrroomruntime_builtin/modulenames';
import {createLens} from 'vrroomruntime_builtin/exhibitlens';
import {attachScrollCue} from 'vrroomruntime_builtin/scrollcue';
import {placesFor, choosePlace} from 'vrroomruntime_builtin/exhibitplaces';
import {slid, usable} from 'vrroomruntime_builtin/handles';
import {createHolds} from 'vrroomruntime_builtin/handleholds';
import {attachTips, bigStep, fitRows, iconFor, keyboardScroll, panelSections, setTip, speedChange, speedLabel, speedMarks,
    speedStep, speedSteps, SECTION_ICONS}
    from 'vrroomruntime_builtin/exhibitpanel';

/** @var {number} Longest event id (scene_validator ID_PATTERN). */
const ID_LENGTH = 64;

/** @var {number} How far round an exhibit's footprint a person stands at it (m): the lectern's ZONE. */
const NEAR = 1.2;

/** @var {number[]} How far from an exhibit's footprint (m) one that draws itself wakes, and rests again. */
const WAKES = [3, 3.6];

/** @var {number} Farther than this from an exhibit's ring (m), a click on it first walks there. */
const STEP_UP = 1.5;

/** @var {number} How near (m) another person's feet must be to a standing place to take it. */
const PLACE_TAKEN = 0.5;

/** @var {number} How far left of what one looks at (a share of the distance) a walker on a screen aims: the panel. */
const PANEL_SHIFT = 0.18;

/** @var {number} Half the width of the view beside the open panel (in parts of the distance), on a laptop's screen. */
const BESIDE = 0.68;

/** @var {number} How near (m) the walker's feet must be to a standing place to stand on it. */
const ON_PLACE = 0.4;

/** @var {number} How long (ms) until it is said again that a machine is stuck. */
const STUCK_AGAIN = 10000;

/** @var {number} How far (m) from an exhibit's edge somebody may stand for its goals to count for them. */
const GOAL_FAR = 3;

/** @var {number} Least time (ms) between two records sent while a simulation's control is dragged. */
const SIM_SEND_EVERY = 250;

/** @var {number} From how far (m) a handle can be taken: a machine one stands before, not one across the square. */
const HANDS_REACH = 4;

/** @var {number} A mouse or finger that has moved no further than this (px) since it came down has clicked. */
const TAP = 5;
const TAP_FINGER = 12;

/** @var {number} An exhibit in the middle of the view is the one faced from this near (m; as far as Enter reaches). */
const FACED = 6;

/** @var {number} How far beside a grip (CSS px) a finger may come down and still take it. */
const FINGER = 22;

/** @var {number[]} How near an exhibit has its board on the hand in a headset: beside it, over or under it (m). */
const AT_HAND = [8, 4];

/** @var {number} Milliseconds of a follow view's glide to its place on a screen. */
const GLIDE_MS = 1500;

/**
 * @var {number} How finely a simulation's record values are rounded (the sender keeps the same rounded values; the live
 * codec rounds the same): a millionth, so the orrery's days hold the moment to a tenth of a second.
 */
const SIM_ROUND = 1e6;

/** @var {number} How long (ms) a walk goal counts as a place taken, the walker's own and others'. */
const GOAL_MS = 15000;

/** @var {number} Milliseconds between two looks at what is under the pointer. */
const HOVER_EVERY = 80;

/**
 * Whether bit i of a layer mask is set (arithmetic: the masks hold at most 8 layers).
 *
 * @param {number} mask The mask.
 * @param {number} i The bit.
 * @returns {boolean}
 */
const hasBit = (mask, i) => Math.floor(mask / Math.pow(2, i)) % 2 === 1;

/**
 * A layer mask with bit i set or cleared.
 *
 * @param {number} mask The mask.
 * @param {number} i The bit.
 * @param {boolean} on Set it.
 * @returns {number}
 */
const withBit = (mask, i, on) => {
    if (hasBit(mask, i) === on) {
        return mask;
    }
    return on ? mask + Math.pow(2, i) : mask - Math.pow(2, i);
};

/**
 * The event id of a part or a marker (as exhibit_view::event_id()).
 *
 * @param {string} itemid The placed exhibit's id.
 * @param {string} what part, marker, readout or goal.
 * @param {string} name The part's node, the marker's or the readout's id.
 * @returns {string}
 */
export const eventId = (itemid, what, name) => {
    const prefix = `${itemid}-${what}-`;
    let slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || what;
    slug = slug.slice(0, Math.max(1, ID_LENGTH - prefix.length)).replace(/-+$/, '') || what[0];
    return prefix + slug;
};

/**
 * A received record's simulation, read with this exhibit's parameters: {s, acc, values}, or null (none to take).
 * Each person's own (local) values stay theirs (or the starting values, until they change them).
 *
 * @param {Object[]|null} params The simulation's parameters (exhibit_view.php), or null without one.
 * @param {number[]|undefined} v The record's v: [start, ...accumulators, ...values].
 * @param {number[]|null} own This person's values now, or null.
 * @param {number} [accumulators] How many accumulators the module keeps (its ACCUMULATORS), once it is loaded.
 * @returns {Object|null}
 */
export const simFromRecord = (params, v, own, accumulators) => {
    if (!params || !Array.isArray(v)) {
        return null;
    }
    const count = v.length - 1 - params.length;
    // A record from a page with another version of the module (another number of values) would be read shifted.
    if (count < 0 || (Number.isInteger(accumulators) && count !== accumulators)) {
        return null;
    }
    const values = v.slice(1 + count).map((value, i) => {
        if (params[i].local) {
            return own && Number.isFinite(own[i]) ? own[i] : params[i].default;
        }
        return Math.min(params[i].max, Math.max(params[i].min, value));
    });
    return {s: v[0], acc: v.slice(1, 1 + count), values: values};
};

/**
 * A simulation's parameter values as its panel shows them: the module's shown() where it has one (the orrery's date
 * slider follows its running clock), else the values as they are.
 *
 * @param {Object} module The simulation module (its sim.js).
 * @param {number[]} acc The accumulators now.
 * @param {number[]} values The parameter values.
 * @returns {number[]}
 */
export const simShown = (module, acc, values) => {
    if (module && typeof module.shown === 'function') {
        const list = module.shown(acc, values);
        if (Array.isArray(list) && list.length === values.length && list.every((v) => Number.isFinite(v))) {
            return list;
        }
    }
    return values.slice();
};

/**
 * The time of an exhibit's clock: t = (phase + rate · (now − t0)) mod loop.
 *
 * @param {Object} record {phase, rate, t0} (t0 in ms on this browser's clock).
 * @param {number} loop The loop's length (s).
 * @param {number} now This browser's clock (ms).
 * @returns {number} Seconds, 0..loop.
 */
export const clockAt = (record, loop, now) => {
    const t = record.phase + record.rate * (now - record.t0) / 1000;
    return loop > 0 ? ((t % loop) + loop) % loop : 0;
};

/**
 * A simulation's time since its start on the exhibit's clock, the way the clock runs: forwards round the loop, or with
 * a negative rate backwards (a negative step). The start is set again at every change of rate (change()), so the
 * step never has to cross from one direction to the other.
 *
 * @param {number} t The clock now (s, 0..loop).
 * @param {number} start The simulation's start on the clock (s).
 * @param {number} loop The loop's length (s).
 * @param {number} rate The clock's rate (negative: backwards).
 * @returns {number} Seconds (negative backwards).
 */
export const simElapsed = (t, start, loop, rate) => {
    const dt = t - start;
    // The clock is read to the millisecond and a start may not be: a step under that is none (either way; the wrong way
    // it would be a whole loop round: a change made while paused took the orrery months on, and at a month a minute a
    // tenth of a millisecond is four seconds of sky).
    if (Math.abs(dt) < 0.002) {
        return 0;
    }
    if (rate < 0 && dt > 0) {
        return dt - loop;
    }
    if (rate >= 0 && dt < 0) {
        return dt + loop;
    }
    return dt;
};

/**
 * A simulation carried on to the clock's time t and started again there with new values (a parameter changed): its
 * accumulators at t at the old values (rounded to SIM_ROUND for sending), then the module's rebase() if it has one.
 *
 * @param {Object} module The simulation module (its sim.js: accumulate, rebase?).
 * @param {Object} sim The record's sim {s, acc, values}.
 * @param {number} t The exhibit's clock now (s).
 * @param {number} loop The clock's loop (s).
 * @param {number} rate The clock's rate the sim ran at since its start.
 * @param {number[]} values The new values.
 * @param {number[]} box The exhibit's sim box size (for the particles).
 * @returns {Object} {s, acc, values}
 */
export const carrySim = (module, sim, t, loop, rate, values, box) => {
    const round = (v) => Math.round(v * SIM_ROUND) / SIM_ROUND;
    const acc = module.accumulate(sim.acc, sim.values, simElapsed(t, sim.s, loop, rate), box).map(round);
    const carried = typeof module.rebase === 'function' ? module.rebase(acc, sim.values, values).map(round) : acc;
    return {s: t, acc: carried, values: values};
};

/**
 * The room id of an exhibit's inside: in- and the exhibit id's letters and digits, at most 36 characters (a live room's
 * poses carry it: live/codec.js isSceneId()).
 *
 * @param {string} itemid The placed exhibit's id.
 * @returns {string}
 */
export const insideSceneId = (itemid) => `in-${String(itemid).replace(/[^A-Za-z0-9]/g, '').slice(-33)}`;

/**
 * The event id of going inside an exhibit (exhibit_view::inside_id()).
 *
 * @param {string} itemid The placed exhibit's id.
 * @returns {string}
 */
export const insideEventId = (itemid) => `${String(itemid).slice(0, ID_LENGTH - 7)}-inside`;

/**
 * Whether a received record is newer than the one shown: by its counter, then by the sender's id.
 *
 * @param {Object} a {n, from}
 * @param {Object} b {n, from} (the one shown)
 * @returns {boolean}
 */
/**
 * A simulation's opening record once its module is here: a module with an opening(start, values) hook takes the
 * teacher's opens_with.sim (the keys that are not its parameters too, such as the orrery's year and hour) and returns
 * the accumulators and values to open at; the same in every browser, so a live room's opening records agree.
 *
 * @param {Object} module The sim module.
 * @param {Object} opens The item's opens_with.
 * @param {Object|null} sim The opening record's sim {s, acc, values}.
 * @returns {Object|null} The sim to open with.
 */
export const openingSim = (module, opens, sim) => {
    const start = opens && opens.sim && typeof opens.sim === 'object' ? opens.sim : {};
    if (!sim || !module || typeof module.opening !== 'function') {
        return sim;
    }
    const done = module.opening(start, sim.values.slice());
    if (!done || !Array.isArray(done.acc) || !Array.isArray(done.values)) {
        return sim;
    }
    return {s: sim.s, acc: done.acc.map((v) => Math.round(v * SIM_ROUND) / SIM_ROUND), values: done.values};
};

/**
 * The clock's rate when an exhibit opens: a simulation runs unless the teacher opens it paused; an animation stays
 * still unless the teacher opens it playing.
 *
 * @param {Object} opens The item's opens_with.
 * @param {boolean} sim Whether the exhibit is a simulation.
 * @param {number} speed The opening speed.
 * @returns {number}
 */
export const openingRate = (opens, sim, speed) => ((sim ? opens.paused !== true : opens.paused === false) ? speed : 0);

/**
 * The time zone the simulations show their dates and times in: the user's Moodle one (the room's config,
 * core_date::get_user_timezone(): the site's when the profile says "server time zone"), else the browser's, else UTC.
 *
 * @param {string} [given] The user's Moodle time zone (IANA: Asia/Tokyo).
 * @returns {string}
 */
export const zoneShown = (given) => {
    if (given) {
        return String(given);
    }
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (e) {
        return 'UTC';
    }
};

/**
 * How far ahead of the newest record known a record may count, from somebody who presents only by standing at the exhibit: each
 * change counts one, so an honest one is next. Further ahead, nobody's change would come after it any more.
 */
const AHEAD = 1000;

/** Up to here every count is believed: who has just come in knows none yet, and a class at work gets into the thousands. */
const HONEST = 1000000;

/** The most records kept for one person whose exhibits have not loaded yet: as many as one state carries (codec MAX_EXHIBITS). */
const WAITING = 3;

export const newer = (a, b) => !b || a.n > b.n || (a.n === b.n && String(a.from) > String(b.from));

/**
 * Create the exhibits of a 3D stage.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, canvas, root (the viewer root), announce(text), record(objectid),
 *     recorded(objectid) (whether it was before), locked(objectid) (whether its task is still locked), showLocked(objectid, text)
 *     (says so: the text, or what comes first), objectOf(id) (the Object3D of a thing of the room: what a machine drives),
 *     resets() (how often a house rule has started the room again),
 *     hint(text, by) (a goal's hint is said, by a person of the room or nobody),
 *     position() (feet),
 *     live (the live controller or null), mayPresent(atExhibit), canFollow (bool: live)}
 * @returns {Object} {setRoom(handle), update(), click(ndc), isOpen(), inHand(id), opened(id), state(id),
 *     gaugeAt(id, readout), dispose()}
 */
/**
 * Arrange the exhibit panel for a simulation: play and the time just above the part that scrolls (always in view),
 * then in the scrolling body the simulation's controls (its choices in view when the panel opens) and its readouts.
 * The panel itself never scrolls, so anything outside the body must stay short.
 *
 * @param {Function} q The panel's region lookup (name → element or null).
 * @param {boolean} [many] Whether its moments may be many, with long names: they come first in the part that scrolls.
 */
export const arrangePanel = (q, many = false) => {
    const body = q('body');
    const time = q('time');
    const box = q('sim');
    const readouts = q('readouts');
    if (!body || !box) {
        return;
    }
    if (time && time.nextElementSibling !== body) {
        body.before(time);
    }
    // First but for the mark that says there is more above (scrollcue.js), which puts itself before all. Moved again at every
    // change, a slider in there would lose the keyboard each time.
    const markers = q('markers');
    const top = many && markers ? markers : box;
    const first = body.firstElementChild;
    if ((first && /vrroom-scrollcue/.test(first.className || '') ? first.nextElementSibling : first) !== top) {
        body.prepend(top);
    }
    if (top !== box && markers.nextElementSibling !== box) {
        markers.after(box);
    }
    if (time && markers && !many && body.contains(markers)) {
        time.append(markers);
    }
    if (readouts && box.nextElementSibling !== readouts) {
        box.after(readouts);
    }
};

export const createExhibits = (THREE, env) => {
    // The screen's lens: without perspective while a shown simulation asks (its module's projection(): the orrery's
    // diagram view), with perspective again otherwise and always in a headset.
    const lens = createLens(env.camera);
    const focusAt = new THREE.Vector3();
    const {camera, canvas, root} = env;
    const raycaster = new THREE.Raycaster();
    const tools = createTools(THREE, env.renderer || null);
    const panel = root.querySelector('[data-region="vrroom-exhibit"]');
    const q = (name) => (panel ? panel.querySelector(`[data-region="vrroom-exhibit-${name}"]`) : null);
    let handle = null;
    // Placed exhibits by item id: {id, item, ex (the package's description), group, model, parts: [{node, meshes,
    // title, text, layer}], mixer, record, own (this person's last record), seen (highest n seen), following, sent}.
    const exhibits = new Map();
    let open = null;
    let hoverat = 0;
    let hovered = null;
    let pointed = null;
    const recorded = new Set();
    const goalAt = new THREE.Vector3();
    const strings = {};
    getStrings(['exhibitplay', 'exhibitpause', 'exhibitchoosepart', 'exhibitfollowingsomeone', 'exhibitpanelshow',
        'exhibitpanelhide', 'exhibitsection_time', 'exhibitsection_view', 'exhibitsection_show', 'exhibitsection_place',
        'exhibitsection_more'].map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
        .then(([play, pause, choose, someone, panelshow, panelhide, time, view, show, place, more]) => {
            Object.assign(strings, {play: play, pause: pause, choose: choose, someone: someone, panelshow: panelshow,
                panelhide: panelhide, sections: {time: time, view: view, show: show, place: place, more: more}});
            showReopen();
            return null;
        })
        .catch((e) => Log.debug(e));
    // The speed slider's words for a screen reader ("2 times, backwards"), by speed.
    const speedWords = new Map();
    // The sections folded away (exhibitpanel.js panelSections), by module and section, kept between visits.
    const folded = new Set((() => {
        try {
            return JSON.parse(window.localStorage.getItem('vrroom-exhibit-folded') || '[]');
        } catch (e) {
            return [];
        }
    })());
    // The panel's tooltips (exhibitpanel.js): on hover, keyboard focus and a long press.
    const hideTip = panel ? attachTips(panel) : () => null;
    // The toolbar's button that shows the exhibit's controls again (the last exhibit opened, else the nearest).
    const reopen = root.querySelector('[data-action="vrroom-exhibit-reopen"]');
    let lastOpen = null;
    // The words of the board on the hand (exhibitboard.js), once they are there.
    let boardwords = null;
    getStrings(BOARDWORDS.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((list) => {
        boardwords = Object.fromEntries(BOARDWORDS.map((key, i) => [key, list[i]]));
        return null;
    }).catch((e) => Log.debug(e));
    // The headset strip's labels (exhibitxr.js draws them when a headset is in use).
    const xrlabels = {};
    const XRKEYS = ['play', 'pause', 'slower', 'faster', 'prev', 'next', 'cut', 'cutless', 'cutmore', 'xray', 'apartless',
        'apartmore', 'layers', 'inside'];
    getStrings(XRKEYS.map((key) => ({key: `exhibitxr${key}`, component: 'vrroomruntime_builtin'})))
        .then((list) => XRKEYS.forEach((key, i) => {
            xrlabels[key] = list[i];
        }))
        .catch((e) => Log.debug(e));

    /**
     * Record an event.
     *
     * @param {string} id The object id.
     * @returns {boolean} false: not taken (its task is still locked, or the attempt is over)
     */
    const tell = (id) => typeof env.record !== 'function' || !['locked', 'closed'].includes(env.record(id));

    /**
     * Record an event once per visit; one not taken may come again.
     *
     * @param {string} id The object id.
     */
    const once = (id) => {
        if (!recorded.has(id) && tell(id)) {
            recorded.add(id);
        }
    };

    // How often the room has started again; what was recorded before that may be recorded once more. Looked for twice a second.
    let runs = typeof env.resets === 'function' ? env.resets() : 0;
    let runsat = Date.now();
    const lookForReset = (now) => {
        if (typeof env.resets !== 'function' || now - runsat < 500) {
            return;
        }
        runsat = now;
        const n = env.resets();
        if (n > runs) {
            recorded.clear();
        }
        runs = n;
    };

    const reduced = () => typeof env.reducedMotion === 'function' && env.reducedMotion();

    /** Where the camera is, for what a simulation draws towards it. */
    const eye = new THREE.Vector3();

    /**
     * What of a simulation's controls (`offers`) or readouts (`shows`) counts as it is set now, for a module that says so.
     *
     * @param {Object} x The exhibit.
     * @param {string} what offers or shows.
     * @param {number} [t] The exhibit's clock (s); now.
     * @returns {string[]|null} Their ids; null for all
     */
    const counting = (x, what, t = null) => {
        if (!x.sim || !x.record.sim || !x.ex.time || typeof x.sim.module[what] !== 'function') {
            return null;
        }
        const {sim} = x.record;
        return x.sim.module[what](sim.values, simAcc(x, sim, t === null ? clockAt(x.record, x.ex.time.loop, Date.now()) : t));
    };

    /**
     * Whether an exhibit's simulation knows its own named moments (its module's moments(), at() and now()).
     *
     * @param {Object} x The exhibit.
     * @returns {boolean}
     */
    const bySim = (x) => !!(x.ex.time && x.ex.time.bysim);

    /**
     * A speed no faster than the fastest the exhibit offers, whoever set it: faster, what turns in it could seem to turn back.
     *
     * @param {Object} x The exhibit.
     * @param {number} speed
     * @returns {number}
     */
    const capped = (x, speed) => {
        const most = bySim(x) ? Math.max(...x.ex.time.speeds.map(Math.abs)) : Infinity;
        return Math.min(most, Math.max(-most, speed));
    };

    /**
     * The exhibit's starting record, from the teacher's choices (opens_with) and the package's layers.
     *
     * @param {Object} x The exhibit.
     * @returns {Object}
     */
    const openingRecord = (x) => {
        const opens = x.item.opens_with || {};
        const layers = x.ex.layers || [];
        const shown = Array.isArray(opens.layers) ? opens.layers : layers.filter((l) => l.default).map((l) => l.id);
        let mask = 0;
        layers.forEach((l, i) => {
            mask = withBit(mask, i, shown.includes(l.id));
        });
        const speed = Number(opens.speed) > 0 ? capped(x, Number(opens.speed)) : 1;
        let see = 0;
        layers.forEach((l, i) => {
            see = withBit(see, i, l.xray && Array.isArray(opens.xray) && opens.xray.includes(l.id));
        });
        const cut = x.ex.cut && opens.cut !== undefined && opens.cut !== null ? Number(opens.cut) : null;
        // A simulation starts at its parameters' defaults (the package's), its clock at the start, and runs.
        // The teacher's starting values (opens_with.sim) where given, within the parameter's limits.
        const start = opens.sim && typeof opens.sim === 'object' ? opens.sim : {};
        const sim = x.ex.sim && x.ex.sim.available ? {s: 0, acc: [], values: x.ex.sim.params.map((p) => (Number.isFinite(
            Number(start[p.id])) ? Math.min(p.max, Math.max(p.min, Number(start[p.id]))) : p.default))} : null;
        // A phenomenon that is stopped at its moments does not start by itself for somebody who asked for less motion.
        const rate = bySim(x) && reduced() ? 0 : openingRate(opens, !!sim, speed);
        return {n: 0, from: '', phase: Number(opens.t) || 0, rate: rate, speed: speed,
            t0: Date.now(), layers: mask, highlight: -1, marker: -1, plane: cut,
            explode: Math.min(1, Math.max(0, Number(opens.explode) || 0)), xray: see, sim: sim};
    };

    /**
     * Whether a tool is offered to students (the teacher's choice; all are by default).
     *
     * @param {Object} x The exhibit.
     * @param {string} tool parts, layers or time.
     * @returns {boolean}
     */
    const offers = (x, tool) => !x.item.tools || x.item.tools[tool] !== false;

    /**
     * Set an exhibit up once its model is there: its parts (nodes named in the package), its clock.
     *
     * @param {Object} record The scene builder's record (model, clips).
     */
    const add = (record) => {
        const ex = record.exhibit;
        const x = {id: record.item.id, item: record.item, ex: ex, group: record.group, model: record.model, parts: [],
            mixer: null, record: null, own: null, seen: 0, following: true, sent: false};
        const nodes = new Map();
        record.model.traverse((node) => {
            if (node.name && !nodes.has(node.name)) {
                nodes.set(node.name, node);
            }
        });
        (ex.parts || []).forEach((part) => {
            const node = nodes.get(part.node);
            const meshes = [];
            if (node) {
                node.traverse((o) => {
                    if (o.isMesh) {
                        // Each part's own materials, so a highlight touches only it.
                        o.material = Array.isArray(o.material) ? o.material.map(copyMaterial) : copyMaterial(o.material);
                        meshes.push(o);
                    }
                });
            }
            x.parts.push(Object.assign({}, part, {object: node || null, meshes: meshes}));
        });
        if (ex.time && Array.isArray(record.clips) && record.clips.length) {
            x.mixer = new THREE.AnimationMixer(record.model);
            record.clips.filter((c) => ex.time.clips.includes(c.name)).forEach((clip) => {
                const action = x.mixer.clipAction(clip);
                action.setLoop(THREE.LoopRepeat, Infinity);
                action.play();
            });
        }
        x.clips = Array.isArray(record.clips) ? record.clips : [];
        x.standAt = record.standAt || null;
        x.viewDistance = record.viewDistance || null;
        tools.setup(x);
        x.record = openingRecord(x);
        // In a headset: the controls as a strip of buttons in front of it, and a card over it (exhibitxr.js).
        x.strip = createStrip(THREE, x, record, xrlabels);
        // Its readouts (slice 4): gauges beside it, read off its shared time.
        x.gauges = createGauges(THREE, x, record, typeof env.room === 'function' ? env.room() : null);
        // Who is inside it (slice 5): a label over it, counted from the live room's peers.
        x.insideLabel = null;
        x.insideCount = 0;
        // Where a group stands round it (exhibitplaces.js), clear of the room's furniture, marked on the floor.
        // (A room's own exhibit, which a visitor flies round, has no standing places; a phenomenon stands on the floor.)
        x.marks = [];
        x.places = ex.builtin && !bySim(x) ? [] : buildPlaces(x, record);
        exhibits.set(x.id, x);
        showReopen();
        loadSim(x);
        apply(x);
    };

    // What machines drive elsewhere in the room (drives.js).
    const drives = createDrives(THREE, {reduced: () => typeof env.reducedMotion === 'function' && env.reducedMotion()});
    const drivesOf = (x) => Array.isArray(x.item.drives) && x.item.drives.length > 0 && typeof env.objectOf === 'function';
    const isRecorded = (id) => typeof env.recorded === 'function' && env.recorded(id);
    const heldOf = (x) => heldBy(x.item.goals, {idOf: (id) => eventId(x.id, 'goal', id), recorded: isRecorded, locked: env.locked});

    /**
     * An exhibit's machine for the hands (handleholds.js): the handles its module names, and what they change.
     *
     * @param {Object} x The exhibit, its module loaded.
     * @returns {Object}
     */
    const machineOf = (x) => {
        let from = null;
        let list = [];
        return {
            get handles() {
                const given = x.sim ? x.sim.run.handles : null;
                if (given !== from) {
                    from = given;
                    list = usable(given, x.ex.sim.params);
                }
                return list;
            },
            hand: {held: null, over: null, drag: 0},
            value: (index) => x.record.sim.values[index],
            named: () => Object.fromEntries(x.ex.sim.params.map((p, i) => [p.id, x.record.sim.values[i]])),
            set: (index, value, final) => {
                once(x.id);
                changeSim(x, index, value, final);
                if (open === x) {
                    showSim(x);
                }
            },
            shown: () => !!x.record && !!x.record.sim && x.group.visible,
        };
    };

    /**
     * The parts of an exhibit that its module has drawn itself: named now, so that they can be pointed at, hidden, seen through
     * and cut like a model's.
     *
     * @param {Object} x The exhibit.
     * @param {Object} [nodes] {part: its object}; without, the module names none.
     */
    const adopt = (x, nodes) => {
        if (!nodes) {
            return;
        }
        x.parts.forEach((part) => {
            part.object = nodes[part.node] || null;
            part.meshes = [];
            if (part.object) {
                part.object.traverse((o) => {
                    if (o.isMesh && !o.userData.plain) {
                        o.material = Array.isArray(o.material) ? o.material.map(copyMaterial) : copyMaterial(o.material);
                        part.meshes.push(o);
                    }
                });
            }
        });
        tools.setup(x);
    };

    /**
     * Load an exhibit's simulation module (vrroomsim_<name>/sim), only when such an exhibit is in the room. Without the
     * module on this site (or when it fails to load), the exhibit shows without it and its panel says so.
     *
     * @param {Object} x The exhibit.
     */
    const loadSim = (x) => {
        const sim = x.ex.sim;
        x.sim = null;
        x.simout = null;
        const name = sim ? simModule(sim.module) : '';
        x.simfail = !!sim && (!sim.available || name === '');
        if (!sim || x.simfail || typeof window.require !== 'function') {
            return;
        }
        window.require([name], (loaded) => {
            if (!exhibits.has(x.id)) {
                return;
            }
            // A module whose variants differ in more than their picture gives the one this exhibit is.
            const module = typeof loaded.bind === 'function' ? loaded.bind(sim.variant) : loaded;
            // A room's own exhibit is all drawn by its module, into its (empty) model, so it is picked like a model.
            const parent = x.ex.builtin ? x.model : (x.model.parent || x.group);
            // Its dates and times in the user's time zone (the moment itself stays UTC).
            const timezone = zoneShown(env.timezone);
            if (typeof module.setZone === 'function') {
                module.setZone(timezone);
            }
            x.sim = {module: module, parent: parent,
                run: module.create(THREE, {box: sim.box, seed: module.hashSeed(x.id), parent: parent,
                    timezone: timezone, variant: sim.variant,
                    title: x.ex.title, words: x.ex.words || {},
                    titles: Object.fromEntries(x.parts.map((p) => [p.node, p.title || p.node])),
                    minor: x.parts.filter((p) => p.minor).map((p) => p.node),
                    ready: (nodes) => {
                        // A module of several machines has loaded this one: it can be drawn now.
                        adopt(x, nodes);
                        x.simdrawn = '';
                        apply(x);
                    }})};
            x.machine = machineOf(x);
            // The untouched opening record takes the module's opening moment (openingSim()).
            if (x.record && x.record.n === 0 && x.record.from === '' && x.record.sim) {
                x.record.sim = openingSim(module, x.item.opens_with || {}, x.record.sim);
            }
            x.simdrawn = '';
            apply(x);
        }, (e) => {
            Log.debug(e);
            x.simfail = true;
            if (open === x) {
                showSim(x);
            }
        });
    };

    /**
     * A simulation's accumulators at an exhibit-clock time t: the record's, carried on at its values since its start.
     *
     * @param {Object} x The exhibit (with its module loaded).
     * @param {Object} sim The record's sim {s, acc, values}.
     * @param {number} t The exhibit's time (s).
     * @param {number} rate The clock's rate the sim ran at since its start (default the record's; negative: backwards).
     * @returns {number[]}
     */
    const simAcc = (x, sim, t, rate = x.record.rate) => {
        const dt = simElapsed(t, sim.s, x.ex.time.loop, rate);
        return x.sim.module.accumulate(sim.acc, sim.values, dt, x.ex.sim.box.size);
    };

    /**
     * Whether nobody here needs to see an exhibit go: this person is not near it, does not work it (its panel, a handle), and
     * follows nobody who shows it from beside it.
     *
     * @param {Object} x The exhibit.
     * @returns {boolean}
     */
    const isFar = (x) => {
        const feet = typeof env.position === 'function' ? env.position() : null;
        if (!feet || open === x || x.held) {
            x.far = false;
            return false;
        }
        x.group.getWorldPosition(goalAt);
        const off = (at) => Math.hypot(at[0] - goalAt.x, at[2] - goalAt.z) - Math.max(x.ex.size[0], x.ex.size[2]) / 2;
        const shows = heads.get(x.record.from);
        x.far = off(feet) > WAKES[x.far === false ? 1 : 0] && !(shows && off(shows) < WAKES[1]);
        return x.far;
    };

    /**
     * Draw an exhibit's simulation at time t and read its outputs (with reduced motion asked for, the particles are
     * drawn again only when a value changes; the readouts go on).
     *
     * @param {Object} x The exhibit.
     * @param {number} t The exhibit's time (s).
     */
    const stepSim = (x, t) => {
        if (!x.sim || !x.record.sim) {
            return;
        }
        const acc = simAcc(x, x.record.sim, t);
        // (A machine under a hand is drawn as it is held, and once more when it is let go.)
        const hand = x.machine ? x.machine.hand : null;
        const key = x.record.sim.values.concat(hand ? [hand.drag].concat([hand.held, hand.over].map((o) => (o ? o.id : ''))) : [])
            .join('|');
        const still = reduced();
        // (A phenomenon with moments goes when it is asked to, tick().)
        if (!still || bySim(x) || x.simdrawn !== key) {
            const far = bySim(x) && isFar(x);
            tools.shine(x);
            x.sim.run.draw(acc, x.record.sim.values, {still: still, hand: hand, far: far, mark: x.changes || 0,
                eye: camera.getWorldPosition(eye),
                chosen: x.parts[x.record.highlight] ? x.parts[x.record.highlight].node : ''});
            x.simdrawn = key;
        }
        x.simout = x.sim.run.outputs(acc, x.record.sim.values, x.record.rate || x.record.speed);
        x.simshown = simShown(x.sim.module, acc, x.record.sim.values);
    };

    /**
     * What a machine drives in the room (its item's drives, drives.js), once a frame. It has caught when it is turned all the way,
     * or when its last goal was reached before: on coming back all runs as it did.
     *
     * @param {Object} x The exhibit.
     * @param {number} now Milliseconds.
     */
    const stepDrives = (x, now) => {
        if (!drivesOf(x) || !x.sim || !x.record.sim) {
            return;
        }
        const [p] = x.ex.sim.params;
        const put = (value) => {
            const values = x.record.sim.values.slice();
            values[0] = value;
            x.record = Object.assign({}, x.record, {sim: Object.assign({}, x.record.sim, {values: values})});
        };
        const d = x.drive || {at: now, looked: -Infinity, runs: runs, back: false, held: null};
        if (now - d.looked >= 250) {
            const goals = Array.isArray(x.item.goals) ? x.item.goals : [];
            const last = goals[goals.length - 1];
            d.looked = now;
            d.back = !!last && isRecorded(eventId(x.id, 'goal', last.id));
            d.held = d.back ? null : heldOf(x);
        }
        if (!x.drive && d.back) {
            put(p.max);
        } else if (runs > d.runs) {
            put(p.min);
        }
        d.runs = runs;
        x.drive = d;
        const share = (x.record.sim.values[0] - p.min) / (p.max - p.min);
        const state = {share: share, runs: d.back || (share >= 1 && !d.held)};
        drives.step(x.id, x.item.drives, state, (now - d.at) / 1000, env.objectOf);
        d.at = now;
    };

    /**
     * The goals set for an exhibit in this room (exhibitgoals.js), once a frame: what its simulation shows, by the names of its
     * outputs and parameters. For whoever stands at it: a machine is moved for everybody in a live room.
     *
     * @param {Object} x The exhibit.
     * @param {number} now Milliseconds.
     */
    const stepGoals = (x, now) => {
        if (!Array.isArray(x.item.goals) || !x.sim || !x.record.sim || !x.group.visible) {
            return;
        }
        x.goals = x.goals || goalsAt(x.item.goals, {
            params: x.ex.sim.params,
            values: () => x.record.sim.values,
            shows: () => x.simout,
            limit: x.sim.run.limit,
            inhand: () => {
                const handle = x.machine ? x.machine.handles.find((h) => h.object === x.machine.hand.held) : null;
                return handle ? handle.index : -1;
            },
            untouched: () => !(x.record.n > 0),
            put: (values) => {
                const t = Math.round(clockAt(x.record, x.ex.time.loop, Date.now()) * 1000) / 1000;
                const sim = carrySim(x.sim.module, x.record.sim, t, x.ex.time.loop, x.record.rate, values, x.ex.sim.box.size);
                change(x, {sim: sim}, false);
            },
        }, {
            idOf: (id) => eventId(x.id, 'goal', id),
            recorded: isRecorded,
            record: tell,
            resets: () => runs,
            nextLine: () => (typeof env.nextLine === 'function' ? env.nextLine() : null),
            hint: (text, by, still) => typeof env.hint === 'function' && env.hint(text, by, still),
            lit: (id) => typeof x.sim.run.goal === 'function' && x.sim.run.goal(id),
        });
        const feet = typeof env.position === 'function' ? env.position() : null;
        x.group.getWorldPosition(goalAt);
        if (feet && Math.hypot(feet[0] - goalAt.x, feet[2] - goalAt.z) > GOAL_FAR + Math.max(x.ex.size[0], x.ex.size[2]) / 2) {
            return;
        }
        if (x.drive && x.drive.held) {
            // It cannot be turned yet: no hint asks for it.
            return;
        }
        // (What has caught runs on without the hand: it need not let go first.)
        const [turned] = x.record.sim.values;
        x.goals.step(!!x.held && !(drivesOf(x) && turned >= x.ex.sim.params[0].max), now);
    };

    /**
     * A parameter's value as shown: a choice's title, else the number.
     *
     * @param {Object} p The parameter.
     * @param {number} value Its value.
     * @returns {string}
     */
    const choiceTitle = (p, value) => {
        const choice = Array.isArray(p.choices) ? p.choices.find((c) => c.value === value) : null;
        return choice ? choice.title : String(value);
    };

    /**
     * Change a simulation's parameter: the accumulators carried on to now at the old values, the new value from now (so
     * the same particles go on). Shown at once; while a control is dragged, sent at most every SIM_SEND_EVERY ms.
     *
     * @param {Object} x The exhibit.
     * @param {number} index The parameter's index.
     * @param {number} value Its new value.
     * @param {boolean} final The drag ended (always sent).
     */
    const changeSim = (x, index, value, final) => {
        if (!x.sim || !x.record.sim) {
            return;
        }
        const now = Date.now();
        const t = Math.round(clockAt(x.record, x.ex.time.loop, now) * 1000) / 1000;
        let values = x.record.sim.values.slice();
        values[index] = value;
        // What holds it back (looked for in stepDrives()).
        const held = x.drive ? x.drive.held : null;
        // What may not be (the crank stops where the machine does): the module says it for hands and sliders alike.
        if (typeof x.sim.run.limit === 'function') {
            values = x.sim.run.limit(values, x.record.sim.values, {byhand: true, letgo: final, locked: !!held});
        }
        // A module may start its accumulators again on a change (the orrery's date: the day set is the day shown).
        const sim = carrySim(x.sim.module, x.record.sim, t, x.ex.time.loop, x.record.rate, values, x.ex.sim.box.size);
        const p = x.ex.sim.params[index];
        if (held) {
            // Why it does not turn, for all to see: at the first pull, and not again at each one.
            if (typeof env.showLocked === 'function' && now - (x.toldat || 0) >= STUCK_AGAIN) {
                x.toldat = now;
                env.showLocked(held, x.item.stuck || '');
            }
        } else if (final) {
            const got = values[index];
            const choice = Array.isArray(p.choices) && p.choices.some((c) => c.value === got);
            say('exhibitsimset', {title: p.title, value: choice ? choiceTitle(p, got) : saidValue(p, got)});
        }
        if (p.local) {
            // Each person's own (the heat map): shown here only, never sent, kept when the others' records come.
            x.record = Object.assign({}, x.record, {sim: sim});
            apply(x);
            return;
        }
        if (!final && now - (x.simsentat || 0) < SIM_SEND_EVERY) {
            // Shown now, sent with the next one.
            x.record = Object.assign({}, x.record, {sim: sim});
            x.simunsent = true;
            return;
        }
        x.simsentat = now;
        x.simunsent = false;
        change(x, {sim: sim});
    };

    /**
     * Show an exhibit as its record says: layers, highlighted part, time.
     *
     * @param {Object} x The exhibit.
     */
    const apply = (x) => {
        const r = x.record;
        const layers = x.ex.layers || [];
        x.parts.forEach((part) => {
            const at = layers.findIndex((l) => l.id === part.layer);
            if (part.object) {
                part.object.visible = at < 0 || hasBit(r.layers, at);
            }
        });
        tools.apply(x, r, x.parts.indexOf(hovered));
        tick(x, Date.now());
        if (open === x) {
            showPanel(x);
        }
    };

    /**
     * Set the exhibit's clock to now; a marked moment passed while playing counts as reached.
     *
     * @param {Object} x The exhibit.
     * @param {number} now This browser's clock (ms).
     */
    const tick = (x, now) => {
        if (!x.ex.time || (!x.mixer && !x.sim)) {
            tools.update(x, x.record);
            return;
        }
        // With less motion asked for, what somebody else set going stands still here, each time where it was set.
        const t = bySim(x) && reduced() && !x.moving ? x.record.phase : clockAt(x.record, x.ex.time.loop, now);
        // Whether a hand is on one of its handles (a goal counts only without).
        x.held = !!(x.machine && x.machine.hand.held);
        if (x.mixer) {
            x.mixer.setTime(t);
        }
        stepSim(x, t);
        // The panel's sliders follow what the simulation shows now (the orrery's date runs on).
        const shownkey = x.simshown ? x.simshown.join('|') : '';
        if (open === x && shownkey !== x.simshownkey) {
            x.simshownkey = shownkey;
            showSim(x);
        }
        tools.update(x, x.record);
        if (x.record.rate !== 0 && x.last !== undefined && !bySim(x)) {
            (x.ex.time.markers || []).forEach((m) => {
                const passed = x.last <= t ? m.t > x.last && m.t <= t : m.t > x.last || m.t <= t;
                if (passed) {
                    once(eventId(x.id, 'marker', m.id));
                }
            });
        }
        x.last = t;
    };

    /**
     * An exhibit has another record: no moment was passed on the way to it, and one at rest wakes.
     *
     * @param {Object} x The exhibit.
     * @param {boolean} own Whether this person did it.
     * @param {number} [rate] The rate it was given; one they set going themselves goes with less motion asked for, too.
     */
    const stirred = (x, own, rate) => {
        x.moving = x.moving || !!(own && rate);
        x.last = undefined;
        x.changes = (x.changes || 0) + 1;
    };

    /**
     * Change an exhibit: shown at once, and sent to everyone when this person may present.
     *
     * @param {Object} x The exhibit.
     * @param {Object} change Fields of the record.
     * @param {boolean} [own] Whether the student does it (a goal's set is not theirs: they go on following).
     */
    const change = (x, change, own = true) => {
        const now = Date.now();
        const record = Object.assign({}, x.record, change);
        if (!('phase' in change) && ('rate' in change)) {
            // A new speed or a pause keeps the moment shown now.
            record.phase = clockAt(x.record, x.ex.time ? x.ex.time.loop : 1, now);
            record.t0 = now;
            if (x.sim && x.record.sim && !('sim' in change)) {
                // The simulation carried on to now at the old rate and started again from here, so its step from the
                // start always has the clock's direction (a rate may turn negative).
                record.sim = carrySim(x.sim.module, x.record.sim, record.phase, x.ex.time.loop, x.record.rate,
                    x.record.sim.values, x.ex.sim.box.size);
            }
        }
        if ('phase' in change) {
            record.t0 = now;
        }
        const live = env.live;
        const may = !live || typeof env.mayPresent !== 'function' || env.mayPresent(atExhibit(x, env.position()));
        if (live && may && typeof live.setExhibit === 'function') {
            record.n = x.seen + 1;
            x.seen = record.n;
            record.from = 'me';
            const sent = {i: x.id, n: record.n, t: [Math.round(record.phase * 1000) / 1000,
                Math.round(record.rate * 1000) / 1000, Math.round(record.t0)], l: record.layers, h: record.highlight,
            m: record.marker, a: Math.round(record.explode * 1000) / 1000, x: record.xray};
            if (record.plane !== null) {
                sent.p = Math.round(record.plane * 1000) / 1000;
            }
            if (record.sim) {
                // The simulation: [its start, its accumulators, its values] (sim.js ACCUMULATORS, PARAMS).
                // A local parameter's value is never sent: its default goes in its place.
                const params = x.ex.sim.params;
                sent.v = [record.sim.s].concat(record.sim.acc,
                    record.sim.values.map((value, i) => (params[i] && params[i].local ? params[i].default : value)));
            }
            live.setExhibit(sent);
        } else if (live && own && !onlyLooking(change) && x.item.follow !== false) {
            // Not presenting: exploring alone until following again (reading a part is no exploring; and a teacher
            // may keep students following, when their own changes last until the presenter's next one).
            x.following = false;
        }
        x.record = record;
        stirred(x, own, change.rate);
        apply(x);
    };

    /**
     * Whether a change is only one's own pointing at a part (the card), which never stops following.
     *
     * @param {Object} fields The changed fields.
     * @returns {boolean}
     */
    const onlyLooking = (fields) => Object.keys(fields).every((key) => key === 'highlight');

    /**
     * How far feet stand from an exhibit's footprint (0 or less: within it).
     *
     * @param {Object} x The exhibit.
     * @param {number[]|null} feet [x, y, z]
     * @returns {number} m; Infinity on another floor
     */
    const farFrom = (x, feet) => {
        if (!Array.isArray(feet)) {
            return Infinity;
        }
        const at = new THREE.Vector3();
        x.group.getWorldPosition(at);
        const size = x.ex.size || [1, 1, 1];
        return Math.abs(feet[1] - at.y) >= 2 ? Infinity
            : Math.hypot(feet[0] - at.x, feet[2] - at.z) - Math.max(size[0], size[2]) / 2;
    };

    /**
     * Whether feet stand at an exhibit: within its footprint and NEAR round it.
     *
     * @param {Object} x The exhibit.
     * @param {number[]|null} feet [x, y, z]
     * @returns {boolean}
     */
    const atExhibit = (x, feet) => farFrom(x, feet) <= NEAR;

    /**
     * The exhibit part under a point of the view.
     *
     * @param {Object} ndc {x, y}
     * @returns {Object|null} {x: the exhibit, part, index} (part null: the exhibit, not a named part)
     */
    const pick = (ndc) => {
        if (!exhibits.size) {
            return null;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        let best = null;
        exhibits.forEach((x) => {
            if (!x.group.visible) {
                return;
            }
            const hit = meant(raycaster.intersectObject(x.model, true));
            if (hit && (!best || hit.distance < best.distance)) {
                let index = -1;
                for (let o = hit.object; o && o !== x.model && index < 0; o = o.parent) {
                    index = x.parts.findIndex((p) => p.object === o);
                }
                best = {distance: hit.distance, x: x, index: index};
            }
            const gauge = x.gauges ? raycaster.intersectObjects(x.gauges.meshes, false).find((h) => h.object.visible) : null;
            if (gauge && (!best || gauge.distance < best.distance)) {
                best = {distance: gauge.distance, x: x, index: -1, readout: gauge.object.userData.exhibitReadout};
            }
        });
        return best;
    };

    /**
     * The closed phenomenon whose outline (its box) is under a point of the view, with nothing of the room before it: many have
     * thin parts only, and gaps between them.
     *
     * @param {Object} ndc {x, y}
     * @returns {Object|null} The exhibit.
     */
    const outlined = (ndc) => {
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        const {ray} = raycaster;
        const point = new THREE.Vector3();
        let best = null;
        exhibits.forEach((x) => {
            if (!bySim(x) || x === open || !x.group.visible || !x.model.parent) {
                return;
            }
            const [wide, high, deep] = x.ex.size || [1, 1, 1];
            const box = new THREE.Box3(new THREE.Vector3(-wide / 2, 0, -deep / 2), new THREE.Vector3(wide / 2, high, deep / 2));
            const frame = x.model.parent;
            frame.updateWorldMatrix(true, false);
            const own = ray.clone().applyMatrix4(frame.matrixWorld.clone().invert());
            if (box.containsPoint(own.origin) || !own.intersectBox(box, point)) {
                return;
            }
            const distance = point.applyMatrix4(frame.matrixWorld).distanceTo(ray.origin);
            best = best && best.distance <= distance ? best : {x, distance};
        });
        const walls = best && typeof env.obstacles === 'function' ? raycaster.intersectObjects(env.obstacles(), false) : [];
        return best && !walls.some((hit) => hit.distance < best.distance) ? best.x : null;
    };

    /**
     * Show a part's card (and the exhibit's panel); count it as read about.
     *
     * @param {Object} x The exhibit.
     * @param {number} index The part's index.
     */
    const readPart = (x, index) => {
        const part = x.parts[index];
        if (!part) {
            return;
        }
        once(x.id);
        once(eventId(x.id, 'part', part.node));
        openPanel(x);
        const card = q('card');
        if (card) {
            q('cardtitle').textContent = part.title || part.node;
            q('cardtext').textContent = part.text || '';
            card.classList.remove('d-none');
        }
        if (x.strip) {
            x.strip.showCard(part.title || part.node, part.text || '');
        }
        change(x, {highlight: index});
    };

    // The panel: title, time (play, speed, scrub, moments), layers, parts, following.
    const isWorked = (x) => !!x.machine && x.machine.handles.length > 0;
    const openPanel = (x) => {
        const fresh = open !== x;
        if (fresh && q('card')) {
            // What stood there was a part of the exhibit that was open before.
            q('card').classList.add('d-none');
        }
        open = x;
        lastOpen = x;
        once(x.id);
        showPanel(x);
        if (panel) {
            panel.classList.remove('d-none');
        }
        if (fresh && bySim(x) && typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches) {
            // On a phone held sideways the panel would hide the exhibit one has just touched: its title, play and moments only.
            foldPanel(!isSheet());
        } else if (fresh && isSheet()) {
            foldPanel(false);
        }
        showReopen();
    };
    const closePanel = () => {
        open = null;
        hideTip();
        if (panel) {
            panel.classList.add('d-none');
        }
        showReopen();
    };
    /**
     * Fold the panel away to its title, or open it out again.
     *
     * @param {boolean} fold Whether to fold it.
     * @param {boolean} [left] Whether because one walked away: then its title is all that stays.
     */
    const foldPanel = (fold, left = false) => {
        if (!panel) {
            return;
        }
        panel.classList.toggle('vrroom-exhibit-collapsed', fold);
        panel.classList.toggle('vrroom-exhibit-left', fold && left);
        const button = panel.querySelector('[data-action="vrroom-exhibit-collapse"]');
        if (button) {
            button.setAttribute('aria-expanded', fold ? 'false' : 'true');
        }
        hideTip();
        showReopen();
    };
    const sheet = createSheet({camera, canvas, panel, ring: canvas.parentElement && canvas.parentElement.querySelector
        ? canvas.parentElement.querySelector('.vrroom-crosshair') : null, fold: (on) => foldPanel(on, on),
        isStill: () => typeof env.reducedMotion === 'function' && env.reducedMotion()});

    /**
     * The toolbar's button for the exhibit's controls: there while the room has an exhibit, pressed while they are open
     * and not folded away.
     */
    function showReopen() {
        if (!reopen) {
            return;
        }
        reopen.classList.toggle('d-none', !exhibits.size);
        const shown = !!open && !!panel && !panel.classList.contains('vrroom-exhibit-collapsed');
        reopen.setAttribute('aria-expanded', shown ? 'true' : 'false');
        const words = shown ? strings.panelhide : strings.panelshow;
        if (words) {
            reopen.title = words;
            const label = reopen.querySelector('[data-region="vrroom-exhibit-reopenlabel"]');
            if (label) {
                label.textContent = words;
            }
        }
    }
    /**
     * The toolbar's button: hide the controls while they are open, open them out while folded, else open those of the
     * exhibit one faces, of the last one, or of the nearest.
     */
    const onReopen = () => {
        if (open && panel && !panel.classList.contains('vrroom-exhibit-collapsed')) {
            closePanel();
            canvas.focus({preventScroll: true});
            return;
        }
        if (open) {
            foldPanel(false);
            return;
        }
        // The one in the middle of the view, else the last one open, else the nearest.
        const faced = pick(middleOf(camera));
        let x = faced && faced.distance <= FACED ? faced.x : null;
        x = x || (lastOpen && exhibits.get(lastOpen.id) === lastOpen ? lastOpen : null);
        const feet = typeof env.position === 'function' ? env.position() : null;
        if (!x && Array.isArray(feet)) {
            let best = Infinity;
            const at = new THREE.Vector3();
            exhibits.forEach((each) => {
                each.group.getWorldPosition(at);
                const far = Math.hypot(feet[0] - at.x, feet[1] - at.y, feet[2] - at.z);
                if (far < best) {
                    best = far;
                    x = each;
                }
            });
        }
        x = x || exhibits.values().next().value || null;
        if (x) {
            openPanel(x);
            foldPanel(false);
            const first = panel.querySelector('[data-action="vrroom-exhibit-collapse"]');
            if (first) {
                first.focus({preventScroll: true});
            }
        }
    };
    if (reopen) {
        reopen.addEventListener('click', onReopen);
    }
    const showPanel = (x) => {
        if (!panel) {
            return;
        }
        q('title').textContent = x.ex.title || x.item.name || '';
        const about = panel.querySelector('[data-action="vrroom-exhibit-about"]');
        if (about && about.dataset.exhibit !== x.id) {
            about.dataset.exhibit = x.id;
            about.classList.toggle('d-none', !x.ex.about);
            about.setAttribute('aria-expanded', 'false');
            q('about').classList.add('d-none');
            q('about').textContent = x.ex.about || '';
        }
        // Its controls scroll from the keyboard too, named by its title.
        keyboardScroll(q('body'), q('title').textContent);
        keyboardScroll(q('about'), about ? about.getAttribute('title') : '');
        showReadouts(x, Date.now());
        q('insidebox').classList.toggle('d-none', !x.ex.inside || !offers(x, 'inside'));
        showInsideCount(x);
        showTime(x);
        showLayers(x);
        showParts(x);
        showLook(x);
        showSim(x);
        q('followbox').classList.toggle('d-none', !env.live || x.item.follow === false);
        q('follow').checked = x.following;
        showFollowing(x);
    };

    /**
     * How many people are inside an exhibit now (live room peers whose room is its inside), shown in the panel and
     * as a label over it.
     *
     * @param {Object} x The exhibit.
     */
    const countInside = (x) => {
        const live = env.live;
        let count = 0;
        if (x.ex.inside && live && typeof live.getPeers === 'function' && typeof live.getPeerState === 'function') {
            const scene = insideSceneId(x.id);
            live.getPeers().forEach((peer) => {
                const state = peer.connected !== false ? live.getPeerState(peer.peerid) : null;
                count += state && state.sc === scene ? 1 : 0;
            });
        }
        if (count !== x.insideCount) {
            x.insideCount = count;
            showInsideLabel(x);
            if (open === x) {
                showInsideCount(x);
            }
        }
    };

    /**
     * The panel's count of people inside.
     *
     * @param {Object} x The exhibit.
     */
    const showInsideCount = (x) => {
        const line = q('insidecount');
        if (!line) {
            return;
        }
        if (!x.insideCount) {
            line.textContent = '';
            return;
        }
        getString('exhibitinsidecount', 'vrroomruntime_builtin', x.insideCount).then((text) => {
            line.textContent = text;
            return null;
        }).catch((e) => Log.debug(e));
    };

    /**
     * The label over an exhibit while people are inside it ("2 inside").
     *
     * @param {Object} x The exhibit.
     */
    const showInsideLabel = (x) => {
        if (!x.insideCount) {
            if (x.insideLabel) {
                x.insideLabel.visible = false;
            }
            return;
        }
        getString('exhibitinsidecount', 'vrroomruntime_builtin', x.insideCount).then((text) => {
            if (!x.insideLabel) {
                const canvas = document.createElement('canvas');
                canvas.width = 256;
                canvas.height = 64;
                const texture = new THREE.CanvasTexture(canvas);
                texture.colorSpace = THREE.SRGBColorSpace;
                x.insideLabel = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthTest: false}));
                x.insideLabel.scale.set(0.5, 0.125, 1);
                const size = x.ex.size || [1, 1, 1];
                x.insideLabel.position.set(0, (x.model.parent ? x.model.parent.position.y : 0) + size[1] + 0.2, 0);
                x.insideLabel.name = 'vrroom-exhibit-insidelabel';
                x.insideLabel.raycast = () => null;
                x.group.add(x.insideLabel);
            }
            const canvas = x.insideLabel.material.map.image;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = 'rgba(18, 22, 28, 0.85)';
            ctx.beginPath();
            ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 26);
            ctx.fill();
            ctx.fillStyle = '#ffc107';
            ctx.font = 'bold 30px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, canvas.width / 2, canvas.height / 2);
            x.insideLabel.material.map.needsUpdate = true;
            x.insideLabel.visible = x.insideCount > 0;
            return null;
        }).catch((e) => Log.debug(e));
    };

    /**
     * An exhibit's time now (0 without time).
     *
     * @param {Object} x The exhibit.
     * @param {number} now This browser's clock (ms).
     * @returns {number} seconds
     */
    const timeOf = (x, now) => (x.ex.time ? clockAt(x.record, x.ex.time.loop, now) : 0);

    /**
     * The panel's readouts: a line each, the value at this moment (the gauges' words, for every reader).
     *
     * @param {Object} x The exhibit.
     * @param {number} now This browser's clock (ms).
     */
    const showReadouts = (x, now) => {
        const list = q('readouts');
        if (!list) {
            return;
        }
        const some = counting(x, 'shows', timeOf(x, now));
        const counts = (v) => !some || some.includes((x.ex.readouts.find((r) => r.id === v.id) || {}).output);
        const values = offers(x, 'readouts') ? x.gauges.values(timeOf(x, now)).filter(counts) : [];
        const which = [x.id, ...values.map((v) => v.id)].join(' ');
        list.classList.toggle('d-none', !values.length);
        if (list.dataset.exhibit !== which) {
            list.dataset.exhibit = which;
            const heads = headings(values);
            list.replaceChildren(...values.flatMap((v, i) => {
                const dt = document.createElement('dt');
                dt.textContent = v.title || v.id;
                const dd = document.createElement('dd');
                dd.dataset.readout = v.id;
                // The value is a button: a click or Enter on it reads the readout, as a click on its gauge does. Not
                // every readout has a gauge (only those shown as one), and keyboard users read the panel.
                const line = document.createElement('button');
                line.type = 'button';
                line.className = 'vrroom-exhibit-readoutline';
                line.dataset.action = 'vrroom-exhibit-readout';
                line.dataset.readout = v.id;
                dd.append(line);
                if (!heads[i]) {
                    return [dt, dd];
                }
                const head = document.createElement('dt');
                head.className = 'vrroom-exhibit-readoutgroup';
                head.textContent = heads[i];
                return [head, dt, dd];
            }));
        }
        // A simulation may give an output a tooltip (outputs().tips: the orrery's time in UTC).
        const tips = x.simout && x.simout.tips ? x.simout.tips : {};
        values.forEach((v) => {
            const line = list.querySelector(`[data-action="vrroom-exhibit-readout"][data-readout="${v.id}"]`);
            if (line && line.textContent !== v.text) {
                line.textContent = v.text;
                // Read out in words where the figure reads badly (1 sixth, not 0.167).
                if (v.said !== v.text) {
                    line.setAttribute('aria-label', v.said);
                } else {
                    line.removeAttribute('aria-label');
                }
            }
            const readout = (x.ex.readouts || []).find((r) => r.id === v.id);
            const tip = readout && readout.source === 'sim' ? tips[readout.output] : '';
            if (line && (line.dataset.tip || '') !== (tip || '')) {
                if (tip) {
                    setTip(line, tip, `vrroom-exhibit-tip-readout-${v.id}`);
                } else {
                    delete line.dataset.tip;
                    line.removeAttribute('aria-describedby');
                }
            }
        });
    };

    /**
     * A readout read (its gauge clicked or selected, or its line in the panel): counted, its line shown and marked; in a
     * headset, its card.
     *
     * @param {Object} x The exhibit.
     * @param {string} id The readout's id.
     */
    const readReadout = (x, id) => {
        const v = x.gauges.values(timeOf(x, Date.now())).find((r) => r.id === id);
        if (!v || !offers(x, 'readouts')) {
            return;
        }
        once(x.id);
        once(eventId(x.id, 'readout', id));
        openPanel(x);
        const list = q('readouts');
        if (list) {
            list.querySelectorAll('dd').forEach((dd) => {
                dd.classList.toggle('vrroom-exhibit-readout-focus', dd.dataset.readout === id);
            });
        }
        say('exhibitreadoutnow', {title: v.title || v.id, value: v.said});
        if (x.strip) {
            x.strip.showCard(v.title || v.id, v.text);
        }
    };

    /**
     * The panel's cutaway, see-through layers and explode (slice 3), as offered.
     *
     * @param {Object} x The exhibit.
     */
    const showLook = (x) => {
        const r = x.record;
        const cut = x.ex.cut;
        q('cut').classList.toggle('d-none', !cut || !offers(x, 'cut'));
        if (cut) {
            const range = cut.planes[0];
            q('cuton').checked = r.plane !== null;
            const at = q('cutat');
            at.disabled = r.plane === null;
            at.value = String(r.plane === null ? 0.5 : (r.plane - range.min) / (range.max - range.min));
        }
        const layers = x.ex.layers || [];
        const see = layers.map((l, i) => ({l: l, i: i})).filter((e) => e.l.xray);
        q('xray').classList.toggle('d-none', !see.length || !offers(x, 'xray'));
        const list = q('xraylist');
        if (list.dataset.exhibit !== x.id) {
            list.dataset.exhibit = x.id;
            list.replaceChildren(...see.map((e) => {
                const label = document.createElement('label');
                label.className = 'vrroom-exhibit-layer';
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.dataset.action = 'vrroom-exhibit-xray';
                box.dataset.index = String(e.i);
                label.append(box, document.createTextNode(` ${e.l.title || e.l.id}`));
                return label;
            }));
        }
        list.querySelectorAll('input').forEach((box) => {
            box.checked = hasBit(r.xray || 0, Number(box.dataset.index));
        });
        q('explodebox').classList.toggle('d-none', !x.ex.explode || !offers(x, 'explode'));
        q('explode').value = String(r.explode || 0);
    };

    /**
     * "Following <name>" while the exhibit shows a presenter's record.
     *
     * @param {Object} x The exhibit.
     */
    const showFollowing = (x) => {
        const line = q('following');
        const from = x.record.from;
        const shown = !!env.live && x.following && !!from && from !== 'me';
        line.classList.toggle('d-none', !shown);
        if (!shown) {
            return;
        }
        const peers = typeof env.live.getPeers === 'function' ? env.live.getPeers() : [];
        const peer = peers.find((p) => p.peerid === from);
        const name = peer && peer.name ? peer.name : (strings.someone || '');
        if (line.dataset.name !== name) {
            line.dataset.name = name;
            getString('exhibitfollowing', 'vrroomruntime_builtin', name).then((text) => {
                line.textContent = text;
                return null;
            }).catch((e) => Log.debug(e));
        }
    };

    /**
     * Move the cutting plane by a share of its range ([ and ] keys, the headset's buttons).
     *
     * @param {Object} x The exhibit.
     * @param {number} step Share of the range (negative: back).
     */
    const moveCut = (x, step) => {
        const range = x.ex.cut ? x.ex.cut.planes[0] : null;
        if (!range || !offers(x, 'cut')) {
            return;
        }
        const now = x.record.plane === null ? (range.min + range.max) / 2 : x.record.plane;
        const plane = Math.min(range.max, Math.max(range.min, now + step * (range.max - range.min)));
        change(x, {plane: Math.round(plane * 1000) / 1000});
        say('exhibitcutopen', `${Math.round((plane - range.min) / (range.max - range.min) * 100)}%`);
    };

    /**
     * The panel's time: play or pause, speed, the scrub bar, the marked moments.
     *
     * @param {Object} x The exhibit.
     */
    const showTime = (x) => {
        const time = x.ex.time;
        q('time').classList.toggle('d-none', !time || !offers(x, 'time'));
        if (!time) {
            return;
        }
        const r = x.record;
        const playing = r.rate !== 0;
        panel.querySelector('[data-action="vrroom-exhibit-play"]').setAttribute('aria-pressed', playing ? 'true' : 'false');
        q('playlabel').textContent = playing ? (strings.pause || 'Pause') : (strings.play || 'Play');
        // Speed: a slider, one step per speed (backwards marked ◀ when it goes both ways) and Stopped, which is Pause,
        // with Stopped and 1× marked under it; a screen reader hears "2 times, backwards" or "Stopped".
        const speed = q('speed');
        const steps = speedSteps(time.speeds);
        const options = steps.map((v) => String(v)).join('|');
        if (speed.dataset.options !== options) {
            speed.dataset.options = options;
            speed.min = '0';
            speed.max = String(Math.max(0, steps.length - 1));
            q('speedticks').replaceChildren(...speedMarks(steps).map((m) => {
                const mark = document.createElement('span');
                mark.className = 'vrroom-exhibit-speedtick';
                mark.style.left = `${m.at * 100}%`;
                mark.textContent = m.text;
                return mark;
            }));
        }
        // The clock's seconds, unless the exhibit shows its time otherwise (the orrery's date).
        q('clock').classList.toggle('d-none', time.clock === false);
        if (document.activeElement !== speed || speed.dataset.rate !== String(r.rate)) {
            // Pause and Play move it too: the slider and the play button are one state.
            speed.dataset.rate = String(r.rate);
            speed.value = String(speedStep(steps, r.rate, r.speed || 1));
        }
        showSpeed(time.speeds, steps[Number(speed.value)]);
        const scrub = q('scrub');
        // A simulation with no clip has no moments to scrub to: play, pause and speed only.
        scrub.classList.toggle('d-none', !time.clips.length);
        q('markers').classList.toggle('d-none', !time.clips.length && !time.bysim);
        scrub.max = String(time.loop);
        scrub.value = String(Math.round(clockAt(r, time.loop, Date.now()) * 100) / 100);
        const markers = q('markers');
        if (markers.dataset.exhibit !== x.id) {
            markers.dataset.exhibit = x.id;
            markers.replaceChildren(...(time.markers || []).map((m, i) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'vrroom-gbtn vrroom-exhibit-marker';
                b.dataset.action = 'vrroom-exhibit-marker';
                b.dataset.index = String(i);
                b.textContent = m.title || m.id;
                return b;
            }));
        }
        // Only the moments a phenomenon has as it is set now (all of them until it has loaded).
        const now = bySim(x) && x.sim && r.sim ? Object.keys(x.sim.module.moments(r.sim.values)) : [];
        markers.querySelectorAll('button').forEach((b) =>
            b.classList.toggle('d-none', now.length > 0 && !now.includes(time.markers[Number(b.dataset.index)].id)));
    };

    /**
     * The speed slider's value, as it shows it (◀ 2×) and as a screen reader hears it (2 times, backwards).
     *
     * @param {number[]} speeds The speeds.
     * @param {number} value The speed shown.
     */
    const showSpeed = (speeds, value) => {
        const speed = q('speed');
        if (!speed || value === undefined) {
            return;
        }
        const both = speeds.some((v) => v < 0);
        const key = `${value}`;
        if (!speedWords.has(key)) {
            speedWords.set(key, null);
            const words = value === 0 ? 'exhibitspeedstopped' : `exhibitspeed${Math.abs(value) === 1 ? 'normal' : ''}${value < 0
                ? 'backwards' : 'forwards'}`;
            getString(words, 'vrroomruntime_builtin', String(Math.abs(value))).then((said) => {
                speedWords.set(key, said);
                if (open && open.ex.time) {
                    showSpeed(open.ex.time.speeds, speedSteps(open.ex.time.speeds)[Number(speed.value)]);
                }
                return null;
            }).catch((e) => Log.debug(e));
        }
        const stopped = speedWords.get('0') || 'Stopped';
        q('speedvalue').textContent = speedLabel(value, both, stopped);
        speed.setAttribute('aria-valuetext', speedWords.get(key) || speedLabel(value, both, stopped));
    };

    /**
     * A button with its icon (exhibitpanel.js ICONS) and its words, and its tooltip.
     *
     * @param {HTMLElement} button The button.
     * @param {Object} what {title, icon?, tip?}
     * @param {string} tipid A unique id for the tooltip's description.
     */
    const dress = (button, what, tipid) => {
        const icon = what.icon ? iconFor(document, what.icon) : null;
        const words = document.createElement('span');
        words.className = 'vrroom-exhibit-words';
        words.textContent = what.title;
        button.replaceChildren(...(icon ? [icon] : []), words);
        button.classList.toggle('vrroom-exhibit-withicon', !!icon);
        // The tooltip: the module's, else (for a button whose words may be cut short) its title.
        setTip(button, what.tip || (icon ? what.title : ''), tipid);
    };

    /**
     * A simulation's actions as buttons under its controls (registry.php: actions; the orrery's "Next lunar eclipse").
     *
     * @param {Object} sim The exhibit's sim (registry.php describe()).
     * @returns {HTMLElement[]}
     */
    const simActions = (sim) => {
        // Those for the play row (place 'time': the orrery's "Now") go there, after the play button.
        const timeRow = q('time') ? q('time').querySelector('.vrroom-exhibit-row') : null;
        if (timeRow) {
            timeRow.querySelectorAll('[data-action="vrroom-exhibit-simaction"]').forEach((b) => b.remove());
            const play = timeRow.querySelector('[data-action="vrroom-exhibit-play"]');
            (Array.isArray(sim.actions) ? sim.actions : []).filter((a) => a.place === 'time').reverse().forEach((a) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'vrroom-gbtn';
                button.dataset.action = 'vrroom-exhibit-simaction';
                button.dataset.id = String(a.id);
                play.after(button);
                dress(button, a, `vrroom-exhibit-tip-action-${a.id}`);
            });
        }
    };

    /**
     * A section's actions: a row of buttons under its controls.
     *
     * @param {Object[]} here The actions.
     * @returns {HTMLElement[]}
     */
    const actionRow = (here) => {
        if (!here.length) {
            return [];
        }
        const row = document.createElement('div');
        row.className = 'vrroom-exhibit-parts vrroom-exhibit-actions';
        here.forEach((a) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-light';
            button.dataset.action = 'vrroom-exhibit-simaction';
            button.dataset.id = String(a.id);
            row.append(button);
            dress(button, a, `vrroom-exhibit-tip-action-${a.id}`);
        });
        return [row];
    };

    /**
     * Do a simulation's action (its module's act(id, acc, values): the values and accumulators it leads to, or null):
     * shown at once and sent to everyone as a change of the simulation, the local values kept as this person's own.
     *
     * @param {Object} x The exhibit.
     * @param {string} id The action.
     */
    const actSim = (x, id) => {
        if (!x.sim || !x.record.sim || typeof x.sim.module.act !== 'function') {
            return;
        }
        const now = Date.now();
        const t = Math.round(clockAt(x.record, x.ex.time.loop, now) * 1000) / 1000;
        const round = (v) => Math.round(v * SIM_ROUND) / SIM_ROUND;
        const acc = simAcc(x, x.record.sim, t).map(round);
        const done = x.sim.module.act(id, acc, x.record.sim.values.slice());
        if (!done || !Array.isArray(done.acc) || !Array.isArray(done.values)
            || done.values.length !== x.record.sim.values.length) {
            return;
        }
        const action = (x.ex.sim.actions || []).find((a) => a.id === id);
        say('exhibitsimaction', action ? action.title : id);
        x.simsentat = now;
        x.simunsent = false;
        change(x, {sim: {s: t, acc: done.acc.map(round), values: done.values}});
    };

    /**
     * One of a simulation's controls: a choice as a group of buttons (each with its icon and words, in the module's
     * headed rows where it has them), else a slider; each with its icon and tooltip where the module gives them.
     *
     * @param {Object} p The parameter (registry.php describe()).
     * @param {number} i Its place in the record.
     * @returns {HTMLElement}
     */
    const simControl = (p, i) => {
        const name = document.createElement('span');
        name.className = 'vrroom-exhibit-name';
        const icon = p.icon ? iconFor(document, p.icon) : null;
        const words = document.createElement('span');
        words.className = 'vrroom-exhibit-nametext';
        name.append(...(icon ? [icon] : []), words);
        if (Array.isArray(p.choices) && p.choices.length) {
            // A choice: a group of buttons, the chosen one pressed.
            const group = document.createElement('div');
            group.className = 'vrroom-exhibit-parts';
            group.setAttribute('role', 'group');
            group.dataset.index = String(i);
            name.id = `vrroom-exhibit-simchoice-${i}`;
            group.setAttribute('aria-labelledby', name.id);
            group.append(name);
            setTip(name, p.tip || '', `vrroom-exhibit-tip-param-${i}`);
            if (p.tip) {
                // The group's name is not focusable: its tooltip shows on hover and a long press, and the group is
                // described by it for a screen reader.
                group.setAttribute('aria-describedby', `vrroom-exhibit-tip-param-${i}`);
            }
            // Its buttons in one row, or in the module's headed rows (a long choice, grouped).
            const rows = Array.isArray(p.rows) && p.rows.length ? p.rows
                : [{title: '', values: p.choices.map((c) => c.value)}];
            rows.forEach((row) => {
                if (row.title) {
                    const head = document.createElement('span');
                    head.className = 'd-block small mt-1 vrroom-exhibit-choicerow';
                    head.textContent = row.title;
                    group.append(head);
                }
                const buttons = document.createElement('div');
                buttons.className = 'btn-group btn-group-sm vrroom-exhibit-choices';
                p.choices.filter((c) => row.values.includes(c.value)).forEach((c) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'btn btn-light';
                    button.dataset.region = 'vrroom-exhibit-simchoice';
                    button.dataset.action = 'vrroom-exhibit-simchoice';
                    button.dataset.index = String(i);
                    button.dataset.value = String(c.value);
                    buttons.append(button);
                    dress(button, c, `vrroom-exhibit-tip-choice-${i}-${String(c.value).replace(/\W/g, '_')}`);
                });
                group.append(buttons);
            });
            return group;
        }
        const label = document.createElement('label');
        label.className = 'vrroom-exhibit-parts';
        const input = document.createElement('input');
        input.type = 'range';
        input.className = 'vrroom-exhibit-scrub';
        input.dataset.region = 'vrroom-exhibit-simparam';
        // Its label shows the value too: read out, the name alone, and the value in words (aria-valuetext).
        input.setAttribute('aria-label', p.title);
        input.dataset.index = String(i);
        input.min = String(p.min);
        input.max = String(p.max);
        input.step = String(p.step || 'any');
        label.append(name, input);
        setTip(input, p.tip || '', `vrroom-exhibit-tip-param-${i}`);
        if (p.tip) {
            name.dataset.tip = p.tip;
        }
        return label;
    };

    /**
     * The panel's simulation: a slider per parameter within the package's limits (keyboard-operable, its value said when
     * set), or why there is none ("needs the simulation module X").
     *
     * @param {Object} x The exhibit.
     */
    const showSim = (x) => {
        const box = q('sim');
        const sim = x.ex.sim;
        box.classList.toggle('d-none', !sim);
        const clearTimeActions = () => {
            const list = q('simlist');
            delete list.dataset.exhibit;
            q('time').querySelectorAll('[data-action="vrroom-exhibit-simaction"]').forEach((b) => b.remove());
        };
        if (!sim) {
            // Another exhibit's play-row actions (the orrery's "Now") go with it.
            clearTimeActions();
            return;
        }
        const note = q('simnote');
        const list = q('simlist');
        if (x.simfail || !sim.available) {
            note.classList.remove('d-none');
            getString('exhibitsimneeds', 'vrroomruntime_builtin', sim.module).then((text) => {
                note.textContent = text;
                return null;
            }).catch((e) => Log.debug(e));
            clearTimeActions();
            list.replaceChildren();
            return;
        }
        note.classList.add('d-none');
        const values = x.record.sim ? x.record.sim.values : sim.params.map((p) => p.default);
        arrangePanel(q, bySim(x));
        // Built again when another exhibit opens.
        if (list.dataset.exhibit !== x.id) {
            list.dataset.exhibit = x.id;
            const sections = panelSections(sim.params, sim.actions);
            hideTip();
            simActions(sim);
            list.replaceChildren(...sections.map((section) => {
                const controls = section.params.map(({p, i}) => simControl(p, i)).concat(actionRow(section.actions));
                if (!section.id) {
                    const group = document.createElement('div');
                    group.append(...controls);
                    return group;
                }
                // A section: its heading, a button that folds it away or opens it out, and its controls.
                const key = `${sim.module}:${section.id}`;
                const shut = folded.has(key);
                const part = document.createElement('section');
                part.className = 'vrroom-exhibit-section';
                const head = document.createElement('h3');
                head.className = 'vrroom-exhibit-sectionhead';
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'vrroom-exhibit-sectionbutton';
                button.dataset.action = 'vrroom-exhibit-section';
                button.dataset.key = key;
                button.setAttribute('aria-expanded', shut ? 'false' : 'true');
                const body = document.createElement('div');
                body.className = 'vrroom-exhibit-sectionbody';
                body.id = `vrroom-exhibit-section-${section.id}`;
                body.hidden = shut;
                button.setAttribute('aria-controls', body.id);
                const words = document.createElement('span');
                words.textContent = (strings.sections && strings.sections[section.id]) || section.id;
                const chevron = iconFor(document, 'chevron');
                chevron.classList.add('vrroom-exhibit-chevron');
                button.append(iconFor(document, SECTION_ICONS[section.id]), words, chevron);
                head.append(button);
                body.append(...controls);
                part.append(head, body);
                return part;
            }));
            fitRows(list);
        }
        // What does nothing as it is set now is not offered; its value is kept.
        const some = counting(x, 'offers');
        sim.params.forEach((p, i) => {
            if (some && !p.local) {
                const control = list.querySelector(`div[role="group"][data-index="${i}"], input[data-index="${i}"]`);
                const row = control && control.tagName === 'INPUT' ? control.parentNode : control;
                if (row) {
                    row.classList.toggle('d-none', !some.includes(p.id));
                }
                if (!some.includes(p.id)) {
                    return;
                }
            }
            if (Array.isArray(p.choices) && p.choices.length) {
                const group = list.querySelector(`div[role="group"][data-index="${i}"]`);
                // Its name, and what is chosen (the buttons' words may be cut short in a narrow panel).
                const chosen = p.choices.find((c) => c.value === values[i]);
                group.querySelector('.vrroom-exhibit-nametext').textContent = chosen ? `${p.title}: ${chosen.title}` : p.title;
                // Shown only while another parameter has one of the values it applies to (registry.php: when).
                const when = p.when && Array.isArray(p.when.values) ? sim.params.findIndex((o) => o.id === p.when.id) : -1;
                group.classList.toggle('d-none', when >= 0 && !p.when.values.includes(values[when]));
                // A choice only a screen can show (registry.php screenonly: the diagram view) is greyed out in a headset.
                const off = !!p.screenonly && typeof env.isXr === 'function' && env.isXr();
                group.classList.toggle('opacity-50', off);
                group.querySelectorAll('button').forEach((button) => {
                    const on = Number(button.dataset.value) === values[i];
                    button.setAttribute('aria-pressed', on ? 'true' : 'false');
                    button.classList.toggle('active', on);
                    if (off) {
                        button.setAttribute('aria-disabled', 'true');
                    } else {
                        button.removeAttribute('aria-disabled');
                    }
                });
                return;
            }
            const input = list.querySelector(`input[data-index="${i}"]`);
            // While it is dragged it shows what is dragged; otherwise what the simulation shows now (simShown()).
            const value = document.activeElement !== input && x.simshown ? x.simshown[i] : values[i];
            input.previousElementSibling.querySelector('.vrroom-exhibit-nametext').textContent =
                `${p.title}: ${shownValue(p, value)}`;
            input.setAttribute('aria-valuetext', saidValue(p, value));
            if (document.activeElement !== input) {
                input.value = String(value);
            }
        });
    };

    /**
     * The panel's layers: one checkbox each.
     *
     * @param {Object} x The exhibit.
     */
    const showLayers = (x) => {
        const layers = x.ex.layers || [];
        q('layers').classList.toggle('d-none', !layers.length || !offers(x, 'layers'));
        const list = q('layerlist');
        if (list.dataset.exhibit !== x.id) {
            list.dataset.exhibit = x.id;
            list.replaceChildren(...layers.map((l, i) => {
                const label = document.createElement('label');
                label.className = 'vrroom-exhibit-layer';
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.dataset.action = 'vrroom-exhibit-layer';
                box.dataset.index = String(i);
                label.append(box, document.createTextNode(` ${l.title || l.id}`));
                return label;
            }));
        }
        list.querySelectorAll('input').forEach((box) => {
            box.checked = hasBit(x.record.layers, Number(box.dataset.index));
        });
    };

    /**
     * The panel's list of parts (choosing one shows its card: the keyboard's way to point at a part).
     *
     * @param {Object} x The exhibit.
     */
    const showParts = (x) => {
        const parts = q('parts');
        q('partsbox').classList.toggle('d-none', !x.parts.length || !offers(x, 'parts'));
        if (parts.dataset.exhibit === x.id) {
            return;
        }
        parts.dataset.exhibit = x.id;
        const first = document.createElement('option');
        first.value = '';
        first.textContent = strings.choose || '';
        parts.replaceChildren(first, ...x.parts.map((p, i) => {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = p.title || p.node;
            return o;
        }));
    };

    /**
     * Fold a section of a simulation's controls away or open it out, and keep it so between visits.
     *
     * @param {HTMLElement} target The section's button.
     */
    const toggleSection = (target) => {
        const key = target.dataset.key;
        const fold = target.getAttribute('aria-expanded') === 'true';
        target.setAttribute('aria-expanded', fold ? 'false' : 'true');
        const body = document.getElementById(target.getAttribute('aria-controls'));
        if (body) {
            body.hidden = fold;
            fitRows(body);
        }
        hideTip();
        if (fold) {
            folded.add(key);
        } else {
            folded.delete(key);
        }
        try {
            window.localStorage.setItem('vrroom-exhibit-folded', JSON.stringify([...folded]));
        } catch (e) {
            Log.debug(e);
        }
    };

    /**
     * Go to a marked moment, which counts as reached. A phenomenon stops there, to be looked at.
     *
     * @param {Object} x The exhibit.
     * @param {Object} marker One of its time.markers.
     */
    const goMoment = (x, marker) => {
        const index = x.ex.time.markers.indexOf(marker);
        if (bySim(x)) {
            if (!x.sim || !x.record.sim) {
                return;
            }
            const t = Math.round(clockAt(x.record, x.ex.time.loop, Date.now()) * 1000) / 1000;
            const values = x.record.sim.values;
            const acc = x.sim.module.at(marker.id, simAcc(x, x.record.sim, t), values);
            if (!acc) {
                return;
            }
            // Where its moments are seen inside only, it is opened for them, unless one has shut it oneself.
            const {cut} = x.ex;
            const inside = cut && cut.moments && offers(x, 'cut') && x.record.plane === null && !x.shut
                ? {plane: (cut.planes[0].min + cut.planes[0].max) / 2} : {};
            change(x, {...inside, phase: t, rate: 0, marker: index,
                sim: {s: t, acc: acc.map((v) => Math.round(v * SIM_ROUND) / SIM_ROUND), values: values}});
        } else {
            change(x, {phase: marker.t, marker: index});
        }
        once(eventId(x.id, 'marker', marker.id));
    };

    /**
     * The panel's buttons, by their data-action: each is given the open exhibit and the button.
     */
    const ACTIONS = {
        // A simulation's choice (shown as buttons): applied and said at once (not one greyed out in a headset).
        'vrroom-exhibit-simchoice': (x, target) => {
            if (target.getAttribute('aria-disabled') !== 'true') {
                changeSim(x, Number(target.dataset.index), Number(target.dataset.value), true);
                showSim(x);
            }
        },
        // A simulation's action (the orrery's "Next lunar eclipse"): done, shown and sent at once.
        'vrroom-exhibit-simaction': (x, target) => {
            actSim(x, target.dataset.id);
            showSim(x);
        },
        // A readout's line in the panel: read, as a click on its gauge.
        'vrroom-exhibit-readout': (x, target) => readReadout(x, target.dataset.readout),
        'vrroom-exhibit-close': () => {
            closePanel();
            canvas.focus({preventScroll: true});
        },
        'vrroom-exhibit-play': (x) => {
            const playing = x.record.rate !== 0;
            change(x, {rate: playing ? 0 : (x.record.speed || 1)});
            const t = clockAt(x.record, x.ex.time.loop, Date.now());
            const at = momentOf(x, t);
            if (at) {
                say(playing ? 'exhibitpausedat' : 'exhibitplayingat', at);
            } else {
                say(playing ? 'exhibitpaused' : 'exhibitplaying');
            }
        },
        'vrroom-exhibit-marker': (x, target) => {
            const marker = (x.ex.time.markers || [])[Number(target.dataset.index)];
            if (marker) {
                goMoment(x, marker);
                say('exhibitjumped', marker.title || marker.id);
            }
        },
        'vrroom-exhibit-inside': (x) => {
            if (x.ex.inside && offers(x, 'inside') && typeof env.goInside === 'function') {
                closePanel();
                env.goInside(x);
            }
        },
        'vrroom-exhibit-cardclose': (x) => {
            q('card').classList.add('d-none');
            change(x, {highlight: -1});
        },
        'vrroom-exhibit-collapse': () => foldPanel(!panel.classList.contains('vrroom-exhibit-collapsed')),
        'vrroom-exhibit-section': (x, target) => toggleSection(target),
        // The "?" by its title: how the exhibit is simplified, and what it leaves out.
        'vrroom-exhibit-about': (x, target) => {
            const on = target.getAttribute('aria-expanded') !== 'true';
            target.setAttribute('aria-expanded', on ? 'true' : 'false');
            q('about').classList.toggle('d-none', !on);
            q('about').scrollTop = 0;
        },
    };

    // The panel's controls.
    const onPanelClick = (e) => {
        const target = e.target.closest('[data-action]');
        const x = open;
        const action = target && Object.prototype.hasOwnProperty.call(ACTIONS, target.dataset.action)
            ? ACTIONS[target.dataset.action] : null;
        if (action && x) {
            action(x, target);
        }
    };
    /**
     * The panel's fields, by what changed: each changes the exhibit (and says so to screen readers).
     */
    const CHANGES = {
        speed: (x, t) => {
            // A step plays at its speed; Stopped pauses (Play goes on at the last moving speed). The moment shown now is
            // kept (change()).
            const steps = speedSteps(x.ex.time.speeds);
            const next = speedChange(steps, Number(t.value), x.record.speed || 1);
            change(x, next);
            t.dataset.rate = String(next.rate);
            showSpeed(x.ex.time.speeds, next.rate);
        },
        scrub: (x, t) => change(x, {phase: Number(t.value) || 0, marker: -1}),
        layer: (x, t) => {
            change(x, {layers: withBit(x.record.layers, Number(t.dataset.index), t.checked)});
            const layer = (x.ex.layers || [])[Number(t.dataset.index)];
            say(t.checked ? 'exhibitlayershown' : 'exhibitlayerhidden', layer ? (layer.title || layer.id) : '');
        },
        parts: (x, t) => {
            if (t.value !== '') {
                readPart(x, Number(t.value));
            }
        },
        cuton: (x, t) => {
            const range = x.ex.cut.planes[0];
            x.shut = !t.checked;
            change(x, {plane: t.checked ? (range.min + range.max) / 2 : null});
            say(t.checked ? 'exhibitcutopen' : 'exhibitcutclosed', '50%');
        },
        cutat: (x, t) => {
            const range = x.ex.cut.planes[0];
            change(x, {plane: Math.round((range.min + Number(t.value) * (range.max - range.min)) * 1000) / 1000});
        },
        xray: (x, t) => {
            const index = Number(t.dataset.index);
            change(x, {xray: withBit(x.record.xray || 0, index, t.checked)});
            const layer = (x.ex.layers || [])[index];
            say(t.checked ? 'exhibitxrayon' : 'exhibitxrayoff', layer ? (layer.title || layer.id) : '');
        },
        explode: (x, t) => {
            change(x, {explode: Math.round(Number(t.value) * 1000) / 1000});
            say('exhibitexploded', String(Math.round(Number(t.value) * 100)));
        },
        follow: (x, t) => {
            x.following = t.checked;
            if (x.following && x.latest) {
                take(x, x.latest);
            }
        },
    };
    // A slider that asked for more than the machine lets it have goes back to what there is.
    const keepSlider = (input) => {
        const got = open.record.sim ? open.record.sim.values[Number(input.dataset.index)] : undefined;
        if (input.type === 'range' && Number.isFinite(got) && Math.abs(got - Number(input.value)) > 1e-6) {
            input.value = String(got);
        }
    };
    const onPanelChange = (e) => {
        const t = e.target;
        if (open && t.dataset.region === 'vrroom-exhibit-simparam') {
            // Let go, it rests where the handle of the same parameter rests.
            const index = Number(t.dataset.index);
            const handle = open.machine && open.machine.handles.find((h) => h.index === index);
            const now = open.record.sim ? open.record.sim.values[index] : Number(t.value);
            const from = open.slidfrom && open.slidfrom.index === index ? open.slidfrom.value : now;
            open.slidfrom = null;
            changeSim(open, index, handle ? slid(handle, Number(t.value), from) : Number(t.value), true);
            keepSlider(t);
            return;
        }
        const name = (t.dataset.region || t.dataset.action || '').replace(/^vrroom-exhibit-/, '');
        if (open && CHANGES[name]) {
            CHANGES[name](open, t);
        }
    };
    /**
     * The keys of an open panel: Escape closes it; Page up and down, Home and End take its slider a big step or to an end.
     *
     * @param {KeyboardEvent} e
     * @returns {boolean} Whether it was one of them.
     */
    const panelKey = (e) => {
        const t = e.target;
        if (e.key === 'Escape') {
            if (e.defaultPrevented || !panel || (t !== canvas && !panel.contains(t))) {
                return false;
            }
            // Back to the room, before the same exhibit (the room keeps the keyboard: keycapture.js).
            e.preventDefault();
            closePanel();
            canvas.focus({preventScroll: true});
            return true;
        }
        const slider = t && t.dataset && t.dataset.region === 'vrroom-exhibit-simparam';
        const to = slider ? bigStep(open.ex.sim.params[Number(t.dataset.index)], Number(t.value), e.key) : null;
        if (to === null) {
            return false;
        }
        e.preventDefault();
        t.value = String(to);
        onPanelChange({target: t});
        return true;
    };
    // [ and ] move the cut while the controls are open (keyboard users).
    const onKey = (e) => {
        if (open && !e.ctrlKey && !e.altKey && !e.metaKey && panelKey(e)) {
            return;
        }
        if (!open || e.ctrlKey || e.altKey || e.metaKey || !['BracketLeft', 'BracketRight'].includes(e.code)) {
            return;
        }
        if (e.target.closest && e.target.closest('input[type="text"], textarea, select')) {
            return;
        }
        e.preventDefault();
        moveCut(open, e.code === 'BracketRight' ? 0.05 : -0.05);
    };
    // A simulation's slider shows its effect while it is dragged (sent at most every SIM_SEND_EVERY ms).
    const onPanelInput = (e) => {
        if (open && open.ex.time && e.target.dataset.region === 'vrroom-exhibit-speed') {
            showSpeed(open.ex.time.speeds, speedSteps(open.ex.time.speeds)[Math.round(Number(e.target.value))]);
            return;
        }
        if (open && e.target.dataset.region === 'vrroom-exhibit-simparam') {
            const index = Number(e.target.dataset.index);
            if (open.record.sim && !(open.slidfrom && open.slidfrom.index === index)) {
                open.slidfrom = {index: index, value: open.record.sim.values[index]};
            }
            changeSim(open, index, Number(e.target.value), false);
            keepSlider(e.target);
            showSim(open);
        }
    };
    // The panel is the page's, and stays when the room stops (the list view, then the room again): what is given to
    // it here goes in dispose().
    let bodycue = null;
    let bodysize = null;
    if (panel) {
        panel.addEventListener('click', onPanelClick);
        panel.addEventListener('change', onPanelChange);
        panel.addEventListener('input', onPanelInput);
        root.addEventListener('keydown', onKey);
        // The controls that scroll in a short view say there is more (a fade and a chevron at the cut edge).
        if (q('body')) {
            bodycue = attachScrollCue(q('body'));
            // A panel that changes width (the window turned, a phone's bar shown) fits its rows of buttons again.
            if (typeof ResizeObserver === 'function') {
                bodysize = new ResizeObserver(() => fitRows(q('body')));
                bodysize.observe(q('body'));
            }
        }
    }

    /**
     * The moment a time is at: the latest marker at or before it, else the time in seconds. A phenomenon's is named only while
     * it is so: at it and just after, or, where it begins a stage, until the next one.
     *
     * @param {Object} x The exhibit.
     * @param {number} t Seconds.
     * @returns {string}
     */
    const momentOf = (x, t) => {
        if (bySim(x)) {
            const stages = x.ex.time.markers.filter((m) => m.stage).map((m) => m.id);
            const id = x.sim && x.record.sim ? x.sim.module.now(simAcc(x, x.record.sim, t), x.record.sim.values,
                {speed: x.record.rate || x.record.speed || 1, stages: stages}) : '';
            const at = x.ex.time.markers.find((m) => m.id === id);
            return at ? (at.title || at.id) : '';
        }
        const markers = (x.ex.time && x.ex.time.markers) || [];
        const before = markers.filter((m) => m.t <= t + 1e-6).sort((a, b) => b.t - a.t)[0];
        return before ? (before.title || before.id) : `${Math.round(t * 10) / 10} s`;
    };

    /**
     * Announce a state change to screen readers.
     *
     * @param {string} key String key.
     * @param {string} a Its value.
     */
    const say = (key, a) => {
        if (typeof env.announce === 'function') {
            getString(key, 'vrroomruntime_builtin', a).then(env.announce).catch((e) => Log.debug(e));
        }
    };

    /**
     * Show a received record (already allowed and newest).
     *
     * @param {Object} x The exhibit.
     * @param {Object} rec {n, from, t: [phase, rate, t0 local], l, h, m}
     */
    const take = (x, rec) => {
        const rate = capped(x, rec.t[1]);
        x.record = {n: rec.n, from: rec.from, phase: rec.t[0], rate: rate, t0: rec.t[2],
            speed: rate !== 0 ? rate : (x.record.speed || 1), layers: rec.l, highlight: rec.h,
            marker: rec.m, plane: rec.p === undefined ? null : rec.p, explode: rec.a || 0, xray: rec.x || 0,
            sim: simOf(x, rec.v) || x.record.sim};
        stirred(x, false, 0);
        apply(x);
    };

    /**
     * A record's simulation from its v: [start, accumulators…, values…], when it fits the exhibit's module.
     *
     * @param {Object} x The exhibit.
     * @param {number[]|undefined} v The record's v.
     * @returns {Object|null} {s, acc, values}
     */
    const simOf = (x, v) => simFromRecord(x.ex.sim && x.ex.sim.available ? x.ex.sim.params : null, v,
        x.record && x.record.sim ? x.record.sim.values : null, x.sim ? x.sim.module.ACCUMULATORS : undefined);

    // Records from the live room.
    const heads = new Map();
    // Others' walk goals: peerid → {x, z, at (ms, when it came)}; the own: {x, z, at, exhibit} or null.
    const goals = new Map();
    let mygoal = null;
    const unsubscribe = [];
    if (env.live && typeof env.live.on === 'function') {
        unsubscribe.push(env.live.on('pose', ({peerid, pose}) => {
            if (pose && Array.isArray(pose.h)) {
                heads.set(peerid, pose.h);
            }
        }));
        unsubscribe.push(env.live.on('peerleft', ({peerid}) => {
            heads.delete(peerid);
            goals.delete(peerid);
            forget(peerid);
        }));
        unsubscribe.push(env.live.on('peerstate', ({peerid, state}) => {
            (state && Array.isArray(state.ex) ? state.ex : []).forEach((r) => receive(peerid, r));
            const wg = state && state.wg;
            const before = goals.get(peerid);
            if (wg) {
                if (!before || before.x !== wg.x || before.z !== wg.z) {
                    goals.set(peerid, {x: wg.x, z: wg.z, at: Date.now()});
                    clash(peerid, wg);
                }
            } else {
                goals.delete(peerid);
            }
        }));
    }

    /**
     * A record from someone else: kept when they may present and it is the newest; shown when following.
     *
     * @param {string} peerid The sender.
     * @param {Object} r The record.
     */
    const receive = (peerid, r) => {
        const x = exhibits.get(r.i);
        if (!x) {
            // The newest of each exhibit, and of the exhibits the last ones named.
            const key = `${peerid}|${r.i}`;
            pending.delete(key);
            pending.set(key, {peerid: peerid, r: r});
            const theirs = Array.from(pending.keys()).filter((k) => pending.get(k).peerid === peerid);
            theirs.slice(0, -WAITING).forEach((k) => pending.delete(k));
            return;
        }
        const head = heads.get(peerid);
        const feet = head ? [head[0], head[1] - 1.6, head[2]] : null;
        const live = env.live;
        const presents = typeof live.canPresent === 'function' && live.canPresent(peerid);
        const allowed = presents
            || (typeof env.presentersAtExhibit === 'function' && env.presentersAtExhibit() && atExhibit(x, feet));
        if (!allowed || (!presents && r.n > Math.max(HONEST, x.seen + AHEAD))) {
            return;
        }
        const rec = {n: r.n, from: peerid, t: [r.t[0], r.t[1], typeof live.localTime === 'function'
            ? live.localTime(peerid, r.t[2]) : r.t[2]], l: r.l, h: r.h, m: r.m, p: r.p, a: r.a, x: r.x, v: r.v};
        x.seen = Math.max(x.seen, r.n);
        if (!newer(rec, x.latest)) {
            return;
        }
        x.latest = rec;
        if (x.following && newer(rec, x.record)) {
            take(x, rec);
        }
    };
    // Records that came before their exhibit had loaded.
    const pending = new Map();
    const forget = (peerid) => pending.forEach((entry, key) => entry.peerid === peerid && pending.delete(key));

    /**
     * A headset button's action (exhibitxr.js), as the panel's controls do it.
     *
     * @param {Object} x The exhibit.
     * @param {string} action play, slower, faster, prev, next, layers, xray, cut, cutless, cutmore, apartless, apartmore.
     */
    const act = (x, action) => {
        if (action === 'inside') {
            if (x.ex.inside && offers(x, 'inside') && typeof env.goInside === 'function') {
                env.goInside(x);
            }
            return;
        }
        if (!(TIMEACTIONS.includes(action) ? actTime(x, action) : actLook(x, action))) {
            Log.debug(`Unknown exhibit action ${action}`);
        }
    };

    /** The headset strip's time actions. */
    const TIMEACTIONS = ['play', 'slower', 'faster', 'prev', 'next'];

    /**
     * A time action: play or pause, slower, faster, the moment before or after.
     *
     * @param {Object} x The exhibit.
     * @param {string} action The action.
     * @returns {boolean} Whether it was one.
     */
    const actTime = (x, action) => {
        const r = x.record;
        const time = x.ex.time;
        if (!time) {
            return true;
        }
        if (action === 'play') {
            change(x, {rate: r.rate !== 0 ? 0 : (r.speed || 1)});
            return true;
        }
        if (action === 'slower' || action === 'faster') {
            const speeds = time.speeds;
            const at = Math.max(0, speeds.indexOf(r.speed || 1));
            const speed = speeds[Math.min(speeds.length - 1, Math.max(0, at + (action === 'faster' ? 1 : -1)))];
            change(x, r.rate !== 0 ? {speed: speed, rate: speed} : {speed: speed});
            return true;
        }
        const {markers, t, near} = momentsNow(x);
        const found = action === 'next' ? markers.find((m) => m.t > t + near[0]) || markers[0]
            : markers.slice().reverse().find((m) => m.t < t - near[1]) || markers[markers.length - 1];
        if (found) {
            goMoment(x, time.markers.find((m) => m.id === found.id));
        }
        return true;
    };

    /**
     * An exhibit's marked moments in their order, and where it is among them: seconds of its clip, or shares of a phenomenon's
     * cycle.
     *
     * @param {Object} x The exhibit.
     * @returns {Object} {markers: [{id, t}], t, near: how close to the next one and the one before counts as at it}
     */
    const momentsNow = (x) => {
        const r = x.record;
        const now = clockAt(r, x.ex.time.loop, Date.now());
        const all = x.ex.time.markers || [];
        const sorted = (list) => list.filter((m) => Number.isFinite(m.t)).sort((a, b) => a.t - b.t);
        if (!bySim(x)) {
            return {markers: sorted(all.slice()), t: now, near: [0.01, 0.05]};
        }
        const when = x.sim && r.sim ? x.sim.module.moments(r.sim.values) : {};
        return {markers: sorted(all.map((m) => ({id: m.id, t: when[m.id]}))),
            t: x.sim && r.sim ? simAcc(x, r.sim, now)[0] % 1 : 0, near: [0.001, 0.001]};
    };

    /**
     * A look action: the first layer, see-through, the cut, apart.
     *
     * @param {Object} x The exhibit.
     * @param {string} action The action.
     * @returns {boolean} Whether it was one.
     */
    const actLook = (x, action) => {
        const r = x.record;
        const firstxray = (x.ex.layers || []).findIndex((l) => l.xray);
        const range = x.ex.cut ? x.ex.cut.planes[0] : null;
        const looks = {
            layers: () => change(x, {layers: withBit(r.layers, 0, !hasBit(r.layers, 0))}),
            xray: () => firstxray >= 0 && change(x, {xray: withBit(r.xray || 0, firstxray, !hasBit(r.xray || 0, firstxray))}),
            cut: () => {
                x.shut = r.plane !== null;
                change(x, {plane: r.plane === null && range ? (range.min + range.max) / 2 : null});
            },
            cutless: () => moveCut(x, -0.1),
            cutmore: () => moveCut(x, 0.1),
            apartless: () => change(x, {explode: Math.max(0, (r.explode || 0) - 0.25)}),
            apartmore: () => change(x, {explode: Math.min(1, (r.explode || 0) + 0.25)}),
        };
        if (!looks[action]) {
            return false;
        }
        looks[action]();
        return true;
    };

    /**
     * An exhibit's standing places in the room: those of exhibitplaces.js placesFor() that the room's own model leaves
     * free (rays straight down round each place meet nothing above the floor), each marked on the floor (amber; the
     * presenter's blue). The viewing ring of the scene builder gives way to them.
     *
     * @param {Object} x The exhibit.
     * @param {Object} record The scene builder's record.
     * @returns {Object[]} [{x, y, z, yaw, row}] in the room
     */
    const buildPlaces = (x, record) => {
        const size = x.ex.size || [1, 1, 1];
        const mounted = record.mount ? record.mount.position.y : 0;
        const side = x.gauges && x.gauges.meshes.length ? x.gauges.side : 0;
        // All of a phenomenon is to be seen beside its panel.
        const front = Math.max(record.viewDistance || 1.7, bySim(x) ? size[0] / 2 / BESIDE + size[2] / 2 : 0);
        const local = placesFor(size, mounted, front, side);
        const room = typeof env.room === 'function' ? env.room() : null;
        x.group.updateMatrixWorld(true);
        const base = x.group.getWorldPosition(new THREE.Vector3());
        const turn = new THREE.Euler().setFromQuaternion(x.group.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
        const ray = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        const clear = (p) => !room || [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]].every(([dx, dz]) => {
            const top = x.group.localToWorld(new THREE.Vector3(p.x + dx, 2.0, p.z + dz));
            ray.set(top, down);
            ray.far = Math.max(0, top.y - base.y - 0.08);
            return ray.intersectObject(room, true).length === 0;
        });
        const places = [];
        x.marks = [];
        // The faint mark shown when the places are not: the front place most in front of it.
        const beacon = local.front.slice().sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
        [...local.front, ...local.back, local.presenter].filter(clear).forEach((p) => {
            const at = x.group.localToWorld(new THREE.Vector3(p.x, 0, p.z));
            const mark = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 32), new THREE.MeshBasicMaterial({
                color: p.row === 'presenter' ? 0x4aa3ff : 0xffc107, transparent: true, opacity: 0.45, depthWrite: false,
                side: THREE.DoubleSide}));
            mark.rotation.x = -Math.PI / 2;
            mark.position.set(p.x, 0.02, p.z);
            mark.renderOrder = 1;
            mark.raycast = () => null;
            mark.name = `vrroom-exhibit-place-${p.row}`;
            mark.visible = false;
            x.group.add(mark);
            const place = {x: at.x, y: base.y, z: at.z, yaw: p.yaw + turn, row: p.row};
            places.push(place);
            x.marks.push({mesh: mark, place: place, beacon: p === beacon});
        });
        const ring = x.group.getObjectByName('vrroom-exhibit-ring');
        if (ring && places.length) {
            ring.visible = false;
        }
        return places;
    };

    /**
     * An exhibit's standing places on the floor, only when they help: while its panel is open for this person, the
     * pointer is on it, or this person is walking to it. Otherwise one faint mark in front of it, so it still reads as
     * something to walk up to. A place someone else stands on (or walks to) has no mark.
     *
     * @param {Object} x The exhibit.
     */
    const showMarks = (x) => {
        const shown = open === x || pointed === x || (mygoal && mygoal.exhibit === x);
        (x.marks || []).forEach((m) => {
            const visible = (shown || m.beacon) && !taken(m.place) && x.group.visible;
            m.mesh.visible = visible;
            m.mesh.material.opacity = shown ? 0.45 : 0.18;
        });
    };

    /**
     * Whether someone else stands on a place (another person's feet within PLACE_TAKEN of it).
     *
     * @param {Object} p The place.
     * @returns {boolean}
     */
    const taken = (p) => (typeof env.people === 'function' ? env.people() : [])
        .some((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < PLACE_TAKEN)
        || Array.from(goals.values()).some((g) => Date.now() - g.at < GOAL_MS && Math.hypot(g.x - p.x, g.z - p.z) < PLACE_TAKEN);

    /**
     * Set or clear the own walk goal, and tell the others (live "goal1"): a place someone walks to counts as taken.
     *
     * @param {Object|null} goal {x, z, exhibit} or null.
     */
    const setGoal = (goal) => {
        mygoal = goal ? Object.assign({at: Date.now()}, goal) : null;
        if (env.live && typeof env.live.setWalkGoal === 'function') {
            env.live.setWalkGoal(goal ? {x: goal.x, z: goal.z} : null);
        }
    };

    /**
     * Another person's walk goal arrived: when it is the place one is walking to, the one with the lower peer id keeps
     * it (every browser applies the same rule) and the other chooses again at once.
     *
     * @param {string} peerid The other person.
     * @param {Object} goal {x, z}
     */
    const clash = (peerid, goal) => {
        const self = env.live && typeof env.live.selfId === 'function' ? env.live.selfId() : '';
        if (!mygoal || !self || Date.now() - mygoal.at >= GOAL_MS || Math.hypot(goal.x - mygoal.x, goal.z - mygoal.z)
                >= PLACE_TAKEN || !(peerid < self)) {
            return;
        }
        const exhibit = mygoal.exhibit;
        setGoal(null);
        stepUp(exhibit);
    };

    /**
     * Without places (no room): walk to the exhibit's viewing spot of before, unless near it already.
     *
     * @param {Object} x The exhibit.
     * @param {number[]} feet [x, y, z].
     */
    const approachSpot = (x, feet) => {
        if (!x.standAt || typeof env.approach !== 'function') {
            return;
        }
        const stand = x.group.localToWorld(x.standAt.clone());
        if (Math.hypot(feet[0] - stand.x, feet[2] - stand.z) > STEP_UP) {
            env.approach(viewOf(x));
        }
    };

    /**
     * Whether someone standing on one of an exhibit's places already stays there: anyone does, and a presenter too
     * unless it is not the presenter's place and that one is free.
     *
     * @param {Object} x The exhibit.
     * @param {number[]} feet [x, y, z].
     * @param {boolean} presenter Whether this person presents.
     * @returns {boolean}
     */
    const staysOnPlace = (x, feet, presenter) => {
        const on = x.places.find((p) => Math.hypot(p.x - feet[0], p.z - feet[2]) < ON_PLACE);
        return !!on && (!presenter || on.row === 'presenter' || !x.places.some((p) => p.row === 'presenter' && !taken(p)));
    };

    /**
     * How much of the view's width the open panel covers, from its left edge.
     *
     * @returns {number} 0 where it is closed, or (a phone) leaves no room beside it.
     */
    const covered = () => {
        if (!open || !panel || panel.classList.contains('d-none') || panel.classList.contains('vrroom-exhibit-collapsed')) {
            return 0;
        }
        const [view, over] = [canvas.getBoundingClientRect(), panel.getBoundingClientRect()];
        const share = (over.right - view.left) / (view.width || 1);
        return share > 0 && share < 0.55 ? share : 0;
    };

    /**
     * How far beside an exhibit one looks so that it stands in the part of the view the panel leaves free.
     *
     * @param {Object} x The exhibit.
     * @returns {number} In parts of the distance.
     */
    const shiftOf = (x) => (bySim(x) && open === x
        ? Math.tan(camera.fov * Math.PI / 360) * camera.aspect * covered() : PANEL_SHIFT);

    /**
     * A point beside another one, to its left as seen from a place.
     *
     * @param {number[]} look [x, y, z]
     * @param {Object} from {x, z}
     * @param {number} shift How far, in parts of the distance.
     * @returns {number[]}
     */
    const asideOf = (look, from, shift) => {
        const [fx, fz] = [look[0] - from.x, look[2] - from.z];
        return [look[0] + fz * shift, look[1], look[2] - fx * shift];
    };

    /**
     * Whether all of an exhibit is seen beside the open panel.
     *
     * @param {Object} x The exhibit.
     * @returns {boolean}
     */
    const isInView = (x) => {
        const [w, h, d] = x.ex.size || [1, 1, 1];
        const mount = x.model.parent ? x.model.parent.position.y : 0;
        const left = covered() * 2 - 1;
        camera.updateMatrixWorld();
        return [-w / 2, w / 2].every((px) => [mount, mount + h].every((py) => [-d / 2, d / 2].every((pz) => {
            const p = x.group.localToWorld(new THREE.Vector3(px, py, pz)).project(camera);
            return p.z < 1 && p.x >= left && p.x <= 1 && Math.abs(p.y) <= 1;
        })));
    };

    /**
     * Whether somebody presents an exhibit from the presenter's place: they face the group, not the exhibit.
     *
     * @param {Object} x The exhibit.
     * @param {boolean} presenter Whether this person presents.
     * @returns {boolean}
     */
    const isPresented = (x, presenter) => presenter && x.places.some((p) => p.row === 'presenter');

    /**
     * Step up to an exhibit: walk to a place of its own, unless standing on one already (or near it with none free).
     * Its presenter's place for a person who presents; the back row for a level view; else the nearest free place in
     * front. Without places (no room), the walk to its viewing spot of before.
     *
     * @param {Object} x The exhibit.
     */
    const stepUp = (x) => { // eslint-disable-line complexity
        const feet = typeof env.position === 'function' ? env.position() : null;
        // (Its panel hides nothing in a headset: opening it there turns and moves nobody.)
        const isWorn = typeof env.isXr === 'function' && env.isXr();
        if (!feet || typeof env.walkTo !== 'function' || (isWorn && bySim(x))) {
            return;
        }
        if (!x.places.length) {
            approachSpot(x, feet);
            return;
        }
        const presenter = typeof env.isPresenter === 'function' && env.isPresenter();
        if (bySim(x) && !isPresented(x, presenter) && isInView(x)) {
            return;
        }
        if (staysOnPlace(x, feet, presenter)) {
            // There already: only turned, where the open panel would hide some of a phenomenon.
            if (bySim(x) && !isPresented(x, presenter)) {
                env.walkTo(feet, asideOf(viewOf(x).look, {x: feet[0], z: feet[2]}, shiftOf(x)), true);
            }
            return;
        }
        const place = choosePlace(x.places.filter((p) => !taken(p)), feet,
            {presenter: presenter, level: typeof env.isLevel === 'function' && env.isLevel()});
        if (!place) {
            return;
        }
        const view = viewOf(x);
        // Looking at the exhibit and its readout boards together (the middle of both, across and up and down).
        const boards = offers(x, 'readouts') ? x.gauges.meshes : [];
        if (boards.length) {
            const box = new THREE.Box3().setFromObject(x.model);
            boards.forEach((mesh) => box.expandByObject(mesh));
            const middle = box.getCenter(new THREE.Vector3());
            view.look = [middle.x, middle.y, middle.z];
        }
        if (!(typeof env.isXr === 'function' && env.isXr())) {
            // On a screen the exhibit's panel covers the left of the view: aim a little to its left so what one came
            // to see sits in the clear part (PANEL_SHIFT of the distance).
            view.look = asideOf(view.look, place, shiftOf(x));
        }
        setGoal({x: place.x, z: place.z, exhibit: x});
        if (place.row === 'presenter') {
            // Half turned to the group, at eye level.
            env.walkTo([place.x, place.y, place.z], [place.x - Math.sin(place.yaw) * 2, place.y + 1.6,
                place.z - Math.cos(place.yaw) * 2], false);
        } else {
            env.walkTo([place.x, place.y, place.z], view.look, true);
        }
    };

    /**
     * Where an exhibit is seen well, for the walker's walkToView(): its middle, its floor, the way it faces (its +z).
     *
     * @param {Object} x The exhibit.
     * @returns {Object} {look, floor, ground, front, strict, exclude}
     */
    const viewOf = (x) => {
        const base = new THREE.Vector3();
        x.group.getWorldPosition(base);
        const size = x.ex.size || [1, 1, 1];
        const mount = x.model.parent ? x.model.parent.position.y : 0;
        const front = new THREE.Vector3(0, 0, 1).applyQuaternion(x.group.getWorldQuaternion(new THREE.Quaternion()));
        // From its ring's distance (all of it in view), looked at up or down at the end (tilt); a walker whose view
        // stays level stands back until all of it (span) fits.
        const far = x.viewDistance || 1.7;
        return {look: [base.x, base.y + mount + size[1] / 2, base.z], floor: base.y, ground: [base.x, base.y, base.z],
            front: [front.x, front.z], strict: false, exclude: [x.group], ideal: far, min: Math.max(1.2, far - 0.3),
            max: far + 0.6, tilt: true, span: [base.y + mount, base.y + mount + size[1], size[2] / 2]};
    };

    /**
     * The exhibit an object belongs to (a part, a headset button), or null.
     *
     * @param {Object} object THREE.Object3D
     * @returns {Object|null}
     */
    const exhibitOf = (object) => {
        let found = null;
        exhibits.forEach((x) => {
            for (let o = object; o && !found; o = o.parent) {
                if (o === x.group) {
                    found = x;
                }
            }
        });
        return found;
    };

    // The hands on the machines' handles (handleholds.js).
    // What stands between a pointer and a handle.
    const between = new THREE.Raycaster();
    const isPart = (object, whole) => {
        for (let o = object; o; o = o.parent) {
            if (o === whole) {
                return true;
            }
        }
        return false;
    };
    const isSolid = (object) => {
        for (let o = object; o; o = o.parent) {
            if (!o.visible) {
                return false;
            }
        }
        return [].concat(object.material || []).some((m) => m.visible !== false && !m.transparent);
    };
    /**
     * Whether something one can't see through lies on a ray before a handle: the room, what stands in it, somebody, an exhibit
     * (the machine's own back, too).
     *
     * @param {Object} ray THREE.Ray
     * @param {number} distance How far the handle is (m).
     * @param {Object} grip The handle's object: no part of it is in its way.
     * @returns {boolean}
     */
    const standsBefore = (ray, distance, grip) => {
        between.ray.copy(ray);
        between.near = 0;
        between.far = distance;
        const things = Array.from(exhibits.values()).filter((x) => x.group.visible).map((x) => x.model)
            .concat(typeof env.obstacles === 'function' ? env.obstacles() : []);
        // (Somebody is met as their body, which is never drawn.)
        const bodies = typeof env.bodies === 'function' ? env.bodies() : [];
        return between.intersectObjects(bodies, false).length > 0
            || between.intersectObjects(things, true).some((hit) => !isPart(hit.object, grip) && isSolid(hit.object));
    };
    between.camera = camera;
    const holds = createHolds(THREE, {reach: HANDS_REACH, camera: camera,
        // And the room's own things that have a handle (worked.js).
        machines: () => Array.from(exhibits.values()).filter((x) => x.machine).map((x) => x.machine)
            .concat(typeof env.handles === 'function' ? env.handles() : []),
        click: (handle, holder) => (typeof env.notch === 'function' ? env.notch(holder) : undefined),
        blocked: (ray, distance, grip) => standsBefore(ray, distance, grip)});
    let gripped = false;
    // Where a mouse or finger took a handle: let go where it came down, it was a click, for a machine that knows what one means.
    const pressed = new Map();

    /**
     * The ray of a mouse or a finger through the picture.
     *
     * @param {PointerEvent} e
     * @param {number} [dx] So many pixels beside it.
     * @param {number} [dy]
     * @returns {Object} THREE.Ray
     */
    const rayOf = (e, dx = 0, dy = 0) => {
        const rect = canvas.getBoundingClientRect();
        raycaster.setFromCamera(new THREE.Vector2((e.clientX + dx - rect.left) / rect.width * 2 - 1,
            1 - (e.clientY + dy - rect.top) / rect.height * 2), camera);
        return raycaster.ray.clone();
    };
    // Round a finger: it is some 44 px wide, and hides the grip it is meant for.
    const besideFinger = (e) => (e.pointerType !== 'touch' ? [] : [FINGER / 2, FINGER].flatMap((r) =>
        Array.from({length: 8}, (_, i) => rayOf(e, r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)))));

    /**
     * The pointer moved: light the part under it up (a mouse, not while dragging).
     *
     * @param {PointerEvent} e The move.
     */
    const hover = (e) => {
        if (e.pointerType !== 'touch' && !e.buttons && holds) {
            const grips = holds.point('mouse', rayOf(e));
            if (grips) {
                canvas.style.cursor = 'grab';
                gripped = true;
                return;
            }
            if (gripped) {
                gripped = false;
                canvas.style.cursor = '';
            }
        }
        if (e.pointerType === 'touch' || e.buttons || !exhibits.size || Date.now() - hoverat < HOVER_EVERY) {
            return;
        }
        hoverat = Date.now();
        const rect = canvas.getBoundingClientRect();
        const hit = pick({x: (e.clientX - rect.left) / rect.width * 2 - 1, y: -((e.clientY - rect.top) / rect.height) * 2 + 1});
        // The exhibit under the pointer shows its standing places (showMarks()).
        pointed = hit ? hit.x : null;
        const part = hit && hit.index >= 0 && offers(hit.x, 'parts') ? hit.x.parts[hit.index] : null;
        if (part !== hovered) {
            const before = hovered;
            hovered = part;
            exhibits.forEach((x) => {
                if (x.parts.includes(before) || x.parts.includes(part)) {
                    apply(x);
                }
            });
            canvas.style.cursor = part ? 'help' : '';
        }
    };
    canvas.addEventListener('pointermove', hover);

    // Taking hold with a mouse or a finger. Heard before the canvas hears it (the element round it, on the way down), so a drag
    // on a handle never turns the view and its end is no click.
    const round = canvas.parentElement || canvas;
    const byhand = (e) => `p${e.pointerId}`;
    const onTake = (e) => {
        if (e.target !== canvas || (e.pointerType === 'mouse' && e.button !== 0)
                || !holds.take(byhand(e), rayOf(e), besideFinger(e))) {
            return;
        }
        pressed.set(byhand(e), {x: e.clientX, y: e.clientY});
        e.stopPropagation();
        e.preventDefault();
        // What any other press in the room does: a walk on its way ends (the view would move under the hand), the keyboard is
        // the room's, and the stage hears of it (open menus shut, the sound wakes).
        if (typeof env.stopWalk === 'function') {
            env.stopWalk();
        }
        canvas.focus({preventScroll: true});
        if (round !== canvas) {
            // (By what: a finger brings no line about the keyboard, keycapture.js.)
            round.dispatchEvent(Object.assign(new Event('pointerdown', {bubbles: true}), {pointerType: e.pointerType}));
        }
        canvas.style.cursor = 'grabbing';
        try {
            canvas.setPointerCapture(e.pointerId);
        } catch (error) {
            Log.debug(error);
        }
    };
    const onLead = (e) => {
        if (e.pointerType === 'mouse' && !e.buttons && holds.holding(byhand(e))) {
            // Let go where the page could not hear it.
            holds.drop(byhand(e));
            canvas.style.cursor = '';
            return;
        }
        if (holds.holding(byhand(e))) {
            const from = pressed.get(byhand(e));
            if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > (e.pointerType === 'touch' ? TAP_FINGER : TAP)) {
                pressed.delete(byhand(e));
            }
            e.stopPropagation();
            holds.move(byhand(e), rayOf(e));
        }
    };
    const onDrop = (e) => {
        if (holds.holding(byhand(e))) {
            e.stopPropagation();
            const machine = holds.drop(byhand(e));
            if (e.type === 'pointerup' && pressed.has(byhand(e)) && machine && typeof machine.tapped === 'function') {
                machine.tapped();
            }
            canvas.style.cursor = '';
        }
        pressed.delete(byhand(e));
    };
    const handlers = [['pointerdown', onTake], ['pointermove', onLead], ['pointerup', onDrop], ['pointercancel', onDrop],
        ['lostpointercapture', onDrop]];
    handlers.forEach(([type, handler]) => round.addEventListener(type, handler, true));

    // A follow view's glide on a screen: {id, from: [x, y, z], at: ms} (a headset fades instead, in the viewer).
    let glide = null;

    /**
     * What a simulation's module says of its follow view now.
     *
     * @param {Object} x The exhibit, its simulation loaded.
     * @returns {Object|null} viewpoint()'s, in the exhibit's frame
     */
    const viewpointNow = (x) => x.sim.run.viewpoint(simAcc(x, x.record.sim, clockAt(x.record, x.ex.time.loop, Date.now())),
        x.record.sim.values);

    /**
     * What a view is held on, in the world: a turning body's centre and turn (the pin), and what the view is held to.
     *
     * @param {Object} x The exhibit.
     * @param {Object} vp Its module's viewpoint().
     * @param {Function} world A point of the exhibit's frame → [x, y, z] in the world.
     * @returns {Object|null} {centre, turn, lock}
     */
    const worldBody = (x, vp, world) => {
        if (!vp.body || !Array.isArray(vp.body.centre) || !Array.isArray(vp.body.turn) || vp.body.turn.length !== 4) {
            return null;
        }
        const turn = new THREE.Quaternion();
        x.sim.parent.getWorldQuaternion(turn);
        turn.multiply(new THREE.Quaternion(...vp.body.turn.map(Number)).normalize());
        return {centre: world(vp.body.centre), turn: [turn.x, turn.y, turn.z, turn.w], lock: vp.body.lock === 1 ? 1 : 0};
    };

    /**
     * A module's viewpoint() in the world.
     *
     * @param {Object} x The exhibit.
     * @param {Object} vp What the module says.
     * @returns {Object} As carryNow()'s, its glide aside
     */
    const worldView = (x, vp) => {
        x.sim.parent.updateWorldMatrix(true, false);
        const world = (p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(x.sim.parent.matrixWorld).toArray();
        const up = vp.up ? new THREE.Vector3(vp.up[0], vp.up[1], vp.up[2]).transformDirection(x.sim.parent.matrixWorld).toArray()
            : null;
        // (On the ground of a small globe a head that moves would be inside it: a module may say where the eyes are then.)
        const worn = typeof env.isXr === 'function' && env.isXr() && vp.headset;
        return {position: world(worn || vp.position), look: vp.look ? world(vp.look) : null, up: up,
            anchor: vp.orbit && vp.anchor ? world(vp.anchor) : null, id: `${x.id}:${vp.kind || 0}`, body: worldBody(x, vp, world)};
    };

    /**
     * Where a simulation's follow view carries the visitor now (build sheet contract C3): the first exhibit whose module
     * offers viewpoint() and whose own (local) follow choice is not free flight.
     *
     * @returns {Object|null} {position: [x, y, z] (the eyes, world), look: [x, y, z] (world) or null, up: the view's up
     *     (world direction; screens only) or null, anchor: what is ridden round (world; a ride view once its glide is
     *     over) or null, body: {centre, turn: [x, y, z, w], lock} (world; a view held on a turning body once its glide
     *     is over: lock 0 holds the view to the room's sky, 1 to the body) or null, id}
     */
    const carryNow = () => {
        let found = null;
        exhibits.forEach((x) => {
            if (found || !x.sim || !x.record.sim || typeof x.sim.run.viewpoint !== 'function' || !x.group.visible) {
                return;
            }
            const vp = viewpointNow(x);
            if (vp && x.letgone === (vp.kind || 0)) {
                return;
            }
            x.letgone = null;
            if (!vp) {
                return;
            }
            found = worldView(x, vp);
        });
        if (!found) {
            glide = null;
            return null;
        }
        const now = Date.now();
        const still = (typeof env.isXr === 'function' && env.isXr())
            || (typeof env.reducedMotion === 'function' && env.reducedMotion());
        if (!glide || glide.id !== found.id) {
            const eyes = new THREE.Vector3();
            env.camera.getWorldPosition(eyes);
            glide = {id: found.id, from: [eyes.x, eyes.y, eyes.z], at: now};
        }
        const f = still ? 1 : Math.min(1, (now - glide.at) / GLIDE_MS);
        if (f < 1) {
            const k = f * f * (3 - 2 * f);
            found.position = found.position.map((c, i) => glide.from[i] + (c - glide.from[i]) * k);
            // The ride round it, or the hold on it, starts where the glide ends.
            found.anchor = null;
            found.body = null;
        }
        return found;
    };

    /**
     * The exhibit whose follow view carries the visitor, or null.
     *
     * @returns {Object|null}
     */
    const carrier = () => {
        const now = carryNow();
        return now ? Array.from(exhibits.values()).find((x) => now.id.startsWith(`${x.id}:`)) || null : null;
    };

    /**
     * Let the visitor go: the simulation's own view with nobody carried (its module's letGo(values)), else this view of it is
     * left until another is chosen.
     */
    const letGo = () => {
        const x = carrier();
        if (!x) {
            return;
        }
        const index = viewParam(x).index;
        if (index >= 0) {
            changeSim(x, index, x.sim.module.letGo(x.record.sim.values)[index], true);
        } else {
            x.letgone = viewpointNow(x).kind || 0;
        }
    };

    /**
     * Which of a simulation's parameters says who carries the visitor: the one its module's letGo(values) changes.
     *
     * @param {Object} x The exhibit.
     * @returns {Object} {index (-1: none), free: its value with nobody carried}
     */
    const viewParam = (x) => {
        const {params} = x.ex.sim || {};
        const free = x.sim && x.record.sim && typeof x.sim.module.letGo === 'function'
            ? x.sim.module.letGo(params.map((p) => p.max)) : null;
        const index = free ? params.findIndex((p, i) => p.max !== free[i] && Array.isArray(p.choices) && p.choices.length) : -1;
        return {index: index, free: index >= 0 ? free[index] : null};
    };

    /**
     * The nearest exhibit the visitor stands by, or undefined.
     *
     * @param {number[]} head Where their head is [x, y, z].
     * @returns {Object|undefined}
     */
    const nearestTo = (head) => {
        const at = new THREE.Vector3();
        const near = (x) => {
            x.group.getWorldPosition(at);
            const size = x.ex.size || [1, 1, 1];
            const wide = Math.max(size[0], size[2]);
            const beside = Math.hypot(head[0] - at.x, head[2] - at.z) - wide / 2;
            return Math.abs(head[1] - at.y) <= Math.max(AT_HAND[1], wide / 2) && beside <= AT_HAND[0] ? beside : Infinity;
        };
        return Array.from(exhibits.values()).filter((one) => one.group.visible)
            .map((one) => ({one: one, far: near(one)})).filter(({far}) => far < Infinity)
            .sort((a, b) => a.far - b.far).map(({one}) => one)[0];
    };

    /**
     * An exhibit's simulation, as its board is told of it (exhibitboard.js boardOf()).
     *
     * @param {Object} x The exhibit.
     * @returns {Object} {params, actions, values, view, free, offered}
     */
    const boardSim = (x) => {
        const sim = x.sim && x.record.sim ? x.ex.sim : null;
        const view = viewParam(x);
        return {params: sim ? sim.params : [], actions: sim && Array.isArray(sim.actions) ? sim.actions : [],
            values: sim ? x.simshown || x.record.sim.values : [], view: view.index, free: view.free,
            offered: counting(x, 'offers')};
    };

    /**
     * Its clock, with the moments there are as it is set now.
     *
     * @param {Object} x The exhibit.
     * @returns {Object|null} {speeds, markers}
     */
    const boardTime = (x) => {
        const {time} = x.ex;
        if (!time) {
            return null;
        }
        const now = bySim(x) && x.sim && x.record.sim ? Object.keys(x.sim.module.moments(x.record.sim.values)) : null;
        const markers = time.clips.length || time.bysim ? time.markers || [] : [];
        return {speeds: time.speeds, markers: markers.filter((m) => !now || now.includes(m.id))};
    };

    /**
     * Its readouts that count as it is set now, with their values.
     *
     * @param {Object} x The exhibit.
     * @returns {Object[]}
     */
    const boardReadouts = (x) => {
        const shows = counting(x, 'shows');
        return x.gauges.values(timeOf(x, Date.now()))
            .filter((v) => !shows || shows.includes((x.ex.readouts.find((r) => r.id === v.id) || {}).output));
    };

    /**
     * What its board's buttons do.
     *
     * @param {Object} x The exhibit.
     * @returns {Object}
     */
    const boardActs = (x) => {
        const mask = (field, i) => change(x, {[field]: withBit(x.record[field] || 0, i, !hasBit(x.record[field] || 0, i))});
        return {letGo: letGo, change: (fields) => change(x, fields), set: (i, value) => changeSim(x, i, value, true),
            action: (id) => actSim(x, id), moment: (marker) => goMoment(x, marker), layer: (i) => mask('layers', i),
            xray: (i) => mask('xray', i), strip: (action) => act(x, action), part: (i) => readPart(x, i),
            readout: (id) => readReadout(x, id), follow: (on) => CHANGES.follow(x, {checked: on})};
    };

    /**
     * What the exhibit at hand offers on the hand's board in a headset (exhibitboard.js): the one that carries the visitor, else
     * the nearest they stand by.
     *
     * @param {number[]} head Where the visitor's head is [x, y, z].
     * @returns {Object|null} {id, title, entries}
     */
    const boardAt = (head) => {
        const carrying = carrier();
        const x = carrying || nearestTo(head);
        if (!x || !boardwords || !strings.sections) {
            return null;
        }
        const entries = boardOf({...boardSim(x), id: x.id, about: x.ex.about || '', carried: x === carrying, record: x.record,
            time: boardTime(x), layers: x.ex.layers || [], cut: x.ex.cut, explode: x.ex.explode, inside: x.ex.inside,
            parts: x.parts, readouts: boardReadouts(x), tools: (name) => offers(x, name),
            presenter: env.live && x.item.follow !== false ? x.following : null,
        }, boardActs(x), Object.assign({sections: strings.sections}, boardwords));
        return {id: x.id, title: x.ex.title || x.item.name || '', entries: entries};
    };

    return {
        /**
         * Where a follow view carries the visitor now, or null (contract C3; the viewer moves the controls).
         *
         * @returns {Object|null} {position, look, id}
         */
        carry: () => carryNow(),

        letGo: letGo,
        board: (head) => boardAt(head),

        /**
         * A new room: its exhibits are set up as their models arrive.
         *
         * @param {Object|null} newhandle The scene builder's handle.
         */
        setRoom(newhandle) {
            handle = newhandle;
            holds.dropAll();
            drives.forget();
            exhibits.forEach((x) => {
                x.strip.dispose();
                x.gauges.dispose();
                if (x.sim) {
                    x.sim.run.dispose();
                }
            });
            exhibits.clear();
            lastOpen = null;
            closePanel();
            hovered = null;
        },

        /** Once a frame: set up loaded exhibits, move each clock on. */
        update() {
            lookForReset(Date.now());
            if (handle && handle.items) {
                handle.items.forEach((record) => {
                    if (record.kind === 'exhibit' && record.model && record.exhibit && !exhibits.has(record.item.id)) {
                        add(record);
                        pending.forEach((entry, key) => {
                            if (entry.r.i === record.item.id) {
                                pending.delete(key);
                                receive(entry.peerid, entry.r);
                            }
                        });
                    }
                });
            }
            const now = Date.now();
            // The own walk goal ends on arriving there, or after GOAL_MS.
            if (mygoal) {
                const feet = typeof env.position === 'function' ? env.position() : null;
                if (now - mygoal.at >= GOAL_MS || (feet && Math.hypot(feet[0] - mygoal.x, feet[2] - mygoal.z) < ON_PLACE)) {
                    setGoal(null);
                }
            }
            const xr = typeof env.isXr === 'function' && env.isXr();
            exhibits.forEach((x) => {
                showMarks(x);
                tick(x, now);
                stepGoals(x, now);
                stepDrives(x, now);
                if (x.strip) {
                    x.strip.setVisible(xr, x.record.rate !== 0);
                }
                x.gauges.update(timeOf(x, now), offers(x, 'readouts') && x.group.visible, now);
                if (now - (x.countedAt || 0) > 1000) {
                    x.countedAt = now;
                    countInside(x);
                }
            });
            let want = null;
            exhibits.forEach((x) => {
                if (!want && x.sim && x.record.sim && x.group.visible && typeof x.sim.module.projection === 'function'
                    && x.sim.module.projection(x.record.sim.values) === 'orthographic') {
                    want = x;
                }
            });
            if (want) {
                want.group.getWorldPosition(focusAt);
            }
            sheet.update({open: open, isWorn: xr,
                far: open && typeof env.position === 'function' ? farFrom(open, env.position()) : 0}, now);
            lens.update(!!want && !xr, want ? focusAt.toArray() : null, now,
                xr || (typeof env.reducedMotion === 'function' && env.reducedMotion()));
            if (open) {
                showReadouts(open, now);
            }
            if (open && open.ex.time && document.activeElement !== q('scrub')) {
                q('scrub').value = String(Math.round(clockAt(open.record, open.ex.time.loop, now) * 100) / 100);
                q('clock').textContent = momentOf(open, clockAt(open.record, open.ex.time.loop, now));
            }
        },

        /**
         * A click or tap: a part shows its card, the rest of an exhibit its panel; a machine with handles does nothing (a near miss
         * would lay the panel over it: the toolbar's button and Enter open it).
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} Whether an exhibit took it.
         */
        click(ndc) {
            const hit = pick(ndc);
            if (!hit) {
                return false;
            }
            // The click that opens a phenomenon chooses nothing of it yet.
            const own = bySim(hit.x);
            const first = own && open !== hit.x;
            if (!own) {
                stepUp(hit.x);
            }
            if (hit.readout) {
                readReadout(hit.x, hit.readout);
            } else if (hit.index >= 0 && offers(hit.x, 'parts') && !first) {
                readPart(hit.x, hit.index);
            } else if (isWorked(hit.x)) {
                once(hit.x.id);
                lastOpen = hit.x;
                showReopen();
            } else {
                openPanel(hit.x);
            }
            if (first) {
                // Once only, and with the panel there: whoever works at it already keeps the view they chose.
                stepUp(hit.x);
            }
            return true;
        },

        /**
         * A click or tap that met nothing else: a closed phenomenon whose outline is there opens.
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} Whether one took it.
         */
        clickOutline(ndc) {
            const x = outlined(ndc);
            if (!x) {
                return false;
            }
            openPanel(x);
            stepUp(x);
            return true;
        },

        /**
         * Enter on what one looks at: an exhibit opens its panel. A machine's sliders do what its handles do: the first of its
         * controls gets the keyboard.
         *
         * @param {Object} ndc {x, y}
         * @param {Object|null} [met] The thing of the room there (an exhibit is one too): anything else comes first.
         * @param {number} [reach] From how far (m).
         * @returns {boolean} Whether there was one.
         */
        activate(ndc, met = null, reach = Infinity) {
            const hit = met && met.kind !== 'exhibit' ? null : pick(ndc);
            return !!hit && hit.distance <= reach && this.activateItem(hit.x.id);
        },

        /**
         * Enter on an exhibit that is not in the middle of the view: the same.
         *
         * @param {string} id The item id.
         * @returns {boolean} Whether there is such an exhibit.
         */
        activateItem(id) {
            const x = exhibits.get(id);
            if (!x) {
                return false;
            }
            openPanel(x);
            const first = panel && panel.querySelector(
                '[data-region="vrroom-exhibit-simparam"], [data-region="vrroom-exhibit-simchoice"]');
            if (first) {
                foldPanel(false);
                first.focus({preventScroll: true});
            }
            return true;
        },

        /**
         * Do what a click on an exhibit (not on a part) does: step up to it and open its panel (the test hooks'
         * clickObject()).
         *
         * @param {string} id The item id.
         * @returns {boolean} Whether there is such an exhibit.
         */
        clickItem(id) {
            const x = exhibits.get(id);
            if (!x) {
                return false;
            }
            openPanel(x);
            stepUp(x);
            return true;
        },

        /**
         * A headset's select (controller ray, hand): a part shows its card, a strip button does its action.
         *
         * @param {Object} object What the ray selected.
         * @returns {boolean} Whether an exhibit took it.
         */
        select(object) {
            const x = object ? exhibitOf(object) : null;
            if (!x) {
                return false;
            }
            if (object.userData && object.userData.exhibitAction) {
                act(x, object.userData.exhibitAction);
                return true;
            }
            if (object.userData && object.userData.exhibitReadout) {
                readReadout(x, object.userData.exhibitReadout);
                return true;
            }
            let index = -1;
            for (let o = object; o && o !== x.model && index < 0; o = o.parent) {
                index = x.parts.findIndex((p) => p.object === o);
            }
            if (index >= 0 && offers(x, 'parts')) {
                readPart(x, index);
                return true;
            }
            return false;
        },

        /** The hands on the machines' handles (handleholds.js), for a headset's hands too. */
        holds: holds,

        /** Whether the panel is open. */
        isOpen: () => !!open,

        /**
         * The start of going inside (on a screen, without reduced motion): the exhibit grows round its base, eased,
         * while the viewer's vignette closes. The world moves, the visitor does not.
         *
         * @param {Object} x The exhibit.
         * @param {number} ms How long.
         * @returns {Promise} resolved when grown
         */
        grow(x, ms) {
            const mount = x.model.parent || x.model;
            return new Promise((resolve) => {
                const start = performance.now();
                const step = (now) => {
                    const f = Math.min(1, (now - start) / ms);
                    mount.scale.setScalar(1 + 5 * f * f * (3 - 2 * f));
                    if (f < 1) {
                        requestAnimationFrame(step);
                    } else {
                        resolve();
                    }
                };
                requestAnimationFrame(step);
            });
        },

        /**
         * An exhibit by its id (the viewer's way back out of its inside).
         *
         * @param {string} id The item id.
         * @returns {Object|null}
         */
        get: (id) => exhibits.get(id) || null,

        /**
         * The machines of the room that can be worked by hand now (workview.js keeps the one worked at free).
         *
         * @returns {Object[]} [{id, parent (its frame), handles, size ([w, h, d], m), front (how far off its ring is, m)}]
         */
        machines: () => Array.from(exhibits.values()).filter((x) => isWorked(x) && x.machine.shown())
            .map((x) => ({id: x.id, parent: x.sim.parent, handles: x.machine.handles, size: x.ex.size || [1, 1, 1],
                front: x.viewDistance || 1.7})),

        /**
         * Whether an exhibit is a machine with a handle that a mouse or finger can take from here.
         * (A thing of the room's own keeps its outline: all of it may be the handle.)
         *
         * @param {string} id The item id.
         * @returns {boolean}
         */
        inHand(id) {
            const x = exhibits.get(id);
            const eyes = camera.getWorldPosition(new THREE.Vector3());
            return !!(x && x.machine) && x.machine.handles.some((handle) =>
                handle.object.getWorldPosition(new THREE.Vector3()).distanceTo(eyes) <= HANDS_REACH);
        },

        /**
         * Whether a phenomenon's panel is open: a rim round all its parts would cover the colours that tell them apart.
         *
         * @param {string} id The item id.
         * @returns {boolean}
         */
        opened(id) {
            return !!open && open.id === id && bySim(open);
        },

        /**
         * An exhibit's record (for tests).
         *
         * @param {string} id The item id.
         * @returns {Object|null}
         */
        state(id) {
            const x = exhibits.get(id);
            return x ? Object.assign({t: x.ex.time ? clockAt(x.record, x.ex.time.loop, Date.now()) : null,
                following: x.following, parts: x.parts.map((p) => p.node), inside: x.insideCount,
                places: x.places.map((p) => ({row: p.row, x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100,
                    free: !taken(p)})),
                board: x.gauges.side,
                readouts: x.gauges.values(timeOf(x, Date.now())).map((v) => ({id: v.id, value: v.value, text: v.text})),
                simloaded: !!x.sim, simfail: !!x.simfail, simout: x.simout, shown: x.group.visible, carry: carryNow()},
                x.record) : null;
        },

        /**
         * Where a readout's gauge is in the room (tests): its centre in world coordinates, so a test projects it to the
         * page (screenOf) and clicks it there with the mouse, as a student does.
         *
         * @param {string} id The exhibit item's id.
         * @param {string} readout The readout's id.
         * @returns {number[]|null} [x, y, z], or null with no such gauge
         */
        gaugeAt(id, readout) {
            const x = exhibits.get(id);
            const mesh = x && x.gauges ? x.gauges.meshes.find((m) => m.userData.exhibitReadout === readout) : null;
            if (!mesh) {
                return null;
            }
            mesh.updateWorldMatrix(true, false);
            const e = mesh.matrixWorld.elements;
            return [e[12], e[13], e[14]];
        },

        /**
         * Move a simulation's parameter as its slider does (tests): final false is a step of a drag.
         *
         * @param {string} id The exhibit item's id.
         * @param {number} index The parameter's index.
         * @param {number} value Its value.
         * @param {boolean} final The drag ended.
         * @returns {boolean} Whether there was such an exhibit with its module loaded.
         */
        simAct(id, index, value, final) {
            const x = exhibits.get(id);
            if (!x || !x.sim) {
                return false;
            }
            changeSim(x, index, value, final !== false);
            if (open === x) {
                showSim(x);
            }
            return true;
        },

        /** Release everything. */
        dispose() {
            sheet.dispose();
            canvas.removeEventListener('pointermove', hover);
            holds.dropAll();
            handlers.forEach(([type, handler]) => round.removeEventListener(type, handler, true));
            unsubscribe.forEach((u) => (typeof u === 'function' ? u() : null));
            if (panel) {
                panel.removeEventListener('click', onPanelClick);
                panel.removeEventListener('change', onPanelChange);
                panel.removeEventListener('input', onPanelInput);
                root.removeEventListener('keydown', onKey);
            }
            if (reopen) {
                reopen.removeEventListener('click', onReopen);
            }
            if (bodycue) {
                bodycue.dispose();
            }
            if (bodysize) {
                bodysize.disconnect();
            }
            if (typeof hideTip.dispose === 'function') {
                hideTip.dispose();
            }
            exhibits.forEach((x) => {
                x.strip.dispose();
                x.gauges.dispose();
                if (x.sim) {
                    x.sim.run.dispose();
                }
            });
            exhibits.clear();
        },
    };
};
