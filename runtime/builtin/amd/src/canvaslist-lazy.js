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
 * The paintings of a visit on the activity's page and in a report (mod_vrroom/paintings): each is drawn from its strokes when it
 * comes into view, and saved as a file by its buttons.
 *
 * @module     vrroomruntime_builtin/canvaslist-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Notification from 'core/notification';
import {createPainting} from 'vrroomruntime_builtin/canvaspaint-lazy';
import {savePicture} from 'vrroomruntime_builtin/canvasexport-lazy';

/** @var {number} The longest side of the small picture, in pixels. */
const SMALL = 640;

/**
 * Draw one.
 *
 * @param {HTMLElement} entry
 * @returns {Promise}
 */
const show = (entry) => Promise.resolve(Ajax.call([{methodname: 'mod_vrroom_get_painting',
    args: {paintingid: Number(entry.dataset.painting)}}])[0]).then((answer) => {
    const size = {width: answer.width, height: answer.height, ground: answer.ground, surface: answer.surface};
    const strokes = JSON.parse(answer.strokes);
    const painting = createPainting(size, SMALL);
    painting.draw(strokes);
    painting.canvas.setAttribute('role', 'img');
    painting.canvas.setAttribute('aria-label', `${answer.title}, ${answer.by}`);
    entry.querySelector('[data-region="vrroom-painting-picture"]').replaceChildren(painting.canvas);
    entry.querySelectorAll('[data-action="vrroom-painting-save"]').forEach((button) => {
        button.disabled = false;
        button.addEventListener('click', () => {
            const named = entry.querySelector('[data-region="vrroom-painting-named"]').checked;
            button.disabled = true;
            savePicture(size, strokes, button.dataset.as, answer.title, named ? {title: answer.title, by: answer.by} : null)
                .catch(Notification.exception).then(() => {
                    button.disabled = false;
                    return undefined;
                }).catch(() => undefined);
        });
    });
    return undefined;
});

/** Wait for the paintings of the page to come into view. */
export const init = () => {
    const seen = new IntersectionObserver((entries) => entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
        seen.unobserve(entry.target);
        show(entry.target).catch(Notification.exception);
    }), {rootMargin: '300px'});
    document.querySelectorAll('[data-region="vrroom-paintings"] [data-painting]').forEach((entry) => seen.observe(entry));
};
