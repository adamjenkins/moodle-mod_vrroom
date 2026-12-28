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
 * A free conversation with a room character run by a character brain (vrroomcharacter_*; dev-docs
 * mavr/moodle-vrroomcharacter_ai/DESIGN.md, "The Turn and the free-talk source"), without the bubble's DOM:
 * characters.js draws it.
 *
 * The brain's AMD module exports createSource(config, context), which gives a source {start() → Turn, say(text) → Turn,
 * close(), listen({quiet})? → text (quiet: when nothing is heard it ends without a word to the student), speak(turn)?}.
 * Every call races a timeout; whatever fails (the module, createSource, a
 * start or a say), onFail is called once and the bubble runs the character's scripted dialogue instead. A Turn is
 * checked and normalised before it is shown: its text is plain text, its progress 0..1, its done false, 'goal' or
 * 'effort' (the server records those endings; the browser never sends them).
 *
 * The context the source is given carries hold(promise): while a held promise is pending the timeout is paused (the
 * student reading the AI policy that core asks them to accept), and it starts again in full when the promise settles.
 * hold() gives back the promise, so a source may write `await context.hold(askPolicy())`; a rejection (the policy
 * declined) is the source's own to pass on, and a start that fails runs the script as any other failure.
 *
 * @module     vrroomruntime_builtin/freetalk
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {entryOf, needsTarget} from 'vrroomruntime_builtin/actions';
import {cleanGlitch} from 'vrroomruntime_builtin/glitch';
import {isBrainModule} from 'vrroomruntime_builtin/modulenames';

/** @var {number} How long (ms) the module, the source, a start or a say may take before the script takes over. */
export const TIMEOUT = 45000;
/** @var {number} How long (ms) a recording (listen()) may take. */
export const LISTEN_TIMEOUT = 60000;
/** @var {number} How long (ms) speaking a turn may take at most, however lively, before it is stopped. */
export const SPEAK_TIMEOUT = 90000;
/** @var {number} How long (ms) a voice may stand still before it is stopped, when its source does not say (context.sounding()). */
export const SPEAK_STILL = 5000;
/** @var {number} How long (ms) a voice has whose source tells nothing of it. */
export const SPEAK_UNTOLD = 30000;
/** @var {number} How long (ms) others may be first before the character asks for a moment. */
export const MOMENT_AFTER = 8000;
/** @var {number} After how long a silence (ms) the character goes on by themselves, once, where the brain can. */
export const SILENCE = 25000;
/** @var {number} The most characters of a student's line sent (the web service takes at most 1000). */
export const MAX_SAY = 1000;
/** @var {number} The most characters of a hint shown. */
export const MAX_HINT = 200;
/** @var {string[]} The moods a turn may carry. */
export const MOODS = Object.freeze(['happy', 'sad', 'angry', 'surprised', 'neutral']);
/** @var {RegExp} What the name of a counted strategy looks like (counted::PATTERN). */
const COUNTED = /^[A-Za-z0-9_-]{1,40}$/;
/** @var {Array} What a turn's done may be. */
export const DONE = Object.freeze([false, 'goal', 'effort']);

/**
 * A value, or its rejection when it takes longer than ms.
 *
 * @param {*} value A value or a promise.
 * @param {number} ms Milliseconds.
 * @param {Object} [timers] {setTimeout, clearTimeout} (default the window's).
 * @returns {Promise}
 */
export const withTimeout = (value, ms, timers = globalThis) => new Promise((resolve, reject) => {
    const timer = timers.setTimeout(() => reject(new Error('timed out after ' + ms + ' ms')), ms);
    Promise.resolve(value).then((result) => {
        timers.clearTimeout(timer);
        resolve(result);
        return undefined;
    }, (error) => {
        timers.clearTimeout(timer);
        reject(error);
    }).catch(reject);
});

/**
 * A clock the timeouts of one conversation share: hold(promise) pauses every one of them until the promise settles.
 *
 * @returns {Object} {hold(promise) → the promise, held() → bool, watch(fn) → unwatch()}
 */
export const createClock = () => {
    let holds = 0;
    const watchers = new Set();
    const tell = () => Array.from(watchers).forEach((fn) => fn());
    return {
        hold(promise) {
            holds++;
            tell();
            const release = () => {
                holds--;
                tell();
            };
            Promise.resolve(promise).then(release, release).catch(() => undefined);
            return promise;
        },
        held: () => holds > 0,
        watch(fn) {
            watchers.add(fn);
            return () => watchers.delete(fn);
        },
    };
};

/**
 * A value, or its rejection when it takes longer than ms not counting the time a clock is held: a hold stops the
 * timer, and its end starts it again in full.
 *
 * @param {*} value A value or a promise.
 * @param {number} ms Milliseconds.
 * @param {Object} timers {setTimeout, clearTimeout}.
 * @param {Object} clock createClock().
 * @returns {Promise}
 */
export const withHeldTimeout = (value, ms, timers, clock) => new Promise((resolve, reject) => {
    let timer = null;
    let token = 0;
    let over = false;
    const finish = () => {
        over = true;
        timers.clearTimeout(timer);
        unwatch();
    };
    const arm = () => {
        token++;
        timers.clearTimeout(timer);
        timer = null;
        if (over || clock.held()) {
            return;
        }
        const mine = token;
        timer = timers.setTimeout(() => {
            // A timer that was stopped (by a hold or a later arm) never fires the timeout.
            if (over || mine !== token || clock.held()) {
                return;
            }
            finish();
            reject(new Error('timed out after ' + ms + ' ms'));
        }, ms);
    };
    const unwatch = clock.watch(arm);
    arm();
    Promise.resolve(value).then((result) => {
        if (!over) {
            finish();
            resolve(result);
        }
        return undefined;
    }, (error) => {
        if (!over) {
            finish();
            reject(error);
        }
    }).catch(reject);
});

/**
 * A brain's AMD module. One that did not load (the network dropped) is forgotten, or RequireJS would go on answering with
 * the same failure: the next talk fetches it again. Only a character plugin's own module is asked for.
 *
 * @param {string} name The module's name.
 * @returns {Promise<Object>}
 */
export const loadBrain = (name) => new Promise((resolve, reject) => {
    if (!isBrainModule(name)) {
        reject(new Error('not the module of a character plugin'));
        return;
    }
    window.require([name], resolve, (error) => {
        new Set([name].concat((error && error.requireModules) || [])).forEach((failed) => {
            try {
                window.require.undef(failed);
            } catch (e) {
                // Not known to RequireJS: nothing to forget.
            }
        });
        reject(error);
    });
});

/**
 * The name of a strategy a source counted, or ''.
 *
 * @param {Object|null} result A turn, or the answer to a glitch.
 * @returns {string}
 */
const countedIn = (result) => (result && typeof result.counted === 'string' && COUNTED.test(result.counted)
    ? result.counted : '');

/**
 * Whether a character's brain talks now, or its script though it has a brain. A talk may open differently as the story
 * goes on (a start by condition), and only some openings lead to the script's "goal": the server takes that goal, the
 * brain's too, only at those times. At another time a talk with the brain would lead nowhere, or count too early, so the
 * script says what it has to say then. A script that asks one of the activity's questions on its way is said as it is written:
 * the brain cannot ask it.
 *
 * @param {Object|null} dialogue The character's script {start, lines}.
 * @param {string} line The line it opens with now (characters.js startLineOf()).
 * @returns {boolean} True also when no opening of the script leads to "goal", or it has only one.
 */
export const brainTalks = (dialogue, line) => {
    const lines = (dialogue && dialogue.lines) || {};
    const asks = (from) => {
        const seen = new Set();
        const next = [from];
        while (next.length) {
            const id = next.pop();
            if (!seen.has(id) && lines[id]) {
                seen.add(id);
                if (lines[id].asks) {
                    return true;
                }
                next.push(...(Array.isArray(lines[id].replies) ? lines[id].replies : []).map((reply) => reply.next)
                    .filter((to) => typeof to === 'string'));
            }
        }
        return false;
    };
    const starts = dialogue && Array.isArray(dialogue.start) ? dialogue.start.map((entry) => entry && entry.line) : [];
    const leads = (from) => {
        const seen = new Set();
        const next = [from];
        while (next.length) {
            const id = next.pop();
            const replies = seen.has(id) || !lines[id] || !Array.isArray(lines[id].replies) ? [] : lines[id].replies;
            seen.add(id);
            if (replies.some((reply) => reply.end === 'goal')) {
                return true;
            }
            next.push(...replies.map((reply) => reply.next).filter((to) => typeof to === 'string'));
        }
        return false;
    };
    return !asks(line) && (!starts.length || leads(line) || !starts.some(leads));
};

/**
 * How far a talk has come, checked.
 *
 * @param {*} progress What the source gave.
 * @returns {number} 0..1
 */
const progressIn = (progress) => (Number.isFinite(Number(progress)) ? Math.min(1, Math.max(0, Number(progress))) : 0);

/**
 * How many goals of the talk's list are met, checked.
 *
 * @param {*} goals What the source gave: {met, total}.
 * @returns {Object|null} {met, total}, whole numbers, or null.
 */
const goalsIn = (goals) => (goals && Number.isInteger(goals.met) && Number.isInteger(goals.total) && goals.total >= 1
    && goals.met >= 0 && goals.met <= goals.total ? {met: goals.met, total: goals.total} : null);

/**
 * What a turn of a talk with a list of goals carries more than another: only what it has, so that a turn without them is as
 * it always was.
 *
 * @param {Object} raw What the source gave.
 * @param {boolean} ended Whether the talk reached an ending with it.
 * @returns {Object} {goals: {met, total}, hint (plain text, the room's own: not while the talk ends), over (true: the talk is
 *     over without an ending)}, each only when there
 */
const goalPartsOf = (raw, ended) => {
    const goals = goalsIn(raw.goals);
    const over = !ended && raw.over === true;
    const hint = typeof raw.hint === 'string' && !ended && !over
        ? Array.from(raw.hint.replace(/\s+/g, ' ').trim()).slice(0, MAX_HINT).join('').trim() : '';
    return Object.assign(goals ? {goals: goals} : {}, hint ? {hint: hint} : {}, over ? {over: true} : {});
};

/**
 * The words for a talk's goals and hints, loaded once: {many, one ("{met} of {total} goals"), hint ("Hint: {hint}")}.
 *
 * @param {Function} getStrings core/str's.
 * @returns {Promise<Object>}
 */
export const loadGoalWords = (getStrings) => getStrings([
    {key: 'charactergoals', component: 'vrroomruntime_builtin', param: {met: '{met}', total: '{total}'}},
    {key: 'charactergoalsone', component: 'vrroomruntime_builtin', param: {met: '{met}', total: '{total}'}},
    {key: 'characterhint', component: 'vrroomruntime_builtin', param: '{hint}'},
]).then(([many, one, hint]) => ({many: many, one: one, hint: hint}));

/**
 * How many goals are met, in words.
 *
 * @param {Object} words loadGoalWords()'s; empty until they are there.
 * @param {Object} goals {met, total}
 * @returns {string} "2 of 5 goals"
 */
export const goalText = (words, goals) => ((goals.total === 1 ? words.one : words.many) || '{met} / {total}')
    .replace('{met}', String(goals.met)).replace('{total}', String(goals.total));

/**
 * A hint as the room gives it, so that nobody takes it for the character's words.
 *
 * @param {Object} words loadGoalWords()'s.
 * @param {string} hint The hint.
 * @returns {string} "Hint: ..."
 */
export const hintText = (words, hint) => (words.hint || '{hint}').replace('{hint}', () => hint);

/**
 * How far a turn's talk has come: the goals met of all, else the turn's own progress.
 *
 * @param {Object} turn A normalised turn.
 * @returns {number} Percent.
 */
export const percentOf = (turn) => Math.round((turn.goals ? turn.goals.met / turn.goals.total : turn.progress) * 100);

/**
 * A source's turn, checked: {text, gesture, mood, progress (0..1), done (false|'goal'|'effort'), listen, point (a place's
 * id, only with a gesture made at something: point), glitch ({kind, text, lang}, only when it has one: glitch.js), and of a
 * talk with a list of goals: goals, hint, over (goalPartsOf())}.
 * A point at nothing, or at a place it was not offered, is no gesture.
 *
 * @param {*} raw What the source gave.
 * @param {Set<string>} [places] The ids of the places the source was offered for this turn.
 * @returns {Object} The turn.
 * @throws {Error} When it is not a turn (no text).
 */
export const normaliseTurn = (raw, places = new Set()) => {
    if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string') {
        throw new Error('Not a turn');
    }
    const done = DONE.includes(raw.done) ? raw.done : false;
    const known = typeof raw.gesture === 'string' && !!entryOf('gesture', raw.gesture);
    const points = known && needsTarget(raw.gesture) && typeof raw.point === 'string' && places.has(raw.point);
    const gesture = known && (points || !needsTarget(raw.gesture)) ? raw.gesture : '';
    // A reply that comes through wrong first; text stays the reply itself. Never the last one, whose ending is recorded.
    const parts = goalPartsOf(raw, done !== false);
    const glitch = done || parts.over ? null : cleanGlitch(raw.glitch);
    const counted = countedIn(raw);
    return Object.assign(points ? {point: raw.point} : {}, glitch ? {glitch: glitch} : {}, counted ? {counted: counted} : {}, {
        text: raw.text,
        gesture: gesture,
        mood: MOODS.includes(raw.mood) ? raw.mood : '',
        progress: progressIn(raw.progress),
        done: done,
        listen: !done && !parts.over && raw.listen !== false,
    }, parts);
};

/**
 * A student's line as sent: trimmed, at most MAX_SAY characters (whole characters, not halves of one), '' when empty.
 *
 * @param {*} text What was typed or heard.
 * @returns {string}
 */
export const cleanLine = (text) => Array.from(String(text === null || text === undefined ? '' : text).trim())
    .slice(0, MAX_SAY).join('').trim();

/**
 * A conversation with one brain's source.
 *
 * @param {Object} options {load() → Promise of the brain's AMD module, config (its launch config), context ({cmid,
 *     attemptid, characterid, sceneid, name, preview, places()}; the source gets it with hold(promise) and waiting() added:
 *     others are first, told again and again while it is so; and sounding(seconds): the voice is alive, and its next sign comes
 *     within so many seconds (5 when not said: told again and again while a sound moves on; more while a part of it is fetched, or
 *     for a voice that gives no signs), else it is stopped),
 *     pointable() (the ids of the places offered for this turn), onTurn(turn),
 *     onFail(error, stage ('start' or 'say')), onBusy(busy) (optional), onMoment() (optional: the student has
 *     waited MOMENT_AFTER because others are first; once for each line), timers (optional, {setTimeout, clearTimeout}),
 *     mustListen() (optional: whether the student can only speak: a source that cannot listen fails then),
 *     timeout (optional ms), writing() (optional: whether the student has a line begun; they are not silent then)}
 * @returns {Object} {begin(), say(text) → bool (sent), close(), canListen(), listen(quiet) → Promise<string>, stopListening(),
 *     canHint() → bool, hint() → bool (asked: the character brings up what comes next), stir() (the student does something),
 *     speak(turn) → Promise, over when it was heard, or null, hush() (the room's sound was switched off), isBusy(), isDone()}
 */
export const createFreeTalk = (options) => {
    const timers = options.timers || globalThis;
    const timeout = Number(options.timeout) > 0 ? Number(options.timeout) : TIMEOUT;
    const clock = createClock();
    const timed = (fn) => withHeldTimeout(Promise.resolve().then(fn), timeout, timers, clock);
    let source = null;
    let closed = false;
    let busy = false;
    let done = false;
    let failed = false;

    // The student's silence: its clock, and whether the character has gone on by themselves since they last said something.
    let silence = null;
    let wenton = false;
    const listening = () => {
        timers.clearTimeout(silence);
        silence = null;
        if (closed || failed || done || busy || wenton || !source || typeof source.goOn !== 'function') {
            return;
        }
        silence = timers.setTimeout(() => {
            if (closed || failed || done || busy || wenton) {
                return;
            }
            if (typeof options.writing === 'function' && options.writing()) {
                listening();
                return;
            }
            wenton = true;
            // Nobody waits for it: what fails here changes nothing, and what comes after the student's own line is dropped.
            withTimeout(Promise.resolve().then(() => source.goOn()), timeout, timers).then((raw) => {
                if (raw && raw.text && wenton && !busy && !closed && !failed) {
                    options.onTurn(normaliseTurn(raw));
                }
                return undefined;
            }).catch(() => undefined);
        }, SILENCE);
    };

    // Since when the student waits for an answer, and whether they were asked for a moment.
    let since = 0;
    let asked = false;
    // The voice that speaks now: gives it so many milliseconds until its next sign.
    let lives = () => undefined;
    let speaking = false;

    const setBusy = (on) => {
        busy = on;
        since = Date.now();
        asked = false;
        if (typeof options.onBusy === 'function' && !closed) {
            options.onBusy(on);
        }
    };
    const closeSource = () => {
        if (source && typeof source.close === 'function') {
            try {
                source.close();
            } catch (e) {
                // A source that throws on close changes nothing: the conversation is over either way.
            }
        }
    };
    const fail = (error, stage) => {
        setBusy(false);
        if (closed || failed) {
            return;
        }
        failed = true;
        closeSource();
        options.onFail(error, stage);
    };
    const othersFirst = () => {
        if (!busy || asked || closed || failed || Date.now() - since < MOMENT_AFTER) {
            return;
        }
        asked = true;
        if (typeof options.onMoment === 'function') {
            options.onMoment();
        }
    };
    const tellCounted = (name) => {
        if (name && typeof options.onCounted === 'function') {
            options.onCounted(name);
        }
    };
    const take = (turn) => {
        setBusy(false);
        if (closed || failed) {
            return;
        }
        done = turn.done !== false || turn.over === true;
        options.onTurn(turn);
        tellCounted(turn.counted);
        if (!speaking) {
            listening();
        }
    };
    const ask = (fn) => timed(fn).then((turn) => normaliseTurn(turn,
        typeof options.pointable === 'function' ? options.pointable() : undefined));

    return {
        begin() {
            setBusy(true);
            timed(() => options.load())
                .then((module) => {
                    if (!module || typeof module.createSource !== 'function') {
                        throw new Error('The brain module has no createSource()');
                    }
                    const context = Object.assign({}, options.context || {}, {hold: (promise) => clock.hold(promise),
                        waiting: othersFirst, sounding: (seconds) => lives(Number(seconds) > 0 ? seconds * 1000 : SPEAK_STILL)});
                    return timed(() => module.createSource(options.config || {}, context));
                })
                .then((made) => {
                    if (!made || typeof made.start !== 'function' || typeof made.say !== 'function') {
                        throw new Error('The brain gave no source');
                    }
                    source = made;
                    if (closed) {
                        closeSource();
                        return null;
                    }
                    if (typeof options.mustListen === 'function' && options.mustListen() && typeof source.listen !== 'function') {
                        throw new Error('The brain cannot listen');
                    }
                    return ask(() => source.start());
                })
                .then((turn) => (turn ? take(turn) : null))
                .catch((error) => fail(error, 'start'));
        },
        say(text) {
            const line = cleanLine(text);
            if (line === '' || busy || done || closed || failed || !source) {
                return false;
            }
            setBusy(true);
            wenton = false;
            ask(() => source.say(line)).then(take).catch((error) => fail(error, 'say'));
            return true;
        },
        canHint() {
            return !!source && typeof source.hint === 'function' && !closed && !failed && !done;
        },
        hint() {
            if (busy || !this.canHint()) {
                return false;
            }
            setBusy(true);
            wenton = false;
            ask(() => source.hint()).then(take).catch((error) => fail(error, 'say'));
            return true;
        },
        stir() {
            if (silence !== null) {
                listening();
            }
        },
        /**
         * The student's answer to a glitch: the brain says whether they asked for the line again, and counts it. Nothing
         * waits for it: the caller has the line.
         *
         * @param {string} text What they said; '' for the button.
         * @returns {Promise<boolean>} Whether they asked for the line again; false when it cannot be known.
         */
        repair(text) {
            if (!source || typeof source.repair !== 'function') {
                return Promise.resolve(text === '');
            }
            return withTimeout(Promise.resolve().then(() => source.repair(text)), timeout, timers).then((result) => {
                tellCounted(countedIn(result));
                return !!(result && result.repair);
            }).catch(() => text === '');
        },
        close() {
            if (closed) {
                return;
            }
            closed = true;
            timers.clearTimeout(silence);
            closeSource();
        },
        canListen() {
            return !!source && typeof source.listen === 'function' && !closed && !failed;
        },
        listen(quiet = false) {
            if (!this.canListen()) {
                return Promise.reject(new Error('This character cannot listen'));
            }
            timers.clearTimeout(silence);
            return withTimeout(Promise.resolve().then(() => source.listen({quiet: quiet})), LISTEN_TIMEOUT, timers).then(cleanLine)
                .finally(listening);
        },
        stopListening() {
            if (source && typeof source.listen === 'function' && typeof source.listen.stop === 'function') {
                try {
                    source.listen.stop();
                } catch (e) {
                    // Nothing to stop.
                }
            }
        },
        speak(turn) {
            if (!source || typeof source.speak !== 'function' || closed || failed) {
                return null;
            }
            return new Promise((resolve) => {
                let sign = null;
                let most = null;
                const mine = (ms) => {
                    timers.clearTimeout(sign);
                    sign = timers.setTimeout(stop, ms);
                };
                const over = () => {
                    timers.clearTimeout(sign);
                    timers.clearTimeout(most);
                    if (lives === mine) {
                        lives = () => undefined;
                        speaking = false;
                        listening();
                    }
                    resolve();
                };
                // Never let go while it may still sound: the next voice would speak over it, and the sound switch not reach it.
                const stop = () => {
                    const newest = lives === mine;
                    over();
                    if (newest && !closed) {
                        this.hush();
                    }
                };
                lives = mine;
                speaking = true;
                timers.clearTimeout(silence);
                most = timers.setTimeout(stop, SPEAK_TIMEOUT);
                mine(SPEAK_UNTOLD);
                // Called at once (a browser's voice may need the student's own action, this tick) and never waited on: a voice
                // that hangs (Firefox speechSynthesis) must not hold the conversation.
                try {
                    Promise.resolve(source.speak(turn)).then(over).catch(over);
                } catch (e) {
                    over();
                }
            });
        },
        hush() {
            if (source && typeof source.hush === 'function') {
                source.hush();
            }
        },
        isBusy() {
            return busy;
        },
        isDone() {
            return done;
        },
    };
};
