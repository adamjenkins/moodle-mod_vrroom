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
 * The student's turns by voice in a free talk (characters.js). A press of Speak listens. What was heard goes in the text box,
 * and with automatic sending it is sent a moment later, unless the student touches the box; when the character has answered and
 * their voice has ended, it listens again. That goes on until nothing is heard or the student does something else.
 *
 * @module     vrroomruntime_builtin/talkmic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long (ms) what was heard stands in the box before it is sent. */
export const SEND_AFTER = 1000;
/** @var {number} How long (ms) after the character's voice the microphone opens; and how often it looks if one sounds. */
export const OPEN_AFTER = 300;
/** @var {number} How often (ms) a recording is told to stop until it has: it cannot before the browser has let it begin. */
const STOP_EVERY = 250;

/**
 * The microphone of one talk.
 *
 * @param {Object} options {listen(quiet) → Promise<string> (quiet: hearing nothing is no news to the student), stop() (the
 *     recording ends), heard(words) (put them in the box), send() → bool (send what is in the box), auto() → bool, waits() → bool
 *     (a voice sounds, or the character is thinking), onChange(listening), onKept() (words stand in the box, or nothing was
 *     heard: nothing more happens by itself), timers (optional, {setTimeout, clearTimeout})}
 * @returns {Object} {press() (the button), answered() (the character has said their line), stop() (the student does something
 *     else), touch() (they do something in the box), sent() (they send it themselves), manual() (nothing by itself any more),
 *     close(), listens()}
 */
export const createTalkMic = (options) => {
    const timers = options.timers || globalThis;
    // The recording under way {drop, ending}.
    let run = null;
    // Whether the last line went by itself: then the next recording begins by itself too.
    let goeson = false;
    let sending = null;
    let opening = null;
    let stopping = null;
    let closed = false;

    const listens = () => !!run && !run.ending;
    const clear = () => {
        timers.clearTimeout(sending);
        timers.clearTimeout(opening);
        sending = null;
        opening = null;
    };
    const end = () => {
        options.stop();
        stopping = timers.setTimeout(end, STOP_EVERY);
    };
    const finish = (drop) => {
        clear();
        goeson = false;
        if (!run) {
            return;
        }
        run.drop = run.drop || drop;
        if (!run.ending) {
            run.ending = true;
            end();
            options.onChange(false);
        }
    };
    const settle = (words) => {
        if (closed) {
            return;
        }
        const {drop, ending} = run;
        run = null;
        timers.clearTimeout(stopping);
        goeson = false;
        if (!ending) {
            options.onChange(false);
        }
        if (drop) {
            return;
        }
        if (words) {
            options.heard(words);
        }
        if (!words || ending || !options.auto()) {
            options.onKept();
            return;
        }
        goeson = true;
        sending = timers.setTimeout(() => {
            sending = null;
            goeson = options.send();
        }, SEND_AFTER);
    };
    const start = (quiet) => {
        clear();
        run = {drop: false, ending: false};
        options.onChange(true);
        options.listen(quiet).catch(() => '').then(settle).catch(() => undefined);
    };
    const open = () => {
        opening = timers.setTimeout(() => {
            opening = null;
            if (options.waits()) {
                open();
            } else if (options.auto()) {
                start(true);
            }
        }, OPEN_AFTER);
    };

    return {
        press() {
            if (listens()) {
                // What they have said so far is kept.
                finish(false);
            } else if (!run && !closed) {
                start(false);
            }
        },
        answered() {
            if (goeson && !run && sending === null && opening === null && !closed) {
                open();
            }
        },
        stop: () => finish(true),
        touch() {
            if (sending !== null) {
                clear();
                goeson = false;
            }
        },
        sent() {
            if (sending !== null) {
                clear();
            } else {
                finish(true);
            }
        },
        manual() {
            clear();
            goeson = false;
        },
        close() {
            const listened = listens();
            closed = true;
            run = null;
            clear();
            timers.clearTimeout(stopping);
            if (listened) {
                options.onChange(false);
            }
        },
        listens: listens,
    };
};
