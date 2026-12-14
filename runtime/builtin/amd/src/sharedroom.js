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
 * A live room's shared meters (DESIGN-shared-state §3): one fire for the whole room.
 *
 * A meter with scope room (or its synonym shared) has one value for everyone in a live room. The browser that drives
 * the room's world (live/worldsync.js) keeps it: it starts at the meter's start when the room's first visitor comes (a
 * new session of the room, as the server's rebuild starts it) or carries on from what the last driver sent, decays at
 * the meter's rate times the room's time pressure (the gentlest of the people there: tp:<peer> each says theirs, so one
 * student whose teacher switched it off is never hurried by the group, WCAG 2.2.1) and takes everyone's part:
 * madd:/mset:/mdec:<meter> set intents, under the meter's own max_rate bucket as the server's evaluator applies it. It
 * sends a checkpoint in the room's shared state only when something changes (room:rt, the server second since worldsync
 * DAY_EPOCH; rv:<meter> the value x 100; rr:<meter> the decay a second x 1000), from which everyone works the value out
 * at any moment.
 *
 * Every browser keeps the checkpoints it has seen as a track (server second, value, decay a second) that the session's
 * evaluator reads as the room's value while this visitor is there (graph.js evaluate, option shared.track), so its
 * thresholds, effects and bars follow the room's fire. What the browser shows is only shown: grades and a failed attempt
 * are the server's own rebuild from everyone's events (room_timeline.php).
 *
 * Dependency-free (its world comes in options), so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/sharedroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The server second the room's checkpoints are counted from (live/worldsync DAY_EPOCH). */
export const EPOCH = 1767225600;
/** @var {number} How often (s) this browser tells the driver its time pressure. */
export const PRESSURE_EVERY = 10;
/** @var {number} A peer's time pressure not heard again for this long (s) no longer counts. */
export const PRESSURE_STALE = 30;
/** @var {number} A meter with max_rate rises at most max_rate times this many seconds at once (graph.js METER_WINDOW). */
export const METER_WINDOW = 10;
/** @var {number} Most points of a meter's track kept (the oldest go; a session keeps only the last). */
export const MAX_TRACK = 2000;
/** @var {number} Seconds between asks for the server's replay of the room while it has not witnessed this page yet. */
export const SEED_RETRY = 5;
/** @var {number} Seconds after which a driver stops asking and keeps the room it started. */
export const SEED_GIVEUP = 90;

/**
 * Whether a meter is one for the whole room.
 *
 * @param {Object} meter A graph meter.
 * @returns {boolean}
 */
export const isRoomMeter = (meter) => !!meter && typeof meter === 'object' && (meter.scope === 'room'
    || meter.scope === 'shared');

/**
 * The room meters of a graph, normalised: id => {min, max, start, decay, maxRate}.
 *
 * @param {Object} graph
 * @returns {Map}
 */
export const roomMetersOf = (graph) => {
    const out = new Map();
    (graph && Array.isArray(graph.meters) ? graph.meters : []).filter(isRoomMeter).forEach((m) => {
        const id = String(m.id);
        if (out.has(id)) {
            return;
        }
        const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
        const min = num(m.min, 0);
        const max = num(m.max, 100);
        out.set(id, {min, max, start: Math.max(min, Math.min(max, num(m.start, min))), decay: Math.max(0, num(m.decay, 0)),
            maxRate: num(m.max_rate, 0) > 0 ? num(m.max_rate, 0) : null});
    });
    return out;
};

/**
 * The room collect tasks of a graph: the ids of collect tasks with scope room and a zone to deliver into (graph.js and
 * graph_validator accept no other room collect), in graph order, each once.
 *
 * @param {Object} graph
 * @returns {string[]}
 */
export const roomCollectsOf = (graph) => {
    const out = [];
    (graph && Array.isArray(graph.objectives) ? graph.objectives : []).forEach((o) => {
        if (o && typeof o === 'object' && o.type === 'collect' && o.scope === 'room' && typeof o.into === 'string'
                && o.into !== '' && !out.includes(String(o.id))) {
            out.push(String(o.id));
        }
    });
    return out;
};

/**
 * Create a live room's shared meters and room counts (DESIGN-shared-state, "Stage 2 contract"): the driver also keeps
 * each room collect task's count (rc:<task id>, from 0 at a new session), and a follower's own counted delivery for one
 * is a tadd:<task id> intent.
 *
 * Options: graph; serverNow() → the server's clock in seconds (float); selfId() → this browser's peer id;
 * isAuthority() → whether this browser drives the room's world; isShared() → whether the room is shared with others
 * now; share(key, value) (worldsync share: the driver takes its own at once); ownPressure() → this student's time
 * pressure (0..1); fetchRoom() (optional) → a Promise of the server's replay of the room for this attempt
 * (vrroomruntime_builtin_room_state: {ready, time, meters: [{id, value, rate}], counts: [{id, count}]}).
 *
 * A driver that starts the room afresh (no checkpoint from anyone: an empty room, or a reload) asks the server for its
 * replay and carries on from it, so what everyone sees is what the server grades (DESIGN-shared-state, "Reload").
 *
 * @param {Object} o
 * @returns {Object}
 */
export const createSharedRoom = (o) => {
    const meters = roomMetersOf(o.graph);
    const ids = Array.from(meters.keys());
    const cids = roomCollectsOf(o.graph);
    // The driver's run: meter id => {value, rate (a second, before pressure), bucket, filled, t (server second)}.
    let run = null;
    // Time pressure of each peer: peerid => {p, at}.
    const pressures = new Map();
    // Every checkpoint seen: meter id => [[server second, value, decay a second], ...].
    const track = new Map(ids.map((id) => [id, []]));
    // Every room count seen: task id => [[server second, count], ...] (the evaluator's track key o:<task id>).
    const counttrack = new Map(cids.map((id) => [id, []]));
    // The last checkpoint taken: {t, values: {id: value}, rates: {id: rate}} or null.
    let last = null;
    let toldpressure = -Infinity;
    let changed = false;
    // Asking the server for the room: null (not asked), {from, next, busy, done}.
    let seeding = null;
    // Since when this browser has waited for the room's values (server seconds), or null; and whether it gave up.
    let waitfrom = null;
    let gaveup = false;
    // Parts taken while waiting (the driver's own and the followers' intents): [kind, id, value], applied after.
    let held = [];

    /**
     * Ask the server for its replay of the room, while this browser drives a room it started afresh.
     *
     * @param {number} t
     */
    const askServer = (t) => {
        if (typeof o.fetchRoom !== 'function' || !run || !run.fresh) {
            return;
        }
        if (!seeding) {
            seeding = {from: t, next: t, busy: false, done: false};
        }
        if (seeding.done || seeding.busy || t < seeding.next || t - seeding.from > SEED_GIVEUP) {
            if (!seeding.done && t - seeding.from > SEED_GIVEUP) {
                gaveup = true;
            }
            return;
        }
        seeding.busy = true;
        seeding.next = t + SEED_RETRY;
        const asked = seeding;
        Promise.resolve(o.fetchRoom()).then((answer) => {
            asked.busy = false;
            if (asked === seeding && answer && answer.ready) {
                asked.done = true;
                seed(answer);
            }
            return undefined;
        }).catch(() => {
            asked.busy = false;
        });
    };

    const roomPressure = (t) => {
        let p = Math.max(0, Math.min(1, Number(o.ownPressure()) || 0));
        pressures.forEach((entry) => {
            if (t - entry.at <= PRESSURE_STALE) {
                p = Math.min(p, entry.p);
            }
        });
        return p;
    };

    const clamp = (meter, v) => Math.max(meter.min, Math.min(meter.max, v));

    /**
     * Start (or take over) the driver's run: from the last checkpoint, else each meter's start.
     *
     * @param {number} t
     */
    const startRun = (t) => {
        run = new Map();
        // Room counts carry on from the last checkpoint; a new session starts at 0.
        run.counts = new Map(cids.map((id) => [id, last && Number.isInteger(last.counts && last.counts[id])
            ? last.counts[id] : 0]));
        meters.forEach((meter, id) => {
            const from = last && Number.isFinite(last.values[id]) ? last : null;
            // A new session of the room starts at the meter's start, as the server's rebuild does (room_timeline).
            const value = from ? clamp(meter, last.values[id] - (last.rates[id] || 0) * Math.max(0, t - last.t))
                : meter.start;
            run.set(id, {value, rate: from && Number.isFinite(last.base[id]) ? last.base[id] : meter.decay,
                bucket: meter.maxRate === null ? 0 : meter.maxRate * METER_WINDOW, filled: t, t});
        });
        // Started afresh: the server may know the room better (a reload into a session that went on).
        run.fresh = !last;
        changed = true;
    };

    /**
     * Carry on from the server's replay of the room (a driver that started it afresh): the track starts again there.
     *
     * @param {Object} answer room_state {time, meters: [{id, value, rate}], counts: [{id, count}]}
     */
    const seed = (answer) => {
        if (!run || !run.fresh || !o.isAuthority()) {
            return;
        }
        const t = Number(answer.time);
        if (!Number.isFinite(t)) {
            return;
        }
        const cp = {t, values: {}, rates: {}, base: {}, counts: {}};
        (Array.isArray(answer.meters) ? answer.meters : []).forEach((m) => {
            const meter = meters.get(String(m.id));
            if (meter && Number.isFinite(Number(m.value))) {
                cp.values[m.id] = clamp(meter, Number(m.value));
                cp.base[m.id] = Number.isFinite(Number(m.rate)) ? Math.max(0, Number(m.rate)) : meter.decay;
                cp.rates[m.id] = cp.base[m.id];
            }
        });
        (Array.isArray(answer.counts) ? answer.counts : []).forEach((c) => {
            if (cids.includes(String(c.id)) && Number.isInteger(c.count) && c.count >= 0) {
                cp.counts[c.id] = c.count;
            }
        });
        // Meters the server did not name keep the room this browser started.
        run.forEach((state, id) => {
            if (!Number.isFinite(cp.values[id])) {
                cp.values[id] = state.value;
                cp.base[id] = state.rate;
                cp.rates[id] = state.rate;
            }
        });
        cids.forEach((id) => {
            if (!Number.isInteger(cp.counts[id])) {
                cp.counts[id] = run.counts.get(id) || 0;
            }
        });
        last = null;
        track.forEach((list) => {
            list.length = 0;
        });
        counttrack.forEach((list) => {
            list.length = 0;
        });
        keep(cp);
        startRun(Math.max(t, Math.floor(o.serverNow())));
        changed = true;
        release(Math.max(t, Math.floor(o.serverNow())));
    };

    /**
     * Whether the room's values are not known yet: no checkpoint from the server, a driver or this browser's own run
     * (a driver that asks the server publishes nothing until the answer, or until it gives up).
     *
     * @param {number} t
     * @returns {boolean}
     */
    const isWaiting = (t) => {
        if ((!ids.length && !cids.length) || last !== null || gaveup) {
            return false;
        }
        if (waitfrom === null) {
            waitfrom = t;
        }
        if (t - waitfrom > SEED_GIVEUP || (o.isAuthority() && typeof o.fetchRoom !== 'function')) {
            gaveup = true;
            return false;
        }
        return true;
    };

    /**
     * Take the parts held while waiting (the room's values are known now).
     *
     * @param {number} t
     */
    const release = (t) => {
        const parts = held;
        held = [];
        if (!o.isAuthority()) {
            return;
        }
        parts.forEach(([kind, id, value]) => take(kind, id, value, t));
    };

    /**
     * The driver takes one part (a madd/mset/mdec or tadd intent's value).
     *
     * @param {string} kind
     * @param {string} id
     * @param {number} value
     * @param {number} t
     */
    const take = (kind, id, value, t) => {
        if (kind === 'tadd') {
            // One counted delivery (the sender's evaluator counted it; the server's rebuild decides).
            if (value === 1 && cids.includes(id)) {
                if (!run) {
                    startRun(t);
                }
                run.counts.set(id, run.counts.get(id) + 1);
                changed = true;
            }
            return;
        }
        apply(kind, id, value / (kind === 'mdec' ? 1000 : 100), t);
    };

    /**
     * Let the driver's meters run down to a moment.
     *
     * @param {number} t
     */
    const advance = (t) => {
        const p = roomPressure(t);
        run.forEach((state, id) => {
            if (t > state.t) {
                state.value = clamp(meters.get(id), state.value - state.rate * p * (t - state.t));
                state.t = t;
            }
        });
    };

    /**
     * The driver takes a part in a room meter.
     *
     * @param {string} kind madd, mset or mdec
     * @param {string} id
     * @param {number} x amount, value or rate
     * @param {number} t
     */
    const apply = (kind, id, x, t) => {
        const meter = meters.get(id);
        if (!meter || !Number.isFinite(x)) {
            return;
        }
        if (!run) {
            startRun(t);
        }
        advance(t);
        const state = run.get(id);
        if (kind === 'mdec') {
            state.rate = Math.max(0, x);
        } else {
            const old = state.value;
            let next = clamp(meter, kind === 'madd' ? old + x : x);
            if (next > old && meter.maxRate !== null) {
                state.bucket = Math.min(meter.maxRate * METER_WINDOW, state.bucket + meter.maxRate * Math.max(0, t - state.filled));
                state.filled = t;
                const rise = Math.min(next - old, state.bucket);
                state.bucket -= rise;
                next = old + rise;
            }
            state.value = next;
        }
        changed = true;
    };

    /**
     * Keep a checkpoint in the track.
     *
     * @param {Object} cp {t, values, rates, base}
     */
    const keep = (cp) => {
        if (last && cp.t < last.t) {
            return;
        }
        last = cp;
        cids.forEach((id) => {
            const n = cp.counts && cp.counts[id];
            const list = counttrack.get(id);
            const prev = list[list.length - 1];
            if (!Number.isInteger(n) || (prev && prev[1] === n)) {
                return;
            }
            list.push([cp.t, n]);
            if (list.length > MAX_TRACK) {
                list.shift();
            }
        });
        ids.forEach((id) => {
            if (!Number.isFinite(cp.values[id])) {
                return;
            }
            const list = track.get(id);
            const point = [cp.t, cp.values[id], cp.rates[id] || 0];
            const prev = list[list.length - 1];
            if (prev && prev[0] === point[0] && prev[1] === point[1] && prev[2] === point[2]) {
                return;
            }
            list.push(point);
            if (list.length > MAX_TRACK) {
                list.shift();
            }
        });
    };

    const api = {
        /**
         * Whether the room has meters or counts for the whole room, or roles (stage 3: being in the live room decides
         * which roles are held, so its presence is kept).
         *
         * @returns {boolean}
         */
        active: () => ids.length > 0 || cids.length > 0
            || (!!o.graph && Array.isArray(o.graph.roles) && o.graph.roles.length > 0),

        /**
         * Whether this browser drives the room's meters now.
         *
         * @returns {boolean}
         */
        drives: () => !!o.isAuthority() && !!o.isShared(),

        /**
         * The room meters' ids.
         *
         * @returns {string[]}
         */
        ids: () => ids.slice(),

        /**
         * The room collect tasks' ids.
         *
         * @returns {string[]}
         */
        objectives: () => cids.slice(),

        /**
         * This browser's part: an action of its own rules on a room meter (graph.js result shared.actions).
         *
         * @param {Object} action {do: meter_add|meter_set|meter_decay, meter, amount|value|rate}
         */
        contribute(action) {
            if (action && action.do === 'collect' && cids.includes(String(action.objective))) {
                o.share(`tadd:${action.objective}`, 1);
                return;
            }
            if (!action || !meters.has(String(action.meter))) {
                return;
            }
            const kind = {'meter_add': 'madd', 'meter_set': 'mset', 'meter_decay': 'mdec'}[action.do];
            const field = {madd: 'amount', mset: 'value', mdec: 'rate'}[kind];
            const x = Number(field ? action[field] : NaN);
            if (!kind || !Number.isFinite(x)) {
                return;
            }
            o.share(`${kind}:${action.meter}`, Math.round(x * (kind === 'mdec' ? 1000 : 100)));
        },

        /**
         * The driver: someone's part (worldsync onShared).
         *
         * @param {string} peerid
         * @param {string} key
         * @param {*} value
         */
        onShared(peerid, key, value) {
            const t = o.serverNow();
            const colon = key.indexOf(':');
            const kind = key.slice(0, colon);
            const id = key.slice(colon + 1);
            if (kind === 'tp') {
                if (Number.isInteger(value) && value >= 0 && value <= 100) {
                    pressures.set(String(peerid), {p: value / 100, at: t});
                }
                return;
            }
            if (!Number.isInteger(value)) {
                return;
            }
            if (isWaiting(t)) {
                held.push([kind, id, value]);
                return;
            }
            take(kind, id, value, t);
        },

        /**
         * The driver: the room meters as state keys (worldsync sharedKeys). A checkpoint is made only when something
         * changed, so the state is not sent again every turn.
         *
         * @returns {Object}
         */
        sharedKeys() {
            if ((!ids.length && !cids.length) || !o.isAuthority()) {
                return {};
            }
            const t = Math.floor(o.serverNow());
            if (!run) {
                startRun(t);
            }
            askServer(t);
            if (isWaiting(t)) {
                // Nothing to publish yet: everyone waits for the server's room (or this driver's, after SEED_GIVEUP).
                return {};
            }
            if (held.length) {
                release(t);
            }
            const p = roomPressure(t);
            if (changed || !last || Math.abs(roomPressure(last.t) - p) > 1e-9) {
                advance(t);
                const cp = {t, values: {}, rates: {}, base: {}, counts: Object.fromEntries(run.counts)};
                run.forEach((state, id) => {
                    cp.values[id] = Math.round(state.value * 100) / 100;
                    cp.rates[id] = Math.round(state.rate * p * 1000) / 1000;
                    cp.base[id] = state.rate;
                });
                keep(cp);
                changed = false;
            }
            const out = {'room:rt': last.t - EPOCH};
            ids.forEach((id) => {
                out['rv:' + id] = Math.round(last.values[id] * 100);
                out['rr:' + id] = Math.round(last.rates[id] * 1000);
                out['rb:' + id] = Math.round((last.base[id] || 0) * 1000);
            });
            cids.forEach((id) => {
                out['rc:' + id] = last.counts[id] || 0;
            });
            return out;
        },

        /**
         * Everyone: the driver's state (worldsync onSharedState).
         *
         * @param {Object} s
         */
        onSharedState(s) {
            if ((!ids.length && !cids.length) || !Number.isInteger(s['room:rt'])) {
                return;
            }
            const cp = {t: s['room:rt'] + EPOCH, values: {}, rates: {}, base: {}, counts: {}};
            cids.forEach((id) => {
                if (Number.isInteger(s['rc:' + id]) && s['rc:' + id] >= 0) {
                    cp.counts[id] = s['rc:' + id];
                }
            });
            ids.forEach((id) => {
                if (Number.isInteger(s['rv:' + id])) {
                    cp.values[id] = clamp(meters.get(id), s['rv:' + id] / 100);
                    cp.rates[id] = Number.isInteger(s['rr:' + id]) ? Math.max(0, s['rr:' + id] / 1000) : 0;
                    cp.base[id] = Number.isInteger(s['rb:' + id]) ? Math.max(0, s['rb:' + id] / 1000) : meters.get(id).decay;
                }
            });
            if (!o.isAuthority()) {
                // Following: the driver's run is its, and a later driver here carries on from this.
                run = null;
            } else if (run && run.fresh) {
                // Another driver's room came first: it is the room, not the one started here.
                run.fresh = false;
            }
            seeding = seeding || {from: 0, next: Infinity, busy: false, done: true};
            keep(cp);
            release(cp.t);
        },

        /**
         * Each turn: tell the driver this student's time pressure now and then.
         */
        tick() {
            if (!ids.length || !o.isShared()) {
                return;
            }
            const t = o.serverNow();
            if (t - toldpressure >= PRESSURE_EVERY) {
                toldpressure = t;
                o.share(`tp:${o.selfId() || 'me'}`, Math.round(Math.max(0, Math.min(1, Number(o.ownPressure()) || 0)) * 100));
            }
        },

        /**
         * Whether the room's values are not known yet (the meters show waiting, the room's rules and tasks are held).
         *
         * @returns {boolean}
         */
        waiting: () => isWaiting(o.serverNow()),

        /**
         * The room meters' value now, or null before any checkpoint.
         *
         * @param {string} id
         * @returns {number|null}
         */
        valueNow(id) {
            const list = track.get(id) || [];
            const point = list[list.length - 1];
            if (!point) {
                return null;
            }
            return clamp(meters.get(id), point[1] - point[2] * Math.max(0, o.serverNow() - point[0]));
        },

        /**
         * The track of every room meter and room count, for the session's evaluator: {meter id: [[server second,
         * value, rate], ...], 'o:<task id>': [[server second, count], ...]}.
         *
         * @returns {Object}
         */
        track() {
            const out = {};
            track.forEach((list, id) => {
                out[id] = list.slice();
            });
            counttrack.forEach((list, id) => {
                out['o:' + id] = list.slice();
            });
            return out;
        },

        /**
         * Forget the room (left the live room, or another room): the next one starts afresh.
         */
        reset() {
            run = null;
            last = null;
            seeding = null;
            waitfrom = null;
            gaveup = false;
            held = [];
            pressures.clear();
            track.forEach((list) => {
                list.length = 0;
            });
            counttrack.forEach((list) => {
                list.length = 0;
            });
            toldpressure = -Infinity;
        },
    };
    return api;
};
