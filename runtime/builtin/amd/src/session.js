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
 * One attempt (or preview) in the browser: local events evaluated with the client graph
 * evaluator for instant feedback, statements to the server, reconciliation with the server's
 * authoritative state, questions (with retries), hints, the attempt's deadline, rooms, resume
 * position and finishing.
 *
 * @module     vrroomruntime_builtin/session
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Config from 'core/config';
import Log from 'core/log';
import Notification from 'core/notification';
import {get_string as getString} from 'core/str';
import {evaluate, weigh, STATUS, PREVIEW_VERB} from 'vrroomruntime_builtin/graph';
import {shufflesOf, asksForCard, fillCards} from 'vrroomruntime_builtin/shuffles';
import {clockTimes, fillTimes} from 'vrroomruntime_builtin/conditions';
import {rulesOf, ruleStatus} from 'vrroomruntime_builtin/houserules';
import {createQueue, buildStatement} from 'vrroomruntime_builtin/statements';
import {createPreviewClock} from 'vrroomruntime_builtin/previewstate';
import {doneBy} from 'vrroomruntime_builtin/bodymoves';
import {handledBy} from 'vrroomruntime_builtin/handlesteps';
import {heldBy} from 'vrroomruntime_builtin/held';
import {shadowBy} from 'vrroomruntime_builtin/shadowplay';
import {toolBy} from 'vrroomruntime_builtin/toolrules';
import {createLate} from 'vrroomruntime_builtin/late';
import {ASK_AGAIN} from 'vrroomruntime_builtin/glitch';
import {plainText, isClosedError, NOT_SENT} from 'vrroomruntime_builtin/util';
import {heldItems, itemsOf, itemName, heldList, showSceneOf} from 'vrroomruntime_builtin/inventory';

/**
 * How dark the room's rules have made the rooms: as weatherNow().
 *
 * @param {Object} local This browser's evaluation.
 * @param {Object|null} server The server's attempt state.
 * @param {boolean} serverfresh Whether the server's state is newer than every local event.
 * @returns {Object} scene id ('' for all rooms) → 0 to 1
 */
export const darkNow = (local, server, serverfresh) => (server && serverfresh
    ? Object.fromEntries((server.dark || []).map((one) => [one.scene, one.level])) : (local && local.dark) || {});

/**
 * The weather the room's rules set last (DESIGN-weather-moods, stage 4). The server's own replay says it once it has
 * one; until then this browser's replay of the same rules on the same clock (a time_reached rule fires here at its
 * second, before the next exchange with the server). The browser never sends a weather: it only shows one.
 *
 * @param {Object} local This browser's evaluation.
 * @param {Object|null} server The server's attempt state.
 * @param {boolean} serverfresh Whether the server's state is newer than every local event.
 * @returns {string|null} clear, a weather or a season; null while no rule has set it (the activity's own holds)
 */
export const weatherNow = (local, server, serverfresh) => {
    if (server && serverfresh && typeof server.weather === 'string') {
        return server.weather;
    }
    return local && typeof local.weather === 'string' ? local.weather : null;
};

/**
 * Where the people stand whom the rules moved: the server's word while it is fresh (only it sees what a group does together),
 * as with what is hidden; else this page's own replay.
 *
 * @param {Object} local This page's evaluation.
 * @param {Object|null} server The server's state; its people: [{id, place}], absent while nobody was moved.
 * @param {boolean} serverfresh Whether the server's state is newer than every local event.
 * @returns {Object} Person id → the start point or zone they stand at
 */
export const movedPeople = (local, server, serverfresh) => {
    if (server && serverfresh) {
        return Object.fromEntries((Array.isArray(server.people) ? server.people : []).map((p) => [String(p.id), String(p.place)]));
    }
    return local.people || {};
};

/**
 * The effects since a rule last started the room again (start_again); all of them when none has.
 *
 * @param {Object[]} effects An evaluation's effects.
 * @returns {Object[]}
 */
const sinceAgain = (effects) => effects.slice(effects.map((effect) => effect.do).lastIndexOf('start_again') + 1);

/** Order of objective states, used to merge server and local state. */
const RANK = {locked: 0, available: 1, completed: 2};

/**
 * @var {number} The server's answer says whole seconds, and its replay may have ended up to this long before (s): what the clock
 *     did in that second is counted as after it, which changes nothing the answer already has.
 */
const ANSWER_SECOND = 1;

/**
 * The server's answer as the room's clock has moved it on since: what the page's own replay does between the moment of the
 * answer and now, with no event, is put on top of it, and everything else in it stays the server's word (what a group did,
 * what it refused, the roles).
 *
 * @param {Object} server The server's attempt state.
 * @param {Object} then This page's evaluation at the moment of the answer.
 * @param {Object} now This page's evaluation now, of the same events.
 * @returns {Object} The state, a copy where something changed
 */
export const movedOn = (server, then, now) => {
    const list = (value) => (Array.isArray(value) ? value : []);
    const moved = (key) => {
        const before = new Set(list(then[key]));
        const after = new Set(list(now[key]));
        return list(server[key]).filter((id) => after.has(id) || !before.has(id))
            .concat(list(now[key]).filter((id) => !before.has(id) && !list(server[key]).includes(id)));
    };
    const out = {...server, hidden: moved('hidden'), items: moved('items')};
    if (now.weather !== then.weather) {
        // Null too: a room that starts again has its own weather back.
        out.weather = now.weather;
    }
    if (JSON.stringify(now.dark) !== JSON.stringify(then.dark)) {
        out.dark = Object.entries(now.dark || {}).map(([scene, level]) => ({scene: scene, level: level}));
    }
    const was = then.people || {};
    const is = now.people || {};
    const stays = (id) => was[id] === is[id];
    out.people = list(server.people).filter((p) => stays(String(p.id)))
        .concat(Object.keys(is).filter((id) => !stays(id)).map((id) => ({id: id, place: is[id]})));
    out.objectives = list(server.objectives).map((o) => {
        const before = then.objectives && then.objectives[o.id];
        const after = now.objectives && now.objectives[o.id];
        // One the clock took further is never put back behind the server's word.
        const same = !before || !after || before.status === after.status
            || (RANK[after.status] > RANK[before.status] && RANK[o.status] >= RANK[after.status]);
        return same ? o : {...o, status: after.status, earned: after.earned};
    });
    return out;
};

/** Resume position is saved this often (ms), and also when the page is hidden or left. */
const RESUME_INTERVAL = 10000;

/** How long (ms) finishing waits for the last steps to be sent, and the pause between two tries. */
const FINISH_WAIT = 20000;
const FINISH_PAUSE = 2000;

/** Where this browser notes that an attempt's start was not seen yet: this and the attempt. */
const START_DUE = 'vrroom-start-';

/** The deadline is checked this often (ms). */
const TIMER_INTERVAL = 1000;

/**
 * @var {number} How often (ms) a room with meters re-reads them while a view runs: the bars, and what a meter's
 * thresholds do as it runs down with no event (a meter that runs out fails the attempt).
 */
const METER_INTERVAL = 500;
/**
 * @var {number} In a live room, how long (s) a page waits between asking the server again because the room moved on since
 *     its answer (a room checkpoint after it), and how long after a checkpoint an answer must come to cover it (the
 *     other's event that moved the room can reach the server just after the checkpoint).
 */
export const ROOM_RECHECK = 5;

/** @var {number} An answer that puts the server's clock back by more than this means this device's own was set (ms). */
const CLOCK_SET = 60000;

/** @var {number} After another person's role changes, how long (ms) before this page asks the server again. */
export const ROLE_ASK_MS = 1500;

/**
 * Whether a person's role (their live state's rl, by the server's word) is new or changed since last seen; notes it.
 *
 * @param {Map} seen peer id → the role last seen ('' for none)
 * @param {string} peerid
 * @param {string|undefined} role
 * @returns {boolean}
 */
export const peerRoleChanged = (seen, peerid, role) => {
    const now = typeof role === 'string' ? role : '';
    const before = seen.has(peerid) ? seen.get(peerid) : '';
    seen.set(peerid, now);
    return now !== before;
};

/**
 * The hints of the launch config as a Map objectiveid => {total, used: [{id, text}]}.
 *
 * The server sends an object keyed by objective id (an empty PHP array arrives as a list).
 *
 * @param {*} hints config.hints
 * @returns {Map}
 */
const hintMap = (hints) => {
    const map = new Map();
    if (!hints || typeof hints !== 'object' || Array.isArray(hints)) {
        return map;
    }
    Object.keys(hints).forEach((id) => {
        const entry = hints[id] || {};
        const used = (Array.isArray(entry.used) ? entry.used : [])
            .filter((h) => h && h.id !== undefined)
            .map((h) => ({id: String(h.id), text: String(h.text || '')}));
        map.set(String(id), {total: Number(entry.total) || 0, used: used});
    });
    return map;
};

/**
 * How far an objective is: the server's word when nothing here is newer than it, or when it is further along.
 *
 * @param {Object} loc Local objective state.
 * @param {Object|undefined} srv Server objective state.
 * @param {boolean} fresh Whether no local event is newer than the server's state.
 * @returns {Object} {status, earned}
 */
const furtherAlong = (loc, srv, fresh) => {
    const far = srv && (fresh || RANK[srv.status] > RANK[loc.status]) ? srv : loc;
    return {status: far.status, earned: Number(far.earned) || 0};
};

/**
 * Hint counts of an objective, merging the local and server state.
 *
 * @param {Object} def Objective definition (from the graph).
 * @param {Object} loc Local objective state.
 * @param {Object|undefined} srv Server objective state.
 * @returns {Object} {used, total, nextpenalty}
 */
const hintCounts = (def, loc, srv) => {
    const hintdefs = Array.isArray(def.hints) ? def.hints.filter((h) => h && h.id !== undefined) : [];
    const serverused = srv ? Number(srv.hintsused) || 0 : 0;
    const used = Math.max(Number(loc.hintsused) || 0, serverused);
    const nextpenalty = used < hintdefs.length ? Number(hintdefs[used].penalty) || 0 : 0;
    return {used: used, total: hintdefs.length, nextpenalty: nextpenalty};
};

/**
 * Whether an event is a reply that counted on a line.
 *
 * @param {Object} e The event.
 * @param {string} id '<person>-<name>'
 * @param {string} line The line's id.
 * @returns {boolean}
 */
const isCounted = (e, id, line) => e.verb === 'interacted' && e.type === 'object' && e.id === id && e.related === line;

/**
 * Normalise an event to the evaluator's shape (contract §4.4.1), keeping its piece (related) and time (t) if any.
 *
 * @param {Object} event Raw event.
 * @returns {Object}
 */
const normaliseEvent = (event) => {
    const out = {
        verb: String(event.verb || ''),
        type: String(event.type || ''),
        id: event.id === null || event.id === undefined ? '' : String(event.id),
        scene: event.scene === undefined || event.scene === '' ? null : event.scene,
        fraction: event.fraction === undefined || event.fraction === null ? null : Number(event.fraction),
    };
    // A carried piece and the time in the attempt, when the event has them (the server's events, a took or carried).
    if (event.related) {
        out.related = String(event.related);
    }
    if (typeof event.t === 'number' && Number.isFinite(event.t)) {
        out.t = event.t;
    }
    return out;
};

/**
 * Round like the evaluators do.
 *
 * @param {number} x Value.
 * @param {number} digits Decimals.
 * @returns {number}
 */
const round = (x, digits) => {
    const f = Math.pow(10, digits);
    return Math.round(x * f) / f;
};

/**
 * Call one web service and return a native promise.
 *
 * @param {string} methodname Function name.
 * @param {Object} args Arguments.
 * @returns {Promise}
 */
const call = (methodname, args) => Promise.resolve(Ajax.call([{methodname: methodname, args: args}])[0]);

/**
 * The rejection of a call made after the attempt closed in this page (shaped like a web service error).
 *
 * @returns {Promise}
 */
const closedError = () => Promise.reject({errorcode: 'errorattemptclosed', message: ''});

/** @var {RegExp} A costume id of the avatar wardrobe (scene_validator::COSTUME_PATTERN, graph.js). */
const COSTUME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The graph's roles, normalised ({id, name, prompt, max, spot, costume}; DESIGN-shared-state, "Stage 3 contract";
 * costume '' for none).
 *
 * @param {Object} graph
 * @returns {Object[]}
 */
export const rolesOf = (graph) => (graph && Array.isArray(graph.roles) ? graph.roles : [])
    .filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '')
    .map((r) => ({id: r.id, name: typeof r.name === 'string' ? r.name : r.id,
        prompt: typeof r.prompt === 'string' ? r.prompt : '', max: Number.isInteger(r.max) && r.max >= 0 ? r.max : 1,
        spot: typeof r.spot === 'string' ? r.spot : '',
        costume: typeof r.costume === 'string' && COSTUME_ID.test(r.costume) ? r.costume : ''}));

/**
 * The costumes of the roles that have one (2026-12-22: taking a role can change one's clothes): role id → costume id,
 * from the roles as getRoles() or rolesOf() give them.
 *
 * @param {Object[]} roles
 * @returns {Object}
 */
export const roleCostumes = (roles) => {
    const costumes = {};
    (Array.isArray(roles) ? roles : []).forEach((r) => {
        if (r && typeof r.id === 'string' && typeof r.costume === 'string' && COSTUME_ID.test(r.costume)) {
            costumes[r.id] = r.costume;
        }
    });
    return costumes;
};

/**
 * The roles held and the tasks not yours (DESIGN-shared-state, "Stage 3 contract"): the server's word once fresh,
 * else this page's; tasks of roles not held are not shown and count for nothing.
 *
 * @param {Object} local this page's evaluation
 * @param {Object|null} server the server's state
 * @param {boolean} fresh whether no local event is newer than the server's state
 * @param {boolean} inroom whether this page is in the live room now
 * @param {boolean} claimpending whether this page asked for a role since the server's state (null: as fresh says)
 * @returns {Object} {held: Set, notyours: Set, claimed: string|null}
 */
export const heldRoles = (local, server, fresh, inroom = false, claimpending = null) => {
    const own = (local && local.roles) || null;
    // The server's "alone" for a page in the live room only means it has not yet witnessed the page there (its first
    // presence row comes up to 30 s after joining): the page's own roles stand until it has.
    const usable = server && server.roles && !(inroom && server.roles.alone === true);
    // The page has no word of the others' claims, so a claim the server refused (full) stands in its own evaluation:
    // the server's held and claimed stand until the page asks for a role again, whatever else it did since (the
    // stage-4 lift walk: a refused role came back on the badge at each later event). Its own newer claim shows at once.
    const pending = claimpending === null ? !fresh : claimpending;
    const theirs = usable && (fresh || !pending) ? server.roles : null;
    const roles = theirs || own;
    const ids = (from, key) => (from && Array.isArray(from[key]) ? from[key].map(String) : []);
    const claimed = roles && typeof roles.claimed === 'string' && roles.claimed !== '' ? roles.claimed : null;
    // Not yours: what either says (a task of another role worked on here, before the server has it, counts at once).
    const notyours = new Set(ids(roles, 'notyours').concat(theirs && !fresh ? ids(own, 'notyours') : []));
    return {held: new Set(ids(roles, 'held')), notyours, claimed};
};

/**
 * The role card's spot key of a role's spot ("<place>#a" → "roleplay:<place>:a").
 *
 * @param {string} spot
 * @returns {string}
 */
export const spotKey = (spot) => {
    const at = String(spot).lastIndexOf('#');
    return at > 0 ? `roleplay:${spot.slice(0, at)}:${spot.slice(at + 1)}` : '';
};

/**
 * The conversation endings and strategies the server recorded itself, from its state of the attempt ([] when it names none).
 *
 * @param {Object|null} state
 * @returns {Object[]} [{id, scene, t, related}]
 */
const endingsOf = (state) => (state && Array.isArray(state.serverendings) ? state.serverendings : []);

/**
 * The client side of one attempt.
 */
class Session {
    /**
     * Constructor.
     *
     * @param {Object} config Launch config (contract §4.5).
     */
    constructor(config) {
        this.config = config;
        this.preview = !!config.preview;
        this.graph = config.graph || {schema: 'vrroom-graph/1', hidden: [], objectives: [], rules: []};
        this.objectivedefs = Array.isArray(this.graph.objectives) ? this.graph.objectives : [];
        this.scenes = Array.isArray(config.scenes) ? config.scenes : [];
        // The items the rooms declare, by id (DESIGN-carry-and-show; inventory.js itemsOf()).
        this.itemdefs = itemsOf(this.scenes);
        this.confirmed = (Array.isArray(config.events) ? config.events : []).map(normaliseEvent);
        this.pendingevents = [];
        // The lines that came through wrong already on this page, as "<person>\n<line>".
        this.glitched = new Set();
        // The character whose ending the server refused, until the student talks to them again (batchDone()).
        this.refusedby = '';
        // What a rule has just answered though its task is locked (record(), lockedAnswered()).
        this.answeredlocked = '';
        // How many of the conversation endings the server recorded itself are among those events (takeServerEndings()).
        this.endingsseen = endingsOf(config.state).length;
        // What comes in a random order (shuffles.js); its texts are filled in by fill().
        this.shuffles = shufflesOf(this.graph);
        this.listeners = [];
        this.channel = 'builtin-3d';
        this.sceneid = null;
        this.active = false;
        this.closed = false;
        this.serverstate = null;
        this.serverfresh = false;
        this.clockoffset = 0;
        this.clockknown = false;
        // When this page started the session (the time of a preview, which has no attempt start).
        this.createdat = Date.now();
        // Teacher preview controls (previewstate.js): the room clock as the teacher moved or held it; null until the
        // preview panel asks for it, and always in an attempt.
        this.previewclock = null;
        // The words a time of the room clock that never comes is shown as (DESIGN-airport-round §2), once loaded.
        this.nevertext = '';
        this.hints = hintMap(config.hints);
        this.timer = null;
        this.timeupsent = false;
        this.setServerState(config.state || null, !!config.state);
        // The activity's question mode, and how fast its meters run down for this student (their override, else the
        // activity's time pressure), as the server's evaluator applies them.
        const questionmode = config.questionmode || {};
        this.evaluatoroptions = {retry: questionmode.mode === 'retry', retrypenalty: Number(questionmode.retrypenalty) || 0};
        const pressure = Number(config.timepressure);
        if (config.timepressure !== undefined && config.timepressure !== null && Number.isFinite(pressure)) {
            this.evaluatoroptions.timepressure = Math.max(0, Math.min(1, pressure));
        }
        // The student can do group tasks alone (their override): their own part in a together is enough.
        if (config.groupalone === true) {
            this.evaluatoroptions.groupalone = true;
        }
        // What the orders are worked out from: the server's, kept with the attempt.
        if (this.shuffles.size) {
            this.evaluatoroptions.seeds = config.seeds || {};
        }
        this.metertimer = null;
        this.failasked = false;
        // A live room's shared meters (setSharedRoom), this visitor's time in the room, and the actions sent.
        this.sharedroom = null;
        this.sharedpresent = [];
        this.sharedsent = new Set();
        this.loadNeverText();
        // What a locked station, thing or question says (lockedText()), once loaded.
        this.lockedwords = {};
        this.loadLockedWords();
        // What rules do some seconds later (their actions' delay): kept back here, on the page alone.
        this.late = createLate((effects) => this.update(true, effects));
        this.local = this.evaluateLocal();
        this.effectsseen = this.local.effects.length;
        // Where a start_again puts the visitor, until a view has done it (takeLanding()): one that came while they were away too.
        this.landing = this.local.again && this.local.again.since === this.confirmed.length ? this.local.again.target : null;
        // What the start says and plays, until the room is seen (seen()); null: nothing of it is due.
        this.opening = this.openingEffects();
        this.view = this.buildView();
        this.reconciling = null;
        this.resumetimer = null;
        this.resumegetter = null;
        this.resumesaved = '';
        this.queue = this.preview ? null : createQueue(config, (result) => this.batchDone(result), {
            onFailure: (failing) => this.emit({type: 'failure', failing: failing}),
        });
        this.onPageHide = () => {
            // The position of the last few seconds would be lost to the 10 s interval otherwise.
            this.saveResume(true);
            if (this.active) {
                this.record('exited', 'scene', this.sceneid, this.sceneid);
                this.record('terminated', 'activity', null, null);
                this.active = false;
            }
            if (this.queue) {
                this.queue.flushBeacon();
            }
        };
        window.addEventListener('pagehide', this.onPageHide);
        this.onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                // A hidden tab may be frozen or discarded without a pagehide event.
                this.saveResume(true);
            }
        };
        document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    /**
     * What a start rule says, plays, asks and where it sends the student, when nobody has seen it yet: in a new attempt, or one
     * that was closed before its room was seen (START_DUE). What it does some seconds later is kept back until then too; the rest
     * is done already, before the first picture.
     *
     * @returns {Object[]|null}
     */
    openingEffects() {
        const isnew = this.confirmed.every((event) => event.verb === 'launched');
        const all = sinceAgain(this.local.effects);
        const effects = isnew || this.landing ? all : all.filter((effect) => effect.event === -1);
        if (this.closed || !effects.length || !(isnew || this.landing || this.startDue())) {
            return null;
        }
        const passing = ['say', 'sound', 'play_media', 'open_question', 'show_item'];
        return this.late.keep(effects, this.atStart(effects), true).filter((effect) => passing.includes(effect.do)
            || (effect.do === 'teleport' && !effect.character));
    }

    /**
     * What is hidden, held and moved as the room starts, before what its rules do then (late.js keep()).
     *
     * @param {Object[]} effects What they do.
     * @returns {Object} {hidden, items, people}
     */
    atStart(effects) {
        const given = effects.filter((effect) => effect.do === 'give').map((effect) => effect.target);
        return {hidden: Array.isArray(this.graph.hidden) ? this.graph.hidden.map(String) : [],
            items: this.local.again ? this.local.items.filter((id) => !given.includes(id)) : [], people: {}};
    }

    /**
     * Where the visitor is to begin after a start_again no view has shown yet; told once.
     *
     * @returns {string|null} a start point, of any room
     */
    takeLanding() {
        const landing = this.landing;
        this.landing = null;
        return landing;
    }

    /**
     * The room has started again (update()): what is new of the effects. Of those before it the page still hears the last
     * words and sounds of the round that is over; what waited to be done is over with it.
     *
     * @param {Object[]} effects The new effects, a start_again among them.
     * @returns {Object[]}
     */
    againEffects(effects) {
        const after = sinceAgain(effects);
        const at = effects.length - after.length - 1;
        const ended = sinceAgain(effects.slice(0, at));
        this.late.forget();
        this.landing = this.local.again ? this.local.again.target : null;
        // The server's answer is of the round before: asked for anew, when no event of this page brings one.
        if (!this.pendingevents.length && !this.preview) {
            window.setTimeout(() => this.reconcile(), ROOM_RECHECK * 1000);
        }
        return ended.filter((effect) => (effect.do === 'say' || (effect.do === 'sound' && !effect.loop))
            && !(effect.delay > 0) && !effect.after).concat(effects[at], this.late.keep(after, this.atStart(after)));
    }

    /**
     * Whether this attempt's start is still to be seen in this browser; or note that it is, or no longer is.
     *
     * @param {boolean} [due]
     * @returns {boolean}
     */
    startDue(due) {
        const key = START_DUE + this.config.attemptid;
        try {
            if (due === true && !this.preview) {
                window.localStorage.setItem(key, '1');
            } else if (due === false) {
                window.localStorage.removeItem(key);
            }
            return window.localStorage.getItem(key) === '1';
        } catch (e) {
            // No store: only a new attempt hears its start.
            return false;
        }
    }

    /**
     * The student sees the room (loaded, entered, its opening over): what the start says comes now, and its seconds begin.
     */
    seen() {
        const effects = this.opening;
        if (this.closed) {
            return;
        }
        this.late.begin();
        if (!effects) {
            return;
        }
        this.opening = null;
        this.startDue(false);
        if (effects.length) {
            this.update(true, effects);
        }
    }

    /**
     * The effects of the attempt so far, less those that still wait their seconds: how a room that is drawn now stands.
     *
     * @returns {Object[]}
     */
    standing() {
        return sinceAgain(this.local.effects).filter((effect) => !this.late.waits(effect));
    }

    /**
     * The launch config this session runs.
     *
     * @returns {Object}
     */
    getConfig() {
        return this.config;
    }

    /**
     * Take a server state; remember how far the browser clock is from the server's.
     *
     * @param {Object|null} state §4.6 attempt state.
     * @param {boolean} fresh Whether it is newer than every local event.
     */
    setServerState(state, fresh) {
        this.serverstate = state;
        this.serverfresh = fresh;
        if (fresh) {
            this.claimpending = false;
        }
        if (state && Number(state.servertime) > 0) {
            // It says whole seconds and came a while ago, so the server's clock is this far at least: the furthest of all
            // answers is the nearest, unless this device's own clock was set meanwhile.
            const offset = Number(state.servertime) * 1000 - Date.now();
            const known = this.clockknown && offset > this.clockoffset - CLOCK_SET;
            this.clockoffset = known ? Math.max(this.clockoffset, offset) : offset;
            this.clockknown = true;
        }
    }

    /**
     * All events known locally, in server order (confirmed first, then unsent or in flight).
     *
     * @returns {Object[]}
     */
    allEvents() {
        return this.confirmed.concat(this.pendingevents.map((p) => p.event));
    }

    /**
     * Subscribe to session changes.
     *
     * Listeners receive {type: 'change', state, previous, unlocked, completed, revealed, effects} (unlocked and completed
     * hold tasks hidden from the student too: whoever tells the student leaves out state.hidden; revealed are the tasks a
     * rule has just taken out of hiding; again: the room has just started again, by a start_again), {type: 'failure', failing},
     * {type: 'refused', name} when the ending of a talk was
     * not counted (name '' once the student talks to that character again), once {type: 'timeup'} when the attempt's time
     * has run out, and once
     * {type: 'closed', failed} when the server says the attempt can no longer be worked on in this page
     * (finished elsewhere, deleted, the activity hidden, the session expired; failed: the room's reason when its meters
     * failed it, else null). In a room with meters, {type: 'meters', meters} every half second (getMeters()).
     * Listeners must ignore types they do not know.
     *
     * @param {Function} listener The listener.
     * @returns {Function} Unsubscribe.
     */
    on(listener) {
        this.listeners.push(listener);
        return () => {
            this.listeners = this.listeners.filter((l) => l !== listener);
        };
    }

    /**
     * Notify listeners.
     *
     * @param {Object} message The message.
     */
    emit(message) {
        this.listeners.slice().forEach((listener) => {
            try {
                listener(message);
            } catch (e) {
                Log.error(e);
            }
        });
    }

    /**
     * The server's state now: its last answer, moved on by what the room's clock did since (movedOn()) while no event is
     * newer than it. In a live room the room's own meters and counts stand still for this: they are the server's to say
     * (recheckRoom()).
     *
     * @returns {Object|null}
     */
    serverNow() {
        const server = this.serverstate;
        const answered = Number(server && server.servertime) || 0;
        if (!server || !this.serverfresh || !answered || !this.hasClockWork()) {
            return server;
        }
        const options = this.optionsNow();
        const then = Math.max(0, answered - this.startSeconds() - ANSWER_SECOND);
        if (options.now <= then) {
            return server;
        }
        const shared = options.shared ? {shared: {...options.shared, track: {}, hold: true}} : {};
        const events = this.allEvents();
        const now = options.shared ? evaluate(this.graph, events, {...options, ...shared}) : this.local;
        return movedOn(server, evaluate(this.graph, events, {...options, ...shared, now: then}), now);
    }

    /**
     * Merge the local evaluation with the server state into what the UI shows.
     *
     * While no local event is newer than the server state, the server state wins, moved on by the room's clock
     * (serverNow()); otherwise an objective takes whichever of the two states is further along.
     *
     * @returns {Object}
     */
    buildView() {
        const local = this.local;
        const server = this.serverNow();
        const serverobjectives = {};
        if (server && Array.isArray(server.objectives)) {
            server.objectives.forEach((o) => {
                serverobjectives[o.id] = o;
            });
        }
        const objectives = [];
        const byid = {};
        let earned = 0;
        let maxpoints = 0;
        let requiredtotal = 0;
        let requireddone = 0;
        let donebefore = 0;
        const inroom = !!this.sharedpresent && this.sharedpresent.some(([, to]) => to === null);
        const withdrawn = new Set(local.withdrawn || []);
        const notdrawn = new Set(local.notdrawn || []);
        const {held, notyours, claimed} = heldRoles(local, server, this.serverfresh, inroom, !!this.claimpending);
        this.objectivedefs.forEach((def) => {
            if (notyours.has(String(def.id)) || notdrawn.has(String(def.id))) {
                return;
            }
            const loc = (local.objectives && local.objectives[def.id]) || {status: 'locked', earned: 0};
            const srv = serverobjectives[def.id];
            const {status, earned: earnedhere} = furtherAlong(loc, srv, this.serverfresh);
            // An optional task a rule has withdrawn counts no points while it is open.
            const points = withdrawn.has(String(def.id)) ? 0 : Number(def.points) || 0;
            const required = !!def.required;
            const hints = hintCounts(def, loc, srv);
            const objective = {
                id: def.id,
                type: def.type,
                title: plainText(this.fill(def.title)),
                status: status,
                earned: earnedhere,
                points: points,
                required: required,
                zone: def.zone || null,
                slot: def.slot === undefined ? null : Number(def.slot),
                target: def.target || null,
                hintsused: hints.used,
                hintstotal: hints.total,
                nexthintpenalty: hints.nextpenalty,
            };
            objectives.push(objective);
            byid[def.id] = objective;
            maxpoints += points;
            // One done before the room started again keeps what it earned.
            const before = !!loc.before || !!(srv && srv.before);
            if (status === 'completed' || before) {
                earned += earnedhere;
            }
            if (required) {
                requiredtotal++;
                if (status === 'completed') {
                    requireddone++;
                } else if (before) {
                    donebefore++;
                }
            }
        });
        maxpoints = round(maxpoints, 7);
        earned = round(earned, 7);
        let score = 0;
        if (maxpoints > 0) {
            score = round(earned / maxpoints, 5);
        } else if (requiredtotal > 0) {
            score = round((requireddone + donebefore) / requiredtotal, 5);
        }
        let hidden = Array.isArray(local.hidden) ? local.hidden : [];
        if (server && this.serverfresh && Array.isArray(server.hidden)) {
            hidden = server.hidden;
        }
        // The roles full for this student in the live room, with who holds them (the server's word, whenever it has
        // one: the page has no word of the others' claims).
        const full = new Map((server && server.roles && Array.isArray(server.roles.full) ? server.roles.full : [])
            .map((f) => [String(f.role), Array.isArray(f.names) ? f.names.map(String) : []]));
        return {
            roles: rolesOf(this.graph).map((role) => ({...role, name: plainText(this.fill(role.name)),
                prompt: plainText(this.fill(role.prompt)), held: held.has(role.id), claimed: claimed === role.id,
                takenby: claimed !== role.id && full.has(role.id) ? full.get(role.id) : null})),
            hiddentasks: notyours.size,
            objectives: objectives,
            byid: byid,
            earnedpoints: earned,
            maxpoints: maxpoints,
            score: score,
            requiredtotal: requiredtotal,
            requireddone: requireddone,
            allrequiredcompleted: requiredtotal > 0 && requireddone + donebefore === requiredtotal,
            finished: !!local.finished || !!(server && server.finished),
            ended: !!local.ended || !!(server && server.ended),
            hidden: new Set(this.late.before('hidden', hidden)),
            // The items held (DESIGN-carry-and-show): the server's while it is fresh, as hidden; sorted ids.
            items: this.late.before('items', heldItems(local, server, this.serverfresh)).sort(),
            // The weather the rules set last (clear, a weather or a season), null while none has: weatherNow().
            weather: weatherNow(local, server, this.serverfresh),
            dark: darkNow(local, server, this.serverfresh),
            // The people a rule moved: person id → the start point or zone they stand at.
            people: this.late.places(movedPeople(local, server, this.serverfresh)),
        };
    }

    /**
     * Whether the activity's graph has meters.
     *
     * @returns {boolean}
     */
    hasMeters() {
        return Array.isArray(this.graph.meters) && this.graph.meters.length > 0;
    }

    /**
     * Whether the activity's graph has a time_reached rule (the room clock's times fire rules as they come).
     *
     * @returns {boolean}
     */
    hasTimeRules() {
        return Array.isArray(this.graph.rules) && this.graph.rules.some((r) => r && r.on && r.on.on === 'time_reached');
    }

    /**
     * Whether the activity's graph has a rule with a when (a condition that must hold at its trigger).
     *
     * @returns {boolean}
     */
    hasRuleConditions() {
        return Array.isArray(this.graph.rules) && this.graph.rules.some((r) => r && r.when !== null && r.when !== undefined);
    }

    /**
     * Whether the room runs down or along with no event: meters, or rules on the room clock's times.
     *
     * @returns {boolean}
     */
    hasClockWork() {
        // A room count changes with the others' deliveries, so a room collect task is read again each turn too.
        return this.hasMeters() || this.hasTimeRules() || this.hasRoomCounts();
    }

    /**
     * Whether this activity has room collect tasks and a live room's shared values to read them from.
     *
     * @returns {boolean}
     */
    hasRoomCounts() {
        return !!this.sharedroom && typeof this.sharedroom.objectives === 'function'
            && this.sharedroom.objectives().length > 0;
    }

    /**
     * The scene whose room clock this attempt keeps: the current scene when it has a clock, else the first that has one.
     *
     * @returns {Object|null}
     */
    clockScene() {
        const here = this.getScene(this.sceneid);
        if (here && here.clock) {
            return here;
        }
        return this.scenes.find((sc) => sc && sc.clock) || null;
    }

    /**
     * The room clock's times for this student: name → seconds into the attempt (scaled by their time pressure), or
     * null for a time that never comes. Empty for an activity whose rooms have no clock.
     *
     * @returns {Object}
     */
    clockTimes() {
        const scene = this.clockScene();
        if (!scene) {
            return {};
        }
        const pressure = this.evaluatoroptions && typeof this.evaluatoroptions.timepressure === 'number'
            ? this.evaluatoroptions.timepressure : 1;
        return clockTimes(scene.clock, pressure);
    }

    /**
     * The attempt's start in server seconds (a preview: when this page started it).
     *
     * @returns {number}
     */
    startSeconds() {
        const start = Number(this.config.timestart) || 0;
        return start > 0 ? start : (this.createdat + (Number(this.clockoffset) || 0)) / 1000;
    }

    /**
     * The room clock now: {times, start, zone, never, now} (conditions.js fillTimes() takes it; now: seconds into the
     * attempt).
     *
     * @returns {Object}
     */
    clock() {
        return {times: this.clockTimes(), start: this.startSeconds(), zone: this.config.timezone, never: this.nevertext,
            now: this.attemptSeconds()};
    }

    /**
     * A text with the room clock's {time:name} written as the time (HH:MM in the user's zone, or "no time limit"), and what
     * it asks of a random order ({card:...}, shuffles.js) as that round has it.
     *
     * @param {string} text The text.
     * @returns {string}
     */
    fill(text) {
        const asked = String(text === null || text === undefined ? '' : text);
        const s = asksForCard(asked) ? fillCards(asked, this.shuffles, this.local && this.local.shuffles) : asked;
        return s.indexOf('{time:') < 0 ? s : fillTimes(s, this.clock());
    }

    /**
     * Whether the teacher keeps locked tasks out of the list until they open: their titles would tell the story.
     *
     * @returns {boolean}
     */
    hidesLocked() {
        return this.graph.hide_locked === true;
    }

    /**
     * Whether the room says nothing of what its rules take back.
     *
     * @returns {boolean}
     */
    isTakeQuiet() {
        return this.graph.quiet_take === true;
    }

    /**
     * Load what a locked thing says.
     */
    loadLockedWords() {
        const load = (key, param) => getString(key, 'vrroomruntime_builtin', param).then((text) => {
            this.lockedwords[key] = String(text || '');
            return null;
        }).catch((error) => Log.debug(error));
        load('stationlocked');
        load('questionlocked');
        load('comesfirst', '{first}');
    }

    /**
     * The task that must be done before others, by its title: the first one open now on the way to them. A task the student
     * is not shown is not named.
     *
     * @param {Object[]} tasks The locked tasks (definitions).
     * @returns {string} '' when none can be named (a score, a rule or a hidden task opens them).
     */
    firstFor(tasks) {
        const seen = new Set();
        const next = tasks.slice();
        while (next.length) {
            const def = next.shift();
            const after = def.unlock && Array.isArray(def.unlock.after) ? def.unlock.after.map(String) : [];
            for (const id of after.filter((one) => !seen.has(one))) {
                seen.add(id);
                const task = this.view.byid[id];
                if (task && task.status === 'available' && !this.view.hidden.has(id)) {
                    return task.title;
                }
                if (task && task.status === 'locked') {
                    next.push(...this.objectivedefs.filter((other) => String(other.id) === id));
                }
            }
        }
        return '';
    }

    /**
     * What is said of something that is not open yet: what comes first, by its name, or only that it is not open.
     *
     * @param {Object} about {id} of a zone or a thing, or {slot} of a question.
     * @returns {string}
     */
    lockedText(about) {
        const names = (def) => (about.slot !== undefined ? Number(def.slot) === Number(about.slot)
            : [def.zone, def.target, def.into].concat(def.targets || []).some((id) => id && String(id) === String(about.id)));
        const first = this.firstFor(this.objectivedefs.filter((def) => names(def) && this.view.byid[def.id]
            && this.view.byid[def.id].status === 'locked'));
        return first && this.lockedwords.comesfirst ? this.lockedwords.comesfirst.replace('{first}', () => first)
            : this.lockedwords[about.slot !== undefined ? 'questionlocked' : 'stationlocked'] || '';
    }

    /**
     * Load the words for a time that never comes; a room whose clock has one shows its texts again with them.
     */
    loadNeverText() {
        if (!this.scenes.some((sc) => sc && sc.clock)) {
            return;
        }
        getString('notimelimit', 'vrroomruntime_builtin').then((text) => {
            this.nevertext = String(text || '');
            if (!this.closed && Object.values(this.clockTimes()).some((t) => t === null)) {
                this.update(false);
            }
            return null;
        }).catch((error) => Log.debug(error));
    }

    /**
     * The position of the first event since the room last started: a house rule's reset, or a rule's start_again.
     *
     * @returns {number}
     */
    roundStart() {
        const reset = this.allEvents().map((e) => e.type === 'rule' && e.verb === 'reset').lastIndexOf(true) + 1;
        return Math.max(reset, this.local && this.local.again ? this.local.again.since : 0);
    }

    /**
     * The facts conditions are held against now (conditions.js): what this student used (since the room last started),
     * the tasks completed, the course activities completed when the room loaded, the house rules of the current
     * room cleared now, the room clock's times and the second of the attempt now.
     *
     * @returns {Object} {used, objectives, activities, rules, items (the ids held now), times, now, round, shuffles}
     */
    conditionFacts() {
        const events = this.allEvents().slice(this.roundStart());
        const used = new Set(events.filter((e) => e.type === 'object' && e.verb === 'interacted').map((e) => e.id));
        const objectives = new Set(((this.view && this.view.objectives) || []).filter((o) => o.status === 'completed')
            .map((o) => o.id));
        const activities = new Set(this.activitiesDone());
        const times = this.clockTimes();
        const now = this.attemptSeconds();
        const items = new Set((this.view && Array.isArray(this.view.items)) ? this.view.items : []);
        const shuffles = (this.local && this.local.shuffles) || {};
        const rules = new Set(rulesOf(this.getScene(this.sceneid)).filter((r) =>
            ruleStatus(r, events, objectives, activities, {times: times, now: now, items: items, shuffles: shuffles}).cleared)
            .map((r) => r.id));
        return {used: used, objectives: objectives, activities: activities, rules: rules, items: items, times: times,
            now: now, round: this.resets() + 1, shuffles: shuffles};
    }

    /**
     * The course activities completed when the room loaded.
     *
     * @returns {number[]} course module ids
     */
    activitiesDone() {
        return (Array.isArray(this.config.activitiesdone) ? this.config.activitiesdone : []).map(Number).filter(Number.isInteger);
    }

    /**
     * Evaluate the events here: in a room with meters or rules on the room clock, up to now (as the server does), so a
     * meter that ran down since the last event, a time that came, and what they did, are seen. Other rooms are
     * evaluated as before.
     *
     * @returns {Object} the evaluation
     */
    evaluateLocal() {
        return evaluate(this.graph, this.allEvents(), this.optionsNow());
    }

    /**
     * The start point the rules would move the visitor to if they used a thing now (or came to an ending). Nothing is recorded.
     *
     * @param {string} id
     * @returns {string|null}
     */
    movesTo(id) {
        const events = this.allEvents();
        const last = events.length ? events[events.length - 1] : {};
        const next = {verb: 'interacted', type: 'object', id: String(id), scene: this.sceneid, t: last.t};
        const moves = evaluate(this.graph, events.concat(next), this.optionsNow()).effects
            .slice(this.local.effects.length).filter((effect) => effect.do === 'teleport' && !effect.character);
        return moves.length ? moves[moves.length - 1].target : null;
    }

    /**
     * The evaluator's options now: the room clock's times (a graph with time_reached rules only) and the moment (with
     * meters or such rules).
     *
     * @returns {Object}
     */
    optionsNow() {
        const options = this.optionsClassify();
        const shared = this.sharedOption();
        const out = this.hasClockWork() ? {...options, now: this.attemptSeconds()} : options;
        return shared ? {...out, shared} : out;
    }

    /**
     * A live room's shared meters (sharedroom.js), or null to leave them: in a room whose meters are for the whole room,
     * the evaluator reads their value from the driver's checkpoints while this visitor is in the live room.
     *
     * @param {Object|null} room
     */
    setSharedRoom(room) {
        this.sharedroom = room && room.active() ? room : null;
        this.sharedpresent = [];
        this.sharedsent = new Set();
    }

    /**
     * This visitor is in a shared live room now (true) or no longer (false): the room meters are the room's while in it.
     *
     * @param {boolean} on
     */
    setSharedPresence(on) {
        if (!this.sharedroom) {
            return;
        }
        const t = this.attemptSeconds();
        const open = this.sharedpresent.length && this.sharedpresent[this.sharedpresent.length - 1][1] === null;
        if (on && !open) {
            this.sharedpresent.push([t, null]);
        } else if (!on && open) {
            this.sharedpresent[this.sharedpresent.length - 1][1] = t;
            this.sharedroom.reset();
        }
    }

    /**
     * The evaluator's shared option (DESIGN-shared-state §5, browser form): the room meters, this visitor's time in the
     * live room and the driver's checkpoints as a track in the attempt's seconds; null outside a shared room.
     *
     * @returns {Object|null}
     */
    sharedOption() {
        if (!this.sharedroom || !this.sharedpresent || !this.sharedpresent.length) {
            return null;
        }
        const start = this.startSeconds();
        const track = {};
        const raw = this.sharedroom.track();
        Object.keys(raw).forEach((id) => {
            track[id] = raw[id].map(([t, ...rest]) => [t - start, ...rest]);
        });
        const objectives = typeof this.sharedroom.objectives === 'function' ? this.sharedroom.objectives() : [];
        const present = this.sharedpresent.map(([a, b]) => [a, b === null ? Infinity : b]);
        // Waiting for the room's values: its meters and counts are held (DESIGN-shared-state, "Reload").
        const hold = typeof this.sharedroom.waiting === 'function' && this.sharedroom.waiting();
        return {meters: this.sharedroom.ids(), objectives, present, track, ...(hold ? {hold: true} : {})};
    }

    /**
     * Send the driver this browser's own part in the room meters: the actions its rules took on them while in the room
     * (each once; graph.js result shared.actions). Only the driver sends what the clock or a threshold did, so a fire
     * crossing a threshold in every browser is not counted once per browser.
     *
     * @param {Object} local An evaluation.
     */
    relayShared(local) {
        if (!this.sharedroom || !local || !local.shared || !Array.isArray(local.shared.actions)) {
            return;
        }
        const drives = typeof this.sharedroom.drives === 'function' && this.sharedroom.drives();
        local.shared.actions.forEach((action) => {
            const key = `${action.i}|${action.n}`;
            if (this.sharedsent.has(key) || (action.cause !== 'event' && !drives)) {
                return;
            }
            this.sharedsent.add(key);
            this.sharedroom.contribute(action);
        });
    }

    /**
     * The evaluator's options for classifying an event: the room clock's times too, in a graph with time_reached rules or
     * with a rule that has a when, and for the latter the course activities completed.
     *
     * @returns {Object}
     */
    optionsClassify() {
        const conditions = this.hasRuleConditions();
        if (!conditions && !this.hasTimeRules()) {
            return this.evaluatoroptions;
        }
        return {...this.evaluatoroptions, times: this.clockTimes(), ...(conditions ? {activities: this.activitiesDone()} : {})};
    }

    /**
     * Whether an id is that of a thing, a zone, a person or a task, too: to hide it hides that, not the meter of the same name.
     *
     * @param {string} id
     * @returns {boolean}
     */
    isOtherId(id) {
        if (!this.otherids) {
            const named = this.scenes.flatMap((scene) => ['zones', 'interactables', 'props', 'characters']
                .flatMap((key) => (scene && Array.isArray(scene[key]) ? scene[key] : []))).concat(this.objectivedefs);
            this.otherids = new Set(named.filter((one) => one).map((one) => String(one.id)));
        }
        return this.otherids.has(id);
    }

    /**
     * The meters to show, with their values now: [{id, name, min, max, shown, hidden, value, thresholds: [{id, at, up}]}].
     *
     * @returns {Object[]}
     */
    getMeters() {
        const values = (this.local && this.local.meters) || {};
        // A room meter whose room's values are not known yet shows waiting (in the live room, before the answer).
        const waiting = !!this.sharedroom && !!this.sharedpresent && this.sharedpresent.length > 0
            && typeof this.sharedroom.waiting === 'function' && this.sharedroom.waiting()
            ? new Set(this.sharedroom.ids()) : new Set();
        const hidden = this.view ? this.view.hidden : new Set();
        return (this.hasMeters() ? this.graph.meters : []).filter((m) => m && typeof m === 'object')
            .map((m) => {
                const min = Number.isFinite(Number(m.min)) ? Number(m.min) : 0;
                const max = Number.isFinite(Number(m.max)) ? Number(m.max) : 100;
                return {
                    id: String(m.id), name: String(m.name || m.id), min, max,
                    shown: ['none', 'bar', 'number'].includes(m.shown) ? m.shown : 'bar',
                    value: Number.isFinite(Number(values[m.id])) ? Number(values[m.id]) : min,
                    waiting: waiting.has(String(m.id)),
                    // Not told of until a rule shows it.
                    hidden: hidden.has(String(m.id)) && !this.isOtherId(String(m.id)),
                    thresholds: (Array.isArray(m.thresholds) ? m.thresholds : []).filter((t) => t && typeof t === 'object')
                        .map((t) => ({id: String(t.id), at: Number(t.at) || 0, up: t.direction === 'up'})),
                };
            });
    }

    /**
     * Re-read the meters now: listeners get {type: 'meters', meters}, and whatever the meters' thresholds did since
     * (a say, a sound, a failed attempt) comes as a change, as an event's effects do. A meter that failed the attempt
     * asks the server, which ends it by its own clock.
     */
    tickMeters() {
        if (this.closed || !this.active || !this.hasClockWork()) {
            return;
        }
        if (this.sharedroom) {
            this.sharedroom.tick();
            this.recheckRoom();
        }
        const local = this.evaluateLocal();
        // A task the room completed (a room count or a room meter reached by the others) is a change too, and so is what a rule
        // shows, hides, gives or takes at once: it has no effect of its own (graph.js runTimed()).
        const standing = (r) => JSON.stringify([Object.entries((r && r.objectives) || {}).map(([id, o]) => [id, o.status]),
            r && r.hidden, r && r.items]);
        if (local.effects.length > this.effectsseen || local.failed !== this.local.failed
                || standing(local) !== standing(this.local)) {
            this.update(true);
        } else {
            this.local = local;
            this.relayShared(local);
            // An open page left alone for over two hours has fewer lines than before (graph.js LONG_STRETCH): what comes
            // next is new all the same.
            this.effectsseen = Math.min(this.effectsseen, local.effects.length);
        }
        if (this.hasMeters()) {
            this.emit({type: 'meters', meters: this.getMeters()});
        }
        if (this.local.failed !== null && this.local.failed !== undefined && !this.failasked) {
            this.failasked = true;
            if (this.preview || !this.config.attemptid) {
                // A preview has no attempt to fail: it stops here, saying why.
                this.markClosed(String(this.local.failed));
            } else {
                this.flush().then(() => this.reconcile()).catch((error) => Log.debug(error));
            }
        }
    }

    /**
     * In a live room, ask the server again when the room moved on since its answer: a fresh answer's statuses stand over
     * the page's own (buildView), and the page of someone who sends nothing would keep them, though a room meter or count
     * went on to complete a task for them (the roles landing re-walk, 2026-12-15). Asked at most every ROOM_RECHECK
     * seconds, until an answer comes from ROOM_RECHECK seconds after the room's last checkpoint.
     */
    recheckRoom() {
        if (this.preview || this.closed || !this.config.attemptid || !this.serverfresh || !this.sharedroom
                || !this.sharedpresent.length || this.sharedpresent[this.sharedpresent.length - 1][1] !== null) {
            return;
        }
        const answered = Number(this.serverstate && this.serverstate.servertime) || 0;
        let latest = 0;
        const track = this.sharedroom.track();
        Object.keys(track).forEach((id) => track[id].forEach((point) => {
            latest = Math.max(latest, Number(point[0]) || 0);
        }));
        const now = Date.now();
        if (!latest || answered >= latest + ROOM_RECHECK || now - (this.roomaskedat || 0) < ROOM_RECHECK * 1000) {
            return;
        }
        this.roomaskedat = now;
        Promise.resolve(this.reconcile()).catch((error) => Log.debug(error));
    }

    /**
     * Start the meter clock (a room with meters or rules on the room clock's times, while a view runs).
     */
    startMeters() {
        if (this.metertimer || !this.hasClockWork() || this.closed) {
            return;
        }
        this.metertimer = window.setInterval(() => this.tickMeters(), METER_INTERVAL);
        this.tickMeters();
    }

    /**
     * Stop the meter clock.
     */
    stopMeters() {
        if (this.metertimer) {
            window.clearInterval(this.metertimer);
            this.metertimer = null;
        }
    }

    /**
     * Re-evaluate and notify listeners about what changed.
     *
     * @param {boolean} fireeffects Whether new effects are passed to listeners.
     * @param {Object[]} [due] Effects kept back until now (late.js).
     */
    update(fireeffects, due = []) {
        const previous = this.view;
        this.local = this.evaluateLocal();
        this.relayShared(this.local);
        let effects = [];
        let again = false;
        // What the room's clock did meanwhile is new to the page whatever the update is for: no tick will find it later.
        if ((fireeffects || this.hasClockWork()) && this.local.effects.length > this.effectsseen) {
            const all = this.local.effects.slice(this.effectsseen);
            again = all.some((effect) => effect.do === 'start_again');
            effects = again ? this.againEffects(all) : this.late.keep(all, previous);
        }
        effects = due.concat(effects);
        this.effectsseen = this.local.effects.length;
        if (this.local.again && this.serverstate && (Number(this.serverstate.round) || 0) < this.local.again.round) {
            // An answer from before the room started again: its tasks and things are of the round that is over.
            this.serverfresh = false;
            this.serverstate = {...this.serverstate, objectives: []};
        }
        this.view = this.buildView();
        const unlocked = [];
        const completed = [];
        const revealed = [];
        this.view.objectives.forEach((o) => {
            const before = previous.byid[o.id];
            const beforestatus = before ? before.status : 'locked';
            if (beforestatus === 'locked' && o.status !== 'locked') {
                unlocked.push(o);
            }
            if (beforestatus !== 'completed' && o.status === 'completed') {
                completed.push(o);
            }
            if (previous.hidden.has(o.id) && !this.view.hidden.has(o.id) && o.status !== 'locked'
                    && !unlocked.includes(o) && !completed.includes(o)) {
                revealed.push(o);
            }
        });
        this.emit({
            type: 'change',
            state: this.view,
            previous: previous,
            unlocked: again ? [] : unlocked,
            completed: completed,
            revealed: again ? [] : revealed,
            effects: effects,
            ...(again ? {again: true} : {}),
        });
    }

    /**
     * The current merged state.
     *
     * @returns {Object}
     */
    getState() {
        return this.view;
    }

    /**
     * A line with the name of the one who says it in front, as a notice shows it ("Ms Okada: Look at the screen.").
     *
     * @param {string|null} id The person's id ('' or null: nobody says it).
     * @param {string} line The line.
     * @returns {string}
     */
    saidBy(id, line) {
        const person = id ? this.scenes.flatMap((s) => (Array.isArray(s.characters) ? s.characters : []))
            .find((c) => c && String(c.id) === String(id)) : null;
        const name = person ? plainText(person.name || '') : '';
        return name ? name + ': ' + line : line;
    }

    /**
     * Find a scene by id.
     *
     * @param {string} sceneid Scene id.
     * @returns {Object|null}
     */
    getScene(sceneid) {
        return this.scenes.find((s) => s.id === sceneid) || null;
    }

    /**
     * Whether the activity's rooms declare items a student can carry (DESIGN-carry-and-show).
     *
     * @returns {boolean}
     */
    hasItems() {
        return this.itemdefs.size > 0;
    }

    /**
     * The items the rooms declare, by id ({id, name, text, icon}; inventory.js itemsOf()).
     *
     * @returns {Map<string, Object>}
     */
    getItemDefs() {
        return this.itemdefs;
    }

    /**
     * The items the student holds now, to show: [{id, name, text (its room clock's times written out), icon}].
     *
     * @returns {Object[]}
     */
    getItems() {
        return heldList((this.view && this.view.items) || [], this.itemdefs, (text) => this.fill(text));
    }

    /**
     * The graph's roles (stage 3): [{id, name, prompt, max, spot, held}], held by the server's word once fresh.
     *
     * @returns {Object[]}
     */
    getRoles() {
        return (this.view && Array.isArray(this.view.roles)) ? this.view.roles : [];
    }

    /**
     * Take a role: records took_role; the evaluators refuse one that is full in the live room or after a part in a
     * task of another role.
     *
     * @param {string} roleid
     * @returns {string} the record()'s status
     */
    takeRole(roleid) {
        return this.record('took_role', 'role', String(roleid), this.sceneid);
    }

    /**
     * The role whose spot this is ("roleplay:<place>:<side>", rolecard.js), or ''.
     *
     * @param {string} spot
     * @returns {string}
     */
    roleAtSpot(spot) {
        const role = this.getRoles().find((r) => r.spot && spotKey(r.spot) === spot);
        return role ? role.id : '';
    }

    /**
     * Show an item to someone in a conversation: records "showed item <id>" in the room that declares it. The server
     * refuses an item not held (it counts for nothing); a rule on it may take the item back.
     *
     * @param {string} itemid The item's id.
     * @returns {string} the record()'s status
     */
    showItem(itemid) {
        return this.record('showed', 'item', String(itemid), showSceneOf(String(itemid), this.sceneid, this.scenes));
    }

    /**
     * A reply that counts was given (its "counts"): "interacted" on '<person>-<name>', once on each line until the room starts
     * again.
     *
     * @param {string} person The person's id.
     * @param {string} name What it counts as.
     * @param {string} line The id of the line it was said on.
     * @param {string|null} sceneid The room.
     * @returns {string} the record()'s status, or 'ignored' for one counted already
     */
    countReply(person, name, line, sceneid) {
        const id = person + '-' + name;
        return this.allEvents().slice(this.roundStart()).some((e) => isCounted(e, id, line)) ? STATUS.IGNORED
            : this.record('interacted', 'object', id, sceneid, line);
    }

    /**
     * Whether something of the room was used (its 'interacted' recorded), on this page or an earlier one of the same attempt; since
     * the room last started, as conditionFacts() counts it.
     *
     * @param {string} id The thing's, a goal's or an ending's id.
     * @returns {boolean}
     */
    wasUsed(id) {
        return this.allEvents().slice(this.roundStart()).some((e) => e.verb === 'interacted' && e.type === 'object' && e.id === id);
    }

    /**
     * How often the room has started again in this attempt: by a house rule, or by a rule's start_again.
     *
     * @returns {number}
     */
    resets() {
        return this.local && this.local.again ? this.local.again.round - 1 :
            this.allEvents().filter((e) => e.type === 'rule' && e.verb === 'reset').length;
    }

    /**
     * Whether a line would come through wrong now: the first time in the attempt, as far as this page and the record know.
     *
     * @param {string} person The person's id.
     * @param {string} line The line's id.
     * @returns {boolean}
     */
    glitchDue(person, line) {
        return !this.glitched.has(person + '\n' + line)
            && !this.allEvents().some((e) => isCounted(e, person + '-' + ASK_AGAIN, line));
    }

    /**
     * Whether a line comes through wrong now (glitchDue()); if so, that was its first time.
     *
     * @param {string} person The person's id.
     * @param {string} line The line's id.
     * @returns {boolean}
     */
    takeGlitch(person, line) {
        const due = this.glitchDue(person, line);
        this.glitched.add(person + '\n' + line);
        return due;
    }

    /**
     * Display name of a statement object, for the statement definition.
     *
     * @param {string} type Object type.
     * @param {string|null} sceneid Scene id.
     * @param {string|null} id Object id.
     * @returns {string}
     */
    nameFor(type, sceneid, id) {
        const scene = this.getScene(sceneid);
        if (!scene) {
            return '';
        }
        if (type === 'scene') {
            return plainText(scene.name);
        }
        if (type === 'item') {
            return plainText(itemName(this.itemdefs, id));
        }
        const lists = {zone: scene.zones, rule: scene.houserules};
        const list = lists[type] || scene.interactables;
        const things = Array.isArray(list) ? list : [];
        const item = things.find((x) => x.id === id)
            || (type === 'object' ? handledBy(things, id) || heldBy(things, id) || doneBy(scene, id) || shadowBy(scene, id)
                || toolBy(scene, id) : null);
        return item ? plainText(item.name || '') : '';
    }

    /**
     * The second in the attempt of an event of this page, in a room that runs down or along by itself: its meters and the room
     * clock's times are then where they are on the server as it comes.
     *
     * @returns {Object} {t}, or nothing
     */
    stamp() {
        return this.hasMeters() || this.hasTimeRules() ? {t: this.attemptSeconds()} : {};
    }

    /**
     * Record a client event: classified locally first, a locked event is neither stored nor sent.
     *
     * @param {string} verb initialized, terminated, entered, exited or interacted.
     * @param {string} type activity, scene, zone or object.
     * @param {string|null} id Object id (the scene id for scene events).
     * @param {string|null} sceneid Scene id.
     * @param {string} [piece] The piece a took or carried event is about (<id> or <id>#<n>); such an event also carries
     *     its time in the attempt (t), as the server gives it, so both evaluators count the same deliveries. Of a reply that
     *     counts: the line it was given on.
     * @returns {string} applied, ignored, locked, refused or closed.
     */
    record(verb, type, id, sceneid, piece = '') {
        if (this.closed) {
            return 'closed';
        }
        const raw = {verb: verb, type: type, id: id, scene: sceneid || null, fraction: null};
        if (piece) {
            raw.related = String(piece);
            raw.t = this.attemptSeconds();
        } else {
            Object.assign(raw, this.stamp());
        }
        const event = normaliseEvent(raw);
        const {status, locked, ran} = weigh(this.graph, this.allEvents(), event, this.optionsClassify());
        if (status === STATUS.LOCKED || (locked && !ran)) {
            return STATUS.LOCKED;
        }
        let statementid = null;
        if (this.queue) {
            const statement = buildStatement(this.config, verb, type, sceneid, id,
                this.nameFor(type, sceneid, id), this.channel, piece);
            statementid = statement.id;
            this.queue.push(statement);
        }
        this.pendingevents.push({event: event, statementid: statementid});
        this.serverfresh = false;
        if (type === 'rule' && verb === 'reset') {
            // The room starts again: what was still to come belongs to what is over.
            this.late.forget();
        }
        if (verb === 'took_role') {
            this.claimpending = true;
        }
        if (verb === 'interacted' && this.refusedby && id === this.refusedby) {
            // Talking to them again: the message has done its work.
            this.refusedby = '';
            this.emit({type: 'refused', name: ''});
        }
        this.update(true);
        this.askAfterTogether(event);
        if (locked) {
            // A rule has heard it (rules_while_locked): the task is locked as before, and the rule has answered.
            this.answeredlocked = String(id);
            Promise.resolve().then(() => {
                this.answeredlocked = '';
                return undefined;
            }).catch((error) => Log.debug(error));
            return STATUS.LOCKED;
        }
        return status;
    }

    /**
     * Whether a rule answers a touch, or a visit, of something whose task is still locked (rules_while_locked): then
     * nothing is said of what comes first. Told now, unless record() has just done so.
     *
     * @param {string} verb entered or interacted.
     * @param {string} type zone or object.
     * @param {string} id Zone or interactable id.
     * @param {string|null} sceneid Scene id.
     * @returns {boolean}
     */
    lockedAnswered(verb, type, id, sceneid) {
        if (this.graph.rules_while_locked !== true) {
            return false;
        }
        const told = this.answeredlocked === String(id);
        if (!told) {
            const event = normaliseEvent({verb: verb, type: type, id: id, scene: sceneid || null, ...this.stamp()});
            if (!weigh(this.graph, this.allEvents(), event, this.optionsClassify()).ran) {
                return false;
            }
            this.record(verb, type, id, sceneid);
        }
        this.answeredlocked = '';
        return true;
    }

    /**
     * Another person's role changed (taken or given up, by the server's word): ask the server again shortly, so the
     * roles panel says who holds a full role (the badge walk, 2026-12-15: a panel offered a role taken 40 s before).
     */
    askAfterRoles() {
        if (this.preview || this.closed || !this.config.attemptid) {
            return;
        }
        window.clearTimeout(this.roletimer);
        this.roletimer = window.setTimeout(() => {
            this.roletimer = null;
            this.flush().then(() => this.reconcile()).catch((error) => Log.debug(error));
        }, ROLE_ASK_MS);
    }

    /**
     * The role this student holds by the server's word ('' for none; this page's own claim is not counted until then).
     *
     * @returns {string}
     */
    serverRole() {
        const roles = this.serverstate && this.serverstate.roles;
        return roles && typeof roles.claimed === 'string' ? roles.claimed : '';
    }

    /**
     * After this visitor's part in a together (stage 4), ask the server again once its window has passed: the group is
     * the server's to judge from everyone's parts, and the other's part may come after this one (DESIGN-shared-state,
     * "Stage 4 contract, part 1").
     *
     * @param {Object} event the event just recorded
     */
    askAfterTogether(event) {
        if (this.preview || !this.config.attemptid || !this.sharedroom) {
            return;
        }
        const nodes = (Array.isArray(this.graph.objectives) ? this.graph.objectives : [])
            .concat((Array.isArray(this.graph.rules) ? this.graph.rules : []).map((rule) => rule && rule.on))
            .filter((node) => node && (node.type === 'together' || node.on === 'together'));
        const within = nodes.filter((node) => ((event.verb === 'interacted' || event.verb === 'took') && event.type === 'object'
                && Array.isArray(node.objects) && node.objects.includes(event.id))
            || (event.verb === 'carried' && event.type === 'zone' && Array.isArray(node.zones) && node.zones.includes(event.id)))
            .map((node) => (Number.isFinite(node.within) ? node.within : 2));
        if (!within.length) {
            return;
        }
        window.clearTimeout(this.togethertimer);
        this.togethertimer = window.setTimeout(() => {
            this.togethertimer = null;
            this.flush().then(() => this.reconcile()).catch((error) => Log.debug(error));
        }, (Math.max(...within) + 1) * 1000);
    }

    /**
     * The attempt can no longer be worked on in this page: stop recording, sending and saving, and
     * tell the listeners once.
     *
     * @param {string|null} failed The room's reason when it failed the attempt.
     */
    markClosed(failed = null) {
        if (this.closed) {
            return;
        }
        this.late.now();
        this.closed = true;
        this.active = false;
        this.destroy();
        // Closed because the room failed the attempt (by its meters, here as on the server): say why, whichever
        // request found it closed.
        const own = this.local ? this.local.failed : null;
        const local = own === null || own === undefined ? null : String(own);
        this.emit({type: 'closed', failed: failed ?? local});
    }

    /**
     * Mark the session closed when a web service error says so, then pass the error on.
     *
     * @param {*} error The rejection value.
     * @returns {Promise} always rejected with error
     */
    checkClosed(error) {
        if (isClosedError(error)) {
            this.markClosed();
        }
        return Promise.reject(error);
    }

    /**
     * Close the room when the state that came with an answer or a hint says the attempt has ended: the answer itself may
     * have failed it (a rule, a meter it emptied).
     *
     * @param {Object} state The attempt state, if any.
     */
    closeIfEnded(state) {
        if (state && state.state && state.state !== 'inprogress') {
            this.markClosed(state.state === 'failed' ? String(this.local.failed || '') : null);
        }
    }

    /**
     * Report a web service error: an error that means the attempt is closed closes the session (the
     * page shows one notice for that) instead of the exception dialog; others get the dialog.
     *
     * @param {*} error The rejection value.
     * @returns {Promise}
     */
    reportError(error) {
        if (isClosedError(error)) {
            this.markClosed();
            return Promise.resolve();
        }
        return Notification.exception(error);
    }

    /**
     * The character a brain runs whose goal or effort ending an event is, or null.
     *
     * @param {Object} event
     * @returns {Object|null}
     */
    brainOf(event) {
        const match = event.verb === 'interacted' && event.type === 'object' ? /^(.+)-(?:goal|effort)$/.exec(event.id) : null;
        const scene = match ? this.getScene(event.scene) : null;
        const people = scene && Array.isArray(scene.characters) ? scene.characters : [];
        return people.find((person) => String(person.id) === match[1] && person.brain) || null;
    }

    /**
     * Handle the result of one statement batch, then reconcile with the server.
     *
     * @param {Object} result {batch, accepted, error}
     * @returns {Promise}
     */
    batchDone(result) {
        let refused = null;
        result.batch.forEach((statement, index) => {
            const position = this.pendingevents.findIndex((p) => p.statementid === statement.id);
            if (position === -1) {
                return;
            }
            const pending = this.pendingevents.splice(position, 1)[0];
            if (result.accepted && result.accepted[index]) {
                this.confirmed.push(pending.event);
            } else {
                refused = this.brainOf(pending.event) || refused;
            }
        });
        if (refused && !isClosedError(result.error)) {
            // The script played, but the server saw no failure of the brain (its module did not load, the network dropped):
            // the ending does not count, and the student is told, not left with a task that quietly comes back.
            this.refusedby = String(refused.id);
            this.emit({type: 'refused', name: plainText(refused.name || '')});
        }
        if (result.error) {
            // A refused batch ("No statement can be processed.") is checked by the reconcile below:
            // the attempt state shows whether the attempt is still open.
            Log.debug(result.error);
            if (isClosedError(result.error)) {
                this.markClosed();
            }
        }
        return this.reconcile();
    }

    /**
     * The server's replay of the live room this attempt is in (vrroomruntime_builtin_room_state), for a driver that
     * started the room afresh; a preview has no attempt, so nothing.
     *
     * @returns {Promise<Object|null>}
     */
    fetchRoom() {
        if (this.preview || this.closed || !this.config.attemptid) {
            return Promise.resolve(null);
        }
        return call('vrroomruntime_builtin_room_state', {attemptid: this.config.attemptid});
    }

    /**
     * Add the conversation endings the server recorded since (a character brain's goal) to this page's events, so that
     * its conditions, meters and rules see them as they see a scripted ending. Only while no event of this page is on its
     * way to the server: the events keep the server's order, and an answer comes after each batch.
     *
     * @param {Object} state The server's state.
     * @returns {boolean} Whether there was a new one.
     */
    takeServerEndings(state) {
        const endings = endingsOf(state);
        if (this.pendingevents.length || endings.length <= this.endingsseen) {
            return false;
        }
        endings.slice(this.endingsseen).forEach((e) => this.confirmed.push(normaliseEvent({verb: 'interacted',
            type: 'object', id: e.id, scene: e.scene, t: Number(e.t), related: e.related})));
        this.endingsseen = endings.length;
        return true;
    }

    /**
     * A character brain's conversation is over with an ending. The server recorded it, so ask for the state once
     * everything of this page is sent. In a teacher's preview nothing is recorded: the ending counts here, as a scripted
     * one does.
     *
     * @param {string} objectid The ending, <character>-<ending>.
     * @param {string} sceneid The character's room.
     * @returns {Promise}
     */
    brainEnded(objectid, sceneid) {
        if (this.preview) {
            this.record('interacted', 'object', objectid, sceneid);
            return Promise.resolve();
        }
        return this.flush().then(() => this.reconcile());
    }

    /**
     * The server counted a communication strategy in a free conversation: ask for the state, so that what a rule does about
     * it (a meter) shows at once. In a preview it counts here.
     *
     * @param {string} person The character's id.
     * @param {string} name What was counted.
     * @param {string} sceneid The character's room.
     * @returns {Promise}
     */
    brainCounted(person, name, sceneid) {
        if (this.preview) {
            this.countReply(person, name, 't' + this.allEvents().length, sceneid);
            return Promise.resolve();
        }
        return this.flush().then(() => this.reconcile());
    }

    /**
     * Fetch the server state and merge it.
     *
     * @returns {Promise}
     */
    reconcile() {
        if (this.preview || this.closed || !this.config.attemptid) {
            this.update(false);
            return Promise.resolve();
        }
        const pendingbefore = this.pendingevents.length;
        this.reconciling = call('mod_vrroom_get_attempt_state', {attemptid: this.config.attemptid})
            .then((state) => {
                if (state && state.state && state.state !== 'inprogress') {
                    // Finished in another tab or by the deadline, or abandoned; or failed by the room (its reason is the
                    // one this page's own evaluation has).
                    this.markClosed(state.state === 'failed' ? String(this.local.failed || '') : null);
                    return state;
                }
                this.setServerState(state, this.pendingevents.length === 0 && pendingbefore === 0);
                // What a new ending does in the room (a line, a sound, a way to another room, a meter) happens now, once.
                this.update(this.takeServerEndings(state));
                this.startTimer();
                return state;
            })
            .catch((e) => {
                Log.debug(e);
                if (isClosedError(e)) {
                    this.markClosed();
                    return;
                }
                this.update(false);
            })
            .then(() => {
                this.reconciling = null;
                return undefined;
            });
        return this.reconciling;
    }

    /**
     * Send everything queued and wait for the reconcile that follows.
     *
     * @returns {Promise<boolean>}
     */
    flush() {
        if (!this.queue) {
            return Promise.resolve(true);
        }
        let flushed = true;
        return this.queue.flush().then((ok) => {
            flushed = ok;
            // Wait for the reconcile that follows, if one is running.
            return this.reconciling;
        }).then(() => flushed);
    }

    /**
     * Start a view: initialized (activity) then entered (scene).
     *
     * @param {string} channel builtin-3d or builtin-list.
     * @param {string} sceneid Scene id.
     */
    start(channel, sceneid) {
        if (this.active) {
            this.stop();
        }
        this.channel = channel;
        this.sceneid = sceneid;
        this.active = true;
        if (this.opening) {
            this.startDue(true);
        }
        this.record('initialized', 'activity', null, null);
        this.record('entered', 'scene', sceneid, sceneid);
        this.startTimer();
        this.startMeters();
    }

    /**
     * Move to another room of the activity: exited (old room), entered (new room).
     *
     * Does nothing while no view runs or when the room does not change.
     *
     * @param {string} sceneid Scene id of the new room.
     */
    setScene(sceneid) {
        if (!this.active || !sceneid || sceneid === this.sceneid) {
            return;
        }
        const old = this.sceneid;
        if (old) {
            this.record('exited', 'scene', old, old);
        }
        this.sceneid = sceneid;
        this.record('entered', 'scene', sceneid, sceneid);
    }

    /**
     * Set the channel later statements report (builtin-3d, builtin-list, builtin-vr, builtin-ar, builtin-mr).
     *
     * @param {string} channel Channel name.
     */
    setChannel(channel) {
        if (channel) {
            this.channel = String(channel);
        }
    }

    /**
     * When the attempt's time runs out, in browser-clock milliseconds.
     *
     * @returns {number|null} null when the attempt has no time limit (and always in a preview).
     */
    getDeadline() {
        const timedue = this.serverstate ? Number(this.serverstate.timedue) || 0 : 0;
        if (this.preview || timedue <= 0) {
            return null;
        }
        return timedue * 1000 - this.clockoffset;
    }

    /**
     * Seconds (not whole) since the attempt started (config.timestart, server time), or since this page started the
     * session when there is none (a preview): an event's t.
     *
     * @returns {number}
     */
    attemptSeconds() {
        const start = Number(this.config.timestart) || 0;
        const seconds = start > 0 ? (Date.now() + this.clockoffset) / 1000 - start : (Date.now() - this.createdat) / 1000;
        // Teacher preview: the clock as the panel moved or held it.
        return Math.max(0, this.previewclock ? this.previewclock.at(seconds) : seconds);
    }

    /**
     * Whole seconds since the attempt started (config.timestart, server time), or since this page
     * started the session when there is none (a preview).
     *
     * @returns {number}
     */
    getElapsed() {
        return Math.floor(this.attemptSeconds());
    }

    /**
     * Whole seconds left until the deadline.
     *
     * @returns {number|null} null when there is no deadline; never below 0.
     */
    getTimeLeft() {
        const deadline = this.getDeadline();
        if (deadline === null) {
            return null;
        }
        return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    }

    /**
     * Start the deadline timer when a view runs and the attempt has a deadline.
     */
    startTimer() {
        if (this.timer || this.timeupsent || !this.active || this.closed || this.getDeadline() === null) {
            return;
        }
        this.timer = window.setInterval(() => this.checkTime(), TIMER_INTERVAL);
        this.checkTime();
    }

    /**
     * Stop the deadline timer.
     */
    stopTimer() {
        if (this.timer) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
    }

    /**
     * Emit timeup once when the time left reaches 0.
     */
    checkTime() {
        if (this.timeupsent || this.closed) {
            this.stopTimer();
            return;
        }
        const left = this.getTimeLeft();
        if (left === null || left > 0) {
            return;
        }
        this.timeupsent = true;
        this.stopTimer();
        this.emit({type: 'timeup'});
    }

    /**
     * Stop a view: exited (scene) then terminated.
     */
    stop() {
        if (!this.active) {
            return;
        }
        this.record('exited', 'scene', this.sceneid, this.sceneid);
        this.record('terminated', 'activity', null, null);
        this.active = false;
        this.stopResume();
        this.stopTimer();
        this.stopMeters();
        if (this.hasMeters()) {
            // What the last step gave: a walk that ends with it has no next turn of the clock to show it.
            this.emit({type: 'meters', meters: this.getMeters()});
        }
        if (this.queue) {
            this.queue.flush();
        }
    }

    /**
     * The visit objective of a zone.
     *
     * @param {string} zoneid Zone id.
     * @returns {Object|null}
     */
    getObjectiveForZone(zoneid) {
        return this.view.objectives.find((o) => o.type === 'visit_zone' && o.zone === zoneid) || null;
    }

    /**
     * The answer_question objective of a slot.
     *
     * @param {number|string} slot Slot number.
     * @returns {Object|null}
     */
    getObjectiveForSlot(slot) {
        const n = Number(slot);
        return this.view.objectives.find((o) => o.type === 'answer_question' && o.slot === n) || null;
    }

    /**
     * Whether an event would find its task still locked.
     *
     * @param {string} verb entered, interacted, took or carried.
     * @param {string} type zone or object.
     * @param {string} id Zone or interactable id.
     * @param {string} [piece] The piece taken or carried.
     * @returns {boolean}
     */
    isLocked(verb, type, id, piece = '') {
        const raw = {verb: verb, type: type, id: id, scene: this.sceneid};
        if (piece) {
            Object.assign(raw, {related: String(piece), t: this.attemptSeconds()});
        }
        return weigh(this.graph, this.allEvents(), normaliseEvent(raw), this.optionsClassify()).locked;
    }

    /**
     * Whether entering the zone would be refused (its objective is still locked).
     *
     * @param {string} zoneid Zone id.
     * @returns {boolean}
     */
    isZoneLocked(zoneid) {
        return this.isLocked('entered', 'zone', zoneid);
    }

    /**
     * Whether interacting with an object would be refused.
     *
     * @param {string} objectid Interactable id.
     * @returns {boolean}
     */
    isObjectLocked(objectid) {
        return this.isLocked('interacted', 'object', objectid);
    }

    /**
     * Whether a question slot can be shown now.
     *
     * @param {number|string} slot Slot number.
     * @returns {boolean}
     */
    isSlotAvailable(slot) {
        if (this.preview) {
            return false;
        }
        const objective = this.getObjectiveForSlot(slot);
        if (objective) {
            return objective.status !== 'locked';
        }
        const question = (this.config.questions || []).find((q) => Number(q.slot) === Number(slot));
        return !!(question && question.available);
    }

    /**
     * Whether a slot's question has been answered.
     *
     * @param {number|string} slot Slot number.
     * @returns {boolean}
     */
    isSlotAnswered(slot) {
        const objective = this.getObjectiveForSlot(slot);
        return !!(objective && objective.status === 'completed');
    }

    /**
     * Fetch a question's HTML. Queued statements are sent first so the server has seen the visit
     * that unlocks the question.
     *
     * @param {number} slot Slot number.
     * @returns {Promise<Object>} {slot, html, javascript, answered}
     */
    getQuestion(slot) {
        if (this.closed) {
            return closedError();
        }
        return this.flush().then(() => call('mod_vrroom_get_question', {
            attemptid: this.config.attemptid,
            slot: Number(slot),
        })).catch((error) => this.checkClosed(error));
    }

    /**
     * A question as plain data (its text and its answers), for a talk that asks it.
     *
     * @param {number} slot Slot number.
     * @returns {Promise<Object>} {supported, multiple, questiontext, choices: [{name, value, label}], answered}
     */
    getQuestionView(slot) {
        if (this.closed) {
            return closedError();
        }
        return this.flush().then(() => call('mod_vrroom_get_question_view', {
            attemptid: this.config.attemptid,
            slot: Number(slot),
        })).catch((error) => this.checkClosed(error));
    }

    /**
     * Submit a question form.
     *
     * @param {number} slot Slot number.
     * @param {HTMLFormElement} form The question form.
     * @returns {Promise<Object>} the web service result plus `answered` and `retry`.
     */
    submitQuestion(slot, form) {
        const responses = [];
        new FormData(form).forEach((value, name) => {
            if (typeof value === 'string') {
                responses.push({name: name, value: value});
            }
        });
        return this.submitResponses(slot, responses);
    }

    /**
     * Submit responses to a question (field names as the question engine posts them).
     *
     * A graded answer is added to the local events with the fraction the server returned; when
     * it falls short of the objective's pass fraction the server has restarted the question
     * (`retry` true) and the local evaluator keeps the objective available, as the server does.
     *
     * @param {number} slot Slot number.
     * @param {Object[]} responses [{name, value}] with string values.
     * @returns {Promise<Object>} the web service result plus `answered` and `retry`.
     */
    submitResponses(slot, responses) {
        const list = (Array.isArray(responses) ? responses : [])
            .filter((r) => r && typeof r.name === 'string')
            .map((r) => ({name: r.name, value: r.value === undefined || r.value === null ? '' : String(r.value)}));
        if (this.closed) {
            return closedError();
        }
        return this.flush()
            .then(() => call('mod_vrroom_submit_question', {
                attemptid: this.config.attemptid,
                slot: Number(slot),
                responses: list,
            }))
            .then((result) => {
                const answered = result.fraction !== null && result.fraction !== undefined;
                if (answered) {
                    this.confirmed.push(normaliseEvent({
                        verb: 'answered', type: 'question', id: String(slot), scene: null, fraction: result.fraction,
                        ...this.stamp(),
                    }));
                }
                if (result.state) {
                    this.setServerState(result.state, this.pendingevents.length === 0);
                }
                this.update(true);
                this.closeIfEnded(result.state);
                return Object.assign({}, result, {answered: answered, retry: !!result.retry});
            }, (error) => this.checkClosed(error));
    }

    /**
     * The hints of an objective released so far.
     *
     * @param {string} objectiveid Objective id.
     * @returns {Object|null} {total, used: [{id, text}]}, or null when the objective has no hints.
     */
    getHints(objectiveid) {
        const id = String(objectiveid);
        if (this.hints.has(id)) {
            const entry = this.hints.get(id);
            return {total: entry.total, used: entry.used.slice()};
        }
        const def = this.objectivedefs.find((o) => o && String(o.id) === id);
        const total = def && Array.isArray(def.hints) ? def.hints.length : 0;
        return total > 0 ? {total: total, used: []} : null;
    }

    /**
     * Ask the server for the next hint of an objective (it costs the hint's penalty).
     *
     * Queued statements are sent first, so the server has seen what unlocked the objective.
     *
     * @param {string} objectiveid Objective id.
     * @returns {Promise<Object>} {hintid, text, hintsused, hintstotal}; text is plain text (use textContent).
     */
    requestHint(objectiveid) {
        if (this.preview || this.closed || !this.config.attemptid) {
            return Promise.reject(new Error('Hints are only available in an attempt.'));
        }
        const id = String(objectiveid);
        return this.flush()
            .then(() => call('mod_vrroom_request_hint', {attemptid: this.config.attemptid, objectiveid: id}))
            .then((result) => {
                const hintid = String(result.hintid);
                this.confirmed.push(normaliseEvent({
                    verb: 'requested', type: 'hint', id: hintid, scene: null, fraction: null, ...this.stamp(),
                }));
                const entry = this.getHints(id) || {total: Number(result.hintstotal) || 0, used: []};
                if (!entry.used.some((h) => h.id === hintid)) {
                    entry.used.push({id: hintid, text: String(result.text || '')});
                }
                entry.total = Number(result.hintstotal) || entry.total;
                this.hints.set(id, entry);
                if (result.state) {
                    this.setServerState(result.state, this.pendingevents.length === 0);
                }
                this.update(true);
                this.closeIfEnded(result.state);
                return {
                    hintid: hintid,
                    text: String(result.text || ''),
                    hintsused: Number(result.hintsused) || entry.used.length,
                    hintstotal: entry.total,
                };
            }, (error) => this.checkClosed(error));
    }

    /**
     * Load the saved position (3D only).
     *
     * @returns {Promise<Object|null>} {scene, position, yaw, key} or null.
     */
    loadResume() {
        if (this.preview || !this.config.resume || !this.config.attemptid) {
            return Promise.resolve(null);
        }
        return call('core_xapi_get_state', {
            component: 'mod_vrroom',
            activityId: this.config.resume.activityid,
            agent: JSON.stringify(this.config.actor),
            stateId: this.config.resume.stateid,
        }).then((json) => {
            if (!json) {
                return null;
            }
            const data = typeof json === 'string' ? JSON.parse(json) : json;
            if (!data || typeof data.scene !== 'string' || !Array.isArray(data.position) || data.position.length !== 3) {
                return null;
            }
            const position = data.position.map(Number);
            if (position.some((v) => !Number.isFinite(v))) {
                return null;
            }
            // The layout key of the room when the position was saved (none in positions saved before keys).
            return {
                scene: data.scene,
                position: position,
                yaw: Number(data.yaw) || 0,
                key: typeof data.key === 'string' ? data.key : '',
            };
        }).catch(() => null);
    }

    /**
     * Save the position every 10 s while a 3D view runs, and when the page is hidden or left.
     *
     * @param {Function} getter Returns {scene, position, yaw, key} (key: the room's layout key), or null.
     */
    startResume(getter) {
        this.stopResume();
        if (this.preview || !this.config.resume || !this.config.attemptid) {
            return;
        }
        this.resumegetter = getter;
        this.resumetimer = window.setInterval(() => {
            if (document.visibilityState === 'hidden') {
                return;
            }
            this.saveResume(false);
        }, RESUME_INTERVAL);
    }

    /**
     * Post the current position as the resume state, unless it is the one saved last.
     *
     * @param {boolean} beacon Send it with navigator.sendBeacon (the page is being hidden or left),
     *     which outlives the page, instead of a normal AJAX call.
     */
    saveResume(beacon) {
        if (this.closed || !this.resumegetter) {
            return;
        }
        let data = null;
        try {
            data = this.resumegetter();
        } catch (e) {
            Log.debug(e);
            return;
        }
        if (!data) {
            return;
        }
        const statedata = JSON.stringify(data);
        if (statedata === this.resumesaved) {
            return;
        }
        const args = {
            component: 'mod_vrroom',
            activityId: this.config.resume.activityid,
            agent: JSON.stringify(this.config.actor),
            stateId: this.config.resume.stateid,
            stateData: statedata,
        };
        if (beacon && navigator.sendBeacon) {
            const url = `${Config.wwwroot}/lib/ajax/service.php?sesskey=${encodeURIComponent(Config.sesskey)}` +
                '&info=core_xapi_post_state';
            const body = JSON.stringify([{index: 0, methodname: 'core_xapi_post_state', args: args}]);
            if (navigator.sendBeacon(url, body)) {
                this.resumesaved = statedata;
            }
            return;
        }
        call('core_xapi_post_state', args).then(() => {
            this.resumesaved = statedata;
            return null;
        }).catch(() => null);
    }

    /**
     * Stop saving the position.
     */
    stopResume() {
        if (this.resumetimer) {
            window.clearInterval(this.resumetimer);
            this.resumetimer = null;
        }
        this.resumegetter = null;
    }

    /**
     * Send everything, trying again for FINISH_WAIT.
     *
     * @returns {Promise} rejected with the errorcode NOT_SENT when something is still unsent then
     */
    async sendAll() {
        const until = Date.now() + FINISH_WAIT;
        while (!(await this.flush()) && !this.closed) {
            if (Date.now() >= until) {
                throw Object.assign(new Error(NOT_SENT), {errorcode: NOT_SENT});
            }
            await new Promise((resolve) => window.setTimeout(resolve, FINISH_PAUSE));
        }
    }

    /**
     * Finish the attempt: stop, send everything, then ask the server to finish. Never finished with steps unsent.
     *
     * @returns {Promise<Object>} {attemptid, state, score, redirecturl}; rejected with NOT_SENT (sendAll())
     */
    finish() {
        if (this.preview || !this.config.attemptid) {
            return Promise.resolve({redirecturl: this.config.finishurl});
        }
        this.stop();
        return this.sendAll()
            .then(() => call('mod_vrroom_finish_attempt', {attemptid: this.config.attemptid}))
            .then((result) => {
                this.closed = true;
                this.queue.forget();
                this.destroy();
                return result;
            }, (error) => this.checkClosed(error));
    }

    // Teacher preview controls (previewstate.js, previewpanel.js). Each works only in a preview, changes only this page's
    // state and sends nothing: a preview session has no statement queue (constructor), and none of these calls the server.

    /**
     * The preview's room clock (made on first use); null in an attempt.
     *
     * @returns {Object|null} previewstate createPreviewClock()
     */
    previewClock() {
        if (!this.preview) {
            return null;
        }
        if (!this.previewclock) {
            this.previewclock = createPreviewClock();
        }
        return this.previewclock;
    }

    /**
     * The real seconds since the preview started (the clock before the teacher's jumps).
     *
     * @returns {number}
     */
    previewRealSeconds() {
        return Math.max(0, (Date.now() - this.createdat) / 1000);
    }

    /**
     * See what the room does now, as the meter clock does: time_reached rules, meters run down, then the panel's views.
     */
    previewSettle() {
        if (this.active && this.hasClockWork()) {
            this.tickMeters();
        } else {
            this.update(true);
        }
    }

    /**
     * Move the preview's room clock on.
     *
     * @param {number} seconds How far.
     * @returns {boolean} whether it moved
     */
    previewJump(seconds) {
        const clock = this.previewClock();
        if (!clock || this.closed) {
            return false;
        }
        clock.jump(seconds);
        this.previewSettle();
        return true;
    }

    /**
     * Hold the preview's room clock, or let it run on.
     *
     * @param {boolean} on Hold it.
     */
    previewHold(on) {
        const clock = this.previewClock();
        if (!clock || this.closed) {
            return;
        }
        if (on) {
            clock.hold(this.previewRealSeconds());
        } else {
            clock.run(this.previewRealSeconds());
        }
    }

    /**
     * A teacher's preview event (graph.js PREVIEW_VERB): a meter set, a task marked done. Kept in this page only.
     *
     * @param {string} type 'meter' or 'objective'.
     * @param {string} id The meter or task.
     * @param {number|null} value The meter's new value.
     * @returns {boolean} whether it was taken
     */
    previewRecord(type, id, value) {
        if (!this.preview || this.closed) {
            return false;
        }
        const event = normaliseEvent({verb: PREVIEW_VERB, type: type, id: id, scene: this.sceneid, fraction: value,
            t: this.attemptSeconds()});
        this.pendingevents.push({event: event, statementid: null});
        this.update(true);
        if (this.hasMeters()) {
            this.emit({type: 'meters', meters: this.getMeters()});
        }
        return true;
    }

    /**
     * Start the preview again: every event of this page forgotten, the room clock back to its start (and running),
     * the tasks, meters, house rules and the rules that fired as when the preview began.
     */
    previewRestart() {
        if (!this.preview || this.closed) {
            return;
        }
        this.late.forget();
        this.confirmed = [];
        this.pendingevents = [];
        this.createdat = Date.now();
        this.previewclock = this.previewclock ? createPreviewClock() : null;
        this.failasked = false;
        this.opening = null;
        this.landing = null;
        this.effectsseen = 0;
        this.glitched = new Set();
        if (this.shuffles.size) {
            // Another draw: what the server said of the first one no longer goes.
            const seed = () => 1 + Math.floor(Math.random() * 0x7ffffffe);
            this.evaluatoroptions = {...this.evaluatoroptions, seeds: {own: seed(), shared: seed()}};
            this.serverfresh = false;
            this.serverstate = {...this.serverstate, objectives: []};
        }
        const view = this.active;
        const sceneid = this.sceneid;
        // Before what the start sets going again: what a rule set turning stops.
        this.emit({type: 'restart'});
        if (view) {
            this.record('initialized', 'activity', null, null);
            this.record('entered', 'scene', sceneid, sceneid);
        }
        this.update(true);
        if (this.hasMeters()) {
            this.emit({type: 'meters', meters: this.getMeters()});
        }
    }

    /**
     * Release timers and listeners.
     */
    destroy() {
        this.stopResume();
        this.stopTimer();
        this.stopMeters();
        window.removeEventListener('pagehide', this.onPageHide);
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        if (this.queue) {
            this.queue.stop();
        }
    }
}

/**
 * Create a session for a launch config.
 *
 * @param {Object} config Launch config.
 * @returns {Session}
 */
export const createSession = (config) => new Session(config);
