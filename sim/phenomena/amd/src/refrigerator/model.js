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
 * The numbers of the refrigerator: the state of the refrigerant all round the loop, and the heat it carries.
 *
 * An ideal cycle with isobutane; enthalpies in kJ/kg, pressures in bar absolute, temperatures in degrees Celsius
 * (dev-docs phenomena/facts/07-refrigerator.md).
 *
 * @module     vrroomsim_phenomena/refrigerator/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'room', min: 20, max: 40, step: 1, start: 30},
    {id: 'thermostat', min: 2, max: 6, step: 1, start: 3},
    {id: 'door', min: 0, max: 1, step: 1, start: 0},
    {id: 'colour', min: 0, max: 1, step: 1, start: 0},
];

/** The parts in the order the refrigerant flows through them, and the share of one round it is drawn to spend in each. */
export const PARTS = ['compressor', 'condenser', 'drier', 'capillary', 'evaporator', 'suction'];
const SHARES = [0.14, 0.3, 0.04, 0.12, 0.28, 0.12];

/** So much of the compressor's share is the pump itself; the rest is the pipe after it. */
const PUMP = 0.4;

/** What stays the same in every room: the evaporator, and the vapour that comes back to the compressor. */
const COLD = {pressure: 0.584, temperature: -25, liquid: 144.4, latent: 376.6, vapour: 521, back: 20, inlet: 591.3};

/**
 * By the room's temperature: where it condenses, the pressure there, and the enthalpies of points 2,
    2a (the vapour begins to turn to liquid), 3 and 4.
 */
const ROOMS = [
    {room: 20, condensing: 30, pressure: 4.047, hot: 73, h2: 676.4, dew: 594.6, h3: 271.2, h4: 201},
    {room: 25, condensing: 35, pressure: 4.648, hot: 77, h2: 682.8, dew: 601.2, h3: 283.7, h4: 213.4},
    {room: 30, condensing: 40, pressure: 5.312, hot: 81.3, h2: 689.1, dew: 607.8, h3: 296.3, h4: 226},
    {room: 35, condensing: 45, pressure: 6.044, hot: 85, h2: 695, dew: 614.3, h3: 309.1, h4: 238.8},
    {room: 40, condensing: 50, pressure: 6.849, hot: 89, h2: 700.9, dew: 620.8, h3: 322.1, h4: 251.8},
];

/** Where isobutane boils: temperature, pressure, enthalpy of the liquid and of the vapour (NIST, in the fact sheet). */
const BOILING = [[-25, 0.584, 144.4, 521], [-20, 0.7248, 155.3, 527.6], [-15, 0.8905, 166.3, 534.3], [-10, 1.0845, 177.4, 540.9],
    [-5, 1.3098, 188.6, 547.6], [0, 1.5696, 200, 554.3], [5, 1.8672, 211.5, 561.1], [10, 2.2061, 223.2, 567.8],
    [15, 2.5899, 234.9, 574.5], [20, 3.0222, 246.9, 581.2], [25, 3.5067, 259, 587.9], [30, 4.047, 271.2, 594.6],
    [35, 4.648, 283.7, 601.2], [40, 5.312, 296.3, 607.8], [45, 6.044, 309.1, 614.3], [50, 6.849, 322.1, 620.8]];

/**
 * The way from point 1 to point 2 at one entropy: pressure, temperature, enthalpy. In every room the same,
    it only ends elsewhere.
 */
export const PRESSING = [[0.584, 20, 591.3], [0.8, 28.3, 604.4], [1.2, 39.1, 621.7], [1.766, 49.7, 638.8], [2.4, 58.2, 652.5],
    [2.948, 64, 661.9], [3.5, 68.9, 669.7], [4.047, 73, 676.4], [4.648, 77, 682.8], [5.312, 81.3, 689.1], [6.044, 85, 695],
    [6.849, 89, 700.9]];

/** Entropy of the vapour at 5.312 bar, at two temperatures. */
const LINE = [[80, 2.5571], [85, 2.5857]];

/** The example: 100 W of cooling while it runs, in a room of 30 degrees; the compressor moves as much vapour in every room. */
const EXAMPLE = {cooling: 100, room: 30};

/** The freezer, and how far the food space warms and cools round the thermostat's setting: a choice. */
const FREEZER = -18;
const SPAN = 1;

/** The advice for food: as cold as this or colder. */
const ADVICE = 4;

/** Heat that leaks in for each degree, W, with the door closed and open: choices. */
const LEAK = {closed: 50 / 26, open: 10};

/** What the food space holds of heat for each degree, J: chosen so that a round of on and off is worth watching. */
const HOLDS = 45000;

/** So many times faster than in truth it is shown, with every setting. */
const FASTER = 60;

/** The pressures part in such a share of a round of on and off, and even out in such a share of the pause: choices. */
const PARTING = 0.012;
const EVENING = 0.15;

/** In the pause the condenser's liquid is gone when the pressures are still so far apart, 1 as far as they were: a choice. */
const GONE = 0.6;

/**
 * In the pause refrigerant goes on from the condenser through the capillary tube to the evaporator: so far it is drawn to move
 * (0 not at all); it is back where it was when the compressor has moved so much of a round.
 */
const DRAINS = 0.35;
const REFILLED = 0.2;

/** The pressure of the air outside, bar. */
const AIR = 1.013;

/** The diagram reaches from and to: enthalpy, and pressure from 0. */
export const CHART = {h: [200, 720], pressure: 8};

/** Of the condenser's length the vapour cools first in so much, before the first drops: a drawing choice. */
const COOLS = 0.2;

/** Where on the way round each part begins, and last where the round ends. */
export const STARTS = SHARES.reduce((list, share) => [...list, list[list.length - 1] + share], [0]);

const mix = (a, b, k) => a + (b - a) * k;

/**
 * The entropy of the hot vapour in the example, from the two values either side of it.
 *
 * @param {number} temperature
 * @returns {number} kJ/(kg K)
 */
export const entropy = (temperature) => mix(LINE[0][1], LINE[1][1], (temperature - LINE[0][0]) / (LINE[1][0] - LINE[0][0]));

/**
 * The numbered points of the loop while it runs.
 *
 * @param {number} room The room's temperature.
 * @returns {Object} {1 to 5: {pressure, temperature, h, vapour (0 liquid to 1 vapour)}, condensing, dew (enthalpy at 2a)}
 */
export const points = (room) => {
    const at = Math.min(ROOMS.length - 2, Math.max(0, Math.floor((room - ROOMS[0].room) / 5)));
    const [a, b] = [ROOMS[at], ROOMS[at + 1]];
    const now = Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], (room - a.room) / (b.room - a.room))]));
    return {
        condensing: now.condensing, dew: now.dew,
        '1': {pressure: COLD.pressure, temperature: COLD.back, h: COLD.inlet, vapour: 1},
        '2': {pressure: now.pressure, temperature: now.hot, h: now.h2, vapour: 1},
        '3': {pressure: now.pressure, temperature: now.condensing, h: now.h3, vapour: 0},
        '4': {pressure: COLD.pressure, temperature: COLD.temperature, h: now.h4, vapour: (now.h4 - COLD.liquid) / COLD.latent},
        '5': {pressure: COLD.pressure, temperature: COLD.temperature, h: COLD.vapour, vapour: 1},
    };
};

/**
 * Heat taken in, work, and heat given out, for each kg.
 *
 * @param {number} room
 * @returns {Object} {taken, work, given, cop}
 */
export const energy = (room) => {
    const p = points(room);
    const [taken, work, given] = [p[5].h - p[4].h, p[2].h - p[1].h, p[2].h - p[3].h];
    return {taken, work, given, cop: taken / work};
};

/**
 * The best there could be between the two temperatures of the refrigerant.
 *
 * @param {number} room
 * @returns {number}
 */
export const carnot = (room) => (COLD.temperature + 273.15) / (points(room).condensing - COLD.temperature);

/** Refrigerant that goes round while the compressor runs, kg/s. */
const FLOW = EXAMPLE.cooling / 1000 / energy(EXAMPLE.room).taken;

/**
 * Heat and work each second while the compressor runs.
 *
 * @param {number} room
 * @returns {Object} {cooling, power, given} in W
 */
export const watts = (room) => {
    const e = energy(room);
    return {cooling: 1000 * FLOW * e.taken, power: 1000 * FLOW * e.work, given: 1000 * FLOW * e.given};
};

/**
 * A row of a table at a value of one of its columns, evenly between the two rows on either side.
 *
 * @param {Array} table Its rows, that column growing.
 * @param {number} column
 * @param {number} value
 * @returns {number[]}
 */
const row = (table, column, value) => {
    const found = table.findIndex((r) => r[column] >= value);
    const at = found < 0 ? table.length - 1 : Math.max(1, found);
    const [a, b] = [table[at - 1], table[at]];
    return a.map((x, i) => mix(x, b[i], (value - a[column]) / (b[column] - a[column])));
};

/**
 * Where liquid and vapour are together at a pressure.
 *
 * @param {number} pressure bar
 * @returns {Object} {temperature, liquid, vapour (their enthalpies)}
 */
export const boiling = (pressure) => {
    const [temperature, , liquid, vapour] = row(BOILING, 1, pressure);
    return {temperature, liquid, vapour};
};

/** The pressure at which the two sides are drawn to meet: liquid in the evaporator as cold as the freezer. A choice, not shown. */
const MEET = row(BOILING, 0, FREEZER)[1];

/**
 * What a place is like as the two pressures come together or part: where there is liquid, it is as warm as it boils at the
 * pressure.
 *
 * @param {number} part
 * @param {number} k How far along the part.
 * @param {Object} here The place while it runs.
 * @param {Object} p The points while it runs.
 * @param {number} room
 * @param {number} apart
 * @param {boolean} rising Whether they part, not come together.
 * @returns {Object} {pressure, temperature, vapour, h: null}
 */
const resting = (part, k, here, p, room, apart, rising) => {
    const [least, most] = [p[4].pressure, p[3].pressure];
    const at = (share) => mix(mix(MEET, least, share), mix(MEET, most, share), (here.pressure - least) / (most - least));
    const pressure = at(apart);
    const name = PARTS[part];
    let {temperature, vapour} = here;
    if (name === 'evaporator') {
        ({temperature} = boiling(pressure));
    } else if (name === 'suction') {
        temperature = mix(boiling(pressure).temperature, COLD.back, k);
    } else if (vapour < 1) {
        // As they part, vapour turns to liquid only when it does so above the room's temperature.
        const gone = rising ? (row(BOILING, 0, room)[1] - MEET) / (most - MEET) : GONE;
        vapour = 1 - (1 - vapour) * Math.max(0, (apart - gone) / (1 - gone));
        // The last of the liquid gone, the vapour nears the room's temperature.
        const {temperature: boils} = boiling(pressure);
        temperature = vapour < 1 ? boils : Math.max(boils, rising ? mix(room, temperature, apart)
            : mix(room, boiling(at(GONE)).temperature, Math.min(1, apart / GONE)));
    } else {
        temperature = Math.max(mix(room, temperature, apart), boiling(pressure).temperature);
    }
    return {pressure, temperature, vapour, h: null};
};

/**
 * One place in the loop: while it runs steadily, or as the two pressures come together.
 *
 * @param {number} way From 0 (the compressor's inlet) up to 1, once round.
 * @param {number} room
 * @param {number} [apart] How far apart the pressures are, 1 as while it runs, 0 the same.
 * @param {boolean} [rising] Whether they part, not come together.
 * @returns {Object} {part (its number), along (0 to 1 in it), pressure, temperature, vapour, h (null as they come together),
 *     flow (kg/s, while it runs)}
 */
export const place = (way, room, apart = 1, rising = false) => {
    let part = 0;
    let from = 0;
    while (part < PARTS.length - 1 && way >= from + SHARES[part] - 1e-12) {
        from += SHARES[part++];
    }
    const k = Math.min(1, Math.max(0, (way - from) / SHARES[part]));
    const p = points(room);
    const between = (a, b, share) => Object.fromEntries(['pressure', 'temperature', 'vapour', 'h']
        .map((x) => [x, mix(a[x], b[x], share)]));
    // Where the vapour has cooled to the temperature at which it turns to liquid.
    const dew = {pressure: p[3].pressure, temperature: p[3].temperature, vapour: 1, h: p.dew};
    const here = [
        () => {
            // At one entropy.
            const pressure = mix(p[1].pressure, p[2].pressure, Math.min(1, k / PUMP));
            const [, temperature, h] = row(PRESSING, 0, pressure);
            return {pressure, temperature, vapour: 1, h};
        },
        () => (k < COOLS ? between(p[2], dew, k / COOLS) : between(dew, p[3], (k - COOLS) / (1 - COOLS))),
        () => between(p[3], p[3], 0),
        () => {
            // Pressure and enthalpy fall evenly; as cold as it boils at that pressure, and as much vapour as the enthalpy says.
            const {pressure, h} = between(p[3], p[4], k);
            const both = boiling(pressure);
            return {pressure, h, temperature: both.temperature,
                vapour: Math.min(1, Math.max(0, (h - both.liquid) / (both.vapour - both.liquid)))};
        },
        () => between(p[4], p[5], k),
        () => between(p[5], p[1], k),
    ][part]();
    return Object.assign({part, along: k, flow: FLOW}, here, apart < 1 ? resting(part, k, here, p, room, apart, rising) : {});
};

/**
 * Where refrigerant is that has gone on in the pause, from the condenser toward the end of the evaporator.
 *
 * @param {number} way Where it was, from 0 to 1.
 * @param {number} drained How far that has gone, 0 not at all to 1.
 * @returns {number}
 */
export const drains = (way, drained) => {
    const [from, to] = [STARTS[1], STARTS[5]];
    return way <= from || way >= to ? way
        : from + (to - from) * Math.pow((way - from) / (to - from), 1 - DRAINS * drained);
};

/** The scales of colour: the coldest and the hottest, the lowest and the highest there are in any room. */
export const SCALES = {
    temperature: [COLD.temperature, ROOMS[ROOMS.length - 1].hot],
    pressure: [COLD.pressure, ROOMS[ROOMS.length - 1].pressure],
};

/**
 * The colour of one place in the loop, on the scale of what the colour shows. In its middle is the room's temperature, or the
 * pressure of the air outside; near the middle it changes the most, so that one sees what is warmer than the room.
 *
 * @param {Object} spot What place() gives.
 * @param {Object} s A state.
 * @returns {number} From 0, the coldest or the lowest pressure, to 1
 */
export const shade = (spot, s) => {
    const [least, most] = SCALES[s.colour];
    const middle = s.colour === 'pressure' ? AIR : s.temperatures.room;
    const value = spot[s.colour];
    const share = value < middle ? (middle - value) / (middle - least) : (value - middle) / (most - middle);
    return 0.5 + Math.sign(value - middle) * Math.sqrt(Math.min(1, share)) / 2;
};

/**
 * A state's place in the diagram of pressure against enthalpy.
 *
 * @param {Object} spot
 * @param {number|null} spot.h Enthalpy (kJ/kg).
 * @param {number} spot.pressure (bar)
 * @returns {Array} [across, up] in shares of the axes; null across where there is no enthalpy
 */
export const chart = ({h, pressure}) => [h === null ? null : (h - CHART.h[0]) / (CHART.h[1] - CHART.h[0]),
    pressure / CHART.pressure];

/**
 * Heat that leaks into the cold space.
 *
 * @param {Object} v The settings.
 * @returns {number} W
 */
const leaking = (v) => {
    // With the door open more would come in than it can carry out; the space warms until both are the same.
    const all = (v.door ? LEAK.open : LEAK.closed) * (v.room - v.thermostat);
    return v.door ? Math.min(all, watts(v.room).cooling) : all;
};

/**
 * The compressor's round of on and off: the food space warms to the upper limit, and is cooled to the lower one.
 *
 * @param {Object} v The settings.
 * @returns {Object} {on: the share of the round it runs, seconds: a round in the model, warm: what the food space nears}
 */
export const round = (v) => {
    const w = watts(v.room);
    const leak = leaking(v);
    if (leak >= w.cooling) {
        // More comes in than it can carry out: it never stops, and the food space stays warm. A turn is then as long as the
        // compressor would run with the door closed, so that the refrigerant goes round as quickly.
        const closed = round(Object.assign({}, v, {door: 0}));
        return {on: 1, seconds: closed.on * closed.seconds, warm: v.room - w.cooling / LEAK.open};
    }
    const [cools, warms] = [(w.cooling - leak) / HOLDS, leak / HOLDS].map((speed) => 2 * SPAN / speed);
    return {on: cools / (cools + warms), seconds: cools + warms, warm: null};
};

/**
 * The heat the room gets and gives in one round of on and off, and the electrical energy used.
 *
 * @param {Object} v The settings.
 * @returns {Object} {gets, gives, used} in J
 */
export const balance = (v) => {
    const r = round(v);
    const w = watts(v.room);
    const running = r.on * r.seconds;
    // The food space ends as it began, so what leaked in is what was carried out.
    return {gets: w.given * running, gives: w.cooling * running, used: w.power * running};
};

/**
 * Seconds of the truth in one turn, a round of on and off.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const real = (v) => round(v).seconds;

export const rate = (v) => FASTER / real(v);

/**
 * With another setting the round of on and off is another one: it goes on at the same place of its running or of its pause.
 *
 * @param {number} turn
 * @param {Object} before The settings.
 * @param {Object} next
 * @returns {number} The turn to go on from
 */
export const rebase = (turn, before, next) => {
    const whole = Math.floor(turn);
    const [a, b] = [round(before).on, round(next).on];
    const share = turn - whole;
    if (a === b) {
        return turn;
    }
    return whole + (share < a ? share / a * b : b + (share - a) / (1 - a) * (1 - b));
};

/** A moment lies so far inside what it names: the room rounds the turn to a millionth. */
const INSIDE = 1e-4;

export const moments = (v) => {
    const {on} = round(v);
    const [condenser, drier, evaporator, suction] = [1, 2, 4, 5].map((part) => STARTS[part] + INSIDE);
    // Where the compressor never stops, it doesn't start either.
    const stops = on < 1;
    return {
        ...(stops ? {start: 0} : {}),
        hot: condenser * on,
        drops: (condenser + (COOLS + 0.03) * SHARES[1]) * on,
        liquid: drier * on,
        drop: evaporator * on,
        boils: (evaporator + SHARES[4] / 2) * on,
        dry: suction * on,
        ...(stops ? {stop: on + 0.02 * (1 - on)} : {}),
    };
};

/**
 * How long (in turns) what a moment's title says stays true, where that is short: in the capillary tube some of the liquid boils.
 *
 * @param {Object} v The settings.
 * @returns {Object} {id: turns}
 */
export const lasts = (v) => ({liquid: (STARTS[3] - STARTS[2] - 2 * INSIDE) * round(v).on});

export const state = (turn, v) => {
    const share = turn - Math.floor(turn);
    const r = round(v);
    const on = share < r.on;
    // The marked refrigerant goes round once while the compressor runs.
    const way = Math.min(1 - 1e-9, share / r.on);
    const w = watts(v.room);
    // How far apart the pressures are, 0 even to 1 as it runs; a compressor that never stops keeps them so.
    const left = r.on < 1 ? Math.exp(-1 / EVENING) : 1;
    const apart = on ? 1 - (1 - left) * Math.exp(-share / PARTING) : Math.exp(-(share - r.on) / (1 - r.on) / EVENING);
    // How much of its steady heat and work there is.
    const works = on && r.on < 1 ? 1 - Math.exp(-share / PARTING) : Number(on);
    const drained = on ? (1 - left) * Math.max(0, 1 - way / REFILLED) : 1 - apart;
    const [low, high] = [v.thermostat - SPAN, v.thermostat + SPAN];
    let food = r.warm;
    if (food === null) {
        food = on ? mix(high, low, share / r.on) : mix(low, high, (share - r.on) / (1 - r.on));
    }
    return {
        on, way, apart, drained, food,
        // How far the compressor has moved the refrigerant since the round began: it stands still with it.
        flowed: Math.min(share, r.on) / r.on,
        // What it is like while it runs.
        marked: place(drains(way, drained), v.room),
        points: points(v.room),
        temperatures: {room: v.room, freezer: FREEZER, evaporator: COLD.temperature, food},
        flow: on ? FLOW : 0,
        // They grow as the pressures part: with the same pressure on both sides nothing is pumped, and the condenser is no warmer
        // than the room.
        cooling: w.cooling * works,
        power: w.power * works,
        given: w.given * works,
        // Heat that comes into the cold space from the room, W.
        leaks: leaking(v),
        door: v.door,
        colour: v.colour ? 'pressure' : 'temperature',
    };
};

export const measure = (s, v) => {
    const m = s.marked;
    const p = s.points;
    return {
        compressor: s.on ? 1 : 0,
        sides: [s.apart > 0.95, s.apart > 0.02, true].indexOf(true),
        place: m.part,
        form: [m.vapour <= 0, m.vapour < 1, true].indexOf(true),
        temperature: m.temperature,
        pressure: m.pressure,
        vapour: 100 * m.vapour,
        food: s.food,
        advice: s.food <= ADVICE + 1e-6 ? 0 : 1,
        condensing: p.condensing,
        high: p[3].pressure,
        low: p[4].pressure,
        cooling: s.cooling,
        power: s.power,
        given: s.given,
        cop: energy(v.room).cop,
    };
};
