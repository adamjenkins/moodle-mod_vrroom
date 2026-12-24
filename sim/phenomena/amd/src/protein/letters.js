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
 * Letters as small bodies, all of one part in one drawn piece: bases, amino acids, the ends of strands, the ribosome's sites.
 *
 * @module     vrroomsim_phenomena/protein/letters
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Each letter: its width, and its lines, x and y in turn, on a grid where a capital is 6 high. */
const GLYPHS = {
    'A': [4, '0 0 2 6 4 0', '0.8 2.2 3.2 2.2'],
    'C': [4, '4 5 3 6 1 6 0 5 0 1 1 0 3 0 4 1'],
    'E': [4, '4 6 0 6 0 0 4 0', '0 3.1 3.2 3.1'],
    'G': [4, '4 5 3 6 1 6 0 5 0 1 1 0 3 0 4 1 4 2.7 2.4 2.7'],
    'H': [4, '0 0 0 6', '4 0 4 6', '0 3 4 3'],
    'I': [3, '0.4 6 2.6 6', '1.5 6 1.5 0', '0.4 0 2.6 0'],
    'K': [4, '0 0 0 6', '4 6 0 2.4', '1.4 3.7 4 0'],
    'L': [3.6, '0 6 0 0 3.6 0'],
    'M': [4.4, '0 0 0 6 2.2 2.5 4.4 6 4.4 0'],
    'N': [4, '0 0 0 6 4 0 4 6'],
    'P': [4, '0 0 0 6 3 6 4 5 4 4 3 3 0 3'],
    'S': [4, '4 5 3 6 1 6 0 5 0 4 1 3.2 3 2.8 4 2 4 1 3 0 1 0 0 1'],
    'T': [4, '0 6 4 6', '2 6 2 0'],
    'U': [4, '0 6 0 1 1 0 3 0 4 1 4 6'],
    'V': [4, '0 6 2 0 4 6'],
    'a': [3.4, '0.4 3.6 1.2 4 2.6 4 3.4 3.2 3.4 0', '3.4 2.2 1 2.2 0 1.4 0 0.7 0.8 0 2.2 0 3.4 1'],
    'e': [3.4, '0 2 3.4 2 3.4 3 2.5 4 1 4 0 3 0 1 1 0 2.6 0 3.4 0.6'],
    'h': [3.2, '0 6 0 0', '0 2.9 1.2 4 2.4 4 3.2 3.2 3.2 0'],
    'i': [1, '0.5 4 0.5 0', '0.5 5.3 0.5 6'],
    'l': [1, '0.5 6 0.5 0'],
    'o': [3.4, '1 4 2.4 4 3.4 3 3.4 1 2.4 0 1 0 0 1 0 3 1 4'],
    'r': [2.4, '0 4 0 0', '0 2.6 1.2 4 2.4 4'],
    's': [3, '3 3.5 2.2 4 0.8 4 0 3.2 0.6 2.2 2.4 1.8 3 0.9 2.2 0 0.8 0 0 0.5'],
    't': [2.6, '1 5.4 1 0.8 1.8 0 2.6 0', '0 4 2.4 4'],
    'u': [3.2, '0 4 0 1 0.9 0 2.2 0 3.2 1', '3.2 4 3.2 0'],
    'y': [3.4, '0 4 1.7 0', '3.4 4 1 -1.8'],
    '3': [4, '0 6 4 6 2 3.6 3.2 3.5 4 2.6 4 1 3 0 1 0 0 1'],
    '5': [4, '4 6 0.4 6 0.2 3.4 2.8 3.6 4 2.6 4 1 3 0 1 0 0 0.8'],
    '\u2032': [1, '0.8 6.2 0.2 4.4'],
};

/** How high a capital is on the grid; how thick and how deep a line, and the gap between two letters. */
const HIGH = 6;
const [THICK, DEEP, GAP] = [0.85, 0.5, 1.5];

const LINES = Object.fromEntries(Object.entries(GLYPHS).map(([id, [wide, ...lines]]) => [id, {wide, lines: lines.flatMap((line) => {
    const at = line.split(' ').map(Number);
    return Array.from({length: at.length / 2 - 1}, (_, i) => at.slice(i * 2, i * 2 + 4));
})}]));

// Whether a text can be written.
export const canWrite = (text) => [...text].every((id) => id in LINES);

/**
 * A writer: all it writes is one drawn piece.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @param {number} count How many lines at most.
 * @param {Object} material
 * @returns {Object} {mesh, clear(), write(text, [x, y, z] (its middle), high, share), done()}
 */
export const createWriter = (THREE, kit, count, material) => {
    const mesh = kit.swarm(count, kit.shape.box(1, 1, 1), material);
    const matrix = new THREE.Matrix4();
    let n = 0;
    return {
        mesh,
        clear() {
            n = 0;
        },
        write(text, [x, y, z], high, share = 1) {
            if (share < 0.02) {
                return;
            }
            const k = high / HIGH * share;
            const all = [...text].map((id) => LINES[id]);
            let left = x - (all.reduce((sum, one) => sum + one.wide + GAP, 0) - GAP) / 2 * k;
            all.forEach(({wide, lines}) => {
                lines.forEach(([x0, y0, x1, y1]) => {
                    const long = Math.hypot(x1 - x0, y1 - y0);
                    const [cos, sin] = [(x1 - x0) / long, (y1 - y0) / long];
                    const [a, b, c] = [(long + THICK * 0.7) * k, THICK * k, DEEP * k];
                    matrix.set(cos * a, -sin * b, 0, left + (x0 + x1) / 2 * k,
                        sin * a, cos * b, 0, y + ((y0 + y1) / 2 - HIGH / 2) * k, 0, 0, c, z, 0, 0, 0, 1);
                    mesh.setMatrixAt(n++, matrix);
                });
                left += (wide + GAP) * k;
            });
        },
        done() {
            if (n > count) {
                throw new Error(`${n} lines, room for ${count}`);
            }
            mesh.shown(n);
            mesh.instanceMatrix.needsUpdate = true;
        },
    };
};
