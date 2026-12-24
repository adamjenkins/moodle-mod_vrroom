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
 * An exhibit's look tools (DESIGN-exhibit-framework-BUILD section 3, slice 3): the cutaway, x-ray and explode, and
 * the highlight of a part. Each is a pure function of the exhibit's shared record, so every browser shows the same.
 *
 * - Cutaway: the meshes of every part not kept whole get copies of their materials clipped by one plane along the
 *   exhibit's own axis (the part beyond the plane's offset goes); each also draws its back faces in the flat cap
 *   colour (the back-face cap), so a cut closed part reads as solid from outside. Parts that are not closed show
 *   gaps (the package reader warns of them). The cut stays on a part that moves apart: each part has its own copy of
 *   the plane, moved with it ("cut open, then pull apart").
 * - X-ray: the meshes of a layer marked xray get see-through copies of their materials, drawn after the solid ones.
 * - Explode: after the animation has set its frame, each part listed moves dir · dist · e(a) from where it is, a the
 *   shared amount 0..1, eased; staged parts move one after another.
 *
 * @module     vrroomruntime_builtin/exhibittools
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Opacity of a see-through layer. */
const XRAY_OPACITY = 0.22;

/** @var {number[]} The glow of a highlighted part (rgb). */
const GLOW = [0.45, 0.36, 0.1];

/** @var {number[]} The light that passes over a part of a phenomenon when it is chosen or pointed at: how bright, how long (ms). */
const PULSE = [0.35, 500];

/**
 * Eased amount: slow at both ends.
 *
 * @param {number} t 0..1
 * @returns {number}
 */
export const ease = (t) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
};

/**
 * Whether an object and all it hangs on is shown. What rests (vrroomResting: a copy is drawn in its place) counts as shown.
 *
 * @param {Object} object
 * @returns {boolean}
 */
export const isShown = (object) => {
    for (let o = object; o; o = o.parent) {
        if (o.visible === false && !o.userData.vrroomResting) {
            return false;
        }
    }
    return true;
};

/**
 * Whether one sees what a ray has met: it and all it hangs on are shown, and it is not cut away there.
 *
 * @param {Object} hit A raycaster's hit.
 * @returns {boolean}
 */
export const isMet = (hit) => {
    if (!isShown(hit.object)) {
        return false;
    }
    return ![].concat(hit.object.material || []).some((m) => (m.clippingPlanes || [])
        .some((plane) => plane.distanceToPoint(hit.point) < -1e-4));
};

/**
 * What a ray means, of what it has met in one exhibit: the first thing one sees that has not been made see-through; if there is
 * nothing else, that.
 *
 * @param {Object[]} hits A raycaster's hits, the nearest first.
 * @returns {Object|undefined}
 */
export const meant = (hits) => {
    const seen = hits.filter(isMet);
    return seen.find((hit) => !hit.object.userData.vrroomXray) || seen[0];
};

/**
 * How far one part of n has moved apart at amount a: together, all at once; staged, each in its own share of a.
 *
 * @param {number} a The shared amount 0..1.
 * @param {number} k The part's place in the list.
 * @param {number} n How many parts move.
 * @param {string} order together or staged.
 * @returns {number} 0..1, eased.
 */
export const apart = (a, k, n, order) => (order === 'staged' && n > 1 ? ease(a * n - k) : ease(a));

/**
 * Whether bit i of a mask is set (arithmetic: masks hold at most 8 layers).
 *
 * @param {number} mask The mask.
 * @param {number} i The bit.
 * @returns {boolean}
 */
const bit = (mask, i) => Math.floor(mask / Math.pow(2, i)) % 2 === 1;

/**
 * Create the tools for a renderer.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|null} renderer The renderer (clipping is switched on there the first time an exhibit is cut).
 * @returns {Object} {setup(x), apply(x, record, hovered), update(x, record)}
 */
export const createTools = (THREE, renderer) => {
    const axisOf = (axis) => new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const shift = new THREE.Vector3();

    /**
     * A material (or list) for a mesh's state, made once per state.
     *
     * @param {Object} m The mesh's record.
     * @param {Object} x The exhibit.
     * @param {boolean} see See-through.
     * @param {boolean} cut Clipped.
     * @returns {Object|Object[]}
     */
    const materialOf = (m, x, see, cut) => {
        const key = `${see ? 1 : 0}${cut ? 1 : 0}`;
        if (key === '00') {
            return m.orig;
        }
        if (!m.mats[key]) {
            const make = (material) => {
                const copy = material.clone();
                if (see) {
                    copy.transparent = true;
                    copy.opacity = XRAY_OPACITY;
                    copy.depthWrite = false;
                }
                if (cut) {
                    copy.clippingPlanes = [m.plane];
                    copy.clipShadows = true;
                }
                return copy;
            };
            m.mats[key] = Array.isArray(m.orig) ? m.orig.map(make) : make(m.orig);
        }
        return m.mats[key];
    };

    return {
        /**
         * Set an exhibit's tools up: each mesh with its part, layer, own materials and whether it may be cut; the
         * plane; the parts that move apart with where they rest.
         *
         * @param {Object} x The exhibit (model, parts, ex).
         */
        setup(x) {
            const cut = x.ex.cut || null;
            const keep = cut ? cut.keep || [] : [];
            x.plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
            // Each part's own copy of the plane (moved with the part when it moves apart); -1: the rest of the model.
            x.planes = new Map([[-1, x.plane]]);
            x.meshes = [];
            x.model.traverse((mesh) => {
                if (!mesh.isMesh || mesh.userData.plain) {
                    // (userData.plain: what a module draws that is no part of the thing, a handle or an arrow: never cut.)
                    return;
                }
                let index = -1;
                for (let o = mesh; o && o !== x.model && index < 0; o = o.parent) {
                    index = x.parts.findIndex((p) => p.object === o);
                }
                const part = index >= 0 ? x.parts[index] : null;
                if (!part) {
                    // Not a named part: its own materials too, so a cut never touches a shared one.
                    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
                }
                if (!x.planes.has(index)) {
                    x.planes.set(index, new THREE.Plane(new THREE.Vector3(0, 0, -1), 0));
                }
                x.meshes.push({mesh: mesh, orig: mesh.material, mats: {}, part: index, plane: x.planes.get(index),
                    layer: part ? (x.ex.layers || []).findIndex((l) => l.id === part.layer) : -1,
                    cuttable: !!cut && !(part && keep.includes(part.node)), cap: null});
            });
            const animated = new Set();
            (x.clips || []).forEach((clip) => clip.tracks.forEach((track) => {
                if (/\.position$/.test(track.name)) {
                    animated.add(track.name.replace(/\.position$/, ''));
                }
            }));
            const explode = x.ex.explode || null;
            x.moves = explode ? Object.keys(explode.parts).map((node) => {
                const part = x.parts.find((p) => p.node === node);
                const object = part ? part.object : null;
                return object ? {object: object, rest: object.position.clone(), animated: animated.has(object.name),
                    part: x.parts.indexOf(part), dir: new THREE.Vector3().fromArray(explode.parts[node].dir),
                    dist: explode.parts[node].dist} : null;
            }).filter((m) => m) : [];
        },

        /**
         * Light passes over the part of a phenomenon that was chosen or pointed at last; after half a second it is as it was.
         *
         * @param {Object} x The exhibit ({pulse: {part, at}}).
         */
        shine(x) {
            if (!x.pulse || !(x.pulse.part >= 0)) {
                return;
            }
            const share = (performance.now() - x.pulse.at) / PULSE[1];
            const light = share < 1 ? PULSE[0] * Math.sin(Math.PI * share) : 0;
            x.meshes.filter((m) => m.part === x.pulse.part).forEach((m) => [].concat(m.mesh.material).forEach((material) => {
                if (material.emissive) {
                    material.emissive.setScalar(light);
                }
            }));
            if (share >= 1) {
                x.pulse.part = -1;
            }
        },

        /**
         * Give every mesh the materials its state needs: see-through, cut (with its cap), lit when highlighted.
         *
         * @param {Object} x The exhibit.
         * @param {Object} r Its record ({plane, xray, highlight}).
         * @param {number} hovered The part under the pointer, or -1.
         */
        apply(x, r, hovered) {
            // Colours tell the parts of a phenomenon apart (a pole, hot and cold): light passes over a part, no more.
            const passing = !!x.sim && !!x.ex.time && !!x.ex.time.bysim;
            if (passing) {
                const last = x.pulse || {highlight: -1, hovered: -1, part: -1, at: 0};
                const next = [[r.highlight, last.highlight], [hovered, last.hovered]].filter(([is, was]) => is >= 0 && is !== was);
                x.pulse = {highlight: r.highlight, hovered: hovered, part: next.length ? next[0][0] : last.part,
                    at: next.length ? performance.now() : last.at};
            }
            const layers = x.ex.layers || [];
            const cutting = r.plane !== null && r.plane !== undefined && !!x.ex.cut;
            if (cutting && renderer && !renderer.localClippingEnabled) {
                renderer.localClippingEnabled = true;
            }
            x.meshes.forEach((m) => {
                const see = m.layer >= 0 && !!layers[m.layer] && layers[m.layer].xray && bit(r.xray || 0, m.layer);
                const cut = cutting && m.cuttable;
                m.mesh.material = materialOf(m, x, see, cut);
                m.mesh.renderOrder = see ? 1 : 0;
                m.mesh.userData.vrroomXray = see;
                if (cut && !m.cap) {
                    const flat = new THREE.MeshBasicMaterial({color: new THREE.Color(x.ex.cut.cap || '#c0392b'),
                        side: THREE.BackSide, clippingPlanes: [m.plane]});
                    if (m.mesh.isInstancedMesh) {
                        // Many in one piece: the caps stand where they do.
                        m.cap = new THREE.InstancedMesh(m.mesh.geometry, flat, m.mesh.instanceMatrix.count);
                        m.cap.instanceMatrix = m.mesh.instanceMatrix;
                        m.cap.frustumCulled = false;
                        m.cap.onBeforeRender = () => {
                            m.cap.count = m.mesh.count;
                        };
                    } else {
                        m.cap = new THREE.Mesh(m.mesh.geometry, flat);
                        if (m.mesh.morphTargetInfluences) {
                            // A shape that moves between key shapes: the cut face moves with it.
                            m.cap.morphTargetInfluences = m.mesh.morphTargetInfluences;
                        }
                    }
                    m.cap.name = 'vrroom-exhibit-cap';
                    // One points at a cut face as at its part.
                    const {cap} = m;
                    const cast = cap.raycast;
                    cap.raycast = (...ray) => (cap.visible ? cast.apply(cap, ray) : undefined);
                    m.mesh.add(m.cap);
                }
                if (m.cap) {
                    m.cap.visible = cut && !see;
                }
                const glow = m.part >= 0 && (m.part === r.highlight || m.part === hovered);
                (Array.isArray(m.mesh.material) ? m.mesh.material : [m.mesh.material]).forEach((material) => {
                    if (material.emissive && passing) {
                        material.emissive.setScalar(0);
                    } else if (material.emissive) {
                        material.emissive.setRGB(glow ? GLOW[0] : 0, glow ? GLOW[1] : 0, glow ? GLOW[2] : 0);
                    }
                });
            });
            this.shine(x);
        },

        /**
         * After the animation set its frame: the plane where the record has it, and the parts moved apart.
         *
         * @param {Object} x The exhibit.
         * @param {Object} r Its record ({plane, explode}).
         */
        update(x, r) {
            const cut = x.ex.cut;
            if (cut && r.plane !== null && r.plane !== undefined) {
                const axis = axisOf(cut.planes[0].axis);
                const mount = x.model.parent || x.model;
                mount.updateMatrixWorld(true);
                // The plane keeps what lies below the offset along the axis: its normal points back along it.
                point.copy(axis).multiplyScalar(r.plane);
                mount.localToWorld(point);
                mount.getWorldQuaternion(quaternion);
                normal.copy(axis).negate().applyQuaternion(quaternion);
                x.plane.setFromNormalAndCoplanarPoint(normal, point);
                x.planes.forEach((plane) => plane.copy(x.plane));
            }
            const order = x.ex.explode ? x.ex.explode.order : 'together';
            const a = Number(r.explode) || 0;
            x.moves.forEach((move, k) => {
                if (!move.animated) {
                    move.object.position.copy(move.rest);
                }
                const e = apart(a, k, x.moves.length, order);
                if (e > 0) {
                    move.object.position.addScaledVector(move.dir, move.dist * e);
                    // The part's cut moves with it: its plane shifted by the part's move, in the world.
                    const plane = x.planes.get(move.part);
                    if (plane && move.object.parent) {
                        // (transformDirection gives a unit vector: the length comes after it.)
                        shift.copy(move.dir).transformDirection(move.object.parent.matrixWorld).multiplyScalar(move.dist * e);
                        plane.translate(shift);
                    }
                }
            });
        },
    };
};
