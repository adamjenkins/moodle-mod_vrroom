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
 * What a person holds in the right hand (an appearance's `holding`): papers, a tray, a lamp, a doctor's bag, a bowler, a
 * pen. Small things made in code, one mesh each (the lamp's light a second), in their own frame: upright, ahead is -Z, the
 * place where the hand has them at the origin. live/avatarmodel-lazy puts them in the hand, brings the arm to where the
 * thing asks for it (arm()) and takes them away while that hand waves, points or carries, and for somebody seated.
 *
 * @module     vrroomruntime_builtin/live/avatarholding-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** What there is to hold, in the designer's order. */
const THINGS = Object.freeze(['papers', 'pen', 'tray', 'lamp', 'bag', 'bowler']);

/** The appearance key drawn here: key → {values, default, groups}. */
export const APPEARANCE = Object.freeze({
    holding: Object.freeze({values: Object.freeze(['none', ...THINGS]), 'default': 'none',
        groups: Object.freeze(Object.fromEntries([['none', 'none'], ...THINGS.map((id) => [id, 'things'])]))}),
});

/** Fixed colours. */
const COLOURS = Object.freeze({paper: '#fffdf6', ink: '#6d6a66', felt: '#1d1b1c', band: '#3b3536', leather: '#3a2519',
    leatherlight: '#5b3b27', brass: '#b98f3c', iron: '#2b2b2e', silver: '#c9cdd2', plate: '#f3f1ea', wood: '#7a5433',
    flame: '#ffd890', steel: '#8f969e'});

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
 * @returns {Object|null} {group (THREE.Group, hidden), arm(body)}, or null for nothing.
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
    };
};
