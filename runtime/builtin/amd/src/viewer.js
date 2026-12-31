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
 * The 3D room: renderer, rooms built by the scene builder, clicks, zones, portals between rooms,
 * media, hidden objects, graph effects, and immersive VR, AR and mixed reality.
 *
 * The click-to-raycast-to-hotspot-panel flow follows mod_gear's viewer.
 *
 * A 360° photo room (environment type panorama) is seen from its centre: no walking and no
 * teleport, drag or touch to look (or move the phone), keys turn and tilt, the wheel or a pinch
 * zooms (field of view 30° to 90°, reset in each room), up to ±85° up and down. The photo sphere
 * follows the head in VR, snap turn stays, AR and mixed reality are not offered there, and the
 * others of a live room stand on a ring around the centre.
 *
 * @module     vrroomruntime_builtin/viewer
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import {GLTFLoader} from 'vrroomruntime_builtin/three-lazy';
import {register as registerMozLightmap} from 'vrroomruntime_builtin/mozlightmap';
import {register as mendingNormals} from 'vrroomruntime_builtin/normals';
import ModalEvents from 'core/modal_events';
import ModalSaveCancel from 'core/modal_save_cancel';
import Log from 'core/log';
import Pending from 'core/pending';
import {getString, getStrings} from 'core/str';
import {setUserPreference} from 'core_user/repository';
import {buildScene, DEG, orbColourOf} from 'vrroomruntime_builtin/scenebuilder';
import {VIEW_FAR_LEAST, isPhone, viewDistance} from 'vrroomruntime_builtin/environment';
import {attach, createPeerLead, movementAllowed} from 'vrroomruntime_builtin/controls';
import {standsOf} from 'vrroomruntime_builtin/exhibitstand';
import {createGuide, placeOf as placeOfObjective, stationView, viewNear} from 'vrroomruntime_builtin/guide3d';
import {restartRoom, startSpot} from 'vrroomruntime_builtin/previewstate';
import {createPanels, nextObjective, createInventory} from 'vrroomruntime_builtin/panels';
import {detect, createXr, createWristPanel, eyeNumbers, holdEyes} from 'vrroomruntime_builtin/xr';
import {createXrInput, sceneryOf} from 'vrroomruntime_builtin/xrinput';
import {createXrPanels, openWhenReady} from 'vrroomruntime_builtin/xrpanel';
import {createXrTalk} from 'vrroomruntime_builtin/xrtalk';
import {createXrBag, openInRoom} from 'vrroomruntime_builtin/xrbag';
import {createWristHolder} from 'vrroomruntime_builtin/xrwrist';
import {createHeadCarry} from 'vrroomruntime_builtin/xrcarry';
import {createExhibitBoard} from 'vrroomruntime_builtin/exhibitboard';
import {WORDS as MENUWORDS, createXrMenu} from 'vrroomruntime_builtin/xrmenu';
import {createNotes} from 'vrroomruntime_builtin/notes';
import {createTalkQuestions} from 'vrroomruntime_builtin/talkquestion';
import {briefOf as liveFallbackBrief} from 'vrroomruntime_builtin/live/fallback';
import {createStagebar, isStageFullscreen} from 'vrroomruntime_builtin/stagebar';
import {createKeyCapture} from 'vrroomruntime_builtin/keycapture';
import {createKeyTarget, createStaying, edgeOf, edgePoint, metWithin, nearestOf, usesOf} from 'vrroomruntime_builtin/keytarget';
import {goesBefore} from 'vrroomruntime_builtin/clickorder';
import {createCoach} from 'vrroomruntime_builtin/coach';
import {createRolePlay, spotsOf} from 'vrroomruntime_builtin/rolecard';
import {createRoleChoice} from 'vrroomruntime_builtin/rolechoice';
import {peerRoleChanged, roleCostumes} from 'vrroomruntime_builtin/session';
import {createSlides} from 'vrroomruntime_builtin/slides';
import {applySlotPictures} from 'vrroomruntime_builtin/slotpictures';
import {createSeats, takenSeats, occupantOf} from 'vrroomruntime_builtin/seats';
import {MAX_ACTORS} from 'vrroomruntime_builtin/live/codec';
import {createHands} from 'vrroomruntime_builtin/raisehand';
import {createDance} from 'vrroomruntime_builtin/dance';
import {createPoke} from 'vrroomruntime_builtin/poke';
import {createScreens} from 'vrroomruntime_builtin/screens';
import {createTextScreens, screenMaterial, screensOf} from 'vrroomruntime_builtin/textscreens';
import {createFadeVeil} from 'vrroomruntime_builtin/fadeveil';
import {createComfortRim} from 'vrroomruntime_builtin/comfortrim';
import {HOME, isHere, isWith} from 'vrroomruntime_builtin/companion';
import {createExhibits, insideSceneId, insideEventId} from 'vrroomruntime_builtin/exhibit';
import {createInside} from 'vrroomruntime_builtin/exhibitinside';
import {middleOf} from 'vrroomruntime_builtin/exhibitsheet';
import {isShown} from 'vrroomruntime_builtin/exhibittools';
import {createLeadFollow} from 'vrroomruntime_builtin/lead';
import {waysOf} from 'vrroomruntime_builtin/onfoot';
import {leastSize, nearSmall} from 'vrroomruntime_builtin/leastsize';
import {createRail, createShowing, createStand, createTourRide} from 'vrroomruntime_builtin/tourride';
import {createActionBar} from 'vrroomruntime_builtin/actionbar';
import {createGestures} from 'vrroomruntime_builtin/gestures';
import {createHandwork, createNight, fetchNight} from 'vrroomruntime_builtin/handwork';
import {createHeldThings} from 'vrroomruntime_builtin/heldthings';
import {createShadowRoom} from 'vrroomruntime_builtin/shadowroom';
import {createLying, hiddenWith} from 'vrroomruntime_builtin/lieswith';
import {createTourBar} from 'vrroomruntime_builtin/tourbar';
import {createWorked} from 'vrroomruntime_builtin/worked';
import {inSight as isWorthDrawing} from 'vrroomruntime_builtin/rounds';
import {createCharacters, attentionOf, placeSent, TALK_HINT} from 'vrroomruntime_builtin/characters';
import {loadBrain} from 'vrroomruntime_builtin/freetalk';
import {createSpeakReady} from 'vrroomruntime_builtin/speakready';
import {createHouseRules, rulesOf, tapeLine} from 'vrroomruntime_builtin/houserules';
import {createCutScene, registerScene} from 'vrroomruntime_builtin/cutscene';
import {createCreatures} from 'vrroomruntime_builtin/creatures';
import {createPhysics, everyGrip} from 'vrroomruntime_builtin/physics';
import {createCarry} from 'vrroomruntime_builtin/carry';
import {createRide} from 'vrroomruntime_builtin/ride';
import {createLineRides} from 'vrroomruntime_builtin/lineride';
import {createDeliveries} from 'vrroomruntime_builtin/deliveries';
import {keepClear} from 'vrroomruntime_builtin/hudlayout';
import {createWorkview} from 'vrroomruntime_builtin/workview';
import {releaseRenderer, startRenderer} from 'vrroomruntime_builtin/glcontext';
import {createWorldSync, KEEPALIVE_MS} from 'vrroomruntime_builtin/live/worldsync';
import {stairTarget} from 'vrroomruntime_builtin/stairs';
import {createSelfView} from 'vrroomruntime_builtin/selfview';
import {createPointer} from 'vrroomruntime_builtin/pointer';
import {createStations} from 'vrroomruntime_builtin/stations';
import {airPlace, roomFlight} from 'vrroomruntime_builtin/flight';
import {createNearLimit} from 'vrroomruntime_builtin/nearlimit';
import {layoutKey, spreadOffset} from 'vrroomruntime_builtin/spawn';
import {createUnderfoot} from 'vrroomruntime_builtin/underfoot';
import {region, plainText, announce, clearMessage, startScene, showStageNotice, closeStageNotice, zoneContains, isDecal}
    from 'vrroomruntime_builtin/util';
import {showLoading, previewUrlOf} from 'vrroomruntime_builtin/loading';
import {createSlowMeter} from 'vrroomruntime_builtin/live/driver';
import {configureRenderer, createRenderPipeline} from 'vrroomruntime_builtin/render';
import {createDirector, startAtView, reducedMotion} from 'vrroomruntime_builtin/arrival';
import {guidanceOf} from 'vrroomruntime_builtin/places';
import {askToLeave, createOpenBetween, createPortalWalk, isOneWay, tasksLeftIn} from 'vrroomruntime_builtin/portals';
import {createPersonView} from 'vrroomruntime_builtin/personview';
import {createMoving} from 'vrroomruntime_builtin/moving';
import {mayFollowTo} from 'vrroomruntime_builtin/follow';
import {withStaying} from 'vrroomruntime_builtin/toolrules';
import {createTurning} from 'vrroomruntime_builtin/turning';
import {createApproach} from 'vrroomruntime_builtin/approach';
import {createUnseen} from 'vrroomruntime_builtin/unseen';
import {AGAIN, ENOUGH, askFinished, certainEnd, createCalm, createDoors, createNextRoom, drawnWith, peopleIn}
    from 'vrroomruntime_builtin/nextroom';
import {createNotices, readingMs} from 'vrroomruntime_builtin/notices';
import {createMeterHud, createMeterLooks, meterBar, shownMeters} from 'vrroomruntime_builtin/meterview';
import {spelledOut} from 'vrroomruntime_builtin/shuffles';
import {createDaylight, weatherOf} from 'vrroomruntime_builtin/daylight';
import {createWeather} from 'vrroomruntime_builtin/weather';
import {createStorm, createThunder} from 'vrroomruntime_builtin/storm';
import {createStrikeRoom} from 'vrroomruntime_builtin/strikeroom';
import {createSharedRoom} from 'vrroomruntime_builtin/sharedroom';
import {needsOf, pickUp, helpersNear, helpersOn, heavyHold, stillHelping, helpDistance, gripsOf, assignGrips, helperSpot,
    standableSpot, helperMove, afterLostTake, HOLD_HANDS, holdPose, handsAhead, FRONT_MOST}
    from 'vrroomruntime_builtin/heavy';
import {prime as primeSound, audioOutput, setMuted, isMuted, onMuted, followMedia, bindSoundButton, playChime, playDoor,
    playAnnouncement}
    from 'vrroomruntime_builtin/sound';
import {createVoices} from 'vrroomruntime_builtin/voices';
import {thingBetween} from 'vrroomruntime_builtin/inway';
import {createAnnouncer, spotOf, chimeFrom, itemChangeTexts} from 'vrroomruntime_builtin/announcer';

/** Distance within which Enter activates the object in the middle of the screen (m). */
const REACH = 6;

/** Eye height of the desktop camera (m). */
const EYE = 1.6;

/** How often it is asked which room comes next (s). */
const AHEAD_INTERVAL = 0.5;

/** Height of a visitor's chest above their feet (m): what goes through a portal (portals.js). */
const CHEST = 1;

/** A peer whose head is this near (m, level) a seat someone sits on is the one sitting there. */
const SEATED_NEAR = 0.4;

/** How far (m) a walker keeps from the seat of someone sitting on it (a standing person: controls PERSON_APART). */
const SEATED_SPACE = 0.35;

/** How long the "locked" message stays (ms). */
const MESSAGE_TIME = 4000;

/** The most of the picture's height two notices may take: beyond that the older one is a single line. */
const NOTICES_SHARE = 0.35;

/** The carrying notices shown as well as said (carry.js say()): what a sighted visitor would otherwise not know. */
const SHOWN_CARRY = ['carryheld', 'carrysomeonehas', 'carrynothing', 'carryempty', 'carryspilt', 'carryheavy', 'carryhelping',
    'carryhelpoff', 'carryputheavy', 'carrywaiting', 'carryfarend', 'carrymovedwith',
    'carrymovedwithsomeone', 'rideheld', 'ridenoroom'];

/** @var {number} A mesh of the room with more corners than this (4,000 triangles) is a large piece: walls, not a door. */
const LARGE_PIECE = 12000;
/** How often the wrist panel is refreshed (s). */
const WRIST_INTERVAL = 0.5;

/** How far before a visitor in a headset their own avatar dances (m): as far as there is room. */
const MIRROR = [2.2, 1.6, 1.1];

/** How long a headset says how one moves now (s). */
const PACE_SAID = 2.5;

/** @var {number} How often (ms) the room's text screens are looked at again (the room clock and the scene's conditions). */
const ROOM_CLOCK_MS = 250;

/** Vertical field of view on a landscape screen (degrees). */
const FOV = 70;

/** Narrowest horizontal field of view: a portrait phone widens its view to keep this (degrees). */
const MIN_HFOV = 72;

/** Widest vertical field of view a portrait screen gets (degrees). */
const MAX_FOV = 110;

/** Zoom range of a 360° photo room: narrowest and widest vertical field of view (degrees). */
const PANORAMA_FOV = [30, 90];

/** How far the pointer reaches from the eyes (m): the table and the room near by. */
const POINT_REACH = 6;

/** Narrowest vertical field of view seated in a room, to see small things on the table (rods), in degrees. */
const SEATED_ZOOM_FOV = 35;

/** How far up and down the view tilts in a 360° photo room, and elsewhere (degrees). */
const PANORAMA_PITCH = 85;
const ROOM_PITCH = 80;

/** How far a click or a controller ray selects in a 360° photo room (m): past the furthest item. */
const PANORAMA_REACH = 45;

/** How far a controller ray selects elsewhere (m), as xrinput's default. */
const XR_REACH = 30;

/** Seconds of each half of the fade around a jump (a link pad, or a click on another level). */
const FADE_TIME = 0.15;
/** Seconds to black, and back, around a house rule's reset. */
const RESET_FADE = 0.5;

/** @var {number} Seconds the view takes to turn to the enforcer who warned, after a step back (house rules). */
const TURN_TIME = 0.4;

/** Radius of a link pad's ring (m); standing this close to its centre counts as standing on it. */
const PAD_RADIUS = 0.45;

/** How long the flying tip stays (ms). */
const FLY_HINT_TIME = 8000;

/** Id of the escape room's story board, shown as the intro card instead. */
const STORY_ID = 't-story';

/** Gap between the next-station arrow and the edge of the stage (px). */
const ARROW_MARGIN = 34;

/** Radius of the post a station marker is for the walker (m): walking stops RADIUS (0.3 m) beyond it. */
const POST_RADIUS = 0.5;

/**
 * A click on a station this close to its marker (m) opens it at once (as does one from a viewing distance
 * of its content); farther away the walker walks to its viewing spot first (controls.walkToView).
 */
const APPROACH_NEAR = 1.6;

/** How long the way out of an escape room takes: the door opening and the light coming up (s). */
const CELEBRATE_TIME = 1.1;

/**
 * Sessions whose escape room intro card was closed with "Start" in this page.
 *
 * @type {WeakSet<Object>}
 */
const introdone = new WeakSet();

/**
 * Where each session's walker last stood in the 3D room, so switching to the list view and back
 * keeps the place (in a live room the start point may be taken by someone else meanwhile).
 *
 * @type {WeakMap<Object, Object>} session → {scene, position, yaw, key}
 */
const lastplaces = new WeakMap();

/**
 * Who has said their line in passing (characters.js): once a visit, also when the room starts again after the list view.
 *
 * @type {WeakMap<Object, Set<string>>} session → '<room> <person>'
 */
const passedby = new WeakMap();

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
 * Seconds as m:ss.
 *
 * @param {number} seconds Whole seconds.
 * @returns {string}
 */
const clockText = (seconds) => {
    const s = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(s / 60);
    const rest = s % 60;
    return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
};

/**
 * Say in the room that a file failed to load. The room's own model failing gets a clear notice in
 * the stage (a plain room is shown instead), with the reason for teachers; another model, a
 * picture or a 360° photo gets the short message.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {Object} strings The viewer's strings.
 * @param {*} error The error.
 * @param {Object|null} item What failed (the environment, or an item).
 * @param {boolean} explain Add the reason (teachers).
 */
const reportLoadError = (root, strings, error, item, explain) => {
    const environment = item && item.kind === 'environment';
    if (environment && item.type === 'panorama') {
        showStageNotice(root, strings.panoramafailed, {key: 'panoramafailed', level: 'warning', closelabel: strings.closelabel});
        return;
    }
    if (!environment) {
        showStageNotice(root, strings.modelfailed, {key: 'modelfailed', level: 'warning', closelabel: strings.closelabel});
        return;
    }
    const lines = [strings.roomfailed];
    const reason = error && error.message ? String(error.message) : String(error || '');
    if (explain && reason) {
        lines.push(strings.roomfailedreason.replace('{reason}', reason));
    }
    showStageNotice(root, lines, {key: 'roomfailed', level: 'warning', closelabel: strings.closelabel});
};

/**
 * An escape room's story as a card over the room with "Start", on entry (not when coming back to a
 * saved place, and once per page). The story is not built as a board in the room.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {Object} session The session.
 * @param {Object} doc The current scene.
 * @param {Object} config The launch config.
 * @param {boolean} resumed The walker came back to a saved place.
 * @param {HTMLElement} canvas The canvas (the focus goes back to it).
 * @param {AbortSignal} signal Ends the card's listener when the room stops (the card is the page's).
 */
const showIntro = (root, session, doc, config, resumed, canvas, signal) => {
    const card = region(root, 'vrroom-intro');
    const items = doc && Array.isArray(doc.interactables) ? doc.interactables : [];
    const story = items.find((i) => i && i.id === STORY_ID && i.kind === 'text');
    if (!card || !story || resumed || introdone.has(session)) {
        return;
    }
    const title = region(root, 'vrroom-intro-title');
    const text = region(root, 'vrroom-intro-text');
    if (title) {
        title.textContent = plainText(story.name || doc.name || '');
    }
    if (text) {
        text.textContent = plainText(story.text || '');
    }
    const start = card.querySelector('[data-action="vrroom-intro-start"]');
    const close = (e) => {
        if (e) {
            e.preventDefault();
        }
        introdone.add(session);
        card.classList.add('d-none');
        canvas.focus({preventScroll: true});
    };
    if (start) {
        start.addEventListener('click', close, {once: true});
    }
    card.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !card.classList.contains('d-none')) {
            close(e);
        }
    }, {signal});
    card.classList.remove('d-none');
    if (start) {
        start.focus({preventScroll: true});
    }
};

/**
 * Teachers: say in the room when its pack room is not installed on this site (a plain room is shown).
 *
 * @param {HTMLElement} root The viewer root.
 * @param {Object} doc The current scene.
 * @param {Object} strings The viewer's strings.
 */
const showMissingRoom = (root, doc, strings) => {
    const env = doc && doc.environment;
    if (!env || env.type !== 'pack' || !env.missing) {
        return;
    }
    const name = `${env.pack || ''}/${env.room || ''}`;
    // This says more than "could not be loaded".
    closeStageNotice(root, 'roomfailed');
    showStageNotice(root, strings.roommissing.replace('{room}', name), {key: 'roommissing', level: 'warning',
        closelabel: strings.closelabel});
};

/**
 * Set up the renderer and the first room once the strings are loaded, then run the room.
 *
 * @param {Object} base {root, session, config, live, stage, canvas, scenes} from start().
 * @param {string[]} values The strings start() loaded, in its order.
 * @returns {Promise<Object>} {stop()}
 */
const prepareRoom = (base, values) => {
    const {root, session, config, live, stage, canvas, scenes} = base;
    const [loading, modelfailed, locked, entervr, enterar, entermr, exitxr, xrinsecure, xrfailed, xrplace, xrcannotopen,
        panoramafailed, closelabel, roomfailed, roomfailedreason, roommissing] = values;
    const strings = {loading, modelfailed, locked, entervr, enterar, entermr, exitxr, xrinsecure, xrfailed, xrplace, xrcannotopen,
        panoramafailed, closelabel, roomfailed, roomfailedreason, roommissing};
    // Teachers (preview, or the prototype's test aids) see why a room's model failed.
    const explain = !!config.preview;
    if (!startScene(config)) {
        throw new Error('No scene in the launch config');
    }
    stage.classList.remove('d-none');
    // The loading bar over the stage, fed by the model downloads, with the room's picture behind it.
    const loadbar = showLoading(root, loading, previewUrlOf(startScene(config)));
    base.shown();

    // The canvas keeps one renderer for all the room's starts, sized for this one (glcontext.js).
    const renderer = startRenderer(THREE, canvas, window.devicePixelRatio);
    renderer.xr.enabled = true;
    // Neutral tone mapping, exposure 1, sRGB output (render.js).
    configureRenderer(THREE, renderer);
    const scene3 = new THREE.Scene();
    // The far plane follows each room's size (applyRoomKind()).
    const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, VIEW_FAR_LEAST);
    const rig = new THREE.Group();
    rig.name = 'vrroom-rig';
    rig.add(camera);
    scene3.add(rig);
    // Hubs rooms keep their baked lighting (MOZ_lightmap).
    const loader = loadbar.wrap(mendingNormals(registerMozLightmap(new GLTFLoader())));
    const textureloader = new THREE.TextureLoader();
    let stopped = false;

    const roomOptions = () => ({
        loader: loader,
        textureloader: textureloader,
        // A GPU that cannot hold an 8192 px texture gets the phone copy of a 360° photo.
        maxTextureSize: renderer.capabilities ? renderer.capabilities.maxTextureSize : undefined,
        hidden: session.getState().hidden,
        onLoadError: (error, item) => {
            Log.debug(error);
            if (!stopped) {
                reportLoadError(root, strings, error, item, explain);
            }
        },
        omit: [STORY_ID],
        roomName: (sceneid) => {
            const target = scenes.find((s) => s.id === sceneid);
            return target ? target.name : null;
        },
    });

    let doc = null;
    let resumestate = null;
    // The place left when the 3D room last closed in this page, else the saved resume position.
    const remembered = lastplaces.get(session) || null;
    const resumeload = remembered ? Promise.resolve(remembered) : session.loadResume();
    const landing = landingPlace(scenes, session.takeLanding());
    return (landing ? Promise.resolve(landing) : resumeload).then((resume) => {
        const resumed = resume ? scenes.find((s) => s.id === resume.scene) : null;
        // A position saved before the room's surroundings or start point changed is not used again.
        const usable = resumed && resume.key === layoutKey(resumed);
        doc = usable ? resumed : startScene(config);
        resumestate = usable ? resume : null;
        return Promise.all([buildScene(THREE, doc, roomOptions()), fetchNight(scenes, config.graph)]);
    }).then(([handle, nightparts]) => run({
        nightparts: nightparts,
        root, session, config, scenes, stage, canvas, renderer, scene3, camera, rig, strings, roomOptions,
        doc, handle, resume: resumestate, live: live, toheadset: base.toheadset, loadbar: loadbar, setStopped: () => {
            stopped = true;
        },
    })).catch((error) => {
        stopped = true;
        // The list view takes over, and the room may be started again with this renderer (glcontext.js).
        releaseRenderer(renderer);
        loadbar.done();
        throw error;
    });
};

/**
 * Where a start_again put the visitor while no 3D room was there to do it: at its start point, as a saved place.
 *
 * @param {Object[]} scenes The rooms.
 * @param {string|null} spawnid The start point (session.takeLanding()).
 * @returns {Object|null} {scene, position, yaw, key}
 */
const landingPlace = (scenes, spawnid) => {
    const spawns = (scene) => (Array.isArray(scene.spawn) ? scene.spawn : []);
    const scene = spawnid ? scenes.find((s) => spawns(s).some((one) => one.id === spawnid)) : null;
    if (!scene) {
        return null;
    }
    const spawn = spawns(scene).find((one) => one.id === spawnid);
    return {scene: scene.id, position: vec3(spawn.position, [0, 0, 0]), yaw: Number(spawn.yaw) || 0, key: layoutKey(scene)};
};

/**
 * Start the 3D view.
 *
 * @param {HTMLElement} root The VR room root element (holding the shell).
 * @param {Object} session The session.
 * @param {Object} config Launch config.
 * @param {Object} [options] {live: LiveController|null} — the live room, when there is one; toHeadset() → whether the visitor is
 *     on the way into a headset (chosen on the page); onShown() (the picture is on the page, the room still loads).
 * @returns {Promise<Object>} {stop()}
 */
export const start = (root, session, config, options = {}) => {
    const live = options && options.live ? options.live : null;
    const toheadset = options && typeof options.toHeadset === 'function' ? options.toHeadset : () => false;
    const shown = options && typeof options.onShown === 'function' ? options.onShown : () => undefined;
    const pending = new Pending('vrroomruntime_builtin/viewer:start');
    const stage = region(root, 'vrroom-stage');
    const canvas = region(root, 'vrroom-canvas');
    // (A tool that stays in the hand goes along into every other room.)
    const scenes = withStaying(Array.isArray(config.scenes) ? config.scenes : []);

    return getStrings([
        {key: 'loading', component: 'vrroomruntime_builtin'},
        {key: 'modelloadfailed', component: 'vrroomruntime_builtin'},
        {key: 'stationlocked', component: 'vrroomruntime_builtin'},
        {key: 'entervr', component: 'vrroomruntime_builtin'},
        {key: 'enterar', component: 'vrroomruntime_builtin'},
        {key: 'entermr', component: 'vrroomruntime_builtin'},
        {key: 'exitxr', component: 'vrroomruntime_builtin'},
        {key: 'xrinsecure', component: 'vrroomruntime_builtin'},
        {key: 'xrfailed', component: 'vrroomruntime_builtin'},
        {key: 'xrplace', component: 'vrroomruntime_builtin'},
        {key: 'xrcannotopen', component: 'vrroomruntime_builtin'},
        {key: 'panoramaloadfailed', component: 'vrroomruntime_builtin'},
        {key: 'closebuttontitle', component: 'core'},
        {key: 'roommodelfailed', component: 'vrroomruntime_builtin'},
        {key: 'roommodelfailedreason', component: 'vrroomruntime_builtin', param: '{reason}'},
        {key: 'roompackmissing', component: 'vrroomruntime_builtin', param: '{room}'},
    ]).then((values) => prepareRoom({root, session, config, live, toheadset, shown, stage, canvas, scenes},
        values)).then((handle) => {
        pending.resolve();
        return handle;
    }, (error) => {
        stage.classList.add('d-none');
        pending.resolve();
        throw error;
    });
};

/**
 * The visitor's own avatar look from the launch config (for "See yourself"), or null.
 *
 * @param {Object} p Everything prepared by start().
 * @returns {Object|null} {appearance, picture, assets}
 */
const selfLookOf = (p) => (p.config && p.config.selflook) || null;

/**
 * Follow the slides others show in a live room: a page is taken when the server says the sender may present
 * (mod/vrroom:present), or, when the activity lets anyone at the lectern present, when the sender's last pose
 * stood at that screen's lectern.
 *
 * @param {Object|null} live The live controller (null: not live).
 * @param {Object} screens The screens (screens.js).
 * @param {Object} config The launch config (presenters).
 * @returns {Function[]} Call each to stop following.
 */
const followSlides = (live, screens, config) => {
    if (!live || typeof live.on !== 'function') {
        return [];
    }
    const heads = new Map();
    return [
        live.on('pose', ({peerid, pose}) => {
            if (pose && Array.isArray(pose.h)) {
                heads.set(peerid, pose.h);
            }
        }),
        live.on('peerleft', ({peerid}) => heads.delete(peerid)),
        live.on('peerstate', ({peerid, state}) => {
            const sl = state && state.sl;
            if (!sl) {
                return;
            }
            const head = heads.get(peerid);
            const feet = head ? [head[0], head[1] - EYE, head[2]] : null;
            const allowed = (typeof live.canPresent === 'function' && live.canPresent(peerid))
                || (Number(config.presenters) === 1 && !!feet && screens.atLectern(sl.s, feet));
            if (allowed && screens.page(sl.s, sl.p, true) && typeof live.noteSlide === 'function') {
                // The own state now carries this page, not an older one of one's own.
                live.noteSlide(sl.s, sl.p);
            }
        }),
    ];
};

/**
 * Stages in a live room (live/stage): the chip while one stands on a stage, and a spoken notice when one steps on
 * or off it, or another person does.
 *
 * @param {Object|null} live The live controller.
 * @param {HTMLElement} root The viewer's root.
 * @returns {Function[]} unsubscribers
 */
const followStages = (live, root) => {
    const voice = live && typeof live.getVoice === 'function' ? live.getVoice() : null;
    if (!voice || typeof voice.setStages !== 'function') {
        return [];
    }
    const chip = root.querySelector('[data-region="vrroom-stagechip"]');
    const nameOf = (peerid) => {
        const peer = (live.getPeers() || []).find((x) => x.peerid === peerid);
        return peer && peer.name ? peer.name : '';
    };
    const say = (key, a) => getString(key, 'vrroomruntime_builtin', a).then((text) => announce(root, text))
        .catch((e) => Log.debug(e));
    return [
        voice.on('stage', ({stage}) => {
            if (chip) {
                chip.classList.toggle('d-none', stage === null);
            }
            say(stage === null ? 'stageoff' : 'stageon');
        }),
        voice.on('peerstage', ({peerid, stage, was}) => {
            const name = nameOf(peerid);
            // Being given the floor, or losing it, is announced by raisehand.js, not as a stage.
            if (stage === 'floor' || was === 'floor') {
                return;
            }
            if (name && (stage !== null || was !== null)) {
                say(stage === null ? 'stagepeeroff' : 'stagepeeron', name);
            }
        }),
    ];
};

/**
 * The hint by the pointer over a staircase ("Go upstairs" with an arrow), and the cursor.
 *
 * @param {HTMLElement} stage The stage.
 * @param {HTMLElement} canvas The canvas.
 * @returns {Function} (dir or null, clientX, clientY) → shows or hides it
 */
const stairHint = (stage, canvas) => {
    const hint = stage.querySelector('[data-region="vrroom-stairhint"]');
    const words = {};
    getStrings([{key: 'stairsgoup', component: 'vrroomruntime_builtin'},
        {key: 'stairsgodown', component: 'vrroomruntime_builtin'}])
        .then(([up, down]) => Object.assign(words, {up: up, down: down})).catch((e) => Log.debug(e));
    const cursors = {up: 'n-resize', down: 's-resize'};
    return (dir, x, y) => {
        canvas.style.cursor = cursors[dir] || '';
        if (!hint) {
            return;
        }
        hint.classList.toggle('d-none', !dir);
        if (dir) {
            const box = stage.getBoundingClientRect();
            hint.textContent = (dir === 'up' ? '↑ ' : '↓ ') + (words[dir] || '');
            hint.style.left = (x - box.left + 16) + 'px';
            hint.style.top = (y - box.top + 16) + 'px';
        }
    };
};

/** @var {number} How long Enter must mean the same thing before it is said aloud (ms): not each thing one walks past. */
const KEY_SAID = 400;

/** @var {number} How long what Enter would take is not asked again while nobody moves (ms). */
const KEY_AGAIN = 500;

/** @var {number} How often (ms) it is looked which thing's handle one is at. */
const ACTIONS_EVERY = 200;

/** @var {number} What the note "Keyboard in the room" takes at the bottom of the picture (px): names stay above it. */
const KEY_NOTE = 48;

/**
 * The name of what Enter would take: written by it, or at the edge of the picture towards it, and said aloud.
 *
 * @param {HTMLElement} stage The stage.
 * @param {HTMLElement} canvas The canvas.
 * @param {Object} camera The camera.
 * @param {Function} say (text) Says it to a screen reader.
 * @returns {Object} {show(target, name), isOn() → whether one is marked}
 */
const createKeyHint = (stage, canvas, camera, say) => {
    const hint = stage.querySelector('[data-region="vrroom-keyhint"]');
    let marked = {id: null, since: 0, said: true};
    return {
        isOn: () => marked.id !== null,
        show(target, name) {
            const id = target ? String(target.person || target.item.id) : null;
            if (id !== marked.id) {
                marked = {id: id, since: performance.now(), said: false};
            } else if (id !== null && !marked.said && performance.now() - marked.since > KEY_SAID) {
                marked.said = true;
                say(name);
            }
            // What the middle of the view holds one sees; a person has their name over their head.
            const written = !!hint && !!target && !target.middle && !!target.box && name !== '';
            if (hint) {
                hint.classList.toggle('d-none', !written);
            }
            if (!written) {
                return;
            }
            hint.textContent = name;
            const {x, y} = edgePoint(target.box.getCenter(new THREE.Vector3()), camera);
            hint.dataset.edge = edgeOf({x, y});
            const [box, view] = [stage.getBoundingClientRect(), canvas.getBoundingClientRect()];
            const half = {x: hint.offsetWidth / 2 + 8, y: hint.offsetHeight / 2 + 8};
            const inside = (at, from, length, margin) => Math.max(from + margin, Math.min(from + length - margin, at));
            const from = {x: view.left - box.left, y: view.top - box.top};
            hint.style.left = inside(from.x + (x + 1) / 2 * view.width, from.x, view.width, half.x) + 'px';
            hint.style.top = inside(from.y + (1 - y) / 2 * view.height, from.y, view.height - KEY_NOTE, half.y) + 'px';
        },
    };
};

/**
 * The shared creatures and characters in a live room: what the driver sends with its poses, from the driver only (any
 * other sender is ignored).
 *
 * @param {Object|null} live The live controller.
 * @param {Object} creatures creatures.js.
 * @param {Function} sceneid () → the room shown.
 * @returns {Function[]} unsubscribers
 */
const followActors = (live, creatures, sceneid) => (live && typeof live.on === 'function' ? [live.on('pose', ({peerid, pose}) => {
    if (pose && pose.sc === sceneid() && peerid === live.actorDriver(sceneid())) {
        // A pose of the driver's with none says so too: a character it no longer sends is back at its post.
        creatures.applyRemote(pose.a);
    }
})] : []);

/**
 * The pace a visitor chose last time (the preference mod_vrroom_movement, in config.look.movement).
 *
 * @param {Object} [look] config.look
 * @returns {string} 'walk', 'run', 'fly' or 'noclip'
 */
const savedPace = (look) => {
    const pace = look && look.movement;
    return ['walk', 'run', 'fly', 'noclip'].includes(pace) ? pace : 'walk';
};

/**
 * Run the room: picking, zones, rooms, effects, XR and the frame loop.
 *
 * @param {Object} p Everything prepared by start().
 * @returns {Object} {stop()}
 */
const run = (p) => { // eslint-disable-line complexity
    const {root, session, scenes, stage, canvas, renderer, scene3, camera, rig, strings, roomOptions, resume} = p;
    const config = p.config || {};
    // The task pill and the button bar never cover each other, nor the carried thing's buttons them.
    const stopClear = stage ? keepClear(stage) : () => null;
    // The listeners given to the page's own controls (the light's hold-still box, the flying button, the intro card):
    // they stay when the room stops, and the room may start again after the list view.
    const pagelisteners = new AbortController();
    let current = {doc: p.doc, handle: p.handle};
    // Bumped whenever the set of obstacles may have changed (see obstacleMeshes()).
    let obstacleversion = 0;
    const refreshObstaclesWhenLoaded = (handle) => {
        Promise.resolve(handle.ready).then(() => {
            obstacleversion++;
            // Declared further down; this runs after the room has started.
            recheckSpawn(handle);
            startPhysics(handle);
            return undefined;
        }).catch(() => {
            obstacleversion++;
        });
    };
    let stopped = false;
    let switching = null;
    const inside = new Set();
    const enteredrecorded = new Set();
    // Station zones the walker is in whose visit waits for a deliberate act (dwell, click, Enter; stations.js),
    // and zones a test hook enters whose visit counts at once.
    const awaiting = new Set();
    const instantzones = new Set();
    const grabbed = new Set();
    // Whether the rules know of it already: taken hold of before, and not a thing that is told at every grip.
    const isGripKnown = (id) => grabbed.has(id) && !everyGrip(current.doc, id);
    let messagetimer = null;

    // XR state.
    let xrmode = null;
    let placed = false;
    let placement = null;
    let lasthit = null;
    let xrinput = null;
    // The room whose scenery is known (xrinput.js sceneryOf()), and its ids.
    let xrpanels = null;
    let xrpanelspromise = null;
    // What the room's people say, in a headset (xrtalk.js).
    let xrtalk = null;
    // What the student carries, there (xrbag.js).
    let xrbag = null;
    // The hand's menu there (xrmenu.js), what its button of the things carried says, whether the list view was chosen in it, and
    // whether the visitor has closed the guide to the controllers.
    let xrmenu = null;
    let bagword = '';
    let tolist = false;
    let guideseen = !!(config.look && config.look.headsetseen);
    let wrist = null;
    let wristclock = 0;
    let wristholder = null;
    // Whether the menu was called before the visitor (the A or X button); what the exhibit at hand offers, on the right hand.
    let menucalled = false;
    let xrtools = null;
    let toolsholder = null;
    let xr = null;
    const reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.9})
    );
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    reticle.name = 'vrroom-xr-place';
    scene3.add(reticle);

    const xrstatus = region(root, 'vrroom-xr-status');
    const exitbutton = stage.querySelector('[data-action="vrroom-exit-xr"]');
    const sceneid = () => current.doc.id;
    /**
     * Tell the page around the viewer that a room is showing (VR Assign's tour caption listens).
     *
     * @param {string} id Scene id.
     */
    const sceneChanged = (id) => {
        root.dispatchEvent(new CustomEvent('vrroom:scenechange', {detail: {sceneid: id}}));
    };
    // The first room is showing as soon as the frame loop starts; let listeners attach first.
    setTimeout(() => sceneChanged(current.doc.id), 0);
    const findItem = (id) => (Array.isArray(current.doc.interactables) ? current.doc.interactables : [])
        .find((i) => i.id === id) || null;
    const spawnsOf = (doc) => (Array.isArray(doc.spawn) ? doc.spawn : []);
    const zonesOf = (doc) => (Array.isArray(doc.zones) ? doc.zones : []);
    // Whether the current room is a 360° photo, seen from its centre.
    const isPanorama = () => !!(current.doc.environment && current.doc.environment.type === 'panorama');
    const panoramaSphere = () => (current.handle.environment ? current.handle.environment.panorama || null : null);
    // The zoomed field of view of a photo room (null: not zoomed).
    let zoomfov = null;

    scene3.add(current.handle.root);

    // How the room is drawn (environment map, glow, quality, loop animations, clocks, ambient sound),
    // and the camera's arrival: fade in, eased moves, the opening view's sweep (render.js, arrival.js).
    const look3d = createRenderPipeline(THREE, renderer, scene3, {root: root, stage: stage, isPanorama: () => isPanorama(),
        reduced: () => reducedMotion()});
    look3d.setRoom(current.handle, current.doc);

    // The room's time of day (daylight.js): null in a room without times of day, which is never touched. The light can
    // be kept still by each person (the settings panel; remembered in this browser).
    let daylight = null;
    // The activity's weather falling in this room (weather.js), and when it began; null in a room without it.
    let falling = null;
    // Its lightning, in a storm.
    let storm = null;
    let shownweather = '';
    let fallsince = 0;
    // The room's parts a meter drives (the campsite's fire), by name, found in the room's model once per room.
    let roomparts = new Map();
    const STILL_KEY = 'vrroom-lightstill';
    const lightStill = () => {
        try {
            return window.localStorage.getItem(STILL_KEY) === '1';
        } catch (e) {
            return false;
        }
    };
    // The server second the day counts from: the room's shared start in a live room (taken from the world's driver),
    // else this attempt's start (a resumed attempt carries on), else this page's start (a preview).
    let sharedday = null;
    const daySince = () => {
        if (sharedday !== null && p.live && p.live.isJoined()) {
            return sharedday;
        }
        const start = Number(config.timestart) || 0;
        return start > 0 ? start : (session.createdat + (Number(session.clockoffset) || 0)) / 1000;
    };
    /**
     * Move the time of day on, in a room that has times of day.
     */
    const updateDaylight = () => {
        if (daylight) {
            daylight.update();
        }
        if (falling || storm) {
            // A box that follows the walker is centred on them (room-local, as zonePoint() gives it).
            const at = zonePoint();
            [falling, storm].filter(Boolean).forEach((weather) => weather.update((performance.now() - fallsince) / 1000,
                at ? {x: at[0], z: at[2]} : null));
        }
    };

    /**
     * The weather in effect (DESIGN-weather-moods, stage 4): the one the room's rules set last, as the server's replay
     * says (session view, weatherNow()), else the activity's own. '' is clear.
     *
     * @returns {string}
     */
    const weatherName = () => {
        const set = session.getState().weather;
        if (typeof set === 'string') {
            return set === 'clear' ? '' : set;
        }
        return config.weather || '';
    };
    // The weathers the rules may turn to: their looks are made ready with the room (none: the room as today).
    const ruleWeathers = Array.from(new Set(((config.graph && Array.isArray(config.graph.rules))
        ? spelledOut(config.graph).rules : [])
        .flatMap((rule) => (rule && Array.isArray(rule.actions) ? rule.actions : []))
        .filter((action) => action && action.do === 'weather' && typeof action.to === 'string' && action.to !== 'clear')
        .map((action) => action.to)));
    /**
     * Have the shaders of something built before it is first seen: built as it lights up, the picture would stand still.
     *
     * @param {Object} object
     */
    const readyToDraw = (object) => {
        try {
            look3d.asDrawn(() => renderer.compile(object, camera, scene3), isPanorama());
        } catch (e) {
            // Then they are built as it is drawn.
            Log.debug(e);
        }
    };
    /**
     * Rain, snow or leaves falling in this room for a weather (none with reduced motion), in place of any before.
     *
     * @param {Object} handle the room's handle
     * @param {Object|null} weather weatherOf()
     * @param {Object|null} doc the room's scene
     */
    const startFalling = (handle, weather, doc) => {
        [falling, storm].filter(Boolean).forEach((before) => before.dispose());
        storm = weather && weather.name === 'storm' ? createStorm(THREE, {parent: handle.root, reduced: () => reducedMotion(),
            compile: readyToDraw,
            thunder: createThunder(doc && doc.environment ? doc.environment.thunder : null, {audioOutput})}) : null;
        falling = createWeather(THREE, {weather: weather, parent: handle.root,
            reduced: () => reducedMotion(), headset: () => !!xrmode, air: () => (scene3.fog ? scene3.fog.color
                : scene3.background && scene3.background.isColor && scene3.background) || null});
        fallsince = performance.now();
    };
    /**
     * Turn the room to the weather in effect when a rule has changed it: its look fades in over the action's fade, what
     * falls changes at once, and screen readers hear it ("It starts to rain.").
     *
     * @param {number} fade seconds
     */
    const followWeather = (fade) => {
        const name = weatherName();
        if (name === shownweather || !current.handle) {
            return;
        }
        const weather = weatherOf(current.doc ? current.doc.environment : null, name);
        if (name !== '' && !weather) {
            // A weather this room does not declare (the story checker warns): nothing changes.
            return;
        }
        shownweather = name;
        if (daylight) {
            daylight.setWeather(weather, fade);
        }
        startFalling(current.handle, weather, current.doc);
        getString('weatherstarts_' + (name || 'clear'), 'vrroomruntime_builtin').then((text) => announce(root, text))
            .catch((e) => Log.debug(e));
    };

    /**
     * The weather in effect on entering a room: what falls there, and screen readers told it once (the list view says
     * it in its room line).
     *
     * @param {Object} handle the room's handle
     * @param {Object|null} doc the room's scene
     * @returns {Object|null} weatherOf(), null: clear or not declared here
     */
    const enterWeather = (handle, doc) => {
        const weather = weatherOf(doc ? doc.environment : null, weatherName());
        startFalling(handle, weather, doc);
        const name = weather ? weather.name : '';
        if (name !== shownweather) {
            shownweather = name;
            if (weather) {
                getString('weathernow_' + name, 'vrroomruntime_builtin').then((text) => announce(root, text))
                    .catch((e) => Log.debug(e));
            }
        }
        return weather;
    };

    const startDaylight = (handle, doc) => {
        const env = handle.environment || {};
        // The weather in effect, if this room declares it (DESIGN-weather-moods.md): its look laid over the time of
        // day by daylight.js, its rain, snow or leaves falling here (none with reduced motion).
        const weather = enterWeather(handle, doc);
        if (scene3.fog && scene3.userData.vrroomMoodFog) {
            scene3.fog = null;
        }
        roomparts = new Map();
        const model = env.model || null;
        const parts = doc && doc.environment && Array.isArray(doc.environment.parts) ? doc.environment.parts : [];
        if (model) {
            parts.forEach((part) => {
                const nodes = part.nodes.map((name) => model.getObjectByName(name)).filter(Boolean);
                if (nodes.length) {
                    roomparts.set(part.name, {nodes: nodes, glow: part.glow ? model.getObjectByName(part.glow) : null,
                        light: part.light || null, full: Number(part.full) || 1, holder: env.group || handle.root});
                }
            });
        }
        daylight = createDaylight(THREE, {
            environment: doc ? doc.environment : null, group: env.group, model: model, background: env.background,
            scene: scene3, daylight: config.daylight, weather: weather,
            weathers: ruleWeathers.map((name) => weatherOf(doc ? doc.environment : null, name)).filter(Boolean),
            // A preview reads the preview's own clock, so the light follows the panel's jumps and holds.
            now: () => (config.preview && !(sharedday !== null && p.live && p.live.isJoined())
                ? daySince() + session.attemptSeconds() : (Date.now() + (Number(session.clockoffset) || 0)) / 1000),
            since: daySince,
            reduced: () => reducedMotion(), setEnv: (e) => look3d.setMoodEnvironment(e),
        });
        if (daylight) {
            scene3.userData.vrroomMoodFog = true;
            if (lightStill()) {
                daylight.holdStill(true);
            }
            daylight.update();
        }
        const row = root.querySelector('[data-region="vrroom-lightstill"]');
        if (row) {
            row.classList.toggle('d-none', !daylight || !daylight.cycles());
            const box = row.querySelector('[data-action="vrroom-lightstill"]');
            if (box) {
                box.checked = !!daylight && daylight.still();
            }
        }
    };
    startDaylight(current.handle, current.doc);
    const stillbox = root.querySelector('[data-action="vrroom-lightstill"]');
    if (stillbox) {
        stillbox.addEventListener('change', () => {
            try {
                window.localStorage.setItem(STILL_KEY, stillbox.checked ? '1' : '0');
            } catch (e) {
                // Kept for this page only.
            }
            if (daylight) {
                daylight.holdStill(stillbox.checked);
            }
        }, {signal: pagelisteners.signal});
    }
    const director = createDirector(THREE, {camera: camera, rig: rig, stage: stage, isXr: () => !!xrmode});

    // The other people in a live room, as avatars in the current room.
    const avatarOptions = (live) => ({
        live: live,
        flight: () => roomFlight(current.doc.environment),
        camera: camera,
        // How solid an avatar flying through walls looks, in percent (the site's setting; VR avatar's ghost).
        ghostopacity: Number(p.config && p.config.ghostopacity) || 50,
        getRoomRoot: () => current.handle.root,
        getSceneId: () => current.doc.id,
        getGrip: (h) => (xrinput ? xrinput.getGrip(h) : null),
        getHand: (i) => renderer.xr.getHand(i),
        isPanorama: () => isPanorama(),
        // The own seat number (0: standing; sent with the pose as s) and a seat by its number (a peer's s).
        getSeat: () => seats.current(),
        seatOf: (number) => seats.seatOf(number),
        // The point shown with the pointer (P, the Point button), sent with the pose as pt.
        getPointing: () => (pointer ? pointer.point() : null),
        // The own torch while it shines, sent with the pose as lt.
        getTorch: () => (night ? night.torches.sent() : null),
        // Somebody else on a ride: what they ride in goes with them (lineride.js, made further on).
        beside: (id, head) => linerides.other(id, head),
        rideSeat: (id, head) => linerides.seatOf(id, head),
        // The walk floor under a person (null: none there, or no walk mesh): avatars stand on it.
        floorAt: (x, z, nearY) => {
            const walk = currentWalk();
            return walk ? walk.heightAt(x, z, nearY, 1.0) : null;
        },
    });
    // The avatar modules load only in a live room: a room on one's own never fetches them.
    let avatars = null;
    // The room's roles that have a costume (role id → costume id, showRoles()): a person holding one wears it.
    let rolecostumes = {};
    // The pointer of a live room (pointer.js), made once the room's controls exist.
    let pointer = null;
    // The person menu of a live room (personview.js), made once the room's controls exist.
    let personview = null;
    // What the others' avatars look at now and then when idle: this room's screens, stages and lecterns (none in a
    // photo room).
    const setAttention = () => {
        if (avatars && typeof avatars.setAttention === 'function') {
            avatars.setAttention(isPanorama() ? [] : attentionOf(current.doc.environment, current.handle.environment));
        }
    };
    if (p.live && typeof window.require === 'function') {
        window.require(['vrroomruntime_builtin/live/avatars-lazy'], (module) => {
            if (stopped || avatars) {
                return;
            }
            avatars = module.createAvatarLayer(THREE, avatarOptions(p.live));
            avatars.setRoleCostumes(rolecostumes);
            avatars.setRoom(current.handle.root, current.doc.id);
            worldsync.resendHeld();
            avatars.setMode(xrmode || '3d');
            setAttention();
            if (personview) {
                personview.marks();
            }
        });
    }
    // Webcams: the avatar layer registers itself with the live controller (avatars.js), which hands
    // each person's video to their avatar's face screen.

    const panels = createPanels(stage, session, {
        onClose: () => canvas.focus({preventScroll: true}),
    });

    // In-world panels are used in VR, mixed reality, and AR without a DOM overlay.
    const worldPanels = () => !!xrmode && !(xrmode === 'ar' && xr && xr.domOverlay);

    /** The headset comes off: a talk goes on in the page's bubble. */
    const endXrTalk = () => {
        // Nobody is pointed at any more: their name is as it was.
        characters.point([]);
        if (xrtalk) {
            xrtalk.dispose();
            xrtalk = null;
        }
        if (xrbag) {
            xrbag.dispose();
            xrbag = null;
        }
        if (xrmenu) {
            xrmenu.dispose();
            xrmenu = null;
        }
        menucalled = false;
        if (xrtools) {
            xrtools.dispose();
            xrtools = null;
            toolsholder = null;
        }
    };

    /** Open or close the bag in the room. @returns {boolean} whether there is one (in XR). */
    const toggleXrBag = () => {
        if (!xrbag) {
            return false;
        }
        if (xrbag.isOpen()) {
            xrbag.close();
        } else {
            xrbag.open();
        }
        return true;
    };

    /**
     * Whether nothing of the room model stands between two points (world); for a panel of the headset, no thing either.
     *
     * @param {number[]} from [x, y, z]
     * @param {number[]} to [x, y, z]
     * @param {number[][]} [points] The panel's (inway.js).
     * @returns {boolean}
     */
    const openBetween = (from, to, points = []) => {
        const env = current.handle.environment;
        if (points.length) {
            const own = env && env.group;
            // What the trigger's ray meets (ensureXrInput()), without the room itself.
            const things = current.handle.pickTargets().filter((target) => target !== own).filter((target) => {
                const found = current.handle.findPickable(target);
                return found && (found.kind === 'prop' || (found.kind === 'interactable' && !sceneryNow().includes(found.id)));
            });
            const ray = new THREE.Raycaster();
            ray.camera = camera;
            if (thingBetween(THREE, ray, from, points, things)) {
                return false;
            }
        }
        if (!env || env.panorama || !env.group) {
            return true;
        }
        const start = new THREE.Vector3(...from);
        const way = new THREE.Vector3(...to).sub(start);
        const far = way.length();
        return !new THREE.Raycaster(start, way.normalize(), 0, far).intersectObject(env.group, true).length;
    };

    const ensureXrPanels = () => {
        if (!xrpanelspromise) {
            xrpanelspromise = createXrPanels(THREE, {parent: scene3, camera: camera, session: session,
                clear: openBetween})
                .then((created) => {
                    if (stopped) {
                        created.dispose();
                        return null;
                    }
                    xrpanels = created;
                    return created;
                })
                .catch((error) => {
                    Log.debug(error);
                    xrpanelspromise = null;
                    return null;
                });
        }
        return xrpanelspromise;
    };

    // A short message: in the page, in the AR overlay, or on an in-world panel (sticky ones stay).
    // The notice the room gives with nobody to say it (a house rule's warning out of earshot, a say effect, a locked
    // station): inside the stage, where it is seen with the stage filling the window and in fullscreen, placed clear of
    // the bars at the foot (hudlayout.js). The page's message region above the stage was scrolled out of view.
    const noticehost = region(root, 'vrroom-notices');
    let noticecount = 0;
    const notices = createNotices({
        show: (text, options, gone) => showStageNotice(root, text, {key: 'notify-' + (++noticecount),
            level: options.level === 'warning' ? 'warning' : 'info', closelabel: strings.closelabel, onDismiss: gone}),
        crowded: () => !!noticehost && noticehost.offsetHeight > stage.offsetHeight * NOTICES_SHARE,
        least: MESSAGE_TIME,
    });
    const unnotify = (text) => notices.close(text);
    /**
     * @param {string} text
     * @param {string} [level] info or warning
     * @param {boolean} [sticky] It stands until it is closed.
     * @param {Object} [how] {story: a rule says it, not an answer to the visitor; holds() → whether a voice still says it;
     *     still, minor: notices.js}
     * @returns {Function} fn() → whether it is still to be read, or heard
     */
    const notify = (text, level = 'warning', sticky = false, how = {}) => {
        announce(root, text);
        const until = performance.now() + readingMs(text);
        const unread = () => performance.now() < until || (!!how.holds && how.holds());
        if (xrmode && worldPanels()) {
            // What is only said is a strip low in the view and goes by itself; what must stay is a panel to close.
            if (xrtalk && !(sticky && xrpanels)) {
                xrtalk.say(text, undefined, how);
            } else if (xrpanels) {
                xrpanels.showMessage(text);
            }
            return unread;
        }
        if (!(xrmode && xrstatus)) {
            return notices.say(text, {level: level, sticky: sticky, story: how.story === true, holds: how.holds,
                still: how.still, minor: how.minor});
        }
        xrstatus.textContent = text;
        xrstatus.classList.remove('d-none');
        if (messagetimer) {
            window.clearTimeout(messagetimer);
            messagetimer = null;
        }
        if (sticky) {
            return unread;
        }
        messagetimer = window.setTimeout(() => {
            messagetimer = null;
            if (xrstatus && xrstatus.textContent === text) {
                xrstatus.textContent = '';
                xrstatus.classList.add('d-none');
            }
        }, Math.max(MESSAGE_TIME, readingMs(text)));
        return unread;
    };

    // What the last locked thing said (lockedText()): taken away once something opens.
    let lockedsaid = '';
    const showLocked = (id, text = '', verb = 'interacted') => {
        const type = zonesOf(current.doc).some((zone) => zone.id === id) ? 'zone' : 'object';
        if (id && session.lockedAnswered(verb, type, id, sceneid())) {
            return;
        }
        lockedsaid = text || session.lockedText({id: id}) || strings.locked;
        notify(lockedsaid, 'warning');
    };

    const openInHeadset = openWhenReady({panels: () => xrpanels, make: () => ensureXrPanels(), wanted: () => worldPanels(),
        failed: () => notify(strings.xrcannotopen, 'warning')});

    const openHotspot = (hotspot) => {
        if (worldPanels()) {
            openInHeadset((made) => made.openInteractable(hotspot));
        } else {
            panels.openInteractable(hotspot);
        }
    };

    const openQuestion = (slot) => {
        if (worldPanels()) {
            openInHeadset((made) => made.openQuestion(Number(slot)));
        } else {
            panels.openQuestion(Number(slot));
        }
    };

    // Media. The room's audio and video elements follow the HUD's sound switch.
    let unfollow = [];
    const followRoomMedia = (handle) => {
        unfollow.forEach((fn) => fn());
        unfollow = [];
        const follow = () => handle.items.forEach((record) => {
            if (record.media && handle === current.handle) {
                unfollow.push(followMedia(record.media));
            }
        });
        follow();
        Promise.resolve(handle.ready).then(follow).catch(() => null);
    };
    followRoomMedia(current.handle);
    const mediaOf = (id) => {
        const record = current.handle.items.get(id);
        return record && record.media ? record : null;
    };
    const playMedia = (record) => {
        const element = record.media;
        if (element.ended) {
            element.currentTime = 0;
        }
        Promise.resolve(element.play()).then(() => getString('mediaplay', 'vrroomruntime_builtin',
            plainText(record.item.name || ''))).then((text) => announce(root, text)).catch((error) => Log.debug(error));
    };
    const toggleMedia = (id) => {
        const record = mediaOf(id);
        if (!record) {
            return;
        }
        if (record.media.paused) {
            playMedia(record);
        } else {
            record.media.pause();
            getString('mediapause', 'vrroomruntime_builtin', plainText(record.item.name || ''))
                .then((text) => announce(root, text))
                .catch((error) => Log.debug(error));
        }
    };

    // Picking with the mouse or a tap.
    const raycaster = new THREE.Raycaster();
    /**
     * Where the middle of the view meets the room or a thing in it (the pointer's point), in room coordinates.
     *
     * @returns {number[]|null} [x, y, z], or null when nothing is within POINT_REACH
     */
    const surfaceAt = () => {
        if (!current || !current.handle || isPanorama()) {
            return null;
        }
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(0, middleOf(camera).y), camera);
        raycaster.far = POINT_REACH;
        const hit = raycaster.intersectObjects(current.handle.pickTargets(), true).find((h) => isShown(h.object)
            && !h.object.isLine && !h.object.isLineSegments && !h.object.isSprite);
        if (!hit) {
            return null;
        }
        const local = current.handle.root.worldToLocal(hit.point.clone());
        return [local.x, local.y, local.z];
    };
    // A click on a ride along a line, or on its gate (lineride.js, which has its own reach).
    const lineAt = (ndc) => {
        const found = !isPanorama() && meets(ndc, Infinity);
        return !!found && !!found.item && linerides.click(found.item.id);
    };
    // The things of this room that are only there to be seen, worked out once for each room.
    let scenery = {handle: null, ids: []};
    const sceneryNow = () => {
        if (scenery.handle !== current.handle) {
            scenery = {handle: current.handle, ids: sceneryOf(current.doc, session.graph)};
        }
        return scenery.ids;
    };
    // Whether a thing is marked as one reached from any distance (the Earth in the Moon's sky).
    const isFar = (id) => {
        const item = findItem(id);
        return !!item && item.far === true;
    };
    const partOf = (object, whole) => object === whole || (!!object.parent && partOf(object.parent, whole));
    // What a click meets that does something, {item, object (its group), distance (m)}, or null.
    const meets = (ndc, far) => {
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        const met = metWithin(raycaster, current.handle.pickTargets(), far, {isShown: isShown,
            isScenery: (id) => sceneryNow().includes(id),
            isFar: isFar,
            find: (object) => {
                const found = current.handle.findPickable(object);
                return found && found.kind === 'interactable' ? found.id : null;
            }});
        if (!met) {
            return null;
        }
        const record = current.handle.items.get(met.id);
        return {item: findItem(met.id), distance: met.hit.distance,
            object: record && record.group ? record.group : met.hit.object};
    };
    // Which of some objects a click meets, when nothing of the room stands before it.
    const metFirst = (ndc, objects) => {
        if (!objects.length) {
            return null;
        }
        const seen = viewCamera();
        seen.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), seen);
        raycaster.far = Infinity;
        const hit = raycaster.intersectObjects(objects.concat(current.handle.pickTargets()), true).find((h) => isShown(h.object)
            && !h.object.isLine && !h.object.isLineSegments && !h.object.isSprite);
        return hit && objects.some((object) => partOf(hit.object, object)) ? hit.object : null;
    };
    const pick = (ndc, far) => {
        const met = meets(ndc, far);
        return met ? met.item : null;
    };

    /**
     * The small thing of the room a click has just missed (leastsize.js), within reach and in sight.
     *
     * @param {Object} ndc {x, y}
     * @returns {Object|null} The interactable.
     */
    const pickNear = (ndc) => {
        if (isPanorama()) {
            return null;
        }
        const things = Array.from(current.handle.items.values()).filter((record) => record.group.visible
            && record.kind === 'model').map((record) => ({object: record.group, item: record.item, far: record.item.far === true}));
        const {width, height} = canvas.getBoundingClientRect();
        const near = nearSmall(THREE, ndc, {camera: camera, width: width, height: height, least: leastSize(), far: REACH,
            seen: (point, thing) => {
                const eye = camera.getWorldPosition(new THREE.Vector3());
                raycaster.set(eye, point.clone().sub(eye).normalize());
                raycaster.far = eye.distanceTo(point);
                const hit = raycaster.intersectObjects(current.handle.pickTargets(), true).find((h) => isShown(h.object)
                    && !h.object.isLine && !h.object.isLineSegments && !h.object.isSprite);
                return !hit || hit.point.distanceTo(point) < 0.15
                    || (thing.far && partOf(hit.object, thing.object));
            }}, things);
        return near ? near.thing.item : null;
    };

    // What Enter takes (keytarget.js), and how one sees it beforehand: its outline, and its name by it, which a low or a high
    // thing needs: a level view doesn't show it.
    const keyfinder = createKeyTarget(THREE, {
        camera: camera,
        isShown: isShown,
        targets: () => current.handle.pickTargets(),
        things: () => Array.from(current.handle.items.values()).filter((record) => record.group && record.group.visible
            && !(handwork && handwork.isHeld(record.item.id))
            && !(record.item.physics && record.item.physics.plate) && !sceneryNow().includes(record.item.id))
            .map((record) => ({object: record.group, item: record.item})),
        isWanted: (item) => usesOf(session.graph, session.getState()).isWanted(item),
        isIdle: (item) => usesOf(session.graph, session.getState()).isIdle(item),
    });
    const staying = createStaying();
    /**
     * What Enter would take now.
     *
     * @returns {Object|null} {item} or {person: a character's id}; middle: whether the middle of the view holds it; box; same: it
     *     is the handle worked last, from here
     */
    const keyTarget = () => {
        const same = current.handle.items.get(staying.at(camera.matrixWorld));
        if (same && same.group.visible) {
            return {item: same.item, middle: true, same: true};
        }
        const middle = middleOf(camera);
        const held = pick(middle, isPanorama() ? PANORAMA_REACH : REACH);
        if (held && (isPanorama() || !sceneryNow().includes(held.id))) {
            return {item: held, middle: true};
        }
        const person = characters.ahead();
        if (person !== null) {
            return {person: person, middle: true};
        }
        // One far off and small needs no better aim from the keys than from a finger.
        const small = held ? null : pickNear(middle);
        if (small && isFar(small.id)) {
            return {item: small, middle: true};
        }
        const seat = carriedAlong() ? null : seats.meets(middle);
        const pad = meetsPad(middle);
        if (isPanorama() || (seat && seat.distance <= REACH) || (pad && pad.distance <= REACH)) {
            return null;
        }
        return nearestOf(keyfinder.nearest().concat(characters.near() || [])) || (held ? {item: held, middle: true} : null);
    };
    // The things of the room that hands work (worked.js), once the session is there.
    let worked = null;
    // What is done with the things one carries (heldthings.js), what the body does (gestures.js), and the buttons for all that.
    let heldthings = null;
    let gestures = null;
    // The shadow play of the room (shadowroom.js).
    let shadows = null;
    // Tools in the hand, lanes and canvases (handwork.js).
    let handwork = null;
    // How dark the room is, and everybody's torches (handwork.js); null in an activity without either.
    let night = null;
    let actionbar = null;
    // What lies on another thing and goes along with it.
    const lying = createLying(THREE, {root: () => current.handle.root, objectOf: (id) => objectOf(id)});
    lying.enter(current.doc);
    // The last answer to what Enter takes, and from where: it holds for a moment while the visitor stands still.
    let keylast = {at: -Infinity, from: camera.matrixWorld.clone(), target: null};
    const keyhint = createKeyHint(stage, canvas, camera, (text) => announce(root, text));

    // Stations: the deliberate visit (dwell), the done card, the outline on anything usable, the
    // coached start's glow on the next station (stations.highlightNext).
    const stations = createStations(THREE, {
        stage: stage,
        canvas: canvas,
        scene3: scene3,
        camera: camera,
        getHandle: () => current.handle,
        pick: (ndc, far) => pick(ndc, far),
        keyed: () => {
            // (While the keyboard is in a panel or a field, Enter is not the room's.)
            const now = performance.now();
            const on = document.activeElement === canvas && !switching;
            if (!on || now - keylast.at > KEY_AGAIN || !keylast.from.equals(camera.matrixWorld)) {
                keylast = {at: now, from: camera.matrixWorld.clone(), target: on ? keyTarget() : null};
            }
            const {target} = keylast;
            const name = characters.mark(target && target.person ? target.person : null);
            keyhint.show(target, target && target.item ? plainText(target.item.button || target.item.name || '') : name);
            return target && target.item ? target.item : null;
        },
        unkeyed: () => {
            if (keyhint.isOn()) {
                characters.mark(null);
                keyhint.show(null, '');
            }
        },
        reach: () => (isPanorama() ? PANORAMA_REACH : REACH),
        isXr: () => !!xrmode,
        // A dwell from the viewing spot (outside the zone box) counts as a click on the station would.
        onComplete: (zoneid) => confirmZone(zoneid) || dwellVisit(zoneid),
        announce: (text) => announce(root, text),
        // Dwells count from the station's content (1.7 m viewing spot), not the zone box: screen and VR.
        viewOf: (record) => stationView(THREE, current.doc, current.handle, record.item),
        rangeDwell: () => !isPanorama() && (!xrmode || xrmode === 'vr'),
        openZones: () => zonesOf(current.doc).map((z) => z.id).filter((id) => zoneOpen(id) && stations.isStationZone(id)),
        // A machine's grips light up themselves for a mouse or finger that can reach them (exhibit.js).
        inHand: (item) => !xrmode && exhibits.inHand(item.id),
        opened: (item) => item.kind === 'exhibit' && exhibits.opened(item.id),
        // Only there to be seen; a ride is got on.
        idle: (item) => !item.line && !isPanorama() && sceneryNow().includes(item.id),
    });
    // A dwell finished outside the zone box: the visit counts as a click from outside the zone does.
    const dwellVisit = (zoneid) => {
        if (!zoneOpen(zoneid)) {
            return false;
        }
        session.record('interacted', 'zone', zoneid, sceneid());
        return true;
    };

    // Places whose task opened under the visitor's feet: the visit waits for their next step.
    let herenotice = '';
    const underfoot = createUnderfoot({
        say: (title, zoneid) => {
            getString('taskunderfoot', 'vrroomruntime_builtin', plainText(title || '')).then((text) => {
                if (!stopped && underfoot.waits(zoneid)) {
                    herenotice = text;
                    notify(text, 'info');
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        },
        hush: () => unnotify(herenotice),
    });

    // Zones the player is in, and leaving them all (room change, XR mode change).
    const leaveZones = () => {
        inside.forEach((zoneid) => {
            if (enteredrecorded.has(zoneid)) {
                session.record('exited', 'zone', zoneid, sceneid());
            }
        });
        inside.clear();
        enteredrecorded.clear();
        awaiting.clear();
        underfoot.clear();
        instantzones.clear();
    };

    const enterZone = (zone) => {
        if (session.isZoneLocked(zone.id)) {
            showLocked(zone.id, '', 'entered');
            return;
        }
        enteredrecorded.add(zone.id);
        session.record('entered', 'zone', zone.id, sceneid());
    };

    // Whether a zone is out of play: hidden at the start or by a rule.
    const zoneHidden = (zoneid) => session.getState().hidden.has(zoneid);
    // Whether a zone's visit is a task still open (an unlocked visit objective not yet completed).
    const zoneOpen = (zoneid) => {
        const objectives = session.getState().objectives || [];
        return !zoneHidden(zoneid)
            && objectives.some((o) => o.type === 'visit_zone' && o.zone === zoneid && o.status !== 'completed')
            && !session.isZoneLocked(zoneid);
    };
    // Walking into a zone: a station's open visit waits for a deliberate act; anything else counts at once.
    const arriveInZone = (zone) => {
        // A house rule's zone while the rule is not cleared: a strike, not a visit (houserules.js).
        if (houserules.entered(zone.id)) {
            return;
        }
        if (instantzones.delete(zone.id) || !zoneOpen(zone.id) || !stations.isStationZone(zone.id)) {
            enterZone(zone);
            return;
        }
        awaiting.add(zone.id);
    };
    // The deliberate act for a zone the walker is in: its visit counts now. False when none was waiting.
    const confirmZone = (zoneid) => {
        if (!awaiting.delete(zoneid)) {
            return false;
        }
        const zone = zonesOf(current.doc).find((z) => z.id === zoneid);
        if (zone) {
            enterZone(zone);
        }
        return true;
    };

    // Placement of the room in AR (table top) and mixed reality (room scale).
    const userYaw = () => {
        const dir = camera.getWorldDirection(new THREE.Vector3());
        return Math.atan2(-dir.x, -dir.z);
    };
    const firstSpawn = (doc, spawnid) => {
        const list = spawnsOf(doc);
        return list.find((s) => s.id === spawnid) || list[0] || {position: [0, 0, 0], yaw: 0};
    };
    const applyPlacement = () => {
        const roomroot = current.handle.root;
        if (!placement) {
            roomroot.position.set(0, 0, 0);
            roomroot.rotation.set(0, 0, 0);
            roomroot.scale.set(1, 1, 1);
            return;
        }
        roomroot.scale.setScalar(placement.scale);
        roomroot.rotation.set(0, placement.rotation, 0);
        const offset = new THREE.Vector3(placement.centre[0], 0, placement.centre[2])
            .multiplyScalar(placement.scale)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotation);
        roomroot.position.copy(placement.point).sub(offset);
        roomroot.updateMatrixWorld(true);
    };
    const arScale = (doc) => {
        const xr = doc.xr && typeof doc.xr === 'object' ? doc.xr : {};
        const value = Number(xr.arscale);
        if (xr.arscale !== null && xr.arscale !== undefined && Number.isFinite(value) && value > 0) {
            return value;
        }
        const b = current.handle.environment.bounds;
        const extent = b ? Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) : 10;
        return 1 / Math.max(extent, 0.01);
    };
    // Compute the placement of the current room at a floor or table point.
    const placeAt = (point, spawnid) => {
        const spawn = firstSpawn(current.doc, spawnid);
        const spawnyaw = (Number(spawn.yaw) || 0) * DEG;
        if (xrmode === 'ar') {
            const b = current.handle.environment.bounds;
            const centre = b ? [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2] : [0, 0, 0];
            placement = {point: point.clone(), rotation: userYaw() - spawnyaw, scale: arScale(current.doc), centre: centre};
        } else {
            placement = {point: point.clone(), rotation: userYaw() - spawnyaw, scale: 1, centre: vec3(spawn.position, [0, 0, 0])};
        }
        applyPlacement();
    };
    // The floor point under the head in mixed reality.
    const feetPoint = () => {
        const head = camera.getWorldPosition(new THREE.Vector3());
        head.y = placement ? placement.point.y : head.y - EYE;
        return head;
    };

    const placeRoom = () => {
        let point = null;
        if (lasthit) {
            const m = new THREE.Matrix4().fromArray(lasthit.transform.matrix);
            point = new THREE.Vector3().setFromMatrixPosition(m);
        } else if (xrmode === 'mr') {
            point = feetPoint();
        }
        if (!point) {
            notify(strings.xrplace, 'info', true);
            return;
        }
        placeAt(point, null);
        placed = true;
        reticle.visible = false;
        if (xrstatus) {
            xrstatus.textContent = '';
            xrstatus.classList.add('d-none');
        }
        if (xrpanels) {
            xrpanels.close();
        }
    };

    // A free spot at a start point of the current room, facing into the room. In a live room with
    // other people in it, each person gets their own place on a ring around the start point (the same
    // one every time), in sight of it and away from the others; someone alone starts at the start point.
    const safeSpawn = (spawnid) => {
        const spawn = firstSpawn(current.doc, spawnid);
        const base = vec3(spawn.position, [0, 0, 0]);
        const yaw = Number(spawn.yaw) || 0;
        if (isPanorama()) {
            // Everyone looks from the centre of the photo; the others are drawn on a ring around it.
            return {position: [0, 0, 0], yaw: yaw, free: true};
        }
        current.handle.root.updateMatrixWorld(true);
        const peers = avatars ? avatars.getPeerPositions() : [];
        const others = peers.length > 0 || (p.live && p.live.isJoined() && p.live.getPeers().length > 0);
        // Nobody arrives standing inside someone: the others and the room's characters.
        const avoid = peers.concat(characterSpots());
        if (p.live && others) {
            const offset = spreadOffset(String((p.config && p.config.userid) || ''));
            const spread = controls.findStart([base[0] + offset[0], base[1], base[2] + offset[1]], yaw, {
                avoid: avoid,
                from: [base[0], base[2]],
                maxradius: 1,
            });
            if (spread.free) {
                return spread;
            }
        }
        return controls.findStart(base, yaw, {avoid: avoid});
    };

    // A walker put at a start point while nobody else was in the live room yet: once others are there
    // (they joined, or this person pressed Join after entering), they get their own place on the ring
    // around the start point, unless they have already moved.
    let atstart = null;
    let spreadclock = 0;
    const markAtStart = (spawnid) => {
        const position = controls.getPosition();
        atstart = p.live && !isPanorama() ? {x: position[0], z: position[2], spawnid: spawnid} : null;
    };
    const spreadIfJoined = (dt) => {
        spreadclock += dt;
        if (!atstart || spreadclock < 0.5) {
            return;
        }
        spreadclock = 0;
        const position = controls.getPosition();
        if (xrmode || Math.abs(position[0] - atstart.x) > 1e-3 || Math.abs(position[2] - atstart.z) > 1e-3) {
            atstart = null;
            return;
        }
        if (!p.live.isJoined() || !p.live.getPeers().length) {
            return;
        }
        const spawnid = atstart.spawnid;
        atstart = null;
        current.handle.root.updateMatrixWorld(true);
        const spot = safeSpawn(spawnid);
        controls.teleport(spot.position, spot.yaw);
    };

    // Where the walker was put, until they move: models still loading can block the spot, and it is
    // checked again once they are in.
    let placedat = null;
    const rememberSpawn = (spawnid, saved) => {
        const position = controls.getPosition();
        placedat = {handle: current.handle, x: position[0], z: position[2], spawnid: spawnid, saved: saved};
    };
    const recheckSpawn = (handle) => {
        if (stopped || xrmode || !placedat || placedat.handle !== handle || handle !== current.handle || isPanorama()) {
            return;
        }
        const position = controls.getPosition();
        if (Math.abs(position[0] - placedat.x) > 1e-3 || Math.abs(position[2] - placedat.z) > 1e-3) {
            placedat = null;
            return;
        }
        const saved = placedat.saved;
        const spawnid = placedat.spawnid;
        placedat = null;
        handle.root.updateMatrixWorld(true);
        if (controls.canStand(position)) {
            return;
        }
        const spot = safeSpawn(saved ? null : spawnid);
        controls.teleport(spot.position, spot.yaw);
    };

    // Put the player (or, in mixed reality, the room) at a start point of the current room.
    // Back to the visitor's chosen pace after arriving at a start point (set once the controls exist).
    let resumePace = null;
    let chosenPace = () => 'walk';
    /**
     * Begin in the air, in a room that says so, at its first start point; the others are on the ground, and so is this one where
     * flying is not allowed.
     *
     * @param {string|null} spawnid The start point.
     * @returns {boolean} Whether the visitor flies there now.
     */
    const placeInAir = (spawnid) => {
        const env = current.doc.environment || {};
        const flight = roomFlight(env);
        const first = firstSpawn(current.doc, null);
        if (flight.start === null || isPanorama() || (spawnid && spawnid !== first.id)) {
            return false;
        }
        const place = airPlace(flight, env.view || null, safeSpawn(null), EYE);
        if (place && flight.start === 'view' && p.live && p.live.isJoined()) {
            // Not inside somebody else who has just come.
            const offset = spreadOffset(String((p.config && p.config.userid) || ''));
            place.position[0] += offset[0];
            place.position[2] += offset[1];
        }
        if (!controls.startInAir(place)) {
            return false;
        }
        // Nothing stands there: neither the others nor a model that loads later moves them down to the ground.
        atstart = null;
        placedat = null;
        return true;
    };
    const placeAtSpawn = (spawnid, landing = false) => {
        const inair = !landing && (!xrmode || (xrmode === 'vr' && !!xrinput)) && placeInAir(spawnid);
        if (inair) {
            // One who chose to fly through walls does.
            if (resumePace && controls.nearestPace(chosenPace()) === 'noclip') {
                resumePace();
            }
            if (xrmode) {
                xrinput.moveHeadTo(controls.getPosition(), controls.getYaw());
                markPlaced(controls.getPosition());
            }
        } else if (xrmode === 'vr' && xrinput) {
            const spot = safeSpawn(spawnid);
            xrinput.moveHeadTo(spot.position, spot.yaw);
            markPlaced(spot.position);
        } else if (xrmode === 'mr') {
            if (placed) {
                placeAt(feetPoint(), spawnid);
            }
        } else if (xrmode === 'ar') {
            if (placement) {
                const b = current.handle.environment.bounds;
                placement.scale = arScale(current.doc);
                placement.centre = b ? [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2] : [0, 0, 0];
                applyPlacement();
            }
        } else {
            const spot = safeSpawn(spawnid);
            controls.teleport(spot.position, spot.yaw);
            rememberSpawn(spawnid, null);
            markAtStart(spawnid);
            if (resumePace) {
                resumePace();
            }
        }
    };

    // How the room looks in the current mode.
    const applyLook = () => {
        const env = current.handle.environment;
        scene3.background = xrmode === 'ar' || xrmode === 'mr' ? null : env.background;
        env.shell.forEach((mesh) => {
            mesh.visible = xrmode !== 'mr';
        });
        if (env.panorama) {
            env.panorama.visible = xrmode !== 'ar' && xrmode !== 'mr';
        }
        if (env.ceiling) {
            env.ceiling.visible = xrmode !== 'ar' && xrmode !== 'mr';
        }
        current.handle.setZonesVisible(xrmode === 'ar');
        applyPlacement();
    };

    // The carried pieces used up now (deliveries.js, made with the physics further on).
    let usedUpPieces = () => [];
    // The gates open now (lineride.js, made further on).
    let openGates = () => [];
    // Whether a thing is under way along its line: nobody's wall then.
    let isUnderWay = () => false;
    // What is not there now: what the rules hide, with the pieces they used up (a set's first piece is the scene's own prop, which
    // this would show), and the gate of a stop whose ride is there.
    const showHidden = () => {
        const gone = new Set([...session.getState().hidden, ...usedUpPieces(), ...openGates()]);
        hiddenWith([current.doc], gone).forEach((id) => gone.add(id));
        current.handle.setHidden(gone);
        // Ways looked for meanwhile still had what has just gone (a door that opens).
        obstacleversion++;
    };
    // Hidden objects and locked hotspots follow the state.
    const applyState = (effects = []) => {
        obstacleversion++;
        const {hidden, people} = session.getState();
        characters.setState(hidden, people || {}, Object.fromEntries(effects.filter((effect) => effect.over > 0
            && (effect.do === 'show' || effect.do === 'hide')).map((effect) => [effect.target, effect.over])),
            new Set(effects.filter((effect) => effect.do === 'teleport' && effect.character).map((effect) => effect.character)),
            waysOf(effects));
        showHidden();
        current.handle.setLocked((item) => item.kind === 'hotspot' && !!item.zone && session.isZoneLocked(item.zone));
        if (typeof current.handle.setStates === 'function') {
            // Stations that have just turned done get their done moment (the card; sparks in scenebuilder).
            stations.done(current.handle.setStates(stationStateFn()));
        }
    };

    /**
     * How each station stands in the task graph: locked, the next one, done, or still to do.
     *
     * @returns {Function} fn(item) → 'locked'|'next'|'done'|'todo'
     */
    const stationStateFn = () => {
        const state = session.getState();
        const objectives = (state.objectives || []).filter((o) => !state.hidden.has(o.id));
        // The same task the pill names next (a required one before an optional one).
        const next = nextObjective(objectives) || null;
        return (item) => {
            if (item.kind !== 'hotspot') {
                return 'todo';
            }
            if (item.zone && session.isZoneLocked(item.zone)) {
                return 'locked';
            }
            const content = item.content || {};
            const slot = content.question === null || content.question === undefined ? null : Number(content.question);
            const mine = objectives.filter((o) => (o.type === 'visit_zone' && item.zone && o.zone === item.zone) ||
                (o.type === 'answer_question' && slot !== null && o.slot === slot) || o.target === item.id);
            if (next && mine.indexOf(next) >= 0) {
                return 'next';
            }
            return mine.length && mine.every((o) => o.status === 'completed') ? 'done' : 'todo';
        };
    };

    // The next room, made ready while the visitor stands in this one (nextroom.js).
    const roomOfSpawn = (spawnid) => (scenes.find((s) => spawnsOf(s).some((sp) => sp.id === spawnid)) || {}).id || null;
    // What the room kept ahead is lit by while its shaders are built: a scene of its own.
    let aheadlight = null;
    const dropAheadLight = () => {
        if (aheadlight && aheadlight.sheet) {
            aheadlight.sheet.geometry.dispose();
            aheadlight.sheet.material.dispose();
        }
        aheadlight = null;
    };
    const nextroom = createNextRoom({
        build: (id, onerror) => {
            const doc = scenes.find((s) => s.id === id);
            return doc ? buildScene(THREE, doc, Object.assign(roomOptions(), {ahead: true, onLoadError: onerror})) : null;
        },
        prepare: (handle, id) => {
            const doc = scenes.find((s) => s.id === id);
            const env = doc.environment || {};
            const panorama = env.type === 'panorama';
            const lit = new THREE.Scene();
            const {meshes, textures} = drawnWith([handle.root]);
            // The next room's people come only with the visitor: these here are drawn with the same, but for the room's lights.
            const people = drawnWith(peopleIn(current.handle.root)).meshes;
            lit.add(handle.root);
            aheadlight = {scene: lit, root: handle.root, sheet: null};
            if (screensOf(doc).length) {
                // Its text screens are put up only as the visitor comes: a sheet like them stands for them.
                aheadlight.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenMaterial(THREE, new THREE.Texture()));
                meshes.push(aheadlight.sheet);
            }
            const light = () => {
                // Its look now, as startDaylight() draws it: whether there is fog is part of a shader.
                let moodenv = null;
                const look = createDaylight(THREE, {environment: env, group: null, model: null, scene: lit,
                    daylight: config.daylight, since: daySince, reduced: () => reducedMotion(),
                    weather: weatherOf(env, weatherName()), setEnv: (e) => {
                        moodenv = e;
                    }});
                if (look) {
                    look.update();
                }
                lit.environment = look3d.prepareEnvironment(moodenv ? {env: moodenv} : env);
                // How many lamps there are is part of a shader too: one for each thing there that a rule has made shine.
                const lamps = session.standing().filter((effect) => effect.do === 'light' && handle.objectOf(effect.target));
                new Set(lamps.map((effect) => effect.target)).forEach(() => lit.add(new THREE.PointLight()));
            };
            const programs = [];
            const compile = (mesh) => () => {
                const known = new Set(renderer.info.programs);
                look3d.asDrawn(() => {
                    // This mesh alone, without what hangs under it.
                    renderer.compile({traverse: (fn) => fn(mesh), traverseVisible: () => undefined}, camera, lit);
                }, panorama);
                const added = renderer.info.programs.filter((program) => !known.has(program));
                programs.push(...added);
                return added.length ? ENOUGH : '';
            };
            // A picture a frame.
            const picture = () => {
                if (textures.length) {
                    renderer.initTexture(textures.shift());
                }
                return textures.length ? AGAIN : ENOUGH;
            };
            // Without this a shader is built while the page waits for it (nextroom.js).
            const beside = renderer.extensions.has('KHR_parallel_shader_compile');
            return [light].concat(beside ? meshes.concat(people).map(compile) : [], picture, askFinished(programs));
        },
        done: (taken) => {
            if (aheadlight) {
                aheadlight.scene.remove(aheadlight.root);
                if (!taken) {
                    look3d.dropEnvironment();
                    dropAheadLight();
                }
            }
        },
        later: (error) => Log.debug(error),
    });
    // Which room comes next as things stand: a rule's move that waits its seconds, a conversation whose every way on ends
    // in a move there, a door that asks whether to leave, or (not on a phone, whose memory is small) a door come up to.
    const doors = createDoors();
    let endingskey = '';
    let endingsroom = null;
    const roomAhead = () => {
        const move = session.late.move();
        if (move !== null) {
            return roomOfSpawn(move);
        }
        const endings = characters.endings();
        const key = JSON.stringify(endings);
        if (key !== endingskey) {
            endingskey = key;
            const spawn = certainEnd(endings, (id) => session.movesTo(id));
            endingsroom = spawn === null ? null : roomOfSpawn(spawn);
        }
        if (endingsroom) {
            return endingsroom;
        }
        if (asking && asking.scene) {
            return asking.scene;
        }
        return isPhone() || isPanorama() || session.closed ? null : doors.ahead(Array.from(current.handle.items.values())
            .filter((record) => record.kind === 'portal' && record.item.target && isShown(record.group)
                && !session.isObjectLocked(record.item.id))
            .map((record) => ({id: record.item.id, scene: record.item.target.scene,
                at: record.group.getWorldPosition(new THREE.Vector3()).toArray()})),
            walkerFeet());
    };
    let aheadclock = 0;
    const calm = createCalm();
    const tickNextRoom = (dt) => {
        if (switching || fade) {
            return;
        }
        aheadclock += dt;
        const iscalm = calm.step(dt, walkerFeet(), characters.isTalking());
        if (aheadclock >= AHEAD_INTERVAL) {
            aheadclock = 0;
            let id = null;
            try {
                id = roomAhead();
            } catch (error) {
                // Then the room is built as the visitor goes there.
                Log.debug(error);
            }
            nextroom.want(id === sceneid() ? null : id, iscalm);
        }
        if (iscalm) {
            nextroom.step();
        }
    };

    // From a start_again until its room is shown: nothing the old room still does or is asked counts in the new round.
    let restarting = false;
    // Change room (portal or teleport effect), then go to a start point; after(handle), when given, runs once the room
    // shows (an exhibit's inside, or the way back out of it, places the visitor itself). Afresh (start_again): the room is
    // built anew though it is the one shown, and what waits its seconds is of the round that begins.
    const goTo = (targetscene, spawnid, after = null, afresh = false) => {
        if (!targetscene || (targetscene === sceneid() && !afresh)) {
            placeAtSpawn(spawnid);
            director.arrive();
            return Promise.resolve();
        }
        const doc = scenes.find((s) => s.id === targetscene) || insideDocs.get(targetscene);
        // Leaving the room while something waits its seconds (late.js): it is done now. A move among it is the way to go: its
        // rule may fire only once, so dropping it could leave the visitor behind for good.
        if ((!afresh && session.late.leave(!!doc)) || !doc || switching) {
            return switching || Promise.resolve();
        }
        const pending = new Pending('vrroomruntime_builtin/viewer:room');
        if (asking) {
            // A rule moves the visitor on while a portal asks: its question goes with the room.
            asking.close();
        }
        leaveZones();
        panels.close();
        if (xrpanels) {
            xrpanels.close();
        }
        if (xrinput) {
            xrinput.releaseAll();
        }
        unseen.leave();
        const options = roomOptions();
        switching = nextroom.take(doc.id, options.onLoadError).then((ready) => ready || buildScene(THREE, doc, options))
        .then((handle) => {
            if (stopped) {
                handle.dispose();
                return undefined;
            }
            if (avatars) {
                // Move the avatars out before the old room releases everything under it.
                avatars.setRoom(handle.root, doc.id);
                worldsync.resendHeld();
            }
            leaveWorld();
            look3d.leaveRoom();
            // Its shader is held now.
            dropAheadLight();
            current.handle.dispose();
            current = {doc: doc, handle: handle};
            // The new room's world: nothing of the old one, and not ready to drive until the new room has loaded.
            worldsync.enterRoom();
            approaching.stop();
            followRoomMedia(handle);
            handle.enter();
            doors.arrive();
            calm.arrive();
            refreshObstaclesWhenLoaded(handle);
            grabbed.clear();
            scene3.add(handle.root);
            look3d.setRoom(handle, doc);
            startDaylight(handle, doc);
            if (night) {
                night.enter(doc);
            }
            director.arrive();
            unseen.arrive();
            if (!doc.inside) {
                // An exhibit's inside is not one of the activity's rooms: the attempt stays in the room it is in.
                session.setScene(doc.id);
                sceneChanged(doc.id);
            }
            if (avatars) {
                p.live.setLocalMode(xrmode || '3d', doc.id);
            }
            controls.setBounds(handle.environment.bounds);
            buildPads();
            applyLook();
            lying.enter(doc);
            applyState();
            // Its lamps are there from the first picture on: another number of lights means other shaders.
            looks.frame(session.getMeters(), objectOf);
            strikeroom.enter(handle, doc);
            exhibits.holds.dropAll();
            worked.enter(doc);
            heldthings.enter(doc);
            gestures.enter(doc);
            shadows.enter(doc);
            handwork.enter(doc);
            applyRoomKind();
            placeAtSpawn(spawnid);
            if (typeof after === 'function') {
                after(handle);
            }
            if (isPanorama() && (xrmode === 'ar' || xrmode === 'mr') && xr) {
                // A photo is seen from its centre: augmented and mixed reality do not show it.
                xr.exit();
            }
            return getString('scenechanged', 'vrroomruntime_builtin', plainText(doc.name || ''));
        }).then((text) => {
            if (text && !stopped) {
                announce(root, text);
            }
            return undefined;
        }).catch((error) => {
            Log.debug(error);
            if (!stopped) {
                notify(strings.modelfailed, 'warning');
            }
        }).then(() => {
            switching = null;
            pending.resolve();
            return undefined;
        });
        return switching;
    };

    // A start point id anywhere in the activity.
    const goToSpawn = (spawnid) => {
        if (spawnsOf(current.doc).some((s) => s.id === spawnid)) {
            placeAtSpawn(spawnid);
            director.arrive();
            return;
        }
        const target = scenes.find((s) => spawnsOf(s).some((sp) => sp.id === spawnid));
        if (target) {
            goTo(target.id, spawnid);
        }
    };

    /**
     * A rule has started the room again: what is open or under way in the old one ends, and nothing of it counts any more.
     */
    const endRound = () => {
        restarting = true;
        inside.clear();
        enteredrecorded.clear();
        characters.hush();
        ride.reset();
        carry.reset();
        // What was let go of just now is not looked after any more.
        deliveries.reset();
        panels.close();
        if (xrpanels) {
            xrpanels.close();
        }
        if (passedby.has(session)) {
            passedby.get(session).clear();
        }
    };

    /**
     * Begin the new round (start_again): the room of its start point, built afresh.
     *
     * @param {string} spawnid The start point.
     */
    const beginRound = (spawnid) => {
        const target = scenes.find((s) => spawnsOf(s).some((sp) => sp.id === spawnid)) || startScene(config);
        if (insideFrom) {
            insideview.exit();
            insideFrom = null;
        }
        session.takeLanding();
        goTo(target.id, spawnid, null, true).catch((error) => Log.debug(error)).then(() => {
            restarting = false;
            return undefined;
        }).catch(() => undefined);
    };

    // A portal into a room with no way back to this one asks first (portals.js), clicked or walked through.
    let asking = null;
    /**
     * Whether a portal is to ask before it is used: one that is locked, or in a closed attempt, only says so.
     *
     * @param {Object} item The portal.
     * @returns {boolean}
     */
    const leavesForGood = (item) => !!item.target && !session.closed && !session.isObjectLocked(item.id)
        && isOneWay(scenes, session.graph, sceneid(), item.target.scene,
            new Set((session.evaluateLocal().effects || [])
                .filter((e) => e.do === 'teleport' && !e.character).map((e) => String(e.rule))));
    const moveBack = (feet) => {
        if (xrmode === 'vr' && xrinput) {
            xrinput.moveHeadTo(feet, null);
            return true;
        }
        return !xrmode && controls.stepBack(feet);
    };
    const askInHeadset = (texts) => ensureXrPanels().then((created) => (created ? created.ask(texts) : false));
    /**
     * Ask whether to leave this room for good, and go through the portal on a yes.
     *
     * @param {Object} item The portal.
     * @param {number[]|null} back Where "Stay here" puts the visitor (the feet, in front of the portal); null: where they are.
     */
    const askPortal = (item, back) => {
        if (asking) {
            return;
        }
        const handle = current.handle;
        const pending = new Pending('vrroomruntime_builtin/viewer:portal');
        // Overtaken: the room or a teacher has put the visitor somewhere else meanwhile (markPlaced).
        const mine = {close: () => undefined, overtaken: false, scene: item.target.scene};
        asking = mine;
        const kept = !!keycapture && keycapture.captured();
        const names = {from: plainText(current.doc.name || ''),
            to: plainText((scenes.find((s) => s.id === item.target.scene) || {}).name || '')};
        const state = session.getState();
        const left = tasksLeftIn(state.objectives, session.graph, current.doc, item.id, {hidden: state.hidden,
            collected: new Set(session.allEvents().slice(session.roundStart())
                .filter((e) => e.verb === 'interacted').map((e) => String(e.id)))});
        if (!xrmode) {
            // The keys held and the walk under way end here: the dialog has the keyboard now.
            controls.setEnabled(false);
        }
        const text = (key, param) => ({key: key, component: 'vrroomruntime_builtin', param: param});
        getStrings([text('portalleavetitle', names.from), text('portalleavetext', names), text('portalleavego'),
            text('portalleavestay'), text('portalleavetasks', left)]).then(([title, question, yes, no, tasks]) => {
            const texts = {title: title, lines: left ? [question, tasks] : [question], yes: yes, no: no};
            if (stopped || mine.overtaken || handle !== current.handle) {
                return false;
            }
            if (xrmode) {
                // The page, its dialogs with it, cannot be seen in a headset.
                mine.close = () => (xrpanels ? xrpanels.close() : undefined);
                return askInHeadset(texts);
            }
            // Open, it waits for the visitor, not for the page.
            const dialog = askToLeave(texts, canvas, () => pending.resolve());
            mine.close = dialog.close;
            return dialog.answer;
        }).catch((error) => {
            Log.debug(error);
            return false;
        }).then((yes) => {
            asking = null;
            pending.resolve();
            if (stopped) {
                return undefined;
            }
            if (!xrmode) {
                controls.setEnabled(true);
                canvas.focus({preventScroll: true});
                if (kept && !keycapture.captured()) {
                    // A click on the dialog, outside the room, let go of the keyboard.
                    keycapture.capture();
                }
            }
            if (mine.overtaken || handle !== current.handle) {
                return undefined;
            }
            if (yes) {
                activate(item, true);
            } else if (yes === null) {
                // No answer (a headset's panel closed, or another opened): the visitor stays where they are now.
                portalwalk.stay(item.id, false);
            } else {
                portalwalk.stay(item.id, !!back && moveBack(back));
            }
            return undefined;
        }).catch((error) => Log.debug(error));
    };

    // The question's words are here before they are needed: one that cannot be fetched then would be a door that does nothing.
    getStrings(['portalleavetitle', 'portalleavetext', 'portalleavego', 'portalleavestay', 'portalleavetasks']
        .map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).catch((error) => Log.debug(error));

    // Activate an interactable: interacted statement, then its panel, room change or media (sure: a portal has asked).
    // eslint-disable-next-line complexity
    const activate = (item, sure = false) => {
        if (!item || switching || restarting) {
            return;
        }
        if (item.kind === 'portal' && characters.tour.asks()) {
            // A guide's opening question first.
            return;
        }
        if (item.kind === 'portal' && !sure && leavesForGood(item)) {
            askPortal(item, null);
            return;
        }
        if (item.kind === 'orb') {
            // A group talk orb: no statement, no panel; the person menu offers its talk (orbtalk.js).
            if (personview) {
                personview.touchOrb(item);
            }
            return;
        }
        let hotspot = item.kind === 'hotspot' ? item : null;
        if (item.opens) {
            const target = findItem(item.opens);
            if (target && target.kind === 'hotspot') {
                hotspot = target;
            }
        }
        if (item.handle && worked && worked.click(item.id)) {
            return;
        }
        if (item.kind !== 'canvas' && handwork && handwork.activate(item)) {
            return;
        }
        const eventid = item.opens ? item.opens : item.id;
        if (hotspot && hotspot.zone && session.isZoneLocked(hotspot.zone)) {
            if (!session.lockedAnswered('interacted', 'object', eventid, sceneid())) {
                showLocked(hotspot.zone);
            }
            return;
        }
        const status = session.record('interacted', 'object', eventid, sceneid());
        if (status === 'locked') {
            showLocked(eventid);
            return;
        }
        if (status === 'closed') {
            return;
        }
        if (item.kind === 'portal') {
            const target = item.target && typeof item.target === 'object' ? item.target : {};
            goTo(target.scene, target.spawn);
            return;
        }
        if (item.kind === 'media') {
            toggleMedia(item.id);
        }
        if (item.kind === 'canvas' && handwork) {
            handwork.activate(item);
        }
        if (hotspot) {
            openHotspot(hotspot);
        }
        if (hotspot && hotspot.zone && !confirmZone(hotspot.zone) && !inside.has(hotspot.zone) && zoneOpen(hotspot.zone)) {
            // The click (tap, trigger) on a station counts as its visit, also from outside its zone.
            session.record('interacted', 'zone', hotspot.zone, sceneid());
        }
    };

    // What the walker cannot pass through: the environment (walls, an uploaded room), props and 3D models.
    // Hotspot markers, labels, images and grabbable objects stay walk-through. Rebuilt when the room,
    // its loaded models or the shown/hidden state change.
    let obstaclecache = null;
    const obstacleMeshes = () => {
        const handle = current.handle;
        if (obstaclecache && obstaclecache.handle === handle && obstaclecache.version === obstacleversion) {
            return obstaclecache.list;
        }
        const list = [];
        // In a room with a ride: the props and the rides, which one meets with the whole body, not with a line: nobody slips
        // past a barrier into the water. Every other room, and its own furniture, stays as it was.
        const wide = [];
        const isRide = (item) => !!item && item.kind === 'model' && !!item.line;
        const hasRide = Array.from(handle.items.values()).some((record) => isRide(record.item));
        const add = (object, iswide = false) => {
            if (object) {
                object.traverseVisible((node) => {
                    if (node.isMesh) {
                        list.push(node);
                        if (iswide && hasRide && !isDecal(node)) {
                            wide.push(node);
                        }
                    }
                });
            }
        };
        // A 360° photo is no wall: there is no walking in it anyway.
        if (handle.environment && !handle.environment.panorama) {
            add(handle.environment.group);
        }
        // Things that fall and are pushed (physics.js) are no walls: the walker's body pushes them instead.
        const moves = (thing) => !!(thing && thing.physics && thing.physics.body !== 'fixed');
        handle.props.forEach((record) => {
            if (!moves(record.prop)) {
                add(record.mesh, true);
            }
        });
        handle.items.forEach((record) => {
            // (What lies on another thing goes where that goes: no wall either.)
            if (record.kind === 'model' && !moves(record.item) && !record.item.with
                    && !(record.item.line && isUnderWay(record.item.id))) {
                add(record.group, isRide(record.item));
            }
        });
        obstaclecache = {handle: handle, version: obstacleversion, list: list, wide: wide};
        return list;
    };
    const wideMeshes = () => {
        obstacleMeshes();
        return obstaclecache.wide;
    };
    // What nobody walks through: those, and the place each solid exhibit takes up.
    let walkcache = {from: null, list: []};
    const walkMeshes = () => {
        const from = obstacleMeshes();
        if (walkcache.from !== from) {
            walkcache = {from: from, list: from.concat(standsOf(THREE, current.handle.items.values()))};
        }
        return walkcache.list;
    };
    refreshObstaclesWhenLoaded(current.handle);
    // The room's own meshes (its environment), apart from what a teacher added.
    let roomcache = null;
    const roomMeshes = () => {
        const handle = current.handle;
        if (roomcache && roomcache.handle === handle && roomcache.version === obstacleversion) {
            return roomcache.set;
        }
        const set = new Set();
        if (handle.environment && handle.environment.group) {
            handle.environment.group.traverse((node) => {
                if (node.isMesh) {
                    set.add(node);
                }
            });
        }
        roomcache = {handle: handle, version: obstacleversion, set: set};
        return set;
    };

    // Station markers are posts the walker stops in front of (not in a 360° photo, where nobody walks).
    let postcache = null;
    // Where the characters stand (characters.js, made later), as posts.
    let characterPosts = () => [];
    // The seats the room's characters sit on: name → character's name (characters.seats()).
    let characterSeats = () => new Map();
    // Where the room's characters are, [[x, z], ...] (to keep clear of, as of the others).
    const characterSpots = () => characterPosts().map((q) => [q.x, q.z]);
    const stationPosts = () => {
        const handle = current.handle;
        if (postcache && postcache.handle === handle && postcache.version === obstacleversion) {
            return postcache.list;
        }
        const list = [];
        const where = new THREE.Vector3();
        if (!isPanorama()) {
            handle.root.updateMatrixWorld(true);
            handle.items.forEach((record) => {
                if (record.badgecanvas && record.sphere && isShown(record.group)) {
                    record.sphere.getWorldPosition(where);
                    list.push({x: where.x, z: where.z, r: POST_RADIUS, y0: where.y - 2.2, y1: where.y + 0.4});
                }
            });
            // Characters stand in the way too (the walker stops at them, paths go round).
            list.push(...characterPosts());
        }
        postcache = {handle: handle, version: obstacleversion, list: list};
        return list;
    };

    // The walk mesh of the current room, or null: the flat floor at y = 0.
    const currentWalk = () => {
        const env = current.handle.environment;
        return env && !env.panorama && env.walk && !(xrmode === 'ar' || xrmode === 'mr') ? env.walk : null;
    };

    // A short fade to black and back around a jump. The veil hangs just in front of the camera the room is drawn from
    // (fadeveil.js: a cut scene's too).
    const veil = createFadeVeil(THREE, camera);
    // Dark at the edge of the view while a ride carries the visitor in a headset (on a screen the page draws it).
    const rim = createComfortRim(THREE, camera);
    let incarriage = false;
    let fade = null;
    /**
     * Fade out, run move, fade in.
     *
     * @param {Function} move Called when the view is black.
     * @param {number} [length] Seconds each way (FADE_TIME when not given).
     */
    const fadeAround = (move, length = FADE_TIME) => {
        if (fade) {
            return;
        }
        fade = {time: 0, move: move, moved: false, length: length};
    };
    /**
     * Advance the fade.
     *
     * @param {number} dt Seconds.
     */
    const updateFade = (dt) => {
        if (!fade) {
            return;
        }
        fade.time += Math.min(0.1, Math.max(0, dt));
        if (!fade.moved && fade.time >= fade.length) {
            fade.moved = true;
            try {
                fade.move();
            } catch (error) {
                Log.debug(error);
            }
        }
        const t = fade.time / fade.length;
        veil.opacity(t <= 1 ? t : Math.max(0, 2 - t));
        if (t >= 2) {
            fade = null;
            veil.opacity(0);
        }
    };
    // How a programmatic move on the screen decides between a glide and a fade (arrival.js travel).
    const travelOptions = {feet: () => controls.getPosition(), blockers: () => walkMeshes()};
    /**
     * Jump to a floor point of the current room (desktop: the controls; VR: the rig) with a short fade.
     *
     * @param {number[]} position [x, y, z]
     * @param {number|null} yaw Degrees, or null to keep the facing.
     * @param {boolean} [own] The visitor chose the place (a clicked floor): ownMoved() after it.
     */
    const jumpTo = (position, yaw, own = false) => {
        if (switching || (xrmode && xrmode !== 'vr')) {
            return;
        }
        if (!xrmode) {
            // On the screen the camera glides there when the way is clear on one floor, else it fades
            // out and in (arrival.js travel); in a headset it fades.
            director.travel(() => {
                const chest = walkerChest();
                const feet = walkerFeet();
                controls.teleport(position, yaw);
                if (own) {
                    ownMoved();
                    portalwalk.jumped(chest, feet);
                }
            }, travelOptions);
            return;
        }
        fadeAround(() => {
            const chest = walkerChest();
            const feet = walkerFeet();
            if (xrmode === 'vr' && xrinput) {
                xrinput.moveHeadTo(position, yaw);
                markPlaced(position);
            } else if (!xrmode) {
                controls.teleport(position, yaw);
            }
            if (own) {
                ownMoved();
                portalwalk.jumped(chest, feet);
            }
        });
    };

    // Link pads: marked floor spots of a pack room that teleport to another part of its walk mesh
    // (the environment's links: {from, to, yaw}). Rebuilt with each room.
    const padgeometry = new THREE.RingGeometry(PAD_RADIUS * 0.75, PAD_RADIUS, 40).rotateX(-Math.PI / 2);
    const paddiscgeometry = new THREE.CircleGeometry(PAD_RADIUS * 0.75, 40).rotateX(-Math.PI / 2);
    let pads = [];
    let padroom = null;
    const clearPads = () => {
        pads.forEach((pad) => {
            if (pad.group.parent) {
                pad.group.parent.remove(pad.group);
            }
            pad.ring.material.dispose();
            pad.disc.material.dispose();
            if (pad.label) {
                pad.label.material.map.dispose();
                pad.label.material.dispose();
            }
        });
        pads = [];
    };
    /**
     * A text label sprite for a pad.
     *
     * @param {string} text Plain text.
     * @returns {Object} THREE.Sprite
     */
    const padLabel = (text) => {
        const canvas2d = document.createElement('canvas');
        canvas2d.width = 512;
        canvas2d.height = 96;
        const context = canvas2d.getContext('2d');
        if (context) {
            context.fillStyle = 'rgba(16, 24, 40, 0.75)';
            context.fillRect(0, 0, canvas2d.width, canvas2d.height);
            context.fillStyle = '#ffffff';
            context.font = '44px sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(text, canvas2d.width / 2, canvas2d.height / 2, canvas2d.width - 24);
        }
        const texture = new THREE.CanvasTexture(canvas2d);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthWrite: false}));
        sprite.scale.set(1.2, 0.225, 1);
        sprite.position.set(0, 1.1, 0);
        return sprite;
    };
    const buildPads = () => {
        clearPads();
        const env = current.doc.environment || {};
        const handle = current.handle;
        padroom = handle;
        const links = env.type === 'pack' && Array.isArray(env.links) && handle.environment && handle.environment.walk
            ? env.links : [];
        const levels = Array.isArray(env.levels) ? env.levels : [];
        links.forEach((link) => {
            if (!link || !Array.isArray(link.from) || !Array.isArray(link.to)) {
                return;
            }
            const from = vec3(link.from, [0, 0, 0]);
            const to = vec3(link.to, [0, 0, 0]);
            const group = new THREE.Group();
            group.name = 'vrroom-link';
            group.position.set(from[0], from[1] + 0.02, from[2]);
            const ring = new THREE.Mesh(padgeometry, new THREE.MeshBasicMaterial({
                color: 0x6ea8fe, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
            }));
            const disc = new THREE.Mesh(paddiscgeometry, new THREE.MeshBasicMaterial({
                color: 0x6ea8fe, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false,
            }));
            group.add(ring);
            group.add(disc);
            handle.root.add(group);
            const pad = {group: group, ring: ring, disc: disc, label: null, from: from, to: to,
                yaw: Number.isFinite(Number(link.yaw)) ? Number(link.yaw) : null};
            ring.userData.vrroomPad = pad;
            disc.userData.vrroomPad = pad;
            pads.push(pad);
            // The label names the level the pad leads to (the level whose floor is nearest the target).
            let level = null;
            levels.forEach((l) => {
                if (l && Number.isFinite(Number(l.y)) &&
                        (!level || Math.abs(Number(l.y) - to[1]) < Math.abs(Number(level.y) - to[1]))) {
                    level = l;
                }
            });
            const text = level && level.name
                ? getString('linkto', 'vrroomruntime_builtin', plainText(String(level.name)))
                : getString('linkpad', 'vrroomruntime_builtin');
            text.then((label) => {
                if (padroom === handle && pads.includes(pad)) {
                    pad.label = padLabel(label);
                    group.add(pad.label);
                    ring.name = label;
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        });
    };
    const padOf = (object) => {
        let o = object;
        while (o) {
            if (o.userData && o.userData.vrroomPad) {
                return o.userData.vrroomPad;
            }
            o = o.parent;
        }
        return null;
    };
    const meetsPad = (ndc) => {
        if (!pads.length) {
            return null;
        }
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        raycaster.far = REACH * 3;
        const hit = raycaster.intersectObjects(pads.map((pad) => pad.disc), false)[0];
        raycaster.far = Infinity;
        return hit ? {pad: padOf(hit.object), distance: hit.distance} : null;
    };
    const pickPad = (ndc) => {
        const met = meetsPad(ndc);
        return met ? met.pad : null;
    };
    const padUnderfoot = () => {
        const position = controls.getPosition();
        return pads.find((pad) => Math.hypot(position[0] - pad.from[0], position[2] - pad.from[2]) <= PAD_RADIUS &&
            Math.abs(position[1] - pad.from[1]) < 1) || null;
    };
    const usePad = (pad) => {
        if (characters.tour.asks()) {
            return;
        }
        // The far end in a zone closed to the visitor now: refused with the rule's words (houserules.js refuses()).
        if (houserules.refuses(pad.to.slice())) {
            return;
        }
        jumpTo(pad.to.slice(), pad.yaw);
    };
    buildPads();

    // A click on a station far away (its marker or its content): walk to its viewing spot, 1.7 m in
    // front of the content facing it (controls.walkToView), and open it there.
    const approaching = createApproach({isRoom: (handle) => handle === current.handle && !switching,
        // (The controls are made further down.)
        controls: {isWalking: () => controls.isWalking(), isTurning: () => controls.isTurning(),
            inView: (view) => controls.inView(view)},
        open: (item) => activate(item)});
    /**
     * The station a clicked interactable belongs to: itself (a marker) or the one it opens (content).
     *
     * @param {Object} item The interactable.
     * @returns {Object|null} the hotspot item
     */
    const stationOfItem = (item) => {
        if (item.kind === 'hotspot') {
            return item;
        }
        const target = item.opens ? findItem(item.opens) : null;
        return target && target.kind === 'hotspot' ? target : null;
    };
    /**
     * Open a clicked interactable: a station far away is walked up to first (walking only, not in a
     * photo or XR); everything else opens at once.
     *
     * @param {Object} item The interactable.
     */
    const approach = (item) => {
        const station = stationOfItem(item);
        const record = station ? current.handle.items.get(station.id) : null;
        if (!station || !record || !record.sphere || isPanorama() || xrmode || carriedAlong()
                || controls.getMovement() !== 'walk') {
            activate(item);
            return;
        }
        const view = stationView(THREE, current.doc, current.handle, station);
        const marker = record.sphere.getWorldPosition(new THREE.Vector3());
        const here = controls.getPosition();
        // Near the marker, or already looking at it from a viewing distance: open it at once.
        if (!view || Math.hypot(marker.x - here[0], marker.z - here[2]) <= APPROACH_NEAR || controls.inView(view)) {
            activate(item);
            return;
        }
        if (!controls.walkToView(view, {})) {
            activate(item);
            return;
        }
        approaching.begin(item, current.handle, view);
    };
    /**
     * A clicked floor point right at a station (controls retarget): the station's view, so the walk
     * ends at its viewing spot rather than at the marker.
     *
     * @param {number[]} point [x, y, z]
     * @returns {Object|null}
     */
    const retargetClick = (point) => (isPanorama() || xrmode ? null : viewNear(THREE, current.doc, current.handle, point));

    // The way out of an escape room: the door fades away, the light comes up and a door sound plays.
    let celebration = null;
    /**
     * Start the way out: fade the exit door (the props and models named as the completed objectives'
     * targets, and the template's exit door p-exit) and bring the lights up.
     *
     * @param {Object[]} objectives The objectives just completed.
     * @returns {Promise} Resolved when it is over (about CELEBRATE_TIME).
     */
    const celebrate = (objectives) => {
        if (celebration) {
            return celebration.promise;
        }
        playDoor();
        const ids = new Set(['p-exit']);
        (objectives || []).forEach((o) => {
            if (o && o.target) {
                ids.add(o.target);
            }
        });
        const materials = new Set();
        const fading = [];
        const collect = (object) => {
            fading.push(object);
            object.traverse((node) => (Array.isArray(node.material) ? node.material : [node.material]).forEach((m) => {
                if (m && !materials.has(m)) {
                    materials.add(m);
                }
            }));
        };
        current.handle.props.forEach((record, id) => (ids.has(id) && record.mesh ? collect(record.mesh) : null));
        current.handle.items.forEach((record, id) => (ids.has(id) && record.kind !== 'hotspot' ? collect(record.group) : null));
        const lights = [];
        scene3.traverse((node) => {
            if (node.isLight) {
                lights.push({light: node, base: node.intensity, gain: node.isAmbientLight || node.isHemisphereLight ? 1.8 : 1.3});
            }
        });
        const fades = Array.from(materials).map((m) => ({material: m, base: m.opacity, transparent: m.transparent}));
        fades.forEach((f) => {
            f.material.transparent = true;
            f.material.needsUpdate = true;
        });
        const exposure = renderer.toneMappingExposure;
        let finished = null;
        const promise = new Promise((resolve) => {
            finished = resolve;
        });
        celebration = {time: 0, fading: fading, fades: fades, lights: lights, exposure: exposure, resolve: finished,
            promise: promise};
        return promise;
    };
    /**
     * Advance the way out.
     *
     * @param {number} dt Seconds.
     */
    const updateCelebration = (dt) => {
        if (!celebration || celebration.over) {
            return;
        }
        celebration.time += Math.min(0.1, Math.max(0, dt));
        const t = Math.min(1, celebration.time / CELEBRATE_TIME);
        // Ease out: quick at first, settling at the end.
        const e = 1 - (1 - t) * (1 - t);
        celebration.fades.forEach((f) => {
            f.material.opacity = f.base * (1 - e);
        });
        celebration.lights.forEach((l) => {
            l.light.intensity = l.base * (1 + (l.gain - 1) * e);
        });
        renderer.toneMappingExposure = celebration.exposure * (1 + 0.3 * e);
        if (t >= 1) {
            celebration.over = true;
            celebration.fading.forEach((object) => {
                object.visible = false;
            });
            obstacleversion++;
            celebration.resolve();
        }
    };

    // Carry and show (DESIGN-carry-and-show §4): the things carried, made with the room's announcer below; I opens them
    // when nothing held in the hands takes the key (carry.js turns a held thing with I).
    let inventory = null;

    // Controls (desktop and touch) move the rig.
    const showStairHint = stairHint(stage, canvas);
    // Where the room itself last put the visitor (Home, a level jump, a teleport action or pad, a test visit, the
    // arrival): houserules.js takes no strike for a zone they are found in there, as a student is never punished for
    // what the room did (IDEAS 2026-12-15). Every move the room makes goes through controls.teleport (wrapped below),
    // in a headset through xrinput.moveHeadTo (marked at each such call). A move whose place the visitor chose (a
    // clicked floor out of walking reach, the pointer teleport in a headset, a jump while following someone) is their
    // own: ownMoved() ends the excuse and counts a closed zone they stand in as walked into. A new array for each move.
    let roomplaced = null;
    // Walking through a portal (portals.js), as clicking it.
    const walkerFeet = () => {
        if (xrmode) {
            const head = camera.getWorldPosition(new THREE.Vector3());
            return [head.x, rig.position.y, head.z];
        }
        return controls.getPosition();
    };
    const walkerChest = () => {
        if (!xrmode) {
            const feet = controls.getPosition();
            return [feet[0], feet[1] + CHEST, feet[2]];
        }
        if (xrmode !== 'vr' && !(xrmode === 'mr' && placed)) {
            return null;
        }
        const head = camera.getWorldPosition(new THREE.Vector3());
        return [head.x, head.y - (EYE - CHEST), head.z];
    };
    // A walk the room or its things start (to a seat, a station, a person followed, "Take me there") goes past a portal on
    // its way, not through it; the visitor's own keys, stick, and clicks on the floor go through. True while one is started
    // and until it ends: a walk with no way there is a jump made at once.
    let ledwalk = false;
    const isOpenBetween = createOpenBetween(THREE, () => obstacleMeshes(), () => stationPosts());
    const portalwalk = createPortalWalk({
        portals: () => (isPanorama() ? [] : Array.from(current.handle.items.values())
            .filter((record) => record.kind === 'portal' && isShown(record.group))
            .map((record) => ({id: record.item.id, item: record.item, group: record.group}))),
        body: walkerChest,
        feet: walkerFeet,
        toLocal: (portal, point) => {
            portal.group.updateWorldMatrix(true, false);
            return portal.group.worldToLocal(new THREE.Vector3(...point)).toArray();
        },
        toWorld: (portal, point) => {
            portal.group.updateWorldMatrix(true, false);
            return portal.group.localToWorld(new THREE.Vector3(...point)).toArray();
        },
        want: () => controls.takeWanted(),
        open: isOpenBetween,
        blocked: () => {
            return !!switching || !!asking || !!fade || !!followed || ledwalk || carriedAlong() || seats.current() > 0
                || cutscene.playing() || panels.isOpen() || !!(xrmode && xrpanels && xrpanels.isOpen() && !xrpanels.isMessage())
                || !!document.querySelector('.modal.show');
        },
        through: (portal, back) => {
            const item = findItem(portal.id);
            if (item && leavesForGood(item)) {
                askPortal(item, back);
            } else {
                activate(item, true);
            }
        },
    });
    const markPlaced = (position) => {
        portalwalk.placed();
        if (asking) {
            asking.overtaken = true;
            asking.close();
        }
        roomplaced = Array.isArray(position) && position.length >= 3
            ? [Number(position[0]), Number(position[1]), Number(position[2])] : null;
    };
    /**
     * The live peers in this room, for the walker to keep clear of: a peer's drawn head (getPeerPositions3D(), already
     * smoothed) on the floor under it (a seated, short or tall avatar's head is not an eye's height above their feet).
     * Someone sitting on a seat is a smaller space round the seat (SEATED_SPACE), so aisles between seats stay open.
     *
     * @returns {number[][]} [[x, y, z, r?], ...]
     */
    // The others a little ahead along their way (controls createPeerLead): they are drawn behind where they are.
    const peerLead = createPeerLead();
    const peerFeet = () => {
        if (!avatars || typeof avatars.getPeerPositions3D !== 'function') {
            return [];
        }
        const taken = typeof avatars.getPeerSeats === 'function' ? Array.from(avatars.getPeerSeats()) : [];
        const seated = taken.map((number) => seats.seatOf(number)).filter((seat) => seat && seat.position);
        return avatars.getPeerPositions3D().map((h) => {
            const seat = seated.find((one) => Math.hypot(one.position[0] - h[0], one.position[2] - h[2]) < SEATED_NEAR);
            if (seat) {
                return [seat.position[0], seat.floor, seat.position[2], SEATED_SPACE];
            }
            const floor = controls.floorAt(h[0], h[2], h[1] - EYE);
            return [h[0], Number.isFinite(floor) ? floor : h[1] - EYE, h[2]];
        });
    };
    /**
     * 1 to 9: the buttons for what one can do here, in their order.
     *
     * @param {KeyboardEvent} e
     * @returns {boolean} Whether there is one
     */
    const actionKey = (e) => {
        const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
        const used = !!digit && !!actionbar && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey
            && actionbar.press(Number(digit[1]));
        if (used) {
            e.preventDefault();
        }
        return used;
    };
    /**
     * A click on what lies on another thing: before one takes that thing, or puts it down there.
     *
     * @param {Object} ndc
     * @returns {boolean} Whether there was something
     */
    const clickLying = (ndc) => {
        const top = lying.any() ? pick(ndc, Infinity) : null;
        const below = top ? lying.on(top.id) : null;
        if (!below) {
            return false;
        }
        if (carry.holds().some((hold) => hold.key.split('#')[0] === below)) {
            activate(top);
        } else {
            approach(top);
        }
        return true;
    };
    const controls = attach(camera, canvas, {
        obstacles: walkMeshes,
        wide: wideMeshes,
        // X, Backspace, P, V, the turn and hold keys carry things (carry.js); only on the canvas, never in a field.
        pageKeys: () => screens.usesPageKeys(),
        onKey: (e) => letGoHelp(e) || ride.key(e) || (e.code === 'KeyX' && !e.repeat && linerides.getOff()) || carry.key(e)
            || actionKey(e) || (!!pointer && pointer.key(e))
            || (!!inventory && inventory.key(e)),
        // While a thing is held: a right-button or Shift drag turns it, the wheel holds it nearer or further.
        holding: () => carry.holdingInView(),
        onDragTurn: (dx, dy) => carry.dragTurn(dx, dy),
        onWheel: (e) => carry.wheel(e),
        // A mouse or touch drag that starts on a rod lying on a table slides it there (carry.js); a click picks it up.
        // One that starts on a canvas paints there (handwork.js).
        canSlide: (ndc) => (!!handwork && handwork.canSlide(ndc)) || carry.canSlide(ndc),
        onSlideStart: (ndc) => (handwork && handwork.canSlide(ndc) ? handwork.slideStart(ndc) : carry.slideStart(ndc)),
        onSlide: (ndc) => (handwork && handwork.sliding() ? handwork.slideTo(ndc) : carry.slideTo(ndc)),
        onSlideEnd: () => (handwork && handwork.sliding() ? handwork.slideEnd() : carry.slideEnd()),
        // A teleport (a seat, "Bring everyone here", a test hook) ends the opening sweep: the view shows the new place.
        onTeleport: () => director.cut(),
        // Scripted characters are posts (stationPosts); live peers are people the walker keeps clear of (peerFeet()).
        people: () => peerLead(peerFeet(), performance.now() / 1000),
        posts: stationPosts,
        // A pack room's walk mesh already cut back from the room's own geometry ('walkclear').
        walkclear: () => Number((current.doc.environment || {}).walkclear) || 0,
        isRoom: (mesh) => roomMeshes().has(mesh),
        covered: (mesh) => Number((current.doc.environment || {}).walkclear) > 0 && roomMeshes().has(mesh)
            && (mesh.geometry.index || mesh.geometry.attributes.position).count > LARGE_PIECE,
        bounds: current.handle.environment.bounds,
        eyeHeight: EYE,
        rig: rig,
        stick: region(root, 'vrroom-stick'),
        // The walk mesh of a pack room that has one (floors, stairs, upper levels); none elsewhere.
        walkmesh: () => currentWalk(),
        onJump: (position, yaw) => jumpTo(position, Number.isFinite(yaw) ? yaw : null, true),
        retarget: (point) => retargetClick(point),
        // Staircases: the room's declared flights (else controls finds them in the walk mesh), the pointer's hint
        // over one, and the announcement of a walk up or down.
        stairs: () => (current.doc.environment && Array.isArray(current.doc.environment.stairs)
            ? current.doc.environment.stairs : null),
        onStairHover: (dir, x, y) => showStairHint(dir, x, y),
        onStairs: (dir) => {
            getString(dir === 'up' ? 'stairsup' : 'stairsdown', 'vrroomruntime_builtin').then((text) => announce(root, text))
                .catch((e) => Log.debug(e));
        },
        onClick: (ndc) => { // eslint-disable-line complexity
            // Whatever walk was under way, the next one is the visitor's own.
            ledwalk = false;
            leadfollow.stop();
            characters.stay();
            if (clickLying(ndc)) {
                return true;
            }
            // Getting on or off a thing ridden (ride.js), then picking up, putting down (physics): before the room's
            // things, so a carried thing goes where clicked.
            if ((!carriedAlong() && ride.click(ndc)) || carry.click(ndc)) {
                return true;
            }
            // A poke on another person's seated avatar comes before the characters (who talk first: characters.js).
            if ((hands && hands.click(ndc)) || slides.click(ndc) || screens.click(ndc) || exhibits.click(ndc)
                    || (poke && poke.click(ndc)) || characters.click(ndc) || lineAt(ndc)) {
                return true;
            }
            if (handwork && handwork.click(ndc, (objects) => metFirst(ndc, objects))) {
                return true;
            }
            const pad = carriedAlong() ? null : pickPad(ndc);
            if (pad) {
                usePad(pad);
                return true;
            }
            const item = pick(ndc, Infinity);
            if (item) {
                approach(item);
                return true;
            }
            // A seat (after the room's things, so a station next to a chair stays the station).
            if (!carriedAlong() && seats.click(ndc)) {
                return true;
            }
            // Nothing there: a small thing a finger has just missed.
            const small = pickNear(ndc);
            if (small) {
                approach(small);
                return true;
            }
            return exhibits.clickOutline(ndc);
        },
        onActivate: (back) => { // eslint-disable-line complexity
            const middle = middleOf(camera);
            if (slides.click(middle) || screens.click(middle)) {
                return;
            }
            const reach = isPanorama() ? PANORAMA_REACH : REACH;
            const target = keyTarget();
            const item = target && target.item ? target.item : null;
            // (One in the middle of the view is met by its own parts too, where no thing of the room is.)
            if ((!target || (target.middle && !target.same)) && exhibits.activate(middle, item, reach)) {
                return;
            }
            if (item && item.handle && worked && worked.click(item.id, back ? -1 : 1)) {
                return;
            }
            if (item) {
                if (!linerides.click(item.id) && !(item.kind === 'exhibit' && exhibits.activateItem(item.id))) {
                    activate(item);
                }
                return;
            }
            if (target && characters.talkTo(target.person)) {
                return;
            }
            if (characters.activate() || (!carriedAlong() && seats.click(middle)) || linerides.enter()) {
                return;
            }
            // Enter inside a station's zone counts as its visit.
            const waiting = Array.from(awaiting)[0];
            if (waiting && confirmZone(waiting)) {
                return;
            }
            // Enter on a link pad, or looking at one, takes it.
            const pad = padUnderfoot() || pickPad(middle);
            if (pad) {
                usePad(pad);
                return;
            }
            // Nothing else: who walks with the visitor.
            characters.activate(true);
        },
        onTouch: () => stage.classList.add('vrroom-touch'),
        onZoom: (factor) => zoomBy(factor),
        onHome: (landing) => goHome(landing === true),
        onMovement: (state, pace) => showMovement(state, pace),
        onPaceChosen: (pace) => rememberPace(pace),
        flyUp: stage.querySelector('[data-action="vrroom-fly-up"]'),
        flyDown: stage.querySelector('[data-action="vrroom-fly-down"]'),
    });
    ['walkToGoal', 'walkToView'].forEach((name) => {
        const walkBy = controls[name];
        controls[name] = (...how) => {
            if (carriedAlong()) {
                // Carried by a guide: what is clicked opens where one is.
                return false;
            }
            ledwalk = true;
            const started = walkBy(...how);
            ledwalk = controls.isWalking();
            return started;
        };
    });
    const teleportBy = controls.teleport;
    controls.teleport = (position, yaw) => {
        const result = teleportBy(position, yaw);
        markPlaced(controls.getPosition());
        return result;
    };

    // A touch screen (a phone or a tablet) shows the stick, and the fly buttons beside it while flying,
    // from the start, not only after the first touch.
    const touchscreen = () => {
        try {
            const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
            return coarse || (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768);
        } catch (e) {
            return false;
        }
    };
    if (touchscreen()) {
        stage.classList.add('vrroom-touch');
    }

    // Guidance on the floor (guide3d.js): the path of a click-to-walk, the way to the next station after
    // standing still a while, and "take me there" from the progress panel.
    const guide = createGuide(THREE, {
        parent: scene3,
        controls: controls,
        element: stage,
        active: () => !xrmode && !isPanorama() && !panels.isOpen(),
        nextTarget: (vector) => (typeof current.handle.stationPosition === 'function'
            ? current.handle.stationPosition('next', vector) : null),
        room: () => ({doc: current.doc, handle: current.handle}),
    });
    // The stick fades while a path shows on the floor (a walk on its way, or the guide's chevrons when
    // guide3d tells: isShowing()), so it never hides the way.
    let pathshown = false;
    const showPathShown = () => {
        const chevrons = typeof guide.isShowing === 'function' && !!guide.isShowing();
        const on = !xrmode && (controls.getRoute() !== null || chevrons);
        if (on !== pathshown) {
            pathshown = on;
            stage.classList.toggle('vrroom-pathshown', on);
        }
    };

    // Movement (0.2.6): walk always; run, fly (walls stop the flier) and fly through walls (noclip) as the activity allows.
    controls.setAllowedPaces(movementAllowed(p.config));
    // The pace the visitor chose (walk, run, fly or noclip), kept as their preference mod_vrroom_movement for every VR
    // room: run from the start, and fly again on arriving at a start point (placeAtSpawn); one the activity does not
    // allow becomes the nearest it does (controls nearestPace()).
    const PACES = ['walk', 'run', 'fly', 'noclip'];
    let chosenpace = savedPace(config.look);
    /**
     * Remember the visitor's choice of pace (a guest's is kept for this page only).
     *
     * @param {string} pace 'walk', 'run', 'fly' or 'noclip'.
     */
    const rememberPace = (pace) => {
        if (!PACES.includes(pace) || pace === chosenpace) {
            return;
        }
        chosenpace = pace;
        Promise.resolve(setUserPreference('mod_vrroom_movement', pace)).catch((error) => Log.debug(error));
    };
    chosenPace = () => chosenpace;
    /** After arriving at a start point on the screen: back to the chosen pace (taking off again for fly). */
    resumePace = () => {
        if (!isPanorama() && controls.getPace() !== controls.nearestPace(chosenpace)) {
            controls.setPace(chosenpace);
        }
    };
    const flytoggle = stage.querySelector('[data-action="vrroom-fly-toggle"]');
    const flyPart = (name) => (flytoggle ? flytoggle.querySelector(`[data-region="${name}"]`) : null);
    const flystate = flyPart('vrroom-fly-state');
    const flyaction = flyPart('vrroom-fly-action');
    const flypad = region(root, 'vrroom-fly-pad');
    let flyhintshown = false;
    let flyhint = null;
    const STATEWORDS = {walk: 'movewalk', run: 'moverun', fly: 'movefly', noclip: 'movenoclip'};
    const ACTIONWORDS = {walk: 'movetowalk', run: 'movetorun', fly: 'movetofly', noclip: 'movetonoclip'};
    /**
     * The first switch to flying in this page: a short tip in the stage (keys, or the touch buttons), and how to land
     * when flying through walls.
     *
     * @param {string} state 'fly' or 'noclip'.
     */
    const showFlyHint = (state) => {
        if (flyhintshown) {
            return;
        }
        flyhintshown = true;
        const touch = stage.classList.contains('vrroom-touch');
        const lines = [touch ? 'flyhinttouch' : 'flyhintdesktop'];
        if (state === 'noclip') {
            lines.push(touch ? 'flyhintmoretouch' : 'flyhintmore');
        }
        lines.push('flyhintclose');
        getStrings(lines.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((texts) => {
            const closelabel = texts.pop();
            // Two lines near the bottom of the room; it goes by itself after a few seconds.
            flyhint = showStageNotice(root, texts, {key: 'flyhint', level: 'info', timeout: FLY_HINT_TIME,
                closelabel: closelabel});
            return undefined;
        }).catch((error) => Log.debug(error));
    };
    /**
     * Show the movement state and the pace: the HUD button (the pace's word, or "Fly through walls"; its accessible name
     * says what a press does), the touch up and down buttons, and root's data-vrroom-movement and data-vrroom-pace (for
     * peers and tests).
     *
     * @param {string} state 'walk', 'fly' or 'noclip'.
     * @param {string} [pace] 'walk', 'run', 'fly' or 'noclip' (while flying, the state).
     */
    const showMovement = (state, pace = controls.getPace()) => {
        root.dataset.vrroomMovement = state;
        root.dataset.vrroomPace = pace;
        const flying = state !== 'walk';
        // The others see how one flies (VR avatar's cape and ghost).
        if (p.live && typeof p.live.setFlight === 'function') {
            p.live.setFlight(state);
        }
        // The word and picture: the state while flying, else the pace on foot.
        const shown = flying ? state : pace;
        if (flypad) {
            flypad.classList.toggle('d-none', !flying || !stage.classList.contains('vrroom-touch'));
        }
        if (flytoggle) {
            // The state's picture: a walking figure, wings, or wings with a dashed wall (through walls).
            flytoggle.querySelectorAll('[data-movement-icon]').forEach((icon) => {
                icon.classList.toggle('d-none', icon.dataset.movementIcon !== shown);
            });
            flytoggle.setAttribute('aria-pressed', flying ? 'true' : 'false');
            getString(STATEWORDS[shown] || 'movewalk', 'vrroomruntime_builtin').then((word) => {
                if (flystate) {
                    flystate.textContent = word;
                }
                return getString(ACTIONWORDS[controls.nextPace()] || 'movetowalk', 'vrroomruntime_builtin');
            }).then((action) => {
                if (flyaction) {
                    flyaction.textContent = action;
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        }
        if (flying) {
            showFlyHint(state);
        } else if (flyhint) {
            flyhint.close();
            flyhint = null;
        }
    };
    // The pace button shows in every walkable room, going round the ways the activity allows (walk always).
    const updateFlyToggle = () => {
        if (flytoggle) {
            flytoggle.classList.toggle('d-none', isPanorama());
        }
    };
    if (flytoggle) {
        flytoggle.addEventListener('click', () => {
            controls.cyclePace();
            canvas.focus({preventScroll: true});
        }, {signal: pagelisteners.signal});
    }
    /**
     * Back to the start point of the room (Home, the API, or nowhere to land after flight).
     *
     * @param {boolean} [landing] To its ground, where a room begins in the air: they wanted to land.
     */
    const goHome = (landing = false) => {
        if (switching || (xrmode && xrmode !== 'vr') || !characters.tour.stepOff()) {
            return;
        }
        if (controls.getMovement() !== 'walk') {
            controls.setMovement('walk', false);
        }
        if (!xrmode) {
            // On the screen the camera glides back to the start when the way is clear on one floor, else
            // it fades out and in (arrival.js travel); in a headset it fades.
            director.travel(() => placeAtSpawn(null, landing), travelOptions);
            return;
        }
        fadeAround(() => placeAtSpawn(null, landing));
    };
    /** Say in a headset how one moves now: the page's button is not seen there. */
    const sayPace = () => {
        const pace = controls.getPace();
        if (xrtalk) {
            getString(STATEWORDS[pace] || 'movewalk', 'vrroomruntime_builtin')
                .then((word) => (xrtalk ? xrtalk.say(word, PACE_SAID) : undefined)).catch((error) => Log.debug(error));
        }
    };
    /**
     * VR: take off, or change between the ways to fly.
     *
     * @param {string} next 'fly' or 'noclip'
     */
    const vrTakeOff = (next) => {
        // Remembered only when it took off (a walking-only activity keeps the visitor walking, and their choice).
        if (controls.setMovement(next, false) !== 'walk') {
            rememberPace(next);
        }
    };
    /** VR: settle on the floor below. */
    const vrLand = () => {
        // Landing in a headset: back to the pace on foot the visitor had (running is kept for the screen).
        controls.setMovement('walk', false);
        rememberPace(controls.getPace());
        const head = camera.getWorldPosition(new THREE.Vector3());
        const walkapi = currentWalk();
        let level = 0;
        if (walkapi) {
            const below = walkapi.heightBelow(head.x, head.z, rig.position.y);
            level = below === null ? rig.position.y : below;
        }
        const spot = controls.findStart([head.x, level, head.z], userYaw() / DEG, {maxradius: 3});
        if (spot.free) {
            jumpTo(spot.position, null);
        } else {
            goHome(true);
        }
    };
    /**
     * VR: the B / Y button goes round the flights the activity allows as F does (fly, then fly through walls), then lands.
     */
    const vrFlyToggle = () => {
        if (characters.tour.asks()) {
            return;
        }
        if (headcarry.id() !== null) {
            // Off what carries one first, in the air or down on the floor, as one moved before.
            exhibits.letGo();
            return;
        }
        const next = controls.nextFlight();
        if (next === 'walk') {
            vrLand();
        } else {
            vrTakeOff(next);
        }
        sayPace();
    };
    /**
     * VR: the pace chosen in the hand's menu.
     *
     * @param {string} pace 'walk', 'run', 'fly' or 'noclip'
     */
    const vrChoosePace = (pace) => {
        exhibits.letGo();
        if (pace === 'fly' || pace === 'noclip') {
            vrTakeOff(pace);
            return;
        }
        if (controls.getMovement() !== 'walk') {
            vrLand();
        }
        controls.setPace(pace);
        rememberPace(pace);
    };
    // The chosen pace from the start: running at once; flying once the visitor is at a start point.
    const startPace = () => {
        // A flight the activity does not allow, or running where it is off, becomes the nearest it allows.
        if (controls.nearestPace(chosenpace) === 'run') {
            controls.setPace('run');
        }
    };
    startPace();
    showMovement(controls.getMovement());
    updateFlyToggle();

    // The bar under the room: fullscreen and reversed dragging (the user's preferences).
    const stagebar = createStagebar(root, controls, config.look || {});
    // The coached first start (once per user, replayable from "?") and the role-play badges.
    const coach = createCoach(root, session, {
        touch: () => stage.classList.contains('vrroom-touch'),
        panorama: () => isPanorama(),
        highlightNext: (on) => stations.highlightNext(on),
        // The look tip's shown look round turns the view; a click-to-walk or "Take me there" counts as moving.
        look: {getYaw: () => controls.getYaw(), setYaw: (deg) => controls.setLook(deg)},
        walking: () => controls.getRoute() !== null,
        panelOpen: () => panels.isOpen(),
        // "Click the floor to walk there" only while a click could walk (not flying, not riding a sim's follow view).
        canWalk: () => controls.floorInView(),
    });
    const roleplay = createRolePlay(root);
    // A role-play spot a room character stands on (the security officer at the arch) is theirs: its role card is not
    // offered to the student who walks up to talk to them. One a rule has hidden, or sent elsewhere, holds none there.
    const takeSpots = () => {
        const state = session.getState();
        const moved = state.people || {};
        const people = (Array.isArray(current.doc.characters) ? current.doc.characters : [])
            .filter((c) => c && c.place && !state.hidden.has(String(c.id)));
        // Who walks with the visitor, or was left in another room, holds no spot.
        const here = people.filter((c) => !isWith(c, moved) && isHere(c, current.doc, current.doc, session.scenes || [], moved));
        const athome = (c) => !moved[c.id] || moved[c.id] === HOME;
        roleplay.setTakenBy(here.map((c) => (typeof c.place.spot === 'string' && athome(c) ? c.place.spot : ''))
            .filter((spot) => spot.startsWith('roleplay:')),
            here.map((c) => {
                const sent = athome(c) ? null : placeSent(current.doc, moved[c.id]);
                const own = Array.isArray(c.place.position) ? c.place.position.map(Number) : null;
                return sent ? sent.at : own;
            }));
    };
    // Slides (the fire station's pole): a click on the pole from its floor carries the walker down.
    const slides = createSlides(THREE, {
        controls: controls, camera: camera, canvas: canvas, scene3: scene3,
        isXr: () => !!xrmode,
        jump: (position, yaw) => jumpTo(position, yaw),
        isPaused: () => !!switching,
        announce: (text) => announce(root, text),
        helpLines: Array.from(root.querySelectorAll('[data-guide-slide]')),
        closed: (position) => houserules.refuses(position),
    });
    // Seats a visitor can sit on (seats.js); live rooms send the own seat with the pose (avatar layer).
    // Dancing (dance.js), made once the self view is there; seats tell it when one sits or stands.
    let dance = null;
    // Poking avatars (poke.js, VR Avatar's): none when the activity turned "Avatars react to pokes" off.
    let poke = null;
    const seats = createSeats(THREE, {
        controls: controls, camera: camera, eye: EYE,
        isXr: () => !!xrmode,
        jump: (position, yaw) => jumpTo(position, yaw),
        announce: (text) => announce(root, text),
        walk: () => currentWalk(),
        people: () => (avatars ? avatars.getPeerPositions() : []).concat(characterSpots()),
        // Taken: a seat a live peer sits on, or one the room's characters sit on (the same in every browser, as
        // characters are part of the room).
        taken: () => takenSeats(avatars && avatars.getPeerSeats ? avatars.getPeerSeats() : [], characterSeats(),
            (name) => seats.numberOf(name)),
        occupant: (number) => occupantOf(number, characterSeats(), (name) => seats.numberOf(name)),
        helpLines: Array.from(root.querySelectorAll('[data-guide-seat]')),
        closed: (position) => houserules.refuses(position),
        standButton: root.querySelector('[data-action="vrroom-stand-up"]'),
        onChange: (number) => {
            selfview.setSeated(number > 0);
            if (pointer) {
                pointer.setSeated(number > 0);
            }
            if (hands) {
                hands.setSeated(number > 0);
            }
            if (dance) {
                dance.setSeated(number > 0);
            }
        },
    });
    // The pointer (pointer.js): P or the Point button shows the others where one looks on the table.
    const pointerstrings = {};
    getStrings([{key: 'pointeron', component: 'vrroomruntime_builtin'}, {key: 'pointeroff', component: 'vrroomruntime_builtin'}])
        .then(([on, off]) => Object.assign(pointerstrings, {on: on, off: off})).catch((e) => Log.debug(e));
    pointer = createPointer(THREE, {
        button: root.querySelector('[data-action="vrroom-point"]'),
        root: () => (current && current.handle ? current.handle.root : null),
        surfaceAt: () => surfaceAt(),
        isLive: () => !!(p.live && typeof p.live.isJoined === 'function' && p.live.isJoined()),
        isXr: () => !!xrmode,
        announce: (text) => announce(root, text),
        strings: pointerstrings,
    });
    // "See yourself" while seated (selfview.js): the room drawn from outside, the own avatar in the chair; and the
    // follow view (T, its button; the preference mod_vrroom_followview): a step behind one's own avatar standing,
    // walking, running and flying.
    const selfstrings = {};
    getStrings(['selfviewon', 'selfviewoff', 'followviewon', 'followviewoff', 'followviewleft', 'followviewright',
        'followviewfull'].map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
        .then(([on, off, followon, followoff, followleft, followright, followfull]) => Object.assign(selfstrings, {on: on,
            off: off, followon: followon, followoff: followoff, followleft: followleft, followright: followright,
            followfull: followfull}))
        .catch((e) => Log.debug(e));
    const selfview = createSelfView(THREE, {
        camera: camera, canvas: canvas, scene: scene3, stage: stage,
        followbutton: root.querySelector('[data-action="vrroom-follow-toggle"]'),
        // 0 off, 1 over the right shoulder, 2 over the left, 3 the whole avatar from further back.
        follow: Number(config.look && config.look.followview) || 0,
        saveFollow: (value) => Promise.resolve(setUserPreference('mod_vrroom_followview', value))
            .catch((error) => Log.debug(error)),
        reduced: () => reducedMotion(),
        dark: () => (night ? night.level() : 0),
        seatOf: () => seats.seatOf(seats.current()),
        look: () => controls.getLook(),
        obstacles: () => obstacleMeshes(),
        selflook: selfLookOf(p),
        isXr: () => !!xrmode,
        announce: (text) => announce(root, text),
        strings: selfstrings,
        standing: () => ({position: controls.getPosition(), yaw: controls.getLook().yaw}),
        mirror: () => {
            const yaw = userYaw();
            const [x, y, z] = walkerFeet();
            const spot = (away) => [x - Math.sin(yaw) * away, y, z - Math.cos(yaw) * away];
            const chest = ([a, b, c]) => [a, b + CHEST, c];
            const away = MIRROR.find((far) => openBetween(chest([x, y, z]), chest(spot(far)))) || MIRROR[MIRROR.length - 1];
            const at = spot(away);
            const walk = currentWalk();
            const floor = walk && controls.getMovement() === 'walk' ? walk.heightBelow(at[0], at[2], y + 0.3) : null;
            return {position: [at[0], floor === null || y - floor > 1 ? y : floor, at[2]], yaw: yaw + Math.PI};
        },
        flying: () => controls.getMovement() !== 'walk',
        // The fly mode (the own avatar's cape and ghost) and how solid the ghost is (the site's setting).
        movement: () => controls.getMovement(),
        ghostopacity: Number(p.config && p.config.ghostopacity) || 50,
        // The person menu's marks over oneself (personview.js): muted for everyone, a one-to-one talk, a group talk.
        mutedMark: () => (personview ? personview.selfMutedMark() : null),
        talkMark: () => (personview ? personview.selfTalkMark() : false),
        groupMark: () => (personview ? personview.selfGroupMark() : null),
        avatars: () => avatars,
        // What this visitor holds, and the piece their hands are on helping; a piece several carry with their grip.
        held: () => physics.holds().filter(([, holder]) => holder === 'me').map(([key]) => key)
            .concat(myhelp ? [myhelp] : []).map((key) => [key, physics.get(key)]).filter(([, b]) => b && b.object)
            .map(([key, b]) => Object.assign({key: key, object: b.object}, ownGrip(key))),
        loadModel: () => new Promise((resolve, reject) => {
            window.require(['vrroomruntime_builtin/live/avatarmodel-lazy'], resolve, reject);
        }),
    });
    /**
     * The camera the room is drawn from now: the follow view's while it draws the room, else the visitor's own. What is
     * put on the screen over the room, or matched to a click by its screen place, is projected with it (picks are
     * redirected by selfview itself); a cut scene's camera is not, as nothing is clicked while one plays. In a headset
     * always the visitor's own (the headset draws from it), whatever selfview says.
     *
     * @returns {Object} THREE.Camera
     */
    const viewCamera = () => (!xrmode && selfview && selfview.active() ? selfview.camera() : camera);
    // Raised hands and the floor in a live room (raisehand.js).
    const hands = p.live ? createHands(THREE, {
        live: p.live, root: root, stage: stage, camera: camera, viewCamera: () => viewCamera(), canvas: canvas,
        avatars: () => avatars || null,
        seat: () => seats.current(),
        hasStage: () => {
            const env = current.doc.environment || {};
            return (Array.isArray(env.stages) && env.stages.length > 0) || (Array.isArray(env.lecterns) && env.lecterns.length > 0);
        },
        isXr: () => !!xrmode,
        canPresent: () => !!config.canpresent,
        announce: (text) => announce(root, text),
        scene: () => scene3,
    }) : null;
    // Poking (poke.js): a click on a seated person's avatar, or quick clicks on a talking character, make it flinch; the
    // fifth in a row brings a "quit poking me" bubble. Seen by everyone in a live room.
    poke = Number((p.config || {}).allowpoke ?? 1) !== 0 ? createPoke({
        THREE: THREE, camera: camera, viewCamera: () => viewCamera(), canvas: canvas, stage: stage, live: p.live || null,
        allowed: true,
        hidden: (peerid) => !!(p.live && p.live.persons) && p.live.persons.people.isHidden(peerid),
        reduced: () => reducedMotion(),
        avatars: () => avatars || null,
        character: (id) => (characters.isHidden(id) ? null : characters.avatarOf(id)),
    }) : null;
    // Dancing (dance.js): the avatar's moves, seen by everyone in a live room unless the activity turned it off.
    dance = createDance({
        live: p.live || null, root: root,
        isXr: () => !!xrmode,
        allowed: !p.live || Number((p.config || {}).livedance ?? 1) !== 0,
        reduced: () => reducedMotion(),
        announce: (text) => announce(root, text),
        avatars: () => avatars || null,
        selfview: selfview,
        seated: () => seats.current() > 0,
        position: () => walkerFeet(),
        walking: () => controls.getRoute() !== null,
        handUp: () => !!(hands && hands.state().mine),
        loadMotion: () => new Promise((resolve, reject) => {
            window.require(['vrroomruntime_builtin/live/avatarmotion-lazy'], resolve, reject);
        }),
    });
    // Slide decks on the rooms' screens, paged at their lecterns (screens.js). Alone, anyone pages; in a live room
    // those who may present (mod/vrroom:present, or anyone at the lectern when the activity says so).
    const screens = createScreens(THREE, {
        camera: camera, canvas: canvas, decks: config.decks || {},
        position: () => controls.getPosition(),
        announce: (text) => announce(root, text),
        isXr: () => !!xrmode,
        mayPresent: (atlectern) => !p.live || !!config.canpresent || (Number(config.presenters) === 1 && atlectern),
        share: (screen, page) => {
            if (p.live && typeof p.live.setSlide === 'function') {
                p.live.setSlide(screen, page);
            }
        },
        helpLines: Array.from(root.querySelectorAll('[data-guide-lectern]')),
    });
    // Exhibits (exhibit.js): parts, layers and time, shared in a live room like the slides.
    // The follow view carrying the visitor now (its id), else null (contract C3, the frame loop).
    let followed = null;
    const exhibits = createExhibits(THREE, {
        camera: camera, canvas: canvas, root: root, renderer: renderer,
        isXr: () => xrmode === 'vr',
        // Reduced motion asked for: a simulation's particles stay still between changes (exhibit.js stepSim).
        reducedMotion: () => reducedMotion(),
        // The user's time zone (IANA, from the launch config): an exhibit's dates and times are shown in it.
        timezone: config.timezone,
        // Step up to an exhibit: walk to where it is seen well (in front of it), as to a station.
        approach: (view) => controls.walkToView(view, {}),
        // Step up to one of its standing places (exhibitplaces.js), looking at it (tilt: up or down too).
        walkTo: (position, face, tilt) => controls.walkToGoal(position, {face: face, tilt: !!tilt}),
        // Where the other people in the room stand ([x, z] each): a place someone stands on is not offered.
        people: () => (avatars ? avatars.getPeerPositions3D().map((q) => [q[0], q[2]]) : []),
        isPresenter: () => !!p.live && !!config.canpresent,
        isLevel: () => controls.isLockedY(),
        position: () => controls.getPosition(),
        announce: (text) => announce(root, text),
        record: (objectid) => session.record('interacted', 'object', objectid, roomScene()),
        // A machine's handle is taken: a walk on its way ends.
        stopWalk: () => controls.stopWalk(),
        // The room's own things with a handle, taken as a machine's is; a controller buzzes at each notch.
        handles: () => (worked && !cutscene.playing() ? worked.machines() : []),
        notch: (holder) => {
            if (xrinput && !reducedMotion()) {
                xrinput.pulse(holder);
            }
        },
        // What hides a machine's handle: walls and things, and the people of the room.
        obstacles: () => obstacleMeshes(),
        bodies: () => (characters ? characters.rayTargets() : []),
        // Whether it was recorded before, on this page or an earlier one of the same attempt.
        recorded: (objectid) => session.wasUsed(objectid),
        // Whether its task is still locked, and saying so.
        locked: (objectid) => session.isObjectLocked(objectid),
        showLocked: (objectid, text) => showLocked(objectid, text),
        // What a machine drives elsewhere in the room.
        objectOf: (id) => objectOf(id),
        resets: () => session.resets(),
        nextLine: () => session.late.nextLine(),
        // A goal's hint: said as a rule's words are; the job comes back after it.
        hint: (text, by, still) => sayEffect({text: text, target: by}, still),
        live: p.live,
        // The room's own model: a readout board goes on a side clear of its furniture.
        room: () => (current.handle && current.handle.environment ? current.handle.environment.group || null : null),
        goInside: (x) => goInside(x),
        mayPresent: (atexhibit) => !p.live || !!config.canpresent || (Number(config.presenters) === 1 && atexhibit),
        presentersAtExhibit: () => Number(config.presenters) === 1,
    });
    // What of the interface makes way for the machine one works at.
    const work = stage ? createWorkview(THREE, {stage: stage, canvas: canvas, camera: () => viewCamera(),
        eyes: () => controls.getPosition(),
        machines: () => (xrmode || isPanorama() || cutscene.playing() ? [] : exhibits.machines())}) : null;

    /**
     * An exhibit's follow view carries the visitor (contract C3), once a frame after exhibits.update(): a cut scene
     * wins; on a screen a ride round something orbits it and a view held on a turning body (the orrery's pin) keeps
     * the eyes on it with the view held to the sky or the body; in a headset xrcarry.js moves the visitor along;
     * free flight (or the exhibit gone) hands the controls back.
     */
    const headcarry = createHeadCarry(THREE, {rig: rig, camera: camera, fade: (move) => fadeAround(move), busy: () => !!fade,
        place: (position, yaw) => xrinput.moveHeadTo(position, yaw),
        taken: (id) => {
            followed = id;
            controls.carry(id === null ? null : [0, 0, 0], null, null, {worn: true});
            // Let go in the air, one who does not fly comes down.
            if (id === null && xrmode === 'vr' && !cutscene.playing() && controls.getMovement() === 'walk') {
                vrLand();
            }
        }});
    const followStep = () => {
        const follow = cutscene && cutscene.playing() ? null : exhibits.carry();
        if (xrmode && (follow || headcarry.id() !== null)) {
            headcarry.step(xrmode === 'vr' ? follow : null);
        } else if (follow && !fade) {
            followed = follow.id;
            const how = follow.body ? {body: follow.body} : null;
            controls.carry(follow.position, follow.look, follow.up, follow.anchor ? {orbit: follow.anchor} : how);
        } else if (!follow && followed) {
            followed = null;
            controls.carry(null);
        }
    };
    // Inside an exhibit (slice 5, exhibitinside.js): its inside is its own small room, shown as a portal shows a room.
    // insideDocs: the inside rooms made so far, by room id; insideFrom: where one went in from ({scene, position, yaw,
    // exhibit}) while inside.
    const insideDocs = new Map();
    let insideFrom = null;
    const roomScene = () => (insideFrom ? insideFrom.scene : sceneid());
    const insideview = createInside(THREE, {
        root: root, controls: controls, isXr: () => xrmode === 'vr',
        announce: (text) => announce(root, text),
        record: (objectid) => session.record('interacted', 'object', objectid, roomScene()),
        leave: () => leaveInside(),
    });
    /**
     * The inside room of an exhibit: its model and walk mesh as a pack room's, one start point where one comes in.
     *
     * @param {Object} x The exhibit.
     * @returns {Object} vrroom-scene/1 document (with inside: {exhibit, from})
     */
    const insideDoc = (x) => {
        const id = insideSceneId(x.id);
        const ins = x.ex.inside;
        const doc = {id: id, name: x.ex.title || x.item.name || '',
            environment: {type: 'pack', pack: 'exhibit-inside', room: id, url: ins.url, walk: ins.walk || '', sky: '#0b1820',
                lights: [], bounds: null},
            spawn: [{id: 'entry', position: ins.entry.position, yaw: ins.entry.yaw}], zones: [], interactables: [],
            inside: {exhibit: x.id, from: sceneid()}};
        insideDocs.set(id, doc);
        return doc;
    };
    /**
     * Go inside an exhibit: on a screen the exhibit grows round its base while a vignette closes (a cut under reduced
     * motion or in a headset), then its inside shows where one comes in.
     *
     * @param {Object} x The exhibit.
     */
    const goInside = (x) => {
        if (switching || insideFrom || !x.ex.inside || (xrmode && xrmode !== 'vr')) {
            return;
        }
        const doc = insideDoc(x);
        insideFrom = {scene: sceneid(), position: controls.getPosition(), yaw: controls.getYaw(), exhibit: x.id};
        const smooth = !xrmode && !reducedMotion();
        if (smooth) {
            insideview.veil(true);
        }
        (smooth ? exhibits.grow(x, 1200) : Promise.resolve()).then(() => goTo(doc.id, 'entry', (handle) => {
            insideview.enter({id: x.id, title: doc.name, inside: x.ex.inside}, handle);
            session.record('interacted', 'object', insideEventId(x.id), insideFrom.scene);
            return null;
        })).catch((e) => Log.debug(e)).then(() => {
            insideview.veil(false);
            if (sceneid() !== doc.id) {
                // The inside did not show (its model failed): still outside.
                insideFrom = null;
            }
            return null;
        }).catch((e) => Log.debug(e));
    };
    /** Leave an exhibit's inside: back in its room where one stood, facing as one did. */
    const leaveInside = () => {
        if (!insideFrom || switching) {
            return;
        }
        const from = insideFrom;
        insideview.exit();
        goTo(from.scene, null, () => {
            insideFrom = null;
            if (xrmode === 'vr' && xrinput) {
                xrinput.moveHeadTo(from.position, from.yaw);
                markPlaced(from.position);
            } else if (!xrmode) {
                controls.teleport(from.position, from.yaw);
            }
            return null;
        }).catch((e) => Log.debug(e));
    };
    // The shared actors this browser drives in a live room: the creatures and the characters away from their posts, sent
    // together with its poses ("actors1"; codec MAX_ACTORS). A character on its way with someone goes first: the list is cut at
    // MAX_ACTORS, and a pose too large loses its last ones (codec encode()).
    const actorlists = {creatures: null, characters: null};
    // A tab in the background stops drawing, so what it drives would freeze for everyone: it stops driving, and the
    // next browser takes over (live/driver).
    const onVisibility = () => {
        if (p.live && typeof p.live.setTabHidden === 'function') {
            p.live.setTabHidden(document.hidden);
        }
        // The room's physics too, at once (a hidden driver would stall everyone's things).
        worldsync.setAway(document.hidden || xrhidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    const publishActors = (who, list) => {
        actorlists[who] = Array.isArray(list) && list.length ? list : null;
        const people = actorlists.characters || [];
        const all = people.slice(0, characters.guides()).concat(actorlists.creatures || [], people.slice(characters.guides()));
        if (p.live && typeof p.live.setActors === 'function') {
            p.live.setActors(all.length ? all.slice(0, MAX_ACTORS) : null);
        }
    };
    // Scripted characters (characters.js): the avatar code loads only for a room that has some.
    let cutsceneview = null;
    // While a cut scene plays it is a film: no HUD, hints, notices or name tags (cleared each frame, as declutter() and
    // the characters show labels again; put back as they were when it ends).
    const hiddenlabels = new Map();
    const sceneOnly = (on) => {
        stage.classList.toggle('vrroom-cutscene', on);
        if (on) {
            scene3.traverse((node) => {
                if ((node.userData && node.userData.vrroomLabel) || (node.isSprite && node.name === 'label')
                        || (node.name === 'label' && node.parent && node.parent.type === 'Group')) {
                    if (node.visible && !hiddenlabels.has(node)) {
                        hiddenlabels.set(node, true);
                    }
                    node.visible = false;
                }
            });
        } else if (hiddenlabels.size) {
            hiddenlabels.forEach((was, node) => {
                node.visible = was;
            });
            hiddenlabels.clear();
        }
    };
    // Whether the cut scene's camera sees someone (cutscene.js blocked()).
    const sightray = new THREE.Raycaster();
    // Guided tours (tour.js): the ride behind the guide, and the bar.
    // Where this visitor may not be taken now: a house rule of theirs is in force there, or the zone is still locked.
    // A zone they stand in now does not count, each by itself.
    const closedTo = (point) => houserules.closes(point) || zonesOf(current.doc).some((zone) => zoneContains(zone, point)
        && !zoneContains(zone, controls.getPosition()) && session.isZoneLocked(zone.id));
    // Past walls, not past people: the guide itself is one.
    const seesPast = createOpenBetween(THREE, () => obstacleMeshes(), () => []);
    const showing = createShowing({canStand: (point) => controls.canStand(point), sight: seesPast,
        floor: (x, z, near) => controls.floorAt(x, z, near), now: () => performance.now()});
    const tourride = createTourRide({controls: controls, vector: (x, y, z) => new THREE.Vector3(x, y, z),
        findPath: (from, to) => controls.findPathBetween(from, to), canStand: (point) => controls.canStand(point),
        sight: seesPast, showing: showing, reduced: () => reducedMotion(),
        now: () => performance.now(),
        fade: (move) => {
            if (fade) {
                return false;
            }
            fadeAround(move);
            return true;
        },
        closed: (point) => closedTo(point),
        refused: (point) => {
            if (!houserules.refuses(point)) {
                showLocked();
            }
        }});
    // Before a guide's opening question (tourgreet.js).
    const standing = createStand(controls, (x, y, z) => new THREE.Vector3(x, y, z));
    // Carried by a guide or by a ride along a line, or held before a guide's question: no walking, no seats, no pads meanwhile.
    const carriedAlong = () => tourride.riding() || !!linerides.riding() || standing.on();
    const tourwords = {bar: '', stop: '', pause: '', goon: '', follow: '', leave: '', next: '', end: '', answers: '', owes: '',
        answer: '', close: ''};
    getStrings([['tourbar'], ['tourstop', {n: '{n}', of: '{of}'}], ['tourpause'], ['tourgoon'], ['personfollow', '{name}'],
        ['tourleave'], ['tournext'], ['tourend'], ['touranswers', {have: '{have}', of: '{of}'}],
        ['tourowes', '{task}'], ['touranswer'], ['closebuttontitle', undefined, 'core']]
        .map(([key, param, component = 'vrroomruntime_builtin']) => ({key: key, component: component, param: param}))
    ).then((loaded) => {
        Object.keys(tourwords).forEach((key, i) => {
            tourwords[key] = loaded[i];
        });
        return undefined;
    }).catch((error) => Log.debug(error));
    const tourbar = createTourBar({stage: stage, words: () => tourwords, announce: (text) => announce(root, text),
        press: (button) => {
            const {tour} = characters;
            ({pause: tour.pause, goon: tour.goOn, follow: tour.back, leave: tour.leave, next: tour.skip,
                end: tour.leave, answer: tour.answer, close: tour.dismiss})[button]();
            canvas.focus({preventScroll: true});
        }});
    // A task's question, for a stop that waits for its answer.
    const questionOf = (id) => {
        const task = session.getState().byid[id];
        if (!task || task.slot === null) {
            return null;
        }
        return {locked: !config.preview && task.status === 'locked', answered: session.allEvents()
            .some((e) => e.verb === 'answered' && Number(e.id) === task.slot)};
    };
    /** @returns {number[]} Where the visitor is, on the screen or with a headset on: [x, y, z] of the feet. */
    const visitorPosition = () => (xrmode && zonePoint()) || controls.getPosition();

    // The lines of the script read aloud, where a character brain can.
    const voices = createVoices(config.reader, {load: loadBrain, rules: (config.graph && config.graph.rules) || [],
        cmid: Number(config.cmid) || 0, attemptid: Number(config.attemptid) || 0,
        muted: isMuted, onMuted: onMuted, fill: (text) => session.fill(text)});
    if (!passedby.has(session)) {
        passedby.set(session, new Set());
    }
    const seenpoint = new THREE.Vector3();
    const eyepoint = new THREE.Vector3();
    const characters = createCharacters(THREE, {
        passed: passedby.get(session),
        // In a headset, while the room's own words stand where a line in passing is read (xrtalk.js).
        captionWaits: () => !!xrtalk && xrtalk.hidesPassing(),
        seesPast: (from, to) => seesPast(from, to),
        // Whether the visitor is in the room and sees it: a line in passing is said once.
        watched: () => !unseen.waits() && isSeen(),
        // Whether somebody on a round is worth drawing (rounds.js SIGHT). In a headset everybody is who is not behind one's back:
        // a head turns fast, and each eye sees more than this camera.
        sees: (at) => {
            const eye = (cutsceneview ? cutsceneview() : null) || viewCamera();
            const far = eyepoint.setFromMatrixPosition(eye.matrixWorld).distanceTo(seenpoint.set(at[0], at[1] + 1, at[2]));
            if (xrmode) {
                const ahead = seenpoint.sub(eyepoint).dot(eye.getWorldDirection(eyepoint));
                return isWorthDrawing(far, {x: 0, y: 0, z: ahead < -0.17 * far ? 2 : 0});
            }
            return isWorthDrawing(far, seenpoint.project(eye));
        },
        tour: {
            // By oneself; in a live room there is one for everybody (group), where all see the same guide.
            may: () => (!p.live || !p.live.isJoined()) && !isPanorama() && !xrmode,
            busy: () => panels.isOpen() || cutscene.playing() || document.hidden || !!switching
                || !!document.querySelector('.modal.show'),
            ride: tourride,
            showing: showing,
            greet: {
                // In a headset too: its panel has the question (xrtalk.js).
                may: () => (!p.live || !p.live.isJoined()) && !isPanorama() && (!xrmode || xrmode === 'vr'),
                recorded: (id) => session.allEvents().some((e) => e.verb === 'interacted' && String(e.id) === id),
                closed: () => !!session.closed,
                hold: (on) => standing.hold(on),
            },
            group: {
                active: () => !!p.live && p.live.isJoined() && worldsync.isShared() && p.live.sharesActors() && !isPanorama(),
                drives: () => worldsync.isAuthority(),
                self: () => p.live.selfId(),
                now: () => performance.now(),
                people: () => [{id: p.live.selfId(), teacher: config.canmoderate === true, feet: controls.getPosition()}]
                    // Those whose link is down for a moment too: each has their number in the group.
                    .concat(p.live.peerIdsIn(sceneid()).concat(p.live.unlinkedPeerIdsIn(sceneid())).map((id) => ({id: id,
                        teacher: p.live.isTeacher(id), feet: (peerfeet.get(id) || {}).feet || null}))),
                send: (id, word) => worldsync.askTour(id, word),
                wearing: () => !!xrmode,
            },
            follow: (id) => leadfollow.start(id), stopFollow: () => leadfollow.stop(),
            follows: (id) => leadfollow.following() === id,
            question: questionOf,
            title: (id) => (session.getState().byid[id] || {}).title || '',
            ask: (id) => {
                if (config.preview) {
                    // Nobody can answer in a preview: the author goes on as if they had.
                    session.previewRecord('objective', id, null);
                } else {
                    openQuestion(session.getState().byid[id].slot);
                }
            },
            onChange: (state) => {
                tourbar.show(state);
                stage.classList.toggle('vrroom-touring', !!state && typeof state.owes !== 'string');
                stage.classList.toggle('vrroom-touring-held', !!state && state.aboard && state.along === 'stay');
            },
        },
        camera: camera, canvas: canvas, stage: stage, work: work,
        // A bubble with no room beside the role-play card folds it to its badge until the bubble closes.
        foldRole: (on, fresh) => roleplay.setFolded(on, fresh),
        // Quick clicks on a character whose bubble is open poke it (poke.js); false: they talk as before.
        poke: (id, avatar, point, direction) => !!poke && poke.pokeCharacter(id, avatar, point, direction),
        // In a headset where the head is: the walker of the screen stands still there.
        position: visitorPosition,
        announce: (text) => announce(root, text),
        // Of another room: what a tour's finish there still waited for was done here.
        record: (objectid, room) => session.record('interacted', 'object', objectid, room || sceneid()),
        isXr: () => !!xrmode,
        onPosts: () => {
            obstacleversion++;
        },
        loadModel: () => new Promise((resolve, reject) => {
            window.require(['vrroomruntime_builtin/live/avatarmodel-lazy'], resolve, reject);
        }),
        // Patrols: the walker's paths, run by one browser in a live room (as the cat), sent with its poses.
        findPath: (from, to) => controls.findPathBetween(from, to),
        reduced: () => reducedMotion(),
        drives: () => !p.live || !p.live.isJoined() || p.live.drivesActors(sceneid()),
        publish: (actors) => publishActors('characters', actors),
        // Leading the way (lead.js): in a live room not yet, there they point.
        // In a live room only where everyone sees the same walk: a shared world, and the actors on the poses.
        canLead: () => (!p.live || !p.live.isJoined() || (worldsync.isShared() && p.live.sharesActors())) && !isPanorama(),
        askLead: (id, place) => worldsync.askLead(id, place),
        ruleHolds: (id) => houserules.inForce(id),
        canStand: (point, body) => controls.canStand(point, body),
        gridFor: (body) => controls.gridFor(body),
        // Who walks with the visitor (companion.js): all rooms, and whether one goes on foot now.
        rooms: () => session.scenes || [],
        onFoot: () => !carriedAlong() && (controls.getMovement() === 'walk' || !!xrmode),
        floorAt: (x, z, y) => controls.floorAt(x, z, y),
        groundAt: (x, z, y) => {
            const walk = currentWalk();
            return walk ? walk.heightAt(x, z, y, 0.6) : null;
        },
        treadAt: (x, z, y) => controls.treadAt(x, z, y),
        live: () => !!p.live && p.live.isJoined(),
        // A click on someone far off walks up to them first.
        walkTo: (goal, face) => !xrmode && !isPanorama() && !carriedAlong() && !cutscene.playing()
            && controls.getMovement() === 'walk' && controls.walkToGoal(goal, {face: face, nojump: true}),
        walking: () => controls.isWalking(),
        turning: () => controls.isTurning(),
        lookUp: (face) => !xrmode && !isPanorama() && !carriedAlong() && !cutscene.playing() && controls.lookUp(face),
        lookBack: () => controls.lookBack(),
        tooFar: (name) => getString('characterfar', 'vrroomruntime_builtin', name).then((text) => notify(text, 'info'))
            .catch((e) => Log.debug(e)),
        filming: () => cutscene.playing(),
        // Something to use before them on the click's way: a thing, a door's disc, a free seat.
        thingBefore: (ndc, along, at) => {
            const thing = meets(ndc, Infinity);
            return goesBefore(THREE, camera.getWorldPosition(new THREE.Vector3()), {along: along, at: at}, {
                thing: thing && thing.item ? thing : null,
                pad: carriedAlong() ? null : meetsPad(ndc),
                seat: carriedAlong() ? null : seats.meets(ndc),
            });
        },
        // Whether their last line is still to be read in a notice, or their voice still to be heard.
        heard: (id) => heard.has(id) && heard.get(id)(),
        follow: (id) => {
            leadfollow.start(id);
            canvas.focus({preventScroll: true});
        },
        // One state for everyone (live "world1"): whom each faces and its gestures; the lines stay private.
        shared: () => worldsync.isShared(),
        where: (peerid) => (peerfeet.get(peerid) || {}).feet || null,
        everyone: () => Array.from(peerfeet.entries()).map(([id, f]) => ({id: id, feet: f.feet})),
        onTalk: (id, on) => worldsync.talk(id, on),
        onGesture: (id, gesture) => worldsync.gesture(id, gesture),
        people: () => [visitorPosition()].concat(avatars
            ? avatars.getPeerPositions3D().map((pos) => [pos[0], pos[1] - EYE, pos[2]]) : []),
        // Somebody a rule lets come or go slowly: what that is drawn with is made ready as the room loads.
        fades: (id) => ((spelledOut(session.graph) || {}).rules || []).some((rule) => (rule.actions || [])
            .some((action) => (action.do === 'show' || action.do === 'hide') && action.target === id && action.over > 0)),
        compile: (group) => {
            try {
                renderer.compile(group, camera, scene3);
            } catch (e) {
                // Then they are built as it starts.
                Log.debug(e);
            }
        },
        // A seat this visitor or a live peer sits on when the room loads: a character meant for it stands beside it.
        seatHeld: (name) => {
            const n = seats.numberOf(name);
            return n > 0 && (seats.current() === n
                || !!(avatars && avatars.getPeerSeats && new Set(avatars.getPeerSeats()).has(n)));
        },
        // While a cut scene plays the room is drawn from its camera (cutscene.js), and a bubble follows that.
        view: () => (cutsceneview ? cutsceneview() : null) || viewCamera(),
        // A conversation that starts by condition opens where the facts say now; its lines show the room clock's times.
        facts: () => session.conditionFacts(),
        fill: (text) => session.fill(text),
        // Carry and show (DESIGN-carry-and-show §4): a reply that shows an item records it; the item's card beside the
        // bubble.
        showItem: (itemid) => session.showItem(itemid),
        count: (person, name, line) => session.countReply(person, name, line, sceneid()),
        glitch: (person, line) => session.takeGlitch(person, line),
        // A question asked in a talk, and the page's own panel for one the bubble cannot show.
        questions: createTalkQuestions(session),
        openQuestion: (slot) => openQuestion(slot),
        item: (itemid) => session.getItems().find((i) => i.id === itemid)
            || (session.getItemDefs().has(itemid) ? session.getItemDefs().get(itemid) : null),
        // Character brains (vrroomcharacter_*): a character with a launch config talks through the brain's own module;
        // the ending it reaches is recorded by the server, so the room asks for the state afterwards.
        loadBrain: loadBrain,
        isHeard: (module) => speakready.heard(module),
        brainContext: () => ({cmid: Number(config.cmid) || 0, attemptid: Number(config.attemptid) || 0,
            preview: !!config.preview, sceneid: sceneid(), muted: isMuted,
            // The page's messages are not seen in a headset: the room says it there.
            tell: (text) => {
                if (!xrtalk) {
                    return false;
                }
                xrtalk.say(text);
                return true;
            }}),
        voices: voices,
        // On until the visitor switches it off.
        autosend: !config.look || config.look.autosend !== false,
        saveAutosend: (on) => {
            config.look = Object.assign({}, config.look, {autosend: on});
            Promise.resolve(setUserPreference('mod_vrroom_autosend', on ? 1 : 0)).catch((error) => Log.debug(error));
        },
        brainEnded: (objectid) => session.brainEnded(objectid, sceneid()),
        // A hint of a talk is the room's own word: a notice with a place of its own, so that no other takes it away. The
        // region reads it out. In a headset the talk's panel shows it (xrtalk.js).
        hint: (text, dismissed) => {
            if (text) {
                showStageNotice(root, text, {key: TALK_HINT, level: 'info', closelabel: strings.closelabel,
                    onDismiss: dismissed});
            } else {
                closeStageNotice(root, TALK_HINT);
            }
        },
        brainCounted: (person, name) => session.brainCounted(person, name, sceneid()),
        // What a character that gives directions may point out (places.js): not what is hidden, locked, used up or in hand.
        guidance: () => guidanceOf(session, config, usedUpPieces().concat(carry.holding() || [])),
    });
    // Whether somebody's last line is still to be read in a notice, or heard (person id → fn): sayEffect().
    const heard = new Map();
    // What waits for the end of somebody's walk or line (after): this view shows people walking.
    session.late.walks((id) => characters.isBusy(id) || (heard.has(id) && heard.get(id)()));

    // The room keeps the keyboard once clicked into (keycapture.js): Space and Tab stay in the room, Escape or the hint's
    // button gives it back. The course index and block drawers close when it does, without changing their saved state.
    let keycapture = null;
    const closeDrawers = () => {
        window.require(['theme_boost/drawers'], (Drawers) => {
            document.querySelectorAll('[data-region="fixed-drawer"].show').forEach((node) => {
                const drawer = Drawers.getDrawerInstanceForNode(node);
                if (drawer) {
                    drawer.closeDrawer({focusOnOpenButton: false, updatePreferences: false});
                }
            });
        }, (e) => Log.debug(e));
    };
    getStrings(['keycapturehint', 'keycaptureleave', 'keycaptureon', 'keycaptureoff']
        .map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
        .then(([hint, leave, on, off]) => {
            if (stopped) {
                return undefined;
            }
            keycapture = createKeyCapture({
                root: root, canvas: canvas, stage: stage,
                strings: {hint: hint, leave: leave, on: on, off: off},
                announce: (text) => announce(root, text),
                busy: () => isStageFullscreen(root),
                onCapture: closeDrawers,
            });
            // The course index and block drawers stay out of the room's way from the start.
            closeDrawers();
            return undefined;
        }).catch((e) => Log.debug(e));
    // House rules (houserules.js): a zone not to walk into yet; warnings, a step back, then the reset (a fade, or the
    // rule's cut scene: cutscene.js).
    const hrwords = {};
    const doneactivities = new Set((Array.isArray(config.activitiesdone) ? config.activitiesdone : []).map(Number)
        .filter(Number.isInteger));
    getStrings([{key: 'houserulewarning', component: 'vrroomruntime_builtin'},
        {key: 'houserulereset', component: 'vrroomruntime_builtin', param: '{name}'}])
        .then(([warning, reset]) => Object.assign(hrwords, {warning: warning, reset: reset})).catch((e) => Log.debug(e));
    // A node of the room's model by its glTF name (GLTFLoader keeps it in userData.name), in the world.
    const nodeAt = (name) => {
        let found = null;
        if (current.handle && current.handle.root) {
            current.handle.root.traverse((node) => {
                if (!found && node.userData && node.userData.name === name) {
                    found = node;
                }
            });
        }
        if (!found) {
            return null;
        }
        const v = new THREE.Vector3();
        found.getWorldPosition(v);
        return [v.x, v.y, v.z];
    };
    // Cut scenes (cutscene.js): the room's places, with its anchors and role-play places for an activity's own scenes.
    const cutscenePlaces = () => {
        const room = (current.doc && current.doc.environment) || {};
        if (!room.places && !room.anchors && !room.roleplay) {
            return null;
        }
        return Object.assign({}, room.places || {}, {anchors: room.anchors || [], roleplay: room.roleplay || []});
    };
    const personName = (id) => {
        const person = (Array.isArray(current.doc.characters) ? current.doc.characters : []).find((c) => c && c.id === id);
        return person ? String(person.name || '') : '';
    };
    const cutscene = createCutScene(THREE, {
        camera: camera, canvas: canvas,
        places: cutscenePlaces,
        objectAt: (id) => {
            const item = findItem(id);
            return item && Array.isArray(item.position) ? item.position.map(Number) : null;
        },
        isXr: () => !!xrmode,
        standing: () => ({position: controls.getPosition(), yaw: controls.getLook().yaw * 180 / Math.PI}),
        spawnAt: (id) => {
            const spawn = spawnsOf(current.doc).find((sp) => sp.id === id);
            return spawn && Array.isArray(spawn.position) ? spawn.position.map(Number) : null;
        },
        nodeAt: nodeAt,
        door: (clip, how, seconds) => look3d.door(clip, how, seconds),
        lend: () => selfview.lend(),
        giveBack: () => selfview.giveBack(),
        characters: {
            script: (id, at, yaw) => characters.script(id, at, yaw),
            release: (id) => characters.release(id),
            avatarOf: (id) => characters.avatarOf(id),
            placeOf: (id) => characters.postPlaceOf(id),
            facingOf: (id) => characters.facingOf(id),
        },
        say: (text, at, who) => characters.say(who ? personName(who)
            : (config.selflook && config.selflook.name) || '', text, at, who),
        hush: () => characters.hush(),
        finish: (land) => fadeAround(land, RESET_FADE),
        log: (error) => Log.warn(['cutscene: the own avatar stopped moving: ' + error,
            (config.selflook && config.selflook.appearance) || ''].join(' ')),
        blocked: (a, b) => {
            const from = new THREE.Vector3(a[0], a[1], a[2]);
            const way = new THREE.Vector3(b[0], b[1], b[2]).sub(from);
            const length = way.length();
            if (length < 0.05) {
                return false;
            }
            sightray.set(from, way.divideScalar(length));
            sightray.near = 0;
            sightray.far = length - 0.05;
            return sightray.intersectObjects(obstacleMeshes(), false).length > 0;
        },
    });
    cutsceneview = () => (cutscene.playing() ? cutscene.camera() : null);
    // The activity's own cut scenes (scene.cutscenes, made in the room editor) join the built-in ones; and in a
    // teacher's preview, a draft the cut-scene editor left (editor_cutscenes) plays once the room is up, saving nothing.
    const ownScenes = () => (Array.isArray(current.doc.cutscenes) ? current.doc.cutscenes : []).forEach((c) => {
        if (c && typeof c.id === 'string') {
            const problems = registerScene(c.id, c.script);
            if (problems.length) {
                // Developer-only: the problems' lang ids and values (vrroomruntime_builtin/problems puts them in words).
                Log.warn('cutscene: ' + c.id + ' not used: '
                    + problems.map((p) => p.key + (p.a === undefined ? '' : ' ' + JSON.stringify(p.a))).join('; '));
            }
        }
    });
    ownScenes();
    if (config.preview && config.cmid) {
        let draft = null;
        try {
            const key = 'mod_vrroom_cutscene_preview_' + config.cmid;
            draft = JSON.parse(window.sessionStorage.getItem(key) || 'null');
            window.sessionStorage.removeItem(key);
        } catch (e) {
            draft = null;
        }
        const script = draft && draft.script ? draft.script : draft;
        if (script && !registerScene('preview-draft', script).length) {
            const rule = {enforcers: Array.isArray(draft.enforcers) ? draft.enforcers : [],
                reset: {show: 'cutscene', cutscene: 'preview-draft', line: String(draft.line || ''),
                    cameras: String(draft.cameras || '')}};
            setTimeout(() => {
                if (cutscene.can(rule)) {
                    cutscene.play(rule, draft.landing || null, () => undefined).catch((e) => Log.warn('cutscene: ' + e));
                } else {
                    Log.warn('cutscene: the draft cannot play in this room (its cameras or doors are missing)');
                }
            }, 2500);
        }
    }
    // The role card for where the student stands; while a cut scene plays their own feet stay where they were, so none.
    let rolespot = '';
    const roleHere = (standing) => {
        if (cutscene.playing()) {
            roleplay.hide();
        } else {
            roleplay.update(standing);
            // A role's spot (stage 3): standing on it takes the role, once each time it is stepped on.
            const spot = roleplay.spotHere();
            if (spot !== rolespot) {
                rolespot = spot;
                const roleid = spot ? session.roleAtSpot(spot) : '';
                if (roleid && !session.getRoles().some((r) => r.id === roleid && r.claimed)) {
                    session.takeRole(roleid);
                }
            }
        }
    };
    const landOn = (rule) => {
        const spawns = spawnsOf(current.doc);
        const landing = spawns.find((sp) => sp.id === rule.reset.landing) || spawns[0];
        return landing ? landing.id : null;
    };
    const resetNotice = (rule) => notify((hrwords.reset || '').replace('{name}', rule.name), 'info');
    const houserules = createHouseRules({
        rules: () => rulesOf(current.doc),
        events: () => session.allEvents().slice(session.roundStart()),
        completed: () => new Set((session.getState().objectives || []).filter((o) => o.status === 'completed')
            .map((o) => o.id)),
        // The course activities completed when the room loaded (runtime.php, activity_gates): seen again on the next load.
        activities: () => doneactivities,
        zone: (id) => zonesOf(current.doc).find((z) => z.id === id) || null,
        inside: (zone, p) => zoneContains(zone, p),
        placed: () => roomplaced,
        feet: () => zonePoint(),
        record: (verb, ruleid) => session.record(verb, 'rule', ruleid, sceneid()),
        // A hidden enforcer says nothing: the next one does.
        placeOf: (id) => (characters.isHidden(id) ? null : characters.placeOf(id)),
        warn: (rule, text, enforcer) => {
            const line = session.fill(text || hrwords.warning || '');
            if (!enforcer || !characters.warn(enforcer, line)) {
                notify(session.saidBy(enforcer, line), 'warning');
            }
        },
        // Stepped back behind a fade, then turned in view to the enforcer who said the warning (in a headset at once,
        // behind the fade: a turn the visitor did not make is not shown there).
        back: (place) => {
            const keep = xrmode ? place.yaw : controls.getYaw();
            fadeAround(() => {
                if (xrmode === 'vr' && xrinput) {
                    xrinput.moveHeadTo(place.position, place.yaw);
                    markPlaced(place.position);
                } else if (!xrmode) {
                    controls.teleport(place.position, keep);
                    turnview = place.turn ? {from: keep, to: place.yaw, t: 0} : null;
                }
            });
        },
        heading: () => (xrmode ? null : controls.getYaw()),
        reset: (rule) => {
            const landing = landOn(rule);
            const land = () => {
                if (landing) {
                    placeAtSpawn(landing);
                }
            };
            if (rule.reset.show === 'cutscene' && cutscene && cutscene.can(rule)) {
                cutscene.play(rule, landing, land).then(() => resetNotice(rule)).catch((e) => {
                    // Shown in the console: why a rule's cut scene was not played (the visitor lands at once).
                    Log.warn('cutscene: not shown: ' + e);
                    land();
                    resetNotice(rule);
                });
                return;
            }
            fadeAround(land, RESET_FADE);
            setTimeout(() => resetNotice(rule), RESET_FADE * 2000);
        },
        now: () => Date.now(),
        busy: () => !!fade || !!switching || !!(cutscene && cutscene.playing()),
        // A rule with from is in force once its from holds (conditions.js facts: what was used, tasks, the clock).
        facts: () => session.conditionFacts(),
    });

    // A "No entry until..." block's tape (houserules.js tapeLine()): a faint band at waist height across its zone, shown
    // until the rule lets this student through. Rebuilt when the room or its rules change; checked twice a second.
    const tapes = new THREE.Group();
    tapes.name = 'vrroom-houserule-tapes';
    scene3.add(tapes);
    let tapekey = '';
    let tapecheck = 0;
    const updateTapes = () => {
        const now = Date.now();
        if (now - tapecheck < 500) {
            return;
        }
        tapecheck = now;
        const rules = rulesOf(current.doc).filter((r) => r.tape);
        const zones = zonesOf(current.doc);
        const key = sceneid() + '|' + JSON.stringify(rules.map((r) => [r.id, zones.find((z) => z.id === r.zone)]));
        if (key !== tapekey) {
            tapekey = key;
            tapes.children.slice().forEach((m) => {
                tapes.remove(m);
                m.geometry.dispose();
                m.material.dispose();
            });
            rules.forEach((r) => {
                const zone = zones.find((z) => z.id === r.zone);
                if (!zone || !Array.isArray(zone.center) || !Array.isArray(zone.size)) {
                    return;
                }
                const line = tapeLine(zone);
                const size = line.axis === 'x' ? [line.length, 0.06, 0.02] : [0.02, 0.06, line.length];
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]),
                    new THREE.MeshBasicMaterial({color: 0xf2c200, transparent: true, opacity: 0.55, depthWrite: false}));
                mesh.position.set(line.position[0], line.position[1], line.position[2]);
                mesh.userData.rule = r.id;
                tapes.add(mesh);
            });
        }
        // Shown while the rule is in force: not cleared, and (a rule with from) once its from holds.
        tapes.children.forEach((m) => {
            m.visible = houserules.inForce(m.userData.rule);
        });
    };

    // Physical things (0.2.6, physics.js): the engine loads only for a room that has some. In a live room that
    // shares a world, one browser simulates and the others follow (live/worldsync); carry.js picks things up.
    const peerfeet = new Map();
    // Multi-holder carry (heavy.js): the piece each other person's hands are on, the piece this visitor's hands are on
    // (helping), and each heavy piece this visitor holds: its last heavyHold().
    const helping = new Map();
    let myhelp = null;
    const heavyholds = new Map();
    // The grip each heavy piece this visitor carries is carried by (holdPose()), kept for the carry.
    const posegrips = new Map();
    // Grip points (heavy.js gripsOf()): a piece several carry, its grips in its own frame and in the world now.
    const gripsHere = (key) => {
        const body = physics.get(key);
        const needs = thingNeeds(key);
        if (!body || !body.object || !body.box || needs <= 1) {
            return null;
        }
        const local = gripsOf({min: body.box.min.toArray(), max: body.box.max.toArray()}, needs);
        const q = body.object.getWorldQuaternion(new THREE.Quaternion());
        const o3 = body.object.getWorldPosition(new THREE.Vector3());
        const world = local.map((g) => new THREE.Vector3(...g.at).applyQuaternion(q).add(o3).toArray());
        return {local: local, world: world, q: q};
    };
    // Who holds which grip of a piece now: the holder (physics) and the helpers (their live state's hc) in this room.
    const gripsTaken = (key) => {
        const grips = gripsHere(key);
        const body = physics.get(key);
        if (!grips || !body || !body.holder) {
            return null;
        }
        const me = camera.getWorldPosition(new THREE.Vector3()).toArray();
        const holderAt = body.holder === 'me' ? me : helperFeet(body.holder);
        if (!holderAt) {
            return null;
        }
        const self = p.live && p.live.isJoined() ? p.live.selfId() : '';
        const helpers = Array.from(helping.entries()).filter(([peer, piece]) => piece === key && helperFeet(peer))
            .map(([peer]) => peer).concat(myhelp === key && self ? [self] : []);
        const taken = assignGrips(grips.world, holderAt, helpers);
        return {grips: grips, holder: taken.holder, helpers: taken.helpers, self: self};
    };
    // How far the front of this visitor's own chest or belly reaches ahead of their head (torsoFront() of their look,
    // live/avatarmodel-lazy, loaded when first needed): a piece they carry, and the spot they help from, keep clear of it.
    // Until it has loaded (a moment), the deepest there is (FRONT_MOST).
    let ownfront = null;
    let ownfrontasked = false;
    const ownFront = () => {
        if (ownfront === null && !ownfrontasked) {
            ownfrontasked = true;
            window.require(['vrroomruntime_builtin/live/avatarmodel-lazy'], (model) => {
                const look = selfLookOf(p);
                ownfront = model.torsoFront((look && look.appearance) || null);
            }, (e) => Log.debug(e));
        }
        return ownfront === null ? FRONT_MOST : ownfront;
    };
    // A held piece several carry, with its helpers' hands on it: level, from the holder's hands forward, the holder's
    // grip (the first) at their hands (carry.js carryPose()), far enough ahead that its near end is clear of their body.
    const carryPose = (key) => {
        const now = heavyholds.get(key);
        const body = physics.get(key);
        if (!now || !now.moving || !now.move || !body || !body.box) {
            posegrips.delete(key);
            return null;
        }
        const here = gripsHere(key);
        const eye = camera.getWorldPosition(new THREE.Vector3());
        const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
        const box = {min: body.box.min.toArray(), max: body.box.max.toArray()};
        const hands = eye.clone().addScaledVector(ahead, handsAhead(ownFront(), box));
        hands.y -= HOLD_HANDS.below;
        const pose = holdPose(THREE, {box: box, needs: thingNeeds(key),
            hands: hands, ahead: ahead, grips: here ? here.world : [], holderAt: eye.toArray(), grip: posegrips.get(key)});
        posegrips.set(key, pose.grip);
        return {position: pose.position, quaternion: pose.quaternion};
    };
    // This visitor's grip of a piece several carry ({grip} for the self view's hands, or {}).
    const ownGrip = (key) => {
        const taken = gripsTaken(key);
        if (!taken) {
            return {};
        }
        const index = key === myhelp ? taken.helpers.get(taken.self) : taken.holder;
        return index === undefined ? {} : {grip: {at: taken.grips.local[index].at, along: taken.grips.local[index].along}};
    };
    // Walking a helper to their end: when it was last asked (ms).
    let helpwalkat = 0;
    // Where that walk was going (floor [x, z]), or null; since when (ms) they have been walked there without arriving.
    let helpgoal = null;
    let helpwalkfrom = 0;
    // Where the piece being helped with was at the last look (world [x, y, z]): moved since, it is being carried.
    let helpwas = null;
    // Whether "You are holding the far end" was said for this help.
    let helpsaid = false;
    // A helper keeps to their end of the piece: walked there (the walk shows), or put there when far behind.
    // Where this helper should stand for the piece they help with (helperSpot), or null.
    const mySpot = () => {
        const taken = myhelp ? gripsTaken(myhelp) : null;
        const mine = taken && taken.helpers.has(taken.self) ? taken.grips.world[taken.helpers.get(taken.self)] : null;
        if (!mine) {
            return null;
        }
        const body = physics.get(myhelp);
        const holder = taken.grips.world[taken.holder];
        const spot = helperSpot(mine, holder, ownFront(),
            body && body.box ? {min: body.box.min.toArray(), max: body.box.max.toArray()} : null);
        // Where they can stand, within reach of their grip (a spot over the woodpile the piece came off is not).
        const floor = controls.getPosition()[1];
        return standableSpot(spot, mine, holder, (at) => controls.freeAt([at[0], floor, at[1]]));
    };
    const keepToEnd = () => {
        const spot = mySpot();
        if (!spot) {
            return;
        }
        const [fx, fy, fz] = controls.getPosition();
        const off = Math.hypot(fx - spot.at[0], fz - spot.at[1]);
        const t = Date.now();
        // Their own camera moves without their input: in a headset only by the comfort jump (a short fade).
        const how = helperMove(off, !!xr.mode, helpwalkfrom ? t - helpwalkfrom : 0);
        helpwalkfrom = how === 'walk' ? helpwalkfrom || t : 0;
        const facing = Math.atan2(-(spot.face[0] - spot.at[0]), -(spot.face[2] - spot.at[1])) * 180 / Math.PI;
        if (how === 'jump' && xr.mode) {
            fadeAround(() => controls.teleport([spot.at[0], fy, spot.at[1]], facing));
        } else if (how === 'jump') {
            controls.teleport([spot.at[0], fy, spot.at[1]], facing);
        } else if (how === 'walk' && (!helpgoal || Math.hypot(helpgoal[0] - spot.at[0], helpgoal[1] - spot.at[1]) > 0.3
                || t - helpwalkat > 2000)) {
            // A new walk only when the end has moved on or the last one has had its time: each call starts the walk
            // afresh (the walk showed a helper asked every 300 ms still 1.9 m off after 5 s).
            helpwalkat = t;
            helpgoal = spot.at.slice();
            controls.walkToGoal([spot.at[0], fy, spot.at[1]], {face: spot.face, nojump: true});
        }
        // Said once, on every device, when they are first moved to their end; after that, each time the holder's turn or
        // jump puts them at their end in one move (being moved by someone else, the one move a helper did not choose: in a
        // headset it is the comfort jump's fade, on a screen a cut).
        if (how !== 'stay' && !helpsaid) {
            helpsaid = true;
            sayCarry('carryfarend');
        } else if (how === 'jump') {
            const body = physics.get(myhelp);
            const name = body && body.holder && body.holder !== 'me' ? peerName(body.holder) : '';
            sayCarry(name ? 'carrymovedwith' : 'carrymovedwithsomeone', name);
        }
    };
    const helperFeet = (peerid) => (peerfeet.has(peerid) && !peerfeet.get(peerid).seated ? peerfeet.get(peerid).feet : null);
    const worldAt = (key) => {
        const body = physics.get(key);
        return body && body.object ? body.object.getWorldPosition(new THREE.Vector3()).toArray() : null;
    };
    const thingNeeds = (key) => {
        const id = String(key).split('#')[0];
        const things = (Array.isArray(current.doc.props) ? current.doc.props : [])
            .concat(Array.isArray(current.doc.interactables) ? current.doc.interactables : []);
        return needsOf(things.find((x) => x && x.id === id));
    };
    // What another person holds, and the piece their hands are on helping, for their avatar's arms.
    const heldlists = new Map();
    const tellHeld = (peerid) => {
        const list = (heldlists.get(peerid) || []).map((h) => Object.assign({}, h));
        const piece = helping.get(peerid);
        const object = piece && !list.some((h) => h.key === piece) ? (physics.get(piece) || {}).object : null;
        if (object && list.length < 2) {
            list.push({key: piece, object: object, hand: null});
        }
        const torch = night ? night.torches.modelOf(peerid) : null;
        if (torch && list.length < 2) {
            list.push({key: 'vrroom-torch', object: torch, hand: null});
        }
        // A piece several carry: the grip this person's hands close on (heavy.js; in the piece's frame, see gripsOf()).
        list.forEach((h) => {
            const taken = gripsTaken(h.key);
            if (!taken) {
                return;
            }
            const index = h.key === piece ? taken.helpers.get(peerid) : taken.holder;
            if (index !== undefined) {
                h.grip = {at: taken.grips.local[index].at, along: taken.grips.local[index].along};
            }
        });
        if (avatars && typeof avatars.setHeld === 'function') {
            avatars.setHeld(peerid, list);
        }
    };
    // This visitor's hands on a piece someone else holds: kept on (live state hc) until the holder lets go or they walk
    // off; walked to their end (keepToEnd()).
    const startHelping = (key) => {
        myhelp = key;
        helpsaid = false;
        if (p.live && typeof p.live.setHelping === 'function') {
            p.live.setHelping(key);
        }
        sayCarry('carryhelping');
    };
    // This visitor's hands off the piece they helped with.
    const stopHelping = (say) => {
        myhelp = null;
        helpsaid = false;
        helpgoal = null;
        helpwalkfrom = 0;
        helpwas = null;
        if (p.live && typeof p.live.setHelping === 'function') {
            p.live.setHelping('');
        }
        if (say) {
            sayCarry('carryhelpoff');
        }
    };
    // X (put down) while helping: this visitor lets go of their end.
    const letGoHelp = (e) => {
        if (!myhelp || !e || e.code !== 'KeyX' || e.repeat) {
            return false;
        }
        stopHelping(true);
        return true;
    };
    // Every frame: a helper's hands come off when the holder lets go or the helper walks beyond reach.
    const helpStep = () => {
        if (!myhelp) {
            return;
        }
        const body = physics.get(myhelp);
        const at = worldAt(myhelp);
        const me = camera.getWorldPosition(new THREE.Vector3()).toArray();
        const carried = !!at && !!helpwas && helpDistance(helpwas, at) > 0.01;
        helpwas = at;
        if (!stillHelping({holder: body && body.holder ? body.holder : '', distance: at ? helpDistance(me, at) : Infinity,
                carried: carried})) {
            stopHelping(true);
            return;
        }
        keepToEnd();
    };
    // Every frame, for a heavy piece this visitor holds in a live room: it moves only while enough hands are on it; a
    // helper too few once it has moved puts it down.
    const heavyMayMove = (key) => {
        const needs = thingNeeds(key);
        const at = worldAt(key);
        if (needs <= 1 || !at || !(p.live && p.live.isJoined())
                || (session.evaluatoroptions && session.evaluatoroptions.groupalone)) {
            heavyholds.delete(key);
            return true;
        }
        const was = heavyholds.get(key);
        const now = heavyHold(was, needs, helpersNear(helping, key, at, helperFeet),
            {on: helpersOn(helping, key, helperFeet), now: Date.now()});
        heavyholds.set(key, now);
        if (!was && now.more) {
            sayCarry('carrywaiting', now.more);
        }
        if (now.drop) {
            heavyholds.delete(key);
            // After this frame's carry step: put down where it is.
            window.setTimeout(() => {
                if (carry.holding() === key) {
                    carry.key({code: 'KeyX', repeat: false, preventDefault: () => null});
                    sayCarry('carryputheavy', needs);
                }
            }, 0);
        }
        return now.move;
    };
    // Whether the room shown has loaded: its models and its physics (or it has none). Until then this browser does not
    // drive the room's world nor take what its authority sends (live/worldsync loaded()).
    let roomloaded = false;
    const worldoffs = p.live && typeof p.live.on === 'function' ? [
        p.live.on('pose', ({peerid, pose}) => {
            if (pose && Array.isArray(pose.h) && pose.sc === sceneid()) {
                peerfeet.set(peerid, {feet: [pose.h[0], pose.h[1] - EYE, pose.h[2]], head: pose.h.slice(0, 3), seated: !!pose.s});
            } else {
                peerfeet.delete(peerid);
            }
            if (night) {
                night.torches.told(peerid, pose && pose.sc === sceneid() ? pose.lt || null : null, (spec) => handwork.endsOf(spec));
            }
        }),
        p.live.on('peerleft', ({peerid}) => {
            peerfeet.delete(peerid);
            if (night) {
                night.torches.told(peerid, null);
            }
            if (helping.delete(peerid)) {
                tellHeld(peerid);
            }
        }),
        // The piece another person's hands are on (their live state's hc, heavy.js): their avatar's hands go on it.
        p.live.on('peerstate', ({peerid, state}) => {
            const piece = state && typeof state.hc === 'string' ? state.hc : '';
            if ((helping.get(peerid) || '') !== piece) {
                helping.set(peerid, piece);
                tellHeld(peerid);
            }
        }),
        p.live.on('world', ({peerid, message}) => worldsync.receive(peerid, message)),
    ] : [];
    // The person menu (personview.js): right click or long press on an avatar, the live panel's Actions.
    personview = p.live && p.live.persons ? createPersonView(THREE, {
        stage: stage, canvas: canvas, camera: camera, viewCamera: () => viewCamera(), live: p.live, config: config,
        controls: controls,
        avatars: () => avatars,
        // A room character nearer along the pointer's ray than the person hovered hides them (recheck 1149, 2026-12-22).
        nearer: (ray, distance) => characters.distanceAlong(ray) < distance,
        sceneid: () => sceneid(),
        peerFeet: (peerid) => (peerfeet.has(peerid) ? peerfeet.get(peerid).feet : null),
        goTo: (scene, spawn, after) => goTo(scene, spawn, after),
        // Whether this visitor may follow somebody into another room (follow.js): not past a door closed to them.
        mayFollowTo: (scene, leader) => mayFollowTo(scene, {scenes: scenes,
            teacher: !!(p.live.persons.people.peer(leader) || {}).moderate,
            visited: (id) => id === sceneid()
                || session.allEvents().some((e) => e.verb === 'entered' && e.type === 'scene' && e.id === id),
            locked: (id) => session.isObjectLocked(id) || session.getState().hidden.has(id)}),
        travel: (fn) => director.travel(fn, travelOptions),
        ownMoved: () => ownMoved(),
        // The group talk orbs of the room I am in, and an orb's colour (its members' ring).
        orbs: () => (Array.isArray(current.doc.interactables) ? current.doc.interactables : [])
            .filter((item) => item && item.kind === 'orb'),
        orbColour: (orbid) => {
            const orb = findItem(orbid);
            return orb && orb.kind === 'orb' ? orbColourOf(orb) : null;
        },
        // In a headset (or AR without the page's overlay) the menu is an in-world bar (xrbar.js).
        xr: {active: () => worldPanels(), scene: scene3, rays: () => (xrinput ? xrinput.getRays() : [])},
        // House rules a student at one of their role-play places lets others through (the guard at the scanner).
        letThrough: {
            rules: (peerid) => {
                const here = roleplay.spotHere();
                return here && peerfeet.has(peerid)
                    ? rulesOf(current.doc).filter((r) => r.roles.includes(here)).map((r) => r.id) : [];
            },
            // Taken only while the sender stands at a role-play place of the rule; recorded once a rule.
            received: (from, ruleids) => {
                const feet = (peerfeet.get(from) || {}).feet;
                const spot = feet ? roleplay.spotAt(feet) : '';
                const rules = spot ? rulesOf(current.doc).filter((r) => ruleids.includes(r.id) && r.roles.includes(spot))
                    : [];
                rules.forEach((r) => {
                    const status = houserules.status(r.id);
                    if (status && !status.cleared) {
                        session.record('interacted', 'rule', r.id, sceneid());
                    }
                });
                return rules.length > 0;
            },
        },
    }) : null;
    const peerName = (peerid) => {
        const peer = p.live ? (p.live.getPeers() || []).find((x) => x.peerid === peerid) : null;
        return peer && peer.name ? peer.name : '';
    };
    const physics = createPhysics(THREE, {
        loadEngine: () => new Promise((resolve, reject) => {
            window.require(['vrroomruntime_builtin/rapier-lazy'], (module) => resolve(module.default || module), reject);
        }),
        // The room itself, and what a teacher placed that does not move.
        staticMeshes: () => {
            const list = [];
            const add = (object) => {
                if (object) {
                    object.traverse((node) => {
                        if (node.isMesh && !node.userData.vrroomWater) {
                            list.push(node);
                        }
                    });
                }
            };
            const handle = current.handle;
            if (handle.environment && !handle.environment.panorama) {
                add(handle.environment.group);
            }
            handle.props.forEach((record) => (record.prop && record.prop.physics ? null : add(record.mesh)));
            handle.items.forEach((record) => (record.kind === 'model' && !(record.item && record.item.physics)
                ? add(record.group) : null));
            return list;
        },
        walkmesh: () => !!(current.handle.environment && current.handle.environment.walk),
        people: () => [{id: 'me', feet: controls.getPosition(), seated: seats.current() > 0}]
            .concat(Array.from(peerfeet.entries()).map(([id, f]) => ({id: id, feet: f.feet, seated: f.seated}))),
        // A plate pressed down for the first time in this room counts as using it (a task "put weight on the tub"),
        // for everyone in the room at that moment.
        onPlate: (id, down, first) => {
            if (down && first) {
                session.record('interacted', 'object', id, sceneid());
                playDoor();
            }
        },
        onMoved: () => {
            obstacleversion++;
        },
    });
    // What the avatars were told each visitor holds (peer id → keys), for the test hook.
    const heldtold = new Map();
    // A live room's meters for the whole room (DESIGN-shared-state §3): the driver keeps them, everyone follows.
    const sharedroom = createSharedRoom({
        graph: session.graph,
        serverNow: () => (Date.now() + (Number(session.clockoffset) || 0)) / 1000,
        selfId: () => (p.live && p.live.isJoined() ? p.live.selfId() : ''),
        isAuthority: () => worldsync.isAuthority(),
        isShared: () => worldsync.isShared(),
        share: (key, value) => worldsync.share(key, value),
        ownPressure: () => {
            const tp = session.evaluatoroptions ? session.evaluatoroptions.timepressure : undefined;
            return Number.isFinite(tp) ? tp : 1;
        },
        // A room started afresh here (empty, or a reload) carries on from the server's replay of it.
        fetchRoom: () => session.fetchRoom(),
    });
    session.setSharedRoom(sharedroom);
    const worldsync = createWorldSync({
        physics: physics,
        sharedKeys: () => ({...sharedroom.sharedKeys(), ...strikeroom.sharedKeys()}),
        onShared: (peerid, key, value) => {
            if (!strikeroom.onShared(key, value)) {
                sharedroom.onShared(peerid, key, value);
            }
        },
        onSharedState: (state) => {
            sharedroom.onSharedState(state);
            strikeroom.onSharedState(state);
        },
        characters: characters,
        live: () => (p.live && p.live.isJoined() ? p.live : null),
        sceneid: () => sceneid(),
        // Where another visitor stands, for the authority's reach checks.
        whereIs: (peerid) => (peerfeet.has(peerid) ? peerfeet.get(peerid).feet : null),
        seatedHead: (peerid) => (peerfeet.has(peerid) && peerfeet.get(peerid).seated ? peerfeet.get(peerid).head : null),
        loaded: () => roomloaded,
        // A room's day: everyone in a live room counts it from the same second (the driver's).
        dayStart: () => (daylight && daylight.cycles() ? daySince() : null),
        onDayStart: (second) => {
            sharedday = second;
        },
        // A take lost to someone else's: of a piece several carry, still within reach, this visitor helps at the other
        // grip instead (two learners grabbing the same log at once); the took was recorded when they took it.
        onLost: (key, holder) => {
            const at = worldAt(key);
            const me = camera.getWorldPosition(new THREE.Vector3()).toArray();
            const how = afterLostTake({needs: thingNeeds(key), live: !!(p.live && p.live.isJoined()), holder: holder,
                distance: at ? helpDistance(me, at) : Infinity});
            heavyholds.delete(key);
            ride.lost(key);
            carry.lost(key, holder ? peerName(holder) : '', how === 'help');
            if (how === 'help') {
                startHelping(key);
            }
        },
        // A piece someone else's rules used up: this browser drives, so it uses it up for everyone (DESIGN-shared-state §3).
        onUseUp: (piece, seconds) => deliveries.useUpFor(piece, seconds),
        // What another visitor holds, for their avatar's arms (VR Avatar's half, when the layer has it).
        onHeld: (peerid, list) => {
            heldtold.set(peerid, list.map((h) => h.key));
            heldlists.set(peerid, list);
            tellHeld(peerid);
        },
        // Reset: everything back where it stood when the room was built, for everyone here (each is told).
        onReset: () => {
            ride.reset();
            carry.reset();
            physics.load(current.handle, current.doc, {restart: true}).then((on) => {
                obstacleversion++;
                replayDeliveries();
                return on;
            }).catch((e) => Log.debug(e));
            getString('resetroomdone', 'vrroomruntime_builtin').then((text) => announce(root, text)).catch((e) => Log.debug(e));
        },
    });
    // In a live room, what this visitor holds is said again every KEEPALIVE_MS from a timer, frames or not: a frame
    // stall or a quick tab switch does not take a carried piece away (worldsync HOLD_TIMEOUT). Stopped with the room.
    const keepalive = p.live ? window.setInterval(() => worldsync.keepAlive(), KEEPALIVE_MS) : null;
    // Said to screen readers; what a sighted visitor would otherwise miss is shown too (someone else has it, nothing to
    // pick up or pour, spilt, too heavy alone, helping).
    const sayCarry = (key, a) => getString(key, 'vrroomruntime_builtin', a).then((text) => (SHOWN_CARRY.includes(key)
        ? notify(text, 'info') : announce(root, text))).catch((e) => Log.debug(e));
    const carry = createCarry(THREE, {
        camera: camera,
        physics: physics,
        sync: worldsync,
        root: () => current.handle.root,
        seated: () => seats.current() > 0,
        size: () => canvas.getBoundingClientRect(),
        surfaces: () => obstacleMeshes().concat(physics.objects()),
        say: sayCarry,
        // The first pick-up of a thing counts as using it (a "pick up the bucket" task), with every_grip each one; a locked one
        // stays put.
        onTake: (key) => {
            const id = key.split('#')[0];
            // Too heavy for one (physics.needs, stage 4): alone it stays put; in a live room a second pair of hands helps.
            const needs = thingNeeds(key);
            if (needs > 1) {
                const body = physics.get(key);
                const at = body && body.object ? body.object.getWorldPosition(new THREE.Vector3()) : null;
                const how = pickUp({needs, live: !!(p.live && p.live.isJoined()),
                    groupalone: !!(session.evaluatoroptions && session.evaluatoroptions.groupalone),
                    holder: body && body.holder ? body.holder : '',
                    distance: at ? at.distanceTo(camera.getWorldPosition(new THREE.Vector3())) : Infinity});
                if (how === 'alone') {
                    sayCarry('carryheavy', needs);
                    return false;
                }
                if (how === 'help') {
                    deliveries.taken(key);
                    startHelping(key);
                    return false;
                }
                heavyholds.delete(key);
            }
            if (!isGripKnown(id)) {
                const status = session.record('interacted', 'object', id, sceneid());
                if (status === 'locked') {
                    showLocked(id);
                    return false;
                }
                grabbed.add(id);
            }
            deliveries.taken(key);
            return true;
        },
        // Each pick-up is a "took" of the piece, each let-go may become a delivery into a zone (deliveries.js).
        onRelease: (key) => {
            heavyholds.delete(key);
            deliveries.released(key);
        },
        mayMove: (key) => heavyMayMove(key),
        carryPose: (key) => carryPose(key),
        onTip: (key, way) => !!heldthings && heldthings.onTip(key, way),
        reduced: () => reducedMotion(),
    });
    // Things ridden (physics.ride: a bicycle, a cart; ride.js): got on like a seat, driven with the move keys or the stick.
    const ride = createRide(THREE, {
        camera: camera,
        physics: physics,
        sync: worldsync,
        controls: controls,
        root: () => current.handle.root,
        say: sayCarry,
        // Getting on counts as using it (a "ride the bicycle" task); a locked one stays put.
        onMount: (key) => {
            const id = key.split('#')[0];
            if (!isGripKnown(id)) {
                const status = session.record('interacted', 'object', id, sceneid());
                if (status === 'locked') {
                    showLocked(id);
                    return false;
                }
                grabbed.add(id);
            }
            return true;
        },
    });
    // Carried pieces: took and carried, and the pieces the room's rules use up (remove_object) and bring back.
    const deliveries = createDeliveries({
        record: (verb, type, id, piece) => session.record(verb, type, id, sceneid(), piece),
        zoneAt: (piece) => {
            const body = physics.get(piece);
            if (!body || !body.object || !current.handle.root) {
                return null;
            }
            const at = current.handle.root.worldToLocal(body.object.getWorldPosition(new THREE.Vector3()));
            const zone = zonesOf(current.doc).find((z) => !zoneHidden(z.id) && zoneContains(z, [at.x, at.y, at.z]));
            return zone ? zone.id : null;
        },
        remove: (piece) => physics.remove(piece),
        restore: (piece) => physics.restore(piece),
        // Used up by this browser's rules: in a live room, for everyone (the driver's state says so).
        onUsed: (piece, seconds) => worldsync.useUp(piece, seconds),
        pieces: () => physics.keys().filter((key) => {
            const body = physics.get(key);
            return !!(body && body.carry);
        }),
        respawnOf: (thing) => {
            const things = (Array.isArray(current.doc.props) ? current.doc.props : [])
                .concat(Array.isArray(current.doc.interactables) ? current.doc.interactables : []);
            const prop = things.find((x) => x && x.id === thing);
            const every = prop && prop.physics && prop.physics.respawn ? Number(prop.physics.respawn.every) : NaN;
            return every > 0 ? every : null;
        },
        now: () => session.attemptSeconds(),
    });
    usedUpPieces = () => deliveries.usedUp();
    // The pieces the attempt has used up and are not back yet, once the room's things are built.
    const replayDeliveries = () => {
        deliveries.reset();
        deliveries.replay(session.local.effects, session.allEvents());
    };
    // The buttons for a carried thing (touch, and the keyboard by Tab).
    carry.bindBar(region(root, 'vrroom-carrybar'));
    // The Get off button while riding: on a screen the thing ridden is under the view, beyond a click.
    ride.bindBar(region(root, 'vrroom-ridebar'));
    // Rides along a line (an item's line; lineride.js): a boat, a whale, a lift.
    const ridebar = region(root, 'vrroom-ridebar');
    const ridealong = ridebar.querySelector('[data-ride="along"]');
    ridebar.addEventListener('click', (e) => {
        if (e.target && typeof e.target.closest === 'function' && e.target.closest('[data-ride="off"]')) {
            linerides.getOff();
            canvas.focus({preventScroll: true});
        }
        if (e.target && typeof e.target.closest === 'function' && e.target.closest('[data-ride="along"]')) {
            linerides.choose(ridealong.getAttribute('aria-pressed') !== 'true');
        }
    }, {signal: pagelisteners.signal});
    const linerides = createLineRides(THREE, {
        controls: controls,
        items: () => (isPanorama() || !Array.isArray(current.doc.interactables) ? [] : current.doc.interactables),
        objectOf: (id) => current.handle.objectOf(id),
        isThere: (id) => !session.getState().hidden.has(id),
        record: (id) => session.record('interacted', 'object', id, sceneid()),
        locked: (id) => showLocked(id),
        now: () => performance.now(),
        clock: () => Date.now() / 1000,
        reduced: () => reducedMotion(),
        isWorn: () => !!xrmode,
        fade: (move) => {
            if (fade) {
                return false;
            }
            fadeAround(move);
            return true;
        },
        changed: () => showHidden(),
        carried: (on) => {
            incarriage = on;
            stage.classList.toggle('vrroom-carried', on);
        },
        bar: (on, choice) => {
            ridebar.classList.toggle('d-none', !on);
            ridealong.classList.toggle('d-none', choice === null);
            ridealong.setAttribute('aria-pressed', String(choice === true));
            ridealong.classList.toggle('active', choice === true);
        },
        ask: () => getStrings(['ridealong', 'rideatonce'].map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
            .then(([ride, once]) => askInHeadset({title: ride, lines: [], yes: ride, no: once})),
    });
    openGates = () => linerides.gates();
    isUnderWay = (id) => linerides.moves(id);
    // Frames this slow in a row make a driving browser give up driving (its things would crawl for everyone).
    // Whether this browser's frames are too slow to drive a shared room well (live/driver, with hysteresis).
    const slowmeter = createSlowMeter();
    let xrhidden = false;
    let oldserversaid = false;
    /**
     * Leave the room's world before the room changes (sceneid() still the room left): a browser that drove it says so
     * at once, nothing stays held, and the old room's physics is freed (a load still on its way is dropped).
     */
    const leaveWorld = () => {
        worldsync.leaveRoom();
        linerides.leave();
        ride.reset();
        carry.reset();
        if (myhelp) {
            stopHelping(false);
        }
        heavyholds.clear();
        physics.dispose();
        roomloaded = false;
        showResetRoom();
    };
    const startPhysics = (handle) => {
        if (stopped || handle !== current.handle) {
            return;
        }
        ride.reset();
        carry.reset();
        worldsync.enterRoom();
        linerides.load();
        physics.load(handle, current.doc).then((on) => {
            if (stopped || handle !== current.handle) {
                return false;
            }
            if (on) {
                obstacleversion++;
                replayDeliveries();
            }
            roomloaded = true;
            showResetRoom();
            return on;
        }).catch((e) => {
            Log.debug(e);
            // The engine did not load: this browser shows the room without its physics and never drives it.
            return !stopped && handle === current.handle ? getString('physicsfailed', 'vrroomruntime_builtin') : null;
        }).then((text) => {
            if (typeof text === 'string') {
                notify(text, 'warning');
            }
            return null;
        }).catch((error) => Log.debug(error));
    };
    const updatePhysics = (dt) => {
        const wasslow = slowmeter.slow();
        const slow = slowmeter.sample(dt * 1000, performance.now());
        if (slow !== wasslow) {
            worldsync.setSlow(slow);
        }
        // In a shared live room, the room's meters are the room's (session evaluator, shared option).
        session.setSharedPresence(worldsync.isShared());
        if (!physics.active()) {
            // A room without physical things still shares whom its characters face, and its driver (and readiness).
            worldsync.update();
            return;
        }
        if (!oldserversaid && p.live && p.live.isJoined() && !p.live.sharesWorld()) {
            // An older companion cannot carry world messages: each visitor runs the room's things alone.
            oldserversaid = true;
            getString('worldnotshared', 'vrroomruntime_builtin').then((text) => notify(text, 'info')).catch((e) => Log.debug(e));
        }
        carry.update();
        helpStep();
        deliveries.step();
        worldsync.update();
        physics.step(dt);
    };
    // On the renderer, which outlives this start (glcontext.js): taken away in stop().
    const onXrStart = () => {
        const session = renderer.xr.getSession();
        if (session) {
            session.addEventListener('visibilitychange', () => {
                // A headset taken off (the session hidden) stops driving the room's physics at once.
                xrhidden = session.visibilityState !== 'visible';
                worldsync.setAway(document.hidden || xrhidden);
            });
        }
    };
    renderer.xr.addEventListener('sessionstart', onXrStart);
    // A teacher's "Reset this room's puzzle": things, plates, doors and fills back to the start, for everyone.
    const resetbutton = root.querySelector('[data-action="vrroom-resetroom"]');
    const showResetRoom = () => {
        // The carrying keys in the key guide, for a room with physical things.
        root.querySelectorAll('[data-guide-carry]').forEach((row) => row.classList.toggle('d-none', !physics.active()));
        if (resetbutton) {
            resetbutton.classList.toggle('d-none', !(config.canresetroom && physics.active()));
        }
    };
    /**
     * The reset button: carried out by the room's authority, this browser or (for someone previewing) the one that
     * drives. A manager inside an attempt in a live room is a visitor like the others: they are told how to do it.
     */
    const onResetRoom = () => {
        if (worldsync.canReset()) {
            worldsync.reset();
        } else {
            getString('resetroompreview', 'vrroomruntime_builtin').then((text) => notify(text, 'info'))
                .catch((e) => Log.debug(e));
        }
    };
    if (resetbutton) {
        resetbutton.addEventListener('click', onResetRoom);
    }
    characterPosts = () => characters.posts();
    characterSeats = () => characters.seats();
    // Creatures (creatures.js): the cat's body code loads only for a room that has one.
    const creatures = createCreatures(THREE, {
        loader: new GLTFLoader(),
        obstacles: () => obstacleMeshes(),
        loadModel: (bird) => new Promise((resolve, reject) => {
            window.require(['vrroomruntime_builtin/live/' + (bird ? 'bird-lazy' : 'creature-lazy')], resolve, reject);
        }),
        // In a live room one browser drives the creatures (the lowest peer id in the room) and the others show
        // what it sends with its poses ("actors1").
        drives: () => !p.live || !p.live.isJoined() || p.live.drivesActors(sceneid()),
        publish: (actors) => publishActors('creatures', actors),
        reduced: () => reducedMotion(),
        // Who is in the room: the visitor's feet and the others' (live), for the creatures to keep away from.
        people: () => [{id: 'me', pos: controls.getPosition()}].concat(avatars
            ? avatars.getPeerPositions3D().map((pos, i) => ({id: 'peer' + i, pos: [pos[0], pos[1] - EYE, pos[2]]})) : []),
    });
    // A slide shown by someone else in the live room (followSlides()).
    const unslides = followSlides(p.live, screens, config);
    const unactors = followActors(p.live, creatures, sceneid).concat(followActors(p.live, characters, sceneid));
    // Stages: a speaker on one is heard by the whole live room (live/voice, live/stage).
    const unstages = followStages(p.live, root);
    const setStages = () => {
        const voice = p.live && typeof p.live.getVoice === 'function' ? p.live.getVoice() : null;
        if (voice && typeof voice.setStages === 'function') {
            const environment = current.doc.environment || {};
            voice.setStages(isPanorama() ? [] : environment.stages || [], Number(config.stagevoice) !== 0);
        }
    };
    // Sound: the HUD's switch, and the audio context made on the first click or key in the room.
    const unbindsound = bindSoundButton(stage.querySelector('[data-action="vrroom-sound-toggle"]'));
    stage.addEventListener('pointerdown', primeSound);
    stage.addEventListener('keydown', primeSound);
    // The first place: the saved one when a person still fits there, else a free spot at the start point.
    const placeFirst = (place) => {
        current.handle.root.updateMatrixWorld(true);
        if (isPanorama()) {
            // The centre of the photo, facing the saved direction or the start point's.
            const yaw = place && Number.isFinite(Number(place.yaw)) ? Number(place.yaw) : safeSpawn(null).yaw;
            controls.teleport([0, 0, 0], yaw);
            rememberSpawn(null, place || null);
            return;
        }
        if (place && controls.canStand(vec3(place.position, [0, 0, 0]))) {
            controls.teleport(place.position, place.yaw);
            rememberSpawn(null, place);
            return;
        }
        // A room that begins in the air (a fly-only one is so from here on).
        if (roomFlight(current.doc.environment).start !== null) {
            controls.setFlyOnly(current.doc.environment.movement === 'fly');
        }
        if (placeInAir(null)) {
            return;
        }
        // A room with an authored opening view starts there, after a short establishing sweep (arrival.js).
        const view = current.doc.environment ? current.doc.environment.view : null;
        if (view && startAtView(THREE, view, {controls: controls, director: director, eye: EYE, walk: currentWalk(),
                bounds: current.handle.environment.bounds,
                avoid: (avatars ? avatars.getPeerPositions() : []).concat(characterSpots()),
                blockers: walkMeshes()})) {
            rememberSpawn(null, null);
            return;
        }
        const spot = safeSpawn(null);
        controls.teleport(spot.position, spot.yaw);
        rememberSpawn(null, null);
        markAtStart(null);
    };
    // After the look and the hidden objects are applied: hidden objects are no obstacles.
    applyLook();
    applyState();
    controls.setFlight(roomFlight(current.doc.environment));
    placeFirst(resume);
    director.arrive();
    // A visitor who chose to fly takes off once the opening sweep (if any) is over.
    const flyWhenSettled = () => {
        if (stopped || (chosenpace !== 'fly' && chosenpace !== 'noclip')) {
            return;
        }
        if (typeof director.isSweeping === 'function' && director.isSweeping()) {
            setTimeout(flyWhenSettled, 200);
            return;
        }
        resumePace();
    };
    flyWhenSettled();

    // Where zones are tested from: the walking position, or the head in VR and mixed reality (null: no zones now).
    // Flying too: the point is the flier's feet (the eye less 1.6 m; in VR the rig's floor under the head).
    // A zone box stands about 3 m tall from its floor, so flying high over a station does not fire it,
    // while landing on it or hovering low over it does.
    const zonePoint = () => {
        if (!xrmode) {
            return controls.getPosition();
        }
        if (xrmode === 'vr' || (xrmode === 'mr' && placed)) {
            const head = camera.getWorldPosition(new THREE.Vector3());
            current.handle.root.worldToLocal(head);
            // In VR the rig stands on the floor (a walk mesh's level, else 0); mixed reality stays on the room's floor.
            return [head.x, xrmode === 'vr' ? rig.position.y : 0, head.z];
        }
        return null;
    };

    // The visitor moved themselves (see markPlaced): the room's placement no longer excuses them, and a closed
    // zone they still stand in counts as walked into now (a zone newly entered is found by testZones as usual).
    const ownMoved = () => {
        roomplaced = null;
        houserules.moved();
        const p = zonePoint();
        if (!p) {
            return;
        }
        Array.from(inside).forEach((id) => {
            const zone = zonesOf(current.doc).find((z) => z.id === id);
            if (zone && zoneContains(zone, p)) {
                houserules.entered(id);
            }
        });
    };

    // Portals, each frame: the last step of a led walk is still led.
    const watchPortals = () => {
        portalwalk.update();
        ledwalk = ledwalk && controls.isWalking();
    };

    // Zones, each frame.
    const testZones = () => {
        const p = zonePoint();
        if (!p || restarting) {
            return;
        }
        zonesOf(current.doc).forEach((zone) => {
            const isinside = !zoneHidden(zone.id) && zoneContains(zone, p);
            if (isinside && !inside.has(zone.id)) {
                inside.add(zone.id);
                arriveInZone(zone);
            } else if (isinside && underfoot.stepped(zone.id, p)) {
                arriveInZone(zone);
            } else if (!isinside && inside.has(zone.id)) {
                inside.delete(zone.id);
                awaiting.delete(zone.id);
                underfoot.drop(zone.id);
                if (enteredrecorded.has(zone.id)) {
                    enteredrecorded.delete(zone.id);
                    session.record('exited', 'zone', zone.id, sceneid());
                }
            }
        });
    };

    // A tap on a zone box in AR counts as visiting it (the list view rule).
    const tapZone = (zoneid) => {
        if (zoneHidden(zoneid)) {
            return;
        }
        if (session.isZoneLocked(zoneid)) {
            showLocked(zoneid);
            return;
        }
        if (session.record('interacted', 'zone', zoneid, sceneid()) === 'locked') {
            showLocked(zoneid);
        }
    };

    // Select with a controller ray, a hand or a screen tap.
    const onXrSelect = (object) => {
        if ((xrmode === 'ar' || xrmode === 'mr') && !placed) {
            placeRoom();
            return true;
        }
        // Inside an exhibit: its board's buttons; during a ride, any select stops it.
        if (insideview.select(object)) {
            return true;
        }
        if (!object) {
            return false;
        }
        if (selectOverlay(object) || characters.selectRay(object)) {
            return true;
        }
        const pad = padOf(object);
        if (pad) {
            if (xrmode === 'vr') {
                usePad(pad);
            }
            return true;
        }
        return selectPickable(object);
    };

    /**
     * A select on a button of the wrist.
     *
     * @param {Object} object The object selected.
     * @returns {boolean} Whether it was one.
     */
    const selectWrist = (object) => {
        if (wrist.isMenu(object) && xrmenu) {
            xrmenu.open();
            return true;
        }
        if (wrist.isBag(object)) {
            return toggleXrBag();
        }
        if (wrist.isExit(object)) {
            xr.exit();
            return true;
        }
        return false;
    };

    /**
     * A select on what floats over the room in XR: the panels, the wrist's exit, and in a headset the slides, seats,
     * screens and exhibits.
     *
     * @param {Object} object The object selected.
     * @returns {boolean} Whether it was used.
     */
    const selectOverlay = (object) => {
        if (personview && personview.selectXr(object)) {
            return true;
        }
        if ([xrpanels, xrtalk, xrbag, xrmenu, xrtools].some((card) => card && card.select(object))) {
            return true;
        }
        if (wrist && selectWrist(object)) {
            return true;
        }
        return xrmode === 'vr' && !characters.tour.asks() && (slides.select(object) || seats.select(object)
            || screens.select(object) || exhibits.select(object));
    };

    /**
     * A select on a thing of the room: an interactable is used; a zone is entered by a tap in AR.
     *
     * @param {Object} object The object selected.
     * @returns {boolean} Whether it was a thing of the room.
     */
    const selectPickable = (object) => {
        const found = current.handle.findPickable(object);
        if (!found) {
            return false;
        }
        if (found.kind === 'interactable') {
            if (xrmode === 'vr' && linerides.click(found.id)) {
                return true;
            }
            activate(findItem(found.id));
        } else if (found.kind === 'zone' && xrmode === 'ar') {
            tapZone(found.id);
        }
        return true;
    };

    const ensureXrInput = () => {
        if (xrinput) {
            return xrinput;
        }
        xrinput = createXrInput(THREE, renderer, rig, {
            camera: camera,
            getTargets: () => {
                const targets = [];
                if (xrpanels && xrpanels.isOpen()) {
                    targets.push(...xrpanels.getTargets());
                }
                if (xrtalk) {
                    targets.push(...xrtalk.getTargets());
                }
                if (xrbag) {
                    targets.push(...xrbag.getTargets());
                }
                if (xrmenu) {
                    targets.push(...xrmenu.getTargets());
                }
                if (xrtools) {
                    targets.push(...xrtools.getTargets());
                }
                targets.push(...characters.rayTargets());
                if (wrist) {
                    targets.push(...wrist.getTargets());
                }
                if (personview) {
                    targets.push(...personview.xrTargets());
                }
                targets.push(...pads.map((pad) => pad.ring));
                targets.push(...insideview.targets());
                if (handwork) {
                    targets.push(...handwork.objects());
                }
                // Not the room model: testing every triangle of it each frame drops frames in a headset
                // (FLICKER-2026-11-23). It stops the ray on select only (getBlockers).
                const envgroup = current.handle.environment ? current.handle.environment.group : null;
                return targets.concat(current.handle.pickTargets().filter((target) => target !== envgroup))
                    .concat(physics.carryables());
            },
            // The light in a doorway must not stop the jump into it: worked out once for each room.
            scenery: () => sceneryNow().map((id) => current.handle.items.get(id)).filter((record) => record)
                .map((record) => record.group),
            getBlockers: () => {
                const env = current.handle.environment;
                return env && !env.panorama && env.group ? [env.group] : [];
            },
            // A prop is only to be looked at; everything else pointed at does something.
            usable: (object) => {
                const found = current.handle.findPickable(object);
                return !found || found.kind === 'interactable';
            },
            // What stops the walker ends a jump too, when it is as high as one is: a wall, a shut door.
            getWalls: () => walkMeshes(),
            walk: () => currentWalk(),
            // Carried by an exhibit, the sticks only turn.
            movement: () => (headcarry.id() === null ? controls.getMovement() : 'walk'),
            flight: () => roomFlight(current.doc.environment),
            reducedMotion: () => reducedMotion(),
            onFlyToggle: () => vrFlyToggle(),
            onMenu: () => callMenu(),
            onLeave: () => xr.exit(),
            // On foot with the sticks, as with the keys on a screen.
            walkAllowed: () => !carriedAlong() && !incarriage && !cutscene.playing(),
            walkSpeed: (fast) => controls.footSpeed(fast),
            walkStep: (feet, dx, dz) => controls.walkFrom(feet, dx, dz),
            flyStep: (head, floor, move) => controls.flyFrom(head, floor, move),
            onWalk: () => ownMoved(),
            onSelect: (object, controller) => (!!handwork && !switching && handwork.select(object, controller))
                || onXrSelect(object),
            // A tool or a brush is taken, and put down, by closing the hand once.
            onTool: (entry, object, free) => {
                const found = object ? current.handle.findPickable(object) : null;
                return !!handwork && !switching && !cutscene.playing() && handwork.squeeze(entry.holder, entry.side,
                    entry.controller, found && found.kind === 'interactable' ? String(found.id) : null, free);
            },
            // A button that is pointed at shows it, and so does the name of somebody.
            onPoint: (objects) => [xrtalk, xrpanels, xrbag, xrmenu, xrtools, characters].forEach(
                (shown) => shown && shown.point(objects)),
            // The landing point of the teleport arc: on the walk mesh (any level) or the floor at y = 0.
            onTeleport: (point) => {
                const chest = walkerChest();
                const feet = walkerFeet();
                xrinput.moveHeadTo([point.x, point.y, point.z], null);
                ownMoved();
                portalwalk.jumped(chest, feet);
            },
            // Pointing at a staircase offers the landing at its far end.
            retargetLanding: (point) => {
                const stair = controls.stairAt(point);
                return stair ? stairTarget(stair, controls.getPosition(), point).goal : null;
            },
            // A photo room allows turning but no teleport.
            teleportAllowed: () => xrmode === 'vr' && !switching && !isPanorama() && headcarry.id() === null
                && !characters.tour.asks(),
            turnAllowed: () => xrmode === 'vr' && !switching,
            reach: () => (isPanorama() ? PANORAMA_REACH : XR_REACH),
            isFar: (object) => {
                const found = current.handle.findPickable(object);
                return !!found && found.kind === 'interactable' && isFar(found.id);
            },
            bounds: () => current.handle.environment.bounds,
            onGrabStart: (itemid) => {
                const item = findItem(itemid);
                if (!item || item.kind !== 'grabbable') {
                    return false;
                }
                if (lying.on(itemid)) {
                    return false;
                }
                if (item.handle) {
                    // It stays where it is. (Its handle was not taken: its task may be locked.)
                    if (worked) {
                        worked.refuse(itemid);
                    }
                    return false;
                }
                if (isGripKnown(itemid)) {
                    return true;
                }
                const status = session.record('interacted', 'object', itemid, sceneid());
                if (status === 'locked') {
                    showLocked(itemid);
                    return false;
                }
                grabbed.add(itemid);
                return status !== 'closed';
            },
            onGrabEnd: () => undefined,
            // A physical thing is carried by the room's physics (carry.js), thrown with the hand's speed.
            // (By what lies on it one takes hold of the thing below.)
            onCarry: (object, controller, point) => {
                const found = current.handle.findPickable(object);
                const below = found && found.kind === 'interactable' ? physics.get(lying.on(found.id)) : null;
                return carry.grab(below && below.object ? below.object : object, controller, point);
            },
            onLetGo: (controller) => carry.letGo(controller),
            onPinch: (point, anchor) => carry.pinch(point, anchor),
            // Handles: a machine's crank, a lever of the room, one in each hand.
            onHandle: (holder, ray, beside, hand) => !switching && !cutscene.playing()
                && exhibits.holds.take(holder, ray, beside, hand),
            onHandleMove: (holder, ray, hand) => exhibits.holds.move(holder, ray, hand),
            onHandleEnd: (holder) => exhibits.holds.drop(holder),
            onHandlePoint: (holder, ray) => exhibits.holds.point(holder, ray),
            inHand: () => exhibits.holds.held(),
            isWorked: (itemid) => !!worked && worked.has(itemid),
        });
        return xrinput;
    };

    // The words of the hand's menu (xrmenu.js), there before a headset can go on.
    const menuwords = {};
    getStrings(MENUWORDS.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((texts) => {
        MENUWORDS.forEach((key, i) => {
            menuwords[key] = texts[i];
        });
        return undefined;
    }).catch((error) => Log.debug(error));
    /**
     * Where one is put to do a task: before its station or thing, looking at it.
     *
     * @param {string} id The task's.
     * @returns {Object|null} {target: [x, y, z], look: [x, y, z]|null}
     */
    const taskSpot = (id) => {
        const task = session.getState().objectives.find((one) => one.id === id);
        const spot = task && !isPanorama()
            ? placeOfObjective(THREE, current.doc, current.handle, task, walkerFeet()) : null;
        return spot ? {target: spot.position, look: spot.face || null} : null;
    };
    /**
     * "Take me there" in a headset: a jump, in a short fade.
     *
     * @param {string} id The task's.
     */
    const jumpToTask = (id) => {
        const place = taskSpot(id);
        if (!place || carriedAlong() || !characters.tour.stepOff()) {
            return;
        }
        exhibits.letGo();
        const {target, look} = place;
        const toward = (from) => (look ? Math.atan2(-(look[0] - from[0]), -(look[2] - from[2])) : userYaw()) / DEG;
        const spot = controls.findStart(target, toward(target), {maxradius: 1.5});
        const position = spot && spot.free && spot.position ? spot.position : target;
        jumpTo(position, toward(position), true);
    };
    /** @returns {Object[]} The tasks as the hand's menu lists them, as the page does (panels.js). */
    const menuTasks = () => {
        const state = session.getState();
        const kept = typeof session.hidesLocked === 'function' && session.hidesLocked();
        return state.objectives.filter((one) => !state.hidden.has(one.id) && !(kept && one.status === 'locked')).map((one) => {
            const hints = session.getHints(one.id);
            const used = hints ? hints.used : [];
            const open = one.status === 'available';
            return {id: one.id, title: plainText(one.title || ''), status: one.status, hints: used.map((hint) => hint.text),
                hint: open && !!hints && used.length < hints.total && !session.preview && !session.closed};
        });
    };
    /** The page's microphone button in a live room, which the hand's menu presses. @returns {Object|null} */
    const micButton = () => {
        const button = root.querySelector('[data-action="vrroom-hud-mic"]');
        return p.live && p.live.isJoined() && button && !button.disabled ? button : null;
    };
    /** The menu before the visitor, wherever their hands are, or away again (the A or X button). */
    const callMenu = () => {
        if (!xrmenu) {
            return;
        }
        if (menucalled) {
            xrmenu.close();
        } else {
            menucalled = true;
            xrmenu.open();
        }
    };
    /** What the exhibit at hand offers, on the right hand, for the left to point at. */
    const openXrTools = () => {
        xrtools = createExhibitBoard(THREE, {again: () => headcarry.again(),
            offer: () => (cutscene.playing() ? null : exhibits.board(camera.getWorldPosition(new THREE.Vector3()).toArray()))});
        toolsholder = createWristHolder(THREE, {rig: rig, camera: camera, board: xrtools.object, side: 'right',
            hands: () => xrinput.getHands()});
    };
    /**
     * The hand's menu of this session, and the guide before somebody who has not closed it yet.
     *
     * @param {string} mode 'vr' or 'mr'
     */
    const openXrMenu = (mode) => {
        xrmenu = createXrMenu(THREE, {hand: wrist.object, parent: scene3, camera: camera, floor: () => walkerFeet()[1],
            taken: () => openInRoom(xrtalk, xrpanels), clear: openBetween, words: menuwords,
            onOpen: (open) => {
                menucalled = menucalled && open;
                if (wrist) {
                    wrist.putAway(open);
                }
            },
            controls: () => {
                const held = xrinput.getHands();
                return {hands: held.length, left: held.length === 1 && held[0].handedness === 'left',
                    moves: mode === 'vr' && !isPanorama(), flies: controls.getAllowedMovement().length > 1};
            },
            paces: () => (mode === 'vr' && !isPanorama() ? PACES.filter((pace) => controls.nearestPace(pace) === pace) : []),
            pace: () => controls.getPace(), choosePace: vrChoosePace,
            tasks: menuTasks, takeThere: jumpToTask,
            mayGo: (id) => mode === 'vr' && !!taskSpot(id) && session.getState().objectives.some((one) => one.id === id
                && one.status === 'available'),
            askHint: (id) => session.requestHint(id).catch((error) => session.reportError(error)),
            bag: () => (inventory ? bagword : ''), openBag: () => xrbag.open(),
            actions: actionsNow, act: doAction,
            muted: () => isMuted(), mute: (on) => setMuted(on),
            mayDance: () => !!dance && dance.allowed(),
            moves: () => dance.offer().then(({moves, note}) => Promise.all([moves,
                note ? getString(note, 'vrroomruntime_builtin') : ''])).then(([moves, note]) => ({moves: moves, note: note})),
            dance: (name) => dance.act(name).then((why) => (why ? getString(why, 'vrroomruntime_builtin') : '')),
            dancing: () => !!dance && dance.dancing(), stopDance: () => dance.stop(),
            mic: () => {
                const button = micButton();
                return button ? {label: button.title, on: button.getAttribute('aria-pressed') === 'true'} : null;
            },
            toggleMic: () => micButton() && micButton().click(),
            home: mode === 'vr' ? () => {
                exhibits.letGo();
                goHome();
            } : null,
            list: () => {
                tolist = true;
                xr.exit();
            },
            exit: () => xr.exit(),
            seen: () => {
                guideseen = true;
                Promise.resolve(setUserPreference('mod_vrroom_headsetseen', 1)).catch((error) => Log.debug(error));
            }});
        if (!guideseen) {
            xrmenu.showGuide();
        }
    };

    // The wrist panel: required tasks done and time left.
    const updateWrist = () => {
        if (!wrist) {
            return;
        }
        const state = session.getState();
        const timeleft = session.getTimeLeft();
        const requests = [];
        const required = state.objectives.filter((o) => o.required && !state.hidden.has(o.id));
        if (required.length) {
            requests.push(getString('xrprogress', 'vrroomruntime_builtin',
                {done: required.filter((o) => o.status === 'completed').length, total: required.length}));
        }
        if (timeleft !== null && timeleft !== undefined) {
            requests.push(getString('timeleft', 'vrroomruntime_builtin', clockText(timeleft)));
        }
        if (inventory) {
            getString('inventorybutton', 'vrroomruntime_builtin', session.getItems().length)
                .then((label) => {
                    bagword = label;
                    return wrist ? wrist.setBag(label) : undefined;
                }).catch((e) => Log.debug(e));
        }
        Promise.all(requests).then((lines) => {
            if (wrist) {
                // A live room that fell back to a solo room says so on the wrist too.
                const solo = liveFallbackBrief(root);
                // The meters too: the page's bars cannot be seen in a headset.
                wrist.setLines(lines.concat(solo ? [solo] : [], shownMeters(session.getMeters()).map(meterBar)));
            }
            return undefined;
        }).catch((error) => Log.debug(error));
    };

    // Resize (not while an immersive session sizes the canvas).
    const resize = () => {
        if (renderer.xr.isPresenting) {
            return;
        }
        const width = Math.max(1, canvas.clientWidth);
        const height = Math.max(1, canvas.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        // A portrait phone keeps a useful width of view, so a board ahead (the story of an escape
        // room) is not cut off at both sides.
        camera.fov = zoomfov !== null ? zoomfov : naturalFov();
        camera.updateProjectionMatrix();
    };
    /**
     * The field of view without zoom: wider on a portrait screen, so a board ahead is not cut off at both sides.
     *
     * @returns {number} Degrees.
     */
    const naturalFov = () => {
        const keepwidth = 2 * Math.atan(Math.tan(MIN_HFOV * DEG / 2) / camera.aspect) / DEG;
        return Math.min(MAX_FOV, Math.max(FOV, keepwidth));
    };
    // Zoom by multiplying the field of view (wheel, pinch, + - 0; Infinity is the widest view): a photo room within
    // 30° to 90°, and seated in a room from the natural view in to 35° (rods on a table; standing up ends it).
    const zoomBy = (factor) => {
        const f = Number(factor);
        const seatedzoom = !isPanorama() && controls.isSeated();
        if ((!isPanorama() && !seatedzoom) || xrmode || Number.isNaN(f) || f <= 0) {
            return;
        }
        const range = seatedzoom ? [SEATED_ZOOM_FOV, naturalFov()] : PANORAMA_FOV;
        const base = zoomfov !== null ? zoomfov : camera.fov;
        zoomfov = Math.max(range[0], Math.min(range[1], base * f));
        if (seatedzoom && zoomfov >= range[1]) {
            zoomfov = null;
        }
        camera.fov = zoomfov !== null ? zoomfov : naturalFov();
        camera.updateProjectionMatrix();
    };
    // Standing up from a seat ends its zoom.
    const endSeatedZoom = () => {
        if (zoomfov !== null && !isPanorama() && !controls.isSeated()) {
            zoomfov = null;
            camera.fov = naturalFov();
            camera.updateProjectionMatrix();
        }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    // Immersive sessions.
    xr = createXr(renderer, {
        stage: stage,
        onStart: (mode) => {
            if (stopped) {
                return;
            }
            gestures.stop();
            heldthings.reset();
            shadows.reset();
            handwork.reset();
            xrmode = mode;
            // What carried the visitor on the screen begins anew.
            headcarry.forget();
            // The head is somewhere of its own from now on: no step from where the visitor stood on the screen.
            portalwalk.placed();
            characters.tour.headset();
            placed = mode === 'vr';
            placement = null;
            lasthit = null;
            controls.setEnabled(false);
            panels.close();
            roleplay.hide();
            leaveZones();
            if (dance) {
                dance.stop();
            }
            session.setChannel(`builtin-${mode}`);
            stage.classList.add('vrroom-xr');
            stage.classList.toggle('vrroom-xr-overlay', mode === 'ar' && xr.domOverlay);
            if (exitbutton) {
                exitbutton.classList.toggle('d-none', !(mode === 'ar' && xr.domOverlay));
            }
            if (mode !== 'vr') {
                // The reference space maps straight onto the world: the room is placed instead.
                rig.position.set(0, 0, 0);
                rig.rotation.set(0, 0, 0);
                rig.updateMatrixWorld(true);
            }
            ensureXrInput();
            if (avatars) {
                avatars.setMode(mode);
            }
            if (mode === 'vr' || mode === 'mr') {
                wrist = createWristPanel(THREE, {exitlabel: strings.exitxr, menulabel: menuwords.xrmenu, bag: !!inventory});
                wristholder = createWristHolder(THREE, {rig: rig, camera: camera, board: wrist.object,
                    hands: () => xrinput.getHands(), called: () => menucalled});
                updateWrist();
            }
            applyLook();
            if (worldPanels()) {
                xrtalk = createXrTalk(THREE, {parent: scene3, camera: camera, floor: () => walkerFeet()[1],
                    talk: () => characters.speaking(), passing: () => characters.passing(), clear: openBetween,
                    reducedMotion: () => reducedMotion()});
            }
            if (inventory) {
                xrbag = createXrBag(THREE, {parent: scene3, camera: camera, floor: () => walkerFeet()[1],
                    items: () => session.getItems(), taken: () => openInRoom(xrtalk, xrpanels, xrmenu), clear: openBetween,
                    words: () => inventory.words()});
            }
            if (wrist) {
                openXrMenu(mode);
            }
            if (mode === 'vr') {
                openXrTools();
            }
            ensureXrPanels().then(() => {
                if (xrmode && !placed) {
                    notify(strings.xrplace, 'info', true);
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        },
        onEnd: (mode) => {
            if (stopped) {
                return;
            }
            const head = camera.getWorldPosition(new THREE.Vector3());
            const headyaw = userYaw() / DEG;
            gestures.stop();
            heldthings.reset();
            shadows.reset();
            handwork.reset();
            xrmode = null;
            headcarry.forget();
            placed = false;
            placement = null;
            lasthit = null;
            reticle.visible = false;
            if (xrinput) {
                xrinput.releaseAll();
            }
            endXrTalk();
            if (dance) {
                dance.stop();
            }
            if (xrpanels) {
                xrpanels.close();
            }
            if (wrist) {
                wrist.dispose();
                wrist = null;
                wristholder = null;
            }
            leaveZones();
            applyLook();
            stage.classList.remove('vrroom-xr', 'vrroom-xr-overlay');
            if (exitbutton) {
                exitbutton.classList.add('d-none');
            }
            if (xrstatus) {
                xrstatus.textContent = '';
                xrstatus.classList.add('d-none');
            }
            controls.setEnabled(true);
            if (mode === 'vr') {
                // The floor the rig stood on (a walk mesh's level, else 0).
                controls.teleport([head.x, rig.position.y, head.z], headyaw);
            }
            const numbers = config.preview ? eyeNumbers(renderer.xr.getCamera(), window.location.search) : '';
            if (numbers) {
                notify(numbers, 'info', true);
            }
            session.setChannel('builtin-3d');
            if (avatars) {
                avatars.setMode('3d');
            }
            resize();
            canvas.focus({preventScroll: true});
            const list = tolist ? root.querySelector('[data-action="vrroom-switch-list"]') : null;
            tolist = false;
            if (list) {
                list.click();
            }
        },
    });

    // Who has a brain is talked to by voice in a headset: what must be asked for that is asked on the page, before it goes on.
    const speakready = createSpeakReady({scenes: scenes, load: loadBrain, failed: (error) => Log.debug(error)});
    /**
     * One more button to go in with.
     *
     * @returns {Promise<boolean>} Whether it was pressed.
     */
    const pressAgain = () => ModalSaveCancel.create({title: strings.entervr, body: '', buttons: {save: strings.entervr}, show: true,
        removeOnClose: true}).then((modal) => new Promise((resolve) => {
        modal.getRoot().on(ModalEvents.save, () => resolve(true));
        modal.getRoot().on(ModalEvents.hidden, () => resolve(false));
    }));
    /**
     * Ask it, and wait for a press the browser still counts: reading a question may take longer than it lets one wait to go in.
     *
     * @returns {Promise<boolean>} Whether to go in.
     */
    const readyToSpeak = () => speakready.prepare().then(() => {
        if (!navigator.userActivation || navigator.userActivation.isActive) {
            return true;
        }
        return pressAgain();
    });

    let enteringxr = false;
    const enterXr = (mode) => {
        if (xr.mode || switching || enteringxr) {
            return;
        }
        const pending = new Pending('vrroomruntime_builtin/viewer:xr');
        // Called straight from the click, so the browser still sees the user's gesture.
        enteringxr = true;
        const entered = () => {
            enteringxr = false;
            pending.resolve();
        };
        // Without anything to ask at once: some browsers count the press only this very moment.
        const going = speakready.needed() ? readyToSpeak().then((go) => (go && !stopped ? xr.enter(mode) : null)) : xr.enter(mode);
        going.catch((error) => {
            Log.debug(error);
            if (!stopped) {
                showStageNotice(root, strings.xrfailed, {key: 'xrfailed', level: 'warning', closelabel: strings.closelabel});
            }
        }).then(entered).catch(entered);
    };

    // HUD buttons.
    const vrbutton = stage.querySelector('[data-action="vrroom-enter-vr"]');
    const arbutton = stage.querySelector('[data-action="vrroom-enter-ar"]');
    const xrnote = region(root, 'vrroom-xr-note');
    const onHudClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || !stage.contains(button)) {
            return;
        }
        if (button.dataset.action === 'vrroom-enter-vr') {
            e.preventDefault();
            enterXr('vr');
        } else if (button.dataset.action === 'vrroom-enter-ar') {
            e.preventDefault();
            enterXr('ar');
        } else if (button.dataset.action === 'vrroom-exit-xr') {
            e.preventDefault();
            xr.exit();
        } else if (button.dataset.action === 'vrroom-turn-next') {
            e.preventDefault();
            turnToNext();
        } else if (button.dataset.action === 'vrroom-home') {
            e.preventDefault();
            approaching.stop();
            goHome();
            canvas.focus({preventScroll: true});
        } else if (button.dataset.action === 'vrroom-sound-toggle') {
            e.preventDefault();
            primeSound();
            setMuted(!isMuted());
        }
    };
    stage.addEventListener('click', onHudClick);
    // Taps on the AR overlay's buttons and panels must not also select in the room.
    const onBeforeXrSelect = (e) => {
        if (e.target.closest('button, a, input, select, textarea, label, [data-region="vrroom-overlay"], .vrroom-hud-buttons')) {
            e.preventDefault();
        }
    };
    stage.addEventListener('beforexrselect', onBeforeXrSelect);

    // Without HTTPS there is no headset mode. Nobody in the room can change that, so it is said once in
    // the help panel (and to teachers on the activity page), not as a notice that stays in the room.
    const guidepanel = region(root, 'vrroom-guide');
    if (!window.isSecureContext && guidepanel && !guidepanel.querySelector('.vrroom-guide-xrnote')) {
        const note = document.createElement('p');
        note.className = 'vrroom-guide-xrnote vrroom-muted small mb-3';
        note.textContent = strings.xrinsecure;
        const list = guidepanel.querySelector('.vrroom-guide-list');
        if (list && list.parentNode) {
            list.parentNode.insertBefore(note, list.nextSibling);
        }
    }
    // What the device offers (from detect()); AR and mixed reality are not offered in a photo room.
    let xrinfo = null;
    const updateXrButtons = () => {
        if (arbutton && xrinfo && xrinfo.ar) {
            arbutton.classList.toggle('d-none', isPanorama());
        }
    };
    detect().then((info) => {
        if (stopped) {
            return undefined;
        }
        xrinfo = info;
        if (vrbutton && info.vr) {
            vrbutton.textContent = strings.entervr;
            vrbutton.classList.remove('d-none');
        }
        if (arbutton && info.ar) {
            arbutton.textContent = info.headset ? strings.entermr : strings.enterar;
            arbutton.classList.remove('d-none');
            updateXrButtons();
        }
        if (info.vr || info.ar) {
            // Ready before the first click, so entering XR keeps the user's gesture.
            ensureXrPanels();
        }
        return undefined;
    }).catch((error) => Log.debug(error));

    // Session messages: state changes, effects and the end of the time.
    // The room's meters (step 3): bars in the corner, read at thresholds only; objects sized and lit by a meter.
    const meterlabels = {waiting: '…'};
    getString('meterwaiting', 'vrroomruntime_builtin').then((text) => {
        meterlabels.waiting = text;
        return undefined;
    }).catch((error) => Log.debug(error));
    const meterhud = createMeterHud(root.querySelector('[data-region="vrroom-hud-pills"]'),
        (meter, threshold) => getString('meterat', 'vrroomruntime_builtin',
            {name: meter.name, value: Math.round(meter.value), max: meter.max, threshold: threshold.id}), meterlabels);
    const looks = createMeterLooks(THREE, {reduced: () => reducedMotion(), partOf: (name) => roomparts.get(name) || null,
        partLight: () => (daylight ? daylight.partLight() : 1)});
    const turning = createTurning(THREE, {reduced: () => reducedMotion()});
    // What a rule moves: its size goes the way of every size.
    const moving = createMoving(THREE, {reduced: () => reducedMotion()});
    const moveThing = (effect, glide = false) => {
        moving.apply(effect, glide);
        if (effect.size) {
            looks.apply({'do': 'scale', target: effect.target, value: effect.size, over: effect.over}, glide);
        }
    };
    const objectOf = (id) => (current.handle && typeof current.handle.objectOf === 'function' ? current.handle.objectOf(id)
        : null);
    // Lightning on the places of the room that draw it.
    const strikeroom = createStrikeRoom(THREE, {
        graph: session.graph,
        standing: () => session.standing(),
        events: () => session.allEvents(),
        record: (event) => session.record('interacted', 'object', event, sceneid()),
        serverNow: () => (Date.now() + (Number(session.clockoffset) || 0)) / 1000,
        storm: () => storm !== null,
        feet: () => [zonePoint() || controls.getPosition()].concat(Array.from(peerfeet.values()).map((peer) => peer.feet)),
        floorAt: (x, z, y) => controls.floorAt(x, z, y),
        reduced: () => reducedMotion(),
        // Far thunder is lower as well as later.
        thunder: (sound) => {
            const play = createThunder(sound, {audioOutput});
            return (metres) => play(1 / (1 + metres / 80));
        },
        isShared: () => worldsync.isShared(),
        share: (key, value) => worldsync.share(key, value),
        compile: readyToDraw,
    });
    strikeroom.enter(current.handle, current.doc);
    // What lies on a hidden thing is not there either.
    const isGone = (id) => !!id && [String(id), lying.on(String(id))].some((one) => session.getState().hidden.has(one));
    worked = createWorked(THREE, {
        graph: session.graph,
        scenes: session.scenes || [],
        objectOf: (id) => objectOf(id),
        events: () => session.allEvents().slice(session.roundStart()),
        record: (event, room) => session.record('interacted', 'object', event, room || sceneid()),
        used: (id) => session.wasUsed(id),
        locked: (id) => session.isObjectLocked(id),
        showLocked: (id) => showLocked(id),
        hidden: isGone,
        resets: () => session.resets(),
        reduced: () => reducedMotion(),
        said: (text) => announce(root, text),
        began: (id) => {
            staying.keep(id, camera.matrixWorld);
            keylast.at = -Infinity;
        },
    });
    worked.enter(current.doc);
    // What both ask of the room and of the attempt.
    const deeds = {
        graph: session.graph,
        scenes: session.scenes || [],
        events: () => session.allEvents().slice(session.roundStart()),
        record: (event, room) => session.record('interacted', 'object', event, room || sceneid()),
        locked: (id) => session.isObjectLocked(id),
        showLocked: (id) => showLocked(id),
        said: (text) => announce(root, text),
    };
    /** @returns {Object|null} How one stands and holds one's hands, in a headset that is on. */
    const poseNow = () => (xrmode && xrinput && !xrhidden ? xrinput.getPose() : null);
    heldthings = createHeldThings(THREE, Object.assign({
        objectOf: (id) => objectOf(id),
        hidden: isGone,
        resets: () => session.resets(),
        reduced: () => reducedMotion(),
        holds: () => carry.holds(),
        tip: (key, way) => carry.tip(key, way),
        lean: (key, degrees) => carry.lean(key, degrees),
        pose: poseNow,
        rig: rig,
        eyes: () => camera.getWorldPosition(new THREE.Vector3()),
        feet: () => ({at: controls.getPosition(), yaw: controls.getYaw(), free: !xrmode && !switching && !carriedAlong()
            && !cutscene.playing() && !controls.isWalking() && !controls.isMounted() && !controls.isRiding()}),
        running: () => !!xrinput && xrinput.isRunning(),
        paused: () => !!switching || cutscene.playing(),
    }, deeds));
    heldthings.enter(current.doc);
    /**
     * Where a thing, a person or the middle of a station is now.
     *
     * @param {string} id
     * @returns {Object|null} THREE.Vector3 in the world
     */
    const placeInRoom = (id) => {
        const zone = (current.doc.zones || []).find((one) => String(one.id) === id);
        const at = zone ? zone.center : characters.placeOf(id);
        if (at) {
            return current.handle.root.localToWorld(new THREE.Vector3(...at.map(Number)));
        }
        const object = objectOf(id);
        return object ? object.getWorldPosition(new THREE.Vector3()) : null;
    };
    // Where a room is seen from outside, or from its middle only, the body says nothing: there are the buttons.
    const seenFromOutside = () => isPanorama() || xrmode === 'ar' || (xrmode === 'mr' && !placed);
    const movewords = {stop: ''};
    getString('gesturestop', 'vrroomruntime_builtin').then((text) => {
        movewords.stop = text;
        return undefined;
    }).catch((error) => Log.debug(error));
    gestures = createGestures(Object.assign({
        words: movewords,
        pose: () => (seenFromOutside() ? null : poseNow()),
        paused: () => !!switching || cutscene.playing(),
        inZone: (id) => inside.has(id) || seenFromOutside(),
        there: (id) => !isGone(id) && !characters.isHidden(id),
        at: (id) => {
            const place = placeInRoom(id);
            return place ? rig.worldToLocal(place).toArray().filter((v, axis) => axis !== 1) : null;
        },
        asks: () => characters.isAsking() || [xrbag, xrmenu].some((card) => card && card.isOpen())
            || !!(xrpanels && xrpanels.isOpen() && !xrpanels.isMessage()),
        feet: () => (xrmode ? rig.position.toArray() : controls.getPosition()),
        yaw: () => (xrmode ? 0 : controls.getYaw()),
        carried: () => carriedAlong(),
        seated: () => seats.current() > 0,
        setStance: (low, aside) => controls.setStance(low, aside, reducedMotion()),
        screen: () => !xrmode,
        resets: () => session.resets(),
    }, deeds));
    gestures.enter(current.doc);
    shadows = createShadowRoom(THREE, Object.assign({
        objectOf: (id) => objectOf(id),
        hidden: isGone,
        resets: () => session.resets(),
        holds: () => carry.holds(),
        heldObject: (key) => (physics.get(key) || {object: null}).object,
        pose: () => (seenFromOutside() ? null : poseNow()),
        root: () => current.handle.root,
        eyes: () => camera.getWorldPosition(new THREE.Vector3()),
        paused: () => !!switching || cutscene.playing(),
    }, deeds));
    shadows.enter(current.doc);
    const under = new THREE.Raycaster();
    night = createNight(THREE, {
        graph: config.graph, scenes: scenes, renderer: renderer, scene: scene3, camera: camera,
        view: () => viewCamera(), stage: stage, headset: () => !!xrmode, reduced: () => reducedMotion(),
        walls: walkMeshes, root: () => current.handle.root, objectOf: (id) => objectOf(id),
        dark: () => session.getState().dark || {}, company: () => peerfeet.size > 0, held: (peerid) => tellHeld(peerid),
    }, p.nightparts);
    if (night) {
        night.enter(current.doc);
    }
    const followDark = (effects) => {
        if (night) {
            const last = effects.filter((effect) => effect.do === 'dark').pop();
            night.follow(last ? Number(last.fade) || 0 : 0);
        }
    };
    handwork = createHandwork(THREE, Object.assign({
        night: night,
        company: () => peerfeet.size > 0,
        objectOf: (id) => objectOf(id),
        faceOf: (id) => (current.handle.items.get(id) || {}).face || null,
        hidden: isGone,
        resets: () => session.resets(),
        reduced: () => reducedMotion(),
        root: () => current.handle.root,
        renderer: renderer,
        camera: camera,
        view: () => viewCamera(),
        rig: rig,
        headset: () => !!xrmode,
        pose: poseNow,
        pulse: (holder, strength, ms) => xrinput && xrinput.pulse(holder, strength, ms),
        hideGrip: (holder, hide) => xrinput && xrinput.hideGrip(holder, hide),
        covered: () => [xrbag, xrmenu].some((card) => card && card.isOpen()),
        sound: (id) => {
            const record = mediaOf(id);
            if (record) {
                record.media.currentTime = 0;
                Promise.resolve(record.media.play()).catch((error) => Log.debug(error));
            }
        },
        walls: walkMeshes,
        targets: () => current.handle.pickTargets(),
        floorAt: (point) => {
            under.set(new THREE.Vector3(point.x, point.y + 0.05, point.z), new THREE.Vector3(0, -1, 0));
            under.far = 2;
            const hit = under.intersectObjects(walkMeshes(), false)[0];
            return hit ? hit.point.y : null;
        },
        paused: () => !!switching || cutscene.playing(),
        attemptid: session.preview ? 0 : Number(config.attemptid) || 0,
        small: p.toheadset() || isPhone(),
        fileUrl: (item) => (typeof item.file === 'string' ? item.file : (item.file || {}).url),
        stage: root,
        use: (id) => activate(findItem(id)),
    }, deeds));
    handwork.enter(current.doc);
    /**
     * What one can do here now by a button: with the handle one is at, with what one carries, in the light of a lamp, and with the
     * body.
     *
     * @returns {Object[]} As actionbar.js show() has them
     */
    const actionsNow = () => {
        if (switching || cutscene.playing()) {
            return [];
        }
        const seen = !xrmode && keylast.target && keylast.target.item ? keylast.target.item.id : null;
        const handle = worked.shown(seen, camera.getWorldPosition(new THREE.Vector3()));
        const moves = gestures.shown();
        const casts = shadows.shown();
        return [
            ...(handle ? [Object.assign(handle, {kind: 'handle', name: plainText(handle.name)})] : []),
            ...heldthings.shown().map((thing) => Object.assign(thing, {kind: 'held', name: plainText(thing.name)})),
            ...(casts.length ? [{kind: 'shadow', id: '', name: '', choices: casts}] : []),
            ...(moves.length ? [{kind: 'move', id: '', name: '', choices: moves}] : []),
            ...handwork.shown().map((group) => Object.assign(group, {choices: group.choices.map((choice) => Object.assign(choice,
                {name: plainText(choice.name)}))})),
        ];
    };
    let actionsat = -Infinity;
    const doAction = (kind, id, choice) => {
        if (kind === 'move') {
            gestures.choose(choice);
        } else if (kind === 'shadow') {
            shadows.choose(choice);
        } else if (['tool', 'lane', 'strike', 'canvas'].includes(kind)) {
            handwork.choose(kind, id, choice);
        } else {
            (kind === 'held' ? heldthings : worked).choose(id, choice);
        }
        actionsat = -Infinity;
    };
    actionbar = createActionBar(region(root, 'vrroom-actionbar'), doAction);
    /** The buttons for what one can do: looked for a few times a second. */
    const updateActions = () => {
        if (performance.now() - actionsat < ACTIONS_EVERY) {
            return;
        }
        actionsat = performance.now();
        actionbar.show(xrmode ? [] : actionsNow());
    };
    // Sizes and lights set before this view (a rule at the start) hold from the start.
    session.standing()
        .filter((effect) => ['scale', 'light', 'turn', 'move'].includes(effect.do))
        .forEach((effect) => (effect.do === 'move' ? moveThing(effect) : (effect.do === 'turn' ? turning : looks).apply(effect)));
    meterhud.update(session.getMeters());
    looks.frame(session.getMeters(), objectOf);
    // The room's roles (shared state stage 3): chosen here, or taken by standing on a role's spot.
    // Filled when the strings arrive, and the panel drawn again then: no English of its own before.
    const rolelabels = {heading: '', take: '', yours: '', alone: '', hidden: '', refused: '', takenby: '{$a}', full: ''};
    let rolesdrawn = null;
    getStrings(['roleschoose', 'roletake', 'roleyours', 'rolealone', 'roleshidden', 'rolerefused', 'roletakenby', 'rolefull']
        .map((key) => ({key, component: 'vrroomruntime_builtin'}))).then(([heading, take, yours, alone, hidden, refused, takenby,
            full]) => {
        // Taken by: the name goes in where the string has {$a} (filled per role).
        Object.assign(rolelabels, {heading, take, yours, alone, hidden, refused, takenby, full});
        if (rolesdrawn) {
            rolesdrawn();
        }
        return undefined;
    }).catch(() => undefined);
    const rolechoice = createRoleChoice(root.querySelector('[data-region="vrroom-hud-pills"]'),
        (id) => session.takeRole(id), rolelabels);
    const showRoles = () => {
        const roles = session.getRoles();
        rolechoice.update(roles, (session.getState() || {}).hiddentasks || 0);
        // One badge for "who am I here": the role taken shows where a role-play spot's role shows (rolecard.js).
        const mine = (Array.isArray(roles) ? roles : []).find((r) => r && r.claimed);
        roleplay.setOwn(mine ? String(mine.name || mine.id) : '');
        // A role's costume (owner, 2026-12-22): the one taken is worn by the own avatar (follow view, See yourself), and
        // the others wear theirs, by the role their live state says they hold (avatars-lazy). Giving the role up, or a
        // role with no costume, gives one's own clothes back; the saved avatar is never changed.
        rolecostumes = roleCostumes(roles);
        selfview.setCostume(mine && mine.costume ? mine.costume : '');
        if (avatars && typeof avatars.setRoleCostumes === 'function') {
            avatars.setRoleCostumes(rolecostumes);
        }
        // The others' panels learn of a role once the server holds it (live state rl).
        if (p.live && typeof p.live.setRole === 'function' && roles.length) {
            p.live.setRole(session.serverRole());
        }
    };
    rolesdrawn = showRoles;
    showRoles();
    // Another's role changed: this page's panel asks the server who holds what.
    const peerroles = new Map();
    const offPeerRoles = p.live && typeof p.live.on === 'function' && session.getRoles().length
        ? p.live.on('peerstate', ({peerid, state}) => {
            if (peerRoleChanged(peerroles, peerid, state && state.rl)) {
                session.askAfterRoles();
            }
        }) : null;

    /**
     * A say effect: one of the room's people says it in their bubble, or a notice says it (no one, or no such person).
     *
     * @param {Object} effect {target, text}
     */
    // Announcements from a named spot of the room (announcer.js): a banner that stays, read once, and a chime from
    // there. In a headset (no page over the room) the message stays on the in-world panel instead.
    const announcer = createAnnouncer(root, stage);

    // Carry and show (DESIGN-carry-and-show §4): "Things you carry (N)" among the room's buttons (none when the rooms
    // declare no items), and each item given or taken back said once, politely: a notice in the stage's live region,
    // or in a headset the in-world message. The page's first state says nothing (only a change message does).
    inventory = createInventory(root, stage, session, {inRoom: () => toggleXrBag()});
    // The note a rule shows: never over a talk, a question or a cut scene.
    const notes = createNotes({
        free: () => !switching && !cutscene.playing() && !panels.isOpen() && !characters.isTalking()
            && !(xrpanels && xrpanels.isOpen() && !xrpanels.isMessage()),
        held: (id) => session.getItems().some((item) => item.id === id),
        open: (id) => (xrbag ? xrbag.open(id) : inventory.show(id)),
    });
    const ITEM_NOTICE_TIME = 6000;
    const sayItemChanges = (message) => {
        const before = message.previous && message.previous.items;
        const after = message.state && message.state.items;
        if (!inventory || (before || []).join(',') === (after || []).join(',')) {
            return;
        }
        inventory.update();
        if (xrbag) {
            xrbag.refresh();
        }
        itemChangeTexts(before, after, session.getItemDefs(), session.isTakeQuiet()).then((texts) => {
            if (stopped) {
                return undefined;
            }
            texts.forEach((text, i) => {
                if (xrmode) {
                    notify(text, 'info');
                } else {
                    showStageNotice(root, text, {key: 'vrroom-item-' + i, level: 'info', timeout: ITEM_NOTICE_TIME,
                        closelabel: strings.closelabel});
                }
            });
            return undefined;
        }).catch((e) => Log.debug(e));
    };
    const announceFrom = (from, text) => {
        if (xrmode) {
            notify(text, 'info', false, {story: true});
        } else {
            announcer.show(text);
        }
        const places = (current && current.doc && current.doc.environment) ? current.doc.environment.places : null;
        const spot = spotOf(places || null, from);
        if (!spot || !current || !current.handle) {
            playAnnouncement({pan: 0, level: 1});
            return;
        }
        const point = new THREE.Vector3(spot[0], spot[1], spot[2]);
        current.handle.root.localToWorld(point);
        point.applyMatrix4(camera.matrixWorldInverse);
        playAnnouncement(chimeFrom([point.x, point.y, point.z]));
    };

    // (still: warn()'s, for a goal's hint.)
    const sayEffect = (effect, still = null) => {
        // The room clock's times written out (a PA call: "Boarding at {time:boarding}").
        const text = session.fill(String(effect.text || ''));
        if (!text) {
            return;
        }
        if (effect.from) {
            announceFrom(String(effect.from), text);
            return;
        }
        if (isGone(effect.target) && !characters.isLeaving(effect.target)) {
            // Nobody hears somebody who is not there (one who is on the way out still is).
            return;
        }
        // Late (after a talk) it is said only while it is true: not once a hint's goal is reached, nor for somebody a later rule
        // has sent away (the same rule may: then these are their last words).
        const goes = isGone(effect.target);
        const stands = () => (!still || still()) && (goes || !isGone(effect.target));
        const away = effect.target ? characters.distanceOf(effect.target) : null;
        const seen = !!effect.target && characters.warn(effect.target, text, '', effect.to, still);
        const holds = away !== null ? voices.call(effect, away) : null;
        if (seen) {
            // Said to screen readers there, with the speaker's name.
            heard.set(String(effect.target), holds || (() => false));
            return;
        }
        // Too far off for a speech bubble, or in another room: the notice says who speaks.
        const unread = notify(session.saidBy(effect.target, text), 'info', false, {story: true, holds: holds, still: stands,
            minor: !!effect.to});
        if (effect.target) {
            // What a rule does after this line waits for it, so for the end of the visitor's own talk too: first the line, then
            // the door that opens.
            heard.set(String(effect.target), unread);
            characters.address(effect.target, effect.to, unread);
        }
    };

    /**
     * Do what a rule says now.
     *
     * @param {Object} effect The effect.
     */
    const runEffect = (effect) => {
        if (effect.do === 'teleport' && !effect.character) {
            goToSpawn(effect.target);
        } else if (effect.do === 'start_again') {
            beginRound(effect.target);
        } else if (effect.do === 'open_question') {
            openQuestion(Number(effect.target));
        } else if (effect.do === 'play_media') {
            const record = mediaOf(effect.target);
            if (record) {
                playMedia(record);
            }
        } else if (effect.do === 'sound') {
            const record = mediaOf(effect.target);
            if (record) {
                record.media.loop = effect.loop === true;
                playMedia(record);
            }
        } else if (effect.do === 'say') {
            sayEffect(effect);
        } else if (effect.do === 'scale' || effect.do === 'light') {
            looks.apply(effect, true);
        } else if (effect.do === 'turn') {
            turning.apply(effect, true);
        } else if (effect.do === 'move') {
            moveThing(effect, true);
        } else if (effect.do === 'ride') {
            linerides.send(effect.target, effect.stop);
        } else if (effect.do === 'strike' || effect.do === 'draw') {
            strikeroom.run(effect);
        } else if (effect.do === 'show_item' && inventory) {
            notes.show(effect.target);
        }
    };
    // Whether an effect takes the visitor into another room.
    const leadsAway = (effect) => effect.do === 'teleport' && !effect.character
        && !spawnsOf(current.doc).some((spawn) => spawn.id === effect.target)
        && scenes.some((one) => spawnsOf(one).some((spawn) => spawn.id === effect.target));
    let entered = false;
    // Whether the foot of the picture, where notices stand, is in the window.
    const inSight = () => {
        const box = stage.getBoundingClientRect();
        const high = window.innerHeight;
        return !!xrmode || (box.bottom <= high + 1 && box.bottom > 0) || (box.height > high * 0.75 && box.top <= high * 0.25);
    };
    // Whether the visitor is in the room and sees it. (Somebody on the way into a headset sees the room there: the page's first
    // lines would be gone by then.)
    const isSeen = () => root.dataset.vrroomReady === '3d' && !switching && !cutscene.playing() && !enteringxr && !p.toheadset()
        && !(typeof director.isSweeping === 'function' && director.isSweeping());
    // What rules say and play while no room is to be seen waits until one is.
    const unseen = createUnseen({
        there: isSeen,
        // The first words wait until the page has scrolled the room into view, too.
        ready: () => characters.areThere() && (entered || inSight()),
        has: (id) => !restarting && characters.distanceOf(id) !== null,
        building: () => !!switching,
        seen: () => {
            entered = true;
            session.seen();
        },
        run: runEffect,
    });
    session.late.holds(() => unseen.waits());

    // The round is over: its talks, its notes and what the bag shows of it.
    const closeRound = () => {
        endRound();
        notes.forget();
        if (inventory) {
            inventory.update();
        }
        if (xrbag) {
            xrbag.refresh();
        }
    };
    // What was said of a locked thing goes, on the page and in a headset.
    const unsayLocked = () => {
        unnotify(lockedsaid);
        if (xrstatus && lockedsaid && xrstatus.textContent === lockedsaid) {
            xrstatus.textContent = '';
            xrstatus.classList.add('d-none');
        }
    };

    // What the room says of a talk that did not count, until the student talks to that person again.
    let refusednotice = '';
    const unsubscribe = session.on((message) => {
        if (stopped) {
            return;
        }
        if (message.type === 'restart') {
            turning.dispose();
            moving.dispose();
            strikeroom.enter(current.handle, current.doc);
            worked.reset();
            heldthings.forget();
            gestures.forget();
            shadows.forget();
            handwork.forget();
            notes.forget();
            // The way back to the first room, if there is one, begins only now: what the start says waits for it.
            unseen.arrive();
            return;
        }
        if (message.type === 'meters') {
            meterhud.update(message.meters);
            looks.frame(message.meters, objectOf);
            return;
        }
        if (message.type === 'refused') {
            // Inside the room: the page's message region is out of sight while the room is open.
            unnotify(refusednotice);
            refusednotice = '';
            if (message.name) {
                getString('characternotcounted', 'vrroomruntime_builtin', message.name).then((text) => {
                    refusednotice = text;
                    notify(text, 'warning', true);
                    return undefined;
                }).catch((error) => Log.debug(error));
            }
            return;
        }
        if (message.type === 'timeup') {
            if (xr.mode) {
                xr.exit();
            }
            return;
        }
        if (message.type !== 'change') {
            return;
        }
        // The room has started again: the old one stays as it is until the new one takes its place, and nobody has taken anything.
        const again = message.effects.some((effect) => effect.do === 'start_again');
        if (again) {
            closeRound();
        } else {
            applyState(message.effects);
        }
        takeSpots();
        panels.refresh();
        showRoles();
        if (!again) {
            sayItemChanges(message);
        }
        updateWrist();
        if (message.completed.some((o) => !message.state.hidden.has(o.id))) {
            // The visited moment: a soft chime (the marker pops in scenebuilder, the pill says it).
            playChime();
        }
        if (message.unlocked.length) {
            // Whatever was locked may be open now: the message what comes first goes.
            unsayLocked();
        }
        // A zone unlocked while the walker stands in it is entered with their next step (underfoot.js). Where they stand is
        // read again: this message can arrive in the middle of testZones (entering one zone unlocks
        // the next), when the set of zones the walker is in is not up to date yet, and a teleport
        // must not credit a zone left behind.
        const point = zonePoint();
        message.unlocked.forEach((objective) => {
            if (!point || objective.type !== 'visit_zone' || !objective.zone || !inside.has(objective.zone) ||
                    enteredrecorded.has(objective.zone)) {
                return;
            }
            const zone = zonesOf(current.doc).find((z) => z.id === objective.zone);
            if (zone && zoneContains(zone, point)) {
                // A station's zone waits for the deliberate act, as on walking in; in a photo room nobody can step.
                if (stations.isStationZone(zone.id) || isPanorama()) {
                    arriveInZone(zone);
                } else {
                    underfoot.wait(zone.id, objective.title, point);
                }
            }
        });
        if (!again) {
            deliveries.effects(message.effects);
        }
        if (!unseen.waits() && (again || message.effects.some((effect) => leadsAway(effect)))) {
            // What the people of the next room say in the same breath waits for the visitor there.
            unseen.leave();
        }
        message.effects.forEach((effect) => {
            if (!unseen.keep(effect)) {
                runEffect(effect);
            }
        });
        // The weather in effect (the session's, the server's once it says): faded in over its action's fade.
        const turned = message.effects.filter((effect) => effect.do === 'weather').pop();
        followWeather(turned ? Number(turned.fade) || 0 : 0);
        followDark(message.effects);
        looks.frame(session.getMeters(), objectOf);
    });

    // The room's live text screens (textscreens.js: departure boards, gate signs), their text chosen by the scene's
    // conditions and the room clock; looked at again four times a second, drawn again only on a change. A room without
    // text screens has none and this does nothing.
    const textscreens = createTextScreens(THREE, {parent: scene3,
        anisotropy: renderer.capabilities && renderer.capabilities.getMaxAnisotropy
            ? renderer.capabilities.getMaxAnisotropy() : 0});
    let roomclockcheck = 0;
    const updateRoomClock = (force) => {
        const now = Date.now();
        if (!force && now - roomclockcheck < ROOM_CLOCK_MS) {
            return;
        }
        roomclockcheck = now;
        if (textscreens.list().length) {
            textscreens.update(session.conditionFacts(), (text) => session.fill(text));
        }
    };

    // What changes between walkable rooms and 360° photos: walking, tilt, zoom, the phone toggle,
    // the AR button and the controls help read by screen readers.
    const helpwalk = root.querySelector('[data-region="vrroom-controlshelp"]');
    const helppanorama = root.querySelector('[data-region="vrroom-controlshelp-panorama"]');
    const applyRoomKind = () => {
        const panorama = isPanorama();
        controls.setWalk(!panorama);
        // A fly-only room (the Space room) and the spheres a flier is kept out of (the room's movement and keepout).
        const roomenv = current.doc.environment || {};
        controls.setFlight(roomFlight(roomenv));
        controls.setFlyOnly(!panorama && roomenv.movement === 'fly');
        controls.setKeepout(panorama ? [] : roomenv.keepout);
        controls.setPitchLimit(panorama ? PANORAMA_PITCH : ROOM_PITCH);
        zoomfov = null;
        // The camera sees the whole room, its sky and far scenery included (in a headset too: three.js
        // passes the far plane to the session).
        camera.far = viewDistance(THREE, current.handle.environment ? current.handle.environment.group : null);
        camera.updateProjectionMatrix();
        resize();
        stagebar.setPanorama(panorama);
        // Role-play rings and badges of this room (none in a photo room); the coach's tip may change.
        roleplay.setRoom(panorama ? null : current.handle.root, current.doc.environment, current.handle.environment);
        takeSpots();
        slides.setRoom(panorama ? null : current.handle.root, current.doc.environment, current.handle.environment);
        seats.setRoom(panorama ? null : current.handle.root, current.doc.environment, current.handle.environment);
        if (pointer) {
            pointer.stop();
        }
        applySlotPictures(panorama ? null : current.handle.root, current.doc);
        // After the slot pictures: a screen with a deck hides the room's own picture there.
        screens.setRoom(panorama ? null : current.handle.root, current.doc.environment, current.handle.environment);
        // The room's live text screens (the last room's are taken down and their textures freed).
        // In the room's own frame: on its root, as its props and parts are.
        textscreens.setRoom(panorama ? null : current.doc, current.handle.root);
        updateRoomClock(true);
        exhibits.setRoom(panorama ? null : current.handle);
        characters.setRoom(panorama ? null : current.handle.root, current.doc, current.handle.environment);
        setAttention();
        creatures.setRoom(panorama ? null : current.handle.root, current.doc, current.handle.environment);
        setStages();
        coach.setRoom();
        updateXrButtons();
        updateFlyToggle();
        stage.classList.toggle('vrroom-panorama', panorama);
        const help = panorama ? helppanorama : helpwalk;
        if (help && help.id) {
            canvas.setAttribute('aria-describedby', help.id);
        }
    };
    applyRoomKind();

    // Keep the photo sphere around the head, so a photo shows no parallax when the head moves.
    const headpos = new THREE.Vector3();
    const followHead = () => {
        const sphere = panoramaSphere();
        if (!sphere || !sphere.parent) {
            return;
        }
        camera.getWorldPosition(headpos);
        sphere.parent.worldToLocal(headpos);
        sphere.position.copy(headpos);
    };

    // The arrow at the edge of the stage pointing to the next station while it is off screen.
    const nextarrow = region(root, 'vrroom-nextarrow');
    const nextchevron = region(root, 'vrroom-nextarrow-chevron');
    const nextlabel = region(root, 'vrroom-nextarrow-name');
    let nextname = null;
    const nextpos = new THREE.Vector3();
    const camspace = new THREE.Vector3();
    const updateNextArrow = () => {
        if (!nextarrow) {
            return;
        }
        const target = !xrmode && typeof current.handle.stationPosition === 'function'
            ? current.handle.stationPosition('next', nextpos) : null;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!target || !width || !height || typeof current.handle.stationTitle !== 'function') {
            nextarrow.classList.add('d-none');
            return;
        }
        const drawn = viewCamera();
        camspace.copy(target).applyMatrix4(drawn.matrixWorldInverse);
        const ndc = target.clone().project(drawn);
        const onscreen = camspace.z < 0 && Math.abs(ndc.x) <= 0.95 && Math.abs(ndc.y) <= 0.95;
        nextarrow.classList.toggle('d-none', onscreen);
        if (onscreen) {
            return;
        }
        // The direction to the station on the screen plane (behind the viewer: mirrored).
        let dx = camspace.x;
        let dy = camspace.y;
        if (camspace.z < 0) {
            dx = ndc.x * width;
            dy = ndc.y * height;
        }
        const angle = Math.atan2(-dy, dx);
        const hw = width / 2 - ARROW_MARGIN;
        const hh = height / 2 - ARROW_MARGIN;
        const reach = Math.min(Math.abs(Math.cos(angle)) > 1e-6 ? hw / Math.abs(Math.cos(angle)) : Infinity,
            Math.abs(Math.sin(angle)) > 1e-6 ? hh / Math.abs(Math.sin(angle)) : Infinity);
        const x = width / 2 + Math.cos(angle) * reach;
        const y = height / 2 + Math.sin(angle) * reach;
        // The chevron points to the station; the name sits on the inner side of it (left of a
        // chevron at the right edge), so the button never leaves the stage.
        const flip = x > width / 2;
        nextarrow.classList.toggle('vrroom-nextarrow-flip', flip);
        // The chevron's centre (22 px into the button from its pointing end) sits on (x, y).
        const shift = flip ? ' + 22px - 100%' : ' - 22px';
        nextarrow.style.transform = `translate(calc(${x.toFixed(1)}px${shift}), ${y.toFixed(1)}px)`;
        if (nextchevron) {
            nextchevron.style.transform = `rotate(${angle.toFixed(3)}rad)`;
        }
        showNextName(current.handle.stationTitle('next'));
    };
    /**
     * Name the next station on the arrow button ("Turn towards <station>" as its accessible name).
     *
     * @param {string} name Plain text.
     */
    const showNextName = (name) => {
        if (name === nextname) {
            return;
        }
        nextname = name;
        if (nextlabel) {
            nextlabel.textContent = name;
        }
        getString('turntowards', 'vrroomruntime_builtin', name).then((text) => {
            if (nextname === name) {
                nextarrow.setAttribute('aria-label', text);
                nextarrow.setAttribute('title', text);
            }
            return undefined;
        }).catch((error) => Log.debug(error));
    };
    /** The arrow button: turn the view towards the next station (level). */
    const turnToNext = () => {
        const target = !xrmode ? current.handle.stationPosition('next', nextpos) : null;
        if (!target) {
            return;
        }
        const here = camera.getWorldPosition(new THREE.Vector3());
        const yaw = Math.atan2(-(target.x - here.x), -(target.z - here.z)) / DEG;
        controls.setLook(yaw, 0);
        // And show the way there on the floor.
        guide.showNext();
        canvas.focus({preventScroll: true});
    };

    // Following a character that leads the way, for as long as the visitor wants: any move of their own ends it.
    // Following a guide on foot, of a tour or one's own: not into a place closed to this visitor, though others go in. Looked at
    // along the way they walk, which may bend round a door.
    const stopsBefore = () => {
        const route = controls.getRoute();
        const rail = route ? createRail(route.points) : null;
        const ahead = rail ? [0.3, 0.6, 0.9].map((more) => rail.at(route.walked + more)).find(closedTo) : null;
        if (!ahead) {
            return false;
        }
        controls.stopWalk();
        if (!houserules.refuses(ahead)) {
            showLocked();
        }
        return true;
    };
    const leadfollow = createLeadFollow({controls: controls, placeOf: (id) => characters.placeOf(id),
        leads: (id) => !xrmode && !cutscene.playing() && seats.current() === 0
            && (characters.leadsMe(id) || characters.tour.running() === id) && !stopsBefore(),
        onEnd: () => characters.tour.changed()});
    const walksAlone = () => {
        leadfollow.stop();
        characters.walked();
    };
    canvas.addEventListener('keydown', (e) => {
        if (/^(Arrow(Up|Down|Left|Right)|Key[WASDQE])$/.test(e.code) && !e.altKey && !e.ctrlKey && !e.metaKey) {
            walksAlone();
        }
    }, {signal: pagelisteners.signal});
    const stickregion = region(root, 'vrroom-stick');
    if (stickregion) {
        stickregion.addEventListener('pointerdown', walksAlone, {signal: pagelisteners.signal});
    }

    // Frame loop. THREE.Timer (not the deprecated THREE.Clock) skips the time a hidden tab was away.
    const timer = new THREE.Timer();
    timer.connect(document);
    // The person menu's frame: following someone, and the in-world bar in a headset (personview.js).
    const tickPeople = () => {
        if (personview) {
            personview.tick(Date.now());
        }
    };
    // The room's ambient sound ducks while a voice I hear is speaking.
    const duckAmbient = () => look3d.duck(!!(p.live && typeof p.live.anyVoiceHeard === 'function'
        && p.live.anyVoiceHeard()));
    /**
     * What a frame does only in a headset.
     *
     * @param {number} dt Seconds since the last frame.
     * @param {XRFrame} [frame] The XR frame.
     */
    const updateHeadset = (dt, frame) => {
        if ((xrmode === 'ar' || xrmode === 'mr') && !placed) {
            lasthit = xr.getHitPose(frame);
            reticle.visible = !!lasthit;
            if (lasthit) {
                reticle.matrix.fromArray(lasthit.transform.matrix);
            }
        }
        holdEyes(renderer.xr.getCamera());
        if (xrinput) {
            xrinput.update(dt);
        }
        [xrtalk, xrpanels, xrbag, xrmenu, xrtools, wristholder, toolsholder].forEach((shown) => shown && shown.update(dt));
        wristclock += dt;
        if (wristclock >= WRIST_INTERVAL) {
            wristclock = 0;
            updateWrist();
        }
    };
    /**
     * Everything a frame does before it is drawn.
     *
     * @param {number} dt Seconds since the last frame.
     * @param {XRFrame} [frame] The XR frame, in an immersive session.
     */
    const updateFrame = (dt, frame) => {
        tickPeople();
        leadfollow.tick(Date.now());
        if (!xrmode) {
            // A cut scene holds the visitor still.
            if (!cutscene.playing()) {
                controls.update(dt);
            }
            endSeatedZoom();
            pointer.update();
        } else {
            updateHeadset(dt, frame);
        }
        updateFade(dt);
        rim.update(dt, !!xrmode && (incarriage || (!!xrinput && (xrinput.isFast() || xrinput.isRunning()))));
        director.update(dt);
        notes.update();
        look3d.update(dt);
        updateDaylight();
        strikeroom.update();
        duckAmbient();
        updateCelebration(dt);
        followHead();
        updateTurn(dt);
        houserules.update();
        updateTapes();
        updateRoomClock(false);
        looks.glide(session.getMeters(), objectOf);
        turning.update(dt, objectOf);
        if (moving.update(objectOf)) {
            obstacleversion++;
        }
        if (worked.update(dt)) {
            obstacleversion++;
        }
        updateActions();
        unseen.update();
        testZones();
        watchPortals();
        stations.update(dt, awaiting);
        approaching.update(dt);
        spreadIfJoined(dt);
        current.handle.update(dt, timer.getElapsed());
        updatePhysics(dt);
        heldthings.update(dt);
        gestures.update(dt);
        lying.update();
        shadows.update(dt);
        handwork.update(dt);
        if (night) {
            night.update(dt);
        }
        if (typeof current.handle.declutter === 'function') {
            // In a headset no decluttering (each eye sees the labels apart): the room's labels are drawn as built.
            current.handle.declutter(xrmode ? null : viewCamera(), dt, canvas.clientHeight);
        }
        if (typeof current.handle.makeWay === 'function') {
            // Station labels and markers fade for a face in front of them, and labels for an open role card.
            current.handle.makeWay(viewCamera(), avatars ? avatars.headPositions() : [], dt, !xrmode && roleplay.isOpen());
        }
        updateNextArrow();
        if (!xrmode) {
            // The coach watches the view turn and move; the role-play badge follows where the student stands.
            const standing = controls.getPosition();
            coach.update(controls.getYaw(), standing);
            roleHere(standing);
            // At a lectern with slides the role shows as its chip only: its card would cover the lectern's monitor.
            roleplay.setCompact(screens.atAnyLectern(standing));
        }
        // The presenter's lectern bar (and the bigger view going when they leave the lectern).
        screens.update();
        [hands, dance, poke].forEach((shown) => shown && shown.update());
        guide.update(dt);
        slides.update(dt);
        exhibits.update();
        followStep();
        linerides.update();
        seats.update(dt);
        if (work) {
            work.update(performance.now());
        }
        characters.update(dt, performance.now());
        notices.hold(characters.isAsking());
        session.late.arrived();
        creatures.update(dt, performance.now());
        showPathShown();
        if (avatars) {
            avatars.update(dt, performance.now());
        }
        stations.follow();
    };

    let framefailed = false;
    // A turn of the view after a step back (house rules): {from, to, t} in degrees, t from 0 to 1 over TURN_TIME.
    let turnview = null;
    const updateTurn = (dt) => {
        if (!turnview || fade) {
            return;
        }
        turnview.t = Math.min(1, turnview.t + dt / TURN_TIME);
        const delta = ((turnview.to - turnview.from) % 360 + 540) % 360 - 180;
        const eased = turnview.t * turnview.t * (3 - 2 * turnview.t);
        controls.setLook(turnview.from + delta * eased, controls.getLook().pitch * 180 / Math.PI);
        if (turnview.t >= 1) {
            turnview = null;
        }
    };
    let updatefailed = false;
    const nearlimit = createNearLimit(THREE, {root: scene3, skip: rig});
    renderer.setAnimationLoop((time, frame) => {
        timer.update(time);
        const dt = timer.getDelta();
        try {
            updateFrame(dt, frame);
        } catch (error) {
            // A frame whose update fails is still drawn: an undrawn frame shows as a black flash in a headset.
            if (!framefailed) {
                framefailed = true;
                Log.debug(error);
            }
        }
        // Drawn on the eased or sweeping camera pose, which is put back right after (arrival.js); with
        // the glow at high quality, straight to the screen or the headset otherwise (render.js).
        director.beforeRender();
        try {
            // Apart from the drawing: a part of an avatar that throws must never leave the frame undrawn (the room would
            // look frozen on the last frame while a cut scene ran on its own clock).
            try {
                // The frame's own time (the one the moves of this frame were made with), not the clock at this point
                // of the frame: the follow camera's ease must see the same frame length as the visitor's steps did.
                selfview.update(time);
                cutscene.update(performance.now());
            } catch (error) {
                if (!updatefailed) {
                    updatefailed = true;
                    Log.warn(error);
                }
            }
            let drawfrom = selfview.active() ? selfview.camera() : camera;
            sceneOnly(cutscene.playing());
            if (cutscene.playing()) {
                drawfrom = cutscene.camera();
            }
            veil.drawFrom(drawfrom);
            // High up the camera's near limit grows (not in a cut scene, nor while an exhibit is seen without perspective).
            try {
                nearlimit.before(drawfrom, time, {flying: controls.getMovement() !== 'walk' && !cutscene.playing()
                    && !drawfrom.userData.perspective, headset: !!xrmode, close: drawfrom !== camera});
            } catch (error) {
                if (!updatefailed) {
                    updatefailed = true;
                    Log.warn(error);
                }
            }
            look3d.render(scene3, drawfrom);
            if (xrmode && xrinput && drawfrom === camera) {
                xrinput.drawn();
            }
        } finally {
            nearlimit.after();
            director.afterRender();
        }
        tickNextRoom(dt);
    });

    session.start('builtin-3d', sceneid());
    // The layout key ties the saved position to the room's surroundings and start point (see prepareRoom).
    // While a rule's move waits, the place to come back to is the one it leads to: its rule does not fire again.
    const here = () => {
        const due = session.late.move();
        const goal = due ? scenes.find((s) => spawnsOf(s).some((sp) => sp.id === due)) : null;
        const spot = goal ? spawnsOf(goal).find((sp) => sp.id === due) : null;
        return goal ? {scene: goal.id, position: spot.position.map(Number), yaw: Number(spot.yaw) || 0, key: layoutKey(goal)}
            : {scene: sceneid(), position: linerides.stands() || controls.getPosition(),
                yaw: controls.getYaw(), key: layoutKey(current.doc)};
    };
    // A place an exhibit's follow view carried the visitor to is not a place to come back to.
    // This view stops: where the visitor stands is remembered for the next one (not a place in a headset's own room).
    const rememberPlace = () => {
        if (!xrmode || session.late.move() !== null) {
            lastplaces.set(session, here());
        }
    };
    session.startResume(() => ((xrmode || followed) && session.late.move() === null ? null : here()));
    if (p.loadbar) {
        p.loadbar.done();
    }
    clearMessage(root, strings.loading);

    // Behat hooks: the ready mark always; the test object only where the site allows it (config_builder::test_hooks(),
    // on a Behat site or where config.php sets $CFG->vrroomtesthooks), as it can act for the visitor and read others.
    root.dataset.vrroomReady = '3d';
    const testHooks = () => ({
        // The room as three.js has it.
        scene3: () => scene3,
        night: () => night,
        // The person menu (personview.js): its state, an action as its button does it, a head's place in the page.
        people: () => (personview ? personview.testState() : null),
        // A headset's talk (xrtalk.js): its buttons, and where a point of the room is for one who holds a controller.
        xrTalk: () => (xrtalk ? xrtalk.state() : null),
        // And the bag there (xrbag.js).
        xrBag: () => (xrbag ? xrbag.state() : null),
        // And the hand's menu and the guide to the controllers (xrmenu.js).
        xrMenu: () => (xrmenu ? xrmenu.state() : null),
        // What an exhibit offers on the right hand, and what carries the visitor (exhibitboard.js, xrcarry.js).
        xrTools: () => (xrtools ? xrtools.state() : null),
        xrCarried: () => headcarry.id(),
        // The Menu button on the wrist, where it is in the room.
        xrWrist: () => (wrist ? {menu: wrist.getTargets().filter((mesh) => wrist.isMenu(mesh))
            .map((mesh) => mesh.getWorldPosition(new THREE.Vector3()).toArray())[0]} : null),
        xrReach: (point) => rig.worldToLocal(new THREE.Vector3(...point)).toArray(),
        // Stand at a floor position facing a yaw (degrees), as a start point does: for pictures from a set place.
        teleport: (position, yaw) => controls.teleport(position, yaw),
        // The shots the last cut scene chose, with their scores (cutscene.js shots()).
        cutsceneShots: () => cutscene.shots(),
        personAct: (action, peerid, text) => (personview ? personview.testAct(action, peerid, text) : null),
        headAt: (peerid) => (personview ? personview.testHeadAt(peerid) : null),
        // A touch on an item as a click on it does (a group talk orb: its prompt).
        touchItem: (id) => activate(findItem(id)),
        strikes: () => strikeroom.state(),
        strike: (id) => strikeroom.run({'do': 'strike', target: id}),
        creatures: () => creatures.list(),
        creatureGo: (name, where) => creatures.goTo(name, where),
        creaturePath: (from, to) => creatures.path(from, to),
        creatureCost: () => creatures.cost(),
        // Physical things (0.2.6).
        physics: () => ({active: physics.active(), authority: worldsync.isAuthority(), shared: worldsync.isShared(),
            slow: slowmeter.slow(),
            version: worldsync.version(), holding: carry.holding(), weights: physics.weights(), state: physics.state(),
            holds: physics.holds(), bodies: physics.keys().map((key) => {
                const b = physics.get(key);
                const at = b.object.position;
                const q = b.object.quaternion;
                return {key: key, at: [at.x, at.y, at.z].map((v) => Math.round(v * 1000) / 1000), holder: b.holder,
                    fills: b.fills, shown: b.object.visible !== false,
                    q: [q.x, q.y, q.z, q.w].map((v) => Math.round(v * 10000) / 10000)};
            })}),
        carryTake: (key) => carry.take(key),
        // A drag sliding a rod, as the controls make one (points of the view, -1..1).
        carrySlideStart: (ndc) => carry.slideStart(ndc),
        rideOn: (key) => ride.mount(key),
        rideOff: () => ride.getOff(),
        riding: () => ride.riding(),
        carrySlideTo: (ndc) => carry.slideTo(ndc),
        carrySlideEnd: () => carry.slideEnd(),
        // A piece several carry: its grips in the world now, and whose is which (heavy.js; the side-view walk).
        heavyGrips: (key) => {
            const taken = gripsTaken(key);
            return taken ? {world: taken.grips.world, holder: taken.holder, helpers: Object.fromEntries(taken.helpers),
                self: taken.self, helping: myhelp, spot: myhelp ? mySpot() : null, goal: helpgoal} : null;
        },
        // Whether a floor point is free for this walker (the navigation grid; the helper's standable spot).
        freeAt: (point) => controls.freeAt(point),
        // Look in a direction (yaw, pitch in degrees; the side-view walk's frames from above).
        setLook: (yaw, pitch) => controls.setLook(yaw, pitch),
        // A test path no visitor can reach: a second thing held at once (the shared world allows two, MAX_HELD; the
        // carrying here holds one), left where it lies.
        holdSecond: (key) => worldsync.take(key),
        holdEvents: () => worldsync.holdEvents(),
        driverEvents: () => (p.live && typeof p.live.driverEvents === 'function' ? p.live.driverEvents() : []),
        releaseSecond: (key) => worldsync.release(key, {}),
        heldTold: () => Object.fromEntries(Array.from(heldtold.entries())),
        avatarHeldSupported: () => !!(avatars && typeof avatars.setHeld === 'function'),
        carryPut: (point) => carry.put(point),
        carryDrop: () => carry.drop(),
        carryPour: () => carry.pour(),
        resetRoom: () => worldsync.reset(),
        faces: () => characters.faces(),
        drivesCreatures: () => !p.live || !p.live.isJoined() || p.live.drivesActors(sceneid()),
        liveInfo: () => (p.live ? {joined: p.live.isJoined(), scene: sceneid(), driver: p.live.actorDriver(sceneid()),
            peers: p.live.getPeers().map((peer) => ({id: peer.peerid, connected: peer.connected,
                sc: (p.live.getPeerState(peer.peerid) || {}).sc}))} : null),
        stairs: () => controls.stairs().map((st) => ({foot: st.foot, head: st.head, flights: st.flights.map((f) => ({
            foot: f.foot, head: f.head, width: f.width}))})),
        clickStairs: (point) => controls.walkToStairsAt(point),
        route: () => controls.getRoute(),
        renderInfo: () => ({calls: renderer.info.render.calls, triangles: renderer.info.render.triangles}),
        micOn: () => {
            const voice = p.live && typeof p.live.getVoice === 'function' ? p.live.getVoice() : null;
            return voice ? voice.enableMic().then(() => voice.micstate, (e) => String(e)) : null;
        },
        stage: () => {
            const voice = p.live && typeof p.live.getVoice === 'function' ? p.live.getVoice() : null;
            if (!voice) {
                return null;
            }
            const peers = (p.live.getPeers() || []).map((peer) => ({peerid: peer.peerid, name: peer.name,
                stage: voice.getStage(peer.peerid), level: voice.getLevel(peer.peerid),
                gains: voice.getVoiceGains(peer.peerid)}));
            return {own: voice.getOwnStage(), audio: voice.ctx ? voice.ctx.state : null, mic: voice.micstate, peers: peers};
        },
        perchFoot: (perch) => creatures.perchFoot(perch),
        enterZone: (name) => {
            const zone = zonesOf(current.doc).find((z) => z.name === name || plainText(z.name) === name);
            if (!zone) {
                return false;
            }
            const c = vec3(zone.center, [0, 0, 0]);
            const size = vec3(zone.size, [0, 0, 0]);
            // The zone's floor: its centre less half its height (0 for a zone standing on the ground).
            // A test hook's visit counts at once (no dwell): flagged, and confirmed if already inside.
            instantzones.add(zone.id);
            // The place changes at once; only the camera glides there, or fades when the way is not
            // clear on one floor (arrival.js travel).
            director.travel(() => controls.teleport([c[0], c[1] - size[1] / 2, c[2]], null), travelOptions);
            // Leaving the zone one was in, and arriving in this one, are recorded now, inside the test's step, not by a
            // later frame: a frame's "exited" redrew the progress panel under Behat's next click (a stale element).
            testZones();
            confirmZone(zone.id);
            return true;
        },
        clickObject: (name) => {
            const matches = (Array.isArray(current.doc.interactables) ? current.doc.interactables : []).filter((i) => {
                const record = current.handle.items.get(i.id);
                const title = i.content && i.content.title ? plainText(i.content.title) : '';
                return record && record.group.visible && (i.name === name || plainText(i.name) === name || title === name);
            });
            const item = matches.find((i) => i.kind === 'hotspot') || matches[0];
            if (!item) {
                return false;
            }
            if (item.kind === 'exhibit') {
                // As a real click on it: step up to it and open its panel.
                return exhibits.clickItem(item.id);
            }
            activate(item);
            return true;
        },
        currentScene: () => sceneid(),
        // How a thing with a handle stands.
        handleState: (id) => worked.state(id),
        // What one can do here by a button, and doing it.
        actions: () => actionsNow(),
        act: (kind, id, choice) => doAction(kind, id, choice),
        // Stand somewhere, read where, and find a room point on the page: a test then clicks there for real.
        place: (position, yawdeg) => controls.teleport(position, yawdeg),
        position: () => controls.getPosition(),
        look: () => controls.getLook(),
        cameraFar: () => camera.far,
        selfView: () => selfview.active(),
        screenOf: (point) => {
            const v = new THREE.Vector3(Number(point[0]), Number(point[1]), Number(point[2])).project(viewCamera());
            const rect = canvas.getBoundingClientRect();
            return v.z > 1 ? null : [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
        },
        // A click at a room point, as the mouse there would (the canvas's own click: a staircase, the floor, a thing):
        // {at: [x, y] on the page, top: what a real mouse click there would land on (the canvas, or what covers it)},
        // or null when the point is behind the view.
        clickPoint: (point) => {
            const v = new THREE.Vector3(Number(point[0]), Number(point[1]), Number(point[2])).project(viewCamera());
            if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) {
                return null;
            }
            const rect = canvas.getBoundingClientRect();
            const at = [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
            const top = document.elementFromPoint(at[0], at[1]);
            controls.click({x: v.x, y: v.y});
            let what = null;
            if (top === canvas) {
                what = 'canvas';
            } else if (top) {
                what = top.className || top.tagName;
            }
            return {at: at, top: what};
        },
        seat: () => seats.current(),
        sitOn: (number) => seats.sitOn(number),
        seatPlaces: () => seats.places(),
        standUp: () => seats.standUp(),
        seatAt: (x, y) => {
            const rect = canvas.getBoundingClientRect();
            return seats.pickAt({x: (x - rect.left) / rect.width * 2 - 1, y: -((y - rect.top) / rect.height) * 2 + 1});
        },
        slide: (screen) => screens.current(screen),
        lecternZoomed: () => screens.isZoomed(),
        lecternButtons: () => screens.buttonsInfo(),
        hands: () => (hands ? hands.state() : null),
        handAct: (action, peerid) => (hands ? hands.act(action, peerid) : null),
        dance: () => (dance ? dance.state() : null),
        // The characters: where each is and what its patrol is doing (G3).
        characters: () => characters.state(),
        tour: () => characters.tour.state(),
        bubble: () => characters.testBubble(),
        danceAct: (what) => (dance ? dance.act(what) : null),
        // Send a dance record as it is, a name no browser knows included (tests: what receivers ignore).
        danceSend: (record) => (p.live && p.live.setDance ? p.live.setDance(record) : null),
        // Every other person's whole live state, as this browser has it (tests: what a presenter's actions send).
        peerStates: () => (p.live ? p.live.getPeers().map((peer) => p.live.getPeerState(peer.peerid)) : []),
        exhibit: (id) => exhibits.state(id),
        exhibitSim: (id, index, value, final) => exhibits.simAct(id, index, value, final),
        exhibitGauge: (id, readout) => exhibits.gaugeAt(id, readout),
        inside: () => Object.assign(insideview.state(), {scene: sceneid()}),
        insideAct: (action, index) => insideview.act(action, index),
        goInside: (id) => (exhibits.get(id) ? goInside(exhibits.get(id)) : null),
        peers: () => (avatars ? avatars.getPeerPositions3D() : []),
        movement: () => controls.getMovement(),
        setMovement: (state) => controls.setMovement(state),
        home: () => goHome(),
        daylight: () => (daylight ? Object.assign({mood: daylight.mood(), still: daylight.still(), cycles: daylight.cycles(),
            ownstart: Number(config.timestart) || 0, shared: sharedday}, daylight.testState()) : null),
        // The room clock (DESIGN-airport-round §2): its times (seconds into the attempt; null: never), the second now,
        // and each time as shown.
        clock: () => {
            const clock = session.clock();
            const filled = {};
            Object.keys(clock.times).forEach((name) => {
                filled[name] = session.fill('{time:' + name + '}');
            });
            return {times: clock.times, now: clock.now, filled: filled};
        },
        // The announcement shown in the banner (announcer.js), '' when none.
        announcement: () => announcer.text(),
        // The live text screens and the lines each shows now.
        screens: () => {
            updateRoomClock(true);
            return textscreens.list();
        },
        materials: (name) => {
            const found = [];
            scene3.traverse((o) => [].concat(o.material || []).forEach((m) => {
                if (m.name === name) {
                    found.push({node: o.name, uuid: m.uuid, visible: o.visible,
                        color: m.color ? m.color.getHexString(THREE.SRGBColorSpace) : null});
                }
            }));
            return found;
        },
    });
    if (config.testhooks === true) {
        root.vrroomTest = testHooks();
    }
    canvas.focus({preventScroll: true});
    showIntro(root, session, current.doc, config, !!resume, canvas, pagelisteners.signal);
    if (config.preview) {
        showMissingRoom(root, current.doc, strings);
    }

    /**
     * Teacher preview, "Preview from here": where to put the visitor for a task (its place, as "Take me there" finds
     * it) or a person (about 1.4 m from them on the side the visitor stands), and what to face.
     *
     * @param {Object} place {kind: 'objective'|'person', id}
     * @returns {Object} {target: [x, y, z]|null, look: [x, y, z]|null}
     */
    const previewTarget = (place) => {
        if (place.kind === 'objective') {
            const task = (session.getState().objectives || []).find((o) => o.id === place.id);
            const spot = task && !session.getState().hidden.has(task.id)
                ? placeOfObjective(THREE, current.doc, current.handle, task, controls.getPosition()) : null;
            const zone = task && task.type === 'visit_zone' && Array.isArray(current.doc.zones)
                ? current.doc.zones.find((z) => z && z.id === task.zone) || null : null;
            return spot ? startSpot(spot, zone, controls.getPosition()) : {target: null, look: null};
        }
        const at = place.kind === 'person' ? characters.placeOf(place.id) : null;
        if (!at) {
            return {target: null, look: null};
        }
        const here = controls.getPosition();
        const dx = here[0] - at[0];
        const dz = here[2] - at[2];
        const far = Math.hypot(dx, dz);
        const way = far > 0.01 ? [dx / far, dz / far] : [0, 1];
        return {target: [at[0] + way[0] * 1.4, at[1], at[2] + way[1] * 1.4], look: at};
    };

    return {
        // Teacher preview (previewpanel.js): "Start the preview again" puts the visitor back at the room's start.
        /**
         * Teacher preview: the current room's role-play places by the person in the role ("Security officer").
         *
         * @returns {Map<string, string>} place id ("roleplay:<pair>:<side>") → name
         */
        previewPlaces: () => {
            const envs = [current.doc && current.doc.environment, current.handle && current.handle.environment];
            const env = envs.find((e) => e && Array.isArray(e.roleplay));
            return new Map(spotsOf(env ? env.roleplay : null).map((spot) => {
                // The person in the role ("Security officer"), else the pair's name.
                const pair = spot.spot.split(':').slice(1, -1).join(':');
                return [spot.spot, spot.role ? spot.role.name : pair];
            }));
        },
        // Physical things go back too, unless others share this live room (their things are not the preview's). In a
        // multi-room activity it starts again in the first room, built afresh: its things where they first stood.
        previewHome: () => {
            if (stopped || !config.preview) {
                return null;
            }
            const first = restartRoom(config, sceneid());
            if (first) {
                return goTo(first, null);
            }
            if (physics.active() && !(p.live && p.live.isJoined()) && worldsync.canReset()) {
                worldsync.reset();
            }
            return goHome();
        },

        /**
         * Begin a character's guided tour at one of its stops ("Try the tour" in the room editor).
         *
         * @param {string} id The character.
         * @param {string} line The stop's line.
         * @returns {boolean} false when the room shown has no such tour
         */
        previewTour: (id, line) => {
            const guide = (Array.isArray(current.doc.characters) ? current.doc.characters : []).find((c) => String(c.id) === id);
            return !stopped && !!config.preview && !!guide && characters.tour.begin(guide, line);
        },

        /**
         * Teacher preview, "Preview from here" (the Story tab): once the room has loaded, put the visitor at a task's
         * place (where "Take me there" walks to, at once) or before a person (about 1.4 m from them on the side the
         * visitor stands, facing them). Nothing happens for another room's task, a hidden one or in a headset.
         *
         * @param {Object|null} place {kind: 'objective'|'person', id}
         * @returns {Promise<boolean>} whether the visitor was put there
         */
        previewStartAt: (place) => new Promise((resolve) => {
            if (place) {
                characters.tour.free();
            }
            const settle = (left) => {
                if (roomloaded || stopped || left <= 0) {
                    resolve();
                } else {
                    setTimeout(() => settle(left - 1), 100);
                }
            };
            settle(150);
        }).then(() => {
            if (stopped || !config.preview || xrmode || isPanorama() || !place || typeof place.id !== 'string') {
                return false;
            }
            const {target, look} = previewTarget(place);
            if (!target) {
                return false;
            }
            const yaw = look ? Math.atan2(-(look[0] - target[0]), -(look[2] - target[2])) / DEG : userYaw() / DEG;
            const spot = controls.findStart(target, yaw, {maxradius: 1.5});
            const position = spot && spot.free && spot.position ? spot.position : target;
            const facing = look ? Math.atan2(-(look[0] - position[0]), -(look[2] - position[2])) / DEG : yaw;
            controls.teleport(position, facing);
            return true;
        }),

        /**
         * The way out of an escape room: the door opens (fades), the light comes up, a door sound.
         *
         * @param {Object[]} objectives The objectives just completed (their targets are the door).
         * @returns {Promise} Resolved when it is over (about a second).
         */
        celebrate: (objectives) => (stopped ? Promise.resolve() : celebrate(objectives)),

        /**
         * Where a task can be walked to in the room shown now (guide3d.placeOf), or null: no "Take me
         * there" for it (another room, a hidden station, a photo room, a headset, nothing standing for it).
         *
         * @param {Object|string} objective The task (from session.getState().objectives) or its id.
         * @returns {Object|null} {position, face, box}
         */
        placeOf: (objective) => {
            const task = typeof objective === 'string'
                ? (session.getState().objectives || []).find((o) => o.id === objective) : objective;
            if (stopped || xrmode || isPanorama() || !task || session.getState().hidden.has(task.id)) {
                return null;
            }
            return placeOfObjective(THREE, current.doc, current.handle, task, controls.getPosition());
        },

        /**
         * "Take me there": walk along the path round the furniture to a task's place, turning to its
         * station at the end. Nothing happens when the task has no place here.
         *
         * @param {Object|string} objective The task or its id.
         * @returns {boolean} whether the walk started
         */
        takeMeThere: (objective) => {
            const task = typeof objective === 'string'
                ? (session.getState().objectives || []).find((o) => o.id === objective) : objective;
            if (stopped || xrmode || isPanorama() || !task || session.getState().hidden.has(task.id)) {
                return false;
            }
            const place = placeOfObjective(THREE, current.doc, current.handle, task, controls.getPosition());
            approaching.stop();
            panels.close();
            if (!guide.takeMeThere(place)) {
                return false;
            }
            canvas.focus({preventScroll: true});
            getString('walkingto', 'vrroomruntime_builtin', plainText(task.title || '')).then((text) => {
                announce(root, text);
                return undefined;
            }).catch((error) => Log.debug(error));
            return true;
        },

        /**
         * Make the next station's marker glow strongly (bigger pulse, amber halo), or stop: the
         * coached start's "Walk to the glowing station".
         *
         * @param {boolean} on Whether it glows.
         */
        highlightNext: (on) => stations.highlightNext(on),

        /** Stop the 3D view and release everything. */
        stop: () => { // eslint-disable-line complexity
            if (stopped) {
                return;
            }
            pagelisteners.abort();
            rememberPlace();
            // A driver leaving says so, as on a room change, while the live room is still there to tell; and no longer
            // says what it holds.
            clearInterval(keepalive);
            worldsync.leaveRoom();
            stopped = true;
            if (keycapture) {
                keycapture.dispose();
            }
            p.setStopped();
            if (asking) {
                asking.close();
            }
            if (xr.mode) {
                xr.exit();
            }
            renderer.setAnimationLoop(null);
            worldoffs.forEach((off) => (typeof off === 'function' ? off() : null));
            if (typeof offPeerRoles === 'function') {
                offPeerRoles();
            }
            stopClear();
            if (work) {
                work.dispose();
            }
            if (resetbutton) {
                resetbutton.removeEventListener('click', onResetRoom);
            }
            // The carry bar's listener (the bar outlives this run), and the physics for good (a load still waiting for
            // the engine builds nothing).
            ride.dispose();
            linerides.dispose();
            carry.dispose();
            physics.close();
            timer.dispose();
            observer.disconnect();
            guide.dispose();
            controls.detach();
            stagebar.dispose();
            coach.dispose();
            roleplay.dispose();
            slides.dispose();
            exhibits.dispose();
            insideview.dispose();
            if (hands) {
                hands.dispose();
            }
            if (dance) {
                dance.dispose();
            }
            if (poke) {
                poke.dispose();
            }
            seats.dispose();
            screens.dispose();
            textscreens.dispose();
            announcer.dispose();
            if (inventory) {
                inventory.dispose();
                inventory = null;
            }
            characters.dispose();
            voices.dispose();
            document.removeEventListener('visibilitychange', onVisibility);
            creatures.dispose();
            cutscene.dispose();
            tourbar.dispose();
            selfview.dispose();
            pointer.dispose();
            if (personview) {
                personview.dispose();
            }
            unslides.forEach((u) => (typeof u === 'function' ? u() : null));
            unstages.forEach((u) => (typeof u === 'function' ? u() : null));
            unactors.forEach((u) => (typeof u === 'function' ? u() : null));
            unsubscribe();
            meterhud.destroy();
            looks.dispose();
            turning.dispose();
            moving.dispose();
            worked.dispose();
            heldthings.dispose();
            gestures.stop();
            shadows.dispose();
            handwork.dispose();
            if (night) {
                night.dispose();
            }
            stage.removeEventListener('click', onHudClick);
            stage.removeEventListener('pointerdown', primeSound);
            stage.removeEventListener('keydown', primeSound);
            unbindsound();
            stations.dispose();
            unfollow.forEach((fn) => fn());
            unfollow = [];
            if (celebration && !celebration.over) {
                celebration.resolve();
            }
            stage.removeEventListener('beforexrselect', onBeforeXrSelect);
            panels.close();
            if (messagetimer) {
                window.clearTimeout(messagetimer);
            }
            unnotify();
            if (xrinput) {
                xrinput.dispose();
                xrinput = null;
            }
            endXrTalk();
            if (xrpanels) {
                xrpanels.dispose();
                xrpanels = null;
            }
            if (wrist) {
                wrist.dispose();
                wrist = null;
                wristholder = null;
            }
            session.stop();
            // The list view shows nobody walking.
            session.late.holds(null);
            session.late.walks(null);
            if (avatars) {
                avatars.dispose();
            }
            nextroom.dispose();
            current.handle.dispose();
            reticle.geometry.dispose();
            reticle.material.dispose();
            director.dispose();
            look3d.dispose();
            // The renderer stays with the canvas for the next start (glcontext.js); the room's own GPU memory went
            // with its handle, the pipeline and the reticle above.
            renderer.xr.removeEventListener('sessionstart', onXrStart);
            releaseRenderer(renderer);
            [vrbutton, arbutton, exitbutton, xrnote, xrstatus].forEach((element) => {
                if (element) {
                    element.classList.add('d-none');
                }
            });
            stage.classList.add('d-none');
            stage.classList.remove('vrroom-touch', 'vrroom-xr', 'vrroom-xr-overlay');
            delete root.dataset.vrroomReady;
            delete root.vrroomTest;
        },
    };
};
