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
 * Lightning in the room editor: which things and stations of a room draw it (the scene key strikes, room_strikes.php and the
 * runtime's strikes.js). The inspector marks a thing or a station; places a room brings that name a part of its model or a bare
 * point are kept as they are, and rules and tasks offer all of them by name.
 *
 * @module     mod_vrroom/editor_strikes-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object} The limits of room_strikes.php. */
export const STRIKES = Object.freeze({places: 24, id: 57, often: 10});

/** @var {string} The colour of a glow that names none. */
const GLOW = '#dfe9ff';

/** @var {string[]} The words of the fields. */
export const STRIKE_STRINGS = ['editorstrike', 'editorstrike_help', 'editorstrikeglow', 'editorstrikeoften', 'editorstrikerule',
    'editorstrikestays'];

/**
 * The places of a room that draw lightning.
 *
 * @param {Object|null} scene The room.
 * @returns {Object[]}
 */
export const strikesOf = (scene) => (scene && scene.strikes && Array.isArray(scene.strikes.places) ? scene.strikes.places : [])
    .filter((place) => place && typeof place.id === 'string');

/**
 * What a place is called.
 *
 * @param {Object} scene The room.
 * @param {Object} place The place.
 * @returns {string}
 */
const nameOf = (scene, place) => {
    const thing = place.thing ? ['interactables', 'props', 'zones'].flatMap((key) => (Array.isArray(scene[key]) ? scene[key] : []))
        .find((one) => one && one.id === place.thing) : null;
    return String(place.name || (thing && thing.name) || place.id);
};

/**
 * The places as choices of a rule.
 *
 * @param {Object} scene The room.
 * @returns {Object[]} [{value, label}]
 */
export const strikeOptions = (scene) => strikesOf(scene).map((place) => ({value: place.id, label: nameOf(scene, place)}));

/**
 * The strikes as what a task or rule waits for.
 *
 * @param {Object} scene The room.
 * @param {string} words "{$a}: struck by lightning"
 * @returns {Object[]} [{value, label}]
 */
export const strikeTargets = (scene, words) => strikesOf(scene).map((place) => ({value: `${place.id}-Struck`,
    label: words.replace('{$a}', () => nameOf(scene, place))}));

/**
 * The fields of a thing or station that may draw lightning.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @param {Object} str STRIKE_STRINGS.
 * @param {Function} field The inspector's (id, label, path, type, extra).
 * @returns {Object[]}
 */
export const strikeFields = (scene, object, str, field) => {
    const place = strikesOf(scene).find((one) => one.thing === object.id);
    const at = (key, label, extra) => field(`strike-${key}`, label, `strike.${key}`, 'strike', extra);
    const fields = [at('on', str.editorstrike, {ischeckbox: true, checked: !!place, help: str.editorstrike_help})];
    return place ? fields.concat([
        at('often', str.editorstrikeoften, {isnumber: true, value: String(place.often || 1), step: '1', min: '1',
            max: String(STRIKES.often)}),
        at('glow', str.editorstrikeglow, {iscolour: true, value: place.glow || GLOW}),
        at('stays', str.editorstrikestays, {ischeckbox: true, checked: place.stays === true}),
        at('rule', str.editorstrikerule, {ischeckbox: true, checked: place.draws === false}),
    ]) : fields;
};

/**
 * Store one of the fields.
 *
 * @param {Object} scene The room (changed).
 * @param {Object} object The thing.
 * @param {string} key on, often, glow, stays or rule.
 * @param {*} raw What was typed or ticked.
 * @returns {boolean} Whether it could be stored
 */
export const applyStrike = (scene, object, key, raw) => {
    const places = strikesOf(scene);
    const place = places.find((one) => one.thing === object.id);
    const put = (name, value, usual) => {
        if (value === usual) {
            delete place[name];
        } else {
            place[name] = value;
        }
        return true;
    };
    if (key === 'on') {
        if (!raw) {
            scene.strikes.places = places.filter((one) => one !== place);
            if (!scene.strikes.places.length) {
                delete scene.strikes;
            }
            return true;
        }
        if (place || places.length >= STRIKES.places) {
            return !!place;
        }
        const taken = new Set(places.map((one) => one.id));
        const base = `strike-${object.id}`.slice(0, STRIKES.id - 4);
        let id = base;
        for (let n = 2; taken.has(id); n++) {
            id = `${base}-${n}`;
        }
        scene.strikes = Object.assign({}, scene.strikes, {places: places.concat([Object.assign({id: id, thing: object.id},
            object.name ? {name: Array.from(String(object.name)).slice(0, 80).join('')} : {})])});
        return true;
    }
    if (!place) {
        return false;
    }
    switch (key) {
        case 'often': {
            const often = Number(raw);
            return Number.isFinite(often) && put('often', Math.min(STRIKES.often, Math.max(1, often)), 1);
        }
        case 'glow':
            return /^#[0-9a-fA-F]{6}$/.test(String(raw)) && put('glow', String(raw).toLowerCase(), GLOW);
        case 'stays':
            return put('stays', !!raw, false);
        case 'rule':
            return put('draws', !raw, true);
    }
    return false;
};

/**
 * After any change of the document: a thing that is gone draws no lightning any more, and one that is renamed is struck by its
 * new name.
 *
 * @param {Object} before The document before the change.
 * @param {Object} after The document after it (changed).
 */
export const settleStrikes = (before, after) => {
    const things = (scene) => new Map(['interactables', 'props', 'zones'].flatMap((key) => (scene && Array.isArray(scene[key])
        ? scene[key] : [])).filter((one) => one && one.id).map((one) => [one.id, one]));
    (Array.isArray(after.scenes) ? after.scenes : []).filter((scene) => strikesOf(scene).length).forEach((scene) => {
        const now = things(scene);
        const was = things((Array.isArray(before.scenes) ? before.scenes : []).find((one) => one && one.id === scene.id));
        const left = strikesOf(scene).filter((place) => !place.thing || now.has(place.thing));
        left.filter((place) => place.thing && was.has(place.thing) && now.get(place.thing).name
            && place.name === was.get(place.thing).name).forEach((place) => {
            place.name = Array.from(String(now.get(place.thing).name)).slice(0, 80).join('');
        });
        if (left.length) {
            scene.strikes.places = left;
        } else {
            delete scene.strikes;
        }
    });
};
