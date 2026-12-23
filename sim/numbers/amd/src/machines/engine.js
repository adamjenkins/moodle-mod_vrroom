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
 * The engine: multiplying and dividing decimals with a hand crank and gears.
 *
 * The crank turns a gear; by way of a middle gear it turns the wheel gear, which always has 40 teeth. The gear on the crank
 * is exchanged with a lever: with 10 teeth one turn of the hand turns the wheel by 10/40 = 0.25, with 24 by 0.6, with 80 by 2.
 * So the factor can be counted on the teeth. A small locomotive runs along a track from 0 to 5, one whole for one turn of the
 * wheel, and every turn of the hand lays its own piece of track: 8 turns at 0.25 are 8 pieces that reach to 2, and how many
 * turns at 0.6 make 4.8 is the number of pieces up to 4.8.
 *
 * When the gear is exchanged the locomotive rolls home and the crank spins back to 0. The teeth really mesh: each gear's angle
 * follows from its neighbour's at the point where they touch. The middle gear hangs on an arm round the wheel's axle and
 * swings to where it touches both; it also makes the wheel turn the same way as the hand.
 *
 * The frame: the origin is on the ground under the machine's middle, x to the right, y up, z towards the visitor (metres).
 *
 * @module     vrroomsim_numbers/machines/engine
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Teeth of the wheel gear (and of the middle gear). */
export const WHEEL = 40;

/** @var {number[]} Teeth of the gears on the lever, smallest first: 0.25, 0.5, 0.6, 1, 1.5 and 2 turns of the wheel a turn. */
export const TEETH = [10, 20, 24, 40, 60, 80];

/** @var {number} The end of the track (turns of the wheel): the buffer. */
export const TRACK = 5;

/** @var {number} Most turns of the hand. */
export const TURNS = 10;

/** The parameters: turns of the hand, and which gear is on the crank. */
export const PARAMS = [
    {id: 'turns', min: 0, max: TURNS, step: 0.1, start: 0},
    {id: 'gear', min: 0, max: TEETH.length - 1, step: 1, start: 0},
];

/** What it measures: turns of the hand, the wheel's turns for one of them, and the wheel's turns so far. */
export const OUTPUTS = ['turns', 'ratio', 'wheel'];

const TAU = Math.PI * 2;

/** Metres of a gear's radius for one tooth: two gears that mesh need the same. */
export const MODULE = 0.0058;

/** Where the axles are: the crank's, and the wheel's. */
export const CRANK = {x: -0.49, y: 1.12};
export const AXLE = {x: 0.226, y: 1.12};

/** The crank's arm (m), its hub and how thick the arm is: slim, so that the smallest gear is seen behind them. */
const ARM = 0.22;
const HUB = 0.02;
const SLIM = 0.022;

/** The ring of beads round the crank: outside the ball that the hand holds. */
const RING = 0.335;

/** The track: its left end, the length of one whole, height, distance to the front, and its slope (radians). */
const RAIL = {x: -0.90, unit: 0.32, y: 0.63, z: 0.36, tilt: 0.95};

/** The lever's slot: x of the board, the lowest notch, the way from notch to notch, and its front. */
const SLOT = {x: 0.61, y: 1.02, step: 0.085, z: 0.20, grip: 0.16};

/** How much larger than the toolbox makes it the lever's grip is: a thumb on a tablet takes it from 2.6 m away. */
const THUMB = 1.5;

/** Each gear's colour (never red: red is what a hand takes). */
export const GEARS = [0xf2c230, 0xf08a3c, 0xe57fa6, 0xb65fc4, 0x4a7fd6, 0x7fb53c];

/** The colours of the turns of the hand and of the wheel's turns, wherever they stand: no gear has them. */
export const HAND = 0x7a4a2c;
export const ROUND = 0x1f8f8a;

/** The figures' colour. */
export const DARK = 0x3a2a20;

/** The middle of the track along x. */
const MIDDLE = RAIL.x + TRACK * RAIL.unit / 2;

const INK = '#3a2a20';
const CREAM = '#fff3d8';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * A number that is one, in a range.
 *
 * @param {*} x The value.
 * @param {number} most The largest.
 * @returns {number}
 */
const sound = (x, most) => clamp(Number(x) || 0, 0, most);

/**
 * Which gear stands on the crank (the lever may be between two notches while it is held).
 *
 * @param {Object} v The values.
 * @returns {number}
 */
const geared = (v) => Math.round(sound(v.gear, TEETH.length - 1));

/**
 * Turns of the wheel for one turn of the hand.
 *
 * @param {number} gear Which gear.
 * @returns {number} 0.25, 0.5, 0.6, 1, 1.5 or 2
 */
export const factor = (gear) => TEETH[gear] / WHEEL;

/**
 * What so many turns of the hand come to.
 *
 * @param {number} turns Turns of the hand
 * @param {number} ratio Turns of the wheel for each
 * @returns {Object} {turns, ratio, wheel}, exact to a thousandth
 */
export const reckon = (turns, ratio) => ({
    turns: Math.round(turns * 1000) / 1000,
    ratio,
    wheel: Math.round(Math.round(turns * 1000) * ratio) / 1000,
});

/**
 * What the machine measures.
 *
 * @param {Object} v {turns, gear}
 * @returns {Object} {turns, ratio, wheel}, exact to a thousandth
 */
export const measure = (v) => reckon(sound(v.turns, TURNS), factor(geared(v)));

/**
 * What may not be: a locomotive beyond the buffer, and one half way when the gear is exchanged: it goes home.
 *
 * @param {Object} v The values a hand or a slider wants.
 * @param {Object} before The values before.
 * @returns {Object} The values that count.
 */
export const limit = (v, before) => {
    // Only the lever was moved; a job may well set the gear and the turns together.
    if (before && geared(v) !== geared(before) && v.turns === before.turns) {
        return {...v, turns: 0};
    }
    // The last whole tenth of a turn before the buffer: every figure on the machine is one of a tenth.
    const most = Math.floor(TRACK / factor(geared(v)) * 10 + 1e-9) / 10;
    return {...v, turns: Math.min(sound(v.turns, TURNS), most)};
};

/**
 * How many turns of the hand with a new gear lead home from where the locomotive stood with the old one.
 *
 * @param {Object} before {turns, ratio}: how it stood
 * @param {number} ratio The new gear's
 * @returns {number} Turns of the hand, more than TURNS where the new gear is much smaller
 */
export const wayhome = (before, ratio) => before.turns * before.ratio / ratio;

/**
 * Where the middle gear hangs: touching both the crank's gear and the wheel gear, above them.
 *
 * @param {number} teeth Teeth of the crank's gear.
 * @returns {Object} {x, y}
 */
export const middle = (teeth) => {
    const far = AXLE.x - CRANK.x;
    const a = (teeth + WHEEL) * MODULE;
    const b = 2 * WHEEL * MODULE;
    const along = (far * far + a * a - b * b) / (2 * far);
    return {x: CRANK.x + along, y: CRANK.y + Math.sqrt(Math.max(0, a * a - along * along))};
};

/**
 * The angle of a gear whose teeth stand in the gaps of its neighbour.
 *
 * @param {number} angle The neighbour's angle (one of its teeth points there).
 * @param {number} teeth The neighbour's teeth.
 * @param {number} own This gear's teeth.
 * @param {number} towards The direction from the neighbour to this gear.
 * @returns {number}
 */
export const mesh = (angle, teeth, own, towards) => {
    const place = (towards - angle) * teeth / TAU;
    return towards + Math.PI - TAU / own * (0.5 - place);
};

/**
 * A figure as it is said: no zeros at the end that mean nothing.
 *
 * @param {number} x The figure.
 * @returns {string}
 */
export const figure = (x) => String(Math.round(x * 1000) / 1000);

/**
 * A colour with some white in it.
 *
 * @param {number} colour
 * @param {number} white 0 for none, 1 for white
 * @returns {number}
 */
const lighter = (colour, white) => [16, 8, 0].reduce((sum, shift) => {
    const part = Math.floor(colour / 2 ** shift) % 256;
    return sum + Math.round(part + (255 - part) * white) * 2 ** shift;
}, 0);

/**
 * The colour of a piece of track: its gear's, every other one lighter, so that one sees where a turn ends.
 *
 * @param {number} gear Which gear laid it
 * @param {number} k Its place in the row, from 0
 * @returns {number}
 */
export const pieceColour = (gear, k) => lighter(GEARS[gear], k % 2 ? 0.55 : 0.2);

/**
 * All meshes of a group that share a material as one mesh: what does not move against each other costs one drawing.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} group The group; its meshes are replaced.
 */
const join = (THREE, group) => {
    const parts = new Map();
    group.updateMatrixWorld(true);
    const home = group.matrixWorld.clone().invert();
    group.traverse((m) => {
        if (m.isMesh) {
            parts.set(m.material, [...(parts.get(m.material) || []), m]);
        }
    });
    const joined = [...parts].map(([material, list]) => {
        const all = {position: [], normal: []};
        list.forEach((m) => {
            const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
            g.applyMatrix4(home.clone().multiply(m.matrixWorld));
            Object.keys(all).forEach((name) => {
                const from = g.getAttribute(name).array;
                for (let i = 0; i < from.length; i++) {
                    all[name].push(from[i]);
                }
            });
            g.dispose();
            m.geometry.dispose();
        });
        const geometry = new THREE.BufferGeometry();
        Object.entries(all).forEach(([name, list_]) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(list_, 3)));
        return new THREE.Mesh(geometry, material);
    });
    group.clear();
    group.add(...joined);
};

/**
 * The machine.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} place Where, and with what.
 * @param {Object} place.parent The exhibit's frame.
 * @param {Object} place.kit The toolbox all machines share.
 * @returns {Object} {handles, draw(v, seconds, still, hand), dispose()}
 */
export const create = (THREE, {parent, kit}) => {
    const top = new THREE.Group();
    top.name = 'numbers-engine';
    parent.add(top);
    const textures = [];
    const M = {wood: kit.wood(), cream: kit.cream(), brass: kit.brass(), dark: kit.paint(0x6d4427), teal: kit.paint(ROUND),
        orange: kit.paint(0xf08a3c), green: kit.paint(0x3f8f5c), ink: kit.paint(0x3a2a20),
        steel: kit.paint(0x9aa3ad, {metal: 0.5, rough: 0.35})};
    const put = (geometry, material, x, y, z, into) => {
        const m = new THREE.Mesh(geometry, material);
        m.position.set(x, y, z);
        into.add(m);
        return m;
    };
    const box = (w, h, d, material, x, y, z, into) => put(new THREE.BoxGeometry(w, h, d), material, x, y, z, into);
    const rod = (r, length, material, x, y, z, into, sides = 20) => {
        const m = put(new THREE.CylinderGeometry(r, r, length, sides), material, x, y, z, into);
        m.rotation.x = Math.PI / 2;
        return m;
    };
    const group = (x, y, z, into = top) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        into.add(g);
        return g;
    };
    // A plate with figures of its own: rows of them in one drawing, painted again only when they change.
    const sign = (w, h, px, x, y, z, into) => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w * px);
        canvas.height = Math.round(h * px);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const material = new THREE.MeshBasicMaterial({map: texture, transparent: true, toneMapped: false});
        textures.push(texture, material);
        put(new THREE.PlaneGeometry(w, h), material, x, y, z, into);
        return (paint) => {
            const c = canvas.getContext('2d');
            c.clearRect(0, 0, canvas.width, canvas.height);
            paint(c, canvas.width, canvas.height);
            texture.needsUpdate = true;
        };
    };
    const write = (c, text, x, y, size, colour) => {
        c.font = `700 ${size}px "Atkinson Hyperlegible", "Noto Sans", "DejaVu Sans", Arial, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = colour;
        c.fillText(text, x, y);
    };
    const css = (colour) => `#${colour.toString(16).padStart(6, '0')}`;

    // What stands still: the cabinet, the back board, posts, axles, the desk's wood, the lever's board, the buffer.
    const still0 = group(0, 0, 0);
    box(2.16, 0.10, 0.62, M.dark, 0, 0.05, 0.02, still0);
    box(2.08, 0.46, 0.54, M.green, 0, 0.33, 0.02, still0);
    for (const x of [-0.78, -0.26, 0.26, 0.78]) {
        box(0.44, 0.34, 0.02, M.cream, x, 0.33, 0.295, still0);
        box(0.37, 0.27, 0.02, M.orange, x, 0.33, 0.302, still0);
        put(new THREE.SphereGeometry(0.035, 14, 8), M.brass, x, 0.33, 0.31, still0);
    }
    box(2.16, 0.05, 0.62, M.wood, 0, 0.585, 0.02, still0);
    box(1.98, 1.24, 0.04, M.cream, 0, 1.22, -0.24, still0);
    for (const x of [-1.02, 1.02]) {
        box(0.09, 1.56, 0.09, M.wood, x, 1.38, -0.22, still0);
        put(new THREE.SphereGeometry(0.065, 18, 12), M.brass, x, 2.21, -0.22, still0);
    }
    box(2.14, 0.08, 0.10, M.wood, 0, 1.86, -0.22, still0);
    box(1.72, 0.31, 0.05, M.dark, 0, 2.05, -0.21, still0);
    for (const [x, y] of [[CRANK.x, CRANK.y], [AXLE.x, AXLE.y]]) {
        box(0.09, y - 0.6, 0.05, M.dark, x, (y + 0.6) / 2, -0.15, still0);
        rod(0.028, 0.36, M.steel, x, y, -0.05, still0);
    }
    const slotmiddle = SLOT.y + 2.5 * SLOT.step;
    box(0.42, 0.58, 0.05, M.wood, SLOT.x + 0.065, slotmiddle, SLOT.z - 0.045, still0);
    for (const x of [-0.10, 0.10]) {
        box(0.05, slotmiddle + 0.28 - 0.6, 0.04, M.dark, SLOT.x + 0.065 + x, (slotmiddle + 0.28 + 0.6) / 2, SLOT.z - 0.09, still0);
    }
    box(0.026, 5 * SLOT.step + 0.05, 0.012, M.ink, SLOT.x + SLOT.grip, slotmiddle, SLOT.z - 0.016, still0);
    const desk = group(0, RAIL.y, RAIL.z, still0);
    desk.rotation.x = -RAIL.tilt;
    box(TRACK * RAIL.unit + 0.16, 0.25, 0.03, M.wood, MIDDLE, 0.10, -0.018, desk);
    box(0.03, 0.09, 0.07, M.dark, RAIL.x + TRACK * RAIL.unit + 0.055, 0.20, 0.03, desk);
    // A brass ring round the crank with ten beads: the tenths of a turn.
    put(new THREE.TorusGeometry(RING, 0.007, 8, 60), M.brass, CRANK.x, CRANK.y, 0.10, still0);
    box(0.03, CRANK.y - RING - 0.6, 0.02, M.brass, CRANK.x, (CRANK.y - RING + 0.6) / 2, 0.10, still0);
    // The post of the figure that counts the turns, on top of it.
    box(0.02, 0.05, 0.02, M.brass, CRANK.x, CRANK.y + RING + 0.025, 0.10, still0);
    for (let k = 0; k < 10; k++) {
        const a = k * TAU / 10;
        put(new THREE.SphereGeometry(k ? 0.015 : 0.024, 12, 8), k ? M.dark : M.orange, CRANK.x + Math.sin(a) * RING,
            CRANK.y + Math.cos(a) * RING, 0.104, still0);
    }
    join(THREE, still0);

    /**
     * A gear in the x-y plane, one tooth pointing along +x; its middle at the origin.
     *
     * @param {number} teeth Teeth.
     * @param {Object} material Its paint.
     * @param {Object} into Its group.
     * @returns {Object} The mesh.
     */
    const gear = (teeth, material, into) => {
        const r = teeth * MODULE;
        const shape = new THREE.Shape();
        // Foot, head, head, foot of a tooth: the part of the way to the next tooth, and out from the middle of the tooth.
        const tooth = [[-0.27, -0.0066], [-0.15, 0.0060], [0.15, 0.0060], [0.27, -0.0066]];
        [...Array(teeth).keys()].forEach((k) => tooth.forEach(([turn, out], n) => {
            const a = (k + turn) * TAU / teeth;
            shape[k + n === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * (r + out), Math.sin(a) * (r + out));
        }));
        shape.closePath();
        const spokes = teeth < WHEEL ? 0 : 5 + Number(teeth >= 2 * WHEEL);
        for (let k = 0; k < spokes; k++) {
            const a = (k + 0.5) * TAU / spokes;
            const hole = new THREE.Path();
            hole.absarc(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * (spokes === 6 ? 0.20 : 0.23), 0, TAU, true);
            shape.holes.push(hole);
        }
        const g = new THREE.ExtrudeGeometry(shape, {depth: 0.045, bevelEnabled: false, curveSegments: 12});
        g.translate(0, 0, -0.0225);
        return put(g, material, 0, 0, 0, into);
    };

    // The wheel gear: its face in ten parts, and a dark mark that stands at the top at every whole.
    const wheel = group(AXLE.x, AXLE.y, 0);
    gear(WHEEL, M.brass, wheel);
    for (let k = 0; k < 10; k++) {
        put(new THREE.CircleGeometry(WHEEL * MODULE - 0.014, 6, Math.PI / 2 - (k + 1) * TAU / 10, TAU / 10),
            k % 2 ? M.cream : M.teal, 0, 0, 0.0245, wheel);
    }
    box(0.026, 0.195, 0.012, M.ink, 0, 0.110, 0.033, wheel);
    rod(0.04, 0.05, M.brass, 0, 0, 0.04, wheel);
    join(THREE, wheel);

    // The middle gear, and the arm it hangs on from the wheel's axle.
    const idler = group(0, 0, 0);
    gear(WHEEL, M.steel, idler);
    const arm = group(AXLE.x, AXLE.y, -0.06);
    box(2 * WHEEL * MODULE + 0.06, 0.05, 0.02, M.dark, WHEEL * MODULE, 0, 0, arm);
    rod(0.03, 0.17, M.dark, 2 * WHEEL * MODULE, 0, 0.055, arm);
    join(THREE, arm);

    // The gears for the crank: only the one in use is there.
    const drivers = TEETH.map((teeth, k) => {
        const g = group(CRANK.x, CRANK.y, 0);
        gear(teeth, kit.paint(GEARS[k]), g);
        return g;
    });

    // What the hands take.
    const crank = kit.grip('crank', {radius: ARM, hub: HUB, arm: SLIM});
    crank.position.set(CRANK.x, CRANK.y, 0.12);
    top.add(crank);
    // A pointer in the plane of the beads: it meets the right one from wherever one looks.
    const pointer = group(0, 0, -0.018, crank);
    box(0.012, RING - 0.075, 0.006, M.ink, 0, (RING - 0.075) / 2, 0, pointer);
    const tip = put(new THREE.ConeGeometry(0.022, 0.055, 4), M.ink, 0, RING - 0.048, 0, pointer);
    tip.scale.z = 0.3;
    join(THREE, pointer);
    // The turns, counted where the eyes are.
    const count = kit.figure({height: 0.19, plate: null, colour: '#ffffff'});
    count.position.set(CRANK.x, CRANK.y + RING + 0.12, 0.125);
    top.add(count);
    box(0.29, 0.15, 0.02, kit.paint(HAND), CRANK.x, CRANK.y + RING + 0.12, 0.11, top);
    const lever = kit.grip('slide', {width: 0.15});
    lever.scale.setScalar(THUMB);
    top.add(lever);

    // Figures and the track.
    const names = sign(0.17, 6 * SLOT.step, 640, SLOT.x - 0.05, slotmiddle, SLOT.z - 0.016, top);
    const plate = group(0, RAIL.y, RAIL.z);
    plate.rotation.x = -RAIL.tilt;
    sign(TRACK * RAIL.unit + 0.10, 0.23, 700, MIDDLE, 0.10, 0.001, plate)((c, w, h) => {
        c.fillStyle = CREAM;
        c.fillRect(0, 0, w, h);
        for (let k = 0; k <= TRACK * 10; k++) {
            const x = (0.05 + k * RAIL.unit / 10) * 700;
            const whole = k % 10 === 0;
            if (k < TRACK * 10) {
                // The wheel's own ten parts, rolled out: one round is one whole.
                c.fillStyle = k % 2 ? CREAM : css(ROUND);
                c.fillRect(x, h * 0.42, RAIL.unit * 70, h * 0.13);
            }
            c.fillStyle = INK;
            const long = k % 5 === 0 ? 0.16 : 0.10;
            c.fillRect(x - (whole ? 5 : 1), h * 0.42, whole ? 10 : 2, h * (whole ? 0.26 : 0.10 + long));
            if (whole) {
                write(c, String(k / 10), x, h * 0.83, h * 0.32, INK);
            }
        }
    });
    const track = sign(TRACK * RAIL.unit, 0.08, 700, MIDDLE, 0.162, 0.004, plate);
    const board = sign(1.66, 0.26, 460, 0, 2.05, -0.183, top);

    // The locomotive behind the track, its funnel in front; its figure rides along.
    const loco = group(0, RAIL.y + 0.150, RAIL.z - 0.175);
    const body = put(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 18), M.teal, -0.055, 0.066, 0, loco);
    body.rotation.z = Math.PI / 2;
    box(0.06, 0.10, 0.085, M.orange, -0.140, 0.072, 0, loco);
    box(0.075, 0.014, 0.10, M.dark, -0.140, 0.128, 0, loco);
    box(0.18, 0.018, 0.08, M.ink, -0.088, 0.026, 0, loco);
    put(new THREE.CylinderGeometry(0.018, 0.011, 0.055, 14), M.brass, -0.022, 0.120, 0, loco);
    put(new THREE.SphereGeometry(0.017, 12, 8), M.brass, -0.066, 0.104, 0, loco);
    [-0.145, -0.085, -0.025].forEach((x) => [0.042, -0.042].forEach((z) => rod(0.021, 0.014, M.brass, x, 0.021, z, loco, 14)));
    join(THREE, loco);
    // A needle on the ruler itself, under the locomotive's nose: it reads the same from every side.
    const needle = group(0, 0.146, 0.007, plate);
    box(0.007, 0.125, 0.006, M.ink, 0, 0, 0, needle);
    // Before the boiler, so that it passes under the lever's figures.
    const flag = kit.figure({height: 0.085});
    flag.position.set(-0.085, 0.135, 0.065);
    loco.add(flag);

    let index = -1;
    let offset = 0;
    let left = 0;
    let before = {turns: 0, ratio: 1};
    let shown = '';
    let laid = '';
    let swing = null;

    /**
     * The gears' angles after so many turns of the hand: the wheel's, and from its teeth the middle gear's and the crank's gear's.
     *
     * @param {number} turns Turns of the hand.
     * @param {Object} at Where the middle gear is.
     * @returns {Object} {wheel, idler, driver}
     */
    const angles = (turns, at) => {
        const w = Math.PI / 2 - turns * factor(index) * TAU;
        const i = mesh(w, WHEEL, WHEEL, Math.atan2(at.y - AXLE.y, at.x - AXLE.x));
        return {wheel: w, idler: i, driver: mesh(i, WHEEL, TEETH[index], Math.atan2(CRANK.y - at.y, CRANK.x - at.x))};
    };

    /** Another gear on the crank: it is changed, and the lever's figures show which. */
    const exchange = () => {
        offset = angles(0, middle(TEETH[index])).driver;
        drivers.forEach((g, k) => {
            g.visible = k === index;
        });
        names((c, w, h) => TEETH.forEach((teeth, k) => {
            const y = h - (k + 0.5) * h / 6;
            c.globalAlpha = k === index ? 1 : 0.55;
            c.fillStyle = css(GEARS[k]);
            c.beginPath();
            c.roundRect(4, y - h / 12 + 3, w - 8, h / 6 - 6, 9);
            c.fill();
            c.globalAlpha = 1;
            if (k === index) {
                c.lineWidth = 6;
                c.strokeStyle = INK;
                c.stroke();
            }
            write(c, figure(factor(k)), w / 2, y + 2, h / 9, INK);
        }));
    };

    /**
     * The pieces of track: one colour for one turn of the hand, with its number once the turn is whole.
     *
     * @param {number} turns Turns of the hand.
     * @param {number} ratio Turns of the wheel for each.
     */
    const lay = (turns, ratio) => {
        // Its number comes with the whole turn, however little the piece has grown since.
        const key = `${Math.round(turns * 200)}|${Math.floor(turns + 1e-6)}|${ratio}`;
        if (key === laid) {
            return;
        }
        laid = key;
        track((c, w, h) => {
            for (let k = 0; k < turns; k++) {
                const from = k * ratio / TRACK * w;
                const to = Math.min(k + 1, turns) * ratio / TRACK * w;
                c.fillStyle = css(pieceColour(index, k));
                c.fillRect(from + 1.5, 0, Math.max(0, to - from - 3), h);
                if (turns >= k + 1 - 1e-6) {
                    write(c, String(k + 1), (from + to) / 2, h * 0.54, h * 0.80, INK);
                }
            }
        });
    };

    return {
        handles: [
            {param: 'turns', object: crank, kind: 'turn', axis: [0, 0, 1], from: 0, to: -TURNS * TAU,
                clicks: (v) => Math.round(sound(v.turns, TURNS) * 10)},
            {param: 'gear', object: lever, kind: 'slide', axis: [0, 1, 0], from: SLOT.y, sticky: 0.3,
                to: SLOT.y + (TEETH.length - 1) * SLOT.step},
        ],

        /**
         * Show these values.
         *
         * @param {Object} v {turns, gear}, between the steps while a hand moves.
         * @param {number} seconds Since the last frame.
         * @param {boolean} still No motion wanted: be there at once.
         */
        draw(v, seconds, still) {
            const now = geared(v);
            const ratio = factor(now);
            if (now !== index) {
                // The locomotive starts home from where it stood, and the crank spins back with it.
                left = index < 0 ? 0 : wayhome(before, ratio);
                index = now;
                exchange();
            }
            left = still || Math.abs(left) < 0.004 ? 0 : kit.ease(left, 0, seconds);
            const turns = clamp(sound(v.turns, TURNS) + left, 0, TRACK / ratio);
            before = {turns, ratio};

            // The middle gear swings to where it touches both.
            const goal = middle(TEETH[index]);
            const towards = Math.atan2(goal.y - AXLE.y, goal.x - AXLE.x);
            swing = still || swing === null || Math.abs(swing - towards) < 0.002 ? towards : kit.ease(swing, towards, seconds);
            const at = {x: AXLE.x + Math.cos(swing) * 2 * WHEEL * MODULE, y: AXLE.y + Math.sin(swing) * 2 * WHEEL * MODULE};
            const angle = angles(turns, goal);
            wheel.rotation.z = angle.wheel - Math.PI / 2;
            idler.position.set(at.x, at.y, 0);
            idler.rotation.z = angle.idler;
            arm.rotation.z = swing;
            drivers[index].rotation.z = angle.driver;
            // The gear sits fast on the crank's axle: what it has turned since 0 is what the hand has turned.
            crank.rotation.z = angle.driver - offset;
            lever.position.set(SLOT.x + SLOT.grip, SLOT.y + sound(v.gear, TEETH.length - 1) * SLOT.step, SLOT.z - 0.01);

            loco.position.x = RAIL.x + turns * ratio * RAIL.unit;
            needle.position.x = loco.position.x;
            lay(turns, ratio);
            // The figures go in tenths of a turn, so that the sum on the board is always exactly true.
            const m = reckon(Math.round(turns * 10) / 10, ratio);
            const text = [m.turns, m.ratio, m.wheel].map(figure);
            if (text.join() !== shown) {
                shown = text.join();
                flag.set(text[2]);
                count.set(text[0]);
                board((c, w, h) => {
                    [css(HAND), css(GEARS[index]), css(ROUND)].forEach((colour, k) => {
                        const x = [0.01, 0.36, 0.71][k] * w;
                        c.fillStyle = CREAM;
                        c.beginPath();
                        c.roundRect(x + 6, h * 0.07, 0.28 * w - 12, h * 0.86, 16);
                        c.fill();
                        c.lineWidth = 10;
                        c.strokeStyle = colour;
                        c.stroke();
                        write(c, text[k], x + 0.14 * w, h * 0.54, h * (text[k].length > 4 ? 0.50 : 0.62), INK);
                    });
                    write(c, '×', 0.325 * w, h * 0.52, h * 0.6, '#ffffff');
                    write(c, '=', 0.675 * w, h * 0.52, h * 0.6, '#ffffff');
                });
            }
        },

        /** Take it away. */
        dispose() {
            parent.remove(top);
            textures.forEach((x) => x.dispose());
            kit.free(top);
        },
    };
};
