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
 * The buttons for what one can do here: for each stop of the handle one stands at, by its name, or one that sets a thing going that
 * is kept turning; for what is done with a thing one carries; and for what the body does. For a finger, a mouse that finds it hard
 * to drag, and the keyboard: by Tab, or 1 to 9 in the order they stand in.
 *
 * @module     vrroomruntime_builtin/actionbar
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} So many buttons have a key of their own. */
const KEYS = 9;

/** @var {number} How long (ms) a button that does something for a moment stays lit. */
const LIT = 1000;

/**
 * The bar.
 *
 * @param {HTMLElement} bar Its element (shell.mustache), empty.
 * @param {Function} press fn(kind, thing id, choice id)
 * @returns {Object} {show(groups: [{kind, id, name, choices: [{id, name, on}]}]) (on: true or false; none: done for a moment),
 *     press(n) (the n-th button, from 1) → whether there is one}
 */
export const createActionBar = (bar, press) => {
    let made = '';
    let buttons = [];
    // What each button does, by its place.
    let does = [];

    const lit = (button) => {
        button.dataset.on = 'true';
        setTimeout(() => {
            button.dataset.on = 'false';
        }, LIT);
    };

    const push = (i) => {
        const {group, choice} = does[i];
        if (choice.on === undefined) {
            lit(buttons[i]);
        }
        press(group.kind, group.id, choice.id);
    };

    const buttonOf = (choice, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-light vrroom-actionbar-btn';
        button.dataset.choice = choice.id;
        button.textContent = choice.name;
        if (i < KEYS) {
            // (Seen before its name: styles.css.)
            button.dataset.key = String(i + 1);
            button.setAttribute('aria-keyshortcuts', String(i + 1));
        }
        button.addEventListener('click', () => push(i));
        return button;
    };

    const build = (groups) => {
        buttons = [];
        const parts = [];
        groups.forEach((group) => {
            if (group.name) {
                const label = document.createElement('span');
                label.className = 'vrroom-actionbar-name';
                label.textContent = group.name;
                parts.push(label);
            }
            group.choices.forEach((choice) => {
                const button = buttonOf(choice, buttons.length);
                buttons.push(button);
                parts.push(button);
            });
        });
        bar.replaceChildren(...parts);
    };

    return {
        show(groups) {
            const key = groups.length ? JSON.stringify(groups.map((group) => [group.kind, group.id, group.name,
                group.choices.map((choice) => [choice.id, choice.name])])) : '';
            does = groups.flatMap((group) => group.choices.map((choice) => ({group: group, choice: choice})));
            if (key !== made) {
                // (Only then: a button that is made anew loses the keyboard.)
                const focused = document.activeElement ? buttons.indexOf(document.activeElement) : -1;
                const was = focused >= 0 ? buttons[focused].dataset.choice : null;
                made = key;
                build(groups);
                bar.classList.toggle('d-none', !groups.length);
                // The button that ends what another began stands in its place.
                if (was !== null && buttons[focused] && buttons[focused].dataset.choice === was) {
                    buttons[focused].focus({preventScroll: true});
                }
            }
            does.forEach(({choice}, i) => {
                if (choice.on === undefined) {
                    return;
                }
                const on = choice.on ? 'true' : 'false';
                if (buttons[i].dataset.on !== on) {
                    buttons[i].dataset.on = on;
                    buttons[i].setAttribute('aria-pressed', on);
                }
            });
        },

        press(n) {
            if (!(n >= 1 && n <= Math.min(KEYS, buttons.length))) {
                return false;
            }
            push(n - 1);
            return true;
        },
    };
};
