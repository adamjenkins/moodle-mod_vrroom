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
 * Tools in the hand, lanes and canvases, for the viewer: the modules that do them come only into an activity that has such things
 * (toolrules.js); in every other one each call here does nothing.
 *
 * @module     vrroomruntime_builtin/handwork
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';
import {getStrings} from 'core/str';
import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {canvasSpec, darkOf, hasCanvas, hasDarkness, hasTools, lanesOf, lightTools} from 'vrroomruntime_builtin/toolrules';
import {plainText} from 'vrroomruntime_builtin/util';

/** The words that are said, or stand on a button. */
const WORDS = {taken: 'tooltaken', put: 'toolput', putdown: 'toolputdown', start: 'lanestart', pass: 'lanepass', open: 'canvasopen',
    kept: 'canvaskept', sure: 'canvasclearsure', full: 'canvasfull', failed: 'canvasfailed'};

/** @var {number} The longest side of a painting in the room, in pixels: on a computer, and on a phone or in a headset. */
const PIXELS = [2048, 1408];

/** @var {number} So near (m) to a canvas its button is there. */
const NEAR = 4;

/**
 * A module that is not in the first download.
 *
 * @param {string} name
 * @returns {Promise}
 */
const fetched = (name) => new Promise((resolve, reject) => {
    window.require([`vrroomruntime_builtin/${name}`], resolve, reject);
});

const call = (methodname, args) => Promise.resolve(Ajax.call([{methodname: methodname, args: args}])[0]);

/**
 * The canvases of an activity and what is painted on them; the room, the close-up and the list view share them.
 *
 * @param {Object} env {root, graph, scenes, attemptid (0: nothing is kept), small, events(), record(event, scene), locked,
 *     showLocked, said(text), fileUrl(item) → address}
 * @returns {Object} {ready() → Promise, of(scene, item) → createStudio() (once it is ready), open(scene, item) → Promise, isOpen(),
 *     flush(), close(), words}
 */
export const createPaintings = (env) => {
    const reload = (studio) => studio.load().catch((error) => Log.debug(error));
    const asked = askedBy(env.graph, env.scenes);
    const studios = new Map();
    const words = Object.fromEntries(Object.keys(WORDS).map((key) => [key, '']));
    let store = null;
    let starting = null;
    let flat = null;
    let opening = false;

    const ready = () => {
        starting = starting || Promise.all([fetched('canvasstore-lazy'), getStrings(Object.values(WORDS).map((key) => ({key: key,
            component: 'vrroomruntime_builtin'})))]).then(([module, texts]) => {
            Object.keys(WORDS).forEach((key, i) => {
                words[key] = texts[i];
            });
            store = module;
            return module;
        });
        return starting;
    };

    const of = (sceneid, item) => {
        const key = JSON.stringify([sceneid, item.id]);
        if (studios.has(key)) {
            return studios.get(key);
        }
        const spec = canvasSpec(item);
        spec.name = plainText(spec.name);
        spec.picture = item.file ? env.fileUrl(item) || '' : '';
        const where = {attemptid: env.attemptid, sceneid: sceneid, canvasid: spec.id};
        let failed = false;
        const studio = store.createStudio(spec, {
            most: PIXELS[env.small ? 1 : 0],
            open: env.attemptid ? () => call('mod_vrroom_open_painting', where).then((answer) => {
                studio.id = answer.paintingid;
                return answer;
            }) : null,
            keep: (from, strokes, finished) => call('mod_vrroom_save_painting', {...where, from: from, strokes: strokes,
                finished: finished}).then((answer) => {
                studio.id = answer.paintingid;
                failed = false;
                return answer;
            }),
            has: (ending) => env.events().some((event) => event.verb === 'interacted' && event.id === `${spec.id}-${ending}`),
            tell: (ending) => {
                const event = `${spec.id}-${ending}`;
                if (asked(event) && env.record(event, sceneid) === 'locked') {
                    env.showLocked(event);
                }
            },
            full: () => env.said(words.full),
            failed: () => {
                // (Said once, not with every try.)
                if (!failed) {
                    failed = true;
                    env.said(words.failed);
                }
            },
        });
        studios.set(key, studio);
        studio.load().catch((error) => {
            Log.debug(error);
            env.said(words.failed);
        });
        return studio;
    };

    // The page is left, or goes behind another: what is painted is kept first.
    const onHidden = () => document.visibilityState === 'hidden' && studios.forEach((studio) => studio.flush());
    document.addEventListener('visibilitychange', onHidden);

    return {
        ready: ready,
        of: of,
        words: words,
        open(sceneid, item) {
            if (flat || opening) {
                return Promise.resolve();
            }
            opening = true;
            // Whose it is, once all of it is kept.
            const about = async(studio) => {
                await studio.flush();
                return studio.id ? call('mod_vrroom_get_painting', {paintingid: studio.id}) : {title: studio.spec.name, by: ''};
            };
            return Promise.all([fetched('canvasflat-lazy'), ready()]).then(([module]) => {
                const studio = of(sceneid, item);
                // (What was there before must be on it before one paints: it is under way, or is tried again.)
                reload(studio);
                return module.openFlat(env.root, studio, {
                    about: () => about(studio),
                    said: env.said,
                    closed: () => {
                        flat = null;
                    },
                });
            }).then((opened) => {
                opening = false;
                flat = opened;
                return undefined;
            }).catch((error) => {
                opening = false;
                throw error;
            });
        },
        isOpen: () => !!flat || opening,
        flush: () => studios.forEach((studio) => studio.flush()),
        close() {
            document.removeEventListener('visibilitychange', onHidden);
            if (flat) {
                flat.close();
            }
            studios.forEach((studio) => studio.flush());
        },
    };
};

/**
 * What darkness and torches take, fetched before the first room is shown: a dark one is never seen light first.
 *
 * @param {Object[]} scenes
 * @param {Object} graph
 * @returns {Promise<Object[]|null>} null: nothing here is dark or lights, and nothing is fetched
 */
export const fetchNight = (scenes, graph) => (hasDarkness(scenes, graph)
    ? Promise.all([fetched('darkness-lazy'), fetched('torches-lazy')]).catch((error) => {
        Log.debug(error);
        return null;
    }) : Promise.resolve(null));

/**
 * How dark a room is and the torches in it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {graph, scenes, renderer, scene (THREE.Scene), camera, view(), stage, headset(), reduced(), walls(), root(),
 *     objectOf(id), dark() → what the rules have made of it (session's dark), company(), held(peerid)}
 * @param {Object[]|null} modules fetchNight()
 * @returns {Object|null}
 */
export const createNight = (THREE, env, modules) => {
    if (!modules) {
        return null;
    }
    let doc = null;
    const [dark, lamps] = modules;
    const night = dark.createDarkness(THREE, {...env, eyes: (into) => env.camera.getWorldPosition(into),
        shade: env.scenes.some((scene) => lightTools(scene).some((tool) => tool.shadows))});
    const torches = lamps.createTorches(THREE, {...env, doc: () => doc, dark: () => night.level()});
    const levelNow = () => {
        const set = env.dark();
        const id = String(doc.id);
        return Object.hasOwn(set, id) ? set[id] : set[''] ?? darkOf(doc);
    };
    return {
        torches: torches,
        level: () => night.level(),
        enter(room) {
            doc = room;
            const glows = doc.dark && Array.isArray(doc.dark.glows) ? doc.dark.glows.map(String) : [];
            night.enter(env.root(), glows, levelNow());
            torches.enter();
        },
        // The rules have run.
        follow: (seconds) => night.turn(levelNow(), env.reduced() ? Math.min(seconds, 0.5) : seconds),
        update: (dt) => night.update(dt, torches.lamps()),
        dispose() {
            night.dispose();
            torches.dispose();
        },
    };
};

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env What handtools-lazy.js, wordlanes-lazy.js and canvasroom-lazy.js ask for, with attemptid, small,
 *     fileUrl(item), stage (the activity's root), use(id) (as a click on a thing does)
 * @returns {Object}
 */
export const createHandwork = (THREE, env) => {
    const scenes = env.scenes.filter(Boolean);
    const words = {};
    const asked = askedBy(env.graph, env.scenes);
    const eyes = new THREE.Vector3();
    const paintings = scenes.some(hasCanvas) ? createPaintings({...env, root: env.stage}) : null;
    let tools = null;
    let lanes = null;
    let canvases = null;
    let doc = null;
    let stopped = false;
    let starting = null;
    // The hand whose trigger is being answered.
    let byhand = '';

    const load = () => {
        const withtools = scenes.some(hasTools);
        return Promise.all([
            getStrings(Object.values(WORDS).map((key) => ({key: key, component: 'vrroomruntime_builtin'}))),
            withtools ? fetched('handtools-lazy') : null,
            withtools && scenes.some((scene) => lanesOf(scene).length) ? fetched('wordlanes-lazy') : null,
            paintings ? fetched('canvasroom-lazy') : null,
            paintings ? paintings.ready() : null,
        ]).then(([texts, toolmodule, lanemodule, canvasmodule]) => {
            if (stopped) {
                return undefined;
            }
            Object.keys(WORDS).forEach((key, i) => {
                words[key] = texts[i];
            });
            if (toolmodule) {
                tools = toolmodule.createHandTools(THREE, {...env, words: words, torches: env.night ? env.night.torches : null,
                    elsewhere: () => (lanes ? lanes.targets() : []),
                    other: (side) => !!canvases && canvases.inHand(side)});
            }
            if (lanemodule) {
                lanes = lanemodule.createWordLanes(THREE, {...env, words: words,
                    eyes: (into) => env.camera.getWorldPosition(into),
                    tell: (event) => {
                        if (asked(event) && env.record(event, String(doc.id)) === 'locked') {
                            env.showLocked(event);
                        }
                    },
                    done: (event) => env.events().some((one) => one.verb === 'interacted' && one.id === event),
                    alone: () => tools.alone(), fits: (thing) => tools.fits(thing), equip: () => tools.equip()});
            }
            if (canvasmodule) {
                canvases = canvasmodule.createCanvasRoom(THREE, {...env, words: words,
                    studioOf: (item) => paintings.of(String(doc.id), item),
                    hasTool: (side) => !!tools && tools.holds(side),
                    open: (id) => env.use(id)});
            }
            if (doc) {
                enterAll();
            }
            return undefined;
        }).catch((error) => {
            Log.debug(error);
        });
    };
    const all = () => [tools, lanes, canvases].filter(Boolean);
    const enterAll = () => all().forEach((part) => part.enter(doc));

    const strike = (target) => {
        const spec = tools.view();
        const strikers = tools.strikers();
        const tool = strikers.find((one) => spec && one.id === spec.id) || strikers[0];
        return !!tool && tools.swing(tool.id, target);
    };

    const api = {
        /**
         * A room is entered.
         *
         * @param {Object} room
         */
        enter(room) {
            doc = room;
            if (!starting && (hasTools(room) || hasCanvas(room))) {
                starting = load();
            } else {
                enterAll();
            }
        },

        update: (dt) => {
            byhand = '';
            // (The lanes first: what came nearer is struck where it is now.)
            if (lanes) {
                lanes.update(dt);
            }
            if (tools) {
                tools.update(dt);
            }
            if (canvases) {
                canvases.update(dt);
            }
        },

        /**
         * A thing is used: with a click, Enter, or the trigger of a headset.
         *
         * @param {Object} item
         * @returns {boolean} Whether that was all.
         */
        activate(item) {
            if (item.kind === 'canvas') {
                if (paintings && !env.headset()) {
                    api.openCanvas(item.id);
                }
                return false;
            }
            return !!tools && tools.click(String(item.id), byhand);
        },

        // The close-up of a canvas.
        openCanvas(id) {
            const item = (doc.interactables || []).find((one) => String(one.id) === String(id));
            if (item) {
                paintings.open(String(doc.id), item).catch((error) => Log.debug(error));
            }
        },

        // Returns Whether a thing is in a hand as a tool.
        isHeld: (id) => !!tools && tools.isHeld(String(id)),

        /** @returns {boolean} Whether the close-up of a canvas is open. */
        isOpen: () => !!paintings && paintings.isOpen(),

        /** What a ray of a headset may meet besides the room's own things. @returns {Object[]} */
        objects: () => (lanes ? lanes.objects() : []).concat(canvases ? canvases.objects() : []),

        /**
         * A click, before the things of the room.
         *
         * @param {Object} ndc
         * @param {Function} met (objects) → {object, distance} that the click meets first among these and the room, or null
         * @returns {boolean}
         */
        click(ndc, met) {
            if (canvases && canvases.click(ndc)) {
                return true;
            }
            const object = lanes ? met(lanes.objects()) : null;
            const found = object ? lanes.targetOf(object) : null;
            if (!found) {
                return false;
            }
            if (found.start) {
                found.target.strike();
            } else if (lanes.near(found.target)) {
                strike(found.target);
            }
            return true;
        },

        /**
         * A trigger of a headset.
         *
         * @param {Object|null} object What its ray met.
         * @param {Object} controller
         * @returns {boolean}
         */
        select(object, controller) {
            const pose = env.pose();
            byhand = ((pose ? pose.hands : []).find((hand) => hand.holds === controller) || {side: ''}).side;
            if (canvases && canvases.select(object, controller)) {
                return true;
            }
            const found = lanes && object ? lanes.targetOf(object) : null;
            if (found && found.start) {
                found.target.strike();
            }
            return !!found;
        },

        /**
         * A hand of a headset closes.
         *
         * @param {string} holder xr0 or xr1
         * @param {string} side
         * @param {Object} controller
         * @param {string|null} id The thing of the room its ray meets.
         * @param {boolean} free Whether that is nothing a hand can take.
         * @returns {boolean} Whether that was all.
         */
        squeeze(holder, side, controller, id, free) {
            if (canvases && canvases.squeeze(side, controller, free)) {
                return true;
            }
            const near = tools && !tools.holds(side) ? tools.nearest(controller) : null;
            return !!tools && ((near !== null && tools.squeeze(holder, side, near))
                || (id !== null && tools.squeeze(holder, side, id)) || (free && tools.squeeze(holder, side, null)));
        },

        canSlide: (ndc) => !!canvases && canvases.canSlide(ndc),
        slideStart: (ndc) => canvases.slideStart(ndc),
        slideTo: (ndc) => canvases.slideTo(ndc),
        slideEnd: () => canvases.slideEnd(),
        sliding: () => !!canvases && canvases.sliding(),

        /**
         * The buttons.
         *
         * @returns {Object[]} As actionbar.js show() has them.
         */
        shown() {
            const groups = [];
            if (lanes) {
                if (lanes.on() && !env.headset()) {
                    groups.push({kind: 'strike', id: '', name: '', choices: tools.strikers().concat([{id: '', name: words.pass}])});
                    return groups;
                }
                groups.push(...lanes.shown());
            }
            if (tools) {
                groups.push(...tools.shown());
            }
            if (canvases && !env.headset()) {
                env.camera.getWorldPosition(eyes);
                (doc.interactables || []).filter((item) => item.kind === 'canvas' && !env.hidden(item.id)
                    && env.objectOf(item.id) && env.objectOf(item.id).position.distanceTo(env.root().worldToLocal(eyes.clone()))
                        < NEAR + Number(item.width || 0)).forEach((item) => groups.push({kind: 'canvas', id: String(item.id),
                    name: '', choices: [{id: 'open', name: words.open.replace('{$a}', plainText(item.name || ''))}]}));
            }
            return groups;
        },

        /**
         * A button.
         *
         * @param {string} kind tool, lane, strike or canvas
         * @param {string} id
         * @param {string} choice
         */
        choose(kind, id, choice) {
            if (kind === 'tool') {
                tools.choose(choice);
            } else if (kind === 'lane') {
                lanes.start(id);
            } else if (kind === 'canvas') {
                env.use(id);
            } else if (choice === '') {
                lanes.pass();
            } else {
                const target = lanes.next();
                if (target) {
                    tools.swing(choice, target);
                }
            }
        },

        // Where the light of a torch comes out, and a point further along it, in the model's own metres.
        endsOf: (spec) => (tools ? tools.endsOf(spec) : null),

        forget: () => [tools, lanes].filter(Boolean).forEach((part) => part.forget()),
        reset: () => [tools, canvases].filter(Boolean).forEach((part) => part.reset()),

        dispose() {
            stopped = true;
            all().forEach((part) => part.dispose());
            if (paintings) {
                paintings.close();
            }
        },
    };
    return api;
};
