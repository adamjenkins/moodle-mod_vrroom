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
 * A question a room's person asks in their talk (a line with "asks": the slot of one of the activity's questions). The
 * person says it in their own words, the question's answers are the replies, and the choice goes to the question engine as an
 * answer at a question mark does: the same marks, the same feedback. Which answer is right never reaches the page before.
 *
 * The answers come as plain text (mod_vrroom_get_question_view, as a headset's panel has them). A question that has none
 * (pictures, several right answers, another type) opens in the page's own panel instead, and the talk goes on once it is answered.
 *
 * @module     vrroomruntime_builtin/talkquestion
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far a mark may be under the one that is needed, for a fraction that was rounded on its way. */
const ROUNDED = 0.00001;

/** @var {string} Where the engine's page says what it thinks of an answer. */
const FEEDBACK = '.specificfeedback, .numpartscorrect, .generalfeedback, .rightanswer';

/**
 * The slot of the question a line asks.
 *
 * @param {Object|null} line A line of a talk.
 * @returns {number} 0: it asks none.
 */
export const asksOf = (line) => (line && Number.isInteger(line.asks) && line.asks > 0 ? line.asks : 0);

/**
 * What the engine's page says about an answer, as plain text.
 *
 * @param {string} html The graded question.
 * @returns {string} '' when it says nothing.
 */
export const feedbackOf = (html) => {
    if (!html || typeof window === 'undefined' || typeof window.DOMParser !== 'function') {
        return '';
    }
    const page = new window.DOMParser().parseFromString(String(html), 'text/html');
    return Array.from(page.querySelectorAll(FEEDBACK)).map((part) => part.textContent.replace(/\s+/g, ' ').trim())
        .filter((words) => words).join(' ');
};

/**
 * The questions of the student's attempt, for the talks of a room.
 *
 * @param {Object} session The session.
 * @returns {Object} {prepare(slot) (it is asked soon: fetch it now), state(slot) → 'open' (to be answered now), 'right' or
 *     'wrong' (answered, no further try), 'locked', or
 *     'preview' (no attempt: nothing to answer), locked(slot) → why, ask(slot) → Promise<{text, choices: [{label, response}]}>
 *     (no choices: only the page can show it), answer(slot, response) → Promise<{right, feedback}> (right null: not graded)}
 */
export const createTalkQuestions = (session) => {
    const taskOf = (slot) => (session.objectivedefs || []).find((o) => o && o.type === 'answer_question'
        && Number(o.slot) === Number(slot)) || null;
    const enough = (slot, fraction) => {
        const task = taskOf(slot);
        const needed = task && typeof task.pass_fraction === 'number' ? task.pass_fraction : 1;
        return Number(fraction) >= needed - ROUNDED;
    };
    // Those fetched and not answered yet, so that the answers stand there as the question is asked.
    const fetched = new Map();
    const fetch = (slot) => {
        const asked = session.getQuestionView(slot).then((view) => ({
            text: String(view.questiontext || ''),
            choices: view.supported && !view.multiple ? view.choices.map((choice) => ({label: String(choice.label),
                response: {name: choice.name, value: choice.value}})) : [],
        }));
        fetched.set(slot, asked);
        // One that failed is fetched again when it is asked.
        asked.catch(() => fetched.delete(slot));
        return asked;
    };
    const questions = {
        prepare: (slot) => {
            if (!fetched.has(slot) && questions.state(slot) === 'open') {
                fetch(slot);
            }
        },
        state: (slot) => {
            if (session.preview) {
                return 'preview';
            }
            if (session.isSlotAnswered(slot)) {
                const last = session.allEvents().filter((e) => e.verb === 'answered' && e.type === 'question'
                    && String(e.id) === String(slot)).pop();
                return last && enough(slot, last.fraction) ? 'right' : 'wrong';
            }
            return session.isSlotAvailable(slot) ? 'open' : 'locked';
        },
        locked: (slot) => session.lockedText({slot: Number(slot)}),
        ask: (slot) => fetched.get(slot) || fetch(slot),
        answer: (slot, response) => session.submitResponses(slot, [response]).then((result) => {
            // Another try has answers of its own.
            fetched.delete(slot);
            return {right: result.answered ? enough(slot, result.fraction) : null, feedback: feedbackOf(result.html)};
        }),
    };
    return questions;
};
