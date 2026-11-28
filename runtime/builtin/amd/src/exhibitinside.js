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
 * Inside an exhibit (DESIGN-exhibit-framework-BUILD section 3, slice 5, scale travel): the exhibit's inside is its own
 * small room at walking scale, which the viewer shows in place of the room as a portal would (viewer.js goInside());
 * this module is what one has there.
 *
 * - On a screen, a bar: where one is ("Inside the Test vessel, shown 60 times bigger"), a button per ride, the still
 *   view and Leave. A ride moves the visitor along its path at a constant, slow speed with the horizon level and the
 *   head free to look about; a vignette closes in a little while moving; "Leave the ride" (or Escape) stops it at
 *   once, on the floor below if there is one, else back where one came in. Nothing moves the camera that cannot be
 *   stopped that way.
 * - The still view: a place to watch from with nothing moving (the package's still).
 * - In a headset (untested in a headset here): the same choices as a board of buttons where one comes in, picked
 *   with the controller ray as stations are; during a ride, any select stops it.
 *
 * Events: a ride ridden to its end counts <exhibit>-ride-<id> (going inside is counted by the viewer).
 *
 * @module     vrroomruntime_builtin/exhibitinside
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString, getStrings} from 'core/str';
import {eventId} from 'vrroomruntime_builtin/exhibit';

/** @var {number[]} A headset button's size (m). */
const BUTTON = [0.42, 0.11];

/**
 * A button of the headset board: words on a dark rounded plate.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} text The words.
 * @param {string} action What a select does.
 * @returns {Object} THREE.Mesh
 */
const boardButton = (THREE, text, action) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 134;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(18, 22, 28, 0.9)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#ffc107';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    ctx.fillStyle = '#f4f6f8';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 30);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BUTTON[0], BUTTON[1]),
        new THREE.MeshBasicMaterial({map: texture, transparent: true}));
    mesh.userData.insideAction = action;
    mesh.name = `vrroom-inside-button-${action}`;
    return mesh;
};

/**
 * Create what one has inside an exhibit.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {root (the viewer's element), controls, record(id), leave() (the viewer takes one out),
 *     announce(text), isXr()}
 * @returns {Object} {enter(x, handle), exit(), active(), targets(), select(object), state(), dispose()}
 */
export const createInside = (THREE, env) => {
    const controls = env.controls;
    let here = null;
    let riding = null;
    let board = null;
    let still = false;
    const strings = {};
    getStrings(['exhibitinsideleave', 'exhibitinsidestill', 'exhibitinsideleaveride', 'exhibitinsideride']
        .map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
        .then(([leave, stillview, leaveride, ride]) => Object.assign(strings, {leave: leave, still: stillview,
            leaveride: leaveride, ride: ride}))
        .catch((e) => Log.debug(e));

    // The bar on a screen, and the vignette that closes a little while moving.
    const bar = document.createElement('section');
    bar.className = 'vrroom-inside-bar d-none';
    bar.setAttribute('data-region', 'vrroom-inside');
    const title = document.createElement('h3');
    title.className = 'vrroom-inside-title';
    const scale = document.createElement('p');
    scale.className = 'vrroom-inside-scale';
    const buttons = document.createElement('div');
    buttons.className = 'vrroom-inside-buttons';
    bar.append(title, scale, buttons);
    const vignette = document.createElement('div');
    vignette.className = 'vrroom-inside-vignette';
    vignette.setAttribute('aria-hidden', 'true');
    const stage = env.root.querySelector('[data-region="vrroom-exhibit"]') ?
        env.root.querySelector('[data-region="vrroom-exhibit"]').parentElement : env.root;
    stage.append(vignette, bar);

    const button = (text, action, extra = {}) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vrroom-gbtn';
        b.dataset.action = `vrroom-inside-${action}`;
        Object.keys(extra).forEach((key) => {
            b.dataset[key] = extra[key];
        });
        b.textContent = text;
        return b;
    };

    /** Show the bar's buttons for now: the rides, still and leave; or, while riding, only "Leave the ride". */
    const showButtons = () => {
        if (!here) {
            return;
        }
        if (riding) {
            const stop = button(strings.leaveride || 'Leave the ride', 'stopride');
            buttons.replaceChildren(stop);
            stop.focus();
            return;
        }
        const list = here.inside.rides.map((ride, i) => button(ride.title || ride.id, 'ride', {index: String(i)}));
        if (here.inside.still) {
            list.push(button(strings.still || 'Still view', 'still'));
        }
        list.push(button(strings.leave || 'Leave', 'leave'));
        buttons.replaceChildren(...list);
    };

    /**
     * Start a ride: along its path at its speed, constant, the head free.
     *
     * @param {number} index The ride.
     */
    const ride = (index) => {
        const r = here ? here.inside.rides[index] : null;
        if (!r || riding) {
            return;
        }
        let length = 0;
        for (let k = 1; k < r.path.length; k++) {
            length += Math.hypot(...r.path[k].map((v, j) => v - r.path[k - 1][j]));
        }
        const x = here;
        const started = controls.rideAlong(r.path, length / r.speed, () => {
            // Ridden to its end: counted, and standing on the floor there, free to walk.
            riding = null;
            vignette.classList.remove('vrroom-inside-moving');
            env.record(eventId(x.id, 'ride', r.id));
            showButtons();
        }, {land: true, linear: true});
        if (!started) {
            return;
        }
        riding = r;
        still = false;
        vignette.classList.add('vrroom-inside-moving');
        showButtons();
        getString('exhibitinsideriding', 'vrroomruntime_builtin', r.title || r.id).then(env.announce)
            .catch((e) => Log.debug(e));
    };

    /** Stop a ride at once: on the floor below, else back where one came in. */
    const stopRide = () => {
        if (!riding) {
            return;
        }
        riding = null;
        vignette.classList.remove('vrroom-inside-moving');
        if (!controls.stopRide()) {
            const entry = here.inside.entry;
            controls.teleport(entry.position, entry.yaw);
        }
        showButtons();
        getString('exhibitinsideleftride', 'vrroomruntime_builtin').then(env.announce).catch((e) => Log.debug(e));
    };

    /** The still view: a place to watch from, nothing moving. */
    const stillView = () => {
        const s = here ? here.inside.still : null;
        if (!s) {
            return;
        }
        stopRide();
        controls.teleport(s.position, s.yaw);
        still = true;
    };

    /**
     * Do a choice of the bar or the board.
     *
     * @param {string} action ride, still, leave or stopride
     * @param {number} [index] The ride.
     */
    const act = (action, index) => {
        if (action === 'ride') {
            ride(index);
        } else if (action === 'stopride') {
            stopRide();
        } else if (action === 'still') {
            stillView();
        } else if (action === 'leave') {
            stopRide();
            env.leave();
        }
    };

    bar.addEventListener('click', (e) => {
        const target = e.target.closest('[data-action^="vrroom-inside-"]');
        if (target) {
            act(target.dataset.action.replace('vrroom-inside-', ''), Number(target.dataset.index || 0));
        }
    });
    // Escape always stops a ride.
    const onKey = (e) => {
        if (riding && e.key === 'Escape') {
            e.preventDefault();
            stopRide();
        }
    };
    document.addEventListener('keydown', onKey, true);

    return {
        /**
         * Arrived inside an exhibit (its inside room showing): the bar, and the headset board where one came in.
         *
         * @param {Object} x {id, title, inside} (the exhibit's description).
         * @param {Object} handle The inside room's scene handle.
         */
        enter(x, handle) {
            here = x;
            riding = null;
            still = false;
            const scaled = Math.round(x.inside.scale || 1);
            Promise.all([getString('exhibitinsidetitle', 'vrroomruntime_builtin', x.title),
                scaled > 1 ? getString('exhibitinsidescale', 'vrroomruntime_builtin', scaled) : Promise.resolve('')])
                .then(([words, scaledwords]) => {
                    title.textContent = words;
                    scale.textContent = scaledwords;
                    env.announce(words);
                    return null;
                }).catch((e) => Log.debug(e));
            showButtons();
            bar.classList.remove('d-none');
            // The headset board: in front of where one comes in, at hand height, facing them.
            board = new THREE.Group();
            board.name = 'vrroom-inside-board';
            const choices = x.inside.rides.map((r, i) => ({text: r.title || r.id, action: `ride:${i}`}));
            if (x.inside.still) {
                choices.push({text: strings.still || 'Still view', action: 'still'});
            }
            choices.push({text: strings.leave || 'Leave', action: 'leave'});
            choices.forEach((c, i) => {
                const mesh = boardButton(THREE, c.text, c.action);
                mesh.position.set(0, -i * (BUTTON[1] + 0.02), 0);
                board.add(mesh);
            });
            const entry = x.inside.entry;
            const yaw = entry.yaw * Math.PI / 180;
            // Yaw θ looks toward (−sin θ, 0, −cos θ): the board 1.2 m ahead and a little to the right, facing back.
            board.position.set(entry.position[0] - Math.sin(yaw) * 1.2 + Math.cos(yaw) * 0.5, entry.position[1] + 1.3,
                entry.position[2] - Math.cos(yaw) * 1.2 - Math.sin(yaw) * 0.5);
            board.rotation.y = yaw;
            board.rotation.x = -0.25;
            board.visible = !!env.isXr();
            handle.root.add(board);
        },

        /** Left the inside: nothing of it stays. */
        exit() {
            if (riding) {
                riding = null;
                controls.stopRide();
            }
            vignette.classList.remove('vrroom-inside-moving');
            here = null;
            still = false;
            bar.classList.add('d-none');
            if (board) {
                board.children.forEach((m) => {
                    m.material.map.dispose();
                    m.material.dispose();
                    m.geometry.dispose();
                });
                if (board.parent) {
                    board.parent.remove(board);
                }
                board = null;
            }
        },

        /** Whether one is inside. */
        active: () => !!here,

        /** The headset board's buttons (the controller ray's targets), shown only in a headset. */
        targets() {
            if (board) {
                board.visible = !!env.isXr();
            }
            return board && board.visible ? board.children : [];
        },

        /**
         * A headset's select: a board button does its choice; during a ride any select stops it.
         *
         * @param {Object|null} object What the ray selected.
         * @returns {boolean} Whether it was taken.
         */
        select(object) {
            if (!here) {
                return false;
            }
            if (riding) {
                stopRide();
                return true;
            }
            const action = object && object.userData ? object.userData.insideAction : null;
            if (!action) {
                return false;
            }
            const [name, index] = action.split(':');
            act(name, Number(index || 0));
            return true;
        },

        /**
         * Where one is (for tests).
         *
         * @returns {Object} {inside: exhibit id or null, riding: ride id or null, still}
         */
        state: () => ({inside: here ? here.id : null, riding: riding ? riding.id : null, still: still}),

        /**
         * Do a choice as the bar would (for tests and the list of keys).
         *
         * @param {string} action ride, still, leave or stopride
         * @param {number} [index] The ride.
         */
        act: act,

        /**
         * Close the vignette while going in or out (no motion under reduced motion: a cut).
         *
         * @param {boolean} on Closed.
         */
        veil(on) {
            vignette.classList.toggle('vrroom-inside-closing', !!on);
        },

        /** Release everything. */
        dispose() {
            document.removeEventListener('keydown', onKey, true);
            this.exit();
            bar.remove();
            vignette.remove();
        },
    };
};
