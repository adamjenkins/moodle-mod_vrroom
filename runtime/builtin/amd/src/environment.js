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
 * Environment builder: the procedural presets (hall, courtyard), uploaded GLB environments and
 * 360° photos (panoramas).
 *
 * Every floor, wall and ceiling mesh (and an uploaded environment model) is tagged with
 * userData.vrroomShell, so augmented and mixed reality can hide the room's shell while keeping its
 * lights and contents.
 *
 * A panorama is drawn on the inside of a sphere around the viewer, never as scene.background:
 * three.js turns an equirectangular background into a cube render target of 6 × height² texels,
 * far too much for a phone with an 8192 × 4096 photo. The phone-sized copy (variants.mobile) is
 * used where the GPU or the device is small.
 *
 * A room's life (createRoomLife) plays the model's animation clips named loop:<anything>, drives
 * clock hands (nodes named clock:hour, clock:minute, clock:second, optionally :<n>) from the device's
 * time, and createAmbient() plays the room's looping sound after the first user gesture.
 *
 * @module     vrroomruntime_builtin/environment
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {quicken} from 'vrroomruntime_builtin/quickrays';
import {createSkyDisc, discOf} from 'vrroomruntime_builtin/skydisc';

/** Wall thickness of the hall preset in metres. */
const WALL = 0.2;

/** Radius of the panorama sphere (m); items are placed up to 40 m away, inside it. */
export const PANORAMA_RADIUS = 50;

/** The camera's far plane in a small room (m): the nearest it is ever set. */
export const VIEW_FAR_LEAST = 300;

/** The camera's far plane at most (m), whatever a room's model holds. */
export const VIEW_FAR_MOST = 5000;

/**
 * How far the camera must see in a room: its far plane.
 *
 * Seen from anywhere inside the room's bounding sphere, nothing of the room is farther than the
 * sphere's diameter, so that is the far plane (with 5% to spare), but never less than
 * VIEW_FAR_LEAST nor more than VIEW_FAR_MOST. A fixed far plane cut away whatever lay beyond it:
 * a sky dome 250 m round showed a flat patch of the sky colour, and a far city vanished unless
 * it was at the edge of the view (the far plane is a plane: depth is measured along the view).
 * The depth buffer's precision near the eye depends on the near plane, hardly on the far one.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|null} object The room (a THREE.Object3D), or null.
 * @returns {number} Metres.
 */
export const viewDistance = (THREE, object) => {
    if (!object) {
        return VIEW_FAR_LEAST;
    }
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
        return VIEW_FAR_LEAST;
    }
    const diameter = 2 * box.getBoundingSphere(new THREE.Sphere()).radius * 1.05;
    return Math.min(VIEW_FAR_MOST, Math.max(VIEW_FAR_LEAST, Math.ceil(diameter)));
};

/** Height of the centre of a panorama: the viewer's eye height (m), as in placement.js. */
const PANORAMA_CENTRE = 1.6;

/** Largest texture side a phone-class GPU is assumed to handle (px). */
const MOBILE_TEXTURE = 4096;

/** Largest shorter screen side of a phone (CSS px). */
const PHONE_SCREEN = 600;

/** Walking bounds of a panorama: nowhere to walk. */
const ZERO_BOUNDS = {min: [0, 0, 0], max: [0, 0, 0]};

/**
 * A finite number or a default.
 *
 * @param {*} value Value.
 * @param {number} fallback Default.
 * @returns {number}
 */
const num = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

/**
 * A colour from a "#rrggbb" string or a default.
 *
 * @param {Object} THREE three.js namespace.
 * @param {*} value Colour string.
 * @param {string} fallback Default colour.
 * @returns {Object} THREE.Color
 */
const colour = (THREE, value, fallback) => {
    const str = typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
    return new THREE.Color(str);
};

/**
 * Tag a mesh as part of the environment shell and add it to the group.
 *
 * @param {Object} mesh THREE.Object3D
 * @param {Object} group Target group.
 * @param {Object[]} shell Shell list to extend.
 * @returns {Object} the mesh
 */
const addShell = (mesh, group, shell) => {
    mesh.userData.vrroomShell = true;
    group.add(mesh);
    shell.push(mesh);
    return mesh;
};

/**
 * Build the hall preset: floor, four walls, optional ceiling, centred on the origin.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} shape Shape definition.
 * @param {Object} group Target group.
 * @param {Object[]} shell Shell list to extend.
 * @returns {Object|null} The ceiling mesh, if there is one.
 */
const buildHall = (THREE, shape, group, shell) => {
    const width = num(shape.width, 12);
    const length = num(shape.length, 30);
    const height = num(shape.height, 5);
    const wallmaterial = new THREE.MeshStandardMaterial({color: colour(THREE, shape.wallcolor, '#e8e4dc'), roughness: 0.9});
    const floormaterial = new THREE.MeshStandardMaterial({color: colour(THREE, shape.floorcolor, '#8a7f72'), roughness: 0.8});

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, length), floormaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.name = 'vrroom-floor';
    floor.receiveShadow = true;
    addShell(floor, group, shell);

    const walls = [
        {size: [width + 2 * WALL, height, WALL], position: [0, height / 2, -length / 2 - WALL / 2]},
        {size: [width + 2 * WALL, height, WALL], position: [0, height / 2, length / 2 + WALL / 2]},
        {size: [WALL, height, length], position: [-width / 2 - WALL / 2, height / 2, 0]},
        {size: [WALL, height, length], position: [width / 2 + WALL / 2, height / 2, 0]},
    ];
    walls.forEach((w) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.size[0], w.size[1], w.size[2]), wallmaterial);
        mesh.position.set(w.position[0], w.position[1], w.position[2]);
        mesh.name = 'vrroom-wall';
        addShell(mesh, group, shell);
    });

    if (shape.ceiling) {
        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, length), wallmaterial);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = height;
        ceiling.name = 'vrroom-ceiling';
        return addShell(ceiling, group, shell);
    }
    return null;
};

/**
 * Build the courtyard preset: ground, path ring, low round wall.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} shape Shape definition.
 * @param {Object} group Target group.
 * @param {Object[]} shell Shell list to extend.
 */
const buildCourtyard = (THREE, shape, group, shell) => {
    const radius = num(shape.radius, 14);
    const wallheight = num(shape.wallheight, 1.2);
    const pathinner = num(shape.pathinner, 7.5);
    const pathouter = num(shape.pathouter, 10.5);
    const groundsize = 2 * (radius + 6);

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(groundsize, groundsize),
        new THREE.MeshStandardMaterial({color: colour(THREE, shape.groundcolor, '#7d9a5b'), roughness: 1})
    );
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'vrroom-floor';
    addShell(ground, group, shell);

    const path = new THREE.Mesh(
        new THREE.RingGeometry(pathinner, pathouter, 96),
        new THREE.MeshStandardMaterial({color: colour(THREE, shape.pathcolor, '#c9b48a'), roughness: 1})
    );
    path.rotation.x = -Math.PI / 2;
    path.position.y = 0.01;
    path.name = 'vrroom-path';
    addShell(path, group, shell);

    const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, wallheight, 96, 1, true),
        new THREE.MeshStandardMaterial({color: new THREE.Color('#b9b0a2'), roughness: 0.9, side: THREE.DoubleSide})
    );
    wall.position.y = wallheight / 2;
    wall.name = 'vrroom-wall';
    addShell(wall, group, shell);
};

/** Built-in presets that look too dark in the browser, and how much more ambient light they get. */
const AMBIENT_BOOST = {'escape-room': 1.8};

/**
 * Add the lights of an environment.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} lights Light definitions.
 * @param {Object} group Target group.
 * @param {Object} [env] The environment (a built-in preset may get more ambient light).
 */
const addLights = (THREE, lights, group, env = {}) => {
    const list = Array.isArray(lights) && lights.length ? lights : [
        {type: 'ambient', intensity: 0.7},
        {type: 'directional', intensity: 0.9, position: [4, 10, 6]},
    ];
    const boost = env && env.type === 'preset' && AMBIENT_BOOST[env.preset] ? AMBIENT_BOOST[env.preset] : 1;
    list.forEach((def) => {
        const intensity = num(def.intensity, 1) * (def.type === 'ambient' ? boost : 1);
        let light = null;
        if (def.type === 'ambient') {
            light = new THREE.AmbientLight(0xffffff, intensity);
        } else if (def.type === 'directional') {
            light = new THREE.DirectionalLight(0xffffff, intensity);
            const p = Array.isArray(def.position) ? def.position : [4, 10, 6];
            light.position.set(num(p[0], 4), num(p[1], 10), num(p[2], 6));
        } else if (def.type === 'hemisphere') {
            light = new THREE.HemisphereLight(
                colour(THREE, def.skycolor, '#ffffff'),
                colour(THREE, def.groundcolor, '#444444'),
                intensity
            );
        }
        if (light) {
            group.add(light);
        }
    });
};

/**
 * Normalise bounds to {min: [x, y, z], max: [x, y, z]}.
 *
 * @param {Object|null} bounds Bounds from the scene.
 * @returns {Object|null}
 */
const readBounds = (bounds) => {
    if (!bounds || !Array.isArray(bounds.min) || !Array.isArray(bounds.max)) {
        return null;
    }
    const min = bounds.min.map((v) => num(v, 0));
    const max = bounds.max.map((v) => num(v, 0));
    if (min.length !== 3 || max.length !== 3 || min[0] > max[0] || min[2] > max[2]) {
        return null;
    }
    return {min: min, max: max};
};

/**
 * Whether this device looks like a phone: a coarse pointer and a small screen.
 *
 * @returns {boolean}
 */
export const isPhone = () => {
    try {
        if (typeof window === 'undefined' || !window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) {
            return false;
        }
        const scr = window.screen || {};
        const side = Math.min(Number(scr.width) || Infinity, Number(scr.height) || Infinity);
        return side <= PHONE_SCREEN;
    } catch (e) {
        return false;
    }
};

/**
 * The URL of the photo to show for a panorama environment: the phone copy when the GPU's largest
 * texture is 4096 px or less or the device is a phone, else the desktop copy, else the original.
 *
 * Options: maxTextureSize (renderer.capabilities.maxTextureSize; unknown when missing), phone
 * (bool; default isPhone()), resolveUrl(fileref) → URL|null for the original (default its url).
 *
 * @param {Object} env The panorama environment ({file, variants?: {desktop?, mobile?}}).
 * @param {Object} [options] Options.
 * @returns {string|null}
 */
export const choosePanoramaUrl = (env, options = {}) => {
    const e = env || {};
    const variants = e.variants && typeof e.variants === 'object' ? e.variants : {};
    const valid = (url) => (typeof url === 'string' && url !== '' ? url : null);
    const maxtexture = Number(options.maxTextureSize);
    const phone = typeof options.phone === 'boolean' ? options.phone : isPhone();
    const small = phone || (Number.isFinite(maxtexture) && maxtexture > 0 && maxtexture <= MOBILE_TEXTURE);
    if (small && valid(variants.mobile)) {
        return variants.mobile;
    }
    if (valid(variants.desktop)) {
        return variants.desktop;
    }
    const file = e.file && typeof e.file === 'object' ? e.file : null;
    if (!file) {
        return null;
    }
    if (typeof options.resolveUrl === 'function') {
        return valid(options.resolveUrl(file));
    }
    return valid(file.url);
};

/**
 * The yaw (degrees) the centre of the photo faces: its north offset.
 *
 * @param {Object} env The panorama environment.
 * @returns {number}
 */
const northOffset = (env) => {
    const n = Number(env && env.northoffset);
    return Number.isFinite(n) ? Math.max(-180, Math.min(180, n)) : 0;
};

/**
 * How many degrees from top to bottom a photo covers, taking its width as the full 360°.
 *
 * A 2:1 photo covers 180° (the whole sphere). A wider one, such as a phone's panorama, covers less:
 * it is shown as a band around the horizon. A narrower one is stretched over the whole sphere.
 *
 * @param {number} width Pixels.
 * @param {number} height Pixels.
 * @returns {number} Degrees, more than 0 and at most 180.
 */
export const panoramaSpan = (width, height) => {
    const w = Number(width);
    const h = Number(height);
    if (!(w > 0) || !(h > 0)) {
        return 180;
    }
    return Math.min(180, 360 * h / w);
};

/**
 * The sphere geometry of a photo covering span degrees from top to bottom, centred on the horizon.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} span Degrees, from panoramaSpan().
 * @returns {Object} THREE.SphereGeometry
 */
const panoramaGeometry = (THREE, span) => {
    if (span >= 180) {
        return new THREE.SphereGeometry(PANORAMA_RADIUS, 64, 32);
    }
    const length = span * Math.PI / 180;
    const rows = Math.max(2, Math.round(32 * span / 180));
    return new THREE.SphereGeometry(PANORAMA_RADIUS, 64, rows, 0, Math.PI * 2, (Math.PI - length) / 2, length);
};

/**
 * The sphere a panorama is drawn on, without its photo yet (plain sky colour).
 *
 * The geometry is mirrored on x (mesh scale −1) and seen from inside (BackSide), so the photo is
 * not reversed; it is turned so the centre of the photo is straight ahead (−z) at north offset 0
 * and at yaw = north offset otherwise. It is centred at eye height; the viewer moves it with the
 * head in VR so the photo shows no parallax.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env The panorama environment.
 * @param {Object} background Its sky colour (THREE.Color).
 * @returns {Object} THREE.Mesh named vrroom-panorama
 */
export const makePanoramaSphere = (THREE, env, background) => {
    const material = new THREE.MeshBasicMaterial({color: background.clone(), side: THREE.BackSide, depthWrite: false});
    material.toneMapped = false;
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(PANORAMA_RADIUS, 64, 32), material);
    sphere.name = 'vrroom-panorama';
    sphere.scale.set(-1, 1, 1);
    // SphereGeometry puts u = 0.5 at +x; mirrored it is at −x, and a quarter turn back brings it to −z.
    sphere.rotation.set(0, (northOffset(env) - 90) * Math.PI / 180, 0);
    sphere.position.set(0, PANORAMA_CENTRE, 0);
    sphere.renderOrder = -1;
    sphere.userData.vrroomPanorama = true;
    return sphere;
};

/**
 * A panorama environment without its photo: lights, the plain sphere and zero bounds. Used while
 * the photo is missing or failed to load, so a broken photo never turns into a hall.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} environment The panorama environment.
 * @returns {Object} {group, bounds, background, ceiling, shell, panorama}
 */
export const buildPanoramaPlaceholder = (THREE, environment) => {
    const env = environment || {};
    const group = new THREE.Group();
    group.name = 'vrroom-environment';
    addLights(THREE, env.lights, group, env);
    const background = colour(THREE, env.sky, '#20242a');
    const sphere = makePanoramaSphere(THREE, env, background);
    group.add(sphere);
    return {group: group, bounds: {min: ZERO_BOUNDS.min.slice(), max: ZERO_BOUNDS.max.slice()}, background: background,
        ceiling: null, shell: [], panorama: sphere};
};

/**
 * Build a panorama environment: the sphere with the photo on it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env The panorama environment.
 * @param {Function|null} resolveUrl fileref → URL or null.
 * @param {Object} options {textureloader, maxTextureSize, phone}
 * @returns {Promise<Object>} {group, bounds, background, ceiling, shell, panorama}; rejected when
 *     the photo has no URL or fails to load (the caller keeps a plain sky then)
 */
const buildPanorama = (THREE, env, resolveUrl, options) => {
    const url = choosePanoramaUrl(env, {
        maxTextureSize: options.maxTextureSize,
        phone: options.phone,
        resolveUrl: resolveUrl,
    });
    if (!url) {
        return Promise.reject(new Error('The 360° photo of this room has no file.'));
    }
    const textureloader = options.textureloader || new THREE.TextureLoader();
    return textureloader.loadAsync(url).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        // Mipmapped, though they add a third to the photo's memory: without them the photo shimmered where it is seen
        // shrunk, towards the poles (the equirectangular rows are squeezed) and in a headset whose view has fewer pixels
        // per degree than the photo (FLICKER-2026-11-23). three.js caps the anisotropy at what the GPU allows.
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = 4;
        texture.needsUpdate = true;
        const result = buildPanoramaPlaceholder(THREE, env);
        const image = texture.image || {};
        const span = panoramaSpan(image.naturalWidth || image.width, image.naturalHeight || image.height);
        if (span < 180) {
            // Wider than 2:1: a band around the horizon; above and below it the sky colour shows.
            result.panorama.geometry.dispose();
            result.panorama.geometry = panoramaGeometry(THREE, span);
        }
        const material = result.panorama.material;
        material.map = texture;
        material.color.set(0xffffff);
        material.needsUpdate = true;
        return result;
    });
};

/** Highest step walked up or down on a walk mesh (m). */
export const WALK_STEP = 0.35;

/** Steepest walkable triangle of a walk mesh (degrees). */
export const WALK_SLOPE = 40;

/** Edge of the grid cells a walk mesh's triangles are sorted into (m). */
const WALK_CELL = 1;

/** Slack of the inside-a-triangle test, so shared edges belong to both triangles. */
const WALK_EPSILON = 1e-6;

/**
 * The walk API of a walk mesh (a room's walk.glb): the surfaces a visitor may stand on.
 *
 * The mesh is never drawn, never an obstacle and never a pick target: its meshes are hidden and kept
 * out of the environment group. Only triangles no steeper than WALK_SLOPE count. They are sorted into
 * a grid of WALK_CELL cells, so a height query or a short segment tests a few triangles only.
 *
 * API: heightAt(x, z, nearY = 0, within = Infinity) → the y of the walkable surface under (x, z)
 * nearest to nearY (another floor above or below is ignored), or null when there is none within
 * `within` metres of nearY; heightBelow(x, z, y) → the highest walkable surface under (x, z) at or
 * below y, or null; intersectSegment(a, b) → {point, distance} of the first walkable surface a
 * downward segment (THREE.Vector3 a to b) crosses, or null; raycast(ray, far) → {point, distance} of the
 * first walkable surface a THREE.Ray meets within far metres, or null; triangles (count); dispose().
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} root The walk mesh's scene (THREE.Object3D, not added to any scene).
 * @returns {Object|null} the walk API, or null when the mesh has no walkable triangle
 */
export const createWalk = (THREE, root) => {
    const minny = Math.cos(WALK_SLOPE * Math.PI / 180);
    const tris = [];
    const meshes = [];
    const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
    const v = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse((node) => {
        if (!node.isMesh || !node.geometry || !node.geometry.attributes || !node.geometry.attributes.position) {
            return;
        }
        node.visible = false;
        node.material = material;
        meshes.push(node);
        const pos = node.geometry.attributes.position;
        const index = node.geometry.index;
        const count = index ? index.count : pos.count;
        const corner = (i) => {
            v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
            return [v.x, v.y, v.z];
        };
        for (let i = 0; i + 2 < count; i += 3) {
            const a = corner(i);
            const b = corner(i + 1);
            const c = corner(i + 2);
            const ux = b[0] - a[0];
            const uy = b[1] - a[1];
            const uz = b[2] - a[2];
            const wx = c[0] - a[0];
            const wy = c[1] - a[1];
            const wz = c[2] - a[2];
            const nx = uy * wz - uz * wy;
            const ny = uz * wx - ux * wz;
            const nz = ux * wy - uy * wx;
            const length = Math.hypot(nx, ny, nz);
            // Either winding: a walk mesh is never drawn, so its faces have no outside.
            if (length < 1e-12 || Math.abs(ny) / length < minny) {
                continue;
            }
            tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        }
    });
    const total = tris.length / 9;
    if (!total) {
        material.dispose();
        return null;
    }
    const cellOf = (value) => Math.floor(value / WALK_CELL);
    const grid = new Map();
    for (let t = 0; t < total; t++) {
        const o = t * 9;
        const minx = cellOf(Math.min(tris[o], tris[o + 3], tris[o + 6]));
        const maxx = cellOf(Math.max(tris[o], tris[o + 3], tris[o + 6]));
        const minz = cellOf(Math.min(tris[o + 2], tris[o + 5], tris[o + 8]));
        const maxz = cellOf(Math.max(tris[o + 2], tris[o + 5], tris[o + 8]));
        for (let ix = minx; ix <= maxx; ix++) {
            for (let iz = minz; iz <= maxz; iz++) {
                const key = `${ix},${iz}`;
                if (!grid.has(key)) {
                    grid.set(key, []);
                }
                grid.get(key).push(t);
            }
        }
    }
    // Triangles already tested in this query (a triangle can sit in several cells).
    const stamps = new Uint32Array(total);
    let stamp = 0;
    const raycaster = new THREE.Raycaster();

    /**
     * The y of triangle t at (x, z), or null when (x, z) is outside it.
     *
     * @param {number} t Triangle number.
     * @param {number} x Point x.
     * @param {number} z Point z.
     * @returns {number|null}
     */
    const heightOn = (t, x, z) => {
        const o = t * 9;
        const ax = tris[o];
        const az = tris[o + 2];
        const bx = tris[o + 3];
        const bz = tris[o + 5];
        const cx = tris[o + 6];
        const cz = tris[o + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) {
            return null;
        }
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < -WALK_EPSILON || l2 < -WALK_EPSILON || l3 < -WALK_EPSILON) {
            return null;
        }
        return l1 * tris[o + 1] + l2 * tris[o + 4] + l3 * tris[o + 7];
    };

    /**
     * Where the segment from (ox, oy, oz) along (dx, dy, dz) (t from 0 to 1) crosses triangle t.
     *
     * @param {number} t Triangle number.
     * @param {number[]} origin [x, y, z]
     * @param {number[]} dir [dx, dy, dz] (the whole segment)
     * @returns {number|null} the segment parameter, or null
     */
    const crossing = (t, origin, dir) => {
        const o = t * 9;
        const e1x = tris[o + 3] - tris[o];
        const e1y = tris[o + 4] - tris[o + 1];
        const e1z = tris[o + 5] - tris[o + 2];
        const e2x = tris[o + 6] - tris[o];
        const e2y = tris[o + 7] - tris[o + 1];
        const e2z = tris[o + 8] - tris[o + 2];
        const px = dir[1] * e2z - dir[2] * e2y;
        const py = dir[2] * e2x - dir[0] * e2z;
        const pz = dir[0] * e2y - dir[1] * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) {
            return null;
        }
        const inv = 1 / det;
        const sx = origin[0] - tris[o];
        const sy = origin[1] - tris[o + 1];
        const sz = origin[2] - tris[o + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < -WALK_EPSILON || u > 1 + WALK_EPSILON) {
            return null;
        }
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const w = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv;
        if (w < -WALK_EPSILON || u + w > 1 + WALK_EPSILON) {
            return null;
        }
        const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
        return s >= 0 && s <= 1 ? s : null;
    };

    return {
        triangles: total,

        /**
         * The walkable triangles, [ax, ay, az, bx, by, bz, cx, cy, cz] each, in room coordinates (read only: stairs.js
         * finds the flights in them).
         *
         * @returns {Float32Array|number[]}
         */
        corners: () => tris,

        /**
         * The walkable height under a point nearest to a height.
         *
         * @param {number} x Point x.
         * @param {number} z Point z.
         * @param {number} [nearY] Height to be nearest to (default 0: the ground).
         * @param {number} [within] Largest allowed distance from nearY (m).
         * @returns {number|null}
         */
        heightAt(x, z, nearY = 0, within = Infinity) {
            const list = grid.get(`${cellOf(x)},${cellOf(z)}`);
            if (!list || !Number.isFinite(x) || !Number.isFinite(z)) {
                return null;
            }
            const near = Number.isFinite(Number(nearY)) ? Number(nearY) : 0;
            let best = null;
            list.forEach((t) => {
                const y = heightOn(t, x, z);
                if (y !== null && (best === null || Math.abs(y - near) < Math.abs(best - near))) {
                    best = y;
                }
            });
            return best !== null && Math.abs(best - near) <= within ? best : null;
        },

        /**
         * The highest walkable surface under a point at or below a height (landing from flight).
         *
         * @param {number} x Point x.
         * @param {number} z Point z.
         * @param {number} y Height (a surface up to 0.05 m above it still counts).
         * @returns {number|null}
         */
        heightBelow(x, z, y) {
            const list = grid.get(`${cellOf(x)},${cellOf(z)}`);
            if (!list || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(Number(y))) {
                return null;
            }
            let best = null;
            list.forEach((t) => {
                const h = heightOn(t, x, z);
                if (h !== null && h <= Number(y) + 0.05 && (best === null || h > best)) {
                    best = h;
                }
            });
            return best;
        },

        /**
         * The first walkable surface a downward segment crosses.
         *
         * @param {Object} a Start (THREE.Vector3).
         * @param {Object} b End (THREE.Vector3).
         * @returns {Object|null} {point: THREE.Vector3, distance}
         */
        intersectSegment(a, b) {
            const dir = [b.x - a.x, b.y - a.y, b.z - a.z];
            if (dir[1] >= 0) {
                // Only landing from above counts.
                return null;
            }
            stamp = (stamp + 1) % 4294967295 || 1;
            const origin = [a.x, a.y, a.z];
            let best = null;
            for (let ix = cellOf(Math.min(a.x, b.x)); ix <= cellOf(Math.max(a.x, b.x)); ix++) {
                for (let iz = cellOf(Math.min(a.z, b.z)); iz <= cellOf(Math.max(a.z, b.z)); iz++) {
                    for (const t of grid.get(`${ix},${iz}`) || []) {
                        if (stamps[t] === stamp) {
                            continue;
                        }
                        stamps[t] = stamp;
                        const s = crossing(t, origin, dir);
                        if (s !== null && (best === null || s < best)) {
                            best = s;
                        }
                    }
                }
            }
            if (best === null) {
                return null;
            }
            const length = Math.hypot(dir[0], dir[1], dir[2]);
            return {
                point: new THREE.Vector3(a.x + dir[0] * best, a.y + dir[1] * best, a.z + dir[2] * best),
                distance: best * length,
            };
        },

        /**
         * The first walkable surface a ray meets (a click or a tap on the floor).
         *
         * @param {Object} ray THREE.Ray.
         * @param {number} [far] How far to look (m).
         * @returns {Object|null} {point: THREE.Vector3, distance}
         */
        raycast(ray, far = Infinity) {
            raycaster.ray.copy(ray);
            raycaster.near = 0;
            raycaster.far = far;
            const hits = raycaster.intersectObjects(meshes, false);
            for (const hit of hits) {
                if (!hit.face) {
                    continue;
                }
                const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
                if (Math.abs(normal.y) >= minny) {
                    return {point: hit.point.clone(), distance: hit.distance};
                }
            }
            return null;
        },

        /**
         * The box on the ground (x and z) of the walkable floor between two heights: one floor of the room (the room
         * editor frames its views on it).
         *
         * @param {number} lo Lowest height of a triangle's middle.
         * @param {number} hi Highest.
         * @returns {Object|null} {min: [x, z], max: [x, z]}, or null when no floor is there.
         */
        extent(lo, hi) {
            const box = {min: [Infinity, Infinity], max: [-Infinity, -Infinity]};
            for (let o = 0; o < tris.length; o += 9) {
                const y = (tris[o + 1] + tris[o + 4] + tris[o + 7]) / 3;
                if (y < lo || y > hi) {
                    continue;
                }
                for (let k = 0; k < 9; k += 3) {
                    box.min[0] = Math.min(box.min[0], tris[o + k]);
                    box.max[0] = Math.max(box.max[0], tris[o + k]);
                    box.min[1] = Math.min(box.min[1], tris[o + k + 2]);
                    box.max[1] = Math.max(box.max[1], tris[o + k + 2]);
                }
            }
            return box.min[0] === Infinity ? null : box;
        },

        /** Release the mesh. */
        dispose() {
            meshes.forEach((mesh) => mesh.geometry.dispose());
            material.dispose();
            grid.clear();
        },
    };
};

/**
 * Load the walk mesh of a pack room (env.walk: its URL) into result.walk.
 *
 * A room without one, or one that fails to load or has no walkable triangle, gets no walk API and
 * keeps the flat floor at y = 0.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env The pack environment.
 * @param {Object} loader A GLTFLoader.
 * @param {Object} result The environment built so far.
 * @param {Object} options buildEnvironment's options (onWalkError(error) is told of a failed load).
 * @returns {Promise<Object>|Object} the result
 */
const addWalk = (THREE, env, loader, result, options) => {
    if (typeof env.walk !== 'string' || env.walk === '') {
        return result;
    }
    return loader.loadAsync(env.walk).then((gltf) => {
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        const walk = root ? createWalk(THREE, root) : null;
        if (walk) {
            result.walk = walk;
        }
        return result;
    }).catch((error) => {
        if (typeof options.onWalkError === 'function') {
            options.onWalkError(error);
        }
        return result;
    });
};

/**
 * Build the environment of a vrroom-scene/1 document.
 *
 * The result is {group, bounds, background, ceiling, shell}: the group holds the lights and the
 * shell; ceiling is the ceiling mesh or null; shell lists the floor, wall and ceiling meshes (or
 * the uploaded model) that augmented and mixed reality hide. A panorama also has panorama: the
 * photo sphere (never a pick target or an obstacle), zero bounds and an empty shell. A pack room
 * whose environment names a walk mesh (env.walk, its URL) also has walk: the walk API (createWalk).
 *
 * Options: textureloader (THREE.TextureLoader for the photo), maxTextureSize (the renderer's),
 * phone (bool, default: detected).
 *
 * A model or pack room also has model (its scene) and animations (its clips), used by createRoomLife.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} environment The scene's environment.
 * @param {Object} loader A GLTFLoader (used for model environments).
 * @param {Function|null} resolveUrl fileref → URL or null; default: the file reference's url.
 * @param {Object} [options] Options.
 * @returns {Promise<Object>} {group, bounds, background, ceiling, shell, panorama?, walk?}
 */
export const buildEnvironment = (THREE, environment, loader, resolveUrl = null, options = {}) => {
    const env = environment || {};
    if (env.type === 'panorama') {
        return buildPanorama(THREE, env, resolveUrl, options || {});
    }
    const group = new THREE.Group();
    group.name = 'vrroom-environment';
    addLights(THREE, env.lights, group, env);
    const background = colour(THREE, env.sky, '#20242a');
    const shell = [];
    // The sun or moon that the fog leaves out (skydisc.js).
    const disc = discOf(env);
    const addDisc = (model) => disc && group.add(createSkyDisc(THREE, disc, model));
    let url = null;
    if (env.type === 'model' && env.file) {
        url = resolveUrl ? resolveUrl(env.file) : (env.file.url || null);
    } else if (env.type === 'pack') {
        // A room from a room pack: the launch config (or the editor's environment list) gives its URL.
        // Without one the pack is not installed, and the caller falls back to a plain hall sized from
        // env.bounds.
        const ref = {kind: 'pack', pack: env.pack, room: env.room, url: env.url || null};
        url = resolveUrl ? resolveUrl(ref) : ref.url;
        if (!url) {
            return Promise.reject(new Error(`Room ${env.pack}/${env.room} is not installed on this site.`));
        }
    }

    if (url) {
        return loader.loadAsync(url).then((gltf) => {
            const model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
            if (model) {
                model.name = 'vrroom-environment-model';
                addShell(model, group, shell);
                // Walking, the gaze and every pointer cast rays at the room all the time.
                quicken(model);
            }
            addDisc(model);
            let bounds = readBounds(env.bounds);
            if (!bounds && model) {
                const box = new THREE.Box3().setFromObject(model);
                bounds = {min: [box.min.x, 0, box.min.z], max: [box.max.x, 0, box.max.z]};
            }
            if (!bounds) {
                bounds = {min: [-6, 0, -6], max: [6, 0, 6]};
            }
            const result = {group: group, bounds: bounds, background: background, ceiling: null, shell: shell};
            // The model and its animation clips, for the room's life (createRoomLife).
            result.model = model || null;
            result.animations = Array.isArray(gltf.animations) ? gltf.animations : [];
            return env.type === 'pack' ? addWalk(THREE, env, loader, result, options || {}) : result;
        });
    }

    const shape = env.shape || {kind: 'hall'};
    let ceiling = null;
    if (shape.kind === 'courtyard') {
        buildCourtyard(THREE, shape, group, shell);
    } else {
        ceiling = buildHall(THREE, shape, group, shell);
    }
    addDisc(null);
    let bounds = readBounds(env.bounds);
    if (!bounds) {
        if (shape.kind === 'courtyard') {
            const r = num(shape.radius, 14) - 1;
            bounds = {min: [-r, 0, -r], max: [r, 0, r]};
        } else {
            const hw = num(shape.width, 12) / 2;
            const hl = num(shape.length, 30) / 2;
            bounds = {min: [-hw, 0, -hl], max: [hw, 0, hl]};
        }
    }
    return Promise.resolve({group: group, bounds: bounds, background: background, ceiling: ceiling, shell: shell});
};

/**
 * The URL of a file in a pack room's folder, beside its room.glb (env.url), such as the ambient
 * sound or the environment picture. An absolute URL (or a site path) is used as it is.
 *
 * @param {Object} env The scene's environment (env.url: the room model's URL).
 * @param {string} name File name, relative to the room's folder, or a URL.
 * @returns {string|null}
 */
export const roomFileUrl = (env, name) => {
    if (typeof name !== 'string' || name === '') {
        return null;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(name) || name.charAt(0) === '/') {
        return name;
    }
    const base = env && typeof env.url === 'string' && env.url !== '' ? env.url : null;
    if (!base) {
        return null;
    }
    try {
        const url = new URL(base, window.location.href);
        // Without slash arguments the file path is the "file" parameter: replace its last part.
        const file = url.searchParams.get('file');
        if (file) {
            url.searchParams.set('file', file.replace(/[^/]*$/, name));
            return url.href;
        }
        return new URL(name, url).href;
    } catch (e) {
        return null;
    }
};

/** Names of clock hand nodes (the glTF node name, kept in userData.name by GLTFLoader). */
const CLOCK_HAND = /^clock:(hour|minute|second)(:.+)?$/;

/**
 * A room's life: its loop:* animation clips play, looping, and its clock hands show the time.
 *
 * A clock hand points up (+Y) at 12:00 with the dial facing +Z in its own frame; it keeps its
 * loaded rotation q0 and turns to q0 · rotZ(−angle), updated once a second from the device's time.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|null} environment The built environment (model, animations).
 * @param {Function} [reduced] Whether less movement is asked for: the loops stand still at their first picture.
 * Doors (the room's doors entry) are clips too: time 0 closed, the end open; untouched, a door stays in its rest pose
 * (open). door() moves one, for a cut scene.
 *
 * @returns {Object} {update(dt), door(clip, how, seconds), dispose()}
 */
export const createRoomLife = (THREE, environment, reduced = () => false) => {
    const model = environment && environment.model ? environment.model : null;
    const clips = environment && Array.isArray(environment.animations) ? environment.animations : [];
    let mixer = null;
    const turning = [];
    const loops = model ? clips.filter((clip) => clip && typeof clip.name === 'string' && clip.name.indexOf('loop:') === 0) : [];
    if (loops.length) {
        mixer = new THREE.AnimationMixer(model);
        loops.forEach((clip) => {
            const action = mixer.clipAction(clip);
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.play();
            turning.push(action);
        });
    }
    const hands = [];
    if (model) {
        model.traverse((node) => {
            const name = node.userData ? node.userData.name : null;
            const match = typeof name === 'string' ? CLOCK_HAND.exec(name) : null;
            if (match) {
                hands.push({node: node, unit: match[1], q0: node.quaternion.clone()});
            }
        });
    }
    const axis = new THREE.Vector3(0, 0, 1);
    const turn = new THREE.Quaternion();
    let clock = 0;

    /** Turn the hands to the time now. */
    const showTime = () => {
        const now = new Date();
        const seconds = now.getSeconds();
        const minutes = now.getMinutes() + seconds / 60;
        const fraction = {
            hour: ((now.getHours() % 12) + minutes / 60) / 12,
            minute: minutes / 60,
            second: seconds / 60,
        };
        hands.forEach((hand) => {
            turn.setFromAxisAngle(axis, -fraction[hand.unit] * 2 * Math.PI);
            hand.node.quaternion.copy(hand.q0).multiply(turn);
        });
    };
    if (hands.length) {
        showTime();
    }

    return {
        /**
         * Advance the animations; move the hands once a second.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
            if (mixer) {
                // Less movement: they stand still at their first picture. What the story moves (door()) goes on.
                const still = reduced();
                turning.forEach((action) => {
                    action.paused = still;
                    action.time = still ? 0 : action.time;
                });
                mixer.update(step);
            }
            if (hands.length) {
                clock += step;
                if (clock >= 1) {
                    clock = 0;
                    showTime();
                }
            }
        },

        /**
         * Move a door: 'close' shuts it at once and holds it shut, 'open' plays it open from shut over the seconds
         * given, 'shut' plays it shut, 'rest' lets it go back to its rest pose (open).
         *
         * @param {string} name The door's clip.
         * @param {string} how 'close', 'open', 'shut' or 'rest'.
         * @param {number} seconds How long opening or shutting takes.
         * @returns {boolean} whether the room has that clip
         */
        door(name, how, seconds) {
            const clip = model ? clips.find((c) => c && c.name === name) : null;
            if (!clip) {
                return false;
            }
            if (!mixer) {
                mixer = new THREE.AnimationMixer(model);
            }
            const action = mixer.clipAction(clip);
            if (how === 'rest') {
                action.stop();
                return true;
            }
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
            const length = Math.max(0.1, Number(seconds) || clip.duration);
            action.reset();
            if (how === 'close') {
                action.time = 0;
                action.timeScale = 0;
            } else if (how === 'open') {
                action.time = 0;
                action.timeScale = clip.duration / length;
            } else {
                action.time = clip.duration;
                action.timeScale = -clip.duration / length;
            }
            action.play();
            return true;
        },

        /** Stop the animations. */
        dispose() {
            if (mixer) {
                mixer.stopAllAction();
                mixer.uncacheRoot(model);
                mixer = null;
            }
            hands.length = 0;
        },
    };
};

/** Seconds the ambient sound takes to fade in and out. */
const AMBIENT_FADE = 0.8;

/**
 * Decode sound data. The callback form also works in older Safari, whose decodeAudioData returns no
 * promise.
 *
 * @param {AudioContext} ctx Audio context.
 * @param {ArrayBuffer} buffer Encoded sound.
 * @returns {Promise} Resolves with the AudioBuffer.
 */
export const decodeAudio = (ctx, buffer) => new Promise((resolve, reject) => {
    const result = ctx.decodeAudioData(buffer, resolve, reject);
    if (result && typeof result.catch === 'function') {
        result.catch(reject);
    }
});

/**
 * Where a room's ambient sound goes when voices are heard (ducked: to half) or not, and how fast: down in 0.3 s so the
 * first words are clear, back up over 1 s so the room does not jump in between sentences.
 *
 * @param {number} gain The room's level, 0 to 1.
 * @param {boolean} ducked Whether a voice I hear is speaking.
 * @returns {Object} {value, seconds}
 */
export const duckLevel = (gain, ducked) => ({value: ducked ? gain / 2 : gain, seconds: ducked ? 0.3 : 1});

/**
 * A room's looping ambient sound. The file is fetched at once; it is decoded and starts only after
 * the first click, tap or key in the room (browsers allow sound only then), through the sound
 * module's master gain, so the HUD's sound button mutes it too. A file the browser cannot decode
 * leaves the room silent, with no message.
 *
 * Options: target (the element whose first gesture starts it; default the document), sound (the
 * sound module: {prime, isPrimed, audioOutput}).
 *
 * @param {string} url The sound file.
 * @param {number} gain 0 to 1.
 * @param {Object} options Options.
 * @returns {Object} {duck(on), dispose()}
 */
export const createAmbient = (url, gain, options = {}) => {
    const sound = options.sound || null;
    const target = options.target || document;
    const events = ['pointerdown', 'keydown', 'touchend', 'click'];
    let disposed = false;
    let source = null;
    let level = null;
    let ongesture = null;
    if (!sound || typeof window.fetch !== 'function') {
        return {duck: () => null, dispose: () => null};
    }
    let ducked = false;
    const data = window.fetch(url, {credentials: 'same-origin'})
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null);
    const gesture = new Promise((resolve) => {
        if (sound.isPrimed()) {
            resolve();
            return;
        }
        ongesture = () => {
            events.forEach((type) => target.removeEventListener(type, ongesture, true));
            ongesture = null;
            sound.prime();
            resolve();
        };
        events.forEach((type) => target.addEventListener(type, ongesture, true));
    });
    let out = null;
    Promise.all([data, gesture]).then(([buffer]) => {
        out = disposed || !buffer ? null : sound.audioOutput();
        if (!out) {
            return null;
        }
        return decodeAudio(out.context, buffer);
    }).then((decoded) => {
        if (!decoded || !out || disposed) {
            return undefined;
        }
        const ctx = out.context;
        source = ctx.createBufferSource();
        source.buffer = decoded;
        source.loop = true;
        level = ctx.createGain();
        level.gain.setValueAtTime(0.0001, ctx.currentTime);
        level.gain.setTargetAtTime(duckLevel(gain, ducked).value, ctx.currentTime, AMBIENT_FADE / 3);
        source.connect(level);
        level.connect(out.output);
        source.start();
        return undefined;
    }).catch(() => {
        // Not decodable here: the room stays silent.
        source = null;
    });

    return {
        /**
         * Lower the sound to half while a voice I hear is speaking, and bring it back after.
         *
         * @param {boolean} on Whether to duck.
         */
        duck(on) {
            if (!!on === ducked) {
                return;
            }
            ducked = !!on;
            if (level && !disposed) {
                const to = duckLevel(gain, ducked);
                level.gain.cancelScheduledValues(level.context.currentTime);
                level.gain.setValueAtTime(level.gain.value, level.context.currentTime);
                // A target curve reaches about 95% in three time constants.
                level.gain.setTargetAtTime(to.value, level.context.currentTime, to.seconds / 3);
            }
        },

        /** Fade the sound out and stop it. */
        dispose() {
            disposed = true;
            if (ongesture) {
                events.forEach((type) => target.removeEventListener(type, ongesture, true));
                ongesture = null;
            }
            if (source && level) {
                const ctx = level.context;
                const stopping = source;
                const fading = level;
                try {
                    fading.gain.setTargetAtTime(0.0001, ctx.currentTime, AMBIENT_FADE / 4);
                    stopping.stop(ctx.currentTime + AMBIENT_FADE);
                    stopping.onended = () => fading.disconnect();
                } catch (e) {
                    fading.disconnect();
                }
            }
            source = null;
            level = null;
        },
    };
};
