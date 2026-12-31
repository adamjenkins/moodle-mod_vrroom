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
 * The room editor's inspector: a labelled field for every property of the selected object, so
 * that everything the 3D gizmo does can also be done with numbers and the keyboard.
 *
 * The hotspot authoring fields (title, text, position, linked question) follow mod_gear's hotspot
 * form; here they edit the vrroom-scene/1 document through the shared model.
 *
 * In a photo room (a 360° photo as the surroundings) things are placed by direction: the fields
 * are direction, height angle and distance from the centre instead of position and rotation.
 *
 * @module     mod_vrroom/editor_inspector-lazy
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Config from 'core/config';
import Templates from 'core/templates';
import Notification from 'core/notification';
import Pending from 'core/pending';
import {getStrings, getString} from 'core/str';
import {keyOf, labelOf} from 'mod_vrroom/editor_labels-lazy';
import {exhibitKey, findRef, findScene, namedInRoom, swapRolePlaces, swapRoomExhibits,
    teachersOwn} from 'mod_vrroom/editor_model-lazy';
import {assetsOfKind, findAsset, parseKey, refKey, toRef} from 'mod_vrroom/editor_assets-lazy';
import {boundsOf, envKey, fitToEnvironment, floorOf, keepInside, moveStation} from 'mod_vrroom/editor_layout-lazy';
import {LIMITS, dropPlacements, isPhotoScene, makePhotoScene, placementOf, setPlacement} from 'mod_vrroom/editor_photo-lazy';
import {KIND as ROOMLABEL, MAX_COORD, MAX_SIZE, MAX_TEXT, MIN_SIZE, clampSize, setLabelField}
    from 'mod_vrroom/editor_roomlabels-lazy';
import {DISC_STRINGS, applyDisc, discFields} from 'mod_vrroom/editor_skydisc-lazy';
import {TOOL_STRINGS, applyCanvas, applyDark, applyLane, applyStruck, applyTool, canvasFields, darkFields, laneFields, toolFields}
    from 'mod_vrroom/editor_tools-lazy';
import {SHADOW_STRINGS, applyShadow, shadowFields} from 'mod_vrroom/editor_shadow-lazy';
import {STRIKE_STRINGS, applyStrike, strikeFields} from 'mod_vrroom/editor_strikes-lazy';
import {HANDLE_STRINGS, applyHandle, handleFields, hasHandle, mayHandle} from 'mod_vrroom/editor_handles-lazy';
import {HELD_STRINGS, applyGesture, applyHeld, gestureFields, heldFields} from 'mod_vrroom/editor_held-lazy';
import {LINE_STRINGS, applyLine, hasLine, lineFields} from 'mod_vrroom/editor_lines-lazy';
import {drawHelp} from 'mod_vrroom/editor_help';

/** Lang strings the inspector uses, by key (component mod_vrroom unless given). */
const STRINGKEYS = [
    'editorname', 'editorpositionx', 'editorpositiony', 'editorpositionz', 'editorrotationx', 'editorrotationy',
    'editorrotationz', 'editorscalex', 'editorscaley', 'editorscalez', 'editorcentrex', 'editorcentrey', 'editorcentrez',
    'editorsizex', 'editorsizey', 'editorsizez', 'editoryaw', 'editortitle', 'editortext', 'editortextformat',
    'editororblabel', 'editororbhelp', 'editoraddpaint', 'editorpaintword', 'editorpaintbackground',
    'editoraddroomlabel', 'editorroomlabelhelp', 'editorroomlabelsize',
    'editorroomlabeltext',
    'editorquestion', 'editornoquestion', 'editorzone', 'editornozone', 'editoropens', 'editornothing', 'editorfile',
    'editorfar', 'editorroomprop',
    'editornofile', 'editorfit', 'editorwidth', 'editorheight', 'editorshape', 'editorshape_box', 'editorshape_cylinder',
    'editorshape_sphere', 'editorcolour', 'editortargetscene', 'editortargetspawn', 'editormedia', 'editormedia_audio',
    'editormedia_video', 'editorloop', 'editorautoplay', 'editorenvironment', 'editorenvironmentfile', 'editorenvironmentpreset',
    'editorenvironmentmodel', 'editorsky', 'editorarscale', 'editorarscalehint', 'editorrenamescene',
    'editoraddhotspot', 'editoraddmodel', 'editoraddimage', 'editoraddtext', 'editoraddzone', 'editoraddspawn',
    'editorroleplace', 'editorrolename', 'editorroleprompt', 'editorroleplacepartner', 'editorroleplacesreset',
    'editorroleplacesresethint', 'editorenvnofloor',
    'editoraddportal', 'editoraddgrabbable', 'editoraddmedia', 'editoraddprop', 'editorquestionunavailable',
    'editorenvironmentmissing', 'envpreviewmissing', 'envpreviewmodel', 'envpreviewnone',
    'packagegroup', 'packageupload', 'composermakeroom',
    'editorenvironmentpanorama', 'editorpanoramaupload', 'editorpanoramapreview', 'editornorthoffset',
    'editorplacementyaw', 'editorplacementpitch', 'editorplacementdistance', 'editorpicturealt', 'editorpicturealtlong',
    'editoraddexhibit', 'editorexhibitpackage',
    'packagedownload', 'editorexhibitmissing', 'editorexhibittool_parts', 'editorexhibittool_layers',
    'editorexhibittool_time', 'editorexhibitopenat', 'editorexhibitopenspeed', 'editorexhibitopenpaused',
    'editorexhibitopenlayer', 'editorexhibitfollow', 'editorexhibittool_cut', 'editorexhibittool_xray',
    'editorexhibittool_readouts', 'editorexhibittool_explode', 'editorexhibitopencut', 'editorexhibitopenexplode',
    'editorexhibitopensim', 'editorexhibitroom', 'editorexhibitdrive', 'editorexhibitdrivenone', 'editorexhibitdrivespeed',
    'editorexhibitdrivelamps', 'editorexhibitstuck', 'logicturnpart', 'logicturnaxis',
    'editorexhibitopenxray', 'editorexhibitplinth', 'editorexhibitopenparts', 'editorexhibittool_inside',
    'editorphysical', 'editorphysicalon', 'editorphysicsbody', 'editorphysicsbody_dynamic', 'editorphysicsbody_fixed',
    'editorphysicsmass', 'editorphysicsshape', 'editorphysicsshape_item', 'editorphysicscalm', 'editorphysicssnap',
    'editorphysicscarry', 'editorphysicseverygrip', 'editorphysicsneeds',
    'editorphysicscount', 'editorphysicsgap', 'editorphysicscontainer', 'editorphysicscapacity', 'editorphysicsfillmass',
    'editorphysicssource', 'editorphysicssource_none', 'editorphysicssource_water', 'editorphysicsplate',
    'editorphysicsplateweight', 'editorphysicsplateopens', 'editorphysicsscenecalm', 'editorphysicscountlarge',
    'editorphysicsgapzero', 'editorguidesroom', 'editorportalbeyond', 'editorportalframe', ...LINE_STRINGS, ...STRIKE_STRINGS,
    ...DISC_STRINGS, ...HANDLE_STRINGS, ...HELD_STRINGS, ...SHADOW_STRINGS, ...TOOL_STRINGS, 'editoraddcanvas',
];

/** @var {number} Most people a thing too heavy for one may need (scene_validator::MAX_NEEDS). */
export const MAX_NEEDS = 4;

/** @var {number} Most things one exhibit sets going (scene_validator::MAX_DRIVES). */
export const MAX_DRIVES = 4;

/** @var {number} The fastest of them, turns a minute (graph_validator::MAX_TURN_SPEED). */
const MAX_TURN_SPEED = 120;

/** Shapes a physical thing's body may take (runtime physics.js settingsOf()). */
const PHYSICSSHAPES = ['box', 'sphere', 'cylinder'];

/** Gap between the copies of a set when it gives none (physics.js settingsOf()). */
const SETGAP = 0.1;

/** A set of more copies than this is advised against (each is a body: building and sharing them is slow). */
export const LARGESET = 2000;

/**
 * Advice on a set of copies: the lang string (mod_vrroom) for its count and for its gap, or '' for none.
 *
 * @param {number} count How many copies.
 * @param {number} gap The gap (m) between them.
 * @returns {Object} {count: string, gap: string}
 */
export const setAdvice = (count, gap) => ({
    count: Number(count) > LARGESET ? 'editorphysicscountlarge' : '',
    gap: Number(count) > 1 && Number(gap) <= 0 ? 'editorphysicsgapzero' : '',
});

/**
 * The things a plate may open, by id and name: the room's items and props other than the plate that are not physical
 * (a door or a plain prop rises; a ball or a rod is moved by the physics, not raised), and any id it already opens.
 *
 * @param {Object} scene The room.
 * @param {Object} plate The item or prop that is the plate.
 * @returns {Object[]} [{id, name}]
 */
export const plateTargets = (scene, plate) => {
    const opens = isObject(plate.physics) && isObject(plate.physics.plate) && Array.isArray(plate.physics.plate.opens)
        ? plate.physics.plate.opens.map(String) : [];
    const shown = (Array.isArray(scene.interactables) ? scene.interactables : [])
        .concat(Array.isArray(scene.props) ? scene.props : [])
        .filter((o) => o && o.id && o.id !== plate.id && !isObject(o.physics))
        .map((o) => ({id: String(o.id), name: displayName(o)}));
    opens.filter((id) => !shown.some((o) => o.id === id)).forEach((id) => shown.push({id: id, name: id}));
    return shown;
};

/**
 * Whether a value is a plain object.
 *
 * @param {*} value Value.
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Change one setting of a physical thing, writing only what differs from the default (physics.js settingsOf()), so
 * the document stays small. Values come from the inspector's fields; anything unusable changes nothing.
 *
 * @param {Object} scene Draft scene (its physics.calm is the default of calm).
 * @param {Object} target Draft item or prop.
 * @param {string} key The setting: '' (physical or not), body, mass, shape, calm, snap, carry, every_grip,
 *     needs, set.count, set.gap,
 *     container, container.capacity, container.fillmass, source, plate, plate.weight or plate.opens:<id>.
 * @param {*} raw Field value (string, or boolean for a checkbox).
 * @returns {boolean} False when the value is not usable.
 */
export const applyPhysics = (scene, target, key, raw) => { // eslint-disable-line complexity
    if (key === '') {
        if (raw) {
            target.physics = isObject(target.physics) ? target.physics : {};
        } else {
            delete target.physics;
        }
        return true;
    }
    if (!isObject(target.physics)) {
        return false;
    }
    const p = target.physics;
    const text = typeof raw === 'string' ? raw.trim() : raw;
    const n = Number(text);
    const blank = text === '';
    const finite = !blank && typeof text === 'string' && Number.isFinite(n);
    /**
     * Set a key of an object, or drop it when the value is the default.
     *
     * @param {Object} object Object.
     * @param {string} name Key.
     * @param {*} value Value.
     * @param {*} dflt Default.
     */
    const put = (object, name, value, dflt) => {
        if (value === dflt) {
            delete object[name];
        } else {
            object[name] = value;
        }
    };
    if (key.startsWith('plate.opens:')) {
        if (!isObject(p.plate)) {
            return false;
        }
        const id = key.slice('plate.opens:'.length);
        let opens = Array.isArray(p.plate.opens) ? p.plate.opens.filter((o) => typeof o === 'string') : [];
        opens = raw ? Array.from(new Set(opens.concat([id]))) : opens.filter((o) => o !== id);
        p.plate.opens = opens;
        return true;
    }
    switch (key) {
        case 'body':
            if (text === 'fixed') {
                p.body = 'fixed';
                // Only a moving thing is picked up, so it needs no hands either.
                delete p.carry;
                delete p.needs;
            } else {
                delete p.body;
            }
            return true;
        case 'mass':
            if (blank) {
                delete p.mass;
                return true;
            }
            if (!finite || n <= 0) {
                return false;
            }
            put(p, 'mass', Math.round(n * 1e6) / 1e6 || n, 1);
            return true;
        case 'shape':
            put(p, 'shape', PHYSICSSHAPES.includes(text) ? text : undefined, undefined);
            return true;
        case 'calm':
            // The default is the room's (scene.physics.calm).
            put(p, 'calm', !!raw, !!(isObject(scene.physics) && scene.physics.calm === true));
            return true;
        case 'carry':
            put(p, 'carry', !!raw, true);
            if (!raw) {
                delete p.needs;
            }
            return true;
        case 'needs':
            // Too heavy for one (DESIGN-shared-state §7.1): 2 to 4 people carry it; one is the default, stored as nothing.
            if (blank || n === 1) {
                delete p.needs;
                return true;
            }
            if (!finite || !Number.isInteger(n) || n < 1 || n > MAX_NEEDS || p.body === 'fixed' || p.carry === false) {
                return false;
            }
            p.needs = n;
            return true;
        case 'snap':
            // Off unless asked (physics.js settingsOf()); the Rods preset asks.
            put(p, 'snap', !!raw, false);
            return true;
        case 'every_grip':
            put(p, 'every_grip', !!raw, false);
            return true;
        case 'set.count': {
            if (blank) {
                delete p.set;
                return true;
            }
            if (!finite || n < 1 || n > 99999) {
                return false;
            }
            const count = Math.floor(n);
            if (count === 1) {
                delete p.set;
            } else {
                p.set = Object.assign({}, isObject(p.set) ? p.set : {}, {count: count});
            }
            return true;
        }
        case 'set.gap': {
            if (!isObject(p.set)) {
                return false;
            }
            const spacing = Array.isArray(p.set.spacing) && p.set.spacing.length === 3 ? p.set.spacing.slice() : null;
            if (blank) {
                delete p.set.spacing;
                return true;
            }
            if (!finite) {
                return false;
            }
            const gap = Math.round(n * 1e4) / 1e4;
            if (spacing) {
                // Any y and z the document has stay.
                spacing[0] = gap;
                p.set.spacing = spacing;
            } else if (gap !== SETGAP) {
                p.set.spacing = [gap, 0, 0];
            }
            return true;
        }
        case 'container':
            if (raw) {
                p.container = isObject(p.container) ? p.container : {};
            } else {
                delete p.container;
            }
            return true;
        case 'container.capacity':
        case 'container.fillmass': {
            if (!isObject(p.container)) {
                return false;
            }
            const name = key.split('.')[1];
            if (blank) {
                delete p.container[name];
                return true;
            }
            if (!finite || n < (name === 'capacity' ? 1 : 0)) {
                return false;
            }
            if (name === 'capacity') {
                // One fill is the default of a carried container; a fixed one holds any number.
                put(p.container, name, Math.floor(n), p.body === 'fixed' ? undefined : 1);
            } else {
                put(p.container, name, Math.round(n * 1e4) / 1e4, 1);
            }
            return true;
        }
        case 'source':
            if (typeof text === 'string' && /^[a-z][a-z0-9_]*$/.test(text)) {
                p.source = text;
            } else {
                delete p.source;
            }
            return true;
        case 'plate':
            if (raw) {
                p.plate = isObject(p.plate) ? p.plate : {weight: 1};
            } else {
                delete p.plate;
            }
            return true;
        case 'plate.weight':
            if (!isObject(p.plate) || !finite || n < 0) {
                return false;
            }
            p.plate.weight = Math.round(n * 1e4) / 1e4;
            return true;
    }
    return false;
};

/** Core text format strings. */
const FORMATKEYS = [['formattext', '0'], ['formathtml', '1'], ['formatplain', '2'], ['formatmarkdown', '4']];

/** Default light set of an uploaded environment model. */
const MODELLIGHTS = [
    {type: 'ambient', intensity: 0.8},
    {type: 'directional', intensity: 0.9, position: [4, 10, 6]},
];

/** Default walkable bounds of an uploaded environment model. */
const MODELBOUNDS = {min: [-9, 0, -9], max: [9, 0, 9]};

/**
 * Format a number for a field.
 *
 * @param {*} value Value.
 * @param {number} fallback Default.
 * @returns {string}
 */
const num = (value, fallback = 0) => {
    const n = Number(value);
    return String(Number.isFinite(n) ? Math.round(n * 1000) / 1000 : fallback);
};

/**
 * Read a value at a dot path.
 *
 * @param {Object} object Object.
 * @param {string} path Path such as 'position.0'.
 * @returns {*}
 */
const getPath = (object, path) => path.split('.').reduce((o, key) => (o === null || o === undefined ? undefined : o[key]),
    object);

/**
 * Write a value at a dot path, creating objects and 3-vectors on the way.
 *
 * @param {Object} object Object.
 * @param {string} path Path.
 * @param {*} value Value; undefined deletes the key.
 * @param {number[]} vectordefault Default of a missing vector.
 */
const setPath = (object, path, value, vectordefault = [0, 0, 0]) => {
    const keys = path.split('.');
    let target = object;
    for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i];
        const nextisindex = /^\d+$/.test(keys[i + 1]);
        if (target[key] === null || typeof target[key] !== 'object') {
            target[key] = nextisindex ? vectordefault.slice() : {};
        }
        target = target[key];
    }
    const last = keys[keys.length - 1];
    if (value === undefined) {
        delete target[last];
    } else {
        target[last] = value;
    }
};

/**
 * The things an exhibit may set going, by id and name: the room's items and props but itself, and any id it names already.
 *
 * @param {Object} scene The room.
 * @param {Object} exhibit The placed exhibit.
 * @returns {Object[]} [{id, name}]
 */
export const driveTargets = (scene, exhibit) => {
    const list = (Array.isArray(scene.interactables) ? scene.interactables : [])
        .concat(Array.isArray(scene.props) ? scene.props : [])
        .filter((o) => o && o.id && o.id !== exhibit.id)
        .map((o) => ({id: String(o.id), name: displayName(o) || String(o.id)}));
    (Array.isArray(exhibit.drives) ? exhibit.drives : []).map((drive) => String(drive.object))
        .filter((id) => !list.some((o) => o.id === id)).forEach((id) => list.push({id: id, name: id}));
    return list;
};

/**
 * Change one field of what an exhibit sets going.
 *
 * @param {Object} exhibit The placed exhibit (changed).
 * @param {string} path drives.<n>.<object, part, axis, speed or lamps>; the n after the last adds one.
 * @param {string|boolean} raw The field's value; no object takes the entry away.
 * @returns {boolean} False when the value is not usable (nothing changes).
 */
export const applyDrive = (exhibit, path, raw) => {
    const [, n, key] = path.split('.');
    const list = (Array.isArray(exhibit.drives) ? exhibit.drives : []).map((drive) => Object.assign({}, drive));
    const drive = list[Number(n)];
    const text = String(raw).trim();
    if (key === 'object') {
        if (!text) {
            list.splice(Number(n), 1);
        } else if (drive) {
            drive.object = text;
        } else if (list.length < MAX_DRIVES) {
            list.push({object: text, axis: 'z', speed: 2});
        }
    } else if (!drive) {
        return false;
    } else if (key === 'speed') {
        const speed = Number(raw);
        if (!text || !speed || Math.abs(speed) > MAX_TURN_SPEED) {
            return false;
        }
        drive.speed = speed;
    } else if (key === 'axis') {
        drive.axis = text;
    } else if (key === 'lamps' ? raw : text) {
        drive[key] = key === 'lamps' ? true : text;
    } else {
        delete drive[key];
    }
    if (list.length) {
        exhibit.drives = list;
    } else {
        delete exhibit.drives;
    }
    return true;
};

/**
 * The display name of an object.
 *
 * @param {Object} object Scene object.
 * @returns {string}
 */
export const displayName = (object) => {
    if (!object) {
        return '';
    }
    if (typeof object.name === 'string' && object.name.trim() !== '') {
        return object.name;
    }
    if (object.content && typeof object.content.title === 'string' && object.content.title.trim() !== '') {
        return object.content.title;
    }
    // A role-play place with no role: its pair and side ("check_in (a)").
    if (typeof object.pair === 'string' && (object.side === 'a' || object.side === 'b')) {
        return `${object.pair} (${object.side})`;
    }
    // A room label (no kind, unlike an object): its text.
    if (object.kind === undefined && typeof object.text === 'string' && object.text.trim() !== '') {
        return object.text;
    }
    return String(object.id || '');
};

/**
 * A room prop's name as a person reads it: "suitcase" is "Suitcase", "coffee_cup" "Coffee cup".
 *
 * @param {string} name The prop's name in the room.
 * @returns {string}
 */
export const propLabel = (name) => {
    const words = String(name).replace(/[_-]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Start the inspector.
 *
 * @param {HTMLElement} container The inspector region.
 * @param {Object} model The editor model.
 * @param {Object} context {assets, presets, questions, info, actions: {deleteSelection, duplicateSelection, upload,
 *     keptInside, environmentFitted}}; it adds actions.focusField(path).
 * @returns {Promise<Object>} {refresh(), destroy()}
 */
export const init = (container, model, context) => {
    // A photo-only editor loads its photo wording for some keys (mod_vrroom/editor_labels keyOf()).
    const keys = STRINGKEYS.map((key) => ({key: key, load: keyOf(key), component: 'mod_vrroom'}))
        .concat(FORMATKEYS.map(([key]) => ({key: key, load: key, component: 'core'})));
    return getStrings(keys.map((k) => ({key: k.load, component: k.component}))).then((values) => {
        const str = {};
        keys.forEach((k, i) => {
            // The backend may give its own words for some labels (mod_vrroom/editor_labels).
            str[k.key] = k.component === 'mod_vrroom' ? labelOf(k.key, values[i]) : values[i];
        });
        return start(container, model, context, str);
    });
};

/**
 * Run the inspector once its strings are loaded.
 *
 * @param {HTMLElement} container The inspector region.
 * @param {Object} model The editor model.
 * @param {Object} context Editor context.
 * @param {Object} str Strings by key.
 * @returns {Object} {refresh(), destroy()}
 */
const start = (container, model, context, str) => {
    let destroyed = false;
    let renderid = 0;
    // What the last apply() had to do on its own (set while a change is applied, read right after).
    let report = {clamped: false, fitted: null, blockers: []};
    // Where things were in each of the surroundings this editor has left (fitToEnvironment()'s memory), per room.
    const placememory = new Map();
    // Id of the field to focus once the next drawing is done (focusField()).
    let pendingfocus = null;
    // The button to focus then (a selector; lineButton()).
    let pendingbutton = '';

    /**
     * The room composer's page for this activity (the editor root's data-cmid), or '' outside VR room's own editor.
     *
     * @returns {string}
     */
    const composerUrl = () => {
        const root = container.closest('[data-region="vrroom-editor"][data-cmid]');
        const cmid = root ? Number(root.dataset.cmid) : 0;
        return cmid > 0 ? `${Config.wwwroot}/mod/vrroom/compose.php?id=${cmid}` : '';
    };

    const kindlabels = {
        environment: str.editorenvironment, spawn: str.editoraddspawn, zone: str.editoraddzone, prop: str.editoraddprop,
        roleplace: str.editorroleplace,
        hotspot: str.editoraddhotspot, model: str.editoraddmodel, image: str.editoraddimage, text: str.editoraddtext,
        portal: str.editoraddportal, grabbable: str.editoraddgrabbable, media: str.editoraddmedia,
        exhibit: str.editoraddexhibit, roomlabel: str.editoraddroomlabel, paint: str.editoraddpaint,
        canvas: str.editoraddcanvas,
    };

    /**
     * An exhibit's fields: which exhibit, which tools students have, the state it opens in, following
     * (amendment b of the exhibit design: the package offers, the teacher decides).
     *
     * @param {Object} object The exhibit item.
     * @param {Object} scene Its room.
     * @returns {Object[]}
     */
    const exhibitFields = (object, scene) => {
        const exhibits = Array.isArray(context.info.exhibits) ? context.info.exhibits : [];
        const ex = exhibits.find((e) => e.key === exhibitKey(object)) || null;
        const list = [];
        if (object.builtin) {
            // The room's own exhibit (contract C1): no package to choose; removing it keeps it out of this room.
            list.push(field('exhibit-room', str.editorexhibitroom, '', 'heading'));
        } else {
            const options = exhibits.filter((e) => !e.builtin)
                .map((e) => option(e.key, `${e.title} (${e.version})`, e.key === object.package));
            if (!ex) {
                options.unshift(option(object.package || '', str.editorexhibitmissing, true));
            }
            // The chosen exhibit's file, to download as it was uploaded (packagedownload.php).
            list.push(selectField(str.editorexhibitpackage, 'package', 'select', options,
                ex && ex.downloadurl ? {download: {url: ex.downloadurl, label: `${str.packagedownload}: ${ex.title}`}} : {}));
        }
        list.push(...driveFields(object, scene, ex));
        const tools = object.tools || {};
        const has = {parts: !ex || ex.parts.length > 0, layers: !ex || ex.layers.length > 0, time: !ex || !!ex.time,
            cut: !ex || !!ex.cut, xray: !ex || ex.layers.some((l) => l.xray), explode: !ex || !!ex.explode,
            readouts: !ex || (ex.readouts || []).length > 0, inside: !ex || !!ex.inside};
        ['parts', 'layers', 'time', 'cut', 'xray', 'explode', 'readouts', 'inside'].forEach((tool) => {
            if (!has[tool]) {
                return;
            }
            let label = str[`editorexhibittool_${tool}`];
            if (tool === 'cut' && ex && ex.open && ex.open.length) {
                // Parts that are not closed show gaps when cut: say which.
                label += ` ${str.editorexhibitopenparts.replace('{$a}', ex.open.join(', '))}`;
            }
            list.push(field(`tools-${tool}`, label, `tools.${tool}`, 'checkbox', {checked: tools[tool] !== false}));
        });
        list.push(...exhibitOpenFields(ex, object.opens_with || {}));
        list.push(numberField(str.editorexhibitplinth, 'plinth', num(object.plinth, 0), '0.05', {min: '0', max: '2'}));
        list.push(field('follow', str.editorexhibitfollow, 'follow', 'checkbox', {checked: object.follow !== false}));
        return list;
    };

    /**
     * What an exhibit sets going (applyDrive()): each thing with its part, axis, speed and lamps, and room for one more.
     *
     * @param {Object} object The exhibit item.
     * @param {Object} scene Its room.
     * @param {Object|null} ex The exhibit's description.
     * @returns {Object[]} None for an exhibit that drives nothing.
     */
    const driveFields = (object, scene, ex) => {
        const set = Array.isArray(object.drives) ? object.drives : [];
        if (!set.length && !(ex && ex.drives)) {
            return [];
        }
        const things = driveTargets(scene, object);
        const rows = set.concat(set.length < MAX_DRIVES ? [null] : []);
        return [textField(str.editorexhibitstuck, 'stuck', object.stuck)].concat(rows.flatMap((drive, i) => {
            const at = (key, label, extra) => field(`drives-${i}-${key}`, label, `drives.${i}.${key}`, 'drive', extra);
            const chosen = drive ? String(drive.object) : '';
            const name = str.editorexhibitdrive.replace('{$a}', String(i + 1));
            const own = (label) => `${name}: ${label}`;
            const row = [at('object', name, {isselect: true, options: [option('', str.editorexhibitdrivenone, !chosen)]
                .concat(things.map((o) => option(o.id, o.name, o.id === chosen)))})];
            return !drive ? row : row.concat([
                at('part', own(str.logicturnpart), {istext: true, value: drive.part || ''}),
                at('axis', own(str.logicturnaxis), {isselect: true,
                    options: ['x', 'y', 'z'].map((a) => option(a, a, a === (drive.axis || 'z')))}),
                at('speed', own(str.editorexhibitdrivespeed), {isnumber: true, value: drive.speed, step: '0.5',
                    min: String(-MAX_TURN_SPEED), max: String(MAX_TURN_SPEED)}),
                at('lamps', own(str.editorexhibitdrivelamps), {ischeckbox: true, checked: drive.lamps === true}),
            ]);
        }));
    };

    /**
     * The state an exhibit opens in: time, speed, paused; layers shown and seen through; cut; apart.
     *
     * @param {Object|null} ex The exhibit's package.
     * @param {Object} opens The item's opens_with.
     * @returns {Object[]}
     */
    const exhibitOpenFields = (ex, opens) => {
        const list = [];
        if (ex && ex.time) {
            list.push(numberField(str.editorexhibitopenat, 'opens_with.t', num(opens.t, 0), '0.05',
                {min: '0', max: String(ex.time.loop)}));
            list.push(numberField(str.editorexhibitopenspeed, 'opens_with.speed', num(opens.speed, 1), '0.05', {min: '0.01'}));
            list.push(field('opens-paused', str.editorexhibitopenpaused, 'opens_with.paused', 'checkbox',
                {checked: opens.paused !== false}));
        }
        if (ex) {
            const shown = Array.isArray(opens.layers) ? opens.layers : ex.layers.filter((l) => l.default).map((l) => l.id);
            ex.layers.forEach((l) => list.push(field(`opens-layer-${l.id}`, str.editorexhibitopenlayer.replace('{$a}',
                l.title || l.id), `opens_with.layers.${l.id}`, 'exhibitlayer', {ischeckbox: true, checked: shown.includes(l.id)})));
            const see = Array.isArray(opens.xray) ? opens.xray : [];
            ex.layers.filter((l) => l.xray).forEach((l) => list.push(field(`opens-xray-${l.id}`,
                str.editorexhibitopenxray.replace('{$a}', l.title || l.id), `opens_with.xray.${l.id}`, 'exhibitlayer',
                {ischeckbox: true, checked: see.includes(l.id)})));
            if (ex.cut) {
                list.push(field('opens-cut', str.editorexhibitopencut, 'opens_with.cut', 'exhibitcut',
                    {ischeckbox: true, checked: opens.cut !== undefined && opens.cut !== null}));
            }
            if (ex.explode) {
                list.push(numberField(str.editorexhibitopenexplode, 'opens_with.explode', num(opens.explode, 0), '0.05',
                    {min: '0', max: '1'}));
            }
            // A simulation's starting values: buttons' choices as a list, numbers within the parameter's limits.
            const start = opens.sim && typeof opens.sim === 'object' ? opens.sim : {};
            (ex.sim && ex.sim.available ? ex.sim.params : []).forEach((p) => {
                const label = str.editorexhibitopensim.replace('{$a}', p.title);
                const value = Number.isFinite(Number(start[p.id])) ? Number(start[p.id]) : p.default;
                if (Array.isArray(p.choices) && p.choices.length) {
                    list.push(selectField(label, `opens_with.sim.${p.id}`, 'selectint',
                        p.choices.map((c) => option(String(c.value), c.title, c.value === value))));
                } else {
                    list.push(numberField(label, `opens_with.sim.${p.id}`, String(value), String(p.step || 'any'),
                        {min: String(p.min), max: String(p.max)}));
                }
            });
        }
        return list;
    };

    /* Field builders. */
    const field = (id, label, path, type, extra = {}) => Object.assign({
        id: id, label: label, path: path, type: type,
        isnumber: ['number', 'numbernull', 'placement', 'northoffset'].includes(type),
        istext: type === 'text',
        istextarea: type === 'textarea',
        isselect: ['select', 'selectnull', 'selectint', 'fileref', 'grabsource', 'envsource', 'targetscene'].includes(type),
        ischeckbox: type === 'checkbox',
        iscolour: type === 'colour',
        isheading: type === 'heading',
    }, extra);
    const idOf = (path) => path.replace(/[^A-Za-z0-9]+/g, '-');
    const textField = (label, path, value) => field(idOf(path), label, path, 'text', {value: value === undefined ? '' : value});
    const numberField = (label, path, value, step = '0.1', extra = {}) => field(idOf(path), label, path, 'number',
        Object.assign({value: value, step: step}, extra));
    const vectorFields = (labels, path, vector, fallback, step = '0.1') => labels.map((label, i) => numberField(label,
        `${path}.${i}`, num(Array.isArray(vector) ? vector[i] : undefined, fallback[i]), step));
    const option = (value, label, selected) => ({value: value, label: label, selected: !!selected});
    const selectField = (label, path, type, options, extra = {}) => field(idOf(path), label, path, type,
        Object.assign({options: options}, extra));

    const POSITION = [str.editorpositionx, str.editorpositiony, str.editorpositionz];
    const ROTATION = [str.editorrotationx, str.editorrotationy, str.editorrotationz];
    const SCALE = [str.editorscalex, str.editorscaley, str.editorscalez];
    const CENTRE = [str.editorcentrex, str.editorcentrey, str.editorcentrez];
    const SIZE = [str.editorsizex, str.editorsizey, str.editorsizez];
    const shapeOptions = (value) => ['box', 'cylinder', 'sphere'].map((s) => option(s, str[`editorshape_${s}`], value === s));

    /**
     * The Physical section of a grabbable, a model or a prop: whether it is physical, and then how it moves, what it
     * weighs, its shape, calm, carrying, a set of copies, a container, a source and a plate (physics.js settingsOf()).
     *
     * @param {Object} scene The room.
     * @param {Object} object The item or prop.
     * @returns {Object[]}
     */
    const physicsFields = (scene, object) => { // eslint-disable-line complexity
        const physical = isObject(object.physics);
        const list = [field('physics-heading', str.editorphysical, '', 'heading'),
            field('physics-on', str.editorphysicalon, 'physics', 'physics', {ischeckbox: true, checked: physical})];
        if (!physical) {
            return list;
        }
        const p = object.physics;
        const fixed = p.body === 'fixed';
        const scenecalm = isObject(scene.physics) && scene.physics.calm === true;
        const check = (id, label, path, checked) => field(id, label, path, 'physics', {ischeckbox: true, checked: checked});
        const number = (id, label, path, value, step, min, max) => field(id, label, path, 'physics',
            {isnumber: true, value: value, step: step, min: min, max: max});
        const select = (id, label, path, options) => field(id, label, path, 'physics', {isselect: true, options: options});
        // A field's advice (setAdvice()) as its hint, which the field is described by.
        const advised = (key, id) => (key ? {hint: str[key], hintid: `vrroom-insp-${id}-hint`} : {});
        list.push(select('physics-body', str.editorphysicsbody, 'physics.body', ['dynamic', 'fixed']
            .map((b) => option(b, str[`editorphysicsbody_${b}`], (b === 'fixed') === fixed))));
        if (!fixed) {
            const mass = Number(p.mass);
            list.push(number('physics-mass', str.editorphysicsmass, 'physics.mass',
                String(Number.isFinite(mass) && mass > 0 ? mass : 1), 'any', '0'));
        }
        const shapes = [option('', str.editorphysicsshape_item, !PHYSICSSHAPES.includes(p.shape))]
            .concat(PHYSICSSHAPES.map((s) => option(s, str[`editorshape_${s}`], p.shape === s)));
        list.push(select('physics-shape', str.editorphysicsshape, 'physics.shape', shapes));
        list.push(check('physics-calm', str.editorphysicscalm, 'physics.calm', p.calm === undefined ? scenecalm : !!p.calm));
        if (p.calm === undefined ? scenecalm : !!p.calm) {
            list.push(check('physics-snap', str.editorphysicssnap, 'physics.snap', p.snap === true));
        }
        if (!fixed) {
            list.push(check('physics-carry', str.editorphysicscarry, 'physics.carry', p.carry !== false));
            if (p.carry !== false) {
                // Too heavy for one: how many people carry it (1 to 4; one is everyday).
                list.push(number('physics-needs', str.editorphysicsneeds, 'physics.needs',
                    String(Number.isInteger(p.needs) ? p.needs : 1), '1', '1', String(MAX_NEEDS)));
                list.push(check('physics-everygrip', str.editorphysicseverygrip, 'physics.every_grip', p.every_grip === true));
            }
        }
        const set = isObject(p.set) ? p.set : null;
        const count = set ? Math.max(1, Math.floor(Number(set.count)) || 1) : 1;
        // At most 99999: a copy is named <id>#<n> when shared, n at most 5 digits (scene_validator::MAX_SET_COUNT).
        const gap = set && Array.isArray(set.spacing) && set.spacing.length === 3 ? num(set.spacing[0], SETGAP) : SETGAP;
        // The advice weighs the whole step between copies (a set spaced along z has an x gap of 0 and is fine).
        const step = set && Array.isArray(set.spacing) && set.spacing.length === 3
            ? Math.hypot(...set.spacing.map((v) => num(v, 0))) : SETGAP;
        const advice = setAdvice(count, step);
        list.push(Object.assign(number('physics-set-count', str.editorphysicscount, 'physics.set.count', String(count), '1',
            '1', '99999'), advised(advice.count, 'physics-set-count')));
        if (set) {
            list.push(Object.assign(number('physics-set-gap', str.editorphysicsgap, 'physics.set.gap', gap, '0.01'),
                advised(advice.gap, 'physics-set-gap')));
        }
        const container = isObject(p.container) ? p.container : null;
        list.push(check('physics-container', str.editorphysicscontainer, 'physics.container', !!container));
        if (container) {
            const capacity = Number(container.capacity);
            // A fixed container (a tub) holds any number; a carried one (a bucket) one by default.
            const nocapacity = fixed ? '' : '1';
            list.push(number('physics-container-capacity', str.editorphysicscapacity, 'physics.container.capacity',
                Number.isInteger(capacity) && capacity >= 1 ? String(capacity) : nocapacity, '1', '1'));
            list.push(number('physics-container-fillmass', str.editorphysicsfillmass, 'physics.container.fillmass',
                num(container.fillmass, 1), '0.1', '0'));
        }
        const source = typeof p.source === 'string' ? p.source : '';
        const sources = [option('', str.editorphysicssource_none, source === ''),
            option('water', str.editorphysicssource_water, source === 'water')];
        if (source !== '' && source !== 'water') {
            // A source word the editor has no name for (a hand-written document) stays.
            sources.push(option(source, source, true));
        }
        list.push(select('physics-source', str.editorphysicssource, 'physics.source', sources));
        const plate = isObject(p.plate) ? p.plate : null;
        list.push(check('physics-plate', str.editorphysicsplate, 'physics.plate', !!plate));
        if (plate) {
            list.push(number('physics-plate-weight', str.editorphysicsplateweight, 'physics.plate.weight',
                num(plate.weight, 1), '1', '0'));
            // Which things it opens: the room's other items and props that are not physical, by name (a checkbox each).
            const opens = Array.isArray(plate.opens) ? plate.opens.map(String) : [];
            // A function replacement: a name's '$&' or '$1' stays as written.
            plateTargets(scene, object).forEach((o, i) => list.push(check(`physics-opens-${i}`,
                str.editorphysicsplateopens.replace('{$a}', () => o.name), `physics.plate.opens:${o.id}`,
                opens.includes(o.id))));
        }
        return list;
    };

    /**
     * A select of the files of a kind, with an Upload button.
     *
     * @param {string} label Label.
     * @param {string} path Path of the file reference.
     * @param {Object|null} current Current file reference.
     * @param {string} kind Asset kind.
     * @param {string[]} areas Allowed areas.
     * @param {string} type fileref or grabsource.
     * @param {string|null} nonelabel Label of the "no file" option, if allowed.
     * @returns {Object} Field.
     */
    const fileField = (label, path, current, kind, areas, type, nonelabel) => {
        const options = [];
        if (nonelabel !== null) {
            options.push(option('', nonelabel, !current));
        }
        const assets = assetsOfKind(context.assets, kind, areas);
        assets.forEach((asset) => options.push(option(refKey(asset), asset.filename, findAsset([asset], current))));
        if (current && !findAsset(assets, current)) {
            options.push(option(refKey(current), String(current.filename || ''), true));
        }
        if (nonelabel === null && !current) {
            options.unshift(option('', str.editornofile, true));
        }
        return selectField(label, path, type, options, {uploadkind: kind});
    };

    /**
     * The fields of the selected thing.
     *
     * @param {Object} doc Document.
     * @param {Object} ref Selection.
     * @returns {Object|null} {heading, fields, candelete, canduplicate}
     */
    const describe = (doc, ref) => { // eslint-disable-line complexity
        const scene = findScene(doc, ref.scene);
        const object = findRef(doc, ref);
        if (!scene || !object) {
            return null;
        }
        const fields = [];
        let kind = ref.kind;

        const photo = isPhotoScene(scene);
        const features = (context.info && context.info.features) || {};
        // An editor whose kinds leave out models (an assignment's tour) offers no model surroundings.
        const allowmodels = !Array.isArray(features.kinds) || features.kinds.includes('model');

        if (ref.kind === 'environment') {
            const env = scene.environment || {};
            fields.push(textField(str.editorrenamescene, 'name', scene.name));
            // Presets and room-pack rooms, one optgroup per group in the order the server lists them.
            const envkey = env.type === 'pack' ? `${env.pack}/${env.room}` : null;
            const groups = new Map();
            Object.keys(context.presets).forEach((id) => {
                const entry = context.presets[id];
                const label = String(entry.group || str.editorenvironmentpreset);
                if (!groups.has(label)) {
                    groups.set(label, []);
                }
                const selected = entry.kind === 'pack' ? envkey === id : (env.type === 'preset' && env.preset === id);
                groups.get(label).push(option(`preset:${id}`, String(entry.name || id), selected));
            });
            const models = allowmodels ? assetsOfKind(context.assets, 'model', ['environment', 'assets']) : [];
            const modeloptions = models.map((asset) => option(`file:${refKey(asset)}`, asset.filename,
                env.type === 'model' && findAsset([asset], env.file)));
            if (env.type === 'model' && env.file && !findAsset(models, env.file)) {
                modeloptions.push(option(`file:${refKey(env.file)}`, String(env.file.filename || ''), true));
            }
            // 360° photos, and an entry that uploads a new one.
            const photos = assetsOfKind(context.assets, 'panorama', ['environment', 'assets']);
            const photooptions = photos.map((asset) => option(`photo:${refKey(asset)}`, asset.filename,
                photo && findAsset([asset], env.file)));
            if (photo && env.file && !findAsset(photos, env.file)) {
                photooptions.push(option(`photo:${refKey(env.file)}`, String(env.file.filename || ''), true));
            }
            photooptions.push(option('upload:panorama', str.editorpanoramaupload, false));
            const optgroups = Array.from(groups, ([label, options]) => ({label: label, options: options}));
            if (modeloptions.length) {
                optgroups.push({label: str.editorenvironmentmodel, options: modeloptions});
            }
            optgroups.push({label: str.editorenvironmentpanorama, options: photooptions});
            // A room file (.vrpack): a whole room with its seats, slots and stages.
            if (features.packages && context.actions && context.actions.uploadPackage) {
                optgroups.push({label: str.packagegroup, options: [option('upload:package', str.packageupload, false)]});
            }
            // A room from a room pack shows its credit, or that this site lacks it.
            const extra = {options: [], optgroups: optgroups, uploadkind: allowmodels ? 'model' : null};
            // "Make a room": the activity's own editor opens the room composer (compose.php) for it.
            if (features.packages && context.actions && context.actions.uploadPackage && composerUrl()) {
                extra.actionname = 'composer';
                extra.actionlabel = str.composermakeroom;
            }
            if (envkey !== null) {
                const entry = context.presets[envkey];
                extra.hint = entry && !entry.missing && entry.creditlabel ? entry.creditlabel : str.editorenvironmentmissing;
                extra.hintid = 'vrroom-insp-environment-hint';
            }
            // A picture of the chosen room; the inspector re-renders on every change, so it follows the select.
            if (photo) {
                // The full photo can be far larger than a page should load: the server's preview (the phone-sized
                // copy, or the photo itself when it is no wider), else a placeholder.
                const asset = env.file ? findAsset(context.assets, env.file) : null;
                const small = asset && asset.previewurl ? String(asset.previewurl) : null;
                extra.preview = {url: small, alt: String((env.file && env.file.filename) || ''),
                    caption: String((env.file && env.file.filename) || ''), placeholder: small ? '' : str.editorpanoramapreview};
            } else if (env.type === 'model') {
                extra.preview = {url: null, alt: '', caption: String((env.file && env.file.filename) || ''),
                    placeholder: str.envpreviewmodel};
            } else {
                let previewkey = null;
                if (envkey !== null) {
                    previewkey = envkey;
                } else if (env.type === 'preset') {
                    previewkey = env.preset;
                }
                const entry = previewkey !== null && Object.prototype.hasOwnProperty.call(context.presets, previewkey)
                    ? context.presets[previewkey] : null;
                const url = entry && !entry.missing && entry.previewurl ? String(entry.previewurl) : null;
                const name = entry ? String(entry.name || previewkey) : String(previewkey || '');
                let placeholder = '';
                if (!url) {
                    placeholder = (!entry || entry.missing) ? str.envpreviewmissing : str.envpreviewnone;
                }
                extra.preview = {url: url, alt: name, caption: name, placeholder: placeholder};
            }
            fields.push(field('environment', str.editorenvironmentfile, 'environment', 'envsource', extra));
            if (photo) {
                fields.push(field('environment-northoffset', str.editornorthoffset, 'environment.northoffset', 'northoffset',
                    {value: num(env.northoffset), step: '1', min: '-180', max: '180'}));
            }
            fields.push(field('environment-sky', str.editorsky, 'environment.sky', 'colour',
                {value: /^#[0-9a-fA-F]{6}$/.test(env.sky || '') ? env.sky.toLowerCase() : '#20242a'}));
            if (!photo) {
                fields.push(...discFields(env, roomOf(env), str, field));
            }
            // Whom the room's guides know: guide.js nextTask().
            if (scene.guides === 'room' || (Array.isArray(scene.characters) && scene.characters.some((c) => c.guide === true))) {
                fields.push(field('scene-guides', str.editorguidesroom, 'guides', 'sceneguides',
                    {ischeckbox: true, checked: scene.guides === 'room'}));
            }
            fields.push(...gestureFields(scene, str, {field: field, option: option}));
            if (photo) {
                // No AR in a photo room.
                return {heading: kindlabels.environment, fields: fields, candelete: false, canduplicate: false};
            }
            fields.push(...darkFields(scene, str, {field: field, option: option}));
            fields.push(...shadowFields(scene, str, {field: field, option: option}));
            fields.push(...laneFields(scene, str, {field: field, option: option}));
            // The room's role-play places: the activity's own once moved or re-worded; this brings the room's back.
            const roomplaces = envkey !== null && context.presets[envkey] && Array.isArray(context.presets[envkey].roleplaces)
                ? context.presets[envkey].roleplaces : [];
            if (roomplaces.length || (Array.isArray(scene.roleplaces) && scene.roleplaces.length)) {
                fields.push(field('roleplaces-reset', str.editorroleplacesresethint, '', 'action',
                    {actionname: 'resetroleplaces', actionlabel: str.editorroleplacesreset}));
            }
            // All the room's physical things calm (rods on a table): physics.js settingsOf().
            fields.push(field('physics-scenecalm', str.editorphysicsscenecalm, 'physics.calm', 'scenecalm',
                {ischeckbox: true, checked: isObject(scene.physics) && scene.physics.calm === true}));
            const arscale = scene.xr && scene.xr.arscale !== null && scene.xr.arscale !== undefined ? num(scene.xr.arscale) : '';
            fields.push(field('xr-arscale', str.editorarscale, 'xr.arscale', 'numbernull', {value: arscale, step: '0.01',
                min: '0.01', max: '1', help: str.editorarscalehint}));
            return {heading: kindlabels.environment, fields: fields, candelete: false, canduplicate: false};
        }

        if (ref.kind === 'spawn') {
            fields.push(textField(str.editorname, 'name', object.name));
            if (!photo) {
                // In a photo room every start point is the centre; only the direction it faces counts.
                fields.push(...vectorFields(POSITION, 'position', object.position, [0, 0, 0]));
            }
            fields.push(numberField(str.editoryaw, 'yaw', num(object.yaw), '1'));
            const spawns = Array.isArray(scene.spawn) ? scene.spawn : [];
            return {heading: kindlabels.spawn, fields: fields, candelete: spawns.length > 1, canduplicate: true};
        }

        if (ref.kind === 'roleplace') {
            // One side of a role-play pair: who stands here, what they are told, where and which way.
            const partner = (Array.isArray(scene.roleplaces) ? scene.roleplaces : [])
                .find((p) => p && p.pair === object.pair && p.side !== object.side);
            fields.push(field(idOf('name'), str.editorrolename, 'name', 'text', {value: object.name || '',
                hint: partner ? `${str.editorroleplacepartner}: ${displayName(partner)}` : '',
                hintid: 'vrroom-insp-role-partner'}));
            fields.push(field(idOf('prompt'), str.editorroleprompt, 'prompt', 'textarea', {value: object.prompt || '',
                maxlength: 400}));
            fields.push(...vectorFields(POSITION, 'position', object.position, [0, 0, 0]));
            fields.push(numberField(str.editoryaw, 'yaw', num(object.yaw), '1'));
            return {heading: kindlabels.roleplace, fields: fields, candelete: true, canduplicate: false};
        }

        if (ref.kind === ROOMLABEL) {
            // A room label (DESIGN-room-labels §2): its text, its height and where its centre is, within room_labels'
            // limits; every field goes through editor_roomlabels setLabelField().
            fields.push(field('text', str.editorroomlabeltext, 'text', ROOMLABEL, {istext: true, value: object.text || '',
                maxlength: MAX_TEXT, help: str.editorroomlabelhelp}));
            fields.push(field('size', str.editorroomlabelsize, 'size', ROOMLABEL, {isnumber: true,
                value: String(clampSize(object.size)), step: '0.05', min: String(MIN_SIZE), max: String(MAX_SIZE)}));
            POSITION.forEach((label, i) => fields.push(field(`position-${i}`, label, `position.${i}`, ROOMLABEL,
                {isnumber: true, value: num(Array.isArray(object.position) ? object.position[i] : undefined, 0), step: '0.1',
                    min: String(-MAX_COORD), max: String(MAX_COORD)})));
            return {heading: kindlabels.roomlabel, fields: fields, candelete: true, canduplicate: true};
        }

        if (ref.kind === 'zone') {
            fields.push(textField(str.editorname, 'name', object.name));
            fields.push(...vectorFields(CENTRE, 'center', object.center, [0, 1.5, 0]));
            fields.push(...vectorFields(SIZE, 'size', object.size, [3, 3, 3]));
            if (!photo) {
                fields.push(...strikeFields(scene, object, str, field));
            }
            return {heading: kindlabels.zone, fields: fields, candelete: true, canduplicate: true};
        }

        if (ref.kind === 'prop') {
            fields.push(textField(str.editorname, 'name', object.name));
            fields.push(selectField(str.editorshape, 'shape', 'select', shapeOptions(object.shape)));
            fields.push(...vectorFields(POSITION, 'position', object.position, [0, 0, 0]));
            fields.push(...vectorFields(ROTATION, 'rotation', object.rotation, [0, 0, 0], '1'));
            fields.push(...vectorFields(SIZE, 'size', object.size, [1, 1, 1]));
            fields.push(field('color', str.editorcolour, 'color', 'colour',
                {value: /^#[0-9a-fA-F]{6}$/.test(object.color || '') ? object.color.toLowerCase() : '#d9d4cc'}));
            if (!photo) {
                fields.push(...physicsFields(scene, object));
            }
            return {heading: kindlabels.prop, fields: fields, candelete: true, canduplicate: true};
        }

        // Interactables.
        kind = object.kind;
        const zones = Array.isArray(scene.zones) ? scene.zones : [];
        const items = Array.isArray(scene.interactables) ? scene.interactables : [];
        fields.push(textField(str.editorname, 'name', object.name));
        if (photo) {
            const p = placementOf(object);
            fields.push(field('placement-yaw', str.editorplacementyaw, 'placement.yaw', 'placement',
                {value: num(p.yaw), step: '1', min: String(LIMITS.yaw[0]), max: String(LIMITS.yaw[1])}));
            fields.push(field('placement-pitch', str.editorplacementpitch, 'placement.pitch', 'placement',
                {value: num(p.pitch), step: '1', min: String(LIMITS.pitch[0]), max: String(LIMITS.pitch[1])}));
            fields.push(field('placement-distance', str.editorplacementdistance, 'placement.distance', 'placement',
                {value: num(p.distance), step: '0.1', min: String(LIMITS.distance[0]), max: String(LIMITS.distance[1])}));
        } else {
            fields.push(...vectorFields(POSITION, 'position', object.position, [0, 0, 0]));
            if (kind !== 'hotspot') {
                fields.push(...vectorFields(ROTATION, 'rotation', object.rotation, [0, 0, 0], '1'));
            }
        }
        if (!photo || zones.length) {
            fields.push(selectField(str.editorzone, 'zone', 'selectnull', [option('', str.editornozone, !object.zone)]
                .concat(zones.map((z) => option(z.id, displayName(z), object.zone === z.id)))));
        }

        const opensField = () => selectField(str.editoropens, 'opens', 'selectnull',
            [option('', str.editornothing, !object.opens)].concat(items
                .filter((i) => i.kind === 'hotspot' && i.id !== object.id)
                .map((i) => option(i.id, displayName(i), object.opens === i.id))));

        if (kind === 'hotspot') {
            const content = object.content || {};
            fields.push(textField(str.editortitle, 'content.title', content.title));
            fields.push(field('content-text', str.editortext, 'content.text', 'textarea', {value: content.text || ''}));
            const format = String(content.textformat === undefined ? '1' : content.textformat);
            fields.push(selectField(str.editortextformat, 'content.textformat', 'select',
                FORMATKEYS.map(([key, value]) => option(value, str[key], format === value))));
            const graph = doc.graph || {};
            const questions = (Array.isArray(graph.objectives) ? graph.objectives : [])
                .filter((o) => o && o.type === 'answer_question');
            const qoptions = [option('', str.editornoquestion, !content.question)]
                .concat(questions.map((o) => option(String(o.slot), `${o.title || o.id} (${o.slot})`,
                    Number(content.question) === Number(o.slot))));
            if (content.question && !questions.some((o) => Number(o.slot) === Number(content.question))) {
                qoptions.push(option(String(content.question), str.editorquestionunavailable, true));
            }
            if (features.questions !== false) {
                fields.push(selectField(str.editorquestion, 'content.question', 'selectint', qoptions));
            }
        } else if (kind === 'model' && typeof object.prop === 'string') {
            // One of the room's own props: which one (drawn at the prop's own size, so no file, fit or scale).
            const env = scene.environment || {};
            const def = env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
            const names = (def && Array.isArray(def.props) ? def.props : []).map((p) => String(p.name));
            if (!names.includes(object.prop)) {
                names.push(object.prop);
            }
            fields.push(selectField(str.editorroomprop, 'prop', 'select',
                names.map((n) => option(n, propLabel(n), n === object.prop))));
            fields.push(opensField());
        } else if (kind === 'model') {
            fields.push(fileField(str.editorfile, 'file', object.file || null, 'model', ['models', 'assets'], 'fileref', null));
            fields.push(numberField(str.editorfit, 'fit', num(object.fit, 1), '0.1', {min: '0.01'}));
            fields.push(...vectorFields(SCALE, 'scale', object.scale, [1, 1, 1]));
            fields.push(opensField());
        } else if (kind === 'image') {
            fields.push(fileField(str.editorfile, 'file', object.file || null, 'image', ['media', 'assets'], 'fileref', null));
            if (typeof object.slot !== 'string') {
                // A picture in a room's slot takes the slot's size.
                fields.push(numberField(str.editorwidth, 'width', num(object.width, 1.6), '0.1', {min: '0.01'}));
            }
            // Any length; a long description is advised against, not refused (scene_validator::MAX_ALT).
            const alt = object.alt || '';
            fields.push(field('alt', str.editorpicturealt, 'alt', 'textarea', Object.assign({value: alt},
                alt.length > 1000 ? {hint: str.editorpicturealtlong, hintid: 'vrroom-insp-alt-hint'} : {})));
            fields.push(opensField());
        } else if (kind === 'paint') {
            if (typeof object.text === 'string') {
                fields.push(field('painttext', str.editorpaintword, 'text', 'text', {value: object.text, maxlength: 60}));
            }
            if (object.file) {
                fields.push(field('paintcutout', str.editorpaintbackground, 'cutout', 'checkbox',
                    {checked: object.cutout !== false}));
            } else if (!Array.isArray(object.lines)) {
                fields.push(field('paintcolour', str.editorcolour, 'colour', 'colour', {value: object.colour}));
            }
            fields.push(field('alt', str.editorpicturealt, 'alt', 'textarea', {value: object.alt || ''}));
        } else if (kind === 'canvas') {
            fields.push(numberField(str.editorwidth, 'width', num(object.width, 0.9), '0.05', {min: '0.1', max: '6'}));
            fields.push(numberField(str.editorheight, 'height', num(object.height, 0.65), '0.05', {min: '0.1', max: '6'}));
            fields.push(field('canvasground', str.editorcanvasground, 'ground', 'colour', {value: object.ground || '#f6f1e6'}));
            fields.push(fileField(str.editorcanvaspicture, 'file', object.file || null, 'image', ['media', 'assets'], 'fileref',
                str.editornofile));
            fields.push(...canvasFields(object, str, {field: field, option: option}));
        } else if (kind === 'orb') {
            // A group talk orb: its label names the group; its colour rings its members (scene_validator orb).
            fields.push(field('orblabel', str.editororblabel, 'label', 'text', {value: object.label || '', maxlength: 40,
                help: str.editororbhelp}));
            fields.push(field('orbcolour', str.editorcolour, 'colour', 'colour',
                {value: /^#[0-9a-fA-F]{6}$/.test(object.colour || '') ? object.colour.toLowerCase() : '#3d8bfd'}));
        } else if (kind === 'text') {
            fields.push(field('text', str.editortext, 'text', 'textarea', {value: object.text || ''}));
            fields.push(numberField(str.editorwidth, 'width', num(object.width, 2), '0.1', {min: '0.01'}));
        } else if (kind === 'portal') {
            const target = object.target || {};
            if (!photo) {
                // In a photo room a portal is a round marker: its size is the run mode's.
                fields.push(numberField(str.editorwidth, 'width', num(object.width, 1.2), '0.1', {min: '0.01'}));
                fields.push(numberField(str.editorheight, 'height', num(object.height, 2.2), '0.1', {min: '0.01'}));
                fields.push(field('portalframe', str.editorportalframe, 'frame', 'checkbox', {checked: object.frame !== false}));
                fields.push(field('portalcolour', str.editorcolour, 'colour', 'colour',
                    {value: /^#[0-9a-fA-F]{6}$/.test(object.colour || '') ? object.colour.toLowerCase() : '#6ea8fe'}));
                fields.push(fileField(str.editorportalbeyond, 'file', object.file || null, 'image', ['media', 'assets'], 'fileref',
                    str.editornofile));
            }
            fields.push(selectField(str.editortargetscene, 'target.scene', 'targetscene',
                (doc.scenes || []).map((s) => option(s.id, displayName(s), target.scene === s.id))));
            const targetscene = findScene(doc, target.scene);
            const spawns = targetscene && Array.isArray(targetscene.spawn) ? targetscene.spawn : [];
            const soptions = spawns.map((s) => option(s.id, displayName(s), target.spawn === s.id));
            if (!spawns.some((s) => s.id === target.spawn)) {
                soptions.unshift(option('', str.editornothing, true));
            }
            fields.push(selectField(str.editortargetspawn, 'target.spawn', 'select', soptions));
        } else if (kind === 'grabbable') {
            fields.push(fileField(str.editorfile, 'file', object.file || null, 'model', ['models', 'assets'], 'grabsource',
                str.editornofile));
            if (object.file) {
                fields.push(numberField(str.editorfit, 'fit', num(object.fit, 0.3), '0.1', {min: '0.01'}));
            } else {
                fields.push(selectField(str.editorshape, 'shape', 'select', shapeOptions(object.shape)));
                fields.push(...vectorFields(SIZE, 'size', object.size, [0.3, 0.3, 0.3]));
                fields.push(field('color', str.editorcolour, 'color', 'colour',
                    {value: /^#[0-9a-fA-F]{6}$/.test(object.color || '') ? object.color.toLowerCase() : '#d4af37'}));
            }
        } else if (kind === 'media') {
            const mediatype = object.media === 'video' ? 'video' : 'audio';
            fields.push(selectField(str.editormedia, 'media', 'select', ['audio', 'video']
                .map((m) => option(m, str[`editormedia_${m}`], mediatype === m))));
            fields.push(fileField(str.editorfile, 'file', object.file || null, mediatype, ['media', 'assets'], 'fileref', null));
            if (mediatype === 'video') {
                fields.push(numberField(str.editorwidth, 'width', num(object.width, 1.6), '0.1', {min: '0.01'}));
            }
            fields.push(field('loop', str.editorloop, 'loop', 'checkbox', {checked: object.loop === true}));
            fields.push(field('autoplay', str.editorautoplay, 'autoplay', 'checkbox', {checked: object.autoplay === true}));
        } else if (kind === 'exhibit') {
            fields.push(...exhibitFields(object, scene));
        }
        if (!photo && ['hotspot', 'model', 'image'].includes(kind)) {
            fields.push(field('far', str.editorfar, 'far', 'checkbox', {checked: object.far === true}));
        }
        // One thing moves it: a line, the physics or a hand on its handle.
        const handled = hasHandle(object);
        if (kind === 'model' && !photo && !handled && !object.with) {
            fields.push(...lineFields(scene, object, str, {field: field, option: option}));
        }
        if ((kind === 'grabbable' || kind === 'model') && !photo && !hasLine(object) && !handled && !object.with) {
            fields.push(...physicsFields(scene, object));
        }
        if (!photo && (handled || mayHandle(Object.assign({kind: kind}, object)))) {
            fields.push(...handleFields(scene, object, str, {field: field, option: option}));
        }
        if (!photo) {
            fields.push(...heldFields(scene, object, str, {field: field, option: option}));
            fields.push(...toolFields(scene, object, str, {field: field, option: option}));
        }
        if (!photo) {
            fields.push(...strikeFields(scene, object, str, field));
        }
        return {heading: kindlabels[kind] || '', fields: fields, candelete: true, canduplicate: true};
    };

    /**
     * Apply one field's value to the selected thing in a draft document.
     *
     * @param {Object} draft Draft document.
     * @param {Object} ref Selection.
     * @param {string} path Field path.
     * @param {string} type Field type.
     * @param {*} raw Field value (string or boolean).
     * @returns {boolean} False when the value is not usable (nothing changes).
     */
    const apply = (draft, ref, path, type, raw) => { // eslint-disable-line complexity
        const scene = findScene(draft, ref.scene);
        if (!scene) {
            return false;
        }
        const target = ref.kind === 'environment' ? scene : findRef(draft, ref);
        if (!target) {
            return false;
        }
        switch (type) {
            case ROOMLABEL: {
                if (!setLabelField(target, path, raw)) {
                    return false;
                }
                if (path.startsWith('position.')) {
                    // Keep it inside the room.
                    report.clamped = keepInside(ROOMLABEL, target, boundsOf(scene));
                }
                return true;
            }
            case 'number': {
                const value = Number(raw);
                if (raw === '' || !Number.isFinite(value)) {
                    return false;
                }
                const sizes = /^(size|scale)\.\d$/.test(path) || ['width', 'height', 'fit'].includes(path);
                if (sizes && value <= 0) {
                    return false;
                }
                const fallback = path.startsWith('scale') || path.startsWith('size') ? [1, 1, 1] : [0, 0, 0];
                if (target.kind === 'paint') {
                    // Its relief was of the wall where it lay.
                    delete target.relief;
                }
                const before = ref.kind === 'zone' && Array.isArray(target.center) ? target.center.map(Number) : null;
                setPath(target, path, Math.round(value * 1000) / 1000, getPath(target, path.split('.')[0]) || fallback);
                if (/^(position|center)\.\d$/.test(path)) {
                    // Keep it inside the room; a zone takes its station along.
                    const bounds = boundsOf(scene);
                    report.clamped = keepInside(ref.kind, target, bounds);
                    if (before && Array.isArray(target.center)) {
                        moveStation(scene, target.id, target.center.map((v, i) => Number(v) - before[i]), bounds);
                    }
                }
                return true;
            }
            case 'placement': {
                const value = Number(raw);
                const key = path.split('.')[1];
                if (raw === '' || !Number.isFinite(value) || !LIMITS[key]) {
                    return false;
                }
                if (key !== 'yaw' && (value < LIMITS[key][0] || value > LIMITS[key][1])) {
                    return false;
                }
                const p = placementOf(target);
                p[key] = value;
                setPlacement(target, p.yaw, p.pitch, p.distance);
                return true;
            }
            case 'northoffset': {
                const value = Number(raw);
                if (raw === '' || !Number.isFinite(value) || value < -180 || value > 180 || !scene.environment) {
                    return false;
                }
                scene.environment.northoffset = Math.round(value * 10) / 10;
                return true;
            }
            case 'numbernull': {
                if (raw === '') {
                    setPath(target, path, null);
                    return true;
                }
                const value = Number(raw);
                if (!Number.isFinite(value) || value < 0.01 || value > 1) {
                    return false;
                }
                setPath(target, path, Math.round(value * 1000) / 1000);
                return true;
            }
            case 'text':
            case 'textarea':
            case 'select':
                if (target.kind === 'paint' && path === 'text' && !String(raw).trim()) {
                    // A painted word has letters, or it is deleted.
                    return false;
                }
                setPath(target, path, String(raw));
                return true;
            case 'colour':
                if (!/^#[0-9a-fA-F]{6}$/.test(String(raw))) {
                    return false;
                }
                setPath(target, path, String(raw).toLowerCase());
                return true;
            case 'exhibitlayer': {
                // One layer of the opening state (shown, or seen through): the shown list starts as the package's
                // default layers, the see-through list empty.
                const [, which, id] = path.split('.');
                const ex = (Array.isArray(context.info.exhibits) ? context.info.exhibits : [])
                    .find((e) => e.key === exhibitKey(target));
                const opens = target.opens_with && typeof target.opens_with === 'object' ? target.opens_with : {};
                const defaults = ex && which === 'layers' ? ex.layers.filter((l) => l.default).map((l) => l.id) : [];
                let shown = Array.isArray(opens[which]) ? opens[which].slice() : defaults;
                shown = raw ? Array.from(new Set(shown.concat([id]))) : shown.filter((l) => l !== id);
                setPath(target, 'opens_with', Object.assign({}, opens, {[which]: shown}));
                return true;
            }
            case 'exhibitcut': {
                // Opens cut: at the middle of its plane's range (students move it from there).
                const ex = (Array.isArray(context.info.exhibits) ? context.info.exhibits : [])
                    .find((e) => e.key === exhibitKey(target));
                const range = ex && ex.cut ? ex.cut.planes[0] : null;
                const opens = target.opens_with && typeof target.opens_with === 'object' ? target.opens_with : {};
                setPath(target, 'opens_with', Object.assign({}, opens, {cut: raw && range ? (range.min + range.max) / 2 : null}));
                return true;
            }
            case 'checkbox':
                setPath(target, path, !!raw);
                if (path === 'far' && !raw) {
                    delete target.far;
                }
                return true;
            case 'drive':
                return applyDrive(target, path, raw);
            case 'line':
                return applyLine(scene, target, path.slice('line.'.length), raw,
                    {newId: model.newId, barrier: str.editorridebarrier});
            case 'handle':
                return applyHandle(scene, target, path.slice('handle.'.length), raw,
                    {stop: str.editorhandlestop, button: str.editorhandle});
            case 'held':
                return applyHeld(scene, target, path.slice('held.'.length), raw, str);
            case 'gesture':
                return applyGesture(scene, path.slice('gesture.'.length), raw, str, model.newId);
            case 'shadow':
                return applyShadow(scene, path.slice('shadow.'.length), raw, str, model.newId);
            case 'tool':
                return applyTool(scene, target, path.slice('tool.'.length), raw);
            case 'struck':
                return applyStruck(scene, target, path.slice('struck.'.length), raw);
            case 'dark':
                return applyDark(scene, path.slice('dark.'.length), raw);
            case 'lane':
                return applyLane(scene, path.slice('lane.'.length), raw, str, model.newId);
            case 'canvas':
                return applyCanvas(target, path.slice('canvas.'.length), raw);
            case 'skydisc':
                return isObject(scene.environment)
                    && applyDisc(scene.environment, roomOf(scene.environment), path.slice('skydisc.'.length), raw);
            case 'strike':
                return applyStrike(scene, target, path.slice('strike.'.length), raw);
            case 'physics':
                return applyPhysics(scene, target, path === 'physics' ? '' : path.slice('physics.'.length), raw);
            case 'sceneguides':
                if (raw) {
                    scene.guides = 'room';
                } else {
                    delete scene.guides;
                }
                return true;
            case 'scenecalm':
                if (raw) {
                    scene.physics = Object.assign({}, isObject(scene.physics) ? scene.physics : {}, {calm: true});
                } else if (isObject(scene.physics)) {
                    delete scene.physics.calm;
                    if (!Object.keys(scene.physics).length) {
                        delete scene.physics;
                    }
                }
                return true;
            case 'selectnull':
                setPath(target, path, raw === '' ? undefined : String(raw));
                return true;
            case 'selectint':
                setPath(target, path, raw === '' ? null : parseInt(raw, 10));
                return true;
            case 'fileref': {
                const ref2 = parseKey(String(raw));
                if (!ref2 && target.kind === 'portal' && target.file) {
                    // A door needs no picture.
                    delete target.file;
                    return true;
                }
                if (!ref2) {
                    return false;
                }
                setPath(target, path, ref2);
                return true;
            }
            case 'grabsource': {
                if (raw === '') {
                    delete target.file;
                    delete target.fit;
                    if (!['box', 'cylinder', 'sphere'].includes(target.shape)) {
                        target.shape = 'box';
                    }
                    return true;
                }
                const ref2 = parseKey(String(raw));
                if (!ref2) {
                    return false;
                }
                target.file = ref2;
                if (!(Number(target.fit) > 0)) {
                    target.fit = 0.3;
                }
                return true;
            }
            case 'targetscene': {
                const destination = findScene(draft, String(raw));
                if (!destination) {
                    return false;
                }
                const spawns = Array.isArray(destination.spawn) ? destination.spawn : [];
                target.target = {scene: destination.id, spawn: spawns.length ? spawns[0].id : ''};
                return true;
            }
            case 'envsource':
                return applyEnvironment(scene, String(raw), draft.graph);
        }
        return false;
    };

    /**
     * What the editor knows of a room from a room pack.
     *
     * @param {Object} [env] The surroundings.
     * @returns {Object|null} The room {roleplaces, exhibits, ...}; null for other surroundings, or when the pack has gone.
     */
    const roomOf = (env) => (env && env.type === 'pack' && context.presets[`${env.pack}/${env.room}`]) || null;

    // Which choice of surroundings is the last one made.
    let turns = 0;
    // The walk meshes loaded for a change of surroundings, by their URL (null: not to be had).
    const walks = new Map();
    // The floors of a room from a room pack; of other surroundings a flat floor.
    const floorFor = (room) => floorOf((room && walks.get(room.walk)) || null, room ? room.levels : []);

    /**
     * Have the walk meshes of a room's present and new surroundings ready, so that a change can put things on the floor there.
     * A mesh that does not come leaves the heights of the room's floors.
     *
     * @param {string} sceneid The room.
     * @param {string} value As for applyEnvironment().
     * @returns {Promise}
     */
    const loadFloors = (sceneid, value) => {
        const scene = findScene(model.getDocument(), sceneid);
        const rooms = [roomOf(scene && scene.environment), value.startsWith('preset:') ? context.presets[value.slice(7)] : null];
        return Promise.all(rooms.filter((room) => room && room.walk && !walks.get(room.walk) && context.actions.loadWalk)
            .map((room) => context.actions.loadWalk(room.walk).catch(() => null).then((walk) => walks.set(room.walk, walk))));
    };

    /**
     * The Undo label of a change, once what it needs is there.
     *
     * @param {string} name What is changed.
     * @param {string} sceneid The room.
     * @param {string|null} value New surroundings, as for applyEnvironment(); null for any other change.
     * @returns {Promise<string>}
     */
    const editLabel = (name, sceneid, value) => Promise.all([getString('editorchange_edit', 'mod_vrroom', name),
        value === null ? null : loadFloors(sceneid, value)]).then(([label]) => label);

    /**
     * A thing's name for a note; a machine without a name of its own has the title of its kind.
     *
     * @param {Object} object
     * @returns {string}
     */
    const nameOf = (object) => {
        const ex = object.kind === 'exhibit' && !object.name
            ? (Array.isArray(context.info.exhibits) ? context.info.exhibits : []).find((e) => e.key === exhibitKey(object)) : null;
        return (ex && ex.title) || displayName(object);
    };

    /**
     * Change a room's surroundings to a preset, a room from a room pack or an uploaded model.
     *
     * @param {Object} scene Draft scene.
     * @param {string} value 'preset:<id>', 'preset:<pack>/<room>' or 'file:<key>'.
     * @param {Object} graph The tasks and rules.
     * @returns {boolean}
     */
    const applyEnvironment = (scene, value, graph) => {
        // What the room has of its present surroundings: only that goes with them.
        const from = roomOf(scene.environment);
        if (value.startsWith('photo:')) {
            const ref = parseKey(value.slice(6));
            report.blockers = teachersOwn(scene, from, graph);
            return ref ? makePhotoScene(scene, ref, from, graph) : false;
        }
        const wasphoto = isPhotoScene(scene);
        const before = boundsOf(scene);
        const fromkey = envKey(scene.environment);
        const changed = changeEnvironment(scene, value);
        if (changed) {
            // New surroundings bring their own role-play places (none in a plain hall); the teacher's stay.
            const preset = roomOf(scene.environment);
            const named = namedInRoom(scene, graph);
            scene.roleplaces = swapRolePlaces(Array.isArray(scene.roleplaces) ? scene.roleplaces : [],
                preset && Array.isArray(preset.roleplaces) ? preset.roleplaces : [], from, named);
            // Their own exhibits too (contract C1): the old room's go, the new room's come (each once).
            const items = Array.isArray(scene.interactables) ? scene.interactables : [];
            const own = preset && Array.isArray(preset.exhibits) ? preset.exhibits : [];
            scene.interactables = swapRoomExhibits(items, own, from, named);
            if (wasphoto) {
                // Positions stand; directions only mean something in a photo room.
                dropPlacements(scene);
            }
            if (!placememory.has(scene.id)) {
                placememory.set(scene.id, new Map());
            }
            report.fitted = fitToEnvironment(scene, before, changed.start,
                {memory: placememory.get(scene.id), from: fromkey, to: envKey(scene.environment), own: preset,
                    floors: {from: floorFor(from), to: floorFor(preset)}});
        }
        return !!changed;
    };

    /**
     * The environment of a simple room or a pack room, copied from its preset.
     *
     * @param {string} id Preset id ('<id>' or '<pack>/<room>').
     * @param {Object} preset The preset.
     * @returns {Object} Environment.
     */
    const presetEnvironment = (id, preset) => {
        const common = {
            sky: preset.sky,
            lights: JSON.parse(JSON.stringify(preset.lights || [])),
            bounds: JSON.parse(JSON.stringify(preset.bounds || MODELBOUNDS)),
        };
        if (preset.kind === 'pack') {
            return {type: 'pack', pack: preset.pack, room: preset.room, ...common};
        }
        return {type: 'preset', preset: id, shape: JSON.parse(JSON.stringify(preset.shape)), ...common};
    };

    /**
     * Replace a room's environment (applyEnvironment() then fits the room's contents to it).
     *
     * @param {Object} scene Draft scene.
     * @param {string} value 'preset:<id>', 'preset:<pack>/<room>' or 'file:<key>'.
     * @returns {Object|null} {start: the new surroundings' start point or null}, or null when nothing changed.
     */
    const changeEnvironment = (scene, value) => {
        const env = scene.environment || {};
        if (value.startsWith('preset:')) {
            const id = value.slice(7);
            const preset = context.presets[id];
            if (!preset) {
                return null;
            }
            if (preset.kind === 'pack' && preset.missing) {
                // A room this site lacks can be kept, not chosen anew (its layout is unknown here).
                return null;
            }
            scene.environment = presetEnvironment(id, preset);
            return {start: preset.spawn || null};
        }
        if (value.startsWith('file:')) {
            const ref = parseKey(value.slice(5));
            if (!ref) {
                return null;
            }
            scene.environment = {
                type: 'model',
                file: ref,
                sky: /^#[0-9a-fA-F]{6}$/.test(env.sky || '') ? env.sky : '#20242a',
                lights: Array.isArray(env.lights) && env.lights.length ? env.lights : MODELLIGHTS,
                bounds: env.bounds && env.bounds.min && env.bounds.max ? env.bounds : MODELBOUNDS,
            };
            // An uploaded model has no start point of its own: the current one is kept inside the bounds.
            return {start: null};
        }
        return null;
    };

    /**
     * Run a change and tell the teacher what it moved on its own.
     *
     * @param {string} label Undo label.
     * @param {Function} mutate As for model.transact().
     * @param {string} name Name of the thing changed.
     * @returns {boolean} Whether anything changed.
     */
    const transactAndReport = (label, mutate, name) => {
        report = {clamped: false, fitted: null, blockers: []};
        const changed = model.transact(label, mutate);
        if (!changed && report.blockers.length && context.actions.photoBlocked) {
            context.actions.photoBlocked(report.blockers.map(nameOf));
        }
        if (changed && report.clamped && context.actions.keptInside) {
            context.actions.keptInside([name]);
        }
        if (changed && report.fitted && context.actions.environmentFitted) {
            context.actions.environmentFitted({start: report.fitted.start,
                moved: report.fitted.moved.map((m) => (m.nofloor ? str.editorenvnofloor.replace('{$a}', nameOf(m.object))
                    : nameOf(m.object))),
                restored: report.fitted.restored.map(nameOf)});
        }
        report = {clamped: false, fitted: null, blockers: []};
        return changed;
    };

    /**
     * Commit a field change as one undoable step.
     *
     * @param {HTMLElement} input The field.
     */
    const commit = (input) => {
        const ref = model.getSelection();
        if (!ref) {
            return;
        }
        const path = input.dataset.path;
        const type = input.dataset.type;
        const raw = ['checkbox', 'exhibitlayer', 'exhibitcut', 'scenecalm'].includes(type) || input.type === 'checkbox'
            ? input.checked : input.value;
        if (type === 'envsource' && raw === 'upload:panorama') {
            // The "Upload a 360° photo" entry of the surroundings list.
            uploadFor(input, 'panorama', 'environment');
            return;
        }
        if (type === 'envsource' && raw === 'upload:package') {
            // The "Upload a room file" entry: the room becomes this room's surroundings.
            uploadPackage(input);
            return;
        }
        const object = findRef(model.getDocument(), ref);
        const name = ref.kind === 'environment'
            ? displayName(findScene(model.getDocument(), ref.scene)) : displayName(object);
        const turn = type === 'envsource' ? ++turns : 0;
        editLabel(name, ref.scene, type === 'envsource' ? String(raw) : null).then((label) => {
            if (destroyed || (type === 'envsource' && turn !== turns)) {
                // Another choice was made while the floors came.
                return null;
            }
            const changed = transactAndReport(label, (draft) => apply(draft, ref, path, type, raw), name);
            if (!changed) {
                // Show the stored value again.
                refresh();
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Upload a room file (.vrpack) and make its room the current room's surroundings, as one undoable step.
     *
     * @param {HTMLElement} input The surroundings list.
     */
    const uploadPackage = (input) => {
        const ref = model.getSelection();
        if (!ref) {
            return;
        }
        let picked = null;
        context.actions.uploadPackage(input).then((result) => {
            if (!result || !result.key || destroyed) {
                refresh();
                return null;
            }
            picked = result;
            return editLabel(String((result.room && result.room.name) || result.key), ref.scene, `preset:${result.key}`);
        }).then((label) => {
            if (label === null || !picked || destroyed) {
                return null;
            }
            transactAndReport(label, (draft) => {
                const scene = findScene(draft, ref.scene);
                return scene ? applyEnvironment(scene, `preset:${picked.key}`, draft.graph) : false;
            }, label);
            refresh();
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Upload a file and put it where the button says.
     *
     * @param {HTMLElement} button The Upload button (or the field that asked for the upload).
     * @param {string} [kindoverride] Upload kind, when not the button's.
     * @param {string} [pathoverride] Field path, when not the button's.
     */
    const uploadFor = (button, kindoverride, pathoverride) => {
        const ref = model.getSelection();
        if (!ref) {
            return;
        }
        const path = pathoverride || button.dataset.path;
        const kind = kindoverride || button.dataset.kind;
        let key = null;
        context.actions.upload(kind, button).then((asset) => {
            if (!asset || destroyed) {
                // Cancelled: the list shows the stored surroundings again.
                refresh();
                return null;
            }
            key = refKey(toRef(asset));
            return editLabel(asset.filename, ref.scene, path === 'environment' ? 'file:' : null);
        }).then((label) => {
            if (label === null || destroyed) {
                return null;
            }
            transactAndReport(label, (draft) => {
                if (path === 'environment') {
                    const scene = findScene(draft, ref.scene);
                    return scene ? applyEnvironment(scene, `${kind === 'panorama' ? 'photo' : 'file'}:${key}`, draft.graph) : false;
                }
                const type = path === 'file' && findRef(draft, ref) && findRef(draft, ref).kind === 'grabbable'
                    ? 'grabsource' : 'fileref';
                return apply(draft, ref, path, type, key);
            }, label);
            refresh();
            return null;
        }).catch(Notification.exception);
    };

    /** Draw the inspector for the current selection. */
    const refresh = () => {
        if (destroyed) {
            return;
        }
        const ref = model.getSelection();
        const description = ref ? describe(model.getDocument(), ref) : null;
        const templatecontext = description ? Object.assign({hasselection: true}, description) : {hasselection: false};
        const active = document.activeElement && container.contains(document.activeElement) ? document.activeElement.id : null;
        const id = ++renderid;
        const pending = new Pending('mod_vrroom/editor_inspector:render');
        Templates.renderForPromise('mod_vrroom/editor_inspector', templatecontext).then(({html, js}) => {
            if (id !== renderid || destroyed) {
                return null;
            }
            Templates.replaceNodeContents(container, html, js);
            drawHelp(container);
            if (pendingfocus) {
                const field = document.getElementById(pendingfocus);
                pendingfocus = null;
                if (field && container.contains(field)) {
                    field.focus();
                    if (typeof field.select === 'function') {
                        field.select();
                    }
                    return null;
                }
            }
            if (pendingbutton) {
                const button = container.querySelector(pendingbutton)
                    || container.querySelector('[data-action="vrroom-insp-line"]');
                pendingbutton = '';
                if (button) {
                    button.focus({preventScroll: true});
                    return null;
                }
            }
            if (active) {
                const again = document.getElementById(active);
                if (again && container.contains(again)) {
                    again.focus({preventScroll: true});
                }
            }
            return null;
        }).catch(Notification.exception).finally(() => pending.resolve());
    };

    const onChange = (e) => {
        const input = e.target.closest('[data-path][data-type]');
        if (input && container.contains(input)) {
            commit(input);
        }
    };
    const onKeyDown = (e) => {
        // Enter in a one-line field commits it, as leaving the field does.
        const input = e.target.closest('input[data-path]');
        if (input && e.key === 'Enter') {
            e.preventDefault();
            commit(input);
        }
    };
    /**
     * A button of a ride's way: add or take out a point, or put one (or where one gets off) where the teacher clicks in the room.
     * Or one of a handle, of a thing in the hand, a tool, or of the room's gestures, shadow play or lanes (its name
     * begins with what it is of):
     * add or take out a stop, what changes with it, a movement or a gesture.
     *
     * @param {HTMLElement} button
     */
    const lineButton = (button) => {
        const ref = model.getSelection();
        const {name, pick} = button.dataset;
        if (pick) {
            context.actions.showMessage({key: 'editorpatrolpickhint', component: 'mod_vrroom'});
        }
        const doc = model.getDocument();
        const changing = ref.kind === 'environment' ? findScene(doc, ref.scene) : findRef(doc, ref);
        const labelled = editLabel(displayName(changing), ref.scene, null);
        Promise.all([pick ? context.actions.pickPoint() : '', labelled]).then(([at, label]) => {
            if (at !== null && at !== undefined && !destroyed) {
                const type = ['handle', 'held', 'gesture', 'shadow', 'tool', 'struck', 'lane']
                    .find((one) => name.startsWith(`${one}.`)) || 'line';
                transactAndReport(label, (draft) => apply(draft, ref, type === 'line' ? `line.${name}` : name, type, at), '');
            }
            if (at !== undefined) {
                // Back to the same button, drawn anew.
                pendingbutton = `[data-action="vrroom-insp-line"][data-name="${name}"]`
                    + (pick ? '[data-pick]' : ':not([data-pick])');
                refresh();
            }
            return null;
        }).catch(Notification.exception);
    };

    const onClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || !container.contains(button)) {
            return;
        }
        if (button.dataset.action === 'vrroom-insp-delete') {
            context.actions.deleteSelection();
        } else if (button.dataset.action === 'vrroom-insp-duplicate') {
            context.actions.duplicateSelection();
        } else if (button.dataset.action === 'vrroom-insp-line') {
            lineButton(button);
        } else if (button.dataset.action === 'vrroom-insp-upload') {
            uploadFor(button);
        } else if (button.dataset.action === 'vrroom-insp-action' && button.dataset.name === 'composer' && composerUrl()) {
            window.location.href = composerUrl();
        } else if (button.dataset.action === 'vrroom-insp-action' && context.actions.inspectorAction) {
            context.actions.inspectorAction(button.dataset.name);
        }
    };
    container.addEventListener('change', onChange);
    container.addEventListener('keydown', onKeyDown);
    container.addEventListener('click', onClick);
    const unsubscribers = [
        model.on('change', refresh),
        model.on('select', refresh),
    ];
    refresh();

    /**
     * Focus a field of the selection once the inspector has been drawn for it (after an Add).
     *
     * @param {string} path Field path, such as 'name'.
     */
    const focusField = (path) => {
        pendingfocus = `vrroom-insp-${idOf(path)}`;
        refresh();
    };
    context.actions.focusField = focusField;

    return {
        refresh: refresh,
        focusField: focusField,
        destroy: () => {
            destroyed = true;
            container.removeEventListener('change', onChange);
            container.removeEventListener('keydown', onKeyDown);
            container.removeEventListener('click', onClick);
            unsubscribers.forEach((u) => u());
        },
    };
};
