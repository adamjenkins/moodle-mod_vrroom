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
 * Keeps the room's top corners clear of each other (0.2.6): the task pill at the top left and the button bar at the top
 * right are placed apart, and when the room is too narrow for both on one line (the pill's text is long, or the bar
 * wraps on a phone), the pill goes below the bar. The carried thing's buttons go below both. At the foot, the keyboard
 * chip (keycapture.js, bottom left) rises above the seated bar (Stand up, See yourself, Raise hand) or the lectern's bar
 * when it would meet them (a seat at 1280 px, a phone). The stage gets
 * --vrroom-bar-below and --vrroom-pill-below, where the popovers under the bar and under the pill open (0.2.7).
 *
 * @module     vrroomruntime_builtin/hudlayout
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Pixels between things that would touch. */
const GAP = 6;

/**
 * Whether two rectangles overlap across (their left-right spans meet, with the gap).
 *
 * @param {DOMRect} a
 * @param {DOMRect} b
 * @returns {boolean}
 */
export const across = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right + GAP && b.left < a.right + GAP;

/**
 * Where the pill's top goes: its own top when it is clear of the bar across, else below the bar (both measured from
 * the stage's top).
 *
 * @param {Object} o {pillTop, pill: DOMRect at its own top, bar: DOMRect, stageTop}
 * @returns {number} pixels from the stage's top
 */
export const pillTop = (o) => (across(o.pill, o.bar) ? o.bar.bottom - o.stageTop + GAP : o.pillTop);

/**
 * Where the keyboard chip's bottom goes (pixels from the stage's bottom): its own when it is clear of the bars at the foot
 * of the view across, else above the highest bar it would meet.
 *
 * @param {Object} o {chipBottom (its own, from the stylesheet), chip: DOMRect at its own place, bars: DOMRect[] (the
 *     bars at the foot of the view: Stand up, See yourself, Raise hand; the lectern's), stageBottom}
 * @returns {number} pixels from the stage's bottom
 */
export const chipBottom = (o) => {
    const tops = (o.bars || []).filter((bar) => bar && bar.height > 0 && across(o.chip, bar)).map((bar) => bar.top);
    return tops.length ? o.stageBottom - Math.min(...tops) + GAP : o.chipBottom;
};

/**
 * A CSS length a gap below a measured edge (pixels from the stage's top), or '' (the stylesheet's own place) when there
 * is nothing measured (a hidden bar).
 * @param {number} edge
 * @returns {string}
 */
export const belowPx = (edge) => (edge > 0 ? Math.round(edge + GAP) + 'px' : '');

/**
 * Keep the corners clear while the room is shown.
 *
 * @param {HTMLElement} stage The room's stage.
 * @returns {Function} stop
 */
export const keepClear = (stage) => {
    const bar = stage.querySelector('.vrroom-hud-buttons');
    const corner = stage.querySelector('.vrroom-hud-topleft');
    const carry = stage.querySelector('[data-region="vrroom-carrybar"]');
    const feet = ['.vrroom-standup', '.vrroom-lecternbar'];
    if (!bar || !corner || typeof window.ResizeObserver !== 'function') {
        return () => null;
    }
    let busy = false;
    const layout = () => {
        if (busy) {
            return;
        }
        busy = true;
        // Measure at its own place first (the stylesheet's), then move it if the bar is in the way.
        corner.style.top = '';
        const own = parseFloat(window.getComputedStyle(corner).top) || 0;
        const stagetop = stage.getBoundingClientRect().top;
        const barrect = bar.getBoundingClientRect();
        const top = pillTop({pillTop: own, pill: corner.getBoundingClientRect(), bar: barrect, stageTop: stagetop});
        if (top !== own) {
            corner.style.top = top + 'px';
        }
        const lowest = Math.max(barrect.bottom, corner.getBoundingClientRect().bottom) - stagetop;
        if (carry) {
            carry.style.top = (lowest + GAP) + 'px';
        }
        // The popovers that open under the bar (More, People, settings, dances...) and under the pill (progress) take
        // their tops from these, so a bar on two rows (a phone in a live room) is not covered by them.
        stage.style.setProperty('--vrroom-bar-below', belowPx(barrect.bottom - stagetop));
        stage.style.setProperty('--vrroom-pill-below', belowPx(lowest));
        // The keyboard chip at the foot: measured at its own place, then raised above a bar it would meet.
        const chip = stage.querySelector('[data-region="vrroom-keycapture"]');
        if (chip) {
            chip.style.bottom = '';
            if (!chip.hidden) {
                const own = parseFloat(window.getComputedStyle(chip).bottom) || 0;
                const bars = feet.map((selector) => stage.querySelector(selector)).filter((el) => el)
                    .map((el) => el.getBoundingClientRect());
                const bottom = chipBottom({chipBottom: own, chip: chip.getBoundingClientRect(), bars: bars,
                    stageBottom: stage.getBoundingClientRect().bottom});
                if (bottom !== own) {
                    chip.style.bottom = Math.round(bottom) + 'px';
                }
            }
        }
        busy = false;
    };
    const resize = new window.ResizeObserver(() => window.requestAnimationFrame(layout));
    [stage, bar, corner].forEach((el) => resize.observe(el));
    // The bars at the foot change size as their buttons come and go (sitting down, a lectern).
    feet.map((selector) => stage.querySelector(selector)).filter((el) => el).forEach((el) => resize.observe(el));
    // The pill's text changes with the next task.
    const text = new window.MutationObserver(() => window.requestAnimationFrame(layout));
    text.observe(corner, {childList: true, subtree: true, characterData: true});
    // The keyboard chip and the lectern's bar are added to the stage later, and show and hide (hidden, d-none).
    const foot = new window.MutationObserver(() => window.requestAnimationFrame(layout));
    foot.observe(stage, {childList: true});
    const watched = new Set();
    const watchFoot = () => {
        stage.querySelectorAll('[data-region="vrroom-keycapture"], .vrroom-lecternbar').forEach((el) => {
            if (!watched.has(el)) {
                watched.add(el);
                foot.observe(el, {attributes: true, attributeFilter: ['hidden', 'class']});
                resize.observe(el);
            }
        });
    };
    const watchChip = new window.MutationObserver(watchFoot);
    watchChip.observe(stage, {childList: true, subtree: true});
    watchFoot();
    layout();
    return () => {
        resize.disconnect();
        text.disconnect();
        foot.disconnect();
        watchChip.disconnect();
    };
};
