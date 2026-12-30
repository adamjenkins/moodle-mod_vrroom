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
 * A line somebody in the room says that nobody asked for, while the visitor talks to somebody else (characters.js warn()):
 * a small caption by its speaker's head, for as long as it takes to read, so the open conversation goes on where it was.
 * Clicks pass through it. Several at once wait for each other. A line in passing (rounds.js) shows here too.
 *
 * @module     vrroomruntime_builtin/aside
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Longest a caption stands (ms). */
const MOST = 20000;

/**
 * @param {HTMLElement|null} stage What the caption is placed in.
 * @param {Function} readingTime (text) → ms.
 * @param {Function} [onSay] (person, gesture): their line shows now.
 * @returns {Object} {element, say(person, text, gesture, to, turns), speaker() (whose caption shows, or null), to(),
 *     tick(nowms, waits), clear(person), remove()}
 */
export const createAside = (stage, readingTime, onSay = () => null) => {
    const element = document.createElement('div');
    element.className = 'vrroom-npc-aside d-none';
    element.dataset.region = 'vrroom-npc-aside';
    // Said through a live region of its own: the talk's next line goes to the room's in the same moment, which holds one text.
    element.setAttribute('aria-hidden', 'true');
    const name = document.createElement('strong');
    const text = document.createElement('span');
    element.append(name, text);
    const spoken = document.createElement('p');
    spoken.className = 'visually-hidden';
    spoken.setAttribute('aria-live', 'polite');
    if (stage) {
        stage.appendChild(element);
        stage.appendChild(spoken);
    }
    let lines = [];
    let until = 0;
    let before = 0;

    const next = () => {
        until = 0;
        element.classList.toggle('d-none', !lines.length);
        if (lines.length) {
            name.textContent = lines[0].person.name;
            text.textContent = lines[0].text;
            if (lines[0].turns) {
                onSay(lines[0].person, lines[0].gesture);
            }
        }
        spoken.textContent = lines.length ? lines[0].person.name + ': ' + lines[0].text : '';
    };
    return {
        element: element,
        // (turns: false for whoever goes on with what they do as they say it.)
        say(person, line, gesture = '', to = '', turns = true) {
            lines.push({person: person, text: line, gesture: String(gesture || ''), to: String(to || ''), turns: turns});
            if (lines.length === 1) {
                next();
            }
        },
        speaker: () => (lines.length ? lines[0].person : null),
        // Whom that caption is said to (a person's id, or '').
        to: () => (lines.length ? lines[0].to : ''),
        // Whether one of them has a line here, now or in a moment.
        speaks: (person) => lines.some((one) => one.person === person),
        // (waits: it cannot be seen now, so its time stands still.)
        tick(nowms, waits = false) {
            const passed = nowms - before;
            before = nowms;
            if (!lines.length) {
                return;
            }
            if (until && waits) {
                until += passed;
            }
            until = until || nowms + Math.min(MOST, readingTime(lines[0].text));
            if (nowms >= until) {
                lines.shift();
                next();
            }
        },
        // One person's lines (they are talked to now), or all.
        clear(person = null) {
            const first = lines[0];
            lines = person ? lines.filter((one) => one.person !== person) : [];
            if (lines[0] !== first) {
                next();
            }
        },
        remove() {
            element.remove();
            spoken.remove();
        },
    };
};
