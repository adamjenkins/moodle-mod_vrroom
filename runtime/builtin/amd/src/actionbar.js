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
 * The buttons for what hands can do with the thing one stands at: one for each stop of its handle, by its name, or one that sets
 * a thing going that is kept turning. For a finger, a mouse that finds it hard to drag, and the keyboard by Tab.
 *
 * @module     vrroomruntime_builtin/actionbar
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The bar.
 *
 * @param {HTMLElement} bar Its element (shell.mustache), empty.
 * @param {Function} press fn(thing id, choice id)
 * @returns {Object} {show(shown: worked.js shown(), or null)}
 */
export const createActionBar = (bar, press) => {
    let thing = '';
    let made = '';
    let buttons = [];

    const build = (shown) => {
        const label = document.createElement('span');
        label.className = 'vrroom-actionbar-name';
        label.textContent = shown.name;
        buttons = shown.choices.map((choice) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-light vrroom-actionbar-btn';
            button.dataset.choice = choice.id;
            button.textContent = choice.name;
            button.addEventListener('click', () => press(shown.id, choice.id));
            return button;
        });
        bar.replaceChildren(...(shown.name ? [label] : []), ...buttons);
    };

    return {
        show(shown) {
            if (!shown) {
                if (thing !== '') {
                    thing = '';
                    made = '';
                    bar.classList.add('d-none');
                }
                return;
            }
            const key = JSON.stringify([shown.id, shown.name, shown.choices.map((choice) => [choice.id, choice.name])]);
            if (key !== made) {
                // (Only then: a button that is made anew loses the keyboard.)
                made = key;
                thing = shown.id;
                build(shown);
                bar.classList.remove('d-none');
            }
            shown.choices.forEach((choice, i) => {
                const on = choice.on ? 'true' : 'false';
                if (buttons[i].dataset.on !== on) {
                    buttons[i].dataset.on = on;
                    buttons[i].setAttribute('aria-pressed', on);
                }
            });
        },
    };
};
