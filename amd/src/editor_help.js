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
 * The room editor: Moodle's own help icon beside a heading. The editor shows titles; what a teacher may want to know waits
 * behind the icon. The theme opens it, for icons that come later too (theme_boost/loader).
 *
 * @module     mod_vrroom/editor_help
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Templates from 'core/templates';
import {getString} from 'core/str';

/**
 * The help icon for something, as core/help_icon draws it in Moodle's forms.
 *
 * @param {string} title What it is about (the heading).
 * @param {string} text The help (a language string).
 * @returns {Promise<string>} Its HTML.
 */
export const helpIcon = async(title, text) => {
    const alt = await getString('helpprefix2', 'core', title);
    const {html} = await Templates.renderForPromise('core/help_icon', {alt: alt, text: text,
        ltr: document.documentElement.dir !== 'rtl'});
    return html;
};

/** @var {Map<string, string>} The icons made so far, by title and text: a list drawn anew shows them at once. */
const made = new Map();

/**
 * The place of a help icon, which comes as soon as it is made. Without it the page works as well.
 *
 * @param {string} title What it is about (the heading or the field's label).
 * @param {string} text The help.
 * @returns {HTMLElement}
 */
export const helpFor = (title, text) => {
    const place = document.createElement('span');
    place.className = 'ms-1';
    const key = JSON.stringify([title, text]);
    const fill = async() => {
        try {
            made.set(key, await helpIcon(title, text));
            place.innerHTML = made.get(key);
        } catch (e) {
            place.innerHTML = '';
        }
    };
    if (made.has(key)) {
        place.innerHTML = made.get(key);
    } else {
        fill();
    }
    return place;
};

/**
 * A heading (or a list's title) with its help icon beside it.
 *
 * @param {HTMLElement} heading The heading, its words set (its own margins go to the row).
 * @param {string} text The help.
 * @returns {HTMLElement}
 */
export const withHelp = (heading, text) => {
    const row = document.createElement('div');
    row.className = 'd-flex align-items-center mt-3 mb-1';
    heading.classList.remove('mt-3', 'mt-2', 'mb-1');
    heading.classList.add('mb-0');
    row.append(heading, helpFor(heading.textContent, text));
    return row;
};

/**
 * Put the help icons into a drawn template: each <span data-region="vrroom-help" data-title="..." hidden>help</span>.
 *
 * @param {HTMLElement} root What was drawn.
 */
export const drawHelp = (root) => {
    root.querySelectorAll('[data-region="vrroom-help"]').forEach((place) => {
        place.replaceWith(helpFor(place.dataset.title, place.textContent.trim()));
    });
};
