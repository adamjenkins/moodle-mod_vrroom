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
 * House rules in the built-in viewer: a zone a visitor must not walk into until something has happened (talked to the
 * security officer, put on a helmet), with warnings and then a reset (dev-docs mavr PLAN-airport-guards-and-orrery
 * §7).
 *
 * A scene's houserules ({id, name, zone, until, enforcers, roles, strikes, warnings, reset}; scene_validator) work so:
 * walking into the rule's zone while it is not cleared is a strike (one per entry; a strike within DEBOUNCE_MS of the
 * last does not count, so stepping on the line is one strike). Before the last strike the visitor is warned (by the
 * nearest of the rule's enforcers in their speech bubble, else by a notice) and stepped back to where they were just
 * before, turned away from the zone, with a short fade. The last strike is the reset: the room starts again within the
 * same attempt (graph.js restart()), shown as a fade or as the rule's cut scene, and the visitor lands on the rule's
 * landing start point (else the room's start).
 *
 * A zone the room itself put the visitor in (Home, a level jump, a teleport action or pad, a test visit, the arrival:
 * env.placed(), where the room last put them) is no strike, no warning and no step back while they still stand within
 * PLACED_RADIUS of that place: a student is never punished for what the room did (IDEAS 2026-12-15: Home to a start
 * point inside airside was a strike, and three ended the attempt). Once they have stood farther than that from it, the
 * place no longer counts, so walking out and in again is a strike as for anyone. Only a place inside the zone excuses
 * it: a step back or a reset landing is a place the room chose too, but outside, so walking in from it counts (the
 * owner walked through airport security on his second try, right after a step back, 2026-12-15). A move the visitor
 * makes themselves (a pointer teleport, a clicked floor, following someone) ends it at once (moved()), however short:
 * own moves always count.
 *
 * Closed arrivals (MAVR Overseer, 2026-12-15): a seat, a pole or a teleport pad that would set the visitor down inside
 * the zone of a rule in force, from outside that zone, is refused (refuses()): the rule's warning for the visitor's
 * strikes so far is said, and nothing is recorded and nobody moves. Before, the room's move was excused, so a student
 * could sit their way into a closed hall. A place inside a zone the visitor already stands in is no way in, so it is
 * allowed.
 *
 * A step back is done again, with no new strike, once nothing moves the visitor (no fade, switch or cut scene) while they
 * still stand in that zone and its rule is in force: the viewer drops a move asked for during a fade, so a student who
 * walked straight back in during the step back's fade, or a jump set down in the zone, was let through (the owner, cm
 * 1320, 2026-12-15). A zone a visitor already stands in when its rule comes into force is not pushed: only a zone
 * they were stepped out of is.
 *
 * Strikes, clearances and resets are events on the rule (xAPI object type rule: entered = a strike, interacted =
 * cleared by someone playing an enforcer's role, reset), so the server counts the same and a reload keeps them. A rule
 * is cleared, until the next reset, by any one of its until conditions: an ending of a conversation or a thing used
 * ({ending} or {object}: an interacted object event), a task done ({objective}), or a person in the role-play spot named
 * by {cleared} letting the visitor through.
 *
 * A rule with from (DESIGN-airport-round §4) is in force only once any of its from conditions holds (conditions.js: the
 * {rule} atom is another rule cleared now) and while it is not cleared; a rule without from (or with an empty list) is
 * in force whenever it is not cleared, as before. Walking into its zone while it is not in force is no strike and
 * records nothing, and its tape shows only while it is in force.
 *
 * Imports only conditions.js (dependency-free) so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/houserules
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {holds} from 'vrroomruntime_builtin/conditions';

/** A strike within this many milliseconds of the last one of the same rule does not count. */
export const DEBOUNCE_MS = 3000;

/** How near (m, on the floor) to where the room put the visitor a zone they are found in is the room's doing. */
export const PLACED_RADIUS = 0.6;

/** Frames between two looks at which rules are in force when no event has come (a from that asks for a time). */
const FORCE_FRAMES = 15;

/**
 * Where a "No entry until..." block's tape runs: across its zone's longer side at waist height (1 m off the floor).
 *
 * @param {Object} zone The zone {center, size}.
 * @returns {{position: number[], length: number, axis: string}} the tape's middle, length and the axis it runs along
 */
export const tapeLine = (zone) => {
    const floor = zone.center[1] - zone.size[1] / 2;
    const alongx = zone.size[0] >= zone.size[2];
    return {position: [zone.center[0], floor + 1, zone.center[2]], length: alongx ? zone.size[0] : zone.size[2],
        axis: alongx ? 'x' : 'z'};
};

/** Strikes of a rule that does not say (scene_validator::DEFAULT_STRIKES). */
export const DEFAULT_STRIKES = 3;

/**
 * A scene's house rules, with the defaults filled in.
 *
 * @param {Object} doc The scene.
 * @returns {Object[]} [{id, name, zone, from, until, enforcers, roles, strikes, warnings, tape, reset: {show, landing,
 *     cutscene, line}}]
 */
export const rulesOf = (doc) => (doc && Array.isArray(doc.houserules) ? doc.houserules : [])
    .filter((r) => r && typeof r.id === 'string' && typeof r.zone === 'string')
    .map((r) => {
        const reset = r.reset && typeof r.reset === 'object' ? r.reset : {};
        return {
            id: r.id,
            name: String(r.name || ''),
            zone: r.zone,
            from: Array.isArray(r.from) ? r.from : [],
            until: Array.isArray(r.until) ? r.until : [],
            enforcers: Array.isArray(r.enforcers) ? r.enforcers.map(String) : [],
            roles: Array.isArray(r.roles) ? r.roles.map(String) : [],
            strikes: Number.isInteger(r.strikes) && r.strikes >= 1 && r.strikes <= 5 ? r.strikes : DEFAULT_STRIKES,
            warnings: Array.isArray(r.warnings) ? r.warnings.map(String) : [],
            tape: r.tape === true,
            reset: {
                show: reset.show === 'cutscene' ? 'cutscene' : 'fade',
                landing: typeof reset.landing === 'string' ? reset.landing : '',
                cutscene: typeof reset.cutscene === 'string' ? reset.cutscene : '',
                cameras: typeof reset.cameras === 'string' ? reset.cameras : '',
                line: typeof reset.line === 'string' ? reset.line : '',
            },
        };
    });

/**
 * Where a rule stands after some events: its strikes since the last reset and whether it is cleared.
 *
 * Any rule's reset starts every rule again (the room starts again), as in graph.js.
 *
 * @param {Object} rule A rule of rulesOf().
 * @param {Object[]} events The attempt's events in order ({verb, type, id}).
 * @param {Set<string>} completed Ids of the objectives completed now.
 * @param {Set<number>|null} activities The course activities (course module ids) the student had completed when the room
 *     loaded (the server's activity_gates, this course and this student only); a reset does not undo them.
 * @param {Object|null} clock Optional {times, now} of the room clock, for an until that asks for a time (conditions.js),
 *     items (the ids held now, for an until that asks for one: {"has": id}, DESIGN-carry-and-show) and shuffles.
 * @returns {{strikes: number, cleared: boolean, resets: number}}
 */
export const ruleStatus = (rule, events, completed, activities = null, clock = null) => {
    let strikes = 0;
    let resets = 0;
    let cleared = false;
    let used = new Set();
    (Array.isArray(events) ? events : []).forEach((e) => {
        if (!e) {
            return;
        }
        if (e.type === 'rule' && e.verb === 'reset') {
            strikes = 0;
            cleared = false;
            used = new Set();
            if (e.id === rule.id) {
                resets++;
            }
        } else if (e.type === 'rule' && e.id === rule.id && e.verb === 'entered' && !cleared) {
            strikes++;
        } else if (e.type === 'rule' && e.id === rule.id && e.verb === 'interacted') {
            cleared = true;
        } else if (e.type === 'object' && e.verb === 'interacted') {
            used.add(e.id);
        }
    });
    const done = completed instanceof Set ? completed : new Set();
    const finished = activities instanceof Set ? activities : new Set();
    // The until conditions (conditions.js; a {cleared} one is met by the rule's own interacted event above).
    const facts = {used: used, objectives: done, activities: finished,
        times: clock && clock.times ? clock.times : {}, now: clock ? clock.now : 0,
        items: clock && clock.items ? clock.items : [], shuffles: clock && clock.shuffles ? clock.shuffles : {}};
    const met = rule.until.some((c) => holds(c, facts));
    return {strikes: strikes, cleared: cleared || met, resets: resets};
};

/**
 * Whether a rule is in force: not cleared, and with no from (or an empty one), or any from condition holding.
 *
 * @param {Object} rule A rule of rulesOf().
 * @param {{cleared: boolean}} status Its ruleStatus().
 * @param {Object} facts The condition facts now (conditions.js; rules: the house rules cleared now).
 * @returns {boolean}
 */
export const inForce = (rule, status, facts) => {
    if (!status || status.cleared) {
        return false;
    }
    const from = Array.isArray(rule.from) ? rule.from : [];
    return from.length === 0 || from.some((c) => holds(c, facts || {}));
};

/**
 * The facts a rule's from is held by: the condition facts now, with rules the house rules cleared now that have no
 * from themselves (the rule itself left out). createHouseRules() and the teacher preview (previewstate.js) both use it.
 *
 * @param {Object} rule A rule of rulesOf().
 * @param {Object[]} rules The room's rules (rulesOf()).
 * @param {Function} statusOf A rule → its ruleStatus() now.
 * @param {Object} facts The condition facts now (conditions.js).
 * @returns {Object} the facts with rules (a Set of rule ids)
 */
export const fromFacts = (rule, rules, statusOf, facts) => {
    const out = Object.assign({}, facts || {});
    out.rules = new Set(rules.filter((r) => r.id !== rule.id && !r.from.length && statusOf(r).cleared).map((r) => r.id));
    return out;
};

/**
 * What the next strike of a rule brings.
 *
 * @param {Object} rule A rule of rulesOf().
 * @param {{strikes: number}} status Its ruleStatus().
 * @returns {{number: number, reset: boolean, warning: string}} warning '' = the viewer's own words
 */
export const nextStrike = (rule, status) => {
    const number = status.strikes + 1;
    return {number: number, reset: number >= rule.strikes, warning: rule.warnings[status.strikes] || ''};
};

/** How far outside a zone's edge (metres) a visitor stepped back stands at least. */
export const STEP_MARGIN = 0.4;

/**
 * Where a visitor is stepped back to: where they last stood outside the zone, turned to face away from it. A place
 * on or near the zone's edge (the last frame outside can be on its line) is moved out from the side it is on, to
 * STEP_MARGIN outside, so the next step in is walking in again (a strike), not a step the zone never saw them leave.
 *
 * Yaw as the controls take it: 0 looks along -z, forward is (-sin yaw, -cos yaw), in degrees.
 *
 * @param {Object} zone The zone ({center, size}).
 * @param {number[]} last Where the visitor last stood outside it [x, y, z].
 * @returns {{position: number[], yaw: number}}
 */
export const stepBack = (zone, last) => {
    const c = Array.isArray(zone.center) ? zone.center : [0, 0, 0];
    let dx = last[0] - c[0];
    let dz = last[2] - c[2];
    if (Math.hypot(dx, dz) < 1e-6) {
        dz = 1;
        dx = 0;
    }
    const position = last.slice(0, 3);
    if (Array.isArray(zone.size)) {
        // The side it is out on: the axis with the larger gap to the zone's edge.
        const gapx = Math.abs(dx) - zone.size[0] / 2;
        const gapz = Math.abs(dz) - zone.size[2] / 2;
        if (gapz >= gapx && gapz < STEP_MARGIN) {
            position[2] = c[2] + Math.sign(dz || 1) * (zone.size[2] / 2 + STEP_MARGIN);
        } else if (gapx > gapz && gapx < STEP_MARGIN) {
            position[0] = c[0] + Math.sign(dx || 1) * (zone.size[0] / 2 + STEP_MARGIN);
        }
    }
    const yaw = Math.atan2(-dx, -dz) * 180 / Math.PI;
    return {position: position, yaw: Math.round(yaw * 10) / 10};
};

/**
 * Where a visitor stepped back after a warning looks: at the enforcer who said it (yaw only, eased by the viewer), or, with
 * no enforcer in the room, the way they already faced.
 *
 * @param {number[]} at Where they are stepped back to.
 * @param {number[]|null} speaker Where the enforcer who said it stands, or null.
 * @param {number|null} heading Their own yaw (degrees), or null to face away from the zone.
 * @param {Object} away stepBack() (facing away from the zone).
 * @returns {{position: number[], yaw: number, turn: boolean}} turn: ease the turn in view
 */
export const turnedBack = (at, speaker, heading, away) => {
    if (Array.isArray(speaker)) {
        const dx = speaker[0] - at[0];
        const dz = speaker[2] - at[2];
        if (Math.hypot(dx, dz) > 1e-6) {
            return {position: away.position, yaw: Math.round(Math.atan2(-dx, -dz) * 1800 / Math.PI) / 10, turn: true};
        }
    }
    const yaw = Number.isFinite(heading) ? heading : away.yaw;
    return {position: away.position, yaw: yaw, turn: true};
};

/**
 * The enforcer who says a warning: the nearest of the rule's enforcers the room has.
 *
 * @param {Object} rule A rule of rulesOf().
 * @param {Function} placeOf Character id → [x, y, z] or null.
 * @param {number[]} p Where the visitor is.
 * @returns {string} a character id, or '' when none is in the room
 */
export const nearestEnforcer = (rule, placeOf, p) => {
    let best = '';
    let bestd = Infinity;
    rule.enforcers.forEach((id) => {
        const at = placeOf(id);
        if (!at) {
            return;
        }
        const d = Math.hypot(at[0] - p[0], at[2] - p[2]);
        if (d < bestd) {
            best = id;
            bestd = d;
        }
    });
    return best;
};

/**
 * The house rules of the room a visitor is in.
 *
 * @param {Object} env What the viewer gives: rules() (the current room's rulesOf()), events() (the attempt's events),
 *     completed() (Set of completed objective ids), activities() (optional: Set of completed course activity ids),
 *     zone(id) (the zone or null), inside(zone, p) (whether p is in it),
 *     feet() ([x, y, z]), record(verb, ruleid), placeOf(characterid) ([x, y, z] or null), warn(rule, text, enforcerid)
 *     (show the warning), back(place) (step back with a fade, then turning to place.yaw), heading() (optional: the
 *     visitor's yaw in degrees), reset(rule) (show the reset and land; record() of the reset is done here first), now() (ms),
 *     busy() (true while something else moves the visitor: a jump, a cut scene); optional facts() (the condition facts
 *     of conditions.js now: used, objectives, activities, items, times, now; only a rule with from, or an until that
 *     asks for a time or an item, needs them); optional placed() ([x, y, z] where the room itself last put the visitor,
 *     a new array for each move, or null).
 * @returns {Object} {update(), entered(zoneid) → boolean (a strike happened: the visit does not count), moved() (the
 *     visitor moved themselves: the room's placement no longer excuses them), closes(position) → boolean (as refuses(), without
 *     a word), refuses(position) → boolean (a seat, pole
 *     or pad landing there is refused, with the rule's words), status(ruleid), inForce(ruleid)}
 */
export const createHouseRules = (env) => {
    const last = new Map();
    let outside = null;
    // The room's last placement the visitor has since walked away from (it no longer excuses a zone).
    let walkedfrom = null;
    const placedNow = () => {
        const at = typeof env.placed === 'function' ? env.placed() : null;
        return Array.isArray(at) && at.length >= 3 && at !== walkedfrom ? at : null;
    };
    const near = (a, b) => Math.hypot(Number(a[0]) - Number(b[0]), Number(a[2]) - Number(b[2])) <= PLACED_RADIUS;
    const factsNow = () => (typeof env.facts === 'function' ? env.facts() || {} : {});
    const statusOf = (rule) => {
        // The clock, the items held and the random orders are read only for an until that asks for one (a rule as before
        // reads nothing more).
        const until = JSON.stringify(rule.until);
        const facts = ['"time"', '"has"', '"shuffle"'].some((word) => until.indexOf(word) >= 0) ? factsNow() : {};
        return ruleStatus(rule, env.events(), env.completed(),
            typeof env.activities === 'function' ? env.activities() : null,
            {times: facts.times, now: facts.now, items: facts.items, shuffles: facts.shuffles});
    };
    // Whether a rule is in force now; the facts (and the other rules' clearances) are read only for a rule with from.
    const forceOf = (rule) => {
        const status = statusOf(rule);
        if (status.cleared || !rule.from.length) {
            return !status.cleared;
        }
        return inForce(rule, status, fromFacts(rule, env.rules(), statusOf, factsNow()));
    };
    // The zones of the rules in force now, looked at again when an event comes or every FORCE_FRAMES frames (a from
    // that asks for a time). Only these count as "inside" for where a visitor last stood outside: the hall a rule not
    // yet in force covers (the airport's no-return landside, before security) is outside, so a warning there can step
    // the visitor back to it (the owner was stuck in the security lane, 2026-12-14).
    let forcekey = -1;
    let forceframes = 0;
    let forcezones = [];
    const zonesInForce = (rules) => {
        const events = env.events();
        const key = Array.isArray(events) ? events.length : 0;
        forceframes++;
        if (key !== forcekey || forceframes >= FORCE_FRAMES) {
            forcekey = key;
            forceframes = 0;
            forcezones = rules.filter((rule) => forceOf(rule)).map((rule) => rule.zone);
        }
        return forcezones;
    };
    // The rule whose zone the visitor was last stepped out of, until they are seen out of it.
    let steppedout = null;
    // Stepped back to where they last stood outside, turned to the enforcer who says the warning (houserules: turnedBack).
    const stepOut = (rule, zone) => {
        const p = env.feet() || [0, 0, 0];
        const placeOf = env.placeOf || (() => null);
        const speaker = nearestEnforcer(rule, placeOf, p);
        const away = stepBack(zone, outside);
        const heading = typeof env.heading === 'function' ? env.heading() : null;
        env.back(turnedBack(away.position, speaker ? placeOf(speaker) : null, heading, away));
        // Until they are seen out of it: a step back the viewer could not do (its fade still running from the last one,
        // or from a jump that set them down here) is done again once nothing moves them (update()).
        steppedout = rule;
    };

    /**
     * The rule in force whose zone a place lies in, unless the visitor stands in that zone now.
     *
     * @param {number[]} position [x, y, z]
     * @returns {Object|undefined}
     */
    const ruleAt = (position) => {
        const p = env.feet();
        return env.rules().find((r) => {
            const zone = env.zone(r.zone);
            return zone && env.inside(zone, position) && !(p && env.inside(zone, p)) && forceOf(r);
        });
    };

    return {
        /**
         * Each frame: remember where the visitor last stood outside the zone of every rule in force.
         */
        update() {
            const rules = env.rules();
            if (!rules.length || env.busy()) {
                return;
            }
            const p = env.feet();
            if (!p) {
                return;
            }
            const at = placedNow();
            if (at && !near(p, at)) {
                walkedfrom = at;
            }
            if (steppedout) {
                // Stepped out of a zone but still in it, with its rule still in force: the step back was dropped (the
                // owner went through airport security by walking straight back in during the step back's fade,
                // 2026-12-15). Again, with no new strike: it is the same walk-in.
                const zone = env.zone(steppedout.zone);
                if (!zone || !env.inside(zone, p) || !forceOf(steppedout)) {
                    steppedout = null;
                } else if (outside) {
                    stepOut(steppedout, zone);
                    return;
                }
            }
            const inany = zonesInForce(rules).some((id) => {
                const zone = env.zone(id);
                return zone && env.inside(zone, p);
            });
            if (!inany) {
                outside = p.slice(0, 3);
            }
        },

        /**
         * The visitor walked into a zone: a strike for the first rule of that zone in force (a rule not in force yet, or
         * cleared, takes nothing).
         *
         * @param {string} zoneid The zone.
         * @returns {boolean} true when a rule took it (the walk-in is not a visit)
         */
        entered(zoneid) {
            const rule = env.rules().find((r) => r.zone === zoneid && forceOf(r));
            if (!rule) {
                return false;
            }
            const at = placedNow();
            const p0 = env.feet();
            const zone = env.zone(rule.zone);
            if (at && p0 && near(p0, at) && zone && env.inside(zone, at)) {
                // The room put them here, in the zone: no strike, no warning, no step back (still not a visit of the
                // zone). A place outside it excuses nothing: walking in from there is their own walk. A step back is a
                // teleport and marks where the room put them (viewer.js), so before, walking straight in again from
                // it was let through (2026-12-15: stopped the first time, let through the second).
                return true;
            }
            const now = env.now();
            if (now - (last.get(rule.id) || -Infinity) < DEBOUNCE_MS) {
                // The same step on the line: no new strike, but the visitor still goes back.
                if (zone && outside) {
                    stepOut(rule, zone);
                }
                return true;
            }
            last.set(rule.id, now);
            const strike = nextStrike(rule, statusOf(rule));
            env.record('entered', rule.id);
            if (strike.reset) {
                // The reset lands them elsewhere; if its landing was dropped too (a headset jump's fade still running),
                // they are stepped out of the zone like any step back that did not happen.
                steppedout = rule;
                env.record('reset', rule.id);
                env.reset(rule);
                return true;
            }
            const p = env.feet() || [0, 0, 0];
            env.warn(rule, strike.warning, nearestEnforcer(rule, env.placeOf || (() => null), p));
            if (zone && outside) {
                stepOut(rule, zone);
            }
            return true;
        },

        /**
         * The visitor moved themselves (a pointer teleport, a clicked floor, following someone): where the room last
         * put them no longer excuses a zone, however near they still are to it.
         */
        moved() {
            const at = typeof env.placed === 'function' ? env.placed() : null;
            if (Array.isArray(at)) {
                walkedfrom = at;
            }
        },

        /**
         * Whether a place lies in the zone of a rule in force that the visitor does not stand in now: nothing is said or
         * recorded. Whoever carries them asks this, and lets them down before it (tourride.js).
         *
         * @param {number[]} position [x, y, z]
         * @returns {boolean}
         */
        closes: (position) => !!ruleAt(position),

        /**
         * Whether a seat, a pole or a teleport pad may set the visitor down at a place: refused (true) when the place
         * lies in the zone of a rule in force that the visitor does not stand in now. The rule's warning for their
         * strikes so far is said (the last one once they are used up), by its nearest enforcer or as a notice; no
         * strike is recorded and nobody is moved.
         *
         * @param {number[]} position Where the visitor would be set down [x, y, z].
         * @returns {boolean} true when refused
         */
        refuses(position) {
            if (!Array.isArray(position) || position.length < 3) {
                return false;
            }
            const p = env.feet();
            const rule = ruleAt(position);
            if (!rule) {
                return false;
            }
            const strike = nextStrike(rule, statusOf(rule));
            const words = strike.warning || rule.warnings[rule.warnings.length - 1] || '';
            env.warn(rule, words, nearestEnforcer(rule, env.placeOf || (() => null), p || position));
            return true;
        },

        /**
         * A rule's status now.
         *
         * @param {string} ruleid The rule.
         * @returns {Object|null} ruleStatus(), or null for a rule this room has not
         */
        status(ruleid) {
            const rule = env.rules().find((r) => r.id === ruleid);
            return rule ? statusOf(rule) : null;
        },

        /**
         * Whether a rule is in force now (its tape shows; walking in is a strike).
         *
         * @param {string} ruleid The rule.
         * @returns {boolean} false for a rule this room has not
         */
        inForce(ruleid) {
            const rule = env.rules().find((r) => r.id === ruleid);
            return rule ? forceOf(rule) : false;
        },
    };
};
