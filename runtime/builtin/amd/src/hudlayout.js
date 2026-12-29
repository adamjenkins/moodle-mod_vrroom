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
 * chip (keycapture.js, bottom left) rises above the seated bar (Stand up, Point, Raise hand) or the lectern's bar
 * when it would meet them (a seat at 1280 px, a phone). The stage gets
 * --vrroom-bar-below and --vrroom-pill-below, where the popovers under the bar and under the pill open (0.2.7).
 * At the foot, in one order: the bars (Stand up, the lectern's) and the coached tip stay, a tour's bar clears the bars (the
 * tip is away during a tour), the keyboard chip clears them all, and the room's notices (bottom centre) clear these and the
 * chip, so a notice is never under the Stand up bar. While it runs, the stage carries data-vrroom-hudlayout and keycapture.js
 * does not place the chip itself (one placer, 2026-12-15).
 * On a touch screen none of the things placed here covers the joystick or the fly buttons beside it: one that would (a
 * phone held sideways, where the room is low) moves to their right (2026-12-22). When the live room's panel opens under the
 * room, they stay where the thumb is (--vrroom-panel-height, 2026-12-24).
 * The roles panel under the pill ends above what stands at the foot under it, and scrolls (--vrroom-roles-height).
 *
 * @module     vrroomruntime_builtin/hudlayout
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Pixels between things that would touch. */
const GAP = 6;

/** @var {number} How far (px) above and below the middle of the room nothing may lie over what one aims at. */
const AIM = 48;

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
 *     bars at the foot of the view: Stand up, Point, Raise hand; the lectern's), stageBottom}
 * @returns {number} pixels from the stage's bottom
 */
export const chipBottom = (o) => {
    const tops = (o.bars || []).filter((bar) => bar && bar.height > 0 && across(o.chip, bar)).map((bar) => bar.top);
    return tops.length ? o.stageBottom - Math.min(...tops) + GAP : o.chipBottom;
};

/**
 * Where the notices' bottom goes (pixels from the stage's bottom): their own when they are clear across of the bars at
 * the foot and the keyboard chip, else above the highest of them. On a phone the stylesheet puts them under the buttons
 * at the top: they stay there (null).
 *
 * @param {Object} o {noticesBottom (their own, from the stylesheet), notices: DOMRect at their own place, bars: DOMRect[]
 *     (the foot's bars and the chip), stageBottom, atTop (the phone's layout)}
 * @returns {number|null} pixels from the stage's bottom, or null to leave them where the stylesheet puts them
 */
export const noticesBottom = (o) => (o.atTop ? null : chipBottom({chipBottom: o.noticesBottom, chip: o.notices,
    bars: o.bars, stageBottom: o.stageBottom}));

/**
 * Whether the bar of a held thing goes to the foot of the room: under the pills it would lie over the middle of a low room
 * (a phone held sideways), where one aims and holds the thing.
 *
 * @param {Object} o {top (under the pills), height (the bar's), stageHeight}, in pixels
 * @returns {boolean}
 */
export const barAtFoot = (o) => o.height > 0 && o.top < o.stageHeight / 2 + AIM && o.top + o.height > o.stageHeight / 2 - AIM;

/**
 * Where a thing that would cover the joystick or the fly buttons goes instead: to their right.
 *
 * @param {Object} o {box: DOMRect of the thing at its own place, keep: DOMRect[] (the joystick, the fly buttons; an empty
 *     rectangle for one not shown), stage: DOMRect}
 * @returns {Object|null} {left, width (the most it may take)} in pixels from the stage's left, or null when it covers none
 */
export const beside = (o) => {
    const keep = o.keep.filter((r) => r.width > 0 && r.height > 0);
    const covers = (r) => across(o.box, r) && o.box.height > 0 && o.box.top < r.bottom && r.top < o.box.bottom;
    if (!keep.some(covers)) {
        return null;
    }
    const left = Math.max(...keep.map((r) => r.right)) - o.stage.left + GAP;
    return {left: left, width: Math.max(0, o.stage.width - left - GAP)};
};

/** @var {number} The least height (px) of the roles panel: its heading and a role. */
const ROLES_MIN = 96;

/**
 * How high the roles panel may be: down to the foot of the room, or to the highest thing there that it would meet.
 *
 * @param {Object} o {panel: DOMRect of the panel, foot: DOMRect[] (the keyboard chip, the joystick; an empty rectangle for
 *     one not shown), stageBottom, badge: DOMRect of the role's sign where it stands under the panel (a phone), or null}
 * @returns {number} pixels
 */
export const rolesHeight = (o) => {
    const tops = o.foot.filter((r) => r.height > 0 && across(o.panel, r) && r.top > o.panel.top).map((r) => r.top);
    const badge = o.badge && o.badge.height > 0 ? o.badge.height + GAP : 0;
    return Math.max(ROLES_MIN, Math.floor(Math.min(o.stageBottom, ...tops) - GAP - badge - o.panel.top));
};

/** @var {string} The stylesheet's phone layout (styles.css), where the notices go under the buttons at the top. */
export const PHONE = '(max-width: 575.98px), (pointer: coarse) and (max-height: 500px)';

/**
 * A CSS length a gap below a measured edge (pixels from the stage's top), or '' (the stylesheet's own place) when there
 * is nothing measured (a hidden bar).
 * @param {number} edge
 * @returns {string}
 */
export const belowPx = (edge) => (edge > 0 ? Math.round(edge + GAP) + 'px' : '');

/**
 * Put a thing back at the stylesheet's place across the room, before it is measured.
 *
 * @param {HTMLElement} el
 */
const resetAcross = (el) => {
    el.style.left = '';
    el.style.maxWidth = '';
    el.style.transform = '';
};

/**
 * Move a thing off the joystick and the fly buttons, when it covers one.
 *
 * @param {HTMLElement} stage The room's stage.
 * @param {HTMLElement} el The thing, at its place up and down.
 */
const clearStick = (stage, el) => {
    const keep = ['.vrroom-stick', '[data-region="vrroom-fly-pad"]'].map((selector) => stage.querySelector(selector))
        .filter((part) => part).map((part) => part.getBoundingClientRect());
    const box = el.getBoundingClientRect();
    const place = beside({box: box, keep: keep, stage: stage.getBoundingClientRect()});
    if (place) {
        el.style.left = Math.round(place.left) + 'px';
        // Never wider than it was: the stylesheet may hold it clear of a bubble.
        el.style.maxWidth = Math.min(Math.floor(place.width), Math.ceil(box.width)) + 'px';
        el.style.transform = 'none';
    }
};

/**
 * How much the live room's panel takes from the stage at the foot of a fullscreen room, with what is under it: the
 * joystick and the fly buttons go down by as much (styles.css) and stay under the thumb.
 *
 * @param {HTMLElement} stage The room's stage.
 * @returns {number} Pixels, 0 while none shows there.
 */
const panelHeight = (stage) => {
    const viewport = typeof stage.closest === 'function' ? stage.closest('.vrroom-viewport.vrroom-fullscreen') : null;
    const panel = viewport ? viewport.querySelector(':scope > .vrroom-liveroom') : null;
    const box = panel ? panel.getBoundingClientRect() : null;
    return box && box.height > 0 ? Math.max(0, viewport.getBoundingClientRect().bottom - box.top) : 0;
};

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
    const flypad = stage.querySelector('[data-region="vrroom-fly-pad"]');
    const feet = ['.vrroom-standup', '.vrroom-lecternbar', '.vrroom-tourbar', '.vrroom-actionbar', '.vrroom-coach',
        '[data-region="vrroom-carrybar"][data-atfoot]'];
    const notices = stage.querySelector('[data-region="vrroom-notices"]');
    const badge = stage.querySelector('[data-region="vrroom-rolebadge"]');
    if (!bar || !corner || typeof window.ResizeObserver !== 'function') {
        return () => null;
    }
    // The foot is placed here from now on: keycapture.js leaves the keyboard chip alone while the stage carries this
    // mark (it used to clear the chip's place whenever the notices moved, undoing the raise below).
    stage.dataset.vrroomHudlayout = '1';
    let busy = false;
    const layout = () => { // eslint-disable-line complexity
        if (busy) {
            return;
        }
        busy = true;
        stage.style.setProperty('--vrroom-panel-height', panelHeight(stage) + 'px');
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
            resetAcross(carry);
            carry.style.bottom = '';
            carry.style.top = (lowest + GAP) + 'px';
            const stagebox = stage.getBoundingClientRect();
            if (barAtFoot({top: lowest + GAP, height: carry.getBoundingClientRect().height, stageHeight: stagebox.height})) {
                carry.style.top = 'auto';
                carry.style.bottom = GAP + 'px';
                const under = ['.vrroom-standup', '.vrroom-lecternbar', '.vrroom-tourbar'].map((selector) =>
                    stage.querySelector(selector)).filter((el) => el).map((el) => el.getBoundingClientRect());
                carry.style.bottom = Math.round(chipBottom({chipBottom: GAP, chip: carry.getBoundingClientRect(), bars: under,
                    stageBottom: stagebox.bottom})) + 'px';
                carry.dataset.atfoot = '1';
            } else {
                delete carry.dataset.atfoot;
            }
            clearStick(stage, carry);
        }
        // The popovers that open under the bar (More, People, settings, dances...) and under the pill (progress) take
        // their tops from these, so a bar on two rows (a phone in a live room) is not covered by them.
        stage.style.setProperty('--vrroom-bar-below', belowPx(barrect.bottom - stagetop));
        stage.style.setProperty('--vrroom-pill-below', belowPx(lowest));
        // A tour's bar stands above Stand up and Raise hand (or the lectern's bar): one may want both. So does the bar of a
        // thing's handle, above the tour's too.
        [['.vrroom-tourbar', ['.vrroom-standup', '.vrroom-lecternbar']],
            ['.vrroom-actionbar', ['.vrroom-standup', '.vrroom-lecternbar', '.vrroom-tourbar']]].forEach(([name, below]) => {
            const foot = stage.querySelector(name);
            if (!foot) {
                return;
            }
            foot.style.bottom = '';
            const own = parseFloat(window.getComputedStyle(foot).bottom) || 0;
            const under = below.map((selector) => stage.querySelector(selector))
                .filter((el) => el).map((el) => el.getBoundingClientRect());
            const bottom = chipBottom({chipBottom: own, chip: foot.getBoundingClientRect(), bars: under,
                stageBottom: stage.getBoundingClientRect().bottom});
            if (bottom !== own) {
                foot.style.bottom = Math.round(bottom) + 'px';
            }
        });
        // The keyboard chip at the foot: measured at its own place, then raised above a bar it would meet.
        const chip = stage.querySelector('[data-region="vrroom-keycapture"]');
        if (chip) {
            chip.style.bottom = '';
            resetAcross(chip);
            if (!chip.hidden) {
                const own = parseFloat(window.getComputedStyle(chip).bottom) || 0;
                const bars = feet.map((selector) => stage.querySelector(selector)).filter((el) => el)
                    .map((el) => el.getBoundingClientRect());
                const bottom = chipBottom({chipBottom: own, chip: chip.getBoundingClientRect(), bars: bars,
                    stageBottom: stage.getBoundingClientRect().bottom});
                if (bottom !== own) {
                    chip.style.bottom = Math.round(bottom) + 'px';
                }
                clearStick(stage, chip);
            }
        }
        const roles = stage.querySelector('[data-region="vrroom-roles"]');
        if (roles) {
            const foot = [chip && !chip.hidden ? chip : null, stage.querySelector('.vrroom-stick'), flypad].filter((el) => el);
            // On a phone "Your role" stands under the panel (styles.css): it keeps its place above the foot too.
            const phone = typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;
            stage.style.setProperty('--vrroom-roles-height', rolesHeight({panel: roles.getBoundingClientRect(),
                badge: phone && badge ? badge.getBoundingClientRect() : null,
                foot: foot.map((el) => el.getBoundingClientRect()), stageBottom: stage.getBoundingClientRect().bottom}) + 'px');
        }
        // The notices (a house rule's warning nobody near says, a say effect, a locked station): last, clear of both.
        if (notices) {
            notices.style.bottom = '';
            resetAcross(notices);
            const own = parseFloat(window.getComputedStyle(notices).bottom) || 0;
            const bars = feet.map((selector) => stage.querySelector(selector)).filter((el) => el);
            if (chip && !chip.hidden) {
                bars.push(chip);
            }
            const bottom = noticesBottom({noticesBottom: own, notices: notices.getBoundingClientRect(),
                bars: bars.map((el) => el.getBoundingClientRect()), stageBottom: stage.getBoundingClientRect().bottom,
                atTop: typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches});
            if (bottom !== null && bottom !== own) {
                notices.style.bottom = Math.round(bottom) + 'px';
            }
            clearStick(stage, notices);
        }
        busy = false;
    };
    const resize = new window.ResizeObserver(() => window.requestAnimationFrame(layout));
    // The notices grow as one comes (layout() moves them, which no observer sees).
    // The carried thing's buttons and the fly buttons have a size only while they show.
    [stage, bar, corner, notices, carry, flypad, badge].filter((el) => el).forEach((el) => resize.observe(el));
    // The bars at the foot change size as their buttons come and go (sitting down, a lectern).
    feet.map((selector) => stage.querySelector(selector)).filter((el) => el).forEach((el) => resize.observe(el));
    // The pill's text changes with the next task.
    const text = new window.MutationObserver(() => window.requestAnimationFrame(layout));
    text.observe(corner, {childList: true, subtree: true, characterData: true});
    // The keyboard chip, the lectern's bar and a tour's are added to the stage later, and show and hide (hidden, d-none).
    const foot = new window.MutationObserver(() => window.requestAnimationFrame(layout));
    foot.observe(stage, {childList: true});
    const watched = new Set();
    const watchFoot = () => {
        stage.querySelectorAll('[data-region="vrroom-keycapture"], .vrroom-lecternbar, .vrroom-tourbar').forEach((el) => {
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
        delete stage.dataset.vrroomHudlayout;
        resize.disconnect();
        text.disconnect();
        foot.disconnect();
        watchChip.disconnect();
    };
};
