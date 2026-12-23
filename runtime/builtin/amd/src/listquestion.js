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
 * A question a person asks in their talk (talkquestion.js), in the list view: its answers stand under the line as the replies do.
 * One that has no plain answers is shown whole, as at a station, and the talk goes on once it is answered.
 *
 * @module     vrroomruntime_builtin/listquestion
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Ask a question under a line of the list view.
 *
 * @param {number} slot The question's slot.
 * @param {Object} how {questions (talkquestion.js createTalkQuestions()), said and note (elements: the line, and what is said of
 *     an answer or why there is none), group (holds the answers), home (has the focus until there are answers), words {right,
 *     wrong, failed}, page(host) (shows the whole question in an element), goOn(right, result, from) (the talk goes on;
 *     result: talkquestion.js answer(), or null; from: the element pressed, or the group)}
 * @returns {Object} {check(): the question may have been answered elsewhere, stop(): the talk has gone on without it}
 */
export const askInList = (slot, how) => {
    const {questions, said, note, group, home, words} = how;
    let over = false;
    let busy = false;
    const goOn = (right, result, from) => {
        over = true;
        how.goOn(right, result, from);
    };
    const offer = (answers) => {
        const held = document.activeElement === home;
        group.replaceChildren(...answers.map((answer) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-light btn-sm border';
            button.textContent = answer.label;
            button.addEventListener('click', () => (over || busy ? undefined : answer.press(button)));
            return button;
        }));
        if (held) {
            group.querySelector('button').focus();
        }
    };
    const send = (response, button) => {
        const wait = (on) => {
            busy = on;
            group.querySelectorAll('button').forEach((one) => (one.disabled = on));
        };
        wait(true);
        questions.answer(slot, response).then((result) => {
            if (!over && result.right !== null) {
                goOn(result.right, result, button);
            } else {
                wait(false);
            }
            return undefined;
        }).catch(() => {
            wait(false);
            note.textContent = words.failed;
        });
    };
    const state = questions.state(slot);
    if (state === 'preview') {
        offer([true, false].map((right) => ({label: words[right ? 'right' : 'wrong'],
            press: (button) => goOn(right, null, button)})));
    } else if (state !== 'open') {
        note.textContent = questions.locked(slot);
    } else {
        questions.ask(slot).then((question) => {
            if (over) {
                return undefined;
            }
            said.textContent = said.textContent || question.text;
            if (question.choices.length) {
                offer(question.choices.map((choice) => ({label: choice.label,
                    press: (button) => send(choice.response, button)})));
                return undefined;
            }
            const host = document.createElement('div');
            group.replaceChildren(host);
            how.page(host);
            return undefined;
        }).catch(() => {
            note.textContent = words.failed;
        });
    }
    return {
        check: () => {
            const now = over || busy || state !== 'open' ? '' : questions.state(slot);
            if (now === 'right' || now === 'wrong') {
                goOn(now === 'right', null, group);
            }
        },
        stop: () => {
            over = true;
        },
    };
};
