// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Tests of the avatar builder (vrroomruntime_builtin/live/avatarmodel-lazy): the appearance document,
 * the palettes, the cover crop, the fade and the live video check, and (with the bundled three.js and
 * a stand-in canvas) the hair styles, head shapes, skin tones and face features it builds, and the
 * costumes (model extras, tint, device screens, the model hat and the fallback without a model).
 *
 * The suite is run in parts, one per test file (tests/js/avatarmodel.test.mjs, avatarmodel-2.test.mjs, ...), so
 * that each file ends well inside the 60 s a test file is given (node --test --test-timeout applies to a whole file:
 * the suite in one file took eight minutes and was cancelled). nextPart() between two tests starts the next part:
 * keep each part under about 35 s, and add a file avatarmodel-<n>.test.mjs for a new part (a test checks there is
 * one per part). Run every part from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarmodel*.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test as nodeTest} from 'node:test';
import assert from 'node:assert/strict';
import {SCHEMA, COLOURS, HAIR_COLOURS, SKIN_TONES, CHOICES, FLAGS, DEFAULT_APPEARANCE, APPEARANCE_MAX, FADE_MS,
    cleanAppearance, parseAppearance, cleanPictureUrl, coverCrop, fadeValue, hasLiveVideo, hueOf, videoHeadScale,
    hairCoversEars, createAvatar, cleanCostumeId, parseAssets, parseCostumeExtras, findCostumeExtras, costumeLayout,
    selectTintMaterials, fitScreen, devicePitch, lightPulse, shellScale, earCutBottom, loadCostume, clearCostumes,
    STUBBLE_STOPS, stubbleBand, MODEL_HATS, ASSET_NAMES, COSTUME_SCHEMA, HAND_STYLES, HAND_TRIANGLES_MAX, HAND_SHAPES,
    handTriangles, handGeometry, handHasCuff, gestureWeights, showsRay, restingHand, hatCover, faceHeights,
    RETIRED_OUTFITS, npcLook, FLY, flightLean, HOLD, holdWrist,
} from '../../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';
import {shoulderPoint, armDrop, armReach, flyingAnkle, FLY_LEGS, LEG, ARM_PARTS, LIMB_SIDES, shoulderLift, torsoRadiusAt,
    TORSO_DEPTH, armRings, neckThickness}
    from '../../../runtime/builtin/amd/src/live/avatarbody-lazy.js';
import * as HANDS from '../../../runtime/builtin/amd/src/live/avatarhands-lazy.js';
import * as FACE from '../../../runtime/builtin/amd/src/live/avatarface-lazy.js';
import * as HAIR from '../../../runtime/builtin/amd/src/live/avatarhair-lazy.js';
import * as WEAR from '../../../runtime/builtin/amd/src/live/avatarheadwear-lazy.js';
import * as HEAD from '../../../runtime/builtin/amd/src/live/avatarhead-lazy.js';
import * as MOTION from '../../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
import * as WARDROBE from '../../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js';
import {createCreature} from '../../../runtime/builtin/amd/src/live/creature-lazy.js';
import * as ACC from '../../../runtime/builtin/amd/src/live/avataraccessory-lazy.js';
import * as HOLDING from '../../../runtime/builtin/amd/src/live/avatarholding-lazy.js';

/** @var {number|null} The part the test file runs (avatarmodel-<part>.test.mjs, ?part=<n>), or null for all of them. */
const WANTED = Number(new URL(import.meta.url).searchParams.get('part')) || null;

/** @var {number} The part the tests below belong to (nextPart() moves on). */
let part = 1;

/** The tests below are the next part. */
const nextPart = () => {
    part++;
};

/**
 * The number of parts (when all the tests are registered).
 *
 * @returns {number}
 */
export const partCount = () => part;

/**
 * A test of this part (node:test's test(), or nothing in another part).
 *
 * @param {...*} args As node:test's test().
 * @returns {Promise|undefined}
 */
const test = (...args) => (WANTED === null || WANTED === part ? nodeTest(...args) : undefined);

const DELTA = 1e-9;

/** The appearance keys the face, hair, headwear and accessory modules add or extend: key → {values, default}. */
const MODULE_KEYS = {...FACE.APPEARANCE, ...HAIR.APPEARANCE, ...WEAR.APPEARANCE, ...ACC.APPEARANCE,
    ...HOLDING.APPEARANCE};

/** A full, valid appearance that differs from the default everywhere. */
const FULL = {
    schema: SCHEMA,
    body: 'broad',
    head: 'square',
    color: 'teal',
    accent: 'pink',
    hair: 'bun',
    haircolor: 'auburn',
    glasses: true,
    hat: 'sunhat',
    picture: true,
    skin: 'tan',
    eyes: 'almond',
    brows: 'arched',
    nose: 'pointed',
    ears: true,
    beard: 'goatee',
    outfit: 'none',
    hands: 'glove',
    handcolor: 'red',
    face: 'drawn',
    // The face, hair and headwear modules' keys.
    eyecolor: 'hazel',
    eyespace: 'wide',
    browcolor: 'black',
    mouth: 'grin',
    lips: 'coral',
    earshape: 'pointed',
    freckles: 'few',
    facelayout: 'higheyes',
    cheeks: 'pink',
    marks: 'mole',
    lines: 'crow',
    makeup: 'liner',
    beardcolor: 'greying',
    hairgrey: 'temples',
    eyewear: 'round',
    eyewearcolor: 'gold',
    // The accessory module's keys.
    neckwear: 'pearls',
    chest: 'star',
    earrings: 'hoops',
    hairflower: 'rose',
    wristleft: 'watch',
    wristright: 'beads',
    ankleleft: 'chain',
    ankleright: 'bells',
    holding: 'lamp',
    metal: 'silver',
    fabric: 'teal',
};

/** A design saved before the hair and heads keys existed. */
const OLD = {
    schema: SCHEMA,
    body: 'slim',
    head: 'square',
    color: 'green',
    accent: 'orange',
    hair: 'long',
    haircolor: 'blonde',
    glasses: true,
    hat: 'cap',
    picture: false,
};

/**
 * A stand-in for a media stream with some video tracks.
 *
 * @param {Object[]} tracks Track stand-ins {readyState, muted, enabled}.
 * @returns {Object}
 */
const stream = (tracks) => ({getVideoTracks: () => tracks});

test('the palettes have the 14 colours, 10 hair colours and 8 skin tones of the contract, as hex', () => {
    assert.deepEqual(Object.keys(COLOURS), ['red', 'orange', 'yellow', 'green', 'teal', 'cyan', 'blue', 'indigo',
        'purple', 'pink', 'brown', 'grey', 'black', 'white']);
    assert.equal(COLOURS.black, '#1b1b1d', 'a black suit and tie can be made');
    assert.equal(COLOURS.white, '#f4f4f2');
    assert.deepEqual(Object.keys(HAIR_COLOURS), ['black', 'brown', 'blonde', 'auburn', 'grey', 'white', 'red', 'pink',
        'blue', 'purple']);
    assert.deepEqual(Object.keys(SKIN_TONES), ['porcelain', 'fair', 'light', 'medium', 'tan', 'brown', 'dark', 'deep']);
    [...Object.values(COLOURS), ...Object.values(HAIR_COLOURS), ...Object.values(SKIN_TONES)].forEach((hex) => {
        assert.match(hex, /^#[0-9a-f]{6}$/);
    });
    assert.equal(new Set(Object.values(COLOURS)).size, 14, 'colours are distinct');
    assert.equal(new Set(Object.values(HAIR_COLOURS)).size, 10, 'hair colours are distinct');
    assert.equal(new Set(Object.values(SKIN_TONES)).size, 8, 'skin tones are distinct');
    assert.ok(Object.isFrozen(SKIN_TONES));
});

test('the skin tones run from light to deep', () => {
    // Relative luminance (sRGB, roughly): each tone darker than the one before.
    const luminance = (hex) => {
        const value = parseInt(hex.slice(1), 16);
        return 0.2126 * ((value >> 16) & 255) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255);
    };
    const tones = Object.values(SKIN_TONES).map(luminance);
    for (let i = 1; i < tones.length; i++) {
        assert.ok(tones[i] < tones[i - 1], Object.keys(SKIN_TONES)[i]);
    }
});

test('the choices are the allowed values of the contract', () => {
    assert.equal(SCHEMA, 'vrroom-avatar/1');
    assert.deepEqual([...CHOICES.body], ['capsule', 'slim', 'broad']);
    // The first versions' head shapes first, then the head module's (avatarhead.js), each once.
    assert.deepEqual([...CHOICES.head].slice(0, 4), ['round', 'square', 'oval', 'heart']);
    assert.deepEqual(new Set(CHOICES.head), new Set(['round', 'square', 'oval', 'heart', ...HEAD.HEAD_SHAPES]));
    assert.equal(new Set(CHOICES.head).size, CHOICES.head.length, 'no head shape twice');
    // The modules extend these keys: every value of the first versions is still allowed (a saved design
    // keeps its look), and so is every value of the module.
    const FIRST = {
        hair: ['none', 'short', 'long', 'bun', 'curly', 'afro', 'ponytail', 'braids', 'buzz', 'bob', 'mohawk', 'sidepart',
            'pigtails', 'topknot'],
        hat: ['none', 'cap', 'beanie', 'sunhat', 'pirate'],
        eyes: ['dots', 'round', 'almond', 'sleepy'],
        brows: ['none', 'thin', 'thick', 'arched'],
        nose: ['none', 'small', 'round', 'pointed'],
        beard: ['none', 'stubble', 'moustache', 'goatee', 'full'],
    };
    Object.keys(FIRST).forEach((key) => {
        FIRST[key].forEach((value) => assert.ok(CHOICES[key].includes(value), `${key} ${value}: still allowed`));
    });
    // Every module key is a choice with all the module's values (in the module's order) and its default.
    Object.keys(MODULE_KEYS).forEach((key) => {
        assert.ok(CHOICES[key], key);
        assert.deepEqual([...CHOICES[key]].slice(0, MODULE_KEYS[key].values.length), [...MODULE_KEYS[key].values], key);
        assert.ok(CHOICES[key].includes(MODULE_KEYS[key].default), `${key}: the module's default is allowed`);
        assert.equal(new Set(CHOICES[key]).size, CHOICES[key].length, `${key}: no value twice`);
    });
    assert.deepEqual([...CHOICES.color], Object.keys(COLOURS));
    assert.deepEqual([...CHOICES.accent], Object.keys(COLOURS));
    assert.deepEqual([...CHOICES.haircolor], Object.keys(HAIR_COLOURS));
    assert.deepEqual([...CHOICES.skin], ['match', 'porcelain', 'fair', 'light', 'medium', 'tan', 'brown', 'dark', 'deep']);
    assert.deepEqual([...CHOICES.outfit], ['none'], 'the fixed outfit value; costume ids are checked by pattern');
    assert.deepEqual([...CHOICES.hands], ['natural', 'cartoon', 'glove', 'robot', 'paw']);
    assert.deepEqual([...CHOICES.handcolor], ['skin', ...Object.keys(COLOURS)]);
    assert.equal(DEFAULT_APPEARANCE.hands, 'natural', 'the round hands are retired (2026-11-28): natural hands for everyone');
    assert.equal(DEFAULT_APPEARANCE.handcolor, 'skin');
    assert.deepEqual([...FLAGS], ['glasses', 'picture', 'ears']);
    // Every key of the document is a choice or a flag, and every choice is frozen.
    Object.keys(DEFAULT_APPEARANCE).filter((key) => key !== 'schema').forEach((key) => {
        assert.ok(CHOICES[key] || FLAGS.includes(key), key);
        if (CHOICES[key]) {
            assert.ok(Object.isFrozen(CHOICES[key]), key);
            assert.ok(CHOICES[key].includes(DEFAULT_APPEARANCE[key]), key + ' default is allowed');
        }
    });
});

test('the defaults are those of the contract and are frozen', () => {
    // The first versions' keys keep their defaults (the look of the first version) but the face, drawn on the
    // skin since 2026-11-29 (the owner: the first, dark screen face read as blackface); every key a module adds
    // has the module's default.
    const first = {
        schema: SCHEMA, body: 'capsule', head: 'round', color: 'blue', accent: 'grey', hair: 'none',
        haircolor: 'brown', glasses: false, hat: 'none', picture: true, skin: 'match', eyes: 'dots', brows: 'none',
        nose: 'none', ears: false, beard: 'none', outfit: 'none', hands: 'natural', handcolor: 'skin', face: 'drawn',
    };
    const added = {};
    Object.keys(MODULE_KEYS).filter((key) => !(key in first)).forEach((key) => {
        added[key] = MODULE_KEYS[key].default;
    });
    assert.deepEqual({...DEFAULT_APPEARANCE}, {...first, ...added});
    // The modules agree with the first versions' defaults of the keys they extend.
    Object.keys(MODULE_KEYS).filter((key) => key in first).forEach((key) => {
        assert.equal(MODULE_KEYS[key].default, first[key], key);
    });
    assert.ok(Object.isFrozen(DEFAULT_APPEARANCE));
    assert.ok(Object.isFrozen(COLOURS));
    assert.ok(Object.isFrozen(CHOICES.body));
});

test('a valid document is kept as it is, as a new object', () => {
    const clean = cleanAppearance(FULL);
    assert.deepEqual(clean, FULL);
    assert.notEqual(clean, FULL);
    assert.deepEqual(cleanAppearance(JSON.stringify(FULL)), FULL);
});

test('unknown keys are dropped and unknown values become the defaults', () => {
    const clean = cleanAppearance({
        schema: SCHEMA,
        body: 'huge',
        head: 'square',
        // (A colour of one's own is "#rrggbb": not this.)
        color: '#ff000g',
        accent: 'pink',
        hair: ['short'],
        haircolor: 'green',
        glasses: 'yes',
        // Not a hat ('crown' is one now, from the headwear module).
        hat: 'halo',
        eyewear: 'goggles',
        beardcolor: 'green',
        mouth: 42,
        picture: 1,
        // A skin of one's own colour is "#rrggbb" (CUSTOM_SKIN): not this.
        skin: '#ffe0bg',
        eyes: 'laser',
        brows: true,
        nose: 'clown',
        ears: 'yes',
        beard: 'wizard',
        outfit: 'Not a costume!',
        script: '<script>alert(1)</script>',
        __proto__: {polluted: true},
    });
    assert.deepEqual(clean, {...DEFAULT_APPEARANCE, head: 'square', accent: 'pink'});
    assert.equal(Object.keys(clean).length, Object.keys(DEFAULT_APPEARANCE).length);
    assert.equal(clean.script, undefined);
});

test('a document with only the schema gets every default', () => {
    assert.deepEqual(cleanAppearance({schema: SCHEMA}), {...DEFAULT_APPEARANCE});
});

test('anything that is not a vrroom-avatar/1 document means no appearance', () => {
    [null, undefined, '', 'nonsense', '{', '[]', '42', 'null', 42, true, [], [FULL], {}, {...FULL, schema: 'vrroom-avatar/2'},
        {...FULL, schema: undefined}].forEach((input) => {
        assert.equal(cleanAppearance(input), null, JSON.stringify(input));
    });
});

test('an overlong document is refused', () => {
    const long = JSON.stringify({...FULL, padding: 'x'.repeat(APPEARANCE_MAX)});
    assert.equal(cleanAppearance(long), null);
});

test('the peer list appearance: JSON text, empty or invalid means none', () => {
    assert.deepEqual(parseAppearance(JSON.stringify(FULL)), FULL);
    assert.equal(parseAppearance(''), null);
    assert.equal(parseAppearance('not json'), null);
    assert.equal(parseAppearance(FULL), null, 'only text is accepted from the peer list');
    assert.equal(parseAppearance(undefined), null);
});

test('picture URLs: http(s) only', () => {
    assert.equal(cleanPictureUrl('https://example.org/pluginfile.php/5/user/icon/boost/f1'),
        'https://example.org/pluginfile.php/5/user/icon/boost/f1');
    assert.equal(cleanPictureUrl(' http://example.org/a.png '), 'http://example.org/a.png');
    ['', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//example.org/a.png', 42, null].forEach((url) => {
        assert.equal(cleanPictureUrl(url), '', String(url));
    });
    assert.equal(cleanPictureUrl('https://example.org/' + 'a'.repeat(3000)), '');
});

test('cover crop fills the screen without stretching', () => {
    // A wider image is cut at the sides.
    let crop = coverCrop(16 / 9, 4 / 3);
    assert.ok(Math.abs(crop.repeatx - (4 / 3) / (16 / 9)) < DELTA);
    assert.equal(crop.repeaty, 1);
    assert.ok(Math.abs(crop.offsetx - (1 - crop.repeatx) / 2) < DELTA);
    assert.equal(crop.offsety, 0);
    // A taller image is cut at the top and bottom.
    crop = coverCrop(3 / 4, 4 / 3);
    assert.equal(crop.repeatx, 1);
    assert.ok(Math.abs(crop.repeaty - (3 / 4) / (4 / 3)) < DELTA);
    assert.ok(Math.abs(crop.offsety - (1 - crop.repeaty) / 2) < DELTA);
    // The same shape is shown whole; nonsense sizes too.
    assert.deepEqual(coverCrop(1.5, 1.5), {repeatx: 1, repeaty: 1, offsetx: 0, offsety: 0});
    [[0, 1], [1, 0], [NaN, 1], [Infinity, 1], [-1, 1]].forEach(([s, t]) => {
        assert.deepEqual(coverCrop(s, t), {repeatx: 1, repeaty: 1, offsetx: 0, offsety: 0});
    });
});

test('the fade runs from its start value to its target in FADE_MS', () => {
    assert.equal(FADE_MS, 300);
    const fadein = {from: 0, to: 1, start: 1000};
    assert.equal(fadeValue(fadein, 900), 0);
    assert.equal(fadeValue(fadein, 1000), 0);
    assert.ok(Math.abs(fadeValue(fadein, 1150) - 0.5) < DELTA);
    assert.equal(fadeValue(fadein, 1300), 1);
    assert.equal(fadeValue(fadein, 5000), 1);
    const fadeout = {from: 0.6, to: 0, start: 0};
    assert.ok(Math.abs(fadeValue(fadeout, 150) - 0.3) < DELTA);
    assert.equal(fadeValue(fadeout, 300), 0);
    assert.equal(fadeValue(null, 10), 0);
});

test('video shows only for a live, unmuted, enabled video track', () => {
    assert.equal(hasLiveVideo(null), false);
    assert.equal(hasLiveVideo({}), false);
    assert.equal(hasLiveVideo(stream([])), false);
    assert.equal(hasLiveVideo(stream([{readyState: 'live', muted: false}])), true);
    assert.equal(hasLiveVideo(stream([{readyState: 'ended', muted: false}])), false);
    assert.equal(hasLiveVideo(stream([{readyState: 'live', muted: true}])), false);
    assert.equal(hasLiveVideo(stream([{readyState: 'live', muted: false, enabled: false}])), false);
    assert.equal(hasLiveVideo(stream([{readyState: 'ended', muted: false}, {readyState: 'live', muted: false}])), true);
});

test('the fallback hue is stable and in range', () => {
    const peerid = '0123456789abcdef0123456789abcdef';
    assert.equal(hueOf(peerid), hueOf(peerid));
    for (const id of ['', 'a', peerid, 'ffffffffffffffffffffffffffffffff']) {
        const hue = hueOf(id);
        assert.ok(Number.isInteger(hue) && hue >= 0 && hue < 360, id);
    }
});

test('the head doubles while the webcam shows, growing upwards from the neck', () => {
    assert.deepEqual(videoHeadScale(0), {scale: 1, lift: 0});
    const full = videoHeadScale(1);
    assert.equal(full.scale, 2);
    // Lifted by one head radius: the bottom of the doubled head stays where the bottom was.
    assert.ok(Math.abs(full.lift - 0.12) < DELTA);
    const half = videoHeadScale(0.5);
    assert.ok(half.scale > 1 && half.scale < 2);
    assert.deepEqual(videoHeadScale(-3), {scale: 1, lift: 0});
    assert.equal(videoHeadScale(7).scale, 2);
});

test('a design saved before the hair and heads keys existed keeps its look', () => {
    const clean = cleanAppearance(OLD);
    // Every later key at its default (the first look), except that glasses saved before there were eyewear
    // styles are the first version's glasses ('classic').
    assert.deepEqual(clean, {...DEFAULT_APPEARANCE, ...OLD, eyewear: 'classic'});
    assert.deepEqual(parseAppearance(JSON.stringify(OLD)), clean);
    assert.equal(cleanAppearance({...OLD, glasses: false}).eyewear, 'none', 'no glasses, no eyewear');
    assert.equal(cleanAppearance({...OLD, eyewear: 'none'}).eyewear, 'none', 'a saved eyewear choice wins');
});

test('every value of every choice is kept; values of another key are not', () => {
    Object.keys(CHOICES).forEach((key) => {
        // Except the retired pirate hat, which becomes our pirate tricorne (its own test).
        CHOICES[key].filter((value) => !(key === 'hat' && value === 'pirate')).forEach((value) => {
            assert.equal(cleanAppearance({schema: SCHEMA, [key]: value})[key], value, key + ' ' + value);
        });
    });
    // A hair colour is not a skin tone, a head shape is not a hair style.
    assert.equal(cleanAppearance({schema: SCHEMA, skin: 'blonde'}).skin, 'match');
    assert.equal(cleanAppearance({schema: SCHEMA, hair: 'oval'}).hair, 'none');
    assert.equal(cleanAppearance({schema: SCHEMA, haircolor: 'deep'}).haircolor, 'brown');
    assert.equal(cleanAppearance({schema: SCHEMA, ears: true}).ears, true);
    assert.equal(cleanAppearance({schema: SCHEMA, ears: 'true'}).ears, false);
});

test('outfit is none or a costume id; anything else is none', () => {
    ['device-laptop', 'device-tv', 'some-model-b', 'captain', 'none'].forEach((value) => {
        assert.equal(cleanAppearance({schema: SCHEMA, outfit: value}).outfit, value, value);
        assert.equal(cleanCostumeId(value), value);
    });
    // Retired ids are still well formed (their fallbacks have their own test).
    ['pirate-captain', 'blocky-a'].forEach((value) => assert.equal(cleanCostumeId(value), value));
    ['', 'None', 'Pirate', 'pirate_captain', '-pirate', 'pirate-', 'a--b', 'a b', '../x', 'x'.repeat(41), null, 1,
        ['none'], {}].forEach((value) => {
        assert.equal(cleanAppearance({schema: SCHEMA, outfit: value}).outfit, 'none', JSON.stringify(value));
    });
    assert.equal(cleanCostumeId('x'.repeat(40)), 'x'.repeat(40));
});

test('the pirate hat is a model hat, and the assets are the outfit and the hat', () => {
    assert.deepEqual([...MODEL_HATS], ['pirate']);
    assert.deepEqual([...ASSET_NAMES], ['outfit', 'hat']);
    // The pirate model hat is retired: a design that names it wears our pirate tricorne, made here.
    assert.equal(cleanAppearance({schema: SCHEMA, hat: 'pirate'}).hat, 'piratehat');
    assert.equal(COSTUME_SCHEMA, 'vrroom-costume/1');
});

test('a full document with every key fits well inside the size cap', () => {
    const longest = {schema: SCHEMA};
    Object.keys(CHOICES).forEach((key) => {
        longest[key] = CHOICES[key].reduce((a, b) => (b.length > a.length ? b : a));
    });
    FLAGS.forEach((key) => {
        longest[key] = false;
    });
    // The longest outfit is a costume id of 40 characters, not 'none'.
    longest.outfit = 'x'.repeat(40);
    const text = JSON.stringify(longest);
    // With the modules' 15 new keys the longest document is about 720 characters (it was under a quarter of the
    // cap before them); with the accessory and tattoo keys (2026-11-28) about 1350, less since the tattoos went
    // (2026-12-02): it still has to leave a third
    // of the cap free.
    assert.ok(text.length < APPEARANCE_MAX * 2 / 3, String(text.length));
    assert.deepEqual(cleanAppearance(text), longest);
});

test('long hair styles cover the ears', () => {
    ['long', 'bob', 'afro', 'curly'].forEach((style) => assert.equal(hairCoversEars(style), true, style));
    ['none', 'short', 'bun', 'buzz', 'mohawk', 'ponytail', 'pigtails', 'braids', 'sidepart', 'topknot', 'x', undefined]
        .forEach((style) => assert.equal(hairCoversEars(style), false, String(style)));
    // And the hair module's long styles (avatarhair.js COVERS_EARS).
    HAIR.COVERS_EARS.forEach((style) => assert.equal(hairCoversEars(style), true, style));
});

// Built avatars: the bundled three.js and a stand-in canvas that logs what is drawn on it.

/** Every canvas the builder made: {width, height, log}. */
const canvases = [];

/** Prototype of the stand-in canvas gradients: their colour stops go to the log of their canvas. */
const GRADIENT = {
    addColorStop(...args) {
        this.log.push(['addColorStop', ...args]);
    },
};

/**
 * A stand-in 2D context that logs every call and every property set.
 *
 * @param {Array[]} log Where the calls go: [name, ...arguments].
 * @returns {Object}
 */
const context = (log) => new Proxy({}, {
    get: (target, key) => {
        if (key in target) {
            return target[key];
        }
        if (key === 'measureText') {
            return () => ({width: 10});
        }
        if (key === 'createRadialGradient' || key === 'createLinearGradient') {
            return (...args) => {
                log.push([key, ...args]);
                const gradient = Object.create(GRADIENT);
                Object.defineProperty(gradient, 'log', {value: log, enumerable: false});
                return gradient;
            };
        }
        return (...args) => {
            log.push([key, ...args]);
        };
    },
    set: (target, key, value) => {
        target[key] = value;
        log.push(['set', key, value]);
        return true;
    },
});

globalThis.document = {
    createElement: () => {
        const canvas = {width: 0, height: 0, log: []};
        canvas.getContext = () => context(canvas.log);
        // A canvas drawn onto another (the face screen's LED pixels) is logged by its size, not its whole log.
        canvas.toJSON = () => ({canvas: [canvas.width, canvas.height]});
        canvases.push(canvas);
        return canvas;
    },
};

const THREE = await import('../../../runtime/builtin/amd/src/three-lazy.js');

/** Width of the face canvas (px), which tells it from the label and mask canvases. */
const FACE_CANVAS_WIDTH = 192;

/** Height of the face canvas (px). */
const FACE_CANVAS_HEIGHT = 141;

/**
 * Build an avatar and the calls of the last drawing of its face canvas.
 *
 * @param {Object|null} appearance Appearance.
 * @returns {{avatar: Object, ops: Array[]}}
 */
const build = (appearance) => {
    const before = canvases.length;
    const avatar = createAvatar(THREE, appearance, {name: 'Test person', seed: '0123456789abcdef'});
    const face = canvases.slice(before).find((canvas) => canvas.width === FACE_CANVAS_WIDTH);
    const last = face.log.map((op) => op[0]).lastIndexOf('clearRect');
    return {avatar, ops: face.log.slice(last)};
};

/**
 * A design: the defaults with some changes.
 *
 * @param {Object} changes Keys to change.
 * @returns {Object}
 */
const design = (changes) => ({...DEFAULT_APPEARANCE, ...changes});

/**
 * Triangles of every mesh in an object.
 *
 * @param {Object} object THREE.Object3D
 * @returns {number}
 */
const triangles = (object) => {
    let count = 0;
    object.traverse((child) => {
        if (child.isMesh && child.geometry) {
            const geometry = child.geometry;
            count += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
        }
    });
    return count;
};

/**
 * Draw calls of every mesh in an object (one per material group of a multi-material mesh).
 *
 * @param {Object} object THREE.Object3D
 * @returns {number}
 */
const drawCalls = (object) => {
    let count = 0;
    object.traverse((child) => {
        if (child.isMesh) {
            count += Array.isArray(child.material) ? child.geometry.groups.length : 1;
        }
    });
    return count;
};

/**
 * The vertex colours of every mesh in an object, as [r, g, b] lists (linear, as three.js keeps them).
 *
 * @param {Object} object THREE.Object3D
 * @returns {number[][]}
 */
const vertexColours = (object) => {
    const out = [];
    object.traverse((child) => {
        const colour = child.isMesh && child.geometry.attributes.color;
        if (colour) {
            for (let i = 0; i < colour.count; i++) {
                out.push([colour.getX(i), colour.getY(i), colour.getZ(i)]);
            }
        }
    });
    return out;
};

/**
 * The vertices of an object's meshes in the head's own space (before the head is posed and grown).
 *
 * @param {Object} avatar Avatar.
 * @param {Object} object THREE.Object3D inside the head.
 * @returns {Object[]} THREE.Vector3 list.
 */
const headVertices = (avatar, object) => {
    const head = avatar.group.getObjectByName('head');
    avatar.group.updateMatrixWorld(true);
    const inverse = head.matrixWorld.clone().invert();
    const out = [];
    object.traverse((child) => {
        if (!child.isMesh) {
            return;
        }
        const matrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld);
        const position = child.geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
            out.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
        }
    });
    return out;
};

/**
 * Where a ray (head space) crosses the meshes of an object: the distances along the ray.
 *
 * @param {Object} avatar Avatar.
 * @param {Object} object THREE.Object3D inside the head.
 * @param {Object} ray THREE.Ray in head space.
 * @returns {number[]}
 */
const crossings = (avatar, object, ray) => {
    const out = [];
    const hit = new THREE.Vector3();
    object.traverse((child) => {
        if (!child.isMesh) {
            return;
        }
        const vertices = headVertices(avatar, child);
        const index = child.geometry.index;
        const count = index ? index.count : vertices.length;
        for (let i = 0; i < count; i += 3) {
            const [a, b, c] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
            if (ray.intersectTriangle(vertices[a], vertices[b], vertices[c], false, hit)) {
                out.push(ray.origin.distanceTo(hit));
            }
        }
    });
    return out;
};

/**
 * Whether a vertex (head space) is in front of the face screen's middle: where the eyes, the
 * mouth, the picture badge and the webcam are.
 *
 * @param {Object} v THREE.Vector3
 * @returns {boolean}
 */
const onFace = (v) => Math.abs(v.x) < 0.065 && v.y > -0.055 && v.y < 0.045 && v.z < -0.05;

/** A stand-in for a playing video element. */
const playingVideo = () => ({readyState: 4, videoWidth: 320, videoHeight: 240, addEventListener() {
    // Nothing to listen to.
}, removeEventListener() {
    // Nothing was listened to.
}});

/** Most triangles and draw calls of one hair style (dev-docs .../wardrobe-2026-11-27/hair/NOTES.md, "Budget"). */
const HAIR_TRIANGLES_MAX = 3000;
const HAIR_DRAWS_MAX = 2;

test('every hair style builds on every head shape, within its budget', () => {
    CHOICES.head.forEach((head) => {
        CHOICES.hair.forEach((hair) => {
            const {avatar} = build(design({head, hair}));
            const group = avatar.group.getObjectByName('hair');
            assert.ok(group, `${head} ${hair}: hair group`);
            const count = triangles(group);
            if (hair === 'none') {
                assert.equal(count, 0, `${head}: no hair`);
            } else {
                // The hair module's styles are strands of up to 3000 triangles (the first version's were under 900).
                assert.ok(count >= 50 && count <= HAIR_TRIANGLES_MAX, `${head} ${hair}: ${count} triangles`);
                assert.ok(drawCalls(group) <= HAIR_DRAWS_MAX, `${head} ${hair}: ${drawCalls(group)} draw calls`);
            }
            avatar.dispose();
        });
    });
});

test('no hair style covers the face on any head shape', () => {
    const bad = [];
    CHOICES.head.forEach((head) => {
        CHOICES.hair.forEach((hair) => {
            const {avatar} = build(design({head, hair}));
            const skull = avatar.group.getObjectByName('skull');
            // Hair in the face's middle covers it only if it is in front of the skin there: what lies behind
            // the skin is inside the head (the hairline's inner layer) and cannot be seen.
            const covering = headVertices(avatar, avatar.group.getObjectByName('hair')).filter(onFace).filter((v) => {
                const ray = new THREE.Ray(new THREE.Vector3(v.x, v.y, -1), new THREE.Vector3(0, 0, 1));
                const skin = Math.min(...crossings(avatar, skull, ray)) - 1;
                return v.z < skin;
            });
            if (covering.length) {
                bad.push(`${head} ${hair}: ${covering.length}`);
            }
            avatar.dispose();
        });
    });
    assert.equal(bad.length, 0, `hair vertices in front of the face: ${bad.join(', ')}`);
});

test('the hair styles differ from each other', () => {
    const shapes = new Map();
    CHOICES.hair.filter((hair) => hair !== 'none').forEach((hair) => {
        const {avatar} = build(design({hair}));
        const group = avatar.group.getObjectByName('hair');
        const box = new THREE.Box3().setFromObject(group);
        const key = [triangles(group), ...box.min.toArray(), ...box.max.toArray()].map((n) => n.toFixed(3)).join(',');
        assert.ok(!shapes.has(key), `${hair} looks like ${shapes.get(key)}`);
        shapes.set(key, hair);
        avatar.dispose();
    });
});

test('the head shapes: oval is taller than wide, heart is wider at the brow and narrower at the chin', () => {
    const widths = (head) => {
        const {avatar} = build(design({head}));
        const vertices = headVertices(avatar, avatar.group.getObjectByName('skull'));
        const width = (filter) => Math.max(...vertices.filter(filter).map((v) => Math.abs(v.x)));
        const box = new THREE.Box3().setFromPoints(vertices);
        avatar.dispose();
        return {brow: width((v) => v.y > 0.03), chin: width((v) => v.y < -0.07), box};
    };
    const round = widths('round');
    const oval = widths('oval');
    const heart = widths('heart');
    const size = oval.box.getSize(new THREE.Vector3());
    assert.ok(size.y > size.x * 1.15, 'oval is taller than wide');
    assert.ok(size.y > round.box.getSize(new THREE.Vector3()).y, 'oval is taller than round');
    assert.ok(heart.brow > round.brow, 'heart is wider at the brow');
    assert.ok(heart.chin < round.chin * 0.95, 'heart is narrower at the chin');
});

test('the face screen sits in front of every head shape and keeps its size', () => {
    CHOICES.head.forEach((head) => {
        const {avatar} = build(design({head}));
        const skull = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('skull')));
        const screen = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('facescreen')));
        // A drawn face lies on the skin, following its form, SKIN_LIFT (3.5 mm) over it as drawn: 3 mm or more, as the
        // neck under a collar, for it is a plain depth-tested mesh (2026-12-15; a plate stood 4 mm or more in front of
        // it, the plate face test). Everywhere, not only at the front: the test after this one.
        assert.ok(screen.min.z < skull.min.z - 0.003, `${head}: screen in front of the face`);
        const size = screen.getSize(new THREE.Vector3());
        // At most 15 cm, and the lift on either side (a drawn face lies out over the skin at its edges too: 1.2 mm each
        // side on the square head).
        assert.ok(size.x > 0.12 && size.x <= 0.15 + 0.004, `${head}: screen width ${size.x}`);
        // Tall enough for the lowest mouth of the face layouts (0.136 m since 2026-11-28; it was 0.11).
        // Within a millimetre: lying on the skin, out along the head's radius, stretches it by a fraction of one.
        assert.ok(Math.abs(size.y - 0.136) < 1e-3, `${head}: screen height ${size.y}`);
        avatar.dispose();
    });
});

test('a drawn face lies 3 mm or more over the skin everywhere, on every head shape, so it never flickers into it', () => {
    // The face screen is an ordinary depth-tested mesh (no polygon offset): at 2.5 mm over the true skin it was 0.2-1.6 mm
    // over the skull as drawn (its facets stand out where the form hollows), where the skin flickers through it at a
    // distance, as the neck did through its collars (3 mm there too, avatarneck.test.mjs GAP).
    // Measured out from the head's middle, in head space (the head group's own scale, DESIGNED_HEAD, adds to it).
    const raycaster = new THREE.Raycaster();
    CHOICES.head.forEach((head) => {
        const {avatar} = build(design({head, face: 'drawn'}));
        const skull = avatar.group.getObjectByName('skull');
        const shell = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(headVertices(avatar, skull)),
            new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
        const index = skull.geometry.index;
        if (index) {
            shell.geometry.setIndex(index.clone());
        }
        let least = Infinity;
        let where = null;
        headVertices(avatar, avatar.group.getObjectByName('facescreen')).forEach((v) => {
            raycaster.set(new THREE.Vector3(), v.clone().normalize());
            const hit = raycaster.intersectObject(shell)[0];
            if (hit && v.length() - hit.distance < least) {
                least = v.length() - hit.distance;
                where = v;
            }
        });
        assert.ok(least >= 0.003, `${head}: the face ${(least * 1000).toFixed(2)} mm over the skin at ` +
            `${where && where.toArray().map((x) => (x * 1000).toFixed(0)).join(',')} mm`);
        shell.geometry.dispose();
        avatar.dispose();
    });
});

test('skin tones colour the head and hands; match uses the body colour', () => {
    const colour = (hex) => new THREE.Color(hex).getHex();
    // The body has its own materials per part now (avatarbody API 4): the skin parts (head, hands, neck) in
    // the skin tone, the clothes of the plain outfit (avatarwardrobe.js) in a shade of the body colour.
    const hue = (hex) => new THREE.Color(hex).getHSL({}).h;
    let {avatar} = build(design({color: 'teal', skin: 'deep'}));
    ['skull', 'lefthand', 'righthand', 'neck'].forEach((name) => {
        assert.equal(avatar.group.getObjectByName(name).material.color.getHex(), colour(SKIN_TONES.deep), name);
    });
    // The arm is one swept mesh (avatarbody createSweep()): its material slot 1 is the upper arm's.
    const sleeve = avatar.group.getObjectByName('leftarm').material[1].color;
    assert.ok(Math.abs(sleeve.getHSL({}).h - hue(COLOURS.teal)) < 0.02, 'the sleeves are in the body colour');
    avatar.dispose();
    ({avatar} = build(design({color: 'teal'})));
    ['skull', 'lefthand', 'righthand', 'neck'].forEach((name) => {
        assert.equal(avatar.group.getObjectByName(name).material.color.getHex(), colour(COLOURS.teal), `match: ${name}`);
    });
    avatar.dispose();
});

test('the face layout: a choice of named layouts, balanced by default, also for designs saved before it', () => {
    assert.deepEqual([...CHOICES.facelayout], ['balanced', 'higheyes', 'loweyes', 'longnose', 'compact']);
    assert.equal(DEFAULT_APPEARANCE.facelayout, 'balanced');
    assert.equal(cleanAppearance(OLD).facelayout, 'balanced', 'a design saved before the key has the balanced layout');
    assert.equal(cleanAppearance({...OLD, facelayout: 'higheyes'}).facelayout, 'higheyes', 'a saved layout is kept');
    assert.equal(cleanAppearance({...OLD, facelayout: 'sideways'}).facelayout, 'balanced', 'an unknown layout is balanced');
    // Balanced puts the eyes a little under the middle of the head and the mouth well under the nose; every
    // layout keeps the eyes over the nose over the mouth, the mouth above the chin.
    CHOICES.facelayout.forEach((layout) => {
        const at = FACE.faceLayout({facelayout: layout});
        assert.ok(at.eyeY > at.noseY && at.noseY > at.moustacheY && at.moustacheY > at.mouthY, layout);
        assert.ok(at.eyeY < 0.01 && at.mouthY > -0.08, `${layout}: inside the face`);
    });
    const balanced = FACE.faceLayout(null);
    // The first version's mouth was at -0.022; balanced's came up from -0.052 to -0.047 (a short upper lip, the chin
    // under it: faces round 2, 2026-12-15), and back to -0.052 under a moustache.
    assert.ok(balanced.eyeY < 0 && balanced.mouthY < -0.045, 'the balanced face sits lower than the first one');
    assert.equal(FACE.faceLayout({beard: 'moustache'}).mouthY, -0.052, 'under a moustache, the mouth as before');
    // The layout is drawn: another layout, another face.
    const ops = (facelayout) => {
        const {avatar, ops: drawn} = build(design({facelayout}));
        avatar.dispose();
        return JSON.stringify(drawn);
    };
    assert.notEqual(ops('higheyes'), ops('balanced'));
});

test('the default design draws the first version: round head, no features, the same face', () => {
    // The first version's face on the screen (the default face is drawn on the skin since 2026-11-29).
    const {avatar, ops} = build(design({face: 'plate'}));
    const skull = avatar.group.getObjectByName('skull');
    assert.equal(skull.geometry.type, 'SphereGeometry');
    assert.equal(skull.geometry.parameters.widthSegments, 20);
    // The round head: 0.12 m round and above the middle, its lower half a tenth shorter (since the face
    // layouts, 2026-11-28), so the chin under the mouth is short.
    const head = new THREE.Box3().setFromPoints(headVertices(avatar, skull));
    assert.ok(Math.abs(head.max.y - 0.12) < 1e-3 && Math.abs(head.max.x - 0.12) < 1e-3, 'round, 0.12 m');
    assert.ok(Math.abs(head.min.y + 0.108) < 1e-3, `the chin 0.108 m under the middle: ${head.min.y}`);
    ['nose', 'ears', 'beardface', 'beardlower', 'glasses'].forEach((name) => {
        assert.equal(avatar.group.getObjectByName(name) === undefined, true, name);
    });
    assert.equal(avatar.group.getObjectByName('hair').children.length, 0);
    const names = ops.map((op) => op[0]);
    const ellipses = ops.filter((op) => op[0] === 'ellipse');
    assert.equal(ellipses.length, 2, 'two eyes');
    ellipses.forEach((op) => assert.deepEqual(op.slice(3, 5), [10, 13], 'dot eyes'));
    // The smile is one stroked curve (the face module draws it as a polyline; it was an arc).
    assert.equal(names.filter((name) => name === 'stroke').length, 2, 'only the smile and the LED grid: no brows');
    // Six rounded rectangles: the cut to the screen, the bezel's edge, face and inner edge, the glass and
    // the LED area.
    assert.equal(names.filter((name) => name === 'quadraticCurveTo').length, 24, 'only the screen corners');
    avatar.dispose();
    // A design saved before the new keys builds the same parts and draws the same face as the same design
    // with every new key at its default.
    const old = build(OLD);
    const same = build({...DEFAULT_APPEARANCE, ...OLD, eyewear: 'classic'});
    assert.equal(triangles(old.avatar.group), triangles(same.avatar.group));
    assert.equal(JSON.stringify(old.ops), JSON.stringify(same.ops), 'the same face');
    assert.ok(triangles(old.avatar.group.getObjectByName('hair')) > 0, 'its long hair');
    assert.ok(old.avatar.group.getObjectByName('hat'), 'its cap');
    assert.ok(old.avatar.group.getObjectByName('glasses'), 'its glasses');
    old.avatar.dispose();
    same.avatar.dispose();
});

test('eyes, brows and stubble are drawn on the designed face', () => {
    const count = (ops, name) => ops.filter((op) => op[0] === name).length;
    // On the face screen, as the first versions drew them.
    const screen = (changes) => design({face: 'plate', ...changes});
    const base = build(screen({})).ops;
    const round = build(screen({eyes: 'round'})).ops;
    // The smile is a stroked polyline now (avatarface.js drawMouth), no longer an arc.
    assert.equal(count(round, 'arc'), 6, 'eye, pupil and highlight twice');
    const almond = build(screen({eyes: 'almond'})).ops.filter((op) => op[0] === 'ellipse');
    assert.equal(almond.length, 2);
    assert.ok(almond[0][5] !== 0 && almond[0][5] === -almond[1][5], 'almond eyes slant, mirrored');
    const sleepy = build(screen({eyes: 'sleepy'})).ops;
    assert.equal(count(sleepy, 'stroke'), count(base, 'stroke') + 2, 'two lids, the smile and the LED grid');
    ['thin', 'thick', 'arched'].forEach((brows) => {
        const ops = build(screen({brows})).ops;
        assert.equal(count(ops, 'stroke'), count(base, 'stroke') + 2, brows);
    });
    const thick = build(screen({brows: 'thick'})).ops;
    assert.ok(thick.some((op) => op[0] === 'set' && op[1] === 'lineWidth' && op[2] === 7));
    const arched = build(screen({brows: 'arched'})).ops;
    assert.equal(count(arched, 'quadraticCurveTo'), count(base, 'quadraticCurveTo') + 2, 'arched brows are curves');
    // Stubble is 3D on the jaw now (the hair module's beards; its own test): the face canvas draws no
    // shadow for it, so it is not drawn twice. The first version's shadow stays exported for a builder
    // without the hair module (STUBBLE_STOPS, stubbleBand()).
    const stubble = build(screen({beard: 'stubble', haircolor: 'black'})).ops;
    assert.equal(count(stubble, 'createRadialGradient'), count(base, 'createRadialGradient'), 'no canvas stubble');
    assert.ok(STUBBLE_STOPS.length >= 3 && stubbleBand(0, 0).rx > 0);
    assert.deepEqual(build(design({beard: 'stubble'})).ops, build(design({beard: 'stubble'})).ops);
});

test('the face is drawn on the skin unless a design chose the screen, and the screen is coloured glass', () => {
    // The owner (2026-11-29): the first screen face, near black with white eyes and a white mouth on a human head,
    // read as blackface. A look that does not say which face it has gets the drawn face.
    assert.equal(DEFAULT_APPEARANCE.face, 'drawn');
    assert.equal(cleanAppearance({schema: SCHEMA}).face, 'drawn');
    assert.equal(cleanAppearance({schema: SCHEMA, skin: 'brown', hair: 'afro'}).face, 'drawn');
    assert.equal(cleanAppearance({schema: SCHEMA, face: 'screen'}).face, 'drawn');
    assert.equal(parseAppearance(JSON.stringify({schema: SCHEMA, skin: 'deep'})).face, 'drawn');
    assert.equal(cleanAppearance({schema: SCHEMA, face: 'plate'}).face, 'plate');
    const hsl = (hex) => new THREE.Color(hex).getHSL({}, THREE.SRGBColorSpace);
    const colours = (ops, what) => ops.filter((op) => op[0] === 'set' && op[1] === what && typeof op[2] === 'string')
        .map((op) => op[2]);
    Object.keys(SKIN_TONES).concat(['match']).forEach((skin) => {
        Object.keys(COLOURS).forEach((accent) => {
            const eyes = ['dots', 'round', 'almond', 'sleepy'][Object.keys(COLOURS).indexOf(accent) % 4];
            const {avatar, ops} = build(design({face: 'plate', skin, accent, eyes, hair: 'afro', haircolor: 'black'}));
            const what = `${skin} ${accent} ${eyes}`;
            // The features are drawn, cut to the screen, then the screen goes over them (a grey bezel and the
            // glass) with the features again as LED pixels on it.
            const cut = ops.findIndex((op) => op[0] === 'set' && op[1] === 'globalCompositeOperation' && op[2] === 'destination-in');
            assert.ok(cut > 0, `${what}: cut to the screen`);
            assert.ok(ops.slice(cut).some((op) => op[0] === 'drawImage'), `${what}: LED pixels`);
            // The glass: a lit, saturated, cool colour (green to purple), never near white, near black, a skin
            // tone or a warm hue.
            const stops = ops.filter((op) => op[0] === 'addColorStop').map((op) => hsl(op[2]));
            assert.ok(stops.length >= 2, `${what}: glass`);
            stops.forEach((c) => {
                assert.ok(c.h > 0.3 && c.h < 0.8 && c.s > 0.4 && c.l > 0.35 && c.l < 0.75, `${what}: glass ${JSON.stringify(c)}`);
            });
            // The lines are dark on it: brows, lids and the mouth in the display's ink; never the first screen's
            // near-black ground with white lines.
            const fills = colours(ops, 'fillStyle');
            assert.ok(!fills.includes('#1b1f24') && !colours(ops, 'strokeStyle').includes('#e8f4ff'), `${what}: not the old screen`);
            const grid = ops.slice(cut).filter((op) => op[0] === 'set' && op[1] === 'strokeStyle').map((op) => op[2]);
            colours(ops.slice(0, cut), 'strokeStyle').filter((c) => c.startsWith('#') && !grid.includes(c))
                .forEach((c) => assert.ok(hsl(c).l < 0.5, `${what}: line ${c}`));
            avatar.dispose();
        });
    });
    // The plain look (no design): a pale glass visor band, not a dark one.
    const plain = createAvatar(THREE, null, {seed: 'p'});
    const visors = [];
    plain.group.traverse((o) => {
        // (Not the pocket watch's brass case and crown, in the right hand, hidden.)
        if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry' && o.material && o.material.color &&
                !o.name.startsWith('watch')) {
            visors.push(o.material.color.getHSL({}, THREE.SRGBColorSpace).l);
        }
    });
    assert.ok(visors.length > 0 && visors.every((l) => l > 0.7), `visor lightness ${visors}`);
    plain.dispose();
});

test('every value of every face key draws its own face, on the plate and on the skin', () => {
    // With eyes and brows that show the eye and brow colours.
    ['plate', 'drawn'].forEach((face) => {
        const base = {face, eyes: 'round', brows: 'thin'};
        Object.keys(FACE.APPEARANCE).filter((key) => key !== 'nose' && key !== 'earshape').forEach((key) => {
            const seen = new Map();
            CHOICES[key].forEach((value) => {
                const {avatar, ops} = build(design({...base, [key]: value}));
                const drawing = JSON.stringify(ops);
                // The same drawing twice is allowed only where the face module means it: brows in "brown" are the
                // hair colour (brown by default), and a gloss (the natural lip shade) is drawn on the skin only
                // (avatarface.js drawMouth: `env.drawn`).
                const same = seen.get(drawing);
                // On the face screen every brow is in the display's ink.
                const allowed = (key === 'browcolor' && (face === 'plate' || [same, value].sort().join() === 'brown,hair')) ||
                    (key === 'lips' && face === 'plate' && [same, value].sort().join() === 'gloss,none');
                assert.ok(same === undefined || allowed, `${face} ${key}: ${value} is drawn like ${same}`);
                seen.set(drawing, value);
                avatar.dispose();
            });
        });
    });
});

test('ears show with hair that leaves them free, cheaply, in every ear shape', () => {
    CHOICES.hair.filter((hair) => !hairCoversEars(hair)).forEach((hair) => {
        const {avatar} = build(design({hair, ears: true}));
        const ears = avatar.group.getObjectByName('ears');
        assert.ok(ears, hair);
        // The classic ears: a shaped ear each side (rim, hollow; faces 2026-12-03), in one or two meshes, cheaply
        // (704 triangles for both).
        assert.ok(ears.children.length >= 1 && ears.children.length <= 2, hair);
        assert.ok(triangles(ears) <= 720, `${hair}: ${triangles(ears)} triangles`);
        avatar.dispose();
    });
    CHOICES.earshape.forEach((earshape) => {
        const {avatar} = build(design({hair: 'short', ears: true, earshape}));
        const ears = avatar.group.getObjectByName('ears');
        // The face module's ear shapes are both ears in one merged mesh of 704 triangles (faces 2026-12-03).
        assert.ok(ears && triangles(ears) > 0 && triangles(ears) <= 720, `${earshape}: ${ears && triangles(ears)} triangles`);
        assert.ok(drawCalls(ears) <= 2, earshape);
        avatar.dispose();
    });
    const {avatar} = build(design({hair: 'short'}));
    assert.equal(avatar.group.getObjectByName('ears') === undefined, true, 'no ears by default');
    avatar.dispose();
});

test('no ears are built under hair that covers them', () => {
    const shown = CHOICES.hair.filter((hair) => hairCoversEars(hair)).filter((hair) => {
        const {avatar} = build(design({hair, ears: true}));
        const ears = avatar.group.getObjectByName('ears');
        avatar.dispose();
        return ears !== undefined;
    });
    assert.equal(shown.length, 0, `ears under ${shown.join(', ')}`);
});

test('every nose stands in front of the face screen; beards are small and in the hair colour', () => {
    CHOICES.head.forEach((head) => {
        CHOICES.nose.filter((nose) => nose !== 'none').forEach((nose) => {
            const {avatar} = build(design({head, nose}));
            const screen = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('facescreen')));
            const part = avatar.group.getObjectByName('nose');
            const box = new THREE.Box3().setFromPoints(headVertices(avatar, part));
            assert.ok(box.min.z < screen.min.z, `${head} ${nose}: in front of the screen`);
            // The noses are one reshaped sphere of 468 triangles (nostril wings; faces 2026-12-03).
            assert.ok(triangles(part) <= 480, `${head} ${nose}: ${triangles(part)} triangles`);
            assert.equal(drawCalls(part), 1, `${head} ${nose}`);
            avatar.dispose();
        });
    });
    // The first versions' beards keep their parts: in front of the face (beardface), round the jaw
    // (beardlower). The hair module's goatee has a moustache too, and stubble is a thin 3D layer on the jaw.
    const parts = {moustache: ['beardface'], goatee: ['beardface', 'beardlower'], full: ['beardface', 'beardlower'],
        stubble: ['beardlower']};
    Object.keys(parts).forEach((beard) => {
        const {avatar} = build(design({beard}));
        ['beardface', 'beardlower'].forEach((name) => {
            assert.equal(!!avatar.group.getObjectByName(name), parts[beard].includes(name), `${beard} ${name}`);
        });
        avatar.dispose();
    });
    // Every beard is cheap (hair/NOTES.md: face and jaw parts together at most 1500 triangles in 2 draw
    // calls), on both faces.
    const difference = (a, b) => {
        assert.equal(a.length, b.length, 'the same strands');
        return a.reduce((s, c, i) => s + Math.abs(c[0] - b[i][0]) + Math.abs(c[1] - b[i][1]) + Math.abs(c[2] - b[i][2]), 0);
    };
    CHOICES.beard.filter((beard) => beard !== 'none').forEach((beard) => {
        ['plate', 'drawn'].forEach((face) => {
            const {avatar} = build(design({beard, face, skin: 'light'}));
            const found = ['beardface', 'beardlower'].map((name) => avatar.group.getObjectByName(name)).filter(Boolean);
            // The face screen carries no hair: on the plate only the parts round the jaw are built.
            assert.ok(face === 'plate' || found.length > 0, `${beard}: built`);
            assert.ok(face === 'drawn' || !avatar.group.getObjectByName('beardface'), `${beard}: nothing on the screen`);
            const count = found.reduce((n, part) => n + triangles(part), 0);
            const draws = found.reduce((n, part) => n + drawCalls(part), 0);
            assert.ok(count <= 1500 && draws <= 2, `${beard} ${face}: ${count} triangles, ${draws} draw calls`);
            avatar.dispose();
        });
        // In the hair colour by default (beardcolor 'hair'): another hair colour, another beard. With a colour
        // of its own, the hair colour does not matter.
        const colours = (changes) => {
            const {avatar} = build(design({beard, skin: 'light', ...changes}));
            const list = ['beardface', 'beardlower'].map((name) => avatar.group.getObjectByName(name)).filter(Boolean)
                .flatMap(vertexColours);
            avatar.dispose();
            return list;
        };
        const red = colours({haircolor: 'red'});
        const black = colours({haircolor: 'black'});
        assert.ok(difference(red, black) > 0.01, `${beard}: follows the hair`);
        const own = colours({haircolor: 'red', beardcolor: 'blue'});
        assert.ok(difference(own, colours({haircolor: 'black', beardcolor: 'blue'})) < 1e-9, `${beard}: its own colour`);
        // Strands shaded in the beard colour: a share of the vertices is exactly that colour, lighter or darker
        // (stubble is mixed into the skin and is left out).
        if (beard !== 'stubble' && beard !== 'heavystubble') {
            const blue = new THREE.Color(HAIR_COLOURS.blue);
            const unit = (c) => c.map((x) => x / (Math.hypot(...c) || 1));
            const target = unit([blue.r, blue.g, blue.b]);
            const share = own.filter((c) => unit(c).reduce((s, x, i) => s + x * target[i], 0) > 0.995).length / own.length;
            assert.ok(share > 0.1, `${beard}: ${share} of it in the beard colour`);
        }
    });
});

test('the nose, beard and glasses hide while the webcam shows and come back after', () => {
    // The eyewear key decides the glasses now (glasses: true only stands for 'classic' in a document without it).
    const {avatar} = build(design({nose: 'round', beard: 'full', eyewear: 'classic', ears: true}));
    const visible = () => ['nose', 'beardface', 'beardlower', 'glasses', 'ears']
        .map((name) => avatar.group.getObjectByName(name).visible);
    assert.deepEqual(visible(), [true, true, true, true, true]);
    avatar.setVideo(playingVideo());
    avatar.update(performance.now() + 10 * FADE_MS);
    assert.deepEqual(visible(), [false, false, false, false, true], 'ears stay');
    avatar.setVideo(null);
    avatar.update(performance.now() + 10 * FADE_MS);
    assert.deepEqual(visible(), [true, true, true, true, true]);
    avatar.dispose();
    // The modules' parts too: a 3D nose of the face module, the hair module's stubble (round the jaw) and
    // its moustache and patch (in front of the face), the headwear module's eyewear.
    [{nose: 'aquiline', beard: 'stubble', eyewear: 'aviator'}, {nose: 'bulb', beard: 'vandyke', eyewear: 'monocle'}]
        .forEach((changes) => {
            const worn = build(design(changes)).avatar;
            const names = ['nose', 'beardface', 'beardlower', 'glasses'].filter((name) => worn.group.getObjectByName(name));
            const shown = () => names.map((name) => worn.group.getObjectByName(name).visible);
            assert.ok(names.length >= 3, names.join());
            assert.deepEqual(shown(), names.map(() => true));
            worn.setVideo(playingVideo());
            worn.update(performance.now() + 10 * FADE_MS);
            assert.deepEqual(shown(), names.map(() => false), `${JSON.stringify(changes)}: hidden for the webcam`);
            worn.setVideo(null);
            worn.update(performance.now() + 10 * FADE_MS);
            assert.deepEqual(shown(), names.map(() => true));
            worn.dispose();
        });
});

test('every value of every key builds, also on the look without a design', () => {
    Object.keys(CHOICES).forEach((key) => {
        CHOICES[key].forEach((value) => {
            const {avatar} = build(design({[key]: value}));
            assert.ok(avatar.group.getObjectByName('skull'), `${key} ${value}`);
            avatar.dispose();
        });
    });
    const {avatar} = build(null);
    assert.equal(avatar.group.getObjectByName('skull') === undefined, true, 'the first look has its own head');
    assert.equal(avatar.group.getObjectByName('hair') === undefined, true);
    avatar.dispose();
});

/**
 * The largest distance of a set of vertices from the head centre (m).
 *
 * @param {Object[]} vertices THREE.Vector3 list.
 * @returns {number}
 */
const reach = (vertices) => Math.max(...vertices.map((v) => v.length()));

test('buzz is cropped: thinner and tighter than short, with a higher hairline, darker, fading into the skin', () => {
    const short = build(design({hair: 'short'})).avatar;
    const buzz = build(design({hair: 'buzz'})).avatar;
    const shortv = headVertices(short, short.group.getObjectByName('hair'));
    const buzzv = headVertices(buzz, buzz.group.getObjectByName('hair'));
    assert.ok(reach(buzzv) < reach(shortv) - 0.005, `buzz ${reach(buzzv)}, short ${reach(shortv)}`);
    assert.ok(reach(buzzv) < 0.125, 'tight to the head');
    // The hairline: the lowest hair in front of the forehead.
    const hairline = (vertices) => Math.min(...vertices.filter((v) => v.z < -0.06 && Math.abs(v.x) < 0.03).map((v) => v.y));
    assert.ok(hairline(buzzv) > hairline(shortv) + 0.005, 'higher hairline');
    short.dispose();
    buzz.dispose();
    // The hair module colours the strands per vertex (on a white material). The first version made the buzz a
    // duller tint; the hair module keeps the hair's tint, darkens the cropped strands, and fades their edges
    // into the skin (hair/NOTES.md). So: the middle strand is darker than short hair's, in every hair colour,
    // and the buzz's mean colour follows the skin tone while short hair's does not.
    const lightness = (changes) => {
        const {avatar} = build(design(changes));
        const list = vertexColours(avatar.group.getObjectByName('hair'))
            .map((c) => new THREE.Color(...c).getHSL({}).l).sort((a, b) => a - b);
        avatar.dispose();
        return {middle: list[list.length >> 1], mean: list.reduce((a, b) => a + b, 0) / list.length};
    };
    Object.keys(HAIR_COLOURS).forEach((haircolor) => {
        assert.ok(lightness({hair: 'buzz', haircolor}).middle < lightness({hair: 'short', haircolor}).middle,
            `${haircolor}: darker`);
    });
    assert.ok(lightness({hair: 'buzz', skin: 'light'}).mean > lightness({hair: 'buzz', skin: 'deep'}).mean + 0.005,
        'the buzz fades into the skin');
    assert.equal(lightness({hair: 'short', skin: 'light'}).mean, lightness({hair: 'short', skin: 'deep'}).mean,
        'short hair does not');
});

test('the back of long hair is a curved, thick shell hanging to the shoulders, not a board', () => {
    CHOICES.head.forEach((head) => {
        const {avatar} = build(design({head, hair: 'long'}));
        // The hanging hair: the hair module builds one mesh of strands (no separate "fall"), so the part
        // below the head.
        const vertices = headVertices(avatar, avatar.group.getObjectByName('hair')).filter((v) => v.y < -0.06);
        const box = new THREE.Box3().setFromPoints(vertices);
        // Curved round the head: from beside the head to well behind it.
        assert.ok(box.max.z - box.min.z > 0.12, `${head}: depth ${box.max.z - box.min.z}`);
        assert.ok(box.max.x - box.min.x > 0.2, `${head}: width ${box.max.x - box.min.x}`);
        // To the shoulders, longest in the middle (a rounded lower edge). The hair module's long hair falls
        // over the shoulders, so the sides are nearly as long as the middle (about 1.2 cm shorter, it was 2 cm).
        assert.ok(box.min.y < -0.19, `${head}: length`);
        const lowest = (filter) => Math.min(...vertices.filter(filter).map((v) => v.y));
        assert.ok(lowest((v) => Math.abs(v.x) < 0.03) < lowest((v) => Math.abs(v.x) > 0.1) - 0.008, `${head}: rounded edge`);
        // Thick: behind the middle, hair at two depths.
        const middle = vertices.filter((v) => Math.abs(v.x) < 0.01 && v.y < -0.1 && v.z > 0).map((v) => v.z);
        assert.ok(Math.max(...middle) - Math.min(...middle) > 0.012, `${head}: thickness`);
        avatar.dispose();
    });
});

test('the afro is a big round volume that stays clear of the name label', () => {
    CHOICES.head.forEach((head) => {
        const {avatar} = build(design({head, hair: 'afro'}));
        const hair = avatar.group.getObjectByName('hair');
        const box = new THREE.Box3().setFromPoints(headVertices(avatar, hair));
        const skull = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('skull')));
        // The hair module's afro is 1.2-1.33 head widths on the twelve shapes (the first version's clumps
        // reached 1.4): still clearly wider than the head.
        assert.ok(box.max.x > skull.max.x * 1.15, `${head}: wide (${box.max.x / skull.max.x})`);
        assert.ok(box.max.y > skull.max.y + 0.03, `${head}: tall`);
        // The label's lower edge is 0.3 - 0.0625 m above the head centre.
        assert.ok(box.max.y < 0.3 - 0.0625 - 0.02, `${head}: under the label (${box.max.y})`);
        avatar.dispose();
    });
});

nextPart();

test('hats sit on top of the hair and leave out what they would squash', () => {
    ['cap', 'beanie', 'sunhat'].forEach((hat) => {
        CHOICES.head.forEach((head) => {
            ['short', 'afro', 'mohawk', 'topknot', 'curly', 'bob', 'sidepart'].forEach((hair) => {
                const {avatar} = build(design({head, hair, hat}));
                const hatbox = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('hat')));
                const hairbox = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('hair')));
                assert.ok(hatbox.max.y > hairbox.max.y + 0.002, `${hat} ${head} ${hair}: the hat is on top`);
                avatar.dispose();
            });
        });
    });
    // Every hat worn on top (headwear module COVER 'crown') on every style: the hat is on top, and what it would
    // squash is left out. The hair module presses everything above the hat band in to 1.07 head sizes (times
    // HAT_FIT, the room a bulky style gets), and the hat stays outside that (avatarheadwear.js header). On the
    // round head (a sphere of 0.12 m) that is: no hair above the band (within 0.36 pi of the top, avatarhair.js
    // underHat) further than 0.12 * 1.07 * HAT_FIT from the head centre.
    const crowns = CHOICES.hat.filter((hat) => hatCover(hat) === 'crown' && !MODEL_HATS.includes(hat));
    assert.ok(crowns.length > 3, 'the headwear module\'s hats');
    const band = Math.PI * 0.36;
    crowns.forEach((hat) => {
        CHOICES.hair.filter((hair) => hair !== 'none').forEach((hair) => {
            const {avatar} = build(design({hair, hat}));
            const hatbox = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('hat')));
            const strands = avatar.group.getObjectByName('hair').getObjectByName('strands');
            const vertices = headVertices(avatar, strands);
            // A flower crown is a wreath round the head, not over it: the hair shows above it.
            if (hat !== 'flowercrown') {
                const top = Math.max(...vertices.map((v) => v.y));
                assert.ok(hatbox.max.y > top + 0.002, `${hat} ${hair}: the hat is on top`);
            }
            const room = 0.12 * 1.07 * (HAIR.HAT_FIT[hair] || 1) + 1e-4;
            const out = vertices.filter((v) => Math.acos(v.y / v.length()) < band && v.length() > room);
            assert.equal(out.length, 0, `${hat} ${hair}: ${out.length} hair vertices squashed through the hat`);
            avatar.dispose();
        });
    });
    // Without a hat the parts a hat squashes are there (crests, knots, buns, puffs, curls on top): the hair
    // reaches further from the head centre.
    const top = (changes) => {
        const {avatar} = build(design(changes));
        const y = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('hair'))).max.y;
        avatar.dispose();
        return y;
    };
    const far = (changes) => {
        const {avatar} = build(design(changes));
        const most = reach(headVertices(avatar, avatar.group.getObjectByName('hair')));
        avatar.dispose();
        return most;
    };
    ['mohawk', 'topknot', 'bun', 'highpuff', 'spacebuns', 'curltop', 'bantu'].forEach((hair) => {
        assert.ok(far({hair, hat: 'cap'}) < far({hair}) - 0.01, `${hair}: its top is left out under a hat`);
    });
    // The hair module's afro is smaller than the first version's (its top 0.167 m above the head centre on the
    // round head, under a cap 0.151 m), so it loses 1.5 cm under a hat rather than the 2 cm asked of the first.
    assert.ok(top({hair: 'afro', hat: 'cap'}) < top({hair: 'afro'}) - 0.01, 'the afro is flatter under a hat');
    // A hat over hair that does not stand out keeps its own size; over bulky hair it is drawn bigger.
    let {avatar} = build(design({hair: 'short', hat: 'cap'}));
    assert.equal(avatar.group.getObjectByName('hat').scale.x, 1);
    avatar.dispose();
    ({avatar} = build(design({hair: 'afro', hat: 'cap'})));
    assert.ok(avatar.group.getObjectByName('hat').scale.x > 1, 'bigger over an afro');
    avatar.dispose();
});

test('the hair ties are pressed in under a hat too', () => {
    const band = Math.PI * 0.36;
    const bad = [];
    // The styles with ties (in the accent colour).
    const tied = CHOICES.hair.filter((hair) => {
        const {avatar} = build(design({hair}));
        const found = !!avatar.group.getObjectByName('hair').getObjectByName('ties');
        avatar.dispose();
        return found;
    });
    assert.ok(tied.includes('ponytail'), tied.join());
    CHOICES.hat.filter((hat) => hatCover(hat) === 'crown' && !MODEL_HATS.includes(hat)).forEach((hat) => {
        tied.forEach((hair) => {
            const {avatar} = build(design({hair, hat}));
            const ties = avatar.group.getObjectByName('hair').getObjectByName('ties');
            if (ties) {
                const room = 0.12 * 1.07 * (HAIR.HAT_FIT[hair] || 1) + 1e-4;
                const out = headVertices(avatar, ties).filter((v) => Math.acos(v.y / v.length()) < band && v.length() > room);
                if (out.length) {
                    bad.push(`${hat} ${hair}: ${out.length}`);
                }
            }
            avatar.dispose();
        });
    });
    assert.equal(bad.length, 0, `tie vertices outside the room under the hat: ${bad.join(', ')}`);
});

test('hair that leaves the ears free is cut round them', () => {
    CHOICES.head.forEach((head) => {
        CHOICES.hair.filter((hair) => !hairCoversEars(hair)).forEach((hair) => {
            const {avatar} = build(design({head, hair, ears: true}));
            avatar.group.updateMatrixWorld(true);
            const head3d = avatar.group.getObjectByName('head');
            const hairv = headVertices(avatar, avatar.group.getObjectByName('hair'));
            // The classic ears (the ones the hair is cut for), each side's core: the middle 60% of its box, in
            // the head's space (the whole box would also catch the scalp hair at its corners, beside the ear).
            const earv = headVertices(avatar, avatar.group.getObjectByName('ears'));
            [-1, 1].forEach((side) => {
                const box = new THREE.Box3().setFromPoints(earv.filter((v) => v.x * side > 0));
                if (box.isEmpty()) {
                    return;
                }
                const centre = box.getCenter(new THREE.Vector3());
                const core = box.clone().translate(centre.clone().negate()).applyMatrix4(new THREE.Matrix4().makeScale(0.6, 0.6, 0.6))
                    .translate(centre);
                const inside = hairv.filter((v) => core.containsPoint(v));
                assert.equal(inside.length, 0, `${head} ${hair}: ${inside.length} hair vertices in an ear`);
            });
            assert.ok(head3d, head);
            assert.ok(triangles(avatar.group.getObjectByName('hair')) <= HAIR_TRIANGLES_MAX, `${head} ${hair}`);
            avatar.dispose();
        });
    });
    // Without ears the sides are whole, as before; with them, the hair is cut round the ears: fewer vertices
    // beside the head at ear height.
    const beside = (ears) => {
        const {avatar} = build(design({hair: 'short', ears}));
        const count = headVertices(avatar, avatar.group.getObjectByName('hair'))
            .filter((v) => Math.abs(v.x) > 0.1 && Math.abs(v.y) < 0.02 && Math.abs(v.z) < 0.02).length;
        avatar.dispose();
        return count;
    };
    assert.ok(beside(true) < beside(false), 'cut round the ears');
});

test('light skin stays warm, the nose is small and in the skin tone, no hair or nose on the face screen', () => {
    ['porcelain', 'fair', 'light'].forEach((skin) => {
        const {avatar} = build(design({skin}));
        const material = avatar.group.getObjectByName('skull').material;
        assert.equal(material.metalness, 0, skin);
        assert.ok(material.emissiveIntensity > 0.1, `${skin}: glows a little`);
        assert.ok(material.emissive.r > material.emissive.b * 1.2, `${skin}: in a warm tint`);
        avatar.dispose();
    });
    CHOICES.nose.filter((nose) => nose !== 'none').forEach((nose) => {
        const {avatar} = build(design({nose, skin: 'medium'}));
        const part = avatar.group.getObjectByName('nose');
        const size = new THREE.Box3().setFromPoints(headVertices(avatar, part)).getSize(new THREE.Vector3());
        // Since the faces round (2026-12-03) every nose has form, the first versions' three too: the small ones
        // (small, pointed) stay under 3.3 cm, the others are life-size noses, the biggest (bulb, broad) under 5 cm,
        // still well inside the eyes (0.08 m apart).
        const most = ['small', 'pointed'].includes(nose) ? 0.033 : 0.05;
        const big = Math.max(size.x, size.y, size.z);
        assert.ok(big <= most, `${nose}: small: ${big.toFixed(4)}`);
        assert.equal(part.material.color.getHex(), new THREE.Color(SKIN_TONES.medium).getHex(), `${nose}: skin tone`);
        assert.ok(part.material.emissiveIntensity > 0, `${nose}: soft shading`);
        avatar.dispose();
    });
    // The face screen is a device: no moustache, patch under the lip or nose stands on its glass (2026-11-29);
    // on the skin they are there.
    Object.keys(HAIR_COLOURS).forEach((haircolor) => {
        ['moustache', 'goatee', 'full'].forEach((beard) => {
            const plate = build(design({beard, haircolor, nose: 'pointed', face: 'plate'})).avatar;
            assert.equal(plate.group.getObjectByName('beardface'), undefined, `${haircolor} ${beard}: none on the screen`);
            assert.equal(plate.group.getObjectByName('nose'), undefined, `${haircolor} ${beard}: no nose on the screen`);
            plate.dispose();
            const drawn = build(design({beard, haircolor, nose: 'pointed', face: 'drawn'})).avatar;
            assert.ok(drawn.group.getObjectByName('beardface'), `${haircolor} ${beard}: on the skin`);
            assert.ok(drawn.group.getObjectByName('nose'), `${haircolor} ${beard}: a nose on the skin`);
            drawn.dispose();
        });
    });
});

// Hair follow-ups: the buzz outline, the rounded ear cut, the side part's parting.

test('buzz has its own outline: tight, low, and its lower edge sinks into the head (no rim)', () => {
    const short = build(design({hair: 'short'})).avatar;
    const buzz = build(design({hair: 'buzz'})).avatar;
    const shortv = headVertices(short, short.group.getObjectByName('hair'));
    const buzzv = headVertices(buzz, buzz.group.getObjectByName('hair'));
    // At ear height, short hair stands out round the head; the buzz cut keeps to the head's outline. (The hair
    // module's buzz is a shell 1-2 mm off the head, 0.1206 m at ear height; the first version's sank into it.)
    const width = (vertices) => Math.max(...vertices.filter((v) => Math.abs(v.y) < 0.015).map((v) => Math.abs(v.x)));
    assert.ok(width(buzzv) < width(shortv) - 0.003, `buzz ${width(buzzv)}, short ${width(shortv)}`);
    assert.ok(width(buzzv) <= 0.12 * 1.01, 'about the head itself');
    // Thin everywhere: no buzz hair stands more than 2 mm off the 0.12 m head.
    assert.ok(buzzv.every((v) => v.length() < 0.122), `buzz reaches ${reach(buzzv)}`);
    // Its lowest edge lies on the skin (within 1%), so it has no rim; in the hair module every edge ends on the
    // skin (short hair's too), so this no longer tells buzz from short.
    const lowest = (vertices) => vertices.filter((v) => v.y < Math.min(...vertices.map((p) => p.y)) + 0.002);
    lowest(buzzv).forEach((v) => assert.ok(v.length() < 0.12 * 1.01, `buzz edge at ${v.length()}`));
    // The taper is smooth: the shell size never jumps.
    for (let t = 0; t < Math.PI; t += 0.01) {
        assert.ok(Math.abs(shellScale(1.008, t + 0.01, {from: 1.3, to: 1.9, floor: 0.98}) -
            shellScale(1.008, t, {from: 1.3, to: 1.9, floor: 0.98})) < 0.002);
    }
    short.dispose();
    buzz.dispose();
});

test('shell taper: the size, then a smooth step down to the floor', () => {
    assert.equal(shellScale(1.07, 1, null), 1.07);
    const taper = {from: 1, to: 2, floor: 0.98};
    assert.equal(shellScale(1.07, 0.5, taper), 1.07);
    assert.equal(shellScale(1.07, 1, taper), 1.07);
    assert.ok(Math.abs(shellScale(1.07, 2, taper) - 0.98) < DELTA);
    assert.ok(Math.abs(shellScale(1.07, 3, taper) - 0.98) < DELTA);
    assert.ok(Math.abs(shellScale(1.07, 1.5, taper) - 1.025) < DELTA, 'half way in the middle');
    assert.equal(shellScale(1.07, 1.5, {from: 2, to: 1, floor: 0.9}), 1.07, 'a reversed taper is none');
});

test('the cut round the ears is a rounded arch, not a rectangle', () => {
    const to = Math.PI * 0.6;
    const top = earCutBottom(0, to);
    assert.ok(top < to - 0.3, 'the arch rises over the ear');
    assert.equal(earCutBottom(0.1, to), top, 'flat over the ear');
    assert.equal(earCutBottom(1, to), to, 'full length away from the ear');
    assert.equal(earCutBottom(-1, to), to, 'on both sides');
    // Rounded: the edge passes through heights between the top and the full length, never rising.
    const samples = [];
    for (let d = 0; d <= 0.5; d += 0.005) {
        samples.push(earCutBottom(d, to));
    }
    for (let i = 1; i < samples.length; i++) {
        assert.ok(samples[i] >= samples[i - 1] - DELTA, 'never rises away from the ear');
    }
    const between = samples.filter((theta) => theta > top + (to - top) * 0.1 && theta < to - (to - top) * 0.1);
    assert.ok(between.length >= 4, `${between.length} points on the rounded part`);
    // Hair that ends above the cut is not cut.
    assert.equal(earCutBottom(0, Math.PI * 0.3), Math.PI * 0.3);
    // On the head: the hair's lower edge over an ear is curved (many heights), not two steps. (The hair module
    // builds one mesh of strands, so all the hair round the left ear.)
    const {avatar} = build(design({hair: 'short', ears: true}));
    const cut = headVertices(avatar, avatar.group.getObjectByName('hair'));
    const heights = new Set(cut.filter((v) => v.x < -0.08 && v.y < 0.03 && v.y > -0.05)
        .map((v) => Math.round(v.y * 1000)));
    // Several heights (a curve), not the two of a rectangular cut; the mesh's own resolution sets how many.
    assert.ok(heights.size >= 5, `${heights.size} heights round the left ear`);
    avatar.dispose();
});

test('the side part covers the whole crown, so no skin shows through the parting', () => {
    // The first version built a darker crown under the parting's step ("parting"); the hair module builds one
    // mesh of strands. What counts is the same: looking down at the crown from any direction, the outermost
    // hair lies above the skin. Short hair and the buzz cut cover the crown too (balding and receding do not).
    ['sidepart', 'short', 'buzz'].forEach((hair) => {
        CHOICES.head.forEach((head) => {
            const {avatar} = build(design({head, hair, haircolor: 'blonde'}));
            const skull = avatar.group.getObjectByName('skull');
            const strands = avatar.group.getObjectByName('hair');
            const bare = [];
            for (let theta = 0.02; theta < Math.PI * 0.25; theta += Math.PI * 0.04) {
                for (let phi = 0; phi < Math.PI * 2; phi += Math.PI / 8) {
                    const ray = new THREE.Ray(new THREE.Vector3(),
                        new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)));
                    const skin = Math.max(0, ...crossings(avatar, skull, ray));
                    const top = Math.max(0, ...crossings(avatar, strands, ray));
                    if (!(top > skin * 1.002)) {
                        bare.push(`${theta.toFixed(2)}/${phi.toFixed(2)}`);
                    }
                }
            }
            assert.equal(bare.length, 0, `${hair} ${head}: skin shows at ${bare.join(' ')}`);
            avatar.dispose();
        });
    });
});

// Costumes: the pure parts.

test('assets: only the outfit and the hat, as clean http(s) URLs, from an object or JSON', () => {
    const url = 'https://example.org/local/vravatar/costumes/suit-tie.glb';
    assert.deepEqual(parseAssets({outfit: url, hat: 'http://example.org/h.glb', other: url}),
        {outfit: url, hat: 'http://example.org/h.glb'});
    assert.deepEqual(parseAssets(JSON.stringify({outfit: url})), {outfit: url});
    ['', '{', '[]', 'null', '"x"', null, undefined, 3, [url]].forEach((value) => {
        assert.deepEqual(parseAssets(value), {}, JSON.stringify(value));
    });
    assert.deepEqual(parseAssets({outfit: 'javascript:alert(1)', hat: '/local/vravatar/x.glb'}), {});
    assert.deepEqual(parseAssets({outfit: ' ' + url + ' '}), {outfit: url}, 'trimmed');
    assert.deepEqual(parseAssets({outfit: 'https://example.org/' + 'x'.repeat(2100)}), {}, 'too long');
});

test('costume extras are read and cleaned; unusable ones give null', () => {
    const body = {schema: COSTUME_SCHEMA, kind: 'body', neck: [0, 1.6, 0.05], headscale: 1.5, tint: ['suit', 'tie', 3],
        ownhands: true, lights: [[0, 1, 0], [1, 2], 'x', [0, 1.1, -0.1]], credit: 'Someone, CC0', licence: 'CC0-1.0'};
    const clean = parseCostumeExtras({vrroom: body});
    assert.deepEqual(clean, {kind: 'body', neck: [0, 1.6, 0.05], headscale: 1.5, screen: null, tint: ['suit', 'tie'],
        ownhands: true, lights: [[0, 1, 0], [0, 1.1, -0.1]], hat: null, credit: 'Someone, CC0', licence: 'CC0-1.0'});
    assert.deepEqual(parseCostumeExtras(body), clean, 'the inner object too');
    assert.equal(parseCostumeExtras({...body, schema: 'other'}), null);
    assert.equal(parseCostumeExtras({...body, kind: 'pet'}), null);
    assert.equal(parseCostumeExtras(null), null);
    assert.equal(parseCostumeExtras('x'), null);
    // Defaults and limits.
    const bare = parseCostumeExtras({schema: COSTUME_SCHEMA, kind: 'body', neck: [0, 'a', 0], headscale: 99});
    assert.deepEqual(bare.neck, [0, 1.6, 0]);
    assert.equal(bare.headscale, 3);
    assert.equal(parseCostumeExtras({schema: COSTUME_SCHEMA, kind: 'body', headscale: -1}).headscale, 1);
    assert.equal(bare.ownhands, false);
    assert.deepEqual(bare.tint, []);
    // A device needs a screen; its normal is made a unit vector.
    const device = {schema: COSTUME_SCHEMA, kind: 'device', neck: [0, 1.6, 0],
        screen: {center: [0, 1.6, -0.12], size: [0.45, 0.25], normal: [0, 0, -2]}};
    assert.deepEqual(parseCostumeExtras(device).screen, {center: [0, 1.6, -0.12], size: [0.45, 0.25], normal: [0, 0, -1]});
    assert.equal(parseCostumeExtras({...device, screen: null}), null);
    assert.equal(parseCostumeExtras({...device, screen: {center: [0, 1.6, -0.12], size: [0, 0.2]}}), null);
    assert.deepEqual(parseCostumeExtras({...device, screen: {center: [0, 1, 0], size: [1, 1], normal: [0, 0, 0]}}).screen.normal,
        [0, 0, -1]);
    // An accessory needs its hat offset.
    const hat = {schema: COSTUME_SCHEMA, kind: 'accessory', hat: {offset: [0, 0.045, 0]}};
    assert.deepEqual(parseCostumeExtras(hat).hat, {offset: [0, 0.045, 0]});
    assert.equal(parseCostumeExtras({...hat, hat: {}}), null);
    // Found on the scene, or on the first node that has them (the root node of the exported model).
    const scene = new THREE.Group();
    const node = new THREE.Group();
    node.userData = {vrroom: body};
    scene.add(node);
    assert.deepEqual(findCostumeExtras(scene), clean);
    scene.userData = {vrroom: hat};
    assert.equal(findCostumeExtras(scene).kind, 'accessory', 'the scene first');
    assert.equal(findCostumeExtras(new THREE.Group()), null);
    assert.equal(findCostumeExtras(null), null);
});

test('how a costume is worn: body, floating device, standing device, hat', () => {
    const extras = (more) => parseCostumeExtras({schema: COSTUME_SCHEMA, neck: [0, 1.6, 0],
        screen: {center: [0, 1.6, -0.12], size: [0.45, 0.25]}, hat: {offset: [0, 0.04, 0]}, ...more});
    assert.equal(costumeLayout(extras({kind: 'body'}), 0), 'body');
    assert.equal(costumeLayout(extras({kind: 'device'}), 1.29), 'device', 'a laptop floats');
    assert.equal(costumeLayout(extras({kind: 'device'}), 0), 'standing', 'a robot with a screen head stands');
    assert.equal(costumeLayout(extras({kind: 'accessory'}), -0.15), 'hat');
    assert.equal(costumeLayout(null, 0), '');
});

test('tint: only the materials named in the extras, each once', () => {
    const suit = {name: 'suit'};
    const tie = {name: 'tie'};
    const skin = {name: 'skin'};
    assert.deepEqual(selectTintMaterials([suit, skin, tie, suit, null, {}], ['suit', 'tie']), [suit, tie]);
    assert.deepEqual(selectTintMaterials([suit, skin], []), []);
    assert.deepEqual(selectTintMaterials([suit], undefined), []);
    assert.deepEqual(selectTintMaterials(null, ['suit']), []);
    assert.deepEqual(selectTintMaterials([{name: 'Suit'}], ['suit']), [], 'names match exactly');
});

test('the face fits a device screen: in front of it, all of it in view', () => {
    const screen = {center: [0, 1.6, -0.12], size: [0.45, 0.25], normal: [0, 0, -1]};
    const fit = fitScreen(screen, [0, 1.6, 0], 192 / 141);
    assert.ok(Math.abs(fit.position[0]) < DELTA && Math.abs(fit.position[1]) < DELTA);
    assert.ok(fit.position[2] < -0.12 && fit.position[2] > -0.13, 'a few mm in front of the screen');
    assert.equal(fit.width, 0.45);
    assert.equal(fit.height, 0.25);
    assert.ok(fit.crop.repeaty === 1 && fit.crop.offsety === 0, 'all its height on a wide screen');
    assert.ok(Math.abs(fit.crop.repeatx - (0.45 / 0.25) / (192 / 141)) < 1e-9, 'with room at the sides');
    assert.ok(Math.abs(fit.crop.offsetx + (fit.crop.repeatx - 1) / 2) < 1e-9, 'in the middle');
    // Relative to the neck point, wherever the screen is.
    const robot = fitScreen({center: [0, 1.589, -0.24], size: [0.6, 0.288], normal: [0, 0, -1]}, [0, 1.599, 0.066], 4 / 3);
    assert.ok(Math.abs(robot.position[1] + 0.01) < 1e-6);
    assert.ok(Math.abs(robot.position[2] + 0.306 + 0.003) < 1e-6);
    // A tall screen shows all its width, with room above and below.
    const tall = fitScreen({center: [0, 0, 0], size: [0.2, 0.4], normal: [0, 0, -1]}, [0, 0, 0], 4 / 3).crop;
    assert.ok(tall.repeatx === 1 && tall.repeaty > 1);
});

test('a device tilts with half the head pitch, never more than 0.3 rad', () => {
    assert.equal(devicePitch([0, 0, -1]), 0);
    const up = devicePitch([0, Math.sin(0.4), -Math.cos(0.4)]);
    assert.ok(Math.abs(up - 0.2) < 1e-9, String(up));
    assert.ok(Math.abs(devicePitch([0, -Math.sin(0.4), -Math.cos(0.4)]) + 0.2) < 1e-9);
    assert.equal(devicePitch([0, 1, 0]), 0.3);
    assert.equal(devicePitch([0, -1, 0]), -0.3);
});

test('costume lamps pulse gently, and stay steady with reduced motion', () => {
    const values = [];
    for (let t = 0; t < 2000; t += 50) {
        values.push(lightPulse(0, t, false));
        assert.equal(lightPulse(2, t, true), 1);
    }
    assert.ok(Math.min(...values) >= 0.3 && Math.max(...values) <= 1);
    assert.ok(Math.max(...values) - Math.min(...values) > 0.4, 'it pulses');
    assert.notEqual(lightPulse(0, 100, false), lightPulse(1, 100, false), 'out of step');
});

// Costumes on avatars, with stand-in models and a stand-in loader.

/** Shared material of the stand-in models (never changed by tinting). */
const MATERIALS = {
    suit: new THREE.MeshStandardMaterial({name: 'suit', color: 0x222222}),
    skin: new THREE.MeshStandardMaterial({name: 'skin', color: 0xe0b090}),
    case: new THREE.MeshStandardMaterial({name: 'case', color: 0x888888}),
    screen: new THREE.MeshStandardMaterial({name: 'screen', color: 0x111111}),
    hat: new THREE.MeshStandardMaterial({name: 'hat', color: 0x111111}),
};

/**
 * A stand-in costume model: boxes (with materials) under a scene that carries the extras.
 *
 * @param {Object} extras The "vrroom" extras.
 * @param {Array[]} boxes [material name, [w, h, d], [x, y, z]]
 * @returns {Object} THREE.Group
 */
const model = (extras, boxes) => {
    const scene = new THREE.Group();
    scene.userData = {vrroom: {schema: COSTUME_SCHEMA, ...extras}};
    boxes.forEach(([material, size, at]) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), MATERIALS[material]);
        mesh.position.set(at[0], at[1], at[2]);
        scene.add(mesh);
    });
    return scene;
};

const URLS = {
    suit: 'https://example.org/costumes/suit.glb',
    laptop: 'https://example.org/costumes/laptop.glb',
    robot: 'https://example.org/costumes/robot.glb',
    hat: 'https://example.org/costumes/hat.glb',
    missing: 'https://example.org/costumes/missing.glb',
};

/** The stand-in models by URL. */
const MODELS = {
    [URLS.suit]: model({kind: 'body', neck: [0, 1.6, 0.05], headscale: 1.5, tint: ['suit'], ownhands: true,
        lights: [[-0.04, 1.2, -0.12], [0.04, 1.2, -0.12], [0, 1.1, -0.12]]},
    [['suit', [0.5, 1.2, 0.3], [0, 0.9, 0]], ['skin', [0.1, 0.1, 0.1], [0, 1.5, 0]]]),
    [URLS.laptop]: model({kind: 'device', neck: [0, 1.6, 0], screen: {center: [0, 1.6, -0.12], size: [0.45, 0.25],
        normal: [0, 0, -1]}}, [['case', [0.5, 0.3, 0.02], [0, 1.6, -0.11]], ['screen', [0.45, 0.25, 0.005], [0, 1.6, -0.118]]]),
    [URLS.robot]: model({kind: 'device', neck: [0, 1.6, 0.06], ownhands: true, screen: {center: [0, 1.59, -0.24],
        size: [0.6, 0.29], normal: [0, 0, -1]}}, [['case', [0.6, 1.95, 0.4], [0, 0.975, 0]]]),
    [URLS.hat]: model({kind: 'accessory', hat: {offset: [0, 0.045, 0]}}, [['hat', [0.4, 0.2, 0.4], [0, 0.1, 0]]]),
};

/**
 * A stand-in glTF loader that counts its loads.
 *
 * @returns {Object} {loads: string[], loadAsync(url)}
 */
const standInLoader = () => {
    const loader = {loads: []};
    loader.loadAsync = (url) => {
        loader.loads.push(url);
        return MODELS[url] ? Promise.resolve({scene: MODELS[url]}) : Promise.reject(new Error('404 ' + url));
    };
    return loader;
};

/**
 * Build an avatar that wears costumes, and wait until it is dressed.
 *
 * @param {Object} changes Design changes.
 * @param {Object} assets {outfit, hat}
 * @param {Object} more More options (loader, onError).
 * @returns {Promise<Object>} The avatar.
 */
const dressed = async(changes, assets, more = {}) => {
    const avatar = createAvatar(THREE, design(changes), {name: 'Costume', seed: 'abc', assets: assets,
        loader: more.loader || standInLoader(), onError: more.onError});
    await avatar.whenDressed();
    return avatar;
};

/** A time when the first lamp is at its brightest (ms): a quarter of its period. */
const LIGHTS_PEAK = 1800 / 4;

/** A pose at (1, 1.5, 2), turned by yaw and pitch. */
const turned = (yaw, pitch = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    return {h: [1, 1.5, 2, q.x, q.y, q.z, q.w], l: null, r: null};
};

/**
 * World position of an object.
 *
 * @param {Object} object THREE.Object3D
 * @returns {Object} THREE.Vector3
 */
const worldOf = (object) => {
    object.updateWorldMatrix(true, false);
    return new THREE.Vector3().setFromMatrixPosition(object.matrixWorld);
};

test('a body costume replaces the body, carries the head at its neck and takes the accent colour', async() => {
    clearCostumes();
    const loader = standInLoader();
    const avatar = await dressed({outfit: 'suit-test', accent: 'pink'}, {outfit: URLS.suit}, {loader});
    const g = avatar.group;
    assert.equal(g.getObjectByName('body').visible, false, 'the built body is hidden');
    assert.equal(g.getObjectByName('head').visible, true, 'our head stays');
    const costume = g.getObjectByName('costume');
    assert.ok(costume, 'worn');
    assert.notEqual(costume, MODELS[URLS.suit], 'a clone of the shared model');
    // Tint: the suit in the accent colour, as a copy; the skin is the shared material.
    const meshes = costume.children.filter((child) => child.isMesh && child.name !== 'costumelight');
    const suit = meshes.find((mesh) => mesh.material.name === 'suit');
    const skin = meshes.find((mesh) => mesh.material.name === 'skin');
    assert.equal(suit.material !== MATERIALS.suit, true);
    assert.equal(suit.material.color.getHex(), new THREE.Color(COLOURS.pink).getHex());
    assert.equal(MATERIALS.suit.color.getHex(), 0x222222, 'the shared model keeps its colour');
    assert.equal(skin.material === MATERIALS.skin, true);
    // The head (scaled by headscale) sits at the neck point, and the costume turns with the head's yaw.
    avatar.setPose(turned(Math.PI / 2), '3d');
    g.updateMatrixWorld(true);
    const head = g.getObjectByName('head');
    assert.ok(Math.abs(head.scale.x - 1.5) < 1e-9, 'headscale');
    const neck = costume.localToWorld(new THREE.Vector3(0, 1.6, 0.05));
    assert.ok(neck.distanceTo(worldOf(head)) < 1e-6, 'the neck point is at the head centre');
    const feet = costume.localToWorld(new THREE.Vector3(0, 0, 0));
    assert.ok(Math.abs(feet.y - (1.5 - 1.6)) < 1e-6, 'hangs from the head like the body');
    // One metre in front of the neck point (which sits 5 cm behind the costume's centre line).
    const front = costume.localToWorld(new THREE.Vector3(0, 1.6, 0.05 - 1)).sub(neck);
    assert.ok(Math.abs(front.x + 1) < 1e-6, 'turned with the yaw (facing -X)');
    // The webcam still doubles the head (on top of headscale).
    avatar.setVideo(playingVideo());
    avatar.update(performance.now() + 10 * FADE_MS);
    assert.ok(Math.abs(head.scale.x - 3) < 1e-9);
    // Lamps in the accent colour and two fixed colours, pulsing.
    const lights = [];
    costume.traverse((child) => {
        if (child.name === 'costumelight') {
            lights.push(child);
        }
    });
    assert.equal(lights.length, 3);
    // Big enough to see: a bead of about 2.5-3 cm with a soft halo around it, never picked.
    lights.forEach((light) => {
        light.geometry.computeBoundingSphere();
        const radius = light.geometry.boundingSphere.radius;
        assert.ok(radius >= 0.025 && radius <= 0.03, 'lamp radius ' + radius);
        const halo = light.getObjectByName('costumelighthalo');
        assert.ok(halo && halo.isSprite, 'a halo');
        assert.ok(halo.scale.x > 2 * radius, 'the halo is wider than the bead');
        assert.equal(halo.material.blending, THREE.AdditiveBlending);
        assert.equal(halo.material.depthWrite, false);
        assert.equal(halo.raycast(), undefined);
    });
    assert.equal(lights[0].getObjectByName('costumelighthalo').material.map,
        lights[1].getObjectByName('costumelighthalo').material.map, 'one halo texture');
    avatar.update(0);
    const glow = lights[0].getObjectByName('costumelighthalo').material.opacity;
    avatar.update(450);
    assert.notEqual(lights[0].getObjectByName('costumelighthalo').material.opacity, glow, 'the halo pulses too');
    avatar.update(0);
    const first = lights[0].material.color.clone();
    avatar.update(450);
    assert.notEqual(lights[0].material.color.getHex(), first.getHex(), 'pulses');
    avatar.update(LIGHTS_PEAK);
    const hsl = lights[0].material.color.getHSL({});
    assert.ok(Math.abs(hsl.h - new THREE.Color(COLOURS.pink).getHSL({}).h) < 0.02, 'the first lamp is in the accent');
    // One load for every avatar that wears it.
    const second = await dressed({outfit: 'suit-test'}, {outfit: URLS.suit}, {loader});
    assert.equal(loader.loads.length, 1, 'loaded once');
    assert.notEqual(second.group.getObjectByName('costume'), costume);
    avatar.dispose();
    second.dispose();
});

test('a device replaces the head and the body and shows the face on its screen', async() => {
    clearCostumes();
    const avatar = await dressed({outfit: 'laptop-test'}, {outfit: URLS.laptop});
    const g = avatar.group;
    assert.equal(g.getObjectByName('body').visible, false);
    assert.equal(g.getObjectByName('head').visible, false);
    const holder = g.getObjectByName('outfit');
    const face = g.getObjectByName('facescreen');
    const video = g.getObjectByName('videoscreen');
    assert.equal(face.parent, holder, 'the face screen is on the device');
    assert.equal(video.parent, holder);
    assert.ok(face.visible);
    face.geometry.computeBoundingBox();
    const size = face.geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x - 0.45) < 1e-6 && Math.abs(size.y - 0.25) < 1e-6, 'fitted to the screen');
    assert.ok(face.position.z < -0.12 && video.position.z < face.position.z, 'in front of the screen, the video in front');
    // Facing -Z (towards whoever looks at the front of the device).
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(face.quaternion);
    assert.ok(normal.z < -0.999);
    // The face from below its mouth up, with room at the sides of the wide screen.
    const map = face.material.map;
    assert.ok(map.repeat.y < 1 && map.repeat.x > 1);
    // The head does not grow for the webcam, and the video is cropped to the screen.
    avatar.setPose(turned(0, 0.5), '3d');
    avatar.setVideo(playingVideo());
    avatar.update(performance.now() + 10 * FADE_MS);
    assert.equal(g.getObjectByName('head').scale.x, 1);
    assert.ok(video.visible && video.material.opacity > 0.99);
    assert.deepEqual([video.material.map.repeat.x, video.material.map.repeat.y],
        [coverCrop(320 / 240, 0.45 / 0.25).repeatx, coverCrop(320 / 240, 0.45 / 0.25).repeaty]);
    // It turns with the head, and tilts a little with its pitch.
    assert.ok(Math.abs(holder.rotation.x - devicePitch(new THREE.Vector3(0, 0, -1)
        .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0, 'YXZ'))).toArray())) < 1e-6);
    assert.ok(holder.rotation.x > 0 && holder.rotation.x <= 0.3);
    // The name tag is above the device.
    const label = g.getObjectByName('label');
    assert.ok(label.position.y - 1.5 >= 0.3 - 1e-9);
    avatar.dispose();
});

test('a device shows all of the face: the mouth and the brows of every face layout, on every costume\'s screen', async() => {
    // The laptop's screen cut the mouth off at the bottom (2026-12-22). Width and height of the costumes' screens (m).
    const screens = {laptop: [0.45, 0.2507], monitor: [0.45, 0.2773], computer: [0.45, 0.3725], tv: [0.45, 0.3919]};
    for (const [name, size] of Object.entries(screens)) {
        const url = `https://example.org/costumes/${name}-size.glb`;
        MODELS[url] = model({kind: 'device', neck: [0, 1.6, 0], screen: {center: [0, 1.6, -0.12], size, normal: [0, 0, -1]}},
            [['case', [0.5, 0.45, 0.02], [0, 1.6, -0.11]]]);
        for (const facelayout of CHOICES.facelayout) {
            clearCostumes();
            const avatar = await dressed({outfit: 'screen-test', face: 'drawn', facelayout}, {outfit: url});
            const map = avatar.group.getObjectByName('facescreen').material.map;
            // The face's picture is 0.136 m high, round 0.028 m under the head's middle.
            const low = -0.028 - 0.068 + 0.136 * map.offset.y;
            const high = low + 0.136 * map.repeat.y;
            const at = faceHeights(design({facelayout}));
            assert.ok(low <= at.MOUTH_Y - 0.016, `${name}, ${facelayout}: the screen begins at ${low.toFixed(3)} m, `
                + `the mouth's middle is at ${at.MOUTH_Y.toFixed(3)} m`);
            assert.ok(high >= at.EYE_Y + 0.03, `${name}, ${facelayout}: the brows are in it`);
            assert.ok(map.repeat.x >= 0.8, `${name}: both eyes with room beside them`);
            // Not stretched.
            const stretch = (0.15 * map.repeat.x / size[0]) / (0.136 * map.repeat.y / size[1]);
            assert.ok(Math.abs(stretch - 1) < 0.02, `${name}: in proportion`);
            avatar.dispose();
        }
    }
});

test('a standing device is worn like a body, with the face on its screen and no tilt', async() => {
    clearCostumes();
    const avatar = await dressed({outfit: 'robot-test'}, {outfit: URLS.robot});
    const g = avatar.group;
    assert.equal(g.getObjectByName('head').visible, false);
    assert.equal(g.getObjectByName('body').visible, false);
    assert.equal(g.getObjectByName('facescreen').parent, g.getObjectByName('outfit'));
    avatar.setPose(turned(0, 0.5), '3d');
    assert.equal(g.getObjectByName('outfit').rotation.x, 0, 'no tilt: it stands');
    // The tag clears the top of the robot (1.95 m, its neck at 1.6 m).
    assert.ok(g.getObjectByName('label').position.y - 1.5 >= 1.95 - 1.6 + 0.05);
    avatar.dispose();
});

/**
 * The top of an avatar's hair above the head centre (m), and its triangles: the mohawk's crest is left out
 * under a hat (the hair module names no parts, so the hair's height tells).
 *
 * @param {Object} avatar Avatar.
 * @returns {{top: number, count: number}}
 */
const hairShape = (avatar) => {
    const hair = avatar.group.getObjectByName('hair');
    return {top: Math.max(...headVertices(avatar, hair).map((v) => v.y)), count: triangles(hair)};
};

test('the old pirate hat is our tricorne: no model is loaded, it sits on the hair and the tag clears it', async() => {
    clearCostumes();
    const bare = build(design({hair: 'mohawk'})).avatar;
    const crest = hairShape(bare);
    bare.dispose();
    // A design saved with the retired model hat, even with the model's URL still given.
    const loader = standInLoader();
    const avatar = await dressed({hat: 'pirate', hair: 'mohawk'}, {hat: URLS.hat}, {loader});
    const g = avatar.group;
    const hat = g.getObjectByName('hat');
    assert.ok(hat && !hat.userData.vrroomCostume, 'our tricorne, made here');
    assert.equal(loader.loads.length, 0, 'no model loaded');
    assert.equal(hat.parent.name, 'headparts', 'on the head (grows with it)');
    assert.ok(hairShape(avatar).top < crest.top - 0.01, 'no crest under it');
    const box = new THREE.Box3().setFromPoints(headVertices(avatar, hat));
    avatar.setPose(turned(0), '3d');
    assert.ok(g.getObjectByName('label').position.y - 1.5 > box.max.y + 0.05, 'the tag is above the hat');
    // Over an afro it is drawn bigger, like the other hats.
    const afro = await dressed({hat: 'pirate', hair: 'afro'}, {hat: URLS.hat});
    assert.ok(afro.group.getObjectByName('hat').scale.x > 1);
    afro.dispose();
    avatar.dispose();
});

test('without a model, or when it fails to load, the avatar looks as it does without a costume', async() => {
    clearCostumes();
    const plain = build(design({hair: 'mohawk'})).avatar;
    const count = triangles(plain.group);
    const crest = hairShape(plain);
    // No assets: a model costume's id alone changes nothing (the plain clothes are worn).
    const bare = await dressed({hair: 'mohawk', outfit: 'missing'}, {});
    assert.equal(triangles(bare.group), count);
    assert.equal(bare.group.getObjectByName('body').visible, true);
    assert.equal(hairShape(bare).top, crest.top, 'the crest');
    // A model that does not load: told once, the look without it.
    const errors = [];
    const loader = standInLoader();
    const failed = await dressed({hair: 'mohawk', outfit: 'missing'}, {outfit: URLS.missing},
        {loader, onError: (error) => errors.push(error)});
    assert.equal(triangles(failed.group), count);
    assert.equal(failed.group.getObjectByName('body').visible, true);
    assert.equal(failed.group.getObjectByName('head').visible, true);
    assert.equal(hairShape(failed).top, crest.top, 'the crest');
    assert.equal(errors.length, 1, 'told once');
    assert.equal(loader.loads.length, 1);
    // The same model for the outfit and the hat: loaded once, told once.
    clearCostumes();
    const told = [];
    const again = standInLoader();
    const both = await dressed({hair: 'mohawk', outfit: 'missing'}, {outfit: URLS.missing, hat: URLS.missing},
        {loader: again, onError: (error) => told.push(error)});
    assert.equal(both.group.getObjectByName('body').visible, true);
    assert.equal(both.group.getObjectByName('head').visible, true);
    assert.equal(told.length, 1, 'told once');
    assert.equal(again.loads.length, 1, 'not loaded again');
    both.dispose();
    // An outfit of "none" ignores the assets.
    const none = await dressed({hair: 'mohawk'}, {outfit: URLS.suit});
    assert.equal(triangles(none.group), count);
    assert.equal(none.group.getObjectByName('costume') === undefined, true);
    // A loader that is missing altogether fails the same way.
    const entry = loadCostume({Box3: THREE.Box3}, 'https://example.org/costumes/none.glb');
    assert.equal(await entry.promise, null);
    assert.equal(entry.failed, true);
    plain.dispose();
    bare.dispose();
    failed.dispose();
    none.dispose();
});

test('an outfit whose model is missing or fails to load leaves the look without a costume', async() => {
    clearCostumes();
    const plain = build(design({hair: 'mohawk'})).avatar;
    const count = triangles(plain.group);
    plain.dispose();
    const bare = await dressed({hair: 'mohawk', outfit: 'some-model-b'}, {});
    const failed = await dressed({hair: 'mohawk', outfit: 'missing'}, {outfit: URLS.missing}, {onError: () => null});
    const counts = [triangles(bare.group), triangles(failed.group)];
    bare.dispose();
    failed.dispose();
    assert.deepEqual(counts, [count, count], 'no assets; a model that fails');
});

test('changing or taking off a costume puts the face screen back on the head', async() => {
    clearCostumes();
    const loader = standInLoader();
    const avatar = await dressed({outfit: 'laptop-test'}, {outfit: URLS.laptop}, {loader});
    const g = avatar.group;
    // Another costume (the assets change with the appearance).
    avatar.setAppearance(design({outfit: 'suit-test'}), '', {outfit: URLS.suit});
    await avatar.whenDressed();
    assert.equal(g.getObjectByName('facescreen').parent, g.getObjectByName('head'));
    assert.equal(g.getObjectByName('head').visible, true);
    assert.equal(g.getObjectByName('facescreen').material.map.repeat.y, 1, 'the face is no longer cropped');
    assert.ok(g.getObjectByName('costume'));
    // Leaving out the assets keeps them.
    avatar.setAppearance(design({outfit: 'suit-test', accent: 'teal'}), '');
    await avatar.whenDressed();
    assert.ok(g.getObjectByName('costume'));
    // Off again.
    avatar.setAppearance(design({}), '', {});
    assert.equal(g.getObjectByName('costume') === undefined, true);
    assert.equal(g.getObjectByName('body').visible, true);
    assert.equal(g.getObjectByName('outfit').children.length, 0);
    avatar.dispose();
});

test('every hand style is a low-poly mesh with the three shapes', () => {
    assert.deepEqual([...HAND_STYLES], [...CHOICES.hands]);
    HAND_STYLES.forEach((style) => {
        const triangles = handTriangles(style);
        assert.ok(triangles > 50 && triangles <= HAND_TRIANGLES_MAX, `${style}: ${triangles} triangles`);
        [0, 1].forEach((side) => {
            const geometry = handGeometry(THREE, style, side);
            assert.equal(handGeometry(THREE, style, side), geometry, 'shared');
            assert.equal(geometry.morphAttributes.position.length, Object.keys(HAND_SHAPES).length, style);
            assert.equal(geometry.morphAttributes.normal.length, Object.keys(HAND_SHAPES).length, style);
            assert.equal(geometry.groups.length, handHasCuff(style) ? 2 : 1, `${style}: draw calls`);
            const count = geometry.getAttribute('position').count;
            geometry.morphAttributes.position.forEach((target) => assert.equal(target.count, count));
        });
        // The left hand is the right one mirrored.
        const left = handGeometry(THREE, style, 0).getAttribute('position');
        const right = handGeometry(THREE, style, 1).getAttribute('position');
        assert.ok(Math.abs(left.getX(5) + right.getX(5)) < 1e-6 && Math.abs(left.getY(5) - right.getY(5)) < 1e-6);
        // The point reaches further along -Z than the fist (one finger out), and the hand starts at the wrist.
        const reach = (shape) => Math.min(...HANDS.handShapeData(style, shape).positions.filter((v, i) => i % 3 === 2));
        // (A paw points with a raised toe: shorter.)
        assert.ok(reach('point') < reach('grip') - (style === 'paw' ? 0.018 : 0.025), `${style}: the point shows a finger out`);
        const back = Math.max(...HANDS.handShapeData(style, 'open').positions.filter((v, i) => i % 3 === 2));
        assert.ok(back >= 0.05 && back < 0.11, `${style}: the hand meets the forearm at its wrist (+Z ${back})`);
        const wrist = HANDS.handWrist(style);
        assert.ok(wrist.centre[2] > 0.04 && wrist.centre[2] < 0.1 && wrist.rx > 0.02 && wrist.rx < 0.045, style);
    });
    // Retired and unknown styles are drawn as their replacement or the default.
    assert.equal(handGeometry(THREE, 'sphere', 0), handGeometry(THREE, 'natural', 0), 'the round hands are natural hands');
    assert.equal(handGeometry(THREE, 'mitten', 1), handGeometry(THREE, 'natural', 1), 'the mittens are natural hands');
    assert.equal(handGeometry(THREE, 'nonsense', 1), handGeometry(THREE, HANDS.HAND_DEFAULT, 1), 'unknown styles: the default');
    // 30 people in a room: two hands each, within a small budget (most of them far: the plainer mesh, HAND_LOD).
    assert.ok(HAND_STYLES.every((style) => handTriangles(style, true) * 60 <= 30000));
    HAND_STYLES.forEach((style) => {
        const near = handGeometry(THREE, style, 1);
        const far = handGeometry(THREE, style, 1, true);
        assert.equal(far.morphAttributes.position.length, near.morphAttributes.position.length, style);
        assert.ok(handTriangles(style, true) <= handTriangles(style), style);
    });
});

test('saved designs with a retired hand style wear its replacement; the others keep their hands', () => {
    const old = (hands) => cleanAppearance({schema: SCHEMA, body: 'slim', hands: hands, handcolor: 'red'});
    assert.equal(old('sphere').hands, 'natural');
    assert.equal(old('mitten').hands, 'natural');
    assert.equal(old('sphere').handcolor, 'red', 'in the colour chosen');
    ['natural', 'cartoon', 'glove', 'robot', 'paw'].forEach((style) => assert.equal(old(style).hands, style));
    assert.equal(old(undefined).hands, 'natural', 'a design from before hand styles: the default');
    assert.equal(old('claw').hands, 'natural', 'an unknown style: the default');
    assert.deepEqual(Object.keys(HANDS.HAND_FALLBACK).filter((style) => HAND_STYLES.includes(style)), [],
        'a retired style is not offered');
});

test('gestures set the shape weights and the ray', () => {
    assert.deepEqual(gestureWeights(0, 1), [0, 0, 0]);
    assert.deepEqual(gestureWeights(1, 0), [1, 0, 0]);
    assert.deepEqual(gestureWeights(2, 0.3), [0, 1, 0]);
    assert.deepEqual(gestureWeights(3, 1), [0, 0, 1]);
    assert.deepEqual(gestureWeights(9, 1), [0, 0, 0]);
    assert.equal(showsRay(1, 0), true);
    assert.equal(showsRay(0, 0.6), true);
    assert.equal(showsRay(2, 0.4), false);
});

test('resting hands hang beside the body and turn with it', () => {
    const body = {drop: 0.6, radius: 0.18, length: 0.5};
    const left = restingHand([0, 1.6, 0], 0, body, 0, NaN);
    const right = restingHand([0, 1.6, 0], 0, body, 1, NaN);
    // Beside the body, mirrored.
    assert.ok(left.position[0] < -0.18 && right.position[0] > 0.18);
    assert.ok(Math.abs(left.position[0] + right.position[0]) < 1e-9 && Math.abs(left.position[1] - right.position[1]) < 1e-9);
    // The hand hangs from the shoulder (avatarbody shoulderPoint), an arm's length down (armDrop) and a hand
    // below the wrist, close to the body: a few cm out from the shoulder joint. (The first version hung it
    // 0.1 m below the body's centre.)
    const shoulder = shoulderPoint(body);
    const y = 1.6 - body.drop + shoulder[1] - armDrop();
    assert.ok(left.position[1] < y && left.position[1] > y - 0.1, `${left.position[1]} below the wrist at ${y}`);
    const out = Math.abs(left.position[0]) - Math.abs(shoulder[0]);
    assert.ok(out > 0 && out < 0.12, `${out} m out from the shoulder`);
    // Turned a quarter: the same offset from the body's centre, turned (facing -X, the right hand is at -Z).
    const turned = restingHand([0, 1.6, 0], Math.PI / 2, body, 1, NaN);
    assert.ok(Math.abs(turned.position[0] - right.position[2]) < 1e-9 && Math.abs(turned.position[2] + right.position[0]) < 1e-9);
    assert.ok(turned.position[2] < -0.18, 'facing -X, the right hand is at -Z');
    // A flier's hands stay at their sides, high in the air.
    assert.ok(restingHand([3, 9.6, 2], 0, body, 0, 500).position[1] > 8.5);
});

test('hands: natural by default, styled meshes that follow the gesture, resting hands in 3D', () => {
    let avatar = createAvatar(THREE, null, {seed: 'abc'});
    const hand = () => avatar.group.getObjectByName('righthand');
    assert.equal(hand().geometry, handGeometry(THREE, 'natural', 1), 'natural hands for today\'s look too');
    avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    assert.equal(hand().parent.visible, true, 'resting beside the body in 3D');
    avatar.dispose();
    avatar = createAvatar(THREE, {...DEFAULT_APPEARANCE, hands: 'glove', handcolor: 'red'}, {seed: 'abc'});
    assert.equal(hand().geometry, handGeometry(THREE, 'glove', 1));
    assert.equal(hand().material[0].color.getHex(), new THREE.Color(COLOURS.red).getHex());
    const grip = [0.2, 1.2, -0.3, 0, 0, 0, 1];
    avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: grip, g: [0, 0, 1, 0.95]}, 'vr');
    assert.equal(hand().parent.visible, true);
    assert.equal(avatar.group.getObjectByName('lefthand').parent.visible, false, 'no left hand in VR without its pose');
    assert.ok(hand().morphTargetInfluences[HAND_SHAPES.point] > 0.99, 'pointing at once on the first pose');
    avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: grip, g: [0, 0, 1, 0.95], rv: 0}, 'vr');
    assert.equal(hand().parent.visible, false, 'a faded hand is hidden');
    avatar.dispose();
});

nextPart();

test('a costumed avatar walking and then seated for thousands of frames keeps its parts and memory flat', async() => {
    // The hanging cloth is reshaped every frame, the legs are placed every frame: nothing may be made per frame.
    const v8 = await import('node:v8');
    const vm = await import('node:vm');
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc');
    const avatar = createAvatar(THREE, design({outfit: 'labcoat', hair: 'long', body: 'broad'}), {name: 'Soak', seed: 's'});
    const ids = () => {
        let count = 0;
        let newest = 0;
        avatar.group.traverse((child) => {
            count++;
            if (child.geometry) {
                newest = Math.max(newest, child.geometry.id);
            }
            if (child.material) {
                newest = Math.max(newest, child.material.id || 0);
            }
        });
        return {count, newest};
    };
    const q = [0, 0, 0, 1];
    let x = 0;
    let at = 1000;
    // The neck's length (foot to top, avatarbody neckBender()): it never stretches past its rest, in any pose or blend.
    let longestneck = 0;
    let restneck = 0;
    const neck = () => avatar.group.getObjectByName('neck').userData.length;
    const step = (frames, seated) => {
        for (let i = 0; i < frames; i++) {
            at += 16.7;
            if (!seated) {
                x += 1.3 * 0.0167;
            }
            globalThis.performance.now = () => at;
            avatar.setPose({h: [x, seated ? 1.2 : 1.6, 0, ...q], l: null, r: null}, '3d');
            longestneck = Math.max(longestneck, neck());
        }
    };
    const realnow = globalThis.performance.now;
    try {
        step(1, false);
        restneck = neck();
        step(300, false);
        gc();
        const before = ids();
        const heap = process.memoryUsage().heapUsed;
        step(3000, false);
        avatar.sit({position: [x, 0.46, 0], yaw: 0});
        step(1500, true);
        avatar.stand();
        step(600, false);
        gc();
        const after = ids();
        const grown = process.memoryUsage().heapUsed - heap;
        assert.equal(after.count, before.count, 'the same parts');
        assert.equal(after.newest, before.newest, 'no geometry or material made per frame');
        assert.ok(grown < 4e6, `heap grew ${Math.round(grown / 1e3)} kB over 5100 frames`);
        // The neck's give (NECK_SLACK, 2.5 cm) and no more, walking, sitting down and standing up again.
        assert.ok(longestneck <= restneck + 0.026, `the neck stretched to ${longestneck.toFixed(3)} m from ${restneck.toFixed(3)}`);
    } finally {
        globalThis.performance.now = realnow;
        avatar.dispose();
    }
});

test('retired costumes and the old pirate hat fall back to their replacements', () => {
    // A design saved before 2026-11-27 with the third-party pirates, the CC-BY pirate hat and a blocky character.
    const old = (changes) => cleanAppearance({schema: SCHEMA, body: 'slim', color: 'green', accent: 'orange', ...changes});
    assert.equal(old({outfit: 'pirate-captain'}).outfit, 'captain');
    assert.equal(old({outfit: 'pirate-woman'}).outfit, 'deckhand');
    assert.equal(old({outfit: 'blocky-c'}).outfit, 'none', 'the plain clothes');
    assert.equal(old({outfit: 'blocky-c'}).color, 'green', 'in the person\'s own colours');
    assert.equal(old({hat: 'pirate'}).hat, 'piratehat');
    // Other costume ids are kept as they were.
    assert.equal(old({outfit: 'device-laptop'}).outfit, 'device-laptop');
    assert.equal(old({outfit: 'chef'}).outfit, 'chef');
    // The replacements are real: they build without a model.
    const avatar = createAvatar(THREE, old({outfit: 'pirate-captain', hat: 'pirate'}), {name: 'Old', seed: 'o'});
    assert.equal(avatar.group.getObjectByName('hat') !== undefined, true, 'the tricorne is built');
    avatar.dispose();
});

test('the one-piece models whose arms could not move become costumes made in code, for people and characters', () => {
    const old = (changes) => cleanAppearance({schema: SCHEMA, body: 'broad', color: 'teal', ...changes});
    const minis = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((c) => ['mini-male-' + c, 'mini-female-' + c]);
    const gone = [...minis, 'business-dude', 'suit-tie', 'sunflower', 'cactus', 'alien-green', 'alien-pink', 'lalobot',
        'robot-screen'];
    assert.equal(Object.keys(RETIRED_OUTFITS).length, 22);
    gone.forEach((id) => {
        const target = RETIRED_OUTFITS[id];
        assert.ok(target === 'none' || WARDROBE.COSTUMES.includes(target), `${id} → ${target}`);
        assert.equal(old({outfit: id}).outfit, target, id);
        assert.equal(old({outfit: id}).color, 'teal', 'the person\'s colours are kept');
    });
    assert.equal(old({outfit: 'business-dude'}).outfit, 'suit');
    assert.equal(old({outfit: 'alien-green'}).outfit, 'astronaut');
    assert.equal(old({outfit: 'mini-female-c'}).outfit, 'skirt');
    // The screens stay.
    ['device-laptop', 'device-monitor', 'device-tv', 'device-computer'].forEach((id) => assert.equal(old({outfit: id}).outfit, id));
    // A teacher's character placed with a removed model wears its replacement, with arms that wave.
    const npc = createAvatar(THREE, null, {name: 'Maya', seed: 'maya-1', mode: 'npc'});
    assert.equal(cleanAppearance(npcLook('suit-tie', 0.4)).outfit, 'suit');
    npc.setLook({costume: 'suit-tie'});
    assert.ok(npc.gesture('wave') > 0, 'the replacement waves');
    npc.dispose();
});

test('a scripted character: a look from a costume, gestures that blend and end, talking, looking at a point', () => {
    const a = createAvatar(THREE, null, {name: 'Guide', seed: 'guide-1', mode: 'npc'});
    a.setLook({costume: 'guide'});
    const b = createAvatar(THREE, null, {name: 'Guide', seed: 'guide-2', mode: 'npc'});
    b.setLook({costume: 'guide'});
    // The same costume on two characters: the bodies and faces are picked from the seeds (not one person).
    const shown = (avatar) => avatar.group.getObjectByName('skull').material.color.getHex();
    assert.equal(a.group.getObjectByName('costumecloth') !== undefined || a.group.getObjectByName('torso') !== undefined, true);
    assert.ok(typeof shown(a) === 'number' && typeof shown(b) === 'number');
    // Unknown gestures are refused; known ones return their length and end by themselves.
    assert.equal(a.gesture('dance'), 0);
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        a.setPose(pose, '3d');
        const rest = a.group.getObjectByName('righthand').parent.position.y;
        const length = a.gesture('wave');
        assert.ok(length > 1000);
        at += length / 2;
        a.setPose(pose, '3d');
        assert.ok(a.group.getObjectByName('righthand').parent.position.y > rest + 0.3, 'the hand is raised to wave');
        at += length;
        a.setPose(pose, '3d');
        assert.ok(Math.abs(a.group.getObjectByName('righthand').parent.position.y - rest) < 0.05, 'back at rest');
        // Looking at a point to the right turns the head to it.
        a.lookAt([3, 1.6, 0]);
        a.setPose(pose, '3d');
        const look = new THREE.Vector3(0, 0, -1).applyQuaternion(a.group.getObjectByName('head').quaternion);
        assert.ok(look.x > 0.5, 'the head turns towards the point');
        a.lookAt(null);
        // Talking moves the mouth (the face canvas is drawn open).
        a.setTalking(true);
        a.update(at);
        a.setTalking(false);
        // No webcam for a character.
        a.setVideo({readyState: 4});
    } finally {
        globalThis.performance.now = real;
        a.dispose();
        b.dispose();
    }
});

test('no dance jumps mid-move: its frames, and the joints the arms and legs are solved to, change speed smoothly', () => {
    // K9 (release round, 2026-12-05): ten dances jumped at a moment within their moves (dab, Macarena, letters,
    // Charleston, disco, can-can, chicken, zombie, shuffle, jump; idle-2026-11-29). A jump is a change of speed in one
    // frame: at 60 fps, over 500 m/s² at a wrist, an elbow, a knee, an ankle or a foot (over 500 rad/s² for the head's
    // turn). Smooth moves peak at 22 to 444, the robot's deliberate snaps at 284.
    const LIMIT = 500;
    const dt = 1000 / 60;
    const body = {shoulder: [0.15, 0.28, 0], hipx: 0.085, head: [0, 0.52, 0], radius: 0.18,
        hat: {min: [-0.12, 0.6, -0.12], max: [0.12, 0.72, 0.12]}};
    const second = (a, b, c) => Math.hypot(...c.map((v, j) => (v - 2 * b[j] + a[j]) / (dt / 1000) ** 2));
    const jumps = [];
    // The frames as the dance writes them (wrists, feet, the body, the head), where it is fully blended in (its own
    // blend is the avatar's business).
    Object.keys(MOTION.MOVES).forEach((name) => {
        const frames = [];
        for (let t = 0; t <= MOTION.MOVES[name].duration; t += dt) {
            frames.push(MOTION.moveFrame(name, t, body));
        }
        const parts = (f) => {
            const out = {root: [f.root.x, f.root.y, f.root.z], head: [f.head.yaw, f.head.pitch, f.head.roll]};
            f.hands.forEach((h, s) => {
                if (h) {
                    // (The elbow's side is checked where it shows: at the solved elbows below.)
                    out['wrist' + s] = h.wrist;
                }
            });
            (f.feet || []).forEach((x, s) => {
                if (x) {
                    out['foot' + s] = [x.x, x.lift, x.z];
                }
            });
            return out;
        };
        let worst = [0, ''];
        for (let i = 2; i < frames.length; i++) {
            if (frames[i].weight < 1 || frames[i - 2].weight < 1) {
                continue;
            }
            const [a, b, c] = [parts(frames[i - 2]), parts(frames[i - 1]), parts(frames[i])];
            Object.keys(c).filter((k) => a[k] && b[k]).forEach((k) => {
                const acc = second(a[k], b[k], c[k]);
                if (acc > worst[0]) {
                    worst = [acc, k + ' at ' + Math.round(i * dt) + ' ms'];
                }
            });
        }
        if (worst[0] > LIMIT) {
            jumps.push(`${name} frame: ${worst[0].toFixed(0)} (${worst[1]})`);
        }
    });
    // The joints as the avatar solves them (an elbow can flip where the frame is smooth), standing with a hat on.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const joints = ['leftelbow', 'rightelbow', 'leftknee', 'rightknee', 'leftankle', 'rightankle'];
        Object.keys(MOTION.MOVES).forEach((name) => {
            at = 1000;
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hat: 'cap'}, {seed: 'mv'});
            a.setGround(0);
            const pose = {h: [0, 1.6, 0, 0, 1, 0, 0], l: null, r: null};
            for (let i = 0; i < 120; i++) {
                at += dt;
                a.setPose(pose, '3d');
            }
            assert.ok(a.move(name), name + ' plays');
            const end = at + MOTION.MOVES[name].duration + 600;
            const where = [];
            while (at < end) {
                at += dt;
                a.setPose(pose, '3d');
                a.group.updateMatrixWorld(true);
                const o = {};
                joints.forEach((j) => {
                    o[j] = a.group.getObjectByName(j).getWorldPosition(new THREE.Vector3()).toArray();
                });
                ['left', 'right'].forEach((s) => {
                    o[s + 'hand'] = a.group.getObjectByName(s + 'hand').parent.getWorldPosition(new THREE.Vector3()).toArray();
                });
                where.push(o);
            }
            a.dispose();
            let worst = [0, ''];
            for (let i = 2; i < where.length; i++) {
                Object.keys(where[i]).forEach((k) => {
                    const acc = second(where[i - 2][k], where[i - 1][k], where[i][k]);
                    if (acc > worst[0]) {
                        worst = [acc, k + ' at ' + Math.round(i * dt) + ' ms'];
                    }
                });
            }
            if (worst[0] > LIMIT) {
                jumps.push(`${name} joints: ${worst[0].toFixed(0)} m/s² (${worst[1]})`);
            }
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.deepEqual(jumps, [], 'jumps:\n' + jumps.join('\n'));
});

test('moves: the list, never seated, the hat tip only with a hat, a move that plays and ends, the next never the same', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hat: 'none'}, {name: 'Dancer', seed: 'd1'});
    const b = createAvatar(THREE, {...DEFAULT_APPEARANCE, hat: 'tophat'}, {name: 'Hat', seed: 'd2'});
    try {
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        a.setPose(pose, '3d');
        b.setPose(pose, '3d');
        assert.equal(a.moves().indexOf('hattip') < 0, true, 'no hat, no hat tip');
        assert.equal(b.moves().indexOf('hattip') >= 0, true, 'a hat tip with a hat');
        assert.equal(a.moves().indexOf('spin') >= 0 && a.moves().length >= 6, true);
        assert.equal(a.move('backflip'), 0);
        // A spin turns the whole avatar about half way through and faces the front again at the end.
        const length = a.move('spin');
        assert.equal(length, MOTION.MOVES.spin.duration);
        assert.equal(a.isMoving(), true);
        const facing = () => new THREE.Vector3(0, 0, -1).applyQuaternion(a.group.getObjectByName('head').quaternion);
        at += length * 0.38;
        a.setPose(pose, '3d');
        assert.equal(facing().z > -0.9, true, 'turned part way round');
        at += length;
        a.setPose(pose, '3d');
        assert.equal(a.isMoving(), false);
        assert.equal(facing().z < -0.99, true, 'facing the front again');
        // The jump lifts the whole avatar off the floor and puts it back where it was.
        const headY = () => a.group.getObjectByName('head').position.y;
        a.move('jump');
        at += 760;
        a.setPose(pose, '3d');
        assert.equal(headY() > 1.7, true, 'in the air');
        at += 3000;
        a.setPose(pose, '3d');
        assert.equal(Math.abs(headY() - 1.6) < 0.01, true, 'landed');
        // Seated: only the wave (the arm alone); the others are refused.
        a.sit({position: [0, 0.46, 0], yaw: 0});
        a.setPose({h: [0, 1.28, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        assert.deepEqual(a.moves(), ['wave']);
        assert.equal(a.move('spin'), 0);
        assert.ok(a.move('wave') > 0);
    } finally {
        globalThis.performance.now = real;
        a.dispose();
        b.dispose();
    }
    // The next move is never the one just played (when there is another).
    for (let i = 0; i < 20; i++) {
        assert.notEqual(MOTION.nextMove(['wave', 'spin', 'jump'], 'spin', i / 20), 'spin');
    }
    assert.equal(MOTION.nextMove(['wave'], 'wave', 0.5), 'wave');
    assert.equal(MOTION.nextMove([], null, 0.5), null);
});

test('the wave: the forearm up and rocking side to side about the elbow, not pumping forwards', () => {
    const shoulder = [0.155, 0.28, 0];
    const xs = [];
    const zs = [];
    for (let ms = 600; ms <= 1800; ms += 50) {
        const hand = MOTION.moveFrame('wave', ms, {shoulder: shoulder}).hands[1];
        // The wrist above the shoulder, out to the right.
        assert.equal(hand.wrist[1] > shoulder[1] + 0.15 && hand.wrist[0] > shoulder[0], true);
        xs.push(hand.wrist[0]);
        zs.push(hand.wrist[2]);
    }
    const range = (v) => Math.max(...v) - Math.min(...v);
    assert.equal(range(xs) > 0.12, true, 'side to side');
    assert.equal(range(zs) < 0.03, true, 'not forwards and back');
    // The room gesture uses the same arm.
    const g = MOTION.gestureFrame('wave', 1000, {shoulder: shoulder}).hands[1];
    assert.equal(Array.isArray(g.pole) && g.wrist[1] > shoulder[1], true);
    // Every move blends in and out and ends.
    Object.keys(MOTION.MOVES).forEach((name) => {
        const d = MOTION.MOVES[name].duration;
        assert.equal(MOTION.moveFrame(name, 0, {}).weight, 0);
        assert.equal(MOTION.moveFrame(name, d / 2, {}).weight, 1);
        assert.equal(MOTION.moveFrame(name, d, {}).weight, 0);
    });
});

test('dances: the recognisable ones are there, every hand within the arm\'s reach, the moonwalk back on the spot', () => {
    ['dab', 'horseride', 'macarena', 'letters', 'chicken', 'zombie', 'moonwalk', 'twist', 'runningman', 'charleston',
        'cancan', 'sprinkler', 'robot', 'disco'].forEach((name) => {
        assert.equal(Object.prototype.hasOwnProperty.call(MOTION.MOVES, name), true, name);
    });
    // The floss was taken out (owner, 2026-11-28): asking for it does nothing, quietly.
    assert.equal(Object.prototype.hasOwnProperty.call(MOTION.MOVES, 'floss'), false);
    const nofloss = MOTION.moveFrame('floss', 500, {});
    assert.equal(nofloss.weight, 0);
    assert.deepEqual(nofloss.hands, [null, null]);
    // The greetings first in the menu order.
    assert.equal(Object.keys(MOTION.MOVES)[0], 'wave');
    // No hand target farther from its shoulder than the arm's length (upper arm 0.27 + forearm 0.245),
    // on the slim, plain and broad bodies' shoulders; every number finite; the feet's pitch too.
    const reach = 0.27 + 0.245 + 1e-6;
    [[0.125, 0.284, 0], [0.155, 0.28, 0], [0.194, 0.284, 0]].forEach((shoulder) => {
        Object.keys(MOTION.MOVES).forEach((name) => {
            const d = MOTION.MOVES[name].duration;
            let far = 0;
            let finite = true;
            for (let ms = 0; ms <= d; ms += 20) {
                const f = MOTION.moveFrame(name, ms, {shoulder: shoulder, hipx: 0.085, head: [0, 0.52, 0]});
                f.hands.forEach((hand, side) => {
                    if (hand) {
                        const m = side === 1 ? 1 : -1;
                        far = Math.max(far, Math.hypot(hand.wrist[0] - m * shoulder[0], hand.wrist[1] - shoulder[1],
                            hand.wrist[2] - shoulder[2]));
                    }
                });
                [f.root.x, f.root.y, f.root.z, f.root.yaw, f.tilt, f.lean].concat(...(f.feet || []).map((foot) =>
                    [foot.x, foot.z, foot.lift, foot.pitch || 0])).forEach((v) => {
                    finite = finite && Number.isFinite(v);
                });
            }
            assert.equal(far <= reach, true, name + ' reach ' + far);
            assert.equal(finite, true, name + ' finite');
        });
    });
    // Every dance but the greetings moves the legs (planted feet that step, lift or tip).
    Object.keys(MOTION.MOVES).filter((n) => n !== 'wave' && n !== 'hattip').forEach((name) => {
        const d = MOTION.MOVES[name].duration;
        let range = 0;
        const first = MOTION.moveFrame(name, d / 2, {}).feet;
        for (let ms = 300; ms <= d - 300; ms += 20) {
            const feet = MOTION.moveFrame(name, ms, {}).feet;
            assert.equal(Array.isArray(feet), true, name + ' plants its feet');
            feet.forEach((foot, i) => {
                range = Math.max(range, Math.abs(foot.x - first[i].x), Math.abs(foot.z - first[i].z), foot.lift,
                    Math.abs(foot.pitch || 0) * 0.1);
            });
        }
        assert.equal(range > 0.03, true, name + ' legs ' + range);
    });
    // The moonwalk glides backwards, then comes back to where it started, facing the front.
    const mw = MOTION.MOVES.moonwalk.duration;
    const mid = MOTION.moveFrame('moonwalk', 2400, {});
    assert.equal(Math.hypot(mid.root.x, mid.root.z) > 0.2, true, 'glided away');
    const back = MOTION.moveFrame('moonwalk', mw - 300, {});
    assert.equal(Math.hypot(back.root.x, back.root.z) < 0.01, true, 'back on the spot');
    assert.equal(Math.abs(back.root.yaw) < 0.01, true, 'facing the front');
    // A heel up lifts the ankle (the toe stays on the floor).
    const glide = MOTION.moveFrame('moonwalk', 1000, {});
    assert.equal(glide.feet.some((foot) => foot.pitch < -0.2 && foot.lift > 0.03), true, 'a heel up');
});

test('the cat\'s moves: stretch, tail flick and pounce play; others are refused', () => {
    const cat = createCreature(THREE, {coat: 'tabby'});
    try {
        cat.setPose({position: [0, 0, 0], yaw: 0});
        cat.update(0, true);
        Object.keys(MOTION.CAT_MOVES).forEach((name) => {
            assert.equal(cat.move(name), true, name);
            cat.update(500, true);
        });
        assert.equal(cat.move('backflip'), false);
        // Chasing its tail: round on the spot and facing the way it did at the end.
        for (let t = 600; t < 4000; t += 33) {
            cat.update(t, true);
        }
        const yaw0 = cat.group.rotation.y;
        cat.move('chase');
        for (let t = 4000; t <= 4700; t += 33) {
            cat.update(t, true);
        }
        assert.equal(Math.abs(cat.group.rotation.y - yaw0) > 0.5, true, 'turning');
        for (let t = 4733; t <= 7500; t += 33) {
            cat.update(t, true);
        }
        assert.equal(Math.abs(cat.group.rotation.y - yaw0) < 1e-6, true, 'facing as before');
        // The pounce leaps forwards (the cat looks along -Z at yaw 0) and lands sitting.
        cat.move('pounce');
        for (let t = 7533; t < 11000; t += 33) {
            cat.update(t, true);
        }
        assert.equal(cat.status().state, 'sit');
    } finally {
        cat.dispose();
    }
});

test('the hand rides the end of the forearm in a raised arm, for every costume and hand style', () => {
    // The owner's bug (2026-11-28): the hand placed straight below its wrist, whatever its turn, so a raised
    // hand sat part way down the forearm. Measured: the forearm's end (the cuff piece's end nearer the hand)
    // to the hand's wrist (its holder plus the wrist reach along the hand's own +Z).
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const gap = (a, name) => {
        const cuff = a.group.getObjectByName(name + 'cuff');
        const holder = a.group.getObjectByName(name + 'hand').parent;
        const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(cuff.quaternion);
        const ends = [1, -1].map((k) => cuff.position.clone().addScaledVector(dir, k * cuff.scale.y / 2));
        const wrist = ends[0].distanceTo(holder.position) < ends[1].distanceTo(holder.position) ? ends[0] : ends[1];
        return wrist.distanceTo(holder.position.clone().addScaledVector(new THREE.Vector3(0, 0, 1)
            .applyQuaternion(holder.quaternion), 0.05));
    };
    const wrong = [];
    try {
        ['none', ...WARDROBE.COSTUMES].forEach((outfit) => {
            // (The first version's round hand, where it still exists, is met at the top of its ball: no wrist.)
            CHOICES.hands.filter((hands) => hands !== 'sphere').forEach((hands) => {
                [['wave', 1100], ['hattip', 650]].forEach(([move, ms]) => {
                    at = 1000;
                    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit, hands: hands, hat: 'fez'}, {seed: 'w'});
                    const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
                    a.setPose(pose, '3d');
                    a.move(move);
                    for (let t = 0; t <= ms; t += 33) {
                        at = 1000 + t;
                        a.setPose(pose, '3d');
                    }
                    const g = gap(a, 'right');
                    if (!(g < 0.01)) {
                        wrong.push(outfit + '/' + hands + '/' + move + ' ' + g.toFixed(3));
                    }
                    a.dispose();
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(wrong.length, 0, wrong.slice(0, 10).join(', '));
});

test('moves: started part way, stopped early with a short fade; seated only the wave, with the arm', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hands: 'natural'}, {seed: 'm'});
    const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
    const run = (ms) => {
        for (let t = 0; t < ms; t += 33) {
            at += 33;
            a.setPose(pose, '3d');
        }
    };
    try {
        a.setPose(pose, '3d');
        run(300);
        // Over already, or unknown: refused.
        assert.equal(a.move('jump', 5000), 0);
        assert.equal(a.move('floss'), 0);
        // A star jump started 0.75 s ago: in the air at once.
        assert.equal(a.move('jump', 700), MOTION.MOVES.jump.duration);
        run(66);
        assert.ok(a.isMoving());
        const air = a.group.getObjectByName('righthand').parent.position.y;
        assert.ok(air > 1.6, 'arms up in the jump: ' + air.toFixed(2));
        // Stopped: gone within STOP_MS.
        a.stopMove();
        run(MOTION.STOP_MS + 70);
        assert.equal(a.isMoving(), false);
        // Seated: the wave plays with the arm alone; the rest are refused.
        a.sit({position: [0, 0.46, 0], yaw: 0});
        const seated = {h: [0, 1.28, 0, 0, 0, 0, 1], l: null, r: null};
        for (let t = 0; t < 600; t += 33) {
            at += 33;
            a.setPose(seated, '3d');
        }
        assert.equal(a.move('spin'), 0);
        assert.ok(a.move('wave') > 0);
        for (let t = 0; t < 900; t += 33) {
            at += 33;
            a.setPose(seated, '3d');
        }
        assert.ok(a.group.getObjectByName('righthand').parent.position.y > 1.25, 'waving seated');
        a.stopMove();
    } finally {
        globalThis.performance.now = real;
        a.dispose();
    }
});

test('a raised hand: held up until lowered, eased, over a gesture, no moves meanwhile; only the state in VR', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hands: 'natural'}, {seed: 'r'});
    const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
    const holder = () => a.group.getObjectByName('righthand').parent.position.clone();
    const run = (ms) => {
        for (let t = 0; t < ms; t += 33) {
            at += 33;
            a.setPose(pose, '3d');
        }
    };
    try {
        a.setPose(pose, '3d');
        run(300);
        const rest = holder();
        assert.equal(a.isHandRaised(), false);
        assert.equal(a.raisedHand(), '');
        assert.equal(a.raiseHand(true), true);
        assert.equal(a.raiseHand(true), true, 'idempotent');
        assert.equal(a.isHandRaised(), true);
        assert.equal(a.raisedHand(), 'right');
        run(100);
        const part = holder();
        assert.ok(part.y > rest.y + 0.05 && part.y < 2.0, 'part way up after 100 ms: ' + part.y.toFixed(2));
        run(400);
        const up = holder();
        assert.ok(up.y > 1.8, 'up above the head: ' + up.y.toFixed(2));
        // Held: still up 20 s later, and the living sway stays small.
        let lowest = Infinity;
        let widest = 0;
        for (let i = 0; i < 600; i++) {
            at += 33;
            a.setPose(pose, '3d');
            const h = holder();
            lowest = Math.min(lowest, h.y);
            widest = Math.max(widest, Math.abs(h.x - up.x), Math.abs(h.z - up.z));
        }
        assert.ok(lowest > 1.78, 'held up: lowest ' + lowest.toFixed(2));
        assert.ok(widest < 0.06, 'not a wave: it moves ' + widest.toFixed(3) + ' m at most');
        // No moves and no arm gestures while it is up; a nod plays.
        assert.equal(a.moves().length, 0);
        assert.equal(a.move('spin'), 0);
        assert.equal(a.gesture('wave'), 0);
        assert.ok(a.gesture('nod') > 0);
        run(600);
        assert.ok(holder().y > 1.78, 'still up during a nod');
        // Lowered: back at rest after the blend.
        assert.equal(a.raiseHand(false), false);
        assert.equal(a.raisedHand(), '');
        run(600);
        assert.ok(holder().distanceTo(rest) < 0.05, 'back at rest');
        assert.ok(a.moves().length > 0, 'moves again');
        // A move in progress stops when the hand goes up; an arm gesture too.
        a.move('dab');
        run(500);
        a.raiseHand(true);
        assert.equal(a.isMoving(), false);
        a.raiseHand(false);
        run(600);
        assert.ok(a.gesture('point') > 0, 'arm gestures again once lowered');
        run(300);
        a.raiseHand(true);
        assert.equal(a.gesture('wave'), 0);
        run(600);
        assert.ok(holder().y > 1.8);
        // The left hand instead: the right comes down, the left goes up.
        a.raiseHand(true, {side: 'left'});
        assert.equal(a.raisedHand(), 'left');
        run(600);
        assert.ok(a.group.getObjectByName('lefthand').parent.position.y > 1.8, 'left up');
        assert.ok(holder().y < 1.2, 'right down');
        a.raiseHand(false);
        // In VR the tracked hand places the arm: the state is kept, the hand stays where it is held.
        const grip = [0.2, 1.2, -0.3, 0, 0, 0, 1];
        a.raiseHand(true);
        run(600);
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: grip, g: [0, 0, 0, 0]}, 'vr');
        assert.equal(a.isHandRaised(), true);
        assert.ok(holder().distanceTo(new THREE.Vector3(0.2, 1.2, -0.3)) < 0.001, 'the tracked hand wins');
    } finally {
        globalThis.performance.now = real;
        a.dispose();
    }
});

nextPart();

test('a raised hand rides the forearm and clears the neighbours, seated and standing, every costume and hand', () => {
    // As the hand-in-forearm check (the owner's captain with gloves), for the held raised hand: every costume and
    // hand style, both hands, standing and seated. Seated in a lecture row (seats 0.55 m apart, a row 0.9 m in front),
    // the arm must stay over its own seat: the hand and elbow within 0.3 m sideways and 0.3 m forwards of the body.
    // The hand style only changes the hand's mesh, not where it is (dressHands()), so each costume wears one, in turn.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const gap = (a, name) => {
        const cuff = a.group.getObjectByName(name + 'cuff');
        const holder = a.group.getObjectByName(name + 'hand').parent;
        const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(cuff.quaternion);
        const ends = [1, -1].map((k) => cuff.position.clone().addScaledVector(dir, k * cuff.scale.y / 2));
        const wrist = ends[0].distanceTo(holder.position) < ends[1].distanceTo(holder.position) ? ends[0] : ends[1];
        return wrist.distanceTo(holder.position.clone().addScaledVector(new THREE.Vector3(0, 0, 1)
            .applyQuaternion(holder.quaternion), 0.05));
    };
    const wrong = [];
    let cases = 0;
    try {
        const handstyles = CHOICES.hands.filter((hands) => hands !== 'sphere');
        ['none', ...WARDROBE.COSTUMES].forEach((outfit, o) => {
            [handstyles[o % handstyles.length]].forEach((hands) => {
                [false, true].forEach((sat) => {
                    ['right', 'left'].forEach((side) => {
                        at = 1000;
                        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit, hands: hands, hat: 'fez',
                            body: ['capsule', 'slim', 'broad'][cases % 3]}, {seed: 'w'});
                        const pose = {h: [0, sat ? 1.28 : 1.6, 0, 0, 0, 0, 1], l: null, r: null};
                        if (sat) {
                            a.sit({position: [0, 0.46, 0], yaw: 0});
                        }
                        a.setPose(pose, '3d');
                        a.raiseHand(true, {side: side});
                        for (let t = 0; t <= 1500; t += 33) {
                            at = 1000 + t;
                            a.setPose(pose, '3d');
                        }
                        const tag = outfit + '/' + hands + '/' + (sat ? 'seated' : 'standing') + '/' + side;
                        const g = gap(a, side);
                        const hand = a.group.getObjectByName(side + 'hand').parent.position;
                        const elbow = a.group.getObjectByName(side + 'elbow').position;
                        const top = sat ? 1.28 : 1.6;
                        if (!(g < 0.01)) {
                            wrong.push(tag + ' gap ' + g.toFixed(3));
                        }
                        if (!(hand.y > top + 0.25)) {
                            wrong.push(tag + ' low ' + hand.y.toFixed(2));
                        }
                        if (sat && [hand, elbow].some((p) => Math.abs(p.x) > 0.3 || p.z < -0.3 || p.z > 0.3)) {
                            wrong.push(tag + ' out of its seat ' + [hand.x, hand.z, elbow.x, elbow.z].map((v) => v.toFixed(2)));
                        }
                        cases++;
                        a.dispose();
                    });
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, (WARDROBE.COSTUMES.length + 1) * 4);
    assert.equal(wrong.length, 0, wrong.length + ' of ' + cases + ': ' + wrong.slice(0, 10).join(', '));
});

nextPart();

/**
 * See yourself: sat and posed once, then only updated, the legs sit on the seat and are in view all round.
 *
 * @param {number} from The first costume (of 'none' then WARDROBE.COSTUMES).
 * @param {number} to After the last.
 * @param {boolean} more Whether to check the rest too (after the costumes).
 */
const seeYourself = (from, to, more) => {
    // selfview.js's calls: setGround(null), sit(), setPose() once with the seated head, then update() every frame. The
    // body must still sit down (the owner's legs were lost: posed once straight after sit(), the sit blend stayed at 0
    // and the standing legs went down through the chair and the floor). Every costume, the three bodies, no hat and the
    // tricorne, two seat headings. The knees at the seat's height and in front of it, the ankles below them and above
    // the floor, every leg part shown and inside the view of See yourself's camera from behind, both sides and the front
    // (2 m from the head, 0.25 rad above it). Then a seated wave plays from update() alone.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const SEAT = 0.47;
    const wrong = [];
    let cases = 0;
    const frustum = new THREE.Frustum();
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 100);
    const sphere = new THREE.Sphere();
    const inView = (mesh) => {
        if (!mesh.geometry.boundingSphere) {
            mesh.geometry.computeBoundingSphere();
        }
        sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
        return frustum.intersectsSphere(sphere);
    };
    const shown = (o) => {
        for (let p = o; p; p = p.parent) {
            if (!p.visible) {
                return false;
            }
        }
        return true;
    };
    try {
        ['none', ...WARDROBE.COSTUMES].slice(from, to).forEach((outfit) => {
            ['capsule', 'slim', 'broad'].forEach((body) => {
                ['none', 'pirate'].forEach((hat) => {
                    [0, Math.PI / 2].forEach((seatyaw) => {
                        at = 1000;
                        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit, body: body, hat: hat}, {seed: 'self'});
                        const yaw = seatyaw + Math.PI;
                        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
                        a.setGround(null);
                        a.sit({position: [0, SEAT, 0], yaw: yaw});
                        a.setPose({h: [0, SEAT + 0.8, 0, q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
                        for (let t = 0; t <= 1000; t += 16.7) {
                            at = 1000 + t;
                            a.update(at);
                        }
                        a.group.updateMatrixWorld(true);
                        const tag = outfit + '/' + body + '/' + hat + '/' + seatyaw.toFixed(2);
                        const forward = [-Math.sin(yaw), -Math.cos(yaw)];
                        ['left', 'right'].forEach((side) => {
                            const knee = a.group.getObjectByName(side + 'knee').getWorldPosition(new THREE.Vector3());
                            const ankle = a.group.getObjectByName(side + 'ankle').getWorldPosition(new THREE.Vector3());
                            if (Math.abs(knee.y - SEAT) > 0.12) {
                                wrong.push(tag + ' ' + side + ' knee at ' + knee.y.toFixed(2));
                            }
                            if (knee.x * forward[0] + knee.z * forward[1] < 0.2) {
                                wrong.push(tag + ' ' + side + ' knee not in front of the seat');
                            }
                            if (!(ankle.y > 0 && ankle.y < knee.y - 0.2)) {
                                wrong.push(tag + ' ' + side + ' ankle at ' + ankle.y.toFixed(2));
                            }
                        });
                        // The drawn leg is one swept mesh per side (avatarbody createSweep()), and the shoe.
                        const parts = ['leg', 'shoeupper'].flatMap((n) => ['left' + n, 'right' + n])
                            .map((n) => a.group.getObjectByName(n));
                        parts.filter((m) => !shown(m)).forEach((m) => wrong.push(tag + ' ' + m.name + ' hidden'));
                        const head = new THREE.Vector3(0, SEAT + 0.8, 0);
                        [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((turn) => {
                            const look = yaw + turn;
                            camera.position.set(Math.sin(look) * Math.cos(0.25), Math.sin(0.25), Math.cos(look) * Math.cos(0.25))
                                .multiplyScalar(2).add(head);
                            camera.lookAt(head);
                            camera.updateMatrixWorld(true);
                            frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,
                                camera.matrixWorldInverse));
                            parts.filter((m) => !inView(m)).forEach((m) => wrong.push(tag + ' ' + m.name + ' out of view at '
                                + turn.toFixed(2)));
                        });
                        cases++;
                        a.dispose();
                    });
                });
            });
        });
        if (more) {
            // A seated wave, from update() alone: the right hand goes up and comes down again.
            at = 1000;
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'self'});
            a.sit({position: [0, SEAT, 0], yaw: 0});
            a.setPose({h: [0, SEAT + 0.8, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            for (; at < 2000; at += 16.7) {
                a.update(at);
            }
            const hand = () => a.group.getObjectByName('righthand').parent.getWorldPosition(new THREE.Vector3()).y;
            const rest = hand();
            const length = a.move('wave', 0);
            let highest = rest;
            const end = at + length + 500;
            for (; at < end; at += 16.7) {
                a.update(at);
                highest = Math.max(highest, hand());
            }
            assert.ok(length > 0, 'the wave plays seated');
            assert.ok(highest > rest + 0.3, 'the hand went up ' + (highest - rest).toFixed(2) + ' m');
            assert.ok(Math.abs(hand() - rest) < 0.02, 'and came down again');
            a.dispose();
        }
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, (to - from) * 3 * 2 * 2);
    assert.equal(wrong.length, 0, wrong.length + ' wrong of ' + cases + ': ' + wrong.slice(0, 10).join(', '));
};

test('see yourself: sat and posed once, then only updated, the legs sit on the seat and are in view all round (the first'
    + ' half of the costumes; a seated wave)', () => {
    seeYourself(0, 26, true);
});

nextPart();

test('see yourself: sat and posed once, then only updated, the legs sit on the seat and are in view all round (the second'
    + ' half of the costumes)', () => {
    seeYourself(26, WARDROBE.COSTUMES.length + 1, false);
});

/**
 * Placing the body is idempotent: posed once and updated N times is the same body as posed every frame.
 *
 * @param {string} outfit The costume worn.
 * @param {boolean} peer Whether to check a peer posed every frame too.
 */
const idempotentBody = (outfit, peer) => {
    // update() re-places the body from the last pose when no setPose() came since the last update. Posed once then updated N times
    // (N = 1, 2, 60, 600), with or without one more setPose() part way, must give the same joints as an avatar posed
    // every frame at the same moments: seated and standing, still, with a move, a gesture and a raised hand. Reduced
    // motion (no idle sway), so the two can be compared to the millimetre. Seated, the knees are not above the hips,
    // the feet below the knees and above the floor given to sit(), within 22 cm of it (a 0.46 m seat: the shin, 0.34 m
    // as SEAT.drop takes it, leaves the feet hanging about 10 cm). A live peer or a character (posed every frame) is
    // never re-placed by update(): its joints after update() are the joints its setPose() gave.
    const real = globalThis.performance.now;
    const realmedia = globalThis.matchMedia;
    let at = 1000;
    globalThis.performance.now = () => at;
    globalThis.matchMedia = () => ({matches: true});
    const JOINTS = ['lefthip', 'righthip', 'leftknee', 'rightknee', 'leftankle', 'rightankle', 'torsobody', 'head'];
    const read = (a) => {
        a.group.updateMatrixWorld(true);
        const out = JOINTS.map((n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3()));
        ['left', 'right'].forEach((side) => out.push(a.group.getObjectByName(side + 'hand').parent.getWorldPosition(
            new THREE.Vector3())));
        return out;
    };
    const wrong = [];
    let cases = 0;
    const SEAT = 0.46;
    const ACTS = {
        still: () => 0,
        move: (a, seated) => a.move(seated ? 'wave' : 'twist', 0),
        gesture: (a) => a.gesture('wave'),
        raise: (a) => a.raiseHand(true, {side: 'right'}),
    };
    try {
        [outfit].forEach((outfit) => {
            [false, true].forEach((seated) => {
                Object.keys(ACTS).forEach((act) => {
                    [1, 2, 60, 600].forEach((frames) => {
                        [false, true].forEach((between) => {
                            at = 1000;
                            const look = {...DEFAULT_APPEARANCE, outfit: outfit, hat: 'piratehat', hands: 'glove'};
                            const subject = createAvatar(THREE, look, {seed: 's'});
                            const reference = createAvatar(THREE, look, {seed: 's'});
                            const pose = {h: [0, seated ? SEAT + 0.8 : 1.6, 0, 0, 1, 0, 0], l: null, r: null};
                            [subject, reference].forEach((a) => {
                                a.setGround(0);
                                if (seated) {
                                    a.sit({position: [0, SEAT, 0], yaw: Math.PI, ground: 0});
                                }
                                a.setPose(pose, '3d');
                            });
                            // Let the seat blend finish first, both posed every frame, then start the act on both.
                            for (let i = 0; i < 40; i++) {
                                at += 16.7;
                                [subject, reference].forEach((a) => {
                                    a.setPose(pose, '3d');
                                    a.update(at);
                                });
                            }
                            [subject, reference].forEach((a) => ACTS[act](a, seated));
                            for (let i = 0; i < frames; i++) {
                                at += 16.7;
                                if (between && i === Math.floor(frames / 2)) {
                                    subject.setPose(pose, '3d');
                                }
                                reference.setPose(pose, '3d');
                                reference.update(at);
                                subject.update(at);
                            }
                            // The subject's last re-placing was at this frame's clock, as the reference's setPose().
                            const a = read(subject);
                            const b = read(reference);
                            const tag = [outfit, seated ? 'seated' : 'standing', act, frames, between ? 'between' : 'once'].join('/');
                            const worst = Math.max(...a.map((p, i) => p.distanceTo(b[i])));
                            if (!(worst < 0.002)) {
                                wrong.push(tag + ' off by ' + worst.toFixed(3) + ' m');
                            }
                            if (seated) {
                                const [lh, rh, lk, rk, la, ra] = a;
                                [[lh, lk, la], [rh, rk, ra]].forEach(([hip, knee, ankle], side) => {
                                    if (knee.y > hip.y + 0.05 || ankle.y > knee.y - 0.2 || ankle.y < 0 || ankle.y > 0.22) {
                                        wrong.push(tag + ' leg ' + side + ' hip ' + hip.y.toFixed(2) + ' knee ' + knee.y.toFixed(2)
                                            + ' ankle ' + ankle.y.toFixed(2));
                                    }
                                });
                            }
                            cases++;
                            subject.dispose();
                            reference.dispose();
                        });
                    });
                });
            });
        });
        // Posed every frame (a live peer, a character): update() adds nothing to what setPose() placed.
        at = 1000;
        const peeravatar = peer ? createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: 'captain'}, {seed: 'p'}) : null;
        for (let i = 0; peeravatar && i < 90; i++) {
            if (i === 0) {
                peeravatar.sit({position: [0, SEAT, 0], yaw: 0, ground: 0});
            }
            at += 16.7;
            peeravatar.setPose({h: [0, SEAT + 0.8, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            if (i === 10) {
                peeravatar.move('wave', 0);
            }
            const before = read(peeravatar);
            peeravatar.update(at);
            const after = read(peeravatar);
            const moved = Math.max(...before.map((p, k) => p.distanceTo(after[k])));
            if (moved > 0) {
                wrong.push('peer re-placed by update() at frame ' + i + ' by ' + moved.toFixed(4));
            }
        }
        if (peeravatar) {
            peeravatar.dispose();
        }
    } finally {
        globalThis.performance.now = real;
        globalThis.matchMedia = realmedia;
    }
    assert.equal(cases, 2 * 4 * 4 * 2);
    assert.equal(wrong.length, 0, wrong.length + ' wrong of ' + cases + ': ' + wrong.slice(0, 10).join(', '));
};

nextPart();

test('placing the body is idempotent: posed once and updated N times is the same body as posed every frame (no costume;'
    + ' a peer posed every frame is never re-placed)', () => {
    idempotentBody('none', true);
});

nextPart();

['captain', 'police', 'dress'].forEach((outfit, i) => {
    if (i === 2) {
        nextPart();
    }
    test(`placing the body is idempotent: posed once and updated N times is the same body as posed every frame (${outfit})`,
        () => {
            idempotentBody(outfit, false);
        });
});

/**
 * Seated, no move reaches the legs: every move given at every phase, sat on mid-move or played in the chair.
 *
 * @param {string[]} names Of MOTION.MOVES.
 */
const seatedMoves = (names) => {
    // The owner once saw a seated avatar's legs folded upward in See yourself. A standing move's kicks, hops and steps
    // must never reach a seated body, whatever order the calls come in: sit() ends a standing move at once (no
    // stopMove()), and a move asked for in the chair is played with the arm alone (the wave) or refused. Every move,
    // at ten phases, both orders, posed every frame (a peer) and posed once (See yourself): on every frame after the
    // sit, both knees no higher than their hip (+5 cm) and both feet at least 15 cm below their knee.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const SEAT = 0.45;
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    const wrong = [];
    let cases = 0;
    const check = (a, tag) => {
        a.group.updateMatrixWorld(true);
        ['left', 'right'].forEach((side) => {
            const hip = W(a, side + 'hip');
            const knee = W(a, side + 'knee');
            const ankle = W(a, side + 'ankle');
            if (knee.y > hip.y + 0.05 || ankle.y > knee.y - 0.15) {
                wrong.push(tag + ' ' + side + ' hip ' + hip.y.toFixed(2) + ' knee ' + knee.y.toFixed(2) + ' ankle '
                    + ankle.y.toFixed(2));
            }
        });
    };
    const seated = {h: [0, SEAT + 0.8, 0, 0, 1, 0, 0], l: null, r: null};
    const standing = {h: [0, 1.6, 0, 0, 1, 0, 0], l: null, r: null};
    try {
        names.forEach((name) => {
            const length = MOTION.MOVES[name].duration;
            for (let k = 0; k < 10; k++) {
                [true, false].forEach((every) => {
                    const how = every ? 'every' : 'once';
                    // Sat on mid-move: the last standing frame and the sit in the same millisecond, no stopMove().
                    at = 1000;
                    let a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: 'captain', hat: 'piratehat'}, {seed: 'self'});
                    a.setGround(0);
                    a.setPose(standing, '3d');
                    a.move(name, 0);
                    for (const until = at + length * k / 10; at < until;) {
                        at += 16.7;
                        a.setPose(standing, '3d');
                        a.update(at);
                    }
                    a.setGround(null);
                    a.sit({position: [0, SEAT, 0], yaw: Math.PI});
                    a.setPose(seated, '3d');
                    check(a, name + '/' + k + '/sat mid-move/' + how + '/at once');
                    for (let i = 0; i < 60; i++) {
                        at += 16.7;
                        if (every) {
                            a.setPose(seated, '3d');
                        }
                        a.update(at);
                        check(a, name + '/' + k + '/sat mid-move/' + how + '/' + i);
                    }
                    a.dispose();
                    // In the chair first, then the move asked for.
                    at = 1000;
                    a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: 'captain', hat: 'piratehat'}, {seed: 'self'});
                    a.sit({position: [0, SEAT, 0], yaw: Math.PI, ground: 0});
                    for (let i = 0; i < 30; i++) {
                        at += 16.7;
                        a.setPose(seated, '3d');
                        a.update(at);
                    }
                    a.move(name, length * k / 10);
                    for (let i = 0; i < 90; i++) {
                        at += 16.7;
                        if (every) {
                            a.setPose(seated, '3d');
                        }
                        a.update(at);
                        check(a, name + '/' + k + '/moved in the chair/' + how + '/' + i);
                    }
                    a.dispose();
                    cases += 2;
                });
            }
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.ok(cases >= names.length * 10 * 4, cases + ' cases');
    assert.equal(wrong.length, 0, wrong.length + ' wrong frames in ' + cases + ' cases: ' + wrong.slice(0, 10).join(', '));
};

nextPart();

// A quarter of the moves in each part.
[0, 1, 2, 3].forEach((quarter) => {
    if (quarter > 0) {
        nextPart();
    }
    test(`seated, no move reaches the legs: quarter ${quarter + 1} of the moves at every phase, sat on mid-move or played in`
        + ' the chair', () => {
        const names = Object.keys(MOTION.MOVES);
        assert.ok(names.length >= 18, 'the moves');
        const size = Math.ceil(names.length / 4);
        seatedMoves(names.slice(quarter * size, (quarter + 1) * size));
    });
});

/**
 * Whether an avatar (by its seed text) is doing a fidget at any moment from from to to (ms, the page clock), as the model
 * decides it (MOTION.fidgetAt() on the person's own idle clock).
 *
 * @param {string} seedtext The avatar's seed option.
 * @param {Object} ctx {seated, hat, glasses}; hat or glasses undefined: with and without.
 * @param {number} from ms.
 * @param {number} to ms.
 * @returns {boolean}
 */
/**
 * Whether a seated person sits in their own way all through a stretch of the page clock (ms): the one kept without idle
 * life, not changing (MOTION.seatPostureAt() on their idle clock). With idle life on, the way changes now and then on
 * purpose (owner, 2026-12-03: seated avatars "more relaxed ... more organic"); a comparison with idle life off holds only
 * then.
 *
 * @param {string} seedtext
 * @param {number} from ms
 * @param {number} to ms
 * @param {boolean} table A table in front.
 * @returns {boolean}
 */
const ownWayOfSitting = (seedtext, from, to, table = false) => {
    const seed = MOTION.seedOf(seedtext);
    const clock = MOTION.idleClock(seed);
    const own = MOTION.seatPostureAt(seed, 0, table, true).to;
    for (let t = from; t <= to; t += 100) {
        const p = MOTION.seatPostureAt(seed, (t + clock.offset) * clock.rate, table, false);
        if (p.k < 1 || p.to !== own) {
            return false;
        }
    }
    return true;
};

/**
 * Whether a seated person keeps one way of sitting all through a stretch of the page clock (ms), with idle life on.
 *
 * @param {string} seedtext
 * @param {number} from ms
 * @param {number} to ms
 * @returns {boolean}
 */
const steadyWayOfSitting = (seedtext, from, to) => {
    const seed = MOTION.seedOf(seedtext);
    const clock = MOTION.idleClock(seed);
    const first = MOTION.seatPostureAt(seed, (from + clock.offset) * clock.rate, false, false).to;
    for (let t = from; t <= to; t += 100) {
        const p = MOTION.seatPostureAt(seed, (t + clock.offset) * clock.rate, false, false);
        if (p.k < 1 || p.to !== first) {
            return false;
        }
    }
    return true;
};

const fidgetIn = (seedtext, ctx, from, to) => {
    const seed = MOTION.seedOf(seedtext);
    const clock = MOTION.idleClock(seed);
    const hats = ctx.hat === undefined ? [false, true] : [ctx.hat];
    const glasses = ctx.glasses === undefined ? [false, true] : [ctx.glasses];
    for (let t = from; t <= to; t += 25) {
        for (const hat of hats) {
            for (const g of glasses) {
                if (MOTION.fidgetAt(seed, (t + clock.offset) * clock.rate, {seated: ctx.seated, hat: hat, glasses: g})) {
                    return true;
                }
            }
        }
    }
    return false;
};

/**
 * Whether a look wears glasses, as the model decides it for the fidgets.
 *
 * @param {Object} look Appearance.
 * @returns {boolean}
 */
const wearsGlasses = (look) => {
    const clean = cleanAppearance(look);
    return (!!clean.eyewear && clean.eyewear !== 'none') || clean.glasses === true;
};

nextPart();

test('idle life: breathing out of step, looking round only while the real head is still, never in a headset', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    try {
        // Eight people standing in a row, posed every frame: their chests do not swell in step.
        const row = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'peer-' + i}));
        const chest = row.map(() => []);
        for (let i = 0; i < 600; i++) {
            at += 33;
            row.forEach((a, k) => {
                a.setPose({h: [k, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                chest[k].push(a.group.getObjectByName('torso').scale.x);
            });
        }
        // The moment each one's chest is fullest: spread over the breath, not together.
        const peaks = chest.map((c) => c.indexOf(Math.max(...c.slice(0, 160))));
        assert.ok(new Set(peaks.map((p) => Math.round(p / 10))).size >= 6, 'breathing in step: ' + peaks.join(' '));
        const depth = chest.map((c) => Math.max(...c) - Math.min(...c));
        assert.ok(depth.every((d) => d > 0.03), 'the breathing is to be seen: ' + depth.map((d) => d.toFixed(3)).join(' '));
        row.forEach((a) => a.dispose());

        // Idle looking: the head drifts from the pose after the head has kept still, lets go the moment it turns.
        at = 1000;
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'looker'});
        a.setIdle(true);
        const q = (deg) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, deg * Math.PI / 180, 0, 'YXZ'));
        const off = (deg) => {
            const head = a.group.getObjectByName('head');
            return head.quaternion.angleTo(q(deg)) * 180 / Math.PI;
        };
        let drift = 0;
        for (let i = 0; i < 400; i++) {
            at += 33;
            const p = q(0);
            a.setPose({h: [0, 1.6, 0, p.x, p.y, p.z, p.w], l: null, r: null}, '3d');
            if (at > 1000 + 1500) {
                drift = Math.max(drift, off(0));
            }
        }
        assert.ok(drift > 2, 'the still head looks round: ' + drift.toFixed(1) + '°');
        at += 33;
        const turned = q(30);
        a.setPose({h: [0, 1.6, 0, turned.x, turned.y, turned.z, turned.w], l: null, r: null}, '3d');
        assert.ok(off(30) < 0.5, 'the real head wins at once: ' + off(30).toFixed(2) + '°');
        // In a headset, never.
        let vr = 0;
        for (let i = 0; i < 300; i++) {
            at += 33;
            a.setPose({h: [0, 1.6, 0, turned.x, turned.y, turned.z, turned.w], l: [0.2, 1.1, -0.2, 0, 0, 0, 1],
                r: [-0.2, 1.1, -0.2, 0, 0, 0, 1]}, 'vr');
            vr = Math.max(vr, off(30));
        }
        assert.ok(vr < 0.5, 'a headset\'s head is never moved: ' + vr.toFixed(2) + '°');
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('idle life is idempotent: posed once and updated N times is the same body, head included, as posed every frame', () => {
    // With idle looking on and normal motion (breathing, the weight shift, the head looking round and glancing): the
    // same moments give the same body whichever way it was placed.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const JOINTS = ['lefthip', 'rightknee', 'leftankle', 'torsobody', 'head', 'leftelbow', 'rightelbow'];
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    const wrong = [];
    let cases = 0;
    try {
        ['none', 'captain'].forEach((outfit) => {
            [false, true].forEach((seated) => {
                [60, 600].forEach((frames) => {
                    [false, true].forEach((between) => {
                        at = 1000;
                        const look = {...DEFAULT_APPEARANCE, outfit: outfit, hat: 'piratehat'};
                        const pair = [0, 1].map(() => createAvatar(THREE, look, {seed: 'idem'}));
                        const pose = {h: [0, seated ? 1.26 : 1.6, 0, 0, 1, 0, 0], l: null, r: null};
                        pair.forEach((a) => {
                            a.setIdle(true);
                            a.setGlance([2, 1.5, -2]);
                            if (seated) {
                                a.sit({position: [0, 0.46, 0], yaw: Math.PI, ground: 0});
                            }
                            a.setPose(pose, '3d');
                        });
                        const [subject, reference] = pair;
                        for (let i = 0; i < frames; i++) {
                            at += 16.7;
                            if (between && i === Math.floor(frames / 2)) {
                                subject.setPose(pose, '3d');
                            }
                            reference.setPose(pose, '3d');
                            reference.update(at);
                            subject.update(at);
                        }
                        subject.group.updateMatrixWorld(true);
                        reference.group.updateMatrixWorld(true);
                        const worst = Math.max(...JOINTS.map((n) => W(subject, n).distanceTo(W(reference, n))));
                        const turn = subject.group.getObjectByName('head').quaternion.angleTo(
                            reference.group.getObjectByName('head').quaternion);
                        if (worst > 0.002 || turn > 0.002) {
                            wrong.push([outfit, seated, frames, between].join('/') + ' ' + worst.toFixed(4) + ' m ' + turn.toFixed(4));
                        }
                        cases++;
                        pair.forEach((a) => a.dispose());
                    });
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, 16);
    assert.equal(wrong.length, 0, wrong.join(', '));
});

nextPart();

test('idle life seated and walking: the knees, feet and hands are where they were without it, over a minute', () => {
    // A seated character (posed once, then updated) and a peer (posed every frame) for a minute with idle looking on,
    // beside the same with it off: every joint but the head's within 2 mm (breathing is the same in both), the knees
    // never above the hips, the feet below the knees and above the floor, the hands on the lap. A walking character
    // (posed every frame along its path): the same. Seated, idle life also changes the way of sitting now and then and
    // turns the chest a little with a look (2026-12-03): compared only while the person sits their own way, and the
    // elbows (which turn with the chest) left out there.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const JOINTS = ['lefthip', 'righthip', 'leftknee', 'rightknee', 'leftankle', 'rightankle', 'leftelbow', 'rightelbow'];
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    const hands = (a) => ['left', 'right'].map((s) => a.group.getObjectByName(s + 'hand').parent.getWorldPosition(new THREE.Vector3()));
    const wrong = [];
    try {
        ['none', 'captain', 'dress', 'police'].forEach((outfit) => {
            [['seated once', true, false], ['seated peer', true, true], ['walking', false, true]].forEach(([tag, seated, every]) => {
                at = 1000;
                const look = {...DEFAULT_APPEARANCE, outfit: outfit, hat: 'piratehat'};
                const on = createAvatar(THREE, look, {seed: 'c-' + outfit, mode: 'npc'});
                const plain = createAvatar(THREE, look, {seed: 'c-' + outfit, mode: 'npc'});
                on.setIdle(true);
                plain.setIdle(false);
                const pose = (i) => (seated ? {h: [0, 0.45 + 0.8, 0, 0, 1, 0, 0], l: null, r: null} :
                    {h: [0, 1.6, -0.02 * i, 0, 0, 0, 1], l: null, r: null});
                [on, plain].forEach((a) => {
                    a.setGround(0);
                    if (seated) {
                        a.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0});
                    }
                    a.setPose(pose(0), '3d');
                });
                for (let i = 1; i < 1800; i++) {
                    at += 33;
                    [on, plain].forEach((a) => {
                        if (every) {
                            a.setPose(pose(i), '3d');
                        }
                        a.update(at);
                    });
                    // Fidgets move the hands and feet on purpose (their own test): compared away from them.
                    if (i % 30 || (seated && (fidgetIn('c-' + outfit, {seated: true}, at - 1500, at) ||
                            !ownWayOfSitting('c-' + outfit, at - 3000, at)))) {
                        continue;
                    }
                    on.group.updateMatrixWorld(true);
                    plain.group.updateMatrixWorld(true);
                    const compared = seated ? JOINTS.filter((n) => !n.endsWith('elbow')) : JOINTS;
                    const worst = Math.max(...compared.map((n) => W(on, n).distanceTo(W(plain, n))),
                        ...hands(on).map((p, k) => p.distanceTo(hands(plain)[k])));
                    // Seated, the hands follow the chest's lean with a look a few mm (2026-12-03).
                    if (worst > (seated ? 0.005 : 0.002)) {
                        wrong.push(outfit + '/' + tag + '/' + i + ' moved ' + worst.toFixed(3));
                    }
                    if (seated) {
                        ['left', 'right'].forEach((side) => {
                            const hip = W(on, side + 'hip');
                            const knee = W(on, side + 'knee');
                            const ankle = W(on, side + 'ankle');
                            if (knee.y > hip.y + 0.05 || ankle.y > knee.y - 0.15 || ankle.y < 0) {
                                wrong.push(outfit + '/' + tag + '/' + i + ' ' + side + ' leg');
                            }
                        });
                    }
                }
                on.dispose();
                plain.dispose();
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(wrong.length, 0, wrong.length + ' wrong: ' + wrong.slice(0, 10).join(', '));
});

nextPart();

test('frame to frame: seated feet planted, seated hands on the lap and every limb on a smooth curve, on every path', () => {
    // The owner saw the hands and legs of a seated avatar vibrate: the seat's blend stepped a full seat back down every
    // other frame, so the body swapped between two places 30 times a second. Sampled moments never caught it; this
    // measures 600 consecutive frames. Every path: a live peer (posed every frame), the designer (posed and updated
    // every frame), See yourself and a character standing at its place (posed once, then updated) and a character
    // turning (posed again now and then), seated and standing, at 60 fps and at uneven frame times, idle on and off.
    // Bounds: seated, the feet move under 0.01 mm a frame and the hands under 0.1 mm; standing, the feet under 0.1 mm;
    // and no hand, elbow, knee or foot changes speed by more than 5 mm/s from one frame to the next (breathing and the
    // slow sway change it by far less; the flicker changed it by over 2 m/s).
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const LIMBS = ['leftelbow', 'rightelbow', 'leftknee', 'rightknee', 'leftankle', 'rightankle'];
    const where = (a) => {
        a.group.updateMatrixWorld(true);
        const out = {};
        LIMBS.forEach((n) => {
            out[n] = a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
        });
        ['left', 'right'].forEach((side) => {
            out[side + 'hand'] = a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());
        });
        return out;
    };
    const PATHS = {
        peer: {every: true, update: false},
        designer: {every: true, update: true},
        selfview: {every: false, update: true},
        character: {every: false, update: true, npc: true},
        turning: {every: false, update: true, npc: true, change: 90},
    };
    const UNEVEN = [16.7, 8.3, 33.3, 16.7, 11.1, 25];
    const wrong = [];
    let cases = 0;
    try {
        Object.entries(PATHS).forEach(([name, path]) => {
            [false, true].forEach((seated) => {
                [false, true].forEach((uneven) => {
                    [false, true].forEach((idle) => {
                        // A window with breathing only: fidgets (when idle) have their own test.
                        at = 1000;
                        // And one way of sitting all through (a change of it moves the feet and hands on purpose).
                        while (idle && (fidgetIn('f-' + name, {seated: seated, hat: false, glasses: wearsGlasses(DEFAULT_APPEARANCE)},
                            at, at + 780 * 34) || (seated && !steadyWayOfSitting('f-' + name, at, at + 780 * 34)))) {
                            at += 2000;
                        }
                        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'f-' + name, mode: path.npc ? 'npc' : undefined});
                        a.setIdle(idle);
                        a.setGround(0);
                        const pose = {h: [0, seated ? 1.25 : 1.6, 0, 0, 1, 0, 0], l: null, r: null};
                        if (seated) {
                            a.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0});
                        }
                        a.setPose(pose, '3d');
                        const frames = [];
                        const times = [];
                        for (let i = 0; i < 780; i++) {
                            at += uneven ? UNEVEN[i % UNEVEN.length] : 16.7;
                            if (path.every || (path.change && i % path.change === 0)) {
                                a.setPose(pose, '3d');
                            }
                            if (path.update) {
                                a.update(at);
                            }
                            // Three seconds to sit down and settle, then 600 frames.
                            if (i >= 180) {
                                frames.push(where(a));
                                times.push(at);
                            }
                        }
                        a.dispose();
                        const tag = [name, seated ? 'seated' : 'standing', uneven ? 'uneven' : '60fps', idle ? 'idle' : 'plain'].join('/');
                        Object.keys(frames[0]).forEach((joint) => {
                            let step = 0;
                            let jolt = 0;
                            for (let i = 1; i < frames.length; i++) {
                                step = Math.max(step, frames[i][joint].distanceTo(frames[i - 1][joint]));
                                if (i >= 2) {
                                    const v1 = frames[i][joint].clone().sub(frames[i - 1][joint]).divideScalar(times[i] - times[i - 1]);
                                    const v0 = frames[i - 1][joint].clone().sub(frames[i - 2][joint]).divideScalar(times[i - 1] - times[i - 2]);
                                    jolt = Math.max(jolt, v1.distanceTo(v0) * 1000);
                                }
                            }
                            const foot = joint.endsWith('ankle');
                            const hand = joint.endsWith('hand');
                            // A frame at 60 fps; an uneven one can be twice as long.
                            const scale = uneven ? 2 : 1;
                            // Seated with idle life, the chest turns gently after a look (2026-12-03), and the arms
                            // with it: a little more, still far below the flicker's 2 m/s.
                            const turns = seated && idle;
                            const bound = seated && foot ? 0.00001 : (foot || (seated && hand) ? (turns ? 0.0003 : 0.0001) * scale :
                                Infinity);
                            if (step > bound) {
                                wrong.push(tag + ' ' + joint + ' ' + (step * 1000).toFixed(3) + ' mm a frame');
                            }
                            if (jolt > (turns ? 0.01 : 0.005)) {
                                wrong.push(tag + ' ' + joint + ' ' + (jolt * 1000).toFixed(1) + ' mm/s jolt');
                            }
                        });
                        cases++;
                    });
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, 40);
    assert.equal(wrong.length, 0, wrong.length + ' wrong: ' + wrong.slice(0, 12).join(', '));
});

nextPart();

test('fidgets: every one happens, moves smoothly frame to frame (no flicker), stays in the seat and lets go for anything real', () => {
    // For each fidget, a person and a moment it happens (MOTION.fidgetAt() on their own idle clock), seated or standing as
    // it is done, with a hat and glasses when it needs them; from 0.5 s before it to 0.5 s after, posed every frame (a
    // live peer) and posed once then updated (a character), at 60 fps and at uneven frame times. A fidget's hands go
    // somewhere (over 4 cm) and come back; no hand, elbow, knee or foot accelerates beyond 40 m/s² between frames (a
    // hand to the head takes under 20; the flicker was over 150) or reverses direction two frames running; seated, the
    // hands stay within 0.45 m of the body's middle sideways and forwards, and the feet stay planted except while the
    // ankles cross.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const LIMBS = ['leftelbow', 'rightelbow', 'leftknee', 'rightknee', 'leftankle', 'rightankle'];
    const where = (a) => {
        a.group.updateMatrixWorld(true);
        const out = {};
        LIMBS.forEach((n) => {
            out[n] = a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
        });
        ['left', 'right'].forEach((side) => {
            out[side + 'hand'] = a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());
        });
        return out;
    };
    const UNEVEN = [16.7, 8.3, 33.3, 16.7, 11.1, 25];
    const wrong = [];
    const seen = new Set();
    try {
        Object.entries(MOTION.FIDGETS).forEach(([name, spec]) => {
            const seated = !spec.standing;
            const look = {...DEFAULT_APPEARANCE, hat: spec.needs === 'hat' ? 'cap' : 'none', glasses: spec.needs === 'glasses'};
            const ctx = {seated: seated, hat: spec.needs === 'hat', glasses: wearsGlasses(look)};
            // Find a person and a moment for it.
            let found = null;
            for (let k = 0; k < 400 && !found; k++) {
                const seedtext = 'fid-' + k;
                const seed = MOTION.seedOf(seedtext);
                const clock = MOTION.idleClock(seed);
                for (let t = 4000; t < 120000 && !found; t += 250) {
                    const f = MOTION.fidgetAt(seed, (t + clock.offset) * clock.rate, ctx);
                    const start = f ? f.start / clock.rate - clock.offset : 0;
                    // Seated, while sitting their own way (as the twin without idle life does).
                    if (f && f.name === name && (!seated || ownWayOfSitting(seedtext, start - 3600, start + spec.duration / clock.rate + 600))) {
                        // Back to its start on the page clock.
                        found = {seedtext: seedtext, start: start, duration: spec.duration / clock.rate};
                    }
                }
            }
            assert.ok(found, 'no one does ' + name);
            [['peer', true, false], ['character', false, true]].forEach(([path, every, update]) => {
                [false, true].forEach((uneven) => {
                    at = found.start - 3500;
                    // The same person with idle looking and fidgets off (the same breathing and sway): what the fidget adds.
                    const pair = [true, false].map((idle) => {
                        const p = createAvatar(THREE, look, {seed: found.seedtext, mode: path === 'character' ? 'npc' : undefined});
                        p.setIdle(idle);
                        return p;
                    });
                    const [a, twin] = pair;
                    const pose = {h: [0, seated ? 1.25 : 1.6, 0, 0, 1, 0, 0], l: null, r: null};
                    pair.forEach((p) => {
                        p.setGround(0);
                        if (seated) {
                            p.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0});
                        }
                        p.setPose(pose, '3d');
                    });
                    const frames = [];
                    const plain = [];
                    const times = [];
                    let i = 0;
                    while (at < found.start + found.duration + 500) {
                        at += uneven ? UNEVEN[i % UNEVEN.length] : 16.7;
                        i++;
                        pair.forEach((p) => {
                            if (every) {
                                p.setPose(pose, '3d');
                            }
                            if (update) {
                                p.update(at);
                            }
                        });
                        if (at >= found.start - 500) {
                            frames.push(where(a));
                            plain.push(where(twin));
                            times.push(at);
                        }
                    }
                    pair.forEach((p) => p.dispose());
                    const tag = [name, path, uneven ? 'uneven' : '60fps'].join('/');
                    let reach = 0;
                    Object.keys(frames[0]).forEach((joint) => {
                        let rev = 0;
                        let accel = 0;
                        let prev = null;
                        for (let n = 1; n < frames.length; n++) {
                            const d = frames[n][joint].clone().sub(frames[n - 1][joint]);
                            if (prev && d.dot(prev) < 0 && d.length() > 0.00005 && prev.length() > 0.00005) {
                                rev++;
                                if (rev >= 2) {
                                    wrong.push(tag + ' ' + joint + ' reverses frame after frame at ' + n);
                                    break;
                                }
                            } else {
                                rev = 0;
                            }
                            if (n >= 2) {
                                const v1 = d.clone().divideScalar((times[n] - times[n - 1]) / 1000);
                                const v0 = prev.clone().divideScalar((times[n - 1] - times[n - 2]) / 1000);
                                accel = Math.max(accel, v1.distanceTo(v0) / ((times[n] - times[n - 2]) / 2000));
                            }
                            prev = d;
                        }
                        if (accel > 40) {
                            wrong.push(tag + ' ' + joint + ' ' + accel.toFixed(0) + ' m/s²');
                        }
                        if (joint.endsWith('hand')) {
                            reach = Math.max(reach, ...frames.map((f, n) => f[joint].distanceTo(plain[n][joint])));
                            const back = frames[frames.length - 1][joint].distanceTo(plain[plain.length - 1][joint]);
                            if (back > 0.005) {
                                wrong.push(tag + ' ' + joint + ' not back: ' + back.toFixed(3) + ' m');
                            }
                            if (seated && frames.some((f) => Math.abs(f[joint].x) > 0.45 || Math.abs(f[joint].z) > 0.45)) {
                                wrong.push(tag + ' ' + joint + ' out of the seat');
                            }
                        }
                        if (seated && joint.endsWith('ankle') && name !== 'ankles') {
                            const moved = Math.max(...frames.map((f, n) => f[joint].distanceTo(plain[n][joint])));
                            if (moved > 0.002) {
                                wrong.push(tag + ' ' + joint + ' moved ' + moved.toFixed(3) + ' m');
                            }
                        }
                    });
                    if (spec.duration && ['wrist', 'scratch', 'hat', 'glasses', 'fold', 'stretch', 'elbow', 'phone'].includes(name) && reach < 0.04) {
                        wrong.push(tag + ' hands stayed put (' + reach.toFixed(3) + ' m)');
                    }
                    if (name === 'ankles') {
                        const cross = frames.map((f) => f.leftankle.x - f.rightankle.x);
                        if (Math.max(...cross) - Math.min(...cross) < 0.04) {
                            wrong.push(tag + ' the ankles did not cross');
                        }
                    }
                    seen.add(name);
                });
            });
        });

        // Anything real lets go: someone talking, a raised hand, walking, a gesture, tracked hands. Begun halfway through a
        // fidget with the hands up, the hands go back smoothly within FIDGET_LETGO_MS (tracked hands take over at once)
        // and then are where the same person's are without idle life.
        let pick = null;
        let seedtext = null;
        for (let k = 0; k < 400 && !pick; k++) {
            const seed = MOTION.seedOf('fid-' + k);
            const clock = MOTION.idleClock(seed);
            for (let t = 8000; t < 60000 && !pick; t += 250) {
                const f = MOTION.fidgetAt(seed, (t + clock.offset) * clock.rate, {seated: false, hat: false, glasses: false});
                if (f && (f.name === 'fold' || f.name === 'wrist' || f.name === 'scratch')) {
                    pick = {name: f.name, start: f.start / clock.rate - clock.offset, duration: MOTION.FIDGETS[f.name].duration / clock.rate};
                    seedtext = 'fid-' + k;
                }
            }
        }
        assert.ok(pick, 'someone folds their arms, looks at a wrist or scratches');
        const middle = pick.start + pick.duration / 2;
        const hands = (p) => ['left', 'right'].map((side) => p.group.getObjectByName(side + 'hand').parent
            .getWorldPosition(new THREE.Vector3()));
        ['talk', 'raise', 'walk', 'gesture', 'tracked'].forEach((what) => {
            at = pick.start - 3000;
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: seedtext, mode: 'npc'});
            const b = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: seedtext, mode: 'npc'});
            b.setIdle(false);
            let x = 0;
            let begun = false;
            const pose = () => ({h: [x, 1.6, 0, 0, 1, 0, 0], l: begun && what === 'tracked' ? [0.2, 1.1, -0.2, 0, 0, 0, 1] : null,
                r: begun && what === 'tracked' ? [-0.2, 1.1, -0.2, 0, 0, 0, 1] : null});
            const path = [];
            const twinpath = [];
            const times = [];
            let away = 0;
            while (at < middle + 1500) {
                at += 16.7;
                if (!begun && at >= middle) {
                    begun = true;
                    a.group.updateMatrixWorld(true);
                    b.group.updateMatrixWorld(true);
                    away = Math.max(...hands(a).map((h, k) => h.distanceTo(hands(b)[k])));
                    [a, b].forEach((p) => {
                        if (what === 'raise') {
                            p.raiseHand(true);
                        }
                        if (what === 'gesture') {
                            p.gesture('wave');
                        }
                    });
                }
                if (begun && what === 'walk') {
                    x += 0.0167 * 1.2;
                }
                [a, b].forEach((p) => {
                    if (begun && what === 'talk') {
                        p.setSpeaking(0.5);
                    }
                    p.setPose(pose(), begun && what === 'tracked' ? 'vr' : '3d');
                    p.update(at);
                });
                a.group.updateMatrixWorld(true);
                b.group.updateMatrixWorld(true);
                if (at >= middle - 200) {
                    path.push(hands(a));
                    twinpath.push(hands(b));
                    times.push(at);
                }
            }
            b.group.updateMatrixWorld(true);
            if (away < 0.05) {
                wrong.push(what + ': the fidget was not under way when it began (' + away.toFixed(3) + ' m)');
            }
            if (what !== 'tracked') {
                // What the hands do letting go of the fidget, against what the same thing does to them without one (a
                // raised hand, a wave and the walk's swing have their own): no more than 40 m/s² beyond it.
                const peak = (track) => {
                    let accel = 0;
                    for (let n = 2; n < track.length; n++) {
                        track[n].forEach((h, k) => {
                            const v1 = h.clone().sub(track[n - 1][k]).divideScalar((times[n] - times[n - 1]) / 1000);
                            const v0 = track[n - 1][k].clone().sub(track[n - 2][k]).divideScalar((times[n - 1] - times[n - 2]) / 1000);
                            accel = Math.max(accel, v1.distanceTo(v0) / ((times[n] - times[n - 2]) / 2000));
                        });
                    }
                    return accel;
                };
                const mine = peak(path);
                const own = peak(twinpath);
                if (mine > Math.max(40, own + 40)) {
                    wrong.push(pick.name + ' then ' + what + ': ' + mine.toFixed(0) + ' m/s² letting go (' + own.toFixed(0) +
                        ' without the fidget)');
                }
            }
            const worst = Math.max(...hands(a).map((h, k) => h.distanceTo(hands(b)[k])));
            if (worst > 0.01) {
                wrong.push(pick.name + ' then ' + what + ': the hands still ' + worst.toFixed(3) + ' m off');
            }
            a.dispose();
            b.dispose();
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.deepEqual([...seen].sort(), Object.keys(MOTION.FIDGETS).sort());
    assert.equal(wrong.length, 0, wrong.length + ' wrong: ' + wrong.slice(0, 40).join(', '));
});

nextPart();

test('pointing at something, the head goes to it with the arm and back to the visitor, standing and seated', () => {
    // Market Street's doorman, pointing at the Post Office for a visitor at 50°, kept his head on the visitor: the
    // gesture turned the head by the target's room position as if it were in the body's frame (2026-12-22).
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const bearing = (d) => Math.atan2(d.x, d.z) * 180 / Math.PI;
    const place = (deg, r) => [r * Math.sin(deg * Math.PI / 180), 1.6, r * Math.cos(deg * Math.PI / 180)];
    try {
        // The bearings of the visitor, the body and the target.
        [[50, 74, 99], [50, -25, -101], [50, 50, 10]].forEach(([visitor, facing, target]) => {
            [false, true].forEach((seated) => {
                const yaw = facing * Math.PI / 180 + Math.PI;
                const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'door'});
                a.setGround(0);
                if (seated) {
                    a.sit({position: [0, 0.45, 0], yaw: yaw, ground: 0});
                }
                const pose = {h: [0, seated ? 1.25 : 1.6, 0, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], l: null, r: null};
                const run = (ms) => {
                    for (const end = at + ms; at < end;) {
                        at += 16.7;
                        a.setPose(pose, '3d');
                    }
                    a.group.updateMatrixWorld(true);
                    return bearing(new THREE.Vector3(0, 0, -1).applyQuaternion(
                        a.group.getObjectByName('head').getWorldQuaternion(new THREE.Quaternion())));
                };
                const tag = `${seated ? 'seated' : 'standing'}, facing ${facing}°, target ${target}°: `;
                a.lookAt(place(visitor, 2.6));
                const before = run(1000);
                a.gesture('point', {target: place(target, 30)});
                const during = run(900);
                assert.ok(Math.abs(during - target) < 25, tag + `the head is at ${during.toFixed(0)}° as it points`);
                const after = run(1500);
                assert.ok(Math.abs(after - before) < 8, tag + `the head goes back (${before.toFixed(0)}° → ${after.toFixed(0)}°)`);
                a.dispose();
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
});

test('pointing something out to a listener: a look at it, the head back on them while the arm stays out, then the arm down', () => {
    // The owner, 2026-12-22: "turn his face back towards the user while he's still pointing at the post office", "slowly
    // bring his head back to the user, and then a few seconds after that, maybe lower his arm".
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const {out, look, back, hold, down} = MOTION.POINT_OUT;
    const place = (deg, r) => [r * Math.sin(deg * Math.PI / 180), 1.6, r * Math.cos(deg * Math.PI / 180)];
    const wrong = [];
    // One frame: where the head faces (degrees), and the hands, elbows and head as points in the room.
    const step = (a, pose, ms) => {
        at += ms;
        a.setPose(pose, '3d');
        a.group.updateMatrixWorld(true);
        const head = a.group.getObjectByName('head');
        const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
        const points = {face: head.getWorldPosition(new THREE.Vector3()).addScaledVector(ahead, 0.2)};
        ['left', 'right'].forEach((side) => {
            points[side + 'hand'] = a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());
            points[side + 'elbow'] = a.group.getObjectByName(side + 'elbow').getWorldPosition(new THREE.Vector3());
        });
        return {at: at, ms: ms, bearing: Math.atan2(ahead.x, ahead.z) * 180 / Math.PI, points: points};
    };
    // No joint accelerates past the limit of the gestures' own frame test below, 600 m/s².
    const smooth = (frames, tag) => Object.keys(frames[0].points).forEach((joint) => {
        for (let n = 2; n < frames.length; n++) {
            const [a, b, c] = [n - 2, n - 1, n].map((i) => frames[i].points[joint]);
            const v0 = b.clone().sub(a).divideScalar(frames[n - 1].ms / 1000);
            const v1 = c.clone().sub(b).divideScalar(frames[n].ms / 1000);
            const peak = v1.distanceTo(v0) / ((frames[n].ms + frames[n - 1].ms) / 2000);
            if (peak > 600) {
                wrong.push(`${tag} ${joint} ${peak.toFixed(0)} m/s² at ${(frames[n].at - frames[0].at).toFixed(0)} ms`);
                return;
            }
        }
    });
    const stand = (seated, facing, visitor) => {
        const yaw = facing * Math.PI / 180 + Math.PI;
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'door', mode: 'npc'});
        a.setGround(0);
        if (seated) {
            a.sit({position: [0, 0.45, 0], yaw: yaw, ground: 0});
        }
        const pose = {h: [0, seated ? 1.25 : 1.6, 0, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], l: null, r: null};
        a.lookAt(place(visitor, 2.6));
        a.setTalking(true);
        for (let i = 0; i < 120; i++) {
            step(a, pose, 16.7);
        }
        return {a: a, pose: pose};
    };
    const UNEVEN = [16.7, 8.3, 33.3, 16.7, 11.1, 25];
    try {
        // The bearings of the visitor, the body (half way) and the target; the arm on the target's side.
        [[50, 74, 99, 0], [50, -25, -101, 1]].forEach(([visitor, facing, target, side]) => {
            [false, true].forEach((seated) => {
                const tag = `${seated ? 'seated' : 'standing'}, facing ${facing}°, target ${target}°: `;
                const {a, pose} = stand(seated, facing, visitor);
                const hand = side === 0 ? 'lefthand' : 'righthand';
                const frames = [step(a, pose, 16.7)];
                const start = at;
                const length = a.gesture('point', {target: place(target, 30), side: side, listener: true});
                assert.equal(length, out + look + back + hold + down);
                for (let i = 0; at < start + length + 800; i++) {
                    frames.push(Object.assign(step(a, pose, UNEVEN[i % UNEVEN.length]), {held: a.isPointing()}));
                }
                const when = (ms) => frames.find((f) => f.at >= start + ms);
                const from = when(1000);
                assert.ok(Math.abs(from.bearing - target) < 25, tag + `at 1 s the head is at ${from.bearing.toFixed(0)}°`);
                const half = when(out + look + back / 2).bearing;
                assert.ok(Math.abs(half - target) > 12 && Math.abs(half - visitor) > 12, tag + `on its way: ${half.toFixed(0)}°`);
                // On the visitor for all of the hold, the arm where it was, and not frozen.
                const holding = frames.filter((f) => f.at > start + out + look + back && f.at < start + length - down);
                assert.ok(holding.length > 100);
                holding.forEach((f) => {
                    assert.ok(Math.abs(f.bearing - visitor) < 30, tag + `the head is back on the visitor (${f.bearing.toFixed(0)}°)`);
                    assert.ok(f.held && f.points[hand].distanceTo(from.points[hand]) < 0.12, tag + 'the arm is still out');
                });
                const turns = holding.map((f) => f.bearing);
                assert.ok(Math.max(...turns) - Math.min(...turns) > 0.5, tag + 'the head still moves a little');
                const last = frames[frames.length - 1];
                assert.ok(!last.held && last.points[hand].distanceTo(from.points[hand]) > 0.2, tag + 'then the arm is down');
                smooth(frames, tag);
                a.dispose();
            });
        });
        // At things all round (behind, the arm goes out to the side and up over the shoulder): the elbow never doubles back.
        for (let target = 0; target < 360; target += 30) {
            [false, true].forEach((seated) => {
                const {a, pose} = stand(seated, 0, 0);
                a.gesture('point', {target: place(target, 30), listener: true});
                const frames = [];
                for (const end = at + 7000; at < end;) {
                    frames.push(step(a, pose, 16.7));
                }
                const tag = `${seated ? 'seated' : 'standing'}, target ${target}° from the front:`;
                smooth(frames, tag);
                ['leftelbow', 'rightelbow', 'lefthand', 'righthand'].forEach((joint) => {
                    let reversals = 0;
                    for (let n = 2; n < frames.length; n++) {
                        const d1 = frames[n].points[joint].clone().sub(frames[n - 1].points[joint]);
                        const d0 = frames[n - 1].points[joint].clone().sub(frames[n - 2].points[joint]);
                        reversals = d1.dot(d0) < 0 && d1.length() > 0.00005 && d0.length() > 0.00005 ? reversals + 1 : 0;
                        if (reversals === 2) {
                            wrong.push(`${tag} ${joint} reverses frame after frame`);
                        }
                    }
                });
                a.dispose();
            });
        }
        // Ended early, from every step: the bubble closes (the talk and the look end too), a plain line, another gesture.
        const ends = {
            close: (a) => {
                a.stopPointing();
                a.setTalking(false);
                a.lookAt(null);
            },
            line: (a) => a.stopPointing(),
            nod: (a) => a.gesture('nod'),
            wave: (a) => a.gesture('wave'),
            other: (a) => a.gesture('point', {target: place(10, 30), side: 1, listener: true}),
        };
        Object.keys(ends).forEach((what) => [150, 900, 1900, 3500].forEach((ms) => {
            const {a, pose} = stand(false, 74, 50);
            a.gesture('point', {target: place(99, 30), side: 0, listener: true});
            const frames = [];
            const start = at;
            let ended = false;
            while (at < start + ms + 1500) {
                if (!ended && at >= start + ms) {
                    ended = true;
                    ends[what](a);
                }
                frames.push(step(a, pose, 16.7));
            }
            smooth(frames, `${what} after ${ms} ms:`);
            a.dispose();
        }));
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(wrong.length, 0, wrong.join(', '));
});

test('an action added to the library plays on an avatar; one that may not be interrupted keeps the next waiting', async() => {
    const {register} = await import('vrroomruntime_builtin/actions');
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const remove = register('salute', {ms: 900, interrupt: false, motion: (frame) => {
        frame.hands[1] = {wrist: [0.25, 0.45, -0.15], up: 1, forward: 0, grip: 0, point: 0};
    }});
    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'door', mode: 'npc'});
    try {
        a.setGround(0);
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        const hand = () => {
            a.setPose(pose, '3d');
            a.group.updateMatrixWorld(true);
            return a.group.getObjectByName('righthand').parent.getWorldPosition(new THREE.Vector3()).y;
        };
        const rest = hand();
        assert.equal(a.gesture('salute'), 900);
        at += 450;
        assert.ok(hand() > rest + 0.4, 'the hand is up');
        assert.equal(a.gesture('wave'), 0, 'not before it is over');
        at += 500;
        assert.ok(a.gesture('wave') > 0, 'then the next');
    } finally {
        a.dispose();
        remove();
        globalThis.performance.now = real;
    }
    assert.equal(a.gesture('salute'), 0, 'unknown again');
});

test('frame to frame, every gesture and the smooth moves: no flicker, no snap (the elbow turns with the weight)', () => {
    // Every gesture standing and seated, and the moves whose arms the elbow blend made smooth, at 60 fps and uneven frame
    // times: no hand, elbow, knee or foot reverses direction two frames running, and none accelerates past 600 m/s²
    // (before the elbow turned with the weight, the wave's elbow snapped at 1,400 to 1,600 and the robot's at 1,700).
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const J = ['leftelbow', 'rightelbow', 'leftknee', 'rightknee', 'leftankle', 'rightankle'];
    const where = (a) => {
        a.group.updateMatrixWorld(true);
        const o = {};
        J.forEach((j) => {
            o[j] = a.group.getObjectByName(j).getWorldPosition(new THREE.Vector3());
        });
        ['left', 'right'].forEach((side) => {
            o[side + 'hand'] = a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());
        });
        return o;
    };
    const UNEVEN = [16.7, 8.3, 33.3, 16.7, 11.1, 25];
    const SMOOTH_MOVES = ['wave', 'hattip', 'horseride', 'twist', 'sprinkler', 'robot', 'runningman'];
    const wrong = [];
    let cases = 0;
    const run = (kind, name, seated, uneven) => {
        at = 1000;
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hat: 'cap'}, {seed: 'mv'});
        a.setGround(0);
        const pose = {h: [0, seated ? 1.25 : 1.6, 0, 0, 1, 0, 0], l: null, r: null};
        if (seated) {
            a.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0});
        }
        a.setPose(pose, '3d');
        for (let i = 0; i < 120; i++) {
            at += 16.7;
            a.setPose(pose, '3d');
        }
        const length = kind === 'move' ? MOTION.MOVES[name].duration : MOTION.GESTURES[name];
        if (kind === 'move') {
            assert.ok(a.move(name), name);
        } else {
            a.gesture(name, {target: [1, 1.5, -2]});
        }
        const end = at + length + 600;
        const frames = [];
        const times = [];
        let i = 0;
        while (at < end) {
            at += uneven ? UNEVEN[i++ % UNEVEN.length] : 16.7;
            a.setPose(pose, '3d');
            frames.push(where(a));
            times.push(at);
        }
        a.dispose();
        const tag = [kind, name, seated ? 'seated' : 'standing', uneven ? 'uneven' : '60fps'].join('/');
        Object.keys(frames[0]).forEach((joint) => {
            let reversals = 0;
            let peak = 0;
            let prev = null;
            for (let n = 1; n < frames.length; n++) {
                const d = frames[n][joint].clone().sub(frames[n - 1][joint]);
                if (prev && d.dot(prev) < 0 && d.length() > 0.00005 && prev.length() > 0.00005) {
                    reversals++;
                    if (reversals === 2) {
                        wrong.push(tag + ' ' + joint + ' reverses frame after frame');
                    }
                } else {
                    reversals = 0;
                }
                if (n >= 2) {
                    const v1 = d.clone().divideScalar((times[n] - times[n - 1]) / 1000);
                    const v0 = prev.clone().divideScalar((times[n - 1] - times[n - 2]) / 1000);
                    peak = Math.max(peak, v1.distanceTo(v0) / ((times[n] - times[n - 2]) / 2000));
                }
                prev = d;
            }
            if (peak > 600) {
                wrong.push(tag + ' ' + joint + ' ' + peak.toFixed(0) + ' m/s²');
            }
        });
        cases++;
    };
    try {
        Object.keys(MOTION.GESTURES).forEach((name) => {
            [false, true].forEach((seated) => {
                [false, true].forEach((uneven) => run('gesture', name, seated, uneven));
            });
        });
        SMOOTH_MOVES.forEach((name) => {
            [false, true].forEach((uneven) => run('move', name, false, uneven));
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, Object.keys(MOTION.GESTURES).length * 4 + SMOOTH_MOVES.length * 2);
    assert.equal(wrong.length, 0, wrong.length + ' wrong: ' + wrong.slice(0, 20).join(', '));
});

test('the floor never folds the legs: sit high, stand, sit low (the owner\'s kitchen), absurd floors and heads', () => {
    // The owner saw his feet in his face at the kitchen table, "sometimes": See yourself passed no floor, the kept own
    // avatar's floor estimate was still up on the landing where he had sat before, and it is never lowered while seated.
    // Here every order of a high and a low seat and a standing dance upstairs, with the floor passed and without, as See
    // yourself places (posed once, updated) and as a peer (posed every frame); then absurd floors and heads. Seated:
    // each knee at most 10 cm above its hip (a low seat's knees-up; the folded legs had them 36 cm up and the feet 72
    // cm over the hips), each ankle at least 20 cm under its hip and 10 cm under its knee, within 1.3 m of the seat.
    // Standing after a level change: the feet on that level's floor.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    const LOOK = {...DEFAULT_APPEARANCE, body: 'broad', outfit: 'police', hat: 'pirate', hands: 'glove', glasses: true};
    const wrong = [];
    let cases = 0;
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0, 'YXZ'));
    const head = (x, y, z) => ({h: [x, y, z, turn.x, turn.y, turn.z, turn.w], l: null, r: null});
    const frames = (a, ms, pose) => {
        const end = at + ms;
        while (at < end) {
            at += 16.7;
            if (pose) {
                a.setPose(pose, '3d');
            }
            a.update(at);
        }
    };
    // As See yourself places: the floor (or null), the seat (with its floor or not), the head, then frames.
    const sitAt = (a, seat, floor, every) => {
        a.setGround(floor);
        a.sit(floor === null ? {position: seat, yaw: Math.PI} : {position: seat, yaw: Math.PI, ground: floor});
        const pose = head(seat[0], seat[1] + 0.8, seat[2]);
        a.setPose(pose, '3d');
        frames(a, 3000, every ? pose : null);
    };
    const danceAt = (a, floor) => {
        a.stand();
        a.setGround(floor);
        frames(a, 2000, head(0, floor + 1.6, 0));
    };
    const legsSeated = (a, seat, tag) => {
        a.group.updateMatrixWorld(true);
        ['left', 'right'].forEach((side) => {
            const hip = W(a, side + 'hip');
            const knee = W(a, side + 'knee');
            const ankle = W(a, side + 'ankle');
            if (knee.y > hip.y + 0.1 || ankle.y > hip.y - 0.2 || ankle.y > knee.y - 0.1 || ankle.y < seat[1] - 1.3) {
                wrong.push(tag + ' ' + side + ': hip ' + hip.y.toFixed(2) + ' knee ' + knee.y.toFixed(2) + ' ankle ' + ankle.y.toFixed(2));
            }
        });
        cases++;
    };
    const HIGH = [2.95, 3.3, -4.2];
    const LOW = [-2.25, 0.47, 1.84];
    try {
        [false, true].forEach((every) => {
            [false, true].forEach((given) => {
                const floorOf = (seat) => (given ? (seat === HIGH ? 2.8 : 0) : null);
                const path = (every ? 'peer' : 'see yourself') + (given ? ', floor given' : ', no floor');
                // High then low (the owner's), and the reverse.
                [[HIGH, LOW], [LOW, HIGH]].forEach(([first, second]) => {
                    at = 1000;
                    const a = createAvatar(THREE, LOOK, {seed: 'self'});
                    sitAt(a, first, floorOf(first), every);
                    legsSeated(a, first, path + ' first seat');
                    at += 20000;
                    sitAt(a, second, floorOf(second), every);
                    legsSeated(a, second, path + ' ' + (second === LOW ? 'high then low' : 'low then high'));
                    a.dispose();
                });
                // A standing dance upstairs, then the low seat; a dance downstairs, then the high seat.
                [[2.8, LOW], [0, HIGH]].forEach(([level, seat]) => {
                    at = 1000;
                    const a = createAvatar(THREE, LOOK, {seed: 'self'});
                    danceAt(a, level);
                    sitAt(a, seat, floorOf(seat), every);
                    legsSeated(a, seat, path + ' dance at ' + level + ' then a seat');
                    a.dispose();
                });
            });
        });
        // Absurd values: a floor at or above the seat, far above, far below, not a number; a head under the seat and far
        // above it; given to sit() and to setGround().
        [0.47, 1.5, 3.3, 50, -40, NaN].forEach((floor) => {
            [-0.5, 0.8, 3].forEach((rise) => {
                [true, false].forEach((viaSit) => {
                    at = 1000;
                    const a = createAvatar(THREE, LOOK, {seed: 'absurd'});
                    a.setGround(viaSit ? null : floor);
                    a.sit({position: LOW, yaw: Math.PI, ground: viaSit ? floor : undefined});
                    a.setPose(head(LOW[0], LOW[1] + rise, LOW[2]), '3d');
                    frames(a, 2000, null);
                    legsSeated(a, LOW, 'floor ' + floor + (viaSit ? ' (sit)' : ' (setGround)') + ', head ' + rise + ' over the seat');
                    a.dispose();
                });
            });
        });
        // Standing again after a level change, with no floor given: the feet on the new level, not floating or sunk.
        [[3.3, 0], [0.47, 2.8]].forEach(([seatY, level]) => {
            [false, true].forEach((every) => {
                at = 1000;
                const a = createAvatar(THREE, LOOK, {seed: 'stand'});
                sitAt(a, [0, seatY, 0], null, every);
                a.stand();
                a.setGround(null);
                const pose = head(4, level + 1.6, 4);
                a.setPose(pose, '3d');
                frames(a, 2000, pose);
                a.group.updateMatrixWorld(true);
                ['left', 'right'].forEach((side) => {
                    const ankle = W(a, side + 'ankle');
                    if (Math.abs(ankle.y - level) > 0.2) {
                        wrong.push('stood up at ' + level + ' after a seat at ' + seatY + ': ' + side + ' ankle ' + ankle.y.toFixed(2));
                    }
                });
                cases++;
                a.dispose();
            });
        });
        // A peer who jumps down a level (a teleport, no floor given): standing on the new level within a second.
        at = 1000;
        const peer = createAvatar(THREE, LOOK, {seed: 'peer'});
        frames(peer, 2000, head(0, 2.8 + 1.6, 0));
        frames(peer, 1000, head(6, 1.6, 6));
        peer.group.updateMatrixWorld(true);
        ['left', 'right'].forEach((side) => {
            const ankle = W(peer, side + 'ankle');
            if (Math.abs(ankle.y) > 0.2) {
                wrong.push('peer down a level: ' + side + ' ankle ' + ankle.y.toFixed(2));
            }
        });
        cases++;
        peer.dispose();
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(cases, 2 * 2 * 6 + 36 + 4 + 1);
    assert.equal(wrong.length, 0, wrong.length + ' wrong: ' + wrong.slice(0, 15).join('; '));
});

test('the eyes: they lead a glance and take up what the head does not turn, rest now and then aside, never flicker', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const wrong = [];
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'eyes', mode: 'npc'});
        a.setIdle(true);
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        const run = (ms) => {
            const end = at + ms;
            const gazes = [];
            while (at < end) {
                at += 16.7;
                a.setPose(pose, '3d');
                a.update(at);
                gazes.push([at, a.getGaze()]);
            }
            return gazes;
        };
        // Still long enough for idle looking; then over a minute the eyes rest ahead and aside, and change seldom.
        run(3000);
        const idle = run(60000);
        const changes = idle.filter((g, k) => k && (g[1][0] !== idle[k - 1][1][0] || g[1][1] !== idle[k - 1][1][1]));
        const aside = idle.filter((g) => Math.abs(g[1][0]) >= 0.25).length / idle.length;
        assert.ok(aside > 0.05 && aside < 0.9, 'the eyes rest aside some of the time: ' + aside.toFixed(2));
        assert.ok(changes.length > 5, 'the eyes move: ' + changes.length + ' changes in a minute');
        // A redraw at most every EYE_FRAME_MS, and never back and forth: a change undone at the next change within 0.2 s.
        changes.forEach((g, k) => {
            if (k && g[0] - changes[k - 1][0] < 49) {
                wrong.push('redrawn ' + (g[0] - changes[k - 1][0]).toFixed(0) + ' ms apart');
            }
            if (k >= 2 && g[0] - changes[k - 2][0] < 200 && g[1][0] === changes[k - 2][1][0] && g[1][1] === changes[k - 2][1][1] &&
                    changes[k - 1][1][0] !== g[1][0]) {
                wrong.push('back and forth at ' + g[0].toFixed(0));
            }
        });
        // A glance far to the left (+X is the avatar's left when it faces -Z? measured from the head's turn): the eyes get
        // there within 0.2 s, before the head has turned, and stay turned to the end where the head stops at its limit.
        const head = () => new THREE.Euler().setFromQuaternion(a.group.getObjectByName('head').quaternion, 'YXZ').y;
        // From a moment the head is not looking round by itself (its looks go up to 0.65 rad aside since 2026-12-03).
        const clock = MOTION.idleClock(MOTION.seedOf('eyes'));
        for (let k = 0; k < 200 && Math.abs(MOTION.idleHead((at + clock.offset) * clock.rate, MOTION.seedOf('eyes')).yaw) > 0.08; k++) {
            run(100);
        }
        const before = head();
        a.setGlance([-3, 1.6, -1]);
        const lead = run(200);
        const turned = head() - before;
        const eye = lead[lead.length - 1][1][0];
        assert.ok(Math.abs(eye) >= 0.5, 'the eyes lead the glance: ' + eye);
        assert.ok(Math.abs(turned) < 0.5, 'the head is still turning: ' + turned.toFixed(2));
        const held = run(1500);
        const last = held[held.length - 1][1][0];
        assert.ok(Math.sign(last) === Math.sign(eye) && Math.abs(last) > 0.3, 'the eyes take up the rest: ' + last);
        // The head turned towards the point: + yaw to the left (-X); the gaze has the same sign as that turn.
        assert.ok(head() - before > 0.3 && eye > 0, 'head ' + (head() - before).toFixed(2) + ', eyes ' + eye);
        // In a headset, ahead.
        run(500);
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: [0.2, 1.1, -0.2, 0, 0, 0, 1], r: [-0.2, 1.1, -0.2, 0, 0, 0, 1]}, 'vr');
        a.update(at += 16.7);
        a.update(at += 60);
        assert.deepEqual(a.getGaze(), [0, 0]);
        a.dispose();
        // Not idling (the designer, See yourself): the eyes stay ahead.
        const own = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'self'});
        for (let i = 0; i < 600; i++) {
            at += 16.7;
            own.setPose(pose, '3d');
            own.update(at);
            if (own.getGaze()[0] || own.getGaze()[1]) {
                wrong.push('own avatar\'s eyes moved');
                break;
            }
        }
        own.dispose();
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(wrong.length, 0, wrong.slice(0, 10).join(', '));
});

/**
 * The party dances: hands on sleeves, outside the head, the hat and the body, on some of the costumes.
 *
 * The Macarena (shoulders, behind the head, hips, back pockets), the arm letters (over the head and the hat), the
 * chicken dance (armpits, claps) and the sprinkler (behind the head), held poses sampled on each costume with five
 * hats, on the three bodies in turn. A hand's middle (5 cm past its wrist along the hand) must be outside the head
 * (its radius), outside the hat's box (less 1.5 cm) and, at the torso's height, not inside the torso. The hand style
 * only changes the hand's mesh, not where it is (dressHands()), so each costume wears one, in turn: all of them are
 * worn.
 *
 * @param {number} from The first costume (of 'none' then WARDROBE.COSTUMES).
 * @param {number} to After the last.
 */
const partyDances = (from, to) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const RADIUS = {capsule: 0.18, slim: 0.145, broad: 0.225};
    const gap = (a, name) => {
        const cuff = a.group.getObjectByName(name + 'cuff');
        const holder = a.group.getObjectByName(name + 'hand').parent;
        const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(cuff.quaternion);
        const ends = [1, -1].map((k) => cuff.position.clone().addScaledVector(dir, k * cuff.scale.y / 2));
        const wrist = ends[0].distanceTo(holder.position) < ends[1].distanceTo(holder.position) ? ends[0] : ends[1];
        return wrist.distanceTo(holder.position.clone().addScaledVector(new THREE.Vector3(0, 0, 1)
            .applyQuaternion(holder.quaternion), 0.05));
    };
    // Held moments (ms) of each dance: every Macarena pose, each letter, the chicken's parts, the sprinkler's clicks.
    const beats = (from, beat, list) => list.map((k) => Math.round((from + (k + 0.9) * beat) * 1000));
    const MOMENTS = {
        macarena: beats(0.3, 0.34, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13]),
        letters: [600, 1300, 2000, 2700],
        chicken: beats(0.3, 0.3, [1, 5, 9, 12]),
        sprinkler: [900, 1300, 2300],
    };
    const wrong = [];
    let cases = 0;
    try {
        const bodies = ['capsule', 'slim', 'broad'];
        const handstyles = CHOICES.hands.filter((hands) => hands !== 'sphere' && hands !== 'mitten');
        ['none', ...WARDROBE.COSTUMES].slice(from, to).forEach((outfit, i) => {
            const o = from + i;
            [handstyles[o % handstyles.length]].forEach((hands) => {
                ['none', 'tophat', 'piratehat', 'fez', 'cowboy'].forEach((hat, h) => {
                    const body = bodies[(o + h) % 3];
                    at = 1000;
                    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit, hands: hands, hat: hat, body: body},
                        {seed: 'p'});
                    const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
                    Object.keys(MOMENTS).forEach((name) => {
                        // The clock only goes forwards: a second of standing between the dances.
                        at += 1000;
                        a.setPose(pose, '3d');
                        a.move(name);
                        const start = at;
                        MOMENTS[name].forEach((ms) => {
                            // Through the frames up to the moment (the hands follow frame by frame).
                            for (let k = at - start; k < ms; k += 50) {
                                at = start + k;
                                a.setPose(pose, '3d');
                            }
                            at = start + ms;
                            a.setPose(pose, '3d');
                            a.group.updateMatrixWorld(true);
                            const skull = a.group.getObjectByName('skull');
                            const centre = skull ? skull.getWorldPosition(new THREE.Vector3()) : null;
                            const hatobj = a.group.getObjectByName('hat');
                            const box = hatobj ? new THREE.Box3().setFromObject(hatobj).expandByScalar(-0.015) : null;
                            const torso = a.group.getObjectByName('torso').getWorldPosition(new THREE.Vector3());
                            ['left', 'right'].forEach((side) => {
                                const tag = name + '@' + ms + ' ' + outfit + '/' + hands + '/' + hat + '/' + body + ' ' + side;
                                const holder = a.group.getObjectByName(side + 'hand').parent;
                                const mid = holder.position.clone();
                                const g = gap(a, side);
                                if (!(g < 0.01)) {
                                    wrong.push(tag + ' wrist ' + g.toFixed(3));
                                }
                                if (centre && mid.distanceTo(centre) < 0.115) {
                                    wrong.push(tag + ' in the head ' + mid.distanceTo(centre).toFixed(3));
                                }
                                if (box && box.containsPoint(mid)) {
                                    wrong.push(tag + ' in the hat');
                                }
                                const flat = Math.hypot(mid.x - torso.x, mid.z - torso.z);
                                if (Math.abs(mid.y - torso.y) < 0.12 && flat < RADIUS[body] - 0.03) {
                                    wrong.push(tag + ' in the body ' + flat.toFixed(3));
                                }
                                cases++;
                            });
                        });
                    });
                    a.dispose();
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.ok(cases > 24 * 2 * 5 * (to - from) - 1, cases + ' cases');
    const tally = {};
    wrong.forEach((w) => {
        const key = w.split(' ')[0] + ' ' + w.split(' ').slice(3).join(' ').replace(/[0-9.]+$/, '');
        tally[key] = (tally[key] || 0) + 1;
    });
    assert.equal(wrong.length, 0, wrong.length + ' of ' + cases + ': ' + JSON.stringify(tally) + ' e.g. ' +
        wrong.slice(0, 6).join(', '));
};

nextPart();

test('the party dances: hands on sleeves, outside the head, the hat and the body: the first half of the costumes', () => {
    partyDances(0, 26);
});

nextPart();

test('the party dances: hands on sleeves, outside the head, the hat and the body: the second half of the costumes', () => {
    partyDances(26, WARDROBE.COSTUMES.length + 1);
});

nextPart();

test('the party dances: the Macarena ends facing the front where it began; each new dance moves arms and legs', () => {
    const body = {shoulder: [0.155, 0.28, 0], hipx: 0.085, head: [0, 0.52, 0], radius: 0.18, hat: null};
    const last = MOTION.moveFrame('macarena', MOTION.MOVES.macarena.duration - 300, body);
    assert.ok(Math.abs(Math.atan2(Math.sin(last.root.yaw), Math.cos(last.root.yaw))) < 1e-6, 'facing the front');
    assert.ok(Math.hypot(last.root.x, last.root.z) < 0.01, 'on the spot');
    // Four quarter turns: facing right, back, left on the way.
    const turns = [0.3 + 15.5 * 0.34, 0.3 + 16.5 * 0.34, 0.3 + 17.5 * 0.34]
        .map((s) => MOTION.moveFrame('macarena', s * 1000, body).root.yaw);
    assert.ok(turns[0] < -0.5 && turns[1] < turns[0] && turns[2] < turns[1], turns.join(' '));
    ['macarena', 'letters', 'chicken', 'zombie', 'sprinkler', 'charleston', 'cancan'].forEach((name) => {
        const d = MOTION.MOVES[name].duration;
        let hands = 0;
        let feet = 0;
        let prev = null;
        for (let ms = 0; ms <= d; ms += 40) {
            const f = MOTION.moveFrame(name, ms, body);
            if (prev) {
                f.hands.forEach((h, s) => {
                    if (h && prev.hands[s]) {
                        hands += Math.hypot(...h.wrist.map((v, i) => v - prev.hands[s].wrist[i]));
                    }
                });
                (f.feet || []).forEach((ft, s) => {
                    const pf = (prev.feet || [])[s];
                    if (ft && pf) {
                        feet += Math.hypot(ft.x - pf.x, ft.z - pf.z, ft.lift - pf.lift)
                            + Math.abs((ft.pitch || 0) - (pf.pitch || 0)) * 0.1;
                    }
                });
            }
            prev = f;
        }
        assert.ok(hands > 0.8, name + ' hands travel ' + hands.toFixed(2));
        assert.ok(feet > 0.15, name + ' feet travel ' + feet.toFixed(2));
    });
});

test('tattoos are gone: an old design, or a look from an older client, that names them loads without them', () => {
    const old = {schema: SCHEMA, color: 'red', tattoo1: 'anchor', tattoo1at: 'forearmleft', tattoo1size: 'large',
        tattoo1ink: 'navy', tattoo2: 'star', tattoo2at: 'cheekleft'};
    const clean = cleanAppearance(old);
    assert.equal(clean.color, 'red');
    assert.deepEqual(Object.keys(clean).filter((key) => /tattoo/.test(key)), []);
    assert.deepEqual(Object.keys(CHOICES).filter((key) => /tattoo/.test(key)), []);
    assert.deepEqual(parseAppearance(JSON.stringify(old)), clean);
    // It builds as the same design without the tattoo keys.
    const built = build(old);
    try {
        assert.equal(built.avatar.group.getObjectByName('tattoos'), undefined);
    } finally {
        built.avatar.dispose();
    }
});

/** The accessory meshes of an avatar: their triangles and draw calls. */
const accessoryCost = (avatar) => {
    let tris = 0;
    let draws = 0;
    avatar.group.traverse((child) => {
        if (child.isMesh && ['accessories', 'headaccessories', 'limbaccessories'].indexOf(child.name) >= 0) {
            tris += child.geometry.index.count / 3;
            draws++;
        }
    });
    return {tris, draws};
};

/** Pose an avatar standing for a few frames (the moving accessories are placed after the limbs). */
const poseFrames = (avatar, frames = 3) => {
    for (let i = 0; i < frames; i++) {
        avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    }
};

test('accessories: new keys default to none, an old design loads with none, values are lower-case letters', () => {
    const keys = Object.keys(ACC.APPEARANCE);
    assert.equal(keys.length, 10);
    keys.forEach((key) => {
        assert.equal(CHOICES[key].length, ACC.APPEARANCE[key].values.length, key);
        ACC.APPEARANCE[key].values.forEach((v) => assert.equal(/^[a-z]+$/.test(v), true, `${key} ${v}`));
    });
    const old = cleanAppearance({schema: SCHEMA, body: 'broad', hair: 'long'});
    ['neckwear', 'chest', 'earrings', 'hairflower', 'wristleft', 'wristright', 'ankleleft', 'ankleright'].forEach((key) =>
        assert.equal(old[key], 'none', key));
    assert.equal(old.metal, 'gold');
    assert.equal(old.fabric, 'accent');
    // Unknown values clean to the default.
    const odd = cleanAppearance({schema: SCHEMA, neckwear: 'Chain!', wristleft: 'rolex', metal: 'tin'});
    assert.equal(odd.neckwear === 'none' && odd.wristleft === 'none' && odd.metal === 'gold', true);
    // An old design builds no accessory mesh at all.
    const plain = createAvatar(THREE, old, {name: 'Old', seed: 'old'});
    poseFrames(plain);
    assert.equal(accessoryCost(plain).draws, 0);
    plain.dispose();
});

test('accessories: the pounamu and bone pendants are jewellery worn at the neck, a cord on the torso and a swinging part', () => {
    ['pounamu', 'bone'].forEach((value) => {
        assert.equal(CHOICES.neckwear.indexOf(value) >= 0, true, value);
        assert.equal(ACC.APPEARANCE.neckwear.groups[value], 'jewellery', value);
        assert.equal(cleanAppearance({schema: SCHEMA, neckwear: value}).neckwear, value);
        const avatar = createAvatar(THREE, design({neckwear: value}), {name: 'Pendant', seed: 'pendant'});
        poseFrames(avatar);
        assert.equal(accessoryCost(avatar).draws, 2, value);
        avatar.dispose();
    });
});

test('accessories: every item builds on every body, within its triangle budget, in one draw call per part', () => {
    const items = [];
    const add = (key, extra = {}) => ACC.APPEARANCE[key].values.filter((v) => v !== 'none').forEach((v) =>
        items.push(Object.assign({[key]: v}, extra)));
    add('neckwear');
    add('chest');
    add('earrings');
    add('hairflower');
    add('wristleft');
    add('ankleleft', {outfit: 'summer'});
    assert.equal(items.length >= 30, true, `${items.length} items`);
    ['capsule', 'slim', 'broad'].forEach((body) => items.forEach((item) => {
        const avatar = createAvatar(THREE, design(Object.assign({body: body, ears: true, hair: 'short'}, item)),
            {name: 'Item', seed: 'item'});
        poseFrames(avatar);
        const cost = accessoryCost(avatar);
        const label = `${body} ${JSON.stringify(item)}: ${cost.tris} triangles, ${cost.draws} draw calls`;
        assert.equal(cost.tris > 0 && cost.tris <= ACC.ITEM_TRIANGLES_MAX, true, label);
        // A pendant, medallion, medal or badge swings: its chain on the torso, the hanging part with the limbs.
        assert.equal(cost.draws <= (item.neckwear ? 2 : 1), true, label);
        // Every moving vertex is placed (finite, near the avatar).
        const moving = avatar.group.getObjectByName('limbaccessories');
        if (moving) {
            const a = moving.geometry.attributes.position.array;
            let ok = true;
            for (let i = 0; i < a.length; i++) {
                ok = ok && Number.isFinite(a[i]) && Math.abs(a[i]) < 2.5;
            }
            assert.equal(ok, true, label);
        }
        avatar.dispose();
    }));
});

test('accessories: the most dressed avatar stays within 6000 triangles and 3 draw calls', () => {
    const heavy = {outfit: 'summer', neckwear: 'medallion', chest: 'flower', earrings: 'bighoops', hairflower: 'daisy',
        wristleft: 'cuff', wristright: 'beads', ankleleft: 'beads', ankleright: 'bells', ears: true};
    ['capsule', 'slim', 'broad'].forEach((body) => {
        const avatar = createAvatar(THREE, design(Object.assign({body: body}, heavy)), {name: 'Heavy', seed: 'heavy'});
        poseFrames(avatar);
        const cost = accessoryCost(avatar);
        assert.equal(cost.tris <= ACC.TRIANGLES_MAX && cost.draws === 3, true, `${body}: ${cost.tris} triangles, ${cost.draws}`);
        avatar.dispose();
    });
});

test('accessories: the costume, hat, hair and hand rules hide what they cover', () => {
    const hidden = (look) => ACC.hiddenSlots(design(look), hairCoversEars);
    // A tie takes the place of the suit's own; a spacesuit's ring covers the neck, ties too.
    assert.equal(hidden({outfit: 'suit'}).includes('tie'), false);
    assert.equal(hidden({outfit: 'astronaut'}).includes('tie'), true);
    assert.equal(hidden({outfit: 'suit'}).includes('neck'), false);
    assert.equal(hidden({outfit: 'astronaut'}).includes('wrists'), true);
    assert.equal(hidden({outfit: 'none'}).includes('ankles'), true);
    assert.equal(hidden({outfit: 'summer'}).includes('ankles'), false);
    assert.equal(hidden({hat: 'hijab'}).includes('ears') && hidden({hat: 'hijab'}).includes('flower'), true);
    assert.equal(hidden({hair: 'long'}).includes('ears'), true);
    assert.equal(hidden({hands: 'glove'}).includes('wrists'), true);
    // Every costume named in the rules exists.
    Object.keys(ACC.COSTUME_HIDES).concat(ACC.ANKLES_SHOW, Object.keys(ACC.COSTUME_TIES)).forEach((id) =>
        assert.equal(WARDROBE.COSTUMES.includes(id), true, id));
    // A scarf under a spacesuit is not built; a necktie on a suit is (in place of its own), and a chain.
    const suit = createAvatar(THREE, design({outfit: 'astronaut', neckwear: 'scarf'}), {name: 'Suit', seed: 's'});
    assert.equal(accessoryCost(suit).draws, 0);
    suit.setAppearance(design({outfit: 'suit', neckwear: 'necktie'}), '');
    poseFrames(suit);
    assert.equal(accessoryCost(suit).draws, 1);
    suit.setAppearance(design({outfit: 'suit', neckwear: 'chain'}), '');
    poseFrames(suit);
    assert.equal(accessoryCost(suit).draws, 1);
    suit.dispose();
});

test('accessories: a model costume hides them all; they come back when it is taken off', async() => {
    const loader = standInLoader();
    const avatar = await dressed({outfit: 'suit-test', neckwear: 'pearls', wristleft: 'watch', earrings: 'hoops', ears: true},
        {outfit: URLS.suit}, {loader});
    poseFrames(avatar);
    let shown = 0;
    avatar.group.traverse((child) => {
        if (child.isMesh && ['accessories', 'headaccessories', 'limbaccessories'].indexOf(child.name) >= 0 && child.visible) {
            shown++;
        }
    });
    assert.equal(shown, 0);
    avatar.setAppearance(design({neckwear: 'pearls', wristleft: 'watch', earrings: 'hoops', ears: true}), '', {});
    poseFrames(avatar);
    let back = 0;
    avatar.group.traverse((child) => {
        if (child.isMesh && ['accessories', 'headaccessories', 'limbaccessories'].indexOf(child.name) >= 0 && child.visible) {
            back++;
        }
    });
    assert.equal(back, 3);
    avatar.dispose();
});

test('accessories: bracelets and anklets ride the joints through a walk, and nothing is made per frame', () => {
    const avatar = createAvatar(THREE, design({outfit: 'summer', wristleft: 'bangle', ankleright: 'chain'}),
        {name: 'Walker', seed: 'w'});
    const realnow = globalThis.performance.now;
    let at = 1000;
    let x = 0;
    let worst = 0;
    let newest = 0;
    try {
        for (let i = 0; i < 240; i++) {
            at += 16.7;
            x += 1.3 * 0.0167;
            globalThis.performance.now = () => at;
            avatar.setPose({h: [x, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            const moving = avatar.group.getObjectByName('limbaccessories');
            if (i === 10) {
                newest = moving.geometry.id;
            }
            // The bangle (the left wrist's item comes first: 22 rings of 6 vertices) is centred on the forearm's cuff.
            const a = moving.geometry.attributes.position.array;
            let cx = 0;
            let cy = 0;
            let cz = 0;
            const n = 22 * 6;
            for (let v = 0; v < n; v++) {
                cx += a[v * 3] / n;
                cy += a[v * 3 + 1] / n;
                cz += a[v * 3 + 2] / n;
            }
            const cuff = avatar.group.getObjectByName('leftcuff').position;
            if (i > 10) {
                assert.equal(moving.geometry.id, newest);
            }
            worst = Math.max(worst, Math.hypot(cx - cuff.x, cy - cuff.y, cz - cuff.z));
        }
        assert.equal(worst < 0.01, true, `the bangle strayed ${worst.toFixed(4)} m from the wrist`);
    } finally {
        globalThis.performance.now = realnow;
        avatar.dispose();
    }
});

/**
 * Half the width of the widest drawn mouth (m), computed: avatarface MOUTH_SPECS teeth w 23 px times avatarmodel
 * FEATURE.mouth 1.4, at FACE_WIDTH 192 px for SCREEN_WIDTH 0.15 m, is 0.025 m; with half its line, 0.026 m.
 */
const MOUTH_HALF_WIDTH = 0.026;

test('every moustache sits between the nose base and the mouth line, on every head shape, layout and face style', () => {
    // The owner's bug (2026-11-28): after the face rebalance the moustaches sat on the mouth. Measured on the
    // facial hair's red vertices (a red beard, so the skin it fades into does not count; the face screen carries no
    // facial hair, so only the drawn face is measured):
    // across the nose's width the top stays under the nose base; across the mouth's width the bottom stays
    // above the mouth line's top (half a millimetre allowed). Beside the mouth a moustache's ends may come down round
    // its corners into a beard (MAVR Moodle, faces round 2, 2026-12-03): they are not on the mouth.
    const wrong = [];
    const heads = CHOICES.head;
    const layouts = CHOICES.facelayout;
    [['drawn', layouts]].forEach(([face, list]) => {
        heads.forEach((head) => {
            list.forEach((layout) => {
                ['moustache', 'pencil', 'chevron', 'handlebar', 'walrus', 'horseshoe', 'goatee', 'full'].forEach((beard) => {
                    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, face: face, head: head, facelayout: layout, beard: beard,
                        beardcolor: 'red', hair: 'short'}, {seed: 'm'});
                    a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                    const mesh = a.group.getObjectByName('beardface');
                    const pos = mesh.geometry.attributes.position;
                    const col = mesh.geometry.attributes.color;
                    let top = -Infinity;
                    let bottom = Infinity;
                    for (let i = 0; i < pos.count; i++) {
                        const y = pos.getY(i);
                        if (!(col.getX(i) > 0.15 && col.getY(i) < 0.45 * col.getX(i)) || y > -0.02) {
                            continue;
                        }
                        if (Math.abs(pos.getX(i)) < MOUTH_HALF_WIDTH) {
                            bottom = Math.min(bottom, y);
                        }
                        if (Math.abs(pos.getX(i)) < 0.025) {
                            top = Math.max(top, y);
                        }
                    }
                    // This face's mouth: under a moustache it keeps its lower place (faceLayout(), 2026-12-15).
                    const h = faceHeights({head: head, facelayout: layout, beard: beard});
                    if (!(top <= h.NOSE_Y - 0.0075 && bottom >= h.MOUTH_Y + 0.0025 - 0.0005)) {
                        wrong.push([face, head, layout, beard].join('/'));
                    }
                    a.dispose();
                });
            });
        });
    });
    assert.equal(wrong.length, 0, wrong.slice(0, 10).join(', '));
});

test('flying: the lean follows the flight along the body, banks sideways, and is clamped', () => {
    // Facing -Z (yaw 0): flying forwards leans the top forwards, as far as FLY.leanmax; backwards a little back.
    assert.ok(Math.abs(flightLean(0, -2, 0).lean - 2 * FLY.leanper) < 1e-9);
    assert.equal(flightLean(0, -20, 0).lean, FLY.leanmax);
    assert.equal(flightLean(0, 20, 0).lean, -FLY.leanback);
    assert.ok(flightLean(0, 0, 0).lean === 0);
    // Turned half round (facing +Z), the same room velocity is backwards.
    assert.equal(flightLean(0, -20, Math.PI).lean, -FLY.leanback);
    // Sideways to the right (+X facing -Z) banks the top to the right (rotation.z negative), clamped.
    assert.ok(flightLean(2, 0, 0).bank < 0);
    assert.equal(flightLean(-50, 0, 0).bank, FLY.bankmax);
    assert.ok(flightLean(NaN, undefined, 0).lean === 0);
    // The legs: each ankle below and behind its hip, nearer the middle, within the leg's length.
    [0, 1].forEach((side) => {
        const hip = [side ? 0.09 : -0.09, -0.3, 0];
        const ankle = flyingAnkle(hip, side);
        assert.ok(ankle[1] < hip[1] - 0.6 && ankle[2] > hip[2] + 0.1, JSON.stringify(ankle));
        assert.ok(Math.abs(ankle[0]) < Math.abs(hip[0]));
        assert.ok(Math.hypot(ankle[1] - hip[1], ankle[2] - hip[2]) <= LEG.thigh + LEG.shin);
        assert.ok(FLY_LEGS.trail[side] > 0);
    });
});

test('flying: no steps, the legs trail together, the body leans, the shadow lies on the floor far below; seated or in a move nothing', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    // Facing -Z (identity), flying forwards along -Z at 5 m/s (the flying speed), 6 m up over a floor at 0.
    const pose = (x, y, z) => ({h: [x, y, z, 0, 0, 0, 1], l: null, r: null});
    // Where the flier is along z (carried on from one call to the next: a jump back would be a teleport).
    let z = 0;
    const fly = (a, ms, speed, y = 6) => {
        const end = at + ms;
        while (at < end) {
            at += 16.7;
            z -= speed * 0.0167;
            a.setPose(pose(0, y, z), '3d');
            a.update(at);
        }
        a.group.updateMatrixWorld(true);
        return z;
    };
    const legs = (a) => ['left', 'right'].map((side) => ({hip: W(a, side + 'hip'), ankle: W(a, side + 'ankle')}));
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'flier'});
        a.setGround(0);
        a.setFlying(true);
        assert.equal(a.isFlying(), true);
        fly(a, 2000, 5);
        const first = legs(a);
        first.forEach(({hip, ankle}) => {
            // Behind (+Z) and below the hip, nowhere near the floor 6 m down.
            assert.ok(ankle.z > hip.z + 0.15, 'trailing ' + ankle.z.toFixed(2) + ' ' + hip.z.toFixed(2));
            assert.ok(ankle.y < hip.y && ankle.y > 3, 'hanging ' + ankle.y.toFixed(2));
        });
        // Together: the ankles closer than the hips.
        assert.ok(Math.abs(first[0].ankle.x - first[1].ankle.x) < Math.abs(first[0].hip.x - first[1].hip.x));
        // Leaning into the flight: the hips behind the head (the head is at z of the pose; the body pivots under it).
        const headz = a.group.getObjectByName('shadow').getWorldPosition(new THREE.Vector3()).z;
        const hipz = (first[0].hip.z + first[1].hip.z) / 2;
        assert.ok(hipz - headz > 0.15, 'lean ' + (hipz - headz).toFixed(2));
        // No walk: over a further second the ankles keep their place under the body (a gait would swing them).
        const spread = [];
        for (let i = 0; i < 30; i++) {
            fly(a, 33, 5);
            const l = legs(a);
            spread.push(l[0].ankle.z - l[0].hip.z);
        }
        assert.ok(Math.max(...spread) - Math.min(...spread) < 0.02, 'steps ' + spread.map((v) => v.toFixed(3)).join(' '));
        // The shadow on the floor given, fainter than on foot.
        const shadow = a.group.getObjectByName('shadow');
        assert.ok(shadow.visible && Math.abs(shadow.getWorldPosition(new THREE.Vector3()).y - 0.01) < 1e-6);
        assert.ok(shadow.material.opacity < 0.32);
        // No floor given while flying: no shadow.
        a.setGround(null);
        fly(a, 100, 5);
        assert.equal(shadow.visible, false);
        // Landing: on foot again over about FLY.blend, the feet on the floor.
        a.setGround(0);
        a.setFlying(false);
        fly(a, 1500, 0, 1.6);
        legs(a).forEach(({ankle}) => assert.ok(Math.abs(ankle.y - LEG.ankle) < 0.03, 'landed ' + ankle.y.toFixed(3)));
        assert.equal(shadow.visible, true);
        // Seated: setFlying changes nothing.
        const b = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'sitter'});
        const c = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'sitter'});
        [b, c].forEach((x) => {
            x.setGround(0);
            x.sit({position: [0, 0.47, 0], yaw: 0, ground: 0});
        });
        b.setFlying(true);
        [b, c].forEach((x) => {
            for (let i = 0; i < 60; i++) {
                at += 16.7;
                x.setPose(pose(0, 1.27, 0), '3d');
                x.update(at);
            }
            x.group.updateMatrixWorld(true);
        });
        legs(b).forEach((l, i) => assert.ok(l.ankle.distanceTo(legs(c)[i].ankle) < 1e-6, 'seated flier'));
        // A move playing: no flight while it plays (the same legs as a twin not told to fly).
        const d = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'dancer'});
        const e = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'dancer'});
        const start = at;
        [d, e].forEach((x) => {
            at = start;
            x.setGround(0);
            x.setPose(pose(0, 1.6, 0), '3d');
            x.update(at);
            x.move(x.moves()[0]);
            if (x === d) {
                x.setFlying(true);
            }
            for (let i = 0; i < 20; i++) {
                at += 16.7;
                x.setPose(pose(0, 1.6, 0), '3d');
                x.update(at);
            }
            x.group.updateMatrixWorld(true);
        });
        legs(d).forEach((l, i) => assert.ok(l.ankle.distanceTo(legs(e)[i].ankle) < 1e-6, 'dancer flew'));
        [a, b, c, d, e].forEach((x) => x.dispose());
    } finally {
        globalThis.performance.now = real;
    }
});

test('holding seated at a table: the hand reaches things 0.4 to 0.7 m ahead; out of reach the arm points, never stretches or snaps', () => {
    // holdWrist: in reach, the wrist HOLD.back short of the point; out of reach, at the arm's length along the line.
    const near = holdWrist([0, 0, 0], [0, 0, -0.4], 0.5);
    assert.ok(near.reached && Math.abs(near.wrist[2] + 0.4 - HOLD.back) < 1e-9);
    const far = holdWrist([0, 0, 0], [0, -3, -4], 0.5);
    assert.ok(!far.reached && Math.abs(Math.hypot(...far.wrist) - 0.5 * HOLD.reach) < 1e-9);
    assert.ok(Math.abs(far.aim[1] + 0.6) < 1e-9 && Math.abs(far.aim[2] + 0.8) < 1e-9);
    assert.deepEqual(holdWrist([1, 1, 1], [1, 1, 1], 0.5).aim, [0, 0, -1]);

    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const W = (a, n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    // The hand's holder (the hand's own place; its mesh is inside it).
    const H = (a) => a.group.getObjectByName('righthand').parent.getWorldPosition(new THREE.Vector3());
    // Seated facing -Z on a chair (seat top 0.47), a table top at 0.75 in front.
    const pose = {h: [0, 1.27, 0.05, 0, 0, 0, 1], l: null, r: null};
    const frames = (a, n, each) => {
        for (let i = 0; i < n; i++) {
            at += 16.7;
            if (each) {
                each(i);
            }
            a.setPose(pose, '3d');
            a.update(at);
        }
        a.group.updateMatrixWorld(true);
    };
    const reach = armReach();
    const wrong = [];
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'table'});
        a.setGround(0);
        a.sit({position: [0, 0.47, 0.1], yaw: 0, ground: 0});
        frames(a, 90);
        [0.4, 0.5, 0.6, 0.7].forEach((ahead) => {
            const thing = [0.12, 0.8, 0.05 - ahead];
            a.setHolding([null, thing]);
            frames(a, 30);
            const hand = H(a);
            const shoulder = W(a, 'rightshoulder');
            const gap = hand.distanceTo(new THREE.Vector3(...thing));
            const arm = W(a, 'rightelbow').distanceTo(shoulder);
            // The hand at the thing (within 12 cm: the hand's own size) or, past the arm's length, as near as it goes.
            if (shoulder.distanceTo(new THREE.Vector3(...thing)) < reach * HOLD.reach && gap > 0.12) {
                wrong.push(ahead + ' m: hand ' + gap.toFixed(3) + ' m off');
            }
            if (!(arm > 0.2 && arm < 0.3)) {
                wrong.push(ahead + ' m: upper arm ' + arm.toFixed(3));
            }
        });
        // Out of reach, slid away across the table and beyond: every frame the wrist within the arm's length of the
        // shoulder (no stretch) and the hand moving at most 3 cm a frame (no snap).
        let last = H(a);
        frames(a, 120, (i) => {
            a.setHolding([null, [0.12, 0.8, 0.05 - 0.5 - i * 0.02]]);
            a.group.updateMatrixWorld(true);
            const hand = H(a);
            if (i > 30 && hand.distanceTo(last) > 0.03) {
                wrong.push('snapped going ' + hand.distanceTo(last).toFixed(3) + ' at ' + i);
            }
            last = hand;
        });
        frames(a, 120, (i) => {
            a.setHolding([null, [0.12, 0.8, -2.85 + i * 0.02]]);
            a.group.updateMatrixWorld(true);
            const hand = H(a);
            // The hand is beyond the wrist by its own wrist offset (under 10 cm).
            const span = hand.distanceTo(W(a, 'rightshoulder'));
            if (span > reach + 0.1) {
                wrong.push('stretched ' + span.toFixed(3));
            }
            if (hand.distanceTo(last) > 0.03) {
                wrong.push('snapped ' + hand.distanceTo(last).toFixed(3) + ' at ' + i);
            }
            last = hand;
        });
        // Let go: back on the lap; a setFlying or a stand later leaves nothing behind.
        a.setHolding([null, null]);
        frames(a, 30);
        assert.ok(H(a).y < 0.75, 'back on the lap ' + H(a).y.toFixed(2));
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(wrong.length, 0, wrong.slice(0, 10).join(', '));
});

test('holding in See yourself: posed once and only updated, the hands reach for held objects, both for a wide one, and let go', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const room = new THREE.Group();
    room.position.set(5, 0, -3);
    const H = (a, side) => a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());
    const frames = (a, n) => {
        for (let i = 0; i < n; i++) {
            at += 16.7;
            a.update(at);
        }
        a.group.updateMatrixWorld(true);
    };
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'self'});
        room.add(a.group);
        a.setGround(0);
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        frames(a, 30);
        const resting = H(a, 'right');
        // A cup held in front and a little to the right (room coordinates; the room is moved in the world).
        const cup = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.08));
        cup.position.set(0.15, 1.15, -0.45);
        room.add(cup);
        a.setHeldObjects([{key: 'cup', object: cup}]);
        frames(a, 30);
        const want = cup.getWorldPosition(new THREE.Vector3());
        assert.ok(H(a, 'right').distanceTo(want) < 0.12, 'reached ' + H(a, 'right').distanceTo(want).toFixed(3));
        // It moves: the hand follows it, read every frame.
        cup.position.set(0.25, 1.0, -0.4);
        frames(a, 20);
        assert.ok(H(a, 'right').distanceTo(cup.getWorldPosition(new THREE.Vector3())) < 0.12, 'followed');
        // Taken out of the room: let go.
        room.remove(cup);
        frames(a, 30);
        assert.ok(H(a, 'right').distanceTo(resting) < 0.08, 'let go when removed');
        // A wide board: both hands on its sides; [] lets go.
        const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.3));
        board.position.set(0, 1.05, -0.45);
        room.add(board);
        a.setHeldObjects([{key: 'board', object: board}]);
        frames(a, 30);
        assert.ok(H(a, 'left').x < 5 - 0.15 && H(a, 'right').x > 5 + 0.15, 'both hands');
        a.setHeldObjects([]);
        frames(a, 30);
        assert.ok(H(a, 'right').distanceTo(resting) < 0.08, 'let go on []');
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('smoother limbs: one swept mesh per arm and leg, the joints rounded, the wrist bending into the hand', () => {
    // The owner (2026-12-03): "make them a bit smoother, especially at joints ... the wrist joint in particular is
    // particularly bad". The arms and legs were tubes and balls; each is now one mesh swept along the bones.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'smooth'});
        // A hand out in front, bent up at the wrist (the back of the hand towards the face).
        const up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.0);
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: [0.2, 1.2, -0.45, up.x, up.y, up.z, up.w]};
        for (let i = 0; i < 60; i++) {
            at += 16.7;
            a.setPose(pose, 'vr');
        }
        a.group.updateMatrixWorld(true);
        ['leftarm', 'rightarm', 'leftleg', 'rightleg'].forEach((name) => {
            const mesh = a.group.getObjectByName(name);
            assert.ok(mesh && mesh.isMesh, name);
            // Parts in the same material are drawn together: the plain clothes need at most three draws per limb.
            assert.ok(mesh.geometry.groups.length >= 1 && mesh.geometry.groups.length <= 3, `${name}: ${mesh.geometry.groups.length}`);
            const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
            assert.ok(box.getSize(new THREE.Vector3()).length() > 0.4, `${name} is placed`);
            assert.ok(mesh.geometry.boundingSphere.containsPoint(box.getCenter(new THREE.Vector3())), `${name}: its bounds follow it`);
        });
        // The old joints are still there to follow (not drawn).
        ['leftshoulder', 'rightelbow', 'rightcuff', 'leftknee', 'rightankle'].forEach((name) => {
            const o = a.group.getObjectByName(name);
            assert.ok(o && !o.isMesh, name);
        });
        // The wrist ends inside the palm: its last open ring is within 2 cm of the hand's own wrist end.
        const arm = a.group.getObjectByName('rightarm');
        const holder = a.group.getObjectByName('righthand').parent;
        const end = HANDS.handWristEnd('natural');
        const inside = new THREE.Vector3(0, end.y, end.z).applyQuaternion(holder.quaternion).add(holder.position);
        const pos = arm.geometry.getAttribute('position');
        // The rings: one per part boundary; the last but one is the hand ring, the last closes the end.
        const rings = ARM_PARTS.length + 1;
        const sides = pos.count / rings;
        const ring = new THREE.Vector3();
        for (let k = 0; k < sides - 1; k++) {
            ring.add(new THREE.Vector3().fromBufferAttribute(pos, (rings - 2) * sides + k));
        }
        ring.divideScalar(sides - 1);
        assert.ok(ring.distanceTo(inside) < 0.02, 'wrist into the palm ' + ring.distanceTo(inside).toFixed(3));
        // The hand's material on the wrist.
        const hand = a.group.getObjectByName('righthand');
        assert.equal(arm.material[5], Array.isArray(hand.material) ? hand.material[0] : hand.material);
        // Far from the camera: the plainer meshes, and back near.
        const far = new THREE.PerspectiveCamera();
        far.position.set(0, 1.5, 30);
        far.updateMatrixWorld(true);
        arm.onBeforeRender(null, null, far);
        hand.onBeforeRender(null, null, far);
        at += 16.7;
        a.setPose(pose, 'vr');
        assert.equal(arm.geometry.getAttribute('position').count, rings * (LIMB_SIDES.far + 1), 'the far arm has fewer sides');
        assert.equal(hand.geometry, handGeometry(THREE, 'natural', 1, true), 'the far hand');
        far.position.set(0, 1.5, 1);
        far.updateMatrixWorld(true);
        arm.onBeforeRender(null, null, far);
        hand.onBeforeRender(null, null, far);
        at += 16.7;
        a.setPose(pose, 'vr');
        assert.equal(arm.geometry.getAttribute('position').count, rings * (LIMB_SIDES.near + 1), 'near again');
        assert.equal(hand.geometry, handGeometry(THREE, 'natural', 1), 'the near hand');
        // A costume's parts keep their own materials on the swept arm.
        a.setAppearance({...DEFAULT_APPEARANCE, outfit: 'police'});
        at += 16.7;
        a.setPose(pose, 'vr');
        const police = a.group.getObjectByName('rightarm');
        assert.ok(police.material.length === 6 && police.geometry.groups.length >= 1);
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

/**
 * A hand's wrist angles: the forearm (elbow to wrist) in the hand's own frame, as degrees of flex (towards the palm,
 * + ) or extension (-), and of sideways bend.
 *
 * @param {Object} a The avatar.
 * @param {string} side 'left' or 'right'.
 * @returns {Object} {flex, side}
 */
const wristAngles = (a, side) => {
    const holder = a.group.getObjectByName(side + 'hand').parent;
    const elbow = a.group.getObjectByName(side + 'elbow').position;
    const wrist = new THREE.Vector3(0, 0, 0.05).applyQuaternion(holder.quaternion).add(holder.position);
    const f = wrist.clone().sub(elbow).normalize().applyQuaternion(holder.quaternion.clone().invert());
    return {flex: Math.atan2(f.y, -f.z) * 180 / Math.PI, side: Math.atan2(f.x, -f.z) * 180 / Math.PI};
};

test('wrist limits: dances keep the wrist within 70° of bend and 30° sideways; a tracked hand is left alone', () => {
    // MAVR (2026-12-03, round 2): "if any frame goes past about 70° flex or extension, or 30° sideways, clamp generated
    // poses (never a tracked headset hand)". The robot dance folded the hand right back (180°) before.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        ['robot', 'charleston', 'letters', 'macarena'].forEach((name) => {
            at = 1000;
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'wrist'});
            const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
            a.setGround(0);
            a.setPose(pose, '3d');
            const length = a.move(name);
            assert.ok(length > 0, name);
            for (let t = 0; t <= length; t += 33) {
                at = 1000 + t;
                a.setPose(pose, '3d');
                ['left', 'right'].forEach((side) => {
                    const w = wristAngles(a, side);
                    assert.ok(Math.abs(w.flex) <= 71, `${name} ${side} @${t}: bend ${w.flex.toFixed(0)}`);
                    assert.ok(Math.abs(w.side) <= 31, `${name} ${side} @${t}: sideways ${w.side.toFixed(0)}`);
                });
            }
            a.dispose();
        });
        // A headset's hand bent far back stays where the controller puts it.
        at = 1000;
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'tracked'});
        const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.9);
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: [0.2, 1.2, -0.45, back.x, back.y, back.z, back.w]};
        for (let i = 0; i < 60; i++) {
            at += 16.7;
            a.setPose(pose, 'vr');
        }
        a.group.updateMatrixWorld(true);
        assert.ok(Math.abs(wristAngles(a, 'right').flex) > 80, 'tracked: ' + wristAngles(a, 'right').flex.toFixed(0));
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('shoulder lift: the collar bone rises only with the upper arm raised', () => {
    const up = [0, 1, 0];
    const shoulder = [0.2, 1.4, 0];
    assert.equal(shoulderLift(shoulder, [0.22, 1.12, 0], up), 0, 'arm down');
    assert.equal(shoulderLift(shoulder, [0.48, 1.4, 0], up), 0, 'arm level');
    assert.equal(shoulderLift(shoulder, [0.2, 1.68, 0], up), 1, 'arm straight up');
    const half = shoulderLift(shoulder, [0.4, 1.6, 0], up);
    assert.ok(half > 0 && half < 1, 'part way: ' + half);
    assert.equal(shoulderLift(shoulder, shoulder, up), 0, 'no length');
});

test('fingers during a wave: spread while it plays, relaxed after', () => {
    // MAVR (2026-12-03, round 2): fingers "spread on a wave"; a fourth morph target, spread.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        assert.equal(HAND_SHAPES.spread, 3);
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'spread'});
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        a.setPose(pose, '3d');
        const length = a.move('wave');
        assert.ok(length > 0);
        let most = 0;
        for (let t = 0; t <= length; t += 33) {
            at = 1000 + t;
            a.setPose(pose, '3d');
            const hand = a.group.getObjectByName('righthand');
            most = Math.max(most, hand.morphTargetInfluences[HAND_SHAPES.spread]);
        }
        assert.ok(most > 0.3, 'spread while waving: ' + most.toFixed(2));
        for (let t = 0; t < 3000; t += 33) {
            at += 33;
            a.setPose(pose, '3d');
        }
        const after = a.group.getObjectByName('righthand').morphTargetInfluences[HAND_SHAPES.spread];
        assert.ok(after < 0.05, 'relaxed after: ' + after.toFixed(2));
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('shoulders: each arm grows out of a root inside the torso, so no end of it shows, in every pose', () => {
    // MAVR (2026-12-03, round 3): "one continuous surface from chest to upper arm in every pose ... I cannot find where the
    // arm starts". The arm's first rings (its root) lie inside the torso standing, with a hand raised, and seated.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const shape = {radius: 0.18, length: 0.34};
    try {
        const cases = [['standing', () => null], ['raised', (a) => a.raiseHand(true, {side: 'right'})],
            ['seated', (a) => a.sit({position: [0, 0.46, 0], yaw: 0})]];
        cases.forEach(([name, setup]) => {
            at = 1000;
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, body: 'capsule'}, {seed: 'root'});
            const pose = {h: [0, name === 'seated' ? 1.28 : 1.6, 0, 0, 0, 0, 1], l: null, r: null};
            a.setGround(0);
            a.setPose(pose, '3d');
            setup(a);
            for (let i = 0; i < 90; i++) {
                at += 16.7;
                a.setPose(pose, '3d');
            }
            a.group.updateMatrixWorld(true);
            const torso = a.group.getObjectByName('torso');
            ['leftarm', 'rightarm'].forEach((arm) => {
                const mesh = a.group.getObjectByName(arm);
                const pos = mesh.geometry.getAttribute('position');
                const sides = pos.count / (ARM_PARTS.length + 1);
                // The first two rings: the closed end and the root.
                for (let v = 0; v < sides * 2; v++) {
                    const p = torso.worldToLocal(new THREE.Vector3().fromBufferAttribute(pos, v).applyMatrix4(mesh.matrixWorld));
                    const r = torsoRadiusAt(shape, p.y);
                    const g = r > 0 ? Math.hypot(p.x / r, p.z / (r * TORSO_DEPTH)) : Infinity;
                    assert.ok(g < 1, `${name} ${arm} vertex ${v}: ${g.toFixed(2)} of the torso's radius`);
                }
            });
            a.dispose();
        });
    } finally {
        globalThis.performance.now = real;
    }
});

test('a hanging arm\'s shoulder bend follows the shoulder\'s slope down, with no shelf standing on it', () => {
    // MAVR (2026-12-03, round 4): seated, arms forward, "a sharp triangular point sticks up and out of the shoulder line"
    // where the arm root meets the torso's top. The bend stood up to 3 cm over the shoulder joint as a flat shelf.
    const arm = (elbow, wrist) => armRings({shoulder: [0.2, 1.4, 0], elbow: elbow, wrist: wrist, thick: 1, stretch: 1,
        forward: [0, 0, 1], inward: [-1, 0, 0], up: [0, 1, 0], hand: null});
    const hanging = arm([0.21, 1.12, 0.02], [0.22, 0.87, 0.05]);
    const raised = arm([0.24, 1.68, 0], [0.26, 1.94, 0]);
    // The rings round the bend: after the closed end and the root.
    const bend = (rings) => rings.slice(2, 5);
    const over = Math.max(...bend(hanging).map((r) => r.c[1] + Math.max(r.rx, r.ry))) - 1.4;
    assert.ok(over < 0.02, `the bend's top ${(over * 100).toFixed(1)} cm over the shoulder joint`);
    // Only as the arm hangs: raised, the bend keeps its height (and the shoulder its round top).
    bend(raised).forEach((r, i) => assert.ok(r.c[1] > bend(hanging)[i].c[1], `ring ${i + 2} lowered only when hanging`));
});

test('seated, a resting hand lies on the thigh, palm down, the fingers forwards', () => {
    // MAVR (2026-12-03, round 3): "A resting hand lies on the thigh or the table edge, palm down, fingers relaxed".
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'lap'});
        a.setGround(0);
        a.sit({position: [0, 0.46, 0], yaw: 0});
        const pose = {h: [0, 1.28, 0, 0, 0, 0, 1], l: null, r: null};
        for (let i = 0; i < 90; i++) {
            at += 16.7;
            a.setPose(pose, '3d');
        }
        a.group.updateMatrixWorld(true);
        ['left', 'right'].forEach((side) => {
            const holder = a.group.getObjectByName(side + 'hand').parent;
            const back = new THREE.Vector3(0, 1, 0).applyQuaternion(holder.quaternion);
            const fingers = new THREE.Vector3(0, 0, -1).applyQuaternion(holder.quaternion);
            assert.ok(back.y > 0.85, `${side}: the back of the hand up (${back.y.toFixed(2)})`);
            assert.ok(Math.abs(fingers.y) < 0.3, `${side}: the fingers along the thigh (${fingers.y.toFixed(2)})`);
            assert.ok(holder.position.y > 0.5 && holder.position.y < 0.75, `${side}: on the lap (${holder.position.y.toFixed(2)})`);
        });
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('the palm as a surface: the arm\'s wrist and the fingers take its shading where they meet it', () => {
    const out = [0, 0, 0];
    const natural = HANDS.palmSurface('natural');
    assert.ok(natural(0, 0.016 + 0.0195 - 0.002, 0.04, out) > 0.9, 'at the back of the hand: nearly all of it');
    assert.equal(natural(0, 0.016, 0.01, out), 0, 'deep inside (not seen): none');
    assert.ok(Math.abs(Math.hypot(...out) - 1) < 1e-6, 'a unit normal');
    assert.equal(natural(0, 0.08, 0.01, out), 0, 'well above the back of the hand: none');
    assert.equal(natural(0, 0.016, 0.2, out), 0, 'beyond the wrist: none');
    assert.ok(natural(0, 0.016 + 0.0195 + 0.002, 0.04, out) > 0, 'just outside the back: some');
    assert.ok(out[1] > 0.9, 'the back of the hand faces up');
    assert.equal(HANDS.palmSurface('robot'), null);
});

test('holding: the thing lies in the closed fingers, not at the fingertips', () => {
    // MAVR (2026-12-03): the hand stopped 9 cm short of a thin rod and read as pointing.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'rod'});
        a.setGround(0);
        a.sit({position: [0, 0.47, 0.1], yaw: 0, ground: 0});
        const pose = {h: [0, 1.27, 0.05, 0, 0, 0, 1], l: null, r: null};
        const rod = [0.14, 0.8, -0.3];
        a.setHolding([null, rod]);
        for (let i = 0; i < 60; i++) {
            at += 16.7;
            a.setPose(pose, '3d');
        }
        a.group.updateMatrixWorld(true);
        const holder = a.group.getObjectByName('righthand').parent;
        const grip = new THREE.Vector3(...HOLD.palm).applyQuaternion(holder.quaternion).add(holder.position);
        assert.ok(grip.distanceTo(new THREE.Vector3(...rod)) < 0.02, 'in the fingers ' + grip.distanceTo(new THREE.Vector3(...rod)).toFixed(3));
        // The fingers point on and down over it (not up, not straight at it from the shoulder).
        const fingers = new THREE.Vector3(0, 0, -1).applyQuaternion(holder.quaternion);
        assert.ok(fingers.y < -0.3 && fingers.z < 0, 'over the thing ' + fingers.toArray().map((v) => v.toFixed(2)));
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('seated at ease: people sit in different ways, keep one a while and ease into the next; a table adds its own', () => {
    // Owner (2026-12-03): "It should look a little bit more relaxed ... more organic, not just rigid".
    const names = ['ana', 'ben', 'chie', 'dev', 'emi', 'farid', 'gus', 'hana'];
    const ways = new Set(names.map((n) => MOTION.seatPostureAt(MOTION.seedOf(n), 5000, false, false).to.name));
    assert.ok(ways.size >= 3, 'eight people on a bench sit in at least three ways: ' + [...ways].join(', '));
    names.forEach((n) => {
        const seed = MOTION.seedOf(n);
        // Without a table, never a hand on it; still (no idle life) always the same one.
        for (let t = 0; t < 600000; t += 997) {
            const p = MOTION.seatPostureAt(seed, t, false, false);
            assert.ok(!p.from.table && !p.to.table, n + ': no table way without a table');
            assert.ok(p.k >= 0 && p.k <= 1);
        }
        const still = MOTION.seatPostureAt(seed, 1000, false, true).to;
        assert.equal(MOTION.seatPostureAt(seed, 500000, false, true).to, still, n + ': kept without idle life');
        // A change takes seconds, eased at both ends; the way held at least 35 s.
        let changes = 0;
        let last = MOTION.seatPostureAt(seed, 0, true, false).to;
        let lastat = 0;
        for (let t = 0; t < 400000; t += 250) {
            const p = MOTION.seatPostureAt(seed, t, true, false);
            if (p.to !== last) {
                assert.ok(t - lastat >= 35000 || lastat === 0, n + ': held ' + (t - lastat) + ' ms');
                assert.ok(p.k < 0.05, n + ': a change starts gently');
                changes++;
                last = p.to;
                lastat = t;
            }
        }
        assert.ok(changes >= 4, n + ': changes now and then (' + changes + ')');
    });
    const tables = names.filter((n) => MOTION.seatPostureAt(MOTION.seedOf(n), 5000, true, false).to.table).length;
    assert.ok(tables >= 3, 'at a table, a hand on it is common: ' + tables + ' of 8');
});

test('seated at ease: the chest turns a little after the head, the legs keep the seat; a hand rests on the table top', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        // A person whose way of sitting at this moment has a hand on the table.
        const name = Array.from({length: 400}, (v, i) => 'tb' + i).find((n) => {
            const seed = MOTION.seedOf(n);
            const c = MOTION.idleClock(seed);
            const p = MOTION.seatPostureAt(seed, (2500 + c.offset) * c.rate, true, false);
            return p.k === 1 && p.to.name === 'table';
        });
        assert.ok(name, 'someone sits with a hand on the table');
        const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: name});
        a.setIdle(true);
        a.setGround(0);
        a.sit({position: [0, 0.46, 0], yaw: 0, table: {top: 0.74, near: 0.3}});
        // Looking 60° to the left.
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3);
        const pose = {h: [0, 1.26, 0, q.x, q.y, q.z, q.w], l: null, r: null};
        while (at < 2500) {
            at += 16.7;
            a.setPose(pose, '3d');
        }
        a.group.updateMatrixWorld(true);
        const right = a.group.getObjectByName('righthand').parent.position;
        assert.ok(Math.abs(right.y - 0.76) < 0.03, 'the right hand lies on the table top (' + right.y.toFixed(3) + ')');
        assert.ok(right.z < -0.3, 'beyond its near edge (' + right.z.toFixed(2) + ')');
        const left = a.group.getObjectByName('lefthand').parent.position;
        assert.ok(left.y > 0.5 && left.y < 0.72, 'the left hand on the lap (' + left.y.toFixed(2) + ')');
        const torso = a.group.getObjectByName('body');
        const chest = torso ? torso.rotation.y : NaN;
        assert.ok(chest > 0.15 && chest <= 0.33, 'the chest turns after the head, a little (' + chest.toFixed(2) + ')');
        a.dispose();
        // Leaning back: the top of the back stays under the head, the hips slide forwards (no stretched neck).
        const b = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'ana'});
        b.setGround(0);
        b.sit({position: [0, 0.46, 0], yaw: 0});
        const front = {h: [0, 1.26, 0, 0, 0, 0, 1], l: null, r: null};
        for (let i = 0; i < 60; i++) {
            at += 16.7;
            b.setPose(front, '3d');
        }
        const sat = b.group.getObjectByName('body');
        assert.ok(sat && sat.position.y < 0.9, 'still seated (' + (sat ? sat.position.y.toFixed(2) : '?') + ')');
        b.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});

test('seated at ease, round 2: the ways fit the seat, and differ in the trunk, the legs and the feet', () => {
    // MAVR Moodle (2026-12-03): "Everyone is still bolt upright and square ... Legs and feet barely vary".
    const names = Array.from({length: 40}, (v, i) => 'w' + i);
    const seen = (place) => new Set(names.flatMap((n) => [0, 90000, 180000, 270000].map((t) =>
        MOTION.seatPostureAt(MOTION.seedOf(n), t, place, false).to.name)));
    const plain = seen({});
    assert.ok(!plain.has('back') && !plain.has('hip') && !plain.has('table'), 'no backrest, wide seat or table: ' + [...plain]);
    assert.ok(seen({back: true}).has('back'), 'with a backrest, leaning back');
    assert.ok(seen({wide: true}).has('hip'), 'on a wide seat, a hand on it');
    assert.ok(plain.size >= 5, 'at least five ways on a plain seat: ' + [...plain]);
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const measure = (way) => {
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE}, {seed: 'r2'});
            a.setGround(0);
            a.sit({position: [0, 0.46, 0], yaw: 0, ground: 0, back: true, wide: true, way: way,
                table: {top: 0.74, near: 0.3}});
            const pose = {h: [0, 1.26, 0, 0, 0, 0, 1], l: null, r: null};
            for (let i = 0; i < 120; i++) {
                at += 16.7;
                a.setPose(pose, '3d');
            }
            a.group.updateMatrixWorld(true);
            const W = (n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
            const hand = (sd) => a.group.getObjectByName(sd + 'hand').parent.getWorldPosition(new THREE.Vector3());
            const out = {ls: W('leftshoulder'), rs: W('rightshoulder'), lh: W('lefthip'), rh: W('righthip'),
                lk: W('leftknee'), rk: W('rightknee'), la: W('leftankle'), ra: W('rightankle'), lhand: hand('left'),
                rhand: hand('right')};
            // The trunk's lean: the shoulders' middle ahead (-z) of the hips' middle, over the trunk's height.
            const top = out.ls.clone().add(out.rs).multiplyScalar(0.5);
            const bottom = out.lh.clone().add(out.rh).multiplyScalar(0.5);
            out.lean = Math.atan2(bottom.z - top.z, top.y - bottom.y);
            a.dispose();
            return out;
        };
        const m = {};
        MOTION.SEAT_POSTURES.forEach((p) => {
            m[p.name] = measure(p.name);
        });
        assert.ok(m.back.lean < m.settled.lean - 0.2, 'leaning back: ' + m.back.lean.toFixed(2) + ' against ' +
            m.settled.lean.toFixed(2));
        assert.ok(m.forearms.lean > m.settled.lean + 0.15, 'leaning forwards: ' + m.forearms.lean.toFixed(2));
        // Weight on one hip: that shoulder lower, and the hand beside it on the seat (palm down on the seat's top).
        assert.ok(m.hip.rs.y < m.hip.ls.y - 0.02, 'one shoulder lower: ' + (m.hip.ls.y - m.hip.rs.y).toFixed(3));
        assert.ok(Math.abs(m.hip.rhand.y - 0.46) < 0.04 && m.hip.rhand.x > m.hip.rh.x + 0.1,
            'a hand on the seat beside the hip: ' + m.hip.rhand.toArray().map((v) => v.toFixed(2)));
        // A leg stretched out, a foot tucked back, crossed ankles.
        assert.ok(m.stretch.ra.z < m.stretch.la.z - 0.3, 'one leg stretched out: ' + (m.stretch.la.z - m.stretch.ra.z).toFixed(2));
        assert.ok(m.together.la.z > m.together.lk.z + 0.05, 'a foot tucked back behind its knee: ' +
            (m.together.la.z - m.together.lk.z).toFixed(2));
        // Facing -Z the right is +X: the left ankle over on the right of the middle, against the right one.
        assert.ok(m.knee.la.x > (m.knee.lh.x + m.knee.rh.x) / 2 + 0.02 && Math.abs(m.knee.la.x - m.knee.ra.x) < 0.08,
            'the ankles crossed: ' + m.knee.la.x.toFixed(2) + ', ' + m.knee.ra.x.toFixed(2));
        assert.ok(m.forearms.rk.x - m.forearms.lk.x > m.together.rk.x - m.together.lk.x + 0.05, 'the knees wide apart: ' +
            (m.forearms.rk.x - m.forearms.lk.x).toFixed(2) + ' against ' + (m.together.rk.x - m.together.lk.x).toFixed(2));
        // Both hands on the table top.
        ['lhand', 'rhand'].forEach((k) => assert.ok(Math.abs(m.tableboth[k].y - 0.76) < 0.03 && m.tableboth[k].z < -0.3,
            'tableboth: ' + k + ' on the table ' + m.tableboth[k].toArray().map((v) => v.toFixed(2))));
    } finally {
        globalThis.performance.now = real;
    }
});

test('seated at ease, round 2: a skirt, a robe or a long coat spans the knees in every way of sitting', () => {
    // MAVR Moodle (2026-12-03): the dress split between the knees once the feet were set forwards.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const wrong = [];
    try {
        ['dress', 'skirt', 'qipao', 'sari', 'yukata', 'wizard', 'detective', 'wintercoat'].forEach((outfit) => {
            MOTION.SEAT_POSTURES.filter((p) => !p.table).forEach((p) => {
                const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit}, {seed: 'cl'});
                a.setGround(0);
                a.sit({position: [0, 0.46, 0], yaw: 0, ground: 0, back: true, wide: true, way: p.name});
                const pose = {h: [0, 1.26, 0, 0, 0, 0, 1], l: null, r: null};
                for (let i = 0; i < 90; i++) {
                    at += 16.7;
                    a.setPose(pose, '3d');
                }
                a.group.updateMatrixWorld(true);
                const W = (n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
                const lk = W('leftknee');
                const rk = W('rightknee');
                const knees = (lk.y + rk.y) / 2;
                const cloth = a.group.getObjectByName('costumecloth');
                if (!cloth) {
                    return;
                }
                // From in front, between the knees and over each: the cloth comes first, never a leg.
                [(lk.x + rk.x) / 2, lk.x, rk.x].forEach((x) => {
                    const ray = new THREE.Raycaster(new THREE.Vector3(x, knees + 0.02, -2), new THREE.Vector3(0, 0, 1));
                    const hits = ray.intersectObject(a.group, true).filter((h) => h.object.visible && h.object.isMesh &&
                        h.object.name !== 'label' && h.object.name !== 'ring');
                    if (hits.length && hits[0].object.name !== 'costumecloth' && !/hand|finger|thumb/.test(hits[0].object.name)) {
                        wrong.push(outfit + '/' + p.name + ' at x ' + x.toFixed(2) + ': ' + hits[0].object.name);
                    }
                });
                a.dispose();
            });
        });
        assert.deepEqual(wrong, []);
    } finally {
        globalThis.performance.now = real;
    }
});

test('seated at ease, round 2: watching themselves, a person changes how they sit within seconds and moves a little', () => {
    // MAVR Moodle (2026-12-03): "In See yourself, shorten the first hold ... and add small in-posture moves".
    const seed = MOTION.seedOf('self');
    const open = 50000;
    const first = MOTION.seatPostureAt(seed, open, {table: true}, false, open).to;
    assert.ok(first.table, 'at a table, first a way with a hand on it');
    let changed = null;
    for (let t = open; t < open + 30000 && changed === null; t += 100) {
        if (MOTION.seatPostureAt(seed, t, {table: true}, false, open).to !== first) {
            changed = t - open;
        }
    }
    assert.ok(changed !== null && changed >= 8000 && changed <= 12000, 'the first change after ' + changed + ' ms');
    let moved = 0;
    for (let t = open; t < open + 8000; t += 50) {
        const s = MOTION.seatSettleAt(seed, t);
        moved = Math.max(moved, s.lift, Math.abs(s.tilt) * 0.5, s.tap * 0.05);
    }
    assert.ok(moved >= 0.02, 'something moves within 8 s: ' + moved.toFixed(3));
    // Not watching themselves: the long holds, as before.
    assert.equal(MOTION.seatPostureAt(seed, open + 12000, {table: true}, false).to,
        MOTION.seatPostureAt(seed, open, {table: true}, false).to);
});

nextPart();

test('the neck always shows, closed inside the head, bending with it, on every body, head turn and way of sitting', () => {
    // MAVR Moodle (2026-12-04), the owner: "the rendering of necks is weird AF. It even disappeaars sometimes."
    // avatarbody neckBender(): the foot is NECK.overlap (3 cm) inside the top of the body, the top 0.55 head radii down
    // (and 0.06 back) inside the head, closed. The open tube of before showed its rim, and through it the room, when
    // the trunk leaned. What shows: avatarmodel NECK (5.8 cm, under the head as drawn: DESIGNED_HEAD), less NECK_GIVE
    // (1.2 cm) seated, less the trunk's breathing and sway: MAVR's minimums (round 2), 5 cm standing and 3.5 seated.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const turns = [[0, 0, 0], [-0.6, 0, 0], [-1.1, 0, 0], [0.5, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 0.35],
        [-0.5, 0.8, -0.3]];
    const places = [null, ...MOTION.SEAT_POSTURES.map((p) => p.name)];
    let checked = 0;
    try {
        ['capsule', 'slim', 'broad'].forEach((body) => {
            places.forEach((way) => {
                turns.forEach(([pitch, yaw, roll]) => {
                    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, body: body}, {seed: 'neck'});
                    a.setGround(0);
                    if (way) {
                        a.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0, back: true, wide: true, way: way,
                            table: {top: 0.75, near: 0.3}});
                    }
                    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, Math.PI + yaw, roll, 'YXZ'));
                    const pose = {h: [0, way ? 1.25 : 1.6, 0, q.x, q.y, q.z, q.w], l: null, r: null};
                    for (let i = 0; i < 90; i++) {
                        at += 16.7;
                        a.setPose(pose, '3d');
                    }
                    a.group.updateMatrixWorld(true);
                    const label = `${body}, ${way || 'standing'}, turn ${pitch}/${yaw}/${roll}`;
                    const neck = a.group.getObjectByName('neck');
                    const head = a.group.getObjectByName('head');
                    const centre = head.getWorldPosition(new THREE.Vector3());
                    const radius = 0.12 * head.getWorldScale(new THREE.Vector3()).x;
                    assert.ok(neck.visible, `${label}: the neck is drawn`);
                    assert.ok(!neck.material.transparent && neck.material.opacity === 1, `${label}: opaque`);
                    // The top ring and its cap are inside the head, clear of its surface (even when NECK.aside takes
                    // the top back towards the foot): no rim, no gap.
                    const pos = neck.geometry.attributes.position;
                    const rings = pos.count - 1;
                    const sides = 18;
                    const v = new THREE.Vector3();
                    for (let k = rings - sides; k <= rings; k++) {
                        v.fromBufferAttribute(pos, k).applyMatrix4(neck.matrixWorld);
                        assert.ok(v.distanceTo(centre) < radius * 0.92, `${label}: the top of the neck is inside the head ` +
                            `(${v.distanceTo(centre).toFixed(3)} of ${radius.toFixed(3)} m)`);
                    }
                    // Along its middle, past the 3 cm inside the body: the stretch outside the head (in steps of 2 mm).
                    const point = [0, 0, 0];
                    let shown = 0;
                    for (let d = 0.03; d < neck.userData.length; d += 0.002) {
                        neck.userData.at(d, point, [0, 0, 0]);
                        v.set(point[0], point[1], point[2]).applyMatrix4(neck.matrixWorld);
                        shown += v.distanceTo(centre) > radius ? 0.002 : 0;
                    }
                    const least = way ? 0.035 : 0.05;
                    assert.ok(shown >= least, `${label}: ${shown.toFixed(3)} m of neck between the body and the head`);
                    // A slim body's neck is not a peg: at its middle ring, at least 0.92 of the capsule's 5.6 cm radius.
                    const ring = Math.floor((rings / sides) / 2) * sides;
                    let across = 0;
                    for (let i = 0; i < sides / 2; i++) {
                        const p0 = new THREE.Vector3().fromBufferAttribute(pos, ring + i);
                        const p1 = new THREE.Vector3().fromBufferAttribute(pos, ring + i + sides / 2);
                        across = Math.max(across, p0.distanceTo(p1));
                    }
                    assert.ok(across / 2 >= 0.056 * neckThickness(0.145) - 1e-4, `${label}: neck radius ${across / 2}`);
                    checked++;
                    a.dispose();
                });
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
    assert.equal(checked, 3 * 10 * 8);
});

test('seated, the neck shows in every way of sitting: the head never sinks into the shoulders', () => {
    // MAVR Moodle (2026-12-03): "Necks vanish when the trunk slumps or leans ... Keep some neck in every way of sitting."
    // A seated camera gives the head low (1.25 m over the floor); standing, the head is 0.237 m over the shoulders.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        MOTION.SEAT_POSTURES.forEach((p) => {
            ['capsule', 'broad'].forEach((body) => {
                const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, body: body}, {seed: 'neck'});
                a.setGround(0);
                a.sit({position: [0, 0.45, 0], yaw: Math.PI, ground: 0, back: true, wide: true, way: p.name,
                    table: {top: 0.75, near: 0.3}});
                const pose = {h: [0, 1.25, 0, 0, 1, 0, 0], l: null, r: null};
                for (let i = 0; i < 200; i++) {
                    at += 16.7;
                    a.setPose(pose, '3d');
                }
                a.group.updateMatrixWorld(true);
                const W = (n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3());
                const shoulders = W('leftshoulder').add(W('rightshoulder')).multiplyScalar(0.5);
                const over = W('head').y - shoulders.y;
                assert.ok(over > 0.19, `${p.name}, ${body}: the head ${over.toFixed(3)} m over the shoulders`);
                a.dispose();
            });
        });
    } finally {
        globalThis.performance.now = real;
    }
});

test('faces: the drawn face is lit as the head is, and a beard on the chin drops with the open mouth', () => {
    const lit = createAvatar(THREE, {...DEFAULT_APPEARANCE, face: 'drawn', picture: false, beard: 'goatee'}, {seed: 'f'});
    const screen = lit.group.getObjectByName('facescreen');
    assert.ok(screen.material.isMeshStandardMaterial, 'the drawn face takes the room\'s light: ' + screen.material.type);
    const chin = lit.group.getObjectByName('beardlower') || lit.group.getObjectByName('beardface');
    assert.ok(chin && chin.morphTargetInfluences && chin.morphTargetInfluences.length, 'the beard has a jaw');
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        lit.setSpeaking(1);
        const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
        let most = 0;
        // The face is animated as it is drawn (onBeforeRender); no renderer here.
        for (let i = 0; i < 120; i++) {
            at += 16.7;
            lit.setPose(pose, '3d');
            screen.onBeforeRender();
            most = Math.max(most, chin.morphTargetInfluences[0]);
        }
        assert.ok(most > 0.3, 'talking, the chin goes down: ' + most.toFixed(2));
        lit.setSpeaking(0);
        for (let i = 0; i < 120; i++) {
            at += 16.7;
            lit.setPose(pose, '3d');
            screen.onBeforeRender();
        }
        assert.ok(chin.morphTargetInfluences[0] < 0.05, 'quiet, it closes: ' + chin.morphTargetInfluences[0].toFixed(2));
    } finally {
        globalThis.performance.now = real;
        lit.dispose();
    }
});

test('faces round 2: a full beard grows higher up the cheek than a boxed one, and a moustache alone has body', () => {
    // MAVR Moodle (2026-12-03): "Boxed and full are nearly the same picture ... give the moustache-only style some body".
    const top = (beard) => {
        const {avatar} = build(design({beard, face: 'drawn', skin: 'light'}));
        const box = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('beardlower')));
        avatar.dispose();
        return box.max.y;
    };
    const full = top('full');
    const boxed = top('boxed');
    assert.ok(full > boxed + 0.003, `full ${full.toFixed(4)} against boxed ${boxed.toFixed(4)}`);
    const {avatar} = build(design({beard: 'moustache', face: 'drawn'}));
    const size = new THREE.Box3().setFromPoints(headVertices(avatar, avatar.group.getObjectByName('beardface')))
        .getSize(new THREE.Vector3());
    assert.ok(size.y >= 0.008, 'the moustache is ' + size.y.toFixed(4) + ' m tall');
    avatar.dispose();
});

test('the phone fidget: seated only, never in audience seating, with a phone in the hand only while it is out', () => {
    // Owner (2026-12-04): "Add to the fidgeting of sitting characters the avatar checking their phone. The checking their
    // phone behaviour should not happen when the avatar is seated in a lecture hall/theatre etc."
    const names = (ctx) => {
        const seen = new Set();
        for (let k = 0; k < 60; k++) {
            const seed = MOTION.seedOf('ph-' + k);
            for (let t = 0; t < 600000; t += 500) {
                const f = MOTION.fidgetAt(seed, t, ctx);
                if (f) {
                    seen.add(f.name);
                }
            }
        }
        return seen;
    };
    assert.ok(names({seated: true}).has('phone'), 'seated in an ordinary seat, someone checks their phone');
    assert.ok(!names({seated: true, audience: true}).has('phone'), 'audience seating: no phone');
    assert.ok(!names({seated: false}).has('phone'), 'standing: no phone');
    assert.ok(names({seated: true, audience: true}).has('ankles'), 'audience seating keeps the other seated fidgets');

    // Through the avatar: seated with audience: true the phone never shows; in an ordinary seat it shows while the
    // fidget has it out, in the right hand, and is hidden again after.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const shown = (audience) => {
            let count = 0;
            let frames = 0;
            for (let k = 0; k < 6 && !count; k++) {
                const a = createAvatar(THREE, DEFAULT_APPEARANCE, {seed: 'ph-' + k});
                a.setIdle(true);
                a.sit({position: [0, 0.45, 0], yaw: 0, audience: audience});
                const phone = a.group.getObjectByName('phone');
                assert.ok(phone && phone.parent.name === 'righthandholder', 'the phone is in the right hand');
                for (at = 1000; at < 241000; at += 100) {
                    a.setPose({h: [0, 1.2, 0, 0, 1, 0, 0], l: null, r: null}, '3d');
                    a.update(at);
                    frames++;
                    count += phone.visible && phone.parent.visible ? 1 : 0;
                }
                a.dispose();
            }
            return {count, frames};
        };
        const ordinary = shown(false);
        assert.ok(ordinary.count > 20, 'the phone showed in ' + ordinary.count + ' of ' + ordinary.frames + ' frames');
        const audience = shown(true);
        assert.equal(audience.count, 0, 'audience seating: the phone showed in ' + audience.count + ' frames');
    } finally {
        globalThis.performance.now = real;
    }
});

nextPart();

/**
 * The fob watch test's frames: an avatar of each of six seeds seated for four minutes, counting the frames the phone,
 * the watch and its chain show.
 *
 * @param {string} outfit The costume.
 * @param {boolean} audience Whether the seat is in audience seating.
 * @returns {Object} {phone, watch, chain} (frames)
 */
const fobShown = (outfit, audience) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const count = {phone: 0, watch: 0, chain: 0};
    try {
        for (let k = 0; k < 6; k++) {
            const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, outfit: outfit}, {seed: 'ph-' + k});
            a.setIdle(true);
            a.sit({position: [0, 0.45, 0], yaw: 0, audience: audience});
            const phone = a.group.getObjectByName('phone');
            const watch = a.group.getObjectByName('watch');
            const chain = a.group.getObjectByName('watchchain');
            assert.ok(watch && watch.parent.name === 'righthandholder', 'the watch is in the right hand');
            for (at = 1000; at < 241000; at += 100) {
                a.setPose({h: [0, 1.2, 0, 0, 1, 0, 0], l: null, r: null}, '3d');
                a.update(at);
                count.phone += phone.visible && phone.parent.visible ? 1 : 0;
                count.watch += watch.visible && watch.parent.visible ? 1 : 0;
                count.chain += chain.visible ? 1 : 0;
                if (chain.visible) {
                    const pos = chain.geometry.attributes.position;
                    assert.ok(Number.isFinite(pos.getX(0)) && Number.isFinite(pos.getY(pos.count - 1)),
                        'the chain is laid');
                }
            }
            a.dispose();
        }
    } finally {
        globalThis.performance.now = real;
    }
    return count;
};

test('the fob watch: in a tailcoat the phone fidget takes out a pocket watch, never the phone; in audience seating neither',
    () => {
    // Owner (2026-12-04): "If the avatar is wearing the coat tails costume, swap out the mobile phone for a pocket watch
    // (fob wwatch)."
    // The motion alone: the same slot, the watch at chest height in front, the head bowed, and a shorter look.
    const body = {head: [0, 0.52, 0], radius: 0.16, hipx: 0.085};
    let phoneout = 0;
    let watchout = 0;
    for (let t = 0; t < MOTION.FIDGETS.phone.duration; t += 50) {
        const phone = MOTION.fidgetFrame('phone', t, body);
        const watch = MOTION.fidgetFrame('phone', t, {...body, prop: 'watch'});
        assert.equal(phone.watch, 0, 'no watch in the phone check');
        assert.equal(watch.phone, 0, 'no phone in the watch check');
        phoneout += phone.phone ? 1 : 0;
        watchout += watch.watch ? 1 : 0;
        if (t === 2500) {
            const wrist = watch.hands[1].wrist;
            assert.ok(watch.head.pitch < -0.4, 'the head bowed to read it: ' + watch.head.pitch);
            assert.ok(wrist[1] > 0.05 && wrist[1] > phone.hands[1].wrist[1] && wrist[2] < -0.2,
                'held up in front of the chest, higher than the phone: ' + wrist);
        }
    }
    assert.ok(watchout > 20 && watchout < phoneout, 'a shorter look than the phone: ' + watchout + ' < ' + phoneout);

    // Through the avatar, seated, the same seeds: in a tailcoat the watch and its chain show and never the phone; in
    // audience seating neither (the other costumes: the next test).
    const tails = fobShown('tailcoat', false);
    assert.ok(tails.watch > 20, 'tailcoat: the watch showed in ' + tails.watch + ' frames');
    assert.equal(tails.phone, 0, 'tailcoat: never the phone');
    assert.equal(tails.chain, tails.watch, 'the chain shows with the watch');
    const audience = fobShown('tailcoat', true);
    assert.equal(audience.phone + audience.watch + audience.chain, 0, 'audience seating: neither');
});

nextPart();

test('the fob watch: in anything but a tailcoat the phone fidget takes out the phone, never the watch', () => {
    ['none', 'suit', 'waiter'].forEach((outfit) => {
        const other = fobShown(outfit, false);
        assert.ok(other.phone > 20, outfit + ': the phone showed in ' + other.phone + ' frames');
        assert.equal(other.watch + other.chain, 0, outfit + ': never the watch');
    });
});
