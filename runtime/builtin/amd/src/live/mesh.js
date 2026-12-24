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
 * Mesh transport: one direct WebRTC connection between every pair of browsers in a live room.
 *
 * Signalling (offers, answers, ICE candidates) goes through Moodle (live/signalling). Each link
 * has two negotiated data channels (pose: unordered, no retransmits; state: reliable), one audio
 * transceiver and, when the live config allows video, one video transceiver from the start, so the
 * microphone and the camera are switched with replaceTrack and never need a renegotiation (no
 * reconnect, no flicker of the avatar). Links use perfect negotiation (the polite peer has the greater peer id) and carry
 * a generation number: a higher generation replaces a link, a lower one is ignored.
 *
 * Peers see each other's IP addresses (ICE candidates); the activity UI and the privacy metadata
 * say so.
 *
 * The per-peer maps of media and data connections follow mod_gear's collaborative mode; PeerJS
 * is not used.
 *
 * @module     vrroomruntime_builtin/live/mesh
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {Transport} from 'vrroomruntime_builtin/live/transport';
import {encode, decode} from 'vrroomruntime_builtin/live/codec';
import {createSignalling, RECONNECTING_AFTER} from 'vrroomruntime_builtin/live/signalling';
import {VIDEO_MAX_BITRATE, VIDEO_MAX_FRAMERATE} from 'vrroomruntime_builtin/live/videostate';

/** Skip a peer's pose channel while this many bytes wait to be sent. */
const POSE_BUFFER_LIMIT = 16384;

/** Pose messages accepted per peer per second. */
const MAX_POSE_PER_SECOND = 30;

/** Most state messages accepted from one peer per second (before decoding; world messages included). */
const MAX_STATE_PER_SECOND = 80;

/**
 * Most world messages ("world1") accepted from one peer per second: their own share, so that a busy world never
 * crowds out a peer's ordinary state (its room, microphone) and an "aw".
 */
export const MAX_WORLD_PER_SECOND = 45;

/** Most ordinary states accepted from one peer per second, apart from world messages. */
export const MAX_PLAIN_STATE_PER_SECOND = 35;

/** Local ICE candidates are batched for this long (ms). */
const CANDIDATE_BATCH_DELAY = 100;

/** Candidates per signal (server limit). */
const MAX_CANDIDATES_PER_SIGNAL = 30;

/** After a failure and an ICE restart, wait this long for 'connected' (ms). */
const RESTART_GRACE = 15000;

/** A new link that has not connected after this long is re-created (ms). */
const CONNECT_TIMEOUT = 20000;

/** Re-creations of one peer's link before giving up until something changes. */
const MAX_REGENERATIONS = 5;

/**
 * A 'gone' poll within this time of the last good one means another window took over (ms): the server keeps who is only silent
 * longer than that (room_manager::KEPT_FOR).
 */
const REPLACED_WINDOW = 70000;

/** How often, and after how long (ms), coming back into the room is tried again while there is no network. */
const REJOIN_TRIES = 20;
const REJOIN_DELAY = 3000;

/** Ask for fresh TURN credentials when they expire within this many seconds. */
const ICE_REFRESH_MARGIN = 600;

/** Do not ask for fresh ICE servers more often than this (ms). */
const ICE_REFRESH_RETRY = 60000;

/** Largest generation number (server validator). */
const MAX_GEN = 1000000;

/** Data channel settings (contract §3.5). */
const CHANNELS = Object.freeze({
    pose: Object.freeze({negotiated: true, id: 0, ordered: false, maxRetransmits: 0}),
    state: Object.freeze({negotiated: true, id: 1, ordered: true}),
});

/** Server error codes → state reasons. */
const REASONS = Object.freeze({
    errorliveroomfull: 'full',
    errorlivedisabled: 'disabled',
    errorlivenoroom: 'noroom',
    errorlivebusy: 'busy',
    errorlivenotallowed: 'notallowed',
    errorliveroomnotfound: 'noroom',
    errorliveroomgone: 'roomgone',
    errorliveroomlimit: 'limit',
    network: 'network',
});

/**
 * Remove our presence from the server, ignoring a failure (best effort).
 *
 * @param {Object} signalling The signalling client.
 */
const quietLeave = (signalling) => {
    signalling.leave().catch(() => undefined);
};

/**
 * Map an error to a state reason.
 *
 * @param {*} error Error with errorcode (from signalling).
 * @returns {string}
 */
const reasonFor = (error) => {
    const code = error && typeof error.errorcode === 'string' ? error.errorcode : '';
    return Object.prototype.hasOwnProperty.call(REASONS, code) ? REASONS[code] : 'error';
};

/**
 * An Error for a failed join.
 *
 * @param {string} reason State reason.
 * @param {*} [cause] Original error.
 * @returns {Error} With reason, errorcode and cause.
 */
const joinError = (reason, cause) => {
    const error = new Error(cause && cause.message ? cause.message : reason);
    error.reason = reason;
    error.errorcode = cause && cause.errorcode ? cause.errorcode : reason;
    error.cause = cause;
    return error;
};

/**
 * Convert server ICE servers to RTCIceServer objects.
 *
 * @param {Array} list Servers from live_join / live_poll.
 * @returns {Array<Object>}
 */
const toIceServers = (list) => (Array.isArray(list) ? list : []).filter((server) => server
        && Array.isArray(server.urls) && server.urls.length).map((server) => {
    const out = {urls: server.urls.filter((url) => typeof url === 'string')};
    if (server.username) {
        out.username = String(server.username);
    }
    if (server.credential) {
        out.credential = String(server.credential);
    }
    return out;
}).filter((server) => server.urls.length);

/**
 * Whether a value is a valid generation number.
 *
 * @param {*} gen
 * @returns {boolean}
 */
const isGen = (gen) => Number.isInteger(gen) && gen >= 0 && gen <= MAX_GEN;

/**
 * Copy a peer for listeners.
 *
 * @param {Object} peer
 * @returns {Object}
 */
/**
 * The roster fields that say how a person's avatar looks, all strings ('' for none): appearance (a
 * vrroom-avatar/1 JSON string), picture (their profile picture URL) and assets (a JSON object of
 * costume and hat URLs). Every one of them is kept and compared, so a field added to the roster is
 * added here once.
 */
const LOOK_FIELDS = ['appearance', 'picture', 'assets'];

/** What the server says about a person for the person menu, per viewer (room_manager::roster()). */
const PERSON_FLAGS = Object.freeze(['moderate', 'blocked', 'canmessage']);

const copyPeer = (peer) => {
    const copy = {peerid: peer.peerid, name: peer.name, kind: peer.kind, connected: peer.connected, present: !!peer.present};
    LOOK_FIELDS.forEach((field) => {
        copy[field] = peer[field] || '';
    });
    PERSON_FLAGS.forEach((field) => {
        copy[field] = !!peer[field];
    });
    copy.messageurl = peer.messageurl || '';
    return copy;
};

/**
 * The person-menu fields of a roster entry.
 *
 * @param {Object} entry Roster entry.
 * @returns {Object} {moderate, blocked, canmessage, messageurl}
 */
const personFields = (entry) => {
    const fields = {messageurl: typeof entry.messageurl === 'string' ? entry.messageurl : ''};
    PERSON_FLAGS.forEach((field) => {
        fields[field] = entry[field] === true;
    });
    return fields;
};

/**
 * Whether a transceiver carries the given kind of media and is usable.
 *
 * @param {RTCRtpTransceiver} transceiver
 * @param {string} kind 'audio' or 'video'.
 * @returns {boolean}
 */
const isTransceiverOf = (transceiver, kind) => !transceiver.stopped && transceiver.currentDirection !== 'stopped'
    && !!transceiver.receiver && !!transceiver.receiver.track && transceiver.receiver.track.kind === kind;

/**
 * Whether a transceiver carries audio and is usable.
 *
 * @param {RTCRtpTransceiver} transceiver
 * @returns {boolean}
 */
const isAudioTransceiver = (transceiver) => isTransceiverOf(transceiver, 'audio');

/**
 * Whether a transceiver carries video and is usable.
 *
 * @param {RTCRtpTransceiver} transceiver
 * @returns {boolean}
 */
const isVideoTransceiver = (transceiver) => isTransceiverOf(transceiver, 'video');

/** Send encodings of the video transceiver: small and cheap for a mesh of up to 6. */
const VIDEO_ENCODING = Object.freeze({maxBitrate: VIDEO_MAX_BITRATE, maxFramerate: VIDEO_MAX_FRAMERATE});

/**
 * Cap the bitrate and frame rate of a video sender (setParameters; ignored where it fails, for
 * example before the first negotiation in some browsers).
 *
 * @param {RTCRtpSender} sender
 * @returns {Promise}
 */
const limitVideo = (sender) => {
    if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
        return Promise.resolve();
    }
    let params;
    try {
        params = sender.getParameters();
    } catch (error) {
        return Promise.resolve();
    }
    if (!params || !Array.isArray(params.encodings) || !params.encodings.length) {
        return Promise.resolve();
    }
    const first = params.encodings[0];
    if (first.maxBitrate === VIDEO_ENCODING.maxBitrate && first.maxFramerate === VIDEO_ENCODING.maxFramerate) {
        return Promise.resolve();
    }
    first.maxBitrate = VIDEO_ENCODING.maxBitrate;
    first.maxFramerate = VIDEO_ENCODING.maxFramerate;
    return Promise.resolve().then(() => sender.setParameters(params)).catch((error) => Log.debug(error));
};

/**
 * Whether a remote video track brings frames now.
 *
 * @param {MediaStreamTrack} track
 * @returns {boolean}
 */
const isFlowing = (track) => !!track && track.readyState === 'live' && !track.muted;

/**
 * One RTCPeerConnection to one remote peer (exported for the tests of its per-peer limits).
 */
export class Link {
    /**
     * Constructor.
     *
     * @param {MeshTransport} mesh Owner.
     * @param {string} peerid Remote peer id.
     * @param {number} gen Generation.
     * @param {boolean} initiator Whether this side sends the first offer.
     */
    constructor(mesh, peerid, gen, initiator) {
        this.mesh = mesh;
        this.peerid = peerid;
        this.gen = gen;
        this.initiator = initiator;
        this.polite = mesh.self.peerid > peerid;
        this.makingOffer = false;
        this.ignoreOffer = false;
        // A responding link makes offers of its own (ICE restarts) only after its first answer.
        this.ready = initiator;
        this.closed = false;
        this.connected = false;
        this.stream = null;
        this.videotrack = null;
        this.videostream = null;
        this.queue = Promise.resolve();
        this.candidates = [];
        this.candidatetimer = null;
        this.watchdog = null;
        this.posetimes = [];
        this.statetimes = [];
        this.worldtimes = [];
        this.plaintimes = [];
        this.pc = new mesh.PeerConnection({iceServers: mesh.iceservers, iceTransportPolicy: 'all'});
        this.channels = {
            pose: this.pc.createDataChannel('pose', CHANNELS.pose),
            state: this.pc.createDataChannel('state', CHANNELS.state),
        };
        Object.keys(this.channels).forEach((name) => {
            const channel = this.channels[name];
            channel.onopen = () => this.updateConnected();
            channel.onclose = () => this.updateConnected();
            channel.onmessage = (e) => this.mesh.onData(this, name, e.data);
        });
        this.pc.onnegotiationneeded = () => this.negotiate();
        this.pc.onicecandidate = (e) => this.queueCandidate(e.candidate);
        this.pc.ontrack = (e) => this.onTrack(e);
        this.pc.onconnectionstatechange = () => this.onConnectionState();
        this.pc.oniceconnectionstatechange = () => {
            if (typeof this.pc.connectionState !== 'string') {
                this.onConnectionState();
            }
        };
        if (initiator) {
            const transceiver = this.pc.addTransceiver('audio', {direction: 'sendrecv'});
            if (mesh.localtrack) {
                Promise.resolve(transceiver.sender.replaceTrack(mesh.localtrack)).catch((error) => Log.debug(error));
            }
            if (mesh.videoallowed) {
                this.addVideoTransceiver();
            }
        }
        this.arm(CONNECT_TIMEOUT, 'connect');
    }

    /**
     * Add the video transceiver of an initiating link (sendrecv from the start, with or without
     * a camera track), so turning the camera on later is a replaceTrack and no renegotiation.
     */
    addVideoTransceiver() {
        let transceiver = null;
        try {
            transceiver = this.pc.addTransceiver('video', {direction: 'sendrecv', sendEncodings: [VIDEO_ENCODING]});
        } catch (error) {
            // Browsers without sendEncodings in addTransceiver: capped after the negotiation.
            try {
                transceiver = this.pc.addTransceiver('video', {direction: 'sendrecv'});
            } catch (inner) {
                Log.debug(inner);
                return;
            }
        }
        if (this.mesh.localvideo) {
            Promise.resolve(transceiver.sender.replaceTrack(this.mesh.localvideo)).catch((error) => Log.debug(error));
        }
    }

    /**
     * Start (or restart) the watchdog.
     *
     * @param {number} delay Milliseconds.
     * @param {string} why 'connect' or 'failed'.
     */
    arm(delay, why) {
        this.disarm();
        this.watchdog = setTimeout(() => {
            this.watchdog = null;
            this.mesh.onLinkTimeout(this, why);
        }, delay);
    }

    /**
     * Stop the watchdog.
     */
    disarm() {
        if (this.watchdog) {
            clearTimeout(this.watchdog);
            this.watchdog = null;
        }
    }

    /**
     * The connection state, with a fallback for browsers without connectionState.
     *
     * @returns {string}
     */
    connectionState() {
        if (typeof this.pc.connectionState === 'string') {
            return this.pc.connectionState;
        }
        const ice = this.pc.iceConnectionState;
        return ice === 'completed' ? 'connected' : ice;
    }

    /**
     * React to connection state changes.
     */
    onConnectionState() {
        if (this.closed) {
            return;
        }
        const state = this.connectionState();
        if (state === 'connected') {
            this.disarm();
            this.limitVideo();
        } else if (state === 'failed') {
            if (typeof this.pc.restartIce === 'function') {
                try {
                    this.pc.restartIce();
                } catch (error) {
                    Log.debug(error);
                }
            }
            this.arm(RESTART_GRACE, 'failed');
        }
        this.updateConnected();
    }

    /**
     * Recompute "connected": the connection is up and the state channel is open (so the first
     * state message is not lost).
     */
    updateConnected() {
        if (this.closed) {
            return;
        }
        const connected = this.connectionState() === 'connected' && this.channels.state.readyState === 'open';
        if (connected !== this.connected) {
            this.connected = connected;
            this.mesh.onLinkConnected(this, connected);
        }
    }

    /**
     * Send our offer (perfect negotiation: onnegotiationneeded).
     */
    negotiate() {
        // Creating the data channels flags negotiation on a responding link too; its first
        // description must be the answer to the remote offer.
        if (this.closed || !this.ready) {
            return;
        }
        this.makingOffer = true;
        Promise.resolve().then(() => this.pc.setLocalDescription()).then(() => {
            this.sendDescription();
            return;
        }).catch((error) => Log.debug(error)).then(() => {
            this.makingOffer = false;
            return;
        }).catch(() => undefined);
    }

    /**
     * Send the current local description.
     */
    sendDescription() {
        const description = this.pc.localDescription;
        if (this.closed || !description || (description.type !== 'offer' && description.type !== 'answer')) {
            return;
        }
        this.mesh.signal(this.peerid, 'description', {gen: this.gen, type: description.type, sdp: description.sdp});
    }

    /**
     * Process a signal for this link, in order.
     *
     * @param {string} type 'description' or 'candidates'.
     * @param {Object} payload Parsed payload.
     */
    handleSignal(type, payload) {
        this.queue = this.queue.then(() => {
            if (this.closed) {
                return undefined;
            }
            return type === 'description' ? this.onDescription(payload) : this.onCandidates(payload);
        }).catch((error) => {
            if (!this.ignoreOffer) {
                Log.debug(error);
            }
        });
    }

    /**
     * Apply a remote description.
     *
     * @param {Object} payload {gen, type, sdp}.
     * @returns {Promise|undefined}
     */
    onDescription(payload) {
        if ((payload.type !== 'offer' && payload.type !== 'answer') || typeof payload.sdp !== 'string') {
            return undefined;
        }
        const offerCollision = payload.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable');
        this.ignoreOffer = !this.polite && offerCollision;
        if (this.ignoreOffer) {
            return undefined;
        }
        return this.pc.setRemoteDescription({type: payload.type, sdp: payload.sdp}).then(() => {
            if (payload.type !== 'offer' || this.closed) {
                return undefined;
            }
            return this.answerOffer();
        });
    }

    /**
     * Answer an applied remote offer.
     *
     * @returns {Promise}
     */
    answerOffer() {
        return this.prepareTransceivers().then(() => this.pc.setLocalDescription()).then(() => {
            this.sendDescription();
            this.ready = true;
            return undefined;
        });
    }

    /**
     * Before answering: every audio transceiver sends and receives, with the current local track;
     * every video transceiver too when video is allowed here (with the current camera track, or
     * none), and it is inactive otherwise.
     *
     * @returns {Promise}
     */
    prepareTransceivers() {
        const promises = [];
        this.pc.getTransceivers().filter(isAudioTransceiver).forEach((transceiver) => {
            try {
                transceiver.direction = 'sendrecv';
            } catch (error) {
                Log.debug(error);
            }
            promises.push(Promise.resolve(transceiver.sender.replaceTrack(this.mesh.localtrack))
                .catch((error) => Log.debug(error)));
        });
        this.pc.getTransceivers().filter(isVideoTransceiver).forEach((transceiver) => {
            const allowed = this.mesh.videoallowed;
            try {
                transceiver.direction = allowed ? 'sendrecv' : 'inactive';
            } catch (error) {
                Log.debug(error);
            }
            promises.push(Promise.resolve(transceiver.sender.replaceTrack(allowed ? this.mesh.localvideo : null))
                .catch((error) => Log.debug(error)));
        });
        return Promise.all(promises);
    }

    /**
     * Cap the video senders of this link (after a negotiation, when the encodings exist).
     *
     * @returns {Promise}
     */
    limitVideo() {
        if (this.closed || !this.mesh.videoallowed) {
            return Promise.resolve();
        }
        return Promise.all(this.pc.getTransceivers().filter(isVideoTransceiver)
            .map((transceiver) => limitVideo(transceiver.sender)));
    }

    /**
     * Add remote ICE candidates.
     *
     * @param {Object} payload {gen, candidates}.
     * @returns {Promise}
     */
    onCandidates(payload) {
        const list = Array.isArray(payload.candidates) ? payload.candidates : [];
        let chain = Promise.resolve();
        list.forEach((entry) => {
            if (!entry || typeof entry.candidate !== 'string') {
                return;
            }
            const init = {candidate: entry.candidate};
            if (typeof entry.sdpMid === 'string') {
                init.sdpMid = entry.sdpMid;
            }
            if (Number.isInteger(entry.sdpMLineIndex)) {
                init.sdpMLineIndex = entry.sdpMLineIndex;
            }
            if (typeof entry.usernameFragment === 'string' && entry.usernameFragment !== '') {
                init.usernameFragment = entry.usernameFragment;
            }
            chain = chain.then(() => this.pc.addIceCandidate(init)).catch((error) => {
                // End-of-candidates is not understood everywhere; ignored offers bring stray candidates.
                if (!this.ignoreOffer && init.candidate !== '') {
                    Log.debug(error);
                }
            });
        });
        return chain;
    }

    /**
     * Batch a local candidate (null or '' = end of candidates).
     *
     * @param {RTCIceCandidate|null} candidate
     */
    queueCandidate(candidate) {
        if (this.closed) {
            return;
        }
        let entry;
        if (candidate && candidate.candidate) {
            if (candidate.candidate.length > 512) {
                return;
            }
            const mid = typeof candidate.sdpMid === 'string' && /^[A-Za-z0-9_-]{0,32}$/.test(candidate.sdpMid)
                ? candidate.sdpMid : null;
            const index = Number.isInteger(candidate.sdpMLineIndex) && candidate.sdpMLineIndex >= 0
                && candidate.sdpMLineIndex <= 15 ? candidate.sdpMLineIndex : null;
            if (mid === null && index === null) {
                return;
            }
            const ufrag = typeof candidate.usernameFragment === 'string' && candidate.usernameFragment.length <= 64
                ? candidate.usernameFragment : null;
            entry = {candidate: candidate.candidate, sdpMid: mid, sdpMLineIndex: index, usernameFragment: ufrag};
        } else {
            const last = this.candidates[this.candidates.length - 1];
            if (last && last.candidate === '') {
                return;
            }
            entry = {candidate: '', sdpMid: null, sdpMLineIndex: null, usernameFragment: null};
        }
        this.candidates.push(entry);
        if (!this.candidatetimer) {
            this.candidatetimer = setTimeout(() => this.flushCandidates(), CANDIDATE_BATCH_DELAY);
        }
    }

    /**
     * Send batched candidates, at most MAX_CANDIDATES_PER_SIGNAL per signal.
     */
    flushCandidates() {
        this.candidatetimer = null;
        if (this.closed) {
            return;
        }
        while (this.candidates.length) {
            const chunk = this.candidates.splice(0, MAX_CANDIDATES_PER_SIGNAL);
            this.mesh.signal(this.peerid, 'candidates', {gen: this.gen, candidates: chunk});
        }
    }

    /**
     * Remote media arrived.
     *
     * @param {RTCTrackEvent} e
     */
    onTrack(e) {
        if (this.closed || !e.track) {
            return;
        }
        if (e.track.kind === 'video') {
            this.onVideoTrack(e.track);
            return;
        }
        if (e.track.kind !== 'audio') {
            return;
        }
        const stream = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
        if (this.stream === stream) {
            return;
        }
        if (this.stream) {
            this.mesh.onLinkTrackEnded(this);
        }
        this.stream = stream;
        e.track.addEventListener('ended', () => {
            if (this.stream === stream && !this.closed) {
                this.stream = null;
                this.mesh.onLinkTrackEnded(this);
            }
        });
        this.mesh.onLinkTrack(this, stream);
    }

    /**
     * Remote video arrived: report it now and whenever it mutes, unmutes or ends (the sender's
     * replaceTrack(null) makes it mute after a moment; the state message says so sooner).
     *
     * @param {MediaStreamTrack} track
     */
    onVideoTrack(track) {
        if (this.videotrack === track) {
            return;
        }
        if (!this.mesh.videoallowed) {
            return;
        }
        this.videotrack = track;
        this.videostream = new MediaStream([track]);
        const stream = this.videostream;
        const report = () => {
            if (this.closed || this.videotrack !== track) {
                return;
            }
            this.mesh.onLinkVideo(this, stream, isFlowing(track));
        };
        track.addEventListener('mute', report);
        track.addEventListener('unmute', report);
        track.addEventListener('ended', () => {
            if (this.closed || this.videotrack !== track) {
                return;
            }
            this.videotrack = null;
            this.videostream = null;
            this.mesh.onLinkVideo(this, null, false);
        });
        report();
    }

    /**
     * Send data on a channel if it is open.
     *
     * @param {string} name 'pose' or 'state'.
     * @param {string} data Encoded message.
     * @returns {boolean} Whether it was sent.
     */
    sendData(name, data) {
        const channel = this.channels[name];
        if (this.closed || !channel || channel.readyState !== 'open') {
            return false;
        }
        if (name === 'pose' && channel.bufferedAmount >= POSE_BUFFER_LIMIT) {
            return false;
        }
        try {
            channel.send(data);
            return true;
        } catch (error) {
            Log.debug(error);
            return false;
        }
    }

    /**
     * Whether another state message from this peer may be accepted now (a flood is dropped).
     *
     * @param {number} now Milliseconds.
     * @returns {boolean}
     */
    acceptState(now) {
        return Link.within(this.statetimes, now, MAX_STATE_PER_SECOND);
    }

    /**
     * Whether a decoded state message from this peer may be taken now: world messages and ordinary states each have
     * their own share of the second.
     *
     * @param {number} now Milliseconds.
     * @param {boolean} world Whether it is a world message.
     * @returns {boolean}
     */
    acceptKind(now, world) {
        return world ? Link.within(this.worldtimes, now, MAX_WORLD_PER_SECOND)
            : Link.within(this.plaintimes, now, MAX_PLAIN_STATE_PER_SECOND);
    }

    /**
     * Count a message in a one-second window, if the window has room.
     *
     * @param {number[]} times The window's times (changed).
     * @param {number} now Milliseconds.
     * @param {number} most
     * @returns {boolean}
     */
    static within(times, now, most) {
        while (times.length && now - times[0] >= 1000) {
            times.shift();
        }
        if (times.length >= most) {
            return false;
        }
        times.push(now);
        return true;
    }

    /**
     * Whether another pose message from this peer may be accepted now.
     *
     * @param {number} now Milliseconds.
     * @returns {boolean}
     */
    acceptPose(now) {
        while (this.posetimes.length && now - this.posetimes[0] >= 1000) {
            this.posetimes.shift();
        }
        if (this.posetimes.length >= MAX_POSE_PER_SECOND) {
            return false;
        }
        this.posetimes.push(now);
        return true;
    }

    /**
     * Switch the local audio track (no renegotiation).
     *
     * @param {MediaStreamTrack|null} track
     * @returns {Promise}
     */
    setTrack(track) {
        if (this.closed) {
            return Promise.resolve();
        }
        return Promise.all(this.pc.getTransceivers().filter(isAudioTransceiver).map((transceiver) =>
            Promise.resolve(transceiver.sender.replaceTrack(track)).catch((error) => Log.debug(error))));
    }

    /**
     * Switch the local camera track (no renegotiation; null sends nothing).
     *
     * @param {MediaStreamTrack|null} track
     * @returns {Promise}
     */
    setVideoTrack(track) {
        if (this.closed) {
            return Promise.resolve();
        }
        return Promise.all(this.pc.getTransceivers().filter(isVideoTransceiver).map((transceiver) =>
            Promise.resolve(transceiver.sender.replaceTrack(track)).then(() => limitVideo(transceiver.sender))
                .catch((error) => Log.debug(error))));
    }

    /**
     * Apply new ICE servers.
     *
     * @param {Array} iceservers
     */
    setIceServers(iceservers) {
        if (this.closed) {
            return;
        }
        try {
            this.pc.setConfiguration({iceServers: iceservers, iceTransportPolicy: 'all'});
        } catch (error) {
            Log.debug(error);
        }
    }

    /**
     * Close everything. Reports the end of the remote stream; the caller handles the peer state.
     */
    close() {
        if (this.closed) {
            return;
        }
        this.closed = true;
        this.disarm();
        if (this.candidatetimer) {
            clearTimeout(this.candidatetimer);
            this.candidatetimer = null;
        }
        this.candidates = [];
        Object.keys(this.channels).forEach((name) => {
            const channel = this.channels[name];
            channel.onopen = null;
            channel.onclose = null;
            channel.onmessage = null;
            try {
                channel.close();
            } catch (error) {
                Log.debug(error);
            }
        });
        this.pc.onnegotiationneeded = null;
        this.pc.onicecandidate = null;
        this.pc.ontrack = null;
        this.pc.onconnectionstatechange = null;
        this.pc.oniceconnectionstatechange = null;
        try {
            this.pc.close();
        } catch (error) {
            Log.debug(error);
        }
        if (this.stream) {
            this.stream = null;
            this.mesh.onLinkTrackEnded(this, true);
        }
        if (this.videostream) {
            this.videotrack = null;
            this.videostream = null;
            this.mesh.onLinkVideo(this, null, false, true);
        }
        this.connected = false;
    }
}

/**
 * Transport over a mesh of direct browser-to-browser connections.
 */
class MeshTransport extends Transport {
    /**
     * Constructor.
     *
     * @param {Object} liveconfig The launch config live block (§3.1).
     * @param {Object} options {signalling?: Signalling, RTCPeerConnection?: constructor} (tests).
     */
    constructor(liveconfig, options) {
        super();
        this.config = liveconfig || {};
        this.signalling = options.signalling || createSignalling(this.config);
        this.PeerConnection = options.RTCPeerConnection
            || (typeof window !== 'undefined' && window.RTCPeerConnection ? window.RTCPeerConnection : null);
        this.state = 'idle';
        this.self = null;
        this.room = null;
        this.groupid = Number(this.config.defaultgroupid) || 0;
        /** Room number to join (0 starts a new room); after a join the number actually joined. */
        this.roomnumber = Math.max(0, Math.floor(Number(this.config.room) || 0));
        /** @type {Map<string, Object>} peer id → peer */
        this.peers = new Map();
        /** @type {Map<string, Link>} peer id → link */
        this.links = new Map();
        /** @type {Map<string, number>} peer id → re-creations since the last connection */
        this.regens = new Map();
        this.iceservers = [];
        this.iceexpires = 0;
        this.icerequested = 0;
        this.localtrack = null;
        /** Webcams in this room (live config 'video': site and activity setting). */
        this.videoallowed = this.config.video === true;
        this.localvideo = null;
        this.lastok = 0;
        this.joining = null;
        this.rejoining = false;
        this.rejointimer = null;
        this.disposed = false;
        this.unsubscribe = this.signalling.onSendError((detail) => this.onSendError(detail));
    }

    /**
     * Transport kind.
     *
     * @returns {string}
     */
    get kind() {
        return 'mesh';
    }

    /**
     * The mesh carries the gestures ("hands1"), the seat ("seats1") and the shared actors ("actors1") of a pose and the
     * slide ("slides1"), the exhibits ("exhibit1"), the raised hands and the floor ("floor1") and the dance ("dance1")
     * and the walk goal ("goal1") of a state, the shared world ("world1", 0.2.6), and how one flies ("fly1") and the last
     * poke ("poke1", 0.2.6) of a state, and a house rule's let-through ("rule1", 0.2.8): browsers decode them with the
     * same codec. Presence in the room is witnessed by a server ("present1", DESIGN-shared-state §5): Moodle itself, by
     * this mesh's polls (live_poll records it), so shared credit counts.
     *
     * @param {string} name Feature name.
     * @returns {boolean}
     */
    hasFeature(name) {
        return name === 'hands1' || name === 'seats1' || name === 'slides1' || name === 'actors1' || name === 'exhibit1'
            || name === 'floor1' || name === 'dance1' || name === 'goal1' || name === 'world1' || name === 'fly1'
            || name === 'poke1' || name === 'follow1' || name === 'message1' || name === 'moderate1' || name === 'onetoone1'
            || name === 'group1' || name === 'rule1' || name === 'present1';
    }

    /**
     * What this transport can do.
     *
     * @returns {{voice: boolean, video: boolean, maxpeers: number}}
     */
    get capabilities() {
        const maxpeers = this.room ? this.room.maxpeers : this.config.maxpeers;
        return {voice: true, video: this.videoallowed, maxpeers: Number(maxpeers) || 0};
    }

    /**
     * The current state (one of STATES).
     *
     * @returns {string}
     */
    getState() {
        return this.state;
    }

    /**
     * Change state and tell listeners.
     *
     * @param {string} state
     * @param {string} reason
     */
    setState(state, reason) {
        this.state = state;
        this.emit('state', {state: state, reason: reason});
    }

    /**
     * Whether the room is in use (joined or reconnecting).
     *
     * @returns {boolean}
     */
    isActive() {
        return this.state === 'joined' || this.state === 'reconnecting';
    }

    /**
     * What join() resolves with.
     *
     * @returns {Object}
     */
    joinInfo() {
        return {
            self: this.getSelf(),
            room: this.room ? {
                groupid: this.room.groupid,
                number: this.room.number,
                name: this.room.name,
                maxpeers: this.room.maxpeers,
            } : null,
            peers: this.getPeers(),
        };
    }

    /**
     * Join the room.
     *
     * @param {number|{groupid: number, room: number}} [groupid] Group whose rooms to use (the default
     *     group when left out), or {groupid, room} with the room number (0 starts a new room).
     * @returns {Promise<Object>} {self, room, peers}; rejects with an Error carrying reason.
     */
    join(groupid) {
        if (this.disposed) {
            return Promise.reject(joinError('closed'));
        }
        if (this.isActive()) {
            return Promise.resolve(this.joinInfo());
        }
        if (this.joining) {
            return this.joining;
        }
        const requested = groupid && typeof groupid === 'object' ? groupid.groupid : groupid;
        if (requested !== undefined && requested !== null && isFinite(Number(requested))) {
            this.groupid = Number(requested);
        }
        const room = groupid && typeof groupid === 'object' ? Number(groupid.room) : NaN;
        if (isFinite(room) && room >= 0) {
            this.roomnumber = Math.floor(room);
        }
        if (!this.PeerConnection) {
            this.setState('failed', 'error');
            return Promise.reject(joinError('error'));
        }
        this.setState('joining', '');
        this.joining = this.signalling.join(this.groupid, this.roomnumber).then((result) => {
            this.joining = null;
            if (this.disposed || this.state !== 'joining') {
                // Left while joining: remove the presence the server just made.
                quietLeave(this.signalling);
                throw joinError('closed');
            }
            this.applyJoin(result);
            this.setState('joined', '');
            return this.joinInfo();
        }, (error) => {
            this.joining = null;
            const reason = reasonFor(error);
            if (this.state === 'joining') {
                this.setState('failed', reason);
            }
            throw joinError(reason, error);
        });
        return this.joining;
    }

    /**
     * Take over a live_join result: self, room, ICE servers, roster, links, poll loop.
     *
     * @param {Object} result live_join result.
     */
    applyJoin(result) {
        this.self = {
            peerid: String(result.peerid),
            name: String(this.config.selfname || ''),
            kind: Number(this.config.attemptid) ? 'attempt' : 'preview',
            connected: true,
        };
        this.groupid = Number(result.groupid) || 0;
        // After a start, the number the server chose: a rejoin re-enters the same room.
        this.roomnumber = Number(result.room) || this.roomnumber;
        this.room = {
            groupid: this.groupid,
            number: this.roomnumber,
            name: String(result.roomname || ''),
            maxpeers: Number(result.maxpeers) || 0,
        };
        this.iceservers = toIceServers(result.iceservers);
        this.iceexpires = Number(result.iceexpires) || 0;
        this.icerequested = 0;
        // Whoever left while coming back was being tried, and has joined again, is not coming back any more.
        this.rejoining = false;
        clearTimeout(this.rejointimer);
        this.rejointimer = null;
        this.lastok = Date.now();
        this.regens.clear();
        this.applyRoster(result.peers);
        // The newcomer opens a link to everybody already in the room.
        this.peers.forEach((peer) => this.replaceLink(peer.peerid, 0, true));
        this.signalling.start((poll) => this.onPoll(poll), (failures) => this.onNetworkError(failures));
    }

    /**
     * Bring the peer map in line with a server roster.
     *
     * @param {Array} roster [{peerid, name, kind}] of the others.
     */
    applyRoster(roster) {
        const seen = new Set();
        (Array.isArray(roster) ? roster : []).forEach((entry) => {
            if (!entry || typeof entry.peerid !== 'string' || !entry.peerid || (this.self && entry.peerid === this.self.peerid)) {
                return;
            }
            seen.add(entry.peerid);
            const name = String(entry.name || '');
            const kind = entry.kind === 'preview' ? 'preview' : 'attempt';
            const look = {};
            LOOK_FIELDS.forEach((field) => {
                look[field] = typeof entry[field] === 'string' ? entry[field] : '';
            });
            const person = personFields(entry);
            const peer = this.peers.get(entry.peerid);
            if (!peer) {
                const added = {peerid: entry.peerid, name, kind, connected: false, present: entry.present === true, ...look,
                    ...person};
                this.peers.set(entry.peerid, added);
                this.emit('peerjoined', {peer: copyPeer(added)});
            } else if (peer.name !== name || peer.kind !== kind || peer.present !== (entry.present === true)
                    || LOOK_FIELDS.some((field) => peer[field] !== look[field])
                    || Object.keys(person).some((field) => peer[field] !== person[field])) {
                peer.present = entry.present === true;
                peer.name = name;
                peer.kind = kind;
                Object.assign(peer, look, person);
                this.emit('peerupdated', {peer: copyPeer(peer)});
            }
        });
        Array.from(this.peers.keys()).forEach((peerid) => {
            if (!seen.has(peerid)) {
                this.removePeer(peerid, 'left');
            }
        });
    }

    /**
     * Remove a peer and its link.
     *
     * @param {string} peerid
     * @param {string} reason
     */
    removePeer(peerid, reason) {
        this.closeLink(peerid, false);
        this.regens.delete(peerid);
        if (this.peers.delete(peerid)) {
            this.emit('peerleft', {peerid: peerid, reason: reason});
        }
    }

    /**
     * Remove every peer and link.
     *
     * @param {string} reason
     */
    removeAllPeers(reason) {
        Array.from(this.peers.keys()).forEach((peerid) => this.removePeer(peerid, reason));
        Array.from(this.links.keys()).forEach((peerid) => this.closeLink(peerid, false));
    }

    /**
     * Close a peer's link.
     *
     * @param {string} peerid
     * @param {boolean} notify Whether to report the peer as no longer connected.
     */
    closeLink(peerid, notify) {
        const link = this.links.get(peerid);
        if (!link) {
            return;
        }
        this.links.delete(peerid);
        link.close();
        const peer = this.peers.get(peerid);
        if (notify && peer && peer.connected) {
            peer.connected = false;
            this.emit('peerupdated', {peer: copyPeer(peer)});
        }
    }

    /**
     * Replace a peer's link with a new one.
     *
     * @param {string} peerid
     * @param {number} gen Generation.
     * @param {boolean} initiator Whether the new link sends the first offer.
     * @returns {Link|null}
     */
    replaceLink(peerid, gen, initiator) {
        this.closeLink(peerid, true);
        if (!this.self || !this.peers.has(peerid)) {
            return null;
        }
        let link = null;
        try {
            link = new Link(this, peerid, gen, initiator);
        } catch (error) {
            Log.error(error);
            return null;
        }
        this.links.set(peerid, link);
        return link;
    }

    /**
     * Handle a poll result.
     *
     * @param {Object} result Poll result (signals parsed).
     */
    onPoll(result) {
        if (!this.isActive() || this.rejoining) {
            return;
        }
        if (result.status === 'closed' || result.status === 'removed') {
            // Removed: a teacher removed this person from the room ("moderate1"); joining again is refused.
            this.shutdown('left', result.status);
            return;
        }
        if (result.status !== 'ok') {
            if (result.status === 'full') {
                // Silent for a while, and others have taken every place meanwhile.
                this.shutdown('failed', 'full');
            } else if (Date.now() - this.lastok < REPLACED_WINDOW) {
                this.shutdown('left', 'replaced');
            } else {
                this.rejoin();
            }
            return;
        }
        // When it was asked, not when the answer was read: a computer may have slept between the two.
        this.lastok = result.asked || Date.now();
        if (this.state === 'reconnecting') {
            this.setState('joined', '');
        }
        this.applyRoster(result.peers);
        result.signals.forEach((signal) => this.onSignal(signal));
        if (result.iceexpires > 0 && result.iceexpires !== this.iceexpires) {
            this.iceservers = toIceServers(result.iceservers);
            this.iceexpires = result.iceexpires;
            this.links.forEach((link) => link.setIceServers(this.iceservers));
        }
        const now = Date.now();
        if (this.iceexpires > 0 && this.iceexpires - now / 1000 < ICE_REFRESH_MARGIN
                && now - this.icerequested > ICE_REFRESH_RETRY) {
            this.icerequested = now;
            this.signalling.refreshIce();
        }
    }

    /**
     * Handle one signal from a roster peer.
     *
     * @param {Object} signal {from, type, payload}.
     */
    onSignal(signal) {
        if (!this.peers.has(signal.from)) {
            return;
        }
        if (signal.type !== 'description' && signal.type !== 'candidates') {
            return;
        }
        const gen = signal.payload.gen;
        if (!isGen(gen)) {
            return;
        }
        let link = this.links.get(signal.from);
        if (!link || gen > link.gen) {
            // The remote side opened a (new) link: answer it.
            link = this.replaceLink(signal.from, gen, false);
        } else if (gen < link.gen) {
            return;
        }
        if (link) {
            link.handleSignal(signal.type, signal.payload);
        }
    }

    /**
     * Poll errors: after RECONNECTING_AFTER in a row, report 'reconnecting'.
     *
     * @param {number} failures Consecutive failures.
     */
    onNetworkError(failures) {
        if (failures >= RECONNECTING_AFTER && this.state === 'joined') {
            this.setState('reconnecting', 'network');
        }
    }

    /**
     * Our presence expired (a computer that slept, a long network outage): join again, with a new peer id; links are
     * re-created. The others stay in the picture meanwhile.
     *
     * @param {number} [tries] How often it has been tried without a network.
     */
    rejoin(tries = 0) {
        this.rejoining = true;
        this.setState('reconnecting', 'gone');
        Array.from(this.links.keys()).forEach((peerid) => this.closeLink(peerid, true));
        this.signalling.join(this.groupid, this.roomnumber).then((result) => {
            this.rejoining = false;
            if (this.disposed || this.state !== 'reconnecting') {
                quietLeave(this.signalling);
                return;
            }
            this.applyJoin(result);
            this.setState('joined', '');
            return;
        }, (error) => {
            if (this.state === 'reconnecting' && reasonFor(error) === 'network' && tries < REJOIN_TRIES) {
                // A computer that has just woken up may have no network yet.
                this.rejointimer = setTimeout(() => {
                    this.rejointimer = null;
                    if (!this.disposed && this.state === 'reconnecting') {
                        this.rejoin(tries + 1);
                    }
                }, REJOIN_DELAY);
                return;
            }
            this.rejoining = false;
            if (this.state === 'reconnecting') {
                this.shutdown('failed', reasonFor(error));
            }
        }).catch((error) => Log.error(error));
    }

    /**
     * End the session locally: stop polling, close links, forget peers.
     *
     * @param {string} state 'left' or 'failed'.
     * @param {string} reason State reason.
     */
    shutdown(state, reason) {
        this.signalling.stop();
        this.removeAllPeers('left');
        this.self = null;
        this.setState(state, reason);
    }

    /**
     * A refused or lost signal. Negotiation recovers through the link watchdog; the roster
     * removes peers that have gone.
     *
     * @param {Object} detail {to, type, error}.
     */
    onSendError(detail) {
        Log.debug('vrroomruntime_builtin/live/mesh: signal ' + detail.type + ' not delivered (' + detail.error + ')');
    }

    /**
     * A link's connected flag changed.
     *
     * @param {Link} link
     * @param {boolean} connected
     */
    onLinkConnected(link, connected) {
        if (this.links.get(link.peerid) !== link) {
            return;
        }
        const peer = this.peers.get(link.peerid);
        if (!peer) {
            return;
        }
        if (connected) {
            this.regens.set(link.peerid, 0);
        }
        if (peer.connected !== connected) {
            peer.connected = connected;
            this.emit('peerupdated', {peer: copyPeer(peer)});
        }
    }

    /**
     * A link did not connect in time: the impolite side (or, for a new link, its initiator)
     * re-creates it with the next generation.
     *
     * @param {Link} link
     * @param {string} why 'connect' or 'failed'.
     */
    onLinkTimeout(link, why) {
        if (link.closed || link.connected || this.links.get(link.peerid) !== link || !this.isActive()) {
            return;
        }
        if (link.polite && !(why === 'connect' && link.initiator)) {
            return;
        }
        const count = (this.regens.get(link.peerid) || 0) + 1;
        if (count > MAX_REGENERATIONS || link.gen >= MAX_GEN) {
            Log.debug('vrroomruntime_builtin/live/mesh: giving up on peer ' + link.peerid);
            return;
        }
        this.regens.set(link.peerid, count);
        this.replaceLink(link.peerid, link.gen + 1, true);
    }

    /**
     * A remote audio stream arrived.
     *
     * @param {Link} link
     * @param {MediaStream} stream
     */
    onLinkTrack(link, stream) {
        if (this.links.get(link.peerid) === link) {
            this.emit('track', {peerid: link.peerid, stream: stream});
        }
    }

    /**
     * A remote audio stream ended.
     *
     * @param {Link} link
     * @param {boolean} [closing] Whether the link is being closed (already removed from the map).
     */
    onLinkTrackEnded(link, closing) {
        if (closing || this.links.get(link.peerid) === link) {
            this.emit('trackended', {peerid: link.peerid});
        }
    }

    /**
     * A remote video track arrived, muted, unmuted or ended.
     *
     * @param {Link} link
     * @param {MediaStream|null} stream Stream with only the video track, or null when it ended.
     * @param {boolean} flowing Frames arrive.
     * @param {boolean} [closing] Whether the link is being closed (already removed from the map).
     */
    onLinkVideo(link, stream, flowing, closing) {
        if (closing || this.links.get(link.peerid) === link) {
            this.emit('video', {peerid: link.peerid, stream: stream, flowing: !!(stream && flowing)});
        }
    }

    /**
     * Data from a link's channel.
     *
     * @param {Link} link
     * @param {string} channel 'pose' or 'state'.
     * @param {*} data
     */
    onData(link, channel, data) {
        if (this.links.get(link.peerid) !== link || typeof data !== 'string') {
            return;
        }
        if (channel === 'pose' && !link.acceptPose(Date.now())) {
            return;
        }
        if (channel === 'state' && !link.acceptState(Date.now())) {
            return;
        }
        const message = decode(channel, data);
        if (!message) {
            return;
        }
        if (channel === 'state' && !link.acceptKind(Date.now(), message.t === 'w')) {
            return;
        }
        this.emit('message', {peerid: link.peerid, channel: channel, message: message});
    }

    /**
     * Queue a signal.
     *
     * @param {string} to
     * @param {string} type
     * @param {Object} payload
     */
    signal(to, type, payload) {
        if (this.isActive() && !this.rejoining) {
            this.signalling.send(to, type, payload);
        }
    }

    /**
     * Leave the room. Idempotent; never rejects.
     *
     * @returns {Promise<void>}
     */
    leave() {
        if (this.state === 'idle' || this.state === 'left' || this.state === 'failed') {
            this.signalling.stop();
            return this.signalling.leave();
        }
        const wasjoining = this.state === 'joining';
        this.removeAllPeers('left');
        this.self = null;
        this.setState('left', '');
        if (wasjoining) {
            // The pending join removes its presence when it resolves.
            return Promise.resolve();
        }
        return this.signalling.leave();
    }

    /**
     * Best-effort synchronous leave (pagehide).
     */
    leaveOnUnload() {
        this.signalling.leaveOnUnload();
        if (this.state !== 'idle' && this.state !== 'left' && this.state !== 'failed') {
            this.removeAllPeers('left');
            this.self = null;
            this.setState('left', '');
        }
    }

    /**
     * The local peer while joined.
     *
     * @returns {Object|null}
     */
    getSelf() {
        return this.self ? copyPeer(this.self) : null;
    }

    /**
     * The other peers.
     *
     * @returns {Object[]}
     */
    getPeers() {
        return Array.from(this.peers.values()).map(copyPeer);
    }

    /**
     * Whether the site gave this room any STUN or TURN server.
     *
     * @returns {boolean}
     */
    hasIceServers() {
        return this.iceservers.length > 0;
    }

    /**
     * Send to every peer whose channel is open.
     *
     * @param {string} channel 'pose' or 'state'.
     * @param {Object} message
     */
    broadcast(channel, message) {
        if (!this.isActive() || !this.links.size) {
            return;
        }
        const data = encode(channel, message);
        if (data === null) {
            return;
        }
        this.links.forEach((link) => link.sendData(channel, data));
    }

    /**
     * A teacher removes a person from the room through the server ("moderate1"'s remove on the mesh).
     *
     * @param {string} peerid The person.
     * @returns {Promise<boolean>} Whether they were removed.
     */
    removeFromRoom(peerid) {
        if (!this.isActive() || typeof this.signalling.remove !== 'function') {
            return Promise.resolve(false);
        }
        return this.signalling.remove(peerid);
    }

    /**
     * Send to one peer if its channel is open.
     *
     * @param {string} peerid
     * @param {string} channel 'pose' or 'state'.
     * @param {Object} message
     */
    send(peerid, channel, message) {
        const link = this.links.get(peerid);
        if (!this.isActive() || !link) {
            return;
        }
        const data = encode(channel, message);
        if (data !== null) {
            link.sendData(channel, data);
        }
    }

    /**
     * Set the local audio track on every link (replaceTrack, no renegotiation). New links pick it
     * up when they are created or answer.
     *
     * @param {MediaStreamTrack|null} track
     * @returns {Promise<void>}
     */
    setLocalAudio(track) {
        this.localtrack = track || null;
        return Promise.all(Array.from(this.links.values()).map((link) => link.setTrack(this.localtrack)))
            .then(() => undefined);
    }

    /**
     * Set the local camera track on every link (replaceTrack, no renegotiation). New links pick it
     * up when they are created or answer. Ignored when video is not allowed.
     *
     * @param {MediaStreamTrack|null} track
     * @returns {Promise<void>}
     */
    setLocalVideo(track) {
        this.localvideo = this.videoallowed && track ? track : null;
        return Promise.all(Array.from(this.links.values()).map((link) => link.setVideoTrack(this.localvideo)))
            .then(() => undefined);
    }

    /**
     * A peer's remote video stream (only the video track), or null.
     *
     * @param {string} peerid
     * @returns {MediaStream|null}
     */
    getRemoteVideo(peerid) {
        const link = this.links.get(peerid);
        return link && link.videostream ? link.videostream : null;
    }

    /**
     * A peer's remote audio stream.
     *
     * @param {string} peerid
     * @returns {MediaStream|null}
     */
    getRemoteStream(peerid) {
        const link = this.links.get(peerid);
        return link && link.stream ? link.stream : null;
    }

    /**
     * Leave (best effort) and release everything, listeners included.
     */
    dispose() {
        if (this.disposed) {
            return;
        }
        Promise.resolve(this.leave()).catch((error) => Log.debug(error));
        this.disposed = true;
        this.localtrack = null;
        this.localvideo = null;
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
        this.clear();
    }
}

/**
 * Create a mesh transport.
 *
 * @param {Object} liveconfig The launch config live block (§3.1).
 * @param {Object} [options] {signalling?: Signalling, RTCPeerConnection?: constructor} for tests.
 * @returns {MeshTransport}
 */
export const createMeshTransport = (liveconfig, options) => new MeshTransport(liveconfig, options || {});
