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
 * Accessories of the avatar: neckwear (ties, scarves, chains, pendants, pearls, a medal, a lanyard), a pin or
 * flower on the chest, earrings, a flower behind the ear, and bracelets, watches and anklets on each
 * wrist and ankle. Every item is open to every avatar, on every body shape and head shape.
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - APPEARANCE: {key: {values, default, groups}}, new keys only; every default is 'none' (metal
 *   'gold', fabric 'accent'), so a design saved before accessories existed wears none.
 * - replacesTie(look): the costume is made without its own tie (buildCostume()'s tie option).
 * - hiddenSlots(look) → the slots ('tie', 'neck', 'chest', 'ears', 'flower', 'wrists', 'ankles') the
 *   costume, the hat, the hair or the hands hide (COSTUME_HIDES, ANKLES_SHOW, HAT_HIDES; trousers
 *   to the shoe and boots cover the ankles, so anklets show only under a costume that bares them).
 * - buildAccessories(kit, look, {body: {radius, length}, shape, accent ('#rrggbb'), torso (the torso's
 *   group), head (the head parts' group), root (the avatar's group)}) → null when nothing shows, else
 *   {update(state), remove(), triangles, draws}. It adds at most three meshes, all of one material
 *   (vertex colours; the finish of each part, cloth, gloss, metal or pearl, comes from a 4 x 1 texture
 *   read as the roughness and metalness maps): the still neckwear and chest pin in the torso's frame
 *   (they breathe, tilt and lean with it), the earrings and flower in the head's, and one mesh in the
 *   avatar's group for everything that follows the skeleton (bracelets, anklets, the choker, and the
 *   pendant, medallion, medal or badge, which swing a little as the body walks), rewritten on the CPU
 *   each frame from the joints. Geometries, the material and the texture are kept with kit.bg / kit.bm /
 *   kit.bt (freed with the appearance).
 * - update({arms: [{shoulder, elbow, wrist}] (avatarbody upper body joints), legs: [{hip, knee, ankle,
 *   yaw}], yaw (the body's), gait ({phase, weight}) or null, still (reduced motion), hidden (a model
 *   costume is worn)}) once a frame after the limbs are placed; nothing is allocated per frame.
 *
 * Budget: at most 6000 triangles and 3 draw calls for the most dressed avatar (ITEM_TRIANGLES_MAX per item).
 *
 * @module     vrroomruntime_builtin/live/avataraccessory-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const PI = Math.PI;
const TAU = PI * 2;
const ZERO = Object.freeze([0, 0, 0]);

/**
 * Describe a key: its values in the designer's order, the default and each value's group.
 *
 * @param {Array} groups [[group, [values...]], ...] in the designer's order.
 * @param {string} fallback The default value.
 * @returns {Object} {values, default, groups: {value: group}}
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

/** Fabric colours: 'accent' is the avatar's accent colour, the others avatarmodel's colours (kit.colours). */
const FABRICS = Object.freeze(['accent', 'red', 'orange', 'yellow', 'green', 'teal', 'cyan', 'blue', 'indigo', 'purple',
    'pink', 'brown', 'grey', 'black', 'white']);

/** Metals: name → colour. */
export const METALS = Object.freeze({
    gold: '#e8bd52',
    silver: '#d9dde2',
    rosegold: '#e8a88e',
    black: '#3a3b40',
});

/** What each wrist may wear. */
const WRIST = [
    ['none', ['none']],
    ['jewellery', ['bangle', 'bangles', 'cuff', 'chain']],
    ['beads', ['beads', 'friendship']],
    ['watches', ['watch', 'smartwatch']],
    ['sport', ['sweatband']],
];

/** What each ankle may wear. */
const ANKLE = [
    ['none', ['none']],
    ['anklets', ['chain', 'beads', 'bells', 'cord']],
];

/** Appearance keys drawn here: key → {values, default, groups}. */
export const APPEARANCE = Object.freeze({
    neckwear: describe([
        ['none', ['none']],
        ['ties', ['bowtie', 'necktie', 'bolo']],
        ['scarves', ['scarf', 'bandana']],
        ['jewellery', ['choker', 'chain', 'chunky', 'pendant', 'pounamu', 'bone', 'medallion', 'pearls']],
        ['badges', ['medal', 'lanyard']],
    ], 'none'),
    chest: describe([
        ['none', ['none']],
        ['pins', ['brooch', 'pin', 'star', 'badge']],
        ['flowers', ['flower']],
    ], 'none'),
    earrings: describe([
        ['none', ['none']],
        ['pairs', ['studs', 'pearls', 'hoops', 'bighoops', 'drops']],
        ['oneside', ['onestud', 'onehoop']],
    ], 'none'),
    hairflower: describe([
        ['none', ['none']],
        ['flowers', ['hibiscus', 'rose', 'daisy']],
    ], 'none'),
    wristleft: describe(WRIST, 'none'),
    wristright: describe(WRIST, 'none'),
    ankleleft: describe(ANKLE, 'none'),
    ankleright: describe(ANKLE, 'none'),
    metal: describe([
        ['metals', Object.keys(METALS)],
    ], 'gold'),
    fabric: describe([
        ['accent', ['accent']],
        ['colours', FABRICS.slice(1)],
    ], 'accent'),
});

/** Neckwear worn at the collar. */
const TIES = Object.freeze(['bowtie', 'necktie', 'bolo']);

/**
 * The costumes with a tie of their own (live/avatarwardrobe-lazy). A bow tie, necktie or bolo chosen takes its place
 * (the owner, 2026-12-22: "I just don't see anything when it comes to bow tie or necktie"); without one the costume
 * keeps its own. How the chosen one is worn: lift, how much further out than on a bare top it lies (m: over the shirt's
 * collar, the lapels or a waistcoat), low, how far down a necktie reaches (half body heights: to where the jacket or the
 * waistcoat closes), and collar, that it is worn with a shirt's collar.
 */
export const COSTUME_TIES = Object.freeze({
    pilot: {lift: 0.008, low: 0.04, collar: true},
    detective: {lift: 0.012, low: 0.5, collar: true},
    gown: {lift: 0.008, low: 0.14, collar: true},
    suit: {lift: 0.008, low: 0.06, collar: true},
    tailcoat: {lift: 0.008, low: 0.2, collar: true},
    librarian: {lift: 0.008, low: 0.3, collar: true},
    groundstaff: {lift: 0.008, low: 0.16, collar: true},
    security: {lift: 0.008, low: 0.5, collar: true},
    waiter: {lift: 0.008, low: 0.04, collar: true},
    receptionist: {lift: 0.008, low: 0.1, collar: true},
    suit1940: {lift: 0.012, low: 0.1, collar: true},
    tweed: {lift: 0.012, low: 0.3, collar: true},
    oldsuit: {lift: 0.014, low: 0.5, collar: true},
    shirtsleeves: {lift: 0.012, low: 0.4, collar: true},
    workapron: {lift: 0.014, low: 0.6, collar: true},
    workcoat: {lift: 0.014, low: 0.3, collar: true},
    labapron: {lift: 0.012, low: 0.6, collar: true},
    frockcoat: {lift: 0.014, low: 0.3, collar: true},
    ridingcoat: {lift: 0.014, low: 0.3, collar: true},
});

/** How a tie is worn on everything else. */
const TIE_PLAIN = Object.freeze({lift: 0, low: -0.12, collar: false});

/**
 * Whether a look's chosen tie takes the place of its costume's own.
 *
 * @param {Object} look Clean appearance.
 * @returns {boolean}
 */
export const replacesTie = (look) => !!look && TIES.indexOf(look.neckwear) >= 0 &&
    Object.prototype.hasOwnProperty.call(COSTUME_TIES, look.outfit);

/**
 * What each costume made in parts (live/avatarwardrobe-lazy) hides: 'neck' (all neckwear, ties too: a stand or high
 * collar, a scarf, a helmet ring, a stethoscope), 'chest' (its own badge, wings, strap or cloth on the left of the
 * chest), 'wrists' (its own gauntlets or wrist rings). A costume left out hides nothing of these.
 */
export const COSTUME_HIDES = Object.freeze({
    pilot: ['chest'],
    cabincrew: ['neck', 'chest'],
    groundstaff: ['chest'],
    police: ['chest'],
    firefighter: ['neck', 'chest'],
    farmer: ['chest'],
    chef: ['neck'],
    barista: ['chest'],
    receptionist: ['chest'],
    porter: ['neck', 'chest'],
    postal: ['chest'],
    shop: ['chest'],
    guide: ['neck', 'chest'],
    doctor: ['neck', 'chest'],
    nurse: ['neck'],
    wintercoat: ['neck'],
    yukata: ['neck'],
    hanbok: ['neck', 'chest'],
    sari: ['chest'],
    kurta: ['neck'],
    dashiki: ['neck'],
    qipao: ['neck'],
    greekteacher: ['chest'],
    renaissancetunic: ['wrists'],
    apprentice: ['chest'],
    scholargown: ['neck', 'wrists'],
    oldgown: ['neck', 'chest'],
    ridingcoat: ['wrists'],
    housekeeper: ['neck', 'chest'],
    frockcoat: ['chest', 'wrists'],
    eveningdress: ['chest'],
    workdress: ['neck'],
    workapron: ['chest'],
    workcoat: ['chest', 'wrists'],
    oldsuit: ['chest', 'wrists'],
    olduniform: ['neck', 'chest', 'wrists'],
    labapron: ['chest', 'wrists'],
    overcoat: ['neck', 'chest', 'wrists'],
    suit1940: ['chest', 'wrists'],
    tweed: ['chest', 'wrists'],
    coat1940: ['neck', 'chest', 'wrists'],
    cookapron: ['chest'],
    kappogi: ['chest', 'wrists'],
    workjacket: ['chest'],
    showaschool: ['chest'],
    longcoat: ['chest', 'wrists'],
    borrowedcoat: ['neck', 'chest'],
    tracksuit: ['neck'],
    astronaut: ['neck', 'chest', 'wrists'],
    knight: ['neck', 'wrists'],
    wizard: ['neck'],
    explorer: ['neck'],
    superhero: ['wrists'],
    captain: ['neck', 'chest'],
});

/**
 * The costumes that leave the ankles bare (shorts, cropped trousers, a skirt or dress above the ankle
 * with low shoes). Everything else (trousers to the shoe, boots, robes to the floor, and the plain
 * clothes' trousers) covers them, and the anklets are not drawn.
 */
export const ANKLES_SHOW = Object.freeze(['summer', 'athlete', 'deckhand', 'dress', 'qipao', 'greekstudent',
    'dress1940', 'workjacket']);

/** Hats that hide the earrings ('ears') or the flower behind the ear ('flower'). */
export const HAT_HIDES = Object.freeze({
    hijab: ['ears', 'flower'], turban: ['ears', 'flower'], pagri: ['ears', 'flower'], headwrap: ['ears', 'flower'],
    scrubcap: ['ears', 'flower'], headphones: ['ears', 'flower'], firehelmet: ['ears', 'flower'], hardhat: ['flower'],
    security: ['flower'], policecap: ['flower'], pilotcap: ['flower'], beanie: ['flower'], wizard: ['flower'],
    chef: ['flower'], porter: ['flower'], graduation: ['flower'],
    linencap: ['flower'], peakedcap: ['flower'], schoolcap: ['flower'],
});

/** Hand styles that hide the bracelets (a glove's cuff covers the wrist). */
export const HAND_HIDES = Object.freeze(['glove']);

/** Hair styles that cover the ears (the earrings are not drawn under them). */
const COVERING = Object.freeze(['long', 'bob', 'afro', 'curly']);

/** Most triangles of one item. */
export const ITEM_TRIANGLES_MAX = 1700;

/** Most triangles of a whole set (every slot at its biggest item). */
export const TRIANGLES_MAX = 6000;

/**
 * The slots a look hides, and what hides each: 'costume', 'clothes' (the plain ones), 'hat', 'hair' or 'hands'.
 *
 * @param {Object} look Clean appearance.
 * @param {Function|null} coversEars hairCoversEars(style) of avatarmodel, or null for the first styles.
 * @returns {Object} {slot: what}
 */
export const hiddenBy = (look, coversEars = null) => {
    const hidden = {};
    const hide = (slot, by) => {
        hidden[slot] = hidden[slot] || by;
    };
    if (!look) {
        return hidden;
    }
    const outfit = typeof look.outfit === 'string' ? look.outfit : 'none';
    (COSTUME_HIDES[outfit] || []).forEach((slot) => hide(slot, 'costume'));
    if (ANKLES_SHOW.indexOf(outfit) < 0) {
        hide('ankles', outfit === 'none' ? 'clothes' : 'costume');
    }
    (HAT_HIDES[look.hat] || []).forEach((slot) => hide(slot, 'hat'));
    const covers = typeof coversEars === 'function' ? coversEars(look.hair) : COVERING.indexOf(look.hair) >= 0;
    if (covers) {
        hide('ears', 'hair');
    }
    if (HAND_HIDES.indexOf(look.hands) >= 0) {
        hide('wrists', 'hands');
    }
    if (hidden.neck) {
        hide('tie', hidden.neck);
    }
    return hidden;
};

/**
 * The slots a look's costume, hat, hair and hands hide.
 *
 * @param {Object} look Clean appearance.
 * @param {Function|null} coversEars hairCoversEars(style) of avatarmodel, or null for the first styles.
 * @returns {string[]}
 */
export const hiddenSlots = (look, coversEars = null) => Object.keys(hiddenBy(look, coversEars));

/** The slot each key's item is worn in (a tie's is 'tie'). */
const SLOTS = Object.freeze({neckwear: 'neck', chest: 'chest', earrings: 'ears', hairflower: 'flower', wristleft: 'wrists',
    wristright: 'wrists', ankleleft: 'ankles', ankleright: 'ankles'});

/**
 * The items a look has chosen that are not drawn, because something else it wears covers them.
 *
 * @param {Object} look Clean appearance.
 * @param {Function|null} coversEars hairCoversEars(style) of avatarmodel, or null for the first styles.
 * @returns {Object} {key: what covers it, as hiddenBy()}
 */
export const coveredItems = (look, coversEars = null) => {
    const hidden = hiddenBy(look, coversEars);
    const covered = {};
    Object.keys(SLOTS).forEach((key) => {
        const value = look ? look[key] : null;
        const slot = key === 'neckwear' && TIES.indexOf(value) >= 0 ? 'tie' : SLOTS[key];
        if (value && value !== 'none' && hidden[slot]) {
            covered[key] = hidden[slot];
        }
    });
    return covered;
};

/* ---------------------------------------------------------------------------------------------- */
/* Vectors.                                                                                        */

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * The point a + x X + y Y + z Z.
 *
 * @param {number[]} o
 * @param {number[]} X
 * @param {number[]} Y
 * @param {number[]} Z
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
const at = (o, X, Y, Z, x, y, z) => [o[0] + X[0] * x + Y[0] * y + Z[0] * z, o[1] + X[1] * x + Y[1] * y + Z[1] * z,
    o[2] + X[2] * x + Y[2] * y + Z[2] * z];

/* ---------------------------------------------------------------------------------------------- */
/* Geometry: one builder of positions, normals, vertex colours and finish texture coordinates.     */

/**
 * The finishes (columns of the finish texture): [roughness, metalness]. POLISH is the jewellery meant to be seen
 * (chunky chain, medallion, cuff, hoops): smoother and less metallic than METAL, so its own colour shows brighter in
 * rooms without an environment map and its highlights are sharp. STONE is a satin polish (the pounamu): a gloss
 * finish mirrored a bright room off its flat face and turned the deep green pale grey.
 */
const FINISHES = Object.freeze([[0.85, 0], [0.32, 0.04], [0.26, 0.62], [0.2, 0.12], [0.14, 0.38], [0.58, 0]]);
const CLOTH = 0;
const GLOSS = 1;
const METAL = 2;
const PEARL = 3;
const POLISH = 4;
const STONE = 5;

/**
 * A new geometry builder.
 *
 * @returns {Object}
 */
const builder = () => ({p: [], n: [], c: [], u: [], i: []});

/**
 * Add a vertex.
 *
 * @param {Object} b Builder.
 * @param {number[]} p Position.
 * @param {number[]} n Normal (any length).
 * @param {number[]} c Colour [r, g, b] (linear).
 * @param {number} f Finish.
 * @returns {number} Index.
 */
const vertex = (b, p, n, c, f) => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    b.p.push(p[0], p[1], p[2]);
    b.n.push(n[0] / l, n[1] / l, n[2] / l);
    b.c.push(c[0], c[1], c[2]);
    b.u.push((f + 0.5) / FINISHES.length, 0.5);
    return b.p.length / 3 - 1;
};

/**
 * A tube or a band swept along points: an ellipse w across (along tangent x up) and h up (along the
 * point's up vector) at each point.
 *
 * @param {Object} b Builder.
 * @param {number[][]} points Points.
 * @param {number[][]|Function} ups Up vector of each point, or (i) → up.
 * @param {Function} size (i) → [w, h] half sizes (m).
 * @param {Object} o {closed, seg (around), colour [r,g,b] or (i, j) → [r,g,b], finish, caps}
 */
const sweep = (b, points, ups, size, o) => {
    const n = points.length;
    const seg = o.seg || 6;
    const closed = !!o.closed;
    const rings = [];
    for (let i = 0; i < n; i++) {
        const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
        const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
        const T = norm(sub(next, prev));
        const u = typeof ups === 'function' ? ups(i) : ups[i];
        const N = norm(sub(u, mul(T, dot(u, T))));
        const B = cross(T, N);
        const [w0, h0] = size(i);
        const w = Math.max(w0, 1e-5);
        const h = Math.max(h0, 1e-5);
        const ring = [];
        for (let j = 0; j < seg; j++) {
            const th = TAU * j / seg;
            const ct = Math.cos(th);
            const st = Math.sin(th);
            const colour = typeof o.colour === 'function' ? o.colour(i, j) : o.colour;
            ring.push(vertex(b, add(points[i], add(mul(B, w * ct), mul(N, h * st))),
                add(mul(B, ct / w), mul(N, st / h)), colour, o.finish));
        }
        rings.push({ring: ring, T: T});
    }
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
        const r0 = rings[i].ring;
        const r1 = rings[(i + 1) % n].ring;
        for (let j = 0; j < seg; j++) {
            const k = (j + 1) % seg;
            b.i.push(r0[j], r1[k], r0[k], r0[j], r1[j], r1[k]);
        }
    }
    if (!closed && o.caps !== false) {
        [[0, -1], [n - 1, 1]].forEach(([i, sign]) => {
            const colour = typeof o.colour === 'function' ? o.colour(i, 0) : o.colour;
            const centre = vertex(b, points[i], mul(rings[i].T, sign), colour, o.finish);
            const ring = rings[i].ring;
            for (let j = 0; j < seg; j++) {
                if (sign < 0) {
                    b.i.push(centre, ring[j], ring[(j + 1) % seg]);
                } else {
                    b.i.push(centre, ring[(j + 1) % seg], ring[j]);
                }
            }
        });
    }
};

/**
 * An ellipsoid with axes X, Y, Z (half sizes as their lengths).
 *
 * @param {Object} b Builder.
 * @param {number[]} c Centre.
 * @param {number[]} X Axis.
 * @param {number[]} Y Axis (the poles).
 * @param {number[]} Z Axis.
 * @param {number[]} colour [r, g, b].
 * @param {number} finish Finish.
 * @param {number} ws Segments round.
 * @param {number} hs Segments from pole to pole.
 */
const ellipsoid = (b, c, X, Y, Z, colour, finish, ws = 6, hs = 4) => {
    const lx = dot(X, X) || 1;
    const ly = dot(Y, Y) || 1;
    const lz = dot(Z, Z) || 1;
    const rows = [];
    for (let k = 0; k <= hs; k++) {
        const th = PI * k / hs;
        const row = [];
        for (let j = 0; j <= ws; j++) {
            const ph = TAU * j / ws;
            const x = Math.sin(th) * Math.cos(ph);
            const y = Math.cos(th);
            const z = Math.sin(th) * Math.sin(ph);
            row.push(vertex(b, at(c, X, Y, Z, x, y, z), at([0, 0, 0], X, Y, Z, x / lx, y / ly, z / lz), colour, finish));
        }
        rows.push(row);
    }
    // Counter-clockwise seen from outside, whichever way the axes turn.
    const right = dot(cross(X, Y), Z) >= 0;
    const tri = (p, q, r) => (right ? b.i.push(p, q, r) : b.i.push(p, r, q));
    for (let k = 0; k < hs; k++) {
        for (let j = 0; j < ws; j++) {
            const a = rows[k][j];
            const d = rows[k][j + 1];
            const e = rows[k + 1][j];
            const f = rows[k + 1][j + 1];
            if (k > 0) {
                tri(a, d, f);
            }
            if (k < hs - 1) {
                tri(a, f, e);
            }
        }
    }
};

/**
 * A sphere.
 *
 * @param {Object} b Builder.
 * @param {number[]} c
 * @param {number} r
 * @param {string} colour Colour (#rrggbb).
 * @param {number} finish Finish (FINISHES index).
 * @param {number} ws
 * @param {number} hs
 */
const sphere = (b, c, r, colour, finish, ws = 6, hs = 4) =>
    ellipsoid(b, c, [r, 0, 0], [0, r, 0], [0, 0, r], colour, finish, ws, hs);

/**
 * A flat shape extruded: a polygon (in X, Y, star-shaped round its first point's centre) of thickness t
 * along N (the front face at +t/2).
 *
 * @param {Object} b Builder.
 * @param {number[]} c Centre.
 * @param {number[][]} poly [[x, y], ...] round the centre.
 * @param {number[]} X Unit axis.
 * @param {number[]} Y Unit axis.
 * @param {number[]} N Unit normal (front).
 * @param {number} t Thickness.
 * @param {number[]} front Colour of the front.
 * @param {number[]} side Colour of the sides and back.
 * @param {number} finish Finish.
 */
const prism = (b, c, poly, X, Y, N, t, front, side, finish) => {
    const m = poly.length;
    // Counter-clockwise seen from outside, whichever way the axes turn.
    const hand = dot(cross(X, Y), N) >= 0 ? 1 : -1;
    const tri = (flip, p, q, r) => (flip > 0 ? b.i.push(p, q, r) : b.i.push(p, r, q));
    [[1, front], [-1, side]].forEach(([sign, colour]) => {
        const centre = vertex(b, at(c, X, Y, N, 0, 0, sign * t / 2), mul(N, sign), colour, finish);
        const ring = poly.map(([x, y]) => vertex(b, at(c, X, Y, N, x, y, sign * t / 2), mul(N, sign), colour, finish));
        for (let j = 0; j < m; j++) {
            tri(sign * hand, centre, ring[j], ring[(j + 1) % m]);
        }
    });
    for (let j = 0; j < m; j++) {
        const [x0, y0] = poly[j];
        const [x1, y1] = poly[(j + 1) % m];
        const out = mul(add(mul(X, y1 - y0), mul(Y, x0 - x1)), hand);
        const q = [[x0, y0, 1], [x1, y1, 1], [x1, y1, -1], [x0, y0, -1]].map(([x, y, s]) =>
            vertex(b, at(c, X, Y, N, x, y, s * t / 2), out, side, finish));
        tri(-hand, q[0], q[1], q[2]);
        tri(-hand, q[0], q[2], q[3]);
    }
};

/**
 * A polygon of a circle (or an ellipse): count points.
 *
 * @param {*} count
 * @param {*} rx
 * @param {*} ry
 */
const circle = (count, rx, ry = rx) => Array.from({length: count}, (_, k) =>
    [rx * Math.cos(TAU * k / count), ry * Math.sin(TAU * k / count)]);

/**
 * A five-pointed star.
 *
 * @param {number} r
 * @param {*} inner
 */
const star = (r, inner = 0.45) => Array.from({length: 10}, (_, k) => {
    const a = PI / 2 + PI * k / 5;
    const rr = k % 2 ? r * inner : r;
    return [rr * Math.cos(a), rr * Math.sin(a)];
});

/**
 * A box with half extents along X, Y, Z (unit axes).
 *
 * @param {Object} b Builder.
 * @param {number[]} c
 * @param {number[]} X
 * @param {number[]} Y
 * @param {number[]} Z
 * @param {*} hx
 * @param {*} hy
 * @param {*} hz
 * @param {string} colour Colour (#rrggbb).
 * @param {number} finish Finish (FINISHES index).
 */
const box = (b, c, X, Y, Z, hx, hy, hz, colour, finish) =>
    prism(b, c, [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]], X, Y, Z, hz * 2, colour, colour, finish);

/**
 * A closed ring round an axis: radius r at height y of a frame (X, Y, Z round o), a tube w (along
 * the axis) by h (out from it).
 *
 * @param {Object} b Builder.
 * @param {number} r Radius of the ring's centre line.
 * @param {number} y Height.
 * @param {number} w Half size along the axis.
 * @param {number} h Half size out from it.
 * @param {number} count Points round.
 * @param {Object} o {seg, colour, finish, drop: (angle) → y offset}
 */
const ring = (b, r, y, w, h, count, o) => {
    const points = [];
    const ups = [];
    for (let k = 0; k < count; k++) {
        const a = TAU * k / count;
        points.push([r * Math.cos(a), y + (o.drop ? o.drop(a) : 0), r * Math.sin(a)]);
        ups.push([Math.cos(a), 0, Math.sin(a)]);
    }
    sweep(b, points, ups, (i) => (o.size ? o.size(i) : [w, h]), Object.assign({closed: true}, o));
};

/**
 * A chain of links along points: the links' flat sides turn a quarter turn link by link.
 *
 * @param {number} big Half size across a link (m).
 * @param {number} small Half thickness of a link (m).
 * @returns {Function} size(i)
 */
const links = (big, small) => (i) => (i % 2 ? [small, big] : [big, small]);

/**
 * Even points along a path (by length).
 *
 * @param {number[][]} dense Points (dense).
 * @param {number} count How many.
 * @param {boolean} closed A loop.
 * @returns {number[]} Fractional indices into dense.
 */
const evenly = (dense, count, closed) => {
    const lengths = [0];
    const n = dense.length;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
        lengths.push(lengths[i] + Math.hypot(...sub(dense[(i + 1) % n], dense[i])));
    }
    const total = lengths[lengths.length - 1];
    const out = [];
    let k = 0;
    for (let j = 0; j < count; j++) {
        const want = total * j / (closed ? count : count - 1);
        while (k < lengths.length - 2 && lengths[k + 1] < want) {
            k++;
        }
        const span = lengths[k + 1] - lengths[k] || 1;
        out.push(k + Math.min(1, Math.max(0, (want - lengths[k]) / span)));
    }
    return {at: out, total: total};
};

/**
 * Make a three.js geometry of a builder.
 *
 * @param {*} THREE
 * @param {Object} b Builder.
 * @param {*} dynamic
 */
const toGeometry = (THREE, b, dynamic = false) => {
    const g = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(b.p, 3);
    const normal = new THREE.Float32BufferAttribute(b.n, 3);
    if (dynamic && THREE.DynamicDrawUsage !== undefined) {
        position.setUsage(THREE.DynamicDrawUsage);
        normal.setUsage(THREE.DynamicDrawUsage);
    }
    g.setAttribute('position', position);
    g.setAttribute('normal', normal);
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
    g.setIndex(b.i);
    if (!dynamic) {
        g.computeBoundingSphere();
    }
    return g;
};

/* ---------------------------------------------------------------------------------------------- */
/* The torso's surface (its lathe outline from kit.torsoRadius) and the neck.                      */

/** The torso is a little flatter front to back than side to side (avatarbody TORSO_DEPTH). */
const DEPTH = 0.82;

/** Radius of the neck tube on the capsule body (m; avatarbody NECK.radius), times neckThickness. */
const NECK_RADIUS = 0.056;

/** The least thickness of the neck (avatarbody NECK.thinnest; neckThickness() is limbThickness() but never less). */
const NECK_THINNEST = 0.92;

/** Radius of the forearm's cuff (m; avatarbody ARM.cuffradius), times limbThickness. */
const CUFF_RADIUS = 0.031;

/** Radius of the shin a little above the ankle (m; avatarbody LEG.shinradius times its calf outline at 0.9). */
const SHIN_LOW = 0.0418;

/** How far up the forearm from the wrist joint a bracelet's middle sits (m). */
const WRIST_BACK = 0.021;

/** How far up the shin from the ankle joint an anklet sits (m): above a low shoe's collar. */
const ANKLE_UP = 0.036;

/**
 * How thick the limbs are on a body shape (avatarbody limbThickness).
 *
 * @param {number} radius The body's radius (m).
 * @returns {number}
 */
const limbThickness = (radius) => Math.min(1.3, Math.max(0.8, Math.pow((Number(radius) || 0.18) / 0.18, 0.9)));

/**
 * The torso's outline as arc length from the top down: at(s) → {r, y, nr, ny}.
 *
 * @param {Object} kit The kit (torsoRadius(y)).
 * @param {Object} body {radius, length}.
 * @returns {Object} {half, at(s), sAtR(r), sAtY(y)}
 */
const outline = (kit, body) => {
    const half = body.length / 2 + body.radius;
    const count = 240;
    const ys = [];
    const rs = [];
    const ss = [0];
    for (let k = 0; k <= count; k++) {
        const y = half - k * 1.3 * half / count;
        ys.push(y);
        rs.push(k === 0 ? 0 : Math.max(0, kit.torsoRadius(y)));
    }
    for (let k = 1; k <= count; k++) {
        ss.push(ss[k - 1] + Math.hypot(rs[k] - rs[k - 1], ys[k] - ys[k - 1]));
    }
    const find = (list, value, rising) => {
        for (let k = 1; k <= count; k++) {
            if (rising ? list[k] >= value : list[k] <= value) {
                const span = list[k] - list[k - 1] || 1;
                return ss[k - 1] + (ss[k] - ss[k - 1]) * Math.min(1, Math.max(0, (value - list[k - 1]) / span));
            }
        }
        return ss[count];
    };
    return {
        half: half,
        at(s) {
            let k = 1;
            while (k < count && ss[k] < s) {
                k++;
            }
            const f = Math.min(1, Math.max(0, (s - ss[k - 1]) / (ss[k] - ss[k - 1] || 1)));
            const dr = rs[k] - rs[k - 1];
            const dy = ys[k] - ys[k - 1];
            const l = Math.hypot(dr, dy) || 1;
            return {r: rs[k - 1] + dr * f, y: ys[k - 1] + dy * f, nr: -dy / l, ny: dr / l};
        },
        sAtR: (r) => find(rs, r, true),
        sAtY: (y) => find(ys, y, false),
    };
};

/**
 * A point on (or off) the torso's surface at an azimuth (0 the front, -Z; positive towards +X, the
 * avatar's right) and an arc length down from the top, with the surface's normal there.
 *
 * @param {Object} P outline().
 * @param {number} a Azimuth.
 * @param {number} s Arc length (m).
 * @param {number} off Distance out from the surface (m).
 * @returns {Object} {p, n}
 */
const surface = (P, a, s, off) => {
    const {r, y, nr, ny} = P.at(s);
    const sa = Math.sin(a);
    const ca = Math.cos(a);
    return {
        p: [(r + off * nr) * sa, y + off * ny, -(r * DEPTH + off * nr) * ca],
        n: norm([nr * sa, ny, -nr * ca / DEPTH]),
    };
};

/**
 * The frame of a point on the torso (right-handed): Z out of the surface, Y up along it, X across
 * (to the avatar's left at the front).
 *
 * @param {Object} P outline().
 * @param {number} a Azimuth.
 * @param {number} s Arc length.
 * @param {number} off Distance out (m).
 * @returns {Object} {o, X, Y, Z}
 */
const surfaceFrame = (P, a, s, off) => {
    const here = surface(P, a, s, off);
    const Z = here.n;
    let Y = sub([0, 1, 0], mul(Z, Z[1]));
    if (Math.hypot(Y[0], Y[1], Y[2]) < 1e-3) {
        Y = [-Math.sin(a), 0, Math.cos(a)];
    }
    Y = norm(Y);
    return {o: here.p, X: cross(Y, Z), Y: Y, Z: Z};
};

/* ---------------------------------------------------------------------------------------------- */
/* Colours.                                                                                        */

/**
 * The palette of one look: linear [r, g, b] of '#rrggbb' and the look's fabric and metal.
 *
 * @param {Object} kit The kit.
 * @param {Object} look Clean appearance.
 * @param {string} accent '#rrggbb'
 * @returns {Object}
 */
const palette = (kit, look, accent) => {
    const THREE = kit.THREE;
    const rgb = (hex) => {
        const c = new THREE.Color(hex);
        return [c.r, c.g, c.b];
    };
    const mix = (a, b, t) => (typeof kit.mixHex === 'function' ? kit.mixHex(a, b, t) : a);
    const colours = kit.colours || {};
    const own = typeof kit.colourHex === 'function' ? kit.colourHex(colours, look.fabric) : colours[look.fabric];
    const fabric = own || accent || '#757575';
    const metal = METALS[look.metal] || METALS.gold;
    return {
        rgb: rgb,
        mix: (a, b, t) => rgb(mix(a, b, t)),
        fabrichex: fabric,
        fabric: rgb(fabric),
        fabricdark: rgb(mix(fabric, '#000000', 0.32)),
        fabriclight: rgb(mix(fabric, '#ffffff', 0.45)),
        metalhex: metal,
        metal: rgb(metal),
        metaldark: rgb(mix(metal, '#000000', 0.3)),
        white: rgb('#f3f1ec'),
        pearl: rgb('#f2ece0'),
        leather: rgb('#3b2a1f'),
        black: rgb('#1c1d21'),
    };
};

/* ---------------------------------------------------------------------------------------------- */
/* Neckwear (in the torso's frame, but for the choker, which follows the neck).                     */

/**
 * The context of one torso: its outline, the neck's base and the loop of a necklace.
 *
 * @param {Object} kit The kit.
 * @param {Object} body {radius, length}.
 * @returns {Object}
 */
const torsoContext = (kit, body) => {
    const P = outline(kit, body);
    const thick = limbThickness(body.radius);
    const neck = NECK_RADIUS * Math.max(NECK_THINNEST, thick);
    const T = {P: P, thick: thick, neck: neck, s0: P.sAtR(neck * 1.06)};
    /**
     * The drop from the neck's base down the front to a height (in half body heights).
     *
     * @param {number} t
     */
    T.to = (t) => Math.max(0.02, P.sAtY(t * P.half) - T.s0);
    /**
     * Points of a loop round the neck lying on the torso: at the neck's base behind, falling by drop
     * (m along the surface) to the front; sharp (> 1: a V) or round (< 1: a U).
     *
     * @param {number} drop Drop at the front (m).
     * @param {number} sharp Shape.
     * @param {number} off Out from the surface (m).
     * @param {number} count Points.
     * @param {number} base Arc length of the back (m, default the neck's base).
     * @returns {Object} {points, ups, total}
     */
    T.loop = (drop, sharp, off, count, base = T.s0) => {
        const dense = [];
        const denseups = [];
        const m = 240;
        for (let k = 0; k < m; k++) {
            const a = TAU * k / m;
            const here = surface(P, a, base + drop * Math.pow((1 + Math.cos(a)) / 2, sharp), off);
            dense.push(here.p);
            denseups.push(here.n);
        }
        const even = evenly(dense, count, true);
        const pick = (list, f) => {
            const k = Math.floor(f);
            const t = f - k;
            const a = list[k % m];
            const c = list[(k + 1) % m];
            return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
        };
        return {points: even.at.map((f) => pick(dense, f)), ups: even.at.map((f) => pick(denseups, f)), total: even.total,
            front: surfaceFrame(P, 0, base + drop, off)};
    };
    return T;
};

/**
 * A chain round the neck: thin and round, or chunky links.
 *
 * @param {Object} b Builder.
 * @param {Object} T torsoContext().
 * @param {Object} C palette().
 * @param {number} drop Drop at the front.
 * @param {number} sharp Shape.
 * @param {boolean} chunky Chunky links.
 * @returns {Object} The loop's front frame.
 */
const neckChain = (b, T, C, drop, sharp, chunky) => {
    const big = chunky ? 0.0085 : 0.0022;
    const small = chunky ? 0.0042 : 0.0022;
    const loop = T.loop(drop, sharp, big + 0.002, chunky ? 84 : 80);
    sweep(b, loop.points, loop.ups, chunky ? links(big, small) : () => [big, small], {closed: true, seg: chunky ? 6 : 4,
        colour: chunky ? (i) => (i % 2 ? C.metal : C.mix(C.metalhex, '#ffffff', 0.2)) : C.metal, finish: chunky ? POLISH : METAL});
    return loop.front;
};

/**
 * A flat ribbon round the neck (a medal's ribbon, a lanyard's strap, a bolo's cord when round).
 *
 * @param {Object} b Builder.
 * @param {Object} T torsoContext().
 * @param {number} drop Drop.
 * @param {number} sharp Shape.
 * @param {number} w Half width.
 * @param {number} h Half thickness.
 * @param {number[]|Function} colour Colour.
 * @param {number} finish Finish.
 * @returns {Object} The loop's front frame.
 */
const neckRibbon = (b, T, drop, sharp, w, h, colour, finish = CLOTH) => {
    const loop = T.loop(drop, sharp, h + 0.0025, 64);
    // Flat on the body: the band's width lies along the surface (across the tangent), its thickness out.
    sweep(b, loop.points, loop.ups, () => [w, h], {closed: true, seg: 6, colour: colour, finish: finish});
    return loop.front;
};

/**
 * The colour of a scarf end's ring i: a light fringe at the tip, a dark stripe on every third ring.
 *
 * @param {number} i Ring, 0 at the knot.
 * @param {Object} C palette().
 * @return {Object} Colour.
 */
const stripeColour = (i, C) => {
    if (i >= 8) {
        return C.fabriclight;
    }
    return i % 3 === 0 ? C.fabricdark : C.fabric;
};

/** Neckwear hanging on a chain or cord from one hinge: a pendant, a pounamu toki or a bone drop. */
const PENDANTS = Object.freeze(['pendant', 'pounamu', 'bone']);

/**
 * A pendant on a chain, or a plain pendant on a dark cord: a pounamu (New Zealand greenstone) toki, the blade of an
 * adze, or a plain bone drop. Plain forms only: no figure, no carved pattern.
 *
 * @param {Object} b Builder of the torso mesh.
 * @param {string} style One of PENDANTS.
 * @param {Object} T torsoContext().
 * @param {Object} C palette().
 * @param {Function} swing (hinge frame, build(b)) adds a part that swings from a hinge.
 */
const buildPendant = (b, style, T, C, swing) => {
    if (style === 'pendant') {
        const F = neckChain(b, T, C, T.to(0.72), 2.8, false);
        swing(F, 0, (m, X, Y, Z) => {
            const c = at([0, 0, 0], X, Y, Z, 0, -0.018, 0.004);
            ellipsoid(m, at([0, 0, 0], X, Y, Z, 0, -0.004, 0.002), mul(X, 0.0026), mul(Y, 0.004), mul(Z, 0.0026),
                C.metal, METAL, 5, 4);
            prism(m, c, [[0, 0.013], [0.009, 0.0045], [0.011, -0.0045], [0.006, -0.012], [0, -0.016], [-0.006, -0.012],
                [-0.011, -0.0045], [-0.009, 0.0045]], X, Y, Z, 0.005, C.metal, C.metaldark, METAL);
            ellipsoid(m, at(c, X, Y, Z, 0, -0.0015, 0.003), mul(X, 0.0065), mul(Y, 0.008), mul(Z, 0.0025), C.fabric, GLOSS, 8, 5);
        });
        return;
    }
    const F = neckRibbon(b, T, T.to(0.7), 2.6, 0.0016, 0.0016, C.leather, CLOTH);
    const stone = style === 'pounamu';
    swing(F, 0, (m, X, Y, Z) => {
        // The cord's loop through the top of the pendant.
        sweep(m, circle(10, 0.0045, 0.0042).map(([y, z]) => at([0, 0, 0], X, Y, Z, 0, -0.005 + y, 0.003 + z)),
            () => X, () => [0.0015, 0.0015], {closed: true, seg: 4, colour: C.leather, finish: CLOTH});
        if (stone) {
            // The toki: 5 cm long, narrow at the top and widening to a gently curved blade edge; deep green
            // with a lighter heart that reads as light inside the stone.
            const c = at([0, 0, 0], X, Y, Z, 0, -0.035, 0.004);
            const blade = [[0, 0.026], [0.0068, 0.025], [0.0085, 0.012], [0.0105, -0.008], [0.0122, -0.02],
                [0.0085, -0.025], [0, -0.0262], [-0.0085, -0.025], [-0.0122, -0.02], [-0.0105, -0.008],
                [-0.0085, 0.012], [-0.0068, 0.025]];
            prism(m, c, blade, X, Y, Z, 0.0065, C.rgb('#17633d'), C.rgb('#0d3d24'), STONE);
            prism(m, at(c, X, Y, Z, 0, -0.003, 0.0034), blade.map(([x, y]) => [x * 0.62, y * 0.7]), X, Y, Z, 0.0006,
                C.rgb('#2c8a55'), C.rgb('#17633d'), STONE);
        } else {
            // A smooth drop of bone, 4.4 cm long, cream with warmer sides.
            const length = 0.044;
            const drop = Array.from({length: 18}, (_, k) => {
                const a = TAU * k / 18;
                return [0.0105 * Math.sin(a) * (0.35 + 0.65 * Math.sin(a / 2)), length / 2 - length * (1 - Math.cos(a)) / 2];
            });
            const c = at([0, 0, 0], X, Y, Z, 0, -0.009 - length / 2, 0.004);
            prism(m, c, drop, X, Y, Z, 0.0055, C.rgb('#efe6cf'), C.rgb('#d2c3a0'), PEARL);
            ellipsoid(m, at(c, X, Y, Z, 0, -0.005, 0.0026), mul(X, 0.0068), mul(Y, 0.013), mul(Z, 0.0016),
                C.rgb('#f6efdc'), PEARL, 8, 5);
        }
    });
};

/**
 * Where a bow tie sits at the front of the neck: standing nearly upright, not lying back on the slope of the shoulders
 * (from the front it was seen edge on, a thin bar).
 *
 * @param {Object} P The torso's outline.
 * @param {number} s Arc length from the neck.
 * @param {number} off Out from the surface (m).
 * @returns {Object} {o, X, Y, Z}
 */
const bowFrame = (P, s, off) => {
    const F = surfaceFrame(P, 0, s, off);
    const Z = norm(add(mul(F.Z, 0.25), [0, 0, -0.75]));
    const Y = norm(sub(F.Y, mul(Z, dot(F.Y, Z))));
    return {o: F.o, X: F.X, Y: Y, Z: Z};
};

/**
 * A bow tie, a necktie or a bolo, in the torso's frame.
 *
 * @param {Object} b Builder of the torso mesh.
 * @param {string} style One of TIES.
 * @param {Object} T torsoContext().
 * @param {Object} C palette().
 * @param {Object} fit How it is worn: {lift, low, collar} (COSTUME_TIES).
 */
const buildTie = (b, style, T, C, fit) => {
    const P = T.P;
    const s0 = T.s0;
    if (style === 'bowtie') {
        const F = bowFrame(P, fit.collar ? P.sAtY(0.915 * P.half) : s0 + 0.024, 0.013 + fit.lift);
        [-1, 1].forEach((side) => {
            const points = [];
            for (let k = 0; k <= 8; k++) {
                points.push(at(F.o, F.X, F.Y, F.Z, side * (0.006 + 0.05 * k / 8), 0, -0.003 * k / 8));
            }
            sweep(b, points, () => F.Z, (i) => {
                const u = i / 8;
                const round = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.8) / 0.2), 2)));
                return [(0.009 + 0.019 * Math.min(1, u / 0.7)) * Math.max(0.25, round), 0.006 - 0.002 * u];
            }, {seg: 8, colour: (i) => (i < 2 ? C.fabricdark : C.fabric), finish: CLOTH});
        });
        ellipsoid(b, at(F.o, F.X, F.Y, F.Z, 0, 0, 0.003), mul(F.X, 0.011), mul(F.Y, 0.013), mul(F.Z, 0.009),
            C.fabricdark, CLOTH, 8, 5);
    } else if (style === 'necktie') {
        // With a shirt's collar the knot sits between its points; the blade is slimmer and of one colour there.
        const knot = fit.collar ? P.sAtY(0.925 * P.half) : s0 + 0.013;
        const K = surfaceFrame(P, 0, knot, 0.011 + fit.lift);
        ellipsoid(b, K.o, mul(K.X, 0.012), mul(K.Y, 0.013), mul(K.Z, 0.008), C.fabricdark, CLOTH, 8, 5);
        const points = [];
        const ups = [];
        const steps = 14;
        const length = P.sAtY(fit.low * P.half) - knot - 0.017;
        for (let k = 0; k <= steps; k++) {
            const here = surface(P, 0, knot + 0.011 + length * k / steps, 0.009 + fit.lift);
            points.push(here.p);
            ups.push(here.n);
        }
        sweep(b, points, ups, (i) => {
            const u = i / steps;
            const w = 0.011 + (fit.collar ? 0.012 : 0.021) * Math.min(1, u / 0.88);
            return [u > 0.93 ? w * (1 - (u - 0.93) / 0.07) * 0.9 + 0.001 : w, 0.003];
        }, {seg: 6, colour: (i, j) => (!fit.collar && (i + Math.round(j / 2)) % 4 === 0 ? C.fabriclight : C.fabric),
            finish: CLOTH});
    } else {
        const drop = T.to(0.76);
        if (fit.collar) {
            // The cord comes out from under the collar's points and meets at the slide.
            [-1, 1].forEach((side) => {
                const points = [];
                const ups = [];
                const from = P.sAtY(0.89 * P.half);
                for (let k = 0; k <= 6; k++) {
                    const here = surface(P, side * (0.3 - 0.27 * k / 6), from + (s0 + drop - from) * k / 6,
                        0.004 + (0.004 + fit.lift) * Math.min(1, k / 3));
                    points.push(here.p);
                    ups.push(here.n);
                }
                sweep(b, points, ups, () => [0.0022, 0.0022], {seg: 6, colour: C.leather, finish: CLOTH});
            });
        } else {
            neckRibbon(b, T, drop, 3, 0.0019, 0.0019, C.leather, CLOTH);
        }
        const S = surfaceFrame(P, 0, s0 + drop + 0.004, 0.009 + fit.lift);
        prism(b, S.o, circle(14, 0.019, 0.023), S.X, S.Y, S.Z, 0.006, C.metal, C.metaldark, METAL);
        prism(b, at(S.o, S.X, S.Y, S.Z, 0, 0, 0.0035), circle(10, 0.011, 0.014), S.X, S.Y, S.Z, 0.002,
            C.rgb('#3aa7a0'), C.rgb('#2b7c76'), GLOSS);
        [-1, 1].forEach((side) => {
            const points = [];
            const ups = [];
            for (let k = 0; k <= 6; k++) {
                const here = surface(P, side * 0.035, s0 + drop + 0.02 + 0.12 * k / 6, 0.006 + fit.lift);
                points.push(here.p);
                ups.push(here.n);
            }
            sweep(b, points, ups, () => [0.0019, 0.0019], {seg: 4, colour: C.leather, finish: CLOTH});
            const tip = surfaceFrame(P, side * 0.035, s0 + drop + 0.15, 0.006 + fit.lift);
            ellipsoid(b, tip.o, mul(tip.X, 0.003), mul(tip.Y, 0.009), mul(tip.Z, 0.003), C.metal, METAL, 5, 4);
        });
    }
};

/**
 * The still neckwear (in the torso's frame), and the parts that swing, as builders of their own.
 *
 * @param {Object} b Builder of the torso mesh.
 * @param {string} style Neckwear.
 * @param {Object} T torsoContext().
 * @param {Object} C palette().
 * @param {Function} swing (hinge frame, build(b)) adds a part that swings from a hinge.
 * @param {Object} fit How a tie is worn: {lift, low, collar} (COSTUME_TIES).
 */
// One plain branch per item reads better than a table of small builders.
const buildNeck = (b, style, T, C, swing, fit) => {
    const P = T.P;
    const s0 = T.s0;
    if (TIES.indexOf(style) >= 0) {
        buildTie(b, style, T, C, fit);
    } else if (style === 'scarf' || style === 'bandana') {
        const scarf = style === 'scarf';
        const roll = scarf ? 0.017 : 0.009;
        const loop = T.loop(scarf ? 0.024 : 0.016, 1, roll + 0.002, 32, s0 + 0.004);
        sweep(b, loop.points, loop.ups, () => [roll, roll * 0.85], {closed: true, seg: 8,
            colour: (i) => (scarf && i % 6 < 2 ? C.fabriclight : C.fabric), finish: CLOTH});
        if (scarf) {
            // Two ends hanging down the front, a little to the left, the top one over the other.
            [[-0.32, T.to(0.3), 0.012], [-0.14, T.to(0.42), 0.02]].forEach(([a, length, off]) => {
                const points = [];
                const ups = [];
                for (let k = 0; k <= 10; k++) {
                    const here = surface(P, a, s0 + 0.03 + length * k / 10, off);
                    points.push(here.p);
                    ups.push(here.n);
                }
                sweep(b, points, ups, (i) => [0.026 + 0.005 * i / 10, 0.0045], {seg: 6,
                    colour: (i) => stripeColour(i, C), finish: CLOTH});
            });
        } else {
            // The neckerchief's point down the front.
            const points = [];
            const ups = [];
            const length = T.to(0.7);
            for (let k = 0; k <= 8; k++) {
                const here = surface(P, 0, s0 + 0.012 + length * k / 8, 0.009);
                points.push(here.p);
                ups.push(here.n);
            }
            sweep(b, points, ups, (i) => [0.075 * (1 - i / 8) + 0.002, 0.0035], {seg: 6,
                colour: (i, j) => ((i + j) % 3 === 0 ? C.fabriclight : C.fabric), finish: CLOTH});
        }
    } else if (style === 'chain') {
        neckChain(b, T, C, T.to(0.72), 2.2, false);
    } else if (style === 'chunky' || style === 'medallion') {
        const F = neckChain(b, T, C, T.to(style === 'medallion' ? 0.7 : 0.74), 2, true);
        if (style === 'medallion') {
            swing(F, 0.0, (m, X, Y, Z) => {
                // A big disc (8 cm across) with a raised rim and a star, on a bail.
                const c = at([0, 0, 0], X, Y, Z, 0, -0.048, 0.005);
                ellipsoid(m, at([0, 0, 0], X, Y, Z, 0, -0.005, 0.003), mul(X, 0.0045), mul(Y, 0.0075), mul(Z, 0.0045), C.metal,
                    POLISH, 6, 4);
                prism(m, c, circle(20, 0.04), X, Y, Z, 0.007, C.metal, C.metaldark, POLISH);
                sweep(m, circle(20, 0.037).map(([x, y]) => at(c, X, Y, Z, x, y, 0.004)), () => Z, () => [0.003, 0.0026],
                    {closed: true, seg: 4, colour: C.mix(C.metalhex, '#ffffff', 0.3), finish: POLISH});
                prism(m, at(c, X, Y, Z, 0, 0, 0.0042), star(0.024), X, Y, Z, 0.004, C.mix(C.metalhex, '#ffffff', 0.25),
                    C.metaldark, POLISH);
            });
        }
    } else if (PENDANTS.indexOf(style) >= 0) {
        buildPendant(b, style, T, C, swing);
    } else if (style === 'pearls') {
        const r = 0.0075;
        const drop = T.to(0.78);
        const probe = T.loop(drop, 1.8, r + 0.0015, 60);
        const count = Math.round(probe.total / (r * 2.05));
        const loop = T.loop(drop, 1.8, r + 0.0015, count);
        loop.points.forEach((p) => sphere(b, p, r, C.pearl, PEARL, 5, 4));
    } else if (style === 'medal') {
        const F = neckRibbon(b, T, T.to(0.6), 1.7, 0.008, 0.0012, (i, j) => (j === 0 || j === 3 ? C.white : C.fabric));
        swing(F, 0, (m, X, Y, Z) => {
            box(m, at([0, 0, 0], X, Y, Z, 0, -0.006, 0.0015), X, Y, Z, 0.008, 0.007, 0.0012, C.fabric, CLOTH);
            const c = at([0, 0, 0], X, Y, Z, 0, -0.036, 0.003);
            prism(m, c, circle(16, 0.026), X, Y, Z, 0.004, C.metal, C.metaldark, METAL);
            prism(m, at(c, X, Y, Z, 0, 0, 0.0025), star(0.017), X, Y, Z, 0.002, C.mix(C.metalhex, '#ffffff', 0.25),
                C.metaldark, METAL);
        });
    } else if (style === 'lanyard') {
        const F = neckRibbon(b, T, T.to(0.62), 1.5, 0.0065, 0.001, (i, j) => (j === 0 || j === 3 ? C.fabriclight : C.fabric));
        swing(F, 0, (m, X, Y, Z) => {
            box(m, at([0, 0, 0], X, Y, Z, 0, -0.008, 0.002), X, Y, Z, 0.004, 0.008, 0.002, C.metal, METAL);
            const c = at([0, 0, 0], X, Y, Z, 0, -0.06, 0.003);
            box(m, c, X, Y, Z, 0.03, 0.043, 0.001, C.white, GLOSS);
            box(m, at(c, X, Y, Z, 0, 0.031, 0.0012), X, Y, Z, 0.03, 0.012, 0.0004, C.fabric, GLOSS);
            box(m, at(c, X, Y, Z, -0.014, -0.004, 0.0012), X, Y, Z, 0.01, 0.013, 0.0004, C.rgb('#9aa3ad'), GLOSS);
            box(m, at(c, X, Y, Z, 0.01, 0.0, 0.0012), X, Y, Z, 0.014, 0.002, 0.0004, C.rgb('#5a6068'), GLOSS);
            box(m, at(c, X, Y, Z, 0.01, -0.008, 0.0012), X, Y, Z, 0.012, 0.002, 0.0004, C.rgb('#5a6068'), GLOSS);
        });
    }
};

/**
 * The choker in the neck's frame (Y up the neck, origin at its middle height, Z behind).
 *
 * @param {Object} m Builder.
 * @param {number} radius The neck's radius.
 * @param {Object} C palette().
 */
const buildChoker = (m, radius, C) => {
    const r = radius + 0.0024;
    ring(m, r, 0, 0.006, 0.0022, 36, {seg: 6, colour: C.fabric, finish: CLOTH});
    // A small charm in front (-Z).
    ellipsoid(m, [0, -0.002, -(r + 0.003)], [0.0025, 0, 0], [0, 0.0025, 0], [0, 0, 0.0015], C.metal, METAL, 5, 4);
    prism(m, [0, -0.009, -(r + 0.0035)], [[0, 0.004], [0.0045, -0.001], [0, -0.006], [-0.0045, -0.001]], [1, 0, 0],
        [0, 1, 0], [0, 0, -1], 0.002, C.metal, C.metaldark, METAL);
};

/* ---------------------------------------------------------------------------------------------- */
/* Chest pins (the avatar's left of the chest).                                                    */

/**
 * A pin or flower on the chest, in the torso's frame.
 *
 * @param {Object} b Builder.
 * @param {string} style Chest item.
 * @param {Object} T torsoContext().
 * @param {Object} C palette().
 */
const buildChest = (b, style, T, C) => {
    const P = T.P;
    const F = surfaceFrame(P, -0.6, P.sAtY(P.half * 0.5), 0.007);
    const {o, X, Y, Z} = F;
    if (style === 'brooch') {
        prism(b, o, circle(16, 0.018, 0.022), X, Y, Z, 0.005, C.metal, C.metaldark, METAL);
        ellipsoid(b, at(o, X, Y, Z, 0, 0, 0.0035), mul(X, 0.0105), mul(Y, 0.013), mul(Z, 0.005), C.fabric, GLOSS, 8, 5);
        circle(8, 0.016, 0.02).forEach(([x, y]) => sphere(b, at(o, X, Y, Z, x, y, 0.003), 0.0025,
            C.mix(C.metalhex, '#ffffff', 0.3), METAL, 4, 3));
    } else if (style === 'pin') {
        prism(b, o, circle(18, 0.022), X, Y, Z, 0.005, C.fabric, C.fabricdark, GLOSS);
        prism(b, at(o, X, Y, Z, 0, 0, 0.0028), circle(16, 0.0145), X, Y, Z, 0.0006, C.white, C.white, GLOSS);
        prism(b, at(o, X, Y, Z, 0, 0, 0.0033), star(0.0105), X, Y, Z, 0.0006, C.fabric, C.fabric, GLOSS);
    } else if (style === 'star') {
        prism(b, o, star(0.03, 0.48), X, Y, Z, 0.005, C.metal, C.metaldark, METAL);
        star(0.03, 0.48).filter((_, k) => k % 2 === 0).forEach(([x, y]) => sphere(b, at(o, X, Y, Z, x * 1.02, y * 1.02, 0),
            0.0034, C.metal, METAL, 5, 4));
        prism(b, at(o, X, Y, Z, 0, 0, 0.003), circle(12, 0.008), X, Y, Z, 0.0015, C.mix(C.metalhex, '#ffffff', 0.25),
            C.metaldark, METAL);
    } else if (style === 'badge') {
        box(b, o, X, Y, Z, 0.044, 0.017, 0.0015, C.white, GLOSS);
        box(b, at(o, X, Y, Z, 0, 0.011, 0.0016), X, Y, Z, 0.044, 0.006, 0.0003, C.fabric, GLOSS);
        box(b, at(o, X, Y, Z, -0.005, -0.004, 0.0016), X, Y, Z, 0.028, 0.003, 0.0003, C.rgb('#3d4248'), GLOSS);
    } else if (style === 'flower') {
        flower(b, o, X, Y, Z, 'button', C, 1.45);
        // A leaf below it.
        ellipsoid(b, at(o, X, Y, Z, 0.008, -0.022, -0.001), mul(norm(add(X, mul(Y, -1.6))), 0.006),
            mul(norm(add(Y, mul(X, 0.6))), 0.015), mul(Z, 0.0015), C.rgb('#3f8a3c'), CLOTH, 6, 4);
    }
};

/**
 * A flower facing Z.
 *
 * @param {Object} b Builder.
 * @param {number[]} o Centre.
 * @param {number[]} X Axis.
 * @param {number[]} Y Axis.
 * @param {number[]} Z Out.
 * @param {string} kind 'hibiscus', 'rose', 'daisy' or 'button' (the chest flower, in the fabric colour).
 * @param {Object} C palette().
 * @param {number} k Scale.
 */
const flower = (b, o, X, Y, Z, kind, C, k = 1) => {
    const sp = (p, r, colour, finish, ws, hs) => sphere(b, p, r * k, colour, finish, ws, hs);
    const petal = (count, reach0, long0, wide0, colour, lift0 = 0.002, turn = 0) => {
        const [reach, long, wide, lift] = [reach0 * k, long0 * k, wide0 * k, lift0 * k];
        for (let k = 0; k < count; k++) {
            const a = TAU * k / count + turn;
            const d = add(mul(X, Math.cos(a)), mul(Y, Math.sin(a)));
            const across = add(mul(X, -Math.sin(a)), mul(Y, Math.cos(a)));
            ellipsoid(b, add(add(o, mul(d, reach)), mul(Z, lift)), mul(across, wide), mul(norm(add(d, mul(Z, 0.25))), long),
                mul(Z, 0.0016 * k), colour, CLOTH, 6, 4);
        }
    };
    if (kind === 'hibiscus') {
        petal(5, 0.012, 0.013, 0.01, C.rgb('#e2405c'));
        sp(add(o, mul(Z, 0.004 * k)), 0.004, C.rgb('#9c1530'), CLOTH, 6, 4);
        sweep(b, [add(o, mul(Z, 0.003 * k)), add(o, add(mul(Z, 0.016 * k), mul(Y, 0.004 * k)))], () => Y,
            () => [0.0012 * k, 0.0012 * k], {seg: 4, colour: C.rgb('#f4c430'), finish: CLOTH});
        sp(add(o, add(mul(Z, 0.017 * k), mul(Y, 0.004 * k))), 0.0024, C.rgb('#f4c430'), CLOTH, 5, 4);
    } else if (kind === 'rose') {
        petal(6, 0.009, 0.01, 0.008, C.rgb('#b3122e'), 0.001);
        petal(5, 0.005, 0.008, 0.006, C.rgb('#c81d3a'), 0.004, 0.5);
        ellipsoid(b, add(o, mul(Z, 0.006 * k)), mul(X, 0.005 * k), mul(Y, 0.005 * k), mul(Z, 0.004 * k), C.rgb('#9c0f27'), CLOTH,
            6, 4);
    } else if (kind === 'daisy') {
        petal(12, 0.011, 0.009, 0.0028, C.rgb('#f6f4ee'));
        ellipsoid(b, add(o, mul(Z, 0.003 * k)), mul(X, 0.0055 * k), mul(Y, 0.0055 * k), mul(Z, 0.003 * k), C.rgb('#f2b82e'),
            CLOTH, 8, 4);
    } else {
        petal(6, 0.0065, 0.0075, 0.0055, C.fabric, 0.001);
        petal(5, 0.0035, 0.005, 0.004, C.fabriclight, 0.003, 0.5);
        sp(add(o, mul(Z, 0.004 * k)), 0.003, C.rgb('#f2c94c'), CLOTH, 5, 4);
    }
};

/* ---------------------------------------------------------------------------------------------- */
/* Earrings and the flower behind the ear (in the head's frame).                                   */

/**
 * The ear lobe of a side (-1 the avatar's left, 1 its right), as avatarface places the ears.
 *
 * @param {Object} kit The kit.
 * @param {string} shape Head shape.
 * @param {number} side -1 or 1.
 * @returns {number[]}
 */
const lobe = (kit, shape, side) => {
    const consts = kit.consts || {};
    const eyeY = consts.EYE_Y === undefined ? 0.014 : consts.EYE_Y;
    const noseY = consts.NOSE_Y === undefined ? -0.006 : consts.NOSE_Y;
    const earY = -0.07 + ((eyeY + noseY) / 2 - 0.004) * 5;
    const ear = kit.headPoint(shape, side, earY, 0.075);
    return [ear[0] + side * 0.005, ear[1] - 0.017, ear[2] + 0.003];
};

/**
 * Earrings.
 *
 * @param {Object} b Builder.
 * @param {Object} kit The kit.
 * @param {string} style Earrings.
 * @param {string} shape Head shape.
 * @param {Object} C palette().
 */
const buildEarrings = (b, kit, style, shape, C) => {
    const sides = style === 'onestud' || style === 'onehoop' ? [-1] : [-1, 1];
    const kind = {onestud: 'studs', onehoop: 'hoops'}[style] || style;
    sides.forEach((side) => {
        const L = lobe(kit, shape, side);
        const X = [side, 0, 0];
        if (kind === 'studs' || kind === 'pearls' || kind === 'drops') {
            // Big enough to read across a room: a pearl, or a stone in a metal setting.
            const r = kind === 'pearls' ? 0.0068 : 0.0058;
            const centre = add(L, mul(X, r * 0.5));
            if (kind === 'pearls') {
                sphere(b, centre, r, C.pearl, PEARL, 8, 5);
            } else {
                sphere(b, centre, r, C.metal, METAL, 8, 5);
                if (kind === 'studs') {
                    ellipsoid(b, add(centre, mul(X, r * 0.55)), [r * 0.45, 0, 0], [0, r * 0.75, 0], [0, 0, r * 0.75], C.fabric,
                        GLOSS, 6, 4);
                }
            }
        }
        if (kind === 'drops') {
            const top = add(L, mul(X, 0.002));
            sweep(b, [top, add(top, [0, -0.012, 0])], () => X, () => [0.0009, 0.0009], {seg: 4, colour: C.metal, finish: METAL});
            ellipsoid(b, add(top, [0, -0.02, 0]), [0.005, 0, 0], [0, 0.0085, 0], [0, 0, 0.005], C.fabric, GLOSS, 6, 5);
        }
        if (kind === 'hoops' || kind === 'bighoops') {
            const R = kind === 'bighoops' ? 0.026 : 0.014;
            const tube = kind === 'bighoops' ? 0.003 : 0.0024;
            const centre = add(add(L, mul(X, 0.003)), [0, -R + 0.002, 0]);
            const points = circle(kind === 'bighoops' ? 26 : 18, R).map(([y, z]) => add(centre, [0, y, z]));
            sweep(b, points, () => X, () => [tube, tube], {closed: true, seg: 6, colour: C.metal, finish: POLISH});
        }
    });
};

/**
 * How far out the hair reaches in a direction (m from the head centre, in the head parts' frame), or 0.
 *
 * @param {Object} head The head parts' group.
 * @param {number[]} dir Unit direction.
 * @param {number} cone Cosine of the cone's half angle.
 * @returns {number}
 */
const hairReach = (head, dir, cone) => {
    const hair = head ? head.getObjectByName('hair') : null;
    if (!hair) {
        return 0;
    }
    let reach = 0;
    hair.updateMatrixWorld(true);
    const inverse = head.matrixWorld.clone().invert();
    hair.traverse((child) => {
        if (!child.isMesh || !child.geometry || !child.geometry.attributes.position) {
            return;
        }
        const m = inverse.clone().multiply(child.matrixWorld).elements;
        const pos = child.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            const p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
                m[2] * x + m[6] * y + m[10] * z + m[14]];
            const l = Math.hypot(p[0], p[1], p[2]);
            if (l > 0 && dot(p, dir) / l > cone) {
                reach = Math.max(reach, dot(p, dir));
            }
        }
    });
    return reach;
};

/**
 * The flower behind the right ear, out on the hair where the hair reaches.
 *
 * @param {Object} b Builder.
 * @param {Object} kit The kit.
 * @param {string} kind Flower.
 * @param {string} shape Head shape.
 * @param {Object} head The head parts' group (its hair).
 * @param {Object} C palette().
 */
const buildHairFlower = (b, kit, kind, shape, head, C) => {
    const L = lobe(kit, shape, 1);
    const dir = norm([0.8, L[1] / 0.12 + 0.62, 0.42]);
    const skin = Math.hypot(...kit.headPoint(shape, dir[0], dir[1], dir[2], 1));
    const out = Math.max(skin, hairReach(head, dir, 0.985)) + 0.005;
    const o = mul(dir, out);
    const Z = dir;
    const X = norm(cross([0, 1, 0], Z));
    const Y = cross(Z, X);
    flower(b, o, X, Y, Z, kind, C, 1.3);
};

/* ---------------------------------------------------------------------------------------------- */
/* Bracelets and anklets (in a limb's frame: Y along the limb, origin at the band's middle).        */

/**
 * A bracelet or watch round a wrist: Y up the arm towards the hand, X out of the back of the wrist.
 *
 * @param {Object} m Builder.
 * @param {string} style Wrist item.
 * @param {number} radius The wrist's radius.
 * @param {Object} C palette().
 */
// One plain branch per item reads better than a table of small builders.
const buildWrist = (m, style, radius, C) => {
    const R = radius;
    if (style === 'bangle') {
        ring(m, R + 0.0052, 0, 0.0034, 0.0034, 22, {seg: 6, colour: C.metal, finish: METAL});
    } else if (style === 'bangles') {
        [0.009, 0, -0.009].forEach((y, k) => ring(m, R + 0.0042 + 0.0006 * k, y, 0.0022, 0.0022, 20,
            {seg: 5, colour: k === 1 ? C.mix(C.metalhex, '#ffffff', 0.15) : C.metal, finish: METAL}));
    } else if (style === 'cuff') {
        // A wide band (3.2 cm) with raised polished rims.
        ring(m, R + 0.0036, 0, 0.016, 0.0034, 24, {seg: 8, colour: C.metal, finish: POLISH});
        ring(m, R + 0.0066, 0.0145, 0.0017, 0.0017, 24, {seg: 4, colour: C.mix(C.metalhex, '#ffffff', 0.3), finish: POLISH});
        ring(m, R + 0.0066, -0.0145, 0.0017, 0.0017, 24, {seg: 4, colour: C.mix(C.metalhex, '#ffffff', 0.3), finish: POLISH});
    } else if (style === 'chain') {
        ring(m, R + 0.004, 0, 0, 0, 32, {seg: 5, size: links(0.003, 0.0015),
            colour: (i) => (i % 2 ? C.metal : C.mix(C.metalhex, '#ffffff', 0.12)), finish: METAL});
    } else if (style === 'beads') {
        const r = 0.0056;
        const count = Math.round(TAU * (R + r) / (r * 2.05));
        for (let k = 0; k < count; k++) {
            const a = TAU * k / count;
            sphere(m, [(R + r) * Math.cos(a), 0, (R + r) * Math.sin(a)], r, k % 2 ? C.fabricdark : C.fabric, GLOSS, 5, 3);
        }
    } else if (style === 'friendship') {
        const stripes = [C.fabric, C.white, C.fabricdark];
        ring(m, R + 0.0026, 0, 0.0058, 0.0023, 34, {seg: 6, colour: (i, j) => stripes[(i + (j < 3 ? 0 : 1)) % 3],
            finish: CLOTH});
        // The knot and its two short ends on the inside of the wrist.
        sphere(m, [-(R + 0.004), 0, 0], 0.0035, C.fabric, CLOTH, 5, 4);
        [-1, 1].forEach((s) => sweep(m, [[-(R + 0.004), 0, 0], [-(R + 0.006), -0.012, s * 0.004]], () => [-1, 0, 0],
            () => [0.0013, 0.0013], {seg: 4, colour: stripes[s > 0 ? 0 : 1], finish: CLOTH}));
    } else if (style === 'watch' || style === 'smartwatch') {
        const smart = style === 'smartwatch';
        ring(m, R + 0.0018, 0, 0.0085, 0.0016, 24, {seg: 6, colour: smart ? C.fabric : C.leather, finish: smart ? GLOSS : CLOTH});
        const face = [R + 0.0055, 0, 0];
        if (smart) {
            box(m, face, [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.012, 0.014, 0.0035, C.black, GLOSS);
            box(m, add(face, [0.0036, 0, 0]), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.0095, 0.0115, 0.0003, C.rgb('#0f2233'), GLOSS);
            prism(m, add(face, [0.0041, 0.002, 0]), circle(12, 0.0055), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.0003,
                C.fabric, C.fabric, GLOSS);
        } else {
            prism(m, face, circle(16, 0.0145), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.005, C.metal, C.metaldark, METAL);
            prism(m, add(face, [0.0027, 0, 0]), circle(16, 0.0118), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.0008, C.white, C.white,
                GLOSS);
            box(m, add(face, [0.0034, 0.004, 0]), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.0008, 0.0052, 0.0003, C.black, GLOSS);
            box(m, add(face, [0.0034, 0, 0.0032]), [0, 0, 1], [0, 1, 0], [1, 0, 0], 0.0038, 0.0008, 0.0003, C.black, GLOSS);
        }
    } else if (style === 'sweatband') {
        ring(m, R + 0.004, 0, 0.0135, 0.0042, 24, {seg: 10, colour: (i, j) => (j === 0 || j === 5 ? C.fabriclight : C.fabric),
            finish: CLOTH});
    }
};

/**
 * An anklet round the shin above the ankle: Y up the shin, Z behind.
 *
 * @param {Object} m Builder.
 * @param {string} style Ankle item.
 * @param {number} radius The shin's radius there.
 * @param {Object} C palette().
 */
const buildAnkle = (m, style, radius, C) => {
    const R = radius;
    // Hanging a little lower at the front (-Z) than behind.
    const drop = (a) => -0.005 * (1 - Math.sin(a)) / 2;
    if (style === 'chain' || style === 'bells') {
        ring(m, R + 0.0032, 0, 0, 0, 40, {seg: 4, size: links(0.0025, 0.0013), drop: drop,
            colour: (i) => (i % 2 ? C.metal : C.mix(C.metalhex, '#ffffff', 0.12)), finish: METAL});
        if (style === 'bells') {
            for (let k = 0; k < 7; k++) {
                const a = -PI / 2 + (k - 3) * 0.42;
                const p = [(R + 0.0045) * Math.cos(a), drop(a) - 0.005, (R + 0.0045) * Math.sin(a)];
                sphere(m, p, 0.004, C.metal, METAL, 6, 4);
            }
        }
    } else if (style === 'beads') {
        const r = 0.005;
        const count = Math.round(TAU * (R + r) / (r * 2.05));
        for (let k = 0; k < count; k++) {
            const a = TAU * k / count;
            sphere(m, [(R + r) * Math.cos(a), drop(a), (R + r) * Math.sin(a)], r, k % 3 === 0 ? C.white : C.fabric, GLOSS, 5, 3);
        }
    } else if (style === 'cord') {
        ring(m, R + 0.0028, 0, 0.0026, 0.0026, 28, {seg: 5, drop: drop, colour: C.leather, finish: CLOTH});
        const a = -PI / 2 + 0.7;
        sphere(m, [(R + 0.0055) * Math.cos(a), drop(a) - 0.001, (R + 0.0055) * Math.sin(a)], 0.0045, C.fabric, GLOSS, 6, 4);
    }
};

/* ---------------------------------------------------------------------------------------------- */
/* The set.                                                                                        */

/**
 * The finish texture: one texel per finish, roughness in green and metalness in blue.
 *
 * @param {Object} THREE three.js.
 * @returns {Object} DataTexture.
 */
const finishTexture = (THREE) => {
    const data = new Uint8Array(FINISHES.length * 4);
    FINISHES.forEach(([rough, metal], k) => {
        data.set([255, Math.round(rough * 255), Math.round(metal * 255), 255], k * 4);
    });
    const texture = new THREE.DataTexture(data, FINISHES.length, 1, THREE.RGBAFormat);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
};

/**
 * Build the accessories of a look.
 *
 * @param {Object} kit The avatar's kit (THREE, bg, bm, bt, headPoint, torsoRadius, colours, mixHex, consts,
 *     hairCoversEars).
 * @param {Object} look Clean appearance.
 * @param {Object} options {body: {radius, length}, shape, accent, torso (group), head (group), root (group)}
 * @returns {Object|null} {update(state), remove(), triangles, draws} or null when nothing shows.
 */
// eslint-disable-next-line complexity
export const buildAccessories = (kit, look, options) => {
    if (!kit || !kit.THREE || !look || !options || !options.body || !options.root) {
        return null;
    }
    const THREE = kit.THREE;
    const value = (key) => (typeof look[key] === 'string' && APPEARANCE[key].values.indexOf(look[key]) >= 0 ?
        look[key] : 'none');
    const hidden = hiddenSlots(look, kit.hairCoversEars || null);
    const shows = (slot) => hidden.indexOf(slot) < 0;
    const neckwear = value('neckwear');
    const wear = {
        neck: neckwear !== 'none' && shows(TIES.indexOf(neckwear) >= 0 ? 'tie' : 'neck') && !!options.torso ? neckwear : 'none',
        chest: shows('chest') && options.torso ? value('chest') : 'none',
        ears: shows('ears') && options.head ? value('earrings') : 'none',
        flower: shows('flower') && options.head ? value('hairflower') : 'none',
        wrists: shows('wrists') ? [value('wristleft'), value('wristright')] : ['none', 'none'],
        ankles: shows('ankles') ? [value('ankleleft'), value('ankleright')] : ['none', 'none'],
    };
    const anything = wear.neck !== 'none' || wear.chest !== 'none' || wear.ears !== 'none' || wear.flower !== 'none' ||
        wear.wrists.some((v) => v !== 'none') || wear.ankles.some((v) => v !== 'none');
    if (!anything) {
        return null;
    }
    const C = palette(kit, look, options.accent);
    const T = torsoContext(kit, options.body);
    const thick = T.thick;
    const bg = kit.bg || ((g) => g);
    const bm = kit.bm || ((m) => m);
    const bt = kit.bt || ((t) => t);
    const material = bm(new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1, metalness: 1,
        side: THREE.DoubleSide}));
    const texture = bt(finishTexture(THREE));
    material.roughnessMap = texture;
    material.metalnessMap = texture;
    const meshes = [];
    const mesh = (b, parent, name, dynamic = false) => {
        if (!b.i.length) {
            return null;
        }
        const made = new THREE.Mesh(bg(toGeometry(THREE, b, dynamic)), material);
        made.name = name;
        made.castShadow = false;
        made.receiveShadow = false;
        made.raycast = () => undefined;
        if (dynamic) {
            made.frustumCulled = false;
        }
        parent.add(made);
        meshes.push(made);
        return made;
    };

    // The parts that move with the skeleton: [{kind, side, start, count, hinge}], built in their own frames.
    const moving = builder();
    const items = [];
    const moveItem = (kind, side, build, hinge = null) => {
        const start = moving.p.length / 3;
        build(moving);
        items.push({kind: kind, side: side, start: start, count: moving.p.length / 3 - start, hinge: hinge});
    };

    // Neckwear and chest (the torso's frame).
    const still = builder();
    if (wear.neck === 'choker') {
        moveItem('neck', 0, (m) => buildChoker(m, T.neck, C));
    } else if (wear.neck !== 'none') {
        buildNeck(still, wear.neck, T, C, (F, unused, make) => {
            // A part hanging from the front of the loop: built in the hinge's frame (X across, Y up, Z out).
            moveItem('swing', 0, (m) => make(m, [1, 0, 0], [0, 1, 0], [0, 0, 1]), F);
        }, replacesTie(look) ? COSTUME_TIES[look.outfit] : TIE_PLAIN);
    }
    if (wear.chest !== 'none') {
        buildChest(still, wear.chest, T, C);
    }
    // Earrings and the flower (the head's frame).
    const headbits = builder();
    if (wear.ears !== 'none') {
        buildEarrings(headbits, kit, wear.ears, options.shape || 'round', C);
    }
    if (wear.flower !== 'none') {
        buildHairFlower(headbits, kit, wear.flower, options.shape || 'round', options.head, C);
    }
    // Wrists and ankles.
    [0, 1].forEach((side) => {
        if (wear.wrists[side] !== 'none') {
            moveItem('wrist', side, (m) => buildWrist(m, wear.wrists[side], CUFF_RADIUS * thick, C));
        }
        if (wear.ankles[side] !== 'none') {
            moveItem('ankle', side, (m) => buildAnkle(m, wear.ankles[side], SHIN_LOW * thick, C));
        }
    });

    if (options.torso) {
        mesh(still, options.torso, 'accessories');
    }
    if (options.head) {
        mesh(headbits, options.head, 'headaccessories');
    }
    const live = mesh(moving, options.root, 'limbaccessories', true);
    const base = live ? {p: Float32Array.from(moving.p), n: Float32Array.from(moving.n)} : null;
    const triangles = (still.i.length + headbits.i.length + moving.i.length) / 3;

    // Where the neck tube's base is (it reaches 3 cm into the body), and the choker's height above it.
    const neckup = (T.P.at(T.s0).y - (T.P.half - 0.03)) + 0.016;
    let neck = null;
    const neckpoint = [0, 0, 0];
    const torsomatrix = new THREE.Matrix4();
    const frame = {o: [0, 0, 0], X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1]};
    const set = (v, x, y, z) => {
        v[0] = x;
        v[1] = y;
        v[2] = z;
    };
    const unit = (v) => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        set(v, v[0] / l, v[1] / l, v[2] / l);
    };
    const makeFrame = (ox, oy, oz, axis, ref) => {
        // Y along axis; X the ref's part across it; Z = X x Y.
        set(frame.o, ox, oy, oz);
        set(frame.Y, axis[0], axis[1], axis[2]);
        unit(frame.Y);
        const d = ref[0] * frame.Y[0] + ref[1] * frame.Y[1] + ref[2] * frame.Y[2];
        set(frame.X, ref[0] - frame.Y[0] * d, ref[1] - frame.Y[1] * d, ref[2] - frame.Y[2] * d);
        if (Math.hypot(frame.X[0], frame.X[1], frame.X[2]) < 1e-4) {
            set(frame.X, frame.Y[1], -frame.Y[0], 0);
        }
        unit(frame.X);
        const Y = frame.Y;
        const X = frame.X;
        set(frame.Z, X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]);
    };
    const scratch = [0, 0, 0];
    const scratch2 = [0, 0, 0];
    const write = (item, swingangle) => {
        const pos = live.geometry.attributes.position.array;
        const nor = live.geometry.attributes.normal.array;
        const {o, X, Y, Z} = frame;
        const c = Math.cos(swingangle);
        const s = Math.sin(swingangle);
        const e = item.kind === 'swing' ? torsomatrix.elements : null;
        const H = item.hinge;
        for (let v = item.start; v < item.start + item.count; v++) {
            const k = v * 3;
            for (let pass = 0; pass < 2; pass++) {
                const src = pass ? base.n : base.p;
                let x = src[k];
                let y = src[k + 1];
                let z = src[k + 2];
                if (e) {
                    // Swing about the hinge's X (out from the chest only), into the torso's frame, then the avatar's.
                    const y2 = y * c - z * s;
                    const z2 = y * s + z * c;
                    y = y2;
                    z = z2;
                    const t = pass ? ZERO : H.o;
                    const tx = t[0] + H.X[0] * x + H.Y[0] * y + H.Z[0] * z;
                    const ty = t[1] + H.X[1] * x + H.Y[1] * y + H.Z[1] * z;
                    const tz = t[2] + H.X[2] * x + H.Y[2] * y + H.Z[2] * z;
                    const w = pass ? 0 : 1;
                    x = e[0] * tx + e[4] * ty + e[8] * tz + e[12] * w;
                    y = e[1] * tx + e[5] * ty + e[9] * tz + e[13] * w;
                    z = e[2] * tx + e[6] * ty + e[10] * tz + e[14] * w;
                } else {
                    const ox = pass ? 0 : o[0];
                    const oy = pass ? 0 : o[1];
                    const oz = pass ? 0 : o[2];
                    const nx = ox + X[0] * x + Y[0] * y + Z[0] * z;
                    const ny = oy + X[1] * x + Y[1] * y + Z[1] * z;
                    const nz = oz + X[2] * x + Y[2] * y + Z[2] * z;
                    x = nx;
                    y = ny;
                    z = nz;
                }
                const dst = pass ? nor : pos;
                dst[k] = x;
                dst[k + 1] = y;
                dst[k + 2] = z;
            }
        }
    };
    const collapse = (item) => {
        const pos = live.geometry.attributes.position.array;
        pos.fill(0, item.start * 3, (item.start + item.count) * 3);
    };

    return {
        triangles: triangles,
        draws: meshes.length,
        hidden: hidden,

        /**
         * Place the parts that follow the skeleton (call once a frame after the limbs are placed).
         *
         * @param {Object} state {arms, legs, yaw, gait, still, hidden}
         */
        update(state) {
            const st = state || {};
            const show = !st.hidden;
            meshes.forEach((m) => {
                m.visible = show;
            });
            if (!live || !show) {
                return;
            }
            const yaw = Number(st.yaw) || 0;
            const cy = Math.cos(yaw);
            const sy = Math.sin(yaw);
            let swingangle = 0;
            if (st.gait && !st.still) {
                // Out from the chest a little with each step (never into it).
                const w = Math.max(0, Math.min(1, Number(st.gait.weight) || 0));
                swingangle = -0.16 * w * (0.55 + 0.45 * Math.sin(2 * (Number(st.gait.phase) || 0)));
            }
            // Each kind's frame; false when its joint is missing and the item folds away.
            const placers = {
                wrist: (item) => {
                    const j = st.arms && st.arms[item.side];
                    if (!j || !j.wrist || !j.elbow) {
                        return false;
                    }
                    set(scratch, j.wrist[0] - j.elbow[0], j.wrist[1] - j.elbow[1], j.wrist[2] - j.elbow[2]);
                    unit(scratch);
                    const out = item.side === 0 ? -1 : 1;
                    set(scratch2, out * cy, 0, -out * sy);
                    makeFrame(j.wrist[0] - scratch[0] * WRIST_BACK, j.wrist[1] - scratch[1] * WRIST_BACK,
                        j.wrist[2] - scratch[2] * WRIST_BACK, scratch, scratch2);
                    return true;
                },
                ankle: (item) => {
                    const j = st.legs && st.legs[item.side];
                    if (!j || !j.ankle || !j.knee) {
                        return false;
                    }
                    set(scratch, j.knee[0] - j.ankle[0], j.knee[1] - j.ankle[1], j.knee[2] - j.ankle[2]);
                    unit(scratch);
                    const fy = Number.isFinite(j.yaw) ? j.yaw : yaw;
                    // X to the body's right; Z (behind) follows as X x Y.
                    set(scratch2, Math.cos(fy), 0, -Math.sin(fy));
                    makeFrame(j.ankle[0] + scratch[0] * ANKLE_UP, j.ankle[1] + scratch[1] * ANKLE_UP,
                        j.ankle[2] + scratch[2] * ANKLE_UP, scratch, scratch2);
                    return true;
                },
                neck: () => {
                    if (!neck) {
                        const upper = options.root.getObjectByName('upperbody');
                        neck = upper ? upper.getObjectByName('neck') : null;
                    }
                    if (!neck || !neck.visible || !neck.userData.at) {
                        return false;
                    }
                    // Where the bent neck is (avatarbody neckBender()) at the choker's height up from its foot.
                    neck.userData.at(neckup, neckpoint, scratch);
                    set(scratch2, cy, 0, -sy);
                    makeFrame(neckpoint[0], neckpoint[1], neckpoint[2], scratch, scratch2);
                    return true;
                },
                swing: () => {
                    const torso = options.torso;
                    if (!torso || !torso.parent) {
                        return false;
                    }
                    torso.updateMatrix();
                    torso.parent.updateMatrix();
                    torsomatrix.multiplyMatrices(torso.parent.matrix, torso.matrix);
                    return true;
                },
            };
            items.forEach((item) => {
                const place = placers[item.kind];
                if (place && !place(item)) {
                    collapse(item);
                    return;
                }
                write(item, swingangle);
            });
            live.geometry.attributes.position.needsUpdate = true;
            live.geometry.attributes.normal.needsUpdate = true;
        },

        /** Take the meshes off the avatar (their geometries are freed with the appearance). */
        remove() {
            meshes.forEach((m) => m.removeFromParent());
            meshes.length = 0;
        },
    };
};
