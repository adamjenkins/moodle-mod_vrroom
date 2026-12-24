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
 * The toolbox of the phenomena's pictures: materials, closed shapes, streams of small bodies, arrows and the parts' names.
 *
 * What is to be cut open must be closed: the cut face is drawn from a shape's inner sides (exhibittools.js). All shapes made
 * here are, except tube() and what is said to be flat.
 *
 * @module     vrroomsim_phenomena/kit
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {isMet} from 'vrroomruntime_builtin/exhibittools';

/** @var {string} Where the models are (sim/phenomena/models). */
const MODELS = '/mod/vrroom/sim/phenomena/models/';

/** @var {RegExp} A model's file. */
const FILE = /^[a-z][a-z0-9_-]*\.glb$/;

/** @var {number} How high a part's name is written (m). */
const TAG = 0.05;

/** @var {number} The colour of the name of the part one has chosen: the part itself keeps its own. */
const CHOSEN = 0xffc107;

/** @var {number} From farther than so (m) names grow, to be read from 3 m as well, up to so many times. */
const LEGIBLE = {from: 1.8, most: 2};

/** @var {number} How deep in something else the end of a name's line may lie, and it still counts as seen (m). */
const DEPTH = 0.03;

/** @var {number} So often one of the names is looked at, whether its part is seen from here (ms). */
const LOOK_EVERY = 60;

/**
 * Several shapes as one drawn piece.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} parts BufferGeometries, where they are to be; they are disposed of.
 * @returns {Object} One BufferGeometry: positions and normals, and colours if every part has them.
 */
export const join = (THREE, parts) => {
    const joined = new THREE.BufferGeometry();
    ['position', 'normal'].concat(parts.every((p) => p.attributes.color) ? ['color'] : []).forEach((name) => {
        const size = parts[0].attributes[name].itemSize;
        const all = new Float32Array(parts.reduce((n, p) => n + p.attributes[name].count * size, 0));
        let at = 0;
        parts.forEach((p) => {
            all.set(p.attributes[name].array, at);
            at += p.attributes[name].count * size;
        });
        joined.setAttribute(name, new THREE.BufferAttribute(all, size));
    });
    const corners = [];
    let first = 0;
    parts.forEach((p) => {
        const count = p.attributes.position.count;
        for (let i = 0; i < (p.index ? p.index.count : count); i++) {
            corners.push(first + (p.index ? p.index.getX(i) : i));
        }
        first += count;
        p.dispose();
    });
    joined.setIndex(corners);
    return joined;
};

/**
 * Whether there is something to see in a part: a shown mesh, or a shown line.
 *
 * @param {Object} node
 * @returns {boolean}
 */
const isDrawn = (node) => node.visible && ((!!node.isMesh && node.count !== 0) || !!node.isLine || node.children.some(isDrawn));

/**
 * The toolbox.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object}
 */
export const createKit = (THREE) => {
    const paints = new Map();
    const shapes = new Set();

    /**
     * A material, the same one for the same look.
     *
     * @param {number} colour
     * @param {Object} [how] {metal, rough (0 to 1), clear (how much one sees of it: 0.3 is like glass), light (shines by
     *     itself, not shaded: a spark, a flame), vertex (coloured point by point), both (seen from behind too: only for what is
     *     flat)}
     * @returns {Object}
     */
    const paint = (colour, how = {}) => {
        const key = [colour, how.metal, how.rough, how.clear, how.light, how.vertex, how.both].join('|');
        if (!paints.has(key)) {
            const look = {color: colour, vertexColors: !!how.vertex, side: how.both ? THREE.DoubleSide : THREE.FrontSide};
            if (how.clear) {
                Object.assign(look, {transparent: true, opacity: how.clear, depthWrite: false});
            }
            paints.set(key, how.light ? new THREE.MeshBasicMaterial(look) : new THREE.MeshStandardMaterial(Object.assign(look,
                {metalness: how.metal || 0, roughness: how.rough === undefined ? 0.6 : how.rough})));
        }
        return paints.get(key);
    };

    /**
     * A mesh whose shape goes with the kit.
     *
     * @param {Object} geometry
     * @param {Object} material
     * @param {number[]} [at] Its place.
     * @returns {Object}
     */
    const mesh = (geometry, material, at) => {
        shapes.add(geometry);
        const made = new THREE.Mesh(geometry, material);
        if (at) {
            made.position.set(...at);
        }
        return made;
    };

    const moved = (geometry, at, turn) => {
        if (turn) {
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)));
        }
        return at ? geometry.translate(...at) : geometry;
    };

    const lathe = (profile, sides, sharp) => {
        const points = profile.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y));
        return sharp ? join(THREE, points.slice(1).map((p, i) => new THREE.LatheGeometry([points[i], p], sides)))
            : new THREE.LatheGeometry(points, sides);
    };

    /**
     * Shapes (BufferGeometries, to be joined or given to mesh()); at: where, turn: [x, y, z] angles about its own middle, first.
     */
    const shape = {
        box: (w, h, d, at, turn) => moved(new THREE.BoxGeometry(w, h, d), at, turn),
        ball: (r, at, sides = 24) => moved(new THREE.SphereGeometry(r, sides, Math.ceil(sides * 2 / 3)), at),
        // Along y; top: the radius up there.
        rod: (r, h, at, turn, {top = r, sides = 32} = {}) => moved(new THREE.CylinderGeometry(top, r, h, sides), at, turn),
        // A tube's wall round y, its middle at the origin: inner and outer radius.
        pipe: (inner, outer, h, at, turn, sides = 48) => moved(lathe([[inner, -h / 2], [outer, -h / 2], [outer, h / 2],
            [inner, h / 2], [inner, -h / 2]], sides, true), at, turn),
        // A profile [[radius, height], ...] turned round y, from the bottom up (then its outside is outside); closed when it begins
        // and ends on the axis, or where it began. sharp: with edges, else rounded.
        lathe: (profile, at, turn, {sides = 48, sharp = false} = {}) => moved(lathe(profile, sides, sharp), at, turn),
        // An outline [[x, y], ...] (against the clock), with holes, d thick from z = 0 on.
        plate: (outline, d, {holes = [], at, turn} = {}) => {
            const made = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
            holes.forEach((hole) => made.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y)))));
            return moved(new THREE.ExtrudeGeometry(made, {depth: d, bevelEnabled: false}), at, turn);
        },
        // A round line through points; not closed at its ends.
        tube: (points, r, {sides = 12, steps = points.length * 8, closed = false} = {}) => new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), steps, r, sides, closed),
    };

    /**
     * Shapes of one look as one drawn piece.
     *
     * @param {Object[]} list BufferGeometries.
     * @param {Object} material
     * @returns {Object} THREE.Mesh
     */
    const piece = (list, material) => mesh(join(THREE, list), material);

    /**
     * Many equal small bodies in one drawn piece: a gas, a stream of cells or charges.
     *
     * @param {number} count
     * @param {Object} geometry
     * @param {Object} material
     * @returns {Object} THREE.InstancedMesh with put(i, x, y, z, [size], [colour]) and shown(count)
     */
    const swarm = (count, geometry, material) => {
        shapes.add(geometry);
        const made = new THREE.InstancedMesh(geometry, material, count);
        const matrix = new THREE.Matrix4();
        const colour = new THREE.Color();
        made.frustumCulled = false;
        made.put = (i, x, y, z, size = 1, tint) => {
            matrix.makeScale(size, size, size).setPosition(x, y, z);
            made.setMatrixAt(i, matrix);
            made.instanceMatrix.needsUpdate = true;
            if (tint !== undefined) {
                made.setColorAt(i, colour.set(tint));
                made.instanceColor.needsUpdate = true;
            }
        };
        made.shown = (n) => {
            made.count = Math.max(0, Math.min(count, n));
        };
        for (let i = 0; i < count; i++) {
            made.put(i, 0, 0, 0, 0);
        }
        return made;
    };

    /**
     * An arrow for a force, a speed or a direction: from its own origin along y.
     *
     * @param {Object} material
     * @param {number} [thick] The shaft's radius (m).
     * @returns {Object} THREE.Group with set(from, to): not shown when they are the same place
     */
    const arrow = (material, thick = 0.008) => {
        const group = new THREE.Group();
        const shaft = mesh(shape.rod(thick, 1, [0, 0.5, 0], null, {sides: 12}), material);
        const head = mesh(shape.rod(thick * 2.6, thick * 6, [0, -thick * 3, 0], null, {top: 0, sides: 16}), material);
        group.add(shaft, head);
        const up = new THREE.Vector3(0, 1, 0);
        const way = new THREE.Vector3();
        group.set = (from, to) => {
            way.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
            const long = way.length();
            group.visible = long > thick;
            if (group.visible) {
                group.position.set(...from);
                group.quaternion.setFromUnitVectors(up, way.divideScalar(long));
                const point = Math.min(1, long / (thick * 6));
                head.scale.setScalar(point);
                head.position.y = long;
                shaft.scale.y = Math.max(1e-3, long - thick * 6 * point);
            }
            return group;
        };
        return group;
    };

    /**
     * Write a plate so large that it can be read from where one is.
     *
     * @param {Object} sprite What plate() made.
     * @param {Object} [eye] Where one looks from, in the room.
     * @param {number} [most] How many times larger at most: what there is room for.
     */
    const legible = (sprite, eye, most = LEGIBLE.most) => {
        const far = eye ? sprite.getWorldPosition(new THREE.Vector3()).distanceTo(eye) : 0;
        const high = TAG * Math.min(LEGIBLE.most, most, Math.max(1, far / LEGIBLE.from));
        sprite.scale.set(sprite.userData.long * high, high, 1);
    };

    /**
     * How many times larger a name may be written before it covers the next one that is shown.
     *
     * @param {Object} tag One of tags()' list.
     * @param {Object[]} list
     * @returns {number} At least 1.
     */
    const roomFor = (tag, list) => list.filter((t) => t !== tag && t.sprite.visible).reduce((most, t) => {
        const [x, y, z] = t.place.at.map((v, i) => Math.abs(v - tag.place.at[i]) / TAG / 1.05);
        return Math.min(most, Math.max(1, y, Math.hypot(x, z) * 2 / (tag.sprite.userData.long + t.sprite.userData.long)));
    }, LEGIBLE.most);

    /**
     * A name on a small plate that faces whoever looks.
     *
     * @param {string} text
     * @param {number} [before] How far (m) things that are nearer to the viewer still don't hide it: the exhibit's own parts.
     * @returns {Object|null} THREE.Sprite; null where nothing can be written (a test)
     */
    const plate = (text, before = 0) => {
        const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
        const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!g) {
            return null;
        }
        const font = '600 44px system-ui, sans-serif';
        g.font = font;
        canvas.width = Math.ceil(g.measureText(text).width) + 40;
        canvas.height = 72;
        g.fillStyle = 'rgba(18, 22, 28, 0.86)';
        g.beginPath();
        g.roundRect(0, 0, canvas.width, canvas.height, 18);
        g.fill();
        g.font = font;
        g.fillStyle = '#f4f6f8';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        const made = new THREE.Sprite(new THREE.SpriteMaterial({map: map, transparent: true, depthWrite: false}));
        made.userData.long = canvas.width / canvas.height;
        legible(made);
        // Drawn where it is, but as near as that; so a wall or somebody in front of the exhibit still hides it.
        made.material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;',
                `gl_Position = projectionMatrix * mvPosition;
                vec4 nearer = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + ${before.toFixed(3)}, -0.15), 1.0);
                gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
        };
        made.material.customProgramCacheKey = () => `vrroom-plate-${before.toFixed(3)}`;
        // (Sprite.raycast needs a camera, which a headset's ray has not; and a name is not what one points at.)
        made.raycast = () => undefined;
        made.renderOrder = 3;
        return made;
    };

    return {
        paint, mesh, shape, piece, swarm, arrow, plate, legible,

        /**
         * The parts' names beside them, each with a line to its part. A part's name shows while something of the part does; a
         * place may move (the scene changes its array).
         *
         * @param {Object} parent The exhibit's frame.
         * @param {Object} nodes {part: Object3D}
         * @param {Object} places {part: {at: [x, y, z] (the name's place in the frame), to: [x, y, z] (where the line ends in the
         *     part's own frame; default its origin)}}
         * @param {Object} titles {part: its name}
         * @param {Object} [how]
         * @param {number} [how.before] As plate()'s.
         * @param {string[]} [how.minor] The parts that are named only when all are.
         * @returns {Object} {show(on, {all, eye, chosen}), dispose()}: eye is where one looks from (in the room), chosen the
         *     part whose name stands out
         */
        tags(parent, nodes, places, titles, {before = 0, minor = []} = {}) {
            const list = Object.keys(places).filter((id) => nodes[id] && titles[id])
                .map((id) => ({id: id, node: nodes[id], place: places[id], minor: minor.includes(id), hidden: false,
                    sprite: plate(titles[id], before)})).filter((t) => t.sprite);
            const group = new THREE.Group();
            group.name = 'vrroomsim-phenomena-tags';
            const points = new Float32Array(list.length * 6);
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
            const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({color: 0x8a94a0}));
            lines.frustumCulled = false;
            lines.raycast = () => undefined;
            group.add(lines);
            list.forEach((t) => {
                t.sprite.position.set(...t.place.at);
                group.add(t.sprite);
            });
            parent.add(group);
            const end = new THREE.Vector3();
            const ray = new THREE.Raycaster();
            let turn = 0;
            let looked = -Infinity;
            // Whether something else of the exhibit, that one doesn't see through, is before the place a name's line goes to.
            const isBehind = (t, eye) => {
                end.set(...(t.place.to || [0, 0, 0]));
                t.node.localToWorld(end);
                const far = end.distanceTo(eye);
                ray.set(eye, end.sub(eye).normalize());
                ray.far = Math.max(0, far - DEPTH);
                const others = Object.values(nodes).filter((node) => node !== t.node);
                return ray.intersectObjects(others, true).some((hit) => isMet(hit) && !hit.object.userData.vrroomXray
                    && ![].concat(hit.object.material).some((m) => m.transparent && m.opacity < 0.95));
            };
            return {
                show(on, {all = false, eye = null, chosen = ''} = {}) {
                    group.visible = on && list.length > 0;
                    if (!group.visible) {
                        return;
                    }
                    parent.updateWorldMatrix(true, true);
                    const now = performance.now();
                    if (eye && now - looked > LOOK_EVERY) {
                        // One after the other: a ray through all the parts costs too much to send for each name in each frame.
                        looked = now;
                        turn = (turn + 1) % list.length;
                        list[turn].hidden = isBehind(list[turn], eye);
                    }
                    list.forEach((t, i) => {
                        let seen = isDrawn(t.node) && (all || !t.minor || t.id === chosen) && !t.hidden;
                        t.sprite.material.color.setHex(t.id === chosen ? CHOSEN : 0xffffff);
                        legible(t.sprite, eye, roomFor(t, list));
                        t.sprite.position.set(...t.place.at);
                        for (let o = t.node; o && o !== parent; o = o.parent) {
                            seen = seen && o.visible;
                        }
                        t.sprite.visible = seen;
                        end.set(...(t.place.to || [0, 0, 0]));
                        parent.worldToLocal(t.node.localToWorld(end));
                        const from = t.place.at;
                        points.set(seen ? [...from, end.x, end.y, end.z] : [...from, ...from], i * 6);
                    });
                    geometry.attributes.position.needsUpdate = true;
                },
                dispose() {
                    parent.remove(group);
                    geometry.dispose();
                    lines.material.dispose();
                    list.forEach((t) => {
                        t.sprite.material.map.dispose();
                        t.sprite.material.dispose();
                    });
                },
            };
        },

        /**
         * A model of this plugin (sim/phenomena/models), for shapes that come from a scan.
         *
         * @param {string} file heart.glb
         * @returns {Promise<Object>} Its scene; its meshes by their names in the file
         */
        load(file) {
            if (!FILE.test(file)) {
                return Promise.reject(new Error(`no model ${file}`));
            }
            const root = window.M && window.M.cfg ? window.M.cfg.wwwroot : '';
            return new Promise((resolve, reject) => {
                window.require(['vrroomruntime_builtin/three-lazy'], ({GLTFLoader}) => {
                    new GLTFLoader().loadAsync(root + MODELS + file).then(({scene}) => {
                        scene.traverse((o) => {
                            if (o.isMesh) {
                                shapes.add(o.geometry);
                            }
                        });
                        resolve(scene);
                        return null;
                    }).catch(reject);
                }, reject);
            });
        },

        /** Release the shapes and the materials. */
        dispose() {
            shapes.forEach((g) => g.dispose());
            shapes.clear();
            paints.forEach((m) => m.dispose());
            paints.clear();
        },
    };
};
