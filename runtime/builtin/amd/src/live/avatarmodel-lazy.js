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
 * A simple procedural avatar for a person in a live room: a head with a face screen, a body,
 * hands in VR, a name label and a ring that shows when the person speaks.
 *
 * The same builder draws the live avatars and the preview of the avatar designer (local_vravatar),
 * so what a person designs is exactly what the others see.
 *
 * Appearance document "vrroom-avatar/1" (only names are stored and sent; the hex values are here).
 * Every key is optional; a missing or unknown value is the default (marked *), and the defaults
 * draw the look of the first version, so designs saved before a key existed look the same:
 *
 *     {"schema": "vrroom-avatar/1",
 *      "body": "capsule*|slim|broad",
 *      "head": "round*|square|oval|heart",
 *      "color": <colour, blue*>, "accent": <colour, grey*>,
 *      "skin": "match*|porcelain|fair|light|medium|tan|brown|dark|deep",
 *      "hair": "none*|short|long|bun|curly|afro|ponytail|braids|buzz|bob|mohawk|sidepart|pigtails|topknot",
 *      "haircolor": <hair colour, brown*>,
 *      "eyes": "dots*|round|almond|sleepy", "brows": "none*|thin|thick|arched",
 *      "nose": "none*|small|round|pointed", "ears": bool (false*),
 *      "beard": "none*|stubble|moustache|goatee|full",
 *      "glasses": bool (false*), "hat": "none*|cap|beanie|sunhat|pirate", "picture": bool (true*),
 *      "outfit": "none*|<costume id>",
 *      "hands": "natural*|cartoon|glove|robot|paw", "handcolor": "skin*|<colour>",
 *      "face": "drawn*|plate"}
 *
 * Face: "drawn" (the default) paints the eyes, brows, nose and a mouth in dark lines straight on
 * the skin, with no screen, and the webcam shows in a rounded window over the face; "plate" shows the
 * face as display graphics (dark LED pixels) on a screen of lit, coloured glass (from the accent colour)
 * in a heavy bezel, a plain rounded rectangle standing in front of the face. An
 * appearance that does not say which face it has gets the drawn face.
 *
 * Colours: red #d32f2f, orange #f57c00, yellow #fbc02d, green #388e3c, teal #00897b, cyan #00acc1,
 * blue #1e88e5, indigo #3949ab, purple #8e24aa, pink #d81b60, brown #6d4c41, grey #757575,
 * black #1b1b1d, white #f4f4f2.
 * Hair colours: black #1c1c1c, brown #5d3a1a, blonde #e0c068, auburn #8d3b1f, grey #9e9e9e,
 * white #eeeeee, red #b8452a, pink #e78fb3, blue #3f6fd8, purple #7b4bb5.
 * Skin tones: porcelain #f9e4d8, fair #f1cfb6, light #e3b48f, medium #c99266, tan #b07646,
 * brown #8a5636, dark #683f25, deep #472a19; "match" uses the body colour, as the first version did.
 * The body colour is used for the body, and for the head and hands when the skin is "match"; the
 * accent colour for the collar, the belt, the hat and hair ties. Beards use the hair colour (the
 * face screen carries no hair: no moustache or patch under the lip on it; stubble is a soft shadow
 * round it). The face screen has no nose.
 * Hands (live/avatarhands-lazy): low-poly hands that turn with the hand pose and take the gesture of the
 * pose (open, point, grip, pinch); glove, robot and paw have parts in the accent colour, robot is
 * metallic. The retired "sphere" (the first version's balls) and "mitten" are drawn as "natural".
 * "handcolor" "skin" is the skin tone (the body colour for skin "match"), else one of the body colours.
 * A costume whose extras say ownhands draws no hands of ours. Desktop and phone people (mode '3d')
 * get resting hands beside the body.
 * "outfit" names a costume: "none", or a costume id (lower-case letters, digits and hyphens; which
 * ids exist is up to the plugin that offers costumes, local_vravatar). The hat "pirate" is a model too.
 *
 * Costumes (models, "vrroom-costume/1"): the builder never knows where costumes come from. The caller
 * gives the model URLs as assets {outfit: url, hat: url} (createAvatar() option assets, the third
 * argument of setAppearance()); an outfit other than "none" is worn when assets.outfit is given, the
 * pirate hat when assets.hat is given. The glTF binary files are loaded once per URL with three.js's
 * GLTFLoader (shared by every avatar, cloned per avatar), and their scene extras
 * {"vrroom": {schema, kind, neck, headscale, screen, tint, ownhands, lights, hat}} say how to wear them
 * (feet at y = 0, facing -Z, metres; "neck" is where our head centre goes):
 * - kind "body": the costume replaces the built-in body and follows its position and yaw; our head
 *   sits at its neck point, scaled by headscale (and doubled while the webcam shows). The materials
 *   named in tint take the accent colour; lights are small glowing lamps (a bright bead with a soft
 *   halo), gently pulsing (steady with prefers-reduced-motion).
 * - kind "device" (a laptop, a monitor, a TV, a computer): replaces the head and the body; the device
 *   turns with the head's yaw (and a little with its pitch) and its screen (extras.screen) shows the
 *   face screen: the designed face, the profile picture or the webcam, cropped to fill it. A device
 *   that stands on the floor (a robot with a screen for a head) is worn like a body, with the face on
 *   its screen. The head does not grow for the webcam on a device.
 * - kind "accessory" with a hat offset: the pirate hat, worn on the head like the other hats.
 * A costume that cannot be loaded, or no asset, leaves the avatar as it would be without it.
 *
 * Head shapes: round (a sphere), square (a rounded cube), oval (taller and narrower) and heart
 * (wider at the brow, narrow chin). The hair, hats, glasses, ears, beard and the face screen follow
 * the shape. Hair never covers the face screen; ears are left out under hair that covers them
 * (long, bob, afro, curly), and other hair is cut round the ears when they show. Under a hat, the
 * parts of the hair a hat would squash are left out (the mohawk's spikes, the top knot, the curls
 * and afro clumps on top, and the afro is flatter), and over the afro, the bob and the side part the
 * hat is drawn a little bigger, so the hat shows from every side.
 *
 * Without an appearance (null) the avatar looks as before: one colour worked out from the seed
 * (the anonymous peer id) and a pale glass visor band. The webcam still works on such an avatar: the video
 * fades in on a screen over the visor.
 *
 * The face screen is on the front of the head (-Z): it shows the designed face (eyes, brows, a
 * smile and stubble), the profile picture as a round badge when the appearance asks for it and a
 * picture URL is given, and the live webcam when setVideo() is given a playing video element. The
 * video is shown un-mirrored (as the camera sees the person, which is how the others see them),
 * cropped to fill the screen, and cross-faded in and out over about 300 ms. While the video shows,
 * the glasses, the nose and the beard are hidden (the real face is on the screen); while the profile
 * picture shows, the nose and the moustache are hidden so they do not cover it.
 *
 * A new avatar stands in its group with its head centre at (0, STANDING_HEAD_HEIGHT, 0) looking
 * along -Z, until setPose() moves it; a preview camera should look at it from -Z.
 *
 * The avatar as a group with a sphere head follows mod_gear's collaborative viewer.
 *
 * @module     vrroomruntime_builtin/live/avatarmodel-lazy
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createUpperBody, createLowerBody, createTorso, newGait, stepGait, armStride, strideArm, shoulderAt,
    shoulderTurn, walkLean, shoulderPoint,
    armDrop, armReach, seatLift, bodyPoint, torsoFrame, bodyIdle, strideDrop, thighsFolded, hipPoint,
    kneesTogether, seatedKnee, LEG, neckOuterRadius}
    from 'vrroomruntime_builtin/live/avatarbody-lazy';
import * as HEAD from 'vrroomruntime_builtin/live/avatarhead-lazy';
import * as FACE from 'vrroomruntime_builtin/live/avatarface-lazy';
import * as HAIR from 'vrroomruntime_builtin/live/avatarhair-lazy';
import * as WEAR from 'vrroomruntime_builtin/live/avatarheadwear-lazy';
import * as WARDROBE from 'vrroomruntime_builtin/live/avatarwardrobe-lazy';
import * as MOTION from 'vrroomruntime_builtin/live/avatarmotion-lazy';
import {entryOf, needsTarget} from 'vrroomruntime_builtin/actions';
import * as HANDS from 'vrroomruntime_builtin/live/avatarhands-lazy';
import * as ACC from 'vrroomruntime_builtin/live/avataraccessory-lazy';
import * as HOLDING from 'vrroomruntime_builtin/live/avatarholding-lazy';
import {joinParts} from 'vrroomruntime_builtin/live/avatarjoin-lazy';
import {torsoRadiusAt, limbThickness, TORSO_DEPTH, WAIST, restPole, lastGeometry} from 'vrroomruntime_builtin/live/avatarbody-lazy';

/** Schema name of the appearance document. */
export const SCHEMA = 'vrroom-avatar/1';

/** Body and accent colours: name → hex. */
export const COLOURS = Object.freeze({
    red: '#d32f2f',
    orange: '#f57c00',
    yellow: '#fbc02d',
    green: '#388e3c',
    teal: '#00897b',
    cyan: '#00acc1',
    blue: '#1e88e5',
    indigo: '#3949ab',
    purple: '#8e24aa',
    pink: '#d81b60',
    brown: '#6d4c41',
    grey: '#757575',
    black: '#1b1b1d',
    white: '#f4f4f2',
});

/** Hair colours (also beards): name → hex. */
export const HAIR_COLOURS = Object.freeze({
    black: '#1c1c1c',
    brown: '#5d3a1a',
    blonde: '#e0c068',
    auburn: '#8d3b1f',
    grey: '#9e9e9e',
    white: '#eeeeee',
    red: '#b8452a',
    pink: '#e78fb3',
    blue: '#3f6fd8',
    purple: '#7b4bb5',
});

/**
 * Skin tones of the head and hands, light to deep: name → hex. The choice "match" (the default) is
 * not here: it uses the body colour, as the first version did.
 */
export const SKIN_TONES = Object.freeze({
    porcelain: '#f9e4d8',
    fair: '#f1cfb6',
    light: '#e3b48f',
    medium: '#c99266',
    tan: '#b07646',
    brown: '#8a5636',
    dark: '#683f25',
    deep: '#472a19',
});

/**
 * A skin of the person's own colour, "#rrggbb" in lower case (local_vravatar's "Custom colour"; 2026-12-22: any colour,
 * purple too).
 */
export const CUSTOM_SKIN = /^#[0-9a-f]{6}$/;

/**
 * The colours of an appearance that may be any colour ("#rrggbb", as a custom skin; 2026-12-22: nothing speaks for a
 * limit). The metal of the jewellery is not one: it is a finish.
 */
export const COLOUR_KEYS = Object.freeze(['skin', 'color', 'accent', 'haircolor', 'beardcolor', 'browcolor', 'eyecolor', 'lips',
    'handcolor', 'eyewearcolor', 'fabric']);

/**
 * A colour by its name in a palette, or a colour of the person's own as it is.
 *
 * @param {Object} palette name → '#rrggbb'.
 * @param {*} value A name of the palette, or '#rrggbb'.
 * @returns {string} '#rrggbb', or '' for anything else.
 */
export const colourHex = (palette, value) => {
    if (typeof value !== 'string') {
        return '';
    }
    if (Object.prototype.hasOwnProperty.call(palette, value)) {
        return palette[value];
    }
    return CUSTOM_SKIN.test(value) ? value : '';
};

/**
 * The colour of a skin: a skin tone's, or a custom colour; '' for "match" (the body colour) or anything else.
 *
 * @param {*} skin The appearance's skin.
 * @returns {string} '#rrggbb' or ''
 */
export const skinHex = (skin) => colourHex(SKIN_TONES, skin);

/** Hand styles of the appearance ("hands"; live/avatarhands-lazy). */
export const HAND_STYLES = HANDS.HAND_STYLES;

/** The allowed values of each choice of the first versions (the modules add to them, CHOICES). */
const BASE_CHOICES = Object.freeze({
    body: Object.freeze(['capsule', 'slim', 'broad']),
    head: Object.freeze(['round', 'square', 'oval', 'heart']),
    color: Object.freeze(Object.keys(COLOURS)),
    accent: Object.freeze(Object.keys(COLOURS)),
    hair: Object.freeze(['none', 'short', 'long', 'bun', 'curly', 'afro', 'ponytail', 'braids', 'buzz', 'bob', 'mohawk',
        'sidepart', 'pigtails', 'topknot']),
    haircolor: Object.freeze(Object.keys(HAIR_COLOURS)),
    hat: Object.freeze(['none', 'cap', 'beanie', 'sunhat', 'pirate']),
    skin: Object.freeze(['match', ...Object.keys(SKIN_TONES)]),
    eyes: Object.freeze(['dots', 'round', 'almond', 'sleepy']),
    brows: Object.freeze(['none', 'thin', 'thick', 'arched']),
    nose: Object.freeze(['none', 'small', 'round', 'pointed']),
    beard: Object.freeze(['none', 'stubble', 'moustache', 'goatee', 'full']),
    hands: HAND_STYLES,
    // "skin" follows the skin tone (the body colour for "match"), as the first version did.
    handcolor: Object.freeze(['skin', ...Object.keys(COLOURS)]),
    // The fixed values; a costume id (COSTUME_ID) is allowed as well (cleanAppearance()).
    outfit: Object.freeze(['none']),
    // The face on a screen of coloured glass, or drawn on the skin (the default).
    face: Object.freeze(['plate', 'drawn']),
});

/** Appearance keys of the face, hair and headwear modules: key → {values, default}. */
const MODULE_KEYS = Object.freeze(Object.assign({}, FACE.APPEARANCE, HAIR.APPEARANCE, WEAR.APPEARANCE,
    ACC.APPEARANCE, HOLDING.APPEARANCE));

/**
 * The allowed values of each choice of the appearance document: the first versions' values, the
 * modules' values of the same keys (which keep every old value), the new head shapes, and the
 * modules' new keys.
 */
export const CHOICES = Object.freeze((() => {
    const all = Object.assign({}, BASE_CHOICES);
    Object.keys(MODULE_KEYS).forEach((key) => {
        // The module's order; an old value it leaves out stays allowed, at the end.
        const values = MODULE_KEYS[key].values || [];
        const old = all[key] || [];
        all[key] = Object.freeze([...values, ...old.filter((v) => values.indexOf(v) < 0)]);
    });
    all.head = Object.freeze([...BASE_CHOICES.head, ...HEAD.HEAD_SHAPES.filter((v) => BASE_CHOICES.head.indexOf(v) < 0)]);
    return all;
})());

/**
 * The keys whose values may be worn together (a design's "layers", 2026-12-22): key → {slots (first the most
 * important), values: value → slots}, from the hair module (beard) and the face module (cheeks, marks, lines, makeup).
 * When layers.<key> is a list it is what is drawn, and <key> holds the value standing for it (layerRepresentative()).
 */
export const LAYERS = Object.freeze(Object.assign({beard: HAIR.BEARD_LAYERS}, FACE.LAYERS));

/**
 * The list of a key that a look wears together (its layers' list), or null when it has none for the key (the single
 * value is what is drawn, as before layers).
 *
 * @param {Object|null} look Appearance (clean).
 * @param {string} key A LAYERS key.
 * @returns {string[]|null}
 */
export const layersOf = (look, key) => (look && isObject(look.layers) && Array.isArray(look.layers[key]) ?
    look.layers[key] : null);

/**
 * A clean list of values worn together: only the key's values (never 'none'), once each, and where two share a slot the
 * newer (later) one replaces the older; the order kept.
 *
 * @param {string} key A LAYERS key.
 * @param {*} list The list.
 * @returns {string[]|null} null when it is not a list.
 */
export const cleanLayer = (key, list) => {
    if (!Array.isArray(list) || !LAYERS[key]) {
        return null;
    }
    const values = LAYERS[key].values;
    const allowed = CHOICES[key] || [];
    const kept = [];
    list.forEach((value) => {
        if (typeof value !== 'string' || value === 'none' || allowed.indexOf(value) < 0 ||
                !Object.prototype.hasOwnProperty.call(values, value) || kept.indexOf(value) >= 0) {
            return;
        }
        const slots = values[value];
        for (let i = kept.length - 1; i >= 0; i--) {
            if (values[kept[i]].some((slot) => slots.indexOf(slot) >= 0)) {
                kept.splice(i, 1);
            }
        }
        kept.push(value);
    });
    return kept;
};

/**
 * The value standing for a list worn together in its single key (for readers older than layers): the one covering most
 * slots, ties to the one whose first slot comes earlier in the key's order; 'none' for an empty list.
 *
 * @param {string} key A LAYERS key.
 * @param {string[]} list A clean list (cleanLayer()).
 * @returns {string}
 */
export const layerRepresentative = (key, list) => {
    const set = LAYERS[key];
    let best = 'none';
    let bestcount = 0;
    let bestrank = Infinity;
    (list || []).forEach((value) => {
        const slots = set && set.values[value];
        if (!slots) {
            return;
        }
        const rank = Math.min(...slots.map((slot) => set.slots.indexOf(slot)));
        if (slots.length > bestcount || (slots.length === bestcount && rank < bestrank)) {
            best = value;
            bestcount = slots.length;
            bestrank = rank;
        }
    });
    return best;
};

/**
 * A character's whole look from a costume and a seed: the body, skin, hair and face picked from the
 * seed (so a room's characters differ, and no costume implies a gender: any body, any face).
 *
 * @param {string} costume Costume id.
 * @param {number} seed 0..1.
 * @returns {Object} Appearance document.
 */
export const npcLook = (costume, seed) => {
    const pick = (list, k) => list[Math.floor(((seed * 9973 * (k + 1)) % 1) * list.length) % list.length];
    return {schema: SCHEMA, outfit: costume, face: 'drawn', hands: 'cartoon', handcolor: 'skin',
        body: pick(['capsule', 'slim', 'broad'], 1), skin: pick(Object.keys(SKIN_TONES), 2),
        hair: pick(['short', 'long', 'bun', 'curly', 'afro', 'ponytail', 'braids', 'buzz', 'bob', 'sidepart'], 3),
        haircolor: pick(['black', 'brown', 'blonde', 'auburn', 'grey'], 4), eyes: pick(['round', 'almond', 'dots'], 5),
        brows: pick(['thin', 'thick', 'arched'], 6), nose: pick(['small', 'round', 'none'], 7),
        color: pick(['blue', 'teal', 'green', 'indigo', 'red', 'orange'], 8), accent: 'white',
        hat: WARDROBE.COSTUME_HATS[costume] || 'none'};
};

/** The sides of the body by name, in the order of the hands and arms (0 left, 1 right). */
const SIDES = Object.freeze(['left', 'right']);

/** How far behind the shoulders a hand on the back is (m, armPoints().back). */
const BACK_DEPTH = 0.1;

/** The actions whose hands hold another person (the hands on their arm or back, read every frame). */
const HOLDING_ACTIONS = Object.freeze(['armhold', 'shove']);

/**
 * The accessories a look has chosen that are not drawn, and what covers each: 'costume', 'clothes' (the plain ones),
 * 'hat', 'hair' or 'hands' (the designer says so beside the choice). A model costume brings its own body and covers all.
 *
 * @param {Object} look Appearance.
 * @returns {Object} {key: what}
 */
export const coveredItems = (look) => {
    const clean = cleanAppearance(look) || {};
    const model = clean.outfit && clean.outfit !== 'none' && WARDROBE.COSTUMES.indexOf(clean.outfit) < 0;
    const covered = ACC.coveredItems(clean, hairCoversEars);
    Object.keys(ACC.APPEARANCE).forEach((key) => {
        if (model && clean[key] !== 'none' && key !== 'metal' && key !== 'fabric') {
            covered[key] = 'costume';
        }
    });
    return covered;
};

/** The hat a costume brings when nothing else is on the head (avatarwardrobe), for the designer. */
export const COSTUME_HATS = WARDROBE.COSTUME_HATS;

/**
 * Retired costume models → the costume that replaces them: the pirates (2026-11-27), and the one-piece
 * models whose arms could not move (2026-11-28) the costume made in code nearest to each, or the plain
 * clothes ('none'). blocky-* become the plain clothes too (cleanAppearance()). The same list as
 * local_vravatar's design::RETIRED_OUTFITS, so the designer, rooms and characters read old looks alike.
 */
export const RETIRED_OUTFITS = Object.freeze({
    'pirate-captain': 'captain', 'pirate-woman': 'deckhand',
    'business-dude': 'suit', 'suit-tie': 'suit',
    'mini-male-a': 'summer', 'mini-male-b': 'summer', 'mini-male-c': 'police', 'mini-male-d': 'suit',
    'mini-male-e': 'tracksuit', 'mini-male-f': 'explorer',
    'mini-female-a': 'summer', 'mini-female-b': 'summer', 'mini-female-c': 'skirt', 'mini-female-d': 'office',
    'mini-female-e': 'office', 'mini-female-f': 'explorer',
    'sunflower': 'none', 'cactus': 'none', 'alien-green': 'astronaut', 'alien-pink': 'astronaut',
    'lalobot': 'none', 'robot-screen': 'none',
});

/** A costume id: lower-case letters and digits in words joined by hyphens, at most 40 characters. */
export const COSTUME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Longest costume id. */
const COSTUME_ID_MAX = 40;

/** Hats that are models (the value of "hat" → the asset that holds the model). */
export const MODEL_HATS = Object.freeze(['pirate']);

/** Names of the assets a caller may give (model URLs). */
export const ASSET_NAMES = Object.freeze(['outfit', 'hat']);

/** Schema name of the costume extras in a model. */
export const COSTUME_SCHEMA = 'vrroom-costume/1';

/** The on/off choices of the appearance document. */
export const FLAGS = Object.freeze(['glasses', 'picture', 'ears']);

/** The default appearance of the first versions' keys. */
const BASE_DEFAULT = Object.freeze({
    schema: SCHEMA,
    body: 'capsule',
    head: 'round',
    color: 'blue',
    accent: 'grey',
    hair: 'none',
    haircolor: 'brown',
    glasses: false,
    hat: 'none',
    picture: true,
    skin: 'match',
    eyes: 'dots',
    brows: 'none',
    nose: 'none',
    ears: false,
    beard: 'none',
    outfit: 'none',
    hands: HANDS.HAND_DEFAULT,
    handcolor: 'skin',
    face: 'drawn',
});

/** The default appearance: the look of the first version (new keys default to it too). */
export const DEFAULT_APPEARANCE = Object.freeze((() => {
    const all = Object.assign({}, BASE_DEFAULT);
    Object.keys(MODULE_KEYS).forEach((key) => {
        if (!Object.prototype.hasOwnProperty.call(all, key)) {
            all[key] = MODULE_KEYS[key].default;
        }
    });
    return all;
})());

/** Hair styles that cover the ears (no ears are drawn under them). */
const HAIR_OVER_EARS = Object.freeze(['long', 'bob', 'afro', 'curly']);

/**
 * Whether a hair style covers the ears, so that no ears are drawn.
 *
 * @param {string} style Hair style.
 * @returns {boolean}
 */
export const hairCoversEars = (style) => HAIR_OVER_EARS.indexOf(style) >= 0 || HAIR.COVERS_EARS.indexOf(style) >= 0;

/**
 * How a hat covers the hair: 'none', 'crown' (a hat on top), 'full' (no hair shows) or 'band'.
 *
 * @param {string} hat Hat style.
 * @returns {string}
 */
export const hatCover = (hat) => (!hat || hat === 'none' ? 'none' : WEAR.COVER[hat] || 'crown');

/** Longest appearance document accepted (characters of JSON). */
export const APPEARANCE_MAX = 2048;

/** Duration of the webcam cross-fade (ms). */
export const FADE_MS = 300;

/** Height of the head centre of a new avatar, before setPose() (m). */
export const STANDING_HEAD_HEIGHT = 1.6;

/** Head radius (m). */
const HEAD_RADIUS = 0.12;

/** Half size of the rounded-square head (m). */
const HEAD_HALF = 0.11;

/**
 * How much the head grows while the webcam shows (1 = twice its size), so the face on the screen can
 * be seen across the room. It grows with the video's fade, upwards from the neck.
 */
export const VIDEO_HEAD_GROWTH = 1;

/**
 * Head scale and how far the head is lifted (m) at a webcam fade value.
 *
 * @param {number} value Video fade, 0 (no video) to 1 (video fully shown).
 * @returns {{scale: number, lift: number}}
 */
export const videoHeadScale = (value) => {
    const grow = Math.min(1, Math.max(0, Number(value) || 0)) * VIDEO_HEAD_GROWTH;
    return {scale: 1 + grow, lift: grow * HEAD_RADIUS};
};

/** Body shapes: capsule radius and length of its straight part (m). */
const BODIES = {
    capsule: {radius: 0.18, length: 0.34},
    slim: {radius: 0.145, length: 0.42},
    broad: {radius: 0.225, length: 0.26},
};

/**
 * @var {Object} A bend by a gesture's frame (gestureFrame()'s lean and drop): the most it leans (radians) and lowers the
 *     hips (m), and how far the hips go back as the trunk goes forwards (a share of how far the trunk's top does), so
 *     that the weight stays over the feet; seated, how much further than SIT_LEAN it leans the spine (radians).
 */
const BEND = Object.freeze({lean: 0.9, drop: 0.32, back: 0.3, seated: 0.2});

/** How fast a seat is taken and left (s for the whole blend). */
const SIT_BLEND = 0.3;

/** How long (ms) a person's real head must have kept still before their avatar starts to look around by itself. */
const HEAD_STILL_MS = 1500;

/** A turn of the real head bigger than this (radians, 2°) counts as the person looking somewhere. */
const HEAD_STILL_TURN = 2 * Math.PI / 180;

/** A voice this loud (0..1) counts as talking for idle life, and for this long after (ms): no fidgets meanwhile. */
const SPEAKING = 0.12;
const SPOKE_MS = 2000;

/** How long a fidget takes to let go when something real begins (ms). */
const FIDGET_LETGO_MS = 300;

/** Two turns of a hand this close to half a turn apart (|dot| of their quaternions) go by the level hand between. */
const HALF_TURN = 0.25;

/** How far a fidgeting hand's way bows forwards and out at its middle (m), round the shoulder. */
const ARC_FORWARD = 0.2;
const ARC_OUT = 0.12;

/** A move of the head this far (m) from one placement to the next is a jump: the floor estimate starts again there. */
const HEAD_JUMP = 0.5;

/** The least an estimated floor is below the head (m): deeper than any crouch. */
const HEAD_OVER_FLOOR = 0.7;

/** A seat's usual height over its floor, and the nearest and furthest a seated person's floor can be below the seat (m). */
const SEAT_HEIGHT = 0.45;
const SEAT_CLEAR = 0.15;
const SEAT_DEEP = 1.3;

/** How far the eyes turn in the head at most (radians): sideways, up and down; the head turns for the rest. */
const EYE_REACH = Object.freeze({yaw: 0.45, pitch: 0.3});

/**
 * The eyes are drawn in steps of this much of their reach (about a pixel of the iris), at most every EYE_FRAME_MS (a face
 * redraw each).
 */
const EYE_STEP = 1 / 4;
const EYE_FRAME_MS = 50;

/** How fast the eyes go to a glance (ms), ahead of the head's turn there. */
const EYE_LEAD_MS = 120;

/** How deep idle breathing is (bodyIdle() depth): standing, and seated (where the chest is what moves). */
const BREATH_DEPTH = Object.freeze({standing: 1.25, seated: 2.6});

/** How much further than standing the head may be from the body's centre (m): the neck's give. */
const NECK_SLACK = 0.015;

/** How much more a fidget's lean may turn the trunk away from the head (radians, the neck's angle to it; idleLean()). */
const IDLE_LEAN_GIVE = 0.06;

/** Seated with no headset, how much shorter than standing the neck may be (m): never less, in every way of sitting. */
const NECK_GIVE = 0.012;

/**
 * A table in front of a seat that a seated hand can rest on (sit()): its near edge at most this far in front of the seat's
 * point (m), its top this much above the seat at least and at most (m).
 */
const TABLE_REACH = Object.freeze({near: 0.6, low: 0.1, high: 0.5});

/**
 * A seated hand's wrist lies at most this share of the arm's reach from its shoulder (lapPlace()), on the lap and on a
 * table, so the elbow stays bent (a straight arm's elbow stops dead as the shoulder breathes): a breath is about 1 cm.
 * The hand's middle is about LAP_REACH.wrist (m) further on than its wrist.
 */
const LAP_REACH = Object.freeze({lap: 0.9, table: 0.96, wrist: 0.05});

/**
 * The most a seated chest turns after the head (radians), the share of the head's turn it takes, and how slowly (s);
 * watching themselves (See yourself) further (self: most, share).
 */
const CHEST_TURN = Object.freeze({most: 0.32, share: 0.35, ease: 0.4, self: Object.freeze({most: 0.45, share: 0.55})});

/** The most the seated spine leans towards the head, forwards or back (radians). */
const SIT_LEAN = 0.35;

/** How fast the estimated floor follows a moving head (s). */
const GROUND_FOLLOW = 0.25;

/**
 * Flying (setFlying()): how long the pose takes to blend in and out (s), the most the body leans into the flight
 * forwards (40 degrees; 25 until 2026-12-15, when flight at full speed read as standing in the air) and back, how far it
 * leans per m/s of forward flight, how far it banks into a sideways flight (per m/s, and at most), and the time constant
 * that smooths both (s).
 */
export const FLY = Object.freeze({blend: 0.3, leanmax: 40 * Math.PI / 180, leanback: 8 * Math.PI / 180, leanper: 0.11,
    bankper: 0.05, bankmax: 12 * Math.PI / 180, smooth: 0.25});

/**
 * The lean and bank of a flier's body from the head's velocity: forwards along the body's facing leans the top
 * forwards, backwards a little back, sideways banks into the turn.
 *
 * @param {number} vx Head velocity x (m/s, room).
 * @param {number} vz Head velocity z (m/s, room).
 * @param {number} yaw Body yaw (radians, as Object3D.rotation.y; the body looks along -Z).
 * @returns {Object} {lean (radians, positive: the top forwards), bank (radians, as rotation.z)}
 */
export const flightLean = (vx, vz, yaw) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const x = (Number(vx) || 0) * c - (Number(vz) || 0) * s;
    const z = (Number(vx) || 0) * s + (Number(vz) || 0) * c;
    const lean = Math.max(-FLY.leanback, Math.min(FLY.leanmax, -z * FLY.leanper));
    const bank = Math.max(-FLY.bankmax, Math.min(FLY.bankmax, -x * FLY.bankper));
    return {lean: lean, bank: bank};
};

/**
 * Facing the way of travel (MAVR, 2026-12-15: "once running or flying faster than a walk, the body turns to the
 * direction of travel and the head turns toward the look (within the neck's range)", so a runner runs and does not
 * crab): from speed from (m/s, a brisk walk: the walk is 1.4) the body and legs turn towards the way the head moves,
 * fully at full, at most most (radians) from the look (the head keeps the look); going more than back (radians) away
 * from the look (backing off) it keeps the look's way; ease: time constant of the turn (s).
 */
export const TRAVEL = Object.freeze({from: 2, full: 3, most: 70 * Math.PI / 180, back: 110 * Math.PI / 180, ease: 0.2});

/**
 * Facing the way walked in the follow view (2026-12-15: the body walks the way it goes, and turns to where the camera
 * points only once it stands; setFaceTravel()): at any speed over start (m/s) the body turns to the way of travel,
 * strafing, on a
 * diagonal or backwards (it turns round and walks towards the camera), at most rate (radians/s: 90° in about 0.2 s)
 * easing in over ease (s); under stop it is standing, and after settle (s: a quick stop and start does not wobble) it
 * turns back to the look the same way. The head leads towards the look by at most lead (radians); the speed is the
 * head's own, smoothed over smooth (s: the gait's is too slow to tell a stop).
 */
export const FOLLOW_FACE = Object.freeze({start: 0.3, stop: 0.15, rate: 8, ease: 0.04, settle: 0.15, lead: 0.5,
    smooth: 0.05});

/**
 * How far the body turns from the look towards the way of travel (TRAVEL).
 *
 * @param {number} vx Head velocity x (m/s, room).
 * @param {number} vz Head velocity z (m/s, room).
 * @param {number} yaw The look's yaw (radians, as Object3D.rotation.y; looking along -Z).
 * @returns {number} The body's turn from the look (radians, as rotation.y).
 */
export const travelTurn = (vx, vz, yaw) => {
    const speed = Math.hypot(Number(vx) || 0, Number(vz) || 0);
    if (!(speed > TRAVEL.from)) {
        return 0;
    }
    let turn = Math.atan2(-vx, -vz) - yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(turn) > TRAVEL.back) {
        return 0;
    }
    const t = Math.min(1, (speed - TRAVEL.from) / (TRAVEL.full - TRAVEL.from));
    return Math.max(-TRAVEL.most, Math.min(TRAVEL.most, turn)) * t * t * (3 - 2 * t);
};

/**
 * Gap between the bottom of the head as drawn (HEAD_RADIUS times DESIGNED_HEAD) and the top of the body (m): the neck
 * that shows. It was 5 cm under HEAD_RADIUS, so the drawn head took 1.2 of it and 3.8 cm showed: a stub (MAVR, necks
 * round 2: at least 5 cm standing, 3.5 seated). The body hangs lower; the head, and so the eyes, stay where they are.
 * At 5.8 cm a body sat down mid-move folded its legs on the first seated frame (the seated legs test).
 */
const NECK = 0.056;

/** Hand radius (m). */
const HAND_RADIUS = 0.045;

/** Height of the name label above the head centre (m). */
const LABEL_HEIGHT = 0.3;

/** Size of the label in the room (m) up to LABEL_NEAR away. */
const LABEL_WIDTH = 0.6;

/** Height of the label in the room (m) at its own size. */
const LABEL_TALL = LABEL_WIDTH * 64 / 256;

/** Distance (m) up to which the label keeps its size in the room; further away it keeps its size on screen. */
const LABEL_NEAR = 3;

/** Most the label grows with distance: a name 8 m away reads as one 3 m away. */
const LABEL_GROW_MAX = 2.8;

/** Label canvas size (drawing units) and its pixels per unit (sharp when the label grows). */
const CANVAS_WIDTH = 256;
const CANVAS_HEIGHT = 64;
const CANVAS_PIXELS = 2;

/** The label canvas's height (drawing units) for a name on two lines. */
const CANVAS_TWO_LINES = 96;

/** Longest line of a name on the label (characters); a name longer than two such lines ends in an ellipsis. */
const LINE_MAX = 24;

/** The letters of a name (drawing units): the largest, the least, and the least on one line before it goes on two. */
const NAME_SIZE = Object.freeze({most: 30, least: 14, oneline: 20});

/** Room left between the top of a model hat or an outfit and the middle of the name label (m). */
const LABEL_CLEAR = 0.1;

/** Colours of a costume's lamps after the first (which is in the accent colour): green, amber. */
const LIGHT_COLOURS = Object.freeze(['#43e070', '#ffc233']);

/** Radius of a costume lamp's bead (m). */
export const LIGHT_RADIUS = 0.027;

/** Diameter of a costume lamp's halo (m). */
export const LIGHT_HALO = 0.11;

/** Side of the halo's soft round texture (pixels). */
const HALO_SIZE = 32;

/** Name tags are fully shown up to this distance (m)... */
const LABEL_FADE_NEAR = 4;

/** ...and fade out by this distance (m). */
const LABEL_FADE_FAR = 12;

/** Shortest and longest time between two blinks (ms). */
const BLINK_MIN = 3000;
const BLINK_MAX = 6000;

/** How long the eyes stay closed in a blink (ms). */
const BLINK_MS = 120;

/** Shortest time between two face redraws while the mouth moves (ms, about 15 frames a second). */
const MOUTH_FRAME_MS = 66;

/** Voice level below which the mouth stays closed, and the level span that opens it fully. */
const MOUTH_QUIET = 0.04;
const MOUTH_SPAN = 0.45;

/** Steps of mouth opening drawn (fewer redraws for tiny changes). */
const MOUTH_STEPS = 6;

/** Height of the speaking ring above the head centre (m). */
const RING_HEIGHT = 0.42;

/** Colours of the microphone dot on the label. */
const MIC_COLOURS = {off: '#9e9e9e', on: '#43a047', muted: '#e53935'};

/** Smallest horizontal look direction for which the body turns with the head. */
const MIN_YAW_LENGTH = 0.05;

/** Face screen: width, height and centre height in the head (m); low enough for a mouth near the chin (face layouts). */
const SCREEN_WIDTH = 0.15;
const SCREEN_HEIGHT = 0.136;
const SCREEN_Y = -0.028;

/** Face screen: distance of its centre from the head centre, round and square head (m). */
const SCREEN_ROUND = HEAD_RADIUS + 0.007;
const SCREEN_SQUARE = HEAD_HALF + 0.008;

/** A wave looks at its viewer up to this far round from the front, and no more at one this far round (radians). */
const WAVE_BEHIND = Object.freeze([1.75, 2.27]);

/** Face canvas size (px). */
const FACE_WIDTH = 192;
/**
 * The part of the face picture a device's screen shows (height shares from the bottom): from just
 * below the mouth to the top, so the face fills the screen and the brows are not cut (the picture
 * reaches further below the mouth since the face layouts of 2026-11-28).
 */
const DEVICE_FACE_BAND = Object.freeze([(-0.084 - (SCREEN_Y - SCREEN_HEIGHT / 2)) / SCREEN_HEIGHT,
    1]);
const FACE_HEIGHT = Math.round(FACE_WIDTH * SCREEN_HEIGHT / SCREEN_WIDTH);

/** Eyes (and glasses): distance from the middle and height in the head (m). */
const EYE_X = 0.04;
const EYE_Y = 0.014;

/**
 * How much bigger the drawn eyes, brows, nose and mouth are than first drawn, so a face reads across a room (the eyes
 * 1.6 and the mouth 1.4 until 2026-12-15: big eyes over a small mouth read as a sticker).
 */
const FEATURE = Object.freeze({eye: 1.5, mouth: 1.5, nose: 1.5});

/**
 * Draw something scaled about a point of the face canvas.
 *
 * @param {CanvasRenderingContext2D} ctx Face canvas context.
 * @param {number} x Point x.
 * @param {number} y Point y.
 * @param {number} scale Scale.
 * @param {Function} draw Draws in the scaled frame.
 */
const drawScaled = (ctx, x, y, scale, draw) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    draw();
    ctx.restore();
};

/*
 * The face screen ("plate") is a device: a plain rounded rectangle of coloured glass lit from within,
 * in a heavy grey bezel, standing in front of the face (not bent to it), with the face on it as
 * display graphics (LED pixels, dark on the lit glass). The glass is a mid, saturated cool colour (the
 * accent colour when it is green, teal, cyan, blue, indigo or purple; teal otherwise), so it is never
 * near white, near black, a skin tone or a warm hue that could read as a painted face. The first
 * screen face was so dark that it could be taken for skin instead of a screen (2026-11-29);
 * a pale screen could read as a white mask on a dark face.
 */

/**
 * The screens: accent colour → glass (top and bottom of its gradient), ink (the graphics: lines and
 * pupils), light (the eyes' whites, a light tint of the glass).
 */
const SCREENS = Object.freeze({
    teal: Object.freeze({glass: Object.freeze(['#4fd1c1', '#1e9e8f']), ink: '#062f2a', light: '#c2f2ec'}),
    cyan: Object.freeze({glass: Object.freeze(['#5fd3ea', '#1fa6c4']), ink: '#05303b', light: '#c8f1fa'}),
    blue: Object.freeze({glass: Object.freeze(['#6aa8f5', '#2f74d6']), ink: '#071d3d', light: '#d0e4fd'}),
    indigo: Object.freeze({glass: Object.freeze(['#8a95ec', '#5160c8']), ink: '#0e1238', light: '#dadff9'}),
    purple: Object.freeze({glass: Object.freeze(['#b989e6', '#8a4fc4']), ink: '#250b3a', light: '#ecdcf9'}),
    green: Object.freeze({glass: Object.freeze(['#6fd08a', '#2f9e55']), ink: '#07301a', light: '#cff3d9'}),
});

/**
 * The screen of an accent colour (teal for an accent with no screen of its own).
 *
 * @param {string} accent Accent colour name.
 * @returns {Object} A SCREENS entry.
 */
export const screenOf = (accent) => (Object.prototype.hasOwnProperty.call(SCREENS, accent) ? SCREENS[accent] : SCREENS.teal);

/** The plain look's visor band: pale glass. */
const VISOR_COLOUR = '#d6edf8';

/** The bezel round the glass: its face, and the line at its inner and outer edges. */
const SCREEN_BEZEL = Object.freeze(['#aeb8c2', '#56636f']);

/** Width of the bezel (face canvas px). */
const SCREEN_BEZEL_WIDTH = 12;

/** Corner radius of the screen (face canvas px). */
const SCREEN_CORNER = 26;

/** Size of one LED pixel of the screen's graphics (face canvas px). */
const SCREEN_PIXEL = 3;

/**
 * Colours of the designed face: on the face screen ("plate", see faceInks()) and drawn on the skin
 * ("drawn"). light: whites of the eyes; dark: pupils; ink: lines (brows, mouth, dots, lids); glass:
 * the screen under them (plate only).
 */
const FACE_INKS = Object.freeze({
    drawn: Object.freeze({light: '#ffffff', dark: '#2a211c', ink: '#2a211c'}),
});

/**
 * The inks of a face style for an accent colour.
 *
 * @param {boolean} drawn Drawn on the skin.
 * @param {string} accent Accent colour name.
 * @returns {Object} {light, dark, ink, glass}
 */
const faceInks = (drawn, accent) => {
    if (drawn) {
        return FACE_INKS.drawn;
    }
    const screen = screenOf(accent);
    return {light: screen.light, dark: screen.ink, ink: screen.ink, glass: mixHex(screen.glass[0], screen.glass[1], 0.5)};
};

/** Colour of the glasses frame. */
const GLASSES_COLOUR = '#202326';

/** How much shorter the lower half of the round, square, oval and heart heads is than the upper. */
const CHIN_SHORTER = 0.9;

/** Oval head: half width, half height and half depth (m). */
const OVAL = Object.freeze({x: 0.104, y: 0.136, z: 0.116});

/** Gap between an oval or heart head and its face screen (m). */
const SCREEN_GAP = 0.008;

/**
 * How far a drawn face lies over the skin as drawn (m): on it, following its form (screenGeometry()). 3 mm or more, as the
 * neck under a collar: the face is a plain depth-tested mesh, and 2.5 mm flickered (2026-12-15).
 */
const SKIN_LIFT = 0.0035;

/**
 * The skull's sphere under a drawn face (width and height segments): the face is measured against its facets, which
 * stand out of the curved skin between their corners where the form hollows (the cheeks, 1 mm; the square head's chin, 2).
 */
const SKULL_GRID = Object.freeze([40, 30]);

/** Height of the nose and of the moustache in the head (m). */
const NOSE_Y = -0.006;
const MOUSTACHE_Y = -0.016;

/** Height of the mouth in the head (m). */
const MOUTH_Y = -0.022;

/**
 * Sphere theta (0 is the crown) of the lower edge of the hair band above the ears: where hair
 * that leaves the ears free is cut round them.
 */
const EAR_CUT = Math.PI * 0.435;

/**
 * The rounded cut of the hair round an ear (sphere phi from the ear's centre): flat at EAR_CUT up to
 * EAR_ARCH_FLAT, then rounding down to the hair's full length at EAR_ARCH_OUT.
 */
const EAR_ARCH_FLAT = Math.PI * 0.065;
const EAR_ARCH_OUT = Math.PI * 0.125;

/**
 * Sphere phi of the ears' centres: the left one at 2 pi, the right one at 3 pi (as the sides piece
 * runs from 1.8 pi to 3.2 pi), each moved a little towards the back, where the ears sit.
 */
const EAR_PHIS = Object.freeze([Math.PI * 2.02, Math.PI * 2.98]);

/** Columns of the sides cut round the ears: a few round the back, many round each ear. */
const EAR_COLUMNS = Object.freeze((() => {
    const start = Math.PI * 1.8;
    const end = Math.PI * 3.2;
    const list = [];
    for (let i = 0; i <= 10; i++) {
        const phi = start + (end - start) * i / 10;
        if (EAR_PHIS.every((ear) => Math.abs(phi - ear) > EAR_ARCH_OUT + 0.02)) {
            list.push(phi);
        }
    }
    EAR_PHIS.forEach((ear) => {
        for (let i = 0; i <= 12; i++) {
            list.push(ear - EAR_ARCH_OUT + EAR_ARCH_OUT * 2 * i / 12);
        }
    });
    return list.sort((a, b) => a - b);
})());

/**
 * How much bigger a hat is drawn over a hair style that stands out further than the hat (1 = its
 * own size), so the hat sits on the hair and shows from every side.
 */
const HAT_FIT = Object.freeze({afro: 1.25, bob: 1.04, sidepart: 1.04});

/**
 * The taper of the buzz cut's sides and back (shellScale()): from just below the crown it sinks
 * smoothly into the head (below the skull's flat faces too), so its lower edge is soft.
 */
const BUZZ_TAPER = Object.freeze({from: Math.PI * 0.42, to: Math.PI * 0.6, floor: 0.98});

/** Warm colour the skin glows a little in, so light skin tones do not look grey in cool light. */
const SKIN_GLOW = '#ff9466';

/**
 * Whether a value is a plain object (not null, not an array).
 *
 * @param {*} value Anything.
 * @returns {boolean}
 */
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * The outfit of an appearance: "none" or a costume id; anything else is "none".
 *
 * @param {*} value Outfit value.
 * @returns {string}
 */
export const cleanCostumeId = (value) => (typeof value === 'string' && value.length <= COSTUME_ID_MAX &&
    COSTUME_ID.test(value) ? value : 'none');

/**
 * A clean appearance document, or null for "today's look".
 *
 * Accepts the object or its JSON text. Anything that is not a "vrroom-avatar/1" document gives null;
 * unknown keys are dropped and unknown values replaced by the defaults.
 *
 * @param {Object|string|null} input Appearance.
 * @returns {Object|null} A new object with every key of DEFAULT_APPEARANCE, or null.
 */
export const cleanAppearance = (input) => {
    let value = input;
    if (typeof value === 'string') {
        if (value === '' || value.length > APPEARANCE_MAX) {
            return null;
        }
        try {
            value = JSON.parse(value);
        } catch (error) {
            return null;
        }
    }
    if (!isObject(value) || value.schema !== SCHEMA) {
        return null;
    }
    const clean = {schema: SCHEMA};
    Object.keys(DEFAULT_APPEARANCE).forEach((key) => {
        if (key === 'schema') {
            return;
        }
        if (FLAGS.indexOf(key) >= 0) {
            // A real true or false is kept; anything else is the default, as on the server.
            clean[key] = typeof value[key] === 'boolean' ? value[key] : DEFAULT_APPEARANCE[key];
        } else if (key === 'outfit') {
            clean[key] = cleanCostumeId(value[key]);
        } else {
            const allowed = CHOICES[key];
            clean[key] = typeof value[key] === 'string' && allowed.indexOf(value[key]) >= 0 ? value[key] : DEFAULT_APPEARANCE[key];
            if (COLOUR_KEYS.indexOf(key) >= 0 && typeof value[key] === 'string' && CUSTOM_SKIN.test(value[key].toLowerCase())) {
                // A colour of the person's own.
                clean[key] = value[key].toLowerCase();
            }
        }
    });
    // Items retired for our own (2026-11-27): the third-party pirates and pirate hat become ours, the
    // blocky characters the plain clothes in the person's own colours.
    if (Object.prototype.hasOwnProperty.call(RETIRED_OUTFITS, clean.outfit)) {
        clean.outfit = RETIRED_OUTFITS[clean.outfit];
    } else if (/^blocky-[a-z]$/.test(clean.outfit)) {
        clean.outfit = 'none';
    }
    // Hand styles retired for better ones (2026-11-28): the round and the mitten hands become natural hands.
    if (typeof value.hands === 'string' && Object.prototype.hasOwnProperty.call(HANDS.HAND_FALLBACK, value.hands)) {
        clean.hands = HANDS.HAND_FALLBACK[value.hands];
    }
    if (clean.hat === 'pirate') {
        // The pirate hat model becomes the pirate tricorne (skull and crossbones, feather), else the plain one.
        clean.hat = CHOICES.hat.indexOf('piratehat') >= 0 ? 'piratehat' : 'tricorne';
    }
    // Glasses before there were eyewear styles: the first version's glasses.
    if (CHOICES.eyewear && (typeof value.eyewear !== 'string' || CHOICES.eyewear.indexOf(value.eyewear) < 0)) {
        clean.eyewear = clean.glasses && CHOICES.eyewear.indexOf('classic') >= 0 ? 'classic' : DEFAULT_APPEARANCE.eyewear;
    }
    // Parts worn together (2026-12-22): a list is what is drawn, the single key the value standing for it. A design
    // without layers gets none.
    if (isObject(value.layers)) {
        const layers = {};
        Object.keys(LAYERS).forEach((key) => {
            const list = cleanLayer(key, value.layers[key]);
            if (list) {
                layers[key] = list;
                clean[key] = layerRepresentative(key, list);
            }
        });
        if (Object.keys(layers).length) {
            clean.layers = layers;
        }
    }
    return clean;
};

/**
 * How far a costume stands out in front of the body at the chest and belly (m) where it is more than TORSO_FRONT.cloth:
 * measured on the three bodies, standing (pose audit 2026-12-15, tests/js/avatarposeaudit.test.mjs); per body where they
 * differ.
 */
const COSTUME_FRONT = Object.freeze({
    hanbok: 0.115, astronaut: 0.05, builder: 0.045, market: 0.045,
    wintercoat: 0.045, wizard: 0.045, dashiki: 0.03, captain: 0.03, police: 0.03, security: 0.03, guide: 0.03,
    skirt: 0.025, greekteacher: 0.04, greekstudent: 0.04, greekdress: 0.03,
    renaissancetunic: 0.04, scholargown: 0.045, apprentice: 0.04, oldgown: 0.045, ridingcoat: 0.065, housekeeper: 0.045,
    frockcoat: 0.025, eveningdress: {capsule: 0.107, slim: 0.122, broad: 0.105}, workdress: 0.055, labapron: 0.04,
    overcoat: 0.035, dress1940: 0.03,
    coat1940: {capsule: 0.085, slim: 0.1, broad: 0.04}, kappogi: 0.04,
});

/** The body's front at the chest and belly as a share of its radius; what any other costume or the clothes add (m). */
const TORSO_FRONT = Object.freeze({share: 0.845, cloth: 0.02});

/**
 * How far the front of someone's chest or belly reaches ahead of their head's middle line (m), with what they wear: for
 * a thing carried in front of them, kept clear of it (pose audit 2026-12-15: a log's near end went into a broad belly).
 *
 * @param {Object|string|null} appearance Their appearance (a document or its JSON text; null: the default).
 * @returns {number}
 */
export const torsoFront = (appearance) => {
    const look = cleanAppearance(appearance || {}) || {};
    const spec = BODIES[look.body] || BODIES.capsule;
    const outfit = typeof look.outfit === 'string' ? look.outfit : 'none';
    const extra = Object.prototype.hasOwnProperty.call(COSTUME_FRONT, outfit) ? COSTUME_FRONT[outfit] : TORSO_FRONT.cloth;
    return spec.radius * TORSO_FRONT.share + (typeof extra === 'number' ? extra : extra[BODIES[look.body] ? look.body :
        'capsule']);
};

/**
 * The appearance of a peer as the server sends it: JSON text, '' for none.
 *
 * @param {*} text JSON text of the appearance document.
 * @returns {Object|null} Clean appearance or null ('' or invalid).
 */
export const parseAppearance = (text) => (typeof text === 'string' ? cleanAppearance(text) : null);

/**
 * A person's appearance in the costume of the room role they hold (2026-12-22: whoever takes the role of the security
 * guard wears the guard's clothes): their own design with its outfit
 * replaced, so the face, hair, skin, body and the rest stay theirs; a hat the costume brings (COSTUME_HATS) only when
 * nothing is on their head. A person with no design of their own wears it on the default design (today's look has no
 * clothes to change). No costume (an empty or bad id): their own appearance, unchanged. Their saved design is never
 * touched: this is a new document.
 *
 * @param {Object|string|null} appearance Their appearance (a document or its JSON text; null or '': none).
 * @param {string} costume The role's costume id, or ''.
 * @returns {Object|null} The appearance to draw (null: today's look).
 */
export const dressedAppearance = (appearance, costume) => {
    const own = appearance === null || appearance === undefined || appearance === '' ? null : cleanAppearance(appearance);
    const id = cleanCostumeId(costume);
    if (id === 'none') {
        return own;
    }
    const dressed = Object.assign({}, own || DEFAULT_APPEARANCE, {outfit: id});
    if ((!dressed.hat || dressed.hat === 'none') && WARDROBE.COSTUME_HATS[id]) {
        dressed.hat = WARDROBE.COSTUME_HATS[id];
    }
    return cleanAppearance(dressed);
};

/**
 * A picture URL that may be loaded: http(s) only, else ''.
 *
 * @param {*} url URL.
 * @returns {string}
 */
export const cleanPictureUrl = (url) => {
    const text = typeof url === 'string' ? url.trim() : '';
    return /^https?:\/\//i.test(text) && text.length <= 2048 ? text : '';
};

/**
 * Texture repeat and offset that fill a screen with an image without stretching it (cover crop).
 *
 * @param {number} source Aspect ratio (width / height) of the image.
 * @param {number} target Aspect ratio (width / height) of the screen.
 * @returns {Object} {repeatx, repeaty, offsetx, offsety}
 */
export const coverCrop = (source, target) => {
    const s = Number(source);
    const t = Number(target);
    if (!(s > 0) || !(t > 0) || !Number.isFinite(s) || !Number.isFinite(t)) {
        return {repeatx: 1, repeaty: 1, offsetx: 0, offsety: 0};
    }
    if (s > t) {
        const r = t / s;
        return {repeatx: r, repeaty: 1, offsetx: (1 - r) / 2, offsety: 0};
    }
    const r = s / t;
    return {repeatx: 1, repeaty: r, offsetx: 0, offsety: (1 - r) / 2};
};

/**
 * The costume model URLs of an avatar: only the names of ASSET_NAMES, each a clean http(s) URL.
 *
 * Accepts the object or its JSON text (as the peer list sends it, '' for none); anything else gives {}.
 *
 * @param {Object|string|null} input {outfit: url, hat: url}
 * @returns {Object} A new object with the clean URLs only.
 */
export const parseAssets = (input) => {
    let value = input;
    if (typeof value === 'string') {
        if (value === '' || value.length > 8192) {
            return {};
        }
        try {
            value = JSON.parse(value);
        } catch (error) {
            return {};
        }
    }
    const clean = {};
    if (!isObject(value)) {
        return clean;
    }
    ASSET_NAMES.forEach((name) => {
        const url = cleanPictureUrl(value[name]);
        if (url) {
            clean[name] = url;
        }
    });
    return clean;
};

/**
 * A point [x, y, z] of finite numbers, or a fallback.
 *
 * @param {*} value Anything.
 * @param {number[]|null} fallback Fallback.
 * @returns {number[]|null}
 */
const point3 = (value, fallback) => (Array.isArray(value) && value.length === 3 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100) ? value.slice() : fallback);

/** Most lights a costume may carry. */
const LIGHTS_MAX = 16;

/** Most tinted material names a costume may carry. */
const TINT_MAX = 16;

/**
 * Clean costume extras ("vrroom-costume/1"), or null when they are not usable.
 *
 * Accepts {vrroom: {...}} (the scene extras as GLTFLoader puts them in userData) or the inner object.
 * A device without a usable screen, an accessory without a hat offset and an unknown kind give null.
 *
 * @param {*} input Scene userData or the extras object.
 * @returns {Object|null} {kind, neck, headscale, screen|null, tint: string[], ownhands, lights: number[][],
 *     hat: {offset}|null, credit, licence}
 */
// One check per field of the costume's extras, in the order of the schema.
// eslint-disable-next-line complexity
export const parseCostumeExtras = (input) => {
    const value = isObject(input) && isObject(input.vrroom) ? input.vrroom : input;
    if (!isObject(value) || value.schema !== COSTUME_SCHEMA) {
        return null;
    }
    const kind = value.kind;
    if (kind !== 'body' && kind !== 'device' && kind !== 'accessory') {
        return null;
    }
    const headscale = Number(value.headscale);
    const extras = {
        kind: kind,
        neck: point3(value.neck, [0, STANDING_HEAD_HEIGHT, 0]),
        headscale: Number.isFinite(headscale) && headscale > 0 ? Math.min(3, Math.max(0.5, headscale)) : 1,
        screen: null,
        tint: Array.isArray(value.tint) ? value.tint.filter((name) => typeof name === 'string' && name !== '')
            .slice(0, TINT_MAX) : [],
        ownhands: value.ownhands === true,
        lights: Array.isArray(value.lights) ? value.lights.map((p) => point3(p, null)).filter((p) => p)
            .slice(0, LIGHTS_MAX) : [],
        hat: null,
        credit: typeof value.credit === 'string' ? value.credit : '',
        licence: typeof value.licence === 'string' ? value.licence : '',
    };
    const screen = isObject(value.screen) ? value.screen : null;
    if (screen) {
        const centre = point3(screen.center, null);
        const size = Array.isArray(screen.size) && screen.size.length === 2 &&
            screen.size.every((n) => typeof n === 'number' && n > 0 && n < 10) ? screen.size.slice() : null;
        let normal = point3(screen.normal, [0, 0, -1]);
        const length = Math.hypot(normal[0], normal[1], normal[2]);
        normal = length > 1e-6 ? normal.map((n) => n / length) : [0, 0, -1];
        if (centre && size) {
            extras.screen = {center: centre, size: size, normal: normal};
        }
    }
    if (kind === 'device' && !extras.screen) {
        return null;
    }
    if (kind === 'accessory') {
        const offset = isObject(value.hat) ? point3(value.hat.offset, null) : null;
        if (!offset) {
            return null;
        }
        extras.hat = {offset: offset};
    }
    return extras;
};

/**
 * The costume extras of a loaded model: those of the scene, else the first node that has them.
 *
 * @param {Object|null} scene THREE.Object3D (gltf.scene).
 * @returns {Object|null} Clean extras (parseCostumeExtras()).
 */
export const findCostumeExtras = (scene) => {
    if (!scene) {
        return null;
    }
    let found = parseCostumeExtras(scene.userData);
    if (!found && typeof scene.traverse === 'function') {
        scene.traverse((child) => {
            if (!found && child !== scene) {
                found = parseCostumeExtras(child.userData);
            }
        });
    }
    return found;
};

/** Lowest point (m) of a device that stands on the floor (a robot with a screen head), not floating. */
const STANDING_BELOW = 0.3;

/**
 * How a costume is worn.
 *
 * @param {Object|null} extras Clean extras.
 * @param {number} lowest The model's lowest point (m, feet at 0).
 * @returns {string} 'body' (replaces the body), 'device' (replaces the head and the body and turns
 *     with the head), 'standing' (a device on legs: worn like a body, the face on its screen), 'hat'
 *     (an accessory hat) or '' (not wearable).
 */
export const costumeLayout = (extras, lowest) => {
    if (!extras) {
        return '';
    }
    if (extras.kind === 'body') {
        return 'body';
    }
    if (extras.kind === 'device') {
        return Number(lowest) < STANDING_BELOW ? 'standing' : 'device';
    }
    return extras.hat ? 'hat' : '';
};

/**
 * The materials of a costume that take the accent colour: those named in extras.tint.
 *
 * @param {Object[]} list Materials (each with a name), duplicates allowed.
 * @param {string[]} names Material names from the extras.
 * @returns {Object[]} The materials to tint, each once, in the order found.
 */
export const selectTintMaterials = (list, names) => {
    const wanted = Array.isArray(names) ? names : [];
    const out = [];
    (Array.isArray(list) ? list : []).forEach((material) => {
        if (material && typeof material.name === 'string' && wanted.indexOf(material.name) >= 0 &&
                out.indexOf(material) < 0) {
            out.push(material);
        }
    });
    return out;
};

/** Gap between a device's screen and the face drawn on it (m), so they do not flicker. */
const DEVICE_SCREEN_GAP = 0.003;

/**
 * Where the face goes on a device's screen, relative to the costume's neck point.
 *
 * @param {Object} screen {center, size, normal} (clean extras).
 * @param {number[]} neck Neck point [x, y, z].
 * @param {number} aspect Aspect ratio (width / height) of the picture shown on it.
 * @param {number[]} band The part of the picture to show: [bottom, top] height shares (default all of it).
 * @returns {Object} {position [x, y, z] (a little in front of the screen), normal, width, height, crop}
 *     where crop is the texture's repeat and offset that show all of that part, as big as it goes, in the middle: past
 *     the picture's edges (a repeat above 1) the clamped texture is clear. Cropped to cover a wide screen instead, the
 *     face lost its mouth (the laptop, 2026-12-22).
 */
export const fitScreen = (screen, neck, aspect, band = [0, 1]) => {
    const n = screen.normal;
    const share = Math.max(0.05, band[1] - band[0]);
    // How much wider the screen is than the part shown (below 1: narrower).
    const wider = screen.size[0] / screen.size[1] / (aspect / share);
    const repeatx = Math.max(1, wider);
    const repeaty = share * Math.max(1, 1 / wider);
    return {
        position: [0, 1, 2].map((i) => screen.center[i] - neck[i] + n[i] * DEVICE_SCREEN_GAP),
        normal: n.slice(),
        width: screen.size[0],
        height: screen.size[1],
        crop: {repeatx, offsetx: (1 - repeatx) / 2, repeaty, offsety: (band[0] + band[1] - repeaty) / 2},
    };
};

/** How much a device tilts with the head's pitch (1 = as much), and the most it tilts (radians). */
const DEVICE_PITCH_SHARE = 0.5;
const DEVICE_PITCH_MAX = 0.3;

/**
 * The tilt of a device for a look direction: a share of the head's pitch, clamped.
 *
 * @param {number[]} direction Look direction [x, y, z].
 * @returns {number} Radians about X, positive when looking up.
 */
export const devicePitch = (direction) => {
    const [x, y, z] = direction.map((n) => Number(n) || 0);
    const pitch = Math.atan2(y, Math.hypot(x, z));
    return Math.max(-DEVICE_PITCH_MAX, Math.min(DEVICE_PITCH_MAX, pitch * DEVICE_PITCH_SHARE));
};

/** Period (ms) of the costume lights' pulse. */
const LIGHT_PERIOD = 1800;

/**
 * Brightness (0..1) of a costume light at a time: a gentle pulse, steady (1) with reduced motion.
 *
 * @param {number} index Light number (lights pulse out of step).
 * @param {number} at Time (ms).
 * @param {boolean} still Reduced motion.
 * @returns {number}
 */
export const lightPulse = (index, at, still) => {
    if (still) {
        return 1;
    }
    return 0.65 + 0.35 * Math.sin((Number(at) || 0) / LIGHT_PERIOD * Math.PI * 2 + index * 1.3);
};

/**
 * Whether the person asks for reduced motion.
 *
 * @returns {boolean}
 */
const reducedMotion = () => {
    try {
        return typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (error) {
        return false;
    }
};

/** Loaded costumes by URL: {promise, value: {scene, extras, lowest, top}|null, failed}. */
const costumes = new Map();

/**
 * Load a costume model (once per URL; every avatar gets the same entry and clones its scene).
 *
 * @param {Object} THREE three.js namespace (its GLTFLoader is used unless a loader is given).
 * @param {string} url Model URL (http(s)).
 * @param {Object|null} loader Something with loadAsync(url) → Promise of {scene} (a GLTFLoader).
 * @returns {Object} The cache entry {promise, value, failed}; the promise never rejects (null on failure).
 */
export const loadCostume = (THREE, url, loader = null) => {
    const key = cleanPictureUrl(url);
    let entry = costumes.get(key);
    if (entry) {
        return entry;
    }
    entry = {promise: null, value: null, failed: false};
    costumes.set(key, entry);
    const source = loader || (key && THREE.GLTFLoader ? new THREE.GLTFLoader() : null);
    entry.promise = Promise.resolve()
        .then(() => {
            if (!source || typeof source.loadAsync !== 'function') {
                throw new Error('No glTF loader for ' + key);
            }
            return source.loadAsync(key);
        })
        .then((gltf) => {
            const scene = gltf && (gltf.scene || (Array.isArray(gltf.scenes) ? gltf.scenes[0] : null));
            const extras = findCostumeExtras(scene);
            if (!extras) {
                throw new Error('Not a vrroom-costume/1 model: ' + key);
            }
            scene.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(scene);
            entry.value = {scene: scene, extras: extras, lowest: box.min.y, top: box.max.y};
            return entry.value;
        })
        .catch((error) => {
            entry.failed = true;
            entry.error = error;
            return null;
        });
    return entry;
};

/** Forget every loaded costume (for tests). */
export const clearCostumes = () => costumes.clear();

/**
 * The size of a hair shell at a height: shells with a taper sink into the head towards their lower
 * edge, so the edge has no rim (a smooth step from scale to floor between two sphere thetas).
 *
 * @param {number} scale Shell size relative to the head.
 * @param {number} theta Sphere theta of the point (0 is the crown).
 * @param {Object|null} taper {from, to, floor} or null.
 * @returns {number}
 */
export const shellScale = (scale, theta, taper) => {
    if (!taper || !(taper.to > taper.from)) {
        return scale;
    }
    const t = Math.min(1, Math.max(0, (theta - taper.from) / (taper.to - taper.from)));
    const smooth = t * t * (3 - 2 * t);
    return scale + (taper.floor - scale) * smooth;
};

/**
 * Sphere theta (0 is the crown) of the lower edge of the hair at the sides cut round an ear: up at
 * EAR_CUT above the ear, rounding down to the full length (to) on either side of it.
 *
 * @param {number} offset Sphere phi from the ear's centre (radians, signed).
 * @param {number} to Theta of the lower edge away from the ears.
 * @returns {number}
 */
export const earCutBottom = (offset, to) => {
    const d = Math.abs(offset);
    if (to <= EAR_CUT || d >= EAR_ARCH_OUT) {
        return to;
    }
    if (d <= EAR_ARCH_FLAT) {
        return EAR_CUT;
    }
    const k = (d - EAR_ARCH_FLAT) / (EAR_ARCH_OUT - EAR_ARCH_FLAT);
    return EAR_CUT + (to - EAR_CUT) * (1 - Math.sqrt(1 - k * k));
};

/**
 * The value of a fade at a time.
 *
 * @param {Object} fade {from, to, start} (start in ms).
 * @param {number} now Time in ms.
 * @param {number} duration Fade duration in ms.
 * @returns {number} Between from and to.
 */
export const fadeValue = (fade, now, duration = FADE_MS) => {
    if (!fade || !(duration > 0)) {
        return fade ? fade.to : 0;
    }
    const t = Math.min(1, Math.max(0, (Number(now) - fade.start) / duration));
    return fade.from + (fade.to - fade.from) * t;
};

/**
 * Opacity of a name tag seen from a distance: 1 up to LABEL_FADE_NEAR, 0 from LABEL_FADE_FAR, linear between.
 *
 * @param {number} distance Metres from the viewer's eyes to the tag.
 * @returns {number} 0..1
 */
export const labelOpacity = (distance) => {
    const d = Number(distance);
    if (!Number.isFinite(d) || d <= LABEL_FADE_NEAR) {
        return 1;
    }
    return Math.max(0, 1 - (d - LABEL_FADE_NEAR) / (LABEL_FADE_FAR - LABEL_FADE_NEAR));
};

/**
 * Whether a media stream has a video track that is live and not muted.
 *
 * @param {Object|null} stream MediaStream.
 * @returns {boolean}
 */
export const hasLiveVideo = (stream) => {
    if (!stream || typeof stream.getVideoTracks !== 'function') {
        return false;
    }
    return stream.getVideoTracks().some((track) => track && track.readyState === 'live' && !track.muted &&
        track.enabled !== false);
};

/**
 * A stable hue (0..359) from a peer id.
 *
 * @param {string} peerid Peer id.
 * @returns {number}
 */
export const hueOf = (peerid) => {
    const text = String(peerid || '');
    // Polynomial string hash kept below 2^31 so it stays exact in floating point.
    let hash = 7;
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 31 + text.charCodeAt(i)) % 2147483647;
    }
    return hash % 360;
};

/**
 * A name as it stands on the label: on one line, or on two where one would be cut or its letters small. It breaks at the
 * space nearest the middle, and without one (Japanese) in the middle; a line of whole words too long for the smallest letters
 * ends in an ellipsis.
 *
 * @param {string} name Plain text name.
 * @param {Function} width The width of a text in letters of a size: (text, size) => drawing units.
 * @param {number} space The room for a line (drawing units).
 * @returns {Object} {lines: string[], size}
 */
export const nameLines = (name, width, space) => {
    const chars = Array.from(String(name || '').replace(/\s+/g, ' ').trim());
    const fits = (lines, size) => lines.every((line) => width(line, size) <= space);
    const fitting = (lines) => {
        let size = NAME_SIZE.most;
        while (size > NAME_SIZE.least && !fits(lines, size)) {
            size -= 2;
        }
        return {lines, size};
    };
    const one = fitting([chars.join('')]);
    if (chars.length < 2 || (chars.length <= LINE_MAX && one.size >= NAME_SIZE.oneline)) {
        return one;
    }
    const kept = chars.length > 2 * LINE_MAX ? chars.slice(0, 2 * LINE_MAX).concat('…') : chars;
    const middle = kept.length / 2;
    const breaks = kept.map((c, i) => i).filter((i) => kept[i] === ' ');
    const at = breaks.sort((i, j) => Math.abs(i + 0.5 - middle) - Math.abs(j + 0.5 - middle))[0];
    const first = at === undefined ? Math.ceil(middle) : at;
    const two = fitting([kept.slice(0, first).join('').trim(), kept.slice(first).join('').trim()]);
    // (A little over the room is still on the plate.)
    const most = space * 1.05;
    two.lines = two.lines.map((line) => {
        const letters = Array.from(line.replace(/…$/, ''));
        let text = line;
        while (letters.length > 1 && width(text, two.size) > most) {
            letters.pop();
            text = letters.join('').trim() + '…';
        }
        return text;
    });
    return two;
};

/**
 * Make an object invisible to raycasts and shadows.
 *
 * @param {Object} object THREE.Object3D
 */
const inert = (object) => {
    object.traverse((child) => {
        child.castShadow = false;
        child.receiveShadow = false;
        child.raycast = () => undefined;
    });
};

/**
 * Distance from the centre to the surface of a rounded cube (superellipsoid, power 4) along a
 * unit direction, for a half size of 1.
 *
 * @param {number} x Direction x.
 * @param {number} y Direction y.
 * @param {number} z Direction z.
 * @returns {number}
 */
const squareRadius = (x, y, z) => Math.pow(x ** 4 + y ** 4 + z ** 4, -0.25);

/**
 * How much wider than a sphere the heart head is at a height: wider at the brow, narrow at the chin.
 *
 * @param {number} y Height of a unit direction (-1 chin to 1 crown).
 * @returns {number} Width factor.
 */
const heartWidth = (y) => (y >= 0.15 ? 1.07 : 1.07 - 0.37 * Math.pow((0.15 - y) / 1.15, 1.4));

/**
 * The point of the head surface (or of a shell around it) in a direction from the head centre.
 *
 * @param {string} shape Head shape: round, square, oval or heart.
 * @param {number} x Direction x.
 * @param {number} y Direction y.
 * @param {number} z Direction z.
 * @param {number} scale Size relative to the head (1 = the head itself).
 * @param {boolean} form With the face's form (a drawn face); without, the first version's smooth head (a plate face).
 * @returns {number[]} [x, y, z] (m).
 */
const headPoint = (shape, x, y, z, scale = 1, form = false) => {
    // The face's form (chin, jaw, cheekbones, brow, sockets, temples) under a drawn face; hair, hats and glasses follow
    // it (createAvatar()'s headAt()). A plate face keeps the first version's head.
    const k = form ? HEAD.formFactor(...unitOf(x, y, z)) : 1;
    const point = shapedPoint(shape, x, y, z, scale);
    return [point[0] * k, point[1] * k, point[2] * k];
};

/**
 * A unit vector.
 *
 * @param {number} x X.
 * @param {number} y Y.
 * @param {number} z Z.
 * @returns {number[]}
 */
const unitOf = (x, y, z) => {
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
};

/**
 * The point of a head shape's surface before the face's form (headPoint()).
 *
 * @param {string} shape Head shape.
 * @param {number} x Direction x.
 * @param {number} y Direction y.
 * @param {number} z Direction z.
 * @param {number} scale Size relative to the head (1 = the head itself).
 * @returns {number[]} [x, y, z] (m).
 */
const shapedPoint = (shape, x, y, z, scale = 1) => {
    if (shape !== 'round' && shape !== 'square' && shape !== 'oval' && shape !== 'heart') {
        const point = HEAD.shapePoint(shape, x, y, z, scale);
        if (point) {
            return point;
        }
    }
    const length = Math.hypot(x, y, z) || 1;
    const ux = x / length;
    const uy = y / length;
    const uz = z / length;
    let r = HEAD_RADIUS * scale;
    // The lower head is a little shorter than the upper (CHIN_SHORTER), so the chin under the mouth
    // stays short (face layouts).
    const lower = uy < 0 ? CHIN_SHORTER : 1;
    if (shape === 'square') {
        r = HEAD_HALF * squareRadius(ux, uy, uz) * scale;
    } else if (shape === 'oval') {
        r = scale / Math.hypot(ux / OVAL.x, uy / OVAL.y, uz / OVAL.z);
    } else if (shape === 'heart') {
        const width = heartWidth(uy);
        return [ux * r * width, uy * r * lower, uz * r * (1 + (width - 1) * 0.4)];
    }
    return [ux * r, uy * r * lower, uz * r];
};

/**
 * How far the head reaches to the side, the top, the front and the back (m).
 *
 * @param {string} shape Head shape.
 * @returns {{side: number, top: number, front: number, back: number}}
 */
const headExtent = (shape) => ({
    side: headPoint(shape, 1, 0, 0)[0],
    top: headPoint(shape, 0, 1, 0)[1],
    front: -headPoint(shape, 0, 0, -1)[2],
    back: headPoint(shape, 0, 0, 1)[2],
});

/**
 * How the face screen sits on a head: flat (square head), or bent round an ellipse (circle for the
 * round head) with half width a and half depth c at the screen's height.
 *
 * @param {string} shape Head shape.
 * @returns {{flat: boolean, a: number, c: number}}
 */
const screenFrame = (shape) => {
    if (shape === 'square') {
        return {flat: true, a: SCREEN_SQUARE, c: SCREEN_SQUARE};
    }
    if (shape !== 'round') {
        const extent = headExtent(shape);
        return {flat: false, a: extent.side + SCREEN_GAP, c: extent.front + SCREEN_GAP};
    }
    return {flat: false, a: SCREEN_ROUND, c: SCREEN_ROUND};
};

/**
 * The heights of the eyes, nose, moustache and mouth (m) of a look's face layout on its head shape
 * (live/avatarface-lazy faceLayout()), as the kit's consts name them.
 *
 * @param {Object|null} style Clean appearance (null: the default).
 * @returns {{EYE_Y: number, NOSE_Y: number, MOUSTACHE_Y: number, MOUTH_Y: number}}
 */
export const faceHeights = (style) => {
    const layout = FACE.faceLayout(style, -headPoint((style && style.head) || 'round', 0, -1, 0)[1]);
    return {EYE_Y: layout.eyeY, NOSE_Y: layout.noseY, MOUSTACHE_Y: layout.moustacheY, MOUTH_Y: layout.mouthY};
};

/**
 * How far the face screen is bent back at a height, so it keeps its gap to a face that slopes back
 * towards the chin and the brow: the share (0.25 to 1) of screenFrame()'s size there (both a and c,
 * or only the depth of a flat screen).
 *
 * @param {string} shape Head shape.
 * @param {number} y Height in the head (m).
 * @returns {number}
 */
const screenBend = (shape, y) => {
    const front = (height) => {
        // The front of the head's middle line at a height: halve the elevation till it is there.
        let low = -Math.PI / 2;
        let high = Math.PI / 2;
        for (let i = 0; i < 24; i++) {
            const mid = (low + high) / 2;
            if (headPoint(shape, 0, Math.sin(mid), -Math.cos(mid))[1] < height) {
                low = mid;
            } else {
                high = mid;
            }
        }
        const point = headPoint(shape, 0, Math.sin(low), -Math.cos(low));
        return Math.abs(point[1] - height) < 0.002 ? -point[2] : 0;
    };
    const frame = screenFrame(shape);
    const middle = front(0);
    return Math.max(0.25, Math.min(1, (front(y) + frame.c - middle) / frame.c));
};

/**
 * The point of the front of an ellipse (in the XZ plane, front at -Z) at an arc length from its
 * front centre, so that a screen bent round it keeps its width.
 *
 * @param {number} a Half width (m).
 * @param {number} c Half depth (m).
 * @param {number} s Arc length, signed (m).
 * @returns {number[]} [x, z]
 */
const ellipseArc = (a, c, s) => {
    const steps = 96;
    const target = Math.abs(s);
    const sign = s < 0 ? -1 : 1;
    let length = 0;
    let px = 0;
    let pz = c;
    for (let i = 1; i <= steps; i++) {
        const t = Math.PI / 2 * i / steps;
        const nx = a * Math.sin(t);
        const nz = c * Math.cos(t);
        const d = Math.hypot(nx - px, nz - pz);
        if (length + d >= target) {
            const k = d > 0 ? (target - length) / d : 0;
            return [sign * (px + (nx - px) * k), -(pz + (nz - pz) * k)];
        }
        length += d;
        px = nx;
        pz = nz;
    }
    return [sign * px, -pz];
};

/**
 * The stubble shadow's gradient: [where (0 the middle, 1 the edge of the band's ellipse), opacity].
 * Clear over the inner half, where the mouth is; a soft band along the jaw; clear at the edge.
 */
export const STUBBLE_STOPS = Object.freeze([[0, 0], [0.5, 0], [0.74, 0.4], [0.9, 0.26], [1, 0]]);

/**
 * The ellipse of the stubble shadow on the face canvas, round the mouth.
 *
 * @param {number} mx Mouth x (px).
 * @param {number} my Mouth y (px).
 * @returns {{cx: number, cy: number, rx: number, ry: number}} Centre and radii (px).
 */
export const stubbleBand = (mx, my) => ({cx: mx, cy: my - 6, rx: 86, ry: 56});

/**
 * A CSS rgba() colour from a hex colour and an opacity.
 *
 * @param {string} hex Colour '#rrggbb'.
 * @param {number} alpha Opacity 0..1.
 * @returns {string}
 */
const rgba = (hex, alpha) => {
    const text = String(hex);
    const channel = (at) => parseInt(text.slice(at, at + 2), 16) || 0;
    return `rgba(${channel(1)}, ${channel(3)}, ${channel(5)}, ${alpha})`;
};

/** Line width of each eyebrow style on the face canvas (px). */
const BROW_WIDTHS = {thick: 7, thin: 3, arched: 4.5};

/**
 * Mix two hex colours.
 *
 * @param {string} from Colour '#rrggbb'.
 * @param {string} to Colour '#rrggbb'.
 * @param {number} t 0 (from) to 1 (to).
 * @returns {string} Colour '#rrggbb'.
 */
const mixHex = (from, to, t) => {
    let out = '#';
    // The red, green and blue pairs of hex digits.
    [1, 3, 5].forEach((at) => {
        const ca = parseInt(from.slice(at, at + 2), 16);
        const cb = parseInt(to.slice(at, at + 2), 16);
        out += Math.round(ca + (cb - ca) * t).toString(16).padStart(2, '0');
    });
    return out;
};

/**
 * Lightness of a hex colour, 0 (black) to 1 (white), roughly as the eye sees it.
 *
 * @param {string} hex Colour '#rrggbb'.
 * @returns {number}
 */
const lightness = (hex) => {
    const channel = (at) => parseInt(hex.slice(at, at + 2), 16);
    return (0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)) / 255;
};

/**
 * Evenly spread directions on a sphere (golden spiral).
 *
 * @param {number} count How many.
 * @returns {number[][]} [x, y, z] unit directions.
 */
const spiralDirections = (count) => {
    const list = [];
    for (let i = 0; i < count; i++) {
        const y = 1 - (2 * i + 1) / count;
        const r = Math.sqrt(1 - y * y);
        const angle = i * 2.399963;
        list.push([Math.cos(angle) * r, y, Math.sin(angle) * r]);
    }
    return list;
};

/**
 * Directions of the clumps of an afro over its base volume: the crown, and the sides and back,
 * never in front of the face.
 */
const AFRO_DIRECTIONS = Object.freeze(spiralDirections(40).filter(([, y, z]) => y > 0.6 || (z > -0.1 && y > -0.6)));

/**
 * Directions of the curls of curly hair: evenly spread (golden spiral), on the crown, the sides and
 * the back, never in front of the face.
 */
const CURL_DIRECTIONS = Object.freeze((() => {
    const list = [];
    const count = 34;
    for (let i = 0; i < count; i++) {
        const y = 1 - (2 * i + 1) / count;
        const r = Math.sqrt(1 - y * y);
        const angle = i * 2.399963;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        if (y > 0.68 || (z > -0.3 && y > -0.3)) {
            list.push([x, y, z]);
        }
    }
    return list;
})());

/**
 * Shape a unit sphere (or a part of one) to the head, or to a shell around it.
 *
 * Options: flare (the shell grows by up to this much towards the bottom, for hair that stands out
 * at the chin), tilt (the piece is turned by this angle round the Z axis before it is shaped,
 * which moves its edges and seams to one side) and taper (shellScale(): the shell sinks into the
 * head towards its lower edge).
 *
 * @param {Object} geometry THREE.SphereGeometry of radius 1.
 * @param {number} scale Size relative to the head (1 = the head itself).
 * @param {string} shape Head shape.
 * @param {Object} options {flare, tilt, taper, form (the face's form: headPoint())}
 * @returns {Object} The same geometry.
 */
const shapeToHead = (geometry, scale, shape, options = {}) => {
    const flare = options.flare || 0;
    const tilt = options.tilt || 0;
    const taper = options.taper || null;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
        let x = position.getX(i);
        let y = position.getY(i);
        const z = position.getZ(i);
        const length = Math.hypot(x, y, z) || 1;
        x /= length;
        y /= length;
        const size = taper ? shellScale(scale, Math.acos(Math.max(-1, Math.min(1, y))), taper) : scale;
        if (tilt) {
            const tx = x * cos - y * sin;
            y = x * sin + y * cos;
            x = tx;
        }
        const grow = flare ? flare * Math.max(0, 0.3 - y) / 1.3 : 0;
        const point = headPoint(shape, x, y, z / length, size + grow, !!options.form);
        position.setXYZ(i, point[0], point[1], point[2]);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
};

/**
 * Draw a rounded rectangle path.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number} x Left.
 * @param {number} y Top.
 * @param {number} w Width.
 * @param {number} h Height.
 * @param {number} r Corner radius.
 */
const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
};

/**
 * The marks over a person's head, just above the name tag (VRRoom's people features, 2026-12-05: one sees at once who
 * is muted): muted (a crossed-out speaker; on a grey disc when I muted them, which only I see, on a dark
 * red one when a teacher muted them for everyone; a microphone its owner switched off has none, the name tag's dot
 * shows that), in a one-to-one talk (two speech bubbles on a blue disc) and in a group talk (a ring in the group's
 * colour). Each is size m across, side by side gap m apart, lift m over the tag; further than near m away they grow
 * with the distance (up to most times), so they stay at least as tall on screen as the name tag. The speaking ring
 * goes ring m above them while any shows. They face the viewer and never take a click. px: the canvas of each.
 */
export const MARKS = Object.freeze({size: 0.12, gap: 0.14, lift: 0.015, near: 2, most: 5, ring: 0.03, px: 128,
    order: ['muted', 'talk', 'group'],
    discs: {mine: '#495057', everyone: '#842029', talk: '#0a58ca'}});

/**
 * A '#rrggbb' colour, or null.
 *
 * @param {*} value
 * @returns {string|null}
 */
export const markColour = (value) => (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase()
    : null);

/**
 * Draw a mark on its canvas (cleared first): MARKS.
 *
 * @param {CanvasRenderingContext2D} c The canvas's context, MARKS.px square.
 * @param {string} which 'muted', 'talk' or 'group'.
 * @param {string} value For muted the kind ('mine' or 'everyone'), for group the colour.
 */
const drawMark = (c, which, value) => {
    const n = MARKS.px;
    const u = n / 128;
    c.clearRect(0, 0, n, n);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (which === 'group') {
        c.beginPath();
        c.arc(64 * u, 64 * u, 44 * u, 0, Math.PI * 2);
        c.lineWidth = 26 * u;
        c.strokeStyle = 'rgba(33, 37, 41, 0.85)';
        c.stroke();
        c.lineWidth = 16 * u;
        c.strokeStyle = value;
        c.stroke();
        return;
    }
    c.beginPath();
    c.arc(64 * u, 64 * u, 60 * u, 0, Math.PI * 2);
    c.fillStyle = which === 'talk' ? MARKS.discs.talk : MARKS.discs[value] || MARKS.discs.mine;
    c.fill();
    c.lineWidth = 5 * u;
    c.strokeStyle = '#ffffff';
    c.stroke();
    c.fillStyle = '#ffffff';
    if (which === 'muted') {
        // A speaker: the box and its cone.
        c.beginPath();
        c.moveTo(30 * u, 50 * u);
        c.lineTo(46 * u, 50 * u);
        c.lineTo(68 * u, 32 * u);
        c.lineTo(68 * u, 96 * u);
        c.lineTo(46 * u, 78 * u);
        c.lineTo(30 * u, 78 * u);
        c.closePath();
        c.fill();
        // Crossed out.
        c.beginPath();
        c.moveTo(80 * u, 48 * u);
        c.lineTo(104 * u, 80 * u);
        c.moveTo(104 * u, 48 * u);
        c.lineTo(80 * u, 80 * u);
        c.lineWidth = 9 * u;
        c.strokeStyle = '#ffffff';
        c.stroke();
        return;
    }
    // Two speech bubbles, one each.
    const bubble = (x, y, w, h, tail) => {
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(x + tail * w * 0.3, y + h * 0.6);
        c.lineTo(x + tail * w * 0.9, y + h * 1.5);
        c.lineTo(x + tail * w * 0.75, y + h * 0.3);
        c.closePath();
        c.fill();
    };
    bubble(50 * u, 52 * u, 26 * u, 18 * u, -1);
    c.fillStyle = MARKS.discs.talk;
    c.beginPath();
    c.ellipse(80 * u, 76 * u, 30 * u, 22 * u, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    bubble(80 * u, 76 * u, 25 * u, 17 * u, 1);
};

/**
 * A canvas of a size.
 *
 * @param {number} width Width (px).
 * @param {number} height Height (px).
 * @returns {HTMLCanvasElement}
 */
const makeCanvas = (width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
};

// Hands.
//
// The hand meshes and styles are live/avatarhands-lazy': a low-poly mesh per style and side in the grip
// frame of the pose contract (live/codec.js), shared by every avatar, whose base shape is the relaxed
// open hand and whose three morph targets are the point, the grip and the pinch, so a hand is one
// draw call (two with parts in the accent colour) and a gesture only sets weights.

/** Most triangles of one hand of any style. */
export const HAND_TRIANGLES_MAX = HANDS.HAND_TRIANGLES_MAX;

/** Morph target index of each shape of a hand mesh (the base shape is the open hand). */
export const HAND_SHAPES = HANDS.HAND_SHAPES;

/** Gesture codes of a pose's g (as live/codec.js GESTURES; this module has no imports). */
const GESTURE_CODES = Object.freeze({open: 0, point: 1, grip: 2, pinch: 3});

/**
 * Fingers in a move or a gesture (handLife()): the grip's weight at rest and per m/s of the hand's speed, the most, the
 * fastest speed counted (m/s), how fast the speed is followed (s), and the spread of a wave.
 */
const FINGER_LIFE = Object.freeze({rest: 0.06, perspeed: 0.14, most: 0.32, top: 3, ease: 0.15, spread: 0.85});

/**
 * How far a wrist may bend in a pose made here (a move, a gesture, a fidget, holding; never a tracked hand), radians:
 * towards the palm (flex), towards the back of the hand (extend: less, as a wrist does; it was 70° both ways until
 * 2026-12-15, and the dances sat at 70° back; not under 65°, where a seated hand rests on the lap at about 63°, so the
 * limit never moves a resting hand) and sideways.
 */
const WRIST_LIMIT = Object.freeze({flex: 75 * Math.PI / 180, extend: 65 * Math.PI / 180, side: 30 * Math.PI / 180});

/** Size of the styled hands relative to life size (a little over: they are seen across a room, but arms reach them). */
const HAND_SCALE = 1.0;

/** Head size of a designed avatar relative to HEAD_RADIUS (the first version's look stays 1). */
const DESIGNED_HEAD = 1.1;

/** The soft shadow under an avatar: radius (m) and darkness (0..1). */
const BLOB = Object.freeze({radius: 0.42, opacity: 0.32});

/**
 * A seated resting hand on the thigh (restingHand(), positionHand()): its pitch (radians, the fingers down the thigh),
 * turn in (radians about up), roll (the thumb side a little up), and where it lies: how far forwards along the thigh (a
 * share of its length) and above the thigh's top (m, the palm's half thickness; a skirt's cloth more, skirt).
 */
const LAP_HAND = Object.freeze({pitch: -0.12, turn: 0.28, roll: 0.12, along: 0.6, above: 0.018, skirt: 0.032});

/** How far a flier's resting hands drift back along the body (m, as a walk's swing). */
const FLY_ARMS_BACK = 0.1;

/**
 * Holding things (setHolding()): how long a hand takes to reach for a thing or let it go (s), how far the wrist stays
 * back from the point held (m, the hand is beyond it; holdWrist()), the share of the arm's full length it may use (never
 * quite straight: no stretch, no snap at the limit), how far the fingers close round it (grip, 0..1), where the thing
 * sits in the closed hand (in the grip frame: palm side, under the middle of the fingers; m) and how far the fingers
 * point down from level, the hand coming over the thing (radians).
 */
export const HOLD = Object.freeze({blend: 0.2, back: 0.09, reach: 0.96, grip: 0.82, palm: [0, -0.03, -0.022], tilt: 0.6});

/**
 * Where the wrist goes to hold a point: on the line from the shoulder to the point, HOLD.back short of it, and never
 * further from the shoulder than the arm reaches (HOLD.reach of it): a thing out of reach has the arm pointing at it,
 * straight.
 *
 * @param {number[]} shoulder [x, y, z].
 * @param {number[]} point [x, y, z] the point held (the same frame).
 * @param {number} reach The arm's full length, shoulder to wrist (m).
 * @returns {Object} {wrist: [x, y, z], aim: [x, y, z] unit from the shoulder to the point, reached (the point is in
 *     reach)}
 */
export const holdWrist = (shoulder, point, reach) => {
    const d = [point[0] - shoulder[0], point[1] - shoulder[1], point[2] - shoulder[2]];
    const far = Math.hypot(d[0], d[1], d[2]);
    const aim = far > 1e-6 ? d.map((v) => v / far) : [0, 0, -1];
    const most = reach * HOLD.reach;
    const want = Math.max(0, far - HOLD.back);
    const at = Math.min(most, want);
    return {wrist: shoulder.map((v, i) => v + aim[i] * at), aim: aim, reached: want <= most};
};

/**
 * Held things (avatars-lazy setHeld(), setHeldObjects()): at most this many per person (two hands), and a thing
 * wider than wide (m, across) is held in both hands, each on one side of it, at most most (m) from its middle; but a
 * slim one (thinner than slim, m, across its own length, whatever its tilt: a rod, a pole) in one hand on its shaft
 * (pose audit 2026-12-15: a rod tilted forwards read as wide and was held in two hands either side of it). thin: thinner
 * than this, a pinch. A piece several carry (a grip): grip (m) either side of it along it; pointing ahead, a hand either
 * side of it, its radius and palm (m, half a hand's thickness) out from its middle line, and never less than across
 * (pose audit: a fixed 7 cm put the hands inside a log of radius 9 cm); the nearer hand front (m) ahead of the head.
 */
export const HELD = Object.freeze({max: 2, wide: 0.4, most: 0.35, thin: 0.02, slim: 0.05, grip: 0.2, across: 0.07, palm: 0.025,
    front: 0.2});

/**
 * A grip on a piece several people carry (VRRoom's shared carrying), checked: {at: [x, y, z], along: [x, y, z] (unit)}
 * in the piece's own frame (m from its origin, its scale already in), or null when it is not one.
 *
 * @param {*} grip The grip as given.
 * @returns {Object|null}
 */
const cleanGrip = (grip) => {
    const three = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)));
    if (!grip || !three(grip.at) || !three(grip.along)) {
        return null;
    }
    const along = grip.along.map(Number);
    const length = Math.hypot(...along);
    return length > 1e-6 ? {at: grip.at.map(Number), along: along.map((x) => x / length)} : null;
};

/**
 * Where a held item's grip is now in a room (holdPoints() items' grip): its point and the line along it, turned and
 * moved with the piece (its world turn and place: the grip has its scale in already), then into the room's frame.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item A heldItems() item.
 * @param {Object} room The room (THREE.Object3D) the avatar stands in.
 * @returns {Object|null} {at: [x, y, z], along: [x, y, z]} (room), or null without a grip.
 */
export const gripInRoom = (THREE, item, room) => {
    if (!item || !item.grip || !room) {
        return null;
    }
    const turn = item.object.getWorldQuaternion(new THREE.Quaternion());
    const at = new THREE.Vector3(...item.grip.at).applyQuaternion(turn).add(item.object.getWorldPosition(new THREE.Vector3()));
    const on = new THREE.Vector3(...item.grip.along).applyQuaternion(turn).add(at);
    room.worldToLocal(at);
    room.worldToLocal(on);
    const along = [on.x - at.x, on.y - at.y, on.z - at.z];
    const length = Math.hypot(...along) || 1;
    return {at: [at.x, at.y, at.z], along: along.map((x) => x / length)};
};

/**
 * Which hand holds what, and where: one thing in the hand on its side (the right when it is in the middle), a wide one
 * in both hands on its two sides, two things one in each hand (the one further left in the left hand).
 *
 * A piece several carry, with a grip (gripInRoom()): both hands on it, HELD.grip either side of the grip along it, each
 * hand on the side nearer it (so someone facing the other end does not cross their arms); a log pointing ahead is held
 * with a hand either side of it, and no hand nearer than HELD.front ahead of the head.
 *
 * @param {Object[]} items [{at: [x, y, z] (room), half (m: half its width when held in both hands, else 0), radius?
 *     (m, half its girth: a log's), ends? ([m past the grip on along, back]: the hands stay on it), grip? ({at, along},
 *     room)}].
 * @param {number[]} head [x, y, z] the holder's head (room).
 * @param {number} yaw The holder's yaw (radians, as Object3D.rotation.y; they look along -Z).
 * @returns {Array} [left, right]: each [x, y, z] (room) or null.
 */
export const holdPoints = (items, head, yaw) => {
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const side = (p) => (p[0] - head[0]) * right[0] + (p[2] - head[2]) * right[2];
    const gripped = (Array.isArray(items) ? items : []).find((item) => item && item.grip && Array.isArray(item.grip.at));
    if (gripped) {
        const {at, along} = gripped.grip;
        // How far the log points ahead (0 across the body, 1 straight ahead): across, the hands are HELD.grip either side
        // of the grip along it; pointing ahead (its end carried), a hand on either side of it instead (HELD.across),
        // for a hand 0.4 m on along it would be out of reach. The nearer hand is kept HELD.front ahead of the head.
        const front = [-Math.sin(yaw), 0, -Math.cos(yaw)];
        const ahead = (p) => (p[0] - head[0]) * front[0] + (p[2] - head[2]) * front[2];
        const lean = Math.abs(along[0] * front[0] + along[2] * front[2]);
        const apart = HELD.grip * (1 - lean);
        const aside = Math.max(HELD.across, (Number(gripped.radius) || 0) + HELD.palm) * lean;
        // Never past an end of it: a hand's width in from each (end grips sit 4 cm from the ends, heavy.js).
        const ends = Array.isArray(gripped.ends) ? gripped.ends : [Infinity, Infinity];
        const pair = [1, -1].map((k, j) => at.map((v, i) => v + along[i] * k * Math.min(apart, Math.max(0, ends[j] -
            2 * HELD.palm)) + right[i] * aside * k));
        const short = Math.max(0, HELD.front - Math.min(...pair.map(ahead)));
        const [a, b] = pair.map((p) => p.map((v, i) => v + front[i] * short));
        return side(a) <= side(b) ? [a, b] : [b, a];
    }
    const list = (Array.isArray(items) ? items : []).filter((item) => item && Array.isArray(item.at)).slice(0, HELD.max);
    if (list.length === 2) {
        const [a, b] = side(list[0].at) <= side(list[1].at) ? list : [list[1], list[0]];
        return [a.at.slice(), b.at.slice()];
    }
    if (list.length === 1) {
        const p = list[0].at;
        const half = Number(list[0].half) || 0;
        if (half > 0) {
            return [[p[0] - right[0] * half, p[1], p[2] - right[2] * half], [p[0] + right[0] * half, p[1], p[2] + right[2] * half]];
        }
        return side(p) < -0.05 ? [p.slice(), null] : [null, p.slice()];
    }
    return [null, null];
};

/**
 * Held objects as the reach needs them: at most HELD.max with a world position, each with half its width when it is
 * held in both hands (wider than HELD.wide across, read once from its bounding box), else 0; and whether it is thin
 * (thinner than HELD.thin every way but one, as a rod: held in a pinch, not a fist that would hide it).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} list [{object: THREE.Object3D, key?, grip? (cleanGrip())}]
 * @returns {Object[]} [{key, object, half, thin, radius (m, half its girth), grip (or null), ends (gripEnds(), or null)}]
 */
export const heldItems = (THREE, list) => (Array.isArray(list) ? list : []).filter((item) => item && item.object &&
    typeof item.object.getWorldPosition === 'function').slice(0, HELD.max).map((item) => {
    const size = new THREE.Box3().setFromObject(item.object).getSize(new THREE.Vector3());
    const across = Math.max(Number.isFinite(size.x) ? size.x : 0, Number.isFinite(size.z) ? size.z : 0);
    // Its girth from its own sizes (its frame, its scale in), not the room's box: a tilted rod's box is deep.
    const box = ownBox(THREE, item.object);
    const own = box ? box.getSize(new THREE.Vector3()) : size;
    const sides = [own.x, own.y, own.z].map((v) => (Number.isFinite(v) ? Math.abs(v) : 0)).sort((a, b) => a - b);
    const slim = sides[1] > 0 && sides[1] < HELD.slim;
    const grip = cleanGrip(item.grip);
    return {key: String(item.key || ''), object: item.object,
        half: !slim && across > HELD.wide ? Math.min(HELD.most, across / 2) : 0,
        thin: sides[1] > 0 && sides[1] < HELD.thin, radius: sides[1] / 2, grip: grip,
        ends: grip && box ? gripEnds(box, grip) : null};
});

/**
 * How much of a piece lies past its grip each way along it (m): [on along, back against it], from its own box.
 *
 * @param {Object} box Its own box (ownBox()).
 * @param {Object} grip cleanGrip().
 * @returns {number[]}
 */
const gripEnds = (box, grip) => {
    const on = (p) => p[0] * grip.along[0] + p[1] * grip.along[1] + p[2] * grip.along[2];
    const along = [];
    [box.min.x, box.max.x].forEach((x) => [box.min.y, box.max.y].forEach((y) => [box.min.z, box.max.z].forEach((z) =>
        along.push(on([x, y, z])))));
    const at = on(grip.at);
    return [Math.max(0, Math.max(...along) - at), Math.max(0, at - Math.min(...along))];
};

/**
 * A thing's box in its own frame (its turn left out, its scale in): the box of its meshes' geometry, or null without.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} object THREE.Object3D.
 * @returns {Object|null} THREE.Box3.
 */
const ownBox = (THREE, object) => {
    object.updateWorldMatrix(true, true);
    const back = object.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const m = new THREE.Matrix4();
    object.traverse((o) => {
        if (o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
            if (!o.geometry.boundingBox) {
                o.geometry.computeBoundingBox();
            }
            box.union(o.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(back, o.matrixWorld)));
        }
    });
    if (box.isEmpty()) {
        return null;
    }
    const scale = object.getWorldScale(new THREE.Vector3());
    const by = new THREE.Vector3(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
    return new THREE.Box3(box.min.clone().multiply(by), box.max.clone().multiply(by));
};

/** How long a gesture takes to blend in (s, time constant). */
const HAND_BLEND = 0.06;

/** Pointing ray: length, where it starts on the hand (m along -Z) and its radius (m). */
export const HAND_RAY = Object.freeze({length: 1.5, start: 0.09, radius: 0.0025});

/** The click pulse at the end of the ray: trigger level, duration (ms) and radius (m). */
const HAND_PULSE = Object.freeze({level: 0.9, duration: 260, radius: 0.018});

/** Resting hands beside the body: how far out from the body's side and how low (m), sway (rad). */
const REST = Object.freeze({out: 0.05, drop: 0.2, sway: 0.06, period: 4.2});

/** The hand of an arm that swings: how far its back is turned forwards (walking; a share) and how far it bends to the palm. */
const SWING_HAND = Object.freeze({turned: 0.35, bent: 0.14});

/** The vertices of one hand shape of a style (live/avatarhands-lazy). */
export const handShapeData = HANDS.handShapeData;

/** Triangles of one hand of a style. */
export const handTriangles = HANDS.handTriangles;

/** The shared geometry of a hand of a style and side (a retired or unknown style as live/avatarhands-lazy says). */
export const handGeometry = HANDS.handGeometry;

/** Whether a hand style has parts in the accent colour: a second material. */
export const handHasCuff = HANDS.handHasCuff;

/**
 * The morph weights [point, grip, pinch] of a gesture.
 *
 * @param {number} code Gesture code (0 open, 1 point, 2 grip, 3 pinch).
 * @param {number} amount Trigger or pinch strength, 0..1.
 * @returns {number[]}
 */
export const gestureWeights = (code, amount) => {
    const value = Math.min(1, Math.max(0, Number(amount) || 0));
    if (code === GESTURE_CODES.point) {
        return [1, 0, 0];
    }
    if (code === GESTURE_CODES.grip) {
        return [0, 1, 0];
    }
    if (code === GESTURE_CODES.pinch) {
        return [0, 0, 0.6 + 0.4 * value];
    }
    return [0, 0, 0];
};

/**
 * Whether a hand shows its pointing ray: pointing, or the trigger past half way.
 *
 * @param {number} code Gesture code.
 * @param {number} amount 0..1.
 * @returns {boolean}
 */
export const showsRay = (code, amount) => code === GESTURE_CODES.point || Number(amount) > 0.5;

/**
 * Where a resting hand (a desktop or phone peer) hangs: beside the body, turned with the body's
 * yaw, swaying a little, or lying on the lap when seated.
 *
 * @param {number[]} head Head position [x, y, z].
 * @param {number} yaw Body yaw (radians, as Object3D.rotation.y).
 * @param {Object} body {drop (head centre to body centre), radius, length} (m).
 * @param {number} side 0 left, 1 right.
 * @param {number} at Time (ms) for the sway; NaN for none.
 * @param {Object} extra {centre ([x, y, z] the body's centre, default below the head), swing (m
 *     forwards), lap (0..1, seated), lean (radians), onlap
 *     ([x, y, z] room: where the seated hand lies, the way of sitting's; optional, default on the thigh)}
 * @returns {Object} {position: [x, y, z], yaw, swing (radians about the body's x axis)}
 */
export const restingHand = (head, yaw, body, side, at, extra = {}) => {
    const sign = side === 0 ? -1 : 1;
    const phase = side === 0 ? 0 : Math.PI * 0.8;
    const swing = Number.isFinite(at) ? REST.sway * Math.sin((at / 1000) * (Math.PI * 2 / REST.period) + phase) : 0;
    const centre = extra.centre || [head[0], head[1] - body.drop, head[2]];
    const idle = bodyIdle(at);
    const sp = shoulderPoint(body, idle.rise);
    const lap = Math.min(1, Math.max(0, Number(extra.lap) || 0));
    const forward = (Number(extra.swing) || 0) + Math.sin(swing) * 0.05;
    // Hanging beside the body (the hand just below the wrist), or lying on the thigh, palm down (the middle of the hand
    // over the thigh's top, along it).
    const hip = hipPoint(body);
    const hang = [sign * (Math.abs(sp[0]) + 0.075), sp[1] - armDrop() - 0.05, -0.02 - forward];
    const rest = [sign * -hip[0], hip[1] + LEG.thighradius * limbThickness(body.radius) + LAP_HAND.above,
        -LEG.thigh * LAP_HAND.along];
    if (Array.isArray(extra.onlap) && extra.onlap.length === 3) {
        const hung = bodyPoint(centre, yaw, torsoFrame(hang, idle.tilt, Number(extra.lean) || 0));
        return {position: hung.map((v, i) => v + (extra.onlap[i] - v) * lap), yaw: yaw, swing: swing * (1 - lap)};
    }
    const local = torsoFrame(hang.map((v, i) => v + (rest[i] - v) * lap), idle.tilt, Number(extra.lean) || 0);
    return {position: bodyPoint(centre, yaw, local), yaw: yaw, swing: swing * (1 - lap)};
};

/** Shared hand materials: key → {material, users}. */
const handmaterials = new Map();

/**
 * A shared hand material (counted; give it back with releaseHandMaterial()).
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} kind 'skin' (matte, with the warm glow of the skin tones), 'plain', 'metal' or 'cuff'.
 * @param {string} hex Colour.
 * @returns {Object} THREE.MeshStandardMaterial
 */
export const acquireHandMaterial = (THREE, kind, hex) => {
    const key = kind + ':' + hex;
    let entry = handmaterials.get(key);
    if (!entry) {
        const options = {color: new THREE.Color(hex), roughness: 0.7, metalness: 0};
        if (kind === 'metal') {
            // Without an environment map a strong metal reflects nothing and turns dark: keep the swatch colour.
            options.roughness = 0.45;
            options.metalness = 0.2;
        } else if (kind === 'skin') {
            options.roughness = 0.75;
            options.emissive = new THREE.Color(mixHex(hex, SKIN_GLOW, 0.4));
            options.emissiveIntensity = 0.04 + 0.18 * lightness(hex);
        } else if (kind === 'plain') {
            options.roughness = 0.6;
        }
        const material = new THREE.MeshStandardMaterial(options);
        material.userData.vrroomShared = key;
        entry = {material: material, users: 0};
        handmaterials.set(key, entry);
    }
    entry.users++;
    return entry.material;
};

/**
 * Give back a shared hand material; the last user disposes it.
 *
 * @param {Object|null} material A material from acquireHandMaterial().
 */
export const releaseHandMaterial = (material) => {
    const key = material && material.userData ? material.userData.vrroomShared : null;
    const entry = typeof key === 'string' ? handmaterials.get(key) : null;
    if (!entry || entry.material !== material) {
        return;
    }
    entry.users--;
    if (entry.users <= 0) {
        handmaterials.delete(key);
        material.dispose();
    }
};

/** Shared geometries of the pointing ray and its pulse, by name. */
const raygeometries = new Map();

/**
 * The shared geometry of the pointing ray (a thin tube along -Z from the origin, fading out towards
 * its end through vertex alpha) or of the click pulse (a small sphere).
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} which 'ray' or 'pulse'.
 * @returns {Object} THREE.BufferGeometry
 */
const rayGeometry = (THREE, which) => {
    let geometry = raygeometries.get(which);
    if (geometry) {
        return geometry;
    }
    if (which === 'pulse') {
        geometry = new THREE.SphereGeometry(HAND_PULSE.radius, 10, 8);
    } else {
        geometry = new THREE.CylinderGeometry(HAND_RAY.radius, HAND_RAY.radius * 0.6, HAND_RAY.length, 6, 4, true);
        geometry.translate(0, HAND_RAY.length / 2, 0);
        geometry.rotateX(-Math.PI / 2);
        const position = geometry.getAttribute('position');
        const colours = [];
        for (let i = 0; i < position.count; i++) {
            const along = Math.min(1, Math.max(0, -position.getZ(i) / HAND_RAY.length));
            colours.push(1, 1, 1, Math.pow(1 - along, 1.5));
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    }
    geometry.userData.vrroomShared = true;
    raygeometries.set(which, geometry);
    return geometry;
};

/**
 * Create an avatar.
 *
 * Options: name (plain text for the label), pictureurl (profile picture, used when the appearance
 * has picture: true), seed (the anonymous peer id: the colour of an avatar without appearance and
 * the peer id kept in userData; peerid is accepted as an alias), assets (costume model URLs
 * {outfit, hat}, see parseAssets()), loader (a glTF loader with loadAsync(url), instead of
 * THREE.GLTFLoader) and onError(error) (told when a costume cannot be loaded or worn; the avatar
 * then looks as it would without it).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object|string|null} appearance Appearance document (object or JSON), or null for today's look.
 * @param {Object} options {name, pictureurl, seed, assets, loader, onError, ghostopacity (the site's: ghostOpacity())}
 * @returns {Object} Avatar {group, object (the same group), setPose(pose, mode), setName(name),
 *     setSpeaking(level), setMicState(state), setAppearance(appearance, pictureurl, assets),
 *     setVideo(video|null), setGround(y, treads), setFlying(on), setFlyMode(mode), poke(point, direction), pokeLocal(at, push,
 *     ago), setMutedMark(kind), setTalkMark(on), setGroupMark(colour), setHolding([left, right]),
 *     setHeldObjects(list), update(nowms),
 *     whenDressed() → Promise, dispose()}
 */
/**
 * The phone of the phone fidget (MOTION.FIDGETS.phone), m: a dark slab with a lit screen on its palm side, lying in the
 * hand's palm along the fingers (a hand holder's frame: the fingers along -Z, the palm to -Y; HOLD.palm).
 */
const PHONE = Object.freeze({width: 0.068, length: 0.142, depth: 0.009, at: [0, -0.03, -0.03], border: 0.004});

/**
 * Make the phone: two meshes in a group, hidden until the fidget shows it; made in code, no model and no texture.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} geometries Kept for dispose() (added to).
 * @param {Object[]} materials Kept for dispose() (added to).
 * @returns {Object} THREE.Group named 'phone'.
 */
const makePhone = (THREE, geometries, materials) => {
    const phone = new THREE.Group();
    phone.name = 'phone';
    phone.visible = false;
    phone.position.set(PHONE.at[0], PHONE.at[1], PHONE.at[2]);
    const slabgeometry = new THREE.BoxGeometry(PHONE.width, PHONE.depth, PHONE.length);
    const slabmaterial = new THREE.MeshStandardMaterial({color: 0x1d2026, roughness: 0.35, metalness: 0.2});
    const slab = new THREE.Mesh(slabgeometry, slabmaterial);
    slab.name = 'phonebody';
    phone.add(slab);
    // The screen on the palm side (-Y), facing away from the palm: towards the face when the palm is turned up to it.
    const screengeometry = new THREE.PlaneGeometry(PHONE.width - 2 * PHONE.border, PHONE.length - 3 * PHONE.border)
        .rotateX(Math.PI / 2);
    const screenmaterial = new THREE.MeshBasicMaterial({color: 0x9cc3e6, toneMapped: false});
    const screen = new THREE.Mesh(screengeometry, screenmaterial);
    screen.name = 'phonescreen';
    screen.position.set(0, -PHONE.depth / 2 - 0.0006, 0);
    phone.add(screen);
    geometries.push(slabgeometry, screengeometry);
    materials.push(slabmaterial, screenmaterial);
    return phone;
};

/**
 * The pocket watch the phone fidget takes out in a tailcoat (MOTION watchCheck()), m: a round brass case with a pale
 * dial, lying in the palm with its dial away from it (-Y) and its bow towards the wrist (+Z), where the chain hangs from;
 * at: its middle, the case's back on the middle of the cupped palm (2.5 cm out beyond the fingers until 2026-12-15);
 * a chain from the bow to the waistcoat's middle (chain: its radius, and how long it is, for its sag).
 */
export const WATCH = Object.freeze({radius: 0.021, depth: 0.008, dial: 0.0175, at: [0, -0.016, 0.008], bow: 0.0045,
    chain: {radius: 0.0016, length: 0.34, points: 14, sides: 6, anchor: [-0.015, -0.03]}});

/**
 * Make the pocket watch: a case, a dial, two hands and the bow, in a group hidden until the fidget shows it; made in
 * code, no model and no texture.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} geometries Kept for dispose() (added to).
 * @param {Object[]} materials Kept for dispose() (added to).
 * @returns {Object} {watch: THREE.Group named 'watch', brass: its case's material (the chain's too)}
 */
const makeWatch = (THREE, geometries, materials) => {
    const watch = new THREE.Group();
    watch.name = 'watch';
    watch.visible = false;
    watch.position.set(WATCH.at[0], WATCH.at[1], WATCH.at[2]);
    const brass = new THREE.MeshStandardMaterial({color: 0xc9a14a, roughness: 0.32, metalness: 0.85});
    const dialmaterial = new THREE.MeshStandardMaterial({color: 0xf3eee0, roughness: 0.55, metalness: 0});
    const ink = new THREE.MeshBasicMaterial({color: 0x24201c});
    const casegeometry = new THREE.CylinderGeometry(WATCH.radius, WATCH.radius, WATCH.depth, 28);
    const dialgeometry = new THREE.CircleGeometry(WATCH.dial, 28).rotateX(Math.PI / 2);
    const handgeometry = new THREE.PlaneGeometry(0.0016, 1).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    const bowgeometry = new THREE.TorusGeometry(WATCH.bow, 0.0012, 6, 14);
    const crowngeometry = new THREE.CylinderGeometry(0.0025, 0.0025, 0.004, 10).rotateX(Math.PI / 2);
    const add = (geometry, material, name, at) => {
        const m = new THREE.Mesh(geometry, material);
        m.name = name;
        m.position.set(at[0], at[1], at[2]);
        watch.add(m);
        return m;
    };
    add(casegeometry, brass, 'watchcase', [0, 0, 0]);
    add(dialgeometry, dialmaterial, 'watchdial', [0, -WATCH.depth / 2 - 0.0004, 0]);
    // Ten past ten: the hour hand short, the minute hand long, on the dial (-Z is twelve, away from the wrist).
    [[0.009, -0.5], [0.014, 1.05]].forEach(([length, turn], i) => {
        const hand = add(handgeometry, ink, 'watchhand' + i, [0, -WATCH.depth / 2 - 0.0008, 0]);
        hand.scale.set(1, 1, length);
        hand.rotation.y = turn;
    });
    add(crowngeometry, brass, 'watchcrown', [0, 0, WATCH.radius + 0.002]);
    const bow = add(bowgeometry, brass, 'watchbow', [0, 0, WATCH.radius + 0.004 + WATCH.bow]);
    bow.rotation.y = Math.PI / 2;
    geometries.push(casegeometry, dialgeometry, handgeometry, bowgeometry, crowngeometry);
    materials.push(brass, dialmaterial, ink);
    return {watch: watch, brass: brass};
};

/**
 * The cape of the fly modes (2026-12-05: whoever flies wears a red cape, with any costume), m and s: a cloth of cols ×
 * rows cells whose top edge
 * wraps from the front of one shoulder, over its top (rise above the shoulder, over beyond its tip), round the back of
 * the neck to the front of the other (wrap radians each way from the back), standing up behind the neck as a collar
 * (collar m at the back), fastened at the front with two gold clasps; it
 * hangs length long and its hem flares (flare: that much wider than the top) so its edges show beside the arms and legs
 * from the front. Each column is a chain of points moved by gravity and by the still air's drag (per s: it streams
 * behind as fast as the flier goes and hangs when hovering), a flutter growing with speed and towards the hem (m/s² per
 * m/s, across and, ripple of it, through the cloth, in waves running down it), its
 * lengths kept by iterations passes of substep s, and points two apart at least unfold of their length apart (it bends
 * but never folds through itself). It stays outside the body and the arms (clear behind the back, arms
 * beyond the shoulders) and never comes in front of them; and wherever the arms go it is pushed out of their way
 * (limbs: each arm's upper and fore radii, m, times the body's limbThickness(), and clear more for a sleeve and the
 * cloth, from a share of the upper arm down: 2026-12-15: an arm pushes the cape out of the way). Made in code:
 * no model, no texture.
 */
export const CAPE = Object.freeze({cols: 10, rows: 9, wrap: 1.85, over: 0.04, rise: 0.04, collar: 0.07, flare: 0.8,
    length: 0.95, drag: 4, flutter: 2.2, ripple: 0.6, unfold: 0.85, gravity: 9.8, substep: 1 / 120, iterations: 4, clear: 0.025,
    arms: 0.08, limbs: {upper: 0.054, fore: 0.045, clear: 0.022, from: 0.25}, colour: 0xb3141c,
    clasp: {radius: 0.026, colour: 0xd4af37}, modes: ['fly', 'noclip']});

/**
 * Layered surfaces drawn in front of what they lie on (2026-12-15: they flickered): with
 * the viewer's near plane at 0.05 m a 24-bit depth buffer tells depths apart to about 0.03 mm at 5 m and 0.48 mm at
 * 20 m, and a hair cap lies 0.03 mm off the skull, a beard on the face, a coat on the torso (tests/js/
 * avatarzfight.test.mjs). Each layer is drawn with a polygon offset of its level (factor and units times it) towards
 * the camera: the body 0, the hips over the tops of the legs 0.5, what lies on the body 1 (costume parts 1 and on by
 * order, each over the last), on that 2. A constant offset only (units): with a slope factor (-1) a layer came through
 * at silhouettes, and SwiftShader counted more flips than with none (cape-jitter-2026-12-15 in the dev-docs). Only at a
 * distance (from near, m, none; full at far): nearer, the depth buffer tells the layers apart by itself, and an offset
 * only let a layer show through what lies over it (a tailcoat's shirt front through its lapels, a knight's tabard).
 */
const DEPTH_LAYERS = Object.freeze({levels: {torsohips: 0.5, facescreen: 1, strands: 1, lefthand: 1, righthand: 1,
    leftshoeupper: 1, rightshoeupper: 1, leftshoesole: 1, rightshoesole: 1, costumepart: 1, beardface: 2, beardlower: 2,
    ties: 2, costumecloth: 2.5, lefthem: 2, righthem: 2, leftshoecollar: 2, rightshoecollar: 2, cloth: 2.5},
    part: 0.2, factor: 0, units: -2, near: 6, far: 10});

/**
 * The ghost of flying through walls (2026-12-05: a little see-through, and still well visible): how opaque the avatar
 * is in the 'noclip' fly mode (half: the owner chose 50 % from a sheet of 50 to
 * 80 %; a site may set its own, least to most: ghostOpacity()), the render order of its depth pass and of its colour
 * (after the room's other see-through things), and the parts never made ghostly (the name tag, the ring, the shadow,
 * the hand rays: they keep their own look).
 */
export const GHOST = Object.freeze({opacity: 0.5, least: 0.3, most: 0.9, depthorder: 20, colourorder: 21,
    keep: ['label', 'ring', 'marks', 'shadow', 'handray', 'handpulse', 'halo']});

/**
 * The ghost's opacity from a site's setting (0..1, or a percentage over 1), kept within GHOST.least..most; GHOST's own
 * when not set.
 *
 * @param {*} value The setting.
 * @returns {number}
 */
export const ghostOpacity = (value) => {
    let v = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isFinite(v)) {
        return GHOST.opacity;
    }
    v = v > 1 ? v / 100 : v;
    return Math.max(GHOST.least, Math.min(GHOST.most, v));
};

/**
 * Make the cape: one double-sided mesh whose points are written each frame (placeCape()), hidden until a fly mode.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} geometries Kept for dispose() (added to).
 * @param {Object[]} materials Kept for dispose() (added to).
 * @returns {Object} THREE.Mesh named 'cape'.
 */
const makeCape = (THREE, geometries, materials) => {
    const cols = CAPE.cols + 1;
    const rows = CAPE.rows + 1;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
    const index = [];
    for (let r = 0; r < CAPE.rows; r++) {
        for (let c = 0; c < CAPE.cols; c++) {
            const a = r * cols + c;
            index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        }
    }
    geometry.setIndex(index);
    geometries.push(geometry);
    const material = new THREE.MeshStandardMaterial({color: CAPE.colour, roughness: 0.55, metalness: 0,
        side: THREE.DoubleSide});
    materials.push(material);
    const cape = new THREE.Mesh(geometry, material);
    cape.name = 'cape';
    cape.visible = false;
    cape.frustumCulled = false;
    // The clasps at the front of the shoulders (the cape's mesh stays where the room is: they are placed in its frame).
    const claspgeometry = new THREE.SphereGeometry(CAPE.clasp.radius, 12, 8);
    geometries.push(claspgeometry);
    const gold = new THREE.MeshStandardMaterial({color: CAPE.clasp.colour, metalness: 0.8, roughness: 0.35});
    materials.push(gold);
    [0, 1].forEach(() => {
        const clasp = new THREE.Mesh(claspgeometry, gold);
        clasp.name = 'capeclasp';
        clasp.scale.set(1, 1, 0.5);
        cape.add(clasp);
    });
    inert(cape);
    return cape;
};

/**
 * The watch's chain: a thin tube of fixed size whose points are written each frame (placeChain()), sagging from the
 * waistcoat to the watch's bow.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} material The watch's brass.
 * @param {Object[]} geometries Kept for dispose() (added to).
 * @returns {Object} THREE.Mesh named 'watchchain', hidden.
 */
const makeChain = (THREE, material, geometries) => {
    const n = WATCH.chain.points;
    const k = WATCH.chain.sides;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * k * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * k * 3), 3));
    const index = [];
    for (let i = 0; i + 1 < n; i++) {
        for (let j = 0; j < k; j++) {
            const a = i * k + j;
            const b = (i + 1) * k + j;
            const c = i * k + (j + 1) % k;
            const d = (i + 1) * k + (j + 1) % k;
            index.push(a, c, b, c, d, b);
        }
    }
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    geometries.push(geometry);
    const chain = new THREE.Mesh(geometry, material);
    chain.name = 'watchchain';
    chain.visible = false;
    chain.frustumCulled = false;
    return chain;
};

/**
 * Lay the chain from a to b (the avatar group's frame), sagging as a chain WATCH.chain.length long would.
 *
 * @param {Object} chain makeChain()'s mesh.
 * @param {number[]} a [x, y, z] at the waistcoat.
 * @param {number[]} b [x, y, z] at the bow.
 */
const placeChain = (chain, a, b) => {
    const n = WATCH.chain.points;
    const k = WATCH.chain.sides;
    const r = WATCH.chain.radius;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const sag = Math.sqrt(Math.max(0, WATCH.chain.length * WATCH.chain.length - d * d)) * 0.45;
    const pos = chain.geometry.attributes.position;
    const nor = chain.geometry.attributes.normal;
    const point = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
        a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const p = point(t);
        const q = point(Math.min(1, t + 0.01));
        const o = point(Math.max(0, t - 0.01));
        let along = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
        const l = Math.hypot(...along) || 1;
        along = along.map((v) => v / l);
        // Two directions across the chain.
        let u = Math.abs(along[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const dot = u[0] * along[0] + u[1] * along[1] + u[2] * along[2];
        u = [u[0] - along[0] * dot, u[1] - along[1] * dot, u[2] - along[2] * dot];
        const ul = Math.hypot(...u) || 1;
        u = u.map((v) => v / ul);
        const w = [along[1] * u[2] - along[2] * u[1], along[2] * u[0] - along[0] * u[2], along[0] * u[1] - along[1] * u[0]];
        for (let j = 0; j < k; j++) {
            const ang = 2 * Math.PI * j / k;
            const out = [0, 1, 2].map((m) => u[m] * Math.cos(ang) + w[m] * Math.sin(ang));
            pos.setXYZ(i * k + j, p[0] + out[0] * r, p[1] + out[1] * r, p[2] + out[2] * r);
            nor.setXYZ(i * k + j, out[0], out[1], out[2]);
        }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    const s = chain.geometry.boundingSphere;
    s.center.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag / 2, (a[2] + b[2]) / 2);
    s.radius = d / 2 + sag + 0.01;
};

export const createAvatar = (THREE, appearance, options) => {
    const opts = options || {};
    // How opaque the ghost is (flying through walls): the site's setting (options.ghostopacity), else GHOST's.
    const ghostopacity = ghostOpacity(opts.ghostopacity);
    const seed = String(opts.seed || opts.peerid || '');
    const srgb = (texture) => {
        if (THREE.SRGBColorSpace) {
            texture.colorSpace = THREE.SRGBColorSpace;
        }
        return texture;
    };
    const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    // Resources that live as long as the avatar.
    const geometries = [];
    const materials = [];
    const textures = [];
    // Resources of the current appearance, replaced by setAppearance().
    let built = {geometries: [], materials: [], textures: []};
    // The halo texture of costume lamps, made when a costume first has lamps.
    let halotexture = null;
    const keep = (list, item) => {
        list.push(item);
        return item;
    };
    const bg = (item) => keep(built.geometries, item);
    const bm = (item) => keep(built.materials, item);

    const group = new THREE.Group();
    group.name = 'vrroom-avatar';
    group.userData.vrroomPeer = seed;

    // Head (moved and turned by the head pose); its parts are rebuilt with the appearance.
    const head = new THREE.Group();
    head.name = 'head';
    group.add(head);
    const headparts = new THREE.Group();
    headparts.name = 'headparts';
    head.add(headparts);

    // Body (turns with the head's yaw only).
    const body = new THREE.Group();
    body.name = 'body';
    group.add(body);

    // A soft round shadow on the floor under the avatar, so it stands in the room rather than floats.
    const blobcanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    let blobtexture = null;
    if (blobcanvas) {
        blobcanvas.width = 64;
        blobcanvas.height = 64;
        const bctx = blobcanvas.getContext('2d');
        if (bctx) {
            const shade = bctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            shade.addColorStop(0, 'rgba(0,0,0,1)');
            shade.addColorStop(0.5, 'rgba(0,0,0,0.55)');
            shade.addColorStop(1, 'rgba(0,0,0,0)');
            bctx.fillStyle = shade;
            bctx.fillRect(0, 0, 64, 64);
            blobtexture = keep(textures, new THREE.CanvasTexture(blobcanvas));
        }
    }
    const blob = new THREE.Mesh(keep(geometries, new THREE.PlaneGeometry(BLOB.radius * 2, BLOB.radius * 2).rotateX(-Math.PI / 2)),
        keep(materials, new THREE.MeshBasicMaterial({color: 0x000000, map: blobtexture, transparent: true, opacity: BLOB.opacity,
            depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2})));
    blob.name = 'shadow';
    blob.visible = !!blobtexture;
    blob.renderOrder = 1;
    group.add(blob);

    // Hands: per side a holder at the hand pose with the hand mesh (shared geometry and materials,
    // rebuilt with the appearance), the pointing ray and its click pulse.
    const hands = [0, 1].map((side) => {
        const holder = new THREE.Group();
        holder.name = side === 0 ? 'lefthandholder' : 'righthandholder';
        holder.visible = false;
        group.add(holder);
        const raymaterial = keep(materials, new THREE.MeshBasicMaterial({color: 0xffffff, vertexColors: true, transparent: true,
            opacity: 0, depthWrite: false, toneMapped: false}));
        const ray = new THREE.Mesh(rayGeometry(THREE, 'ray'), raymaterial);
        ray.name = 'handray';
        ray.position.set(0, 0, -HAND_RAY.start);
        ray.visible = false;
        ray.renderOrder = 2;
        holder.add(ray);
        const pulsematerial = keep(materials, new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0,
            depthWrite: false, toneMapped: false}));
        const pulse = new THREE.Mesh(rayGeometry(THREE, 'pulse'), pulsematerial);
        pulse.name = 'handpulse';
        pulse.position.set(0, 0, -HAND_RAY.start - HAND_RAY.length);
        pulse.visible = false;
        holder.add(pulse);
        // The phone of the phone fidget, in the right hand's palm (shown by gestureHand()); in a tailcoat, a pocket watch
        // instead, its chain to the waistcoat (placed by placeWatchChain()).
        const phone = side === 1 ? makePhone(THREE, geometries, materials) : null;
        const pocketwatch = side === 1 ? makeWatch(THREE, geometries, materials) : null;
        let chain = null;
        if (phone) {
            holder.add(phone);
            holder.add(pocketwatch.watch);
            chain = makeChain(THREE, pocketwatch.brass, geometries);
            group.add(chain);
        }
        // Mesh, its shared materials, the morph weights shown, ray opacity, last amount, pulse start.
        return {side: side, holder: holder, phone: phone, watch: pocketwatch ? pocketwatch.watch : null, chain: chain,
            mesh: null, shared: [], style: 'sphere', weights: [0, 0, 0, 0], ray: ray,
            free: 0, raymaterial: raymaterial,
            rayopacity: 0, pulse: pulse, pulsematerial: pulsematerial, amount: 0, pulsestart: null,
            immersive: false, last: null, speed: 0, wristfold: 0};
    });
    let handclock = null;
    // The cape of the fly modes (setFlyMode(), placeCape()): the mode ('' on the ground, 'fly' or 'noclip'), the cloth's
    // points now and a step ago (its velocity), its last anchors and the clock.
    let flymode = '';
    const cape = makeCape(THREE, geometries, materials);
    group.add(cape);
    let capesim = null;
    let capeclock = null;
    // How far what the costume wears stands out behind the back where the cape hangs (m, the torso's frame; wornBack()).
    let capeworn = 0;
    const capematrix = new THREE.Matrix4();
    const capeinverse = new THREE.Matrix4();
    const capev = new THREE.Vector3();
    const capeq = new THREE.Quaternion();
    const capeyaw = new THREE.Quaternion();
    const capeeuler = new THREE.Euler();
    const capeone = new THREE.Vector3(1, 1, 1);
    // The ghost (GHOST, ghost()): mesh → {material (its own), clone (the ghost's), depth (its depth pass), order}.
    const ghosts = new Map();
    // A ghost's copy → the material it copies: a part may be handed another part's material while ghosted (the sleeves
    // take the body's), and must copy and get back the real one.
    const ghostof = new WeakMap();
    const real = (m) => ghostof.get(m) || m;
    const depthmaterial = new THREE.MeshBasicMaterial({colorWrite: false, depthWrite: true, transparent: true,
        side: THREE.DoubleSide});
    materials.push(depthmaterial);

    // Face canvas: designed face or picture badge (drawn with canvas calls, never HTML).
    const facecanvas = makeCanvas(FACE_WIDTH, FACE_HEIGHT);
    const facetexture = keep(textures, srgb(new THREE.CanvasTexture(facecanvas)));
    const facematerial = keep(materials, new THREE.MeshBasicMaterial({map: facetexture, alphaTest: 0.5, toneMapped: false}));
    // A face drawn on the skin is lit as the skin is (the same roughness and glow), so its skin-coloured parts and the
    // shading under the features match the head round them; the screen and the profile picture stay unlit.
    const facelit = keep(materials, new THREE.MeshStandardMaterial({map: facetexture, alphaTest: 0.5, roughness: 0.75,
        metalness: 0, emissive: new THREE.Color(0xffffff), emissiveMap: facetexture, emissiveIntensity: 0.12}));
    const facescreen = new THREE.Mesh(undefined, facematerial);
    facescreen.name = 'facescreen';

    // Webcam screen in front of the face screen, with rounded corners from an alpha mask.
    const maskcanvas = makeCanvas(64, Math.round(64 * SCREEN_HEIGHT / SCREEN_WIDTH));
    const maskctx = maskcanvas.getContext('2d');
    if (maskctx) {
        maskctx.fillStyle = '#000000';
        maskctx.fillRect(0, 0, maskcanvas.width, maskcanvas.height);
        maskctx.fillStyle = '#ffffff';
        roundRect(maskctx, 0, 0, maskcanvas.width, maskcanvas.height, 9);
        maskctx.fill();
    }
    const masktexture = keep(textures, new THREE.CanvasTexture(maskcanvas));
    const videomaterial = keep(materials, new THREE.MeshBasicMaterial({
        color: 0xffffff,
        alphaMap: masktexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
    }));
    const videoscreen = new THREE.Mesh(undefined, videomaterial);
    videoscreen.name = 'videoscreen';
    videoscreen.renderOrder = 1;
    videoscreen.visible = false;
    head.add(facescreen);
    head.add(videoscreen);

    // Name label: a canvas drawn with fillText (never HTML).
    const canvas = makeCanvas(CANVAS_WIDTH * CANVAS_PIXELS, CANVAS_HEIGHT * CANVAS_PIXELS);
    const texture = keep(textures, srgb(new THREE.CanvasTexture(canvas)));
    const labelmaterial = keep(materials, new THREE.SpriteMaterial({map: texture, transparent: true, depthTest: true}));
    const label = new THREE.Sprite(labelmaterial);
    label.name = 'label';
    label.scale.set(LABEL_WIDTH, LABEL_TALL, 1);
    group.add(label);

    // Speaking ring above the label.
    const ringmaterial = keep(materials, new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
    }));
    const ring = new THREE.Mesh(keep(geometries, new THREE.TorusGeometry(0.07, 0.007, 8, 40)), ringmaterial);
    ring.name = 'ring';
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    group.add(ring);

    // The marks over the head (MARKS): one sprite each, drawn when set.
    const markgroup = new THREE.Group();
    markgroup.name = 'marks';
    group.add(markgroup);
    const markstate = {muted: null, talk: null, group: null};
    const marksprites = {};
    MARKS.order.forEach((which) => {
        const markcanvas = makeCanvas(MARKS.px, MARKS.px);
        const marktexture = keep(textures, srgb(new THREE.CanvasTexture(markcanvas)));
        const sprite = new THREE.Sprite(keep(materials, new THREE.SpriteMaterial({map: marktexture, transparent: true,
            depthTest: true, depthWrite: false})));
        sprite.name = 'mark-' + which;
        sprite.scale.set(MARKS.size, MARKS.size, 1);
        sprite.visible = false;
        sprite.raycast = () => undefined;
        sprite.userData.canvas = markcanvas;
        sprite.userData.texture = marktexture;
        markgroup.add(sprite);
        marksprites[which] = sprite;
    });
    // Just above the name tag (whose bottom stays put as it grows), as big as the distance needs.
    let markgrow = 1;
    const marksShown = () => MARKS.order.some((w) => markstate[w] !== null);
    const placeMarks = () => {
        const top = label.position.y + labeltall * labelgrow - LABEL_TALL / 2;
        markgroup.position.y = top + (MARKS.lift + MARKS.size / 2) * markgrow;
        markgroup.scale.setScalar(markgrow);
    };
    // The speaking ring: over the tag, or over the marks while any shows.
    const placeRing = () => {
        ring.position.y = marksShown() ? Math.max(ringAboveLabel(), markgroup.position.y
            + (MARKS.size / 2 + MARKS.ring) * markgrow) : ringAboveLabel();
    };
    const markat = new THREE.Vector3();
    const markviewer = new THREE.Vector3();
    const growMarks = (renderer, scene, camera) => {
        markgroup.getWorldPosition(markat);
        // Read, never asked with getWorldPosition(): that would move an eye's camera in a headset (its matrix is set by hand).
        markviewer.setFromMatrixPosition(camera.matrixWorld);
        const grow = Math.min(MARKS.most, Math.max(1, markat.distanceTo(markviewer) / MARKS.near));
        if (Math.abs(grow - markgrow) < 0.005) {
            return;
        }
        markgrow = grow;
        placeMarks();
        placeRing();
        markgroup.updateMatrixWorld(true);
        ring.updateMatrixWorld(true);
    };
    Object.values(marksprites).forEach((sprite) => {
        sprite.onBeforeRender = growMarks;
    });
    /**
     * Show, change or hide one mark, then lay the shown ones out side by side.
     *
     * @param {string} which 'muted', 'talk' or 'group'.
     * @param {string|null} value What it shows (MARKS), or null for none.
     */
    const setMark = (which, value) => {
        if (disposed || markstate[which] === value) {
            return;
        }
        markstate[which] = value;
        const sprite = marksprites[which];
        if (value !== null) {
            drawMark(sprite.userData.canvas.getContext('2d'), which, value);
            sprite.userData.texture.needsUpdate = true;
        }
        sprite.visible = value !== null;
        placeRing();
        const shown = MARKS.order.filter((w) => markstate[w] !== null);
        // Side by side as the viewer sees them (a sprite's centre moves it across the screen, whichever way it faces).
        shown.forEach((w, i) => {
            marksprites[w].center.set(0.5 - (i - (shown.length - 1) / 2) * MARKS.gap / MARKS.size, 0.5);
        });
    };

    // Further than LABEL_NEAR away the label grows with the distance (up to LABEL_GROW_MAX), so a name
    // stays readable across the room, and its bottom stays where it was, just above the head; the
    // speaking ring stays above it. Set just before the label is drawn, for the camera drawing it.
    const labelat = new THREE.Vector3();
    const viewerat = new THREE.Vector3();
    // (tagsize: somebody small has a name as easy to read as everybody's, personsize.js.)
    const tagsize = Number(options.tagsize) || 1;
    let labelgrow = tagsize;
    // The label's height at its own size: more for a name on two lines. Its foot stays where one line has it.
    let labeltall = LABEL_TALL;
    const sizeLabel = () => {
        label.scale.set(LABEL_WIDTH * labelgrow, labeltall * labelgrow, 1);
        label.center.set(0.5, LABEL_TALL / 2 / (labeltall * labelgrow));
    };
    if (tagsize !== 1) {
        sizeLabel();
    }
    const ringAboveLabel = () => label.position.y + RING_HEIGHT - LABEL_HEIGHT + labeltall * labelgrow - LABEL_TALL;
    label.onBeforeRender = (renderer, scene, camera) => {
        label.getWorldPosition(labelat);
        viewerat.setFromMatrixPosition(camera.matrixWorld);
        const distance = labelat.distanceTo(viewerat);
        // Names fade with distance: full up close, gone across a big hall, so a crowd stays calm.
        labelmaterial.opacity = labelOpacity(distance);
        const grow = Math.min(LABEL_GROW_MAX, Math.max(1, distance / LABEL_NEAR)) * tagsize;
        if (Math.abs(grow - labelgrow) < 0.005) {
            return;
        }
        labelgrow = grow;
        sizeLabel();
        label.updateMatrixWorld(true);
        placeMarks();
        placeRing();
        ring.updateMatrixWorld(true);
        markgroup.updateMatrixWorld(true);
    };

    let name = '';
    let micstate = 'off';
    let yaw = 0;
    let disposed = false;
    // Face life (animateFace()): when the next blink starts, whether the eyes are shut now, the voice
    // level given, the mouth opening drawn (0..1) and when it was last drawn.
    let blinkat = 0;
    let eyesclosed = false;
    let mouthlevel = 0;
    let mouthshown = 0;
    let mouthdrawnat = 0;
    let look = null;
    /**
     * Whether this avatar's head has the face's form: under a drawn face (not the first version's plate).
     *
     * @returns {boolean}
     */
    const formed = () => !!look && look.face === 'drawn';
    /**
     * The head's surface point for this avatar (headPoint()), with the face's form when it has a drawn face.
     *
     * @param {string} shape Head shape.
     * @param {number} x Direction x.
     * @param {number} y Direction y.
     * @param {number} z Direction z.
     * @param {number} scale Size relative to the head.
     * @returns {number[]} [x, y, z] (m).
     */
    const headAt = (shape, x, y, z, scale = 1) => headPoint(shape, x, y, z, scale, formed());
    let pictureurl = '';
    let picture = null;
    let picturetoken = 0;
    let bodydrop = HEAD_RADIUS * DESIGNED_HEAD + NECK + BODIES.capsule.radius + BODIES.capsule.length / 2;
    let lastpose = {h: [0, STANDING_HEAD_HEIGHT, 0, 0, 0, 0, 1], l: null, r: null, g: [0, 0, 0, 0], lv: 1, rv: 1};
    // Whether setPose() came since the last update() (a live peer's pose comes every frame; the own avatar in
    // "See yourself" is posed once, in its chair).
    let posed = false;
    // The body shape drawn (BODIES key): where resting hands hang.
    let bodyshape = 'capsule';
    // The webcam fade the head's size follows (videoHeadScale()).
    let headgrow = 0;
    let lastmode = '3d';
    let glasses = null;
    // Parts that hide while the webcam (or the profile picture) shows; null when not built.
    let nose = null;
    let beardface = null;
    let beardlower = null;
    let accentcss = COLOURS.grey;
    // The head's skin colour '#rrggbb' (for a face drawn on the skin).
    let faceskin = '#c99266';
    const quaternion = new THREE.Quaternion();
    const forward = new THREE.Vector3();

    // Webcam state.
    let video = null;
    let pendingvideo = null;
    let videotexture = null;
    let fade = {from: 0, to: 0, start: 0};
    const videolisteners = [];

    // Costumes. The worn outfit: {url, layout, value (cache value), holder (THREE.Group at the neck
    // point), screen ({width, height}) or null, lights [{mesh, index}], resources} or null.
    let assets = parseAssets(opts.assets);
    let outfit = null;
    // Neck, shoulders and arms that reach the hands, and the legs (live/avatarbody-lazy), made with the first look.
    let upperbody = null;
    let lowerbody = null;
    // The steps worked out from the head's motion (stepGait()), and a walk shown in place (the designer).
    const gait = newGait();
    let walkdemo = 0;
    // The floor: given by the room (setGround()), or estimated from the head (a standing head is
    // STANDING_HEAD_HEIGHT above it); null until the first pose.
    let givenground = null;
    // On a stair: (x, z) → the height of the tread there, for each foot.
    let giventreads = null;
    let ground = null;
    // Where the head was at the last placement (a jump restarts the floor estimate).
    let lasthead = null;
    // Seated: {position [x, y, z] (the seat's top, where the hips rest), yaw, ground, table ({top, near} or null)} or
    // null, and the blend 0..1.
    let seat = null;
    let lastseat = null;
    let seatweight = 0;
    // The way of sitting now (MOTION.seatPostureAt(): {from, to, k}), set at each placement.
    let posture = null;
    // What the right hand holds (HOLDING.buildHolding()), or null, and how much the arm has it out now (0..1).
    let inhand = null;
    let inhandout = 0;
    // The ways of sitting as somebody in a skirt sits (skirtWay()), and whether this person wears one.
    const skirtways = new Map();
    const wears = (costumes) => !!look && costumes.indexOf(look.outfit) >= 0;
    const wearsSkirt = () => wears(WARDROBE.SKIRTS);
    // Watching themselves (See yourself, setSelfView()): the idle time it opened at, or NaN.
    let selfsince = NaN;
    // The small moves within a way of sitting while watching themselves (MOTION.seatSettleAt()), set at each placement.
    let settle = null;
    // Where the body's centre was placed last, and its yaw (the torso and the arms share them); seated, the legs keep
    // the seat's way (legyaw) while the chest turns a little after the head.
    let bodycentre = [0, STANDING_HEAD_HEIGHT - 0.6, 0];
    let bodyyaw = 0;
    let legyaw = 0;
    // How far the head turned by itself this frame (idle looking, a glance; radians): seated, the chest follows it too.
    let headextra = 0;
    // The body's turn from the look towards the way of travel (TRAVEL), eased.
    let travelturn = 0;
    // The follow view's facing (FOLLOW_FACE, setFaceTravel()): on, the head's smoothed motion, moving or not, how long
    // stopped (s) and the turn it holds (from the look).
    let facetravel = false;
    const follow = {vx: 0, vz: 0, x: null, z: null, moving: false, stopped: 0, turn: 0};
    // The seated chest's turn after the head (radians), eased (CHEST_TURN.ease) so a look turns it gently.
    let chestturn = 0;
    let bodylean = 0;
    // Pokes (poke()): [{part, side, push, at}] still settling, and their flinch this frame (MOTION.pokeFrame()).
    let pokes = [];
    let pokeframe = null;
    let limbclock = null;
    // Flying (setFlying()): asked for or not, the blend 0..1 and the smoothed lean and bank of the flight.
    let flying = false;
    let flyweight = 0;
    let flylean = 0;
    let flybank = 0;
    // A scripted character (mode 'npc'): no webcam, no picture; its gesture {name, start, options},
    // talking, idle motion and the point it looks at.
    const npc = opts.mode === 'npc';
    // Drawn in few pieces (avatarjoin-lazy), in a room; null: each part draws itself.
    let join = null;
    // Drawn fully however far away: one talks to them (setFull()), or hears them speak.
    let spokento = false;
    let heard = false;
    const stayFull = () => {
        if (join) {
            join.setFull(spokento || heard);
        }
    };
    const motionseed = MOTION.seedOf(seed);
    let gesture = null;
    // The gestures given up for another, or ended early, still fading: as gesture, with left (when) and over (ms).
    let leaving = [];
    // The bend of the gestures now (bentHead()): {lean (radians), centre ([x, y, z], the trunk's middle standing), base
    // ([x, z], what the feet stand under), give (radians: how much further a seated spine leans)} or null.
    let bent = null;
    // A move being played (avatarmotion MOVES) {name, start}, this frame of it, where it started
    // {x, z, yaw} and the elbow poles its (or a gesture's) hands ask for.
    let dance = null;
    let danceframe = null;
    let dancehome = null;
    // An action being played (act(): avatarmotion ACTIONS) {name, start, options, stopat?, pushed?} and this frame of
    // it; the one it replaced, giving way to it until a time (ACT_BLEND_MS) {name, start, options, stopat?, until}.
    let action = null;
    let actframe = null;
    let lastaction = null;
    let armpoles = [null, null];
    // Things held (setHolding()): per hand the room point it holds (or null), the last one (a hand letting go goes back
    // from there) and the blend 0..1.
    const holds = [0, 1].map(() => ({point: null, last: null, weight: 0}));
    // Held objects read each frame (setHeldObjects(): See yourself), [{key, object, half}]; empty when the hands are
    // given points instead (setHolding(): the live layer).
    let heldobjects = [];
    // Whether every thing held is thin (heldItems()): the hands pinch it, not close round it.
    let holdthin = false;
    const heldat = new THREE.Vector3();
    // A raised hand (raiseHand()): held up or not, which hand, when that last changed and how far up it was then.
    let raise = {on: false, side: 1, changed: -Infinity, from: 0};
    // Idle life: the person's own idle clock (breathing out of step with everyone else), the fidget being done
    // now (fidgetFrame(), or null), when the real head last turned (idle looking waits until it has been still
    // for HEAD_STILL_MS), the rotation it turned to, a point to glance at (setGlance()) and the room's points of
    // attention (setAttention()).
    const iclock = MOTION.idleClock(motionseed);
    let idleframe = null;
    // A fidget letting go because something real began ({pick, since} or null), when (idle clock) the last such thing
    // ended (no fidget that began before it is shown), and when the voice was last heard (ms).
    let fidgetheld = null;
    let fidgetfree = -Infinity;
    let spokeat = -Infinity;
    // Where the eyes look ([x, y] -1..1, canvas right and down): wanted now, drawn last and when.
    let gaze = [0, 0];
    let gazeshown = [0, 0];
    let gazedrawnat = -Infinity;
    let headmoved = -Infinity;
    let headanchor = null;
    let glance = null;
    let attention = [];
    // The top of the head (with its hat) where the pose put it last, in the group's frame, or null.
    let crownpoint = null;
    let talking = false;
    // The talking hand's blend (talkAmount()): when talking last started or stopped, and how far it was then.
    let talk = {changed: -Infinity, from: 0};
    let idling = npc;
    let lookpoint = null;
    // The look's own blend (lookNow()): when it was last let go or taken up again, how far it was, and the last point.
    let lookease = {at: -Infinity, from: 0, point: null};
    // A designed avatar's torso (live/avatarbody-lazy): shoulders, waist and a flared hem instead of the capsule.
    let torso = null;
    // The worn model hat: {url, top (m above the head centre, before fit), fit} or null.
    let modelhat = null;
    // A hat of the headwear module: {top (m above the head centre, fitted)} or null.
    let builthat = null;
    // The costume made in parts that is worn (avatarwardrobe's dressing) or null.
    let garment = null;
    // The accessories (live/avataraccessory-lazy: neckwear, pins, earrings, bracelets, anklets) or null.
    let accessories = null;
    // Costume URLs that are being loaded by this avatar (so a finished load re-dresses it once).
    const waiting = new Set();
    const pending = [];
    const loader = opts.loader || null;
    const report = (error) => {
        if (typeof opts.onError === 'function') {
            try {
                opts.onError(error);
            } catch (ignored) {
                // The caller's logger failed; nothing else to do.
            }
        }
    };
    const outfitholder = new THREE.Group();
    outfitholder.name = 'outfit';
    outfitholder.rotation.order = 'YXZ';
    group.add(outfitholder);

    const drawLabel = () => {
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return;
        }
        // Name, shrunk to fit, a long one on two lines; the plate is only as wide as the name, centred, so names side by
        // side across a room do not run into each other.
        const space = CANVAS_WIDTH - 48;
        const width = (text, size) => {
            ctx.font = `600 ${size}px sans-serif`;
            return ctx.measureText(text).width;
        };
        const {lines, size} = nameLines(name, width, space);
        const high = lines.length > 1 ? CANVAS_TWO_LINES : CANVAS_HEIGHT;
        if (canvas.height !== high * CANVAS_PIXELS) {
            // The picture's size on the graphics card is fixed once drawn: a new one is made for the new height.
            canvas.height = high * CANVAS_PIXELS;
            texture.dispose();
            labeltall = LABEL_TALL * high / CANVAS_HEIGHT;
            sizeLabel();
            placeMarks();
            placeRing();
        }
        // Drawn in CANVAS_WIDTH × CANVAS_HEIGHT units on a canvas CANVAS_PIXELS times as sharp.
        ctx.setTransform(CANVAS_PIXELS, 0, 0, CANVAS_PIXELS, 0, 0);
        ctx.clearRect(0, 0, CANVAS_WIDTH, high);
        const widest = Math.max(...lines.map((line) => width(line, size)));
        const plate = Math.min(CANVAS_WIDTH, 42 + Math.min(space, widest) + 18);
        const left = (CANVAS_WIDTH - plate) / 2;
        ctx.fillStyle = 'rgba(20, 24, 28, 0.8)';
        roundRect(ctx, left, 4, plate, high - 8, 14);
        ctx.fill();
        // Microphone dot.
        ctx.fillStyle = MIC_COLOURS[micstate] || MIC_COLOURS.off;
        ctx.beginPath();
        ctx.arc(left + 24, high / 2, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => {
            ctx.fillText(line, left + 42, high / 2 + 1 + (i - (lines.length - 1) / 2) * size * 1.15, space);
        });
        texture.needsUpdate = true;
    };

    /**
     * Canvas pixel of a point of the head.
     *
     * @param {number} x Across the face (m).
     * @param {number} y Height (m).
     * @returns {number[]} [px, py]
     */
    const facePixel = (x, y) => [
        (0.5 + x / SCREEN_WIDTH) * FACE_WIDTH,
        (0.5 - (y - SCREEN_Y) / SCREEN_HEIGHT) * FACE_HEIGHT,
    ];

    /**
     * The face screen's glass and bezel: a rounded rectangle of coloured glass, brighter towards the
     * top, in a heavy grey bezel with an edge line, filling the face canvas.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {Object} screen A SCREENS entry.
     */
    const drawGlass = (ctx, screen) => {
        const b = SCREEN_BEZEL_WIDTH;
        ctx.fillStyle = SCREEN_BEZEL[1];
        roundRect(ctx, 0, 0, FACE_WIDTH, FACE_HEIGHT, SCREEN_CORNER);
        ctx.fill();
        ctx.fillStyle = SCREEN_BEZEL[0];
        roundRect(ctx, 1.5, 1.5, FACE_WIDTH - 3, FACE_HEIGHT - 3, SCREEN_CORNER - 1.5);
        ctx.fill();
        ctx.fillStyle = SCREEN_BEZEL[1];
        roundRect(ctx, b - 1.5, b - 1.5, FACE_WIDTH - 2 * b + 3, FACE_HEIGHT - 2 * b + 3, SCREEN_CORNER - b + 1.5);
        ctx.fill();
        const glass = typeof ctx.createLinearGradient === 'function' ? ctx.createLinearGradient(0, b, 0, FACE_HEIGHT - b) : null;
        if (glass) {
            glass.addColorStop(0, screen.glass[0]);
            glass.addColorStop(1, screen.glass[1]);
        }
        ctx.fillStyle = glass || screen.glass[1];
        roundRect(ctx, b, b, FACE_WIDTH - 2 * b, FACE_HEIGHT - 2 * b, SCREEN_CORNER - b);
        ctx.fill();
    };

    // The features at LED resolution: drawn on the face canvas, taken down to one pixel per LED, then
    // shown again in blocks on the glass, with a faint grid between the LEDs.
    const ledcanvas = makeCanvas(Math.ceil(FACE_WIDTH / SCREEN_PIXEL), Math.ceil(FACE_HEIGHT / SCREEN_PIXEL));

    /**
     * Put what is drawn on the face canvas onto the screen as display graphics: the glass and bezel
     * under it, the drawing in LED pixels, and the LED grid.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context (holding the features on a clear canvas).
     * @param {Object} screen A SCREENS entry.
     */
    const showOnScreen = (ctx, screen) => {
        const led = ledcanvas.getContext('2d');
        if (!led || typeof ctx.drawImage !== 'function') {
            return;
        }
        led.clearRect(0, 0, ledcanvas.width, ledcanvas.height);
        led.imageSmoothingEnabled = true;
        led.drawImage(facecanvas, 0, 0, ledcanvas.width, ledcanvas.height);
        // Keep nothing outside the screen's rounded corners, then cover the sharp drawing with the glass.
        ctx.save();
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, 0, 0, FACE_WIDTH, FACE_HEIGHT, SCREEN_CORNER);
        ctx.fill();
        ctx.restore();
        drawGlass(ctx, screen);
        const b = SCREEN_BEZEL_WIDTH;
        ctx.save();
        roundRect(ctx, b, b, FACE_WIDTH - 2 * b, FACE_HEIGHT - 2 * b, SCREEN_CORNER - b);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(ledcanvas, 0, 0, ledcanvas.width, ledcanvas.height, 0, 0,
            ledcanvas.width * SCREEN_PIXEL, ledcanvas.height * SCREEN_PIXEL);
        ctx.strokeStyle = screen.glass[0];
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let x = SCREEN_PIXEL; x < FACE_WIDTH; x += SCREEN_PIXEL) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, FACE_HEIGHT);
        }
        for (let y = SCREEN_PIXEL; y < FACE_HEIGHT; y += SCREEN_PIXEL) {
            ctx.moveTo(0, y);
            ctx.lineTo(FACE_WIDTH, y);
        }
        ctx.stroke();
        ctx.restore();
    };

    /**
     * Draw the designed face: skin details, stubble, eyes, brows (a nose when drawn on the skin) and a
     * mouth; the face module draws what it knows, this builder the first version's styles.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {Object} style The appearance.
     * @param {boolean} drawn On the skin (false: for the screen).
     * @param {Object} inks FACE_INKS entry.
     */
    const drawFeatures = (ctx, style, drawn, inks) => {
        const placed = faceHeights(style);
        const env = {px: facePixel, eye: {x: EYE_X, y: placed.EYE_Y}, noseY: placed.NOSE_Y, mouthY: placed.MOUTH_Y,
            gaze: gazeshown,
            feature: FEATURE, drawn: drawn, inks: inks, skin: faceskin,
            hair: colourHex(HAIR_COLOURS, style.haircolor) || HAIR_COLOURS.brown,
            look: style, width: FACE_WIDTH, height: FACE_HEIGHT};
        FACE.drawSkin(ctx, env);
        // Stubble is 3D when the hair module draws beards; the first version's shadow otherwise.
        if (!FACE.drawStubble(ctx, env) && style.beard === 'stubble' && !(HAIR.APPEARANCE.beard &&
                HAIR.APPEARANCE.beard.values.indexOf('stubble') >= 0)) {
            const stubble = colourHex(HAIR_COLOURS, style.haircolor);
            drawStubble(ctx, drawn ? stubble : mixHex(stubble, inks.ink, 0.4));
        }
        if (eyesclosed) {
            if (!FACE.drawClosedEyes(ctx, env)) {
                drawClosedEyes(ctx, inks);
            }
        } else if (!FACE.drawEyes(ctx, env)) {
            drawEyes(ctx, style.eyes, inks);
        }
        if (!FACE.drawBrows(ctx, env)) {
            drawBrows(ctx, style.brows, inks);
        }
        if (drawn && !FACE.drawNose(ctx, env)) {
            drawNose(ctx, style.nose);
        }
        const [mx, my] = facePixel(0, MOUTH_Y);
        if (FACE.drawMouth(ctx, env, mouthshown)) {
            return;
        }
        drawScaled(ctx, mx, my, FEATURE.mouth, () => {
            if (mouthshown > 0) {
                drawOpenMouth(ctx, mx, my, mouthshown, inks);
            } else {
                ctx.strokeStyle = inks.ink;
                ctx.lineWidth = 6;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.arc(mx, my - 14, 26, Math.PI * 0.22, Math.PI * 0.78);
                ctx.stroke();
            }
        });
    };

    const drawFace = () => {
        const ctx = facecanvas.getContext('2d');
        if (!ctx) {
            return;
        }
        ctx.clearRect(0, 0, FACE_WIDTH, FACE_HEIGHT);
        const style = look || DEFAULT_APPEARANCE;
        // A drawn face has no screen: the canvas stays clear (the material cuts it out) round the lines.
        const drawn = !!look && style.face === 'drawn';
        const screen = screenOf(style.accent);
        const inks = faceInks(drawn, style.accent);
        if (picture) {
            if (!drawn) {
                drawGlass(ctx, screen);
            }
            // Round badge, cropped to fill the circle.
            const cx = FACE_WIDTH / 2;
            const cy = FACE_HEIGHT / 2;
            const radius = FACE_HEIGHT * 0.45;
            const iw = picture.naturalWidth || picture.width || 1;
            const ih = picture.naturalHeight || picture.height || 1;
            const side = Math.min(iw, ih);
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            try {
                ctx.drawImage(picture, (iw - side) / 2, (ih - side) / 2, side, side, cx - radius, cy - radius,
                    radius * 2, radius * 2);
            } catch (error) {
                // A picture that cannot be drawn leaves the badge empty.
            }
            ctx.restore();
            ctx.strokeStyle = accentcss;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            drawFeatures(ctx, style, drawn, inks);
            if (!drawn) {
                showOnScreen(ctx, screen);
            }
        }
        const lit = drawn && !picture;
        if (lit) {
            // The skin's glow (skinMaterial()): its tone mixed with SKIN_GLOW, stronger on lighter skin. The glow is
            // multiplied by the face's own colours (emissiveMap), so it is tinted to give the head's glow where the
            // face is skin-coloured: untinted, the skin round the features glowed less than the head round the face,
            // patches round the eyes on dark skin (2026-12-15).
            const glow = new THREE.Color(mixHex(faceskin, SKIN_GLOW, 0.4));
            const base = new THREE.Color(faceskin);
            facelit.emissive.setRGB(glow.r / Math.max(0.02, base.r), glow.g / Math.max(0.02, base.g),
                glow.b / Math.max(0.02, base.b));
            facelit.emissiveIntensity = 0.04 + 0.18 * lightness(faceskin);
        }
        if (facescreen.material !== (lit ? facelit : facematerial)) {
            facescreen.material = lit ? facelit : facematerial;
        }
        fitFace();
        facetexture.needsUpdate = true;
    };

    /**
     * Draw the eyes shut, for a blink: a short curved lid line where each eye is.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {Object} inks FACE_INKS entry.
     */
    function drawClosedEyes(ctx, inks) {
        ctx.strokeStyle = inks.ink;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        [-EYE_X, EYE_X].forEach((x) => {
            const [px, py] = facePixel(x, EYE_Y);
            drawScaled(ctx, px, py, FEATURE.eye, () => {
                ctx.beginPath();
                ctx.moveTo(px - 13, py);
                ctx.quadraticCurveTo(px, py + 6, px + 13, py);
                ctx.stroke();
            });
        });
    }

    /**
     * Draw the mouth open while the person speaks: a rounded opening that grows with the voice.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {number} mx Mouth centre x on the canvas.
     * @param {number} my Mouth centre y on the canvas.
     * @param {number} open 0..1
     * @param {Object} inks FACE_INKS entry.
     */
    function drawOpenMouth(ctx, mx, my, open, inks) {
        const rx = 15 + 7 * open;
        const ry = 3 + 10 * open;
        ctx.beginPath();
        ctx.ellipse(mx, my + 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = inks.dark;
        ctx.fill();
        ctx.strokeStyle = inks.ink;
        ctx.lineWidth = 5;
        ctx.stroke();
    }

    // Face life: a blink every BLINK_MIN..BLINK_MAX ms and a mouth that follows the voice. The face
    // canvas is drawn again only when the eyes open or close, and at most MOUTH_FRAME_MS apart while
    // the mouth moves. Driven from the face screen's own render, so a face nobody sees costs nothing.
    const nextBlink = (at) => at + BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN);
    const animateFace = (at) => {
        if (disposed || picture) {
            return;
        }
        if (!blinkat) {
            blinkat = nextBlink(at);
        }
        if (at >= blinkat + BLINK_MS) {
            blinkat = nextBlink(at);
        }
        // With reduced motion it does not blink: a page that keeps still draws a picture only when something changes, and
        // one drawn in the middle of a blink stayed, the eyes shut.
        const closed = at >= blinkat && !reducedMotion();
        let redraw = closed !== eyesclosed;
        eyesclosed = closed;
        // The eyes follow where they look, in steps, at most every EYE_FRAME_MS.
        const want = gaze.map((g) => Math.round(g / EYE_STEP) * EYE_STEP);
        if ((want[0] !== gazeshown[0] || want[1] !== gazeshown[1]) && (redraw || at - gazedrawnat >= EYE_FRAME_MS)) {
            gazeshown = want;
            gazedrawnat = at;
            redraw = true;
        }
        const open = mouthlevel > MOUTH_QUIET
            ? Math.ceil(Math.min(1, (mouthlevel - MOUTH_QUIET) / MOUTH_SPAN) * MOUTH_STEPS) / MOUTH_STEPS : 0;
        if (open !== mouthshown && (redraw || at - mouthdrawnat >= MOUTH_FRAME_MS)) {
            mouthshown = open;
            mouthdrawnat = at;
            redraw = true;
            // A beard's chin goes down with the jaw (its morph target, avatarhair buildBeard()).
            // Facial hair worn together may be a group of meshes (one per material).
            [beardface, beardlower].forEach((part) => part && part.traverse((mesh) => {
                if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length) {
                    mesh.morphTargetInfluences[0] = open;
                }
            }));
        }
        if (redraw) {
            drawFace();
        }
    };
    // Where whoever looks at this avatar stands ([x, y, z], the avatar group's frame): the camera its face was last drawn
    // for. Each viewer's own page knows only its own, so everyone sees a wave made at them.
    let viewer = null;
    const seenFrom = (camera) => {
        if (camera && camera.matrixWorld) {
            viewer = group.worldToLocal(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld)).toArray();
        }
    };
    facescreen.onBeforeRender = (renderer, scene, camera) => {
        seenFrom(camera);
        animateFace(now());
    };
    videoscreen.onBeforeRender = (renderer, scene, camera) => seenFrom(camera);

    /**
     * Draw the eyes of the designed face.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {string} style dots (the first version's), round, almond or sleepy.
     * @param {Object} inks FACE_INKS entry.
     */
    function drawEyes(ctx, style, inks) {
        [-EYE_X, EYE_X].forEach((x) => {
            const [px, py] = facePixel(x, EYE_Y);
            // -1 for the eye on the left of the canvas, 1 for the right one.
            const side = x < 0 ? -1 : 1;
            ctx.save();
            ctx.translate(px, py);
            ctx.scale(FEATURE.eye, FEATURE.eye);
            ctx.translate(-px, -py);
            ctx.fillStyle = style === 'dots' ? inks.ink : inks.light;
            ctx.beginPath();
            if (style === 'round') {
                ctx.arc(px, py, 13, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = inks.dark;
                ctx.beginPath();
                ctx.arc(px, py + 1, 6.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = inks.light;
                ctx.beginPath();
                ctx.arc(px + 2.5, py - 2, 2.2, 0, Math.PI * 2);
                ctx.fill();
            } else if (style === 'almond') {
                // Outer corners a little up.
                ctx.ellipse(px, py, 15, 8, -side * 0.2, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = inks.dark;
                ctx.beginPath();
                ctx.arc(px, py, 5.5, 0, Math.PI * 2);
                ctx.fill();
            } else if (style === 'sleepy') {
                // The lower half of the eye under a straight lid.
                ctx.ellipse(px, py + 2, 13, 9, 0, 0, Math.PI);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = inks.ink;
                ctx.lineWidth = 4;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(px - 14, py + 2);
                ctx.lineTo(px + 14, py + 2);
                ctx.stroke();
            } else {
                ctx.ellipse(px, py, 10, 13, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        });
    }

    /**
     * Draw the brows of the designed face.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {string} style none, thin, thick or arched.
     * @param {Object} inks FACE_INKS entry.
     */
    function drawBrows(ctx, style, inks) {
        if (style !== 'thin' && style !== 'thick' && style !== 'arched') {
            return;
        }
        ctx.strokeStyle = inks.ink;
        ctx.lineCap = 'round';
        ctx.lineWidth = BROW_WIDTHS[style] || BROW_WIDTHS.arched;
        [-EYE_X, EYE_X].forEach((x) => {
            const [px, py] = facePixel(x, EYE_Y);
            const side = x < 0 ? -1 : 1;
            const y = py - 20;
            const inner = px - side * 13;
            const outer = px + side * 14;
            drawScaled(ctx, px, py, FEATURE.eye, () => {
                ctx.beginPath();
                if (style === 'arched') {
                    ctx.moveTo(inner, y + 3);
                    ctx.quadraticCurveTo(px + side * 2, y - 7, outer, y + 4);
                } else {
                    ctx.moveTo(inner, y + 1);
                    ctx.lineTo(outer, y - 1);
                }
                ctx.stroke();
            });
        });
    }

    /**
     * Draw the nose of a face drawn on the skin: a soft line in a shade of the skin.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {string} style none, small, round or pointed.
     */
    function drawNose(ctx, style) {
        if (style !== 'small' && style !== 'round' && style !== 'pointed') {
            return;
        }
        const [nx, ny] = facePixel(0, NOSE_Y);
        ctx.strokeStyle = mixHex(faceskin, '#000000', 0.35);
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        drawScaled(ctx, nx, ny, FEATURE.nose, () => {
            ctx.beginPath();
            if (style === 'round') {
                ctx.arc(nx, ny, 8, Math.PI * 0.1, Math.PI * 0.9);
            } else if (style === 'pointed') {
                ctx.moveTo(nx - 2, ny - 14);
                ctx.lineTo(nx + 7, ny + 4);
                ctx.lineTo(nx - 3, ny + 5);
            } else {
                ctx.arc(nx, ny, 5, Math.PI * 0.15, Math.PI * 0.85);
            }
            ctx.stroke();
        });
    }

    /**
     * Draw stubble on the lower face: a soft shadow along the jaw and the lower cheeks, in a tint of
     * the hair colour that shows on the screen.
     *
     * The shadow is one smooth elliptical radial gradient (STUBBLE_STOPS: clear in the middle, where
     * the mouth is, then a soft band round it), so it has no rings and never covers the mouth. It
     * stays inside the screen and below the nose; without canvas gradients no stubble is drawn.
     *
     * @param {CanvasRenderingContext2D} ctx Face canvas context.
     * @param {string} colour Colour '#rrggbb' of the shadow.
     */
    function drawStubble(ctx, colour) {
        if (typeof ctx.createRadialGradient !== 'function') {
            return;
        }
        const [mx, my] = facePixel(0, MOUTH_Y);
        const top = facePixel(0, NOSE_Y)[1] + 4;
        const band = stubbleBand(mx, my);
        ctx.save();
        roundRect(ctx, 0, 0, FACE_WIDTH, FACE_HEIGHT, 26);
        ctx.clip();
        ctx.beginPath();
        ctx.rect(0, top, FACE_WIDTH, FACE_HEIGHT - top);
        ctx.clip();
        // A circle gradient squashed into the ellipse of the band.
        ctx.translate(band.cx, band.cy);
        ctx.scale(1, band.ry / band.rx);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, band.rx);
        if (gradient && typeof gradient.addColorStop === 'function') {
            STUBBLE_STOPS.forEach(([at, alpha]) => gradient.addColorStop(at, rgba(colour, alpha)));
            ctx.fillStyle = gradient;
            ctx.fillRect(-band.rx, -band.rx, band.rx * 2, band.rx * 2);
        }
        ctx.restore();
    }

    /**
     * Face screen geometry: a plane bent round the head (round, oval and heart) or flat in front of
     * it (square), facing -Z, with u running to the right of someone who looks at the face.
     *
     * @param {string} shape Head shape.
     * @param {number} lift How far in front of the head the screen sits (m).
     * @param {boolean} bend Bent back towards the chin and the brow with the head (screenBend()); not
     *     for today's look, whose sphere head is not the designed round head.
     * @returns {Object} THREE.BufferGeometry
     */
    const screenGeometry = (shape, lift, bend = true) => {
        const frame = screenFrame(shape);
        // A drawn face lies on the skin: fine enough to follow the face's form.
        let columns = bend ? 30 : 8;
        if (frame.flat && !bend) {
            columns = 1;
        }
        const geometry = new THREE.PlaneGeometry(SCREEN_WIDTH, SCREEN_HEIGHT, columns, bend ? 28 : 12);
        const position = geometry.attributes.position;
        const radius = frame.c + lift;
        // The grid repeats each x down its column and each y along its row: work each out once.
        const bends = new Map();
        const arcs = new Map();
        // How far out the skull is drawn in a direction: its furthest corner of the facet there (SKULL_GRID), so the
        // face clears the facet wherever it stands out of the curved skin (no point of a facet is further out than its
        // furthest corner). Corners are shared: each worked out once.
        const corners = new Map();
        const corner = (column, row) => {
            const key = column * 1000 + row;
            if (!corners.has(key)) {
                const phi = column / SKULL_GRID[0] * 2 * Math.PI;
                const theta = row / SKULL_GRID[1] * Math.PI;
                corners.set(key, Math.hypot(...headAt(shape, -Math.cos(phi) * Math.sin(theta), Math.cos(theta),
                    Math.sin(phi) * Math.sin(theta))));
            }
            return corners.get(key);
        };
        const skinOut = (u) => {
            // The sphere's direction drawn in direction u: some shapes are not drawn straight out (the lower head
            // shorter, CHIN_SHORTER; the heart wider), so found by stepping towards it.
            let d = u;
            for (let step = 0; step < 3; step++) {
                const at = unitOf(...headAt(shape, d[0], d[1], d[2]));
                d = unitOf(d[0] + u[0] - at[0], d[1] + u[1] - at[1], d[2] + u[2] - at[2]);
            }
            const theta = Math.acos(Math.max(-1, Math.min(1, d[1])));
            const phi = (Math.atan2(d[2], -d[0]) + 2 * Math.PI) % (2 * Math.PI);
            const column = Math.floor(phi / (2 * Math.PI) * SKULL_GRID[0]);
            const row = Math.min(SKULL_GRID[1] - 1, Math.floor(theta / Math.PI * SKULL_GRID[1]));
            return Math.max(corner(column, row), corner(column + 1, row), corner(column, row + 1), corner(column + 1, row + 1));
        };
        for (let i = 0; i < position.count; i++) {
            const x = position.getX(i);
            const y = position.getY(i) + SCREEN_Y;
            if (bend && !bends.has(y)) {
                bends.set(y, screenBend(shape, y));
            }
            const k = bend ? bends.get(y) : 1;
            if (frame.flat) {
                position.setXYZ(i, -x, y, -radius * k);
            } else if (frame.a === frame.c) {
                const angle = x / radius;
                position.setXYZ(i, -radius * k * Math.sin(angle), y, -radius * k * Math.cos(angle));
            } else {
                if (!arcs.has(x)) {
                    arcs.set(x, ellipseArc(frame.a + lift, radius, x));
                }
                const [ex, ez] = arcs.get(x);
                position.setXYZ(i, -ex * k, y, ez * k);
            }
            if (bend) {
                // On the skin (its form too) and SKIN_LIFT over it, straight out from the head's middle at this height, so
                // the face keeps its height (out along the radius stretched it, 4 mm on the square head): the distance
                // out h with h² + y² the head's radius² in that direction, found in two steps.
                const py = position.getY(i);
                const px = position.getX(i);
                const pz = position.getZ(i);
                const flat = Math.hypot(px, pz) || 1;
                let h = flat;
                for (let step = 0; step < 2; step++) {
                    const u = unitOf(px / flat * h, py, pz / flat * h);
                    const r = skinOut(u) + SKIN_LIFT + lift;
                    h = Math.sqrt(Math.max(1e-6, r * r - py * py));
                }
                // Then further out where the steps left it short of a facet (by a fraction of a millimetre): straight out
                // at its height, or along the radius where that cannot reach (the top and the bottom of the head).
                let u = unitOf(px / flat * h, py, pz / flat * h);
                let least = skinOut(u) + SKIN_LIFT + lift;
                for (let step = 0; step < 4 && Math.hypot(h, py) < least && least > Math.abs(py); step++) {
                    h = Math.sqrt(least * least - py * py) + 0.0001;
                    u = unitOf(px / flat * h, py, pz / flat * h);
                    least = skinOut(u) + SKIN_LIFT + lift;
                }
                if (Math.hypot(h, py) < least) {
                    position.setXYZ(i, u[0] * least, u[1] * least, u[2] * least);
                } else {
                    position.setXYZ(i, px / flat * h, py, pz / flat * h);
                }
            }
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    };

    /**
     * A piece of a unit sphere shaped to the head.
     *
     * Options: w and h (sphere segments, default 16 and 6), and flare and tilt (see shapeToHead()).
     *
     * @param {number} scale Size relative to the head.
     * @param {string} shape Head shape.
     * @param {number} phistart Sphere phi start (the front of the head, -Z, is phi 1.5 pi).
     * @param {number} philength Sphere phi length.
     * @param {number} thetastart Sphere theta start (0 is the crown).
     * @param {number} thetalength Sphere theta length.
     * @param {Object} options {w, h, flare, tilt}
     * @returns {Object} THREE.BufferGeometry
     */
    const headPiece = (scale, shape, phistart, philength, thetastart, thetalength, options = {}) => bg(shapeToHead(
        new THREE.SphereGeometry(1, options.w || 16, options.h || 6, phistart, philength, thetastart, thetalength),
        scale, shape, {...options, form: formed()}));

    /**
     * Move a geometry into place (it is changed and returned).
     *
     * @param {Object} geometry THREE.BufferGeometry
     * @param {number[]} position [x, y, z]
     * @param {Object|null} turn THREE.Quaternion, or null.
     * @param {number[]} scale [x, y, z]
     * @returns {Object} The same geometry.
     */
    const placeGeometry = (geometry, position, turn, scale = [1, 1, 1]) => geometry.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(position[0], position[1], position[2]), turn || new THREE.Quaternion(),
        new THREE.Vector3(scale[0], scale[1], scale[2])));

    /**
     * The turn that points one direction along another.
     *
     * @param {number[]} from Direction [x, y, z].
     * @param {number[]} to Direction [x, y, z].
     * @returns {Object} THREE.Quaternion
     */
    const turnTo = (from, to) => new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(from[0], from[1], from[2]).normalize(), new THREE.Vector3(to[0], to[1], to[2]).normalize());

    /**
     * One geometry made of several (positions, normals and indices), so many small parts cost one
     * draw call. The parts are disposed.
     *
     * @param {Object[]} parts Indexed THREE.BufferGeometry objects, already in place.
     * @returns {Object} THREE.BufferGeometry
     */
    const mergeGeometries = (parts) => {
        let vertices = 0;
        let indices = 0;
        parts.forEach((part) => {
            vertices += part.attributes.position.count;
            indices += part.index ? part.index.count : part.attributes.position.count;
        });
        const positions = new Float32Array(vertices * 3);
        const normals = new Float32Array(vertices * 3);
        const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
        let v = 0;
        let i = 0;
        parts.forEach((part) => {
            const count = part.attributes.position.count;
            for (let k = 0; k < count; k++) {
                positions[(v + k) * 3] = part.attributes.position.getX(k);
                positions[(v + k) * 3 + 1] = part.attributes.position.getY(k);
                positions[(v + k) * 3 + 2] = part.attributes.position.getZ(k);
                normals[(v + k) * 3] = part.attributes.normal.getX(k);
                normals[(v + k) * 3 + 1] = part.attributes.normal.getY(k);
                normals[(v + k) * 3 + 2] = part.attributes.normal.getZ(k);
            }
            if (part.index) {
                for (let k = 0; k < part.index.count; k++) {
                    index[i++] = part.index.getX(k) + v;
                }
            } else {
                for (let k = 0; k < count; k++) {
                    index[i++] = v + k;
                }
            }
            v += count;
            part.dispose();
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.computeBoundingSphere();
        return bg(geometry);
    };

    /**
     * A geometry from a grid of points: rows of columns, each row joined to the next.
     *
     * @param {number[][][]} rows Rows of [x, y, z] points, all of the same length.
     * @returns {Object} THREE.BufferGeometry
     */
    const gridGeometry = (rows) => {
        const columns = rows[0].length;
        const positions = new Float32Array(rows.length * columns * 3);
        const index = [];
        rows.forEach((row, r) => {
            row.forEach((point, c) => {
                positions.set(point, (r * columns + c) * 3);
                if (r > 0 && c > 0) {
                    const a = (r - 1) * columns + c - 1;
                    const b = (r - 1) * columns + c;
                    const d = r * columns + c - 1;
                    const e = r * columns + c;
                    index.push(a, d, b, b, d, e);
                }
            });
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return bg(geometry);
    };

    /**
     * The back of long hair: a curved, thick shell that lies against the back of the head and
     * hangs to the shoulders, a little fuller at the bottom, with a soft rounded lower edge that is
     * longest in the middle. Its thickness runs out at the two side edges, so it is closed all round
     * except at the top, which is tucked under the sides of the hair.
     *
     * @param {string} shape Head shape.
     * @returns {Object} THREE.BufferGeometry
     */
    const hairFall = (shape) => {
        const ext = headExtent(shape);
        // Half the angle round the back (0 is straight behind), columns across and rows down.
        const span = Math.PI * 0.6;
        const columns = 12;
        const down = 5;
        const top = -0.02;
        const bottom = -0.21;
        const thick = 0.02;
        const roll = [0.25, 0.5, 0.75].map((t) => t * Math.PI);
        const point = (u, t, offset, sag) => {
            const angle = (u * 2 - 1) * span;
            const grow = 0.98 + 0.16 * t;
            const a = ext.side * grow + offset;
            const c = ext.back * grow + offset;
            // Longest in the middle of the back, rising clearly towards the sides (a rounded edge).
            const lowest = bottom + 0.1 * Math.abs(u * 2 - 1) ** 1.5;
            return [a * Math.sin(angle), top + (lowest - top) * t - sag, c * Math.cos(angle)];
        };
        const rows = [];
        const row = (fn) => {
            const list = [];
            for (let i = 0; i <= columns; i++) {
                const u = i / columns;
                list.push(fn(u, thick / 2 * Math.sqrt(Math.sin(Math.PI * u))));
            }
            rows.push(list);
        };
        // Down the outside, round the lower edge, and back up the inside.
        for (let k = 0; k <= down; k++) {
            row((u, half) => point(u, k / down, half, 0));
        }
        roll.forEach((angle) => row((u, half) => point(u, 1, half * Math.cos(angle), half * Math.sin(angle) * 0.8)));
        for (let k = down; k >= 0; k--) {
            row((u, half) => point(u, k / down, -half, 0));
        }
        return gridGeometry(rows);
    };

    /**
     * The geometry kit the face, hair and headwear modules build with: three.js, this avatar's
     * resource lists (bg() and bm() keep a geometry or material until the next appearance) and the
     * head helpers, so their parts follow every head shape.
     *
     * @returns {Object}
     */
    const kit = () => ({
        THREE: THREE, bg: bg, bm: bm, headPiece: headPiece, headPoint: headAt, headExtent: headExtent,
        screenFrame: screenFrame, placeGeometry: placeGeometry, turnTo: turnTo, mergeGeometries: mergeGeometries,
        gridGeometry: gridGeometry, hairFall: hairFall, shellScale: shellScale, earCutBottom: earCutBottom,
        bt: (texture) => keep(built.textures, texture),
        hairCoversEars: hairCoversEars,
        torsoRadius: (y) => torsoRadiusAt(BODIES[bodyshape] || BODIES.capsule, y),
        neckRadius: () => neckOuterRadius((BODIES[bodyshape] || BODIES.capsule).radius),
        lastGeometry: (size, base, back) => lastGeometry(THREE, size, base, back),
        mixHex: mixHex, rgba: rgba, colours: COLOURS, haircolours: HAIR_COLOURS, skintones: SKIN_TONES, skinhex: skinHex,
        colourHex: colourHex,
        consts: Object.assign({HEAD_RADIUS: HEAD_RADIUS, HEAD_HALF: HEAD_HALF, EYE_X: EYE_X, EYE_Y: EYE_Y, NOSE_Y: NOSE_Y,
            MOUSTACHE_Y: MOUSTACHE_Y, MOUTH_Y: MOUTH_Y, SCREEN_WIDTH: SCREEN_WIDTH, SCREEN_HEIGHT: SCREEN_HEIGHT,
            SCREEN_Y: SCREEN_Y, EAR_CUT: EAR_CUT, EAR_PHIS: EAR_PHIS, EAR_COLUMNS: EAR_COLUMNS, BUZZ_TAPER: BUZZ_TAPER,
            GLASSES_COLOUR: GLASSES_COLOUR, DESIGNED_HEAD: DESIGNED_HEAD,
            // The mouth's reach under its height (FACE.mouthReach()), in metres.
            MOUTH: Object.fromEntries(Object.entries(FACE.mouthReach(look)).map(([key, px]) =>
                [key, px * FEATURE.mouth * SCREEN_WIDTH / FACE_WIDTH]))}, faceHeights(look)),
        screenBend: screenBend,
    });

    /**
     * Build a hair style in a group named "hair" on the head.
     *
     * All styles are pieces of shells round the head or small parts placed on its surface, so they
     * follow the head shape and grow with the head while the webcam shows. None covers the face
     * screen (front of the head, below the hairline).
     *
     * Options: ears (the ears show: hair round the sides is cut round them) and hat (the hat worn:
     * the parts a hat would squash are left out, so the hat shows from every side).
     *
     * @param {string} style Hair style.
     * @param {string} shape Head shape.
     * @param {Object} material Hair material.
     * @param {Object} tie Material of hair ties (the accent colour).
     * @param {Object} options {ears, hat}
     * @returns {Object} THREE.Group
     */
    // One plain branch per hair style reads better than a table of fourteen small builders.
    // eslint-disable-next-line complexity
    const buildHair = (style, shape, material, tie, options = {}) => {
        if (style && style !== 'none') {
            const made = HAIR.buildHair(kit(), style, shape, {material: material, tie: tie, ears: !!options.ears,
                hat: options.hat || 'none', cover: hatCover(options.hat), look: look});
            if (made) {
                made.name = 'hair';
                headparts.add(made);
                return made;
            }
        }
        const hair = new THREE.Group();
        hair.name = 'hair';
        headparts.add(hair);
        if (style === 'none' || !style) {
            return hair;
        }
        const ears = !!options.ears;
        const hat = !!options.hat && options.hat !== 'none';
        const ext = headExtent(shape);
        const PI = Math.PI;
        const add = (geometry, mat = material) => {
            const mesh = new THREE.Mesh(geometry, mat);
            hair.add(mesh);
            return mesh;
        };
        const piece = (scale, phistart, philength, thetastart, thetalength, opts) =>
            add(headPiece(scale, shape, phistart, philength, thetastart, thetalength, opts));
        // The sides and back from the hairline down to sidesend, open at the front; when the ears
        // show, one shell whose lower edge rises in a rounded arch over each ear (earCutBottom()),
        // with the back and the sideburns below it.
        const sides = (scale, from, to, opts = {}) => {
            if (!ears || to <= EAR_CUT) {
                return piece(scale, PI * 1.8, PI * 1.4, from, to - from, opts);
            }
            const rows = Math.max(3, Math.min(opts.h || 5, 5));
            const grid = [];
            for (let r = 0; r <= rows; r++) {
                grid.push(EAR_COLUMNS.map((phi) => {
                    const offset = Math.min(...EAR_PHIS.map((ear) => Math.abs(phi - ear)));
                    const theta = from + (earCutBottom(offset, to) - from) * r / rows;
                    const st = Math.sin(theta);
                    return headAt(shape, -Math.cos(phi) * st, Math.cos(theta), Math.sin(phi) * st,
                        shellScale(scale, theta, opts.taper || null));
                }));
            }
            const mesh = add(gridGeometry(grid));
            mesh.name = 'earcut';
            return mesh;
        };
        // Crown down to the hairline, and the sides and back down to sidesend.
        const capAndSides = (scale, sidesend, opts, hairline = PI * 0.28) => {
            piece(scale, 0, PI * 2, 0, hairline, opts);
            sides(scale, hairline, sidesend, opts);
        };
        // A hanging lock from root to tip, thick at the root.
        const lock = (root, tip, rroot, rtip) => {
            const dir = [root[0] - tip[0], root[1] - tip[1], root[2] - tip[2]];
            const length = Math.hypot(dir[0], dir[1], dir[2]);
            const geometry = new THREE.CylinderGeometry(rroot, rtip, length, 8, 1);
            placeGeometry(geometry, [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2, (root[2] + tip[2]) / 2],
                turnTo([0, 1, 0], dir));
            add(bg(geometry));
            const ball = new THREE.SphereGeometry(rroot * 1.1, 8, 5);
            placeGeometry(ball, root, null);
            add(bg(ball));
        };
        // A hair tie round an axis.
        const hairTie = (point, axis, radius) => {
            const geometry = new THREE.TorusGeometry(radius, 0.006, 4, 10);
            placeGeometry(geometry, point, turnTo([0, 0, 1], axis));
            return add(bg(geometry), tie);
        };

        if (style === 'short' || style === 'long' || style === 'bun') {
            capAndSides(1.07, style === 'long' ? PI * 0.66 : PI * 0.6);
            if (style === 'long') {
                const fall = add(hairFall(shape));
                fall.name = 'fall';
            } else if (style === 'bun') {
                const bun = add(bg(new THREE.SphereGeometry(0.05, 10, 8)));
                bun.position.set(0, ext.back * 0.7, ext.back * 0.95);
            }
        } else if (style === 'buzz') {
            // Cropped: a very thin cap tight to the head with a high hairline, in a darker, duller
            // tint of the hair colour (the skin shows through cropped hair). Lower than any other
            // style, and at the back and the sides it fades into the head (taper), so its edge has
            // no rim and the outline is the head's own.
            const cropped = bm(material.clone());
            const hsl = cropped.color.getHSL({});
            cropped.color.setHSL(hsl.h, hsl.s * 0.6, hsl.l * 0.82);
            cropped.roughness = 1;
            piece(1.008, 0, PI * 2, 0, PI * 0.22, {w: 14, h: 4}).material = cropped;
            const before = hair.children.length;
            sides(1.008, PI * 0.22, PI * 0.6, {w: 14, h: 6, taper: BUZZ_TAPER});
            hair.children.slice(before).forEach((mesh) => {
                mesh.material = cropped;
            });
        } else if (style === 'curly') {
            // A close cap under clustered curls (under a hat, only the curls below it).
            capAndSides(1.04, PI * 0.62, {w: 12, h: 4});
            const curls = add(mergeGeometries(CURL_DIRECTIONS.filter((dir) => !hat || dir[1] < 0.4).map((dir) =>
                placeGeometry(new THREE.SphereGeometry(0.03, 5, 4), headAt(shape, dir[0], dir[1], dir[2], 1.02), null))));
            curls.name = 'curls';
        } else if (style === 'afro') {
            // A big round volume of low-poly clumps over a base volume round the crown, sides and
            // back, open at the face; under a hat it is flatter and has no clumps on top, and the
            // hat is drawn bigger to sit on it (HAT_FIT).
            const axes = hat ? [ext.side * 1.3, ext.top * 1.02, ext.back * 1.28] : [ext.side * 1.42, ext.top * 1.18,
                ext.back * 1.38];
            const centre = [0, 0.018, 0.012];
            const puff = (phistart, philength, thetastart, thetalength, w, h) => {
                const geometry = new THREE.SphereGeometry(1, w, h, phistart, philength, thetastart, thetalength);
                geometry.scale(axes[0], axes[1], axes[2]);
                geometry.translate(centre[0], centre[1], centre[2]);
                geometry.computeVertexNormals();
                return bg(geometry);
            };
            add(puff(0, PI * 2, 0, PI * 0.3, 12, 3));
            add(puff(PI * 1.8, PI * 1.4, PI * 0.3, PI * 0.46, 12, 5));
            const clump = (dir, reach, radius) => placeGeometry(new THREE.IcosahedronGeometry(radius, 0),
                [centre[0] + dir[0] * axes[0] * reach, centre[1] + dir[1] * axes[1] * reach,
                    centre[2] + dir[2] * axes[2] * reach], null);
            const clumps = AFRO_DIRECTIONS.filter((dir) => !hat || dir[1] < 0.15).map((dir) => clump(dir, 0.94, 0.042));
            // Round the edge of the opening at the cheeks, so it has no flat cut.
            [PI * 1.84, PI * 1.16].forEach((phi) => {
                [0.4, 0.52, 0.64].forEach((t) => {
                    const theta = PI * t;
                    clumps.push(clump([-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)],
                        0.97, 0.036));
                });
            });
            const blobs = add(mergeGeometries(clumps));
            blobs.name = 'clumps';
        } else if (style === 'ponytail') {
            capAndSides(1.06, PI * 0.58, {w: 14, h: 5});
            const root = [0, ext.top * 0.2, ext.back * 1.06];
            const tip = [0, root[1] - 0.2, root[2] + 0.06];
            lock(root, tip, 0.028, 0.01);
            hairTie([0, root[1] - 0.012, root[2] + 0.004], [0, -0.2, 0.06], 0.026);
        } else if (style === 'topknot') {
            // Under a hat the knot is left out (the hat sits where it was).
            capAndSides(1.05, PI * 0.58, {w: 14, h: 5});
            if (!hat) {
                const knot = add(bg(new THREE.SphereGeometry(0.042, 10, 8)));
                knot.name = 'knot';
                knot.position.set(0, ext.top * 1.05 + 0.028, 0);
                hairTie([0, ext.top * 1.05 + 0.002, 0], [0, 1, 0], 0.026);
            }
        } else if (style === 'pigtails') {
            capAndSides(1.06, PI * 0.6, {w: 14, h: 5});
            [-1, 1].forEach((side) => {
                // Behind the ears.
                const root = [side * ext.side * 1.04, ext.top * 0.25, ext.back * 0.55];
                const down = [side * 0.07, -0.15, 0.03];
                lock(root, [root[0] + down[0], root[1] + down[1], root[2] + down[2]], 0.024, 0.009);
                hairTie([root[0] + down[0] * 0.08, root[1] + down[1] * 0.08, root[2] + down[2] * 0.08], down, 0.024);
            });
        } else if (style === 'braids') {
            capAndSides(1.06, PI * 0.62, {w: 12, h: 4});
            const segments = [];
            [-1, 1].forEach((side) => {
                // Behind the ears.
                for (let k = 0; k < 5; k++) {
                    segments.push(placeGeometry(new THREE.SphereGeometry(0.024 - 0.0015 * k, 6, 4),
                        [side * (ext.side * 0.92 + 0.012 * k), -0.02 - 0.036 * k, ext.back * 0.5 + 0.004 * k], null,
                        [1, 1.2, 1]));
                }
                hairTie([side * (ext.side * 0.92 + 0.048), -0.02 - 0.036 * 4 - 0.022, ext.back * 0.5 + 0.016], [0, 1, 0],
                    0.012);
            });
            add(mergeGeometries(segments));
        } else if (style === 'bob') {
            // Chin length, standing out a little at the bottom, with a fringe.
            piece(1.09, 0, PI * 2, 0, PI * 0.28, {w: 16, h: 4});
            piece(1.09, PI * 1.78, PI * 1.44, PI * 0.28, PI * 0.48, {w: 16, h: 6, flare: 0.1});
            piece(1.1, PI * 1.2, PI * 0.6, PI * 0.15, PI * 0.18, {w: 8, h: 3});
        } else if (style === 'mohawk') {
            // A close strip from the forehead to the nape, and a crest of flat spikes on it (left
            // out under a hat, which would squash them).
            piece(1.03, PI * 1.45, PI * 0.1, 0, PI * 0.3, {w: 3, h: 4});
            piece(1.03, PI * 0.45, PI * 0.1, 0, PI * 0.62, {w: 3, h: 6});
            if (!hat) {
                const spikes = [];
                for (let k = 0; k < 8; k++) {
                    const angle = 0.6 - k * 2.6 / 7;
                    const dir = [0, Math.cos(angle), -Math.sin(angle)];
                    const height = 0.045 + 0.03 * Math.sin(PI * (k + 0.5) / 8);
                    const base = headAt(shape, dir[0], dir[1], dir[2], 1.02);
                    const out = height / 2 - 0.01;
                    spikes.push(placeGeometry(new THREE.ConeGeometry(0.02, height, 5, 1),
                        [base[0], base[1] + dir[1] * out, base[2] + dir[2] * out], turnTo([0, 1, 0], dir), [0.45, 1, 1.4]));
                }
                add(mergeGeometries(spikes)).name = 'spikes';
            }
        } else if (style === 'sidepart') {
            // Two halves of the crown with a step between them (the parting, moved to one side by the
            // tilt), the fuller half swept over with a fringe, and the sides as short hair.
            const tilt = 0.28;
            // Under the step, a whole crown in a darker tint, so the parting reads as a line in the
            // hair and no skin shows through the step.
            const under = bm(material.clone());
            const hsl = under.color.getHSL({});
            under.color.setHSL(hsl.h, hsl.s, hsl.l * 0.7);
            const parting = piece(1.045, 0, PI * 2, 0, PI * 0.3, {w: 12, h: 4, tilt: tilt});
            parting.material = under;
            parting.name = 'parting';
            piece(1.06, PI * 1.5, PI, 0, PI * 0.3, {w: 8, h: 5, tilt: tilt});
            piece(1.1, PI * 0.5, PI, 0, PI * 0.33, {w: 8, h: 5, tilt: tilt});
            sides(1.07, PI * 0.2, PI * 0.6);
            piece(1.11, PI * 1.2, PI * 0.3, PI * 0.18, PI * 0.14, {w: 5, h: 2, tilt: tilt});
        }
        return hair;
    };

    /**
     * Build a hat in a group named "hat" on the head.
     *
     * @param {string} style Hat style.
     * @param {string} shape Head shape.
     * @param {Object} material Hat material (the accent colour).
     * @param {number} fit How much bigger than the head's own hat it is drawn (HAT_FIT), so it sits
     *     on hair that stands out further than the hat.
     * @param {Object|null} body The body's material (a hat in the body colour), or null.
     */
    const buildHat = (style, shape, material, fit = 1, body = null) => {
        if (style && style !== 'none') {
            const made = WEAR.buildHat(kit(), style, shape, {accent: material, body: body, fit: fit});
            if (made && made.group) {
                made.group.name = 'hat';
                made.group.scale.multiplyScalar(fit);
                // Its box on the head (the head's centre the origin), for moves whose hands go near it.
                made.group.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(made.group);
                headparts.add(made.group);
                builthat = {top: (Number(made.top) || 0) * fit, box: box.isEmpty() ? null :
                    {min: box.min.toArray(), max: box.max.toArray()}};
                return;
            }
        }
        if (style !== 'cap' && style !== 'beanie' && style !== 'sunhat') {
            return;
        }
        const ext = headExtent(shape);
        const hat = new THREE.Group();
        hat.name = 'hat';
        hat.scale.setScalar(fit);
        headparts.add(hat);
        if (style === 'cap') {
            hat.add(new THREE.Mesh(headPiece(1.1, shape, 0, Math.PI * 2, 0, Math.PI * 0.36), material));
            // Brim: the front half of a thin disc.
            const brim = new THREE.Mesh(bg(new THREE.CylinderGeometry(0.085, 0.085, 0.008, 12, 1, false,
                Math.PI * 0.5, Math.PI)), material);
            brim.position.set(0, ext.top * 0.5, -ext.front * 0.82);
            brim.rotation.x = -0.12;
            hat.add(brim);
        } else if (style === 'beanie') {
            hat.add(new THREE.Mesh(headPiece(1.1, shape, 0, Math.PI * 2, 0, Math.PI * 0.36), material));
            hat.add(new THREE.Mesh(headPiece(1.14, shape, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.08), material));
            const bobble = new THREE.Mesh(bg(new THREE.SphereGeometry(0.028, 8, 6)), material);
            bobble.position.set(0, ext.top * 1.12 + 0.02, 0);
            hat.add(bobble);
        } else {
            hat.add(new THREE.Mesh(headPiece(1.13, shape, 0, Math.PI * 2, 0, Math.PI * 0.36), material));
            const brim = new THREE.Mesh(bg(new THREE.CylinderGeometry(0.25, 0.25, 0.006, 24)), material);
            brim.position.y = Math.max(0.057, ext.top * 0.475);
            hat.add(brim);
        }
    };

    const buildGlasses = (shape) => {
        const made = WEAR.buildEyewear(kit(), look.eyewear || 'classic', shape, {colour: look.eyewearcolor || '', look: look});
        if (made) {
            made.name = 'glasses';
            headparts.add(made);
            return made;
        }
        const material = bm(new THREE.MeshStandardMaterial({color: GLASSES_COLOUR, roughness: 0.4, metalness: 0.3}));
        const front = screenFrame(shape).c + 0.012;
        const frame = new THREE.Group();
        frame.name = 'glasses';
        const lens = bg(new THREE.TorusGeometry(0.026, 0.004, 4, 14));
        [-EYE_X, EYE_X].forEach((x) => {
            const rim = new THREE.Mesh(lens, material);
            rim.position.set(x, EYE_Y, -front);
            frame.add(rim);
        });
        const bridge = new THREE.Mesh(bg(new THREE.CylinderGeometry(0.003, 0.003, EYE_X * 2 - 0.052, 4)), material);
        bridge.rotation.z = Math.PI / 2;
        bridge.position.set(0, EYE_Y, -front);
        frame.add(bridge);
        const armlength = front;
        const arm = bg(new THREE.BoxGeometry(0.004, 0.004, armlength));
        [-1, 1].forEach((side) => {
            const piece = new THREE.Mesh(arm, material);
            piece.position.set(side * (EYE_X + 0.026), EYE_Y, -front + armlength / 2);
            frame.add(piece);
        });
        headparts.add(frame);
        return frame;
    };

    /**
     * Build the nose, the ears and the beard of a designed avatar (stubble is drawn on the face).
     *
     * The nose and the moustache sit on the face screen, so they hide while the webcam or the
     * profile picture shows; the goatee and the full beard sit under and round the screen's lower
     * edge and hide only while the webcam shows (applyFaceParts()).
     *
     * @param {Object} style Clean appearance.
     * @param {string} shape Head shape.
     * @param {Object} skin Skin material.
     * @param {Object} hairmaterial Hair material (beards are in the hair colour).
     */
    // eslint-disable-next-line complexity
    const buildFeatures = (style, shape, skin, hairmaterial) => {
        if (style.face !== 'drawn') {
            // The face screen is a device: no nose of skin stands on its glass.
            style = Object.assign({}, style, {nose: 'none'});
        }
        const depth = screenFrame(shape).c;
        const ext = headExtent(shape);
        // Facial hair worn together (layers.beard) is drawn as its list, even an empty one.
        const beards = layersOf(style, 'beard');
        const beard = HAIR.buildBeard(kit(), beards || style.beard, shape, {material: hairmaterial, skin: skin, look: style});
        if (beard) {
            beardface = beard.face || null;
            beardlower = beard.lower || null;
            [beardface, beardlower].forEach((part) => part && headparts.add(part));
        }
        if (beard || beards) {
            // Drawn: nothing below draws it again (the first version's beards), from the single key or the list.
            style = Object.assign({}, style, {beard: 'none'});
            if (beards) {
                const layers = Object.assign({}, style.layers);
                delete layers.beard;
                style.layers = layers;
            }
        }
        const features = FACE.buildFeatures3D(kit(), style, shape, {skin: skin});
        if (features) {
            nose = features.nose || null;
            if (nose) {
                nose.name = 'nose';
                headparts.add(nose);
            }
            if (features.ears) {
                headparts.add(features.ears);
            }
            style = Object.assign({}, style, {nose: 'none', ears: false});
        }
        if (style.nose === 'small' || style.nose === 'round' || style.nose === 'pointed') {
            let geometry;
            let out = depth + 0.004;
            if (style.nose === 'pointed') {
                geometry = new THREE.ConeGeometry(0.0075, 0.018, 8);
                // Tip forwards (-Z).
                geometry.rotateX(-Math.PI / 2);
                out = depth + 0.009;
            } else if (style.nose === 'round') {
                geometry = new THREE.SphereGeometry(0.0095, 10, 8);
                geometry.scale(1, 0.95, 0.8);
                out = depth + 0.005;
            } else {
                geometry = new THREE.SphereGeometry(0.0075, 8, 6);
                geometry.scale(1, 0.85, 1);
            }
            // The skin tone, lit softly (it glows a little in its own colour), so a small nose reads
            // as skin, not as a dark ball.
            const nosematerial = bm(new THREE.MeshStandardMaterial({color: skin.color.clone(),
                emissive: skin.color.clone(), emissiveIntensity: 0.35, roughness: 0.9, metalness: 0}));
            nose = new THREE.Mesh(bg(geometry), nosematerial);
            nose.name = 'nose';
            nose.position.set(0, NOSE_Y, -out);
            headparts.add(nose);
        }
        if (style.ears && !hairCoversEars(style.hair)) {
            const geometry = bg(new THREE.SphereGeometry(0.028, 8, 6));
            const ears = new THREE.Group();
            ears.name = 'ears';
            [-1, 1].forEach((side) => {
                const ear = new THREE.Mesh(geometry, skin);
                ear.scale.set(0.4, 1, 0.7);
                ear.position.set(side * (ext.side + 0.004), -0.008, 0.008);
                ears.add(ear);
            });
            headparts.add(ears);
        }
        if (style.beard === 'moustache' || style.beard === 'full') {
            beardface = new THREE.Group();
            beardface.name = 'beardface';
            const geometry = bg(new THREE.CapsuleGeometry(0.0055, 0.02, 2, 6));
            // A light rim round it in a pale tint of the hair colour, so that it shows on the dark
            // screen in every hair colour (black too).
            const rim = bm(new THREE.MeshBasicMaterial({color: new THREE.Color(mixHex(colourHex(HAIR_COLOURS, style.haircolor) ||
                HAIR_COLOURS.brown, '#ffffff', 0.55)), toneMapped: false}));
            [-1, 1].forEach((side) => {
                const half = new THREE.Mesh(geometry, hairmaterial);
                // Lying across the lip, the outer end a little lower.
                half.rotation.z = Math.PI / 2 - side * 0.3;
                half.position.set(side * 0.013, MOUSTACHE_Y, -(depth + 0.006));
                beardface.add(half);
                const outline = new THREE.Mesh(geometry, rim);
                outline.name = 'moustacherim';
                outline.rotation.z = half.rotation.z;
                outline.scale.set(1.45, 1.12, 0.6);
                outline.position.set(half.position.x, MOUSTACHE_Y, -(depth + 0.003));
                beardface.add(outline);
            });
            headparts.add(beardface);
        }
        if (style.beard === 'goatee' || style.beard === 'full') {
            beardlower = new THREE.Group();
            beardlower.name = 'beardlower';
            const chin = headAt(shape, 0, -0.62, -0.78);
            const size = style.beard === 'full' ? 1.2 : 1;
            const tuft = new THREE.Mesh(bg(new THREE.SphereGeometry(0.022, 8, 6)), hairmaterial);
            tuft.scale.set(0.95 * size, 1.3 * size, 0.7 * size);
            tuft.position.set(chin[0], chin[1] - 0.004, chin[2] - 0.006);
            beardlower.add(tuft);
            if (style.beard === 'full') {
                // Jaw and sideburns: a shell round the lower front of the head, behind the screen.
                beardlower.add(new THREE.Mesh(headPiece(1.04, shape, Math.PI * 0.92, Math.PI * 1.16, Math.PI * 0.52,
                    Math.PI * 0.36, {w: 14, h: 4}), hairmaterial));
            }
            headparts.add(beardlower);
        }
    };

    const buildBody = (shape, material, accent) => {
        const spec = BODIES[shape] || BODIES.capsule;
        bodyshape = BODIES[shape] ? shape : 'capsule';
        bodydrop = HEAD_RADIUS * DESIGNED_HEAD + NECK + spec.radius + spec.length / 2;
        if (torso) {
            torso.dispose();
            torso = null;
        }
        if (accent) {
            // Designed bodies: the shaped torso brings its own collar, belt and hem.
            torso = createTorso(THREE, spec, {body: material, accent: accent},
                {rings: !look});
            body.add(torso.group);
            return;
        }
        // The first version's anonymous look keeps its capsule.
        body.add(new THREE.Mesh(bg(new THREE.CapsuleGeometry(spec.radius, spec.length, 6, 16)), material));
    };

    const clearParts = () => {
        [headparts, body].forEach((parent) => {
            while (parent.children.length) {
                parent.remove(parent.children[0]);
            }
        });
        built.geometries.forEach((g) => g.dispose());
        built.materials.forEach((m) => m.dispose());
        built.textures.forEach((t) => t.dispose());
        built = {geometries: [], materials: [], textures: []};
        glasses = null;
        if (garment && garment.cloth) {
            garment.cloth.mesh.removeFromParent();
        }
        garment = null;
        nose = null;
        beardface = null;
        beardlower = null;
        modelhat = null;
    };

    // Costumes.

    /** @returns {string} The outfit model URL the look asks for, or '' (none, or a costume made in parts here). */
    const outfitUrl = () => (look && look.outfit !== 'none' && WARDROBE.COSTUMES.indexOf(look.outfit) < 0 && assets.outfit ?
        assets.outfit : '');

    /** @returns {string} The hat model URL the look asks for, or ''. */
    const hatUrl = () => (look && MODEL_HATS.indexOf(look.hat) >= 0 && assets.hat ? assets.hat : '');

    // URLs whose failure was told already.
    const reported = new Set();

    /**
     * Where a costume model is: '' (none asked for), 'loading', 'ready' or 'failed' (it did not load,
     * or it is not of a wanted layout). While it loads, the avatar is dressed again when it is there.
     *
     * @param {string} url Model URL, or ''.
     * @param {string[]} layouts The wanted layouts (costumeLayout()).
     * @returns {string}
     */
    const costumeState = (url, layouts) => {
        if (!url) {
            return '';
        }
        const entry = loadCostume(THREE, url, loader);
        if (!entry.value && !entry.failed) {
            if (!waiting.has(url)) {
                waiting.add(url);
                pending.push(entry.promise.then(() => {
                    waiting.delete(url);
                    if (!disposed && (url === outfitUrl() || url === hatUrl())) {
                        try {
                            build();
                        } catch (error) {
                            report(error);
                        }
                    }
                    return undefined;
                }));
            }
            return 'loading';
        }
        const wearable = entry.value && layouts.indexOf(costumeLayout(entry.value.extras, entry.value.lowest)) >= 0;
        if (!wearable) {
            if (!reported.has(url)) {
                reported.add(url);
                report(entry.error || new Error('The costume cannot be worn here: ' + url));
            }
            return 'failed';
        }
        return 'ready';
    };

    /**
     * Give the materials of a costume named in its extras the accent colour (as copies, so the shared
     * model keeps its colours).
     *
     * @param {Object} model THREE.Object3D, a clone of a costume scene.
     * @param {string[]} names Material names (extras.tint).
     * @param {Function} keepmaterial Keeps a new material for disposal; returns it.
     */
    const tintModel = (model, names, keepmaterial) => {
        if (!names.length) {
            return;
        }
        const found = [];
        model.traverse((child) => {
            if (child.isMesh) {
                (Array.isArray(child.material) ? child.material : [child.material]).forEach((m) => found.push(m));
            }
        });
        const copies = new Map();
        selectTintMaterials(found, names).forEach((material) => {
            const copy = keepmaterial(material.clone());
            if (copy.color) {
                copy.color.set(accentcss);
            }
            copies.set(material, copy);
        });
        model.traverse((child) => {
            if (child.isMesh) {
                child.material = Array.isArray(child.material) ? child.material.map((m) => copies.get(m) || m) :
                    copies.get(child.material) || child.material;
            }
        });
    };

    /**
     * Put a model hat on the head, like the built hats: at its offset above the head centre (raised
     * for a taller head), drawn bigger over hair that stands out (fit).
     *
     * @param {Object} value Costume cache value.
     * @param {string} shape Head shape.
     * @param {number} fit HAT_FIT of the hair.
     */
    const wearHat = (value, shape, fit) => {
        const offset = value.extras.hat.offset;
        const model = value.scene.clone(true);
        tintModel(model, value.extras.tint, bm);
        model.position.set(offset[0], offset[1] + Math.max(0, headExtent(shape).top - HEAD_RADIUS), offset[2]);
        const hat = new THREE.Group();
        hat.name = 'hat';
        hat.userData.vrroomCostume = true;
        hat.scale.setScalar(fit);
        hat.add(model);
        headparts.add(hat);
        modelhat = {top: (value.top + model.position.y) * fit};
    };

    /**
     * Take the outfit off: the built body and head come back and the face screen goes back on the head.
     */
    const undress = () => {
        if (!outfit) {
            return;
        }
        while (outfitholder.children.length) {
            outfitholder.remove(outfitholder.children[0]);
        }
        outfit.resources.geometries.forEach((g) => g.dispose());
        outfit.resources.materials.forEach((m) => m.dispose());
        outfit = null;
        [facescreen, videoscreen].forEach((mesh) => {
            head.add(mesh);
            mesh.position.set(0, 0, 0);
            mesh.quaternion.identity();
        });
        facetexture.repeat.set(1, 1);
        facetexture.offset.set(0, 0);
        body.visible = true;
        head.visible = true;
    };

    /**
     * Put on the outfit the look asks for, if its model is there: a body costume in place of the
     * body, a device in place of the head and the body with the face screen on its screen.
     */
    const dress = () => {
        if (costumeState(outfitUrl(), ['body', 'device', 'standing']) !== 'ready') {
            return;
        }
        const url = outfitUrl();
        const value = loadCostume(THREE, url, loader).value;
        const extras = value.extras;
        const layout = costumeLayout(extras, value.lowest);
        const resources = {geometries: [], materials: []};
        const keepmaterial = (material) => keep(resources.materials, material);
        const model = value.scene.clone(true);
        model.name = 'costume';
        model.userData.vrroomCostume = true;
        // The neck point at the holder's origin, which follows the head.
        model.position.set(-extras.neck[0], -extras.neck[1], -extras.neck[2]);
        tintModel(model, extras.tint, keepmaterial);
        outfitholder.add(model);
        // Lamps: glowing beads with a soft halo, in the accent colour and two fixed colours.
        const lights = [];
        if (extras.lights.length) {
            const geometry = keep(resources.geometries, new THREE.SphereGeometry(LIGHT_RADIUS, 12, 8));
            const colours = [accentcss, ...LIGHT_COLOURS];
            const glow = haloTexture();
            extras.lights.forEach((position, index) => {
                const base = new THREE.Color(colours[index % colours.length]);
                const material = keepmaterial(new THREE.MeshBasicMaterial({color: base.clone(), toneMapped: false}));
                const mesh = new THREE.Mesh(geometry, material);
                mesh.name = 'costumelight';
                mesh.position.set(position[0], position[1], position[2]);
                // The halo: an additive sprite (always facing the viewer), drawn after the bead.
                const halo = new THREE.Sprite(keepmaterial(new THREE.SpriteMaterial({map: glow, color: base.clone(),
                    transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false,
                    toneMapped: false})));
                halo.name = 'costumelighthalo';
                halo.scale.set(LIGHT_HALO, LIGHT_HALO, 1);
                halo.renderOrder = 1;
                // Never picked (a sprite needs the raycaster's camera, which rays from controllers lack).
                halo.raycast = () => undefined;
                mesh.add(halo);
                model.add(mesh);
                lights.push({mesh: mesh, halo: halo, base: base, index: index});
            });
            // The pulse moves on whenever the lamps are drawn, also where nobody calls update().
            lights[0].mesh.onBeforeRender = () => pulseLights(now());
        }
        let screen = null;
        if (layout === 'device' || layout === 'standing') {
            const fit = fitScreen(extras.screen, extras.neck, FACE_WIDTH / FACE_HEIGHT, DEVICE_FACE_BAND);
            const turn = turnTo([0, 0, 1], fit.normal);
            facescreen.geometry = keep(resources.geometries, new THREE.PlaneGeometry(fit.width, fit.height));
            videoscreen.geometry = keep(resources.geometries, new THREE.PlaneGeometry(fit.width, fit.height));
            [facescreen, videoscreen].forEach((mesh, i) => {
                outfitholder.add(mesh);
                mesh.position.set(fit.position[0] + fit.normal[0] * 0.002 * i, fit.position[1] + fit.normal[1] * 0.002 * i,
                    fit.position[2] + fit.normal[2] * 0.002 * i);
                mesh.quaternion.copy(turn);
            });
            facescreen.visible = true;
            screen = {width: fit.width, height: fit.height, extras: extras};
            head.visible = false;
        }
        body.visible = false;
        outfit = {url: url, layout: layout, value: value, screen: screen, lights: lights, still: reducedMotion(),
            top: value.top - extras.neck[1], resources: resources};
        fitFace();
        pulseLights(now());
    };

    /**
     * Fit the face's picture to the screen of the device worn: the face from below the mouth up, or all of the round
     * profile picture.
     */
    function fitFace() {
        const extras = outfit && outfit.screen ? outfit.screen.extras : null;
        if (!extras) {
            return;
        }
        const {crop} = fitScreen(extras.screen, extras.neck, FACE_WIDTH / FACE_HEIGHT, picture ? [0, 1] : DEVICE_FACE_BAND);
        facetexture.repeat.set(crop.repeatx, crop.repeaty);
        facetexture.offset.set(crop.offsetx, crop.offsety);
    }

    /**
     * The soft round texture of the lamps' halos, made once per avatar (white, alpha falling off
     * from the middle; the sprite's colour tints it).
     *
     * @returns {Object} THREE.DataTexture
     */
    function haloTexture() {
        if (!halotexture) {
            const data = new Uint8Array(HALO_SIZE * HALO_SIZE * 4);
            const middle = (HALO_SIZE - 1) / 2;
            for (let y = 0; y < HALO_SIZE; y++) {
                for (let x = 0; x < HALO_SIZE; x++) {
                    const r = Math.min(1, Math.hypot(x - middle, y - middle) / middle);
                    const i = (y * HALO_SIZE + x) * 4;
                    data[i] = data[i + 1] = data[i + 2] = 255;
                    data[i + 3] = Math.round(255 * Math.pow(1 - r, 2));
                }
            }
            halotexture = keep(textures, new THREE.DataTexture(data, HALO_SIZE, HALO_SIZE, THREE.RGBAFormat));
            halotexture.magFilter = THREE.LinearFilter;
            halotexture.minFilter = THREE.LinearFilter;
            halotexture.needsUpdate = true;
        }
        return halotexture;
    }

    /**
     * Move the pulse of the costume's lamps on.
     *
     * @param {number} at Now (ms).
     */
    function pulseLights(at) {
        if (!outfit) {
            return;
        }
        outfit.lights.forEach((light) => {
            const level = lightPulse(light.index, at, outfit.still);
            light.mesh.material.color.copy(light.base).multiplyScalar(level);
            light.halo.material.opacity = 0.6 * level;
        });
    }

    /**
     * The skin: the chosen skin tone (glowing a little in a warm tint of itself, the lighter the
     * more, so light tones stay warm and do not turn grey in the rooms' cool light; rougher than
     * the body, so the highlights do not wash it out), or the body material without one.
     *
     * @param {Object} bodymaterial The body's material.
     * @returns {Object} {tone: '#rrggbb' or '', skin: material}
     */
    const skinOf = (bodymaterial) => {
        const tone = look ? skinHex(look.skin) : '';
        if (!tone) {
            return {tone: '', skin: bodymaterial};
        }
        const skin = bm(new THREE.MeshStandardMaterial({color: new THREE.Color(tone), roughness: 0.75, metalness: 0,
            emissive: new THREE.Color(mixHex(tone, SKIN_GLOW, 0.4)), emissiveIntensity: 0.04 + 0.18 * lightness(tone)}));
        return {tone: tone, skin: skin};
    };

    /**
     * The head and body of an appearance: skull, hair, hat, glasses, features and body.
     *
     * @param {string} shape The head shape.
     * @param {Object} skin The skin material.
     * @param {Object} bodymaterial The body's material.
     */
    const buildDressed = (shape, skin, bodymaterial) => {
        const doubleside = THREE.DoubleSide;
        // Under a drawn face fine enough for the face's form (the chin, the cheekbones); the first version's 20 by 14 under
        // a plate face, which has no form.
        const headgeometry = formed() ? shapeToHead(new THREE.SphereGeometry(1, ...SKULL_GRID), 1, shape, {form: true}) :
            shapeToHead(new THREE.SphereGeometry(1, 20, 14), 1, shape);
        const skull = new THREE.Mesh(bg(headgeometry), skin);
        skull.name = 'skull';
        headparts.add(skull);
        const accent = bm(new THREE.MeshStandardMaterial({color: new THREE.Color(accentcss), roughness: 0.7,
            metalness: 0, side: doubleside}));
        const hair = bm(new THREE.MeshStandardMaterial({color: new THREE.Color(colourHex(HAIR_COLOURS, look.haircolor)),
            roughness: 0.9, metalness: 0, side: doubleside}));
        // A model hat counts as a hat for the hair while it loads and once it is there; without
        // its model (none given, or it failed) the hair is as without a hat.
        const hatstate = costumeState(hatUrl(), ['hat']);
        const modelhatworn = hatstate === 'ready' || hatstate === 'loading';
        const hatworn = MODEL_HATS.indexOf(look.hat) >= 0 && !modelhatworn ? 'none' : look.hat;
        const fit = HAIR.HAT_FIT[look.hair] || HAT_FIT[look.hair] || 1;
        const cover = hatCover(hatworn);
        // A scarf or hood shows no hair; headphones and the like leave it as without a hat.
        buildHair(cover === 'full' ? 'none' : look.hair, shape, hair, accent, {ears: look.ears && !hairCoversEars(look.hair),
            hat: cover === 'band' ? 'none' : hatworn});
        builthat = null;
        buildHat(look.hat, shape, accent, fit, bodymaterial);
        if (hatstate === 'ready') {
            wearHat(loadCostume(THREE, hatUrl(), loader).value, shape, fit);
        }
        if (look.eyewear ? look.eyewear !== 'none' : look.glasses) {
            glasses = buildGlasses(shape);
        }
        // A scarf or hood covers the ears too.
        buildFeatures(cover === 'full' ? Object.assign({}, look, {ears: false}) : look, shape, skin, hair);
        buildBody(look.body, bodymaterial, accent);
        facescreen.visible = true;
    };

    /**
     * Today's look: a sphere head with a visor band on its front (-Z) and a capsule body.
     *
     * @param {Object} skin The skin material.
     */
    const buildPlain = (skin) => {
        headparts.add(new THREE.Mesh(bg(new THREE.SphereGeometry(HEAD_RADIUS, 24, 16)), skin));
        // A pale glass band, lit a little from within (never a dark band across a face).
        const visormaterial = bm(new THREE.MeshStandardMaterial({color: VISOR_COLOUR, emissive: VISOR_COLOUR,
            emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.1}));
        const visor = new THREE.Mesh(bg(new THREE.CylinderGeometry(HEAD_RADIUS * 1.02, HEAD_RADIUS * 1.02, 0.05, 24, 1,
            true, Math.PI * 0.7, Math.PI * 0.6)), visormaterial);
        visor.position.y = 0.02;
        headparts.add(visor);
        buildBody('capsule', skin, null);
        facescreen.visible = false;
    };

    // eslint-disable-next-line complexity
    const build = () => {
        undress();
        clearParts();
        const shape = look ? look.head : 'round';
        const colour = look ? new THREE.Color(colourHex(COLOURS, look.color)) :
            new THREE.Color().setHSL(hueOf(seed) / 360, 0.55, 0.55);
        accentcss = look ? colourHex(COLOURS, look.accent) : COLOURS.grey;
        const bodymaterial = bm(new THREE.MeshStandardMaterial({color: colour, roughness: 0.6, metalness: 0}));
        // The head and hands: the skin tone, or the body colour ("match", and today's look).
        const {tone, skin} = skinOf(bodymaterial);
        // The hands: the style and colour of the appearance (natural hands in the skin for today's look).
        const handstyle = HANDS.knownHandStyle(look ? look.hands : null);
        const skinhex = tone || '#' + colour.getHexString();
        faceskin = skinhex;
        const handhex = look ? colourHex(COLOURS, look.handcolor) : '';
        const useskin = !handhex;
        dressHands(handstyle, useskin ? skinhex : handhex, useskin ? skin : null, accentcss);
        if (look) {
            buildDressed(shape, skin, bodymaterial);
        } else {
            buildPlain(skin);
        }
        // The arms: sleeves in the body colour, cuffs in the accent colour (one colour for the anonymous look).
        const armaccent = look ? bm(new THREE.MeshStandardMaterial({color: new THREE.Color(accentcss), roughness: 0.7,
            metalness: 0})) : bodymaterial;
        const armmaterials = {sleeve: bodymaterial, skin: skin, accent: armaccent};
        if (!upperbody) {
            upperbody = createUpperBody(THREE, armmaterials);
            group.add(upperbody.group);
        } else {
            upperbody.setMaterials(armmaterials);
        }
        // The legs: plain trousers in a dark shade of the body colour, and shoes (one colour for
        // the anonymous look).
        const legmaterials = look ? {
            legs: bm(new THREE.MeshStandardMaterial({color: new THREE.Color(mixHex('#' + colour.getHexString(), '#23262b', 0.62)),
                roughness: 0.8, metalness: 0})),
            shoe: bm(new THREE.MeshStandardMaterial({color: new THREE.Color('#3a332e'), roughness: 0.55, metalness: 0})),
            sole: bm(new THREE.MeshStandardMaterial({color: new THREE.Color('#ece7de'), roughness: 0.8, metalness: 0})),
        } : {legs: bodymaterial, shoe: bodymaterial, sole: bodymaterial};
        if (!lowerbody) {
            lowerbody = createLowerBody(THREE, legmaterials);
            group.add(lowerbody.group);
        } else {
            lowerbody.setMaterials(legmaterials);
        }
        if (torso) {
            torso.setMaterials({hips: legmaterials.legs});
        }
        lowerbody.setShoe(null);
        // A costume made in parts on the skeleton (live/avatarwardrobe-lazy): it colours each bone and
        // adds its parts and hanging cloth.
        // A costume made here, or the plain clothes (also under a model costume, which hides them, and
        // when its model is missing or fails to load).
        garment = look ? WARDROBE.buildCostume(kit(), WARDROBE.COSTUMES.indexOf(look.outfit) >= 0 ? look.outfit : 'plain', {
            colour: '#' + colour.getHexString(), accent: accentcss,
            skin: skinhex, skinmaterial: skin, body: BODIES[bodyshape] || BODIES.capsule,
            tie: !ACC.replacesTie(look)}) : null;
        if (garment) {
            if (torso) {
                torso.setMaterials({body: garment.torso.body || bodymaterial, hips: garment.torso.hips || legmaterials.legs});
                (garment.parts || []).forEach((part) => torso.group.add(part));
            }
            upperbody.setMaterials(Object.assign({}, armmaterials, garment.arms || {}));
            lowerbody.setMaterials(Object.assign({}, legmaterials, garment.legs || {}, garment.shoe || {}));
            if (garment.shoegeometry) {
                lowerbody.setShoe(garment.shoegeometry);
            }
            if (garment.cloth) {
                group.add(garment.cloth.mesh);
            }
        }
        // Accessories (live/avataraccessory-lazy), placed each frame after the limbs.
        if (accessories) {
            accessories.remove();
        }
        accessories = look ? ACC.buildAccessories(kit(), look, {body: BODIES[bodyshape] || BODIES.capsule, shape: shape,
            accent: accentcss, torso: torso ? torso.group : null, head: headparts, root: group}) : null;
        // What the right hand holds (live/avatarholding-lazy), shown by gestureHand().
        if (inhand) {
            inhand.group.removeFromParent();
        }
        inhand = look ? HOLDING.buildHolding(kit(), look.holding, accentcss) : null;
        if (inhand) {
            hands[1].holder.add(inhand.group);
        }
        // A drawn face lies on the skin, bent with the face; the face screen is a device, a plain rounded
        // rectangle standing in front of the face, not bent to its outline.
        const bent = !!look && look.face === 'drawn';
        facescreen.geometry = bg(screenGeometry(shape, 0, bent));
        videoscreen.geometry = bg(screenGeometry(shape, 0.002, bent));
        dress();
        inert(group);
        drawFace();
        fitVideo();
        applyPose();
        applyVideoState(now());
    };

    const loadPicture = () => {
        picturetoken++;
        picture = null;
        applyFaceParts(fadeValue(fade, now()));
        const url = look && look.picture ? pictureurl : '';
        if (!url || typeof Image === 'undefined') {
            return;
        }
        const token = picturetoken;
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.decoding = 'async';
        image.onload = () => {
            if (!disposed && token === picturetoken) {
                picture = image;
                drawFace();
                applyFaceParts(fadeValue(fade, now()));
            }
        };
        // A picture that does not load leaves the designed face.
        image.onerror = () => undefined;
        image.src = url;
    };

    /**
     * Give both hands a style and colour: new meshes on the shared geometries, the shared materials
     * of the colour (or the avatar's own skin material), a cuff in the accent colour where the style
     * has one. A retired or unknown style is drawn as live/avatarhands-lazy knownHandStyle() says.
     *
     * @param {string} style Hand style (HAND_STYLES).
     * @param {string} hex Hand colour.
     * @param {Object|null} own The avatar's skin material to use as it is, or null for a shared one.
     * @param {string} accenthex Accent colour (the cuff, the ray's tint).
     */
    function dressHands(style, hex, own, accenthex) {
        const known = HANDS.knownHandStyle(style);
        hands.forEach((hand) => {
            undressHand(hand);
            const shared = [];
            let material = own;
            if (known === 'robot') {
                material = acquireHandMaterial(THREE, 'metal', hex);
                shared.push(material);
            } else if (!material) {
                material = acquireHandMaterial(THREE, 'plain', hex);
                shared.push(material);
            }
            let materiallist = material;
            if (handHasCuff(known)) {
                const cuff = acquireHandMaterial(THREE, 'cuff', accenthex);
                shared.push(cuff);
                materiallist = [material, cuff];
            }
            const mesh = new THREE.Mesh(handGeometry(THREE, known, hand.side), materiallist);
            mesh.name = hand.side === 0 ? 'lefthand' : 'righthand';
            // Far from the camera, the plainer mesh (HAND_LOD): the distance is taken as it is drawn.
            hand.near = mesh.geometry;
            hand.far = handGeometry(THREE, known, hand.side, true);
            hand.distance = 0;
            mesh.onBeforeRender = (renderer, scene, camera) => {
                lodeye.setFromMatrixPosition(camera.matrixWorld);
                hand.distance = lodeye.distanceTo(lodspot.setFromMatrixPosition(mesh.matrixWorld));
            };
            if (mesh.morphTargetInfluences) {
                mesh.morphTargetInfluences.fill(0);
            }
            hand.holder.add(mesh);
            hand.mesh = mesh;
            hand.shared = shared;
            hand.style = known;
            hand.weights = [0, 0, 0, 0];
            hand.raymaterial.color.set(mixHex(accenthex, '#ffffff', 0.6));
            hand.pulsematerial.color.set(mixHex(accenthex, '#ffffff', 0.4));
        });
    }

    /**
     * Take a hand's mesh off and give its shared materials back.
     *
     * @param {Object} hand Hand entry.
     */
    function undressHand(hand) {
        if (hand.mesh) {
            hand.holder.remove(hand.mesh);
            hand.mesh = null;
        }
        hand.shared.forEach((material) => releaseHandMaterial(material));
        hand.shared = [];
    }

    // Scratch values for holding (holdTarget(), reachHand()).
    const holdturn = new THREE.Quaternion();
    const holdfacing = new THREE.Vector3();
    const holdpalm = new THREE.Vector3();
    // Scratch for limitWrist().
    const limitwrist = new THREE.Vector3();
    const limitfore = new THREE.Vector3();
    const limitwant = new THREE.Vector3();
    const limitturn = new THREE.Quaternion();
    const minusz = new THREE.Vector3(0, 0, -1);

    // Scratch vectors for a hand's distance from the camera (dressHands()).
    const lodeye = new THREE.Vector3();
    const lodspot = new THREE.Vector3();

    // Resting hands: these two rotations hang a hand at the side (fingers down, the back outwards,
    // the thumb forwards) in the body's frame, before its yaw.
    const restturn = [-1, 1].map((sign) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, sign), new THREE.Vector3(sign, 0, 0), new THREE.Vector3(0, 1, 0))));
    // A hand lying on the lap: the back up, the fingers forwards and a little down the thigh, turned a little inwards.
    const lapturn = [-1, 1].map((sign) => new THREE.Quaternion().setFromEuler(new THREE.Euler(LAP_HAND.pitch,
        sign * LAP_HAND.turn, -sign * LAP_HAND.roll, 'YXZ')));
    const handturn = new THREE.Quaternion();
    const swingturn = new THREE.Quaternion();
    const yawturn = new THREE.Quaternion();
    const xaxis = new THREE.Vector3(1, 0, 0);
    const zaxis = new THREE.Vector3(0, 0, 1);
    const yaxis = new THREE.Vector3(0, 1, 0);

    /**
     * Put one hand where the last pose says: at its pose in an immersive mode (held and fading as
     * the interpolation says), resting beside the body for a desktop or phone peer, or hidden (a
     * costume with its own hands, a floating device, or an immersive peer without that hand). The
     * shape follows the gesture, and the pointing ray and click pulse show while it points.
     *
     * @param {Object} hand Hand entry.
     * @param {boolean} immersive The peer is in VR, MR or AR.
     * @param {number} at Now (ms).
     * @param {number} dt Seconds since the hands were last placed.
     */
    function placeHand(hand, immersive, at, dt) {
        const key = hand.side === 0 ? 'l' : 'r';
        const hold = holds[hand.side];
        // A hand reaches for a thing held over HOLD.blend, and lets go as long; never while a move plays.
        // An action holds an arm with these hands (armhold) or has the hands to itself.
        const holding = hold.point && !dance && !(action && HOLDING_ACTIONS.indexOf(action.name) < 0) ? 1 : 0;
        hold.weight = holding >= hold.weight ? Math.min(holding, hold.weight + dt / HOLD.blend) :
            Math.max(holding, hold.weight - dt / HOLD.blend);
        if (actframe && action.name === 'shove' && !heldobjects.length) {
            // A shove lets go as its frame says (the hands come off the person shoved into the push's own).
            hold.weight = Math.min(hold.weight, actframe.grip);
        }
        const visibility = Math.min(1, Math.max(0, Number(lastpose[key + 'v'])));
        if (hand.phone) {
            // Hidden unless gestureHand() shows it this frame (never on a tracked hand).
            hand.phone.visible = false;
            hand.watch.visible = false;
            hand.chain.visible = false;
        }
        const placed = positionHand(hand, immersive, at, lastpose[key], visibility);
        // A hand that just appeared, or moved between resting and tracked, takes its shape at once.
        const fresh = !hand.holder.visible || hand.immersive !== immersive;
        hand.immersive = immersive;
        hand.holder.visible = placed.shown;
        if (!placed.shown) {
            hideHandExtras(hand);
            return;
        }
        hand.mesh.scale.setScalar(placed.scale);
        if (hand.distance > HANDS.HAND_LOD.far && hand.mesh.geometry !== hand.far) {
            hand.mesh.geometry = hand.far;
        } else if (hand.distance < HANDS.HAND_LOD.near && hand.mesh.geometry !== hand.near) {
            hand.mesh.geometry = hand.near;
        }
        shapeHand(hand, placed.code, placed.amount, dt > 0 && !fresh ? 1 - Math.exp(-dt / HAND_BLEND) : 1,
            handLife(hand, immersive, dt), placed.rest);
        handRayAndPulse(hand, immersive, placed.code, placed.amount, visibility, at, dt);
    }

    /**
     * Put a hand's holder at its tracked pose (immersive) or resting beside the body, or not at all
     * (a costume with its own hands, a floating device, or an immersive peer without that hand).
     *
     * @param {Object} hand Hand entry.
     * @param {boolean} immersive The peer is in VR, MR or AR.
     * @param {number} at Now (ms).
     * @param {number[]|null} pose The hand's pose.
     * @param {number} visibility The hand's visibility (0..1).
     * @returns {Object} {shown, scale, code, amount}
     */
    function positionHand(hand, immersive, at, pose, visibility) {
        const result = {shown: false, scale: 1, code: 0, amount: 0, rest: null};
        hand.free = 0;
        const ownhands = !!(outfit && outfit.value && outfit.value.extras && outfit.value.extras.ownhands);
        const floating = !!outfit && outfit.layout === 'device';
        if (ownhands || !hand.mesh) {
            return result;
        }
        if (immersive) {
            if (Array.isArray(pose) && pose.length === 7 && visibility > 0.02) {
                const gesture = lastpose.g;
                hand.holder.position.set(pose[0], pose[1], pose[2]);
                hand.holder.quaternion.set(pose[3], pose[4], pose[5], pose[6]).normalize();
                result.shown = true;
                result.scale = 0.35 + 0.65 * visibility;
                result.code = gesture[hand.side * 2];
                result.amount = gesture[hand.side * 2 + 1];
            }
            return result;
        }
        if (!floating) {
            const spec = BODIES[bodyshape] || BODIES.capsule;
            const onlap = seatweight > 0 && posture ? lapHand(hand.side) : null;
            const rest = restingHand(lastpose.h, bodyyaw, {drop: bodydrop, radius: spec.radius, length: spec.length},
                hand.side, reducedMotion() ? NaN : idleTime(at), {centre: bodycentre,
                    swing: -FLY_ARMS_BACK * flyBlend(),
                    lap: seatweight, lean: bodylean, depth: breathDepth(), sway: reducedMotion() ? 0 : 1,
                    onlap: onlap ? onlap.position : null});
            hand.holder.position.set(rest.position[0], rest.position[1], rest.position[2]);
            yawturn.setFromAxisAngle(yaxis, bodyyaw);
            swingturn.setFromAxisAngle(xaxis, rest.swing);
            handturn.copy(swingturn).multiply(restturn[hand.side]);
            if (seatweight > 0) {
                // Seated, the hand lies where the way of sitting puts it (on the thigh, the knee, the other hand or
                // the table), palm down; turned with the legs, not the chest.
                handturn.slerp(onlap ? onlap.turn : lapturn[hand.side], Math.min(1, seatweight));
            }
            handturn.premultiply(yawturn);
            hand.holder.quaternion.copy(handturn);
            result.shown = true;
            result.rest = restFingers(hand, onlap, at);
            moveHand(hand, at, result);
        }
        return result;
    }

    const swingalong = new THREE.Vector3();
    const swingback = new THREE.Vector3();
    const swingacross = new THREE.Vector3();
    const swingwrist = new THREE.Vector3();
    const swingmatrix = new THREE.Matrix4();

    /**
     * Take a hand that hangs beside the body along in the swing of the arm of one who walks or runs: at the end of the
     * forearm, the palm to the thigh, loose in the wrist. Its share is left in hand.free (0..1).
     *
     * @param {Object} hand Hand entry (its holder placed at rest; moved).
     * @param {number} at Now (ms).
     * @returns {Object|null} {pole (where the elbow points), curl (the fingers)} or null standing, seated or flying.
     */
    function swingHand(hand, at) {
        const stride = armStride(gait, hand.side, motionseed);
        const share = stride.weight * (1 - Math.min(1, seatweight)) * (1 - flyBlend());
        hand.free = share;
        if (!(share > 0)) {
            return null;
        }
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const body = {radius: spec.radius, length: spec.length};
        const idle = bodyIdle(idleTime(at), breathDepth(), reducedMotion() ? 0 : 1);
        const arm = strideArm(stride, hand.side, body, shoulderAt(hand.side, body, {centre: bodycentre, yaw: bodyyaw,
            lean: bodylean, tilt: idle.tilt + bodyShifts().tilt, rise: idle.rise, turn: shoulderTurn(gait)}), bodyyaw);
        // The back of the hand outwards and a little forwards; the fingers go on from the forearm, behind it in its swing.
        const sign = hand.side === 0 ? -1 : 1;
        swingalong.fromArray(arm.along);
        swingback.set(sign, 0, -SWING_HAND.turned * (1 - gait.run));
        swingback.addScaledVector(swingalong, -swingback.dot(swingalong)).normalize();
        swingacross.crossVectors(swingalong, swingback).multiplyScalar(sign);
        swingalong.addScaledVector(swingacross, stride.trail).addScaledVector(swingback, -SWING_HAND.bent).normalize();
        swingback.addScaledVector(swingalong, -swingback.dot(swingalong)).normalize();
        swingalong.negate();
        swingacross.crossVectors(swingback, swingalong);
        handturn.setFromRotationMatrix(swingmatrix.makeBasis(swingacross, swingback, swingalong)).premultiply(yawturn);
        swingwrist.copy(hand.holder.position).add(handWrist(hand, false)).lerp(swingacross.fromArray(arm.wrist), share);
        hand.holder.quaternion.slerp(handturn, share);
        hand.holder.position.copy(swingwrist).sub(handWrist(hand, false));
        return {pole: arm.pole, curl: stride.curl};
    }

    /**
     * Move a hand placed at rest: with the walk, and over that with what else it does (gestureHand()).
     *
     * @param {Object} hand Hand entry (its holder placed at rest; moved).
     * @param {number} at Now (ms).
     * @param {Object} result {code, amount, rest} the hand's shape (changed).
     */
    function moveHand(hand, at, result) {
        const stride = swingHand(hand, at);
        gestureHand(hand, at, result);
        if (stride && hand.free > 0) {
            // What is left of the walk's own arm after what else the hand does.
            armpoles[hand.side] = blendPole(armpoles[hand.side] || restPole(hand.side), stride.pole, hand.free);
            if (!result.rest && result.code === GESTURE_CODES.open) {
                result.rest = {curl: stride.curl * hand.free, spread: 0};
            }
        }
    }

    // Scratch: the watch's bow (placeWatchChain()).
    const chainbow = new THREE.Vector3();

    /**
     * Lay the pocket watch's chain from the waistcoat (WATCH.chain.anchor, on the right of its buttons at the waist) to
     * the watch's bow in the hand.
     *
     * @param {Object} hand The right hand's entry.
     */
    function placeWatchChain(hand) {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const anchor = bodyPoint(bodycentre, legyaw, torsoFrame([WATCH.chain.anchor[0], WATCH.chain.anchor[1],
            -spec.radius * TORSO_DEPTH - 0.004], 0, bodylean));
        hand.holder.updateMatrix();
        chainbow.set(0, 0, WATCH.radius + 0.004 + WATCH.bow).add(hand.watch.position).applyMatrix4(hand.holder.matrix);
        placeChain(hand.chain, anchor, [chainbow.x, chainbow.y, chainbow.z]);
    }

    /**
     * Seated, a resting hand's fingers as the way of sitting lays them (curled, flat), unless the hand is busy (a move,
     * a gesture, a held thing, raised).
     *
     * @param {Object} hand Hand entry.
     * @param {Object|null} onlap lapHand(), or null standing.
     * @param {number} at Now (ms).
     * @returns {Object|null} {curl, spread} (0..1) or null.
     */
    function restFingers(hand, onlap, at) {
        const busy = dance || gesture || leaving.length > 0 || holds[hand.side].weight > 0 || raiseAmount(at) > 0;
        return onlap && !busy ? {curl: onlap.curl * seatweight, spread: onlap.spread * seatweight} : null;
    }

    const lapturns = [new THREE.Quaternion(), new THREE.Quaternion()];
    const lapeuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const lapother = new THREE.Quaternion();

    /**
     * What placing a seated hand needs (lapPlace()): the hips as the planted feet see them, and how far the hand may go.
     * Never further than the arm reaches without straightening (a straight arm's elbow stops dead as the shoulder
     * breathes): within(from, dir, t) is the furthest t along a line (from + dir t), up to the one asked for, within the
     * share of the arm's reach of the shoulder, measured with the chest turned either way as far as it goes, so a look
     * does not slide the hand.
     *
     * @param {number} side 0 left, 1 right.
     * @param {number} share LAP_REACH.lap or LAP_REACH.table.
     * @returns {Object} {hipAt(side), thick, within(from, dir, t)}
     */
    function lapFrame(side, share) {
        const sign = side === 0 ? -1 : 1;
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const body = {radius: spec.radius, length: spec.length};
        const hp = hipPoint(body);
        // The thighs as the planted feet see them: without the idle lean of a fidget.
        const lean = bodylean - (idleframe ? idleframe.lean * idleframe.weight : 0);
        const sp = shoulderPoint(body, 0);
        const shoulders = [-CHEST_TURN.most, CHEST_TURN.most].map((turn) =>
            bodyPoint(bodycentre, legyaw + turn, torsoFrame([-sign * sp[0], sp[1], 0], 0, bodylean)));
        const most = armReach() * share + LAP_REACH.wrist;
        const far = (from, dir, k) => Math.max(...shoulders.map((sh) => Math.hypot(from[0] + dir[0] * k - sh[0],
            from[1] + dir[1] * k - sh[1], from[2] + dir[2] * k - sh[2])));
        return {
            hipAt: (sd) => bodyPoint(bodycentre, legyaw, torsoFrame([(sd === 0 ? 1 : -1) * hp[0], hp[1], 0], 0, lean)),
            thick: limbThickness(spec.radius),
            within: (from, dir, t) => {
                // Back along the line to where it comes within reach (where even its start is out of reach, as asked).
                let lo = Math.min(0, t);
                let hi = t;
                if (far(from, dir, t) <= most || far(from, dir, lo) > most) {
                    return t;
                }
                for (let i = 0; i < 24; i++) {
                    const mid = (lo + hi) / 2;
                    if (far(from, dir, mid) <= most) {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                return lo;
            },
        };
    }

    /**
     * A seated hand on the table top: beyond its near edge, flat.
     *
     * @param {Object} spot The way of sitting's {x, in}.
     * @param {number} sign -1 left, 1 right.
     * @param {Function} within lapFrame()'s.
     * @returns {Object} {at, pitch, roll}
     */
    function lapOnTable(spot, sign, within) {
        const t = lastseat.table;
        const near = bodyPoint(lastseat.position, legyaw, [sign * spot.x, 0, -t.near]);
        const ahead = bodyPoint([0, 0, 0], legyaw, [0, 0, -1]);
        const k = within([near[0], t.top + 0.022, near[2]], ahead, Number(spot.in) || 0);
        return {at: [near[0] + ahead[0] * k, t.top + 0.022, near[2] + ahead[2] * k], pitch: 0, roll: Number(spot.roll) || 0};
    }

    /**
     * A seated hand palm down on the seat beside the hip, as far out as the arm reaches nearly straight.
     *
     * @param {Object} spot The way of sitting's {out, back}.
     * @param {number} side 0 left, 1 right.
     * @param {number} sign -1 left, 1 right.
     * @param {Object} lap lapFrame().
     * @returns {Object} {at, pitch, roll}
     */
    function lapOnSeat(spot, side, sign, lap) {
        const hip = lap.hipAt(side);
        const from = bodyPoint([hip[0], lastseat.position[1] + 0.022, hip[2]], legyaw, [0, 0, Number(spot.back) || 0]);
        const out = bodyPoint([0, 0, 0], legyaw, [sign, 0, 0]);
        const k = lap.within(from, out, Number(spot.out) || 0.18);
        return {at: [from[0] + out[0] * k, from[1], from[2] + out[2] * k], pitch: 0, roll: Number(spot.roll) || 0};
    }

    /**
     * A seated hand in the middle of the lap, with the other (one over the other's wrist).
     *
     * @param {Object} p The way of sitting.
     * @param {Object} spot Its {along, above, x}.
     * @param {number} sign -1 left, 1 right.
     * @param {Object} lap lapFrame().
     * @returns {Object} {at, pitch, roll}
     */
    function lapInMiddle(p, spot, sign, lap) {
        const hips = [lap.hipAt(0), lap.hipAt(1)];
        const knees = hips.map((hip, sd) => seatedKnee(hip, legyaw, sd, p.legs[sd]));
        const lift = bodyPoint([(hips[0][0] + hips[1][0]) / 2, (hips[0][1] + hips[1][1]) / 2,
            (hips[0][2] + hips[1][2]) / 2], legyaw, [sign * (0.035 + (Number(spot.x) || 0)),
            LEG.thighradius * lap.thick * 0.85 + LAP_HAND.above + (Number(spot.above) || 0) +
                (wears(WARDROBE.LAPS) ? LAP_HAND.skirt : 0), 0]);
        const dir = [0, 1, 2].map((i) => (knees[0][i] + knees[1][i] - hips[0][i] - hips[1][i]) / 2);
        const along = lap.within(lift, dir, Number(spot.along) || 0.5);
        return {at: [0, 1, 2].map((i) => lift[i] + dir[i] * along), pitch: -0.04, roll: 0.05};
    }

    /**
     * A seated hand on its thigh, from the hip towards the knee.
     *
     * @param {Object} p The way of sitting.
     * @param {Object} spot Its {along, out, roll}.
     * @param {number} side 0 left, 1 right.
     * @param {number} sign -1 left, 1 right.
     * @param {Object} lap lapFrame().
     * @returns {Object} {at, pitch, roll}
     */
    function lapOnThigh(p, spot, side, sign, lap) {
        const hip = lap.hipAt(side);
        const knee = seatedKnee(hip, legyaw, side, p.legs[side]);
        const top = bodyPoint(hip, legyaw, [sign * (Number(spot.out) || 0), LEG.thighradius * lap.thick + LAP_HAND.above +
            (wears(WARDROBE.LAPS) ? LAP_HAND.skirt : 0), 0]);
        const dir = [knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]];
        const along = lap.within(top, dir, Number(spot.along) || 0.6);
        return {at: [0, 1, 2].map((i) => top[i] + dir[i] * along), pitch: LAP_HAND.pitch, roll: Number(spot.roll) || 0};
    }

    /**
     * Where one way of sitting (MOTION.SEAT_POSTURES) puts a seated hand: on the thigh (from the hip towards the knee),
     * with the other hand on the lap, on the seat beside the hip or on the table; and its turn in the chest's frame (palm
     * down).
     *
     * @param {Object} p A way of sitting.
     * @param {number} side 0 left, 1 right.
     * @param {Object} out THREE.Quaternion for the turn.
     * @returns {Object} {position [x, y, z] (room), on (where), curl, spread (0..1, the fingers)}
     */
    function lapPlace(p, side, out) {
        const sign = side === 0 ? -1 : 1;
        const spot = p.hands[side];
        const lap = lapFrame(side, spot.on === 'table' || spot.on === 'seat' ? LAP_REACH.table : LAP_REACH.lap);
        let place;
        if (spot.on === 'table' && lastseat && lastseat.table) {
            place = lapOnTable(spot, sign, lap.within);
        } else if (spot.on === 'seat' && lastseat && lastseat.wide) {
            place = lapOnSeat(spot, side, sign, lap);
        } else if (spot.on === 'middle') {
            place = lapInMiddle(p, spot, sign, lap);
        } else {
            place = lapOnThigh(p, spot, side, sign, lap);
        }
        const at = place.at;
        const pitch = place.pitch;
        const roll = place.roll;
        lapeuler.set(pitch, sign * (Number(spot.turn) || 0), -sign * roll, 'YXZ');
        // Turned with the legs: in the chest's frame (which turns after the head), the legs' yaw less the chest's.
        out.setFromAxisAngle(yaxis, legyaw - bodyyaw).multiply(lapother.setFromEuler(lapeuler));
        const fallen = (spot.on === 'table' && !(lastseat && lastseat.table)) || (spot.on === 'seat' && !(lastseat &&
            lastseat.wide));
        return {position: at, on: fallen ? 'thigh' : spot.on, curl: Number(spot.curl) || 0, spread: Number(spot.spread) || 0};
    }

    /**
     * Where a seated hand lies now: the way of sitting's place, eased from the last one to this one; a hand going to or
     * from the table goes up over its edge.
     *
     * @param {number} side 0 left, 1 right.
     * @returns {Object} {position [x, y, z], turn (THREE.Quaternion), curl, spread (0..1, the fingers)}
     */
    function lapHand(side) {
        // Watching themselves, a hand lifts and settles now and then, and the fingers tap (MOTION.seatSettleAt()).
        const lift = settle && settle.side === side ? settle.lift : 0;
        const tap = settle && settle.side === side ? settle.tap : 0;
        if (posture.k >= 1 || posture.from === posture.to) {
            const one = lapPlace(posture.to, side, lapturns[0]);
            return {position: [one.position[0], one.position[1] + lift, one.position[2]], turn: lapturns[0],
                curl: Math.min(1, one.curl + tap), spread: one.spread * (1 - tap)};
        }
        const a = lapPlace(posture.from, side, lapturns[0]);
        const b = lapPlace(posture.to, side, lapturns[1]);
        const k = posture.k;
        // Up over the table's edge, or off the seat, on the way.
        const over = a.on !== b.on && (a.on === 'table' || b.on === 'table' || a.on === 'seat' || b.on === 'seat') ?
            Math.sin(Math.PI * k) * 0.12 : 0;
        return {position: [a.position[0] + (b.position[0] - a.position[0]) * k,
            a.position[1] + (b.position[1] - a.position[1]) * k + over + lift, a.position[2] + (b.position[2] - a.position[2]) * k],
        turn: lapturns[0].slerp(lapturns[1], k), curl: Math.min(1, a.curl + (b.curl - a.curl) * k + tap),
        spread: (a.spread + (b.spread - a.spread) * k) * (1 - tap)};
    }

    /**
     * What a gesture points at.
     *
     * @param {Object|null} g The gesture.
     * @returns {number[]|null} [x, y, z] (room), or null: no point, or one with nothing to aim at.
     */
    function pointTarget(g) {
        const target = g && needsTarget(g.name) && g.options.target;
        return Array.isArray(target) && target.length === 3 ? target : null;
    }

    /**
     * The head pose with the gestures' bend (a frame's lean and drop): the trunk and the head forwards about the hips and,
     * standing, the hips down and a little back, over the feet; the steps and the floor are still measured from the pose
     * given, so the feet stay and the knees bend. Seated only the lean, about the seat. Not for a head in a headset (the
     * person's own), nor flying, dancing or acting. Sets bent for the rest of the frame.
     *
     * @param {number[]} h Head pose [x, y, z, qx, qy, qz, qw].
     * @returns {number[]} Head pose to draw.
     */
    function bentHead(h) {
        bent = null;
        const immersive = lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar';
        const playing = immersive || dance || action || flying || flyweight > 0 ? [] : gesturesNow(now());
        const sum = {lean: 0, drop: 0};
        playing.forEach((g) => {
            const frame = MOTION.gestureFrame(g.gesture.name, g.elapsed, toldOptions(g.gesture));
            sum.lean += (Number(frame.lean) || 0) * frame.weight * g.left;
            sum.drop += (Number(frame.drop) || 0) * frame.weight * g.left;
        });
        const lean = Math.max(-BEND.lean, Math.min(BEND.lean, sum.lean));
        const drop = Math.max(0, Math.min(BEND.drop, sum.drop));
        if (!lean && !drop) {
            return h;
        }
        const sat = seatweight * seatweight * (3 - 2 * seatweight);
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const half = spec.length / 2 + spec.radius;
        quaternion.set(h[3], h[4], h[5], h[6]).normalize();
        forward.set(0, 0, -1).applyQuaternion(quaternion);
        const facing = (Math.hypot(forward.x, forward.z) > MIN_YAW_LENGTH ? Math.atan2(-forward.x, -forward.z) : yaw) + travelturn;
        // Standing: how high up the trunk's axis from the hips a point is → where it is, bent.
        const hips = [h[0], h[1] - bodydrop - half - drop, h[2]];
        const back = BEND.back * 2 * half * Math.sin(lean);
        const along = (up) => {
            const at = torsoFrame([0, up, 0], 0, lean);
            return bodyPoint(hips, facing, [at[0], at[1], at[2] + back]);
        };
        let to = along(half + bodydrop);
        let shown = lean;
        if (sat > 0 && lastseat) {
            const pivot = lastseat.position;
            const c = Math.cos(lastseat.yaw);
            const sn = Math.sin(lastseat.yaw);
            const dx = h[0] - pivot[0];
            const dz = h[2] - pivot[2];
            const ahead = dx * sn + dz * c;
            // No further than the seated spine leans: beyond it the neck would draw the hips off the seat.
            const most = SIT_LEAN + Math.min(BEND.seated, Math.abs(lean));
            const leans = Math.atan2(-ahead, Math.max(0.2, h[1] - pivot[1]));
            const more = Math.max(Math.min(0, -most - leans), Math.min(Math.max(0, most - leans), lean));
            const over = torsoFrame([dx * c - dz * sn, h[1] - pivot[1], ahead], 0, more);
            shown += (more - lean) * sat;
            const seated = bodyPoint(pivot, lastseat.yaw, over);
            to = to.map((v, i) => v + (seated[i] - v) * sat);
        }
        bent = {lean: shown, centre: along(half), base: [h[0], h[2]], give: Math.min(BEND.seated, Math.abs(lean))};
        return [to[0], to[1], to[2], h[3], h[4], h[5], h[6]];
    }

    /**
     * Give up the gesture playing now: it fades from wherever it is (LET_GO_MS; a point lowers its arm over
     * MOTION.POINT_OUT.down) under whatever comes next, never a snap.
     */
    function letGesture() {
        if (gesture) {
            leaving.push(Object.assign({}, gesture, {left: now(),
                over: (entryOf('gesture', gesture.name).steps || {down: MOTION.LET_GO_MS}).down}));
            gesture = null;
        }
    }

    /**
     * The gestures showing now: those given up, still fading, then the one playing; the ones that are over are dropped.
     *
     * @param {number} at Now (ms).
     * @returns {Object[]} [{gesture, elapsed (ms), left (0..1, how much of it is left)}]
     */
    function gesturesNow(at) {
        leaving = leaving.filter((g) => at - g.left < g.over && at - g.start < MOTION.gestureLength(g.name, g.options));
        if (gesture && at - gesture.start >= MOTION.gestureLength(gesture.name, gesture.options)) {
            gesture = null;
        }
        const showing = leaving.map((g) => ({gesture: g, elapsed: at - g.start, left: MOTION.letGoWeight(at - g.left, g.over)}));
        return gesture ? showing.concat({gesture: gesture, elapsed: at - gesture.start, left: 1}) : showing;
    }

    /**
     * A gesture's options as its motion is told them: with holding, whether the right hand has something in it (not seated).
     *
     * @param {Object} given The gesture.
     * @returns {Object}
     */
    function toldOptions(given) {
        return Object.assign({}, given.options, {holding: !!inhand && !seat});
    }

    /**
     * How much of the avatar the gestures have now: it looks round by itself, and talks with its hands, the less.
     *
     * @param {number} at Now (ms).
     * @returns {number} 0..1
     */
    function gestureAmount(at) {
        return gesturesNow(at).reduce((most, g) => Math.max(most,
            MOTION.gestureFrame(g.gesture.name, g.elapsed, toldOptions(g.gesture)).weight * g.left), 0);
    }

    /**
     * The points being made now at something, and how far each has the arm, the head and the eyes on it.
     *
     * @param {number} at Now (ms).
     * @returns {Object[]} [{target ([x, y, z], room), listener, arm, head, eyes (0..1)}]
     */
    function pointsNow(at) {
        return gesturesNow(at).filter((g) => pointTarget(g.gesture)).map((g) => {
            const listener = !!g.gesture.options.listener;
            const steps = MOTION.targetSteps(g.gesture.name, g.elapsed, listener);
            return {target: pointTarget(g.gesture), listener: listener, arm: steps.arm * g.left, head: steps.head * g.left,
                eyes: steps.eyes * g.left};
        });
    }

    /**
     * Add the gestures playing now to the head's turn (a nod, a shake). A point at something turns the head in
     * lookHead(); while the head is back on the listener it sways a little.
     *
     * @param {Object} turn {yaw, pitch, roll} (changed).
     * @param {number} at Now (ms).
     */
    function gestureHead(turn, at) {
        gesturesNow(at).filter((g) => !pointTarget(g.gesture)).forEach((g) => {
            const frame = MOTION.gestureFrame(g.gesture.name, g.elapsed, toldOptions(g.gesture));
            turn.yaw += frame.head.yaw * frame.weight * g.left;
            turn.pitch += frame.head.pitch * frame.weight * g.left;
            turn.roll += frame.head.roll * frame.weight * g.left;
        });
        if (!reducedMotion()) {
            const sway = MOTION.listenSway(idleTime(at), motionseed);
            pointsNow(at).filter((p) => p.listener).forEach((p) => {
                turn.yaw += sway.yaw * Math.max(0, p.arm - p.head);
                turn.pitch += sway.pitch * Math.max(0, p.arm - p.head);
            });
        }
    }

    /**
     * The point looked at (lookAt()) now and how far the head is on it: let go, the head comes back over LET_GO_MS.
     *
     * @param {number} at Now (ms).
     * @returns {Object} {point ([x, y, z] or null), level (0..1)}
     */
    function lookNow(at) {
        const k = reducedMotion() ? 1 : 1 - MOTION.letGoWeight(at - lookease.at, MOTION.LET_GO_MS);
        const level = lookease.from + ((lookpoint ? 1 : 0) - lookease.from) * k;
        return {point: level > 0 ? lookpoint || lookease.point : null, level: level};
    }

    /**
     * How much the avatar looks at its viewer now: while it waves (a move or a gesture, a person's or a character's), easing
     * in and out with the wave (2026-12-22: whoever waves looks at the one who sees it). Not at someone behind it, and
     * not in a headset, where the head is the person's own.
     *
     * @param {number[]} h Head pose.
     * @param {number} at Now (ms).
     * @returns {number} 0..1
     */
    function waveLook(h, at) {
        if (!viewer || lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar') {
            return 0;
        }
        const waves = gesturesNow(at).filter((g) => g.gesture.name === 'wave').map((g) =>
            MOTION.gestureFrame(g.gesture.name, g.elapsed, g.gesture.options).weight * g.left);
        if (dance && dance.name === 'wave' && danceframe) {
            waves.push(danceframe.weight);
        }
        const most = Math.max(0, ...waves);
        if (!most) {
            return 0;
        }
        const turn = Math.atan2(-(viewer[0] - h[0]), -(viewer[2] - h[2])) - yaw;
        const aside = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
        const k = Math.max(0, Math.min(1, (WAVE_BEHIND[1] - aside) / (WAVE_BEHIND[1] - WAVE_BEHIND[0])));
        return most * k * k * (3 - 2 * k);
    }

    /**
     * Turn the head to the point looked at (lookAt()); pointing at something, to that, and back when the point says
     * (MOTION.targetSteps()). The shoulders turn a little too, but only for a look (the pointing arm hangs on them), and
     * stay on what is pointed at while the arm is out. Changes yaw (the body's).
     *
     * @param {number[]} h Head pose.
     * @param {Object} turn {yaw, pitch} (changed).
     * @param {number} at Now (ms).
     */
    function lookHead(h, turn, at) {
        const from = [h[0], h[1], h[2]];
        const {point, level} = lookNow(at);
        const look = point ? MOTION.lookAngles(from, yaw, point) : {yaw: 0, pitch: 0, shoulders: 0};
        const to = {yaw: look.yaw * level, pitch: look.pitch * level, shoulders: look.shoulders};
        pointsNow(at).forEach((p) => {
            const aim = MOTION.lookAngles(from, yaw, p.target);
            to.yaw += (aim.yaw - to.yaw) * p.head;
            to.pitch += (aim.pitch - to.pitch) * p.head;
            // Telling someone, the chest stays square to the body: turned to the target it took the arm out of their sight.
            const shoulders = p.listener ? 0 : aim.shoulders;
            to.shoulders = MOTION.shouldersFor(to.shoulders + (shoulders - to.shoulders) * p.arm, to.yaw);
        });
        const wave = waveLook(h, at);
        if (wave > 0) {
            const aim = MOTION.lookAngles(from, yaw, viewer);
            // The head alone, as far as the neck goes: the arm that waves hangs on the shoulders. The head's sway in the wave
            // and its idle look round give way to it.
            turn.yaw *= 1 - wave;
            turn.pitch *= 1 - wave;
            to.yaw += (aim.yaw - to.yaw) * wave;
            to.pitch += (aim.pitch - to.pitch) * wave;
        }
        yaw += to.shoulders * level;
        turn.yaw += to.yaw;
        turn.pitch += to.pitch;
    }

    /**
     * A character's head: its idle look round, a gesture's nod or shake, and turning to look at a
     * point (the shoulders turn a little with it). Changes yaw (the body's) and the head's turn.
     *
     * @param {number[]} h Head pose.
     */
    function moveHead(h) {
        const at = now();
        const still = reducedMotion();
        const turn = {yaw: 0, pitch: 0, roll: 0};
        const looking = idleLooking(at);
        if (looking > 0 && !still) {
            // Looking round by itself, less while glancing at something (it looks at that instead).
            const point = glancePoint(at, 400);
            const free = 1 - (point && !lookpoint ? point.weight : 0);
            const idle = MOTION.idleHead(idleTime(at), motionseed);
            turn.yaw += idle.yaw * looking * free;
            turn.pitch += idle.pitch * looking * free;
            if (point && !lookpoint) {
                const look = MOTION.lookAngles([h[0], h[1], h[2]], yaw, point.at);
                const w = looking * point.weight;
                turn.yaw += Math.max(-0.7, Math.min(0.7, look.yaw + look.shoulders)) * w;
                turn.pitch += Math.max(-0.4, Math.min(0.3, look.pitch)) * w;
            }
        }
        headextra = turn.yaw;
        gestureHead(turn, at);
        const pointing = pointsNow(at).reduce((most, p) => Math.max(most, p.head), 0);
        if (seatweight > 0 && lastmode !== 'vr' && lastmode !== 'mr' && lastmode !== 'ar') {
            // At ease in a chair the head rests a little to one side, turned and bowed (the way of sitting's).
            turn.roll += postureValue((p) => p.roll) * seatweight;
            // (Not while it points: the head goes to the target.)
            turn.yaw += postureValue((p) => p.look) * seatweight * (1 - pointing);
            // (A look's pitch is + up; nod is + down.)
            turn.pitch -= postureValue((p) => p.nod) * seatweight;
        }
        if (idleframe) {
            turn.yaw += idleframe.head.yaw * idleframe.weight;
            turn.pitch += idleframe.head.pitch * idleframe.weight;
            turn.roll += idleframe.head.roll * idleframe.weight;
        }
        [danceframe, actframe].forEach((frame) => {
            if (frame) {
                turn.yaw += frame.head.yaw * frame.weight;
                turn.pitch += frame.head.pitch * frame.weight;
                turn.roll += frame.head.roll * frame.weight;
            }
        });
        lookHead(h, turn, at);
        if (turn.yaw || turn.pitch || turn.roll) {
            // About the head's own up, side and front axes, after the pose's turn.
            head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(yaxis, turn.yaw))
                .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(turn.pitch, 0, turn.roll, 'XYZ')));
        }
        gaze = eyeGaze(h, at);
    }

    /**
     * How far the eyes turn in the head, as just turned, to look at a point.
     *
     * @param {number[]} h Head pose.
     * @param {number[]} point [x, y, z] (room).
     * @returns {Object} {yaw, pitch} radians
     */
    function eyeAngles(h, point) {
        const d = new THREE.Vector3(point[0] - h[0], point[1] - h[1], point[2] - h[2])
            .applyQuaternion(head.quaternion.clone().invert());
        return {yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z))};
    }

    /**
     * Where the eyes look in the head now ([x, y], -1..1, the face canvas's right and down), from the head as just
     * turned: at the point looked at (lookAt()) or glanced at, reaching it ahead of the head and taking up the turn the
     * head's limits leave; otherwise, while idle, now and then a small look aside (MOTION.idleEyes()). Ahead in a
     * headset, under reduced motion and for a picture.
     *
     * @param {number[]} h Head pose.
     * @param {number} at Now (ms).
     * @returns {number[]}
     */
    function eyeGaze(h, at) {
        if (reducedMotion() || picture || lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar') {
            return [0, 0];
        }
        const looking = idleLooking(at);
        const look = lookNow(at);
        let target = look.point;
        let weight = target ? look.level : 0;
        if (!target && looking > 0) {
            const point = glancePoint(at, EYE_LEAD_MS);
            if (point) {
                target = point.at;
                weight = looking * point.weight;
            }
        }
        let yaw = 0;
        let pitch = 0;
        if (target) {
            const to = eyeAngles(h, target);
            yaw = to.yaw * weight;
            pitch = to.pitch * weight;
        }
        // Pointing at something the eyes go to that, and back to the listener a little ahead of the head.
        pointsNow(at).forEach((p) => {
            const to = eyeAngles(h, p.target);
            yaw += (to.yaw - yaw) * p.eyes;
            pitch += (to.pitch - pitch) * p.eyes;
            weight += (1 - weight) * p.eyes;
        });
        const wave = waveLook(h, at);
        if (wave > 0) {
            const to = eyeAngles(h, viewer);
            yaw += (to.yaw - yaw) * wave;
            pitch += (to.pitch - pitch) * wave;
            weight += (1 - weight) * wave;
        }
        if (looking > 0 && weight < 1) {
            const idle = MOTION.idleEyes(idleTime(at), motionseed);
            yaw += idle.yaw * looking * (1 - weight);
            pitch += idle.pitch * looking * (1 - weight);
        }
        // A turn to the left (+ yaw) is towards the head's -X, which is the face canvas's right (its u = 1 edge lies on
        // the head's -X side); up is the canvas's up.
        return [Math.max(-1, Math.min(1, yaw / EYE_REACH.yaw)), Math.max(-1, Math.min(1, -pitch / EYE_REACH.pitch))];
    }

    /**
     * How far the talking hand is up now: it eases in and out over LET_GO_MS.
     *
     * @param {number} at Now (ms).
     * @returns {number} 0..1
     */
    function talkAmount(at) {
        return talk.from + ((talking ? 1 : 0) - talk.from) * (1 - MOTION.letGoWeight(at - talk.changed, MOTION.LET_GO_MS));
    }

    /**
     * Where the right arm is for what the hand holds.
     *
     * @returns {Object} A target for reachHand().
     */
    function holdingArm() {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const sp = shoulderPoint(spec, 0);
        return inhand.arm({shoulder: [Math.abs(sp[0]), sp[1], sp[2]], reach: armReach(), front: torsoFront(look)});
    }

    /**
     * What the hand holds, upright as the person stands, where the closed fingers are; put away while the hand does
     * something else, unless that is a gesture that keeps it (actions.js, keeps), and laid under it where that asks for it (a
     * frame's hand, flat). After the arms: a wrist only bends so far, and turns the hand.
     *
     * @param {boolean} immersive The peer is in VR, MR or AR (the hand is their own).
     * @param {number} at Now (ms).
     */
    function placeHolding(immersive, at) {
        const hand = hands[1];
        const away = immersive || dance || actframe || inhandout < 0.6 || holds[1].weight > 0 || raiseAmount(at) > 0.2 ||
            gesturesNow(at).some((g) => !(entryOf('gesture', g.gesture.name) || {}).keeps && handTargets(hand, at).length > 1
                && g.left > 0.2);
        const flat = away ? 0 : handTargets(hand, at).reduce((most, r) => Math.max(most, (r.target.flat || 0) * r.weight), 0);
        inhand.group.visible = inhand.lay(flat) && !away && hand.holder.visible;
        if (inhand.group.visible) {
            inhand.group.position.set(HOLD.palm[0], HOLD.palm[1], HOLD.palm[2]);
            inhand.group.quaternion.copy(hand.holder.quaternion).invert()
                .multiply(yawturn.setFromAxisAngle(yaxis, bodyyaw));
        }
    }

    /**
     * What a hand reaches for this frame, one over the other (the last on top): a move's alone; else a fidget's (which
     * goes round the shoulder: arc) or, the right hand, the talking loop's, then the gestures'.
     *
     * @param {Object} hand Hand entry.
     * @param {number} at Now (ms).
     * @returns {Object[]} [{target, weight (0..1), arc (0..1)}]
     */
    function handTargets(hand, at) {
        if (actframe && actframe.hands[hand.side]) {
            return [{target: actframe.hands[hand.side], weight: actframe.weight, arc: 0}];
        }
        if (danceframe && danceframe.hands[hand.side]) {
            return [{target: danceframe.hands[hand.side], weight: danceframe.weight, arc: 0}];
        }
        const reaches = [];
        inhandout = hand.side === 1 ? 1 - seatweight : inhandout;
        const full = hand.side === 1 && inhand && inhandout > 0;
        if (full) {
            reaches.push({target: holdingArm(), weight: inhandout, arc: 0});
        }
        // A hand with something in it does not fidget or talk along.
        const talks = hand.side === 1 && !reducedMotion() && !full ? talkAmount(at) : 0;
        if (talks < 1 && !full && idleframe && idleframe.hands[hand.side]) {
            const target = idleframe.hands[hand.side];
            reaches.push({target: target, weight: idleframe.weight, arc: Number(target.arc) || 0});
        }
        if (talks > 0) {
            reaches.push({target: MOTION.talkFrame(at, motionseed).hand, weight: 0.8 * talks, arc: 0});
        }
        // Where the shoulder is in the body's frame, leaned with the trunk while a gesture bends it.
        const own = shoulderPoint(BODIES[bodyshape] || BODIES.capsule, 0);
        const shoulder = torsoFrame([-own[0], own[1], 0], 0, bent ? bent.lean : 0);
        gesturesNow(at).forEach((g) => {
            const options = toldOptions(g.gesture);
            const frame = MOTION.gestureFrame(g.gesture.name, g.elapsed, Object.assign({
                shoulder: shoulder}, options, {target: options.target ? toBody(options.target) : undefined}));
            if (frame.hands[hand.side]) {
                reaches.push({target: frame.hands[hand.side], weight: frame.weight * g.left, arc: 0});
            }
        });
        return reaches;
    }

    /**
     * Blend a resting hand towards a gesture's or the talking loop's pose for this frame.
     *
     * @param {Object} hand Hand entry (its holder placed at rest).
     * @param {number} at Now (ms).
     * @param {Object} result {code, amount} the hand's shape (changed).
     */
    function gestureHand(hand, at, result) {
        armpoles[hand.side] = null;
        const raised = raiseAmount(at);
        const reaches = handTargets(hand, at);
        reaches.filter((r) => r.weight > 0).forEach((r) => reachHand(hand, r.target, r.weight, result, r.arc));
        const {target, weight} = reaches[reaches.length - 1] || {target: null, weight: 0};
        const hold = holds[hand.side];
        if (hand.phone) {
            // The phone shows while the phone fidget has it out and the hand is mostly there; never in a hand holding
            // something or raised.
            const free = !!idleframe && target === idleframe.hands[hand.side] && !(hold.weight > 0) && !(raised > 0);
            hand.phone.visible = free && idleframe.phone * weight > 0.5;
            // In a tailcoat the fidget takes out a pocket watch instead (fidgetFrameAt() asks for it).
            hand.watch.visible = free && idleframe.watch * weight > 0.5;
            hand.chain.visible = hand.watch.visible && hand.holder.visible;
            if (hand.chain.visible) {
                placeWatchChain(hand);
            }
        }
        if (hold.weight > 0 && hold.last) {
            reachHand(hand, holdTarget(hand.side, hold.last), hold.weight * hold.weight * (3 - 2 * hold.weight), result);
        }
        if (raised > 0 && hand.side === raise.side) {
            // A raised hand goes over whatever else that arm was doing (a gesture, talking), held until lowered.
            const sp = shoulderPoint(BODIES[bodyshape] || BODIES.capsule, 0);
            const up = MOTION.raisedArm([-sp[0], sp[1], 0], hand.side, raise.on ? (at - raise.changed) / 1000 : 0,
                reducedMotion(), hatBox());
            if (raised < 1) {
                // On the way up or down the hand swings out to the side, clear of the face (not straight
                // from the lap through the head).
                const out = 4 * raised * (1 - raised);
                up.wrist = [up.wrist[0] + (hand.side === 1 ? 1 : -1) * 0.12 * out / Math.max(raised, 0.05), up.wrist[1],
                    up.wrist[2] - 0.04 * out / Math.max(raised, 0.05)];
            }
            reachHand(hand, up, raised, result);
            result.code = 0;
            result.amount = 0;
        }
    }

    /**
     * This person's own idle clock (ms): the time at their own pace, so a room does not breathe, sway or fidget in step.
     *
     * @param {number} at Now (ms).
     * @returns {number}
     */
    function idleTime(at) {
        return (at + iclock.offset) * iclock.rate;
    }

    /**
     * How deep the breathing is now: deeper seated, half under reduced motion.
     *
     * @returns {number}
     */
    function breathDepth() {
        const depth = BREATH_DEPTH.standing + (BREATH_DEPTH.seated - BREATH_DEPTH.standing) * seatweight;
        return reducedMotion() ? depth / 2 : depth;
    }

    /**
     * Note the real head's turn from a new pose: a turn of more than HEAD_STILL_TURN since the last one noted
     * means the person is looking somewhere, and idle looking lets go at once.
     *
     * @param {number[]} h Head pose.
     */
    function noteHead(h) {
        const q = [Number(h[3]) || 0, Number(h[4]) || 0, Number(h[5]) || 0, Number(h[6]) || 1];
        if (headanchor) {
            const d = Math.abs(q[0] * headanchor[0] + q[1] * headanchor[1] + q[2] * headanchor[2] + q[3] * headanchor[3]) /
                (Math.hypot(...q) * Math.hypot(...headanchor) || 1);
            if (2 * Math.acos(Math.min(1, d)) <= HEAD_STILL_TURN) {
                return;
            }
        }
        headanchor = q;
        headmoved = now();
    }

    /**
     * How much the avatar looks round by itself now (0..1): only while the real head has kept still, never in a
     * headset (the tracked head is the person's own), under reduced motion, or while a gesture or a move turns it.
     *
     * @param {number} at Now (ms).
     * @returns {number}
     */
    function idleLooking(at) {
        if (!idling || reducedMotion() || lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar' || dance) {
            return 0;
        }
        const k = Math.min(1, Math.max(0, (at - headmoved - HEAD_STILL_MS) / 600));
        return k * k * (3 - 2 * k) * (1 - gestureAmount(at));
    }

    /**
     * Where the avatar glances now, and how strongly: a point given by setGlance() (someone talking, someone close),
     * else now and then the nearest point of attention (a stage, a screen), on this person's own clock.
     *
     * @param {number} at Now (ms).
     * @param {number} ramp How long the turn to a new glance takes (ms): the head's, or the eyes' (shorter).
     * @returns {Object|null} {at: [x, y, z], weight (0..1)}
     */
    function glancePoint(at, ramp) {
        if (glance) {
            const k = Math.min(1, Math.max(0, (at - glance.since) / ramp));
            return {at: glance.at, weight: k * k * (3 - 2 * k)};
        }
        const held = holds.find((hold) => hold.point && hold.weight > 0.5);
        if (held) {
            // Now and then a look at what the hand holds: three seconds in eleven, with a smooth turn there and back.
            const phase = ((idleTime(at) / 11000 + motionseed) % 1 + 1) % 1;
            const k = Math.min(1, Math.max(0, Math.min(phase / 0.07, (0.27 - phase) / 0.07)));
            if (k > 0) {
                return {at: held.point, weight: k * k * (3 - 2 * k)};
            }
        }
        if (!attention.length) {
            return null;
        }
        const h = lastpose.h;
        let best = null;
        let far = 25;
        attention.forEach((p) => {
            const d = Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2]);
            if (d < far) {
                far = d;
                best = p;
            }
        });
        if (!best) {
            return null;
        }
        // Six seconds in nine, with a smooth turn there and back.
        const phase = ((idleTime(at) / 9000) % 1 + 1) % 1;
        const k = Math.min(1, Math.max(0, Math.min(phase / 0.08, (0.66 - phase) / 0.08)));
        return k > 0 ? {at: best, weight: k * k * (3 - 2 * k)} : null;
    }

    /**
     * The fidget being done now, as a frame (MOTION.fidgetFrame()), or null: only when nothing real is going on
     * (walking, sitting down or standing up, a move, a gesture, a raised hand, talking, tracked hands, a headset,
     * a costume model, reduced motion).
     *
     * @param {number} at Now (ms).
     * @returns {Object|null}
     */
    function idleFidget(at) {
        const t = idleTime(at);
        if (!fidgetsShown()) {
            // Nothing of the arms comes from a fidget here (tracked hands, a costume model, no idle life).
            fidgetheld = null;
            fidgetfree = t;
            return null;
        }
        const ctx = fidgetContext();
        if (fidgetBusy(at)) {
            // Something real began: the fidget going on then lets go over FIDGET_LETGO_MS (dropped at once, its hand
            // jumped back in one frame), and none starts until it is over.
            if (!fidgetheld) {
                fidgetheld = {pick: MOTION.fidgetAt(motionseed, t, ctx), since: at};
            }
            fidgetfree = t;
            const held = fidgetheld.pick;
            const k = Math.min(1, Math.max(0, (at - fidgetheld.since) / FIDGET_LETGO_MS));
            const frame = held && k < 1 ? fidgetFrameAt(held, t) : null;
            if (!frame) {
                return null;
            }
            frame.weight *= 1 - k * k * (3 - 2 * k);
            return frame.weight > 0 ? frame : null;
        }
        fidgetheld = null;
        const pick = MOTION.fidgetAt(motionseed, t, ctx);
        // Only one that begins after the last interruption (not one caught halfway, which would jump in).
        if (!pick || pick.start < fidgetfree) {
            return null;
        }
        const frame = fidgetFrameAt(pick, t);
        return frame && frame.weight > 0 ? frame : null;
    }

    /**
     * Whether fidgets can show at all: idle life on, no headset or tracked hands, no costume model, no reduced motion.
     *
     * @returns {boolean}
     */
    function fidgetsShown() {
        const immersive = lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar';
        return idling && !reducedMotion() && !immersive && !outfit && !(walkdemo > 0) && !lastpose.l && !lastpose.r;
    }

    /**
     * Whether something real is going on that a fidget gives way to: a move, a gesture, talking (the voice heard within
     * SPOKE_MS), a raised hand, sitting down or standing up, walking.
     *
     * @param {number} at Now (ms).
     * @returns {boolean}
     */
    function fidgetBusy(at) {
        const seating = seat ? seatweight < 1 : seatweight > 0;
        const raised = raise.on || raiseAmount(at) > 0;
        // An action other than an arm hold has the body: a fidget caught halfway by it never jumps in when it ends.
        const acted = !!action && action.name !== 'armhold';
        return !!(dance || gesture || leaving.length || talking || at - spokeat < SPOKE_MS || raised || seating || acted ||
            (gait && gait.speed > 0.1));
    }

    /**
     * What the fidgets may use: seated or standing, a hat, glasses, whether the seat is audience seating, and whether the
     * clothes are of a time without phones (and without a pocket watch to take out instead) or wristwatches.
     *
     * @returns {Object} {seated, hat, glasses, audience, nophone, nowatch, holding}
     */
    function fidgetContext() {
        const glasses = !!look && ((look.eyewear && look.eyewear !== 'none') || look.glasses === true);
        return {seated: !!seat, hat: !!(builthat || modelhat), glasses: glasses, audience: !!(seat && seat.audience),
            nophone: wears(WARDROBE.BEFORE_PHONES) && !wears(WARDROBE.POCKET_WATCHES), nowatch: wears(WARDROBE.BEFORE_WATCHES),
            holding: !!inhand && !seat};
    }

    /**
     * The floor under a seated person's feet: the one the seat gives, else the one given to the avatar, else a normal
     * seat height (SEAT_HEIGHT) below the seat; never less than SEAT_CLEAR below the seat (a floor at or above the seat
     * would plant the feet above the hips) nor more than SEAT_DEEP below it.
     *
     * @param {Object} where The seat {position, ground}.
     * @returns {number}
     */
    function seatFloor(where) {
        const top = where.position[1];
        let floor = top - SEAT_HEIGHT;
        if (Number.isFinite(where.ground)) {
            floor = where.ground;
        } else if (givenground !== null) {
            floor = givenground;
        }
        return Math.max(top - SEAT_DEEP, Math.min(top - SEAT_CLEAR, floor));
    }

    /**
     * A number of the way of sitting now (MOTION.SEAT_POSTURES), eased from the last one to this one; 0 standing.
     *
     * @param {Function} get The number from one way of sitting.
     * @returns {number}
     */
    function postureValue(get) {
        if (!posture) {
            return 0;
        }
        const a = Number(get(posture.from)) || 0;
        return a + ((Number(get(posture.to)) || 0) - a) * posture.k;
    }

    /**
     * How a move and a fidget shift the body now: the sideways tilt (both), the part of it the seated feet follow (the
     * move's), the fidget's lean (the seated feet do not follow it) and crossed ankles.
     *
     * @returns {Object} {tilt, planttilt, idlelean, cross} (radians; cross 0..1)
     */
    function bodyShifts() {
        const move = danceframe ? danceframe.tilt * danceframe.weight : 0;
        const w = idleframe ? idleframe.weight : 0;
        // Seated, the way of sitting's weight on one hip and crossed ankles (the feet stay planted under the tilt).
        const sat = seatweight > 0 ? seatweight * seatweight * (3 - 2 * seatweight) : 0;
        const cross = idleframe ? idleframe.cross * w : 0;
        return {
            tilt: move + (idleframe ? idleframe.tilt * w : 0) + trunkTilt() * sat + (pokeframe ? pokeframe.tilt * sat : 0),
            planttilt: move,
            idlelean: idleframe ? idleframe.lean * w : 0,
            cross: Math.min(1, cross + postureValue((p) => p.cross) * sat * (1 - cross)),
        };
    }

    /**
     * The worn hat's box in the body's frame (the head grown for a video face), for moves whose hands go near it.
     *
     * @returns {Object|null} {min, max}: [x, y, z]; null without a hat.
     */
    function hatBox() {
        const grown = videoHeadScale(headgrow);
        return builthat && builthat.box ? {
            min: builthat.box.min.map((v, i) => v * grown.scale + (i === 1 ? bodydrop + grown.lift : 0)),
            max: builthat.box.max.map((v, i) => v * grown.scale + (i === 1 ? bodydrop + grown.lift : 0)),
        } : null;
    }

    /**
     * A fidget's frame at a moment, for this body.
     *
     * @param {Object} pick {name, start} (MOTION.fidgetAt()).
     * @param {number} t The idle clock now (ms).
     * @returns {Object|null}
     */
    function fidgetFrameAt(pick, t) {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const sp = shoulderPoint(spec, 0);
        const grown = videoHeadScale(headgrow);
        const hatbox = hatBox();
        const frame = MOTION.fidgetFrame(pick.name, t - pick.start, {shoulder: [-sp[0], sp[1], 0], hipx: hipPoint(spec)[0],
            head: [0, bodydrop + grown.lift, 0], radius: spec.radius, hat: hatbox,
            seatlean: postureValue((p) => p.lean), prop: wears(WARDROBE.POCKET_WATCHES) ? 'watch' : 'phone'});
        return frame.weight > 0 ? frame : null;
    }

    /**
     * How far up the raised hand is now (0 down, 1 up), easing between the two over RAISE_MS.
     *
     * @param {number} at Now (ms).
     * @returns {number} 0..1
     */
    function raiseAmount(at) {
        const k = Math.min(1, Math.max(0, (at - raise.changed) / MOTION.RAISE_MS));
        const eased = k * k * (3 - 2 * k);
        return raise.on ? raise.from + (1 - raise.from) * eased : raise.from * (1 - eased);
    }

    /**
     * A pole between two (directions in the body's frame), by weight: their directions blended, so a pole far longer
     * than the other does not take over early; the second when the blend comes out near nothing.
     *
     * @param {number[]} from Pole now.
     * @param {number[]} to Pole wanted.
     * @param {number} weight 0..1
     * @returns {number[]}
     */
    function blendPole(from, to, weight) {
        const w = Math.max(0, Math.min(1, weight));
        const a = from.map(Number);
        const b = to.map(Number);
        const la = Math.hypot(...a) || 1;
        const lb = Math.hypot(...b) || 1;
        const m = a.map((v, i) => v / la * (1 - w) + b[i] / lb * w);
        return Math.hypot(...m) < 0.2 ? b : m;
    }

    /**
     * Turn handturn for a target with facing: the fingers along the given direction (body frame), the back of the hand
     * up (holding), then turned over about the fingers by target.palm (radians: the palm up to the face, a phone in it),
     * the way a forearm turns a palm up (supination: the thumb rises and goes outwards). It turned the other way until
     * 2026-12-15, through the thumb pointing down, so a watch on its way out of the pocket was held in a palm-down fist
     * facing away (the hand was turned the wrong way).
     *
     * @param {Object} hand Hand entry.
     * @param {Object} target {facing, palm}
     */
    function facingTurn(hand, target) {
        const f = target.facing;
        handturn.copy(yawturn).multiply(holdturn.setFromUnitVectors(minusz, holdfacing.set(f[0], f[1], f[2])));
        if (target.palm) {
            handturn.multiply(holdturn.setFromAxisAngle(zaxis, (hand.side === 1 ? -1 : 1) * target.palm));
        }
    }

    /**
     * Blend a hand (placed at rest or by an earlier target) towards a frame's hand.
     *
     * @param {Object} hand Hand entry.
     * @param {Object} target {wrist, up, roll, twist, point, grip, cup (0..1: fingers part-curled), pole} in the body's frame.
     * @param {number} weight 0..1
     * @param {Object} result {code, amount} the hand's shape (changed).
     * @param {number} arc How far (0..1) the way there bows forwards and out (a hand going from the lap to the head
     *     goes round the shoulder, not through it; at the shoulder the arm turned over in one frame).
     */
    function reachHand(hand, target, weight, result, arc = 0) {
        // The wrist where the frame says, the hand turned so its fingers point up or forwards, and the hand
        // beyond the wrist along its own wrist axis (not straight below it: a raised hand is above its wrist).
        const wrist = bodyPoint(bodycentre, bodyyaw, target.wrist);
        yawturn.setFromAxisAngle(yaxis, bodyyaw);
        swingturn.setFromAxisAngle(xaxis, Math.PI / 2 * (target.up || 0));
        handturn.copy(yawturn);
        if (target.roll) {
            // Turned about the body's front-to-back axis with the forearm (a wave's rock).
            handturn.multiply(new THREE.Quaternion().setFromAxisAngle(zaxis, target.roll));
        }
        if (target.twist) {
            // Turned about the upright forearm (the palm to the front).
            handturn.multiply(new THREE.Quaternion().setFromAxisAngle(yaxis, target.twist));
        }
        handturn.multiply(swingturn);
        if (target.facing) {
            facingTurn(hand, target);
        } else if ((target.point || target.aim) && !target.up) {
            // A point aims the index finger along the arm, from the shoulder through the wrist (the back
            // of the hand up), so it reads from the side as well as from the front.
            const sp = shoulderPoint(BODIES[bodyshape] || BODIES.capsule, 0);
            const sign = hand.side === 0 ? -1 : 1;
            const aim = new THREE.Vector3(target.wrist[0] - sign * Math.abs(sp[0]), target.wrist[1] - sp[1], target.wrist[2]);
            if (aim.lengthSq() > 1e-6) {
                handturn.copy(yawturn).multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1),
                    aim.normalize()));
            }
        }
        const turned = hand.holder.quaternion;
        if (Math.abs(turned.dot(handturn)) < HALF_TURN) {
            // Half a turn apart (a hanging hand going up beside the head): the shorter way round is whichever side a
            // breath tips it to, so the hand swapped sides from one frame to the next. It goes by the hand held level
            // and ahead instead, a quarter turn from either.
            if (weight < 0.5) {
                turned.slerp(yawturn, weight * 2);
            } else {
                turned.copy(yawturn).slerp(handturn, weight * 2 - 1);
            }
        } else {
            turned.slerp(handturn, weight);
        }
        hand.free *= 1 - weight;
        const back = handWrist(hand, false);
        const p = hand.holder.position;
        p.set(p.x + (wrist[0] - back.x - p.x) * weight, p.y + (wrist[1] - back.y - p.y) * weight,
            p.z + (wrist[2] - back.z - p.z) * weight);
        if (arc > 0) {
            const bow = arc * 4 * weight * (1 - weight);
            const out = bodyPoint([0, 0, 0], bodyyaw, [(hand.side === 1 ? 1 : -1) * ARC_OUT * bow, 0, -ARC_FORWARD * bow]);
            p.set(p.x + out[0], p.y + out[1], p.z + out[2]);
        }
        if (Array.isArray(target.pole) && weight > 0) {
            // The elbow turns to the frame's pole with its weight (taken at once it jumped the elbow at the start and
            // the end of every gesture, move and fidget), from where it points now.
            armpoles[hand.side] = blendPole(armpoles[hand.side] || restPole(hand.side), target.pole, weight);
        }
        targetShape(target, weight, result);
    }

    /**
     * A frame hand's shape (reachHand()): pointing, a fist (any grip), or cupped (a pocket watch lying in the palm: the
     * fingers curled part of the way round, the way a resting hand's are).
     *
     * @param {Object} target {point, grip, cup}
     * @param {number} weight 0..1
     * @param {Object} result {code, amount, rest} the hand's shape (changed).
     */
    function targetShape(target, weight, result) {
        if (target.point) {
            result.code = GESTURE_CODES.point;
            result.amount = target.point * weight;
        } else if (target.grip) {
            result.code = GESTURE_CODES.grip;
            result.amount = target.grip * weight;
        } else if (target.cup) {
            result.rest = {curl: Math.max(target.cup * weight, (result.rest && result.rest.curl) || 0), spread: 0};
        } else if (target.pinch) {
            result.code = GESTURE_CODES.pinch;
            result.amount = target.pinch * weight;
        }
    }

    /**
     * Where the held objects (setHeldObjects()) are now, in the avatar's room, for the hands to reach for; an object
     * taken out of the room is dropped.
     *
     * @param {number[]} h Head pose.
     */
    function holdObjects(h) {
        if (!heldobjects.length) {
            holdthin = false;
            return;
        }
        heldobjects = heldobjects.filter((item) => item.object.parent);
        const room = group.parent;
        // Rods are held in a pinch.
        holdthin = heldobjects.every((item) => item.thin && !item.grip);
        const items = room ? heldobjects.map((item) => {
            item.object.getWorldPosition(heldat);
            room.worldToLocal(heldat);
            return {at: [heldat.x, heldat.y, heldat.z], half: item.half, radius: item.radius, ends: item.ends,
                grip: gripInRoom(THREE, item, room)};
        }) : [];
        setHoldPoints(holdPoints(items, h, bodyyaw));
    }

    /**
     * Give each hand its point to hold, or none.
     *
     * @param {Array} points [left, right]: each [x, y, z] (room) or null.
     */
    function setHoldPoints(points) {
        const list = Array.isArray(points) ? points : [];
        holds.forEach((hold, side) => {
            const p = list[side];
            const ok = Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(Number(v)));
            hold.point = ok ? p.map(Number) : null;
            if (ok) {
                hold.last = hold.point;
            }
        });
    }

    /**
     * A hand's frame for holding a room point: the wrist on the line from the shoulder (holdWrist()), the fingers
     * along it, the fingers closed a little round the thing, the elbow down and out.
     *
     * @param {number} side 0 left, 1 right.
     * @param {number[]} point [x, y, z] (room).
     * @returns {Object} A target for reachHand().
     */
    function holdTarget(side, point) {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const sp = shoulderPoint(spec, 0);
        const shoulder = torsoFrame([(side === 1 ? 1 : -1) * Math.abs(sp[0]), sp[1], sp[2]], 0, bodylean);
        const p = toBody(point);
        // The hand comes over the thing, the fingers pointing on from the shoulder and down, so the thing lies in the
        // closed fingers (HOLD.palm), not at their tips.
        let ax = p[0] - shoulder[0];
        let az = p[2] - shoulder[2];
        const flat = Math.hypot(ax, az);
        [ax, az] = flat > 1e-6 ? [ax / flat, az / flat] : [0, -1];
        const facing = [ax * Math.cos(HOLD.tilt), -Math.sin(HOLD.tilt), az * Math.cos(HOLD.tilt)];
        holdturn.setFromUnitVectors(minusz, holdfacing.set(facing[0], facing[1], facing[2]));
        const wristreach = handWrist({style: 'natural', holder: {quaternion: holdturn}}, false);
        const into = holdpalm.set(HOLD.palm[0], HOLD.palm[1], HOLD.palm[2]).applyQuaternion(holdturn).sub(wristreach);
        let wrist = [p[0] - into.x, p[1] - into.y, p[2] - into.z];
        // Out of reach: on the line from the shoulder to there, at the arm's length (as holdWrist()).
        const d = [wrist[0] - shoulder[0], wrist[1] - shoulder[1], wrist[2] - shoulder[2]];
        const far = Math.hypot(d[0], d[1], d[2]);
        const most = armReach() * HOLD.reach;
        if (far > most) {
            wrist = shoulder.map((v, i) => v + d[i] / far * most);
        }
        return {wrist: wrist, facing: facing, grip: holdthin ? 0 : HOLD.grip, pinch: holdthin ? 1 : 0,
            pole: [(side === 1 ? 1 : -1) * 0.5, -1, 0.3]};
    }

    /**
     * A room point in the body's frame (for a gesture's target).
     *
     * @param {number[]} point [x, y, z] (room).
     * @returns {number[]} [x, y, z] in the body's frame.
     */
    function toBody(point) {
        const dx = point[0] - bodycentre[0];
        const dz = point[2] - bodycentre[2];
        const c = Math.cos(bodyyaw);
        const s = Math.sin(bodyyaw);
        return [dx * c - dz * s, point[1] - bodycentre[1], dx * s + dz * c];
    }

    /**
     * A hidden hand shows no ray and no pulse.
     *
     * @param {Object} hand Hand entry.
     */
    function hideHandExtras(hand) {
        hand.rayopacity = 0;
        hand.ray.visible = false;
        hand.pulse.visible = false;
        hand.pulsestart = null;
        hand.amount = 0;
    }

    /**
     * The fingers of a hand that is not tracked, while a move or a gesture plays: they curl a little more the faster the
     * hand goes (they trail), and spread on a wave. Tracked hands, still hands and reduced motion: none.
     *
     * @param {Object} hand Hand entry (its holder placed this frame).
     * @param {boolean} immersive The peer is in VR, MR or AR.
     * @param {number} dt Seconds since the hands were last placed.
     * @returns {Object} {curl (the grip's weight, 0..1), spread (0..1)}
     */
    function handLife(hand, immersive, dt) {
        const p = hand.holder.position;
        const speed = hand.last && dt > 0 ? Math.min(FINGER_LIFE.top, p.distanceTo(hand.last) / dt) : 0;
        hand.last = (hand.last || new THREE.Vector3()).copy(p);
        hand.speed += (speed - hand.speed) * (dt > 0 ? 1 - Math.exp(-dt / FINGER_LIFE.ease) : 1);
        if (immersive || reducedMotion() || (!dance && !gesture && !leaving.length)) {
            return {curl: 0, spread: 0};
        }
        const waving = (gesture && gesture.name === 'wave') || (dance && dance.name === 'wave');
        return {curl: waving ? 0 : Math.min(FINGER_LIFE.most, FINGER_LIFE.rest + hand.speed * FINGER_LIFE.perspeed),
            spread: waving ? FINGER_LIFE.spread : 0};
    }

    /**
     * Blend the hand's shape towards the gesture's.
     *
     * @param {Object} hand Hand entry.
     * @param {number} code Gesture code.
     * @param {number} amount Gesture amount.
     * @param {number} blend Share of the way to go this frame (1: at once).
     * @param {Object|null} life handLife(): the curl and spread of a moving hand, or null.
     * @param {Object|null} rest {curl, spread} of a seated resting hand (the way of sitting's), or null.
     */
    function shapeHand(hand, code, amount, blend, life = null, rest = null) {
        const target = gestureWeights(code, amount).concat([0]);
        if (rest && code === GESTURE_CODES.open) {
            target[1] = Math.max(target[1], rest.curl);
            target[3] = Math.max(target[3], rest.spread);
        }
        if (life && code === GESTURE_CODES.open) {
            // A moving hand that is not tracked: the fingers curl a little with its speed, and spread on a wave.
            target[1] = Math.max(target[1], life.curl);
            target[3] = life.spread;
        }
        hand.weights = hand.weights.map((w, i) => w + (target[i] - w) * blend);
        if (hand.mesh.morphTargetInfluences) {
            hand.weights.forEach((w, i) => {
                hand.mesh.morphTargetInfluences[i] = w;
            });
        }
    }

    /**
     * The ray fades in and out while the hand points; the pulse plays when the trigger crosses the
     * click level.
     *
     * @param {Object} hand Hand entry.
     * @param {boolean} immersive The peer is in VR, MR or AR.
     * @param {number} code Gesture code.
     * @param {number} amount Gesture amount.
     * @param {number} visibility The hand's visibility (0..1).
     * @param {number} at Now (ms).
     * @param {number} dt Seconds since the hands were last placed.
     */
    function handRayAndPulse(hand, immersive, code, amount, visibility, at, dt) {
        const raytarget = immersive && showsRay(code, amount) ? 0.75 * visibility : 0;
        hand.rayopacity += (raytarget - hand.rayopacity) * (dt > 0 ? 1 - Math.exp(-dt / 0.08) : 1);
        hand.raymaterial.opacity = hand.rayopacity;
        hand.ray.visible = hand.rayopacity > 0.01;
        if (immersive && amount >= HAND_PULSE.level && hand.amount < HAND_PULSE.level) {
            hand.pulsestart = at;
        }
        hand.amount = amount;
        const age = hand.pulsestart === null ? Infinity : at - hand.pulsestart;
        if (age >= 0 && age < HAND_PULSE.duration) {
            const t = age / HAND_PULSE.duration;
            hand.pulse.visible = true;
            hand.pulse.scale.setScalar(reducedMotion() ? 1 : 1 + 2 * t);
            hand.pulsematerial.opacity = 0.85 * (1 - t);
        } else {
            hand.pulse.visible = false;
            hand.pulsestart = null;
        }
    }

    /**
     * A way of sitting in a skirt: the same, the knees together and the toes ahead.
     *
     * @param {Object} way MOTION.SEAT_POSTURES entry.
     * @returns {Object} One like it (made once for each way and body).
     */
    function skirtWay(way) {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const key = spec.radius + way.name;
        if (!skirtways.has(key)) {
            const apart = kneesTogether(spec.radius, limbThickness(spec.radius));
            skirtways.set(key, Object.assign({}, way, {legs: way.legs.map((leg) => Object.assign({}, leg, {apart: apart,
                toe: Math.min(leg.toe, 0.1)}))}));
        }
        return skirtways.get(key);
    }

    /**
     * The way of sitting now (posture), and the small moves within it while watching themselves (settle): changing now
     * and then with idle life on; a person's own one, kept, without it; one way always when sit() names it. Watching
     * themselves, sooner and more often.
     */
    function choosePosture() {
        const sitting = seat || lastseat;
        const still = !idling || reducedMotion();
        posture = null;
        settle = null;
        if (sitting && sitting.way) {
            posture = {from: sitting.way, to: sitting.way, k: 1};
        } else if (sitting) {
            posture = MOTION.seatPostureAt(motionseed, idleTime(now()), {table: !!sitting.table, back: !!sitting.back,
                wide: !!sitting.wide}, still, still ? NaN : selfsince);
        }
        if (posture && wearsSkirt()) {
            posture = {from: skirtWay(posture.from), to: skirtWay(posture.to), k: posture.k};
        }
        if (sitting && !still && Number.isFinite(selfsince)) {
            settle = MOTION.seatSettleAt(motionseed, idleTime(now()));
        }
    }

    /**
     * Seated with no headset, the head goes with the trunk of the way of sitting (its lean and tilt, and a weight shift
     * while watching themselves): turned round the seat's point, so the spine leans after it; and it is never lower
     * than where the neck keeps its length (at most NECK_GIVE shorter than standing) over the leaning trunk, so a head
     * given low (a seated camera) or a lean does not sink it into the shoulders. In a headset the real head is where
     * it is.
     *
     * @param {number[]} h Head pose.
     * @returns {number[]} The head pose to place.
     */
    function seatedHead(h) {
        const immersive = lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar';
        const sitting = seat || lastseat;
        if (!posture || !sitting || immersive || seatweight === 0) {
            return h;
        }
        const w = seatweight * seatweight * (3 - 2 * seatweight);
        const lean = postureValue((p) => p.lean) * w;
        const tilt = trunkTilt() * w;
        // In the seat's frame: x to the right, y up, z back.
        const c = Math.cos(sitting.yaw);
        const sn = Math.sin(sitting.yaw);
        const pivot = sitting.position;
        const dx = h[0] - pivot[0];
        const dz = h[2] - pivot[2];
        const x = dx * c - dz * sn;
        // The lowest head over the seat that keeps the neck: the trunk turns round the seat's point as the head does
        // (placeBody()), so the head is the seat's lift and the body's drop over it, whatever the lean.
        const floor = seatLift(BODIES[bodyshape] || BODIES.capsule) + bodydrop - NECK_GIVE;
        const given = h[1] - pivot[1];
        const y = given + Math.max(0, floor - given) * w;
        const z = dx * sn + dz * c;
        if (!lean && !tilt && y === given) {
            return h;
        }
        // Leaning forwards (+) brings the head forwards (-z) and down; tilting (+) moves it as the torso's tilt does.
        const y1 = y * Math.cos(lean) + z * Math.sin(lean);
        const z1 = z * Math.cos(lean) - y * Math.sin(lean);
        const top = torsoFrame([x, y1, 0], tilt, 0);
        const back = [top[0], top[1], z1];
        return [pivot[0] + back[0] * c + back[2] * sn, pivot[1] + back[1], pivot[2] - back[0] * sn + back[2] * c,
            h[3], h[4], h[5], h[6]];
    }

    /**
     * The seated trunk's sideways tilt now (radians): the way of sitting's weight on one hip, and a weight shift while
     * watching themselves; 0 standing.
     *
     * @returns {number}
     */
    function trunkTilt() {
        return seatweight > 0 ? postureValue((p) => p.tilt) + (settle ? settle.tilt : 0) : 0;
    }

    /**
     * Make the avatar a ghost (the 'noclip' fly mode): each mesh's material swapped for a see-through copy at
     * GHOST.opacity, drawn after a depth pass of the whole avatar, so only its nearest surface shows (no arm seen through
     * the chest, the same from behind) and the room shows evenly through it. Called each frame in that mode: a mesh
     * made or given a new material since is ghosted too, and the depth pass follows a geometry swapped.
     */
    function ghost() {
        const found = new Set();
        group.traverse((o) => {
            // (A joined part is not drawn itself: what draws it is ghosted.)
            if (!o.isMesh || o.userData.ghostdepth || o.userData.joined || GHOST.keep.indexOf(o.name) >= 0 || hasKeptParent(o)) {
                return;
            }
            found.add(o);
            const known = ghosts.get(o);
            if (known && o.material === known.clone) {
                // Its own material may still be changing (fading in): the ghost follows it.
                const own = [known.material].flat().map(real);
                [known.clone].flat().forEach((m, i) => {
                    m.opacity = (Number.isFinite(own[i].opacity) ? own[i].opacity : 1) * ghostopacity;
                });
                if (known.depth) {
                    known.depth.geometry = o.geometry;
                    known.depth.morphTargetInfluences = o.morphTargetInfluences;
                }
                return;
            }
            if (known) {
                // Its material was changed since: ghost the new one.
                dropGhost(o, known, false);
            }
            const copied = [o.material].flat().some((m) => ghostof.has(m));
            const original = copied && Array.isArray(o.material) ? o.material.map(real) : real(o.material);
            const see = (m) => {
                const c = m.clone();
                ghostof.set(c, m);
                // A material changed in its shader (the skin's, the cloth's) keeps the change.
                c.onBeforeCompile = m.onBeforeCompile;
                c.customProgramCacheKey = m.customProgramCacheKey;
                c.transparent = true;
                c.opacity = (Number.isFinite(m.opacity) ? m.opacity : 1) * ghostopacity;
                c.depthWrite = false;
                c.depthFunc = THREE.LessEqualDepth;
                return c;
            };
            const clone = Array.isArray(original) ? original.map(see) : see(original);
            // A see-through part already (the face drawn on its plane, an alpha-cut fringe) takes no depth pass: its
            // clear pixels would hide the head behind them.
            const clear = [original].flat().some((m) => m.transparent || m.alphaTest > 0);
            ghosts.set(o, {material: original, clone: clone, depth: null, order: o.renderOrder});
            o.material = clone;
            o.renderOrder = GHOST.colourorder;
            if (clear) {
                return;
            }
            const depth = o.isSkinnedMesh ? new THREE.SkinnedMesh(o.geometry, depthmaterial) : new THREE.Mesh(o.geometry,
                depthmaterial);
            if (o.isSkinnedMesh) {
                depth.bind(o.skeleton, o.bindMatrix);
                // Seen and measured as the mesh is (else three.js measures it point by point, by its bones).
                depth.boundingSphere = o.boundingSphere;
                depth.boundingBox = o.boundingBox;
            }
            depth.userData.ghostdepth = true;
            depth.renderOrder = GHOST.depthorder;
            depth.raycast = () => undefined;
            depth.castShadow = false;
            depth.morphTargetInfluences = o.morphTargetInfluences;
            o.add(depth);
            ghosts.get(o).depth = depth;
        });
        ghosts.forEach((g, o) => {
            if (!found.has(o)) {
                dropGhost(o, g, false);
            }
        });
    }

    /**
     * Whether a mesh is part of something that keeps its own look (GHOST.keep).
     *
     * @param {Object} o THREE.Object3D
     * @returns {boolean}
     */
    function hasKeptParent(o) {
        for (let p = o.parent; p && p !== group; p = p.parent) {
            if (GHOST.keep.indexOf(p.name) >= 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * Take one mesh's ghost off: its depth pass gone, and (when it still has the ghost's) its own material back.
     *
     * @param {Object} o The mesh.
     * @param {Object} g Its ghost record.
     * @param {boolean} restore Put its own material back even if it was changed since.
     */
    function dropGhost(o, g, restore) {
        if (o.material === g.clone || restore) {
            o.material = g.material;
        } else if ([o.material].flat().some((m) => ghostof.has(m))) {
            // Given a material since: keep it, but never a ghost's copy.
            o.material = Array.isArray(o.material) ? o.material.map(real) : real(o.material);
            const same = Array.isArray(o.material) && Array.isArray(g.material) && o.material.length === g.material.length
                && o.material.every((m, i) => m === g.material[i]);
            if (same) {
                o.material = g.material;
            }
        }
        o.renderOrder = g.order;
        if (g.depth) {
            o.remove(g.depth);
        }
        (Array.isArray(g.clone) ? g.clone : [g.clone]).forEach((m) => m.dispose());
        ghosts.delete(o);
    }

    /** No ghost: every mesh as it was. */
    function unghost() {
        ghosts.forEach((g, o) => dropGhost(o, g, false));
    }

    /**
     * How many steps of the depth buffer a layered mesh comes towards a viewer this far away (DEPTH_LAYERS).
     *
     * @param {number} level Its level.
     * @param {number} away Metres.
     * @returns {number}
     */
    function layerSteps(level, away) {
        return -DEPTH_LAYERS.units * level * Math.max(0, Math.min(1, (away - DEPTH_LAYERS.near) /
            (DEPTH_LAYERS.far - DEPTH_LAYERS.near)));
    }

    /**
     * Give each layered mesh (DEPTH_LAYERS) its polygon offset for its own draw: switched on in its material just before
     * it is drawn and off after (the material is shared with what lies under it, a coat's with the torso: an offset on it
     * would move both). Costume parts go one over another in the order they were made. Cheap when nothing changed.
     */
    function layerDepths() {
        const seen = new THREE.Vector3();
        const eye = new THREE.Vector3();
        let part = 0;
        group.traverse((o) => {
            if (!o.isMesh) {
                return;
            }
            let level = DEPTH_LAYERS.levels[o.name] || 0;
            if (o.name === 'costumepart') {
                level += DEPTH_LAYERS.part * part++;
            }
            if (o.userData.depthlevel === level) {
                return;
            }
            o.userData.depthlevel = level;
            if (!level) {
                return;
            }
            const before = o.onBeforeRender;
            const after = o.onAfterRender;
            const kept = {};
            o.onBeforeRender = function(renderer, scene, camera, geometry, material, g) {
                before.call(this, renderer, scene, camera, geometry, material, g);
                if (material) {
                    kept.on = material.polygonOffset;
                    kept.factor = material.polygonOffsetFactor;
                    kept.units = material.polygonOffsetUnits;
                    const away = camera ? seen.setFromMatrixPosition(this.matrixWorld)
                        .distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) : 0;
                    const l = (this.userData.depthlevel || 0) * Math.max(0, Math.min(1, (away - DEPTH_LAYERS.near) /
                        (DEPTH_LAYERS.far - DEPTH_LAYERS.near)));
                    material.polygonOffset = l > 0 || kept.on;
                    material.polygonOffsetFactor = kept.factor + DEPTH_LAYERS.factor * l;
                    material.polygonOffsetUnits = kept.units + DEPTH_LAYERS.units * l;
                }
            };
            o.onAfterRender = function(renderer, scene, camera, geometry, material, g) {
                if (material && 'on' in kept) {
                    material.polygonOffset = kept.on;
                    material.polygonOffsetFactor = kept.factor;
                    material.polygonOffsetUnits = kept.units;
                }
                after.call(this, renderer, scene, camera, geometry, material, g);
            };
        });
    }

    /**
     * The cape (CAPE): shown in a fly mode while not seated, hung from the shoulders and the back of the neck, each point
     * moved by gravity, the air's drag and a flutter, its lengths kept, and never inside the body or the arms.
     *
     * @param {number} at Now (ms).
     */
    function placeCape(at) {
        const on = flymode !== '' && !seat && seatweight === 0 && group.visible;
        cape.visible = on;
        if (!on) {
            capesim = null;
            capeclock = null;
            return;
        }
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const tilt = bodyShifts().tilt + flybank * flyBlend();
        capeyaw.setFromAxisAngle(yaxis, bodyyaw);
        // As the torso (avatarbody torsoFrame(): the tilt about z, then the lean about x, positive to the front).
        capeq.setFromEuler(capeeuler.set(-bodylean, 0, tilt, 'XYZ')).premultiply(capeyaw);
        capematrix.compose(capev.set(bodycentre[0], bodycentre[1], bodycentre[2]), capeq, capeone);
        capeinverse.copy(capematrix).invert();
        const cols = CAPE.cols + 1;
        if (!capesim) {
            capeworn = wornBack(spec);
        }
        const body = capeBody(spec, capeworn);
        const arms = capeArms(spec);
        const world = (v) => capev.set(v[0], v[1], v[2]).applyMatrix4(capematrix).toArray();
        const anchors = body.top.map(world);
        const moved = capesim ? Math.hypot(...[0, 1, 2].map((k) => anchors[0][k] - capesim.anchors[0][k])) : Infinity;
        if (!capesim || moved > 1) {
            // Hung straight down (first shown, or after a jump across the room).
            capesim = hangCape(body, world);
            capeclock = at;
        }
        const dt = Math.min(0.1, Math.max(0, (at - capeclock) / 1000));
        capeclock = at;
        const steps = Math.min(12, Math.round(dt / CAPE.substep));
        const from = capesim.anchors;
        const mid = Math.floor(cols / 2);
        const speed = dt > 0 ? Math.hypot(...[0, 1, 2].map((k) => anchors[mid][k] - from[mid][k])) / dt : 0;
        // The flutter goes across the cloth, along the shoulders' line.
        const side = [Math.cos(bodyyaw), 0, -Math.sin(bodyyaw)];
        const p = capesim.p;
        const q = capesim.q;
        for (let step = 1; step <= steps; step++) {
            const h = dt / steps;
            const k = step / steps;
            moveCape(p, q, h, at / 1000 - dt * (1 - k), speed, side);
            for (let c = 0; c < cols; c++) {
                for (let j = 0; j < 3; j++) {
                    p[c][j] = from[c][j] + (anchors[c][j] - from[c][j]) * k;
                    q[c][j] = p[c][j];
                }
            }
            for (let pass = 0; pass < CAPE.iterations; pass++) {
                for (let i = cols; i < p.length; i++) {
                    keepLength(p[i - cols], p[i], capesim.down[i], i < 2 * cols);
                    if (i % cols > 0) {
                        keepLength(p[i - 1], p[i], capesim.across[i], false);
                    }
                    // The cloth bends but never folds back on itself: points two apart stay most of that apart.
                    if (i >= 2 * cols) {
                        keepLength(p[i - 2 * cols], p[i], capesim.down2[i], i < 3 * cols, CAPE.unfold);
                    }
                    if (i % cols > 1) {
                        keepLength(p[i - 2], p[i], capesim.across2[i], false, CAPE.unfold);
                    }
                    // Nor shears flat: each cell's diagonals keep most of their length.
                    if (i % cols > 0) {
                        keepLength(p[i - cols - 1], p[i], capesim.diagonal[i], i < 2 * cols, CAPE.unfold);
                        keepLength(p[i - cols], p[i - 1], capesim.antidiagonal[i], i < 2 * cols, CAPE.unfold);
                    }
                }
            }
            clearBody(p, body);
            clearArms(p, arms);
        }
        capesim.anchors = anchors;
        const position = cape.geometry.attributes.position;
        p.forEach((v, i) => position.setXYZ(i, v[0], v[1], v[2]));
        position.needsUpdate = true;
        cape.geometry.computeVertexNormals();
        // The clasps at the two front corners.
        cape.children.filter((o) => o.name === 'capeclasp').forEach((clasp, n) => {
            const a = anchors[n === 0 ? 0 : cols - 1];
            clasp.position.set(a[0], a[1], a[2]);
            clasp.quaternion.copy(capeq);
        });
    }

    /**
     * Where the cape goes on this body, in the torso's frame: the top edge's points (over the shoulders and round the
     * back of the neck) and what it must stay outside of.
     *
     * @param {Object} spec Body shape.
     * @param {number} worn How far what the costume wears stands out behind the back (wornBack()): the cape hangs over it.
     * @returns {Object} {top: [[x, y, z]], y (the shoulders' top), ex, ez (the half widths it stays outside, below y),
     *     back, ax (the shoulders' half width)}
     */
    function capeBody(spec, worn = 0) {
        const sp = shoulderPoint(spec, 0);
        const back = Math.max(spec.radius * TORSO_DEPTH, worn) + CAPE.clear;
        const ax = Math.abs(sp[0]) + CAPE.over;
        const y = sp[1] + CAPE.rise;
        const top = [];
        for (let c = 0; c <= CAPE.cols; c++) {
            const angle = (c / CAPE.cols - 0.5) * 2 * CAPE.wrap;
            const behind = Math.max(0, Math.cos(angle));
            top.push([Math.sin(angle) * ax, y + CAPE.collar * behind * behind, Math.cos(angle) * back]);
        }
        return {top: top, y: y, ex: Math.abs(sp[0]) + CAPE.arms, ez: back, back: back, ax: ax};
    }

    /**
     * The cape hung straight down from its top edge, flaring to the hem, with the lengths it keeps.
     *
     * @param {Object} body capeBody().
     * @param {Function} world Torso frame → the room's.
     * @returns {Object} {p (points), q (the same: at rest), anchors, down, across (each point's lengths to the one above
     *     and the one before), down2, across2 (to the ones two above and two before), diagonal, antidiagonal (each
     *     cell's: from the point above before to this one, and from the one before to the one above)}
     */
    function hangCape(body, world) {
        const local = [];
        const step = CAPE.length / CAPE.rows;
        for (let r = 0; r <= CAPE.rows; r++) {
            const spread = 1 + CAPE.flare * r / CAPE.rows;
            for (let c = 0; c <= CAPE.cols; c++) {
                const t = body.top[c];
                local.push([t[0] * spread, t[1] - r * step, Math.max(-0.03, t[2]) * spread]);
            }
        }
        const cols = CAPE.cols + 1;
        const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const down = local.map((v, i) => (i >= cols ? gap(v, local[i - cols]) : 0));
        const across = local.map((v, i) => (i % cols > 0 ? gap(v, local[i - 1]) : 0));
        const down2 = local.map((v, i) => (i >= 2 * cols ? gap(v, local[i - 2 * cols]) : 0));
        const across2 = local.map((v, i) => (i % cols > 1 ? gap(v, local[i - 2]) : 0));
        const diagonal = local.map((v, i) => (i >= cols && i % cols > 0 ? gap(v, local[i - cols - 1]) : 0));
        const antidiagonal = local.map((v, i) => (i >= cols && i % cols > 0 ? gap(local[i - 1], local[i - cols]) : 0));
        const p = local.map(world);
        return {p: p, q: p.map((v) => v.slice()), anchors: p.slice(0, cols), down: down, across: across, down2: down2,
            across2: across2, diagonal: diagonal, antidiagonal: antidiagonal};
    }

    /**
     * One step of the cape's free points: on with their speed less the air's drag, down with gravity, and across with
     * the flutter (more at the hem, and the faster the flight).
     *
     * @param {number[][]} p Points now (changed).
     * @param {number[][]} q Points a step ago (changed).
     * @param {number} h The step (s).
     * @param {number} t The time (s).
     * @param {number} speed How fast the shoulders go (m/s).
     * @param {number[]} side Along the shoulders.
     */
    function moveCape(p, q, h, t, speed, side) {
        const cols = CAPE.cols + 1;
        const keep = Math.max(0, 1 - CAPE.drag * h);
        for (let i = cols; i < p.length; i++) {
            const r = Math.floor(i / cols);
            const c = i % cols;
            const wave = 0.5 * CAPE.flutter * speed * (r / CAPE.rows) * Math.sin(r * 0.9 + c * 0.15 - t * 11);
            const ripple = CAPE.ripple * CAPE.flutter * speed * (r / CAPE.rows) * Math.sin(r * 1.1 - c * 0.5 - t * 13);
            for (let j = 0; j < 3; j++) {
                const v = (p[i][j] - q[i][j]) * keep;
                q[i][j] = p[i][j];
                p[i][j] += v + (side[j] * wave + (j === 1 ? ripple - CAPE.gravity : 0)) * h * h;
            }
        }
    }

    /**
     * Never inside the body or the arms: below the shoulders' top each free point stays outside an ellipse round the
     * trunk and the arms (ex across, ez behind), and never in front of the body's middle (in the torso's frame).
     *
     * @param {number[][]} p Points (changed).
     * @param {Object} body capeBody().
     */
    function clearBody(p, body) {
        for (let i = CAPE.cols + 1; i < p.length; i++) {
            capev.set(p[i][0], p[i][1], p[i][2]).applyMatrix4(capeinverse);
            if (capev.y > body.y) {
                continue;
            }
            let changed = false;
            if (capev.z < -0.03) {
                capev.z = -0.03;
                changed = true;
            }
            const e = (capev.x / body.ex) ** 2 + (capev.z / body.ez) ** 2;
            if (e < 1) {
                const k = 1 / Math.sqrt(Math.max(e, 1e-6));
                capev.x *= k;
                capev.z = capev.z * k;
                changed = true;
            }
            if (changed) {
                capev.applyMatrix4(capematrix);
                p[i] = capev.toArray();
            }
        }
    }

    /**
     * How far the costume's own parts stand out behind the back where the cape hangs (m, the torso's frame, +Z behind):
     * a hoodie's hood lay 2 cm through the cape, an astronaut's pack 14.5 cm (owner, 2026-12-15, the cape through the
     * arms; tests/js/avatarcapearms.test.mjs). Read when the cape is hung (first shown).
     *
     * @param {Object} spec Body shape.
     * @returns {number} 0 without a costume part there.
     */
    function wornBack(spec) {
        const sp = shoulderPoint(spec, 0);
        const ax = Math.abs(sp[0]) + CAPE.over;
        const top = sp[1] + CAPE.rise + CAPE.collar;
        group.updateMatrixWorld(true);
        const back = new THREE.Matrix4().copy(group.matrixWorld).invert();
        const m = new THREE.Matrix4();
        const v = new THREE.Vector3();
        let most = 0;
        group.traverse((o) => {
            if (!o.isMesh || o.name !== 'costumepart' || !o.geometry || !o.geometry.attributes.position) {
                return;
            }
            let shown = true;
            o.traverseAncestors((up) => {
                shown = shown && (up.visible || up === group.parent);
            });
            if (!shown || !o.visible) {
                return;
            }
            m.multiplyMatrices(capeinverse, back).multiply(o.matrixWorld);
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                v.fromBufferAttribute(p, i).applyMatrix4(m);
                if (Math.abs(v.x) < ax && v.y < top && v.y > top - CAPE.length && v.z > most) {
                    most = v.z;
                }
            }
        });
        return most;
    }

    /**
     * The arms as the cape keeps out of them, now (the arms are placed before the cape each frame): a capsule for each
     * upper arm (from CAPE.limbs.from of the way down, clear of the shoulder the cape hangs from) and each forearm, in
     * the avatar's frame, as the cape's points are. None without arms of ours (a costume model).
     *
     * @param {Object} spec Body shape.
     * @returns {Object[]} [{a, b, r}]
     */
    function capeArms(spec) {
        if (!upperbody || outfit) {
            return [];
        }
        const thick = limbThickness(spec.radius);
        const L = CAPE.limbs;
        const out = [];
        upperbody.joints.forEach((j) => {
            if (!j || !Array.isArray(j.shoulder) || !Array.isArray(j.elbow) || !Array.isArray(j.wrist)) {
                return;
            }
            const from = [0, 1, 2].map((i) => j.shoulder[i] + (j.elbow[i] - j.shoulder[i]) * L.from);
            out.push({a: from, b: j.elbow, r: L.upper * thick + L.clear, top: {a: j.shoulder, r: L.upper * thick}},
                {a: j.elbow, b: j.wrist, r: L.fore * thick + L.clear});
        });
        return out;
    }

    /**
     * Push the cape's free points out of the arms (capeArms()), each straight out from the arm's middle line; and its
     * top edge (hung from the shoulders) out of the upper arm's skin from the shoulder down, as a raised arm passes it.
     *
     * @param {number[][]} p Points (changed).
     * @param {Object[]} arms capeArms().
     */
    function clearArms(p, arms) {
        const cols = CAPE.cols + 1;
        for (let i = 0; i < p.length; i++) {
            const v = p[i];
            arms.forEach((arm) => {
                if (i < cols && !arm.top) {
                    return;
                }
                const a = i < cols ? arm.top.a : arm.a;
                const r = i < cols ? arm.top.r : arm.r;
                const b = arm.b;
                const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
                const len = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
                const t = Math.max(0, Math.min(1, ((v[0] - a[0]) * ab[0] + (v[1] - a[1]) * ab[1] + (v[2] - a[2]) * ab[2]) / len));
                const d = [0, 1, 2].map((k) => v[k] - a[k] - ab[k] * t);
                const l = Math.hypot(d[0], d[1], d[2]);
                if (l < r) {
                    // Straight out; a point on the middle line goes out behind the arm (the body's back, -Z ahead).
                    const dir = l > 1e-6 ? d.map((x) => x / l) : [0, 0, 1];
                    for (let k = 0; k < 3; k++) {
                        v[k] = a[k] + ab[k] * t + dir[k] * r;
                    }
                }
            });
        }
    }

    /**
     * Keep two points of the cape length apart, moving both halfway (or only the second when the first is pinned).
     *
     * @param {number[]} a A point (changed).
     * @param {number[]} b A point (changed).
     * @param {number} length The length between them.
     * @param {boolean} pinned a stays where it is.
     * @param {number} least Only keep them at least this share of length apart (0: exactly length).
     */
    function keepLength(a, b, length, pinned, least = 0) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const l = Math.hypot(d[0], d[1], d[2]) || 1e-9;
        if (least > 0 && l >= least * length) {
            return;
        }
        const k = (l - (least > 0 ? least * length : length)) / l;
        for (let j = 0; j < 3; j++) {
            if (pinned) {
                b[j] -= d[j] * k;
            } else {
                a[j] += d[j] * k / 2;
                b[j] -= d[j] * k / 2;
            }
        }
    }

    /**
     * The head moved by the pokes still settling: back or forwards with the trunk's lean (the seated
     * spine leans from the seat towards the head, placeBody()), sideways with its tilt, and turned away by its own
     * pitch, roll and yaw (in the body's frame). Sets pokeframe for the rest of the frame.
     *
     * @param {number[]} h Head pose [x, y, z, qx, qy, qz, qw].
     * @returns {number[]}
     */
    function pokedHead(h) {
        const at = now();
        pokes = pokes.filter((p) => at - p.at < MOTION.POKE.settle);
        pokeframe = pokes.length ? MOTION.pokeFrame(pokes, at) : null;
        if (!pokeframe || !pokeframe.weight) {
            pokeframe = null;
            return h;
        }
        const f = pokeframe;
        const spec = BODIES[bodyshape] || BODIES.capsule;
        // From the seat to the head: the radius the head swings on as the trunk leans.
        const reach = bodydrop + spec.length / 2 + spec.radius;
        const moved = bodyPoint([h[0], h[1], h[2]], bodyyaw, [-Math.sin(f.tilt) * reach, -(2 - Math.cos(f.lean) -
            Math.cos(f.tilt)) * reach, Math.sin(f.lean) * reach]);
        const turn = new THREE.Quaternion().setFromAxisAngle(yaxis, bodyyaw);
        const local = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.head.pitch + f.lean, f.head.yaw, f.head.roll +
            f.tilt, 'YXZ'));
        const q = new THREE.Quaternion(h[3], h[4], h[5], h[6]).normalize()
            .premultiply(turn.clone().invert()).premultiply(local).premultiply(turn);
        return [moved[0], moved[1], moved[2], q.x, q.y, q.z, q.w];
    }

    /**
     * The resting hands moved by the pokes (never a tracked hand: that is the person's own).
     *
     * @param {boolean} immersive The peer is in VR, MR or AR.
     */
    function pokeHands(immersive) {
        if (!pokeframe || immersive) {
            return;
        }
        hands.forEach((hand) => {
            const v = pokeframe.hands[hand.side];
            if (hand.holder.visible && v) {
                const d = bodyPoint([0, 0, 0], bodyyaw, v);
                hand.holder.position.x += d[0];
                hand.holder.position.y += d[1];
                hand.holder.position.z += d[2];
            }
        });
    }

    /**
     * A poke to play: the part hit, kept until it has settled.
     *
     * @param {number[]} at Where, in the body's frame.
     * @param {number[]} push The way pushed, in the body's frame.
     * @param {number} ago How long ago (ms).
     * @returns {Object} {part, side}
     */
    function addPoke(at, push, ago) {
        const region = MOTION.pokeRegion(at.map(Number), pokeJoints());
        pokes.push(Object.assign({}, region, {push: push.map(Number), at: now() - Math.max(0, Number(ago) || 0)}));
        return region;
    }

    /**
     * Where the parts a poke can hit are now, in the body's frame (MOTION.pokeRegion()).
     *
     * @returns {Object} joints
     */
    function pokeJoints() {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const c = Math.cos(bodyyaw);
        const s = Math.sin(bodyyaw);
        const local = (p) => {
            const d = [p[0] - bodycentre[0], p[1] - bodycentre[1], p[2] - bodycentre[2]];
            return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
        };
        const half = spec.length / 2 + spec.radius;
        const arms = upperbody ? upperbody.joints : [{}, {}];
        const legs = lowerbody ? lowerbody.joints : [{}, {}];
        const sp = shoulderPoint(spec, 0);
        const hip = [0, -half, 0];
        const or = (v, fallback) => (Array.isArray(v) ? local(v) : fallback);
        return {
            head: local([head.position.x, head.position.y, head.position.z]),
            headradius: HEAD_RADIUS * head.scale.x,
            neck: [0, half, 0],
            hips: hip,
            shoulders: [0, 1].map((k) => or(arms[k].shoulder, [(k === 1 ? 1 : -1) * Math.abs(sp[0]), sp[1], 0])),
            elbows: [0, 1].map((k) => or(arms[k].elbow, [(k === 1 ? 1 : -1) * 0.25, 0, 0])),
            wrists: [0, 1].map((k) => or(arms[k].wrist, [(k === 1 ? 1 : -1) * 0.25, -0.2, 0])),
            knees: [0, 1].map((k) => or(legs[k].knee, [(k === 1 ? 1 : -1) * 0.1, -half, -0.4])),
            ankles: [0, 1].map((k) => or(legs[k].ankle, [(k === 1 ? 1 : -1) * 0.1, -half - 0.4, -0.45])),
        };
    }

    /**
     * The head pose with the move being played: the whole avatar moved and turned by the move's root,
     * in the frame where the move started. Updates danceframe (null when no move plays).
     *
     * @param {number[]} raw Head pose.
     * @returns {number[]} Head pose to draw.
     */
    function dancedHead(raw) {
        danceframe = null;
        if (!dance) {
            return raw;
        }
        const elapsed = now() - dance.start;
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const sp = shoulderPoint(spec, 0);
        const grown = videoHeadScale(headgrow);
        const hatbox = builthat && builthat.box ? {
            min: builthat.box.min.map((v, i) => v * grown.scale + (i === 1 ? bodydrop + grown.lift : 0)),
            max: builthat.box.max.map((v, i) => v * grown.scale + (i === 1 ? bodydrop + grown.lift : 0)),
        } : null;
        const frame = MOTION.moveFrame(dance.name, elapsed, {shoulder: [-sp[0], sp[1], 0], hipx: hipPoint(spec)[0],
            head: [0, bodydrop + grown.lift, 0], radius: spec.radius, hat: hatbox});
        if (dance.stopat !== undefined) {
            // Stopped early: it fades out from where it was.
            frame.weight *= Math.max(0, 1 - (now() - dance.stopat) / MOTION.STOP_MS);
        }
        if (!frame.weight) {
            if (elapsed > 0) {
                dance = null;
            }
            return raw;
        }
        if (!dancehome) {
            quaternion.set(raw[3], raw[4], raw[5], raw[6]).normalize();
            forward.set(0, 0, -1).applyQuaternion(quaternion);
            dancehome = {x: raw[0], z: raw[2], yaw: Math.atan2(-forward.x, -forward.z)};
        }
        danceframe = frame;
        const w = frame.weight;
        const c = Math.cos(dancehome.yaw);
        const s = Math.sin(dancehome.yaw);
        const r = frame.root;
        const turned = new THREE.Quaternion(raw[3], raw[4], raw[5], raw[6]).normalize()
            .premultiply(new THREE.Quaternion().setFromAxisAngle(yaxis, Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw)) * w));
        return [raw[0] + (r.x * c + r.z * s) * w, raw[1] + r.y * w, raw[2] + (-r.x * s + r.z * c) * w,
            turned.x, turned.y, turned.z, turned.w];
    }

    /**
     * The moves this avatar can play now: none with a hand raised; seated only those marked seated (the wave);
     * the hat tip only with a hat on.
     *
     * @returns {string[]}
     */
    function availableMoves() {
        if (raise.on || action) {
            return [];
        }
        if (seat || seatweight > 0) {
            return Object.keys(MOTION.MOVES).filter((n) => MOTION.MOVES[n].seated);
        }
        const hat = !!(builthat || modelhat);
        return Object.keys(MOTION.MOVES).filter((n) => !MOTION.MOVES[n].hat || hat);
    }

    /**
     * Where the move being played plants the feet (room [x, z]), or null.
     *
     * @returns {Object[]|null} [left, right] {at, lift, pitch, weight} or null each.
     */
    function danceFeet() {
        if (!danceframe || !danceframe.feet || !dancehome || seat || seatweight > 0) {
            return null;
        }
        return danceframe.feet.map((f) => (f ? {
            at: [dancehome.x + f.x * Math.cos(dancehome.yaw) + f.z * Math.sin(dancehome.yaw),
                dancehome.z - f.x * Math.sin(dancehome.yaw) + f.z * Math.cos(dancehome.yaw)],
            lift: f.lift || 0,
            pitch: f.pitch || 0,
            weight: danceframe.weight,
        } : null));
    }

    /**
     * The frame of the action being played (act()), or null; ends the action when it is over (an armhold lets go).
     *
     * @returns {Object|null} MOTION.actionFrame()
     */
    function actionNow() {
        if (!action) {
            lastaction = null;
            return null;
        }
        const spec = BODIES[bodyshape] || BODIES.capsule;
        const sp = shoulderPoint(spec, 0);
        const body = {shoulder: [-sp[0], sp[1], 0], hipx: hipPoint(spec)[0], seat: seatLift(spec)};
        const at = now();
        const frameOf = (played) => {
            const frame = MOTION.actionFrame(played.name, at - played.start, body, played.options);
            if (played.stopat !== undefined) {
                // Ended early, or a held one ended: it fades out from where it was.
                frame.weight *= Math.max(0, 1 - (at - played.stopat) / MOTION.ACT_STOP_MS);
            }
            return frame;
        };
        let frame = frameOf(action);
        if (lastaction && at < lastaction.until) {
            // The action it replaced gives way to it: the blend alone takes it from one to the other (its own fade in
            // on top would hold it back, then rush it).
            const u = 1 - (lastaction.until - at) / MOTION.ACT_BLEND_MS;
            frame = MOTION.mixFrames(frameOf(lastaction), Object.assign({}, frame, {weight: 1}), u * u * (3 - 2 * u),
                body.shoulder);
        } else {
            lastaction = null;
        }
        if (!frame.weight && at - action.start > 0) {
            endAction();
            return null;
        }
        return frame;
    }

    /**
     * End the action at once (an armhold lets go of the arm).
     */
    function endAction() {
        if (action && HOLDING_ACTIONS.indexOf(action.name) >= 0 && !heldobjects.length) {
            setHoldPoints([null, null]);
        }
        action = null;
        actframe = null;
        lastaction = null;
    }

    /**
     * Where the body's centre is when it sits on the floor at the place the head pose stands on.
     *
     * @param {number[]} raw The head pose given (standing).
     * @returns {number[]} [x, y, z]
     */
    function floorCentre(raw) {
        const spec = BODIES[bodyshape] || BODIES.capsule;
        let floor = raw[1] - STANDING_HEAD_HEIGHT;
        if (givenground !== null) {
            floor = givenground;
        } else if (ground !== null) {
            floor = ground;
        }
        return [raw[0], floor + seatLift(spec), raw[2]];
    }

    /**
     * The head pose with the action being played: down on the floor (a fall), the head on the leaning spine of a body
     * sitting at the place.
     *
     * @param {number[]} h Head pose (with a move's offset).
     * @param {number[]} raw The head pose given (standing).
     * @returns {number[]} Head pose to draw.
     */
    function actedHead(h, raw) {
        if (!actframe || !(actframe.floor > 0)) {
            return h;
        }
        const f = actframe.floor * actframe.weight;
        quaternion.set(h[3], h[4], h[5], h[6]).normalize();
        forward.set(0, 0, -1).applyQuaternion(quaternion);
        const facing = Math.hypot(forward.x, forward.z) > MIN_YAW_LENGTH ? Math.atan2(-forward.x, -forward.z) : yaw;
        const top = bodyPoint(floorCentre(raw), facing, torsoFrame([0, bodydrop, 0], 0, actframe.lean * actframe.weight));
        return [h[0] + (top[0] - h[0]) * f, h[1] + (top[1] - h[1]) * f, h[2] + (top[2] - h[2]) * f, h[3], h[4], h[5], h[6]];
    }

    /**
     * Where the action being played plants the feet (room [x, z]), from the place the head pose stands on, or null.
     *
     * @returns {Object[]|null} [left, right] {at, lift, pitch, weight} or null each.
     */
    function actFeet() {
        if (!actframe || !actframe.feet || !(actframe.feetweight > 0) || seat || seatweight > 0 || !lastpose) {
            return null;
        }
        const raw = lastpose.h;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        return actframe.feet.map((f) => (f ? {
            at: [raw[0] + f.x * c + f.z * s, raw[2] - f.x * s + f.z * c],
            lift: f.lift || 0,
            pitch: f.pitch || 0,
            weight: actframe.feetweight * actframe.weight,
        } : null));
    }

    /**
     * Another avatar's arms where hands take hold of them, in the room: [left, right] each {upper, fore, back} or null.
     *
     * @param {Object} of Their avatar.
     * @returns {Array|null} Null for nobody (or ourselves).
     */
    function armsOf(of) {
        if (!of || of === avatar || typeof of.armPoints !== 'function') {
            return null;
        }
        const room = group.parent;
        if (room) {
            room.updateMatrixWorld();
        }
        const inRoom = (p) => {
            if (!Array.isArray(p)) {
                return null;
            }
            const v = new THREE.Vector3(p[0], p[1], p[2]);
            if (room) {
                room.worldToLocal(v);
            }
            return [v.x, v.y, v.z];
        };
        return [0, 1].map((side) => {
            const p = of.armPoints(SIDES[side]);
            return p ? {upper: inRoom(p.upper), fore: inRoom(p.fore), back: inRoom(p.back) || inRoom(p.upper)} : null;
        });
    }

    /**
     * Which of another's arms our hands take (the nearer, or the side asked for), and which of our hands is nearer it.
     *
     * @param {Array} arms As armsOf().
     * @param {string} asked 'left' or 'right', or anything else for the nearer.
     * @returns {Object|null} {side (theirs, 0 left), near (our hand, 0 left)} or null when that arm is not there.
     */
    function heldSide(arms, asked) {
        const away = (arm) => (arm ? Math.hypot(arm.upper[0] - bodycentre[0], arm.upper[2] - bodycentre[2]) : Infinity);
        let side = away(arms[0]) <= away(arms[1]) ? 0 : 1;
        if (SIDES.indexOf(asked) >= 0) {
            side = SIDES.indexOf(asked);
        }
        if (!arms[side]) {
            return null;
        }
        return {side: side, near: toBody(arms[side].upper)[0] >= 0 ? 1 : 0};
    }

    /**
     * Where the hands hold the arm of the person held (armhold): the hand nearer them on the upper arm, the other on
     * the forearm; [null, null] when that person has no arms to hold.
     *
     * @returns {Array} [left, right] each [x, y, z] (room) or null.
     */
    function armholdPoints() {
        const opts = action && action.options ? action.options : {};
        const arms = armsOf(opts.of);
        const held = arms ? heldSide(arms, opts.side) : null;
        if (!held) {
            return [null, null];
        }
        const points = [null, null];
        points[held.near] = arms[held.side].upper;
        points[1 - held.near] = arms[held.side].fore;
        return points;
    }

    /**
     * Where the hands are on the person shoved (shove): from where an arm hold has them (the near hand on the upper arm,
     * the other on the forearm) to their back (the near hand behind that shoulder, the other in the middle of the back),
     * then shoved forwards from where they were when the shove began; [null, null] once let go, or with nobody to shove.
     *
     * @returns {Array} [left, right] each [x, y, z] (room) or null.
     */
    function shovePoints() {
        const opts = action && action.options ? action.options : {};
        const arms = actframe && actframe.grip > 0 ? armsOf(opts.target) : null;
        const held = arms ? heldSide(arms, opts.side) : null;
        if (!held) {
            return [null, null];
        }
        const arm = arms[held.side];
        const other = arms[1 - held.side];
        const middle = other ? arm.back.map((v, k) => (v + other.back[k]) / 2) : arm.back;
        const mix = (a, b) => a.map((v, k) => v + (b[k] - v) * actframe.to);
        const points = [null, null];
        points[held.near] = mix(arm.upper, arm.back);
        points[1 - held.near] = mix(arm.fore, middle);
        if (!(actframe.push > 0)) {
            action.pushed = null;
            return points;
        }
        // Shoved on from where the hands were when the shove began (the person moves away under them).
        action.pushed = action.pushed || points;
        const ahead = [-Math.sin(yaw) * actframe.push, 0, -Math.cos(yaw) * actframe.push];
        return action.pushed.map((p) => [p[0] + ahead[0], p[1], p[2] + ahead[2]]);
    }

    /**
     * Whether an action can play now (act()).
     *
     * @param {string} name Action name.
     * @param {Object} opts Its options.
     * @param {number} ago How long ago it started (ms).
     * @returns {boolean}
     */
    function canAct(name, opts, ago) {
        if (!Object.prototype.hasOwnProperty.call(MOTION.ACTIONS, name) || seat || seatweight > 0 || outfit) {
            return false;
        }
        const spec = MOTION.ACTIONS[name];
        if (spec.after && !(action && spec.after.indexOf(action.name) >= 0 && action.stopat === undefined)) {
            return false;
        }
        if (name === 'armhold' && !(opts.of && typeof opts.of.armPoints === 'function' && opts.of !== avatar)) {
            return false;
        }
        return !!spec.hold || ago < spec.duration;
    }

    /**
     * Being walked out (heldwalk): each guard given takes hold of its arm of ours, unless holding one already.
     *
     * @param {Array} by [the avatar holding our left arm, the one holding our right], either null.
     * @returns {boolean[]} [left, right]: that arm is held.
     */
    function takenBy(by) {
        return [0, 1].map((side) => {
            const guard = by[side];
            if (!guard || guard === avatar || typeof guard.act !== 'function') {
                return false;
            }
            return guard.acting() === 'armhold' || guard.act('armhold', {of: avatar, side: SIDES[side]}) > 0;
        });
    }

    /**
     * The idle fidget to play now: none while an action has the body (all but an armhold).
     *
     * @returns {Object|null} As idleFidget().
     */
    function actionIdle() {
        // Asked every frame all the same, so it knows when the action began and ended (fidgetBusy()).
        const idle = idleFidget(now());
        return actframe && action.name !== 'armhold' ? null : idle;
    }

    /**
     * Put the hands on the arm held (armhold) or the person shoved (shove), read again this frame.
     */
    function holdArm() {
        if (actframe && action.name === 'armhold') {
            setHoldPoints(armholdPoints());
        } else if (actframe && action.name === 'shove') {
            setHoldPoints(shovePoints());
        }
    }

    /**
     * Where a move or an action plants the feet, or null.
     *
     * @returns {Object[]|null} As danceFeet().
     */
    function plantedFeet() {
        return danceFeet() || actFeet();
    }

    /**
     * What a costume's hanging cloth sits on: the seat while seated, the floor while sitting on it after a fall (so a
     * shirt's hem bunches on the lap and a skirt lies over the thighs, as in a chair, not out to the feet like a brim).
     *
     * @returns {Object|null} {weight (0..1), top (y it rests on)} or null standing.
     */
    function clothSeat() {
        if (seatweight > 0 && lastseat) {
            // Its footprint too: a robe falls over a chair's edges (a bench, wide, has no sides; a back stops it).
            return {weight: seatweight, top: lastseat.position[1], at: [lastseat.position[0], lastseat.position[2]],
                wide: lastseat.wide, back: lastseat.back, close: wears(WARDROBE.LAPS)};
        }
        if (actframe && actframe.floor > 0 && lastpose) {
            const spec = BODIES[bodyshape] || BODIES.capsule;
            // Sitting until the body is half way up (getting up, the knees are as high as seated).
            return {weight: Math.min(1, 2 * actframe.floor) * actframe.weight, top: floorCentre(lastpose.h)[1] - seatLift(spec)};
        }
        return null;
    }

    /**
     * How far up the knees bend for legs in front on the floor (an action's), 0..1.
     *
     * @returns {number}
     */
    function kneeUp() {
        return actframe ? actframe.kneeup * actframe.weight : 0;
    }

    /**
     * How far above the head's centre the name tag goes, and where the top of the head and whatever
     * is on it (a hat, an outfit) is, for markers over the avatar. The name tag and the speaking ring
     * stay just above the head (however big it is), a model hat and the outfit.
     *
     * @param {Object} grown videoHeadScale(): {scale, lift}.
     * @param {number} size The head's scale besides the video's (a body costume, the designed head).
     * @param {boolean} device The outfit is a device (no head, no hat).
     * @param {number} headscale A body costume's head scale (the model hat ignores the designed head).
     * @returns {Object} {tag, crown} in metres above the head's centre.
     */
    function headMarks(grown, size, device, headscale) {
        const lift = grown.lift * headscale;
        let tag = LABEL_HEIGHT + lift + (grown.scale * size - 1) * HEAD_RADIUS;
        let crown = lift + grown.scale * size * HEAD_RADIUS;
        if (modelhat && !device) {
            tag = Math.max(tag, lift + modelhat.top * grown.scale * headscale + LABEL_CLEAR);
            crown = Math.max(crown, lift + modelhat.top * grown.scale * headscale);
        }
        if (builthat && !device) {
            tag = Math.max(tag, lift + builthat.top * grown.scale * size + LABEL_CLEAR);
            crown = Math.max(crown, lift + builthat.top * grown.scale * size);
        }
        if (outfit) {
            tag = Math.max(tag, outfit.top + LABEL_CLEAR);
            crown = Math.max(crown, outfit.top);
        }
        return {tag: tag, crown: crown};
    }

    /**
     * How much of a fidget's lean the trunk takes: all of it unless that turns the trunk away from the head, so that the
     * neck leans from it by more than IDLE_LEAN_GIVE more than without the fidget. The head is where the visitor's head
     * is (a desktop camera stays put), so a fidget that sat the trunk up out of a reclined seat (the watch and phone
     * checks lean 0.7 of the seat's lean back) left the head 13 cm behind the trunk's axis, the neck a long diagonal out
     * through the back of the collar (2026-12-15: seen with the tailcoat, seated).
     *
     * @param {Object} spec The body shape (BODIES).
     * @param {number[]} h The head pose.
     * @param {number} lean The trunk's lean before the fidget (radians).
     * @param {number} extra The fidget's lean (radians).
     * @returns {number} The lean to add (radians).
     */
    function idleLean(spec, h, lean, extra) {
        if (!extra) {
            return 0;
        }
        const half = spec.length / 2 + spec.radius;
        // The angle between the trunk's up and the way from its top to the head.
        const angle = (add) => {
            const top = bodyPoint(bodycentre, bodyyaw, torsoFrame([0, half, 0], 0, lean + add));
            const up = bodyPoint([0, 0, 0], bodyyaw, torsoFrame([0, 1, 0], 0, lean + add));
            const to = [h[0] - top[0], h[1] - top[1], h[2] - top[2]];
            const l = Math.hypot(to[0], to[1], to[2]) || 1;
            return Math.acos(Math.max(-1, Math.min(1, (to[0] * up[0] + to[1] * up[1] + to[2] * up[2]) / l)));
        };
        const most = angle(0) + IDLE_LEAN_GIVE;
        if (angle(extra) <= most) {
            return extra;
        }
        // The largest share of it that keeps the neck within its give.
        let low = 0;
        let high = 1;
        for (let i = 0; i < 8; i++) {
            const mid = (low + high) / 2;
            if (angle(extra * mid) <= most) {
                low = mid;
            } else {
                high = mid;
            }
        }
        return extra * low;
    }

    /**
     * The follow view's facing (FOLLOW_FACE): turn the body (travelturn, from the look) to the way the head moves, at
     * any speed; stopped for FOLLOW_FACE.settle, back to the look.
     *
     * @param {number[]} raw The head as posed.
     * @param {number} dt Seconds since the last frame.
     */
    function followTurn(raw, dt) {
        if (follow.x === null || dt === 0) {
            follow.vx = 0;
            follow.vz = 0;
        } else {
            const k = 1 - Math.exp(-dt / FOLLOW_FACE.smooth);
            const vx = (raw[0] - follow.x) / dt;
            const vz = (raw[2] - follow.z) / dt;
            // A jump (a teleport) is no walk.
            if (Math.hypot(vx, vz) < 20) {
                follow.vx += (vx - follow.vx) * k;
                follow.vz += (vz - follow.vz) * k;
            }
        }
        follow.x = raw[0];
        follow.z = raw[2];
        const speed = Math.hypot(follow.vx, follow.vz);
        follow.moving = speed > (follow.moving ? FOLLOW_FACE.stop : FOLLOW_FACE.start);
        if (follow.moving) {
            follow.stopped = 0;
            follow.turn = Math.atan2(-follow.vx, -follow.vz) - yaw;
        } else {
            follow.stopped += dt;
            if (follow.stopped >= FOLLOW_FACE.settle) {
                follow.turn = 0;
            }
        }
        const want = Math.atan2(Math.sin(follow.turn - travelturn), Math.cos(follow.turn - travelturn));
        if (reducedMotion() || dt === 0) {
            travelturn += want;
        } else {
            const most = FOLLOW_FACE.rate * dt;
            travelturn += Math.max(-most, Math.min(most, want * (1 - Math.exp(-dt / FOLLOW_FACE.ease))));
        }
        travelturn = Math.atan2(Math.sin(travelturn), Math.cos(travelturn));
    }

    /**
     * Put the head, body and hands where the last pose says.
     */
    function applyPose() {
        const raw = lastpose.h;
        actframe = actionNow();
        idleframe = actionIdle();
        choosePosture();
        const h = pokedHead(bentHead(seatedHead(actedHead(dancedHead(raw), raw))));
        // A device has no head to grow (its screen is big already); a body costume scales the head.
        const device = !!outfit && outfit.layout !== 'body';
        const grown = device ? {scale: 1, lift: 0} : videoHeadScale(headgrow);
        const headscale = outfit && outfit.layout === 'body' ? outfit.value.extras.headscale : 1;
        head.position.set(h[0], h[1] + grown.lift * headscale, h[2]);
        const designed = look && !outfit ? DESIGNED_HEAD : 1;
        head.scale.setScalar(grown.scale * headscale * designed);
        placeShadow(shadowHead(raw, h));
        quaternion.set(h[3], h[4], h[5], h[6]).normalize();
        head.quaternion.copy(quaternion);
        forward.set(0, 0, -1).applyQuaternion(quaternion);
        if (Math.hypot(forward.x, forward.z) > MIN_YAW_LENGTH) {
            yaw = Math.atan2(-forward.x, -forward.z);
        }
        moveHead(h);
        placeBody(h, raw);
        if (facetravel && seatweight === 0) {
            // Facing the way walked in the follow view, the head turns with the body and leads towards the look a little
            // (FOLLOW_FACE.lead), never over the shoulder.
            const turn = Math.atan2(Math.sin(yaw - bodyyaw), Math.cos(yaw - bodyyaw));
            const keep = Math.max(-FOLLOW_FACE.lead, Math.min(FOLLOW_FACE.lead, turn));
            if (keep !== turn) {
                head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(yaxis, keep - turn));
            }
        }
        body.position.set(bodycentre[0], bodycentre[1], bodycentre[2]);
        body.rotation.set(0, bodyyaw, 0);
        // The outfit hangs from the head like the body; a floating device also tilts a little.
        outfitholder.position.set(h[0], h[1], h[2]);
        outfitholder.rotation.set(outfit && outfit.layout === 'device' ? devicePitch([forward.x, forward.y, forward.z]) : 0,
            yaw, 0);
        const marks = headMarks(grown, headscale * designed, device, headscale);
        label.position.set(h[0], h[1] + marks.tag, h[2]);
        const crown = marks.crown;
        crownpoint = [h[0], h[1] + crown, h[2]];
        ring.position.set(h[0], 0, h[2]);
        markgroup.position.set(h[0], 0, h[2]);
        placeMarks();
        placeRing();
        const immersive = lastmode === 'vr' || lastmode === 'mr' || lastmode === 'ar';
        const at = now();
        const dt = handclock === null ? 0 : Math.min(0.5, Math.max(0, (at - handclock) / 1000));
        handclock = at;
        holdObjects(h);
        holdArm();
        hands.forEach((hand) => placeHand(hand, immersive, at, dt));
        pokeHands(immersive);
        placeArms(h, grown.scale * headscale * designed, immersive, at);
        placeCape(at);
        if (flymode === 'noclip') {
            ghost();
        }
        if (accessories) {
            accessories.update({arms: upperbody ? upperbody.joints : null, legs: lowerbody ? lowerbody.joints : null,
                yaw: bodyyaw, gait: gait, still: reducedMotion(), hidden: !!outfit});
        }
    }

    /**
     * From a hand's holder to the wrist the arm meets, along the hand's own wrist axis (its +Z: the
     * grip frame's, behind the fingers), however the hand is turned: up beside a resting hand, below a
     * raised one. A round hand is met at the top of its ball, so the cuff touches it.
     *
     * @param {Object} hand Hand entry (its holder turned).
     * @param {boolean} immersive The peer is in VR, MR or AR (a tracked hand: its wrist further back).
     * @returns {Object} THREE.Vector3 (room).
     */
    function handWrist(hand, immersive) {
        const reach = hand.style === 'sphere' ? HAND_RADIUS * 0.7 : (immersive ? 0.07 : 0.05) * HAND_SCALE;
        return new THREE.Vector3(0, 0, reach).applyQuaternion(hand.holder.quaternion);
    }

    /**
     * Keep a hand posed here (a move, a gesture, a fidget, holding) within how far a wrist bends (WRIST_LIMIT), against
     * its forearm as just solved: the hand turns about its wrist, which stays where it was, so the arm still reaches the
     * same point. A tracked hand is the person's own and is never changed (the caller does not ask for one).
     *
     * @param {Object} hand Hand entry (its holder placed).
     * @param {number[]} elbow The arm's elbow this frame [x, y, z] (room).
     * @returns {boolean} Whether the hand was turned.
     */
    function limitWrist(hand, elbow) {
        if (!hand.holder.visible || !hand.mesh) {
            return false;
        }
        const q = hand.holder.quaternion;
        const wrist = limitwrist.copy(hand.holder.position).add(handWrist(hand, false));
        limitfore.set(wrist.x - elbow[0], wrist.y - elbow[1], wrist.z - elbow[2]);
        if (limitfore.lengthSq() < 1e-8) {
            return false;
        }
        // The forearm in the hand's frame: straight on, it runs along the fingers (-Z); bent towards the palm, it comes
        // up out of the back (+Y).
        limitfore.normalize().applyQuaternion(limitturn.copy(q).invert());
        let ahead = -limitfore.z;
        let up = limitfore.y;
        if (ahead < 0.05) {
            // Folded back past a right angle: which way is unclear. Keep the way it was held at the limit last frame (so
            // a fold that wavers about straight back does not flip the hand from one limit to the other), else a wrist
            // folds towards the palm.
            ahead = 0.05;
            if (hand.wristfold) {
                up = hand.wristfold * Math.max(Math.abs(up), 0.3);
            } else if (Math.abs(up) < 0.3 && Math.abs(limitfore.x) < 0.3) {
                up = 1;
            }
        }
        const flex = Math.atan2(up, ahead);
        const side = Math.atan2(limitfore.x, ahead);
        const bentflex = Math.max(-WRIST_LIMIT.extend, Math.min(WRIST_LIMIT.flex, flex));
        const bentside = Math.max(-WRIST_LIMIT.side, Math.min(WRIST_LIMIT.side, side));
        hand.wristfold = bentflex === flex ? 0 : Math.sign(bentflex);
        if (bentflex === flex && bentside === side) {
            return false;
        }
        limitwant.set(Math.tan(bentside), Math.tan(bentflex), -1).normalize();
        // Turn the hand so the forearm lies at the limit in its frame: q' = q * (want → forearm).
        q.multiply(limitturn.setFromUnitVectors(limitwant, limitfore));
        hand.holder.position.copy(wrist).sub(handWrist(hand, false));
        return true;
    }

    /**
     * Where the arm's wrist ends inside a hand's palm (avatarbody createUpperBody() hands), so it bends into the hand.
     *
     * @param {Object} hand Hand entry (its holder placed).
     * @returns {Object|null} {centre, along, across, rx, ry, material, surface: the palm's field in room coordinates (for
     *     the arm's wrist to take its shading), or null}, or null for a hidden hand.
     */
    function wristEnd(hand) {
        if (!hand.holder.visible || !hand.mesh) {
            return null;
        }
        const end = HANDS.handWristEnd(hand.style);
        const size = hand.mesh.scale.x || 1;
        const q = hand.holder.quaternion;
        const centre = new THREE.Vector3(0, end.y * size, end.z * size).applyQuaternion(q).add(hand.holder.position);
        const along = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        const across = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        const material = Array.isArray(hand.mesh.material) ? hand.mesh.material[0] : hand.mesh.material;
        const field = HANDS.palmSurface(hand.style);
        let surface = null;
        if (field) {
            // Into the hand's grip frame (the left hand is the right one mirrored), and its normal back out.
            const mirror = hand.side === 0 ? -1 : 1;
            const position = hand.holder.position.clone();
            const turn = q.clone();
            const back = q.clone().invert();
            const local = new THREE.Vector3();
            const normal = new THREE.Vector3();
            const n = [0, 0, 0];
            surface = (x, y, z, out) => {
                local.set(x, y, z).sub(position).applyQuaternion(back).divideScalar(size);
                const w = field(local.x * mirror, local.y, local.z, n);
                if (w > 0) {
                    normal.set(n[0] * mirror, n[1], n[2]).applyQuaternion(turn);
                    out[0] = normal.x;
                    out[1] = normal.y;
                    out[2] = normal.z;
                }
                return w;
            };
        }
        return {centre: centre.toArray(), along: along.toArray(), across: across.toArray(), rx: end.rx * size,
            ry: end.ry * size, material: material, surface: surface};
    }

    /**
     * Reach the arms to the hands just placed: a tracked hand's wrist is behind the hand along its
     * grip, a resting hand's wrist is just above it, a hidden hand lets the arm hang.
     *
     * @param {number[]} h Head pose.
     * @param {number} headgrowth Head scale (the camera video and a body costume grow it).
     * @param {boolean} immersive The peer is in VR, MR or AR.
     * @param {number} at Now (ms).
     */
    function placeArms(h, headgrowth, immersive, at) {
        if (!upperbody) {
            return;
        }
        upperbody.setVisible(!outfit);
        if (lowerbody) {
            lowerbody.setVisible(!outfit);
        }
        if (garment && garment.cloth) {
            // A model costume brings its own body: the plain clothes' hem hides with the body.
            garment.cloth.mesh.visible = !outfit;
        }
        if (outfit) {
            return;
        }
        const wrists = hands.map((hand) => {
            if (!hand.holder.visible) {
                return null;
            }
            // The arm meets the hand at its wrist, along the hand's own wrist axis however it is turned.
            const offset = handWrist(hand, immersive);
            const p = hand.holder.position;
            return [p.x + offset.x, p.y + offset.y, p.z + offset.z];
        });
        const handends = hands.map((hand) => wristEnd(hand));
        const spec = BODIES[bodyshape] || BODIES.capsule;
        // Breathing goes on under reduced motion (at half depth), the weight shift does not.
        const idle = idleTime(at);
        const depth = breathDepth();
        const sway = reducedMotion() ? 0 : 1;
        const shifts = bodyShifts();
        const tilt = shifts.tilt + flybank * flyBlend();
        if (torso) {
            torso.update(idle, bodylean, tilt, depth, sway, thighsFolded(lowerbody),
                shoulderTurn(gait) * (1 - Math.min(1, seatweight)));
        }
        upperbody.update({
            head: [h[0], h[1], h[2]],
            headcentre: [head.position.x, head.position.y, head.position.z],
            headturn: [head.quaternion.x, head.quaternion.y, head.quaternion.z, head.quaternion.w],
            headradius: HEAD_RADIUS * headgrowth,
            yaw: bodyyaw,
            body: {drop: bodydrop, radius: spec.radius, length: spec.length},
            centre: bodycentre,
            gait: gait,
            wrists: wrists,
            hands: handends,
            now: idle,
            depth: depth,
            sway: sway,
            lean: bodylean,
            seed: motionseed,
            loose: hands.map((hand) => hand.free),
            lap: seatweight,
            tilt: tilt,
            poles: armpoles,
            // A hand posed here bends at its wrist only so far, against the elbow just solved (never a tracked hand).
            limit: immersive ? null : (side, elbow) => (limitWrist(hands[side], elbow) ? wristEnd(hands[side]) : null),
        });
        if (lowerbody) {
            lowerbody.update({
                centre: bodycentre,
                // Seated, the legs keep the seat's way while the chest turns after the head.
                yaw: legyaw,
                body: spec,
                // A flier's legs hang from the hips (fly): the floor far below would pull them straight down.
                ground: ground === null || flyweight > 0 ? h[1] - STANDING_HEAD_HEIGHT : ground,
                treads: giventreads,
                gait: gait,
                now: idle,
                depth: depth,
                sway: sway,
                cross: shifts.cross,
                lean: bodylean,
                seat: seatweight > 0 ? {weight: seatweight, ground: lastseat ? seatFloor(lastseat) : ground,
                    legs: [0, 1].map((side) => ({apart: postureValue((p) => p.legs[side].apart),
                        foot: postureValue((p) => p.legs[side].foot), toe: postureValue((p) => p.legs[side].toe)}))} : null,
                tilt: tilt,
                planttilt: shifts.planttilt + flybank * flyBlend(),
                plantlean: bodylean - shifts.idlelean,
                feet: plantedFeet(),
                base: bentBase(),
                kneeup: kneeUp(),
                fly: flyBlend(),
            });
            if (garment && garment.cloth) {
                // Hung from the torso's waist: its yaw and tilt (with the legs' yaw, seated, a hem stood off one hip and
                // sank into the other).
                garment.cloth.update({centre: bodycentre, yaw: bodyyaw, thick: limbThickness(spec.radius),
                    body: {radius: spec.radius, length: spec.length, depth: TORSO_DEPTH, radiusAt: (y) => torsoRadiusAt(spec, y),
                        waistradius: torsoRadiusAt(spec, WAIST * (spec.length / 2 + spec.radius)) + 0.006},
                    legs: lowerbody.joints,
                    seat: clothSeat(), floor: ground === null ? undefined : ground, lean: bodylean,
                    // The torso's sideways tilt (the idle weight shift and a move's), as torso.update() turns it.
                    tilt: bodyIdle(idle, depth, sway).tilt + (Number(tilt) || 0)});
            }
        }
        if (inhand) {
            placeHolding(immersive, now());
        }
    }

    /**
     * The head pose the shadow lies under: a standing person's own when a gesture bends the body, as the feet stay.
     *
     * @param {number[]} raw The head pose given.
     * @param {number[]} h The head pose drawn.
     * @returns {number[]}
     */
    function shadowHead(raw, h) {
        return bent && !(seatweight > 0) ? raw : h;
    }

    /**
     * What the feet stand under while a gesture bends the body.
     *
     * @returns {number[]|null} [x, z]; null: the body's centre.
     */
    function bentBase() {
        return bent ? bent.base : null;
    }

    /**
     * The shadow lies on the floor a standing person's eye height below the head; under a flier, on the floor the room
     * gives (fainter the higher they are), or nowhere when the room gives none.
     *
     * @param {number[]} h Head pose.
     */
    function placeShadow(h) {
        blob.position.set(h[0], (ground === null ? h[1] - STANDING_HEAD_HEIGHT : ground) + 0.01, h[2]);
        const aloft = flyweight > 0 && ground !== null ? Math.max(0, h[1] - STANDING_HEAD_HEIGHT - ground) : 0;
        blob.visible = !!blobtexture && !(flyweight > 0.5 && givenground === null);
        blob.material.opacity = BLOB.opacity * Math.max(0.35, 1 - aloft / 12);
    }

    /**
     * The flight's blend now, eased (0 on foot, 1 flying).
     *
     * @returns {number}
     */
    function flyBlend() {
        return flyweight * flyweight * (3 - 2 * flyweight);
    }

    /**
     * How far the body sinks as it goes, so that each foot is reached by a nearly straight leg.
     *
     * @param {Object} spec Body shape {radius, length}.
     * @param {number} height The body centre's height above the floor (m).
     * @returns {number} Metres.
     */
    function stanceDrop(spec, height) {
        if (!gait.weight) {
            return 0;
        }
        const over = lowerbody ? lowerbody.joints.map((leg) => leg.over || 0) : undefined;
        return strideDrop(gait, height + hipPoint(spec)[1], over);
    }

    /**
     * Where the body is: hanging from the head while standing or walking, its seat on the chair
     * while seated (blended over SIT_BLEND); the steps and the floor follow the head's motion.
     *
     * @param {number[]} h Head pose (with a move's offset).
     * @param {number[]} raw The head pose given (the steps and the floor are measured from it).
     */
    // eslint-disable-next-line complexity
    function placeBody(h, raw = h) {
        const at = now();
        const dt = limbclock === null ? 0 : Math.min(0.5, Math.max(0, (at - limbclock) / 1000));
        limbclock = at;
        const spec = BODIES[bodyshape] || BODIES.capsule;
        // The seat blends in and out.
        const target = seat ? 1 : 0;
        // At the target it stays there (a > here stepped a full seat back down every other frame: the seated body
        // flickered between two places, 30 times a second at 60 fps).
        seatweight = target >= seatweight ? Math.min(target, seatweight + dt / SIT_BLEND) :
            Math.max(target, seatweight - dt / SIT_BLEND);
        if (seat) {
            lastseat = seat;
        }
        // Flying blends in and out over FLY.blend; never while seated or while a move plays.
        const flytarget = flying && !seat && !dance && !action && walkdemo === 0 ? 1 : 0;
        flyweight = flytarget >= flyweight ? Math.min(flytarget, flyweight + dt / FLY.blend) :
            Math.max(flytarget, flyweight - dt / FLY.blend);
        if (walkdemo > 0) {
            // The designer's walk in place: the gait runs as if the head moved forwards at walkdemo m/s.
            const c = Math.cos(yaw);
            const s = Math.sin(yaw);
            const travelled = (at / 1000) * walkdemo;
            stepGait(gait, [raw[0] - s * travelled, raw[1], raw[2] - c * travelled], yaw, at, false);
        } else {
            // Measured from the real head: a move's sway or jump is not a walk.
            // A flier takes no steps (the gait is still measured: the lean follows it).
            // In the body's frame: a runner facing the way of travel steps forwards, not sideways.
            stepGait(gait, [raw[0], raw[1], raw[2]], yaw + travelturn, at, reducedMotion() || seatweight > 0 || flytarget > 0);
        }
        // Faster than a walk, standing or flying, the body turns to the way of travel; seated, dancing, acting or in the
        // designer's walk in place it keeps the look's.
        const travelling = seatweight === 0 && !dance && !action && walkdemo === 0;
        if (facetravel && travelling) {
            followTurn(raw, dt);
        } else {
            follow.x = null;
            const turnto = travelling ? travelTurn(gait.vx, gait.vz, yaw) : 0;
            if (reducedMotion() || dt === 0 || !travelling) {
                travelturn = turnto;
            } else {
                travelturn += (turnto - travelturn) * (1 - Math.exp(-dt / TRAVEL.ease));
            }
        }
        // The floor: the room's, or a standing head's height below the head. A head that moves
        // carries the estimate with it (stairs, ramps); a head that stays and goes down (crouching)
        // bends the knees; a head higher than standing lifts it.
        // A jump of the head (a teleport, another floor, a seat elsewhere) starts the estimate again where it is: followed
        // for one frame only, it stayed on the floor left behind, above the head after going down.
        const jumped = lasthead !== null &&
            Math.hypot(raw[0] - lasthead[0], raw[1] - lasthead[1], raw[2] - lasthead[2]) > HEAD_JUMP;
        lasthead = [raw[0], raw[1], raw[2]];
        if (givenground !== null) {
            ground = givenground;
        } else if (seat) {
            // Seated, the floor comes from the seat (seatFloor()), not from the head.
            ground = seatFloor(seat);
        } else if (ground === null || jumped || gait.speed > 0.2 || dt === 0) {
            const want = raw[1] - STANDING_HEAD_HEIGHT;
            ground = ground === null || jumped || dt === 0 ? want : ground + (want - ground) * (1 - Math.exp(-dt / GROUND_FOLLOW));
        } else if (raw[1] - ground > STANDING_HEAD_HEIGHT) {
            ground = raw[1] - STANDING_HEAD_HEIGHT;
        }
        if (givenground === null && !seat && raw[1] - ground < HEAD_OVER_FLOOR) {
            // Never a floor at the head: deeper than any crouch, it can only be a floor left behind.
            ground = raw[1] - HEAD_OVER_FLOOR;
        }
        // Standing, the body hangs from the head; seated, its seat is on the seat.
        const standing = [h[0], h[1] - bodydrop, h[2]];
        bodylean = walkdemo > 0 || seatweight === 0 ? walkLean(gait) : 0;
        if (seatweight > 0 && lastseat) {
            const w = seatweight * seatweight * (3 - 2 * seatweight);
            let turn = lastseat.yaw - yaw;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            // The legs keep the seat's way; the chest turns a little after the head (a person looking aside turns
            // their shoulders too), never far.
            legyaw = yaw + turn * w;
            const reach = Number.isFinite(selfsince) ? CHEST_TURN.self : CHEST_TURN;
            const chest = Math.max(-reach.most, Math.min(reach.most, (headextra - turn) * reach.share));
            chestturn = dt > 0 ? chestturn + (chest - chestturn) * (1 - Math.exp(-dt / CHEST_TURN.ease)) : chest;
            bodyyaw = legyaw + (chestturn + (pokeframe ? pokeframe.turn : 0)) * w;
            // The hips stay on the seat; the spine leans from them towards the head (a person leaning forwards or
            // back, taller or shorter; the way of sitting's lean moved the head with no headset: seatedHead()), as far
            // as SIT_LEAN, and the neck takes the rest.
            const seatpoint = lastseat.position;
            const lift = seatLift(spec);
            const c = Math.cos(lastseat.yaw);
            const s = Math.sin(lastseat.yaw);
            const dx = h[0] - seatpoint[0];
            const dz = h[2] - seatpoint[2];
            // How far the head is in front of the seat (the seated person looks along -Z of the seat's yaw).
            const ahead = -(dx * s + dz * c);
            const most = SIT_LEAN + (bent ? bent.give : 0);
            const lean = Math.max(-most, Math.min(most, Math.atan2(ahead, Math.max(0.2, h[1] - seatpoint[1]))));
            const sat = [seatpoint[0] - s * Math.sin(lean) * lift, seatpoint[1] + Math.cos(lean) * lift,
                seatpoint[2] - c * Math.sin(lean) * lift];
            bodycentre = [standing[0] + (sat[0] - standing[0]) * w, standing[1] + (sat[1] - standing[1]) * w,
                standing[2] + (sat[2] - standing[2]) * w];
            bodylean = lean * w;
        } else {
            // Walking, the body sinks just as far as the leg on the ground needs to reach its foot
            // nearly straight (most at contact, with the feet apart; none as the legs pass): the neck
            // takes it up.
            bodycentre = [standing[0], standing[1] - stanceDrop(spec, standing[1] - (ground === null ?
                h[1] - STANDING_HEAD_HEIGHT : ground)), standing[2]];
            bodyyaw = yaw + travelturn;
            legyaw = bodyyaw;
            chestturn = 0;
            if (bent) {
                bodycentre = [bent.centre[0], bent.centre[1] - (standing[1] - bodycentre[1]), bent.centre[2]];
                bodylean += bent.lean;
            }
            if (danceframe) {
                bodylean += danceframe.lean * danceframe.weight;
            }
            if (actframe) {
                bodylean += actframe.lean * actframe.weight;
                if (actframe.floor > 0) {
                    // Down on the floor (a fall): the seat of the body on the floor under the place.
                    const f = actframe.floor * actframe.weight;
                    const sat = floorCentre(raw);
                    bodycentre = bodycentre.map((v, i) => v + (sat[i] - v) * f);
                }
            }
            if (flyweight > 0) {
                // Into the flight: the body leans along the head's motion and banks into a sideways one, pivoting
                // under the neck (the head stays where it is; the hips swing back and up).
                const want = flightLean(gait.vx, gait.vz, bodyyaw);
                const k = dt > 0 ? 1 - Math.exp(-dt / FLY.smooth) : 0;
                flylean += (want.lean - flylean) * k;
                flybank += (want.bank - flybank) * k;
                const w = flyBlend();
                const lean = flylean * w;
                const half = spec.length / 2 + spec.radius;
                bodylean += lean;
                bodycentre = bodyPoint(bodycentre, bodyyaw, [0, half * (1 - Math.cos(lean)), half * Math.sin(lean)]);
            } else {
                flylean = 0;
                flybank = 0;
            }
        }
        if (idleframe) {
            bodylean += idleLean(spec, h, bodylean, idleframe.lean * idleframe.weight);
        }
        // The neck never stretches: when the head moves away from the body faster than the body
        // follows (standing up from a seat, a lean beyond the spine's), the body is drawn after it.
        // Measured from the neck's base (the top of the torso, after the lean) to the head's centre.
        const half = spec.length / 2 + spec.radius;
        const reach = bodydrop - half + NECK_SLACK;
        const top = bodyPoint(bodycentre, bodyyaw, torsoFrame([0, half, 0], 0, bodylean));
        const gap = [h[0] - top[0], h[1] - top[1], h[2] - top[2]];
        const apart = Math.hypot(gap[0], gap[1], gap[2]);
        if (apart > reach) {
            const k = (apart - reach) / apart;
            bodycentre = [bodycentre[0] + gap[0] * k, bodycentre[1] + gap[1] * k, bodycentre[2] + gap[2] * k];
        }
    }

    // Webcam.

    const fitVideo = () => {
        if (!videotexture || !video) {
            return;
        }
        const target = outfit && outfit.screen ? outfit.screen.width / outfit.screen.height : SCREEN_WIDTH / SCREEN_HEIGHT;
        const crop = coverCrop((video.videoWidth || 4) / (video.videoHeight || 3), target);
        videotexture.repeat.set(crop.repeatx, crop.repeaty);
        videotexture.offset.set(crop.offsetx, crop.offsety);
    };

    const unlistenVideo = () => {
        videolisteners.forEach(([element, type, handler]) => element.removeEventListener(type, handler));
        videolisteners.length = 0;
    };

    const listenVideo = (element, type, handler) => {
        element.addEventListener(type, handler);
        videolisteners.push([element, type, handler]);
    };

    const releaseVideo = () => {
        unlistenVideo();
        if (videotexture) {
            videomaterial.map = null;
            videomaterial.needsUpdate = true;
            videotexture.dispose();
            videotexture = null;
        }
        video = null;
    };

    const fadeTo = (target, at) => {
        const current = fadeValue(fade, at);
        fade = {from: current, to: target, start: at};
    };

    /**
     * Show or hide the parts in front of the face screen: the glasses, the nose and the beard hide
     * while the webcam shows; the nose and the moustache also while the profile picture shows.
     *
     * @param {number} value Video fade, 0 to 1.
     */
    function applyFaceParts(value) {
        const camera = value >= 0.5;
        const covered = camera || !!picture;
        if (glasses) {
            glasses.visible = !camera;
        }
        if (nose) {
            nose.visible = !covered;
        }
        if (beardface) {
            beardface.visible = !covered;
        }
        if (beardlower) {
            beardlower.visible = !camera;
        }
    }

    /**
     * Show the webcam layer as far as its fade has got.
     *
     * @param {number} at Now (ms).
     */
    function applyVideoState(at) {
        const value = fadeValue(fade, at);
        videomaterial.opacity = value;
        if (Math.abs(value - headgrow) > 1e-4) {
            headgrow = value;
            applyPose();
        }
        videoscreen.visible = value > 0.001 || fade.to > 0;
        applyFaceParts(value);
        if (fade.to === 0 && value <= 0.001 && videotexture && !pendingvideo) {
            releaseVideo();
        }
    }

    const showVideo = (element) => {
        if (disposed || pendingvideo !== element) {
            return;
        }
        pendingvideo = null;
        if (video !== element) {
            releaseVideo();
            video = element;
            videotexture = srgb(new THREE.VideoTexture(element));
            videotexture.generateMipmaps = false;
            videotexture.minFilter = THREE.LinearFilter;
            videotexture.magFilter = THREE.LinearFilter;
            videomaterial.map = videotexture;
            videomaterial.needsUpdate = true;
            listenVideo(element, 'loadedmetadata', fitVideo);
            listenVideo(element, 'resize', fitVideo);
            fitVideo();
        }
        fadeTo(1, now());
        applyVideoState(now());
    };

    // The fade moves on whenever the screen is drawn, also where nobody calls update().
    videoscreen.onBeforeRender = () => applyVideoState(now());

    const avatar = {
        /** @type {Object} THREE.Group holding head, body, hands, label and ring. */
        group: group,

        /** @type {Object} The same group (older name). */
        object: group,

        /**
         * Show a pose (room coordinates).
         *
         * Hands are drawn at l and r in modes 'vr', 'mr' and 'ar' (lv and rv, 0..1, fade them, as
         * live/interpolation.js gives them; 1 when left out) in the shape of their gesture g
         * [lg, la, rg, ra] ("hands1"; open when left out), with the pointing ray while a hand points
         * or its amount is past half way. In mode '3d' the hands rest beside the body.
         *
         * @param {Object} pose {h: number[7], l: number[7]|null, r: number[7]|null, g?: number[4], lv?, rv?}
         * @param {string} mode The person's mode ('3d', 'vr', 'mr', 'ar').
         */
        setPose(pose, mode) {
            if (disposed || !pose || !Array.isArray(pose.h) || pose.h.length !== 7) {
                return;
            }
            const g = Array.isArray(pose.g) && pose.g.length === 4 ? pose.g.map((v) => Number(v) || 0) : [0, 0, 0, 0];
            const fade = (v) => (v === undefined || v === null ? 1 : Math.min(1, Math.max(0, Number(v) || 0)));
            lastpose = {h: pose.h, l: pose.l || null, r: pose.r || null, g: g, lv: fade(pose.lv), rv: fade(pose.rv)};
            lastmode = typeof mode === 'string' ? mode : '3d';
            posed = true;
            noteHead(pose.h);
            applyPose();
            applyVideoState(now());
        },

        /**
         * Give the height of the floor under the person (m), so the feet stand on it; null to
         * estimate it from the head (a standing head is STANDING_HEAD_HEIGHT above the floor, and
         * the estimate follows the head while it moves).
         *
         * @param {number|null} y Floor height, or null.
         * @param {Function|null} [treads] On a stair: (x, z) → the height of the tread drawn there, or null.
         */
        setGround(y, treads = null) {
            givenground = Number.isFinite(y) ? Number(y) : null;
            giventreads = givenground !== null && typeof treads === 'function' ? treads : null;
        },

        /**
         * Fly, or land: no steps, the legs hanging together and trailing a little, the body leaning along the head's
         * motion (FLY), blended over FLY.blend; no effect while seated or while a move plays. The floor given by
         * setGround() while flying is the one far below (the shadow lies on it); none hides the shadow.
         *
         * @param {boolean} on
         */
        setFlying(on) {
            flying = !!on;
        },

        /**
         * The follow view (VR Companion's selfview.js, the follow view's levels; for others in the room, their state's
         * ft): on, the body faces the way it walks at any speed and turns back to the look when it stops (FOLLOW_FACE);
         * off (first person), a walk keeps the look and only a run turns the body (TRAVEL).
         *
         * @param {boolean} on
         */
        setFaceTravel(on) {
            facetravel = !!on;
        },

        /**
         * The fly mode the person is in (VRRoom's movement: 'fly', 'noclip' through walls, or '' walking): in either
         * fly mode the avatar wears the cape (CAPE), whether in the air or not.
         *
         * @param {string} mode '', 'fly' or 'noclip'.
         */
        setFlyMode(mode) {
            flymode = CAPE.modes.indexOf(mode) >= 0 ? mode : '';
            if (flymode !== 'noclip') {
                unghost();
            }
        },

        /**
         * Hold things: each hand reaches for the room point given for it (a held thing, or one side of a wide one),
         * the fingers closed a little; null lets that hand go. Blended over HOLD.blend; a hand never stretches past
         * the arm's length (the arm points at a thing out of reach). Not for tracked hands (a headset's hands are
         * where they are), and not while a move plays (the hands come back to the things after it).
         *
         * @param {Array} points [left, right]: each [x, y, z] (room) or null.
         */
        setHolding(points) {
            heldobjects = [];
            setHoldPoints(points);
        },

        /**
         * Hold these objects (See yourself: the own held things), read where they are every frame: the hands chosen
         * as for anyone (holdPoints()), both on a thing wider than HELD.wide. Call again when an object is replaced;
         * one taken out of the room is dropped; [] lets go. Not kept after dispose().
         *
         * @param {Object[]} list Up to HELD.max {object: THREE.Object3D (in the room), key?, grip? ({at, along}, the
         *     piece's own frame: a piece several carry, held at its grip, holdPoints())}.
         */
        setHeldObjects(list) {
            heldobjects = heldItems(THREE, list);
            if (!heldobjects.length) {
                setHoldPoints([null, null]);
            }
        },

        /** @returns {boolean} Whether the avatar was told it flies (setFlying()). */
        isFlying() {
            return flying;
        },

        /**
         * Sit down: the hips on a seat, the thighs forwards and the feet on the floor (or hanging
         * from a high stool), blended in over SIT_BLEND; the walk stops while seated. The head
         * stays where the pose puts it.
         *
         * @param {Object} where {position: [x, y, z] the seat's top under the hips, yaw (radians, the
         *     way the seated person faces, as Object3D.rotation.y), ground (floor height, m; default
         *     the floor under the person), table ({top (m, the table top's height), near (m, how far its near edge
         *     is in front of the seat's point)}: a hand may rest on it; optional), back (a backrest to lean back
         *     against; optional), wide (room on the seat beside the hips for a hand: a bench, a sofa; optional),
         *     audience (audience seating, a lecture hall's or a theatre's: no phone fidget there; optional), way
         *     (a MOTION.SEAT_POSTURES name: always sit that way, for previews and tests; optional)}
         */
        sit(where) {
            if (!where || !Array.isArray(where.position) || where.position.length !== 3 ||
                    !where.position.every((v) => Number.isFinite(Number(v)))) {
                return;
            }
            const table = where.table && Number.isFinite(Number(where.table.top)) && Number.isFinite(Number(where.table.near)) &&
                Number(where.table.near) >= 0 && Number(where.table.near) <= TABLE_REACH.near &&
                Number(where.table.top) - where.position[1] >= TABLE_REACH.low &&
                Number(where.table.top) - where.position[1] <= TABLE_REACH.high ?
                {top: Number(where.table.top), near: Number(where.table.near)} : null;
            const way = typeof where.way === 'string' ? MOTION.SEAT_POSTURES.find((p) => p.name === where.way) || null : null;
            seat = {position: where.position.map(Number), yaw: Number(where.yaw) || 0,
                ground: Number.isFinite(where.ground) ? Number(where.ground) : null, table: table, back: !!where.back,
                wide: !!where.wide, audience: where.audience === true, way: way};
            if (givenground === null) {
                // The floor estimated from the head belongs to where the person was before (an upstairs seat, a
                // dance on a landing): it is never lowered while seated, so the feet were planted up there and the
                // legs folded up to the face. Seated, it starts from this seat.
                ground = seatFloor(seat);
            }
            // A standing move ends at once: its feet, hops and kicks have no place in a chair (seated, a move is
            // played as a gesture, with the arm alone).
            dance = null;
            danceframe = null;
            dancehome = null;
            endAction();
        },

        /**
         * The seat they sit on goes along (a boat): sit() would end the wave they are giving.
         *
         * @param {Object} where {position, yaw, ground} as sit() takes them.
         */
        moveSeat(where) {
            if (seat) {
                Object.assign(seat, {position: where.position.map(Number), yaw: Number(where.yaw) || 0,
                    ground: Number.isFinite(where.ground) ? Number(where.ground) : null});
            }
        },

        /** Stand up from a seat (blended out over SIT_BLEND). */
        stand() {
            seat = null;
        },

        /** @returns {boolean} Whether the avatar is seated (or sitting down). */
        isSeated() {
            return !!seat;
        },

        /**
         * A character's look: a whole design document, as a person's, or the shorthand {costume} (the
         * rest picked from the character's seed: body, skin, hair and face).
         *
         * @param {Object|string} value Appearance, or {costume: id}.
         */
        setLook(value) {
            const look = value && typeof value === 'object' && value.costume && !value.schema ?
                npcLook(value.costume, motionseed) : value;
            this.setAppearance(look, '', {});
        },

        /**
         * Play a named gesture (actions.js: wave, point, nod, shake, shrug, beckon, handover), blending
         * in and out; it overlays talking.
         *
         * @param {string} name Gesture.
         * @param {Object} options {target: [x, y, z] (room) for point, side (the arm: 0 left, 1 right), listener: whether it
         *     points something out to whoever it looks at (lookAt()), step by step (its steps in actions.js)}
         * @returns {number} How long it lasts (ms); 0 for an unknown name, or an arm gesture while a hand is raised.
         */
        gesture(name, options = {}) {
            const entry = entryOf('gesture', name);
            const playing = gesture && now() - gesture.start < MOTION.gestureLength(gesture.name, gesture.options);
            if (!entry || (playing && entryOf('gesture', gesture.name).interrupt === false)) {
                return 0;
            }
            if (raise.on && !entry.head) {
                // The arms are busy holding a hand up: only a nod or a head shake.
                return 0;
            }
            letGesture();
            gesture = {name: name, start: now(), options: Object.assign({}, options)};
            if (pointTarget(gesture) && gesture.options.side === undefined) {
                // The arm is chosen once: a body turning while it points must not change arms half way.
                gesture.options.side = toBody(gesture.options.target)[0] < 0 ? 0 : 1;
            }
            return MOTION.gestureLength(name, gesture.options);
        },

        /**
         * Whether the avatar holds its arm out, pointing at something (not once the arm comes down).
         *
         * @returns {boolean}
         */
        isPointing() {
            return !!pointTarget(gesture) && MOTION.targetSteps(gesture.name, now() - gesture.start,
                !!gesture.options.listener).held;
        },

        /**
         * End a point now, from wherever it is: the arm comes down and the head goes back to what it looks at.
         */
        stopPointing() {
            if (gesture && needsTarget(gesture.name)) {
                letGesture();
            }
        },

        /**
         * End the gesture playing now, softly from wherever it is: the arms, the head and a bend go back over
         * MOTION.LET_GO_MS. Harmless with none; one that may not be interrupted plays on.
         */
        stopGesture() {
            if (gesture && entryOf('gesture', gesture.name).interrupt !== false) {
                letGesture();
            }
        },

        /**
         * Raise a hand and hold it up (asking to speak), or lower it again; it eases up or down over
         * RAISE_MS and composes with sitting, looking round and talking. It stops a move or an arm gesture
         * being played, and no move plays while it is up. On a person in VR, MR or AR the tracked hands place the arms,
         * so it changes nothing there but isHandRaised() (show the request some other way). An avatar
         * without arms of ours (a screen device, a costume with its own hands) only keeps the state.
         *
         * @param {boolean} on Up (true) or down.
         * @param {Object} options {side: 'right' (default) or 'left'}
         * @returns {boolean} Whether the hand is now up.
         */
        raiseHand(on, options = {}) {
            const up = !!on;
            const at = now();
            const side = options && options.side === 'left' ? 0 : 1;
            if (up === raise.on && (!up || side === raise.side)) {
                return raise.on;
            }
            if (up && raise.on && side !== raise.side) {
                // The other hand: straight across, no blend between the arms.
                raise = {on: true, side: side, changed: at, from: 0};
                return true;
            }
            raise = {on: up, side: up ? side : raise.side, changed: at, from: raiseAmount(at)};
            if (up) {
                // A move, or a gesture that uses the arms, stops; a nod or a head shake carries on.
                dance = null;
                if (gesture && !entryOf('gesture', gesture.name).head) {
                    gesture = null;
                }
            }
            return raise.on;
        },

        /**
         * Whether the hand is raised (asked for, even while it is still going up).
         *
         * @returns {boolean}
         */
        isHandRaised() {
            return raise.on;
        },

        /**
         * Which hand is raised: 'left', 'right', or '' when none.
         *
         * @returns {string}
         */
        raisedHand() {
            if (!raise.on) {
                return '';
            }
            return raise.side === 0 ? 'left' : 'right';
        },

        /**
         * Play a move (a short dance or flourish, avatarmotion MOVES) once, as if it had started startedAgo ms
         * ago (so two viewers are at the same point, and a late arrival joins it part way). Seated only the
         * moves that allow it (the wave, with the arm alone); with a hand raised none; a move that needs a hat
         * only with one on.
         *
         * @param {string} name Move name.
         * @param {number} startedAgo How long ago it started (ms, 0 now).
         * @returns {number} How long the whole move lasts (ms); 0 when it cannot play or is already over.
         */
        move(name, startedAgo = 0) {
            if (availableMoves().indexOf(name) < 0) {
                return 0;
            }
            const duration = MOTION.MOVES[name].duration;
            const ago = Math.max(0, Number(startedAgo) || 0);
            if (ago >= duration) {
                return 0;
            }
            if (seat || seatweight > 0) {
                // Seated, a move that allows it (the wave) is played with the arm alone: the room gesture.
                letGesture();
                gesture = {name: name, start: now() - ago, options: {}};
                return MOTION.GESTURES[name] || duration;
            }
            dance = {name: name, start: now() - ago};
            dancehome = null;
            return duration;
        },

        /**
         * A poke on a seated avatar (owner, 2026-12-05): it flinches away from where it was hit, the part nearest
         * the point (MOTION.pokeRegion()) moving the way it was pushed, and settles back over MOTION.POKE.settle ms.
         * Standing (a scripted character), the whole body gives: it hangs from the head, which is pushed.
         *
         * @param {number[]} point Where it was hit, [x, y, z] in the world.
         * @param {number[]} direction The way it was pushed (the ray's direction), in the world.
         * @returns {Object|null} {part, side, at, d} the part hit, and the point and the push in the avatar's own frame
         *     (its body's centre, facing -Z: what pokeLocal() takes, so another browser can play it); null without a
         *     pose yet.
         */
        poke(point, direction) {
            if (!lastpose || !Array.isArray(point) || !Array.isArray(direction)) {
                return null;
            }
            group.updateMatrixWorld();
            const inverse = group.matrixWorld.clone().invert();
            const p = new THREE.Vector3(...point.map(Number)).applyMatrix4(inverse);
            const d = new THREE.Vector3(...direction.map(Number)).transformDirection(inverse);
            const c = Math.cos(bodyyaw);
            const s = Math.sin(bodyyaw);
            const rel = [p.x - bodycentre[0], p.y - bodycentre[1], p.z - bodycentre[2]];
            const at = [rel[0] * c - rel[2] * s, rel[1], rel[0] * s + rel[2] * c];
            const push = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
            const region = addPoke(at, push, 0);
            return region ? Object.assign(region, {at: at, d: push}) : null;
        },

        /**
         * A poke given in the avatar's own frame (poke()'s at and d; from another browser).
         *
         * @param {number[]} at Where it was hit, [x, y, z] from the body's centre (x to its right, facing -Z).
         * @param {number[]} push The way it was pushed, in the same frame.
         * @param {number} ago How long ago (ms; a poke seen late from a live room).
         * @returns {Object|null} {part, side}, or null without a pose yet.
         */
        pokeLocal(at, push, ago = 0) {
            if (!lastpose || !Array.isArray(at) || !Array.isArray(push)) {
                return null;
            }
            return addPoke(at, push, ago);
        },

        /**
         * Stop the move being played: it fades out over STOP_MS from where it was (a seated wave at once).
         */
        stopMove() {
            if (dance && dance.stopat === undefined) {
                dance.stopat = now();
            }
            if (gesture && Object.prototype.hasOwnProperty.call(MOTION.MOVES, gesture.name) && (seat || seatweight > 0)) {
                gesture = null;
            }
        },

        /**
         * Play an action (MOTION.ACTIONS; house rules' cut scenes):
         * - 'armhold' holds a person's arm (options {of: their avatar, side?: 'left'|'right', default the arm nearer}),
         *   the near hand on the upper arm and the other on the forearm, read every frame, until ended;
         * - 'heldwalk' is being walked out by the arms (options {by?: [the avatar holding our left arm, the one holding
         *   our right], either null, backwards?: true when pulled along facing away from the way we go}): the arms
         *   held a little back (further and higher pulled backwards), the legs walking as the scene moves us; each avatar
         *   in by that is not holding an arm already is made to (its armhold of that arm), and an arm nobody holds
         *   hangs free; held until ended;
         * - 'push' shoves with both hands;
         * - 'shove' (options {target?: the avatar shoved, side?: the arm held, as armhold}) goes from holding the
         *   target's arm to their back, shoves forwards and lets go (MOTION.ACTIONS.shove.contact: when they start to
         *   move);
         * - 'fall' stumbles back and lands sitting on the floor, and stays there;
         * - 'stumble' lurches forwards with the arms out (the scene moves us MOTION.ACTIONS.stumble.travel forwards
         *   over its lurch, as actionTravel() says) and falls onto the backside there, and stays there;
         * - 'standup' gets up from there (only after a fall or a stumble).
         * The caller keeps giving the standing head pose (the feet and STANDING_HEAD_HEIGHT): the action lowers and
         * raises the body itself, and never moves it across the floor (the hips land under the head pose's point). A new
         * action replaces the one playing, which gives way to it over MOTION.ACT_BLEND_MS; it stops a move. As if it had
         * started startedAgo ms ago (a live room).
         *
         * @param {string} name Action name.
         * @param {Object} options As above.
         * @param {number} startedAgo How long ago it started (ms, 0 now).
         * @returns {number} How long it takes (ms); 0 when it cannot play: an unknown name, seated on a seat, a costume
         *     model of its own (a device, a body), standup without a fall or stumble, an armhold of nobody, or already
         *     over.
         */
        act(name, options = {}, startedAgo = 0) {
            const opts = options && typeof options === 'object' ? Object.assign({}, options) : {};
            const ago = Math.max(0, Number(startedAgo) || 0);
            if (!canAct(name, opts, ago)) {
                return 0;
            }
            const spec = MOTION.ACTIONS[name];
            if (name === 'heldwalk' && Array.isArray(opts.by)) {
                opts.held = takenBy(opts.by);
            }
            // The action playing gives way to this one (from where it is now, fading as it was if it was ending).
            const before = action && actframe && actframe.weight > 0 ? Object.assign({}, action,
                {until: now() + MOTION.ACT_BLEND_MS}) : null;
            endAction();
            lastaction = before;
            dance = null;
            danceframe = null;
            dancehome = null;
            action = {name: name, start: now() - ago, options: opts};
            return spec.duration;
        },

        /**
         * How far the scene moves this avatar along its facing for the action playing, so far (m): a stumble's steps
         * forwards; 0 for the others.
         *
         * @returns {number}
         */
        actTravel() {
            return action ? MOTION.actionTravel(action.name, now() - action.start) : 0;
        },

        /**
         * End the action being played: it fades out over MOTION.ACT_STOP_MS from where it was (sitting on the floor, the
         * body comes up quickly; an armhold lets go).
         */
        stopAct() {
            if (action && action.stopat === undefined) {
                action.stopat = now();
            }
        },

        /**
         * The action being played, held or ending.
         *
         * @returns {string} Its name, or '' for none.
         */
        acting() {
            return action ? action.name : '';
        },

        /**
         * Where this avatar's arm's joints are now, in the world (the cape keeps clear of them; tests).
         *
         * @param {string} side 'left' or 'right'.
         * @returns {Object|null} {shoulder, elbow, wrist} each [x, y, z]; null without arms of ours or a pose yet.
         */
        armJoints(side) {
            const k = SIDES.indexOf(side);
            const joints = upperbody && !outfit && lastpose && k >= 0 ? upperbody.joints[k] : null;
            if (!joints || !Array.isArray(joints.shoulder) || !Array.isArray(joints.elbow) || !Array.isArray(joints.wrist)) {
                return null;
            }
            group.updateMatrixWorld();
            const world = (a) => group.localToWorld(new THREE.Vector3(a[0], a[1], a[2])).toArray();
            return {shoulder: world(joints.shoulder), elbow: world(joints.elbow), wrist: world(joints.wrist)};
        },

        /**
         * Where another's hands take hold of this avatar's arm (armhold): the middle of the upper arm and of the forearm,
         * and the wrist; and where they push on its back behind that shoulder (shove); in the world.
         *
         * @param {string} side 'left' or 'right'.
         * @returns {Object|null} {upper: [x, y, z], fore: [x, y, z], wrist: [x, y, z], back: [x, y, z]}; null without
         *     arms of ours (a costume model) or a pose yet.
         */
        armPoints(side) {
            const k = SIDES.indexOf(side);
            const joints = upperbody && !outfit && lastpose && k >= 0 ? upperbody.joints[k] : null;
            if (!joints || !Array.isArray(joints.shoulder) || !Array.isArray(joints.elbow) || !Array.isArray(joints.wrist)) {
                return null;
            }
            group.updateMatrixWorld();
            const world = (a, b, t) => {
                const v = new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
                group.localToWorld(v);
                return [v.x, v.y, v.z];
            };
            // Behind the shoulder, a little in and down: the shoulder blade (the body's back is up × its left-to-right).
            const other = upperbody.joints[1 - k].shoulder;
            const across = [joints.shoulder[0] - other[0], joints.shoulder[2] - other[2]].map((v) => (k === 1 ? v : -v));
            const flat = Math.hypot(across[0], across[1]) || 1;
            const blade = [0, 1, 2].map((i) => joints.shoulder[i] * 0.7 + other[i] * 0.3);
            const back = [blade[0] - across[1] / flat * BACK_DEPTH, blade[1] - 0.07, blade[2] + across[0] / flat * BACK_DEPTH];
            return {upper: world(joints.shoulder, joints.elbow, 0.55), fore: world(joints.elbow, joints.wrist, 0.45),
                wrist: world(joints.wrist, joints.wrist, 0), back: world(back, back, 0)};
        },

        /**
         * Where this avatar's leg is (the hip, knee and ankle joints, in the world), as the clothes hanging over it see it.
         *
         * @param {string} side 'left' or 'right'.
         * @returns {Object|null} {hip, knee, ankle} each [x, y, z]; null without legs of ours (a costume model) or a pose
         *     yet.
         */
        legPoints(side) {
            const k = SIDES.indexOf(side);
            const joints = lowerbody && !outfit && lastpose && k >= 0 ? lowerbody.joints[k] : null;
            if (!joints || !Array.isArray(joints.hip) || !Array.isArray(joints.knee) || !Array.isArray(joints.ankle)) {
                return null;
            }
            group.updateMatrixWorld();
            const world = (p) => {
                const v = new THREE.Vector3(p[0], p[1], p[2]);
                group.localToWorld(v);
                return [v.x, v.y, v.z];
            };
            return {hip: world(joints.hip), knee: world(joints.knee), ankle: world(joints.ankle)};
        },

        /**
         * The moves this avatar can play now (none with a hand raised; seated the wave; the hat tip only with a hat).
         *
         * @returns {string[]}
         */
        moves() {
            return availableMoves();
        },

        /**
         * Whether a move is playing.
         *
         * @returns {boolean}
         */
        isMoving() {
            return !!dance;
        },

        /**
         * One who runs does so from about 2 m/s on, instead of walking fast (a guide: characters.js).
         *
         * @param {boolean} value
         */
        setRunning(value) {
            gait.runs = !!value;
        },

        /**
         * Talk (small hand movement and the mouth moving) while a speech bubble is open.
         *
         * @param {boolean} value
         */
        setTalking(value) {
            if (talking !== !!value) {
                talk = {changed: now(), from: talkAmount(now())};
            }
            talking = !!value;
            if (!talking) {
                mouthlevel = 0;
            }
        },

        /**
         * Draw them fully however far away they are (avatarplain-lazy): somebody one is talking to.
         *
         * @param {boolean} value
         */
        setFull(value) {
            spokento = !!value;
            stayFull();
        },

        /**
         * Idle looking: the head drifts and glances while the person's real head is still (on by default for a
         * character; the avatar layer turns it on for the others in a live room; breathing and blinking are always on).
         *
         * @param {boolean} value
         */
        setIdle(value) {
            idling = !!value;
        },

        /**
         * Watching themselves (See yourself; the avatar layer's watchSelf()): seated, the first way of sitting is kept
         * only a few seconds and the next ones not long (MOTION.seatPostureAt()), with small moves within each
         * (MOTION.seatSettleAt()), and the chest follows the head further. Only with idle life on.
         *
         * @param {boolean} value
         */
        setSelfView(value) {
            selfsince = value ? idleTime(now()) : NaN;
        },

        /**
         * Glance at a point while idle (someone who starts talking, someone walking close), or stop (null). It is
         * weaker than lookAt(): only while the person's real head is still, never in a headset.
         *
         * @param {number[]|null} point [x, y, z] (room).
         */
        setGlance(point) {
            if (!Array.isArray(point) || point.length !== 3 || !point.every((v) => Number.isFinite(Number(v)))) {
                glance = null;
                return;
            }
            const p = point.map(Number);
            const same = glance && Math.hypot(p[0] - glance.at[0], p[1] - glance.at[1], p[2] - glance.at[2]) < 0.4;
            glance = {at: p, since: same ? glance.since : now()};
        },

        /**
         * Where the eyes are drawn looking now: [x, y], -1..1 each (the face canvas's right and down), [0, 0] ahead.
         *
         * @returns {number[]}
         */
        getGaze() {
            return gazeshown.slice();
        },

        /**
         * The room's points of attention (a stage, a lectern, a screen): an idle avatar now and then looks at the
         * nearest within 25 m. An empty list for none.
         *
         * @param {Array[]} points [[x, y, z], ...] (room).
         */
        setAttention(points) {
            attention = Array.isArray(points) ? points.filter((p) => Array.isArray(p) && p.length === 3 &&
                p.every((v) => Number.isFinite(Number(v)))).map((p) => p.map(Number)).slice(0, 8) : [];
        },

        /**
         * Look at a point (the head, then the shoulders, within natural limits), or ahead (null).
         *
         * @param {number[]|null} point [x, y, z] (room).
         */
        lookAt(point) {
            const at = now();
            const next = Array.isArray(point) && point.length === 3 && point.every((v) => Number.isFinite(Number(v))) ?
                point.map(Number) : null;
            if (!next !== !lookpoint) {
                // Taken up at once, unless the head is still coming back from the last look.
                const was = lookNow(at);
                lookease = {at: at, from: next && !(was.level > 0) ? 1 : was.level, point: lookpoint || lookease.point};
            }
            lookpoint = next;
        },

        /**
         * Walk in place at a speed (m/s), to show the walk (the designer's preview); 0 to stand.
         *
         * @param {number} speed m/s
         */
        setWalkDemo(speed) {
            walkdemo = Math.max(0, Math.min(3, Number(speed) || 0));
        },

        /**
         * Where the head is in the world (so station labels can make way for a face), or null while
         * the avatar is hidden or has no pose yet.
         *
         * @param {Object} target THREE.Vector3 to write into.
         * @returns {Object|null} target, or null
         */
        headWorldPosition(target) {
            if (disposed || !lastpose || !group.visible) {
                return null;
            }
            return head.getWorldPosition(target);
        },

        /**
         * Where the top of the head is in the world, with a hat or an outfit on it, or null while the
         * avatar is hidden or has no pose yet. The name tag's middle is LABEL_HEIGHT (0.3 m) above the head's
         * centre or LABEL_CLEAR above a hat; far away it grows (up to 2.8 times) and from 4 m it fades out.
         *
         * @param {Object} target THREE.Vector3 to write into.
         * @returns {Object|null} target, or null
         */
        headTopWorldPosition(target) {
            if (disposed || !lastpose || !group.visible || !crownpoint) {
                return null;
            }
            group.updateMatrixWorld();
            return target.set(crownpoint[0], crownpoint[1], crownpoint[2]).applyMatrix4(group.matrixWorld);
        },

        /**
         * Set the name on the label.
         *
         * @param {string} value Plain text.
         */
        setName(value) {
            const text = String(value || '');
            if (disposed || text === name) {
                return;
            }
            name = text;
            drawLabel();
        },

        /**
         * Show or hide the name plate over the head (the mic dot and the name); the marks over it stay. Hidden for the
         * own avatar in the follow view (selfview.js): one knows it is oneself.
         *
         * @param {boolean} value
         */
        setLabelShown(value) {
            label.visible = !!value;
        },

        /**
         * The muted mark over the head (MARKS): a crossed-out speaker. Never for a microphone its owner switched off.
         *
         * @param {string|null} kind 'mine' (I muted them: only I see it), 'everyone' (a teacher muted them for
         *     everyone), or null.
         */
        setMutedMark(kind) {
            setMark('muted', kind === 'mine' || kind === 'everyone' ? kind : null);
        },

        /**
         * The one-to-one talk mark over the head (MARKS): two speech bubbles.
         *
         * @param {boolean} on Shown or not.
         */
        setTalkMark(on) {
            setMark('talk', on ? 'on' : null);
        },

        /**
         * The group talk mark over the head (MARKS): a ring in the group's colour.
         *
         * @param {string|null} colour '#rrggbb', or null for none.
         */
        setGroupMark(colour) {
            setMark('group', markColour(colour));
        },

        /**
         * Show how loud the person speaks.
         *
         * @param {number} level 0..1
         */
        setSpeaking(level) {
            if (disposed) {
                return;
            }
            const value = Math.min(1, Math.max(0, Number(level) || 0));
            heard = value > 0.02;
            stayFull();
            ring.visible = value > 0.02;
            ring.scale.setScalar(1 + value * 0.8);
            ringmaterial.opacity = 0.25 + 0.75 * value;
            // The mouth follows the voice (drawn by animateFace() when the face is rendered).
            mouthlevel = value;
            if (value >= SPEAKING) {
                // No fidgets while someone talks (and for SPOKE_MS after: not between words).
                spokeat = now();
            }
        },

        /**
         * Show the microphone state.
         *
         * @param {string} state 'off', 'on' or 'muted'.
         */
        setMicState(state) {
            const value = Object.prototype.hasOwnProperty.call(MIC_COLOURS, state) ? state : 'off';
            if (disposed || value === micstate) {
                return;
            }
            micstate = value;
            drawLabel();
        },

        /**
         * Change the look. Nothing happens when it is the same as before.
         *
         * @param {Object|string|null} value Appearance document (object or JSON), or null for today's look.
         * @param {string} url Profile picture URL, or ''.
         * @param {Object|string|undefined} models Costume model URLs {outfit, hat} (parseAssets()); left
         *     out, the ones given before are kept.
         */
        setAppearance(value, url = '', models = undefined) {
            if (disposed) {
                return;
            }
            const next = cleanAppearance(value);
            const nexturl = cleanPictureUrl(url);
            const nextassets = models === undefined ? assets : parseAssets(models);
            const changed = JSON.stringify(next) !== JSON.stringify(look) ||
                JSON.stringify(nextassets) !== JSON.stringify(assets);
            const picturechanged = nexturl !== pictureurl;
            look = next;
            pictureurl = nexturl;
            assets = nextassets;
            if (changed) {
                build();
            }
            if (changed || picturechanged) {
                loadPicture();
                drawFace();
            }
        },

        /**
         * Show a live webcam on the face screen, or go back to the face.
         *
         * The video fades in once it has a frame to show, and fades out on null. The element stays
         * the caller's: it is never played, paused or removed here.
         *
         * @param {HTMLVideoElement|null} element A playing video element, or null.
         */
        setVideo(element) {
            if (disposed || npc) {
                return;
            }
            const at = now();
            if (!element) {
                pendingvideo = null;
                fadeTo(0, at);
                applyVideoState(at);
                return;
            }
            if (element === video && fade.to === 1) {
                return;
            }
            pendingvideo = element;
            // HAVE_CURRENT_DATA: a frame can be shown.
            if (element.readyState >= 2 || element === video) {
                showVideo(element);
            } else {
                const ready = () => {
                    element.removeEventListener('loadeddata', ready);
                    showVideo(element);
                };
                element.addEventListener('loadeddata', ready);
            }
        },

        /**
         * Move the webcam fade on (also done by setPose() and when the screen is drawn).
         *
         * @param {number} nowms performance.now()
         */
        update(nowms) {
            layerDepths();
            if (!disposed) {
                const at = Number.isFinite(Number(nowms)) ? Number(nowms) : now();
                // Posed once and left (the own avatar in "See yourself", a character standing at its place): the
                // body is placed again from the last pose, as if it had been posed now, so it sits down, stands up,
                // raises a hand and plays a move. One posed every frame (a live peer) is not placed twice.
                if (!posed) {
                    applyPose();
                }
                posed = false;
                if (talking) {
                    mouthlevel = reducedMotion() ? 0.3 : MOTION.talkFrame(at, motionseed).level;
                }
                applyVideoState(at);
                pulseLights(at);
                animateFace(at);
            }
        },

        /**
         * Wait until the costume models asked for so far have loaded (or failed) and are worn.
         *
         * @returns {Promise} Resolves with undefined; never rejects.
         */
        whenDressed() {
            return Promise.all(pending.slice()).then(() => undefined);
        },

        /** Remove the avatar and release its GPU resources. */
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            unghost();
            if (join) {
                join.dispose();
            }
            heldobjects = [];
            picturetoken++;
            pendingvideo = null;
            releaseVideo();
            if (group.parent) {
                group.parent.remove(group);
            }
            undress();
            clearParts();
            if (lowerbody) {
                lowerbody.dispose();
                lowerbody = null;
            }
            if (upperbody) {
                upperbody.dispose();
                upperbody = null;
            }
            if (torso) {
                torso.dispose();
                torso = null;
            }
            hands.forEach((hand) => undressHand(hand));
            geometries.forEach((g) => g.dispose());
            materials.forEach((m) => m.dispose());
            textures.forEach((t) => t.dispose());
        },
    };

    name = String(opts.name || '');
    drawLabel();
    look = cleanAppearance(appearance);
    pictureurl = npc ? '' : cleanPictureUrl(opts.pictureurl);
    build();
    if (opts.joined === undefined ? npc : opts.joined) {
        layerDepths();
        join = joinParts(THREE, group, {skip: GHOST.keep, layer: layerSteps, alone: [facescreen]});
        join.sync();
    }
    loadPicture();
    return avatar;
};
