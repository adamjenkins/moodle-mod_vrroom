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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Tools that stay in the hand, what they work on, lanes and canvases: how a room's words for them are read, what tasks and rules
 * hear of them, and the sums (whether a blade went through a thing between two pictures, what comes along a lane next). Nothing
 * here draws; the tables are those of room_tools.php and room_canvases.php.
 *
 * @module     vrroomruntime_builtin/toolrules
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const TOOL_ITEMS = ['model', 'grabbable'];
const STRUCK_ITEMS = ['model', 'grabbable', 'image', 'text', 'hotspot'];
const SIDES = ['left', 'right'];

const list = (value) => (Array.isArray(value) ? value : []);
const isMap = (value) => !!value && typeof value === 'object';
const number = (value, usual) => (Number.isFinite(Number(value)) && value !== null && value !== '' && value !== undefined
    ? Number(value) : usual);
const place = (value, usual) => (Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(Number(v)))
    ? value.map(Number) : usual);
const things = (scene) => list(scene && scene.interactables).filter((item) => isMap(item) && item.id);

/** What each kind of tool works with when its maker has not said: a stick, a point or a cone of light. */
const USUAL_PART = {strike: 'line', touch: 'point', wipe: 'point', light: 'beam', find: 'point'};

/**
 * A tool, read.
 *
 * @param {Object} item A thing of a room.
 * @returns {Object|null} {id, name, hand, stays, begins, grip, turn, part: {kind, from, to, radius, angle, far}, does, on, marks,
 *     speed (m/s), rub (m), dwell (s), sound, wrong, buzz (0 to 1)}; from and to are null where the maker has not said
 */
export const toolSpec = (item) => {
    if (!item || !TOOL_ITEMS.includes(item.kind) || !isMap(item.tool)) {
        return null;
    }
    const tool = item.tool;
    const does = Object.hasOwn(USUAL_PART, tool.does) ? tool.does : 'touch';
    const part = isMap(tool.part) ? tool.part : {};
    return {
        id: String(item.id),
        name: String(item.name || ''),
        hand: SIDES.includes(tool.hand) ? tool.hand : 'either',
        stays: tool.stays === true,
        begins: tool.begins === true || tool.stays === true,
        grip: place(tool.grip, [0, 0, 0]),
        turn: place(tool.turn, [0, 0, 0]),
        part: {
            kind: ['point', 'line', 'beam'].includes(part.kind) ? part.kind : USUAL_PART[does],
            from: place(part.from, null),
            to: place(part.to, null),
            radius: number(part.radius, 0.03),
            angle: number(part.angle, 14),
            far: number(part.far, does === 'find' ? 4 : 8),
        },
        does: does,
        shadows: tool.shadows === true,
        on: list(tool.on).map(String),
        marks: list(tool.marks).map(String),
        speed: number(tool.speed, does === 'strike' ? 0.8 : 0),
        rub: number(tool.rub, 0.5),
        dwell: number(tool.for, does === 'light' ? 0.6 : 0),
        sound: tool.sound ? String(tool.sound) : '',
        wrong: tool.wrong ? String(tool.wrong) : '',
        buzz: Math.min(1, Math.max(0, number(tool.buzz, 0.5))),
    };
};

/**
 * What tools work on, read.
 *
 * @param {Object} item A thing of a room.
 * @returns {Object|null} {id, name, mark, side, gone, unseen, beams (how many beams at once it needs)}
 */
export const struckSpec = (item) => {
    if (!item || !STRUCK_ITEMS.includes(item.kind) || !isMap(item.struck) || isMap(item.tool)) {
        return null;
    }
    const {struck} = item;
    return {id: String(item.id), name: String(item.name || ''), mark: struck.mark ? String(struck.mark) : '',
        side: SIDES.includes(struck.side) ? struck.side : '', gone: struck.gone === true, unseen: struck.unseen === true,
        beams: Math.max(1, Math.min(6, Math.round(number(struck.beams, 1))))};
};

/**
 * Whether a tool works on a thing: named, or by its mark; one that names nothing works on all of them.
 *
 * @param {Object} tool toolSpec()
 * @param {Object} thing struckSpec(), or what comes along a lane
 * @returns {boolean}
 */
export const worksOn = (tool, thing) => (!tool.on.length && !tool.marks.length) || tool.on.includes(thing.id)
    || (!!thing.mark && tool.marks.includes(thing.mark));

/**
 * Whether it is the hand the thing is for. A tool of its own side is that side whichever hand holds it; one for either hand is
 * right with a visitor who has one hand there.
 *
 * @param {Object} tool toolSpec()
 * @param {string} hand The hand that holds it, left or right.
 * @param {string} side The side the thing is for; '' for both.
 * @param {boolean} alone Only one hand is there.
 * @returns {boolean}
 */
export const isRightHand = (tool, hand, side, alone = false) => !side || (tool.hand === 'either' ? alone || hand === side
    : tool.hand === side);

const LANE = {from: 7, apart: 0.7, speed: 1.2, every: 2.4, pass: 0};

/** How many come in a round when its maker has not said: all, but no more than so many. */
const TAKE_USUAL = 10;

/**
 * The lanes of a room, read.
 *
 * @param {Object} scene
 * @returns {Object[]} [{id, name, at, turn (degrees), begins, from, apart, pass, sound, wrong,
 *     things: [{text, object, mark, side}], rounds: [{take, every, speed}]}]
 */
export const lanesOf = (scene) => list(scene && scene.lanes).filter((lane) => isMap(lane) && lane.id).map((lane) => {
    const every = number(lane.every, LANE.every);
    const speed = number(lane.speed, LANE.speed);
    const all = list(lane.things).filter(isMap).map((thing) => ({text: thing.text ? String(thing.text) : '',
        object: thing.object ? String(thing.object) : '', mark: thing.mark ? String(thing.mark) : '',
        side: SIDES.includes(thing.side) ? thing.side : ''})).filter((thing) => thing.text || thing.object);
    const rounds = list(lane.rounds).filter(isMap);
    return {
        id: String(lane.id),
        name: String(lane.name || lane.id),
        at: place(lane.at, [0, 0, 0]),
        turn: number(lane.turn, 0),
        begins: lane.begins === true,
        from: number(lane.from, LANE.from),
        apart: number(lane.apart, LANE.apart),
        pass: number(lane.pass, LANE.pass),
        sound: lane.sound ? String(lane.sound) : '',
        wrong: lane.wrong ? String(lane.wrong) : '',
        things: all,
        rounds: (rounds.length ? rounds : [{}]).map((round) => ({take: number(round.take, Math.min(TAKE_USUAL, all.length)),
            every: number(round.every, every), speed: number(round.speed, speed)})),
    };
});

/**
 * A canvas, read.
 *
 * @param {Object} item
 * @returns {Object|null} {id, name, width, height (m), surface, ground, stand, picture (address or ''), brushes,
 *     paints (null: all), keeps, marks}
 */
export const canvasSpec = (item) => (!item || item.kind !== 'canvas' ? null : {
    id: String(item.id),
    name: String(item.name || ''),
    width: number(item.width, 0.9),
    height: number(item.height, 0.65),
    surface: ['canvas', 'paper', 'board'].includes(item.surface) ? item.surface : 'canvas',
    ground: /^#[0-9a-f]{6}$/i.test(item.ground || '') ? item.ground.toLowerCase() : '#f6f1e6',
    stand: item.stand !== false,
    brushes: Array.isArray(item.brushes) && item.brushes.length ? item.brushes.map(String) : null,
    paints: Array.isArray(item.paints) && item.paints.length ? item.paints.map(String) : null,
    keeps: item.keeps === 'person' ? 'person' : 'visit',
    marks: list(item.marks).map(Number).filter((n) => n > 0),
});

/**
 * What tasks and rules hear of a thing: of a tool, of what tools work on, of a canvas (as room_tools::item_events() and
 * room_canvases::item_events()).
 *
 * @param {Object} item
 * @returns {string[]}
 */
export const itemEvents = (item) => {
    const tool = toolSpec(item);
    const struck = struckSpec(item);
    const canvas = canvasSpec(item);
    let endings = [];
    if (tool) {
        endings = ['hit', 'wrong', 'taken', 'put'];
    } else if (struck) {
        endings = ['hit', 'hit-left', 'hit-right', 'wrong', 'lit', ...(struck.beams > 1 ? [`lit-by-${struck.beams}`] : [])];
    } else if (canvas) {
        endings = ['begun', ...canvas.marks.map((n) => `strokes-${n}`), 'finished'];
    }
    return endings.map((ending) => `${item.id}-${ending}`);
};

/**
 * What tasks and rules hear of a lane (as room_tools::lane_events()).
 *
 * @param {Object} lane One of lanesOf().
 * @returns {string[]}
 */
export const laneEvents = (lane) => ['started', 'done', 'hit', 'wrong', 'missed',
    ...lane.rounds.map((round, i) => `round-${i + 1}`)]
    .map((ending) => `${lane.id}-${ending}`);

/**
 * What an event of tools, lanes and canvases is about.
 *
 * @param {Object} scene
 * @param {string} event
 * @returns {Object|null} {name}
 */
export const toolBy = (scene, event) => {
    const lane = lanesOf(scene).find((one) => laneEvents(one).includes(event));
    return lane || things(scene).find((item) => itemEvents(item).includes(event)) || null;
};

/** @var {number} Alone, one beam is as good as several after so long (s). */
export const ALONE_FOR = 5;

/**
 * How long a thing has stood in enough light.
 *
 * @param {Object} was {one, all} seconds
 * @param {number} beams How many fall on it now.
 * @param {number} wanted How many it needs.
 * @param {boolean} alone Nobody else is there to help.
 * @param {number} dt
 * @returns {Object} The same object: one (in any beam), all (in as many as it needs)
 */
export const litFor = (was, beams, wanted, alone, dt) => {
    was.one = beams > 0 ? was.one + dt : 0;
    if (beams >= wanted) {
        // (Alone, one beam has to rest there for longer.)
        was.all = Math.max(was.all, 0) + dt;
    } else {
        was.all = alone && beams > 0 && was.one >= ALONE_FOR ? was.all + dt : 0;
    }
    return was;
};

/**
 * The tools of a room that light, in the order of its things: a live room names them by their number.
 *
 * @param {Object} scene
 * @returns {Object[]} toolSpec()
 */
export const lightTools = (scene) => things(scene).map(toolSpec).filter((tool) => tool && tool.does === 'light');

/**
 * How dark a room is when one comes in, 0 to 1.
 *
 * @param {Object} scene
 * @returns {number}
 */
export const darkOf = (scene) => Math.min(1, Math.max(0, number(isMap(scene) && isMap(scene.dark) ? scene.dark.level : 0, 0)));

/**
 * Whether an activity has darkness or lamps: rooms, or rules, that need darkness-lazy.js and torches-lazy.js.
 *
 * @param {Object[]} scenes
 * @param {Object} graph
 * @returns {boolean}
 */
export const hasDarkness = (scenes, graph) => list(scenes).some((scene) => darkOf(scene) > 0 || lightTools(scene).length > 0)
    || list(graph && graph.rules).some((rule) => list(rule && rule.actions).some((action) => action && action.do === 'dark'));

/**
 * Whether a room has tools, or lanes.
 *
 * @param {Object} scene
 * @returns {boolean}
 */
export const hasTools = (scene) => lanesOf(scene).length > 0 || things(scene).some((item) => toolSpec(item) || struckSpec(item));

/**
 * Whether a room has something to paint on.
 *
 * @param {Object} scene
 * @returns {boolean}
 */
export const hasCanvas = (scene) => things(scene).some((item) => item.kind === 'canvas');

/**
 * The rooms with the tools that stay in the hand: such a tool goes with the visitor, so every other room has it too. (It is there
 * only for somebody who has it: handtools-lazy.js.)
 *
 * @param {Object[]} scenes
 * @returns {Object[]} The same rooms where nothing stays in a hand.
 */
export const withStaying = (scenes) => {
    const staying = scenes.flatMap((scene) => things(scene).filter((item) => (toolSpec(item) || {}).stays)
        .map((item) => ({from: scene.id, item: item})));
    if (!staying.length || scenes.length < 2) {
        return scenes;
    }
    return scenes.map((scene) => {
        const others = staying.filter(({from, item}) => from !== scene.id && !things(scene).some((one) => one.id === item.id));
        return others.length ? {...scene, interactables: things(scene).concat(others.map(({from, item}) =>
            ({...item, zone: null, broughtfrom: from})))} : scene;
    });
};

/**
 * Whether something that goes straight from one point to another meets a box, or comes so near to it.
 *
 * @param {Object} a {x, y, z} in the box's own space
 * @param {Object} b The same.
 * @param {Object} box {min, max}
 * @param {number} near How near counts (the thickness of a blade).
 * @returns {boolean}
 */
export const crosses = (a, b, box, near) => {
    let enter = 0;
    let leave = 1;
    for (let i = 0; i < 3; i++) {
        const axis = 'xyz'[i];
        const low = box.min[axis] - near;
        const high = box.max[axis] + near;
        const way = b[axis] - a[axis];
        if (Math.abs(way) < 1e-9) {
            if (a[axis] < low || a[axis] > high) {
                return false;
            }
        } else {
            const one = (low - a[axis]) / way;
            const other = (high - a[axis]) / way;
            enter = Math.max(enter, Math.min(one, other));
            leave = Math.min(leave, Math.max(one, other));
            if (enter > leave) {
                return false;
            }
        }
    }
    return true;
};

/** How often a finder buzzes (ms): at the end of its reach, and at the thing. */
const FIND_EVERY = [1100, 90];

/**
 * How long a finder waits before it buzzes again.
 *
 * @param {number} distance To the nearest thing, in metres.
 * @param {number} far Its reach.
 * @returns {number} ms; Infinity out of reach
 */
export const findEvery = (distance, far) => {
    if (!(distance <= far)) {
        return Infinity;
    }
    const share = Math.max(0, distance) / far;
    return FIND_EVERY[1] + (FIND_EVERY[0] - FIND_EVERY[1]) * share;
};

const mixed = (all, random) => {
    const order = all.slice();
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
};

/**
 * What comes along a lane: its rounds, and how each went.
 *
 * @param {Object} lane One of lanesOf().
 * @param {Object} env {random(), tell(ending) (started, round-1, done, hit, wrong or missed)}
 * @returns {Object}
 */
export const createLaneRun = (lane, env) => {
    let order = [];
    let round = -1;
    let given = 0;
    let answered = 0;
    let right = 0;
    let over = false;

    const next = () => {
        if (!order.length) {
            order = mixed(lane.things, env.random);
        }
        return order.pop();
    };
    const begin = () => {
        given = 0;
        answered = 0;
        right = 0;
    };
    const settle = () => {
        const take = lane.rounds[round].take;
        if (answered < take) {
            return '';
        }
        if (right / take < lane.pass) {
            // Once more.
            begin();
            return 'again';
        }
        env.tell(`round-${round + 1}`);
        if (round + 1 < lane.rounds.length) {
            round++;
            begin();
            return 'next';
        }
        over = true;
        env.tell('done');
        return 'done';
    };

    return {
        start() {
            round = 0;
            over = false;
            order = [];
            begin();
            env.tell('started');
        },
        /** @returns {boolean} Whether it is on. */
        on: () => round >= 0 && !over,
        /** @returns {Object} {n, of, right, answered, take, every, speed} */
        now: () => ({n: round + 1, of: lane.rounds.length, right: right, answered: answered,
            ...lane.rounds[Math.max(0, round)]}),
        /** @returns {Object|null} What comes next; null while the round has sent all it has. */
        send() {
            if (round < 0 || over || given >= lane.rounds[round].take) {
                return null;
            }
            given++;
            return next();
        },
        /**
         * One has been answered, or has gone by.
         *
         * @param {string} how hit, wrong or missed; passed: rightly let go by
         * @returns {string} '' (the round goes on), again, next or done
         */
        answer(how) {
            if (round < 0 || over) {
                return '';
            }
            answered++;
            right += how === 'hit' || how === 'passed' ? 1 : 0;
            if (how !== 'passed') {
                env.tell(how);
            }
            return settle();
        },
        stop() {
            round = -1;
        },
    };
};

/**
 * Whether a tool strikes what comes along a lane as it should be struck.
 *
 * @param {Object} tool toolSpec()
 * @param {string} hand left or right
 * @param {Object} thing One of a lane's things.
 * @param {boolean} alone Only one hand is there.
 * @returns {string} hit or wrong
 */
export const judge = (tool, hand, thing, alone) => (isRightHand(tool, hand, thing.side, alone)
    && (!thing.mark || !tool.marks.length || tool.marks.includes(thing.mark)) ? 'hit' : 'wrong');
