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
 * The voices of a room's script: a character brain that can read aloud (brain::reader(), in the launch data as `reader`) is
 * told which stored line is on the screen. Without one, or when it fails, the room is as silent as before.
 *
 * @module     vrroomruntime_builtin/voices
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';

/**
 * The id of a line somebody says, found by its words: the room's own words between the lines (the way somewhere, what to do
 * next) are nobody's line.
 *
 * @param {Object|null} dialogue {lines}
 * @param {string} text The words as shown
 * @param {Function} [fill] As scriptedSource()'s
 * @param {boolean} [glitch] They are the words of a line as it comes through wrong
 * @returns {string} '' for none
 */
export const lineIdOf = (dialogue, text, fill = (words) => words, glitch = false) => {
    const wordsOf = (line) => (glitch ? line.glitch && line.glitch.text : line.text);
    const found = Object.entries((dialogue && dialogue.lines) || {})
        .find(([, line]) => line && wordsOf(line) && fill(String(wordsOf(line))) === text);
    return found ? found[0] : '';
};

/** @var {number} Metres within which somebody who calls out is as loud as in a talk. */
const NEAR = 2.5;
/** @var {number} Metres from which on they grow no quieter. */
const FAR = 20;
/** @var {number} How loud they are then: heard, over the sounds of a room. */
const QUIETEST = 0.35;
/** @var {number} Milliseconds a call may wait for the one who speaks; after that its moment is gone. */
const PATIENCE = 20000;

/**
 * How loud somebody is who calls out.
 *
 * @param {number} metres How far away they stand.
 * @returns {number} 1 .. QUIETEST
 */
export const loudnessAt = (metres) => {
    const far = Math.min(1, Math.max(0, (metres - NEAR) / (FAR - NEAR)));
    return Math.round((1 - far * (1 - QUIETEST)) * 100) / 100;
};

/**
 * Which action of its rule a line somebody calls out comes from.
 *
 * @param {Object[]} rules The graph's rules.
 * @param {Object} effect {rule, target, text}
 * @returns {number} Its place among the rule's actions, -1 for none
 */
export const actionOf = (rules, effect) => {
    const rule = (rules || []).find((one) => one.id === effect.rule);
    return ((rule && rule.actions) || []).findIndex((action) => action.do === 'say'
        && String(action.character || '') === String(effect.target) && action.text === effect.text);
};

/**
 * The voices of one page. One speaks at a time: a line of the student's talk stops who speaks, a call waits.
 *
 * @param {Object|null} reader The launch data's {module, config}
 * @param {Object} env {load(module name) → Promise of its module, cmid, attemptid, rules (the graph's), muted() (the sound switch),
 *     onMuted(fn) → stops following it (optional), fill(text) (optional)}
 * @returns {Object} line({id, dialogue}, text, manner): somebody says this in a talk now; manner is '', 'slower', or the kind of a
 *     glitch whose words these are; free(id, start() → Promise, hush()): a free talk speaks by itself; call(effect, metres): a
 *     rule's say action has somebody call out → fn() → whether it is
 *     still to be heard; speaks(id): whether their line of a talk sounds, or is being fetched;
 *     sounds(): whether anybody's does; stop(): the talk is over; room(ids): another room, with these people; dispose()
 */
export const createVoices = (reader, env) => {
    let loading = null;
    let speaker = null;
    let turn = 0;
    // Who speaks now {who, talk}, and the calls that wait [{who, since, read}].
    let now = null;
    let calls = [];
    const able = () => !!(reader && reader.module) && !env.muted();
    const load = () => {
        loading = loading || env.load(reader.module).then((module) => {
            speaker = module.createReader(reader.config || {}, {cmid: env.cmid, attemptid: env.attemptid});
            return speaker;
        }).catch((error) => {
            // Fetched again with the next line.
            loading = null;
            throw error;
        });
        return loading;
    };
    const quiet = () => {
        turn++;
        if (now) {
            now.over();
        }
        if (now && now.hush) {
            now.hush();
        }
        now = null;
        if (speaker) {
            speaker.stop();
        }
    };
    const speak = (who, talk, read, hush = null, over = () => undefined) => {
        quiet();
        const mine = turn;
        now = {who: who, talk: talk, hush: hush, over: over};
        const reading = hush ? Promise.resolve(read()) : load().then((voice) => (mine === turn ? read(voice) : null));
        reading.catch((error) => Log.debug(error)).then(() => {
            if (mine === turn) {
                now = null;
                over();
                callNext();
            }
            return undefined;
        }).catch(() => undefined);
    };
    const keepCalls = (keep) => {
        calls.filter((call) => !keep(call)).forEach((call) => call.over());
        calls = calls.filter(keep);
    };
    const callNext = () => {
        keepCalls((call) => Date.now() - call.since < PATIENCE);
        const call = now ? null : calls.shift();
        if (call) {
            speak(call.who, false, call.read, null, call.over);
        }
    };
    const silence = () => {
        keepCalls(() => false);
        quiet();
    };
    const unfollow = typeof env.onMuted === 'function' ? env.onMuted((muted) => (muted ? silence() : undefined)) : null;
    return {
        line(character, text, manner = '') {
            const id = text && able() ? lineIdOf(character.dialogue, text, env.fill, !['', 'slower'].includes(manner)) : '';
            if (id) {
                speak(String(character.id), true, (voice) => voice.read(String(character.id), id, manner));
            } else {
                quiet();
                callNext();
            }
        },
        free(who, start, hush) {
            if (env.muted()) {
                quiet();
                return;
            }
            speak(String(who), true, start, hush);
        },
        call(effect, metres) {
            const action = effect.target && able() ? actionOf(env.rules, effect) : -1;
            let heard = action < 0;
            if (action >= 0) {
                calls.push({who: String(effect.target), since: Date.now(), over: () => {
                    heard = true;
                }, read: (voice) => voice.call(effect.rule, action, loudnessAt(metres))});
                callNext();
            }
            return () => !heard;
        },
        sounds: () => !!now,
        speaks: (id) => !!now && now.talk && now.who === String(id),
        stop() {
            if (now && now.talk) {
                quiet();
            }
            callNext();
        },
        room(ids) {
            keepCalls((call) => ids.includes(call.who));
            if (now && !ids.includes(now.who)) {
                quiet();
            }
            callNext();
        },
        dispose() {
            silence();
            if (unfollow) {
                unfollow();
            }
        },
    };
};
