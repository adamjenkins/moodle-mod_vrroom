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
 * An exhibit in a headset (slice 3): its controls as a strip of buttons in front of it at hand height, and a card
 * over it for the part last pointed at. Both hang under the exhibit's group, so the controller ray that selects
 * stations and seats (viewer.js getTargets: the items' groups) selects them too; exhibit.js does what they say.
 * The strip shows only the tools the teacher offers.
 *
 * @module     vrroomruntime_builtin/exhibitxr
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number[]} A button's size (m). */
const BUTTON = [0.15, 0.056];

/** @var {number} Buttons per row. */
const PER_ROW = 5;

/**
 * A canvas texture with words on a rounded panel.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} width Canvas width (px).
 * @param {number} height Canvas height (px).
 * @returns {Object} {canvas, texture}
 */
const surface = (THREE, width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return {canvas: canvas, texture: texture};
};

/**
 * Write lines of text on a canvas, wrapped to its width.
 *
 * @param {HTMLCanvasElement} canvas The canvas.
 * @param {string[]} lines Paragraphs: the first bold.
 * @param {number} size Font size (px).
 */
const write = (canvas, lines, size) => {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(18, 22, 28, 0.88)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f4f6f8';
    ctx.textBaseline = 'top';
    let y = size * 0.5;
    lines.forEach((line, i) => {
        ctx.font = `${i === 0 ? 'bold ' : ''}${size}px sans-serif`;
        let row = '';
        String(line).split(/\s+/).forEach((word) => {
            const next = row ? `${row} ${word}` : word;
            if (ctx.measureText(next).width > canvas.width - size && row) {
                ctx.fillText(row, size * 0.5, y);
                y += size * 1.25;
                row = word;
            } else {
                row = next;
            }
        });
        ctx.fillText(row, size * 0.5, y);
        y += size * 1.5;
    });
};

/**
 * Make an exhibit's headset controls.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} x The exhibit (ex, item).
 * @param {Object} record The scene builder's record (group, mount).
 * @param {Object} labels The buttons' words by action (filled in when loaded).
 * @returns {Object} {group, actions, setVisible(on, playing), showCard(title, text), hideCard(), dispose()}
 */
export const createStrip = (THREE, x, record, labels) => {
    const offered = (tool) => !x.item.tools || x.item.tools[tool] !== false;
    const actions = [];
    if (x.ex.time && offered('time')) {
        actions.push('play', 'slower', 'faster', 'prev', 'next');
    }
    if ((x.ex.layers || []).length && offered('layers')) {
        actions.push('layers');
    }
    if ((x.ex.layers || []).some((l) => l.xray) && offered('xray')) {
        actions.push('xray');
    }
    if (x.ex.cut && offered('cut')) {
        actions.push('cut', 'cutless', 'cutmore');
    }
    if (x.ex.explode && offered('explode')) {
        actions.push('apartless', 'apartmore');
    }
    if (x.ex.inside && offered('inside')) {
        actions.push('inside');
    }
    const size = x.ex.size || [1, 1, 1];
    const group = new THREE.Group();
    group.name = 'vrroom-exhibit-strip';
    group.visible = false;
    group.position.set(0, 1.0, size[2] / 2 + 0.45);
    // Tilted a little towards a standing person.
    group.rotation.x = -0.35;
    const buttons = actions.map((action, i) => {
        const face = surface(THREE, 256, 96);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BUTTON[0], BUTTON[1]),
            new THREE.MeshBasicMaterial({map: face.texture, transparent: true}));
        const row = Math.floor(i / PER_ROW);
        const col = i % PER_ROW;
        const count = Math.min(PER_ROW, actions.length - row * PER_ROW);
        mesh.position.set((col - (count - 1) / 2) * (BUTTON[0] + 0.012), -row * (BUTTON[1] + 0.012), 0);
        mesh.userData.exhibitAction = action;
        mesh.name = `vrroom-exhibit-button-${action}`;
        group.add(mesh);
        return {action: action, mesh: mesh, face: face, drawn: ''};
    });
    record.group.add(group);

    // The card for the part last pointed at, over the exhibit.
    const cardface = surface(THREE, 512, 256);
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3),
        new THREE.MeshBasicMaterial({map: cardface.texture, transparent: true}));
    card.position.set(0, (record.mount ? record.mount.position.y : 0) + size[1] + 0.3, 0);
    card.visible = false;
    card.raycast = () => null;
    card.name = 'vrroom-exhibit-xrcard';
    record.group.add(card);

    return {
        group: group,
        actions: actions,

        /**
         * Show or hide the strip (a headset), its play button saying what a select does.
         *
         * @param {boolean} on In a headset.
         * @param {boolean} playing Whether time runs.
         */
        setVisible(on, playing) {
            group.visible = on;
            if (!on) {
                card.visible = false;
                return;
            }
            buttons.forEach((b) => {
                const key = b.action === 'play' && playing ? 'pause' : b.action;
                const text = labels[key] || '';
                if (text && b.drawn !== text) {
                    b.drawn = text;
                    write(b.face.canvas, [text], 34);
                    b.face.texture.needsUpdate = true;
                }
            });
        },

        /**
         * Show a part's card.
         *
         * @param {string} title The part's name.
         * @param {string} text What it does.
         */
        showCard(title, text) {
            write(cardface.canvas, [title, text], 30);
            cardface.texture.needsUpdate = true;
            card.visible = group.visible;
        },

        /** Hide the card. */
        hideCard() {
            card.visible = false;
        },

        /** Release the textures and meshes. */
        dispose() {
            buttons.forEach((b) => {
                b.face.texture.dispose();
                b.mesh.geometry.dispose();
                b.mesh.material.dispose();
            });
            cardface.texture.dispose();
            card.geometry.dispose();
            card.material.dispose();
        },
    };
};
