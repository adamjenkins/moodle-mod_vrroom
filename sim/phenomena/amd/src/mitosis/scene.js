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
 * The picture of a mitosis: a see-through cell with its nucleus, its chromosomes and its spindle.
 *
 * @module     vrroomsim_phenomena/mitosis/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Metres for a µm, and how high the middle of the cell is (m). */
const SCALE = 0.05;
const HIGH = 1.3;

/** The chromosome one can follow. */
const FOLLOWED = '1a';

const COLOURS = {membrane: 0x9fd0ea, edge: 0x2a78ad, ring: 0xd8456b, envelope: 0x9a7fd1, nucleolus: 0x6d5aa8, kinetochore: 0xfff3c4,
    centriole: 0xf2f4f6,
    fibre: 0xf0a63a, overlap: 0x57b894, astral: 0x8fb4d8};

/** How thick a microtubule is drawn (µm); how thin a chromatid is at its centromere, and along how much of it (µm). */
const THIN = {fibre: 0.055, overlap: 0.045, astral: 0.04};
const NARROW = {least: 0.68, along: 0.4};

/** The rounded end of a chromatid: [how far on, how wide], in its own radius. */
const CAP = [[0.62, 0.78], [1, 0.02]];
/** The end of a microtubule. */
const POINT = [[0, 0.02]];

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const frame = new THREE.Group();
    frame.position.y = HIGH;
    frame.scale.setScalar(SCALE);
    parent.add(frame);
    const nodes = Object.fromEntries(['membrane', 'ring', 'envelope', 'nucleolus', 'chromosomes', 'kinetochores', 'centrosomes',
        'fibres', 'overlap', 'astral'].map((id) => {
        const made = new THREE.Group();
        frame.add(made);
        return [id, made];
    }));

    /**
     * Many round lines in one drawn piece, whose points move.
     *
     * @param {Object} node
     * @param {number} most So many rings at most.
     * @param {number} sides
     * @param {Object} material
     * @param {boolean} coloured
     * @returns {Function} (lines): each {line, r (n → radius), round (whether its ends are), colour}
     */
    const tubes = (node, most, sides, material, coloured = false) => {
        const geometry = new THREE.BufferGeometry();
        const names = ['position', 'normal'].concat(coloured ? ['color'] : []);
        const [points, normals, colours] = ['position', 'normal', 'color'].map((name) => {
            const data = new Float32Array(names.includes(name) ? most * sides * 3 : 0);
            if (names.includes(name)) {
                geometry.setAttribute(name, new THREE.BufferAttribute(data, 3));
            }
            return data;
        });
        const index = new Uint32Array(most * sides * 6);
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
        const drawn = kit.mesh(geometry, material);
        drawn.frustumCulled = false;
        node.add(drawn);
        const turns = Array.from({length: sides}, (_, k) => [Math.cos(2 * Math.PI * k / sides), Math.sin(2 * Math.PI * k / sides)]);
        let shaped = '';
        return (lines) => {
            let i = 0;
            // One ring of points round (x, y, z): across it a and b, along it d; lean: how far its outside looks along.
            const put = (x, y, z, ax, ay, az, bx, by, bz, dx, dy, dz, r, lean, colour) => {
                const flat = Math.sqrt(1 - lean * lean);
                for (let k = 0; k < sides; k++, i += 3) {
                    const [c, s] = turns[k];
                    const [ox, oy, oz] = [ax * c + bx * s, ay * c + by * s, az * c + bz * s];
                    points[i] = x + ox * r;
                    points[i + 1] = y + oy * r;
                    points[i + 2] = z + oz * r;
                    normals[i] = ox * flat + dx * lean;
                    normals[i + 1] = oy * flat + dy * lean;
                    normals[i + 2] = oz * flat + dz * lean;
                    if (coloured) {
                        colours.set(colour, i);
                    }
                }
            };
            const counts = [];
            lines.forEach(({line, r, round, colour}) => {
                const last = line.length - 1;
                const from = i;
                const caps = round ? CAP : POINT;
                let [ax, ay, az] = [0, 0, 0];
                for (let n = 0; n <= last; n++) {
                    const [p, q, [x, y, z]] = [line[Math.max(0, n - 1)], line[Math.min(last, n + 1)], line[n]];
                    let [dx, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
                    const long = Math.hypot(dx, dy, dz) || 1;
                    dx /= long;
                    dy /= long;
                    dz /= long;
                    // The ring's own first direction, carried along the line without twisting.
                    if (!n) {
                        [ax, ay] = Math.abs(dy) < 0.9 ? [0, 1] : [1, 0];
                    }
                    const off = ax * dx + ay * dy + az * dz;
                    ax -= off * dx;
                    ay -= off * dy;
                    az -= off * dz;
                    const wide = Math.hypot(ax, ay, az) || 1;
                    ax /= wide;
                    ay /= wide;
                    az /= wide;
                    const [bx, by, bz] = [dy * az - dz * ay, dz * ax - dx * az, dx * ay - dy * ax];
                    const radius = r(n);
                    if (!n) {
                        for (let k = caps.length - 1; k >= 0; k--) {
                            const [on, thick] = caps[k];
                            const back = on * radius;
                            put(x - back * dx, y - back * dy, z - back * dz, ax, ay, az, bx, by, bz, dx, dy, dz,
                                radius * thick, -Math.min(0.98, on), colour);
                        }
                    }
                    put(x, y, z, ax, ay, az, bx, by, bz, dx, dy, dz, radius, 0, colour);
                    if (n === last) {
                        for (const [on, thick] of caps) {
                            const further = on * radius;
                            put(x + further * dx, y + further * dy, z + further * dz, ax, ay, az, bx, by, bz, dx, dy, dz,
                                radius * thick, Math.min(0.98, on), colour);
                        }
                    }
                }
                counts.push((i - from) / 3 / sides);
            });
            const now = counts.join();
            if (now !== shaped) {
                shaped = now;
                let at = 0;
                let first = 0;
                counts.forEach((count) => {
                    for (let n = 0; n < count - 1; n++) {
                        for (let k = 0; k < sides; k++) {
                            const [p, q] = [(first + n) * sides + k, (first + n) * sides + (k + 1) % sides];
                            index.set([p, q, p + sides, q, q + sides, p + sides], at);
                            at += 6;
                        }
                    }
                    first += count;
                });
                geometry.index.needsUpdate = true;
                geometry.setDrawRange(0, at);
            }
            names.forEach((name) => {
                geometry.attributes[name].needsUpdate = true;
            });
            drawn.visible = lines.length > 0;
        };
    };

    const threads = tubes(nodes.chromosomes, 1900, 6, kit.paint(0xffffff, {vertex: true, rough: 0.55}), true);
    const fibres = tubes(nodes.fibres, 560, 4, kit.paint(COLOURS.fibre));
    const overlap = tubes(nodes.overlap, 500, 4, kit.paint(COLOURS.overlap));
    const astral = tubes(nodes.astral, 140, 4, kit.paint(COLOURS.astral));
    const ring = tubes(nodes.ring, 60, 6, kit.paint(COLOURS.ring));

    const points = kit.swarm(92, shape.ball(1, null, 8), kit.paint(COLOURS.kinetochore, {rough: 0.4}));
    nodes.kinetochores.add(points);
    const nucleolus = kit.mesh(shape.ball(1.1, null, 20), kit.paint(COLOURS.nucleolus));
    nodes.nucleolus.add(nucleolus);

    // The membrane: a shape turned round the spindle's axis, whose outline changes.
    const [across, round] = [44, 36];
    const around = Array.from({length: round + 1}, (_, k) => 2 * Math.PI * k / round)
        .map((angle) => [Math.cos(angle), -Math.sin(angle)]);
    const skin = new THREE.SphereGeometry(1, round, across);
    skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
    // One looks through it, but along its edge, where one looks along the skin, it is dark: seen before a light wall as well.
    const film = new THREE.MeshStandardMaterial({color: COLOURS.membrane, transparent: true, opacity: 0.16, depthWrite: false,
        roughness: 0.3});
    film.onBeforeCompile = (shader) => {
        shader.uniforms.edge = {value: new THREE.Color(COLOURS.edge)};
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 edge;')
            .replace('#include <opaque_fragment>', `
                float along = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
                outgoingLight = mix(outgoingLight, edge, along);
                diffuseColor.a = mix(diffuseColor.a, 0.95, along);
                #include <opaque_fragment>`);
    };
    const membrane = kit.mesh(skin, film);
    membrane.frustumCulled = false;
    nodes.membrane.add(membrane);

    // The envelopes: of many flakes, which shrink when it goes to pieces and grow when it forms.
    const ball = new THREE.IcosahedronGeometry(1, 5);
    const flakes = Float32Array.from(ball.attributes.position.array);
    ball.dispose();
    const envelopes = [0, 1].map(() => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(flakes), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(flakes), 3));
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1);
        const made = kit.mesh(geometry, kit.paint(COLOURS.envelope, {clear: 0.3, both: true}));
        nodes.envelope.add(made);
        return {made, shown: ''};
    });
    const flake = (one, share, edge) => {
        const now = `${share} ${edge}`;
        if (one.shown === now) {
            return;
        }
        one.shown = now;
        const data = one.made.geometry.attributes.position;
        for (let i = 0; i < flakes.length; i += 9) {
            // Not all at once.
            const late = Math.abs(Math.sin(i * 12.9898)) * 0.6;
            const k = Math.min(1, Math.max(0, share * 1.6 - late));
            for (let j = 0; j < 9; j++) {
                const middle = (flakes[i + j % 3] + flakes[i + 3 + j % 3] + flakes[i + 6 + j % 3]) / 3;
                data.array[i + j] = middle + (flakes[i + j] - middle) * k;
            }
            for (let j = i; j < i + (edge > 2 ? 9 : 0); j += 3) {
                // From a ball to a drum with round edges.
                const [x, y, z] = data.array.subarray(j, j + 3);
                const out = (Math.abs(x) ** edge + Math.hypot(y, z) ** edge) ** (-1 / edge) * Math.hypot(x, y, z);
                data.array.set([x * out, y * out, z * out], j);
            }
        }
        data.needsUpdate = true;
    };

    // Two centrioles for each pole: nine threes of microtubules round each.
    const centriole = () => kit.piece(Array.from({length: 9}, (_, i) => {
        const angle = i * 2 * Math.PI / 9;
        return shape.box(0.03, 0.5, 0.075, [0.085 * Math.cos(angle), 0, 0.085 * Math.sin(angle)], [0, -angle + 0.5, 0]);
    }), kit.paint(COLOURS.centriole));
    const centrioles = Array.from({length: 4}, () => {
        const made = centriole();
        nodes.centrosomes.add(made);
        return made;
    });

    // Each chromosome its own colour, its two sisters a light and a dark shade of it.
    const shades = new Map();
    const colourOf = ({id, kind, copy, sister}, follow) => {
        const key = `${id} ${sister} ${follow}`;
        if (!shades.has(key)) {
            const made = new THREE.Color();
            if (!follow) {
                made.setHSL((kind / 23 + copy * 0.5) % 1, 0.62, sister ? 0.36 : 0.66);
            } else if (id === FOLLOWED) {
                made.set(sister ? 0x1f6fd6 : 0xfff04a);
            } else {
                made.set(sister ? 0x6d757d : 0x8d959d);
            }
            shades.set(key, [made.r, made.g, made.b]);
        }
        return shades.get(key);
    };

    const tags = {
        membrane: {at: [0, 0, 0], to: [0, 0, 0]},
        envelope: {at: [-0.66, 1.58, 0], to: [0, 0, 0]},
        nucleolus: {at: [0.66, 1.52, 0], to: [0, 0, 0]},
        chromosomes: {at: [0, 0.72, 0], to: [0, 0, 0]},
        centrosomes: {at: [0, 0, 0], to: [0, 0, 0]},
        fibres: {at: [-0.52, 0.7, 0], to: [0, 0, 0]},
        overlap: {at: [0.5, 0.7, 0], to: [0, 0, 0]},
        ring: {at: [0, 1.86, 0], to: [0, 0, 0]},
    };
    const metres = (at) => [at[0] * SCALE, HIGH + at[1] * SCALE, at[2] * SCALE];
    // What stands still is not drawn anew.
    let drawn = '';

    return {
        nodes, tags,
        draw(s, v) {
            const follow = !!v.follow;
            const now = [s.t, v.all, v.follow].join();
            if (now === drawn) {
                return;
            }
            drawn = now;
            threads(s.chromatids.map((c) => ({line: c.line, round: true, colour: colourOf(c, follow), r: (n) => {
                const [p, q] = [c.line[n], c.line[c.mid]];
                const off = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / NARROW.along;
                return c.wide / 2 * (1 - (1 - NARROW.least) * Math.exp(-off * off));
            }})));
            points.shown(s.beads ? s.chromatids.length : 0);
            s.chromatids.forEach((c, i) => points.put(i, ...c.kinetochore, follow && c.id === FOLLOWED ? 0.2 : 0.14));

            const poleOf = (c) => s.poles[c.pole < 0 ? 0 : 1];
            fibres(s.chromatids.filter((c) => c.attached).map((c) => ({r: () => THIN.fibre, line: [0, 1, 2, 3].map((n) => {
                // A little outwards in between, as the spindle's shape is.
                const k = n / 3;
                const wide = 1 + 0.5 * k * (1 - k);
                return poleOf(c).map((x, j) => (x + (c.kinetochore[j] - x) * k) * (j ? wide : 1));
            })})));
            overlap(s.spindle.overlap.map(({line}) => ({line, r: () => THIN.overlap})));
            astral(s.spindle.astral.map(({line}) => ({line, r: () => THIN.astral})));

            const {position, normal} = skin.attributes;
            for (let i = 0, n = 0; i <= across; i++) {
                const x = -Math.cos(Math.PI * i / across) * s.cell.half;
                const r = s.cell.at(x);
                const small = s.cell.half * 1e-3;
                // eslint-disable-next-line no-nested-ternary
                const slope = i % across ? (s.cell.at(x + small) - s.cell.at(x - small)) / (2 * small) : (i ? -1e3 : 1e3);
                const long = Math.hypot(1, slope);
                for (let k = 0; k <= round; k++, n += 3) {
                    const [c, d] = around[k];
                    position.array[n] = x;
                    position.array[n + 1] = r * c;
                    position.array[n + 2] = r * d;
                    normal.array[n] = -slope / long;
                    normal.array[n + 1] = c / long;
                    normal.array[n + 2] = d / long;
                }
            }
            position.needsUpdate = true;
            normal.needsUpdate = true;

            ring(s.ring ? [{r: () => 0.22, line: Array.from({length: 41}, (_, n) => {
                const angle = n * Math.PI / 20;
                const r = Math.max(0.24, s.ring - 0.25);
                return [0, r * Math.cos(angle), r * Math.sin(angle)];
            })}] : []);

            envelopes.forEach((one, k) => {
                const {at, axes, whole, edge} = s.nuclei[k] || {at: [0, 0, 0], axes: [1, 1, 1], whole: 0, edge: 2};
                one.made.visible = whole > 0;
                one.made.position.set(...at);
                one.made.scale.set(...axes);
                flake(one, whole, edge);
            });
            nucleolus.visible = s.nucleolus > 0;
            nucleolus.position.set(1.2, 1, 0.8);
            nucleolus.scale.setScalar(Math.max(1e-3, s.nucleolus));
            s.centrioles.forEach(({at, way, from}, i) => {
                centrioles[i].position.set(...at.map((x, j) => x + from[j]));
                centrioles[i].rotation.set(way[2] ? Math.PI / 2 : 0, 0, 0);
            });

            // The names' lines end on what they name.
            const lobe = s.cell.half * 0.62;
            const top = s.cell.at(lobe);
            tags.membrane.to = [lobe, top, 0];
            tags.membrane.at = metres([lobe + 2.4, top + 2, 0]);
            tags.centrosomes.to = s.poles[0];
            tags.centrosomes.at = metres([s.poles[0][0] - 3, s.poles[0][1] + 3.4, 0]);
            const first = s.nuclei[0];
            tags.envelope.to = first ? [first.at[0] - first.axes[0] * 0.5, first.axes[1] * 0.866, 0] : [0, 0, 0];
            tags.nucleolus.to = [1.2, 1.9, 0.8];
            const biggest = s.chromatids[s.chromatids.length - 4];
            tags.chromosomes.to = biggest.line[biggest.line.length - 1];
            const held = s.chromatids.find((c) => c.attached && c.pole < 0);
            tags.fibres.to = held ? poleOf(held).map((x, j) => (x + held.kinetochore[j]) / 2) : [0, 0, 0];
            const other = s.spindle.overlap[Math.floor(s.spindle.overlap.length * 0.75) + 3];
            tags.overlap.to = other ? other.line[3] : [0, 0, 0];
            tags.ring.to = [0, s.ring, 0];
        },
        dispose() {
            parent.remove(frame);
            film.dispose();
        },
    };
};
