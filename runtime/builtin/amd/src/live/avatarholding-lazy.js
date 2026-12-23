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
 * What a person holds in the right hand (an appearance's `holding`): papers, a tray, a lantern, a bag, a hat (THINGS).
 * Small things made in code, one mesh each (the lamp's light a second), in their own frame: upright, ahead is -Z, the
 * place where the hand has them at the origin. live/avatarmodel-lazy puts them in the hand, brings the arm to where the
 * thing asks for it (arm()) and takes them away while that hand waves, points or carries, and for somebody seated.
 *
 * @module     vrroomruntime_builtin/live/avatarholding-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** What there is to hold, in the designer's order. */
const THINGS = Object.freeze(['papers', 'clipboard', 'notebook', 'pen', 'keys', 'calipers', 'pipe', 'tray', 'chopsticks',
    'cloth', 'lamp', 'bag', 'satchel', 'bowler', 'tophat']);

/** The appearance key drawn here: key → {values, default, groups}. */
export const APPEARANCE = Object.freeze({
    holding: Object.freeze({values: Object.freeze(['none', ...THINGS]), 'default': 'none',
        groups: Object.freeze(Object.fromEntries([['none', 'none'], ...THINGS.map((id) => [id, 'things'])]))}),
});

/** Fixed colours. */
const COLOURS = Object.freeze({paper: '#fffdf6', ink: '#6d6a66', felt: '#1d1b1c', band: '#3b3536', leather: '#3a2519',
    leatherlight: '#5b3b27', brass: '#b98f3c', iron: '#2b2b2e', silver: '#c9cdd2', plate: '#f3f1ea', wood: '#7a5433',
    flame: '#ffd890', steel: '#a9b0b8', canvas: '#8d8262', canvasdark: '#6f6549', linen: '#eceade', stripe: '#7f98b4',
    bamboo: '#c9a765', briar: '#5a2f1c', black: '#1a1a1c'});

/**
 * A maker of one thing's geometry: parts, each moved into place and in its colour, all in one mesh.
 *
 * @param {Object} kit The avatar's kit (THREE, mergeGeometries, bg, bm).
 * @returns {Object} {add(geometry, colour, at, turn), mesh(material settings)}
 */
const parts = (kit) => {
    const THREE = kit.THREE;
    const list = [];
    return {
        /**
         * Add a part.
         *
         * @param {Object} geometry THREE.BufferGeometry.
         * @param {string} colour '#rrggbb'
         * @param {number[]} at [x, y, z] (m)
         * @param {number[]} turn [x, y, z] (radians)
         */
        add(geometry, colour, at = [0, 0, 0], turn = [0, 0, 0]) {
            const plain = geometry.index ? geometry.toNonIndexed() : geometry;
            plain.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at),
                new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
            const c = new THREE.Color(colour);
            const count = plain.attributes.position.count;
            plain.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((v, k) =>
                [c.r, c.g, c.b][k % 3]), 3));
            plain.deleteAttribute('uv');
            list.push(plain);
        },
        /**
         * The thing.
         *
         * @param {Object} settings Of its material.
         * @returns {Object} THREE.Mesh
         */
        mesh(settings = {}) {
            const merged = kit.bg(kit.mergeGeometries(list));
            // Merged, the parts follow each other: their colours too.
            const colours = new Float32Array(merged.attributes.position.count * 3);
            let start = 0;
            list.forEach((part) => {
                colours.set(part.attributes.color.array, start);
                start += part.attributes.color.array.length;
                part.dispose();
            });
            merged.setAttribute('color', new THREE.BufferAttribute(colours, 3));
            return new THREE.Mesh(merged, kit.bm(new THREE.MeshStandardMaterial(Object.assign({
                vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide}, settings))));
        },
    };
};

/** The cloth on a table: how wide and deep (m), and how far under the place the hand has it the table is (m). */
const LYING = Object.freeze({wide: 0.21, deep: 0.2, under: 0.024});

/**
 * The cloth spread under a hand that wipes: level, a little rumpled, its hem not straight, two stripes along one side.
 *
 * @param {Object} kit The avatar's kit.
 * @returns {Object} THREE.Mesh
 */
const lyingCloth = (kit) => {
    const p = parts(kit);
    const sheet = (from, to, colour, off) => {
        const g = new kit.THREE.PlaneGeometry(1, 1, 14, 12);
        const pos = g.attributes.position;
        for (let k = 0; k < pos.count; k++) {
            const x = from + (to - from) * (pos.getX(k) + 0.5) - 0.5;
            const z = pos.getY(k);
            const fold = 0.5 + 0.5 * Math.sin(x * 11 + 3 * z) * Math.cos(z * 9 - 2 * x);
            pos.setXYZ(k, LYING.wide * x * (1 + 0.07 * Math.sin(z * 8 + 1)), off - LYING.under + 0.007 * fold,
                LYING.deep * z * (1 + 0.08 * Math.sin(x * 7)) - 0.01);
        }
        g.computeVertexNormals();
        p.add(g, colour);
    };
    sheet(0, 1, COLOURS.linen, 0);
    [0.8, 0.88].forEach((at) => sheet(at, at + 0.035, COLOURS.stripe, 0.0012));
    const mesh = p.mesh({roughness: 0.95});
    mesh.visible = false;
    return mesh;
};

/** The things that can lie under the hand: their second mesh does. */
const LIES = Object.freeze(['cloth']);

/**
 * The makers: thing → (kit, accent '#rrggbb') → its meshes. The origin is where the hand has it.
 */
const MAKERS = {
    // A few sheets, a little out of line, leaning back towards the reader, lines of writing on the first.
    papers: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const lean = -0.55;
        [[0.004, 0, 0.05], [-0.006, 0.0025, -0.03], [0, 0.005, 0]].forEach(([x, z, roll], k) => p.add(
            new THREE.BoxGeometry(0.2, 0.28, 0.0012), k < 2 ? '#f0eadb' : COLOURS.paper, [x - 0.05, 0.105, 0.05 + z],
            [lean, 0, roll]));
        for (let k = 0; k < 8; k++) {
            const up = 0.2 - k * 0.027;
            // On the side the reader sees.
            p.add(new THREE.BoxGeometry(k === 7 ? 0.09 : 0.155, 0.0035, 0.0006), COLOURS.ink,
                [-0.05 - (k === 7 ? 0.032 : 0), 0.105 + (up - 0.105) * Math.cos(lean) + 0.001,
                    0.0565 + (up - 0.105) * -Math.sin(lean) * -1], [lean, 0, 0]);
        }
        // Paper lets the light through: never as dark as its shaded side would be.
        return [p.mesh({emissive: new THREE.Color('#8a867c'), emissiveIntensity: 0.55})];
    },
    // A clipboard: a board with a clip at its top, one sheet.
    clipboard: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const lean = -0.55;
        const at = (up, off = 0) => [-0.05, 0.105 + up * Math.cos(lean) + off * Math.sin(-lean),
            0.05 + up * Math.sin(lean) + off * Math.cos(lean)];
        p.add(new THREE.BoxGeometry(0.215, 0.305, 0.005), COLOURS.wood, at(0), [lean, 0, 0]);
        p.add(new THREE.BoxGeometry(0.192, 0.265, 0.0014), COLOURS.paper, at(-0.008, 0.0036), [lean, 0, 0]);
        p.add(new THREE.BoxGeometry(0.1, 0.022, 0.012), COLOURS.steel, at(0.137, 0.006), [lean, 0, 0]);
        for (let k = 0; k < 7; k++) {
            p.add(new THREE.BoxGeometry(0.15, 0.0035, 0.0006), COLOURS.ink, at(0.08 - k * 0.028, 0.0046), [lean, 0, 0]);
        }
        return [p.mesh()];
    },
    // A notebook held open in one hand: two halves in a flat V, lines on both pages.
    notebook: (kit, accent) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        [-1, 1].forEach((s) => {
            const turn = [-0.95, 0, s * 0.16];
            const along = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(...turn));
            const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...turn));
            const out = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...turn));
            const at = (x, y, z) => new THREE.Vector3(-0.02, 0.05, 0.01).addScaledVector(along, s * x).addScaledVector(up, y)
                .addScaledVector(out, z).toArray();
            p.add(new THREE.BoxGeometry(0.106, 0.156, 0.004), accent, at(0.053, 0, 0), turn);
            p.add(new THREE.BoxGeometry(0.1, 0.148, 0.005), COLOURS.paper, at(0.051, 0, 0.004), turn);
            for (let k = 0; k < 5; k++) {
                p.add(new THREE.BoxGeometry(0.074, 0.003, 0.0006), COLOURS.ink, at(0.052, 0.048 - k * 0.023, 0.007), turn);
            }
        });
        return [p.mesh()];
    },
    // A ring of old keys.
    keys: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        p.add(new THREE.TorusGeometry(0.036, 0.003, 6, 22), COLOURS.iron, [0, -0.03, 0], [0, Math.PI / 2, 0]);
        [[-0.42, 0.075, COLOURS.brass], [-0.08, 0.092, COLOURS.steel], [0.26, 0.082, COLOURS.brass], [0.55, 0.07, COLOURS.iron]]
            .forEach(([swing, long, colour], k) => {
                const from = [(k - 1.5) * 0.004, -0.03 - 0.036 * Math.cos(swing), 0.036 * Math.sin(swing)];
                const turn = [-swing * 0.6, 0, (k - 1.5) * 0.16];
                const down = new THREE.Vector3(0, -1, 0).applyEuler(new THREE.Euler(...turn));
                const at = (d, z = 0) => [from[0] + down.x * d, from[1] + down.y * d, from[2] + down.z * d + z];
                p.add(new THREE.TorusGeometry(0.0125, 0.0032, 5, 14), colour, at(0.012), [turn[0], Math.PI / 2, 0]);
                p.add(new THREE.CylinderGeometry(0.0032, 0.0032, long - 0.02, 6), colour, at(0.024 + (long - 0.02) / 2), turn);
                p.add(new THREE.BoxGeometry(0.004, 0.017, 0.016), colour, at(long - 0.004, 0.009), turn);
            });
        return [p.mesh({roughness: 0.4, metalness: 0.5})];
    },
    // Drawing calipers (a pair of dividers): two pointed legs from one joint.
    calipers: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        p.add(new THREE.SphereGeometry(0.011, 10, 8), COLOURS.brass, [0, 0.012, -0.004]);
        [-1, 1].forEach((s) => {
            const turn = [0.55, 0, s * 0.2];
            const down = new THREE.Vector3(0, -1, 0).applyEuler(new THREE.Euler(...turn));
            const at = (d) => [down.x * d, 0.012 + down.y * d, -0.004 + down.z * d];
            p.add(new THREE.CylinderGeometry(0.0052, 0.004, 0.1, 7), COLOURS.brass, at(0.052), turn);
            p.add(new THREE.CylinderGeometry(0.0036, 0.0006, 0.055, 7), COLOURS.steel, at(0.128), turn);
        });
        return [p.mesh({roughness: 0.35, metalness: 0.45})];
    },
    // A briar pipe, not lit.
    pipe: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        p.add(new THREE.CylinderGeometry(0.019, 0.015, 0.045, 16, 1, true), COLOURS.briar, [-0.005, 0.034, -0.045]);
        p.add(new THREE.SphereGeometry(0.0152, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), COLOURS.briar,
            [-0.005, 0.0115, -0.045]);
        p.add(new THREE.CircleGeometry(0.0165, 16), COLOURS.black, [-0.005, 0.046, -0.045], [-Math.PI / 2, 0, 0]);
        p.add(new THREE.CylinderGeometry(0.0058, 0.0075, 0.06, 8), COLOURS.briar, [-0.005, 0.023, -0.008], [1.3, 0, 0]);
        p.add(new THREE.CylinderGeometry(0.0036, 0.0055, 0.062, 8), COLOURS.black, [-0.005, 0.041, 0.05], [1.25, 0, 0]);
        return [p.mesh({roughness: 0.35})];
    },
    // Long cooking chopsticks, close together, the tips ahead and down.
    chopsticks: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        [-1, 1].forEach((s) => {
            const turn = [1.95, 0, s * 0.03 - 0.12];
            const along = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...turn));
            const at = (d) => [s * 0.006 + along.x * d, along.y * d, along.z * d];
            p.add(new THREE.CylinderGeometry(0.0025, 0.0046, 0.31, 7), COLOURS.bamboo, at(-0.07), [turn[0], 0, turn[2]]);
            p.add(new THREE.CylinderGeometry(0.0048, 0.0049, 0.02, 7), COLOURS.leatherlight, at(-0.2), turn);
        });
        return [p.mesh({roughness: 0.6})];
    },
    // A kitchen cloth hanging from the hand, folded once, two stripes near its hem; the second lies under the palm (lay()).
    cloth: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        [[0.013, 0.29, 0], [-0.013, 0.24, 1.3]].forEach(([x, long, phase]) => {
            const sheet = (from, to, colour, off) => {
                const g = new THREE.PlaneGeometry(1, 1, 12, 5);
                const pos = g.attributes.position;
                for (let k = 0; k < pos.count; k++) {
                    const across = pos.getX(k);
                    const down = from + (to - from) * (0.5 - pos.getY(k));
                    const wide = 0.055 + 0.13 * Math.sqrt(down);
                    pos.setXYZ(k, x * (1 + 2 * down) + off + 0.011 * Math.sin(across * 15 + phase) * (0.3 + down), -long * down,
                        across * wide);
                }
                g.computeVertexNormals();
                p.add(g, colour, [0, 0.004, 0]);
            };
            sheet(0, 1, COLOURS.linen, 0);
            [0.8, 0.88].forEach((at) => [-0.0012, 0.0012].forEach((off) => sheet(at, at + 0.035, COLOURS.stripe, off)));
        });
        return [p.mesh({roughness: 0.95}), lyingCloth(kit)];
    },
    // A pen, its nib ahead and down, a little bigger than life so that it is seen.
    pen: (kit, accent) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const turn = [-0.9, 0, 0.35];
        const along = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...turn));
        const at = (d) => along.clone().multiplyScalar(d).toArray();
        p.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.12, 8), accent, at(0.03), turn);
        p.add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.012, 8), COLOURS.brass, at(0.0), turn);
        p.add(new THREE.ConeGeometry(0.005, 0.026, 8), COLOURS.brass, at(-0.043), [turn[0] + Math.PI, 0, -turn[2]]);
        return [p.mesh({roughness: 0.35, metalness: 0.2})];
    },
    // A round wooden tray with a covered plate and a cup.
    tray: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const [x, z] = [-0.03, -0.04];
        p.add(new THREE.CylinderGeometry(0.185, 0.175, 0.012, 28), COLOURS.wood, [x, 0.022, z]);
        p.add(new THREE.TorusGeometry(0.182, 0.008, 6, 28), COLOURS.wood, [x, 0.032, z], [Math.PI / 2, 0, 0]);
        p.add(new THREE.CylinderGeometry(0.115, 0.08, 0.014, 24), COLOURS.plate, [x - 0.03, 0.036, z]);
        p.add(new THREE.SphereGeometry(0.095, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), COLOURS.silver, [x - 0.03, 0.043, z]);
        p.add(new THREE.SphereGeometry(0.012, 8, 6), COLOURS.silver, [x - 0.03, 0.146, z]);
        p.add(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 14), COLOURS.plate, [x + 0.115, 0.053, z + 0.02]);
        return [p.mesh({roughness: 0.45, metalness: 0.1})];
    },
    // A lantern hanging from its ring: four panes, a flame inside that shines by itself.
    lamp: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        p.add(new THREE.TorusGeometry(0.036, 0.0045, 6, 18, Math.PI), COLOURS.iron, [0, -0.034, 0], [0, Math.PI / 2, 0]);
        p.add(new THREE.ConeGeometry(0.062, 0.05, 4), COLOURS.iron, [0, -0.062, 0], [0, Math.PI / 4, 0]);
        p.add(new THREE.BoxGeometry(0.098, 0.012, 0.098), COLOURS.iron, [0, -0.09, 0]);
        p.add(new THREE.BoxGeometry(0.104, 0.018, 0.104), COLOURS.iron, [0, -0.233, 0]);
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([x, z]) => p.add(new THREE.BoxGeometry(0.009, 0.14, 0.009), COLOURS.iron,
            [x * 0.044, -0.16, z * 0.044]));
        const light = parts(kit);
        light.add(new THREE.SphereGeometry(0.02, 10, 8), COLOURS.flame, [0, -0.165, 0]);
        light.add(new THREE.ConeGeometry(0.015, 0.045, 10), COLOURS.flame, [0, -0.14, 0]);
        light.add(new THREE.BoxGeometry(0.078, 0.128, 0.078), '#c9822e', [0, -0.16, 0]);
        return [p.mesh({roughness: 0.5, metalness: 0.4}),
            light.mesh({emissive: new THREE.Color('#ffb648'), emissiveIntensity: 0.75, transparent: true, opacity: 0.62,
                depthWrite: false})];
    },
    // A doctor's bag, hanging from its handle, its length the way the person faces.
    bag: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const side = new THREE.Shape();
        side.moveTo(-0.085, -0.24);
        side.lineTo(0.085, -0.24);
        side.lineTo(0.08, -0.13);
        side.quadraticCurveTo(0.05, -0.065, 0.014, -0.06);
        side.lineTo(-0.014, -0.06);
        side.quadraticCurveTo(-0.05, -0.065, -0.08, -0.13);
        const body = new THREE.ExtrudeGeometry(side, {depth: 0.32, bevelEnabled: false, curveSegments: 5});
        p.add(body, COLOURS.leather, [0, 0, -0.16]);
        p.add(new THREE.BoxGeometry(0.034, 0.014, 0.315), COLOURS.brass, [0, -0.06, 0]);
        p.add(new THREE.BoxGeometry(0.026, 0.02, 0.03), COLOURS.brass, [0, -0.052, 0]);
        p.add(new THREE.TorusGeometry(0.052, 0.0085, 7, 16, Math.PI), COLOURS.leatherlight, [0, -0.05, 0], [0, Math.PI / 2, 0]);
        [-0.11, 0.11].forEach((z) => p.add(new THREE.BoxGeometry(0.176, 0.02, 0.022), COLOURS.leatherlight, [0, -0.236, z]));
        return [p.mesh({roughness: 0.5})];
    },
    // A canvas satchel hanging from its strap, the flap outwards.
    satchel: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        [-1, 1].forEach((s) => p.add(new THREE.BoxGeometry(0.004, 0.17, 0.026), COLOURS.canvasdark, [0, -0.075, s * 0.058],
            [s * -0.72, 0, 0]));
        p.add(new THREE.BoxGeometry(0.085, 0.2, 0.27), COLOURS.canvas, [0, -0.24, 0]);
        p.add(new THREE.BoxGeometry(0.093, 0.125, 0.276), COLOURS.canvasdark, [0.001, -0.2, 0]);
        [-0.07, 0.07].forEach((z) => {
            p.add(new THREE.BoxGeometry(0.004, 0.09, 0.02), COLOURS.leatherlight, [0.049, -0.245, z]);
            p.add(new THREE.BoxGeometry(0.006, 0.02, 0.026), COLOURS.brass, [0.05, -0.27, z]);
        });
        return [p.mesh({roughness: 0.9})];
    },
    // A top hat taken off: held by its brim beside the leg, the crown outwards.
    tophat: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const profile = [[0, 0.155], [0.092, 0.155], [0.095, 0.15], [0.086, 0.07], [0.088, 0], [0.125, -0.003], [0.138, 0.01]]
            .map(([r, y]) => new THREE.Vector2(r, y));
        const turn = [0, 0, -Math.PI / 2 - 0.1];
        const at = [0.012, -0.13, 0];
        p.add(new THREE.LatheGeometry(profile, 28), COLOURS.felt, at, turn);
        p.add(new THREE.CylinderGeometry(0.0885, 0.09, 0.03, 28, 1, true), COLOURS.band, [at[0] + 0.018, at[1] + 0.0018, 0], turn);
        return [p.mesh({roughness: 0.3})];
    },
    // A bowler taken off: held by its brim beside the leg, the crown outwards.
    bowler: (kit) => {
        const p = parts(kit);
        const THREE = kit.THREE;
        const profile = [[0, 0.115], [0.045, 0.112], [0.076, 0.095], [0.09, 0.06], [0.094, 0.0], [0.13, -0.002], [0.142, 0.012]]
            .map(([r, y]) => new THREE.Vector2(r, y));
        const turn = [0, 0, -Math.PI / 2 - 0.12];
        const at = [0.012, -0.135, 0];
        p.add(new THREE.LatheGeometry(profile, 26), COLOURS.felt, at, turn);
        p.add(new THREE.CylinderGeometry(0.0955, 0.0965, 0.022, 26, 1, true), COLOURS.band,
            [at[0] + 0.014, at[1] + 0.0016, 0], turn);
        return [p.mesh({roughness: 0.85})];
    },
};

/**
 * Where the hand is for each thing, from the shoulder: down and ahead as shares of the arm's reach, out (m, away from the
 * body's middle), and beyond (m, ahead of the body's front at least); how the hand is turned (facing: the fingers, palm: 0
 * down, a quarter turn inwards, half a turn up) and closed (grip or cup, 0..1).
 */
const HANDS = Object.freeze({
    papers: {down: 0.52, out: -0.03, beyond: 0.17, facing: [-0.35, -0.1, -1], palm: Math.PI / 2, grip: 0.55},
    clipboard: {down: 0.52, out: -0.03, beyond: 0.17, facing: [-0.35, -0.1, -1], palm: Math.PI / 2, grip: 0.55},
    notebook: {down: 0.5, out: -0.04, beyond: 0.17, facing: [-0.3, 0.1, -1], palm: Math.PI * 0.85, cup: 0.4},
    keys: {down: 0.46, out: 0.03, beyond: 0.16, facing: [-0.2, -0.05, -1], palm: Math.PI * 0.3, grip: 0.9},
    calipers: {down: 0.5, out: 0.0, beyond: 0.16, facing: [-0.35, 0.05, -1], palm: Math.PI * 0.4, grip: 0.75},
    pipe: {down: 0.42, out: -0.03, beyond: 0.13, facing: [-0.45, 0.1, -1], palm: Math.PI * 0.55, grip: 0.7},
    chopsticks: {down: 0.5, out: 0.02, beyond: 0.15, facing: [-0.3, 0, -1], palm: Math.PI * 0.35, grip: 0.8},
    cloth: {down: 0.94, out: 0.13, beyond: null, facing: [0, -1, -0.02], palm: Math.PI / 2, grip: 0.95},
    satchel: {down: 0.94, out: 0.14, beyond: null, facing: [0, -1, -0.02], palm: Math.PI / 2, grip: 0.95},
    tophat: {down: 0.94, out: 0.075, beyond: null, facing: [0, -1, -0.02], palm: Math.PI / 2, grip: 0.5},
    pen: {down: 0.5, out: 0.02, beyond: 0.15, facing: [-0.35, 0.05, -1], palm: Math.PI * 0.42, grip: 0.8},
    tray: {down: 0.44, out: 0.02, beyond: 0.2, facing: [-0.25, 0.08, -1], palm: Math.PI, cup: 0.15},
    lamp: {down: 0.4, out: 0.05, beyond: 0.2, facing: [-0.1, -0.05, -1], palm: Math.PI * 0.2, grip: 0.95},
    bag: {down: 0.94, out: 0.15, beyond: null, facing: [0, -1, -0.02], palm: Math.PI / 2, grip: 0.95},
    bowler: {down: 0.94, out: 0.075, beyond: null, facing: [0, -1, -0.02], palm: Math.PI / 2, grip: 0.5},
});

/**
 * Make what a person holds.
 *
 * @param {Object} kit The avatar's kit.
 * @param {string} id What.
 * @param {string} accent The person's accent colour ('#rrggbb').
 * @returns {Object|null} {group (THREE.Group, hidden), arm(body), lay(flat)}, or null for nothing.
 */
export const buildHolding = (kit, id, accent) => {
    if (!Object.prototype.hasOwnProperty.call(MAKERS, id)) {
        return null;
    }
    const group = new kit.THREE.Group();
    group.name = 'holding';
    group.visible = false;
    MAKERS[id](kit, accent).forEach((mesh) => {
        mesh.name = 'holdingpart';
        group.add(mesh);
    });
    const hand = HANDS[id];
    return {
        group: group,
        /**
         * Where the right hand goes for it, a frame's hand (avatarmodel reachHand()) in the body's frame.
         *
         * @param {Object} body {shoulder [x, y, z] (the right one), reach (m, the arm's), front (m, how far ahead the body's
         *     front is)}
         * @returns {Object} {wrist, facing, palm, grip, cup}
         */
        arm(body) {
            return {wrist: [body.shoulder[0] + hand.out, body.shoulder[1] - body.reach * hand.down,
                hand.beyond === null ? 0 : -body.front - hand.beyond], facing: hand.facing, palm: hand.palm,
            grip: hand.grip || 0, cup: hand.cup || 0};
        },
        /**
         * Lay it under the hand: what hangs is gathered up while the rest spreads out on the table.
         *
         * @param {number} flat 0 as the hand has it .. 1 lying.
         * @returns {boolean} Whether it is shown: what cannot lie is put away.
         */
        lay(flat) {
            if (LIES.indexOf(id) < 0) {
                return flat < 0.5;
            }
            const [hanging, lying] = group.children;
            const left = Math.max(0, 1 - 1.7 * flat);
            const spread = Math.min(1, Math.max(0, (flat - 0.25) * 2));
            hanging.visible = left > 0;
            hanging.scale.y = left || 1;
            lying.visible = spread > 0;
            lying.scale.set(spread || 1, 1, spread || 1);
            return true;
        },
    };
};
