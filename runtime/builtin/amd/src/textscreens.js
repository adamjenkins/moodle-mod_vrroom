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
 * Live text screens in the built-in viewer: a room's departure boards and gate signs, whose text a scene changes by
 * condition and the room clock (dev-docs mavr DESIGN-airport-round §7). Not the slide decks on a room's screens
 * (screens.js).
 *
 * A room declares its text screens (the room def's screens: [{name, position, yaw, size [w, h], bg, today}]; today is
 * {layout 'cell', text, color, font 'mono'|'bold', align, textheight, top} or {layout 'sheet', title, lines, title_color,
 * color}). A scene may change them: screens {name: [{when, ...fields that differ from today}, ..., {...}]}, the first
 * entry whose condition holds now (conditions.js) chosen, the last having no when; texts may name the room clock's
 * times ({time:name}). A screen the scene does not name shows today.
 *
 * Each is a plane of its size at its place (yaw degrees: its face looks along (sin yaw, 0, cos yaw)) with the text drawn
 * on a canvas texture, at about 512 px per metre of its height (at most 2048 px a side): readable in a headset. A screen
 * is drawn again only when what it shows changes (the entry chosen, or a time written in it). A room without text
 * screens gets nothing at all.
 *
 * Imports only conditions.js (dependency-free) so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/textscreens
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {firstHolding} from 'vrroomruntime_builtin/conditions';

/** @var {number} Canvas pixels per metre of a screen's height. */
export const PX_PER_M = 512;

/** @var {number} Most canvas pixels on a side. */
export const MAX_PX = 2048;

/** @var {number} Most text screens in a room. */
export const MAX_SCREENS = 16;

/** @var {number} Largest side of a screen, in metres. */
const MAX_SIDE = 4;

/** @var {number} Most lines on a sheet. */
const MAX_LINES = 6;

/** @var {number} Longest text, in characters. */
const MAX_TEXT = 80;

/** @var {RegExp} A screen's name (room_looks::WORD_PATTERN, as the server checks it). */
const NAME = /^[a-z][a-z0-9_-]{0,39}$/;

/** @var {RegExp} A colour #rrggbb. */
const COLOUR = /^#[0-9a-fA-F]{6}$/;

/** @var {number} Degrees to radians. */
const DEG = Math.PI / 180;

/**
 * Whether a value is a plain object.
 *
 * @param {*} value The value.
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A text cut to the longest a screen shows.
 *
 * @param {*} value The text.
 * @returns {string}
 */
const textOf = (value) => (value === null || value === undefined ? '' : String(value)).slice(0, MAX_TEXT);

/**
 * A colour, or a default.
 *
 * @param {*} value The colour.
 * @param {string} fallback The default.
 * @returns {string}
 */
const colourOr = (value, fallback) => (typeof value === 'string' && COLOUR.test(value) ? value : fallback);

/**
 * A fraction 0..1, or a default.
 *
 * @param {*} value The value.
 * @param {number} fallback The default.
 * @returns {number}
 */
const fractionOr = (value, fallback) => (typeof value === 'number' && value > 0 && value <= 1 ? value : fallback);

/**
 * Whether a screen of the room def is drawable.
 *
 * @param {Object} s The screen.
 * @returns {boolean}
 */
const validScreen = (s) => isObject(s) && typeof s.name === 'string' && NAME.test(s.name)
    && Array.isArray(s.position) && s.position.length === 3 && s.position.every((v) => Number.isFinite(Number(v)))
    && Array.isArray(s.size) && s.size.length === 2
    && s.size.every((v) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= MAX_SIDE)
    && isObject(s.today);

/**
 * The text screens of a room, with the scene's entries for each.
 *
 * @param {Object|null} doc The scene (environment: the room def, with its screens; screens: the scene's changes).
 * @returns {Object[]} [{name, position, yaw, size, bg, today, entries}] (none for a room without text screens)
 */
export const screensOf = (doc) => {
    const environment = doc && isObject(doc.environment) ? doc.environment : {};
    const list = Array.isArray(environment.screens) ? environment.screens : [];
    const changes = doc && isObject(doc.screens) ? doc.screens : {};
    const seen = new Set();
    const out = [];
    list.forEach((s) => {
        if (!validScreen(s) || seen.has(s.name) || out.length >= MAX_SCREENS) {
            return;
        }
        seen.add(s.name);
        out.push({
            name: s.name,
            position: s.position.map(Number),
            yaw: Number(s.yaw) || 0,
            size: s.size.map(Number),
            bg: colourOr(s.bg, '#000000'),
            today: s.today,
            entries: Array.isArray(changes[s.name]) ? changes[s.name] : [],
        });
    });
    return out;
};

/**
 * What a screen shows now: today's fields with those of the scene's first entry that holds (DESIGN-airport-round §7).
 *
 * @param {Object} screen A screen of screensOf().
 * @param {Object} facts The condition facts now (conditions.js).
 * @returns {{index: number, fields: Object}} index: the entry chosen, -1 for today
 */
export const chooseFields = (screen, facts) => {
    const chosen = screen.entries.length ? firstHolding(screen.entries, facts) : null;
    const fields = Object.assign({}, screen.today);
    if (chosen) {
        Object.keys(chosen.entry).forEach((key) => {
            if (key !== 'when') {
                fields[key] = chosen.entry[key];
            }
        });
    }
    return {index: chosen ? chosen.index : -1, fields: fields};
};

/**
 * The lines a screen shows, the room clock's times written out: a cell's text, or a sheet's title and lines.
 *
 * @param {Object} fields The fields (chooseFields()).
 * @param {Function} fill Text → the text with {time:name} written out.
 * @returns {string[]}
 */
export const screenLines = (fields, fill) => {
    const f = typeof fill === 'function' ? fill : (t) => t;
    if (fields.layout === 'sheet') {
        const lines = (Array.isArray(fields.lines) ? fields.lines : []).slice(0, MAX_LINES);
        return [textOf(f(textOf(fields.title)))].concat(lines.map((l) => textOf(f(textOf(l)))));
    }
    return [textOf(f(textOf(fields.text)))];
};

/**
 * The canvas size for a screen: about PX_PER_M a metre of its height, at most MAX_PX a side, its own shape.
 *
 * @param {number} w Width (m).
 * @param {number} h Height (m).
 * @returns {{width: number, height: number}}
 */
export const canvasSize = (w, h) => {
    let height = Math.min(MAX_PX, Math.round(h * PX_PER_M));
    let width = Math.round(height * w / h);
    if (width > MAX_PX) {
        width = MAX_PX;
        height = Math.round(MAX_PX * h / w);
    }
    return {width: Math.max(8, width), height: Math.max(8, height)};
};

/**
 * The canvas font for a screen's text.
 *
 * @param {string} font 'mono' or 'bold'.
 * @param {number} px Its height.
 * @returns {string}
 */
const fontOf = (font, px) => (font === 'mono' ? `${px}px "DejaVu Sans Mono", Menlo, Consolas, monospace`
    : `bold ${px}px "Helvetica Neue", Arial, sans-serif`);

/**
 * Write one line of text in a box, shrunk to fit its width.
 *
 * @param {CanvasRenderingContext2D} ctx The canvas.
 * @param {string} text The text.
 * @param {Object} box {x, y (its top), width, height, align, font, color}
 */
const writeLine = (ctx, text, box) => {
    if (!text) {
        return;
    }
    let px = Math.max(1, Math.round(box.height));
    ctx.font = fontOf(box.font, px);
    const measured = ctx.measureText(text).width;
    if (measured > box.width && measured > 0) {
        px = Math.max(1, Math.floor(px * box.width / measured));
        ctx.font = fontOf(box.font, px);
    }
    ctx.fillStyle = box.color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = box.align;
    let x = box.x;
    if (box.align === 'center') {
        x = box.x + box.width / 2;
    } else if (box.align === 'right') {
        x = box.x + box.width;
    }
    ctx.fillText(text, x, box.y + box.height / 2);
};

/**
 * Draw a screen: its background, then a cell's text (textheight and top: fractions of its height) or a sheet's title
 * and lines (n = lines + 2, lh = H / (n + 0.4); the title at 0.3 lh, 1.0 lh high; lines from 1.6 lh, one per lh, 0.66
 * lh high; from 7% of the width, at most 86% wide).
 *
 * @param {CanvasRenderingContext2D} ctx The canvas.
 * @param {number} width Its width (px).
 * @param {number} height Its height (px).
 * @param {string} bg The background colour.
 * @param {Object} fields What it shows (chooseFields()).
 * @param {string[]} lines Its lines (screenLines()).
 */
export const drawScreen = (ctx, width, height, bg, fields, lines) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    const color = colourOr(fields.color, '#ffffff');
    if (fields.layout === 'sheet') {
        const rows = lines.length - 1;
        const lh = height / (rows + 2 + 0.4);
        const x = width * 0.07;
        const w = width * 0.86;
        writeLine(ctx, lines[0], {x: x, y: 0.3 * lh, width: w, height: lh, align: 'left', font: 'bold',
            color: colourOr(fields.title_color, '#ffd24a')});
        lines.slice(1).forEach((line, k) => writeLine(ctx, line, {x: x, y: (1.6 + k) * lh, width: w, height: 0.66 * lh,
            align: 'left', font: fields.font === 'mono' ? 'mono' : 'bold', color: color}));
        return;
    }
    const th = fractionOr(fields.textheight, 0.6);
    const top = typeof fields.top === 'number' && fields.top >= 0 && fields.top < 1 ? fields.top : (1 - th) / 2;
    const align = ['left', 'center', 'right'].includes(fields.align) ? fields.align : 'center';
    writeLine(ctx, lines[0], {x: width * 0.04, y: top * height, width: width * 0.92, height: th * height, align: align,
        font: fields.font === 'mono' ? 'mono' : 'bold', color: color});
};

/**
 * What a text screen is drawn with.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} texture Its picture.
 * @returns {Object} THREE.Material.
 */
export const screenMaterial = (THREE, texture) => new THREE.MeshBasicMaterial({map: texture, toneMapped: false});

/**
 * The text screens of the room shown.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {parent (where the screens go when setRoom() names no other), makeCanvas(width, height) (optional:
 *     a canvas; else the page's), anisotropy (optional: the renderer's most)}
 * @returns {Object} {setRoom(doc, parent), update(facts, fill) → boolean (a screen was drawn again), list() → [{name, lines}],
 *     redraws() (how many times screens were drawn), dispose()}
 */
export const createTextScreens = (THREE, env) => {
    const makeCanvas = typeof env.makeCanvas === 'function' ? env.makeCanvas : (width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas;
    };
    let group = null;
    let shown = [];
    let drawn = 0;

    const clear = () => {
        shown.forEach((s) => {
            s.mesh.geometry.dispose();
            s.mesh.material.dispose();
            s.texture.dispose();
        });
        shown = [];
        if (group) {
            if (group.parent) {
                group.parent.remove(group);
            }
            group = null;
        }
    };

    return {
        /**
         * Put up the text screens of a room (the last room's go).
         *
         * @param {Object|null} doc The scene shown (null: none, a 360° photo).
         * @param {Object} [parent] Where they go: the room's root, whose frame their positions are in (env.parent when
         *     not given).
         */
        setRoom(doc, parent = env.parent) {
            clear();
            const list = screensOf(doc);
            if (!list.length) {
                return;
            }
            group = new THREE.Group();
            group.name = 'vrroom-textscreens';
            list.forEach((screen) => {
                const size = canvasSize(screen.size[0], screen.size[1]);
                const canvas = makeCanvas(size.width, size.height);
                const texture = new THREE.CanvasTexture(canvas);
                texture.colorSpace = THREE.SRGBColorSpace;
                if (env.anisotropy) {
                    texture.anisotropy = env.anisotropy;
                }
                const mesh = new THREE.Mesh(new THREE.PlaneGeometry(screen.size[0], screen.size[1]),
                    screenMaterial(THREE, texture));
                mesh.name = 'vrroom-textscreen-' + screen.name;
                mesh.position.set(screen.position[0], screen.position[1], screen.position[2]);
                mesh.rotation.y = screen.yaw * DEG;
                group.add(mesh);
                shown.push({screen: screen, canvas: canvas, texture: texture, mesh: mesh, key: null, lines: []});
            });
            if (parent) {
                group.userData.vrroomDims = 'room';
                parent.add(group);
            }
        },

        /**
         * Choose what each screen shows now, and draw again those whose choice or text changed.
         *
         * @param {Object} facts The condition facts now.
         * @param {Function} fill Text → the text with the room clock's times written out.
         * @returns {boolean} whether any was drawn
         */
        update(facts, fill) {
            let any = false;
            shown.forEach((s) => {
                const chosen = chooseFields(s.screen, facts);
                const lines = screenLines(chosen.fields, fill);
                const key = chosen.index + '|' + JSON.stringify(lines);
                if (key === s.key) {
                    return;
                }
                s.key = key;
                s.lines = lines;
                const ctx = s.canvas.getContext('2d');
                if (ctx) {
                    drawScreen(ctx, s.canvas.width, s.canvas.height, s.screen.bg, chosen.fields, lines);
                }
                s.texture.needsUpdate = true;
                drawn++;
                any = true;
            });
            return any;
        },

        /**
         * What each screen shows (the list view, tests).
         *
         * @returns {Object[]} [{name, lines}]
         */
        list() {
            return shown.map((s) => ({name: s.screen.name, lines: s.lines.slice()}));
        },

        /**
         * How many times a screen was drawn (tests: only on a change).
         *
         * @returns {number}
         */
        redraws() {
            return drawn;
        },

        /** Take the screens down and free their textures. */
        dispose() {
            clear();
        },
    };
};
