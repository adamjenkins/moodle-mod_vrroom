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
 * How a thing is held that somebody carries (an item's "held", room_actions.php): level, tilted or spilt; by a hasty hand; tipped
 * one way for a moment, as a puppet's cross; and a free hand kept beside it, as before a flame. Numbers go in, what tasks and
 * rules hear comes out; three.js, the page and the hands themselves are elsewhere (heldthings.js), and the list view (listheld.js)
 * has the same words, so a story has one set of rules.
 *
 *     tray-tilted, tray-level, tray-spilt, tray-hasty
 *     cross-tipped-away (-back, -left, -right, -turned, -raised, -lowered)
 *     jar-shield-left, jar-shield-right, jar-shield-off
 *
 * Every place here is in the visitor's own space (the rig's): walking with a stick, a jump and a ride are no movement of a hand.
 *
 * @module     vrroomruntime_builtin/held
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/*
 * The numbers for the hands, all together: they were chosen at a desk and wait for a trial with real arms. They lean to yes for
 * what one means to do, and to no for what goes wrong.
 */

/** @var {Object} Degrees from which a thing counts as tilted and spilt, when the author has not said. */
const LEVEL = {tilted: 20, spilt: 40};

/** @var {number} So long (s) it must lean, that a jerk is none. */
const LEANS = 0.3;

/** @var {number} The speed of a hand is the mean of so long (s), and it is hasty at most so often (ms). */
const MEAN = 0.25;
const HASTY_EVERY = 2000;

/** @var {number} Running, or turning round faster than so many degrees a second, for so long (s) is hasty too. */
const TURNING = 180;
const RUSHES = 0.4;

/** @var {number} On a screen a thing leans once one has rushed so long (s), and spills after so long; so much calm (s) ends it. */
const RUSH_TILTS = 1;
const RUSH_SPILLS = 3;
const CALM = 0.3;

/** @var {number} How fast it leans over and rights itself then (degrees a second). */
const LEAN_SPEED = 90;

/** @var {number} What counts as tipped and as turned (degrees), as raised or lowered (m), and for how long (s). */
const TIPPED = 25;
const TURNED = 30;
const LIFTED = 0.15;
const TIPS_FOR = 0.15;

/** @var {number} A hand is quiet when it stays within so many degrees and metres for so long (s). */
const QUIET_TURN = 3;
const QUIET_WAY = 0.015;
const QUIET_FOR = 0.4;

/** @var {number} Held quietly so long (s) somewhere else, a thing is at rest there from now on. */
const SETTLES = 4;

/** @var {Object} A hand beside a thing: so far (m) to its side, before or behind it, over or under it, for so long; and gone. */
const BESIDE = {least: 0.05, most: 0.3, depth: 0.25, height: 0.25, from: 0.3, gone: 0.5};

/** @var {number} A jump of tracking: no hand is that far (m) away in one frame. */
const JUMP = 0.5;

const DEG = 180 / Math.PI;
const EPSILON = 1e-6;
const KINDS = ['model', 'grabbable'];

/** @var {string[]} The ways a thing is tipped. */
export const WAYS = ['away', 'back', 'left', 'right', 'turned', 'raised', 'lowered'];

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clampOne = (value) => Math.max(-1, Math.min(1, value));

/**
 * Whether a thing's physics let one pick it up (as physics.js and scene_validator decide).
 *
 * @param {*} physics
 * @returns {boolean}
 */
const carried = (physics) => !!physics && typeof physics === 'object' && !physics.plate
    && (physics.body ?? 'dynamic') === 'dynamic' && (physics.carry ?? true) !== false;

/**
 * How a thing is held, read.
 *
 * @param {Object} item The thing.
 * @returns {Object|null} {id, name, carried (it can be picked up), level: {tilted, spilt}|null, fast (m/s)|null,
 *     tips: [{way, name}], shield: [{side, name}], names: {tilted, spilt, hasty}}; null when nothing is said of it
 */
export const heldSpec = (item) => {
    const held = item && KINDS.includes(item.kind) && isObject(item.held) ? item.held : null;
    if (!held) {
        return null;
    }
    const may = carried(item.physics);
    const level = may && held.level ? Object.assign({}, LEVEL, isObject(held.level) ? held.level : {}) : null;
    const spec = {
        id: String(item.id),
        name: String(item.name || ''),
        carried: may,
        level: level ? {tilted: Number(level.tilted), spilt: Number(level.spilt)} : null,
        fast: may && Number(held.fast) > 0 ? Number(held.fast) : null,
        tips: may && Array.isArray(held.tips) ? held.tips.filter((tip) => tip && WAYS.includes(tip.way))
            .map((tip) => ({way: tip.way, name: String(tip.name || tip.way)})) : [],
        shield: ['left', 'right'].filter((side) => isObject(held.shield) && held.shield[side])
            .map((side) => ({side: side, name: String(held.shield[side])})),
        names: isObject(held.names) ? held.names : {},
    };
    return spec.level || spec.fast || spec.tips.length || spec.shield.length ? spec : null;
};

/**
 * Everything tasks and rules can hear of a thing in the hand (as room_actions::item_events()).
 *
 * @param {Object} spec heldSpec().
 * @returns {Object[]} [{id, name (the author's, or '')}]
 */
export const heldEvents = (spec) => [
    ...(spec.level ? ['tilted', 'level', 'spilt'].map((what) => ({id: `${spec.id}-${what}`, name: spec.names[what] || ''})) : []),
    ...(spec.fast ? [{id: `${spec.id}-hasty`, name: spec.names.hasty || ''}] : []),
    ...spec.tips.map((tip) => ({id: `${spec.id}-tipped-${tip.way}`, name: tip.name})),
    ...spec.shield.map((one) => ({id: `${spec.id}-shield-${one.side}`, name: one.name})),
    ...(spec.shield.length ? [{id: `${spec.id}-shield-off`, name: ''}] : []),
];

/**
 * The thing in whose holding an event happens.
 *
 * @param {Object[]} things A room's things.
 * @param {string} event The event's id.
 * @returns {Object|null} {thing, name (what was done, or '')}
 */
export const heldBy = (things, event) => {
    for (const thing of things) {
        const spec = heldSpec(thing);
        const found = spec ? heldEvents(spec).find((one) => one.id === event) : null;
        if (found) {
            return {thing: thing, name: found.name};
        }
    }
    return null;
};

/**
 * What of a thing was going on as the page was left, and never ended: whoever waits for the end must hear of it.
 *
 * @param {Object} spec heldSpec().
 * @param {Object[]} events The attempt's, since the room last started: [{verb, id}].
 * @returns {string[]} The events that end it.
 */
export const unended = (spec, events) => [
    [`${spec.id}-level`, [`${spec.id}-tilted`, `${spec.id}-spilt`]],
    [`${spec.id}-shield-off`, [`${spec.id}-shield-left`, `${spec.id}-shield-right`]],
].filter(([end, begins]) => {
    const last = events.filter((event) => event.verb === 'interacted' && (event.id === end || begins.includes(event.id))).pop();
    return !!last && last.id !== end;
}).map(([end]) => end);

/**
 * Whether a thing is held level.
 *
 * Only what has been level in the hand can be tilted: taking a thing up as it lay crooked spills nothing.
 *
 * @param {Object} limits {tilted, spilt} in degrees.
 * @param {Function} say fn('tilted' | 'level' | 'spilt')
 * @returns {Object} {step(tilt, dt), end()}
 */
export const createLevel = (limits, say) => {
    let ready = false;
    let state = 'level';
    let tilted = 0;
    let spilt = 0;
    return {
        /**
         * @param {number} tilt Degrees from upright.
         * @param {number} dt Seconds.
         */
        step(tilt, dt) {
            const isLevel = tilt < limits.tilted / 2;
            if (!ready) {
                ready = isLevel;
                return;
            }
            tilted = tilt > limits.tilted ? tilted + dt : 0;
            spilt = tilt > limits.spilt ? spilt + dt : 0;
            if (state === 'level' && tilted >= LEANS - EPSILON) {
                state = 'tilted';
                say('tilted');
            }
            if (state === 'tilted' && spilt >= LEANS - EPSILON) {
                state = 'spilt';
                say('spilt');
            }
            if (state !== 'level' && isLevel) {
                state = 'level';
                say('level');
            }
        },

        /** It is let go of: what began has ended. */
        end() {
            if (state !== 'level') {
                say('level');
            }
            ready = false;
            state = 'level';
            tilted = 0;
            spilt = 0;
        },
    };
};

/**
 * Whether a hand is hasty.
 *
 * What counts is the way the hand got in a quarter of a second, not how it trembled on it; and going along with one's own steps
 * through one's own room is no haste of the hand, nor is a hand that keeps still while the head moves.
 *
 * @param {number} most The speed (m/s) from which on it is.
 * @param {Function} say fn('hasty')
 * @param {Function} now ms
 * @returns {Object} {step(hand, head, dt), rush(), end()}; hand and head: [x, y, z]
 */
export const createHaste = (most, say, now) => {
    let way = [];
    let last = -Infinity;
    const tell = () => {
        if (now() - last >= HASTY_EVERY) {
            last = now();
            say('hasty');
        }
    };
    return {
        step(hand, head, dt) {
            const before = way[way.length - 1];
            if (before && (distance(before.hand, hand) > JUMP || dt > MEAN)) {
                way = [];
            }
            const time = way.length ? way[way.length - 1].time + dt : 0;
            way.push({time: time, hand: hand, beside: hand.map((v, i) => v - head[i])});
            while (way.length > 2 && time - way[1].time >= MEAN - EPSILON) {
                way.shift();
            }
            const span = time - way[0].time;
            if (span >= MEAN - EPSILON) {
                const [from, to] = [way[0], way[way.length - 1]];
                if (Math.min(distance(from.hand, to.hand), distance(from.beside, to.beside)) / span > most) {
                    tell();
                }
            }
        },

        /** One runs with it. */
        rush: tell,

        end() {
            way = [];
        },
    };
};

/**
 * Whether one rushes: runs, or turns round fast.
 *
 * @returns {Object} {step(running, turning (degrees a second), dt) → seconds one has rushed (0: not), end()}
 */
export const createRush = () => {
    let since = 0;
    let calm = 0;
    return {
        step(running, turning, dt) {
            if (running || turning > TURNING) {
                since += dt;
                calm = 0;
            } else {
                calm += dt;
                since = calm >= CALM - EPSILON ? 0 : since;
            }
            return since >= RUSHES - EPSILON ? since : 0;
        },
        end() {
            since = 0;
            calm = 0;
        },
    };
};

/**
 * How far a thing leans over that hangs before the view while one rushes with it: seen first, then tilted, then spilt.
 *
 * @param {Object} limits {tilted, spilt} in degrees.
 * @returns {Object} {step(rushed (seconds), dt) → degrees, end()}
 */
export const createLean = (limits) => {
    let lean = 0;
    const goalOf = (rushed) => {
        if (rushed >= RUSH_SPILLS) {
            return limits.spilt + 6;
        }
        if (rushed >= RUSH_TILTS) {
            return Math.min(limits.tilted + 5, (limits.tilted + limits.spilt) / 2);
        }
        return rushed > 0 ? limits.tilted * 0.4 : 0;
    };
    return {
        step(rushed, dt) {
            const left = goalOf(rushed) - lean;
            lean += Math.sign(left) * Math.min(Math.abs(left), LEAN_SPEED * dt);
            return lean;
        },
        end() {
            lean = 0;
        },
    };
};

// The turn from one orientation to another, as [x, y, z, w], in the frame both are in.
const turnBetween = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
    -bw * ax + bx * aw - by * az + bz * ay,
    -bw * ay + bx * az + by * aw - bz * ax,
    -bw * az - bx * ay + by * ax + bz * aw,
    bw * aw + bx * ax + by * ay + bz * az,
];
const angleOf = (q) => 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * DEG;
const half = (degrees) => ((degrees % 360) + 540) % 360 - 180;

/**
 * The ways a thing is tipped, turned and lifted from where it was held quietly.
 *
 * Only the ways the author asks for are looked at, and of those only the one that is clearest; then nothing until the hand is
 * half way back. A hand that stays elsewhere for long is at rest there.
 *
 * @param {string[]} ways Some of WAYS.
 * @param {Function} say fn(way)
 * @returns {Object} {step(pose, dt), end()}; pose: {turn: [x, y, z, w], height (m, from the eyes), ahead: [x, z] (where the head
 *     looks, level, one long)}
 */
export const createTips = (ways, say) => {
    let rest = null;
    let quiet = null;
    let out = false;
    let best = '';
    let since = 0;

    const measure = (pose) => {
        const [x, y, z, w] = turnBetween(rest.turn, pose.turn);
        // Where the top of it has gone to, across the floor.
        const top = [2 * (x * y - w * z), 2 * (y * z + w * x)];
        const {ahead} = rest;
        const away = Math.asin(clampOne(top[0] * ahead[0] + top[1] * ahead[1])) * DEG;
        const right = Math.asin(clampOne(-top[0] * ahead[1] + top[1] * ahead[0])) * DEG;
        const turned = half(2 * Math.atan2(y, w) * DEG);
        // Who turns round takes the thing round: that is no turn of the hand.
        const body = half((Math.atan2(-pose.ahead[0], -pose.ahead[1]) - Math.atan2(-ahead[0], -ahead[1])) * DEG);
        const lifted = pose.height - rest.height;
        return {away: away / TIPPED, back: -away / TIPPED, right: right / TIPPED, left: -right / TIPPED,
            turned: Math.min(Math.abs(turned), Math.abs(half(turned - body))) / TURNED,
            raised: lifted / LIFTED, lowered: -lifted / LIFTED};
    };
    const settle = (pose) => {
        rest = {turn: pose.turn.slice(), height: pose.height, ahead: pose.ahead.slice()};
        out = false;
    };

    return {
        step(pose, dt) {
            if (!quiet || angleOf(turnBetween(quiet.turn, pose.turn)) > QUIET_TURN
                    || Math.abs(quiet.height - pose.height) > QUIET_WAY) {
                quiet = {turn: pose.turn.slice(), height: pose.height, time: 0};
            } else {
                quiet.time += dt;
            }
            if (!rest) {
                if (quiet.time >= QUIET_FOR - EPSILON) {
                    settle(pose);
                }
                return;
            }
            const how = measure(pose);
            const furthest = Math.max(...Object.values(how));
            if ((quiet.time >= QUIET_FOR - EPSILON && furthest < 0.5) || quiet.time >= SETTLES) {
                settle(pose);
                return;
            }
            const clearest = ways.reduce((a, b) => (how[b] > how[a] ? b : a));
            if (out) {
                out = how[clearest] >= 0.5;
                return;
            }
            since = how[clearest] >= 1 && clearest === best ? since + dt : 0;
            best = how[clearest] >= 1 ? clearest : '';
            if (best && since >= TIPS_FOR - EPSILON) {
                out = true;
                since = 0;
                say(clearest);
            }
        },
        end() {
            rest = null;
            quiet = null;
            out = false;
            best = '';
            since = 0;
        },
    };
};

/**
 * A hand kept beside a thing.
 *
 * Left and right are as seen from the head towards the thing, so looking about changes nothing.
 *
 * @param {string[]} sides left, right or both.
 * @param {Function} say fn('left' | 'right' | 'off')
 * @returns {Object} {step(hands, thing, head, dt), choose(side), side(), end()}; hands: [[x, y, z]] (the free ones), thing:
 *     {at: [x, y, z], half (m, half its width)}
 */
export const createShield = (sides, say) => {
    let now = '';
    // Whether a button holds the hand there: then no hand is looked for.
    let chosen = false;
    let gone = 0;
    const beside = {left: 0, right: 0};
    const go = (side) => {
        if (side !== now) {
            now = side;
            gone = 0;
            say(side || 'off');
        }
    };
    const sideOf = (hand, thing, head) => {
        const to = [thing.at[0] - head[0], thing.at[2] - head[2]];
        const far = Math.hypot(...to);
        if (far < 0.05) {
            return '';
        }
        const [x, z] = [to[0] / far, to[1] / far];
        const by = [hand[0] - thing.at[0], hand[2] - thing.at[2]];
        const right = -by[0] * z + by[1] * x;
        const deep = by[0] * x + by[1] * z;
        const aside = Math.abs(right);
        const isBeside = aside >= BESIDE.least && aside <= BESIDE.most + thing.half && Math.abs(deep) <= BESIDE.depth
            && Math.abs(hand[1] - thing.at[1]) <= BESIDE.height && aside >= Math.abs(deep) / 2;
        if (!isBeside) {
            return '';
        }
        return right > 0 ? 'right' : 'left';
    };
    return {
        step(hands, thing, head, dt) {
            if (chosen) {
                return;
            }
            const there = hands.map((hand) => sideOf(hand, thing, head));
            ['left', 'right'].forEach((side) => {
                beside[side] = sides.includes(side) && there.includes(side) ? beside[side] + dt : 0;
            });
            gone = now && !beside[now] ? gone + dt : 0;
            const other = sides.find((side) => side !== now && beside[side] >= BESIDE.from - EPSILON);
            if (other && (!now || gone > 0)) {
                go(other);
            } else if (now && gone >= BESIDE.gone - EPSILON) {
                go('');
            }
        },

        /**
         * A button: the hand goes there, or away again.
         *
         * @param {string} side
         */
        choose(side) {
            if (!sides.includes(side)) {
                return;
            }
            const away = now === side;
            chosen = !away;
            go(away ? '' : side);
        },

        /** @returns {string} left, right or '' */
        side: () => now,

        /** The thing is out of reach: no hand is beside it. */
        end() {
            chosen = false;
            beside.left = 0;
            beside.right = 0;
            go('');
        },
    };
};
