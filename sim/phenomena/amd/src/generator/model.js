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
 * The numbers of the three-phase generator: the flux and the voltage of each winding as the rotor turns.
 *
 * Seen along the shaft; angles in degrees, counter-clockwise from the right (dev-docs
 * phenomena/facts/09-three-phase-generator.md).
 *
 * @module     vrroomsim_phenomena/generator/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 1000, max: 3600, step: 100, start: 3000},
    {id: 'poles', min: 0, max: 2, step: 1, start: 0},
    {id: 'field', min: 50, max: 100, step: 5, start: 100},
    {id: 'load', min: 0, max: 1, step: 1, start: 0},
    {id: 'direction', min: 0, max: 1, step: 1, start: 0},
];

/** The example: this many volts at the peak of a phase with two poles at this speed and the full field. */
const EXAMPLE = {peak: 100, speed: 3000};

/** How much slower than in truth it is shown. */
const SLOW = 400;

const RAD = Math.PI / 180;
const PHASES = ['A', 'B', 'C'];

const round = (deg) => ((deg % 360) + 360) % 360;

/**
 * Pairs of poles.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
const pairs = (v) => v.poles + 1;

/**
 * Cycles a second.
 *
 * @param {number} poles
 * @param {number} rpm
 * @returns {number} Hz
 */
export const frequency = (poles, rpm) => rpm * poles / 120;

/**
 * The slots of the stator.
 *
 * @param {number} p Pairs of poles.
 * @returns {Array} [{phase: 0 to 2, start: whether it holds the start side of its coil, at (degrees), partner (degrees)}] from the
 *     right, counter-clockwise
 */
export const slots = (p) => {
    const list = [];
    for (let phase = 0; phase < 3; phase++) {
        for (let k = 0; k < p; k++) {
            // The coil's axis; its two sides are a quarter of an electrical cycle before and behind it.
            const axis = (120 * phase + 360 * k) / p;
            const [start, back] = [round(axis + 90 / p), round(axis - 90 / p)];
            list.push({phase, start: true, at: start, partner: back}, {phase, start: false, at: back, partner: start});
        }
    }
    return list.sort((a, b) => a.at - b.at);
};

/**
 * What a slot is called: the start side by the letter, the other with a mark.
 *
 * @param {Object} slot One of slots().
 * @returns {string}
 */
export const slotName = (slot) => PHASES[slot.phase] + (slot.start ? '' : '\'');

/** The two slip rings: whole rings, from and to so many degrees. */
export const RINGS = [{from: 0, to: 360}, {from: 0, to: 360}];

/**
 * The flux through each winding, 1 at its most.
 *
 * @param {number} a The electrical angle, in degrees.
 * @returns {number[]}
 */
export const flux = (a) => [0, 120, 240].map((off) => Math.cos((a - off) * RAD));

/**
 * The voltage of each winding: minus the rate at which its flux changes, 1 at its most.
 *
 * @param {number} a The electrical angle, in degrees.
 * @param {number} way 1 counter-clockwise, -1 clockwise.
 * @returns {number[]}
 */
export const voltage = (a, way) => [0, 120, 240].map((off) => way * Math.sin((a - off) * RAD));

/**
 * The peak of a phase in volts: it grows with the speed the field passes at, and with the field.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const peak = (v) => EXAMPLE.peak * frequency(2 * pairs(v), v.speed) / frequency(2, EXAMPLE.speed) * v.field / 100;

/** The highest peak there is: the diagrams have its size. */
export const TOP = peak({speed: 3600, poles: 2, field: 100});

/**
 * The voltages over one turn, for the curves.
 *
 * @param {number} turned How far it has turned, in turns, the way it turns.
 * @param {Object} v The settings.
 * @returns {number[]} V
 */
export const during = (turned, v) => {
    const way = v.direction ? -1 : 1;
    return voltage(way * 360 * turned * pairs(v), way).map((x) => x * peak(v));
};

/**
 * The three turning arrows: as long as the peak, and as high as the voltage now. They turn counter-clockwise, once in a cycle.
 *
 * @param {number} turned In turns.
 * @param {Object} v The settings.
 * @returns {number[]} Degrees, counter-clockwise from the right
 */
export const arrows = (turned, v) => [0, 120, 240].map((off) => 360 * turned * pairs(v) - (v.direction ? -off : off));

/**
 * What counts as one turn here is one cycle of the voltages: so the named moments come in every one of them.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const rate = (v) => v.speed * pairs(v) / 60 / SLOW;

export const real = (v) => 60 / v.speed / pairs(v);

/**
 * Turning the other way, or with other poles, the rotor goes on from where it is.
 *
 * @param {number} turn In cycles.
 * @param {Object} before The settings.
 * @param {Object} next
 * @returns {number} In cycles
 */
export const rebase = (turn, before, next) => {
    if (before.direction === next.direction && before.poles === next.poles) {
        return turn;
    }
    const share = (turn / pairs(before)) % 1;
    const same = before.direction === next.direction ? share : (1 - share) % 1;
    return same * pairs(next);
};

export const moments = (v) => {
    const cycles = {aflux: 0, apeak: 1 / 4, bpeak: 7 / 12, cpeak: 11 / 12};
    if (v.direction) {
        // Turning the other way, C comes before B.
        [cycles.bpeak, cycles.cpeak] = [cycles.cpeak, cycles.bpeak];
    }
    return cycles;
};

export const state = (turn, v) => {
    const way = v.direction ? -1 : 1;
    // How far it has turned, in turns, the way it turns.
    const turned = (turn / pairs(v)) % 1;
    const rotor = way * 360 * turned;
    const a = pairs(v) * rotor;
    const share = voltage(a, way);
    const most = peak(v);
    const e = share.map((x) => x * most);
    return {
        rotor, electrical: a, way, turned, pairs: pairs(v),
        // North and south by turns, the first of them north.
        poles: Array.from({length: 2 * pairs(v)}, (_, i) => ({at: rotor + i * 180 / pairs(v), north: i % 2 === 0})),
        flux: flux(a).map((x) => x * v.field / 100),
        voltage: e,
        line: e[0] - e[1],
        // With a load of three equal resistors the currents follow the voltages; above 0 toward the viewer in the start side.
        current: share.map((x) => (v.load ? x * most / EXAMPLE.peak : 0)),
    };
};

/**
 * The power into three equal resistors, in units of its own.
 *
 * @param {Object} s A state.
 * @returns {number}
 */
const power = (s) => s.voltage.reduce((sum, x, i) => sum + x * s.current[i], 0);

/** The settings at which it is the most. */
const MOST = {speed: 3600, poles: 2, field: 100, load: 1, direction: 0};

export const measure = (s, v) => {
    const all = power(state(0, MOST));
    const part = power(s) / all;
    return {
        frequency: frequency(2 * s.pairs, v.speed),
        voltagea: s.voltage[0],
        voltageb: s.voltage[1],
        voltagec: s.voltage[2],
        fluxa: 100 * s.flux[0],
        phasepeak: peak(v),
        linepeak: Math.sqrt(3) * peak(v),
        order: v.direction ? 1 : 0,
        power: 100 * part,
        // Torque times speed is the power.
        torque: 100 * part * MOST.speed / v.speed,
    };
};
