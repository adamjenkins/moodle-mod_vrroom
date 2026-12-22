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
 * A line that comes through wrong the first time (a line's "glitch"; scripted, or put before an AI's reply): garbled, too
 * fast, in another language, or lost in static. The bubble shows the wrong words with a small icon that names the kind and
 * one soft pulse (none with reduced motion), and the student asks for the line again. The 3D bubble's (characters.js) and
 * the list view's (listview.js), which has no pulse.
 *
 * @module     vrroomruntime_builtin/glitch
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_strings as getStrings} from 'core/str';

/** @var {string[]} The kinds (scene_validator::GLITCHES). */
export const GLITCHES = Object.freeze(['garbled', 'fast', 'language', 'static']);

/** @var {string} What asking for the line again counts as (counted::ASK_AGAIN). */
export const ASK_AGAIN = 'ask-again';

/** @var {Object} The icon of each kind (24 x 24, drawn in the text's colour). */
const PATHS = {
    garbled: 'M4 7h5l6 10h5M4 17h5l2-3.5M13 10.5L15 7h5M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5',
    fast: 'M4 6l7 6-7 6zM13 6l7 6-7 6z',
    language: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17',
    'static': 'M3 12h3l2-5 3 10 3-12 2 9 1.5-2H21',
};

/**
 * A glitch as it may be shown, or null when it is none.
 *
 * @param {*} raw {kind, text, lang (optional)}
 * @returns {Object|null} {kind, text, lang}
 */
export const cleanGlitch = (raw) => {
    if (!raw || typeof raw !== 'object' || !GLITCHES.includes(raw.kind) || typeof raw.text !== 'string' || !raw.text.trim()) {
        return null;
    }
    const lang = typeof raw.lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(raw.lang) ? raw.lang : '';
    return {kind: raw.kind, text: raw.text, lang: lang};
};

/**
 * The words: each kind's name, and the button that asks for the line again.
 *
 * @returns {Object} {again, garbled, fast, language, static}: '' until they are loaded
 */
export const glitchWords = () => {
    const keys = ['again'].concat(GLITCHES);
    const words = Object.fromEntries(keys.map((key) => [key, '']));
    getStrings(keys.map((key) => ({key: 'glitch' + key, component: 'vrroomruntime_builtin'}))).then((loaded) => {
        loaded.forEach((word, i) => {
            words[keys[i]] = word;
        });
        return undefined;
    }).catch(() => undefined);
    return words;
};

/**
 * Put a glitch's words in an element, its icon before them.
 *
 * @param {HTMLElement} element The line's element.
 * @param {Object} glitch cleanGlitch()ed.
 * @param {Object} words glitchWords().
 */
export const writeGlitch = (element, glitch, words) => {
    const icon = document.createElement('span');
    icon.className = 'vrroom-glitch-icon';
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', words[glitch.kind]);
    icon.title = words[glitch.kind];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const attrs = {'class': 'vrroom-icon', 'width': '20', 'height': '20', 'viewBox': '0 0 24 24', 'fill': 'none',
        'stroke': 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        'aria-hidden': 'true', 'focusable': 'false'};
    Object.keys(attrs).forEach((name) => svg.setAttribute(name, attrs[name]));
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', PATHS[glitch.kind]);
    svg.appendChild(path);
    icon.appendChild(svg);
    const said = document.createElement('span');
    said.textContent = glitch.text;
    if (glitch.lang) {
        said.setAttribute('lang', glitch.lang);
    }
    element.replaceChildren(icon, ' ', said);
};
