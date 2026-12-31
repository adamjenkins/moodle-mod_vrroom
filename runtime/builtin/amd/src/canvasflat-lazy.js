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
 * A canvas from close by, flat on the page: to paint with a mouse, a finger, a pen (its pressure and its tilt count) or the
 * keyboard, with a slim bar of brushes and paints. From the room and from the list view.
 *
 * With the keyboard: the arrows move the brush (with Shift further), Space held down paints, Enter puts it down and lifts it.
 *
 * @module     vrroomruntime_builtin/canvasflat-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import Notification from 'core/notification';
import Templates from 'core/templates';
import {ICONS} from 'vrroomruntime_builtin/canvasicons-lazy';
import {mixPaint} from 'vrroomruntime_builtin/canvaspaint-lazy';
import {createHand} from 'vrroomruntime_builtin/canvasstore-lazy';
import {savePicture} from 'vrroomruntime_builtin/canvasexport-lazy';

/** @var {number} How hard a mouse or a finger presses. */
const PRESS = 0.65;

/** @var {number} A step of the arrow keys, as a share of the longest side; and with Shift. */
const STEP = 0.008;
const FAR = 5;

/** @var {number} How long (ms) "Begin again?" waits for its second press. */
const SURE = 5000;

/** @var {number} How long (ms) the brush must rest before its place is said. */
const RESTS = 700;

/** @var {number} How much of the brush's paint goes into a mixing place. */
const MIXES = 0.35;

const COMPONENT = 'vrroomruntime_builtin';

/**
 * The picture as a file.
 *
 * @param {HTMLElement} button The button that was pressed.
 * @param {string} as png, a4 or a3
 * @param {Object} studio
 * @param {Promise|null} about {title, by}: written under it.
 * @param {HTMLElement} live Where it is said that it went wrong.
 * @returns {Promise}
 */
const keep = async(button, as, studio, about, live) => {
    button.disabled = true;
    try {
        await savePicture(studio.size, studio.strokes(), as, studio.spec.name, await about);
    } catch (error) {
        live.textContent = String(error.message || error);
    }
    button.disabled = false;
};

// It is finished. (What cannot be kept is said.)
const finishIt = (studio) => studio.finish().catch(Notification.exception);

/**
 * The words of the bar.
 *
 * @param {Object} studio canvasstore-lazy.js createStudio()
 * @returns {Promise} What the template canvasflat needs.
 */
const contextOf = (studio) => {
    const paints = studio.paints.filter(([name]) => name);
    return getStrings([...studio.brushes.map((name) => ({key: `canvasbrush${name}`, component: COMPONENT})),
        ...paints.map(([name]) => ({key: `canvaspaint${name}`, component: COMPONENT}))]).then((texts) => ({
        title: studio.spec.name,
        picture: studio.spec.picture,
        icons: ['pick', 'undo', 'redo', 'clear', 'finish', 'save', 'picture', 'size', 'thick'].reduce((all, name) => {
            all[name] = ICONS[name];
            return all;
        }, {}),
        brushes: studio.brushes.map((name, i) => ({id: name, name: texts[i], icon: ICONS[name]})),
        paints: studio.paints.map(([name, colour]) => ({colour: colour,
            name: name ? texts[studio.brushes.length + paints.findIndex((one) => one[0] === name)] : colour})),
        wells: studio.settings.wells.map((colour, i) => ({n: i + 1, index: i})),
    }));
};

/**
 * Open the close-up.
 *
 * @param {HTMLElement} root Where it goes: the activity's root.
 * @param {Object} studio
 * @param {Object} env {about() → Promise of {title, by}, said(text), closed()}
 * @returns {Promise} {close()}
 */
export const openFlat = (root, studio, env) => contextOf(studio)
    .then((context) => Templates.renderForPromise('vrroomruntime_builtin/canvasflat', context)).then(({html, js}) => {
        const holder = document.createElement('div');
        root.append(holder);
        Templates.replaceNodeContents(holder, html, js);
        const dialog = holder.querySelector('dialog');
        const find = (name) => dialog.querySelector(`[data-region="vrroom-canvas-${name}"]`);
        const board = find('board');
        const ring = find('ring');
        const live = find('live');
        const hand = createHand(studio);
        const unlisten = [];
        // The brush of the keyboard: where it is (tenths of a millimetre), and whether it is down.
        const key = {x: studio.size.width / 2, y: studio.size.height / 2, down: false, timer: null, used: false};
        let picking = false;
        let sure = null;
        let canvas = null;

        const scale = () => board.getBoundingClientRect().width / studio.size.width;
        const placeOf = (e) => {
            const box = board.getBoundingClientRect();
            return [(e.clientX - box.left) / box.width * studio.size.width, (e.clientY - box.top) / box.height
                * studio.size.height];
        };
        const showRing = (x, y) => {
            const wide = Math.max(4, studio.width() * scale());
            ring.style.width = `${wide}px`;
            ring.style.height = `${wide}px`;
            ring.style.left = `${x / studio.size.width * 100}%`;
            ring.style.top = `${y / studio.size.height * 100}%`;
            ring.classList.remove('d-none');
        };
        const setPicking = (on) => {
            picking = on;
            dialog.classList.toggle('vrroom-canvas-picking', on);
            dialog.querySelector('[data-action="pick"]').setAttribute('aria-pressed', on ? 'true' : 'false');
        };
        const pickAt = (x, y) => {
            studio.set({colour: studio.painting().colourAt(x, y)});
            setPicking(false);
        };

        const mount = () => {
            canvas = studio.painting().canvas;
            canvas.classList.add('vrroom-canvas-picture');
            board.style.aspectRatio = `${studio.size.width} / ${studio.size.height}`;
            board.style.setProperty('--vrroom-canvas-ratio', String(studio.size.width / studio.size.height));
            board.prepend(canvas);
        };

        const refresh = () => {
            const {settings} = studio;
            dialog.querySelectorAll('[data-brush]').forEach((button) => button.setAttribute('aria-pressed',
                button.dataset.brush === settings.brush ? 'true' : 'false'));
            dialog.querySelectorAll('[data-paint]').forEach((button) => button.setAttribute('aria-pressed',
                button.dataset.paint === settings.colour ? 'true' : 'false'));
            dialog.querySelectorAll('[data-well]').forEach((button) => {
                const colour = settings.wells[Number(button.dataset.well)];
                button.style.backgroundColor = colour;
                button.dataset.empty = colour ? 'false' : 'true';
            });
            find('own').value = settings.colour;
            find('size').value = String(Math.round(studio.share() * 100));
            find('thick').value = String(settings.thick);
            dialog.querySelector('[data-action="undo"]').disabled = !studio.canUndo();
            dialog.querySelector('[data-action="redo"]').disabled = !studio.canRedo();
            dialog.querySelector('[data-action="finish"]').setAttribute('aria-pressed', studio.isFinished() ? 'true' : 'false');
        };

        // The pointer.
        const pressOf = (e) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : PRESS);
        const lieOf = (e) => (e.pointerType === 'pen' && (e.tiltX || e.tiltY) ? Math.atan2(e.tiltY, e.tiltX) * 180 / Math.PI + 90
            : null);
        let pointer = null;
        board.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || pointer !== null || !studio.loaded) {
                return;
            }
            e.preventDefault();
            board.focus({preventScroll: true});
            const [x, y] = placeOf(e);
            if (picking) {
                pickAt(x, y);
                return;
            }
            pointer = e.pointerId;
            board.setPointerCapture(pointer);
            hand.down(x, y, pressOf(e), lieOf(e));
        });
        board.addEventListener('pointermove', (e) => {
            const [x, y] = placeOf(e);
            showRing(x, y);
            if (e.pointerId !== pointer) {
                return;
            }
            const all = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
            (all.length ? all : [e]).forEach((one) => hand.move(...placeOf(one), pressOf(one), lieOf(one)));
        });
        const lift = (e) => {
            if (e.pointerId === pointer) {
                pointer = null;
                hand.up();
            }
        };
        board.addEventListener('pointerup', lift);
        board.addEventListener('pointercancel', lift);
        board.addEventListener('pointerleave', () => (key.used ? null : ring.classList.add('d-none')));

        // The keyboard.
        const setDown = (down) => {
            if (key.down === down || !studio.loaded) {
                return;
            }
            key.down = down;
            ring.classList.toggle('vrroom-canvas-down', down);
            if (down) {
                hand.down(key.x, key.y, PRESS);
            } else {
                hand.up();
            }
        };
        const ways = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
        board.addEventListener('keydown', (e) => {
            const way = ways[e.key];
            if (way) {
                e.preventDefault();
                key.used = true;
                const step = Math.max(studio.size.width, studio.size.height) * STEP * (e.shiftKey ? FAR : 1);
                key.x = Math.min(studio.size.width, Math.max(0, key.x + way[0] * step));
                key.y = Math.min(studio.size.height, Math.max(0, key.y + way[1] * step));
                showRing(key.x, key.y);
                if (key.down) {
                    hand.move(key.x, key.y, PRESS);
                }
                clearTimeout(key.timer);
                key.timer = setTimeout(() => {
                    live.textContent = `${Math.round(key.x / studio.size.width * 100)} % · ${
                        Math.round(key.y / studio.size.height * 100)} %`;
                }, RESTS);
            } else if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                if (e.repeat) {
                    return;
                }
                if (picking) {
                    pickAt(key.x, key.y);
                } else {
                    key.used = true;
                    showRing(key.x, key.y);
                    setDown(e.key === 'Enter' ? !key.down : true);
                }
            }
        });
        board.addEventListener('keyup', (e) => {
            if (e.key === ' ') {
                e.preventDefault();
                setDown(false);
            }
        });
        board.addEventListener('blur', () => setDown(false));

        // The bar.
        const calm = () => {
            clearTimeout(sure);
            sure = null;
            find('clearword').classList.add('d-none');
        };
        const mixIn = (i) => {
            const mine = studio.settings.colour;
            const there = studio.settings.wells[i];
            if (picking && there) {
                studio.set({colour: there});
                setPicking(false);
                return;
            }
            const mixed = there ? mixPaint(there, mine, MIXES) : mine;
            studio.well(i, mixed);
            studio.set({colour: mixed});
        };
        const actions = {
            pick: () => setPicking(!picking),
            undo: () => studio.undo(),
            redo: () => studio.redo(),
            clear: () => {
                if (sure === null) {
                    find('clearword').classList.remove('d-none');
                    sure = setTimeout(calm, SURE);
                    return;
                }
                calm();
                studio.clear();
            },
            finish: () => {
                finishIt(studio);
                live.textContent = find('finished').textContent;
            },
            picture: () => find('model').classList.toggle('d-none'),
            save: () => {
                const menu = find('saves');
                const open = menu.classList.toggle('d-none');
                dialog.querySelector('[data-action="save"]').setAttribute('aria-expanded', open ? 'false' : 'true');
            },
            close: () => close(),
        };
        dialog.addEventListener('click', (e) => {
            const button = e.target.closest('button');
            if (!button) {
                return;
            }
            const {brush, paint, well, action, as} = button.dataset;
            if (brush) {
                studio.set({brush: brush});
            } else if (paint) {
                studio.set({colour: paint});
            } else if (well) {
                mixIn(Number(well));
            } else if (as) {
                keep(button, as, studio, find('named').checked ? env.about() : null, live);
            } else if (action && actions[action]) {
                actions[action]();
            }
        });
        find('own').addEventListener('input', (e) => studio.set({colour: e.target.value}));
        find('size').addEventListener('input', (e) => studio.set({share: Number(e.target.value) / 100}));
        find('thick').addEventListener('input', (e) => studio.set({thick: Number(e.target.value)}));

        const close = () => {
            if (!holder.isConnected) {
                return;
            }
            setDown(false);
            hand.up();
            clearTimeout(key.timer);
            clearTimeout(sure);
            unlisten.forEach((stop) => stop());
            canvas.classList.remove('vrroom-canvas-picture');
            canvas.remove();
            dialog.close();
            holder.remove();
            studio.flush();
            env.closed();
        };
        dialog.addEventListener('cancel', (e) => {
            e.preventDefault();
            close();
        });
        // Its keys are not the room's.
        ['keydown', 'keyup'].forEach((type) => dialog.addEventListener(type, (e) => {
            if (e.key !== 'Escape') {
                e.stopPropagation();
            }
        }));
        unlisten.push(studio.on((what) => {
            if (what === 'all') {
                canvas.remove();
                mount();
            }
            if (what !== 'live') {
                refresh();
            }
        }));
        mount();
        refresh();
        dialog.showModal();
        board.focus({preventScroll: true});
        return {close: close};
    });
