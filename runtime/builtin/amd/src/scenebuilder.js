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
 * Builds one room (a vrroom-scene/1 document) as three.js objects. Shared by the built-in viewer
 * and the room editor, so the editor shows exactly what students see.
 *
 * Split out of the built-in viewer, whose model loading, hotspot markers and labels follow
 * mod_gear's viewer.
 *
 * Conventions: interactables are groups at their position and rotation (hotspot markers stay
 * upright outside the editor); props, zone helpers and primitive grabbables use unit geometry
 * scaled by their size, so readTransform(object).scale of a prop or zone helper is its size;
 * spawn helpers turn by their yaw (yaw θ looks towards (−sin θ, 0, −cos θ)).
 *
 * In a 360° photo room (environment type panorama) items with a placement {yaw, pitch, distance}
 * take their position and rotation from it (vrroomruntime_builtin/placement), portals are round
 * markers floating on the photo instead of doors, and the photo sphere is never a pick target.
 *
 * @module     vrroomruntime_builtin/scenebuilder
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString} from 'core/str';
import {buildEnvironment, buildPanoramaPlaceholder} from 'vrroomruntime_builtin/environment';
import {buildPortalMarker} from 'vrroomruntime_builtin/markers';
import {placementTransform} from 'vrroomruntime_builtin/placement';
import {plainText} from 'vrroomruntime_builtin/util';

/** Degrees to radians. */
export const DEG = Math.PI / 180;

/** Opacity factor of hidden objects in the editor and of locked hotspots in the room. */
const DIMMED = 0.4;

/** Height of a label on screen, as a share of the view (constant at any distance). */
const LABEL_SCREEN = 0.055;

/** Opacity of a label hidden behind a nearer one on screen. */
const LABEL_BEHIND = 0.12;

/** Size of a station marker's badge (m) and of its ring of light on the floor (radius, m). */
const BADGE_SIZE = 0.34;
const RING_RADIUS = 0.45;

/** Badge colours by station state: background and icon. */
const BADGE_COLOURS = {
    todo: ['#1d6fb8', '#ffffff'],
    next: ['#f0ad4e', '#1d2125'],
    done: ['#2e7d32', '#ffffff'],
    locked: ['#6c757d', '#ffffff'],
};

/** Station labels show their text up to this distance (m); beyond it only the marker shows. */
const LABEL_FAR = 15;

/** Height of the HUD's row of buttons along the top of the stage (px): labels fade there. */
const LABEL_HUD_PX = 56;

/** How often each label checks whether its station is in sight (s). */
const LABEL_SIGHT_TIME = 0.3;

/** How long a station marker's pop takes when it turns to done (s). */
const POP_TIME = 0.45;

/** Opacity of a station marker by state: done and locked ones are dimmed. */
const STATE_OPACITY = {todo: 1, next: 1, done: 0.55, locked: DIMMED};

/** SVG path data (24 × 24) of the station icons: by kind of station, and the done and locked states. */
const ICONS = {
    read: 'M12 16v-5M12 8h.01M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20',
    question: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
    object: 'M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8' +
        'h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
    media: 'M8 5v14l11-7z',
    done: 'M20 6L9 17l-5-5',
    locked: 'M5 11h14v10H5zM7 11V7a5 5 0 0 1 10 0v4',
};

/**
 * Whether the user asked for less motion.
 *
 * @returns {boolean}
 */
const reducedMotion = () => {
    try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return false;
    }
};

/**
 * The kind of a station (its icon): a question, media to play, an object to use, or something to read.
 *
 * @param {Object} item The hotspot.
 * @returns {string} question, media, object or read
 */
export const stationKind = (item) => {
    const content = item && item.content && typeof item.content === 'object' ? item.content : {};
    if (content.question !== null && content.question !== undefined && content.question !== '') {
        return 'question';
    }
    const media = Array.isArray(content.media) ? content.media : [];
    if (media.some((m) => m && (m.kind === 'audio' || m.kind === 'video'))) {
        return 'media';
    }
    return content.kind === 'object' ? 'object' : 'read';
};

/**
 * Draw a station badge: a round disc in the state's colour with the station's icon (or a tick, or
 * a padlock) in the middle.
 *
 * @param {HTMLCanvasElement} canvas The canvas (128 × 128).
 * @param {string} kind Station kind.
 * @param {string} state todo, next, done or locked.
 */
const drawBadge = (canvas, kind, state) => {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const [bg, fg] = BADGE_COLOURS[state] || BADGE_COLOURS.todo;
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.stroke();
    let icon = ICONS[kind] || ICONS.read;
    if (state === 'done' || state === 'locked') {
        icon = ICONS[state];
    }
    if (typeof Path2D === 'undefined') {
        return;
    }
    ctx.save();
    const scale = size * 0.5 / 24;
    ctx.translate(size * 0.25, size * 0.25);
    ctx.scale(scale, scale);
    ctx.strokeStyle = fg;
    ctx.fillStyle = fg;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const path = new Path2D(icon);
    if (kind === 'media' && state !== 'done' && state !== 'locked') {
        ctx.fill(path);
    } else {
        ctx.stroke(path);
    }
    ctx.restore();
};

/** Colours of the editor helpers and portals. */
const COLOURS = {
    zone: 0x3d8bfd,
    spawn: 0x20c997,
    portal: 0x6ea8fe,
    frame: 0x3b3f4a,
    grabbable: '#c8a050',
    prop: '#d9d4cc',
    speaker: 0x2b2f36,
    placeholder: 0xcccccc,
};

/**
 * Read a 3-vector or return a default.
 *
 * @param {*} value Value.
 * @param {number[]} fallback Default.
 * @returns {number[]}
 */
const vec3 = (value, fallback) => {
    if (!Array.isArray(value) || value.length !== 3) {
        return fallback.slice();
    }
    return value.map((v, i) => (Number.isFinite(Number(v)) ? Number(v) : fallback[i]));
};

/**
 * A positive number or a default.
 *
 * @param {*} value Value.
 * @param {number} fallback Default.
 * @returns {number}
 */
const positive = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * A "#rrggbb" colour string or a default.
 *
 * @param {*} value Value.
 * @param {string} fallback Default.
 * @returns {string}
 */
const colourOf = (value, fallback) => (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback);

/**
 * Round to a number of decimals, without negative zero.
 *
 * @param {number} value Value.
 * @param {number} digits Decimals.
 * @returns {number}
 */
const round = (value, digits) => {
    const f = Math.pow(10, digits);
    const r = Math.round(value * f) / f;
    return r === 0 ? 0 : r;
};

/**
 * Wrap text into lines that fit a width.
 *
 * @param {CanvasRenderingContext2D} ctx Context with the font set.
 * @param {string} text Text.
 * @param {number} maxwidth Width in px.
 * @returns {string[]}
 */
const wrap = (ctx, text, maxwidth) => {
    const lines = [];
    String(text).split(/\n/).forEach((paragraph) => {
        let line = '';
        paragraph.split(/\s+/).forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width > maxwidth && line) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        });
        lines.push(line);
    });
    return lines.slice(0, 12);
};

/**
 * All materials of an object.
 *
 * @param {Object} object THREE.Object3D
 * @returns {Object[]}
 */
const materialsOf = (object) => {
    if (!object.material) {
        return [];
    }
    return Array.isArray(object.material) ? object.material : [object.material];
};

/**
 * Release GPU resources under an object.
 *
 * @param {Object} object THREE.Object3D
 */
export const disposeTree = (object) => {
    object.traverse((child) => {
        if (child.geometry) {
            child.geometry.dispose();
        }
        materialsOf(child).forEach((material) => {
            Object.keys(material).forEach((key) => {
                const value = material[key];
                if (value && value.isTexture) {
                    value.dispose();
                }
            });
            material.dispose();
        });
    });
};

/**
 * Multiply the opacity of every material under an object (1 restores the original).
 *
 * @param {Object} object THREE.Object3D
 * @param {number} factor Opacity factor.
 */
const setOpacity = (object, factor) => {
    object.traverse((child) => {
        materialsOf(child).forEach((material) => {
            if (material.userData.vrroomBase === undefined) {
                material.userData.vrroomBase = {opacity: material.opacity, transparent: material.transparent};
            }
            const base = material.userData.vrroomBase;
            const transparent = factor < 1 ? true : base.transparent;
            const opacity = base.opacity * factor;
            if (material.opacity !== opacity || material.transparent !== transparent) {
                material.opacity = opacity;
                material.transparent = transparent;
                material.needsUpdate = true;
            }
        });
    });
};

/**
 * Apply position, rotation (degrees) and scale of a scene object to a three.js object.
 *
 * Only the fields present in the data are applied.
 *
 * @param {Object} object3d THREE.Object3D
 * @param {Object} data Scene object with position, rotation and/or scale.
 */
export const applyTransform = (object3d, data) => {
    const d = data || {};
    if (Array.isArray(d.position) && d.position.length === 3) {
        const p = vec3(d.position, [0, 0, 0]);
        object3d.position.set(p[0], p[1], p[2]);
    }
    if (Array.isArray(d.rotation) && d.rotation.length === 3) {
        const r = vec3(d.rotation, [0, 0, 0]);
        object3d.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
    }
    if (Array.isArray(d.scale) && d.scale.length === 3) {
        const s = vec3(d.scale, [1, 1, 1]);
        object3d.scale.set(s[0], s[1], s[2]);
    }
};

/**
 * Read the transform of a three.js object as scene values.
 *
 * @param {Object} object3d THREE.Object3D
 * @returns {Object} {position: number[3] (3 dp), rotation: number[3] (degrees, 0.1), scale: number[3] (3 dp)}
 */
export const readTransform = (object3d) => ({
    position: [object3d.position.x, object3d.position.y, object3d.position.z].map((v) => round(v, 3)),
    rotation: [object3d.rotation.x, object3d.rotation.y, object3d.rotation.z].map((v) => round(v / DEG, 1)),
    scale: [object3d.scale.x, object3d.scale.y, object3d.scale.z].map((v) => round(v, 3)),
});

/**
 * A promise that resolves (to undefined) when all the given promises have resolved.
 *
 * @param {Promise[]} promises The promises.
 * @returns {Promise<undefined>}
 */
const allSettledToUndefined = (promises) => Promise.all(promises).then(() => undefined);

/**
 * Build one room.
 *
 * Options: loader (GLTFLoader), textureloader (THREE.TextureLoader), resolveUrl(fileref) →
 * string|null (default: fileref.url), editor (bool), hidden (Set of initially hidden ids),
 * onLoadError(error, item), roomName(sceneid) → string|null (portal labels), maxTextureSize
 * (renderer.capabilities.maxTextureSize: picks the phone copy of a 360° photo), phone (bool,
 * default detected), omit (ids of items not built: the viewer shows them another way).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} scenedoc vrroom-scene/1 document.
 * @param {Object} options Options.
 * @returns {Promise<Object>} SceneHandle
 */
export const buildScene = (THREE, scenedoc, options = {}) => {
    const doc = scenedoc || {};
    const editor = !!options.editor;
    const loader = options.loader;
    const textureloader = options.textureloader || new THREE.TextureLoader();
    const resolveUrl = (fileref) => {
        if (!fileref || typeof fileref !== 'object') {
            return null;
        }
        if (options.resolveUrl) {
            return options.resolveUrl(fileref) || null;
        }
        return typeof fileref.url === 'string' && fileref.url ? fileref.url : null;
    };
    const onLoadError = (error, item) => {
        if (options.onLoadError) {
            options.onLoadError(error, item);
        } else {
            Log.debug(error);
        }
    };
    const roomName = (sceneid) => (options.roomName ? options.roomName(sceneid) : null);
    // Items the viewer shows another way (options.omit: ids), not built in the room.
    const omit = new Set(Array.isArray(options.omit) ? options.omit : []);
    const isPanoramaEnv = (environment) => !!(environment && typeof environment === 'object' && environment.type === 'panorama');
    // Whether the room is a 360° photo: portals are drawn as floating markers then.
    let panoramic = isPanoramaEnv(doc.environment);

    const root = new THREE.Group();
    root.name = 'vrroom-room';
    const items = new Map();
    const props = new Map();
    const zones = new Map();
    const spawns = new Map();
    let hidden = new Set(options.hidden instanceof Set ? options.hidden : []);
    let lockfn = null;
    // Whether the stations' states were shown once: only a later change to "done" pops the marker.
    let statesshown = false;
    let zonesvisible = editor;
    let disposed = false;
    const loads = [];

    // Track a background load: settles the ready promise, reports failures.
    const track = (promise, item) => {
        const settled = promise.catch((error) => {
            if (!disposed) {
                onLoadError(error, item);
            }
        });
        loads.push(settled);
        return settled;
    };

    const canvasTexture = (canvas) => {
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        return texture;
    };

    // A label: one size on screen at any distance (the editor keeps labels sized in the room),
    // always facing the viewer, a rounded dark tag with white text.
    const makeLabel = (text) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const font = 'bold 36px sans-serif';
        const px = 64;
        ctx.font = font;
        const width = Math.min(1024, Math.ceil(ctx.measureText(text).width) + 40);
        canvas.width = width;
        canvas.height = px;
        ctx.font = font;
        ctx.fillStyle = 'rgba(20, 24, 30, 0.82)';
        const r = 16;
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.arcTo(width, 0, width, px, r);
        ctx.arcTo(width, px, 0, px, r);
        ctx.arcTo(0, px, 0, 0, r);
        ctx.arcTo(0, 0, width, 0, r);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(text, width / 2, px / 2 + 2);
        // In the room a label is drawn over everything (never half hidden by a wall its flat sprite
        // reaches into); declutter() fades it whole when its station is out of sight instead.
        const material = new THREE.SpriteMaterial({map: canvasTexture(canvas), transparent: true, depthWrite: false,
            depthTest: editor, sizeAttenuation: editor});
        const sprite = new THREE.Sprite(material);
        const height = editor ? 0.18 : LABEL_SCREEN;
        sprite.scale.set(height * width / px, height, 1);
        sprite.renderOrder = 2;
        sprite.userData.vrroomLabel = true;
        return sprite;
    };

    const makeTextBoard = (text, width) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const px = 1024;
        const font = '48px sans-serif';
        ctx.font = font;
        const lines = wrap(ctx, text, px - 96);
        const lineheight = 60;
        canvas.width = px;
        canvas.height = Math.max(120, lines.length * lineheight + 72);
        ctx.font = font;
        ctx.fillStyle = '#fbfaf7';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#1d2125';
        ctx.textBaseline = 'top';
        lines.forEach((line, i) => ctx.fillText(line, 48, 36 + i * lineheight));
        const height = width * canvas.height / canvas.width;
        return twoFaced(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({map: canvasTexture(canvas)}));
    };

    // A flat board readable from both sides: the picture on its front and a copy turned round on its
    // back (one shared geometry and material, front faces only), so text never reads mirrored.
    const twoFaced = (geometry, material) => {
        material.side = THREE.FrontSide;
        const group = new THREE.Group();
        const front = new THREE.Mesh(geometry, material);
        const back = new THREE.Mesh(geometry, material);
        back.rotation.y = Math.PI;
        group.add(front);
        group.add(back);
        return group;
    };

    // A wireframe box that stands in for a model in the editor while it loads or has no file.
    const makePlaceholder = (size) => {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(size, size, size),
            new THREE.MeshBasicMaterial({color: COLOURS.placeholder, wireframe: true})
        );
        mesh.position.y = size / 2;
        mesh.name = 'vrroom-placeholder';
        return mesh;
    };

    // Scale a loaded model to fit a size; put it on (or centred at) the group origin.
    const placeModel = (model, fit, centred) => {
        let box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const maxdim = Math.max(size.x, size.y, size.z);
        if (Number.isFinite(fit) && fit > 0 && maxdim > 0) {
            model.scale.multiplyScalar(fit / maxdim);
            model.updateMatrixWorld(true);
            box = new THREE.Box3().setFromObject(model);
        }
        const centre = box.getCenter(new THREE.Vector3());
        model.position.x -= centre.x;
        model.position.z -= centre.z;
        model.position.y -= centred ? centre.y : box.min.y;
    };

    // Load a GLB into a group (placeholder in the editor until it arrives).
    const loadModel = (record, fileref, fit, centred) => {
        const url = resolveUrl(fileref);
        const placeholder = editor ? makePlaceholder(Number.isFinite(fit) && fit > 0 ? fit : 0.5) : null;
        if (placeholder) {
            if (centred) {
                placeholder.position.y = 0;
            }
            record.group.add(placeholder);
        }
        if (!url || !loader) {
            return;
        }
        track(loader.loadAsync(url).then((gltf) => {
            const model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
            if (disposed || record.disposed) {
                if (model) {
                    disposeTree(model);
                }
                return;
            }
            if (!model) {
                return;
            }
            placeModel(model, fit, centred);
            if (placeholder) {
                record.group.remove(placeholder);
                disposeTree(placeholder);
            }
            record.group.add(model);
            refreshItem(record);
            return;
        }), record.item);
    };

    // Primitive mesh with unit geometry scaled by a size.
    const primitive = (shape, size, colour) => {
        let geometry;
        if (shape === 'cylinder') {
            geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
        } else if (shape === 'sphere') {
            geometry = new THREE.SphereGeometry(0.5, 32, 16);
        } else {
            geometry = new THREE.BoxGeometry(1, 1, 1);
        }
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color: new THREE.Color(colour), roughness: 0.8}));
        mesh.scale.set(size[0], size[1], size[2]);
        return mesh;
    };

    // A station marker: a round badge facing the viewer with an icon for the kind of station, and
    // a soft ring of light on the floor under it (when the badge floats over a floor).
    const buildHotspot = (record) => {
        const item = record.item;
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        record.kindicon = stationKind(item);
        record.state = 'todo';
        drawBadge(canvas, record.kindicon, record.state);
        record.badgecanvas = canvas;
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({map: canvasTexture(canvas), transparent: true,
            depthWrite: false}));
        badge.scale.set(BADGE_SIZE, BADGE_SIZE, 1);
        badge.renderOrder = 1;
        record.group.add(badge);
        const hit = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({visible: false}));
        record.group.add(hit);
        const height = vec3(item.position, [0, 0, 0])[1];
        if (!panoramic && height > 0.3 && height < 3) {
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(RING_RADIUS * 0.7, RING_RADIUS, 48),
                new THREE.MeshBasicMaterial({color: 0x6ec1ff, transparent: true, opacity: 0.45, depthWrite: false,
                    side: THREE.DoubleSide})
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.02 - height;
            ring.renderOrder = 1;
            record.group.add(ring);
            record.ring = ring;
        }
        const title = plainText((item.content && item.content.title) || item.name || '');
        if (title) {
            const label = makeLabel(title);
            label.position.set(0, BADGE_SIZE / 2 + 0.12, 0);
            record.group.add(label);
            record.label = label;
        }
        if (!editor) {
            // Markers and labels are upright whatever the hotspot's rotation.
            record.group.rotation.set(0, 0, 0);
        }
        record.sphere = badge;
    };

    // Show a station's state on its marker: colour and icon of the badge, the ring, the dimming.
    const showState = (record, state) => {
        if (!record.badgecanvas || record.state === state) {
            return;
        }
        if (statesshown && state === 'done' && !reducedMotion()) {
            // The visited moment: the marker pops (grows and settles back) as it turns to done.
            record.pop = 0;
        }
        record.state = state;
        drawBadge(record.badgecanvas, record.kindicon, state);
        record.sphere.material.map.needsUpdate = true;
        if (record.ring) {
            record.ring.material.color.set(state === 'next' ? 0xffc107 : 0x6ec1ff);
        }
        refreshItem(record);
    };

    const buildImage = (record) => {
        const item = record.item;
        const width = positive(item.width, 1.6);
        const placeholder = new THREE.Mesh(
            new THREE.PlaneGeometry(width, width * 0.75),
            new THREE.MeshBasicMaterial({color: COLOURS.placeholder, side: THREE.DoubleSide})
        );
        record.group.add(placeholder);
        const url = resolveUrl(item.file);
        if (!url) {
            return;
        }
        track(textureloader.loadAsync(url).then((texture) => {
            if (disposed || record.disposed) {
                texture.dispose();
                return;
            }
            texture.colorSpace = THREE.SRGBColorSpace;
            const image = texture.image || {};
            const aspect = image.width > 0 && image.height > 0 ? image.height / image.width : 0.75;
            // Both sides show the picture the right way round (a sign with text on it, say).
            const plane = twoFaced(new THREE.PlaneGeometry(width, width * aspect), new THREE.MeshBasicMaterial({map: texture}));
            record.group.remove(placeholder);
            disposeTree(placeholder);
            record.group.add(plane);
            refreshItem(record);
            return;
        }), item);
    };

    // A portal in a 360° photo: a round marker with an arrow, the target room's name above it.
    const buildPortalMarkerRecord = (record) => {
        const item = record.item;
        const marker = buildPortalMarker(THREE);
        record.group.add(marker.group);
        record.portal = marker.disc;
        const target = item.target && typeof item.target === 'object' ? item.target : {};
        const name = plainText(roomName(target.scene) || '');
        const labeltext = name ? getString('portalto', 'vrroomruntime_builtin', name) : Promise.resolve(plainText(item.name || ''));
        track(Promise.resolve(labeltext).then((text) => {
            if (disposed || record.disposed || !text) {
                return;
            }
            const label = makeLabel(text);
            label.position.set(0, marker.labelY, 0);
            record.group.add(label);
            record.label = label;
            refreshItem(record);
            return;
        }), item);
    };

    const buildPortal = (record) => {
        if (panoramic) {
            buildPortalMarkerRecord(record);
            return;
        }
        const item = record.item;
        const width = positive(item.width, 1.2);
        const height = positive(item.height, 2.2);
        const t = 0.08;
        const framematerial = new THREE.MeshStandardMaterial({color: COLOURS.frame, roughness: 0.7});
        [
            {size: [t, height, t], position: [-width / 2, height / 2, 0]},
            {size: [t, height, t], position: [width / 2, height / 2, 0]},
            {size: [width + t, t, t], position: [0, height, 0]},
            {size: [width + t, t / 2, t], position: [0, t / 4, 0]},
        ].forEach((part) => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]), framematerial.clone());
            mesh.position.set(part.position[0], part.position[1], part.position[2]);
            record.group.add(mesh);
        });
        framematerial.dispose();
        const plane = new THREE.Mesh(
            new THREE.PlaneGeometry(width, height),
            new THREE.MeshStandardMaterial({
                color: COLOURS.portal, emissive: COLOURS.portal, emissiveIntensity: 0.6,
                transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
            })
        );
        plane.position.set(0, height / 2, 0);
        record.group.add(plane);
        record.portal = plane;
        const target = item.target && typeof item.target === 'object' ? item.target : {};
        const name = plainText(roomName(target.scene) || '');
        const labeltext = name ? getString('portalto', 'vrroomruntime_builtin', name) : Promise.resolve(plainText(item.name || ''));
        track(Promise.resolve(labeltext).then((text) => {
            if (disposed || record.disposed || !text) {
                return;
            }
            const label = makeLabel(text);
            label.position.set(0, height + 0.25, 0);
            record.group.add(label);
            record.label = label;
            refreshItem(record);
            return;
        }), item);
    };

    const buildGrabbable = (record) => {
        const item = record.item;
        if (item.file && typeof item.file === 'object') {
            loadModel(record, item.file, Number(item.fit), true);
            return;
        }
        const size = vec3(item.size, [0.2, 0.2, 0.2]).map((v) => (v > 0 ? v : 0.2));
        const mesh = primitive(item.shape, size, colourOf(item.color, COLOURS.grabbable));
        record.group.add(mesh);
    };

    const buildMedia = (record) => {
        const item = record.item;
        const url = editor ? null : resolveUrl(item.file);
        const isvideo = item.media === 'video';
        if (isvideo) {
            const width = positive(item.width, 1.6);
            let element = null;
            let material;
            if (url) {
                element = document.createElement('video');
                element.playsInline = true;
                element.setAttribute('playsinline', '');
                element.preload = 'metadata';
                element.loop = !!item.loop;
                element.src = url;
                const texture = new THREE.VideoTexture(element);
                texture.colorSpace = THREE.SRGBColorSpace;
                material = new THREE.MeshBasicMaterial({map: texture, side: THREE.DoubleSide});
            } else {
                material = new THREE.MeshBasicMaterial({color: 0x111418, side: THREE.DoubleSide});
            }
            const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 9 / 16), material);
            record.group.add(plane);
            if (element) {
                element.addEventListener('loadedmetadata', () => {
                    if (disposed || record.disposed || !(element.videoWidth > 0 && element.videoHeight > 0)) {
                        return;
                    }
                    plane.geometry.dispose();
                    plane.geometry = new THREE.PlaneGeometry(width, width * element.videoHeight / element.videoWidth);
                });
                record.media = element;
            }
        } else {
            const body = new THREE.Mesh(
                new THREE.BoxGeometry(0.25, 0.35, 0.2),
                new THREE.MeshStandardMaterial({color: COLOURS.speaker, roughness: 0.6})
            );
            const cone = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.05, 0.03, 24),
                new THREE.MeshStandardMaterial({color: 0x6c757d, roughness: 0.4})
            );
            cone.rotation.x = Math.PI / 2;
            cone.position.set(0, 0.03, 0.11);
            record.group.add(body);
            record.group.add(cone);
            if (url) {
                const element = document.createElement('audio');
                element.preload = 'metadata';
                element.loop = !!item.loop;
                element.src = url;
                record.media = element;
            }
        }
        const title = plainText(item.name || '');
        if (title) {
            const label = makeLabel(title);
            label.position.set(0, isvideo ? positive(item.width, 1.6) * 9 / 32 + 0.25 : 0.45, 0);
            record.group.add(label);
            record.label = label;
        }
        if (record.media && item.autoplay) {
            Promise.resolve(record.media.play()).catch(() => null);
        }
    };

    // Visibility, hidden dimming and lock dimming of one interactable.
    const refreshItem = (record) => {
        const ishidden = hidden.has(record.item.id);
        if (editor) {
            record.group.visible = true;
            setOpacity(record.group, ishidden ? DIMMED : 1);
            return;
        }
        record.group.visible = !ishidden;
        if (record.sphere) {
            let opacity = STATE_OPACITY[record.state] || 1;
            if (lockfn && lockfn(record.item)) {
                opacity = Math.min(opacity, DIMMED);
            }
            record.baseopacity = opacity;
            record.sphere.material.opacity = opacity;
            if (record.ring) {
                record.ring.material.opacity = 0.45 * opacity;
            }
            if (record.label) {
                record.label.material.opacity = opacity * (record.labelshown === undefined ? 1 : record.labelshown);
            }
        }
    };

    const refreshProp = (record) => {
        const ishidden = hidden.has(record.prop.id);
        if (editor) {
            record.mesh.visible = true;
            setOpacity(record.mesh, ishidden ? DIMMED : 1);
        } else {
            record.mesh.visible = !ishidden;
        }
    };

    const releaseMedia = (record) => {
        if (record.media) {
            try {
                record.media.pause();
                record.media.removeAttribute('src');
                record.media.load();
            } catch (e) {
                // A media element that never loaded has nothing to release.
            }
            record.media = null;
        }
    };

    const buildInteractable = (item) => {
        if (omit.has(item.id)) {
            // Shown another way by the viewer (the escape room's story as the intro card).
            return Promise.resolve();
        }
        const group = new THREE.Group();
        // Readers prefer the placement by direction (photo rooms) over the stored position.
        const placed = placementTransform(item);
        if (placed) {
            group.rotation.order = placed.order;
            applyTransform(group, {position: placed.position, rotation: placed.rotation});
        } else {
            applyTransform(group, {position: vec3(item.position, [0, 0, 0]), rotation: vec3(item.rotation, [0, 0, 0])});
        }
        group.userData.vrroomItem = item.id;
        group.userData.vrroomKind = item.kind;
        group.name = `vrroom-item-${item.id}`;
        const record = {item: item, kind: item.kind, group: group, pickable: group, sphere: null, label: null,
            media: null, portal: null, disposed: false};
        const before = loads.length;
        switch (item.kind) {
            case 'hotspot':
                buildHotspot(record);
                break;
            case 'model':
                applyTransform(group, {scale: vec3(item.scale, [1, 1, 1])});
                loadModel(record, item.file, Number(item.fit), false);
                break;
            case 'image':
                buildImage(record);
                break;
            case 'text':
                group.add(makeTextBoard(plainText(item.text || item.name || ''), positive(item.width, 2)));
                break;
            case 'portal':
                buildPortal(record);
                break;
            case 'grabbable':
                buildGrabbable(record);
                break;
            case 'media':
                buildMedia(record);
                break;
            default:
                break;
        }
        if (placed && panoramic && (item.kind === 'hotspot' || item.kind === 'portal')) {
            // Far markers grow a little, so they stay easy to see and to hit on the photo.
            group.scale.setScalar(Math.max(1, placed.distance / 3));
        }
        root.add(group);
        items.set(item.id, record);
        refreshItem(record);
        return Promise.all(loads.slice(before)).then(() => undefined);
    };

    const buildProp = (prop) => {
        const size = vec3(prop.size, [1, 1, 1]).map((v) => (v > 0 ? v : 1));
        const mesh = primitive(prop.shape, size, colourOf(prop.color, COLOURS.prop));
        applyTransform(mesh, {position: vec3(prop.position, [0, 0, 0]), rotation: vec3(prop.rotation, [0, 0, 0])});
        mesh.userData.vrroomProp = prop.id;
        mesh.name = `vrroom-prop-${prop.id}`;
        root.add(mesh);
        const record = {prop: prop, mesh: mesh};
        props.set(prop.id, record);
        refreshProp(record);
    };

    const makeZoneHelper = (zone) => {
        const helper = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial({color: COLOURS.zone, transparent: true, opacity: 0.15, depthWrite: false})
        );
        const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(helper.geometry),
            new THREE.LineBasicMaterial({color: COLOURS.zone, transparent: true, opacity: 0.8})
        );
        helper.add(edges);
        const c = vec3(zone.center, [0, 1.5, 0]);
        const s = vec3(zone.size, [2, 3, 2]).map((v) => (v > 0 ? v : 1));
        helper.position.set(c[0], c[1], c[2]);
        helper.scale.set(s[0], s[1], s[2]);
        helper.userData.vrroomZone = zone.id;
        helper.name = `vrroom-zone-${zone.id}`;
        root.add(helper);
        return helper;
    };

    const buildZone = (zone) => {
        zones.set(zone.id, {zone: zone, helper: zonesvisible ? makeZoneHelper(zone) : null});
    };

    const buildSpawn = (spawn) => {
        let helper = null;
        if (editor) {
            helper = new THREE.Group();
            const material = new THREE.MeshBasicMaterial({color: COLOURS.spawn});
            const disc = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 32), material);
            disc.rotation.x = -Math.PI / 2;
            disc.position.y = 0.02;
            helper.add(disc);
            const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 16), material.clone());
            // The cone points along −z, the direction a yaw of 0 looks at.
            arrow.rotation.x = -Math.PI / 2;
            arrow.position.set(0, 0.1, -0.35);
            helper.add(arrow);
            const p = vec3(spawn.position, [0, 0, 0]);
            helper.position.set(p[0], p[1], p[2]);
            helper.rotation.y = (Number(spawn.yaw) || 0) * DEG;
            helper.userData.vrroomSpawn = spawn.id;
            helper.name = `vrroom-spawn-${spawn.id}`;
            root.add(helper);
        }
        spawns.set(spawn.id, {spawn: spawn, helper: helper});
    };

    const removeObject = (object) => {
        if (object.parent) {
            object.parent.remove(object);
        }
        disposeTree(object);
    };

    const removeRecord = (kind, id) => {
        if (kind === 'interactable') {
            const record = items.get(id);
            if (record) {
                record.disposed = true;
                releaseMedia(record);
                removeObject(record.group);
                items.delete(id);
            }
        } else if (kind === 'prop') {
            const record = props.get(id);
            if (record) {
                removeObject(record.mesh);
                props.delete(id);
            }
        } else if (kind === 'zone') {
            const record = zones.get(id);
            if (record) {
                if (record.helper) {
                    removeObject(record.helper);
                }
                zones.delete(id);
            }
        } else if (kind === 'spawn') {
            const record = spawns.get(id);
            if (record) {
                if (record.helper) {
                    removeObject(record.helper);
                }
                spawns.delete(id);
            }
        }
    };

    // The environment, with a plain hall when an uploaded environment fails to load or a room from a
    // room pack is not installed. The hall is centred on the stored bounds (a pack room's bounds need
    // not be centred on the origin).
    // A 360° photo that fails to load keeps a plain sky (never a hall): the room stays a photo room.
    const makeEnvironment = (environment) => {
        // The fallback hall's centre, set in the catch and applied after the chain (no nested promise).
        let offset = null;
        const envoptions = {textureloader: textureloader, maxTextureSize: options.maxTextureSize, phone: options.phone};
        return buildEnvironment(THREE, environment, loader, resolveUrl, envoptions).catch((error) => {
            const env = environment || {};
            onLoadError(error, {kind: 'environment', type: env.type});
            if (isPanoramaEnv(env)) {
                return buildPanoramaPlaceholder(THREE, env);
            }
            const b = env.bounds && Array.isArray(env.bounds.min) && Array.isArray(env.bounds.max) ? env.bounds : null;
            const width = b ? Math.max(2, Number(b.max[0]) - Number(b.min[0]) + 0.8) : 12;
            const length = b ? Math.max(2, Number(b.max[2]) - Number(b.min[2]) + 0.8) : 12;
            const cx = b ? (Number(b.max[0]) + Number(b.min[0])) / 2 : 0;
            const cz = b ? (Number(b.max[2]) + Number(b.min[2])) / 2 : 0;
            if (Number.isFinite(cx) && Number.isFinite(cz)) {
                offset = {x: cx, z: cz};
            }
            return buildEnvironment(THREE, Object.assign({}, env, {
                type: 'preset',
                file: null,
                shape: {kind: 'hall', width: width, length: length, height: 3, ceiling: false},
            }), loader, resolveUrl);
        }).then((result) => {
            if (offset && result && result.group) {
                result.group.position.set(offset.x, 0, offset.z);
            }
            return result;
        });
    };

    // Whether a station's label is hidden: too far away (beyond LABEL_FAR the marker stays, the text
    // goes; not on a 360° photo, whose markers sit far out on the sphere), or its station out of
    // sight behind the room or a prop (checked a few times a second).
    const sightray = new THREE.Raycaster();
    const labelHidden = (record, where, campos, distance, dt) => {
        if (distance > LABEL_FAR && !panoramic) {
            return true;
        }
        record.sightclock = (record.sightclock || 0) - dt;
        if (record.sightclock > 0) {
            return !!record.outofsight;
        }
        record.sightclock = LABEL_SIGHT_TIME;
        const blockers = [];
        if (handle.environment && !handle.environment.panorama && handle.environment.group) {
            blockers.push(handle.environment.group);
        }
        props.forEach((prop) => {
            if (prop.mesh.visible) {
                blockers.push(prop.mesh);
            }
        });
        const anchor = record.sphere || record.label;
        const target = anchor.getWorldPosition(new THREE.Vector3());
        const direction = target.clone().sub(campos);
        const length = direction.length();
        if (length < 1e-3 || !blockers.length) {
            record.outofsight = false;
            return false;
        }
        sightray.set(campos, direction.divideScalar(length));
        sightray.far = length - 0.3;
        record.outofsight = sightray.intersectObjects(blockers, true).some((hit) => hit.object.isMesh && hit.object.visible);
        return record.outofsight;
    };

    const handle = {
        root: root,
        environment: null,
        items: items,
        props: props,
        zones: zones,
        spawns: spawns,
        ready: null,

        /**
         * Animate hotspot markers and portals.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {number} t Seconds since the start.
         */
        update(dt, t) {
            const still = reducedMotion();
            const pulse = still ? 1 : 1 + 0.12 * Math.sin(t * 3.5);
            items.forEach((record) => {
                if (record.sphere) {
                    // Only the next station pulses (gently; not at all under prefers-reduced-motion).
                    let size = BADGE_SIZE * (record.state === 'next' ? pulse : 1);
                    if (typeof record.pop === 'number') {
                        record.pop += dt;
                        size *= 1 + 0.6 * Math.sin(Math.PI * Math.min(1, record.pop / POP_TIME));
                        if (record.pop >= POP_TIME) {
                            record.pop = null;
                        }
                    }
                    record.sphere.scale.set(size, size, 1);
                    if (record.ring && record.state === 'next' && !still) {
                        record.ring.scale.setScalar(1 + 0.15 * (0.5 + 0.5 * Math.sin(t * 3.5)));
                    } else if (record.ring) {
                        record.ring.scale.setScalar(1);
                    }
                }
                if (record.portal) {
                    record.portal.material.opacity = 0.4 + 0.1 * Math.sin(t * 2);
                    record.portal.material.emissiveIntensity = 0.5 + 0.2 * Math.sin(t * 2.6);
                }
            });
        },

        /**
         * Set the hidden ids: invisible in the room, dimmed in the editor.
         *
         * @param {Set|string[]} set Hidden ids.
         */
        setHidden(set) {
            hidden = new Set(set instanceof Set || Array.isArray(set) ? set : []);
            items.forEach(refreshItem);
            props.forEach(refreshProp);
        },

        /**
         * Dim the hotspots for which fn(item) is true (room only).
         *
         * @param {Function|null} fn fn(item) → bool.
         */
        setLocked(fn) {
            lockfn = typeof fn === 'function' ? fn : null;
            items.forEach(refreshItem);
        },

        /**
         * Show each station's state from the task graph: fn(item) gives 'todo', 'next' (pulses),
         * 'done' (a tick, dimmed) or 'locked' (a padlock, dimmed).
         *
         * @param {Function|null} fn fn(item) → state.
         */
        setStates(fn) {
            items.forEach((record) => {
                if (record.badgecanvas) {
                    const state = typeof fn === 'function' ? fn(record.item) : 'todo';
                    showState(record, BADGE_COLOURS[state] ? state : 'todo');
                }
            });
            statesshown = true;
        },

        /**
         * The title of the first shown station in the given state, as plain text ('' when none).
         *
         * @param {string} state The state ('next').
         * @returns {string}
         */
        stationTitle(state) {
            for (const record of items.values()) {
                if (record.badgecanvas && record.state === state && record.group.visible) {
                    return plainText((record.item.content && record.item.content.title) || record.item.name || '');
                }
            }
            return '';
        },

        /**
         * The world position of the badge of the first station in the given state, or null.
         *
         * @param {string} state The state ('next').
         * @param {Object} target THREE.Vector3 to fill.
         * @returns {Object|null} target, or null when there is none (or it is hidden)
         */
        stationPosition(state, target) {
            for (const record of items.values()) {
                if (record.badgecanvas && record.state === state && record.group.visible) {
                    return record.sphere.getWorldPosition(target);
                }
            }
            return null;
        },

        /**
         * Keep labels from covering each other on screen: the nearer label of two that overlap stays,
         * the farther one fades. A few labels per room, so a plain pairwise check per frame. A label
         * fades out whole beyond LABEL_FAR, when its station is out of sight, and under the HUD's top row.
         *
         * @param {Object} camera THREE.PerspectiveCamera.
         * @param {number} dt Seconds since the last frame.
         * @param {number} [viewheight] Height of the view (px): labels fade under the HUD's top row.
         */
        declutter(camera, dt, viewheight = 0) {
            if (editor) {
                return;
            }
            const labels = [];
            const projected = new THREE.Vector3();
            const scale = new THREE.Vector3();
            const campos = camera.getWorldPosition(new THREE.Vector3());
            const step = Number(dt) || 0;
            // The HUD's row of buttons along the top of the stage: no label is drawn there.
            const hudtop = viewheight > 0 ? 1 - 2 * LABEL_HUD_PX / viewheight : 2;
            items.forEach((record) => {
                if (!record.label || !record.group.visible) {
                    return;
                }
                record.label.getWorldPosition(projected);
                const distance = projected.distanceTo(campos);
                const hidden = labelHidden(record, projected, campos, distance, step);
                projected.project(camera);
                record.label.getWorldScale(scale);
                const w = scale.x * camera.projectionMatrix.elements[0];
                const h = scale.y * camera.projectionMatrix.elements[5];
                labels.push({record: record, distance: distance, x: projected.x, y: projected.y, w: w, h: h,
                    front: projected.z < 1, hidden: hidden || projected.y + h / 2 > hudtop});
            });
            labels.sort((a, b) => a.distance - b.distance);
            const kept = [];
            const rate = Math.min(1, step * 8);
            labels.forEach((label) => {
                const covered = !label.front || kept.some((k) => Math.abs(k.x - label.x) < (k.w + label.w) / 2 &&
                    Math.abs(k.y - label.y) < (k.h + label.h) / 2);
                if (!covered && !label.hidden) {
                    kept.push(label);
                }
                const record = label.record;
                let goal = covered ? LABEL_BEHIND : 1;
                if (label.hidden) {
                    goal = 0;
                }
                const shown = record.labelshown === undefined ? 1 : record.labelshown;
                record.labelshown = shown + (goal - shown) * rate;
                const base = record.baseopacity === undefined ? 1 : record.baseopacity;
                // The whole label fades (one opacity), and an invisible one is not drawn at all.
                record.label.material.opacity = base * record.labelshown;
                record.label.visible = record.labelshown > 0.02;
            });
        },

        /**
         * Show or hide the zones as translucent boxes (always shown in the editor).
         *
         * @param {boolean} visible Whether zone boxes are shown.
         */
        setZonesVisible(visible) {
            zonesvisible = editor || !!visible;
            zones.forEach((record) => {
                if (zonesvisible && !record.helper) {
                    record.helper = makeZoneHelper(record.zone);
                } else if (!zonesvisible && record.helper) {
                    removeObject(record.helper);
                    record.helper = null;
                }
            });
        },

        /**
         * Objects a click or a controller ray can hit: the environment (not a 360° photo), visible
         * props and interactables, and the zone boxes while they are shown.
         *
         * @returns {Object[]} THREE.Object3D list
         */
        pickTargets() {
            const targets = [];
            if (handle.environment && !handle.environment.panorama) {
                targets.push(handle.environment.group);
            }
            props.forEach((record) => {
                if (record.mesh.visible) {
                    targets.push(record.mesh);
                }
            });
            items.forEach((record) => {
                if (record.group.visible) {
                    targets.push(record.group);
                }
            });
            zones.forEach((record) => {
                if (record.helper) {
                    targets.push(record.helper);
                }
            });
            return targets;
        },

        /**
         * What a hit object belongs to.
         *
         * @param {Object} object3d THREE.Object3D that was hit.
         * @returns {Object|null} {kind: 'interactable'|'prop'|'zone'|'spawn', id}
         */
        findPickable(object3d) {
            let object = object3d;
            while (object) {
                const data = object.userData || {};
                if (data.vrroomItem !== undefined) {
                    return {kind: 'interactable', id: data.vrroomItem};
                }
                if (data.vrroomProp !== undefined) {
                    return {kind: 'prop', id: data.vrroomProp};
                }
                if (data.vrroomZone !== undefined) {
                    return {kind: 'zone', id: data.vrroomZone};
                }
                if (data.vrroomSpawn !== undefined) {
                    return {kind: 'spawn', id: data.vrroomSpawn};
                }
                if (object === root) {
                    return null;
                }
                object = object.parent;
            }
            return null;
        },

        /**
         * (Re)build one object.
         *
         * @param {string} kind interactable, prop, zone or spawn.
         * @param {Object} data The scene object.
         * @returns {Promise} settles when its files have loaded (or failed)
         */
        addOrUpdate(kind, data) {
            if (!data || typeof data.id !== 'string') {
                return Promise.resolve();
            }
            removeRecord(kind, data.id);
            if (kind === 'interactable') {
                return buildInteractable(data);
            }
            if (kind === 'prop') {
                buildProp(data);
            } else if (kind === 'zone') {
                buildZone(data);
            } else if (kind === 'spawn') {
                buildSpawn(data);
            }
            return Promise.resolve();
        },

        /**
         * Remove one object.
         *
         * @param {string} kind interactable, prop, zone or spawn.
         * @param {string} id Its id.
         */
        remove(kind, id) {
            removeRecord(kind, id);
        },

        /**
         * Replace the environment.
         *
         * @param {Object} environment The scene's environment.
         * @returns {Promise}
         */
        setEnvironment(environment) {
            panoramic = isPanoramaEnv(environment);
            return makeEnvironment(environment).then((env) => {
                if (disposed) {
                    disposeTree(env.group);
                    return undefined;
                }
                if (handle.environment) {
                    removeObject(handle.environment.group);
                }
                handle.environment = env;
                root.add(env.group);
                return undefined;
            });
        },

        /** Release every object, media element and GPU resource of the room. */
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            items.forEach((record) => {
                record.disposed = true;
                releaseMedia(record);
            });
            if (root.parent) {
                root.parent.remove(root);
            }
            disposeTree(root);
            items.clear();
            props.clear();
            zones.clear();
            spawns.clear();
        },
    };

    return handle.setEnvironment(doc.environment).then(() => {
        (Array.isArray(doc.props) ? doc.props : []).forEach((prop) => {
            if (prop && typeof prop.id === 'string') {
                buildProp(prop);
            }
        });
        (Array.isArray(doc.zones) ? doc.zones : []).forEach((zone) => {
            if (zone && typeof zone.id === 'string') {
                buildZone(zone);
            }
        });
        (Array.isArray(doc.spawn) ? doc.spawn : []).forEach((spawn) => {
            if (spawn && typeof spawn.id === 'string') {
                buildSpawn(spawn);
            }
        });
        (Array.isArray(doc.interactables) ? doc.interactables : []).forEach((item) => {
            if (item && typeof item.id === 'string') {
                buildInteractable(item);
            }
        });
        handle.ready = allSettledToUndefined(loads);
        return handle;
    });
};
