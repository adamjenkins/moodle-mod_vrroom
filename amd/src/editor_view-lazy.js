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
 * The room editor's 3D preview: the room drawn by the run mode's own scene builder, three ways to move round it
 * (mod_vrroom/editor_navigate: Walk as a visitor does, an orbit Overview, a Plan per floor), click selection,
 * placing a new thing with a click, dragging a thing along the floor or a wall, and a move/rotate/resize gizmo
 * for fine work.
 *
 * The gizmo wiring follows mod_gear's viewer: OrbitControls plus TransformControls, with
 * 'dragging-changed' switching the orbit camera off while dragging and the change committed when
 * the drag ends.
 *
 * A photo room (360° photo surroundings) is shown from its centre: dragging looks around, the
 * wheel zooms by field of view, there is no gizmo, and a click on the photo with a thing selected
 * moves that thing to the clicked direction (mod_vrroom/editor_photo writes its placement).
 *
 * @module     mod_vrroom/editor_view-lazy
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import {GLTFLoader, OrbitControls, TransformControls} from 'vrroomruntime_builtin/three-lazy';
import {buildScene, readTransform} from 'vrroomruntime_builtin/scenebuilder';
import {createWalk, viewDistance} from 'vrroomruntime_builtin/environment';
import {GAP as PAINTGAP, scalePaint} from 'vrroomruntime_builtin/paint';
import {createLying} from 'vrroomruntime_builtin/lieswith';
import {isDecal} from 'vrroomruntime_builtin/util';
import {boardPlaces, boardsBlocked} from 'vrroomruntime_builtin/exhibitreadouts';
import {placesFor} from 'vrroomruntime_builtin/exhibitplaces';
import {register as registerMozLightmap} from 'vrroomruntime_builtin/mozlightmap';
import {register as mendingNormals} from 'vrroomruntime_builtin/normals';
import Log from 'core/log';
import Notification from 'core/notification';
import {getString} from 'core/str';
import {COLLECTIONS, clone, exhibitKey, findRef, findScene} from 'mod_vrroom/editor_model-lazy';
import {findAsset} from 'mod_vrroom/editor_assets-lazy';
import {displayName, propLabel} from 'mod_vrroom/editor_inspector-lazy';
import {boundsOf, keepInside, moveStation} from 'mod_vrroom/editor_layout-lazy';
import {EYE, directionToAngles, isPhotoScene, placementOf, setPlacement} from 'mod_vrroom/editor_photo-lazy';
import {belowOf, placeOn} from 'mod_vrroom/editor_held-lazy';
import {createLinesLayer} from 'mod_vrroom/editor_lines-lazy';
import {createPeopleLayer, personOfHit} from 'mod_vrroom/editor_people-lazy';
import {createNavigator} from 'mod_vrroom/editor_navigate-lazy';
import {canPaintAt, init as initPaint, layOn, rotationOn} from 'mod_vrroom/editor_paint-lazy';
import {shownDisc} from 'mod_vrroom/editor_skydisc-lazy';
import {KIND as ROOMLABEL, clampPosition, drawnKey, labelIdOf, labelObject, labelsOf, positionsOf}
    from 'mod_vrroom/editor_roomlabels-lazy';

/** Least size (px across on the screen) of a role-play place's ring in the editor. */
const ROLEPLACE_PX = 26;

/** How far the orbit camera may move back from its target (m); the far plane allows for it. */
const ORBIT_MOST = 120;

/** What "Put it where I am standing" can put: a station, a start point, a role-play place. */
const PUTTABLE = ['zone', 'spawn', 'roleplace'];

/** Gizmo modes each kind of thing allows. */
const MODES = Object.freeze({
    environment: [],
    spawn: ['translate', 'rotate'],
    roleplace: ['translate', 'rotate'],
    zone: ['translate', 'scale'],
    prop: ['translate', 'rotate', 'scale'],
    hotspot: ['translate'],
    interactable: ['translate', 'rotate', 'scale'],
    // A room label faces the viewer by itself, and its size is a field: it only moves.
    roomlabel: ['translate'],
});

/** Things that hang on a wall when placed on one (a picture, a text board, a video screen). */
const WALLKINDS = ['image', 'text', 'media', 'paint'];

/** How far in front of a wall a hung thing is put (m). */
const WALLGAP = 0.03;

/** Pointer travel (px) below which a press and release is a click. */
const CLICKSLOP = 5;

/** Selection outline colour. */
const SELECTIONCOLOUR = 0x2f80ed;

/** Colours of a picture slot's outline: empty, filled, under a dragged file. */
const SLOTCOLOURS = {empty: 0xf0a020, filled: 0x2fb37a, target: 0x2f80ed};

/** Metres around a start point that should be free of walls and furniture. */
const CLEARANCE = 0.5;

/** Heights (metres above the start point) of the rays that look for walls around it: knee and chest. */
const CLEARANCEHEIGHTS = [0.5, 1.2];

/** @var {number} How long (ms) a change of surroundings waits for a room's walk mesh. */
const WALKWAIT = 4000;

/** Eye height (metres) of the ray that looks for furniture under a start point. */
const EYEHEIGHT = 1.6;

/** Highest surface (metres above the start point) that still counts as the floor. */
const FLOORTOLERANCE = 0.4;

/**
 * @var {number} How far above a station or object (m) the room counts as furniture over it: a table top over a
 * model on the floor, a shelf over a marker. A balcony or a ceiling higher than that is no furniture.
 */
const OVERHEAD = 1.1;

/** Field of view (degrees) of the editor camera, and its limits when zooming in a photo room. */
const FOV = 60;
const PHOTOFOV = [30, 90];

/** Orbit target distance (metres) in a photo room: just ahead of the eye, so dragging turns the view. */
const PHOTOTARGET = 0.01;

/**
 * Whether the browser can create a WebGL context.
 *
 * @returns {boolean}
 */
export const isWebGLAvailable = () => {
    try {
        if (!window.WebGLRenderingContext) {
            return false;
        }
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl) {
            return false;
        }
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) {
            lose.loseContext();
        }
        return true;
    } catch (e) {
        return false;
    }
};

/**
 * Round to 3 decimals.
 *
 * @param {number} value Value.
 * @returns {number}
 */
const r3 = (value) => Math.round(value * 1000) / 1000;

/**
 * An object's rotation in degrees, as it is (readTransform() rounds it; writeTransform() rounds it as its kind needs).
 *
 * @param {Object} object3d THREE.Object3D
 * @returns {number[]}
 */
const exactRotation = (object3d) => [object3d.rotation.x, object3d.rotation.y, object3d.rotation.z].map((v) => v * 180 / Math.PI);

/**
 * A vector of three finite numbers, or a default.
 *
 * @param {*} value Value.
 * @param {number[]} fallback Default.
 * @returns {number[]}
 */
const vec3 = (value, fallback) => (Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(Number(v)))
    ? value.map(Number) : fallback.slice());

/**
 * Write a gizmo transform into the selected thing of a draft document.
 *
 * The thing stays inside the room's bounds, and a zone takes its station (the objects that name
 * it) along.
 *
 * @param {Object} draft Draft document.
 * @param {Object} ref Selection.
 * @param {Object} t {position, rotation, scale} from readTransform().
 * @param {string} mode Gizmo mode that made the change.
 * @param {Object} report Filled in: {clamped: whether the thing had to be kept inside the room}.
 * @returns {boolean} Whether anything could be written.
 */
const writeTransform = (draft, ref, t, mode, report) => { // eslint-disable-line complexity
    const object = findRef(draft, ref);
    if (!object || ref.kind === 'environment') {
        return false;
    }
    const scene = findScene(draft, ref.scene);
    const bounds = boundsOf(scene);
    const position = t.position.map(r3);
    if (ref.kind === ROOMLABEL) {
        // A room label: its centre, inside the room and within the server's limits (room_labels).
        object.position = clampPosition(position);
        report.clamped = keepInside(ROOMLABEL, object, bounds);
        return true;
    }
    // A painting lies on its wall: a tenth of a degree would lift its far end off it or into it.
    const fine = object.kind === 'paint' ? 1000 : 10;
    const rotation = t.rotation.map((v) => Math.round(v * fine) / fine);
    const scale = t.scale.map((v) => Math.max(0.01, Math.abs(v)));
    if (ref.kind === 'zone') {
        const before = vec3(object.center, position);
        object.center = position;
        report.clamped = keepInside('zone', object, bounds);
        moveStation(scene, object.id, object.center.map((v, i) => v - before[i]), bounds);
        if (mode === 'scale') {
            object.size = scale.map((v) => Math.max(0.05, r3(v)));
        }
        return true;
    }
    if (ref.kind === 'spawn' || ref.kind === 'roleplace') {
        // A start point or a role-play place: on the floor, turned about the vertical only.
        object.position = position;
        object.yaw = Math.round(rotation[1] * 10) / 10;
        report.clamped = keepInside(ref.kind, object, bounds);
        return true;
    }
    if (ref.kind === 'prop') {
        object.position = position;
        object.rotation = rotation;
        report.clamped = keepInside('prop', object, bounds);
        if (mode === 'scale') {
            const size = vec3(object.size, [1, 1, 1]);
            object.size = size.map((v, i) => Math.max(0.01, r3(v * scale[i])));
        }
        return true;
    }
    // Interactables. What lies on another thing is written as it lies there.
    const below = belowOf(scene, object);
    if (below) {
        Object.assign(object, placeOn(below, {position: position, rotation: t.rotation}));
    } else {
        object.position = position;
    }
    report.clamped = keepInside('interactable', object, bounds);
    if (object.kind !== 'hotspot' && !below) {
        object.rotation = rotation;
    }
    if (mode !== 'scale') {
        return true;
    }
    switch (object.kind) {
        case 'model':
            object.scale = scale.map(r3);
            break;
        case 'grabbable':
            if (object.file) {
                object.fit = Math.max(0.01, r3((Number(object.fit) > 0 ? Number(object.fit) : 0.3) * scale[0]));
            } else {
                object.size = vec3(object.size, [0.3, 0.3, 0.3]).map((v, i) => Math.max(0.01, r3(v * scale[i])));
            }
            break;
        case 'canvas':
            object.width = Math.min(6, Math.max(0.1, r3((Number(object.width) || 0.9) * scale[0])));
            object.height = Math.min(6, Math.max(0.1, r3((Number(object.height) || 0.65) * scale[1])));
            break;
        case 'portal':
            object.width = Math.max(0.01, r3((Number(object.width) > 0 ? Number(object.width) : 1.2) * scale[0]));
            object.height = Math.max(0.01, r3((Number(object.height) > 0 ? Number(object.height) : 2.2) * scale[1]));
            break;
        case 'paint':
            // As far as the arrows were pulled the most, both ways alike.
            scalePaint(object, scale.slice(0, 2).reduce((a, b) => (Math.abs(Math.log(b)) > Math.abs(Math.log(a)) ? b : a)));
            break;
        case 'image':
        case 'text':
        case 'media': {
            const fallback = object.kind === 'text' ? 2 : 1.6;
            object.width = Math.max(0.01, r3((Number(object.width) > 0 ? Number(object.width) : fallback) * scale[0]));
            break;
        }
    }
    return true;
};

/**
 * Start the 3D preview.
 *
 * @param {HTMLElement} stage The stage region (holds the canvas).
 * @param {Object} model The editor model.
 * @param {Object} context Editor context ({assets, actions: {deleteSelection, onMode, showMessage, keptInside,
 *     onClearance, openPerson(id, point)}}).
 * @returns {Object} {setMode(mode), getMode(), getPlacement(), loadWalk(url), getLookDirection(), isPhotoMode(), frame(), goTo(),
 *     goStart(), putHere(), startPlacing(), startPainting(), pickPoint(), getView(), setView(view), setSlots(slots), destroy()}
 */
export const init = (stage, model, context) => {
    const canvas = stage.querySelector('[data-region="vrroom-editor-canvas"]');
    const renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene3 = new THREE.Scene();
    scene3.background = new THREE.Color('#20242a');
    // The room's people, as in the room (editor_people-lazy.js); a click on one opens their card (handleClick).
    const people = createPeopleLayer(THREE, {loadModel: () => new Promise((resolve, reject) => {
        window.require(['vrroomruntime_builtin/live/avatarmodel-lazy'], resolve, reject);
    }), onBroken: (name, figure) => {
        getString('editorcharacterfigurebroken', 'mod_vrroom', {name: name, figure: propLabel(figure)}).then((text) => {
            // A notification is HTML, a person's name is not.
            const plain = document.createElement('span');
            plain.textContent = text;
            return Notification.addNotification({message: plain.innerHTML, type: 'warning'});
        }).catch((e) => Log.debug(e));
    }});
    scene3.add(people.group);
    // The ways of its rides along a line.
    const ways = createLinesLayer(THREE);
    scene3.add(ways.group);
    const syncPeople = (scene) => {
        ways.sync(scene && !isPhotoScene(scene) ? scene : null);
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        const spots = (def && Array.isArray(def.spots) ? def.spots : []).concat((scene && Array.isArray(scene.roleplaces)
            ? scene.roleplaces : []).filter((p) => p && p.pair && p.side)
            .map((p) => ({spot: `roleplay:${p.pair}:${p.side}`, position: p.position, yaw: Number(p.yaw) || 0})));
        people.sync(scene && !isPhotoScene(scene) ? scene : null, spots, (def && def.figures) || []).catch((e) => Log.debug(e));
    };
    const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 500);
    camera.position.set(0, 6, 12);
    // Hubs rooms keep their baked lighting (MOZ_lightmap), as in the viewer.
    const loader = mendingNormals(registerMozLightmap(new GLTFLoader()));
    const textureloader = new THREE.TextureLoader();

    const orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.screenSpacePanning = false;
    orbit.minDistance = 0.5;
    orbit.maxDistance = ORBIT_MOST;

    const gizmo = new TransformControls(camera, canvas);
    gizmo.setSize(0.9);
    const gizmohelper = gizmo.getHelper();
    scene3.add(gizmohelper);

    let destroyed = false;
    let handle = null;
    let token = 0;
    let built = {sceneid: null, environment: '', objects: new Map(), hidden: '', labels: '', labelmap: new Map()};
    let mode = 'translate';
    let selectionbox = null;
    // The selected exhibit's standing places, drawn on its floor while it is selected (exhibitplaces.js).
    let placemarks = null;
    // The room's picture slots, drawn as outlines over the room (setSlots()).
    const slotgroup = new THREE.Group();
    slotgroup.name = 'vrroom-editor-slots';
    scene3.add(slotgroup);
    let droptarget = null;
    // The painting mode (editor_paint-lazy), set below with the pointer's listeners.
    let painter = null;
    let queue = Promise.resolve();
    // Whether the drawn room is a photo room (camera at the centre, no gizmo).
    let photomode = false;
    // The thing the next click places (just added from Add): its selection, or null.
    let placing = null;
    // A thing being dragged along the floor or a wall: {ref, object, offset, start: {x, y}, moved}, or null.
    let dragging = null;

    /**
     * The walk data of the active room (a pack room's walk mesh, floors, stairs), from the editor's room list.
     *
     * @returns {Object|null} {walk, walkclear, stairs, levels}
     */
    const roomData = () => {
        const scene = model.getActiveScene();
        const env = scene && scene.environment ? scene.environment : null;
        if (!env || env.type !== 'pack') {
            return null;
        }
        return context.presets[`${env.pack}/${env.room}`] || null;
    };
    // Moving round the room (the click handler is set below, when the picking is defined).
    let clickHandler = () => false;
    const mover = createNavigator(THREE, {
        stage: stage,
        canvas: canvas,
        camera: camera,
        orbit: orbit,
        renderer: renderer,
        handle: () => handle,
        room: roomData,
        scene: () => model.getActiveScene(),
        onClick: (ndc) => clickHandler(ndc),
    });

    /**
     * Set the orbit camera up for a photo room (look around from the centre) or a walkable room.
     *
     * @param {boolean} on Photo room.
     */
    const setPhotoMode = (on) => {
        photomode = on;
        orbit.enablePan = !on;
        orbit.enableZoom = !on;
        orbit.rotateSpeed = on ? -0.35 : 1;
        orbit.minDistance = on ? 0 : 0.5;
        orbit.maxDistance = on ? PHOTOTARGET * 2 : ORBIT_MOST;
        // Pitch up to about 85 degrees either way.
        orbit.minPolarAngle = on ? 5 * Math.PI / 180 : 0;
        orbit.maxPolarAngle = on ? 175 * Math.PI / 180 : Math.PI;
        camera.fov = FOV;
        camera.updateProjectionMatrix();
        canvas.classList.toggle('vrroom-editor-photomode', on);
        // The editor lays itself out for a photo: the details go under it, so the photo has the whole width.
        const editor = canvas.closest('.vrroom-editor');
        if (editor) {
            editor.classList.toggle('vrroom-editor-photoroom', on);
        }
        mover.setPhoto(on);
    };

    /**
     * URL of a file reference, from the editor's asset list (a pack room from the environment list).
     *
     * @param {Object} fileref File reference, or {kind: 'pack', pack, room}.
     * @returns {string|null}
     */
    const resolveUrl = (fileref) => {
        if (fileref && fileref.kind === 'pack') {
            const p = context.presets[`${fileref.pack}/${fileref.room}`];
            return p && p.url ? p.url : null;
        }
        const asset = findAsset(context.assets, fileref);
        return asset ? asset.url : null;
    };

    /**
     * The hidden ids of the task graph.
     *
     * @returns {Set<string>}
     */
    const hiddenSet = () => {
        const graph = model.getDocument().graph || {};
        return new Set(Array.isArray(graph.hidden) ? graph.hidden : []);
    };

    /**
     * The three.js object that stands for a selection.
     *
     * @param {Object|null} ref Selection.
     * @returns {Object|null} THREE.Object3D
     */
    const objectFor = (ref) => {
        if (!handle || !ref) {
            return null;
        }
        let record = null;
        switch (ref.kind) {
            case 'interactable':
                record = handle.items.get(ref.id);
                return record ? record.group : null;
            case 'prop':
                record = handle.props.get(ref.id);
                return record ? record.mesh : null;
            case 'zone':
                record = handle.zones.get(ref.id);
                return record ? record.helper : null;
            case 'spawn':
                record = handle.spawns.get(ref.id);
                return record ? record.helper : null;
            case 'roleplace':
                record = handle.roleplaces ? handle.roleplaces.get(ref.id) : null;
                return record ? record.helper : null;
            case ROOMLABEL:
                // Drawn by buildScene() with userData.vrroomRoomLabel (scenebuilder.js).
                return labelObject(handle.root, ref.id);
        }
        return null;
    };

    // What lies on another thing is drawn there, and goes along when that is moved; but not while it is moved itself.
    const lying = createLying(THREE, {
        root: () => (handle ? handle.root : null),
        objectOf: (id) => {
            const object = objectFor({kind: 'interactable', id: id}) || objectFor({kind: 'prop', id: id});
            const held = gizmo.dragging ? gizmo.object : dragging && dragging.object;
            return object && object === held ? null : object;
        },
    });

    /**
     * The gizmo modes a selection allows.
     *
     * @param {Object|null} ref Selection.
     * @returns {string[]}
     */
    const modesFor = (ref) => {
        if (!ref) {
            return [];
        }
        if (ref.kind === 'interactable') {
            const item = findRef(model.getDocument(), ref);
            if (item && item.kind === 'exhibit') {
                // An exhibit keeps its package's size.
                return ['translate', 'rotate'];
            }
            return item && item.kind === 'hotspot' ? MODES.hotspot : MODES.interactable;
        }
        return MODES[ref.kind] || [];
    };

    /** Take the selected exhibit's standing places off the floor. */
    const clearPlaces = () => {
        if (placemarks) {
            placemarks.parent.remove(placemarks);
            placemarks.children.forEach((m) => {
                m.geometry.dispose();
                m.material.dispose();
            });
            placemarks = null;
        }
    };

    /**
     * Draw a selected exhibit's standing places on its floor, as the room shows them while a student's panel is open
     * (the room's furniture may take some of them there).
     *
     * @param {Object|null} ref The selection.
     */
    const showPlaces = (ref) => {
        clearPlaces();
        const item = ref && ref.kind === 'interactable' ? findRef(model.getDocument(), ref) : null;
        const record = item && item.kind === 'exhibit' && handle && handle.items ? handle.items.get(item.id) : null;
        if (!record || !record.group || !record.exhibit) {
            return;
        }
        const ex = record.exhibit;
        // The viewer puts the gauge boards on the right unless furniture is there (the presenter's place is opposite).
        const gauges = (!item.tools || item.tools.readouts !== false)
            && (ex.readouts || []).some((r) => (r.show || []).includes('gauge'));
        const local = placesFor(ex.size || [1, 1, 1], record.mount ? record.mount.position.y : 0, record.viewDistance || 1.7,
            gauges ? 1 : 0);
        placemarks = new THREE.Group();
        placemarks.name = 'vrroom-editor-exhibit-places';
        [...local.front, ...local.back, local.presenter].forEach((p) => {
            const mark = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 32), new THREE.MeshBasicMaterial({
                color: p.row === 'presenter' ? 0x4aa3ff : 0xffc107, transparent: true, opacity: 0.6, depthWrite: false,
                side: THREE.DoubleSide}));
            mark.rotation.x = -Math.PI / 2;
            mark.position.set(p.x, 0.02, p.z);
            mark.raycast = () => null;
            placemarks.add(mark);
        });
        record.group.add(placemarks);
    };

    /** Put the gizmo and the selection outline on the selected thing. */
    const attachGizmo = () => {
        if (selectionbox) {
            scene3.remove(selectionbox);
            selectionbox.geometry.dispose();
            selectionbox.material.dispose();
            selectionbox = null;
        }
        const ref = model.getSelection();
        showPlaces(ref);
        const object = objectFor(ref);
        if (!object) {
            gizmo.detach();
            return;
        }
        selectionbox = new THREE.BoxHelper(object, SELECTIONCOLOUR);
        scene3.add(selectionbox);
        if (photomode || placing) {
            // While a new thing waits for its click, its arrows stay away (they would take the click).
            // Things in a photo room move by clicking the photo or by the inspector's direction fields.
            gizmo.detach();
            return;
        }
        const modes = modesFor(ref);
        if (!modes.includes(mode)) {
            gizmo.detach();
            return;
        }
        gizmo.setMode(mode);
        gizmo.setSpace(mode === 'scale' ? 'local' : 'world');
        const yawonly = (ref.kind === 'spawn' || ref.kind === 'roleplace') && mode === 'rotate';
        gizmo.showX = !yawonly;
        gizmo.showZ = !yawonly;
        gizmo.showY = true;
        gizmo.attach(object);
    };

    /**
     * Comparable description of what is drawn for the active room.
     *
     * @param {Object} scene Scene document.
     * @returns {Map<string, string>} 'kind:id' => JSON
     */
    const snapshot = (scene) => {
        const objects = new Map();
        // Room labels are drawn with the room (built.labels): update() draws the room again when they change.
        Object.keys(COLLECTIONS).filter((kind) => kind !== ROOMLABEL).forEach((kind) => {
            (Array.isArray(scene[COLLECTIONS[kind]]) ? scene[COLLECTIONS[kind]] : []).forEach((object) => {
                if (object && object.id) {
                    objects.set(`${kind}:${object.id}`, JSON.stringify(object));
                }
            });
        });
        return objects;
    };

    /** Throw the drawn room away. */
    const disposeRoom = () => {
        gizmo.detach();
        clearPlaces();
        if (selectionbox) {
            scene3.remove(selectionbox);
            selectionbox = null;
        }
        if (handle) {
            scene3.remove(handle.root);
            handle.dispose();
            handle = null;
        }
        built = {sceneid: null, environment: '', objects: new Map(), hidden: '', labels: '', labelmap: new Map()};
    };

    /**
     * Point the camera at a room from its first start point.
     *
     * The camera stands a little behind and above the start point, but never outside the room's
     * walkable bounds: a start point near a wall would otherwise put it behind that wall.
     *
     * @param {Object} scene Scene document.
     */
    const placeCamera = (scene) => {
        const spawn = Array.isArray(scene.spawn) && scene.spawn.length ? scene.spawn[0] : {position: [0, 0, 0], yaw: 0};
        const p = vec3(spawn.position, [0, 0, 0]);
        const yaw = (Number(spawn.yaw) || 0) * Math.PI / 180;
        const forward = [-Math.sin(yaw), 0, -Math.cos(yaw)];
        if (photomode) {
            // At the centre, at eye height, looking where the start point faces.
            camera.position.set(0, EYE, 0);
            orbit.target.set(PHOTOTARGET * forward[0], EYE, PHOTOTARGET * forward[2]);
            orbit.update();
            return;
        }
        let x = p[0] - 3 * forward[0];
        let y = p[1] + 3;
        let z = p[2] - 3 * forward[2];
        const bounds = handle && handle.environment ? handle.environment.bounds : null;
        if (bounds && Array.isArray(bounds.min) && Array.isArray(bounds.max)) {
            const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
            x = clamp(x, bounds.min[0], bounds.max[0]);
            z = clamp(z, bounds.min[2], bounds.max[2]);
            if (bounds.max[1] > bounds.min[1] + 0.5) {
                y = clamp(y, bounds.min[1] + 0.5, bounds.max[1] - 0.2);
            }
        }
        camera.position.set(x, y, z);
        orbit.target.set(p[0] + 4 * forward[0], p[1] + 1, p[2] + 4 * forward[2]);
        orbit.update();
    };

    /**
     * How close a start point is to the room's walls, furniture or blocks.
     *
     * Rays at knee and chest height in eight directions, and one down from eye height (a counter
     * or a table under the start point). Cheap enough to run after every change.
     *
     * @param {Object} spawn Start point document.
     * @returns {number|null} Metres to the nearest surface within CLEARANCE, 0 when standing on
     *     furniture, or null when nothing is that close.
     */
    const clearanceOf = (spawn) => {
        if (!handle || !handle.environment || !handle.environment.group) {
            return null;
        }
        const targets = [handle.environment.group];
        handle.props.forEach((record) => {
            if (record && record.mesh && record.mesh.visible) {
                targets.push(record.mesh);
            }
        });
        handle.root.updateMatrixWorld(true);
        const p = vec3(spawn.position, [0, 0, 0]);
        const ray = new THREE.Raycaster();
        let nearest = null;
        CLEARANCEHEIGHTS.forEach((height) => {
            const origin = new THREE.Vector3(p[0], p[1] + height, p[2]);
            for (let i = 0; i < 8; i++) {
                const angle = i * Math.PI / 4;
                ray.set(origin, new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)));
                ray.far = CLEARANCE;
                const hit = ray.intersectObjects(targets, true)[0];
                if (hit && (nearest === null || hit.distance < nearest)) {
                    nearest = hit.distance;
                }
            }
        });
        ray.set(new THREE.Vector3(p[0], p[1] + EYEHEIGHT, p[2]), new THREE.Vector3(0, -1, 0));
        ray.far = EYEHEIGHT - FLOORTOLERANCE;
        if (ray.intersectObjects(targets, true).length) {
            nearest = 0;
        }
        return nearest;
    };

    /**
     * Whether a station zone or an object stands in the surroundings' furniture: one ray down from OVERHEAD
     * above its position (a zone's centre) meets the room's own model (not the props) higher than the floor
     * tolerance. Something on a table top is fine, something under it or inside it is not; a balcony or a
     * ceiling above it is not furniture.
     *
     * @param {Object} object Zone, prop or interactable document.
     * @returns {boolean}
     */
    const inFurniture = (object) => {
        if (!handle || !handle.environment || !handle.environment.group || !object || object.with) {
            return false;
        }
        handle.root.updateMatrixWorld(true);
        const p = vec3(object.position || object.center, [0, 0, 0]);
        const ray = new THREE.Raycaster();
        ray.set(new THREE.Vector3(p[0], p[1] + OVERHEAD, p[2]), new THREE.Vector3(0, -1, 0));
        ray.far = OVERHEAD - FLOORTOLERANCE;
        return ray.intersectObjects([handle.environment.group], true).length > 0;
    };

    /**
     * Whether an exhibit's readout boards stand in the surroundings' furniture on both of its sides (the viewer puts
     * them on whichever side is clear: exhibitreadouts.js boardsBlocked()).
     *
     * @param {Object} object Interactable document.
     * @returns {boolean}
     */
    const boardsInFurniture = (object) => {
        const record = object.kind === 'exhibit' && handle && handle.items ? handle.items.get(object.id) : null;
        const ex = record ? record.exhibit : null;
        const offered = !object.tools || object.tools.readouts !== false;
        const count = ex && offered ? (ex.readouts || []).filter((r) => (r.show || []).includes('gauge')).length : 0;
        if (!count || !record.group || !handle.environment || !handle.environment.group) {
            return false;
        }
        const size = ex.size || [1, 1, 1];
        const mounted = record.mount ? record.mount.position.y : 0;
        const floor = record.group.getWorldPosition(new THREE.Vector3()).y;
        return [1, -1].every((side) => boardsBlocked(THREE, record.group,
            boardPlaces(size, mounted, record.viewDistance || 1.7, count, side), handle.environment.group, floor));
    };

    /**
     * The collections whose things are checked against the furniture (start points have their own test). A zone
     * is a tall volume, not a thing; pictures, text boards and video screens hang on walls and over furniture.
     */
    const FURNITURECHECKED = ['prop', 'interactable', 'roleplace'];
    const HANGING = ['image', 'text', 'media'];

    // The last cramped start points and things in furniture told to the editor.
    let lastclearance = '';

    /**
     * Tell the editor which start points of the drawn room are cramped, and which stations and
     * objects stand in furniture (after the surroundings changed, for example), when that changes.
     */
    const checkClearance = () => {
        const scene = model.getActiveScene();
        if (!scene || !handle || !context.actions.onClearance) {
            return;
        }
        const cramped = [];
        const buried = [];
        if (photomode) {
            // Nobody walks in a photo room: nothing can be cramped.
            const key = JSON.stringify([scene.id, cramped, buried]);
            if (key !== lastclearance) {
                lastclearance = key;
                context.actions.onClearance(cramped, buried);
            }
            return;
        }
        (Array.isArray(scene.spawn) ? scene.spawn : []).forEach((spawn, index) => {
            if (!spawn) {
                return;
            }
            const distance = clearanceOf(spawn);
            if (distance !== null) {
                // An unnamed start point is named by its number in the outline, never by its id.
                const name = typeof spawn.name === 'string' ? spawn.name.trim() : '';
                cramped.push({id: spawn.id, name: name, number: index + 1, distance: r3(distance)});
            }
        });
        // Things hidden at the start are checked too: a rule shows them later in the same place.
        FURNITURECHECKED.forEach((kind) => {
            const list = Array.isArray(scene[COLLECTIONS[kind]]) ? scene[COLLECTIONS[kind]] : [];
            list.forEach((object) => {
                if (object && object.id && !HANGING.includes(object.kind) && (inFurniture(object) || boardsInFurniture(object))) {
                    buried.push({kind: kind, id: object.id, name: displayName(object)});
                }
            });
        });
        const key = JSON.stringify([scene.id, cramped, buried]);
        if (key !== lastclearance) {
            lastclearance = key;
            context.actions.onClearance(cramped, buried);
        }
    };

    /**
     * What is drawn of each room label, to compare (id => JSON).
     *
     * @param {Object} scene Scene document.
     * @returns {Map<string, string>}
     */
    const labelSnapshot = (scene) => {
        const labels = new Map();
        labelsOf(scene).forEach((label) => {
            if (label && typeof label.id === 'string') {
                labels.set(label.id, JSON.stringify(label));
            }
        });
        return labels;
    };

    /**
     * Put the drawn room labels where the document has them (only their positions changed since the room was drawn).
     *
     * @param {Object} scene Scene document.
     */
    const moveLabels = (scene) => {
        if (!handle) {
            return;
        }
        handle.root.updateMatrixWorld(true);
        positionsOf(scene).forEach((p, id) => {
            const object3d = labelObject(handle.root, id);
            if (!object3d) {
                return;
            }
            const world = handle.root.localToWorld(new THREE.Vector3(p[0], p[1], p[2]));
            const local = object3d.parent ? object3d.parent.worldToLocal(world) : world;
            if (local.distanceToSquared(object3d.position) > 1e-8) {
                object3d.position.copy(local);
                object3d.updateMatrixWorld(true);
            }
        });
    };

    /**
     * Where a drawn thing stands in room metres (a room label may be drawn inside a group of its own).
     *
     * @param {Object} object3d THREE.Object3D
     * @returns {number[]} [x, y, z]
     */
    const roomPoint = (object3d) => {
        const world = new THREE.Vector3();
        object3d.updateMatrixWorld(true);
        object3d.getWorldPosition(world);
        const p = handle ? handle.root.worldToLocal(world) : world;
        return [r3(p.x), r3(p.y), r3(p.z)];
    };

    /**
     * The walk mesh of a room that need not be the one shown.
     *
     * @param {string} url
     * @returns {Promise<Object|null>} createWalk(), or null when it has none or does not come in time
     */
    const loadWalk = (url) => Promise.race([
        loader.loadAsync(url).then((gltf) => (gltf.scene ? createWalk(THREE, gltf.scene) : null)),
        new Promise((resolve) => window.setTimeout(() => resolve(null), WALKWAIT)),
    ]);

    /**
     * Draw the active room from scratch.
     *
     * @param {boolean} movecamera Whether to put the camera at the room's start.
     * @returns {Promise}
     */
    const rebuild = (movecamera) => {
        const scene = model.getActiveScene();
        const mytoken = ++token;
        disposeRoom();
        if (!scene) {
            return Promise.resolve();
        }
        const doc = clone(scene);
        const photo = isPhotoScene(scene);
        const walkdata = roomData();
        if (walkdata && walkdata.walk && doc.environment) {
            // The room's walk mesh: Walk goes where a visitor can (floors, stairs, upper levels).
            doc.environment.walk = walkdata.walk;
        }
        if (doc.environment && !photo) {
            doc.environment.disc = shownDisc(doc.environment, walkdata);
        }
        if (photo && doc.environment.file) {
            // Smaller copies of the photo, when the server lists them with the asset (the run mode picks one).
            const asset = findAsset(context.assets, doc.environment.file);
            if (asset && asset.variants && typeof asset.variants === 'object') {
                doc.environment.variants = clone(asset.variants);
            }
        }
        return buildScene(THREE, doc, {
            loader: loader,
            textureloader: textureloader,
            resolveUrl: resolveUrl,
            editor: true,
            // An exhibit's package, from the editor's list of exhibits (its model's address and size).
            exhibit: (item) => (Array.isArray(context.info.exhibits) ? context.info.exhibits : [])
                .find((e) => e.key === exhibitKey(item)) || null,
            maxTextureSize: renderer.capabilities.maxTextureSize,
            hidden: hiddenSet(),
            roomName: (sceneid) => {
                const target = findScene(model.getDocument(), sceneid);
                return target ? displayName(target) : null;
            },
            onLoadError: (error) => {
                Log.debug(error);
                context.actions.showMessage({key: 'modelloadfailed', component: 'vrroomruntime_builtin'});
            },
        }).then((newhandle) => {
            if (mytoken !== token || destroyed) {
                newhandle.dispose();
                return null;
            }
            handle = newhandle;
            scene3.add(handle.root);
            lying.enter(scene);
            lying.update();
            // A new room, or a room that became (or stopped being) a photo room: camera set up afresh.
            const switched = photo !== photomode;
            if (switched || movecamera) {
                setPhotoMode(photo);
            }
            scene3.background = handle.environment && handle.environment.background
                ? handle.environment.background : new THREE.Color('#20242a');
            // The camera sees the whole room, its sky and far scenery included, from as far as the orbit goes.
            camera.far = viewDistance(THREE, handle.environment ? handle.environment.group : null) + ORBIT_MOST;
            camera.updateProjectionMatrix();
            built = {
                sceneid: scene.id,
                environment: JSON.stringify(scene.environment || null),
                objects: snapshot(scene),
                hidden: JSON.stringify(Array.from(hiddenSet())),
                labels: drawnKey(scene),
                labelmap: labelSnapshot(scene),
            };
            if (photo) {
                if (movecamera || switched) {
                    placeCamera(scene);
                }
            } else {
                mover.setRoom(movecamera || switched, scene);
            }
            attachGizmo();
            checkClearance();
            return null;
        });
    };

    /**
     * Bring the drawing up to date with the document: rebuild the room when the room or its
     * surroundings changed, otherwise rebuild only the objects that changed.
     *
     * @returns {Promise}
     */
    const update = () => {
        const scene = model.getActiveScene();
        syncPeople(scene);
        if (!scene) {
            disposeRoom();
            return Promise.resolve();
        }
        if (!handle || built.sceneid !== scene.id) {
            return rebuild(built.sceneid !== scene.id);
        }
        if (JSON.stringify(scene.environment || null) !== built.environment) {
            return rebuild(false);
        }
        // Room labels: drawn one by one where the built room offers it (handle.labels, addOrUpdate('label')); else the
        // room is drawn again when one is added, removed, re-worded or resized, and only moved when it is moved.
        const onebyone = handle.labels instanceof Map;
        if (!onebyone && drawnKey(scene) !== built.labels) {
            return rebuild(false);
        }
        if (!onebyone) {
            moveLabels(scene);
        }
        const now = snapshot(scene);
        lying.enter(scene);
        const work = [];
        const selection = model.getSelection();
        const labelsnow = labelSnapshot(scene);
        if (onebyone) {
            labelsnow.forEach((json, id) => {
                if (built.labelmap.get(id) !== json) {
                    if (selection && selection.kind === ROOMLABEL && selection.id === id) {
                        // The gizmo must not hold a sprite that leaves the room; attachGizmo() puts it on the new one.
                        gizmo.detach();
                    }
                    work.push(handle.addOrUpdate('label', JSON.parse(json)));
                }
            });
            built.labelmap.forEach((json, id) => {
                if (!labelsnow.has(id)) {
                    handle.remove('label', id);
                }
            });
        }
        built.labelmap = labelsnow;
        built.labels = drawnKey(scene);
        now.forEach((json, key) => {
            if (built.objects.get(key) !== json) {
                const [kind, ...rest] = key.split(':');
                const id = rest.join(':');
                const object = findRef(model.getDocument(), {scene: scene.id, kind: kind, id: id});
                if (object) {
                    if (selection && selection.kind === kind && selection.id === id) {
                        // The gizmo must not hold an object that leaves the scene graph (a new file
                        // replaces the whole object); attachGizmo() puts it on the new one.
                        gizmo.detach();
                    }
                    work.push(handle.addOrUpdate(kind, clone(object)));
                }
            }
        });
        built.objects.forEach((json, key) => {
            if (!now.has(key)) {
                const [kind, ...rest] = key.split(':');
                handle.remove(kind, rest.join(':'));
            }
        });
        built.objects = now;
        const hidden = hiddenSet();
        const hiddenjson = JSON.stringify(Array.from(hidden));
        if (hiddenjson !== built.hidden) {
            built.hidden = hiddenjson;
            handle.setHidden(hidden);
        }
        mover.refresh();
        return Promise.all(work).then(() => {
            if (!destroyed && handle) {
                mover.refresh();
                handle.setHidden(hiddenSet());
                attachGizmo();
                checkClearance();
            }
            return null;
        });
    };

    /** Queue an update so that rebuilds never overlap. */
    const scheduleUpdate = () => {
        queue = queue.then(() => (destroyed ? null : update())).catch((error) => {
            Log.debug(error);
            Notification.exception(error);
        });
    };

    /** Commit the gizmo's drag as one undoable step. */
    const commitTransform = () => {
        const ref = model.getSelection();
        const object = gizmo.object;
        if (!ref || !object) {
            return;
        }
        const t = readTransform(object);
        t.rotation = exactRotation(object);
        if (ref.kind === ROOMLABEL) {
            t.position = roomPoint(object);
        }
        const gizmomode = mode;
        const target = findRef(model.getDocument(), ref);
        const report = {clamped: false};
        getString('editorchange_move', 'mod_vrroom', displayName(target)).then((label) => {
            const changed = model.transact(label, (draft) => writeTransform(draft, ref, t, gizmomode, report) && relay(draft, ref));
            if (!changed) {
                // Nothing moved after all: redraw the object where the document has it.
                built.objects.delete(`${ref.kind}:${ref.id}`);
                scheduleUpdate();
            }
            if (report.clamped && context.actions.keptInside) {
                context.actions.keptInside([displayName(target)]);
            }
            return null;
        }).catch(Notification.exception);
    };

    gizmo.addEventListener('dragging-changed', (event) => {
        mover.setSuspended(!!event.value);
    });
    gizmo.addEventListener('mouseUp', commitTransform);

    /**
     * Move the selected thing of a photo room to a direction from the centre, keeping its distance.
     * With nothing (or no thing of this room) selected, nothing happens.
     *
     * @param {Object} direction THREE.Vector3 from the eye.
     */
    const moveSelectionTo = (direction) => {
        const ref = model.getSelection();
        const scene = model.getActiveScene();
        if (!ref || !scene || ref.kind !== 'interactable' || ref.scene !== scene.id) {
            return;
        }
        const target = findRef(model.getDocument(), ref);
        if (!target) {
            return;
        }
        const angles = directionToAngles(direction.x, direction.y, direction.z);
        getString('editorchange_move', 'mod_vrroom', displayName(target)).then((label) => {
            model.transact(label, (draft) => {
                const item = findRef(draft, ref);
                if (!item) {
                    return false;
                }
                setPlacement(item, angles.yaw, angles.pitch, placementOf(item).distance);
                return true;
            });
            return null;
        }).catch(Notification.exception);
    };

    // Click selection, placing with a click and dragging along the floor or a wall.
    const raycaster = new THREE.Raycaster();

    /**
     * A point of the page as normalised device coordinates.
     *
     * @param {number} x clientX
     * @param {number} y clientY
     * @returns {Object} THREE.Vector2
     */
    const ndcOf = (x, y) => {
        const rect = canvas.getBoundingClientRect();
        return new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    };

    /**
     * Whether an object is (inside) another.
     *
     * @param {Object} object THREE.Object3D
     * @param {Object|null} container THREE.Object3D
     * @returns {boolean}
     */
    const within = (object, container) => {
        if (!container) {
            return false;
        }
        for (let o = object; o; o = o.parent) {
            if (o === container) {
                return true;
            }
        }
        return false;
    };

    /**
     * Whether a hit is drawn (not cut away by the plan).
     *
     * @param {Object} hit Raycast hit.
     * @returns {boolean}
     */
    const drawn = (hit) => (renderer.clippingPlanes || []).every((plane) => plane.distanceToPoint(hit.point) >= -1e-3);

    /** How far before a painting's plane the wall under it is looked for, and as far behind it (m). */
    const PROBEFROM = 0.32;
    /**
     * How far out from a point the room's surface is, in the direction a painting there faces.
     *
     * @param {Object} point THREE.Vector3 on the painting.
     * @param {Object} out THREE.Vector3 the way it faces.
     * @returns {number|null} m, or null where there is none near
     */
    const probe = (point, out) => {
        if (!handle || !handle.environment || handle.environment.panorama) {
            return null;
        }
        const targets = [handle.environment.group];
        handle.props.forEach((record) => {
            if (record.mesh.visible) {
                targets.push(record.mesh);
            }
        });
        const ray = new THREE.Raycaster(point.clone().addScaledVector(out, PROBEFROM), out.clone().negate(), 0, PROBEFROM * 2);
        const hit = ray.intersectObjects(targets, true).find((h) => h.face && !isDecal(h.object));
        return hit ? PROBEFROM - hit.distance : null;
    };

    /**
     * Give a moved, turned or sized painting its new wall's relief (editor_paint-lazy layOn()).
     *
     * @param {Object} draft Draft document.
     * @param {Object} ref Selection.
     * @returns {boolean} true
     */
    const relay = (draft, ref) => {
        const item = ref.kind === 'interactable' ? findRef(draft, ref) : null;
        if (item && item.kind === 'paint') {
            const record = handle ? handle.items.get(item.id) : null;
            const sheet = record ? record.group.children.find((o) => o.userData.vrroomPaint) : null;
            // A picture's shape, as its sheet has it.
            layOn(THREE, item, item.file && sheet ? sheet.geometry.parameters : null, probe);
        }
        return true;
    };

    /**
     * The surface of the room (its own model or a block) under a point of the view, never a given thing.
     *
     * @param {Object} ndc THREE.Vector2
     * @param {Object|null} except THREE.Object3D not to hit (the thing being moved).
     * @param {boolean} paintable Not the room's own decals (a shadow, a sign's print), which lie before the wall.
     * @returns {Object|null} {point: THREE.Vector3, normal: THREE.Vector3 (towards the camera), and what the ray hit: object,
     *     face, barycoord}
     */
    const surfaceHit = (ndc, except, paintable = false) => {
        if (!handle) {
            return null;
        }
        raycaster.setFromCamera(ndc, camera);
        const targets = [];
        if (handle.environment && handle.environment.group && !handle.environment.panorama) {
            targets.push(handle.environment.group);
        }
        handle.props.forEach((record) => {
            if (record && record.mesh && record.mesh.visible) {
                targets.push(record.mesh);
            }
        });
        const hit = raycaster.intersectObjects(targets, true).find((h) => h.face && !within(h.object, except) && drawn(h)
            && !(paintable && isDecal(h.object)));
        if (!hit) {
            return null;
        }
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (normal.dot(raycaster.ray.direction) > 0) {
            normal.negate();
        }
        return {point: hit.point.clone(), normal: normal, object: hit.object, face: hit.face, barycoord: hit.barycoord};
    };

    /**
     * The height of the room's floor (or of what stands there) under a point.
     *
     * @param {Object} p THREE.Vector3
     * @param {Object|null} except THREE.Object3D not to hit.
     * @returns {number|null}
     */
    const floorUnder = (p, except) => {
        if (!handle || !handle.environment || !handle.environment.group || handle.environment.panorama) {
            return null;
        }
        const down = new THREE.Raycaster(new THREE.Vector3(p.x, p.y + 0.3, p.z), new THREE.Vector3(0, -1, 0), 0, 60);
        const hit = down.intersectObject(handle.environment.group, true).find((h) => !within(h.object, except));
        return hit ? hit.point.y : null;
    };

    /**
     * How high a thing stands over the floor under it (kept when it is moved to another floor point).
     *
     * @param {Object} object3d THREE.Object3D
     * @returns {number}
     */
    const heightOverFloor = (object3d) => {
        // A start point stands on the floor.
        const ref = model.getSelection();
        if (ref && (ref.kind === 'spawn' || ref.kind === 'roleplace') && objectFor(ref) === object3d) {
            return 0;
        }
        const at = new THREE.Vector3();
        object3d.getWorldPosition(at);
        const floor = floorUnder(at, object3d);
        return floor === null ? 0 : Math.max(0, at.y - floor);
    };

    /**
     * Where a thing goes for a surface point: on a floor it keeps its height over the floor; a picture, a text or
     * a video put on a wall hangs there facing out of it; anything else put on a wall stands at its foot.
     *
     * @param {Object} ref Selection.
     * @param {Object} object3d THREE.Object3D
     * @param {Object} hit From surfaceHit().
     * @param {number} height Its height over the floor.
     * @returns {Object} {position: THREE.Vector3 (world), yaw: radians or null (keep)}
     */
    const targetFor = (ref, object3d, hit, height) => {
        const item = findRef(model.getDocument(), ref);
        const wall = Math.abs(hit.normal.y) < 0.5;
        if (item && item.kind === 'paint') {
            // A painting lies on whatever is under the pointer, a floor too.
            const ahead = new THREE.Vector3();
            camera.getWorldDirection(ahead);
            return {position: hit.point.clone(), yaw: null, rotation: rotationOn(THREE, hit.normal, ahead)};
        }
        if (wall && ref.kind === 'interactable' && item && WALLKINDS.includes(item.kind)) {
            return {position: hit.point.clone().addScaledVector(hit.normal, WALLGAP),
                yaw: Math.atan2(hit.normal.x, hit.normal.z)};
        }
        const p = hit.point.clone();
        if (wall) {
            p.addScaledVector(hit.normal, 0.4);
            const floor = floorUnder(p, object3d);
            p.y = (floor === null ? hit.point.y : floor) + height;
            return {position: p, yaw: null};
        }
        p.y += height;
        return {position: p, yaw: null};
    };

    /**
     * Show a thing at a new place (world position, yaw) without changing the document yet.
     *
     * @param {Object} object3d THREE.Object3D
     * @param {Object} target {position, yaw}
     */
    const showAt = (object3d, target) => {
        const local = object3d.parent ? object3d.parent.worldToLocal(target.position.clone()) : target.position.clone();
        object3d.position.copy(local);
        if (target.yaw !== null && target.yaw !== undefined) {
            object3d.rotation.set(0, target.yaw, 0);
        }
        if (target.rotation) {
            object3d.rotation.set(...target.rotation.map((v) => v * Math.PI / 180));
        }
        object3d.updateMatrixWorld(true);
    };

    /**
     * Write where a shown thing now is into the document, as one undoable step.
     *
     * @param {Object} ref Selection.
     * @param {Object} object3d THREE.Object3D (already shown there).
     */
    const commitPlace = (ref, object3d) => {
        const t = readTransform(object3d);
        t.rotation = exactRotation(object3d);
        if (ref.kind === ROOMLABEL) {
            t.position = roomPoint(object3d);
        }
        const target = findRef(model.getDocument(), ref);
        const report = {clamped: false};
        getString('editorchange_move', 'mod_vrroom', displayName(target)).then((label) => {
            const changed = model.transact(label, (draft) => writeTransform(draft, ref, t, 'translate', report) &&
                relay(draft, ref));
            if (!changed) {
                built.objects.delete(`${ref.kind}:${ref.id}`);
                scheduleUpdate();
            }
            if (report.clamped && context.actions.keptInside) {
                context.actions.keptInside([displayName(target)]);
            }
            return null;
        }).catch(Notification.exception);
    };

    // Picking a point for the person card (pickPoint): its promise's resolve, while waiting.
    let picking = null;
    /**
     * End picking a point.
     *
     * @param {number[]|null|undefined} at [x, y, z]; null: cancelled (Escape); undefined: another pick took over
     */
    const endPick = (at) => {
        const resolve = picking;
        picking = null;
        canvas.classList.remove('vrroom-editor-picking');
        if (resolve) {
            resolve(Array.isArray(at) ? at.map((v) => Math.round(Number(v) * 100) / 100 + 0) : at);
        }
    };
    /**
     * Wait for a point in the room: the next click on the room's surface, or Enter in the view (the point in front of
     * where the teacher stands there, getPlacement). Escape cancels (null); another pick takes over (undefined, so
     * the one taken over leaves the focus alone). The view comes into sight and takes the focus, so a click or a key
     * works at once.
     *
     * @returns {Promise<number[]|null|undefined>} [x, y, z]
     */
    const pickPoint = () => {
        endPick(undefined);
        if (photomode || !handle) {
            return Promise.resolve(null);
        }
        if (placing) {
            stopPlacing();
        }
        canvas.classList.add('vrroom-editor-picking');
        canvas.scrollIntoView({block: 'nearest'});
        canvas.focus({preventScroll: true});
        return new Promise((resolve) => {
            picking = resolve;
        });
    };

    /**
     * A click while picking a point (pickPoint) takes the room's surface clicked. Otherwise a click on a person drawn
     * in the room (or a patrol dot) nearer than the room's own things opens their card.
     *
     * @param {Object[]} hits the room's hits, nearest first (the raycaster is already set from the click)
     * @returns {boolean} Whether the click was used.
     */
    const clickPerson = (hits) => {
        if (picking) {
            // A point for the person card (a patrol point): the room's surface clicked; a click on nothing waits on.
            if (hits.length) {
                endPick([hits[0].point.x, hits[0].point.y, hits[0].point.z]);
            }
            return true;
        }
        if (!context.actions || !context.actions.openPerson) {
            return false;
        }
        const shown = (o) => {
            for (let p = o; p; p = p.parent) {
                if (!p.visible) {
                    return false;
                }
            }
            return true;
        };
        // Not the patrol's loop: a line is hit a metre round it (three.js Line threshold), which would take the room's clicks.
        const personhit = raycaster.intersectObject(people.group, true)
            .filter((h) => !h.object.isLine && drawn(h) && shown(h.object) && personOfHit(h.object))[0];
        if (!personhit || (hits.length && personhit.distance > hits[0].distance)) {
            return false;
        }
        const who = personOfHit(personhit.object);
        context.actions.openPerson(who.id, who.point);
        return true;
    };

    /** Stop placing (the thing stays where it is). */
    const stopPlacing = () => {
        placing = null;
        mover.setPlacing(null);
        attachGizmo();
    };

    /**
     * Put the thing being placed at the surface under a point of the view.
     *
     * @param {Object} ndc THREE.Vector2
     * @returns {boolean} true (the click was the placing's).
     */
    const placeAt = (ndc) => {
        const ref = placing;
        stopPlacing();
        const object3d = objectFor(ref);
        const hit = object3d ? surfaceHit(ndc, object3d) : null;
        if (hit) {
            showAt(object3d, targetFor(ref, object3d, hit, heightOverFloor(object3d)));
            commitPlace(ref, object3d);
        }
        return true;
    };

    /**
     * A click (or tap) on the view: place the thing being placed, choose the thing clicked, fill a picture slot, or
     * (in a photo room) move the chosen thing to the clicked direction.
     *
     * @param {Object} ndc THREE.Vector2
     * @returns {boolean} Whether the click was used (in Walk an unused click walks).
     */
    let lastroompoint = null;
    const handleClick = (ndc) => {
        if (!handle) {
            return false;
        }
        if (placing && !photomode) {
            return placeAt(ndc);
        }
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObject(handle.root, true).filter(drawn);
        if (clickPerson(hits)) {
            return true;
        }
        // The point clicked in the room, for the cut-scene editor's "the point last clicked" (getLastClick()).
        lastroompoint = hits.length ? [hits[0].point.x, hits[0].point.y, hits[0].point.z] : lastroompoint;
        const scene = model.getActiveScene();
        // In Walk a station's zone is a volume one stands in: a click through it is for the floor or the things in it
        // (the station is chosen in the list, the Overview or the Plan).
        const walkingnow = mover.getView() === 'walk' && !photomode;
        for (const hit of hits) {
            // A room label (its sprite carries userData.vrroomRoomLabel).
            const labelid = labelIdOf(hit.object);
            if (labelid !== null && scene) {
                model.select({scene: scene.id, kind: ROOMLABEL, id: labelid});
                return true;
            }
            const picked = handle.findPickable(hit.object);
            if (picked && walkingnow && picked.kind === 'zone') {
                continue;
            }
            if (picked && scene) {
                const kind = picked.kind === 'item' ? 'interactable' : picked.kind;
                model.select({scene: scene.id, kind: kind, id: picked.id});
                return true;
            }
        }
        // An empty picture slot: the teacher chooses a picture for it.
        const slot = slotHit();
        if (slot && context.actions.slotClicked) {
            context.actions.slotClicked(slot);
            return true;
        }
        if (photomode) {
            // A click on the photo itself places the selected thing there.
            moveSelectionTo(raycaster.ray.direction.clone());
            return true;
        }
        return false;
    };
    let lastclick = null;
    clickHandler = (ndc) => {
        lastclick = handleClick(ndc);
        lastclick = lastclick ? (model.getSelection() || {kind: 'used'}).kind : false;
        return !!lastclick;
    };

    // Clicks in the Overview, the Plan and a photo room (in Walk the walker's own click handling asks handleClick).
    let down = null;
    let justdragged = false;
    const onPointerDown = (e) => {
        down = e.button === 0 && gizmo.axis === null ? {x: e.clientX, y: e.clientY} : null;
    };
    const onPointerUp = (e) => {
        if (!down || !handle || e.button !== 0 || justdragged) {
            down = null;
            justdragged = false;
            return;
        }
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
        down = null;
        if (moved > CLICKSLOP || gizmo.dragging || (mover.getView() === 'walk' && !photomode)) {
            return;
        }
        if (!handleClick(ndcOf(e.clientX, e.clientY))) {
            model.select(null);
        }
    };
    // Painting on the walls and the floor: it hears the pointer before the listeners below do.
    painter = initPaint({
        THREE: THREE,
        stage: stage,
        canvas: canvas,
        camera: camera,
        model: model,
        scene3: scene3,
        surface: (ndc) => {
            const hit = photomode ? null : surfaceHit(ndc, null, true);
            return hit && canPaintAt(hit.point, handle.environment.bounds) ? hit : null;
        },
        ray: (ndc) => {
            raycaster.setFromCamera(ndc, camera);
            return raycaster.ray;
        },
        paintAt: (ndc) => {
            raycaster.setFromCamera(ndc, camera);
            const sheets = [];
            (handle ? handle.items : new Map()).forEach((record) => {
                if (record.kind === 'paint') {
                    sheets.push(record.group);
                }
            });
            const wall = surfaceHit(ndc, null, true);
            const hit = raycaster.intersectObjects(sheets, true).find((h) => drawn(h) &&
                (!wall || h.distance < wall.point.distanceTo(raycaster.ray.origin) + PAINTGAP * 5));
            const picked = hit ? handle.findPickable(hit.object) : null;
            return picked ? {id: picked.id, point: hit.point} : null;
        },
        ndcOf: (x, y) => ndcOf(x, y),
        settled: () => queue,
        probe: probe,
        choosePicture: (button) => context.actions.choosePicture(button),
        onChange: () => attachGizmo(),
        showMessage: (message) => context.actions.showMessage(message),
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    // Dragging the chosen thing (not its arrows) slides it along the floor, or along a wall for a picture.
    const onDragDown = (e) => {
        justdragged = false;
        // The gizmo's arrows and planes keep their exact moves; its free-move centre (XYZ) slides along the floor.
        const centre = gizmo.axis === 'XYZ';
        if (photomode || !handle || e.button !== 0 || (gizmo.axis !== null && !centre) || placing) {
            return;
        }
        const ref = model.getSelection();
        const object3d = objectFor(ref);
        if (!object3d) {
            return;
        }
        raycaster.setFromCamera(ndcOf(e.clientX, e.clientY), camera);
        const first = raycaster.intersectObject(handle.root, true).filter(drawn)[0];
        if (!centre && (!first || !within(first.object, object3d))) {
            return;
        }
        // In Walk a station's zone is a volume one stands in: a press in it looks round or walks, never drags it.
        if (!centre && ref.kind === 'zone' && walking()) {
            return;
        }
        // The gizmo stays out of this drag.
        gizmo.enabled = false;
        dragging = {ref: ref, object: object3d, height: heightOverFloor(object3d), x: e.clientX, y: e.clientY,
            moved: false, id: e.pointerId};
        // The camera holds still while the thing moves.
        mover.setSuspended(true);
        try {
            canvas.setPointerCapture(e.pointerId);
        } catch (err) {
            // Capture is optional.
        }
    };
    const onDragMove = (e) => {
        if (!dragging || e.pointerId !== dragging.id) {
            return;
        }
        if (!dragging.moved && Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) <= CLICKSLOP) {
            return;
        }
        dragging.moved = true;
        const hit = surfaceHit(ndcOf(e.clientX, e.clientY), dragging.object);
        if (hit) {
            showAt(dragging.object, targetFor(dragging.ref, dragging.object, hit, dragging.height));
        }
    };
    const onDragUp = (e) => {
        if (!dragging || e.pointerId !== dragging.id) {
            return;
        }
        const done = dragging;
        dragging = null;
        gizmo.enabled = true;
        // After the walker's and the orbit's own handlers have seen this release.
        setTimeout(() => mover.setSuspended(false), 0);
        if (done.moved) {
            justdragged = true;
            commitPlace(done.ref, done.object);
        }
    };
    canvas.addEventListener('pointerdown', onDragDown, true);
    canvas.addEventListener('pointermove', onDragMove, true);
    canvas.addEventListener('pointerup', onDragUp, true);
    canvas.addEventListener('pointercancel', onDragUp, true);

    /**
     * Draw the room's picture slots as outlines (filled ones green, empty ones amber, with a faint face that
     * a click or a dropped file finds).
     *
     * @param {Object[]} slots Each {name, position, yaw, size, filled}.
     */
    const setSlots = (slots) => {
        slotgroup.children.slice().forEach((child) => {
            slotgroup.remove(child);
            child.traverse((o) => {
                if (o.geometry) {
                    o.geometry.dispose();
                }
                if (o.material) {
                    o.material.dispose();
                }
            });
        });
        droptarget = null;
        (slots || []).forEach((slot) => {
            const w = Number(slot.size[0]);
            const h = Number(slot.size[1]);
            const colour = slot.filled ? SLOTCOLOURS.filled : SLOTCOLOURS.empty;
            const group = new THREE.Group();
            group.position.set(Number(slot.position[0]), Number(slot.position[1]), Number(slot.position[2]));
            group.rotation.y = Number(slot.yaw) * Math.PI / 180;
            const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: colour,
                transparent: true, opacity: slot.filled ? 0 : 0.18, depthWrite: false, side: THREE.DoubleSide}));
            face.position.z = 0.02;
            face.userData.vrroomSlot = slot.name;
            face.userData.opacity = face.material.opacity;
            const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(-w / 2, -h / 2, 0.025), new THREE.Vector3(w / 2, -h / 2, 0.025),
                new THREE.Vector3(w / 2, h / 2, 0.025), new THREE.Vector3(-w / 2, h / 2, 0.025),
            ]), new THREE.LineBasicMaterial({color: colour}));
            line.userData.colour = colour;
            group.add(face, line);
            group.userData.vrroomSlot = slot.name;
            slotgroup.add(group);
        });
        // How many slots are drawn (for tests and assistive checks).
        canvas.dataset.slots = String(slotgroup.children.length);
    };

    /**
     * The slot under the ray last set (raycaster), unless the room itself (a wall) is in front of it.
     *
     * @returns {string|null} The slot's name.
     */
    const slotHit = () => {
        const hits = raycaster.intersectObject(slotgroup, true).filter((h) => h.object.userData.vrroomSlot);
        if (!hits.length) {
            return null;
        }
        // Only the room itself hides a slot: objects, zones and start points in front of it do not.
        const room = handle ? raycaster.intersectObject(handle.root, true).find((h) => !handle.findPickable(h.object)) : null;
        if (room && room.distance < hits[0].distance - 0.1) {
            return null;
        }
        return hits[0].object.userData.vrroomSlot;
    };

    /**
     * The slot under a point of the page.
     *
     * @param {number} x clientX
     * @param {number} y clientY
     * @returns {string|null}
     */
    const slotAt = (x, y) => {
        const rect = canvas.getBoundingClientRect();
        raycaster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1,
            -((y - rect.top) / rect.height) * 2 + 1), camera);
        return slotHit();
    };

    /**
     * Show which slot a dragged file would go to.
     *
     * @param {string|null} name Slot name.
     */
    const markTarget = (name) => {
        if (name === droptarget) {
            return;
        }
        droptarget = name;
        slotgroup.children.forEach((group) => {
            const target = group.userData.vrroomSlot === name;
            group.children.forEach((o) => {
                if (o.isLineLoop) {
                    o.material.color.setHex(target ? SLOTCOLOURS.target : o.userData.colour);
                }
                if (o.isMesh) {
                    o.material.opacity = target ? 0.35 : o.userData.opacity;
                }
            });
        });
    };

    // Picture files dragged from the desktop onto the room: dropped on a slot, they fill it.
    const carriesFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const onDragOver = (e) => {
        if (!carriesFiles(e) || !context.actions.slotDropped || !slotgroup.children.length) {
            return;
        }
        e.preventDefault();
        const name = slotAt(e.clientX, e.clientY);
        e.dataTransfer.dropEffect = name ? 'copy' : 'none';
        markTarget(name);
    };
    const onDragLeave = () => markTarget(null);
    const onDrop = (e) => {
        if (!carriesFiles(e) || !context.actions.slotDropped) {
            return;
        }
        e.preventDefault();
        const name = slotAt(e.clientX, e.clientY);
        const file = e.dataTransfer.files && e.dataTransfer.files.length ? e.dataTransfer.files[0] : null;
        context.actions.slotDropped(name, file);
    };
    canvas.addEventListener('dragover', onDragOver);
    canvas.addEventListener('dragleave', onDragLeave);
    canvas.addEventListener('drop', onDrop);

    // In a photo room the wheel zooms by field of view (the camera stays at the centre).
    const onWheel = (e) => {
        if (!photomode) {
            return;
        }
        e.preventDefault();
        camera.fov = Math.min(Math.max(camera.fov + Math.sign(e.deltaY) * 3, PHOTOFOV[0]), PHOTOFOV[1]);
        camera.updateProjectionMatrix();
    };
    canvas.addEventListener('wheel', onWheel, {passive: false});

    /**
     * Change the gizmo mode.
     *
     * @param {string} newmode translate, rotate or scale.
     */
    const setMode = (newmode) => {
        if (!['translate', 'rotate', 'scale'].includes(newmode)) {
            return;
        }
        mode = newmode;
        attachGizmo();
        if (context.actions.onMode) {
            context.actions.onMode(mode);
        }
    };

    /** Bring the selection into view. */
    const frame = () => {
        const object = objectFor(model.getSelection());
        if (!object) {
            return;
        }
        if (photomode) {
            // From the centre: turn the view towards it.
            const at = new THREE.Vector3();
            object.getWorldPosition(at);
            const direction = at.sub(camera.position);
            if (direction.lengthSq() > 1e-8) {
                direction.normalize();
                orbit.target.copy(camera.position).addScaledVector(direction, PHOTOTARGET);
                orbit.update();
            }
            return;
        }
        const box = new THREE.Box3().setFromObject(object);
        if (box.isEmpty()) {
            object.getWorldPosition(orbit.target);
        } else {
            box.getCenter(orbit.target);
        }
        const size = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).length();
        const direction = camera.position.clone().sub(orbit.target).normalize();
        camera.position.copy(orbit.target).addScaledVector(direction, Math.max(2, size * 1.8 + 1));
        orbit.update();
    };

    // Keyboard in the preview.
    const GIZMOKEYS = {'1': 'translate', '2': 'rotate', '3': 'scale', 'w': 'translate', 'e': 'rotate', 'r': 'scale'};
    const walking = () => mover.getView() === 'walk' && !photomode;
    /**
     * Picking a point by keyboard: Enter takes the point in front (getPlacement), Escape cancels.
     *
     * @param {KeyboardEvent} e
     * @param {string} key its key, lower case
     * @returns {boolean} Whether the key was the picking's.
     */
    const pickKey = (e, key) => {
        if (!picking || (key !== 'enter' && key !== 'escape')) {
            return false;
        }
        e.preventDefault();
        endPick(key === 'enter' ? getPlacement() : null);
        return true;
    };
    const onKeyDown = (e) => {
        const key = e.key.toLowerCase();
        const ctrl = e.ctrlKey || e.metaKey;
        if (pickKey(e, key)) {
            return;
        }
        if (ctrl && key === 'z') {
            e.preventDefault();
            if (e.shiftKey) {
                model.redo();
            } else {
                model.undo();
            }
        } else if (ctrl && key === 'y') {
            e.preventDefault();
            model.redo();
        } else if (ctrl || e.altKey) {
            return;
        } else if (GIZMOKEYS[key] && (!walking() || /^[123]$/.test(key))) {
            // 1, 2 and 3 everywhere; W, E and R only outside Walk, where those keys walk and step.
            setMode(GIZMOKEYS[key]);
        } else if (key === 'delete' || key === 'backspace') {
            e.preventDefault();
            context.actions.deleteSelection();
        } else if (key === 'escape') {
            if (placing) {
                stopPlacing();
            } else {
                model.select(null);
            }
        } else if (key === 'f') {
            goTo();
        }
    };
    canvas.addEventListener('keydown', onKeyDown);

    /**
     * Go to the chosen thing: in Walk stand in front of it (on a start point: on it), in the Plan centre its floor
     * on it, in the Overview frame it.
     */
    const goTo = () => {
        const ref = model.getSelection();
        const object3d = objectFor(ref);
        if (!object3d || photomode || mover.getView() === 'overview') {
            frame();
            return;
        }
        const item = findRef(model.getDocument(), ref);
        if ((ref.kind === 'spawn' || ref.kind === 'roleplace') && item && mover.getView() === 'walk') {
            mover.controls.teleport(vec3(item.position, [0, 0, 0]), Number(item.yaw) || 0);
            return;
        }
        const at = new THREE.Vector3();
        const box = new THREE.Box3().setFromObject(object3d);
        if (box.isEmpty()) {
            object3d.getWorldPosition(at);
        } else {
            box.getCenter(at);
        }
        const hangs = ref.kind === 'interactable' && item && WALLKINDS.includes(item.kind);
        mover.showPoint(at, hangs ? {facing: object3d.rotation.y * 180 / Math.PI} : {});
    };

    /** Go to the room's first start point. */
    const goStart = () => {
        const scene = model.getActiveScene();
        if (!scene) {
            return;
        }
        if (photomode) {
            placeCamera(scene);
        } else {
            mover.goStart(scene);
        }
    };

    /** Put the chosen station or start point where the walker stands (a start point also faces the walker's way). */
    const putHere = () => {
        const ref = model.getSelection();
        const feet = mover.getFeet();
        const object3d = objectFor(ref);
        if (!feet || !object3d || !PUTTABLE.includes(ref.kind)) {
            return;
        }
        const height = heightOverFloor(object3d);
        showAt(object3d, {position: new THREE.Vector3(feet.position[0], feet.position[1] + height, feet.position[2]),
            yaw: ref.kind === 'zone' ? null : feet.yaw * Math.PI / 180});
        commitPlace(ref, object3d);
    };

    /** The next click on the room places the chosen thing (just added). */
    const startPlacing = () => {
        const ref = model.getSelection();
        if (photomode || !ref || ref.kind === 'environment') {
            return;
        }
        placing = ref;
        gizmo.detach();
        mover.setPlacing(displayName(findRef(model.getDocument(), ref)));
    };

    // The start point and "Put it where I am standing" over the preview.
    const onStageClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || button.disabled) {
            return;
        }
        if (button.dataset.action === 'vrroom-editor-gostart') {
            goStart();
            canvas.focus({preventScroll: true});
        } else if (button.dataset.action === 'vrroom-editor-puthere') {
            putHere();
        }
    };
    stage.addEventListener('click', onStageClick);

    // Choosing something else ends placing; "Put it where I am standing" is for stations and start points.
    const onSelect = () => {
        const ref = model.getSelection();
        if (placing && !(ref && ref.kind === placing.kind && ref.id === placing.id)) {
            stopPlacing();
        }
        mover.setPutAvailable(!!ref && PUTTABLE.includes(ref.kind));
    };

    /**
     * Where the teacher stands in the walking view (animals are put there).
     *
     * @returns {number[]|null} [x, y, z]; null in the other views and in a photo.
     */
    const getStanding = () => {
        const feet = photomode ? null : mover.getFeet();
        return feet ? feet.position.map(r3) : null;
    };

    /**
     * Where a new object goes: two metres in front of the walker (on its floor) or of the camera, inside the room.
     *
     * @returns {number[]} [x, y, z]
     */
    const getPlacement = () => {
        if (photomode) {
            return [0, 0, 0];
        }
        const feet = mover.getFeet();
        if (feet) {
            const yaw = feet.yaw * Math.PI / 180;
            const b = handle && handle.environment ? handle.environment.bounds : null;
            let x = feet.position[0] - 2 * Math.sin(yaw);
            let z = feet.position[2] - 2 * Math.cos(yaw);
            if (b && Array.isArray(b.min) && Array.isArray(b.max)) {
                x = Math.min(Math.max(x, b.min[0]), b.max[0]);
                z = Math.min(Math.max(z, b.min[2]), b.max[2]);
            }
            return [r3(x), r3(feet.position[1]), r3(z)];
        }
        const direction = new THREE.Vector3();
        camera.getWorldDirection(direction);
        direction.y = 0;
        if (direction.lengthSq() < 1e-6) {
            direction.set(0, 0, -1);
        }
        direction.normalize();
        let x = camera.position.x + 2 * direction.x;
        let z = camera.position.z + 2 * direction.z;
        const bounds = handle && handle.environment ? handle.environment.bounds : null;
        if (bounds && Array.isArray(bounds.min) && Array.isArray(bounds.max)) {
            x = Math.min(Math.max(x, bounds.min[0]), bounds.max[0]);
            z = Math.min(Math.max(z, bounds.min[2]), bounds.max[2]);
        }
        return [r3(x), 0, r3(z)];
    };

    /**
     * Where the camera looks in a photo room (a new thing goes there).
     *
     * @returns {Object|null} {yaw, pitch} in degrees, or null outside a photo room.
     */
    const getLookDirection = () => {
        if (!photomode) {
            return null;
        }
        const direction = new THREE.Vector3();
        camera.getWorldDirection(direction);
        return directionToAngles(direction.x, direction.y, direction.z);
    };

    // Size and frame loop.
    const resize = () => {
        const width = Math.max(1, canvas.clientWidth);
        const height = Math.max(1, canvas.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    };
    /**
     * Role-play places never smaller than ROLEPLACE_PX across on the screen (the Plan and Overview of a whole room
     * would make them dots), and the name of the chosen or pointed-at one shown.
     */
    const sizeRoleplaces = () => {
        if (!handle || !handle.roleplaces || !handle.roleplaces.size) {
            return;
        }
        const ref = model.getSelection();
        const height = canvas.clientHeight || 1;
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        handle.roleplaces.forEach((record, id) => {
            if (!record.helper) {
                return;
            }
            record.helper.getWorldPosition(a);
            b.copy(a).add(up);
            a.project(camera);
            b.project(camera);
            const perMetre = Math.abs(b.y - a.y) * height / 2;
            const scale = perMetre > 0 ? Math.min(8, Math.max(1, ROLEPLACE_PX / (0.6 * perMetre))) : 1;
            record.helper.scale.setScalar(scale);
            if (record.label) {
                record.label.visible = (!!ref && ref.kind === 'roleplace' && ref.id === id) || hoveredplace === id;
            }
        });
    };
    // The role-play place under the pointer (within ROLEPLACE_PX of its ring on the screen).
    let hoveredplace = null;
    canvas.addEventListener('pointermove', (e) => {
        hoveredplace = null;
        if (!handle || !handle.roleplaces || e.buttons) {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const p = new THREE.Vector3();
        handle.roleplaces.forEach((record, id) => {
            if (!record.helper) {
                return;
            }
            record.helper.getWorldPosition(p).project(camera);
            const x = (p.x + 1) / 2 * rect.width;
            const y = (1 - p.y) / 2 * rect.height;
            if (p.z < 1 && Math.hypot(x - (e.clientX - rect.left), y - (e.clientY - rect.top)) < ROLEPLACE_PX) {
                hoveredplace = id;
            }
        });
    });

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    // THREE.Timer, not the deprecated THREE.Clock; it also skips the time a hidden tab was away.
    const timer = new THREE.Timer();
    timer.connect(document);
    renderer.setAnimationLoop((time) => {
        timer.update(time);
        const dt = timer.getDelta();
        mover.update(dt);
        if (handle) {
            handle.update(dt, timer.getElapsed());
            lying.update();
        }
        if (selectionbox) {
            selectionbox.update();
        }
        sizeRoleplaces();
        people.update(time);
        renderer.render(scene3, camera);
    });

    const unsubscribers = [
        model.on('change', scheduleUpdate),
        model.on('scene', scheduleUpdate),
        model.on('select', attachGizmo),
        model.on('select', onSelect),
    ];
    syncPeople(model.getActiveScene());
    queue = rebuild(true).catch((error) => {
        Log.debug(error);
        Notification.exception(error);
    });

    // Hooks for browser tests: the view, where the walker stands, a room point on the page, the selection's place.
    canvas.vrroomEditorTest = {
        view: () => mover.getView(),
        setView: (v) => mover.setView(v),
        feet: () => mover.getFeet(),
        camera: () => [camera.position.x, camera.position.y, camera.position.z],
        placing: () => !!placing,
        screenOf: (point) => {
            const v = new THREE.Vector3(Number(point[0]), Number(point[1]), Number(point[2])).project(camera);
            const rect = canvas.getBoundingClientRect();
            return v.z > 1 ? null : [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
        },
        selectionAt: () => {
            const object = objectFor(model.getSelection());
            if (!object) {
                return null;
            }
            const at = new THREE.Vector3();
            object.getWorldPosition(at);
            return [at.x, at.y, at.z, object.rotation.y * 180 / Math.PI];
        },
        route: () => mover.controls.getRoute(),
        teleport: (position, yaw) => mover.controls.teleport(position, yaw),
        lastClick: () => lastclick,
        clickStairs: (point) => mover.controls.walkToStairsAt(point),
        isWalking: () => mover.controls.isWalking(),
        look: (yaw, pitch) => mover.controls.setLook(yaw, pitch),
        people: () => people.list(),
    };

    return {
        setMode: setMode,
        getMode: () => mode,
        getPlacement: getPlacement,
        getStanding: getStanding,
        loadWalk: loadWalk,
        getLookDirection: getLookDirection,
        isPhotoMode: () => photomode,
        frame: frame,
        goTo: goTo,
        goStart: goStart,
        putHere: putHere,
        startPlacing: startPlacing,
        startPainting: () => {
            if (!photomode) {
                stopPlacing();
                painter.start();
            }
        },
        pickPoint: pickPoint,
        getView: () => mover.getView(),
        setView: (v) => mover.setView(v),
        setSlots: setSlots,
        /**
         * Where the view stands and looks (the cut-scene editor's "from here"): the camera, a point 3 m ahead of it,
         * and the feet in Walk.
         *
         * @returns {Object} {position: [x, y, z], look: [x, y, z], feet: [x, y, z]|null}
         */
        getPose: () => {
            const ahead = new THREE.Vector3();
            camera.getWorldDirection(ahead);
            const p = camera.position;
            const feet = photomode ? null : mover.getFeet();
            const round = (v) => Math.round(v * 1000) / 1000;
            return {position: [p.x, p.y, p.z].map(round), look: [p.x + ahead.x * 3, p.y + ahead.y * 3, p.z + ahead.z * 3]
                .map(round), feet: feet && Array.isArray(feet.position) ? feet.position.slice(0, 3).map(round) : null};
        },
        /**
         * The point of the room last clicked, or null.
         *
         * @returns {number[]|null}
         */
        getLastClick: () => (lastroompoint ? lastroompoint.slice() : null),
        /** Release the renderer and everything else. */
        destroy: () => {
            destroyed = true;
            endPick(undefined);
            painter.destroy();
            people.dispose();
            ways.dispose();
            unsubscribers.forEach((u) => u());
            renderer.setAnimationLoop(null);
            timer.dispose();
            observer.disconnect();
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointerup', onPointerUp);
            canvas.removeEventListener('pointerdown', onDragDown, true);
            canvas.removeEventListener('pointermove', onDragMove, true);
            canvas.removeEventListener('pointerup', onDragUp, true);
            canvas.removeEventListener('pointercancel', onDragUp, true);
            stage.removeEventListener('click', onStageClick);
            mover.destroy();
            canvas.removeEventListener('dragover', onDragOver);
            canvas.removeEventListener('dragleave', onDragLeave);
            canvas.removeEventListener('drop', onDrop);
            setSlots([]);
            scene3.remove(slotgroup);
            canvas.removeEventListener('keydown', onKeyDown);
            canvas.removeEventListener('wheel', onWheel);
            disposeRoom();
            gizmo.dispose();
            scene3.remove(gizmohelper);
            orbit.dispose();
            renderer.dispose();
        },
    };
};

