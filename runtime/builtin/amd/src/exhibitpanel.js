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
 * The exhibit panel's look, the same for every simulation (exhibit.js builds the panel with it): the icons a module may
 * name for its controls, choices and actions (registry.php ICONS), the sections it may put them in (registry.php
 * SECTIONS: Time, View, Show, Place, each folded away on its own), the speed slider (with Stopped, which is Pause), and the
 * tooltips (on hover, on keyboard focus and on a long press; their text is also each control's description for a
 * screen reader). A module that declares none of it gets the panel it always had, with the slider for speed.
 *
 * @module     vrroomruntime_builtin/exhibitpanel
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Make the panel's scrolling body reachable from the keyboard (WCAG 2.1.1): in the tab order, so the arrow keys,
 * Page Up and Page Down scroll it, a region named by the panel's title, with the room's focus ring (styles.css).
 *
 * @param {Object} body The scrolling element (.vrroom-exhibit-body).
 * @param {string} name The panel's title (the exhibit's).
 */
export const keyboardScroll = (body, name) => {
    if (!body) {
        return;
    }
    body.tabIndex = 0;
    body.setAttribute('role', 'region');
    if (name) {
        body.setAttribute('aria-label', name);
    } else {
        body.removeAttribute('aria-label');
    }
};

/** @var {string[]} The sections, in the panel's order (registry.php SECTIONS); what a module leaves out goes last. */
export const SECTIONS = ['time', 'view', 'show', 'place'];

/** @var {Object} Each section's icon. */
export const SECTION_ICONS = {time: 'clock', view: 'look', show: 'layers', place: 'pin', more: 'layers'};

/**
 * @var {Object} The icons, 24 units square, drawn with lines (stroke: the text's colour): d, and fill (a part filled
 *     in the same colour) where it has one. registry.php ICONS names the same ones.
 */
export const ICONS = {
    calendar: {d: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'},
    clock: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2'},
    eye: {d: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z'},
    eyeoff: {d: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7'
        + 'a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2'},
    layers: {d: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5'},
    pin: {d: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z'},
    sun: {d: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2'
        + 'M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'},
    moon: {d: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'},
    earth: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9'
        + 'M12 3c-2.5 2.5-3.8 5.5-3.8 9s1.3 6.5 3.8 9'},
    orbit: {d: 'M2 12c0-2.8 4.5-5 10-5s10 2.2 10 5-4.5 5-10 5S2 14.8 2 12zM19 7.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z',
        fill: 'M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4z'},
    heat: {d: 'M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8a7 7 0 0 0 7 7z'},
    off: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM5.6 5.6l12.8 12.8'},
    average: {d: 'M3 20h18M6 20v-6M11 20v-10M16 20v-8M3 11h18'},
    now: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', fill: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z'},
    shadow: {d: 'M5 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM5 9l16 3-16 3'},
    eclipse: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', fill: 'M12 3a9 9 0 0 1 0 18a6 9 0 0 0 0-18z'},
    solar: {d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'
        + 'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z', fill: 'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z'},
    fly: {d: 'M22 2L11 13M22 2l-7 20-4-9-9-4z'},
    lock: {d: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4'},
    unlock: {d: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-2'},
    spin: {d: 'M21 12a9 9 0 1 1-3-6.7M21 3v6h-6'},
    midnight: {d: 'M17 14.5A7 7 0 1 1 8.5 6a5.5 5.5 0 0 0 8.5 8.5zM19 2v4M17 4h4'},
    year: {d: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z', fill: 'M12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'
        + 'M20 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'},
    month: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', fill: 'M12 3a9 9 0 0 1 0 18z'},
    day: {d: 'M3 18h18M7 18a5 5 0 0 1 10 0M12 7v3M5.6 10.6l1.4 1.4M18.4 10.6L17 12M3 14h2M19 14h2'},
    latitude: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM4.5 7.5h15M3 12h18M4.5 16.5h15'},
    longitude: {d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 3v18M12 3c-3 3-4 6-4 9s1 6 4 9M12 3c3 3 4 6 4 9s-1 6-4 9'},
    count: {d: 'M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01'},
    temperature: {d: 'M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z'},
    volume: {d: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10'},
    look: {d: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z'},
    chevron: {d: 'M6 9l6 6 6-6'},
    diagram: {d: 'M4 4h16v16H4zM8 8v8M12 8v8M16 8v8'},
    perspective: {d: 'M4 20l8-16 8 16M9 20l3-16M15 20l-3-16'},
    markers: {d: 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM12 2a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'
        + 'M12 19a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM3.5 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'
        + 'M20.5 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'},
    axis: {d: 'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10zM9 3l6 18'},
    'short': {d: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM10.4 5.6l3.2 12.8'},
    'long': {d: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM8 1l8 22'},
};

/** @var {string} The SVG namespace. */
const SVG = 'http://www.w3.org/2000/svg';

/**
 * An icon, hidden from assistive technology (the control it is on says what it is), or null for a name not in ICONS.
 *
 * @param {Document} doc The document.
 * @param {string} name Its name.
 * @param {number} size Pixels.
 * @returns {SVGElement|null}
 */
export const iconFor = (doc, name, size = 18) => {
    const icon = ICONS[name];
    if (!icon) {
        return null;
    }
    const svg = doc.createElementNS(SVG, 'svg');
    [['class', 'vrroom-icon vrroom-exhibit-icon'], ['aria-hidden', 'true'], ['focusable', 'false'], ['width', size],
        ['height', size], ['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'],
        ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']].forEach(([k, v]) => svg.setAttribute(k, String(v)));
    const line = doc.createElementNS(SVG, 'path');
    line.setAttribute('d', icon.d);
    svg.append(line);
    if (icon.fill) {
        const fill = doc.createElementNS(SVG, 'path');
        fill.setAttribute('d', icon.fill);
        fill.setAttribute('fill', 'currentColor');
        fill.setAttribute('stroke', 'none');
        svg.append(fill);
    }
    return svg;
};

/**
 * A simulation's controls and actions in the panel's sections: with no section declared, one group with no heading
 * (the panel as it always was); otherwise Time, View, Show and Place as far as used, then More for the rest. Within
 * each, the module's order for the panel (registry.php: order), else the record's.
 *
 * @param {Object[]} params The module's parameters (registry.php describe()).
 * @param {Object[]} actions Its actions.
 * @returns {Object[]} [{id ('' for the one group with no heading), params: [{p, i}], actions}]
 */
export const panelSections = (params, actions) => {
    const rank = (p, i) => (Number.isFinite(Number(p.order)) ? Number(p.order) : i);
    const shown = (params || []).map((p, i) => ({p: p, i: i})).sort((a, b) => rank(a.p, a.i) - rank(b.p, b.i));
    const here = (actions || []).filter((a) => a.place !== 'time');
    const sectioned = shown.some(({p}) => SECTIONS.includes(p.section)) || here.some((a) => SECTIONS.includes(a.section));
    if (!sectioned) {
        return [{id: '', params: shown, actions: here}];
    }
    const of = (thing) => (SECTIONS.includes(thing.section) ? thing.section : 'more');
    return SECTIONS.concat(['more']).map((id) => ({id: id, params: shown.filter(({p}) => of(p) === id),
        actions: here.filter((a) => of(a) === id)})).filter((s) => s.params.length || s.actions.length);
};

/**
 * The speed slider's steps: the exhibit's speeds with Stopped (0) among them, between the slowest backwards and the
 * slowest forwards, or first when it only goes forwards. The slider at Stopped and the Pause button are the same state.
 *
 * @param {number[]} speeds The speeds, slowest backwards to fastest forwards (exhibit_view.php SIM_SPEEDS…).
 * @returns {number[]}
 */
export const speedSteps = (speeds) => {
    const moving = speeds.filter((v) => v !== 0);
    const forwards = moving.findIndex((v) => v > 0);
    const at = forwards < 0 ? moving.length : forwards;
    return moving.slice(0, at).concat([0], moving.slice(at));
};

/**
 * A speed as the slider shows it: backwards marked ◀, forwards ▶ when it goes both ways; Stopped in words.
 *
 * @param {number} speed The speed (0: stopped).
 * @param {boolean} both Whether the speeds go both ways.
 * @param {string} stopped The word for stopped.
 * @returns {string}
 */
export const speedLabel = (speed, both, stopped = 'Stopped') => {
    if (speed === 0) {
        return stopped;
    }
    const size = String(Math.abs(speed)).replace(/^0\.25$/, '¼').replace(/^0\.5$/, '½');
    return speed < 0 ? `◀ ${size}×` : `${both ? '▶ ' : ''}${size}×`;
};

/**
 * The marks under the speed slider (each step one speed, speedSteps()): Stopped (■) and 1×.
 *
 * @param {number[]} steps The slider's steps.
 * @returns {Object[]} [{at (0 to 1 along the slider), text}]
 */
export const speedMarks = (steps) => {
    const last = Math.max(1, steps.length - 1);
    return [[0, '■'], [1, '1×']].filter(([v]) => steps.includes(v))
        .map(([v, text]) => ({at: steps.indexOf(v) / last, text: text})).sort((a, b) => a.at - b.at);
};

/**
 * Where a key takes a parameter's slider that goes further than one step: Page up and down a big step (the parameter's own, else
 * a tenth of the way, two steps at least), Home and End to its ends. Browsers differ here, or do nothing.
 *
 * @param {Object} p The parameter {min, max, step, page (optional)}.
 * @param {number} value Its value now.
 * @param {string} key KeyboardEvent.key
 * @returns {number|null} The new value; null for any other key.
 */
export const bigStep = (p, value, key) => {
    if (key === 'Home' || key === 'End') {
        return key === 'Home' ? p.min : p.max;
    }
    if (key !== 'PageUp' && key !== 'PageDown') {
        return null;
    }
    const step = p.step || (p.max - p.min) / 100;
    const steps = Math.max(1, Math.round((p.page || Math.max(2 * step, (p.max - p.min) / 10)) / step));
    const at = Math.round((value - p.min) / step) + (key === 'PageUp' ? steps : -steps);
    return Math.max(p.min, Math.min(p.max, p.min + at * step));
};

/**
 * The slider's step for an exhibit's clock: Stopped while paused, else its speed's (1×'s for a speed not offered).
 *
 * @param {number[]} steps The slider's steps (speedSteps()).
 * @param {number} rate The clock's rate now (0: paused).
 * @param {number} speed Its speed (the last moving one).
 * @returns {number}
 */
export const speedStep = (steps, rate, speed) => {
    const at = steps.indexOf(rate === 0 ? 0 : speed);
    return at >= 0 ? at : Math.max(0, steps.indexOf(1));
};

/**
 * What a step of the slider does to the clock: Stopped pauses it (keeping the last moving speed for Play); any other
 * step plays at that speed.
 *
 * @param {number[]} steps The slider's steps.
 * @param {number} step The step.
 * @param {number} speed The clock's speed now (the last moving one).
 * @returns {Object} The record's change: {rate, speed}
 */
export const speedChange = (steps, step, speed) => {
    const value = steps[Math.max(0, Math.min(steps.length - 1, Math.round(step)))];
    return value === 0 || value === undefined ? {rate: 0, speed: speed || 1} : {rate: value, speed: value};
};

/**
 * Rows of buttons whose words do not all fit show only their icons (each button's words stay its accessible name and
 * tooltip; a choice's name above says what is chosen): no row ever wraps or cuts a word short.
 *
 * @param {HTMLElement} list The controls.
 */
export const fitRows = (list) => {
    list.querySelectorAll('.vrroom-exhibit-choices, .vrroom-exhibit-actions').forEach((row) => {
        const buttons = [...row.children].filter((b) => b.classList.contains('vrroom-exhibit-withicon'));
        if (!buttons.length || buttons.length !== row.children.length || !row.offsetParent) {
            return;
        }
        row.classList.remove('vrroom-exhibit-iconsonly');
        const cut = buttons.some((b) => {
            const words = b.querySelector('.vrroom-exhibit-words');
            return words && words.scrollWidth > words.clientWidth + 1;
        });
        row.classList.toggle('vrroom-exhibit-iconsonly', cut);
    });
};

/** @var {number} Milliseconds the pointer rests on a control before its tooltip shows. */
const HOVER_DELAY = 500;

/** @var {number} Milliseconds a finger is held on a control to show its tooltip instead of pressing it. */
const LONG_PRESS = 500;

/** @var {number} Pixels between a tooltip and the row it is for. */
const GAP = 8;

/**
 * Give a control its tooltip: shown on hover, keyboard focus and long press (attachTips), and read by a screen reader
 * as the control's description (a hidden copy it is described by).
 *
 * @param {HTMLElement} control The control.
 * @param {string} text The tooltip.
 * @param {string} id A unique id for the description.
 */
export const setTip = (control, text, id) => {
    if (!text) {
        return;
    }
    control.dataset.tip = text;
    const doc = control.ownerDocument;
    let described = doc.getElementById(id);
    if (!described) {
        // Kept together out of the way (in a button group it would spoil the group's rounded ends).
        let holder = doc.getElementById('vrroom-exhibit-tips');
        if (!holder) {
            holder = doc.createElement('div');
            holder.id = 'vrroom-exhibit-tips';
            holder.className = 'visually-hidden';
            (control.closest('[data-region="vrroom-exhibit"]') || doc.body).append(holder);
        }
        described = doc.createElement('span');
        described.id = id;
        holder.append(described);
    }
    described.textContent = text;
    control.setAttribute('aria-describedby', id);
};

/**
 * Where a tooltip goes: beside the panel (right of it, else left of it), level with its control and within the
 * window, so it covers none of the panel's controls; only where there is no room beside the panel (a phone), clear of
 * its control's row inside the panel (above it, else below it).
 *
 * @param {Object} row The row's box {left, top, right, bottom} (the control's own when it is in no row).
 * @param {Object} control The control's box.
 * @param {Object} tip The tooltip's size {width, height}.
 * @param {Object} panel The panel's box.
 * @param {Object} view The window's size {width, height}.
 * @returns {Object} {left, top, beside (whether it is beside the panel)}
 */
export const tipPlace = (row, control, tip, panel, view) => {
    const middle = (control.top + control.bottom) / 2;
    const level = Math.min(Math.max(4, middle - tip.height / 2), view.height - tip.height - 4);
    if (view.width - panel.right >= tip.width + GAP + 4) {
        return {left: panel.right + GAP, top: level, beside: true};
    }
    if (panel.left >= tip.width + GAP + 4) {
        return {left: panel.left - GAP - tip.width, top: level, beside: true};
    }
    const bounds = {left: Math.max(0, panel.left), top: Math.max(0, panel.top), right: Math.min(view.width, panel.right)};
    const centre = (control.left + control.right) / 2;
    const left = Math.min(Math.max(bounds.left + 4, centre - tip.width / 2), bounds.right - tip.width - 4);
    const above = row.top - GAP - tip.height;
    return {left: left, top: above >= bounds.top + 4 ? above : row.bottom + GAP, beside: false};
};

/**
 * Show tooltips for the controls inside a panel that have one (setTip): after the pointer rests on one for half a
 * second, at once when one gets the keyboard's focus, and while a finger holds one (which then is not pressed). It
 * goes at once when the pointer leaves or presses, on a click and on Escape, and never shows while a button is held
 * down or a slider dragged. It sits beside the panel (tipPlace()), never over its controls, and takes no clicks itself
 * (pointer-events: none), so a click always reaches the button under the pointer. It is hidden from assistive
 * technology: the control's description says the same.
 *
 * @param {HTMLElement} panel The panel.
 * @returns {Function} Hide the tooltip now; its dispose() takes the tooltip and its listeners away.
 */
export const attachTips = (panel) => {
    const doc = panel.ownerDocument;
    // Every listener goes with dispose() (the room started again after the list view adds its own).
    const listening = new AbortController();
    const on = {signal: listening.signal};
    const tip = doc.createElement('div');
    tip.className = 'vrroom-exhibit-tip d-none';
    tip.setAttribute('aria-hidden', 'true');
    panel.append(tip);
    let timer = null;
    let held = false;
    let down = false;
    let current = null;
    let pressAt = null;
    const hide = () => {
        clearTimeout(timer);
        tip.classList.add('d-none');
        current = null;
    };
    const show = (control) => {
        if (!control.isConnected || !control.dataset.tip || !control.offsetParent) {
            return;
        }
        current = control;
        tip.textContent = control.dataset.tip;
        tip.classList.remove('d-none');
        const view = doc.defaultView;
        const row = control.closest('.vrroom-exhibit-choices, .vrroom-exhibit-actions, .vrroom-exhibit-row') || control;
        const size = tip.getBoundingClientRect();
        const area = {width: view.innerWidth, height: view.innerHeight};
        const at = tipPlace(row.getBoundingClientRect(), control.getBoundingClientRect(), size,
            panel.getBoundingClientRect(), area);
        tip.style.left = `${Math.round(at.left)}px`;
        tip.style.top = `${Math.round(at.top)}px`;
        // A glass panel (backdrop-filter) is the containing block of what is fixed inside it: correct by where the
        // tooltip landed.
        const landed = tip.getBoundingClientRect();
        tip.style.left = `${Math.round(2 * at.left - landed.left)}px`;
        tip.style.top = `${Math.round(2 * at.top - landed.top)}px`;
    };
    const tipped = (e) => (e.target && e.target.closest ? e.target.closest('[data-tip]') : null);
    panel.addEventListener('pointerover', (e) => {
        const control = tipped(e);
        if (e.pointerType === 'touch' || down || !control || control === current) {
            return;
        }
        hide();
        timer = setTimeout(() => {
            if (!down) {
                show(control);
            }
        }, HOVER_DELAY);
    }, on);
    panel.addEventListener('pointerout', (e) => {
        const control = tipped(e);
        if (e.pointerType !== 'touch' && control && !control.contains(e.relatedTarget)) {
            hide();
        }
    }, on);
    panel.addEventListener('focusin', (e) => {
        const control = tipped(e);
        if (control && !down && control.matches(':focus-visible')) {
            show(control);
        }
    }, on);
    panel.addEventListener('focusout', hide, on);
    panel.addEventListener('pointerdown', (e) => {
        const control = tipped(e);
        held = false;
        down = true;
        hide();
        if (e.pointerType === 'touch' && control) {
            pressAt = [e.clientX, e.clientY];
            timer = setTimeout(() => {
                held = true;
                show(control);
            }, LONG_PRESS);
        }
    }, on);
    // A finger that moves (dragging a slider, scrolling the panel) is not a long press.
    panel.addEventListener('pointermove', (e) => {
        const moved = pressAt ? Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) : 0;
        if (e.pointerType === 'touch' && pressAt && !held && moved > 10) {
            clearTimeout(timer);
            pressAt = null;
        }
    }, on);
    doc.addEventListener('pointerup', () => {
        down = false;
        pressAt = null;
        clearTimeout(timer);
        if (held) {
            timer = setTimeout(hide, 1500);
        }
    }, {capture: true, signal: listening.signal});
    doc.addEventListener('pointercancel', () => {
        down = false;
        pressAt = null;
        hide();
    }, {capture: true, signal: listening.signal});
    // A long press shows the tooltip; it does not press the control too. Any other click hides it.
    panel.addEventListener('click', (e) => {
        if (held) {
            held = false;
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
        }
        hide();
    }, {capture: true, signal: listening.signal});
    panel.addEventListener('contextmenu', (e) => {
        if (held) {
            e.preventDefault();
        }
    }, on);
    panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && current) {
            e.stopPropagation();
            hide();
        }
    }, on);
    hide.dispose = () => {
        listening.abort();
        hide();
        tip.remove();
    };
    return hide;
};
