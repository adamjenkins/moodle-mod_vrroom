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
 * The room composer (compose.php): a teacher makes a room from a kit of parts on a 0.5 m grid and names its places,
 * in a 3D view or in an accessible list, and saves it as an ordinary room package (mod_vrroom_composer_save).
 *
 * After every change the meshes are rebuilt (mod_vrroom/composer_parts) and the walk floor worked out the room kit's
 * way (mod_vrroom/composer_walk) from the start: the reached floor is drawn green, floor the start cannot reach is
 * marked amber and listed as a problem in words, and the triangle count and an estimated size are shown as advice.
 * Nothing is refused here: the server checks the composition again and computes the walk floor itself.
 *
 * Saving draws each sign's words on a canvas (the sign's face material), writes the room's GLB
 * (mod_vrroom/composer_glb), takes a 1280x720 preview picture from a three-quarter camera and sends all three.
 *
 * Levels: a level bar (composer-levels) chooses the active level, adds a level above, removes an empty top level and
 * names the active one. Every tool works on the active level; the view hides the levels above it and fades the ones
 * below. The Stairs tool puts a flight on the active level rising to the level above.
 *
 * A room made from an uploaded model (stage 3, DESIGN-room-composer.md "Module contracts, stage 3"): the teacher
 * chooses "Use a 3D model (.glb)" and one of the activity's models, or uploads one with the room editor's upload form.
 * The model is drawn in the view, its bytes are fetched once and read (mod_vrroom/composer_model readGlb()) and its
 * walk floor worked out from the start (modelWalk()); a start the model has no free floor under (or none) goes to the
 * middle of the model's largest connected free floor (mod_vrroom/composer_floor largestFloor(), "Stage 3 follow-ups"
 * 2), and the ready message says where. A click puts a place where the pointer meets the model, on the walk floor below
 * (heightAt()); a screen hangs where the click meets the model, at the hit's height (follow-up 4). The list edits the
 * same places, with a y field (a screen's is its middle's height, never snapped to the floor). The budget shows the
 * model's triangles, draw calls, nodes, largest picture and file size (the server's figures, glb_inspector), each
 * with advice past package_limits::ADVICE; it never stops a save. Saving sends no model (roomglb ''): the server takes
 * the activity's own file. A saved model room reopens from its package's room.glb.
 *
 * Props (stage 4, DESIGN-room-composer.md "Module contracts, stage 4"): when the catalogue lists props (models from the
 * installed room packs, catalogue.props), the palette has a Props group per category. A prop is placed like a chair
 * (a prop with seats turns to the nearest table); the view draws its model, fetched once per key from its url; the
 * seat tool also names a prop's seat points, one seat each; the budget counts each placement's triangles; saving
 * fetches each used prop's .glb once and merges it into room.glb (mod_vrroom/composer_glb mergeGlb()).
 *
 * Page regions (templates/composer_page.mustache): composer-base (the choice of kit or model, composer-modelselect
 * and composer-modelupload), composer-levels, composer-view, composer-palette, composer-list, composer-problems,
 * composer-budget, composer-props, the title input composer-title, and the buttons data-action="composer-save" and
 * "composer-back". The root's data-models carries the activity's models ({models, saved, advice}). Without
 * composer-view this module does nothing.
 *
 * @module     mod_vrroom/composer_app-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';
import Notification from 'core/notification';
import Pending from 'core/pending';
import {getStrings} from 'core/str';
import {buildMeshes, partBox, colourOf} from 'mod_vrroom/composer_parts-lazy';
import {surfaces, obstacles, computeWalk, walkMesh, placeProblems, stairProblems, settleSeats}
    from 'mod_vrroom/composer_walk-lazy';
import {mergeGlb, propMatrix, writeGlb, triangleCount} from 'mod_vrroom/composer_glb-lazy';
import {createPlainView, createView, drawSign, faceSize} from 'mod_vrroom/composer_view-lazy';
import {STEP as WALKSTEP, heightAt, modelPlaceProblems, modelWalk, modelWalkMesh, readGlb} from 'mod_vrroom/composer_model-lazy';
import {largestFloor} from 'mod_vrroom/composer_floor-lazy';
import {DEFAULT_FORM, upload as uploadAsset} from 'mod_vrroom/editor_assets-lazy';
import {plainMessage} from 'mod_vrroom/plainmessage';
import {APPROACH, GRID, LEVELNAMEMOST, MOSTSCREEN, PLACEKINDS, STEP, ZONEHEIGHT, addLevel, applyEdit, changeText,
    chairTurn, copyDoc, defaultName, fieldInput, fieldLabels, fill, flightOf, forward, isModelDoc, levelEmpty, levelLabel,
    levelRules, levelsOf, normaliseYaw, placeFloorY, setPlaceFloorY,
    levelY as levelYOf, placeFloor, placeLevel, placeStairs, propEntry, removeLevel, removeRow, renameLevel,
    render as renderList, setCeiling,
    round3, rowLabel, rows, shown, sizeOf, snap, wallShape,
} from 'mod_vrroom/composer_listview-lazy';

/** The composition's schema. */
const SCHEMA = 'vrroom-composer/1';

/** What a composition's id may be (composer_document::ID_PATTERN). */
const IDPATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** How many changes can be undone. */
const UNDOMOST = 100;

/** How long (ms) after a change the walk floor is worked out again. */
const WALKDELAY = 120;

/** Above this many triangles a room may load slowly on phones (advice only). */
const ADVICETRIANGLES = 100000;

/** A rough size (bytes) of one sign's picture in the GLB, for the estimate. */
const SIGNBYTES = 12000;

/** A seat's height above its floor in a model room (metres), as the kit's chairs. */
const SEATHEIGHT = 0.45;

/** The places a model room offers: all of a kit room's (a screen hangs where the click meets the model, no board). */
const MODELPLACES = PLACEKINDS;

/** How far (m) a screen in a model room hangs in front of the face it was put on. */
const SCREENGAP = 0.02;

/** A face of a model whose normal has |ny| below this is a wall for a screen: it hangs on it, facing out. */
const SCREENWALL = 0.5;

/** The budget's figures of a model, in the order shown: {key, lang string}. */
const FIGURES = [['triangles', 'composerbudgettriangles'], ['drawcalls', 'composerbudgetdrawcalls'],
    ['nodes', 'composerbudgetnodes'], ['texture', 'composerbudgettexture'], ['bytes', 'composerbudgetfile']];

/** The categories of props, in the palette's order (vrroom-props/1). */
const PROPCATEGORIES = ['seating', 'tables', 'storage', 'plants', 'lighting', 'decor', 'equipment'];

/** How close (m, in plan) a seat place must be to a prop's seat point to be that seat. */
const SEATNEAR = 0.05;
/** How near a chair, bench or prop must be to a seat for an unreached seat's message to name it (m). */
const SEATPART = 1.2;

/** Wall heights offered (metres). */
const WALLHEIGHTS = [2.6, 3];

/** The most openings a wall may have (composer_document::MAX_OPENINGS). */
const MOSTOPENINGS = 20;

/** Lang strings (mod_vrroom) the composer uses. */
const STRINGS = [
    'composercanvas', 'composertopdown', 'composerundo', 'composerredo', 'composerundone', 'composerredone',
    'composerpaletteparts', 'composerpaletteplaces', 'composerpalettetools', 'composertoolselect',
    'composerpart_floor', 'composerpart_wall', 'composerpart_counter', 'composerpart_table', 'composerpart_chair',
    'composerpart_bench', 'composerpart_shelf', 'composerpart_sign', 'composerpart_plant', 'composerpart_screen',
    'composerpart_door', 'composerpart_window', 'composerpart_stairs',
    'composerplace_start', 'composerplace_spot', 'composerplace_zone', 'composerplace_seat', 'composerplace_screen',
    'composerplace_pa',
    'composerhintselect', 'composerhintpart', 'composerhintwall', 'composerhintwallnext', 'composerhintopening',
    'composerhintboard', 'composerhintpoint', 'composerhintzone', 'composerhintzonenext', 'composerhintseat',
    'composerhintscreen', 'composerhintstairs',
    'composerfieldx', 'composerfieldz', 'composerfieldrot', 'composerfieldw', 'composerfieldd', 'composerfieldname',
    'composerfieldyaw', 'composerfielditem', 'composerfieldactions', 'composerfieldstyle', 'composerfieldtext',
    'composerfieldheight', 'composerfieldto', 'composerfieldlevel', 'composerstyledefault', 'composeropenings',
    'composeropeningremove', 'composeropeningat',
    'composeradddoor', 'composeraddwindow', 'composertextprompt', 'composernoview',
    'composerlistcaption', 'composerlistempty', 'composerdelete', 'composerdeletenamed', 'composerpropsnone',
    'composerfloorgrown', 'composerfloorinside', 'composermoved', 'composerturned', 'composerwidth', 'composerdepth',
    'composerrenamed', 'composerfaces',
    'composeradded', 'composerremoved', 'composerchanged',
    'composererrorrow', 'composererrorfield', 'composererrornumber', 'composererrorrange', 'composererrorrot',
    'composererrorsize', 'composererrorname', 'composererrornametaken', 'composererroropeningfit',
    'composererroropeningoverlap', 'composererroropeningmost', 'composererrornotwall', 'composererrornoseat',
    'composererrornoscreen', 'composererrorzonesmall', 'composererrorwallshort', 'composererrornolevelabove',
    'composererrorlevelmost', 'composererrorlevelnotempty', 'composererrorlevelname', 'composererrorto',
    'composererrorstairwidth',
    'composerceiling', 'composerceilingflat', 'composerceilingnone', 'composerceilingset', 'composerroof',
    'composerlevels', 'composerleveladd', 'composerlevelremove', 'composerlevelname', 'composerlevelground',
    'composerleveln', 'composerlevelactive', 'composerleveladded', 'composerlevelremoved', 'composerstairsto',
    'composerstairfoot', 'composerstairhead',
    'composerproblemnofloor', 'composerproblemnostart', 'composerproblemstart', 'composerproblemunreached',
    'composerproblemunreachedsome', 'composerproblemplace', 'composerproblemseatunreached',
    'composerproblemseatunreachedpart', 'composerproblemother', 'composernoproblems',
    'composerproblemsheading', 'composerproblemunreachedlevel', 'composerproblemstairlanding',
    'composerproblemstairexact', 'composerproblemstairbadlevels', 'composerproblemstairlandingend',
    'composerbudget', 'composerbudgetheavy', 'composerbudgetlarge', 'composersizekb', 'composersizemb',
    'composersaving', 'composersaved', 'composersavedproblems', 'composersaveerror', 'composeropeneditor',
    'composeruntitled',
    'composerbasekitset', 'composerbasemodelpick', 'composerbasemodelset', 'composerfieldy', 'composermovedy',
    'composermodelchoose', 'composermodelsavedwith', 'composermodelloading', 'composermodelready', 'composermodelfailed',
    'composermodelreadystart', 'composerhintmodelscreen', 'composermodelreadyparts', 'composerproblemunreachedabove',
    'composerproblemunreachedbelow',
    'composermodelproblem', 'composermodelmissed', 'composerhintmodelpoint', 'composerhintmodelseat',
    'composerproblemmodelnone', 'composerproblemmodelloading', 'composerproblemmodelfailed',
    'composerproblemoutsidecontent', 'composerproblemoutsidecontentsome', 'composerproblemoutsidewindow',
    'composerproblemunreadable',
    'composerbudgetheading', 'composerbudgettriangles', 'composerbudgetdrawcalls', 'composerbudgetnodes',
    'composerbudgettexture', 'composerbudgettexturenone', 'composerbudgettextureunknown', 'composerbudgetfile',
    'composerbudgetslow', 'composerbudgetfilelarge', 'composerbudgetadvice', 'composerbudgetbrowser',
    'composerpart_prop', 'composerpaletteprops_seating', 'composerpaletteprops_tables', 'composerpaletteprops_storage',
    'composerpaletteprops_plants', 'composerpaletteprops_lighting', 'composerpaletteprops_decor',
    'composerpaletteprops_equipment', 'composerhintseatprops', 'composererrornoseatprops', 'composererrorpropseatstaken',
    'composererrorpropload',
];

/**
 * The activity's models from the page ({models: [{itemid, filename, url, stats}], saved: {...}|null, advice}), an
 * object or its JSON.
 *
 * @param {Object|string|null} value The page's models.
 * @returns {{models: Array<Object>, saved: Object|null, advice: Object}}
 */
const parseModels = (value) => {
    let data = value;
    if (typeof value === 'string') {
        try {
            data = JSON.parse(value);
        } catch (e) {
            data = null;
        }
    }
    data = data && typeof data === 'object' ? data : {};
    /**
     * Whether a model entry can be used: an item id, a file name and an address.
     *
     * @param {*} m The entry.
     * @returns {boolean}
     */
    const entry = (m) => m && typeof m === 'object' && Number(m.itemid) >= 1 && typeof m.filename === 'string'
        && typeof m.url === 'string';
    return {
        models: (Array.isArray(data.models) ? data.models : []).filter(entry),
        saved: entry(data.saved) ? data.saved : null,
        advice: data.advice && typeof data.advice === 'object' ? data.advice : {},
    };
};

/**
 * The JSON chunk of a GLB, or null.
 *
 * @param {Uint8Array} bytes The file.
 * @returns {Object|null}
 */
const glbJson = (bytes) => {
    try {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67 || view.getUint32(16, true) !== 0x4E4F534A) {
            return null;
        }
        const length = view.getUint32(12, true);
        return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
    } catch (e) {
        return null;
    }
};

/**
 * A model's budget figures worked out in the browser, for a model just uploaded (the server's come with the page):
 * its triangles as read, draw calls and the largest picture as drawn (from the file when it is not drawn), nodes.
 *
 * @param {Uint8Array} bytes The file.
 * @param {Object} read readGlb()'s result.
 * @param {Object|null} drawn The view's setModel() result {texture, drawcalls}, or null.
 * @returns {Object} {triangles, drawcalls, nodes, texture (null: not known), bytes, problem: '', browser: true}
 */
const browserFigures = (bytes, read, drawn) => {
    const json = glbJson(bytes) || {};
    const nodes = Array.isArray(json.nodes) ? json.nodes : [];
    const meshes = Array.isArray(json.meshes) ? json.meshes : [];
    let drawcalls = 0;
    nodes.forEach((node) => {
        const mesh = node && Number.isInteger(node.mesh) ? meshes[node.mesh] : null;
        drawcalls += mesh && Array.isArray(mesh.primitives) ? mesh.primitives.length : 0;
    });
    const positions = read && read.triangles && read.triangles.positions ? read.triangles.positions : [];
    return {
        triangles: Math.floor(positions.length / 9),
        drawcalls: drawn ? drawn.drawcalls : drawcalls,
        nodes: nodes.length,
        texture: drawn ? drawn.texture : null,
        bytes: bytes.byteLength,
        problem: '',
        browser: true,
    };
};

/**
 * The index of the cell of a walk result under a plan point, or -1 off the grid.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
const cellAt = (result, x, z) => {
    if (!result || !Array.isArray(result.origin) || !(result.cell > 0)) {
        return -1;
    }
    const i = Math.floor((x - result.origin[0]) / result.cell + 1e-9);
    const k = Math.floor((z - result.origin[1]) / result.cell + 1e-9);
    return i >= 0 && i < result.cols && k >= 0 && k < result.rows ? k * result.cols + i : -1;
};

/**
 * The free surface (headroom and clearance, whether reached or not) of a cell nearest a height, or its highest
 * when no height is given: where a start can go, since the start decides what is reached.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} c The cell's index.
 * @param {number} [yhint] The height wanted.
 * @returns {number|null}
 */
const freeInCell = (result, c, yhint) => {
    if (c < 0) {
        return null;
    }
    const layers = result.layers || 4;
    let best = null;
    for (let l = 0; l < layers; l++) {
        const s = c * layers + l;
        const h = result.heights[s];
        if (Number(result.free[s]) !== 1 || typeof h !== 'number' || !Number.isFinite(h)) {
            continue;
        }
        if (best === null || (Number.isFinite(yhint) ? Math.abs(h - yhint) < Math.abs(best - yhint) : h > best)) {
            best = h;
        }
    }
    return best;
};

/**
 * The free surface under a plan point nearest a height (freeInCell()).
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} x
 * @param {number} z
 * @param {number} [yhint] The height wanted.
 * @returns {number|null}
 */
const freeHeight = (result, x, z, yhint) => freeInCell(result, cellAt(result, x, z), yhint);

/**
 * The catalogue, from the page's config (an object or its JSON).
 *
 * @param {Object|string} value The config's catalogue.
 * @returns {Object}
 */
const parseCatalogue = (value) => {
    let catalogue = value;
    if (typeof value === 'string') {
        try {
            catalogue = JSON.parse(value);
        } catch (e) {
            catalogue = null;
        }
    }
    if (!catalogue || typeof catalogue !== 'object' || !catalogue.parts || typeof catalogue.parts !== 'object') {
        return {grid: GRID, parts: {}, wall: {}};
    }
    return catalogue;
};

/**
 * A new composition: an 8 x 6 m wooden floor and the start near its front, facing in, under a pale daytime sky.
 *
 * @returns {Object}
 */
export const newDoc = () => ({
    schema: SCHEMA, id: '', title: '', grid: GRID, base: {kind: 'kit'}, levels: [{name: 'ground', y: 0}],
    parts: [{type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 6, rot: 0}],
    // Yaw 0: VR room's visitor looks along -z (facing()), into the room from z 2.
    places: [{kind: 'start', name: 'start', position: [0, 0, 2], yaw: 0}],
    // A light daytime look by default, not a dark void; the teacher can change it.
    sky: '#cfdeea', mood: 'day',
});

/**
 * The composition from the page's config (composer.json of a saved room), or a new one.
 *
 * @param {string|Object|null} value The config's composition.
 * @returns {Object}
 */
export const parseDoc = (value) => {
    let doc = value;
    if (typeof value === 'string' && value !== '') {
        try {
            doc = JSON.parse(value);
        } catch (e) {
            doc = null;
        }
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
        return newDoc();
    }
    const fresh = newDoc();
    return Object.assign(fresh, doc, {
        schema: SCHEMA,
        parts: Array.isArray(doc.parts) ? doc.parts.filter((p) => p && typeof p === 'object') : [],
        places: Array.isArray(doc.places) ? doc.places.filter((p) => p && typeof p === 'object') : [],
        levels: Array.isArray(doc.levels) && doc.levels.length ? doc.levels : fresh.levels,
    });
};

/**
 * An id for a composition from its title ("Mr Tanaka's shop" gives "mr-tanaka-s-shop").
 *
 * @param {string} title The title.
 * @returns {string}
 */
export const idOf = (title) => {
    const id = String(title || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    return IDPATTERN.test(id) ? id : 'room';
};

/**
 * Base64 of bytes.
 *
 * @param {Uint8Array} bytes The bytes.
 * @returns {string}
 */
export const base64 = (bytes) => {
    let text = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        text += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return window.btoa(text);
};

/**
 * The bytes of a blob.
 *
 * @param {Blob|null} blob The blob.
 * @returns {Promise<Uint8Array|null>}
 */
const blobBytes = (blob) => (blob ? blob.arrayBuffer().then((buffer) => new Uint8Array(buffer)) : Promise.resolve(null));

/**
 * A canvas as encoded bytes.
 *
 * @param {HTMLCanvasElement} canvas The canvas.
 * @param {string} mime 'image/png' or 'image/jpeg'.
 * @returns {Promise<Uint8Array|null>}
 */
const canvasBytes = (canvas, mime) => new Promise((resolve) => canvas.toBlob(resolve, mime)).then(blobBytes);

/**
 * A size in bytes for people.
 *
 * @param {number} bytes The size.
 * @param {Object} str Strings.
 * @returns {string}
 */
const sizeText = (bytes, str) => (bytes < 1048576
    ? fill(str.composersizekb, {size: Math.max(1, Math.round(bytes / 1024))})
    : fill(str.composersizemb, {size: shown(bytes / 1048576)}));

/**
 * Start the composer on compose.php.
 *
 * @param {Object} config {cmid, packageid, maxbytes, backurl, editurl}, and optionally composition (JSON or null),
 *     catalogue (object or JSON) and models (object or JSON); without them they are read from the root's
 *     data-composition, data-catalogue and data-models
 */
export const init = (config) => {
    const viewregion = document.querySelector('[data-region="composer-view"]');
    if (!viewregion || !config) {
        return;
    }
    const pending = new Pending('mod_vrroom/composer_app:init');
    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        const str = {};
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        start(viewregion, config, str);
        pending.resolve();
        return null;
    }).catch((error) => {
        pending.resolve();
        Notification.exception(error);
    });
};

/**
 * Run the composer once its strings are loaded.
 *
 * @param {HTMLElement} viewregion The composer-view region.
 * @param {Object} config The page's config.
 * @param {Object} str Strings by key.
 */
const start = (viewregion, config, str) => { // eslint-disable-line complexity
    const root = viewregion.closest('.vrroom-composer') || document.body;
    /**
     * A region of the page, or a detached element when the page lacks it.
     *
     * @param {string} name The region's name.
     * @returns {HTMLElement}
     */
    const region = (name) => root.querySelector(`[data-region="${name}"]`) || document.createElement('div');
    const palette = region('composer-palette');
    const listregion = region('composer-list');
    const problemsregion = region('composer-problems');
    const budgetregion = region('composer-budget');
    const props = region('composer-props');
    const titleinput = root.querySelector('[data-region="composer-title"]');
    const savebutton = root.querySelector('[data-action="composer-save"]');
    const backbutton = root.querySelector('[data-action="composer-back"]');
    // Compose.php gives the catalogue and the composition as data attributes of the root (too large for js_call_amd).
    const catalogue = parseCatalogue(config.catalogue || root.dataset.catalogue || null);
    const grid = Number(catalogue.grid) > 0 ? Number(catalogue.grid) : GRID;
    const maxbytes = Number(config.maxbytes) || 0;

    let doc = parseDoc(config.composition || root.dataset.composition || null);
    if (titleinput) {
        if (doc.title) {
            titleinput.value = doc.title;
        } else {
            doc.title = titleinput.value.trim();
        }
    }
    let savedjson = JSON.stringify(doc);
    let packageid = Number(config.packageid) || 0;
    // The selection: {group: 'part'|'place', index}, or null.
    let selected = null;
    // The palette's tool: 'select', 'part:<type>', 'opening:door'|'opening:window', 'place:<kind>'.
    let tool = 'select';
    // The first click of a wall or a zone: [x, y, z], or null.
    let first = null;
    // The active level: every tool works on it.
    let active = 0;
    const undos = [];
    const redos = [];
    let meshes = [];
    let walktimer = null;
    let saving = false;
    // Focus the sign's text field when the props are next drawn (a sign just placed asks for its words).
    let asktext = false;
    // The activity's models (compose.php), and the one drawn: {key ('<itemid>/<filename>'), read (readGlb()), walk
    // (modelWalk() from walkkey, the start it was worked out from), stats (the budget's figures), failed}.
    const modeldata = parseModels(config.models || root.dataset.models || null);
    let model = {key: null, read: null, walk: null, walkkey: null, stats: null, failed: false};
    // Which palette is drawn: 'kit' or 'model'.
    let shownkind = null;
    // Each prop's .glb by its key, fetched once: a promise of its bytes, or of null when it cannot be had.
    const propbytes = new Map();

    // The view's own bar: top-down, undo, redo, and what a click does now.
    const bar = document.createElement('div');
    bar.className = 'vrroom-composer-bar';
    /**
     * A button on the view's bar.
     *
     * @param {string} label Its label.
     * @param {Function} onclick What it does.
     * @returns {HTMLButtonElement}
     */
    const button = (label, onclick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-secondary btn-sm';
        b.textContent = label;
        b.addEventListener('click', onclick);
        bar.appendChild(b);
        return b;
    };
    const topdownbutton = button(str.composertopdown, () => {
        view.setTopDown(!view.isTopDown());
        topdownbutton.setAttribute('aria-pressed', view.isTopDown() ? 'true' : 'false');
    });
    topdownbutton.setAttribute('aria-pressed', 'false');
    const undobutton = button(str.composerundo, () => undo());
    const redobutton = button(str.composerredo, () => redo());
    const hint = document.createElement('p');
    hint.className = 'vrroom-composer-hint small mb-0';
    hint.setAttribute('aria-live', 'polite');
    bar.appendChild(hint);
    viewregion.insertBefore(bar, viewregion.firstChild);

    // The level bar: the template's composer-levels, or one made above the view's bar.
    let levelsregion = root.querySelector('[data-region="composer-levels"]');
    if (!levelsregion) {
        levelsregion = document.createElement('div');
        levelsregion.dataset.region = 'composer-levels';
        bar.insertAdjacentElement('beforebegin', levelsregion);
    }

    // The choice of kit or model, and the model's controls (the template's composer-base).
    const baseregion = root.querySelector('[data-region="composer-base"]');
    const baseradios = baseregion ? Array.from(baseregion.querySelectorAll('input[data-action="composer-base"]')) : [];
    const modelpick = baseregion ? baseregion.querySelector('[data-region="composer-modelpick"]') : null;
    const modelselect = baseregion ? baseregion.querySelector('[data-region="composer-modelselect"]') : null;
    const uploadbutton = baseregion ? baseregion.querySelector('[data-action="composer-modelupload"]') : null;

    // The list's status line, read out after each change.
    const status = document.createElement('div');
    status.className = 'vrroom-composer-status small';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    listregion.appendChild(status);

    // What saving did.
    const savestatus = document.createElement('div');
    savestatus.className = 'vrroom-composer-savestatus small';
    savestatus.setAttribute('role', 'status');
    if (savebutton && savebutton.parentNode) {
        savebutton.insertAdjacentElement('afterend', savestatus);
    } else {
        bar.appendChild(savestatus);
    }

    let view;
    try {
        view = createView(viewregion, {click: (e) => onClick(e), move: (e) => onMove(e), label: str.composercanvas});
    } catch (e) {
        // No WebGL (a browser or a machine that cannot draw 3D): the tools, the levels and the list still work.
        Log.debug(e);
        view = createPlainView(viewregion, {click: (ev) => onClick(ev), label: str.composernoview, centre: () => {
            const b = bounds();
            return [snap((b.min[0] + b.max[0]) / 2, grid), snap((b.min[1] + b.max[1]) / 2, grid)];
        }});
    }

    /**
     * Say something in the list's status line.
     *
     * @param {string} text What to say.
     */
    const announce = (text) => {
        status.textContent = '';
        if (text) {
            // A fresh text node, so a repeated message is read out again.
            window.setTimeout(() => {
                status.textContent = text;
            }, 30);
        }
    };

    /**
     * The y of a part's or a place's level.
     *
     * @param {Object} item A part or a place.
     * @returns {number}
     */
    const levelY = (item) => levelYOf(doc, Number(item && item.level) || 0);

    /**
     * The y of the active level.
     *
     * @returns {number}
     */
    const activeY = () => levelYOf(doc, active);

    /**
     * The catalogue entry of a type.
     *
     * @param {string} type The part type.
     * @returns {Object}
     */
    const entryOf = (type) => (Object.prototype.hasOwnProperty.call(catalogue.parts, type) ? catalogue.parts[type] : {});

    /**
     * The catalogue's props (stage 4), those with a key.
     *
     * @returns {Array<Object>} {key, name, category, size, obstacle, seats, triangles, bytes, url}
     */
    const catalogueProps = () => (Array.isArray(catalogue.props) ? catalogue.props : [])
        .filter((p) => p && typeof p.key === 'string' && p.key !== '');

    /**
     * A prop's seat points, those that can be read.
     *
     * @param {Object|null} prop The prop (catalogue.props).
     * @returns {Array<Object>} {position: [x, y, z], yaw} in the prop's own frame
     */
    const propSeats = (prop) => (prop && Array.isArray(prop.seats) ? prop.seats : [])
        .filter((seat) => seat && Array.isArray(seat.position) && seat.position.length === 3
            && seat.position.every((v) => Number.isFinite(Number(v))));

    /**
     * A prop's .glb, fetched from its url once per key (the view draws it; saving merges it into room.glb).
     *
     * @param {string} key The prop's key.
     * @returns {Promise<Uint8Array|null>}
     */
    const propBytes = (key) => {
        if (!propbytes.has(key)) {
            const prop = propEntry(catalogue, key);
            const promise = !prop || !prop.url ? Promise.resolve(null)
                : window.fetch(prop.url, {credentials: 'same-origin'})
                    .then((response) => (response.ok ? response.arrayBuffer() : null))
                    .then((buffer) => (buffer ? new Uint8Array(buffer) : null))
                    .catch((e) => {
                        Log.debug(e);
                        return null;
                    });
            propbytes.set(key, promise);
            // A failed fetch may be tried again later (a save, the next drawing).
            promise.then((bytes) => {
                if (!bytes) {
                    propbytes.delete(key);
                }
                return null;
            }).catch(Log.debug);
        }
        return propbytes.get(key);
    };

    /**
     * The props placed in the composition that the catalogue knows.
     *
     * @param {Object} composition The composition.
     * @returns {Array<{part: Object, index: number, prop: Object}>}
     */
    const placedProps = (composition) => (Array.isArray(composition.parts) ? composition.parts : [])
        .map((part, index) => ({part: part, index: index,
            prop: part && part.type === 'prop' ? propEntry(catalogue, part.prop) : null}))
        .filter((p) => p.prop);

    /**
     * A row's key for the selection.
     *
     * @returns {string|null}
     */
    const selectedKey = () => (selected ? `${selected.group}:${selected.index}` : null);

    /**
     * The row of the selection.
     *
     * @returns {Object|null}
     */
    const selectedRow = () => {
        const key = selectedKey();
        return key ? rows(doc, catalogue).find((r) => r.key === key) || null : null;
    };

    /**
     * The plan extent of the floors, or a default.
     *
     * @returns {{min: number[], max: number[]}}
     */
    const bounds = () => {
        if (isModel()) {
            const b = model.read ? model.read.bounds : null;
            const ok = b && Array.isArray(b.min) && Array.isArray(b.max)
                && [b.min[0], b.min[2], b.max[0], b.max[2]].every(Number.isFinite);
            if (ok) {
                return {min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]]};
            }
            return {min: [-4, -4], max: [4, 4]};
        }
        const list = [];
        try {
            surfaces(doc, catalogue).forEach((surface) => {
                if (surface.kind === 'level' && Array.isArray(surface.rects)) {
                    list.push(...surface.rects);
                } else if (surface.rect) {
                    list.push(surface.rect);
                }
            });
        } catch (e) {
            Log.debug(e);
        }
        if (!list.length) {
            return {min: [-4, -4], max: [4, 4]};
        }
        return {
            min: [Math.min(...list.map((f) => f.min[0])), Math.min(...list.map((f) => f.min[1]))],
            max: [Math.max(...list.map((f) => f.max[0])), Math.max(...list.map((f) => f.max[1]))],
        };
    };

    /**
     * A place's box for picking and outlining.
     *
     * @param {Object} place The place.
     * @returns {{min: number[], max: number[]}}
     */
    const placeBox = (place) => {
        if (place.kind === 'zone') {
            const min = place.min || [0, 0, 0];
            const max = place.max || [0, 0, 0];
            return {min: [min[0], min[1], min[2]], max: [max[0], min[1] + 0.05, max[2]]};
        }
        const p = place.position || [0, 0, 0];
        if (place.kind === 'screen') {
            const size = place.size || [1.6, 0.9];
            const half = Math.max(size[0], 0.1) / 2;
            return {min: [p[0] - half, p[1] - size[1] / 2, p[2] - half], max: [p[0] + half, p[1] + size[1] / 2, p[2] + half]};
        }
        const top = {start: 1.7, pa: 2.4}[place.kind] || 0.3;
        return {min: [p[0] - 0.3, p[1], p[2] - 0.3], max: [p[0] + 0.3, p[1] + top, p[2] + 0.3]};
    };

    /**
     * Pickable boxes of the parts (optionally of some types only, or on one level only). A flight's box is its plan
     * footprint from its foot's level to its head's.
     *
     * @param {string[]|null} types Only these types, or all.
     * @param {number|null} level Only parts on this level, or all.
     * @returns {Array<Object>} {min, max, id}
     */
    const partBoxes = (types = null, level = null) => doc.parts.map((part, index) => {
        if (types && !types.includes(part.type)) {
            return null;
        }
        if (level !== null && (Number(part.level) || 0) !== level) {
            return null;
        }
        let box = null;
        const flight = part.type === 'stairs' ? flightOf(doc, catalogue, part) : null;
        if (flight) {
            box = {min: [flight.min[0], flight.y0, flight.min[1]], max: [flight.max[0], flight.y1, flight.max[1]]};
        } else {
            try {
                box = partBox(part, catalogue, levelY(part), doc);
            } catch (e) {
                Log.debug(e);
            }
        }
        return box ? {min: box.min, max: box.max, id: index} : null;
    }).filter(Boolean);

    /**
     * Pickable boxes of the places (optionally on one level only).
     *
     * @param {number|null} level Only places on this level, or all.
     * @returns {Array<Object>} {min, max, id}
     */
    const placeBoxes = (level = null) => doc.places.map((place, index) => (level === null || placeLevel(doc, place) === level
        ? Object.assign(placeBox(place), {id: index}) : null)).filter(Boolean);

    /**
     * Replace the composition with a changed one, keeping the old one to undo.
     *
     * @param {Object|string} next The new composition, or an error key (shown, nothing changes).
     * @param {string|Function} [message] What to announce, or a function of the new composition giving it.
     * @returns {boolean} Whether it changed.
     */
    const commit = (next, message = '') => {
        if (typeof next === 'string') {
            announce(str[next] || next);
            return false;
        }
        undos.push(JSON.stringify(doc));
        if (undos.length > UNDOMOST) {
            undos.shift();
        }
        redos.length = 0;
        doc = next;
        keepSelection();
        refresh();
        announce(typeof message === 'function' ? message(doc) : message);
        return true;
    };

    /**
     * Drop a selection that no longer exists.
     */
    const keepSelection = () => {
        if (selected) {
            const list = selected.group === 'part' ? doc.parts : doc.places;
            if (!list[selected.index]) {
                selected = null;
            }
        }
    };

    /**
     * Undo the last change.
     */
    const undo = () => {
        if (!undos.length) {
            return;
        }
        redos.push(JSON.stringify(doc));
        doc = JSON.parse(undos.pop());
        keepSelection();
        refresh();
        announce(str.composerundone);
    };

    /**
     * Redo the last undone change.
     */
    const redo = () => {
        if (!redos.length) {
            return;
        }
        undos.push(JSON.stringify(doc));
        doc = JSON.parse(redos.pop());
        keepSelection();
        refresh();
        announce(str.composerredone);
    };

    /**
     * Edit one field of a row (list view, props panel, keys), announcing where it went.
     *
     * @param {string} key The row's key.
     * @param {string} field The field.
     * @param {*} value The new value.
     * @param {HTMLInputElement} [input] The field typed into: put back as it was when the value is refused.
     */
    const edit = (key, field, value, input = null) => {
        const next = applyEdit(doc, key, field, value, catalogue);
        const placed = /^place:(\d+)$/.exec(key);
        const moved = typeof next !== 'string' && placed ? next.places[Number(placed[1])] : null;
        if (moved && moved.kind !== 'screen' && isModel() && ['x', 'y', 'z'].includes(field)) {
            // In a model room a place stands on the walk floor: the height typed is where to look for it. A screen
            // hangs where it is put, at the height given.
            snapPlace(moved, field === 'y' ? Number(String(value).replace(',', '.')) : NaN);
        }
        if (typeof next === 'string') {
            announce(str[next] || next);
            if (input) {
                const row = rows(doc, catalogue).find((r) => r.key === key);
                if (!row) {
                    input.value = '';
                } else {
                    input.value = field === 'name' ? row.values.name : shown(row.values[field]);
                }
            }
            return;
        }
        commit(next, (after) => {
            const row = rows(after, catalogue).find((r) => r.key === key);
            return row ? changeText(row, field, str, after) : '';
        });
    };

    /**
     * Remove a row's part or place.
     *
     * @param {string} key The row's key.
     */
    const remove = (key) => {
        const row = rows(doc, catalogue).find((r) => r.key === key);
        const next = removeRow(doc, key);
        if (typeof next !== 'string' && selectedKey() === key) {
            selected = null;
        } else if (typeof next !== 'string' && selected && row && selected.group === row.group && selected.index > row.index) {
            selected = {group: selected.group, index: selected.index - 1};
        }
        commit(next, row ? fill(str.composerremoved, {name: rowLabel(row, str)}) : '');
    };

    /**
     * Select a row (from the list, or a click in the view).
     *
     * @param {string|null} key The row's key, or null for nothing.
     */
    const select = (key) => {
        const m = /^(part|place):(\d+)$/.exec(String(key || ''));
        selected = m ? {group: m[1], index: Number(m[2])} : null;
        keepSelection();
        // A row on another level (chosen in the list) makes that level the active one.
        const row = selectedRow();
        if (row && row.level !== active && row.level < levelsOf(doc).length) {
            chooseLevel(row.level, false);
        }
        drawSelection();
        drawList();
        drawProps();
    };

    /**
     * Announce what was added, and select it.
     *
     * @param {Object} next The composition with the new thing at the end of its list.
     * @param {string} group 'part' or 'place'.
     */
    const add = (next, group) => {
        const index = (group === 'part' ? next.parts : next.places).length - 1;
        selected = {group: group, index: index};
        commit(next, (after) => {
            const row = rows(after, catalogue).find((r) => r.key === `${group}:${index}`);
            return row ? fill(str.composeradded, {name: rowLabel(row, str), x: shown(row.values.x), z: shown(row.values.z)})
                : '';
        });
    };

    /**
     * A new part of a type at a point, with its catalogue sizes.
     *
     * @param {string} type The type.
     * @param {number} x Centre x.
     * @param {number} z Centre z.
     * @param {number} rot 0, 90, 180 or 270.
     * @returns {Object}
     */
    const newPart = (type, x, z, rot = 0) => {
        const entry = entryOf(type);
        const part = {type: type, level: active, x: round3(x), z: round3(z), rot: rot};
        const resizable = Array.isArray(entry.resizable) ? entry.resizable : [];
        if (resizable.includes('w')) {
            part.w = sizeOf(catalogue, part, 'w');
        }
        if (resizable.includes('d')) {
            part.d = sizeOf(catalogue, part, 'd');
        }
        if (type === 'sign') {
            part.text = '';
        }
        return part;
    };

    /**
     * The quarter turn that faces a point toward the camera.
     *
     * @param {number} x Plan x.
     * @param {number} z Plan z.
     * @returns {number}
     */
    const facingCamera = (x, z) => {
        const cam = view.cameraPosition();
        const yaw = Math.atan2(cam[0] - x, cam[2] - z) * 180 / Math.PI;
        return ((Math.round(yaw / 90) * 90) % 360 + 360) % 360;
    };

    /**
     * Place a sign or a screen board: against the face of a clicked wall on the camera's side, facing the camera,
     * or on the floor facing the camera.
     *
     * @param {string} type 'sign' or 'screen'.
     * @param {MouseEvent} e The click.
     */
    const placeBoard = (type, e) => {
        const hit = view.hitBoxes(e, partBoxes(['wall'], active));
        const depth = (entryOf(type).size || [1, 1, 0.05])[2];
        const thickness = Number((catalogue.wall || {}).thickness) || 0.15;
        const next = copyDoc(doc);
        if (hit) {
            const shape = wallShape(doc.parts[hit.id]);
            const cam = view.cameraPosition();
            const gap = thickness / 2 + depth / 2 + 0.005;
            const half = shape.length / 2;
            let part;
            if (shape.rot === 0 || shape.rot === 180) {
                const side = cam[2] >= shape.z ? 1 : -1;
                const x = Math.min(shape.x + half, Math.max(shape.x - half, snap(hit.point[0], STEP)));
                part = newPart(type, x, shape.z + side * gap, side > 0 ? 0 : 180);
            } else {
                const side = cam[0] >= shape.x ? 1 : -1;
                const z = Math.min(shape.z + half, Math.max(shape.z - half, snap(hit.point[2], STEP)));
                part = newPart(type, shape.x + side * gap, z, side > 0 ? 90 : 270);
            }
            next.parts.push(part);
        } else {
            const ground = view.groundPoint(e, activeY());
            if (!ground) {
                return;
            }
            const x = snap(ground[0], grid);
            const z = snap(ground[2], grid);
            next.parts.push(newPart(type, x, z, facingCamera(x, z)));
        }
        asktext = type === 'sign';
        add(next, 'part');
    };

    /**
     * Put a door or a window in a clicked wall, centred where it was clicked.
     *
     * @param {string} kind 'door' or 'window'.
     * @param {MouseEvent} e The click.
     */
    const placeOpening = (kind, e) => {
        const hit = view.hitBoxes(e, partBoxes(['wall'], active));
        if (!hit) {
            announce(str.composererrornotwall);
            return;
        }
        const wall = doc.parts[hit.id];
        const shape = wallShape(wall);
        const width = Number(((catalogue.wall || {})[kind] || {}).width) || (kind === 'door' ? 0.9 : 1.2);
        if (shape.length < width) {
            announce(str.composererroropeningfit);
            return;
        }
        const openings = Array.isArray(wall.openings) ? wall.openings : [];
        if (openings.length >= MOSTOPENINGS) {
            announce(str.composererroropeningmost);
            return;
        }
        const along = shape.rot === 0 || shape.rot === 180 ? Math.abs(hit.point[0] - wall.x1) : Math.abs(hit.point[2] - wall.z1);
        const at = Math.min(shape.length - width / 2, Math.max(width / 2, snap(along, STEP)));
        const widths = {door: Number(((catalogue.wall || {}).door || {}).width) || 0.9,
            window: Number(((catalogue.wall || {}).window || {}).width) || 1.2};
        if (openings.some((o) => Math.abs(o.at - at) < (width + (widths[o.kind] || 1)) / 2 - 1e-6)) {
            announce(str.composererroropeningoverlap);
            return;
        }
        const next = copyDoc(doc);
        next.parts[hit.id].openings = openings.concat([{kind: kind, at: round3(at)}]);
        selected = {group: 'part', index: hit.id};
        commit(next, fill(str.composerchanged, {name: rowLabel(rows(next, catalogue).find((r) => r.key === `part:${hit.id}`),
            str)}));
    };

    /**
     * Name one seat point of a prop as a seat: the free seat point (none already named there) nearest to where the
     * click met the prop, facing the prop's rot plus the point's yaw, with its approach point in front, just past the
     * prop's box.
     *
     * @param {Object} part The prop part.
     * @param {Object} prop Its catalogue entry.
     * @param {number[]} point Where the click met it [x, y, z].
     */
    const placePropSeat = (part, prop, point) => {
        const y = levelY(part);
        const rot = Number(part.rot) || 0;
        const [c, s] = [Math.cos(rot * Math.PI / 180), Math.sin(rot * Math.PI / 180)];
        const [w, , d] = (Array.isArray(prop.size) ? prop.size : [0.5, 1, 0.5]).map((v) => Number(v) || 0.5);
        const taken = doc.places.filter((p) => p && p.kind === 'seat' && Array.isArray(p.position));
        const seats = propSeats(prop).map((seat) => {
            const [lx, ly, lz] = seat.position.map(Number);
            const x = Number(part.x) + lx * c + lz * s;
            const z = Number(part.z) - lx * s + lz * c;
            const local = (Number(seat.yaw) || 0) * Math.PI / 180;
            const [dx, dz] = [Math.sin(local), Math.cos(local)];
            // How far from the seat point, facing out, to the edge of the prop's box (in its own frame).
            const exits = [];
            if (Math.abs(dx) > 1e-9) {
                exits.push(((dx > 0 ? w / 2 : -w / 2) - lx) / dx);
            }
            if (Math.abs(dz) > 1e-9) {
                exits.push(((dz > 0 ? d / 2 : -d / 2) - lz) / dz);
            }
            const out = Math.max(0, Math.min(...exits));
            return {x: x, y: y + ly, z: z, yaw: normaliseYaw(rot + (Number(seat.yaw) || 0)), reach: out + APPROACH};
        }).filter((seat) => !taken.some((p) => Math.abs(Number(p.position[0]) - seat.x) < SEATNEAR
            && Math.abs(Number(p.position[2]) - seat.z) < SEATNEAR && Math.abs(Number(p.position[1]) - seat.y) < 0.5));
        if (!seats.length) {
            announce(str.composererrorpropseatstaken);
            return;
        }
        seats.sort((a, b) => Math.hypot(a.x - point[0], a.z - point[2]) - Math.hypot(b.x - point[0], b.z - point[2]));
        const seat = seats[0];
        const [fx, fz] = forward(seat.yaw);
        const next = copyDoc(doc);
        next.places.push({kind: 'seat', name: defaultName(doc, 'seat'),
            position: [round3(seat.x), round3(seat.y), round3(seat.z)], yaw: seat.yaw,
            approach: [round3(seat.x + fx * seat.reach), y, round3(seat.z + fz * seat.reach)]});
        add(next, 'place');
    };

    /**
     * Name a chair or a bench as a seat: at its seat height, facing its front, with the approach point in front. A
     * prop with seat points gets one of them (placePropSeat()).
     *
     * @param {MouseEvent} e The click.
     */
    const placeSeat = (e) => {
        const boxes = partBoxes(['chair', 'bench', 'prop'], active).filter((b) => doc.parts[b.id].type !== 'prop'
            || propSeats(propEntry(catalogue, doc.parts[b.id].prop)).length);
        const hit = view.hitBoxes(e, boxes);
        if (!hit) {
            announce(catalogueProps().some((p) => propSeats(p).length) ? str.composererrornoseatprops
                : str.composererrornoseat);
            return;
        }
        if (doc.parts[hit.id].type === 'prop') {
            placePropSeat(doc.parts[hit.id], propEntry(catalogue, doc.parts[hit.id].prop), hit.point);
            return;
        }
        const part = doc.parts[hit.id];
        const y = levelY(part);
        const yaw = Number(part.rot) || 0;
        const [fx, fz] = forward(yaw);
        const reach = sizeOf(catalogue, part, 'd') / 2 + APPROACH;
        const next = copyDoc(doc);
        next.places.push({kind: 'seat', name: defaultName(doc, 'seat'),
            position: [round3(part.x), round3(y + (Number(entryOf(part.type).seat) || 0.45)), round3(part.z)], yaw: yaw,
            approach: [round3(part.x + fx * reach), y, round3(part.z + fz * reach)]});
        add(next, 'place');
    };

    /**
     * Name a screen board as a screen: 2 mm in front of its face, its size.
     *
     * @param {MouseEvent} e The click.
     */
    const placeScreen = (e) => {
        const hit = view.hitBoxes(e, partBoxes(['screen'], active));
        if (!hit) {
            announce(str.composererrornoscreen);
            return;
        }
        const part = doc.parts[hit.id];
        const entry = entryOf('screen');
        const size = entry.size || [1.6, 0.9, 0.05];
        const yaw = Number(part.rot) || 0;
        const [fx, fz] = forward(yaw);
        const gap = size[2] / 2 + 0.002;
        const next = copyDoc(doc);
        next.places.push({kind: 'screen', name: defaultName(doc, 'screen'),
            position: [round3(part.x + fx * gap), round3(levelY(part) + (Number(entry.centre) || 1.6)), round3(part.z + fz * gap)],
            yaw: yaw, size: [Math.min(MOSTSCREEN, sizeOf(catalogue, part, 'w')), size[1]]});
        add(next, 'place');
    };

    /**
     * Whether the room is made from an uploaded model.
     *
     * @returns {boolean}
     */
    const isModel = () => isModelDoc(doc);

    /**
     * The key of a model ('<itemid>/<filename>'), or null.
     *
     * @param {Object|null} asset {itemid, filename}
     * @returns {string|null}
     */
    const assetKey = (asset) => (asset && Number(asset.itemid) >= 1 && typeof asset.filename === 'string' && asset.filename
        ? `${Number(asset.itemid)}/${asset.filename}` : null);

    /**
     * The key of the composition's model, or null (a kit room, or no model chosen yet).
     *
     * @returns {string|null}
     */
    const docKey = () => (isModel() ? assetKey(doc.base.asset) : null);

    /**
     * One of the activity's models by its key.
     *
     * @param {string|null} key The key.
     * @returns {Object|null} {itemid, filename, url, stats}
     */
    const modelEntry = (key) => modeldata.models.find((m) => assetKey(m) === key) || null;

    /**
     * The saved room's own model (its package's room.glb) when it was made from this key's model.
     *
     * @param {string|null} key The key.
     * @returns {Object|null} {itemid, filename, url, stats}
     */
    const savedEntry = (key) => (key && modeldata.saved && assetKey(modeldata.saved) === key ? modeldata.saved : null);

    /**
     * The model's walk floor from the start as it is now (worked out again only when the start has moved).
     *
     * @returns {Object|null} modelWalk()'s result, or null before the model is read
     */
    /**
     * An area or a size for the teacher's text: whole square metres or metres ("about 79", not "about 79.46").
     *
     * @param {number} v
     * @returns {string}
     */
    const about = (v) => String(Math.round(v));

    /**
     * A coordinate or a height for the teacher's text, to a tenth of a metre.
     *
     * @param {number} v
     * @returns {string}
     */
    const near = (v) => String(Math.round(v * 10) / 10);

    /**
     * The start's height, or null when there is no start.
     *
     * @returns {number|null}
     */
    const startY = () => {
        const start = doc.places.find((p) => p.kind === 'start');
        return start && Array.isArray(start.position) && Number.isFinite(start.position[1]) ? start.position[1] : null;
    };

    const modelResult = () => {
        if (!model.read) {
            return null;
        }
        const start = doc.places.find((p) => p.kind === 'start');
        const position = start && Array.isArray(start.position) ? start.position : null;
        const key = JSON.stringify(position);
        if (model.walkkey !== key) {
            model.walk = modelWalk(model.read, position);
            model.walkkey = key;
        }
        return model.walk;
    };

    /**
     * Put a place of a model room on the walk floor under its floor point (a zone's centre, a seat's approach, else
     * its position), at the surface nearest a height: the start on any free floor (it decides what is reached), the
     * others on reached floor. Where there is none it stays as it is, and the problems say so.
     *
     * @param {Object} place The place (changed in place).
     * @param {number} [hint] The height to look near; its own floor height when not a number.
     */
    const snapPlace = (place, hint = NaN) => {
        const walk = modelResult();
        if (!walk || !place) {
            return;
        }
        let point = Array.isArray(place.approach) ? place.approach : place.position;
        if (place.kind === 'zone' && Array.isArray(place.min) && Array.isArray(place.max)) {
            point = [(Number(place.min[0]) + Number(place.max[0])) / 2, 0, (Number(place.min[2]) + Number(place.max[2])) / 2];
        }
        if (!Array.isArray(point)) {
            return;
        }
        const x = Number(point[0]);
        const z = Number(point[2]);
        const yhint = Number.isFinite(hint) ? hint : placeFloorY(place);
        const h = place.kind === 'start' ? freeHeight(walk, x, z, yhint) : heightAt(walk, x, z, yhint);
        if (typeof h === 'number' && Number.isFinite(h)) {
            setPlaceFloorY(place, h);
        }
    };

    /**
     * Where a click meets a model room: the point the pointer's ray first meets the model (without a 3D view, the
     * middle of the room), on the 0.05 m step, at the height of the walk floor there nearest it.
     *
     * @param {MouseEvent} e The click.
     * @param {boolean} [start] Whether it is for the start (any free floor, not only reached floor).
     * @returns {number[]|null} [x, y, z], or null when the ray misses the model and the ground
     */
    const modelPoint = (e, start = false) => {
        const hit = view.hitModel(e);
        const p = hit ? hit.point : view.groundPoint(e, 0);
        if (!p) {
            return null;
        }
        const x = snap(p[0], STEP);
        const z = snap(p[2], STEP);
        const walk = modelResult();
        let y = null;
        if (walk) {
            y = start ? freeHeight(walk, x, z, p[1]) : heightAt(walk, x, z, p[1]);
        }
        return [x, round3(typeof y === 'number' && Number.isFinite(y) ? y : p[1]), z];
    };

    /**
     * A screen in a model room, where the click met the model, at the height of the hit (not on the walk floor): on a
     * wall (a steep face) its middle is at the hit, SCREENGAP in front, facing out of the wall; on a floor or a table
     * it stands with its middle the catalogue's screen centre (1.6 m) above the hit, facing the camera; under a
     * ceiling it hangs with its top at the hit. Without a 3D view (or when the click misses the model) it stands that
     * high above the walk floor in the middle of the room. Its width and height are the catalogue screen's.
     *
     * @param {MouseEvent} e The click.
     */
    const placeModelScreen = (e) => { // eslint-disable-line complexity
        const entry = entryOf('screen');
        const size = Array.isArray(entry.size) ? entry.size : [1.6, 0.9, 0.05];
        const centre = Number(entry.centre) || 1.6;
        const hit = view.hitModel(e);
        const normal = hit && Array.isArray(hit.normal) ? hit.normal.map(Number) : null;
        let position = null;
        let yaw = 0;
        if (hit && normal && normal.every(Number.isFinite) && Math.abs(normal[1]) < SCREENWALL
                && Math.hypot(normal[0], normal[2]) > 0) {
            const plan = Math.hypot(normal[0], normal[2]);
            const [nx, nz] = [normal[0] / plan, normal[2] / plan];
            position = [hit.point[0] + nx * SCREENGAP, hit.point[1], hit.point[2] + nz * SCREENGAP];
            yaw = normaliseYaw(Math.round(Math.atan2(nx, nz) * 180 / Math.PI));
        } else {
            let p = hit ? hit.point : null;
            if (!p) {
                const ground = view.groundPoint(e, 0);
                if (!ground) {
                    announce(str.composermodelmissed);
                    return;
                }
                const walk = modelResult();
                const floor = walk ? heightAt(walk, ground[0], ground[2], 0) : null;
                p = [ground[0], typeof floor === 'number' && Number.isFinite(floor) ? floor : 0, ground[2]];
            }
            const below = hit && normal && normal[1] < 0;
            position = [p[0], below ? p[1] - size[1] / 2 : p[1] + centre, p[2]];
            yaw = facingCamera(p[0], p[2]);
        }
        const next = copyDoc(doc);
        next.places.push({kind: 'screen', name: defaultName(doc, 'screen'), position: position.map(round3), yaw: yaw,
            size: [Math.min(MOSTSCREEN, Number(size[0]) || 1.6), Number(size[1]) || 0.9]});
        add(next, 'place');
    };

    /**
     * A click in a model room with a place tool: the place goes on the walk floor where the click met the model (a
     * screen where the click met the model, placeModelScreen()).
     *
     * @param {MouseEvent} e The click.
     */
    const placeOnModel = (e) => {
        const [group, kind] = tool.split(':');
        if (group !== 'place' || !MODELPLACES.includes(kind)) {
            return;
        }
        if (kind === 'screen') {
            placeModelScreen(e);
            return;
        }
        const point = modelPoint(e, kind === 'start');
        if (!point) {
            announce(str.composermodelmissed);
            return;
        }
        const [x, y, z] = point;
        if (kind === 'zone') {
            if (!first) {
                first = point;
                view.setPending([first], 'box');
                showHint();
                return;
            }
            const a = first;
            first = null;
            view.setPending([]);
            showHint();
            if (Math.abs(x - a[0]) < grid / 2 || Math.abs(z - a[2]) < grid / 2) {
                announce(str.composererrorzonesmall);
                return;
            }
            const bottom = Math.min(a[1], y);
            const zone = {kind: 'zone', name: defaultName(doc, 'zone'),
                min: [Math.min(a[0], x), bottom, Math.min(a[2], z)],
                max: [Math.max(a[0], x), round3(bottom + ZONEHEIGHT), Math.max(a[2], z)]};
            snapPlace(zone);
            const next = copyDoc(doc);
            next.places.push(zone);
            add(next, 'place');
            return;
        }
        if (kind === 'seat') {
            // A seat faces the camera; whoever sits walks up to it from the floor in front.
            const yaw = facingCamera(x, z);
            const [fx, fz] = forward(yaw);
            const seat = {kind: 'seat', name: defaultName(doc, 'seat'), position: [x, round3(y + SEATHEIGHT), z], yaw: yaw,
                approach: [round3(x + fx * APPROACH), y, round3(z + fz * APPROACH)]};
            snapPlace(seat);
            const next = copyDoc(doc);
            next.places.push(seat);
            add(next, 'place');
            return;
        }
        const next = copyDoc(doc);
        // There is one start and one PA: a click moves the one there is.
        const existing = (kind === 'start' || kind === 'pa') ? next.places.findIndex((p) => p.kind === kind) : -1;
        if (existing >= 0) {
            next.places[existing].position = [x, y, z];
            selected = {group: 'place', index: existing};
            commit(next, (after) => {
                const row = rows(after, catalogue).find((r) => r.key === `place:${existing}`);
                return row ? changeText(row, 'x', str) : '';
            });
            return;
        }
        next.places.push({kind: kind, name: defaultName(doc, kind), position: [x, y, z],
            yaw: kind === 'pa' ? 0 : facingCamera(x, z)});
        add(next, 'place');
    };

    /**
     * Keep the start where it is when the model has free floor there; else (no start, or a start the model has no free
     * floor under, such as a kit room's start carried over) put it in the middle of the model's largest connected free
     * floor (composer_floor largestFloor()). Part of choosing the model, so not a change of its own to undo.
     *
     * @returns {Object|null} largestFloor()'s answer when the start was put there, else null
     */
    const placeStart = () => {
        const start = doc.places.find((p) => p.kind === 'start');
        const walk = start && Array.isArray(start.position) ? modelResult() : null;
        if (walk && !walk.problems.some((p) => p.code === 'startblocked')) {
            return null;
        }
        const floor = largestFloor(modelWalk(model.read, null), STEP);
        if (!floor) {
            return null;
        }
        if (start) {
            start.position = floor.position;
        } else {
            doc.places.push({kind: 'start', name: 'start', position: floor.position, yaw: 0});
        }
        return floor;
    };

    /**
     * Draw a model and read it: its bytes fetched once, read into triangles, drawn in the view, its figures (the
     * server's, or worked out here for a model just uploaded), the start put on its floor, the walk floor worked out.
     * A saved model room reads its own package's room.glb.
     *
     * @param {string|null} key The model's key, or null for none.
     */
    const loadModel = (key) => {
        model = {key: key, read: null, walk: null, walkkey: null, stats: null, failed: false};
        view.setModel(null);
        if (!key) {
            return;
        }
        const filename = key.slice(key.indexOf('/') + 1);
        const source = savedEntry(key) || modelEntry(key);
        if (!source) {
            model.failed = true;
            announce(fill(str.composermodelfailed, {name: filename, message: str.composerproblemmodelnone}));
            return;
        }
        announce(fill(str.composermodelloading, {name: filename}));
        const pending = new Pending('mod_vrroom/composer_app:model');
        let bytes = null;
        window.fetch(source.url, {credentials: 'same-origin'}).then((response) => {
            if (!response.ok) {
                throw new Error(`${response.status} ${response.statusText}`);
            }
            return response.arrayBuffer();
        }).then((buffer) => {
            if (model.key !== key) {
                return null;
            }
            bytes = new Uint8Array(buffer);
            model.read = readGlb(bytes);
            return view.setModel(bytes);
        }).then((drawn) => {
            if (model.key !== key || !model.read) {
                return null;
            }
            model.stats = source.stats && typeof source.stats === 'object' ? source.stats
                : browserFigures(bytes, model.read, drawn);
            const put = placeStart();
            view.frame(bounds());
            drawSelection();
            drawList();
            drawProps();
            drawBudget();
            drawWalk();
            const walk = modelResult();
            // When the start was put on the largest floor, say so (screen readers hear where the start went).
            const ready = fill(put ? str.composermodelreadystart : str.composermodelready, {name: filename,
                area: about(walk ? walk.reachedCount * walk.cell * walk.cell : 0), x: put ? near(put.position[0]) : '',
                z: put ? near(put.position[2]) : ''});
            // The walkable surfaces the start does not reach are in parts: say how many and how big (each is listed
            // with where it is and how high under "Walking round the room").
            const parts = walk ? walk.problems.filter((p) => p.code === 'unreached' && Number.isFinite(p.cells)) : [];
            announce(parts.length ? ready + ' ' + fill(str.composermodelreadyparts, {count: parts.length,
                sizes: parts.map((p) => about(p.cells * walk.cell * walk.cell)).join(', ')}) : ready);
            return null;
        }).catch((error) => {
            Log.debug(error);
            if (model.key === key) {
                model.failed = true;
                model.read = null;
                announce(fill(str.composermodelfailed, {name: filename, message: String((error && error.message) || error)}));
                drawBudget();
                drawWalk();
            }
        }).then(() => {
            pending.resolve();
            return null;
        }).catch(Log.error);
    };

    /**
     * Draw a model room's walk floor and list its problems: the model's own (not chosen, loading, unreadable, too
     * large), the walk's from the start, then the places not on reached floor.
     */
    const drawModelWalk = () => {
        const problems = [];
        let walk = null;
        const start = doc.places.find((p) => p.kind === 'start');
        if (!docKey()) {
            problems.push({code: 'modelnone'});
        } else if (model.failed) {
            problems.push({code: 'modelfailed'});
        } else if (!model.read) {
            problems.push({code: 'modelloading'});
        } else if (!start) {
            problems.push({code: 'nostart'});
        } else {
            try {
                walk = modelResult();
                problems.push(...walk.problems);
                if (!walk.problems.some((p) => p.code === 'startblocked')) {
                    problems.push(...modelPlaceProblems(walk, doc.places));
                }
            } catch (e) {
                Log.error(e);
                walk = null;
            }
        }
        const starty = start && Array.isArray(start.position) ? Number(start.position[1]) || 0 : 0;
        const marks = walk ? problems.filter((p) => p.code === 'unreached' && Array.isArray(p.centre)).map((p) => {
            const y = freeHeight(walk, p.centre[0], p.centre[1]);
            return Object.assign({cell: walk.cell, y: y === null ? starty : y}, p);
        }) : [];
        view.setWalk(walk ? modelWalkMesh(walk) : null, marks, starty);
        showProblems(problems, walk ? walk.cell : 0.05);
    };

    /**
     * Show a model's figures against package_limits::ADVICE (the file's size against the site's upload limit), each
     * with advice past it. Advice only: saving is never stopped by them.
     */
    const drawModelBudget = () => {
        budgetregion.textContent = '';
        const heading = document.createElement('h3');
        heading.className = 'h6';
        heading.textContent = str.composerbudgetheading;
        budgetregion.appendChild(heading);
        const stats = model.stats;
        if (!stats) {
            const p = document.createElement('p');
            p.className = 'small mb-0';
            let text = str.composerproblemmodelnone;
            if (model.failed) {
                text = str.composerproblemmodelfailed;
            } else if (docKey()) {
                text = str.composerproblemmodelloading;
            }
            p.textContent = text;
            budgetregion.appendChild(p);
            return;
        }
        const advice = modeldata.advice;
        const list = document.createElement('ul');
        list.className = 'vrroom-composer-figures list-unstyled small mb-1';
        FIGURES.forEach(([key, label]) => {
            const value = stats[key];
            const n = Number(value) || 0;
            let text = fill(str[label], n.toLocaleString());
            if (key === 'bytes') {
                text = fill(str[label], sizeText(n, str));
            } else if (key === 'texture' && (value === null || value === undefined)) {
                text = str.composerbudgettextureunknown;
            } else if (key === 'texture' && !n) {
                text = str.composerbudgettexturenone;
            }
            let warn = '';
            if (key === 'bytes') {
                warn = maxbytes && n > maxbytes ? fill(str.composerbudgetfilelarge, sizeText(maxbytes, str)) : '';
            } else if (Number(advice[key]) > 0 && n > Number(advice[key])) {
                warn = fill(str.composerbudgetslow, Number(advice[key]).toLocaleString());
            }
            const li = document.createElement('li');
            li.dataset.figure = key;
            li.textContent = text;
            if (warn) {
                li.classList.add('vrroom-composer-figure-over');
                const note = document.createElement('span');
                note.className = 'd-block text-warning-emphasis';
                note.textContent = warn;
                li.appendChild(note);
            }
            list.appendChild(li);
        });
        budgetregion.appendChild(list);
        /**
         * A line of the budget.
         *
         * @param {string} text What it says.
         * @param {string} kind Its Bootstrap text class.
         */
        const line = (text, kind) => {
            const p = document.createElement('p');
            p.className = `small mb-0 ${kind}`;
            p.textContent = text;
            budgetregion.appendChild(p);
        };
        if (stats.problem) {
            line(fill(str.composermodelproblem, String(stats.problem)), 'text-danger');
        }
        if (stats.browser) {
            line(str.composerbudgetbrowser, 'text-body-secondary');
        }
        line(str.composerbudgetadvice, 'text-body-secondary');
    };

    /**
     * Show the choice of kit or model as the composition has it, and the activity's models to choose from.
     */
    const drawBase = () => {
        if (!baseregion) {
            return;
        }
        const modelroom = isModel();
        baseradios.forEach((radio) => {
            radio.checked = (radio.value === 'model') === modelroom;
        });
        if (modelpick) {
            modelpick.hidden = !modelroom;
        }
        if (!modelselect) {
            return;
        }
        const current = docKey();
        modelselect.textContent = '';
        /**
         * An option of the model choice.
         *
         * @param {string} value Its value (a model's key, or '').
         * @param {string} text Its text.
         */
        const option = (value, text) => {
            const o = document.createElement('option');
            o.value = value;
            o.textContent = text;
            modelselect.appendChild(o);
        };
        option('', str.composermodelchoose);
        modeldata.models.forEach((m) => option(assetKey(m), m.filename));
        if (current && !modelEntry(current)) {
            // The saved room's model, no longer among the activity's files: it reopens from the room's own copy.
            option(current, fill(str.composermodelsavedwith, current.slice(current.indexOf('/') + 1)));
        }
        modelselect.value = current || '';
    };

    /**
     * Build the room from the kit of parts, or from a model (the model is the room: no parts, the ground level only).
     * Undo brings back what was there.
     *
     * @param {string} kind 'kit' or 'model'.
     * @param {Object|null} [asset] The model {itemid, filename}, or null when it is still to be chosen.
     */
    const setBase = (kind, asset = null) => {
        if (kind === 'kit') {
            if (!isModel()) {
                return;
            }
            const next = copyDoc(doc);
            next.base = {kind: 'kit'};
            if (!next.parts.length) {
                next.parts = newDoc().parts;
            }
            commit(next, str.composerbasekitset);
            return;
        }
        const key = assetKey(asset);
        if (isModel() && key === docKey()) {
            return;
        }
        const next = copyDoc(doc);
        next.base = key ? {kind: 'model', asset: {itemid: Number(asset.itemid), filename: String(asset.filename)}}
            : {kind: 'model'};
        next.parts = [];
        next.levels = [{name: 'ground', y: 0}];
        active = 0;
        first = null;
        view.setPending([]);
        commit(next, key ? fill(str.composerbasemodelset, String(asset.filename)) : str.composerbasemodelpick);
    };

    /**
     * A click in the view, as the tool says.
     *
     * @param {MouseEvent} e The click.
     */
    const onClick = (e) => { // eslint-disable-line complexity
        view.canvas.focus();
        const [group, kind] = tool.split(':');
        if (tool === 'select') {
            const part = view.hitBoxes(e, partBoxes(null, active));
            const place = view.hitBoxes(e, placeBoxes(active));
            if (place && (!part || place.distance <= part.distance + 0.01)) {
                select(`place:${place.id}`);
            } else if (part) {
                select(`part:${part.id}`);
            } else {
                select(null);
            }
            return;
        }
        if (isModel()) {
            placeOnModel(e);
            return;
        }
        if (group === 'opening') {
            placeOpening(kind, e);
            return;
        }
        if (tool === 'part:sign' || tool === 'part:screen') {
            placeBoard(kind, e);
            return;
        }
        if (tool === 'place:seat') {
            placeSeat(e);
            return;
        }
        if (tool === 'place:screen') {
            placeScreen(e);
            return;
        }
        const y = activeY();
        const ground = view.groundPoint(e, y);
        if (!ground) {
            return;
        }
        if (tool === 'part:wall') {
            const point = [snap(ground[0], grid), y, snap(ground[2], grid)];
            if (!first) {
                first = point;
                view.setPending([first]);
                showHint();
                return;
            }
            const [x1, , z1] = first;
            let [x2, , z2] = point;
            if (Math.abs(x2 - x1) >= Math.abs(z2 - z1)) {
                z2 = z1;
            } else {
                x2 = x1;
            }
            first = null;
            view.setPending([]);
            showHint();
            if (x1 === x2 && z1 === z2) {
                announce(str.composererrorwallshort);
                return;
            }
            const next = copyDoc(doc);
            next.parts.push({type: 'wall', level: active, x1: x1, z1: z1, x2: x2, z2: z2, openings: []});
            add(next, 'part');
            return;
        }
        if (tool === 'place:zone') {
            const point = [snap(ground[0], grid / 2), y, snap(ground[2], grid / 2)];
            if (!first) {
                first = point;
                view.setPending([first], 'box');
                showHint();
                return;
            }
            const a = first;
            first = null;
            view.setPending([]);
            showHint();
            if (Math.abs(point[0] - a[0]) < grid / 2 || Math.abs(point[2] - a[2]) < grid / 2) {
                announce(str.composererrorzonesmall);
                return;
            }
            const next = copyDoc(doc);
            next.places.push({kind: 'zone', name: defaultName(doc, 'zone'),
                min: [Math.min(a[0], point[0]), y, Math.min(a[2], point[2])],
                max: [Math.max(a[0], point[0]), round3(y + ZONEHEIGHT), Math.max(a[2], point[2])]});
            add(next, 'place');
            return;
        }
        if (group === 'place') {
            const x = snap(ground[0], STEP);
            const z = snap(ground[2], STEP);
            const next = copyDoc(doc);
            // There is one start and one PA: a click moves the one there is.
            const existing = (kind === 'start' || kind === 'pa') ? next.places.findIndex((p) => p.kind === kind) : -1;
            if (existing >= 0) {
                next.places[existing].position = [x, y, z];
                selected = {group: 'place', index: existing};
                commit(next, (after) => {
                    const row = rows(after, catalogue).find((r) => r.key === `place:${existing}`);
                    return row ? changeText(row, 'x', str) : '';
                });
                return;
            }
            next.places.push({kind: kind, name: defaultName(doc, kind), position: [x, y, z],
                yaw: kind === 'pa' ? 0 : facingCamera(x, z)});
            add(next, 'place');
            return;
        }
        if (kind === 'floor') {
            // Next to a floor: that floor grows (placeFloor()); on one: nothing; elsewhere: a new floor.
            const placed = placeFloor(doc, catalogue, snap(ground[0], grid), snap(ground[2], grid), active);
            if (placed.action === 'added') {
                add(placed.doc, 'part');
            } else if (placed.action === 'grown') {
                selected = {group: 'part', index: placed.index};
                commit(placed.doc, (after) => {
                    const row = rows(after, catalogue).find((r) => r.key === `part:${placed.index}`);
                    return row ? fill(str.composerfloorgrown, {name: rowLabel(row, str), w: shown(row.values.w),
                        d: shown(row.values.d)}) : '';
                });
            } else {
                announce(str.composerfloorinside);
            }
            return;
        }
        if (kind === 'stairs') {
            // A flight rising away from the camera, a quarter turn, to the level above.
            const x = snap(ground[0], grid);
            const z = snap(ground[2], grid);
            const next = placeStairs(doc, catalogue, x, z, active, (facingCamera(x, z) + 180) % 360);
            if (typeof next === 'string') {
                announce(str[next] || next);
                return;
            }
            add(next, 'part');
            return;
        }
        if (group === 'prop') {
            // A prop: its centre on half the grid; one with seats turns to the nearest table, as a chair does.
            const prop = propEntry(catalogue, tool.slice(5));
            if (!prop) {
                return;
            }
            const x = snap(ground[0], grid / 2);
            const z = snap(ground[2], grid / 2);
            const next = copyDoc(doc);
            next.parts.push({type: 'prop', prop: prop.key, level: active, x: x, z: z,
                rot: propSeats(prop).length ? chairTurn(doc, catalogue, x, z, active) : 0});
            add(next, 'part');
            return;
        }
        // Any other part: its centre on the grid.
        const next = copyDoc(doc);
        const x = snap(ground[0], grid);
        const z = snap(ground[2], grid);
        // A chair turns to the nearest table (chairTurn()); everything else starts unturned.
        next.parts.push(newPart(kind, x, z, kind === 'chair' ? chairTurn(doc, catalogue, x, z, active) : 0));
        add(next, 'part');
    };

    /**
     * The pointer moved: draw the line of the wall or the box of the zone being drawn.
     *
     * @param {PointerEvent} e The event.
     */
    const onMove = (e) => {
        if (!first) {
            return;
        }
        if (isModel()) {
            const point = tool === 'place:zone' ? modelPoint(e) : null;
            if (point) {
                view.setPending([first, point], 'box');
            }
            return;
        }
        const y = activeY();
        const ground = view.groundPoint(e, y);
        if (!ground) {
            return;
        }
        if (tool === 'part:wall') {
            let x = snap(ground[0], grid);
            let z = snap(ground[2], grid);
            if (Math.abs(x - first[0]) >= Math.abs(z - first[2])) {
                z = first[2];
            } else {
                x = first[0];
            }
            view.setPending([first, [x, y, z]]);
        } else if (tool === 'place:zone') {
            view.setPending([first, [snap(ground[0], grid / 2), y, snap(ground[2], grid / 2)]], 'box');
        }
    };

    /**
     * The label of a tool.
     *
     * @param {string} name The tool.
     * @returns {string}
     */
    const toolLabel = (name) => {
        const [group, kind] = name.split(':');
        if (group === 'prop') {
            const prop = propEntry(catalogue, name.slice(5));
            return prop && prop.name ? String(prop.name) : name.slice(5);
        }
        if (group === 'part' || group === 'opening') {
            return str[`composerpart_${kind}`] || kind;
        }
        if (group === 'place') {
            return str[`composerplace_${kind}`] || kind;
        }
        return str.composertoolselect;
    };

    /**
     * Say what a click does with the tool, and how far a two-click tool has got.
     */
    const showHint = () => { // eslint-disable-line complexity
        const group = tool.split(':')[0];
        const name = toolLabel(tool);
        let text = str.composerhintselect;
        if (tool === 'part:wall') {
            text = first ? str.composerhintwallnext : str.composerhintwall;
        } else if (tool === 'place:zone') {
            text = first ? str.composerhintzonenext : str.composerhintzone;
        } else if (tool === 'place:seat') {
            text = catalogueProps().some((p) => propSeats(p).length) ? str.composerhintseatprops : str.composerhintseat;
        } else if (tool === 'place:screen') {
            text = str.composerhintscreen;
        } else if (tool === 'part:stairs') {
            text = active + 1 < levelsOf(doc).length ? str.composerhintstairs : str.composererrornolevelabove;
        } else if (group === 'opening') {
            text = fill(str.composerhintopening, {name: name});
        } else if (tool === 'part:sign' || tool === 'part:screen') {
            text = fill(str.composerhintboard, {name: name});
        } else if (group === 'place') {
            text = fill(str.composerhintpoint, {name: name});
        } else if (group === 'part' || group === 'prop') {
            text = fill(str.composerhintpart, {name: name});
        }
        if (isModel() && group === 'place' && tool !== 'place:zone') {
            if (tool === 'place:seat') {
                text = str.composerhintmodelseat;
            } else if (tool === 'place:screen') {
                text = str.composerhintmodelscreen;
            } else {
                text = fill(str.composerhintmodelpoint, {name: name});
            }
        }
        hint.textContent = text;
    };

    /**
     * Choose a tool.
     *
     * @param {string} name The tool.
     */
    const setTool = (name) => {
        tool = name;
        first = null;
        view.setPending([]);
        palette.querySelectorAll('[data-tool]').forEach((b) => {
            b.setAttribute('aria-pressed', b.dataset.tool === tool ? 'true' : 'false');
            b.classList.toggle('active', b.dataset.tool === tool);
        });
        showHint();
    };

    /**
     * Draw the palette: the select tool, the catalogue's parts with doors and windows, the props (a group per
     * category) and the places.
     */
    const drawPalette = () => {
        palette.textContent = '';
        palette.classList.add('vrroom-composer-palette');
        /**
         * A labelled group of tool buttons.
         *
         * @param {string} heading Its heading.
         * @param {Array<string>} tools Its tools.
         */
        const group = (heading, tools) => {
            const wrap = document.createElement('div');
            wrap.className = 'vrroom-composer-tools';
            wrap.setAttribute('role', 'group');
            const h = document.createElement('h3');
            h.className = 'h6';
            h.textContent = heading;
            h.id = `vrroom-composer-tools-${palette.children.length}`;
            wrap.setAttribute('aria-labelledby', h.id);
            wrap.appendChild(h);
            tools.forEach((name) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'btn btn-outline-secondary btn-sm';
                b.dataset.tool = name;
                b.setAttribute('aria-pressed', 'false');
                const [kind, type] = name.split(':');
                if (kind === 'part') {
                    const swatch = document.createElement('span');
                    swatch.className = 'vrroom-composer-swatch';
                    swatch.setAttribute('aria-hidden', 'true');
                    swatch.style.backgroundColor = colourOf({type: type}, catalogue);
                    b.appendChild(swatch);
                }
                b.appendChild(document.createTextNode(toolLabel(name)));
                b.addEventListener('click', () => setTool(name));
                wrap.appendChild(b);
            });
            palette.appendChild(wrap);
        };
        group(str.composerpalettetools, ['select']);
        if (isModel()) {
            // The model is the room: no parts, and the places a model can take.
            group(str.composerpaletteplaces, MODELPLACES.map((kind) => `place:${kind}`));
            setTool(MODELPLACES.map((kind) => `place:${kind}`).includes(tool) ? tool : 'select');
            return;
        }
        group(str.composerpaletteparts, Object.keys(catalogue.parts).map((type) => `part:${type}`)
            .concat(['opening:door', 'opening:window']));
        // The installed room packs' props, a group per category, in the catalogue's order within it.
        const kitprops = catalogueProps();
        PROPCATEGORIES.forEach((category) => {
            const tools = kitprops.filter((p) => p.category === category).map((p) => `prop:${p.key}`);
            if (tools.length) {
                group(str[`composerpaletteprops_${category}`] || category, tools);
            }
        });
        group(str.composerpaletteplaces, PLACEKINDS.map((kind) => `place:${kind}`));
        setTool(palette.querySelector(`[data-tool="${CSS.escape(tool)}"]`) ? tool : 'select');
    };

    /**
     * Make a level the active one: the view shows it, every tool works on it, and it is announced.
     *
     * @param {number} level The level's index.
     * @param {boolean} [tell=true] Whether to drop a selection on another level and redraw the selection, the list and
     *     the props (select() passes false: it keeps its selection and redraws them itself).
     */
    const chooseLevel = (level, tell = true) => {
        if (level === active || level < 0 || level >= levelsOf(doc).length) {
            return;
        }
        active = level;
        first = null;
        view.setPending([]);
        view.setLevel(active, activeY());
        if (tell && selected) {
            const row = selectedRow();
            if (row && row.level !== active) {
                selected = null;
            }
        }
        drawLevels();
        showHint();
        if (tell) {
            drawSelection();
            drawList();
            drawProps();
        }
        announce(fill(str.composerlevelactive, levelLabel(doc, active, str)));
    };

    /**
     * Draw the level bar: a button per level (the active one pressed), "Add a level above", "Remove this level" (only
     * for an empty top level) and the active level's name. Focus stays on the control that had it.
     */
    const drawLevels = () => {
        // A model room has the one level its model gives it.
        levelsregion.hidden = isModel();
        if (isModel()) {
            levelsregion.textContent = '';
            return;
        }
        const focused = document.activeElement && levelsregion.contains(document.activeElement)
            ? document.activeElement.id : '';
        const levels = levelsOf(doc);
        const top = levels.length - 1;
        const most = levelRules(catalogue).most;
        const prefix = `vrroom-composer-level-${Number(config.cmid) || 0}`;
        levelsregion.textContent = '';
        levelsregion.classList.add('vrroom-composer-levels');
        const group = document.createElement('div');
        group.className = 'vrroom-composer-levelbar';
        group.setAttribute('role', 'group');
        const heading = document.createElement('span');
        heading.className = 'vrroom-composer-levelhead small fw-bold';
        heading.id = `${prefix}-head`;
        heading.textContent = str.composerlevels;
        group.setAttribute('aria-labelledby', heading.id);
        group.appendChild(heading);
        /**
         * A button on the level bar.
         *
         * @param {string} id Its id's end.
         * @param {string} label Its label.
         * @param {string} kind Its Bootstrap button kind.
         * @param {Function} onclick What it does.
         * @returns {HTMLButtonElement}
         */
        const levelButton = (id, label, kind, onclick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.id = `${prefix}-${id}`;
            b.className = `btn btn-${kind} btn-sm`;
            b.textContent = label;
            b.addEventListener('click', onclick);
            group.appendChild(b);
            return b;
        };
        levels.forEach((level, index) => {
            const b = levelButton(String(index), levelLabel(doc, index, str),
                index === active ? 'secondary' : 'outline-secondary', () => chooseLevel(index));
            b.setAttribute('aria-pressed', index === active ? 'true' : 'false');
        });
        const addbutton = levelButton('add', str.composerleveladd, 'outline-primary', () => {
            const next = addLevel(doc, catalogue, str);
            if (typeof next === 'string') {
                announce(fill(str[next], most));
                return;
            }
            active = levelsOf(next).length - 1;
            first = null;
            view.setPending([]);
            commit(next, fill(str.composerleveladded, levelLabel(next, active, str)));
        });
        addbutton.disabled = levels.length >= most;
        if (active === top && top > 0 && levelEmpty(doc, top)) {
            levelButton('remove', str.composerlevelremove, 'outline-danger', () => {
                const label = levelLabel(doc, top, str);
                const next = removeLevel(doc);
                if (typeof next === 'string') {
                    announce(str[next] || next);
                    return;
                }
                active = top - 1;
                commit(next, fill(str.composerlevelremoved, label));
            });
        }
        const namewrap = document.createElement('span');
        namewrap.className = 'vrroom-composer-levelname';
        const namelabel = document.createElement('label');
        namelabel.className = 'small mb-0 me-1';
        const nameinput = document.createElement('input');
        nameinput.type = 'text';
        nameinput.className = 'form-control form-control-sm d-inline-block w-auto';
        nameinput.id = `${prefix}-name`;
        nameinput.maxLength = LEVELNAMEMOST;
        nameinput.value = levelLabel(doc, active, str);
        namelabel.htmlFor = nameinput.id;
        namelabel.textContent = str.composerlevelname;
        nameinput.addEventListener('change', () => {
            const next = renameLevel(doc, active, nameinput.value);
            if (typeof next === 'string') {
                announce(str[next] || next);
                nameinput.value = levelLabel(doc, active, str);
                return;
            }
            commit(next, fill(str.composerrenamed, {name: levelLabel(next, active, str)}));
        });
        namewrap.append(namelabel, nameinput);
        group.appendChild(namewrap);
        // The level's ceiling, or on the top level the roof: none or flat. The visitor sees it; this view does not.
        const coverwrap = document.createElement('span');
        coverwrap.className = 'vrroom-composer-levelname';
        const coverlabel = document.createElement('label');
        coverlabel.className = 'small mb-0 me-1';
        const cover = document.createElement('select');
        cover.className = 'form-select form-select-sm d-inline-block w-auto';
        cover.id = `${prefix}-ceiling`;
        const what = active === top ? str.composerroof : str.composerceiling;
        [['none', str.composerceilingnone], ['flat', str.composerceilingflat]].forEach(([value, text]) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = text;
            cover.appendChild(option);
        });
        cover.value = levels[active] && levels[active].ceiling === 'flat' ? 'flat' : 'none';
        coverlabel.htmlFor = cover.id;
        coverlabel.textContent = what;
        cover.addEventListener('change', () => {
            const next = setCeiling(doc, active, cover.value);
            if (typeof next === 'string') {
                announce(str[next] || next);
                return;
            }
            commit(next, fill(str.composerceilingset, {what: what, level: levelLabel(next, active, str),
                choice: cover.options[cover.selectedIndex].textContent}));
        });
        coverwrap.append(coverlabel, cover);
        group.appendChild(coverwrap);
        levelsregion.appendChild(group);
        if (focused) {
            const again = document.getElementById(focused);
            const fallback = document.getElementById(`${prefix}-${active}`);
            if (again && !again.disabled) {
                again.focus();
            } else if (fallback) {
                fallback.focus();
            }
        }
    };

    /**
     * Outline the selection in the view.
     */
    const drawSelection = () => {
        let box = null;
        if (selected && selected.group === 'part') {
            box = partBoxes().find((b) => b.id === selected.index) || null;
        } else if (selected) {
            box = placeBox(doc.places[selected.index]);
        }
        view.setSelection(box);
        // Places on the levels above the active one are hidden with their level.
        view.setMarkers(doc.places.map((place, index) => Object.assign({}, place, {
            selected: !!selected && selected.group === 'place' && selected.index === index}))
            .filter((place) => placeLevel(doc, place) <= active));
    };

    /**
     * Draw the list view.
     */
    const drawList = () => {
        renderList(listregion, doc, catalogue, str, {edit: edit, remove: remove, select: select}, selectedKey());
    };

    /**
     * A labelled form field in the props panel.
     *
     * @param {string} id Its id's end.
     * @param {string} label Its label.
     * @param {HTMLElement} input The input.
     * @returns {HTMLElement} Its wrapper.
     */
    const propField = (id, label, input) => {
        const wrap = document.createElement('div');
        wrap.className = 'mb-2';
        const l = document.createElement('label');
        l.className = 'form-label small mb-0';
        l.htmlFor = input.id = `vrroom-composer-prop-${id}`;
        l.textContent = label;
        wrap.append(l, input);
        props.appendChild(wrap);
        return wrap;
    };

    /**
     * Change a part in the props panel with a function of its copy.
     *
     * @param {number} index The part's index.
     * @param {Function} change Changes the copied part.
     */
    const changePart = (index, change) => {
        const next = copyDoc(doc);
        change(next.parts[index]);
        commit(next, (after) => fill(str.composerchanged, {name: rowLabel(rows(after, catalogue)
            .find((r) => r.key === `part:${index}`), str)}));
    };

    /**
     * Draw the props panel of the selection: its numbers, and a part's style, words, height and openings.
     */
    const drawProps = () => {
        const active = document.activeElement && props.contains(document.activeElement) ? document.activeElement.id : '';
        props.textContent = '';
        const row = selectedRow();
        if (!row) {
            const p = document.createElement('p');
            p.className = 'small text-body-secondary';
            p.textContent = str.composerpropsnone;
            props.appendChild(p);
            return;
        }
        const heading = document.createElement('h3');
        heading.className = 'h6';
        heading.textContent = rowLabel(row, str);
        props.appendChild(heading);
        const where = document.createElement('p');
        where.className = 'small mb-2';
        where.textContent = `${str.composerfieldlevel}: ${levelLabel(doc, row.level, str)}`;
        props.appendChild(where);
        const labels = fieldLabels(str);
        row.fields.forEach((field) => {
            const input = fieldInput(doc, row, field, str);
            input.addEventListener('change', () => edit(row.key, field, input.value, input));
            propField(field, labels[field], input);
        });
        if (row.group === 'part') {
            const part = doc.parts[row.index];
            const entry = entryOf(part.type);
            const styles = Object.keys(entry.styles || {});
            if (styles.length) {
                const select = document.createElement('select');
                select.className = 'form-select form-select-sm';
                [''].concat(styles).forEach((style) => {
                    const option = document.createElement('option');
                    option.value = style;
                    option.textContent = style === '' ? str.composerstyledefault : style;
                    option.selected = (part.style || '') === style;
                    select.appendChild(option);
                });
                select.addEventListener('change', () => changePart(row.index, (p) => {
                    if (select.value === '') {
                        delete p.style;
                    } else {
                        p.style = select.value;
                    }
                }));
                propField('style', str.composerfieldstyle, select);
            }
            if (part.type === 'sign') {
                const text = document.createElement('input');
                text.type = 'text';
                text.className = 'form-control form-control-sm';
                text.maxLength = 60;
                text.value = String(part.text || '');
                text.placeholder = str.composertextprompt;
                text.addEventListener('change', () => changePart(row.index, (p) => {
                    // Plain words only: the server refuses anything that looks like a tag.
                    p.text = text.value.replace(/[<>]/g, '').trim().slice(0, 60);
                }));
                propField('text', str.composerfieldtext, text);
                if (asktext) {
                    asktext = false;
                    text.focus();
                }
            }
            if (part.type === 'wall') {
                drawWallProps(row.index, part);
            }
        }
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-outline-danger btn-sm';
        del.textContent = str.composerdelete;
        del.addEventListener('click', () => remove(row.key));
        props.appendChild(del);
        if (active) {
            const again = document.getElementById(active);
            if (again) {
                again.focus();
            }
        }
    };

    /**
     * The props of a wall: its height and its openings.
     *
     * @param {number} index The wall's index.
     * @param {Object} wall The wall.
     */
    const drawWallProps = (index, wall) => {
        const height = document.createElement('select');
        height.className = 'form-select form-select-sm';
        const current = Number(wall.h) || Number((catalogue.wall || {}).height) || WALLHEIGHTS[0];
        WALLHEIGHTS.forEach((h) => {
            const option = document.createElement('option');
            option.value = String(h);
            option.textContent = `${shown(h)} m`;
            option.selected = Math.abs(h - current) < 1e-6;
            height.appendChild(option);
        });
        height.addEventListener('change', () => changePart(index, (p) => {
            p.h = Number(height.value);
        }));
        propField('height', str.composerfieldheight, height);
        const openings = Array.isArray(wall.openings) ? wall.openings : [];
        const h = document.createElement('h4');
        h.className = 'h6 mt-2';
        h.textContent = str.composeropenings;
        props.appendChild(h);
        const list = document.createElement('ul');
        list.className = 'list-unstyled small';
        openings.forEach((opening, i) => {
            const li = document.createElement('li');
            const label = fill(str.composeropeningat, {name: str[`composerpart_${opening.kind}`] || opening.kind,
                at: shown(opening.at)});
            li.appendChild(document.createTextNode(`${label} `));
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-link btn-sm p-0';
            b.textContent = str.composeropeningremove;
            b.setAttribute('aria-label', `${str.composeropeningremove}: ${label}`);
            b.addEventListener('click', () => changePart(index, (p) => {
                p.openings.splice(i, 1);
            }));
            li.appendChild(b);
            list.appendChild(li);
        });
        props.appendChild(list);
        [['opening:door', str.composeradddoor], ['opening:window', str.composeraddwindow]].forEach(([name, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-outline-secondary btn-sm me-1 mb-2';
            b.textContent = label;
            b.addEventListener('click', () => {
                setTool(name);
                view.canvas.focus();
            });
            props.appendChild(b);
        });
    };

    /**
     * The name for people of the stairs a problem is about: "Stairs 2" for the part (its index, or its label
     * stairs_<n> read as the n-th stairs), else the label as given.
     *
     * @param {Object} problem {name?, part?}
     * @returns {string}
     */
    const stairsName = (problem) => {
        const list = rows(doc, catalogue).filter((r) => r.group === 'part' && r.type === 'stairs');
        let row = Number.isInteger(problem.part) ? list.find((r) => r.index === problem.part) : null;
        const m = /^stairs_(\d+)$/.exec(String(problem.name || ''));
        if (!row && m) {
            row = list.find((r) => r.number === Number(m[1]));
        }
        return row ? rowLabel(row, str) : String(problem.name || '');
    };

    /**
     * An unreached place in words. A seat says what it is on (the chair, bench or prop nearest it on its level, within
     * SEATPART m) and how to fix it: leave room beside it or in front of it.
     *
     * @param {string} name The place's name.
     * @returns {string}
     */
    const placeText = (name) => {
        const place = doc.places.find((p) => p && p.name === name);
        if (!place || place.kind !== 'seat' || !Array.isArray(place.position)) {
            return fill(str.composerproblemplace, {name: name});
        }
        const [sx, sy, sz] = place.position.map(Number);
        let part = null;
        let near = SEATPART;
        doc.parts.forEach((p) => {
            if (!p || !['chair', 'bench', 'prop'].includes(p.type) || Math.abs(levelY(p) - sy) > 1.5) {
                return;
            }
            const d = Math.hypot(Number(p.x) - sx, Number(p.z) - sz);
            if (d < near) {
                near = d;
                part = p;
            }
        });
        return part
            ? fill(str.composerproblemseatunreachedpart, {name: name,
                part: toolLabel(part.type === 'prop' ? `prop:${part.prop}` : `part:${part.type}`)})
            : fill(str.composerproblemseatunreached, {name: name});
    };

    /**
     * A problem in words.
     *
     * @param {Object} problem {code, name?, cells?, centre?, level?, end?}
     * @param {number} cell The walk grid's cell (metres).
     * @returns {string}
     */
    const problemText = (problem, cell) => { // eslint-disable-line complexity
        switch (problem.code) {
            case 'nofloor':
                return str.composerproblemnofloor;
            case 'nostart':
                return str.composerproblemnostart;
            case 'startblocked':
                return str.composerproblemstart;
            case 'unreached':
                if (Array.isArray(problem.centre) && levelsOf(doc).length > 1 && Number.isInteger(problem.level)) {
                    return fill(str.composerproblemunreachedlevel, {level: levelLabel(doc, problem.level, str),
                        x: near(problem.centre[0]), z: near(problem.centre[1]), area: about(problem.cells * cell * cell)});
                }
                if (Array.isArray(problem.centre) && isModel() && Number.isFinite(problem.y) && startY() !== null
                        && Math.abs(problem.y - startY()) > WALKSTEP) {
                    // A model's part at another height: a roof, or an upper floor with no way up the walk can take.
                    const rise = problem.y - startY();
                    return fill(rise > 0 ? str.composerproblemunreachedabove : str.composerproblemunreachedbelow, {
                        x: near(problem.centre[0]), z: near(problem.centre[1]), height: near(Math.abs(rise)),
                        area: about(problem.cells * cell * cell)});
                }
                if (Array.isArray(problem.centre)) {
                    return fill(str.composerproblemunreached, {x: near(problem.centre[0]), z: near(problem.centre[1]),
                        area: about(problem.cells * cell * cell)});
                }
                return str.composerproblemunreachedsome;
            case 'placeunreached':
                return placeText(problem.name || '');
            case 'outsidewindow':
                return str.composerproblemoutsidewindow;
            case 'outsidecontent':
                return Array.isArray(problem.centre) && Array.isArray(problem.size)
                    ? fill(str.composerproblemoutsidecontent, {x: near(problem.centre[0]), z: near(problem.centre[1]),
                        w: about(problem.size[0]), d: about(problem.size[1])})
                    : str.composerproblemoutsidecontentsome;
            case 'unreadable':
                return str.composerproblemunreadable;
            case 'modelnone':
                return str.composerproblemmodelnone;
            case 'modelloading':
                return str.composerproblemmodelloading;
            case 'modelfailed':
                return str.composerproblemmodelfailed;
            case 'stairbadlevels':
                return fill(str.composerproblemstairbadlevels, {name: stairsName(problem)});
            case 'stairexact':
                return fill(str.composerproblemstairexact, {name: stairsName(problem)});
            case 'stairlanding': {
                // The save service's problems carry only a code and a name, so the end may not be known.
                const end = problem.end;
                if (end !== 'head' && end !== 'foot') {
                    return fill(str.composerproblemstairlandingend, {name: stairsName(problem)});
                }
                return fill(str.composerproblemstairlanding, {name: stairsName(problem),
                    end: end === 'head' ? str.composerstairhead : str.composerstairfoot});
            }
            default:
                return fill(str.composerproblemother, {code: problem.code, name: problem.name || ''});
        }
    };

    /**
     * A list of problems as an element.
     *
     * @param {Array<Object>} problems The problems.
     * @param {number} cell The walk grid's cell (metres).
     * @returns {HTMLElement}
     */
    const problemList = (problems, cell) => {
        const ul = document.createElement('ul');
        ul.className = 'vrroom-composer-problemlist small mb-0';
        problems.forEach((p) => {
            const li = document.createElement('li');
            li.textContent = problemText(p, cell);
            ul.appendChild(li);
        });
        return ul;
    };

    /**
     * Work out the walk floor from the start, draw it, and list the problems.
     */
    const drawWalk = () => {
        walktimer = null;
        if (isModel()) {
            drawModelWalk();
            return;
        }
        const problems = [];
        let result = null;
        const starts = doc.places.filter((p) => p.kind === 'start');
        try {
            const surfacelist = surfaces(doc, catalogue);
            if (!surfacelist.some((surface) => surface.kind === 'level')) {
                problems.push({code: 'nofloor'});
            } else if (!starts.length) {
                problems.push({code: 'nostart'});
            } else {
                result = computeWalk(surfacelist, obstacles(doc, catalogue), starts[0].position);
                // A seat whose approach point is not reached (a chair pulled up to a table, or moved after it was named)
                // takes the best one there is, beside it or in front (settleSeats(); the server does the same).
                settleSeats(result, doc.places).forEach((place, i) => {
                    doc.places[i] = place;
                });
                // The server's order (composer_walk::walk()): the walk floor's own, the stairs', then the places'.
                problems.push(...result.problems);
                problems.push(...stairProblems(doc, catalogue, result));
                if (!result.problems.some((p) => p.code === 'startblocked')) {
                    problems.push(...placeProblems(result, doc.places));
                }
            }
        } catch (e) {
            Log.error(e);
        }
        const cell = result ? result.cell : 0.05;
        // Each cut-off piece is marked on its own level (a flight's piece on the level it goes up to).
        view.setWalk(result ? walkMesh(result) : null, problems.filter((p) => p.code === 'unreached')
            .map((p) => Object.assign({cell: cell, y: levelYOf(doc, Number.isInteger(p.level) ? p.level : 0)}, p)), activeY());
        showProblems(problems, cell);
    };

    /**
     * List the problems in the problems region, or say there are none.
     *
     * @param {Array<Object>} problems The problems.
     * @param {number} cell The walk grid's cell (metres).
     */
    const showProblems = (problems, cell) => {
        problemsregion.textContent = '';
        const h = document.createElement('h3');
        h.className = 'h6';
        h.textContent = str.composerproblemsheading;
        problemsregion.appendChild(h);
        if (problems.length) {
            problemsregion.appendChild(problemList(problems, cell));
        } else {
            const p = document.createElement('p');
            p.className = 'small mb-0';
            p.textContent = str.composernoproblems;
            problemsregion.appendChild(p);
        }
    };

    /**
     * Show the triangle count and an estimated size, as advice.
     */
    const drawBudget = () => {
        if (isModel()) {
            drawModelBudget();
            return;
        }
        // Each placed prop's triangles; each prop's file once (room.glb holds it once, mergeGlb()).
        const placed = placedProps(doc);
        const triangles = triangleCount(meshes)
            + placed.reduce((sum, p) => sum + Math.max(0, Number(p.prop.triangles) || 0), 0);
        let bytes = 2048;
        new Map(placed.map((p) => [p.prop.key, Math.max(0, Number(p.prop.bytes) || 0)])).forEach((n) => {
            bytes += n;
        });
        let signs = 0;
        meshes.forEach((m) => {
            bytes += m.positions.length * 4 + m.normals.length * 4 + (m.uvs ? m.uvs.length * 4 : 0) + m.indices.length * 4;
            if (/^decal-sign-/.test(m.material.name || '')) {
                signs++;
            }
        });
        bytes += signs * SIGNBYTES;
        budgetregion.textContent = '';
        const p = document.createElement('p');
        p.className = 'small mb-0';
        p.textContent = fill(str.composerbudget, {triangles: triangles.toLocaleString(), size: sizeText(bytes, str)});
        budgetregion.appendChild(p);
        const advice = [];
        if (triangles > ADVICETRIANGLES) {
            advice.push(str.composerbudgetheavy);
        }
        if (maxbytes && bytes > maxbytes) {
            advice.push(fill(str.composerbudgetlarge, {size: sizeText(maxbytes, str)}));
        }
        advice.forEach((text) => {
            const a = document.createElement('p');
            a.className = 'small text-warning-emphasis mb-0';
            a.textContent = text;
            budgetregion.appendChild(a);
        });
    };

    /**
     * Draw the placed props in the view (none in a model room), each standing on its level.
     */
    const drawPlacedProps = () => {
        const placed = isModel() ? [] : placedProps(doc);
        view.setProps(placed.map((p) => ({key: p.prop.key, x: Number(p.part.x) || 0, y: levelY(p.part),
            z: Number(p.part.z) || 0, rot: Number(p.part.rot) || 0, level: Number(p.part.level) || 0, part: p.index,
            size: p.prop.size})), propBytes);
    };

    /**
     * The fetched models of the props a room uses, by key; throws when one could not be fetched (the save says which).
     *
     * @param {string[]} keys The props' keys.
     * @param {Array<Uint8Array|null>} loaded Their models, in the same order (null: not fetched).
     * @returns {Map<string, Uint8Array>}
     */
    const propFiles = (keys, loaded) => {
        const missing = keys.find((key, i) => !loaded[i]);
        if (missing !== undefined) {
            const prop = propEntry(catalogue, missing);
            throw new Error(fill(str.composererrorpropload, (prop && prop.name) || missing));
        }
        return new Map(keys.map((key, i) => [key, loaded[i]]));
    };

    /**
     * The room's .glb: the parts' meshes, with every placed prop's model merged in (each prop's file fetched once).
     *
     * @param {Array<Object>} out buildMeshes()'s meshes, sign pictures drawn.
     * @param {Object} composition The composition being saved (a copy: the teacher may go on editing meanwhile).
     * @returns {Promise<Uint8Array>} Rejected when a prop's model cannot be fetched.
     */
    const roomGlb = (out, composition) => {
        const glb = writeGlb(out);
        const placed = placedProps(composition);
        if (!placed.length) {
            return Promise.resolve(glb);
        }
        const keys = [...new Set(placed.map((p) => p.prop.key))];
        return Promise.all(keys.map((key) => propBytes(key))).then((loaded) => {
            const files = propFiles(keys, loaded);
            return mergeGlb(glb, placed.map((p) => ({key: p.prop.key, bytes: files.get(p.prop.key), name: `p${p.index}-prop`,
                matrix: propMatrix(Number(p.part.x) || 0, levelYOf(composition, Number(p.part.level) || 0), Number(p.part.z) || 0,
                    Number(p.part.rot) || 0)})));
        });
    };

    /**
     * Draw everything again after a change; the walk floor follows a moment later.
     */
    const refresh = () => {
        // An undone level may have taken the active one with it.
        active = Math.max(0, Math.min(active, levelsOf(doc).length - 1));
        view.setLevel(active, activeY());
        // Kit or model: the palette, the overlay's cut and the model drawn follow the composition (Undo too).
        const kind = isModel() ? 'model' : 'kit';
        if (kind !== shownkind) {
            shownkind = kind;
            view.setOverlayClip(kind === 'kit');
            drawPalette();
        }
        drawBase();
        if (docKey() !== model.key) {
            loadModel(docKey());
        }
        try {
            meshes = buildMeshes(doc, catalogue);
        } catch (e) {
            Log.error(e);
            meshes = [];
        }
        view.setMeshes(meshes);
        drawPlacedProps();
        drawLevels();
        showHint();
        view.setSky(doc.sky);
        drawSelection();
        drawList();
        drawProps();
        drawBudget();
        undobutton.disabled = !undos.length;
        redobutton.disabled = !redos.length;
        if (walktimer) {
            window.clearTimeout(walktimer);
        }
        walktimer = window.setTimeout(drawWalk, WALKDELAY);
    };

    /**
     * Show what saving did.
     *
     * @param {string} text The message.
     * @param {string} kind 'info', 'success' or 'danger'.
     * @param {Array<Object>} [problems] Problems the server found.
     */
    const showSaved = (text, kind, problems = []) => {
        savestatus.textContent = '';
        savestatus.className = `vrroom-composer-savestatus small text-${kind === 'info' ? 'body-secondary' : kind}`;
        const p = document.createElement('p');
        p.className = 'mb-0';
        p.textContent = text;
        savestatus.appendChild(p);
        if (kind === 'success' && config.editurl) {
            const a = document.createElement('a');
            a.href = config.editurl;
            a.textContent = str.composeropeneditor;
            p.append(' ', a);
        }
        if (problems.length) {
            const h = document.createElement('p');
            h.className = 'mb-0';
            h.textContent = str.composersavedproblems;
            savestatus.append(h, problemList(problems, 0.05));
        }
    };

    /**
     * Save the room: sign pictures, the GLB with the placed props merged in (none for a model room), the preview
     * picture, then mod_vrroom_composer_save.
     */
    const save = () => {
        if (saving) {
            return;
        }
        saving = true;
        if (savebutton) {
            savebutton.disabled = true;
        }
        showSaved(str.composersaving, 'info');
        const pending = new Pending('mod_vrroom/composer_app:save');
        if (titleinput) {
            doc.title = titleinput.value.trim();
        }
        if (!doc.title) {
            doc.title = str.composeruntitled;
        }
        if (!IDPATTERN.test(String(doc.id || ''))) {
            doc.id = idOf(doc.title);
        }
        // A model room sends no model: the server takes the activity's own file the composition names.
        const modelroom = isModel();
        if (modelroom && !docKey()) {
            showSaved(fill(str.composersaveerror, {message: str.composerproblemmodelnone}), 'danger');
            saving = false;
            if (savebutton) {
                savebutton.disabled = false;
            }
            pending.resolve();
            return;
        }
        if (walktimer && !modelroom) {
            // The last change's walk has not run yet: run it now, so the seats are settled before the room is sent.
            clearTimeout(walktimer);
            drawWalk();
        }
        const composition = JSON.stringify(doc);
        const snapshot = JSON.parse(composition);
        const out = buildMeshes(doc, catalogue);
        const signs = out.filter((m) => /^decal-sign-/.test((m.material && m.material.name) || ''));
        Promise.all(signs.map((m) => {
            const [w, h] = faceSize(m);
            const canvas = drawSign(m.material.text, m.material.color || '#1c4a84', m.material.textColor || '#ffffff', w, h);
            return canvasBytes(canvas, 'image/png').then((bytes) => {
                if (bytes) {
                    m.material.image = {mime: 'image/png', bytes: bytes};
                }
                return null;
            });
        })).then(() => view.capturePreview(bounds()))
        .then(blobBytes)
        .then((jpeg) => Promise.all([modelroom ? null : roomGlb(out, snapshot), jpeg]))
        .then(([glb, jpeg]) => Ajax.call([{methodname: 'mod_vrroom_composer_save', args: {
            cmid: Number(config.cmid), packageid: packageid, composition: composition, roomglb: glb ? base64(glb) : '',
            preview: jpeg ? base64(jpeg) : '',
        }}])[0]).then((result) => {
            packageid = Number(result.packageid) || packageid;
            savedjson = composition;
            showSaved(str.composersaved, 'success', Array.isArray(result.problems) ? result.problems : []);
            return null;
        }).catch((error) => {
            const message = (error && (error.message || error.error)) || String(error);
            showSaved(fill(str.composersaveerror, {message: plainMessage(message)}), 'danger');
        }).then(() => {
            saving = false;
            if (savebutton) {
                savebutton.disabled = false;
            }
            pending.resolve();
            return null;
        }).catch(Log.error);
    };

    /**
     * Keys in the view: Enter or Space uses the tool in the middle of the view, R turns, Delete removes, the arrows
     * move, [ and ] change the width, Escape stops a tool;
     * Ctrl+Z and Ctrl+Y undo and redo anywhere outside a text field.
     *
     * @param {KeyboardEvent} e The key.
     */
    const onKey = (e) => { // eslint-disable-line complexity
        const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
        if (typing) {
            return;
        }
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
            e.preventDefault();
            if (key === 'y' || e.shiftKey) {
                redo();
            } else {
                undo();
            }
            return;
        }
        if (e.target !== view.canvas || e.ctrlKey || e.metaKey || e.altKey) {
            return;
        }
        if (e.key === 'Escape') {
            setTool('select');
            return;
        }
        if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault();
            chooseLevel(Math.max(0, Math.min(levelsOf(doc).length - 1, active + (e.key === 'PageUp' ? 1 : -1))));
            return;
        }
        if ((e.key === 'Enter' || e.key === ' ') && tool !== 'select') {
            // Without a pointer: the tool works as a click in the middle of the view would.
            e.preventDefault();
            const rect = view.canvas.getBoundingClientRect();
            onClick({clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2});
            return;
        }
        const row = selectedRow();
        if (!row) {
            return;
        }
        const moves = {ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['z', -1], ArrowDown: ['z', 1]};
        if (moves[e.key]) {
            e.preventDefault();
            const [field, sign] = moves[e.key];
            edit(row.key, field, row.values[field] + sign * grid);
        } else if (key === 'r') {
            e.preventDefault();
            if (row.fields.includes('rot')) {
                edit(row.key, 'rot', (row.values.rot + 90) % 360);
            } else if (row.fields.includes('yaw')) {
                edit(row.key, 'yaw', (row.values.yaw + 90) % 360);
            }
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            remove(row.key);
        } else if ((e.key === '[' || e.key === ']') && row.fields.includes('w')) {
            e.preventDefault();
            edit(row.key, 'w', row.values.w + (e.key === ']' ? grid : -grid));
        }
    };

    root.addEventListener('keydown', onKey);
    if (titleinput) {
        titleinput.addEventListener('input', () => {
            doc.title = titleinput.value.trim();
        });
    }
    if (savebutton) {
        savebutton.addEventListener('click', (e) => {
            e.preventDefault();
            save();
        });
    }
    if (backbutton && backbutton.tagName !== 'A' && config.backurl) {
        backbutton.addEventListener('click', () => {
            window.location.href = config.backurl;
        });
    }
    window.addEventListener('beforeunload', (e) => {
        if (!saving && JSON.stringify(doc) !== savedjson) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    baseradios.forEach((radio) => radio.addEventListener('change', () => {
        if (!radio.checked) {
            return;
        }
        if (radio.value === 'model') {
            setBase('model', isModel() ? doc.base.asset : null);
        } else {
            setBase('kit');
        }
    }));
    if (modelselect) {
        modelselect.addEventListener('change', () => {
            const entry = modelEntry(modelselect.value) || savedEntry(modelselect.value);
            if (entry) {
                setBase('model', entry);
            }
        });
    }
    if (uploadbutton) {
        uploadbutton.addEventListener('click', () => {
            // The room editor's own upload form: the file goes into the activity's assets area.
            uploadAsset({formClass: DEFAULT_FORM.formClass, args: {cmid: Number(config.cmid)}}, 'model', [], uploadbutton)
                .then((asset) => {
                    if (!asset || asset.area !== 'assets' || !asset.filename || !asset.url) {
                        return null;
                    }
                    const entry = {itemid: Number(asset.itemid), filename: String(asset.filename), url: String(asset.url),
                        stats: null};
                    modeldata.models.push(entry);
                    setBase('model', entry);
                    return null;
                }).catch(Notification.exception);
        });
    }

    drawPalette();
    refresh();
    view.frame(bounds());
};
