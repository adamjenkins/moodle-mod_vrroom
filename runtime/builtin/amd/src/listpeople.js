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
 * The people of the list view as the rules have them: somebody hidden is not in the list, and where a rule has sent somebody is
 * where directions find them.
 *
 * @module     vrroomruntime_builtin/listpeople
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {placeOf, placeSent} from 'vrroomruntime_builtin/characters';
import {HOME, WITH, isHere, isWith} from 'vrroomruntime_builtin/companion';
import {placeCalled} from 'vrroomruntime_builtin/onfoot';
import {plainText} from 'vrroomruntime_builtin/util';

/**
 * Take out of the list whoever a rule has hidden, and put back whoever it shows again. A talk with one who goes is over; it
 * begins anew when they are back.
 *
 * @param {HTMLElement} listview The list.
 * @param {Set<string>} hidden Ids of all that is hidden.
 * @param {Object} on {end(id) (their talk is over), say(name, gone, id) (to a screen reader)}
 */
export const showPeople = (listview, hidden, on) => {
    listview.querySelectorAll('[data-region="vrroom-list-person"]').forEach((person) => {
        const gone = hidden.has(person.dataset.person);
        if (gone === person.hidden) {
            return;
        }
        const list = person.parentElement;
        if (gone && person.contains(document.activeElement) && list) {
            // To the list of people, which has the heading's name.
            list.setAttribute('tabindex', '-1');
            list.focus();
        }
        person.hidden = gone;
        if (gone) {
            on.end(person.dataset.person);
            person.querySelector('[data-region="vrroom-list-talk"]').replaceChildren();
        }
        on.say(person.querySelector('strong').textContent, gone, person.dataset.person);
    });
};

/**
 * Say beside the name of whoever walks with the visitor that they do.
 *
 * @param {HTMLElement} listview The list.
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} places Person id → where a rule sent them last (session.getState().people).
 * @param {string} word "With you"
 */
export const showAlong = (listview, scenes, places, word) => {
    const along = new Set(scenes.flatMap((scene) => (Array.isArray(scene.characters) ? scene.characters : []))
        .filter((c) => isWith(c, places)).map((c) => String(c.id)));
    listview.querySelectorAll('[data-region="vrroom-list-person"]').forEach((person) => {
        const said = person.querySelector('[data-region="vrroom-list-along"]');
        if (!along.has(person.dataset.person)) {
            if (said) {
                said.remove();
            }
        } else if (!said && word) {
            const span = document.createElement('span');
            span.className = 'badge bg-secondary text-dark ms-2';
            span.dataset.region = 'vrroom-list-along';
            span.textContent = word;
            person.querySelector('strong').after(span);
        }
    });
};

/**
 * What the list says of people a rule sends somewhere on foot: "Kuba walks to the window."
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object[]} effects What the rules have just done.
 * @param {Object} words {walks, walksto, leaves, comes, joins}, with {name} and {place}
 * @returns {Object} {words: string[], told: Set of the people who come or go with these words, or go on as another part}
 */
export const onFootWords = (scenes, effects, words) => {
    const said = [];
    const told = new Set();
    const roomOf = (id) => scenes.find((scene) => (scene.characters || []).some((c) => String(c.id) === String(id)));
    effects.forEach((effect) => { // eslint-disable-line complexity
        const joins = effect.do === 'teleport' && effect.target === WITH && !!effect.character;
        const goes = joins || (effect.do === 'teleport' && effect.walk === true);
        const id = goes ? effect.character : effect.target;
        const scene = goes || effect.by ? roomOf(id) : null;
        if (!scene) {
            return;
        }
        if (effect.by && scene.characters.some((c) => String(c.id) === String(effect.by))) {
            told.add(String(id)).add(String(effect.by));
            return;
        }
        const called = goes && !joins ? [scene, ...scenes].map((one) => placeCalled(one, effect.target)).find(Boolean) : '';
        const place = plainText(called || '');
        const word = (joins && 'joins') || (goes && (place ? 'walksto' : 'walks')) || (effect.do === 'hide' ? 'leaves' : 'comes');
        if (!goes) {
            told.add(String(id));
        }
        const {name} = scene.characters.find((c) => String(c.id) === String(id));
        said.push(words[word].replace('{name}', () => plainText(name || '')).replace('{place}', () => place));
    });
    return {words: said, told: told};
};

/**
 * Where the people of a room stand now, for directions.
 *
 * @param {Object|null} scene The room.
 * @param {Object} state {hidden (Set), people (id → where a rule sent them)}: session.getState().
 * @param {Object[]} [scenes] The activity's rooms.
 * @returns {Object[]} [{id, name, directions, guide, at, yaw (radians), away (with the visitor, or left in another room)}]
 */
export const whereaboutsOf = (scene, state, scenes = []) => (scene && Array.isArray(scene.characters) ? scene.characters : [])
    .filter((c) => c.place && !state.hidden.has(String(c.id))).map((c) => {
        const own = placeOf(c, scene.environment);
        const place = (state.people || {})[c.id];
        const sent = place && place !== HOME ? placeSent(scene, place) : null;
        return {id: String(c.id), name: plainText(c.name || ''), directions: c.directions === true,
            guide: c.guide === true,
            away: isWith(c, state.people) || !isHere(c, scene, scene, scenes, state.people),
            at: sent ? sent.at : [own.position[0], own.floor, own.position[2]],
            yaw: (sent && sent.yaw !== null ? sent.yaw : own.yaw) * Math.PI / 180};
    });
