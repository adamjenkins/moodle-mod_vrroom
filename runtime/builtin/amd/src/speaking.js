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
 * How long somebody moves their mouth and hand with a line: as long as their voice sounds, or, with none to hear, as long as
 * the words take to say. Then they listen, however long the line stands there.
 *
 * @module     vrroomruntime_builtin/speaking
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Saying a line: ms before and after the words, and letters and signs (Chinese, Japanese, Korean) a second. */
const PACE = Object.freeze({base: 400, letters: 13, signs: 6});

/** A voice that sounded for this much of the words' time has said them; a shorter one was not heard (no recording). */
const HEARD = 0.4;

/**
 * How long a line takes to say.
 *
 * @param {string} text
 * @returns {number} ms
 */
export const sayingTime = (text) => {
    const all = Array.from(String(text || ''));
    const signs = all.filter((c) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c)).length;
    return PACE.base + ((all.length - signs) / PACE.letters + signs / PACE.signs) * 1000;
};

/**
 * Who of a room speaks now: one at a time.
 *
 * @param {Function} sounds (id) → whether that person's voice sounds, or is about to
 * @returns {Object} start(person, text): they say this from now on; stop(); tick(nowms): every frame
 */
export const createSpeaking = (sounds) => {
    let now = null;
    const move = (person, on) => {
        if (person.avatar && person.avatar.setTalking) {
            person.avatar.setTalking(on);
        }
    };
    const stop = () => {
        if (now) {
            move(now.person, false);
        }
        now = null;
    };
    return {
        start(person, text) {
            if (now && now.person !== person) {
                stop();
            }
            now = {person: person, takes: sayingTime(text), since: null, sounded: 0};
            move(person, true);
        },
        stop: stop,
        tick(nowms) {
            if (!now) {
                return;
            }
            now.since = now.since === null ? nowms : now.since;
            const lasted = nowms - now.since;
            if (sounds(String(now.person.data.id))) {
                now.sounded = lasted;
            } else if (lasted >= now.takes || now.sounded >= now.takes * HEARD) {
                stop();
            }
        },
    };
};
