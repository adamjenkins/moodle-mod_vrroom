// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.


/**
 * Painting on the walls and the floor in the room editor's 3D view: the bar of tools (spray can, chalk, brush, marker),
 * colours and thicknesses, and what the pointer does while it is open. A line drawn becomes one undoable step; lines on
 * one surface go on one painting (a thing of kind "paint", vrroomruntime_builtin/paint) until Done, another surface, or
 * the painting is full. A ready-made mark or a word is put down with one press, each a painting of its own; an arrow is
 * pulled the way it is to point. A picture of the teacher's own is put down as a mark is. On an uneven wall a painting takes
 * the wall's relief (reliefOf()).
 *
 * The view stays where the teacher put it: painting takes the first button and one finger only, and "Look round" gives
 * them back to the view.
 *
 * @module     mod_vrroom/editor_paint-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getString, getStrings} from 'core/str';
import {disposeTree} from 'vrroomruntime_builtin/scenebuilder';
import {HIGH, LIMITS, SIZES, THICK, TOOLS, WIDE, downOn, lineAt, linesOf, paintMesh, pictureSheet, pointCount, sheetOf, simplify}
    from 'vrroomruntime_builtin/paint';
import {MARKS, markStrokes} from 'vrroomruntime_builtin/paintmarks';
import {findRef, findScene, getCollection} from 'mod_vrroom/editor_model-lazy';

/** How far two surfaces' directions (cosine) and planes (m) may differ and still be one surface to paint on. */
const SAMEWAY = 0.985;
const SAMEPLANE = 0.03;

/** How far from the painted plane the room's surface may be under the pointer (m): beyond it there is no wall there. */
const OFFPLANE = 0.12;

/** How far outside the room's bounds one can still paint (m): the yard's fence, not the sky or the hills round it. */
const OUTSIDE = 30;

/** The same on an uneven wall, for a painting that has its relief. */
const UNEVEN = Object.freeze({way: 0.6, plane: 0.3, off: 0.3});

/** A wall is even when this share of it lies this near its painting's plane (mm): a poster on it does not make it uneven. */
const EVEN = Object.freeze({share: 0.7, near: 8});

/** How far apart a relief's points are about (mm). */
const RELIEFSTEP = 130;

/** A step in the wall deeper than this (mm) tears what is read as one, a word or a picture: that stays in one plane there. */
const DEEPSTEP = 50;

/** Farthest a new line's points may be from a painting's middle for the line to go on it (mm). */
const NEAR = 6000;

/** The least light paint is drawn with: something of it shows in the darkest corner. */
const LEASTLIGHT = 0.04;

/** The modes that put something down with one press. */
const PUTTING = ['mark', 'word', 'picture'];

/** The marks that point somewhere: pressed and pulled, they turn that way; and how far they are pulled first (m). */
const POINTING = ['arrow', 'footprints'];
const PULL = 0.08;

/** Which way a mark that points does so as it is made (radians: an arrow to the right, footprints up). */
const POINTSTO = {arrow: 0, footprints: Math.PI / 2};

/** Degrees to radians. */
const DEG = Math.PI / 180;

/**
 * A number between two others.
 *
 * @param {number} value Value.
 * @param {number} least Least.
 * @param {number} most Most.
 * @returns {number}
 */
const between = (value, least, most) => Math.min(most, Math.max(least, value));

/**
 * A rotation as a scene stores a painting's.
 *
 * @param {Object} e THREE.Euler
 * @returns {number[]} degrees, 3 decimals
 */
const degrees = (e) => [e.x, e.y, e.z].map((v) => Math.round(v / DEG * 1000) / 1000 + 0);

/**
 * How a painting lies on a surface: facing out of it, upright on a wall; on a floor its top is away from the viewer, on a
 * ceiling, which one sees with its near side up, towards them.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} normal THREE.Vector3 out of the surface.
 * @param {Object} ahead THREE.Vector3 the way the viewer looks.
 * @returns {number[]} rotation (degrees, three.js XYZ, 3 decimals)
 */
export const rotationOn = (THREE, normal, ahead) => {
    const z = normal.clone().normalize();
    const up = Math.abs(z.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : ahead.clone().multiplyScalar(Math.sign(z.y));
    let y = up.addScaledVector(z, -up.dot(z));
    if (y.lengthSq() < 1e-6) {
        y = new THREE.Vector3(0, 0, -1).addScaledVector(z, z.z);
    }
    y.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    return degrees(new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'XYZ'));
};

/**
 * A painting's rotation turned on its wall.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number[]} rotation As rotationOn() gives.
 * @param {number} angle Radians, anticlockwise as one looks at the wall.
 * @returns {number[]}
 */
export const turned = (THREE, rotation, angle) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map((v) => v * DEG), 'XYZ'));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle));
    return degrees(new THREE.Euler().setFromQuaternion(q, 'XYZ'));
};

/**
 * Where a painting is in the room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item {position, rotation (degrees)}
 * @returns {Object} THREE.Matrix4
 */
export const frameOf = (THREE, item) => new THREE.Matrix4().compose(
    new THREE.Vector3(...item.position.map(Number)),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotation.map((v) => Number(v) * DEG), 'XYZ')),
    new THREE.Vector3(1, 1, 1));

/**
 * Whether a point is where one can paint: in the room or near it. The sky and the far scenery are surfaces too, and paint
 * there was a speck nobody could find again (the first real use, 2026-12-23: an arrow 240 m off).
 *
 * @param {Object} point {x, z} in the room (m).
 * @param {Object|null} bounds The room's {min, max}, [x, y, z] each; null or none: anywhere
 * @returns {boolean}
 */
export const canPaintAt = (point, bounds) => !bounds || !Array.isArray(bounds.min) || !Array.isArray(bounds.max) ||
    [[point.x, 0], [point.z, 2]].every(([v, axis]) => v >= bounds.min[axis] - OUTSIDE && v <= bounds.max[axis] + OUTSIDE);

/**
 * Whether a line begun at a surface point can go on a painting: the same surface, near enough, and room left on it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|null} item The painting.
 * @param {Object} hit {point, normal} THREE.Vector3 each.
 * @returns {boolean}
 */
export const goesOn = (THREE, item, hit) => {
    if (!item || item.kind !== 'paint' || !Array.isArray(item.lines) || linesOf(item).length >= LIMITS.lines ||
        pointCount(item) >= LIMITS.points * 0.9) {
        return false;
    }
    const frame = frameOf(THREE, item);
    const out = new THREE.Vector3().setFromMatrixColumn(frame, 2);
    const p = hit.point.clone().applyMatrix4(frame.clone().invert());
    const [way, plane] = item.relief ? [UNEVEN.way, UNEVEN.plane] : [SAMEWAY, SAMEPLANE];
    return out.dot(hit.normal) > way && Math.abs(p.z) < plane && Math.hypot(p.x, p.y) * 1000 < NEAR;
};

/**
 * How far out of a painting's plane its wall is, point by point.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item {position, rotation}
 * @param {Object} box {left, right, bottom, top} (mm on the painting)
 * @param {number} cols Points across.
 * @param {number} rows Points down.
 * @param {Function} probe (point, out) → how far out along the direction out from the point (THREE.Vector3 each, in the
 *     room) the wall is (m), or null where there is none near
 * @returns {number[]} whole mm, row by row from the top; LIMITS.nowall for none
 */
const measured = (THREE, item, box, cols, rows, probe) => {
    const frame = frameOf(THREE, item);
    const out = new THREE.Vector3().setFromMatrixColumn(frame, 2);
    return Array.from({length: cols * rows}, (_, k) => {
        const x = box.left + (box.right - box.left) * (k % cols) / (cols - 1);
        const y = box.top + (box.bottom - box.top) * Math.floor(k / cols) / (rows - 1);
        const off = probe(new THREE.Vector3(x / 1000, y / 1000, 0).applyMatrix4(frame), out);
        const mm = off === null ? LIMITS.nowall : Math.round(off * 1000) + 0;
        return Math.abs(mm) > LIMITS.reliefdeep ? LIMITS.nowall : mm;
    });
};

/**
 * Whether a wall is even, by points measured on it.
 *
 * @param {number[]} z measured().
 * @returns {boolean}
 */
const even = (z) => z.filter((v) => Math.abs(v) <= EVEN.near).length >= z.length * EVEN.share;

/**
 * Whether the wall goes back or comes out in one deep step under a painting (a window's recess), not bit by bit (a pillar).
 *
 * @param {Object} relief {cols, rows, box, z}, as reliefOf() makes it.
 * @param {Function} depth (x, y) (mm on the painting) → how far out the wall is there (mm), LIMITS.nowall for none
 * @returns {boolean}
 */
const deepStep = (relief, depth) => {
    const {cols, rows, box, z} = relief;
    const at = (k) => [box[0] + (box[2] - box[0]) * (k % cols) / (cols - 1),
        box[3] + (box[1] - box[3]) * Math.floor(k / cols) / (rows - 1), z[k]];
    const deep = (a, b) => a[2] !== LIMITS.nowall && b[2] !== LIMITS.nowall && Math.abs(a[2] - b[2]) > DEEPSTEP;
    const step = (a, b) => {
        // Nearer and nearer to where it goes deep: on a slope the two ends come together, at a step they do not.
        let [from, to] = [a, b];
        for (let k = 0; k < 4 && deep(from, to); k++) {
            const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
            const middle = [x, y, depth(x, y)];
            if (middle[2] === LIMITS.nowall) {
                return false;
            }
            [from, to] = Math.abs(from[2] - middle[2]) > Math.abs(middle[2] - to[2]) ? [from, middle] : [middle, to];
        }
        return deep(from, to);
    };
    return z.some((v, k) => (k % cols < cols - 1 && step(at(k), at(k + 1))) || (k + cols < z.length && step(at(k), at(k + cols))));
};

/**
 * The relief of the wall under a painting. What is read as one (a mark, a word, a picture) stays in one plane over a deep
 * step, in front of all of it; lines drawn by hand go where the hand went.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item The painting.
 * @param {Object|null} image Its picture, or {width, height} as it has them, for a painting that is one.
 * @param {Function} probe As measured() takes it.
 * @returns {Object|null} {cols, rows, box, z}, or null on an even wall or on something much smaller than it
 */
export const reliefOf = (THREE, item, image, probe) => {
    const sheet = image ? pictureSheet(item, image) : sheetOf(linesOf(item), downOn(item.rotation));
    if (!sheet || even(measured(THREE, item, sheet, 5, 5, probe))) {
        return null;
    }
    const box = {left: Math.floor(sheet.left), bottom: Math.floor(sheet.bottom), right: Math.ceil(sheet.right),
        top: Math.ceil(sheet.top)};
    const count = (size) => between(Math.round(size / RELIEFSTEP) + 1, 3, LIMITS.reliefside);
    const [cols, rows] = [count(box.right - box.left), count(box.top - box.bottom)];
    const z = measured(THREE, item, box, cols, rows, probe);
    const walls = z.filter((v) => v !== LIMITS.nowall);
    // On something small (a crystal, a rail) hardly any of it has a wall: flat it is seen, laid on that it would be gone.
    if (walls.length < z.length / 2) {
        return null;
    }
    const relief = {cols: cols, rows: rows, box: [box.left, box.bottom, box.right, box.top], z: z};
    if (!Array.isArray(item.lines) && deepStep(relief, (x, y) => measured(THREE, item, {left: x, right: x, bottom: y, top: y},
        2, 2, probe)[0])) {
        const front = Math.max(...walls);
        relief.z = z.map((v) => (v === LIMITS.nowall ? v : front));
    }
    return relief;
};

/**
 * Give a painting the relief of the wall it is on, or take it away on an even one (changes it).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item The painting.
 * @param {Object|null} image As reliefOf() takes it.
 * @param {Function} probe As measured() takes it.
 */
export const layOn = (THREE, item, image, probe) => {
    const relief = reliefOf(THREE, item, image, probe);
    if (relief) {
        item.relief = relief;
    } else {
        delete item.relief;
    }
};

/**
 * Room points as a painting's whole millimetres, as few as the line needs.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item {position, rotation}
 * @param {Object[]} points THREE.Vector3 each, in the room.
 * @param {number} size The line's thickness (mm); 0 to keep every point.
 * @returns {number[]} [x, y, x, y, ...]
 */
export const pointsOn = (THREE, item, points, size = 0) => {
    const inverse = frameOf(THREE, item).invert();
    const list = points.map((point) => {
        const p = point.clone().applyMatrix4(inverse);
        return [p.x, p.y].map((v) => between(Math.round(v * 1000), -LIMITS.reach, LIMITS.reach) + 0);
    });
    return (size ? simplify(list, Math.max(1.5, size * 0.04)) : list).flat();
};

/**
 * A new painting with its handle in the middle of its lines rather than where the first began (changes both).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} fresh {position, rotation}
 * @param {Object[]} lines Its lines.
 */
export const centre = (THREE, fresh, lines) => {
    const middle = [0, 1].map((axis) => {
        const values = lines.flatMap((line) => line.points.filter((v, i) => i % 2 === axis));
        return Math.round((Math.min(...values) + Math.max(...values)) / 2);
    });
    const at = new THREE.Vector3(middle[0] / 1000, middle[1] / 1000, 0).applyMatrix4(frameOf(THREE, fresh));
    fresh.position = at.toArray().map((v) => Math.round(v * 1000) / 1000 + 0);
    lines.forEach((line) => {
        line.points = line.points.map((v, i) => between(v - middle[i % 2], -LIMITS.reach, LIMITS.reach) + 0);
    });
};

/**
 * Add a line to a room: on a painting it goes on, or as a new one (changes the draft).
 *
 * @param {Object} scene The room (of a draft document).
 * @param {string|null} id The painting it goes on.
 * @param {Object} fresh The new painting if it goes on none: {id, name, position, rotation, light, unlit}.
 * @param {Object} line The line.
 * @returns {string|null} The painting's id, or null when the room has no room for another
 */
export const addLine = (scene, id, fresh, line) => {
    const items = getCollection(scene, 'interactable');
    const item = id ? items.find((i) => i && i.id === id && i.kind === 'paint') : null;
    if (item) {
        item.lines.push(line);
        return item.id;
    }
    if (items.filter((i) => i && i.kind === 'paint').length >= LIMITS.paintings) {
        return null;
    }
    items.push({id: fresh.id, kind: 'paint', name: fresh.name, position: fresh.position, rotation: fresh.rotation,
        light: fresh.light, unlit: fresh.unlit, lines: [line]});
    return fresh.id;
};

/**
 * Put a mark or a word in a room (changes the draft).
 *
 * @param {Object} scene The room (of a draft document).
 * @param {Object} made The painting.
 * @returns {boolean} false when the room has no room for another
 */
export const addMade = (scene, made) => {
    const items = getCollection(scene, 'interactable');
    if (items.filter((i) => i && i.kind === 'paint').length >= LIMITS.paintings) {
        return false;
    }
    items.push(made);
    return true;
};

/**
 * Rub out one line of a painting; the painting goes with its last line, a mark or a word at once (changes the draft).
 *
 * @param {Object} scene The room (of a draft document).
 * @param {string} id The painting.
 * @param {number} index The line.
 * @returns {boolean} Whether there was one.
 */
export const rubOut = (scene, id, index) => {
    const items = getCollection(scene, 'interactable');
    const at = items.findIndex((i) => i && i.id === id && i.kind === 'paint');
    if (at >= 0 && !Array.isArray(items[at].lines)) {
        items.splice(at, 1);
        return true;
    }
    if (at < 0 || index < 0 || index >= items[at].lines.length) {
        return false;
    }
    items[at].lines.splice(index, 1);
    if (!items[at].lines.length) {
        items.splice(at, 1);
    }
    return true;
};

/**
 * One colour of a texture's picture.
 *
 * @param {Object} texture THREE.Texture.
 * @param {Object} uv {x, y}
 * @returns {number|null} Its brightest channel, linear 0..1, or null when it cannot be read
 */
const brightness = (texture, uv) => {
    try {
        const image = texture.image;
        const [w, h] = [image.width, image.height];
        const wrap = (v) => v - Math.floor(v);
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');
        const v = texture.flipY ? 1 - wrap(uv.y) : wrap(uv.y);
        ctx.drawImage(image, -Math.min(w - 1, Math.floor(wrap(uv.x) * w)), -Math.min(h - 1, Math.floor(v * h)));
        const most = Math.max(...Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)) / 255;
        return most <= 0.04045 ? most / 12.92 : Math.pow((most + 0.055) / 1.055, 2.4);
    } catch (e) {
        return null;
    }
};

/**
 * How much of the room's light a surface takes at a point: rooms keep their shadows in the surfaces' own colours, or in a
 * light map, and paint on a dark wall must be as dark.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} hit An intersection of THREE.Raycaster.
 * @returns {Object} {light (0..1), unlit (whether the surface is drawn without the room's lights)}
 */
export const lightAt = (THREE, hit) => {
    const mesh = hit.object;
    const all = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const material = all[(hit.face && hit.face.materialIndex) || 0] || all[0] || {};
    const attributes = mesh.geometry.attributes;
    const corners = hit.face ? [hit.face.a, hit.face.b, hit.face.c] : [];
    const shares = hit.barycoord ? [hit.barycoord.x, hit.barycoord.y, hit.barycoord.z] : [1 / 3, 1 / 3, 1 / 3];
    const blend = (attribute, part) => corners.reduce((sum, corner, k) => sum + attribute[part](corner) * shares[k], 0);
    let light = 1;
    if (material.vertexColors && attributes.color && corners.length) {
        light *= Math.max(...['getX', 'getY', 'getZ'].map((part) => blend(attributes.color, part)));
    }
    const map = material.isMeshBasicMaterial ? material.lightMap : null;
    const uv = map ? attributes[map.channel ? 'uv' + map.channel : 'uv'] : null;
    if (uv && corners.length) {
        const seen = brightness(map, {x: blend(uv, 'getX'), y: blend(uv, 'getY')});
        light *= seen === null ? 1 : seen * material.lightMapIntensity / Math.PI;
    }
    return {light: Math.round(between(light, LEASTLIGHT, 1) * 100) / 100, unlit: !!material.isMeshBasicMaterial};
};

/**
 * The button of a mark, with the mark on it.
 *
 * @param {string} mark One of MARKS.
 * @param {string} name What it is called.
 * @returns {HTMLButtonElement}
 */
const markButton = (mark, name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vrroom-paint-size';
    button.dataset.paintMark = mark;
    button.title = name;
    button.setAttribute('aria-label', name);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '-0.6 -0.6 1.2 1.2');
    svg.setAttribute('aria-hidden', 'true');
    markStrokes(mark).forEach((stroke) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M' + stroke.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L'));
        svg.append(path);
    });
    button.append(svg);
    return button;
};

/**
 * Start the painting mode of a 3D view (closed until start()).
 *
 * @param {Object} env {THREE, stage, canvas, camera, model, scene3 (THREE.Scene the line being drawn is shown in),
 *     surface(ndc) → an intersection with a world normal ({point, normal, object, face, ...}) or null, ray(ndc) → THREE.Ray,
 *     paintAt(ndc) → {id, point (THREE.Vector3)} or null, probe(point, out) as measured() takes it, choosePicture(button) →
 *     a promise of {file, url, name} or null, ndcOf(x, y), settled() → a promise of the document drawn,
 *     onChange(on), showMessage({key, component, param})}
 * @returns {Object} {start(), stop(), isOn(), destroy()}
 */
export const init = (env) => {
    const {THREE, stage, canvas, model} = env;
    const bar = stage.querySelector('[data-region="vrroom-editor-paint"]');
    const state = {on: false, mode: 'draw', tool: 'spray', colour: '#d3202f', size: 1, mark: MARKS[0], picture: null, folded: false,
        item: null, scene: null};
    const wordfield = bar ? bar.querySelector('[data-region="vrroom-editor-paint-word"]') : null;
    // The names of the marks, once they have come (a figure is its own name).
    const names = Object.fromEntries(MARKS.map((mark) => [mark, mark.replace('figure', '')]));
    // The line being drawn: {id (pointer), hit, frame ({position, rotation}), light, plane, parts (lists of points)}.
    let line = null;
    // The mark or word being put down: {pointer, item, hit, plane, flat (its rotation before it was turned)}.
    let put = null;
    let ghost = null;
    let waiting = false;
    let shown = [];
    let work = Promise.resolve();
    const group = new THREE.Group();
    env.scene3.add(group);

    const currentItem = () => (state.item && model.getActiveScene() && model.getActiveScene().id === state.scene
        ? findRef(model.getDocument(), {scene: state.scene, kind: 'interactable', id: state.item}) : null);

    const sizeNow = () => SIZES[state.tool][state.size];

    /** Show on the bar what is chosen. */
    const refresh = () => {
        if (!bar) {
            return;
        }
        bar.classList.toggle('d-none', !state.on);
        const press = (name, value) => bar.querySelectorAll(`[data-paint-${name}]`).forEach((button) => {
            button.setAttribute('aria-pressed', String(button.getAttribute(`data-paint-${name}`) === String(value)));
        });
        press('tool', state.tool);
        press('size', state.size);
        press('mode', state.mode);
        press('mark', state.mark);
        bar.querySelectorAll('[data-paint-for]').forEach((row) => row.classList.toggle('d-none',
            row.dataset.paintFor !== state.mode || (state.folded && row.dataset.paintFor === 'mark')));
        press('colour', state.colour);
        const own = bar.querySelector('[data-region="vrroom-editor-paint-own"]');
        const listed = !!bar.querySelector(`[data-paint-colour="${state.colour}"]`);
        if (own) {
            own.closest('label').classList.toggle('vrroom-paint-chosen', !listed);
            if (!listed) {
                own.value = state.colour;
            }
        }
        [['undo', model.canUndo()], ['redo', model.canRedo()]].forEach(([name, can]) => {
            const button = bar.querySelector(`[data-paint-do="${name}"]`);
            if (button) {
                button.disabled = !can;
            }
        });
        canvas.classList.toggle('vrroom-editor-painting', state.on && state.mode !== 'look');
        stage.classList.toggle('vrroom-editor-paintopen', state.on);
    };

    /**
     * Take the shown lines off the wall, the newest few kept so that their shader is not made afresh.
     *
     * @param {number} keep How many.
     */
    const clearShown = (keep) => {
        while (shown.length > keep) {
            const mesh = shown.shift();
            group.remove(mesh);
            disposeTree(mesh);
        }
    };

    /**
     * A part of the drawn line, on its painting.
     *
     * @param {Object} drawn The drawn line.
     * @param {Object[]} points THREE.Vector3 each.
     * @param {boolean} last Whether it is to be stored (as few points as it needs), not only shown.
     * @returns {Object}
     */
    const lineOn = (drawn, points, last) => ({tool: drawn.tool, colour: drawn.colour, size: drawn.size, seed: drawn.seed,
        points: pointsOn(THREE, drawn.item, points, last ? drawn.size : 0)});

    /** Show the line being drawn, or the mark being put down or about to be, at most once a frame. */
    const show = () => {
        waiting = false;
        const item = line ? Object.assign({}, line.item, {lines: line.parts.filter((part) => part.length)
            .map((part) => lineOn(line, part, false))}) : (put && put.item) || ghost;
        const mesh = item ? paintMesh(THREE, item, {image: item.file && state.picture ? state.picture.image : null}) : null;
        if (!mesh) {
            return;
        }
        if (line && line.uneven) {
            // Its relief is measured when it is done: until then the wall's humps must not hide it.
            mesh.material.depthTest = false;
        }
        shown.forEach((old) => {
            old.visible = false;
        });
        if (!line && !put) {
            // Where the next press would put it.
            mesh.material.opacity = 0.5;
        }
        const holder = new THREE.Group();
        holder.applyMatrix4(frameOf(THREE, item));
        holder.add(mesh);
        group.add(holder);
        shown.push(holder);
        clearShown(2);
    };

    const showSoon = () => {
        if (!waiting) {
            waiting = true;
            window.requestAnimationFrame(show);
        }
    };

    /**
     * The pointer moved on with a line: the points of the painted surface under it.
     *
     * @param {Object} ndc THREE.Vector2
     */
    const addPoint = (ndc) => {
        const ray = env.ray(ndc);
        const point = ray.intersectPlane(line.plane, new THREE.Vector3());
        const part = line.parts[line.parts.length - 1];
        const under = point ? env.surface(ndc) : null;
        if (!under || Math.abs(line.plane.distanceToPoint(under.point)) > (line.uneven ? UNEVEN.off : OFFPLANE)) {
            // Off the wall's edge, or something stands before it: the line goes on where the wall does.
            if (part.length) {
                line.parts.push([]);
            }
            return;
        }
        const last = part[part.length - 1];
        if (!last || last.distanceTo(point) > 0.004) {
            part.push(point);
        }
    };

    /** Store the drawn line, as one step to undo. */
    const commit = () => {
        const done = line;
        const parts = done.parts.filter((part) => part.length);
        const sceneid = done.scene;
        const lines = parts.map((part) => lineOn(done, part, true));
        line = null;
        if (!lines.length) {
            return;
        }
        let label = '';
        work = work.then(() => getStrings(['editoraddpaint', 'editorchange_paint'].map((key) => ({key: key,
            component: 'mod_vrroom'})))).then(([kind, change]) => {
            label = change;
            const scene = findScene(model.getDocument(), sceneid);
            const count = (scene && Array.isArray(scene.interactables) ? scene.interactables : [])
                .filter((i) => i && i.kind === 'paint').length;
            return getString('editornewname', 'mod_vrroom', {kind: kind, number: count + 1});
        }).then((name) => {
            let id = done.item.id;
            const fresh = Object.assign({}, done.item, {id: id || model.newId('pa'), name: name});
            if (!id) {
                centre(THREE, fresh, lines);
            }
            let full = false;
            model.transact(label, (draft) => {
                const scene = findScene(draft, sceneid);
                if (!scene) {
                    return false;
                }
                lines.forEach((one) => {
                    id = addLine(scene, id, fresh, one);
                    full = full || id === null;
                });
                const painted = full ? null : scene.interactables.find((i) => i.id === id);
                if (painted) {
                    layOn(THREE, painted, null, env.probe);
                }
                return !full;
            });
            if (full) {
                env.showMessage({key: 'editorpainttoomany', component: 'mod_vrroom', param: LIMITS.paintings});
            } else {
                state.item = id;
                state.scene = sceneid;
            }
            return env.settled();
        }).then(() => {
            if (!line) {
                clearShown(0);
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Begin a line where the pointer went down.
     *
     * @param {PointerEvent} e Event.
     * @param {Object} hit env.surface().
     */
    const begin = (e, hit) => {
        const scene = model.getActiveScene();
        const going = currentItem();
        let item = going && goesOn(THREE, going, hit) ? going : null;
        if (!item) {
            const ahead = new THREE.Vector3();
            env.camera.getWorldDirection(ahead);
            item = Object.assign({id: null, position: hit.point.toArray().map((v) => Math.round(v * 1000) / 1000 + 0),
                rotation: rotationOn(THREE, hit.normal, ahead)}, lightAt(THREE, hit));
        }
        const about = {left: -250, right: 250, bottom: -250, top: 250};
        const here = {position: hit.point.toArray(), rotation: item.rotation};
        line = {uneven: !!item.relief || !even(measured(THREE, here, about, 3, 3, env.probe)),
            pointer: e.pointerId, scene: scene.id, item: item, tool: state.tool, colour: state.colour, size: sizeNow(),
            seed: newSeed(), parts: [[hit.point.clone()]],
            plane: new THREE.Plane().setFromNormalAndCoplanarPoint(hit.normal, hit.point)};
        showSoon();
    };

    const lookingWay = () => {
        const ahead = new THREE.Vector3();
        env.camera.getWorldDirection(ahead);
        return ahead;
    };

    /**
     * The mark, the word or the picture chosen, at a place on a surface.
     *
     * @param {Object} hit env.surface().
     * @param {number} seed Its speckles and drips.
     * @returns {Object|null} The painting without an id and a name; null without a word or a picture
     */
    const madeAt = (hit, seed) => {
        if (state.mode === 'picture') {
            return state.picture ? Object.assign({kind: 'paint', position: hit.point.toArray()
                .map((v) => Math.round(v * 1000) / 1000 + 0), rotation: rotationOn(THREE, hit.normal, lookingWay())},
            lightAt(THREE, hit), {file: state.picture.file, tool: state.tool, wide: WIDE[state.size], cutout: true,
                seed: seed}) : null;
        }
        const word = state.mode === 'word';
        const text = word && wordfield ? Array.from(wordfield.value.trim()).slice(0, LIMITS.text).join('') : '';
        if (word && !text) {
            return null;
        }
        const sort = word ? 'text' : 'mark';
        const high = HIGH[sort][state.size];
        return Object.assign({kind: 'paint', position: hit.point.toArray().map((v) => Math.round(v * 1000) / 1000 + 0),
            rotation: rotationOn(THREE, hit.normal, lookingWay())}, lightAt(THREE, hit), word ? {text: text} : {mark: state.mark},
        {tool: state.tool, colour: state.colour, size: Math.round(high * THICK[sort][state.tool]), seed: seed, high: high});
    };

    /** Take away the mark that shows where the next would go. */
    const noGhost = () => {
        if (ghost) {
            ghost = null;
            clearShown(0);
        }
    };

    /**
     * Turn the mark being put down the way it is pulled.
     *
     * @param {Object} ndc THREE.Vector2
     */
    const pull = (ndc) => {
        const point = env.ray(ndc).intersectPlane(put.plane, new THREE.Vector3());
        const p = point ? point.applyMatrix4(frameOf(THREE, {position: put.item.position, rotation: put.flat}).invert()) : null;
        if (!p || !POINTING.includes(put.item.mark) || Math.hypot(p.x, p.y) < PULL) {
            return;
        }
        put.item.rotation = turned(THREE, put.flat, Math.atan2(p.y, p.x) - POINTSTO[put.item.mark]);
    };

    /** Store the mark or the word put down, as one step to undo. */
    const commitPut = () => {
        const made = put.item;
        const sceneid = put.scene;
        put = null;
        const picture = made.file ? state.picture : null;
        const name = Array.from(made.text || (picture && picture.name) || names[made.mark] || '').slice(0, 40).join('');
        const item = Object.assign({id: model.newId('pa'), name: name}, made);
        // The seed only keeps a picture's half-shown place the same as its last: nothing of it is drawn by chance.
        if (picture) {
            delete item.seed;
        }
        layOn(THREE, item, picture ? picture.image : null, env.probe);
        work = work.then(() => getString('editorchange_add', 'mod_vrroom', name)).then((label) => {
            let full = false;
            model.transact(label, (draft) => {
                const scene = findScene(draft, sceneid);
                full = !!scene && !addMade(scene, item);
                return !!scene && !full;
            });
            if (full) {
                env.showMessage({key: 'editorpainttoomany', component: 'mod_vrroom', param: LIMITS.paintings});
            } else {
                state.item = item.id;
                state.scene = sceneid;
            }
            return env.settled();
        }).then(() => {
            if (!line && !put) {
                ghost = null;
                clearShown(0);
            }
            return null;
        }).catch(Notification.exception);
    };

    const newSeed = () => 1 + Math.floor(Math.random() * 2147483645);

    /**
     * Begin putting the chosen mark or word on a surface.
     *
     * @param {Object} hit env.surface().
     * @param {number|null} pointer The pointer that holds it.
     * @returns {boolean} false without a word to put down
     */
    const beginPut = (hit, pointer) => {
        // The one shown under the pointer, as it was shown.
        const item = madeAt(hit, ghost ? ghost.seed : newSeed());
        if (!item) {
            if (state.mode === 'word') {
                wordfield.focus();
            }
            return false;
        }
        ghost = null;
        put = {pointer: pointer, scene: model.getActiveScene().id, item: item, flat: item.rotation,
            plane: new THREE.Plane().setFromNormalAndCoplanarPoint(hit.normal, hit.point)};
        showSoon();
        return true;
    };

    /**
     * Rub out the line under the pointer.
     *
     * @param {Object} ndc THREE.Vector2
     */
    const rubAt = (ndc) => {
        const scene = model.getActiveScene();
        const at = scene ? env.paintAt(ndc) : null;
        const item = at ? findRef(model.getDocument(), {scene: scene.id, kind: 'interactable', id: at.id}) : null;
        if (!item) {
            return;
        }
        const p = at.point.clone().applyMatrix4(frameOf(THREE, item).invert());
        const index = lineAt(linesOf(item), p.x * 1000, p.y * 1000, 25);
        if (index < 0) {
            return;
        }
        getString('editorchange_rubout', 'mod_vrroom').then((label) => {
            model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                return target ? rubOut(target, at.id, index) : false;
            });
            return null;
        }).catch(Notification.exception);
    };

    const busy = () => state.on && state.mode !== 'look';

    // Before the view's own listeners (they are on the canvas too): while painting, the first button and the first
    // finger paint; the wheel, the other buttons and the keys still move the view.
    const onDown = (e) => {
        if (!busy() || (e.pointerType === 'mouse' && e.button !== 0)) {
            return;
        }
        e.stopImmediatePropagation();
        e.preventDefault();
        canvas.focus({preventScroll: true});
        if (line || put) {
            return;
        }
        const ndc = env.ndcOf(e.clientX, e.clientY);
        if (state.mode === 'rub') {
            rubAt(ndc);
            return;
        }
        const hit = model.getActiveScene() ? env.surface(ndc) : null;
        if (!hit) {
            return;
        }
        if (state.mode === 'draw') {
            begin(e, hit);
        } else if (!beginPut(hit, e.pointerId)) {
            return;
        }
        try {
            canvas.setPointerCapture(e.pointerId);
        } catch (err) {
            // Capture is optional.
        }
    };
    const onMove = (e) => {
        if (put && e.pointerId === put.pointer) {
            e.stopImmediatePropagation();
            pull(env.ndcOf(e.clientX, e.clientY));
            showSoon();
            return;
        }
        if (!line && !put && busy() && PUTTING.includes(state.mode) && e.pointerType === 'mouse' && !e.buttons) {
            const hit = model.getActiveScene() ? env.surface(env.ndcOf(e.clientX, e.clientY)) : null;
            const next = hit ? madeAt(hit, ghost ? ghost.seed : newSeed()) : null;
            if (next) {
                ghost = next;
                showSoon();
            } else {
                noGhost();
            }
            return;
        }
        if (!line || e.pointerId !== line.pointer) {
            return;
        }
        e.stopImmediatePropagation();
        const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        // A few of the moves between two frames are enough, the last one always.
        const some = events.length > 4 ? events.filter((x, i) => i % Math.ceil(events.length / 4) === 0) : events;
        some.concat([e]).forEach((one) => addPoint(env.ndcOf(one.clientX, one.clientY)));
        showSoon();
    };
    const onUp = (e) => {
        if (put && e.pointerId === put.pointer) {
            e.stopImmediatePropagation();
            show();
            commitPut();
            return;
        }
        if (!line || e.pointerId !== line.pointer) {
            return;
        }
        e.stopImmediatePropagation();
        show();
        commit();
    };
    const onClick = (e) => {
        if (busy()) {
            e.stopImmediatePropagation();
        }
    };

    /**
     * Open the bar.
     */
    const start = () => {
        if (!bar || state.on) {
            return;
        }
        model.select(null);
        Object.assign(state, {on: true, mode: 'draw', item: null});
        refresh();
        env.onChange(true);
        const first = bar.querySelector('[data-paint-tool][aria-pressed="true"]');
        if (first) {
            first.focus({preventScroll: true});
        }
        canvas.scrollIntoView({block: 'nearest'});
    };

    /**
     * Close the bar.
     *
     * @param {boolean} choose Whether the painting just made is chosen, to move, name or describe it.
     */
    const stop = (choose = true) => {
        if (!state.on) {
            return;
        }
        if (line) {
            commit();
        }
        if (put) {
            commitPut();
        }
        noGhost();
        state.on = false;
        refresh();
        env.onChange(false);
        work = work.then(() => {
            if (choose && !state.on && currentItem()) {
                model.select({scene: state.scene, kind: 'interactable', id: state.item});
            }
            state.item = null;
            return null;
        });
    };

    const onKey = (e) => {
        if (state.on && e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            stop();
            canvas.focus({preventScroll: true});
        } else if (busy() && e.key === 'Enter' && e.target === canvas && PUTTING.includes(state.mode) && !put) {
            // By keyboard: in the middle of the view.
            e.preventDefault();
            e.stopImmediatePropagation();
            const hit = model.getActiveScene() ? env.surface(new THREE.Vector2(0, 0)) : null;
            if (hit && beginPut(hit, null)) {
                commitPut();
            }
        }
    };
    // A tool, a colour or a thickness chosen while rubbing out or looking round: on with drawing.
    const backToDrawing = () => {
        state.mode = [...PUTTING, 'draw'].includes(state.mode) ? state.mode : 'draw';
    };

    /**
     * Choose the picture to paint, one of the activity's or a new one; the mode is Picture once it has come.
     *
     * @param {HTMLElement} button The Picture button.
     */
    const choosePicture = (button) => {
        noGhost();
        const chosen = {};
        env.choosePicture(button).then((picture) => {
            if (!picture || !picture.url) {
                return null;
            }
            Object.assign(chosen, picture, {image: new Image()});
            chosen.image.src = picture.url;
            return chosen.image.decode();
        }).then(() => {
            if (chosen.image && state.on) {
                state.picture = chosen;
                state.mode = 'picture';
                refresh();
            }
            return null;
        }).catch(Notification.exception);
    };

    const onBar = (e) => {
        const button = e.target.closest('button');
        if (!button || button.disabled) {
            return;
        }
        const data = button.dataset;
        if (data.paintTool && TOOLS.includes(data.paintTool)) {
            state.tool = data.paintTool;
            backToDrawing();
        } else if (data.paintColour) {
            state.colour = data.paintColour;
            backToDrawing();
        } else if (data.paintSize) {
            state.size = between(Number(data.paintSize) || 0, 0, 2);
            backToDrawing();
        } else if (data.paintMark && MARKS.includes(data.paintMark)) {
            state.mark = data.paintMark;
            // Chosen: the row gives the picture its room back, and the Marks button brings it out again.
            state.folded = !stage.closest('.vrroom-editor-large');
        } else if (data.paintMode === 'picture') {
            choosePicture(button);
            return;
        } else if (data.paintMode) {
            state.folded = state.mode === 'mark' && data.paintMode === 'mark' ? !state.folded : false;
            state.mode = data.paintMode;
            if (state.mode === 'word' && wordfield) {
                refresh();
                wordfield.focus();
            }
        } else if (data.paintDo === 'undo') {
            model.undo();
        } else if (data.paintDo === 'redo') {
            model.redo();
        } else if (data.paintDo === 'done') {
            stop();
            canvas.focus({preventScroll: true});
            return;
        }
        noGhost();
        refresh();
    };
    const onLeave = () => {
        noGhost();
    };
    const onOwn = (e) => {
        if (e.target.matches('[data-region="vrroom-editor-paint-own"]') && /^#[0-9a-f]{6}$/i.test(e.target.value)) {
            state.colour = e.target.value.toLowerCase();
            backToDrawing();
            refresh();
        }
    };
    canvas.addEventListener('pointerdown', onDown, true);
    canvas.addEventListener('pointermove', onMove, true);
    canvas.addEventListener('pointerup', onUp, true);
    canvas.addEventListener('pointercancel', onUp, true);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('click', onClick, true);
    canvas.addEventListener('keydown', onKey, true);
    if (bar) {
        bar.addEventListener('click', onBar);
        bar.addEventListener('input', onOwn);
        bar.addEventListener('keydown', onKey);
    }
    const off = [
        model.on('change', refresh),
        model.on('scene', () => {
            state.item = null;
        }),
        // Something chosen in the lists: the teacher has gone on to that.
        model.on('select', (detail) => {
            if (state.on && detail && detail.ref) {
                stop(false);
            }
        }),
    ];
    const row = bar ? bar.querySelector('[data-paint-for="mark"]') : null;
    if (row) {
        row.append(...MARKS.map((mark) => markButton(mark, names[mark])));
        const named = MARKS.filter((mark) => !mark.startsWith('figure'));
        getStrings(named.map((mark) => ({key: 'editorpaintmark_' + mark, component: 'mod_vrroom'}))).then((words) => {
            named.forEach((mark, i) => {
                names[mark] = words[i];
                const button = row.querySelector(`[data-paint-mark="${mark}"]`);
                button.title = words[i];
                button.setAttribute('aria-label', words[i]);
            });
            return null;
        }).catch(Notification.exception);
    }
    refresh();

    return {
        start: start,
        stop: stop,
        isOn: () => state.on,
        /** Let go of the canvas and the bar. */
        destroy: () => {
            line = null;
            clearShown(0);
            env.scene3.remove(group);
            off.forEach((f) => f());
            canvas.removeEventListener('pointerdown', onDown, true);
            canvas.removeEventListener('pointermove', onMove, true);
            canvas.removeEventListener('pointerup', onUp, true);
            canvas.removeEventListener('pointercancel', onUp, true);
            canvas.removeEventListener('pointerleave', onLeave);
            canvas.removeEventListener('click', onClick, true);
            canvas.removeEventListener('keydown', onKey, true);
            if (bar) {
                bar.removeEventListener('click', onBar);
                bar.removeEventListener('input', onOwn);
                bar.removeEventListener('keydown', onKey);
            }
        },
    };
};
