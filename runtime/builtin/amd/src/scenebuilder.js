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
import {buildEnvironment, buildPanoramaPlaceholder, isPhone} from 'vrroomruntime_builtin/environment';
import {PLINTH_EDGE} from 'vrroomruntime_builtin/exhibitstand';
import {buildPortalMarker} from 'vrroomruntime_builtin/markers';
import {buildPortalLook, showBeyond} from 'vrroomruntime_builtin/portallook';
import {paintMesh} from 'vrroomruntime_builtin/paint';
import {placementTransform} from 'vrroomruntime_builtin/placement';
import {quicken} from 'vrroomruntime_builtin/quickrays';
import {canvasSpec} from 'vrroomruntime_builtin/toolrules';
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

/** @var {number} At least how far in front of an exhibit's footprint its viewing ring is (m). */
const EXHIBIT_VIEW = 0.9;

/** @var {number} Half the angle an exhibit may fill in the view when looked at from its ring (radians: 70° view, 70%). */
const EXHIBIT_HALF_ANGLE = 0.43;

/**
 * How far from an exhibit's middle (on the floor) a visitor stands to see all of it: at least the ring's least
 * distance and 1.7 m, further for a tall or wide one, so its whole height fits in the view with a margin.
 *
 * @param {number[]} size The exhibit's size [w, h, d] (m).
 * @returns {number} metres
 */
export const exhibitViewDistance = (size) => {
    const [w, h, d] = Array.isArray(size) && size.length >= 3 ? size.map((v) => Math.max(0, Number(v) || 0)) : [1, 1, 1];
    const fit = Math.max(h, w * 0.6) / 2 / Math.tan(EXHIBIT_HALF_ANGLE) + d / 2;
    return Math.round(Math.max(1.7, d / 2 + EXHIBIT_VIEW, fit) * 100) / 100;
};

/**
 * Marker look by station state (the shared chrome): disc, ring, ring width and icon colour. A dark
 * glass disc with a white ring for a station to do, an amber ring for the next one, a green disc with
 * a tick when done, a dim ring and a padlock while locked.
 */
const BADGE_COLOURS = {
    todo: {disc: 'rgba(18, 22, 28, 0.72)', ring: '#ffffff', width: 7, icon: '#ffffff'},
    next: {disc: 'rgba(18, 22, 28, 0.78)', ring: '#ffc107', width: 8, icon: '#ffffff'},
    done: {disc: '#2fbf71', ring: '#ffffff', width: 5, icon: '#ffffff'},
    locked: {disc: 'rgba(18, 22, 28, 0.6)', ring: 'rgba(255, 255, 255, 0.5)', width: 4, icon: 'rgba(255, 255, 255, 0.8)'},
};

/**
 * Ring colour of a station to do, by marker kind, so the kinds differ at a glance (amber stays for
 * the next step and green for done). The floor ring under the marker takes the same colour.
 */
const KIND_TINTS = {
    talk: '#20c997',
    inspect: '#6ea8fe',
    puzzle: '#b197fc',
    info: '#ffffff',
    disc: 'rgba(255, 255, 255, 0.75)',
};

/**
 * The floor ring's colour for a marker kind and state.
 *
 * @param {string} kind Marker kind.
 * @param {string} state Station state.
 * @returns {number} 0xrrggbb
 */
const floorTint = (kind, state) => {
    if (state === 'next') {
        return 0xffc107;
    }
    const tint = KIND_TINTS[kind];
    return tint && tint.charAt(0) === '#' && kind !== 'info' ? parseInt(tint.slice(1), 16) : 0x6ec1ff;
};

/** Amber of the next step, the dwell ring and the halo. */
const AMBER = '#ffc107';

/** Marker kinds (the icon on the disc). */
const MARKER_KINDS = ['talk', 'inspect', 'puzzle', 'info', 'disc'];

/** A station within this distance (m, on the floor) of a role-play spot is a place to talk. */
const TALK_RADIUS = 1.5;

/** How far a marker bobs up and down (m, each way: 2 cm in all) and how long one bob takes (s). */
const BOB_HEIGHT = 0.01;
const BOB_PERIOD = 2;

/** The done moment's burst: points and how long it lasts (s). */
const BURST_POINTS = 50;
const BURST_TIME = 0.8;

/** Station labels show their text up to this distance (m); beyond it only the marker shows. */
const LABEL_FAR = 15;

/** Height of the HUD's row of buttons along the top of the stage (px): labels fade there. */
const LABEL_HUD_PX = 56;

/** How often each label checks whether its station is in sight (s). */
const LABEL_SIGHT_TIME = 0.3;

/** @var {number} Seconds between two decisions of which labels cover which (declutter()); the fade runs every frame. */
const DECLUTTER_TIME = 0.2;

/** @var {number} How much clear room (a share of the two labels' sizes) a covered label needs before it shows again. */
const DECLUTTER_MARGIN = 0.15;

/** A room label's height in the room (m): by default, and the least and most (room_labels on the server). */
export const ROOM_LABEL_SIZE = 0.3;
const ROOM_LABEL_MIN = 0.05;
const ROOM_LABEL_MAX = 3;

/** A room label's picture: its height, the text's size, the margin either side and the widest it gets (px). */
const ROOM_LABEL_PX = 128;
const ROOM_LABEL_FONT = 72;
const ROOM_LABEL_PAD = 40;
const ROOM_LABEL_WIDEST = 2048;

/**
 * The least height (px) of a room label's lettering on screen, its capital letters, in a view ROOM_LABEL_VIEW_PX high
 * (1280 x 720): seen from afar a label grows so its letters stay this high. 8 px (Check-in from the airport's arrival)
 * was the limit of reading, not a target (overseer, 2026-12-15; DESIGN-room-labels §11).
 */
export const ROOM_LABEL_LEAST_CAP_PX = 14;
export const ROOM_LABEL_VIEW_PX = 720;

/** The capital height of the label's bold sans-serif as a share of its font size (DejaVu Sans Bold 0.73, Arial 0.72). */
export const ROOM_LABEL_CAP_EM = 0.72;

/** The most a room label grows to keep its letters that high: three times its own size. */
export const ROOM_LABEL_MAX_GROWTH = 3;

/**
 * A room label's height as drawn from a distance: its size while near, then growing with the distance so its letters
 * are never less than ROOM_LABEL_LEAST_CAP_PX high in a ROOM_LABEL_VIEW_PX high view of this camera, up to
 * ROOM_LABEL_MAX_GROWTH times its size. Seen at height h from distance d, a camera whose vertical field of view is 2a
 * shows it h / (2 d tan a) of the view high; its letters are capshare of that.
 *
 * @param {number} size Its height in the room (m).
 * @param {number} distance From the viewer to the label, in the same units.
 * @param {number} tanhalf tan of half the camera's vertical field of view (not a number: the label keeps its size).
 * @param {number} capshare Its letters' capital height as a share of its height (roomLabelCapShare()).
 * @returns {number} The height to draw it (m).
 */
export const roomLabelHeight = (size, distance, tanhalf, capshare) => {
    if (!(distance > 0 && distance < Infinity && tanhalf > 0 && tanhalf < Infinity && capshare > 0)) {
        return size;
    }
    const least = ROOM_LABEL_LEAST_CAP_PX * 2 * distance * tanhalf / (ROOM_LABEL_VIEW_PX * capshare);
    return least <= size ? size : Math.min(size * ROOM_LABEL_MAX_GROWTH, least);
};

/**
 * The capital height of a room label's letters as a share of the label's height, for the font size its text got.
 *
 * @param {number} fontsize The text's size on the label's picture (px; ROOM_LABEL_FONT, smaller for a long text).
 * @returns {number} capital height / label height
 */
export const roomLabelCapShare = (fontsize) => ROOM_LABEL_CAP_EM * fontsize / ROOM_LABEL_PX;

/**
 * The labels a room draws (scene.labels, DESIGN-room-labels §2): each with an id, some text, a position of three
 * numbers and a height in metres (the default when none is given, kept within the least and most). A label with no
 * text (one being written in the editor) or no position is not drawn; a room without the key draws none.
 *
 * @param {Object} doc The scene document.
 * @returns {Object[]} [{id, text, position: number[3], size}]
 */
export const roomLabelsOf = (doc) => {
    const list = doc && Array.isArray(doc.labels) ? doc.labels : [];
    const seen = new Set();
    return list.filter((label) => {
        if (!label || typeof label.id !== 'string' || seen.has(label.id) || typeof label.text !== 'string'
                || label.text.trim() === '' || !Array.isArray(label.position) || label.position.length !== 3
                || !label.position.every((v) => v !== null && v !== '' && Number.isFinite(Number(v)))) {
            return false;
        }
        seen.add(label.id);
        return true;
    }).map((label) => {
        const size = Number(label.size);
        return {
            id: label.id,
            text: label.text,
            position: label.position.map(Number),
            size: Number.isFinite(size) && size > 0 ? Math.min(ROOM_LABEL_MAX, Math.max(ROOM_LABEL_MIN, size)) : ROOM_LABEL_SIZE,
        };
    });
};

/**
 * Station labels and markers make way for faces: they fade to YIELD_OPACITY over YIELD_TIME (s) while
 * a head is within YIELD_ANGLE of them as seen from the camera, and nearer (HEAD_RADIUS m: a head's
 * own size, for a face close by).
 */
const YIELD_OPACITY = 0.15;
const YIELD_TIME = 0.15;
const YIELD_ANGLE = 6 * Math.PI / 180;
const HEAD_RADIUS = 0.16;

/**
 * How much of a station's label or marker shows while it makes way for a face (1 when clear).
 *
 * @param {Object} record The station's record.
 * @param {string} key labelyield or markeryield.
 * @returns {number}
 */
const yieldOf = (record, key) => (typeof record[key] === 'number' ? record[key] : 1);

/** How long a station marker's pop takes when it turns to done (s). */
const POP_TIME = 0.45;

/** Opacity of a station marker by state: done ones are slightly dimmed, locked ones more. */
const STATE_OPACITY = {todo: 1, next: 1, done: 0.85, locked: 0.6};

/**
 * Line icons (24 × 24 path data) drawn on the marker discs: by marker kind, and the done and locked
 * states. Drawn for this viewer in the shared icon style (round caps, stroke 2).
 */
const ICONS = {
    // A speech bubble with a tail at the lower left.
    talk: 'M5.5 4h13a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4h-.5A2.5 2.5 0 0 1 3 14.5v-8A2.5 2.5 0 0 1 5.5 4z',
    // A magnifier: a round lens and a short thick handle.
    inspect: 'M10 3.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15 15l5.5 5.5',
    // A key: a round bow, the shaft and two teeth.
    puzzle: 'M7.5 11.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10.7 12.8L20 3.5M15.5 8l3 3M18 5.5l2.5 2.5',
    // The stem of a bold "i" (its dot is filled: INFO_DOT).
    info: 'M12 10.5v8',
    // A dot (filled).
    disc: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
    done: 'M20 6L9 17l-5-5',
    locked: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
};

/** The dot of the "i" (filled). */
const INFO_DOT = 'M12 4.6a1.9 1.9 0 1 0 0 3.8a1.9 1.9 0 1 0 0-3.8';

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
 * A point on the floor as [x, z], or null.
 *
 * @param {*} value A 3-vector.
 * @returns {number[]|null}
 */
const floorPoint = (value) => {
    if (!Array.isArray(value) || value.length !== 3) {
        return null;
    }
    const x = Number(value[0]);
    const z = Number(value[2]);
    return Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null;
};

/**
 * The marker of a station, from what it holds: a place to talk (on a role-play spot), something to
 * inspect (pictures, models, sound or video), a puzzle (a question, or a step of an escape room), or
 * something to read; else a plain disc (a station with no content). In a role-play room a station
 * whose text is a line to say (a question, an exclamation or a quotation) is a place to talk too.
 * An explicit item.marker (or content.marker) wins.
 *
 * Context: zones (Map or list of zones by id: a station's place is its zone's centre), roleplay
 * ([{a: {position}, b: {position}}]), openers (interactables that open this station), escape
 * (whether the room is an escape room).
 *
 * @param {Object} item The hotspot.
 * @param {Object} [context] Context.
 * @returns {string} talk, inspect, puzzle, info or disc
 */
// eslint-disable-next-line complexity
export const markerKind = (item, context = {}) => {
    const content = item && item.content && typeof item.content === 'object' ? item.content : {};
    const explicit = (item && item.marker) || content.marker;
    if (MARKER_KINDS.indexOf(explicit) >= 0) {
        return explicit;
    }
    // A station on (or beside) a role-play spot is a place to talk.
    let place = floorPoint(item && item.position);
    const zones = context.zones;
    if (item && item.zone && zones) {
        let zone = null;
        if (typeof zones.get === 'function') {
            zone = zones.get(item.zone);
        } else if (Array.isArray(zones)) {
            zone = zones.find((z) => z && z.id === item.zone);
        }
        const record = zone && zone.zone ? zone.zone : zone;
        const centre = record ? floorPoint(record.center) : null;
        if (centre) {
            place = centre;
        }
    }
    const spots = Array.isArray(context.roleplay) ? context.roleplay : [];
    if (place && spots.some((spot) => spot && ['a', 'b'].some((side) => {
        const p = spot[side] && typeof spot[side] === 'object' ? floorPoint(spot[side].position) : null;
        return p && Math.hypot(p[0] - place[0], p[1] - place[1]) <= TALK_RADIUS;
    }))) {
        return 'talk';
    }
    const kind = stationKind(item);
    if (kind === 'question' || (context.escape && item && item.zone && /^h-/.test(item.id || ''))) {
        return 'puzzle';
    }
    const media = Array.isArray(content.media) ? content.media.filter((m) => m) : [];
    const openers = Array.isArray(context.openers) ? context.openers : [];
    if (kind === 'media' || kind === 'object' || media.length ||
            openers.some((o) => o && ['image', 'model', 'media'].indexOf(o.kind) >= 0)) {
        return 'inspect';
    }
    // The server sends the text formatted as html (scene_formatter::prepare_content); the editor has text.
    const text = [content.html, content.text].filter((t) => typeof t === 'string').join(' ')
        .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&quot;|&#0?34;/g, '"')
        .replace(/\s+/g, ' ').trim();
    // In a role-play room, a station whose text is a line to say (a question, an exclamation or a
    // quotation) is a place to talk.
    if (text && spots.length && /[?!\u00bf\u00a1\u00ab\u00bb\u201c\u201d"]/.test(text)) {
        return 'talk';
    }
    return text ? 'info' : 'disc';
};

/**
 * Draw a station marker in the shared chrome: a dark glass disc with a white ring and the kind's
 * white line icon; an amber ring for the next station, a green disc with a tick when done, a
 * padlock while locked. A dwell in progress draws an amber arc round the outside.
 *
 * @param {HTMLCanvasElement} canvas The canvas (square: 256 × 256 in the room).
 * @param {string} kind Marker kind (talk, inspect, puzzle, info, disc).
 * @param {string} state todo, next, done or locked.
 * @param {number|null} [progress] Share of the dwell done (0–1), or null.
 */
const drawBadge = (canvas, kind, state, progress = null) => {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    // Line widths are given for a 128 px canvas.
    const k = size / 128;
    const c = size / 2;
    const look = BADGE_COLOURS[state] || BADGE_COLOURS.todo;
    const radius = size / 2 - 14 * k;
    let ring = look.ring;
    if (state === 'todo') {
        // A station to do: the ring in the kind's colour.
        ring = KIND_TINTS[kind] || look.ring;
    }
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, Math.PI * 2);
    ctx.fillStyle = look.disc;
    ctx.fill();
    ctx.lineWidth = look.width * k;
    ctx.strokeStyle = ring;
    ctx.stroke();
    if (typeof progress === 'number' && progress > 0) {
        // The dwell: a faint track and the amber share done, clockwise from the top.
        ctx.lineCap = 'round';
        ctx.lineWidth = 7 * k;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.beginPath();
        ctx.arc(c, c, size / 2 - 5 * k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = AMBER;
        ctx.beginPath();
        ctx.arc(c, c, size / 2 - 5 * k, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
        ctx.stroke();
    }
    let icon = ICONS[kind] || ICONS.disc;
    if (state === 'done' || state === 'locked') {
        icon = ICONS[state];
    }
    if (typeof Path2D === 'undefined') {
        return;
    }
    ctx.save();
    // A big bold icon: its 24-unit box spans about 62% of the disc, so the drawn shape fills about 55%.
    const box = radius * 2 * 0.62;
    ctx.translate(c - box / 2, c - box / 2);
    ctx.scale(box / 24, box / 24);
    ctx.strokeStyle = look.icon;
    ctx.fillStyle = look.icon;
    ctx.lineWidth = state === 'done' ? 3.4 : 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const path = new Path2D(icon);
    if (icon === ICONS.disc) {
        ctx.fill(path);
    } else {
        ctx.stroke(path);
    }
    if (icon === ICONS.info) {
        ctx.fill(new Path2D(INFO_DOT));
    }
    ctx.restore();
};

/**
 * Draw the soft amber halo behind a marker (a radial glow).
 *
 * @param {HTMLCanvasElement} canvas The canvas (128 × 128).
 */
const drawHalo = (canvas) => {
    const ctx = canvas.getContext('2d');
    const c = canvas.width / 2;
    const gradient = ctx.createRadialGradient(c, c, c * 0.3, c, c, c);
    gradient.addColorStop(0, 'rgba(255, 193, 7, 0.9)');
    gradient.addColorStop(0.45, 'rgba(255, 193, 7, 0.35)');
    gradient.addColorStop(1, 'rgba(255, 193, 7, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
};

/** A group talk orb: its diameter (m), its default colour, and how long one soft pulse takes (s). */
const ORB_SIZE = 0.45;
export const ORB_COLOUR = '#3d8bfd';
const ORB_PERIOD = 2.4;

/**
 * A group talk orb's colour: its own when it is a #rrggbb colour, else the default blue.
 *
 * @param {Object} item The orb.
 * @returns {string}
 */
export const orbColourOf = (item) => (item && typeof item.colour === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.colour)
    ? item.colour.toLowerCase() : ORB_COLOUR);

/**
 * A soft round glow in a colour.
 *
 * @param {HTMLCanvasElement} canvas The canvas.
 * @param {string} colour #rrggbb.
 */
const drawGlow = (canvas, colour) => {
    const ctx = canvas.getContext('2d');
    const c = canvas.width / 2;
    const rgb = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)).join(', ');
    const gradient = ctx.createRadialGradient(c, c, c * 0.2, c, c, c);
    gradient.addColorStop(0, `rgba(${rgb}, 0.9)`);
    gradient.addColorStop(0.45, `rgba(${rgb}, 0.4)`);
    gradient.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
};

/** Colours of the editor helpers and portals. */
const COLOURS = {
    zone: 0x3d8bfd,
    spawn: 0x20c997,
    roleplace: 0xffc107,
    portal: 0x6ea8fe,
    frame: 0x3b3f4a,
    grabbable: '#c8a050',
    prop: '#d9d4cc',
    speaker: 0x2b2f36,
    placeholder: 0xcccccc,
    mount: 0xf2efe8,
    screen: 0x111111,
    easel: 0xb08a5a,
};

/** @var {number} Share of a frame slot's width and height the picture may fill (the rest is the mount). */
const SLOT_MOUNT = 0.86;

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
        // An instanced or batched mesh's own buffers (instance matrices and colours) go only with the mesh itself.
        if ((child.isInstancedMesh || child.isBatchedMesh) && typeof child.dispose === 'function') {
            child.dispose();
        }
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
 * default detected), omit (ids of items not built: the viewer shows them another way), exhibit(item) → the
 * exhibit package's description ({url, size, ...}: the editor's, by the item's package; default item.exhibit).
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
    // The editor's role-play places (scene.roleplaces): id → {place, helper}; and a line joining each pair's two.
    const roleplaces = new Map();
    const pairlines = new Map();
    // The room's labels (scene.labels): id → {label, sprite}.
    const labels = new Map();
    let hidden = new Set(options.hidden instanceof Set ? options.hidden : []);
    let lockfn = null;
    // Whether the stations' states were shown once: only a later change to "done" pops the marker.
    let statesshown = false;
    let zonesvisible = editor;
    let disposed = false;
    const loads = [];
    // Role-play spots (stations on them are places to talk): options.roleplay, else the room's own.
    let roleplay = Array.isArray(options.roleplay) ? options.roleplay : null;
    // Whether the next station glows strongly (the coached start), and the marker under the pointer.
    let highlight = false;
    let hoverid = null;
    // Whether the room is an escape room (its stations are puzzles): it has the escape story board.
    const escaperoom = (Array.isArray(doc.interactables) ? doc.interactables : []).some((i) => i && i.id === 't-story');
    // One halo picture for every marker of the room.
    let halocanvas = null;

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

    // A room label (scene.labels, DESIGN-room-labels §3): the same rounded dark tag with white text, but sized in the
    // room (label.size metres high, as wide as its text) and depth-tested, so a wall hides it like any object. A sprite,
    // so it always faces the viewer and reads from every side. The text is drawn on the canvas, never as HTML.
    const makeRoomLabel = (label) => {
        const text = String(label.text);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const px = ROOM_LABEL_PX;
        const fontOf = (size) => `bold ${size}px sans-serif`;
        // A long text gets a smaller font rather than a picture wider than a texture may be.
        ctx.font = fontOf(ROOM_LABEL_FONT);
        const measured = Math.max(1, Math.ceil(ctx.measureText(text).width));
        const room = ROOM_LABEL_WIDEST - 2 * ROOM_LABEL_PAD;
        const fontsize = measured > room ? Math.max(12, Math.floor(ROOM_LABEL_FONT * room / measured)) : ROOM_LABEL_FONT;
        ctx.font = fontOf(fontsize);
        const width = Math.min(ROOM_LABEL_WIDEST, Math.ceil(ctx.measureText(text).width) + 2 * ROOM_LABEL_PAD);
        // Sizing the canvas clears its drawing state: the font is set again after.
        canvas.width = width;
        canvas.height = px;
        ctx.font = fontOf(fontsize);
        ctx.fillStyle = 'rgba(20, 24, 30, 0.82)';
        const r = 32;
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
        ctx.fillText(text, width / 2, px / 2 + 3);
        const material = new THREE.SpriteMaterial({map: canvasTexture(canvas), transparent: true, depthWrite: false,
            depthTest: true, sizeAttenuation: true});
        const sprite = new THREE.Sprite(material);
        const aspect = width / px;
        sprite.scale.set(label.size * aspect, label.size, 1);
        sprite.position.set(label.position[0], label.position[1], label.position[2]);
        // Seen from afar its letters keep a least height on screen (roomLabelHeight). The camera's own vertical field of
        // view is read from its projection (tan of half of it = 1 / element 5 of a perspective projection, which also
        // holds a zoom and each eye's camera in a headset; an orthographic view leaves the label its size). The distance
        // is measured in the room's own units (the label's parent), so a room drawn smaller in AR keeps the same rule;
        // the new height is applied to this frame's matrix at once.
        const eye = new THREE.Vector3();
        const capshare = roomLabelCapShare(fontsize);
        sprite.onBeforeRender = (renderer, scene, camera) => {
            // Read, never asked with getWorldPosition(): that would move an eye's camera in a headset (its matrix is set by hand).
            eye.setFromMatrixPosition(camera.matrixWorld);
            if (sprite.parent) {
                sprite.parent.worldToLocal(eye);
            }
            const e = camera.projectionMatrix.elements;
            const tanhalf = e[11] === -1 && e[5] > 0 ? 1 / e[5] : NaN;
            const height = roomLabelHeight(label.size, eye.distanceTo(sprite.position), tanhalf, capshare);
            if (height !== sprite.scale.y) {
                sprite.scale.set(height * aspect, height, 1);
                // The renderer takes the model-view matrix from matrixWorld right after this call.
                sprite.updateMatrixWorld(true);
            }
        };
        sprite.name = 'vrroom-room-label';
        sprite.userData.vrroomRoomLabel = {id: label.id};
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

    // Load a GLB into a group (placeholder in the editor until it arrives); a room's prop gives its own URL.
    const loadModel = (record, fileref, fit, centred, direct = null) => {
        const url = direct || resolveUrl(fileref);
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
            quicken(model);
            if (placeholder) {
                record.group.remove(placeholder);
                disposeTree(placeholder);
            }
            record.group.add(model);
            // Its own animations, for a rule that sets it moving (turning.js).
            record.group.userData.vrroomModel = {model: model, clips: Array.isArray(gltf.animations) ? gltf.animations : []};
            refreshItem(record);
            return;
        }), record.item);
    };

    // An exhibit (a package's model, authored in metres, its origin the middle of its base): loaded as it is; its clips
    // and model kept on the record for the viewer's exhibit tools (exhibit.js). The editor shows the package's
    // footprint as a box until the model is there, or when the package is missing.
    const buildExhibit = (record) => {
        const described = typeof options.exhibit === 'function' ? options.exhibit(record.item) : record.item.exhibit;
        record.exhibit = described || null;
        const size = described && Array.isArray(described.size) ? described.size.map(Number) : [1, 1, 1];
        // A plinth or table under it (the teacher's height): a small model sits at chest height, not on the floor.
        const plinth = Math.max(0, Math.min(2, Number(record.item.plinth) || 0));
        const mount = new THREE.Group();
        mount.name = 'vrroom-exhibit-mount';
        mount.position.y = plinth;
        record.group.add(mount);
        record.mount = mount;
        if (plinth > 0) {
            const stand = new THREE.Mesh(new THREE.BoxGeometry(size[0] + PLINTH_EDGE, plinth, size[2] + PLINTH_EDGE),
                new THREE.MeshStandardMaterial({color: new THREE.Color('#d9d4cc'), roughness: 0.85}));
            stand.position.y = plinth / 2;
            stand.name = 'vrroom-exhibit-plinth';
            record.group.add(stand);
        }
        // A room's own exhibit (builtin, contract C1): its simulation module draws all of it into an empty model, and
        // it has no ring (a visitor flies round it).
        if (described && described.builtin && !editor) {
            record.viewDistance = exhibitViewDistance(size);
            record.standAt = null;
            const model = new THREE.Group();
            model.name = 'vrroom-exhibit-model';
            mount.add(model);
            record.model = model;
            record.clips = [];
            if (typeof options.onExhibit === 'function') {
                options.onExhibit(record);
            }
            return;
        }
        // Where a visitor stands to look at it: a ring on the floor in front (its +z), as at a station, far enough
        // back to see all of it.
        const front = exhibitViewDistance(size);
        record.viewDistance = front;
        const ring = new THREE.Mesh(new THREE.RingGeometry(RING_RADIUS * 0.7, RING_RADIUS, 48),
            new THREE.MeshBasicMaterial({color: 0xffc107, transparent: true, opacity: 0.4, depthWrite: false,
                side: THREE.DoubleSide}));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(0, 0.02, front);
        ring.renderOrder = 1;
        ring.name = 'vrroom-exhibit-ring';
        ring.raycast = () => null;
        record.group.add(ring);
        record.standAt = new THREE.Vector3(0, 0, front);
        const placeholder = editor || !described ? new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]),
            new THREE.MeshBasicMaterial({color: COLOURS.placeholder, wireframe: true})) : null;
        if (placeholder) {
            placeholder.position.y = size[1] / 2;
            placeholder.name = 'vrroom-placeholder';
            mount.add(placeholder);
        }
        if (!described || !described.url || !loader) {
            return;
        }
        track(loader.loadAsync(described.url).then((gltf) => {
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
            if (placeholder) {
                mount.remove(placeholder);
                disposeTree(placeholder);
            }
            model.name = 'vrroom-exhibit-model';
            quicken(model);
            mount.add(model);
            record.model = model;
            record.clips = Array.isArray(gltf.animations) ? gltf.animations : [];
            refreshItem(record);
            if (typeof options.onExhibit === 'function') {
                options.onExhibit(record);
            }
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
    // What decides a station's marker kind: zones, role-play spots, what opens it, escape room.
    const roleplaySpots = () => {
        if (roleplay) {
            return roleplay;
        }
        const env = handle.environment;
        if (env && Array.isArray(env.roleplay)) {
            return env.roleplay;
        }
        if (Array.isArray(doc.roleplay)) {
            return doc.roleplay;
        }
        return doc.environment && Array.isArray(doc.environment.roleplay) ? doc.environment.roleplay : [];
    };
    const kindOf = (item) => {
        const openers = [];
        items.forEach((other) => {
            if (other.item.opens === item.id) {
                openers.push(other.item);
            }
        });
        (Array.isArray(doc.interactables) ? doc.interactables : []).forEach((other) => {
            if (other && other.opens === item.id && !items.has(other.id)) {
                openers.push(other);
            }
        });
        return markerKind(item, {zones: zones, roleplay: roleplaySpots(), openers: openers, escape: escaperoom});
    };
    // Redraw a marker's disc (state, kind, dwell).
    const redrawBadge = (record) => {
        drawBadge(record.badgecanvas, record.kindicon, record.state, record.progress);
        record.sphere.material.map.needsUpdate = true;
    };

    // A station attached to a picture or an object: its marker and label sit just under the thing's
    // lower edge, a little in front, never over its middle (the student came to look at it). The done
    // moment plays there too (the sparks are on the marker). Checked again now and then while models load.
    const tuckbox = new THREE.Box3();
    const tuckpoint = new THREE.Vector3();
    const tuckfront = new THREE.Vector3();
    const tuckMarker = (record, dt) => {
        record.tuckclock = (record.tuckclock || 0) - dt;
        if (record.tuckclock > 0 || record.tuckdone) {
            return;
        }
        record.tuckclock = 0.5;
        const openers = [];
        items.forEach((other) => {
            if (other.item.opens === record.item.id && (other.item.kind === 'image' || other.item.kind === 'model' ||
                    other.item.kind === 'media')) {
                openers.push(other);
            }
        });
        if (!openers.length) {
            record.tuckdone = true;
            return;
        }
        tuckbox.makeEmpty();
        openers.forEach((other) => tuckbox.expandByObject(other.group));
        if (tuckbox.isEmpty()) {
            return;
        }
        tuckbox.getCenter(tuckpoint);
        // In front: along the first opener's facing (+z of its group).
        tuckfront.set(0, 0, 1).applyQuaternion(openers[0].group.getWorldQuaternion(new THREE.Quaternion()));
        tuckpoint.y = tuckbox.min.y - BADGE_SIZE / 2 - 0.06;
        tuckpoint.addScaledVector(tuckfront, 0.08);
        const parent = record.group.parent;
        if (!parent) {
            return;
        }
        parent.worldToLocal(tuckpoint);
        const dy = record.group.position.y - tuckpoint.y;
        record.group.position.copy(tuckpoint);
        if (record.ring) {
            record.ring.position.y += dy;
        }
        if (record.label) {
            // The name under the marker, clear of the picture.
            record.label.position.y = -(BADGE_SIZE / 2 + 0.12);
        }
        record.group.updateMatrixWorld(true);
        // Models may still be loading: look again for a few seconds, then stop.
        record.tucks = (record.tucks || 0) + 1;
        record.tuckdone = record.tucks >= 10;
    };

    /**
     * A group talk orb: a softly glowing sphere in its colour, its label above it; touched, it offers its group talk.
     *
     * @param {Object} record The item's record.
     */
    const buildOrb = (record) => {
        const item = record.item;
        const colour = orbColourOf(item);
        // A coloured shell round a bright core, unlit and not toned down, so it is found across a room.
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(ORB_SIZE / 2, 32, 16),
            new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: 0.6, toneMapped: false,
                depthWrite: false}));
        sphere.name = 'vrroom-orb';
        const core = new THREE.Mesh(new THREE.SphereGeometry(ORB_SIZE * 0.28, 24, 12),
            new THREE.MeshBasicMaterial({color: new THREE.Color(colour).lerp(new THREE.Color('#ffffff'), 0.65),
                toneMapped: false}));
        sphere.add(core);
        record.group.add(sphere);
        const glowcanvas = document.createElement('canvas');
        glowcanvas.width = 128;
        glowcanvas.height = 128;
        drawGlow(glowcanvas, colour);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({map: canvasTexture(glowcanvas), transparent: true,
            depthWrite: false}));
        glow.material.toneMapped = false;
        glow.scale.set(ORB_SIZE * 3.2, ORB_SIZE * 3.2, 1);
        glow.renderOrder = 1;
        record.group.add(glow);
        record.orb = {sphere: sphere, glow: glow, phase: Math.random() * Math.PI * 2};
        const text = plainText(item.label || '');
        if (text) {
            const label = makeLabel(text);
            label.position.set(0, ORB_SIZE / 2 + 0.22, 0);
            record.group.add(label);
            record.label = label;
        }
    };

    const buildHotspot = (record) => {
        const item = record.item;
        const canvas = document.createElement('canvas');
        // Drawn at 256 px so the icon's lines stay crisp on a marker seen close in a headset.
        canvas.width = 256;
        canvas.height = 256;
        record.kindicon = kindOf(item);
        record.state = 'todo';
        record.progress = null;
        drawBadge(canvas, record.kindicon, record.state);
        record.badgecanvas = canvas;
        // The marker bobs gently (badge, halo, label and hit area together).
        const bob = new THREE.Group();
        bob.name = 'vrroom-marker';
        record.group.add(bob);
        record.bob = bob;
        record.bobphase = Math.random() * Math.PI * 2;
        if (!halocanvas) {
            halocanvas = document.createElement('canvas');
            halocanvas.width = 128;
            halocanvas.height = 128;
            drawHalo(halocanvas);
        }
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: canvasTexture(halocanvas), transparent: true,
            opacity: 0, depthWrite: false}));
        halo.scale.set(BADGE_SIZE * 2.4, BADGE_SIZE * 2.4, 1);
        halo.renderOrder = 1;
        halo.visible = false;
        bob.add(halo);
        record.halo = halo;
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({map: canvasTexture(canvas), transparent: true,
            depthWrite: false}));
        badge.scale.set(BADGE_SIZE, BADGE_SIZE, 1);
        badge.renderOrder = 2;
        bob.add(badge);
        const hit = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({visible: false}));
        bob.add(hit);
        const height = vec3(item.position, [0, 0, 0])[1];
        if (!panoramic && height > 0.3 && height < 3) {
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(RING_RADIUS * 0.7, RING_RADIUS, 48),
                new THREE.MeshBasicMaterial({color: floorTint(record.kindicon, 'todo'), transparent: true, opacity: 0.45,
                    depthWrite: false, side: THREE.DoubleSide})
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
            bob.add(label);
            record.label = label;
        }
        if (!editor) {
            // Markers and labels are upright whatever the hotspot's rotation.
            record.group.rotation.set(0, 0, 0);
        }
        record.sphere = badge;
    };

    // The done moment's burst: BURST_POINTS soft additive sparks flying out of the marker.
    const startBurst = (record) => {
        const positions = new Float32Array(BURST_POINTS * 3);
        const colours = new Float32Array(BURST_POINTS * 3);
        const velocities = new Float32Array(BURST_POINTS * 3);
        const palette = [new THREE.Color(0x2fbf71), new THREE.Color(0xffc107), new THREE.Color(0xffffff)];
        for (let i = 0; i < BURST_POINTS; i++) {
            const theta = Math.random() * Math.PI * 2;
            const z = Math.random() * 2 - 1;
            const r = Math.sqrt(1 - z * z);
            const speed = 0.6 + Math.random() * 0.7;
            velocities[i * 3] = r * Math.cos(theta) * speed;
            velocities[i * 3 + 1] = Math.abs(z) * speed * 0.8 + 0.3;
            velocities[i * 3 + 2] = r * Math.sin(theta) * speed;
            const colour = palette[i % palette.length];
            colours[i * 3] = colour.r;
            colours[i * 3 + 1] = colour.g;
            colours[i * 3 + 2] = colour.b;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        // Round soft sparks, not squares: a small radial glow as each point's picture.
        const dot = document.createElement('canvas');
        dot.width = 32;
        dot.height = 32;
        const ctx = dot.getContext('2d');
        const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(0.45, 'rgba(255,255,255,0.8)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 32, 32);
        const sprite = new THREE.CanvasTexture(dot);
        sprite.colorSpace = THREE.SRGBColorSpace;
        const points = new THREE.Points(geometry, new THREE.PointsMaterial({size: 0.06, vertexColors: true, map: sprite,
            alphaTest: 0.01, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending}));
        points.renderOrder = 3;
        points.frustumCulled = false;
        points.raycast = () => null;
        record.bob.add(points);
        if (record.burst) {
            removeObject(record.burst.points);
        }
        record.burst = {points: points, velocities: velocities, time: 0};
    };

    // Advance a burst; it goes after BURST_TIME.
    const updateBurst = (record, dt) => {
        const burst = record.burst;
        burst.time += dt;
        if (burst.time >= BURST_TIME || record.disposed) {
            if (burst.points.material.map) {
                burst.points.material.map.dispose();
            }
            removeObject(burst.points);
            record.burst = null;
            return;
        }
        const attribute = burst.points.geometry.getAttribute('position');
        const p = attribute.array;
        const v = burst.velocities;
        const drag = Math.max(0, 1 - 2.5 * dt);
        for (let i = 0; i < p.length; i += 3) {
            p[i] += v[i] * dt;
            p[i + 1] += v[i + 1] * dt;
            p[i + 2] += v[i + 2] * dt;
            v[i] *= drag;
            v[i + 1] = v[i + 1] * drag - 1.5 * dt;
            v[i + 2] *= drag;
        }
        attribute.needsUpdate = true;
        const t = burst.time / BURST_TIME;
        burst.points.material.opacity = 1 - t * t;
    };

    // Show a station's state on its marker: colour and icon of the badge, the ring, the dimming.
    // Returns whether the station has just turned to done (after the first showing).
    const showState = (record, state) => {
        if (!record.badgecanvas || record.state === state) {
            return false;
        }
        const justdone = statesshown && state === 'done';
        if (justdone && !reducedMotion()) {
            // The done moment: the marker pops (grows and settles back) and sparks fly as it turns green.
            record.pop = 0;
            startBurst(record);
        }
        record.state = state;
        record.progress = null;
        redrawBadge(record);
        if (record.ring) {
            record.ring.material.color.set(floorTint(record.kindicon, state));
        }
        refreshItem(record);
        return justdone;
    };

    const buildImage = (record) => {
        const item = record.item;
        let width = positive(item.width, 1.6);
        // A picture in a room's slot fits inside the slot's box, keeping its shape (never stretched): a framed
        // one on a pale mount that fills the frame, a screen's with dark bars, a board's pinned up on its own.
        const box = Array.isArray(item.fitbox) && item.fitbox.length === 2 && item.fitbox[0] > 0 && item.fitbox[1] > 0
            ? item.fitbox.map(Number) : null;
        const mount = box && item.slotkind === 'frame' ? SLOT_MOUNT : 1;
        if (box && item.slotkind !== 'board') {
            const back = new THREE.Mesh(new THREE.PlaneGeometry(box[0], box[1]),
                new THREE.MeshBasicMaterial({color: mount < 1 ? COLOURS.mount : COLOURS.screen, side: THREE.DoubleSide,
                    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}));
            back.position.z = 0.006;
            record.group.add(back);
        }
        const placeholder = new THREE.Mesh(
            new THREE.PlaneGeometry(width, width * 0.75),
            new THREE.MeshBasicMaterial({color: COLOURS.placeholder, side: THREE.DoubleSide})
        );
        if (box) {
            placeholder.visible = false;
        }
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
            if (box) {
                width = Math.min(box[0] * mount, box[1] * mount / aspect);
            }
            // Both sides show the picture the right way round (a sign with text on it, say).
            // A little in front of the wall or panel it hangs on, and drawn over it, so its edges are clean.
            texture.anisotropy = 4;
            const plane = twoFaced(new THREE.PlaneGeometry(width, width * aspect), new THREE.MeshBasicMaterial({map: texture,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
            plane.position.z = 0.012;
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
        const {parts, light} = buildPortalLook(THREE, {width: width, height: height,
            frame: item.frame === false ? null : COLOURS.frame, light: colourOf(item.colour, COLOURS.portal)});
        record.group.add(...parts);
        record.portal = light;
        const picture = resolveUrl(item.file);
        if (picture) {
            track(textureloader.loadAsync(picture).then((texture) => {
                if (disposed || record.disposed) {
                    texture.dispose();
                    return;
                }
                showBeyond(THREE, light, texture);
                // A picture does not pulse.
                record.portal = null;
                refreshItem(record);
                return;
            }), item);
        }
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

    /**
     * The room's prop a thing names (room_looks props: the campsite's log, the airport's suitcase), or null.
     *
     * @param {Object} item The thing.
     * @returns {Object|null} {name, url, size}
     */
    const roomProp = (item) => {
        const props = doc.environment && Array.isArray(doc.environment.props) ? doc.environment.props : [];
        return typeof item.prop === 'string' ? props.find((pr) => pr && pr.name === item.prop && pr.url) || null : null;
    };

    // A model: its file, or a room's prop standing at the prop's own size (a static thing, the airport's suitcase).
    const buildModel = (record) => {
        const item = record.item;
        const prop = item.file ? null : roomProp(item);
        if (prop) {
            loadModel(record, null, Math.max(...vec3(prop.size, [0.5, 0.5, 0.5])), false, prop.url);
            return;
        }
        loadModel(record, item.file, Number(item.fit), false);
    };

    const buildGrabbable = (record) => {
        const item = record.item;
        if (item.file && typeof item.file === 'object') {
            loadModel(record, item.file, Number(item.fit), true);
            return;
        }
        // A room's prop (room_looks props: the campsite's log), drawn at the grabbable's size; else its shape.
        const prop = roomProp(item);
        if (prop) {
            const own = vec3(item.size, prop.size || [0.2, 0.2, 0.2]);
            loadModel(record, null, Math.max(...own), true, prop.url);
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
        if (record.media && item.autoplay && !options.ahead) {
            Promise.resolve(record.media.play()).catch(() => null);
        }
    };

    // Visibility, hidden dimming and lock dimming of one interactable.
    const refreshItem = (record) => {
        const ishidden = hidden.has(record.item.id);
        if (record.unpainted && (editor || !ishidden)) {
            record.unpainted = false;
            const small = !!options.headset || (typeof options.phone === 'boolean' ? options.phone : isPhone());
            const paint = (image) => {
                const mesh = paintMesh(THREE, record.item, {small: small, pickable: editor, image: image});
                if (mesh) {
                    record.group.add(mesh);
                }
            };
            const url = record.item.file ? resolveUrl(record.item.file) : null;
            if (url) {
                // A picture of one's own: painted once it has come.
                track(textureloader.loadAsync(url).then((texture) => {
                    if (!disposed && !record.disposed) {
                        paint(texture.image);
                        refreshItem(record);
                    }
                    texture.dispose();
                    return;
                }), record.item);
            } else {
                paint(null);
            }
        }
        if (editor) {
            record.group.visible = true;
            setOpacity(record.group, ishidden ? DIMMED : 1);
            return;
        }
        record.group.visible = !ishidden;
        if (record.sphere) {
            let opacity = STATE_OPACITY[record.state] || 1;
            if (lockfn && lockfn(record.item)) {
                opacity = Math.min(opacity, STATE_OPACITY.locked);
            }
            record.baseopacity = opacity;
            record.sphere.material.opacity = opacity * yieldOf(record, 'markeryield');
            if (record.ring) {
                record.ring.material.opacity = 0.45 * opacity;
            }
            if (record.label) {
                record.label.material.opacity = opacity * (record.labelshown === undefined ? 1 : record.labelshown) *
                    yieldOf(record, 'labelyield');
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

    /**
     * A canvas to paint on: its board and its ground, on an easel that stands on the floor at the item's place, or by itself with
     * its middle there. (What is painted, the brushes and the paints: canvasroom-lazy.js.)
     *
     * @param {Object} record
     */
    const buildCanvas = (record) => {
        const spec = canvasSpec(record.item);
        const {width, height} = spec;
        const face = new THREE.Group();
        face.name = 'vrroom-canvas-face';
        const board = new THREE.Mesh(new THREE.BoxGeometry(width + 0.012, height + 0.012, 0.02),
            new THREE.MeshStandardMaterial({color: COLOURS.easel, roughness: 0.8}));
        board.position.z = -0.012;
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({color: spec.ground,
            roughness: 0.9}));
        face.add(board, ground);
        if (spec.stand) {
            // The middle about as high as one's chest, so that a seated person and a child reach most of it.
            const middle = Math.max(1.15, height / 2 + 0.55);
            const lean = -6 * DEG;
            const wood = new THREE.MeshStandardMaterial({color: COLOURS.easel, roughness: 0.8});
            const top = middle + height / 2 + 0.08;
            const leg = (x, z, tilt, long) => {
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.035, long, 0.025), wood);
                mesh.position.set(x, long / 2 * Math.cos(tilt), z);
                mesh.rotation.x = tilt;
                record.group.add(mesh);
            };
            const foot = Math.tan(-lean) * middle;
            // (All of them behind the board; the third leg meets it at its middle.)
            [-1, 1].forEach((side) => leg(side * Math.min(width * 0.36, 0.5), foot * (1 - top / middle / 2) - 0.045, lean, top));
            leg(0, -0.07 - Math.tan(14 * DEG) * middle / 2, 14 * DEG, middle);
            face.position.set(0, middle, 0);
            face.rotation.x = lean;
        }
        record.group.add(face);
        record.face = face;
        const url = record.item.file ? resolveUrl(record.item.file) : null;
        if (url) {
            // What one paints from is pinned up beside it.
            track(textureloader.loadAsync(url).then((texture) => {
                if (disposed || record.disposed) {
                    texture.dispose();
                    return;
                }
                texture.colorSpace = THREE.SRGBColorSpace;
                texture.anisotropy = 4;
                const image = texture.image || {};
                const aspect = image.width > 0 && image.height > 0 ? image.width / image.height : 1;
                const high = Math.min(0.45, height * 0.6);
                const plane = twoFaced(new THREE.PlaneGeometry(high * aspect, high), new THREE.MeshBasicMaterial({map: texture}));
                plane.position.set(-width / 2 - high * aspect / 2 - 0.07, height / 2 - high / 2, 0.02);
                face.add(plane);
                refreshItem(record);
                return;
            }), record.item);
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
                buildModel(record);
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
            case 'exhibit':
                buildExhibit(record);
                break;
            case 'orb':
                buildOrb(record);
                break;
            case 'canvas':
                buildCanvas(record);
                break;
            case 'paint':
                // Drawn when it is first seen (refreshItem()): a hidden clue costs nothing until a rule shows it.
                record.unpainted = true;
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

    /**
     * The line between a role-play pair's two places (the editor's): redrawn when either moves, gone with either.
     *
     * @param {string} pair The pair's name.
     */
    const drawPairLine = (pair) => {
        const old = pairlines.get(pair);
        if (old) {
            removeObject(old);
            pairlines.delete(pair);
        }
        const ends = [...roleplaces.values()].filter((r) => r.place.pair === pair && r.helper);
        if (ends.length !== 2) {
            return;
        }
        const points = ends.map((r) => r.helper.position.clone().setY(r.helper.position.y + 0.03));
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineDashedMaterial({color: COLOURS.roleplace, dashSize: 0.15, gapSize: 0.1}));
        line.computeLineDistances();
        line.raycast = () => null;
        line.name = `vrroom-roleplay-pair-${pair}`;
        root.add(line);
        pairlines.set(pair, line);
    };

    /**
     * One role-play place in the editor: a ring on the floor with an arrow the way the person faces.
     *
     * @param {Object} place {id, pair, side, position, yaw}
     */
    const buildRoleplace = (place) => {
        let helper = null;
        if (editor) {
            helper = new THREE.Group();
            const material = new THREE.MeshBasicMaterial({color: COLOURS.roleplace});
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), material);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.02;
            helper.add(ring);
            const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 12), material.clone());
            arrow.rotation.x = -Math.PI / 2;
            arrow.position.set(0, 0.08, -0.36);
            helper.add(arrow);
            const p = vec3(place.position, [0, 0, 0]);
            helper.position.set(p[0], p[1], p[2]);
            helper.rotation.y = (Number(place.yaw) || 0) * DEG;
            helper.userData.vrroomRoleplace = place.id;
            helper.name = `vrroom-roleplace-${place.id}`;
            root.add(helper);
        }
        // Its role's name over it, shown while it is chosen or the pointer is on it (the editor's view decides).
        let label = null;
        if (helper) {
            const name = String(place.name || '').trim() || `${place.pair} (${place.side})`;
            label = makeLabel(name);
            label.position.y = 0.75;
            label.visible = false;
            helper.add(label);
        }
        roleplaces.set(place.id, {place: place, helper: helper, label: label});
        if (editor) {
            drawPairLine(place.pair);
        }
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
        } else if (kind === 'roleplace') {
            const record = roleplaces.get(id);
            if (record) {
                if (record.helper) {
                    removeObject(record.helper);
                }
                roleplaces.delete(id);
                drawPairLine(record.place.pair);
            }
        } else if (kind === 'label') {
            const record = labels.get(id);
            if (record) {
                removeObject(record.sprite);
                labels.delete(id);
            }
        }
    };

    // One room label in the room; one with no text or no position draws nothing (roomLabelsOf()).
    const buildRoomLabel = (data) => {
        const label = roomLabelsOf({labels: [data]})[0];
        if (!label || labels.has(label.id)) {
            return;
        }
        const sprite = makeRoomLabel(label);
        root.add(sprite);
        labels.set(label.id, {label: label, sprite: sprite});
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
    // Seconds to the next decision of which labels cover which (declutter()).
    let clutterclock = 0;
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
        roleplaces: roleplaces,
        labels: labels,
        ready: null,

        /**
         * Animate hotspot markers and portals.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {number} t Seconds since the start.
         */
        update(dt, t) {
            const still = reducedMotion();
            const wave = Math.sin(t * Math.PI * 2 / BOB_PERIOD);
            // The next station pulses softly; while highlighted (the coached start) it pulses more and glows.
            const pulse = still ? 1 : 1 + 0.06 * wave;
            const strong = still ? 1.15 : 1.12 + 0.12 * Math.sin(t * Math.PI * 2 / 1.2);
            items.forEach((record) => {
                if (record.orb && !editor) {
                    // A group talk orb breathes slowly; steady under reduced motion.
                    const breath = still ? 1 : 1 + 0.05 * Math.sin(t * Math.PI * 2 / ORB_PERIOD + record.orb.phase);
                    record.orb.sphere.scale.setScalar(breath);
                    record.orb.glow.material.opacity = still ? 0.8 : 0.65 + 0.2 * Math.sin(t * Math.PI * 2 / ORB_PERIOD
                        + record.orb.phase);
                }
            });
            // eslint-disable-next-line complexity
            items.forEach((record) => {
                if (record.sphere) {
                    const isnext = record.state === 'next';
                    const lit = isnext && highlight;
                    let size = BADGE_SIZE;
                    if (lit) {
                        size *= strong;
                    } else if (isnext) {
                        size *= pulse;
                    }
                    if (hoverid === record.item.id) {
                        size *= 1.12;
                    }
                    if (typeof record.pop === 'number') {
                        record.pop += dt;
                        size *= 1 + 0.6 * Math.sin(Math.PI * Math.min(1, record.pop / POP_TIME));
                        if (record.pop >= POP_TIME) {
                            record.pop = null;
                        }
                    }
                    record.sphere.scale.set(size, size, 1);
                    if (!editor && !panoramic && record.bob) {
                        tuckMarker(record, dt);
                    }
                    if (record.bob && !editor) {
                        // A gentle bob: 2 cm in all, one every BOB_PERIOD seconds, none under reduced motion.
                        record.bob.position.y = still ? 0 : BOB_HEIGHT * Math.sin(t * Math.PI * 2 / BOB_PERIOD +
                            record.bobphase);
                    }
                    if (record.halo) {
                        // The halo: soft for the next station, strong while highlighted or under the pointer.
                        let glow = 0;
                        if (lit) {
                            // Not additive and not too strong: over a pale painting the glow must not wash it out.
                            glow = still ? 0.55 : 0.4 + 0.15 * Math.sin(t * Math.PI * 2 / 1.2);
                        } else if (isnext) {
                            glow = still ? 0.3 : 0.25 + 0.1 * wave;
                        }
                        if (hoverid === record.item.id && record.state !== 'locked') {
                            glow = Math.max(glow, 0.4);
                        }
                        const base = record.baseopacity === undefined ? 1 : record.baseopacity;
                        record.halo.material.opacity = glow * base * yieldOf(record, 'markeryield');
                        record.halo.visible = glow > 0 && record.group.visible;
                        const halosize = BADGE_SIZE * (lit ? 3.2 : 2.4) * (size / BADGE_SIZE);
                        record.halo.scale.set(halosize, halosize, 1);
                    }
                    if (record.burst) {
                        updateBurst(record, Math.min(0.1, Math.max(0, dt)));
                    }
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
         * The three.js object of an item or a prop, by id (a room's scale and light effects size and light it).
         *
         * @param {string} id The item's or prop's id.
         * @returns {Object|null}
         */
        objectOf(id) {
            const item = items.get(id);
            if (item) {
                return item.group;
            }
            const prop = props.get(id);
            return prop ? prop.mesh : null;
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
         * 'done' (a green disc with a tick) or 'locked' (a padlock, dimmed). A station that turns
         * done after the first showing pops and sends out a burst of sparks (not under reduced motion).
         *
         * @param {Function|null} fn fn(item) → state.
         * @returns {Object[]} The shown stations (items) that have just turned done.
         */
        setStates(fn) {
            const done = [];
            items.forEach((record) => {
                if (record.badgecanvas) {
                    const state = typeof fn === 'function' ? fn(record.item) : 'todo';
                    if (showState(record, BADGE_COLOURS[state] ? state : 'todo') && record.group.visible) {
                        done.push(record.item);
                    }
                }
            });
            statesshown = true;
            return done;
        },

        /**
         * Show how far a dwell on a station has come: an amber arc round its marker.
         *
         * @param {string} id The station's id.
         * @param {number|null} fraction 0–1, or null for none.
         */
        setProgress(id, fraction) {
            const record = items.get(id);
            if (!record || !record.badgecanvas) {
                return;
            }
            // Redrawn in steps of 1/40 only, so a dwell redraws its disc about forty times.
            const value = typeof fraction === 'number' && fraction > 0 ? Math.min(1, Math.ceil(fraction * 40) / 40) : null;
            if (value === record.progress) {
                return;
            }
            record.progress = value;
            redrawBadge(record);
        },

        /**
         * Make the next station's marker glow strongly (a bigger pulse and an amber halo), or stop.
         *
         * @param {boolean} on Whether it glows.
         */
        setHighlight(on) {
            highlight = !!on;
        },

        /**
         * The station marker under the pointer or the gaze (it grows a little and glows), or none.
         *
         * @param {string|null} id The station's id.
         */
        setHover(id) {
            hoverid = typeof id === 'string' ? id : null;
        },

        /**
         * Set the role-play spots (stations on them show a speech bubble) and redraw the markers.
         *
         * @param {Object[]|null} list [{a: {position}, b: {position}}], or null for the room's own.
         */
        setRoleplay(list) {
            roleplay = Array.isArray(list) ? list : null;
            items.forEach((record) => {
                if (record.badgecanvas) {
                    const kind = kindOf(record.item);
                    if (kind !== record.kindicon) {
                        record.kindicon = kind;
                        redrawBadge(record);
                        if (record.ring) {
                            record.ring.material.color.set(floorTint(kind, record.state));
                        }
                    }
                }
            });
        },

        /**
         * The shown stations whose zone is the given one (their records).
         *
         * @param {string} zoneid Zone id.
         * @returns {Object[]} records {item, group, sphere, …}
         */
        stationsInZone(zoneid) {
            const list = [];
            items.forEach((record) => {
                if (record.badgecanvas && record.item.zone === zoneid && record.group.visible) {
                    list.push(record);
                }
            });
            return list;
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
         * the farther one fades (a station's to LABEL_BEHIND, a room label such as Gate 7 out). A few labels per room,
         * so a plain pairwise check, decided every DECLUTTER_TIME; a covered label needs DECLUTTER_MARGIN of clear room
         * to come back, so none flickers at the edge. A station's label fades out whole beyond LABEL_FAR, when its
         * station is out of sight, and under the HUD's top row. With no camera (a headset), every room label is drawn
         * as built.
         *
         * @param {Object|null} camera THREE.PerspectiveCamera, or null in a headset.
         * @param {number} dt Seconds since the last frame.
         * @param {number} [viewheight] Height of the view (px): labels fade under the HUD's top row.
         */
        declutter(camera, dt, viewheight = 0) {
            if (editor) {
                return;
            }
            if (!camera) {
                // In a headset: every room label drawn as it is built, and no work per frame (the station labels keep
                // what they had).
                labels.forEach((record) => {
                    if (record.shown !== undefined) {
                        record.sprite.material.opacity = 1;
                        record.sprite.visible = true;
                        record.shown = undefined;
                        record.covered = false;
                    }
                });
                return;
            }
            const list = [];
            const projected = new THREE.Vector3();
            const scale = new THREE.Vector3();
            const campos = camera.getWorldPosition(new THREE.Vector3());
            const step = Number(dt) || 0;
            const e = camera.projectionMatrix.elements;
            // Which labels cover which is decided a few times a second; the fade between follows every frame.
            clutterclock -= step;
            const decide = clutterclock <= 0;
            if (decide) {
                clutterclock = DECLUTTER_TIME;
            }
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
                // A station's label keeps its size on screen (no size attenuation).
                const w = scale.x * e[0];
                const h = scale.y * e[5];
                list.push({record: record, distance: distance, x: projected.x, y: projected.y, w: w, h: h,
                    front: projected.z < 1, hidden: hidden || projected.y + h / 2 > hudtop});
            });
            // The room's own labels (Check-in, Gate 7): sized in the room, so measured on screen by their depth.
            const view = new THREE.Vector3();
            labels.forEach((record) => {
                const sprite = record.sprite;
                sprite.getWorldPosition(projected);
                const distance = projected.distanceTo(campos);
                const depth = -view.copy(projected).applyMatrix4(camera.matrixWorldInverse).z;
                projected.project(camera);
                sprite.getWorldScale(scale);
                list.push({room: record, distance: distance, x: projected.x, y: projected.y,
                    w: depth > 1e-3 ? scale.x * e[0] / depth : 0, h: depth > 1e-3 ? scale.y * e[5] / depth : 0,
                    front: depth > 1e-3 && projected.z < 1, hidden: false});
            });
            list.sort((a, b) => a.distance - b.distance);
            const kept = [];
            const rate = Math.min(1, step * 8);
            list.forEach((label) => {
                const record = label.record || label.room;
                if (decide || record.covered === undefined) {
                    // A label already covered needs some clear room to show again, so it does not flicker at the edge.
                    const margin = record.covered ? 1 + DECLUTTER_MARGIN : 1;
                    record.covered = !label.front || kept.some((k) => Math.abs(k.x - label.x) < margin * (k.w + label.w) / 2 &&
                        Math.abs(k.y - label.y) < margin * (k.h + label.h) / 2);
                }
                if (!record.covered && !label.hidden) {
                    kept.push(label);
                }
                if (label.room) {
                    // A room label behind a nearer one fades out whole.
                    const goal = record.covered ? 0 : 1;
                    const shown = record.shown === undefined ? 1 : record.shown;
                    record.shown = shown + (goal - shown) * rate;
                    if (Math.abs(record.shown - goal) < 0.01) {
                        record.shown = goal;
                    }
                    record.sprite.material.opacity = record.shown;
                    record.sprite.visible = record.shown > 0.02;
                    return;
                }
                let goal = record.covered ? LABEL_BEHIND : 1;
                if (label.hidden) {
                    goal = 0;
                }
                const shown = record.labelshown === undefined ? 1 : record.labelshown;
                record.labelshown = shown + (goal - shown) * rate;
                const base = record.baseopacity === undefined ? 1 : record.baseopacity;
                // The whole label fades (one opacity), and an invisible one is not drawn at all.
                record.label.material.opacity = base * record.labelshown * yieldOf(record, 'labelyield');
                record.label.visible = record.labelshown > 0.02;
            });
        },

        /**
         * Make way for people: a station label or marker fades to YIELD_OPACITY (over YIELD_TIME)
         * while someone's head is in front of it, within YIELD_ANGLE of it as seen from the camera and
         * nearer than it; every label fades the same way while dimlabels is set (a role card is open).
         * Call every frame, on a screen and in a headset, after declutter().
         *
         * @param {Object} camera THREE.Camera (its world position is the eye).
         * @param {Object[]} heads THREE.Vector3 world positions of the heads drawn now.
         * @param {number} dt Seconds since the last frame.
         * @param {boolean} [dimlabels] Whether every label fades (a role card is open).
         */
        makeWay(camera, heads, dt, dimlabels = false) {
            if (editor || !camera) {
                return;
            }
            const campos = camera.getWorldPosition(new THREE.Vector3());
            const faces = (Array.isArray(heads) ? heads : []).map((h) => {
                const direction = h.clone().sub(campos);
                const distance = direction.length();
                // A near face covers more of the view than YIELD_ANGLE: its own size counts too.
                const angle = Math.max(YIELD_ANGLE, Math.atan2(HEAD_RADIUS, Math.max(distance, 1e-3)));
                return distance > 1e-3 ? {direction: direction.divideScalar(distance), distance: distance,
                    cos: Math.cos(angle)} : null;
            }).filter((f) => f);
            const where = new THREE.Vector3();
            const covered = (object) => {
                if (!object || !faces.length) {
                    return false;
                }
                object.getWorldPosition(where).sub(campos);
                const distance = where.length();
                if (distance < 1e-3) {
                    return false;
                }
                where.divideScalar(distance);
                return faces.some((f) => f.distance < distance - 0.1 && f.direction.dot(where) >= f.cos);
            };
            // Over a face a label goes right away (to 0, not a ghost); a role card only dims them.
            const step = Math.min(1, Math.max(0, Number(dt) || 0) / YIELD_TIME);
            const toward = (value, goal) => {
                const now = value === undefined ? 1 : value;
                return goal < now ? Math.max(goal, now - step) : Math.min(goal, now + step);
            };
            items.forEach((record) => {
                if ((!record.label && !record.badgecanvas) || !record.group.visible) {
                    return;
                }
                // The marker and its label go together when a face is in front of either.
                const face = covered(record.badgecanvas ? record.sphere : null) || covered(record.label);
                const base = record.baseopacity === undefined ? 1 : record.baseopacity;
                if (record.badgecanvas && record.sphere) {
                    record.markeryield = toward(record.markeryield, face ? 0 : 1);
                    record.sphere.material.opacity = base * record.markeryield;
                }
                if (record.label) {
                    let goal = dimlabels ? YIELD_OPACITY : 1;
                    if (face) {
                        goal = 0;
                    }
                    record.labelyield = toward(record.labelyield, goal);
                    const shown = record.labelshown === undefined ? 1 : record.labelshown;
                    record.label.material.opacity = base * shown * record.labelyield;
                }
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
         * @returns {Object|null} {kind: 'interactable'|'prop'|'zone'|'spawn'|'roleplace', id}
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
                if (data.vrroomRoleplace !== undefined) {
                    return {kind: 'roleplace', id: data.vrroomRoleplace};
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
         * @param {string} kind interactable, prop, zone, spawn, roleplace or label.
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
            } else if (kind === 'roleplace') {
                buildRoleplace(data);
            } else if (kind === 'label') {
                buildRoomLabel(data);
            }
            return Promise.resolve();
        },

        /**
         * Remove one object.
         *
         * @param {string} kind interactable, prop, zone, spawn, roleplace or label.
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

        /** The visitor comes into a room built ahead (options.ahead): what plays by itself begins now. */
        enter() {
            items.forEach((record) => {
                if (options.ahead && record.media && record.item.autoplay) {
                    Promise.resolve(record.media.play()).catch(() => null);
                }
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
            roleplaces.clear();
            pairlines.clear();
            labels.clear();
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
        // The role-play places are the editor's to show; the viewer draws the room's rings (rolecard.js).
        (editor && Array.isArray(doc.roleplaces) ? doc.roleplaces : []).forEach((place) => {
            if (place && typeof place.id === 'string' && typeof place.pair === 'string') {
                buildRoleplace(place);
            }
        });
        (Array.isArray(doc.interactables) ? doc.interactables : []).forEach((item) => {
            if (item && typeof item.id === 'string') {
                buildInteractable(item);
            }
        });
        // The room's labels (DESIGN-room-labels §3), in the viewer and the editor alike; none without the key.
        roomLabelsOf(doc).forEach(buildRoomLabel);
        handle.ready = allSettledToUndefined(loads);
        return handle;
    });
};
