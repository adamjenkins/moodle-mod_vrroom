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
 * In-world panels for immersive XR sessions, where the page DOM cannot be seen: hotspot content,
 * true/false and multiple-choice questions, hints and short messages.
 *
 * A panel is a plane with a canvas texture (text drawn with fillText, so no markup is ever
 * interpreted); every button is a separate plane in front of it whose userData.vrroomPanelAction
 * names its action (close, yes, question, choice:<i>, submit, retry, hint). The XR input module
 * raycasts against getTargets() and passes a hit to select().
 *
 * Questions come from mod_vrroom_get_question_view (plain text, field names and values, never the
 * right answer) and are answered through session.submitResponses(), so the question engine grades
 * them exactly as in the HTML panel. Question types the view does not support show a card that
 * asks the student to leave VR to answer.
 *
 * A hotspot's media: its first video (else its first picture) is shown on a plane under the panel
 * (a video plays there, and selecting it pauses or resumes it); without a video its first audio
 * plays without a visible player. A
 * "Play / pause" button controls the video or audio, which stops when the panel closes.
 *
 * @module     vrroomruntime_builtin/xrpanel
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';
import {getStrings} from 'core/str';
import {plainText, startScene} from 'vrroomruntime_builtin/util';
import {mediaItems} from 'vrroomruntime_builtin/media';
import {XrCard} from 'vrroomruntime_builtin/xrcard';
import {roomFor} from 'vrroomruntime_builtin/xrtalk';
import {pointsOf} from 'vrroomruntime_builtin/inway';

/** Panel width in metres, at DISTANCE. */
const PANEL_WIDTH = 1.35;

/** Most choices one panel can show; a question with more is answered outside VR. */
const MAX_CHOICES = 8;

/** Distance of the panel in front of the camera when it opens (m). */
const DISTANCE = 2;

/** A panel further than this from the camera is placed again in front of it (m). */
const REPLACE_DISTANCE = 4;

/** Gap between the panel and its picture or video (m). */
const MEDIA_GAP = 0.03;

/** Strings the panels use, all from vrroomruntime_builtin. */
const STRINGKEYS = [
    'xropenquestion', 'xrsubmit', 'xrclose', 'xrexittoanswer', 'xrcorrect', 'xrpartiallycorrect',
    'xrincorrect', 'xrchooseone', 'xrchoosemany', 'xrloading', 'xranswered', 'gethint', 'tryagain',
    'nomorehints', 'retrynotice', 'questionlocked', 'questionpreview', 'xrplaypause',
];

/**
 * The button look of a question choice.
 *
 * @param {Object} context Question context {busy, selected}.
 * @param {number} index Choice index.
 * @returns {string} 'disabled', 'selected' or 'choice'
 */
const choiceLook = (context, index) => {
    if (context.busy) {
        return 'disabled';
    }
    return context.selected.has(index) ? 'selected' : 'choice';
};

/**
 * Plain text of server-formatted HTML with paragraph breaks kept.
 *
 * DOMParser documents are inert: no script runs and no resource loads. The result is only drawn
 * on a canvas.
 *
 * @param {string} html HTML.
 * @returns {string}
 */
const htmlToText = (html) => {
    if (!html) {
        return '';
    }
    const doc = new DOMParser().parseFromString(`<!DOCTYPE html><body>${html}`, 'text/html');
    doc.body.querySelectorAll('script, style, template').forEach((node) => node.remove());
    doc.body.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
    doc.body.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote, pre, dt, dd').forEach((node) => {
        node.append('\n');
    });
    return (doc.body.textContent || '')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line, index, lines) => line !== '' || (index > 0 && lines[index - 1] !== ''))
        .join('\n')
        .trim();
};

/**
 * Result style and string key of a graded question state.
 *
 * @param {string} state Question engine state (gradedright, gradedpartial, gradedwrong, ...).
 * @param {number|null} fraction Fraction awarded.
 * @returns {{key: string, style: string}}
 */
const resultOf = (state, fraction) => {
    if (state === 'gradedright') {
        return {key: 'xrcorrect', style: 'success'};
    }
    if (state === 'gradedpartial') {
        return {key: 'xrpartiallycorrect', style: 'warning'};
    }
    if (state === 'gradedwrong') {
        return {key: 'xrincorrect', style: 'danger'};
    }
    const f = Number(fraction);
    if (fraction === null || fraction === undefined || !Number.isFinite(f)) {
        return {key: 'xranswered', style: 'note'};
    }
    if (f >= 1 - 1e-7) {
        return {key: 'xrcorrect', style: 'success'};
    }
    if (f > 1e-7) {
        return {key: 'xrpartiallycorrect', style: 'warning'};
    }
    return {key: 'xrincorrect', style: 'danger'};
};

/**
 * The in-world panels of one XR session.
 */
class XrPanels extends XrCard {
    /**
     * Constructor.
     *
     * @param {Object} THREE The three.js module.
     * @param {Object} options {parent: Object3D the panel is added to, camera: the XR camera, session,
     *     clear(from, to, points) → whether nothing of the room is between two points (world; left out: nothing is)}.
     * @param {Object} strings Loaded strings by key.
     */
    constructor(THREE, options, strings) {
        super(THREE, {metres: PANEL_WIDTH});
        this.parent = options.parent;
        this.camera = options.camera;
        this.session = options.session;
        this.clear = options.clear || (() => true);
        // How large it is drawn: smaller the nearer it had to come (place()).
        this.near = 1;
        this.strings = strings;
        this.group.name = 'vrroom-xr-panel';
        this.group.visible = false;
        this.group.userData.vrroomPanel = true;
        this.parent.add(this.group);
        this.card = null;
        this.context = null;
        this.generation = 0;
        this.appear = 1;
        this.camerapos = new THREE.Vector3();
        this.panelpos = new THREE.Vector3();
        this.mediaelement = null;
        this.mediaplane = null;
        this.asked = null;
        this.later = null;
        this.unsubscribe = this.session.on((message) => this.onSessionChange(message));
    }

    /**
     * A loaded string.
     *
     * @param {string} key String key.
     * @returns {string}
     */
    str(key) {
        return this.strings[key] || key;
    }

    /**
     * Whether a panel is open.
     *
     * @returns {boolean}
     */
    isOpen() {
        return this.card !== null;
    }

    /**
     * The meshes the controller rays test: the panel and its buttons, while a panel is open.
     *
     * @returns {Object[]}
     */
    getTargets() {
        return this.card ? this.targets.slice() : [];
    }

    /**
     * Open the panel of a hotspot: its title, its text and, when it carries a question, a button
     * that opens it.
     *
     * @param {Object} hotspot A hotspot interactable of the scene document.
     */
    openInteractable(hotspot) {
        const content = (hotspot && hotspot.content) || {};
        const slot = content.question === null || content.question === undefined ? null : Number(content.question);
        const title = plainText(content.title || (hotspot && hotspot.name) || '');
        const media = mediaItems(content, title);
        // A video is shown (and played) first; otherwise the first picture is shown.
        const visual = media.find((m) => m.isvideo) || media.find((m) => m.isimage) || null;
        const playable = media.find((m) => m.isvideo) || media.find((m) => m.isaudio) || null;
        this.reply(null);
        this.releaseMedia();
        const buttons = [];
        if (slot !== null) {
            buttons.push({action: 'question', label: this.str('xropenquestion'), look: 'primary'});
        }
        if (playable) {
            buttons.push({action: 'media', label: this.str('xrplaypause'), look: 'secondary'});
        }
        buttons.push({action: 'close', label: this.str('xrclose'), look: 'secondary'});
        this.generation++;
        this.context = {kind: 'hotspot', slot: slot, title: title};
        this.show({
            title: title,
            paragraphs: [{text: htmlToText(content.html || ''), style: 'body'}],
            buttons: buttons,
        });
        this.showMedia(visual, playable);
    }

    /**
     * Show a hotspot's picture or video under the panel and start its video or audio.
     *
     * Opening the panel is the user's select, so the browser lets the media play.
     *
     * @param {Object|null} visual The picture or video to show ({url, isimage, isvideo}).
     * @param {Object|null} playable The video or audio to play ({url, isvideo, isaudio}).
     */
    showMedia(visual, playable) {
        const THREE = this.THREE;
        const generation = this.generation;
        let element = null;
        if (playable) {
            element = document.createElement(playable.isvideo ? 'video' : 'audio');
            element.preload = 'auto';
            if (playable.isvideo) {
                element.playsInline = true;
                element.setAttribute('playsinline', '');
            }
            element.src = playable.url;
            this.mediaelement = element;
            Promise.resolve(element.play()).catch((error) => Log.debug(error));
        }
        if (!visual) {
            return;
        }
        let material;
        let plane = null;
        if (visual.isvideo && element && playable === visual) {
            const texture = new THREE.VideoTexture(element);
            texture.colorSpace = THREE.SRGBColorSpace;
            material = new THREE.MeshBasicMaterial({map: texture, depthTest: false, depthWrite: false, toneMapped: false});
        } else if (visual.isimage) {
            material = new THREE.MeshBasicMaterial({color: 0x2b2f36, depthTest: false, depthWrite: false, toneMapped: false});
            new THREE.TextureLoader().loadAsync(visual.url).then((texture) => {
                if (generation !== this.generation || this.mediaplane !== plane) {
                    texture.dispose();
                    return undefined;
                }
                texture.colorSpace = THREE.SRGBColorSpace;
                material.map = texture;
                material.color.set(0xffffff);
                material.needsUpdate = true;
                const image = texture.image || {};
                if (image.width > 0 && image.height > 0) {
                    this.sizeMediaPlane(image.height / image.width);
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        } else {
            return;
        }
        plane = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_WIDTH, PANEL_WIDTH * 9 / 16), material);
        plane.renderOrder = 1000;
        plane.name = 'vrroom-xr-panel-media';
        plane.userData.vrroomPanelAction = visual.isvideo ? 'media' : 'panel';
        this.mediaplane = plane;
        this.group.add(plane);
        this.meshes.push(plane);
        this.targets.push(plane);
        this.sizeMediaPlane(9 / 16);
        if (visual.isvideo && element) {
            element.addEventListener('loadedmetadata', () => {
                if (this.mediaplane === plane && element.videoWidth > 0 && element.videoHeight > 0) {
                    this.sizeMediaPlane(element.videoHeight / element.videoWidth);
                }
            });
        }
    }

    /**
     * Give the media plane an aspect ratio and put it just under the panel.
     *
     * @param {number} aspect Height / width.
     */
    sizeMediaPlane(aspect) {
        const plane = this.mediaplane;
        if (!plane) {
            return;
        }
        const height = PANEL_WIDTH * Math.max(0.2, Math.min(2, aspect));
        plane.geometry.dispose();
        plane.geometry = new this.THREE.PlaneGeometry(PANEL_WIDTH, height);
        plane.position.set(0, -(this.panelheight * this.px) / 2 - MEDIA_GAP - height / 2, 0.002);
    }

    /**
     * Pause or resume the panel's video or audio.
     */
    toggleMedia() {
        const element = this.mediaelement;
        if (!element) {
            return;
        }
        if (element.paused || element.ended) {
            if (element.ended) {
                element.currentTime = 0;
            }
            Promise.resolve(element.play()).catch((error) => Log.debug(error));
        } else {
            element.pause();
        }
    }

    /**
     * Stop the panel's video or audio and let it go (its plane goes with the panel's meshes).
     */
    releaseMedia() {
        const element = this.mediaelement;
        this.mediaelement = null;
        this.mediaplane = null;
        if (!element) {
            return;
        }
        try {
            element.pause();
            element.removeAttribute('src');
            element.load();
        } catch (e) {
            // A media element that never loaded has nothing to release.
        }
    }

    /**
     * Open a question by slot.
     *
     * @param {number|string} slot Graph slot number.
     * @returns {Promise<void>}
     */
    openQuestion(slot) {
        const n = Number(slot);
        this.reply(null);
        this.releaseMedia();
        const generation = ++this.generation;
        const objective = this.session.getObjectiveForSlot(n);
        const title = this.questionTitle(n, objective);
        this.context = {kind: 'question', slot: n, title: title, view: null, selected: new Set(), result: null,
            message: null, busy: false};

        if (this.session.preview) {
            this.showNotice(title, this.str('questionpreview'));
            return Promise.resolve();
        }
        if (!this.session.isSlotAvailable(n)) {
            this.context.locked = true;
            this.showNotice(title, this.session.lockedText({slot: n}));
            return Promise.resolve();
        }
        this.showNotice(title, this.str('xrloading'), false);
        return this.loadView(n, generation);
    }

    /**
     * Show a short message with a close button.
     *
     * @param {string} text Plain text.
     */
    showMessage(text) {
        if (this.context && this.context.kind === 'ask') {
            // A question waits for its answer: what the room says meanwhile is shown after it.
            this.later = String(text || '');
            return;
        }
        this.releaseMedia();
        this.generation++;
        this.context = {kind: 'message'};
        this.showNotice('', String(text || ''));
    }

    /**
     * Ask a yes or no question.
     *
     * @param {Object} texts {title, lines, yes, no} plain texts.
     * @returns {Promise<boolean|null>} null when it went without an answer: closed, or another panel in its place.
     */
    ask(texts) {
        this.reply(null);
        this.releaseMedia();
        this.generation++;
        this.context = {kind: 'ask'};
        this.later = null;
        this.show({
            title: texts.title,
            paragraphs: texts.lines.map((line) => ({text: line, style: 'body'})),
            buttons: [{action: 'yes', label: texts.yes, look: 'primary'}, {action: 'close', label: texts.no, look: 'secondary'}],
        });
        return new Promise((resolve) => {
            this.asked = resolve;
        });
    }

    /**
     * Answer the question asked, if one is open.
     *
     * @param {boolean|null} yes The answer.
     */
    reply(yes) {
        const asked = this.asked;
        this.asked = null;
        if (asked) {
            asked(yes);
        }
    }

    /**
     * Whether what is open is only something the room said.
     *
     * @returns {boolean}
     */
    isMessage() {
        return !!this.context && this.context.kind === 'message';
    }

    /**
     * Where the panel stands, for a card beside it (xrbag.js placeBag()).
     *
     * @returns {Object} {at: [x, y, z] in the world, side, half (its half width in the view, radians)}
     */
    where() {
        const at = this.group.getWorldPosition(new this.THREE.Vector3()).toArray();
        return {at: at, side: 0, half: Math.atan2(this.metres / 2, DISTANCE)};
    }

    /**
     * Close the panel.
     */
    close() {
        this.reply(null);
        this.releaseMedia();
        this.generation++;
        this.card = null;
        this.context = null;
        this.clearMeshes();
        this.group.visible = false;
    }

    /**
     * Handle a controller hit.
     *
     * @param {Object} object3d The object the ray hit.
     * @returns {boolean} Whether the hit belonged to the panel (and was handled).
     */
    select(object3d) {
        if (!this.card) {
            return false;
        }
        const action = this.actionOf(object3d);
        if (action === null) {
            return false;
        }
        if (action !== 'panel') {
            this.act(action);
        }
        return true;
    }

    /**
     * Per-frame update: the opening animation and re-placing a panel the user walked away from.
     *
     * @param {number} dt Seconds since the last frame.
     */
    update(dt) {
        if (!this.card) {
            return;
        }
        if (this.appear < 1) {
            this.appear = Math.min(1, this.appear + (Number(dt) || 0) / 0.15);
            const scale = this.near * (0.9 + 0.1 * this.appear);
            this.group.scale.set(scale, scale, scale);
        }
        this.camera.getWorldPosition(this.camerapos);
        this.group.getWorldPosition(this.panelpos);
        if (this.camerapos.distanceTo(this.panelpos) > REPLACE_DISTANCE) {
            this.place();
            this.group.scale.setScalar(this.near);
        }
    }

    /**
     * Release everything.
     */
    dispose() {
        this.close();
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
        if (this.group.parent) {
            this.group.parent.remove(this.group);
        }
    }

    /**
     * Title of a question panel.
     *
     * @param {number} slot Slot.
     * @param {Object|null} objective The slot's objective.
     * @returns {string}
     */
    questionTitle(slot, objective) {
        if (this.context && this.context.kind === 'hotspot' && this.context.slot === slot && this.context.title) {
            return this.context.title;
        }
        if (objective && objective.title) {
            return objective.title;
        }
        const scene = this.session.getScene(this.session.sceneid) || startScene(this.session.getConfig());
        const items = scene && Array.isArray(scene.interactables) ? scene.interactables : [];
        const hotspot = items.find((i) => i.kind === 'hotspot' && i.content && Number(i.content.question) === slot);
        if (hotspot) {
            return plainText(hotspot.content.title || hotspot.name || '');
        }
        return this.str('xropenquestion');
    }

    /**
     * Show a card with a text and a close button.
     *
     * @param {string} title Title (may be empty).
     * @param {string} text Text.
     * @param {boolean} closable Whether a close button is shown.
     */
    showNotice(title, text, closable = true) {
        this.show({
            title: title,
            paragraphs: [{text: text, style: 'body'}],
            buttons: closable ? [{action: 'close', label: this.str('xrclose'), look: 'secondary'}] : [],
        });
    }

    /**
     * Fetch the question view (after the queued statements, so the server has seen the visit
     * that unlocks the question) and show it.
     *
     * @param {number} slot Slot.
     * @param {number} generation Panel generation the request belongs to.
     * @returns {Promise<void>}
     */
    loadView(slot, generation) {
        const config = this.session.getConfig();
        return Promise.resolve(this.session.flush())
            .then(() => Ajax.call([{
                methodname: 'mod_vrroom_get_question_view',
                args: {attemptid: Number(config.attemptid), slot: slot},
            }])[0])
            .then((view) => {
                if (generation !== this.generation || !this.context) {
                    return undefined;
                }
                this.context.view = view;
                this.context.selected = new Set();
                this.context.result = null;
                this.context.message = null;
                this.renderQuestion();
                return undefined;
            })
            .catch((error) => {
                if (generation !== this.generation) {
                    return;
                }
                this.showError(error);
            });
    }

    /**
     * Show a failed request.
     *
     * @param {Object} error The exception.
     */
    showError(error) {
        Log.debug(error);
        const title = this.context && this.context.title ? this.context.title : '';
        if (error && error.errorcode === 'errorquestionlocked') {
            if (this.context) {
                this.context.locked = true;
            }
            this.showNotice(title, this.session.lockedText({slot: this.context ? this.context.slot : 0}));
            return;
        }
        if (error && error.errorcode === 'errornomorehints') {
            if (this.context) {
                this.context.message = {text: this.str('nomorehints'), style: 'note'};
                this.context.busy = false;
                this.renderQuestion();
            }
            return;
        }
        const text = error && error.message ? plainText(error.message) : '';
        this.showNotice(title, text || this.str('questionlocked'));
    }

    /**
     * The hints of the open question's objective: {objective, used, left}.
     *
     * @returns {Object|null}
     */
    hintInfo() {
        const objective = this.session.getObjectiveForSlot(this.context.slot);
        if (!objective) {
            return null;
        }
        const hints = this.session.getHints(objective.id);
        if (!hints || !hints.total) {
            return null;
        }
        const used = Array.isArray(hints.used) ? hints.used : [];
        return {
            objective: objective,
            used: used,
            left: objective.status === 'available' && used.length < Number(hints.total),
        };
    }

    /**
     * Draw the open question from the context (view, selection, result, message).
     */
    renderQuestion() {
        const context = this.context;
        const view = context.view;
        if (!view) {
            return;
        }
        const close = {action: 'close', label: this.str('xrclose'), look: 'secondary'};
        if (!view.supported || !Array.isArray(view.choices) || view.choices.length > MAX_CHOICES) {
            this.showNotice(context.title, this.str('xrexittoanswer'));
            return;
        }

        const paragraphs = [{text: view.questiontext, style: 'body'}];
        const hints = this.hintInfo();
        if (hints) {
            hints.used.forEach((hint) => paragraphs.push({text: String(hint.text || ''), style: 'hint'}));
        }

        if (view.answered || context.result) {
            const graded = context.result || {state: view.state, fraction: view.fraction, retry: false};
            const outcome = resultOf(graded.state, graded.fraction);
            paragraphs.push({text: this.str(outcome.key), style: outcome.style});
            const buttons = [];
            if (graded.retry) {
                paragraphs.push({text: this.str('retrynotice'), style: 'note'});
                buttons.push({action: 'retry', label: this.str('tryagain'), look: 'primary'});
            }
            buttons.push(close);
            this.show({title: context.title, paragraphs: paragraphs, buttons: buttons});
            return;
        }

        paragraphs.push({text: this.str(view.multiple ? 'xrchoosemany' : 'xrchooseone'), style: 'note'});
        if (context.message) {
            paragraphs.push(context.message);
        }
        const choices = view.choices.map((choice, index) => ({
            action: `choice:${index}`,
            label: String(choice.label || ''),
            look: choiceLook(context, index),
            selected: context.selected.has(index),
        }));
        const buttons = [{
            action: 'submit',
            label: this.str('xrsubmit'),
            look: context.busy || context.selected.size === 0 ? 'disabled' : 'primary',
        }];
        if (hints && hints.left) {
            buttons.push({action: 'hint', label: this.str('gethint'), look: context.busy ? 'disabled' : 'secondary'});
        }
        buttons.push(close);
        this.show({title: context.title, paragraphs: paragraphs, choices: choices, buttons: buttons});
    }

    /**
     * Run a button action.
     *
     * @param {string} action The action.
     */
    // One branch per panel button.
    // eslint-disable-next-line complexity
    act(action) {
        const context = this.context;
        if (context && context.kind === 'ask' && (action === 'yes' || action === 'close')) {
            const later = this.later;
            this.reply(action === 'yes');
            this.close();
            if (later) {
                this.showMessage(later);
            }
            return;
        }
        if (action === 'close') {
            this.close();
            return;
        }
        if (action === 'media') {
            this.toggleMedia();
            return;
        }
        if (!context) {
            return;
        }
        if (action === 'question' && context.slot !== null && context.slot !== undefined) {
            this.openQuestion(context.slot);
            return;
        }
        if (context.kind !== 'question' || !context.view || context.busy) {
            return;
        }
        if (action.startsWith('choice:')) {
            if (context.view.answered || context.result) {
                return;
            }
            const index = Number(action.slice(7));
            if (!Number.isInteger(index) || index < 0 || index >= context.view.choices.length) {
                return;
            }
            if (context.view.multiple) {
                if (context.selected.has(index)) {
                    context.selected.delete(index);
                } else {
                    context.selected.add(index);
                }
            } else {
                context.selected = new Set([index]);
            }
            context.message = null;
            this.renderQuestion();
            return;
        }
        if (action === 'submit') {
            this.submit();
            return;
        }
        if (action === 'retry') {
            const generation = ++this.generation;
            context.busy = false;
            this.showNotice(context.title, this.str('xrloading'), false);
            this.loadView(context.slot, generation);
            return;
        }
        if (action === 'hint') {
            this.requestHint();
        }
    }

    /**
     * Submit the selected choices.
     */
    submit() {
        const context = this.context;
        if (context.view.answered || context.result) {
            return;
        }
        if (context.selected.size === 0) {
            context.message = {text: this.str(context.view.multiple ? 'xrchoosemany' : 'xrchooseone'), style: 'warning'};
            this.renderQuestion();
            return;
        }
        const responses = Array.from(context.selected).sort((a, b) => a - b).map((index) => {
            const choice = context.view.choices[index];
            return {name: String(choice.name), value: String(choice.value)};
        });
        const generation = this.generation;
        context.busy = true;
        this.renderQuestion();
        Promise.resolve(this.session.submitResponses(context.slot, responses))
            .then((result) => {
                if (generation !== this.generation || this.context !== context) {
                    return undefined;
                }
                context.busy = false;
                if (!result || !result.answered) {
                    context.message = {
                        text: this.str(context.view.multiple ? 'xrchoosemany' : 'xrchooseone'),
                        style: 'warning',
                    };
                    this.renderQuestion();
                    return undefined;
                }
                context.result = {state: result.status, fraction: result.fraction, retry: !!result.retry};
                this.renderQuestion();
                return undefined;
            })
            .catch((error) => {
                if (generation !== this.generation || this.context !== context) {
                    return;
                }
                context.busy = false;
                this.showError(error);
            });
    }

    /**
     * Ask for the next hint of the open question's objective and show it.
     */
    requestHint() {
        const context = this.context;
        const hints = this.hintInfo();
        if (!hints || !hints.left) {
            context.message = {text: this.str('nomorehints'), style: 'note'};
            this.renderQuestion();
            return;
        }
        const generation = this.generation;
        context.busy = true;
        this.renderQuestion();
        Promise.resolve(this.session.requestHint(hints.objective.id))
            .then(() => {
                if (generation !== this.generation || this.context !== context) {
                    return undefined;
                }
                context.busy = false;
                context.message = null;
                this.renderQuestion();
                return undefined;
            })
            .catch((error) => {
                if (generation !== this.generation || this.context !== context) {
                    return;
                }
                context.busy = false;
                this.showError(error);
            });
    }

    /**
     * Re-open a locked question once its objective becomes available.
     *
     * @param {Object} message A session message.
     */
    onSessionChange(message) {
        if (!message || message.type !== 'change' || !this.card || !this.context) {
            return;
        }
        const context = this.context;
        if (context.kind === 'question' && context.locked && this.session.isSlotAvailable(context.slot)) {
            this.openQuestion(context.slot);
        }
    }

    /**
     * Put the panel 2 m in front of the camera at eye height, facing it; nearer and smaller before a wall.
     */
    place() {
        const THREE = this.THREE;
        const camerapos = new THREE.Vector3();
        const direction = new THREE.Vector3();
        this.camera.getWorldPosition(camerapos);
        this.camera.getWorldDirection(direction);
        direction.y = 0;
        if (direction.lengthSq() < 1e-6) {
            direction.set(0, 0, -1);
        }
        direction.normalize();
        const spot = (away) => camerapos.clone().addScaledVector(direction, away);
        const height = this.panelheight * this.px;
        const away = roomFor(DISTANCE, (distance) => {
            const at = spot(distance).toArray();
            return this.clear(camerapos.toArray(), at, pointsOf(at, camerapos.toArray(),
                {width: PANEL_WIDTH * distance / DISTANCE, height: height * distance / DISTANCE}));
        });
        const target = spot(away);
        this.near = away / DISTANCE;
        this.parent.updateWorldMatrix(true, false);
        this.group.position.copy(this.parent.worldToLocal(target.clone()));
        this.group.updateWorldMatrix(true, false);
        this.group.lookAt(camerapos.x, camerapos.y, camerapos.z);
    }

    /**
     * Show a card: lay it out, draw the panel and build the buttons.
     *
     * @param {Object} card {title, paragraphs: [{text, style}], choices?: [], buttons: []}
     */
    show(card) {
        const wasopen = this.card !== null;
        this.card = card;
        this.clearMeshes();
        this.build(card);
        this.group.visible = true;
        if (!wasopen) {
            this.place();
            this.appear = 0;
            this.group.scale.setScalar(0.9 * this.near);
        }
    }

}

/**
 * Open things on a headset's panels, which take a moment to make: at once when they are there, else as soon as they are (the last
 * thing chosen in the meantime), and a word when they cannot be made. A click there must never do nothing.
 *
 * @param {Object} env {panels() → the panels or null, make() → a promise of them (null: it failed), wanted() → whether the headset
 *     is still on, failed()}
 * @returns {Function} (open: Function given the panels)
 */
export const openWhenReady = (env) => {
    let latest = 0;
    return (open) => {
        const mine = ++latest;
        const made = env.panels();
        if (made) {
            open(made);
            return;
        }
        env.make().then((panels) => {
            if (mine !== latest || !env.wanted()) {
                return undefined;
            }
            return panels ? open(panels) : env.failed();
        }).catch((error) => Log.debug(error));
    };
};

/**
 * Create the in-world panels of an XR session.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} options {parent: Object3D to add the panel to, camera: the XR camera, session}.
 * @returns {Promise<XrPanels>}
 */
export const createXrPanels = (THREE, options) => Promise.resolve(
    getStrings(STRINGKEYS.map((key) => ({key: key, component: 'vrroomruntime_builtin'})))
).then((values) => {
    const strings = {};
    STRINGKEYS.forEach((key, index) => {
        strings[key] = values[index];
    });
    return new XrPanels(THREE, options, strings);
});
