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
 * The live room's controls in the room's HUD, for fullscreen: the microphone (turn on, mute, unmute;
 * crossed out while voice is off), the people button with the number in the room, which opens a
 * small popover listing them with "Mute for me" buttons, and Leave. The stylesheet shows them while
 * joined (vrroom-live-joined on the viewport): always in fullscreen (vrroom-fullscreen), where the live
 * room panel under the room is hidden so the room keeps the whole screen, and out of fullscreen on
 * screens at least 576 px wide, where the panel is down to one line (live/panel).
 *
 * @module     vrroomruntime_builtin/live/hudlive
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {region} from 'vrroomruntime_builtin/util';

/** Label of the microphone button by microphone state: what a press does. */
const MIC_LABELS = {off: 'livemicon', on: 'livemute', muted: 'liveunmute'};

/**
 * Build one line of the people popover.
 *
 * @param {Object} person Participant context (live controller participants()).
 * @returns {HTMLElement}
 */
const personLine = (person) => {
    const li = document.createElement('li');
    li.className = 'd-flex align-items-center gap-2 mb-1';
    const text = document.createElement('span');
    text.className = 'flex-grow-1';
    const name = document.createElement('span');
    name.className = 'fw-bold d-block';
    name.textContent = person.name;
    const where = document.createElement('span');
    // The plugin's secondary grey: Bootstrap's is a dark grey for light pages, unreadable on the room's glass.
    where.className = 'vrroom-muted';
    where.textContent = [person.where, person.micstate].filter((t) => !!t).join(' · ');
    text.append(name, where);
    li.appendChild(text);
    if (!person.isself) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-outline-secondary btn-sm';
        button.dataset.action = 'vrroom-hud-mutepeer';
        button.dataset.peerid = person.peerid;
        button.setAttribute('aria-pressed', person.mutedforme ? 'true' : 'false');
        button.textContent = person.mutelabel;
        li.appendChild(button);
    }
    return li;
};

/**
 * Wire the HUD's live room controls.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {Object} live The live controller (isJoined(), participants(), toggleMic(), toggleMute(),
 *     toggleMutePeer(peerid), leave(), str(key, a), voice, voicedown).
 * @returns {Object} {update(), dispose()}
 */
export const createHudLive = (root, live) => {
    const cluster = region(root, 'vrroom-hud-live');
    const pop = region(root, 'vrroom-peoplepop');
    if (!cluster || !pop) {
        return {update: () => null, dispose: () => null};
    }
    const viewport = region(root, 'vrroom-viewport');
    const stage = region(root, 'vrroom-stage');
    const mic = cluster.querySelector('[data-action="vrroom-hud-mic"]');
    const people = cluster.querySelector('[data-action="vrroom-hud-people"]');
    const count = region(root, 'vrroom-hud-count');
    const list = region(root, 'vrroom-peoplepop-list');
    const title = region(root, 'vrroom-peoplepop-title');
    let open = false;

    const showList = () => {
        const persons = live.participants();
        const label = live.str('liveparticipants', persons.length);
        if (count) {
            count.textContent = String(persons.length);
        }
        if (people) {
            people.setAttribute('aria-label', label);
            people.setAttribute('title', label);
        }
        if (title) {
            title.textContent = label;
        }
        if (open && list) {
            list.replaceChildren(...persons.map(personLine));
        }
    };
    const showMic = () => {
        if (!mic) {
            return;
        }
        const state = live.voice.getMicState();
        const on = state === 'on' && !live.voicedown;
        const label = live.voicedown ? live.str('livevoiceoff') : live.str(MIC_LABELS[state] || 'livemicon');
        mic.setAttribute('aria-pressed', on ? 'true' : 'false');
        mic.setAttribute('title', label);
        mic.disabled = !!live.voicedown;
        const miclabel = mic.querySelector('[data-region="vrroom-hud-miclabel"]');
        if (miclabel) {
            miclabel.textContent = label;
        }
        const iconon = mic.querySelector('[data-region="vrroom-hud-micon"]');
        const iconoff = mic.querySelector('[data-region="vrroom-hud-micoff"]');
        if (iconon && iconoff) {
            iconon.classList.toggle('d-none', !on);
            iconoff.classList.toggle('d-none', on);
        }
    };
    const setOpen = (show, refocus) => {
        open = !!show;
        pop.classList.toggle('d-none', !open);
        if (people) {
            people.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        if (open) {
            showList();
            const first = pop.querySelector('button');
            if (first) {
                first.focus({preventScroll: true});
            }
        } else if (refocus && people) {
            people.focus({preventScroll: true});
        }
    };
    const update = () => {
        const joined = live.isJoined();
        if (viewport) {
            viewport.classList.toggle('vrroom-live-joined', joined);
        }
        if (!joined) {
            if (open) {
                setOpen(false, false);
            }
            return;
        }
        showMic();
        showList();
    };
    const onClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button) {
            return;
        }
        const action = button.dataset.action;
        if (action === 'vrroom-hud-mic') {
            e.preventDefault();
            if (live.voice.getMicState() === 'off') {
                live.toggleMic();
            } else {
                live.toggleMute();
            }
            showMic();
        } else if (action === 'vrroom-hud-people') {
            e.preventDefault();
            setOpen(!open, true);
        } else if (action === 'vrroom-hud-leave') {
            e.preventDefault();
            setOpen(false, false);
            Promise.resolve(live.leave()).catch(() => null);
        } else if (action === 'vrroom-hud-mutepeer') {
            e.preventDefault();
            const peerid = button.dataset.peerid;
            live.toggleMutePeer(peerid);
            showList();
            // The list was drawn again: the focus goes to the same person's new button.
            const again = list ? Array.from(list.querySelectorAll('[data-action="vrroom-hud-mutepeer"]'))
                .find((b) => b.dataset.peerid === peerid) : null;
            if (again) {
                again.focus({preventScroll: true});
            }
        } else if (action === 'vrroom-peoplepop-close') {
            e.preventDefault();
            setOpen(false, true);
        }
    };
    const onKey = (e) => {
        if (e.key === 'Escape' && open) {
            e.preventDefault();
            setOpen(false, true);
        }
    };
    const onStageDown = (e) => {
        if (open && !pop.contains(e.target) && !(people && people.contains(e.target))) {
            setOpen(false, false);
        }
    };
    cluster.addEventListener('click', onClick);
    pop.addEventListener('click', onClick);
    pop.addEventListener('keydown', onKey);
    if (stage) {
        stage.addEventListener('pointerdown', onStageDown);
    }
    return {
        update: update,

        /** Close the popover, take the controls away and remove the listeners. */
        dispose() {
            setOpen(false, false);
            if (viewport) {
                viewport.classList.remove('vrroom-live-joined');
            }
            cluster.removeEventListener('click', onClick);
            pop.removeEventListener('click', onClick);
            pop.removeEventListener('keydown', onKey);
            if (stage) {
                stage.removeEventListener('pointerdown', onStageDown);
            }
        },
    };
};
