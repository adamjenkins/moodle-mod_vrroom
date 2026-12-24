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

const COLOURS = {back: 0x8a939b, board: 0x1d232a, axis: 0xb9c0c7, line: 0xf4f6f8, dot: 0xffd23f};

/** The room round the axes for what is written there: left, right, below, above (m). */
const EDGE = {left: 0.09, right: 0.03, below: 0.075, above: 0.04};

/** Points of the picture for each metre. */
const FINE = 1600;

/**
 * Something written on a flat transparent sheet.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} wide (m)
 * @param {number} high (m)
 * @param {Object[]} words [{text, at: [x, y] (m, from the middle), size (m), up (written upward), colour ('#rrggbb'),
 *     most (m): how long it may be, else up to the sheet's edge}]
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
    const font = (size) => `600 ${Math.round(size * FINE)}px system-ui, sans-serif`;
    // A long word in some language is written smaller, so that it stays on the sheet and beside the next one.
    const fits = words.map(({text, at, size, up, most}) => {
        g.font = font(size);
        const free = up ? high - 2 * Math.abs(at[1]) : wide - 2 * Math.abs(at[0]);
        const room = 0.96 * Math.min(most || Infinity, free) * FINE;
        return size * Math.min(1, room / (g.measureText(text).width || 1));
    });
    // Those that stand beside each other are all written as small as the longest needs.
    const least = Math.min(...fits.filter((size, i) => words[i].most));
    words.forEach(({text, at, up, colour, most}, i) => {
        g.save();
        g.fillStyle = colour || '#f4f6f8';
        g.font = font(most ? least : fits[i]);
        g.translate((at[0] + wide / 2) * FINE, (high / 2 - at[1]) * FINE);
        g.rotate(up ? -Math.PI / 2 : 0);
        g.fillText(text, 0, 0);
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
 * Several short texts, each at its own place, as one drawn piece with one picture.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string[]} texts
 * @param {number} size The side of each one's square (m).
 * @param {number[]} [colours] Each one's colour.
 * @returns {Object} {mesh (null where nothing can be written), put(i, [x, y, z], aside: it faces +x, not +z), dispose()}
 */
export const labels = (THREE, texts, size, colours = []) => {
    const count = texts.length;
    const mesh = sheet(THREE, size * count, size, texts.map((text, i) => ({text, at: [(i + 0.5 - count / 2) * size, 0],
        size: size * 0.75, colour: Number.isFinite(colours[i]) ? `#${colours[i].toString(16).padStart(6, '0')}` : null})));
    if (!mesh) {
        return {mesh, put: () => undefined, dispose: () => undefined};
    }
    const corners = [[0, 1], [1, 1], [0, 0], [1, 0]];
    const geometry = new THREE.BufferGeometry();
    const places = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
    geometry.setAttribute('position', places);
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(texts.flatMap((_, i) => corners
        .flatMap(([a, b]) => [(i + a) / count, b]))), 2));
    geometry.setIndex(texts.flatMap((_, i) => [0, 2, 1, 2, 3, 1].map((k) => 4 * i + k)));
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return {
        mesh,
        put(i, [x, y, z], aside = false) {
            corners.forEach(([a, b], k) => {
                const [right, up] = [(a - 0.5) * size, (b - 0.5) * size];
                places.setXYZ(4 * i + k, aside ? x : x + right, y + up, aside ? z - right : z);
            });
            places.needsUpdate = true;
        },
        dispose: mesh.userData.release,
    };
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
 * @param {number} [how.large] How much larger than usual it is written.
 * @param {boolean} [how.axes] false: only the board, for a plan.
 * @param {Array} [how.notes] [[across, up, text, most, size], ...] written at places of the diagram, in shares of the axes; most:
 *     how long it may be; size: how high the writing is (m).
 * @returns {Object} {group, spot(across, up), curve(points, thick), live(count, colour, thick), only(key, points), dot(across,
 * up), dispose()}
 */
export const createDiagram = (THREE, kit, {wide, tall, across, up, notes = [], large = 1, axes = true}) => {
    const {shape} = kit;
    const group = new THREE.Group();
    const [w, h] = [wide + (EDGE.left + EDGE.right) * large, tall + (EDGE.below + EDGE.above) * large];
    // The axes' corner, from the middle of the board.
    const [left, bottom] = [EDGE.left * large - w / 2, EDGE.below * large - h / 2];
    const spot = (a, b) => [left + a * wide, bottom + b * tall, 0.002];
    const marks = [...(across.marks || []).map(([a]) => shape.box(0.002, 0.012, 0.003, [left + a * wide, bottom - 0.005, 0])),
        ...(up.marks || []).map(([b]) => shape.box(0.012, 0.002, 0.003, [left - 0.005, bottom + b * tall, 0]))];
    group.add(kit.mesh(shape.box(w, h, 0.012, [0, 0, -0.012]), kit.paint(COLOURS.board, {rough: 0.9})),
        // From behind it is a plain grey board.
        kit.mesh(shape.box(w, h, 0.004, [0, 0, -0.02]), kit.paint(COLOURS.back, {rough: 0.9})));
    if (axes) {
        group.add(kit.piece([shape.box(wide, 0.003, 0.003, [left + wide / 2, bottom, 0]), shape.box(0.003, tall, 0.003,
            [left, bottom + tall / 2, 0]), ...marks], kit.paint(COLOURS.axis, {light: true})));
    }
    const written = sheet(THREE, w, h, [
        ...(across.word ? [{text: across.word, at: [left + wide / 2, bottom - 0.053 * large], size: 0.026 * large}] : []),
        ...(up.word ? [{text: up.word, at: [left - 0.068 * large, bottom + tall / 2], size: 0.026 * large, up: true}] : []),
        ...(across.marks || []).map(([a, text]) => ({text, at: [left + a * wide, bottom - 0.023 * large], size: 0.021 * large})),
        ...(up.marks || []).map(([b, text]) => ({text, at: [left - 0.026 * large, bottom + b * tall], size: 0.021 * large})),
        ...notes.map(([a, b, text, most, size = 0.024]) => ({text, at: [left + a * wide, bottom + b * tall], size,
            most: most * wide})),
    ]);
    if (written) {
        written.position.z = 0.004;
        written.renderOrder = 2;
        group.add(written);
    }
    const kinds = new Map();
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
         * A line that changes: as many points as said, set anew when it is needed.
         *
         * @param {number} count
         * @param {number} colour
         * @param {number} [thick] (m)
         * @returns {Object} {mesh, set(points)}
         */
        live(count, colour, thick = 0.0055) {
            const geometry = new THREE.BufferGeometry();
            const places = new THREE.BufferAttribute(new Float32Array(count * 6), 3);
            geometry.setAttribute('position', places);
            geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Array.from({length: count * 2},
                () => [0, 0, 1]).flat()), 3));
            geometry.setIndex(Array.from({length: count - 1}, (_, i) => [0, 2, 1, 1, 2, 3].map((k) => 2 * i + k)).flat());
            const mesh = kit.mesh(geometry, kit.paint(colour, {light: true}));
            mesh.frustumCulled = false;
            mesh.userData.plain = true;
            group.add(mesh);
            return {
                mesh,
                set(points) {
                    const list = points.map((p) => spot(...p));
                    list.forEach(([x, y, z], i) => {
                        const [a, b] = [list[Math.max(0, i - 1)], list[Math.min(count - 1, i + 1)]];
                        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                        const [right, up] = [(b[1] - a[1]) / long * thick / 2, -(b[0] - a[0]) / long * thick / 2];
                        places.setXYZ(2 * i, x + right, y + up, z + 0.001);
                        places.setXYZ(2 * i + 1, x - right, y - up, z + 0.001);
                    });
                    places.needsUpdate = true;
                },
            };
        },

        /**
         * Of several curves show one, drawn when it is first asked for.
         *
         * @param {number} key Which one.
         * @param {Function} points () => [[across, up], ...]
         */
        only(key, points) {
            if (!kinds.has(key)) {
                kinds.set(key, this.curve(points()));
            }
            kinds.forEach((line, k) => {
                line.visible = k === key;
            });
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
