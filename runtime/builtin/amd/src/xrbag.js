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
 * The things a student carries, in a headset, where the page's bag cannot be seen: a card in the room, a note at a time, its
 * letters as large as those of what somebody says (xrtalk.js). The wrist opens it, or a rule at one note. It stands before the
 * visitor, or beside the panel of an open talk or question, and stays there until they go somewhere else.
 *
 * @module     vrroomruntime_builtin/xrbag
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {XrCard} from 'vrroomruntime_builtin/xrcard';
import {PANEL, NEAR, FAR, MOVED, LOOK, pagesOf, besideHead, cardHeight, roomFor} from 'vrroomruntime_builtin/xrtalk';
import {pointsOf} from 'vrroomruntime_builtin/inway';

/** Between two cards (radians). */
const BETWEEN = 0.1;

/**
 * An angle between -π and π.
 *
 * @param {number} angle Radians.
 * @returns {number}
 */
const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * What is open in the room, for the bag to stand beside: a talk, else a question or a message.
 *
 * @param {Object|null} talk The talk's card (xrtalk.js).
 * @param {Object|null} panels The room's panels (xrpanel.js).
 * @param {Object|null} [menu] The hand menu, its guide standing in the room (xrmenu.js).
 * @returns {Object|null} placeBag()'s taken
 */
export const openInRoom = (talk, panels, menu = null) => {
    const at = talk && talk.where();
    if (at) {
        return at;
    }
    return (panels && panels.isOpen() && panels.where()) || (menu && menu.where()) || null;
};

/**
 * Where the card stands: straight ahead; beside an open talk on the other side of the speaker's head; beside anything else that
 * is open on the side the visitor looks to.
 *
 * @param {Object} from {eye: [x, y, z], yaw (radians: the way the visitor looks, 0 along -z, to the left positive), floor (y
 *     under the visitor), taken: null, or what is open {at: [x, y, z], half (its half width in the view, radians), side (1 right
 *     of the speaker's head, -1 left, 0 beside nobody), head: [x, y, z] the speaker's}}
 * @param {Object} size {width, height} of the card (m) at FAR.
 * @param {Function} [clear] (from, to, points) → whether nothing of the room is between; points: the card's (inway.js).
 * @returns {Object} {at: [x, y, z], scale (of the card, for its distance)}
 */
export const placeBag = (from, size, clear = () => true) => {
    const {eye, yaw, taken} = from;
    const toward = (point) => Math.atan2(eye[0] - point[0], eye[2] - point[2]);
    let angle = yaw;
    let away = NEAR;
    if (taken && taken.side) {
        const apart = Math.hypot(taken.head[0] - eye[0], taken.head[2] - eye[2]);
        angle = toward(taken.head) + taken.side * besideHead(apart, size.width);
        away = Math.max(NEAR, Math.min(FAR, apart));
    } else if (taken) {
        const there = toward(taken.at);
        angle = there + (turn(yaw - there) < 0 ? -1 : 1) * (taken.half + BETWEEN + Math.atan2(size.width / 2, FAR));
    }
    const spot = (d) => [eye[0] - Math.sin(angle) * d, cardHeight(from, size.height, d), eye[2] - Math.cos(angle) * d];
    // Before a wall, not in it.
    const distance = roomFor(away, (d) => clear(eye, spot(d), pointsOf(spot(d), eye,
        {width: size.width * d / FAR, height: size.height * d / FAR})));
    return {at: spot(distance), scale: distance / FAR};
};

/**
 * Stand a card where it can be read: when it opens, when the visitor has gone somewhere else, or when a talk or a question
 * opens where it stands.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {parent, camera, floor(), taken(), clear(from, to)}, as createXrBag()'s.
 * @param {XrCard} card The card, in env.parent.
 * @returns {Object} {again() (the next look() places it anew), look(), where() → {at, side: 0, half} for a card beside it, or null}
 */
export const createStand = (THREE, env, card) => {
    let place = null;
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();
    return {
        again() {
            place = null;
        },
        where: () => (place ? {at: place.at, side: 0, half: Math.atan2(card.metres / 2, FAR)} : null),
        look() {
            env.camera.getWorldPosition(eye);
            const taken = env.taken();
            const key = taken ? taken.at.map((one) => one.toFixed(1)).join() + taken.side : '';
            const moved = !place || Math.hypot(eye.x - place.eye[0], eye.y - place.eye[1], eye.z - place.eye[2]) > MOVED;
            if (!moved && (!key || key === place.key)) {
                return;
            }
            env.camera.getWorldDirection(gaze);
            const from = {eye: eye.toArray(), yaw: Math.atan2(-gaze.x, -gaze.z), floor: env.floor(), taken: taken};
            const {at, scale} = placeBag(from, {width: card.metres, height: card.panelheight * card.px}, env.clear);
            place = {eye: from.eye, key: key, at: at};
            env.parent.updateWorldMatrix(true, false);
            card.group.scale.setScalar(scale);
            card.group.position.copy(env.parent.worldToLocal(new THREE.Vector3(...at)));
            card.group.updateWorldMatrix(true, false);
            card.group.lookAt(eye.x, at[1], eye.z);
        },
    };
};

/**
 * Create the bag of an XR session.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {parent: Object3D the card is added to, camera: the XR camera, floor() (y under the visitor), items() →
 *     what the student holds [{id, name, text, note}], taken() → what else is open (placeBag()) or null, clear(from, to),
 *     words() → {title, empty, notes (the heading over a note)}}
 * @returns {Object} {open(id), close(), isOpen(), refresh() (what is held has changed), getTargets(), point(objects),
 *     select(object), update(dt), state(), dispose()}
 */
export const createXrBag = (THREE, env) => {
    const card = new XrCard(THREE, PANEL);
    card.group.name = 'vrroom-xr-bag';
    card.group.visible = false;
    env.parent.add(card.group);
    let open = false;
    // Every page of every note, and the one that shows: {id, name, text, note}.
    let pages = [];
    let page = 0;
    let wait = 0;
    const stand = createStand(THREE, env, card);

    const draw = () => {
        const words = env.words();
        const now = pages[page];
        card.clearMeshes();
        card.build({
            title: now ? now.name : words.title,
            corner: {action: 'close', label: '×', look: 'secondary'},
            paragraphs: [{text: now && now.note && words.notes ? words.notes : '', style: 'note'},
                {text: now ? now.text : words.empty, style: 'line'},
                {text: pages.length > 1 ? (page + 1) + ' / ' + pages.length : '', style: 'note'}],
            buttons: [page > 0 ? {action: 'back', label: '‹', look: 'secondary'} : null,
                page < pages.length - 1 ? {action: 'next', label: '›', look: 'secondary'} : null].filter((button) => button),
        });
        card.group.visible = true;
    };

    const read = () => {
        pages = env.items().flatMap((item) => pagesOf(card, item.text)
            .map((text) => ({id: item.id, name: item.name, text: text, note: !!item.note})));
    };

    const api = {
        isOpen: () => open,

        /**
         * Open it.
         *
         * @param {string} [id] At this note; the first one else.
         */
        open(id = '') {
            read();
            page = Math.max(0, pages.findIndex((one) => one.id === id));
            open = true;
            stand.again();
            draw();
            stand.look();
        },

        close() {
            open = false;
            card.clearMeshes();
            card.group.visible = false;
        },

        refresh() {
            if (!open) {
                return;
            }
            const was = pages[page];
            const within = was ? page - pages.findIndex((one) => one.id === was.id) : 0;
            read();
            const first = was ? pages.findIndex((one) => one.id === was.id) : -1;
            page = first < 0 ? 0 : first + within;
            draw();
        },

        getTargets: () => (open ? card.targets.slice() : []),

        /** @param {Object[]} objects What the rays point at: the button among them is lit up. */
        point: (objects) => card.point(objects),

        /**
         * A controller's select.
         *
         * @param {Object} object What the ray hit.
         * @returns {boolean} Whether it was the card.
         */
        select(object) {
            const action = open ? card.actionOf(object) : null;
            if (action === null) {
                return false;
            }
            if (action === 'close') {
                api.close();
            } else if (action === 'next' || action === 'back') {
                page = Math.max(0, Math.min(pages.length - 1, page + (action === 'next' ? 1 : -1)));
                draw();
            }
            return true;
        },

        /**
         * Each frame.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            wait -= Number(dt) || 0;
            if (open && wait <= 0) {
                wait = LOOK;
                stand.look();
            }
        },

        /** @returns {Object} {open, id, buttons: [{action, at: [x, y, z] in the world}]}, for tests. */
        state: () => ({open: open, id: open && pages[page] ? pages[page].id : '', buttons: api.getTargets().map((mesh) => ({
            action: mesh.userData.vrroomPanelAction,
            at: mesh.getWorldPosition(new THREE.Vector3()).toArray()}))}),

        dispose() {
            api.close();
            env.parent.remove(card.group);
        },
    };
    return api;
};
