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
 * Page regions (templates/composer_page.mustache): composer-levels, composer-view, composer-palette, composer-list,
 * composer-problems, composer-budget, composer-props, the title input composer-title, and the buttons
 * data-action="composer-save" and "composer-back". Without composer-view this module does nothing.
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
import {surfaces, obstacles, computeWalk, walkMesh, placeProblems, stairProblems} from 'mod_vrroom/composer_walk-lazy';
import {writeGlb, triangleCount} from 'mod_vrroom/composer_glb-lazy';
import {createPlainView, createView, drawSign, faceSize} from 'mod_vrroom/composer_view-lazy';
import {APPROACH, GRID, LEVELNAMEMOST, MOSTSCREEN, PLACEKINDS, STEP, ZONEHEIGHT, addLevel, applyEdit, changeText,
    chairTurn, copyDoc, defaultName, fieldInput, fieldLabels, fill, flightOf, forward, levelEmpty, levelLabel, levelRules, levelsOf,
    levelY as levelYOf, placeFloor, placeLevel, placeStairs, removeLevel, removeRow, renameLevel, render as renderList, setCeiling,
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
    'composerproblemunreachedsome', 'composerproblemplace', 'composerproblemother', 'composernoproblems',
    'composerproblemsheading', 'composerproblemunreachedlevel', 'composerproblemstairlanding',
    'composerproblemstairexact', 'composerproblemstairbadlevels', 'composerproblemstairlandingend',
    'composerbudget', 'composerbudgetheavy', 'composerbudgetlarge', 'composersizekb', 'composersizemb',
    'composersaving', 'composersaved', 'composersavedproblems', 'composersaveerror', 'composeropeneditor',
    'composeruntitled',
];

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
 * @param {Object} config {cmid, packageid, maxbytes, backurl, editurl}, and optionally composition (JSON or null) and
 *     catalogue (object or JSON); without them they are read from the root's data-composition and data-catalogue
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
const start = (viewregion, config, str) => {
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
     * Name a chair or a bench as a seat: at its seat height, facing its front, with the approach point in front.
     *
     * @param {MouseEvent} e The click.
     */
    const placeSeat = (e) => {
        const hit = view.hitBoxes(e, partBoxes(['chair', 'bench'], active));
        if (!hit) {
            announce(str.composererrornoseat);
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
    const showHint = () => {
        const group = tool.split(':')[0];
        const name = toolLabel(tool);
        let text = str.composerhintselect;
        if (tool === 'part:wall') {
            text = first ? str.composerhintwallnext : str.composerhintwall;
        } else if (tool === 'place:zone') {
            text = first ? str.composerhintzonenext : str.composerhintzone;
        } else if (tool === 'place:seat') {
            text = str.composerhintseat;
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
        } else if (group === 'part') {
            text = fill(str.composerhintpart, {name: name});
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
     * Draw the palette: the select tool, the catalogue's parts with doors and windows, and the places.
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
        group(str.composerpaletteparts, Object.keys(catalogue.parts).map((type) => `part:${type}`)
            .concat(['opening:door', 'opening:window']));
        group(str.composerpaletteplaces, PLACEKINDS.map((kind) => `place:${kind}`));
        setTool(tool);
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
     * A problem in words.
     *
     * @param {Object} problem {code, name?, cells?, centre?, level?, end?}
     * @param {number} cell The walk grid's cell (metres).
     * @returns {string}
     */
    const problemText = (problem, cell) => {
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
                        x: shown(problem.centre[0]), z: shown(problem.centre[1]), area: shown(problem.cells * cell * cell)});
                }
                if (Array.isArray(problem.centre)) {
                    return fill(str.composerproblemunreached, {x: shown(problem.centre[0]), z: shown(problem.centre[1]),
                        area: shown(problem.cells * cell * cell)});
                }
                return str.composerproblemunreachedsome;
            case 'placeunreached':
                return fill(str.composerproblemplace, {name: problem.name || ''});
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
        const triangles = triangleCount(meshes);
        let bytes = 2048;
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
     * Draw everything again after a change; the walk floor follows a moment later.
     */
    const refresh = () => {
        // An undone level may have taken the active one with it.
        active = Math.max(0, Math.min(active, levelsOf(doc).length - 1));
        view.setLevel(active, activeY());
        try {
            meshes = buildMeshes(doc, catalogue);
        } catch (e) {
            Log.error(e);
            meshes = [];
        }
        view.setMeshes(meshes);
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
     * Save the room: sign pictures, the GLB, the preview picture, then mod_vrroom_composer_save.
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
        const composition = JSON.stringify(doc);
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
        .then((jpeg) => ({glb: writeGlb(out), jpeg: jpeg}))
        .then(({glb, jpeg}) => Ajax.call([{methodname: 'mod_vrroom_composer_save', args: {
            cmid: Number(config.cmid), packageid: packageid, composition: composition, roomglb: base64(glb),
            preview: jpeg ? base64(jpeg) : '',
        }}])[0]).then((result) => {
            packageid = Number(result.packageid) || packageid;
            savedjson = composition;
            showSaved(str.composersaved, 'success', Array.isArray(result.problems) ? result.problems : []);
            return null;
        }).catch((error) => {
            const message = (error && (error.message || error.error)) || String(error);
            showSaved(fill(str.composersaveerror, {message: message}), 'danger');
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

    drawPalette();
    refresh();
    view.frame(bounds());
};
