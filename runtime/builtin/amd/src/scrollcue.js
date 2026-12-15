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
 * "More below" for a list over the room that scrolls (the progress panel, the More menu): while more
 * follows below, a fade at the bottom edge with a small amber chevron that scrolls on; once scrolled,
 * the same at the top with an up chevron. At either end its cue goes. The same pattern as VR
 * Makerspace's scrolling panels.
 *
 * The cues are two sticky children of the list, kept first and last however the list's content is
 * replaced (a MutationObserver), and refreshed on scroll, on resize and when the list opens (a
 * ResizeObserver). They are hidden from assistive technology and out of the tab order: a keyboard
 * scrolls the list by moving the focus, a screen reader reads it all.
 *
 * @module     vrroomruntime_builtin/scrollcue
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Pixels short of an end that count as the end. */
const SLACK = 4;

/** @var {Object} The chevrons' paths: down and up. */
const PATHS = {below: 'M6 9l6 6 6-6', above: 'M18 15l-6-6-6 6'};

/**
 * Make one cue: a sticky fade with a chevron button.
 *
 * @param {string} where 'below' or 'above'.
 * @returns {HTMLElement}
 */
const makeCue = (where) => {
    const cue = document.createElement('div');
    cue.className = `vrroom-scrollcue vrroom-scrollcue-${where} d-none`;
    cue.setAttribute('aria-hidden', 'true');
    cue.dataset.scrollcue = where;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vrroom-scrollcue-button';
    button.tabIndex = -1;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'vrroom-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', PATHS[where]);
    svg.appendChild(path);
    button.appendChild(svg);
    cue.appendChild(button);
    return cue;
};

/**
 * Whether smooth scrolling is welcome (not with reduced motion).
 *
 * @returns {boolean}
 */
const smooth = () => {
    try {
        return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return true;
    }
};

/** @var {WeakMap} The cues given to each list: {refresh(), dispose()}, by element. */
const attached = new WeakMap();

/**
 * Give a scrolling list its cues. A list has one pair at a time: cues given again replace the ones it has. Two pairs
 * would each move their own to the very top and bottom, each move a change the other sees, and the page would hang
 * (the 3D room started again after the list view kept the exhibit panel's first pair, 2026-12-15).
 *
 * @param {HTMLElement|null} element The list (it scrolls up and down: overflow-y auto).
 * @returns {Object} {refresh(), dispose()}
 */
export const attachScrollCue = (element) => {
    if (!element) {
        return {refresh: () => null, dispose: () => null};
    }
    if (attached.has(element)) {
        attached.get(element).dispose();
    }
    const below = makeCue('below');
    const above = makeCue('above');
    let placing = false;

    /** Keep the cues first and last, and show each while there is more on its side. */
    const refresh = () => {
        if (placing) {
            return;
        }
        placing = true;
        if (element.firstElementChild !== above) {
            element.insertBefore(above, element.firstChild);
        }
        if (element.lastElementChild !== below) {
            element.appendChild(below);
        }
        placing = false;
        const room = element.scrollHeight - element.clientHeight;
        const top = element.scrollTop;
        below.classList.toggle('d-none', !(room - top > SLACK));
        above.classList.toggle('d-none', !(top > SLACK));
    };

    const step = () => Math.max(40, Math.round(element.clientHeight * 0.6));
    const onBelow = (e) => {
        e.preventDefault();
        element.scrollBy({top: step(), behavior: smooth() ? 'smooth' : 'auto'});
    };
    const onAbove = (e) => {
        e.preventDefault();
        element.scrollBy({top: -step(), behavior: smooth() ? 'smooth' : 'auto'});
    };
    // A press on a chevron is not a press in the room (the More menu closes on a press outside it).
    const keep = (e) => e.stopPropagation();
    below.addEventListener('click', onBelow);
    above.addEventListener('click', onAbove);
    [below, above].forEach((cue) => cue.addEventListener('pointerdown', keep));
    element.addEventListener('scroll', refresh, {passive: true});
    window.addEventListener('resize', refresh);

    const mutations = typeof MutationObserver === 'function' ? new MutationObserver(() => refresh()) : null;
    if (mutations) {
        mutations.observe(element, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
    }
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => refresh()) : null;
    if (sizes) {
        sizes.observe(element);
    }
    refresh();

    const handle = {
        refresh: refresh,

        /** Remove the cues and the listeners. */
        dispose() {
            if (attached.get(element) === handle) {
                attached.delete(element);
            }
            if (mutations) {
                mutations.disconnect();
            }
            if (sizes) {
                sizes.disconnect();
            }
            element.removeEventListener('scroll', refresh, {passive: true});
            window.removeEventListener('resize', refresh);
            below.remove();
            above.remove();
        },
    };
    attached.set(element, handle);
    return handle;
};
