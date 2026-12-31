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
 * The room editor: loads the document, wires the toolbar, the outline, the inspector, the 3D
 * preview and the logic editor to one model, and saves everything in one call.
 *
 * Where the document comes from and goes to is a backend: by default the activity's own
 * mod_vrroom_editor_load/save services and upload form. Another plugin (a student's tour in an
 * assignment) passes its own, and its editor info turns off what it does not support
 * (info.features: logic, questions, kinds).
 *
 * Options a backend may opt into (in its editor info, or for exit and emptystate also in the init
 * backend; the info wins). Nothing changes when they are absent:
 * - info.features.photoonly: true - every room is a photo room, also before there is one: no
 *   Move/Rotate/Resize, no "Add room" (only "New photo room"), and Add is disabled until there is a photo.
 * - info.exit: {label, url} - a link at the right of the toolbar, always shown; with unsaved changes it
 *   asks to save first. Without url, backend.doneurl is used.
 * - info.emptystate: {title, text?, link?: {label, url}} - a panel in the middle of the 3D preview while
 *   the document has no rooms, with a button that adds one ("New photo room", or "Add room").
 * - info.requirements: [{kind, label, min?, max?}] - a strip under the toolbar ("Photos 1 of max 10 ·
 *   Points of interest 2 of 3 needed"), counted live from the document (see countOf()) and announced
 *   politely. A static {label, count, min?, max?} (no kind) is shown as given. Every time the strip is
 *   drawn, the editor's root dispatches a bubbling 'vrroom-editor:requirements' CustomEvent with
 *   detail {items: [{kind, label, count, min, max, state, total?}]} (state '', 'met' or 'over'), and each item
 *   of the strip carries data-kind, data-count and data-state. Kind 'reachable' counts the rooms (photos) a
 *   visitor can reach by links (portals) from the first room, the room they start in (reachableOf()): "Reachable
 *   from the start: 3 of 4", met when every room is reachable; its event item carries total, the rooms there are.
 * - info.labels: {stringkey: text} - the backend's own words for some labels ("Photos" for "Rooms");
 *   the keys that can be replaced are listed in mod_vrroom/editor_labels.
 *
 * In a photo-only editor the rooms are a strip of photo tiles under the 3D preview, and the Add menu's
 * items are buttons on the toolbar. The 3D preview is as tall as the window allows below its top.
 *
 * @module     mod_vrroom/editor_app-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';
import ModalForm from 'core_form/modalform';
import ModalEvents from 'core/modal_events';
import ModalSaveCancel from 'core/modal_save_cancel';
import Notification from 'core/notification';
import Pending from 'core/pending';
import {getString, getStrings} from 'core/str';
import {validate} from 'vrroomruntime_builtin/graph';
import {fieldAt, placeOf, problemInWords, WORD_KEYS} from 'mod_vrroom/editor_words-lazy';
import {clone, createModel, findRef, findScene, getCollection} from 'mod_vrroom/editor_model-lazy';
import {DEFAULT_FORM, choose, upload, toRef} from 'mod_vrroom/editor_assets-lazy';
import {PHOTO_EXCLUDED, isPhotoScene, newPhotoScene, placementOf, setPlacement} from 'mod_vrroom/editor_photo-lazy';
import {boundsOf, forgetIds, graphReferences, idsOfScene, isNetworkError, keepInside, tooLarge, portalsInto,
    retargetPortals} from 'mod_vrroom/editor_layout-lazy';
import {displayName, init as initInspector, propLabel} from 'mod_vrroom/editor_inspector-lazy';
import {plainMessage} from 'mod_vrroom/plainmessage';
import {init as initOutline} from 'mod_vrroom/editor_outline-lazy';
import {init as initView, isWebGLAvailable} from 'mod_vrroom/editor_view-lazy';
import {init as initLogic, removeObjectiveRefs} from 'mod_vrroom/editor_logic-lazy';
import {init as initSlots} from 'mod_vrroom/editor_slots-lazy';
import {init as initCharacters} from 'mod_vrroom/editor_characters-lazy';
import {init as initHouseRules, forgetZone} from 'mod_vrroom/editor_houserules-lazy';
import {init as initScreens} from 'mod_vrroom/editor_screens-lazy';
import {init as initCutscenes} from 'mod_vrroom/editor_cutscenes-lazy';
import {init as initMechanics} from 'mod_vrroom/editor_mechanics-lazy';
import {init as initStory, registerPreview as registerStoryPreview} from 'mod_vrroom/editor_story-lazy';
import {init as initStoryPreview, tourTrier} from 'mod_vrroom/editor_storypreview-lazy';
import {NEW_CANVAS} from 'mod_vrroom/editor_tools-lazy';
import {init as initKeyboard} from 'mod_vrroom/editor_keyboard-lazy';
import {applyLabels, getLabelHTML, labelOf, messageText, setLabels} from 'mod_vrroom/editor_labels-lazy';
import {KIND as ROOMLABEL, MAX_LABELS, NEW_HEIGHT, addLabel, bind as bindRoomLabels, duplicateLabel, labelsOf,
    removeLabel, open as openRoomLabel} from 'mod_vrroom/editor_roomlabels-lazy';

/** Kind => lang string naming it. */
const KINDLABELS = {
    hotspot: 'editoraddhotspot', model: 'editoraddmodel', image: 'editoraddimage', text: 'editoraddtext',
    zone: 'editoraddzone', spawn: 'editoraddspawn', portal: 'editoraddportal', grabbable: 'editoraddgrabbable',
    media: 'editoraddmedia', prop: 'editoraddprop', exhibit: 'editoraddexhibit', orb: 'editoraddorb',
    paint: 'editoraddpaint', canvas: 'editoraddcanvas',
};

/** Kind => id prefix of new objects. */
const PREFIXES = {
    hotspot: 'h', model: 'm', image: 'i', text: 't', zone: 'z', spawn: 's', portal: 'pt', grabbable: 'g', media: 'a', prop: 'p',
    exhibit: 'x', orb: 'o', paint: 'pa', canvas: 'c',
};

/**
 * Quick adds of physical things (runtime physics.js): preset => the kind it is (a grabbable or a prop), its name's
 * lang string, shape, size (m), colour, height of its centre over the floor (m; default half its height) and physics.
 */
const PHYSICAL = Object.freeze({
    ball: {kind: 'grabbable', label: 'editoraddball', shape: 'sphere', size: [0.25, 0.25, 0.25], color: '#d9534f',
        physics: {}},
    crate: {kind: 'grabbable', label: 'editoraddcrate', shape: 'box', size: [0.4, 0.4, 0.4], color: '#a47148',
        physics: {mass: 5}},
    bucket: {kind: 'grabbable', label: 'editoraddbucket', shape: 'cylinder', size: [0.3, 0.3, 0.3], color: '#8a9aa8',
        physics: {mass: 1, container: {capacity: 1}}},
    tub: {kind: 'prop', label: 'editoraddtub', shape: 'cylinder', size: [0.8, 0.5, 0.8], color: '#b0b7bf',
        physics: {body: 'fixed', container: {}, plate: {weight: 3, opens: []}}},
    floorplate: {kind: 'prop', label: 'editoraddfloorplate', shape: 'box', size: [1, 0.05, 1], color: '#7a7f87',
        physics: {body: 'fixed', plate: {weight: 70, opens: []}}},
    // A door is an ordinary block: a plate opens it (it rises by its own height while the plate is down).
    door: {kind: 'prop', label: 'editoradddoor', shape: 'box', size: [1.2, 2.2, 0.15], color: '#8b5a2b', physics: null},
    tap: {kind: 'prop', label: 'editoraddtap', shape: 'cylinder', size: [0.08, 0.25, 0.08], color: '#c0c6cc', height: 1,
        physics: {body: 'fixed', source: 'water'}},
    rods: {kind: 'grabbable', label: 'editoraddrods', shape: 'box', size: [0.01, 0.01, 0.1], color: '#e8c547',
        physics: {mass: 0.005, calm: true, snap: true, set: {count: 10, spacing: [0.02, 0, 0]}}},
});

/** Interactable kinds. */
const INTERACTABLES = ['hotspot', 'model', 'image', 'text', 'portal', 'grabbable', 'media', 'exhibit', 'orb', 'paint',
    'canvas'];

/** Kind of list => the editor info key of its most items per room. */
const LIMITS = {interactable: 'maxinteractables', zone: 'maxzones'};

/**
 * Find a region inside the editor.
 *
 * @param {HTMLElement} root Editor root.
 * @param {string} name data-region value.
 * @returns {HTMLElement|null}
 */
const region = (root, name) => root.querySelector(`[data-region="${name}"]`);

/**
 * Text made safe to place in HTML.
 *
 * @param {string} text Plain text.
 * @returns {string} The same text with HTML special characters escaped.
 */
const escapeHTML = (text) => {
    const span = document.createElement('span');
    span.textContent = String(text);
    return span.innerHTML.replace(/"/g, '&quot;');
};

/**
 * Put a string into an element once it has loaded.
 *
 * @param {HTMLElement} element Where the text goes.
 * @param {Promise<string>} text The string.
 * @returns {Promise<null>}
 */
const showText = async(element, text) => {
    element.textContent = await text;
    return null;
};

/**
 * Whether the editor runs with VR room's own backend (no other plugin's): then its files are VR room's own.
 *
 * @param {Object} given The backend options given (an empty object for none).
 * @returns {boolean}
 */
const isOwnBackend = (given) => !given.load && !given.save && !given.uploadForm;

/**
 * The backend the editor talks to, with today's activity services for anything not given.
 *
 * load and save are functions returning promises. As js_call_amd can only pass data, they may
 * also be web service names: load is then called with 'args', and save with 'args' plus
 * documentjson (the JSON of the payload).
 *
 * @param {number} cmid Course module id.
 * @param {Object|null|undefined} backend {load, save, args, uploadForm, uploadArgs, doneurl}.
 * @returns {Object} {load(), save(payload), form: {formClass, args}, doneurl, cmid, own}
 */
const makeBackend = (cmid, backend) => {
    const given = backend && typeof backend === 'object' ? backend : {};
    const args = given.args && typeof given.args === 'object' ? given.args : {cmid: cmid};
    const call = (methodname, methodargs) => Promise.resolve(Ajax.call([{methodname: methodname, args: methodargs}])[0]);
    let load = () => call('mod_vrroom_editor_load', {cmid: cmid});
    if (typeof given.load === 'function') {
        load = () => Promise.resolve(given.load());
    } else if (typeof given.load === 'string' && given.load !== '') {
        load = () => call(given.load, Object.assign({}, args));
    }
    let save = (payload) => call('mod_vrroom_editor_save', {cmid: cmid, documentjson: JSON.stringify(payload)});
    if (typeof given.save === 'function') {
        save = (payload) => Promise.resolve(given.save(payload));
    } else if (typeof given.save === 'string' && given.save !== '') {
        save = (payload) => call(given.save, Object.assign({}, args, {documentjson: JSON.stringify(payload)}));
    }
    return {
        load: load,
        save: save,
        form: {
            formClass: typeof given.uploadForm === 'string' && given.uploadForm !== '' ? given.uploadForm : DEFAULT_FORM.formClass,
            args: given.uploadArgs && typeof given.uploadArgs === 'object' ? given.uploadArgs : {cmid: cmid},
        },
        doneurl: typeof given.doneurl === 'string' ? given.doneurl : '',
        cmid: cmid,
        own: isOwnBackend(given),
        exit: given.exit && typeof given.exit === 'object' ? given.exit : null,
        emptystate: given.emptystate && typeof given.emptystate === 'object' ? given.emptystate : null,
    };
};

/**
 * A URL that is safe to put in a link: http(s), or relative to this page.
 *
 * @param {*} url Candidate URL.
 * @returns {string} The URL, or '' when it is missing or of another scheme (javascript:, data:, ...).
 */
const safeUrl = (url) => {
    if (typeof url !== 'string' || url.trim() === '') {
        return '';
    }
    try {
        const parsed = new URL(url, window.location.href);
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
    } catch (e) {
        return '';
    }
};

/**
 * A {label, url} link option, checked.
 *
 * @param {*} value Option value.
 * @param {string} [fallbackurl] URL used when the option has none.
 * @returns {Object|null} {label, url} or null when the label or a safe URL is missing.
 */
const linkOf = (value, fallbackurl = '') => {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const label = typeof value.label === 'string' ? value.label.trim() : '';
    const url = safeUrl(value.url) || safeUrl(fallbackurl);
    return label !== '' && url !== '' ? {label: label, url: url} : null;
};

/**
 * The empty-room panel's option, checked.
 *
 * @param {*} value info.emptystate or backend.emptystate.
 * @returns {Object|null} {title, text, link} or null when there is no title.
 */
const emptyStateOf = (value) => {
    if (!value || typeof value !== 'object' || typeof value.title !== 'string' || value.title.trim() === '') {
        return null;
    }
    return {
        title: value.title.trim(),
        text: typeof value.text === 'string' ? value.text.trim() : '',
        link: linkOf(value.link),
    };
};

/**
 * The requirements strip's items, checked.
 *
 * @param {*} value info.requirements.
 * @returns {Object[]} [{kind, label, min, max, count}] (count only for an item without kind).
 */
const requirementsOf = (value) => {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.filter((item) => item && typeof item === 'object' && typeof item.label === 'string' && item.label.trim() !== '')
        .map((item) => ({
            kind: typeof item.kind === 'string' ? item.kind : '',
            label: item.label.trim(),
            min: Math.max(0, Math.floor(Number(item.min) || 0)),
            max: Math.max(0, Math.floor(Number(item.max) || 0)),
            count: Math.max(0, Math.floor(Number(item.count) || 0)),
        }));
};

/**
 * How many things of a kind the document has, in all its rooms.
 *
 * Kinds: 'scenes' (rooms or photos); 'pointsofinterest' (every object placed in a room except portals,
 * which lead to another room); 'interactables' (every object); 'zones', 'spawns', 'props'; or one
 * object kind ('hotspot', 'model', 'image', 'text', 'portal', 'grabbable', 'media', 'audio', 'video').
 *
 * @param {Object} doc Document.
 * @param {string} kind Kind key.
 * @returns {number}
 */
export const countOf = (doc, kind) => {
    const scenes = doc && Array.isArray(doc.scenes) ? doc.scenes : [];
    if (kind === 'scenes') {
        return scenes.length;
    }
    const lists = {zones: 'zones', spawns: 'spawn', props: 'props'};
    let count = 0;
    scenes.forEach((scene) => {
        if (!scene) {
            return;
        }
        if (lists[kind]) {
            count += Array.isArray(scene[lists[kind]]) ? scene[lists[kind]].length : 0;
            return;
        }
        (Array.isArray(scene.interactables) ? scene.interactables : []).forEach((item) => {
            if (!item) {
                return;
            }
            if (kind === 'interactables' || (kind === 'pointsofinterest' && item.kind !== 'portal') || item.kind === kind ||
                    (item.kind === 'media' && item.media === kind)) {
                count++;
            }
        });
    });
    return count;
};

/**
 * How many rooms (photos) a visitor can reach from the first room, the one they start in (config_builder startscene),
 * by following links (portals) from room to room; the first room counts.
 *
 * @param {Object} doc Document.
 * @returns {{count: number, total: number}}
 */
export const reachableOf = (doc) => {
    const scenes = (doc && Array.isArray(doc.scenes) ? doc.scenes : []).filter((scene) => scene && scene.id !== undefined);
    if (!scenes.length) {
        return {count: 0, total: 0};
    }
    const byid = new Map(scenes.map((scene) => [String(scene.id), scene]));
    const seen = new Set([String(scenes[0].id)]);
    const queue = [scenes[0]];
    while (queue.length) {
        const scene = queue.shift();
        (Array.isArray(scene.interactables) ? scene.interactables : []).forEach((item) => {
            const to = item && item.kind === 'portal' && item.target ? String(item.target.scene) : null;
            if (to !== null && byid.has(to) && !seen.has(to)) {
                seen.add(to);
                queue.push(byid.get(to));
            }
        });
    }
    return {count: seen.size, total: scenes.length};
};

/**
 * The activity's cut scenes (editor_cutscenes): "from here" is the 3D view now; Preview opens the activity in the
 * teacher's preview, which plays the draft once (only in the VR room's own editor).
 *
 * @param {HTMLElement|null} element The panel's region.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context.
 * @param {Object} api The backend, from makeBackend().
 * @param {Function} announce Says a change to screen readers.
 * @param {Function} viewOf The 3D view now, or null.
 * @returns {*} what the panel's init() returns
 */
const cutscenesPanel = (element, model, context, api, announce, viewOf) => {
    const ask = (method) => {
        const view = viewOf();
        return view && typeof view[method] === 'function' ? view[method]() : null;
    };
    return initCutscenes(element, model, context, {announce: announce, cmid: api.cmid,
        previewUrl: api.own ? M.cfg.wwwroot + '/mod/vrroom/view.php?id=' + encodeURIComponent(api.cmid) : '',
        viewPose: () => ask('getPose'), lastPoint: () => ask('getLastClick')});
};

/**
 * Start the editor.
 *
 * @param {Object} options {cmid, rootid, backend}
 * @param {number} options.cmid Course module id.
 * @param {string} options.rootid Id of the editor root element.
 * @param {Object} [options.backend] {load: () => Promise<{documentjson, assetsjson, presetsjson, questionsjson,
 *     infojson}>, save: (payload) => Promise<{revision, ...}>, uploadForm, uploadArgs, doneurl}; see makeBackend().
 */
export const init = ({cmid, rootid, backend}) => {
    const root = document.getElementById(rootid);
    if (!root) {
        return;
    }
    const pending = new Pending('mod_vrroom/editor_app:init');
    const strings = {};
    const stringkeys = ['editorsaving', 'editorsaved', 'editorunsaved', 'editornowebgl', 'editorundo', 'editorredo',
        'editoraddscene', 'editoraddphotoscene', 'editoraddphotofirst', 'editoraddroomfirst']
        .concat(Object.values(KINDLABELS), Object.values(PHYSICAL).map((p) => p.label));
    const api = makeBackend(Number(cmid) || 0, backend);

    Promise.all([
        api.load(),
        getStrings(stringkeys.map((key) => ({key: key, component: 'mod_vrroom'}))),
    ]).then(([response, values]) => {
        stringkeys.forEach((key, i) => {
            strings[key] = values[i];
        });
        return start(root, api, response, strings);
    }).catch((error) => {
        const status = region(root, 'vrroom-editor-status');
        status.textContent = '';
        if (isNetworkError(error)) {
            return showText(status, getString('editornetworkerror', 'mod_vrroom'));
        }
        return Notification.exception(error);
    }).catch(Notification.exception).finally(() => pending.resolve());
};

/**
 * What the editor info allows (an older server sends no features: everything).
 *
 * @param {Object} info Editor info.
 * @returns {Object} {logic: boolean, questions: boolean, kinds: string[]|null, photoonly: boolean, packages: boolean}
 */
const featuresOf = (info) => {
    const features = info && info.features && typeof info.features === 'object' ? info.features : {};
    return {
        logic: features.logic !== false,
        questions: features.questions !== false,
        kinds: Array.isArray(features.kinds) ? features.kinds.map(String) : null,
        photoonly: features.photoonly === true,
        packages: features.packages === true,
    };
};

/**
 * Whether the editor info allows adding a kind of thing.
 *
 * A kinds list may name 'media' (audio and video) or 'audio' and 'video' one by one.
 *
 * @param {Object} features From featuresOf().
 * @param {string} kind Kind.
 * @param {string} [media] audio or video, for media.
 * @returns {boolean}
 */
const kindAllowed = (features, kind, media) => {
    if (!features.kinds) {
        return true;
    }
    if (kind === 'media') {
        return features.kinds.includes('media') || (!!media && features.kinds.includes(media));
    }
    // A "No entry until..." block is a zone with a rule on it.
    return features.kinds.includes(kind === 'barrier' ? 'zone' : kind);
};

/**
 * A photo-only editor's layout: the photos as a strip under the 3D preview (the outline moves after the
 * preview and the inspector), and the Add menu's items as buttons on the toolbar.
 *
 * @param {HTMLElement} root Editor root.
 */
const layoutPhotoOnly = (root) => {
    root.classList.add('vrroom-editor-photoonly');
    const room = region(root, 'vrroom-editor-room');
    const outline = region(root, 'vrroom-editor-outline');
    if (room && outline) {
        room.appendChild(outline);
    }
    const dropdown = region(root, 'vrroom-editor-adddropdown');
    if (dropdown) {
        dropdown.classList.add('d-none');
    }
    const buttons = region(root, 'vrroom-editor-addbuttons');
    if (buttons) {
        buttons.classList.remove('d-none');
    }
};

/** Smallest height (px) of the 3D preview. */
const MIN_STAGE_HEIGHT = 420;

/**
 * How much of the window's bottom the page's fixed sticky footer covers (px).
 *
 * @returns {number}
 */
const bottomBar = () => {
    let covered = 0;
    document.querySelectorAll('#sticky-footer, .stickyfooter').forEach((bar) => {
        const style = window.getComputedStyle(bar);
        const rect = bar.getBoundingClientRect();
        if (style.position === 'fixed' && style.display !== 'none' && rect.height > 0) {
            covered = Math.max(covered, window.innerHeight - rect.top);
        }
    });
    return Math.max(0, Math.round(covered));
};

/**
 * Switch the larger preview on or off: the whole editor (toolbar, list, preview and details) fills the window,
 * over the page's header and footer; Esc or the button again comes back.
 *
 * @param {HTMLElement} root Editor root.
 * @param {boolean} on Larger.
 */
const setLarge = (root, on) => {
    root.classList.toggle('vrroom-editor-large', on);
    root.querySelectorAll('[data-action="vrroom-editor-large"]').forEach((button) => {
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
        const label = button.querySelector('[data-region="vrroom-editor-largelabel"]');
        if (label) {
            label.textContent = on ? button.dataset.labelOff : button.dataset.labelOn;
        }
    });
    // The preview's height follows (fitStage listens to resize).
    window.dispatchEvent(new Event('resize'));
};

/**
 * Keep the 3D preview as tall as the window below its top (at least MIN_STAGE_HEIGHT), so that it fills
 * the first screen: sets --vrroom-editor-stage-height on the root, which styles.css gives the canvas.
 *
 * @param {HTMLElement} root Editor root.
 */
const fitStage = (root) => {
    const canvas = region(root, 'vrroom-editor-canvas');
    if (!canvas) {
        return;
    }
    let last = '';
    const fit = () => {
        if (!canvas.isConnected || canvas.offsetParent === null) {
            return;
        }
        // In the larger preview the editor is fixed over the page: its top is the canvas's place in the window.
        const large = root.classList.contains('vrroom-editor-large');
        const top = canvas.getBoundingClientRect().top + (large ? 0 : window.scrollY);
        // A little room below for the photo help line, and none of it under the page's sticky footer (its
        // Previous and Next bar), which would hide the preview's hint and "?".
        const height = Math.max(MIN_STAGE_HEIGHT, Math.round(window.innerHeight - top - (large ? 16 : 40 + bottomBar())));
        const value = `${height}px`;
        if (value !== last) {
            last = value;
            root.style.setProperty('--vrroom-editor-stage-height', value);
        }
    };
    fit();
    window.addEventListener('resize', fit);
    // What is above the preview (a note, the requirements strip) changes its top: the root's size changes too.
    // The height depends only on the top, so setting it cannot loop.
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => window.requestAnimationFrame(fit)).observe(root);
    }
};

/**
 * Keep the toolbar on one row: when its buttons would wrap, the photo-only editor's extra Add buttons (picture,
 * text board, sound, video) go in its "More" menu. Measured, not a fixed width, so a course index drawer, a longer
 * translation or a longer status line are allowed for.
 *
 * @param {HTMLElement} root Editor root.
 */
const fitToolbar = (root) => {
    const bar = root.querySelector('.vrroom-editor-toolbar');
    if (!bar || !region(root, 'vrroom-editor-addmore')) {
        return;
    }
    const fit = () => {
        root.classList.remove('vrroom-editor-compact');
        const tops = new Set(Array.from(bar.querySelectorAll('.btn'))
            .filter((button) => button.offsetParent !== null)
            .map((button) => Math.round(button.getBoundingClientRect().top)));
        // Removed and put back in one task, so nothing is drawn in between and the size the observer saw is unchanged.
        root.classList.toggle('vrroom-editor-compact', tops.size > 1);
    };
    fit();
    if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => window.requestAnimationFrame(fit));
        observer.observe(root);
        observer.observe(bar);
    }
};

/**
 * Run the editor once the document is loaded.
 *
 * @param {HTMLElement} root Editor root.
 * @param {Object} api The backend, from makeBackend().
 * @param {Object} response The load result.
 * @param {Object} strings Strings by key.
 * @returns {Promise}
 */
const start = (root, api, response, strings) => {
    const document0 = JSON.parse(response.documentjson);
    // A room stored before 0.2.6's fix may hold a physical thing's standard settings as [] (PHP's empty {}).
    (Array.isArray(document0.scenes) ? document0.scenes : []).forEach((scene) => {
        [].concat(scene && scene.interactables || [], scene && scene.props || []).forEach((thing) => {
            if (thing && Array.isArray(thing.physics) && !thing.physics.length) {
                thing.physics = {};
            }
            ['container', 'plate', 'set'].forEach((key) => {
                if (thing && thing.physics && Array.isArray(thing.physics[key]) && !thing.physics[key].length) {
                    thing.physics[key] = {};
                }
            });
        });
    });
    const context = {
        assets: JSON.parse(response.assetsjson),
        presets: JSON.parse(response.presetsjson) || {},
        questions: JSON.parse(response.questionsjson),
        info: JSON.parse(response.infojson),
        actions: {},
    };
    // A list (an assignment sends []) works as an empty set of presets.
    if (Array.isArray(context.presets)) {
        context.presets = {};
    }
    const features = featuresOf(context.info);
    context.info.features = features;
    // The backend's own words for some labels (info.labels), before anything is drawn.
    setLabels(context.info.labels, features.photoonly);
    Object.keys(strings).forEach((key) => {
        strings[key] = labelOf(key, strings[key]);
    });
    applyLabels(root);
    const model = createModel(document0);
    const status = region(root, 'vrroom-editor-status');
    const live = region(root, 'vrroom-editor-live');
    const message = region(root, 'vrroom-editor-message');
    const stage = region(root, 'vrroom-editor-stage');
    const canvas = region(root, 'vrroom-editor-canvas');
    const undobutton = root.querySelector('[data-action="vrroom-editor-undo"]');
    const redobutton = root.querySelector('[data-action="vrroom-editor-redo"]');
    const savebutton = root.querySelector('[data-action="vrroom-editor-save"]');
    let view = null;
    // The house rules panel (editor_houserules): it also adds "No entry until..." blocks.
    let houserules = null;
    // The Story tab (editor_story), when the editor has tasks.
    let story = null;
    let saving = false;
    let eversaved = false;
    // The toolbar's Add menu stays disabled until everything has loaded.
    let loaded = false;
    // Backend options (see the module comment): all optional.
    const exit = linkOf(context.info.exit || api.exit, api.doneurl);
    const emptystate = emptyStateOf(context.info.emptystate || api.emptystate);
    const requirements = requirementsOf(context.info.requirements);

    if (document0.hasattempts) {
        region(root, 'vrroom-editor-attempts').classList.remove('d-none');
    }
    if (features.photoonly) {
        layoutPhotoOnly(root);
        fitToolbar(root);
    }
    fitStage(root);

    const announce = (text) => {
        live.textContent = '';
        window.setTimeout(() => {
            live.textContent = text;
        }, 50);
    };
    const setStatus = (text) => {
        // The same words again would be heard again.
        if (status.textContent !== text) {
            status.textContent = text;
        }
    };
    const showMessage = (text) => {
        message.textContent = text;
        message.classList.remove('d-none');
    };

    // The note under the toolbar: what the editor did on its own, why something was refused, why a save failed.
    const note = region(root, 'vrroom-editor-note');
    const notetext = region(root, 'vrroom-editor-notetext');
    let notekind = '';

    /**
     * Show a note under the toolbar (it replaces the previous one).
     *
     * @param {string} text Plain text.
     * @param {string} [kind] What the note is about ('error' for a failed save, 'clearance', or '').
     * @param {?{path: string, words: string}} [place] Its place among the tasks: those words become a link to the field.
     */
    const showNote = (text, kind = '', place = null) => {
        notekind = kind;
        notetext.textContent = text;
        const from = place && place.words ? text.lastIndexOf(place.words) : -1;
        if (from >= 0) {
            const link = document.createElement('a');
            link.href = '#';
            link.className = 'alert-link';
            link.textContent = place.words;
            link.addEventListener('click', (e) => {
                e.preventDefault();
                showTab('tasks');
                const control = fieldAt(region(root, 'vrroom-editor-tasks'), place.path);
                if (control) {
                    control.scrollIntoView({block: 'center'});
                    control.focus({preventScroll: true});
                }
            });
            notetext.replaceChildren(text.slice(0, from), link, text.slice(from + place.words.length));
        }
        note.classList.toggle('alert-danger', kind === 'error');
        note.classList.toggle('alert-warning', kind !== 'error');
        note.classList.remove('d-none');
        // The note sits under the toolbar; after a refused delete at the bottom of the inspector,
        // bring it into view.
        note.scrollIntoView({block: 'nearest'});
    };

    /**
     * Show a failed save's reason in the note once its string has loaded.
     *
     * @param {Promise<string>} reason The reason.
     * @returns {Promise<string>} The reason's text, to be heard.
     */
    const noteError = async(reason) => {
        const text = await reason;
        showNote(text, 'error');
        return text;
    };

    /**
     * Hide the note.
     *
     * @param {string} [kind] Hide it only when it is about this.
     */
    const hideNote = (kind) => {
        if (kind === undefined || kind === notekind) {
            note.classList.add('d-none');
            notetext.textContent = '';
            notekind = '';
        }
    };

    /**
     * Show a note made from a lang string.
     *
     * @param {string} key String key (mod_vrroom).
     * @param {*} a String parameter.
     * @param {string} [kind] As for showNote().
     * @returns {Promise}
     */
    const noteString = (key, a, kind = '') => getString(key, 'mod_vrroom', a).then((text) => {
        showNote(text, kind);
        announce(text);
        return null;
    }).catch(Notification.exception);

    /**
     * A list of names for a message ("A", "B", "C").
     *
     * @param {string[]} names Names.
     * @returns {string}
     */
    const nameList = (names) => Array.from(new Set(names)).map((n) => `"${n}"`).join(', ');

    /**
     * A start point's name for a message: its own, or "Start point <number>" as in the outline.
     *
     * @param {Object} spawn {name, number}.
     * @returns {Promise<string>}
     */
    const spawnLabel = async(spawn) => {
        if (spawn.name) {
            return spawn.name;
        }
        const kind = await getString('editoraddspawn', 'mod_vrroom');
        return getString('editornewname', 'mod_vrroom', {kind: kind, number: spawn.number});
    };

    /**
     * What a list of task and rule references is called, for a message.
     *
     * @param {Object[]} refs From graphReferences().
     * @returns {Promise<string>}
     */
    const describeRefs = (refs) => Promise.all(refs.map((ref) => {
        if (ref.type === 'rule') {
            return getString('logicrule', 'mod_vrroom', ref.index + 1);
        }
        if (ref.title) {
            return getString('editorrefobjective', 'mod_vrroom', {number: ref.index + 1, title: ref.title});
        }
        return getString('logicobjective', 'mod_vrroom', ref.index + 1);
    })).then((labels) => labels.join(', '));

    /**
     * Whether a room has room for one more thing of a kind; tells the teacher when not.
     *
     * @param {Object} scene Scene document.
     * @param {string} collection Kind of list (interactable, zone, ...).
     * @returns {boolean}
     */
    const hasRoomFor = (scene, collection) => {
        const max = Number(context.info[LIMITS[collection]]) || 0;
        if (!max || getCollection(clone(scene), collection).length < max) {
            return true;
        }
        noteString(collection === 'zone' ? 'editortoomanyzones' : 'editortoomanyobjects', max);
        return false;
    };

    /**
     * Where a new object goes when there is no 3D preview: the middle of the room.
     *
     * @returns {number[]}
     */
    const roomCentre = () => {
        const scene = model.getActiveScene();
        const bounds = scene && scene.environment ? scene.environment.bounds : null;
        if (bounds && Array.isArray(bounds.min) && Array.isArray(bounds.max)) {
            return [(Number(bounds.min[0]) + Number(bounds.max[0])) / 2, 0, (Number(bounds.min[2]) + Number(bounds.max[2])) / 2];
        }
        return [0, 0, 0];
    };

    /**
     * The plinth a new exhibit stands on: a small model's middle at chest height (1.2 m), none for one a metre tall.
     *
     * @param {Object} exhibit The exhibit's description (size).
     * @returns {number} Metres.
     */
    const plinthFor = (exhibit) => {
        const height = exhibit && Array.isArray(exhibit.size) ? Number(exhibit.size[1]) || 1 : 1;
        return height >= 1 ? 0 : Math.round(Math.min(1.2, Math.max(0, 1.2 - height / 2)) * 20) / 20;
    };

    /**
     * A new object of a kind, placed at p.
     *
     * @param {string} kind Kind.
     * @param {string} id New id.
     * @param {string} name Name.
     * @param {number[]} p Floor position.
     * @param {Object} extra {asset, media, scene, doc, preset (a PHYSICAL key)}
     * @returns {Object|null}
     */
    const newObject = (kind, id, name, p, extra) => { // eslint-disable-line complexity
        // Heights over the floor p stands on (an upper floor in Walk or the Plan).
        const at = (y) => [p[0], (Number(p[1]) || 0) + y, p[2]];
        const preset = extra.preset ? PHYSICAL[extra.preset] : null;
        if (preset) {
            // A physical thing of the Add menu: a grabbable or a block with its shape, size and physics.
            const object = {id: id, name: name, shape: preset.shape, position: at(preset.height || preset.size[1] / 2),
                rotation: [0, 0, 0], size: preset.size.slice(), color: preset.color};
            if (preset.kind === 'grabbable') {
                object.kind = 'grabbable';
            }
            if (preset.physics) {
                object.physics = clone(preset.physics);
            }
            return object;
        }
        switch (kind) {
            case 'hotspot':
                return {id: id, kind: 'hotspot', name: name, position: at(1.3), rotation: [0, 0, 0],
                    content: {title: name, text: '', textformat: '1', media: [], question: null}};
            case 'model':
                if (extra.asset && extra.asset.roomprop) {
                    // One of the room's own props: drawn from the room's file at the prop's own size.
                    return {id: id, kind: 'model', name: name, prop: extra.asset.roomprop, position: at(0), rotation: [0, 0, 0]};
                }
                return {id: id, kind: 'model', name: name, position: at(0), rotation: [0, 0, 0], scale: [1, 1, 1], fit: 1,
                    file: toRef(extra.asset)};
            case 'image':
                return {id: id, kind: 'image', name: name, position: at(1.6), rotation: [0, 0, 0], width: 1.6,
                    file: toRef(extra.asset)};
            case 'text':
                return {id: id, kind: 'text', name: name, position: at(1.6), rotation: [0, 0, 0], text: name, width: 2};
            case 'portal': {
                const scenes = extra.doc.scenes || [];
                const other = scenes.find((s) => s.id !== extra.scene.id) || extra.scene;
                const spawns = Array.isArray(other.spawn) ? other.spawn : [];
                return {id: id, kind: 'portal', name: name, position: at(0), rotation: [0, 0, 0], width: 1.2, height: 2.2,
                    target: {scene: other.id, spawn: spawns.length ? spawns[0].id : ''}};
            }
            case 'grabbable':
                return {id: id, kind: 'grabbable', name: name, position: at(0.15), rotation: [0, 0, 0], shape: 'box',
                    size: [0.3, 0.3, 0.3], color: '#d4af37'};
            case 'media': {
                const item = {id: id, kind: 'media', name: name, media: extra.media, position: at(1.4), rotation: [0, 0, 0],
                    file: toRef(extra.asset), loop: false, autoplay: false};
                if (extra.media === 'video') {
                    item.width = 1.6;
                }
                return item;
            }
            case 'exhibit':
                // A package's model, at its own size; what students may do with it is set in its fields.
                return {id: id, kind: 'exhibit', name: name, position: at(0), rotation: [0, 0, 0], 'package': extra.asset.key,
                    plinth: plinthFor(extra.asset)};
            case 'canvas':
                return {id: id, kind: 'canvas', name: name, position: at(0), rotation: [0, 0, 0], ...NEW_CANVAS};
            case 'orb':
                // A group talk orb at chest height; its label names the group (at most 40 characters).
                return {id: id, kind: 'orb', name: name, position: at(1.3), rotation: [0, 0, 0],
                    label: String(name).slice(0, 40), colour: '#3d8bfd'};
            case 'zone':
                return {id: id, name: name, center: at(1.5), size: [3, 3, 3]};
            case 'spawn':
                return {id: id, name: name, position: at(0), yaw: 0};
            case 'prop':
                return {id: id, name: name, shape: 'box', position: at(0.5), rotation: [0, 0, 0], size: [1, 1, 1],
                    color: '#d9d4cc'};
        }
        return null;
    };

    /**
     * The file a new model, image or media object starts with: the teacher picks one of the
     * activity's files or uploads one (nothing is reused without asking).
     *
     * @param {string} kind Asset kind.
     * @param {string[]} areas Allowed areas.
     * @param {HTMLElement} returnfocus Where focus goes after the dialogue.
     * @returns {Promise<Object|null>}
     */
    const chooseAsset = (kind, areas, returnfocus) => choose(api.form, kind, context.assets, areas, returnfocus);

    /**
     * After adding something: the next click on the room puts it there (Esc keeps it where it was put). Not in a
     * photo room, where things are placed by direction.
     *
     * @param {boolean} photo Whether the room is a photo room.
     */
    const placeWithClick = (photo) => {
        if (view && view.startPlacing && !photo) {
            view.startPlacing();
        }
    };

    /**
     * Choose the exhibit to place: one of this activity's, or of the site library, or a new upload.
     *
     * @param {HTMLElement} trigger The menu item (focus goes back there).
     * @returns {Promise<Object|null>} The exhibit's description (exhibit_view::describe()), or null.
     */
    const chooseExhibit = (trigger) => {
        // A room's own exhibits (builtin) come with their room, never from Add > Exhibit.
        const exhibits = (Array.isArray(context.info.exhibits) ? context.info.exhibits : []).filter((e) => !e.builtin);
        const upload = () => context.actions.uploadPackage(trigger, 'exhibit').then((result) => (result && result.exhibit) || null);
        if (!exhibits.length && features.packages) {
            return upload();
        }
        return getStrings(['editorexhibitchoose', 'editorexhibitupload', 'editorexhibitlibrary', 'editorexhibitnone',
            'editorexhibitneedssim'].map((key) => ({key: key, component: 'mod_vrroom'})))
            .then(([title, uploadlabel, library, none, needs]) => ModalSaveCancel.create({title: title,
                body: exhibitChoices(exhibits, uploadlabel, library, none, needs).outerHTML, show: true, removeOnClose: true}))
            .then((modal) => waitForChoice(modal, exhibits))
            .then((choice) => (choice === 'upload' ? upload() : choice))
            .catch((e) => {
                Notification.exception(e);
                return null;
            });
    };

    /**
     * The chooser's body: each exhibit with its preview, title, version and where it is kept; the upload button.
     *
     * @param {Object[]} exhibits The exhibits.
     * @param {string} uploadlabel The upload button's label.
     * @param {string} library "site library".
     * @param {string} none What to say when there are none.
     * @param {string} needs What an exhibit whose simulation module is missing says ({$a}: the module).
     * @returns {HTMLElement}
     */
    const exhibitChoices = (exhibits, uploadlabel, library, none, needs) => {
        const body = document.createElement('div');
        if (!exhibits.length) {
            const p = document.createElement('p');
            p.textContent = none;
            body.append(p);
        }
        // An exhibit whose simulation module this site lacks cannot be placed: shown greyed out, saying which module.
        const missing = (e) => !!(e.sim && !e.sim.available);
        const first = exhibits.findIndex((e) => !missing(e));
        exhibits.forEach((e, i) => {
            const label = document.createElement('label');
            label.className = 'd-flex align-items-center gap-2 mb-2';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'vrroom-exhibit-choice';
            radio.value = e.key;
            radio.checked = i === first;
            radio.disabled = missing(e);
            const img = document.createElement('img');
            // An exhibit may have no preview picture: an empty box of the same size keeps the list in line.
            if (e.previewurl) {
                img.src = e.previewurl;
            }
            img.alt = '';
            img.width = 96;
            img.height = 54;
            img.style.objectFit = 'cover';
            const text = document.createElement('span');
            text.textContent = `${e.title} (${e.version})${e.library ? ` · ${library}` : ''}`
                + (missing(e) ? ` · ${String(needs).replace('{$a}', e.sim.module)}` : '');
            if (missing(e)) {
                label.classList.add('text-body-secondary');
            }
            label.append(radio, img, text);
            body.append(label);
        });
        if (features.packages) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-outline-secondary mt-2';
            button.dataset.action = 'vrroom-editor-exhibitupload';
            button.textContent = uploadlabel;
            body.append(button);
        }
        return body;
    };

    /**
     * What the teacher does in the chooser: the exhibit chosen, 'upload', or null (cancelled).
     *
     * @param {Object} modal The chooser.
     * @param {Object[]} exhibits The exhibits.
     * @returns {Promise<Object|string|null>}
     */
    const waitForChoice = (modal, exhibits) => new Promise((resolve) => {
        let settled = false;
        const finish = (value) => {
            if (!settled) {
                settled = true;
                resolve(value);
            }
        };
        const rootnode = modal.getRoot()[0];
        rootnode.addEventListener('click', (e) => {
            if (e.target.closest('[data-action="vrroom-editor-exhibitupload"]')) {
                finish('upload');
                modal.hide();
            }
        });
        modal.getRoot().on(ModalEvents.save, () => {
            const chosen = rootnode.querySelector('input[name="vrroom-exhibit-choice"]:checked');
            finish(chosen ? exhibits.find((e) => e.key === chosen.value) || null : null);
        });
        modal.getRoot().on(ModalEvents.hidden, () => finish(null));
    });

    /**
     * Add a role-play pair to the room being edited: two places 1.2 m apart facing each other, where the teacher is
     * looking, with roles to fill in. The room's own places are copied in first when it has not been edited.
     */
    /**
     * Add a "No entry until..." block (editor_houserules addBarrier()) where the next thing would go, in a walkable
     * room with room for another zone; then a click places it, and the zone's handles move and size it.
     */
    const addBarrier = () => {
        const scene = model.getActiveScene();
        if (!scene || !houserules || isPhotoScene(scene) || !hasRoomFor(scene, 'zone')) {
            return;
        }
        const p = view ? view.getPlacement() : roomCentre();
        if (houserules.addBarrier([p[0], Number(p[1]) || 0, p[2]])) {
            placeWithClick(false);
        }
    };

    /** Paint on the walls and the floor: the view's painting mode (editor_paint-lazy). */
    const startPainting = () => {
        const scene = model.getActiveScene();
        if (scene && view && hasRoomFor(scene, 'interactable')) {
            view.startPainting();
        }
    };

    /**
     * Add a room label (DESIGN-room-labels §5): "Label 1", "Label 2", ... two metres over the floor where the next thing
     * would go; then a click in the 3D view places it, as an object is placed, and its text field takes the keyboard.
     * Not in a photo room, which has no room metres to stand a label in.
     */
    const addRoomLabel = () => {
        const scene = model.getActiveScene();
        if (!scene || isPhotoScene(scene)) {
            return;
        }
        if (labelsOf(scene).length >= MAX_LABELS) {
            noteString('editorroomlabeltoomany', MAX_LABELS);
            return;
        }
        const p = view ? view.getPlacement() : roomCentre();
        const position = [Number(p[0]) || 0, (Number(p[1]) || 0) + NEW_HEIGHT, Number(p[2]) || 0];
        const state = {text: ''};
        getString('editorroomlabeldefault', 'mod_vrroom', labelsOf(scene).length + 1).then((text) => {
            state.text = text;
            return getString('editorchange_add', 'mod_vrroom', text);
        }).then((label) => {
            let added = null;
            const done = model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                added = target ? addLabel(target, position, state.text) : null;
                if (!added) {
                    return false;
                }
                keepInside(ROOMLABEL, added, boundsOf(target));
                return true;
            });
            if (!done || !added) {
                // Another label arrived meanwhile and the room is full.
                if (labelsOf(model.getActiveScene()).length >= MAX_LABELS) {
                    noteString('editorroomlabeltoomany', MAX_LABELS);
                }
                return null;
            }
            // Keyboard users carry on in the new label's text field.
            if (context.actions.focusField) {
                context.actions.focusField('text');
            }
            model.select({scene: scene.id, kind: ROOMLABEL, id: added.id});
            placeWithClick(false);
            announce(label);
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Delete a room label (a room left with none has no labels key, as before it had any).
     *
     * @param {Object} ref The selection.
     * @param {Object} object The label.
     */
    const deleteRoomLabel = (ref, object) => {
        getString('editorchange_delete', 'mod_vrroom', displayName(object)).then((label) => {
            const deleted = model.transact(label, (draft) => {
                const target = findScene(draft, ref.scene);
                return target ? removeLabel(target, ref.id) : false;
            });
            if (deleted) {
                model.select(null);
                announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Copy a room label half a metre to the side, with the next free id.
     *
     * @param {Object} ref The selection.
     * @param {Object} object The label.
     */
    const duplicateRoomLabel = (ref, object) => {
        const scene = findScene(model.getDocument(), ref.scene);
        if (!scene) {
            return;
        }
        if (labelsOf(scene).length >= MAX_LABELS) {
            noteString('editorroomlabeltoomany', MAX_LABELS);
            return;
        }
        getString('editorchange_add', 'mod_vrroom', displayName(object)).then((label) => {
            let copy = null;
            model.transact(label, (draft) => {
                const target = findScene(draft, ref.scene);
                copy = target ? duplicateLabel(target, ref.id) : null;
                if (!copy) {
                    return false;
                }
                keepInside(ROOMLABEL, copy, boundsOf(target));
                return true;
            });
            if (copy) {
                model.select({scene: ref.scene, kind: ROOMLABEL, id: copy.id});
                announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    const addRolePair = () => {
        const scene = model.getActiveScene();
        if (!scene || isPhotoScene(scene)) {
            return;
        }
        const places = Array.isArray(scene.roleplaces) ? scene.roleplaces : [];
        // The first free name pair1, pair2, ...
        const taken = new Set(places.map((p) => p.pair));
        const n = Array.from({length: places.length + 1}, (v, i) => i + 1).find((i) => !taken.has(`pair${i}`));
        const pair = `pair${n}`;
        const p = view ? view.getPlacement() : roomCentre();
        getStrings(['editorchange_addrolepair', 'editornewrolea', 'editornewroleb']
            .map((key) => ({key: key, component: 'mod_vrroom'})))
            .then(([label, rolea, roleb]) => {
                // Yaw θ looks toward (−sin θ, 0, −cos θ): a looks along +x at b, b along −x at a.
                const place = (side, dx, yaw, name) => ({id: `rp-pair${n}-${side}`, pair: pair, side: side,
                    position: [Math.round((p[0] + dx) * 1000) / 1000, Number(p[1]) || 0, p[2]], yaw: yaw, staff: false,
                    name: name, prompt: ''});
                const pairplaces = [place('a', -0.6, -90, rolea), place('b', 0.6, 90, roleb)];
                pairplaces.forEach((o) => keepInside('roleplace', o, boundsOf(scene)));
                const added = model.transact(label, (draft) => {
                    const target = findScene(draft, scene.id);
                    if (!target) {
                        return false;
                    }
                    target.roleplaces = (Array.isArray(target.roleplaces) ? target.roleplaces : []).concat(pairplaces);
                    return true;
                });
                if (added) {
                    model.select({scene: scene.id, kind: 'roleplace', id: pairplaces[0].id});
                    if (context.actions.focusField) {
                        context.actions.focusField('name');
                    }
                    announce(label);
                }
                return null;
            }).catch(Notification.exception);
    };

    /** Put back the room's own role-play places in the room being edited (its pairs, places and roles). */
    const resetRolePlaces = () => {
        const scene = model.getActiveScene();
        const env = scene ? scene.environment || {} : {};
        const preset = env.type === 'pack' ? context.presets[`${env.pack}/${env.room}`] : null;
        const own = preset && Array.isArray(preset.roleplaces) ? preset.roleplaces : [];
        getString('editorchange_resetroleplaces', 'mod_vrroom').then((label) => {
            const done = model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                if (!target) {
                    return false;
                }
                target.roleplaces = clone(own);
                return true;
            });
            if (done) {
                model.select(null);
                announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    // The room's own props (room_looks; the airport's suitcase), which a model thing can be.
    const roomPropsOf = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        return def && Array.isArray(def.props) ? def.props.filter((p) => p && typeof p.name === 'string') : [];
    };

    /**
     * Add an object to the room being edited.
     *
     * @param {string} kind Kind.
     * @param {string|undefined} media audio or video for media objects.
     * @param {HTMLElement} trigger The menu item.
     * @param {string} [presetname] A physical thing of the Add menu (a PHYSICAL key; kind is its kind).
     * @param {string} [roomprop] One of the room's own props (a model drawn from the room's file, no file chosen).
     */
    const addObject = (kind, media, trigger, presetname, roomprop) => { // eslint-disable-line complexity
        // A role-play pair and a "No entry until..." block are added their own way.
        const special = {roleplay: addRolePair, barrier: addBarrier, roomlabel: addRoomLabel, paint: startPainting}[kind];
        if (special) {
            special();
            return;
        }
        const scene = model.getActiveScene();
        const preset = presetname && Object.prototype.hasOwnProperty.call(PHYSICAL, presetname) ? PHYSICAL[presetname] : null;
        if (presetname && (!preset || preset.kind !== kind)) {
            return;
        }
        if (!scene || !KINDLABELS[kind] || !kindAllowed(features, kind, media)) {
            return;
        }
        const photo = isPhotoScene(scene);
        if (photo && PHOTO_EXCLUDED.includes(kind)) {
            return;
        }
        if (!hasRoomFor(scene, INTERACTABLES.includes(kind) ? 'interactable' : kind)) {
            return;
        }
        let assetpromise = Promise.resolve(null);
        const prop = kind === 'model' && roomprop ? roomPropsOf(scene).find((p) => p.name === roomprop) : null;
        if (roomprop && !prop) {
            return;
        }
        if (prop) {
            assetpromise = Promise.resolve({roomprop: prop.name});
        } else if (kind === 'model') {
            assetpromise = chooseAsset('model', ['models', 'assets'], trigger);
        } else if (kind === 'image') {
            assetpromise = chooseAsset('image', ['media', 'assets'], trigger);
        } else if (kind === 'media') {
            assetpromise = chooseAsset(media === 'video' ? 'video' : 'audio', ['media', 'assets'], trigger);
        } else if (kind === 'exhibit') {
            assetpromise = chooseExhibit(trigger);
        }
        const collection = INTERACTABLES.includes(kind) ? 'interactable' : kind;
        // What the steps below learn, passed along the flat promise chain.
        const state = {asset: null, doc: null, current: null, name: null};
        assetpromise.then((asset) => {
            if (['model', 'image', 'media', 'exhibit'].includes(kind) && !asset) {
                return null;
            }
            state.asset = asset;
            state.doc = model.getDocument();
            state.current = findScene(state.doc, scene.id);
            // A physical thing is named after what it is ("Crate 2").
            const kindlabel = preset ? strings[preset.label] : strings[KINDLABELS[kind]];
            const count = getCollection(clone(state.current), collection)
                .filter((o) => (preset ? String(o.name || '').startsWith(kindlabel)
                    : collection !== 'interactable' || o.kind === kind)).length;
            // One of the room's own props is named after it ("Suitcase").
            if (asset && asset.roomprop) {
                return propLabel(asset.roomprop);
            }
            // An exhibit is named after its package.
            if (kind === 'exhibit' && asset.title) {
                return asset.title;
            }
            return getString('editornewname', 'mod_vrroom', {kind: kindlabel, number: count + 1});
        }).then((name) => {
            if (name === null) {
                return null;
            }
            state.name = name;
            return getString('editorchange_add', 'mod_vrroom', name);
        }).then((label) => {
            if (label === null) {
                return null;
            }
            const id = model.newId(PREFIXES[kind]);
            const p = view && !photo ? view.getPlacement() : roomCentre();
            const object = newObject(kind, id, state.name, p, {asset: state.asset, media: media === 'video' ? 'video' : 'audio',
                scene: state.current, doc: state.doc, preset: preset ? presetname : null});
            if (!object) {
                return null;
            }
            if (photo) {
                // In a photo room a new thing goes where the teacher is looking (or ahead of the start).
                const look = view && view.getLookDirection ? view.getLookDirection() : null;
                const spawns = Array.isArray(state.current.spawn) ? state.current.spawn : [];
                const startyaw = spawns.length ? Number(spawns[0].yaw) || 0 : 0;
                setPlacement(object, look ? look.yaw : startyaw, look ? look.pitch : 0);
            }
            keepInside(collection, object, boundsOf(state.current));
            let full = false;
            const added = model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                if (!target) {
                    return false;
                }
                const items = getCollection(target, collection);
                const max = Number(context.info[LIMITS[collection]]) || 0;
                if (max && items.length >= max) {
                    // Another object arrived while the file dialogue was open.
                    full = true;
                    return false;
                }
                items.push(object);
                return true;
            });
            if (full) {
                hasRoomFor(findScene(model.getDocument(), scene.id) || scene, collection);
            }
            if (!added) {
                return null;
            }
            // Keyboard users carry on in the new object's Name field.
            if (context.actions.focusField) {
                context.actions.focusField('name');
            }
            model.select({scene: scene.id, kind: collection, id: id});
            placeWithClick(photo);
            announce(label);
            return null;
        }).catch(Notification.exception);
    };

    /** Delete the selected object (not the surroundings, not a room's last start point). */
    const deleteSelection = () => {
        const ref = model.getSelection();
        const doc = model.getDocument();
        const object = findRef(doc, ref);
        if (!ref || !object || ref.kind === 'environment') {
            return;
        }
        if (ref.kind === ROOMLABEL) {
            deleteRoomLabel(ref, object);
            return;
        }
        const scene = findScene(doc, ref.scene);
        if (ref.kind === 'spawn' && (!Array.isArray(scene.spawn) || scene.spawn.length < 2)) {
            return;
        }
        const name = displayName(object);
        // A thing the tasks need is not deleted: the save would fail with ids the teacher cannot read.
        const refs = graphReferences(doc, new Set([String(ref.id)]));
        if (refs.length) {
            describeRefs(refs).then((uses) => noteString('editordeleteblocked', {name: name, uses: uses}))
                .catch(Notification.exception);
            return;
        }
        let retargeted = 0;
        getString('editorchange_delete', 'mod_vrroom', name).then((label) => {
            const deleted = model.transact(label, (draft) => {
                const target = findScene(draft, ref.scene);
                const list = getCollection(target, ref.kind);
                const index = list.findIndex((o) => o && o.id === ref.id);
                if (index < 0) {
                    return false;
                }
                const [gone] = list.splice(index, 1);
                if (ref.kind === 'roleplace') {
                    // A role-play place goes with its partner: a pair is two places or none.
                    const partner = list.findIndex((o) => o && o.pair === gone.pair);
                    if (partner >= 0) {
                        list.splice(partner, 1);
                    }
                }
                // Keep the room valid on its own: nothing may point at what is gone.
                if (ref.kind === 'zone') {
                    forgetZone(target, ref.id);
                }
                getCollection(target, 'interactable').forEach((item) => {
                    if (ref.kind === 'zone' && item.zone === ref.id) {
                        delete item.zone;
                    }
                    if (ref.kind === 'interactable' && item.opens === ref.id) {
                        delete item.opens;
                    }
                });
                // No plate may open what is gone.
                getCollection(target, 'interactable').concat(getCollection(target, 'prop')).forEach((thing) => {
                    const plate = thing && thing.physics && thing.physics.plate;
                    if (plate && Array.isArray(plate.opens)) {
                        plate.opens = plate.opens.filter((id) => id !== ref.id);
                    }
                });
                forgetIds(draft, new Set([String(ref.id)]));
                if (ref.kind === 'spawn') {
                    retargeted = retargetPortals(draft, ref.scene, ref.id);
                }
                return true;
            });
            if (!deleted) {
                return null;
            }
            model.select(null);
            announce(label);
            if (retargeted) {
                noteString('editorportalsretargeted', retargeted);
            }
            return null;
        }).catch(Notification.exception);
    };

    /** Copy the selected object with new ids, half a metre to the side. */
    const duplicateSelection = () => {
        const ref = model.getSelection();
        const object = findRef(model.getDocument(), ref);
        if (!ref || !object || ref.kind === 'environment') {
            return;
        }
        if (ref.kind === ROOMLABEL) {
            duplicateRoomLabel(ref, object);
            return;
        }
        const kind = ref.kind === 'interactable' ? object.kind : ref.kind;
        const scene = findScene(model.getDocument(), ref.scene);
        if (!scene || !hasRoomFor(scene, ref.kind)) {
            return;
        }
        getString('editorchange_add', 'mod_vrroom', displayName(object)).then((label) => {
            const copy = clone(object);
            copy.id = model.newId(PREFIXES[kind] || 'x');
            const key = ref.kind === 'zone' ? 'center' : 'position';
            if (ref.kind === 'interactable' && isPhotoScene(scene)) {
                // In a photo room the copy sits a little to the right of the original, at the same distance.
                const p = placementOf(copy);
                setPlacement(copy, p.yaw - 10, p.pitch, p.distance);
            } else if (Array.isArray(copy[key]) && copy[key].length === 3 && copy.physics && copy.physics.set) {
                // A set (rods) is laid out along x: its copy (physics and set kept) goes in the next row behind it.
                const depth = Array.isArray(copy.size) ? Number(copy.size[2]) || 0 : 0;
                const z = Number(copy[key][2]) + Math.max(0.15, depth + 0.05);
                copy[key] = [copy[key][0], copy[key][1], Math.round(z * 1000) / 1000];
            } else if (Array.isArray(copy[key]) && copy[key].length === 3) {
                copy[key] = [Math.round((Number(copy[key][0]) + 0.5) * 1000) / 1000, copy[key][1], copy[key][2]];
            }
            keepInside(ref.kind, copy, boundsOf(scene));
            model.transact(label, (draft) => {
                const target = findScene(draft, ref.scene);
                if (!target) {
                    return false;
                }
                getCollection(target, ref.kind).push(copy);
                return true;
            });
            model.select({scene: ref.scene, kind: ref.kind, id: copy.id});
            announce(label);
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Whether no more rooms may be added: mod_vrroom has no limit; a plugin embedding the editor may set its own
     * (info.maxscenes, such as a tour assignment's photos).
     *
     * @param {Object} doc The document.
     * @returns {boolean}
     */
    const roomsFull = (doc) => {
        const max = Number(context.info.maxscenes);
        return Number.isFinite(max) && max > 0 && (doc.scenes || []).length >= max;
    };

    /**
     * Add a photo room: the teacher picks or uploads a 360° photo, and the room is that photo with
     * one start point at its centre.
     *
     * @param {HTMLElement|null} trigger The button, focused again when the dialogue closes.
     */
    const addPhotoScene = (trigger) => {
        const state = {asset: null, name: '', spawnname: ''};
        chooseAsset('panorama', ['environment', 'assets'], trigger || null).then((asset) => {
            if (!asset) {
                return null;
            }
            state.asset = asset;
            const number = (model.getDocument().scenes || []).length + 1;
            return Promise.all([
                getString('editornewphotoscenename', 'mod_vrroom', number),
                getString('editornewname', 'mod_vrroom', {kind: strings.editoraddspawn, number: 1}),
            ]);
        }).then((names) => {
            if (!names) {
                return null;
            }
            [state.name, state.spawnname] = names;
            return getString('editorchange_add', 'mod_vrroom', state.name);
        }).then((label) => {
            if (label === null) {
                return null;
            }
            const sceneid = model.newSceneId();
            const scene = newPhotoScene(sceneid, state.name, model.newId('s'), state.spawnname, toRef(state.asset));
            const added = model.transact(label, (draft) => {
                if (roomsFull(draft)) {
                    return false;
                }
                draft.scenes.push(scene);
                return true;
            });
            if (added) {
                model.setActiveScene(sceneid);
                model.select({scene: sceneid, kind: 'environment', id: sceneid});
                announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Add a room: built from the first built-in surroundings, or a photo room.
     *
     * @param {string} [kind] 'photo' for a photo room; a site without presets (an assignment's
     *     tour) only has photo rooms.
     * @param {HTMLElement} [trigger] The button.
     */
    const addScene = (kind, trigger) => {
        const doc = model.getDocument();
        if (roomsFull(doc)) {
            return;
        }
        if (kind === 'photo' || features.photoonly || !Object.keys(context.presets).length) {
            addPhotoScene(trigger || null);
            return;
        }
        const presetids = Object.keys(context.presets);
        const presetid = presetids.includes('gallery-hall') ? 'gallery-hall' : presetids[0];
        const preset = context.presets[presetid];
        if (!preset) {
            return;
        }
        const number = (doc.scenes || []).length + 1;
        let name = '';
        let spawnname = '';
        Promise.all([
            getString('editornewscene', 'mod_vrroom', number),
            getString('editornewname', 'mod_vrroom', {kind: strings.editoraddspawn, number: 1}),
        ]).then((values) => {
            [name, spawnname] = values;
            return getString('editorchange_add', 'mod_vrroom', name);
        }).then((label) => {
            const sceneid = model.newSceneId();
            const spawn = preset.spawn || {position: [0, 0, 0], yaw: 0};
            const scene = {
                schema: 'vrroom-scene/1',
                id: sceneid,
                name: name,
                environment: {type: 'preset', preset: presetid, shape: clone(preset.shape), sky: preset.sky,
                    lights: clone(preset.lights || []), bounds: clone(preset.bounds)},
                spawn: [{id: model.newId('s'), name: spawnname, position: clone(spawn.position || [0, 0, 0]),
                    yaw: Number(spawn.yaw) || 0}],
                zones: [],
                props: [],
                interactables: [],
            };
            model.transact(label, (draft) => {
                draft.scenes.push(scene);
                return true;
            });
            model.setActiveScene(sceneid);
            model.select({scene: sceneid, kind: 'environment', id: sceneid});
            announce(label);
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Delete a room and everything in it (never the last one), after asking.
     *
     * The portals of other rooms that lead into it go too. A room whose contents (or whose
     * portals into it) the tasks use is not deleted: the teacher is told which tasks.
     *
     * @param {string} sceneid Scene id.
     * @param {HTMLElement} [trigger] The button, focused again when the dialogue closes.
     */
    const deleteScene = (sceneid, trigger) => {
        const doc = model.getDocument();
        const scene = findScene(doc, sceneid);
        if (!scene || doc.scenes.length < 2) {
            return;
        }
        const name = displayName(scene);
        const portals = portalsInto(doc, sceneid);
        const ids = idsOfScene(scene);
        portals.forEach((p) => ids.add(String(p.item.id)));
        const refs = graphReferences(doc, ids, new Set([String(sceneid)]));
        if (refs.length) {
            describeRefs(refs).then((uses) => noteString('editordeleteblocked', {name: name, uses: uses}))
                .catch(Notification.exception);
            return;
        }
        // The confirmation's body is HTML: the room name a teacher typed goes in as text.
        const safename = escapeHTML(name);
        const question = portals.length
            ? getString('editordeletesceneportals', 'mod_vrroom', {name: safename, count: portals.length})
            : getString('editordeletesceneconfirm', 'mod_vrroom', safename);
        // The title and button may be the backend's words (editor_labels), escaped there.
        const confirmation = Notification.deleteCancelPromise(getLabelHTML('editordeletescene'), question,
            getLabelHTML('editordeletescene'), {triggerElement: trigger || null});
        confirmation.then(() => true, () => false).then((confirmed) => {
            return confirmed ? getString('editorchange_delete', 'mod_vrroom', name) : null;
        }).then((label) => {
            if (label === null) {
                // Cancelled.
                return null;
            }
            const deleted = model.transact(label, (draft) => {
                if (!findScene(draft, sceneid) || draft.scenes.length < 2) {
                    return false;
                }
                const gone = idsOfScene(findScene(draft, sceneid));
                draft.scenes = draft.scenes.filter((s) => s.id !== sceneid);
                draft.scenes.forEach((s) => {
                    s.interactables = (Array.isArray(s.interactables) ? s.interactables : []).filter((item) => {
                        const into = item && item.kind === 'portal' && item.target && item.target.scene === sceneid;
                        if (into) {
                            gone.add(String(item.id));
                        }
                        return !into;
                    });
                    // Nothing may open a portal that is gone.
                    s.interactables.forEach((item) => {
                        if (item.opens && gone.has(String(item.opens))) {
                            delete item.opens;
                        }
                    });
                });
                forgetIds(draft, gone);
                return true;
            });
            if (deleted) {
                announce(label);
                if (portals.length) {
                    noteString('editorportalsremoved', portals.length);
                }
            }
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Move a room up or down; the first room is where students start.
     *
     * @param {string} sceneid Scene id.
     * @param {number} delta -1 or 1.
     */
    const moveScene = (sceneid, delta) => {
        const doc = model.getDocument();
        const index = doc.scenes.findIndex((s) => s.id === sceneid);
        const other = index + delta;
        if (index < 0 || other < 0 || other >= doc.scenes.length) {
            return;
        }
        getString('editorchange_edit', 'mod_vrroom', displayName(doc.scenes[index])).then((label) => {
            model.transact(label, (draft) => {
                const [moved] = draft.scenes.splice(index, 1);
                draft.scenes.splice(other, 0, moved);
                return true;
            });
            return null;
        }).catch(Notification.exception);
    };

    context.actions = {
        addObject: addObject,
        // The outline's choice: the view goes to the thing (Walk: in front of it; Plan: its floor; Overview: framed).
        goToSelection: () => {
            if (view && view.goTo) {
                view.goTo();
            }
        },
        deleteSelection: deleteSelection,
        duplicateSelection: duplicateSelection,
        // A person (or their patrol dot) clicked in the 3D view: their card opens, as the Story tab's Edit does.
        openPerson: (id) => goToItem('person', id),
        // The inspector's action buttons (resetroleplaces: "Reset to the room's own role-play places").
        inspectorAction: (name) => {
            if (name === 'resetroleplaces') {
                resetRolePlaces();
            }
        },
        addScene: addScene,
        deleteScene: deleteScene,
        moveScene: moveScene,
        upload: (kind, returnfocus) => upload(api.form, kind, context.assets, returnfocus),
        // A picture to paint on a wall: resolves {file, url, name} or null.
        choosePicture: (returnfocus) => chooseAsset('image', ['media', 'assets'], returnfocus).then((asset) => (asset
            ? {file: toRef(asset), url: asset.url, name: String(asset.filename || '').replace(/\.[^.]*$/, '')} : null)),
        // "Upload a room file (.vrpack)": the room is kept as the activity's own; resolves {key, room} or null.
        // A world file (several rooms) reloads the editor on its rooms: unsaved changes are saved first, and if that
        // save fails nothing is uploaded.
        uploadPackage: (returnfocus, kind = 'room') => (kind === 'room' && model.isDirty()
            ? save().then(() => (model.isDirty() ? null : openPackageUpload(returnfocus, kind)))
            : openPackageUpload(returnfocus, kind)),
        showMessage: (message) => {
            messageText(message).then(showMessage).catch(Notification.exception);
        },
        keptInside: (names) => {
            // An unnamed start point arrives as its id: name it as the outline does.
            const scene = model.getActiveScene();
            const spawns = scene && Array.isArray(scene.spawn) ? scene.spawn : [];
            Promise.all(names.map((name) => {
                const index = spawns.findIndex((spawn) => spawn && spawn.id === name && !(spawn.name || '').trim());
                return index < 0 ? name : spawnLabel({name: '', number: index + 1});
            })).then((labels) => noteString('editorkeptinside', nameList(labels))).catch(Notification.exception);
        },
        // Where the teacher clicks in the room next: [x, y, z]; null: nowhere, undefined: another pick took over.
        pickPoint: () => (view ? view.pickPoint() : Promise.resolve(null)),
        loadWalk: (url) => (view ? view.loadWalk(url) : Promise.resolve(null)),
        photoBlocked: (names) => noteString('editorphotoexhibits', nameList(names)),
        environmentFitted: ({start, moved, restored = []}) => {
            if (restored.length && !moved.length) {
                noteString('editorenvrestored', nameList(restored));
            } else if (moved.length) {
                noteString(start ? 'editorenvstartmoved' : 'editorenvmoved', nameList(moved));
            } else if (start) {
                noteString('editorenvstart', null);
            }
        },
        onClearance: (cramped, buried = []) => {
            if (!cramped.length) {
                if (buried.length) {
                    // Stations and objects left in the furniture, typically after the surroundings changed.
                    noteString('editorinfurniture', nameList(buried.map((b) => b.name)), 'clearance');
                    return;
                }
                hideNote('clearance');
                return;
            }
            const first = cramped[0];
            spawnLabel(first).then((name) => {
                if (first.distance === 0) {
                    return noteString('editorspawnonfurniture', name, 'clearance');
                }
                return noteString('editorspawncramped', {name: name, distance: first.distance}, 'clearance');
            }).catch(Notification.exception);
        },
        onMode: (mode) => {
            root.querySelectorAll('[data-action="vrroom-editor-mode"]').forEach((button) => {
                const on = button.dataset.mode === mode;
                button.classList.toggle('active', on);
                button.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        },
    };

    /**
     * Switch between the Room, Tasks and Story tabs.
     *
     * @param {string} tab room, tasks or story.
     */
    const showTab = (tab) => {
        const roomtab = tab !== 'tasks' && tab !== 'story';
        region(root, 'vrroom-editor-room').classList.toggle('d-none', !roomtab);
        region(root, 'vrroom-editor-tasks').classList.toggle('d-none', tab !== 'tasks');
        const storypanel = region(root, 'vrroom-editor-story');
        if (storypanel) {
            storypanel.classList.toggle('d-none', tab !== 'story');
        }
        root.querySelectorAll('[data-action="vrroom-editor-tab"]').forEach((button) => {
            const on = button.dataset.tab === tab;
            button.classList.toggle('active', on);
            button.setAttribute('aria-selected', on ? 'true' : 'false');
            button.setAttribute('tabindex', on ? '0' : '-1');
        });
    };

    /** Undo/Redo buttons and the save status follow the model. */
    const updateToolbar = () => {
        undobutton.disabled = !model.canUndo();
        redobutton.disabled = !model.canRedo();
        const labels = [];
        labels.push(model.canUndo() ? getString('editorundolabel', 'mod_vrroom', model.undoLabel())
            : Promise.resolve(strings.editorundo));
        labels.push(model.canRedo() ? getString('editorredolabel', 'mod_vrroom', model.redoLabel())
            : Promise.resolve(strings.editorredo));
        // A title (not an aria-label) keeps the buttons' accessible names "Undo" and "Redo".
        Promise.all(labels).then(([undo, redo]) => {
            undobutton.title = undo;
            redobutton.title = redo;
            return null;
        }).catch(Notification.exception);
    };

    /** The status line after an edit, undo or redo. */
    const updateStatus = () => {
        if (saving) {
            return;
        }
        if (model.isDirty()) {
            setStatus(strings.editorunsaved);
        } else {
            setStatus(eversaved ? strings.editorsaved : '');
        }
    };

    /**
     * Check what the server will check about the tasks, so the teacher sees it on the Tasks tab.
     *
     * @param {Object} doc Document.
     * @returns {Promise<string|null>} A message, or null when the tasks are fine.
     */
    const checkLogic = (doc) => {
        if (!features.logic) {
            // No tasks here (an assignment's tour): the server checks nothing about them either.
            return Promise.resolve(null);
        }
        const errors = validate(doc.graph || {});
        if (errors.length) {
            // A problem {key, a}: a lang string of mod_vrroom (the PHP graph_validator's), its place in the page's words.
            const keys = [errors[0].key, ...WORD_KEYS];
            return getStrings(keys.map((key) => ({key: key, component: 'mod_vrroom'})))
                .then(async(values) => {
                    const words = Object.fromEntries(keys.map((key, i) => [key, values[i]]));
                    const text = await getString('logicinvalid', 'mod_vrroom', problemInWords(errors[0], doc.graph, words));
                    return {text: text, place: placeOf(errors[0], doc.graph, words)};
                });
        }
        const objectives = (doc.graph && Array.isArray(doc.graph.objectives)) ? doc.graph.objectives : [];
        const missing = (doc.bindings || []).find((b) => !(Number(b.questionbankentryid) > 0));
        if (missing) {
            const objective = objectives.find((o) => o && o.type === 'answer_question' && Number(o.slot) === Number(missing.slot));
            const name = objective ? String(objective.title || objective.id) : String(missing.slot);
            return getString('logicnoquestion', 'mod_vrroom', name).then((text) => ({text: text,
                place: objective ? {path: `objectives[${objectives.indexOf(objective)}].question`, words: name} : null}));
        }
        return Promise.resolve(null);
    };

    /**
     * Validate and save everything.
     *
     * @returns {Promise<boolean>} Whether the document was saved.
     */
    /**
     * Upload a room, exhibit or world file in a modal form.
     *
     * @param {HTMLElement} returnfocus Where focus goes back to.
     * @param {string} kind 'room' or 'exhibit'.
     * @returns {Promise<Object|null>} {key, room}, {exhibit}, or null (cancelled, or a world, which reloads the page).
     */
    const openPackageUpload = (returnfocus, kind) => new Promise((resolve) => {
        const form = new ModalForm({
            formClass: 'mod_vrroom\\form\\package_upload',
            args: {cmid: api.cmid, kind: kind},
            modalConfig: {title: getString(kind === 'exhibit' ? 'editorexhibitupload' : 'packageupload', 'mod_vrroom')},
            returnFocus: returnfocus,
        });
        let done = false;
        form.addEventListener(form.events.FORM_SUBMITTED, (e) => {
            done = true;
            if (e.detail && e.detail.key && e.detail.room) {
                context.presets[e.detail.key] = e.detail.room;
            }
            if (e.detail && e.detail.world) {
                // A world file: its rooms are now the activity's, and the editor opens again on them.
                const world = e.detail.world;
                const go = () => {
                    window.location.href = world.reload;
                };
                const warnings = Array.isArray(world.warnings) ? world.warnings : [];
                if (warnings.length) {
                    getString('packageworldadded', 'mod_vrroom').then((title) => Notification.alert(title,
                        warnings.map((w) => '<p>' + escapeHTML(w) + '</p>').join(''))).then((modal) => {
                        modal.getRoot().on(ModalEvents.hidden, go);
                        return null;
                    }).catch(go);
                } else {
                    go();
                }
                resolve(null);
                return;
            }
            if (e.detail && e.detail.exhibit) {
                // A new exhibit of this activity: offered from now on.
                const list = Array.isArray(context.info.exhibits) ? context.info.exhibits : [];
                context.info.exhibits = [e.detail.exhibit].concat(list.filter((x) => x.key !== e.detail.exhibit.key));
            }
            resolve(e.detail || null);
        });
        form.addEventListener(form.events.FORM_CANCELLED, () => resolve(null));
        form.show().then(() => {
            form.modal.getRoot().on('modal:hidden', () => {
                if (!done) {
                    resolve(null);
                }
            });
            return null;
        }).catch(Notification.exception);
    });

    /**
     * Why a save failed, for the teacher: too large for the site (larger than PHP's post_max_size, whatever the error
     * looks like: PHP empties the request, or a web server refuses it first), the network, or the server's own reason.
     *
     * @param {*} error The failure.
     * @param {number} sentbytes The size of what was sent.
     * @returns {Promise<string>}
     */
    const saveFailure = (error, sentbytes) => {
        const most = Number(context.info.maxrequest) || 0;
        if (tooLarge(sentbytes, most)) {
            return getString('editortoolarge', 'mod_vrroom', {size: displaySize(sentbytes), most: displaySize(most)});
        }
        return isNetworkError(error) ? getString('editornetworkerror', 'mod_vrroom')
            : getString('editorsavefailed', 'mod_vrroom', plainMessage(error && error.message));
    };

    /**
     * A size in bytes for people (kB or MB).
     *
     * @param {number} bytes The size.
     * @returns {string}
     */
    const displaySize = (bytes) => (bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB'
        : Math.ceil(bytes / 1024) + ' kB');

    const save = () => {
        if (saving) {
            return Promise.resolve(false);
        }
        const doc = model.getDocument();
        const savepending = new Pending('mod_vrroom/editor_app:save');
        saving = true;
        savebutton.disabled = true;
        // The document being sent, once the checks have passed: a failure after that is a failed save.
        let savedoc = null;
        let saved = false;
        let sentbytes = 0;
        return checkLogic(doc).then((problem) => {
            if (problem) {
                // Refused before sending: said in the alert that stays until closed (as a failed save), and heard once;
                // the status line keeps what is true, that the changes are unsaved, and Save works again.
                showTab('tasks');
                setStatus(strings.editorunsaved);
                announce(problem.text);
                showNote(problem.text, 'error', problem.place);
                return null;
            }
            setStatus(strings.editorsaving);
            const payload = {
                schema: doc.schema || 'vrroom-editdoc/1',
                revision: model.getRevision(),
                scenes: doc.scenes,
                graph: doc.graph,
                bindings: doc.bindings,
            };
            savedoc = doc;
            sentbytes = new Blob([JSON.stringify(payload)]).size;
            return api.save(payload);
        }).then((result) => {
            if (!result) {
                return null;
            }
            // Only what was sent is stored; edits made while saving stay unsaved.
            model.markSaved(result.revision, savedoc);
            // The story checker's problems with what was stored (editor_save's problems), shown on the Story tab.
            if (story && Array.isArray(result.problems)) {
                story.setProblems(result.problems);
            }
            hideNote('error');
            eversaved = true;
            saved = true;
            showDone();
            return model.isDirty() ? strings.editorunsaved : strings.editorsaved;
        }).catch(async(error) => {
            if (!savedoc) {
                // The checks themselves failed: nothing was sent.
                Notification.exception(error);
                return null;
            }
            const reason = saveFailure(error, sentbytes);
            // The whole reason (such as what lies outside the room) goes in the note and is heard once.
            announce(await noteError(reason));
            return strings.editorunsaved;
        }).then((said) => {
            if (said) {
                // The status line is heard by itself (role="status").
                setStatus(said);
            }
            return null;
        }).catch(Notification.exception).finally(() => {
            saving = false;
            savebutton.disabled = false;
            updateToolbar();
            savepending.resolve();
        }).then(() => saved);
    };

    /** After a save, the backend's "Done" link (back to where the editor was opened from). */
    const showDone = () => {
        const done = region(root, 'vrroom-editor-done');
        // An always-visible exit link (backend exit) already leads back.
        if (done && api.doneurl && !exit) {
            done.setAttribute('href', api.doneurl);
            done.classList.remove('d-none');
        }
    };

    /**
     * Show only what the editor info allows and what suits the active room: a photo room has no
     * zones, start points to add, blocks or things to pick up, and no move/rotate/resize gizmo.
     */
    const updateSceneTools = () => {
        const active = model.getActiveScene();
        const photo = features.photoonly || isPhotoScene(active);
        root.querySelectorAll('[data-action="vrroom-editor-add"]').forEach((button) => {
            const kind = button.dataset.kind;
            const shown = kindAllowed(features, kind, button.dataset.media) && !(photo && PHOTO_EXCLUDED.includes(kind));
            const item = button.closest('.dropdown-menu > li') || button;
            item.classList.toggle('d-none', !shown);
        });
        // The media heading and its divider go when no media item is left.
        const media = Array.from(root.querySelectorAll('.dropdown-menu [data-action="vrroom-editor-add"][data-kind="media"]'));
        const anymedia = media.some((button) => !(button.closest('li') || button).classList.contains('d-none'));
        root.querySelectorAll('[data-region="vrroom-editor-add-mediahead"]').forEach((el) => {
            el.classList.toggle('d-none', !anymedia);
        });
        // The room's own props (the airport's suitcase): one button each, after the physical things.
        const roomprops = roomPropsOf(model.getActiveScene());
        root.querySelectorAll('[data-region="vrroom-editor-add-roomprops"]').forEach((holder) => {
            const names = roomprops.map((p) => p.name).join('|');
            if (holder.dataset.names !== names) {
                holder.dataset.names = names;
                const list = holder.parentElement;
                list.querySelectorAll('[data-roomprop]').forEach((b) => (b.closest('li') || b).remove());
                let after = holder;
                roomprops.forEach((p) => {
                    const li = document.createElement('li');
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'dropdown-item';
                    b.dataset.action = 'vrroom-editor-add';
                    b.dataset.kind = 'model';
                    b.dataset.roomprop = p.name;
                    b.textContent = propLabel(p.name);
                    li.append(b);
                    after.after(li);
                    after = li;
                });
            }
        });
        root.querySelectorAll('[data-region="vrroom-editor-add-roomprophead"]').forEach((el) => {
            el.classList.toggle('d-none', !roomprops.length || photo);
        });
        // So do the physical things' heading and divider.
        const physical = Array.from(root.querySelectorAll('.dropdown-menu [data-action="vrroom-editor-add"][data-preset]'));
        const anyphysical = physical.some((button) => !(button.closest('li') || button).classList.contains('d-none'));
        root.querySelectorAll('[data-region="vrroom-editor-add-physicalhead"]').forEach((el) => {
            el.classList.toggle('d-none', !anyphysical);
        });
        root.querySelectorAll('[data-action="vrroom-editor-mode"]').forEach((button) => {
            button.disabled = !view || photo;
        });
        const modes = region(root, 'vrroom-editor-modes');
        if (modes) {
            modes.classList.toggle('d-none', photo);
        }
        const photohelp = region(root, 'vrroom-editor-photohelp');
        if (photohelp) {
            photohelp.classList.toggle('d-none', !photo || !active);
        }
        // Nothing can be added before there is a room to add it to.
        const addtoggle = root.querySelector('.vrroom-editor-toolbar .dropdown-toggle');
        const adddropdown = region(root, 'vrroom-editor-adddropdown');
        if (addtoggle && loaded) {
            addtoggle.disabled = !active;
            updateAddButtons(active);
            // A disabled button gets no mouse events, so the reason goes on its wrapper too.
            const why = active ? '' : strings[features.photoonly ? 'editoraddphotofirst' : 'editoraddroomfirst'];
            [addtoggle, adddropdown].forEach((el) => {
                if (!el) {
                    return;
                }
                if (why) {
                    el.title = why;
                } else {
                    el.removeAttribute('title');
                }
            });
        }
        updateEmptyState();
    };

    /**
     * The toolbar's Add buttons of a photo-only editor: like the Add menu, usable once there is a photo.
     *
     * @param {Object|null} active The active room.
     */
    const updateAddButtons = (active) => {
        const buttons = region(root, 'vrroom-editor-addbuttons');
        if (!buttons) {
            return;
        }
        const why = active ? '' : strings.editoraddphotofirst;
        buttons.querySelectorAll('[data-action="vrroom-editor-add"]').forEach((button) => {
            button.disabled = !active;
        });
        if (why) {
            buttons.title = why;
        } else {
            buttons.removeAttribute('title');
        }
        // The phone's "More" menu (the buttons after the first two): usable with a photo, gone when it has no item.
        const more = region(buttons, 'vrroom-editor-addmore');
        if (more) {
            const items = Array.from(more.querySelectorAll('.dropdown-menu > li'));
            more.classList.toggle('d-none', items.every((item) => item.classList.contains('d-none')));
            const toggle = more.querySelector('.dropdown-toggle');
            if (toggle) {
                toggle.disabled = !active;
            }
        }
    };

    /** The empty-room panel in the 3D preview, while the document has no rooms (backend emptystate). */
    const updateEmptyState = () => {
        const panel = region(root, 'vrroom-editor-empty');
        if (!panel || !emptystate) {
            return;
        }
        const doc = model.getDocument();
        const empty = loaded && !(doc.scenes || []).length;
        if (empty && panel.classList.contains('d-none')) {
            region(root, 'vrroom-editor-emptytitle').textContent = emptystate.title;
            const text = region(root, 'vrroom-editor-emptytext');
            text.textContent = emptystate.text;
            text.classList.toggle('d-none', emptystate.text === '');
            const photoroom = features.photoonly || !Object.keys(context.presets).length;
            region(root, 'vrroom-editor-emptyadd').textContent = strings[photoroom ? 'editoraddphotoscene' : 'editoraddscene'];
            const link = region(root, 'vrroom-editor-emptylink');
            if (emptystate.link) {
                link.textContent = emptystate.link.label;
                link.setAttribute('href', emptystate.link.url);
            }
            link.parentElement.classList.toggle('d-none', !emptystate.link);
        }
        panel.classList.toggle('d-none', !empty);
    };

    // The requirements strip (backend requirements): what each item said last, so only changes are announced.
    const requirementtexts = [];
    let requirementsrender = 0;

    /** Count the requirements again and show them (the strip is a polite live region). */
    const updateRequirements = () => {
        const strip = region(root, 'vrroom-editor-requirements');
        if (!strip || !requirements.length) {
            return;
        }
        const doc = model.getDocument();
        const id = ++requirementsrender;
        Promise.all(requirements.map((item) => {
            if (item.kind === 'reachable') {
                const reach = reachableOf(doc);
                const met = reach.total > 0 && reach.count === reach.total;
                return getString('editorreqreachable', 'mod_vrroom', {label: item.label, count: reach.count, total: reach.total})
                    .then((text) => (met ? getString('editorreqmet', 'mod_vrroom', text) : text))
                    .then((text) => ({text: text, state: met ? 'met' : '', kind: item.kind, label: item.label,
                        count: reach.count, min: item.min, max: item.max, total: reach.total}));
            }
            const count = item.kind ? countOf(doc, item.kind) : item.count;
            const a = {label: item.label, count: count, min: item.min, max: item.max};
            let key = 'editorreqcount';
            if (item.min && item.max) {
                key = 'editorreqminmax';
            } else if (item.min) {
                key = 'editorreqmin';
            } else if (item.max) {
                key = 'editorreqmax';
            }
            let state = '';
            if (item.max && count > item.max) {
                state = 'over';
            } else if (item.min && count >= item.min) {
                state = 'met';
            }
            return getString(key, 'mod_vrroom', a).then((text) => {
                if (state === 'met') {
                    return getString('editorreqmet', 'mod_vrroom', text);
                }
                return state === 'over' ? getString('editorreqover', 'mod_vrroom', text) : text;
            }).then((text) => ({text: text, state: state, kind: item.kind, label: item.label, count: count,
                min: item.min, max: item.max}));
        })).then((items) => {
            if (id !== requirementsrender) {
                return null;
            }
            drawRequirements(strip, items);
            // The page around the editor (an assignment's tips) follows the counts.
            root.dispatchEvent(new CustomEvent('vrroom-editor:requirements', {
                bubbles: true,
                detail: {items: items.map((item) => Object.assign({kind: item.kind, label: item.label, count: item.count,
                    min: item.min, max: item.max, state: item.state}, item.total === undefined ? {} : {total: item.total}))},
            }));
            return null;
        }).catch(Notification.exception);
    };

    /**
     * Draw the requirements strip: one item per requirement, its text replaced only when it changed (the
     * strip is a live region), with data-kind, data-count and data-state for the page around the editor.
     *
     * @param {HTMLElement} strip The strip.
     * @param {Object[]} items [{text, state, kind, count}] in requirements order.
     */
    const drawRequirements = (strip, items) => {
        if (!strip.children.length) {
            items.forEach((unused, i) => {
                const li = document.createElement('li');
                li.className = 'list-inline-item';
                if (i > 0) {
                    const dot = document.createElement('span');
                    dot.setAttribute('aria-hidden', 'true');
                    dot.className = 'me-2';
                    dot.textContent = '\u00b7';
                    li.appendChild(dot);
                }
                li.appendChild(document.createElement('span'));
                strip.appendChild(li);
            });
            strip.classList.remove('d-none');
        }
        items.forEach((item, i) => {
            const li = strip.children[i];
            li.dataset.kind = item.kind;
            li.dataset.count = String(item.count);
            li.dataset.state = item.state;
            const span = li.lastElementChild;
            if (requirementtexts[i] !== item.text) {
                requirementtexts[i] = item.text;
                span.textContent = item.text;
            }
            span.classList.toggle('text-success', item.state === 'met');
            span.classList.toggle('text-danger', item.state === 'over');
        });
    };

    /**
     * Leave the editor by the exit link, asking to save first when there are unsaved changes.
     *
     * @param {HTMLElement} trigger The exit link.
     */
    const leave = (trigger) => {
        if (!exit) {
            return;
        }
        if (!model.isDirty() && !saving) {
            window.location.href = exit.url;
            return;
        }
        Notification.saveCancelPromise(
            getString('editorleavetitle', 'mod_vrroom'),
            getString('editorleaveunsaved', 'mod_vrroom'),
            getString('editorsaveandleave', 'mod_vrroom'),
            {triggerElement: trigger}
        ).then(() => true, () => false).then((confirmed) => (confirmed ? save() : false)).then((done) => {
            if (done && !model.isDirty()) {
                window.location.href = exit.url;
            }
            return null;
        }).catch(Notification.exception);
    };

    if (exit) {
        const exitlink = region(root, 'vrroom-editor-exit');
        if (exitlink) {
            exitlink.textContent = exit.label;
            exitlink.setAttribute('href', exit.url);
            exitlink.classList.remove('d-none');
        }
    }

    if (!features.logic) {
        // No tasks in this editor: the Tasks and Story tabs go, the Room tab is all there is.
        const hidden = '[data-action="vrroom-editor-tab"][data-tab="tasks"], [data-action="vrroom-editor-tab"][data-tab="story"]';
        root.querySelectorAll(hidden).forEach((button) => {
            (button.closest('li') || button).classList.add('d-none');
        });
        const tabs = region(root, 'vrroom-editor-tabs');
        if (tabs) {
            tabs.classList.add('d-none');
        }
    }

    // Toolbar.
    root.addEventListener('click', (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || !root.contains(button) || button.disabled) {
            return;
        }
        switch (button.dataset.action) {
            case 'vrroom-editor-add':
                e.preventDefault();
                addObject(button.dataset.kind, button.dataset.media, button, button.dataset.preset, button.dataset.roomprop);
                break;
            case 'vrroom-editor-mode':
                if (view) {
                    view.setMode(button.dataset.mode);
                }
                break;
            case 'vrroom-editor-undo':
                model.undo();
                break;
            case 'vrroom-editor-redo':
                model.redo();
                break;
            case 'vrroom-editor-save':
                save();
                break;
            case 'vrroom-editor-tab':
                showTab(button.dataset.tab);
                break;
            case 'vrroom-editor-note-close':
                hideNote();
                break;
            case 'vrroom-editor-exit':
                e.preventDefault();
                leave(button);
                break;
            case 'vrroom-editor-large':
                setLarge(root, !root.classList.contains('vrroom-editor-large'));
                break;
            case 'vrroom-editor-empty-add':
                addScene(features.photoonly ? 'photo' : 'preset', button);
                break;
        }
    });
    // Esc leaves the larger preview (not while typing in a field or with a dialogue open).
    root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && root.classList.contains('vrroom-editor-large') && !document.querySelector('.modal.show')
                && !e.target.closest('input, textarea, select, [contenteditable="true"]')) {
            setLarge(root, false);
        }
    });
    window.addEventListener('beforeunload', (e) => {
        if (model.isDirty()) {
            e.preventDefault();
            e.returnValue = '';
        }
    });
    model.on('change', () => {
        updateToolbar();
        updateStatus();
        updateSceneTools();
        updateRequirements();
    });
    model.on('scene', updateSceneTools);
    model.on('saved', updateToolbar);

    // The 3D preview, when the browser can draw it.
    if (isWebGLAvailable()) {
        try {
            view = initView(stage, model, context);
        } catch (error) {
            Log.debug(error);
            view = null;
        }
    }
    if (!view) {
        canvas.classList.add('d-none');
        showMessage(strings.editornowebgl);
        root.querySelectorAll('[data-action="vrroom-editor-mode"]').forEach((button) => {
            button.disabled = true;
        });
    }

    const outline = initOutline(region(root, 'vrroom-editor-outline'), model, context);
    const inspector = initInspector(region(root, 'vrroom-editor-inspector'), model, context);
    // The editor_roomlabels open(id) (the Story tab's Edit on a label's problem) works in this editor.
    bindRoomLabels(model, context.actions);
    // The room's picture slots below the 3D view. A dropped picture file is stored as one of VR room's own
    // assets, so only VR room's own editor takes them (not an editor another plugin runs with its backend).
    initSlots(region(root, 'vrroom-editor-slots'), model, context, {view: view, chooseAsset: chooseAsset,
        announce: announce, showMessage: showMessage, cmid: api.own ? api.cmid : 0});
    // The people in the room (scripted characters).
    initCharacters(region(root, 'vrroom-editor-characters'), model, context, {view: view, announce: announce,
        needed: (id, name) => {
            const refs = graphReferences(model.getDocument(), new Set([String(id)]));
            if (refs.length) {
                describeRefs(refs).then((uses) => noteString('editordeleteblocked', {name: name, uses: uses}))
                    .catch(Notification.exception);
            }
            return refs.length > 0;
        },
        tellTalkUses: (refs, name) => describeRefs(refs)
            .then((uses) => noteString('editortalksneeded', {name: name, uses: uses})).catch(Notification.exception),
        forget: (draft, id) => forgetIds(draft, new Set([String(id)])),
        forgetTask: removeObjectiveRefs, tryTour: tourTrier(api, context.info, () => model.getDocument())});
    // The room's house rules (a zone not to walk into yet: warnings, then a reset).
    houserules = initHouseRules(region(root, 'vrroom-editor-houserules'), model, context, {announce: announce});
    // The room's live text screens: what each says, changed by condition (the story editor, stage 4).
    const screens = initScreens(region(root, 'vrroom-editor-screens'), model, context);
    // Keyboard ways through: skip links at the top of each tab, long lists as one tab stop each (editor_keyboard).
    const keyboardkeys = ['editorrovinghint', 'editorrovingposition', 'editorskiplinks', 'editorskipto'];
    getStrings(keyboardkeys.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        const words = {};
        keyboardkeys.forEach((key, i) => {
            words[key] = values[i];
        });
        // The editorskipto string keeps its "{$a}" (no value given), filled per panel by editor_keyboard.
        initKeyboard(root, words);
        return null;
    }).catch(Notification.exception);
    // The activity's cut scenes (editor_cutscenes).
    cutscenesPanel(region(root, 'vrroom-editor-cutscenes'), model, context, api, announce, () => view);
    /**
     * Open an item where it is edited (the Story tab's Edit, a person clicked in the 3D view).
     *
     * @param {string} kind person, houserule, objective, rule, screen or label
     * @param {string} id
     */
    const goToItem = (kind, id) => {
        if (kind === 'screen') {
            showTab('room');
            screens.open(String(id));
            return;
        }
        // A room label (VR Assign's editor_roomlabels): chosen, its text field focused.
        if (kind === 'label') {
            showTab('room');
            openRoomLabel(String(id));
            return;
        }
        const place = {person: 'vrroom-editor-characters', houserule: 'vrroom-editor-houserules',
            objective: 'vrroom-editor-logic', rule: 'vrroom-editor-logic'}[kind];
        showTab(kind === 'objective' || kind === 'rule' ? 'tasks' : 'room');
        const target = place ? region(root, place) : null;
        // A person: open their conversation in the people list and go to it; without one, go to their name.
        const summary = kind === 'person' && target
            ? target.querySelector(`summary[data-key="${CSS.escape(String(id))}|summary"]`) : null;
        if (summary) {
            summary.closest('details').open = true;
            summary.scrollIntoView({block: 'start'});
            summary.focus();
        } else if (target) {
            target.scrollIntoView({block: 'start'});
            const first = (kind === 'person' && target.querySelector(`[data-key="${CSS.escape(String(id))}|name"]`))
                || target.querySelector('input, select, button, textarea');
            if (first) {
                first.focus();
            }
        }
    };
    let logic = Promise.resolve(null);
    if (features.logic) {
        // "Preview from here" on its items (editor_storypreview), registered before the tab draws them.
        initStoryPreview({registerPreview: registerStoryPreview}, api, context.info);
        // The Story tab: the whole story as a flow; Edit on an item opens it where it is edited today.
        story = initStory(region(root, 'vrroom-editor-story'), model, {cmid: api.own ? api.cmid : 0, info: context.info,
            presets: context.presets}, {
            announce: announce,
            goTo: (kind, id) => goToItem(kind, id),
        });
        // The Mechanics panel above the tasks: presets and meters. Its house-rule presets go to the room's house rules.
        initMechanics(region(root, 'vrroom-editor-mechanics'), model, {
            announce: announce,
            houseRule: () => {
                showTab('room');
                const add = root.querySelector('[data-action="vrroom-houserule-add"]');
                if (add) {
                    add.scrollIntoView({block: 'center'});
                    add.focus();
                }
            },
            barrier: () => {
                showTab('room');
                addBarrier();
            },
        });
        const logicapi = initLogic(region(root, 'vrroom-editor-logic'), model, {
            questions: context.questions,
            presets: context.presets,
            info: context.info,
        });
        logic = Promise.resolve(logicapi && logicapi.ready ? logicapi.ready : logicapi);
    }

    return Promise.all([outline, inspector, logic]).then(() => {
        const first = model.getActiveScene();
        if (first) {
            model.select({scene: first.id, kind: 'environment', id: first.id});
        }
        loaded = true;
        savebutton.disabled = false;
        setStatus('');
        updateToolbar();
        updateSceneTools();
        updateRequirements();
        root.dataset.vrroomEditorReady = '1';
        return null;
    });
};
