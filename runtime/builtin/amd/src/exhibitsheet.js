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
 * An exhibit's panel on an upright phone: a sheet at the foot of the view (styles.css). The picture moves up into the part the
 * sheet leaves free, by the camera's lens alone: where one stands and looks stays as one chose it, and what one points at is still
 * what one sees there. Whoever walks away from the exhibit has the sheet folded to its title.
 *
 * @module     vrroomruntime_builtin/exhibitsheet
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string} Where the panel is a sheet: styles.css has the same. */
export const UPRIGHT = '(max-width: 575.98px) and (orientation: portrait)';

/** @var {number} The most of the view's height the picture gives way to. */
const MOST = 0.5;

/** @var {number} So much farther (m) than where one worked at it is walking away; and what is always near enough. */
const AWAY = 0.8;
const NEAR = 1.2;

/** @var {number} How long the picture takes to move (ms). */
const MOVE = 250;

/**
 * Whether this is an upright phone (or a window as narrow).
 *
 * @returns {boolean}
 */
export const isSheet = () => typeof window.matchMedia === 'function' && window.matchMedia(UPRIGHT).matches;

/**
 * How much of the view's height a sheet at its foot covers.
 *
 * @param {Object} view DOMRect
 * @param {Object} sheet DOMRect
 * @returns {number} 0 to MOST
 */
export const sharesHeight = (view, sheet) => (view.height > 0 && sheet.height > 0
    ? Math.min(MOST, Math.max(0, (view.bottom - Math.max(view.top, sheet.top)) / view.height)) : 0);

/**
 * Where the point one looks at is in the picture: its middle, or above it while a sheet covers the foot.
 *
 * @param {Object} camera The view's camera.
 * @returns {Object} {x, y}, from -1 to 1
 */
export const middleOf = (camera) => {
    const view = camera && camera.view;
    return {x: 0, y: view && view.enabled && view.fullHeight > 0 ? 2 * view.offsetY / view.fullHeight : 0};
};

/**
 * What moves the picture out of the sheet's way and folds the sheet.
 *
 * @param {Object} env {camera, canvas, panel, ring (what shows where one looks, or null), fold(on), isStill() (reduced motion)}
 * @returns {Object} {update(state, now), dispose()}
 */
export const createSheet = (env) => {
    const {camera, canvas, panel, ring, fold, isStill} = env;
    let [share, from, to, since] = [0, 0, 0, 0];
    let size = '';
    // The exhibit whose panel this is, and the nearest one has been to it since it was opened.
    let [of, nearest] = [null, Infinity];
    const lens = () => {
        const {clientWidth: wide, clientHeight: high} = canvas;
        const now = share > 0 && wide > 0 && high > 0 ? `${wide} ${high} ${share.toFixed(4)}` : '';
        if (now === size) {
            return;
        }
        size = now;
        if (now) {
            camera.setViewOffset(wide, high, 0, share * high / 2, wide, high);
        } else {
            camera.clearViewOffset();
        }
        if (ring) {
            ring.style.transform = now ? `translateY(${-Math.round(share * high / 2)}px)` : '';
        }
    };
    return {
        /**
         * Each frame.
         *
         * @param {Object} state {open: the exhibit whose panel is open or null, far: how far one stands from it (m),
         *     isWorn: a headset}
         * @param {number} now ms
         */
        update(state, now) {
            const {open, far, isWorn} = state;
            const shown = !!open && !!panel && !isWorn && isSheet();
            if (open !== of) {
                [of, nearest] = [open, Infinity];
            }
            nearest = Math.min(nearest, far);
            if (shown && far > Math.max(NEAR, nearest) + AWAY) {
                // Opened out again from here, it stays.
                nearest = far;
                fold(true);
            }
            const isFolded = !shown || panel.classList.contains('vrroom-exhibit-collapsed');
            const wanted = isFolded ? 0 : sharesHeight(canvas.getBoundingClientRect(), panel.getBoundingClientRect());
            if (Math.abs(wanted - to) > 0.002) {
                [from, to, since] = [share, wanted, now];
            }
            const f = isStill() || isWorn ? 1 : Math.min(1, Math.max(0, (now - since) / MOVE));
            share = from + (to - from) * f * (2 - f);
            lens();
        },

        /** Put the lens back. */
        dispose() {
            share = 0;
            lens();
        },
    };
};
