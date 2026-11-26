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
 * Solo fall-back of a live room: when live rooms cannot work (the run mode says so in
 * config.live.available = false, or joining failed on the server or the network), the room still
 * opens for one person, and says so plainly.
 *
 * The run mode sends the words: config.live.fallback = {brief, message} (plain text, already in the
 * user's language). The brief is a status pill in the 3D view (desktop, fullscreen, phone) and a
 * line on the headset's wrist panel; the message goes where the live panel would be, with no Join
 * button.
 *
 * @module     vrroomruntime_builtin/live/fallback
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {region, plainText, announce} from 'vrroomruntime_builtin/util';

/** Region of the pill. */
const PILL = 'vrroom-livefallback';

/** Region of the HUD's status pill slot, when the shell has one. */
const PILLS_SLOT = 'vrroom-hud-pills';

/** Join failure reasons after which the room carries on alone. */
export const SOLO_REASONS = ['servererror', 'network', 'mismatch', 'full'];

/** Line icon of one person (the shared icon set's style). */
const SOLO_ICON = '<svg class="vrroom-icon" aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24"'
    + ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';

/**
 * The fall-back words of a live block, plain text.
 *
 * @param {Object|null} liveconfig config.live
 * @returns {{brief: string, message: string}|null} null when the run mode sends none
 */
export const fallbackOf = (liveconfig) => {
    const fallback = liveconfig && typeof liveconfig === 'object' ? liveconfig.fallback : null;
    if (!fallback || typeof fallback !== 'object') {
        return null;
    }
    const brief = plainText(fallback.brief).trim();
    const message = plainText(fallback.message).trim();
    if (brief === '' && message === '') {
        return null;
    }
    return {brief: brief, message: message};
};

/**
 * The pill, made on first use: in the HUD's pill slot when there is one, else on its own in the HUD.
 *
 * @param {HTMLElement} root The VR room root.
 * @returns {HTMLElement|null}
 */
const pillOf = (root) => {
    let pill = region(root, PILL);
    if (pill) {
        return pill;
    }
    const slot = region(root, PILLS_SLOT);
    const hud = region(root, 'vrroom-hud');
    if (!slot && !hud) {
        return null;
    }
    pill = document.createElement('span');
    pill.className = 'vrroom-livefallback vrroom-glass d-none';
    if (!slot) {
        pill.classList.add('vrroom-livefallback-alone');
    }
    pill.dataset.region = PILL;
    pill.innerHTML = SOLO_ICON;
    const text = document.createElement('span');
    text.dataset.region = 'vrroom-livefallback-text';
    pill.appendChild(text);
    (slot || hud).appendChild(pill);
    return pill;
};

/**
 * Show the brief as a pill in the 3D view (and on the headset's wrist, see briefOf()).
 *
 * @param {HTMLElement} root The VR room root.
 * @param {string} brief Plain text.
 */
export const showFallbackPill = (root, brief) => {
    const text = String(brief || '').trim();
    if (text === '') {
        return;
    }
    root.dataset.vrroomLiveFallback = text;
    const pill = pillOf(root);
    if (!pill) {
        return;
    }
    const label = pill.querySelector('[data-region="vrroom-livefallback-text"]');
    if (label) {
        label.textContent = text;
    }
    pill.setAttribute('title', text);
    pill.classList.remove('d-none');
};

/**
 * Hide the pill (the live room works again).
 *
 * @param {HTMLElement} root The VR room root.
 */
export const hideFallbackPill = (root) => {
    delete root.dataset.vrroomLiveFallback;
    const pill = region(root, PILL);
    if (pill) {
        pill.classList.add('d-none');
    }
};

/**
 * The brief shown now, for the headset's wrist panel.
 *
 * @param {HTMLElement} root The VR room root.
 * @returns {string} '' when the room is not in fall-back
 */
export const briefOf = (root) => (root && root.dataset ? String(root.dataset.vrroomLiveFallback || '') : '');

/**
 * Show the message where the live panel would be: a notice with no Join button.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {string} message Plain text.
 */
export const showFallbackMessage = (root, message) => {
    const container = region(root, 'vrroom-liveroom');
    const text = String(message || '').trim();
    if (!container || text === '') {
        return;
    }
    const notice = document.createElement('div');
    notice.className = 'alert alert-warning d-flex align-items-start mb-0 vrroom-livefallback-message';
    notice.dataset.region = 'vrroom-livefallback-message';
    notice.innerHTML = SOLO_ICON;
    const words = document.createElement('p');
    words.className = 'mb-0 ms-2';
    words.textContent = text;
    notice.appendChild(words);
    container.replaceChildren(notice);
    container.classList.remove('d-none');
};

/**
 * A launch whose live rooms cannot work: the pill and the message, said once to screen readers.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {Object} config Launch config.
 * @returns {boolean} whether there was a fall-back to show
 */
export const showSoloRoom = (root, config) => {
    const fallback = fallbackOf(config ? config.live : null);
    if (!fallback) {
        return false;
    }
    showFallbackPill(root, fallback.brief);
    showFallbackMessage(root, fallback.message);
    announce(root, fallback.message || fallback.brief);
    return true;
};
