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
 * A small in-world bar of buttons for a headset (0.2.6), where the page cannot be seen: an optional line of text and a
 * row or two of buttons, always facing the viewer. It floats over a point (a person's head: the person menu) or at the
 * lower edge of the view (a toast's question, a group talk's list). The XR input's ray tests getTargets(); a select on
 * one of them calls the item's press. Text is drawn on canvases with fillText, so nothing is ever read as markup.
 *
 * Used by the person menu (personview.js) and the group talk orbs.
 *
 * @module     vrroomruntime_builtin/xrbar
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** A button's size (m) at 1.5 m from the eye; further away the bar grows to stay as readable. */
const BUTTON_W = 0.3;
const BUTTON_H = 0.075;

/** Gap between buttons (m). */
const GAP = 0.012;

/** Most buttons in a row. */
const PER_ROW = 4;

/** Canvas pixels per metre. */
const PPM = 1400;

/** The distance at which the bar has its own size (m). */
const NEAR = 1.5;

/** A bar at the view's edge: this far ahead and this far down (m). */
const EDGE_AHEAD = 1.1;
const EDGE_DOWN = 0.38;

/** The colours: the room's dark glass, as the DOM menu. */
const COLOURS = {back: 'rgba(20, 24, 30, 0.92)', text: '#f4f6f8', button: '#2b313b', pressed: '#f4f6f8',
    pressedtext: '#14181e', border: 'rgba(244, 246, 248, 0.5)'};

/**
 * Draw a label on a canvas texture plane.
 *
 * @param {Object} THREE three.js.
 * @param {string} text Plain text.
 * @param {number} width Metres.
 * @param {number} height Metres.
 * @param {Object} look {back, text, border, bold}
 * @returns {Object} THREE.Mesh
 */
const labelPlane = (THREE, text, width, height, look) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PPM);
    canvas.height = Math.round(height * PPM);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = look.back;
    const r = Math.min(canvas.height / 3, 24);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(canvas.width, 0, canvas.width, canvas.height, r);
    ctx.arcTo(canvas.width, canvas.height, 0, canvas.height, r);
    ctx.arcTo(0, canvas.height, 0, 0, r);
    ctx.arcTo(0, 0, canvas.width, 0, r);
    ctx.closePath();
    ctx.fill();
    if (look.border) {
        ctx.strokeStyle = look.border;
        ctx.lineWidth = 3;
        ctx.stroke();
    }
    let size = Math.round(canvas.height * 0.42);
    ctx.font = `${look.bold ? 600 : 400} ${size}px system-ui, sans-serif`;
    while (size > 12 && ctx.measureText(text).width > canvas.width - 24) {
        size -= 2;
        ctx.font = `${look.bold ? 600 : 400} ${size}px system-ui, sans-serif`;
    }
    ctx.fillStyle = look.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 24);
    const texture = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    const material = new THREE.MeshBasicMaterial({map: texture, transparent: true, depthTest: false});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.renderOrder = 1000;
    return mesh;
};

/**
 * Where the items go: rows of at most PER_ROW, centred.
 *
 * @param {number} count Number of buttons.
 * @param {boolean} titled Whether a line of text sits above them.
 * @returns {Object} {buttons: [[x, y]], title: [x, y] or null, width, height}
 */
export const barLayout = (count, titled) => {
    const rows = Math.max(1, Math.ceil(count / PER_ROW));
    const cols = Math.min(PER_ROW, Math.max(1, count));
    const width = cols * BUTTON_W + (cols - 1) * GAP;
    const height = rows * BUTTON_H + (rows - 1) * GAP + (titled ? BUTTON_H + GAP : 0);
    const top = height / 2;
    const buttons = [];
    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / PER_ROW);
        const inrow = Math.min(PER_ROW, count - row * PER_ROW);
        const col = i % PER_ROW;
        const rowwidth = inrow * BUTTON_W + (inrow - 1) * GAP;
        const y = top - (titled ? BUTTON_H + GAP : 0) - row * (BUTTON_H + GAP) - BUTTON_H / 2;
        buttons.push([-rowwidth / 2 + col * (BUTTON_W + GAP) + BUTTON_W / 2, y]);
    }
    return {buttons: buttons, title: titled ? [0, top - BUTTON_H / 2] : null, width: width, height: height};
};

/**
 * One in-world bar.
 *
 * @param {Object} THREE three.js.
 * @param {Object} options {scene: the Object3D it is added to, camera, down: how far below the eye a bar at the view's
 *     edge hangs (m; default EDGE_DOWN)}
 * @returns {Object} {show(spec), hide(), isOpen(), getTargets(), select(object), holds(object), update()}
 */
export const createXrBar = (THREE, options) => {
    const group = new THREE.Group();
    group.visible = false;
    group.name = 'vrroom-xrbar';
    options.scene.add(group);
    let spec = null;
    let targets = [];
    const eye = new THREE.Vector3();
    const at = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    const quat = new THREE.Quaternion();

    const clear = () => {
        group.children.slice().forEach((child) => {
            group.remove(child);
            child.geometry.dispose();
            if (child.material.map) {
                child.material.map.dispose();
            }
            child.material.dispose();
        });
        targets = [];
    };

    const api = {
        /**
         * Show the bar.
         *
         * @param {Object} next {title: string or '', items: [{id, label, pressed}], anchor: () => THREE.Vector3 or null
         *     (null: the view's lower edge), onPress(id)}
         */
        show(next) {
            clear();
            spec = next;
            const items = Array.isArray(next.items) ? next.items : [];
            const layout = barLayout(items.length, !!next.title);
            if (next.title) {
                const title = labelPlane(THREE, String(next.title), layout.width, BUTTON_H,
                    {back: COLOURS.back, text: COLOURS.text, bold: true});
                title.position.set(layout.title[0], layout.title[1], 0);
                group.add(title);
            }
            items.forEach((item, i) => {
                const button = labelPlane(THREE, String(item.label), BUTTON_W, BUTTON_H, item.pressed
                    ? {back: COLOURS.pressed, text: COLOURS.pressedtext, border: COLOURS.border}
                    : {back: COLOURS.button, text: COLOURS.text, border: COLOURS.border});
                button.position.set(layout.buttons[i][0], layout.buttons[i][1], 0.002);
                button.userData.vrroomBarItem = item.id;
                group.add(button);
                targets.push(button);
            });
            group.visible = true;
            api.update();
        },

        /**
         * Hide the bar.
         */
        hide() {
            spec = null;
            group.visible = false;
            clear();
        },

        isOpen: () => !!spec,

        /**
         * The buttons, for the XR input's ray.
         *
         * @returns {Object[]}
         */
        getTargets: () => (spec ? targets.slice() : []),

        /**
         * Whether an object is part of this bar.
         *
         * @param {Object|null} object Object3D.
         * @returns {boolean}
         */
        holds(object) {
            let o = object;
            while (o) {
                if (o === group) {
                    return true;
                }
                o = o.parent;
            }
            return false;
        },

        /**
         * A select: when on a button, press it.
         *
         * @param {Object|null} object What the ray hit.
         * @returns {boolean} Whether it was this bar's.
         */
        select(object) {
            if (!spec || !object || object.userData.vrroomBarItem === undefined || targets.indexOf(object) === -1) {
                return false;
            }
            const current = spec;
            current.onPress(object.userData.vrroomBarItem);
            return true;
        },

        /**
         * Each frame: face the viewer, over its anchor or at the view's lower edge, grown with distance.
         */
        update() {
            if (!spec) {
                return;
            }
            const camera = options.camera;
            camera.getWorldPosition(eye);
            camera.getWorldQuaternion(quat);
            const anchor = typeof spec.anchor === 'function' ? spec.anchor() : null;
            if (anchor) {
                at.copy(anchor);
            } else {
                ahead.set(0, -(options.down || EDGE_DOWN), -EDGE_AHEAD).applyQuaternion(quat);
                at.copy(eye).add(ahead);
            }
            const parent = group.parent;
            if (parent) {
                parent.updateMatrixWorld();
                group.position.copy(parent.worldToLocal(at.clone()));
            } else {
                group.position.copy(at);
            }
            group.quaternion.copy(quat);
            const scale = Math.max(1, eye.distanceTo(at) / NEAR);
            group.scale.setScalar(scale);
        },

        /**
         * Remove it.
         */
        dispose() {
            api.hide();
            if (group.parent) {
                group.parent.remove(group);
            }
        },
    };
    return api;
};
