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
 * the painting is full.
 *
 * The view stays where the teacher put it: painting takes the first button and one finger only, and "Look round" gives
 * them back to the view.
 *
 * @module     mod_vrroom/editor_paint-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getString} from 'core/str';
import {disposeTree} from 'vrroomruntime_builtin/scenebuilder';
import {LIMITS, SIZES, TOOLS, lineAt, linesOf, paintMesh, pointCount, simplify} from 'vrroomruntime_builtin/paint';
import {findRef, findScene, getCollection} from 'mod_vrroom/editor_model-lazy';

/** How far two surfaces' directions (cosine) and planes (m) may differ and still be one surface to paint on. */
const SAMEWAY = 0.985;
const SAMEPLANE = 0.03;

/** How far from the painted plane the room's surface may be under the pointer (m): beyond it there is no wall there. */
const OFFPLANE = 0.12;

/** Farthest a new line's points may be from a painting's middle for the line to go on it (mm). */
const NEAR = 6000;

/** The least light paint is drawn with: something of it shows in the darkest corner. */
const LEASTLIGHT = 0.04;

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
 * How a painting lies on a surface: facing out of it, upright on a wall, the way the viewer looks on a floor or a ceiling.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} normal THREE.Vector3 out of the surface.
 * @param {Object} ahead THREE.Vector3 the way the viewer looks.
 * @returns {number[]} rotation (degrees, three.js XYZ, 3 decimals)
 */
export const rotationOn = (THREE, normal, ahead) => {
    const z = normal.clone().normalize();
    const up = Math.abs(z.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : ahead.clone();
    let y = up.addScaledVector(z, -up.dot(z));
    if (y.lengthSq() < 1e-6) {
        y = new THREE.Vector3(0, 0, -1).addScaledVector(z, z.z);
    }
    y.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'XYZ');
    return [e.x, e.y, e.z].map((v) => Math.round(v / DEG * 1000) / 1000 + 0);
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
 * Whether a line begun at a surface point can go on a painting: the same surface, near enough, and room left on it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|null} item The painting.
 * @param {Object} hit {point, normal} THREE.Vector3 each.
 * @returns {boolean}
 */
export const goesOn = (THREE, item, hit) => {
    if (!item || item.kind !== 'paint' || linesOf(item).length >= LIMITS.lines || pointCount(item) >= LIMITS.points * 0.9) {
        return false;
    }
    const frame = frameOf(THREE, item);
    const out = new THREE.Vector3().setFromMatrixColumn(frame, 2);
    const p = hit.point.clone().applyMatrix4(frame.clone().invert());
    return out.dot(hit.normal) > SAMEWAY && Math.abs(p.z) < SAMEPLANE && Math.hypot(p.x, p.y) * 1000 < NEAR;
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
 * Rub out one line of a painting; the painting goes with its last line (changes the draft).
 *
 * @param {Object} scene The room (of a draft document).
 * @param {string} id The painting.
 * @param {number} index The line.
 * @returns {boolean} Whether there was one.
 */
export const rubOut = (scene, id, index) => {
    const items = getCollection(scene, 'interactable');
    const at = items.findIndex((i) => i && i.id === id && i.kind === 'paint');
    if (at < 0 || !Array.isArray(items[at].lines) || index < 0 || index >= items[at].lines.length) {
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
 * Start the painting mode of a 3D view (closed until start()).
 *
 * @param {Object} env {THREE, stage, canvas, camera, model, scene3 (THREE.Scene the line being drawn is shown in),
 *     surface(ndc) → an intersection with a world normal ({point, normal, object, face, ...}) or null, ray(ndc) → THREE.Ray,
 *     paintAt(ndc) → {id, point (THREE.Vector3)} or null, ndcOf(x, y), settled() → a promise of the document drawn,
 *     onChange(on), showMessage({key, component, param})}
 * @returns {Object} {start(), stop(), isOn(), destroy()}
 */
export const init = (env) => {
    const {THREE, stage, canvas, model} = env;
    const bar = stage.querySelector('[data-region="vrroom-editor-paint"]');
    const state = {on: false, mode: 'draw', tool: 'spray', colour: '#d3202f', size: 1, item: null, scene: null};
    // The line being drawn: {id (pointer), hit, frame ({position, rotation}), light, plane, parts (lists of points)}.
    let line = null;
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

    /** Show the line being drawn, at most once a frame. */
    const show = () => {
        waiting = false;
        if (!line) {
            return;
        }
        const mesh = paintMesh(THREE, {rotation: line.item.rotation, light: line.item.light, unlit: line.item.unlit,
            lines: line.parts.filter((part) => part.length).map((part) => lineOn(line, part, false))});
        if (!mesh) {
            return;
        }
        shown.forEach((old) => {
            old.visible = false;
        });
        const holder = new THREE.Group();
        holder.applyMatrix4(frameOf(THREE, line.item));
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
        if (!under || Math.abs(line.plane.distanceToPoint(under.point)) > OFFPLANE) {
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
        work = work.then(() => {
            const scene = findScene(model.getDocument(), sceneid);
            const count = (scene && Array.isArray(scene.interactables) ? scene.interactables : [])
                .filter((i) => i && i.kind === 'paint').length;
            return Promise.all([getString('editoraddpaint', 'mod_vrroom'), getString('editorchange_paint', 'mod_vrroom')])
                .then(([kind, label]) => getString('editornewname', 'mod_vrroom', {kind: kind, number: count + 1})
                    .then((name) => [name, label]));
        }).then(([name, label]) => {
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
        line = {pointer: e.pointerId, scene: scene.id, item: item, tool: state.tool, colour: state.colour, size: sizeNow(),
            seed: 1 + Math.floor(Math.random() * 2147483645), parts: [[hit.point.clone()]],
            plane: new THREE.Plane().setFromNormalAndCoplanarPoint(hit.normal, hit.point)};
        showSoon();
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
        if (line) {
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
        begin(e, hit);
        try {
            canvas.setPointerCapture(e.pointerId);
        } catch (err) {
            // Capture is optional.
        }
    };
    const onMove = (e) => {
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
        }
    };
    const onBar = (e) => {
        const button = e.target.closest('button');
        if (!button || button.disabled) {
            return;
        }
        const data = button.dataset;
        if (data.paintTool && TOOLS.includes(data.paintTool)) {
            state.tool = data.paintTool;
            state.mode = 'draw';
        } else if (data.paintColour) {
            state.colour = data.paintColour;
            state.mode = 'draw';
        } else if (data.paintSize) {
            state.size = between(Number(data.paintSize) || 0, 0, 2);
            state.mode = 'draw';
        } else if (data.paintMode) {
            state.mode = data.paintMode;
        } else if (data.paintDo === 'undo') {
            model.undo();
        } else if (data.paintDo === 'redo') {
            model.redo();
        } else if (data.paintDo === 'done') {
            stop();
            canvas.focus({preventScroll: true});
            return;
        }
        refresh();
    };
    const onOwn = (e) => {
        if (e.target.matches('[data-region="vrroom-editor-paint-own"]') && /^#[0-9a-f]{6}$/i.test(e.target.value)) {
            state.colour = e.target.value.toLowerCase();
            state.mode = 'draw';
            refresh();
        }
    };
    canvas.addEventListener('pointerdown', onDown, true);
    canvas.addEventListener('pointermove', onMove, true);
    canvas.addEventListener('pointerup', onUp, true);
    canvas.addEventListener('pointercancel', onUp, true);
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
