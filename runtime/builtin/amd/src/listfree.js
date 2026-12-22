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
 * A free conversation with a character a character brain runs, in the list view: the character's line, how far the talk
 * has come, and a box for the student's words. The conversation itself is freetalk.js, as in the 3D bubble, so a student
 * who uses the list reaches the same endings, recorded by the server.
 *
 * The lines are not spoken here: a screen reader reads them from the live region they are put in.
 *
 * @module     vrroomruntime_builtin/listfree
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createFreeTalk, cleanLine, MAX_SAY} from 'vrroomruntime_builtin/freetalk';
import {writeGlitch} from 'vrroomruntime_builtin/glitch';

/**
 * Start the conversation in a person's box of the list.
 *
 * @param {Object} options {box (the element to draw in, a live region), load() → Promise of the brain's module, config,
 *     context (freetalk.js), words {thinking, send, saybox, progress}, glitchwords (glitch.js glitchWords()),
 *     onCounted(name) (a strategy the server counted), onEnd(ending) ('goal' or 'effort'),
 *     onFail(error) (the script takes over), timers (optional)}
 * @returns {Object} {close()}
 */
export const createListFree = (options) => {
    const {box, words} = options;
    const said = document.createElement('p');
    said.className = 'mb-1';
    const progress = document.createElement('div');
    progress.className = 'progress mb-1';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', words.progress);
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    const bar = document.createElement('div');
    bar.className = 'progress-bar';
    progress.append(bar);
    const status = document.createElement('p');
    status.className = 'mb-1 text-muted';
    const form = document.createElement('form');
    form.className = 'mb-1';
    form.dataset.region = 'vrroom-list-free';
    const saybox = document.createElement('textarea');
    saybox.className = 'form-control mb-1';
    saybox.rows = 2;
    saybox.maxLength = MAX_SAY;
    saybox.setAttribute('aria-label', words.saybox);
    const send = document.createElement('button');
    send.type = 'submit';
    send.className = 'btn btn-primary btn-sm';
    send.textContent = words.send;
    form.append(saybox, send);
    box.replaceChildren(said, progress, status, form);

    const taking = (on) => {
        saybox.disabled = !on;
        send.disabled = !on;
    };
    const showProgress = (part) => {
        const percent = Math.round(part * 100);
        bar.style.width = percent + '%';
        progress.setAttribute('aria-valuenow', String(percent));
    };
    showProgress(0);

    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn-primary btn-sm mb-1';
    let held = null;
    const showTurn = (turn) => {
        said.textContent = turn.text;
        showProgress(turn.progress);
        if (turn.done !== false) {
            form.remove();
            options.onEnd(turn.done);
            return;
        }
        taking(turn.listen);
        saybox.focus();
    };
    const talk = createFreeTalk({
        load: options.load,
        config: options.config,
        context: options.context,
        timers: options.timers,
        onBusy: (busy) => {
            status.textContent = busy ? words.thinking : '';
            taking(!busy);
        },
        onCounted: options.onCounted,
        onTurn: (turn) => {
            if (turn.glitch) {
                // It comes through wrong: held back until the student answers, as in the 3D bubble (without its pulse).
                held = turn;
                writeGlitch(said, turn.glitch, options.glitchwords);
                again.textContent = options.glitchwords.again;
                box.insertBefore(again, form);
                taking(true);
                again.focus();
                return;
            }
            showTurn(turn);
        },
        onFail: (error) => options.onFail(error),
    });
    const hearAgain = (words) => {
        const turn = held;
        held = null;
        again.remove();
        talk.repair(words).then((repair) => {
            if (words && !repair && !saybox.value) {
                // Something else: theirs to send once they have read the line.
                saybox.value = words;
            }
            return undefined;
        }).catch(() => undefined);
        showTurn(turn);
    };
    again.addEventListener('click', () => (held ? hearAgain('') : null));
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (held) {
            const words = cleanLine(saybox.value);
            if (words) {
                saybox.value = '';
                hearAgain(words);
            }
            return;
        }
        if (talk.say(saybox.value)) {
            saybox.value = '';
        }
    });
    saybox.addEventListener('keydown', (e) => {
        // Enter sends, Shift+Enter starts a new line, as in the 3D bubble.
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            form.requestSubmit();
        }
    });
    talk.begin();
    return {close: () => talk.close()};
};
