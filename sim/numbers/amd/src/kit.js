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
 * The toolbox of the Number Fair's machines: the same grips, figures, colours and materials for all, so that they feel alike.
 *
 * @module     vrroomsim_numbers/kit
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} What a hand takes: warm red, and nothing else on a machine is. */
const RED = 0xd8342b;

/** @var {number} How much a grip shines by itself: the machines stand with their backs to the evening sun. */
const DIM = 0.12;

/** @var {number} How many pieces a slice's arc is drawn with. */
const ARC = 48;

/** @var {Object} The fair's colours of the parts, as on its boards and its wall: a child finds the eighths by their blue. */
const PART = Object.fromEntries([[1, 0xfff3d2], [2, 0xf4675b], [3, 0xf79a3e], [4, 0xffd23e], [5, 0x6cc25f], [6, 0x40c1b4],
    [8, 0x5fa8f5], [10, 0xb48bee], [12, 0xb98a5e]]);

/**
 * Several shapes as one, which keeps the corners its triangles share.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} parts BufferGeometries, where they are to be; they are disposed of.
 * @returns {Object} One BufferGeometry: positions, normals, and colours if every part has them.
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
 * The greatest common divisor.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * A number as a fraction in its simplest form, or null when it is none with these denominators.
 *
 * @param {number} x
 * @param {number[]} [dens]
 * @returns {Object|null} {num, den}
 */
export const fraction = (x, dens = [1, 2, 3, 4, 6, 8, 12]) => {
    for (const den of dens) {
        const num = Math.round(x * den);
        if (Math.abs(num / den - x) < 1e-4) {
            const by = gcd(Math.abs(num), den) || 1;
            return {num: num / by, den: den / by};
        }
    }
    return null;
};

/**
 * On the way to a goal: quick at first, then softer, never past it.
 *
 * @param {number} now
 * @param {number} goal
 * @param {number} seconds Since the last frame.
 * @param {number} [speed]
 * @returns {number}
 */
export const ease = (now, goal, seconds, speed = 6) => {
    const next = goal + (now - goal) * Math.exp(-speed * Math.max(0, seconds));
    return Math.abs(next - goal) < 1e-4 ? goal : next;
};

/**
 * A number as it is written: at most three decimals, no zeros after.
 *
 * @param {number} x
 * @returns {string}
 */
const written = (x) => String(Math.round(x * 1000) / 1000);

/**
 * How much a paint shines by itself: plain ones most, brass, glass and those coloured point by point little.
 *
 * @param {Object} how
 * @returns {number}
 */
const glowing = (how) => {
    if (how.glass || how.vertex || how.ghost) {
        return 0.06;
    }
    return how.metal ? 0.12 : 0.28;
};

/**
 * The toolbox.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object}
 */
export const createKit = (THREE) => {
    const paints = new Map();
    const own = [];
    const paint = (colour, how = {}) => {
        const key = [colour, how.metal, how.rough, how.glass, how.glow, how.vertex, how.ghost].join('|');
        if (!paints.has(key)) {
            paints.set(key, new THREE.MeshStandardMaterial(Object.assign({color: colour, metalness: how.metal || 0,
                roughness: how.rough === undefined ? 0.6 : how.rough}, how.glass ? {transparent: true, opacity: how.glass,
                depthWrite: false} : {}, how.ghost ? {transparent: true, opacity: how.ghost, depthWrite: false} : {},
                how.vertex ? {vertexColors: true} : {}, {emissive: colour, emissiveIntensity: how.glow || glowing(how)})));
        }
        return paints.get(key);
    };
    const brass = () => paint(0xd9a441, {metal: 0.55, rough: 0.32});
    const wood = () => paint(0x9a6237, {rough: 0.75});
    const cream = () => paint(0xfdf1d8, {rough: 0.8});
    const glass = () => paint(0xd8f0f4, {glass: 0.24, rough: 0.08});
    const mesh = (geometry, material, at) => {
        const made = new THREE.Mesh(geometry, material);
        if (at) {
            made.position.set(...at);
        }
        return made;
    };
    const box = (w, h, d, material) => mesh(new THREE.BoxGeometry(w, h, d), material);
    const cylinder = (r, h, material, {top = r, sides = 32} = {}) => mesh(new THREE.CylinderGeometry(top, r, h, sides), material);
    const tube = (points, r, material) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(...p))), Math.max(8, points.length * 8), r, 10), material);

    /**
     * A slice of a disc that can open and close: angles in turns from 12 o'clock, clockwise; it faces +z, its back at z = 0.
     *
     * @param {number} r
     * @param {number} thick
     * @param {Object} material
     * @returns {Object} THREE.Mesh with set(from, to)
     */
    const slice = (r, thick, material) => {
        const n = ARC + 1;
        // Front: hub and rim; the rim's side; the two cut sides.
        const count = 1 + n + 2 * n + 8;
        const position = new Float32Array(count * 3);
        const normal = new Float32Array(count * 3);
        const index = [];
        for (let i = 0; i < ARC; i++) {
            index.push(0, 2 + i, 1 + i);
            const a = 1 + n + 2 * i;
            index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
        const c = 1 + 3 * n;
        index.push(c, c + 2, c + 1, c, c + 3, c + 2, c + 4, c + 5, c + 6, c + 4, c + 6, c + 7);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setIndex(index);
        const made = mesh(geometry, material);
        const put = (k, x, y, z, nx, ny, nz) => {
            position.set([x, y, z], k * 3);
            normal.set([nx, ny, nz], k * 3);
        };
        let shown = '';
        made.set = (from, to) => {
            const key = `${from}|${to}`;
            made.visible = to - from > 1e-4;
            if (key === shown || !made.visible) {
                return made;
            }
            shown = key;
            put(0, 0, 0, thick, 0, 0, 1);
            for (let i = 0; i < n; i++) {
                const w = 2 * Math.PI * (from + (to - from) * i / ARC);
                const x = Math.sin(w);
                const y = Math.cos(w);
                put(1 + i, r * x, r * y, thick, 0, 0, 1);
                put(1 + n + 2 * i, r * x, r * y, thick, x, y, 0);
                put(2 + n + 2 * i, r * x, r * y, 0, x, y, 0);
            }
            [from, to].forEach((turn, side) => {
                const w = 2 * Math.PI * turn;
                const x = Math.sin(w);
                const y = Math.cos(w);
                const s = side ? 1 : -1;
                [[0, 0, 0], [r * x, r * y, 0], [r * x, r * y, thick], [0, 0, thick]].forEach((p, k) =>
                    put(1 + 3 * n + side * 4 + k, ...p, s * y, -s * x, 0));
            });
            geometry.attributes.position.needsUpdate = true;
            geometry.attributes.normal.needsUpdate = true;
            geometry.computeBoundingSphere();
            return made;
        };
        return made.set(0, 1);
    };
    const disc = (r, from, to, thick, material) => slice(r, thick, material).set(from, to);

    const gear = (r, teeth, thick, material) => {
        const shape = new THREE.Shape();
        const deep = Math.min(0.03, Math.PI * r / teeth);
        for (let i = 0; i < teeth; i++) {
            [[0, -1], [0.18, 1], [0.5, 1], [0.68, -1]].forEach(([part, out], k) => {
                const w = 2 * Math.PI * (i + part) / teeth;
                const at = [(r + out * deep / 2) * Math.sin(w), (r + out * deep / 2) * Math.cos(w)];
                shape[i === 0 && k === 0 ? 'moveTo' : 'lineTo'](...at);
            });
        }
        shape.closePath();
        const hole = new THREE.Path();
        hole.absarc(0, 0, r * 0.12, 0, 2 * Math.PI, true);
        shape.holes.push(hole);
        return mesh(new THREE.ExtrudeGeometry(shape, {depth: thick, bevelEnabled: false, curveSegments: 12}), material);
    };

    /**
     * Make one mesh of each paint of a group's meshes (their own places and turns taken in): fewer drawn pieces.
     *
     * @param {Object} group THREE.Group; what moves by itself must not be in it.
     * @returns {Object} The group
     */
    const merge = (group) => {
        group.updateMatrixWorld(true);
        const home = group.matrixWorld.clone().invert();
        const by = new Map();
        const old = [];
        group.traverse((o) => {
            if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
                old.push(o);
                by.set(o.material, (by.get(o.material) || []).concat(o));
            }
        });
        const shapes = Array.from(by, ([material, list]) => {
            const joined = join(THREE, list.map((o) => o.geometry.clone().applyMatrix4(home.clone().multiply(o.matrixWorld))));
            return mesh(joined, material);
        });
        old.forEach((o) => {
            o.parent.remove(o);
            o.geometry.dispose();
        });
        shapes.forEach((shape) => group.add(shape));
        return group;
    };

    /**
     * What a hand takes: its red part lights up while it is pointed at or held (userData.light(how), 0 to 1; the engine calls it).
     *
     * @param {string} kind crank, knob, lever, ring, ball or slide.
     * @param {Object} [size] {radius, length, width, colour; a crank's hub (its radius) and arm (how wide)}
     * @returns {Object} THREE.Group, its origin on its axis, which is its own z
     */
    // eslint-disable-next-line complexity
    const grip = (kind, size = {}) => {
        const group = new THREE.Group();
        const red = new THREE.MeshStandardMaterial({color: size.colour || RED, roughness: 0.35, emissive: 0xff5a30,
            emissiveIntensity: DIM});
        own.push(red);
        const ball = (rad, at) => group.add(mesh(new THREE.SphereGeometry(rad, 24, 16), red, at));
        const r = size.radius || 0.2;
        if (kind === 'crank') {
            const hub = cylinder(size.hub || 0.05, 0.08, brass());
            hub.rotation.x = Math.PI / 2;
            hub.position.z = 0.02;
            const arm = box(size.arm || 0.045, r + 0.03, 0.025, brass());
            arm.position.set(0, r / 2, 0.05);
            const pin = cylinder(0.014, 0.12, brass());
            pin.rotation.x = Math.PI / 2;
            pin.position.set(0, r, 0.1);
            group.add(hub, arm, pin);
            ball(size.width ? size.width / 2 : 0.08, [0, r, 0.17]);
        } else if (kind === 'knob' || kind === 'ring') {
            const wheel = mesh(new THREE.TorusGeometry(r, kind === 'ring' ? 0.035 : 0.045, 14, 48), red);
            wheel.position.z = 0.05;
            group.add(wheel);
            const studs = kind === 'ring' ? 12 : 6;
            for (let i = 0; i < studs; i++) {
                const w = 2 * Math.PI * i / studs;
                ball(kind === 'ring' ? 0.045 : 0.058, [r * Math.sin(w), r * Math.cos(w), 0.06]);
            }
            if (kind === 'knob') {
                const hub = cylinder(r * 0.3, 0.07, brass());
                hub.rotation.x = Math.PI / 2;
                hub.position.z = 0.035;
                group.add(hub);
                for (let i = 0; i < 3; i++) {
                    const spoke = box(0.03, 2 * r, 0.02, brass());
                    spoke.rotation.z = Math.PI * i / 3;
                    spoke.position.z = 0.045;
                    group.add(spoke);
                }
            }
        } else if (kind === 'ball') {
            const pin = cylinder(0.014, 0.08, brass());
            pin.rotation.x = Math.PI / 2;
            pin.position.z = 0.03;
            group.add(pin);
            ball(size.radius || 0.08, [0, 0, 0.08]);
        } else if (kind === 'lever') {
            const long = size.length || 0.3;
            const hub = cylinder(0.045, 0.09, brass());
            hub.rotation.x = Math.PI / 2;
            hub.position.z = 0.03;
            const stick = cylinder(0.016, long, brass());
            stick.position.set(0, long / 2, 0.05);
            group.add(hub, stick);
            ball(size.width ? size.width / 2 : 0.08, [0, long, 0.05]);
        } else {
            const wide = size.width || 0.16;
            const foot = box(wide * 0.6, 0.06, 0.05, brass());
            foot.position.z = 0.025;
            group.add(foot);
            const bar = mesh(new THREE.CapsuleGeometry(0.05, Math.max(0.01, wide - 0.1), 8, 16), red, [0, 0, 0.1]);
            bar.rotation.z = Math.PI / 2;
            group.add(bar);
        }
        // One drawn piece for each paint; where a hand takes it best (its own frame).
        merge(group);
        group.userData.hold = {crank: [0, r, 0.17], knob: [0, r, 0.09], ring: [0, r, 0.09],
            lever: [0, size.length || 0.3, 0.05]}[kind] || [0, 0, 0.1];
        group.userData.light = (how) => {
            red.emissiveIntensity = DIM + 0.5 * Math.max(0, Math.min(1, how));
        };
        return group;
    };

    /**
     * A figure on a plate: a number, a text of figures, a stacked fraction {num, den, whole?}, or null for none. It faces +z.
     *
     * @param {Object} [look] {height (m), colour, plate (its colour, or null: none)}
     * @returns {Object} THREE.Group with set(what)
     */
    const figure = (look = {}) => {
        const group = new THREE.Group();
        const height = look.height || 0.18;
        let shown;
        let plate = null;
        const clear = () => {
            if (plate) {
                group.remove(plate);
                plate.geometry.dispose();
                plate.material.map.dispose();
                plate.material.dispose();
                plate = null;
            }
        };
        const canvasOf = (what) => {
            const canvas = document.createElement('canvas');
            const g = canvas.getContext('2d');
            const font = (px) => `800 ${px}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
            const stacked = typeof what === 'object';
            const plain = typeof what === 'number' ? written(what) : String(what);
            const whole = stacked ? String(what.whole || '') : plain;
            g.font = font(150);
            const w1 = whole ? g.measureText(whole).width : 0;
            g.font = font(stacked && what.den ? 96 : 150);
            const w2 = stacked && what.den
                ? Math.max(g.measureText(String(what.num)).width, g.measureText(String(what.den)).width) + 18 : 0;
            canvas.width = Math.ceil(w1 + w2 + (w1 && w2 ? 16 : 0) + 64);
            canvas.height = 256;
            if (look.plate !== null) {
                // A stacked fraction's plate has the colour of its parts, as everywhere at the fair.
                const part = stacked && what.den && PART[what.den];
                g.fillStyle = look.plate || (part ? `#${part.toString(16).padStart(6, '0')}` : '#fdf1d8');
                g.beginPath();
                g.roundRect(4, 4, canvas.width - 8, 248, 44);
                g.fill();
                g.lineWidth = 8;
                g.strokeStyle = '#d9a441';
                g.stroke();
            }
            g.fillStyle = look.colour || '#33271c';
            g.textBaseline = 'middle';
            g.textAlign = 'left';
            g.font = font(150);
            g.fillText(whole, 32, 134);
            if (w2) {
                const x = 32 + w1 + (w1 ? 16 : 0) + w2 / 2;
                g.textAlign = 'center';
                g.font = font(96);
                g.fillText(String(what.num), x, 72);
                g.fillText(String(what.den), x, 190);
                g.fillRect(x - w2 / 2, 124, w2, 11);
            }
            return canvas;
        };
        group.set = (what) => {
            const none = what === null || what === undefined;
            const text = !none && typeof what === 'object' ? [what.whole, what.num, what.den].join('/') : String(what);
            const key = none ? '' : text;
            if (key === shown) {
                return group;
            }
            shown = key;
            group.userData.figure = key;
            clear();
            if (key === '' || typeof document === 'undefined') {
                return group;
            }
            const canvas = canvasOf(what);
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 4;
            plate = new THREE.Mesh(new THREE.PlaneGeometry(height * canvas.width / canvas.height, height),
                new THREE.MeshBasicMaterial({map: map, transparent: true, alphaTest: 0.05}));
            plate.raycast = () => undefined;
            group.add(plate);
            return group;
        };
        group.userData.clear = clear;
        return group;
    };

    return {
        RED: RED, A: 0x3277d6, B: 0xf58a24, SUM: 0x4fae50,
        PART: PART,
        paint, brass, wood, cream, glass, box, cylinder, tube, slice, disc, gear, grip, merge, figure, fraction, ease,

        /**
         * Release a group's shapes and figures (the shared paints go with dispose()).
         *
         * @param {Object} group
         */
        free(group) {
            group.traverse((o) => {
                if (o.userData && typeof o.userData.clear === 'function') {
                    o.userData.clear();
                }
                if (o.geometry) {
                    o.geometry.dispose();
                }
            });
        },

        /** Release the paints. */
        dispose() {
            paints.forEach((m) => m.dispose());
            paints.clear();
            own.splice(0).forEach((m) => m.dispose());
        },
    };
};
