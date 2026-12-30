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
 * A person in a room is drawn in few pieces (live/avatarjoin-lazy), and nothing of the look changes: every triangle where the
 * part has it, in its colour, finish and glow; what is hidden is not drawn; a fade, a ghost, a ray and a change of clothes
 * go on as before.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarjoin.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');
const JOIN = await import('../../runtime/builtin/amd/src/live/avatarjoin-lazy.js');
const FADE = await import('../../runtime/builtin/amd/src/personfade.js');

let clock = 1000;
globalThis.performance.now = () => clock;

/** @var {number} The most pieces one person may be (asked for on 2026-12-23: under 15; as a rule it is 5 to 7). */
const MOST = 8;

const BASE = {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', handcolor: 'skin'};
const LOOKS = {
    plain: {},
    leonardo: {skin: 'light', head: 'long', hair: 'longwavy', haircolor: '#6b4423', beard: 'boxed', outfit: 'renaissancetunic',
        color: '#a8475a', accent: '#5a3a22'},
    okada: {skin: 'light', hair: 'shoulder', haircolor: 'black', outfit: 'cardigan', color: 'grey', accent: 'white',
        eyewear: 'halfmoon'},
    kuba: {body: 'slim', head: 'long', hair: 'shaggy', beard: 'stubble', haircolor: '#c8b48c', skin: 'fair', outfit: 'hoodie',
        color: '#2f5d43', accent: '#23262b', eyewear: 'rectangle'},
    holder: {body: 'broad', outfit: 'oldsuit', hat: 'tophat', holding: 'lamp', skin: 'dark'},
    waiter: {outfit: 'housekeeper', skin: 'fair'},
    scarf: {outfit: 'tweed', neckwear: 'scarf', earrings: 'hoops'},
    robot: {hands: 'robot', hair: 'curly', outfit: 'none'},
};

/**
 * Somebody in a room.
 *
 * @param {Object} look What of the appearance is not BASE's.
 * @param {Object} options As createAvatar()'s.
 * @returns {Object} The avatar, with step(ms, speed)
 */
const person = (look, options = {}) => {
    const a = AM.createAvatar(THREE, Object.assign({}, BASE, look), Object.assign({seed: 'h', mode: 'npc', name: 'Kim'}, options));
    a.setGround(0);
    a.setIdle(true);
    let z = 0;
    a.step = (ms, speed = 0, high = 1.6) => {
        for (const until = clock + ms; clock < until; clock += 33) {
            z -= 0.033 * speed;
            a.setPose({h: [0.3, high, z, 0, 0.2, 0, 0.98], l: null, r: null}, '3d');
            a.update(clock);
        }
        a.group.updateMatrixWorld(true);
        // As the renderer does before it draws.
        drawers(a).slice(0, 1).forEach((o) => o.skeleton.update());
    };
    return a;
};

/**
 * What the renderer draws of it, one entry a draw call.
 *
 * @param {Object} a
 * @returns {Object[]} meshes and sprites, one of several materials as often as it has them
 */
const draws = (a) => {
    const list = [];
    a.group.traverseVisible((o) => {
        if ((o.isMesh || o.isSprite) && (o.layers.mask & 1)) {
            [o.material].flat().filter((m) => m.visible).forEach(() => list.push(o));
        }
    });
    return list;
};
const drawers = (a) => a.group.children.filter((o) => o.name === 'joined');
const joinedParts = (a) => {
    const list = [];
    a.group.traverse((o) => o.userData.joined && list.push(o));
    return list;
};
const shownIn = (a, o) => {
    for (let p = o; p && p !== a.group; p = p.parent) {
        if (!p.visible) {
            return false;
        }
    }
    return true;
};

const sum = (list) => list.reduce((s, x) => s + x, 0);

/**
 * The triangles of the parts as they would draw themselves: per triangle a line of numbers (three points, three normals, the
 * colours, the finish, the glow), by picture and
 * side.
 *
 * @param {Object} a
 * @returns {Map} picture|side → lines
 */
const wanted = (a) => {
    const all = new Map();
    const v = new THREE.Vector3();
    joinedParts(a).filter((o) => shownIn(a, o)).forEach((o) => {
        const g = o.geometry;
        const index = g.index ? g.index.array : null;
        const normals = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
        const runs = Array.isArray(o.material) ? g.groups.map((r) => [r.start, r.count, o.material[r.materialIndex]])
            : [[0, (g.index || g.attributes.position).count, o.material]];
        const swollen = (i, m) => {
            // As the shader does it: outwards, by the cut at this place along the sleeve.
            const cut = m.displacementMap ? m.userData.swell : [0];
            const k = g.attributes.uv ? g.attributes.uv.getY(i) * (cut.length - 1) : 0;
            return THREE.MathUtils.lerp(cut[Math.floor(k)], cut[Math.ceil(k)], k % 1);
        };
        const at = (name, i) => {
            const own = g.attributes[name];
            const p = [own.getX(i), own.getY(i), own.getZ(i)];
            const morphs = g.morphAttributes[name];
            if (morphs && o.morphTargetInfluences) {
                const rest = g.morphTargetsRelative ? 1 : 1 - sum(o.morphTargetInfluences);
                p.forEach((x, k) => {
                    p[k] = x * rest + sum(morphs.map((m, n) => o.morphTargetInfluences[n] * m.getComponent(i, k)));
                });
            }
            return v.fromArray(p);
        };
        runs.forEach(([start, count, m]) => {
            const key = m.map ? m.map.uuid : '';
            const piece = `${key}|${m.side}`;
            const lines = all.get(piece) || [];
            all.set(piece, lines);
            for (let t = start; t < start + count; t += 3) {
                const line = [];
                const three = o.matrixWorld.determinant() < 0 ? [t, t + 2, t + 1] : [t, t + 1, t + 2];
                three.map((k) => (index ? index[k] : k)).forEach((i) => {
                    const c = m.vertexColors && g.attributes.color ? g.attributes.color : null;
                    line.push(...at('position', i).addScaledVector(new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i)
                        .normalize(), swollen(i, m)).applyMatrix4(o.matrixWorld).toArray(),
                        ...at('normal', i).applyMatrix3(normals).normalize().toArray(),
                        m.color.r * (c ? c.getX(i) : 1), m.color.g * (c ? c.getY(i) : 1), m.color.b * (c ? c.getZ(i) : 1),
                        ...(key ? [g.attributes.uv.getX(i), g.attributes.uv.getY(i)] : [0, 0]));
                });
                const table = m.roughnessMap ? m.roughnessMap.image : null;
                const column = table ? Math.floor(g.attributes.uv.getX(index ? index[t] : t) * table.width) * 4 : 0;
                line.push(m.roughness * (table ? table.data[column + 1] / 255 : 1),
                    m.metalness * (table ? table.data[column + 2] / 255 : 1),
                    ...m.emissive.toArray().map((x) => x * m.emissiveIntensity));
                lines.push(line);
            }
        });
    });
    return all;
};

/**
 * The triangles that are drawn for them, in the same lines: by the bones and the tables, as the shader reads them.
 *
 * @param {Object} a
 * @returns {Map} picture|side → lines
 */
const drawn = (a) => {
    const all = new Map();
    const bone = new THREE.Matrix4();
    const v = new THREE.Vector3();
    drawers(a).filter((o) => o.visible).forEach((o) => {
        const g = o.geometry;
        const read = (texture, u) => {
            const w = texture.image.width;
            const x = Math.min(w - 1, Math.floor(u * w)) * 4;
            return [...texture.image.data.slice(x, x + 4)];
        };
        const lines = [];
        all.set(`${o.material.map ? o.material.map.uuid : ''}|${o.material.side}`, lines);
        for (let t = 0; t < g.drawRange.count; t += 3) {
            const line = [];
            let u = 0;
            [0, 1, 2].map((k) => g.index.array[t + k]).forEach((i) => {
                bone.fromArray(o.skeleton.boneMatrices, g.attributes.skinIndex.getX(i) * 16);
                assert.equal(g.attributes.skinWeight.getX(i), 1);
                line.push(...v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(bone).toArray(),
                    ...v.fromBufferAttribute(g.attributes.normal, i).transformDirection(bone).toArray(),
                    ...[0, 1, 2].map((k) => g.attributes.color.getComponent(i, k)),
                    ...(o.material.map ? [g.attributes.uv.getX(i), g.attributes.uv.getY(i)] : [0, 0]));
                u = g.attributes.uv1.getX(i);
            });
            const finish = read(o.material.roughnessMap, u);
            line.push(finish[1], finish[2], ...read(o.material.emissiveMap, u).slice(0, 3));
            lines.push(line);
        }
    });
    return all;
};

/**
 * Everything of a person is drawn as it would draw itself.
 *
 * @param {Object} a
 * @param {string} what For the message.
 */
const same = (a, what) => {
    const want = wanted(a);
    const got = drawn(a);
    assert.deepEqual([...got.keys()].sort(), [...want.keys()].sort(), `${what}: the pictures and sides`);
    want.forEach((lines, key) => {
        const own = got.get(key);
        assert.equal(own.length, lines.length, `${what}: as many triangles`);
        lines.forEach((line, t) => line.forEach((x, k) => {
            if (!(Math.abs(x - own[t][k]) < 2e-3)) {
                assert.fail(`${what}: triangle ${t}, number ${k}: ${own[t][k]} for ${x}`);
            }
        }));
    });
};

for (const [name, look] of Object.entries(LOOKS)) {
    test(`${name}: at most ${MOST} pieces, and every triangle as the parts have it: standing, walking, waving, seated`, () => {
        const a = person(look);
        a.step(300);
        assert.ok(joinedParts(a).length > 10, 'parts are joined');
        assert.ok(draws(a).length <= MOST, `${draws(a).length} pieces`);
        assert.ok(joinedParts(a).every((o) => !(o.layers.mask & 1)), 'no part is drawn twice');
        same(a, 'standing');
        a.step(700, 1.2);
        same(a, 'walking');
        a.gesture('wave', {listener: false});
        a.step(700);
        same(a, 'waving');
        a.setTalking && a.setTalking(true);
        a.step(5000);
        a.sit({position: [0, 0.45, 0], yaw: 0, ground: 0, way: 'settled'});
        a.step(1500, 0, 1.24);
        same(a, 'seated');
        assert.ok(draws(a).length <= MOST, `seated: ${draws(a).length} pieces`);
        a.dispose();
    });
}

test('somebody who does not ask for it is in parts, as in the designer', () => {
    const a = person(LOOKS.kuba, {joined: false});
    a.step(100);
    assert.equal(drawers(a).length, 0);
    assert.ok(draws(a).length > 25);
    a.dispose();
    const b = AM.createAvatar(THREE, BASE, {seed: 'h'});
    assert.equal(drawers(b).length, 0);
    b.dispose();
});

test('other clothes, and colours changed in place, are drawn at once', () => {
    const a = person(LOOKS.kuba);
    a.step(200);
    a.setAppearance(Object.assign({}, BASE, LOOKS.leonardo));
    a.step(200);
    same(a, 'other clothes');
    const shoe = a.group.getObjectByName('leftshoeupper');
    shoe.material.color.set('#ff0000');
    shoe.material.roughness = 0.11;
    a.step(40);
    same(a, 'red shoes');
    a.group.getObjectByName('rightshoesole').visible = false;
    a.step(40);
    same(a, 'without a sole');
    a.dispose();
});

test('a part stretched one way, and one that is mirrored, are lit from the right side', () => {
    const a = person(LOOKS.plain);
    a.step(100);
    a.group.getObjectByName('leftshoeupper').scale.set(1, 3, 0.5);
    a.group.getObjectByName('rightshoeupper').scale.set(-1, 1, 1);
    a.group.updateMatrixWorld(true);
    drawers(a)[0].skeleton.update();
    same(a, 'stretched');
    a.dispose();
});

test('somebody who thins out and comes back: what draws them wears the copies, and their own again after', () => {
    const a = person(LOOKS.kuba);
    a.step(200);
    const before = drawers(a);
    const own = before.map((o) => o.material);
    const fade = FADE.fadePerson(a.group, false, 1);
    fade.step(0.5);
    a.step(100, 1);
    assert.deepEqual(drawers(a), before, 'the same meshes');
    drawers(a).forEach((o) => {
        assert.ok(own.indexOf(o.material) < 0 && o.material.alphaHash, 'a copy that thins');
        assert.ok(Math.abs(o.material.opacity - 0.5) < 1e-9);
    });
    assert.ok(draws(a).length <= MOST);
    // New clothes in the middle of it.
    a.setAppearance(Object.assign({}, BASE, LOOKS.kuba, {hair: 'short'}));
    a.step(40);
    assert.ok(draws(a).length <= MOST);
    fade.end();
    a.group.visible = true;
    a.step(100);
    assert.equal(drawers(a)[0].material, own[0]);
    same(a, 'after it');
    a.dispose();
});

test('a ghost is joined too, with one depth pass each, and is solid again after', () => {
    const a = person(LOOKS.kuba);
    a.step(200);
    a.setFlyMode('noclip');
    a.step(200);
    const depth = [];
    a.group.traverse((o) => o.userData.ghostdepth && depth.push(o.parent));
    assert.ok(drawers(a).every((o) => depth.indexOf(o) >= 0 && o.material.transparent), 'what draws the parts is the ghost');
    // The renderer measures everything it draws: a depth pass too, by its own bounds (2026-12-23: it had none, was measured by
    // its bones, and drawing a ghost failed).
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
    camera.position.set(0.3, 1.2, 4);
    camera.updateMatrixWorld(true);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,
        camera.matrixWorldInverse));
    a.group.traverse((o) => {
        if (o.userData.ghostdepth) {
            assert.ok(frustum.intersectsObject(o), 'its depth pass is seen where it is');
        }
    });
    joinedParts(a).forEach((o) => {
        assert.ok(depth.indexOf(o) < 0 && ![o.material].flat().some((m) => m.transparent), `${o.name} is none of its own`);
    });
    same(a, 'as a ghost');
    a.setFlyMode('');
    a.step(200);
    assert.ok(drawers(a).every((o) => !o.material.transparent && !o.children.length), 'solid again');
    same(a, 'after it');
    a.dispose();
});

test('rays go through what draws a person, as they go through the parts', () => {
    const a = person(LOOKS.okada);
    a.step(33);
    const middle = a.group.getObjectByName('torso').getWorldPosition(new THREE.Vector3());
    const ray = new THREE.Raycaster(middle.clone().setZ(middle.z - 3), new THREE.Vector3(0, 0, 1));
    ray.camera = new THREE.PerspectiveCamera();
    assert.deepEqual(ray.intersectObject(a.group, true).filter((h) => !h.object.isSprite), []);
    a.dispose();
});

test('a limb hears from where it is drawn; behind the viewer the person is not drawn; far away a layer comes nearer', () => {
    const a = person(LOOKS.kuba);
    a.step(100);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
    camera.position.set(0.3, 1.2, 12);
    camera.updateMatrixWorld(true);
    const all = drawers(a);
    const near = all[0].geometry.drawRange.count;
    const place = (name) => {
        const p = JOIN.JOIN.parts;
        const o = a.group.getObjectByName(name);
        const own = o.matrixWorld.elements;
        const m = all[0].skeleton.boneMatrices;
        // Its bone: the one nearest to its own matrix.
        return Math.min(...Array.from({length: p}, (_, i) => Math.hypot(...[12, 13, 14].map((k) => m[i * 16 + k] - own[k]))));
    };
    assert.ok(place('leftshoeupper') < 1e-6);
    all.forEach((o) => o.onBeforeRender(null, null, camera, o.geometry, o.material, null));
    a.step(100);
    assert.ok(all[0].geometry.drawRange.count < near, 'plainer limbs far away');
    const off = place('leftshoeupper');
    // (Drawn plain there, a layer comes out by PLAIN.lift more: avatarplain-lazy.)
    assert.ok(off > 1e-5 && off < 6e-3, `${off} m towards the viewer`);
    const frustum = new THREE.Frustum();
    const look = () => frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,
        camera.matrixWorldInverse));
    assert.ok(all.every((o) => look().intersectsObject(o)), 'seen in front');
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld(true);
    assert.ok(all.every((o) => !look().intersectsObject(o)), 'not drawn behind');
    a.dispose();
});

test('disposed: the parts have their own drawing back, and nothing of it stays in the group', () => {
    const a = person(LOOKS.okada);
    a.step(100);
    const parts = joinedParts(a);
    let gone = 0;
    drawers(a).forEach((o) => [o.geometry, o.material].forEach((x) => x.addEventListener('dispose', () => gone++)));
    const count = drawers(a).length;
    a.dispose();
    assert.equal(gone, count * 2);
    assert.equal(drawers(a).length, 0);
    parts.forEach((o) => assert.equal(o.layers.mask, 1));
});

test('a part that shows its outside only is drawn so: from inside a head one sees out', () => {
    const a = person(LOOKS.plain);
    a.step(100);
    const count = (list) => list.reduce((sum, n) => sum + n, 0);
    // A run for each material of a part.
    const parts = joinedParts(a).filter((o) => shownIn(a, o)).flatMap((o) => (Array.isArray(o.material)
        ? o.geometry.groups.map((run) => ({side: o.material[run.materialIndex].side, count: run.count}))
        : [{side: o.material.side, count: (o.geometry.index || o.geometry.attributes.position).count}]));
    [THREE.FrontSide, THREE.DoubleSide].forEach((side) => {
        const own = count(parts.filter((run) => run.side === side).map((run) => run.count));
        const drawn = count(drawers(a).filter((o) => o.material.side === side && o.visible).map((o) => o.geometry.drawRange.count));
        assert.equal(drawn, own, 'side ' + side);
    });
    assert.ok(parts.some((run) => run.side === THREE.FrontSide));
    a.dispose();
});

test('a ghost that is laid out anew: its depth pass draws what it draws, in the same frame', () => {
    const a = person(LOOKS.kuba);
    a.step(200);
    a.setFlyMode('noclip');
    a.step(200);
    const before = drawers(a)[0].geometry;
    a.group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()));
    a.group.updateMatrixWorld(true);
    assert.notEqual(drawers(a)[0].geometry, before, 'laid out anew');
    drawers(a).forEach((o) => o.children.filter((c) => c.userData.ghostdepth).forEach((c) =>
        assert.ok(c.geometry === o.geometry, 'its own geometry')));
    a.dispose();
});

test('a work jacket worn far from the room\'s middle: sleeves and trousers stay on the person', () => {
    // An airfield, 600 m from the middle to the hangar: cloth that hangs is laid in the room's own frame, and the way it comes
    // nearer to the viewer went by how far off the room's middle was.
    const a = person(Object.assign({}, LOOKS.holder, {outfit: 'workjacket'}));
    const [x, z] = [-398.6, 447.4];
    for (let i = 0; i < 10; i++) {
        clock += 33;
        a.setPose({h: [x, 1.6, z, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
    }
    a.group.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2000);
    camera.position.set(x, 1.6, z - 3);
    camera.updateMatrixWorld(true);
    drawers(a).forEach((o) => o.onBeforeRender(null, null, camera, o.geometry, o.material, null));
    drawers(a)[0].skeleton.update();
    const own = wanted(a);
    let most = 0;
    drawn(a).forEach((lines, key) => lines.forEach((line, t) => [0, 11, 22].forEach((k) => {
        most = Math.max(most, Math.hypot(...[0, 1, 2].map((n) => line[k + n] - own.get(key)[t][k + n])));
    })));
    assert.ok(most < 0.01, `a part is drawn ${most.toFixed(2)} m from where it is worn`);
    a.dispose();
});
