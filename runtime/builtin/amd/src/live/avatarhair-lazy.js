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
 * Hair styles and facial hair (3D) of the avatar.
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - APPEARANCE: {key: {values, default}} (hair and beard: the whole list in the designer's order,
 *   keeping every old value; new keys need a default that draws today's look).
 * - HAT_FIT: {style: factor} how much bigger a hat is drawn over this hair, so it sits on it.
 * - COVERS_EARS: styles under which no ears are drawn.
 * - buildHair(kit, style, shape, {material, tie, ears, hat, cover, look}) → THREE.Group, or null to
 *   let avatarmodel draw the style its first way. cover is how the worn hat covers the hair: 'none',
 *   'crown' (a hat on top: leave out what it would squash), 'full' (a scarf or hood: no hair drawn
 *   at all is asked for; avatarmodel does not call buildHair then) or 'band' (headphones, a flower
 *   crown: the hair as without a hat). look (the appearance) is optional: with it, "hairgrey"
 *   greys the hair, long hair clears the body shape worn and cropped hair fades into the skin.
 * - buildBeard(kit, style, shape, {material, skin, look}) → {face: Object3D|null (on the face,
 *   hidden while the profile picture or the webcam shows), lower: Object3D|null (round the jaw,
 *   hidden while the webcam shows)}, or null to let avatarmodel draw it its first way. Each mesh has one morph target,
 *   the jaw: avatarmodel sets its influence to how open the mouth is drawn (0..1), so the chin of a beard goes down
 *   and back with it (JAW_DROP). style may be a list of styles worn together (a design's layers.beard, BEARD_LAYERS):
 *   then face and lower are each one mesh, or a THREE.Group of two (stubble and hair have different materials) named
 *   as the mesh would be, its meshes named the same.
 * kit: see avatarmodel's kit() (THREE, bg, bm, headPiece, headPoint, headExtent, screenFrame,
 * placeGeometry, turnTo, mergeGeometries, gridGeometry, hairFall, shellScale, earCutBottom, consts).
 *
 * How the hair is made: every style is one mesh in vertex colours of the hair colour (plus, for
 * styles with hair ties, one mesh in the accent colour), so a style costs at most two draw calls.
 * The hair itself is a "shell": columns that run from a pole (the crown, or the point the hair is
 * gathered to) over the head down to the style's hairline, a little above the head, with ridges
 * between the columns (combed strands), an edge turned in to the scalp (so the hair has thickness,
 * no paper edge) and, for long styles, a hanging part that falls from the head, clears the
 * shoulders and may wave. The strands are shaded with vertex colours (lighter and darker columns,
 * the underside darker, grey mixed in for "hairgrey"). Curls, coils, buns, puffs, locs, braids and
 * twists are small parts merged into the same mesh. The hair never covers the face screen (a guard
 * keeps the hairline above it on every head shape), is cut round the ears when they show, and under
 * a hat on top (cover 'crown') everything above the hat band is pressed in under the hat and what a
 * hat would squash (buns, puffs, spikes, knots) is left out.
 *
 * Facial hair is made of strips over the face in the beard colour, each between a top and a bottom
 * line that follow the cheek, the lip and the jaw (a moustache, the gap at the lips, the chin), so
 * the outline is a smooth curve; the thickness runs out to the skin at the edges (thick at the chin,
 * thin on the cheeks), the columns are shaded as strands, the lower edge ends in pointed tufts and
 * full beards turn their lower edge under; towards the cheeks the colour thins into the skin. On the drawn face it lies on the
 * skin under the face drawing; on the plate face the
 * screen is a device and carries no hair: the moustache and the patch under the lip are left out, and
 * the rest frames the screen. The parts on the face (moustaches, the patch under the lip) are the "face" mesh, the
 * parts round the jaw the "lower" one. Stubble and heavy stubble are a thin layer on the skin,
 * speckled in the beard colour (so they show below and round the plate's screen too).
 *
 * @module     vrroomruntime_builtin/live/avatarhair-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const PI = Math.PI;

/**
 * A key's values from groups in the designer's order: {values, default, groups (value → group)}.
 *
 * @param {Array[]} groups [[group, [value, ...]], ...]
 * @param {string} fallback Default value.
 * @returns {Object}
 */
const describe = (groups, fallback) => {
    const values = [];
    const byvalue = {};
    groups.forEach(([group, list]) => list.forEach((value) => {
        values.push(value);
        byvalue[value] = group;
    }));
    return Object.freeze({values: Object.freeze(values), 'default': fallback, groups: Object.freeze(byvalue)});
};

/**
 * Appearance keys drawn here: key → {values, default, groups}. Every first-version value of "hair"
 * and "beard" is kept; the new keys default to today's look. No style is grouped by gender.
 */
export const APPEARANCE = Object.freeze({
    hair: describe([
        ['none', ['none']],
        ['cropped', ['buzz', 'crew', 'fade', 'curltop', 'mohawk']],
        ['short', ['short', 'sidepart', 'quiff', 'slicked', 'undercut', 'pixie', 'shaggy']],
        ['age', ['receding', 'thinning', 'balding']],
        ['medium', ['bob', 'curlybob', 'bangs', 'shoulder', 'mullet', 'curly']],
        ['long', ['long', 'longwavy', 'longcurly', 'halfup']],
        ['tied', ['ponytail', 'pigtails', 'bun', 'lowbun', 'topknot', 'spacebuns']],
        ['coils', ['coily', 'afro', 'afropuff', 'highpuff', 'bantu']],
        ['braids', ['cornrows', 'braids', 'boxbraids', 'twists', 'locs']],
    ], 'none'),
    beard: describe([
        ['none', ['none']],
        ['stubble', ['stubble', 'heavystubble']],
        ['moustache', ['moustache', 'pencil', 'chevron', 'handlebar', 'walrus', 'horseshoe']],
        ['chin', ['soulpatch', 'goatee', 'vandyke', 'circle']],
        ['sides', ['sideburns', 'chinstrap', 'muttonchops']],
        ['beard', ['boxed', 'full', 'long']],
    ], 'none'),
    // The beard's colour: the hair colour (today's look), the hair colour greying, or a colour of its own.
    beardcolor: describe([
        ['hair', ['hair', 'greying']],
        ['colour', ['black', 'brown', 'blonde', 'auburn', 'grey', 'white', 'red', 'pink', 'blue', 'purple']],
    ], 'hair'),
    // Grey in the hair: none (today's look), at the temples, or salt and pepper all over.
    hairgrey: describe([['grey', ['none', 'temples', 'salt']]], 'none'),
});

/**
 * The facial hair that may be worn together (a design's layers.beard, 2026-12-22): slots in their order of priority (the
 * value standing for a list in "beard" is the one covering most slots, ties to the earlier slot), and each style's slots.
 * Two styles sharing a slot are not worn together: the newer replaces the older. In a list a chin or beard style leaves
 * out its own moustache (buildBeard()): the moustache is the moustache slot's choice.
 */
export const BEARD_LAYERS = Object.freeze({
    slots: Object.freeze(['beard', 'chin', 'moustache', 'sides', 'stubble']),
    values: Object.freeze((() => {
        const all = {};
        [
            [['stubble'], ['stubble', 'heavystubble']],
            [['moustache'], ['moustache', 'pencil', 'chevron', 'handlebar', 'walrus', 'horseshoe']],
            [['chin'], ['soulpatch', 'goatee', 'vandyke', 'circle']],
            [['sides'], ['sideburns', 'chinstrap', 'muttonchops']],
            [['beard', 'chin', 'sides'], ['boxed', 'full', 'long']],
        ].forEach(([slots, list]) => list.forEach((value) => {
            all[value] = Object.freeze(slots);
        }));
        return all;
    })()),
});

/** How much bigger a hat is drawn over each hair style. */
export const HAT_FIT = Object.freeze({
    afro: 1.25, bob: 1.04, sidepart: 1.04, curly: 1.06, curlybob: 1.1, longcurly: 1.08, coily: 1.04, locs: 1.04,
    twists: 1.05, boxbraids: 1.03, 'long': 1.02, longwavy: 1.03, shoulder: 1.03, bangs: 1.03, halfup: 1.02,
    pixie: 1.02, shaggy: 1.06, afropuff: 1.02, highpuff: 1.02, bantu: 1.02, quiff: 1.02,
});

/** Hair styles that cover the ears. */
export const COVERS_EARS = Object.freeze(['long', 'bob', 'afro', 'curly', 'curlybob', 'bangs', 'shoulder', 'longwavy',
    'longcurly', 'halfup', 'boxbraids', 'locs', 'twists', 'shaggy']);

/** Where the ears are round the head (azimuth from the front, radians; the first version's ears). */
const EAR_AZIMUTH = PI * 0.52;

/** Grey mixed into hair and beards for "hairgrey" and "greying". */
const GREY = '#d9d9d6';

/** Torso of each body shape (radius and length of its straight part, m), for long hair to clear. */
const BODY_SIZES = Object.freeze({capsule: [0.18, 0.2], slim: [0.14, 0.3], broad: [0.225, 0.13]});

/**
 * A number between 0 and 1 from a number (the same every time).
 *
 * @param {number} n Any number.
 * @returns {number}
 */
const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};

/**
 * Clamp to 0..1.
 *
 * @param {number} x Value.
 * @returns {number}
 */
const sat = (x) => Math.min(1, Math.max(0, x));

/**
 * Smooth step from 0 (at e0) to 1 (at e1).
 *
 * @param {number} e0 Start.
 * @param {number} e1 End.
 * @param {number} x Value.
 * @returns {number}
 */
const smooth = (e0, e1, x) => {
    const t = sat((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
};

/**
 * A smooth curve through knots [[x, y], ...] (x rising), flat at both ends.
 *
 * @param {number[][]} knots Points.
 * @returns {Function} x → y
 */
const curve = (knots) => {
    const n = knots.length;
    const slopes = knots.map((k, i) => (i === 0 || i === n - 1 ? 0 :
        (knots[i + 1][1] - knots[i - 1][1]) / (knots[i + 1][0] - knots[i - 1][0])));
    return (x) => {
        if (x <= knots[0][0]) {
            return knots[0][1];
        }
        if (x >= knots[n - 1][0]) {
            return knots[n - 1][1];
        }
        let i = 0;
        while (x > knots[i + 1][0]) {
            i++;
        }
        const h = knots[i + 1][0] - knots[i][0];
        const t = (x - knots[i][0]) / h;
        const t2 = t * t;
        const t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h * slopes[i] +
            (-2 * t3 + 3 * t2) * knots[i + 1][1] + (t3 - t2) * h * slopes[i + 1];
    };
};

/** The torso outline from its top: depth below the top (half body heights) → radius (body radii). */
const torsoTopCurve = curve([[0, 0], [0.015, 0.4], [0.08, 0.66], [0.2, 0.9], [0.36, 1.03], [0.5, 1.02], [1, 1]]);

/**
 * The signed difference between two azimuths, -pi..pi.
 *
 * @param {number} a Azimuth.
 * @param {number} b Azimuth.
 * @returns {number}
 */
const azimuthGap = (a, b) => {
    let d = a - b;
    while (d > PI) {
        d -= 2 * PI;
    }
    while (d < -PI) {
        d += 2 * PI;
    }
    return d;
};

/**
 * A hairline: the sphere theta (0 the crown) of the lower edge of the hair at each azimuth, from
 * knots in units of pi [[|azimuth|, theta], ...], the same on both sides (or a second set of knots
 * for the right side, +X).
 *
 * @param {number[][]} knots Left side (or both).
 * @param {number[][]|null} right Right side.
 * @returns {Function} azimuth → theta
 */
const edge = (knots, right = null) => {
    const left = curve(knots);
    const other = right ? curve(right) : left;
    return (a) => {
        const w = azimuthGap(a, 0);
        return (w > 0 ? other : left)(Math.abs(w) / PI) * PI;
    };
};

/** The forehead in front of the face, which hair knots keep off (m, head space): half its width, its top. */
const FOREHEAD = Object.freeze({halfx: 0.065, top: 0.045});

/** Hairlines in units of pi: [|azimuth|, theta] (0 is the front, 1 the back). */
const LINES = Object.freeze({
    // Close crops: a little higher at the front, a slight recess at the temples, tight round the ears, the nape low.
    close: [[0, 0.285], [0.08, 0.28], [0.15, 0.262], [0.21, 0.295], [0.27, 0.37], [0.34, 0.5], [0.41, 0.56], [0.5, 0.59],
        [0.7, 0.62], [1, 0.63]],
    // Short hair: the forehead, a slight recess at the temples (a level line across read as a helmet), sideburns in
    // front of the ears, the nape.
    'short': [[0, 0.305], [0.08, 0.3], [0.15, 0.282], [0.21, 0.315], [0.27, 0.39], [0.34, 0.5], [0.41, 0.57], [0.5, 0.6],
        [0.65, 0.62], [0.85, 0.64], [1, 0.65]],
    // Hanging hair: the forehead, then down to where the hair leaves the head at the sides and back.
    hanging: [[0, 0.29], [0.14, 0.3], [0.2, 0.33], [0.26, 0.45], [0.32, 0.5], [0.6, 0.52], [1, 0.54]],
    // A full fringe straight across (the face guard cuts it level just above the face), then down at the sides.
    fringe: [[0, 0.4], [0.16, 0.4], [0.22, 0.42], [0.27, 0.47], [0.32, 0.5], [0.6, 0.52], [1, 0.54]],
    // A centre parting: the hairline highest at the parting, the hair falling away to frame the face.
    parted: [[0, 0.27], [0.06, 0.29], [0.12, 0.33], [0.18, 0.38], [0.24, 0.44], [0.3, 0.49], [0.36, 0.51], [0.6, 0.52],
        [1, 0.54]],
});

/** Vector helpers on [x, y, z] arrays. */
const V = Object.freeze({
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => {
        const l = Math.hypot(a[0], a[1], a[2]) || 1;
        return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
});

/**
 * The unit direction at an azimuth (0 the front, -Z; pi/2 the right, +X) and a sphere theta (0 up).
 *
 * @param {number} a Azimuth.
 * @param {number} th Theta.
 * @returns {number[]}
 */
const dirOf = (a, th) => [Math.sin(th) * Math.sin(a), Math.cos(th), -Math.sin(th) * Math.cos(a)];

/**
 * The azimuth and theta of a direction.
 *
 * @param {number[]} d Direction.
 * @returns {number[]} [azimuth, theta]
 */
const anglesOf = (d) => {
    const l = V.len(d) || 1;
    return [Math.atan2(d[0], -d[2]), Math.acos(Math.max(-1, Math.min(1, d[1] / l)))];
};

/**
 * Where the face screen (or the face drawn on the skin, which sits where the screen would) is on a
 * head: its half width across, its top and bottom, and its depth at a point across (and, given a
 * height, bent back there as avatarmodel bends it: kit.screenBend()).
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @returns {{halfx: number, top: number, bottom: number, z: Function}}
 */
const screenPlace = (kit, shape) => {
    const C = kit.consts;
    const frame = kit.screenFrame(shape);
    const half = C.SCREEN_WIDTH / 2;
    let halfx = half;
    if (!frame.flat) {
        // Walk round the ellipse until the arc is half the screen's width.
        let length = 0;
        let px = 0;
        let pz = frame.c;
        for (let i = 1; i <= 96 && length < half; i++) {
            const t = PI / 2 * i / 96;
            const nx = frame.a * Math.sin(t);
            const nz = frame.c * Math.cos(t);
            length += Math.hypot(nx - px, nz - pz);
            px = nx;
            pz = nz;
        }
        halfx = px;
    }
    return {
        halfx: halfx,
        top: C.SCREEN_Y + C.SCREEN_HEIGHT / 2,
        bottom: C.SCREEN_Y - C.SCREEN_HEIGHT / 2,
        z: (x, y) => (frame.flat ? -frame.c : -frame.c * Math.sqrt(Math.max(0, 1 - (x / frame.a) ** 2))) *
            (y === undefined || typeof kit.screenBend !== 'function' ? 1 : kit.screenBend(shape, y)),
    };
};

/**
 * One coloured part: positions, vertex colours and triangles.
 *
 * @param {Object} THREE three.js.
 * @param {number[]} positions Flat [x, y, z, ...].
 * @param {number[]} colours Flat [r, g, b, ...] (linear).
 * @param {number[]} index Triangles.
 * @returns {Object} THREE.BufferGeometry with normals.
 */
const partGeometry = (THREE, positions, colours, index) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * One geometry from several coloured ones (positions, normals, colours), so they cost one draw
 * call. The parts are disposed.
 *
 * @param {Object} THREE three.js.
 * @param {Object[]} parts THREE.BufferGeometry objects with position, normal and color.
 * @returns {Object} THREE.BufferGeometry
 */
const mergeColoured = (THREE, parts) => {
    let vertices = 0;
    let indices = 0;
    parts.forEach((part) => {
        vertices += part.attributes.position.count;
        indices += part.index ? part.index.count : part.attributes.position.count;
    });
    const positions = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colours = new Float32Array(vertices * 3);
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let v = 0;
    let i = 0;
    parts.forEach((part) => {
        const count = part.attributes.position.count;
        for (let k = 0; k < count; k++) {
            positions[(v + k) * 3] = part.attributes.position.getX(k);
            positions[(v + k) * 3 + 1] = part.attributes.position.getY(k);
            positions[(v + k) * 3 + 2] = part.attributes.position.getZ(k);
            normals[(v + k) * 3] = part.attributes.normal.getX(k);
            normals[(v + k) * 3 + 1] = part.attributes.normal.getY(k);
            normals[(v + k) * 3 + 2] = part.attributes.normal.getZ(k);
            colours[(v + k) * 3] = part.attributes.color.getX(k);
            colours[(v + k) * 3 + 1] = part.attributes.color.getY(k);
            colours[(v + k) * 3 + 2] = part.attributes.color.getZ(k);
        }
        if (part.index) {
            for (let k = 0; k < part.index.count; k++) {
                index[i++] = part.index.getX(k) + v;
            }
        } else {
            for (let k = 0; k < count; k++) {
                index[i++] = v + k;
            }
        }
        v += count;
        part.dispose();
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return geometry;
};

/**
 * A colour by its name in a palette, or a colour of the person's own (avatarmodel's colourHex()).
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {Object} palette name → '#rrggbb'.
 * @param {string} value Name or '#rrggbb'.
 * @returns {string} '' for neither.
 */
const hexOf = (kit, palette, value) => (typeof kit.colourHex === 'function' ? kit.colourHex(palette || {}, value) :
    (palette || {})[value]) || '';

/**
 * The colour of a look's skin, '#rrggbb', or null.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {Object} look Appearance.
 * @returns {string|null}
 */
const skinHex = (kit, look) => {
    if (!look || !look.skin) {
        return null;
    }
    if (look.skin === 'match') {
        return hexOf(kit, kit.colours, look.color) || null;
    }
    // A skin tone's colour, or a custom colour ("#rrggbb").
    return (kit.skintones || {})[look.skin] || (typeof kit.skinhex === 'function' ? kit.skinhex(look.skin) : '') || null;
};

/**
 * The building context of one hair style: the head, the face guard, the colours and the parts.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} style Hair style.
 * @param {string} shape Head shape.
 * @param {Object} options buildHair() options.
 * @returns {Object}
 */
const hairContext = (kit, style, shape, options) => {
    const THREE = kit.THREE;
    const look = options.look || {};
    const screen = screenPlace(kit, shape);
    const base = options.material && options.material.color ? options.material.color.clone() :
        new THREE.Color(kit.haircolours ? kit.haircolours.brown : '#5d3a1a');
    const grey = new THREE.Color(GREY);
    const size = BODY_SIZES[look.body] || [0.2, 0.2];
    const ctx = {
        THREE: THREE,
        kit: kit,
        shape: shape,
        look: look,
        hat: options.cover ? options.cover === 'crown' : !!options.hat && options.hat !== 'none',
        ears: !!options.ears,
        greying: look.hairgrey === 'temples' || look.hairgrey === 'salt' ? look.hairgrey : 'none',
        // The skin colour (with the look only), so cropped hair can fade into it at its edges.
        skin: skinHex(kit, look) ? new THREE.Color(skinHex(kit, look)) : null,
        parts: [],
        ties: [],
        gloss: false,
        sp: (d, s) => kit.headPoint(shape, d[0], d[1], d[2], s),
        // Under a hat on top, nothing above the band reaches out further than this (head sizes).
        hatroom: 1.07 * (HAT_FIT[style] || 1),
        torso: {radius: size[0], half: size[0] + size[1] / 2},
    };
    /**
     * Whether a point is in front of the face screen (or close to it).
     *
     * @param {number[]} p Point.
     * @param {number} margin Margin (m).
     * @returns {boolean}
     */
    ctx.inFace = (p, margin) => p[2] < 0 && Math.abs(p[0]) < screen.halfx + margin && p[1] < screen.top + margin &&
        p[1] > screen.bottom - 0.05;
    /**
     * A colour of the hair at a shade, with grey mixed in.
     *
     * @param {number} shade Brightness factor.
     * @param {number} greymix 0..1
     * @param {number} skinmix 0..1 how much of the skin shows through (only when the skin is known).
     * @returns {number[]} [r, g, b] linear.
     */
    ctx.colour = (shade, greymix = 0, skinmix = 0) => {
        const c = base.clone().lerp(grey, sat(greymix)).multiplyScalar(shade);
        if (ctx.skin && skinmix > 0) {
            c.lerp(ctx.skin, sat(skinmix));
        }
        return [c.r, c.g, c.b];
    };
    /**
     * How much grey a point of the hair has for the look's "hairgrey".
     *
     * @param {number[]} p Point.
     * @param {number} seed Strand number.
     * @returns {number}
     */
    ctx.greyAt = (p, seed) => {
        if (ctx.greying === 'temples') {
            const side = Math.abs(p[0]) / 0.13;
            return 0.8 * smooth(0.5, 0.82, side) * smooth(0.09, 0.0, p[1]) * (0.75 + 0.25 * hash(seed));
        }
        if (ctx.greying === 'salt') {
            return hash(seed * 3.7) > 0.45 ? 0.85 : 0.25;
        }
        return 0;
    };
    /**
     * The torso's radius in a direction across at a height of the head group, or 0 above it.
     *
     * @param {number} y Height (m, head centre 0).
     * @param {number[]} h Unit direction across [x, z].
     * @returns {number}
     */
    ctx.torsoAt = (y, h) => {
        const d = (-0.17 - y) / ctx.torso.half;
        if (d <= 0) {
            return 0;
        }
        return torsoTopCurve(d) * ctx.torso.radius / Math.sqrt(h[0] * h[0] + (h[1] / 0.82) ** 2);
    };
    return ctx;
};

/**
 * The hairline of a style at an azimuth, cut round the ears when they show.
 *
 * @param {Object} ctx Hair context.
 * @param {Function} line azimuth → theta.
 * @param {number} a Azimuth.
 * @param {boolean} overears The style's hair may cover the ears.
 * @returns {number} Theta.
 */
const lineAt = (ctx, line, a, overears) => {
    let th = line(a);
    if (ctx.ears && !overears) {
        [-EAR_AZIMUTH, EAR_AZIMUTH].forEach((ear) => {
            th = Math.min(th, ctx.kit.earCutBottom(azimuthGap(a, ear), th));
        });
    }
    return th;
};

/**
 * Add a shell of hair: columns from a pole over the head to the hairline, with combed ridges, an
 * edge turned in to the scalp and, optionally, a hanging part.
 *
 * Spec: pole (unit direction the columns start from, default the crown), cols, rows, line
 * (azimuth → theta, the lower edge), top (azimuth → theta, an upper edge, for hair below a crown
 * drawn another way), start (angle from the pole where the hair starts: a bald spot), lift
 * (a, th, f, beta) → shell size (f is 0 at the pole and 1 at the edge), ridge (depth of the ridges,
 * head sizes), ridges (how many round), sweep (the ridges turn by this much towards the edge),
 * hang (a → length, m), hangrows, flare (how far the hanging hair moves out per metre of drop),
 * wave ({amp, period}, m), jag (share the hanging ends differ by), curl (the ends turn in by this
 * much, m), overears (may cover the ears), shade ((p, f, strand) → brightness), close (false: no
 * turned-in edge), wisp ([depth (units of pi), count]: a hairline broken into points), skinfade (how much
 * the skin shows through at the edge: cropped hair), seed.
 *
 * @param {Object} ctx Hair context.
 * @param {Object} spec The shell.
 */
// eslint-disable-next-line complexity
const shell = (ctx, spec) => {
    const cols = spec.cols || 48;
    const rows = spec.rows || 10;
    const pole = V.norm(spec.pole || [0, 1, 0]);
    // Columns go round the pole: u towards the face (or up for a pole at the front), w to the right.
    let u = V.sub([0, 0, -1], V.mul(pole, V.dot(pole, [0, 0, -1])));
    if (V.len(u) < 0.05) {
        u = V.sub([0, 1, 0], V.mul(pole, V.dot(pole, [0, 1, 0])));
    }
    u = V.norm(u);
    const w = V.cross(u, pole);
    const along = (beta, t) => V.add(V.mul(pole, Math.cos(t)),
        V.mul(V.add(V.mul(u, Math.cos(beta)), V.mul(w, Math.sin(beta))), Math.sin(t)));
    const plain = spec.line || edge(LINES.short);
    // Wisps: the hairline broken into small points (wisp: [depth in units of pi, points round the head]).
    const line = spec.wisp ? (a) => plain(a) + PI * spec.wisp[0] * Math.pow(1 - Math.abs(Math.sin(a * spec.wisp[1] / 2)), 2) :
        plain;
    const inside = (d) => {
        const [a, th] = anglesOf(d);
        if (th > lineAt(ctx, line, a, spec.overears)) {
            return false;
        }
        if (spec.top && th < spec.top(a)) {
            return false;
        }
        return !ctx.inFace(ctx.sp(d, 1.05), 0.006);
    };
    const ridges = spec.ridges || Math.round(cols / 3);
    const hangrows = spec.hang ? spec.hangrows || 8 : 0;
    const closing = spec.close !== false;
    const grid = [];
    const meta = [];
    for (let c = 0; c <= cols; c++) {
        const beta = 2 * PI * (c % cols) / cols;
        // Where the hair starts (the pole, or the upper edge), then march out to the hairline.
        let t0 = spec.start || 0;
        // A column with no hair (under an upper edge) is tucked away inside the head.
        let empty = false;
        if (spec.top) {
            while (t0 < PI && !inside(along(beta, t0))) {
                t0 += 0.02;
            }
            if (t0 >= PI) {
                t0 = spec.top(beta);
                empty = true;
            }
        }
        let t = t0;
        let step = 0.03;
        while (t < PI && inside(along(beta, t + step))) {
            t += step;
        }
        for (let k = 0; k < 7; k++) {
            step /= 2;
            if (inside(along(beta, t + step))) {
                t += step;
            }
        }
        const column = [];
        const info = [];
        for (let r = 0; r <= rows; r++) {
            const f = r / rows;
            const d = along(beta, t0 + (t - t0) * f);
            const [a, th] = anglesOf(d);
            let s = spec.lift ? spec.lift(a, th, f, beta) : 1.05;
            if (spec.ridge) {
                // The sweep bends the ridges (the combed strands) round the pole towards the edge.
                s += spec.ridge * Math.cos((beta + (spec.sweep || 0) * f) * ridges) * smooth(0.02, 0.3, f);
            }
            column.push(ctx.sp(d, empty ? 0.9 : s));
            info.push({f: f, hang: 0, under: 0});
        }
        const end = column[rows];
        const [ea] = anglesOf(along(beta, t));
        // The hanging part: down from the edge, out over the shoulders, maybe waving.
        const length = spec.hang ? Math.max(0, spec.hang(ea)) * (1 - (spec.jag || 0) * hash(c * 1.31 + 0.7)) : 0;
        const across = Math.hypot(end[0], end[2]) || 1;
        const h = [end[0] / across, end[2] / across];
        for (let k = 1; k <= hangrows; k++) {
            const drop = length * k / hangrows;
            let r = across + (spec.flare === undefined ? 0.12 : spec.flare) * drop;
            if (spec.wave && length > 0) {
                r += spec.wave.amp * Math.sin(2 * PI * drop / spec.wave.period + beta * 3) * smooth(0, 0.04, drop);
            }
            const y = end[1] - drop;
            r = Math.max(r, ctx.torsoAt(y, h) + 0.014);
            column.push([h[0] * r, y, h[1] * r]);
            info.push({f: 1, hang: k / hangrows, under: 0});
        }
        if (closing) {
            const tip = column[column.length - 1];
            if (length > 0.01) {
                const curl = spec.curl || 0.012;
                column.push([tip[0] - h[0] * curl, tip[1] + curl * 0.6, tip[2] - h[1] * curl]);
            } else {
                column.push(ctx.sp(along(beta, t0 + (t - t0) * 0.985), empty ? 0.9 : 0.995));
            }
            info.push({f: 1, hang: 1, under: 1});
        }
        grid.push(column);
        meta.push(info);
    }
    // Colours: lighter and darker strands, darker underneath and towards the hanging ends.
    const positions = [];
    const colours = [];
    const index = [];
    const height = grid[0].length;
    for (let c = 0; c <= cols; c++) {
        const strand = c % cols;
        const tone = 0.86 + 0.24 * (hash(strand * 7.3 + (spec.seed || 0)) - 0.5) + 0.06 * Math.cos(strand * 2.1);
        for (let r = 0; r < height; r++) {
            const p = grid[c][r];
            const m = meta[c][r];
            positions.push(p[0], p[1], p[2]);
            let shade = tone * (m.under ? 0.58 : 1) * (0.94 + 0.06 * m.f) * (1 - 0.1 * m.hang);
            if (spec.shade) {
                shade *= spec.shade(p, m.f, strand);
            }
            const skinmix = spec.skinfade && !m.hang ? spec.skinfade * smooth(0.7, 1, m.f) * (0.8 + 0.4 * hash(strand)) : 0;
            colours.push(...ctx.colour(shade, ctx.greyAt(p, strand + (ctx.greying === 'salt' ? r * 0.13 : 0)), skinmix));
        }
    }
    for (let c = 0; c < cols; c++) {
        for (let r = 0; r < height - 1; r++) {
            const a = c * height + r;
            const b = (c + 1) * height + r;
            index.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    ctx.parts.push(partGeometry(ctx.THREE, positions, colours, index));
};

/**
 * Add a band of hair between two hairlines (hair with no crown: the sides and back of a balding
 * head, the shaved sides under an undercut), from azimuth from to to.
 *
 * @param {Object} ctx Hair context.
 * @param {Object} spec {from, to, cols, rows, top (a → theta), line (a → theta), lift (a, th, f) → size, shade,
 *     fade (both edges fade into the skin)}
 */
const band = (ctx, spec) => {
    const cols = spec.cols || 36;
    const rows = spec.rows || 6;
    const positions = [];
    const colours = [];
    const index = [];
    const height = rows + 1;
    for (let c = 0; c <= cols; c++) {
        const a = azimuthGap(spec.from + (spec.to - spec.from) * c / cols, 0);
        const top = spec.top(a);
        const bottom = Math.max(top, lineAt(ctx, spec.line, a, false));
        const tone = 0.88 + 0.2 * (hash(c * 5.1 + 2) - 0.5);
        for (let r = 0; r <= rows; r++) {
            const f = r / rows;
            const th = top + (bottom - top) * f;
            const p = ctx.sp(dirOf(a, th), spec.lift(a, th, f));
            positions.push(p[0], p[1], p[2]);
            const shade = tone * (spec.shade ? spec.shade(p, f, c) : 1);
            const skinmix = spec.fade ? 0.6 * smooth(0.45, 0, f) + 0.4 * smooth(0.75, 1, f) : 0;
            colours.push(...ctx.colour(shade, ctx.greyAt(p, c + (ctx.greying === 'salt' ? r * 0.13 : 0)), skinmix));
        }
    }
    for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
            const a = c * height + r;
            const b = (c + 1) * height + r;
            index.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    ctx.parts.push(partGeometry(ctx.THREE, positions, colours, index));
};

/**
 * Paint a three.js geometry in the hair colour (brightness by a function of the point) and add it.
 *
 * @param {Object} ctx Hair context.
 * @param {Object} geometry THREE.BufferGeometry, in place, with normals.
 * @param {Function|number} shade (p, i) → brightness, or one brightness.
 * @param {number} seed Strand number for the grey.
 */
const paint = (ctx, geometry, shade = 1, seed = 0) => {
    const position = geometry.attributes.position;
    const colours = [];
    for (let i = 0; i < position.count; i++) {
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        const s = typeof shade === 'function' ? shade(p, i) : shade;
        colours.push(...ctx.colour(s, ctx.greyAt(p, seed + (ctx.greying === 'salt' ? i : 0))));
    }
    geometry.setAttribute('color', new ctx.THREE.Float32BufferAttribute(colours, 3));
    ctx.parts.push(geometry);
};

/**
 * Add a tube along a path of points (a lock, a braid, a loc, a ponytail), closed at both ends.
 *
 * @param {Object} ctx Hair context.
 * @param {number[][]} path Points, root first.
 * @param {Function} radius (f 0 root .. 1 tip, k point number) → radius (m).
 * @param {Object} options {sides, shade (f, side) → brightness, twist (turns along the tube), seed}
 */
const tube = (ctx, path, radius, options = {}) => {
    const sides = options.sides || 6;
    const positions = [];
    const colours = [];
    const index = [];
    const n = path.length;
    // A frame carried along the path (parallel transport), so the tube does not twist by itself.
    let tangent = V.norm(V.sub(path[1], path[0]));
    let normal = V.norm(V.cross(tangent, Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const seed = options.seed || 0;
    positions.push(...path[0]);
    colours.push(...ctx.colour(0.6, ctx.greyAt(path[0], seed)));
    for (let k = 0; k < n; k++) {
        tangent = V.norm(k < n - 1 ? V.sub(path[k + 1], path[k]) : V.sub(path[k], path[k - 1]));
        normal = V.norm(V.sub(normal, V.mul(tangent, V.dot(normal, tangent))));
        const binormal = V.cross(tangent, normal);
        const f = k / (n - 1);
        const r = radius(f, k);
        for (let s = 0; s < sides; s++) {
            const angle = 2 * PI * s / sides + (options.twist || 0) * 2 * PI * f;
            const p = V.add(path[k], V.add(V.mul(normal, Math.cos(angle) * r), V.mul(binormal, Math.sin(angle) * r)));
            positions.push(...p);
            const shade = options.shade ? options.shade(f, s) : 0.9 + 0.1 * Math.cos(angle);
            colours.push(...ctx.colour(shade, ctx.greyAt(p, seed + (ctx.greying === 'salt' ? k * 0.3 : 0))));
        }
    }
    positions.push(...path[n - 1]);
    colours.push(...ctx.colour(0.85, ctx.greyAt(path[n - 1], seed)));
    const last = 1 + n * sides;
    for (let s = 0; s < sides; s++) {
        const s2 = (s + 1) % sides;
        index.push(0, 1 + s2, 1 + s);
        for (let k = 0; k < n - 1; k++) {
            const a = 1 + k * sides;
            const b = 1 + (k + 1) * sides;
            index.push(a + s, a + s2, b + s, b + s, a + s2, b + s2);
        }
        const a = 1 + (n - 1) * sides;
        index.push(a + s, a + s2, last);
    }
    ctx.parts.push(partGeometry(ctx.THREE, positions, colours, index));
};

/**
 * Add a ball of hair (a bun, a puff, a knot, a curl) with a bumpy or coiled, shaded surface.
 *
 * @param {Object} ctx Hair context.
 * @param {number[]} centre Centre.
 * @param {number[]} radii [x, y, z] radii (m).
 * @param {Object} options {w, h, bump (share), bumps (frequency), coil (turns of a wrapped coil
 *     round the axis), axis (unit direction the ball's y turns to), seed, shade}
 */
const ball = (ctx, centre, radii, options = {}) => {
    const {geometry, shades} = ballGeometry(ctx, centre, radii, options);
    paint(ctx, geometry, (p, i) => shades[i], options.seed || 0);
};

/**
 * The geometry of a ball of hair (ball()), not yet added: the geometry and each vertex's shade.
 *
 * @param {Object} ctx Hair context.
 * @param {number[]} centre Centre.
 * @param {number[]} radii [x, y, z] radii (m).
 * @param {Object} options As ball()'s.
 * @returns {{geometry: Object, shades: number[]}}
 */
const ballGeometry = (ctx, centre, radii, options = {}) => {
    const THREE = ctx.THREE;
    const geometry = new THREE.SphereGeometry(1, options.w || 12, options.h || 9);
    const position = geometry.attributes.position;
    const axis = V.norm(options.axis || [0, 1, 0]);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(axis[0], axis[1], axis[2]));
    const seed = options.seed || 0;
    const shades = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        v.set(position.getX(i), position.getY(i), position.getZ(i));
        let grow = 1;
        let shade = 1;
        if (options.bump) {
            const n = Math.sin(v.x * options.bumps + seed) * Math.sin(v.y * options.bumps * 1.13 + 1.3) *
                Math.sin(v.z * options.bumps * 0.91 + 2.1 + seed);
            grow += options.bump * n;
            shade *= 0.9 + 2 * options.bump * n + 0.2 * (hash(i + seed) - 0.5);
        }
        if (options.coil) {
            // A wrapped coil: a groove spiralling round the axis.
            const g = Math.max(0, Math.cos(Math.atan2(v.z, v.x) + v.y * options.coil * PI)) ** 3;
            grow *= 1 - 0.08 * g;
            shade *= 1 - 0.35 * g;
        }
        // Darker underneath.
        shade *= 0.8 + 0.2 * (v.y + 1) / 2;
        v.multiplyScalar(grow);
        v.set(v.x * radii[0], v.y * radii[1], v.z * radii[2]);
        v.applyQuaternion(turn);
        position.setXYZ(i, v.x + centre[0], v.y + centre[1], v.z + centre[2]);
        shades.push(shade * (options.shade || 1));
    }
    geometry.deleteAttribute('uv');
    geometry.computeVertexNormals();
    return {geometry: geometry, shades: shades};
};

/**
 * Add a hair tie (accent colour) round a point.
 *
 * @param {Object} ctx Hair context.
 * @param {number[]} point Centre.
 * @param {number[]} axis Direction the tie goes round.
 * @param {number} radius Radius (m).
 */
const tie = (ctx, point, axis, radius) => {
    const geometry = new ctx.THREE.TorusGeometry(radius, 0.0055, 5, 14);
    ctx.kit.placeGeometry(geometry, point, ctx.kit.turnTo([0, 0, 1], axis));
    ctx.ties.push(geometry);
};

/**
 * A path that follows the head from a point of the scalp down to where hair leaves it, then hangs.
 *
 * @param {Object} ctx Hair context.
 * @param {number} a Azimuth.
 * @param {number} th0 Theta of the root.
 * @param {number} th1 Theta where the hair leaves the head.
 * @param {number} lift Shell size on the head.
 * @param {number} length Hanging length (m).
 * @param {Object} options {steps, hangsteps, flare, sway (sideways wave, m), swayperiod, seed}
 * @returns {number[][]}
 */
const hangPath = (ctx, a, th0, th1, lift, length, options = {}) => {
    const steps = options.steps || 2;
    const hangsteps = options.hangsteps || 6;
    const path = [];
    for (let k = 0; k <= steps; k++) {
        path.push(ctx.sp(dirOf(a, th0 + (th1 - th0) * k / steps), lift));
    }
    const end = path[path.length - 1];
    const across = Math.hypot(end[0], end[2]) || 1;
    const h = [end[0] / across, end[2] / across];
    for (let k = 1; k <= hangsteps; k++) {
        const drop = length * k / hangsteps;
        const y = end[1] - drop;
        const r = Math.max(across + (options.flare || 0.15) * drop, ctx.torsoAt(y, h) + 0.016);
        const sway = (options.sway || 0) * Math.sin(2 * PI * drop / (options.swayperiod || 0.06) + (options.seed || 0));
        path.push([h[0] * r - h[1] * sway, y, h[1] * r + h[0] * sway]);
    }
    return path;
};

/**
 * Press everything above the hat band in under a hat worn on top (cover 'crown').
 *
 * @param {Object} ctx Hair context.
 * @param {Object} geometry THREE.BufferGeometry (changed).
 */
const underHat = (ctx, geometry) => {
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        const th = anglesOf(p)[1];
        const room = ctx.hatroom + 0.6 * smooth(PI * 0.36, PI * 0.47, th);
        const limit = V.len(ctx.sp(p, 1)) * room;
        const r = V.len(p);
        if (r > limit) {
            const k = limit / r;
            position.setXYZ(i, p[0] * k, p[1] * k, p[2] * k);
        }
    }
    geometry.computeVertexNormals();
};

/**
 * Spread directions on the head (golden spiral) that a test keeps, never in front of the face: for
 * curls, coils and twists.
 *
 * @param {Object} ctx Hair context.
 * @param {number} count How many to try (all round the head).
 * @param {Function} keep (a, th) → whether to keep one.
 * @returns {number[][]} [azimuth, theta] pairs.
 */
const spread = (ctx, count, keep) => {
    const list = [];
    for (let i = 0; i < count; i++) {
        const th = Math.acos(1 - (2 * i + 1) / count);
        const a = azimuthGap(i * 2.399963, 0);
        if (keep(a, th) && !ctx.inFace(ctx.sp(dirOf(a, th), 1.1), 0.012)) {
            list.push([a, th]);
        }
    }
    return list;
};

/**
 * Shade of a centre parting: a darker line down the middle of the top.
 *
 * @param {number[]} p Point.
 * @returns {number}
 */
const centrePart = (p) => {
    const [a, th] = anglesOf(p);
    return 1 - 0.4 * smooth(0.07, 0.0, Math.abs(a)) * smooth(PI * 0.3, PI * 0.06, th);
};

/**
 * Hang length of the usual hanging styles: none at the face, full from the sides round the back.
 *
 * @param {number} length At the sides (m).
 * @param {number} back More at the back (m).
 * @param {number} from Azimuth share of pi where it starts.
 * @returns {Function} a → m
 */
const hanging = (length, back, from = 0.24) => (a) => length * smooth(PI * from, PI * (from + 0.09), Math.abs(a)) +
    back * smooth(PI * 0.4, PI, Math.abs(a));

/**
 * The hair styles: id → builder(ctx). Each adds its parts to the context.
 */
const STYLES = {
    /**
     * Buzz cut: a very close crop, darker (the scalp shows through), the edge fading into the head.
     *
     * @param {Object} ctx Hair context.
     */
    buzz: (ctx) => {
        shell(ctx, {cols: 42, rows: 15, line: edge(LINES.close), ridge: 0.0015, close: false, skinfade: 0.55,
            lift: (a, th, f) => 1.012 - 0.004 * smooth(0.6, 1, f), shade: (p, f) => 0.74 * (1 - 0.25 * smooth(0.7, 1, f))});
    },
    /**
     * Crew cut: short on top and brushed up at the front, tapered close at the sides and back.
     *
     * @param {Object} ctx Hair context.
     */
    crew: (ctx) => {
        shell(ctx, {cols: 42, rows: 15, line: edge(LINES.close), ridge: 0.004, skinfade: 0.35,
            lift: (a, th) => 1.012 + 0.03 * smooth(PI * 0.38, PI * 0.2, th) + 0.014 * smooth(PI * 0.3, PI * 0.14, th) *
                Math.max(0, Math.cos(a)),
            shade: (p, f) => 0.95 - 0.22 * smooth(0.6, 1, f)});
    },
    /**
     * Fade: a textured top, the sides fading from short to the skin.
     *
     * @param {Object} ctx Hair context.
     */
    fade: (ctx) => {
        shell(ctx, {cols: 48, rows: 14, line: edge(LINES.close), ridge: 0.007, sweep: 0.15, skinfade: 0.6,
            lift: (a, th) => 1.012 + 0.05 * smooth(PI * 0.34, PI * 0.22, th),
            shade: (p) => 1 - 0.42 * smooth(0.07, -0.01, p[1])});
    },
    /**
     * Short: a short cut with some volume on top, combed ridges, a soft fringe and a tapered nape.
     *
     * @param {Object} ctx Hair context.
     */
    'short': (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.006, sweep: 0.25, wisp: [0.03, 16],
            lift: (a, th, f) => 1.065 - 0.03 * Math.pow(f, 2) - 0.025 * smooth(PI * 0.42, PI * 0.62, th) *
                smooth(PI * 0.4, PI * 0.8, Math.abs(a))});
    },
    /**
     * Side part: a parting on one side, the fuller side swept over with a fringe.
     *
     * @param {Object} ctx Hair context.
     */
    sidepart: (ctx) => {
        const part = -PI * 0.16;
        const near = (a, th) => smooth(0.25, 0.02, Math.abs(azimuthGap(a, part))) * smooth(PI * 0.42, PI * 0.25, th) *
            smooth(PI * 0.03, PI * 0.12, th);
        shell(ctx, {cols: 48, rows: 13, ridge: 0.006, sweep: 0.5,
            line: edge([[0, 0.3], [0.1, 0.31], [0.2, 0.31], [0.27, 0.38], [0.34, 0.5], [0.41, 0.57], [0.5, 0.6],
                [1, 0.64]], [[0, 0.29], [0.1, 0.32], [0.2, 0.34], [0.27, 0.4], [0.34, 0.5], [0.41, 0.57], [0.5, 0.6],
                [1, 0.64]]),
            lift: (a, th, f) => 1.055 + 0.025 * smooth(-PI * 0.1, PI * 0.3, a) * (1 - f * f) - 0.03 * f * f -
                0.022 * near(a, th),
            shade: (p) => {
                const [a, th] = anglesOf(p);
                return 1 - 0.5 * smooth(0.12, 0.02, Math.abs(azimuthGap(a, part))) * smooth(PI * 0.4, PI * 0.25, th) *
                    smooth(PI * 0.03, PI * 0.1, th);
            }});
    },
    /**
     * Quiff: short sides, the hair on top swept up and back from the forehead.
     *
     * @param {Object} ctx Hair context.
     */
    quiff: (ctx) => {
        const high = ctx.hat ? 0 : 1;
        shell(ctx, {cols: 48, rows: 14, ridge: 0.005, pole: [0, 0.6, 0.8],
            line: edge([[0, 0.27], [0.14, 0.28], [0.22, 0.31], [0.28, 0.4], [0.35, 0.52], [0.42, 0.57], [0.5, 0.6],
                [1, 0.63]]),
            lift: (a, th) => {
                // Highest over the forehead, still high at the hairline, so the front stands up as a wall.
                const front = Math.max(0, Math.cos(a)) ** 3 * smooth(PI * 0.02, PI * 0.2, th);
                return 1.014 + 0.03 * smooth(PI * 0.42, PI * 0.25, th) + (0.025 + high * 0.13) * front;
            },
            shade: (p) => 1 - 0.3 * smooth(0.05, -0.01, p[1])});
    },
    /**
     * Slicked back: smooth, glossy, every strand combed straight back from the forehead.
     *
     * @param {Object} ctx Hair context.
     */
    slicked: (ctx) => {
        shell(ctx, {cols: 54, rows: 12, line: edge(LINES.short), ridge: 0.004, ridges: 18, pole: [0, -0.35, 0.94],
            lift: (a, th) => 1.04 - 0.015 * smooth(PI * 0.4, PI * 0.62, th),
            shade: (p, f, strand) => 0.9 + 0.22 * (strand % 3 === 0 ? 1 : 0) * smooth(0.15, 0.5, f)});
        ctx.gloss = true;
    },
    /**
     * Undercut: shaved sides and back, the longer top swept over to one side.
     *
     * @param {Object} ctx Hair context.
     */
    undercut: (ctx) => {
        const topline = edge([[0, 0.29], [0.15, 0.3], [0.25, 0.3], [0.4, 0.33], [0.6, 0.34], [1, 0.33]]);
        shell(ctx, {cols: 48, rows: 10, line: topline, ridge: 0.006, sweep: 0.9, pole: [-0.35, 0.94, 0.05],
            lift: (a, th, f) => 1.085 - 0.03 * f * f + 0.015 * smooth(-0.2, 1, Math.sin(a))});
        band(ctx, {from: -PI, to: PI, cols: 40, rows: 8, top: (a) => topline(a) - 0.06, line: edge(LINES.close),
            lift: () => 1.006, shade: () => 0.62});
    },
    /**
     * Pixie: short, layered, a long side-swept fringe and pointed wisps round the ears and the nape.
     *
     * @param {Object} ctx Hair context.
     */
    pixie: (ctx) => {
        const line = edge([[0, 0.31], [0.08, 0.33], [0.16, 0.335], [0.24, 0.4], [0.3, 0.47], [0.38, 0.53], [0.46, 0.5],
            [0.6, 0.6], [1, 0.62]], [[0, 0.3], [0.08, 0.29], [0.16, 0.3], [0.24, 0.36], [0.3, 0.46], [0.38, 0.53],
            [0.46, 0.5], [0.6, 0.6], [1, 0.62]]);
        shell(ctx, {cols: 54, rows: 11, ridge: 0.008, ridges: 18, sweep: -0.6, pole: [0.15, 0.97, 0.15],
            line: (a) => line(a) + PI * 0.035 * Math.max(0, Math.sin(a * 9)) ** 2,
            lift: (a, th, f) => 1.075 - 0.04 * Math.pow(f, 2.5)});
    },
    /**
     * Shaggy: a short cut months grown out: two uneven layers, falling into the forehead, over the tops of the ears and down
     * the nape, two tufts standing off the crown.
     *
     * @param {Object} ctx Hair context.
     */
    shaggy: (ctx) => {
        const line = edge([[0, 0.355], [0.08, 0.375], [0.16, 0.37], [0.23, 0.41], [0.29, 0.5], [0.36, 0.565], [0.44, 0.59],
            [0.52, 0.62], [0.7, 0.68], [1, 0.71]], [[0, 0.36], [0.08, 0.335], [0.16, 0.345], [0.23, 0.4], [0.29, 0.49],
            [0.36, 0.56], [0.44, 0.585], [0.52, 0.62], [0.7, 0.68], [1, 0.71]]);
        // Points of uneven length: broad ones with smaller ones between them, leaning to one side.
        const point = (x) => {
            const f = x - Math.floor(x);
            return f < 0.62 ? f / 0.62 : (1 - f) / 0.38;
        };
        const ends = (a, seed, count) => {
            const x = (a / PI + 1) / 2 * count + seed;
            const long = 0.55 + 0.45 * hash(Math.floor(x) % count + seed * 7);
            return long * point(x);
        };
        // The longer hair underneath, then the layer cut shorter over it.
        shell(ctx, {cols: 84, rows: 5, start: PI * 0.3, overears: true, ridge: 0.008, ridges: 24,
            sweep: 0.35, pole: [-0.12, 0.98, 0.16],
            line: (a) => line(a) - PI * 0.035 + PI * 0.09 * ends(a, 0.3, 17), lift: (a, th, f) => 1.09 - 0.03 * f * f,
            shade: (p, f) => 0.9 - 0.08 * f});
        shell(ctx, {cols: 78, rows: 9, overears: true, ridge: 0.014, ridges: 16, sweep: 0.6, pole: [-0.12, 0.98, 0.16],
            line: (a) => line(a) * (0.84 - 0.08 * Math.abs(a) / PI) - PI * 0.02 + PI * 0.12 * ends(a, 0.75, 13),
            lift: (a, th, f) => 1.15 - 0.03 * f * f + 0.018 * Math.sin(a * 5 + 1) * smooth(PI * 0.08, PI * 0.25, th),
            shade: (p, f) => 1.06 - 0.04 * f});
        if (ctx.hat) {
            return;
        }
        // Two that will not lie down.
        [[0.8, 0.1, 0.5], [-0.85, 0.15, -0.3]].forEach(([at, th, lean], k) => {
            const d = dirOf(PI * at, PI * th);
            const base = ctx.sp(d, 1.12);
            const tip = V.add(base, V.mul(V.norm(V.add(V.mul(d, 0.7), [lean, -0.1, 1])), 0.03));
            tube(ctx, [base, V.add(V.lerp(base, tip, 0.5), V.mul(d, 0.007)), tip], (f) => 0.01 * (1 - f) + 0.0008,
                {sides: 4, seed: k + 30, shade: () => 1});
        });
    },
    /**
     * Curly top: faded sides and a mass of tight curls on top.
     *
     * @param {Object} ctx Hair context.
     */
    curltop: (ctx) => {
        shell(ctx, {cols: 30, rows: 8, line: edge(LINES.close), ridge: 0.002,
            lift: (a, th) => 1.012 + 0.03 * smooth(PI * 0.36, PI * 0.25, th),
            shade: (p) => 0.75 - 0.25 * smooth(0.06, -0.01, p[1])});
        if (ctx.hat) {
            return;
        }
        spread(ctx, 240, (a, th) => th < PI * (0.27 + 0.05 * smooth(PI * 0.2, PI * 0.6, Math.abs(a))))
            .forEach(([a, th], i) => {
                ball(ctx, ctx.sp(dirOf(a, th), 1.05), [0.019, 0.016, 0.019], {w: 6, h: 5, coil: 2, axis: dirOf(a, th),
                    seed: i, shade: 0.8 + 0.3 * hash(i)});
            });
    },
    /**
     * Mohawk: shaved sides, a crest of spiky tufts from the forehead to the nape.
     *
     * @param {Object} ctx Hair context.
     */
    mohawk: (ctx) => {
        shell(ctx, {cols: 42, rows: 15, line: edge(LINES.close), ridge: 0.001, close: false,
            lift: (a, th) => 1.012 + 0.012 * smooth(0.16, 0.08, Math.abs(Math.sin(a)) * Math.sin(th)),
            shade: (p) => (Math.abs(p[0]) < 0.02 ? 0.95 : 0.6)});
        if (ctx.hat) {
            return;
        }
        for (let k = 0; k < 13; k++) {
            const angle = 0.62 - k * 2.3 / 12;
            const d = [0, Math.cos(angle), -Math.sin(angle)];
            const base = ctx.sp(d, 1.0);
            const tall = 0.026 + 0.05 * Math.sin(PI * (k + 1.6) / 14.6);
            const lean = V.norm(V.add(d, [0, 0.2, 0.75]));
            const tip = V.add(base, V.mul(lean, tall));
            tube(ctx, [V.add(base, V.mul(d, -0.004)), V.lerp(base, tip, 0.5), tip], (f) => 0.016 * (1 - f) + 0.001,
                {sides: 4, seed: k, shade: (f, s) => (s % 2 ? 0.85 : 1.05) * (0.8 + 0.25 * f)});
        }
    },
    /**
     * Receding: a short cut with the hairline gone far back at the temples.
     *
     * @param {Object} ctx Hair context.
     */
    receding: (ctx) => {
        shell(ctx, {cols: 48, rows: 12, ridge: 0.004, pole: [0, 0.95, 0.3],
            line: edge([[0, 0.27], [0.04, 0.265], [0.1, 0.21], [0.16, 0.18], [0.23, 0.24], [0.3, 0.4], [0.36, 0.5],
                [0.42, 0.56], [0.5, 0.6], [1, 0.64]]), wisp: [0.012, 18],
            lift: (a, th, f) => 1.035 - 0.022 * f * f, shade: (p, f) => 1 - 0.18 * smooth(0.6, 1, f)});
    },
    /**
     * Thinning crown: short sides, the crown worn thin to a bald spot.
     *
     * @param {Object} ctx Hair context.
     */
    thinning: (ctx) => {
        shell(ctx, {cols: 48, rows: 12, ridge: 0.003, pole: [0, 0.9, 0.44], start: 0.42,
            line: edge([[0, 0.24], [0.1, 0.23], [0.18, 0.24], [0.26, 0.33], [0.34, 0.49], [0.41, 0.56], [0.5, 0.6],
                [1, 0.64]]),
            lift: (a, th, f) => 1.012 + 0.025 * smooth(0, 0.35, f) - 0.02 * f * f,
            shade: (p, f) => 0.7 + 0.3 * smooth(0, 0.4, f)});
    },
    /**
     * Balding: no hair on top; a band of short hair round the sides and the back.
     *
     * @param {Object} ctx Hair context.
     */
    balding: (ctx) => {
        band(ctx, {from: PI * 0.4, to: PI * 1.6, cols: 72, rows: 7, line: edge(LINES.short),
            top: (a) => PI * (0.42 - 0.05 * smooth(0.55, 1, Math.abs(a) / PI) + 0.15 * smooth(0.5, 0.4, Math.abs(a) / PI) +
                0.025 * Math.pow(1 - Math.abs(Math.sin(a * 13)), 2)),
            lift: (a, th, f) => 1.006 + 0.016 * Math.sin(PI * Math.pow(f, 0.6)) * (1 + 0.2 * Math.cos(a * 31)),
            shade: (p, f, c) => (0.8 + 0.25 * smooth(0, 0.45, f)) * (c % 2 ? 0.92 : 1.06), fade: true});
    },
    /**
     * Bob: chin length, straight, a blunt fringe, the ends turned under.
     *
     * @param {Object} ctx Hair context.
     */
    bob: (ctx) => {
        shell(ctx, {cols: 54, rows: 10, line: edge(LINES.fringe), overears: true, ridge: 0.004, ridges: 18,
            lift: (a, th, f) => 1.085 - 0.01 * f, hang: hanging(0.1, -0.012), hangrows: 5, flare: 0.18, curl: 0.018});
    },
    /**
     * Curly bob: chin-length curls, full and round.
     *
     * @param {Object} ctx Hair context.
     */
    curlybob: (ctx) => {
        shell(ctx, {cols: 24, rows: 5, line: edge(LINES.hanging), overears: true, ridge: 0.006,
            lift: (a, th, f) => 1.11 - 0.02 * f, hang: hanging(0.085, 0), hangrows: 4, flare: 0.35, curl: 0.03,
            shade: () => 0.74});
        // A curl is a ball 2.5 cm across: kept clear of the face by its own size.
        spread(ctx, 80, (a, th) => th < PI * 0.47 && (!ctx.hat || th > PI * 0.36) &&
                !ctx.inFace(ctx.sp(dirOf(a, th), 1.12), 0.03)).forEach(([a, th], i) => {
            ball(ctx, ctx.sp(dirOf(a, th), 1.12), [0.025, 0.022, 0.025], {w: 6, h: 5, coil: 2, axis: dirOf(a, th),
                seed: i, shade: 0.85 + 0.3 * hash(i)});
        });
        for (let i = 0; i < 16; i++) {
            const a = (i % 2 ? 1 : -1) * PI * (0.32 + 0.68 * Math.floor(i / 2) / 7.5);
            const p = ctx.sp(dirOf(a, PI * 0.5), 1.11);
            const across = Math.hypot(p[0], p[2]);
            const drop = 0.035 + 0.04 * hash(i * 3.1);
            const r = across + 0.35 * drop + 0.008;
            ball(ctx, [p[0] / across * r, p[1] - drop, p[2] / across * r], [0.026, 0.023, 0.026], {w: 6, h: 5, coil: 2,
                seed: i + 50, shade: 0.85 + 0.3 * hash(i + 9)});
        }
    },
    /**
     * Bangs: shoulder-length straight hair with a full, blunt fringe.
     *
     * @param {Object} ctx Hair context.
     */
    bangs: (ctx) => {
        shell(ctx, {cols: 60, rows: 10, line: edge(LINES.fringe), overears: true, ridge: 0.005, ridges: 30,
            lift: (a, th) => 1.08 + 0.03 * Math.max(0, Math.cos(a)) ** 2 * smooth(PI * 0.15, PI * 0.35, th),
            hang: hanging(0.2, 0), hangrows: 8, flare: 0.08, jag: 0.05});
    },
    /**
     * Shoulder-length waves: a centre parting, soft waves to the shoulders, longer at the back.
     *
     * @param {Object} ctx Hair context.
     */
    shoulder: (ctx) => {
        shell(ctx, {cols: 54, rows: 10, line: edge(LINES.parted), overears: true, ridge: 0.006, ridges: 18,
            lift: (a, th) => 1.07 - 0.025 * smooth(0.18, 0, Math.abs(a)) * smooth(PI * 0.3, PI * 0.05, th),
            hang: hanging(0.15, 0.03), hangrows: 9, flare: 0.2, wave: {amp: 0.012, period: 0.07}, jag: 0.12, curl: 0.02,
            shade: centrePart});
    },
    /**
     * Mullet: short at the front and the sides, long at the back.
     *
     * @param {Object} ctx Hair context.
     */
    mullet: (ctx) => {
        shell(ctx, {cols: 54, rows: 10, ridge: 0.006, ridges: 18, sweep: 0.2,
            line: edge([[0, 0.28], [0.12, 0.29], [0.2, 0.31], [0.27, 0.38], [0.34, 0.5], [0.41, 0.55], [0.5, 0.56],
                [0.62, 0.57], [0.72, 0.6], [1, 0.6]]),
            lift: (a, th, f) => 1.065 - 0.025 * f * f,
            hang: (a) => 0.15 * smooth(PI * 0.58, PI * 0.76, Math.abs(a)), hangrows: 7, flare: 0.25, jag: 0.15,
            wave: {amp: 0.008, period: 0.08}});
    },
    /**
     * Curly: a medium mop of curls over the crown, the sides and the back, down past the ears.
     *
     * @param {Object} ctx Hair context.
     */
    curly: (ctx) => {
        shell(ctx, {cols: 30, rows: 6, overears: true, ridge: 0.004, lift: () => 1.07, shade: () => 0.72,
            line: edge([[0, 0.3], [0.14, 0.31], [0.22, 0.36], [0.3, 0.5], [0.4, 0.6], [1, 0.64]])});
        spread(ctx, 100, (a, th) => th < PI * (0.3 + 0.32 * smooth(PI * 0.2, PI * 0.45, Math.abs(a))) &&
            (!ctx.hat || th > PI * 0.37)).forEach(([a, th], i) => {
            const size = 0.024 + 0.007 * hash(i * 1.7);
            ball(ctx, ctx.sp(dirOf(a, th), 1.085 + 0.01 * hash(i)), [size, size * 0.9, size], {w: 6, h: 5, coil: 2,
                axis: dirOf(a + 0.5, th), seed: i, shade: 0.82 + 0.32 * hash(i * 2.3)});
        });
    },
    /**
     * Long: long straight hair to below the shoulders, a soft centre parting.
     *
     * @param {Object} ctx Hair context.
     */
    'long': (ctx) => {
        shell(ctx, {cols: 54, rows: 10, line: edge(LINES.parted), overears: true, ridge: 0.004, ridges: 18,
            lift: (a, th) => 1.07 - 0.02 * smooth(0.16, 0, Math.abs(a)) * smooth(PI * 0.3, PI * 0.05, th),
            hang: hanging(0.27, 0.02, 0.2), hangrows: 10, flare: 0.07, jag: 0.06, shade: centrePart});
    },
    /**
     * Long waves: long hair with a side parting and loose waves.
     *
     * @param {Object} ctx Hair context.
     */
    longwavy: (ctx) => {
        shell(ctx, {cols: 54, rows: 10, overears: true, ridge: 0.007, ridges: 18, sweep: 0.3,
            line: edge(LINES.hanging, [[0, 0.3], [0.14, 0.32], [0.2, 0.36], [0.26, 0.46], [0.32, 0.5], [0.6, 0.52],
                [1, 0.54]]),
            lift: (a) => 1.075 + 0.012 * smooth(-0.3, 1, Math.sin(a)),
            hang: hanging(0.26, 0.03), hangrows: 12, flare: 0.16, wave: {amp: 0.016, period: 0.09}, jag: 0.1,
            curl: 0.02});
    },
    /**
     * Long curls: long, full curly hair, ringlets all over the hanging part.
     *
     * @param {Object} ctx Hair context.
     */
    longcurly: (ctx) => {
        shell(ctx, {cols: 30, rows: 6, line: edge(LINES.hanging), overears: true, ridge: 0,
            lift: (a, th, f, beta) => 1.1 + 0.014 * Math.sin(beta * 13 + th * 21) * Math.sin(th * 27 + beta * 5),
            hang: hanging(0.19, 0, 0.25), hangrows: 5, flare: 0.3, curl: 0.025,
            shade: (p, f, strand) => 0.7 + 0.25 * hash(strand * 2.3 + Math.round(f * 7))});
        // Ringlets: corkscrews of stacked curls over the hanging part, a little apart from it.
        for (let i = 0; i < 14; i++) {
            const a = (i % 2 ? 1 : -1) * PI * (0.34 + 0.66 * Math.floor(i / 2) / 6.5);
            const top = ctx.sp(dirOf(a, PI * 0.42), 1.11);
            const across = Math.hypot(top[0], top[2]);
            const h = [top[0] / across, top[2] / across];
            const length = 0.15 + 0.05 * hash(i * 1.7) + 0.03 * smooth(0.5, 1, Math.abs(a) / PI);
            const path = [];
            for (let k = 0; k <= 11; k++) {
                const drop = length * k / 11;
                const r = Math.max(across + 0.3 * drop + 0.012, ctx.torsoAt(top[1] - drop, h) + 0.028);
                path.push([h[0] * r, top[1] - drop, h[1] * r]);
            }
            tube(ctx, path, (f, k) => (k % 2 ? 0.0145 : 0.0085) * (1 - 0.3 * f), {sides: 6, seed: i, twist: 2,
                shade: (f, side) => (0.85 + 0.25 * hash(i * 3.1)) * (side % 3 ? 1.04 : 0.8)});
        }
    },
    /**
     * Half up: long straight hair, the top half gathered into a small knot at the back of the crown.
     *
     * @param {Object} ctx Hair context.
     */
    halfup: (ctx) => {
        const knot = V.norm([0, 0.55, 0.84]);
        shell(ctx, {cols: 48, rows: 9, pole: knot, ridge: 0.005, ridges: 16, lift: (a, th, f) => 1.08 - 0.012 * f,
            line: edge([[0, 0.29], [0.14, 0.3], [0.2, 0.33], [0.26, 0.42], [0.4, 0.43], [1, 0.4]])});
        shell(ctx, {cols: 54, rows: 6, line: edge(LINES.hanging), overears: true, ridge: 0.004, ridges: 18,
            top: (a) => PI * (0.32 + 0.06 * smooth(PI * 0.2, PI * 0.35, Math.abs(a))),
            lift: () => 1.066, hang: hanging(0.25, 0, 0.3), hangrows: 9, flare: 0.08, jag: 0.06, shade: () => 0.92});
        if (!ctx.hat) {
            const at = ctx.sp(knot, 1.1);
            ball(ctx, V.add(at, V.mul(knot, 0.022)), [0.028, 0.026, 0.024], {w: 10, h: 8, coil: 3, axis: knot, seed: 3});
            tie(ctx, V.add(at, V.mul(knot, 0.002)), knot, 0.016);
        }
    },
    /**
     * Ponytail: the hair combed back to a tie at the back of the head and a full tail hanging from it.
     *
     * @param {Object} ctx Hair context.
     */
    ponytail: (ctx) => {
        const at = V.norm([0, 0.42, 0.91]);
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), pole: at, ridge: 0.004, ridges: 16,
            lift: (a, th, f) => 1.055 - 0.02 * (1 - f) * (1 - f)});
        const root = ctx.sp(at, 1.06);
        const path = [V.sub(root, V.mul(at, 0.01))];
        for (let k = 1; k <= 9; k++) {
            const f = k / 9;
            path.push([0.006 * Math.sin(f * 5), root[1] + 0.012 - 0.26 * f ** 1.25,
                root[2] + 0.05 * Math.sin(f * 2.4) + 0.02 * f]);
        }
        tube(ctx, path, (f) => 0.036 * (1 - f * 0.72) * (f < 0.12 ? 0.7 + 2.5 * f : 1) * (1 + 0.12 * Math.sin(f * PI)), {sides: 10,
            shade: (f, s) => (0.82 + 0.22 * hash(s * 3.3)) * (1 - 0.1 * f)});
        tie(ctx, V.add(root, [0, -0.002, 0.008]), [0, 0.1, 1], 0.02);
    },
    /**
     * Pigtails: a centre parting and two tails tied low behind the ears.
     *
     * @param {Object} ctx Hair context.
     */
    pigtails: (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.004, ridges: 16, shade: centrePart,
            lift: (a, th) => 1.06 - 0.018 * smooth(0.12, 0, Math.abs(a)) * smooth(PI * 0.32, PI * 0.05, th)});
        [-1, 1].forEach((side) => {
            const at = V.norm([side * 0.8, 0.05, 0.6]);
            const root = ctx.sp(at, 1.06);
            const out = V.norm([side, -0.2, 0.3]);
            const path = [V.sub(root, V.mul(at, 0.012))];
            for (let k = 1; k <= 7; k++) {
                const f = k / 7;
                path.push([root[0] + out[0] * 0.05 * Math.sin(f * 1.8), root[1] - 0.17 * f ** 1.2, root[2] + 0.02 * f]);
            }
            tube(ctx, path, (f) => 0.028 * (1 - f * 0.68) * (f < 0.15 ? 0.7 + 2 * f : 1), {sides: 9, seed: side + 4,
                shade: (f, s) => 0.82 + 0.22 * hash(s * 2.1 + side)});
            tie(ctx, V.add(root, V.mul(out, 0.006)), out, 0.017);
        });
    },
    /**
     * Bun: the hair combed up to a round wrapped bun high at the back of the head.
     *
     * @param {Object} ctx Hair context.
     */
    bun: (ctx) => {
        const at = V.norm([0, 0.62, 0.78]);
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), pole: at, ridge: 0.004, ridges: 16, lift: () => 1.05});
        if (!ctx.hat) {
            const root = ctx.sp(at, 1.05);
            ball(ctx, V.add(root, V.mul(at, 0.03)), [0.044, 0.04, 0.036], {w: 14, h: 10, coil: 4, axis: at, seed: 1});
            tie(ctx, V.add(root, V.mul(at, 0.004)), at, 0.024);
        }
    },
    /**
     * Low bun: the hair combed back to a wide, low bun at the nape.
     *
     * @param {Object} ctx Hair context.
     */
    lowbun: (ctx) => {
        const at = V.norm([0, -0.25, 0.97]);
        shell(ctx, {cols: 48, rows: 10, pole: at, ridge: 0.004, ridges: 16, lift: () => 1.055, sweep: 0.2,
            line: edge([[0, 0.28], [0.14, 0.29], [0.2, 0.32], [0.27, 0.4], [0.34, 0.5], [0.41, 0.57], [0.5, 0.6],
                [0.8, 0.66], [1, 0.7]])});
        const root = ctx.sp(at, 1.05);
        ball(ctx, V.add(root, V.mul(at, 0.03)), [0.052, 0.04, 0.038], {w: 14, h: 10, coil: 3, axis: [0.2, 0.3, 1], seed: 2});
    },
    /**
     * Top knot: the hair gathered up to a wrapped knot on top of the head.
     *
     * @param {Object} ctx Hair context.
     */
    topknot: (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.004, ridges: 16, lift: () => 1.05, sweep: 0.15});
        if (!ctx.hat) {
            const top = ctx.sp([0, 1, 0], 1.05);
            ball(ctx, [0, top[1] + 0.03, 0.004], [0.036, 0.032, 0.036], {w: 12, h: 9, coil: 4, seed: 5});
            tie(ctx, [0, top[1] + 0.002, 0], [0, 1, 0], 0.022);
        }
    },
    /**
     * Space buns: a centre parting and two buns high on either side of the head.
     *
     * @param {Object} ctx Hair context.
     */
    spacebuns: (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.004, ridges: 16, lift: () => 1.05,
            shade: centrePart});
        if (!ctx.hat) {
            [-1, 1].forEach((side) => {
                const at = dirOf(side * PI * 0.4, PI * 0.2);
                const root = ctx.sp(at, 1.05);
                ball(ctx, V.add(root, V.mul(at, 0.026)), [0.034, 0.03, 0.034], {w: 12, h: 9, coil: 4, axis: at,
                    seed: side + 7});
            });
        }
    },
    /**
     * Short coils: close natural hair, a soft even layer of tight coils.
     *
     * @param {Object} ctx Hair context.
     */
    coily: (ctx) => {
        shell(ctx, {cols: 48, rows: 11, line: edge(LINES.short), ridge: 0,
            lift: (a, th, f, beta) => 1.075 - 0.03 * f * f + 0.008 * Math.sin(beta * 17 + th * 23) * Math.sin(th * 31),
            shade: (p, f, strand) => 0.82 + 0.3 * hash(strand * 1.7 + Math.round(f * 11) * 3.1)});
    },
    /**
     * Afro: a big, round, soft volume of coily hair, open at the face.
     *
     * @param {Object} ctx Hair context.
     */
    afro: (ctx) => {
        const big = ctx.hat ? 0.6 : 1;
        shell(ctx, {cols: 56, rows: 18, overears: true, ridge: 0,
            line: edge([[0, 0.3], [0.14, 0.31], [0.22, 0.36], [0.3, 0.5], [0.4, 0.62], [1, 0.7]]),
            lift: (a, th, f, beta) => 1.06 + big * 0.34 * Math.sin(PI * Math.min(1, 0.25 + f * 0.95)) ** 0.6 +
                0.022 * Math.sin(beta * 23 + th * 19) * Math.sin(th * 29 + beta * 7),
            shade: (p, f, strand) => 0.8 + 0.32 * hash(strand * 2.7 + Math.round(f * 18) * 1.9)});
    },
    /**
     * Afro puff: the coils pulled back into a big round puff at the back of the head.
     *
     * @param {Object} ctx Hair context.
     */
    afropuff: (ctx) => {
        const at = V.norm([0, 0.5, 0.87]);
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), pole: at, ridge: 0.004, ridges: 16, lift: () => 1.04,
            shade: (p, f, strand) => 0.82 + 0.2 * hash(strand + Math.round(f * 10))});
        // Under a hat the puff sits low at the back, below the hat.
        const puff = ctx.hat ? V.norm([0, 0.05, 1]) : at;
        const root = ctx.sp(puff, 1.04);
        ball(ctx, V.add(root, V.mul(puff, ctx.hat ? 0.05 : 0.065)), ctx.hat ? [0.065, 0.055, 0.055] : [0.08, 0.075, 0.075],
            {w: 20, h: 14, bump: 0.05, bumps: 13, seed: 3});
        tie(ctx, V.add(root, V.mul(puff, 0.006)), puff, 0.03);
    },
    /**
     * High puff: the coils pulled up into a big round puff on top of the head.
     *
     * @param {Object} ctx Hair context.
     */
    highpuff: (ctx) => {
        const at = V.norm([0, 1, 0.12]);
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), pole: at, ridge: 0.004, ridges: 16, lift: () => 1.04,
            shade: (p, f, strand) => 0.82 + 0.2 * hash(strand + Math.round(f * 10))});
        if (!ctx.hat) {
            const root = ctx.sp(at, 1.04);
            ball(ctx, [root[0], root[1] + 0.05, root[2]], [0.075, 0.062, 0.072], {w: 20, h: 14, bump: 0.05, bumps: 13,
                seed: 4});
            tie(ctx, [root[0], root[1] + 0.004, root[2]], at, 0.03);
        }
    },
    /**
     * Bantu knots: the hair parted in sections, each twisted into a small coiled knot.
     *
     * @param {Object} ctx Hair context.
     */
    bantu: (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.003, lift: () => 1.025,
            shade: (p) => {
                // Darker parting lines between the sections.
                const [a, th] = anglesOf(p);
                return Math.abs(Math.sin(a * 2.5)) < 0.12 || Math.abs(Math.sin(th * 7)) < 0.1 ? 0.55 : 0.9;
            }});
        if (ctx.hat) {
            return;
        }
        [[0, 0.06], [-0.3, 0.2], [0.3, 0.2], [0.85, 0.22], [-0.85, 0.22], [0.6, 0.38], [-0.6, 0.38], [1, 0.4],
            [0.2, 0.34], [-0.2, 0.34]].forEach(([a, th], i) => {
            const d = dirOf(a * PI, th * PI);
            const centre = V.add(ctx.sp(d, 1.02), V.mul(d, 0.016));
            if (ctx.inFace(ctx.sp(d, 1.1), 0.02)) {
                return;
            }
            const options = {w: 9, h: 6, coil: 3, axis: d, seed: i};
            const {geometry, shades} = ballGeometry(ctx, centre, [0.021, 0.024, 0.021], options);
            // Nor standing out on the forehead's corners in front of the face (a narrow head's, as the long head's since
            // 2026-12-15): no vertex of it over the face's width, under the top of the forehead, outside the skin.
            const position = geometry.attributes.position;
            for (let k = 0; k < position.count; k++) {
                const p = [position.getX(k), position.getY(k), position.getZ(k)];
                const skin = Math.hypot(...ctx.sp(V.norm(p), 1));
                if (p[2] < -0.05 && Math.abs(p[0]) < FOREHEAD.halfx && p[1] < FOREHEAD.top && Math.hypot(...p) > skin) {
                    geometry.dispose();
                    return;
                }
            }
            paint(ctx, geometry, (p, k) => shades[k], i);
        });
    },
    /**
     * Cornrows: the hair braided close to the scalp in rows from the forehead to the nape.
     *
     * @param {Object} ctx Hair context.
     */
    cornrows: (ctx) => {
        const line = edge(LINES.short);
        shell(ctx, {cols: 36, rows: 14, line: line, ridge: 0, lift: () => 1.012, close: false, shade: () => 0.55});
        for (let k = -4; k <= 4; k++) {
            const s = k * 0.2;
            const c = Math.sqrt(1 - s * s);
            const path = [];
            for (let j = 0; j <= 26; j++) {
                const phi = -PI * 0.6 + PI * 1.4 * j / 26;
                const d = [s, c * Math.cos(phi), c * Math.sin(phi) - 0.05];
                const [a, th] = anglesOf(d);
                if (th < lineAt(ctx, line, a, false) - 0.04 && !ctx.inFace(ctx.sp(d, 1.03), 0.006)) {
                    path.push(ctx.sp(d, 1.028));
                }
            }
            if (path.length > 3) {
                tube(ctx, path, (f, n) => (n % 2 ? 0.0092 : 0.0068), {sides: 5, seed: k + 10,
                    shade: (f, side) => 0.95 + 0.12 * Math.cos(side * 1.3)});
            }
        }
    },
    /**
     * Braids: a centre parting and two thick plaits from behind the ears to the shoulders.
     *
     * @param {Object} ctx Hair context.
     */
    braids: (ctx) => {
        shell(ctx, {cols: 48, rows: 10, line: edge(LINES.short), ridge: 0.004, ridges: 16, lift: () => 1.05,
            shade: centrePart});
        [-1, 1].forEach((side) => {
            const root = ctx.sp(V.norm([side * 0.85, -0.25, 0.48]), 1.03);
            for (let k = 0; k < 8; k++) {
                const f = k / 7;
                const lean = (k % 2 ? 1 : -1) * 0.5;
                ball(ctx, [root[0] + side * 0.012 * k, root[1] - 0.03 * k, root[2] + 0.006 * k],
                    [0.016 - 0.004 * f, 0.022 - 0.003 * f, 0.016 - 0.004 * f], {w: 7, h: 5, axis: [lean * 0.6, 1, 0],
                        seed: k + side * 10, shade: 0.9 + 0.1 * (k % 2)});
            }
            tie(ctx, [root[0] + side * 0.012 * 7.6, root[1] - 0.03 * 7.6, root[2] + 0.046], [0, 1, 0], 0.011);
        });
    },
    /**
     * Box braids: many long thin braids falling from a parted base to below the shoulders.
     *
     * @param {Object} ctx Hair context.
     */
    boxbraids: (ctx) => {
        shell(ctx, {cols: 36, rows: 8, line: edge(LINES.hanging), overears: true, ridge: 0.003, lift: () => 1.055,
            shade: (p) => {
                const [a, th] = anglesOf(p);
                return Math.abs(Math.sin(a * 8)) < 0.15 || Math.abs(Math.sin(th * 12)) < 0.12 ? 0.6 : 0.95;
            }});
        for (let i = 0; i < 28; i++) {
            const a = (i % 2 ? 1 : -1) * PI * (0.27 + 0.73 * Math.floor(i / 2) / 13);
            const layer = i % 4 < 2 ? 0 : 1;
            const path = hangPath(ctx, a, PI * (0.24 + 0.08 * layer) * (ctx.hat ? 1.55 : 1), PI * 0.52,
                1.062 + 0.01 * layer, 0.22 + 0.04 * hash(i * 1.9) + 0.03 * smooth(0.4, 1, Math.abs(a) / PI),
                {steps: 3, hangsteps: 6, flare: 0.1, seed: i});
            tube(ctx, path, (f) => 0.0078 * (1 - 0.3 * f), {sides: 4, twist: 3, seed: i,
                shade: (f, s) => (s % 2 ? 0.8 : 1.05) * (0.92 + 0.12 * hash(i))});
        }
    },
    /**
     * Twists: chin-length two-strand twists all over, springing out a little.
     *
     * @param {Object} ctx Hair context.
     */
    twists: (ctx) => {
        shell(ctx, {cols: 36, rows: 8, line: edge(LINES.hanging), overears: true, ridge: 0.003, lift: () => 1.05,
            shade: () => 0.8});
        spread(ctx, 80, (a, th) => th > PI * (ctx.hat ? 0.37 : 0.12) && th < PI * 0.48 && Math.abs(a) > PI * 0.27)
            .slice(0, 28).forEach(([a, th], i) => {
                const path = hangPath(ctx, a, th, Math.max(th, PI * 0.5), 1.07, 0.06 + 0.04 * hash(i * 2.2) +
                    0.04 * smooth(0.3, 1, Math.abs(a) / PI), {steps: 3, hangsteps: 4, flare: 0.18, seed: i});
                tube(ctx, path, (f) => 0.0085 * (1 - 0.35 * f), {sides: 5, twist: 2.5, seed: i,
                    shade: (f, s) => (s % 2 ? 0.78 : 1.05) * (0.9 + 0.15 * hash(i * 1.3))});
            });
    },
    /**
     * Locs: thick rope-like locs from a parted base to the shoulders.
     *
     * @param {Object} ctx Hair context.
     */
    locs: (ctx) => {
        shell(ctx, {cols: 36, rows: 8, line: edge(LINES.hanging), overears: true, ridge: 0.004, lift: () => 1.06,
            shade: () => 0.8});
        for (let i = 0; i < 22; i++) {
            const a = (i % 2 ? 1 : -1) * PI * (0.28 + 0.71 * Math.floor(i / 2) / 10);
            const layer = i % 4 < 2 ? 0 : 1;
            const path = hangPath(ctx, a, PI * (0.26 + 0.08 * layer) * (ctx.hat ? 1.45 : 1), PI * 0.52,
                1.072 + 0.012 * layer, 0.17 + 0.04 * hash(i * 1.4) + 0.03 * smooth(0.4, 1, Math.abs(a) / PI),
                {steps: 3, hangsteps: 6, flare: 0.12, seed: i});
            tube(ctx, path, (f, k) => 0.0125 * (1 - 0.2 * f) * (k % 2 ? 0.92 : 1), {sides: 5, seed: i,
                shade: (f, s) => (0.82 + 0.2 * hash(i * 2.9)) * (0.9 + 0.1 * Math.cos(s * 2.1))});
        }
    },
};

/**
 * Build a hair style as a group (the caller names it "hair").
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} style Hair style.
 * @param {string} shape Head shape.
 * @param {Object} options {material, tie, ears, hat, cover, look}
 * @returns {Object|null} THREE.Group, or null for no hair of ours ("none" and unknown styles).
 */
export const buildHair = (kit, style, shape, options) => {
    const builder = Object.prototype.hasOwnProperty.call(STYLES, style) ? STYLES[style] : null;
    if (!builder) {
        return null;
    }
    const THREE = kit.THREE;
    const settings = options || {};
    const ctx = hairContext(kit, style, shape, settings);
    builder(ctx);
    const group = new THREE.Group();
    if (ctx.parts.length) {
        const geometry = mergeColoured(THREE, ctx.parts);
        if (ctx.hat) {
            underHat(ctx, geometry);
        }
        const material = kit.bm(new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true,
            roughness: ctx.gloss ? 0.42 : 0.78, metalness: 0, side: THREE.DoubleSide}));
        const mesh = new THREE.Mesh(kit.bg(geometry), material);
        mesh.name = 'strands';
        group.add(mesh);
    }
    if (ctx.ties.length && settings.tie) {
        const tiegeometry = kit.mergeGeometries(ctx.ties);
        if (ctx.hat) {
            // A hair tie is pressed in under the hat like the hair it holds.
            underHat(ctx, tiegeometry);
        }
        const ties = new THREE.Mesh(tiegeometry, settings.tie);
        ties.name = 'ties';
        group.add(ties);
    }
    return group;
};

/* Facial hair. Coordinates on the face: x across (azimuth in quarter turns, 0 the middle of the face,
   1 at the ears), v the height in head radii (sine of the elevation; the moustache is at -0.15, the
   lower lip at -0.3, the chin's lowest point at -0.86). Every part is a strip of columns across and
   rows down between a top line and a bottom line, so its outline is a smooth curve; its thickness
   runs out to the skin at the edges (soft edges), the columns are shaded as strands, the lower edge
   may end in pointed tufts and, for full beards, turns under to the skin (a rounded, closed edge). */

/** How far the chin of a beard drops as the mouth opens fully (m, buildBeard()'s jaw morph). */
export const JAW_DROP = 0.007;

/** The thickest hair right under the drawn lips (m): under the face drawn over the skin (avatarmodel SKIN_LIFT, 3.5 mm). */
const MOUTH_LIFT = 0.0016;

/** How far under the drawn lower lip a beard's hair begins (m): no skin between them. */
const LIP_OVER = 0.0035;

/** How far one unit of x is in units of v. */
const X_TO_V = PI / 2;

/** The jaw's lower edge (the lowest line of a beard), x → v. */
const jawCurve = curve([[0, -0.86], [0.3, -0.84], [0.6, -0.76], [0.85, -0.62], [1.05, -0.48]]);

/** The cheek line of a full beard, x → v: under the lower lip, up past the mouth corners to the sideburns. */
const cheekCurve = curve([[0, -0.285], [0.1, -0.285], [0.17, -0.27], [0.23, -0.2], [0.32, -0.14], [0.46, -0.08],
    [0.6, -0.02], [0.74, 0.06], [0.84, 0.2], [1, 0.25]]);

/** The cheek line of a trimmed (boxed) beard: low on the cheeks, near the jaw, rising in front of the ear. */
const cheekLowCurve = curve([[0, -0.285], [0.1, -0.285], [0.17, -0.28], [0.23, -0.26], [0.34, -0.27], [0.5, -0.26],
    [0.66, -0.21], [0.78, -0.1], [0.86, 0.1], [1, 0.25]]);

/** Where beards that reach the ears end (x), in front of the ear. */
const EAR_X = 0.96;

/**
 * Pointed tufts along a lower edge: how far below the edge each point of the edge reaches (v).
 *
 * @param {number} x Across (signed).
 * @param {number} depth Longest tuft (v).
 * @param {number} count Tufts across one unit of x.
 * @returns {number}
 */
const tuftAt = (x, depth, count) => {
    if (!depth) {
        return 0;
    }
    const k = x * count + 0.5;
    const n = Math.floor(k);
    // Sharp points, rounded between them, each tuft a little different.
    return depth * (0.6 + 0.4 * hash(n * 4.7 + 1.3)) * Math.pow(1 - Math.abs(Math.sin(PI * (k - n - 0.5))), 1.6);
};

/**
 * A moustache: two halves joined under the nose, round its centre line vc(x) with half height hh(x),
 * the ends rounded, the top dipping a little under the nose (the philtrum).
 *
 * @param {Function} vc x → centre height.
 * @param {Function} hh x → half height.
 * @param {number} x1 Half width.
 * @param {Function} t (x, v) → thickness (m).
 * @param {Object} extra {gap (no hair under the nose, x), tufts (depth, v), count, dip, cols, rows, body (only the
 *     part over the mouth is fitted into the band, never on the mouth; the ends hang down beside it, and it keeps most of
 *     its thickness)}
 * @returns {Object} Part.
 */
const moustache = (vc, hh, x1, t, extra = {}) => {
    const round = (x) => Math.sqrt(Math.max(0, 1 - Math.pow(x / x1, 3)));
    const dip = extra.dip === undefined ? 0.012 : extra.dip;
    return {
        moustache: true,
        body: !!extra.body,
        front: true, x0: extra.gap || 0, x1: x1, cols: extra.cols || 14, rows: extra.rows || 4,
        top: (x) => vc(x) + hh(x) * round(x) - dip * smooth(0.05, 0, x),
        bottom: (x) => vc(x) - hh(x) * round(x),
        tufts: extra.tufts || 0, count: extra.count || 14, soft: [0.016, 0.01, 0.02], fade: 0.012, t: t,
    };
};

/**
 * The usual moustache of several styles.
 *
 * @param {number} scale Size.
 * @returns {Object} Part.
 */
const classicMoustache = (scale = 1) => moustache((x) => -0.152 - 0.035 * (x / 0.17) ** 2,
    (x) => (0.046 - 0.018 * (x / 0.17) ** 2) * scale, 0.17 * Math.min(1.12, scale),
    (x) => 0.0055 * scale * (1 - 0.45 * x / 0.17), {tufts: 0.012 * scale, count: 16});

/**
 * A moustache whose ends come down round the mouth corners, to join a beard.
 *
 * @param {number} scale Size.
 * @returns {Object} Part.
 */
const joinedMoustache = (scale = 1) => moustache((x) => -0.152 - 0.03 * (x / 0.24) ** 2 - 0.12 * smooth(0.15, 0.24, x),
    (x) => (0.046 - 0.012 * (x / 0.24) ** 2 + 0.03 * smooth(0.15, 0.24, x)) * scale, 0.24,
    (x) => 0.0055 * scale * (1 - 0.35 * x / 0.24), {tufts: 0.01 * scale, count: 16, cols: 16, rows: 5, body: true});

/**
 * Beard thickness: thin on the cheeks, thick at the chin.
 *
 * @param {number} cheek Thickness on the cheeks (m).
 * @param {number} chin Thickness at the chin (m).
 * @returns {Function} (x, v) → m
 */
const beardThickness = (cheek, chin) => (x, v) => (cheek + (chin - cheek) * smooth(-0.3, -0.78, v) * (1 - 0.55 *
    Math.min(1, x))) * (1 - 0.45 * smooth(0.55, 1, x));

/**
 * A part round the jaw (or, with front, on the face): a strip from x0 to x1 on both sides (one strip
 * across the middle when x0 is 0) between top(x) and bottom(x).
 *
 * @param {Object} spec {x0, x1, top, bottom, t (x, v) → m, soft: [top, bottom, sides] (v), fade
 *     (how far in the colour fades into the skin, v), tufts (depth, v), count, close (turn the lower
 *     edge under), front, cols, rows}
 * @returns {Object} Part.
 */
const region = (spec) => Object.assign({front: false, x0: 0, cols: 20, rows: 10, tufts: 0, count: 9,
    soft: [0.06, 0.02, 0.04], fade: 0.12}, spec);

/** Rows of a beard's border (region border). */
const BORDER_ROWS = 3;

/**
 * An uneven line along a beard's top edge: -1..1, smooth, the same on both sides of the face.
 *
 * @param {number} X Across (signed).
 * @returns {number}
 */
const ragged = (X) => {
    const x = Math.abs(X);
    return 0.5 * Math.sin(x * 17.3 + 1.1) + 0.3 * Math.sin(x * 41.7 + 2.3) + 0.2 * Math.sin(x * 83.1 + 0.7);
};

/**
 * Stubble's colour at a point: the skin with the hair mixed in by k, and the shadow of the roots, which is what shows
 * on light skin (light or grey hair on light skin would hardly show by colour alone).
 *
 * @param {Object} skin THREE.Color of the skin.
 * @param {Object} colour THREE.Color of the hair.
 * @param {number} k 0..1 how much hair.
 * @param {number} [shadow] How much of the roots' shadow (1 for stubble).
 * @returns {Object} THREE.Color
 */
const stubbleTint = (skin, colour, k, shadow = 1) => {
    const light = 0.2126 * skin.r + 0.7152 * skin.g + 0.0722 * skin.b;
    const near = 1 - Math.min(1, Math.abs(light - (0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b)) * 2.5);
    return skin.clone().lerp(colour, k).multiplyScalar(1 - shadow * k * (0.12 + 0.2 * near) * smooth(0.25, 0.6, light));
};

/**
 * A beard's border above its top line: growth thinning out to the skin, as stubble does, so the beard has no hard
 * edge on the cheek.
 *
 * @param {Object} skin THREE.Color of the skin.
 * @param {Object} colour THREE.Color of the hair.
 * @param {number} k 0 (the skin) .. 1 (where the hair starts).
 * @param {number} speck 0..1 random.
 * @returns {Object} THREE.Color
 */
const beardBorder = (skin, colour, k, speck) => stubbleTint(skin, colour, sat(k * (0.7 + 0.5 * speck)) * 0.85, 0.35);

/**
 * A beard's border: this deep on the cheeks (v), rising in front of the ear to meet the sideburn of the hair.
 *
 * @param {number} depth On the cheeks (v).
 * @returns {Function} x → v
 */
const sideburnBorder = (depth) => (x) => depth + 0.16 * smooth(0.78, 0.94, x);

/** The facial hair styles: id → {parts, hang (m: a long beard falls this far), stubble (mix of the colour)}. */
const BEARDS = {
    stubble: {stubble: 0.72, parts: [region({x1: EAR_X, top: curve([[0, -0.11], [0.2, -0.11], [0.45, -0.06], [0.6, -0.02],
        [0.74, 0.05], [0.84, 0.18], [1, 0.22]]), bottom: (x) => jawCurve(x) + 0.03, t: () => 0.0004, soft: [0.22, 0.12, 0.1],
    cols: 28, rows: 12})]},
    heavystubble: {stubble: 0.88, parts: [region({x1: EAR_X, top: curve([[0, -0.1], [0.2, -0.1], [0.45, -0.06],
        [0.6, -0.02], [0.74, 0.06], [0.84, 0.2], [1, 0.24]]), bottom: (x) => jawCurve(x) - 0.01, t: () => 0.0009,
    soft: [0.15, 0.08, 0.08], cols: 28, rows: 12})]},
    moustache: {parts: [moustache((x) => -0.152 - 0.03 * (x / 0.22) ** 2 - 0.06 * smooth(0.15, 0.22, x),
        (x) => 0.05 - 0.014 * (x / 0.22) ** 2, 0.22, (x) => 0.008 * (1 - 0.4 * x / 0.22), {tufts: 0.014, count: 18, rows: 5,
        cols: 16, body: true})]},
    pencil: {parts: [moustache(() => -0.19, () => 0.012, 0.15, () => 0.0018, {gap: 0.025, dip: 0, cols: 12, rows: 3})]},
    chevron: {parts: [moustache((x) => -0.152 - 0.02 * x / 0.18, () => 0.058, 0.18, (x) => 0.0085 - 0.003 * x / 0.18,
        {tufts: 0.018, count: 18})]},
    handlebar: {parts: [moustache((x) => -0.165 + 0.17 * smooth(0.12, 0.31, x) ** 1.3,
        (x) => 0.042 * (1 - 0.72 * smooth(0, 0.3, x)), 0.32, (x) => 0.0065 * (1 - 0.6 * smooth(0.1, 0.32, x)),
        {cols: 20})]},
    walrus: {parts: [moustache((x) => -0.185 - 0.04 * (x / 0.21) ** 2, (x) => 0.07 - 0.015 * (x / 0.21) ** 2, 0.22,
        () => 0.009, {tufts: 0.03, count: 20, rows: 5})]},
    horseshoe: {parts: [classicMoustache(1), region({x0: 0.13, x1: 0.215, top: () => -0.17,
        bottom: (x) => -0.7 + 0.04 * Math.abs(x - 0.17) / 0.045, t: () => 0.005, soft: [0.02, 0.02, 0.02], fade: 0.05,
        cols: 4, rows: 12})]},
    soulpatch: {parts: [region({front: true, under: true, x1: 0.055, top: () => -0.32, bottom: (x) => -0.46 + 1.8 * x,
        t: () => 0.003, soft: [0.012, 0.02, 0.02], fade: 0.01, cols: 8, rows: 4})]},
    // The chin beard: from under the lip round the chin, widest at the mouth corners, full in the middle, its lower
    // edge turned under the chin; with a moustache.
    goatee: {parts: [joinedMoustache(1), region({x1: 0.23,
        top: curve([[0, -0.3], [0.12, -0.295], [0.18, -0.27], [0.23, -0.24]]),
        bottom: (x) => jawCurve(x) + 0.03 + 0.22 * (x / 0.23) ** 2.2, t: beardThickness(0.004, 0.0065),
        soft: [0.03, 0.08, 0.12], fade: 0.04, border: () => 0.025, jag: 0.006, cols: 14, rows: 9})]},
    vandyke: {parts: [
        moustache((x) => -0.155 + 0.06 * smooth(0.1, 0.24, x) ** 1.5, (x) => 0.04 * (1 - 0.55 * x / 0.24), 0.24,
            () => 0.0055, {dip: 0.016, cols: 16}),
        region({x1: 0.15, top: (x) => -0.265 - 0.03 * (x / 0.15) ** 2, bottom: (x) => jawCurve(0) - 0.08 + 1.2 * x * x / 0.15,
            t: beardThickness(0.005, 0.013), soft: [0.025, 0.02, 0.04], fade: 0.05, close: true, cols: 12, rows: 12})]},
    circle: {parts: [classicMoustache(1), region({x1: 0.25,
        top: curve([[0, -0.265], [0.1, -0.27], [0.15, -0.285], [0.205, -0.25], [0.25, -0.19]]),
        bottom: (x) => jawCurve(x) - 0.02 + 0.2 * (x / 0.25) ** 2.5, t: beardThickness(0.005, 0.012),
        soft: [0.02, 0.02, 0.03], fade: 0.05, tufts: 0.02, count: 12, close: true, cols: 18, rows: 12})]},
    sideburns: {parts: [region({x0: 0.79, x1: EAR_X, top: () => 0.24, bottom: (x) => -0.36 - 0.08 * (x - 0.79) / 0.17,
        t: (x, v) => 0.004 + 0.002 * smooth(0, -0.3, v), soft: [0.12, 0.02, 0.03], fade: 0.12, cols: 6, rows: 10})]},
    chinstrap: {parts: [region({x1: EAR_X, top: (x) => jawCurve(x) + 0.17 + 0.6 * smooth(0.74, 0.9, x),
        bottom: (x) => jawCurve(x) - 0.02, t: () => 0.0045, soft: [0.03, 0.02, 0.03], fade: 0.04, close: true, cols: 24,
        rows: 6})]},
    muttonchops: {parts: [region({x0: 0.38, x1: EAR_X,
        top: curve([[0.38, -0.16], [0.5, -0.1], [0.62, -0.04], [0.75, 0.05], [0.85, 0.22], [1, 0.26]]),
        bottom: (x) => jawCurve(x) - 0.02 + 0.3 * smooth(0.56, 0.38, x), t: beardThickness(0.0035, 0.007),
        soft: [0.08, 0.03, 0.08], fade: 0.1, tufts: 0.03, count: 9, close: true, cols: 12, rows: 12})]},
    // Short and trimmed: a neat, low cheek line with a narrow border, a tidy neck line, close to the jaw.
    boxed: {parts: [joinedMoustache(1), region({x1: EAR_X, top: cheekLowCurve,
        bottom: (x) => jawCurve(x) - 0.012 + 0.16 * smooth(0.45, 0.95, x), t: beardThickness(0.0035, 0.0065),
        soft: [0.03, 0.02, 0.05], fade: 0.04, border: sideburnBorder(0.035), jag: 0.006, close: true, cols: 20, rows: 7})]},
    // Longer and fuller: up the cheeks to a soft, uneven line, past the jaw, thinning towards its edges.
    full: {parts: [joinedMoustache(1.15), region({x1: EAR_X, top: cheekCurve,
        bottom: (x) => jawCurve(x) - 0.05 + 0.12 * smooth(0.45, 0.95, x), t: beardThickness(0.0055, 0.016),
        soft: [0.12, 0.02, 0.06], fade: 0.12, border: sideburnBorder(0.08), jag: 0.025, tufts: 0.03, count: 10, close: true,
        cols: 22, rows: 8})]},
    'long': {hang: 0.075, parts: [joinedMoustache(1.2), region({x1: EAR_X, top: cheekCurve,
        bottom: (x) => jawCurve(x) - 0.04, t: beardThickness(0.006, 0.02), soft: [0.12, 0.02, 0.06], fade: 0.12,
        border: sideburnBorder(0.08), jag: 0.025, tufts: 0.045, count: 8, close: true, cols: 22, rows: 8})]},
};

/**
 * The face layout's move of the facial hair: the styles are drawn for the first layout (the nose at
 * -0.006 m, the mouth at -0.022 m); this maps a height v of that layout to the height on this face
 * (kit.consts NOSE_Y and MOUTH_Y), so moustaches stay under the nose and over the mouth and the
 * patch under the lip under it. Piecewise linear through the nose and the mouth, the chin (-0.86)
 * and the temples (0.3) staying where they are; in full in the middle of the face (x up to 0.3),
 * fading out towards the ears (by x 0.75), where a beard follows the jaw and the sideburns.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @returns {Function} (x unsigned, v) → v
 */
/** A 3D nose's lowest point below the nose's middle (m; avatarface NOSE_BOTTOM). */
const NOSE_BASE = 0.0075;
/** Half the thickness of the drawn mouth line (m): a moustache stops above it. */
const MOUTH_HALF = 0.0025;
/** Space a moustache keeps from the nose base and from the mouth line (m). */
const MOUSTACHE_CLEAR = 0.001;
/** How far across the face (x) the middle of a moustache reaches: the part under the nose. */
const MOUSTACHE_MIDDLE = 0.12;
/**
 * How far across the face (x) the widest drawn mouth reaches (about 0.026 m: avatarface teeth mouth, 23 px at a mouth
 * scale of 1.4): beside it a moustache's ends may hang lower.
 */
const MOUSTACHE_MOUTH = 0.15;
/** The thinnest a moustache is made to fit (m). */
const MOUSTACHE_MIN = 0.0025;

/**
 * The moustache anchor (2026-11-28): every moustache sits in the band between the nose base and the
 * mouth line of this face (kit.consts NOSE_Y, MOUTH_Y), touching neither: a moustache that fits keeps
 * its height and is centred in the band; a taller one is made as tall as the band. Measured over its
 * whole width (drooping ends, tufts), applied after the layout's warp, so it holds for every head
 * shape and layout.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @param {Function} warp layoutWarp()'s (x, v) → v.
 * @param {Object} part A moustache part (top(x), bottom(x)).
 * @returns {Function} (v after the warp) → v
 */
const moustacheFit = (kit, shape, warp, part) => {
    const C = kit.consts || {};
    if (C.NOSE_Y === undefined || C.MOUTH_Y === undefined) {
        return (v) => v;
    }
    const yOf = (v) => kit.headPoint(shape, 0, v, -Math.sqrt(Math.max(0, 1 - v * v)), 1)[1];
    const vOf = (y) => {
        let low = -1;
        let high = 1;
        for (let i = 0; i < 24; i++) {
            const mid = (low + high) / 2;
            if (yOf(mid) < y) {
                low = mid;
            } else {
                high = mid;
            }
        }
        return low;
    };
    // Its highest and lowest points across its width (the ends may droop or rise; the tufts hang lower).
    let top = -Infinity;
    let bottom = Infinity;
    for (let i = 0; i <= 16; i++) {
        const x = part.x0 + (part.x1 - part.x0) * i / 16;
        // Only the middle must stay under the nose (a handlebar's tips curl up beside it); all of it over the mouth.
        if (x <= MOUSTACHE_MIDDLE) {
            top = Math.max(top, yOf(warp(x, part.top(x))));
        }
        if (!part.body || x <= MOUSTACHE_MOUTH) {
            bottom = Math.min(bottom, yOf(warp(x, part.bottom(x) - (part.tufts || 0))));
        }
    }
    // The hair stands off the skin along the head's radius (place()): on the lower face that also moves it
    // down, so the band is set where the skin must be for the hair to land inside it.
    const mid = kit.headPoint(shape, 0, warp(0, part.bottom(0)), -1, 1);
    const radius = Math.hypot(mid[0], mid[1], mid[2]) || 0.12;
    let thick = 0;
    for (let i = 0; i <= 8; i++) {
        thick = Math.max(thick, part.t(part.x0 + (part.x1 - part.x0) * i / 8, 0) || 0);
    }
    // The edges barely stand off (the top edge sits on the skin); the thickest hair, at the bottom, most.
    let high = (C.NOSE_Y - NOSE_BASE - MOUSTACHE_CLEAR) / (1 + 0.0012 / radius);
    // A moustache made smaller is made thinner in the same measure (it stands off, and so drops, less).
    const floor = C.MOUTH_Y + MOUTH_HALF + MOUSTACHE_CLEAR;
    let low = floor / (1 + (0.0012 + thick) / radius);
    const first = Math.min(1, (high - low) / Math.max(1e-6, top - bottom));
    // A moustache with body keeps most of its thickness (fitted.lift), and stands off (and drops) that much more.
    let lift = part.body ? Math.max(0.8, first) : first;
    low = floor / (1 + (0.0012 + thick * lift) / radius);
    if (high - low < MOUSTACHE_MIN) {
        // Nose and mouth too close for the clearances (a compact layout): a thin moustache between them.
        const centre = (C.NOSE_Y - NOSE_BASE + C.MOUTH_Y + MOUTH_HALF) / 2;
        // As thin as any other there: no room for body.
        lift = first;
        high = centre + MOUSTACHE_MIN / 2;
        low = centre - MOUSTACHE_MIN / 2;
    }
    if (!(top > bottom)) {
        return (v) => v;
    }
    const k = Math.min(1, (high - low) / (top - bottom));
    const middle = (high + low) / 2;
    const from = (top + bottom) / 2;
    const fitted = (v) => vOf(middle + (yOf(v) - from) * k);
    fitted.lift = Math.min(1, lift);
    return fitted;
};

/**
 * The height v at which the middle of the face is at a height y: halve till it is there.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @param {number} y Height in the head (m).
 * @returns {number}
 */
const heightAt = (kit, shape, y) => {
    let low = -1;
    let high = 1;
    for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2;
        const e = Math.sqrt(Math.max(0, 1 - mid * mid));
        if (kit.headPoint(shape, 0, mid, -e, 1)[1] < y) {
            low = mid;
        } else {
            high = mid;
        }
    }
    return low;
};

const layoutWarp = (kit, shape) => {
    const C = kit.consts || {};
    if (C.NOSE_Y === undefined || C.MOUTH_Y === undefined) {
        return (x, v) => v;
    }
    const vAt = (y) => heightAt(kit, shape, y);
    const chin = -0.86;
    const temple = 0.3;
    const from = [chin, vAt(-0.022), vAt(-0.006), temple];
    const to = [chin, Math.max(chin + 0.12, vAt(C.MOUTH_Y)), 0, temple];
    to[2] = Math.max(to[1] + 0.05, vAt(C.NOSE_Y));
    if (!(from[1] > chin && from[2] > from[1] && temple > from[2] && temple > to[2])) {
        return (x, v) => v;
    }
    const line = (v) => {
        if (v <= chin || v >= temple) {
            return v;
        }
        let i = 0;
        while (v > from[i + 1]) {
            i++;
        }
        return to[i] + (to[i + 1] - to[i]) * (v - from[i]) / (from[i + 1] - from[i]);
    };
    return (x, v) => v + (line(v) - v) * (1 - smooth(0.3, 0.75, x));
};

/**
 * The material of facial hair, coloured per vertex. Stubble is mostly skin: lit as the skin is (its roughness and
 * glow), so where it thins out it is the skin's colour.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {Object} spec BEARDS entry.
 * @param {Object} options buildBeard()'s options ({skin} the skin's material).
 * @returns {Object} THREE.MeshStandardMaterial
 */
const beardMaterial = (kit, spec, options) => {
    const THREE = kit.THREE;
    const skinmat = options && options.skin && options.skin.isMaterial ? options.skin : null;
    const glow = spec.stubble && skinmat && skinmat.emissive ? {emissive: skinmat.emissive.clone(),
        emissiveIntensity: skinmat.emissiveIntensity || 0, roughness: skinmat.roughness || 0.75} : {roughness: 0.92};
    return kit.bm(new THREE.MeshStandardMaterial(Object.assign({color: 0xffffff, vertexColors: true, metalness: 0,
        side: THREE.DoubleSide}, glow)));
};

/**
 * The mouth a beard goes round.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @param {boolean} plate The face is on a screen: nothing to go round.
 * @returns {Object} {reach (avatarmodel's consts MOUTH: half its width and its lower lip, closed and in speech, m), mouthY,
 *     speechY (how low the mouth goes in speech, the chin's hair going down with the jaw), lid (the heights v under the
 *     middle of the lower lip, where the hair begins, and at the corners of the mouth)}
 */
const mouthGround = (kit, shape, plate) => {
    const C = kit.consts || {};
    const reach = C.MOUTH || {half: 0.02, low: 0.014, openhalf: 0.03, openlow: 0.024};
    const mouthY = C.MOUTH_Y !== undefined ? C.MOUTH_Y : -0.022;
    const lipY = mouthY - reach.low;
    return {reach, mouthY, lipY, speechY: Math.min(lipY, mouthY - reach.openlow + JAW_DROP),
        lid: plate ? [1, 1] : [heightAt(kit, shape, lipY + LIP_OVER), heightAt(kit, shape, mouthY)]};
};

/**
 * Build facial hair: the parts on the face (moustaches, the patch under the lip) and round the jaw.
 *
 * On the drawn face everything lies on the skin under the face drawing, its edges fading into the
 * skin. On the plate face the screen is a device and carries no hair: the parts on the face (the
 * moustache, the patch under the lip) are left out, and what lies under the screen is pressed in behind
 * it, so the rest frames it.
 *
 * A list of styles (a design's layers.beard) is worn together: each style draws its own parts, with its own stubble and
 * fall, except that a chin or beard style leaves out its own moustache (the moustache is the moustache slot's choice,
 * BEARD_LAYERS). Its parts are merged by material (stubble, hair), so each of face and lower is one mesh, or a group of
 * the two named as the mesh would be.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string|string[]} style Beard style, or the styles worn together (layers.beard).
 * @param {string} shape Head shape.
 * @param {Object} options {material, skin, look}
 * @returns {Object|null} {face, lower}, or null (no facial hair, or no style this module knows).
 */
export const buildBeard = (kit, style, shape, options) => {
    const layered = Array.isArray(style);
    const styles = (layered ? style : [style]).filter((name, i, list) => typeof name === 'string' &&
        Object.prototype.hasOwnProperty.call(BEARDS, name) && list.indexOf(name) === i);
    if (!styles.length) {
        return null;
    }
    // The style being built (its stubble and its fall), and where its parts go (by material).
    let spec = BEARDS[styles[0]];
    let hang = spec.hang || 0;
    let faceparts = [];
    let lowerparts = [];
    const look = (options && options.look) || {};
    const THREE = kit.THREE;
    const plate = look.face !== 'drawn';
    const screen = screenPlace(kit, shape);
    const hairs = kit.haircolours || {};
    const hairhex = hexOf(kit, hairs, look.haircolor) || hairs.brown || '#5d3a1a';
    const choice = look.beardcolor || 'hair';
    const colour = new THREE.Color(choice === 'hair' || choice === 'greying' ? hairhex : hexOf(kit, hairs, choice) || hairhex);
    const grey = new THREE.Color(GREY);
    const skin = options && options.skin && options.skin.color ? options.skin.color.clone() :
        new THREE.Color(skinHex(kit, look) || '#c99266');
    const warp = layoutWarp(kit, shape);
    // The mouth this hair goes round on a drawn face.
    const {reach, mouthY, lipY, speechY, lid} = mouthGround(kit, shape, plate);
    /**
     * The highest a beard goes at a place across: it follows the lower lip, from corner to corner.
     *
     * @param {number} X Across (signed).
     * @returns {number} v (1 beside the mouth: anywhere).
     */
    const underLips = (X) => {
        const across = Math.abs(Math.sin(X * X_TO_V)) * 0.11 / reach.half;
        return across < 1 ? lid[0] + (lid[1] - lid[0]) * across * across : 1;
    };
    /**
     * The point of the skin at (X, v), the height moved with the face layout (layoutWarp()).
     *
     * @param {number} X Across (signed).
     * @param {number} v Height.
     * @returns {number[]}
     */
    let fit = null;
    // Whether the part being built is a moustache (fitted between the nose and the mouth).
    let fitted = false;
    const skinAt = (X, v) => {
        let w = fit ? fit(warp(Math.abs(X), v)) : warp(Math.abs(X), v);
        if (!plate && !fitted && !spec.stubble) {
            w = Math.min(w, underLips(X));
        }
        const e = Math.sqrt(Math.max(0, 1 - w * w));
        return kit.headPoint(shape, e * Math.sin(X * X_TO_V), w, -e * Math.cos(X * X_TO_V), 1);
    };
    /**
     * Hair round the mouth of a drawn face stays under the drawn lips, which lie SKIN_LIFT over the skin, and gets its
     * thickness further away.
     *
     * @param {number[]} p Skin point.
     * @param {number} lift Height above the skin (m).
     * @returns {number}
     */
    const besideMouth = (p, lift) => {
        const away = Math.max(0, speechY - p[1], Math.abs(p[0]) - reach.openhalf);
        // Under the lip it is never thinner than the flat faces of a boxy head stand out: its edge is behind the lips.
        // (Not stubble, which lies flat under a beard worn with it.)
        const least = !spec.stubble && Math.abs(p[0]) < reach.half ? MOUTH_LIFT : 0;
        return Math.min(Math.max(lift, least), MOUTH_LIFT + 0.6 * away);
    };
    /**
     * Where a point of a part goes: lifted off the skin, a long beard falling, and pressed in behind
     * the screen (or the drawn face, over the mouth: a moustache) where it would come in front of it.
     *
     * @param {number[]} p Skin point.
     * @param {number} v Height.
     * @param {number} x Across (unsigned).
     * @param {number} lift Height above the skin (m).
     * @returns {number[]}
     */
    const place = (p, v, x, lift) => {
        // Until 2026-12-22 a drawn face's beard was pressed in behind the flat screen too, which lies inside the chin of
        // a head with a form: a bald patch under the mouth.
        const free = !plate && !fitted;
        let q = V.add(p, V.mul(V.norm(p), 0.0012 + (free ? besideMouth(p, lift) : lift)));
        if (hang) {
            const k = smooth(-0.45, -0.88, v) * (1 - 0.6 * Math.min(1, x * x));
            q = [q[0] * (1 - 0.3 * k), q[1] - hang * k, q[2] - 0.45 * hang * k];
        }
        const out = Math.max(Math.abs(q[0]) - screen.halfx, q[1] - screen.top, screen.bottom - q[1]);
        const w = free ? 0 : 1 - smooth(0, 0.012, out);
        const limit = screen.z(q[0], q[1]) + 0.0016;
        if (w > 0 && q[2] < limit) {
            q[2] += (limit - q[2]) * w;
        }
        return q;
    };
    /**
     * The colour of the hair at a point: strands, grey mixed in for "greying", darker underneath.
     *
     * @param {number} strand 0..1 of the strand.
     * @param {number} f 0 at the top edge, 1 at the bottom.
     * @param {number} seed Number of the point.
     * @returns {Object} THREE.Color
     */
    const hairAt = (strand, f, seed) => {
        const c = colour.clone();
        if (choice === 'greying') {
            c.lerp(grey, hash(seed * 7.7) > 0.5 ? 0.78 : 0.3 + 0.3 * f);
        }
        return c.multiplyScalar((0.9 + 0.45 * strand) * (0.92 + 0.16 * hash(seed * 1.37)) * (1 - 0.14 * smooth(0.6, 1, f)));
    };
    /**
     * The border rows of one column of a part (region border): growth above the top line thinning out to the skin.
     *
     * @param {Object} part The part.
     * @param {number} X Across (signed).
     * @param {number} top The hair's top line here (v).
     * @param {number} random 0..1 for this column.
     * @param {Function} speck Row → 0..1.
     * @param {number[][]} column Points (added to).
     * @param {number[]} colours Colours (added to).
     */
    const borderColumn = (part, X, top, random, speck, column, colours) => {
        const x = Math.abs(X);
        const rise = part.border(x) * (0.75 + 0.5 * random);
        const sides = smooth(0, part.soft[2], (part.x1 - x) * X_TO_V) *
            (part.x0 > 0 ? smooth(0, part.soft[2], (x - part.x0) * X_TO_V) : 1);
        for (let r = 0; r < BORDER_ROWS; r++) {
            const v = top + rise * (1 - r / BORDER_ROWS);
            const tint = beardBorder(skin, colour, sides * Math.pow(r / BORDER_ROWS, 1.3), speck(r));
            column.push(place(skinAt(X, v), v, x, 0.0005 * r / BORDER_ROWS));
            colours.push(tint.r, tint.g, tint.b);
        }
    };
    /**
     * Build one part of the style being built (spec) into faceparts or lowerparts.
     *
     * @param {Object} part The part.
     * @param {number} n Its number in the style (seeds its strands).
     */
    const addPart = (part, n) => {
        // A moustache is fitted between the nose base and the mouth line (moustacheFit()).
        fit = part.moustache ? moustacheFit(kit, shape, warp, part) : null;
        fitted = !!part.moustache;
        if (part.under && !plate) {
            // From just under the lower lip, whatever the mouth.
            const down = heightAt(kit, shape, lipY - 0.001) - warp(0, part.top(0));
            fit = (v) => v + Math.min(0, down);
        }
        const across = part.x0 > 0 ? [-1, 1] : [0];
        across.forEach((side) => {
            /**
             * One strip: the part itself.
             *
             * @returns {Object} THREE.BufferGeometry
             */
            const strip = () => {
                const cols = side ? part.cols : 2 * part.cols;
                const rows = part.rows;
                const close = part.close;
                // The border: rows of growth above the hair's top line, thinning out to the skin (beardBorder()).
                const brows = part.border ? BORDER_ROWS : 0;
                const height = brows + rows + 1 + Number(!!close);
                const positions = [];
                const colours = [];
                const index = [];
                for (let c = 0; c <= cols; c++) {
                    const x0 = part.x0;
                    const x1 = part.x1;
                    const X = side ? side * (x0 + (x1 - x0) * c / cols) : -x1 + 2 * x1 * c / cols;
                    const x = Math.abs(X);
                    const xs = Math.min(x, part.x1);
                    const top = part.top(Math.max(xs, part.x0)) + (part.jag ? part.jag * ragged(X) : 0);
                    const bottom = Math.min(top, part.bottom(Math.max(xs, part.x0)) - tuftAt(X, part.tufts, part.count));
                    const strand = hash(c * 1.37 + n * 11 + side * 3.1);
                    const column = [];
                    if (brows) {
                        borderColumn(part, X, top, hash(c * 2.71 + side + 0.3), (r) => hash(c * 13 + r * 5 + n), column,
                            colours);
                    }
                    for (let r = 0; r <= rows; r++) {
                        const f = r / rows;
                        const v = top + (bottom - top) * f;
                        const edge = smooth(0, part.soft[0], top - v) *
                            (close ? 1 : smooth(0, part.soft[1], v - bottom)) *
                            smooth(0, part.soft[2], (x1 - x) * X_TO_V) *
                            (part.x0 > 0 ? smooth(0, part.soft[2], (x - x0) * X_TO_V) : 1);
                        const seed = c * 31 + r * 7 + n * 101;
                        let lift = 0;
                        let tint;
                        if (spec.stubble) {
                            lift = part.t(x, v) * edge;
                            const speck = 0.86 + 0.28 * hash(seed * 1.91);
                            // Denser on the chin and over the lip than on the upper cheeks.
                            const dense = 0.6 + 0.4 * Math.max(smooth(-0.3, -0.65, v), smooth(0.25, 0.1, x) * smooth(-0.32,
                                -0.2, v));
                            tint = stubbleTint(skin, colour, sat(spec.stubble * smooth(0, 1, edge) * speck * dense));
                            if (choice === 'greying' && hash(seed * 3.3) > 0.5) {
                                tint.lerp(grey, 0.5 * edge);
                            }
                        } else {
                            // Strand clumps stand out a little; the edge runs out to the skin.
                            lift = part.t(x, v) * Math.pow(edge, 0.6) * (0.8 + 0.4 * strand) * (fit && fit.lift ? fit.lift : 1);
                            tint = hairAt(strand, f, seed);
                            // A soft boundary: towards the top edge the hair thins into the skin, strand by strand
                            // (from the border's last row, when it has one).
                            const mix = Math.max(part.border ? 0.72 + 0.28 * smooth(0, part.fade, top - v) : part.ink || 0,
                                smooth(0, part.fade,
                                top - v) * (0.35 + 0.65 * smooth(0, 0.5, edge)) * (0.75 + 0.5 * hash(seed * 0.73)));
                            tint = skin.clone().multiplyScalar(0.96).lerp(tint, sat(mix));
                        }
                        const p = place(skinAt(X, v), v, x, lift);
                        column.push(p);
                        colours.push(tint.r, tint.g, tint.b);
                    }
                    if (close) {
                        // Turn the lower edge under, back to the skin a little higher up.
                        const v = bottom + 0.035;
                        column.push(place(skinAt(X, v), v, x, 0.0006));
                        const tint = hairAt(strand, 1, c).multiplyScalar(0.6);
                        colours.push(tint.r, tint.g, tint.b);
                    }
                    column.forEach((p) => positions.push(p[0], p[1], p[2]));
                }
                for (let c = 0; c < cols; c++) {
                    for (let r = 0; r < height - 1; r++) {
                        const a = c * height + r;
                        const b = (c + 1) * height + r;
                        index.push(a, a + 1, b, b, a + 1, b + 1);
                    }
                }
                return partGeometry(THREE, positions, colours, index);
            };
            if (part.front && plate) {
                // No hair on the face screen.
                return;
            }
            (part.front ? faceparts : lowerparts).push(strip());
        });
    };
    // One set of parts per material: stubble (lit as the skin) and hair. A single style has one.
    const kinds = [];
    styles.forEach((name) => {
        spec = BEARDS[name];
        hang = spec.hang || 0;
        let kind = kinds.find((k) => !k.spec.stubble === !spec.stubble);
        if (!kind) {
            kind = {spec: spec, face: [], lower: []};
            kinds.push(kind);
        }
        faceparts = kind.face;
        lowerparts = kind.lower;
        // Worn with others, a chin or beard style has no moustache of its own (BEARD_LAYERS).
        const bare = layered && BEARD_LAYERS.values[name].indexOf('moustache') < 0;
        spec.parts.forEach((part, n) => {
            if (!(bare && part.moustache)) {
                addPart(part, n);
            }
        });
    });
    fit = null;
    kinds.forEach((kind) => {
        kind.material = beardMaterial(kit, kind.spec, options);
    });
    /**
     * The jaw (JAW_DROP): one morph target that moves what is under the mouth down and a little back as the mouth opens
     * (avatarmodel sets its influence to how open the mouth is drawn), nothing above the mouth or towards the ears.
     *
     * @param {Object} geometry THREE.BufferGeometry (head frame).
     */
    const jaw = (geometry) => {
        const position = geometry.attributes.position;
        const delta = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++) {
            const w = smooth(mouthY - 0.008, mouthY - 0.03, position.getY(i)) * (1 - smooth(0.035, 0.075,
                Math.abs(position.getX(i))));
            delta[i * 3 + 1] = -JAW_DROP * w;
            delta[i * 3 + 2] = 0.3 * JAW_DROP * w;
        }
        geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(delta, 3)];
        geometry.morphTargetsRelative = true;
    };
    /**
     * One mesh of the parts, or null.
     *
     * @param {Object[]} list Geometries.
     * @param {string} name Mesh name.
     * @param {Object} material Its material.
     * @returns {Object|null}
     */
    const mesh = (list, name, material) => {
        if (!list.length) {
            return null;
        }
        const geometry = mergeColoured(THREE, list);
        jaw(geometry);
        const made = new THREE.Mesh(kit.bg(geometry), material);
        made.name = name;
        return made;
    };
    /**
     * The face or the lower parts: one mesh, a group of the meshes of each material (named as the mesh would be), or
     * null.
     *
     * @param {string} key 'face' or 'lower'.
     * @param {string} name Name.
     * @returns {Object|null}
     */
    const joined = (key, name) => {
        const made = kinds.map((kind) => mesh(kind[key], name, kind.material)).filter(Boolean);
        if (made.length < 2) {
            return made[0] || null;
        }
        const group = new THREE.Group();
        group.name = name;
        made.forEach((m) => group.add(m));
        return group;
    };
    return {face: joined('face', 'beardface'), lower: joined('lower', 'beardlower')};
};
