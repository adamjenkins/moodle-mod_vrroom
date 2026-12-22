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
 * Ready-made marks and letters to paint with: each a few strokes of the hand, so an arrow or a word looks sprayed,
 * chalked, brushed or written like a line drawn by hand (vrroomruntime_builtin/paint draws them).
 *
 * Strokes are lists of [x, y]: a mark fits in a square of side 1 round [0, 0]; a letter stands on y = 0, a capital is 1
 * high, and it begins at x = 0. y goes up.
 *
 * @module     vrroomruntime_builtin/paintmarks
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const PI = Math.PI;

/** Space between two letters, and a space's width (capital heights). */
const LETTERGAP = 0.24;
const SPACE = 0.5;

/**
 * Part of an ellipse.
 *
 * @param {number} cx Middle.
 * @param {number} cy Middle.
 * @param {number} rx Half width.
 * @param {number} ry Half height.
 * @param {number} from Angle it begins at (in half turns; 0 to the right, 0.5 up).
 * @param {number} to Angle it ends at.
 * @returns {number[][]}
 */
const arc = (cx, cy, rx, ry, from, to) => {
    const count = Math.max(4, Math.ceil(Math.abs(to - from) * 14));
    return Array.from({length: count + 1}, (_, i) => {
        const angle = (from + (to - from) * i / count) * PI;
        return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
    });
};

/**
 * A footprint: the outline of a sole and a heel.
 *
 * @param {number} x Its middle.
 * @param {number} y Its middle.
 * @returns {number[][][]}
 */
const foot = (x, y) => [arc(x, y + 0.1, 0.13, 0.19, 0, 2), arc(x, y - 0.23, 0.09, 0.08, 0, 2)];

/** The figures. */
const FIGURES = {
    '0': [arc(0.3, 0.5, 0.3, 0.5, 0.5, 2.5)],
    '1': [[[0.05, 0.78], [0.28, 1], [0.28, 0]]],
    '2': [[...arc(0.3, 0.71, 0.29, 0.29, 0.95, -0.2), [0, 0], [0.62, 0]]],
    '3': [[...arc(0.27, 0.75, 0.26, 0.25, 0.8, -0.45), ...arc(0.27, 0.26, 0.3, 0.26, 0.45, -0.85)]],
    '4': [[[0.46, 0], [0.46, 1], [0, 0.3], [0.66, 0.3]]],
    '5': [[[0.56, 1], [0.08, 1], [0.04, 0.56], ...arc(0.27, 0.32, 0.31, 0.32, 0.62, -0.85)]],
    '6': [[[0.5, 1], [0.12, 0.55], ...arc(0.3, 0.3, 0.29, 0.3, 0.85, 2.85)]],
    '7': [[[0, 1], [0.6, 1], [0.2, 0]]],
    '8': [arc(0.3, 0.76, 0.24, 0.24, -0.5, 1.5), arc(0.3, 0.26, 0.29, 0.26, 0.5, 2.5)],
    '9': [[...arc(0.3, 0.7, 0.29, 0.3, 0, 2), [0.48, 0.35], [0.2, 0]]],
};

/** The letters and signs: strokes, as wide as their farthest point. */
const LETTERS = Object.assign({
    'A': [[[0, 0], [0.36, 1], [0.72, 0]], [[0.13, 0.36], [0.59, 0.36]]],
    'B': [[[0, 0], [0, 1], [0.28, 1], ...arc(0.28, 0.77, 0.24, 0.23, 0.5, -0.5), [0, 0.54]],
        [[0.28, 0.54], ...arc(0.3, 0.27, 0.29, 0.27, 0.5, -0.5), [0, 0]]],
    'C': [arc(0.4, 0.5, 0.4, 0.5, 0.25, 1.75)],
    'D': [[[0, 0], [0, 1], [0.22, 1], ...arc(0.22, 0.5, 0.44, 0.5, 0.5, -0.5), [0, 0]]],
    'E': [[[0.56, 1], [0, 1], [0, 0], [0.58, 0]], [[0, 0.52], [0.46, 0.52]]],
    'F': [[[0.56, 1], [0, 1], [0, 0]], [[0, 0.52], [0.46, 0.52]]],
    'G': [[...arc(0.4, 0.5, 0.4, 0.5, 0.27, 1.95), [0.78, 0.45], [0.46, 0.45]]],
    'H': [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.52], [0.62, 0.52]]],
    'I': [[[0.06, 0], [0.06, 1]]],
    'J': [[[0.44, 1], [0.44, 0.24], ...arc(0.22, 0.24, 0.22, 0.24, 0, -1)]],
    'K': [[[0, 0], [0, 1]], [[0.58, 1], [0, 0.42]], [[0.2, 0.6], [0.62, 0]]],
    'L': [[[0, 1], [0, 0], [0.54, 0]]],
    'M': [[[0, 0], [0.04, 1], [0.4, 0.3], [0.76, 1], [0.8, 0]]],
    'N': [[[0, 0], [0, 1], [0.62, 0], [0.62, 1]]],
    'O': [arc(0.42, 0.5, 0.42, 0.5, 0.5, 2.5)],
    'P': [[[0, 0], [0, 1], [0.3, 1], ...arc(0.3, 0.74, 0.27, 0.26, 0.5, -0.5), [0, 0.48]]],
    'Q': [arc(0.42, 0.5, 0.42, 0.5, 0.5, 2.5), [[0.5, 0.24], [0.84, -0.06]]],
    'R': [[[0, 0], [0, 1], [0.3, 1], ...arc(0.3, 0.75, 0.27, 0.25, 0.5, -0.5), [0, 0.5]], [[0.26, 0.5], [0.6, 0]]],
    'S': [[...arc(0.3, 0.75, 0.27, 0.25, 0.2, 1.5), ...arc(0.3, 0.25, 0.3, 0.25, 0.5, -0.85)]],
    'T': [[[0, 1], [0.66, 1]], [[0.33, 1], [0.33, 0]]],
    'U': [[[0, 1], [0, 0.32], ...arc(0.31, 0.32, 0.31, 0.32, 1, 2), [0.62, 1]]],
    'V': [[[0, 1], [0.34, 0], [0.68, 1]]],
    'W': [[[0, 1], [0.22, 0], [0.46, 0.7], [0.7, 0], [0.92, 1]]],
    'X': [[[0, 0], [0.64, 1]], [[0, 1], [0.64, 0]]],
    'Y': [[[0, 1], [0.33, 0.48], [0.66, 1]], [[0.33, 0.48], [0.33, 0]]],
    'Z': [[[0, 1], [0.6, 1], [0, 0], [0.62, 0]]],
    'a': [[...arc(0.23, 0.3, 0.23, 0.3, 0.2, 1.8)], [[0.46, 0.6], [0.46, 0]]],
    'b': [[[0, 1], [0, 0]], arc(0.23, 0.3, 0.23, 0.3, 0.8, -0.8)],
    'c': [arc(0.24, 0.3, 0.24, 0.3, 0.25, 1.75)],
    'd': [arc(0.23, 0.3, 0.23, 0.3, 0.2, 1.8), [[0.46, 1], [0.46, 0]]],
    'e': [[[0.02, 0.32], [0.46, 0.32], ...arc(0.24, 0.3, 0.23, 0.3, 0.1, 1.75)]],
    'f': [[...arc(0.27, 0.8, 0.15, 0.2, 0.3, 1), [0.12, 0]], [[0, 0.58], [0.32, 0.58]]],
    'g': [arc(0.23, 0.3, 0.23, 0.3, 0.2, 1.8), [[0.46, 0.6], [0.46, -0.1], ...arc(0.24, -0.1, 0.22, 0.2, 0, -0.85)]],
    'h': [[[0, 1], [0, 0]], [[0, 0.32], ...arc(0.22, 0.36, 0.22, 0.24, 0.9, 0), [0.44, 0]]],
    'i': [[[0.05, 0.6], [0.05, 0]], [[0.05, 0.82], [0.05, 0.84]]],
    'j': [[[0.2, 0.6], [0.2, -0.12], ...arc(0.06, -0.12, 0.14, 0.18, 0, -0.6)], [[0.2, 0.82], [0.2, 0.84]]],
    'k': [[[0, 1], [0, 0]], [[0.4, 0.6], [0, 0.22]], [[0.14, 0.34], [0.44, 0]]],
    'l': [[[0.05, 1], [0.05, 0]]],
    'm': [[[0, 0.6], [0, 0]], [[0, 0.34], ...arc(0.17, 0.38, 0.17, 0.22, 0.9, 0), [0.34, 0]],
        [[0.34, 0.34], ...arc(0.51, 0.38, 0.17, 0.22, 0.9, 0), [0.68, 0]]],
    'n': [[[0, 0.6], [0, 0]], [[0, 0.32], ...arc(0.22, 0.36, 0.22, 0.24, 0.9, 0), [0.44, 0]]],
    'o': [arc(0.25, 0.3, 0.25, 0.3, 0.5, 2.5)],
    'p': [[[0, 0.6], [0, -0.32]], arc(0.23, 0.3, 0.23, 0.3, 0.8, -0.8)],
    'q': [arc(0.23, 0.3, 0.23, 0.3, 0.2, 1.8), [[0.46, 0.6], [0.46, -0.32]]],
    'r': [[[0, 0.6], [0, 0]], [[0, 0.32], ...arc(0.2, 0.36, 0.2, 0.24, 0.9, 0.3)]],
    's': [[...arc(0.2, 0.45, 0.18, 0.15, 0.2, 1.5), ...arc(0.2, 0.15, 0.2, 0.15, 0.5, -0.85)]],
    't': [[[0.14, 0.9], [0.14, 0.14], ...arc(0.28, 0.14, 0.14, 0.14, 1, 1.7)], [[0, 0.6], [0.34, 0.6]]],
    'u': [[[0, 0.6], [0, 0.24], ...arc(0.22, 0.24, 0.22, 0.24, 1, 1.95)], [[0.44, 0.6], [0.44, 0]]],
    'v': [[[0, 0.6], [0.22, 0], [0.44, 0.6]]],
    'w': [[[0, 0.6], [0.15, 0], [0.32, 0.44], [0.49, 0], [0.64, 0.6]]],
    'x': [[[0, 0], [0.42, 0.6]], [[0, 0.6], [0.42, 0]]],
    'y': [[[0, 0.6], [0.22, 0.02]], [[0.44, 0.6], [0.1, -0.32]]],
    'z': [[[0, 0.6], [0.4, 0.6], [0, 0], [0.42, 0]]],
    '.': [[[0.05, 0.02], [0.05, 0.04]]],
    ',': [[[0.1, 0.05], [0.02, -0.16]]],
    '!': [[[0.05, 1], [0.05, 0.3]], [[0.05, 0.02], [0.05, 0.04]]],
    '?': [[...arc(0.27, 0.74, 0.26, 0.26, 0.95, -0.3), [0.27, 0.42], [0.27, 0.28]], [[0.27, 0.02], [0.27, 0.04]]],
    '\'': [[[0.05, 1], [0.03, 0.78]]],
    '"': [[[0.04, 1], [0.03, 0.78]], [[0.24, 1], [0.23, 0.78]]],
    ':': [[[0.05, 0.1], [0.05, 0.12]], [[0.05, 0.5], [0.05, 0.52]]],
    ';': [[[0.1, 0.08], [0.02, -0.14]], [[0.09, 0.5], [0.09, 0.52]]],
    '-': [[[0, 0.45], [0.36, 0.45]]],
    '+': [[[0, 0.45], [0.48, 0.45]], [[0.24, 0.69], [0.24, 0.21]]],
    '=': [[[0, 0.56], [0.46, 0.56]], [[0, 0.32], [0.46, 0.32]]],
    '/': [[[0, -0.06], [0.42, 1.04]]],
    '(': [arc(0.3, 0.45, 0.28, 0.62, 0.65, 1.35)],
    ')': [arc(-0.1, 0.45, 0.28, 0.62, 0.35, -0.35)],
    '&': [[[0.66, 0], [0.16, 0.66], ...arc(0.3, 0.8, 0.16, 0.2, 1.1, -0.2), [0.08, 0.42],
        ...arc(0.28, 0.24, 0.27, 0.24, 0.85, 1.75), [0.64, 0.42]]],
    '#': [[[0.12, 0], [0.26, 1]], [[0.42, 0], [0.56, 1]], [[0, 0.34], [0.62, 0.34]], [[0.06, 0.66], [0.68, 0.66]]],
}, FIGURES);

/**
 * A figure as a mark: in the middle of its square.
 *
 * @param {number[][][]} strokes Its strokes as a letter.
 * @returns {number[][][]}
 */
const figure = (strokes) => strokes.map((stroke) => stroke.map(([x, y]) => [x - 0.3, y - 0.5]));

/** The marks, the first offered first. */
const SHAPES = Object.assign({
    arrow: [[[-0.5, 0], [0.47, 0]], [[0.14, 0.32], [0.5, 0], [0.14, -0.32]]],
    cross: [[[-0.4, 0.42], [0.4, -0.42]], [[0.4, 0.42], [-0.4, -0.42]]],
    circle: [arc(0, 0, 0.46, 0.46, 0.55, 2.62)],
    tick: [[[-0.45, -0.04], [-0.13, -0.38], [0.47, 0.4]]],
    star: [Array.from({length: 6}, (_, i) => [0.5 * Math.cos(PI / 2 + i * 4 * PI / 5), 0.5 * Math.sin(PI / 2 + i * 4 * PI / 5)])],
    heart: [Array.from({length: 45}, (_, i) => {
        const t = i / 44 * 2 * PI;
        return [0.03 * 16 * Math.pow(Math.sin(t), 3),
            0.03 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
    })],
    question: [[...arc(0, 0.2, 0.25, 0.27, 0.95, -0.35), [0, -0.1], [0, -0.22]], [[0, -0.46], [0, -0.45]]],
    footprints: [...foot(-0.22, -0.16), ...foot(0.22, 0.2)],
}, Object.fromEntries(Object.entries(FIGURES).map(([name, strokes]) => ['figure' + name, figure(strokes)])));

/** The marks' names, in the editor's order. */
export const MARKS = Object.freeze(['arrow', 'cross', 'circle', 'tick', 'star', 'heart', 'question', 'footprints',
    'figure0', 'figure1', 'figure2', 'figure3', 'figure4', 'figure5', 'figure6', 'figure7', 'figure8', 'figure9']);

/**
 * A mark's strokes, a little uneven, as a hand makes them.
 *
 * @param {string} name One of MARKS.
 * @param {Function|null} next Random numbers 0..1, or null for even strokes (a button's picture).
 * @returns {number[][][]} Empty for a name not known.
 */
export const markStrokes = (name, next = null) => (MARKS.includes(name) ? SHAPES[name] : []).map((stroke) => {
    const [a, b] = next ? [(next() - 0.5) * 0.07, (next() - 0.5) * 0.07] : [0, 0];
    return stroke.map(([x, y]) => [x + a * y, y + b * x]);
});

/**
 * Whether every letter of a word can be drawn in strokes.
 *
 * @param {string} text The word.
 * @returns {boolean}
 */
export const canLetter = (text) => Array.from(text).every((c) => c === ' ' || Object.prototype.hasOwnProperty.call(LETTERS, c));

/**
 * A word's strokes, in the middle of [0, 0], a capital 1 high.
 *
 * @param {string} text The word (canLetter()).
 * @param {Function|null} next Random numbers 0..1, or null for even letters.
 * @returns {number[][][]}
 */
export const wordStrokes = (text, next = null) => {
    const strokes = [];
    let x = 0;
    Array.from(text).forEach((c) => {
        if (c === ' ') {
            x += SPACE;
            return;
        }
        const letter = LETTERS[c];
        const [lean, lift] = next ? [(next() - 0.5) * 0.08, (next() - 0.5) * 0.06] : [0, 0];
        const wide = Math.max(...letter.flat().map((p) => p[0]));
        letter.forEach((stroke) => strokes.push(stroke.map(([a, b]) => [x + a + lean * b, b + lift])));
        x += wide + LETTERGAP;
    });
    const middle = (x - LETTERGAP) / 2;
    return strokes.map((stroke) => stroke.map(([a, b]) => [a - middle, b - 0.5]));
};
