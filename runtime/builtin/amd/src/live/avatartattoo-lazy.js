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
 * Tattoos: up to four designs, each on a named part of the body, in a size and an ink.
 *
 * Two sets (TATTOO_SETS), each allowed or not by the site: generic motifs drawn by us (no text,
 * flags, religious, gang, political or military symbols), and designs drawn by us in the general
 * visual language of traditional cultural tattooing, each named for its tradition as "-style" (not
 * yet checked by anyone from the cultures; what each is based on is in the developer notes,
 * accessories-2026-11-28/tattoos/CULTURAL.md). A third set is added the same way: its designs in
 * DESIGNS with set: 'name', its traditions in TRADITIONS, its ids in TATTOO_SETS.
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - APPEARANCE: the keys tattoo1..tattoo4 (design id or 'none'), tattooNat (placement), tattooNsize
 *   (small, medium, large) and tattooNink, as the other modules give theirs ({values, default, groups}).
 * - cleanTattoos(clean): after the keys are cleaned one by one: a slot whose placement its design does
 *   not allow, or that overlaps an earlier slot, is emptied; an empty slot has the defaults; a henna
 *   design is in henna. The server applies the same rule.
 * - drawFaceTattoos(ctx, env): the facial ones (cheeks, chin, full face) on the face canvas, after the
 *   skin and before the features, on a drawn face only (env as avatarface's FaceEnv).
 * - dressTattoos(kit, look, {upper, lower, skin}, previous) → {update(), remove()} or null: the limb
 *   and neck ones as one decal mesh on the skin pieces of avatarbody's upper and lower body (added to
 *   the upper body's group, so it hides with the body under a model costume). Call update() each time
 *   the limbs are placed: every decal is laid on its piece from the piece's transform with a twist
 *   taken from the body (stable while the limb moves), and hidden while the piece is not in the skin
 *   material (a sleeve, trousers, tights). previous is removed first.
 *
 * Budget per avatar: one canvas texture of 256 px across by 128 px per two tattoos (at most 256 x 384),
 * one mesh and one draw call for all the limb tattoos (at most 4 x 192 triangles), nothing for the
 * face ones (they are in the face canvas). Nothing is built for an avatar without tattoos.
 *
 * @module     vrroomruntime_builtin/live/avatartattoo-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Number of tattoo slots. */
export const SLOTS = 4;

/** Inks: name → '#rrggbb'. */
export const INKS = Object.freeze({
    black: '#23252b',
    navy: '#1f3466',
    green: '#1f5a3c',
    red: '#a3262e',
    purple: '#56307c',
    henna: '#6b2a0e',
});

/** Sizes: name → scale of the design. */
const SIZES = Object.freeze({small: 0.72, medium: 1, large: 1.32});

/** Placements in the designer's order, grouped. */
const PLACEMENT_GROUPS = Object.freeze([
    ['arms', ['upperarmleft', 'upperarmright', 'forearmleft', 'forearmright', 'shoulderleft', 'shoulderright']],
    ['legs', ['thighleft', 'thighright', 'calfleft', 'calfright']],
    ['neck', ['neck']],
    ['face', ['cheekleft', 'cheekright', 'chin', 'fullface']],
]);

/** Every placement. */
export const PLACEMENTS = Object.freeze(PLACEMENT_GROUPS.flatMap(([, list]) => list));

/**
 * The parts of the body a placement is on (the avatar's own left and right; side 0 is the left):
 * piece (avatarbody's mesh name without the side), group (upper or lower body), distal (+1: the
 * piece's +Y points away from the body, -1 towards it; the neck is measured down from the head),
 * profile (the piece's radius along it), centre (the side of the piece the middle of a design faces,
 * in the body's frame [lateral, up, forward]: the part of it across the piece is used, so a design
 * stays on the front and outer side however the limb turns; avatarbody's limbs do not roll), along
 * (the design's middle, in piece lengths from the end nearest the body), size (width of a medium
 * design, m) and band (height of a medium band, m).
 */
const LIMBS = Object.freeze({
    upperarm: {piece: 'upperarm', group: 'upper', distal: 1, centre: [0.75, 0.3, 0.66], along: 0.5, size: 0.075, band: 0.05},
    forearm: {piece: 'forearm', group: 'upper', distal: 1, centre: [0.6, 0.3, 0.8], along: 0.5, size: 0.066, band: 0.042},
    shoulder: {piece: 'shoulder', group: 'upper', ball: true, centre: [0.8, 0.45, 0.4], size: 0.056},
    thigh: {piece: 'thigh', group: 'lower', distal: -1, profile: 'thigh', centre: [0.5, 0.5, 0.87], along: 0.66, size: 0.1,
        band: 0.075},
    calf: {piece: 'shin', group: 'lower', distal: -1, profile: 'calf', centre: [0.8, 0.3, 0.6], along: 0.4, size: 0.08,
        band: 0.06},
    // The right side of the neck.
    neck: {piece: 'neck', group: 'upper', distal: -1, centre: [0.8, 0, 0.6], along: 0.5, size: 0.034, band: 0.03, fixed: 1},
});

/** The shin's outline, as avatarbody's CALF: [height from the knee down in shin lengths, radius in shin radii]. */
const CALF = Object.freeze([[0, 1.0], [0.12, 1.06], [0.3, 1.08], [0.55, 0.9], [0.8, 0.72], [1, 0.67]]);

/** The thigh's radius at the knee in its radius at the hip, as avatarbody's LEG (thighend / thighradius). */
const THIGH_END = 0.062 / 0.088;

/** How far a decal stands off its piece (share of the radius, and m). */
const LIFT = Object.freeze({share: 0.012, metres: 0.0006});

/** Decal grid: quads across and down a patch, round and along a band. */
const GRID = Object.freeze({patch: [8, 8], band: [24, 4]});

/** Atlas: width (px) and the height of a strip that holds two patches or two bands (px). */
const ATLAS = Object.freeze({width: 256, strip: 128});

// Lists of placements the designs allow.
const sides = (names) => names.flatMap((n) => [n + 'left', n + 'right']);
const ARMS = sides(['upperarm', 'forearm']);
const LIMB_PATCH = sides(['upperarm', 'forearm', 'shoulder', 'thigh', 'calf']);
const LIMB_BAND = sides(['upperarm', 'forearm', 'thigh', 'calf']);
const SMALL = [...LIMB_PATCH, 'neck', 'cheekleft', 'cheekright'];

/**
 * The traditions of the cultural set (and the generic group): id → {set, name, description}. The
 * names and descriptions are the English the designer shows (the server's language strings).
 */
export const TRADITIONS = Object.freeze({
    generic: {set: 'generic', name: 'Designs', description: ''},
    maori: {set: 'cultural', name: 'Māori-style (kirituhi)', description: 'Skin art in the style of Māori tā moko from ' +
        'Aotearoa New Zealand. A real moko records the wearer\'s own whakapapa (genealogy); kirituhi is Māori-style ' +
        'art made for anyone, which is what these are.'},
    samoan: {set: 'cultural', name: 'Samoan-style', description: 'Bands in the style of Samoan tatau from Samoa, ' +
        'whose best-known forms are the pe\'a, customarily worn by men, and the malu, customarily worn by women; ' +
        'these are bands in that style, not either of them.'},
    hawaiian: {set: 'cultural', name: 'Hawaiian-style', description: 'Bands in the style of kākau, the traditional ' +
        'tattooing of Hawaiʻi: lines, rows of triangles and chevrons.'},
    batok: {set: 'cultural', name: 'Filipino batok-style', description: 'Designs in the style of batok (batek), ' +
        'the traditional hand-tapped tattooing of the Cordillera peoples of the northern Philippines.'},
    amazigh: {set: 'cultural', name: 'Amazigh-style', description: 'Marks in the style of the traditional facial and ' +
        'arm tattoos of Amazigh (Berber) peoples of North Africa, customarily worn by women.'},
    mehndi: {set: 'cultural', name: 'Mehndi (henna)', description: 'Patterns in the style of mehndi, henna painted ' +
        'on the skin for weddings and festivals in South Asia; it fades after a few weeks.'},
    irezumi: {set: 'cultural', name: 'Japanese irezumi-style', description: 'Motifs in the style of irezumi, the ' +
        'traditional Japanese tattoo art: waves, koi and peonies.'},
    celtic: {set: 'cultural', name: 'Celtic knotwork', description: 'Interlaced knots in the style of the Celtic ' +
        'knotwork of early medieval Ireland and Britain, often used in tattoos today.'},
});

/**
 * The designs: id → {set, tradition, kind ('patch' on a limb or the neck, drawn in a unit square; 'band'
 * round a limb, a repeated unit; 'face' drawn on the face), at (the placements it allows), name
 * (English), basis (what it is drawn from), along (for some limbs: where its middle sits), tall (a band
 * taller than others), henna (always in henna)}. The drawing is in DRAW.
 */
export const DESIGNS = Object.freeze({
    // Generic motifs.
    anchor: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Anchor'},
    rose: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Rose'},
    star: {set: 'generic', kind: 'patch', at: SMALL, name: 'Star'},
    bolt: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Lightning bolt'},
    swallow: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Swallow'},
    waveband: {set: 'generic', kind: 'band', at: LIMB_BAND, name: 'Wave band'},
    compass: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Compass'},
    heart: {set: 'generic', kind: 'patch', at: SMALL, name: 'Heart with a banner'},
    dragon: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Dragon'},
    paw: {set: 'generic', kind: 'patch', at: SMALL, name: 'Paw print'},
    geoband: {set: 'generic', kind: 'band', at: LIMB_BAND, name: 'Geometric band'},
    sun: {set: 'generic', kind: 'patch', at: LIMB_PATCH, name: 'Sun'},
    // Māori-style (kirituhi).
    maoriface: {set: 'cultural', tradition: 'maori', kind: 'face', at: ['fullface'], name: 'Face design (kirituhi)'},
    maorichin: {set: 'cultural', tradition: 'maori', kind: 'face', at: ['chin'], name: 'Chin design (kirituhi)'},
    maoriband: {set: 'cultural', tradition: 'maori', kind: 'band', at: LIMB_BAND, name: 'Band (kirituhi)'},
    maorikoru: {set: 'cultural', tradition: 'maori', kind: 'patch', at: sides(['shoulder', 'upperarm', 'thigh', 'calf']),
        name: 'Koru (kirituhi)'},
    // Samoan-style.
    samoanwide: {set: 'cultural', tradition: 'samoan', kind: 'band', at: sides(['thigh', 'calf']), tall: 2.2,
        name: 'Wide leg band'},
    samoanleg: {set: 'cultural', tradition: 'samoan', kind: 'band', at: sides(['thigh', 'calf']), tall: 1.4,
        name: 'Light leg band'},
    samoanarm: {set: 'cultural', tradition: 'samoan', kind: 'band', at: ARMS, name: 'Armband'},
    // Hawaiian-style.
    hawaiiarm: {set: 'cultural', tradition: 'hawaiian', kind: 'band', at: [...ARMS, ...sides(['calf'])], name: 'Armband'},
    hawaiileg: {set: 'cultural', tradition: 'hawaiian', kind: 'band', at: sides(['thigh', 'calf']), tall: 1.3,
        name: 'Leg band'},
    // Filipino batok-style.
    batokband: {set: 'cultural', tradition: 'batok', kind: 'band', at: ARMS, tall: 1.3, name: 'Armband'},
    batokarm: {set: 'cultural', tradition: 'batok', kind: 'patch', at: ARMS, name: 'Arm panel'},
    // Amazigh-style.
    amazighchin: {set: 'cultural', tradition: 'amazigh', kind: 'face', at: ['chin'], name: 'Chin marks'},
    amazighcheek: {set: 'cultural', tradition: 'amazigh', kind: 'face', at: ['cheekleft', 'cheekright'], name: 'Cheek marks'},
    amazigharm: {set: 'cultural', tradition: 'amazigh', kind: 'patch', at: sides(['forearm']), name: 'Forearm marks'},
    // Mehndi (henna).
    mehndiarm: {set: 'cultural', tradition: 'mehndi', kind: 'patch', at: sides(['forearm']), along: 0.7, henna: true,
        name: 'Wrist and forearm'},
    mehndileg: {set: 'cultural', tradition: 'mehndi', kind: 'band', at: sides(['calf']), along: 0.84, henna: true,
        name: 'Ankle band'},
    // Japanese irezumi-style.
    irezumiwave: {set: 'cultural', tradition: 'irezumi', kind: 'patch', at: LIMB_PATCH, name: 'Waves'},
    irezumikoi: {set: 'cultural', tradition: 'irezumi', kind: 'patch', at: LIMB_PATCH, name: 'Koi'},
    irezumipeony: {set: 'cultural', tradition: 'irezumi', kind: 'patch', at: LIMB_PATCH, name: 'Peony'},
    // Celtic knotwork.
    celticband: {set: 'cultural', tradition: 'celtic', kind: 'band', at: LIMB_BAND, name: 'Knotwork band'},
    celticknot: {set: 'cultural', tradition: 'celtic', kind: 'patch', at: LIMB_PATCH, name: 'Knot'},
});

/** The design ids of each set (each set is allowed or not by the site). */
export const TATTOO_SETS = Object.freeze((() => {
    const sets = {};
    Object.keys(DESIGNS).forEach((id) => {
        const set = DESIGNS[id].set;
        sets[set] = sets[set] || [];
        sets[set].push(id);
    });
    Object.keys(sets).forEach((set) => Object.freeze(sets[set]));
    return sets;
})());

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

/** The defaults of a slot's keys. */
const SLOT_DEFAULT = Object.freeze({design: 'none', at: 'forearmright', size: 'medium', ink: 'black'});

/**
 * The keys of slot n (1..SLOTS).
 *
 * @param {number} n
 */
const slotKeys = (n) => ({design: 'tattoo' + n, at: 'tattoo' + n + 'at', size: 'tattoo' + n + 'size', ink: 'tattoo' + n + 'ink'});

/** Appearance keys of this module: key → {values, default, groups}. */
export const APPEARANCE = Object.freeze((() => {
    const designs = [['none', ['none']]];
    Object.keys(DESIGNS).forEach((id) => {
        const group = DESIGNS[id].tradition || 'generic';
        const last = designs[designs.length - 1];
        if (last[0] === group) {
            last[1].push(id);
        } else {
            designs.push([group, [id]]);
        }
    });
    const all = {};
    for (let n = 1; n <= SLOTS; n++) {
        const k = slotKeys(n);
        all[k.design] = describe(designs, SLOT_DEFAULT.design);
        all[k.at] = describe(PLACEMENT_GROUPS, SLOT_DEFAULT.at);
        all[k.size] = describe([['size', Object.keys(SIZES)]], SLOT_DEFAULT.size);
        all[k.ink] = describe([['ink', Object.keys(INKS)]], SLOT_DEFAULT.ink);
    }
    return all;
})());

/**
 * The placements a design allows (none for an unknown design).
 *
 * @param {string} id Design id.
 * @returns {string[]}
 */
export const allowedPlacements = (id) => (Object.prototype.hasOwnProperty.call(DESIGNS, id) ? DESIGNS[id].at.slice() : []);

/**
 * The parts of the face a placement covers (two tattoos may not share one).
 *
 * @param {*} at
 */
const zones = (at) => (at === 'fullface' ? ['fullface', 'cheekleft', 'cheekright', 'chin'] : [at]);

/**
 * Make the tattoo keys of a clean appearance consistent (in place): a slot with no design, an
 * unknown one, a placement the design does not allow or a placement an earlier slot already covers
 * is emptied (every key at its default); a henna design is in henna.
 *
 * @param {Object} clean Appearance whose keys are already each a known value (or missing).
 * @returns {Object} clean
 */
export const cleanTattoos = (clean) => {
    if (!clean || typeof clean !== 'object') {
        return clean;
    }
    const taken = [];
    for (let n = 1; n <= SLOTS; n++) {
        const k = slotKeys(n);
        const id = clean[k.design];
        const design = Object.prototype.hasOwnProperty.call(DESIGNS, id) ? DESIGNS[id] : null;
        const at = clean[k.at];
        const covered = design ? zones(at).some((zone) => taken.indexOf(zone) >= 0) : true;
        if (!design || design.at.indexOf(at) < 0 || covered) {
            clean[k.design] = SLOT_DEFAULT.design;
            clean[k.at] = SLOT_DEFAULT.at;
            clean[k.size] = SLOT_DEFAULT.size;
            clean[k.ink] = SLOT_DEFAULT.ink;
            continue;
        }
        zones(at).forEach((zone) => taken.push(zone));
        if (!Object.prototype.hasOwnProperty.call(SIZES, clean[k.size])) {
            clean[k.size] = SLOT_DEFAULT.size;
        }
        if (design.henna || !Object.prototype.hasOwnProperty.call(INKS, clean[k.ink])) {
            clean[k.ink] = design.henna ? 'henna' : SLOT_DEFAULT.ink;
        }
    }
    return clean;
};

/**
 * The tattoos a look wears: [{id, design, at, size (scale), ink ('#rrggbb')}] in slot order. Only
 * consistent slots (cleanTattoos()) are given.
 *
 * @param {Object|null} look Clean appearance.
 * @returns {Object[]}
 */
export const wornTattoos = (look) => {
    if (!look) {
        return [];
    }
    const copy = {};
    for (let n = 1; n <= SLOTS; n++) {
        const k = slotKeys(n);
        [k.design, k.at, k.size, k.ink].forEach((key) => {
            copy[key] = look[key];
        });
    }
    cleanTattoos(copy);
    const worn = [];
    for (let n = 1; n <= SLOTS; n++) {
        const k = slotKeys(n);
        if (copy[k.design] !== 'none') {
            worn.push({id: copy[k.design], design: DESIGNS[copy[k.design]], at: copy[k.at], size: SIZES[copy[k.size]],
                ink: INKS[copy[k.ink]]});
        }
    }
    return worn;
};

// Drawing.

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
        const a = parseInt(String(from).slice(at, at + 2), 16) || 0;
        const b = parseInt(String(to).slice(at, at + 2), 16) || 0;
        out += Math.round(a + (b - a) * t).toString(16).padStart(2, '0');
    });
    return out;
};

/**
 * Points along a smooth curve through points (Catmull-Rom).
 *
 * @param {number[][]} pts [[x, y], ...]
 * @param {number} per Samples per span.
 * @returns {number[][]}
 */
const smooth = (pts, per = 10) => {
    if (pts.length < 3) {
        return pts.slice();
    }
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let j = 0; j < per; j++) {
            const t = j / per;
            const t2 = t * t;
            const t3 = t2 * t;
            out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
                (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
        }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
};

/**
 * The outline of a body along a centre line whose width changes along it (a fish, a dragon, a petal).
 *
 * @param {number[][]} centre Points along the middle (already smooth).
 * @param {Function} width t (0..1 along) → full width.
 * @returns {number[][]} Polygon.
 */
const outline = (centre, width) => {
    const left = [];
    const right = [];
    centre.forEach((p, i) => {
        const a = centre[Math.max(0, i - 1)];
        const b = centre[Math.min(centre.length - 1, i + 1)];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const w = width(i / (centre.length - 1)) / 2;
        left.push([p[0] - dy / l * w, p[1] + dx / l * w]);
        right.push([p[0] + dy / l * w, p[1] - dx / l * w]);
    });
    return [...left, ...right.reverse()];
};

/**
 * A pen that draws in the context's current transform in one ink; erase() draws holes (the skin
 * shows through: the decal cuts out clear pixels).
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {string} ink '#rrggbb'
 * @param {string|null} skin '#rrggbb': erase() paints this instead of clearing (on the face canvas,
 *     whose clear pixels would show the head behind it).
 * @returns {Object}
 */
const makePen = (ctx, ink, skin = null) => {
    const trace = (pts, closed) => {
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        if (closed) {
            ctx.closePath();
        }
    };
    const p = {
        ink: ink,
        /**
         * Straight lines through points, width w.
         *
         * @param {*} pts
         * @param {number} w
         */
        line(pts, w) {
            trace(pts, false);
            ctx.lineWidth = w;
            ctx.stroke();
        },
        /**
         * A smooth curve through points, width w.
         *
         * @param {*} pts
         * @param {number} w
         */
        curve(pts, w) {
            p.line(smooth(pts), w);
        },
        /**
         * A filled polygon.
         *
         * @param {*} pts
         */
        poly(pts) {
            trace(pts, true);
            ctx.fill();
        },
        /**
         * A filled smooth closed shape through points.
         *
         * @param {*} pts
         */
        blob(pts) {
            trace(smooth([...pts, pts[0]]), true);
            ctx.fill();
        },
        /**
         * A filled circle.
         *
         * @param {number} x
         * @param {number} y
         * @param {number} r
         */
        dot(x, y, r) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        },
        /**
         * A circle's outline.
         *
         * @param {number} x
         * @param {number} y
         * @param {number} r
         * @param {number} w
         */
        ring(x, y, r, w) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.lineWidth = w;
            ctx.stroke();
        },
        /**
         * An arc from angle a to b (radians, canvas direction).
         *
         * @param {number} x
         * @param {number} y
         * @param {number} r
         * @param {number} a
         * @param {Object} b Builder.
         * @param {number} w
         */
        arc(x, y, r, a, b, w) {
            ctx.beginPath();
            ctx.arc(x, y, r, a, b);
            ctx.lineWidth = w;
            ctx.stroke();
        },
        /**
         * A filled ellipse.
         *
         * @param {number} x
         * @param {number} y
         * @param {*} rx
         * @param {*} ry
         * @param {*} turn
         */
        oval(x, y, rx, ry, turn = 0) {
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
            ctx.fill();
        },
        /**
         * A spiral from radius r inwards over turns, starting at angle start, dir 1 or -1.
         *
         * @param {number} x
         * @param {number} y
         * @param {number} r
         * @param {*} turns
         * @param {number} w
         * @param {*} start
         * @param {*} dir
         */
        spiral(x, y, r, turns, w, start = 0, dir = 1) {
            const pts = [];
            const steps = Math.ceil(turns * 28);
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const a = start + dir * t * turns * Math.PI * 2;
                const rr = r * (1 - t * 0.86);
                pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
            }
            p.line(pts, w);
            return pts;
        },
        /**
         * A leaf: a pointed oval from (x, y) along angle a, length l, width w, with its middle vein open.
         *
         * @param {number} x
         * @param {number} y
         * @param {number} a
         * @param {*} l
         * @param {number} w
         */
        leaf(x, y, a, l, w) {
            const c = Math.cos(a);
            const s = Math.sin(a);
            const at = (u, v) => [x + c * u - s * v, y + s * u + c * v];
            const pts = [];
            for (let i = 0; i <= 12; i++) {
                const u = i / 12;
                pts.push(at(u * l, Math.sin(u * Math.PI) * w / 2));
            }
            for (let i = 11; i > 0; i--) {
                const u = i / 12;
                pts.push(at(u * l, -Math.sin(u * Math.PI) * w / 2));
            }
            p.poly(pts);
            p.erase(() => p.line([at(l * 0.12, 0), at(l * 0.85, 0)], w * 0.14));
        },
        /**
         * Draw holes with fn (the pen's drawing inside clears instead of inking).
         *
         * @param {*} fn
         */
        erase(fn) {
            if (skin) {
                ctx.fillStyle = skin;
                ctx.strokeStyle = skin;
                fn();
                ctx.fillStyle = ink;
                ctx.strokeStyle = ink;
                return;
            }
            const before = ctx.globalCompositeOperation;
            ctx.globalCompositeOperation = 'destination-out';
            fn();
            ctx.globalCompositeOperation = before || 'source-over';
        },
        /**
         * Keep what follows inside a circle (until the cell is done).
         *
         * @param {number} x
         * @param {number} y
         * @param {number} r
         */
        clipCircle(x, y, r) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.clip();
        },
        /**
         * A ribbon (an outlined strand) along points: clears its way, inks it, opens its middle.
         *
         * @param {*} pts
         * @param {number} w
         * @param {*} edge
         */
        ribbon(pts, w, edge) {
            const path = smooth(pts);
            p.erase(() => p.line(path, w + edge * 2.4));
            p.line(path, w);
            p.erase(() => p.line(path, w - edge * 2));
        },
    };
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return p;
};

/**
 * The n points of a star round (x, y): outer radius r, inner ri, the first point up (y down).
 *
 * @param {number} x
 * @param {number} y
 * @param {number} n
 * @param {number} r
 * @param {*} ri
 * @param {*} turn
 */
const starPoints = (x, y, n, r, ri, turn = 0) => {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
        const a = -Math.PI / 2 + turn + i * Math.PI / n;
        const rr = i % 2 ? ri : r;
        pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
    }
    return pts;
};

/**
 * A star whose points are each split in two, one half filled (a two-tone star; drawn so it does not
 * read as a plain flat star).
 *
 * @param {number[]} p
 * @param {number} x
 * @param {number} y
 * @param {number} n
 * @param {number} r
 * @param {*} ri
 * @param {number} w
 * @param {*} turn
 */
const twoToneStar = (p, x, y, n, r, ri, w, turn = 0) => {
    const pts = starPoints(x, y, n, r, ri, turn);
    for (let i = 0; i < n * 2; i += 2) {
        p.poly([[x, y], pts[i], pts[(i + 1) % (n * 2)]]);
    }
    p.line([...pts, pts[0]], w);
    for (let i = 0; i < n * 2; i += 2) {
        p.line([[x, y], pts[i]], w * 0.6);
    }
};

/**
 * A heart shape (y down), its top dip at (x, y - h * 0.3).
 *
 * @param {number} x
 * @param {number} y
 * @param {*} wd
 * @param {number} h
 */
const heartPoints = (x, y, wd, h) => {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        pts.push([x + hx / 32 * wd, y - hy / 30 * h]);
    }
    return pts;
};

/**
 * The drawings: id → function(pen, unit) for a patch (the unit square, y down) and a band (one
 * repeat in a unit square that tiles left to right: lines that cross its sides meet the next one), or
 * function(pen, face) for a face design (metres, y up; face: {eyeY, noseY, mouthY, chinY, side
 * (1 the avatar's left, -1 its right, for a cheek), x, y (the cheek's middle)}).
 */
const DRAW = {
    anchor(p) {
        p.ring(0.5, 0.15, 0.07, 0.05);
        p.line([[0.5, 0.22], [0.5, 0.86]], 0.07);
        p.line([[0.3, 0.31], [0.7, 0.31]], 0.06);
        p.dot(0.3, 0.31, 0.045);
        p.dot(0.7, 0.31, 0.045);
        p.curve([[0.17, 0.6], [0.25, 0.8], [0.5, 0.9], [0.75, 0.8], [0.83, 0.6]], 0.065);
        p.poly([[0.17, 0.5], [0.07, 0.66], [0.27, 0.65]]);
        p.poly([[0.83, 0.5], [0.93, 0.66], [0.73, 0.65]]);
        p.poly([[0.44, 0.88], [0.5, 0.97], [0.56, 0.88]]);
    },
    rose(p) {
        // The bloom: a scalloped cup round a spiral of petals.
        const cx = 0.5;
        const cy = 0.38;
        for (let i = 0; i < 6; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 3;
            p.arc(cx + Math.cos(a) * 0.17, cy + Math.sin(a) * 0.17, 0.12, a - 1.25, a + 1.25, 0.04);
        }
        p.spiral(cx, cy + 0.01, 0.13, 1.6, 0.038, 0.4);
        p.curve([[cx - 0.24, cy + 0.04], [cx - 0.12, cy + 0.2], [cx + 0.12, cy + 0.2], [cx + 0.24, cy + 0.04]], 0.04);
        // Stem and leaves.
        p.curve([[0.5, 0.6], [0.47, 0.75], [0.5, 0.96]], 0.045);
        p.leaf(0.49, 0.74, Math.PI * 0.92, 0.3, 0.13);
        p.leaf(0.5, 0.84, Math.PI * 0.08, 0.28, 0.12);
    },
    star(p) {
        twoToneStar(p, 0.5, 0.54, 5, 0.45, 0.19, 0.035);
    },
    bolt(p) {
        const pts = [[0.6, 0.04], [0.26, 0.54], [0.47, 0.54], [0.34, 0.96], [0.76, 0.4], [0.54, 0.4], [0.7, 0.04]];
        p.poly(pts);
        p.erase(() => p.line([[0.6, 0.12], [0.4, 0.46]], 0.035));
    },
    swallow(p) {
        // A swallow flying up to the right: wings out, a forked tail.
        p.blob([[0.8, 0.2], [0.7, 0.34], [0.5, 0.52], [0.4, 0.62], [0.47, 0.5], [0.66, 0.26]]);
        p.dot(0.78, 0.22, 0.065);
        p.poly([[0.84, 0.2], [0.93, 0.16], [0.83, 0.25]]);
        p.blob([[0.62, 0.34], [0.42, 0.18], [0.16, 0.06], [0.04, 0.08], [0.26, 0.24], [0.52, 0.44]]);
        p.blob([[0.62, 0.4], [0.76, 0.6], [0.88, 0.86], [0.86, 0.94], [0.68, 0.7], [0.52, 0.5]]);
        p.poly([[0.46, 0.55], [0.12, 0.9], [0.32, 0.66], [0.08, 0.7], [0.4, 0.56]]);
        p.erase(() => {
            p.dot(0.8, 0.2, 0.016);
            p.curve([[0.7, 0.3], [0.58, 0.42], [0.47, 0.52]], 0.03);
        });
    },
    waveband(p) {
        p.line([[0, 0.06], [1, 0.06]], 0.06);
        // A filled wave rising to a crest that curls over, with a line of foam.
        p.blob([[0, 0.9], [0, 0.72], [0.22, 0.64], [0.4, 0.48], [0.48, 0.28], [0.6, 0.18], [0.74, 0.24], [0.7, 0.34], [0.6, 0.3],
            [0.6, 0.46], [0.76, 0.62], [1, 0.72], [1, 0.9]]);
        p.erase(() => {
            p.spiral(0.62, 0.3, 0.07, 1.1, 0.03, -Math.PI * 0.2);
            p.curve([[0.08, 0.76], [0.3, 0.66], [0.46, 0.48]], 0.03);
        });
        p.line([[0, 0.94], [1, 0.94]], 0.06);
    },
    compass(p) {
        p.ring(0.5, 0.5, 0.4, 0.04);
        p.ring(0.5, 0.5, 0.33, 0.022);
        for (let i = 0; i < 8; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 4;
            const r = i % 2 ? 0.27 : 0.47;
            const tip = [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r];
            const l = [0.5 + Math.cos(a - Math.PI / 4) * 0.08, 0.5 + Math.sin(a - Math.PI / 4) * 0.08];
            const rr = [0.5 + Math.cos(a + Math.PI / 4) * 0.08, 0.5 + Math.sin(a + Math.PI / 4) * 0.08];
            p.poly([[0.5, 0.5], tip, rr]);
            p.line([[0.5, 0.5], l, tip, rr, [0.5, 0.5]], 0.025);
        }
        p.erase(() => p.dot(0.5, 0.5, 0.035));
        for (let i = 0; i < 16; i++) {
            const a = i * Math.PI / 8 + Math.PI / 16;
            const c = Math.cos(a);
            const s = Math.sin(a);
            p.line([[0.5 + c * 0.36, 0.5 + s * 0.36], [0.5 + c * 0.4, 0.5 + s * 0.4]], 0.02);
        }
    },
    heart(p) {
        const heart = heartPoints(0.5, 0.48, 0.8, 0.78);
        p.poly(heart);
        p.erase(() => p.poly(heartPoints(0.5, 0.46, 0.62, 0.6)));
        p.poly(heartPoints(0.5, 0.48, 0.5, 0.46));
        // A blank banner across it (no words).
        const banner = [[0.1, 0.5], [0.9, 0.5], [0.86, 0.6], [0.9, 0.7], [0.1, 0.7], [0.14, 0.6]];
        p.erase(() => p.poly(banner));
        p.line([...banner, banner[0]], 0.035);
        p.curve([[0.18, 0.55], [0.5, 0.53], [0.82, 0.55]], 0.015);
    },
    dragon(p) {
        // A long dragon curling in an S: body with a spine of spikes, a wing, two clawed legs, a horned head.
        const spine = smooth([[0.84, 0.22], [0.66, 0.2], [0.52, 0.32], [0.58, 0.5], [0.42, 0.62], [0.26, 0.58], [0.22, 0.74],
            [0.4, 0.88], [0.62, 0.9]], 8);
        const width = (t) => 0.15 * (1 - t * 0.85) + 0.012;
        // The wing behind the body: ribs from the shoulder, a scalloped edge.
        const root = [0.56, 0.34];
        const tips = [[0.34, 0.04], [0.18, 0.12], [0.1, 0.26], [0.14, 0.4]];
        p.poly([root, ...tips, [0.38, 0.44]]);
        p.erase(() => {
            // Scallops between the rib tips, and the skin between the ribs shown as a membrane line.
            tips.slice(1).forEach((tip, i) => p.dot((tip[0] + tips[i][0]) / 2 - 0.012, (tip[1] + tips[i][1]) / 2 + 0.012, 0.035));
            tips.forEach((tip) => p.line([root, tip], 0.012));
        });
        tips.forEach((tip) => p.line([root, tip], 0.022));
        p.erase(() => p.poly(outline(spine, (t) => width(t) + 0.04)));
        p.poly(outline(spine, width));
        p.erase(() => p.line(spine.slice(4, spine.length - 6), 0.035));
        for (let i = 6; i < spine.length - 6; i += 4) {
            const a = spine[i - 1];
            const b = spine[i + 1];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const l = Math.hypot(dx, dy) || 1;
            const w = width(i / (spine.length - 1)) / 2;
            const nx = dy / l;
            const ny = -dx / l;
            const base = [spine[i][0] + nx * w, spine[i][1] + ny * w];
            p.poly([[base[0] - dx / l * 0.03, base[1] - dy / l * 0.03], [base[0] + nx * 0.06, base[1] + ny * 0.06],
                [base[0] + dx / l * 0.03, base[1] + dy / l * 0.03]]);
        }
        p.poly([[0.62, 0.92], [0.78, 0.86], [0.7, 0.98]]);
        // Head: snout to the right, horns back, an eye and a nostril.
        p.blob([[0.78, 0.13], [0.97, 0.19], [0.98, 0.25], [0.86, 0.29], [0.75, 0.29]]);
        p.line([[0.8, 0.15], [0.68, 0.04]], 0.035);
        p.line([[0.87, 0.14], [0.86, 0.03]], 0.028);
        p.erase(() => {
            p.dot(0.85, 0.19, 0.02);
            p.line([[0.84, 0.26], [0.97, 0.235]], 0.012);
        });
        // Legs.
        [[0.56, 0.42, 0.72, 0.5], [0.3, 0.66, 0.12, 0.7]].forEach(([x, y, tx, ty]) => {
            p.line([[x, y], [tx, ty]], 0.045);
            [-0.5, 0, 0.5].forEach((k) => p.line([[tx, ty],
                [tx + (tx - x) * 0.3 + k * 0.03, ty + (ty - y) * 0.3 + k * 0.04 + 0.03]], 0.022));
        });
    },
    paw(p) {
        p.blob([[0.5, 0.48], [0.68, 0.56], [0.74, 0.78], [0.6, 0.86], [0.5, 0.8], [0.4, 0.86], [0.26, 0.78], [0.32, 0.56]]);
        p.oval(0.2, 0.42, 0.085, 0.11, -0.4);
        p.oval(0.38, 0.24, 0.09, 0.12, -0.12);
        p.oval(0.62, 0.24, 0.09, 0.12, 0.12);
        p.oval(0.8, 0.42, 0.085, 0.11, 0.4);
    },
    geoband(p) {
        p.line([[0, 0.08], [1, 0.08]], 0.06);
        p.line([[0, 0.92], [1, 0.92]], 0.06);
        p.poly([[0, 0.76], [0.25, 0.24], [0.5, 0.76]]);
        p.line([[0.5, 0.24], [0.75, 0.76], [1, 0.24]], 0.045);
        p.line([[0.5, 0.24], [1, 0.24]], 0.03);
        p.dot(0.75, 0.38, 0.045);
    },
    sun(p) {
        for (let i = 0; i < 12; i++) {
            const a = i * Math.PI / 6;
            const c = Math.cos(a);
            const s = Math.sin(a);
            if (i % 2) {
                const pts = [];
                for (let j = 0; j <= 6; j++) {
                    const r = 0.25 + j * 0.033;
                    const wob = Math.sin(j * 1.6) * 0.035;
                    pts.push([0.5 + c * r - s * wob, 0.5 + s * r + c * wob]);
                }
                p.line(pts, 0.035);
            } else {
                p.poly([[0.5 + c * 0.47, 0.5 + s * 0.47], [0.5 + c * 0.24 - s * 0.06, 0.5 + s * 0.24 + c * 0.06],
                    [0.5 + c * 0.24 + s * 0.06, 0.5 + s * 0.24 - c * 0.06]]);
            }
        }
        p.dot(0.5, 0.5, 0.2);
        p.erase(() => p.dot(0.5, 0.5, 0.14));
        p.dot(0.5, 0.5, 0.07);
    },

    // Māori-style (kirituhi): curvilinear forms, koru (unfolding fern) spirals, paired parallel lines.
    maoriface(p, f) {
        const w = 0.0021;
        [1, -1].forEach((s) => {
            // A koru spiral on each cheek with curves wrapped round it, from beside the nose over the cheekbone.
            const cx = s * 0.047;
            const cy = f.noseY - 0.006;
            p.spiral(cx, cy, 0.011, 1.5, w, s > 0 ? Math.PI * 0.5 : Math.PI * 0.5, s);
            [0.015, 0.0195, 0.024].forEach((r, i) => {
                const pts = [];
                for (let a = 3.6 - i * 0.15; a >= -0.45 + i * 0.12; a -= 0.15) {
                    pts.push([cx + s * Math.cos(a) * r, cy + Math.sin(a) * r * 0.72]);
                }
                p.line(pts, w);
            });
            // Paired lines from the nose round the mouth to the chin.
            [0, 0.005].forEach((d) => p.curve([[s * (0.013 + d * 0.3), f.noseY - 0.005], [s * (0.024 + d), f.mouthY + 0.004],
                [s * (0.022 + d), f.mouthY - 0.014], [s * (0.01 + d * 0.5), f.chinY + 0.007]], w));
            // Small spirals on the chin.
            p.spiral(s * 0.009, f.chinY + 0.013, 0.0055, 1.25, w * 0.9, s > 0 ? 0 : Math.PI, -s);
        });
    },
    maorichin(p, f) {
        const w = 0.0021;
        const top = f.mouthY - 0.011;
        [1, -1].forEach((s) => {
            p.line([[s * 0.004, top], [s * 0.004, f.chinY + 0.004]], w);
            p.spiral(s * 0.017, top - 0.012, 0.0085, 1.4, w, s > 0 ? Math.PI * 0.5 : Math.PI * 0.5, -s);
            [0, 0.005].forEach((d) => p.curve([[s * (0.008 + d * 0.4), top - d], [s * (0.028 + d), top - 0.004 - d],
                [s * (0.036 + d * 0.6), top + 0.006 - d * 0.5]], w));
            p.curve([[s * 0.008, f.chinY + 0.004], [s * 0.022, f.chinY + 0.008], [s * 0.032, f.chinY + 0.016]], w);
        });
    },
    maoriband(p) {
        p.line([[0, 0.06], [1, 0.06]], 0.06);
        p.line([[0, 0.94], [1, 0.94]], 0.06);
        p.line([[0, 0.2], [1, 0.2]], 0.03);
        p.line([[0, 0.8], [1, 0.8]], 0.03);
        for (let i = 0; i < 4; i++) {
            p.line([[0.125 + i * 0.25, 0.08], [0.125 + i * 0.25, 0.19]], 0.03);
            p.line([[0.125 + i * 0.25, 0.81], [0.125 + i * 0.25, 0.92]], 0.03);
        }
        p.spiral(0.5, 0.5, 0.24, 1.5, 0.05, Math.PI);
        p.dot(0.5, 0.5, 0.05);
        p.curve([[0, 0.64], [0.2, 0.7], [0.26, 0.5], [0.4, 0.28], [0.62, 0.26]], 0.045);
        p.curve([[0.38, 0.72], [0.6, 0.74], [0.8, 0.5], [0.84, 0.32], [1, 0.36]], 0.045);
    },
    maorikoru(p) {
        // A koru: an unfolding fern frond, a smaller one beside it, the stems in paired lines.
        p.spiral(0.52, 0.36, 0.26, 1.35, 0.055, Math.PI * 0.95);
        p.dot(0.53, 0.37, 0.06);
        p.curve([[0.27, 0.4], [0.3, 0.66], [0.42, 0.85], [0.5, 0.97]], 0.055);
        p.curve([[0.37, 0.46], [0.4, 0.64], [0.5, 0.8], [0.6, 0.94]], 0.035);
        p.spiral(0.75, 0.68, 0.13, 1.25, 0.045, Math.PI * 1.1, -1);
        p.dot(0.75, 0.68, 0.035);
        p.curve([[0.62, 0.66], [0.6, 0.8], [0.66, 0.95]], 0.04);
        for (let i = 0; i < 5; i++) {
            const t = 0.5 + i * 0.09;
            p.line([[0.28 + t * 0.05, t], [0.36 + t * 0.06, t - 0.03]], 0.02);
        }
    },

    // Samoan-style: dense banded geometry, solid fields, rows of small triangles, lines and zigzags.
    samoanwide(p) {
        p.poly([[0, 0], [1, 0], [1, 0.12], [0, 0.12]]);
        for (let i = 0; i < 4; i++) {
            p.poly([[i * 0.25, 0.3], [i * 0.25 + 0.125, 0.17], [i * 0.25 + 0.25, 0.3]]);
        }
        p.line([[0, 0.34], [1, 0.34]], 0.025);
        p.poly([[0, 0.4], [1, 0.4], [1, 0.58], [0, 0.58]]);
        p.erase(() => {
            for (let i = 0; i < 3; i++) {
                p.poly([[i / 3 + 0.08, 0.49], [i / 3 + 0.166, 0.44], [i / 3 + 0.25, 0.49], [i / 3 + 0.166, 0.54]]);
            }
        });
        p.line([[0, 0.64], [1, 0.64]], 0.025);
        p.line([[0, 0.7], [0.125, 0.8], [0.25, 0.7], [0.375, 0.8], [0.5, 0.7], [0.625, 0.8], [0.75, 0.7], [0.875, 0.8],
            [1, 0.7]], 0.035);
        p.poly([[0, 0.87], [1, 0.87], [1, 1], [0, 1]]);
    },
    samoanleg(p) {
        p.line([[0, 0.06], [1, 0.06]], 0.06);
        p.line([[0, 0.94], [1, 0.94]], 0.06);
        for (let i = 0; i < 4; i++) {
            const x = i * 0.25;
            p.line([[x, 0.3], [x + 0.125, 0.18], [x + 0.25, 0.3]], 0.03);
            p.line([[x, 0.7], [x + 0.125, 0.82], [x + 0.25, 0.7]], 0.03);
            p.dot(x + 0.125, 0.5, 0.035);
        }
        p.line([[0, 0.38], [1, 0.38]], 0.022);
        p.line([[0, 0.62], [1, 0.62]], 0.022);
    },
    samoanarm(p) {
        p.line([[0, 0.07], [1, 0.07]], 0.08);
        p.line([[0, 0.93], [1, 0.93]], 0.08);
        for (let i = 0; i < 3; i++) {
            const x = i / 3;
            p.poly([[x, 0.36], [x + 1 / 6, 0.15], [x + 1 / 3, 0.36]]);
            p.poly([[x, 0.85], [x + 1 / 6, 0.64], [x + 1 / 3, 0.85]]);
        }
        p.line([[0, 0.5], [1 / 6, 0.58], [1 / 3, 0.5], [0.5, 0.58], [2 / 3, 0.5], [5 / 6, 0.58], [1, 0.5]], 0.03);
    },

    // Hawaiian-style: rows of triangles (as niho, teeth), chevrons and parallel lines.
    hawaiiarm(p) {
        p.line([[0, 0.05], [1, 0.05]], 0.07);
        p.line([[0, 0.95], [1, 0.95]], 0.07);
        for (let i = 0; i < 2; i++) {
            const x = i * 0.5;
            p.poly([[x, 0.08], [x + 0.5, 0.08], [x + 0.25, 0.36]]);
            p.poly([[x, 0.92], [x + 0.5, 0.92], [x + 0.25, 0.64]]);
        }
        p.line([[0, 0.5], [1, 0.5]], 0.025);
        p.poly([[0.5, 0.42], [0.58, 0.5], [0.5, 0.58], [0.42, 0.5]]);
    },
    hawaiileg(p) {
        p.line([[0, 0.06], [1, 0.06]], 0.09);
        p.line([[0, 0.94], [1, 0.94]], 0.09);
        [0.3, 0.5, 0.7].forEach((y) => p.line([[0, y + 0.08], [0.25, y - 0.06], [0.5, y + 0.08], [0.75, y - 0.06], [1, y + 0.08]],
            0.035));
        [0.2, 0.8].forEach((y) => p.line([[0, y], [1, y]], 0.02));
    },

    // Filipino batok-style: ladders of lines, lattices, zigzags and small hourglass forms.
    batokband(p) {
        [0.05, 0.18, 0.82, 0.95].forEach((y) => p.line([[0, y], [1, y]], 0.03));
        for (let i = 0; i < 6; i++) {
            p.line([[i / 6 + 1 / 12, 0.05], [i / 6 + 1 / 12, 0.18]], 0.025);
            p.line([[i / 6 + 1 / 12, 0.82], [i / 6 + 1 / 12, 0.95]], 0.025);
        }
        p.line([[0, 0.28], [0.5, 0.72], [1, 0.28]], 0.03);
        p.line([[0, 0.72], [0.5, 0.28], [1, 0.72]], 0.03);
        p.poly([[0.5, 0.4], [0.56, 0.5], [0.5, 0.6], [0.44, 0.5]]);
        p.dot(0, 0.5, 0.04);
        p.dot(1, 0.5, 0.04);
    },
    batokarm(p) {
        [0.06, 0.94].forEach((y) => {
            p.line([[0.08, y], [0.92, y]], 0.035);
        });
        p.line([[0.08, 0.12], [0.22, 0.2], [0.36, 0.12], [0.5, 0.2], [0.64, 0.12], [0.78, 0.2], [0.92, 0.12]], 0.03);
        p.line([[0.08, 0.88], [0.22, 0.8], [0.36, 0.88], [0.5, 0.8], [0.64, 0.88], [0.78, 0.8], [0.92, 0.88]], 0.03);
        // A ladder down the middle, zigzags either side, hourglass forms between.
        p.line([[0.44, 0.26], [0.44, 0.74]], 0.025);
        p.line([[0.56, 0.26], [0.56, 0.74]], 0.025);
        for (let i = 0; i < 7; i++) {
            p.line([[0.44, 0.28 + i * 0.075], [0.56, 0.28 + i * 0.075]], 0.02);
        }
        [0.2, 0.8].forEach((x) => p.line([[x, 0.26], [x - 0.07, 0.34], [x, 0.42], [x - 0.07, 0.5], [x, 0.58], [x - 0.07, 0.66],
            [x, 0.74]].map(([a, b]) => [x < 0.5 ? a : 2 * x - a, b]), 0.028));
        [0.32, 0.68].forEach((x) => {
            p.poly([[x - 0.045, 0.38], [x + 0.045, 0.38], [x, 0.5]]);
            p.poly([[x - 0.045, 0.62], [x + 0.045, 0.62], [x, 0.5]]);
        });
    },

    // Amazigh-style: lines, chevrons, lozenges and dots, on the chin, the cheeks and the forearm.
    amazighchin(p, f) {
        const w = 0.0019;
        const top = f.mouthY - 0.011;
        const bottom = f.chinY + 0.003;
        p.line([[0, top], [0, bottom]], w);
        const n = 3;
        for (let i = 0; i < n; i++) {
            const y = top - (i + 0.6) * (top - bottom) / (n + 0.4);
            p.line([[-0.007, y + 0.004], [0, y], [0.007, y + 0.004]], w);
        }
        [-1, 1].forEach((s) => {
            p.dot(s * 0.011, top - 0.006, 0.0016);
            p.dot(s * 0.011, bottom + 0.008, 0.0016);
        });
    },
    amazighcheek(p, f) {
        const w = 0.0022;
        const x = f.x;
        const y = f.y;
        p.dot(x, y + 0.0055, 0.0022);
        p.dot(x - 0.0062, y - 0.004, 0.0022);
        p.dot(x + 0.0062, y - 0.004, 0.0022);
        p.line([[x - 0.0055, y - 0.012], [x, y - 0.017], [x + 0.0055, y - 0.012]], w);
    },
    amazigharm(p) {
        p.line([[0.5, 0.04], [0.5, 0.96]], 0.03);
        for (let i = 0; i < 4; i++) {
            const y = 0.12 + i * 0.07;
            p.line([[0.38, y + 0.05], [0.5, y], [0.62, y + 0.05]], 0.025);
        }
        p.line([[0.5, 0.48], [0.68, 0.62], [0.5, 0.76], [0.32, 0.62], [0.5, 0.48]], 0.03);
        p.dot(0.5, 0.62, 0.035);
        [0.22, 0.78].forEach((x) => {
            p.dot(x, 0.3, 0.025);
            p.dot(x, 0.62, 0.025);
            p.line([[x, 0.4], [x, 0.52]], 0.025);
        });
        p.line([[0.38, 0.88], [0.5, 0.82], [0.62, 0.88]], 0.025);
    },

    // Mehndi: fine lines, petals, dots, paisley and vines (always in henna).
    mehndiarm(p) {
        const cx = 0.5;
        const cy = 0.42;
        p.ring(cx, cy, 0.1, 0.022);
        p.dot(cx, cy, 0.045);
        for (let i = 0; i < 10; i++) {
            const a = i * Math.PI / 5;
            const c = Math.cos(a);
            const s = Math.sin(a);
            const pts = [];
            for (let j = 0; j <= 10; j++) {
                const t = j / 10;
                const r = 0.11 + t * 0.17;
                const off = Math.sin(t * Math.PI) * 0.055;
                pts.push([cx + c * r - s * off, cy + s * r + c * off]);
            }
            for (let j = 10; j >= 0; j--) {
                const t = j / 10;
                const r = 0.11 + t * 0.17;
                const off = -Math.sin(t * Math.PI) * 0.055;
                pts.push([cx + c * r - s * off, cy + s * r + c * off]);
            }
            p.line(pts, 0.016);
            p.dot(cx + c * 0.33, cy + s * 0.33, 0.016);
        }
        // A vine with small leaves down to the wrist, and a row of dots across it.
        p.curve([[0.5, 0.75], [0.44, 0.84], [0.5, 0.97]], 0.018);
        p.leaf(0.47, 0.83, Math.PI * 0.85, 0.12, 0.06);
        p.leaf(0.48, 0.9, Math.PI * 0.12, 0.12, 0.06);
        for (let i = 0; i < 9; i++) {
            p.dot(0.1 + i * 0.1, 0.98, 0.014);
        }
        p.leaf(0.2, 0.12, Math.PI * 0.25, 0.14, 0.07);
        p.leaf(0.8, 0.12, Math.PI * 0.75, 0.14, 0.07);
    },
    mehndileg(p) {
        p.line([[0, 0.12], [1, 0.12]], 0.025);
        for (let i = 0; i < 6; i++) {
            p.dot(i / 6 + 1 / 12, 0.24, 0.025);
        }
        for (let i = 0; i < 2; i++) {
            const x = i * 0.5 + 0.25;
            p.arc(x, 0.42, 0.25, 0, Math.PI, 0.025);
            p.arc(x, 0.42, 0.17, 0, Math.PI, 0.018);
            p.dot(x, 0.52, 0.035);
            p.dot(x - 0.12, 0.84, 0.02);
            p.dot(x, 0.88, 0.025);
            p.dot(x + 0.12, 0.84, 0.02);
        }
        p.line([[0, 0.42], [1, 0.42]], 0.02);
    },

    // Japanese irezumi-style: bold outlines, waves with curling crests, a koi, a peony.
    irezumiwave(p) {
        p.clipCircle(0.5, 0.5, 0.47);
        // Rows of overlapping concentric half circles, each row over the one above it.
        for (let row = 0; row < 6; row++) {
            const y = 0.3 + row * 0.15;
            for (let i = -1; i < 4; i++) {
                const x = i * 0.3 + (row % 2 ? 0.15 : 0);
                p.erase(() => p.dot(x, y, 0.15));
                [0.15, 0.105, 0.06].forEach((r) => p.arc(x, y, r, Math.PI, Math.PI * 2, 0.026));
            }
        }
        // A crest curling over the top.
        p.erase(() => p.poly([[0, 0], [1, 0], [1, 0.3], [0, 0.3]]));
        p.blob([[0.02, 0.36], [0.2, 0.26], [0.42, 0.12], [0.62, 0.08], [0.8, 0.14], [0.84, 0.26], [0.74, 0.3], [0.7, 0.22],
            [0.6, 0.22], [0.5, 0.3], [0.3, 0.36]]);
        p.erase(() => p.spiral(0.74, 0.2, 0.055, 1, 0.022, Math.PI));
        p.ring(0.5, 0.5, 0.465, 0.03);
    },
    irezumikoi(p) {
        const spine = smooth([[0.34, 0.14], [0.5, 0.3], [0.56, 0.5], [0.5, 0.68], [0.4, 0.8]], 8);
        p.poly(outline(spine, (t) => 0.34 * Math.sin(Math.PI * (0.12 + 0.8 * t)) * (1 - t * 0.55) + 0.02));
        p.erase(() => p.poly(outline(spine, (t) => Math.max(0.001, 0.34 * Math.sin(Math.PI * (0.12 + 0.8 * t)) *
            (1 - t * 0.55) - 0.05))));
        // Scales: rows of small arcs.
        for (let i = 6; i < spine.length - 6; i += 3) {
            const [x, y] = spine[i];
            [-0.05, 0, 0.05].forEach((d) => p.arc(x + d, y, 0.03, 0.2, Math.PI - 0.2, 0.014));
        }
        // Eye, fins and a tail fan.
        p.dot(0.38, 0.2, 0.025);
        p.blob([[0.6, 0.34], [0.78, 0.36], [0.72, 0.44], [0.58, 0.42]]);
        p.blob([[0.42, 0.36], [0.24, 0.42], [0.3, 0.48], [0.44, 0.44]]);
        p.blob([[0.42, 0.78], [0.22, 0.8], [0.12, 0.96], [0.32, 0.9], [0.38, 0.98], [0.44, 0.86]]);
        p.curve([[0.1, 0.98], [0.3, 0.92], [0.5, 0.97], [0.7, 0.92], [0.92, 0.98]], 0.025);
    },
    irezumipeony(p) {
        const cx = 0.5;
        const cy = 0.45;
        [[0.38, 7, 0.13, 0], [0.26, 6, 0.11, 0.3], [0.14, 5, 0.08, 0.1]].forEach(([r, n, lobe, turn]) => {
            for (let i = 0; i < n; i++) {
                const a = turn + i * Math.PI * 2 / n;
                const x = cx + Math.cos(a) * (r - lobe * 0.6);
                const y = cy + Math.sin(a) * (r - lobe * 0.6) * 0.86;
                p.arc(x, y, lobe, a - 1.5, a + 1.5, 0.03);
            }
        });
        p.dot(cx, cy, 0.05);
        for (let i = 0; i < 8; i++) {
            p.dot(cx + Math.cos(i * Math.PI / 4) * 0.075, cy + Math.sin(i * Math.PI / 4) * 0.065, 0.014);
        }
        p.leaf(0.24, 0.8, Math.PI * 0.78, 0.22, 0.12);
        p.leaf(0.76, 0.8, Math.PI * 0.22, 0.22, 0.12);
        p.leaf(0.5, 0.82, Math.PI * 0.5, 0.17, 0.1);
    },

    // Celtic knotwork: strands that pass over and under each other in turn.
    celticband(p) {
        p.line([[0, 0.05], [1, 0.05]], 0.05);
        p.line([[0, 0.95], [1, 0.95]], 0.05);
        const strand = (sign, from, to) => {
            const pts = [];
            for (let i = 0; i <= 12; i++) {
                const x = from + (to - from) * i / 12;
                pts.push([x, 0.5 + sign * 0.3 * Math.sin(Math.PI * 2 * x)]);
            }
            return pts;
        };
        // Round each crossing (x 0, 0.5, 1) the strand under first, the one over last, in turn.
        [[0, -1, 1], [0.5, 1, -1], [1, -1, 1]].forEach(([x, under, over]) => {
            p.ribbon(strand(under, x - 0.25, x + 0.25), 0.11, 0.025);
            p.ribbon(strand(over, x - 0.25, x + 0.25), 0.11, 0.025);
        });
    },
    celticknot(p) {
        // Two interlaced rings inside a third, crossing over and under.
        const ring = (x, y, r, from, to) => {
            const pts = [];
            for (let i = 0; i <= 24; i++) {
                const a = from + (to - from) * i / 24;
                pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
            }
            return pts;
        };
        p.ring(0.5, 0.5, 0.45, 0.035);
        p.ribbon(ring(0.38, 0.5, 0.2, 0, Math.PI * 2), 0.08, 0.02);
        p.ribbon(ring(0.62, 0.5, 0.2, 0, Math.PI * 2), 0.08, 0.02);
        // The first ring over the second at their lower crossing (the second is over at the upper one).
        p.ribbon(ring(0.38, 0.5, 0.2, 0.55, 1.3), 0.08, 0.02);
    },
};

/**
 * Draw the facial tattoos of env.look on the face canvas (a drawn face only), after the skin and
 * before the features. Patch designs on a cheek are drawn small; face designs follow the face
 * layout (env's eye, nose and mouth heights).
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {Object} env FaceEnv (px, eye, noseY, mouthY, drawn, skin, look).
 * @returns {boolean} Whether anything was drawn.
 */
export const drawFaceTattoos = (ctx, env) => {
    if (!ctx || !env || !env.drawn || typeof env.px !== 'function') {
        return false;
    }
    const worn = wornTattoos(env.look).filter((t) => ['cheekleft', 'cheekright', 'chin', 'fullface'].indexOf(t.at) >= 0);
    if (!worn.length) {
        return false;
    }
    const [ox, oy] = env.px(0, 0);
    const kx = env.px(1, 0)[0] - ox;
    const ky = env.px(0, 1)[1] - oy;
    const eyeY = env.eye ? env.eye.y : -0.008;
    const noseY = Number.isFinite(env.noseY) ? env.noseY : -0.029;
    const mouthY = Number.isFinite(env.mouthY) ? env.mouthY : -0.052;
    // The chin: below the mouth, above the bottom of the face screen.
    const chinY = Math.max(-0.093, Math.min(mouthY - 0.026, mouthY - 0.036));
    worn.forEach((t) => {
        const side = t.at === 'cheekleft' ? 1 : -1;
        const face = {eyeY: eyeY, noseY: noseY, mouthY: mouthY, chinY: chinY, side: side,
            x: side * 0.047, y: (noseY + mouthY) / 2 + 0.008};
        // The middle the size scales round.
        const centres = {chin: [0, (mouthY + chinY) / 2], fullface: [0, noseY]};
        const centre = centres[t.at] || [face.x, face.y];
        ctx.save();
        try {
            const ink = mix(t.ink, env.skin || '#c99266', 0.12);
            if (t.design.kind === 'face') {
                const k = t.size;
                ctx.setTransform(kx * k, 0, 0, ky * k, ox + kx * centre[0] * (1 - k), oy + ky * centre[1] * (1 - k));
                DRAW[t.id](makePen(ctx, ink, env.skin || '#c99266'), face);
            } else {
                // A small patch design (star, heart, paw) on the cheek, the unit square y down.
                const s = 0.024 * t.size;
                ctx.setTransform(kx * s, 0, 0, -ky * s, ox + kx * (centre[0] - s / 2), oy + ky * (centre[1] + s / 2));
                DRAW[t.id](makePen(ctx, ink, env.skin || '#c99266'), face);
            }
        } catch (error) {
            // A context that cannot draw (a stand-in) leaves the face as it is.
        }
        ctx.restore();
    });
    return true;
};

/**
 * Draw a design flat (a designer tile, a review sheet): a patch in a square, a band as a strip of
 * repeats, a face design on a plain oval face of the skin colour.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {string} id Design id.
 * @param {Object} options {x, y, size (px, the tile's side), ink ('#rrggbb'), skin ('#rrggbb')}
 * @returns {boolean} Whether the design is known.
 */
export const drawTattooTile = (ctx, id, options = {}) => {
    const design = Object.prototype.hasOwnProperty.call(DESIGNS, id) ? DESIGNS[id] : null;
    if (!ctx || !design) {
        return false;
    }
    const x = Number(options.x) || 0;
    const y = Number(options.y) || 0;
    const size = Number(options.size) || 64;
    const ink = design.henna ? INKS.henna : options.ink || INKS.black;
    ctx.save();
    try {
        if (design.kind === 'face') {
            // A face 0.15 m across: skin oval, eyes and mouth as dots and a line, the design under them.
            const k = size / 0.16;
            const px = (mx, my) => [x + size / 2 + mx * k, y + size * 0.42 - my * k];
            ctx.fillStyle = options.skin || '#c99266';
            ctx.beginPath();
            ctx.ellipse(x + size / 2, y + size * 0.5, size * 0.42, size * 0.48, 0, 0, Math.PI * 2);
            ctx.fill();
            drawFaceTattoos(ctx, {px: px, eye: {x: 0.04, y: -0.008}, noseY: -0.029, mouthY: -0.052, drawn: true,
                skin: options.skin || '#c99266', look: {tattoo1: id, tattoo1at: design.at[0], tattoo1size: 'medium',
                    tattoo1ink: Object.keys(INKS).find((name) => INKS[name] === ink) || 'black'}});
            ctx.fillStyle = '#1d2125';
            [-0.04, 0.04].forEach((ex) => {
                const [ax, ay] = px(ex, -0.008);
                ctx.beginPath();
                ctx.arc(ax, ay, size * 0.025, 0, Math.PI * 2);
                ctx.fill();
            });
        } else {
            const n = design.kind === 'band' ? 3 : 1;
            const h = design.kind === 'band' ? size / 3 * (design.tall || 1) : size;
            const top = y + (size - h) / 2;
            ctx.beginPath();
            ctx.rect(x, top, size, h);
            ctx.clip();
            for (let i = 0; i < n; i++) {
                ctx.setTransform(size / n, 0, 0, h, x + i * size / n, top);
                DRAW[id](makePen(ctx, ink, options.skin || null));
            }
        }
    } catch (error) {
        // A context that cannot draw leaves the tile empty.
    }
    ctx.restore();
    return true;
};

// Decals on the limbs.

/**
 * The limb and side of a placement, or null for the face.
 *
 * @param {*} at
 */
const limbOf = (at) => {
    const m = /^(upperarm|forearm|shoulder|thigh|calf)(left|right)$/.exec(at);
    if (m) {
        return {limb: LIMBS[m[1]], side: m[2] === 'left' ? 0 : 1};
    }
    return at === 'neck' ? {limb: LIMBS.neck, side: 1} : null;
};

/**
 * The radius of a piece at height y of its unit geometry (-0.5..0.5), in its radius.
 *
 * @param {*} profile
 * @param {number} y
 */
const profileAt = (profile, y) => {
    if (profile === 'thigh') {
        return THIGH_END + (1 - THIGH_END) * (y + 0.5);
    }
    if (profile === 'calf') {
        const h = Math.max(0, Math.min(1, 0.5 - y));
        for (let i = 1; i < CALF.length; i++) {
            if (h <= CALF[i][0]) {
                const f = (h - CALF[i - 1][0]) / (CALF[i][0] - CALF[i - 1][0]);
                return CALF[i - 1][1] + (CALF[i][1] - CALF[i - 1][1]) * f;
            }
        }
        return CALF[CALF.length - 1][1];
    }
    return 1;
};

// Small vector helpers on [x, y, z].
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
const vcombo = (frame, k) => vnorm([0, 1, 2].map((i) => frame[0][i] * k[0] + frame[1][i] * k[1] + frame[2][i] * k[2]));

/**
 * Lay the limb and neck tattoos of a look on the skin of the body as one decal mesh.
 *
 * @param {Object} kit The avatar's kit (THREE, bg, bm, bt).
 * @param {Object|null} look Clean appearance.
 * @param {Object} parts {upper, lower (avatarbody's upper and lower body), skin (the skin material)}
 * @param {Object|null} previous The last result, removed first.
 * @returns {Object|null} {mesh, update(), remove()} or null (no limb tattoos).
 */
export const dressTattoos = (kit, look, parts, previous = null) => {
    if (previous && typeof previous.remove === 'function') {
        previous.remove();
    }
    const THREE = kit && kit.THREE;
    if (!THREE || !parts || !parts.upper || !parts.skin || typeof document === 'undefined') {
        return null;
    }
    const items = [];
    wornTattoos(look).forEach((t) => {
        const placed = limbOf(t.at);
        if (placed && t.design.kind !== 'face') {
            items.push(Object.assign({}, t, placed));
        }
    });
    if (!items.length) {
        return null;
    }
    // The atlas: strips of two patches (128 px squares) or two bands (256 x 64 px).
    const patches = items.filter((t) => t.design.kind === 'patch');
    const bands = items.filter((t) => t.design.kind === 'band');
    const strips = Math.ceil(patches.length / 2) + Math.ceil(bands.length / 2);
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS.width;
    canvas.height = ATLAS.strip * strips;
    patches.forEach((t, i) => {
        t.cell = [(i % 2) * ATLAS.strip, Math.floor(i / 2) * ATLAS.strip, ATLAS.strip, ATLAS.strip];
    });
    const bandtop = Math.ceil(patches.length / 2) * ATLAS.strip;
    bands.forEach((t, i) => {
        t.cell = [0, bandtop + Math.floor(i / 2) * ATLAS.strip + (i % 2) * ATLAS.strip / 2, ATLAS.width, ATLAS.strip / 2];
    });
    const skin = parts.skin;
    const skinhex = skin.color && typeof skin.color.getHexString === 'function' ? '#' + skin.color.getHexString() : '#c99266';
    const thick = parts.thick || 1;
    // Sizes on the body (m), and the repeats round a band.
    items.forEach((t) => {
        const limb = t.limb;
        t.w = limb.size * t.size;
        t.h = t.design.kind === 'band' ? limb.band * t.size * (t.design.tall || 1) : t.w;
        t.along = t.design.along || limb.along;
        if (t.design.kind === 'band') {
            const radius = {upperarm: 0.054, forearm: 0.045, thigh: 0.075, calf: 0.062, neck: 0.056}[limb.piece === 'shin' ?
                'calf' : limb.piece] || 0.05;
            t.repeats = Math.max(3, Math.round(2 * Math.PI * radius * thick / t.h));
        }
    });
    const ctx = canvas.getContext('2d');
    if (ctx) {
        items.forEach((t) => {
            const [x0, y0, cw, ch] = t.cell;
            ctx.save();
            try {
                ctx.beginPath();
                ctx.rect(x0, y0, cw, ch);
                ctx.clip();
                const ink = mix(t.ink, skinhex, 0.12);
                const n = t.repeats || 1;
                for (let i = 0; i < n; i++) {
                    ctx.setTransform(cw / n, 0, 0, ch, x0 + i * cw / n, y0);
                    DRAW[t.id](makePen(ctx, ink));
                }
            } catch (error) {
                // A context that cannot draw (a stand-in) leaves the cell clear.
            }
            ctx.restore();
        });
    }
    const texture = kit.bt(new THREE.CanvasTexture(canvas));
    if (THREE.SRGBColorSpace) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    texture.anisotropy = 4;
    // Blended (not cut out), so fine lines fade softly with distance instead of breaking up.
    const material = kit.bm(new THREE.MeshStandardMaterial({map: texture, transparent: true, depthWrite: false, alphaTest: 0.02,
        roughness: skin.roughness === undefined ? 0.75 : skin.roughness, metalness: 0, polygonOffset: true,
        polygonOffsetFactor: -2, polygonOffsetUnits: -2}));

    // One geometry: a grid per tattoo, laid again each frame.
    let count = 0;
    const index = [];
    const uvs = [];
    items.forEach((t) => {
        const [cols, rows] = t.design.kind === 'band' ? GRID.band : GRID.patch;
        t.grid = [cols, rows];
        t.start = count;
        const [x0, y0, cw, ch] = t.cell;
        for (let j = 0; j <= rows; j++) {
            for (let i = 0; i <= cols; i++) {
                uvs.push((x0 + cw * i / cols) / canvas.width, 1 - (y0 + ch * j / rows) / canvas.height);
            }
        }
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const a = count + j * (cols + 1) + i;
                const b = a + cols + 1;
                index.push(a, b, a + 1, a + 1, b, b + 1);
            }
        }
        count += (cols + 1) * (rows + 1);
    });
    const geometry = kit.bg(new THREE.BufferGeometry());
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'tattoos';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    parts.upper.group.add(mesh);

    const groups = {upper: parts.upper.group, lower: parts.lower ? parts.lower.group : null};
    const find = (group, name) => (groups[group] ? groups[group].getObjectByName(name) || null : null);
    items.forEach((t) => {
        const n = t.side === 0 ? 'left' : 'right';
        t.piece = find(t.limb.group, t.limb.piece === 'neck' ? 'neck' : n + t.limb.piece);
    });
    const anchors = {upper: [find('upper', 'leftshoulder'), find('upper', 'rightshoulder')],
        lower: [find('lower', 'lefthip'), find('lower', 'righthip')]};
    const UP = new THREE.Vector3(0, 1, 0);
    const axis = new THREE.Vector3();

    const hide = (t) => {
        positions.fill(0, t.start * 3, (t.start + (t.grid[0] + 1) * (t.grid[1] + 1)) * 3);
    };
    const write = (i, p, nrm) => {
        positions[i * 3] = p[0];
        positions[i * 3 + 1] = p[1];
        positions[i * 3 + 2] = p[2];
        normals[i * 3] = nrm[0];
        normals[i * 3 + 1] = nrm[1];
        normals[i * 3 + 2] = nrm[2];
    };

    /**
     * Lay one tattoo on its piece, or hide it (the piece is hidden or not bare skin).
     *
     * @param {Object} t Item.
     * @returns {boolean} Shown.
     */
    const lay = (t) => {
        const piece = t.piece;
        const pair = anchors[t.limb.group];
        if (!piece || !piece.visible || piece.material !== skin || !pair[0] || !pair[1] ||
                (t.limb.group === 'lower' && groups.lower && !groups.lower.visible)) {
            hide(t);
            return false;
        }
        // The body's frame: its right (from the left shoulder or hip to the right), up and forward.
        const right = vnorm(vsub(pair[1].position.toArray(), pair[0].position.toArray()));
        const up = vnorm(vsub([0, 1, 0], right.map((v) => v * right[1])));
        const forward = vcross(up, right);
        const lateral = t.limb.fixed === 1 || t.side === 1 ? right : right.map((v) => -v);
        const frame = [lateral, up, forward];
        const centre = vcombo(frame, t.limb.centre);
        const [cols, rows] = t.grid;
        const band = t.design.kind === 'band';
        const radius = piece.scale.x;
        const at = piece.position.toArray();
        if (t.limb.ball) {
            const eu = vnorm(vsub(up, centre.map((v) => v * vdot(up, centre))));
            const er = vcross(eu, centre);
            for (let j = 0; j <= rows; j++) {
                for (let i = 0; i <= cols; i++) {
                    const x = (i / cols - 0.5) * t.w / radius;
                    const y = (0.5 - j / rows) * t.h / radius;
                    const d = vnorm([0, 1, 2].map((c) => centre[c] + er[c] * x + eu[c] * y));
                    const r = radius * (1 + LIFT.share) + LIFT.metres;
                    write(t.start + j * (cols + 1) + i, [at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r], d);
                }
            }
            return true;
        }
        // A tube: its axis away from the body; the design's middle on the side of it nearest the
        // preferred side (centre), or facing up where the limb points that way (a smooth blend).
        axis.copy(UP).applyQuaternion(piece.quaternion);
        const distal = vnorm(axis.toArray().map((v) => v * t.limb.distal));
        const length = piece.scale.y;
        const across = (v) => vsub(v, distal.map((x) => x * vdot(v, distal)));
        const preferred = across(centre);
        const room = Math.hypot(preferred[0], preferred[1], preferred[2]);
        const upwards = across(up);
        const k = Math.max(0, 0.35 - room) * 3;
        const c = vnorm([0, 1, 2].map((i) => preferred[i] + upwards[i] * k));
        const e = vcross(c, distal);
        const top = [0, 1, 2].map((k) => at[k] - distal[k] * length / 2);
        // Keep the design on the piece (a forearm's ends at the wrist).
        const h = Math.min(t.h, length * 0.92);
        const middle = Math.max(h / 2 + length * 0.03, Math.min(length * 0.97 - h / 2, t.along * length));
        for (let j = 0; j <= rows; j++) {
            const s = middle + (j / rows - 0.5) * h;
            const y = t.limb.distal * (s / length - 0.5);
            const rho = radius * profileAt(t.limb.profile, y);
            const r = rho * (1 + LIFT.share) + LIFT.metres;
            for (let i = 0; i <= cols; i++) {
                const phi = band ? (i / cols - 0.5) * Math.PI * 2 : Math.max(-2.6, Math.min(2.6, (i / cols - 0.5) * t.w / rho));
                const cs = Math.cos(phi);
                const sn = Math.sin(phi);
                const d = [c[0] * cs + e[0] * sn, c[1] * cs + e[1] * sn, c[2] * cs + e[2] * sn];
                write(t.start + j * (cols + 1) + i, [top[0] + distal[0] * s + d[0] * r, top[1] + distal[1] * s + d[1] * r,
                    top[2] + distal[2] * s + d[2] * r], d);
            }
        }
        return true;
    };

    return {
        mesh: mesh,

        /** Lay every tattoo on its piece (call after the body is placed). */
        update() {
            let shown = false;
            items.forEach((t) => {
                shown = lay(t) || shown;
            });
            mesh.visible = shown;
            geometry.attributes.position.needsUpdate = true;
            geometry.attributes.normal.needsUpdate = true;
        },

        /** Take the mesh off the body (its resources are the kit's, freed with the appearance). */
        remove() {
            mesh.removeFromParent();
        },
    };
};
