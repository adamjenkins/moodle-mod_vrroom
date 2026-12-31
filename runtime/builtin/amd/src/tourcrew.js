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
 * The guide of a tour for a whole live room, in the browser that drives it: it walks for everyone, by the group's rules
 * (tourgroup.js). Each visitor's own part (their line, their ride, their finish) is tour.js, in their own browser.
 *
 * @module     vrroomruntime_builtin/tourcrew
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createGroup, lineOfStep} from 'vrroomruntime_builtin/tourgroup';
import {createTourWalk, stopLines} from 'vrroomruntime_builtin/tourwalk';

/** Longest (ms) the guide waits on one way for a group that comes on foot; and how fast such a group walks (m/s). */
const WAITS = 20000;
const ON_FOOT = 1.3;

/**
 * The guide's half.
 *
 * @param {Object} env {guide(id) → its walker (characters.js guideOf()) or null, tour(id, way) → {data, tour (tourOf())} or
 *     null, people() → [{id, teacher, feet}], reading(line) → ms, showing (tourride.js createShowing()) or null}
 * @returns {Object} {asked(id, who, word), takeOver(shared, home) → boolean, update(dt, ms), shared() → {id, state, starter} or
 *     null, saw(run) (the number of a run seen in the room), drop(), leave()}
 */
export const createTourCrew = (env) => {
    // A walk (tourwalk.js) with {id, group, waited (ms)}.
    let crew = null;
    let ms = 0;
    // The number of the last run in this room, whoever drove it: the next one is told from it by another.
    let runs = 0;
    const walker = createTourWalk({showing: env.showing, changed: () => null});

    const begin = (id, from, way) => {
        const found = env.tour(id, way);
        const guide = found ? env.guide(id) : null;
        if (!guide) {
            return false;
        }
        crew = {id: id, data: found.data, tour: found.tour, guide: guide,
            group: createGroup(found.tour.stops.length, from, runs, way),
            waited: 0};
        return true;
    };

    /**
     * Do what the group says happens now.
     *
     * @param {string} did tourgroup.js ask() or tick().
     */
    const act = (did) => {
        if (did === 'go') {
            walker.setOut(crew, crew.group.state().stop);
            crew.waited = 0;
        } else if (did === 'end') {
            crew.guide.goHome();
            crew = null;
        }
    };

    /**
     * Those who come on foot, as the guide sees them: the one furthest behind, waited for at most WAITS on one way.
     *
     * @param {Object[]} people
     * @param {number} passed ms
     * @returns {Object} As tourwalk.js go() sees.
     */
    const behind = (people, passed) => {
        const riders = crew.group.riders(people);
        const at = crew.guide.at();
        const gap = Math.max(0, ...people.filter((one) => riders.includes(one.id) && one.feet)
            .map((one) => Math.hypot(one.feet[0] - at[0], one.feet[2] - at[2], (one.feet[1] - at[1]) * 3)));
        crew.waited += crew.waits ? passed : 0;
        return {gap: crew.waited > WAITS ? 0 : gap, pace: ON_FOOT, ahead: false};
    };

    /**
     * Whom the guide turns to while it stands: the middle of the group.
     *
     * @param {Object[]} people
     * @returns {number[]|null}
     */
    const middle = (people) => {
        const riders = crew.group.riders(people);
        const feet = people.filter((one) => riders.includes(one.id) && one.feet).map((one) => one.feet);
        return feet.length ? [0, 1, 2].map((axis) => feet.reduce((sum, p) => sum + p[axis], 0) / feet.length) : null;
    };

    return {
        asked(id, who, word) {
            const people = env.people();
            const [, way] = /^start(?:-([1-9]))?$/.exec(String(word)) || [null, null];
            const starts = way !== null;
            if (starts && !crew && begin(id, null, Number(way || 0))) {
                if (crew.group.ask(who, word, people) !== 'go') {
                    crew = null;
                    return;
                }
                runs = crew.group.state().run;
                crew.guide.start(null, true);
                walker.prepare(crew, 0);
                act('go');
            } else if (crew && crew.id === id && !starts) {
                act(crew.group.ask(who, word, people));
            }
        },

        /**
         * Go on with the tour another browser walked until now.
         *
         * @param {Object} shared {id, state, starter}
         * @param {Object|null} home The guide's post {at, facing}, when it is away from it.
         * @returns {boolean}
         */
        takeOver(shared, home) {
            if (!begin(shared.id, shared, shared.state.way || 0)) {
                return false;
            }
            crew.guide.start(home, true);
            walker.prepare(crew, shared.state.stop);
            walker.setOut(crew, shared.state.stop);
            return true;
        },

        update(dt, now) {
            const passed = ms ? Math.max(0, now - ms) : 0;
            ms = now;
            if (!crew) {
                return;
            }
            if (!crew.guide.here()) {
                crew = null;
                return;
            }
            if (env.showing) {
                env.showing.tick(dt);
            }
            const people = env.people();
            const state = crew.group.state();
            let arrived = true;
            if (state.paused) {
                crew.guide.rest(dt);
            } else if (state.step === 'go') {
                arrived = walker.go(crew, dt, crew.tour.along === 'own' ? () => behind(people, passed) : null);
            } else {
                crew.guide.stand(dt, middle(people));
            }
            const {lines} = crew.data.dialogue;
            const says = stopLines(lines, crew.tour, state.stop);
            const all = lines[says[0]].replies || [];
            act(crew.group.tick({ms: now, people: people, arrived: arrived,
                reading: env.reading(lines[says[Math.min(lineOfStep(state.step), says.length - 1)]]),
                question: !!all[0] && !!all[0].when, more: says.length - 1, choice: all.length > 1, busy: false}));
        },

        shared: () => (crew ? {id: crew.id, state: crew.group.state(), starter: crew.group.starter(), stuck: !!crew.stuck} : null),

        saw(run) {
            runs = run;
        },

        /** The live room was left with the guide on her way: she goes home on this page. */
        leave() {
            if (crew) {
                crew.guide.goHome();
                crew = null;
            }
        },

        /** Another browser drives now. */
        drop() {
            crew = null;
        },
    };
};
