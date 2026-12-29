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
 * A card in the room: a plane with a canvas texture (text drawn with fillText, so no markup is ever interpreted) and its buttons,
 * each a plane of its own in front of it whose userData.vrroomPanelAction names what it does. The panels of a headset
 * (xrpanel.js) and the talks there (xrtalk.js) are such cards.
 *
 * @module     vrroomruntime_builtin/xrcard
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Inner padding of a panel (px). */
const PAD = 40;

/** Gap between elements (px). */
const GAP = 20;

/** Most lines of body text drawn on one panel. */
const MAX_BODY_LINES = 16;

/** Most lines of one choice label. */
const MAX_CHOICE_LINES = 2;

/** Height of an action button (px). */
const BUTTON_HEIGHT = 84;

/** Font stack for canvas text. */
const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Text styles: font size (px), weight, colour. */
export const STYLES = {
    title: {size: 46, weight: 'bold', colour: '#1d2125'},
    body: {size: 34, weight: 'normal', colour: '#1d2125'},
    // What somebody says, to be read by learners: a headset draws thin letters pale.
    line: {size: 34, weight: '600', colour: '#1d2125'},
    note: {size: 30, weight: 'normal', colour: '#495057'},
    // What the lesson says to the student beside what somebody says: as large, in a colour of its own.
    aside: {size: 34, weight: '600', colour: '#664d03'},
    hint: {size: 30, weight: 'normal', colour: '#664d03'},
    success: {size: 36, weight: 'bold', colour: '#0f5132'},
    warning: {size: 36, weight: 'bold', colour: '#664d03'},
    danger: {size: 36, weight: 'bold', colour: '#842029'},
};

/** Button looks. */
const LOOKS = {
    primary: {fill: '#0f6cbf', stroke: '#0f6cbf', text: '#ffffff'},
    secondary: {fill: '#e9ecef', stroke: '#adb5bd', text: '#1d2125'},
    choice: {fill: '#ffffff', stroke: '#adb5bd', text: '#1d2125'},
    selected: {fill: '#cfe2ff', stroke: '#0f6cbf', text: '#052c65'},
    disabled: {fill: '#e9ecef', stroke: '#dee2e6', text: '#6c757d'},
};

/** Line height factor. */
export const LINE = 1.3;

/** Width of the picture before a row's words, and the least height of a row (px). */
const PICTURE = {width: 132, height: 76};

/** Width and height of the button in the card's corner (px). */
const CORNER = 64;

/** How far the rim of a button that is pointed at stands out round it (px). */
const RIM = 11;

/** The colours of a card that is given none. */
const COLOURS = {back: 'rgba(248, 249, 250, 0.97)', border: '#495057', text: '', looks: {}};

/**
 * Whether the page is written right to left.
 *
 * @returns {boolean}
 */
const isRtl = () => document.documentElement.getAttribute('dir') === 'rtl';

/**
 * Canvas font string of a style.
 *
 * @param {Object} style A STYLES entry.
 * @returns {string}
 */
export const fontOf = (style) => `${style.weight} ${style.size}px ${FONT}`;

/**
 * Break text into lines that fit a width.
 *
 * Explicit line breaks are kept; a word wider than the width is split between characters.
 *
 * @param {CanvasRenderingContext2D} ctx Context with the font set.
 * @param {string} text Text.
 * @param {number} width Maximum line width (px).
 * @returns {string[]}
 */
export const wrapLines = (ctx, text, width) => {
    const lines = [];
    String(text).split('\n').forEach((paragraph) => {
        const words = paragraph.split(' ').filter((w) => w !== '');
        if (!words.length) {
            lines.push('');
            return;
        }
        let line = '';
        words.forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width <= width) {
                line = candidate;
                return;
            }
            if (line) {
                lines.push(line);
                line = '';
            }
            if (ctx.measureText(word).width <= width) {
                line = word;
                return;
            }
            let part = '';
            Array.from(word).forEach((char) => {
                if (ctx.measureText(part + char).width > width && part) {
                    lines.push(part);
                    part = '';
                }
                part += char;
            });
            line = part;
        });
        if (line) {
            lines.push(line);
        }
    });
    return lines;
};

/**
 * Keep at most max lines, ending the last kept line with an ellipsis when lines were dropped.
 *
 * @param {CanvasRenderingContext2D} ctx Context with the font set.
 * @param {string[]} lines Lines.
 * @param {number} max Maximum number of lines.
 * @param {number} width Line width (px).
 * @returns {string[]}
 */
const clampLines = (ctx, lines, max, width) => {
    if (lines.length <= max) {
        return lines;
    }
    const kept = lines.slice(0, max);
    let last = kept[max - 1];
    while (last && ctx.measureText(`${last}…`).width > width) {
        last = last.slice(0, -1);
    }
    kept[max - 1] = `${last}…`;
    return kept;
};

/**
 * Draw a rounded rectangle path.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Left.
 * @param {number} y Top.
 * @param {number} w Width.
 * @param {number} h Height.
 * @param {number} r Corner radius.
 */
const roundRect = (ctx, x, y, w, h, r) => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
};

/**
 * A card in the room.
 */
export class XrCard {
    /**
     * Constructor.
     *
     * @param {Object} THREE The three.js module.
     * @param {Object} [options] {width (px, 1024), metres (its width in the room, 0.9), density (canvas pixels to a pixel, 1),
     *     bodylines (most lines of its text, 16), choicelines (most of one choice, 2)}
     */
    constructor(THREE, options = {}) {
        this.THREE = THREE;
        this.width = options.width || 1024;
        this.metres = options.metres || 0.9;
        this.px = this.metres / this.width;
        this.density = options.density || 1;
        this.bodylines = options.bodylines || MAX_BODY_LINES;
        this.choicelines = options.choicelines || MAX_CHOICE_LINES;
        this.colours = COLOURS;
        this.group = new THREE.Group();
        this.meshes = [];
        this.targets = [];
        this.measure = document.createElement('canvas').getContext('2d');
        this.panelheight = 0;
    }

    /**
     * What a controller's hit means here.
     *
     * @param {Object} object3d The object the ray hit.
     * @returns {string|null} The button's action, 'panel' for the card itself, null for something else.
     */
    actionOf(object3d) {
        let action = null;
        for (let node = object3d; node; node = node.parent) {
            if (action === null && node.userData && typeof node.userData.vrroomPanelAction === 'string') {
                action = node.userData.vrroomPanelAction;
            }
            if (node === this.group) {
                return action || 'panel';
            }
        }
        return null;
    }

    /**
     * Lay out a card and create its meshes.
     *
     * @param {Object} card {title, corner (a button), paragraphs: [{text, style}], rows: [{draw(ctx, x, y, width, height) → a
     *     picture, text}], choices: [buttons], columns, buttons: []}
     */
    build(card) {
        const ctx = this.measure;
        const rtl = isRtl();
        const inner = this.width - 2 * PAD;
        const blocks = [];
        let y = PAD;

        if (card.title) {
            ctx.font = fontOf(STYLES.title);
            const room = card.corner ? inner - CORNER - GAP : inner;
            const lines = clampLines(ctx, wrapLines(ctx, card.title, room), 2, room);
            blocks.push({style: STYLES.title, lines: lines, y: y});
            y += lines.length * STYLES.title.size * LINE + GAP;
        }
        let budget = this.bodylines;
        (card.paragraphs || []).forEach((paragraph) => {
            if (!paragraph.text || budget <= 0) {
                return;
            }
            const style = STYLES[paragraph.style] || STYLES.body;
            ctx.font = fontOf(style);
            const lines = clampLines(ctx, wrapLines(ctx, paragraph.text, inner), budget, inner);
            budget -= lines.length;
            blocks.push({style: style, lines: lines, y: y});
            y += lines.length * style.size * LINE + GAP;
        });

        (card.rows || []).forEach((row) => {
            const wide = inner - PICTURE.width - GAP;
            ctx.font = fontOf(STYLES.body);
            const lines = clampLines(ctx, wrapLines(ctx, row.text, wide), this.choicelines, wide);
            const tall = lines.length * STYLES.body.size * LINE;
            const high = Math.max(PICTURE.height, tall);
            blocks.push({style: STYLES.body, lines: lines, y: y + (high - tall) / 2, indent: PICTURE.width + GAP,
                picture: {draw: row.draw, y: y + (high - PICTURE.height) / 2}});
            y += high + 10;
        });

        const rects = [];
        if (card.corner) {
            rects.push({button: card.corner, lines: [card.corner.label], x: rtl ? PAD : this.width - PAD - CORNER, y: PAD - 8,
                w: CORNER, h: CORNER});
        }
        const columns = Math.max(1, card.columns || 1);
        const across = (inner - (columns - 1) * GAP) / columns;
        const choices = (card.choices || []).map((choice) => {
            ctx.font = fontOf(STYLES.body);
            const lines = clampLines(ctx, wrapLines(ctx, choice.label, across - 2 * 28), this.choicelines, across - 2 * 28);
            return {button: choice, lines: lines, w: across, h: Math.round(lines.length * STYLES.body.size * LINE + 2 * 18)};
        });
        for (let first = 0; first < choices.length; first += columns) {
            const row = choices.slice(first, first + columns);
            const height = Math.max(...row.map((rect) => rect.h));
            const top = y;
            row.forEach((rect, at) => rects.push(Object.assign(rect, {x: PAD + (rtl ? columns - 1 - at : at) * (across + GAP),
                y: top, h: height})));
            y += height + 12;
        }
        if (card.choices && card.choices.length) {
            y += GAP - 12;
        }

        const buttons = card.buttons || [];
        if (buttons.length) {
            ctx.font = fontOf(STYLES.body);
            let x = 0;
            let row = [];
            const flush = () => {
                let left = rtl ? this.width - PAD : PAD;
                row.forEach((r) => {
                    r.x = rtl ? left - r.w : left;
                    r.y = y;
                    left += rtl ? -(r.w + GAP) : r.w + GAP;
                    rects.push(r);
                });
                y += BUTTON_HEIGHT + GAP;
                row = [];
                x = 0;
            };
            buttons.forEach((button) => {
                const lines = clampLines(ctx, wrapLines(ctx, button.label, inner - 2 * 30), 1, inner - 2 * 30);
                const w = Math.min(inner, Math.ceil(ctx.measureText(lines[0] || '').width) + 2 * 30);
                if (row.length && x + w > inner) {
                    flush();
                }
                row.push({button: button, lines: lines, w: w, h: BUTTON_HEIGHT});
                x += w + GAP;
            });
            flush();
            y -= GAP;
        }
        const height = Math.max(160, Math.ceil(y + PAD));
        this.panelheight = height;

        this.buildBackground(blocks, height, rtl);
        rects.forEach((rect) => this.buildButton(rect, height, rtl));
    }

    /**
     * A button's colours.
     *
     * @param {string} name A LOOKS key.
     * @returns {Object} {fill, stroke, text}
     */
    lookOf(name) {
        return (this.colours.looks || {})[name] || LOOKS[name] || LOOKS.secondary;
    }

    /**
     * Size a canvas for its place on the panel, and its context to draw in the panel's own pixels.
     *
     * @param {HTMLCanvasElement} canvas The canvas.
     * @param {number} w Width (px of the panel).
     * @param {number} h Height (px of the panel).
     * @returns {CanvasRenderingContext2D}
     */
    canvasFor(canvas, w, h) {
        canvas.width = w * this.density;
        canvas.height = h * this.density;
        const ctx = canvas.getContext('2d');
        if (this.density !== 1) {
            ctx.scale(this.density, this.density);
        }
        return ctx;
    }

    /**
     * Create the panel plane with its text.
     *
     * @param {Object[]} blocks Text blocks {style, lines, y}.
     * @param {number} height Canvas height (px).
     * @param {boolean} rtl Right to left.
     */
    buildBackground(blocks, height, rtl) {
        const canvas = document.createElement('canvas');
        const ctx = this.canvasFor(canvas, this.width, height);
        ctx.direction = rtl ? 'rtl' : 'ltr';
        roundRect(ctx, 2, 2, this.width - 4, height - 4, 28);
        ctx.fillStyle = this.colours.back;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = this.colours.border;
        ctx.stroke();
        ctx.textBaseline = 'top';
        ctx.textAlign = rtl ? 'right' : 'left';
        const x = rtl ? this.width - PAD : PAD;
        blocks.forEach((block) => {
            ctx.font = fontOf(block.style);
            ctx.fillStyle = this.colours.text || block.style.colour;
            const inset = (rtl ? -1 : 1) * (block.indent || 0);
            block.lines.forEach((line, index) => {
                ctx.fillText(line, x + inset, block.y + index * block.style.size * LINE);
            });
            if (block.picture) {
                block.picture.draw(ctx, rtl ? x - PICTURE.width : x, block.picture.y, PICTURE.width, PICTURE.height);
            }
        });
        const mesh = this.planeMesh(canvas, this.width, height, 1000);
        mesh.userData.vrroomPanelAction = 'panel';
        this.group.add(mesh);
        this.meshes.push(mesh);
        this.targets.push(mesh);
    }

    /**
     * Create one button plane in front of the panel.
     *
     * @param {Object} rect {button: {action, label, look}, lines, x, y, w, h} in panel pixels.
     * @param {number} height Panel canvas height (px).
     * @param {boolean} rtl Right to left.
     */
    buildButton(rect, height, rtl) {
        const look = this.lookOf(rect.button.look);
        const canvas = document.createElement('canvas');
        const wide = Math.max(2, Math.round(rect.w));
        const high = Math.max(2, Math.round(rect.h));
        const ctx = this.canvasFor(canvas, wide, high);
        ctx.direction = rtl ? 'rtl' : 'ltr';
        roundRect(ctx, 3, 3, wide - 6, high - 6, 16);
        ctx.fillStyle = look.fill;
        ctx.fill();
        ctx.lineWidth = rect.button.selected ? 6 : 3;
        ctx.strokeStyle = look.stroke;
        ctx.stroke();
        ctx.font = fontOf(STYLES.body);
        ctx.fillStyle = look.text;
        ctx.textBaseline = 'middle';
        const isChoice = rect.button.action.startsWith('choice:');
        let x = wide / 2;
        if (isChoice) {
            ctx.textAlign = rtl ? 'right' : 'left';
            x = rtl ? wide - 28 : 28;
        } else {
            ctx.textAlign = 'center';
        }
        const lineheight = STYLES.body.size * LINE;
        const top = high / 2 - ((rect.lines.length - 1) * lineheight) / 2;
        rect.lines.forEach((line, index) => {
            ctx.fillText(line, x, top + index * lineheight);
        });
        const mesh = this.planeMesh(canvas, wide, high, 1001);
        mesh.position.set(
            (rect.x + rect.w / 2 - this.width / 2) * this.px,
            (height / 2 - (rect.y + rect.h / 2)) * this.px,
            0.004
        );
        mesh.userData.vrroomPanelAction = rect.button.action;
        mesh.name = `vrroom-xr-panel-${rect.button.action}`;
        this.group.add(mesh);
        this.meshes.push(mesh);
        this.targets.push(mesh);
    }

    /**
     * A plane showing a canvas, drawn over the room so walls never cut through the panel.
     *
     * @param {HTMLCanvasElement} canvas The canvas.
     * @param {number} w Width (px).
     * @param {number} h Height (px).
     * @param {number} order Render order.
     * @returns {Object} THREE.Mesh
     */
    planeMesh(canvas, w, h, order) {
        const THREE = this.THREE;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * this.px, h * this.px), material);
        mesh.renderOrder = order;
        return mesh;
    }

    /**
     * Light up the buttons that are pointed at, and no other: a rim round them, dark and yellow as the page's focus.
     *
     * @param {Object[]} objects What the rays hit.
     */
    point(objects) {
        const actions = objects.map((object) => this.actionOf(object)).filter((action) => action && action !== 'panel');
        this.targets.forEach((mesh) => {
            const action = mesh.userData.vrroomPanelAction;
            const lit = actions.includes(action);
            if (lit && !mesh.userData.vrroomPanelRim) {
                mesh.userData.vrroomPanelRim = this.buildRim(mesh, action);
            }
            if (mesh.userData.vrroomPanelRim) {
                mesh.userData.vrroomPanelRim.visible = lit;
            }
        });
    }

    /**
     * The rim of a button, behind it.
     *
     * @param {Object} button Its mesh.
     * @param {string} action Its action.
     * @returns {Object} THREE.Mesh
     */
    buildRim(button, action) {
        const {width, height} = button.geometry.parameters;
        const wide = Math.round(width / this.px) + 2 * RIM;
        const high = Math.round(height / this.px) + 2 * RIM;
        const canvas = document.createElement('canvas');
        const ctx = this.canvasFor(canvas, wide, high);
        roundRect(ctx, 0, 0, wide, high, 16 + RIM);
        ctx.fillStyle = '#1d2125';
        ctx.fill();
        roundRect(ctx, 5, 5, wide - 10, high - 10, 16 + RIM - 5);
        ctx.fillStyle = '#ffc107';
        ctx.fill();
        const rim = this.planeMesh(canvas, wide, high, 1000.5);
        rim.position.copy(button.position);
        rim.position.z -= 0.002;
        rim.userData.vrroomPanelLit = action;
        this.group.add(rim);
        this.meshes.push(rim);
        return rim;
    }

    /**
     * Remove and dispose the current meshes.
     */
    clearMeshes() {
        this.meshes.forEach((mesh) => {
            this.group.remove(mesh);
            if (mesh.material) {
                if (mesh.material.map) {
                    mesh.material.map.dispose();
                }
                mesh.material.dispose();
            }
            if (mesh.geometry) {
                mesh.geometry.dispose();
            }
        });
        this.meshes = [];
        this.targets = [];
    }
}
