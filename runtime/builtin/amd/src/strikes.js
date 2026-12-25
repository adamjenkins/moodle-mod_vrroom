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
 * Lightning that strikes: places of a room that draw it (the scene's "strikes"). In a storm a bolt comes down on one of them now
 * and then; a rule can call one, or let a place draw. What is struck glows from its tip down to its foot and fades. The far
 * lightning behind the clouds is vrroomruntime_builtin/storm.
 *
 * For the eyes: one stroke that swells and fades, never two within GAP seconds, nothing over the whole picture; with less
 * movement no bolt at all, only the slow glow. Nobody is struck: no bolt comes down within SAFE metres of anybody.
 *
 * @module     vrroomruntime_builtin/strikes
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The least time between two strikes, in seconds. */
export const GAP = 1.2;

/** @var {number} How far from anybody a bolt stays, in metres. */
export const SAFE = 5;

/** @var {Object} When things happen, in seconds since a strike began: its bright stroke, and when that is at its brightest. */
export const timeOf = {stroke: 0.45, bright: 0.6, dark: 2.8};

/** @var {number} How long after its time a strike that comes by itself may still come (s): the page may have slept. */
const LATE = 4;

/** @var {number} How long the first strike waits for a model that is still loading (s). */
const PATIENT = 20;

/**
 * @var {Object} A bolt near the eyes has finer bends: a straight piece longer than this share of its distance is halved, this
 * often at most, with a middle this far off (a share of its length), and with so many more points in all.
 */
const FINER = {seen: 0.05, halvings: 3, bend: 0.2, points: 150};

/** @var {number[]} The soonest and the latest a place a rule turned to is struck, in seconds. */
const NEXT = [3, 6];

/** @var {number} Seconds a glow takes from tip to foot, and to fade; how bright one that stays is. */
const DOWN = 0.6;
const FADE = 6;
const STAYS = 0.45;

/** @var {number} Seconds the glow takes to rise for somebody who asks for less movement. */
const SLOW = 2.5;

/** @var {number} How far the light on the ground reaches (m), and the speed of sound (m/s). */
const GROUND = 5;
const SOUND = 340;

/**
 * A number from 0 to 1 that is always the same for the same strike.
 *
 * @param {number} n The strike.
 * @param {number} salt What the number is for.
 * @returns {number}
 */
const chance = (n, salt) => {
    const x = Math.sin((n + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * A value from 0 to 1 with a soft start and end.
 *
 * @param {number} v The value.
 * @returns {number}
 */
const soft = (v) => {
    const x = Math.min(1, Math.max(0, v));
    return x * x * (3 - 2 * x);
};

/**
 * What a strike on a place is called where tasks and rules wait for it (as room_strikes::event_id()).
 *
 * @param {string} id The place.
 * @returns {string}
 */
export const strikeEvent = (id) => `${id}-Struck`;

/**
 * How far down a bolt has come and how bright it is.
 *
 * @param {number} t Seconds since the strike began.
 * @returns {Object} {reach: 0 (clouds) to 1 (the place), light: 0 to 1}
 */
export const boltLight = (t) => {
    const {stroke, bright, dark} = timeOf;
    if (t < 0 || t >= dark) {
        return {reach: t < 0 ? 0 : 1, light: 0};
    }
    if (t < stroke) {
        return {reach: 0.999 * t / stroke, light: 0.2 * soft(t / 0.15)};
    }
    if (t < bright) {
        return {reach: 1, light: 0.2 + 0.8 * soft((t - stroke) / (bright - stroke))};
    }
    return {reach: 1, light: Math.exp((bright - t) / 0.5) * soft((dark - t) / 0.8)};
};

/**
 * How far down the glow of what was struck has come and how bright it is.
 *
 * @param {number} t Seconds since the bright stroke.
 * @param {boolean} stays Whether it stays, weaker.
 * @param {boolean} [reduced] Less movement: all of it at once, slowly.
 * @returns {Object} {front: 0 (tip) to 1 (foot), light: 0 to 1}
 */
export const glowLight = (t, stays, reduced = false) => {
    if (t <= 0) {
        return {front: 0, light: 0};
    }
    const rise = reduced ? SLOW : DOWN;
    const up = reduced ? soft(t / SLOW) : Math.min(1, t / 0.12);
    const left = Math.max(0, 1 - Math.max(0, t - rise) / FADE);
    return {front: reduced ? 1 : Math.min(1, t / DOWN), light: up * Math.max(left * left, stays ? STAYS : 0)};
};

/**
 * A bent way from one point to another.
 *
 * @param {number[]} from [x, y, z].
 * @param {number[]} to [x, y, z].
 * @param {number} halvings How often it is halved.
 * @param {number} bend How far a middle may be off, as a share of the way's length.
 * @param {Function} random Gives numbers from 0 to 1.
 * @returns {Array}
 */
const bent = (from, to, halvings, bend, random) => {
    const between = (a, b, most) => (axis) => (a[axis] + b[axis]) / 2 + (random() * 2 - 1) * most * (axis === 1 ? 0.25 : 1);
    let points = [from, to];
    let off = Math.hypot(...to.map((v, i) => v - from[i])) * bend;
    for (let h = 0; h < halvings; h++) {
        const next = [points[0]];
        for (let i = 1; i < points.length; i++) {
            const [a, b] = [points[i - 1], points[i]];
            // Along the height less than across it, so that it goes on down.
            next.push([0, 1, 2].map(between(a, b, off)), b);
        }
        points = next;
        off *= 0.55;
    }
    return points;
};

/**
 * A way with finer bends where it is near somebody's eyes, all of its own points kept. The bends come from the seed and their
 * place alone, so that two people who see the same bolt from different places see the same bends, one more of them than the other.
 *
 * @param {Array} points The way.
 * @param {number[]} eye [x, y, z].
 * @param {Function} random (n) → a number from 0 to 1, the same one for the same n.
 * @param {Object} left {points: how many more there may be}; counted down.
 * @returns {Array}
 */
const finer = (points, eye, random, left) => {
    const next = [points[0]];
    const halve = (a, b, n, depth) => {
        const long = Math.hypot(...b.map((v, i) => v - a[i]));
        const middle = a.map((v, i) => (v + b[i]) / 2);
        const far = Math.hypot(...middle.map((v, i) => v - eye[i]));
        if (depth === FINER.halvings || left.points < 1 || long < far * FINER.seen) {
            next.push(b);
            return;
        }
        left.points--;
        const at = middle.map((v, i) => v + (random(n * 3 + i) * 2 - 1) * long * FINER.bend * (i === 1 ? 0.25 : 1));
        halve(a, at, n * 2, depth + 1);
        halve(at, b, n * 2 + 1, depth + 1);
    };
    for (let i = 1; i < points.length; i++) {
        // (A number of its own for every middle: 1, then 2 and 3, then 4 to 7.)
        halve(points[i - 1], points[i], i * 2 ** FINER.halvings + 1, 0);
    }
    return next;
};

/**
 * The channels of a bolt: the one that strikes, and branches that end in the air.
 *
 * @param {number[]} from Where it leaves the clouds, [x, y, z].
 * @param {number[]} to What it strikes.
 * @param {number} seed The same number gives the same bolt.
 * @param {number[]|null} eye Whose eyes see it: the nearer, the finer its bends.
 * @returns {Object[]} {points, wide: 1 for the main one, less for a branch}; the main one first
 */
export const boltLines = (from, to, seed, eye = null) => {
    let n = 0;
    const random = () => chance(seed, 10 + n++);
    const high = from[1] - to[1];
    const main = bent(from, to, 5, 0.09, random);
    const lines = [{points: main, wide: 1}];
    const branch = (points, wide, least, most) => {
        const start = points[Math.floor((least + (most - least) * random()) * (points.length - 1))];
        const angle = random() * Math.PI * 2;
        // Down and out, ending well above what is struck.
        const down = Math.min(high * (0.12 + 0.2 * random()), (start[1] - to[1]) * 0.7);
        const out = down * (0.6 + 0.9 * random());
        const end = [start[0] + Math.cos(angle) * out, start[1] - down, start[2] + Math.sin(angle) * out];
        const way = bent(start, end, 3, 0.1, random).map(([x, y, z]) => [x, Math.max(y, to[1] + high * 0.03), z]);
        way[0] = start;
        lines.push({points: way, wide: wide});
        return way;
    };
    const many = 6 + Math.floor(random() * 4);
    for (let i = 0; i < many; i++) {
        const way = branch(main, 0.45, 0.08, 0.78);
        if (random() < 0.6) {
            branch(way, 0.25, 0.3, 0.8);
        }
    }
    const left = {points: FINER.points};
    return eye ? lines.map(({points, wide}, i) =>
        ({points: finer(points, eye, (m) => chance(seed, 1000 * (i + 1) + m), left), wide: wide})) : lines;
};

/**
 * When and where lightning strikes.
 *
 * @param {Object} strikes The scene's strikes: {every: [least, most], first, places}.
 * @param {Object} env {now() (seconds; the room's clock when shared), storm() (whether there is one), feet() (where everybody
 *     stands), spotOf(place) ([x, y, z] or null), show(place, {bolt, seed}), record(event id), shared() (a live room with
 *     others: strikes that come by themselves go by the clock), tell(id) (a strike of one's own story, for the others)}
 * @returns {Object} {update(), strike(id), draw(id, on, next), seen(id)}
 */
export const createDirector = (strikes, env) => {
    const [least, most] = strikes.every || [7, 13];
    const middle = (least + most) / 2;
    const places = new Map(strikes.places.map((place) => [place.id, place]));
    const draws = new Map(strikes.places.map((place) => [place.id, place.draws !== false]));
    const shared = () => Boolean(env.shared && env.shared());
    // What a rule or somebody else called: {id, at (not before), own}. And what is to be recorded: {id, at}.
    let called = [];
    let struck = [];
    let last = -Infinity;
    let since = null;
    let done = -1;
    let count = 0;
    // Alone, a visit's strikes are its own: where in the row of numbers it begins.
    let salt = 0;
    const turn = (n) => (shared() ? n : n + salt) % 100000;

    const near = (place) => {
        const spot = env.spotOf(place);
        return Boolean(spot) && env.feet().some((foot) => foot && Math.hypot(foot[0] - spot[0], foot[2] - spot[2]) < SAFE);
    };
    const fire = (place, seed, own) => {
        const now = env.now();
        last = now;
        env.show(place, {bolt: !near(place), seed: seed});
        if (own) {
            struck.push({id: place.id, at: now + timeOf.stroke});
        }
    };
    // Every slot has one strike, somewhere in its first part: so the gaps between them lie within `every`.
    const timeOfSlot = (n) => {
        const late = chance(turn(n), 1) * (most - least) / 2;
        return shared() ? n * middle + late : since + (strikes.first || 6) + n * middle + (n ? late : 0);
    };
    const choose = (n) => {
        const first = strikes.places[0];
        const may = (place) => draws.get(place.id) && env.spotOf(place) && !near(place);
        if (!shared() && n === 0 && may(first)) {
            return first;
        }
        // Each draws its own number: whoever may strike less often needs a better one; the others' do not change with it.
        return strikes.places.map((place, i) => ({place: place, i: i})).filter(({place}) => may(place))
            .map(({place, i}) => ({place: place, score: Math.pow(chance(turn(n), 20 + i), 1 / (place.often || 1))}))
            .reduce((best, one) => (!best || one.score > best.score ? one : best), null)?.place || null;
    };
    const byThemselves = (now) => {
        if (!env.storm()) {
            since = null;
            return;
        }
        if (since === null) {
            since = now;
            done = -1;
            salt = Math.floor(now) % 100000;
        }
        if (!shared() && done < 0) {
            // The first one is not lost to a page that stood still or a model that is still loading: the others go by it.
            const [first, due] = [strikes.places[0], since + (strikes.first || 6)];
            if (now < due || now - last < GAP || (draws.get(first.id) && !env.spotOf(first) && now < due + PATIENT)) {
                return;
            }
            // A little more, or a sum of large numbers may say that it is not its time yet.
            since = now - (strikes.first || 6) - 0.001;
        }
        const start = shared() ? 0 : since + (strikes.first || 6);
        const n = Math.floor((now - start) / middle);
        const at = n >= 0 ? timeOfSlot(n) : Infinity;
        if (n === done || now < at || now - last < GAP) {
            return;
        }
        done = n;
        const place = now - at <= LATE ? choose(n) : null;
        if (place) {
            fire(place, turn(n), true);
        }
    };

    return {
        /** A frame. */
        update: () => {
            const now = env.now();
            const due = struck.filter((one) => now >= one.at);
            struck = struck.filter((one) => now < one.at);
            due.forEach((one) => env.record(strikeEvent(one.id)));
            // One's own story comes before the storm, the storm before what others only show: they cannot hold either up.
            const next = (own) => (now - last >= GAP ? called.find((one) => one.own === own && now >= one.at) : null);
            const strike = (one) => {
                called = called.filter((other) => other !== one);
                fire(places.get(one.id), Math.floor(now) % 100000, one.own);
            };
            const own = next(true);
            if (own) {
                strike(own);
                if (env.tell) {
                    env.tell(own.id);
                }
                return;
            }
            byThemselves(now);
            const told = next(false);
            if (told) {
                strike(told);
            }
        },
        /**
         * A strike now, in any weather.
         *
         * @param {string} id The place.
         */
        strike: (id) => {
            if (places.has(id)) {
                called.push({id: id, at: env.now(), own: true});
            }
        },
        /**
         * Let a place draw strikes, or no longer.
         *
         * @param {string} id The place.
         * @param {boolean} on Whether it does.
         * @param {boolean} next Whether the next one goes there.
         */
        draw: (id, on, next) => {
            if (!places.has(id)) {
                return;
            }
            draws.set(id, on);
            if (on && next) {
                const wait = NEXT[0] + (NEXT[1] - NEXT[0]) * chance(++count, 3 + env.now() % 97);
                called.push({id: id, at: env.now() + wait, own: true});
            }
        },
        /**
         * One that somebody else's story called: seen, and no step of one's own. One at a time for each place.
         *
         * @param {string} id The place.
         */
        seen: (id) => {
            if (places.has(id) && !called.some((one) => one.id === id && !one.own)) {
                called.push({id: id, at: env.now(), own: false});
            }
        },
    };
};

/** @var {string} What all the light here has in common: it is added to what is behind it, fogless. */
const LIGHT = {transparent: true, depthWrite: false, fog: false};

/**
 * What a bolt is drawn with: its core, its halo and how far down it has come.
 *
 * @param {Object} THREE three.js.
 * @returns {Object}
 */
const boltMaterial = (THREE) => {
    return new THREE.ShaderMaterial({
        ...LIGHT, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: {reach: {value: 0}, light: {value: 0}},
        vertexShader: `attribute vec3 along;
attribute vec2 side;
attribute float down;
varying vec2 across;
varying float low;
void main() {
    vec4 at = modelViewMatrix * vec4(position, 1.0);
    vec3 way = (modelViewMatrix * vec4(along, 0.0)).xyz;
    vec3 out1 = cross(way, at.xyz);
    float far = length(at.xyz);
    // Thin, but never thinner than an eye sees; from near thinner still, or it hides its own bends.
    float wide = max(far * 0.009, min(0.8, far * far * 0.0009)) * side.y;
    at.xyz += out1 / max(length(out1), 0.0001) * side.x * wide;
    across = side;
    low = down;
    gl_Position = projectionMatrix * at;
}`,
        fragmentShader: `uniform float reach;
uniform float light;
varying vec2 across;
varying float low;
void main() {
    if (low > reach) {
        discard;
    }
    float off = abs(across.x);
    float core = 1.0 - smoothstep(0.08, 0.26, off);
    float halo = (1.0 - off) * (1.0 - off) * 0.4;
    // While it feels its way down its tip is the brightest of it.
    float tip = reach < 1.0 ? 1.0 + 2.0 * smoothstep(reach - 0.12, reach, low) : 1.0;
    // It leaves the clouds: no end of it hangs in the sky.
    float all = light * smoothstep(0.0, 0.15, low) * tip * mix(0.55, 1.0, across.y);
    gl_FragColor = vec4(mix(vec3(0.55, 0.66, 1.0), vec3(1.0), core), min(1.0, all * (core + halo)));
}`,
    });
};

/**
 * What a glow is drawn with: from the tip down to the foot.
 *
 * @param {Object} THREE three.js.
 * @returns {Object}
 */
const glowMaterial = (THREE) => {
    return new THREE.ShaderMaterial({
        ...LIGHT, blending: THREE.AdditiveBlending,
        uniforms: {colour: {value: new THREE.Color()}, light: {value: 0}, front: {value: 0}, top: {value: 0}, foot: {value: 0}},
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
        vertexShader: `varying float high;
void main() {
    vec4 at = vec4(position, 1.0);
#ifdef USE_INSTANCING
    at = instanceMatrix * at;
#endif
    high = (modelMatrix * at).y;
    gl_Position = projectionMatrix * modelViewMatrix * at;
}`,
        fragmentShader: `uniform vec3 colour;
uniform float light;
uniform float front;
uniform float top;
uniform float foot;
varying float high;
void main() {
    float down = (top - high) / max(0.01, top - foot);
    float edge = front * 1.12;
    float lit = 1.0 - smoothstep(edge - 0.12, edge, down);
    // The front of it is the brightest on its way down.
    float crest = front < 1.0 ? smoothstep(edge - 0.3, edge - 0.1, down) * lit * 0.5 : 0.0;
    gl_FragColor = vec4(colour, min(1.0, light * (lit * 0.85 + crest)));
}`,
    });
};

/**
 * What the light on the ground is drawn with.
 *
 * @param {Object} THREE three.js.
 * @returns {Object}
 */
const groundMaterial = (THREE) => {
    return new THREE.ShaderMaterial({
        ...LIGHT, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        uniforms: {colour: {value: new THREE.Color()}, light: {value: 0}},
        vertexShader: 'attribute float off;\nvarying float out1;\nvoid main() {\n    out1 = off;\n'
            + '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
        fragmentShader: 'uniform vec3 colour;\nuniform float light;\nvarying float out1;\nvoid main() {\n'
            + '    float near1 = max(0.0, 1.0 - out1);\n    gl_FragColor = vec4(colour, 0.5 * light * near1 * near1);\n}',
    });
};

/**
 * One bolt: all its channels as one ribbon that faces whoever looks.
 *
 * @param {Object} THREE three.js.
 * @param {Object[]} lines boltLines().
 * @param {Object} material boltMaterial().
 * @returns {Object} The mesh; material.uniforms {reach, light}
 */
const boltMesh = (THREE, lines, material) => {
    const [at, along, side, down, index] = [[], [], [], [], []];
    const main = lines[0].points;
    const [top, foot] = [main[0][1], main[main.length - 1][1]];
    lines.forEach(({points, wide}) => {
        points.forEach((point, i) => {
            const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
            // A branch runs out to a point.
            const width = wide === 1 ? 1 : wide * (1 - 0.8 * i / (points.length - 1));
            [-1, 1].forEach((s) => {
                at.push(...point);
                along.push(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
                side.push(s, width);
                down.push((top - point[1]) / (top - foot));
            });
            if (i) {
                const n = at.length / 3 - 4;
                index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
            }
        });
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 3));
    geometry.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
    geometry.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'vrroom-strike-bolt';
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.raycast = () => null;
    return mesh;
};

/**
 * The glow on what was struck: its own shapes once more, with light alone.
 *
 * @param {Object} THREE three.js.
 * @param {Object} object What was struck.
 * @param {Object} material glowMaterial().
 * @returns {Object} {objects, uniforms, material}
 */
const glowOn = (THREE, object, material) => {
    const meshes = [];
    object.traverse((one) => {
        if (one.isMesh && one.name !== 'vrroom-strike-glow') {
            meshes.push(one);
        }
    });
    const objects = meshes.map((one) => {
        let glow = null;
        if (one.isInstancedMesh) {
            glow = new THREE.InstancedMesh(one.geometry, material, one.count);
            glow.instanceMatrix = one.instanceMatrix;
        } else {
            glow = new THREE.Mesh(one.geometry, material);
        }
        glow.name = 'vrroom-strike-glow';
        glow.renderOrder = 5;
        glow.frustumCulled = one.frustumCulled;
        glow.raycast = () => null;
        one.add(glow);
        glow.updateMatrixWorld(true);
        return glow;
    });
    return {objects: objects, uniforms: material.uniforms, material: material};
};

/**
 * The light on the ground round a place, lying on the ground as it is.
 *
 * @param {Object} THREE three.js.
 * @param {number[]} foot Its middle, [x, y, z].
 * @param {Function} floorAt (x, z, y) The height of the floor there, or null.
 * @param {Object} material groundMaterial().
 * @returns {Object} The mesh; material.uniforms.light
 */
const groundLight = (THREE, foot, floorAt, material) => {
    const geometry = new THREE.RingGeometry(0.01, GROUND, 16, 3);
    geometry.rotateX(-Math.PI / 2);
    const at = geometry.getAttribute('position');
    const off = [];
    for (let i = 0; i < at.count; i++) {
        const [x, z] = [at.getX(i), at.getZ(i)];
        const floor = floorAt ? floorAt(foot[0] + x, foot[2] + z, foot[1]) : null;
        const known = typeof floor === 'number' && Math.abs(floor - foot[1]) < GROUND / 2;
        at.setY(i, (known ? floor - foot[1] : 0) + 0.05);
        off.push(Math.hypot(x, z) / GROUND);
    }
    geometry.setAttribute('off', new THREE.Float32BufferAttribute(off, 1));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'vrroom-strike-ground';
    mesh.position.set(...foot);
    mesh.renderOrder = 4;
    mesh.raycast = () => null;
    return mesh;
};

/**
 * The strikes of a room.
 *
 * @param {Object} THREE three.js.
 * @param {Object} strikes The scene's strikes.
 * @param {Object} env As createDirector's, without spotOf and show, and {parent (the room's group), objectOf(place) (the thing or
 *     node it is, or null), reduced() (less movement), floorAt(x, z, y), thunder(metres) (plays it), hasStruck(event id),
 *     compile(group) (makes ready what a group is drawn with)}
 * @returns {Object} {update(), strike(id), draw(id, on, next), seen(id), state(), dispose()}
 */
export const createStrikes = (THREE, strikes, env) => {
    const {parent} = env;
    const states = new Map(strikes.places.map((place) => [place.id, {place: place, spot: null, since: null, bolts: []}]));
    let claps = [];

    // What they are drawn with is made and compiled once, as the room loads, and used again: with a material of its own each
    // strike had its shaders built as it came, and the picture stood still.
    const spare = {bolt: [boltMaterial(THREE)], glow: [glowMaterial(THREE)], ground: [groundMaterial(THREE)]};
    const make = {bolt: boltMaterial, glow: glowMaterial, ground: groundMaterial};
    const take = (kind, colour) => {
        const material = spare[kind].pop() || make[kind](THREE);
        material.uniforms.light.value = 0;
        if (colour) {
            material.uniforms.colour.value.setStyle(colour, THREE.LinearSRGBColorSpace);
        }
        return material;
    };
    if (env.compile) {
        const group = new THREE.Group();
        // With normals or without, as what each is drawn on has them: a shader for the one is not that for the other.
        const [flat, bare] = [new THREE.PlaneGeometry(), new THREE.PlaneGeometry()];
        bare.deleteAttribute('normal');
        group.add(new THREE.Mesh(bare, spare.bolt[0]), new THREE.Mesh(flat, spare.glow[0]), new THREE.Mesh(flat, spare.ground[0]));
        env.compile(group);
        flat.dispose();
        bare.dispose();
    }

    // Where a place is: a thing or node from its highest point to its foot, as it stands now; the spot of a point is its foot.
    const measure = (state) => {
        const {place} = state;
        const object = Array.isArray(place.at) ? null : env.objectOf(place);
        if (!object) {
            return Array.isArray(place.at) ? {tip: place.at, base: place.at, top: place.at[1], foot: place.at[1], object: null}
                : null;
        }
        const [point, tip] = [new THREE.Vector3(), new THREE.Vector3(0, -Infinity, 0)];
        const box = new THREE.Box3();
        object.updateWorldMatrix(true, true);
        object.traverse((one) => {
            const at = one.isMesh && one.name !== 'vrroom-strike-glow' ? one.geometry.getAttribute('position') : null;
            const count = at ? at.count : 0;
            for (let i = 0; i < count; i++) {
                one.getVertexPosition(i, point).applyMatrix4(one.matrixWorld);
                box.expandByPoint(point);
                if (point.y > tip.y) {
                    tip.copy(point);
                }
            }
        });
        if (box.isEmpty()) {
            return null;
        }
        const middle = box.getCenter(new THREE.Vector3());
        return {tip: tip.toArray(), base: [middle.x, box.min.y, middle.z], top: box.max.y, foot: box.min.y, object: object};
    };
    const spotOf = (place) => {
        const state = states.get(place.id);
        // A thing may be moved: measured again as it is struck. Its model may still be loading: asked again until it is there.
        state.spot = state.spot || measure(state);
        return state.spot ? state.spot.base : null;
    };
    const hear = (spot) => {
        const [me] = env.feet();
        const far = me ? Math.hypot(...me.map((v, i) => v - spot.base[i])) : 0;
        claps.push({at: env.now() + timeOf.stroke + far / SOUND, far: far});
    };
    const light = (state) => {
        const {place, spot} = state;
        const colour = place.glow || '#dfe9ff';
        if (spot.object && !state.glow) {
            const material = take('glow', colour);
            material.uniforms.front.value = 0;
            material.uniforms.top.value = spot.top;
            material.uniforms.foot.value = spot.foot;
            state.glow = glowOn(THREE, spot.object, material);
        }
        if (!state.ground) {
            state.ground = groundLight(THREE, parent.worldToLocal(new THREE.Vector3(...spot.base)).toArray(), env.floorAt,
                take('ground', colour));
            parent.add(state.ground);
        }
    };
    const unground = (state) => {
        if (state.ground) {
            state.ground.removeFromParent();
            state.ground.geometry.dispose();
            spare.ground.push(state.ground.material);
            state.ground = null;
        }
    };
    const unlight = (state) => {
        if (state.glow) {
            state.glow.objects.forEach((one) => one.removeFromParent());
            spare.glow.push(state.glow.material);
            state.glow = null;
        }
        unground(state);
    };
    const show = (place, how) => {
        const state = states.get(place.id);
        const spot = measure(state);
        if (!spot) {
            return;
        }
        unlight(state);
        state.spot = spot;
        state.since = env.now() + timeOf.stroke;
        state.reduced = env.reduced();
        light(state);
        hear(spot);
        if (!how.bolt || state.reduced) {
            return;
        }
        // Far off it comes from higher up, so that it leaves the picture at the top.
        const [me] = env.feet();
        const far = me ? Math.hypot(me[0] - spot.tip[0], me[2] - spot.tip[2]) : 0;
        const [turn, high] = [chance(how.seed, 5) * Math.PI * 2, Math.max(55, 0.9 * far) + 20 * chance(how.seed, 6)];
        const from = [spot.tip[0] + Math.cos(turn) * 14, spot.tip[1] + high, spot.tip[2] + Math.sin(turn) * 14];
        const [a, b, eye] = [from, spot.tip, me ? [me[0], me[1] + 1.6, me[2]] : from]
            .map((at) => parent.worldToLocal(new THREE.Vector3(...at)).toArray());
        const mesh = boltMesh(THREE, boltLines(a, b, how.seed, me ? eye : null), take('bolt'));
        parent.add(mesh);
        state.bolts.push({mesh: mesh, at: env.now()});
    };
    const dropBolt = ({mesh}) => {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        spare.bolt.push(mesh.material);
    };
    const director = createDirector(strikes, {...env, spotOf: spotOf, show: show});

    // One that was struck in an earlier visit of this attempt and whose glow stays.
    const still = strikes.places.filter((place) => place.stays && env.hasStruck(strikeEvent(place.id)))
        .map((place) => states.get(place.id));

    const draw = (state, now) => {
        state.bolts = state.bolts.filter((bolt) => {
            const {reach, light: bright} = boltLight(now - bolt.at);
            bolt.mesh.material.uniforms.reach.value = reach;
            bolt.mesh.material.uniforms.light.value = bright;
            if (now - bolt.at >= timeOf.dark) {
                dropBolt(bolt);
                return false;
            }
            return true;
        });
        if (state.since === null) {
            return;
        }
        const {front, light: bright} = glowLight(now - state.since, Boolean(state.place.stays), state.reduced);
        if (state.glow) {
            state.glow.uniforms.front.value = front;
            state.glow.uniforms.light.value = bright;
            state.glow.objects.forEach((one) => {
                one.visible = bright > 0;
            });
        }
        const ground = state.ground ? glowLight(now - state.since, false, state.reduced).light : 0;
        if (state.ground) {
            state.ground.material.uniforms.light.value = ground;
            state.ground.visible = ground > 0;
        }
        if (now > state.since && !ground) {
            unground(state);
        }
        if (now > state.since && !bright && !ground) {
            unlight(state);
            state.since = null;
        }
    };

    return {
        /** A frame. */
        update: () => {
            const now = env.now();
            still.splice(0).forEach((state) => {
                if (state.since !== null) {
                    return;
                }
                state.spot = measure(state);
                if (state.spot) {
                    state.since = -Infinity;
                    light(state);
                } else {
                    still.push(state);
                }
            });
            director.update();
            claps = claps.filter((clap) => {
                if (now >= clap.at) {
                    env.thunder(clap.far);
                }
                return now < clap.at;
            });
            states.forEach((state) => draw(state, now));
        },
        strike: director.strike,
        draw: director.draw,
        seen: director.seen,
        /** What there is of it now, for tests: of each place struck its bolts and its glow (how far down, how bright). */
        state: () => Array.from(states.values()).filter((state) => state.since !== null || state.bolts.length).map((state) => ({
            id: state.place.id, tip: state.spot.tip, base: state.spot.base,
            bolts: state.bolts.map((bolt) => [bolt.mesh.material.uniforms.reach.value, bolt.mesh.material.uniforms.light.value]),
            glow: state.glow ? [state.glow.uniforms.front.value, state.glow.uniforms.light.value] : null})),
        /** Everything of it goes. */
        dispose: () => {
            states.forEach((state) => {
                state.bolts.forEach(dropBolt);
                state.bolts = [];
                unlight(state);
            });
            Object.values(spare).flat().forEach((material) => material.dispose());
        },
    };
};
