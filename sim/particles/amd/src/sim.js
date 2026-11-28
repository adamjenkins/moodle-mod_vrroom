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
 * Particles in a box: an ideal gas behind a piston (simulation module, DESIGN-exhibit-framework-BUILD section 5).
 *
 * Every browser computes the same gas from the exhibit's shared record, with no driver and nothing streamed:
 * - Each particle i has a seeded start (ξ0, η0, ζ0 in box lengths, period 2) and a seeded velocity w (three numbers,
 *   close to a normal distribution), the same in every browser for the exhibit (seed: its item id).
 * - The record carries three accumulators Θ (how many box lengths a particle of unit velocity has travelled along each
 *   axis). They grow at σ(T) / L per second of the exhibit's clock, σ the speed on screen at temperature T and L the
 *   box's length on that axis (the piston sets the length along x).
 * - A particle is at L · reflect(ξ0 + wx Θx) (reflect: back and forth between the walls), and so on for y and z.
 * So a new temperature only changes how fast the gas moves on, and a new volume squeezes or stretches the same
 * particles with the piston: the picture never jumps. A change of number shows or hides the last seeded particles.
 * Late joiners need only the record. Only arithmetic and Math.sqrt are used (exactly rounded in every browser).
 *
 * Readouts, measured from the particles drawn ("kind": "measured"):
 * - pressure: the hits on the piston over the last WINDOW seconds, each weighted by the particle's speed across it,
 *   divided by what the same particles would give on average, times the ideal-gas value P = P0 · (N / N0) · (T / T0) /
 *   V (100 kPa for 150 particles at 300 K in 1 L). So it reads the ideal-gas value give or take the counting's own
 *   scatter (a few per cent for 150 particles), and follows a change at once.
 * - mean speed: the particles' mean speed, as nitrogen at that temperature (about 476 m/s at 300 K): their speeds
 *   scaled so that their mean square is 3kT/m, the rest (how the speeds spread) measured from them.
 *
 * @module     vrroomsim_particles/sim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} The parameters, in the record's order (classes/sim.php params()). */
export const PARAMS = ['particles', 'temperature', 'volume'];

/** @var {number} How many accumulators the record carries (Θx, Θy, Θz). */
export const ACCUMULATORS = 3;

/** @var {number} Most particles (classes/sim.php MAX_PARTICLES). */
export const MAX = 400;

/** @var {number} Speed on screen (m/s) of one standard deviation of a velocity component at T0. */
export const SPEED = 0.45;

/** @var {number} The reference temperature (K), number of particles and pressure (kPa) in 1 L. */
export const T0 = 300;
export const N0 = 150;
export const P0 = 100;

/** @var {number} How long (s of the exhibit's clock) the piston's hits are counted over. */
export const WINDOW = 3;

/** @var {number} Boltzmann's constant (J/K) and the mass of a nitrogen molecule (kg). */
const BOLTZMANN = 1.380649e-23;
const NITROGEN = 4.6518e-26;

/** @var {number} A particle's radius on screen (m). */
const RADIUS = 0.011;

/* eslint-disable no-bitwise */
// The seed and the random numbers are 32-bit integer arithmetic (the same in every browser), which needs bit operations.

/**
 * A 32-bit seed from a text (FNV-1a).
 *
 * @param {string} text The text (the exhibit's item id).
 * @returns {number}
 */
export const hashSeed = (text) => {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    }
    return h >>> 0;
};

/**
 * A seeded random number generator (mulberry32): integer arithmetic only, the same in every browser.
 *
 * @param {number} seed The seed.
 * @returns {Function} () → a number in [0, 1).
 */
const random = (seed) => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
/* eslint-enable no-bitwise */

/**
 * The seeded gas: each particle's start and velocity, and running sums for the readouts.
 *
 * @param {number} seed The seed.
 * @returns {Object} {start: Float64Array(3·MAX), w: Float64Array(3·MAX), wx2: Float64Array(MAX + 1) (Σ wx² of the
 *     first n), speed: Float64Array(MAX + 1) (Σ |w| of the first n), speed2: Float64Array(MAX + 1) (Σ |w|² of the first n)}
 */
export const seeded = (seed) => {
    const next = random(seed);
    const start = new Float64Array(3 * MAX);
    const w = new Float64Array(3 * MAX);
    const wx2 = new Float64Array(MAX + 1);
    const speed = new Float64Array(MAX + 1);
    const speed2 = new Float64Array(MAX + 1);
    // Close to a normal distribution with arithmetic only: twelve uniforms, less six (Irwin-Hall).
    const normal = () => {
        let sum = 0;
        for (let k = 0; k < 12; k++) {
            sum += next();
        }
        return sum - 6;
    };
    for (let i = 0; i < MAX; i++) {
        for (let axis = 0; axis < 3; axis++) {
            start[3 * i + axis] = 2 * next();
        }
        for (let axis = 0; axis < 3; axis++) {
            w[3 * i + axis] = normal();
        }
        const wx = w[3 * i];
        wx2[i + 1] = wx2[i] + wx * wx;
        const square = wx * wx + w[3 * i + 1] * w[3 * i + 1] + w[3 * i + 2] * w[3 * i + 2];
        speed[i + 1] = speed[i] + Math.sqrt(square);
        speed2[i + 1] = speed2[i] + square;
    }
    return {start, w, wx2, speed, speed2};
};

/**
 * A position between the walls for an unfolded coordinate (box lengths): back and forth with period 2.
 *
 * @param {number} u The unfolded coordinate.
 * @returns {number} 0..1
 */
export const reflect = (u) => {
    const m = u - 2 * Math.floor(u / 2);
    return m < 1 ? m : 2 - m;
};

/**
 * The values clamped to the module's range, in record order.
 *
 * @param {number[]} values [particles, temperature, volume]
 * @returns {number[]}
 */
export const clampValues = (values) => {
    const v = Array.isArray(values) ? values : [];
    const n = Math.round(Number(v[0]));
    const t = Number(v[1]);
    const vol = Number(v[2]);
    return [Number.isFinite(n) ? Math.max(1, Math.min(MAX, n)) : N0, Number.isFinite(t) ? Math.max(1, Math.min(2000, t)) : T0,
        Number.isFinite(vol) ? Math.max(0.05, Math.min(1, vol)) : 1];
};

/**
 * The box's lengths now (m): the piston sets the length along x (volume / 1 L of the full width).
 *
 * @param {number[]} size The box's [width, height, depth] (m).
 * @param {number[]} values The values.
 * @returns {number[]}
 */
const lengths = (size, values) => [size[0] * values[2], size[1], size[2]];

/**
 * The speed on screen (m/s) of one standard deviation of a velocity component at temperature t.
 *
 * @param {number} t Temperature (K).
 * @returns {number}
 */
const sigma = (t) => SPEED * Math.sqrt(t / T0);

/**
 * The accumulators after dt seconds of the exhibit's clock at these values (the record carries them).
 *
 * @param {number[]} acc [Θx, Θy, Θz]
 * @param {number[]} values The values.
 * @param {number} dt Seconds.
 * @param {number[]} size The box's size (m).
 * @returns {number[]}
 */
export const accumulate = (acc, values, dt, size) => {
    const v = clampValues(values);
    const s = sigma(v[1]);
    const len = lengths(size, v);
    return [0, 1, 2].map((axis) => (Number(acc[axis]) || 0) + s / len[axis] * dt);
};

/**
 * The readouts at these accumulators: the pressure counted from the hits on the piston over the last WINDOW seconds,
 * and the mean speed (see the module's comment).
 *
 * @param {Object} gas seeded()
 * @param {number[]} acc The accumulators now.
 * @param {number[]} values The values.
 * @param {number[]} size The box's size (m).
 * @returns {Object} {pressure (kPa), meanspeed (m/s), ideal (kPa)}
 */
export const measure = (gas, acc, values, size) => {
    const v = clampValues(values);
    const n = v[0];
    const span = sigma(v[1]) / lengths(size, v)[0] * WINDOW;
    let counted = 0;
    for (let i = 0; i < n; i++) {
        const wx = gas.w[3 * i];
        const b = gas.start[3 * i] + wx * acc[0];
        const a = b - wx * span;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        // The piston is at odd box lengths of the unfolded path.
        const hits = Math.floor((hi + 1) / 2) - Math.floor((lo + 1) / 2);
        counted += hits * Math.abs(wx);
    }
    const expected = gas.wx2[n] * span / 2;
    const ideal = P0 * (n / N0) * (v[1] / T0) / v[2];
    const pressure = expected > 0 ? ideal * counted / expected : ideal;
    // The particles' mean speed, as a gas at temperature T: their speeds scaled so that their mean square is nitrogen's
    // at T (3kT/m), so a few drawn particles that happen to be a little fast or slow do not read as another temperature.
    const meanspeed = Math.sqrt(3 * BOLTZMANN * v[1] / NITROGEN) * (gas.speed[n] / n) / Math.sqrt(gas.speed2[n] / n);
    return {pressure: Math.round(pressure * 10) / 10, meanspeed: Math.round(meanspeed), ideal: Math.round(ideal * 10) / 10};
};

/**
 * Draw the gas in an exhibit.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {box: {centre, size} in the exhibit's frame, seed (number), parent (the exhibit's frame)}
 * @returns {Object} {draw(acc, values), outputs(acc, values), seeded, dispose()}
 */
export const create = (THREE, options) => {
    const size = options.box.size.slice();
    const gas = seeded(Math.floor(Math.abs(Number(options.seed) || 0)) % 4294967296);
    const holder = new THREE.Group();
    holder.name = 'vrroomsim-particles';
    holder.position.set(options.box.centre[0] - size[0] / 2, options.box.centre[1] - size[1] / 2,
        options.box.centre[2] - size[2] / 2);
    options.parent.add(holder);
    const geometry = new THREE.SphereGeometry(RADIUS, 10, 8);
    const material = new THREE.MeshStandardMaterial({color: 0x2f7fd8, roughness: 0.35, metalness: 0.05});
    const mesh = new THREE.InstancedMesh(geometry, material, MAX);
    mesh.frustumCulled = false;
    mesh.name = 'vrroomsim-particles-gas';
    holder.add(mesh);
    // The piston: a plate across the box at the gas's edge, and its rod out of the box.
    const plateMaterial = new THREE.MeshStandardMaterial({color: 0x8a8f96, roughness: 0.5, metalness: 0.4});
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.012, size[1] * 0.98, size[2] * 0.98), plateMaterial);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), plateMaterial);
    rod.rotation.z = Math.PI / 2;
    plate.name = 'vrroomsim-particles-piston';
    holder.add(plate, rod);
    const matrix = new THREE.Matrix4();
    const cold = new THREE.Color(0x2f7fd8);
    const hot = new THREE.Color(0xe0442f);
    let shown = '';

    return {
        seeded: gas,

        /**
         * Place every particle and the piston for these accumulators and values.
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         */
        draw(acc, values) {
            const v = clampValues(values);
            const len = lengths(size, v);
            const n = v[0];
            for (let i = 0; i < n; i++) {
                matrix.makeTranslation(
                    RADIUS + (len[0] - 2 * RADIUS) * reflect(gas.start[3 * i] + gas.w[3 * i] * acc[0]),
                    RADIUS + (len[1] - 2 * RADIUS) * reflect(gas.start[3 * i + 1] + gas.w[3 * i + 1] * acc[1]),
                    RADIUS + (len[2] - 2 * RADIUS) * reflect(gas.start[3 * i + 2] + gas.w[3 * i + 2] * acc[2])
                );
                mesh.setMatrixAt(i, matrix);
            }
            mesh.count = n;
            mesh.instanceMatrix.needsUpdate = true;
            plate.position.set(len[0] + 0.006, size[1] / 2, size[2] / 2);
            const out = size[0] - len[0] + 0.12;
            rod.scale.set(1, out, 1);
            rod.position.set(len[0] + out / 2, size[1] / 2, size[2] / 2);
            const key = String(v[1]);
            if (key !== shown) {
                shown = key;
                // Cooler blue to hotter red over 100-1000 K.
                material.color.copy(cold).lerp(hot, Math.max(0, Math.min(1, (v[1] - 100) / 900)));
            }
        },

        /**
         * The readouts now.
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         * @returns {Object} {pressure, meanspeed, ideal}
         */
        outputs: (acc, values) => measure(gas, acc, values, size),

        /** Release the meshes. */
        dispose() {
            if (holder.parent) {
                holder.parent.remove(holder);
            }
            geometry.dispose();
            material.dispose();
            plateMaterial.dispose();
            plate.geometry.dispose();
            rod.geometry.dispose();
        },
    };
};
