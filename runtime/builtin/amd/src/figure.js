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
 * A person of a room that looks like one of the room's own figures (room_looks figures: a fox, a walking stone) instead of an
 * avatar: {"look": {"figure": "barker"}}; with "rest": "hold" beside it, the model's movement "hold" is what they do while they
 * stand, talk and greet. createFigure() gives an object with an avatar's methods at once; its group is empty
 * until the model has come. What a figure cannot do (hold an arm, dance) does nothing. A model that does not come, or is no
 * figure, leaves an ordinary avatar in the same group.
 *
 * The model: one skinned mesh facing +z with its feet at y = 0, in metres; a bone "head"; the movements "rest" and "walk", and
 * "talk", "hello" and "sit" when it has them; the bones "jaw" (opens with the voice), "eyel" and "eyer" (blink) when it has
 * them. The scene's extras {"vrroom": {pace, jaw, seat, follow}}: how fast "walk" goes (m/s), how far the jaw opens (radians),
 * how high the seat is above its origin in "sit" (m), and the chains of bones that come a little late (a tail, ears).
 * A second skinned mesh in a node "far", on the same bones, is drawn instead of the first one from afar (FAR).
 *
 * @module     vrroomruntime_builtin/figure
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** An avatar's methods a room, a cut scene or a poke calls. */
const METHODS = ['setPose', 'setGround', 'setAttention', 'sit', 'stand', 'isSeated', 'setLook', 'gesture', 'isPointing',
    'stopPointing', 'stopGesture', 'poke', 'pokeLocal', 'move', 'stopMove', 'act', 'actTravel', 'stopAct', 'acting', 'setMood',
    'setTalking', 'setRunning', 'setSpeaking', 'setFull', 'lookAt', 'setName', 'headWorldPosition', 'headTopWorldPosition',
    'update'];

/** Those whose last call an ordinary avatar is told when it takes over. */
const KEPT = ['setAttention', 'setGround', 'setName', 'setMood', 'setTalking', 'setRunning', 'setFull', 'sit', 'lookAt', 'setPose'];

/** Movements of the model that stand for a gesture it has none of its own for. */
const INSTEAD = Object.freeze({wave: 'hello', beckon: 'hello'});

/** Gestures the head makes: [which way (0 up and down, 1 left and right), radians, times, ms]. */
const HEAD_GESTURES = Object.freeze({nod: [0, 0.22, 2, 1100], shake: [1, 0.3, 2, 1300]});

/** How long a figure looks at what it shows somebody (ms). */
const GLANCE = 2600;

/** The furthest the head turns aside, and up or down (radians). */
const NECK = Object.freeze({aside: 0.96, up: 0.52});

/** From this speed on it walks (m/s), and a step longer than this is no step but a new place (m). */
const WALKS = 0.12;
/** One who runs (setRunning()) runs from this speed on (m/s), if the model has a movement for it. */
const RUNS = 2;
const JUMP = 1.2;

/**
 * The lighter mesh of a model that has one: its node's name, from how far on it is drawn and how near the full one is again
 * (times the figure's height), for a view as wide as the room's (lens: 1 / tan(half of 70 degrees)).
 */
const FAR = Object.freeze({node: 'far', from: 7, back: 6, lens: 1.428});

/** A blink: how often, and how long (s). */
const BLINK = Object.freeze({every: 4.2, lasts: 0.16});

/** How a tail or an ear comes late: springs back (1/s^2), calms down (1/s), the most it turns (radians), how much of a turn. */
const LATE = Object.freeze({pull: 60, calm: 7, most: 0.49, gain: 21});

/** How a voice's strength opens the jaw: as this power of it. */
const SOFT = 0.6;

/** How far the jaw opens (radians), when the model does not say. */
const JAW = 0.42;

/**
 * How open the mouth of somebody who speaks is (0 to 1) for a visitor who asks for less movement: it stays so. Wide enough to
 * see: under a muzzle a third of the way does not show.
 */
const AJAR = 0.6;

/** The name tag: its size (m) and picture (units), how far above the head, and from how far away it grows, and how much. */
const TAG = Object.freeze({wide: 0.6, tall: 0.15, units: [256, 64], two: 96, sharp: 2, above: 0.2, near: 3, most: 2.8});

/**
 * @var {Map<string, Object>} The models read so far, by address: {model (a promise), users (how many people look like it now)}.
 *     Each is read once, every person is a copy. The one left last stands last.
 */
const files = new Map();

/** How many models nobody looks like any more are kept, for a way back. */
const SPARE = 8;

/** How finely the pictures on a figure are read at a flat angle (anisotropy), as on the room's screens. */
const SHARP = 4;

/** Forget the models read (tests). */
export const clearFigures = () => files.clear();

/**
 * The figure somebody of a room looks like.
 *
 * @param {Object} look The person's look.
 * @param {Object} environment The room's surroundings (figures: [{name, eye, height, seat, url}]).
 * @returns {Object|null} The figure (rest: the resting movement of their own, if the look names one), or null: an avatar
 */
export const figureOf = (look, environment) => {
    const name = look && typeof look.figure === 'string' ? look.figure : '';
    const list = environment && Array.isArray(environment.figures) ? environment.figures : [];
    const figure = (name && list.find((f) => f && f.name === name && typeof f.url === 'string' && Number(f.eye) > 0)) || null;
    return figure && typeof look.rest === 'string' && look.rest ? Object.assign({}, figure, {rest: look.rest}) : figure;
};

/**
 * What a model needs to be a figure.
 *
 * @param {Object} gltf The model as read.
 * @returns {boolean}
 */
const isFigure = (gltf) => {
    let skins = 0;
    let head = false;
    gltf.scene.traverse((o) => {
        skins += o.isSkinnedMesh ? 1 : 0;
        head = head || (o.isBone && o.name === 'head');
    });
    return skins > 0 && head && ['rest', 'walk'].every((name) => gltf.animations.some((clip) => clip.name === name));
};

/**
 * The pictures on a model.
 *
 * @param {Object} material One of its materials.
 * @returns {Object[]} THREE.Texture
 */
const picturesOf = (material) => Object.values(material).filter((value) => value && value.isTexture);

/**
 * Read a figure's model, once, for one person more; leave() when that person goes.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} url Its address.
 * @param {Object|null} loader Something with loadAsync(url) (a GLTFLoader).
 * @returns {Promise} Of the model; rejects when it does not come or is no figure
 */
const read = (THREE, url, loader) => {
    if (!files.has(url)) {
        const file = {users: 0};
        file.model = Promise.resolve().then(() => (loader || new THREE.GLTFLoader()).loadAsync(url)).then((gltf) => {
            if (!isFigure(gltf)) {
                throw new Error('Not a figure: ' + url);
            }
            gltf.scene.traverse((o) => [o.material].flat().filter(Boolean).flatMap(picturesOf).forEach((picture) => {
                picture.anisotropy = SHARP;
            }));
            return gltf;
        }).catch((error) => {
            // The next room tries again.
            if (files.get(url) === file) {
                files.delete(url);
            }
            throw error;
        });
        files.set(url, file);
    }
    const file = files.get(url);
    file.users++;
    return file.model;
};

/**
 * Take a model's shape and colours out of the memory.
 *
 * @param {Object} gltf The model as read.
 */
const free = (gltf) => gltf.scene.traverse((o) => {
    if (o.geometry) {
        o.geometry.dispose();
    }
    [o.material].flat().filter(Boolean).forEach((material) => {
        picturesOf(material).forEach((picture) => picture.dispose());
        material.dispose();
    });
});

/**
 * One person fewer looks like a model. A journey through many rooms meets many: only the last few unused ones are kept.
 *
 * @param {string} url Its address.
 */
const leave = (url) => {
    const file = files.get(url);
    if (!file) {
        return;
    }
    file.users--;
    files.delete(url);
    files.set(url, file);
    const unused = [...files].filter(([, one]) => one.users <= 0);
    unused.slice(0, Math.max(0, unused.length - SPARE)).forEach(([address, one]) => {
        files.delete(address);
        one.model.then(free).catch(() => undefined);
    });
};

/**
 * Whether an object is a model's lighter mesh, for afar.
 *
 * @param {Object} o An object of the model.
 * @returns {boolean}
 */
const isFar = (o) => !!o.isSkinnedMesh && (o.name === FAR.node || (o.userData && o.userData.name === FAR.node));

/**
 * Draw one of a figure's two meshes, whichever its size in the picture asks for. three.js asks before each picture, with the
 * camera that takes it: a cut scene's, or a headset's once for both eyes (as THREE.LOD, whose levels cannot share a parent's
 * place with the bones).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} root The copy of the model.
 * @param {number} height How tall it is (m).
 */
const lighten = (THREE, root, height) => {
    const meshes = [];
    root.traverse((o) => o.isSkinnedMesh && meshes.push(o));
    const light = meshes.filter(isFar);
    const full = meshes.filter((o) => !isFar(o));
    if (!light.length || !full.length) {
        return;
    }
    const chooser = new THREE.Object3D();
    const eye = new THREE.Vector3();
    const middle = new THREE.Vector3();
    let away = false;
    const show = () => {
        light.forEach((o) => {
            o.visible = away;
        });
        full.forEach((o) => {
            o.visible = !away;
        });
    };
    chooser.isLOD = true;
    chooser.autoUpdate = true;
    chooser.update = (camera) => {
        eye.setFromMatrixPosition(camera.matrixWorld);
        middle.setFromMatrixPosition(root.matrixWorld);
        middle.y += height / 2;
        // A long lens brings it nearer; a wider view than the room's changes nothing.
        const lens = Math.max(1, camera.projectionMatrix.elements[5] / FAR.lens);
        const far = eye.distanceTo(middle) / lens > height * (away ? FAR.back : FAR.from);
        if (far !== away) {
            away = far;
            show();
        }
    };
    show();
    root.add(chooser);
    // Asked before the meshes are.
    root.children.unshift(root.children.pop());
};

/**
 * Whether two skeletons of a model as read are the same: two meshes on one skin.
 *
 * @param {Object} a THREE.Skeleton
 * @param {Object} b THREE.Skeleton
 * @returns {boolean}
 */
const isSameSkin = (a, b) => a === b || (a.bones.length === b.bones.length && a.bones.every((bone, i) => bone === b.bones[i])
    && a.boneInverses.every((inverse, i) => inverse.equals(b.boneInverses[i])));

/**
 * A copy of a model with bones of its own; shape, colours and movements are shared.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} gltf The model as read.
 * @param {number} height How tall it is (m).
 * @returns {Object} {root, bones: name → bone, skeletons}
 */
const copyOf = (THREE, gltf, height) => {
    const root = gltf.scene.clone(true);
    const bones = {};
    const skeletons = [];
    const made = [];
    root.traverse((o) => {
        if (o.isBone) {
            bones[o.name] = o;
        }
    });
    root.traverse((o) => {
        if (o.isSkinnedMesh) {
            const source = o.skeleton;
            const same = made.find((one) => isSameSkin(one.source, source));
            const skeleton = same ? same.skeleton
                : new THREE.Skeleton(source.bones.map((b) => bones[b.name]), source.boneInverses);
            if (!same) {
                made.push({source: source, skeleton: skeleton});
                skeletons.push(skeleton);
            }
            o.bind(skeleton, o.bindMatrix);
            // Room for every movement: whether it is in the picture is asked of this, not of each corner of the skin.
            o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), height);
        }
        // A click is tried along the upright axis of the person (characters.js), not on the skin.
        o.raycast = () => undefined;
    });
    return {root: root, bones: bones, skeletons: skeletons};
};

/**
 * A number from a text, the same in every browser.
 *
 * @param {string} text
 * @returns {number} 0 to 1
 */
const seedOf = (text) => Array.from(String(text || '')).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7) / 9973;

/**
 * How far a mouth is open while somebody talks: syllables, now louder, now softer.
 *
 * @param {number} t Seconds.
 * @returns {number} 0 to 1
 */
const syllables = (t) => Math.abs(Math.sin(t * 9.3)) * (0.6 + 0.4 * Math.sin(t * 2.7) * Math.sin(t * 1.3));

/**
 * The name over the head, drawn as an avatar's (avatarmodel-lazy.js).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} model live/avatarmodel-lazy (nameLines(), labelOpacity()).
 * @param {number} own How much bigger it is made: somebody small has a name as easy to read as everybody's (personsize.js).
 * @returns {Object} {sprite, write(name), dispose()}
 */
const createTag = (THREE, model, own) => {
    const canvas = document.createElement('canvas');
    canvas.width = TAG.units[0] * TAG.sharp;
    canvas.height = TAG.units[1] * TAG.sharp;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({map: texture, transparent: true, depthWrite: false});
    const sprite = new THREE.Sprite(material);
    sprite.name = 'label';
    sprite.raycast = () => undefined;
    let tall = TAG.tall;
    let grown = own;
    const size = () => {
        sprite.scale.set(TAG.wide * grown, tall * grown, 1);
        // Its foot stays where it is as it grows.
        sprite.center.set(0.5, TAG.tall / 2 / (tall * grown));
    };
    const at = new THREE.Vector3();
    const eye = new THREE.Vector3();
    sprite.onBeforeRender = (renderer, scene, camera) => {
        const far = sprite.getWorldPosition(at).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld));
        sprite.material.opacity = model.labelOpacity(far);
        const grow = Math.min(TAG.most, Math.max(1, far / TAG.near)) * own;
        if (Math.abs(grow - grown) >= 0.005) {
            grown = grow;
            size();
            sprite.updateMatrixWorld(true);
        }
    };
    size();
    return {
        sprite: sprite,
        write(name) {
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                return;
            }
            const space = TAG.units[0] - 48;
            const width = (text, letters) => {
                ctx.font = `600 ${letters}px sans-serif`;
                return ctx.measureText(text).width;
            };
            const {lines, size: letters} = model.nameLines(name, width, space);
            const high = lines.length > 1 ? TAG.two : TAG.units[1];
            if (canvas.height !== high * TAG.sharp) {
                canvas.height = high * TAG.sharp;
                texture.dispose();
                tall = TAG.tall * high / TAG.units[1];
                size();
            }
            ctx.setTransform(TAG.sharp, 0, 0, TAG.sharp, 0, 0);
            ctx.clearRect(0, 0, TAG.units[0], high);
            const plate = Math.min(TAG.units[0], 60 + Math.min(space, Math.max(...lines.map((line) => width(line, letters)))));
            const left = (TAG.units[0] - plate) / 2;
            ctx.fillStyle = 'rgba(20, 24, 28, 0.8)';
            ctx.beginPath();
            if (ctx.roundRect) {
                ctx.roundRect(left, 4, plate, high - 8, 14);
            } else {
                ctx.rect(left, 4, plate, high - 8);
            }
            ctx.fill();
            // The dot every name has (an avatar's microphone, off).
            ctx.fillStyle = '#9e9e9e';
            ctx.beginPath();
            ctx.arc(left + 24, high / 2, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            lines.forEach((line, i) => ctx.fillText(line, left + 42,
                high / 2 + 1 + (i - (lines.length - 1) / 2) * letters * 1.15, space));
            texture.needsUpdate = true;
        },
        dispose() {
            material.dispose();
            texture.dispose();
        },
    };
};

/** The shape clicks and rays meet: slices so high (m), none narrower to a side than this (m, characters.js BODY). */
const SLICE = 0.2;
const NARROW = 0.3;
/** @var {number} Most slices: 10 m, twice the tallest figure a room may have (room_looks.php MAX_FIGURE_HEIGHT). */
const SLICES = 50;

/** @var {WeakMap} The shapes made: model → {movement: geometry}. */
const shapes = new WeakMap();

/**
 * How wide and deep a figure is from its feet to its top, measured on its skin at the start of a movement: a box for each
 * slice, for clicks and a headset's rays (never drawn). Made once for each model.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} gltf The model as read.
 * @param {string} name The movement: "rest", another one to rest in, or "sit".
 * @returns {Object} THREE.BufferGeometry, from the model's origin
 */
const shapeOf = (THREE, gltf, name) => {
    const made = shapes.get(gltf) || {};
    shapes.set(gltf, made);
    if (made[name]) {
        return made[name];
    }
    const {root, skeletons} = copyOf(THREE, gltf, 1);
    const clip = gltf.animations.find((one) => one.name === name);
    const mixer = new THREE.AnimationMixer(root);
    if (clip) {
        mixer.clipAction(clip).play();
        mixer.update(0);
    }
    root.updateMatrixWorld(true);
    const slices = [];
    const reach = (at, x, z) => {
        const slice = slices[at] || (slices[at] = {left: -NARROW, right: NARROW, back: -NARROW, front: NARROW});
        slice.left = Math.min(slice.left, x);
        slice.right = Math.max(slice.right, x);
        slice.back = Math.min(slice.back, z);
        slice.front = Math.max(slice.front, z);
    };
    // An edge that goes through several slices is in each, from where it comes in to where it leaves.
    const edge = (a, b) => {
        const [low, high] = a.at <= b.at ? [a, b] : [b, a];
        for (let at = low.at + 1; at <= high.at; at++) {
            const f = Math.min(1, Math.max(0, (at * SLICE - low.y) / (high.y - low.y)));
            const [x, z] = [low.x + (high.x - low.x) * f, low.z + (high.z - low.z) * f];
            reach(at - 1, x, z);
            reach(at, x, z);
        }
    };
    root.traverse((o) => {
        if (!o.isMesh || isFar(o)) {
            return;
        }
        const {index, attributes} = o.geometry;
        const point = new THREE.Vector3();
        const points = Array.from({length: attributes.position.count}, (_, i) => {
            const {x, y, z} = o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld);
            // A point higher than any figure is in the top slice, one that is nowhere in the lowest.
            const at = Math.min(SLICES - 1, Math.max(0, Math.floor(y / SLICE) || 0));
            reach(at, x, z);
            return {x: x, y: y, z: z, at: at};
        });
        const corner = (i) => points[index ? index.getX(i) : i];
        for (let i = 0; i + 2 < (index ? index.count : points.length); i += 3) {
            const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
            if (a.at !== b.at || b.at !== c.at) {
                edge(a, b);
                edge(b, c);
                edge(c, a);
            }
        }
    });
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    skeletons.forEach((skeleton) => skeleton.dispose());
    const corners = [];
    for (let at = 0; at < slices.length; at++) {
        const {left, right, back, front} = slices[at] || {left: -NARROW, right: NARROW, back: -NARROW, front: NARROW};
        const box = new THREE.BoxGeometry(right - left, SLICE, front - back)
            .translate((left + right) / 2, (at + 0.5) * SLICE, (back + front) / 2).toNonIndexed();
        corners.push(...box.attributes.position.array);
    }
    made[name] = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    return made[name];
};

/**
 * The model of a figure once it has come: its movements, and what the head, the jaw, the eyes and a tail do on top of them.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} gltf The model as read.
 * @param {Object} def {eye, height, rest} The figure.
 * @param {number} seed 0 to 1: where in its movements it starts.
 * @returns {Object} {root, shape(sits) (a geometry), stands (its resting movement), seat (its height in "sit"),
 *     has(name), length(name) (s), play(name, pace), update(dt, how), dispose()}
 */
const createBody = (THREE, gltf, def, seed) => {
    const {root, bones, skeletons} = copyOf(THREE, gltf, def.height);
    lighten(THREE, root, def.height);
    const about = (gltf.scene.userData && gltf.scene.userData.vrroom) || {};
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
    // What it does while it stands: the movement its person was given, if the model has it.
    const stands = def.rest && actions.has(def.rest) ? def.rest : 'rest';
    const chains = (Array.isArray(about.follow) ? about.follow : []).filter(Array.isArray)
        .map((names) => names.filter((name) => bones[name]).map((name) => ({bone: bones[name], x: 0, y: 0, vx: 0, vy: 0})));
    // The mixer sets a bone only when its movement changes it: what is added here is taken off again before the next frame.
    const own = new Map([bones.head, bones.jaw].concat(chains.flat().map((c) => c.bone)).filter(Boolean)
        .map((bone) => [bone, bone.quaternion.clone()]));
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const add = (bone, x, y) => bone.quaternion.premultiply(turn.setFromEuler(euler.set(x, y, 0)));
    const look = {x: 0, y: 0};
    let playing = null;
    let clock = seed * 7;
    let last = null;
    const swing = (dt, yaw, speed) => {
        const step = Math.min(dt, 0.05);
        const turned = last ? Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw)) : 0;
        const spin = dt ? turned / dt : 0;
        const push = last ? speed - last.speed : 0;
        last = {yaw: yaw, speed: speed};
        const held = (v) => Math.max(-LATE.most, Math.min(LATE.most, v));
        chains.forEach((chain) => chain.forEach((c, i) => {
            c.vy += (-LATE.pull * c.y - LATE.calm * c.vy - spin * LATE.gain / (i + 2)) * step;
            c.vx += (-LATE.pull * c.x - LATE.calm * c.vx) * step + push * 0.25;
            c.y = held(c.y + c.vy * step);
            c.x = held(c.x + c.vx * step);
            add(c.bone, c.x, c.y);
        }));
    };
    return {
        root: root,
        head: bones.head || null,
        // What a click meets of it, as it stands or as it sits.
        shape: (sits) => shapeOf(THREE, gltf, sits && actions.has('sit') ? 'sit' : stands),
        stands: stands,
        seat: Number(about.seat) || 0,
        pace: Number(about.pace) || 0,
        has: (name) => actions.has(name),
        length: (name) => (actions.has(name) ? actions.get(name).getClip().duration : 0),
        play(name, speed, isStill) {
            const next = actions.get(name) || actions.get(stands);
            if (next !== playing) {
                next.reset().play();
                next.time = name === 'hello' ? 0 : seed * next.getClip().duration;
                if (playing) {
                    next.crossFadeFrom(playing, 0.25, false);
                }
                playing = next;
            }
            const pace = Number(about.pace) || 1;
            next.timeScale = name === 'walk' ? Math.max(0.4, Math.min(2.5, speed / pace)) : Number(!isStill);
        },
        update(dt, {to, tilt, voice, yaw, speed, isStill}) {
            clock += dt;
            own.forEach((quaternion, bone) => bone.quaternion.copy(quaternion));
            mixer.update(dt);
            own.forEach((quaternion, bone) => quaternion.copy(bone.quaternion));
            const ease = isStill ? 1 : 1 - Math.exp(-dt * 6);
            look.x += (to[0] - look.x) * ease;
            look.y += (to[1] - look.y) * ease;
            add(bones.head, look.x + tilt[0], look.y + tilt[1]);
            if (bones.jaw) {
                // A soft voice opens it further than its share: a muzzle or a beak is seen to speak.
                add(bones.jaw, voice ** SOFT * (Number(about.jaw) || JAW), 0);
            }
            const shut = isStill ? 1 : clock % BLINK.every / BLINK.lasts;
            const open = shut < 1 ? Math.max(0.08, Math.abs(shut * 2 - 1)) : 1;
            [bones.eyel, bones.eyer].forEach((bone) => bone && bone.scale.set(1, open, 1));
            if (!isStill) {
                swing(dt, yaw, speed);
            }
        },
        dispose() {
            mixer.stopAllAction();
            mixer.uncacheRoot(root);
            skeletons.forEach((skeleton) => skeleton.dispose());
        },
    };
};

/**
 * Whether the visitor asks for less movement.
 *
 * @returns {boolean}
 */
const isCalm = () => {
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (error) {
        return false;
    }
};

/**
 * A person that looks like a figure.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} def {name, eye, height, seat, url, rest} The figure (figureOf()).
 * @param {Object} options {model (live/avatarmodel-lazy), name, seed, tagsize (createTag()'s own), ordinary() → an ordinary
 *     avatar, loader (a GLTFLoader, or
 *     null), onReady(isFigure): the model stands in the group now, or an ordinary avatar does}
 * @returns {Object} An avatar: {group, shape(), ready (a promise), eyes (what a pose's head is: m above the feet), and METHODS}
 */
export const createFigure = (THREE, def, options) => {
    const group = new THREE.Group();
    group.name = 'figure';
    const seed = seedOf(options.seed);
    const tag = createTag(THREE, options.model, options.tagsize || 1);
    tag.write(String(options.name || ''));
    group.add(tag.sprite);
    const kept = new Map();
    let body = null;
    let ordinary = null;
    let gone = false;
    let pose = null;
    let seated = false;
    let running = false;
    let talking = false;
    let level = null;
    let target = null;
    // What it shows somebody ({at, until}), and what it does once ({name, until, since}); ms of its own clock.
    let glance = null;
    let doing = null;
    let time = 0;
    let before = null;
    let was = null;
    let speed = 0;
    const forward = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();

    const place = () => {
        if (body) {
            const under = seated ? def.seat + body.seat : def.eye;
            body.root.position.set(pose.at[0], pose.at[1] - under, pose.at[2]);
            body.root.rotation.y = pose.yaw;
        }
        tag.sprite.position.set(pose.at[0], pose.at[1] + def.height - def.eye + TAG.above, pose.at[2]);
    };
    /**
     * How the head turns to look at a point.
     *
     * @param {number[]|null} at In the room, or null: ahead.
     * @returns {number[]} [up or down, aside] (radians)
     */
    const towards = (at) => {
        if (!at || !pose) {
            return [0, 0];
        }
        const [dx, dy, dz] = [at[0] - pose.at[0], at[1] - pose.at[1], at[2] - pose.at[2]];
        const aside = Math.atan2(dx, dz) - pose.yaw;
        const y = Math.atan2(Math.sin(aside), Math.cos(aside));
        // Behind its back: it does not strain after it.
        const within = Math.abs(y) > 2.4 ? 0 : Math.max(-NECK.aside, Math.min(NECK.aside, y));
        return [Math.max(-NECK.up, Math.min(NECK.up, -Math.atan2(dy, Math.max(0.3, Math.hypot(dx, dz))))), within];
    };
    const tilted = () => {
        const how = doing && HEAD_GESTURES[doing.name];
        const t = how ? (time - doing.since) / how[3] : 1;
        const by = t < 1 ? Math.sin(t * how[2] * Math.PI * 2) * how[1] * Math.sin(t * Math.PI) : 0;
        return how && how[0] === 0 ? [Math.abs(by), 0] : [0, by];
    };
    const movement = () => {
        if (seated) {
            return 'sit';
        }
        if (speed > WALKS) {
            return running && speed > RUNS && body.has('run') ? 'run' : 'walk';
        }
        if (body.stands !== 'rest') {
            // Both arms at a beam: they stay there while it talks and greets.
            return body.stands;
        }
        if (doing && body.has(doing.clip)) {
            return doing.clip;
        }
        return talking && body.has('talk') ? 'talk' : 'rest';
    };

    const own = {
        setPose(p) {
            if (!p || !Array.isArray(p.h)) {
                return;
            }
            forward.set(0, 0, -1).applyQuaternion(quaternion.set(p.h[3], p.h[4], p.h[5], p.h[6]));
            pose = {at: p.h.slice(0, 3), yaw: Math.atan2(forward.x, forward.z)};
            place();
        },
        sit() {
            seated = !!def.seat;
        },
        stand() {
            seated = false;
        },
        isSeated: () => seated,
        lookAt(point) {
            target = Array.isArray(point) ? point.slice() : null;
        },
        setRunning(value) {
            running = !!value;
        },
        setTalking(value) {
            talking = !!value;
        },
        setSpeaking(value) {
            level = Number(value) > 0 ? Math.min(1, Number(value)) : null;
        },
        setName: (value) => tag.write(String(value || '')),
        gesture(name, how = {}) {
            if (Array.isArray(how.target)) {
                glance = {at: how.target.slice(), until: time + GLANCE};
                return GLANCE;
            }
            const clip = body && (body.has(name) ? name : INSTEAD[name]);
            const acted = body && clip ? body.length(clip) * 1000 : 0;
            const takes = HEAD_GESTURES[name] ? HEAD_GESTURES[name][3] : acted;
            if (takes) {
                doing = {name: name, clip: clip, since: time, until: time + takes};
            }
            return takes;
        },
        isPointing: () => !!glance,
        stopPointing() {
            glance = null;
        },
        stopGesture() {
            glance = null;
            doing = null;
        },
        move: () => 0,
        act: () => 0,
        actTravel: () => 0,
        acting: () => '',
        poke: () => null,
        pokeLocal: () => null,
        headWorldPosition(into) {
            return pose && group.visible ? group.localToWorld(into.set(...pose.at)) : null;
        },
        headTopWorldPosition(into) {
            return pose && group.visible ? group.localToWorld(into.set(pose.at[0], pose.at[1] + def.height - def.eye, pose.at[2]))
                : null;
        },
        update(nowms) {
            const dt = before === null ? 0 : Math.max(0, Math.min(0.25, (nowms - before) / 1000));
            const passed = before === null ? 0 : (nowms - before) / 1000;
            before = nowms;
            time += dt * 1000;
            glance = glance && time < glance.until ? glance : null;
            doing = doing && time < doing.until ? doing : null;
            if (!pose) {
                return;
            }
            const moved = was ? Math.hypot(pose.at[0] - was[0], pose.at[2] - was[2]) : 0;
            const now = passed > 0 && moved < Math.max(JUMP, passed * 4) ? moved / passed : 0;
            speed += (now - speed) * (dt ? Math.min(1, dt * 12) : 1);
            was = pose.at.slice();
            if (!body) {
                return;
            }
            const isStill = isCalm();
            // Less movement: no greeting, no nod, and a mouth that is open while it speaks, as an avatar's.
            doing = isStill ? null : doing;
            body.play(movement(), speed, isStill);
            const words = isStill ? AJAR : syllables(time / 1000 + seed);
            const said = level === null ? Number(talking) * words : level;
            body.update(dt, {to: towards(glance ? glance.at : target), tilt: tilted(), voice: said, yaw: pose.yaw, speed: speed,
                isStill: isStill});
        },
    };

    const avatar = {
        group: group,
        eyes: def.eye,
        /** How fast its "walk" goes (m/s); 0 before its model has come, or when that does not say. */
        get pace() {
            return body ? body.pace : 0;
        },
        /**
         * What a click on it meets, however wide it is.
         *
         * @returns {Object|null} {geometry, at: [x, y, z], yaw} in the room; null before its model has come, or without it
         */
        shape() {
            return body && pose
                ? {geometry: body.shape(seated), at: body.root.position.toArray(), yaw: body.root.rotation.y} : null;
        },
        /**
         * Where its head is: a heron's is well in front of its feet.
         *
         * @returns {number[]|null} [x, z] in the room; null before its model has come, or without it
         */
        headOver() {
            if (!body || !body.head || !pose) {
                return null;
            }
            const at = group.worldToLocal(body.head.getWorldPosition(new THREE.Vector3()));
            return [at.x, at.z];
        },
        dispose() {
            if (gone) {
                return;
            }
            gone = true;
            leave(def.url);
            if (ordinary) {
                ordinary.dispose();
            }
            if (body) {
                body.dispose();
            }
            tag.dispose();
        },
    };
    METHODS.forEach((name) => {
        avatar[name] = (...args) => {
            if (KEPT.includes(name)) {
                kept.set(name, args);
            } else if (name === 'stand') {
                kept.delete('sit');
            }
            const who = ordinary || own;
            return typeof who[name] === 'function' ? who[name](...args) : undefined;
        };
    });
    /** The model did not come: an ordinary avatar stands there, told what the figure was told. */
    const takeOver = () => {
        ordinary = options.ordinary();
        avatar.eyes = null;
        const label = ordinary.group.getObjectByName('label');
        if (label) {
            label.visible = tag.sprite.visible;
        }
        group.remove(tag.sprite);
        group.add(ordinary.group);
        KEPT.filter((name) => kept.has(name) && typeof ordinary[name] === 'function')
            .forEach((name) => ordinary[name](...kept.get(name)));
    };
    avatar.ready = read(THREE, def.url, options.loader || null).then((gltf) => {
        if (!gone) {
            body = createBody(THREE, gltf, def, seed);
            // Now, not at the first click.
            body.shape(false);
            if (pose) {
                place();
            }
            body.play(movement(), 0, isCalm());
            body.update(0, {to: [0, 0], tilt: [0, 0], voice: 0, yaw: 0, speed: 0, isStill: true});
            group.add(body.root);
        }
        return true;
    }).catch(() => {
        if (!gone) {
            takeOver();
        }
        return false;
    }).then((came) => {
        if (!gone && options.onReady) {
            options.onReady(came);
        }
        return came;
    });
    return avatar;
};
