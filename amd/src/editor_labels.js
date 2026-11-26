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
 * The room editor's own words for a few labels, given by its backend (editor info labels:
 * {stringkey: text}). A virtual tour says "Photos" and "Add a photo" where a VR room says
 * "Rooms" and "New photo room". Only the keys in LABELKEYS can be replaced; every other key, and
 * a key the backend leaves out, keeps its mod_vrroom string.
 *
 * @module     mod_vrroom/editor_labels
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getString, getStrings} from 'core/str';

/** The mod_vrroom string keys a backend may give its own text for. */
export const LABELKEYS = Object.freeze([
    'editorscenes', 'editoraddphotoscene', 'editoraddscene', 'editormovesceneup', 'editormovescenedown',
    'editordeletescene', 'editorstartscene', 'editoraddhotspot', 'editoraddportal', 'editortargetscene',
    'editoruploadtitle',
]);

/** The backend's texts by key (one editor per page). */
let overrides = {};

/**
 * Take the backend's labels, keeping only known keys with a non-empty plain-text value.
 *
 * @param {*} labels info.labels ({stringkey: text}).
 */
export const setLabels = (labels) => {
    overrides = {};
    if (!labels || typeof labels !== 'object' || Array.isArray(labels)) {
        return;
    }
    LABELKEYS.forEach((key) => {
        const value = labels[key];
        if (typeof value === 'string' && value.trim() !== '') {
            overrides[key] = value.trim();
        }
    });
};

/**
 * The backend's text for a key, or the given text.
 *
 * @param {string} key String key (mod_vrroom).
 * @param {string} fallback The mod_vrroom string.
 * @returns {string}
 */
export const labelOf = (key, fallback) => (Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : fallback);

/**
 * Like core/str getString() for mod_vrroom, with the backend's text first.
 *
 * @param {string} key String key (mod_vrroom).
 * @param {*} [a] String parameter (unused by a backend's text).
 * @returns {Promise<string>}
 */
export const getLabel = (key, a) => (Object.prototype.hasOwnProperty.call(overrides, key) ? Promise.resolve(overrides[key])
    : getString(key, 'mod_vrroom', a));

/**
 * Like getLabel(), for a place that takes HTML (a dialogue's title or button): the backend's text is
 * escaped, a lang string is used as Moodle gives it.
 *
 * @param {string} key String key (mod_vrroom).
 * @returns {Promise<string>}
 */
export const getLabelHTML = (key) => {
    if (!Object.prototype.hasOwnProperty.call(overrides, key)) {
        return getString(key, 'mod_vrroom');
    }
    const span = document.createElement('span');
    span.textContent = overrides[key];
    return Promise.resolve(span.innerHTML);
};

/**
 * Like core/str getStrings() for mod_vrroom keys, with the backend's texts first.
 *
 * @param {string[]} keys String keys (mod_vrroom).
 * @returns {Promise<Object>} Texts by key.
 */
export const getLabels = (keys) => getStrings(keys.map((key) => ({key: key, component: 'mod_vrroom'})))
    .then((values) => {
        const texts = {};
        keys.forEach((key, i) => {
            texts[key] = labelOf(key, values[i]);
        });
        return texts;
    });

/**
 * Put the backend's texts on server-rendered labels: elements with data-label="<key>" get the text
 * (or, with data-label-attr="aria-label" or "title", that attribute).
 *
 * @param {HTMLElement} container Where to look.
 */
export const applyLabels = (container) => {
    container.querySelectorAll('[data-label]').forEach((el) => {
        const key = el.dataset.label;
        if (!Object.prototype.hasOwnProperty.call(overrides, key)) {
            return;
        }
        const attr = el.dataset.labelAttr;
        if (attr === 'aria-label' || attr === 'title') {
            el.setAttribute(attr, overrides[key]);
        } else {
            el.textContent = overrides[key];
        }
    });
};
