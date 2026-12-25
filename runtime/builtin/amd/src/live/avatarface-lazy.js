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
 * The drawn features of the avatar's face: eyes, eye colour, brows, nose, mouth and skin details,
 * drawn with canvas calls on the face canvas (never HTML), and the 3D nose and ears.
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - APPEARANCE: {key: {values: [...], default}} for each appearance key this module draws. For a
 *   key that already exists (eyes, brows, nose) values is the whole list in the designer's order
 *   and must keep every old value; new keys need a default that draws today's look.
 * - Each draw function returns true when it drew the style (false: avatarmodel draws its own,
 *   the first version's drawing). env (FaceEnv) gives the layout and colours:
 *   {px(x, y) → [px, py] canvas pixel of a head point (m, from the head centre, y up), eye: {x, y}
 *   (m, the right eye; the left is at -x), noseY, mouthY (m; all from faceLayout()), feature: {eye, mouth, nose} (scale of
 *   each feature), drawn (true: on the skin; false: for the face screen, dark display graphics on
 *   coloured glass), inks ({light, dark, ink, glass} colours of this face style; glass: the screen under
 *   them), skin, hair ('#rrggbb'), look (the clean
 *   appearance), width, height (canvas px), gaze ([x, y], -1..1 each: where the eyes look, + to the canvas's right
 *   and down; optional, [0, 0] ahead)}.
 *   drawSkin(ctx, env) first (under the features), then drawStubble, drawEyes or drawClosedEyes
 *   (a blink), drawBrows, drawNose (drawn face only), drawMouth(ctx, env, open 0..1: 0 closed).
 * - faceLayout(look, chin): the heights of the eyes, nose, moustache and mouth for the look's
 *   "facelayout" on a head whose chin is chin (m) under its centre; avatarmodel gives them to env
 *   and to kit().consts (EYE_Y, NOSE_Y, MOUSTACHE_Y, MOUTH_Y), so every part follows the layout.
 * - buildFeatures3D(kit, look, shape, {skin}) → {nose: Object3D|null, ears: Object3D|null} or null
 *   (null: avatarmodel builds its own). The nose hides while the webcam or the picture shows.
 * - LAYERS: {key: {slots, values: value → slots}} of the keys here whose values may be worn together (cheeks, marks,
 *   lines, makeup). When look.layers[key] is a list, it is what is drawn (layerValues()); look.layers.beard changes the
 *   beard checks (a chin or beard style in a list has no moustache).
 *
 * Drawing: every size below is in pixels of the first face canvas (192 px across the 0.15 m face
 * screen) before the feature scale (env.feature); drawing scales them by env.width / 192, so a
 * sharper canvas draws the same face. The face material cuts out pixels under half opacity, so
 * everything is drawn opaque: soft looks (blush, shadow) are built from opaque steps of colour.
 * A face costs one canvas, drawn again only on a blink and while the mouth moves, whatever the
 * choices are.
 *
 * @module     vrroomruntime_builtin/live/avatarface-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Width of the first face canvas (px): the unit of the sizes in this module. */
const BASE_WIDTH = 192;

/** The hair colours of avatarmodel (HAIR_COLOURS), for the brow colours: name → hex. */
const HAIR_HEX = Object.freeze({
    black: '#1c1c1c',
    brown: '#5d3a1a',
    blonde: '#e0c068',
    auburn: '#8d3b1f',
    grey: '#9e9e9e',
    white: '#eeeeee',
    red: '#b8452a',
    pink: '#e78fb3',
    blue: '#3f6fd8',
    purple: '#7b4bb5',
});

/** Eye colours: name → iris hex ('classic' is today's dark pupil with no iris). */
const EYE_COLOURS = Object.freeze({
    black: '#2a1d17',
    darkbrown: '#432716',
    brown: '#6b4226',
    lightbrown: '#94663a',
    amber: '#b8862e',
    hazel: '#8a7f3e',
    green: '#4f8549',
    grey: '#8d989f',
    bluegrey: '#6a8aa3',
    blue: '#3d7bc4',
    lightblue: '#7db3e6',
    violet: '#8d5fcc',
    teal: '#27a59b',
    gold: '#dcaa22',
    red: '#c43b3d',
});

/** Two different eyes (heterochromia): the eye on the left of the canvas, then the right one. */
const ODD_EYES = Object.freeze(['#3d7bc4', '#6b4226']);

/** Eye spacing: name → factor of the eye's distance from the middle (glasses stay over the eyes). */
const EYE_SPACING = Object.freeze({closer: 0.9, close: 0.95, normal: 1, wide: 1.05, wider: 1.1});

/**
 * The eye shapes drawn from parameters (the first five are drawn their own way below).
 * w: half width; up and low: height of the upper and lower lid (low < 0 bends the lower lid up, a
 * smiling crescent); tilt: the outer corner raised (rad); peak: where the upper lid is highest
 * (+ towards the outer corner, a fraction of w); iris: iris radius; lid: upper lid line width;
 * crease: height of the lid crease above the lid (0: none, a monolid); cut: the part of the eye's
 * height under a heavy or hooded lid; fold: an inner-corner fold; deep: a shadow under the brow;
 * lash: upper lashes; lowlash: lower lashes; lower: lower lid line width; shine: highlight radius;
 * sparkle: a second highlight.
 */
const EYE_SPECS = Object.freeze({
    soft: {w: 13, up: 9, low: 9, iris: 7, lid: 3, crease: 5, lower: 1.6},
    wide: {w: 13, up: 12, low: 11, iris: 6, lid: 2.6, crease: 6, lower: 1.4},
    large: {w: 17, up: 13, low: 12, iris: 10, lid: 3.6, crease: 6, lash: 3, shine: 3.4},
    small: {w: 9, up: 6, low: 6, iris: 5, lid: 2.6, crease: 3.5},
    bright: {w: 14, up: 10, low: 9, iris: 8.5, lid: 3, crease: 5, shine: 4, sparkle: true},
    doe: {w: 15, up: 12, low: 10, tilt: -0.05, iris: 9, lid: 4, lash: 5, shine: 3.4, crease: 5, lower: 1.4},
    lashes: {w: 15, up: 8, low: 7, tilt: 0.15, iris: 7, lid: 4, lash: 4, crease: 5},
    hooded: {w: 14, up: 9, low: 7, tilt: 0.05, iris: 7, lid: 3.6, cut: 0.3, hood: true},
    heavy: {w: 14, up: 9, low: 8, iris: 7.5, lid: 4, cut: 0.5, crease: 3},
    deepset: {w: 13, up: 8, low: 7, iris: 6.5, lid: 3, crease: 3, deep: true},
    monolid: {w: 15, up: 6.5, low: 6, tilt: 0.12, peak: 0.12, iris: 6.5, lid: 4.2},
    innerfold: {w: 15, up: 8, low: 6.5, tilt: 0.14, peak: 0.1, iris: 6.8, lid: 3.8, crease: 3.5, fold: true},
    upturned: {w: 15, up: 8, low: 5, tilt: 0.32, peak: 0.1, iris: 6.5, lid: 3.6, crease: 5, lash: 2},
    downturned: {w: 14, up: 8, low: 7, tilt: -0.24, peak: -0.25, iris: 7, lid: 3.6, crease: 5},
    narrow: {w: 15, up: 4.2, low: 3.6, tilt: 0.05, iris: 5.5, lid: 4},
    smiling: {w: 14, up: 9, low: -4, iris: 7, lid: 3.6, lower: 2.2},
});

/**
 * The first versions' eye shapes as parameters, for the lids of a blink and for make-up (their
 * open eyes are drawn as they were).
 */
const OLD_EYES = Object.freeze({
    dots: {w: 10, up: 13, low: 13, lid: 4},
    beads: {w: 7.5, up: 7.5, low: 7.5, lid: 4},
    round: {w: 13, up: 13, low: 13, lid: 4},
    almond: {w: 15, up: 8, low: 8, tilt: 0.2, lid: 4},
    sleepy: {w: 13, up: 2, low: 11, lid: 4},
});

/**
 * Brow shapes: inner, peak and outer point ([x, y] from the eye centre, +x towards the outer
 * corner), widths at the inner end, the peak and the outer end; corner: a sharp peak (two straight
 * pieces); hairs: drawn as hair strokes (bushy, feathered); dash: broken into short strokes
 * (sparse); gap: a slit cut out between these fractions of the length.
 */
const BROW_SPECS = Object.freeze({
    straight: {inner: [-14, -20], peak: [0, -21], outer: [15, -21], t: [4.5, 4.5, 3.5]},
    soft: {inner: [-13, -19], peak: [1, -23], outer: [15, -19], t: [4.2, 3.6, 2]},
    rounded: {inner: [-13, -17], peak: [0, -25], outer: [14, -16], t: [4, 4, 3]},
    higharch: {inner: [-13, -19], peak: [5, -29], outer: [15, -18], t: [4, 3.2, 1.8]},
    angular: {inner: [-13, -20], peak: [6, -26], outer: [15, -19], t: [5, 4.4, 2], corner: true},
    tapered: {inner: [-13, -20], peak: [3, -23], outer: [16, -20], t: [7, 4, 0.8]},
    slantup: {inner: [-12, -16], peak: [2, -21], outer: [15, -26], t: [4.6, 4, 2.4]},
    slantdown: {inner: [-13, -25], peak: [1, -23], outer: [15, -16], t: [4.6, 4, 3]},
    'short': {inner: [-8, -21], peak: [-1, -23], outer: [6, -21], t: [5, 4.6, 3.6]},
    'long': {inner: [-17, -19], peak: [2, -23], outer: [21, -17], t: [4, 3.6, 2]},
    bushy: {inner: [-14, -20], peak: [1, -22], outer: [16, -20], t: [8, 8, 5.5], hairs: true},
    bold: {inner: [-14, -20], peak: [0, -21], outer: [15, -21], t: [8.5, 8, 7], square: true},
    feathered: {inner: [-13, -19], peak: [1, -23], outer: [15, -19], t: [5, 4.5, 2.6], hairs: true},
    sparse: {inner: [-13, -19], peak: [1, -22], outer: [15, -19], t: [2.6, 2.4, 1.8], dash: true},
    slit: {inner: [-13, -19], peak: [1, -23], outer: [15, -19], t: [4.6, 4.2, 2.4], gap: [0.52, 0.64]},
    joined: {inner: [-14, -20], peak: [1, -23], outer: [15, -19], t: [5.5, 5, 3]},
});

/** Line width of the first versions' brows (px). */
const OLD_BROWS = Object.freeze({thin: 3, thick: 7, arched: 4.5});

/** Lip colours: name → hex ('gloss' is the natural colour with a shine). */
const LIP_COLOURS = Object.freeze({
    nude: '#c48a78',
    peach: '#e5946f',
    coral: '#e8665a',
    pink: '#e2779d',
    rose: '#c2566e',
    red: '#c4232f',
    berry: '#8e2346',
    plum: '#6b2a4c',
    brown: '#7a4030',
    black: '#24191c',
    purple: '#7a3fb0',
    blue: '#3a68c8',
    gold: '#d2a43a',
});

/** Mouths: how each is drawn closed (kind) and how wide it opens to speak (open, a factor). */
const MOUTH_SPECS = Object.freeze({
    smile: {kind: 'line', open: 1},
    soft: {kind: 'line', open: 0.85},
    wide: {kind: 'line', open: 1.25},
    grin: {kind: 'teeth', w: 21, top: 3, depth: 15, teeth: 5, open: 1.1},
    teeth: {kind: 'teeth', w: 23, top: 2, depth: 17, teeth: 7, lower: 4, open: 1.2},
    gap: {kind: 'teeth', w: 21, top: 3, depth: 15, teeth: 6, gap: true, open: 1.1},
    braces: {kind: 'teeth', w: 22, top: 2, depth: 15, teeth: 7, braces: true, open: 1.15},
    neutral: {kind: 'line', open: 0.9},
    serious: {kind: 'line', open: 0.85},
    smirk: {kind: 'line', open: 0.9, shift: 3},
    full: {kind: 'lips', w: 19, top: 6, bottom: 8, open: 1},
    thin: {kind: 'line', open: 0.9},
    pout: {kind: 'lips', w: 11.5, top: 6, bottom: 8, open: 0.7},
    cat: {kind: 'line', open: 0.8},
    tongue: {kind: 'line', open: 1, tongue: true},
    oh: {kind: 'oh', open: 0.65},
});

/** Blush colours of the cheeks: name → hex. */
const BLUSH = Object.freeze({
    pink: '#f07c9a',
    peach: '#f39a74',
    coral: '#ef6f5c',
    rose: '#d85a78',
    berry: '#b03a62',
    sunkissed: '#e8845a',
    glow: '#ffd9b8',
    hatch: '#e0607e',
    hearts: '#e8466a',
    stars: '#f3c43b',
});

/** Freckles: how many, where (nose, cheeks, forehead), and dot radius (px). */
const FRECKLES = Object.freeze({
    few: {count: 12, areas: ['nose', 'cheeks'], size: 2.3},
    light: {count: 26, areas: ['nose', 'cheeks'], size: 2.2},
    nose: {count: 18, areas: ['nose'], size: 2.2},
    cheeks: {count: 30, areas: ['cheeks'], size: 2.3},
    tiny: {count: 60, areas: ['nose', 'cheeks'], size: 1.6},
    many: {count: 70, areas: ['nose', 'cheeks'], size: 2.2},
    dense: {count: 120, areas: ['nose', 'cheeks', 'cheeks', 'chin'], size: 2.1},
    big: {count: 18, areas: ['nose', 'cheeks'], size: 3.4},
});

/** Age and expression lines: name → the lines drawn and how strong (line width, px). */
const LINES = Object.freeze({
    smile: {parts: ['smile'], width: 2.2},
    laugh: {parts: ['smile', 'crow'], width: 2.2},
    crow: {parts: ['crow'], width: 2.2},
    bags: {parts: ['bags'], width: 2.2},
    forehead: {parts: ['forehead'], width: 2.2},
    frown: {parts: ['frown'], width: 2.4},
    crinkle: {parts: ['crow', 'bags'], width: 2},
    mouth: {parts: ['mouth'], width: 2.2},
    gentle: {parts: ['smile', 'crow', 'forehead'], width: 1.7},
    mature: {parts: ['smile', 'crow', 'forehead', 'bags'], width: 2.4},
    deep: {parts: ['smile', 'crow', 'forehead', 'bags', 'mouth', 'frown'], width: 3},
});

/** Eye make-up: shadow colour, liner (line, wing, kohl), extra lashes, sparkles, wing colour. */
const MAKEUP = Object.freeze({
    liner: {liner: 'line'},
    wing: {liner: 'wing'},
    kohl: {liner: 'kohl'},
    lashes: {lashes: 5},
    smoky: {shadow: '#4a4044', liner: 'kohl', smudge: true},
    bronze: {shadow: '#a06a3c', liner: 'line'},
    gold: {shadow: '#d6ac48'},
    peach: {shadow: '#eb9a78'},
    pink: {shadow: '#e88aae'},
    plum: {shadow: '#80456e', liner: 'line'},
    blue: {shadow: '#4f8ad8'},
    green: {shadow: '#4f9a6a'},
    glitter: {shadow: '#b9a6e0', sparkle: true},
    graphic: {liner: 'wing', colour: '#1fa3c8'},
});

/** Marks on the skin: name → what is drawn (moles, patches, a scar, face paint). */
const MARKS = Object.freeze(['mole', 'molecheek', 'beauty', 'chin', 'nosemole', 'cluster', 'birthmark', 'patches', 'scar',
    'bindi', 'star', 'heart', 'whiskers', 'stripes']);

/**
 * 3D noses: len (m, height), w (half width at the nostrils), bw (half width at the bridge), proj
 * (how far the tip stands out), bridge (how far the top of the bridge stands out), tip (where the
 * tip is, a fraction of the height from the bottom), scoop (> 1 a scooped bridge, < 1 a full one),
 * hook (a bump on the bridge), up (the tip turned up, < 0 down) and bulb (a rounder tip).
 */
const NOSE_SPECS = Object.freeze({
    button: {len: 0.021, w: 0.0088, bw: 0.0042, proj: 0.0092, bridge: 0.0018, tip: 0.3, scoop: 1.6, up: 0.2, bulb: 0.25},
    snub: {len: 0.02, w: 0.0092, bw: 0.0044, proj: 0.0082, bridge: 0.0014, tip: 0.3, scoop: 2, up: 0.55},
    upturned: {len: 0.026, w: 0.0086, bw: 0.0042, proj: 0.011, bridge: 0.0024, tip: 0.26, scoop: 1.5, up: 0.45},
    straight: {len: 0.031, w: 0.0086, bw: 0.0046, proj: 0.012, bridge: 0.005, tip: 0.2, scoop: 1},
    'long': {len: 0.039, w: 0.0082, bw: 0.0045, proj: 0.0128, bridge: 0.0055, tip: 0.17, scoop: 1, up: -0.25},
    narrow: {len: 0.032, w: 0.0062, bw: 0.0034, proj: 0.0118, bridge: 0.005, tip: 0.2, scoop: 1},
    wide: {len: 0.027, w: 0.0128, bw: 0.0052, proj: 0.0106, bridge: 0.0028, tip: 0.24, scoop: 1.3},
    broad: {len: 0.025, w: 0.0158, bw: 0.0062, proj: 0.0086, bridge: 0.0018, tip: 0.28, scoop: 1.5, bulb: 0.2},
    aquiline: {len: 0.036, w: 0.0086, bw: 0.0045, proj: 0.0136, bridge: 0.0058, tip: 0.17, scoop: 0.8, hook: 0.0042,
        up: -0.4},
    roman: {len: 0.036, w: 0.009, bw: 0.005, proj: 0.0138, bridge: 0.0072, tip: 0.18, scoop: 0.7, hook: 0.0018},
    bulb: {len: 0.029, w: 0.0108, bw: 0.0045, proj: 0.0138, bridge: 0.0035, tip: 0.24, scoop: 1.2, bulb: 0.55},
    // The first versions' noses (a small ball, a round ball, a cone), shaped as noses of about their size.
    small: {len: 0.019, w: 0.0078, bw: 0.0038, proj: 0.0078, bridge: 0.0014, tip: 0.32, scoop: 1.6, up: 0.15, bulb: 0.2},
    round: {len: 0.022, w: 0.0098, bw: 0.0044, proj: 0.0096, bridge: 0.0016, tip: 0.32, scoop: 1.6, bulb: 0.45},
    pointed: {len: 0.027, w: 0.0074, bw: 0.0038, proj: 0.0135, bridge: 0.0028, tip: 0.24, scoop: 1.4, up: 0.1},
});

/** Lowest point of a 3D nose of the new shapes below the nose height (m): the first layout's -0.0135 at -0.006. */
const NOSE_BOTTOM = -0.0075;

/**
 * Face layouts ("facelayout"): the height in the head (m, from the head centre, up +Y) of the eyes,
 * the nose (its middle; a 3D nose's lowest point is NOSE_BOTTOM below it) and the mouth, for a head
 * whose chin is HEAD_CHIN below its centre (the round head). The nose and the mouth move with the
 * chin on longer and shorter heads (faceLayout()), the eyes stay. The first version put the eyes at
 * 0.014, the nose at -0.006 and the mouth at -0.022, all near the middle of the head, which left a
 * chin as long as the rest of the face; balanced (the default, also for designs saved before) puts
 * the eyes a little under the middle of the head, the nose a short way below them and the mouth
 * a short upper lip under the nose (about a quarter of the way to the chin), so the chin shows under it. lip: the
 * mouth's height under a moustache (faceLayout()).
 */
const FACE_LAYOUTS = Object.freeze({
    // The mouth 5 mm nearer the nose than until 2026-12-15 (-0.052: a long upper lip, the mouth low and small).
    balanced: Object.freeze({eye: -0.008, nose: -0.029, mouth: -0.047, lip: -0.052}),
    // The eyes higher, a longer nose under them: an older, longer face.
    higheyes: Object.freeze({eye: 0.007, nose: -0.025, mouth: -0.046, lip: -0.051}),
    // The eyes lower under a high forehead: a younger, rounder face.
    loweyes: Object.freeze({eye: -0.019, nose: -0.037, mouth: -0.052, lip: -0.056}),
    // A long nose and the mouth lower.
    longnose: Object.freeze({eye: -0.006, nose: -0.04, mouth: -0.057, lip: -0.06}),
    // Everything a little closer together, round the middle of the face.
    compact: Object.freeze({eye: -0.012, nose: -0.028, mouth: -0.045}),
});

/** Depth of the round head's chin under the head centre (m): the head FACE_LAYOUTS are measured on. */
const HEAD_CHIN = 0.108;

/**
 * Ears (3D): h (half height, m), d (half depth front to back), t (half thickness), out (how far
 * the front edge turns away from the head, rad), cup (how hollow the outer side is), lobe (a
 * fuller lobe) and tip (a pointed top).
 */
const EAR_SPECS = Object.freeze({
    // The first versions' ears: small and lying against the head, now with a rim and a bowl.
    classic: {h: 0.022, d: 0.016, t: 0.0068, out: 0.12, cup: 0.85},
    round: {h: 0.022, d: 0.018, t: 0.007, out: 0.2, cup: 0.8},
    small: {h: 0.017, d: 0.014, t: 0.0065, out: 0.15, cup: 0.75},
    large: {h: 0.029, d: 0.023, t: 0.0085, out: 0.25, cup: 0.85},
    flat: {h: 0.023, d: 0.018, t: 0.0055, out: 0.02, cup: 0.6},
    // The one shape that stands away from the head.
    out: {h: 0.026, d: 0.021, t: 0.008, out: 0.95, cup: 0.9},
    tall: {h: 0.03, d: 0.016, t: 0.007, out: 0.18, cup: 0.8},
    lobe: {h: 0.025, d: 0.019, t: 0.0075, out: 0.18, cup: 0.8, lobe: 0.45},
    pointed: {h: 0.027, d: 0.018, t: 0.007, out: 0.25, cup: 0.8, tip: 0.85},
});

/** Hair styles of avatarmodel that cover the ears (when the kit does not say). */
const COVERING_HAIR = Object.freeze(['long', 'bob', 'afro', 'curly']);

/**
 * Freeze a key's description: its values in the designer's order, the default and each value's group.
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

/**
 * Appearance keys drawn here: key → {values, default, groups}. groups gives the designer's group of
 * each value (an extra the designer may use to head its tiles).
 */
export const APPEARANCE = Object.freeze({
    eyes: describe([
        ['cartoon', ['dots', 'beads']],
        ['classic', ['round', 'almond', 'sleepy']],
        ['open', ['soft', 'wide', 'large', 'small', 'bright', 'doe', 'lashes']],
        ['lids', ['hooded', 'heavy', 'deepset', 'monolid', 'innerfold']],
        ['tilt', ['upturned', 'downturned', 'narrow', 'smiling']],
    ], 'dots'),
    eyecolor: describe([
        ['classic', ['classic']],
        ['natural', ['black', 'darkbrown', 'brown', 'lightbrown', 'amber', 'hazel', 'green', 'grey', 'bluegrey', 'blue',
            'lightblue']],
        ['fun', ['violet', 'teal', 'gold', 'red', 'odd']],
    ], 'classic'),
    eyespace: describe([['spacing', ['closer', 'close', 'normal', 'wide', 'wider']]], 'normal'),
    brows: describe([
        ['classic', ['none', 'thin', 'thick', 'arched']],
        ['shape', ['straight', 'soft', 'rounded', 'higharch', 'angular', 'tapered', 'slantup', 'slantdown']],
        ['size', ['short', 'long', 'bushy', 'bold', 'feathered', 'sparse']],
        ['style', ['slit', 'joined']],
    ], 'none'),
    browcolor: describe([['hair', ['hair']], ['colour', Object.keys(HAIR_HEX)]], 'hair'),
    nose: describe([
        ['classic', ['none', 'small', 'round', 'pointed', 'button']],
        ['profile', ['snub', 'upturned', 'straight', 'aquiline', 'roman']],
        ['size', ['long', 'narrow', 'wide', 'broad', 'bulb']],
    ], 'none'),
    mouth: describe([
        ['smiles', ['smile', 'soft', 'wide', 'grin', 'teeth', 'gap', 'braces']],
        ['calm', ['neutral', 'serious', 'smirk']],
        ['lips', ['full', 'thin', 'pout']],
        ['fun', ['cat', 'tongue', 'oh']],
    ], 'smile'),
    lips: describe([
        ['none', ['none']],
        ['natural', ['gloss', 'nude', 'peach', 'coral', 'pink', 'rose']],
        ['bold', ['red', 'berry', 'plum', 'brown', 'black']],
        ['fun', ['purple', 'blue', 'gold']],
    ], 'none'),
    earshape: describe([
        ['classic', ['classic']],
        ['size', ['round', 'small', 'large', 'tall']],
        ['shape', ['flat', 'out', 'lobe', 'pointed']],
    ], 'classic'),
    freckles: describe([['none', ['none']], ['freckles', ['few', 'light', 'nose', 'cheeks', 'tiny', 'many', 'dense', 'big']]],
        'none'),
    cheeks: describe([
        ['none', ['none']],
        ['blush', ['pink', 'peach', 'coral', 'rose', 'berry', 'sunkissed', 'glow']],
        ['shape', ['dimples', 'hatch', 'hearts', 'stars']],
    ], 'none'),
    marks: describe([
        ['none', ['none']],
        ['moles', ['mole', 'molecheek', 'beauty', 'chin', 'nosemole', 'cluster']],
        ['skin', ['birthmark', 'patches', 'scar', 'bindi']],
        ['paint', ['star', 'heart', 'whiskers', 'stripes']],
    ], 'none'),
    lines: describe([
        ['none', ['none']],
        ['single', ['smile', 'crow', 'bags', 'forehead', 'frown', 'mouth']],
        ['together', ['laugh', 'crinkle', 'gentle', 'mature', 'deep']],
    ], 'none'),
    makeup: describe([
        ['none', ['none']],
        ['liner', ['liner', 'wing', 'kohl', 'lashes', 'graphic']],
        ['shadow', ['smoky', 'bronze', 'gold', 'peach', 'pink', 'plum', 'blue', 'green', 'glitter']],
    ], 'none'),
    facelayout: describe([['layout', Object.keys(FACE_LAYOUTS)]], 'balanced'),
});

/**
 * One set of parts that may be worn together: its slots in their order of priority and each value's slots.
 *
 * @param {string[]} slots Slots, first the most important.
 * @param {Array[]} groups [[slots, [value, ...]], ...]
 * @returns {Object} {slots, values: value → slots}
 */
const layerSet = (slots, groups) => {
    const values = {};
    groups.forEach(([taken, list]) => list.forEach((value) => {
        values[value] = Object.freeze(taken.slice());
    }));
    return Object.freeze({slots: Object.freeze(slots), values: Object.freeze(values)});
};

/**
 * The keys drawn here whose values may be worn together (a design's layers, 2026-12-22): key → {slots (in their order
 * of priority: the value standing for a list in the single key is the one covering most slots, ties to the earlier
 * slot), values: value → slots}. Two values sharing a slot are not worn together: the newer replaces the older. Cheeks
 * and marks draw each value in the list's order, lines the parts of them all at the widest width, make-up the shadow,
 * then the liner over it, then the lashes.
 */
export const LAYERS = Object.freeze({
    cheeks: layerSet(['blush', 'dimples', 'stickers'], [
        [['blush'], ['pink', 'peach', 'coral', 'rose', 'berry', 'sunkissed', 'glow', 'hatch']],
        [['dimples'], ['dimples']],
        [['stickers'], ['hearts', 'stars']],
    ]),
    marks: layerSet([...MARKS.slice(0, 10), 'paint'], [
        ...MARKS.slice(0, 10).map((mark) => [[mark], [mark]]),
        [['paint'], MARKS.slice(10)],
    ]),
    lines: layerSet(['smile', 'crow', 'forehead', 'bags', 'mouth', 'frown'],
        Object.keys(LINES).map((name) => [LINES[name].parts, [name]])),
    makeup: layerSet(['shadow', 'liner', 'lashes'], [
        [['shadow'], ['smoky', 'bronze', 'gold', 'peach', 'pink', 'plum', 'blue', 'green', 'glitter']],
        [['liner'], ['liner', 'wing', 'kohl', 'graphic']],
        [['lashes'], ['lashes']],
    ]),
});

/**
 * The values of a key of this module that a look wears: its layers' list when it has one for the key (only the key's
 * values, in order, once each), else its single value (or the default) as before layers.
 *
 * @param {Object|null} look Appearance.
 * @param {string} key Appearance key of this module (cheeks, marks, lines, makeup).
 * @returns {string[]}
 */
export const layerValues = (look, key) => {
    const layers = look && look.layers;
    const list = layers && typeof layers === 'object' && Array.isArray(layers[key]) ? layers[key] : null;
    if (!list) {
        const value = look ? look[key] : undefined;
        return [APPEARANCE[key].values.indexOf(value) >= 0 ? value : APPEARANCE[key].default];
    }
    return list.filter((value, i) => typeof value === 'string' && value !== 'none' &&
        APPEARANCE[key].values.indexOf(value) >= 0 && list.indexOf(value) === i);
};

/**
 * Where the features of a face are: the height (m, from the head centre) of the eyes, the nose, the
 * moustache and the mouth for a look's face layout on a head whose chin is chin below its centre.
 *
 * @param {Object|null} look Appearance (an unknown or missing facelayout is balanced).
 * @param {number} chin Depth of the chin under the head centre (m; default the round head's).
 * @returns {{eyeY: number, noseY: number, moustacheY: number, mouthY: number}}
 */
export const faceLayout = (look, chin = HEAD_CHIN) => {
    const name = look && Object.prototype.hasOwnProperty.call(FACE_LAYOUTS, look.facelayout) ? look.facelayout : 'balanced';
    const layout = FACE_LAYOUTS[name];
    // Longer heads spread the nose and the mouth a little further down, shorter ones less (half as
    // much as the chin is longer or shorter, within 10%).
    const stretch = Math.max(0.9, Math.min(1.1, 1 + ((Number(chin) || HEAD_CHIN) / HEAD_CHIN - 1) / 2));
    const nose = layout.nose * stretch;
    // A moustache covers the upper lip: under one the mouth keeps the lower place it had before the mouths moved up
    // (2026-12-15), so the moustache keeps its body (a moustache alone at least 8 mm tall).
    const moustache = look && layout.lip !== undefined && beardHas(look, MOUSTACHED, LAYERED_MOUSTACHE);
    const mouth = (moustache ? layout.lip : layout.mouth) * stretch;
    return {eyeY: layout.eye, noseY: nose, moustacheY: nose + (mouth - nose) * 0.55, mouthY: mouth};
};

/**
 * Mix two hex colours.
 *
 * @param {string} from Colour '#rrggbb'.
 * @param {string} to Colour '#rrggbb'.
 * @param {number} t 0 (from) to 1 (to).
 * @returns {string} Colour '#rrggbb'.
 */
const mix = (from, to, t) => {
    let out = '#';
    [1, 3, 5].forEach((at) => {
        const a = parseInt(String(from).slice(at, at + 2), 16) || 0;
        const b = parseInt(String(to).slice(at, at + 2), 16) || 0;
        out += Math.round(a + (b - a) * t).toString(16).padStart(2, '0');
    });
    return out;
};

/**
 * Lightness of a hex colour, 0 (black) to 1 (white), roughly as the eye sees it.
 *
 * @param {string} hex Colour '#rrggbb'.
 * @returns {number}
 */
const lightness = (hex) => {
    const channel = (at) => (parseInt(String(hex).slice(at, at + 2), 16) || 0) / 255;
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

/**
 * Lightness of a hex colour in even steps for the eye (CIE L*), 0 (black) to 100 (white): how far two colours can be told apart.
 *
 * @param {string} hex Colour '#rrggbb'.
 * @returns {number}
 */
const evenLightness = (hex) => {
    const channel = (at) => {
        const v = (parseInt(String(hex).slice(at, at + 2), 16) || 0) / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const y = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
};

/**
 * Natural lips that can be told from the skin. Rose mixed into a brown skin has the skin's own lightness, and a closed mouth
 * was lost on it: there the lips are taken further, a lighter rose brown on a brown or dark skin, where darker looks black and
 * painted, a deeper brown red on a tan one. On fair skins the difference is there already and the line between the lips is far
 * darker.
 *
 * @param {string} skin Colour '#rrggbb'.
 * @param {string} lip The natural shade so far, '#rrggbb'.
 * @returns {string} Colour '#rrggbb'.
 */
const seenLips = (skin, lip) => {
    const from = evenLightness(skin);
    // How far, and towards what: lighter on a dark skin; on a brown one less, or the mouth is seen before the face, and redder,
    // or it looks like lipstick; deeper on a tan one, less so from a lightness of 50 on, to 9 at 75.
    const [, least, towards] = [[38, 17, '#dc9a8c'], [48, 14, '#e1917f'],
        [Infinity, Math.max(9, Math.min(13, 13 - (from - 50) * 4 / 25)), '#74222a']].find(([below]) => from < below);
    let shade = lip;
    for (let t = 0.02; t <= 1 && Math.abs(evenLightness(shade) - from) < least; t += 0.02) {
        shade = mix(lip, towards, t);
    }
    return shade;
};

/**
 * A value of the appearance, or the key's default when it is missing or unknown.
 *
 * @param {Object} env FaceEnv.
 * @param {string} key Appearance key of this module.
 * @returns {string}
 */
const pick = (env, key) => {
    const value = env.look ? env.look[key] : undefined;
    return APPEARANCE[key].values.indexOf(value) >= 0 ? value : APPEARANCE[key].default;
};

/** A colour of the person's own (avatarmodel's CUSTOM_SKIN). */
const OWN_COLOUR = /^#[0-9a-f]{6}$/;

/**
 * A colour key of the look: its colour in a palette, or the person's own; '' for the names with none ("hair", "none").
 *
 * @param {Object} env FaceEnv.
 * @param {string} key APPEARANCE key.
 * @param {Object} colours name → '#rrggbb'.
 * @returns {string}
 */
const pickColour = (env, key, colours) => {
    const value = env.look ? env.look[key] : undefined;
    return typeof value === 'string' && OWN_COLOUR.test(value) ? value : colours[pick(env, key)] || '';
};

/**
 * Canvas pixels per pixel of the first face canvas.
 *
 * @param {Object} env FaceEnv.
 * @returns {number}
 */
const unit = (env) => (Number(env.width) || BASE_WIDTH) / BASE_WIDTH;

/* eslint-disable no-bitwise */
/**
 * A fixed pseudo-random sequence (the same freckles on every redraw and every machine).
 *
 * @param {number} seed Seed.
 * @returns {Function} Next number 0..1.
 */
const sequence = (seed) => {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
};
/* eslint-enable no-bitwise */

/**
 * Colours of the features of this face style.
 *
 * @param {Object} env FaceEnv.
 * @returns {Object} {ink, light, dark, skin, shade (lines on the skin), mouth (inside of an open mouth)}
 */
const palette = (env) => {
    const inks = env.inks || {light: '#ffffff', dark: '#2a211c', ink: '#2a211c'};
    const glass = inks.glass || '#37b8a8';
    // On the screen, marks of the skin (freckles, moles, patches, blush) are display graphics too: a
    // pale tint of the ink on the glass, never a skin colour.
    const skin = env.drawn ? env.skin || '#c99266' : mix(glass, inks.ink, 0.3);
    return {
        ink: inks.ink,
        light: inks.light,
        dark: inks.dark,
        glass: glass,
        skin: skin,
        // Lines on the skin: a deeper shade of it; on the screen: a softer ink line.
        shade: env.drawn ? mix(skin, '#2b1a12', lightness(skin) > 0.45 ? 0.3 : 0.4) : mix(inks.ink, glass, 0.45),
        mouth: env.drawn ? '#4a1c20' : inks.dark,
        teeth: env.drawn ? '#fbfaf6' : inks.light,
    };
};

/**
 * Where the eyes are: the canvas pixel of each eye centre, the left one first.
 *
 * @param {Object} env FaceEnv.
 * @returns {Array} [[px, py, side (-1 left, 1 right)], ...]
 */
const eyeCentres = (env) => {
    const factor = EYE_SPACING[pick(env, 'eyespace')] || 1;
    const x = env.eye.x * factor;
    return [-1, 1].map((side) => {
        const [px, py] = env.px(side * x, env.eye.y);
        return [px, py, side];
    });
};

/**
 * Run a drawing in the frame of one eye: the origin at its centre, +x towards its outer corner,
 * in pixels of the first canvas scaled by the eye feature scale.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @param {number[]} centre [px, py, side].
 * @param {number} tilt Outer corner raised (rad).
 * @param {Function} draw Draws in the frame.
 */
const inEye = (ctx, env, centre, tilt, draw) => {
    const s = env.feature.eye * unit(env);
    ctx.save();
    ctx.translate(centre[0], centre[1]);
    ctx.scale(s * centre[2], s);
    ctx.rotate(-(tilt || 0));
    draw();
    ctx.restore();
};

/**
 * The parameters of an eye shape (the first versions' shapes approximated, for lids and make-up).
 *
 * @param {string} style Eye style.
 * @returns {Object}
 */
const eyeSpec = (style) => Object.assign({w: 13, up: 9, low: 9, tilt: 0, peak: 0, iris: 7, lid: 3},
    OLD_EYES[style] || EYE_SPECS[style] || EYE_SPECS.soft);

/**
 * Path of the upper lid (from the inner to the outer corner).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} e Eye spec.
 * @param {number} lift Raise the lid by this much (px).
 * @param {boolean} start Start a new path here.
 */
const upperLid = (ctx, e, lift = 0, start = true) => {
    const p = (e.peak || 0) * e.w;
    if (start) {
        ctx.moveTo(-e.w, 0);
    }
    ctx.bezierCurveTo(-e.w * 0.5 + p, -e.up * 1.33 - lift, e.w * 0.5 + p, -e.up * 1.33 - lift, e.w, 0);
};

/**
 * Path of the whole eye opening.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} e Eye spec.
 */
const eyeOpening = (ctx, e) => {
    ctx.beginPath();
    upperLid(ctx, e);
    ctx.bezierCurveTo(e.w * 0.5, e.low * 1.33, -e.w * 0.5, e.low * 1.33, -e.w, 0);
    ctx.closePath();
};

/**
 * A point of a cubic Bézier.
 *
 * @param {number[]} a Start [x, y].
 * @param {number[]} b First control.
 * @param {number[]} c Second control.
 * @param {number[]} d End.
 * @param {number} t 0..1
 * @returns {number[]} [x, y]
 */
const bezier = (a, b, c, d, t) => {
    const u = 1 - t;
    return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]);
};

/**
 * A point of the upper lid.
 *
 * @param {Object} e Eye spec.
 * @param {number} t 0 (inner corner) to 1 (outer corner).
 * @returns {number[]} [x, y]
 */
const upperPoint = (e, t) => {
    const p = (e.peak || 0) * e.w;
    return bezier([-e.w, 0], [-e.w * 0.5 + p, -e.up * 1.33], [e.w * 0.5 + p, -e.up * 1.33], [e.w, 0], t);
};

/**
 * A point of the lower lid.
 *
 * @param {Object} e Eye spec.
 * @param {number} t 0 (inner corner) to 1 (outer corner).
 * @returns {number[]} [x, y]
 */
const lowerPoint = (e, t) => bezier([-e.w, 0], [-e.w * 0.5, e.low * 1.33], [e.w * 0.5, e.low * 1.33], [e.w, 0], t);

/**
 * Draw lashes along a lid: strokes leaning out and away from the eye towards the outer corner.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Function} at Point of the lid at t.
 * @param {number} count How many.
 * @param {number} length Length (px).
 * @param {number} up -1 up (upper lid), 1 down (lower lid).
 */
const drawLashes = (ctx, at, count, length, up) => {
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.92 : 0.5 + 0.48 * i / (count - 1);
        const [x, y] = at(t);
        // Leaning further out towards the corner.
        const lean = 0.3 + 1.1 * (t - 0.5);
        const dx = lean;
        const dy = up;
        const d = Math.hypot(dx, dy);
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx / d * length * 0.4, y + dy / d * length * 0.75, x + dx / d * length, y + dy / d * length * 0.8);
    }
    ctx.stroke();
};

/**
 * Draw the eye shadow of the make-up above an eye (before the eye itself).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} e Eye spec.
 * @param {Object} m MAKEUP entry.
 */
const drawShadow = (ctx, e, m) => {
    if (!m.shadow) {
        return;
    }
    const shadow = m.shadow;
    const p = (e.peak || 0) * e.w;
    const top = Math.max(e.up, 7) * 1.33 + 9;
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.moveTo(-e.w * 1.02, 1);
    ctx.bezierCurveTo(-e.w * 0.6 + p, -top, e.w * 0.6 + p, -top - 1, e.w * 1.25, -2);
    ctx.lineTo(e.w, 1);
    ctx.bezierCurveTo(e.w * 0.5 + p, -e.up * 1.33, -e.w * 0.5 + p, -e.up * 1.33, -e.w, 1);
    ctx.closePath();
    ctx.fill();
    // A second, deeper step of the colour close to the lid, so the shadow fades upwards.
    ctx.fillStyle = mix(shadow, '#000000', 0.18);
    ctx.beginPath();
    ctx.moveTo(-e.w * 0.8, -e.up * 0.6);
    ctx.bezierCurveTo(-e.w * 0.4 + p, -e.up * 1.33 - 4.5, e.w * 0.6 + p, -e.up * 1.33 - 4.5, e.w * 1.12, -1);
    ctx.lineTo(e.w, 1);
    ctx.bezierCurveTo(e.w * 0.5 + p, -e.up * 1.33, -e.w * 0.5 + p, -e.up * 1.33, -e.w * 0.8, -e.up * 0.6);
    ctx.closePath();
    ctx.fill();
    if (m.smudge) {
        ctx.strokeStyle = shadow;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.6, lowerPoint(e, 0.2)[1] + 1.5);
        ctx.quadraticCurveTo(0, Math.max(e.low, 3) * 1.1 + 2, e.w * 1.05, 0.5);
        ctx.stroke();
    }
};

/**
 * Draw the liner and the extra lashes of the make-up along an eye's lids (after the eye itself).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} e Eye spec.
 * @param {Object} m MAKEUP entry.
 * @param {Object} c palette().
 * @param {boolean} drawn On the skin.
 * @param {boolean} closed The eye is shut (the liner follows the shut lid).
 */
const drawLiner = (ctx, e, m, c, drawn, closed) => {
    const colour = m.colour || (drawn ? '#15100e' : c.ink);
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineCap = 'round';
    if (m.liner) {
        ctx.lineWidth = (e.lid || 3) + 2.2;
        ctx.beginPath();
        if (closed) {
            ctx.moveTo(-e.w, 0);
            ctx.quadraticCurveTo(0, 5, e.w, 0);
        } else {
            upperLid(ctx, e);
        }
        ctx.stroke();
    }
    if (m.liner === 'wing') {
        const sx = closed ? e.w * 0.6 : upperPoint(e, 0.78)[0];
        const sy = closed ? 3 : upperPoint(e, 0.78)[1];
        ctx.beginPath();
        ctx.moveTo(sx, sy - 1.5);
        ctx.lineTo(e.w * 1.5, -Math.max(e.up, 6) * 0.95 - 2);
        ctx.lineTo(e.w * 1.02, 1.6);
        ctx.closePath();
        ctx.fill();
    }
    if (m.liner === 'kohl' && !closed) {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-e.w, 0);
        ctx.bezierCurveTo(-e.w * 0.5, e.low * 1.33, e.w * 0.5, e.low * 1.33, e.w, 0);
        ctx.stroke();
    }
    if (m.lashes) {
        ctx.strokeStyle = drawn ? '#15100e' : c.ink;
        if (closed) {
            drawLashes(ctx, (t) => [-e.w + 2 * e.w * t, 5 * 4 * t * (1 - t) * 0.5 + 0.5], m.lashes, 6.5, 1);
        } else {
            drawLashes(ctx, (t) => upperPoint(e, t), m.lashes, 6.5, -1);
        }
    }
    if (m.sparkle && !closed) {
        ctx.fillStyle = '#ffffff';
        [[-e.w * 0.3, -e.up * 1.33 - 3], [e.w * 0.35, -e.up * 1.33 - 5], [e.w * 0.9, -e.up - 1]].forEach(([x, y]) => {
            ctx.beginPath();
            ctx.arc(x, y, 1.3, 0, Math.PI * 2);
            ctx.fill();
        });
    }
};

/**
 * The iris colour of one eye ('' for today's dark pupil).
 *
 * @param {Object} env FaceEnv.
 * @param {number} side -1 the eye on the left of the canvas, 1 the right one.
 * @returns {string}
 */
const irisColour = (env, side) => {
    const name = pick(env, 'eyecolor');
    if (name === 'odd') {
        return ODD_EYES[side < 0 ? 0 : 1];
    }
    return pickColour(env, 'eyecolor', EYE_COLOURS);
};

/**
 * Draw an iris (or today's pupil) with its highlight, in the eye frame.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Centre x.
 * @param {number} y Centre y.
 * @param {number} r Iris radius.
 * @param {string} colour Iris colour ('' for a plain pupil of radius r).
 * @param {Object} c palette().
 * @param {number} side Mirror of the frame (keeps the highlight on the same side for both eyes).
 * @param {Object} options {shine, sparkle, pupil (plain pupil radius)}
 */
/**
 * Where the eyes look (env.gaze), each part clamped to -1..1: [x across the canvas (+ to its right), y (+ down)].
 *
 * @param {Object} env FaceEnv.
 * @returns {number[]}
 */
const gazeOf = (env) => {
    const g = Array.isArray(env.gaze) ? env.gaze : [0, 0];
    return [0, 1].map((i) => Math.max(-1, Math.min(1, Number(g[i]) || 0)));
};

const drawIris = (ctx, x, y, r, colour, c, side, options = {}) => {
    if (colour) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = mix(colour, '#000000', 0.4);
        ctx.lineWidth = Math.max(1, r * 0.16);
        ctx.stroke();
        ctx.fillStyle = mix(colour, '#000000', 0.82);
        ctx.beginPath();
        ctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.fillStyle = c.dark;
        ctx.beginPath();
        ctx.arc(x, y, options.pupil || r, 0, Math.PI * 2);
        ctx.fill();
    }
    const shine = options.shine || Math.max(1.6, r * 0.3);
    ctx.fillStyle = c.light === c.ink ? c.light : '#ffffff';
    ctx.beginPath();
    ctx.arc(x + side * r * 0.4, y - r * 0.4, shine, 0, Math.PI * 2);
    ctx.fill();
    if (options.sparkle) {
        ctx.beginPath();
        ctx.arc(x - side * r * 0.35, y + r * 0.42, shine * 0.5, 0, Math.PI * 2);
        ctx.fill();
    }
};

/**
 * Draw one eye of the first versions' shapes (dots, round, almond, sleepy) or the beads, as they
 * were, with an iris when an eye colour is chosen. Drawn in the canvas frame scaled about the eye.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} env FaceEnv.
 * @param {string} style Eye style.
 * @param {number[]} centre [px, py, side].
 * @param {Object} c palette().
 */
const drawOldEye = (ctx, env, style, centre, c) => {
    const [px, py, side] = centre;
    const colour = irisColour(env, side);
    const s = env.feature.eye * unit(env);
    // Where the eyes look: the pupil or iris moves inside the eye; a dot or a bead moves a little.
    const [gx, gy] = gazeOf(env);
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(s, s);
    if (style === 'round') {
        ctx.fillStyle = c.light;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        drawIris(ctx, gx * 4.5, 1 + gy * 4, colour ? 7.5 : 6.5, colour, c, 1, {shine: 2.2});
    } else if (style === 'almond') {
        ctx.fillStyle = c.light;
        ctx.beginPath();
        ctx.ellipse(0, 0, 15, 8, -side * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.clip();
        drawIris(ctx, gx * 7, gy * 2, colour ? 6.8 : 5.5, colour, c, 1, {shine: colour ? 1.9 : 0.01});
        ctx.restore();
    } else if (style === 'sleepy') {
        ctx.fillStyle = c.light;
        ctx.beginPath();
        ctx.ellipse(0, 2, 13, 9, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        if (colour) {
            ctx.save();
            ctx.clip();
            drawIris(ctx, gx * 5, 4.5 + gy * 1.5, 6.5, colour, c, 1, {shine: 1.6});
            ctx.restore();
        }
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, 2);
        ctx.lineTo(14, 2);
        ctx.stroke();
    } else if (style === 'beads') {
        ctx.translate(gx * 2.5, gy * 2.5);
        // eslint-disable-next-line no-nested-ternary
        ctx.fillStyle = colour ? (env.drawn ? mix(colour, '#000000', 0.35) : colour) : c.ink;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(2.6, -2.6, 2.3, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Dots: today's look; an eye colour tints them.
        ctx.translate(gx * 2.5, gy * 2.5);
        // eslint-disable-next-line no-nested-ternary
        ctx.fillStyle = colour ? (env.drawn ? mix(colour, '#000000', 0.3) : colour) : c.ink;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 13, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
};

/**
 * Draw one eye of the shapes made from parameters (EYE_SPECS), in the eye frame.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} env FaceEnv.
 * @param {Object} e Eye spec.
 * @param {number} side -1 the eye on the left of the canvas, 1 the right one.
 * @param {Object} c palette().
 */
const drawShapedEye = (ctx, env, e, side, c) => {
    const colour = irisColour(env, side);
    // The visible opening: under a heavy or hooded lid the top of the eye is cut off.
    const cutY = e.cut ? -e.up * 1.0 * (1 - e.cut) : null;
    ctx.save();
    eyeOpening(ctx, e);
    ctx.fillStyle = c.light;
    ctx.save();
    ctx.clip();
    if (cutY !== null) {
        ctx.beginPath();
        ctx.moveTo(-e.w - 2, cutY + 2.5);
        ctx.quadraticCurveTo(0, cutY - 1.5, e.w + 2, cutY + 1);
        ctx.lineTo(e.w + 2, 40);
        ctx.lineTo(-e.w - 2, 40);
        ctx.closePath();
        ctx.clip();
    }
    ctx.fillRect(-e.w - 2, -40, e.w * 2 + 4, 80);
    // The iris sits a little high under the lid, as eyes do.
    // eslint-disable-next-line no-nested-ternary
    const irisY = e.low < 0 ? -e.up * 0.35 : (e.cut ? -e.up * 0.05 + 1 : -e.up * 0.12 + 0.5);
    // Where the eyes look: the iris moves inside the opening (this frame is mirrored for the eye on the left).
    const [gx, gy] = gazeOf(env);
    drawIris(ctx, gx * side * Math.max(0, e.w - e.iris) * 0.7, irisY + gy * e.up * 0.3, e.iris, colour, c, side,
        {shine: e.shine, sparkle: e.sparkle, pupil: e.iris * 0.98});
    ctx.restore();
    ctx.strokeStyle = c.ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // The upper lid line: along the lid, or along the heavy lid's edge.
    ctx.lineWidth = e.lid;
    ctx.beginPath();
    if (cutY !== null) {
        ctx.moveTo(-e.w, 0.5);
        ctx.quadraticCurveTo(-e.w * 0.85, cutY + 1.5, -e.w * 0.5, cutY + 1.2);
        ctx.quadraticCurveTo(0, cutY - 1.2, e.w * 0.6, cutY + 1);
        ctx.quadraticCurveTo(e.w * 0.95, cutY + 2, e.w, 0);
    } else {
        upperLid(ctx, e);
    }
    ctx.stroke();
    if (e.lower) {
        ctx.lineWidth = e.lower;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.8, lowerPoint(e, 0.1)[1]);
        ctx.bezierCurveTo(-e.w * 0.35, e.low * 1.33, e.w * 0.5, e.low * 1.33, e.w, 0);
        ctx.stroke();
    }
    if (e.crease) {
        // The lid crease: a thinner line above the lid, closer to it at the corners.
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const p = (e.peak || 0) * e.w;
        const top = (cutY !== null ? Math.max(-cutY, 3) : e.up * 1.33) + e.crease;
        ctx.moveTo(-e.w * 0.7, -e.up * 0.55 - e.crease * 0.5);
        ctx.bezierCurveTo(-e.w * 0.3 + p, -top - 1, e.w * 0.55 + p, -top - 0.5, e.w * 1.04, -e.crease * 0.25);
        ctx.stroke();
    }
    if (e.hood) {
        // The hooding fold that comes down over the outer part of the lid.
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.55, -e.up * 1.05 - 3);
        ctx.bezierCurveTo(0, -e.up * 1.3 - 3, e.w * 0.85, -e.up * 0.9 - 1, e.w * 1.12, 1.5);
        ctx.stroke();
    }
    if (e.fold) {
        // The inner-corner fold over the start of the lid.
        ctx.lineWidth = e.lid * 0.8;
        ctx.beginPath();
        ctx.moveTo(-e.w - 1.2, 1.2);
        ctx.quadraticCurveTo(-e.w * 0.9, -e.up * 0.9, -e.w * 0.35, -e.up * 1.12);
        ctx.stroke();
    }
    if (e.deep) {
        // A shadow under the brow bone.
        ctx.strokeStyle = env.drawn ? mix(c.shade, c.skin, 0.2) : c.shade;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.95, -e.up * 1.0);
        ctx.bezierCurveTo(-e.w * 0.45, -e.up * 2.05, e.w * 0.55, -e.up * 2.05, e.w * 1.12, -e.up * 0.75);
        ctx.stroke();
        ctx.strokeStyle = c.ink;
    }
    if (e.lash) {
        drawLashes(ctx, (t) => upperPoint(e, t), e.lash, 5, -1);
    }
    if (e.lowlash) {
        drawLashes(ctx, (t) => lowerPoint(e, t), e.lowlash, 3.2, 1);
    }
    ctx.restore();
};

/** First versions' eyes drawn as they were on the skin too (the cartoon group); the others are drawn with lids. */
const CARTOON_EYES = Object.freeze(['dots', 'beads']);

/** Iris sizes of the first versions' eye shapes when drawn with lids on the skin (px). */
const OLD_IRIS = Object.freeze({round: 8, almond: 7, sleepy: 6.5});

/**
 * Colours of an eye drawn on the skin: the white (warmed by the skin), its shade under the lid, the lash line, the
 * crease and the lower lid (shades of the skin, never black), the inner corner.
 *
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 * @returns {Object}
 */
const eyeInks = (env, c) => {
    const white = mix('#fbf8f3', c.skin, 0.1);
    const lash = mix('#1b1311', pickColour(env, 'browcolor', HAIR_HEX) || env.hair || '#3b2a20', 0.15);
    return {
        white: white,
        shade: mix(white, c.skin, 0.55),
        lash: lash,
        fold: mix(c.skin, '#2b1a12', lightness(c.skin) > 0.45 ? 0.2 : 0.28),
        lower: mix(c.skin, '#2b1a12', lightness(c.skin) > 0.45 ? 0.26 : 0.34),
        corner: mix(c.skin, '#c8706c', 0.45),
    };
};

/**
 * An iris drawn on the skin: a dark rim, the colour lighter towards the middle in opaque rings, fibres, the pupil and
 * two highlights (the larger up towards the light, on the same side for both eyes).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Centre x.
 * @param {number} y Centre y.
 * @param {number} r Radius.
 * @param {string} colour Iris colour ('' for the classic dark brown).
 * @param {number} side Mirror of the frame.
 * @param {Object} e Eye spec (shine, sparkle).
 */
const drawRealIris = (ctx, x, y, r, colour, side, e) => {
    const base = colour || '#4a2e22';
    const steps = [[1, mix(base, '#000000', 0.55)], [0.9, mix(base, '#000000', 0.25)], [0.75, base],
        [0.55, mix(base, '#ffffff', 0.12)]];
    steps.forEach(([k, fill]) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r * k, 0, Math.PI * 2);
        ctx.fill();
    });
    // Fibres from the pupil out.
    ctx.strokeStyle = mix(base, '#ffffff', 0.28);
    ctx.lineWidth = Math.max(0.5, r * 0.07);
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
        const a = i * Math.PI * 2 / 14 + 0.2;
        ctx.moveTo(x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48);
        ctx.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    }
    ctx.stroke();
    ctx.fillStyle = '#120d0c';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x + side * r * 0.36, y - r * 0.38, e.shine || Math.max(1.4, r * 0.27), (e.shine || Math.max(1.4, r * 0.27)) * 0.85,
        0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mix('#ffffff', base, 0.25);
    ctx.beginPath();
    ctx.arc(x - side * r * 0.34, y + r * 0.36, Math.max(0.7, r * (e.sparkle ? 0.15 : 0.1)), 0, Math.PI * 2);
    ctx.fill();
};

/**
 * The lash line of an upper lid drawn on the skin: a band along the lid, thin at the inner corner and thickest
 * towards the outer one, ending in a small flick past it.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Function} at Point of the lid at t (0 inner, 1 outer).
 * @param {number} width Thickest width (px).
 */
const lashLine = (ctx, at, width) => {
    const n = 18;
    const top = [];
    const bottom = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const [x, y] = at(t);
        const w = width * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.12)), 0.8));
        top.push([x, y - w * 0.75]);
        bottom.push([x, y + w * 0.25]);
    }
    const [ex, ey] = at(1);
    ctx.beginPath();
    ctx.moveTo(bottom[0][0], bottom[0][1]);
    top.forEach(([x, y]) => ctx.lineTo(x, y));
    // The flick: out and a little up past the outer corner.
    ctx.lineTo(ex + width * 0.9, ey - width * 1.0);
    for (let i = n; i >= 0; i--) {
        ctx.lineTo(bottom[i][0], bottom[i][1]);
    }
    ctx.closePath();
    ctx.fill();
};

/**
 * Draw one eye on the skin with lids: the white shaded under the upper lid, an iris that looks where the person looks,
 * the lash line, the crease and the lower lid in shades of the skin, a pink inner corner.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in the eye frame).
 * @param {Object} env FaceEnv.
 * @param {Object} e Eye spec.
 * @param {number} side -1 left, 1 right.
 * @param {Object} c palette().
 */
const drawLidEye = (ctx, env, e, side, c) => {
    const k = eyeInks(env, c);
    const colour = irisColour(env, side);
    const cutY = e.cut ? -e.up * 1.0 * (1 - e.cut) : null;
    ctx.save();
    eyeOpening(ctx, e);
    ctx.save();
    ctx.clip();
    if (cutY !== null) {
        ctx.beginPath();
        ctx.moveTo(-e.w - 2, cutY + 2.5);
        ctx.quadraticCurveTo(0, cutY - 1.5, e.w + 2, cutY + 1);
        ctx.lineTo(e.w + 2, 40);
        ctx.lineTo(-e.w - 2, 40);
        ctx.closePath();
        ctx.clip();
    }
    ctx.fillStyle = k.white;
    ctx.fillRect(-e.w - 2, -40, e.w * 2 + 4, 80);
    // The corners a little darker.
    ctx.fillStyle = mix(k.white, c.skin, 0.3);
    [-1, 1].forEach((end) => {
        ctx.beginPath();
        ctx.ellipse(end * e.w, 0.5, e.w * 0.22, e.up, 0, 0, Math.PI * 2);
        ctx.fill();
    });
    // eslint-disable-next-line no-nested-ternary
    const irisY = e.low < 0 ? -e.up * 0.35 : (e.cut ? -e.up * 0.05 + 1 : -e.up * 0.12 + 0.5);
    const [gx, gy] = gazeOf(env);
    const ix = gx * side * Math.max(0, e.w - e.iris) * 0.7;
    const iy = irisY + gy * e.up * 0.3;
    drawRealIris(ctx, ix, iy, e.iris, colour, side, e);
    // The shadow of the upper lid across the white and the iris.
    const lid = () => {
        ctx.beginPath();
        if (cutY !== null) {
            ctx.moveTo(-e.w - 2, cutY + 2.5);
            ctx.quadraticCurveTo(0, cutY - 1.5, e.w + 2, cutY + 1);
        } else {
            upperLid(ctx, e, 0);
        }
    };
    ctx.lineWidth = Math.max(2.2, e.up * 0.55);
    ctx.strokeStyle = k.shade;
    lid();
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(ix, iy, e.iris, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = mix(colour || '#4a2e22', '#000000', 0.45);
    lid();
    ctx.stroke();
    ctx.restore();
    // The inner corner.
    ctx.fillStyle = k.corner;
    ctx.beginPath();
    ctx.ellipse(-e.w + 1.6, 0.6, 1.8, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // The lower lid: a thin line in a shade of the skin, fading out before the inner corner.
    ctx.strokeStyle = k.lower;
    ctx.lineWidth = Math.max(0.9, (e.lower || 1.4) * 0.75);
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
        const [x, y] = lowerPoint(e, 0.15 + 0.85 * i / 12);
        if (i === 0) {
            ctx.moveTo(x, y + 0.4);
        } else {
            ctx.lineTo(x, y + 0.4);
        }
    }
    ctx.stroke();
    // The crease, the hood and the fold: shades of the skin.
    ctx.strokeStyle = k.fold;
    if (e.crease) {
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        const p = (e.peak || 0) * e.w;
        const top = (cutY !== null ? Math.max(-cutY, 3) : e.up * 1.33) + e.crease;
        ctx.moveTo(-e.w * 0.7, -e.up * 0.55 - e.crease * 0.5);
        ctx.bezierCurveTo(-e.w * 0.3 + p, -top - 1, e.w * 0.55 + p, -top - 0.5, e.w * 1.04, -e.crease * 0.25);
        ctx.stroke();
    }
    if (e.hood) {
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.55, -e.up * 1.05 - 3);
        ctx.bezierCurveTo(0, -e.up * 1.3 - 3, e.w * 0.85, -e.up * 0.9 - 1, e.w * 1.12, 1.5);
        ctx.stroke();
    }
    if (e.deep) {
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-e.w * 0.95, -e.up * 1.0);
        ctx.bezierCurveTo(-e.w * 0.45, -e.up * 2.05, e.w * 0.55, -e.up * 2.05, e.w * 1.12, -e.up * 0.75);
        ctx.stroke();
    }
    // The lash line along the lid's edge (or the heavy lid's).
    ctx.fillStyle = k.lash;
    ctx.strokeStyle = k.lash;
    const width = Math.max(1.8, e.lid * 0.85);
    if (cutY !== null) {
        lashLine(ctx, (t) => {
            const x = -e.w + 2 * e.w * t;
            return [x, cutY + 1 + (1 - Math.pow(Math.abs(t - 0.5) * 2, 2)) * -1.2 + Math.pow(Math.abs(t - 0.5) * 2, 3) *
                (-cutY - 1)];
        }, width);
    } else {
        lashLine(ctx, (t) => upperPoint(e, t), width);
    }
    if (e.fold) {
        ctx.strokeStyle = k.fold;
        ctx.lineWidth = e.lid * 0.6;
        ctx.beginPath();
        ctx.moveTo(-e.w - 1.2, 1.2);
        ctx.quadraticCurveTo(-e.w * 0.9, -e.up * 0.9, -e.w * 0.35, -e.up * 1.12);
        ctx.stroke();
        ctx.strokeStyle = k.lash;
    }
    if (e.lash) {
        drawLashes(ctx, (t) => upperPoint(e, t), e.lash, 5, -1);
    }
    if (e.lowlash) {
        drawLashes(ctx, (t) => lowerPoint(e, t), e.lowlash, 3.2, 1);
    }
    ctx.restore();
};

/**
 * The eye make-up a look wears: one MAKEUP entry, or for a list worn together the shadow's, the liner's line (and its
 * colour) over it, then the lashes.
 *
 * @param {Object|null} look Appearance.
 * @returns {Object|null} MAKEUP-like spec, or null (none).
 */
const makeupSpec = (look) => {
    const names = layerValues(look, 'makeup').filter((name) => MAKEUP[name]);
    if (names.length < 2) {
        return names.length ? MAKEUP[names[0]] : null;
    }
    const slot = (value) => LAYERS.makeup.values[value][0];
    const merged = {};
    names.filter((name) => slot(name) === 'shadow').forEach((name) => Object.assign(merged, MAKEUP[name]));
    names.filter((name) => slot(name) === 'liner').forEach((name) => {
        merged.liner = MAKEUP[name].liner;
        if (MAKEUP[name].colour) {
            merged.colour = MAKEUP[name].colour;
        }
    });
    names.filter((name) => slot(name) === 'lashes').forEach((name) => {
        merged.lashes = MAKEUP[name].lashes;
    });
    return merged;
};

/**
 * Draw the eyes open.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @returns {boolean} true (every style is drawn here).
 */
export const drawEyes = (ctx, env) => {
    const style = pick(env, 'eyes');
    const c = palette(env);
    const m = makeupSpec(env.look);
    const e = eyeSpec(style);
    eyeCentres(env).forEach((centre) => {
        if (m) {
            inEye(ctx, env, centre, e.tilt, () => drawShadow(ctx, e, m));
        }
        if (env.drawn && CARTOON_EYES.indexOf(style) < 0) {
            // On the skin: with lids, the first versions' round, almond and sleepy eyes too.
            const lidded = OLD_EYES[style] ? Object.assign({}, e, {iris: OLD_IRIS[style] || 7, lower: 1.4}) : e;
            inEye(ctx, env, centre, lidded.tilt, () => drawLidEye(ctx, env, lidded, centre[2], c));
        } else if (OLD_EYES[style]) {
            drawOldEye(ctx, env, style, centre, c);
        } else {
            inEye(ctx, env, centre, e.tilt, () => drawShapedEye(ctx, env, e, centre[2], c));
        }
        if (m) {
            inEye(ctx, env, centre, e.tilt, () => drawLiner(ctx, e, m, c, env.drawn, false));
        }
    });
    return true;
};

/**
 * Draw the eyes shut, for a blink: the lid of each eye's shape (with its lashes and make-up).
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @returns {boolean} true.
 */
export const drawClosedEyes = (ctx, env) => {
    const style = pick(env, 'eyes');
    const c = palette(env);
    const m = makeupSpec(env.look);
    const e = eyeSpec(style);
    const old = !!OLD_EYES[style];
    eyeCentres(env).forEach((centre) => {
        inEye(ctx, env, centre, old ? 0 : e.tilt, () => {
            if (m) {
                drawShadow(ctx, e, m);
            }
            const lidded = env.drawn && CARTOON_EYES.indexOf(style) < 0;
            ctx.strokeStyle = lidded ? eyeInks(env, c).lash : c.ink;
            ctx.lineCap = 'round';
            // Today's blink for the first versions' eyes; the shape's own width for the others; on the skin a lash
            // line as thin as the open eye's.
            const w = old && !lidded ? 13 : e.w;
            // eslint-disable-next-line no-nested-ternary
            ctx.lineWidth = lidded ? Math.max(1.8, e.lid * 0.85) : (old ? 4 : Math.max(3.4, e.lid));
            ctx.beginPath();
            ctx.moveTo(-w, 0);
            ctx.quadraticCurveTo(0, 6, w, 0);
            ctx.stroke();
            if (!old && (e.lash || e.lowlash)) {
                drawLashes(ctx, (t) => [-w + 2 * w * t, 6 * t * (1 - t) + 0.5], (e.lash || 3), 4, 1);
            }
            if (m) {
                drawLiner(ctx, Object.assign({}, e, {w: w}), m, c, env.drawn, true);
            }
        });
    });
    return true;
};

/**
 * The brow colour: the hair colour (or the chosen one), deepened a little on the skin; on the face
 * screen the display's ink, like every line there.
 *
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 * @returns {string}
 */
const browColour = (env, c) => {
    const hair = pickColour(env, 'browcolor', HAIR_HEX) || env.hair || '#5d3a1a';
    return env.drawn ? mix(hair, '#1a1210', 0.18) : c.ink;
};

/**
 * Points of a brow along its curve with the width at each (in the eye frame).
 *
 * @param {Object} b BROW_SPECS entry.
 * @param {number} count Number of points.
 * @returns {Array} [[x, y, width, t], ...]
 */
const browPoints = (b, count) => {
    const list = [];
    const [ix, iy] = b.inner;
    const [mx, my] = b.peak;
    const [ox, oy] = b.outer;
    // The peak's place along the brow (by x).
    const pt = (mx - ix) / ((ox - ix) || 1);
    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        let x;
        let y;
        if (b.corner) {
            // Two straight pieces meeting at the peak.
            const k = t < pt ? t / pt : (t - pt) / (1 - pt);
            x = t < pt ? ix + (mx - ix) * k : mx + (ox - mx) * k;
            y = t < pt ? iy + (my - iy) * k : my + (oy - my) * k;
        } else {
            // A quadratic through the peak.
            const cx = 2 * mx - (ix + ox) / 2;
            const cy = 2 * my - (iy + oy) / 2;
            x = (1 - t) * (1 - t) * ix + 2 * (1 - t) * t * cx + t * t * ox;
            y = (1 - t) * (1 - t) * iy + 2 * (1 - t) * t * cy + t * t * oy;
        }
        const width = t < pt ? b.t[0] + (b.t[1] - b.t[0]) * (t / (pt || 1))
            : b.t[1] + (b.t[2] - b.t[1]) * ((t - pt) / ((1 - pt) || 1));
        list.push([x, y, width, t]);
    }
    return list;
};

/**
 * Fill a brow (or a piece of it) as a band of varying width round its curve.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Array} points browPoints() (a run of them).
 * @param {boolean} square Square ends.
 */
const fillBand = (ctx, points, square) => {
    if (points.length < 2) {
        return;
    }
    const normal = (i) => {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(points.length - 1, i + 1)];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const d = Math.hypot(dx, dy) || 1;
        return [-dy / d, dx / d];
    };
    ctx.beginPath();
    points.forEach((p, i) => {
        const [nx, ny] = normal(i);
        const x = p[0] + nx * p[2] / 2;
        const y = p[1] + ny * p[2] / 2;
        if (i === 0) {
            ctx.moveTo(x, y);
        } else {
            ctx.lineTo(x, y);
        }
    });
    for (let i = points.length - 1; i >= 0; i--) {
        const [nx, ny] = normal(i);
        ctx.lineTo(points[i][0] - nx * points[i][2] / 2, points[i][1] - ny * points[i][2] / 2);
    }
    ctx.closePath();
    ctx.fill();
    if (!square) {
        // Rounded ends.
        [points[0], points[points.length - 1]].forEach((p) => {
            ctx.beginPath();
            ctx.arc(p[0], p[1], p[2] / 2, 0, Math.PI * 2);
            ctx.fill();
        });
    }
};

/** The first versions' brows as shapes, for drawing them with hairs on the skin (same place and width). */
const OLD_BROW_SPECS = Object.freeze({
    thin: {inner: [-13, -19], peak: [0, -20], outer: [14, -21], t: [3.2, 3, 2.2]},
    thick: {inner: [-13, -19], peak: [0, -20], outer: [14, -21], t: [7.4, 7, 5.2]},
    arched: {inner: [-13, -17], peak: [1, -22], outer: [14, -16], t: [4.8, 4.5, 3]},
});

/**
 * A brow on the skin: a soft base a little wider than the brow in a mix of its colour and the skin, the brow in its
 * colour, then hairs along it (brushed up at the inner end, lying out along the rest), so the edge is soft and the brow
 * has texture.
 *
 * @param {CanvasRenderingContext2D} ctx Context (eye frame).
 * @param {Array} points browPoints().
 * @param {string} colour Brow colour.
 * @param {string} skin Skin colour.
 * @param {boolean} square Square ends.
 */
const hairBrow = (ctx, points, colour, skin, square) => {
    ctx.fillStyle = mix(colour, skin, 0.55);
    fillBand(ctx, points.map((p) => [p[0], p[1], p[2] + 1.6, p[3]]), square);
    ctx.fillStyle = mix(colour, skin, 0.2);
    fillBand(ctx, points.map((p) => [p[0], p[1], p[2] * 0.8, p[3]]), square);
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let i = 0; i < points.length - 1; i++) {
        const [x0, y0, w0, t0] = points[i];
        const [x1, y1] = points[i + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const d = Math.hypot(dx, dy) || 1;
        // Up at the inner end, turning to lie along the brow.
        const up = Math.max(0, 1 - t0 * 4) * 0.7;
        const hx = (dx / d) * (1 - up) + 0.25 * up;
        const hy = (dy / d) * (1 - up) - 1 * up;
        const hl = Math.hypot(hx, hy) || 1;
        for (let j = 0; j < 3; j++) {
            const off = (j - 1) * w0 * 0.3;
            const sx = x0 + (-dy / d) * off + dx * j / 3;
            const sy = y0 + (dx / d) * off + dy * j / 3 + w0 * 0.15;
            const len = Math.max(1.4, w0 * 0.55);
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + hx / hl * len, sy + hy / hl * len);
        }
    }
    ctx.stroke();
};

/**
 * Draw the brows.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @returns {boolean} true.
 */
export const drawBrows = (ctx, env) => {
    const style = pick(env, 'brows');
    if (style === 'none') {
        return true;
    }
    const c = palette(env);
    const colour = browColour(env, c);
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineCap = 'round';
    const centres = eyeCentres(env);
    const plain = BROW_SPECS[style] && !BROW_SPECS[style].hairs && !BROW_SPECS[style].dash && !BROW_SPECS[style].gap;
    if (env.drawn && (OLD_BROW_SPECS[style] || plain)) {
        // On the skin: with a soft edge and hairs.
        const b = OLD_BROW_SPECS[style] || BROW_SPECS[style];
        const points = browPoints(b, 16);
        centres.forEach((centre) => inEye(ctx, env, centre, 0, () => hairBrow(ctx, points, colour, c.skin, !!b.square)));
        if (style === 'joined') {
            drawJoin(ctx, env, centres, b, colour);
        }
        return true;
    }
    if (OLD_BROWS[style]) {
        // The first versions' brows, in the same place and width.
        centres.forEach((centre) => inEye(ctx, env, centre, 0, () => {
            ctx.lineWidth = OLD_BROWS[style];
            ctx.beginPath();
            if (style === 'arched') {
                ctx.moveTo(-13, -17);
                ctx.quadraticCurveTo(2, -27, 14, -16);
            } else {
                ctx.moveTo(-13, -19);
                ctx.lineTo(14, -21);
            }
            ctx.stroke();
        }));
        return true;
    }
    const b = BROW_SPECS[style];
    const points = browPoints(b, 16);
    centres.forEach((centre) => inEye(ctx, env, centre, 0, () => {
        if (b.dash) {
            // Thinning brows: short strokes with gaps.
            for (let i = 0; i + 2 < points.length; i += 3) {
                fillBand(ctx, points.slice(i, i + 2), false);
            }
        } else if (b.gap) {
            fillBand(ctx, points.filter((p) => p[3] <= b.gap[0]), false);
            fillBand(ctx, points.filter((p) => p[3] >= b.gap[1]), false);
        } else if (b.hairs) {
            // A lighter base, then hair strokes brushed up and out.
            ctx.fillStyle = env.drawn ? mix(colour, c.skin, 0.3) : mix(colour, c.glass, 0.3);
            fillBand(ctx, points, false);
            ctx.strokeStyle = colour;
            ctx.lineWidth = style === 'bushy' ? 1.9 : 1.5;
            ctx.beginPath();
            points.forEach((p, i) => {
                const lean = style === 'feathered' ? 1.6 + p[3] * 1.4 : 1.4 + p[3];
                const length = p[2] * (style === 'bushy' ? 0.8 : 0.75);
                [-0.3, 0.25].forEach((off, k) => {
                    if ((i + k) % 2 === 0) {
                        const x = p[0] + off * 2.2;
                        const y = p[1] + p[2] * 0.45;
                        ctx.moveTo(x, y);
                        ctx.lineTo(x + lean * length * 0.5 + 1.2, y - length);
                    }
                });
            });
            ctx.stroke();
        } else {
            fillBand(ctx, points, !!b.square);
        }
    }));
    if (style === 'joined') {
        drawJoin(ctx, env, centres, b, colour);
    }
    return true;
};

/**
 * The light bridge of joined brows between the inner ends, across the top of the nose.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} env FaceEnv.
 * @param {Array} centres eyeCentres().
 * @param {Object} b BROW_SPECS entry.
 * @param {string} colour Brow colour.
 */
const drawJoin = (ctx, env, centres, b, colour) => {
    const s = env.feature.eye * unit(env);
    const [lx, ly] = centres[0];
    const [rx] = centres[1];
    const ix = -b.inner[0] * s;
    const y = ly + b.inner[1] * s;
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineWidth = b.t[0] * s * 0.32;
    ctx.beginPath();
    ctx.moveTo(lx + ix, y);
    ctx.quadraticCurveTo((lx + rx) / 2, y + 1.5 * s, rx - ix, y);
    ctx.stroke();
};

/**
 * Draw the nose of a face drawn on the skin: soft lines in a shade of the skin.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @returns {boolean} true.
 */
export const drawNose = (ctx, env) => {
    const style = pick(env, 'nose');
    if (style === 'none') {
        return true;
    }
    const c = palette(env);
    const [nx, ny] = env.px(0, env.noseY);
    const s = env.feature.nose * unit(env);
    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(s, s);
    ctx.strokeStyle = mix(c.skin, '#000000', 0.35);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    /**
     * Two nostrils.
     *
     * @param {number} x Distance from the middle.
     * @param {number} y Height.
     * @param {number} r Size.
     */
    const nostrils = (x, y, r) => {
        [-1, 1].forEach((k) => {
            ctx.moveTo(k * x + r, y);
            ctx.ellipse(k * x, y, r, r * 0.7, 0, 0, Math.PI * 2);
        });
        ctx.fill();
        ctx.beginPath();
    };
    switch (style) {
        case 'round':
            ctx.arc(0, 0, 8, Math.PI * 0.1, Math.PI * 0.9);
            break;
        case 'pointed':
            // Shaped as a nose now (buildFeatures3D()): the line under it as a straight nose's.
            ctx.moveTo(-6, 2);
            ctx.quadraticCurveTo(0, 6.5, 6, 2);
            break;
        case 'button':
            ctx.arc(0, 1, 4.5, Math.PI * 0.15, Math.PI * 0.85);
            ctx.stroke();
            ctx.beginPath();
            nostrils(3.4, 4.4, 1.4);
            break;
        case 'snub':
            ctx.moveTo(-6, 2);
            ctx.quadraticCurveTo(0, 6, 6, 2);
            ctx.stroke();
            ctx.beginPath();
            nostrils(3.6, 2.6, 1.9);
            break;
        case 'upturned':
            ctx.moveTo(-1, -12);
            ctx.quadraticCurveTo(1, -4, 4, 0);
            ctx.moveTo(-6, 3);
            ctx.quadraticCurveTo(0, 6, 6, 3);
            ctx.stroke();
            ctx.beginPath();
            nostrils(3.4, 3, 1.6);
            break;
        case 'straight':
            ctx.moveTo(-2, -15);
            ctx.lineTo(-2, 0);
            ctx.moveTo(-7, 2);
            ctx.quadraticCurveTo(0, 7, 7, 2);
            break;
        case 'long':
            ctx.moveTo(-2, -19);
            ctx.lineTo(-1.5, 2);
            ctx.moveTo(-6.5, 4);
            ctx.quadraticCurveTo(0, 9, 6.5, 4);
            break;
        case 'narrow':
            ctx.moveTo(-1.5, -15);
            ctx.lineTo(-1.5, 1);
            ctx.moveTo(-4.5, 3);
            ctx.quadraticCurveTo(0, 6.5, 4.5, 3);
            break;
        case 'wide':
            ctx.moveTo(-10, 0);
            ctx.quadraticCurveTo(-12, 5, -6, 5);
            ctx.moveTo(10, 0);
            ctx.quadraticCurveTo(12, 5, 6, 5);
            ctx.moveTo(-4, 6);
            ctx.quadraticCurveTo(0, 7.5, 4, 6);
            break;
        case 'broad':
            ctx.moveTo(-12, -1);
            ctx.quadraticCurveTo(-14, 5, -7, 5.5);
            ctx.moveTo(12, -1);
            ctx.quadraticCurveTo(14, 5, 7, 5.5);
            ctx.moveTo(-5, 6.5);
            ctx.quadraticCurveTo(0, 8.5, 5, 6.5);
            ctx.stroke();
            ctx.beginPath();
            nostrils(5.5, 4.5, 2.2);
            break;
        case 'aquiline':
            ctx.moveTo(-2, -17);
            ctx.quadraticCurveTo(3, -9, 1, -2);
            ctx.lineTo(4, 4);
            ctx.lineTo(-4, 4);
            break;
        case 'roman':
            ctx.moveTo(-2.5, -18);
            ctx.lineTo(1, -1);
            ctx.lineTo(5, 3.5);
            ctx.moveTo(-6, 3);
            ctx.quadraticCurveTo(-1, 6.5, 5, 3.5);
            break;
        case 'bulb':
            ctx.arc(0, 0, 7.5, Math.PI * 0.05, Math.PI * 0.95);
            ctx.moveTo(-9, -1);
            ctx.quadraticCurveTo(-11.5, 4, -7, 5.5);
            ctx.moveTo(9, -1);
            ctx.quadraticCurveTo(11.5, 4, 7, 5.5);
            break;
        default:
            // Small: today's.
            ctx.arc(0, 0, 5, Math.PI * 0.15, Math.PI * 0.85);
    }
    ctx.stroke();
    ctx.restore();
    return true;
};

/**
 * Points of a mouth drawn as a line (in the mouth frame: origin at the mouth, today's pixels).
 *
 * @param {string} style Mouth style.
 * @returns {number[][]} [[x, y], ...] from left to right.
 */
const mouthLine = (style) => {
    const list = [];
    /**
     * Points of an arc.
     *
     * @param {number} cx Centre x.
     * @param {number} cy Centre y.
     * @param {number} r Radius.
     * @param {number} a0 Start angle.
     * @param {number} a1 End angle.
     */
    const arc = (cx, cy, r, a0, a1) => {
        for (let i = 0; i <= 16; i++) {
            const a = a0 + (a1 - a0) * i / 16;
            list.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
    };
    /**
     * Points of a cubic Bézier.
     *
     * @param {number[]} a Start.
     * @param {number[]} b Control.
     * @param {number[]} c Control.
     * @param {number[]} d End.
     */
    const curve = (a, b, c, d) => {
        for (let i = 0; i <= 16; i++) {
            list.push(bezier(a, b, c, d, i / 16));
        }
    };
    switch (style) {
        case 'soft':
            arc(0, -22, 32, Math.PI * 0.66, Math.PI * 0.34);
            break;
        case 'wide':
            arc(0, -26, 38, Math.PI * 0.76, Math.PI * 0.24);
            break;
        case 'neutral':
            curve([-16, 2.5], [-6, 4], [6, 4], [16, 2.5]);
            break;
        case 'serious':
            arc(0, 52, 50, Math.PI * 1.4, Math.PI * 1.6);
            break;
        case 'smirk':
            curve([-15, 4], [-3, 7], [9, 5], [18, -3]);
            break;
        case 'thin':
            curve([-18, 2], [-7, 5], [7, 5], [18, 2]);
            break;
        case 'cat':
            // Two small bows under the line (y grows downwards), like a cat's mouth.
            arc(-6.5, 1, 6.5, Math.PI, 0);
            list.pop();
            arc(6.5, 1, 6.5, Math.PI, 0);
            break;
        default:
            // Smile and tongue: today's smile.
            arc(0, -14, 26, Math.PI * 0.78, Math.PI * 0.22);
    }
    return list;
};

/**
 * Fill lips round a mouth line: a fuller lower lip and an upper lip with a bow.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number[][]} line mouthLine().
 * @param {number} top Upper lip thickness.
 * @param {number} bottom Lower lip thickness.
 */
const fillLipsRound = (ctx, line, top, bottom) => {
    const n = line.length;
    const shape = (t) => Math.pow(Math.sin(Math.PI * t), 0.6);
    ctx.beginPath();
    line.forEach((p, i) => {
        const t = i / (n - 1);
        const bow = 1 - 0.38 * Math.exp(-Math.pow((t - 0.5) / 0.07, 2));
        const y = p[1] - top * shape(t) * bow;
        if (i === 0) {
            ctx.moveTo(p[0] - 1, p[1]);
        }
        ctx.lineTo(p[0], y);
    });
    for (let i = n - 1; i >= 0; i--) {
        const t = i / (n - 1);
        ctx.lineTo(line[i][0], line[i][1] + bottom * shape(t));
    }
    ctx.closePath();
    ctx.fill();
};

/**
 * Stroke a mouth line.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number[][]} line mouthLine().
 */
const strokeLine = (ctx, line) => {
    ctx.beginPath();
    line.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.stroke();
};

/**
 * The path of a mouth open in a "D" (a grin): flat top, round bottom.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} spec MOUTH_SPECS entry.
 */
const grinPath = (ctx, spec) => {
    ctx.beginPath();
    ctx.moveTo(-spec.w, -1);
    ctx.quadraticCurveTo(0, spec.top + 1, spec.w, -1);
    ctx.bezierCurveTo(spec.w * 0.7, spec.depth, -spec.w * 0.7, spec.depth, -spec.w, -1);
    ctx.closePath();
};

/**
 * Draw teeth inside the current clip: an upper row, a lower row, a gap or braces.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} spec MOUTH_SPECS entry (teeth, lower, gap, braces).
 * @param {number} top Top of the opening.
 * @param {number} bottom Bottom of the opening.
 * @param {number} w Half width.
 * @param {Object} c palette().
 */
const drawTeeth = (ctx, spec, top, bottom, w, c) => {
    const height = Math.min(spec.teeth || 5, (bottom - top) * 0.6);
    ctx.fillStyle = c.teeth;
    ctx.fillRect(-w - 2, top - 2, w * 2 + 4, height + 2);
    if (spec.lower) {
        ctx.fillRect(-w - 2, bottom - Math.min(spec.lower, (bottom - top) * 0.3), w * 2 + 4, 6);
    }
    if (spec.gap) {
        ctx.fillStyle = c.mouth;
        ctx.fillRect(-1.8, top - 2, 3.6, height + 2);
    }
    if (spec.braces) {
        ctx.fillStyle = '#9aa5ae';
        ctx.fillRect(-w - 2, top + height * 0.45, w * 2 + 4, 1.3);
        for (let x = -w + 4; x < w - 2; x += 5) {
            ctx.fillRect(x - 1.1, top + height * 0.45 - 1, 2.2, 3.2);
        }
    }
};

/**
 * How far a look's mouth reaches (BASE_WIDTH px, before the feature scale): half its width and how low its lower lip goes
 * under the mouth's height, closed, and opened wide in speech. A beard's hair begins there (avatarhair).
 *
 * @param {Object} look Appearance.
 * @returns {{half: number, low: number, openhalf: number, openlow: number}}
 */
export const mouthReach = (look) => {
    const style = look && Object.prototype.hasOwnProperty.call(MOUTH_SPECS, look.mouth) ? look.mouth : 'smile';
    const spec = MOUTH_SPECS[style];
    // As drawMouth() draws each kind, with its lips and outline.
    const reach = {openhalf: 22 * spec.open + 3.5, openlow: 17 + (spec.kind === 'lips' ? 6 : 4)};
    if (spec.kind === 'teeth') {
        // The bottom of grinPath()'s curve, its lips a quarter bigger.
        return {...reach, half: spec.w * 1.12 + 1, low: (spec.depth * 0.75 - 0.25) * 1.25 + 1.5};
    }
    if (spec.kind === 'lips') {
        return {...reach, half: spec.w + 1, low: spec.bottom * 1.09 + 1.2};
    }
    if (spec.kind === 'oh') {
        return {...reach, half: 11, low: 16};
    }
    const line = mouthLine(style);
    const lips = look && (LIP_COLOURS[look.lips] || OWN_COLOUR.test(look.lips)) ? 7 : 5.8;
    return {...reach, half: Math.max(...line.map((p) => Math.abs(p[0]))) + 2,
        // (A tongue hangs over the beard.)
        low: Math.max(...line.map((p) => p[1])) + lips};
};

/**
 * Draw the mouth: the chosen mouth closed, or speaking (open > 0: the opening grows with the voice,
 * so the lips move).
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @param {number} open 0 (closed) to 1.
 * @returns {boolean} true.
 */
// eslint-disable-next-line complexity
export const drawMouth = (ctx, env, open) => {
    const style = pick(env, 'mouth');
    const spec = MOUTH_SPECS[style];
    const c = palette(env);
    const lipname = pick(env, 'lips');
    const gloss = lipname === 'gloss';
    // Lip colour: the chosen one; full lips and a pout in a natural shade of the skin.
    let lip = pickColour(env, 'lips', LIP_COLOURS);
    if (!lip && (gloss || spec.kind === 'lips') && env.drawn) {
        lip = seenLips(c.skin, mix(c.skin, '#9c3f4a', lightness(c.skin) > 0.45 ? 0.38 : 0.3));
    }
    // On the skin every mouth has lips (in a natural shade of the skin unless a colour is chosen), drawn with a line
    // of the lips' colour rather than black; the cat's mouth stays a line.
    let natural = false;
    if (!lip && env.drawn && style !== 'cat') {
        lip = seenLips(c.skin, mix(c.skin, '#9c3f4a', lightness(c.skin) > 0.45 ? 0.26 : 0.22));
        natural = true;
    }
    const [mx, my] = env.px(0, env.mouthY);
    const s = env.feature.mouth * unit(env);
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(s, s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (open > 0) {
        // Speaking: a rounded opening (today's size times the mouth's width), lips round it.
        const rx = (15 + 7 * open) * spec.open;
        const ry = 3 + 10 * open;
        const cx = spec.shift || 0;
        const cy = 4;
        if (lip) {
            ctx.fillStyle = lip;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx + 3.5, ry + (spec.kind === 'lips' ? 6 : 4), 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = c.mouth;
        ctx.fill();
        if (spec.kind === 'teeth' || spec.tongue) {
            ctx.save();
            ctx.clip();
            if (spec.kind === 'teeth') {
                drawTeeth(ctx, spec, cy - ry, cy + ry, rx, c);
            }
            if (spec.tongue) {
                ctx.fillStyle = '#e46b7b';
                ctx.beginPath();
                ctx.ellipse(cx + 2, cy + ry, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = lip ? mix(lip, '#000000', 0.4) : c.ink;
        ctx.lineWidth = lip ? 2.4 : 5;
        ctx.stroke();
        ctx.restore();
        return true;
    }
    const linecolour = lip ? mix(lip, '#000000', 0.45) : c.ink;
    if (spec.kind === 'teeth') {
        if (lip) {
            ctx.fillStyle = lip;
            ctx.save();
            ctx.translate(0, 1);
            ctx.scale(1.12, 1.25);
            grinPath(ctx, spec);
            ctx.restore();
            ctx.fill();
        }
        grinPath(ctx, spec);
        ctx.fillStyle = c.mouth;
        ctx.fill();
        ctx.save();
        ctx.clip();
        drawTeeth(ctx, spec, 0, spec.depth * 0.75, spec.w, c);
        ctx.restore();
        grinPath(ctx, spec);
        ctx.strokeStyle = linecolour;
        ctx.lineWidth = 4;
        ctx.stroke();
    } else if (spec.kind === 'lips') {
        // Full lips: an upper lip with a bow and a round lower lip, the mouth line between.
        const w = spec.w;
        ctx.beginPath();
        ctx.moveTo(-w, 1);
        ctx.bezierCurveTo(-w * 0.7, -spec.top * 0.4, -w * 0.45, -spec.top * 1.15, -w * 0.18, -spec.top);
        ctx.quadraticCurveTo(0, -spec.top * 0.55, w * 0.18, -spec.top);
        ctx.bezierCurveTo(w * 0.45, -spec.top * 1.15, w * 0.7, -spec.top * 0.4, w, 1);
        ctx.bezierCurveTo(w * 0.6, spec.bottom * 1.45, -w * 0.6, spec.bottom * 1.45, -w, 1);
        ctx.closePath();
        if (lip) {
            ctx.fillStyle = lip;
            ctx.fill();
            ctx.strokeStyle = mix(lip, '#000000', 0.3);
            ctx.lineWidth = 1.6;
            ctx.stroke();
        } else {
            ctx.strokeStyle = c.ink;
            ctx.lineWidth = 2.6;
            ctx.stroke();
        }
        ctx.strokeStyle = lip ? mix(lip, '#000000', 0.5) : c.ink;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-w * 0.92, 1);
        ctx.quadraticCurveTo(0, 3, w * 0.92, 1);
        ctx.stroke();
    } else if (spec.kind === 'oh') {
        if (lip) {
            ctx.fillStyle = lip;
            ctx.beginPath();
            ctx.ellipse(0, 3, 10.5, 12.5, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(0, 3, 7, 9, 0, 0, Math.PI * 2);
        ctx.fillStyle = c.mouth;
        ctx.fill();
        ctx.strokeStyle = linecolour;
        ctx.lineWidth = lip ? 2.4 : 4.5;
        ctx.stroke();
    } else {
        const line = mouthLine(style);
        if (lip) {
            // eslint-disable-next-line no-nested-ternary
            const top = style === 'thin' ? (natural ? 2.2 : 3) : (natural ? 3.6 : 4.6);
            // eslint-disable-next-line no-nested-ternary
            const bottom = style === 'thin' ? (natural ? 3 : 4) : (natural ? 5 : 6.5);
            ctx.fillStyle = lip;
            fillLipsRound(ctx, line, top, bottom);
        }
        if (spec.tongue) {
            ctx.fillStyle = '#e46b7b';
            ctx.beginPath();
            ctx.moveTo(-2, 8);
            ctx.bezierCurveTo(-2, 24, 15, 24, 15, 6);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = c.ink;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(6.5, 10);
            ctx.lineTo(6.5, 16);
            ctx.stroke();
        }
        ctx.strokeStyle = linecolour;
        // eslint-disable-next-line no-nested-ternary
        ctx.lineWidth = lip ? (natural ? 2.2 : 2.6) : ({smile: 6, tongue: 6, wide: 6, soft: 5.5, thin: 3.4, cat: 4.5}[style] || 5);
        strokeLine(ctx, line);
        if (style === 'wide' || style === 'smirk') {
            // Small marks at the corners (both, or the raised one).
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            const end = line[line.length - 1];
            ctx.moveTo(end[0] - 1, end[1] - 4);
            ctx.quadraticCurveTo(end[0] + 3, end[1] - 1, end[0] + 1, end[1] + 3);
            if (style === 'wide') {
                const start = line[0];
                ctx.moveTo(start[0] + 1, start[1] - 4);
                ctx.quadraticCurveTo(start[0] - 3, start[1] - 1, start[0] - 1, start[1] + 3);
            }
            ctx.stroke();
        }
    }
    if (gloss && lip) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(-5, spec.kind === 'lips' ? 5 : 6, 3, 1.3, -0.2, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
    return true;
};

/**
 * Draw an ellipse of blush as opaque steps of colour (soft at the edge, as the face cuts out any
 * pixel under half opacity).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Centre x.
 * @param {number} y Centre y.
 * @param {number} rx Half width.
 * @param {number} ry Half height.
 * @param {string} base Colour under it (skin, or the screen).
 * @param {string} colour Blush colour.
 * @param {number} strength How much of the colour at the middle (0..1).
 */
const blushSpot = (ctx, x, y, rx, ry, base, colour, strength) => {
    [[1, 0.4], [0.75, 0.7], [0.48, 1]].forEach(([size, k]) => {
        ctx.fillStyle = mix(base, colour, strength * k);
        ctx.beginPath();
        ctx.ellipse(x, y, rx * size, ry * size, 0, 0, Math.PI * 2);
        ctx.fill();
    });
};

/**
 * A soft spot of shade on the skin in many opaque steps, so its edge does not show (the face drawn on the skin is lit
 * as the head is, so a step of the skin's own colour matches the skin round it).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Centre x.
 * @param {number} y Centre y.
 * @param {number} rx Half width.
 * @param {number} ry Half height.
 * @param {string} base Skin colour.
 * @param {string} colour Shade colour.
 * @param {number} strength Share of the shade in the middle (0..1).
 */
const softSpot = (ctx, x, y, rx, ry, base, colour, strength) => {
    // Sixteen fine steps, the first a sixteenth: with eight, the outer edge showed (a dark ring round the eyes on dark
    // skin).
    for (let i = 0; i < 16; i++) {
        const size = 1 - i * 0.045;
        ctx.fillStyle = mix(base, colour, strength * Math.pow((i + 1) / 16, 1.5));
        ctx.beginPath();
        ctx.ellipse(x, y, rx * size, ry * size, 0, 0, Math.PI * 2);
        ctx.fill();
    }
};

/** Facial hair with a moustache over the upper lip (not stubble): faceLayout() keeps the mouth lower under it. */
const MOUSTACHED = Object.freeze(['moustache', 'pencil', 'chevron', 'handlebar', 'walrus', 'horseshoe', 'goatee', 'vandyke',
    'circle', 'boxed', 'full', 'long']);

/** Facial hair (avatarhair BEARDS) that grows between the nose and the mouth. */
const BEARD_OVER_LIP = Object.freeze(['stubble', 'heavystubble', 'moustache', 'pencil', 'chevron', 'handlebar', 'walrus',
    'horseshoe', 'goatee', 'vandyke', 'circle', 'boxed', 'full', 'long']);

/** Facial hair that grows under the lower lip. */
const BEARD_UNDER_LIP = Object.freeze(['stubble', 'heavystubble', 'soulpatch', 'goatee', 'vandyke', 'circle', 'boxed',
    'full', 'long']);

/**
 * Facial hair worn with others (a design's layers.beard) that has a moustache: only the moustaches, since a chin or beard
 * style in a list leaves out its own (avatarhair buildBeard()).
 */
const LAYERED_MOUSTACHE = Object.freeze(['moustache', 'pencil', 'chevron', 'handlebar', 'walrus', 'horseshoe']);

/** Facial hair worn with others that grows between the nose and the mouth: the moustaches and stubble. */
const LAYERED_OVER_LIP = Object.freeze(['stubble', 'heavystubble', ...LAYERED_MOUSTACHE]);

/**
 * Whether a look's facial hair has any of some styles: with a list of styles worn together (layers.beard), any of
 * them in the layered list; else its single style in the list of single styles.
 *
 * @param {Object|null} look Appearance.
 * @param {string[]} single The styles that count when worn alone (look.beard).
 * @param {string[]} layered The styles that count in a list worn together.
 * @returns {boolean}
 */
const beardHas = (look, single, layered) => {
    const layers = look && look.layers;
    if (layers && typeof layers === 'object' && Array.isArray(layers.beard)) {
        return layers.beard.some((style) => typeof style === 'string' && layered.indexOf(style) >= 0);
    }
    return !!look && single.indexOf(look.beard) >= 0;
};

/**
 * Subtle shading of a face drawn on the skin: the eyes sit in soft sockets, the nose and the lower lip cast soft
 * shadows.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 */
const drawShading = (ctx, env, c) => {
    // Half as deep on the darkest skin as on the lightest: on dark skin the same mix read as dark patches round the eyes.
    const shade = mix(c.skin, '#2b1a12', 0.3 + 0.3 * lightness(c.skin));
    const s = env.feature.eye * unit(env);
    const socket = 0.12 * (0.45 + 0.55 * lightness(c.skin));
    eyeCentres(env).forEach(([x, y]) => softSpot(ctx, x, y - 2 * s, 21 * s, 14 * s, c.skin, shade, socket));
    // The face is drawn in front of the facial hair and the spots are opaque: none where the hair grows.
    // In a list worn together a chin or beard style has no moustache: under the lip only.
    if (pick(env, 'nose') !== 'none' && !beardHas(env.look, BEARD_OVER_LIP, LAYERED_OVER_LIP)) {
        const n = env.feature.nose * unit(env);
        const [nx, ny] = env.px(0, env.noseY);
        softSpot(ctx, nx, ny + 8 * n, 11 * n, 4.5 * n, c.skin, shade, 0.2);
    }
    if (!beardHas(env.look, BEARD_UNDER_LIP, BEARD_UNDER_LIP)) {
        const m = env.feature.mouth * unit(env);
        const [mx, my] = env.px(0, env.mouthY);
        softSpot(ctx, mx, my + 13 * m, 13 * m, 4 * m, c.skin, shade, 0.12);
    }
};

/**
 * Draw a small star or heart (face paint, sticker cheeks).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {string} kind 'star' or 'heart'.
 * @param {number} x Centre x.
 * @param {number} y Centre y.
 * @param {number} r Size.
 */
const drawSymbol = (ctx, kind, x, y, r) => {
    ctx.beginPath();
    if (kind === 'star') {
        for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 5;
            const d = i % 2 === 0 ? r : r * 0.45;
            if (i === 0) {
                ctx.moveTo(x + d * Math.cos(a), y + d * Math.sin(a));
            } else {
                ctx.lineTo(x + d * Math.cos(a), y + d * Math.sin(a));
            }
        }
    } else {
        ctx.moveTo(x, y + r * 0.9);
        ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.15, x, y - r * 0.35);
        ctx.bezierCurveTo(x + r * 0.6, y - r * 1.15, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
    }
    ctx.closePath();
    ctx.fill();
};

/**
 * Draw the cheeks: each style worn (layerValues()), in order.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 */
const drawCheeks = (ctx, env, c) => layerValues(env.look, 'cheeks').forEach((style) => drawCheek(ctx, env, c, style));

/**
 * Draw one style of cheeks: blush, sun on the nose, a glow, dimples, anime hatching, hearts or stars.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 * @param {string} style Cheeks value.
 */
const drawCheek = (ctx, env, c, style) => {
    if (style === 'none') {
        return;
    }
    const k = unit(env);
    const base = env.drawn ? c.skin : c.glass;
    const colour = BLUSH[style] || BLUSH.pink;
    const [ex, ey] = env.px(env.eye.x * 0.98, env.eye.y);
    const [cx] = env.px(0, 0);
    const dx = ex - cx;
    const y = ey + 30 * k;
    [-1, 1].forEach((side) => {
        const x = cx + side * dx * 1.02;
        ctx.save();
        if (style === 'dimples') {
            const [, my] = env.px(0, env.mouthY);
            ctx.strokeStyle = c.shade;
            ctx.lineWidth = 2.2 * k;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.lineWidth = 3 * k;
            ctx.arc(cx + side * 38 * k, my + 2 * k, 5 * k, side < 0 ? Math.PI * 0.55 : -Math.PI * 0.45,
                side < 0 ? Math.PI * 1.45 : Math.PI * 0.45);
            ctx.stroke();
        } else if (style === 'hatch') {
            ctx.strokeStyle = env.drawn ? mix(c.skin, colour, 0.7) : colour;
            ctx.lineWidth = 2.2 * k;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.lineWidth = 3 * k;
            [-8, 0, 8].forEach((o) => {
                ctx.moveTo(x + (o - 3.5) * k, y + 6 * k);
                ctx.lineTo(x + (o + 3.5) * k, y - 6 * k);
            });
            ctx.stroke();
        } else if (style === 'hearts' || style === 'stars') {
            ctx.fillStyle = colour;
            drawSymbol(ctx, style === 'hearts' ? 'heart' : 'star', x, y, 10 * k);
        } else if (style === 'sunkissed') {
            blushSpot(ctx, x, y - 2 * k, 21 * k, 11 * k, base, colour, env.drawn ? 0.45 : 0.6);
        } else if (style === 'glow') {
            blushSpot(ctx, x + side * 4 * k, y - 7 * k, 18 * k, 7 * k, base, colour, env.drawn ? 0.5 : 0.4);
        } else {
            blushSpot(ctx, x + side * 2 * k, y, 21 * k, 12 * k, base, colour, env.drawn ? 0.5 : 0.62);
        }
        ctx.restore();
    });
    if (style === 'sunkissed') {
        // Across the bridge of the nose too.
        blushSpot(ctx, cx, ey + 10 * k, 15 * k, 6 * k, base, colour, env.drawn ? 0.45 : 0.6);
    }
};

/**
 * Draw freckles: dots spread over the nose, the cheeks (and the forehead and chin when dense).
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 */
const drawFreckles = (ctx, env, c) => {
    const spec = FRECKLES[pick(env, 'freckles')];
    if (!spec) {
        return;
    }
    const k = unit(env);
    const [cx] = env.px(0, 0);
    const [ex, ey] = env.px(env.eye.x, env.eye.y);
    const dx = ex - cx;
    const areas = {
        nose: {x: cx, y: ey + 9 * k, rx: 18 * k, ry: 7 * k},
        cheeks: {x: dx, y: ey + 27 * k, rx: 22 * k, ry: 9 * k, both: true},
        forehead: {x: cx, y: ey - 38.5 * k, rx: 26 * k, ry: 3.5 * k},
        chin: {x: cx, y: env.px(0, env.mouthY)[1] + 24 * k, rx: 14 * k, ry: 5 * k},
    };
    ctx.fillStyle = env.drawn ? mix(c.skin, '#5a2c12', lightness(c.skin) > 0.45 ? 0.36 : 0.45) : c.skin;
    const next = sequence(7919);
    for (let i = 0; i < spec.count; i++) {
        const area = areas[spec.areas[i % spec.areas.length]];
        // An even spread over the ellipse (square root of the radius).
        const a = next() * Math.PI * 2;
        const d = Math.sqrt(next());
        const r = spec.size * k * (0.7 + 0.6 * next());
        let x = area.x + Math.cos(a) * d * area.rx;
        const y = area.y + Math.sin(a) * d * area.ry;
        if (area.both) {
            x = cx + (i % 4 < 2 ? -1 : 1) * (area.x + Math.cos(a) * d * area.rx);
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
};

/**
 * The lines a look wears: one LINES entry, or for a list worn together the parts of them all at the widest width.
 *
 * @param {Object|null} look Appearance.
 * @returns {Object|null} {parts, width}, or null (none).
 */
const linesSpec = (look) => {
    const specs = layerValues(look, 'lines').map((name) => LINES[name]).filter(Boolean);
    if (specs.length < 2) {
        return specs[0] || null;
    }
    const parts = [];
    specs.forEach((spec) => spec.parts.forEach((part) => {
        if (parts.indexOf(part) < 0) {
            parts.push(part);
        }
    }));
    return {parts: parts, width: Math.max(...specs.map((spec) => spec.width))};
};

/**
 * Draw age and expression lines.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 */
const drawLines = (ctx, env, c) => {
    const spec = linesSpec(env.look);
    if (!spec) {
        return;
    }
    const k = unit(env);
    const [cx] = env.px(0, 0);
    const centres = eyeCentres(env);
    const [, ey] = centres[0];
    const [, ny] = env.px(0, env.noseY);
    const [, my] = env.px(0, env.mouthY);
    const eye = env.feature.eye * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    spec.parts.forEach((part) => {
        if (part === 'forehead') {
            // Two lines 42 and 37.5 px above the eyes (where the top of the first canvas was).
            [-42, -37.5].forEach((up, i) => {
                const w = (i === 0 ? 26 : 20) * k;
                const y = ey + up * k;
                ctx.moveTo(cx - w, y + 1.2 * k);
                ctx.quadraticCurveTo(cx, y - 1.6 * k, cx + w, y + 1.2 * k);
            });
        } else if (part === 'frown') {
            [-1, 1].forEach((side) => {
                ctx.moveTo(cx + side * 4 * k, ey - 22 * k);
                ctx.lineTo(cx + side * 3 * k, ey - 12 * k);
            });
        }
        centres.forEach(([px, py, side]) => {
            if (part === 'crow') {
                const x = px + side * 18 * eye;
                [-0.5, 0, 0.5].forEach((a) => {
                    ctx.moveTo(x, py + a * 4 * k);
                    ctx.lineTo(x + side * Math.cos(a) * 11 * k, py + a * 4 * k + Math.sin(a) * 9 * k);
                });
            } else if (part === 'bags') {
                ctx.moveTo(px - 10 * eye, py + 12 * eye);
                ctx.quadraticCurveTo(px + side * 1 * eye, py + 17 * eye, px + 10 * eye, py + 12 * eye);
            } else if (part === 'smile') {
                ctx.moveTo(cx + side * 22 * k, ny + 1 * k);
                ctx.bezierCurveTo(cx + side * 33 * k, ny + 8 * k, cx + side * 39 * k, my - 4 * k, cx + side * 39 * k, my + 8 * k);
            } else if (part === 'mouth') {
                ctx.moveTo(cx + side * 31 * k, my + 9 * k);
                ctx.quadraticCurveTo(cx + side * 34 * k, my + 19 * k, cx + side * 31 * k, my + 28 * k);
            }
        });
    });
    if (env.drawn) {
        // On the shaded face a line is a soft fold: a broad shade of the skin, then a narrower, deeper core (still
        // reading at a few metres), never a drawn stroke.
        const dark = lightness(c.skin) > 0.45 ? 1 : 1.2;
        [[spec.width + 3.2, 0.12], [spec.width + 1.6, 0.22], [spec.width * 0.6 + 0.6, 0.34]].forEach(([w, depth]) => {
            ctx.strokeStyle = mix(c.skin, '#1e100a', depth * dark);
            ctx.lineWidth = w * k;
            ctx.stroke();
        });
        return;
    }
    ctx.strokeStyle = c.shade;
    ctx.lineWidth = (spec.width + 1.1) * k;
    ctx.stroke();
};

/**
 * Draw the marks on the skin: each mark worn (layerValues()), in order.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 */
const drawMarks = (ctx, env, c) => layerValues(env.look, 'marks').forEach((style) => drawMark(ctx, env, c, style));

/**
 * Draw one mark on the skin: moles, a birthmark, lighter patches, a scar, a forehead dot or face paint.
 *
 * @param {CanvasRenderingContext2D} ctx Context (in canvas pixels).
 * @param {Object} env FaceEnv.
 * @param {Object} c palette().
 * @param {string} style Marks value.
 */
// eslint-disable-next-line complexity
const drawMark = (ctx, env, c, style) => {
    if (style === 'none' || MARKS.indexOf(style) < 0) {
        return;
    }
    const k = unit(env);
    const [cx] = env.px(0, 0);
    const [lx, ly] = eyeCentres(env)[0];
    const [rx] = eyeCentres(env)[1];
    const [, ny] = env.px(0, env.noseY);
    const [, my] = env.px(0, env.mouthY);
    const mole = env.drawn ? mix(c.skin, '#24140c', 0.62) : c.shade;
    /**
     * One mole.
     *
     * @param {number} x Canvas x.
     * @param {number} y Canvas y.
     * @param {number} r Radius (px of the first canvas).
     */
    const dot = (x, y, r) => {
        ctx.fillStyle = mole;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.45 * k, 0, Math.PI * 2);
        ctx.fill();
    };
    ctx.lineCap = 'round';
    switch (style) {
        case 'mole':
            dot(lx + 8 * k, ly + 36 * k, 2.4);
            break;
        case 'molecheek':
            dot(rx + 4 * k, ny + 12 * k, 2.6);
            break;
        case 'beauty':
            dot(cx + 22 * k, my - 9 * k, 2.3);
            break;
        case 'chin':
            dot(cx - 9 * k, my + 21 * k, 2.4);
            break;
        case 'nosemole':
            dot(cx + 9 * k, ny - 4 * k, 2);
            break;
        case 'cluster':
            dot(lx - 2 * k, ly + 34 * k, 1.9);
            dot(lx + 6 * k, ly + 40 * k, 1.6);
            dot(lx - 6 * k, ly + 43 * k, 2.1);
            break;
        case 'birthmark': {
            const colour = env.drawn ? mix(c.skin, '#7a3a2a', 0.42) : c.shade;
            ctx.fillStyle = colour;
            ctx.beginPath();
            ctx.ellipse(rx - 4 * k, ny + 12 * k, 13 * k, 9 * k, 0.5, 0, Math.PI * 2);
            ctx.moveTo(rx + 15 * k, ny + 4 * k);
            ctx.ellipse(rx + 8 * k, ny + 4 * k, 7 * k, 5.5 * k, 0.2, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case 'patches': {
            // Lighter patches of skin (vitiligo), round an eye and a corner of the mouth.
            ctx.fillStyle = env.drawn ? mix(c.skin, '#f3dccb', 0.42) : c.skin;
            ctx.beginPath();
            ctx.ellipse(rx + 12 * k, ly + 4 * k, 34 * k, 26 * k, 0.4, 0, Math.PI * 2);
            ctx.moveTo(rx + 30 * k, ly + 36 * k);
            ctx.ellipse(rx + 18 * k, ly + 36 * k, 12 * k, 9 * k, 0, 0, Math.PI * 2);
            ctx.moveTo(cx - 14 * k, my + 10 * k);
            ctx.ellipse(cx - 28 * k, my + 8 * k, 14 * k, 11 * k, -0.3, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case 'scar':
            ctx.strokeStyle = env.drawn ? mix(c.skin, '#b0606a', 0.35) : c.shade;
            ctx.lineWidth = 3 * k;
            ctx.beginPath();
            ctx.moveTo(lx - 10 * k, ly + 24 * k);
            ctx.lineTo(lx + 10 * k, ly + 44 * k);
            [0.3, 0.55, 0.8].forEach((t) => {
                const sx = lx - 10 * k + 20 * k * t;
                const sy = ly + 24 * k + 20 * k * t;
                ctx.moveTo(sx - 3.5 * k, sy + 3.5 * k);
                ctx.lineTo(sx + 3.5 * k, sy - 3.5 * k);
            });
            ctx.stroke();
            break;
        case 'bindi':
            ctx.fillStyle = '#c8102e';
            ctx.beginPath();
            ctx.arc(cx, ly - 13 * k, 4.6 * k, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'star':
            ctx.fillStyle = '#2f86e0';
            drawSymbol(ctx, 'star', rx + 20 * k, ly + 26 * k, 10 * k);
            break;
        case 'heart':
            ctx.fillStyle = '#e2335c';
            drawSymbol(ctx, 'heart', lx - 14 * k, ly + 28 * k, 9.5 * k);
            break;
        case 'whiskers':
            ctx.strokeStyle = env.drawn ? '#2a211c' : c.ink;
            ctx.lineWidth = 2 * k;
            ctx.beginPath();
            [-1, 1].forEach((side) => {
                [-5, 0, 5].forEach((o) => {
                    ctx.moveTo(cx + side * 20 * k, ny + 10 * k + o * 0.5 * k);
                    ctx.lineTo(cx + side * 44 * k, ny + 6 * k + o * 1.4 * k);
                });
            });
            ctx.stroke();
            ctx.fillStyle = ctx.strokeStyle;
            ctx.beginPath();
            ctx.ellipse(cx, ny + 1 * k, 4 * k, 3 * k, 0, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'stripes':
            [-1, 1].forEach((side) => {
                ['#1e63c9', '#f4f4f2'].forEach((colour, i) => {
                    ctx.fillStyle = colour;
                    const x = cx + side * (34 + i * 7) * k;
                    ctx.beginPath();
                    ctx.moveTo(x - 2.5 * k, ny + 2 * k);
                    ctx.lineTo(x + 2.5 * k, ny + 2 * k);
                    ctx.lineTo(x + 2.5 * k + side * 3 * k, ny + 30 * k);
                    ctx.lineTo(x - 2.5 * k + side * 3 * k, ny + 30 * k);
                    ctx.closePath();
                    ctx.fill();
                });
            });
            break;
        default:
            break;
    }
};

/**
 * Draw the skin details under the features: cheeks, freckles, lines and marks.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv.
 * @returns {boolean} true.
 */
export const drawSkin = (ctx, env) => {
    const c = palette(env);
    ctx.save();
    if (env.drawn) {
        // A faint wash of the skin colour over the whole canvas, far under the material's cut-out
        // (half opacity), so it never shows; it only gives the transparent pixels the skin's colour,
        // so the texture's filtering blends the edges of the lines into skin instead of into black.
        ctx.fillStyle = mix(c.skin, '#000000', 0.08);
        ctx.globalAlpha = 0.12;
        ctx.fillRect(0, 0, env.width, env.height);
        ctx.globalAlpha = 1;
        drawShading(ctx, env, c);
    }
    drawCheeks(ctx, env, c);
    drawFreckles(ctx, env, c);
    drawLines(ctx, env, c);
    drawMarks(ctx, env, c);
    ctx.restore();
    return true;
};

/**
 * Stubble is drawn by the first version (or the hair module): nothing here.
 *
 * @returns {boolean} false.
 */
export const drawStubble = () => false;

/**
 * Turn the winding of a geometry's triangles (after mirroring it), so its outside stays outside.
 *
 * @param {Object} geometry THREE.BufferGeometry with an index.
 */
const flipWinding = (geometry) => {
    const index = geometry.index;
    for (let i = 0; i + 2 < index.count; i += 3) {
        const b = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, b);
    }
    index.needsUpdate = true;
};

/**
 * Smooth step from 0 (at or below edge0) to 1 (at or above edge1).
 *
 * @param {number} edge0 Start.
 * @param {number} edge1 End.
 * @param {number} value Value.
 * @returns {number}
 */
const smooth = (edge0, edge1, value) => {
    const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
};

/**
 * The geometry of a nose of the new shapes: a sphere reshaped into a nose (bottom at y = 0, the tip
 * forwards along -Z), its back sunk into the face.
 *
 * @param {Object} THREE three.js.
 * @param {Object} n NOSE_SPECS entry.
 * @returns {Object} THREE.BufferGeometry
 */
const noseGeometry = (THREE, n) => {
    const geometry = new THREE.SphereGeometry(1, 18, 14);
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
        const sx = position.getX(i);
        const sy = position.getY(i);
        const sz = position.getZ(i);
        const ring = Math.hypot(sx, sz);
        const cx = ring > 1e-6 ? sx / ring : 0;
        const cz = ring > 1e-6 ? sz / ring : 0;
        const t = (sy + 1) / 2;
        // Rounded at the bottom (under the tip) and at the top (where the bridge meets the brow).
        const bottom = t < n.tip ? Math.sqrt(Math.max(0, 1 - Math.pow((n.tip - t) / n.tip, 2))) : 1;
        const top = t > 0.86 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) : 1;
        const round = Math.min(bottom, top);
        // From the tip up to the bridge: straight (scoop 1), scooped (> 1) or full (< 1).
        const along = t <= n.tip ? 0 : (t - n.tip) / (1 - n.tip);
        const bulb = 1 + (n.bulb || 0) * Math.exp(-Math.pow((t - n.tip) / 0.13, 2));
        const proj = (n.bridge + (n.proj - n.bridge) * Math.pow(1 - along, n.scoop || 1)) * bulb +
            (n.hook || 0) * Math.exp(-Math.pow((t - 0.6) / 0.14, 2));
        const width = (n.w + (n.bw - n.w) * smooth(n.tip, 0.9, t)) * bulb;
        // The wings of the nostrils swell at the sides of the lower part (not at the front), with a soft crease above
        // them where they meet the bridge.
        const side = 1 - Math.max(0, -cz);
        const wing = 0.42 * Math.exp(-Math.pow((t - n.tip * 0.75) / 0.11, 2)) * side;
        const crease = 0.14 * Math.exp(-Math.pow((t - n.tip - 0.17) / 0.05, 2)) * side;
        const x = cx * width * round * (1 + wing - crease);
        const z = cz < 0 ? cz * proj * round : cz * 0.016 * round;
        // The tip turned up (or down): the front of the lower part lifts.
        const lift = (n.up || 0) * 0.006 * Math.max(0, -cz) * (1 - smooth(n.tip, 0.7, t)) * round;
        position.setXYZ(i, x, t * n.len + lift, z);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * The geometry of one ear of the new shapes (the right one, at the origin, facing +X): an oval
 * with a hollow outer side, a lobe or a pointed top, its front edge turned out from the head.
 *
 * @param {Object} THREE three.js.
 * @param {Object} e EAR_SPECS entry.
 * @returns {Object} THREE.BufferGeometry
 */
const earGeometry = (THREE, e) => {
    const geometry = new THREE.SphereGeometry(1, 16, 12);
    const position = geometry.attributes.position;
    const cos = Math.cos(e.out);
    const sin = Math.sin(e.out);
    // The ear turns round its back edge, where it meets the head.
    const pivot = e.d * 0.7;
    for (let i = 0; i < position.count; i++) {
        const sx = position.getX(i);
        const sy = position.getY(i);
        const sz = position.getZ(i);
        const r = Math.hypot(sy, sz);
        const uy = r > 1e-6 ? sy / r : 0;
        const uz = r > 1e-6 ? sz / r : 0;
        // A pointed top leaning back, a fuller lobe at the bottom.
        const tip = (e.tip || 0) * Math.pow(Math.max(0, uy * 0.8 + uz * 0.6), 8);
        const lobe = (e.lobe || 0) * Math.pow(Math.max(0, -uy), 4);
        const grow = 1 + tip + lobe;
        const y = sy * e.h * grow + tip * e.h * 0.3;
        const z0 = sz * e.d * (1 + lobe * 0.2 + tip * 0.5);
        // The outer side is hollow in the middle (the bowl of the ear), the rim stands.
        const hollow = sx > 0 ? (e.cup || 0) * Math.max(0, 1 - r * r * 1.25) : 0;
        // The rim (helix) rolled round the top and back and the ridge inside it (antihelix) stand out of the bowl.
        const rim = sx > 0 ? 0.55 * Math.exp(-Math.pow((r - 0.9) / 0.08, 2)) * (0.4 + 0.6 * Math.max(0, uy * 0.7 + uz * 0.7)) : 0;
        const ridge = sx > 0 ? 0.6 * Math.exp(-Math.pow((r - 0.56) / 0.09, 2)) * Math.max(0, uy + 0.25) : 0;
        const x0 = sx * e.t * (1 - hollow * 1.6 + rim + ridge);
        const zp = z0 - pivot;
        position.setXYZ(i, x0 * cos - zp * sin, y, x0 * sin + zp * cos + pivot);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * Build the nose and the ears (3D).
 *
 * @param {Object} kit avatarmodel's kit().
 * @param {Object} look Clean appearance.
 * @param {string} shape Head shape.
 * @param {Object} options {skin: the skin material}.
 * @returns {Object|null} {nose: Object3D|null, ears: Object3D|null}
 */
// eslint-disable-next-line complexity
export const buildFeatures3D = (kit, look, shape, options) => {
    if (!kit || !kit.THREE || !look || !options || !options.skin) {
        return null;
    }
    const THREE = kit.THREE;
    const skin = options.skin;
    const consts = kit.consts || {};
    const env = {look: look};
    const nosestyle = pick(env, 'nose');
    const noseY = consts.NOSE_Y === undefined ? -0.006 : consts.NOSE_Y;
    let nose = null;
    if (nosestyle !== 'none') {
        let geometry;
        let y = noseY;
        let out = 0.004;
        if (NOSE_SPECS[nosestyle]) {
            // Every nose shaped as a nose (the first versions' small, round and pointed ones too, at about their size).
            geometry = noseGeometry(THREE, NOSE_SPECS[nosestyle]);
            y = noseY + NOSE_BOTTOM;
            out = 0.002;
        } else {
            geometry = new THREE.SphereGeometry(0.0075, 8, 6);
            geometry.scale(1, 0.85, 1);
        }
        // On the face screen where it is at the nose's height (it is bent back towards the chin).
        const bend = typeof kit.screenBend === 'function' ? kit.screenBend(shape, noseY) : 1;
        out += kit.screenFrame(shape).c * bend;
        // The skin itself, glowing as the head does, so the nose is the face's own tone, seen by its shading only: with
        // 0.08 more glow it stood out as a lighter wedge on the face (until 2026-12-15).
        const glow = skin.emissive ? {emissive: skin.emissive.clone(), emissiveIntensity: skin.emissiveIntensity || 0} :
            {emissive: skin.color.clone(), emissiveIntensity: 0.04};
        const material = kit.bm(new THREE.MeshStandardMaterial(Object.assign({color: skin.color.clone(),
            roughness: skin.roughness === undefined ? 0.75 : skin.roughness, metalness: 0}, glow)));
        nose = new THREE.Mesh(kit.bg(geometry), material);
        nose.name = 'nose';
        nose.position.set(0, y, -out);
    }
    // The ears: from about the brows to under the nose, so they move with the face layout (direction
    // height -0.07 for the first layout, the eyes at 0.014 and the nose at -0.006).
    const eyeY = consts.EYE_Y === undefined ? 0.014 : consts.EYE_Y;
    const earY = -0.07 + ((eyeY + noseY) / 2 - 0.004) * 5;
    let ears = null;
    const covers = typeof kit.hairCoversEars === 'function' ? kit.hairCoversEars(look.hair) :
        COVERING_HAIR.indexOf(look.hair) >= 0;
    if (look.ears === true && !covers) {
        const earshape = pick(env, 'earshape');
        ears = new THREE.Group();
        ears.name = 'ears';
        if (!EAR_SPECS[earshape]) {
            // The default ears: a small flattened oval lying against the side of the head (80 triangles
            // each, 160 for the pair, one draw call when merged).
            const parts = [-1, 1].map((side) => {
                const geometry = new THREE.SphereGeometry(1, 8, 6);
                geometry.scale(0.0065, 0.022, 0.016);
                const at = kit.headPoint(shape, side, earY, 0.075);
                geometry.translate(at[0] + side * 0.0025, at[1] - 0.001, at[2] + 0.002);
                return geometry;
            });
            const merged = typeof kit.mergeGeometries === 'function' ? kit.mergeGeometries(parts) : null;
            (merged ? [merged] : parts).forEach((geometry) => ears.add(new THREE.Mesh(kit.bg(geometry), skin)));
        } else {
            const spec = EAR_SPECS[earshape];
            const parts = [-1, 1].map((side) => {
                const geometry = earGeometry(THREE, spec);
                // On the side of the head a little behind the middle, the inner side sunk into it.
                const at = kit.headPoint(shape, side, earY, 0.075);
                if (side < 0) {
                    geometry.scale(-1, 1, 1);
                    flipWinding(geometry);
                    geometry.computeVertexNormals();
                }
                // Half its thickness sunk into the head, so it lies against it.
                geometry.translate(at[0] + side * spec.t * 0.5, at[1] - 0.001, at[2] + 0.002);
                return geometry;
            });
            const geometry = typeof kit.mergeGeometries === 'function' ? kit.mergeGeometries(parts) : parts[0];
            ears.add(new THREE.Mesh(kit.bg(geometry), skin));
            if (typeof kit.mergeGeometries !== 'function') {
                ears.add(new THREE.Mesh(kit.bg(parts[1]), skin));
            }
        }
    }
    return {nose: nose, ears: ears};
};
