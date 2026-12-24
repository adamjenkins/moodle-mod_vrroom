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
 * Plays a cut scene (cutscene.js) in node, frame by frame, in a stand-in of the airport (its own cameras, doors, landing
 * and guard posts from environments/builtin/environments.json; walls and a pillar for what blocks a camera's view), and
 * records each frame: the visitor's feet and facing, each guard's place and facing, the camera's position and where it
 * looks, and what happened (doors, poses, the line, the end). Used by cutscene_replay.test.mjs, and run directly
 * (`node --import ./tests/js/support/amd-names.mjs tests/js/support/cutscene-trace.mjs write`) to write the golden
 * trace tests/fixtures/cutscene/airport-thrown-out.json from the code as it is.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {readFileSync, writeFileSync} from 'node:fs';

const ROOT = new URL('../../../', import.meta.url);

/** @var {number} Milliseconds between recorded frames. */
export const STEP = 40;

/** @var {string} Where the golden trace is. */
export const GOLDEN = new URL('tests/fixtures/cutscene/airport-thrown-out.json', ROOT);

const round = (v) => Math.round(v * 1e5) / 1e5 + 0;
const r3 = (p) => p.slice(0, 3).map(round);

/** A just-enough three.js: a camera that remembers where it is and what it looks at; quaternions from a yaw. */
const THREE = {
    PerspectiveCamera: class {
        constructor(fov, aspect, near, far) {
            Object.assign(this, {fov, aspect, near, far});
            const position = [0, 0, 0];
            this.position = {set: (x, y, z) => position.splice(0, 3, x, y, z), get: () => position};
            this.looking = null;
        }

        updateProjectionMatrix() {
            return undefined;
        }

        lookAt(x, y, z) {
            this.looking = [x, y, z];
        }

        updateMatrixWorld() {
            return undefined;
        }
    },
    Euler: class {
        constructor(x, y, z) {
            Object.assign(this, {x, y, z});
        }
    },
    Quaternion: class {
        setFromEuler(e) {
            // A rotation about y only (cutscene.js poses the visitor upright).
            Object.assign(this, {x: 0, y: Math.sin(e.y / 2), z: 0, w: Math.cos(e.y / 2)});
            return this;
        }
    },
};

/**
 * Whether a straight line between two points meets a wall or the pillar of the stand-in room: the front wall (z 11.95,
 * the doorway open for |x| < 0.9 up to 2.4 m), the security wall (z 2.2, open for 1.4 < x < 5) and a pillar at
 * (1.8, 6.0), r 0.3.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean}
 */
const blocked = (a, b) => {
    const wall = (z, open) => {
        if ((a[2] - z) * (b[2] - z) >= 0) {
            return false;
        }
        const k = (z - a[2]) / (b[2] - a[2]);
        const x = a[0] + (b[0] - a[0]) * k;
        const y = a[1] + (b[1] - a[1]) * k;
        return !open(x, y);
    };
    const pillar = () => {
        const [px, pz, radius] = [1.8, 6.0, 0.3];
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        const length2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / length2));
        return Math.hypot(a[0] + dx * u - px, a[2] + dz * u - pz) < radius;
    };
    return wall(11.95, (x, y) => Math.abs(x) < 0.9 && y < 2.4) || wall(2.2, (x) => x > 1.4 && x < 5) || pillar();
};

/**
 * The scenarios: the airport as built (its own shots, walls), the same with the check-in camera set, and a room with
 * only the two named cameras and nothing that blocks (named shots, a stumble without its own travel).
 */
export const SCENARIOS = Object.freeze({
    airport: {set: '', blocking: true, travel: true},
    checkin: {set: 'checkin', blocking: true, travel: false},
    plain: {set: '', blocking: false, travel: false, cameras: ['hall_security', 'doors_outside']},
});

/**
 * Play the scene in one scenario and record its frames.
 *
 * @param {Function} createCutScene cutscene.js createCutScene
 * @param {string} name A SCENARIOS key.
 * @param {string} scenename The cut scene's name in the registry.
 * @param {Object} eyes The eye height (m) of guards that are figures, by id: {guard1: 3.2}.
 * @returns {Promise<Object>} {frames: [{t, self, guards, camera, look, events}], end: t}
 */
export const trace = async(createCutScene, name, scenename = 'airport-thrown-out', eyes = {}) => {
    const scenario = SCENARIOS[name];
    const room = JSON.parse(readFileSync(new URL('environments/builtin/environments.json', ROOT))).rooms.airport;
    const cameras = room.cameras.filter((c) => !scenario.cameras || scenario.cameras.includes(c.name));
    const places = {cameras: cameras, doors: room.doors};
    const nodes = {'door:front-left': [-0.75, 1.2, 11.95], 'door:front-right': [0.75, 1.2, 11.95]};
    const homes = {guard1: room.spots[0].position, guard2: [4.9, 0, 4.8]};
    let events = [];
    const log = (...e) => events.push(e.map((v) => (Array.isArray(v) ? r3(v) : (typeof v === 'number' ? round(v) : v))));
    let self = null;
    const guards = {};
    const avatar = (id) => ({
        id: id,
        ...(eyes[id] ? {eyes: eyes[id]} : {}),
        act: (what, opts = {}) => {
            log('act', id, what, opts.side || '', opts.by ? opts.by.map((a) => (a ? a.id : null)).join('+') : '');
            return id === 'self' && what === 'stumble' && scenario.travel ? 1 : 0;
        },
        actTravel: () => round(Math.min(1.1, (now - started - 5600) / 800)),
        setGround: () => undefined,
        setPose: (pose) => {
            const q = pose.h;
            self = [q[0], q[1], q[2], 2 * Math.atan2(q[4], q[6]) * 180 / Math.PI];
        },
        update: () => undefined,
    });
    const guardavatars = {guard1: avatar('guard1'), guard2: avatar('guard2')};
    const listeners = {};
    globalThis.window = Object.assign(globalThis.window || {}, {
        addEventListener: (type, fn) => {
            listeners[type] = fn;
        },
        removeEventListener: () => undefined,
    });
    const realnow = Date.now;
    let now = 1_000_000;
    const started = now;
    Date.now = () => now;
    let landed = false;
    try {
        const env = {
            camera: {fov: 70, aspect: 16 / 9, near: 0.05, far: 200},
            canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
            places: () => places,
            isXr: () => false,
            standing: () => ({position: [3.7, 0, 1.8], yaw: 160}),
            spawnAt: (id) => (id === 'forecourt' ? room.spawns[0].position : null),
            nodeAt: (n) => nodes[n] || null,
            door: (clip, how, seconds) => log('door', clip, how, seconds),
            lend: () => Promise.resolve(avatar('self')),
            giveBack: () => log('giveback'),
            characters: {
                script: (id, at, facing) => {
                    guards[id] = [...r3(at), round(((facing % 360) + 360) % 360)];
                },
                release: (id) => log('release', id),
                avatarOf: (id) => guardavatars[id] || null,
                placeOf: (id) => homes[id] || null,
                facingOf: () => 0,
            },
            say: (text, at) => log('say', text, at),
            hush: () => log('hush'),
            finish: (land) => {
                log('finish');
                land();
            },
            log: () => undefined,
        };
        if (scenario.blocking) {
            env.blocked = blocked;
        }
        const scene = createCutScene(THREE, env);
        const rule = {enforcers: ['guard1', 'guard2'], reset: {cutscene: scenename, cameras: scenario.set,
            line: 'I should have gone through security properly.'}};
        if (!scene.can(rule)) {
            throw new Error('the scene cannot play in ' + name);
        }
        const done = scene.play(rule, 'forecourt', () => {
            landed = true;
            log('land');
        });
        await Promise.resolve();
        await Promise.resolve();
        const frames = [];
        for (let t = 0; !landed && t <= 15000; t += STEP) {
            now = started + t;
            events = [];
            scene.update(t);
            const view = scene.camera();
            frames.push({t, self: self ? [...r3(self), round(((self[3] % 360) + 360) % 360)] : null,
                guards: Object.keys(guards).sort().map((id) => [id, ...guards[id]]),
                camera: r3(view.position.get()), look: view.looking ? r3(view.looking) : null, events});
        }
        await done;
        return {frames, end: frames.length ? frames[frames.length - 1].t : null};
    } finally {
        Date.now = realnow;
    }
};

/**
 * Every scenario's trace.
 *
 * @param {Function} createCutScene
 * @returns {Promise<Object>} scenario => trace
 */
export const traceAll = async(createCutScene) => {
    const out = {};
    for (const name of Object.keys(SCENARIOS)) {
        out[name] = await trace(createCutScene, name);
    }
    return out;
};

if (process.argv[2] === 'write') {
    const {createCutScene} = await import('../../../runtime/builtin/amd/src/cutscene.js');
    const all = await traceAll(createCutScene);
    writeFileSync(GOLDEN, JSON.stringify({
        about: 'The airport throw-out (cutscene.js) frame by frame, every ' + STEP + ' ms, as it played on 2026-12-14 before the'
            + ' scene became data: written by tests/js/support/cutscene-trace.mjs, compared by cutscene_replay.test.mjs.',
        scenarios: all,
    }) + '\n');
    Object.entries(all).forEach(([name, t]) => process.stdout.write(`${name}: ${t.frames.length} frames, end ${t.end}\n`));
}
