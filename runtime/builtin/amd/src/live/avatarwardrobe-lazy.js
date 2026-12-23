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
 * Costumes made of parts on the avatar's own skeleton (live/avatarbody-lazy): clothing, not characters.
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
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports only the costumes from history,
 * live/avatarera…-lazy, which get its tools):
 * - COSTUMES: the ids in the designer's order; GROUPS: {id: group}.
 * - buildCostume(kit, id, options) → a dressing, or null for an id this module does not make.
 *   options: {colour, accent, skin ('#rrggbb'), skinmaterial, body: {radius, length}}.
 *   The dressing: {torso: {body, hips} materials, arms: {shoulder, upper, elbow, fore, cuff, left (the same slots,
 *   for the left arm only: a mantle over that shoulder)},
 *   legs: {hip, thigh, knee, shin, ankle, legs, hem}, shoe: {shoe, sole, collar} materials,
 *   shoegeometry: {upper, collar, sole} geometries for setShoe() or null, parts: [Object3D in the
 *   torso's frame], cloth: hanging cloth or null (its mesh, or a group of several, goes in the
 *   avatar's group; update(state) shapes it each frame), rings: false (the plain belt and collar
 *   are left out)}. Everything is kept with kit.bg / kit.bm / kit.bt (freed with the appearance).
 *
 * Budget per costume: one torso canvas texture (512 x 512; legwear and skirts show its hips band
 * through a clone that shares the picture), the cloth-coloured parts in the torso's own material
 * (one mesh: their texture coordinates sit on a palette strip below the torso), metal parts in a
 * second; at most 4 draw calls more than the plain clothes and 3000 triangles of parts.
 * Only the worn costume is built (nothing at start-up).
 *
 * @module     vrroomruntime_builtin/live/avatarwardrobe-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {dresses} from 'vrroomruntime_builtin/live/avatareradress-lazy';
import {plainDresses} from 'vrroomruntime_builtin/live/avatareraservice-lazy';
import {sixteenEighties} from 'vrroomruntime_builtin/live/avatareragown-lazy';
import {renaissance} from 'vrroomruntime_builtin/live/avatareramilan-lazy';
import {coats} from 'vrroomruntime_builtin/live/avatareracoat-lazy';
import {workshopClothes} from 'vrroomruntime_builtin/live/avatareraworkshop-lazy';
import {fortiesAndShowa} from 'vrroomruntime_builtin/live/avatareramodern-lazy';

/** Costume ids, in the designer's order. */
/**
 * The hat a costume brings when nothing else is on the head (the wearer can change or remove it):
 * costume id → hat value of avatarheadwear.
 */
export const COSTUME_HATS = Object.freeze({captain: 'piratehat', deckhand: 'piratehat'});

export const COSTUMES = Object.freeze([
    'pilot', 'cabincrew', 'groundstaff',
    'security', 'police', 'firefighter', 'builder', 'farmer',
    'waiter', 'chef', 'barista', 'receptionist', 'porter', 'postal', 'shop', 'market', 'guide',
    'doctor', 'nurse', 'scrubs',
    'labcoat',
    'teacher', 'librarian', 'gown',
    'summer', 'hoodie', 'cardigan', 'wintercoat', 'dress', 'skirt',
    'office', 'suit', 'tailcoat',
    'kilt', 'yukata', 'hanbok', 'sari', 'kurta', 'dashiki', 'qipao', 'greekteacher', 'greekstudent', 'greekdress',
    'renaissancetunic', 'apprentice', 'scholargown', 'oldgown', 'ridingcoat', 'housekeeper', 'frockcoat', 'eveningdress',
    'workdress', 'shirtsleeves', 'workapron', 'workcoat', 'oldsuit', 'olduniform', 'labapron', 'overcoat', 'suit1940',
    'dress1940', 'tweed', 'coat1940', 'cookapron', 'kappogi', 'workjacket', 'showaschool', 'longcoat', 'borrowedcoat',
    'athlete', 'tracksuit',
    'astronaut', 'knight', 'wizard', 'detective', 'explorer', 'superhero', 'captain', 'deckhand',
]);

/**
 * The costumes with a skirt: seated, their wearer has the knees together, and the cloth falls over them (with the knees
 * apart it lay from one to the other like a table's top). Not the robes: theirs sags between the shins (drapeFront()).
 */
export const SKIRTS = Object.freeze(['dress', 'skirt', 'housekeeper', 'eveningdress', 'workdress', 'dress1940', 'kappogi',
    'coat1940']);

/**
 * The costumes whose cloth lies over the lap no wider than the thighs, the hands on it (closeLap()): the skirts, tunics,
 * buttoned coats and aprons.
 */
export const LAPS = Object.freeze([...SKIRTS, 'renaissancetunic', 'apprentice', 'olduniform', 'overcoat', 'workapron',
    'labapron', 'cookapron', 'barista', 'waiter', 'chef', 'kilt', 'greekstudent', 'wintercoat', 'detective']);

/** The costumes of times with wristwatches but no mobile phones. */
const MIDCENTURY = ['suit1940', 'dress1940', 'tweed', 'coat1940', 'cookapron', 'kappogi', 'workjacket', 'showaschool'];

/** The costumes of times before wristwatches: nobody in them looks at one. */
export const BEFORE_WATCHES = Object.freeze(['greekteacher', 'greekstudent', 'greekdress', 'renaissancetunic', 'apprentice',
    'scholargown', 'oldgown', 'ridingcoat', 'housekeeper', 'frockcoat', 'eveningdress', 'workdress', 'shirtsleeves', 'workapron',
    'workcoat', 'oldsuit', 'olduniform', 'labapron', 'overcoat', 'knight', 'captain', 'deckhand']);

/** The costumes of times before mobile phones: nobody in them takes one out, in any room. */
export const BEFORE_PHONES = Object.freeze([...BEFORE_WATCHES, ...MIDCENTURY]);

/** The costumes with a waistcoat a pocket watch comes out of, instead of a phone. */
export const POCKET_WATCHES = Object.freeze(['tailcoat', 'frockcoat', 'shirtsleeves', 'workcoat', 'oldsuit']);

/** The designer's group of each costume. */
export const GROUPS = Object.freeze({
    pilot: 'travel', cabincrew: 'travel', groundstaff: 'travel',
    security: 'work', police: 'work', firefighter: 'work', builder: 'work', farmer: 'work',
    waiter: 'service', chef: 'service', barista: 'service', receptionist: 'service', porter: 'service', postal: 'service',
    shop: 'service', market: 'service', guide: 'service',
    doctor: 'health', nurse: 'health', scrubs: 'health',
    labcoat: 'science',
    teacher: 'school', librarian: 'school', gown: 'school',
    summer: 'everyday', hoodie: 'everyday', cardigan: 'everyday', wintercoat: 'everyday', dress: 'everyday', skirt: 'everyday',
    office: 'formal', suit: 'formal', tailcoat: 'formal',
    kilt: 'traditional', yukata: 'traditional', hanbok: 'traditional', sari: 'traditional', kurta: 'traditional',
    dashiki: 'traditional', qipao: 'traditional', greekteacher: 'history', greekstudent: 'history', greekdress: 'history',
    renaissancetunic: 'history', apprentice: 'history', scholargown: 'history', oldgown: 'history', ridingcoat: 'history',
    housekeeper: 'history', frockcoat: 'history', eveningdress: 'history', workdress: 'history', shirtsleeves: 'history',
    workapron: 'history', workcoat: 'history', oldsuit: 'history', olduniform: 'history', labapron: 'history',
    overcoat: 'history', suit1940: 'history', dress1940: 'history', tweed: 'history', coat1940: 'history',
    cookapron: 'history', kappogi: 'history', workjacket: 'history', showaschool: 'history', longcoat: 'history',
    borrowedcoat: 'history',
    athlete: 'sport', tracksuit: 'sport',
    astronaut: 'fun', knight: 'fun', wizard: 'fun', detective: 'fun', explorer: 'fun', superhero: 'fun', captain: 'fun',
    deckhand: 'fun',
});

/** Size of a torso texture (px): round the body by up it. */
const TEX = Object.freeze({width: 512, height: 512});

/**
 * Hanging cloth: segments round and rings down; the longest that is a shirt's hem (m), and how much shorter a hem
 * bunches when seated; seated, where the seat is taken to begin (m behind the front of the knees: cloth further back
 * rests on it; pose audit 2026-12-15, a qipao's skirt hung down through a bench beside the thighs).
 */
const CLOTH = Object.freeze({segments: 28, rings: 7, hem: 0.16, bunch: 0.5, seatedge: 0.22, longcloth: 0.64, longrings: 14,
    longsegments: 40});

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
 * With the body ({radius, length}), sizes can be given in metres (oval(), star(), mu(), mt()), so
 * round things stay round on every body shape (the texture is stretched round a wider body).
 *
 * @param {CanvasRenderingContext2D} ctx Context of a TEX-sized canvas.
 * @param {Object|null} body {radius, length} of the body shape, or null.
 * @returns {Object} Painter.
 */
const painter = (ctx, body = null) => {
    const px = (u) => u * TEX.width;
    const py = (t) => (1 - (t + 1) / 2) * TEX.height;
    const radius = body ? body.radius : 0.18;
    const half = body ? body.length / 2 + body.radius : 0.35;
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
        /**
         * A width round the body (u) from metres, at the front of the chest.
         *
         * @param {number} m Metres.
         * @returns {number} u
         */
        mu(m) {
            return m / (Math.PI * 2 * radius * 0.92);
        },
        /**
         * A height (t) from metres.
         *
         * @param {number} m Metres.
         * @returns {number} t
         */
        mt(m) {
            return m / half;
        },
        /**
         * An oval that is round on the body: a button, a badge, a patch.
         *
         * @param {number} u Centre round the body.
         * @param {number} t Centre height.
         * @param {number} m Radius (m).
         * @param {string} colour CSS colour.
         * @param {string} rim CSS colour of a rim, or ''.
         * @param {number} squash Height over width (1 round).
         * @returns {Object} The painter.
         */
        oval(u, t, m, colour, rim = '', squash = 1) {
            ctx.beginPath();
            ctx.ellipse(px(u), py(t), Math.max(1, p.mu(m) * TEX.width),
                Math.max(1, p.mt(m) * squash * TEX.height / 2), 0, 0, Math.PI * 2);
            ctx.fillStyle = colour;
            ctx.fill();
            if (rim) {
                ctx.strokeStyle = rim;
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            return p;
        },
        /**
         * A star (a badge, an emblem, a pattern), round on the body.
         *
         * @param {number} u Centre round the body.
         * @param {number} t Centre height.
         * @param {number} m Outer radius (m).
         * @param {string} colour CSS colour.
         * @param {number} points Number of points.
         * @param {number} inner Inner radius over the outer one.
         * @returns {Object} The painter.
         */
        star(u, t, m, colour, points = 5, inner = 0.45) {
            const rx = p.mu(m) * TEX.width;
            const ry = p.mt(m) * TEX.height / 2;
            ctx.beginPath();
            for (let k = 0; k < points * 2; k++) {
                const a = Math.PI * k / points - Math.PI / 2;
                const f = k % 2 ? inner : 1;
                const x = px(u) + Math.cos(a) * rx * f;
                const y = py(t) + Math.sin(a) * ry * f;
                if (k) {
                    ctx.lineTo(x, y);
                } else {
                    ctx.moveTo(x, y);
                }
            }
            ctx.closePath();
            ctx.fillStyle = colour;
            ctx.fill();
            return p;
        },
        /**
         * Horizontal stripes all round between two heights.
         *
         * @param {number} t0 Lower height.
         * @param {number} t1 Upper height.
         * @param {number} period Stripe spacing (t).
         * @param {number} width Stripe height (t).
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        stripes(t0, t1, period, width, colour) {
            for (let t = t1 - period / 2; t > t0; t -= period) {
                p.band(t - width / 2, t + width / 2, colour);
            }
            return p;
        },
        /**
         * A check (gingham, plaid) over a band: lines across and up in a colour, half see-through.
         *
         * @param {number} t0 Lower height.
         * @param {number} t1 Upper height.
         * @param {number} cell Cell size (px; divides 256 so it repeats round a leg).
         * @param {string} colour CSS colour.
         * @param {number} alpha Opacity of each line.
         * @returns {Object} The painter.
         */
        check(t0, t1, cell, colour, alpha = 0.5) {
            const top = py(t1);
            const bottom = py(t0);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = colour;
            for (let x = 0; x < TEX.width; x += cell) {
                ctx.fillRect(x, top, cell / 2, bottom - top);
            }
            for (let y = bottom - cell / 2; y > top; y -= cell) {
                ctx.fillRect(0, y, TEX.width, Math.min(cell / 2, y - top));
            }
            ctx.restore();
            return p;
        },
        /**
         * Text (a number on a bib or a jersey), centred.
         *
         * @param {number} u Centre round the body.
         * @param {number} t Centre height.
         * @param {string} words The text.
         * @param {number} size Font size (px).
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        text(u, t, words, size, colour) {
            ctx.save();
            ctx.fillStyle = colour;
            ctx.font = 'bold ' + size + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(words, px(u), py(t));
            ctx.restore();
            return p;
        },
        /**
         * A zip: a line with teeth.
         *
         * @param {number} u Round the body.
         * @param {number} t0 Lower end.
         * @param {number} t1 Upper end.
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        zip(u, t0, t1, colour) {
            p.line([[u, t0], [u, t1]], colour, 2);
            for (let y = py(t1); y < py(t0); y += 4) {
                ctx.fillStyle = colour;
                ctx.fillRect(px(u) - 3, y, 6, 1.5);
            }
            return p;
        },
        /**
         * Knitted ribs: fine lines up the cloth between two heights.
         *
         * @param {number} t0 Lower height.
         * @param {number} t1 Upper height.
         * @param {string} colour CSS colour.
         * @param {number} spacing Rib spacing (px).
         * @returns {Object} The painter.
         */
        ribs(t0, t1, colour, spacing = 5) {
            ctx.save();
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = colour;
            for (let x = 0; x < TEX.width; x += spacing) {
                ctx.fillRect(x, py(t1), 1.5, py(t0) - py(t1));
            }
            ctx.restore();
            return p;
        },
        /**
         * Two rows of blocks in turn all round (a chequered band).
         *
         * @param {number} t0 Lower height.
         * @param {number} t1 Upper height.
         * @param {number} count Blocks round the body in a row.
         * @param {string} a CSS colour.
         * @param {string} b CSS colour.
         * @returns {Object} The painter.
         */
        chequer(t0, t1, count, a, b) {
            const w = TEX.width / count;
            const top = py(t1);
            const h = (py(t0) - top) / 2;
            for (let k = 0; k < count; k++) {
                ctx.fillStyle = k % 2 ? a : b;
                ctx.fillRect(k * w, top, w + 0.5, h);
                ctx.fillStyle = k % 2 ? b : a;
                ctx.fillRect(k * w, top + h, w + 0.5, h);
            }
            return p;
        },
        /**
         * Soft shading down the sides (a lit front, darker flanks), over everything painted so far.
         *
         * @param {number} amount Darkest share at the sides.
         * @returns {Object} The painter.
         */
        shade(amount = 0.12) {
            const g = ctx.createLinearGradient(0, 0, TEX.width, 0);
            g.addColorStop(0, 'rgba(0,0,0,' + amount * 0.5 + ')');
            g.addColorStop(0.25, 'rgba(0,0,0,' + amount + ')');
            g.addColorStop(0.5, 'rgba(0,0,0,0)');
            g.addColorStop(0.75, 'rgba(0,0,0,' + amount + ')');
            g.addColorStop(1, 'rgba(0,0,0,' + amount * 0.5 + ')');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, TEX.width, TEX.height);
            return p;
        },
        /**
         * Fill between two heights that change round the body (a waistcoat's V and arm holes).
         *
         * @param {Function|number} lo Lower height, or a function of the lathe angle (0 the back, π the front).
         * @param {Function|number} hi Upper height, or a function of the lathe angle.
         * @param {string} colour CSS colour.
         * @returns {Object} The painter.
         */
        columns(lo, hi, colour) {
            ctx.fillStyle = colour;
            for (let x = 0; x < TEX.width; x++) {
                const phi = (x + 0.5) / TEX.width * Math.PI * 2;
                const a = typeof lo === 'function' ? lo(phi) : lo;
                const b = typeof hi === 'function' ? hi(phi) : hi;
                if (b > a) {
                    ctx.fillRect(x, py(b), 1, py(a) - py(b));
                }
            }
            return p;
        },
        /**
         * Paint something that crosses the back middle (u 0 and 1) on both sides of the seam:
         * draw(offset) is called with 0 and with 1 (add it to u).
         *
         * @param {Function} draw Called with the u offset.
         * @returns {Object} The painter.
         */
        back(draw) {
            draw(0);
            draw(1);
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
 * @param {Object|null} body {radius, length}: the painter's sizes in metres fit this body.
 * @returns {Object|null} THREE.CanvasTexture, or null without a document.
 */
const paintTexture = (kit, paint, body = null) => {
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
    paint(painter(ctx, body));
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
 * How thick hanging cloth takes the legs to be (m before limbThickness, at the hip and the knee, and the share less at
 * the knee and the ankle), [standing, seated]: seated, the swept legs at their fullest.
 */
const LEG_FILL = Object.freeze({thigh: [0.078, 0.1], thightaper: [0.25, 0.34], shin: [0.058, 0.072], shintaper: [0.25, 0.3]});

/**
 * How far out the legs under the cloth reach in one direction between two heights (hangingCloth()), with the cloth's
 * gap: a leg counts only where its near side is inside the cloth (the cloth would cut it); one wholly beyond it (a shin
 * out in front of a short hem) leaves it alone, or the one column facing it would jump out to it.
 *
 * @param {number[][]} samples Leg samples [x, y, z, radius, ...] in the body's frame.
 * @param {number} top The upper height (m, not included).
 * @param {number} bottom The lower height (m).
 * @param {number} dx The direction's x.
 * @param {number} dz The direction's z.
 * @param {number} radius How far out the cloth is there (m).
 * @param {number} segments How many columns the cloth has round, for a robe on a chair: a leg is met where this column's
 *     line meets it, round (counted whole, any leg off to the side held every column out to the knees' front, and the
 *     robe's front stood out in one dome like a belly; MAVR Overseer, 2026-12-15); or 0 (any leg in its way, whole).
 * @returns {number} m (0 if no sample lies there).
 */
const legsOut = (samples, top, bottom, dx, dz, radius, segments) => {
    let out = 0;
    // A robe on a chair: a leg is round, so a column beside its middle meets it further back than one in line with it
    // (each knee a ridge, the cloth between them back), widened by half a column's spacing (the cloth runs straight
    // between columns, so no leg comes through between two). smoothBehind() then softens the ridges down to this.
    const half = segments ? radius * 2 * Math.PI / segments : 0;
    samples.forEach(([sx, sy, sz, sr]) => {
        const along = sx * dx + sz * dz;
        const beside = Math.abs(sx * dz - sz * dx);
        const reach = sr + CLOTH_GAP + half;
        if (sy < top && sy >= bottom && along - sr - CLOTH_GAP < radius && (!segments || beside < reach)) {
            out = Math.max(out, segments ? along + Math.sqrt(reach * reach - beside * beside) - half :
                along + sr + CLOTH_GAP);
        }
    });
    return out;
};

/**
 * The top of the legs under a column of cloth at a radius (m, room y), or -Infinity: the parts of them in its way, at
 * most that far out along its direction and beside it by less than their own radius (a snug hem rests on them).
 *
 * @param {number[][]} samples Leg samples [x, y, z, r, onthigh] (relative to the body's centre).
 * @param {number} dx Column direction x.
 * @param {number} dz Column direction z.
 * @param {number} radius How far out the cloth is there (m).
 * @returns {number} y.
 */
const legsTop = (samples, dx, dz, radius) => {
    let top = -Infinity;
    samples.forEach(([sx, sy, sz, sr]) => {
        const along = sx * dx + sz * dz;
        const beside = Math.abs(sx * dz - sz * dx);
        if (along > 0 && along - sr - CLOTH_GAP < radius && beside < sr + CLOTH_GAP) {
            top = Math.max(top, sy + sr + CLOTH_GAP);
        }
    });
    return top;
};

/** On foot, how far above and below a point of cloth a leg is in its way (m, at least: the legs' samples are 7 cm apart). */
const LEG_STEP = 0.045;

/** On foot, how many columns round the legs' own roundness is widened by half of (legsOut()): a full robe's. */
const LEG_COLUMNS = 40;

/** Seated, how much of a column's lie over a leg the next column takes (and so on round, less each time). */
const LAP_SPREAD = 0.7;
/**
 * @var {number} A short closed hem (a jumper's, a T-shirt's: CLOTH.hem long at most, no opening, all round) is snug: its top
 * this far (m) outside the torso, where other cloth's top keeps 8 mm or the waist's radius. Seated it hangs on the body and
 * the legs push it out where they are; it never lies out over the lap (from the waist, level with the hip joints, the lap
 * made a brim out to the thighs' sides and a flap beside the hands). Pose audit fault 6.
 */
const SNUG = 0.003;

/**
 * Seated, spread where the cloth lies out over a leg to the columns either side, less with each column (hangingCloth()):
 * a raised knee tents the cloth round it, never one column standing out alone like a fin with the next ones hanging from
 * the waist. A column over a leg of its own goes as far out and as high as either. Never on to a snug hem's columns (SNUG):
 * they stay on the body. (Stopped behind the hips for all cloth, a long skirt's seated hem stuck out in a shard there.)
 *
 * @param {Object[]} cols Each column {still (it takes no share), r0, waist, reach, lap} (reach and lap changed in place).
 * @param {boolean} ring The columns go all round (the last is the first); otherwise never across the opening.
 */
const spreadLap = (cols, ring) => {
    const n = ring ? cols.length - 1 : cols.length;
    const lies = cols.map((col) => (col.reach > col.r0 + 0.01 ? {out: col.reach - col.r0, up: col.lap - col.waist} :
        {out: 0, up: 0}));
    // One way and back (twice round a ring): each column takes a share of the one before it.
    const order = [];
    for (let k = 0; k < (ring ? 2 * n : n); k++) {
        order.push(k % n);
    }
    [order, order.slice().reverse()].forEach((pass) => {
        for (let k = 1; k < pass.length; k++) {
            const from = lies[pass[k - 1]];
            const to = lies[pass[k]];
            if (from.out * LAP_SPREAD > 0.01 && !cols[pass[k]].still) {
                to.up = to.out > 0 ? Math.max(to.up, from.up * LAP_SPREAD) : from.up * LAP_SPREAD;
                to.out = Math.max(to.out, from.out * LAP_SPREAD);
            }
        }
    });
    if (ring) {
        lies[n] = lies[0];
    }
    cols.forEach((col, i) => {
        if (lies[i].out > 0.01) {
            col.reach = col.r0 + lies[i].out;
            col.lap = col.waist + lies[i].up;
        }
    });
};

/**
 * Seated in a skirt, a tunic or an apron (LAPS): each column lies out only to where its line leaves the outline round both thighs.
 * Its reach is how far they come in its direction, and out along the column that is beyond them at the lap's corners: the
 * lap was a table's top, half as wide again as the legs.
 *
 * @param {Object[]} cols Each column {dx, dz, r0, waist, reach, lap} (reach and lap changed in place).
 */
const closeLap = (cols) => {
    const reaches = cols.map((col) => col.reach);
    const laps = cols.map((col) => col.lap);
    cols.forEach((col) => {
        cols.forEach((other, j) => {
            const along = col.dx * other.dx + col.dz * other.dz;
            if (along > 0.05 && reaches[j] > 0 && reaches[j] / along < col.reach) {
                col.reach = reaches[j] / along;
                col.lap = laps[j];
            }
        });
        if (col.reach <= col.r0 + 0.01) {
            [col.reach, col.lap] = [0, col.waist];
        }
    });
};

/**
 * A column's neighbour on a ring of radii: round the ring where it closes, else mirrored at an open edge.
 *
 * @param {number[]} was The radii.
 * @param {number} k The neighbour's column.
 * @param {number} i The column whose neighbour it is.
 * @param {number} last How many columns the ring has (without a closing repeat).
 * @param {boolean} ring Whether the ring closes.
 * @returns {number} The neighbour's radius.
 */
const neighbour = (was, k, i, last, ring) => {
    if (k >= 0 && k < last) {
        return was[k];
    }
    return ring ? was[(k + last) % last] : was[2 * i - k];
};

/**
 * How much smoothBehind() evens a column out towards its neighbours both ways (0: only outwards).
 *
 * Behind the hips: fully from 60 degrees off straight behind, fading out to the sides. And, a robe on a chair, at the
 * front's corners (45 degrees off straight ahead, beside the knees: no leg there), where the cloth falling over the
 * seat's side meets the cloth hanging from the knees in a box's edge; and all over its front: the knees' ridges soften
 * and the cloth between them comes out to them, never in past where the legs hold it (floor; a knee pushing its column
 * alone out made a sharp ridge, and pushing every column out, one dome like a belly; MAVR Overseer, 2026-12-15).
 *
 * @param {Object} col The column.
 * @param {boolean} draped A robe on a chair, below its top ring.
 * @returns {number} The weight, 0 to 1.
 */
const evenWeight = (col, draped) => {
    if (col.still) {
        return 0;
    }
    const front = draped && col.dz < 0;
    const corner = front ? Math.max(0, 4 * Math.abs(col.dx * col.dz) - 1) : 0;
    return Math.max(corner, front ? 1 : 0, Math.min(1, (col.dz - 0.2) / 0.3));
};

/**
 * Seated, smooth each ring's distance out across the columns behind the hips (no leg there to shape it): a column given a
 * small share of the lap over the thighs (spreadLap()) hung straight from it while the one beside it flared, and the hem
 * folded in and out behind (the gown's and the wizard's robe's). Over the legs a point drawn in from its neighbours is
 * only brought out to them (the front's corners, where the cloth falling over the seat's side meets the cloth hanging
 * from the knees). Each ring's own radius, never its height.
 *
 * @param {Float32Array} positions The cloth's vertex positions (changed in place).
 * @param {Object[]} cols Each column {dx, dz}.
 * @param {number[]} shift [x, z] of the ring's middle.
 * @param {number} rings How many rings below the top one.
 * @param {Object|null} chair On a chair, its seat (overSeat(), and its front edge: front): cloth fallen past its side
 *     stays outside it.
 * @param {number} top The seat's top (m, as the points' heights).
 * @param {Float32Array} floor For each point (ring by ring), how far out the legs hold it (m; -Infinity where they do not).
 * @param {boolean} ring A robe on a chair whose columns go all round (the last is the first: the front's middle is
 *     evened too).
 */
const smoothBehind = (positions, cols, shift, rings, chair, top, floor, ring) => {
    const n = cols.length;
    for (let r = 1; r <= rings; r++) {
        const radius = cols.map((col, i) => {
            const at = (r * n + i) * 3;
            return (positions[at] - shift[0]) * col.dx + (positions[at + 2] - shift[1]) * col.dz;
        });
        // Cloth fallen past a chair's side (below its top, beside the seat) is not drawn back in over the seat: at least
        // this far out (fully 0.1 m below the top, so a point only just fallen does not stand out from its neighbours
        // on the seat), kept to in every pass so its neighbours even out round it.
        const least = cols.map((col, i) => {
            const down = top - positions[(r * n + i) * 3 + 1];
            const beside = chair && Number.isFinite(chair.half) && Math.abs(col.dx) > 0.1 && col.dz * radius[i] > chair.front;
            if (!beside || down <= 0) {
                return -Infinity;
            }
            const out = (Math.sign(col.dx) * (chair.half + 0.005) + chair.x - shift[0]) / col.dx;
            return radius[i] + Math.min(1, down / 0.1) * (out - radius[i]);
        }).map((v, i) => Math.max(v, floor[r * n + i]));
        const last = ring ? n - 1 : n;
        const passes = chair ? DRAPE_PASSES : SMOOTH_PASSES;
        for (let pass = 0; pass <= passes; pass++) {
            radius.forEach((v, i) => {
                radius[i] = Math.max(v, least[i]);
            });
            if (pass === passes) {
                break;
            }
            const was = radius.slice();
            // A robe on a chair evens its opening's edges too, towards their one neighbour (between the knees, held by no
            // leg, the wizard's front edge sagged 0.14 m behind the cloth beside it).
            const edges = chair ? 0 : 1;
            for (let i = ring ? 0 : edges; i < last - (ring ? 0 : edges); i++) {
                const w = evenWeight(cols[i], chair && r >= 2);
                const even = ((neighbour(was, i - 1, i, last, ring) + neighbour(was, i + 1, i, last, ring)) / 2 - was[i]) / 2;
                // Elsewhere over the legs only outwards, so never into a leg (a point drawn in from its neighbours).
                radius[i] = was[i] + (w > 0 ? w * even : Math.max(0, cols[i].still ? 0 : even));
            }
        }
        if (ring) {
            radius[n - 1] = radius[0];
        }
        cols.forEach((col, i) => {
            const at = (r * n + i) * 3;
            positions[at] = col.dx * radius[i] + shift[0];
            positions[at + 2] = col.dz * radius[i] + shift[1];
            // Never under a chair's top within its outline: there it lies on the seat (where the fall over the side
            // fades out towards the back, a little of it went down into the seat).
            if (chair && Number.isFinite(chair.half) && positions[at + 1] < top &&
                    Math.abs(positions[at] - chair.x) < chair.half && col.dz * radius[i] > chair.front &&
                    positions[at + 2] < chair.z + SEAT_BACK) {
                positions[at + 1] = top;
            }
        });
    }
    if (chair && Number.isFinite(chair.half)) {
        edgeOut(positions, n, rings, chair, top);
    }
};

/**
 * On a chair, a point fallen past the seat's side next to one lying on it (down the column, round the ring or across)
 * stays level with the seat's top, so the cloth between them runs out over the edge before it falls: from a point lying
 * well inside down to the fallen one it ran under the seat's top, and the board's edge came through it (up to 20 mm, the
 * lecture seat's; MAVR Overseer, 2026-12-15: "Show me ... no cloth passes through the arm or the rail").
 *
 * @param {Float32Array} positions The cloth's vertex positions (changed in place).
 * @param {number} n How many columns.
 * @param {number} rings How many rings below the top one.
 * @param {Object} chair Its seat (overSeat()).
 * @param {number} top The seat's top (m).
 */
const edgeOut = (positions, n, rings, chair, top) => {
    const beside = (k) => Math.abs(positions[k * 3] - chair.x) >= chair.half;
    const onSeat = (k) => positions[k * 3 + 1] >= top - 1e-4 && !beside(k);
    const fallen = (k) => positions[k * 3 + 1] < top - 1e-4 && beside(k);
    const lift = [];
    for (let r = 0; r <= rings; r++) {
        for (let i = 0; i < n; i++) {
            const k = r * n + i;
            let next = false;
            [-1, 0, 1].forEach((dr) => [-1, 0, 1].forEach((di) => {
                const m = k + dr * n + di;
                next = next || ((dr || di) && r + dr >= 0 && r + dr <= rings && i + di >= 0 && i + di < n && onSeat(m));
            }));
            if (fallen(k) && next) {
                lift.push(k);
            }
        }
    }
    lift.forEach((k) => {
        positions[k * 3 + 1] = top;
    });
};
/**
 * Seated on a chair, a robe's front (within 70 degrees of straight ahead) falls from the knees in a near-straight
 * line, with the knees as low ridges and the cloth between them sagging back a little, deepest at the hem (DRAPE_SAG):
 * each column's profile down is its upper hull (no dip under the bust or the lap that the knees push out again: the
 * hanbok's front read as two balloons, and the knees and the sag between them 69 mm deep; MAVR Overseer, 2026-12-15),
 * and in each ring the columns between the two knees' ridges lie on a smooth curve between them. Never in past where the
 * legs hold a point (floor).
 *
 * @param {Float32Array} positions The cloth's vertex positions (changed in place).
 * @param {Object[]} cols Each column {dx, dz, still, lap}.
 * @param {number[]} shift [x, z] of the ring's middle.
 * @param {number} rings How many rings below the top one.
 * @param {number} top The seat's top (m, as the points' heights).
 * @param {Float32Array} floor For each point (ring by ring), how far out the legs hold it (m; -Infinity where they do not).
 * @param {boolean} ring The columns go all round (the last is the first).
 */
const drapeFront = (positions, cols, shift, rings, top, floor, ring) => {
    const n = cols.length;
    const last = ring ? n - 1 : n;
    const front = [];
    for (let i = 0; i < last; i++) {
        if (!cols[i].still && cols[i].dz < -HULL_FROM) {
            front.push(i);
        }
    }
    if (front.length < 3) {
        return;
    }
    const out = (r, i) => (positions[(r * n + i) * 3] - shift[0]) * cols[i].dx +
        (positions[(r * n + i) * 3 + 2] - shift[1]) * cols[i].dz;
    const radius = [];
    for (let r = 0; r <= rings; r++) {
        radius.push(cols.map((col, i) => out(r, i)));
    }
    // Down each column: its upper hull by height (a point behind the straight line between two others, one above it and
    // one below, comes out to it), leaving out points lying at the seat's top, fading in from HULL_FROM (where it began at
    // once, the corner beside the lap stood 50 mm off its neighbours; begun at 60 degrees off ahead, the columns beside the
    // knees kept their dip in a crease) to fully 30 degrees nearer ahead.
    front.forEach((i) => {
        const was = radius.map((row) => row[i]);
        const y = radius.map((row, r) => positions[(r * n + i) * 3 + 1]);
        const hangs = y.map((h, r) => r > 0 && Math.abs(h - top) > 0.002 && h < y[r - 1] - 0.001);
        const w = Math.min(1, (-cols[i].dz - HULL_FROM) / 0.3);
        for (let r = 1; r < rings; r++) {
            if (!hangs[r]) {
                continue;
            }
            let hull = was[r];
            for (let a = 0; a < r; a++) {
                for (let b = r + 1; b <= rings; b++) {
                    if ((a === 0 || hangs[a]) && hangs[b] && y[a] > y[r] && y[r] > y[b]) {
                        hull = Math.max(hull, was[a] + (was[b] - was[a]) * (y[a] - y[r]) / (y[a] - y[b]));
                    }
                }
            }
            radius[r][i] = was[r] + w * (hull - was[r]);
        }
    });
    // Across each ring, from one knee's ridge to the other's (round the front, by angle; an open front's edges side by
    // side): a smooth curve, back from the straight line between the ridges by up to DRAPE_SAG at its middle, more the
    // further below the lap.
    const angle = (i) => Math.atan2(cols[i].dx, -cols[i].dz);
    const order = front.filter((i) => cols[i].dz < -0.5).sort((p, q) => angle(p) - angle(q));
    for (let r = 1; r <= rings; r++) {
        const depth = (i) => -radius[r][i] * cols[i].dz;
        // A knee's ridge is the column its leg holds furthest out on its side (the cloth furthest out there may be beside
        // the middle, where one knee is further forward than the other).
        const held = (i) => -floor[r * n + i] * cols[i].dz;
        const ridge = (side) => order.filter((i) => Math.sign(cols[i].dx) === side && floor[r * n + i] > 0)
            .reduce((best, i) => (best < 0 || held(i) > held(best) ? i : best), -1);
        const left = ridge(-1);
        const right = ridge(1);
        if (left < 0 || right < 0) {
            continue;
        }
        const from = angle(left);
        const to = angle(right);
        order.forEach((i) => {
            const s = (angle(i) - from) / (to - from);
            if (s <= 0 || s >= 1) {
                return;
            }
            const y = positions[(r * n + i) * 3 + 1];
            // At the lap as it was, fully on the curve DRAPE_DEPTH below it.
            const below = Math.max(0, Math.min(1, (cols[i].lap - y) / DRAPE_DEPTH));
            const want = depth(left) + (depth(right) - depth(left)) * s - DRAPE_SAG * Math.sin(Math.PI * s) ** 2;
            radius[r][i] = Math.max(radius[r][i] + below * (want / -cols[i].dz - radius[r][i]), floor[r * n + i]);
        });
        // A ridge (a shin's, held out by it) standing more than RIDGE_MOST off its neighbours' middle brings the lower
        // neighbour out to it, never in (the shins made ridges 33 mm off their neighbours).
        for (let pass = 0; pass < 20; pass++) {
            for (let k = 1; k < order.length - 1; k++) {
                const [a, i, b] = [order[k - 1], order[k], order[k + 1]];
                const over = radius[r][i] - (radius[r][a] + radius[r][b]) / 2 - RIDGE_MOST;
                if (over > 0) {
                    radius[r][radius[r][a] < radius[r][b] ? a : b] += 2 * over;
                }
            }
        }
    }
    for (let r = 1; r <= rings; r++) {
        front.forEach((i) => {
            const at = (r * n + i) * 3;
            positions[at] = cols[i].dx * radius[r][i] + shift[0];
            positions[at + 2] = cols[i].dz * radius[r][i] + shift[1];
        });
        if (ring) {
            positions[(r * n + n - 1) * 3] = positions[(r * n) * 3];
            positions[(r * n + n - 1) * 3 + 2] = positions[(r * n) * 3 + 2];
        }
    }
};
/** @var {number} drapeFront() straightens a robe's columns from this far round towards ahead (-dz, 0.35: 70 degrees off). */
const HULL_FROM = 0.35;
/** @var {number} How far (m) a robe's front on a chair sags back between the knees' ridges at most (drapeFront()). */
const DRAPE_SAG = 0.008;
/** @var {number} The most (m) a robe's front on a chair stands out from its neighbours' middle at a ridge (drapeFront()). */
const RIDGE_MOST = 0.022;
/** @var {number} How far (m) below the lap the sag between the knees comes to its full depth (drapeFront()). */
const DRAPE_DEPTH = 0.25;
/**
 * Seated, no point of the cloth hangs lower than both its neighbours in its ring, nor more than STEP_MOST below either:
 * the column at a lap's corner, beside a knee where the cloth beyond rests on the seat, hung longest of all (the lap is
 * lowest at the thigh's side) in a point under the skirt, and the cloth hanging from the knees ended at its sides in a
 * sheer edge 0.15 m deep, a strip seen past the hip (MAVR Overseer, 2026-12-15). So the hem comes down from the seat to
 * the knees over a few columns. Points are only raised, never lowered (so never into a leg), and never above the ring
 * over them. Not a snug hem's columns (still): they hang on the body.
 *
 * @param {Float32Array} positions The cloth's vertex positions (changed in place).
 * @param {Object[]} cols Each column {still}.
 * @param {number} rings How many rings below the top one.
 * @param {boolean} ring The columns go all round (the last is the first).
 * @param {number} most The most (m) a point hangs below a neighbour: STEP_MOST on a chair for cloth to mid-calf
 *     (STEP_LENGTH long at most), none for longer (a robe to the ankles falls from the knees to the floor beside the seat)
 *     or sitting on the floor.
 */
const noPoints = (positions, cols, rings, ring, most) => {
    const n = cols.length;
    const last = ring ? n - 1 : n;
    for (let r = 1; r <= rings; r++) {
        const at = (i) => (r * n + i) * 3 + 1;
        for (let pass = 0; pass < STEP_PASSES; pass++) {
            const was = cols.map((col, i) => positions[at(i)]);
            for (let i = 0; i < last; i++) {
                // Round a ring the first and last are neighbours; across an opening they are not (-1).
                const wrap = (k) => (ring ? (k + last) % last : k);
                const before = i > 0 || ring ? wrap(i - 1) : -1;
                const after = i < last - 1 || ring ? wrap(i + 1) : -1;
                if (cols[i].still) {
                    continue;
                }
                const near = [before, after].filter((k) => k >= 0).map((k) => was[k]);
                let y = Math.max(was[i], Math.max(...near) - most);
                if (near.length === 2) {
                    y = Math.max(y, Math.min(...near));
                }
                // Raised no higher than the ring over it, but never lowered (over raised knees the lower rings are the
                // higher ones).
                positions[at(i)] = Math.max(was[i], Math.min(y, positions[((r - 1) * n + i) * 3 + 1]));
            }
        }
        if (ring) {
            positions[(r * n + n - 1) * 3 + 1] = positions[(r * n) * 3 + 1];
        }
    }
};
/** @var {number} Seated, the most (m) a point of the cloth hangs below a neighbour in its ring (noPoints()). */
const STEP_MOST = 0.03;
/**
 * @var {number} Cloth this long at most (m: to mid-calf, the long skirt) comes down from the seat to the knees gently
 * (noPoints()).
 */
const STEP_LENGTH = 0.62;
/** @var {number} How many times noPoints() goes round each ring (a sheer edge comes down over this many columns). */
const STEP_PASSES = 6;
/** @var {number} How many times smoothBehind() evens out each ring. */
const SMOOTH_PASSES = 3;
/** @var {number} How many times smoothBehind() evens out each ring of a robe on a chair (its corners round). */
const DRAPE_PASSES = 10;

/** @var {number} How far past a seat's front edge (m) cloth goes round it before it falls. */
const SEAT_ROUND = 0.03;
/** @var {number} Seated, how far back (m per m down) cloth hanging in front from the knees falls as it goes down. */
const CLOTH_SAG = 0.28;
/**
 * @var {number} Half a chair seat's width (m): the room kit's chair is 0.44 m wide (room-kit tools/props.py chair()), the
 * lecture theatre's seat 0.48 m (rooms/lecture.py seat_proto()), so a robe falls past both. A seat not wide
 * (seats.js seatShape()) has no top WIDE_REACH (0.27 m) to both sides of its point; the sitter's seat carries no width.
 */
const SEAT_HALF = 0.25;
/** @var {number} How far behind the seat's point (where the hips are) a chair's seat ends, at its back if it has one (m). */
const SEAT_BACK = 0.18;

/**
 * Seated on a chair, where a point of cloth that would hang below the seat's top lies instead: out across the seat by the
 * length it would have hung (from where it meets the seat), and down over the seat's side or front edge with what is left
 * when it gets there. A chair's back stops it behind (it bunches there). All in the body's frame, from the body's centre.
 *
 * @param {Object} chair {x, z (the seat's middle), half (half its width, Infinity for a bench), back (boolean)}.
 * @param {number} dx The column's direction x.
 * @param {number} dz The column's direction z.
 * @param {number} radius How far out along the column the point meets the seat (m, from the ring's middle).
 * @param {number[]} shift [x, z] of the ring's middle from the body's centre.
 * @param {number} length How much cloth is left below the seat's top there (m).
 * @param {number} front The seat's front edge (z; ahead is less).
 * @returns {Object} {out: its distance out along the column (m, from the ring's middle as radius is), down: how far below
 *     the seat's top it hangs (m)}
 */
const overSeat = (chair, dx, dz, radius, shift, length, front) => {
    const px = dx * radius + shift[0];
    const pz = dz * radius + shift[1];
    // How far it can go along (dx, dz) before an edge.
    let edge = Infinity;
    let stops = false;
    if (Number.isFinite(chair.half) && Math.abs(dx) > 1e-6) {
        const side = chair.x + Math.sign(dx) * chair.half;
        edge = Math.min(edge, Math.max(0, (side - px) / dx));
    }
    if (dz < -1e-6) {
        // The front edge as the cloth's own lifting measures it (dz * radius, from the ring's middle).
        edge = Math.min(edge, Math.max(0, (front - SEAT_ROUND - dz * radius) / dz));
    }
    if (dz > 1e-6 && (chair.z + SEAT_BACK - pz) / dz < edge) {
        // The seat's back edge: with a back the cloth stops there, without one it falls over it.
        edge = Math.max(0, (chair.z + SEAT_BACK - pz) / dz);
        stops = chair.back;
    }
    // Against a back the cloth behind is held on the seat where it is (bunched against the back), so towards the back
    // it neither lies out across the seat nor falls over the sides (beside the back's corner, falling, it folded out from
    // its neighbours held on the seat, and lying out flat it stood off behind the robe in a fin).
    const fade = chair.back ? Math.max(0, Math.min(1, (0.5 - dz) / 0.5)) : 1;
    if (length <= edge) {
        return {out: radius + length * fade, down: 0};
    }
    return {out: radius + edge * fade, down: stops ? 0 : (length - edge) * fade};
};

/** How far a cloth keeps outside the one it lies over (m; keepOutside()). */
const OVER_CLOTH = 0.01;

/**
 * Bring a cloth outside another it lies over, column by column at each height (a mantle over a long tunic: apart, each
 * takes its own way round a bent knee, and the tunic showed through the mantle beside it).
 *
 * @param {Float32Array} positions The outer cloth's points [x, y, z], ring by ring from the top, changed in place.
 * @param {Float32Array} inner The inner cloth's, with the same columns.
 * @param {Object[]} cols The columns: {dx, dz} each.
 * @param {number[]} shift [x, z] of the ring's middle.
 * @param {number} share How much of it (0 seated, 1 on foot).
 */
const keepOutside = (positions, inner, cols, shift, share) => {
    const count = cols.length;
    const out = (list, k, {dx, dz}) => (list[k] - shift[0]) * dx + (list[k + 2] - shift[1]) * dz;
    cols.forEach((col, i) => {
        for (let k = i * 3; k < positions.length; k += count * 3) {
            const y = positions[k + 1];
            let least = 0;
            for (let a = i * 3, b = a + count * 3; b < inner.length; a = b, b += count * 3) {
                if (inner[a + 1] >= y && inner[b + 1] < y) {
                    const g = (inner[a + 1] - y) / (inner[a + 1] - inner[b + 1]);
                    const [upper, lower] = [out(inner, a, col), out(inner, b, col)];
                    least = Math.max(least, upper + (lower - upper) * g + OVER_CLOTH);
                }
            }
            const more = (least - out(positions, k, col)) * share;
            if (more > 0) {
                positions[k] += col.dx * more;
                positions[k + 2] += col.dz * more;
            }
        }
    });
};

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
 *     (count, 0 for none); optional: arc ([from, to] radians, 0 the front middle growing towards the
 *     avatar's left, π the back: only that part of the ring, e.g. an apron or a cape, in place of
 *     opening), segments (columns), hug (the top fits the torso at its height: cloth that starts
 *     above the waist), gap (m further out: one cloth over another), over (m further out over the legs too), outside
 *     (the hangingCloth() this one lies over, with as many columns, shaped before it: on foot it keeps outside it),
 *     gathered (its pleats begin at nothing under a belt and grow to the hem), hemline (a function of the angle giving the
 *     share of the length there: a mantle hanging lower on one side), hemband (the share of its picture's height
 *     that the last ring shows: a woven border drawn sharp at the hem)}
 * @returns {Object} {mesh, update(state)}
 */
const hangingCloth = (kit, material, spec) => {
    const THREE = kit.THREE;
    // Cloth longer than CLOTH.longcloth (a robe) has more columns too: seated, a knee under it spans more than one, so
    // it shows as a ridge, not a crease.
    const segments = spec.segments || (spec.length > CLOTH.longcloth ? CLOTH.longsegments : CLOTH.segments);
    // Cloth longer than CLOTH.longcloth (a robe, a long skirt) has more rings, so it can drape (seated, 8 rings over a metre of
    // robe made it hang in flat panels).
    const rings = spec.length > CLOTH.longcloth ? CLOTH.longrings : CLOTH.rings;
    const columns = segments + 1;
    const count = columns * (rings + 1);
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const index = [];
    for (let r = 0; r <= rings; r++) {
        for (let i = 0; i < columns; i++) {
            uvs[(r * columns + i) * 2] = i / segments;
            uvs[(r * columns + i) * 2 + 1] = spec.hemband && r < rings ? 1 - r / (rings - 1) * (1 - spec.hemband) :
                1 - r / rings;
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
         *     legs: [{hip, knee, ankle} world points], thick (limb radius factor), seat: {weight, top (y)} or null,
         *     floor (y, optional: the cloth never hangs below it, as a long skirt would from knees low over the floor),
         *     lean (radians forwards, optional: the torso's lean about the body's centre; the waist follows it), tilt
         *     (radians sideways, optional: the torso's tilt about its centre, avatarbody torsoFrame(); so does the waist)}
         */
        // eslint-disable-next-line complexity
        update(state) {
            const c = Math.cos(state.yaw);
            const s = Math.sin(state.yaw);
            const centre = state.centre;
            const half = state.body.length / 2 + state.body.radius;
            const lean = Number(state.lean) || 0;
            const tilt = Number(state.tilt) || 0;
            const top = spec.top * half;
            // The waist's middle, off the body's centre line as the torso leans and tilts about the centre (avatarbody
            // torsoFrame(): below the centre it goes back as the body leans forwards, and the other way sideways). The
            // ring hangs round it: seated on the floor, leaning back 26 degrees, a ring round the centre line stood 40 mm
            // off the hips at the sides and sank into them in front. Everything below is measured from it.
            const shift = [-top * Math.sin(tilt), -top * Math.sin(lean)];
            const seated = state.seat ? state.seat.weight : 0;
            const seattop = state.seat ? state.seat.top - centre[1] : -Infinity;
            const floor = Number.isFinite(state.floor) ? state.floor - centre[1] + CLOTH_GAP : -Infinity;
            // Leg samples in the body's frame: [x, y, z, radius, 1 on a thigh or 0 on a shin].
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
                // Seated, as thick as the swept legs at their fullest (avatarbody LEG_SHAPE: the thigh deeper than wide
                // near the hip, the calf), so no thigh shows through; standing, slimmer, so a hem lies on the hips
                // rather than standing out round them.
                const fill = (pair) => pair[0] + (pair[1] - pair[0]) * seated;
                const thigh = fill(LEG_FILL.thigh);
                const thightaper = fill(LEG_FILL.thightaper);
                const shin = fill(LEG_FILL.shin);
                const shintaper = fill(LEG_FILL.shintaper);
                for (let k = 0; k <= 6; k++) {
                    const f = k / 6;
                    samples.push([hip[0] + (knee[0] - hip[0]) * f, hip[1] + (knee[1] - hip[1]) * f,
                        hip[2] + (knee[2] - hip[2]) * f, thigh * state.thick * (1 - thightaper * f), 1]);
                    if (k > 0) {
                        samples.push([knee[0] + (ankle[0] - knee[0]) * f, knee[1] + (ankle[1] - knee[1]) * f,
                            knee[2] + (ankle[2] - knee[2]) * f, shin * state.thick * (1 - shintaper * f), 0]);
                    }
                }
            });
            samples.forEach((sample) => {
                sample[0] -= shift[0];
                sample[2] -= shift[1];
            });
            // Seated, the seat's front edge: CLOTH.seatedge behind the front of the knees (the body's frame, -Z ahead).
            let kneefront = 0;
            samples.forEach(([, , sz, sr, onthigh]) => {
                if (onthigh) {
                    kneefront = Math.min(kneefront, sz - sr);
                }
            });
            const seatfront = kneefront + CLOTH.seatedge;
            // Robes (to the ankle; a skirt to mid-calf lies on the seat): a chair's seat in the body's frame (from the
            // ring's middle, as the cloth's points are): its middle, half its width (none for a bench) and whether a back
            // stops the cloth behind.
            let chairseat = null;
            if (seated > 0 && state.seat && Array.isArray(state.seat.at) && spec.length > CLOTH.longcloth) {
                const ox = state.seat.at[0] - centre[0];
                const oz = state.seat.at[1] - centre[2];
                chairseat = {x: ox * c - oz * s, z: ox * s + oz * c, half: state.seat.wide ? Infinity : SEAT_HALF,
                    back: !!state.seat.back};
            }
            const open = (spec.opening || 0) * (1 + 1.6 * seated);
            // A shirt's hem bunches on the lap when seated (it would stand out over the thighs like a brim); skirts and
            // coats keep their length to drape over the knees.
            const length = spec.length <= CLOTH.hem ? spec.length * (1 - CLOTH.bunch * seated) : spec.length;
            // Seated, the cloth tents over a knee drawn up above the waist; but a long open coat's front edges would
            // stand up from the knees in sheets, so it (and cloth on part of the ring: an apron, a cape) lies over the
            // thighs below the waist only.
            const tents = !spec.arc && (!open || spec.length <= CLOTH.hem);
            const snug = spec.length <= CLOTH.hem && !spec.opening && !spec.arc;
            const flare = snug ? 0 : spec.flare;
            // How many columns there would be all round (an apron is a part of the ring).
            const columnsround = spec.arc ? Math.round(segments * TAU / (spec.arc[1] - spec.arc[0])) : segments;
            const cols = Array.from({length: columns}, (_, i) => {
                // Angle 0 is the front (-Z), growing towards the avatar's left; the opening is left out.
                const angle = spec.arc ? spec.arc[0] + (spec.arc[1] - spec.arc[0]) * i / segments :
                    open + (Math.PI * 2 - 2 * open) * i / segments;
                const dx = -Math.sin(angle);
                const dz = -Math.cos(angle);
                // Pleats (a snug hem's are ribbing, shallow).
                const pleat = spec.pleats ? 1 + (snug ? 0.01 : 0.05) * Math.cos(angle * spec.pleats) : 1;
                // The waist, flattened front to back like the torso.
                const flat = 1 / Math.sqrt(dx * dx + (dz / state.body.depth) * (dz / state.body.depth));
                let upright = (spec.hug && state.body.radiusAt ? state.body.radiusAt(top) + 0.008 :
                    state.body.waistradius) * flat + (spec.gap || 0);
                if (snug && state.body.radiusAt) {
                    upright = (state.body.radiusAt(top) + SNUG) * flat + (spec.gap || 0);
                }
                const still = snug;
                // The waist leans with the torso (round its middle, shift): its ring is a tilted circle, nearer front to
                // back in plan and higher or lower there, so the hem stays on the body all round (never a ring standing off
                // it in front and cut by it behind); the cloth still hangs straight down from there. So with the torso's
                // tilt sideways (seated, a hem that missed it stood off one hip and sank into the other).
                const r0 = upright * (dx * dx + dz * dz * Math.cos(lean));
                const waist = top * Math.cos(lean) + dz * upright * Math.sin(lean) + dx * upright * Math.sin(tilt);
                // The outermost part of the legs in this direction, and its top. Seated, of the thighs only: a foot
                // set forwards would draw the lap down to the ankles and open it between the knees (the cloth spans
                // the knees and hangs over the shins below them); for cloth all round, all of each thigh, a knee drawn up
                // above the waist too (sitting on the floor, getting up from it), or the thigh would rise through it.
                let reach = 0;
                let lap = waist;
                samples.forEach(([sx, sy, sz, sr, onthigh]) => {
                    const out = sx * dx + sz * dz + sr + CLOTH_GAP + (spec.over || 0);
                    if (!snug && out > reach &&
                        (seated > 0 ? onthigh && (tents || sy < waist) : sy < waist)) {
                        reach = out;
                        lap = sy + sr + CLOTH_GAP + (spec.over || 0);
                    }
                });
                // A short open front (a jacket's: a long coat lies over the thighs below the waist, and drapes from them)
                // where the thighs come up to the waist (sitting on the floor, the knees raised) hangs and
                // rests on them where they come up under it, as a snug hem does: lying out over them, a jacket's fronts
                // stood up the raised thighs in flat blades. In front only (a shin swept back under the hips getting up
                // would lift one column behind alone).
                const rests = seated > 0 && open > 0 && spec.length <= CLOTH.hem && dz < 0 && reach > 0 && lap >= waist;
                const hang = spec.hemline ? length * spec.hemline(angle) : length;
                return {hang: hang, dx: dx, dz: dz,
                    still: still || rests, rests: rests, pleat: pleat, flat: flat, r0: r0, waist: waist,
                    reach: rests ? 0 : reach, lap: rests ? waist : lap};
            });
            if (seated > 0 && state.seat.close && !open && !snug) {
                closeLap(cols);
            }
            if (seated > 0 && tents) {
                spreadLap(cols, !open);
            }
            // How far out the legs hold each point (seated, below the lap), the least smoothBehind() may bring it in to.
            const legfloor = new Float32Array((rings + 1) * columns).fill(-Infinity);
            for (let i = 0; i < columns; i++) {
                const {hang, dx, dz, pleat, flat, r0, waist, reach, lap, rests} = cols[i];
                const across = reach > r0 + 0.01 ? Math.hypot(reach - r0, waist - lap) : 0;
                for (let r = 0; r <= rings; r++) {
                    const f = r / rings;
                    const d = hang * f;
                    let radius;
                    let y;
                    if (across > 0 && d <= across) {
                        radius = r0 + (reach - r0) * d / across;
                        y = waist + (lap - waist) * d / across;
                    } else {
                        radius = across ? reach : r0;
                        y = (across ? lap : waist) - (d - across);
                        if (seated > 0 && (snug || rests)) {
                            // A snug hem rests on the legs where they come up under it (sitting on the floor the thighs
                            // run forwards at its height): pushed out past them it stood out along the thighs in a fin.
                            y = Math.min(waist, Math.max(y, legsTop(samples, dx, dz, radius)));
                        } else if (seated > 0) {
                            // A robe on a chair: in front, from the lap it falls back a little as it goes down
                            // (between the shins it hung plumb from the knees in a flat sheet; MAVR Overseer, 2026-12-15),
                            // but stays in front of the seat's edge (falling back past it, it went into the seat) ...
                            const ahead = chairseat && across && dz < 0;
                            const edge = ahead ? (seatfront - SEAT_ROUND) / dz : radius;
                            const hung = radius;
                            radius = Math.max(ahead ? r0 : radius, Math.min(radius, edge),
                                radius - (ahead ? CLOTH_SAG * seated * (d - across) : 0));
                            // ... outside any part of the legs between the lap and here in its way (a shin going forwards,
                            // crossed or stretched out), and down to the next ring (the cloth runs straight between rings,
                            // so a shin between two would come through). Which legs are in its way is judged from where it
                            // hung before falling back: judged from where it fell back to, a shin going forwards was wholly
                            // in front of it and let through (the hanbok's shins came 82 mm out through its front, read as
                            // flaps; MAVR Overseer, 2026-12-15).
                            const legs = legsOut(samples, lap, y - hang / rings, dx, dz, hung,
                                chairseat || state.seat.close ? columnsround : 0);
                            radius = Math.max(radius, legs);
                            legfloor[r * columns + i] = legs;
                        }
                    }
                    // Its own flare and pleats, fading out where the cloth lies out over a leg (a seated shirt's hem would
                    // stand out from the lap like a brim), and never inside the hips.
                    const over = across > 0 ? Math.min(1, d / across) : 0;
                    radius = Math.max(radius, (r0 + flare * Math.pow(f, 0.85) * (1 - over)) *
                        (spec.gathered ? 1 + (pleat - 1) * f : pleat));
                    if (seated < 1 && !snug) {
                        // On foot, clear of the legs at each height: from the waist straight to their outermost part the
                        // cloth cut the bent knee of a stride above it (2026-12-22).
                        const step = Math.max(LEG_STEP, hang / rings);
                        const legs = legsOut(samples, Math.min(y + step, waist), y - step, dx, dz, Math.max(radius, reach),
                            LEG_COLUMNS);
                        radius = Math.max(radius, legs ? radius + (legs + (spec.over || 0) - radius) * (1 - seated) : 0);
                    }
                    if (state.body.radiusAt) {
                        // The leaning torso's axis is off the upright one by -y sin(lean) front to back.
                        // Lower, the leaning body's middle is further off the waist's (shift); a seated snug hem follows
                        // it (axis, below).
                        const body = state.body.radiusAt(y) * flat + (spec.gap || 0) - (1 - (snug ? seated : 0)) *
                            (dz * (y - top) * Math.sin(lean) + dx * (y - top) * Math.sin(tilt));
                        // Never nearer the hips than 6 mm, 10 mm seated (nearer, their facets come through the cloth in teeth:
                        // seated, the hips' mesh stands a few mm out of their outline); a snug hem's top edge SNUG from
                        // the jumper above it.
                        radius = Math.max(radius, body + (snug && r === 0 ? SNUG : 0.006 + (snug ? 0 : 0.004) * seated));
                    }
                    // Seated: where the seat is (behind its front edge: behind and beside the legs) the cloth rests on it.
                    // On a chair it lies out across the seat with the length it would have hung below it, and past the
                    // seat's sides or front it falls down over the edge (it lay in a flat ring on the seat at its hanging
                    // radius, and the robe read as a box with open sides; MAVR Overseer, 2026-12-15); a back stops it.
                    if (seated > 0 && dz * radius > seatfront && y < seattop) {
                        if (chairseat) {
                            const lie = overSeat(chairseat, dx, dz, radius, shift, seattop - y, seatfront);
                            radius += (lie.out - radius) * seated;
                            y += (seattop - lie.down - y) * seated;
                        } else {
                            y += (seattop - y) * seated;
                        }
                    }
                    y = Math.max(y, floor);
                    // Seated, a snug hem (ribbing, on the body) goes down the torso's own axis as it leans, rather than
                    // hanging plumb from the waist: sitting on the floor, leaning back, it stood off the back in a lip.
                    // Standing it hangs plumb (stumbling, down the axis it went into the body).
                    const axis = snug ? (y - top) * seated : 0;
                    const at = (r * columns + i) * 3;
                    positions[at] = dx * radius + shift[0] - axis * Math.sin(tilt);
                    positions[at + 1] = y;
                    positions[at + 2] = dz * radius + shift[1] - axis * Math.sin(lean);
                }
            }
            if (seated > 0) {
                // On a chair (its seat well above the floor) cloth to mid-calf comes down from the seat gently; sitting on the
                // floor it lies over the raised knees, and lifted it let them through.
                const chair = seattop - floor > 0.15;
                smoothBehind(positions, cols, shift, rings, chairseat && {...chairseat, front: seatfront}, seattop, legfloor,
                    !!chairseat && !spec.opening && !spec.arc);
                if (chairseat) {
                    drapeFront(positions, cols, shift, rings, seattop, legfloor, !spec.opening && !spec.arc);
                }
                noPoints(positions, cols, rings, !spec.opening && !spec.arc,
                    chair && spec.length <= STEP_LENGTH ? STEP_MOST : Infinity);
            }
            if (spec.outside && seated < 1) {
                keepOutside(positions, spec.outside.mesh.geometry.attributes.position.array, cols, shift, 1 - seated);
            }
            geometry.attributes.position.needsUpdate = true;
            geometry.computeVertexNormals();
            mesh.position.set(centre[0], centre[1], centre[2]);
            mesh.rotation.set(0, state.yaw, 0);
        },
    };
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

/** The torso is flatter front to back (as avatarbody's TORSO_DEPTH). */
const DEPTH = 0.82;

/** A full turn. */
const TAU = Math.PI * 2;

/** The plain shoe of avatarbody (m), which costume shoes and boots are drawn after. */
const FOOT = Object.freeze({width: 0.05, height: 0.068, length: 0.25, toe: 0.175, sole: 0.022, ankle: 0.072});

/** The hips band of a torso texture (v, bottom to top): a fabric swatch for legwear and hanging cloth. */
const BAND = Object.freeze({v0: 0.02, v1: 0.34});

/**
 * Sizes of a body: half its height, its radius and the limbs' thickness factor (as avatarbody).
 *
 * @param {Object} body {radius, length} (m).
 * @returns {Object} {half, radius, thick}
 */
const sizes = (body) => ({half: body.length / 2 + body.radius, radius: body.radius,
    thick: Math.min(1.15, Math.max(0.85, Math.sqrt(body.radius / 0.18)))});

/**
 * Whether a point (torso frame) is inside the torso.
 *
 * @param {Object} kit The avatar's kit.
 * @param {number[]} p [x, y, z].
 * @returns {boolean}
 */
const insideTorso = (kit, p) => {
    const r = kit.torsoRadius(p[1]);
    return r > 0 && p[0] * p[0] + (p[2] / DEPTH) * (p[2] / DEPTH) <= r * r;
};

/**
 * From a point inside the torso, go along a direction to the surface and a little further.
 *
 * @param {Object} kit The avatar's kit.
 * @param {number[]} origin [x, y, z] inside the torso.
 * @param {number[]} dir Unit direction.
 * @param {number} off How far beyond the surface (m).
 * @returns {number[]} [x, y, z]
 */
const castOut = (kit, origin, dir, off) => {
    let lo = 0;
    let hi = 0.5;
    for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        if (insideTorso(kit, [origin[0] + dir[0] * mid, origin[1] + dir[1] * mid, origin[2] + dir[2] * mid])) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    return [origin[0] + dir[0] * (lo + off), origin[1] + dir[1] * (lo + off), origin[2] + dir[2] * (lo + off)];
};

/**
 * A point on the torso by its lathe angle (0 the back middle, π/2 the avatar's right, π the front
 * middle) and height (t, half heights), out from the surface by off.
 *
 * @param {Object} kit The avatar's kit.
 * @param {number} half Half the body's height (m).
 * @param {number} phi Angle.
 * @param {number} t Height.
 * @param {number} off Out from the surface (m).
 * @returns {number[]} [x, y, z]
 */
const around = (kit, half, phi, t, off) => {
    const y = Math.max(-0.96, Math.min(0.995, t)) * half;
    const r = Math.max(0.012, kit.torsoRadius(y));
    return [(r + off) * Math.sin(phi), y, (DEPTH * r + off) * Math.cos(phi)];
};

/**
 * A grid of quads as a geometry, its faces turned outwards (away from the body's axis).
 *
 * @param {Object} kit The avatar's kit.
 * @param {number} cols Quads across.
 * @param {number} rows Quads down.
 * @param {Function} at (a, b) both 0..1 → [x, y, z, u?, v?].
 * @param {Function|null} outward (point) → the outward direction there, or null: away from the Y axis.
 * @returns {Object} THREE.BufferGeometry (indexed, with normals and uvs)
 */
const grid = (kit, cols, rows, at, outward = null) => {
    const THREE = kit.THREE;
    const count = (cols + 1) * (rows + 1);
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    for (let i = 0; i <= rows; i++) {
        for (let j = 0; j <= cols; j++) {
            const k = i * (cols + 1) + j;
            const v = at(j / cols, i / rows);
            positions[k * 3] = v[0];
            positions[k * 3 + 1] = v[1];
            positions[k * 3 + 2] = v[2];
            uvs[k * 2] = v.length > 3 ? v[3] : j / cols;
            uvs[k * 2 + 1] = v.length > 4 ? v[4] : i / rows;
        }
    }
    const index = [];
    for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
            const a = i * (cols + 1) + j;
            const b = a + cols + 1;
            index.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // Turn the faces out: the normals must point away from the body (lit on the outside).
    const normals = geometry.attributes.normal;
    let facing = 0;
    for (let k = 0; k < count; k++) {
        const p = [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]];
        const o = outward ? outward(p) : [p[0], 0, p[2]];
        facing += normals.getX(k) * o[0] + normals.getY(k) * o[1] + normals.getZ(k) * o[2];
    }
    if (facing < 0) {
        for (let k = 0; k < index.length; k += 3) {
            const swap = index[k + 1];
            index[k + 1] = index[k + 2];
            index[k + 2] = swap;
        }
        geometry.setIndex(index);
        geometry.computeVertexNormals();
    }
    return geometry;
};

/**
 * A layer over the torso between two angles and two heights (each height may depend on the angle:
 * a V neck, an arm hole), out from the surface by off. Its uvs are the torso texture's, so a layer
 * in the torso's own material shows what is painted there, raised (a waistcoat, a vest, a bib).
 *
 * @param {Object} kit The avatar's kit.
 * @param {number} half Half the body's height (m).
 * @param {Object} spec {from, to (lathe angles), t0, t1 (heights or functions of the angle), off (m, or
 *     a function of (t, phi)), cols, rows}
 * @returns {Object} THREE.BufferGeometry
 */
const layer = (kit, half, spec) => grid(kit, spec.cols || 28, spec.rows || 8, (a, b) => {
    const phi = spec.from + (spec.to - spec.from) * a;
    const lo = typeof spec.t0 === 'function' ? spec.t0(phi) : spec.t0;
    const hi = typeof spec.t1 === 'function' ? spec.t1(phi) : spec.t1;
    const t = lo + (hi - lo) * b;
    const off = typeof spec.off === 'function' ? spec.off(t, phi) : spec.off;
    const p = around(kit, half, phi, t, off);
    // A u past 1 wraps (the texture repeats), so a layer across the back middle is not smeared.
    return [p[0], p[1], p[2], phi / TAU, (t + 1) / 2];
});

/**
 * The radius of a ring round the neck (a collar's piping, a rolled hood, a scarf's roll: a torus squashed front to back)
 * so that its inside clears the neck by COLLAR_CLEAR across: the radius it was made with unless that is too tight.
 * Their insides were 1-12 mm into the neck at the back, or within 2 mm of it, where the two flicker at a distance (the
 * depth buffer); ringSquash() keeps them clear front to back.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} ease How far it stands off the neck (m, its middle; as neckBand()'s ease, it follows the kit's neck).
 * @param {number} tube Its tube's radius (m).
 * @returns {number} The radius to make it with (m).
 */
const ringRadius = (kit, f, ease, tube) => {
    const neck = kit.neckRadius ? kit.neckRadius() : NECK_GUESS * f.thick;
    return Math.max(neck + ease, neck + COLLAR_CLEAR + tube);
};

/**
 * How much to squash a ring round the neck front to back: as it was made, unless that brings its inside nearer the
 * neck than COLLAR_CLEAR, when it is rounder (never wider: a wider ring stood out past its collar).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} ring Its THREE.TorusGeometry (its parameters: radius, tube).
 * @param {number} squash The squash it was made with.
 * @returns {number} The scale front to back.
 */
const ringSquash = (kit, ring, squash) => {
    const inside = ring.parameters.radius - ring.parameters.tube;
    const least = kit.neckRadius ? kit.neckRadius() + COLLAR_CLEAR : 0;
    return Math.min(1, Math.max(squash, inside > 0 ? least / inside : squash));
};

/** The neck's radius on a body of thickness 1 (m), for a kit without neckRadius(): avatarbody's NECK radius and flare. */
const NECK_GUESS = 0.058;

/** How far a collar keeps from the neck at least (m; neckBand()): 3 mm and more are clear of depth-buffer flicker. */
const COLLAR_CLEAR = 0.006;

/** How far the lower edge of a band round the neck stands off the shoulders at most (m, sideways). */
const BAND_EDGE = 0.006;

/**
 * A band round the neck (a stand collar, a turned-down collar, a scarf's roll): rings from the
 * neck down onto the shoulders, open at the front by gap radians each side.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {Object} spec {top (t), bottom (t), ease (m, how far its top stands off the neck: it follows the kit's neck
 *     radius, so a wider or narrower neck takes its collars with it; until 2026-12-15 a fixed radius on the body's
 *     thickness, which a wider neck went through when seated), off (m off the torso at the bottom), gap (radians), drop (t
 *     further down at the front edges: collar points), cols, rows, bulge (m), edge (m its lower edge stands off,
 *     default BAND_EDGE: more over another collar)}
 * @returns {Object} THREE.BufferGeometry
 */
const neckBand = (kit, f, spec) => {
    const gap = spec.gap || 0;
    // Never nearer the neck than COLLAR_CLEAR, front to back too (the band is squashed in depth): a collar within 2 mm
    // of the neck flickered with it at a distance (the depth buffer), and one tighter than the neck had it through.
    const neck = kit.neckRadius ? kit.neckRadius() : NECK_GUESS * f.thick;
    const least = neck + COLLAR_CLEAR;
    const rtop = Math.max(neck + spec.ease, least);
    // Rows enough to bend with the shoulders, and the last one closes on to them (it stood off them by its thickness).
    const rows = Math.max(6, spec.rows || 3);
    return grid(kit, spec.cols || 24, rows, (a, b) => {
        const phi = Math.PI + gap + (TAU - 2 * gap) * a;
        const out = b > 0.99 ? Math.min(spec.off, spec.edge || BAND_EDGE) : spec.off;
        // How near the front edge this column is (1 at the edge).
        const edge = gap ? Math.pow(Math.abs(Math.cos(phi / 2)), 6) : 0;
        const t = spec.top + (spec.bottom - (spec.drop || 0) * edge - spec.top) * b;
        const y = t * f.half;
        const torso = kit.torsoRadius(y);
        const r = Math.max(rtop * (1 - b) + (torso + out) * b, rtop, torso + out * 0.6) +
            (spec.bulge || 0) * Math.sin(Math.PI * b);
        return [r * Math.sin(phi), y, Math.cos(phi) * Math.max(r * (0.86 + 0.1 * (1 - b)), Math.min(r, least))];
    });
};

/** Heights the torso's outline is looked up at (outline()): from the top this far down (half heights), in this many steps. */
const OUTLINE = Object.freeze({down: 1.9, steps: 200});

/** The outlines already looked up: kit → [r, y, nr, ny] each, from the top down (outline()). */
const outlines = new WeakMap();

/**
 * The torso's outline from the top down, with the direction out of it at each point: straight up at the neck, sideways
 * at the chest, aslant on the shoulders.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @returns {number[][]} [radius, height, out (sideways), out (up)] each (m, m, unit)
 */
const outline = (kit, f) => {
    if (!outlines.has(kit)) {
        const at = [];
        for (let k = 0; k <= OUTLINE.steps; k++) {
            // Closer together near the top, where it is nearly level.
            const t = 1 - OUTLINE.down * Math.pow(k / OUTLINE.steps, 2);
            at.push([k ? kit.torsoRadius(t * f.half) : 0, t * f.half]);
        }
        outlines.set(kit, at.map((p, k) => {
            const [a, b] = [at[Math.max(0, k - 1)], at[Math.min(OUTLINE.steps, k + 1)]];
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            return [...p, (a[1] - b[1]) / l, (b[0] - a[0]) / l];
        }));
    }
    return outlines.get(kit);
};

/**
 * The place on the torso nearest a point.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number[]} p [x, y, z].
 * @returns {Object} {at ([x, y, z] on the torso), out (unit direction out of it there), off (m the point is out from it)}
 */
const nearest = (kit, f, p) => {
    const line = outline(kit, f);
    const round = Math.hypot(p[0], p[2] / DEPTH);
    let best = null;
    for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]];
        const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
        const g = Math.max(0, Math.min(1, ((round - a[0]) * dr + (p[1] - a[1]) * dy) / (dr * dr + dy * dy || 1)));
        const far = Math.hypot(round - a[0] - dr * g, p[1] - a[1] - dy * g);
        if (!best || far < best.far) {
            best = {far: far, on: a.map((v, i) => v + (b[i] - v) * g)};
        }
    }
    const [r, y, nr, ny] = best.on;
    const [across, ahead] = round ? [p[0] / round, p[2] / DEPTH / round] : [0, -1];
    const at = [r * across, y, DEPTH * r * ahead];
    const out = [nr * across, ny, nr * ahead / DEPTH];
    const l = Math.hypot(...out) || 1;
    const unit = out.map((v) => v / l);
    return {at: at, out: unit, off: p.reduce((sum, v, i) => sum + (v - at[i]) * unit[i], 0)};
};

/** How far the sides of a strap go into the body (m: the torso's flat facets lie a little inside its outline). */
const STRAP_IN = 0.0012;

/**
 * A ribbon through points on the body (a strap, a sash, a lanyard, a braid), lying flat on it over its whole width:
 * over a shoulder too, where it stood on edge while "out" was only ever sideways (2026-12-22).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number[][]} points [x, y, z] along its middle.
 * @param {number} width Its width (m).
 * @param {number} aside How far beside the points its middle is (m: an edging of a wider ribbon).
 * @param {boolean} sides With sides down into the body (strap()).
 * @returns {Object} THREE.BufferGeometry
 */
const ribbon = (kit, f, points, width, aside = 0, sides = false) => {
    const n = points.length - 1;
    const middle = points.map((p) => nearest(kit, f, p));
    const flat = Math.max(1, Math.ceil(width / 0.02));
    // The columns of points across it: how far across, and whether in the body. With sides, each edge is there three
    // times (in the body, and twice on top, so that the flat top is not shaded round into the sides).
    const across = Array.from({length: flat + 1}, (v, k) => [k / flat, false]);
    if (sides) {
        across.unshift([0, true], [0, false]);
        across.push([1, false], [1, true]);
    }
    return grid(kit, across.length - 1, n, (column, b) => {
        const [a, inside] = across[Math.round(column * (across.length - 1))];
        const i = Math.round(b * n);
        const p = points[i];
        const q = points[Math.min(n, i + 1)];
        const o = points[Math.max(0, i - 1)];
        const tangent = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
        const {out, off} = middle[i];
        // Across: tangent × outward.
        const side = [tangent[1] * out[2] - tangent[2] * out[1], tangent[2] * out[0] - tangent[0] * out[2],
            tangent[0] * out[1] - tangent[1] * out[0]];
        const l = Math.hypot(...side) || 1;
        // Each point across it as far out from the body as its middle.
        const there = nearest(kit, f, p.map((v, k) => v + side[k] / l * (width * (a - 0.5) + aside)));
        return there.at.map((v, k) => v + there.out[k] * (inside ? -STRAP_IN : off));
    }, (p) => nearest(kit, f, p).out);
};

/**
 * A strap over the shoulder: a ribbon with sides down to the body. It lies as far out as the vest or bib it holds, and
 * without them daylight showed under it from the side (2026-12-22).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number[][]} points [x, y, z] along its middle.
 * @param {number} width Its width (m).
 * @returns {Object} THREE.BufferGeometry
 */
const strap = (kit, f, points, width) => ribbon(kit, f, points, width, 0, true);

/**
 * Points over a shoulder: in the upright plane at x, from the front (angle 0) over the top to the
 * back (angle π), each on the torso's surface.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} x Across (m, + the avatar's right).
 * @param {number} from Start angle (0 the front, π/2 straight up).
 * @param {number} to End angle.
 * @param {number} off Out from the surface (m).
 * @param {number} steps Points.
 * @returns {number[][]} [x, y, z] each
 */
const overShoulder = (kit, f, x, from, to, off, steps = 12) => {
    const list = [];
    for (let k = 0; k <= steps; k++) {
        const a = from + (to - from) * k / steps;
        list.push(castOut(kit, [x, f.half * 0.55, 0], [0, Math.sin(a), -Math.cos(a)], off));
    }
    return list;
};

/**
 * Points round the body at one height (a belt, a sash's turn), between two lathe angles.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {Array[]} path [[phi, t], ...] corners of the path (lathe angle, height).
 * @param {number} off Out from the surface (m).
 * @param {number} steps Points between each pair of corners.
 * @returns {number[][]} [x, y, z] each
 */
const onBody = (kit, f, path, off, steps = 6) => {
    const list = [];
    for (let k = 0; k < path.length - 1; k++) {
        for (let s = 0; s < steps; s++) {
            const g = s / steps;
            list.push(around(kit, f.half, path[k][0] + (path[k + 1][0] - path[k][0]) * g,
                path[k][1] + (path[k + 1][1] - path[k][1]) * g, off));
        }
    }
    const last = path[path.length - 1];
    list.push(around(kit, f.half, last[0], last[1], off));
    return list;
};

/**
 * Points of a sash or a bag's strap: up the chest, over a shoulder and down the back, in one piece.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} x Where it crosses the shoulder (m, + the avatar's right).
 * @param {number[]} front [phi, t] Its front end (lathe angle, height).
 * @param {number[]} back [phi, t] Its back end.
 * @param {number} off Out from the surface (m).
 * @returns {number[][]} [x, y, z] each
 */
const sashPoints = (kit, f, x, front, back, off) => {
    // Where it comes on to the shoulder, right below the place it crosses.
    const t = 0.74;
    const phi = Math.asin(x / kit.torsoRadius(t * f.half));
    const over = overShoulder(kit, f, x, 0, Math.PI, off, 24).filter((p) => p[1] > (t + 0.03) * f.half);
    return [...onBody(kit, f, [front, [Math.PI - phi, t]], off, 14), ...over, ...onBody(kit, f, [[phi, t], back], off, 14)];
};

/**
 * Put a small geometry (made facing -Z round its own origin) on the torso's front (or back) at
 * (x, y), turned to face out from the surface there.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} geometry THREE.BufferGeometry, changed in place.
 * @param {number} x Across (m, + the avatar's right).
 * @param {number} y Height from the body's centre (m).
 * @param {number} off Out from the surface (m).
 * @param {boolean} back On the back.
 * @returns {Object} The geometry.
 */
const stick = (kit, geometry, x, y, off, back = false) => {
    const r = Math.max(0.02, kit.torsoRadius(y));
    const across = Math.max(-0.95, Math.min(0.95, x / r));
    const z = DEPTH * r * Math.sqrt(1 - across * across) + off;
    const turn = Math.atan2(across / DEPTH, Math.sqrt(1 - across * across));
    if (back) {
        geometry.rotateY(Math.PI + turn);
        geometry.translate(x, y, z);
    } else {
        geometry.rotateY(-turn);
        geometry.translate(x, y, -z);
    }
    return geometry;
};

/** The longest edge of a part cut fine enough to bend with the chest (m; pressed()). */
const FINE_EDGE = 0.018;

/**
 * Cut the triangles of a flat outline until no edge is longer than FINE_EDGE: an edge is halved in both triangles that
 * share it, so no gaps open.
 *
 * @param {Object} THREE three.js.
 * @param {Object} geometry THREE.BufferGeometry without an index, position only used.
 * @returns {Object} THREE.BufferGeometry
 */
const cutFine = (THREE, geometry) => {
    const from = geometry.attributes.position.array;
    const todo = [];
    for (let i = 0; i < from.length; i += 9) {
        todo.push([0, 3, 6].map((k) => [from[i + k], from[i + k + 1], from[i + k + 2]]));
    }
    const done = [];
    while (todo.length) {
        const t = todo.pop();
        const edges = [0, 1, 2].map((k) => Math.hypot(...t[k].map((v, a) => v - t[(k + 1) % 3][a])));
        const longest = edges.indexOf(Math.max(...edges));
        if (edges[longest] <= FINE_EDGE) {
            done.push(...t[0], ...t[1], ...t[2]);
            continue;
        }
        const [a, b, c] = [t[longest], t[(longest + 1) % 3], t[(longest + 2) % 3]];
        const middle = a.map((v, k) => (v + b[k]) / 2);
        todo.push([a, middle, c], [middle, b, c]);
    }
    const cut = new THREE.BufferGeometry();
    cut.setAttribute('position', new THREE.Float32BufferAttribute(done, 3));
    cut.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(done.length), 3));
    cut.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(done.length / 3 * 2), 2));
    geometry.dispose();
    return cut;
};

/**
 * A flat outline in the body's front plane (x across, y up) pressed onto the torso's front (or back)
 * surface, depth thick, off out from it: a lapel, a pocket flap, a tie, a placket.
 *
 * @param {Object} kit The avatar's kit.
 * @param {number[][]} outline [x, y] corners (m).
 * @param {number} depth Thickness (m).
 * @param {number} off Out from the surface (m).
 * @param {boolean} back On the back.
 * @param {boolean} fine Cut fine, so that it bends with the chest (a collar's points and the lapels
 *     went inside it between their corners, and only their tips were seen).
 * @returns {Object} THREE.BufferGeometry
 */
const pressed = (kit, outline, depth, off, back = false, fine = false) => {
    const THREE = kit.THREE;
    const shape = new THREE.Shape();
    outline.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    shape.closePath();
    let g = new THREE.ExtrudeGeometry(shape, {depth: depth, bevelEnabled: false, curveSegments: 4});
    if (fine) {
        g = cutFine(THREE, g);
    }
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const r = Math.max(0.02, kit.torsoRadius(y));
        const across = Math.min(0.97, Math.abs(x) / r);
        const z = DEPTH * r * Math.sqrt(1 - across * across) + off + pos.getZ(i);
        pos.setZ(i, back ? z : -z);
    }
    g.computeVertexNormals();
    if (fine) {
        // Shaded as the chest it lies on, not facet by facet.
        const normal = g.attributes.normal;
        for (let i = 0; i < pos.count; i++) {
            const across = Math.max(-0.97, Math.min(0.97, pos.getX(i) / Math.max(0.02, kit.torsoRadius(pos.getY(i)))));
            const out = Math.sqrt(1 - across * across) / DEPTH;
            const length = Math.hypot(across, out);
            // (The front is mirrored, so its faces are drawn from behind and their normals turned about.)
            normal.setXYZ(i, (back ? across : -across) / length, 0, out / length);
        }
    }
    return g;
};

/**
 * A shirt collar: a band round the neck and two broad points turned down over the lapels.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Material.
 * @param {Object} body {radius, length}.
 * @param {number} spread How far the points go out (m).
 * @returns {Object} THREE.Mesh
 */
const shirtCollar = (kit, material, body, spread = 0.045) => {
    const f = sizes(body);
    // The band follows the kit's neck: of one size for every body, it was inside the broad body's neck, and only its
    // corners came through, as a row of white teeth (2026-12-22).
    const parts = [neckBand(kit, f, {top: 1.04, bottom: 0.94, ease: 0.008, off: 0.004, gap: 0.1, cols: 20})];
    [-1, 1].forEach((side) => parts.push(pressed(kit, [[side * 0.007, f.half * 0.955], [side * (0.014 + spread), f.half * 0.93],
        [side * (0.018 + spread), f.half * 0.8], [side * 0.014, f.half * 0.885]], 0.004, 0.0125, false, true)));
    return new kit.THREE.Mesh(kit.bg(kit.mergeGeometries(parts)), material);
};

/**
 * The painted front of an open jacket or coat (the shirt in its V): no wider at the top than lapels() cover, on every
 * body. Of one share of the way round for all, it came out beyond the lapels as ragged wings (2026-12-22).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} body {radius, length}.
 * @param {number} low Where it ends (t).
 * @param {number} wide Half its width there (share of the way round).
 * @returns {number[][]} [u, t] corners, for the painter's poly()
 */
const openFront = (kit, body, low, wide) => {
    const half = body.length / 2 + body.radius;
    // Half its width at a height, from metres to a share of the way round.
    const share = (x, t) => Math.asin(Math.min(1, x / kit.torsoRadius(t * half))) / TAU;
    const side = [[share(0.026, 0.95), 1], ...[[0.026, 0.95], [0.026, 0.88], [0.024, 0.8]].map(([x, t]) => [share(x, t), t])];
    side.push([wide, low]);
    return [...side.map(([u, t]) => [0.5 - u, t]), ...side.reverse().map(([u, t]) => [0.5 + u, t])];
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
    const parts = [-1, 1].map((side) => pressed(kit, [[side * 0.03, half * 0.9], [side * body.radius * 0.5, half * 0.62],
        [side * body.radius * 0.36, half * 0.5], [side * 0.006, half * low], [side * 0.022, half * 0.86]], 0.006, 0.003, false,
    true));
    return new THREE.Mesh(kit.bg(kit.mergeGeometries(parts)), material);
};


/**
 * Buttons (small flattened balls) down the front at the given heights.
 *
 * @param {Object} kit The avatar's kit.
 * @param {number[][]} at [x, y] each (m).
 * @param {number} size Radius (m).
 * @param {boolean} back On the back.
 * @returns {Object[]} THREE.BufferGeometry each
 */
const buttons = (kit, at, size = 0.007, back = false) => at.map(([x, y]) => {
    const g = new kit.THREE.SphereGeometry(size, 8, 4);
    g.scale(1, 1, 0.5);
    return stick(kit, g, x, y, 0.002, back);
});

/**
 * A tube through points (a cord, a stethoscope, a lanyard's string).
 *
 * @param {Object} kit The avatar's kit.
 * @param {number[][]} points [x, y, z] each.
 * @param {number} radius (m).
 * @param {number} segments Along it.
 * @returns {Object} THREE.BufferGeometry
 */
const cord = (kit, points, radius, segments = 24) => {
    const THREE = kit.THREE;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    return new THREE.TubeGeometry(curve, segments, radius, 5, false);
};

/**
 * A ring round the waist (a belt, an obi, a sash), its own height, out from the torso.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} t Middle height (half heights).
 * @param {number} height (m).
 * @param {number} off Out from the surface (m).
 * @returns {Object} THREE.BufferGeometry
 */
const waistBand = (kit, f, t, height, off) => layer(kit, f.half, {from: 0, to: TAU, t0: t - height / f.half / 2,
    t1: t + height / f.half / 2, off: off, cols: 28, rows: 1});

/**
 * Shoes or boots as geometries in the foot's frame (the ankle at the origin, the toe towards -Z):
 * a rounded upper, a collar round the ankle (taller for a boot) and a sole.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} spec {width, height, length, sole (m, each a share of the plain shoe's), collar (m tall, 0 none),
 *     heel (m: a raised heel)}
 * @returns {Object} {upper, collar, sole}
 */
const footwear = (kit, spec) => {
    const THREE = kit.THREE;
    const width = FOOT.width * (spec.width || 1);
    const height = FOOT.height * (spec.height || 1);
    const length = FOOT.length * (spec.length || 1);
    const sole = FOOT.sole * (spec.sole || 1);
    const ground = -FOOT.ankle;
    const back = length - FOOT.toe * (spec.length || 1);
    const middle = -(FOOT.toe * (spec.length || 1) - back) / 2;
    // On the plain shoe's last (avatarbody lastGeometry(), through the kit), or a rounded dome without it.
    let upper;
    if (typeof kit.lastGeometry === 'function') {
        upper = kit.lastGeometry({width: width, height: height, length: length}, ground + sole, back);
    } else {
        upper = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI * 0.5);
        upper.scale(width, height, length / 2);
        upper.translate(0, ground + sole, middle);
    }
    const collarheight = spec.collar || height * 0.8;
    const collar = new THREE.CylinderGeometry(width * (spec.collar ? 0.92 : 0.8), width * 0.92, collarheight, 12, 1, true);
    collar.translate(0, ground + sole + collarheight / 2 + (spec.collar ? 0.004 : height * 0.1), back * 0.1);
    const soleg = new THREE.CylinderGeometry(1, 1, sole, 16, 1, false);
    soleg.scale(width * 1.1, 1, length / 2 * 1.04);
    soleg.translate(0, ground + sole / 2, middle);
    const out = {upper: kit.bg(upper), collar: kit.bg(collar), sole: kit.bg(soleg)};
    Object.values(out).forEach((g) => {
        g.userData.costume = true;
    });
    return out;
};

/**
 * Several hanging cloths worn together (an apron over a skirt, a coat's tails and a sash), as one.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object[]} cloths hangingCloth() each.
 * @returns {Object} {mesh (THREE.Group), update(state)}
 */
const layered = (kit, cloths) => {
    const group = new kit.THREE.Group();
    group.name = 'costumecloth';
    cloths.forEach((c) => group.add(c.mesh));
    return {
        mesh: group,
        /**
         * Shape each cloth for this frame.
         *
         * @param {Object} state As hangingCloth's update().
         */
        update(state) {
            cloths.forEach((c) => c.update(state));
        },
    };
};

/** The palette strip at the bottom of a torso texture (below the torso, never seen on it): slots of one colour. */
const PALETTE = Object.freeze({slot: 16, top: 505, v: (512 - 508.5) / 512});

/**
 * One geometry made of several (positions, normals and texture coordinates), so parts of one
 * material cost one draw call. The parts are disposed.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object[]} parts THREE.BufferGeometry each, in place.
 * @returns {Object} THREE.BufferGeometry
 */
const join = (kit, parts) => {
    const THREE = kit.THREE;
    let vertices = 0;
    let indices = 0;
    parts.forEach((part) => {
        vertices += part.attributes.position.count;
        indices += part.index ? part.index.count : part.attributes.position.count;
    });
    const positions = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const uvs = new Float32Array(vertices * 2);
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let v = 0;
    let i = 0;
    parts.forEach((part) => {
        if (!part.attributes.normal) {
            part.computeVertexNormals();
        }
        const count = part.attributes.position.count;
        positions.set(part.attributes.position.array.subarray(0, count * 3), v * 3);
        normals.set(part.attributes.normal.array.subarray(0, count * 3), v * 3);
        if (part.attributes.uv) {
            uvs.set(part.attributes.uv.array.subarray(0, count * 2), v * 2);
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
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return kit.bg(geometry);
};

/**
 * A costume's workshop: materials kept by colour (so parts of one colour merge into one mesh, one
 * draw call), the parts, the torso texture and the dressing it returns.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} o The options of buildCostume().
 * @returns {Object} The workshop.
 */
const workshop = (kit, o) => {
    const THREE = kit.THREE;
    const f = sizes(o.body);
    const materials = new Map();
    const sets = new Map();
    const slots = new Map();
    const w = {
        kit: kit, o: o, f: f, body: o.body, half: f.half, skin: o.skinmaterial, map: null, top: null,
        /**
         * A cloth material of a colour (one per colour).
         *
         * @param {string} colour '#rrggbb'
         * @param {number} rough Roughness.
         * @returns {Object} MeshStandardMaterial
         */
        cloth(colour, rough = 0.82) {
            const key = 'c' + colour + rough;
            if (!materials.has(key)) {
                materials.set(key, cloth(kit, colour, null, {roughness: rough}));
            }
            return materials.get(key);
        },
        /**
         * A metal (buttons, buckles, badges) or a gloss (leather, plastic) of a colour.
         *
         * @param {string} colour '#rrggbb'
         * @param {number} metal Metalness.
         * @param {number} rough Roughness.
         * @returns {Object} MeshStandardMaterial
         */
        metal(colour, metal = 0.7, rough = 0.32) {
            const key = 'm' + colour + metal + rough;
            if (!materials.has(key)) {
                materials.set(key, kit.bm(new THREE.MeshStandardMaterial({color: new THREE.Color(colour), roughness: rough,
                    metalness: metal, side: THREE.DoubleSide})));
            }
            return materials.get(key);
        },
        /**
         * Paint the torso texture: the costume's torso material shows it.
         *
         * @param {Function} paint Called with a painter.
         * @returns {Object} MeshStandardMaterial (or a plain one without a document)
         */
        paint(paint) {
            w.map = paintTexture(kit, paint, o.body);
            if (w.map) {
                w.map.wrapS = THREE.RepeatWrapping;
                w.map.wrapT = THREE.RepeatWrapping;
            }
            w.top = cloth(kit, '#cccccc', w.map);
            return w.top;
        },
        /**
         * A material showing the hips band of the torso texture as a fabric (legwear, a skirt),
         * repeated across: the same picture, no second texture.
         *
         * @param {number} across Repeats round.
         * @param {string} fallback '#rrggbb' without a texture.
         * @param {number} shift Turn of the picture (u): 0.5 puts the torso's front at a hanging cloth's front.
         * @param {Object} band {v0, v1} Which part of the picture (a costume of two cloths halves the hips band).
         * @returns {Object} MeshStandardMaterial
         */
        fabric(across, fallback, shift = 0, band = BAND) {
            if (!w.map) {
                return w.cloth(fallback);
            }
            const t = kit.bt(w.map.clone());
            t.offset.set(shift, band.v0);
            t.repeat.set(across, band.v1 - band.v0);
            return cloth(kit, null, t);
        },
        /**
         * Add a part.
         *
         * @param {Object} material Its material (parts of one material are merged).
         * @param {Object|Object[]} geometry THREE.BufferGeometry, or a list.
         * @returns {Object} The workshop.
         */
        add(material, geometry) {
            if (!sets.has(material)) {
                sets.set(material, []);
            }
            (Array.isArray(geometry) ? geometry : [geometry]).forEach((g) => sets.get(material).push(g));
            return w;
        },
        /**
         * Add a part in a cloth colour: it is made of the torso's own material, its texture
         * coordinates all on a palette slot of that colour, so it joins the torso's parts mesh.
         *
         * @param {string} colour '#rrggbb'
         * @param {Object|Object[]} geometry THREE.BufferGeometry, or a list.
         * @returns {Object} The workshop.
         */
        part(colour, geometry) {
            if (!w.map) {
                return w.add(w.cloth(colour), geometry);
            }
            if (!slots.has(colour)) {
                const k = slots.size;
                slots.set(colour, [(k * PALETTE.slot + PALETTE.slot / 2) / TEX.width, PALETTE.v]);
                const ctx = w.map.image.getContext('2d');
                ctx.fillStyle = colour;
                ctx.fillRect(k * PALETTE.slot, PALETTE.top, PALETTE.slot, TEX.height - PALETTE.top);
                w.map.needsUpdate = true;
            }
            const [u, v] = slots.get(colour);
            (Array.isArray(geometry) ? geometry : [geometry]).forEach((g) => {
                const count = g.attributes.position.count;
                const uv = new Float32Array(count * 2);
                for (let k = 0; k < count; k++) {
                    uv[k * 2] = u;
                    uv[k * 2 + 1] = v;
                }
                g.setAttribute('uv', new kit.THREE.BufferAttribute(uv, 2));
            });
            return w.add(w.top, geometry);
        },
        /**
         * Add a layer that shows the torso texture (raised): in the torso's material, its own uvs.
         *
         * @param {Object} geometry THREE.BufferGeometry from layer().
         * @returns {Object} The workshop.
         */
        raised(geometry) {
            return w.add(w.top, geometry);
        },
        /**
         * The dressing.
         *
         * @param {Object} d {hips (material, default the torso's), arms, legs, shoe, shoegeometry, cloth}
         * @returns {Object} The dressing for live/avatarmodel-lazy.
         */
        done(d) {
            const parts = [];
            sets.forEach((list, material) => {
                const mesh = new THREE.Mesh(join(kit, list), material);
                mesh.name = 'costumepart';
                parts.push(mesh);
            });
            return {
                torso: {body: w.top, hips: d.hips || w.top}, rings: false, parts: parts,
                arms: d.arms, legs: d.legs, shoe: d.shoe || null, shoegeometry: d.shoegeometry || null,
                cloth: d.cloth || null,
            };
        },
        /**
         * Sleeves: long (to the wrist, cuff its own), short (skin from the elbow), rolled (skin below
         * the elbow) or none (skin from the shoulder).
         *
         * @param {string} kind 'long', 'short', 'rolled' or 'none'.
         * @param {Object} sleeve Material.
         * @param {Object|null} cuff Material of the cuff (long sleeves), default the sleeve.
         * @returns {Object} Arm materials.
         */
        sleeves(kind, sleeve, cuff = null) {
            const skin = o.skinmaterial;
            if (kind === 'short') {
                return {shoulder: sleeve, upper: sleeve, elbow: skin, fore: skin, cuff: skin};
            }
            if (kind === 'rolled') {
                return {shoulder: sleeve, upper: sleeve, elbow: sleeve, fore: skin, cuff: skin};
            }
            if (kind === 'none') {
                return {shoulder: skin, upper: skin, elbow: skin, fore: skin, cuff: skin};
            }
            return {shoulder: sleeve, upper: sleeve, elbow: sleeve, fore: sleeve, cuff: cuff || sleeve};
        },
        /**
         * Legwear: trousers (with a hem over the shoe), trousers tucked into tall boots, shorts (skin
         * from the knee, socks at the ankle) or bare legs (under a skirt; tights in a colour).
         *
         * @param {string} kind 'trousers', 'boots', 'shorts', 'cropped' or 'bare'.
         * @param {Object} legs Material of the trousers (or tights for 'bare', default skin).
         * @param {Object|null} extra Boots (tall boots), socks (shorts) or null.
         * @returns {Object} Leg materials.
         */
        legwear(kind, legs, extra = null) {
            const skin = o.skinmaterial;
            if (kind === 'boots') {
                return {legs: legs, hip: legs, thigh: legs, knee: legs, shin: extra, ankle: extra};
            }
            if (kind === 'shorts') {
                return {legs: legs, hip: legs, thigh: legs, knee: skin, shin: skin, ankle: extra || skin};
            }
            if (kind === 'cropped') {
                return {legs: legs, hip: legs, thigh: legs, knee: legs, shin: skin, ankle: extra || skin};
            }
            if (kind === 'bare') {
                const l = legs || skin;
                return {legs: l, hip: l, thigh: l, knee: l, shin: l, ankle: l};
            }
            return {legs: legs, hem: legs};
        },
        /**
         * Shoes of a colour.
         *
         * @param {string} colour '#rrggbb'
         * @param {string} sole '#rrggbb'
         * @param {number} gloss Roughness.
         * @returns {Object} {shoe, sole, collar}
         */
        shoes(colour, sole = '', gloss = 0.4) {
            const m = w.metal(colour, 0.05, gloss);
            return {shoe: m, sole: sole ? w.metal(sole, 0, 0.8) : m, collar: m};
        },
    };
    return w;
};

/**
 * The top edge of a waistcoat, a vest or a bib by the lathe angle: a V (or a straight edge) at the
 * front, arm holes that dip at the sides and a high back.
 *
 * @param {Object} spec {v (t at the front middle), width (radians from the front middle where the
 *     edge reaches shoulder), shoulder (t), arm (t at the bottom of the arm holes), back (t)}
 * @returns {Function} (phi) → t
 */
const edgeTop = (spec) => (phi) => {
    const d = Math.abs(((phi % TAU) + TAU) % TAU - Math.PI);
    const base = d < spec.width ? spec.v + (spec.shoulder - spec.v) * d / spec.width :
        spec.shoulder + (spec.back - spec.shoulder) * (d - spec.width) / (Math.PI - spec.width);
    const k = Math.max(0, 1 - Math.abs(d - Math.PI / 2) / 0.6);
    return base + (spec.arm - base) * k * k * (3 - 2 * k);
};

/**
 * A scoop neckline by the lathe angle: the height of its edge at the front (skin above), 2 (none) elsewhere.
 *
 * @param {number} width Radians either side of the front middle.
 * @param {number} top Height at its sides (t).
 * @param {number} depth How much lower in the middle (t).
 * @returns {Function} (phi) → t
 */
const scoop = (width, top, depth) => (phi) => (Math.abs(phi - Math.PI) < width ?
    top - depth * Math.cos((phi - Math.PI) / width * Math.PI / 2) : 2);

/**
 * Lapels: two long wedges from the collar down to where the jacket closes.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} low Where they meet (t).
 * @param {number} spread How far out they reach (body radii).
 * @param {number} notch Size of the notch at the collar (m, 0 for a shawl collar).
 * @param {number} off Out from the surface (m; a second pair further out shows the first as piping).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const lapelPair = (kit, f, low, spread = 0.5, notch = 0.012, off = 0.003) => [-1, 1].map((s) => pressed(kit, [
    [s * 0.03, f.half * 0.9], [s * f.radius * spread * 0.82, f.half * 0.72], [s * f.radius * spread * 0.82 - s * notch,
        f.half * 0.68], [s * f.radius * spread, f.half * 0.62], [s * f.radius * (spread - 0.14), f.half * 0.5],
    [s * 0.006, f.half * low], [s * 0.022, f.half * 0.86]], 0.006, off, false, true));

/**
 * A collar round the neck: a band, and two points lying on the chest (spread 0: a stand collar).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} spread How far out the points reach (m), 0 for none.
 * @param {number} gap Opening at the front (radians each side).
 * @param {number} height How far up the neck (t).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const collarParts = (kit, f, spread = 0.045, gap = 0.14, height = 1.04) => {
    const list = [neckBand(kit, f, {top: height, bottom: 0.94, ease: 0.008, off: 0.004, gap: gap,
        rows: 2, cols: 20})];
    if (spread) {
        [-1, 1].forEach((s) => list.push(pressed(kit, [[s * 0.012, f.half * 0.955], [s * (0.014 + spread), f.half * 0.83],
            [s * 0.02, f.half * 0.86]], 0.004, 0.0105, false, true)));
    }
    return list;
};

/**
 * A tie from the knot at the collar down to low.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} low Its tip (t).
 * @param {number} wide Half its width at the bottom (m).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const tieShape = (kit, f, low, wide = 0.021) => {
    // Short pieces one below the other, so that it bends with the chest (one long piece went inside it).
    const top = f.half * 0.86;
    const bottom = f.half * low + 0.035;
    const rows = [[0.012, f.half * 0.94], [0.008, top]];
    for (let k = 1; k <= 8; k++) {
        rows.push([0.008 + (wide - 0.008) * k / 8, top + (bottom - top) * k / 8]);
    }
    rows.push([0.001, f.half * low]);
    return rows.slice(1).map(([x, y], k) => pressed(kit, [[-rows[k][0], rows[k][1]], [rows[k][0], rows[k][1]], [x, y], [-x, y]],
        0.006, 0.006));
};

/**
 * A bow tie at the collar: two wings and a knot.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} size Wing length (m).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const bowTie = (kit, f, size = 0.042) => {
    const list = [-1, 1].map((s) => {
        const g = new kit.THREE.CylinderGeometry(0.004, size * 0.48, size, 8, 1);
        g.rotateZ(s * Math.PI / 2);
        g.scale(1, 1, 0.4);
        g.translate(s * size / 2, 0, 0);
        return stick(kit, g, 0, f.half * 0.915, 0.014);
    });
    list.push(stick(kit, new kit.THREE.SphereGeometry(0.009, 8, 6), 0, f.half * 0.915, 0.016));
    return list;
};

/**
 * A costume's own tie, or nothing when another is worn in its place.
 *
 * @param {Object} o The costume's options ({tie}).
 * @param {Function} make () => THREE.BufferGeometry, or a list of them.
 * @returns {Object[]} THREE.BufferGeometry each
 */
const ownTie = (o, make) => (o.tie === false ? [] : [make()].flat());

/**
 * A lanyard: two strands from the sides of the neck down the front to a card.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} low Where the card hangs (t, its top).
 * @param {number} off Out from the surface (m: over a waistcoat, further).
 * @param {number} width Width of a strand (m).
 * @param {number} size Size of the card (1 the usual 48 x 68 mm).
 * @returns {Object} {strands: geometries, card: geometry}
 */
const lanyard = (kit, f, low, off = 0.008, width = 0.011, size = 1) => {
    const strands = [-1, 1].map((s) => {
        const points = [];
        for (let k = 0; k <= 10; k++) {
            const g = k / 10;
            points.push(castOut(kit, [s * (0.052 * (1 - g) + 0.008 * g), f.half * (0.95 + (low - 0.95) * g), 0], [0, 0, -1],
                off + 0.002 * (1 - g)));
        }
        return ribbon(kit, f, points, width);
    });
    const card = stick(kit, new kit.THREE.BoxGeometry(0.048 * size, 0.068 * size, 0.004), 0, f.half * low - 0.036 * size,
        off + 0.003);
    return {strands: strands, card: card};
};

/**
 * A scarf knotted at the neck (cabin crew, a neckerchief): a roll round the neck, a knot to one side
 * and two short ends on the chest.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} side Where the knot sits: -1 the avatar's left, 1 its right, 0 the middle.
 * @param {number} size Scale of the knot and the ends (1 a small neckerchief).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const neckerchief = (kit, f, side = -1, size = 1) => {
    const THREE = kit.THREE;
    const tube = 0.014 * size;
    // Its inside cut into the neck by 8 mm at the back until 2026-12-15 (ringRadius()).
    const roll = new THREE.TorusGeometry(ringRadius(kit, f, 0.012, tube), tube, 6, 24);
    roll.rotateX(Math.PI / 2);
    roll.scale(1, 1, ringSquash(kit, roll, 0.9));
    roll.translate(0, f.half * 0.95, 0);
    const x = side * 0.04;
    const knot = stick(kit, new THREE.SphereGeometry(0.019 * size, 8, 6), x, f.half * 0.9, 0.012 * size);
    /**
     * A height on the chest, the drop below the knot scaled with the size.
     *
     * @param {number} t Height at size 1 (t).
     * @returns {number} Metres from the body's centre.
     */
    const y = (t) => f.half * (0.9 - (0.9 - t) * size);
    const ends = [pressed(kit, [[x - 0.008 * size, y(0.9)], [x + (-0.02 + side * 0.012) * size, y(0.72)],
        [x + side * 0.016 * size, y(0.73)]], 0.004, 0.008 + 0.006 * (size - 1)), pressed(kit, [[x + 0.006 * size, y(0.9)],
        [x + side * 0.042 * size, y(0.76)], [x + side * 0.052 * size, y(0.8)]], 0.004, 0.009 + 0.006 * (size - 1))];
    return [roll, knot, ...ends];
};

/** Shoulder boards: from beside the collar to the end of the shoulder (body radii), and how wide (m). */
const BOARD = Object.freeze({from: 0.55, to: 0.88, wide: 0.046});

/**
 * A flat piece on each shoulder that follows its slope.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {Object} spec {from, to (body radii out from the middle), wide (m front to back), low, high (m out from the
 *     shoulder: its underside and its top)}
 * @returns {Object[]} THREE.BufferGeometry each
 */
const onShoulders = (kit, f, spec) => [-1, 1].map((s) => {
    const g = new kit.THREE.BoxGeometry(1, 1, 1, Math.max(1, Math.round((spec.to - spec.from) * 18)), 1, 2);
    const pos = g.attributes.position;
    const line = outline(kit, f);
    for (let i = 0; i < pos.count; i++) {
        const x = s * f.radius * (spec.from + (spec.to - spec.from) * (0.5 + s * pos.getX(i)));
        const z = pos.getZ(i) * spec.wide;
        // The shoulder's height there: the outline from the top down, as far as it is wide enough.
        const round = Math.hypot(x, z / DEPTH);
        const [, y] = line.find(([r]) => r >= round) || line[0];
        const {at, out} = nearest(kit, f, [x, y, z]);
        const off = pos.getY(i) > 0 ? spec.high : spec.low;
        pos.setXYZ(i, ...at.map((v, k) => v + out[k] * off));
    }
    g.computeVertexNormals();
    return g;
});

/**
 * Epaulettes: a board on top of each shoulder, from the collar outwards.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} lift Thickness (m).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const shoulderBoards = (kit, f, lift = 0.008) => onShoulders(kit, f, {from: BOARD.from, to: BOARD.to, wide: BOARD.wide, low: 0,
    high: lift});

/**
 * Stripes across the shoulder boards, near their outer ends.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} count How many.
 * @param {number} lift The boards' thickness (m).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const boardStripes = (kit, f, count, lift = 0.008) => Array.from({length: count}, (v, k) => onShoulders(kit, f, {
    from: BOARD.to - 0.06 - k * 0.075, to: BOARD.to - 0.025 - k * 0.075, wide: BOARD.wide + 0.002, low: lift - 0.002,
    high: lift + 0.003})).flat();

/**
 * Build a costume.
 *
 * @param {Object} kit The avatar's kit (THREE, bg, bm, bt, mergeGeometries, torsoRadius(y)).
 * @param {string} id Costume id.
 * @param {Object} options {colour, accent, skin ('#rrggbb'), skinmaterial, body: {radius, length}, tie (false: without
 *     the costume's own tie, for another worn in its place)}
 * @returns {Object|null} The dressing, or null.
 */
export const buildCostume = (kit, id, options) => {
    const maker = MAKERS[id];
    if (!maker || !kit.bt) {
        return null;
    }
    return maker(kit, options);
};

/**
 * The two cloths of a Greek costume in the torso's picture, below what the torso shows: the tunic's fabric and the
 * mantle's (the texture's v), and the share of each that is the woven border at the hem (hangingCloth() hemband).
 */
const GREEK = Object.freeze({tunic: {v0: 0.02, v1: 0.17}, mantle: {v0: 0.19, v1: 0.34}, hem: 0.5, wool: '#f1eadb',
    mantlewool: '#e2d5ba'});

/**
 * A colour as plant dyes gave it: a little earthier.
 *
 * @param {string} colour '#rrggbb'
 * @returns {string}
 */
const greekDye = (colour) => mix(colour, '#5a4632', 0.2);

/**
 * Paint one cloth of a Greek costume in its part of the picture: undyed wool with soft folds down it and a woven border
 * at its lower edge (a band of the colour, plain or with a key pattern left in it, and a thin line above).
 *
 * @param {Object} p Painter.
 * @param {Object} band {v0, v1} of GREEK.
 * @param {Object} look {wool, border, line ('#rrggbb' each), key (boolean: the key pattern), folds (count), slant (how far
 *     round the folds run on their way down, u)}
 */
const greekCloth = (p, band, look) => {
    const t0 = band.v0 * 2 - 1;
    const high = (band.v1 - band.v0) * 2;
    const at = (share) => t0 + high * share;
    p.band(t0 - 0.012, t0 + high + 0.012, look.wool);
    for (let k = 0; k < look.folds; k++) {
        // Uneven, the same every time.
        const u = (k + 0.35 * Math.sin(k * 2.4)) / look.folds;
        p.back((d) => {
            const low = u - (look.slant || 0) + d;
            p.line([[low, at(0)], [u + d, at(1)]], mix(look.wool, '#5b4a30', 0.2 + 0.1 * Math.sin(k * 1.7)), 2.5);
            p.line([[low + 0.007, at(0)], [u + d + 0.007, at(1)]], mix(look.wool, '#ffffff', 0.4), 2);
        });
    }
    p.band(t0 - 0.012, at(GREEK.hem * 0.62), look.border);
    p.band(at(GREEK.hem * 0.78), at(GREEK.hem * 0.9), look.line);
    if (look.key) {
        // A running key: up, across, down, across.
        const count = 32;
        const [low, top] = [at(GREEK.hem * 0.14), at(GREEK.hem * 0.48)];
        const path = [];
        for (let k = 0; k < count; k++) {
            path.push([k / count, low], [k / count, top], [(k + 0.5) / count, top], [(k + 0.5) / count, low]);
        }
        p.line([...path, [1, low]], look.wool, 2.6);
    }
};

/**
 * Sandals: the bare foot on a leather sole, held by two straps over it, one round the ankle behind and one from between
 * the toes. The straps follow the foot's own outline.
 *
 * @param {Object} kit The avatar's kit.
 * @returns {Object} Geometries {upper (the foot), collar (its ankle), sole (the sole and the straps)}
 */
const sandals = (kit) => {
    const made = footwear(kit, {height: 0.62, sole: 0.8});
    const p = made.upper.attributes.position;
    const low = -FOOT.ankle + FOOT.sole * 0.8;
    /**
     * The foot's half width and height at a place along it.
     *
     * @param {number} z Along the foot (m).
     * @returns {number[]} [half width, height] (m)
     */
    const section = (z) => {
        let [w, h] = [0.01, 0.01];
        for (let k = 0; k < p.count; k++) {
            if (Math.abs(p.getZ(k) - z) < 0.012) {
                w = Math.max(w, Math.abs(p.getX(k)));
                h = Math.max(h, p.getY(k) - low);
            }
        }
        return [w, h];
    };
    const strapOver = (z, width) => {
        const ends = [z - width / 2, z + width / 2].map((at) => [at, ...section(at)]);
        return grid(kit, 12, 1, (a, b) => {
            const [at, w, h] = ends[Math.round(b)];
            const angle = Math.PI * a;
            const c = Math.cos(angle);
            // The last's own cross-section (avatarbody lastGeometry()), 2.5 mm out.
            return [Math.sign(c) * Math.pow(Math.abs(c), 0.7) * (w + 0.0025),
                low + Math.pow(Math.sin(angle), 0.8) * (h + 0.0025), at];
        }, (q) => [q[0], q[1] - low, 0]);
    };
    const thong = grid(kit, 1, 6, (a, b) => {
        const z = -0.075 - 0.065 * b;
        return [(a - 0.5) * 0.009, low + section(z)[1] + 0.003, z];
    }, () => [0, 1, 0]);
    const sole = join(kit, [made.sole.clone(), strapOver(-0.075, 0.02), strapOver(0.005, 0.016), thong]);
    sole.userData.costume = true;
    return {upper: made.upper, collar: made.collar, sole: sole};
};

/**
 * The upper edge of a mantle worn over the left shoulder and under the right arm: where a slanting plane cuts the
 * torso, and round the neck where the plane is over the shoulder.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @returns {Function} (phi, the lathe angle) → t
 */
const mantleEdge = (kit, f) => {
    const neck = kit.neckRadius ? kit.neckRadius() : NECK_GUESS * f.thick;
    // As near the neck as cloth lies there.
    let top = 0.99;
    while (top > 0.8 && kit.torsoRadius(top * f.half) < neck + 0.012) {
        top -= 0.004;
    }
    const [x0, y0] = [f.radius, 0.22 * f.half];
    const [x1, y1] = [-neck * 0.8, top * f.half];
    // Asked for again and again at the same angles.
    const found = new Map();
    const find = (phi) => {
        let lo = -0.3;
        let hi = top;
        for (let k = 0; k < 20; k++) {
            const t = (lo + hi) / 2;
            const x = kit.torsoRadius(t * f.half) * Math.sin(phi);
            if (t * f.half < y0 + (x - x0) * (y1 - y0) / (x1 - x0)) {
                lo = t;
            } else {
                hi = t;
            }
        }
        return lo;
    };
    return (phi) => {
        if (!found.has(phi)) {
            found.set(phi, find(phi));
        }
        return found.get(phi);
    };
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
            // The shirt in the V of the jacket.
            p.poly(openFront(kit, body, 0, 0.015), '#f2f2ee');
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
        const f = sizes(body);
        const parts = [
            lapels(kit, cloth(kit, '#2c4170'), body, -0.02),
            shirtCollar(kit, white, body, 0.03),
            ...ownTie(o, () => new kit.THREE.Mesh(kit.bg(kit.mergeGeometries(tieShape(kit, f, 0.06))), cloth(kit, '#141820'))),
            new kit.THREE.Mesh(kit.bg(kit.mergeGeometries(shoulderBoards(kit, f))), cloth(kit, navy)),
            // Gold stripes on the epaulettes.
            new kit.THREE.Mesh(kit.bg(kit.mergeGeometries(boardStripes(kit, f, 3))), goldm),
            badge(kit, goldm, -body.radius * 0.5, half * 0.42, 0.06, 0.014),
        ];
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
            p.poly(openFront(kit, body, -1, 0.045), o.colour);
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
    // Detective: a belted trench coat to the knee in classic stone, double-breasted, with wide
    // lapels, shoulder straps, a storm flap and strapped cuffs; dark trousers and brown shoes.
    detective: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const stone = '#c2a878';
        const dark = mix(stone, '#000000', 0.3);
        w.paint((p) => {
            p.fill(stone);
            p.poly([[0.53, 1], [0.47, 1], [0.455, 0.9], [0.49, 0.5], [0.51, 0.5], [0.545, 0.9]], '#f2f0ea');
            if (o.tie !== false) {
                p.poly([[0.5, 0.88], [0.493, 0.82], [0.497, 0.55], [0.503, 0.55], [0.507, 0.82]], mix(o.accent, '#000000', 0.3));
            }
            p.line([[0.43, 0.5], [0.42, -1]], dark, 2);
            p.poly([[0.36, 0.86], [0.46, 0.86], [0.46, 0.5], [0.36, 0.56]], mix(stone, '#000000', 0.06));
            p.line([[0.36, 0.56], [0.46, 0.5]], dark, 2);
            p.line([[0.38, -0.55], [0.44, -0.48]], dark, 3);
            p.line([[0.62, -0.55], [0.56, -0.48]], dark, 3);
            p.back((d) => p.poly([[d - 0.16, 0.86], [d + 0.16, 0.86], [d + 0.16, 0.5], [d, 0.44], [d - 0.16, 0.5]],
                mix(stone, '#000000', 0.06)));
            p.shade(0.12);
        });
        w.part(mix(stone, '#000000', 0.06), [...lapelPair(kit, f, 0.5, 0.7, 0.02), ...shoulderBoards(kit, f, 0.008)]);
        w.part(stone, [waistBand(kit, f, -0.3, 0.045, 0.012), stick(kit, new kit.THREE.BoxGeometry(0.06, 0.12, 0.008),
            -0.06, -f.half * 0.42, 0.014)]);
        w.add(w.metal('#3b2a1a', 0.2, 0.45), [...buttons(kit, [0.3, 0.12, -0.06].flatMap((t) => [[-f.radius * 0.3, f.half * t],
            [f.radius * 0.3, f.half * t]]), 0.01), stick(kit, new kit.THREE.BoxGeometry(0.05, 0.05, 0.006), 0, -f.half * 0.3,
            0.022)]);
        const coat = w.cloth(stone);
        return w.done({
            arms: w.sleeves('long', coat, w.cloth(dark)),
            legs: w.legwear('trousers', w.cloth('#2c2d31')),
            shoe: w.shoes('#4a2c18', '#1d140c', 0.35),
            cloth: hangingCloth(kit, coat, {top: -0.32, length: 0.5, flare: 0.08, opening: 0.1, pleats: 0}),
        });
    },
    // Explorer: a khaki safari shirt with short sleeves, flapped chest pockets and shoulder
    // straps, a neckerchief in the accent colour, a leather belt, shorts, long socks and boots.
    explorer: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const khaki = '#c8b48a';
        const shorts = '#9c8a62';
        w.paint((p) => {
            p.fill(khaki);
            p.line([[0.5, 0.9], [0.5, -0.3]], mix(khaki, '#000000', 0.3), 2);
            [0.62, 0.36, 0.1, -0.16].forEach((t) => p.oval(0.507, t, 0.006, '#6b5a3a'));
            p.rect(0.4, 0.5, 0.065, 0.2, mix(khaki, '#000000', 0.05), mix(khaki, '#000000', 0.3));
            p.rect(0.535, 0.5, 0.065, 0.2, mix(khaki, '#000000', 0.05), mix(khaki, '#000000', 0.3));
            p.band(-1, -0.3, shorts);
            p.shade(0.12);
        });
        w.part(mix(khaki, '#000000', 0.08), [...[-1, 1].map((s) => pressed(kit, [[s * 0.025, f.half * 0.52],
            [s * 0.085, f.half * 0.52], [s * 0.085, f.half * 0.44], [s * 0.055, f.half * 0.42], [s * 0.025, f.half * 0.44]],
        0.004, 0.006)), ...shoulderBoards(kit, f, 0.008), ...collarParts(kit, f, 0.045, 0.3)]);
        w.part(o.accent, neckerchief(kit, f, 0));
        w.part('#5a3a22', waistBand(kit, f, -0.32, 0.035, 0.006));
        w.add(w.metal('#b9a06a'), stick(kit, new kit.THREE.BoxGeometry(0.04, 0.034, 0.006), 0, -f.half * 0.32, 0.01));
        const sock = w.cloth('#e9e1cf', 0.95);
        return w.done({
            arms: w.sleeves('short', w.cloth(khaki)),
            legs: {legs: w.cloth(shorts), hip: w.cloth(shorts), thigh: w.cloth(shorts), knee: o.skinmaterial, shin: sock,
                ankle: sock},
            shoe: w.shoes('#6a4527', '#2a1d14', 0.6),
            shoegeometry: footwear(kit, {width: 1.12, height: 1.15, sole: 1.5, collar: 0.075}),
        });
    },
    // Superhero: a bodysuit in the person's colour with an emblem in the accent colour, a belt,
    // boots and cuffs in the accent colour, and a cape from the shoulders.
    superhero: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const suit = o.colour;
        const bold = o.accent;
        w.paint((p) => {
            p.fill(suit);
            p.line([[0.4, 0.55], [0.45, 0.42], [0.5, 0.4], [0.55, 0.42], [0.6, 0.55]], mix(suit, '#000000', 0.2), 3);
            p.oval(0.5, 0.52, 0.07, bold, mix(bold, '#000000', 0.35));
            p.star(0.5, 0.52, 0.055, suit);
            p.band(-1, -0.3, mix(suit, '#000000', 0.2));
            p.shade(0.15);
        });
        const cape = mix(bold, '#000000', 0.2);
        w.part(cape, neckBand(kit, f, {top: 1.04, bottom: 0.86, ease: 0.014, off: 0.018, gap: 1.0, rows: 2,
            cols: 16}));
        w.part(bold, [waistBand(kit, f, -0.32, 0.04, 0.008)]);
        w.add(w.metal('#e8c547', 0.8, 0.25), stick(kit, new kit.THREE.BoxGeometry(0.05, 0.045, 0.008), 0, -f.half * 0.32, 0.012));
        const boots = w.cloth(bold, 0.5);
        const body = w.cloth(suit, 0.6);
        return w.done({
            arms: {shoulder: body, upper: body, elbow: body, fore: body, cuff: boots},
            legs: w.legwear('boots', w.cloth(mix(suit, '#000000', 0.2), 0.6), boots),
            shoe: {shoe: boots, sole: w.metal('#1d1d1d', 0, 0.7), collar: boots},
            cloth: hangingCloth(kit, w.cloth(cape), {top: 0.86, hug: true, length: 1.0, flare: 0.14,
                arc: [Math.PI - 0.95, Math.PI + 0.95], segments: 14, gap: 0.01, opening: 0, pleats: 5}),
        });
    },
    // Pirate captain: a long coat to the knee in deep red with gold trim and brass buttons, big
    // turned-back cuffs, a gold waistcoat, a white shirt with a cravat, a sash in the accent colour,
    // a leather baldric across the chest; breeches and tall black boots.
    captain: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const coat = '#6a1a24';
        const gold = '#d6ae4a';
        const vest = '#b8913a';
        w.paint((p) => {
            p.fill(coat);
            p.poly([[0.5, 0.98], [0.44, 0.9], [0.43, -1], [0.57, -1], [0.56, 0.9]], vest);
            p.poly([[0.5, 0.97], [0.47, 0.92], [0.5, 0.74], [0.53, 0.92]], '#f4f1ea');
            p.line([[0.44, 0.9], [0.43, -1]], gold, 5);
            p.line([[0.56, 0.9], [0.57, -1]], gold, 5);
            [0.6, 0.4, 0.2, 0.0].forEach((t) => p.oval(0.5, t, 0.006, '#e8d28a'));
            p.band(-0.97, -0.92, gold);
            p.shade(0.12);
        });
        w.part(mix(coat, '#000000', 0.12), lapelPair(kit, f, 0.55, 0.62, 0));
        w.part('#f4f1ea', [...collarParts(kit, f, 0.03, 0.2), ...[0, 1, 2].map((k) => pressed(kit, [[-0.026 + k * 0.004,
            f.half * (0.88 - k * 0.07)], [0.026 - k * 0.004, f.half * (0.88 - k * 0.07)], [0, f.half * (0.8 - k * 0.07)]],
        0.006, 0.012 + k * 0.002))]);
        w.part(o.accent, [waistBand(kit, f, -0.3, 0.06, 0.016), ...[0, 1].map((k) => pressed(kit, [[-0.08 - k * 0.02,
            -f.half * 0.3], [-0.04 - k * 0.02, -f.half * 0.3], [-0.06 - k * 0.03, -f.half * 0.75],
            [-0.1 - k * 0.03, -f.half * 0.72]], 0.006, 0.022 + k * 0.004))]);
        w.part('#3a2416', strap(kit, f, sashPoints(kit, f, f.radius * 0.5, [Math.PI + 1.1, -0.36], [-1.1, -0.36], 0.018),
            0.045));
        const goldm = w.metal(gold, 0.75, 0.3);
        w.add(goldm, [...buttons(kit, [0.5, 0.3, 0.1, -0.1].flatMap((t) => [[-f.radius * 0.36, f.half * t],
            [f.radius * 0.36, f.half * t]]), 0.011), stick(kit, new kit.THREE.BoxGeometry(0.05, 0.05, 0.008), f.radius * 0.1,
            f.half * 0.3, 0.024)]);
        const coatm = w.cloth(coat);
        const boots = w.metal('#141416', 0.05, 0.35);
        return w.done({
            arms: {shoulder: coatm, upper: coatm, elbow: coatm, fore: w.cloth(mix(coat, '#000000', 0.15)), cuff: goldm},
            legs: w.legwear('boots', w.cloth('#2b2420'), boots),
            shoe: {shoe: boots, sole: boots, collar: boots},
            shoegeometry: footwear(kit, {width: 1.08, height: 1.12, sole: 1.4, length: 1.05}),
            cloth: hangingCloth(kit, w.fabric(1, coat, 0.5), {top: -0.32, length: 0.52, flare: 0.1, opening: 0.3, pleats: 6}),
        });
    },
    // Deckhand: a striped sailor's shirt in navy and white, a sash in the accent colour tied at the
    // side, canvas trousers cut at the calf and simple shoes.
    deckhand: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const navy = '#1f2d4f';
        const white = '#f2f0ea';
        const canvas = '#c4b38f';
        w.paint((p) => {
            p.fill(white);
            p.stripes(-1, 0.86, 0.1, 0.045, navy);
            p.band(0.9, 0.99, white);
            p.line([[0, 0.95], [1, 0.95]], navy, 2);
            p.shade(0.1);
        });
        const stripes = w.fabric(2, navy);
        w.part(o.accent, [waistBand(kit, f, -0.3, 0.07, 0.012), stick(kit, new kit.THREE.SphereGeometry(0.024, 8, 6),
            f.radius * 0.7, -f.half * 0.32, 0.016), ...[0, 1].map((k) => pressed(kit, [[f.radius * 0.66 + k * 0.012,
            -f.half * 0.34], [f.radius * 0.78 + k * 0.012, -f.half * 0.34], [f.radius * 0.8 + k * 0.03, -f.half * 0.78],
            [f.radius * 0.7 + k * 0.03, -f.half * 0.76]], 0.005, 0.02 + k * 0.006))]);
        const trousers = w.cloth(canvas);
        return w.done({
            hips: trousers,
            arms: {shoulder: stripes, upper: stripes, elbow: stripes, fore: o.skinmaterial, cuff: o.skinmaterial},
            legs: w.legwear('cropped', trousers),
            shoe: w.shoes('#2b2420', '#1a1512', 0.5),
            shoegeometry: footwear(kit, {height: 0.8}),
        });
    },
    // Academic gown: a black gown open at the front, faced in the accent colour, falling to the shin,
    // with a hood lined in the accent colour on the back, over a white shirt and a dark tie.
    gown: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const black = '#17171b';
        const lining = o.accent;
        w.paint((p) => {
            p.fill(black);
            p.poly([[0.53, 1], [0.47, 1], [0.45, 0.9], [0.46, -0.32], [0.54, -0.32], [0.55, 0.9]], '#f4f4f1');
            if (o.tie !== false) {
                p.poly([[0.5, 0.88], [0.493, 0.82], [0.496, 0.2], [0.5, 0.14], [0.504, 0.2], [0.507, 0.82]], '#2a2d36');
            }
            p.poly([[0.46, -0.32], [0.54, -0.32], [0.54, -1], [0.46, -1]], '#2c2d31');
            p.line([[0.445, 0.9], [0.455, -1]], lining, 10);
            p.line([[0.555, 0.9], [0.545, -1]], lining, 10);
            p.back((d) => p.poly([[d - 0.13, 0.9], [d + 0.13, 0.9], [d, 0.2]], lining));
            p.back((d) => p.poly([[d - 0.13, 0.9], [d + 0.13, 0.9], [d + 0.1, 0.86], [d, 0.5], [d - 0.1, 0.86]], black));
            p.shade(0.08);
        });
        w.part('#f4f4f1', collarParts(kit, f, 0.03, 0.14));
        w.part(lining, neckBand(kit, f, {top: 1.02, bottom: 0.86, ease: 0.016, off: 0.014, gap: 0.55, bulge: 0.01,
            rows: 2, cols: 18}));
        w.part(lining, layer(kit, f.half, {from: -0.42, to: 0.42, t0: (phi) => 0.25 + Math.abs(phi) * 1.4, t1: 0.92, off: 0.014,
            cols: 10, rows: 6}));
        const gown = w.cloth(black, 0.75);
        return w.done({
            arms: w.sleeves('long', gown),
            legs: w.legwear('trousers', w.cloth('#2c2d31')),
            shoe: w.shoes('#0f0f11', '', 0.25),
            cloth: hangingCloth(kit, gown, {top: -0.3, length: 0.66, flare: 0.1, opening: 0.3, pleats: 14}),
        });
    },
    // Yukata: a cotton robe to the ankle in a deep shade of the person's colour with a ring print,
    // wrapped left over right, a dark collar band, a wide obi in the accent colour with a cord and a
    // bow at the back; wooden sandals.
    yukata: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = mix(o.colour, '#1b2140', 0.6);
        const print = mix(o.colour, '#ffffff', 0.78);
        const band = mix(base, '#000000', 0.4);
        // The edge of the outer panel (the wearer's left, over the right): from the left of the neck
        // to the right of the waist; the inner panel's edge from the right of the neck to the middle.
        const outer = [[0.56, 0.97], [0.5, 0.64], [0.41, -0.1], [0.4, -1]];
        const inner = [[0.44, 0.97], [0.5, 0.64]];
        w.paint((p) => {
            p.fill(base);
            for (let row = 0; row < 30; row++) {
                for (let col = 0; col < 14; col++) {
                    const t = 1 - row * 0.07;
                    p.oval((col + (row % 2) / 2) / 14, t, 0.011, base, print, t < -0.3 ? 0.45 : 1);
                }
            }
            p.band(0.93, 1, band);
            p.poly([[0.44, 1], [0.44, 0.97], [0.5, 0.64], [0.56, 0.97], [0.56, 1]], o.skin);
            p.line([[0.447, 0.975], [0.5, 0.67], [0.553, 0.975]], '#f4f1ea', 4);
            p.line(outer, band, 12);
            p.line(inner, band, 12);
            p.shade(0.1);
        });
        w.part(band, [ribbon(kit, f, onBody(kit, f, outer.slice(0, 3).map(([u, t]) => [u * TAU, t]), 0.006, 8), 0.028),
            ribbon(kit, f, onBody(kit, f, inner.map(([u, t]) => [u * TAU, t]), 0.004, 8), 0.026),
            neckBand(kit, f, {top: 1.0, bottom: 0.92, ease: 0.01, off: 0.004, gap: 0.5, rows: 1, cols: 16})]);
        w.part(o.accent, waistBand(kit, f, -0.12, 0.1, 0.014));
        w.part(mix(o.accent, '#ffffff', 0.55), waistBand(kit, f, -0.12, 0.012, 0.022));
        w.part(mix(o.accent, '#000000', 0.12), [-1, 1].map((s) => {
            const g = new kit.THREE.BoxGeometry(0.1, 0.07, 0.035);
            g.rotateZ(s * 0.25);
            g.translate(s * 0.055, 0, 0);
            return stick(kit, g, 0, -f.half * 0.1, 0.04, true);
        }));
        w.part(o.accent, stick(kit, new kit.THREE.BoxGeometry(0.05, 0.09, 0.04), 0, -f.half * 0.12, 0.045, true));
        return w.done({
            arms: w.sleeves('long', w.cloth(base)),
            legs: w.legwear('bare', null),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#b98d5a', 0, 0.7), collar: o.skinmaterial},
            shoegeometry: footwear(kit, {height: 0.55, sole: 2.4, width: 1.05}),
            cloth: hangingCloth(kit, w.fabric(1, base, 0.5), {top: -0.26, length: 0.86, flare: 0.04, opening: 0, pleats: 0}),
        });
    },
    // Hanbok: a short jeogori jacket in a pale accent colour, wrapped left over right, with a
    // collar band, a white dongjeong and a goreum ribbon bow; a full chima skirt from the chest to
    // the ankle in the person's colour; cuffs in the ribbon's colour; boat-shaped shoes.
    hanbok: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const jacket = mix(o.accent, '#ffffff', 0.4);
        const ribbonc = mix(o.colour, '#000000', 0.22);
        const outer = [[0.56, 0.97], [0.5, 0.7], [0.45, 0.46]];
        w.paint((p) => {
            p.fill(jacket);
            p.poly([[0.44, 1], [0.44, 0.97], [0.5, 0.7], [0.56, 0.97], [0.56, 1]], o.skin);
            p.line(outer, ribbonc, 14);
            p.line([[0.44, 0.97], [0.5, 0.7]], ribbonc, 14);
            p.line([[0.553, 0.975], [0.5, 0.73], [0.447, 0.975]], '#ffffff', 5);
            p.band(-1, 0.42, o.colour);
            p.shade(0.1);
        });
        w.part(ribbonc, ribbon(kit, f, onBody(kit, f, outer.map(([u, t]) => [u * TAU, t]), 0.006, 8), 0.03));
        // The goreum: a knot on the wearer's right chest and two long ribbons over the skirt.
        const knot = [0.055, f.half * 0.5];
        w.part(ribbonc, [stick(kit, new kit.THREE.SphereGeometry(0.016, 8, 6), knot[0], knot[1], 0.012),
            ...[[0.07, 0.26], [0.035, 0.2]].map(([x, drop]) => {
                const points = [];
                for (let k = 0; k <= 8; k++) {
                    const d = drop * k / 8;
                    points.push(castOut(kit, [knot[0] + (x - knot[0]) * k / 8, knot[1] - d, 0], [0, 0, -1],
                        0.014 + Math.max(0, d - 0.02) * 0.32));
                }
                return ribbon(kit, f, points, 0.03);
            })]);
        return w.done({
            arms: w.sleeves('long', w.cloth(jacket), w.cloth(ribbonc)),
            legs: w.legwear('bare', null),
            shoe: w.shoes(mix(o.colour, '#ffffff', 0.55), '#e9e4da', 0.4),
            shoegeometry: footwear(kit, {height: 0.7, sole: 0.9, length: 1.05}),
            cloth: hangingCloth(kit, w.cloth(o.colour), {top: 0.42, hug: true, length: 1.06, flare: 0.2, opening: 0, pleats: 18}),
        });
    },
    // Sari: a blouse in the accent colour, the sari in the person's colour with a gold border:
    // pleated to the ankle, the pallu across the front from the right of the waist over the left
    // shoulder and down the back; sandals.
    sari: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const gold = '#d6a93a';
        const blouse = mix(o.accent, '#000000', 0.1);
        const pallu = [[0.32, -0.32], [0.46, -0.32], [0.72, 0.62], [0.74, 0.96], [0.6, 0.96]];
        w.paint((p) => {
            p.fill(blouse);
            p.band(-1, 0.3, o.skin);
            p.poly(pallu, base);
            p.line([[0.46, -0.32], [0.72, 0.62]], gold, 8);
            p.line([[0.32, -0.32], [0.6, 0.96]], gold, 8);
            p.poly([[0.7, 0.96], [0.95, 0.96], [0.9, -0.32], [0.74, -0.32]], base);
            p.line([[0.95, 0.96], [0.9, -0.32]], gold, 8);
            // The skirt's fabric (the hips band): pleats at the front and a gold border at the hem.
            p.band(-1, -0.3, base);
            for (let k = 0; k < 7; k++) {
                p.line([[0.46 + k * 0.014, -0.97], [0.46 + k * 0.014, -0.34]], mix(base, '#000000', 0.25), 2);
            }
            p.band(-0.97, -0.86, gold);
            p.band(-0.9, -0.88, mix(gold, '#000000', 0.3));
            p.shade(0.08);
        });
        // Its inner edge clear of the neck (at -0.6 of the radius it lay 2 mm off it, where the two flicker).
        w.part(base, ribbon(kit, f, overShoulder(kit, f, -f.radius * 0.66, 0.8, Math.PI - 0.8, 0.008), 0.1));
        w.part(gold, [-1, 1].map((s) => ribbon(kit, f, overShoulder(kit, f, -f.radius * 0.66, 0.8, Math.PI - 0.8, 0.01), 0.012,
            s * 0.044)));
        const fabric = w.fabric(1, base, 0.5);
        return w.done({
            arms: w.sleeves('short', w.cloth(blouse)),
            legs: w.legwear('bare', null),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#c9a24a', 0.6, 0.35), collar: o.skinmaterial},
            shoegeometry: footwear(kit, {height: 0.5, sole: 1.3}),
            cloth: layered(kit, [
                hangingCloth(kit, fabric, {top: -0.3, length: 0.88, flare: 0.05, opening: 0, pleats: 12}),
                // The pallu's end down the back: further out than the skirt's flare, so it stays on top of it.
                hangingCloth(kit, fabric, {top: 0.8, hug: true, length: 0.9, flare: 0.11, arc: [Math.PI - 1.0, Math.PI - 0.05],
                    segments: 8, gap: 0.045, opening: 0, pleats: 0})]),
        });
    },
    // Kurta: a long tunic to the knee in the person's colour with side slits, an embroidered
    // placket and stand collar in gold and the accent colour; light trousers; embroidered flat shoes.
    kurta: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const gold = '#d9b45a';
        const trim = o.accent;
        w.paint((p) => {
            p.fill(base);
            p.rect(0.478, 0.98, 0.044, 0.7, mix(base, '#000000', 0.12));
            p.line([[0.478, 0.98], [0.478, 0.28], [0.522, 0.28], [0.522, 0.98]], gold, 3);
            for (let t = 0.9; t > 0.3; t -= 0.07) {
                p.star(0.47, t, 0.007, trim, 4);
                p.star(0.53, t, 0.007, trim, 4);
            }
            p.band(0.93, 0.99, gold);
            p.band(-1, -0.3, base);
            p.band(-0.97, -0.9, gold);
            for (let k = 0; k < 48; k++) {
                p.star((k + 0.5) / 48, -0.86, 0.008, trim, 4);
            }
            p.shade(0.1);
        });
        w.part(base, neckBand(kit, f, {top: 1.07, bottom: 0.95, ease: 0.01, off: 0.006, gap: 0.07, rows: 2,
            cols: 22}));
        const edge = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.011, 0.0035),
            0.0035, 4, 28, TAU - 0.3);
        edge.rotateX(Math.PI / 2);
        edge.rotateY(Math.PI / 2 - 0.15);
        edge.scale(1, 1, ringSquash(kit, edge, 0.9));
        edge.translate(0, f.half * 1.07, 0);
        w.part(gold, edge);
        w.add(w.metal(gold), buttons(kit, [0.84, 0.7, 0.56, 0.42].map((t) => [0, f.half * t]), 0.006));
        const fabric = w.fabric(1, base, 0.5);
        return w.done({
            arms: w.sleeves('long', w.cloth(base), w.cloth(gold)),
            legs: w.legwear('trousers', w.cloth('#f1ede2')),
            shoe: w.shoes('#8a5a2b', '#3a2414', 0.4),
            shoegeometry: footwear(kit, {height: 0.75, length: 1.06}),
            cloth: layered(kit, [
                hangingCloth(kit, fabric, {top: -0.3, length: 0.52, flare: 0.05, arc: [-1.3, 1.3], segments: 16, opening: 0,
                    pleats: 0}),
                hangingCloth(kit, fabric, {top: -0.3, length: 0.52, flare: 0.05, arc: [Math.PI - 1.3, Math.PI + 1.3], segments: 16,
                    opening: 0, pleats: 0})]),
        });
    },
    // Dashiki: a loose tunic in the person's colour with a bold embroidered yoke round the neck in
    // black, gold and red, a patterned hem; matching trousers and sandals.
    dashiki: (kit, o) => {
        const w = workshop(kit, o);
        const base = o.colour;
        const ink = '#1b1b1d';
        const gold = '#e0b23a';
        const red = '#c0392b';
        w.paint((p) => {
            p.fill(base);
            p.poly([[0.38, 0.98], [0.62, 0.98], [0.62, 0.62], [0.56, 0.5], [0.5, 0.22], [0.44, 0.5], [0.38, 0.62]], ink);
            p.poly([[0.405, 0.95], [0.595, 0.95], [0.595, 0.64], [0.548, 0.53], [0.5, 0.3], [0.452, 0.53], [0.405, 0.64]], gold);
            p.poly([[0.425, 0.92], [0.575, 0.92], [0.575, 0.66], [0.538, 0.56], [0.5, 0.38], [0.462, 0.56], [0.425, 0.66]], red);
            p.poly([[0.445, 0.9], [0.555, 0.9], [0.555, 0.68], [0.5, 0.5], [0.445, 0.68]], ink);
            for (let k = 0; k < 5; k++) {
                p.star(0.5, 0.82 - k * 0.07, 0.012, gold, 4);
            }
            p.poly([[0.47, 0.98], [0.53, 0.98], [0.5, 0.8]], o.skin);
            p.back((d) => p.poly([[d - 0.1, 0.98], [d + 0.1, 0.98], [d + 0.08, 0.78], [d, 0.7], [d - 0.08, 0.78]], ink));
            p.back((d) => p.poly([[d - 0.075, 0.95], [d + 0.075, 0.95], [d + 0.06, 0.8], [d, 0.75], [d - 0.06, 0.8]], gold));
            p.band(-1, -0.3, base);
            p.band(-0.97, -0.78, ink);
            for (let k = 0; k < 32; k++) {
                const u = k / 32;
                p.poly([[u, -0.95], [u + 1 / 64, -0.8], [u + 1 / 32, -0.95]], k % 2 ? gold : red);
            }
            p.shade(0.1);
        });
        const fabric = w.fabric(1, base, 0.5);
        return w.done({
            arms: w.sleeves('short', w.cloth(base)),
            legs: w.legwear('trousers', w.cloth(mix(base, '#000000', 0.05))),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#5a3a22', 0, 0.7), collar: w.metal('#5a3a22', 0, 0.7)},
            shoegeometry: footwear(kit, {height: 0.55, sole: 1.3}),
            cloth: layered(kit, [
                hangingCloth(kit, fabric, {top: -0.3, length: 0.24, flare: 0.05, arc: [-1.35, 1.35], segments: 16, opening: 0,
                    pleats: 0}),
                hangingCloth(kit, fabric, {top: -0.3, length: 0.24, flare: 0.05, arc: [Math.PI - 1.35, Math.PI + 1.35],
                    segments: 16, opening: 0, pleats: 0})]),
        });
    },
    // Qipao: a fitted dress below the knee in the person's colour with a flower print, a high stand
    // collar, a curved closure to the wearer's right with knotted frog buttons, piping in the accent
    // colour, cap sleeves and side slits. Anyone can wear it.
    qipao: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const trim = o.accent;
        const light = mix(base, '#ffffff', 0.5);
        const closure = [[0.5, 0.97], [0.47, 0.88], [0.42, 0.8], [0.37, 0.72], [0.355, 0.5]];
        w.paint((p) => {
            p.fill(base);
            const spots = [[0.1, 0.7], [0.3, 0.3], [0.6, 0.55], [0.8, 0.15], [0.45, -0.1], [0.95, 0.5], [0.2, -0.2],
                [0.7, -0.5], [0.35, -0.7], [0.05, -0.55], [0.9, -0.85], [0.55, -0.85]];
            spots.forEach(([u, t]) => {
                const sq = t < -0.3 ? 0.45 : 1;
                for (let k = 0; k < 5; k++) {
                    const a = k / 5 * TAU;
                    p.oval(u + Math.cos(a) * p.mu(0.018), t + Math.sin(a) * p.mt(0.018) * sq, 0.013, light, '', sq);
                }
                p.oval(u, t, 0.008, trim, '', sq);
            });
            p.line(closure, trim, 4);
            p.band(-0.97, -0.94, trim);
            p.shade(0.1);
        });
        w.part(base, neckBand(kit, f, {top: 1.1, bottom: 0.95, ease: 0.008, off: 0.005, gap: 0.05, rows: 2,
            cols: 22}));
        const pipe = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.009, 0.003), 0.003, 4, 28);
        pipe.rotateX(Math.PI / 2);
        pipe.scale(1, 1, ringSquash(kit, pipe, 0.9));
        pipe.translate(0, f.half * 1.1, 0);
        w.part(trim, [pipe, ...closure.slice(1).map(([u, t]) => {
            const g = new kit.THREE.TorusGeometry(0.008, 0.003, 4, 8);
            const p = around(kit, f.half, u * TAU, t, 0.004);
            g.rotateY(u * TAU);
            g.translate(p[0], p[1], p[2]);
            return g;
        })]);
        const fabric = w.fabric(1, base, 0.5);
        return w.done({
            arms: w.sleeves('short', w.cloth(base), w.cloth(trim)),
            legs: w.legwear('bare', null),
            shoe: w.shoes(mix(trim, '#000000', 0.3), '', 0.3),
            shoegeometry: footwear(kit, {height: 0.75, sole: 1.1}),
            cloth: layered(kit, [
                hangingCloth(kit, fabric, {top: -0.3, length: 0.6, flare: 0.025, arc: [-1.32, 1.32], segments: 16, opening: 0,
                    pleats: 0}),
                hangingCloth(kit, fabric, {top: -0.3, length: 0.6, flare: 0.025, arc: [Math.PI - 1.32, Math.PI + 1.32],
                    segments: 16, opening: 0, pleats: 0})]),
        });
    },
    // Greek teacher (about 520 BC): a long tunic (chiton) of undyed wool to the ankle, and a mantle (himation) of
    // thicker, darker wool over the left shoulder and under the right arm, its end thrown down the back; woven borders
    // in the person's colour, a line in the accent colour; sandals. Not a toga: it is a straight-edged cloth that
    // leaves the right shoulder free and hangs to mid-calf over the tunic.
    greekteacher: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const [wool, mantle] = [GREEK.wool, GREEK.mantlewool];
        const [border, accent] = [greekDye(o.colour), greekDye(o.accent)];
        const edge = mantleEdge(kit, f);
        w.paint((p) => {
            p.fill(wool);
            for (let k = 0; k < 44; k++) {
                p.line([[k / 44, 0.95], [(k + 0.3 * Math.sin(k * 2.1)) / 44, -0.3]], mix(wool, '#5b4a30', 0.16), 2);
            }
            p.band(0.945, 1, o.skin);
            p.band(0.885, 0.945, border);
            p.shade(0.08);
            p.columns(-1, edge, mantle);
            // Its folds run up with its edge to the shoulder.
            for (let k = 1; k < 12; k++) {
                const fold = (d) => Array.from({length: 49}, (_, i) => [i / 48,
                    edge(i / 48 * TAU) * (1 - k * 0.055) - k * 0.075 + d]);
                p.line(fold(0), mix(mantle, '#4a3a20', k % 3 ? 0.2 : 0.32), k % 3 ? 2 : 3);
                p.line(fold(0.018), mix(mantle, '#ffffff', 0.35), 2);
            }
            greekCloth(p, GREEK.mantle, {wool: mantle, border: border, line: accent, folds: 22, slant: 0.14});
            greekCloth(p, GREEK.tunic, {wool: wool, border: border, line: wool, folds: 44});
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.36, t1: edge, cols: 40, rows: 14,
            off: (t, phi) => 0.012 + 0.0035 * Math.sin((edge(phi) - t) * 16)}));
        const round = Array.from({length: 49}, (_, k) => {
            const phi = Math.PI * 1.5 + k / 48 * TAU;
            return around(kit, f.half, phi, edge(phi) - 0.02, 0.017);
        });
        w.part(border, strap(kit, f, round, 0.026));
        const over = w.fabric(1, mantle, 0.5, GREEK.mantle);
        const upper = w.cloth(wool);
        const cover = w.cloth(mantle);
        const tunic = hangingCloth(kit, w.fabric(1, wool, 0.5, GREEK.tunic), {top: -0.3, length: 0.84, flare: 0.05,
            over: 0.012, opening: 0, pleats: 13, gathered: true, segments: 40, hemband: GREEK.hem});
        return w.done({
            arms: Object.assign(w.sleeves('short', upper), {left: {shoulder: cover, upper: cover, elbow: cover}}),
            legs: w.legwear('bare', null),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#6b4526', 0, 0.75), collar: o.skinmaterial},
            shoegeometry: sandals(kit),
            cloth: layered(kit, [
                tunic,
                hangingCloth(kit, over, {top: -0.28, hug: true, length: 0.62, flare: 0.085, gap: 0.019, over: 0.034,
                    outside: tunic, opening: 0, pleats: 0, segments: 40, hemband: GREEK.hem,
                    hemline: (angle) => 1 + 0.1 * Math.sin(angle)}),
                // The end over the shoulder, down the back.
                hangingCloth(kit, over, {top: 0.8, hug: true, length: 0.7, flare: 0.12, gap: 0.022, over: 0.054, segments: 10,
                    opening: 0, arc: [Math.PI - 1.15, Math.PI - 0.15], pleats: 9, hemband: GREEK.hem})]),
        });
    },
    // Greek student, short: a tunic (chitoniskos) of undyed wool to the knee, bloused over a belt in the accent
    // colour, short sleeves, borders in the person's colour; sandals.
    greekstudent: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const wool = GREEK.wool;
        const [border, accent] = [greekDye(o.colour), greekDye(o.accent)];
        w.paint((p) => {
            p.fill(wool);
            for (let k = 0; k < 36; k++) {
                p.line([[k / 36, 0.92], [(k + 0.4 * Math.sin(k * 2.1)) / 36, -0.36]], mix(wool, '#5b4a30', 0.2), 2.5);
            }
            p.band(0.945, 1, o.skin);
            p.band(0.87, 0.945, border);
            p.shade(0.1);
            greekCloth(p, GREEK.tunic, {wool: wool, border: border, line: accent, folds: 36});
        });
        // Bloused over the belt.
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.29, t1: 0.02, cols: 36, rows: 6,
            off: (t, phi) => 0.002 + (0.02 + 0.004 * Math.cos(phi * 12)) *
                Math.sin(Math.PI * Math.pow(Math.max(0, 0.02 - t) / 0.31, 0.8))}));
        w.part(accent, waistBand(kit, f, -0.31, 0.03, 0.018));
        return w.done({
            arms: w.sleeves('short', w.cloth(wool)),
            legs: w.legwear('bare', null),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#6b4526', 0, 0.75), collar: o.skinmaterial},
            shoegeometry: sandals(kit),
            cloth: hangingCloth(kit, w.fabric(1, wool, 0.5, GREEK.tunic), {top: -0.31, length: 0.45, flare: 0.06, gap: 0.004,
                over: 0.012, opening: 0, pleats: 12, gathered: true, segments: 48, hemband: GREEK.hem}),
        });
    },
    // Greek student, long: a wool dress (peplos) to the ankle, its top folded down to the waist all round and pinned on
    // the shoulders, a belt with hanging cords, a key-pattern border on the fold and the hem and a band down the front
    // in the person's colour (after the painted Peplos Kore, about 530 BC); sandals.
    greekdress: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const wool = GREEK.wool;
        const [border, accent] = [greekDye(o.colour), greekDye(o.accent)];
        w.paint((p) => {
            p.fill(wool);
            p.band(0.945, 1, o.skin);
            p.band(0.9, 0.945, border);
            p.shade(0.1);
            for (let k = 0; k < 18; k++) {
                p.line([[k / 18, 0.88], [(k + 0.4 * Math.sin(k * 2.1)) / 18, 0.05]], mix(wool, '#5b4a30', 0.14), 2.5);
            }
            // The fold's border.
            p.band(-0.12, 0, border);
            p.band(0.025, 0.045, accent);
            const path = [];
            for (let k = 0; k < 24; k++) {
                path.push([k / 24, -0.09], [k / 24, -0.03], [(k + 0.5) / 24, -0.03], [(k + 0.5) / 24, -0.09]);
            }
            p.line([...path, [1, -0.09]], wool, 3);
            greekCloth(p, GREEK.tunic, {wool: wool, border: border, line: accent, key: true, folds: 14});
            const [low, high] = [GREEK.tunic.v0 * 2 - 1, GREEK.tunic.v1 * 2 - 1];
            p.rect(0.485, high, 0.03, high - low, border);
            p.line([[0.5, low], [0.5, high]], wool, 3);
            // The belt's ends hang down the front (painted: they go with the skirt over the lap).
            [[0.474, 0.22], [0.526, 0.27]].forEach(([u, drop]) => p.line([[u, high], [u, high - (high - low) * drop]],
                accent, 2.5));
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.12, t1: 0.86, cols: 40, rows: 10,
            off: (t, phi) => 0.002 + (0.024 + 0.004 * Math.cos(phi * 10)) * Math.pow(Math.max(0, 0.86 - t) / 0.98, 2.2)}));
        w.part(accent, waistBand(kit, f, -0.28, 0.028, 0.017));
        w.add(w.metal('#b08a3e', 0.7, 0.35), [-1, 1].map((s) => {
            const pin = new kit.THREE.SphereGeometry(0.012, 10, 6);
            pin.translate(...castOut(kit, [s * f.radius * 0.6, f.half * 0.55, 0], [0, 0.96, -0.28], 0.003));
            return pin;
        }));
        return w.done({
            arms: w.sleeves('short', w.cloth(wool)),
            legs: w.legwear('bare', null),
            shoe: {shoe: o.skinmaterial, sole: w.metal('#6b4526', 0, 0.75), collar: o.skinmaterial},
            shoegeometry: sandals(kit),
            cloth: hangingCloth(kit, w.fabric(1, wool, 0.5, GREEK.tunic), {top: -0.28, length: 0.86, flare: 0.06, gap: 0.004,
                over: 0.012, opening: 0, pleats: 0, hemband: GREEK.hem}),
        });
    },
    // Astronaut: a white spacesuit with a chest control box, a mission patch in the accent colour,
    // a life-support pack on the back, a helmet ring at the neck, grey joints, blue wrist rings and
    // chunky white boots.
    astronaut: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const white = '#eef0f2';
        const grey = '#b9bec4';
        w.paint((p) => {
            p.fill(white);
            p.line([[0.25, 0.8], [0.25, -1]], '#d5d9dd', 3, true);
            p.line([[0, 0.55], [1, 0.55]], '#d5d9dd', 3);
            p.oval(0.6, 0.48, 0.035, o.accent, '#ffffff');
            p.star(0.6, 0.48, 0.022, '#ffffff');
            p.rect(0.37, 0.52, 0.07, 0.07, '#2f5fa8');
            p.band(-0.38, -0.3, grey);
            p.shade(0.08);
        });
        w.part(grey, [stick(kit, new kit.THREE.BoxGeometry(0.17, 0.09, 0.05), 0, f.half * 0.18, 0.025),
            stick(kit, new kit.THREE.BoxGeometry(0.27, 0.44, 0.15), 0, f.half * 0.42, 0.075, true)]);
        w.part(white, stick(kit, new kit.THREE.BoxGeometry(0.25, 0.4, 0.02), 0, f.half * 0.42, 0.152, true));
        w.part('#c0392b', stick(kit, new kit.THREE.BoxGeometry(0.025, 0.018, 0.012), -0.04, f.half * 0.2, 0.052));
        w.part('#2f5fa8', stick(kit, new kit.THREE.BoxGeometry(0.025, 0.018, 0.012), 0, f.half * 0.2, 0.052));
        w.part('#e3b23c', stick(kit, new kit.THREE.BoxGeometry(0.025, 0.018, 0.012), 0.04, f.half * 0.2, 0.052));
        w.part('#3b6fb6', [-1, 1].map((s) => cord(kit, [castOut(kit, [s * 0.085, f.half * 0.16, 0], [0, 0, -1], 0.03),
            castOut(kit, [s * 0.13, f.half * 0.02, 0], [0, 0, -1], 0.03), castOut(kit, [s * 0.12, -f.half * 0.2, 0], [0, 0, -1],
                0.012)], 0.009, 10)));
        const ring = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.026, 0.016), 0.016, 8, 28);
        ring.rotateX(Math.PI / 2);
        ring.scale(1, 1, ringSquash(kit, ring, 0.92));
        ring.translate(0, f.half * 0.98, 0);
        const metal = w.metal('#aeb4bb', 0.8, 0.3);
        w.add(metal, ring);
        const suit = w.cloth(white, 0.7);
        const joint = w.cloth(grey, 0.7);
        return w.done({
            arms: {shoulder: suit, upper: suit, elbow: joint, fore: suit, cuff: w.metal('#3b6fb6', 0.7, 0.3)},
            legs: {legs: suit, hip: suit, thigh: suit, knee: joint, shin: suit, ankle: joint},
            shoe: {shoe: suit, sole: w.metal('#6d737a', 0.1, 0.7), collar: suit},
            shoegeometry: footwear(kit, {width: 1.28, height: 1.35, sole: 1.9, length: 1.1, collar: 0.085}),
        });
    },
    // Knight: mail with a sleeveless surcoat in the person's colour bearing a heraldic device in the
    // accent colour (no religious sign), a leather belt, a steel gorget and pauldrons, elbow and knee
    // plates, greaves and steel shoes.
    knight: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const mail = '#8e939a';
        const coat = o.colour;
        const charge = o.accent;
        const steel = w.metal('#c3c8cf', 0.85, 0.3);
        // The device on the tabard: heraldry with no religious meaning, chosen by the colour so the
        // colourways differ (red, orange, cyan, indigo: a chevron; blue, pink, grey, black: three
        // roundels; green, brown, white: a tower; yellow, teal, purple: a six-pointed star).
        const device = ['star', 'chevron', 'tower', 'roundels'][[1, 3, 5].reduce((sum, at) =>
            sum + parseInt(coat.slice(at, at + 2), 16), 0) % 4];
        /**
         * Paint the device on the tabard, centred round the body at u.
         *
         * @param {Object} p Painter.
         * @param {number} u Middle of the tabard.
         */
        const emblem = (p, u) => {
            if (device === 'chevron') {
                p.poly([[u - 0.11, 0.12], [u, 0.52], [u + 0.11, 0.12], [u + 0.11, 0.0], [u, 0.38], [u - 0.11, 0.0]], charge);
            } else if (device === 'tower') {
                p.rect(u - 0.045, 0.5, 0.09, 0.42, charge);
                [-0.055, -0.012, 0.031].forEach((d) => p.rect(u + d, 0.6, 0.024, 0.1, charge));
                p.rect(u - 0.016, 0.24, 0.032, 0.16, coat);
                p.oval(u, 0.24, 0.013, coat);
                p.rect(u - 0.008, 0.44, 0.016, 0.06, coat);
            } else if (device === 'roundels') {
                [[-0.05, 0.5], [0.05, 0.5], [0, 0.26]].forEach(([d, t]) => p.oval(u + d, t, 0.034, charge,
                    mix(charge, '#000000', 0.3)));
            } else {
                p.star(u, 0.38, 0.075, charge, 6, 0.5);
            }
        };
        w.paint((p) => {
            p.fill(mail);
            for (let y = 0; y < TEX.height; y += 5) {
                for (let x = (y / 5) % 2 ? 2.5 : 0; x < TEX.width; x += 5) {
                    p.ctx.strokeStyle = 'rgba(40,44,50,0.55)';
                    p.ctx.lineWidth = 1;
                    p.ctx.beginPath();
                    p.ctx.arc(x, y, 2.2, 0, Math.PI * 2);
                    p.ctx.stroke();
                }
            }
            p.back((d) => {
                p.rect(d - 0.12, 0.84, 0.24, 1.84, coat);
                emblem(p, d);
            });
            p.rect(0.38, 0.84, 0.24, 1.84, coat);
            emblem(p, 0.5);
            p.shade(0.1);
        });
        w.raised(layer(kit, f.half, {from: Math.PI - 0.74, to: Math.PI + 0.74, t0: -0.32, t1: 0.84, off: 0.012, cols: 12,
            rows: 10}));
        w.raised(layer(kit, f.half, {from: -0.74, to: 0.74, t0: -0.32, t1: 0.84, off: 0.012, cols: 12, rows: 10}));
        w.part('#5a3a22', waistBand(kit, f, -0.3, 0.035, 0.018));
        w.add(steel, [neckBand(kit, f, {top: 1.04, bottom: 0.86, ease: 0.018, off: 0.02, rows: 2, cols: 24}),
            ...[-1, 1].map((s) => {
                // Shoulder plates: a cap over the shoulder's joint (avatarbody SHOULDER), tipped out along the slope.
                const g = new kit.THREE.SphereGeometry(0.063 * f.thick, 16, 8, 0, TAU, 0, 1.45);
                g.scale(1, 0.8, 1.05);
                g.rotateZ(-s * 0.7);
                g.translate(s * f.radius * 0.86, f.half * 0.8 - 0.006, 0);
                return g;
            }),
            stick(kit, new kit.THREE.BoxGeometry(0.045, 0.03, 0.008), 0, -f.half * 0.3, 0.022)]);
        const mailm = w.cloth(mail, 0.55);
        const surcoat = w.cloth(coat);
        return w.done({
            arms: {shoulder: mailm, upper: mailm, elbow: steel, fore: mailm, cuff: steel},
            legs: {legs: mailm, hip: mailm, thigh: mailm, knee: steel, shin: steel, ankle: steel},
            shoe: {shoe: steel, sole: w.metal('#5d6168', 0.6, 0.5), collar: steel},
            shoegeometry: footwear(kit, {width: 1.08, height: 1.1, sole: 1.2, length: 1.08}),
            cloth: layered(kit, [
                hangingCloth(kit, surcoat, {top: -0.32, length: 0.42, flare: 0.03, arc: [-0.78, 0.78], segments: 10, gap: 0.01,
                    opening: 0, pleats: 0}),
                hangingCloth(kit, surcoat, {top: -0.32, length: 0.42, flare: 0.03, arc: [Math.PI - 0.78, Math.PI + 0.78],
                    segments: 10, gap: 0.01, opening: 0, pleats: 0})]),
        });
    },
    // Wizard: a long robe to the ankle in a deep shade of the person's colour with gold stars and
    // moons, trim in the accent colour down the front and at the cuffs and hem, a high collar and a
    // gold rope belt.
    wizard: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = mix(o.colour, '#1d1530', 0.4);
        const gold = '#e3c25a';
        const trim = o.accent;
        w.paint((p) => {
            p.fill(base);
            let seed = 7;
            /**
             * A repeatable pseudo-random number (the same pattern every time).
             *
             * @returns {number} 0..1
             */
            const next = () => {
                seed = (seed * 9301 + 49297) % 233280;
                return seed / 233280;
            };
            for (let k = 0; k < 70; k++) {
                const u = next();
                const t = next() * 1.95 - 0.97;
                const sq = t < -0.3 ? 0.45 : 1;
                if (k % 4 === 0) {
                    p.oval(u, t, 0.016, gold, '', sq);
                    p.oval(u + p.mu(0.008), t + p.mt(0.004) * sq, 0.014, base, '', sq);
                } else {
                    p.star(u, t, 0.012 + 0.008 * next(), gold);
                }
            }
            p.rect(0.485, 0.97, 0.03, 1.97, trim);
            p.band(-0.97, -0.9, trim);
            p.shade(0.12);
        });
        w.part(trim, neckBand(kit, f, {top: 1.12, bottom: 0.88, ease: 0.024, off: 0.02, gap: 0.75, bulge: 0.012,
            rows: 3, cols: 22}));
        w.part(gold, [waistBand(kit, f, -0.3, 0.016, 0.016), ...[-0.03, 0.0].map((x, k) => {
            const points = [];
            for (let s = 0; s <= 6; s++) {
                const d = 0.26 * s / 6 + k * 0.03;
                points.push(castOut(kit, [x - 0.05, -f.half * 0.3 - d, 0], [0, 0, -1], 0.02 + d * 0.16));
            }
            return cord(kit, points, 0.005, 8);
        })]);
        return w.done({
            arms: w.sleeves('long', w.cloth(base), w.cloth(trim)),
            legs: w.legwear('trousers', w.cloth(mix(base, '#000000', 0.3))),
            shoe: w.shoes('#2a1f16', '', 0.5),
            shoegeometry: footwear(kit, {length: 1.14, height: 0.9}),
            cloth: hangingCloth(kit, w.fabric(1, base, 0.5), {top: -0.3, length: 0.86, flare: 0.09, opening: 0.03, pleats: 10}),
        });
    },
    // Office wear: a shirt in a pale tint of the person's colour with a pen in the pocket, tucked
    // into grey trousers with a brown belt; loafers.
    office: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const shirt = mix(o.colour, '#ffffff', 0.72);
        const grey = '#4a4d53';
        w.paint((p) => {
            p.fill(shirt);
            p.line([[0.25, 0.75], [0.25, -0.3]], mix(shirt, '#000000', 0.08), 6, true);
            p.rect(0.493, 0.9, 0.014, 1.22, mix(shirt, '#000000', 0.04));
            [0.78, 0.5, 0.22, -0.06].forEach((t) => p.oval(0.5, t, 0.005, '#f8f8f8', mix(shirt, '#000000', 0.3)));
            p.rect(0.555, 0.5, 0.055, 0.12, mix(shirt, '#000000', 0.05), mix(shirt, '#000000', 0.2));
            p.line([[0.57, 0.53], [0.57, 0.42]], '#1c2a4a', 3);
            p.band(-1, -0.3, grey);
            p.shade(0.1);
        });
        w.part(shirt, collarParts(kit, f, 0.045, 0.2));
        w.part('#4a2c18', waistBand(kit, f, -0.33, 0.03, 0.006));
        w.add(w.metal('#c0c4c8'), stick(kit, new kit.THREE.BoxGeometry(0.036, 0.028, 0.006), 0, -f.half * 0.33, 0.008));
        return w.done({
            arms: w.sleeves('long', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(grey)),
            shoe: w.shoes('#5a2e18', '#2a1a10', 0.3),
        });
    },
    // Suit: a two-piece suit in a dark shade of the person's colour, lapels, a jacket to the hip,
    // a white shirt, a tie and pocket square in the accent colour; black shoes.
    suit: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const cloth2 = mix(o.colour, '#1d1f24', 0.78);
        w.paint((p) => {
            p.fill(cloth2);
            p.poly([[0.53, 1], [0.47, 1], [0.452, 0.9], [0.49, 0.06], [0.51, 0.06], [0.548, 0.9]], '#f6f6f4');
            p.line([[0.5, 0.06], [0.5, -0.32]], mix(cloth2, '#000000', 0.5), 2);
            p.line([[0.43, 0.7], [0.44, 0.2], [0.43, -0.32]], mix(cloth2, '#000000', 0.3), 2, true);
            p.line([[0.4, -0.16], [0.46, -0.16]], mix(cloth2, '#000000', 0.5), 3, true);
            p.line([[0.555, 0.42], [0.6, 0.43]], mix(cloth2, '#000000', 0.5), 3);
            p.band(-1, -0.31, cloth2);
            p.shade(0.1);
        });
        w.part(mix(cloth2, '#ffffff', 0.06), lapelPair(kit, f, 0.06, 0.54));
        w.part('#f6f6f4', collarParts(kit, f, 0.034));
        w.part(o.accent, [...ownTie(o, () => tieShape(kit, f, 0.06)),
            pressed(kit, [[-0.018, 0], [0.018, 0], [0.008, 0.02], [0, 0.012],
            [-0.01, 0.022]].map(([x, y]) => [x - f.radius * 0.47, y + f.half * 0.43]), 0.004, 0.004)]);
        w.add(w.metal(mix(cloth2, '#000000', 0.4), 0.1, 0.35), buttons(kit, [[0.004, -f.half * 0.02],
            [0.004, -f.half * 0.2]], 0.0085));
        const sleeve = w.cloth(cloth2);
        return w.done({
            arms: w.sleeves('long', sleeve),
            legs: w.legwear('trousers', sleeve),
            shoe: w.shoes('#0f0f11', '', 0.2),
            cloth: hangingCloth(kit, sleeve, {top: -0.32, length: 0.16, flare: 0.02, opening: 0.22, pleats: 0}),
        });
    },
    // Tailcoat (white tie: concerts, conductors, balls): a black coat cut away at the waist with
    // satin lapels and tails to the knee behind, a white waistcoat, shirt and bow tie.
    tailcoat: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const black = '#16161a';
        const white = '#f6f6f3';
        w.paint((p) => {
            p.fill(black);
            p.poly([[0.53, 1], [0.47, 1], [0.445, 0.9], [0.462, -0.36], [0.538, -0.36], [0.555, 0.9]], white);
            p.poly([[0.462, 0.2], [0.538, 0.2], [0.55, -0.36], [0.45, -0.36]], '#ececea');
            [0.1, -0.05, -0.2].forEach((t) => p.oval(0.507, t, 0.006, '#d8d8d4', '#9a9a96'));
            p.band(-1, -0.36, black);
            p.shade(0.08);
        });
        w.part('#2a2a30', lapelPair(kit, f, 0.12, 0.5, 0));
        w.part(white, [...collarParts(kit, f, 0.03, 0.1, 1.06), ...ownTie(o, () => bowTie(kit, f, 0.04))]);
        const coat = w.cloth(black);
        return w.done({
            arms: w.sleeves('long', coat, w.cloth(white)),
            legs: w.legwear('trousers', coat),
            shoe: w.shoes('#08080a', '', 0.12),
            cloth: hangingCloth(kit, coat, {top: -0.3, length: 0.56, flare: 0.02, arc: [Math.PI - 1.2, Math.PI + 1.2],
                segments: 16, gap: 0.004, opening: 0, pleats: 0}),
        });
    },
    // Summer: a T-shirt in the person's colour with a stripe in the accent colour, khaki shorts,
    // white ankle socks and trainers.
    summer: (kit, o) => {
        const w = workshop(kit, o);
        const tee = o.colour;
        const khaki = '#b9a27a';
        w.paint((p) => {
            p.fill(tee);
            p.band(0.93, 0.99, mix(tee, '#000000', 0.2));
            p.band(0.28, 0.4, o.accent);
            p.band(0.22, 0.25, o.accent);
            p.band(-1, -0.3, khaki);
            p.line([[0.5, -0.36], [0.5, -0.6]], mix(khaki, '#000000', 0.3), 2);
            p.shade(0.12);
        });
        const top = w.cloth(tee);
        return w.done({
            arms: w.sleeves('short', top),
            legs: w.legwear('shorts', w.cloth(khaki), w.cloth('#f4f4f2')),
            shoe: w.shoes('#f2f2f0', mix(o.accent, '#ffffff', 0.2), 0.55),
            cloth: hangingCloth(kit, top, {top: -0.28, length: 0.07, flare: 0.012, opening: 0, pleats: 0}),
        });
    },
    // Hoodie: a hooded top in the person's colour with the hood down, a front pocket, drawstrings
    // and ribbed cuffs and hem; grey joggers and trainers.
    hoodie: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const top = o.colour;
        const rib = mix(top, '#000000', 0.15);
        const grey = '#7c8087';
        w.paint((p) => {
            p.fill(top);
            p.rect(0.43, 0.06, 0.14, 0.32, mix(top, '#000000', 0.1));
            p.line([[0.43, 0.06], [0.45, -0.26]], mix(top, '#000000', 0.3), 2);
            p.line([[0.57, 0.06], [0.55, -0.26]], mix(top, '#000000', 0.3), 2);
            p.band(-1, -0.33, grey);
            p.shade(0.14);
        });
        // The hood lying on the back: a pillow on the upper back and a roll round the neck.
        // Its top under the roll, clear of the neck (at 0.98 it came within 2 mm of it).
        w.part(mix(top, '#000000', 0.08), layer(kit, f.half, {from: -0.95, to: 0.95, t0: 0.3, t1: 0.95, cols: 14, rows: 10,
            off: (t, phi) => 0.006 + 0.05 * Math.pow(Math.sin(Math.PI * (t - 0.3) / 0.65), 0.7) *
                Math.cos(phi / 0.95 * Math.PI / 2)}));
        w.part(rib, neckBand(kit, f, {top: 1.03, bottom: 0.84, ease: 0.018, off: 0.026, gap: 0.32,
            bulge: 0.02, rows: 4, cols: 24}));
        w.part(mix(top, '#000000', 0.06), layer(kit, f.half, {from: Math.PI - 0.42, to: Math.PI + 0.42, t0: -0.26, t1: 0.06,
            off: 0.008, cols: 8, rows: 3}));
        w.part('#f2f2f0', [-1, 1].map((s) => cord(kit, [castOut(kit, [s * 0.03, f.half * 0.9, 0], [0, 0, -1], 0.012),
            castOut(kit, [s * 0.032, f.half * 0.72, 0], [0, 0, -1], 0.01), castOut(kit, [s * 0.03, f.half * 0.55, 0], [0, 0, -1],
                0.008)], 0.004, 8)));
        return w.done({
            arms: w.sleeves('long', w.cloth(top), w.cloth(rib)),
            legs: w.legwear('trousers', w.cloth(grey)),
            shoe: w.shoes('#2a2c30', '#f2f2f0', 0.6),
            cloth: hangingCloth(kit, w.cloth(rib), {top: -0.3, length: 0.08, flare: 0.006, opening: 0, pleats: 36}),
        });
    },
    // Cardigan: a knitted button cardigan in the person's colour, open at the neck, over a white
    // T-shirt; jeans and ankle boots.
    cardigan: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const knit = o.colour;
        const denim = '#3f5d86';
        const edge = edgeTop({v: 0.12, width: 0.5, shoulder: 0.86, arm: 0.86, back: 0.9});
        w.paint((p) => {
            p.fill('#f4f3ef');
            p.columns(-0.42, (phi) => edge(phi) - 0.012, knit);
            p.ribs(-0.42, 1, mix(knit, '#000000', 0.45), 5);
            p.columns(-0.42, (phi) => (Math.abs(phi - Math.PI) < 0.07 ? edge(phi) : -1), '#f4f3ef');
            p.band(-1, -0.42, denim);
            p.shade(0.12);
        });
        w.raised(layer(kit, f.half, {from: Math.PI + 0.06, to: Math.PI * 3 - 0.06, t0: -0.42, t1: edge, off: 0.011, cols: 46,
            rows: 10}));
        w.part(mix(knit, '#000000', 0.15), [-1, 1].map((s) => ribbon(kit, f, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
            const t = -0.42 + (edge(Math.PI + s * 0.09) - 0.02 + 0.42) * k / 8;
            return around(kit, f.half, Math.PI + s * 0.075, t, 0.013);
        }), 0.016)));
        w.add(w.metal('#e8e2d0', 0.05, 0.4), buttons(kit, [0.0, -0.12, -0.24, -0.36].map((t) => [-0.018, f.half * t]), 0.008)
            .map((g) => g.translate(0, 0, -0.012)));
        const sleeve = w.cloth(knit, 0.95);
        return w.done({
            arms: w.sleeves('long', sleeve, w.cloth(mix(knit, '#000000', 0.15))),
            legs: w.legwear('trousers', w.cloth(denim)),
            shoe: w.shoes('#3b2414', '#1c120a', 0.45),
            shoegeometry: footwear(kit, {width: 1.05, height: 1.08, sole: 1.3, collar: 0.065}),
        });
    },
    // Winter coat: a wool coat to the knee in a dark shade of the person's colour, double-breasted
    // with wide lapels, a striped knitted scarf in the accent colour; dark trousers and boots.
    wintercoat: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const wool = mix(o.colour, '#26221f', 0.55);
        const scarf = o.accent;
        const stripe = mix(o.accent, '#ffffff', 0.75);
        w.paint((p) => {
            p.fill(wool);
            p.line([[0.44, 0.6], [0.43, -1]], mix(wool, '#000000', 0.35), 2);
            p.line([[0.4, -0.5], [0.45, -0.46]], mix(wool, '#000000', 0.4), 3);
            p.line([[0.6, -0.5], [0.55, -0.46]], mix(wool, '#000000', 0.4), 3);
            p.shade(0.12);
        });
        w.part(mix(wool, '#000000', 0.1), lapelPair(kit, f, 0.45, 0.62, 0.016));
        const roll = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.024, 0.026), 0.026, 8, 24);
        roll.rotateX(Math.PI / 2);
        roll.scale(1, 1, ringSquash(kit, roll, 0.88));
        roll.translate(0, f.half * 0.93, 0);
        w.part(scarf, roll);
        // Two ends hanging down the front, striped.
        [-0.032, 0.03].forEach((x, k) => {
            for (let s = 0; s < 6; s++) {
                const top = 0.86 - s * 0.13 - k * 0.08;
                const g = pressed(kit, [[x - 0.025, f.half * top], [x + 0.025, f.half * top], [x + 0.025, f.half * (top - 0.13)],
                    [x - 0.025, f.half * (top - 0.13)]], 0.008, 0.022 + k * 0.01);
                w.part(s % 2 ? stripe : scarf, g);
            }
        });
        const rows = [0.3, 0.08, -0.14].map((t) => t * f.half);
        w.add(w.metal(mix(wool, '#000000', 0.55), 0.1, 0.35), buttons(kit, rows.flatMap((y) => [[-f.radius * 0.34, y],
            [f.radius * 0.3, y]]), 0.011));
        const coat = w.cloth(wool, 0.9);
        return w.done({
            arms: w.sleeves('long', coat),
            legs: w.legwear('trousers', w.cloth('#2a2b2f')),
            shoe: w.shoes('#2a1a10', '#141414', 0.45),
            shoegeometry: footwear(kit, {width: 1.08, height: 1.1, sole: 1.4, collar: 0.07}),
            cloth: hangingCloth(kit, coat, {top: -0.32, length: 0.5, flare: 0.07, opening: 0.07, pleats: 0}),
        });
    },
    // Dress: a dress to the knee in the person's colour with a dotted print, short sleeves, a
    // round neck and a belt in the accent colour; flat shoes. Anyone can wear it.
    dress: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const dot = mix(base, '#ffffff', 0.7);
        w.paint((p) => {
            p.fill(base);
            for (let row = 0; row < 26; row++) {
                for (let col = 0; col < 16; col++) {
                    // On the hips band (the skirt's fabric) the dots are squashed: the skirt stretches it.
                    const t = 1 - row * 0.08;
                    p.oval((col + (row % 2) / 2) / 16, t, 0.008, dot, '', t < -0.3 ? 0.45 : 1);
                }
            }
            p.columns(scoop(0.42, 0.9, 0.12), 1,
                o.skin);
            p.shade(0.1);
        });
        w.part(mix(base, '#000000', 0.15), neckBand(kit, f, {top: 0.96, bottom: 0.9, ease: 0.022, off: 0.004,
            gap: 0.45, rows: 1, cols: 18}));
        w.part(o.accent, waistBand(kit, f, -0.28, 0.03, 0.008));
        w.add(w.metal('#d4b060'), stick(kit, new kit.THREE.BoxGeometry(0.03, 0.03, 0.006), 0, -f.half * 0.28, 0.01));
        return w.done({
            arms: w.sleeves('short', w.cloth(base)),
            legs: w.legwear('bare', null),
            shoe: w.shoes('#2a2a2e', '', 0.3),
            shoegeometry: footwear(kit, {height: 0.75, sole: 0.8}),
            cloth: hangingCloth(kit, w.fabric(1, base), {top: -0.3, length: 0.5, flare: 0.08, opening: 0, pleats: 0}),
        });
    },
    // Skirt: a pleated skirt to mid-calf in the person's colour with a white blouse tucked in and
    // ankle boots. Anyone can wear it.
    skirt: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const blouse = '#f5f3ee';
        const base = o.colour;
        w.paint((p) => {
            p.fill(blouse);
            p.line([[0.5, 0.9], [0.5, -0.3]], '#dcd9d2', 2);
            [0.7, 0.45, 0.2, -0.05].forEach((t) => p.oval(0.5, t, 0.005, '#ffffff', '#c9c5bd'));
            p.band(-1, -0.3, base);
            for (let k = 0; k < 24; k++) {
                p.line([[k / 24, -1], [k / 24, -0.32]], mix(base, '#000000', 0.25), 2);
            }
            p.band(-0.36, -0.3, mix(base, '#000000', 0.12));
            p.shade(0.1);
        });
        w.part(blouse, collarParts(kit, f, 0.04, 0.24));
        return w.done({
            arms: w.sleeves('long', w.cloth(blouse)),
            legs: w.legwear('bare', null),
            shoe: w.shoes('#1d1d20', '', 0.35),
            shoegeometry: footwear(kit, {width: 1.02, height: 1.05, sole: 1.2, collar: 0.08}),
            cloth: hangingCloth(kit, w.fabric(1, base), {top: -0.32, length: 0.62, flare: 0.09, opening: 0, pleats: 24}),
        });
    },
    // Athlete: a running vest in the person's colour with a race number, black shorts with a stripe
    // in the accent colour, white socks and trainers in the accent colour.
    athlete: (kit, o) => {
        const w = workshop(kit, o);
        const vest = o.colour;
        w.paint((p) => {
            p.fill(vest);
            // Arm holes and a scoop neck: skin.
            p.columns((phi) => {
                const d = Math.abs(phi - Math.PI);
                const side = Math.max(0, 1 - Math.abs(d - Math.PI / 2) / 0.75);
                return 0.95 - 0.38 * Math.sqrt(side);
            }, 1, o.skin);
            p.columns(scoop(0.45, 0.82, 0.1), 1,
                o.skin);
            p.columns((phi) => (Math.abs(phi - Math.PI) > 2.5 ? 0.88 : 2), 1, o.skin);
            p.rect(0.43, 0.42, 0.14, 0.4, '#ffffff');
            p.text(0.5, 0.24, '27', 46, '#1b1b1d');
            [[0.44, 0.39], [0.56, 0.39], [0.44, 0.05], [0.56, 0.05]].forEach(([u, t]) => p.oval(u, t, 0.004, '#9a9a9a'));
            p.band(-1, -0.3, '#1b1b1d');
            p.shade(0.1);
        });
        const shorts = w.fabric(0.5, '#1b1b1d');
        return w.done({
            arms: w.sleeves('none', null),
            legs: w.legwear('shorts', shorts, w.cloth('#f4f4f2')),
            shoe: w.shoes(mix(o.accent, '#000000', 0.05), '#f4f4f2', 0.5),
        });
    },
    // Tracksuit: a zipped track top in the person's colour with a yoke in the accent colour and a
    // stand collar, matching trousers, ribbed cuffs and trainers.
    tracksuit: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const yoke = o.accent;
        w.paint((p) => {
            p.fill(base);
            p.columns((phi) => 0.55 + 0.08 * Math.cos(phi - Math.PI), 1, yoke);
            p.columns((phi) => 0.5 + 0.08 * Math.cos(phi - Math.PI), (phi) => 0.55 + 0.08 * Math.cos(phi - Math.PI), '#f4f4f2');
            p.zip(0.5, -0.32, 0.98, '#e8e8e8');
            p.line([[0.4, -0.12], [0.44, -0.28]], mix(base, '#000000', 0.35), 2);
            p.line([[0.6, -0.12], [0.56, -0.28]], mix(base, '#000000', 0.35), 2);
            p.band(-0.34, -0.28, mix(base, '#000000', 0.2));
            p.band(-1, -0.34, mix(base, '#1b1b1d', 0.25));
            p.shade(0.12);
        });
        w.part(yoke, neckBand(kit, f, {top: 1.08, bottom: 0.94, ease: 0.01, off: 0.006, gap: 0.08, rows: 2,
            cols: 22}));
        const legs = w.cloth(mix(base, '#1b1b1d', 0.25));
        return w.done({
            arms: w.sleeves('long', w.cloth(base), w.cloth(mix(base, '#000000', 0.2))),
            legs: Object.assign(w.legwear('trousers', legs), {hem: w.cloth(mix(base, '#000000', 0.3))}),
            shoe: w.shoes('#f2f2f0', mix(yoke, '#000000', 0.1), 0.55),
        });
    },
    // Postal worker: a light blue shirt with short sleeves, chest pockets and a post horn badge, a
    // leather bag across the body, navy trousers.
    postal: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const shirt = '#9cc3e4';
        const navy = '#24324f';
        const leather = '#6a4527';
        w.paint((p) => {
            p.fill(shirt);
            p.line([[0.5, 0.9], [0.5, -0.3]], mix(shirt, '#000000', 0.25), 2);
            [0.6, 0.35, 0.1, -0.15].forEach((t) => p.oval(0.507, t, 0.006, '#f2f2f2'));
            p.rect(0.4, 0.5, 0.06, 0.16, mix(shirt, '#000000', 0.06), mix(shirt, '#000000', 0.25));
            p.rect(0.54, 0.5, 0.06, 0.16, mix(shirt, '#000000', 0.06), mix(shirt, '#000000', 0.25));
            p.oval(0.57, 0.62, 0.022, '#f2c230', '#a07a10');
            p.line([[0.555, 0.62], [0.575, 0.6], [0.585, 0.63]], '#20283a', 3);
            p.oval(0.588, 0.63, 0.006, '#20283a');
            p.band(-1, -0.3, navy);
            p.shade(0.1);
        });
        w.part(shirt, collarParts(kit, f, 0.042));
        const bagstrap = strap(kit, f, sashPoints(kit, f, f.radius * 0.5, [Math.PI + 1.05, -0.36], [-0.55, -0.3], 0.01), 0.04);
        const bag = stick(kit, new kit.THREE.BoxGeometry(0.17, 0.15, 0.06), -f.radius * 0.5, -f.half * 0.48, 0.03, true);
        const flap = stick(kit, new kit.THREE.BoxGeometry(0.175, 0.08, 0.008), -f.radius * 0.5, -f.half * 0.33, 0.062, true);
        w.part(leather, [bagstrap, bag]);
        w.part(mix(leather, '#000000', 0.25), flap);
        w.add(w.metal('#c9a24a'), stick(kit, new kit.THREE.BoxGeometry(0.02, 0.014, 0.006), -f.radius * 0.5, -f.half * 0.42, 0.066,
            true));
        return w.done({
            arms: w.sleeves('short', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(navy)),
            shoe: w.shoes('#161618', '', 0.35),
        });
    },
    // Shop assistant: a polo shirt in the person's colour under a sleeveless store vest in the
    // accent colour, a name badge and a lanyard; chinos and trainers.
    shop: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const vest = mix(o.accent, '#000000', 0.08);
        const chino = '#a8936c';
        const edge = edgeTop({v: 0.3, width: 0.55, shoulder: 0.84, arm: 0.42, back: 0.88});
        w.paint((p) => {
            p.fill(o.colour);
            p.columns(-0.4, (phi) => (Math.abs(phi - Math.PI) < 0.16 ? -0.4 : edge(phi) - 0.015), vest);
            p.line([[0.5, 0.96], [0.5, 0.7]], mix(o.colour, '#000000', 0.3), 2);
            p.rect(0.4, 0.0, 0.07, 0.15, mix(vest, '#000000', 0.08), mix(vest, '#000000', 0.3));
            p.rect(0.53, 0.0, 0.07, 0.15, mix(vest, '#000000', 0.08), mix(vest, '#000000', 0.3));
            p.band(-1, -0.4, chino);
            p.shade(0.1);
        });
        w.raised(layer(kit, f.half, {from: Math.PI + 0.12, to: Math.PI * 3 - 0.12, t0: -0.38, t1: edge, off: 0.011, cols: 44,
            rows: 10}));
        w.part(o.colour, collarParts(kit, f, 0.036, 0.16));
        w.part('#ffffff', stick(kit, new kit.THREE.BoxGeometry(0.056, 0.022, 0.004), -f.radius * 0.5, f.half * 0.42, 0.016));
        w.part(mix(o.colour, '#ffffff', 0.4), stick(kit, new kit.THREE.BoxGeometry(0.046, 0.006, 0.004), -f.radius * 0.5,
            f.half * 0.43, 0.019));
        return w.done({
            arms: w.sleeves('short', w.cloth(o.colour)),
            legs: w.legwear('trousers', w.cloth(chino)),
            shoe: w.shoes('#f2f0ec', '#c8c3ba', 0.6),
        });
    },
    // Market trader: a quilted body warmer in the person's colour, zipped, over a checked shirt
    // with rolled sleeves, a money pouch on a belt, jeans and brown boots.
    market: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const gilet = o.colour;
        const check = '#a5302b';
        const denim = '#41597c';
        const edge = edgeTop({v: 0.86, width: 0.4, shoulder: 0.86, arm: 0.46, back: 0.9});
        w.paint((p) => {
            p.fill(check);
            p.check(-0.3, 1, 16, '#2a2224', 0.55);
            p.columns(-0.42, (phi) => edge(phi) - 0.01, gilet);
            p.stripes(-0.42, 0.86, 0.16, 0.012, mix(gilet, '#000000', 0.28));
            p.zip(0.5, -0.42, 0.86, '#b8bcc2');
            p.band(-1, -0.42, denim);
            p.shade(0.12);
        });
        /**
         * How far the quilted layer stands off the body: puffed between the stitched lines.
         *
         * @param {number} t Height.
         * @returns {number} Metres.
         */
        const quilt = (t) => 0.014 + 0.007 * Math.abs(Math.sin((t - 0.86) / 0.16 * Math.PI));
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.4, t1: edge, off: quilt, cols: 44, rows: 20}));
        w.part(gilet, neckBand(kit, f, {top: 1.05, bottom: 0.9, ease: 0.016, off: 0.02, edge: 0.02, gap: 0.05, rows: 2,
            cols: 22}));
        w.part(check, collarParts(kit, f, 0.03, 0.2, 1.0).slice(1));
        w.part('#2a2a2c', [waistBand(kit, f, -0.33, 0.02, 0.022),
            stick(kit, new kit.THREE.BoxGeometry(0.13, 0.07, 0.04), 0, -f.half * 0.42, 0.03)]);
        w.add(w.metal('#b8bcc2'), stick(kit, new kit.THREE.BoxGeometry(0.1, 0.004, 0.004), 0, -f.half * 0.33, 0.052));
        return w.done({
            arms: w.sleeves('rolled', w.cloth(check)),
            legs: w.legwear('trousers', w.cloth(denim)),
            shoe: w.shoes('#5b3a22', '#2a1d14', 0.55),
            shoegeometry: footwear(kit, {width: 1.08, height: 1.1, sole: 1.3, collar: 0.06}),
        });
    },
    // Museum guide: a blazer in a dark shade of the person's colour with an information badge, a wide
    // lanyard in the accent colour with a large card, a tablet in a holder on the belt; grey trousers.
    guide: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const blazer = mix(o.colour, '#1d1f24', 0.55);
        const grey = '#3f4652';
        w.paint((p) => {
            p.fill(blazer);
            p.poly([[0.53, 1], [0.47, 1], [0.452, 0.9], [0.49, 0.12], [0.51, 0.12], [0.548, 0.9]], '#f3f3f0');
            p.line([[0.5, 0.12], [0.5, -0.32]], mix(blazer, '#000000', 0.45), 2);
            p.line([[0.4, -0.15], [0.46, -0.15]], mix(blazer, '#000000', 0.45), 3, true);
            // The information badge on the left of the chest: a blue disc with a white "i".
            p.oval(0.6, 0.3, 0.036, '#1f5fa8', '#ffffff');
            p.text(0.6, 0.3, 'i', 34, '#ffffff');
            p.band(-1, -0.31, grey);
            p.shade(0.1);
        });
        w.part(mix(blazer, '#ffffff', 0.08), lapelPair(kit, f, 0.12, 0.52));
        w.part('#f3f3f0', collarParts(kit, f, 0.034));
        // A wide lanyard in the accent colour with a large card, its top band in the accent colour.
        const tag = lanyard(kit, f, 0.24, 0.012, 0.02, 1.4);
        w.part(o.accent, [...tag.strands, stick(kit, new kit.THREE.BoxGeometry(0.068, 0.022, 0.004), 0,
            f.half * 0.24 - 0.016, 0.019)]);
        w.part('#ffffff', tag.card);
        w.part('#2a1a10', waistBand(kit, f, -0.36, 0.03, 0.008));
        // A tablet in a holder on the belt, in the jacket's opening.
        w.add(w.metal('#2a2c31', 0.3, 0.4), stick(kit, new kit.THREE.BoxGeometry(0.1, 0.13, 0.014), f.radius * 0.3,
            -f.half * 0.42, 0.016));
        w.part('#6f9fe0', stick(kit, new kit.THREE.BoxGeometry(0.084, 0.11, 0.002), f.radius * 0.3, -f.half * 0.42, 0.024));
        const sleeve = w.cloth(blazer);
        return w.done({
            arms: w.sleeves('long', sleeve),
            legs: w.legwear('trousers', w.cloth(grey)),
            shoe: w.shoes('#5a3620', '', 0.35),
            cloth: hangingCloth(kit, sleeve, {top: -0.32, length: 0.15, flare: 0.02, opening: 0.36, pleats: 0}),
        });
    },
    // Doctor: a white coat to the knee with lapels, pockets and an ID badge, a stethoscope round the
    // neck, a pale blue shirt with a tie in the accent colour; dark trousers.
    doctor: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const white = '#f5f6f3';
        const shirt = '#cfe0f2';
        w.paint((p) => {
            p.fill(white);
            p.poly([[0.5, 0.98], [0.445, 0.88], [0.46, -0.32], [0.54, -0.32], [0.555, 0.88]], shirt);
            p.poly([[0.46, -0.32], [0.54, -0.32], [0.54, -1], [0.46, -1]], '#2c3036');
            p.poly([[0.5, 0.88], [0.49, 0.82], [0.494, 0.1], [0.5, 0.04], [0.506, 0.1], [0.51, 0.82]], o.accent);
            p.rect(0.39, 0.34, 0.055, 0.13, '#eceeea', '#c9ccc6');
            p.line([[0.405, 0.38], [0.405, 0.28]], '#1e5aa8', 3);
            p.line([[0.415, 0.38], [0.415, 0.29]], '#b52a2a', 3);
            p.line([[0.31, 0.75], [0.31, -1]], '#dcded9', 2, true);
            p.shade(0.08);
        });
        w.part('#e4e6e1', lapelPair(kit, f, -0.28, 0.5));
        w.part(mix(shirt, '#ffffff', 0.3), collarParts(kit, f, 0.03));
        w.part('#ffffff', stick(kit, new kit.THREE.BoxGeometry(0.05, 0.065, 0.004), -f.radius * 0.45, f.half * 0.36, 0.008));
        w.part('#1f5fa8', stick(kit, new kit.THREE.BoxGeometry(0.05, 0.014, 0.004), -f.radius * 0.45, f.half * 0.36 + 0.026,
            0.011));
        // Round the neck over the collar: off the kit's neck, so it follows the neck's width as the collar does.
        const neck = (kit.neckRadius ? kit.neckRadius() : NECK_GUESS * f.thick) + 0.02;
        /**
         * A point of the stethoscope on the chest.
         *
         * @param {number} x Across (m).
         * @param {number} t Height (t).
         * @returns {number[]}
         */
        const chest = (x, t) => castOut(kit, [x, f.half * t, 0], [0, 0, -1], 0.014);
        const tube = [chest(-0.045, 0.42), chest(-0.06, 0.66), chest(-0.07, 0.82), [-neck * 0.95, f.half * 0.97, -0.02],
            [-neck * 0.7, f.half * 1.0, neck * 0.7], [0, f.half * 1.01, neck], [neck * 0.7, f.half * 1.0, neck * 0.7],
            [neck * 0.95, f.half * 0.97, -0.02], chest(0.07, 0.82), chest(0.062, 0.62), chest(0.05, 0.36)];
        w.part('#26282c', cord(kit, tube, 0.0055, 40));
        const disc = new kit.THREE.CylinderGeometry(0.017, 0.017, 0.008, 14);
        disc.rotateX(Math.PI / 2);
        const ears = [-1, 1].map((s) => {
            const g = new kit.THREE.CylinderGeometry(0.003, 0.003, 0.06, 5);
            g.rotateZ(s * 0.25);
            return stick(kit, g, -0.045 + s * 0.01, f.half * 0.34, 0.016);
        });
        w.add(w.metal('#cfd3d8', 0.85, 0.2), [stick(kit, disc, 0.05, f.half * 0.33, 0.018), ...ears]);
        const coat = w.cloth(white);
        return w.done({
            arms: w.sleeves('long', coat),
            legs: w.legwear('trousers', w.cloth('#2c3036')),
            shoe: w.shoes('#1a1a1c', '', 0.35),
            cloth: hangingCloth(kit, coat, {top: -0.32, length: 0.44, flare: 0.05, opening: 0.28, pleats: 0}),
        });
    },
    // Nurse: a royal blue tunic fastened at the side with white buttons, piped white at the
    // stand collar, the side edge, the pocket and the sleeve ends, a fob watch; navy trousers.
    nurse: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const blue = '#2a56a6';
        const navy = '#1d2b4a';
        const edge = 0.44;
        w.paint((p) => {
            p.fill(blue);
            // Fastened at the side: the edge runs from the collar to the wearer's right and down, piped white.
            p.line([[0.5, 0.95], [edge, 0.84], [edge, -0.32]], '#ffffff', 4);
            p.rect(0.54, 0.5, 0.065, 0.13, mix(blue, '#000000', 0.06));
            p.line([[0.54, 0.5], [0.605, 0.5]], '#ffffff', 4);
            p.line([[0.555, 0.53], [0.555, 0.42]], '#1a1a1a', 3);
            p.line([[0.57, 0.53], [0.57, 0.43]], '#c0392b', 3);
            // The hips in the tunic's blue: the hem's facets would show a darker colour through.
            p.band(-1, -0.32, blue);
            p.shade(0.1);
        });
        w.part(blue, neckBand(kit, f, {top: 1.06, bottom: 0.94, ease: 0.01, off: 0.006, gap: 0.12, rows: 2,
            cols: 22}));
        const pipe = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.011, 0.0035), 0.0035, 4, 28);
        pipe.rotateX(Math.PI / 2);
        pipe.scale(1, 1, ringSquash(kit, pipe, 0.9));
        pipe.translate(0, f.half * 1.06, 0);
        w.part('#ffffff', [pipe, ...[0.72, 0.5, 0.28, 0.06, -0.16].map((t) => {
            const y = f.half * t;
            return stick(kit, new kit.THREE.SphereGeometry(0.007, 8, 4).scale(1, 1, 0.5),
                kit.torsoRadius(y) * Math.sin(edge * TAU), y, 0.003);
        })]);
        // The fob watch on the left of the chest, hanging from a pin.
        const face = new kit.THREE.CylinderGeometry(0.021, 0.021, 0.008, 16);
        face.rotateX(Math.PI / 2);
        w.add(w.metal('#cfd3d8', 0.85, 0.2), [stick(kit, face, -f.radius * 0.5, f.half * 0.3, 0.008),
            stick(kit, new kit.THREE.BoxGeometry(0.004, 0.036, 0.004), -f.radius * 0.5, f.half * 0.3 + 0.032, 0.006),
            stick(kit, new kit.THREE.BoxGeometry(0.026, 0.006, 0.006), -f.radius * 0.5, f.half * 0.3 + 0.05, 0.004)]);
        w.part('#f2f6ff', stick(kit, new kit.THREE.CylinderGeometry(0.016, 0.016, 0.009, 16).rotateX(Math.PI / 2),
            -f.radius * 0.5, f.half * 0.3, 0.01));
        const trousers = w.cloth(navy);
        return w.done({
            arms: Object.assign(w.sleeves('short', w.cloth(blue)), {elbow: w.cloth('#ffffff')}),
            legs: w.legwear('trousers', trousers),
            shoe: w.shoes('#f4f4f2', '#d9d9d6', 0.5),
            cloth: hangingCloth(kit, w.cloth(blue), {top: -0.32, length: 0.15, flare: 0.025, opening: 0, pleats: 0}),
        });
    },
    // Scrubs: a surgical green top with a V neck, short sleeves and a chest pocket over drawstring
    // trousers in the same green, and clogs.
    scrubs: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const green = '#3f8a78';
        const dark = mix(green, '#000000', 0.3);
        w.paint((p) => {
            p.fill(green);
            p.poly([[0.5, 0.66], [0.448, 0.97], [0.552, 0.97]], o.skin);
            p.line([[0.448, 0.97], [0.5, 0.66], [0.552, 0.97]], dark, 4);
            p.rect(0.39, 0.42, 0.06, 0.11, mix(green, '#000000', 0.08), dark);
            p.line([[0.405, 0.44], [0.405, 0.36]], '#e8e8e8', 3);
            p.band(-1, -0.3, green);
            p.shade(0.1);
        });
        w.part('#e9ecea', cord(kit, [castOut(kit, [-0.02, -f.half * 0.32, 0], [0, 0, -1], 0.008),
            castOut(kit, [-0.025, -f.half * 0.48, 0], [0, 0, -1], 0.008)], 0.003, 4));
        const top = w.cloth(green);
        return w.done({
            arms: w.sleeves('short', top),
            legs: w.legwear('trousers', w.cloth(mix(green, '#000000', 0.06))),
            shoe: w.shoes('#e8ecef', '#9aa3aa', 0.5),
            shoegeometry: footwear(kit, {width: 1.15, height: 1.2, sole: 1.6}),
            cloth: hangingCloth(kit, top, {top: -0.3, length: 0.13, flare: 0.03, opening: 0, pleats: 0}),
        });
    },
    // Teacher: a tweed jacket with suede elbow patches over a jumper in the person's colour and a
    // collared shirt; dark trousers and brown shoes.
    teacher: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const tweed = '#7a6650';
        w.paint((p) => {
            p.fill(tweed);
            p.check(-1, 1, 8, mix(tweed, '#000000', 0.3), 0.22);
            p.check(-1, 1, 32, mix(tweed, '#c08040', 0.4), 0.18);
            p.poly([[0.5, 0.97], [0.452, 0.9], [0.488, 0.05], [0.512, 0.05], [0.548, 0.9]], o.colour);
            p.poly([[0.5, 0.96], [0.475, 0.92], [0.5, 0.8], [0.525, 0.92]], '#f2f2ee');
            p.line([[0.5, 0.05], [0.5, -0.32]], mix(tweed, '#000000', 0.45), 2);
            p.line([[0.4, -0.15], [0.46, -0.15]], mix(tweed, '#000000', 0.45), 3, true);
            p.line([[0.555, 0.42], [0.6, 0.43]], mix(tweed, '#000000', 0.45), 3);
            p.band(-1, -0.31, '#2f3238');
            p.shade(0.12);
        });
        w.part(mix(tweed, '#000000', 0.12), lapelPair(kit, f, 0.05, 0.5));
        w.part('#f2f2ee', collarParts(kit, f, 0.03, 0.18));
        w.add(w.metal('#4a3626', 0.05, 0.6), buttons(kit, [[0.004, -f.half * 0.04], [0.004, -f.half * 0.22]], 0.009));
        const sleeve = w.cloth(tweed);
        return w.done({
            arms: Object.assign(w.sleeves('long', sleeve), {elbow: w.cloth('#5a3d2a', 0.95)}),
            legs: w.legwear('trousers', w.cloth('#2f3238')),
            shoe: w.shoes('#4a2c18', '', 0.35),
            cloth: hangingCloth(kit, sleeve, {top: -0.32, length: 0.15, flare: 0.02, opening: 0.2, pleats: 0}),
        });
    },
    // Librarian: an argyle sweater vest in the person's colours over a collared shirt with long
    // sleeves; corduroy trousers.
    librarian: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const shirt = '#f1efe6';
        const base = mix(o.colour, '#000000', 0.1);
        const cord2 = '#6b4a32';
        const edge = edgeTop({v: 0.36, width: 0.55, shoulder: 0.8, arm: 0.42, back: 0.86});
        w.paint((p) => {
            p.fill(shirt);
            p.columns(-0.36, (phi) => edge(phi) - 0.012, base);
            // Argyle: rows of diamonds in a second tone (the base shows as the diamonds between),
            // crossed by thin diagonal lines in the accent colour.
            const dw = p.mu(0.085);
            const dh = p.mt(0.11);
            const count = Math.round(1 / dw);
            const step = 1 / count;
            for (let row = 0; row < 14; row += 2) {
                const t = 0.4 - row * dh / 2;
                for (let col = 0; col < count; col++) {
                    const u = (col + 0.5) * step;
                    p.poly([[u, t + dh / 2], [u + step / 2, t], [u, t - dh / 2], [u - step / 2, t]], mix(base, '#000000', 0.3));
                }
            }
            for (let col = -14; col < count + 14; col++) {
                const u = col * step;
                p.line([[u, 0.4 + dh / 2], [u + 14 * step / 2, 0.4 + dh / 2 - 14 * dh / 2]], mix(o.accent, '#ffffff', 0.2), 1.5);
                p.line([[u, 0.4 + dh / 2], [u - 14 * step / 2, 0.4 + dh / 2 - 14 * dh / 2]], mix(o.accent, '#ffffff', 0.2), 1.5);
            }
            p.columns((phi) => edge(phi) - 0.012, 1, shirt);
            p.columns((phi) => edge(phi) - 0.05, (phi) => edge(phi) - 0.012, mix(base, '#000000', 0.25));
            p.band(-0.36, -0.3, mix(base, '#000000', 0.25));
            p.band(-1, -0.36, cord2);
            p.shade(0.1);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.36, t1: edge, off: 0.01, cols: 44, rows: 10}));
        w.part(shirt, collarParts(kit, f, 0.042));
        w.part(mix(o.accent, '#000000', 0.25), ownTie(o, () => tieShape(kit, f, 0.3, 0.019)));
        return w.done({
            arms: w.sleeves('long', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(cord2, 0.95)),
            shoe: w.shoes('#3b2414', '', 0.4),
        });
    },
    // Builder: an orange high-visibility vest with silver bands over a grey T-shirt, a leather tool
    // belt with pouches and a hammer, jeans and tan work boots.
    builder: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const orange = '#f2711c';
        const tee = '#7d8288';
        const denim = '#41597c';
        const leather = '#7a4b26';
        const edge = edgeTop({v: 0.5, width: 0.5, shoulder: 0.64, arm: 0.42, back: 0.74});
        w.paint((p) => {
            p.fill(tee);
            p.columns(-0.36, (phi) => edge(phi) - 0.012, orange);
            p.band(0.1, 0.18, '#cfd3d8');
            p.band(-0.22, -0.14, '#cfd3d8');
            p.line([[0.5, 0.5], [0.5, -0.36]], mix(orange, '#000000', 0.35), 2);
            p.band(-1, -0.36, denim);
            p.shade(0.08);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.35, t1: edge, off: 0.012, cols: 44, rows: 10}));
        [-1, 1].forEach((s) => {
            w.part(orange, strap(kit, f, overShoulder(kit, f, s * f.radius * 0.5, 0, Math.PI - 0.15, 0.014, 18), 0.055));
            w.part('#cfd3d8', ribbon(kit, f, overShoulder(kit, f, s * f.radius * 0.5, 0, Math.PI - 0.15, 0.017, 18), 0.022));
        });
        w.part(tee, neckBand(kit, f, {top: 1.0, bottom: 0.94, ease: 0.008, off: 0.004, rows: 1, cols: 20}));
        w.part(leather, [waistBand(kit, f, -0.4, 0.05, 0.018), ...[-1, 1].map((s) => stick(kit,
            new kit.THREE.BoxGeometry(0.08, 0.1, 0.035), s * f.radius * 0.55, -f.half * 0.5, 0.03))]);
        const handle = new kit.THREE.CylinderGeometry(0.009, 0.009, 0.15, 6);
        w.part('#9a6a3a', stick(kit, handle, f.radius * 0.55, -f.half * 0.44, 0.04));
        w.add(w.metal('#5e6268', 0.7, 0.4), [stick(kit, new kit.THREE.BoxGeometry(0.075, 0.02, 0.022), f.radius * 0.55,
            -f.half * 0.44 + 0.08, 0.04), stick(kit, new kit.THREE.BoxGeometry(0.05, 0.034, 0.008), 0, -f.half * 0.4, 0.024)]);
        return w.done({
            arms: w.sleeves('short', w.cloth(tee)),
            legs: w.legwear('trousers', w.cloth(denim)),
            shoe: w.shoes('#b07a3c', '#3a2a1c', 0.6),
            shoegeometry: footwear(kit, {width: 1.12, height: 1.15, sole: 1.5, collar: 0.07}),
        });
    },
    // Farmer: a checked shirt with rolled sleeves under denim dungarees (a bib with a pocket,
    // straps with brass buttons), the trousers tucked into green wellington boots.
    farmer: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const check = '#3f6b3a';
        const denim = '#3f5d86';
        const rubber = w.metal('#2f5a32', 0.02, 0.35);
        w.paint((p) => {
            p.fill(check);
            p.check(-0.3, 1, 16, '#c9b25a', 0.45);
            p.check(-0.3, 1, 32, '#1b2a1a', 0.35);
            p.band(-1, -0.3, denim);
            p.line([[0.5, -0.36], [0.5, -0.7]], '#c59a3a', 2);
            p.shade(0.12);
        });
        const bib = layer(kit, f.half, {from: Math.PI - 0.62, to: Math.PI + 0.62, t0: -0.34, t1: 0.5, off: 0.011, cols: 12,
            rows: 8});
        w.part(denim, [bib, waistBand(kit, f, -0.33, 0.05, 0.009),
            stick(kit, new kit.THREE.BoxGeometry(0.09, 0.08, 0.006), 0, f.half * 0.2, 0.013)]);
        [-1, 1].forEach((s) => w.part(denim, [strap(kit, f, overShoulder(kit, f, s * f.radius * 0.45, -0.15,
            Math.PI - 0.15, 0.013, 18),
            0.04), strap(kit, f, onBody(kit, f, [[s * 0.55, 0.62], [-s * 0.35, -0.3]], 0.011, 10), 0.04)]));
        w.part(check, collarParts(kit, f, 0.04, 0.22));
        w.add(w.metal('#c9a24a'), buttons(kit, [[-f.radius * 0.45, f.half * 0.47], [f.radius * 0.45, f.half * 0.47]], 0.011));
        return w.done({
            arms: w.sleeves('rolled', w.cloth(check)),
            legs: w.legwear('boots', w.cloth(denim), rubber),
            shoe: {shoe: rubber, sole: w.metal('#1d1d1d', 0, 0.8), collar: rubber},
            shoegeometry: footwear(kit, {width: 1.12, height: 1.15, sole: 1.4}),
        });
    },
    // Cabin crew: a fitted burgundy jacket with a waist seam and a short skirt to the hip, cream piping
    // and cuffs, a scarf in the accent colour knotted at the side, wings and a name badge in gold.
    cabincrew: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const jacket = '#6b1d34';
        const cream = '#efe6d6';
        const dark = mix(jacket, '#000000', 0.38);
        const trousers = mix(jacket, '#15151a', 0.6);
        const gold = w.metal('#d4a73a');
        w.paint((p) => {
            p.fill(jacket);
            p.poly([[0.53, 1], [0.47, 1], [0.452, 0.9], [0.49, 0.36], [0.51, 0.36], [0.548, 0.9]], '#f3f1ec');
            // Cream piping down the front, round the welt pockets and the seams to the waist.
            p.line([[0.5, 0.36], [0.5, -0.32]], cream, 3);
            p.line([[0.42, 0.72], [0.435, 0.2], [0.43, 0.0]], mix(jacket, '#000000', 0.22), 2, true);
            p.line([[0.405, -0.17], [0.46, -0.17]], cream, 3, true);
            p.band(-1, -0.31, trousers);
            p.shade();
        });
        // Lapels piped in cream: a cream pair under a jacket-coloured pair a little smaller.
        w.part(cream, lapelPair(kit, f, 0.34, 0.53, 0.012, 0.002));
        w.part(mix(jacket, '#ffffff', 0.06), lapelPair(kit, f, 0.37, 0.48, 0.012, 0.005));
        w.part(o.accent, neckerchief(kit, f, -1, 1.45));
        // The waist seam: a belt of the jacket's cloth with a gold buckle.
        w.part(dark, waistBand(kit, f, 0.0, 0.03, 0.007));
        w.add(gold, [stick(kit, new kit.THREE.BoxGeometry(0.03, 0.026, 0.005), 0, 0, 0.01),
            pressed(kit, [[-0.05, 0], [-0.017, 0.011], [0, 0.006], [0.017, 0.011], [0.05, 0], [0.017, -0.004],
                [0, -0.01], [-0.017, -0.004]].map(([x, y]) => [x - f.radius * 0.45, y + f.half * 0.42]), 0.003, 0.004),
            stick(kit, new kit.THREE.BoxGeometry(0.052, 0.013, 0.003), f.radius * 0.45, f.half * 0.42, 0.004),
            ...buttons(kit, [[0.004, f.half * 0.24], [0.004, f.half * -0.18]], 0.0075)]);
        const sleeve = w.cloth(jacket);
        return w.done({
            arms: w.sleeves('long', sleeve, w.cloth(cream)),
            legs: w.legwear('trousers', w.cloth(trousers)),
            shoe: w.shoes('#151518'),
            cloth: hangingCloth(kit, sleeve, {top: -0.32, length: 0.13, flare: 0.02, opening: 0.1, pleats: 0}),
        });
    },
    // Check-in agent (airline ground staff): a white shirt, a navy waistcoat with a V neck, a tie in
    // the accent colour, a lanyard with an ID card; navy trousers.
    groundstaff: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const navy = '#1f3550';
        const shirt = '#f4f5f2';
        const edge = edgeTop({v: 0.14, width: 0.5, shoulder: 0.78, arm: 0.4, back: 0.86});
        w.paint((p) => {
            p.fill(shirt);
            p.line([[0.25, 0.75], [0.25, -0.3]], '#dcdfe0', 5, true);
            p.columns(-0.42, (phi) => edge(phi) - 0.015, navy);
            p.line([[0.5, 0.12], [0.5, -0.4]], mix(navy, '#000000', 0.4), 2);
            [0.04, -0.1, -0.24].forEach((t) => p.oval(0.507, t, 0.006, '#c9ccd2'));
            p.line([[0.41, -0.2], [0.46, -0.2]], mix(navy, '#000000', 0.4), 3, true);
            p.band(-1, -0.42, mix(navy, '#101014', 0.3));
            p.shade(0.1);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.4, t1: edge, off: 0.012, cols: 44, rows: 10}));
        w.part(shirt, collarParts(kit, f, 0.04));
        w.part(o.accent, ownTie(o, () => tieShape(kit, f, 0.18)));
        const tag = lanyard(kit, f, 0.36, 0.016);
        w.part(o.accent, tag.strands);
        w.part('#ffffff', tag.card);
        w.part(mix(navy, '#ffffff', 0.15), stick(kit, new kit.THREE.BoxGeometry(0.046, 0.012, 0.003), -f.radius * 0.46,
            f.half * 0.3, 0.016));
        return w.done({
            arms: w.sleeves('long', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(mix(navy, '#101014', 0.3))),
            shoe: w.shoes('#151518'),
        });
    },
    // Security officer: a pale blue shirt with black epaulettes and tie, a black vest with pouches
    // and a radio, a duty belt; black trousers and boots.
    security: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const shirt = '#c9d7e6';
        const black = '#1c1d21';
        const silver = w.metal('#c7cbd0');
        const edge = edgeTop({v: 0.56, width: 0.62, shoulder: 0.6, arm: 0.4, back: 0.7});
        w.paint((p) => {
            p.fill(shirt);
            p.line([[0.5, 0.9], [0.5, -0.3]], mix(shirt, '#000000', 0.2), 2);
            p.line([[0.25, 0.75], [0.25, -0.3]], mix(shirt, '#000000', 0.08), 5, true);
            p.band(-1, -0.3, black);
            p.shade(0.1);
        });
        w.part(black, layer(kit, f.half, {from: 0, to: TAU, t0: -0.33, t1: edge, off: 0.013, cols: 40, rows: 8}));
        [-1, 1].forEach((s) => w.part(black, strap(kit, f, overShoulder(kit, f, s * f.radius * 0.52, 0, Math.PI - 0.1, 0.015, 18),
            0.05)));
        w.part(black, [...shoulderBoards(kit, f), ...ownTie(o, () => tieShape(kit, f, 0.5, 0.018)),
            ...[-1, 1].map((s) => stick(kit, new kit.THREE.BoxGeometry(0.055, 0.06, 0.018), s * f.radius * 0.42, -f.half * 0.08,
                0.02)), waistBand(kit, f, -0.36, 0.042, 0.016)]);
        w.part(shirt, collarParts(kit, f, 0.04));
        w.add(w.metal('#3a3c40', 0.3, 0.5), [stick(kit, new kit.THREE.BoxGeometry(0.03, 0.058, 0.02), -f.radius * 0.42,
            f.half * 0.3, 0.025), stick(kit, new kit.THREE.CylinderGeometry(0.003, 0.003, 0.05, 5), -f.radius * 0.42 + 0.009,
            f.half * 0.3 + 0.05, 0.03)]);
        w.add(silver, [stick(kit, new kit.THREE.BoxGeometry(0.046, 0.034, 0.006), 0, -f.half * 0.36, 0.018),
            pressed(kit, [[-0.02, 0.022], [0.02, 0.022], [0.02, 0.0], [0, -0.022], [-0.02, 0]].map(([x, y]) =>
                [x + f.radius * 0.42, y + f.half * 0.35]), 0.004, 0.015),
            ...boardStripes(kit, f, 1)]);
        return w.done({
            arms: w.sleeves('long', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(black)),
            shoe: w.shoes('#121214'),
            shoegeometry: footwear(kit, {width: 1.08, height: 1.12, sole: 1.4, collar: 0.075}),
        });
    },
    // Police officer: a navy shirt, a high-visibility vest with silver bands and a blue and white
    // chequered band, a badge, a radio, a duty belt; navy trousers and boots.
    police: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const navy = '#1d2840';
        const yellow = '#d6e43a';
        const edge = edgeTop({v: 0.4, width: 0.45, shoulder: 0.62, arm: 0.4, back: 0.74});
        w.paint((p) => {
            p.fill(navy);
            p.columns(-0.38, (phi) => edge(phi) - 0.012, yellow);
            p.columns(0.17, (phi) => Math.min(0.25, edge(phi) - 0.03), '#c4c9cf');
            p.band(-0.26, -0.19, '#c4c9cf');
            p.chequer(-0.11, 0.05, 26, '#1f3f9a', '#f2f2f2');
            p.line([[0.5, 0.4], [0.5, -0.38]], mix(yellow, '#000000', 0.3), 2);
            p.band(-1, -0.38, navy);
            p.shade(0.08);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.37, t1: edge, off: 0.013, cols: 44, rows: 10}));
        [-1, 1].forEach((s) => w.part(yellow, strap(kit, f, overShoulder(kit, f, s * f.radius * 0.5, 0, Math.PI - 0.15, 0.015, 18),
            0.052)));
        w.part(navy, [...collarParts(kit, f, 0.042), ...shoulderBoards(kit, f)]);
        w.part('#18191c', [waistBand(kit, f, -0.42, 0.045, 0.018),
            ...[-1, 1].map((s) => stick(kit, new kit.THREE.BoxGeometry(0.05, 0.05, 0.022), s * f.radius * 0.7, -f.half * 0.44,
                0.03)),
            stick(kit, new kit.THREE.BoxGeometry(0.032, 0.058, 0.02), f.radius * 0.44, f.half * 0.42, 0.024),
            stick(kit, new kit.THREE.CylinderGeometry(0.003, 0.003, 0.05, 5), f.radius * 0.44 - 0.009, f.half * 0.42 + 0.05,
                0.03)]);
        w.add(w.metal('#d9dde2', 0.8, 0.25), [pressed(kit, [[-0.022, 0.024], [0, 0.03], [0.022, 0.024], [0.02, 0], [0, -0.026],
            [-0.02, 0]].map(([x, y]) => [x - f.radius * 0.42, y + f.half * 0.25]), 0.004, 0.016),
        stick(kit, new kit.THREE.BoxGeometry(0.046, 0.036, 0.006), 0, -f.half * 0.42, 0.022)]);
        return w.done({
            arms: w.sleeves('long', w.cloth(navy)),
            legs: w.legwear('trousers', w.cloth(mix(navy, '#111111', 0.3))),
            shoe: w.shoes('#121214'),
            shoegeometry: footwear(kit, {width: 1.08, height: 1.12, sole: 1.4, collar: 0.075}),
        });
    },
    // Firefighter: a tan turnout coat to the thigh with yellow and silver bands, a tall collar and a
    // storm flap with clips; matching trousers, banded cuffs, heavy black boots.
    firefighter: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const coat = '#b8954a';
        const yellow = '#e6e03a';
        const silver = '#d0d4d8';
        /**
         * A reflective band: yellow, silver, yellow.
         *
         * @param {Object} p Painter.
         * @param {number} t Middle height.
         */
        const banded = (p, t) => {
            p.band(t - 0.05, t + 0.05, yellow);
            p.band(t - 0.022, t + 0.022, silver);
        };
        w.paint((p) => {
            p.fill(coat);
            banded(p, 0.32);
            banded(p, -0.82);
            p.rect(0.485, 0.95, 0.03, 1.95, mix(coat, '#000000', 0.12));
            [0.6, 0.2, -0.2, -0.6].forEach((t) => p.rect(0.493, t, 0.014, 0.03, '#1b1b1b'));
            p.rect(0.39, -0.45, 0.07, 0.2, mix(coat, '#000000', 0.1), mix(coat, '#000000', 0.3));
            p.rect(0.54, -0.45, 0.07, 0.2, mix(coat, '#000000', 0.1), mix(coat, '#000000', 0.3));
            p.shade(0.12);
        });
        w.part(mix(coat, '#000000', 0.1), neckBand(kit, f, {top: 1.1, bottom: 0.93, ease: 0.018, off: 0.008,
            gap: 0.16, rows: 2, cols: 22}));
        w.add(w.metal('#1b1b1b', 0.1, 0.5), [stick(kit, new kit.THREE.BoxGeometry(0.03, 0.05, 0.02), -f.radius * 0.5,
            f.half * 0.58, 0.016)]);
        const fabric = w.fabric(1, coat);
        return w.done({
            arms: w.sleeves('long', w.cloth(coat), w.cloth(yellow)),
            legs: Object.assign(w.legwear('trousers', w.cloth(mix(coat, '#000000', 0.06))), {hem: w.cloth(yellow)}),
            shoe: w.shoes('#141414', '#2a2a2a', 0.5),
            shoegeometry: footwear(kit, {width: 1.15, height: 1.2, sole: 1.6, length: 1.04, collar: 0.045}),
            cloth: hangingCloth(kit, fabric, {top: -0.32, length: 0.3, flare: 0.05, opening: 0.05, pleats: 0}),
        });
    },
    // Waiter (or server): a white shirt with a black bow tie, a black waistcoat with a V and
    // buttons, a long black apron to the shin; black trousers and shoes.
    waiter: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const black = '#1b1b1f';
        const shirt = '#f6f6f3';
        const edge = edgeTop({v: 0.02, width: 0.55, shoulder: 0.8, arm: 0.42, back: 0.86});
        w.paint((p) => {
            p.fill(shirt);
            p.line([[0.25, 0.75], [0.25, -0.3]], '#dfe0de', 5, true);
            p.columns(-0.42, (phi) => edge(phi) - 0.015, black);
            p.back((d) => p.rect(d - 0.18, 0.7, 0.36, 1.05, '#2a2a30'));
            [-0.06, -0.17, -0.28].forEach((t) => p.oval(0.506, t, 0.006, '#8d8f94'));
            p.line([[0.41, -0.14], [0.46, -0.14]], '#000000', 3, true);
            p.band(-1, -0.42, black);
            p.shade(0.08);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.4, t1: edge, off: 0.012, cols: 44, rows: 10}));
        w.part(shirt, collarParts(kit, f, 0.03, 0.12, 1.05));
        w.part(black, [...ownTie(o, () => bowTie(kit, f)), waistBand(kit, f, -0.36, 0.022, 0.016)]);
        return w.done({
            arms: w.sleeves('long', w.cloth(shirt)),
            legs: w.legwear('trousers', w.cloth(black)),
            shoe: w.shoes('#101012', '', 0.25),
            cloth: hangingCloth(kit, w.cloth('#141417'), {top: -0.36, length: 0.62, flare: 0.04, arc: [-1.25, 1.25],
                segments: 16, gap: 0.012, opening: 0, pleats: 0}),
        });
    },
    // Chef: a white double-breasted jacket with a stand collar and two rows of cloth buttons, a
    // white apron to the knee, check trousers, black clogs.
    chef: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const white = '#f7f7f4';
        w.paint((p) => {
            p.fill(white);
            p.line([[0.445, 0.9], [0.43, 0.6], [0.43, -0.32]], '#cfd1cd', 3);
            p.line([[0.25, 0.75], [0.25, -0.3]], '#e2e3df', 6, true);
            p.rect(0.56, 0.5, 0.05, 0.12, '#eeeeea', '#c9cbc6');
            p.line([[0.575, 0.47], [0.575, 0.38]], '#1e5aa8', 3);
            p.band(-1, -0.32, '#e6e6e2');
            p.check(-1, -0.32, 8, '#1f1f22', 0.85);
            p.shade(0.1);
        });
        w.part(white, neckBand(kit, f, {top: 1.07, bottom: 0.94, ease: 0.01, off: 0.006, gap: 0.1,
            rows: 2, cols: 22}));
        const rows = [0.62, 0.4, 0.18, -0.04].map((t) => t * f.half);
        w.part('#1d1d20', buttons(kit, rows.flatMap((y) => [[-f.radius * 0.33, y], [f.radius * 0.33, y]]), 0.009));
        const apron = w.cloth('#fbfbf8');
        w.part('#fbfbf8', waistBand(kit, f, -0.33, 0.024, 0.012));
        const legs = w.fabric(0.5, '#555555');
        return w.done({
            arms: w.sleeves('long', w.cloth(white)),
            legs: w.legwear('trousers', legs),
            shoe: w.shoes('#141414', '#141414', 0.3),
            shoegeometry: footwear(kit, {width: 1.12, height: 1.15, sole: 1.5}),
            cloth: layered(kit, [
                hangingCloth(kit, w.cloth(white), {top: -0.32, length: 0.1, flare: 0.01, opening: 0, pleats: 0}),
                hangingCloth(kit, apron, {top: -0.33, length: 0.5, flare: 0.04, arc: [-1.35, 1.35], segments: 16, gap: 0.014,
                    opening: 0, pleats: 0})]),
        });
    },
    // Barista: a T-shirt in the person's colour, a brown canvas bib apron with leather straps and a
    // chest pocket, jeans and trainers.
    barista: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const tee = o.colour;
        const canvas = '#6e5038';
        const denim = '#3b5a85';
        w.paint((p) => {
            p.fill(tee);
            p.band(0.93, 0.99, mix(tee, '#000000', 0.2));
            p.band(-1, -0.3, denim);
            p.line([[0, -0.36], [1, -0.36]], mix(denim, '#000000', 0.3), 2);
            p.line([[0.5, -0.36], [0.5, -0.62]], '#c59a3a', 2);
            p.shade(0.12);
        });
        const bib = layer(kit, f.half, {from: Math.PI - 0.72, to: Math.PI + 0.72, t0: -0.36, t1: 0.52, off: 0.01, cols: 14,
            rows: 8});
        w.part(canvas, [bib, stick(kit, new kit.THREE.BoxGeometry(0.07, 0.06, 0.006), -f.radius * 0.18, f.half * 0.22, 0.013),
            waistBand(kit, f, -0.32, 0.02, 0.012)]);
        w.part('#3a2416', [-1, 1].map((s) => {
            const points = [];
            for (let k = 0; k <= 10; k++) {
                const g = k / 10;
                points.push(castOut(kit, [s * (f.radius * 0.55 * (1 - g) + 0.05 * g), f.half * (0.5 + 0.46 * g), 0],
                    [0, 0, -1], 0.012));
            }
            return ribbon(kit, f, points, 0.018);
        }));
        w.add(w.metal('#b98a3a'), buttons(kit, [[-f.radius * 0.55, f.half * 0.48], [f.radius * 0.55, f.half * 0.48]], 0.008));
        return w.done({
            arms: w.sleeves('short', w.cloth(tee)),
            legs: w.legwear('trousers', w.cloth(denim)),
            shoe: w.shoes('#2b2b2e', '#f1efe9', 0.6),
            cloth: hangingCloth(kit, w.cloth(canvas), {top: -0.33, length: 0.42, flare: 0.03, arc: [-1.05, 1.05], segments: 12,
                gap: 0.012, opening: 0, pleats: 0}),
        });
    },
    // Hotel receptionist: a deep green blazer to the hip with lapels, gold buttons and a gold name
    // badge, a pocket square and tie in the accent colour, a white shirt; charcoal trousers.
    receptionist: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const blazer = '#21463a';
        const charcoal = '#2b2d31';
        w.paint((p) => {
            p.fill(blazer);
            p.poly([[0.53, 1], [0.47, 1], [0.452, 0.9], [0.49, 0.1], [0.51, 0.1], [0.548, 0.9]], '#f4f4f1');
            p.line([[0.5, 0.1], [0.5, -0.32]], mix(blazer, '#000000', 0.4), 2);
            p.line([[0.43, 0.7], [0.44, 0.2], [0.43, -0.32]], mix(blazer, '#000000', 0.25), 2, true);
            p.line([[0.4, -0.15], [0.46, -0.15]], mix(blazer, '#000000', 0.45), 3, true);
            p.line([[0.555, 0.42], [0.6, 0.43]], mix(blazer, '#000000', 0.45), 3);
            p.band(-1, -0.31, charcoal);
            p.shade(0.1);
        });
        w.part(mix(blazer, '#000000', 0.15), lapelPair(kit, f, 0.1, 0.52));
        w.part('#f4f4f1', collarParts(kit, f, 0.032));
        w.part(o.accent, [...ownTie(o, () => tieShape(kit, f, 0.1)),
            pressed(kit, [[-0.018, 0], [0.018, 0], [0.006, 0.02], [-0.004, 0.012],
            [-0.012, 0.022]].map(([x, y]) => [x - f.radius * 0.46, y + f.half * 0.43]), 0.004, 0.004)]);
        w.add(w.metal('#d2a63c'), [stick(kit, new kit.THREE.BoxGeometry(0.056, 0.016, 0.003), f.radius * 0.46, f.half * 0.42,
            0.004), ...buttons(kit, [[0.004, f.half * 0.04], [0.004, -f.half * 0.18]], 0.0085)]);
        const sleeve = w.cloth(blazer);
        return w.done({
            arms: w.sleeves('long', sleeve),
            legs: w.legwear('trousers', w.cloth(charcoal)),
            shoe: w.shoes('#141416', '', 0.3),
            cloth: hangingCloth(kit, sleeve, {top: -0.32, length: 0.14, flare: 0.02, opening: 0.2, pleats: 0}),
        });
    },
    // Hotel porter: a short red jacket with a gold-trimmed stand collar, gold cords across the chest
    // and two rows of brass buttons, gold cuffs and shoulder boards; black trousers.
    porter: (kit, o) => {
        const w = workshop(kit, o);
        const f = w.f;
        const red = '#a3202a';
        const gold = w.metal('#d9b04c', 0.75, 0.3);
        w.paint((p) => {
            p.fill(red);
            p.line([[0.5, 0.92], [0.5, -0.3]], mix(red, '#000000', 0.4), 2);
            p.band(-0.34, -0.29, mix(red, '#000000', 0.3));
            p.band(-1, -0.34, '#18181b');
            p.shade(0.12);
        });
        w.part(red, neckBand(kit, f, {top: 1.07, bottom: 0.94, ease: 0.01, off: 0.006, gap: 0.08, rows: 2,
            cols: 22}));
        const rows = [0.58, 0.4, 0.22, 0.04];
        w.add(gold, [...rows.map((t) => {
            const points = [];
            for (let k = 0; k <= 8; k++) {
                points.push(castOut(kit, [-0.065 + 0.13 * k / 8, f.half * t + 0.006 * Math.sin(Math.PI * k / 8), 0],
                    [0, 0, -1], 0.004));
            }
            return cord(kit, points, 0.0035, 12);
        }), ...buttons(kit, rows.flatMap((t) => [[-0.07, f.half * t], [0.07, f.half * t]]), 0.009),
        ...shoulderBoards(kit, f, 0.01)]);
        const top = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.012, 0.004), 0.004, 4, 28);
        top.rotateX(Math.PI / 2);
        top.scale(1, 1, ringSquash(kit, top, 0.9));
        top.translate(0, f.half * 1.07, 0);
        w.add(gold, top);
        return w.done({
            arms: w.sleeves('long', w.cloth(red), gold),
            legs: w.legwear('trousers', w.cloth('#18181b')),
            shoe: w.shoes('#0f0f11', '', 0.2),
        });
    },
};

/** What a costume is made with, for the costumes in files of their own. */
const TOOLS = Object.freeze({
    TEX, CLOTH, CLOTH_GAP, mix, painter, paintTexture, cloth, LEG_FILL, legsOut, legsTop, LEG_STEP, LEG_COLUMNS, LAP_SPREAD,
    SNUG, spreadLap, neighbour, evenWeight, smoothBehind, edgeOut, drapeFront, HULL_FROM, DRAPE_SAG, RIDGE_MOST,
    DRAPE_DEPTH, noPoints, STEP_MOST, STEP_LENGTH, STEP_PASSES, SMOOTH_PASSES, DRAPE_PASSES, SEAT_ROUND, CLOTH_SAG,
    SEAT_HALF, SEAT_BACK, overSeat, OVER_CLOTH, keepOutside, hangingCloth, belt, badge, DEPTH, TAU, FOOT, BAND, sizes,
    insideTorso, castOut, around, grid, layer, ringRadius, ringSquash, NECK_GUESS, COLLAR_CLEAR, BAND_EDGE, neckBand,
    OUTLINE, outline, nearest, STRAP_IN, ribbon, strap, overShoulder, onBody, sashPoints, stick, FINE_EDGE, cutFine,
    pressed, shirtCollar, openFront, lapels, buttons, cord, waistBand, footwear, layered, PALETTE, join, workshop, edgeTop,
    scoop, lapelPair, collarParts, tieShape, bowTie, ownTie, lanyard, neckerchief, BOARD, onShoulders, shoulderBoards,
    boardStripes, GREEK, greekDye, greekCloth, sandals, mantleEdge,
});

[dresses, plainDresses, sixteenEighties, renaissance, coats, workshopClothes, fortiesAndShowa]
    .forEach((makers) => Object.assign(MAKERS, makers(TOOLS)));
