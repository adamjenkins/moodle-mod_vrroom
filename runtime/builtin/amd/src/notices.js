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
 * What the room says in writing: every notice stands as long as a learner needs to read it. When the next comes earlier, both
 * stand, the older above; only a third waits. What answers the visitor (a locked door) comes at once. While the visitor is in a
 * talk, what a rule says waits until it is over: it would lie under the talk's card, unread.
 *
 * @module     vrroomruntime_builtin/notices
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How many stand at a time, where the view has no room for more (env.most). */
export const MOST = 2;

/** @var {number} How many may wait for the end of a talk before the oldest minor ones are left out. */
const MOST_WAIT = 3;

/** @var {number} What others say to each other is left out once it has waited so long, in ms: it would come late. */
const TOO_LATE = 15000;

/** Milliseconds to find a notice, for each word, and for each sign of a writing without spaces between words. */
const READ = {find: 1000, word: 400, sign: 200};

/** @var {number} How often it is asked whether a voice has ended, in ms. */
const LISTEN = 250;

/**
 * How long a learner reads a text.
 *
 * @param {string} text
 * @returns {number} ms
 */
export const readingMs = (text) => {
    const signs = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
    const all = String(text || '');
    const words = all.replace(signs, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
    return READ.find + words * READ.word + (all.match(signs) || []).length * READ.sign;
};

/**
 * The notices of one view.
 *
 * @param {Object} env {
 *     show(text, options, gone) → {close(), shorten(on)}: put one below the others; gone() when the visitor closes it,
 *     crowded() → whether those that stand take up too much of the view,
 *     most: how many stand at a time (MOST), least: ms each stands at least, while nothing else comes (0),
 *     stays: they stand until the next one comes,
 *     now() → ms, set(fn, ms), clear(timer): the clock, for tests}
 * @returns {Object} {say(text, options) → fn() → whether it still waits or is still to be read, close(text)};
 *     options: story (a rule says it: it may wait; else it answers the visitor),
 *     sticky (stands until it is closed), holds() → whether a voice still says it; close() without a text closes them all;
 *     still() → whether it is still true: one that is not is dropped while it waits, minor (others say it to each other),
 *     hold(on): the visitor is in a talk, or no longer
 */
export const createNotices = (env) => {
    const now = env.now || (() => Date.now());
    const set = env.set || ((fn, ms) => window.setTimeout(fn, ms));
    const clear = env.clear || ((timer) => window.clearTimeout(timer));
    const most = env.most || MOST;
    let standing = [];
    let waiting = [];
    let held = false;
    const isSpoken = (entry) => !!entry.options.holds && entry.options.holds();
    const isRead = (entry) => now() - entry.since >= entry.needs && !isSpoken(entry);
    const unread = (entry) => () => waiting.includes(entry) || (standing.includes(entry) && !isRead(entry));
    const drop = (entry) => {
        clear(entry.timer);
        standing = standing.filter((other) => other !== entry);
    };
    const leave = (entry) => {
        drop(entry);
        entry.view.close();
    };
    /** Two that take up too much, or more than two: the older ones are a line each. */
    const arrange = () => {
        const older = standing.slice(0, -1);
        standing.forEach((entry) => entry.view.shorten(false));
        older.forEach((entry, i) => {
            if (standing.length - i > most || env.crowded()) {
                entry.view.shorten(true);
            }
        });
    };
    const next = () => {
        waiting = waiting.filter((entry) => (!entry.options.still || entry.options.still())
            && !(entry.options.minor && now() - entry.came > TOO_LATE));
        waiting.splice(0, held ? 0 : Math.max(0, most - standing.length)).forEach(put);
        arrange();
    };
    /** Too many wait for the end of a talk: what others say to each other is left out, the oldest first. */
    const thin = () => {
        while (waiting.length > MOST_WAIT) {
            const at = waiting.findIndex((entry) => entry.options.minor);
            if (at < 0) {
                return;
            }
            waiting.splice(at, 1);
        }
    };
    const watch = (entry, ms) => {
        entry.timer = set(() => {
            if (isSpoken(entry)) {
                watch(entry, LISTEN);
                return;
            }
            if (waiting.length || !(env.stays || entry.options.sticky)) {
                leave(entry);
                next();
            }
        }, ms);
    };
    const begin = (entry) => {
        clear(entry.timer);
        entry.since = now();
        watch(entry, waiting.length ? entry.needs : Math.max(entry.needs, env.least || 0));
    };
    const put = (entry) => {
        entry.view = env.show(entry.text, entry.options, () => {
            leave(entry);
            next();
        });
        standing.push(entry);
        begin(entry);
    };
    return {
        say(text, options = {}) {
            const same = standing.find((entry) => entry.text === text);
            const later = waiting.find((entry) => entry.text === text);
            if (same || later) {
                if (same) {
                    // (A voice may say it again, too.)
                    same.options = options;
                    begin(same);
                } else {
                    later.options = options;
                }
                return unread(same || later);
            }
            const entry = {text: text, options: options, needs: readingMs(text), came: now(), since: 0, timer: null, view: null};
            // What was read makes room; of what answers the visitor only the latest counts.
            standing.filter((one) => isRead(one) || (!options.story && !one.options.story)).forEach(leave);
            if (options.story && (held ? !isSpoken(entry) : waiting.length || standing.length >= most)) {
                waiting.push(entry);
                if (held) {
                    thin();
                }
                // Nobody stands longer than it takes to read while another waits.
                standing.forEach((one) => {
                    clear(one.timer);
                    watch(one, Math.max(0, one.needs - (now() - one.since)));
                });
                next();
                return unread(entry);
            }
            put(entry);
            arrange();
            return unread(entry);
        },

        hold(on) {
            if (on === held) {
                return;
            }
            held = on;
            if (on) {
                const back = standing.filter((entry) => entry.options.story && !isSpoken(entry));
                waiting = back.filter((entry) => !isRead(entry)).concat(waiting);
                back.forEach(leave);
                thin();
            }
            next();
        },

        close(text) {
            const meant = (entry) => text === undefined || entry.text === text;
            waiting = waiting.filter((entry) => !meant(entry));
            standing.filter(meant).forEach(leave);
            next();
        },
    };
};
