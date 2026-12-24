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
 * The numbers of the electrolysis of water with sodium sulfate: charge, gases, colours, and one round of four electrons.
 *
 * From dev-docs phenomena/facts/28-electrolysis.md. Lengths in the close-ups are in ångström, above the metal's surface.
 *
 * @module     vrroomsim_phenomena/electrolysis/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'current', min: 0, max: 0.6, step: 0.1, start: 0.5},
    {id: 'swapped', min: 0, max: 1, step: 1, start: 0},
    {id: 'indicator', min: 0, max: 1, step: 1, start: 1},
];

/** Coulombs for a mole of electrons; the gas constant in kPa L/(mol K); 25 °C and the outside pressure. */
const FARADAY = 96485;
const GAS = 8.314;
const KELVIN = 298.15;
const PRESSURE = 101.325;

/** The run in seconds as shown: the supply goes on, off; the gases are let out from, to; the solutions poured together; the end. */
const ON = 4;
const OFF = 44;
const VENT = [48, 49];
const POUR = [49, 52];
const RUN = 56;

/** How many times faster than in reality the apparatus runs: 10 minutes of current in 40 seconds. */
export const FASTER = 15;

/**
 * The apparatus in real centimetres, heights above the foot of the solution: radius of the three tubes, the outer ones' closed top,
 * the floor and radius of the cup on the middle one, how high the solution stands in it at first, the electrodes from, to.
 */
export const VESSEL = {bore: 0.95, top: 35, cup: 36.6, wide: 3, filled: 37.1, plate: [2.8, 6.5]};

/** The tube that joins the three (its radius, its length without their walls), and the beaker's inner radius (cm). */
export const CROSS = {r: 0.7, length: 11.13};
export const BEAKER = 4;

/** Bubbles: how wide (cm); how fast such ones rise (cm/s); and how many times slower than all else they are shown. */
export const BUBBLE = {wide: 0.292, speed: 21.28, slowed: 15};

/** Where the lowest ones leave the metal (cm), and how many of each gas are on their way at the highest current. */
const LOWEST = 3.2;
export const BUBBLES = {hydrogen: 24, oxygen: 12};

/** How fast they rise on the screen (cm in a second), and how long the lowest one takes to the top (s as shown). */
const UP = BUBBLE.speed * FASTER / BUBBLE.slowed;
const FLIGHT = (VESSEL.top - LOWEST) / UP;

/** Drawing choices: the charge for which the close-ups show a round of four electrons; after which a tube has its colour (C). */
export const ROUND = 60;
const COLOURED = 50;

/** From here on (C) the solution at the electrodes has more of its new colour than of the old; it turns this much round it. */
const TINGED = 5;
const TURNING = 3;

/** Electrons for one molecule of each gas, and their molar masses. */
export const ELECTRONS = {hydrogen: 2, oxygen: 4};
export const MASS = {hydrogen: 2.01588, oxygen: 31.9988};

/** Atoms and charge of each kind of particle. */
export const KINDS = {
    water: {H: 2, O: 1, charge: 0}, hydroxide: {H: 1, O: 1, charge: -1}, hydrogenion: {H: 1, O: 0, charge: 1},
    hydrogen: {H: 2, O: 0, charge: 0}, oxygen: {H: 0, O: 2, charge: 0}, electron: {H: 0, O: 0, charge: -1},
};

/** Bonds (ångström) and half the angle in a water molecule. */
export const BOND = {water: 0.958, hydrogen: 0.741, oxygen: 1.208};
const HALF = 104.48 / 2 * Math.PI / 180;

/** In a round: until when the molecules come to the metal, and until when they have reacted. */
const COME = 0.3;
const REACTED = 0.5;

/** Halfway through the reaction the electrons are taken up or given off, and with that the ions have their charge. */
const TAKEN = (COME + 0.06 + REACTED) / 2;
const IDLE = 0.12;

/** The bubble in the close-ups: its radius when it first lies round its molecules, and in the end (ångström); how far it rises. */
const ROUNDED = [2.1, 3.2];
const LEAVES = 11;

/** Where the four water molecules come to the cathode, and how deep in the metal electrons are drawn (ångström). */
const WATERS = [-8, -3, 3, 8];
const SUNK = -1;

/** The ions of the salt that are drawn, and how far they drift for each coulomb, in widths of their picture. */
export const IONS = {sodium: 8, sulfate: 4};
const DRIFT = 1 / 150;

const part = (x) => x - Math.floor(x);

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

const between = (at, from, to) => Math.min(1, Math.max(0, (at - from) / (to - from)));

const mix = (a, b, k) => a + (b - a) * k;

/**
 * The amount of a gas that a charge sets free.
 *
 * @param {string} gas hydrogen or oxygen
 * @param {number} charge C
 * @returns {number} mol
 */
export const amount = (gas, charge) => charge / (ELECTRONS[gas] * FARADAY);

/**
 * Its volume at 25 °C and 101.325 kPa.
 *
 * @param {string} gas hydrogen or oxygen
 * @param {number} charge C
 * @returns {number} cm³
 */
export const volume = (gas, charge) => amount(gas, charge) * GAS * KELVIN / PRESSURE * 1000;

/**
 * The atoms of a water molecule, its hydrogens towards one side.
 *
 * @param {number} x
 * @param {number} y
 * @param {number} way 1: its hydrogens up; -1: down.
 * @returns {Array} [[x, y] of O, of the first H, of the second]
 */
const water = (x, y, way) => {
    const [aside, up] = [BOND.water * Math.sin(HALF), way * BOND.water * Math.cos(HALF)];
    return [[x, y], [x - aside, y + up], [x + aside, y + up]];
};

/**
 * The bubble in a close-up: it forms on the metal round the gas that has gathered, grows, breaks off and rises.
 *
 * @param {number} away How much of the time after the reaction is over, 0 to 1.
 * @returns {Object} {y (its middle), r (0 before there is one), formed (0 to 1)}
 */
const swelling = (away) => {
    const formed = smooth(between(away, 0.38, 0.5));
    const r = mix(...ROUNDED, smooth(between(away, 0.45, 0.7)));
    return {y: r + LEAVES * between(away, 0.72, 1) ** 1.5, r: formed && r, formed};
};

/**
 * One round at the cathode: 4 H2O and 4 electrons become 2 H2 and 4 OH-.
 *
 * @param {number} u 0 to 1
 * @returns {Object} As round().
 */
const cathode = (u) => {
    const [near, done, away] = [smooth(between(u, 0, COME)), smooth(between(u, COME + 0.06, REACTED)), between(u, REACTED, 1)];
    const atoms = [];
    const ions = [];
    const bubble = swelling(away);
    // The hydroxide ions make room; then the hydrogen gathers in the middle.
    const [gone, slid] = [smooth(away), smooth(between(away, 0.1, 0.4))];
    WATERS.forEach((x, i) => {
        // The hydrogen that is split off is the one towards its partner.
        const partner = i % 2 ? -1 : 1;
        const [o, a, b] = water(x, mix(15 + i % 2 * 2, 2.4, near), -1);
        const [stays, goes] = partner > 0 ? [a, b] : [b, a];
        const drift = [Math.sign(x) * (Math.abs(x) > 5 ? 1.2 : 2.2) * gone, 10 * gone];
        const pair = [mix(x + partner * 2.5, Math.sign(x) * 1.1, slid) - partner * BOND.hydrogen / 2,
            mix(1.6, bubble.y, bubble.formed)];
        atoms.push({kind: 'O', x: o[0] + drift[0], y: o[1] + drift[1]}, {kind: 'H', x: stays[0] + drift[0], y: stays[1] + drift[1]},
            {kind: 'H', x: mix(goes[0], pair[0], done), y: mix(goes[1], pair[1], done)});
        ions.push({kind: 'hydroxide', x: o[0] + drift[0], y: o[1] + drift[1], sign: -1});
    });
    const electrons = WATERS.map((x) => ({x: x, y: mix(SUNK, 1, between(u, 0.1, COME + 0.06)), sign: -1}));
    return u < TAKEN ? {atoms, ions: [], electrons, bubble, there: {water: 4, electron: 4}}
        : {atoms, ions, electrons: [], bubble, there: {hydrogen: 2, hydroxide: 4}};
};

/**
 * One round at the anode: 2 H2O become O2, 4 H+ and 4 electrons.
 *
 * @param {number} u 0 to 1
 * @returns {Object} As round().
 */
const anode = (u) => {
    const [near, done, away] = [smooth(between(u, 0, COME)), smooth(between(u, COME + 0.06, REACTED)), between(u, REACTED, 1)];
    const atoms = [];
    const ions = [];
    const electrons = [];
    const bubble = swelling(away);
    [-3, 3].forEach((x, i) => {
        const side = Math.sign(x);
        const all = water(x, mix(15 + i * 2, 1.6, near), 1);
        atoms.push({kind: 'O', x: mix(x, side * BOND.oxygen / 2, done), y: mix(all[0][1], bubble.y, bubble.formed)});
        all.slice(1).forEach(([hx, hy], k) => {
            const to = [side * (k === (side > 0 ? 1 : 0) ? 8 : 4.5), 3.2 + k * 0.8];
            const spot = {x: mix(hx, to[0], done) + side * 1.6 * away, y: mix(hy, to[1], done) + 9 * smooth(away)};
            atoms.push(Object.assign({kind: 'H'}, spot));
            ions.push(Object.assign({kind: 'hydrogenion', sign: 1}, spot));
            electrons.push({x: x + (k - 0.5) * 2.4, y: mix(0.8, SUNK, between(u, TAKEN, REACTED + 0.1)), sign: -1});
        });
    });
    return u < TAKEN ? {atoms, ions: [], electrons: [], bubble, there: {water: 2}}
        : {atoms, ions, electrons, bubble, there: {oxygen: 1, hydrogenion: 4, electron: 4}};
};

/**
 * What is at both metals at a moment of the round of four electrons.
 *
 * @param {number} u 0 to 1
 * @returns {Object} {cathode, anode}, each {atoms: [{kind: O or H, x, y}], ions and electrons: [{x, y, sign}],
 *     bubble: {y, r, formed}, there: {kind of particle: how many}}
 */
export const round = (u) => ({cathode: cathode(u), anode: anode(u)});

const area = (r) => Math.PI * r * r;

/** The solution's vessel from below: up to which height, how wide (cm²) all that is filled there is together. */
const STEPS = [[2 * CROSS.r, 3 * area(VESSEL.bore) + area(CROSS.r) * CROSS.length / (2 * CROSS.r)],
    [VESSEL.top, 3 * area(VESSEL.bore)], [VESSEL.cup, area(VESSEL.bore)], [VESSEL.filled, area(VESSEL.wide)]];

/** All of the solution (cm³). */
const FILL = STEPS.reduce((sum, [to, wide], i) => sum + wide * (to - (i ? STEPS[i - 1][0] : 0)), 0);

/**
 * How high a volume stands in all three tubes once they are open.
 *
 * @param {number} volume cm³
 * @returns {number} cm
 */
const height = (volume) => STEPS.reduce(({at, left}, [to, wide]) => {
    const up = Math.min(to - at, left / wide);
    return {at: at + up, left: left - up * wide};
}, {at: 0, left: volume}).at;

/**
 * The bubbles on their way: they rise evenly, and are gone when they reach the gas.
 *
 * @param {string} gas hydrogen or oxygen
 * @param {number} since Seconds as shown since the supply went on.
 * @param {number} current A
 * @param {number} level Where the solution ends (cm).
 * @returns {Array} [{i, y (cm), size (0 to 1)}]
 */
const rising = (gas, since, current, level) => {
    const count = Math.round(BUBBLES[gas] * current / PARAMS[0].max);
    return Array.from({length: count}, (_, i) => {
        const own = since - i * FLIGHT / count;
        const age = part(own / FLIGHT) * FLIGHT;
        const y = LOWEST + (VESSEL.plate[1] - LOWEST) * part(i * 0.6180339887) + UP * age;
        return {i, y, size: Math.min(1, 0.4 + 8 * age), there: own >= 0 && own - age < OFF - ON && y < level};
    }).filter((one) => one.there);
};

export const rate = () => 1 / RUN;

export const real = () => RUN * FASTER;

/**
 * The turn at which a charge has passed.
 *
 * @param {number} charge C
 * @param {Object} v The settings.
 * @returns {number}
 */
const passed = (charge, v) => (ON + charge / (v.current * FASTER)) / RUN;

export const moments = (v) => {
    if (!v.current) {
        return {rest: 0.01};
    }
    return Object.assign({rest: 0.01, on: (ON + 0.05) / RUN, cathode: passed(ROUND * 0.56, v), anode: passed(ROUND * 0.7, v),
        volumes: (OFF + FLIGHT + 0.2) / RUN},
    v.indicator ? {colours: passed(COLOURED + 2, v), mixed: (POUR[1] + 0.2) / RUN} : {});
};

/** The solution is green all through only just after the supply is switched on. */
export const lasts = () => ({on: 0.4 / RUN});

/**
 * A charge that has passed can't be taken back: another current or other poles begin a new run.
 *
 * @param {number} turn
 * @param {Object} before The settings until now.
 * @param {Object} next The new ones.
 * @returns {number} The turn to go on from.
 */
export const rebase = (turn, before, next) => (before.current === next.current && before.swapped === next.swapped ? turn : 0);

/**
 * The readouts that count: without a current there is nothing to read of gases; before the pouring they are let out.
 *
 * @param {Object} v The settings.
 * @param {number} turn
 * @returns {string[]}
 */
export const shows = (v, turn) => {
    const shown = part(turn) * RUN;
    const colours = v.indicator ? ['leftcolour', 'rightcolour'] : [];
    return ['left', 'right', ...(shown < VENT[0] || !v.current ? colours : ['mixture']),
        ...(v.current ? ['minutes', 'charge', ...(shown < VENT[0] ? ['hydrogen', 'oxygen', 'ratio'] : []), 'faster'] : [])];
};

export const state = (turn, v) => {
    const time = part(turn) * RUN;
    const lasted = (since) => Math.min(Math.max(0, since), OFF - ON) * FASTER;
    const seconds = lasted(time - ON);
    const charge = v.current * seconds;
    const flows = v.current > 0 && time >= ON && time < OFF;
    // (Without a current nothing has changed, so there is nothing to let out or to pour together.)
    const vented = charge ? between(time, ...VENT) : 0;
    const poured = charge ? between(time, ...POUR) : 0;
    // In the tubes is what the bubbles have brought there, and later what has not been let out.
    const brought = v.current * lasted(time - ON - FLIGHT);
    const [hydrogen, oxygen] = ['hydrogen', 'oxygen'].map((gas) => volume(gas, brought));
    const gases = {hydrogen: hydrogen * (1 - vented), oxygen: oxygen * (1 - vented)};
    const [left, right] = v.swapped ? ['anode', 'cathode'] : ['cathode', 'anode'];
    // Solution pushed out of the outer tubes stands in the cup. Once the taps are open it is equally high in all three.
    const open = height(FILL * (1 - poured));
    const deep = (gas) => gas / area(VESSEL.bore);
    const outer = Math.min(VESSEL.top, open);
    const levels = {cathode: outer - deep(gases.hydrogen), anode: outer - deep(gases.oxygen)};
    // The colour begins at the electrode and spreads up and down; what comes in from the cup, and what runs out, moves it.
    const spread = between(charge, TINGED, COLOURED);
    const zone = (pole, all) => {
        const moved = deep(all) * vented - (VESSEL.top - outer);
        const [low, high] = VESSEL.plate;
        return {from: Math.max(0, low * (1 - spread) + moved), to: mix(Math.min(high, levels[pole]), levels[pole], spread)};
    };
    const zones = {cathode: zone('cathode', hydrogen), anode: zone('anode', oxygen)};
    // The colour of the solution at each electrode, for the readout.
    const tint = (pole) => {
        if (!v.indicator) {
            return 0;
        }
        return charge < TINGED ? 1 : {cathode: 2, anode: 3}[pole];
    };
    const mixed = poured === 1;
    // Without a current water lies by the metal and nothing happens.
    const u = flows ? part(charge / ROUND) : IDLE;
    const drift = charge * DRIFT;
    const ion = (count, way) => Array.from({length: count}, (_, i) => ({x: part((i + 0.5) / count + way * drift), row: i}));
    // To the right in the picture where the cathode is on the right.
    const towards = v.swapped ? 1 : -1;
    const close = round(u);
    if (!flows) {
        // Both metals are alike then: no electron is on its way.
        close.cathode.electrons = [];
        close.anode.electrons = [];
    }
    const since = time - ON;
    const covered = Math.min(levels.cathode, levels.anode) >= VESSEL.plate[1];
    return {
        time, seconds, charge, flows, gases, poured, left, right, mixed,
        colour: {left: tint(left), right: tint(right)}, mixture: v.indicator,
        levels: {left: levels[left], right: levels[right], middle: open + (gases.hydrogen + gases.oxygen) / area(VESSEL.wide)},
        zones: {left: zones[left], right: zones[right]},
        // How much of the new colour the solution at the electrodes has.
        turned: v.indicator ? smooth(between(charge, TINGED - TURNING, TINGED + TURNING)) : 0,
        // How high it stands in the beaker (cm).
        beaker: FILL * poured / area(BEAKER),
        taps: vented > 0, clip: poured > 0,
        covered: covered,
        // The close-ups are there before a run and while something happens at the metal; afterwards nothing does.
        near: covered && (flows || !charge),
        bubbles: {hydrogen: rising('hydrogen', since, v.current, levels.cathode),
            oxygen: rising('oxygen', since, v.current, levels.anode)},
        products: {hydroxide: charge / FARADAY, hydrogenion: charge / FARADAY},
        u, close,
        // The close-ups are a window: what comes into it or goes out grows and shrinks at a round's ends.
        seen: flows ? Math.min(1, u / 0.06, (1 - u) / 0.05) : 1,
        ions: {sodium: ion(IONS.sodium, towards), sulfate: ion(IONS.sulfate, -towards)},
        // Electrons in the wires go from the anode through the supply to the cathode: how far, in distances between two.
        wires: {way: towards, along: part(charge / (ROUND / 4))},
    };
};

export const measure = (s) => {
    const doing = (pole) => (s.flows ? {cathode: 1, anode: 2}[pole] : 0);
    return {
        left: doing(s.left), right: doing(s.right), leftcolour: s.colour.left, rightcolour: s.colour.right,
        minutes: s.seconds / 60, charge: s.charge, hydrogen: s.gases.hydrogen, oxygen: s.gases.oxygen,
        ratio: s.gases.oxygen > 0 ? s.gases.hydrogen / s.gases.oxygen : null, mixture: s.mixed ? s.mixture : null,
    };
};
