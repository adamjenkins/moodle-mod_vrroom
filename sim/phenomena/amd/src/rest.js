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
 * A phenomenon at rest: the picture as it stands now, in a few drawn pieces, for as long as nobody is near.
 *
 * All that shows is copied into one piece for each kind of surface (dull or metal, see-through, shining by itself; cut or not), each
 * point with its colour. So it looks the same, cut and see-through layers too, but costs a tenth to draw. The copying is spread
 * over many frames. What has a picture on it, and lines, are taken over as they are: a drawn piece each.
 *
 * @module     vrroomsim_phenomena/rest
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The most a frame gives to the copying (ms). */
const MOST = 2;

/** @var {number} After how many points the time is looked at. */
const LOOK = 400;

/** @var {number} From here on a surface counts as metal. */
const METAL = 0.3;

/**
 * Whether an object can be copied point by point.
 *
 * @param {Object} o
 * @returns {boolean}
 */
const plain = (o) => o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.material.map;

/**
 * Which piece a surface belongs to.
 *
 * @param {Object} m Its material.
 * @returns {string}
 */
const kind = (m) => [m.isMeshBasicMaterial ? 'light' : 'lit', m.side, m.transparent ? Math.round(m.opacity * 10) : 'solid',
    m.metalness >= METAL ? 'metal' : 'dull', (m.clippingPlanes || []).length].join('|');

/**
 * What stands now, copied: a generator, so that it can be done a little at a time.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} stage The group the phenomenon is drawn in.
 * @param {Object} group Where the copy goes.
 * @yields {undefined}
 */
// eslint-disable-next-line complexity
const copying = function* (THREE, stage, group) {
    stage.updateWorldMatrix(true, true);
    const home = stage.matrixWorld.clone().invert();
    const kinds = new Map();
    stage.traverseVisible((o) => {
        if (plain(o)) {
            const key = kind(o.material);
            const times = o.isInstancedMesh ? o.count : 1;
            const points = o.geometry.attributes.position.count;
            const at = kinds.get(key) || {material: o.material, list: [], points: 0, corners: 0, rough: 0};
            at.list.push({o, times, matrix: home.clone().multiply(o.matrixWorld)});
            at.points += points * times;
            at.corners += (o.geometry.index ? o.geometry.index.count : points) * times;
            at.rough += (o.material.roughness || 0) * points * times;
            kinds.set(key, at);
        } else if (o.isMesh || o.isLine || o.isPoints || o.isSprite) {
            const same = o.clone(false);
            same.matrixAutoUpdate = false;
            same.matrix.copy(home).multiply(o.matrixWorld);
            same.userData.shared = true;
            group.add(same);
        }
    });
    const [at, side, moved] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [colour, tint, own] = [new THREE.Color(), new THREE.Color(), new THREE.Matrix4()];
    const turn = new THREE.Matrix3();
    let done = 0;
    // A point (or its normal) where the shape's key shapes have it now.
    const where = (into, o, name, i) => {
        into.fromBufferAttribute(o.geometry.attributes[name], i);
        const shapes = o.geometry.morphAttributes[name];
        const weights = o.morphTargetInfluences;
        if (shapes && weights) {
            const from = side.copy(into);
            shapes.forEach((shape, k) => {
                if (weights[k]) {
                    moved.fromBufferAttribute(shape, i);
                    into.addScaledVector(o.geometry.morphTargetsRelative ? moved : moved.sub(from), weights[k]);
                }
            });
        }
        return into;
    };
    for (const one of kinds.values()) {
        const [position, normal, colours] = [0, 1, 2].map(() => new Float32Array(one.points * 3));
        const corners = new Uint32Array(one.corners);
        let [first, corner] = [0, 0];
        for (const {o, times, matrix} of one.list) {
            const g = o.geometry;
            const count = g.attributes.position.count;
            for (let n = 0; n < times; n++) {
                own.copy(matrix);
                if (o.isInstancedMesh) {
                    o.getMatrixAt(n, moveOf(THREE));
                    own.multiply(moveOf(THREE));
                }
                turn.getNormalMatrix(own);
                tint.copy(o.material.color);
                if (o.instanceColor) {
                    tint.multiply(colour.fromBufferAttribute(o.instanceColor, n));
                }
                for (let i = 0; i < count; i++) {
                    where(at, o, 'position', i).applyMatrix4(own).toArray(position, (first + i) * 3);
                    if (g.attributes.normal) {
                        where(at, o, 'normal', i).applyMatrix3(turn).normalize().toArray(normal, (first + i) * 3);
                    }
                    colour.copy(tint);
                    if (o.material.vertexColors && g.attributes.color) {
                        colour.multiply(new THREE.Color().fromBufferAttribute(g.attributes.color, i));
                    }
                    colour.toArray(colours, (first + i) * 3);
                    done++;
                    if (done % LOOK === 0) {
                        yield;
                    }
                }
                const sides = g.index ? g.index.count : count;
                for (let i = 0; i < sides; i++) {
                    corners[corner++] = first + (g.index ? g.index.getX(i) : i);
                }
                first += count;
            }
        }
        const geometry = new THREE.BufferGeometry();
        [['position', position], ['normal', normal], ['color', colours]].forEach(([name, list]) =>
            geometry.setAttribute(name, new THREE.BufferAttribute(list, 3)));
        geometry.setIndex(new THREE.BufferAttribute(corners, 1));
        geometry.computeBoundingSphere();
        const material = one.material.clone();
        // (A clone has its own copies of the planes; the cut goes on moving with the exhibit's.)
        material.clippingPlanes = one.material.clippingPlanes;
        material.vertexColors = true;
        material.color.set(0xffffff);
        if (material.emissive) {
            material.emissive.set(0);
            material.roughness = one.points ? one.rough / one.points : material.roughness;
        }
        const piece = new THREE.Mesh(geometry, material);
        piece.renderOrder = one.list[0].o.renderOrder;
        group.add(piece);
        yield;
    }
};

let moving = null;

/**
 * A matrix to read into, the same each time.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object}
 */
const moveOf = (THREE) => {
    moving = moving || new THREE.Matrix4();
    return moving;
};

/**
 * The rest of a phenomenon.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} parent The exhibit's frame.
 * @param {Object} stage The group in it that the phenomenon is drawn in: hidden while it rests (its parts can be pointed at
 *     all the same).
 * @returns {Object} {step(now), wake(), resting(), dispose()}
 */
export const createRest = (THREE, parent, stage) => {
    let group = null;
    let work = null;
    const wake = () => {
        stage.visible = true;
        work = null;
        if (group) {
            parent.remove(group);
            group.children.filter((o) => !o.userData.shared).forEach((o) => {
                o.geometry.dispose();
                o.material.dispose();
            });
            group = null;
        }
    };
    return {
        /**
         * Go on falling asleep, for a moment. What is copied must not move meanwhile.
         *
         * @param {Function} [clock] () → ms
         */
        step(clock = () => performance.now()) {
            if (group && !work) {
                return;
            }
            if (!group) {
                group = new THREE.Group();
                group.name = 'vrroomsim-phenomena-rest';
                work = copying(THREE, stage, group);
            }
            const until = clock() + MOST;
            do {
                if (work.next().done) {
                    work = null;
                    group.traverse((o) => {
                        o.raycast = () => undefined;
                    });
                    parent.add(group);
                    stage.visible = false;
                    return;
                }
            } while (clock() < until);
        },
        wake: wake,
        resting: () => !!group && !work,
        dispose: wake,
    };
};
