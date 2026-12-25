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
 * One tap in the room does one thing. The room acts as the finger lifts (pointerup): a sheet, a bubble, a menu may open there,
 * under the finger. The browser sends the same tap's mouse events and its click after that, to whatever lies there by then: they
 * pressed its button too. They end here, before anything on the page hears them. Nothing waits: a second tap, however quick,
 * begins with a press of its own on what it means.
 *
 * @module     vrroomruntime_builtin/onetap
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long (ms) after the finger lifts the tap's own click may still come; later ones have no press (a reader). */
const LATE = 700;

/**
 * Keep the rest of a tap in the room from what opened under the finger.
 *
 * @param {HTMLElement} canvas The room's canvas.
 * @param {Function} listen fn(element, type, handler, options): adds a listener, and takes it off with the room's others.
 */
export const oneTap = (canvas, listen) => {
    const doc = canvas.ownerDocument;
    if (!doc) {
        return;
    }
    // When the last press lifted, if it began in the room: 0 while it is down, null when it began elsewhere.
    let lifted = null;
    listen(doc, 'pointerdown', (e) => {
        lifted = e.target === canvas ? 0 : null;
    }, true);
    listen(doc, 'pointerup', (e) => {
        lifted = lifted === null ? null : e.timeStamp;
    }, true);
    const end = (e) => {
        // A key's click has no detail; a mouse's goes to what holds both the canvas and what opened.
        if (!lifted || !e.detail || e.timeStamp - lifted > LATE || e.target === canvas || e.target.contains(canvas)) {
            return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
    };
    ['mousedown', 'mouseup', 'click'].forEach((type) => listen(doc, type, end, true));
};
