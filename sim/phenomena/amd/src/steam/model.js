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
 * The numbers of the double-acting steam engine: where piston and slide valve are, and the pressure on each side.
 *
 * Seen from the side with the cylinder on the left. The crank angle t grows with the turning, from the head-end dead centre
 * (piston far left); valve lengths are in throws of the eccentric (dev-docs phenomena/facts/06-steam-engine.md).
 *
 * @module     vrroomsim_phenomena/steam/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 3, max: 30, step: 1, start: 8},
    {id: 'pressure', min: 600, max: 720, step: 1, start: 687},
    {id: 'lap', min: 0.2, max: 0.75, step: 0.05, start: 0.55},
    {id: 'direction', min: 0, max: 1, step: 1, start: 0},
];

/** The valve and its seat: how far it goes to either side, lead, exhaust lap, port, bridge, exhaust port. */
export const VALVE = {travel: 1, lead: 0.08, exhaust: 0.1, port: 0.55, bridge: 0.4, middle: 1.25};

/** The connecting rod in crank lengths; the space left at dead centre, of what the piston sweeps; the pressure outside, in kPa. */
export const ROD = 6;
export const CLEARANCE = 0.07;
export const BACK = 117;

const DEG = 180 / Math.PI;
const round = (deg) => ((deg % 360) + 360) % 360;
const sin = (deg) => Math.sin(deg / DEG);
const cos = (deg) => Math.cos(deg / DEG);

/**
 * How far the piston is from the head end, as a share of its stroke.
 *
 * @param {number} t The crank angle, in degrees.
 * @returns {number}
 */
export const travel = (t) => (1 - cos(t) + ROD - Math.sqrt(ROD * ROD - sin(t) ** 2)) / 2;

/**
 * How far the eccentric runs ahead of a right angle to the crank.
 *
 * @param {number} lap Steam lap.
 * @param {number} [lead]
 * @returns {number} degrees
 */
export const advance = (lap, lead = VALVE.lead) => Math.asin((lap + lead) / VALVE.travel) * DEG;

/**
 * How far the valve is from its middle, toward the crank.
 *
 * @param {number} t The crank angle, in degrees.
 * @param {number} lap
 * @returns {number}
 */
export const slide = (t, lap) => VALVE.travel * sin(t + advance(lap));

/**
 * How far the port of each end is open, to the steam chest and to the exhaust.
 *
 * @param {number} x The valve from its middle.
 * @param {number} lap
 * @returns {Object} {head: {steam, exhaust}, crank: {steam, exhaust}}
 */
export const ports = (x, lap) => {
    const one = (s) => ({steam: Math.max(0, s - lap), exhaust: Math.min(VALVE.port, Math.max(0, -s - VALVE.exhaust))});
    return {head: one(x), crank: one(-x)};
};

/**
 * The crank angles at which the head end's port opens and closes; the crank end's are half a turn later.
 *
 * @param {number} lap Steam lap.
 * @param {number} [lead]
 * @param {number} [exhaust] Exhaust lap.
 * @returns {Object} {admission, greatest, cutoff, release, compression} in degrees, from 0 up to 360
 */
export const events = (lap, lead = VALVE.lead, exhaust = VALVE.exhaust) => {
    const ahead = advance(lap, lead);
    const [outer, inner] = [lap, exhaust].map((x) => Math.asin(x / VALVE.travel) * DEG);
    return {
        admission: round(outer - ahead),
        greatest: round(90 - ahead),
        cutoff: round(180 - outer - ahead),
        release: round(180 + inner - ahead),
        compression: round(360 - inner - ahead),
    };
};

/**
 * What happens in one end of the cylinder, and the pressure there.
 *
 * @param {number} t The crank angle from this end's dead centre, in degrees.
 * @param {Function} far How far the piston is from this end at such an angle, as a share of the stroke.
 * @param {Object} v The settings.
 * @returns {Object} {stage: 0 steam in, 1 expansion, 2 exhaust, 3 compression; pressure (kPa, absolute)}
 */
const end = (t, far, v) => {
    const at = events(v.lap);
    const angle = round(t);
    const space = (x) => far(x) + CLEARANCE;
    // Pressure times volume stays the same while both edges are closed.
    if (angle >= at.cutoff && angle < at.release) {
        return {stage: 1, pressure: v.pressure * space(at.cutoff) / space(angle)};
    }
    if (angle >= at.release && angle < at.compression) {
        return {stage: 2, pressure: BACK};
    }
    if (angle >= at.compression && angle < at.admission) {
        return {stage: 3, pressure: BACK * space(at.compression) / space(angle)};
    }
    return {stage: 0, pressure: v.pressure};
};

const fromHead = (t) => travel(t);
const fromCrank = (t) => 1 - travel(t + 180);

/**
 * Both ends of the cylinder.
 *
 * @param {number} t The crank angle, in degrees.
 * @param {Object} v The settings.
 * @returns {Object} {head, crank}: {stage, pressure}
 */
export const ends = (t, v) => ({head: end(t, fromHead, v), crank: end(t - 180, fromCrank, v)});

/**
 * How far the piston has come from an end when that end's steam is cut off, as a share of the stroke.
 *
 * @param {number} lap
 * @returns {Object} {head, crank}
 */
export const cutoff = (lap) => {
    const t = events(lap).cutoff;
    return {head: fromHead(t), crank: fromCrank(t)};
};

/**
 * The mean effective pressure of the head end: the area of its diagram, for each bit of the stroke.
 *
 * @param {Object} v The settings.
 * @returns {number} kPa
 */
export const mean = (v) => {
    const at = events(v.lap);
    const [cut, release, close, open] = [at.cutoff, at.release, at.compression, at.admission].map((t) => fromHead(t) + CLEARANCE);
    // Whatever is swept twice at the same pressure, once out and once back, cancels.
    return v.pressure * (cut - CLEARANCE) + v.pressure * cut * Math.log(release / cut) - BACK * (release - close)
        - BACK * close * Math.log(close / open) - v.pressure * (open - CLEARANCE);
};

export const rate = (v) => v.speed / 60;

/** A moment that something begins or ends at lies so many degrees after it, so that one sees what has begun. */
const AFTER = 1.5;

export const moments = (v) => {
    const at = events(v.lap);
    return Object.fromEntries(Object.entries({
        headdead: 0,
        greatest: at.greatest,
        cutoff: at.cutoff + AFTER,
        cushion: round(at.compression - 180) + AFTER,
        release: at.release + AFTER,
        admission: round(at.admission - 180) + AFTER,
        crankdead: 180,
        backcutoff: round(at.cutoff + 180) + AFTER,
    }).map(([id, t]) => [id, t / 360]));
};

/**
 * Turning the other way the crank goes on from where it is, so the piston too.
 *
 * @param {number} turn
 * @param {Object} before The settings.
 * @param {Object} next
 * @returns {number}
 */
export const rebase = (turn, before, next) => (before.direction === next.direction ? turn : (1 - turn % 1) % 1);

export const state = (turn, v) => {
    const t = 360 * (turn - Math.floor(turn));
    // Clockwise with the crank at the left at first, so over the top; the other way, under it.
    const way = v.direction ? 1 : -1;
    const ahead = 90 + advance(v.lap);
    const x = slide(t, v.lap);
    return {
        t, way, ahead,
        // Counter-clockwise from the right, as on paper.
        crank: 180 + way * t,
        eccentric: 180 + way * (t + ahead),
        piston: travel(t),
        // The connecting rod's slope: how far the crank pin is above the cylinder's line, in rod lengths.
        rise: -way * sin(t) / ROD + 0,
        valve: x,
        ports: ports(x, v.lap),
        ends: ends(t, v),
        lap: v.lap,
    };
};

/**
 * The pressure in one end over one turn, for the diagram: with the jumps as upright lines.
 *
 * @param {string} id head or crank.
 * @param {Object} v The settings.
 * @param {number} count How many points.
 * @returns {Array} [[how far the piston is from this end (share of the stroke), kPa], ...]
 */
export const loop = (id, v, count) => {
    const off = id === 'head' ? 0 : 180;
    const at = events(v.lap);
    // A point just before and just after what happens at once, and the rest evenly.
    const sudden = [at.release, at.admission].flatMap((t) => [t - 1e-6, t + 1e-6]);
    // The corners themselves, where a curve begins.
    const corners = [at.cutoff, at.compression];
    const rest = count - sudden.length - corners.length;
    const even = Array.from({length: rest}, (_, i) => 360 * i / (rest - 1));
    return [...even, ...sudden, ...corners].sort((a, b) => a - b).map((t) => {
        const far = travel(t + off);
        return [off ? 1 - far : far, ends(t + off, v)[id].pressure];
    });
};

export const measure = (s, v) => {
    const cut = cutoff(v.lap);
    return {
        angle: s.t,
        piston: 100 * s.piston,
        headstage: s.ends.head.stage,
        headpressure: s.ends.head.pressure,
        crankstage: s.ends.crank.stage,
        crankpressure: s.ends.crank.pressure,
        ahead: s.ahead,
        headcutoff: 100 * cut.head,
        crankcutoff: 100 * cut.crank,
    };
};
