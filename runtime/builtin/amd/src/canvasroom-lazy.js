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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * The canvases of a room: what is painted shows on them as it is painted; the brushes stand and the paints lie on the shelf under
 * the canvas, and a palette with the mixing places hangs beside it.
 *
 * In a headset a brush is taken as a tool is, and stays in the hand without squeezing; the palette comes into the other hand when
 * that is free. How deep the brush goes into the canvas is how hard it presses; from further away the trigger is, along the ray.
 * On a screen one drags over the canvas; a click on it brings the close-up (canvasflat-lazy.js).
 *
 * @module     vrroomruntime_builtin/canvasroom-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {ICONS} from 'vrroomruntime_builtin/canvasicons-lazy';
import {mixPaint} from 'vrroomruntime_builtin/canvaspaint-lazy';
import {createHand, WELLS} from 'vrroomruntime_builtin/canvasstore-lazy';

/** @var {number} How hard a mouse presses. */
const PRESS = 0.65;

/** How deep (m) a brush touches, presses hardest, and is through the canvas. */
const TOUCH = 0.006;
const DEEP = 0.045;
const THROUGH = 0.15;

/** @var {number} From this on a trigger paints. */
const TRIGGER = 0.08;

/** @var {number} So far (m) the ray reaches the canvas. */
const FAR = 8;

/** @var {number} How long a brush is before the hand (m). */
const BRUSH = 0.17;

/** @var {number} So near (m) a hand takes a brush without pointing at it. */
const HAND = 0.12;

/** @var {number} So near (m) the brush dips into a tube or touches the palette. */
const DIP = 0.022;

/** @var {number} The side of the palette in metres and in pixels. */
const PALETTE = 0.3;
const PIXELS = 512;

/** @var {number} How long (ms) the second press on "begin again" is waited for. */
const SURE = 5000;

/** @var {number} How much of the brush's paint goes into a mixing place. */
const MIXES = 0.35;

/** Where things are on the palette, in pixels. */
const FIELD = {x: 16, y: 16, w: 400, h: 190};
const NOW = {x: 432, y: 16, w: 64, h: 190};
const WELL = {y: 262, r: 34, first: 52, apart: 81.6};
const SLIDES = {size: 332, thick: 384, x: 70, w: 420};
const BUTTONS = ['pick', 'undo', 'redo', 'clear', 'finish', 'save'];
const BUTTON = {y: 424, s: 72, apart: 83};

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {renderer, root(), faceOf(id) → the group in the canvas's middle or null, studioOf(item) →
 *     canvasstore-lazy.js
 *     createStudio(), hidden(id), headset(), pose() (xrinput.js getPose()), pulse(holder, strength, ms), hideGrip(holder, whether),
 *     covered(), hasTool(side), camera, targets() (what stops a ray of the pointer), said(text), open(id) (the close-up),
 *     paused(), words: {kept, sure}}
 * @returns {Object}
 */
export const createCanvasRoom = (THREE, env) => {
    let sets = [];
    // The brush in the hand: {set, side, hand, mesh}
    let held = null;
    let marked = null;
    let picking = false;
    let sure = -Infinity;
    const ray = new THREE.Raycaster();
    const point = new THREE.Vector3();
    const way = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    const region = new THREE.Box2();
    const corner = new THREE.Vector2();
    const changed = {x: 0, y: 0, width: 0, height: 0};
    const ndcpoint = new THREE.Vector2();
    const turnto = new THREE.Matrix4();
    // A palette lies in the hand like a tray, its face up and a little towards the visitor.
    const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 3, 0, 0));

    const jar = new THREE.Matrix4();
    const forwards = new THREE.Matrix4().makeRotationX(-25 * Math.PI / 180);
    const standard = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({color: color, roughness: roughness});

    /**
     * A brush of its kind, its tip at the origin and its handle along +Z.
     *
     * @param {string} name
     * @returns {Object} {group, tip (the material that has the paint's colour)}
     */
    const brushOf = (name) => {
        const group = new THREE.Group();
        const tip = standard(0xd8cdb8, 0.6);
        const part = (geometry, material, z, turn = true) => {
            if (turn) {
                geometry.rotateX(Math.PI / 2);
            }
            geometry.translate(0, 0, z);
            group.add(new THREE.Mesh(geometry, material));
        };
        const wood = standard({knife: 0x3a2a20, marker: 0xf2f2f2, spray: 0xc9ced3}[name] || 0x9a3b26);
        const metal = standard(0xc4c8cc, 0.35);
        const flat = {flat: 0.022, fan: 0.045, dry: 0.03}[name];
        if (['pencil', 'charcoal', 'chalk'].includes(name)) {
            const wide = {pencil: 0.004, charcoal: 0.006, chalk: 0.006}[name];
            const long = name === 'pencil' ? 0.16 : 0.08;
            part(new THREE.CylinderGeometry(wide, wide, long, 6), name === 'pencil' ? standard(0xe0a526) : tip, long / 2 + 0.012);
            part(new THREE.ConeGeometry(wide, 0.012, 6).rotateX(Math.PI), tip, 0.006);
        } else if (name === 'spray') {
            part(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 20), wood, 0.09, false);
            part(new THREE.CylinderGeometry(0.01, 0.012, 0.02, 12), tip, 0.09, false);
            group.children[0].position.set(0, -0.075, 0);
            group.children[1].position.set(0, 0, 0);
        } else if (name === 'knife') {
            part(new THREE.CylinderGeometry(0.007, 0.006, 0.09, 10), wood, 0.13);
            part(new THREE.BoxGeometry(0.02, 0.0015, 0.08), tip, 0.04, false);
        } else if (name === 'eraser') {
            part(new THREE.BoxGeometry(0.03, 0.016, 0.06), standard(0xe9e4ea), 0.03, false);
        } else if (name === 'marker') {
            part(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 14), wood, 0.078);
            part(new THREE.CylinderGeometry(0.004, 0.006, 0.018, 8), tip, 0.009);
        } else {
            const wide = name === 'wash' ? 0.011 : 0.0055;
            part(new THREE.CylinderGeometry(0.0032, 0.0055, 0.14, 10), wood, 0.12);
            if (flat) {
                part(new THREE.BoxGeometry(flat * 0.8, 0.008, 0.02), metal, 0.042, false);
                part(new THREE.BoxGeometry(flat, 0.006, 0.034), tip, 0.017, false);
            } else {
                part(new THREE.CylinderGeometry(0.0055, wide, 0.02, 12), metal, 0.042);
                part(new THREE.ConeGeometry(wide, 0.034, 12).rotateX(Math.PI), tip, 0.017);
            }
        }
        return {group: group, tip: tip};
    };

    // The palette, as it is now.
    const drawPalette = (set) => {
        const {ctx, map, field} = set.palette;
        const {settings} = set.studio;
        ctx.clearRect(0, 0, PIXELS, PIXELS);
        ctx.fillStyle = '#efe6d6';
        ctx.beginPath();
        ctx.roundRect(0, 0, PIXELS, PIXELS, 28);
        ctx.fill();
        ctx.drawImage(field, FIELD.x, FIELD.y);
        ctx.strokeStyle = '#55493a';
        ctx.lineWidth = 3;
        ctx.fillStyle = settings.colour;
        ctx.beginPath();
        ctx.roundRect(NOW.x, NOW.y, NOW.w, NOW.h, 12);
        ctx.fill();
        ctx.stroke();
        settings.wells.forEach((colour, i) => {
            ctx.beginPath();
            ctx.arc(WELL.first + i * WELL.apart, WELL.y, WELL.r, 0, 7);
            ctx.fillStyle = colour || '#fffaf0';
            ctx.fill();
            ctx.stroke();
        });
        const icon = (name, x, y, size, on = false) => {
            ctx.save();
            ctx.translate(x, y);
            if (on) {
                ctx.fillStyle = '#ffd24d';
                ctx.beginPath();
                ctx.roundRect(-4, -4, size + 8, size + 8, 12);
                ctx.fill();
            }
            ctx.scale(size / 24, size / 24);
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#2b241b';
            ctx.stroke(new Path2D(ICONS[name]));
            ctx.restore();
        };
        [['size', set.studio.share()], ['thick', settings.thick / 100]].forEach(([name, share]) => {
            icon(name, 16, SLIDES[name] - 20, 40);
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(SLIDES.x, SLIDES[name]);
            ctx.lineTo(SLIDES.x + SLIDES.w, SLIDES[name]);
            ctx.stroke();
            ctx.lineWidth = 3;
            ctx.fillStyle = '#2b241b';
            ctx.beginPath();
            ctx.arc(SLIDES.x + share * SLIDES.w, SLIDES[name], 16, 0, 7);
            ctx.fill();
        });
        const asked = performance.now() - sure < SURE;
        BUTTONS.forEach((name, i) => icon(name, 24 + i * BUTTON.apart, BUTTON.y + 8, 48, (name === 'pick' && picking)
            || (name === 'clear' && asked) || (name === 'finish' && set.studio.isFinished())));
        map.needsUpdate = true;
    };

    const colourField = () => {
        const canvas = document.createElement('canvas');
        canvas.width = FIELD.w;
        canvas.height = FIELD.h;
        const ctx = canvas.getContext('2d');
        for (let x = 0; x < FIELD.w; x += 4) {
            for (let y = 0; y < FIELD.h; y += 5) {
                // The first piece is grey, for black and white and what is between.
                const hue = (x - 32) / (FIELD.w - 32) * 360;
                ctx.fillStyle = `hsl(${Math.max(0, hue)}, ${x < 32 ? 0 : 78}%, ${96 - y / FIELD.h * 90}%)`;
                ctx.fillRect(x, y, 4, 5);
            }
        }
        return canvas;
    };

    const makePalette = (set) => {
        const canvas = document.createElement('canvas');
        canvas.width = PIXELS;
        canvas.height = PIXELS;
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PALETTE, PALETTE), new THREE.MeshBasicMaterial({map: map,
            transparent: true, side: THREE.DoubleSide, toneMapped: false}));
        mesh.name = 'vrroom-canvas-palette';
        const home = new THREE.Vector3(set.wide / 2 + PALETTE / 2 + 0.06, -set.high / 2 + PALETTE / 2 + 0.02, 0.06);
        mesh.position.copy(home);
        set.face.add(mesh);
        set.palette = {mesh: mesh, ctx: canvas.getContext('2d'), map: map, field: colourField(), home: home};
        drawPalette(set);
    };

    // The shelf under the canvas: the brushes stand on it, the paints lie before them.
    const makeShelf = (set) => {
        const {studio, face} = set;
        const across = Math.max(0.5, Math.min(set.wide, 1.3));
        const shelf = new THREE.Group();
        shelf.position.set(0, -set.high / 2 - 0.02, 0.02);
        const board = new THREE.Mesh(new THREE.BoxGeometry(across + 0.06, 0.012, 0.2), standard(0xa67c4e));
        board.position.set(0, -0.012, 0.09);
        shelf.add(board);
        set.brushes = studio.brushes.map((name, i, all) => {
            const {group, tip} = brushOf(name);
            group.name = `vrroom-canvas-brush-${name}`;
            group.userData.vrroomBrush = name;
            // Lying side by side, the tips towards the canvas.
            group.position.set(-across / 2 + (i + 0.5) * across / all.length, name === 'spray' ? 0.13 : 0.006, 0.01);
            // (A finger or a ray meets the thing round it more easily than a thin stick.)
            const catcher = new THREE.Mesh(new THREE.BoxGeometry(across / all.length * 0.9, 0.04, 0.2),
                new THREE.MeshBasicMaterial());
            catcher.visible = true;
            catcher.material.colorWrite = false;
            catcher.material.depthWrite = false;
            catcher.position.set(0, name === 'spray' ? -0.1 : 0.01, 0.09);
            group.add(catcher);
            shelf.add(group);
            return {name: name, group: group, tip: tip};
        });
        const rows = Math.ceil(studio.paints.length / Math.max(8, Math.floor(across / 0.034)));
        const inrow = Math.ceil(studio.paints.length / rows);
        const paints = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.02, 16), standard(0xffffff, 0.45),
            studio.paints.length);
        const jars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.014, 0.018, 16), standard(0xe8e8e4, 0.4),
            studio.paints.length);
        const colour = new THREE.Color();
        studio.paints.forEach(([, hex], i) => {
            const x = -across / 2 + (i % inrow + 0.5) * across / inrow;
            const z = 0.225 + Math.floor(i / inrow) * 0.034;
            paints.setMatrixAt(i, matrix.makeTranslation(x, 0.006, z));
            jars.setMatrixAt(i, matrix.makeTranslation(x, 0.002, z));
            paints.setColorAt(i, colour.set(hex));
        });
        const tray = new THREE.Mesh(new THREE.BoxGeometry(across + 0.06, 0.008, 0.034 * rows + 0.01), standard(0x8a6238));
        tray.position.set(0, -0.012, 0.225 + (rows - 1) * 0.017);
        shelf.add(tray, jars, paints);
        paints.name = 'vrroom-canvas-paints';
        set.paints = paints;
        set.shelf = shelf;
        face.add(shelf);
    };

    const colourTips = (set) => {
        const {settings} = set.studio;
        set.brushes.forEach(({name, tip}) => {
            if (name === settings.brush && name !== 'eraser') {
                tip.color.set(settings.colour);
            }
        });
        if (held && held.set === set && settings.brush !== held.name) {
            takeBrush(set, settings.brush, held.side);
        }
        if (held && held.set === set && held.name !== 'eraser') {
            held.tip.color.set(settings.colour);
        }
    };

    const putBack = () => {
        if (!held) {
            return;
        }
        const {set, name, group} = held;
        held.hand.up();
        group.removeFromParent();
        group.traverse((node) => node.isMesh && (node.geometry.dispose(), node.material.dispose()));
        set.brushes.find((one) => one.name === name).group.visible = true;
        set.face.add(set.palette.mesh);
        set.palette.mesh.position.copy(set.palette.home);
        set.palette.mesh.quaternion.identity();
        if (held.holder) {
            env.hideGrip(held.holder, false);
        }
        held = null;
    };

    const takeBrush = (set, name, side) => {
        const holder = held && held.side === side ? held.holder : '';
        putBack();
        const {group, tip} = brushOf(name);
        group.name = 'vrroom-canvas-held';
        env.root().add(group);
        set.brushes.find((one) => one.name === name).group.visible = false;
        held = {set: set, name: name, side: side, group: group, tip: tip, hand: createHand(set.studio), holder: holder, far: false,
            on: false, x: 0, y: 0, dipped: null};
        if (set.studio.settings.brush !== name) {
            set.studio.set({brush: name});
        }
        colourTips(set);
    };

    const setColour = (set, colour) => {
        set.studio.set({colour: colour});
    };

    /**
     * A place on the palette is pressed.
     *
     * @param {Object} set
     * @param {number} x Pixels from its left.
     * @param {number} y From its top.
     */
    const pressPalette = (set, x, y) => {
        const {studio} = set;
        const inside = (box) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
        if (inside(FIELD)) {
            const [r, g, b] = set.palette.field.getContext('2d').getImageData(Math.min(FIELD.w - 1, x - FIELD.x),
                Math.min(FIELD.h - 1, y - FIELD.y), 1, 1).data;
            setColour(set, `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
        } else if (Math.abs(y - WELL.y) <= WELL.r + 4) {
            const i = Math.round((x - WELL.first) / WELL.apart);
            if (i >= 0 && i < WELLS) {
                const there = studio.settings.wells[i];
                if (picking && there) {
                    picking = false;
                    setColour(set, there);
                } else {
                    const mixed = there ? mixPaint(there, studio.settings.colour, MIXES) : studio.settings.colour;
                    studio.well(i, mixed);
                    setColour(set, mixed);
                }
            }
        } else if (Math.abs(y - SLIDES.size) <= 24) {
            studio.set({share: (x - SLIDES.x) / SLIDES.w});
        } else if (Math.abs(y - SLIDES.thick) <= 24) {
            studio.set({thick: (x - SLIDES.x) / SLIDES.w * 100});
        } else if (y >= BUTTON.y) {
            const name = BUTTONS[Math.floor((x - 12) / BUTTON.apart)];
            if (name === 'pick') {
                picking = !picking;
            } else if (name === 'undo' || name === 'redo') {
                studio[name]();
            } else if (name === 'clear') {
                if (performance.now() - sure < SURE) {
                    sure = -Infinity;
                    studio.clear();
                } else {
                    sure = performance.now();
                    env.said(env.words.sure);
                }
            } else if (name === 'finish') {
                studio.finish().catch(() => undefined);
            } else if (name === 'save') {
                studio.flush().then(() => env.said(env.words.kept)).catch(() => undefined);
            }
        }
        drawPalette(set);
    };

    const make = (item) => {
        const face = env.faceOf(item.id);
        if (!face) {
            return null;
        }
        const studio = env.studioOf(item);
        const set = {item: item, face: face, studio: studio, wide: studio.spec.width, high: studio.spec.height, shown: false};
        // The pixels are laid from the top, as they are in the picture: only then can a piece of it be sent alone.
        const geometry = new THREE.PlaneGeometry(set.wide, set.high);
        const uv = geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
            uv.setY(i, 1 - uv.getY(i));
        }
        set.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({roughness: 0.85}));
        set.mesh.position.z = 0.002;
        set.mesh.name = 'vrroom-canvas-paint';
        face.add(set.mesh);
        makeShelf(set);
        makePalette(set);
        const newPicture = () => {
            if (set.map) {
                set.map.dispose();
            }
            const canvas = studio.painting().canvas;
            set.map = new THREE.CanvasTexture(canvas);
            set.map.flipY = false;
            set.map.colorSpace = THREE.SRGBColorSpace;
            set.map.anisotropy = 4;
            // Never drawn itself: only then three.js sends a piece of the canvas straight to the card.
            set.source = new THREE.CanvasTexture(canvas);
            set.mesh.material.map = set.map;
            set.mesh.material.needsUpdate = true;
            env.renderer.initTexture(set.map);
            studio.painting().changed(changed);
        };
        newPicture();
        set.stop = studio.on((what) => {
            if (what === 'all') {
                newPicture();
            }
            if (what === 'settings' || what === 'all') {
                colourTips(set);
                drawPalette(set);
            }
        });
        colourTips(set);
        return set;
    };

    // What has been painted since the last picture goes to the graphics card: that piece only.
    const send = (set) => {
        if (!set.studio.painting().changed(changed)) {
            return;
        }
        region.min.set(changed.x, changed.y);
        region.max.set(changed.x + changed.width, changed.y + changed.height);
        env.renderer.copyTextureToTexture(set.source, set.map, region, corner.set(changed.x, changed.y));
    };

    const isThere = (set) => !env.hidden(set.item.id);
    const objectsOf = (set) => [set.mesh, set.palette.mesh, set.paints, ...set.brushes.map((one) => one.group)
        .filter((group) => group.visible)];

    /**
     * What a ray meets of a canvas and what belongs to it.
     *
     * @returns {Object|null} {set, hit}
     */
    const meets = () => {
        let best = null;
        sets.filter(isThere).forEach((set) => {
            ray.intersectObjects(objectsOf(set), true).slice(0, 1).forEach((hit) => {
                if (!best || hit.distance < best.hit.distance) {
                    best = {set: set, hit: hit};
                }
            });
        });
        return best;
    };

    // A place in the world on the canvas, in tenths of a millimetre from the upper left: into point; its z is the distance (m).
    const onCanvas = (set, world) => {
        set.face.worldToLocal(point.copy(world));
        point.z -= 0.002;
        point.x = (point.x / set.wide + 0.5) * set.studio.size.width;
        point.y = (0.5 - point.y / set.high) * set.studio.size.height;
        return point;
    };

    const brushAt = (object) => {
        for (let node = object; node; node = node.parent) {
            if (node.userData.vrroomBrush) {
                return node.userData.vrroomBrush;
            }
        }
        return '';
    };

    // The brush the hand itself is at, wherever it points.
    const brushNear = (controller) => {
        let best = null;
        let far = HAND;
        controller.updateWorldMatrix(true, false);
        const at = way.setFromMatrixPosition(controller.matrixWorld);
        sets.filter(isThere).forEach((set) => set.brushes.filter((one) => one.group.visible).forEach(({name, group}) => {
            const away = group.localToWorld(point.set(0, 0, 0.09)).distanceTo(at);
            if (away < far) {
                far = away;
                best = {set: set, name: name};
            }
        }));
        return best;
    };

    // Something of a canvas is chosen, by a click or a trigger (what meets() found; the hand, '' on a screen).
    const choose = ({set, hit}, side) => {
        const {studio} = set;
        if (hit.object === set.mesh) {
            if (picking) {
                const at = onCanvas(set, hit.point);
                picking = false;
                setColour(set, studio.painting().colourAt(at.x, at.y));
                return true;
            }
            if (!side) {
                env.open(set.item.id);
            } else if (!held || held.side !== side) {
                takeBrush(set, studio.settings.brush, side);
            }
            return true;
        }
        if (hit.object === set.palette.mesh) {
            pressPalette(set, hit.uv.x * PIXELS, (1 - hit.uv.y) * PIXELS);
            return true;
        }
        if (hit.object === set.paints) {
            setColour(set, studio.paints[hit.instanceId][1]);
            if (side && !held) {
                takeBrush(set, studio.settings.brush, side);
            }
            return true;
        }
        const name = brushAt(hit.object);
        if (name) {
            if (side) {
                takeBrush(set, name, side);
            } else {
                studio.set({brush: name});
                env.open(set.item.id);
            }
        }
        return !!name;
    };
    const aim = (controller) => {
        controller.updateWorldMatrix(true, false);
        ray.set(point.setFromMatrixPosition(controller.matrixWorld), way.set(0, 0, -1).transformDirection(controller.matrixWorld));
        ray.near = 0;
        ray.far = FAR;
    };

    // What the tip of the brush dips into: a tube of paint, or a place on the palette. Once each time.
    const dip = (set, tip, holder) => {
        const plate = set.palette.mesh;
        plate.updateWorldMatrix(true, false);
        plate.worldToLocal(point.copy(tip));
        const half = PALETTE / 2;
        if (Math.abs(point.x) < half && Math.abs(point.y) < half && Math.abs(point.z) < DIP) {
            const [x, y] = [(point.x / PALETTE + 0.5) * PIXELS, (0.5 - point.y / PALETTE) * PIXELS];
            const slides = Math.abs(y - SLIDES.size) <= 24 || Math.abs(y - SLIDES.thick) <= 24;
            if (held.dipped !== plate || slides) {
                if (held.dipped !== plate) {
                    env.pulse(holder, 0.25, 15);
                }
                held.dipped = plate;
                pressPalette(set, x, y);
            }
            return true;
        }
        set.shelf.worldToLocal(point.copy(tip));
        let near = -1;
        for (let i = 0; i < set.paints.count; i++) {
            set.paints.getMatrixAt(i, jar);
            const e = jar.elements;
            if (Math.hypot(point.x - e[12], point.y - e[13], point.z - e[14]) < DIP) {
                near = i;
                break;
            }
        }
        if (near >= 0) {
            if (held.dipped !== near) {
                held.dipped = near;
                env.pulse(holder, 0.25, 15);
                setColour(set, set.studio.paints[near][1]);
            }
            return true;
        }
        held.dipped = null;
        return false;
    };

    /**
     * The hand with the brush, in a headset.
     *
     * @param {Object} hand One of getPose()'s.
     * @param {number} dt
     */
    const paintWith = (hand, dt) => {
        const {set, group} = held;
        held.holder = hand.holder;
        hand.grip.updateWorldMatrix(true, false);
        // (A brush is held more forwards than a stick in the fist.)
        matrix.copy(hand.grip.matrixWorld).multiply(forwards);
        const tip = way.set(0, 0, -BRUSH).applyMatrix4(matrix).clone();
        env.root().updateWorldMatrix(true, false);
        group.position.copy(env.root().worldToLocal(point.copy(tip)));
        group.quaternion.copy(env.root().getWorldQuaternion(turned).invert());
        group.quaternion.multiply(turned.setFromRotationMatrix(matrix));
        env.hideGrip(hand.holder, true);
        if (dip(set, tip, hand.holder)) {
            held.hand.up();
            return;
        }
        // Which way the brush lies on the canvas: the hand's own right, seen on it.
        const across = way.set(1, 0, 0).transformDirection(matrix).transformDirection(turnto.copy(set.face.matrixWorld).invert());
        const lies = Math.atan2(-across.y, across.x) * 180 / Math.PI;
        const at = onCanvas(set, tip);
        const {width, height} = set.studio.size;
        const beside = width * 0.02;
        const touches = at.z < TOUCH && at.z > -THROUGH && at.x > -beside && at.x < width + beside && at.y > -beside
            && at.y < height + beside;
        if (touches) {
            if (!held.on || held.far) {
                held.hand.up();
                env.pulse(hand.holder, 0.2, 15);
            }
            const press = Math.min(1, Math.max(0.12, (TOUCH - at.z) / DEEP));
            held.hand[held.on && !held.far ? 'move' : 'down'](at.x, at.y, press, lies);
            held.on = true;
            held.far = false;
            return;
        }
        if (hand.trigger > TRIGGER && !picking) {
            aim(hand.holds);
            const hit = ray.intersectObject(set.mesh, false)[0];
            if (hit) {
                const on = onCanvas(set, hit.point);
                const first = !held.on || !held.far;
                // From far away a hand shakes: the brush follows it a little behind.
                const share = first ? 1 : Math.min(1, dt * 16);
                held.x += (on.x - held.x) * share;
                held.y += (on.y - held.y) * share;
                if (first) {
                    held.hand.up();
                }
                held.hand[first ? 'down' : 'move'](held.x, held.y, Math.max(0.12, hand.trigger));
                held.on = true;
                held.far = true;
                return;
            }
        }
        if (held.on) {
            held.on = false;
            held.hand.up();
        }
    };

    const inHeadset = (dt) => {
        if (!held) {
            return;
        }
        const pose = env.pose();
        const hands = pose ? pose.hands : [];
        const mine = hands.find((hand) => (hand.side || 'right') === held.side);
        const covered = env.covered();
        held.group.visible = !!mine && !covered && !mine.busy;
        if (!held.group.visible) {
            held.hand.up();
            held.on = false;
            return;
        }
        // The palette is in the other hand, when nothing else is.
        const {set} = held;
        const plate = set.palette.mesh;
        const other = hands.find((hand) => hand !== mine);
        if (other && !other.busy && !env.hasTool(other.side)) {
            other.grip.updateWorldMatrix(true, false);
            if (plate.parent !== env.root()) {
                env.root().add(plate);
            }
            const sign = other.side === 'left' ? 1 : -1;
            plate.position.copy(env.root().worldToLocal(point.set(0.06 * sign, 0.06, -0.17).applyMatrix4(other.grip.matrixWorld)));
            plate.quaternion.copy(env.root().getWorldQuaternion(turned).invert());
            plate.quaternion.multiply(other.grip.getWorldQuaternion(turned)).multiply(lying);
        } else if (plate.parent !== set.face) {
            set.face.add(plate);
            plate.position.copy(set.palette.home);
            plate.quaternion.identity();
        }
        paintWith(mine, dt);
    };
    const aimPointer = (ndc) => {
        ray.setFromCamera(ndcpoint.set(ndc.x, ndc.y), env.view());
        ray.near = 0;
        ray.far = FAR;
    };
    // Whether nothing of the room stands before what the ray meets.
    const isFree = (met) => {
        const first = ray.intersectObjects(env.targets(), true).find((hit) => {
            for (let node = hit.object; node; node = node.parent) {
                if (!node.visible) {
                    return false;
                }
            }
            return !hit.object.isSprite && !hit.object.isLine;
        });
        return !first || first.distance >= met.hit.distance - 0.02;
    };

    const clear = () => {
        putBack();
        marked = null;
        sets.forEach((set) => {
            set.stop();
            set.studio.end();
            set.studio.flush();
            set.map.dispose();
            set.palette.map.dispose();
        });
        sets = [];
    };

    return {
        /**
         * A room is entered.
         *
         * @param {Object} doc
         */
        enter(doc) {
            clear();
            sets = (Array.isArray(doc.interactables) ? doc.interactables : []).filter((item) => item.kind === 'canvas').map(make)
                .filter(Boolean);
        },

        /**
         * Once a picture.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (held && !isThere(held.set)) {
                putBack();
            }
            if (env.headset() && !env.paused()) {
                inHeadset(dt);
            }
            sets.forEach(send);
        },

        /** @returns {Object[]} What a ray of a headset may meet besides the room's own things. */
        objects: () => (held && held.set.palette.mesh.parent !== held.set.face ? [held.set.palette.mesh] : []),

        /**
         * A trigger.
         *
         * @param {Object|null} object What its ray met first.
         * @param {Object} controller
         * @returns {boolean} Whether it was for a canvas.
         */
        select(object, controller) {
            const pose = env.pose();
            const hand = pose ? pose.hands.find((one) => one.holds === controller) : null;
            if (!hand || !object) {
                return false;
            }
            aim(controller);
            const met = meets();
            const mine = met && [met.set.face, met.set.palette.mesh].some((part) => {
                for (let node = object; node; node = node.parent) {
                    if (node === part) {
                        return true;
                    }
                }
                return false;
            });
            return !!mine && choose(met, hand.side || 'right');
        },

        /**
         * A hand closes in a headset.
         *
         * @param {string} side
         * @param {Object} controller
         * @param {boolean} free Its ray meets nothing that a hand can take.
         * @returns {boolean}
         */
        squeeze(side, controller, free) {
            aim(controller);
            const near = brushNear(controller);
            const met = near ? null : meets();
            const name = near || !met || met.hit.distance > 2.5 ? near && near.name : brushAt(met.hit.object);
            if (name) {
                takeBrush((near || met).set, name, side);
                return true;
            }
            if (free && held && held.side === side) {
                putBack();
                return true;
            }
            return false;
        },

        // Returns Whether a hand has a brush or the palette.
        inHand: (side) => !!held && (held.side === side || held.set.palette.mesh.parent !== held.set.face),

        // Returns Whether a hand has a brush.
        holds: (side) => !!held && held.side === side,

        /**
         * A click on a screen.
         *
         * @param {Object} ndc
         * @returns {boolean}
         */
        click(ndc) {
            if (!sets.length) {
                return false;
            }
            aimPointer(ndc);
            const met = meets();
            return !!met && isFree(met) && choose(met, '');
        },

        // Returns Whether a drag from there paints.
        canSlide(ndc) {
            if (!sets.length) {
                return false;
            }
            aimPointer(ndc);
            const met = meets();
            return !!met && met.hit.object === met.set.mesh && !picking && isFree(met);
        },
        slideStart(ndc) {
            aimPointer(ndc);
            const met = meets();
            if (met && met.hit.object === met.set.mesh) {
                marked = {set: met.set, hand: createHand(met.set.studio)};
                const at = onCanvas(met.set, met.hit.point);
                marked.hand.down(at.x, at.y, PRESS);
            }
            return !!marked;
        },
        slideTo(ndc) {
            if (!marked) {
                return;
            }
            aimPointer(ndc);
            const hit = ray.intersectObject(marked.set.mesh, false)[0];
            if (hit) {
                const at = onCanvas(marked.set, hit.point);
                marked.hand.move(at.x, at.y, PRESS);
            }
        },
        slideEnd() {
            if (marked) {
                marked.hand.up();
                marked = null;
            }
        },
        /** @returns {boolean} Whether a drag paints now. */
        sliding: () => !!marked,

        /** The headset is put on or taken off. */
        reset: putBack,

        dispose: clear,
    };
};
