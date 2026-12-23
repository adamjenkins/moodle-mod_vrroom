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
 * The room editor's picture slots: places a room has made for pictures (its manifest's 'slots').
 *
 * Below the 3D view the slots of the room being edited are listed (name, kind, filled or empty) with Fill,
 * Swap, Description and Remove on each, so every action works from the keyboard; the 3D view draws them as
 * outlines, and a click on an empty outline or a picture file dropped on one fills it. A picture in a slot
 * is an ordinary image object that names its slot ('slot'); it also stores the slot's place, so it stays
 * where it was when the room loses that slot, and is listed under "Pictures whose slot is gone".
 *
 * @module     mod_vrroom/editor_slots-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import ModalForm from 'core_form/modalform';
import Notification from 'core/notification';
import Templates from 'core/templates';
import {getString, getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model-lazy';
import {toRef} from 'mod_vrroom/editor_assets-lazy';
import {drawHelp} from 'mod_vrroom/editor_help';
import {plainMessage} from 'mod_vrroom/plainmessage';

/** @var {string[]} Lang strings (mod_vrroom) without a parameter. */
const STRINGS = ['editorslots', 'editorslots_help', 'editorslotempty', 'editorslotfill', 'editorslotswap',
    'editorslotdescribe', 'editorslotremove', 'editorslotgone', 'editorslotgone_help', 'editorslotkeep', 'editorslotmove',
    'editorslotkind_frame', 'editorslotkind_board', 'editorslotkind_screen', 'editorslotnoempty', 'editorslotdropnone',
    'editordeckupload', 'editordeckremove', 'editordeckpreparing'];

/** @var {number} Milliseconds between two looks at a deck being prepared. */
const DECK_POLL = 5000;

/** @var {string[]} Image file name endings a dropped picture may have. */
const PICTURE_TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

/**
 * A slot's name as people read it: "north_wall_1" is "North wall 1".
 *
 * @param {string} name Slot name.
 * @returns {string}
 */
export const slotLabel = (name) => {
    const text = String(name || '').replace(/_+/g, ' ').trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
};

/**
 * The object for a picture in a slot: the slot's place and width are stored with it.
 *
 * @param {string} id New object id.
 * @param {string} name Object name.
 * @param {Object} slot The room's slot {name, position, yaw, size}.
 * @param {Object} asset The picture (an asset entry).
 * @returns {Object}
 */
export const slotPicture = (id, name, slot, asset) => ({
    id: id,
    kind: 'image',
    name: name,
    position: slot.position.map(Number),
    rotation: [0, Number(slot.yaw) || 0, 0],
    width: Number(slot.size[0]),
    file: toRef(asset),
    slot: slot.name,
});

/**
 * The slots of a room and the pictures in them.
 *
 * @param {Object|null} scene A room of the editor document.
 * @param {Object} presets The environment definitions the editor was given, by key.
 * @returns {{slots: Object[], pictures: Map<string, Object>, gone: Object[]}} pictures by slot name; gone: the
 *     pictures whose slot this room does not have.
 */
export const slotsOf = (scene, presets) => {
    const env = scene && scene.environment;
    const def = env && env.type === 'pack' ? presets[`${env.pack}/${env.room}`] : null;
    const slots = def && Array.isArray(def.slots) ? def.slots : [];
    const names = new Set(slots.map((s) => s.name));
    const pictures = new Map();
    const gone = [];
    ((scene && scene.interactables) || []).forEach((item) => {
        if (!item || item.kind !== 'image' || typeof item.slot !== 'string') {
            return;
        }
        if (names.has(item.slot) && !pictures.has(item.slot)) {
            pictures.set(item.slot, item);
        } else {
            gone.push(item);
        }
    });
    return {slots: slots, pictures: pictures, gone: gone};
};

/**
 * Read a file as base64 (without the data: prefix).
 *
 * @param {File} file The file.
 * @returns {Promise<string>}
 */
const base64Of = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
});

/**
 * Set up the picture slot list.
 *
 * @param {HTMLElement} region The list's region (data-region="vrroom-editor-slots").
 * @param {Object} model The editor model.
 * @param {Object} context The editor context {presets, info, assets, actions}.
 * @param {Object} deps {view (or null), chooseAsset(kind, areas, returnfocus), announce(text), showMessage(text),
 *     cmid (0: dropped files are not taken, another plugin's editor)}
 * @returns {{refresh: Function, destroy: Function}}
 */
export const init = (region, model, context, deps) => {
    let str = {};
    let destroyed = false;

    const current = () => slotsOf(model.getActiveScene(), context.presets || {});
    const slotNamed = (name) => current().slots.find((s) => s.name === name) || null;
    const maxItems = () => Number(context.info && context.info.maxinteractables) || 0;

    /**
     * Put a picture in a slot (replacing the picture there, if any).
     *
     * @param {Object} slot The slot.
     * @param {Object} asset The picture's asset entry.
     * @returns {Promise<boolean>}
     */
    const place = (slot, asset) => {
        const scene = model.getActiveScene();
        if (!scene || !asset) {
            return Promise.resolve(false);
        }
        const before = current().pictures.get(slot.name);
        const key = before ? 'editorslotchange_swap' : 'editorslotchange_fill';
        return getString(key, 'mod_vrroom', slotLabel(slot.name)).then((label) => {
            const id = before ? before.id : model.newId('i');
            const name = before ? before.name : String(asset.filename || '').replace(/\.[^.]*$/, '') || slotLabel(slot.name);
            const done = model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                if (!target) {
                    return false;
                }
                target.interactables = Array.isArray(target.interactables) ? target.interactables : [];
                const old = target.interactables.find((i) => i.id === id);
                if (old) {
                    old.file = toRef(asset);
                    return true;
                }
                if (maxItems() && target.interactables.length >= maxItems()) {
                    return false;
                }
                target.interactables.push(slotPicture(id, name, slot, asset));
                return true;
            });
            if (done) {
                model.select({scene: scene.id, kind: 'interactable', id: id});
                deps.announce(label);
            }
            return done;
        });
    };

    const fill = (name, trigger) => {
        const slot = slotNamed(name);
        if (!slot) {
            return;
        }
        deps.chooseAsset('image', ['media', 'assets'], trigger || region)
            .then((asset) => (asset ? place(slot, asset) : false))
            .catch(Notification.exception);
    };

    const select = (id) => {
        const scene = model.getActiveScene();
        if (scene) {
            model.select({scene: scene.id, kind: 'interactable', id: id});
        }
    };

    const remove = (id) => {
        select(id);
        if (context.actions.deleteSelection) {
            context.actions.deleteSelection();
        }
    };

    const describe = (id) => {
        if (context.actions.focusField) {
            context.actions.focusField('alt');
        }
        select(id);
    };

    // A picture whose slot is gone: keep it where it is (no slot), or put it in an empty slot.
    const keep = (id) => {
        const scene = model.getActiveScene();
        const item = scene && (scene.interactables || []).find((i) => i.id === id);
        if (!item) {
            return;
        }
        getString('editorslotchange_keep', 'mod_vrroom', item.name || id).then((label) => {
            if (model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                const object = target && (target.interactables || []).find((i) => i.id === id);
                if (!object) {
                    return false;
                }
                delete object.slot;
                return true;
            })) {
                deps.announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    const move = (id, name) => {
        const scene = model.getActiveScene();
        const slot = slotNamed(name);
        if (!scene || !slot || current().pictures.has(name)) {
            return;
        }
        getString('editorslotchange_fill', 'mod_vrroom', slotLabel(name)).then((label) => {
            if (model.transact(label, (draft) => {
                const target = findScene(draft, scene.id);
                const object = target && (target.interactables || []).find((i) => i.id === id);
                if (!object) {
                    return false;
                }
                Object.assign(object, {position: slot.position.map(Number), rotation: [0, Number(slot.yaw) || 0, 0],
                    width: Number(slot.size[0]), slot: slot.name});
                return true;
            })) {
                deps.announce(label);
            }
            return null;
        }).catch(Notification.exception);
    };

    // A picture file dropped on the 3D view: stored as an asset of the activity, then put in the slot.
    const dropped = (name, file) => {
        const slot = name ? slotNamed(name) : null;
        if (!slot) {
            deps.showMessage(str.editorslotdropnone);
            return;
        }
        const ext = file ? String(file.name).split('.').pop().toLowerCase() : '';
        if (!file || !PICTURE_TYPES.includes(ext)) {
            getString('editorpicturebad', 'mod_vrroom', file ? file.name : '').then(deps.showMessage)
                .catch(Notification.exception);
            return;
        }
        getString('editorslotuploading', 'mod_vrroom', slotLabel(slot.name)).then(deps.announce)
            .catch(Notification.exception);
        base64Of(file).then((content) => Ajax.call([{methodname: 'mod_vrroom_editor_upload_picture',
            args: {cmid: deps.cmid, filename: file.name, content: content}}])[0])
            .then((asset) => {
                context.assets.push(asset);
                return place(slot, asset);
            })
            .then(() => null, (error) => {
                // Not stored (or not put there): say why, and what always works instead.
                const reason = plainMessage(error && error.message ? error.message : String(error));
                return getString('editorslotdropfailed', 'mod_vrroom', reason);
            })
            .then((text) => {
                if (text) {
                    deps.showMessage(text);
                }
                return null;
            })
            .catch(Notification.exception);
    };

    // The activity's slide decks by screen name; looked at again every DECK_POLL while one is being prepared.
    let decks = {};
    let polltimer = null;
    const loadDecks = (remove) => {
        if (destroyed || !deps.cmid) {
            return;
        }
        window.clearTimeout(polltimer);
        Ajax.call([{methodname: 'mod_vrroom_editor_decks', args: {cmid: deps.cmid, remove: remove || ''}}])[0]
            .then((result) => {
                decks = {};
                (result.decks || []).forEach((deck) => {
                    decks[deck.screen] = deck;
                });
                if (Object.values(decks).some((deck) => deck.state === 'preparing')) {
                    polltimer = window.setTimeout(() => loadDecks(''), DECK_POLL);
                }
                return refresh();
            })
            .catch(Notification.exception);
    };
    const uploadDeck = (screen, trigger) => {
        const form = new ModalForm({
            formClass: 'mod_vrroom\\form\\deck_upload',
            args: {cmid: deps.cmid, screen: screen},
            modalConfig: {title: str.editordeckupload},
            returnFocus: trigger || null,
        });
        form.addEventListener(form.events.FORM_SUBMITTED, () => {
            getString('editordeckpreparing', 'mod_vrroom').then(deps.announce).catch(Notification.exception);
            loadDecks('');
        });
        form.show().catch(Notification.exception);
    };

    const refresh = () => {
        if (destroyed) {
            return Promise.resolve();
        }
        const {slots, pictures, gone} = current();
        if (deps.view && deps.view.setSlots) {
            deps.view.setSlots(slots.map((s) => Object.assign({filled: pictures.has(s.name)}, s)));
        }
        region.classList.toggle('d-none', !slots.length && !gone.length);
        if (!slots.length && !gone.length) {
            region.innerHTML = '';
            return Promise.resolve();
        }
        const labelled = (key, a) => ({key: key, component: 'mod_vrroom', param: a});
        const requests = [];
        slots.forEach((s) => {
            const label = slotLabel(s.name);
            requests.push(labelled('editorslotfillfor', label), labelled('editorslotswapfor', label),
                labelled('editorslotdescribefor', label), labelled('editorslotremovefor', label),
                labelled('editordeckuploadfor', label), labelled('editordeckremovefor', label));
            const deck = decks[s.name];
            requests.push(deck && deck.state === 'failed' ? labelled('editordeckfailed', deck.error)
                : labelled('editordeckpages', deck ? deck.pages : 0));
        });
        gone.forEach((item) => {
            requests.push(labelled('editorslotkeepfor', item.name || item.id), labelled('editorslotmovefor', item.name || item.id));
        });
        return getStrings(requests).then((labels) => {
            let n = 0;
            const empty = slots.filter((s) => !pictures.has(s.name))
                .map((s) => ({name: s.name, label: slotLabel(s.name)}));
            const rows = slots.map((s) => {
                const item = pictures.get(s.name) || null;
                const row = {
                    name: s.name,
                    label: slotLabel(s.name),
                    kindlabel: str['editorslotkind_' + s.kind] || s.kind,
                    filled: !!item,
                    id: item ? item.id : '',
                    picture: item ? String((item.file && item.file.filename) || item.name || '') : '',
                    hasalt: !!(item && item.alt),
                    filllabel: labels[n],
                    swaplabel: labels[n + 1],
                    describelabel: labels[n + 2],
                    removelabel: labels[n + 3],
                };
                // A screen takes a slide deck (VR room's own editor only: decks are its files).
                const deck = decks[s.name] || null;
                if (s.kind === 'screen' && deps.cmid) {
                    let deckstate = deck ? labels[n + 6] : '';
                    if (deck && deck.state === 'preparing') {
                        deckstate = str.editordeckpreparing;
                    }
                    Object.assign(row, {
                        isscreen: true,
                        hasdeck: !!deck,
                        decktitle: deck ? deck.title : '',
                        deckstate: deckstate,
                        deckfailed: !!deck && deck.state === 'failed',
                        uploadlabel: labels[n + 4],
                        deckremovelabel: labels[n + 5],
                    });
                }
                n += 7;
                return row;
            });
            const lost = gone.map((item) => {
                const row = {id: item.id, label: item.name || item.id, slot: slotLabel(item.slot), keeplabel: labels[n],
                    movelabel: labels[n + 1], empty: empty, hasempty: empty.length > 0};
                n += 2;
                return row;
            });
            return Templates.renderForPromise('mod_vrroom/editor_slots', {
                headingid: region.id ? region.id + '-heading' : 'vrroom-editor-slots-heading',
                labels: str,
                rows: rows,
                hasrows: rows.length > 0,
                gone: lost,
                hasgone: lost.length > 0,
            });
        }).then(({html, js}) => {
            if (!destroyed) {
                Templates.replaceNodeContents(region, html, js);
                drawHelp(region);
                // Named by its heading once the heading is there (the page's template has none to point at).
                region.setAttribute('aria-labelledby', region.id ? region.id + '-heading' : 'vrroom-editor-slots-heading');
            }
            return null;
        }).catch(Notification.exception);
    };

    const onClick = (e) => {
        const button = e.target.closest('button[data-action]');
        if (!button || !region.contains(button)) {
            return;
        }
        const id = button.dataset.id;
        switch (button.dataset.action) {
            case 'vrroom-slot-fill':
            case 'vrroom-slot-swap':
                fill(button.dataset.slot, button);
                break;
            case 'vrroom-slot-describe':
                describe(id);
                break;
            case 'vrroom-deck-upload':
                uploadDeck(button.dataset.slot, button);
                break;
            case 'vrroom-deck-remove':
                loadDecks(button.dataset.slot);
                break;
            case 'vrroom-slot-remove':
                remove(id);
                break;
            case 'vrroom-slot-select':
                select(id);
                break;
            case 'vrroom-slot-keep':
                keep(id);
                break;
            case 'vrroom-slot-move': {
                const choice = region.querySelector(`select[data-for="${CSS.escape(id)}"]`);
                if (choice && choice.value) {
                    move(id, choice.value);
                }
                break;
            }
        }
    };
    region.addEventListener('click', onClick);

    // The 3D view asks: an empty slot clicked, a file dropped.
    context.actions.slotClicked = (name) => {
        const item = current().pictures.get(name);
        if (item) {
            select(item.id);
        } else {
            fill(name, null);
        }
    };
    if (deps.cmid) {
        context.actions.slotDropped = dropped;
    }

    const unsubscribers = [model.on('change', refresh), model.on('scene', refresh)];
    if (deps.cmid) {
        loadDecks('');
    }
    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        return refresh();
    }).catch(Notification.exception);

    return {
        refresh: refresh,
        destroy: () => {
            destroyed = true;
            unsubscribers.forEach((u) => u());
            region.removeEventListener('click', onClick);
            window.clearTimeout(polltimer);
            delete context.actions.slotClicked;
            delete context.actions.slotDropped;
            if (deps.view && deps.view.setSlots) {
                deps.view.setSlots([]);
            }
        },
    };
};
