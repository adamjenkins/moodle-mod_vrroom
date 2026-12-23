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
 * The room composer's 3D view: the composition's meshes (mod_vrroom/composer_parts buildMeshes()), a 0.5 m grid at
 * the level's y, an orbit camera with a top-down toggle, the walk floor as a translucent overlay (green where the
 * start reaches, amber marks where floor is cut off), markers for the named places, picking, and the preview picture.
 *
 * Levels: every mesh carries its level (buildMeshes()'s `level`; a flight belongs to the level at its foot). With a
 * level active (setLevel()), the levels above it are hidden and the ones below are drawn at half opacity; the grid
 * sits at the active level's y, and the walk overlay above it is cut away. The outline of the level just below is
 * also drawn faintly on the active level's plane, so stairs and walls can be lined up with it.
 *
 * A room made from an uploaded model (stage 3): setModel() draws the .glb itself (GLTFLoader, with the Hubs lightmaps
 * the room editor's view also reads), hitModel() is where a pointer's ray meets it, and the walk overlay lies on its
 * floors. A model room has one level, so the level helpers leave it as it is.
 *
 * Props (stage 4): setProps() draws each placed prop's own model (three's GLTFLoader), read once per prop key and
 * copied for every placement, turned by the part's rot and standing on its level. Until a prop's model has loaded,
 * and when it cannot be read, a translucent box of the prop's catalogue size stands in for it. Props hide and fade
 * with their level like the room's meshes.
 *
 * The view knows nothing of the composition's rules: mod_vrroom/composer_app-lazy tells it what to draw and decides
 * what a click means.
 *
 * @module     mod_vrroom/composer_view-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import {GLTFLoader, OrbitControls} from 'vrroomruntime_builtin/three-lazy';
import {register as registerMozLightmap} from 'vrroomruntime_builtin/mozlightmap';
import {register as mendingNormals} from 'vrroomruntime_builtin/normals';
import {facing} from 'mod_vrroom/composer_listview-lazy';

/** Size (metres) of the grid drawn at the level's y, and its step. */
const GRIDSIZE = 60;
const GRIDSTEP = 0.5;

/** Pointer travel (px) below which a press and release is a click, not an orbit drag. */
const CLICKSLOP = 5;

/** Opacity of the levels below the active one. */
const BELOWOPACITY = 0.5;

/** Colour and opacity of the outline of the level below, drawn on the active level's plane. */
const GHOSTCOLOUR = 0xb8c6d6;
const GHOSTOPACITY = 0.55;

/** Edges sharper than this (degrees) are outlined. */
const GHOSTANGLE = 30;

/** How far (metres) above the active level the walk overlay is still drawn (a flight's lower half shows). */
const OVERLAYABOVE = 1.2;

/** Colour and opacity of the box that stands in for a prop whose model has not loaded. */
const PROPCOLOUR = 0x9aa5b1;
const PROPOPACITY = 0.45;

/** Field of view (degrees) of the camera. */
const FOV = 50;

/** Size of the preview picture (px). */
export const PREVIEWSIZE = [1280, 720];

/** Pixels per metre of a sign's text picture. */
const SIGNPX = 512;

/** Colours of the overlays and the markers. */
const COLOURS = {
    reached: 0x2fb37a, unreached: 0xf0a020, selection: 0x2f80ed, pending: 0x2f80ed,
    start: 0x2fb37a, spot: 0x2f80ed, zone: 0xf0c020, seat: 0x9b59b6, screen: 0x17a2b8, pa: 0xe8590c,
};

/**
 * Draw a sign's words on a canvas: white (or the given colour) text on the board's colour, fitted to the width,
 * one line, left to right.
 *
 * @param {string} text The words (at most 60 characters).
 * @param {string} board The board colour '#rrggbb'.
 * @param {string} ink The text colour '#rrggbb'.
 * @param {number} w The face's width (metres).
 * @param {number} h The face's height (metres).
 * @returns {HTMLCanvasElement}
 */
export const drawSign = (text, board, ink, w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(16, Math.min(2048, Math.round(w * SIGNPX)));
    canvas.height = Math.max(16, Math.min(1024, Math.round(h * SIGNPX)));
    const g = canvas.getContext('2d');
    g.fillStyle = board;
    g.fillRect(0, 0, canvas.width, canvas.height);
    const words = String(text || '').slice(0, 60);
    if (!words) {
        return canvas;
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if ('direction' in g) {
        g.direction = 'ltr';
    }
    const room = canvas.width * 0.9;
    let size = Math.floor(canvas.height * 0.62);
    /**
     * The font at a size.
     *
     * @param {number} px Size in pixels.
     * @returns {string}
     */
    const font = (px) => `bold ${px}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    g.font = font(size);
    while (size > 10 && g.measureText(words).width > room) {
        size -= 2;
        g.font = font(size);
    }
    let line = words;
    if (g.measureText(line).width > room) {
        while (line.length > 1 && g.measureText(line + '…').width > room) {
            line = line.slice(0, -1);
        }
        line += '…';
    }
    g.fillText(line, canvas.width / 2, canvas.height / 2);
    return canvas;
};

/**
 * The size (metres) of a mesh's flat face: its extent along the two widest axes.
 *
 * @param {Object} mesh A mesh from buildMeshes().
 * @returns {number[]} [width, height]
 */
export const faceSize = (mesh) => {
    const p = mesh.positions;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
        for (let a = 0; a < 3; a++) {
            min[a] = Math.min(min[a], p[i + a]);
            max[a] = Math.max(max[a], p[i + a]);
        }
    }
    const height = max[1] - min[1];
    const width = Math.max(max[0] - min[0], max[2] - min[2]);
    return [Math.max(0.05, width), Math.max(0.05, height)];
};

/**
 * Start the view.
 *
 * @param {HTMLElement} region The composer-view region (holds the canvas).
 * @param {Object} handlers {click(event), move(event), label: string (the canvas's accessible name)}
 * @returns {Object} {setMeshes(meshes), setLevel(level, y), setWalk(walkmesh, unreached, y), setSelection(box),
 *     setMarkers(markers), setPending(points), groundPoint(event, y), hitBoxes(event, boxes), setModel(bytes),
 *     setProps(instances, load), hitModel(event), setOverlayClip(on), cameraPosition(), setTopDown(on), isTopDown(),
 *     frame(bounds), setSky(colour), capturePreview(bounds), canvas, destroy()}
 */
export const createView = (region, handlers) => {
    let canvas = region.querySelector('canvas');
    // The page's "Loading the composer…" goes once the view is here.
    region.querySelectorAll('p.text-muted').forEach((p) => p.remove());
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = 'vrroom-composer-canvas';
        region.appendChild(canvas);
    }
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', handlers.label || '');

    const renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // The walk overlay above the active level is cut away by a plane (setLevel()).
    renderer.localClippingEnabled = true;
    const overlayclip = new THREE.Plane(new THREE.Vector3(0, -1, 0), OVERLAYABOVE);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#20242a');
    const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 500);
    camera.position.set(8, 9, 11);
    const orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    orbit.minDistance = 1;
    orbit.maxDistance = 120;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(6, 12, 8);
    scene.add(sun);

    const grid = new THREE.GridHelper(GRIDSIZE, GRIDSIZE / GRIDSTEP, 0x6c7a89, 0x3a424c);
    grid.position.y = 0.002;
    scene.add(grid);

    const roomgroup = new THREE.Group();
    const overlaygroup = new THREE.Group();
    const markergroup = new THREE.Group();
    const helpergroup = new THREE.Group();
    // The outline of the level below the active one, flattened onto the active level's plane.
    const ghostgroup = new THREE.Group();
    // An uploaded model, drawn as it is (a model room).
    const modelgroup = new THREE.Group();
    // Placed props (setProps()): one group per placement, holding its prop's model or a box standing in for it.
    const propgroup = new THREE.Group();
    scene.add(roomgroup, overlaygroup, markergroup, helpergroup, ghostgroup, modelgroup, propgroup);
    // Each prop's model by its key, read once: a promise of its scene (a template copied per placement) or null.
    const propcache = new Map();
    // The latest setProps() call: a model that loads after a newer call is not added to an older placement.
    let proptoken = 0;
    // The latest setModel() call: an older one that finishes later draws nothing.
    let modeltoken = 0;

    let topdown = false;
    let saved = null;
    // The active level's index and y.
    let activelevel = 0;
    let activey = 0;
    let destroyed = false;
    // Whether the walk overlay is cut away above the active level (setOverlayClip()).
    let clipping = true;
    const raycaster = new THREE.Raycaster();
    raycaster.camera = camera;

    /**
     * Free a group's children (geometry, materials and their textures).
     *
     * @param {THREE.Object3D} group The group.
     */
    const clear = (group) => {
        group.traverse((o) => {
            if (o.geometry) {
                o.geometry.dispose();
            }
            if (o.material) {
                (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                    if (m.map) {
                        m.map.dispose();
                    }
                    m.dispose();
                });
            }
        });
        group.clear();
    };

    /**
     * A three.js geometry from mesh arrays.
     *
     * @param {Object} m {positions, normals?, uvs?, indices}
     * @returns {THREE.BufferGeometry}
     */
    const geometryOf = (m) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
        if (m.normals && m.normals.length) {
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
        }
        if (m.uvs && m.uvs.length) {
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
        }
        geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.indices), 1));
        return geometry;
    };

    /**
     * Draw the room's meshes. A sign's face (a decal-sign-* material carrying text) shows its words.
     *
     * @param {Array<Object>} meshes buildMeshes()'s meshes.
     */
    const setMeshes = (meshes) => {
        clear(roomgroup);
        // Ceilings and the roof would hide the room from the composer's camera above it: the visitor sees them.
        meshes.filter((m) => !m.ceiling).forEach((m) => {
            const material = new THREE.MeshStandardMaterial({color: new THREE.Color(m.material.color || '#808080'),
                metalness: 0, roughness: 0.85});
            if (typeof m.material.opacity === 'number' && m.material.opacity < 1) {
                material.transparent = true;
                material.opacity = m.material.opacity;
                material.depthWrite = false;
            }
            if (/^decal-sign-/.test(m.material.name || '')) {
                const [w, h] = faceSize(m);
                const texture = new THREE.CanvasTexture(drawSign(m.material.text, m.material.color || '#1c4a84',
                    m.material.textColor || '#ffffff', w, h));
                texture.colorSpace = THREE.SRGBColorSpace;
                material.map = texture;
                material.color.set(0xffffff);
                material.polygonOffset = true;
                material.polygonOffsetFactor = -1;
            }
            const mesh = new THREE.Mesh(geometryOf(m), material);
            mesh.userData.part = m.part;
            mesh.userData.level = Number.isFinite(Number(m.level)) ? Number(m.level) : 0;
            mesh.userData.opacity = material.transparent ? material.opacity : 1;
            mesh.userData.depthwrite = material.depthWrite;
            roomgroup.add(mesh);
        });
        showLevels(activelevel);
    };

    /**
     * Show the room's meshes for a level: those above it hidden, those below at half opacity. With null, every
     * mesh as it is (the preview picture).
     *
     * @param {number|null} level The active level, or null for all.
     */
    const showLevels = (level) => {
        roomgroup.children.forEach((mesh) => {
            const own = mesh.userData.level || 0;
            const below = level !== null && own < level;
            mesh.visible = level === null || own <= level;
            const opacity = below ? mesh.userData.opacity * BELOWOPACITY : mesh.userData.opacity;
            mesh.material.opacity = opacity;
            mesh.material.transparent = opacity < 1;
            mesh.material.depthWrite = opacity < 1 ? false : mesh.userData.depthwrite !== false;
            mesh.material.needsUpdate = true;
        });
        propgroup.children.forEach((holder) => showProp(holder, level));
        drawGhost(level);
    };

    /**
     * Show one placed prop for a level: hidden above it, at half opacity below it, as it is on it (or with null).
     *
     * @param {THREE.Object3D} holder The placement's group (setProps()).
     * @param {number|null} level The active level, or null for all.
     */
    const showProp = (holder, level) => {
        const own = holder.userData.level || 0;
        holder.visible = level === null || own <= level;
        const factor = level !== null && own < level ? BELOWOPACITY : 1;
        holder.traverse((o) => {
            if (!o.isMesh) {
                return;
            }
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                const base = m.userData.base || {opacity: 1, transparent: false, depthWrite: true};
                m.opacity = base.opacity * factor;
                m.transparent = base.transparent || m.opacity < 1;
                m.depthWrite = m.opacity < 1 ? false : base.depthWrite;
                m.needsUpdate = true;
            });
        });
    };

    /**
     * Draw the outline of the level just below the active one on the active level's plane: every sharp edge of its
     * meshes, flattened to the plane. Nothing for the ground level or the preview picture (null).
     *
     * @param {number|null} level The active level, or null.
     */
    const drawGhost = (level) => {
        clear(ghostgroup);
        if (level === null || level < 1) {
            return;
        }
        const material = new THREE.LineBasicMaterial({color: GHOSTCOLOUR, transparent: true, opacity: GHOSTOPACITY,
            depthWrite: false});
        let used = false;
        roomgroup.children.forEach((mesh) => {
            if ((mesh.userData.level || 0) !== level - 1) {
                return;
            }
            const edges = new THREE.EdgesGeometry(mesh.geometry, GHOSTANGLE);
            const positions = edges.getAttribute('position');
            for (let i = 0; i < positions.count; i++) {
                positions.setY(i, activey + 0.004);
            }
            positions.needsUpdate = true;
            ghostgroup.add(new THREE.LineSegments(edges, material));
            used = true;
        });
        if (!used) {
            material.dispose();
        }
    };

    /**
     * Make a level the active one: hide the levels above, fade the ones below, put the grid at its y and keep the
     * camera at the same height above it.
     *
     * @param {number} level The level's index.
     * @param {number} y The level's y.
     */
    const setLevel = (level, y) => {
        const dy = y - activey;
        activelevel = level;
        activey = y;
        grid.position.y = y + 0.002;
        if (clipping) {
            overlayclip.constant = y + OVERLAYABOVE;
        }
        showLevels(level);
        if (dy !== 0) {
            orbit.target.y += dy;
            camera.position.y += dy;
            if (saved) {
                saved.y += dy;
            }
            orbit.update();
        }
    };

    /**
     * Cut the walk overlay away above the active level (a kit room's levels), or draw it at every height (a model's
     * floors, which may be anywhere).
     *
     * @param {boolean} on Whether to cut it.
     */
    const setOverlayClip = (on) => {
        overlayclip.constant = on ? activey + OVERLAYABOVE : 1e6;
        clipping = on;
    };

    /**
     * Draw the walk floor: the reached cells in translucent green, and an amber patch over each piece of floor the
     * start cannot reach.
     *
     * @param {Object|null} walkmesh walkMesh()'s {positions, indices}, at the surfaces' own heights, or null.
     * @param {Array<Object>} unreached {centre: [x, z], cells, cell, y?} of each unreached piece (y: its level's).
     * @param {number} [y] The y of a piece that gives none.
     */
    const setWalk = (walkmesh, unreached, y = 0) => {
        clear(overlaygroup);
        if (walkmesh && walkmesh.indices && walkmesh.indices.length) {
            const material = new THREE.MeshBasicMaterial({color: COLOURS.reached, transparent: true, opacity: 0.35,
                depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [overlayclip]});
            const mesh = new THREE.Mesh(geometryOf(walkmesh), material);
            // Just above the floor it lies on, so it does not flicker with it.
            mesh.position.y = 0.01;
            mesh.renderOrder = 1;
            overlaygroup.add(mesh);
        }
        (unreached || []).forEach((u) => {
            // A disc of about the cut-off floor's area.
            const radius = Math.max(0.15, Math.sqrt(u.cells * u.cell * u.cell / Math.PI));
            const material = new THREE.MeshBasicMaterial({color: COLOURS.unreached, transparent: true, opacity: 0.5,
                depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [overlayclip]});
            const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), material);
            disc.rotation.x = -Math.PI / 2;
            disc.position.set(u.centre[0], (Number.isFinite(u.y) ? u.y : y) + 0.015, u.centre[1]);
            disc.renderOrder = 2;
            overlaygroup.add(disc);
        });
    };

    // The selected part's or place's outline.
    let selection = null;

    /**
     * Outline a box (the selected part or place), or nothing.
     *
     * @param {Object|null} box {min: [x, y, z], max: [x, y, z]}
     */
    const setSelection = (box) => {
        if (selection) {
            helpergroup.remove(selection);
            selection.geometry.dispose();
            selection.material.dispose();
            selection = null;
        }
        if (!box) {
            return;
        }
        const b = new THREE.Box3(new THREE.Vector3(...box.min), new THREE.Vector3(...box.max));
        b.expandByScalar(0.03);
        selection = new THREE.Box3Helper(b, COLOURS.selection);
        helpergroup.add(selection);
    };

    /**
     * Draw the named places.
     *
     * @param {Array<Object>} markers {kind, position: [x, y, z], yaw, min?, max?, size?, approach?, selected}
     */
    const setMarkers = (markers) => {
        clear(markergroup);
        markers.forEach((m) => {
            const colour = m.selected ? COLOURS.selection : (COLOURS[m.kind] || 0xffffff);
            const material = new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: 0.9,
                depthTest: m.kind !== 'zone'});
            if (m.kind === 'zone') {
                const b = new THREE.Box3(new THREE.Vector3(...m.min), new THREE.Vector3(...m.max));
                markergroup.add(new THREE.Box3Helper(b, colour));
                material.dispose();
                return;
            }
            const p = m.position;
            const group = new THREE.Group();
            group.position.set(p[0], p[1], p[2]);
            if (m.kind === 'screen') {
                group.rotation.y = (m.yaw || 0) * Math.PI / 180;
                const size = m.size || [1.6, 0.9];
                const frame = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), material);
                material.opacity = 0.35;
                material.side = THREE.DoubleSide;
                group.add(frame);
            } else if (m.kind === 'pa') {
                const ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), material);
                ball.position.y = 2.2;
                group.add(ball);
                group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), material.clone()));
                group.children[1].position.y = 1.1;
            } else {
                const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), material);
                ring.rotation.x = -Math.PI / 2;
                ring.position.y = 0.02;
                group.add(ring);
                // The way it faces in the room (facing(): a start or a spot as the visitor's view, a seat as its sitter).
                const [dx, dz] = facing(m.kind, m.yaw || 0);
                const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 12), material.clone());
                arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, 0, dz).normalize());
                arrow.position.set(dx * 0.4, 0.05, dz * 0.4);
                group.add(arrow);
                if (m.kind === 'start') {
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 8), material.clone());
                    post.position.y = 0.85;
                    group.add(post);
                }
            }
            markergroup.add(group);
            if (m.kind === 'seat' && Array.isArray(m.approach)) {
                const dot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), material.clone());
                dot.rotation.x = -Math.PI / 2;
                dot.position.set(m.approach[0], m.approach[1] + 0.02, m.approach[2]);
                markergroup.add(dot);
            }
        });
    };

    /**
     * Show the first click of a two-click tool (a wall, a zone) and a line or box to where the pointer is.
     *
     * @param {Array<number[]>} points [x, y, z] points: none, the first, or the first and the pointer.
     * @param {string} shape 'line' (a wall) or 'box' (a zone).
     */
    const setPending = (points, shape = 'line') => {
        helpergroup.children.filter((o) => o.userData.pending).forEach((o) => {
            helpergroup.remove(o);
            o.geometry.dispose();
            o.material.dispose();
        });
        if (!points || !points.length) {
            return;
        }
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshBasicMaterial({color: COLOURS.pending}));
        dot.position.set(...points[0]);
        dot.userData.pending = true;
        helpergroup.add(dot);
        if (points.length > 1) {
            const [a, b] = points;
            let geometry;
            if (shape === 'box') {
                const y = a[1] + 0.03;
                geometry = new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(a[0], y, a[2]), new THREE.Vector3(b[0], y, a[2]), new THREE.Vector3(b[0], y, b[2]),
                    new THREE.Vector3(a[0], y, b[2]), new THREE.Vector3(a[0], y, a[2])]);
            } else {
                geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
            }
            const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({color: COLOURS.pending}));
            line.userData.pending = true;
            helpergroup.add(line);
        }
    };

    /**
     * Point the raycaster through a pointer event.
     *
     * @param {MouseEvent} e The event.
     */
    const aim = (e) => {
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
    };

    /**
     * Where a pointer event meets the level's plane.
     *
     * @param {MouseEvent} e The event.
     * @param {number} y The level's y.
     * @returns {number[]|null} [x, y, z]
     */
    const groundPoint = (e, y = 0) => {
        aim(e);
        const hit = new THREE.Vector3();
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
        return raycaster.ray.intersectPlane(plane, hit) ? [hit.x, hit.y, hit.z] : null;
    };

    /**
     * The nearest of some boxes a pointer event's ray goes through.
     *
     * @param {MouseEvent} e The event.
     * @param {Array<Object>} boxes {min, max, id} boxes.
     * @returns {Object|null} {id, point: [x, y, z], distance}
     */
    const hitBoxes = (e, boxes) => {
        aim(e);
        let best = null;
        const hit = new THREE.Vector3();
        boxes.forEach((b) => {
            const box = new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
            if (raycaster.ray.intersectBox(box, hit)) {
                const distance = hit.distanceTo(raycaster.ray.origin);
                if (!best || distance < best.distance) {
                    best = {id: b.id, point: [hit.x, hit.y, hit.z], distance: distance};
                }
            }
        });
        return best;
    };

    /**
     * Draw an uploaded model (a .glb's bytes) in place of the room's meshes, or none.
     *
     * @param {Uint8Array|ArrayBuffer|null} bytes The .glb, or null to take the model away.
     * @returns {Promise<Object|null>} {texture: the largest side (px) of its pictures, drawcalls: its meshes drawn}, or
     *     null when there is no model or it could not be read
     */
    const setModel = (bytes) => {
        const token = ++modeltoken;
        clear(modelgroup);
        if (!bytes) {
            return Promise.resolve(null);
        }
        const buffer = bytes instanceof ArrayBuffer ? bytes
            : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        return new Promise((resolve) => {
            const loader = mendingNormals(registerMozLightmap(new GLTFLoader()));
            loader.parse(buffer, '', (gltf) => {
                if (destroyed || token !== modeltoken) {
                    resolve(null);
                    return;
                }
                let texture = 0;
                let drawcalls = 0;
                gltf.scene.traverse((o) => {
                    if (!o.isMesh) {
                        return;
                    }
                    drawcalls++;
                    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                        Object.keys(m || {}).forEach((key) => {
                            const map = m[key];
                            const image = map && map.isTexture ? map.image : null;
                            if (image) {
                                texture = Math.max(texture, Number(image.width) || 0, Number(image.height) || 0);
                            }
                        });
                    });
                });
                modelgroup.add(gltf.scene);
                resolve({texture: texture, drawcalls: drawcalls});
            }, () => resolve(null));
        });
    };

    /**
     * A material of a placed prop, remembering how it is drawn on its own level (showProp() fades it from there).
     *
     * @param {THREE.Material} m The material (a copy owned by one placement).
     * @returns {THREE.Material}
     */
    const ownMaterial = (m) => {
        m.userData.base = {opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite};
        m.userData.propown = true;
        return m;
    };

    /**
     * Take away every placed prop, freeing what each placement owns: its stand-in box and its copies of the materials
     * (not the models' geometry and textures, which the cached templates keep).
     */
    const clearProps = () => {
        propgroup.traverse((o) => {
            if (!o.isMesh) {
                return;
            }
            if (o.userData.standin) {
                o.geometry.dispose();
            }
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                if (m && m.userData.propown) {
                    m.dispose();
                }
            });
        });
        propgroup.clear();
    };

    /**
     * A prop's model, read once per key: its bytes from load(key), parsed by GLTFLoader.
     *
     * @param {string} key The prop's key.
     * @param {Function} load (key) => Promise of its .glb bytes (Uint8Array or ArrayBuffer), or null.
     * @returns {Promise<THREE.Object3D|null>} Its scene, to be copied, or null when it cannot be read.
     */
    const propModel = (key, load) => {
        if (!propcache.has(key)) {
            const promise = Promise.resolve().then(() => load(key)).then((bytes) => new Promise((resolve) => {
                if (!bytes) {
                    resolve(null);
                    return;
                }
                const buffer = bytes instanceof ArrayBuffer ? bytes
                    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
                mendingNormals(new GLTFLoader()).parse(buffer, '', (gltf) => resolve(gltf.scene), () => resolve(null));
            })).catch(() => null);
            propcache.set(key, promise);
        }
        return propcache.get(key);
    };

    /**
     * Draw the placed props: for each, a copy of its prop's model at its place, turned by its rot about y (rot 0 faces
     * +z), standing on its level's y; a translucent box of its size until the model has loaded, or when it cannot.
     *
     * @param {Array<Object>} instances {key, x, y, z, rot, level, part, size: [w, h, d]} of each placed prop.
     * @param {Function} load (key) => Promise of a prop's .glb bytes, or null (called once per key).
     */
    const setProps = (instances, load) => {
        const token = ++proptoken;
        clearProps();
        (instances || []).forEach((instance) => {
            const holder = new THREE.Group();
            holder.position.set(instance.x, instance.y, instance.z);
            holder.rotation.y = (Number(instance.rot) || 0) * Math.PI / 180;
            holder.userData.level = Number(instance.level) || 0;
            holder.userData.part = instance.part;
            const [w, h, d] = (Array.isArray(instance.size) ? instance.size : [0.5, 0.5, 0.5])
                .map((v) => Math.max(0.01, Number(v) || 0.5));
            const standin = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ownMaterial(new THREE.MeshStandardMaterial({
                color: PROPCOLOUR, metalness: 0, roughness: 0.85, transparent: true, opacity: PROPOPACITY,
                depthWrite: false})));
            standin.position.y = h / 2;
            standin.userData.standin = true;
            holder.add(standin);
            propgroup.add(holder);
            showProp(holder, activelevel);
            propModel(instance.key, load).then((template) => {
                if (destroyed || token !== proptoken || !template || holder.parent !== propgroup) {
                    return null;
                }
                const copy = template.clone(true);
                copy.traverse((o) => {
                    if (o.isMesh) {
                        o.material = Array.isArray(o.material) ? o.material.map((m) => ownMaterial(m.clone()))
                            : ownMaterial(o.material.clone());
                    }
                });
                standin.geometry.dispose();
                standin.material.dispose();
                holder.remove(standin);
                holder.add(copy);
                showProp(holder, activelevel);
                return copy;
            }).catch(() => null); // A model that cannot be read keeps its stand-in box.
        });
    };

    /**
     * Where a pointer event's ray first meets the uploaded model, and the face it meets there.
     *
     * @param {MouseEvent} e The event.
     * @returns {Object|null} {point: [x, y, z], distance, normal: [x, y, z]|null (the face's unit normal in world space,
     *     turned to the side the ray came from; null when the hit has no face)}, or null when it misses or there is no
     *     model
     */
    const hitModel = (e) => {
        if (!modelgroup.children.length) {
            return null;
        }
        aim(e);
        const hits = raycaster.intersectObject(modelgroup, true).filter((h) => h.object.visible !== false);
        if (!hits.length) {
            return null;
        }
        const p = hits[0].point;
        let normal = null;
        if (hits[0].face && hits[0].face.normal) {
            const n = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld);
            if (n.dot(raycaster.ray.direction) > 0) {
                n.negate();
            }
            normal = [n.x, n.y, n.z];
        }
        return {point: [p.x, p.y, p.z], distance: hits[0].distance, normal: normal};
    };

    /**
     * The camera's position.
     *
     * @returns {number[]} [x, y, z]
     */
    const cameraPosition = () => [camera.position.x, camera.position.y, camera.position.z];

    /**
     * Turn the top-down view on or off. Top-down looks straight down at the orbit target and does not turn.
     *
     * @param {boolean} on Whether to look down.
     */
    const setTopDown = (on) => {
        if (on === topdown) {
            return;
        }
        topdown = on;
        if (on) {
            saved = camera.position.clone();
            const height = Math.max(8, camera.position.distanceTo(orbit.target));
            camera.position.set(orbit.target.x, orbit.target.y + height, orbit.target.z + 0.001);
            orbit.enableRotate = false;
            orbit.screenSpacePanning = true;
        } else {
            if (saved) {
                camera.position.copy(saved);
            }
            orbit.enableRotate = true;
            orbit.screenSpacePanning = false;
        }
        camera.lookAt(orbit.target);
        orbit.update();
    };

    /**
     * Put a box's whole plan in view.
     *
     * @param {Object} bounds {min: [x, z], max: [x, z]}
     */
    const frame = (bounds) => {
        const cx = (bounds.min[0] + bounds.max[0]) / 2;
        const cz = (bounds.min[1] + bounds.max[1]) / 2;
        const span = Math.max(4, bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
        orbit.target.set(cx, activey, cz);
        if (topdown) {
            camera.position.set(cx, activey + span * 1.4, cz + 0.001);
        } else {
            camera.position.set(cx + span * 0.55, activey + span * 0.75 + 1, cz + span * 0.8);
        }
        camera.lookAt(orbit.target);
        orbit.update();
    };

    /**
     * Set the background colour.
     *
     * @param {string} colour '#rrggbb'
     */
    const setSky = (colour) => {
        if (/^#[0-9a-fA-F]{6}$/.test(String(colour || ''))) {
            scene.background.set(colour);
        }
    };

    /**
     * Size the drawing buffer to the canvas's box.
     */
    const resize = () => {
        const width = canvas.clientWidth || 640;
        const height = canvas.clientHeight || 360;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    };

    /**
     * The room as a picture from a three-quarter camera, without the grid, the overlays or the markers: drawn and
     * captured in the same task, so the drawing buffer is still there.
     *
     * @param {Object} bounds {min: [x, z], max: [x, z]} of the room.
     * @returns {Promise<Blob|null>} A JPEG.
     */
    const capturePreview = (bounds) => new Promise((resolve) => {
        const cx = (bounds.min[0] + bounds.max[0]) / 2;
        const cz = (bounds.min[1] + bounds.max[1]) / 2;
        const span = Math.max(3, bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
        const shot = new THREE.PerspectiveCamera(FOV, PREVIEWSIZE[0] / PREVIEWSIZE[1], 0.05, 500);
        const distance = span / (2 * Math.tan(FOV * Math.PI / 360)) * 1.15;
        const dir = new THREE.Vector3(0.55, 0.6, 0.8).normalize();
        shot.position.set(cx + dir.x * distance, dir.y * distance + 0.5, cz + dir.z * distance);
        shot.lookAt(cx, 0.8, cz);
        const visible = [grid.visible, overlaygroup.visible, markergroup.visible, helpergroup.visible];
        grid.visible = overlaygroup.visible = markergroup.visible = helpergroup.visible = false;
        // Calling showLevels(null) below also clears the outline of the level below.
        // The whole room, every level, as visitors see it.
        showLevels(null);
        const ratio = renderer.getPixelRatio();
        renderer.setPixelRatio(1);
        renderer.setSize(PREVIEWSIZE[0], PREVIEWSIZE[1], false);
        renderer.render(scene, shot);
        try {
            canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.85);
        } catch (e) {
            resolve(null);
        }
        [grid.visible, overlaygroup.visible, markergroup.visible, helpergroup.visible] = visible;
        showLevels(activelevel);
        renderer.setPixelRatio(ratio);
        resize();
        renderer.render(scene, camera);
    });

    // A press and release without moving is a click; a drag turns the camera.
    let down = null;
    /**
     * Remember where a press started.
     *
     * @param {PointerEvent} e The event.
     */
    const onDown = (e) => {
        down = {x: e.clientX, y: e.clientY};
    };
    /**
     * A release near where the press started is a click.
     *
     * @param {PointerEvent} e The event.
     */
    const onUp = (e) => {
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < CLICKSLOP && e.button === 0) {
            handlers.click(e);
        }
        down = null;
    };
    /**
     * Pass pointer moves on (a wall or zone being drawn follows the pointer).
     *
     * @param {PointerEvent} e The event.
     */
    const onMove = (e) => {
        if (handlers.move) {
            handlers.move(e);
        }
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    renderer.setAnimationLoop(() => {
        if (destroyed) {
            return;
        }
        orbit.update();
        renderer.render(scene, camera);
    });

    return {
        canvas: canvas,
        setMeshes: setMeshes,
        setLevel: setLevel,
        setWalk: setWalk,
        setSelection: setSelection,
        setMarkers: setMarkers,
        setPending: setPending,
        groundPoint: groundPoint,
        hitBoxes: hitBoxes,
        setModel: setModel,
        setProps: setProps,
        hitModel: hitModel,
        setOverlayClip: setOverlayClip,
        cameraPosition: cameraPosition,
        setTopDown: setTopDown,
        isTopDown: () => topdown,
        frame: frame,
        setSky: setSky,
        capturePreview: capturePreview,
        /**
         * Stop drawing and free everything.
         */
        destroy: () => {
            destroyed = true;
            renderer.setAnimationLoop(null);
            observer.disconnect();
            canvas.removeEventListener('pointerdown', onDown);
            canvas.removeEventListener('pointerup', onUp);
            canvas.removeEventListener('pointermove', onMove);
            clearProps();
            [roomgroup, overlaygroup, markergroup, helpergroup, ghostgroup, modelgroup].forEach(clear);
            // The cached models' own geometry and textures.
            propcache.forEach((promise) => promise.then((template) => {
                if (template) {
                    clear(template);
                }
                return null;
            }));
            orbit.dispose();
            renderer.dispose();
        },
    };
};

/**
 * A stand-in for the 3D view when the browser cannot draw it (no WebGL): a focusable panel saying so. The tools still
 * work: a click on it or Enter puts the chosen part or place in the middle of the room (handlers.centre()), and the
 * arrow keys and the list move it. Nothing is drawn; a saved room gets no preview picture.
 *
 * @param {HTMLElement} region The composer-view region.
 * @param {Object} handlers {click(event), centre() ([x, z] of the middle of the room), label: string (what the panel
 *     says)}
 * @returns {Object} The same methods as createView()'s, most of them doing nothing.
 */
export const createPlainView = (region, handlers) => {
    region.querySelectorAll('p.text-muted, canvas').forEach((e) => e.remove());
    const panel = document.createElement('div');
    panel.className = 'vrroom-composer-noview alert alert-warning';
    panel.tabIndex = 0;
    panel.setAttribute('role', 'application');
    panel.setAttribute('aria-label', handlers.label || '');
    panel.textContent = handlers.label || '';
    region.appendChild(panel);
    const onClick = (e) => handlers.click(e);
    panel.addEventListener('click', onClick);
    /**
     * The middle of the room on a level.
     *
     * @param {Object} e The event (unused: there is no view to aim through).
     * @param {number} y The level's y.
     * @returns {number[]} [x, y, z]
     */
    const groundPoint = (e, y = 0) => {
        const [x, z] = handlers.centre ? handlers.centre() : [0, 0];
        return [x, y, z];
    };
    const none = () => null;
    return {
        canvas: panel,
        setMeshes: none,
        setLevel: none,
        setWalk: none,
        setSelection: none,
        setMarkers: none,
        setPending: none,
        groundPoint: groundPoint,
        hitBoxes: none,
        setModel: () => Promise.resolve(null),
        setProps: none,
        hitModel: none,
        setOverlayClip: none,
        cameraPosition: () => {
            const [x, z] = handlers.centre ? handlers.centre() : [0, 0];
            return [x, 10, z + 10];
        },
        setTopDown: none,
        isTopDown: () => false,
        frame: none,
        setSky: none,
        capturePreview: () => Promise.resolve(null),
        destroy: () => {
            panel.removeEventListener('click', onClick);
            panel.remove();
        },
    };
};
