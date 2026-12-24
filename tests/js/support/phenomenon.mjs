// This file is part of Moodle - http://moodle.org/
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
 * What the tests of the phenomena (sim/phenomena) share: a loader for their files, one built with the real three.js, and check().
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import {readFileSync, readdirSync} from 'node:fs';

const HOME = new URL('../../../sim/phenomena/', import.meta.url);

/** The names of all phenomena there are. */
export const NAMES = readdirSync(new URL('phenomena/', HOME)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();

/**
 * One line of a fact sheet's "Checks", by its number there.
 *
 * @param {string} id C1, C2, ... (K1, ... in the second sheet of the heart)
 * @param {string} title What is so.
 * @param {Function} run
 */
export const check = (id, title, run) => {
    if (!/^[CK]\d+[a-z]?$/.test(id)) {
        throw new Error(`"${id}" is no check's number`);
    }
    test(`${id}: ${title}`, run);
};

/**
 * A phenomenon's description and model.
 *
 * @param {string} name
 * @returns {Promise<Object>} {data, model, start (its values at first)}
 */
export const phenomenon = async(name) => {
    const data = JSON.parse(readFileSync(new URL(`phenomena/${name}.json`, HOME), 'utf8'));
    const model = await import(new URL(`amd/src/${name}/model.js`, HOME).href);
    return {data, model, start: Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]))};
};

/**
 * A phenomenon's picture, built with the real three.js.
 *
 * @param {string} name
 * @returns {Promise<Object>} {THREE, parent, scene, at(turn, values): draws it so}
 */
export const built = async(name) => {
    const THREE = await import(new URL('../../runtime/builtin/amd/src/three-lazy.js', HOME).href);
    const {createKit} = await import(new URL('amd/src/kit.js', HOME).href);
    const {data, model, start} = await phenomenon(name);
    const {create} = await import(new URL(`amd/src/${name}/scene.js`, HOME).href);
    const kit = createKit(THREE);
    // A model's file is read from the disk, not over the net.
    kit.load = async(file) => {
        const bytes = readFileSync(new URL(`models/${file}`, HOME));
        const gltf = await new THREE.GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength), '');
        return gltf.scene;
    };
    const parent = new THREE.Group();
    const scene = await create(THREE, {parent, kit, words: Object.fromEntries((data.words || []).map((id) => [id, id]))});
    return {THREE, parent, scene, kit,
        at(turn, values = {}) {
            const v = Object.assign({}, start, values);
            scene.draw(model.state(turn, v), v, {still: true, hand: {held: null, over: null, drag: 0}});
            parent.updateMatrixWorld(true);
            return scene;
        }};
};

/**
 * What a picture costs: drawn pieces, triangles, and those that are shown.
 *
 * @param {Object} parent
 * @returns {Object} {draws, triangles}
 */
export const cost = (parent) => {
    const sum = {draws: 0, triangles: 0};
    parent.traverseVisible((o) => {
        if (o.isMesh || o.isLine || o.isSprite) {
            sum.draws += Array.isArray(o.material) ? o.material.length : 1;
        }
        if (o.isMesh) {
            const g = o.geometry;
            sum.triangles += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
        }
    });
    return sum;
};

/**
 * How far the end of a name's line is from what is drawn of its part.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} node The part, its places in the world reckoned.
 * @param {number[]} [to] As tags() of the kit takes it: in the part's own frame.
 * @returns {number|null} m; null when nothing of the part shows, or its name is put away
 */
export const away = (THREE, node, to = [0, 0, 0]) => {
    const end = node.localToWorld(new THREE.Vector3(...to));
    const [side, near, place] = [new THREE.Triangle(), new THREE.Vector3(), new THREE.Matrix4()];
    let least = Infinity;
    node.traverseVisible((o) => {
        if (!o.isMesh) {
            return;
        }
        const {index, attributes: {position}, drawRange} = o.geometry;
        const count = Math.min(index ? index.count : position.count, drawRange.start + drawRange.count);
        for (let n = 0; n < (o.isInstancedMesh ? o.count : 1); n++) {
            place.identity();
            if (o.isInstancedMesh) {
                o.getMatrixAt(n, place);
            }
            place.premultiply(o.matrixWorld);
            for (let i = 0; i < count; i += 3) {
                [side.a, side.b, side.c].forEach((corner, k) => corner.fromBufferAttribute(position,
                    index ? index.getX(i + k) : i + k).applyMatrix4(place));
                side.closestPointToPoint(end, near);
                // (A side without a size has no nearest point.)
                const far = near.distanceTo(end);
                least = Number.isNaN(far) ? least : Math.min(least, far);
            }
        }
    });
    return least === Infinity || end.y < -20 ? null : least;
};

/**
 * A shape as a solid: whether it is closed (each edge has a face on both sides), and its volume (above 0 with its outside out).
 *
 * @param {Object} shape A geometry, or a mesh: as its key shapes stand now, in its own frame.
 * @returns {Object} {open (edges with one side only), volume}
 */
export const solid = (shape) => {
    const geometry = shape.isMesh ? shape.geometry : shape;
    const p = geometry.attributes.position;
    const count = geometry.index ? geometry.index.count : p.count;
    const at = (i) => {
        const k = geometry.index ? geometry.index.getX(i) : i;
        const own = p.clone && shape.isMesh && shape.morphTargetInfluences ? shape.getVertexPosition(k, shape.position.clone()) : null;
        return own ? [own.x, own.y, own.z] : [p.getX(k), p.getY(k), p.getZ(k)];
    };
    const key = (c) => c.map((x) => Math.round(x * 1e5) + 0).join(',');
    const edges = new Map();
    let volume = 0;
    for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        const names = [key(a), key(b), key(c)];
        if (new Set(names).size === 3) {
            [[0, 1], [1, 2], [2, 0]].forEach(([from, to]) => {
                const [there, back] = [`${names[from]}>${names[to]}`, `${names[to]}>${names[from]}`];
                if (edges.get(back) > 0) {
                    edges.set(back, edges.get(back) - 1);
                } else {
                    edges.set(there, (edges.get(there) || 0) + 1);
                }
            });
        }
    }
    return {open: [...edges.values()].reduce((n, k) => n + k, 0), volume};
};

/**
 * How well a colour is told from another: 1 not at all, 21 black from white (WCAG).
 *
 * @param {number} one 0xrrggbb
 * @param {number} other
 * @returns {number}
 */
export const contrast = (one, other) => {
    const light = (hex) => [16, 8, 0].map((shift) => (hex >> shift & 255) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [low, high] = [light(one), light(other)].sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
};

/** A light wall and a dark one, as rooms have them. */
export const WALLS = [0xd5dacd, 0x1c2126];
