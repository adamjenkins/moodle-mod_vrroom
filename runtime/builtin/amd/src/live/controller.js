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
 * The live room of one launch: joins and leaves through a transport, runs the voice chat, the
 * webcams and the panel, and passes poses, states and videos between the transport and the avatar
 * layer of the viewer (the layer registers with attachVideoSink() to get setVideo/setLocalVideo).
 *
 * Only the transport interface (live/transport) is used, so another transport (Phase 4) can be
 * chosen by config.live.transport without changing the avatars, the voice or the panel.
 *
 * @module     vrroomruntime_builtin/live/controller
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Pending from 'core/pending';
import {chooseDriver} from 'vrroomruntime_builtin/live/driver';
import {unlinkedIn} from 'vrroomruntime_builtin/live/worldsync';
import {getStrings} from 'core/str';
import {Emitter} from 'vrroomruntime_builtin/live/transport';
import {createMeshTransport} from 'vrroomruntime_builtin/live/mesh';
import {MAX_EXHIBITS} from 'vrroomruntime_builtin/live/codec';
import {createVoice} from 'vrroomruntime_builtin/live/voice';
import {fetchRooms} from 'vrroomruntime_builtin/live/signalling';
import {createPanel} from 'vrroomruntime_builtin/live/panel';
import {createHudLive} from 'vrroomruntime_builtin/live/hudlive';
import {createPersonLive} from 'vrroomruntime_builtin/live/personlive';
import {attemptEnded, roomRemoved, listCapacity, mutePeerOf} from 'vrroomruntime_builtin/live/roomstatus';
import {cameraErrorReason, peerActionOf} from 'vrroomruntime_builtin/live/videostate';
import {fallbackOf, showFallbackPill, hideFallbackPill, showSoloRoom, SOLO_REASONS} from 'vrroomruntime_builtin/live/fallback';
import {region, announce, plainText, startScene, showStageNotice, closeStageNotice, MIC_OFF_PATH}
    from 'vrroomruntime_builtin/util';

/** Strings of the live room (all in vrroomruntime_builtin). */
const STRINGS = [
    'errorlivebusy', 'errorlivedisabled', 'errorlivenoroom', 'errorlivenotallowed', 'errorliveroomgone',
    'errorliveroomlimit', 'errorliveroomnotfound',
    'livealone', 'liveclosed', 'liveconnectfailed', 'liveconnectfailednoservers', 'liveconnecting', 'livecurrentroom',
    'livefull', 'livejoined',
    'livejoinfailed', 'livejoining', 'liveleft', 'livemicdenied', 'livemicinsecure', 'livemicoff',
    'livemicon', 'livemicstate_muted', 'livemicstate_off', 'livemicstate_on', 'livemute',
    'livemutepeer', 'liveparticipants', 'livepeerjoined', 'livepeerleft', 'livereconnecting',
    'livereplaced', 'liveroomslistfailed', 'liveunmute', 'liveunmutepeer', 'livewhere3d', 'livewherear',
    'livewherelist', 'livewheremr', 'livewhereroom', 'livewherevr', 'liveyou',
    'liveoff', 'liveattemptended', 'liveroomremoved', 'liveremoved', 'liveactions',
    'livecambusy', 'livecamdenied', 'livecamerror', 'livecaminsecure', 'livecamnone', 'livecamoff', 'livecamon',
    'livecamstate_on', 'livehidevideopeer', 'liveshowvideopeer', 'livevoiceunreachable',
    'livevoiceoff', 'livevoicedisabled', 'noticeclose', 'livenoticemore', 'livenoticeless', 'livepeople',
    'livedetailshide', 'livedetailsshow', 'livesummaryjoined', 'livesummaryone', 'livesummarypeople', 'livesummaryroom',
];

/** Camera failure reasons (live/videostate cameraErrorReason) → strings. */
const CAMERA_FAILURES = {
    insecure: 'livecaminsecure',
    denied: 'livecamdenied',
    nocamera: 'livecamnone',
    busy: 'livecambusy',
    error: 'livecamerror',
};

/** Per-person buttons whose focus is kept when the list of people is drawn again. */
const PEER_ACTIONS = ['vrroom-live-mutepeer', 'vrroom-live-hidevideo'];

/** Transports by config.live.transport. */
const TRANSPORTS = {
    mesh: createMeshTransport,
};

/** AMD modules a launch config may name as its transport: another run mode's module. */
const TRANSPORT_MODULE = /^vrroomruntime_[a-z][a-z0-9_]*\/[a-z][a-z0-9_]*(\/[a-z][a-z0-9_]*)*$/;

/**
 * The transport factory for a live block: a built-in transport by name, or the createTransport
 * export of the AMD module the run mode names in transportmodule (loaded on first use).
 *
 * @param {Object} liveconfig config.live
 * @returns {Promise<Function|null>}
 */
const loadTransportFactory = (liveconfig) => {
    const builtin = TRANSPORTS[liveconfig.transport || 'mesh'];
    if (builtin) {
        return Promise.resolve(builtin);
    }
    const name = typeof liveconfig.transportmodule === 'string' ? liveconfig.transportmodule : '';
    if (!TRANSPORT_MODULE.test(name)) {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        // RequireJS loads a module by a name known only at run time (core: lib/amd/src/chart_builder.js).
        window.require([name], (module) => {
            resolve(module && typeof module.createTransport === 'function' ? module.createTransport : null);
        }, () => resolve(null));
    });
};

/** Modes a state message may carry. */
const MODES = ['3d', 'vr', 'mr', 'ar', 'list'];

/** How many poses a peer's clock offset is taken over. */
const CLOCK_SAMPLES = 20;

/** How often the own state is sent again, and the panel refreshed (ms). */
const STATE_INTERVAL = 5000;

/** Milliseconds between two sends of the shared actors while this browser drives them (5 Hz). */
const ACTOR_INTERVAL = 200;

/** How often the speaking indicators are updated (ms). */
const SPEAKING_INTERVAL = 250;

/** After this long without a connection, a person is shown as "could not connect" (ms). */
const CONNECT_TIMEOUT = 20000;

/** How often the list of rooms is loaded again while not joined, by default and at most/least (ms). */
const ROOMS_INTERVAL = 5000;
const ROOMS_MIN_INTERVAL = 3000;
const ROOMS_MAX_INTERVAL = 30000;

/** Largest pose sequence number before it wraps. */
const MAX_SEQ = 2147483647;

/** Transport failure reasons → strings. */
const FAILURES = {
    disabled: 'errorlivedisabled',
    noroom: 'errorlivenoroom',
    busy: 'errorlivebusy',
    notallowed: 'errorlivenotallowed',
};

/** Error codes of live_join → failure reasons (when a transport rejects instead of reporting). */
const ERRORCODES = {
    errorliveroomfull: 'full',
    errorlivedisabled: 'disabled',
    errorlivenoroom: 'noroom',
    errorlivebusy: 'busy',
    errorlivenotallowed: 'notallowed',
    errorliveroomnotfound: 'noroom',
    errorliveroomgone: 'roomgone',
    errorliveroomlimit: 'limit',
};

/**
 * Clamp the interval a live_rooms answer asks for.
 *
 * @param {*} interval Milliseconds from the server.
 * @returns {number}
 */
const roomsInterval = (interval) => {
    const value = Number(interval);
    if (!isFinite(value) || value <= 0) {
        return ROOMS_INTERVAL;
    }
    return Math.min(ROOMS_MAX_INTERVAL, Math.max(ROOMS_MIN_INTERVAL, Math.round(value)));
};

/**
 * Whether keyboard focus is in a text field, where T must type a T.
 *
 * @param {EventTarget} target The event target.
 * @returns {boolean}
 */
const isTyping = (target) => {
    if (!target || !target.tagName) {
        return false;
    }
    const tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || !!target.isContentEditable;
};

/**
 * The live room of one launch.
 */
class LiveController extends Emitter {
    /**
     * Constructor.
     *
     * @param {HTMLElement} root The VR room root.
     * @param {Object} config Launch config (with config.live).
     * @param {Object} session The session (vrroomruntime_builtin/session).
     */
    constructor(root, config, session) {
        super();
        this.root = root;
        this.config = config;
        this.session = session;
        this.liveconfig = config.live;
        this.transport = null;
        this.unbind = [];
        // Webcams: allowed by the site and the activity (live config 'video', contract 4).
        this.videoallowed = this.liveconfig.video === true;
        this.voice = createVoice(null, {video: this.videoallowed});
        // Who shows the videos (the avatar layer): {setVideo(peerid, stream|null), setLocalVideo(stream|null)}.
        this.videosinks = new Set();
        this.panel = null;
        this.strings = {};
        this.joined = false;
        this.joining = false;
        this.leaving = null;
        this.destroyed = false;
        this.mode = 'list';
        const first = startScene(config);
        this.sceneid = first ? String(first.id) : '';
        this.seq = 0;
        // Shared actors ("actors1"): what this browser drives, the last own pose and when it went.
        this.actors = null;
        this.lastpose = null;
        this.lastposeat = 0;
        this.actortimer = null;
        this.names = new Map();
        // Exhibits ("exhibit1"): the own last record of each exhibit changed, most recent last; each peer's clock
        // offset (the smallest arrival - sent time of its last poses, in ms).
        this.exhibits = new Map();
        // The own raised hand and, for a presenter, the floor and questions record ("floor1").
        this.hand = false;
        this.floor = null;
        // The own dance ("dance1"): {m, s, n} while a move plays, null otherwise.
        this.dance = null;
        // The own walk goal ("goal1"): {x, z} while walking to a standing place, null otherwise.
        this.goal = null;
        // How this person flies ("fly1"): 'fly', 'noclip', or null on the ground.
        this.flight = null;
        // The last poke this person gave ("poke1"): {p, at, d, s, n, b}, or null.
        this.poke = null;
        // Seen in the follow view (sent as ft with "fly1"): their avatar faces the way it walks (VR avatar's FOLLOW_FACE).
        this.facetravel = false;
        this.clockoffsets = new Map();
        this.peerstates = new Map();
        // Shared actors' driver (live/driver): when each peer last sent actors, and this tab's visibility.
        this.actorsat = new Map();
        this.tabhidden = false;
        // Not ready to drive (live/worldsync: away, or new to the room without its snapshot yet).
        this.notready = false;
        // Since when this browser's frames are too slow (ms, 0: not slow): it drives only when nobody faster does.
        this.slowsince = 0;
        this.drovescene = '';
        // Each change of a room's driver as this browser chose it, with what it chose from (test hook: why it changed).
        this.driverlog = [];
        this.lastdriver = new Map();
        this.tabbackat = 0;
        this.joinedat = 0;
        this.firstseen = new Map();
        this.statuskey = '';
        this.statetimer = null;
        this.speakingtimer = null;
        this.refreshtimer = null;
        this.refreshpending = null;
        // The list of rooms (several rooms per activity): shown and refreshed while not joined.
        this.roomlist = this.liveconfig.roomlist === true;
        this.roomstimer = null;
        this.roomsseq = 0;
        this.roomsfailed = false;
        this.failureshown = false;
        this.roomname = '';
        // The room joined ({groupid, number}), and the one just closed for this user (its cause is
        // looked for in the next list of rooms).
        this.room = null;
        this.closedroom = null;
        // The room asked for in the running join, and the last list of rooms (for the current room size).
        this.joinroom = 0;
        this.lastrooms = null;
        // Joining is not offered (the string key says why); with lockoutretry the list is still
        // asked for now and then, and joining comes back when live mode is turned on again.
        this.lockout = '';
        this.lockoutretry = false;
        // The live controls in the room's HUD (fullscreen).
        this.hud = createHudLive(root, this);
        // The person menu (0.2.6): follow, messages, mutes, teachers' actions, one-to-one and group talks.
        this.persons = createPersonLive(this);

        this.voice.on('micstate', () => {
            this.sendState();
            this.updateVoiceControls();
            this.scheduleRefresh();
        });
        this.voice.on('camstate', (detail) => {
            const stream = detail && detail.stream ? detail.stream : null;
            this.sendState();
            this.updateVoiceControls();
            this.scheduleRefresh();
            this.videosinks.forEach((sink) => this.callSink(sink, 'setLocalVideo', [stream]));
            if (this.panel) {
                this.panel.setSelfVideo(stream);
            }
        });
        this.voice.on('video', (detail) => {
            const stream = detail.stream || null;
            this.videosinks.forEach((sink) => this.callSink(sink, 'setVideo', [detail.peerid, stream]));
            this.emit('video', {peerid: detail.peerid, stream: stream});
        });

        this.onPageHide = () => {
            // The camera light goes out with the page.
            this.voice.disableCam();
            if (this.transport && (this.joined || this.joining)) {
                try {
                    this.transport.leaveOnUnload();
                } catch (e) {
                    // Best effort: the presence times out after 20 seconds anyway.
                }
            }
        };
        window.addEventListener('pagehide', this.onPageHide);

        this.onKeyDown = (e) => {
            if (!this.isTalkKey(e)) {
                return;
            }
            this.voice.talk(true);
            if (this.panel) {
                this.panel.setTalking(true);
            }
        };
        this.onKeyUp = (e) => {
            if (!this.isTalkKey(e)) {
                return;
            }
            this.voice.talk(false);
            if (this.panel) {
                this.panel.setTalking(false);
            }
        };
        this.onBlur = () => {
            if (this.voice.isPushToTalk()) {
                this.voice.talk(false);
                if (this.panel) {
                    this.panel.setTalking(false);
                }
            }
        };
        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('blur', this.onBlur);

        this.onVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                if (!this.joined && !this.joining && !this.lockout) {
                    // The attempt may have been finished in another window meanwhile.
                    this.checkAttempt();
                }
                this.refreshRooms();
            } else {
                this.stopRoomsTimer();
            }
        };
        if (this.roomlist) {
            document.addEventListener('visibilitychange', this.onVisibilityChange);
        }
    }

    /**
     * A string of the live room, with {$a} replaced.
     *
     * @param {string} key String key.
     * @param {*} a Value for {$a}.
     * @returns {string} Plain text.
     */
    str(key, a) {
        const raw = Object.prototype.hasOwnProperty.call(this.strings, key) ? this.strings[key] : '';
        if (a === undefined) {
            return raw;
        }
        const value = String(a);
        return raw.replace(/\{\$a\}/g, () => value);
    }

    /**
     * Load the strings and render the panel into the vrroom-liveroom region.
     *
     * @returns {Promise}
     */
    render() {
        const container = region(this.root, 'vrroom-liveroom');
        if (!container || this.destroyed) {
            return Promise.resolve();
        }
        const pending = new Pending('vrroomruntime_builtin/live/controller:render');
        const handlers = {
            join: (room) => this.join(room).catch(Notification.exception),
            groupchange: () => this.refreshRooms(),
            leave: () => this.leave().catch(Notification.exception),
            mic: () => this.toggleMic(),
            mute: () => this.toggleMute(),
            ptt: (on) => this.setPushToTalk(on),
            talk: (on) => this.talk(on),
            mutepeer: (peerid) => this.toggleMutePeer(peerid),
            cam: () => this.toggleCam(),
            hidevideo: (peerid) => this.toggleHideVideo(peerid),
            // The person menu (personview.js listens).
            personmenu: (peerid) => this.emit('personmenuopen', {peerid: peerid}),
            roomaction: (what) => this.emit('personroom', {action: what}),
        };
        return getStrings(STRINGS.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((values) => {
            STRINGS.forEach((key, i) => {
                this.strings[key] = values[i];
            });
            this.panel = createPanel(container, {
                cmid: Number(this.liveconfig.cmid) || 0,
                live: this.liveconfig,
                secure: this.voice.canSend(),
                video: this.videoallowed,
                canmoderate: this.config.canmoderate === true,
                str: (key, a) => this.str(key, a),
                handlers: handlers,
            });
            return this.panel.render();
        }).then(() => {
            this.updateVoiceControls();
            if (this.lockout) {
                // Found out before the panel was there.
                this.setStatus(this.lockout);
                this.showJoining(false);
            }
            this.refreshRooms();
            pending.resolve();
            return undefined;
        }, (error) => {
            pending.resolve();
            throw error;
        });
    }

    /**
     * Load the list of rooms now, then again after the interval the server asks for. Runs only in
     * room-list mode, while not joined or joining and while the page is visible.
     */
    refreshRooms() {
        this.stopRoomsTimer();
        if (!this.roomlist || !this.panel || this.destroyed || this.joined || this.joining || !this.liveconfig.canjoin) {
            return;
        }
        if (this.lockout && !this.lockoutretry) {
            return;
        }
        if (document.visibilityState && document.visibilityState !== 'visible') {
            // Loaded again when the page is shown (visibilitychange).
            return;
        }
        const seq = ++this.roomsseq;
        const groupid = this.panel.getGroupId() || Number(this.liveconfig.defaultgroupid) || 0;
        const pending = new Pending('vrroomruntime_builtin/live/controller:rooms');
        const current = () => seq === this.roomsseq && !!this.panel && !this.destroyed && !this.joined && !this.joining;
        let interval = ROOMS_INTERVAL;
        fetchRooms(Number(this.liveconfig.cmid) || 0, groupid).then((answer) => {
            if (!current()) {
                return undefined;
            }
            interval = roomsInterval(answer ? answer.interval : 0);
            if (this.lockout) {
                // Live mode is on again.
                this.unlock();
            }
            this.lastrooms = answer || null;
            if (this.closedroom) {
                // Moved out because the teacher lowered the number of rooms: say so instead of "closed".
                const removed = roomRemoved(answer, this.closedroom);
                this.closedroom = null;
                if (removed && this.statuskey === 'liveclosed') {
                    this.setStatus('liveroomremoved');
                }
            }
            if (this.roomsfailed) {
                this.roomsfailed = false;
                if (this.statuskey === '' && this.panel) {
                    this.panel.setStatus('');
                }
            }
            return this.panel.setRooms(answer || {});
        }).catch((error) => {
            if (!current()) {
                return undefined;
            }
            const code = error && error.errorcode ? String(error.errorcode) : '';
            if (code === 'errorlivedisabled') {
                // The teacher turned live mode off: no stale list with Join buttons. Asked again
                // now and then (lockOut() schedules it), in case it is turned on again.
                if (this.lockout !== 'liveoff') {
                    this.lockOut('liveoff', true);
                }
                interval = ROOMS_MAX_INTERVAL;
                return undefined;
            }
            if (code === 'errorlivenotallowed') {
                this.lockOut('errorlivenotallowed', false);
                return undefined;
            }
            if (this.lockout) {
                // Already explained; keep asking quietly.
                interval = ROOMS_MAX_INTERVAL;
                return undefined;
            }
            // Shown on the status line only when it holds nothing else (a join failure stays); the
            // list is asked for again after the interval.
            if (this.panel && ((this.statuskey === '' && !this.failureshown) || this.roomsfailed)) {
                this.statuskey = '';
                this.roomsfailed = true;
                this.panel.setStatus(this.str('liveroomslistfailed'));
            }
            return undefined;
        }).then(() => {
            if (current() && (!this.lockout || this.lockoutretry)) {
                this.scheduleRooms(interval);
            }
            pending.resolve();
            return undefined;
        }).catch((error) => {
            // Only reached when scheduling the next load fails: the earlier catch handles the fetch.
            pending.resolve();
            Notification.exception(error);
        });
    }

    /**
     * Load the list of rooms again after a delay.
     *
     * @param {number} delay Milliseconds.
     */
    scheduleRooms(delay) {
        this.stopRoomsTimer();
        this.roomstimer = window.setTimeout(() => {
            this.roomstimer = null;
            this.refreshRooms();
        }, delay);
    }

    /**
     * Stop loading the list of rooms (answers still on their way are dropped).
     */
    stopRoomsTimer() {
        if (this.roomstimer) {
            window.clearTimeout(this.roomstimer);
            this.roomstimer = null;
        }
    }

    /**
     * Join a room. Call inside the Join click: it also starts the audio context.
     *
     * @param {number} [room] Room number from the list of rooms; 0 starts a new room. Left out with a
     *     single room per activity.
     * @returns {Promise}
     */
    join(room) {
        if (this.destroyed || this.joined || this.joining || !this.liveconfig.canjoin || this.lockout) {
            return Promise.resolve();
        }
        const number = Number(room);
        const roomnumber = isFinite(number) && number > 0 ? Math.floor(number) : 0;
        this.joinroom = roomnumber;
        this.closedroom = null;
        // Answers of the list that are on their way no longer matter.
        this.stopRoomsTimer();
        this.roomsseq++;
        this.roomsfailed = false;
        this.failureshown = false;
        this.roomname = '';
        // Inside the user gesture: browsers start audio only then.
        this.voice.ensureAudio();
        const pending = new Pending('vrroomruntime_builtin/live/controller:join');
        this.joining = true;
        if (this.panel) {
            this.panel.setBusy(true);
        }
        this.setStatus('livejoining');
        const groupid = this.panel ? this.panel.getGroupId() : 0;
        const liveconfig = Object.assign({}, this.liveconfig, {
            defaultgroupid: groupid || Number(this.liveconfig.defaultgroupid) || 0,
            groupid: groupid || Number(this.liveconfig.defaultgroupid) || 0,
            room: roomnumber,
        });
        const giveUp = () => {
            this.joining = false;
            if (this.panel) {
                this.panel.setBusy(false);
            }
            this.setStatus('livejoinfailed');
            this.refreshRooms();
        };
        return loadTransportFactory(this.liveconfig).then((factory) => {
            if (this.destroyed || !this.joining) {
                return undefined;
            }
            if (!factory) {
                giveUp();
                return undefined;
            }
            const transport = factory(liveconfig, {});
            this.bind(transport);
            return this.joinTransport(transport);
        }).catch((error) => {
            // The transport could not be created.
            giveUp();
            Notification.exception(error);
            return undefined;
        }).then(() => {
            pending.resolve();
            return undefined;
        });
    }

    /**
     * Join through a bound transport; a join failure is shown, not thrown.
     *
     * @param {Object} transport The transport (already bound).
     * @returns {Promise}
     */
    joinTransport(transport) {
        return Promise.resolve().then(() => transport.join()).then((result) => {
            if (this.transport !== transport) {
                return undefined;
            }
            if (result && result.self) {
                this.names.set(result.self.peerid, String(result.self.name || ''));
            }
            if (result && result.room && result.room.name) {
                this.roomname = String(result.room.name);
            }
            this.rememberRoom(result ? result.room : null);
            this.onJoined();
            return undefined;
        }).catch((error) => {
            if (this.transport !== transport) {
                return undefined;
            }
            const code = error && error.errorcode ? String(error.errorcode) : '';
            this.onFailed(ERRORCODES[code] || 'error');
            return undefined;
        });
    }

    /**
     * Leave the room.
     *
     * @returns {Promise}
     */
    leave() {
        // Out of the live room there is no voice to be off.
        this.voicedown = false;
        this.showVoiceInStage(false, '');
        if (this.leaving) {
            return this.leaving;
        }
        if (!this.transport) {
            return Promise.resolve();
        }
        const transport = this.transport;
        const pending = new Pending('vrroomruntime_builtin/live/controller:leave');
        if (this.panel) {
            this.panel.setBusy(true);
        }
        this.leaving = Promise.resolve().then(() => transport.leave()).catch(() => undefined).then(() => {
            if (this.transport === transport) {
                this.teardown('liveleft');
            }
            this.leaving = null;
            pending.resolve();
            return undefined;
        });
        return this.leaving;
    }

    /**
     * Whether this browser is in the room.
     *
     * @returns {boolean}
     */
    isJoined() {
        return this.joined;
    }

    /**
     * The others in the room.
     *
     * @returns {Object[]} Transport peers {peerid, name, kind, connected}.
     */
    getPeers() {
        return this.transport && this.joined ? this.transport.getPeers() : [];
    }

    /**
     * The name of a person in the room, as the server sent it.
     *
     * @param {string} peerid Peer id.
     * @returns {string} Plain text.
     */
    getPeerName(peerid) {
        return this.names.get(peerid) || '';
    }

    /**
     * The last state message of a person.
     *
     * @param {string} peerid Peer id.
     * @returns {Object|null}
     */
    getPeerState(peerid) {
        return this.peerstates.get(peerid) || null;
    }

    /**
     * The name of a room of the activity.
     *
     * @param {string} sceneid Scene id.
     * @returns {string} Plain text ('' when unknown).
     */
    getSceneName(sceneid) {
        const scenes = Array.isArray(this.config.scenes) ? this.config.scenes : [];
        const scene = scenes.find((s) => String(s.id) === String(sceneid));
        return scene ? plainText(scene.name) : '';
    }

    /**
     * Send the own pose to everyone in the room (dropped while not joined).
     *
     * @param {Object} pose {sc, m, h, l, r} in room coordinates.
     */
    broadcastPose(pose) {
        if (!this.joined || !this.transport || !pose) {
            return;
        }
        this.seq = this.seq >= MAX_SEQ ? 1 : this.seq + 1;
        const message = Object.assign({}, pose, {t: 'p', q: this.seq, ts: Date.now()});
        // Gestures ("hands1") go only where the transport carries them: the built-in mesh always
        // does; a companion (sync) transport says so with hasFeature().
        if (message.g && typeof this.transport.hasFeature === 'function' && !this.transport.hasFeature('hands1')) {
            delete message.g;
        }
        // The seat ("seats1") likewise: a companion that does not know it would drop the whole key.
        if (message.s && typeof this.transport.hasFeature === 'function' && !this.transport.hasFeature('seats1')) {
            delete message.s;
        }
        // The shared actors ride on the driver's poses, where the transport carries them.
        if (this.actors && this.sharesActors()) {
            message.a = this.actors;
        }
        this.lastpose = pose;
        this.lastposeat = Date.now();
        if (typeof pose.sc === 'string' && pose.sc && pose.sc !== this.sceneid && this.mode !== 'list') {
            this.sceneid = pose.sc;
            this.sendState();
            this.scheduleRefresh();
        }
        this.transport.broadcast('pose', message);
    }

    /**
     * The local view mode changed.
     *
     * @param {string} mode '3d', 'vr', 'mr', 'ar' or 'list'.
     * @param {string} [sceneid] The room shown now, when it changed.
     */
    setLocalMode(mode, sceneid) {
        const value = MODES.indexOf(mode) >= 0 ? mode : '3d';
        const changed = value !== this.mode || (typeof sceneid === 'string' && sceneid !== '' && sceneid !== this.sceneid);
        this.mode = value;
        if (typeof sceneid === 'string' && sceneid !== '') {
            this.sceneid = sceneid;
        }
        if (value === 'list') {
            this.voice.setSpatial(false);
        }
        if (changed) {
            this.sendState();
            this.scheduleRefresh();
        }
    }

    /**
     * Whether, in the live room, someone I can hear is speaking (the room's ambient sound ducks).
     *
     * @returns {boolean}
     */
    anyVoiceHeard() {
        return !!(this.joined && this.voice && this.voice.anyHeardSpeaking());
    }

    /**
     * The voice chat.
     *
     * @returns {Object} live/voice Voice.
     */
    getVoice() {
        return this.voice;
    }

    /**
     * Register who shows the videos: the avatar layer, with setVideo(peerid, stream|null) for the
     * face screens of the others' avatars and setLocalVideo(stream|null) for an optional self view.
     * The videos shown now are handed over at once.
     *
     * @param {Object} sink {setVideo, setLocalVideo} (either may be missing).
     * @returns {Function} Call it to unregister.
     */
    attachVideoSink(sink) {
        if (!sink || this.destroyed) {
            return () => undefined;
        }
        this.videosinks.add(sink);
        this.voice.getShownVideos().forEach((video) => this.callSink(sink, 'setVideo', [video.peerid, video.stream]));
        const local = this.voice.getLocalVideo();
        if (local) {
            this.callSink(sink, 'setLocalVideo', [local]);
        }
        return () => {
            this.videosinks.delete(sink);
        };
    }

    /**
     * Call a method of a video sink, reporting (not throwing) its errors.
     *
     * @param {Object} sink The sink.
     * @param {string} name Method name.
     * @param {Array} args Arguments.
     */
    callSink(sink, name, args) {
        if (!sink || typeof sink[name] !== 'function') {
            return;
        }
        try {
            sink[name](...args);
        } catch (e) {
            window.console.error(e);
        }
    }

    /**
     * Whether webcams can be used in the room joined (or to be joined).
     *
     * @returns {boolean}
     */
    isVideoAllowed() {
        return this.videoallowed && this.voice.isVideoAllowed();
    }

    /**
     * Leave and release everything (finish, page unload).
     *
     * @returns {Promise}
     */
    destroy() {
        if (this.destroyed) {
            return Promise.resolve();
        }
        const leaving = this.leave();
        this.destroyed = true;
        this.stopRoomsTimer();
        this.roomsseq++;
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        window.removeEventListener('pagehide', this.onPageHide);
        document.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('blur', this.onBlur);
        return leaving.catch(() => undefined).then(() => {
            this.teardown('');
            this.hud.dispose();
            this.voice.dispose();
            this.videosinks.clear();
            if (this.panel) {
                this.panel.destroy();
                this.panel = null;
            }
            if (typeof this.clear === 'function') {
                this.clear();
            }
            return undefined;
        });
    }

    /**
     * Listen to a new transport.
     *
     * @param {Object} transport live/transport Transport.
     */
    bind(transport) {
        this.unbindTransport();
        this.transport = transport;
        this.voice.setTransport(transport);
        const listen = (type, fn) => {
            this.unbind.push(transport.on(type, (detail) => {
                if (this.transport === transport) {
                    fn(detail || {});
                }
            }));
        };
        listen('state', (detail) => this.onTransportState(detail));
        listen('peerjoined', (detail) => this.onPeerJoined(detail.peer));
        listen('peerupdated', (detail) => this.onPeerUpdated(detail.peer));
        listen('peerleft', (detail) => this.onPeerLeft(detail.peerid));
        listen('message', (detail) => this.onMessage(detail));
        listen('voice', (detail) => this.onVoiceReach(detail));
    }

    /**
     * The transport's voice service became reachable or unreachable: the mic control says so.
     *
     * @param {Object} detail {available: boolean, reason: ''|'unreachable', message}
     */
    onVoiceReach(detail) {
        const message = typeof detail.message === 'string' ? detail.message.trim() : '';
        const brief = typeof detail.brief === 'string' ? detail.brief.trim() : '';
        const down = detail.available === false;
        const changed = down !== !!this.voicedown;
        this.voicedown = down;
        this.hud.update();
        this.showVoiceInStage(down, brief || message || this.str('livevoiceunreachable'));
        if (changed) {
            this.scheduleRefresh();
        }
        if (!this.panel || typeof this.panel.setVoiceReachable !== 'function') {
            return;
        }
        this.panel.setVoiceReachable(!down, down ? message || this.str('livevoiceunreachable') : '');
    }

    /**
     * Voice off, inside the 3D view (seen in fullscreen too): a red "Voice off" badge among the
     * room's buttons while voice is down, and a short notice the first time it fails.
     *
     * @param {boolean} down Voice cannot be reached.
     * @param {string} brief The short reason (plain text).
     */
    showVoiceInStage(down, brief) {
        const badge = region(this.root, 'vrroom-voiceoff');
        if (badge) {
            badge.classList.toggle('d-none', !down);
            if (down) {
                badge.setAttribute('title', brief);
            } else {
                badge.removeAttribute('title');
            }
        }
        if (!down) {
            closeStageNotice(this.root, 'voiceoff');
            return;
        }
        if (this.voicenoticed) {
            return;
        }
        this.voicenoticed = true;
        showStageNotice(this.root, brief, {key: 'voiceoff', level: 'warning', timeout: 10000, icon: MIC_OFF_PATH,
            closelabel: this.str('noticeclose')});
    }

    /**
     * Stop listening to the current transport.
     */
    unbindTransport() {
        this.unbind.forEach((fn) => {
            if (typeof fn === 'function') {
                fn();
            }
        });
        this.unbind = [];
    }

    /**
     * A state change of the transport.
     *
     * Reasons: reconnecting 'network'; left 'closed', 'replaced', 'network', 'sessionexpired',
     * 'mismatch'; failed (see onFailed()). A transport's message (plain text, already in the user's
     * language) is shown instead of the generic text when it is not empty.
     *
     * @param {Object} detail {state, reason, message}
     */
    onTransportState(detail) {
        const state = String(detail.state || '');
        const reason = String(detail.reason || '');
        const message = typeof detail.message === 'string' ? detail.message.trim() : '';
        if (state === 'joined') {
            this.onJoined();
        } else if (state === 'reconnecting') {
            this.setStatus('livereconnecting', message);
        } else if (state === 'left') {
            const keys = {closed: 'liveclosed', replaced: 'livereplaced', removed: 'liveremoved'};
            const room = this.room;
            this.teardown(keys[reason] || 'liveleft', message);
            if (reason === 'closed') {
                this.explainClosed(room);
            }
        } else if (state === 'failed') {
            this.onFailed(reason, message);
        }
        this.emit('state', {state: state, reason: reason});
    }

    /**
     * The transport is in the room.
     */
    onJoined() {
        if (!this.transport) {
            return;
        }
        const wasjoined = this.joined;
        this.joined = true;
        this.joinedat = Date.now();
        this.joining = false;
        this.root.dataset.vrroomLive = 'joined';
        hideFallbackPill(this.root);
        const self = this.transport.getSelf();
        if (self) {
            this.names.set(self.peerid, String(self.name || ''));
        }
        this.transport.getPeers().forEach((peer) => this.rememberPeer(peer));
        this.persons.roster();
        this.stopRoomsTimer();
        this.roomsseq++;
        if (typeof this.transport.joinInfo === 'function') {
            const info = this.transport.joinInfo();
            if (info && info.room && info.room.name) {
                this.roomname = String(info.room.name);
            }
            this.rememberRoom(info ? info.room : null);
        }
        if (this.panel) {
            this.panel.setBusy(false);
            this.panel.setJoined(true);
            if (this.transport && this.transport.capabilities && this.transport.capabilities.voice === false) {
                this.panel.setVoiceAvailable(false);
            }
            if (this.transport && typeof this.transport.getVoiceState === 'function') {
                const voicestate = this.transport.getVoiceState() || {};
                this.onVoiceReach({available: voicestate.available !== false, message: ''});
            }
            this.panel.setVideoAvailable(this.isVideoAllowed());
            if (this.roomlist) {
                this.panel.setCurrentRoom(this.roomname ? this.str('livecurrentroom', this.roomname) : '');
            }
            this.panel.setRoomName(this.roomname || '');
        }
        this.updatePresenceStatus(true);
        this.updateVoiceControls();
        if (!wasjoined) {
            this.startTimers();
            this.sendState();
        }
        this.scheduleRefresh();
    }

    /**
     * Joining failed, or the transport gave up.
     *
     * Reasons include 'full', 'limit', 'roomgone', 'disabled', 'noroom', 'busy', 'notallowed', 'error',
     * and from a sync transport 'network', 'sessionexpired', 'refused', 'servererror' and 'mismatch'.
     * Only 'notallowed' and 'error' ask whether the attempt is still open.
     *
     * @param {string} reason Failure reason of the transport.
     * @param {string} [message] The transport's own text, shown instead of ours when not empty.
     */
    onFailed(reason, message = '') {
        let text;
        if (message) {
            text = message;
        } else if (reason === 'full') {
            // The size the teacher set now (from the last list of rooms), not the one of page load.
            const size = listCapacity(this.lastrooms, this.joinroom) || Number(this.liveconfig.maxpeers) || 0;
            text = this.str('livefull', size);
        } else if (reason === 'limit') {
            const most = Number(this.lastrooms ? this.lastrooms.maxrooms : 0) || Number(this.liveconfig.maxrooms) || 0;
            text = this.str('errorliveroomlimit', most);
        } else if (reason === 'roomgone') {
            text = this.str('errorliveroomgone');
        } else if (FAILURES[reason]) {
            text = this.str(FAILURES[reason]);
        } else {
            text = this.str('livejoinfailed');
        }
        this.teardown('');
        this.statuskey = '';
        this.roomsfailed = false;
        const fallback = SOLO_REASONS.includes(reason) ? fallbackOf(this.liveconfig) : null;
        if (fallback && fallback.brief) {
            // The server or the network let us down: carry on alone, and say so in the 3D view.
            showFallbackPill(this.root, fallback.brief);
        }
        if (reason === 'disabled') {
            this.lockOut('liveoff', true);
            return;
        }
        if (reason === 'limit' && this.roomlist) {
            // The list of rooms, loaded again by teardown(), shows the limit under "Start a new room":
            // say it once to screen readers here, not a second time on the status line.
            this.failureshown = false;
            announce(this.root, text);
            return;
        }
        this.failureshown = true;
        if (this.panel) {
            this.panel.setStatus(text);
        }
        if (reason === 'notallowed' || reason === 'error') {
            // Perhaps the attempt was finished in another window.
            this.checkAttempt();
        }
    }

    /**
     * Remember the room joined.
     *
     * @param {Object|null} room Transport room {groupid, number, name, maxpeers}.
     */
    rememberRoom(room) {
        if (!room || typeof room !== 'object') {
            return;
        }
        const number = Number(room.number);
        if (isFinite(number) && number > 0) {
            this.room = {groupid: Number(room.groupid) || 0, number: Math.floor(number)};
        }
    }

    /**
     * The server closed the room for this user: find out why, where it can be told. A finished
     * attempt ends joining; a room the teacher removed is named on the status line by the next
     * list of rooms; anything else keeps "The live room has been closed.".
     *
     * @param {Object|null} room {groupid, number} of the room that was closed.
     */
    explainClosed(room) {
        this.closedroom = room;
        this.checkAttempt();
    }

    /**
     * Ask the server whether the attempt of this launch is still open; when it is not, joining is
     * no longer offered. A preview has no attempt and is never asked about.
     *
     * @returns {Promise}
     */
    checkAttempt() {
        const attemptid = Number(this.liveconfig.attemptid) || 0;
        if (!attemptid || this.destroyed) {
            return Promise.resolve();
        }
        const pending = new Pending('vrroomruntime_builtin/live/controller:attempt');
        return Promise.resolve(Ajax.call([{
            methodname: 'mod_vrroom_get_attempt_state',
            args: {attemptid: attemptid},
        }])[0]).then((state) => {
            if (attemptEnded(state) && !this.destroyed && !this.joined && !this.joining) {
                this.lockOut('liveattemptended', false);
            }
            return undefined;
        }).catch(() => {
            // Unknown: the general message stays.
            return undefined;
        }).then(() => {
            pending.resolve();
            return undefined;
        });
    }

    /**
     * Stop offering to join, with the reason on the status line.
     *
     * @param {string} key String key of the reason.
     * @param {boolean} retry Keep asking for the list of rooms now and then (live mode may come back).
     */
    lockOut(key, retry) {
        this.lockout = key;
        this.lockoutretry = !!retry;
        this.closedroom = null;
        // Answers of the list that are on their way no longer matter.
        this.stopRoomsTimer();
        this.roomsseq++;
        this.setStatus(key);
        this.showJoining(false);
        if (this.lockoutretry && !this.destroyed) {
            this.scheduleRooms(ROOMS_MAX_INTERVAL);
        }
    }

    /**
     * Offer joining again (live mode was turned on again).
     */
    unlock() {
        const key = this.lockout;
        this.lockout = '';
        this.lockoutretry = false;
        this.showJoining(true);
        if (key && this.statuskey === key) {
            this.setStatus('');
        }
    }

    /**
     * Show or hide the ways to join (the list of rooms, or the single Join button). The hidden
     * attribute is used, so the panel's own showing and hiding (d-none, by joined state) is kept.
     *
     * @param {boolean} show Show.
     */
    showJoining(show) {
        const container = region(this.root, 'vrroom-liveroom');
        if (!container) {
            return;
        }
        container.querySelectorAll('[data-region="vrroom-live-rooms"], [data-action="vrroom-live-join"]').forEach((el) => {
            el.hidden = !show;
        });
    }

    /**
     * Leave the joined state: stop the microphone, forget the people, release the transport.
     *
     * @param {string} statuskey Status string to show ('' keeps the line empty).
     * @param {string} [text] Text to show instead of that string (a transport's message).
     */
    teardown(statuskey, text = '') {
        const transport = this.transport;
        const peers = Array.from(this.names.keys());
        this.transport = null;
        this.unbindTransport();
        this.voice.disableMic();
        this.voice.disableCam();
        this.voice.setTransport(null);
        this.voice.clearVideos();
        this.joined = false;
        this.joining = false;
        delete this.root.dataset.vrroomLive;
        this.stopTimers();
        if (transport) {
            try {
                transport.dispose();
            } catch (e) {
                // Already disposed.
            }
            // Let the avatar layer drop everyone.
            peers.forEach((peerid) => this.emit('peerleft', {peerid: peerid}));
            this.emit('state', {state: 'left', reason: ''});
        }
        this.persons.reset();
        this.names.clear();
        this.peerstates.clear();
        this.firstseen.clear();
        this.roomname = '';
        this.room = null;
        if (this.panel) {
            this.panel.setBusy(false);
            this.panel.setJoined(false);
            this.updateVoiceControls();
        }
        this.setStatus(statuskey, text);
        this.hud.update();
        // Back to the list of rooms, loaded again at once.
        this.refreshRooms();
    }

    /**
     * Remember a person's name and when they were first seen.
     *
     * @param {Object} peer Transport peer.
     */
    rememberPeer(peer) {
        if (!peer || typeof peer.peerid !== 'string') {
            return;
        }
        this.names.set(peer.peerid, String(peer.name || ''));
        if (!this.firstseen.has(peer.peerid)) {
            this.firstseen.set(peer.peerid, Date.now());
        }
    }

    /**
     * Someone joined.
     *
     * @param {Object} peer Transport peer.
     */
    onPeerJoined(peer) {
        if (!peer || typeof peer.peerid !== 'string') {
            return;
        }
        const known = this.names.has(peer.peerid);
        this.rememberPeer(peer);
        if (!known && this.joined) {
            announce(this.root, this.str('livepeerjoined', this.getPeerName(peer.peerid)));
        }
        this.persons.roster();
        this.emit('peerjoined', {peer: peer});
        this.updatePresenceStatus(false);
        this.scheduleRefresh();
    }

    /**
     * Someone's connection changed.
     *
     * @param {Object} peer Transport peer.
     */
    onPeerUpdated(peer) {
        if (!peer || typeof peer.peerid !== 'string') {
            return;
        }
        this.rememberPeer(peer);
        this.persons.roster();
        if (peer.connected) {
            // A fresh link: tell the other side where we are.
            this.sendState();
        }
        this.scheduleRefresh();
    }

    /**
     * Someone left.
     *
     * @param {string} peerid Peer id.
     */
    onPeerLeft(peerid) {
        if (typeof peerid !== 'string') {
            return;
        }
        const name = this.getPeerName(peerid);
        const known = this.names.has(peerid);
        this.names.delete(peerid);
        this.peerstates.delete(peerid);
        this.firstseen.delete(peerid);
        this.clockoffsets.delete(peerid);
        this.actorsat.delete(peerid);
        this.persons.left(peerid);
        if (known && this.joined) {
            announce(this.root, this.str('livepeerleft', name));
        }
        this.emit('peerleft', {peerid: peerid});
        this.updatePresenceStatus(false);
        this.scheduleRefresh();
    }

    /**
     * A decoded data message.
     *
     * @param {Object} detail {peerid, channel, message}
     */
    onMessage(detail) {
        const peerid = detail.peerid;
        const message = detail.message;
        if (typeof peerid !== 'string' || !message) {
            return;
        }
        // The person menu's messages (message1, moderate1, onetoone1): never the sender's state.
        if (detail.channel === 'state' && this.persons.onMessage(peerid, message)) {
            return;
        }
        if (detail.channel === 'pose') {
            this.noteClock(peerid, message.ts);
            if (Array.isArray(message.a) && message.a.length) {
                this.actorsat.set(peerid, Date.now());
            }
            this.emit('pose', {peerid: peerid, pose: message});
        } else if (detail.channel === 'state' && message.t === 'w') {
            // A world message ("world1"): never the sender's state. The driver's own messages show it still drives;
            // aw says it stopped (hidden, headset off, too slow, gone to another room), so it is passed over at once. Only
            // a message for the room its sender is in counts (one for a room it has left says nothing about the next).
            const state = this.peerstates.get(peerid);
            if (message.aw === 1) {
                this.actorsat.set(peerid, 0);
            } else if (!message.i && (!state || state.sc === message.sc)) {
                this.actorsat.set(peerid, Date.now());
            }
            this.emit('world', {peerid: peerid, message: message});
        } else if (detail.channel === 'state') {
            const previous = this.peerstates.get(peerid);
            this.peerstates.set(peerid, message);
            this.voice.setPeerCam(peerid, message.cam === true);
            this.emit('peerstate', {peerid: peerid, state: message});
            this.persons.onState(peerid, message);
            if (!previous || previous.m !== message.m || previous.sc !== message.sc || previous.mic !== message.mic
                    || !!previous.cam !== !!message.cam) {
                this.scheduleRefresh();
            }
        }
    }

    /**
     * This tab went to the background or came back: hidden, it stops sending the actors it drives (they freeze when a
     * tab stops drawing) so that the next browser takes over; back, it follows for a moment before driving again
     * (alone in the live room, it drives again at once).
     *
     * @param {boolean} hidden Whether the tab is hidden.
     */
    setTabHidden(hidden) {
        if (this.tabhidden === !!hidden) {
            return;
        }
        this.tabhidden = !!hidden;
        if (hidden) {
            this.setActors(null);
        } else {
            this.tabbackat = this.backAt();
        }
        if (this.selfKind() === 'preview') {
            // A teacher's readiness to drive is in its state (rd): said at once.
            this.sendState();
        }
    }

    /**
     * When this browser counts as back for the driver rule: now, or 0 (no moment of following) when nobody else is
     * listed in the live room, so a lone visitor's room does not stop for it.
     *
     * @returns {number} ms
     */
    backAt() {
        // Only someone in this browser's own room can be driving its things: alone in a room, no wait (others
        // elsewhere in the live room drive their own rooms).
        const others = this.transport && this.joined ? this.peerIdsIn(this.sceneid).length : 0;
        return others ? Date.now() : 0;
    }

    /**
     * This browser cannot drive now, or can again (live/worldsync: its headset is off, its frames are too slow, or it
     * is new to the room and has not had the room's state yet). Like a hidden tab: it stops sending the actors it
     * drives, the shared rule passes it over, and back, it follows for a moment before driving (not when alone).
     *
     * @param {boolean} on
     */
    setNotReady(on) {
        if (this.notready === !!on) {
            return;
        }
        this.notready = !!on;
        if (on) {
            this.setActors(null);
        } else {
            this.tabbackat = this.backAt();
        }
        if (this.selfKind() === 'preview') {
            // A teacher's readiness to drive is in its state (rd): said at once.
            this.sendState();
        }
    }

    /**
     * This browser's frames are too slow (live/worldsync), or fast enough again: a slow browser lets a faster one in
     * the room drive, and drives itself only when nobody else does (live/driver SLOW_GRACE).
     *
     * @param {boolean} on
     */
    setSlow(on) {
        if (!!on === this.slowsince > 0) {
            return;
        }
        this.slowsince = on ? Date.now() : 0;
    }

    /**
     * When this browser joined the live room (ms, 0 when not joined).
     *
     * @returns {number}
     */
    joinedAt() {
        return this.joined ? this.joinedat || 0 : 0;
    }

    /**
     * This browser's kind in the live room: 'attempt' or 'preview', '' when not joined.
     *
     * @returns {string}
     */
    selfKind() {
        const self = this.joined && this.transport ? this.transport.getSelf() : null;
        return self ? String(self.kind || '') : '';
    }

    /**
     * Whether the transport carries the shared actors ("actors1"; the built-in mesh always does).
     *
     * @returns {boolean}
     */
    sharesActors() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('actors1'));
    }

    /**
     * Who drives a room's shared actors: the lowest peer id among this browser and the others in that room. Alone,
     * not joined, or on a transport that cannot carry them, this browser drives its own.
     *
     * @param {string} sceneid The room.
     * @returns {string} the driver's peer id ('' when it is this browser, not joined)
     */
    actorDriver(sceneid) {
        const self = this.joined && this.transport ? this.transport.getSelf() : null;
        if (!self || !this.sharesActors()) {
            return self ? self.peerid : '';
        }
        // A teacher previewing, else the lowest peer id in the room that is driving now (live/driver: a silent one is
        // passed over after STALE ms, a student driving after INCUMBENT_STALE ms).
        const peers = this.transport.getPeers().filter((peer) => {
            const state = this.peerstates.get(peer.peerid);
            return peer.connected !== false && state && state.sc === sceneid;
        }).map((peer) => ({peerid: peer.peerid, kind: String(peer.kind || ''),
            actorsat: this.actorsat.get(peer.peerid) || 0, ready: this.peerstates.get(peer.peerid).rd === true}));
        const now = Date.now();
        const driver = chooseDriver({self: self.peerid, selfkind: String(self.kind || ''),
            hidden: this.tabhidden || this.notready, backat: this.tabbackat, peers: peers, now: now,
            joinedat: this.joinedat || 0, slowsince: this.slowsince,
            driving: this.drovescene === sceneid});
        if (this.lastdriver.get(sceneid) !== driver) {
            this.driverlog.push({at: now, scene: sceneid, from: this.lastdriver.get(sceneid) || '', to: driver,
                tabhidden: this.tabhidden, notready: this.notready, backat: this.tabbackat, joinedat: this.joinedat || 0,
                slowsince: this.slowsince, driving: this.drovescene === sceneid,
                peers: peers.map((p) => ({id: p.peerid, kind: p.kind, age: p.actorsat ? now - p.actorsat : -1,
                    ready: p.ready}))});
            if (this.driverlog.length > 40) {
                this.driverlog.shift();
            }
            this.lastdriver.set(sceneid, driver);
        }
        // Which room this browser drove at its last choice (a slow driver keeps it while nobody fresher drives).
        if (driver === self.peerid) {
            this.drovescene = sceneid;
        } else if (this.drovescene === sceneid) {
            this.drovescene = '';
        }
        return driver;
    }

    /**
     * The last driver changes this browser chose, with what it chose from (newest last; for tests and walks).
     *
     * @returns {Array<Object>} {at, scene, from, to, tabhidden, notready, backat, joinedat, slowsince, driving,
     *     peers: [{id, kind, age (ms since its last driving word, -1 none), ready}]}
     */
    driverEvents() {
        return this.driverlog.slice();
    }

    /**
     * Whether the transport carries world messages ("world1"; the built-in mesh always does, a companion from 0.2.6).
     *
     * @returns {boolean}
     */
    sharesWorld() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('world1'));
    }

    /**
     * Who is the authority of a room's world: the same browser that drives its actors.
     *
     * @param {string} sceneid
     * @returns {string}
     */
    worldDriver(sceneid) {
        return this.actorDriver(sceneid);
    }

    /**
     * A peer's kind: 'attempt' or 'preview' (someone who may manage the activity, previewing), '' unknown.
     *
     * @param {string} peerid
     * @returns {string}
     */
    peerKind(peerid) {
        const peer = this.transport ? this.transport.getPeers().find((p) => p.peerid === peerid) : null;
        return peer ? String(peer.kind || '') : '';
    }

    /**
     * Whether a peer is a teacher here, by the server's word (the roster's moderate).
     *
     * @param {string} peerid
     * @returns {boolean}
     */
    isTeacher(peerid) {
        return (this.persons.people.peer(peerid) || {}).moderate === true;
    }

    /**
     * How many others are in a room now.
     *
     * @param {string} sceneid
     * @returns {number}
     */
    peersIn(sceneid) {
        return this.peerIdsIn(sceneid).length;
    }

    /**
     * The peer ids of the others in a room now.
     *
     * @param {string} sceneid
     * @returns {string[]}
     */
    peerIdsIn(sceneid) {
        if (!this.joined || !this.transport) {
            return [];
        }
        return this.transport.getPeers().filter((peer) => {
            const state = this.peerstates.get(peer.peerid);
            return peer.connected !== false && state && state.sc === sceneid;
        }).map((peer) => peer.peerid);
    }

    /**
     * The peer ids of the others listed in the live room whose link, or first state, has not arrived yet, unless their
     * last state put them in another room: they may be in this one (live/worldsync waits for them before it drives,
     * and keeps what they hold while their link is down for a moment). The built-in mesh lists a person as soon as
     * the server's roster does, unconnected until their link is up; one whose link has never come up is not counted
     * once listed for LINK_WAIT (live/worldsync unlinkedIn).
     *
     * @param {string} sceneid
     * @returns {string[]}
     */
    unlinkedPeerIdsIn(sceneid) {
        if (!this.joined || !this.transport) {
            return [];
        }
        const now = Date.now();
        return this.transport.getPeers().filter((peer) => unlinkedIn(peer, this.peerstates.get(peer.peerid) || null,
            this.firstseen.get(peer.peerid) || 0, sceneid, now)).map((peer) => peer.peerid);
    }

    /**
     * Send a world message to everyone (only where the transport carries them: an older companion would count it as
     * malformed).
     *
     * @param {Object} message {t: 'w', ...} (live/codec)
     */
    sendWorld(message) {
        if (this.joined && this.transport && this.sharesWorld()) {
            this.transport.broadcast('state', message);
        }
    }

    /**
     * Whether this browser drives a room's shared actors.
     *
     * @param {string} sceneid The room.
     * @returns {boolean}
     */
    drivesActors(sceneid) {
        const self = this.joined && this.transport ? this.transport.getSelf() : null;
        return !self || this.actorDriver(sceneid) === self.peerid;
    }

    /**
     * The actors this browser drives (sent with its poses, and at least every ACTOR_INTERVAL ms while set), or null.
     *
     * @param {Array|null} actors [[k, x, y, z, yaw, st]] (live/codec "actors1")
     */
    setActors(actors) {
        this.actors = Array.isArray(actors) && actors.length ? actors : null;
        if (this.actors && !this.actortimer) {
            this.actortimer = window.setInterval(() => {
                if (!this.actors || !this.joined || !this.lastpose || Date.now() - this.lastposeat < ACTOR_INTERVAL) {
                    return;
                }
                this.broadcastPose(this.lastpose);
            }, ACTOR_INTERVAL);
        } else if (!this.actors && this.actortimer) {
            window.clearInterval(this.actortimer);
            this.actortimer = null;
        }
    }

    /**
     * What the own state says of this person's part in the room's tasks: the role they hold by the server's word (rl,
     * the others' roles panels ask the server again on a change), and the piece their hands are on helping someone
     * carry it (hc, heavy.js: the holder's piece moves only while enough hands are on it).
     *
     * @param {Object} state the own state message, added to in place
     */
    addTaskState(state) {
        if (this.role) {
            state.rl = this.role;
        }
        if (this.helping) {
            state.hc = this.helping;
        }
    }

    /**
     * The role this person holds by the server's word ('' for none), sent with the own state when it changes.
     *
     * @param {string} roleid
     */
    setRole(roleid) {
        const role = typeof roleid === 'string' ? roleid : '';
        if (role === (this.role || '')) {
            return;
        }
        this.role = role;
        this.sendState();
    }

    /**
     * The piece this person's hands are on, helping someone else carry it ('' for none), sent with the own state.
     *
     * @param {string} key a body key
     */
    setHelping(key) {
        const piece = typeof key === 'string' ? key : '';
        if (piece === (this.helping || '')) {
            return;
        }
        this.helping = piece;
        this.sendState();
    }

    /**
     * Show a page on a screen to everyone (sent with the own state).
     *
     * @param {string} screen The screen slot's name.
     * @param {number} page The page.
     */
    setSlide(screen, page) {
        this.slide = {s: String(screen), p: Math.round(Number(page))};
        this.sendState();
    }

    /**
     * Note the page a screen now shows because another person changed it, without sending it: the own state then
     * carries the current page, never an older one this person showed (which would turn everyone back to it the
     * next time the state is sent).
     *
     * @param {string} screen The screen slot's name.
     * @param {number} page The page.
     */
    noteSlide(screen, page) {
        if (this.slide && this.slide.s === String(screen)) {
            this.slide = {s: String(screen), p: Math.round(Number(page))};
        }
    }

    /**
     * Whether a person may change the slides (the server's roster says so: mod/vrroom:present).
     *
     * @param {string} peerid The person.
     * @returns {boolean}
     */
    canPresent(peerid) {
        const peer = this.transport && this.joined ? this.transport.getPeers().find((p) => p.peerid === peerid) : null;
        return !!(peer && peer.present);
    }

    /**
     * Send the own state (mode, room, microphone, camera, slide) to everyone.
     */
    sendState() {
        if (!this.joined || !this.transport) {
            return;
        }
        const state = {
            t: 's',
            m: this.mode,
            sc: this.mode === 'list' ? '' : this.sceneid,
            mic: this.voice.getMicState(),
        };
        if (this.voice.getCamState() === 'on') {
            state.cam = true;
        }
        // The slide last shown on a screen ("slides1"), where the transport carries it.
        const carries = typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('slides1');
        if (this.slide && carries) {
            state.sl = {s: this.slide.s, p: this.slide.p};
        }
        // The exhibits last changed ("exhibit1"), at most three, where the transport carries them.
        const exhibits = typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('exhibit1');
        if (this.exhibits.size && exhibits) {
            state.ex = Array.from(this.exhibits.values()).slice(-MAX_EXHIBITS);
        }
        // A raised hand, and a presenter's floor and questions ("floor1"), where the transport carries them.
        const floor = typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('floor1');
        if (floor && this.hand) {
            state.hd = true;
        }
        if (floor && this.floor) {
            state.qa = Object.assign({}, this.floor);
        }
        // A teacher previewing who is ready to drive (the room's state had, tab shown): the driving student stops at
        // once, so there are never two drivers (live/driver chooseDriver).
        if (this.selfKind() === 'preview' && !this.notready && !this.tabhidden) {
            state.rd = true;
        }
        this.addTaskState(state);
        this.addMotion(state);
        this.transport.broadcast('state', state);
    }

    /**
     * Add how this person moves to the own state, each where the transport carries it: the move being danced
     * ("dance1"), where they walk to ("goal1"), how they fly ("fly1") and the last poke they gave ("poke1").
     *
     * @param {Object} state The own state being built (changed).
     */
    addMotion(state) {
        if (this.dance && this.carriesDance()) {
            state.dn = Object.assign({}, this.dance);
        }
        if (this.goal && this.carriesGoal()) {
            state.wg = Object.assign({}, this.goal);
        }
        if (this.flight && this.carries('fly1')) {
            state.fm = this.flight;
        }
        if (this.facetravel && this.carries('fly1')) {
            state.ft = true;
        }
        if (this.poke && this.carries('poke1')) {
            state.pk = Object.assign({}, this.poke);
        }
        this.persons.addState(state);
    }

    /**
     * Raise or lower the own hand (sent with the own state).
     *
     * @param {boolean} on Raised.
     */
    setHand(on) {
        if (this.hand === !!on) {
            return;
        }
        this.hand = !!on;
        this.sendState();
    }

    /**
     * A presenter's floor and questions (sent with the own state; others take it only from a presenter):
     * {f: peer id with the floor or '', q: 1 when questions are closed, n: change counter}. Null: none of one's own.
     *
     * @param {Object|null} record The record.
     */
    setFloor(record) {
        this.floor = record ? {f: String(record.f || ''), q: record.q ? 1 : 0, n: Math.max(0, Math.round(record.n))} : null;
        if (this.floor && record.lo) {
            this.floor.lo = String(record.lo);
        }
        this.sendState();
    }

    /**
     * The own dance (sent with the own state): {m: move name, s: start on this browser's clock (ms), n: counter}, or
     * null when none plays.
     *
     * @param {Object|null} record The record.
     */
    setDance(record) {
        this.dance = record ? {m: String(record.m), s: Math.round(record.s), n: Math.max(0, Math.round(record.n))} : null;
        this.sendState();
    }

    /**
     * The own walk goal (sent with the own state): {x, z} of the standing place one walks to, or null on arriving.
     *
     * @param {Object|null} goal The goal.
     */
    setWalkGoal(goal) {
        const next = goal ? {x: Math.round(goal.x * 100) / 100, z: Math.round(goal.z * 100) / 100} : null;
        if (JSON.stringify(next) === JSON.stringify(this.goal)) {
            return;
        }
        this.goal = next;
        this.sendState();
    }

    /**
     * How this person moves (sent with the own state, "fly1"): the controls' movement state; on the ground sends none.
     *
     * @param {string} movement 'walk', 'fly' or 'noclip'.
     */
    setFlight(movement) {
        const next = movement === 'fly' || movement === 'noclip' ? movement : null;
        if (next === this.flight) {
            return;
        }
        this.flight = next;
        this.sendState();
    }

    /**
     * Whether this person is seen in the follow view (sent with the own state as ft, with "fly1"): the others' copy of
     * their avatar then faces the way it walks, as their own does (owner, 2026-12-15).
     *
     * @param {boolean} on
     */
    setFaceTravel(on) {
        const next = !!on;
        if (next === this.facetravel) {
            return;
        }
        this.facetravel = next;
        this.sendState();
    }

    /**
     * The last poke this person gave (sent with the own state, "poke1", VR avatar's poke.js): {p, at, d, s, n, b} as the
     * codec takes it (statePoke), or null. The caller sends one at most every 250 ms.
     *
     * @param {Object|null} record The poke.
     */
    setPoke(record) {
        this.poke = record ? {p: String(record.p), at: record.at.map((n) => Math.round(n * 100) / 100),
            d: record.d.map((n) => Math.round(n * 100) / 100), s: Math.round(record.s), n: Math.max(0, Math.round(record.n)),
            b: Math.max(-1, Math.min(9, Math.round(record.b)))} : null;
        this.sendState();
    }

    /**
     * Whether the transport carries a feature of the own state ("fly1", "poke1"); a transport without hasFeature
     * carries everything.
     *
     * @param {string} name Feature name.
     * @returns {boolean}
     */
    carries(name) {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature(name));
    }

    /**
     * Whether the transport carries walk goals ("goal1").
     *
     * @returns {boolean}
     */
    carriesGoal() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('goal1'));
    }

    /**
     * Whether the transport carries dances ("dance1").
     *
     * @returns {boolean}
     */
    carriesDance() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('dance1'));
    }

    /**
     * Whether the transport carries raised hands and the floor ("floor1").
     *
     * @returns {boolean}
     */
    carriesFloor() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('floor1'));
    }

    /**
     * The own peer id in the live room ('' when not joined).
     *
     * @returns {string}
     */
    selfId() {
        const self = this.joined && this.transport ? this.transport.getSelf() : null;
        return self ? self.peerid : '';
    }

    /**
     * Show an exhibit's state to everyone (sent with the own state): {i, n, t: [phase, rate, t0], l, h, m}, t0 on this
     * browser's clock (Date.now()). The record is this person's latest for that exhibit.
     *
     * @param {Object} record The record.
     */
    setExhibit(record) {
        this.exhibits.delete(record.i);
        this.exhibits.set(record.i, Object.assign({}, record));
        while (this.exhibits.size > MAX_EXHIBITS) {
            this.exhibits.delete(this.exhibits.keys().next().value);
        }
        this.sendState();
    }

    /**
     * Whether the transport carries exhibits ("exhibit1").
     *
     * @returns {boolean}
     */
    sharesExhibits() {
        return !!this.transport && (typeof this.transport.hasFeature !== 'function' || this.transport.hasFeature('exhibit1'));
    }

    /**
     * Keep a peer's clock offset from a pose's send time: the smallest arrival - sent of the last CLOCK_SAMPLES poses
     * (the one that travelled fastest).
     *
     * @param {string} peerid The peer.
     * @param {number} ts The pose's send time on the peer's clock (ms).
     */
    noteClock(peerid, ts) {
        if (!Number.isFinite(ts)) {
            return;
        }
        const list = this.clockoffsets.get(peerid) || [];
        list.push(Date.now() - ts);
        if (list.length > CLOCK_SAMPLES) {
            list.shift();
        }
        this.clockoffsets.set(peerid, list);
    }

    /**
     * A time on a peer's clock (ms) as a time on this browser's clock, or the time itself when no pose came yet.
     *
     * @param {string} peerid The peer.
     * @param {number} t Time on its clock.
     * @returns {number}
     */
    localTime(peerid, t) {
        const list = this.clockoffsets.get(peerid);
        return list && list.length ? t + Math.min.apply(null, list) : t;
    }

    /**
     * Show "Only you are here so far." or "You are in the live room." as people come and go.
     *
     * @param {boolean} force Also replace another status line.
     */
    updatePresenceStatus(force) {
        if (!this.joined) {
            return;
        }
        if (!force && ['livealone', 'livejoined', 'livereconnecting', 'livejoining'].indexOf(this.statuskey) < 0) {
            return;
        }
        this.setStatus(this.transport.getPeers().length ? 'livejoined' : 'livealone');
    }

    /**
     * Show a status string.
     *
     * @param {string} key String key, or '' to clear.
     * @param {string} [text] Text to show instead of the key's string (the key is still remembered).
     */
    setStatus(key, text = '') {
        this.statuskey = key || '';
        this.failureshown = false;
        this.roomsfailed = false;
        if (this.panel) {
            this.panel.setStatus(text || (key ? this.str(key) : ''));
        }
    }

    /**
     * Turn the own microphone on or off (the Mic button).
     */
    toggleMic() {
        if (!this.joined) {
            return;
        }
        if (this.voice.getMicState() !== 'off') {
            this.voice.disableMic();
            return;
        }
        if (!this.voice.canSend()) {
            if (this.panel) {
                this.panel.setStatus(this.str('livemicinsecure'));
            }
            return;
        }
        const pending = new Pending('vrroomruntime_builtin/live/controller:mic');
        this.voice.enableMic().then(() => {
            if (!this.joined) {
                // Left while the browser asked for permission.
                this.voice.disableMic();
            }
            return undefined;
        }).catch(() => {
            this.statuskey = '';
            if (this.panel) {
                this.panel.setStatus(this.str('livemicdenied'));
            }
        }).finally(() => {
            this.updateVoiceControls();
            pending.resolve();
        });
    }

    /**
     * Turn the own camera on or off (the Camera button). The video fades in and out on the own
     * avatar for the others; nothing reconnects.
     */
    toggleCam() {
        if (!this.joined || !this.isVideoAllowed()) {
            return;
        }
        if (this.voice.getCamState() !== 'off') {
            this.voice.disableCam();
            return;
        }
        const pending = new Pending('vrroomruntime_builtin/live/controller:cam');
        if (this.panel) {
            this.panel.setCamBusy(true);
        }
        this.voice.enableCam().then(() => {
            if (!this.joined) {
                // Left while the browser asked for permission.
                this.voice.disableCam();
            }
            return undefined;
        }).catch((error) => {
            this.statuskey = '';
            if (this.panel) {
                this.panel.setStatus(this.str(CAMERA_FAILURES[cameraErrorReason(error)] || 'livecamerror'));
            }
        }).finally(() => {
            if (this.panel) {
                this.panel.setCamBusy(false);
            }
            this.updateVoiceControls();
            pending.resolve();
        });
    }

    /**
     * Hide or show one person's video for me (their avatar shows the designed face instead).
     *
     * @param {string} peerid Peer id.
     */
    toggleHideVideo(peerid) {
        if (!peerid || !this.names.has(peerid) || !this.videoallowed) {
            return;
        }
        this.voice.setPeerVideoHidden(peerid, !this.voice.isPeerVideoHidden(peerid));
        this.scheduleRefresh();
    }

    /**
     * Mute or unmute the own microphone (the Mute button).
     */
    toggleMute() {
        this.voice.setMuted(!this.voice.isMuted());
        this.updateVoiceControls();
    }

    /**
     * Turn push-to-talk on or off.
     *
     * @param {boolean} on On.
     */
    setPushToTalk(on) {
        this.voice.setPushToTalk(on);
        if (this.panel) {
            this.panel.setTalking(false);
        }
        this.updateVoiceControls();
    }

    /**
     * The hold-to-talk button was pressed or released.
     *
     * @param {boolean} on Pressed.
     */
    talk(on) {
        if (!this.voice.isPushToTalk()) {
            return;
        }
        this.voice.talk(on);
        if (this.panel) {
            this.panel.setTalking(on);
        }
    }

    /**
     * Mute or unmute one person for me.
     *
     * @param {string} peerid Peer id.
     */
    toggleMutePeer(peerid) {
        if (!peerid || !this.names.has(peerid)) {
            return;
        }
        // Through the person menu's state, so the muted mark and the menu agree with the panel.
        this.persons.mute(peerid, !this.voice.isPeerMuted(peerid));
    }

    /**
     * Whether a key event is the push-to-talk key (T) and push-to-talk applies.
     *
     * @param {KeyboardEvent} e The event.
     * @returns {boolean}
     */
    isTalkKey(e) {
        if (!this.joined || !this.voice.isPushToTalk() || e.ctrlKey || e.metaKey || e.altKey) {
            return false;
        }
        if (String(e.key || '').toLowerCase() !== 't' && e.code !== 'KeyT') {
            return false;
        }
        return !isTyping(e.target);
    }

    /**
     * Show the own voice state on the panel.
     */
    updateVoiceControls() {
        this.hud.update();
        if (!this.panel) {
            return;
        }
        this.panel.setVoiceState({
            micstate: this.voice.getMicState(),
            muted: this.voice.isMuted(),
            ptt: this.voice.isPushToTalk(),
            camstate: this.voice.getCamState(),
        });
    }

    /**
     * Where someone is, as text.
     *
     * @param {string} mode Mode of the state message.
     * @param {string} sceneid Scene id.
     * @returns {string}
     */
    whereText(mode, sceneid) {
        switch (mode) {
            case 'vr':
                return this.str('livewherevr');
            case 'mr':
                return this.str('livewheremr');
            case 'ar':
                return this.str('livewherear');
            case 'list':
                return this.str('livewherelist');
            default: {
                const name = sceneid ? this.getSceneName(sceneid) : '';
                return name ? this.str('livewhereroom', name) : this.str('livewhere3d');
            }
        }
    }

    /**
     * A microphone state as text.
     *
     * @param {string} state 'off', 'on' or 'muted'.
     * @returns {string}
     */
    micText(state) {
        return ['off', 'on', 'muted'].indexOf(state) >= 0 ? this.str('livemicstate_' + state) : '';
    }

    /**
     * Contexts of the participant lines, oneself first.
     *
     * @returns {Object[]}
     */
    participants() {
        if (!this.transport) {
            return [];
        }
        const now = Date.now();
        const list = [];
        const self = this.transport.getSelf();
        if (self) {
            const selfname = this.getPeerName(self.peerid) || String(this.liveconfig.selfname || '');
            list.push({
                peerid: self.peerid,
                name: this.str('liveyou', selfname),
                isself: true,
                kindpreview: self.kind === 'preview',
                where: this.whereText(this.mode, this.sceneid),
                micstate: this.voicedown ? '' : this.micText(this.voice.getMicState()),
                voiceoff: !!this.voicedown,
                camstate: this.voice.getCamState() === 'on' ? this.str('livecamstate_on') : '',
                mutedforme: false,
                mutelabel: '',
                video: false,
                videohiddenforme: false,
                videolabel: '',
            });
        }
        this.transport.getPeers().forEach((peer) => list.push(this.peerContext(peer, now)));
        return list;
    }

    /**
     * Where another person is, as text: connecting, failing to connect, or their mode and room.
     *
     * @param {Object} peer Transport peer.
     * @param {string} name Their name.
     * @param {Object|null} state Their last state message.
     * @param {number} now Date.now().
     * @returns {string}
     */
    peerWhere(peer, name, state, now) {
        if (!peer.connected) {
            const since = this.firstseen.get(peer.peerid) || now;
            // Without STUN or TURN servers only people on the same network can connect: say so.
            const noservers = typeof this.transport.hasIceServers === 'function' && !this.transport.hasIceServers();
            const failed = noservers ? 'liveconnectfailednoservers' : 'liveconnectfailed';
            return now - since > CONNECT_TIMEOUT ? this.str(failed, name) : this.str('liveconnecting');
        }
        return state ? this.whereText(state.m, state.sc) : this.str('liveconnecting');
    }

    /**
     * The participant line context of another person.
     *
     * @param {Object} peer Transport peer.
     * @param {number} now Date.now().
     * @returns {Object}
     */
    peerContext(peer, now) {
        const name = this.getPeerName(peer.peerid) || String(peer.name || '');
        const state = this.peerstates.get(peer.peerid) || null;
        const linked = !!(state && peer.connected);
        const muted = this.voice.isPeerMuted(peer.peerid);
        const camon = this.videoallowed && linked && state.cam === true;
        const hidden = this.voice.isPeerVideoHidden(peer.peerid);
        return {
            peerid: peer.peerid,
            name: name,
            isself: false,
            kindpreview: peer.kind === 'preview',
            where: this.peerWhere(peer, name, state, now),
            micstate: linked && !this.voicedown ? this.micText(state.mic) : '',
            voiceoff: !!this.voicedown && peer.connected,
            camstate: camon ? this.str('livecamstate_on') : '',
            mutedforme: muted,
            mutelabel: this.str(muted ? 'liveunmutepeer' : 'livemutepeer', name),
            actionslabel: this.persons.people.actionsFor(peer.peerid).length ? this.str('liveactions', name) : '',
            // "Hide video for me" while their camera is on, and while hidden (so it can be undone).
            video: this.videoallowed && (camon || hidden),
            videohiddenforme: hidden,
            videolabel: this.str(hidden ? 'liveshowvideopeer' : 'livehidevideopeer', name),
        };
    }

    /**
     * Re-render the participant list soon (several changes in a row render once).
     */
    scheduleRefresh() {
        if (!this.panel || !this.joined || this.refreshtimer) {
            return;
        }
        this.refreshpending = new Pending('vrroomruntime_builtin/live/controller:refresh');
        this.refreshtimer = window.setTimeout(() => {
            this.refreshtimer = null;
            const pending = this.refreshpending;
            this.refreshpending = null;
            const release = () => {
                if (pending) {
                    pending.resolve();
                }
            };
            if (!this.panel || !this.joined) {
                release();
                return;
            }
            const focused = this.focusedPeerAction();
            this.hud.update();
            this.panel.setParticipants(this.participants()).then(() => {
                this.refocusPeerAction(focused);
                return undefined;
            }).catch(Notification.exception).finally(release);
        }, 100);
    }

    /**
     * The person whose "Mute for me" button has the keyboard focus, or ''.
     *
     * @returns {string} Peer id.
     */
    focusedMutePeer() {
        const container = region(this.root, 'vrroom-liveroom');
        const active = document.activeElement;
        return container && active && container.contains(active) ? mutePeerOf(active) : '';
    }

    /**
     * Give the focus back to a person's "Mute for me" button after the list was drawn again, when
     * the focus was lost with the old button (and nothing else took it meanwhile).
     *
     * @param {string} peerid Peer id from focusedMutePeer().
     */
    refocusMutePeer(peerid) {
        if (!peerid) {
            return;
        }
        const active = document.activeElement;
        if (active && active !== document.body) {
            return;
        }
        const container = region(this.root, 'vrroom-liveroom');
        // The peer id is 32 hex characters (checked by mutePeerOf), safe in a selector.
        const button = container
            ? container.querySelector(`[data-peerid="${peerid}"] [data-action="vrroom-live-mutepeer"]`) : null;
        if (button) {
            button.focus();
        }
    }

    /**
     * The per-person button (mute or hide video for me) that has the keyboard focus, or null.
     *
     * @returns {{peerid: string, action: string}|null}
     */
    focusedPeerAction() {
        const container = region(this.root, 'vrroom-liveroom');
        const active = document.activeElement;
        if (!container || !active || !container.contains(active)) {
            return null;
        }
        const peerid = mutePeerOf(active);
        return peerid ? {peerid: peerid, action: 'vrroom-live-mutepeer'} : peerActionOf(active, PEER_ACTIONS);
    }

    /**
     * Give the focus back to a per-person button after the list was drawn again, when the focus
     * was lost with the old button (and nothing else took it meanwhile).
     *
     * @param {{peerid: string, action: string}|null} focused From focusedPeerAction().
     */
    refocusPeerAction(focused) {
        if (!focused) {
            return;
        }
        if (focused.action === 'vrroom-live-mutepeer') {
            this.refocusMutePeer(focused.peerid);
            return;
        }
        const active = document.activeElement;
        if (active && active !== document.body) {
            return;
        }
        const container = region(this.root, 'vrroom-liveroom');
        // The peer id is 32 hex characters and the action one of PEER_ACTIONS (peerActionOf), safe in a selector.
        const button = container && PEER_ACTIONS.indexOf(focused.action) >= 0
            ? container.querySelector(`[data-peerid="${focused.peerid}"] [data-action="${focused.action}"]`) : null;
        if (button) {
            button.focus();
        }
    }

    /**
     * Start the state and speaking timers.
     */
    startTimers() {
        this.stopTimers();
        this.statetimer = window.setInterval(() => {
            this.sendState();
            const waiting = this.transport && this.transport.getPeers().some((peer) => !peer.connected);
            if (waiting) {
                this.scheduleRefresh();
            }
        }, STATE_INTERVAL);
        this.speakingtimer = window.setInterval(() => {
            if (!this.panel || !this.transport) {
                return;
            }
            const self = this.transport.getSelf();
            const selfid = self ? self.peerid : '';
            this.panel.setSpeaking((peerid) => (peerid === selfid ? this.voice.isLocalSpeaking() : this.voice.isSpeaking(peerid)));
        }, SPEAKING_INTERVAL);
    }

    /**
     * Stop the timers.
     */
    stopTimers() {
        if (this.statetimer) {
            window.clearInterval(this.statetimer);
            this.statetimer = null;
        }
        if (this.speakingtimer) {
            window.clearInterval(this.speakingtimer);
            this.speakingtimer = null;
        }
        if (this.actortimer) {
            window.clearInterval(this.actortimer);
            this.actortimer = null;
        }
        if (this.refreshtimer) {
            window.clearTimeout(this.refreshtimer);
            this.refreshtimer = null;
        }
        if (this.refreshpending) {
            this.refreshpending.resolve();
            this.refreshpending = null;
        }
    }
}

/**
 * Create the live room of a launch.
 *
 * @param {HTMLElement} root The VR room root.
 * @param {Object} config Launch config.
 * @param {Object} session The session.
 * @returns {LiveController|null} null when live mode is not available for this launch.
 */
export const createLiveController = (root, config, session) => {
    if (!config || !config.live || !config.live.available) {
        // Live mode is on but its rooms cannot work: the room opens for one person and says so.
        if (config && config.live) {
            showSoloRoom(root, config);
        }
        return null;
    }
    return new LiveController(root, config, session);
};
