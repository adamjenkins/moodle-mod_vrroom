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
 * The lanes of a room (its "lanes", room_tools.php): words and things that come towards the visitor and are struck with the tool
 * they are for, in rounds. What comes next and what counts is toolrules.js; here is how it looks.
 *
 * They come at the height of the visitor's own chest, stop an arm's length before them and sink away: nothing reaches the face.
 * With less movement one at a time stands within reach until it is answered.
 *
 * @module     vrroomruntime_builtin/wordlanes-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createLaneRun, judge, lanesOf, laneEvents} from 'vrroomruntime_builtin/toolrules';

const DEG = Math.PI / 180;

/** @var {number} Where they stop, before the visitor (m). */
const STOP = 0.55;

/** @var {number} How far below the eyes (m), and no lower than so high over the floor. */
const BELOW = 0.35;
const LOWEST = 0.6;

/** @var {number} So near to where they stop (m) a click or a key strikes them. */
const REACH = 3;

/** @var {number} How long (s) they take to sink away. */
const SINK = 0.5;

/** @var {number} With less movement: how far before the visitor they stand (m), and how long (s) at most. */
const STANDS = 0.75;
const WAITS = 15;

/** @var {number} With one hand there is so much more time between two. */
const ONE_HAND = 1.5;

/** @var {number} How long (s) before the first one comes, and between two rounds. */
const PAUSE = 2;

/** @var {number} How high a word's card is (m), and how large a thing. */
const CARD = 0.21;
const THING = 0.3;

/** @var {number} The visitor stands in the lane when they are so near to its place (m). */
const INLANE = 2;

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {root(), objectOf(id), eyes(into) → THREE.Vector3 in the world, reduced(), tell(event), done(event) → whether
 *     it is already recorded, sound(media id), said(text), alone(), fits(thing), equip(), paused(),
 *     words: {start}}
 * @returns {Object}
 */
export const createWordLanes = (THREE, env) => {
    let lanes = [];
    const cards = new Map();
    const eyes = new THREE.Vector3();
    const point = new THREE.Vector3();

    const texture = (canvas) => {
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        return map;
    };

    /**
     * A card with a word on it.
     *
     * @param {string} text
     * @param {boolean} [dark] The board of the lane, not a word.
     * @returns {Object} {geometry, material}
     */
    const cardOf = (text, dark = false) => {
        const key = `${dark}:${text}`;
        if (cards.has(key)) {
            return cards.get(key);
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const font = '600 84px system-ui, sans-serif';
        ctx.font = font;
        canvas.width = Math.min(2048, Math.max(256, Math.ceil(ctx.measureText(text).width) + 120));
        canvas.height = 160;
        ctx.font = font;
        ctx.fillStyle = dark ? '#1d2125' : '#ffffff';
        ctx.beginPath();
        ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 36);
        ctx.fill();
        ctx.lineWidth = 6;
        ctx.strokeStyle = dark ? '#ffffff' : '#1d2125';
        ctx.stroke();
        ctx.fillStyle = dark ? '#ffffff' : '#1d2125';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4, canvas.width - 60);
        const card = {geometry: new THREE.PlaneGeometry(CARD * canvas.width / canvas.height, CARD),
            material: new THREE.MeshBasicMaterial({map: texture(canvas), transparent: true, side: THREE.DoubleSide, fog: false,
                toneMapped: false})};
        cards.set(key, card);
        return card;
    };

    const meshOf = (thing) => {
        if (thing.object) {
            const from = env.objectOf(thing.object);
            if (from) {
                const copy = from.clone(true);
                const holder = new THREE.Group();
                copy.visible = true;
                copy.position.set(0, 0, 0);
                const box = new THREE.Box3().setFromObject(copy);
                const size = box.getSize(new THREE.Vector3());
                const share = THING / Math.max(size.x, size.y, size.z, 0.01);
                copy.scale.multiplyScalar(share);
                copy.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-share);
                copy.traverse((node) => {
                    node.userData = {};
                });
                holder.add(copy);
                return holder;
            }
        }
        const card = cardOf(thing.text || thing.object);
        const mesh = new THREE.Mesh(card.geometry, card.material);
        mesh.name = 'vrroom-lane-card';
        return mesh;
    };

    // The board over the lane: its name before it starts, the count while it goes.
    const board = (lane, text) => {
        if (lane.text === text) {
            return;
        }
        lane.text = text;
        if (lane.board) {
            lane.board.removeFromParent();
        }
        const card = cardOf(text, true);
        lane.board = new THREE.Mesh(card.geometry, card.material);
        lane.board.userData.vrroomLane = lane.spec.id;
        lane.group.add(lane.board);
        lane.start.object = lane.board;
        lane.start.box = null;
        lane.start.contacts.clear();
    };

    const drop = (lane, target) => {
        target.object.removeFromParent();
        target.gone = true;
        lane.coming = lane.coming.filter((one) => one !== target);
    };

    const countOf = (lane) => {
        const {n, of, right, take} = lane.run.now();
        return of > 1 ? `${n}/${of}   ${right}/${take}` : `${right}/${take}`;
    };

    const settle = (lane, how) => {
        const {right, take} = lane.run.now();
        const next = lane.run.answer(how);
        if (next) {
            lane.coming.slice().forEach((target) => drop(lane, target));
            lane.wait = PAUSE;
            env.said(`${lane.spec.name}: ${right + (how === 'hit' || how === 'passed' ? 1 : 0)} / ${take}`);
        }
        board(lane, next === 'done' ? `▶ ${lane.spec.name}` : countOf(lane));
    };

    const start = (lane) => {
        if (lane.run.on() || env.paused()) {
            return;
        }
        env.equip();
        // The lane goes to where the visitor stands in it, and to the height of their own chest.
        env.root().worldToLocal(env.eyes(eyes));
        const [x, y, z] = lane.spec.at;
        const inlane = Math.hypot(eyes.x - x, eyes.z - z) <= INLANE;
        lane.end.set(inlane ? eyes.x : x, Math.max(y + LOWEST, (inlane ? eyes.y : y + 1.5) - BELOW), inlane ? eyes.z : z);
        lane.wait = PAUSE;
        lane.run.start();
        board(lane, countOf(lane));
        env.said(lane.spec.name);
    };

    const setPlace = (lane, target) => {
        const far = target.left + STOP;
        target.object.position.set(lane.end.x + lane.ahead.x * far + lane.right.x * target.aside,
            lane.end.y - (target.sinks / SINK) * 0.5, lane.end.z + lane.ahead.z * far + lane.right.z * target.aside);
        target.object.lookAt(eyes);
    };

    const send = (lane) => {
        const thing = lane.run.send();
        if (!thing) {
            return;
        }
        // Left or right at random: where it comes says nothing about which hand it is for.
        const aside = (Math.random() < 0.5 ? -1 : 1) * lane.spec.apart / 2;
        const target = {thing: thing, object: meshOf(thing), contacts: new Map(), aside: aside, reach: 0.05, gone: false, sinks: 0,
            left: env.reduced() ? STANDS - STOP : lane.spec.from, stood: 0};
        target.strike = (tool, side, alone) => {
            const how = judge(tool, side, thing, alone);
            const sound = how === 'hit' ? lane.spec.sound : lane.spec.wrong;
            if (sound) {
                env.sound(sound);
            }
            drop(lane, target);
            settle(lane, how);
            return how === 'hit';
        };
        lane.coming.push(target);
        lane.group.add(target.object);
        setPlace(lane, target);
    };

    const step = (lane, dt) => {
        const {every, speed} = lane.run.now();
        lane.wait -= dt;
        if (lane.wait <= 0 && !(env.reduced() && lane.coming.length)) {
            send(lane);
            lane.wait = env.reduced() ? 0.6 : every * (env.alone() ? ONE_HAND : 1);
        }
        lane.coming.slice().forEach((target) => {
            if (env.reduced()) {
                target.stood += dt;
            } else {
                target.left = Math.max(0, target.left - speed * dt);
            }
            if (target.left <= 0 || target.stood > WAITS || target.sinks) {
                target.sinks += dt;
            }
            setPlace(lane, target);
            if (target.sinks >= SINK) {
                const how = env.fits(target.thing) ? 'missed' : 'passed';
                drop(lane, target);
                settle(lane, how);
            }
        });
    };

    const clear = () => {
        lanes.forEach((lane) => {
            lane.coming.slice().forEach((target) => drop(lane, target));
            lane.group.removeFromParent();
        });
        lanes = [];
        cards.forEach((card) => {
            card.geometry.dispose();
            card.material.map.dispose();
            card.material.dispose();
        });
        cards.clear();
    };

    // The next one within reach of each lane.
    const nextOf = (lane) => lane.coming.filter((target) => target.left <= REACH && !target.sinks)
        .sort((a, b) => a.left - b.left)[0] || null;

    const api = {
        /**
         * A room is entered.
         *
         * @param {Object} doc
         */
        enter(doc) {
            clear();
            lanes = lanesOf(doc).map((spec) => {
                const lane = {spec: spec, group: new THREE.Group(), coming: [], wait: 0, board: null, text: '',
                    end: new THREE.Vector3(...spec.at), ahead: new THREE.Vector3(-Math.sin(spec.turn * DEG), 0,
                        -Math.cos(spec.turn * DEG)),
                    right: new THREE.Vector3(Math.cos(spec.turn * DEG), 0, -Math.sin(spec.turn * DEG)),
                    run: createLaneRun(spec, {random: Math.random, tell: (ending) => env.tell(`${spec.id}-${ending}`)})};
                // The board is struck, or clicked, to start.
                lane.start = {object: null, contacts: new Map(), reach: 0.05, gone: false, strike: () => {
                    start(lane);
                    return true;
                }};
                env.root().add(lane.group);
                board(lane, `▶ ${spec.name}`);
                lane.end.y += 1.5 - BELOW;
                lane.waits = spec.begins && !laneEvents(spec).some((event) => env.done(event));
                return lane;
            });
        },

        /**
         * Once a picture.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (env.paused()) {
                return;
            }
            env.root().worldToLocal(env.eyes(eyes));
            lanes.forEach((lane) => {
                if (lane.run.on()) {
                    step(lane, Math.min(dt, 0.1));
                } else if (lane.waits) {
                    lane.waits = false;
                    start(lane);
                }
                // Before it starts the board can be reached; then it is over what comes.
                const far = lane.run.on() ? 2.2 : 1.1;
                lane.board.position.copy(lane.end).addScaledVector(lane.ahead, far);
                lane.board.position.y += lane.run.on() ? 0.75 : 0;
                lane.board.lookAt(eyes);
            });
        },

        /** @returns {Object[]} What a tool can strike. */
        targets: () => lanes.flatMap((lane) => (lane.run.on() ? lane.coming : [lane.start])),

        /** @returns {Object[]} The objects a ray may meet. */
        objects: () => api.targets().map((target) => target.object),

        /**
         * What an object belongs to.
         *
         * @param {Object} object
         * @returns {Object|null} {target, start (it is the board of a lane that waits)}
         */
        targetOf(object) {
            for (let node = object; node; node = node.parent) {
                const lane = lanes.find((one) => one.board === node);
                if (lane) {
                    return lane.run.on() ? null : {target: lane.start, start: true};
                }
                const target = lanes.flatMap((one) => one.coming).find((one) => one.object === node);
                if (target) {
                    return {target: target, start: false};
                }
            }
            return null;
        },

        /** @returns {Object|null} What a key strikes now. */
        next: () => lanes.map(nextOf).filter(Boolean).sort((a, b) => a.left - b.left)[0] || null,

        /** The next one is let go by. */
        pass() {
            const target = api.next();
            if (target) {
                target.sinks = 0.001;
            }
        },

        // Returns Whether one is within reach of a click.
        near: (target) => target.left <= REACH,

        /** @returns {boolean} Whether a lane is on. */
        on: () => lanes.some((lane) => lane.run.on()),

        /** @returns {Object[]} As actionbar.js show() has them: a lane that waits is started by its button. */
        shown: () => lanes.filter((lane) => !lane.run.on() && lane.board.getWorldPosition(point)
            .distanceTo(env.eyes(new THREE.Vector3())) < 6).map((lane) => ({kind: 'lane', id: lane.spec.id, name: '',
            choices: [{id: 'start', name: env.words.start.replace('{$a}', lane.spec.name)}]})),

        /**
         * Start a lane.
         *
         * @param {string} id
         */
        start(id) {
            const lane = lanes.find((one) => one.spec.id === id);
            if (lane) {
                start(lane);
            }
        },

        /** The room has started again. */
        forget() {
            lanes.forEach((lane) => {
                lane.coming.slice().forEach((target) => drop(lane, target));
                lane.run.stop();
                lane.waits = lane.spec.begins;
                board(lane, `▶ ${lane.spec.name}`);
            });
        },

        dispose: clear,
    };
    return api;
};
