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
 * The live room panel: notice, group room choice, join and leave (or, with several rooms per
 * activity, the list of rooms with their occupancy), voice controls and the list of the people in
 * the room, with the Camera button and a small self view when webcams are allowed. It only shows
 * state and reports clicks; live/controller decides. The panel is moved into the viewport in
 * fullscreen (stagebar), so the Camera button is there too.
 *
 * Once joined, the panel collapses to one line: "You are in Room 1 · 2 people", "Show details" and
 * Leave (the class vrroom-liveroom-collapsed on the section hides the parts marked vrroom-live-more:
 * the privacy notice, the rooms, the voice controls, the people). "Show details" opens them again;
 * leaving the room shows everything again for the next join.
 *
 * @module     vrroomruntime_builtin/live/panel
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Pending from 'core/pending';
import Templates from 'core/templates';

/**
 * Find a data-region inside an element.
 *
 * @param {HTMLElement} el The element.
 * @param {string} name The data-region value.
 * @returns {HTMLElement|null}
 */
const part = (el, name) => el.querySelector(`[data-region="${name}"]`);

/**
 * Find a data-action button inside an element.
 *
 * @param {HTMLElement} el The element.
 * @param {string} name The data-action value.
 * @returns {HTMLElement|null}
 */
const action = (el, name) => el.querySelector(`[data-action="${name}"]`);

/**
 * A whole number of at least 0 from a server value.
 *
 * @param {*} value The value.
 * @returns {number}
 */
const wholeNumber = (value) => {
    const number = Number(value);
    return isFinite(number) && number > 0 ? Math.floor(number) : 0;
};

/**
 * What makes a node "the same one" from one drawing of the room list to the next: its tag and its data-region,
 * data-action and data-room (a room's row and its Join button keep theirs while the room is listed).
 *
 * @param {Node} node The node.
 * @returns {string}
 */
const nodeKey = (node) => {
    if (node.nodeType !== 1) {
        return `#${node.nodeType}`;
    }
    const data = node.dataset || {};
    return [node.tagName, data.region || '', data.action || '', data.room || ''].join('|');
};

/**
 * Make an element's attributes those of another.
 *
 * @param {HTMLElement} target The element on the page.
 * @param {HTMLElement} source The freshly drawn element.
 */
const copyAttributes = (target, source) => {
    Array.from(target.attributes).forEach((attribute) => {
        if (!source.hasAttribute(attribute.name)) {
            target.removeAttribute(attribute.name);
        }
    });
    Array.from(source.attributes).forEach((attribute) => {
        if (target.getAttribute(attribute.name) !== attribute.value) {
            target.setAttribute(attribute.name, attribute.value);
        }
    });
};

/**
 * Make the children of an element on the page those of a freshly drawn one, keeping every node that is
 * still there: an unchanged row, and the Join button a person is about to click, stay the same elements
 * (with their focus), and a changed row is updated in place. Drawing the list anew on every poll took the
 * button from under a click that landed between two polls.
 *
 * @param {HTMLElement} target The element on the page.
 * @param {HTMLElement} source The freshly drawn element (its nodes are moved into the page when new).
 */
const patchChildren = (target, source) => {
    const pool = new Map();
    Array.from(target.childNodes).forEach((node) => {
        const key = nodeKey(node);
        if (!pool.has(key)) {
            pool.set(key, []);
        }
        pool.get(key).push(node);
    });
    Array.from(source.childNodes).forEach((fresh, index) => {
        const kept = (pool.get(nodeKey(fresh)) || []).shift();
        let node = fresh;
        if (kept) {
            node = kept;
            if (!kept.isEqualNode(fresh)) {
                if (kept.nodeType === 1) {
                    copyAttributes(kept, fresh);
                    patchChildren(kept, fresh);
                } else {
                    kept.nodeValue = fresh.nodeValue;
                }
            }
        }
        const at = target.childNodes[index] || null;
        if (node !== at) {
            target.insertBefore(node, at);
        }
    });
    pool.forEach((nodes) => nodes.forEach((node) => node.remove()));
};

/**
 * The live room panel.
 */
/** The person menu's buttons in the panel (0.2.6). */
const PERSON_ACTIONS = Object.freeze({'vrroom-live-personmenu': true, 'vrroom-live-roomaction': true});

class Panel {
    /**
     * Constructor.
     *
     * @param {HTMLElement} container The vrroom-liveroom section.
     * @param {Object} options {cmid, live, secure, video, str(key, a), handlers: {join(room), leave, mic,
     *     mute, ptt, talk, mutepeer, groupchange, cam, hidevideo}}
     */
    constructor(container, options) {
        this.container = container;
        this.options = options;
        this.handlers = options.handlers || {};
        this.str = options.str;
        this.rendered = false;
        this.joined = false;
        this.novoice = false;
        this.video = !!options.video;
        this.cambusy = false;
        this.busy = false;
        this.talking = false;
        this.listseq = 0;
        this.listeners = [];
        this.roomlist = !!(options.live && options.live.roomlist === true);
        this.roomsseq = 0;
        this.canstart = false;
        // The one-line summary once joined: the room's name, the number of people, details open or not.
        this.roomname = '';
        this.peoplecount = 0;
        this.expanded = false;
    }

    /**
     * Render the panel and wire its controls.
     *
     * @returns {Promise}
     */
    render() {
        const live = this.options.live || {};
        const groups = Array.isArray(live.groups) ? live.groups : [];
        const defaultgroupid = Number(live.defaultgroupid) || 0;
        const context = {
            cmid: this.options.cmid,
            canjoin: !!live.canjoin,
            // A teacher's room actions of the person menu (0.2.6): Bring everyone here, Everyone follow me, Stop.
            canmoderate: this.options.canmoderate === true,
            nogroup: live.reason === 'nogroup',
            secure: !!this.options.secure,
            video: this.video,
            hasgroups: !!live.canjoin && groups.length > 0,
            groups: groups.map((g) => ({
                id: Number(g.id) || 0,
                name: String(g.name || ''),
                selected: (Number(g.id) || 0) === defaultgroupid,
            })),
            maxpeers: Number(live.maxpeers) || 0,
            count: 0,
            notice: String(live.notice || ''),
            noticeshort: String(live.noticeshort || ''),
            roomlist: this.roomlist,
        };
        return Templates.renderForPromise('vrroomruntime_builtin/liveroom', context).then(({html, js}) => {
            Templates.replaceNodeContents(this.container, html, js);
            this.container.classList.remove('d-none');
            this.rendered = true;
            this.wire();
            return undefined;
        });
    }

    /**
     * Listen to the panel's controls.
     */
    wire() {
        const listen = (target, type, fn) => {
            if (!target) {
                return;
            }
            target.addEventListener(type, fn);
            this.listeners.push(() => target.removeEventListener(type, fn));
        };
        listen(this.container, 'click', (e) => {
            const button = e.target.closest('[data-action]');
            if (!button || !this.container.contains(button) || button.disabled) {
                return;
            }
            const name = button.dataset.action;
            if (name === 'vrroom-live-noticemore') {
                e.preventDefault();
                this.toggleNotice(button);
            } else if (name === 'vrroom-live-details') {
                e.preventDefault();
                this.expanded = !this.expanded;
                this.showSummary();
            } else if (name === 'vrroom-live-join') {
                e.preventDefault();
                this.call('join');
            } else if (name === 'vrroom-live-joinroom') {
                e.preventDefault();
                const room = wholeNumber(button.dataset.room);
                if (room > 0) {
                    this.call('join', room);
                }
            } else if (name === 'vrroom-live-start') {
                e.preventDefault();
                this.call('join', 0);
            } else if (name === 'vrroom-live-leave') {
                e.preventDefault();
                this.call('leave');
            } else if (name === 'vrroom-live-mic') {
                e.preventDefault();
                this.call('mic');
            } else if (name === 'vrroom-live-mute') {
                e.preventDefault();
                this.call('mute');
            } else if (name === 'vrroom-live-cam') {
                e.preventDefault();
                this.call('cam');
            } else if (name === 'vrroom-live-hidevideo') {
                e.preventDefault();
                const item = button.closest('[data-peerid]');
                if (item) {
                    this.call('hidevideo', item.dataset.peerid);
                }
            } else if (PERSON_ACTIONS[name]) {
                e.preventDefault();
                this.personClick(name, button);
            } else if (name === 'vrroom-live-mutepeer') {
                e.preventDefault();
                const item = button.closest('[data-peerid]');
                if (item) {
                    this.call('mutepeer', item.dataset.peerid);
                }
            }
        });
        if (this.roomlist) {
            listen(part(this.container, 'vrroom-live-group'), 'change', () => {
                this.call('groupchange');
            });
        }
        listen(part(this.container, 'vrroom-live-ptt'), 'change', (e) => {
            this.call('ptt', !!e.target.checked);
        });
        const talk = action(this.container, 'vrroom-live-talk');
        const press = (e) => {
            if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') {
                return;
            }
            if (e.type === 'keydown' || e.type === 'pointerdown') {
                e.preventDefault();
            }
            if (!this.talking) {
                this.call('talk', true);
            }
        };
        const release = (e) => {
            if (e.type === 'keyup' && e.key !== ' ' && e.key !== 'Enter') {
                return;
            }
            if (this.talking) {
                this.call('talk', false);
            }
        };
        listen(talk, 'pointerdown', press);
        listen(talk, 'keydown', press);
        ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach((type) => listen(talk, type, release));
    }

    /**
     * The person menu's buttons in the panel: Actions beside a person, a teacher's room actions.
     *
     * @param {string} name The button's data-action.
     * @param {HTMLElement} button The button.
     */
    personClick(name, button) {
        if (name === 'vrroom-live-roomaction') {
            this.call('roomaction', button.dataset.what);
            return;
        }
        const item = button.closest('[data-peerid]');
        if (item) {
            this.call('personmenu', item.dataset.peerid);
        }
    }

    /**
     * Call a handler, if the controller gave one.
     *
     * @param {string} name Handler name.
     * @param {*} value Argument.
     */
    call(name, value) {
        const fn = this.handlers[name];
        if (typeof fn === 'function') {
            fn(value);
        }
    }

    /**
     * The group room chosen in the select, or 0 for the default room.
     *
     * @returns {number}
     */
    getGroupId() {
        const select = this.rendered ? part(this.container, 'vrroom-live-group') : null;
        return select ? (Number(select.value) || 0) : 0;
    }

    /**
     * Show the panel as joined (leave button, voice controls, people) or not.
     *
     * @param {boolean} joined Joined.
     */
    setJoined(joined) {
        const changed = this.joined !== !!joined;
        this.joined = !!joined;
        if (!this.rendered) {
            return;
        }
        // Move the focus only when it was in the panel (or nowhere): never out of the 3D room.
        const active = document.activeElement;
        const focushere = !active || active === document.body || this.container.contains(active);
        const join = action(this.container, 'vrroom-live-join');
        const leave = action(this.container, 'vrroom-live-leave');
        if (join) {
            join.classList.toggle('d-none', this.joined);
        }
        if (leave) {
            leave.classList.toggle('d-none', !this.joined);
        }
        const teacher = part(this.container, 'vrroom-live-teacher');
        if (teacher) {
            teacher.classList.toggle('d-none', !this.joined);
        }
        const select = part(this.container, 'vrroom-live-group');
        if (select) {
            select.disabled = this.joined || this.busy;
        }
        part(this.container, 'vrroom-live-voice').classList.toggle('d-none', !this.joined || this.novoice);
        part(this.container, 'vrroom-live-people').classList.toggle('d-none', !this.joined);
        const rooms = part(this.container, 'vrroom-live-rooms');
        if (rooms) {
            rooms.classList.toggle('d-none', this.joined);
        }
        if (!this.joined) {
            this.setTalking(false);
            this.setSelfVideo(null);
            this.listseq++;
            part(this.container, 'vrroom-live-participants').textContent = '';
            this.setCurrentRoom('');
            this.roomname = '';
            this.peoplecount = 0;
        }
        if (changed) {
            // Each join starts as one line.
            this.expanded = false;
        }
        this.showSummary();
        this.setBusy(this.busy);
        if (this.roomlist && changed && focushere) {
            const target = this.joined ? leave : part(this.container, 'vrroom-live-roomsheading');
            if (target) {
                target.focus();
            }
        }
    }

    /**
     * Give the summary line the name of the room one is in ('' for the activity's only room).
     *
     * @param {string} name Plain text, for example "Room 2".
     */
    setRoomName(name) {
        this.roomname = String(name || '');
        this.showSummary();
    }

    /**
     * Collapse the panel to its one-line summary once joined, or show all of it (not joined, or the
     * details opened), and write the summary: "You are in Room 1 · 2 people".
     */
    showSummary() {
        if (!this.rendered) {
            return;
        }
        const collapsed = this.joined && !this.expanded;
        this.container.classList.toggle('vrroom-liveroom-joined', this.joined);
        this.container.classList.toggle('vrroom-liveroom-collapsed', collapsed);
        const text = part(this.container, 'vrroom-live-summarytext');
        if (text) {
            const where = this.roomname ? this.str('livesummaryroom', this.roomname) : this.str('livesummaryjoined');
            const parts = [where];
            if (this.peoplecount === 1) {
                parts.push(this.str('livesummaryone'));
            } else if (this.peoplecount > 1) {
                parts.push(this.str('livesummarypeople', this.peoplecount));
            }
            text.textContent = parts.join(' · ');
        }
        const details = action(this.container, 'vrroom-live-details');
        if (details) {
            details.textContent = this.str(collapsed ? 'livedetailsshow' : 'livedetailshide');
            details.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        }
    }

    /**
     * Show the room one is in ('' hides the line).
     *
     * @param {string} text Plain text, for example "You are in Room 2.".
     */
    setCurrentRoom(text) {
        if (!this.rendered) {
            return;
        }
        const current = part(this.container, 'vrroom-live-current');
        if (current) {
            current.textContent = text || '';
            current.classList.toggle('d-none', !text);
        }
    }

    /**
     * Show the list of rooms (a live_rooms answer). Answers that arrive after a later call, or while
     * joined, are dropped.
     *
     * @param {Object} answer live_rooms result {roommode, maxrooms, rooms, canstart, startreason}.
     * @returns {Promise}
     */
    setRooms(answer) {
        if (!this.rendered || !this.roomlist) {
            return Promise.resolve();
        }
        const seq = ++this.roomsseq;
        const dynamic = answer && answer.roommode === 'dynamic';
        const list = answer && Array.isArray(answer.rooms) ? answer.rooms : [];
        const rooms = list.filter((room) => room && wholeNumber(room.number) > 0)
            .map((room) => ({
                number: wholeNumber(room.number),
                name: String(room.name || ''),
                count: wholeNumber(room.count),
                capacity: wholeNumber(room.capacity),
                joinable: !!room.joinable,
                overcapacity: !!room.overcapacity,
            }));
        this.canstart = dynamic && !!answer.canstart;
        const context = {
            cmid: this.options.cmid,
            rooms: rooms,
            hasrooms: rooms.length > 0,
            dynamic: dynamic,
            norooms: dynamic && rooms.length === 0,
            allfull: !dynamic && rooms.length > 0 && rooms.every((room) => !room.joinable),
            canstart: this.canstart,
            startlimit: dynamic && !this.canstart && answer.startreason === 'limit',
            maxrooms: wholeNumber(answer ? answer.maxrooms : 0),
            busy: this.busy,
        };
        const pending = new Pending('vrroomruntime_builtin/live/panel:rooms');
        return Templates.renderForPromise('vrroomruntime_builtin/liveroomlist', context).then(({html, js}) => {
            const body = this.rendered ? part(this.container, 'vrroom-live-roomsbody') : null;
            if (seq !== this.roomsseq || !body) {
                return undefined;
            }
            // Keep the keyboard focus on a like control if the one that had it went away.
            const active = document.activeElement;
            let refocus = null;
            if (active && body.contains(active) && active.dataset) {
                refocus = {action: active.dataset.action || '', room: active.dataset.room || ''};
            }
            // Template output only: every value is escaped by Mustache. Patched in, not replaced: what did not
            // change stays the same element (see patchChildren).
            const drawn = document.createElement('div');
            drawn.innerHTML = html;
            patchChildren(body, drawn);
            Templates.runTemplateJS(js);
            this.setBusy(this.busy);
            if (refocus && !active.isConnected) {
                let target = null;
                if (refocus.action === 'vrroom-live-joinroom') {
                    target = body.querySelector(`[data-action="vrroom-live-joinroom"][data-room="${wholeNumber(refocus.room)}"]`);
                } else if (refocus.action === 'vrroom-live-start') {
                    target = action(body, 'vrroom-live-start');
                }
                if (!target || target.disabled) {
                    target = part(this.container, 'vrroom-live-roomsheading');
                }
                if (target) {
                    target.focus();
                }
            }
            return undefined;
        }).then(() => {
            pending.resolve();
            return undefined;
        }, (error) => {
            pending.resolve();
            throw error;
        });
    }

    /**
     * Show or hide the full privacy notice under its short form ("More" / "Less").
     *
     * @param {HTMLElement} button The toggle.
     */
    toggleNotice(button) {
        const full = part(this.container, 'vrroom-live-noticefull');
        if (!full) {
            return;
        }
        const open = full.classList.contains('d-none');
        full.classList.toggle('d-none', !open);
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
        button.textContent = this.str(open ? 'livenoticeless' : 'livenoticemore');
    }

    /**
     * Show or hide the voice controls (a transport without voice hides them).
     *
     * @param {boolean} available Voice can be used in this room.
     */
    setVoiceAvailable(available) {
        this.novoice = !available;
        if (!this.rendered) {
            return;
        }
        part(this.container, 'vrroom-live-voice').classList.toggle('d-none', !available || !this.joined);
    }

    /**
     * Show whether the voice service can be reached: while it cannot, the microphone and Mute
     * buttons are disabled (greyed; the reason in their tooltip and description), and a warning
     * says why (the others cannot hear you, nor you them).
     *
     * @param {boolean} reachable Voice works (or is not known not to).
     * @param {string} message Plain text shown while it does not ('' for none).
     */
    setVoiceReachable(reachable, message) {
        this.voicedown = reachable ? '' : String(message || '');
        this.voiceunreachable = !reachable;
        if (this.lastvoicestate) {
            // The buttons go back to the voice state when voice comes back.
            this.setVoiceState(this.lastvoicestate);
        } else {
            this.applyVoiceReach();
        }
    }

    /**
     * Draw the voice reachability of setVoiceReachable() on the mic button and its note.
     */
    applyVoiceReach() {
        if (!this.rendered) {
            return;
        }
        const voice = part(this.container, 'vrroom-live-voice');
        const down = !!this.voiceunreachable;
        let note = voice ? voice.querySelector('.vrroom-live-voicenote') : null;
        if (down && voice && !note) {
            note = document.createElement('p');
            note.className = 'vrroom-live-voicenote alert alert-warning small py-2 mb-2';
            note.id = 'vrroom-live-voicenote-' + Math.random().toString(36).slice(2, 10);
            note.setAttribute('role', 'status');
            voice.insertBefore(note, voice.firstChild);
        }
        if (note) {
            note.textContent = down ? this.voicedown : '';
            note.classList.toggle('d-none', !down);
        }
        const reason = down ? this.str('livevoicedisabled') : '';
        ['vrroom-live-mic', 'vrroom-live-mute', 'vrroom-live-talk'].forEach((name) => {
            const button = action(this.container, name);
            if (!button) {
                return;
            }
            if (down) {
                button.disabled = true;
                button.setAttribute('title', reason);
                if (note) {
                    button.setAttribute('aria-describedby', note.id);
                }
                return;
            }
            button.removeAttribute('title');
            button.removeAttribute('aria-describedby');
            if (name === 'vrroom-live-mic') {
                button.disabled = false;
            }
        });
    }

    /**
     * Show or hide the camera controls (hidden entirely when webcams are not allowed).
     *
     * @param {boolean} available Webcams can be used in this room.
     */
    setVideoAvailable(available) {
        this.video = !!available;
        if (!this.rendered) {
            return;
        }
        const cam = part(this.container, 'vrroom-live-camcontrol');
        if (cam) {
            cam.classList.toggle('d-none', !this.video);
        }
        if (!this.video) {
            this.setSelfVideo(null);
        }
    }

    /**
     * Disable the Camera button while the browser asks for the camera.
     *
     * @param {boolean} busy Busy.
     */
    setCamBusy(busy) {
        this.cambusy = !!busy;
        if (!this.rendered) {
            return;
        }
        const cam = action(this.container, 'vrroom-live-cam');
        if (cam) {
            cam.disabled = this.cambusy;
            cam.setAttribute('aria-busy', this.cambusy ? 'true' : 'false');
        }
    }

    /**
     * Show the own camera in the small self view, or hide it (null).
     *
     * @param {MediaStream|null} stream The own camera stream.
     */
    setSelfVideo(stream) {
        if (!this.rendered) {
            return;
        }
        const video = part(this.container, 'vrroom-live-selfview');
        if (!video) {
            return;
        }
        const show = !!stream && this.video;
        try {
            if (video.srcObject !== (show ? stream : null)) {
                video.srcObject = show ? stream : null;
            }
        } catch (e) {
            // No srcObject: no self view.
        }
        video.classList.toggle('d-none', !show);
        if (show && typeof video.play === 'function') {
            Promise.resolve(video.play()).catch(() => undefined);
        }
    }

    /**
     * Disable the join and leave buttons while a join or leave runs.
     *
     * @param {boolean} busy Busy.
     */
    setBusy(busy) {
        this.busy = !!busy;
        if (!this.rendered) {
            return;
        }
        ['vrroom-live-join', 'vrroom-live-leave'].forEach((name) => {
            const button = action(this.container, name);
            if (button) {
                button.disabled = this.busy;
            }
        });
        this.container.querySelectorAll('[data-action="vrroom-live-joinroom"]').forEach((button) => {
            button.disabled = this.busy;
        });
        const start = action(this.container, 'vrroom-live-start');
        if (start) {
            start.disabled = this.busy || !this.canstart;
        }
        const select = part(this.container, 'vrroom-live-group');
        if (select) {
            select.disabled = this.joined || this.busy;
        }
    }

    /**
     * Show a status line (plain text; '' clears it).
     *
     * @param {string} text The text.
     */
    setStatus(text) {
        if (!this.rendered) {
            return;
        }
        part(this.container, 'vrroom-live-status').textContent = text || '';
    }

    /**
     * Show the own voice state on the controls.
     *
     * @param {Object} state {micstate: 'off'|'on'|'muted', muted: bool, ptt: bool, camstate: 'off'|'on'}
     */
    setVoiceState(state) {
        if (!this.rendered) {
            return;
        }
        this.lastvoicestate = state;
        const mic = action(this.container, 'vrroom-live-mic');
        const mute = action(this.container, 'vrroom-live-mute');
        const ptt = part(this.container, 'vrroom-live-ptt');
        const talk = action(this.container, 'vrroom-live-talk');
        const on = state.micstate !== 'off';
        if (mic) {
            mic.textContent = this.str(on ? 'livemicoff' : 'livemicon');
            mic.classList.toggle('btn-outline-primary', !on);
            mic.classList.toggle('btn-primary', on);
        }
        if (mute) {
            mute.disabled = !on;
            mute.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
            mute.textContent = this.str(state.muted ? 'liveunmute' : 'livemute');
        }
        if (ptt) {
            ptt.checked = !!state.ptt;
        }
        if (talk) {
            talk.classList.toggle('d-none', !state.ptt);
            talk.disabled = !on || !!state.muted;
        }
        const cam = action(this.container, 'vrroom-live-cam');
        if (cam) {
            const camon = state.camstate === 'on';
            cam.textContent = this.str(camon ? 'livecamon' : 'livecamoff');
            cam.setAttribute('aria-pressed', camon ? 'true' : 'false');
            cam.classList.toggle('btn-outline-primary', !camon);
            cam.classList.toggle('btn-primary', camon);
            cam.disabled = this.cambusy;
        }
        this.applyVoiceReach();
    }

    /**
     * Show the talk button as pressed (push-to-talk) or not.
     *
     * @param {boolean} talking Pressed.
     */
    setTalking(talking) {
        this.talking = !!talking;
        if (!this.rendered) {
            return;
        }
        const talk = action(this.container, 'vrroom-live-talk');
        if (talk) {
            talk.setAttribute('aria-pressed', this.talking ? 'true' : 'false');
            talk.classList.toggle('active', this.talking);
        }
    }

    /**
     * Show the people in the room.
     *
     * @param {Object[]} people Contexts of vrroomruntime_builtin/liveparticipant, oneself first.
     * @returns {Promise}
     */
    setParticipants(people) {
        if (!this.rendered || !this.joined) {
            return Promise.resolve();
        }
        const seq = ++this.listseq;
        this.peoplecount = people.length;
        this.showSummary();
        const count = part(this.container, 'vrroom-live-count');
        if (count) {
            count.textContent = this.str('liveparticipants', people.length);
        }
        const pending = new Pending('vrroomruntime_builtin/live/panel:participants');
        return Promise.all(people.map((person) => Templates.renderForPromise('vrroomruntime_builtin/liveparticipant', person)))
            .then((results) => {
                if (seq !== this.listseq || !this.joined) {
                    return undefined;
                }
                const html = results.map((r) => r.html).join('');
                const js = results.map((r) => r.js).join(';');
                // Template output only: every value is escaped by Mustache.
                Templates.replaceNodeContents(part(this.container, 'vrroom-live-participants'), html, js);
                return undefined;
            })
            .then(() => {
                pending.resolve();
                return undefined;
            }, (error) => {
                pending.resolve();
                throw error;
            });
    }

    /**
     * Switch the speaking indicators.
     *
     * @param {Function} isSpeaking (peerid) => boolean
     */
    setSpeaking(isSpeaking) {
        if (!this.rendered || !this.joined) {
            return;
        }
        part(this.container, 'vrroom-live-participants').querySelectorAll('[data-peerid]').forEach((item) => {
            const indicator = item.querySelector('.vrroom-live-speaking');
            if (indicator) {
                indicator.classList.toggle('vrroom-live-speaking-on', !!isSpeaking(item.dataset.peerid));
            }
        });
    }

    /**
     * Stop listening and empty the panel.
     */
    destroy() {
        this.setSelfVideo(null);
        this.listeners.forEach((fn) => fn());
        this.listeners = [];
        this.listseq++;
        this.roomsseq++;
        if (this.rendered) {
            this.container.textContent = '';
            this.container.classList.add('d-none');
        }
        this.rendered = false;
    }
}

/**
 * Create the live room panel.
 *
 * @param {HTMLElement} container The vrroom-liveroom section.
 * @param {Object} options {cmid, live, secure, video, str(key, a), handlers}
 * @returns {Panel}
 */
export const createPanel = (container, options) => new Panel(container, options);
