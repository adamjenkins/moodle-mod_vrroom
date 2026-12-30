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
 * Announcements from a place in the room: a rule's say with "from" (a named spot of the room, such as an airport's
 * "pa"). The text shows in a banner at the top of the room that stays until the next announcement, until it is
 * closed or until it was read, is read once by the page's live region, and a short chime plays from that spot
 * (sound.js; nothing with the room's sound off).
 *
 * Also the words for items given and taken back (DESIGN-carry-and-show §4): "You now have: Boarding pass" and "Boarding
 * pass taken back", each said once, politely, when the items held change (itemChangeTexts(); the 3D room shows them as
 * a notice in the stage's polite live region, the list view as a message read by the page's live region).
 *
 * @module     vrroomruntime_builtin/announcer
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import {announce} from 'vrroomruntime_builtin/util';
import {itemChanges, itemName} from 'vrroomruntime_builtin/inventory';
import {readingMs} from 'vrroomruntime_builtin/notices';

/** @var {number} The banner stands at least so long, in ms: whoever looks elsewhere has to find it. */
const LEAST_MS = 6000;

/** @var {number} How often it is asked whether somebody is about to close it, in ms. */
const BUSY_MS = 1000;

/** @var {number} Distance (metres) at which an announcement's chime is at half its loudness. */
export const HALF_LEVEL_AT = 12;

/** @var {number} The quietest an announcement's chime gets, however far away: a public address is heard throughout. */
export const MIN_LEVEL = 0.35;

/** @var {number} How far to one side an announcement's chime is panned at most (-1..1 is fully left..right). */
export const MAX_PAN = 0.8;

/**
 * The named spot an announcement comes from: the room's place spots ({name, position}), by name.
 *
 * @param {Object|null} places The room's places ({spots: [{name, position, yaw}]}).
 * @param {string} name The spot's name.
 * @returns {number[]|null} The spot's position in the room, or null when the room has no such spot.
 */
export const spotOf = (places, name) => {
    const spots = places && Array.isArray(places.spots) ? places.spots : [];
    const spot = spots.find((s) => s && s.name === name && Array.isArray(s.position) && s.position.length === 3);
    return spot ? spot.position.map(Number) : null;
};

/**
 * How a chime from a point sounds to the listener: panned to the side it is on, quieter the farther it is.
 *
 * @param {number[]} local The point as seen from the listener (camera space: x right, y up, -z ahead), in metres.
 * @returns {Object} {pan (-MAX_PAN..MAX_PAN), level (MIN_LEVEL..1)}
 */
export const chimeFrom = (local) => {
    const [x, y, z] = local.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    const distance = Math.hypot(x, y, z);
    const pan = distance < 0.01 ? 0 : Math.max(-1, Math.min(1, x / distance)) * MAX_PAN;
    const level = Math.max(MIN_LEVEL, Math.min(1, HALF_LEVEL_AT / (HALF_LEVEL_AT + distance)));
    return {pan: Math.round(pan * 1000) / 1000, level: Math.round(level * 1000) / 1000};
};

/**
 * The announcement banner of a room.
 *
 * @param {HTMLElement} root The activity's root (its live region).
 * @param {HTMLElement} stage The room's stage, which the banner is shown over.
 * @returns {Object} {show(text), close(), text() (the one shown, '' when none), dispose()}
 */
export const createAnnouncer = (root, stage) => {
    const banner = document.createElement('div');
    banner.className = 'vrroom-announcement d-none';
    banner.dataset.region = 'vrroom-announcement';
    const label = document.createElement('div');
    label.className = 'vrroom-announcement-label';
    const text = document.createElement('div');
    text.className = 'vrroom-announcement-text';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-close vrroom-announcement-close';
    close.dataset.action = 'vrroom-announcement-close';
    banner.append(label, text, close);
    stage.appendChild(banner);
    getStrings([{key: 'announcement', component: 'vrroomruntime_builtin'},
        {key: 'announcementclose', component: 'vrroomruntime_builtin'}]).then(([title, closing]) => {
        label.textContent = title;
        close.setAttribute('aria-label', closing);
        close.title = closing;
        return undefined;
    }).catch(() => null);

    let timer = null;
    const hide = () => {
        window.clearTimeout(timer);
        timer = null;
        banner.classList.add('d-none');
        text.textContent = '';
    };
    // Not taken away from under the pointer or the keyboard.
    const isBusy = () => document.activeElement === close || (!!banner.matches && banner.matches(':hover'));
    const hideWhenRead = (ms) => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => (isBusy() ? hideWhenRead(BUSY_MS) : hide()), ms);
    };
    close.addEventListener('click', (e) => {
        e.stopPropagation();
        hide();
    });

    return {
        /**
         * Show an announcement in place of the one shown, and have it read once.
         *
         * @param {string} message The text.
         */
        show: (message) => {
            text.textContent = message;
            banner.classList.remove('d-none');
            announce(root, message);
            hideWhenRead(Math.max(LEAST_MS, readingMs(message)));
        },
        close: hide,
        text: () => (banner.classList.contains('d-none') ? '' : text.textContent),
        dispose: () => {
            hide();
            banner.remove();
        },
    };
};

/**
 * What to say when the items held change (DESIGN-carry-and-show §4): one line for each item given ("You now have:
 * Boarding pass") and each taken back ("Boarding pass taken back"); none when nothing changed. The first state of a page
 * is no change: the caller compares two states of the same page (a session's change message: previous and state).
 *
 * @param {string[]|null} before The ids held before.
 * @param {string[]|null} after The ids held now.
 * @param {Map<string, Object>} defs The items of the rooms (inventory.js itemsOf()).
 * @param {boolean} [quiet] Nothing is said of what is taken back (the graph's quiet_take).
 * @returns {Promise<string[]>}
 */
export const itemChangeTexts = (before, after, defs, quiet = false) => {
    const changes = itemChanges(before, after);
    const requests = changes.given.map((id) => ({key: 'itemgiven', component: 'vrroomruntime_builtin',
        param: itemName(defs, id)})).concat((quiet ? [] : changes.taken).map((id) => ({key: 'itemtaken',
        component: 'vrroomruntime_builtin', param: itemName(defs, id)})));
    if (!requests.length) {
        return Promise.resolve([]);
    }
    return getStrings(requests).then((texts) => texts.filter((t) => typeof t === 'string' && t !== ''))
        .catch(() => []);
};
