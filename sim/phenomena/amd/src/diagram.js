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
 * A diagram beside a phenomenon: a board with two axes, their names and marks, curves, and a dot for the present moment.
 *
 * All that is written on it is one picture, so that a resting phenomenon stays cheap to draw.
 *
 * @module     vrroomsim_phenomena/diagram
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const COLOURS = {board: 0x1d232a, axis: 0xb9c0c7, line: 0xf4f6f8, dot: 0xffd23f};

/** The room round the axes for what is written there: left, right, below, above (m). */
const EDGE = {left: 0.075, right: 0.03, below: 0.075, above: 0.04};

/** Points of the picture for each metre. */
const FINE = 1600;

/**
 * Something written on a flat transparent sheet.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} wide (m)
 * @param {number} high (m)
 * @param {Object[]} words [{text, at: [x, y] (m, from the middle), size (m), up (written upward)}]
 * @returns {Object|null} THREE.Mesh, its dispose() on userData; null where nothing can be written (a test)
 */
export const sheet = (THREE, wide, high, words) => {
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
    const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!g) {
        return null;
    }
    canvas.width = Math.round(wide * FINE);
    canvas.height = Math.round(high * FINE);
    g.fillStyle = '#f4f6f8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    words.forEach(({text, at, size, up}) => {
        g.save();
        g.font = `600 ${Math.round(size * FINE)}px system-ui, sans-serif`;
        g.translate((at[0] + wide / 2) * FINE, (high / 2 - at[1]) * FINE);
        g.rotate(up ? -Math.PI / 2 : 0);
        // A long word in some language is made to fit.
        g.fillText(text, 0, 0, (up ? high : wide) * FINE * 0.96);
        g.restore();
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const made = new THREE.Mesh(new THREE.PlaneGeometry(wide, high),
        new THREE.MeshBasicMaterial({map: map, transparent: true, depthWrite: false}));
    made.userData.plain = true;
    made.userData.release = () => {
        map.dispose();
        made.material.dispose();
        made.geometry.dispose();
    };
    return made;
};

/**
 * Build a diagram.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit The toolbox (kit.js).
 * @param {Object} how
 * @param {number} how.wide The axis to the right (m).
 * @param {number} how.tall The axis upward (m).
 * @param {Object} how.across {word (what the axis shows), marks: [[share of the axis, text], ...]}
 * @param {Object} how.up The same for the axis upward.
 * @param {Array} [how.notes] [[across, up, text], ...] written at places of the diagram, in shares of the axes.
 * @returns {Object} {group, spot(across, up), curve(points, thick), dot(across, up), dispose()}
 */
export const createDiagram = (THREE, kit, {wide, tall, across, up, notes = []}) => {
    const {shape} = kit;
    const group = new THREE.Group();
    const [w, h] = [wide + EDGE.left + EDGE.right, tall + EDGE.below + EDGE.above];
    // The axes' corner, from the middle of the board.
    const [left, bottom] = [EDGE.left - w / 2, EDGE.below - h / 2];
    const spot = (a, b) => [left + a * wide, bottom + b * tall, 0.002];
    const marks = [...(across.marks || []).map(([a]) => shape.box(0.002, 0.012, 0.003, [left + a * wide, bottom - 0.005, 0])),
        ...(up.marks || []).map(([b]) => shape.box(0.012, 0.002, 0.003, [left - 0.005, bottom + b * tall, 0]))];
    group.add(kit.mesh(shape.box(w, h, 0.012, [0, 0, -0.012]), kit.paint(COLOURS.board, {rough: 0.9})),
        kit.piece([shape.box(wide, 0.003, 0.003, [left + wide / 2, bottom, 0]), shape.box(0.003, tall, 0.003,
            [left, bottom + tall / 2, 0]), ...marks], kit.paint(COLOURS.axis, {light: true})));
    const written = sheet(THREE, w, h, [
        ...(across.word ? [{text: across.word, at: [left + wide / 2, bottom - 0.053], size: 0.026}] : []),
        ...(up.word ? [{text: up.word, at: [left - 0.056, bottom + tall / 2], size: 0.026, up: true}] : []),
        ...(across.marks || []).map(([a, text]) => ({text, at: [left + a * wide, bottom - 0.023], size: 0.021})),
        ...(up.marks || []).map(([b, text]) => ({text, at: [left - 0.026, bottom + b * tall], size: 0.021})),
        ...notes.map(([a, b, text]) => ({text, at: [left + a * wide, bottom + b * tall], size: 0.024})),
    ]);
    if (written) {
        written.position.z = 0.004;
        written.renderOrder = 2;
        group.add(written);
    }
    const point = kit.mesh(shape.ball(0.0105, null, 16), kit.paint(COLOURS.dot, {light: true}));
    point.userData.plain = true;
    group.add(point);
    return {
        group, spot,

        /**
         * A line through places of the diagram: straight from one to the next.
         *
         * @param {Array} points [[across, up], ...]
         * @param {number} [thick] (m)
         * @returns {Object} The mesh
         */
        curve(points, thick = 0.0055) {
            const pieces = points.slice(1).map((to, i) => {
                const [a, b] = [spot(...points[i]), spot(...to)];
                return shape.box(Math.hypot(b[0] - a[0], b[1] - a[1]) + thick * 0.6, thick, 0.003,
                    [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.001], [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]);
            });
            const made = kit.piece(pieces, kit.paint(COLOURS.line, {light: true}));
            made.userData.plain = true;
            group.add(made);
            return made;
        },

        /**
         * Set the dot; without a place it is not shown.
         *
         * @param {number|null} a
         * @param {number|null} b
         */
        dot(a, b) {
            point.visible = Number.isFinite(a) && Number.isFinite(b) && a !== null && b !== null;
            if (point.visible) {
                point.position.set(...spot(a, b));
            }
        },

        /** Release what is written. */
        dispose() {
            if (written) {
                written.userData.release();
            }
        },
    };
};
