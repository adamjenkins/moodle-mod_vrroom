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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * A canvas somebody paints on: its strokes, what the brush is loaded with, undoing, and keeping it all on the server as it grows.
 * The room (canvasroom-lazy.js) and the close-up (canvasflat-lazy.js) paint on the same one.
 *
 * @module     vrroomruntime_builtin/canvasstore-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {BRUSHES, PAINTS, THIN, MAX_WAY, createPainting, placesOf, workOf} from 'vrroomruntime_builtin/canvaspaint-lazy';
import {isClosedError} from 'vrroomruntime_builtin/util';

/** The limits of the server (painting/strokes.php, scene/room_canvases.php). */
const MAX_POINTS = 1500;
const MAX_ALL_POINTS = 300000;

/** @var {number} A little less than that, so that the server never refuses what the page has taken. */
const FULL = MAX_ALL_POINTS - 1000;
const MAX_STROKES = 3000;
const MAX_BATCH = 60;
const MAX_BATCH_POINTS = 30000;
const BESIDE = 5000;
const MAX_SEED = 2147483646;

/** @var {number} So long (ms) after a stroke it is kept, and after it could not be. */
const KEEP_AFTER = 1200;
const AGAIN_AFTER = 8000;

/** The narrowest and the widest brush, as shares of the canvas's longest side. */
const LEAST = 0.0012;
const MOST = 0.22;

/** @var {number} How many mixing places a palette has. */
export const WELLS = 6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * @param {Object} spec toolrules.js canvasSpec()
 * @param {Object} env {most (pixels), open() → Promise of {width, height, strokes (JSON), finished}, or null where nothing is kept,
 *     keep(from, json, finished) → Promise of {kept}, has(ending), tell(ending), full() (no more fits on it), failed() (it could
 *     not be kept: it is tried again)}
 * @returns {Object}
 */
export const createStudio = (spec, env) => {
    const size = {width: Math.round(spec.width * 10000), height: Math.round(spec.height * 10000), ground: spec.ground,
        surface: spec.surface};
    const longest = () => Math.max(size.width, size.height);
    let painting = createPainting(size, env.most);
    let strokes = [];
    let undone = [];
    let points = 0;
    let finished = false;
    // How many strokes the server has that are still here, and whether it has more, or something else, than it should.
    let kept = 0;
    let stale = false;
    let timer = null;
    let sending = null;
    let closed = false;
    let live = null;
    const listeners = new Set();
    const lying = (all, mine) => (mine ? all.filter(([name]) => mine.includes(name)) : all);
    const brushes = lying(BRUSHES, spec.brushes);
    const paints = spec.paints ? spec.paints.map((colour) => [(PAINTS.find((one) => one[1] === colour.toLowerCase()) || [''])[0],
        colour.toLowerCase()]) : PAINTS;
    const sizes = Object.fromEntries(BRUSHES);
    const settings = {brush: (brushes[0] || ['round'])[0], colour: (paints.find(([, colour]) => colour === '#2a3796')
        || paints[0] || ['', '#1f1d1c'])[1], thick: 80, wells: Array(WELLS).fill('')};

    // (Named before it is made: what is sent and what is asked for call each other.)
    let api = null;
    const told = (what) => listeners.forEach((listener) => listener(what));


    /**
     * Send what the server has not got yet, a piece at a time.
     *
     * @returns {Promise}
     */
    const send = () => {
        clearTimeout(timer);
        timer = null;
        if (closed || sending || !api.loaded || !(stale || kept < strokes.length)) {
            return sending || Promise.resolve();
        }
        const from = kept;
        let sum = 0;
        const batch = [];
        while (from + batch.length < strokes.length && batch.length < MAX_BATCH) {
            const stroke = strokes[from + batch.length];
            sum += stroke.p.length / 4;
            if (batch.length && sum > MAX_BATCH_POINTS) {
                break;
            }
            batch.push(stroke);
        }
        const all = from + batch.length === strokes.length;
        stale = false;
        sending = env.keep(from, JSON.stringify(batch), finished && all).then((answer) => {
            sending = null;
            // (Undone in the meantime: what the server has beyond that goes with the next piece.)
            kept = Math.min(kept, from);
            const has = from + batch.length;
            const same = batch.every((stroke, i) => strokes[from + i] === stroke);
            if (answer.kept < from) {
                kept = answer.kept;
            } else if (kept === from && same) {
                kept = has;
            } else {
                stale = true;
            }
            if (stale || kept < strokes.length) {
                return send();
            }
            return undefined;
        }).catch((error) => {
            sending = null;
            stale = true;
            Log.debug(error);
            if (isClosedError(error)) {
                closed = true;
                return;
            }
            env.failed();
            timer = setTimeout(send, AGAIN_AFTER);
        });
        return sending;
    };

    const later = (ms) => {
        clearTimeout(timer);
        timer = closed ? null : setTimeout(send, ms);
    };
    const changed = () => {
        told('strokes');
        if (env.open) {
            later(KEEP_AFTER);
        }
    };
    const cutTo = (count) => {
        if (kept > count) {
            kept = count;
            stale = true;
        }
    };

    const tellStrokes = () => {
        if (!env.has('begun')) {
            env.tell('begun');
        }
        spec.marks.filter((n) => strokes.length >= n && !env.has(`strokes-${n}`)).forEach((n) => env.tell(`strokes-${n}`));
    };

    api = {
        spec: spec,
        size: size,
        settings: settings,
        brushes: brushes.map(([name]) => name),
        paints: paints,
        loaded: !env.open,

        /** @returns {Object} canvaspaint-lazy.js createPainting() */
        painting: () => painting,

        /** @returns {Object[]} */
        strokes: () => strokes,

        /** The strokes of before, read once. @returns {Promise} */
        load() {
            if (!env.open || api.loading) {
                return api.loading || Promise.resolve();
            }
            api.loading = env.open().then((answer) => {
                const mine = strokes;
                if (answer.width && (answer.width !== size.width || answer.height !== size.height)) {
                    // (Its maker has made the canvas another size since: the painting keeps its own.)
                    size.width = answer.width;
                    size.height = answer.height;
                    painting = createPainting(size, env.most);
                }
                const before = JSON.parse(answer.strokes || '[]');
                strokes = before.concat(mine);
                kept = before.length;
                finished = !!answer.finished;
                points = strokes.reduce((sum, stroke) => sum + workOf(stroke, longest()), 0);
                painting.draw(strokes);
                api.loaded = true;
                told('all');
                if (mine.length) {
                    later(KEEP_AFTER);
                }
                return undefined;
            }).catch((error) => {
                api.loading = null;
                throw error;
            });
            return api.loading;
        },

        /**
         * What the brush does from now on, or the paint.
         *
         * @param {Object} change {brush, colour, thick, size (tenths of a millimetre), share (0 to 1: the size's slider)}
         */
        set(change) {
            if (change.brush) {
                settings.brush = change.brush;
            }
            if (change.colour) {
                settings.colour = change.colour;
                if (settings.brush === 'eraser') {
                    settings.brush = api.brushes.find((name) => name !== 'eraser') || 'round';
                }
            }
            if (Number.isFinite(change.thick)) {
                settings.thick = clamp(Math.round(change.thick), 0, 100);
            }
            if (Number.isFinite(change.share)) {
                sizes[settings.brush] = LEAST * Math.pow(MOST / LEAST, clamp(change.share, 0, 1));
            }
            told('settings');
        },

        /** @returns {number} How wide the brush is, in tenths of a millimetre. */
        width: () => clamp(Math.round(sizes[settings.brush] * longest()), 2, 5000),

        /** @returns {number} The same as a share of its slider. */
        share: () => clamp(Math.log(sizes[settings.brush] / LEAST) / Math.log(MOST / LEAST), 0, 1),

        // Put a paint into a mixing place, or take what is in it.
        well(i, colour) {
            settings.wells[i] = colour;
            told('settings');
        },

        /**
         * A stroke begins.
         *
         * @param {number} x Tenths of a millimetre from the left.
         * @param {number} y From the top.
         * @param {number} q Pressure, 0 to 1.
         * @param {number} a Which way the brush lies, in degrees.
         * @returns {boolean}
         */
        begin(x, y, q, a = 45) {
            if (live) {
                api.end();
            }
            if (strokes.length >= MAX_STROKES || points >= FULL) {
                env.full();
                return false;
            }
            live = {stroke: {b: settings.brush, c: settings.colour, s: api.width(), t: settings.thick,
                w: 1 + Math.floor(Math.random() * (MAX_SEED - 1)), p: []}, x: 0, y: 0, q: -1, way: 0};
            painting.begin(live.stroke);
            api.go(x, y, q, a);
            return true;
        },

        // It goes on.
        go(x, y, q, a = 45) {
            if (!live) {
                return;
            }
            const {stroke} = live;
            const to = [clamp(Math.round(x), -BESIDE, size.width + BESIDE), clamp(Math.round(y), -BESIDE, size.height + BESIDE),
                Math.round(clamp(q, 0, 1) * 100), ((Math.round(a) % 180) + 180) % 180];
            const far = Math.hypot(to[0] - live.x, to[1] - live.y);
            if (stroke.p.length && far < Math.max(3, stroke.s * 0.03) && Math.abs(to[2] - live.q) < 6 && stroke.b !== 'spray') {
                return;
            }
            // (As far as the server takes it: then it goes on as another one, or the painting is full.)
            const way = stroke.p.length ? live.way + far / Math.max(stroke.s, longest() / THIN) : 0;
            if (points + Math.max(stroke.p.length / 4 + 1, Math.ceil(way * 3 / 5)) > FULL) {
                api.end();
                env.full();
                return;
            }
            if (way > MAX_WAY - 1) {
                const last = [live.x, live.y, live.q / 100, a];
                api.end();
                if (api.begin(...last)) {
                    api.go(x, y, q, a);
                }
                return;
            }
            live.way = way;
            stroke.p.push(to[0] - live.x, to[1] - live.y, to[2], to[3]);
            [live.x, live.y, live.q] = to;
            painting.go({x: to[0], y: to[1], q: to[2] / 100, a: to[3] * (Math.PI / 180)});
            told('live');
            if (stroke.p.length / 4 >= MAX_POINTS) {
                // It goes on as another one.
                api.end();
                api.begin(x, y, q, a);
            }
        },

        /** It ends. */
        end() {
            if (!live) {
                return;
            }
            const {stroke} = live;
            live = null;
            strokes.push(stroke);
            points += workOf(stroke, longest());
            undone = [];
            painting.end(strokes.length);
            tellStrokes();
            changed();
        },

        /** @returns {boolean} Whether a stroke is under way. */
        isPainting: () => !!live,

        canUndo: () => strokes.length > 0,
        canRedo: () => undone.length > 0,

        undo() {
            api.end();
            if (!strokes.length) {
                return;
            }
            const last = strokes[strokes.length - 1];
            strokes = strokes.slice(0, -1);
            undone.push(last);
            points -= workOf(last, longest());
            cutTo(strokes.length);
            painting.draw(strokes, true);
            changed();
        },

        redo() {
            const next = undone.pop();
            if (!next) {
                return;
            }
            strokes = strokes.concat([next]);
            points += workOf(next, longest());
            painting.begin(next);
            placesOf(next).forEach((to) => painting.go(to));
            painting.end(strokes.length);
            changed();
        },

        /** Begin again: an empty canvas (one can still undo it, a stroke at a time, with redo). */
        clear() {
            api.end();
            undone = strokes.slice().reverse();
            strokes = [];
            points = 0;
            finished = false;
            cutTo(0);
            painting.draw([]);
            changed();
        },

        /** The visitor says that it is finished. */
        finish() {
            api.end();
            finished = true;
            stale = true;
            env.tell('finished');
            told('finished');
            return env.open ? send() : Promise.resolve();
        },

        /** @returns {boolean} */
        isFinished: () => finished,

        /** Keep it now: the page is left. */
        flush: () => (env.open ? send() : Promise.resolve()),

        /**
         * Hear of changes.
         *
         * @param {Function} listener fn(what): live, strokes, all, settings or finished
         * @returns {Function} Stop.
         */
        on(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    return api;
};

/** Brushes whose edge lies across the way they are drawn, unless the hand says otherwise. */
const ACROSS = ['flat', 'fan', 'dry', 'knife'];

/** @var {number} How far (a share of the canvas's longest side) the hand must go before it is known which way. */
const KNOWN = 0.004;

/**
 * A hand that paints without saying how the brush lies (a mouse, a finger, a ray): the brush's edge follows the way it goes.
 *
 * @param {Object} studio createStudio()
 * @returns {Object} {down(x, y, q, a), move(x, y, q, a), up(), isDown()}: places in tenths of a millimetre; a in degrees, or null
 */
export const createHand = (studio) => {
    let first = null;
    let last = null;
    let down = false;
    const way = {x: 0, y: 0};
    const angle = (given) => {
        if (given !== null) {
            return given;
        }
        if (!ACROSS.includes(studio.settings.brush) || !(way.x || way.y)) {
            return 45;
        }
        return Math.atan2(way.y, way.x) * 180 / Math.PI + 90;
    };
    const begin = (a) => {
        const at = first;
        first = null;
        down = studio.begin(at.x, at.y, at.q, angle(a));
    };
    const hand = {
        down(x, y, q, a = null) {
            way.x = 0;
            way.y = 0;
            first = {x: x, y: y, q: q};
            last = {x: x, y: y, q: q, a: a};
            if (a !== null || !ACROSS.includes(studio.settings.brush)) {
                begin(a);
            }
        },
        move(x, y, q, a = null) {
            if (!last) {
                return;
            }
            const far = Math.hypot(x - last.x, y - last.y);
            if (first && Math.hypot(x - first.x, y - first.y) < Math.max(studio.size.width, studio.size.height) * KNOWN) {
                return;
            }
            const share = first ? 1 : Math.min(1, far / Math.max(1, studio.width() * 0.8));
            if (far > 0) {
                way.x += ((x - last.x) / far - way.x) * share;
                way.y += ((y - last.y) / far - way.y) * share;
            }
            if (first) {
                begin(a);
            }
            last = {x: x, y: y, q: q, a: a};
            if (down) {
                studio.go(x, y, q, angle(a));
            }
        },
        up() {
            if (first) {
                begin(last.a);
            }
            last = null;
            if (down) {
                down = false;
                studio.end();
            }
        },
        isDown: () => !!last,
    };
    return hand;
};
