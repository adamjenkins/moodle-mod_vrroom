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

/**
 * A heading with its help icon beside it.
 *
 * @param {HTMLElement} heading The heading (its own margins go to the row).
 * @param {string} icon The icon's HTML (helpIcon()); '' until it is there.
 * @returns {HTMLElement}
 */
export const withHelp = (heading, icon) => {
    const row = document.createElement('div');
    row.className = 'd-flex align-items-center gap-1 mt-3 mb-1';
    heading.classList.remove('mt-3', 'mt-2', 'mb-1');
    heading.classList.add('mb-0');
    const place = document.createElement('span');
    place.innerHTML = icon;
    row.append(heading, place);
    return row;
};
