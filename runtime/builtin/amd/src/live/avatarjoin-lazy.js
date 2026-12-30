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
 * A person drawn in few pieces. A person is made of some thirty meshes (a skull, a nose, two arms of three colours each, two
 * shoes of three parts ...), and each is a draw call of its own, twice in a headset. Here one mesh per texture draws them.
 *
 * The parts stay as they are: they are placed, turned, shown, hidden, recoloured and shaped by the code that made them, take
 * the rays, and answer to their names. They are only no longer drawn themselves (no layer). What draws them is a mesh with a
 * rigid bone for each part, which is that part's own matrix; what differs between materials (colour, roughness, metalness,
 * glow) goes with each vertex or lies in a small table. Nothing of it needs a shader of its own, so whoever copies a
 * person's materials (somebody who thins out, a ghost) copies these as any other.
 *
 * A part this cannot draw as it was (see-through, cut out, another kind of material: the face, the name, the shadow, a
 * costume's model) is left alone and draws itself.
 *
 * Somebody far away is drawn with fewer triangles (avatarplain-lazy): another list of them, between the same points.
 *
 * @module     vrroomruntime_builtin/live/avatarjoin-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {dotsAMetre, isPlain, liftOf, pictureHeight, plainRun, workOn} from 'vrroomruntime_builtin/live/avatarplain-lazy';

/**
 * @var {Object} How many parts are joined at most (a bone each), how many finishes they may have between them (a column of
 *     the table each; most parts have one), how far a part's bounds may be out (m: cloth and hands that move), and how much
 *     a part's stretch changes before its normals are made anew.
 */
export const JOIN = Object.freeze({parts: 64, finishes: 128, pad: 0.25, stretch: 0.001});

/** @var {string[]} Maps and the like that only the part's own material can draw. */
const OWN_MAPS = Object.freeze(['normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'envMap',
    'alphaMap', 'emissiveMap', 'displacementMap']);

/**
 * The finishes of a material whose roughness and metalness lie in a table of its own, one column each (accessories: a chain
 * is gold, its stone is not).
 *
 * @param {Object} m THREE.Material
 * @returns {Object|null} THREE.DataTexture, or null
 */
const finishesOf = (m) => {
    const t = m.roughnessMap;
    return t && t === m.metalnessMap && t.isDataTexture && t.image.height === 1 && t.image.data instanceof Uint8Array
        && !t.channel ? t : null;
};

/**
 * Whether only the part's own material can draw this map of it.
 *
 * @param {Object} m THREE.Material
 * @param {string} key One of OWN_MAPS.
 * @returns {boolean}
 */
const ownMap = (m, key) => {
    if (!m[key] || (key === 'displacementMap' && Array.isArray(m.userData.swell))) {
        return false;
    }
    return !((key === 'roughnessMap' || key === 'metalnessMap') && finishesOf(m));
};

/**
 * Whether a material is one that can be joined: a plain standard one, with a picture on it or not.
 *
 * @param {Object} m THREE.Material
 * @param {boolean} worn The part was joined before: it may wear a paler copy of its material for now (somebody who comes or
 *     goes slowly), or one the room has added its light to.
 * @returns {boolean}
 */
export const joinable = (m, worn = false) => {
    if (!m || !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || OWN_MAPS.some((key) => ownMap(m, key))) {
        return false;
    }
    if (m.side === 1 || m.wireframe || m.flatShading || !m.toneMapped || (m.map && m.map.channel)) {
        return false;
    }
    return worn || (!m.transparent && !m.alphaTest && !m.alphaHash && m.opacity === 1 && m.depthWrite && m.depthTest
        && !m.polygonOffset && !Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'));
};

/**
 * How many columns of the table a material takes.
 *
 * @param {Object} m THREE.Material
 * @returns {number}
 */
const columnsOf = (m) => {
    const many = finishesOf(m);
    return many ? many.image.width : 1;
};

/** @var {WeakMap} The stretch of vertices each run of a geometry's index uses. */
const spans = new WeakMap();

/**
 * The first vertex of a run of a geometry's index, and how many there are up to its last.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @param {number} start
 * @param {number} count
 * @returns {Object} {first, size}
 */
const spanOf = (geometry, start, count) => {
    const index = geometry.index;
    if (!index) {
        return {first: start, size: count};
    }
    let known = spans.get(geometry);
    if (!known || known.version !== index.version || known.index !== index) {
        known = {version: index.version, index: index, runs: new Map()};
        spans.set(geometry, known);
    }
    const key = start + ':' + count;
    if (!known.runs.has(key)) {
        let least = Infinity;
        let most = -1;
        for (let i = start; i < start + count; i++) {
            const v = index.array[i];
            least = Math.min(least, v);
            most = Math.max(most, v);
        }
        known.runs.set(key, most < 0 ? {first: 0, size: 0} : {first: least, size: most - least + 1});
    }
    return known.runs.get(key);
};

/**
 * The runs of a mesh, one per material: its groups, or all of it.
 *
 * @param {Object} o THREE.Mesh
 * @returns {Object[]} [{start, count, material}]
 */
const runsOf = (o) => {
    const g = o.geometry;
    if (Array.isArray(o.material)) {
        return g.groups.map((run) => ({start: run.start, count: run.count, material: o.material[run.materialIndex]}));
    }
    return [{start: 0, count: (g.index || g.attributes.position).count, material: o.material}];
};

/**
 * A part's name; a hat's, whatever its pieces are called: hat.
 *
 * @param {Object} o THREE.Mesh
 * @returns {string}
 */
const nameOf = (o) => {
    let on = o;
    while (on && on.name !== 'hat') {
        on = on.parent;
    }
    return on ? on.name : o.name;
};

/**
 * How a part's normals are to be written so that its bone, which turns them as it turns points, leaves them upright on a
 * part stretched more one way than another: the inverse of (MᵀM), or null for a part that is not.
 *
 * @param {Object} THREE three.js.
 * @param {Object} matrix Its matrixWorld.
 * @returns {number[]|null} Nine numbers, column by column.
 */
const stretchOf = (THREE, matrix) => {
    const e = matrix.elements;
    const dot = (a, b) => e[a * 4] * e[b * 4] + e[a * 4 + 1] * e[b * 4 + 1] + e[a * 4 + 2] * e[b * 4 + 2];
    const [xx, yy, zz, xy, xz, yz] = [dot(0, 0), dot(1, 1), dot(2, 2), dot(0, 1), dot(0, 2), dot(1, 2)];
    const size = (xx + yy + zz) / 3;
    const even = size * 1e-4;
    if (!(size > 0) || (Math.abs(xx - yy) < even && Math.abs(yy - zz) < even
            && Math.abs(xy) + Math.abs(xz) + Math.abs(yz) < even)) {
        return null;
    }
    const m = new THREE.Matrix3().set(xx, xy, xz, xy, yy, yz, xz, yz, zz).multiplyScalar(1 / size);
    return Math.abs(m.determinant()) < 1e-9 ? null : m.invert().elements.slice();
};

/**
 * Draw an avatar's parts in few pieces.
 *
 * @param {Object} THREE three.js.
 * @param {Object} group The avatar's group: whenever its matrices are brought up to date (each frame, before it is drawn),
 *     so is this.
 * @param {Object} options {skip: names of things whose meshes are left alone, layer(level, away): how far a part lying close
 *     over another comes towards the viewer, in steps of the depth buffer, for its level (userData.depthlevel) and distance,
 *     alone: meshes that draw themselves and are thinned out far away too (the face)}
 * @returns {Object} {sync(), setFull(on), isPlain(), apart(), dispose(), parts()}
 */
export const joinParts = (THREE, group, options = {}) => {
    const skip = new Set(options.skip || []);
    const layer = typeof options.layer === 'function' ? options.layer : () => 0;
    // The bones: always as many, so that a ghost's copy keeps them.
    const bones = Array.from({length: JOIN.parts}, () => null);
    const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    // The table: a column for each finish. Rough and metal in the green and the blue, as three.js reads them, and the glow.
    const table = () => {
        const t = new THREE.DataTexture(new Float32Array(JOIN.finishes * 4), JOIN.finishes, 1, THREE.RGBAFormat, THREE.FloatType);
        t.channel = 1;
        return t;
    };
    const finish = table();
    const glow = table();
    // What is joined: part by part (a mesh's run in one material), and the meshes that draw them by picture.
    let parts = [];
    const joined = new Map();
    const drawers = new Map();
    let shape = '';
    let over = false;
    // Materials found to be joinable (asked once each: what they are does not change).
    const checked = new WeakSet();
    const fit = (material, worn) => {
        const fits = joinable(material, worn);
        if (fits) {
            checked.add(material);
        }
        return fits;
    };
    // Where it was last looked at from.
    const eye = new THREE.Vector3();
    let near = 0;
    // Far away they are drawn plain, unless they are to stay full; seen: how large they looked at most since the last
    // frame (dotsAMetre()).
    let plain = false;
    let full = false;
    let seen = 0;
    const middle = new THREE.Vector3();
    const alone = new Map((options.alone || []).map((mesh) => [mesh, {own: null, far: null, version: ''}]));
    const spot = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const sphere = new THREE.Sphere();
    const all = new THREE.Box3();
    const box = new THREE.Box3();

    /**
     * Give a mesh its own drawing back.
     *
     * @param {Object} o THREE.Mesh
     */
    const release = (o) => {
        o.layers.mask = joined.get(o);
        delete o.userData.joined;
        joined.delete(o);
    };

    // Each frame as it is drawn: every part's matrix, and a part that lies close over another a little nearer to the viewer
    // (far away, where the depth buffer cannot tell them apart), as its polygon offset does when it draws itself.
    skeleton.update = () => {
        const o = group.matrixWorld.elements;
        parts.forEach((p, i) => {
            const e = matrix.copy(p.mesh.matrixWorld).elements;
            const level = p.mesh.userData.depthlevel || 0;
            if (near > 0 && level) {
                // Cloth that hangs is laid in the group's own frame: the person is not where that begins, but where they stand.
                const from = e[12] === o[12] && e[13] === o[13] && e[14] === o[14] ? middle : spot.set(e[12], e[13], e[14]);
                spot.subVectors(eye, from);
                const away = spot.length();
                const steps = layer(level, away);
                const out = steps * away / near / 16777216 + (plain ? liftOf(p.mesh.name, level) / Math.max(away, 1) : 0);
                if (out > 0 && away > 0) {
                    spot.multiplyScalar(out);
                    e[12] += spot.x;
                    e[13] += spot.y;
                    e[14] += spot.z;
                }
            }
            matrix.toArray(skeleton.boneMatrices, i * 16);
        });
        if (skeleton.boneTexture) {
            skeleton.boneTexture.needsUpdate = true;
        }
    };

    /**
     * The mesh that draws the parts with this picture on them, seen from the same sides (made once: what it wears meanwhile
     * stays on it).
     *
     * @param {Object|null} map THREE.Texture
     * @param {number} side The parts' own: a skull is seen from outside only, or a camera in it would look at its inside.
     * @returns {Object} {mesh, material, parts}
     */
    const drawerOf = (map, side) => {
        const key = (map ? map.uuid : '') + '|' + side;
        if (!drawers.has(key)) {
            const material = new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, map: map, roughness: 1,
                metalness: 1, roughnessMap: finish, metalnessMap: finish, emissive: 0xffffff, emissiveMap: glow,
                side: side});
            const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), material);
            mesh.name = 'joined';
            mesh.castShadow = false;
            mesh.bind(skeleton, new THREE.Matrix4());
            mesh.boundingSphere = new THREE.Sphere();
            // Measured by its parts, as before.
            mesh.boundingBox = new THREE.Box3();
            const drawer = {mesh: mesh, material: material, parts: []};
            // Rays go through a person's parts (who is asked for is found by where they stand).
            mesh.raycast = () => undefined;
            // The parts hear that they are drawn, and from where (a limb is swept finely near by; a plume swings).
            mesh.onBeforeRender = (renderer, scene, camera) => {
                eye.setFromMatrixPosition(camera.matrixWorld);
                near = camera.near || 0;
                seen = Math.max(seen, dotsAMetre(eye.distanceTo(middle), camera, pictureHeight(THREE, renderer, camera)));
                new Set(drawer.parts.filter((p) => p.shown).map((p) => p.mesh)).forEach((o) =>
                    o.onBeforeRender(renderer, scene, camera, o.geometry, null, null));
            };
            group.add(mesh);
            drawers.set(key, drawer);
        }
        return drawers.get(key);
    };

    /**
     * Take a drawer away.
     *
     * @param {string} key
     */
    const removeDrawer = (key) => {
        const drawer = drawers.get(key);
        drawer.mesh.removeFromParent();
        drawer.mesh.geometry.dispose();
        drawer.material.dispose();
        drawers.delete(key);
    };

    /**
     * The meshes there are now, in the order they come, and whether each is shown.
     *
     * @returns {Object[]} [{mesh, shown}]
     */
    const meshes = () => {
        const list = [];
        const walk = (o, shown) => {
            if (skip.has(o.name) || o.userData.vrroomCostume || o.userData.ghostdepth || o.name === 'joined') {
                return;
            }
            const seen = shown && o.visible;
            if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.renderOrder && o.geometry
                    && o.geometry.attributes.position && o.geometry.attributes.normal && o.geometry.drawRange.count === Infinity) {
                list.push({mesh: o, shown: seen});
            }
            o.children.forEach((child) => walk(child, seen));
        };
        group.children.forEach((child) => walk(child, true));
        return list;
    };

    /**
     * Lay the parts out: which there are, which mesh draws each, and where its vertices are in it.
     *
     * @param {Object[]} found meshes() that can be joined, with their runs.
     */
    const layOut = (found) => {
        parts = found.flatMap(({mesh, runs}) => runs.map((run, nth) => ({mesh: mesh, nth: nth, size: 0, at: 0, shown: false,
            geometry: null, versions: {}, look: [], influences: [], stretch: null})));
        drawers.forEach((drawer) => {
            drawer.parts = [];
        });
        let column = 0;
        parts.forEach((p, i) => {
            const run = runsOf(p.mesh)[p.nth];
            p.bone = i;
            p.column = column;
            column += columnsOf(run.material);
            p.size = spanOf(p.mesh.geometry, run.start, run.count).size;
            p.room = run.count;
            p.drawer = drawerOf(run.material.map || null, run.material.side);
            p.drawer.parts.push(p);
        });
        const now = new Set(found.map((f) => f.mesh));
        [...joined.keys()].filter((o) => !now.has(o)).forEach(release);
        now.forEach((o) => {
            if (!joined.has(o)) {
                joined.set(o, o.layers.mask);
                o.userData.joined = true;
            }
            o.layers.mask = 0;
        });
        [...drawers.keys()].filter((key) => !drawers.get(key).parts.length).forEach(removeDrawer);
        drawers.forEach((drawer) => {
            let size = 0;
            let room = 0;
            drawer.parts.forEach((p) => {
                p.at = size;
                size += p.size;
                room += p.room;
            });
            const geometry = new THREE.BufferGeometry();
            const add = (name, array, items, normalized = false) => geometry.setAttribute(name,
                new THREE.BufferAttribute(array, items, normalized));
            add('position', new Float32Array(size * 3), 3).attributes.position.setUsage(THREE.DynamicDrawUsage);
            add('normal', new Float32Array(size * 3), 3).attributes.normal.setUsage(THREE.DynamicDrawUsage);
            add('color', new Float32Array(size * 3), 3);
            if (drawer.material.map) {
                add('uv', new Float32Array(size * 2), 2);
            }
            const line = new Float32Array(size * 2).fill(0.5);
            const bone = new Uint8Array(size * 4);
            const weight = new Uint8Array(size * 4);
            drawer.parts.forEach((p) => {
                for (let v = p.at; v < p.at + p.size; v++) {
                    bone[v * 4] = p.bone;
                    weight[v * 4] = 255;
                }
            });
            add('uv1', line, 2);
            add('skinIndex', bone, 4);
            add('skinWeight', weight, 4, true);
            geometry.setIndex(new THREE.BufferAttribute(size > 65535 ? new Uint32Array(room) : new Uint16Array(room), 1));
            drawer.mesh.geometry.dispose();
            drawer.mesh.geometry = geometry;
            // A ghost's depth pass draws the same.
            drawer.mesh.children.filter((child) => child.userData.ghostdepth).forEach((child) => {
                child.geometry = geometry;
            });
            drawer.drawn = '';
        });
    };

    /**
     * Mark a part's stretch of an attribute as changed.
     *
     * @param {Object} attribute THREE.BufferAttribute
     * @param {Object} p Part.
     */
    const changed = (attribute, p) => {
        if (attribute.updateRanges.length > JOIN.parts) {
            // Not drawn for a while (behind the viewer): all of it, once.
            attribute.clearUpdateRanges();
            attribute.addUpdateRange(0, attribute.array.length);
        }
        attribute.addUpdateRange(p.at * attribute.itemSize, p.size * attribute.itemSize);
        attribute.needsUpdate = true;
    };

    /**
     * Write a part's points or normals: as they are, or with its morph targets' shares.
     *
     * @param {Object} p Part.
     * @param {string} name 'position' or 'normal'.
     * @param {Object} span spanOf() of its run.
     */
    const write = (p, name, span) => {
        const g = p.mesh.geometry;
        const from = g.attributes[name];
        const target = p.drawer.mesh.geometry.attributes[name];
        const to = target.array;
        const start = p.at * 3;
        const straight = from.isBufferAttribute && from.itemSize === 3 && from.array instanceof Float32Array;
        if (straight) {
            to.set(from.array.subarray(span.first * 3, (span.first + span.size) * 3), start);
        } else {
            for (let v = 0; v < span.size; v++) {
                to[start + v * 3] = from.getX(span.first + v);
                to[start + v * 3 + 1] = from.getY(span.first + v);
                to[start + v * 3 + 2] = from.getZ(span.first + v);
            }
        }
        const morphs = g.morphAttributes[name];
        const shares = p.influences;
        if (morphs && shares.some((w) => w)) {
            const rest = g.morphTargetsRelative ? 1 : 1 - shares.reduce((sum, w) => sum + w, 0);
            for (let i = 0; i < span.size * 3; i++) {
                to[start + i] *= rest;
            }
            morphs.forEach((morph, k) => {
                const w = shares[k] || 0;
                const size = w ? span.size : 0;
                for (let v = 0; v < size; v++) {
                    to[start + v * 3] += w * morph.getX(span.first + v);
                    to[start + v * 3 + 1] += w * morph.getY(span.first + v);
                    to[start + v * 3 + 2] += w * morph.getZ(span.first + v);
                }
            });
        }
        if (name === 'position' && p.swell) {
            // Cloth that stands off the arm (a sleeve's cut): so far at each place along it, outwards.
            const last = p.swell.length - 1;
            for (let v = span.first; v < span.first + span.size; v++) {
                const along = Math.max(0, Math.min(1, g.attributes.uv.getY(v))) * last;
                const k = Math.min(last - 1, Math.floor(along));
                const by = p.swell[k] + (p.swell[k + 1] - p.swell[k]) * (along - k);
                const x = g.attributes.normal.getX(v);
                const y = g.attributes.normal.getY(v);
                const z = g.attributes.normal.getZ(v);
                const share = by / (Math.sqrt(x * x + y * y + z * z) || 1);
                const i = start + (v - span.first) * 3;
                to[i] += x * share;
                to[i + 1] += y * share;
                to[i + 2] += z * share;
            }
        }
        const s = name === 'normal' ? p.stretch : null;
        const end = s ? start + span.size * 3 : start;
        for (let i = start; i < end; i += 3) {
            const [x, y, z] = [to[i], to[i + 1], to[i + 2]];
            to[i] = s[0] * x + s[3] * y + s[6] * z;
            to[i + 1] = s[1] * x + s[4] * y + s[7] * z;
            to[i + 2] = s[2] * x + s[5] * y + s[8] * z;
        }
        changed(target, p);
    };

    /**
     * Write a part's colour, finish and glow.
     *
     * @param {Object} p Part.
     * @param {Object} m Its material.
     * @param {Object} span spanOf() of its run.
     */
    const paint = (p, m, span) => {
        const own = m.vertexColors ? p.mesh.geometry.attributes.color : null;
        const target = p.drawer.mesh.geometry.attributes.color;
        for (let v = 0; v < span.size; v++) {
            const i = (p.at + v) * 3;
            target.array[i] = m.color.r * (own ? own.getX(span.first + v) : 1);
            target.array[i + 1] = m.color.g * (own ? own.getY(span.first + v) : 1);
            target.array[i + 2] = m.color.b * (own ? own.getZ(span.first + v) : 1);
        }
        changed(target, p);
        const shine = m.emissiveIntensity;
        const many = finishesOf(m);
        const columns = columnsOf(m);
        for (let k = 0; k < columns; k++) {
            const [rough, metal] = many ? [many.image.data[k * 4 + 1] / 255, many.image.data[k * 4 + 2] / 255] : [1, 1];
            finish.image.data.set([1, m.roughness * rough, m.metalness * metal, 1], (p.column + k) * 4);
            glow.image.data.set([m.emissive.r * shine, m.emissive.g * shine, m.emissive.b * shine, 1], (p.column + k) * 4);
        }
        const line = p.drawer.mesh.geometry.attributes.uv1;
        for (let v = 0; v < span.size; v++) {
            const k = many ? Math.max(0, Math.min(columns - 1, Math.floor(p.mesh.geometry.attributes.uv.getX(span.first + v)
                * columns))) : 0;
            line.setX(p.at + v, (p.column + k + 0.5) / JOIN.finishes);
        }
        changed(line, p);
        finish.needsUpdate = true;
        glow.needsUpdate = true;
    };

    /**
     * Note how a part is bent (its morph targets), swollen and stretched now.
     *
     * @param {Object} p Part.
     * @param {Object} m Its material.
     * @returns {Object} {points, normals}: whether they are to be written anew for it
     */
    const bend = (p, m) => {
        const influences = p.mesh.morphTargetInfluences || [];
        const bent = influences.length !== p.influences.length || influences.some((w, i) => w !== p.influences[i]);
        if (bent) {
            p.influences = influences.slice();
        }
        const swell = m.displacementMap ? m.userData.swell : null;
        const swollen = swell !== p.swell;
        p.swell = swell;
        const stretch = stretchOf(THREE, p.mesh.matrixWorld);
        const pulled = !stretch !== !p.stretch || (!!stretch && stretch.some((x, i) =>
            Math.abs(x - p.stretch[i]) > JOIN.stretch));
        if (pulled) {
            p.stretch = stretch;
        }
        return {points: bent || swollen, normals: bent || pulled};
    };

    /**
     * Whether an attribute of a part was written since it was last asked.
     *
     * @param {Object} p Part.
     * @param {string} name Attribute.
     * @returns {boolean}
     */
    const written = (p, name) => {
        const version = p.geometry.attributes[name].version;
        const since = p.versions[name] !== version;
        p.versions[name] = version;
        return since;
    };

    /**
     * Bring one part up to date: only what changed since.
     *
     * @param {Object} p Part.
     * @param {Object} run Its run now.
     */
    const refresh = (p, run) => {
        const g = p.mesh.geometry;
        const span = spanOf(g, run.start, run.count);
        const m = run.material;
        const fresh = p.geometry !== g || p.first !== span.first;
        p.geometry = g;
        p.first = span.first;
        const bent = bend(p, m);
        if (written(p, 'position') || fresh || bent.points) {
            write(p, 'position', span);
        }
        if (written(p, 'normal') || fresh || bent.normals) {
            write(p, 'normal', span);
        }
        const uv = p.drawer.mesh.geometry.attributes.uv;
        if (uv && g.attributes.uv && (written(p, 'uv') || fresh)) {
            for (let k = 0; k < span.size; k++) {
                uv.setXY(p.at + k, g.attributes.uv.getX(span.first + k), g.attributes.uv.getY(span.first + k));
            }
            changed(uv, p);
        }
        const look = [m.color.r, m.color.g, m.color.b, m.roughness, m.metalness, m.emissive.r, m.emissive.g, m.emissive.b,
            m.emissiveIntensity, m.roughnessMap, m.vertexColors && g.attributes.color ? g.attributes.color.version : -1];
        if (fresh || look.some((x, i) => x !== p.look[i])) {
            p.look = look;
            paint(p, m, span);
        }
    };

    /**
     * Which triangles are drawn: those of the parts shown, turned over for a part that is mirrored.
     *
     * @param {Object} drawer
     */
    const pick = (drawer) => {
        const shown = drawer.parts.filter((p) => p.shown);
        const key = shown.map((p) => [p.bone, p.geometry.id, p.run.start, p.run.count,
            p.geometry.index ? p.geometry.index.version : '', !!p.plain, p.mesh.matrixWorld.determinant() < 0].join(':')).join();
        if (key === drawer.drawn) {
            return;
        }
        drawer.drawn = key;
        const index = drawer.mesh.geometry.index;
        let n = 0;
        shown.forEach((p) => {
            const own = p.geometry.index;
            const off = p.at - p.first;
            const last = p.mesh.matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
            const some = p.plain || [];
            for (let i = 0; i < some.length; i += 3) {
                index.array[n] = some[i] + off;
                index.array[n + 1] = some[i + last[1]] + off;
                index.array[n + 2] = some[i + last[2]] + off;
                n += 3;
            }
            const end = p.plain ? 0 : p.run.start + p.run.count;
            for (let i = p.run.start; i + 2 < end; i += 3) {
                index.array[n] = (own ? own.array[i] : i) + off;
                index.array[n + 1] = (own ? own.array[i + last[1]] : i + last[1]) + off;
                index.array[n + 2] = (own ? own.array[i + last[2]] : i + last[2]) + off;
                n += 3;
            }
        });
        index.clearUpdateRanges();
        index.addUpdateRange(0, n);
        index.needsUpdate = true;
        drawer.mesh.geometry.setDrawRange(0, n);
        drawer.mesh.visible = n > 0;
    };

    /**
     * Where the person is, for what is behind the viewer not to be drawn: round every part's own bounds.
     */
    const measure = () => {
        all.makeEmpty();
        const done = new Set();
        parts.forEach((p) => {
            if (!p.shown || !p.mesh.frustumCulled || done.has(p.mesh)) {
                return;
            }
            done.add(p.mesh);
            if (!p.geometry.boundingSphere) {
                p.geometry.computeBoundingSphere();
            }
            sphere.copy(p.geometry.boundingSphere).applyMatrix4(p.mesh.matrixWorld);
            if (sphere.radius >= 0) {
                all.union(sphere.getBoundingBox(box));
            }
        });
        if (all.isEmpty()) {
            sphere.center.set(0, 0, 0);
            sphere.radius = Infinity;
            middle.setFromMatrixPosition(group.matrixWorld);
        } else {
            all.expandByScalar(JOIN.pad).getBoundingSphere(sphere);
            middle.copy(sphere.center);
            sphere.applyMatrix4(matrix.copy(group.matrixWorld).invert());
        }
        drawers.forEach((drawer) => drawer.mesh.boundingSphere.copy(sphere));
    };

    /**
     * Draw what draws itself (the face) plain too, or fully again.
     *
     * @param {Object} mesh THREE.Mesh
     * @param {Object} kept {own: its geometry, far: the plain one or null, version}
     */
    const thin = (mesh, kept) => {
        if (mesh.geometry !== kept.far) {
            // Another shape of head since: a face of its own.
            if (kept.own !== mesh.geometry && kept.far) {
                kept.far.dispose();
                kept.far = null;
            }
            kept.own = mesh.geometry;
        }
        if (!kept.far && mesh.visible && !Array.isArray(mesh.material)) {
            const count = (kept.own.index || kept.own.attributes.position).count;
            const some = plainRun(kept.own, 0, count, mesh.matrixWorld.elements, mesh.name);
            if (some) {
                kept.far = new THREE.BufferGeometry();
                Object.entries(kept.own.attributes).forEach(([name, attribute]) => kept.far.setAttribute(name, attribute));
                kept.far.setIndex(some);
            }
        }
        mesh.geometry = plain && kept.far ? kept.far : kept.own;
    };

    /** Whether they are far enough away now to be drawn plain, and which of their parts are ready for it. */
    const choose = () => {
        if (full) {
            plain = false;
        } else if (seen > 0) {
            plain = isPlain(plain, seen);
        }
        seen = 0;
        workOn();
        parts.forEach((p) => {
            // Asked for near by too: it is worked out before they walk off.
            const list = p.shown ? plainRun(p.geometry, p.run.start, p.run.count, p.mesh.matrixWorld.elements,
                nameOf(p.mesh)) : null;
            p.plain = plain ? list : null;
        });
        alone.forEach((kept, mesh) => thin(mesh, kept));
    };

    /** Bring it all up to date with the parts. Cheap when nothing changed. */
    const sync = () => {
        if (over || !group.visible) {
            return;
        }
        let count = 0;
        let columns = 0;
        const found = meshes().map((one) => Object.assign(one, {runs: runsOf(one.mesh)})).filter(({mesh, runs}) => {
            const worn = joined.has(mesh);
            const fits = runs.length > 0 && runs.every((run) => (worn && checked.has(run.material)) || fit(run.material, worn))
                && count + runs.length <= JOIN.parts
                && columns + runs.reduce((n, run) => n + columnsOf(run.material), 0) <= JOIN.finishes;
            count += fits ? runs.length : 0;
            columns += fits ? runs.reduce((n, run) => n + columnsOf(run.material), 0) : 0;
            return fits;
        });
        const now = found.map(({mesh, runs}) => mesh.id + ':' + runs.map((run) =>
            [run.material.map ? run.material.map.uuid : '', run.material.side, columnsOf(run.material)].join('*'))
            .join('/')).join();
        let i = 0;
        const small = () => found.some(({mesh, runs}) => runs.some((run) => {
            const p = parts[i++];
            return spanOf(mesh.geometry, run.start, run.count).size > p.size || run.count > p.room;
        }));
        if (now !== shape || small()) {
            shape = now;
            layOut(found);
        }
        i = 0;
        found.forEach(({shown, runs}) => runs.forEach((run) => {
            const p = parts[i++];
            p.run = run;
            p.shown = shown && run.material.visible;
            refresh(p, run);
        }));
        choose();
        drawers.forEach(pick);
        measure();
    };

    // Whenever its matrices are made: after everything that moves it, and before it is drawn.
    const own = group.updateMatrixWorld;
    group.updateMatrixWorld = function(force) {
        own.call(this, force);
        sync();
    };

    const apart = () => {
        [...joined.keys()].forEach(release);
        [...drawers.keys()].forEach(removeDrawer);
        parts = [];
        shape = '';
        plain = false;
        alone.forEach((kept, mesh) => thin(mesh, kept));
    };

    return {
        sync: sync,

        /** @returns {Object[]} What is joined now [{mesh, shown}], a part for each material of a mesh. */
        parts: () => parts.map((p) => ({mesh: p.mesh, shown: p.shown})),

        /**
         * Always draw them fully, however far away: somebody one is talking to.
         *
         * @param {boolean} on
         */
        setFull(on) {
            full = !!on;
        },

        /** @returns {boolean} Whether they are drawn plain now. */
        isPlain: () => plain,

        /** Every part draws itself again (until the next sync()). */
        apart: apart,

        /** The end of it: every part draws itself again, and nothing is kept. */
        dispose() {
            if (over) {
                return;
            }
            over = true;
            group.updateMatrixWorld = own;
            apart();
            alone.forEach((kept) => kept.far && kept.far.dispose());
            skeleton.dispose();
            finish.dispose();
            glow.dispose();
        },
    };
};
