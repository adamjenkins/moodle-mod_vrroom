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
 * Costumes made of parts on the avatar's own skeleton (live/avatarbody): clothing, not characters.
 *
 * A costume dresses the body the person chose (any body shape, any skin, any head): it paints the
 * torso (a canvas texture on the torso's lathe: front, buttons, pockets, badges, stripes), colours
 * each bone (sleeves on the upper arm and the forearm, legwear on the thigh and the shin, socks,
 * shoes), adds a few solid parts that follow the torso (collars, lapels, belts, epaulettes) and may
 * hang a skirt, a kilt or a coat's tails from the waist. Arms and legs keep moving: the sleeves and
 * the legwear ARE the limbs, and the hanging cloth is shaped again every frame round the legs: it
 * hangs straight down from the outermost part of the legs above it, so it opens with each stride
 * and drapes over the knees when seated, never cutting through them.
 *
 * Contract with live/avatarmodel (it imports this module; this module imports nothing):
 * - COSTUMES: the ids in the designer's order; GROUPS: {id: group}.
 * - buildCostume(kit, id, options) → a dressing, or null for an id this module does not make.
 *   options: {colour, accent, skin ('#rrggbb'), skinmaterial, body: {radius, length}}.
 *   The dressing: {torso: {body, hips} materials, arms: {shoulder, upper, elbow, fore, cuff},
 *   legs: {hip, thigh, knee, shin, ankle, legs}, shoe: {shoe, sole, collar} materials, parts:
 *   [Object3D in the torso's frame], cloth: hanging cloth or null (its mesh goes in the avatar's
 *   group; update(state) shapes it each frame), rings: false (the plain belt and collar are left
 *   out)}. Everything is kept with kit.bg / kit.bm / kit.bt (freed with the appearance).
 * Only the worn costume is built (nothing at start-up).
 *
 * @module     vrroomruntime_builtin/live/avatarwardrobe
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Costume ids, in the designer's order. */
export const COSTUMES = Object.freeze(['pilot', 'labcoat', 'kilt']);

/** The designer's group of each costume. */
export const GROUPS = Object.freeze({pilot: 'travel', labcoat: 'science', kilt: 'traditional'});

/** Size of a torso texture (px): round the body by up it. */
const TEX = Object.freeze({width: 512, height: 512});

/** Hanging cloth: segments round and rings down. */
const CLOTH = Object.freeze({segments: 28, rings: 7});

/** Room left between the cloth and a leg (m). */
const CLOTH_GAP = 0.014;

/**
 * Mix two hex colours.
 *
 * @param {string} from '#rrggbb'
 * @param {string} to '#rrggbb'
 * @param {number} t 0..1
 * @returns {string}
 */
const mix = (from, to, t) => {
    let out = '#';
    [1, 3, 5].forEach((at) => {
        const a = parseInt(from.slice(at, at + 2), 16);
        const b = parseInt(to.slice(at, at + 2), 16);
        out += Math.round(a + (b - a) * t).toString(16).padStart(2, '0');
    });
    return out;
};

/**
 * A painter on a torso texture. Positions are given as u (round the body: 0.5 the front middle,
 * 0.25 the avatar's right side, 0.75 its left, 0 and 1 the back middle) and t (height in half body
 * heights from the body's centre: -1 the bottom, 1 the top), as the torso's lathe maps them.
 *
 * @param {CanvasRenderingContext2D} ctx Context of a TEX-sized canvas.
 * @returns {Object} Painter.
 */
const painter = (ctx) => {
    const px = (u) => u * TEX.width;
    const py = (t) => (1 - (t + 1) / 2) * TEX.height;
    const p = {
        ctx: ctx,
        X: px,
        Y: py,
        /**
         * Fill everything.
         *
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        fill(colour) {
            ctx.fillStyle = colour;
            ctx.fillRect(0, 0, TEX.width, TEX.height);
            return p;
        },
        /**
         * A band all round between two heights.
         *
         * @param {number} t0 One height.
         * @param {number} t1 The other height.
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        band(t0, t1, colour) {
            ctx.fillStyle = colour;
            ctx.fillRect(0, py(Math.max(t0, t1)), TEX.width, Math.abs(py(t0) - py(t1)));
            return p;
        },
        /**
         * A polygon of [u, t] points, mirrored about the front middle when mirror.
         *
         * @param {number[][]} points [u, t] points.
         * @param {string} colour CSS colour.
         * @param {boolean} mirror Also its mirror image.
         * @returns {Object} The painter.
         */
        poly(points, colour, mirror = false) {
            const draw = (list) => {
                ctx.beginPath();
                list.forEach(([u, t], i) => (i ? ctx.lineTo(px(u), py(t)) : ctx.moveTo(px(u), py(t))));
                ctx.closePath();
                ctx.fillStyle = colour;
                ctx.fill();
            };
            draw(points);
            if (mirror) {
                draw(points.map(([u, t]) => [1 - u, t]));
            }
            return p;
        },
        /**
         * A line of [u, t] points.
         *
         * @param {number[][]} points [u, t] points.
         * @param {string} colour CSS colour.
         * @param {number} width Line width (px).
         * @param {boolean} mirror Also its mirror image.
         * @returns {Object} The painter.
         */
        line(points, colour, width = 2, mirror = false) {
            const draw = (list) => {
                ctx.beginPath();
                list.forEach(([u, t], i) => (i ? ctx.lineTo(px(u), py(t)) : ctx.moveTo(px(u), py(t))));
                ctx.strokeStyle = colour;
                ctx.lineWidth = width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.stroke();
            };
            draw(points);
            if (mirror) {
                draw(points.map(([u, t]) => [1 - u, t]));
            }
            return p;
        },
        /**
         * A dot (a button, a stud).
         *
         * @param {number} u Round the body.
         * @param {number} t Height.
         * @param {number} r Radius (px).
         * @param {string} colour CSS colour.
         * @param {string} rim CSS colour of a rim, or ''.
         * @returns {Object} The painter.
         */
        dot(u, t, r, colour, rim = '') {
            ctx.beginPath();
            ctx.arc(px(u), py(t), r, 0, Math.PI * 2);
            ctx.fillStyle = colour;
            ctx.fill();
            if (rim) {
                ctx.strokeStyle = rim;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
            return p;
        },
        /**
         * A rectangle from (u, t) of w (u) by h (t), with a seam line round it.
         *
         * @param {number} u Left, round the body.
         * @param {number} t Top height.
         * @param {number} w Width (in u).
         * @param {number} h Height (in t).
         * @param {string} colour CSS colour.
         * @param {string} seam CSS colour of the seam, or ''.
         * @returns {Object} The painter.
         */
        rect(u, t, w, h, colour, seam = '') {
            ctx.fillStyle = colour;
            const x = px(u);
            const y = py(t);
            const width = px(w);
            const height = Math.abs(py(t - h) - py(t));
            ctx.fillRect(x, y, width, height);
            if (seam) {
                ctx.strokeStyle = seam;
                ctx.lineWidth = 2;
                ctx.setLineDash([4, 3]);
                ctx.strokeRect(x + 3, y + 3, width - 6, height - 6);
                ctx.setLineDash([]);
            }
            return p;
        },
        /**
         * Tartan: crossing bands of colours over a base.
         *
         * @param {string} base CSS colour.
         * @param {Array[]} stripes [colour, at (0..1), width (px)] each.
         * @returns {Object} The painter.
         */
        tartan(base, stripes) {
            p.fill(base);
            ctx.globalAlpha = 0.55;
            stripes.forEach(([colour, at, width]) => {
                ctx.fillStyle = colour;
                for (let k = 0; k < 6; k++) {
                    const x = (at + k / 6) * TEX.width;
                    ctx.fillRect(x, 0, width, TEX.height);
                    ctx.fillRect(0, x, TEX.width, width);
                }
            });
            ctx.globalAlpha = 1;
            return p;
        },
    };
    return p;
};

/**
 * Make a texture from a painting.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Function} paint Called with a painter.
 * @returns {Object|null} THREE.CanvasTexture, or null without a document.
 */
const paintTexture = (kit, paint) => {
    if (typeof document === 'undefined') {
        return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = TEX.width;
    canvas.height = TEX.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        return null;
    }
    paint(painter(ctx));
    const texture = kit.bt(new kit.THREE.CanvasTexture(canvas));
    if (kit.THREE.SRGBColorSpace) {
        texture.colorSpace = kit.THREE.SRGBColorSpace;
    }
    texture.anisotropy = 4;
    return texture;
};

/**
 * A cloth material: matte, double-sided (cloth is seen from inside under a coat's open front).
 *
 * @param {Object} kit The avatar's kit.
 * @param {string|null} colour '#rrggbb' (white under a map).
 * @param {Object|null} map Texture.
 * @param {Object} extra More material options.
 * @returns {Object} MeshStandardMaterial
 */
const cloth = (kit, colour, map = null, extra = {}) => kit.bm(new kit.THREE.MeshStandardMaterial(Object.assign({
    color: new kit.THREE.Color(map ? '#ffffff' : colour), map: map, roughness: 0.82, metalness: 0,
    side: kit.THREE.DoubleSide}, extra)));

/**
 * Hanging cloth (a skirt, a kilt, a coat's tails) from the waist: a ring of columns, each as long
 * as the cloth. A column goes from the waist straight to the outermost part of the legs in its
 * direction (the knee of a stride, the knees and thighs when seated) and hangs straight down from
 * there with what is left of its length, so the cloth opens with the stride, lies on the lap and
 * drapes from the knees when seated, and never cuts through a leg. Behind and beside the legs it
 * rests on the seat. A coat's open front opens wider when seated.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Its material.
 * @param {Object} spec {top (t, half heights: the waist), length (m), flare (m wider at the hem),
 *     opening (radians either side of the front middle left open, 0 for a closed skirt), pleats
 *     (count, 0 for none)}
 * @returns {Object} {mesh, update(state)}
 */
const hangingCloth = (kit, material, spec) => {
    const THREE = kit.THREE;
    const segments = CLOTH.segments;
    const rings = CLOTH.rings;
    const columns = segments + 1;
    const count = columns * (rings + 1);
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const index = [];
    for (let r = 0; r <= rings; r++) {
        for (let i = 0; i < columns; i++) {
            uvs[(r * columns + i) * 2] = i / segments;
            uvs[(r * columns + i) * 2 + 1] = 1 - r / rings;
            if (r < rings && i < segments) {
                const a = r * columns + i;
                const b = a + columns;
                index.push(a, b, a + 1, a + 1, b, b + 1);
            }
        }
    }
    const geometry = kit.bg(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'costumecloth';
    mesh.frustumCulled = false;

    return {
        mesh: mesh,
        /**
         * Shape the cloth for this frame.
         *
         * @param {Object} state {centre [x, y, z], yaw, body {radius, length, waistradius (m), depth},
         *     legs: [{hip, knee, ankle} world points], thick (limb radius factor), seat: {weight, top (y)} or null}
         */
        update(state) {
            const c = Math.cos(state.yaw);
            const s = Math.sin(state.yaw);
            const centre = state.centre;
            const half = state.body.length / 2 + state.body.radius;
            const top = spec.top * half;
            const seated = state.seat ? state.seat.weight : 0;
            const seattop = state.seat ? state.seat.top - centre[1] : -Infinity;
            // Leg samples in the body's frame: [x, y, z, radius].
            const samples = [];
            (state.legs || []).forEach((leg) => {
                if (!leg || !leg.hip || !leg.knee || !leg.ankle) {
                    return;
                }
                const local = (p) => {
                    const dx = p[0] - centre[0];
                    const dz = p[2] - centre[2];
                    return [dx * c - dz * s, p[1] - centre[1], dx * s + dz * c];
                };
                const hip = local(leg.hip);
                const knee = local(leg.knee);
                const ankle = local(leg.ankle);
                for (let k = 0; k <= 4; k++) {
                    const f = k / 4;
                    samples.push([hip[0] + (knee[0] - hip[0]) * f, hip[1] + (knee[1] - hip[1]) * f,
                        hip[2] + (knee[2] - hip[2]) * f, 0.078 * state.thick * (1 - 0.25 * f)]);
                    if (k > 0) {
                        samples.push([knee[0] + (ankle[0] - knee[0]) * f, knee[1] + (ankle[1] - knee[1]) * f,
                            knee[2] + (ankle[2] - knee[2]) * f, 0.058 * state.thick * (1 - 0.25 * f)]);
                    }
                }
            });
            const open = (spec.opening || 0) * (1 + 1.6 * seated);
            for (let i = 0; i < columns; i++) {
                // Angle 0 is the front (-Z), growing towards the avatar's left; the opening is left out.
                const angle = open + (Math.PI * 2 - 2 * open) * i / segments;
                const dx = -Math.sin(angle);
                const dz = -Math.cos(angle);
                const pleat = spec.pleats ? 1 + 0.05 * Math.cos(angle * spec.pleats) : 1;
                // The waist, flattened front to back like the torso.
                const flat = 1 / Math.sqrt(dx * dx + (dz / state.body.depth) * (dz / state.body.depth));
                const r0 = state.body.waistradius * flat;
                // The outermost part of the legs in this direction, and its top.
                let reach = 0;
                let lap = top;
                samples.forEach(([sx, sy, sz, sr]) => {
                    const out = sx * dx + sz * dz + sr + CLOTH_GAP;
                    if (out > reach && sy < top) {
                        reach = out;
                        lap = sy + sr + CLOTH_GAP;
                    }
                });
                const across = reach > r0 + 0.01 ? Math.hypot(reach - r0, top - lap) : 0;
                for (let r = 0; r <= rings; r++) {
                    const f = r / rings;
                    const d = spec.length * f;
                    let radius;
                    let y;
                    if (across > 0 && d <= across) {
                        radius = r0 + (reach - r0) * d / across;
                        y = top + (lap - top) * d / across;
                    } else {
                        radius = across ? reach : r0;
                        y = (across ? lap : top) - (d - across);
                    }
                    // Its own flare and pleats, and never inside the hips.
                    radius = Math.max(radius, (r0 + spec.flare * Math.pow(f, 0.85)) * pleat);
                    if (state.body.radiusAt) {
                        radius = Math.max(radius, state.body.radiusAt(y) * flat + 0.006);
                    }
                    // Seated: behind and beside the legs the cloth rests on the seat.
                    if (seated > 0 && dz > -0.35 && y < seattop) {
                        y += (seattop - y) * seated;
                    }
                    const at = (r * columns + i) * 3;
                    positions[at] = dx * radius;
                    positions[at + 1] = y;
                    positions[at + 2] = dz * radius;
                }
            }
            geometry.attributes.position.needsUpdate = true;
            geometry.computeVertexNormals();
            mesh.position.set(centre[0], centre[1], centre[2]);
            mesh.rotation.set(0, state.yaw, 0);
        },
    };
};

/**
 * A shirt collar: two flat points either side of the neck, lying on the chest.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Material.
 * @param {Object} body {radius, length}.
 * @param {number} spread How far the points go out (m).
 * @returns {Object} THREE.Mesh
 */
const shirtCollar = (kit, material, body, spread = 0.045) => {
    const THREE = kit.THREE;
    const half = body.length / 2 + body.radius;
    const parts = [];
    [-1, 1].forEach((side) => {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(side * spread, -0.05);
        shape.lineTo(side * 0.012, -0.035);
        shape.closePath();
        const g = new THREE.ExtrudeGeometry(shape, {depth: 0.004, bevelEnabled: false});
        // On the chest below the neck, tilted back with the chest.
        g.rotateX(-0.35);
        g.translate(side * 0.012, half * 0.93, -body.radius * 0.36);
        parts.push(g);
    });
    // The band round the neck.
    const band = new THREE.CylinderGeometry(0.066, 0.07, 0.03, 16, 1, true);
    band.translate(0, half * 0.97, 0);
    parts.push(band);
    return new THREE.Mesh(kit.bg(kit.mergeGeometries(parts)), material);
};

/**
 * Lapels: two long wedges from the shoulders to a button at the waist, standing a little off the chest.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Material.
 * @param {Object} body {radius, length}.
 * @param {number} low Where they meet (t, half heights).
 * @returns {Object} THREE.Mesh
 */
const lapels = (kit, material, body, low = -0.05) => {
    const THREE = kit.THREE;
    const half = body.length / 2 + body.radius;
    const parts = [];
    [-1, 1].forEach((side) => {
        const shape = new THREE.Shape();
        shape.moveTo(side * 0.03, half * 0.9);
        shape.lineTo(side * body.radius * 0.5, half * 0.62);
        shape.lineTo(side * body.radius * 0.36, half * 0.5);
        shape.lineTo(side * 0.006, half * low);
        shape.lineTo(side * 0.022, half * 0.86);
        shape.closePath();
        const g = new THREE.ExtrudeGeometry(shape, {depth: 0.006, bevelEnabled: false});
        g.translate(0, 0, 0);
        // Bend onto the chest: push each vertex out to the torso's front surface.
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const r = kit.torsoRadius(y) * 0.82;
            const across = Math.min(0.98, Math.abs(x) / Math.max(0.01, kit.torsoRadius(y)));
            const front = -r * Math.sqrt(1 - across * across) - 0.004 - pos.getZ(i);
            pos.setZ(i, front);
        }
        g.computeVertexNormals();
        parts.push(g);
    });
    return new THREE.Mesh(kit.bg(kit.mergeGeometries(parts)), material);
};

/**
 * Epaulettes: a flat board on top of each shoulder.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Material.
 * @param {Object} body {radius, length}.
 * @returns {Object} THREE.Mesh
 */
const epaulettes = (kit, material, body) => {
    const THREE = kit.THREE;
    const half = body.length / 2 + body.radius;
    const parts = [-1, 1].map((side) => {
        const g = new THREE.BoxGeometry(0.05, 0.008, 0.11, 1, 1, 1);
        g.translate(0, 0, 0);
        g.rotateZ(side * 0.32);
        g.translate(side * body.radius * 0.62, half * 0.86, 0);
        return g;
    });
    return new THREE.Mesh(kit.bg(kit.mergeGeometries(parts)), material);
};

/**
 * A belt round the waist with a buckle.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Strap material.
 * @param {Object} buckle Buckle material.
 * @param {Object} body {radius, length}.
 * @param {number} t Height (half heights).
 * @param {number} width Strap height (m).
 * @returns {Object} THREE.Group
 */
const belt = (kit, material, buckle, body, t, width = 0.03) => {
    const THREE = kit.THREE;
    const half = body.length / 2 + body.radius;
    const radius = kit.torsoRadius(t * half) + 0.004;
    const group = new THREE.Group();
    const strap = new THREE.Mesh(kit.bg(new THREE.CylinderGeometry(radius, radius, width, 28, 1, true)), material);
    strap.scale.z = 0.83;
    strap.position.y = t * half;
    group.add(strap);
    const box = new THREE.Mesh(kit.bg(new THREE.BoxGeometry(0.04, width * 1.1, 0.008)), buckle);
    box.position.set(0, t * half, -radius * 0.83 - 0.003);
    group.add(box);
    return group;
};

/**
 * A small flat badge on the chest (a plate or wings), standing off the surface.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Material.
 * @param {number} x Across (m, + the avatar's right).
 * @param {number} y Height from the body's centre (m).
 * @param {number} w Width (m).
 * @param {number} h Height (m).
 * @returns {Object} THREE.Mesh
 */
const badge = (kit, material, x, y, w, h) => {
    const r = kit.torsoRadius(y);
    const across = Math.min(0.95, Math.abs(x) / Math.max(0.01, r));
    const z = -r * 0.82 * Math.sqrt(1 - across * across) - 0.004;
    const mesh = new kit.THREE.Mesh(kit.bg(new kit.THREE.BoxGeometry(w, h, 0.004)), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = -Math.asin(across) * Math.sign(x) * 0.8;
    return mesh;
};

/**
 * Build a costume.
 *
 * @param {Object} kit The avatar's kit (THREE, bg, bm, bt, mergeGeometries, torsoRadius(y)).
 * @param {string} id Costume id.
 * @param {Object} options {colour, accent, skin ('#rrggbb'), skinmaterial, body: {radius, length}}
 * @returns {Object|null} The dressing, or null.
 */
export const buildCostume = (kit, id, options) => {
    const maker = MAKERS[id];
    if (!maker || !kit.bt) {
        return null;
    }
    return maker(kit, options);
};

/** The costume makers: id → function(kit, options) → dressing ('plain' is what a designed avatar wears without a costume). */
const MAKERS = {
    // Everyday clothes in the person's colours: a top with a ribbed crew neck, long sleeves and a hem
    // that falls over the waistband; trousers in a dark shade of the colour with a break over the shoe.
    plain: (kit, o) => {
        const top = mix(o.colour, '#ffffff', 0.06);
        const map = paintTexture(kit, (p) => {
            p.fill(top);
            // Soft shading down the sides and a ribbed neckline.
            p.band(0.93, 0.99, mix(top, '#000000', 0.18));
            p.line([[0, 0.955], [1, 0.955]], mix(top, '#000000', 0.28), 1.5);
            p.line([[0.25, 0.75], [0.25, -1]], mix(top, '#000000', 0.08), 6, true);
        });
        const shirt = cloth(kit, null, map);
        const sleeve = cloth(kit, top);
        const trousers = cloth(kit, mix(o.colour, '#1f2226', 0.7));
        const hem = hangingCloth(kit, sleeve, {top: -0.28, length: 0.075, flare: 0.012, opening: 0, pleats: 0});
        return {
            torso: {body: shirt, hips: trousers}, rings: false, parts: [],
            arms: {upper: sleeve, fore: sleeve, cuff: o.skinmaterial},
            legs: {legs: trousers, hem: trousers},
            shoe: null,
            cloth: hem,
        };
    },
    // Pilot (airline captain or first officer: the same uniform for everyone): a navy jacket with
    // gold rings on the cuffs and gold epaulettes, a white shirt and dark tie, wings on the chest,
    // navy trousers and black shoes.
    pilot: (kit, o) => {
        const navy = '#22335a';
        const gold = '#d4a73a';
        const body = o.body;
        const map = paintTexture(kit, (p) => {
            p.fill(navy);
            // Shirt and tie in the V of the jacket.
            p.poly([[0.5, 0.98], [0.44, 0.9], [0.485, 0.0], [0.515, 0.0], [0.56, 0.9]], '#f2f2ee');
            p.poly([[0.5, 0.86], [0.49, 0.8], [0.494, 0.12], [0.5, 0.06], [0.506, 0.12], [0.51, 0.8]], '#141820');
            // Pockets, a seam down the front, buttons.
            p.line([[0.5, -0.02], [0.5, -0.9]], '#0f1626', 2);
            [-0.1, -0.35].forEach((t) => p.dot(0.512, t, 4.5, gold, '#8a6a1e'));
            p.rect(0.4, -0.45, 0.05, 0.12, '#18223a', '#2c3a5a');
            p.rect(0.55, -0.45, 0.05, 0.12, '#18223a', '#2c3a5a');
        });
        const jacket = cloth(kit, null, map);
        const trousers = cloth(kit, '#1a2236');
        const goldm = kit.bm(new kit.THREE.MeshStandardMaterial({color: gold, roughness: 0.35, metalness: 0.6}));
        const black = kit.bm(new kit.THREE.MeshStandardMaterial({color: '#15151a', roughness: 0.3, metalness: 0.1}));
        const white = cloth(kit, '#f2f2ee');
        const half = body.length / 2 + body.radius;
        const parts = [
            lapels(kit, cloth(kit, '#2c4170'), body, -0.02),
            shirtCollar(kit, white, body, 0.03),
            epaulettes(kit, cloth(kit, navy), body),
            badge(kit, goldm, -body.radius * 0.5, half * 0.42, 0.06, 0.014),
        ];
        // Gold stripes on the epaulettes.
        const stripes = epaulettes(kit, goldm, body);
        stripes.scale.set(1.02, 1.6, 0.5);
        parts.push(stripes);
        return {
            torso: {body: jacket, hips: trousers}, rings: false, parts: parts,
            arms: {upper: cloth(kit, navy), fore: cloth(kit, navy), cuff: goldm},
            legs: {legs: trousers, hem: trousers},
            shoe: {shoe: black, sole: black, collar: black},
            cloth: null,
        };
    },
    // Lab coat (scientist, doctor): a white coat open at the front to the knee, with pockets and
    // a pen, over a shirt in the person's colour and dark trousers.
    labcoat: (kit, o) => {
        const body = o.body;
        const white = '#f4f5f2';
        const map = paintTexture(kit, (p) => {
            p.fill(white);
            // The open front: the shirt in the person's colour.
            p.poly([[0.5, 0.98], [0.44, 0.88], [0.455, -1], [0.545, -1], [0.56, 0.88]], o.colour);
            p.line([[0.5, 0.9], [0.5, -0.3]], mix(o.colour, '#000000', 0.3), 2);
            // Breast pocket with a pen, and seams.
            p.rect(0.4, 0.32, 0.05, 0.13, '#e9ebe7', '#c9ccc6');
            p.line([[0.415, 0.36], [0.415, 0.28]], '#1e5aa8', 3);
            p.line([[0.31, 0.75], [0.31, -1]], '#dcded9', 2, true);
        });
        const coat = cloth(kit, null, map);
        const coatwhite = cloth(kit, white);
        const trousers = cloth(kit, '#2c3036');
        const tails = hangingCloth(kit, coatwhite, {top: -0.32, length: 0.42, flare: 0.05, opening: 0.3, pleats: 0});
        return {
            torso: {body: coat, hips: coatwhite}, rings: false,
            parts: [lapels(kit, cloth(kit, '#d9dcd6'), body, -0.3), shirtCollar(kit, cloth(kit, mix(o.colour, '#ffffff', 0.4)),
                body, 0.03)],
            arms: {upper: coatwhite, fore: coatwhite, cuff: coatwhite},
            legs: {legs: trousers, hem: trousers},
            shoe: null,
            cloth: tails,
        };
    },
    // Highland dress: a tartan kilt in the person's colours with a sporran, a white shirt, a dark
    // waistcoat, knee socks and brogues.
    kilt: (kit, o) => {
        const body = o.body;
        const dark = '#202326';
        const map = paintTexture(kit, (p) => {
            p.fill('#f3f1ea');
            // The waistcoat over the shirt, open at the neck, with buttons.
            p.poly([[0.0, 0.62], [0.36, 0.62], [0.47, 0.75], [0.5, 0.35], [0.53, 0.75], [0.64, 0.62], [1, 0.62], [1, -0.35],
                [0, -0.35]], dark);
            [0.25, 0.05, -0.15].forEach((t) => p.dot(0.505, t, 4, '#b9b9b9'));
        });
        const tartan = paintTexture(kit, (p) => p.tartan(mix(o.colour, '#000000', 0.25), [[dark, 0.02, 14],
            [mix(o.accent, '#ffffff', 0.1), 0.09, 4], [mix(o.colour, '#ffffff', 0.35), 0.12, 6]]));
        tartan.wrapS = kit.THREE.RepeatWrapping;
        tartan.wrapT = kit.THREE.RepeatWrapping;
        const kiltm = cloth(kit, null, tartan);
        const sock = cloth(kit, '#e9e4d6');
        const shirt = cloth(kit, '#f3f1ea');
        const kilt = hangingCloth(kit, kiltm, {top: -0.32, length: 0.36, flare: 0.035, opening: 0, pleats: 22});
        const half = body.length / 2 + body.radius;
        const leather = kit.bm(new kit.THREE.MeshStandardMaterial({color: '#4a2f1d', roughness: 0.6}));
        const sporran = new kit.THREE.Mesh(kit.bg(new kit.THREE.SphereGeometry(0.045, 12, 8)), leather);
        sporran.scale.set(1, 1.2, 0.45);
        sporran.position.set(0, -half * 0.62, -kit.torsoRadius(-half * 0.6) * 0.82 - 0.045);
        return {
            torso: {body: cloth(kit, null, map), hips: kiltm}, rings: false,
            parts: [shirtCollar(kit, shirt, body, 0.035), belt(kit, leather, kit.bm(new kit.THREE.MeshStandardMaterial({
                color: '#c8c8c8', roughness: 0.3, metalness: 0.7})), body, -0.32, 0.028), sporran],
            arms: {upper: shirt, fore: shirt, cuff: shirt},
            legs: {hip: kiltm, thigh: o.skinmaterial, knee: o.skinmaterial, shin: sock, ankle: sock},
            shoe: {shoe: kit.bm(new kit.THREE.MeshStandardMaterial({color: '#3b2416', roughness: 0.45})), sole: leather},
            cloth: kilt,
        };
    },
};
