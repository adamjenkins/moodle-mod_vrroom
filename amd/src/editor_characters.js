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
 * The room editor's people: scripted characters a teacher puts in a room (the scene's 'characters').
 *
 * Below the 3D view (after the picture slots) each person of the room being edited is a row with their name,
 * their clothes (a costume of the avatar wardrobe; the body, face and hair follow from the costume and the
 * person's id, so two people in the same costume differ), their place (one of the room's role-play sides or
 * seats, a counter's staff side first, or "Here", where the view is looking) and what they say first. "Add a
 * person" adds one; Remove takes one out. Every change is one undoable step of the editor model; the save checks
 * the whole room (scene_validator). Longer dialogues (replies, endings) are kept as they are when the first line is
 * edited.
 *
 * @module     mod_vrroom/editor_characters
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getString, getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model';

/** @var {string[]} Lang strings (mod_vrroom). */
const STRINGS = ['editorcharacters', 'editorcharacters_help', 'editorcharacteradd', 'editorcharactername',
    'editorcharactercostume', 'editorcharacterplace', 'editorcharacterhere', 'editorcharacterline', 'editorcharacterremove',
    'editorcharacterdefaultline', 'editorcharacterstaff', 'editorcats', 'editorcats_help', 'editorcatcount',
    'editorcatcoat', 'editorcatsurprise', 'editorcatn'];

/** @var {string[]} Cat coats (VR Avatar's live/creature.js). */
const CAT_COATS = ['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese'];

/** @var {number} Most cats in a room. */
const MAX_CATS = 6;

/** @var {string[]} Costumes offered (the avatar wardrobe's working clothes first). */
export const COSTUMES = ['groundstaff', 'security', 'cabincrew', 'pilot', 'police', 'firefighter', 'waiter', 'chef',
    'barista', 'receptionist', 'porter', 'postal', 'shop', 'market', 'guide', 'doctor', 'nurse', 'scrubs', 'labcoat',
    'teacher', 'librarian', 'builder', 'farmer', 'office', 'suit', 'summer', 'hoodie', 'cardigan', 'dress'];

/**
 * A new character's document.
 *
 * @param {string} id New id.
 * @param {string} name Its name.
 * @param {Object} place {position, yaw} or {spot, position, yaw}.
 * @param {string} line What it says.
 * @returns {Object}
 */
export const newCharacter = (id, name, place, line) => ({
    id: id,
    name: name,
    look: {costume: 'groundstaff'},
    place: place,
    routine: {kind: 'stand'},
    dialogue: {start: 'a', lines: {a: {text: line}}},
});

/**
 * Set up the people list.
 *
 * @param {HTMLElement} region Where it goes.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context {presets}.
 * @param {Object} deps {view (or null), announce(text)}
 * @returns {{refresh: Function}}
 */
export const init = (region, model, context, deps) => {
    const str = {};
    let costumes = {};
    const catnames = {};
    let ready = false;

    const sceneNow = () => model.getActiveScene();
    const templatesOf = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        return def && Array.isArray(def.creatures) ? def.creatures : [];
    };
    // The cats chosen for the room: the scene's list, or (absent) one of each template, the room's default.
    const catsOf = (scene) => (Array.isArray(scene.creatures) ? scene.creatures
        : templatesOf(scene).map((t) => ({template: t.name})));
    const setCats = (mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        const label = str.editorcats;
        model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target) {
                return false;
            }
            const list = catsOf(target).map((c) => Object.assign({}, c));
            mutate(list);
            target.creatures = list.slice(0, MAX_CATS);
            return true;
        });
    };
    // Where a character can stand: the room's seats, and the role-play places as this activity has them
    // (scene.roleplaces: moved, re-worded, added), else the room's own role-play sides.
    const spotsOf = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        const spots = def && Array.isArray(def.spots) ? def.spots : [];
        if (!scene || !Array.isArray(scene.roleplaces)) {
            return spots;
        }
        const own = scene.roleplaces.filter((p) => p && p.pair && p.side).map((p) => ({spot: `roleplay:${p.pair}:${p.side}`,
            label: `${p.pair} (${p.side})`, position: p.position, yaw: Number(p.yaw) || 0, staff: !!p.staff}));
        return own.concat(spots.filter((s) => !String(s.spot).startsWith('roleplay:')));
    };
    const change = (label, mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return false;
        }
        return model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target) {
                return false;
            }
            target.characters = Array.isArray(target.characters) ? target.characters : [];
            return mutate(target.characters);
        });
    };

    const add = () => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        const list = Array.isArray(scene.characters) ? scene.characters : [];
        const spots = spotsOf(scene);
        const p = deps.view && deps.view.getPlacement ? deps.view.getPlacement() : [0, 0, 0];
        const free = spots.find((s) => !list.some((c) => c.place && c.place.spot === s.spot));
        const place = free ? {spot: free.spot, position: free.position.map(Number), yaw: Number(free.yaw) || 0}
            : {position: [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0], yaw: 0};
        getString('editorcharacternew', 'mod_vrroom', list.length + 1).then((name) => {
            const label = str.editorcharacteradd;
            if (change(label, (characters) => {
                characters.push(newCharacter(model.newId('c'), name, place, str.editorcharacterdefaultline));
                return true;
            })) {
                deps.announce(label + ': ' + name);
            }
            return null;
        }).catch(Notification.exception);
    };

    const edit = (id, field, value) => {
        change(str.editorcharacters, (characters) => {
            const c = characters.find((x) => x.id === id);
            if (!c) {
                return false;
            }
            if (field === 'name') {
                c.name = value;
            } else if (field === 'costume') {
                c.look = {costume: value};
            } else if (field === 'line') {
                c.dialogue = c.dialogue && c.dialogue.lines ? c.dialogue : {start: 'a', lines: {a: {text: ''}}};
                c.dialogue.lines[c.dialogue.start].text = value;
            } else if (field === 'place') {
                const spot = spotsOf(sceneNow()).find((s) => s.spot === value);
                if (spot) {
                    c.place = {spot: spot.spot, position: spot.position.map(Number), yaw: Number(spot.yaw) || 0};
                } else {
                    const p = deps.view && deps.view.getPlacement ? deps.view.getPlacement() : [0, 0, 0];
                    c.place = {position: [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0],
                        yaw: Number(c.place && c.place.yaw) || 0};
                }
            }
            return true;
        });
    };

    const remove = (id) => {
        change(str.editorcharacterremove, (characters) => {
            const i = characters.findIndex((x) => x.id === id);
            if (i < 0) {
                return false;
            }
            characters.splice(i, 1);
            return true;
        });
    };

    const field = (labeltext, input) => {
        const wrap = document.createElement('label');
        wrap.className = 'd-flex flex-column small me-2 mb-1';
        wrap.append(labeltext, input);
        return wrap;
    };

    const refresh = () => {
        if (!ready) {
            return;
        }
        const scene = sceneNow();
        const env = scene && scene.environment;
        const pack = env && env.type === 'pack';
        region.classList.toggle('d-none', !pack);
        region.replaceChildren();
        if (!pack) {
            return;
        }
        const heading = document.createElement('h3');
        heading.className = 'h6 mt-2 mb-1';
        heading.id = (region.id || 'vrroom-editor-characters') + '-heading';
        // Named by its heading once the heading is there (the page's template has none to point at).
        region.setAttribute('aria-labelledby', heading.id);
        heading.textContent = str.editorcharacters;
        const help = document.createElement('p');
        help.className = 'small text-body-secondary mb-1';
        help.textContent = str.editorcharacters_help;
        const list = document.createElement('ul');
        list.className = 'list-unstyled mb-2';
        list.setAttribute('aria-labelledby', heading.id);
        const spots = spotsOf(scene);
        (Array.isArray(scene.characters) ? scene.characters : []).forEach((c) => {
            const li = document.createElement('li');
            li.className = 'd-flex flex-wrap align-items-end py-1 border-bottom';
            li.dataset.character = c.id;
            const name = document.createElement('input');
            name.className = 'form-control form-control-sm';
            name.value = c.name || '';
            name.addEventListener('change', () => edit(c.id, 'name', name.value.trim() || c.name));
            const costume = document.createElement('select');
            costume.className = 'form-select form-select-sm';
            COSTUMES.forEach((id) => costume.add(new Option(costumes[id] || id, id, false, (c.look || {}).costume === id)));
            costume.addEventListener('change', () => edit(c.id, 'costume', costume.value));
            const place = document.createElement('select');
            place.className = 'form-select form-select-sm';
            place.add(new Option(str.editorcharacterhere, ''));
            spots.forEach((s) => place.add(new Option(s.label + (s.staff ? ' · ' + str.editorcharacterstaff : ''), s.spot,
                false, c.place && c.place.spot === s.spot)));
            place.addEventListener('change', () => edit(c.id, 'place', place.value));
            const line = document.createElement('input');
            line.className = 'form-control form-control-sm';
            const lines = (c.dialogue && c.dialogue.lines) || {};
            line.value = ((lines[c.dialogue ? c.dialogue.start : ''] || {}).text) || '';
            line.addEventListener('change', () => edit(c.id, 'line', line.value));
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'btn btn-sm btn-outline-danger mb-1';
            del.textContent = str.editorcharacterremove;
            del.setAttribute('aria-label', str.editorcharacterremove + ': ' + (c.name || ''));
            del.addEventListener('click', () => remove(c.id));
            li.append(field(str.editorcharactername, name), field(str.editorcharactercostume, costume),
                field(str.editorcharacterplace, place), field(str.editorcharacterline, line), del);
            list.appendChild(li);
        });
        // Cats, for a room that has a cat template.
        const templates = templatesOf(scene);
        const catblock = document.createElement('div');
        if (templates.length) {
            const catheading = document.createElement('h3');
            catheading.className = 'h6 mt-3 mb-1';
            catheading.textContent = str.editorcats;
            const cathelp = document.createElement('p');
            cathelp.className = 'small text-body-secondary mb-1';
            cathelp.textContent = str.editorcats_help;
            const cats = catsOf(scene);
            const count = document.createElement('select');
            count.className = 'form-select form-select-sm w-auto';
            count.dataset.region = 'vrroom-cat-count';
            for (let n = 0; n <= MAX_CATS; n++) {
                count.add(new Option(String(n), String(n), false, n === cats.length));
            }
            count.addEventListener('change', () => setCats((list) => {
                const n = Number(count.value);
                while (list.length < n) {
                    list.push({template: templates[0].name, coat: 'surprise'});
                }
                list.length = n;
            }));
            const row = document.createElement('div');
            row.className = 'd-flex flex-wrap align-items-end';
            row.append(field(str.editorcatcount, count));
            cats.forEach((cat, i) => {
                const coat = document.createElement('select');
                coat.className = 'form-select form-select-sm';
                coat.dataset.region = 'vrroom-cat-coat';
                coat.add(new Option(str.editorcatsurprise, 'surprise', false, !CAT_COATS.includes(cat.coat)));
                CAT_COATS.forEach((c) => coat.add(new Option(catnames[c] || c, c, false, cat.coat === c)));
                coat.addEventListener('change', () => setCats((list) => {
                    list[i].coat = coat.value;
                }));
                row.append(field(str.editorcatn.replace('{$a}', String(i + 1)) + ' · ' + str.editorcatcoat, coat));
            });
            catblock.append(catheading, cathelp, row);
        }
        const addbutton = document.createElement('button');
        addbutton.type = 'button';
        addbutton.className = 'btn btn-sm btn-secondary';
        addbutton.dataset.action = 'vrroom-character-add';
        addbutton.textContent = str.editorcharacteradd;
        addbutton.addEventListener('click', add);
        region.append(heading, help, list, addbutton, catblock);
    };

    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        ready = true;
        refresh();
        // The costumes' names, when the avatar designer (local_vravatar) is there to give them.
        return getStrings(COSTUMES.map((id) => ({key: 'costume_' + id, component: 'local_vravatar'})));
    }).then((names) => {
        COSTUMES.forEach((id, i) => {
            costumes[id] = names[i];
        });
        refresh();
        return null;
    }).catch(() => {
        costumes = {};
    });
    // The coats' names (a separate chain: the list shows the ids until they arrive).
    getStrings(CAT_COATS.map((c) => ({key: 'catcoat_' + c, component: 'mod_vrroom'}))).then((names) => {
        CAT_COATS.forEach((c, i) => {
            catnames[c] = names[i];
        });
        refresh();
        return null;
    }).catch(() => null);
    model.on('change', refresh);
    model.on('scene', refresh);
    return {refresh: refresh};
};
