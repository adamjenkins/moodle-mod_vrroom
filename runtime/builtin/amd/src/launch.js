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
 * Entry point of the built-in viewer (booted by mod/vrroom/view.php): renders the shell, starts
 * an attempt or a preview, and switches between the 3D room and the list view.
 *
 * "Enter in a VR headset" is offered when the browser reports immersive VR (on a secure page). It
 * opens the 3D room and then enters VR: straight away when the browser still counts the click as a
 * user gesture (navigator.userActivation.isActive) once the room has loaded, else by pointing at the
 * room's own "Enter VR" button (browsers start VR only from a click). On a phone (a finger as the
 * pointer and a narrow screen) "Enter the 3D room" also makes the room fullscreen from that click.
 * In the room a one-line task pill over its top left corner ("Next: … · 0 of 7") opens the progress
 * panel (closed at first; it opens by itself once everything required is done, so Finish is in
 * reach), and "Exit" opens a small dialog in the middle of the room that offers to finish the
 * attempt or to leave it open and go back to the activity page.
 *
 * Finishing in the 3D room (the progress panel's Finish, or the Exit dialog's) keeps the room on
 * screen and shows a finish card over it: "You escaped in 9:42" through an escape room's exit, "Time's
 * up" when the time ran out, "Walk complete: all 7 tasks done" or "You finished the walk: 6 of 7 tasks
 * done", the grade when there is one with which attempt counts, "Back to the course page" and "Look around"
 * (closes the card; the room stays, the attempt is finished). In an escape room, using the exit door
 * (the graph's finish rule) opens the door and brings the light up, then finishes by itself.
 *
 * @module     vrroomruntime_builtin/launch
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import MoodleConfig from 'core/config';
import Log from 'core/log';
import Notification from 'core/notification';
import Pending from 'core/pending';
import Templates from 'core/templates';
import {getString, getStrings} from 'core/str';
import {createSession} from 'vrroomruntime_builtin/session';
import {sendKept} from 'vrroomruntime_builtin/statements';
import * as Viewer from 'vrroomruntime_builtin/viewer';
import * as ListView from 'vrroomruntime_builtin/listview';
import {createProgress} from 'vrroomruntime_builtin/panels';
import {createLiveController} from 'vrroomruntime_builtin/live/controller';
import {enterStageFullscreen, isStageFullscreen, leaveStageFullscreen} from 'vrroomruntime_builtin/stagebar';
import {region, announce, showMessage, showMessageWithLink, clearMessage, formatPoints, NOT_SENT}
    from 'vrroomruntime_builtin/util';

/**
 * Call one web service and return a native promise.
 *
 * @param {string} methodname Function name.
 * @param {Object} args Arguments.
 * @returns {Promise}
 */
const call = (methodname, args) => Promise.resolve(Ajax.call([{methodname: methodname, args: args}])[0]);

/** @var {number} How long to wait for the room's "Enter VR" button to appear (ms). */
const VR_BUTTON_WAIT = 10000;
/** @var {number} The longest the list view stays for the last words of the rule that ends the attempt (ms). */
const LAST_WORDS_MS = 90000;

/**
 * Whether this tab was opened by the cut-scene editor's Preview (?cutscenepreview=1) for a user who may preview, with
 * the draft waiting in its sessionStorage (editor_cutscenes PREVIEW_KEY; the viewer plays it and removes it).
 *
 * @param {Object} boot Boot data from view.php.
 * @returns {boolean}
 */
const cutScenePreviewWaiting = (boot) => {
    try {
        return !!boot.canpreview && new URLSearchParams(window.location.search).get('cutscenepreview') === '1'
            && window.sessionStorage.getItem('mod_vrroom_cutscene_preview_' + boot.cmid) !== null;
    } catch (e) {
        return false;
    }
};

/** @var {string} sessionStorage key (+ cmid) of the Story tab's "Preview from here" (mod_vrroom editor_storypreview). */
const STORY_PREVIEW_KEY = 'mod_vrroom_story_preview_';

/**
 * The Story tab's "Preview from here", when this tab was opened by it (?storypreview=1) for a user who may preview:
 * the draft document and where to start, taken from this tab's sessionStorage (and removed, so a reload is a plain
 * preview of what is saved).
 *
 * @param {Object} boot Boot data from view.php.
 * @returns {Object|null} {document, plan}
 */
const takeStoryPreview = (boot) => {
    try {
        if (!boot.canpreview || new URLSearchParams(window.location.search).get('storypreview') !== '1') {
            return null;
        }
        const raw = window.sessionStorage.getItem(STORY_PREVIEW_KEY + boot.cmid);
        window.sessionStorage.removeItem(STORY_PREVIEW_KEY + boot.cmid);
        const data = raw ? JSON.parse(raw) : null;
        return data && typeof data === 'object' ? data : null;
    } catch (e) {
        return null;
    }
};

/**
 * Whether this page can open an immersive VR session (a headset is there): a secure page and
 * WebXR reporting immersive-vr.
 *
 * @returns {Promise<boolean>}
 */
const headsetAvailable = () => {
    if (!window.isSecureContext || !navigator.xr || typeof navigator.xr.isSessionSupported !== 'function') {
        return Promise.resolve(false);
    }
    return Promise.resolve(navigator.xr.isSessionSupported('immersive-vr')).then((yes) => !!yes).catch(() => false);
};

/**
 * Whether this is a phone: a finger as the main pointer and a narrow screen.
 *
 * @returns {boolean}
 */
const isPhone = () => {
    try {
        const narrow = Math.min(window.innerWidth || 0, window.innerHeight || 0) < 576;
        return narrow && !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {
        return false;
    }
};

/**
 * Seconds as m:ss, or h:mm:ss from an hour.
 *
 * @param {number} seconds Whole seconds.
 * @returns {string}
 */
const clockText = (seconds) => {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/**
 * Drives one VR room root element.
 */
/**
 * Whether a session change ends the attempt by itself: an end_attempt rule ran (any template, either view), or the
 * escape room's finish rule fired in the 3D room. A finish rule elsewhere (a gallery's "all required done") only
 * opens Finish.
 *
 * @param {string} template The activity's template.
 * @param {string} mode The view shown: 3d or list.
 * @param {Object} message A change message: {state, previous}.
 * @returns {boolean}
 */
export const attemptEndsNow = (template, mode, message) => (!!message.state.ended && !message.previous.ended) ||
    (template === 'escape' && mode === '3d' && !!message.state.finished && !message.previous.finished);

/**
 * Draw the attempts table and the final grade above the room again (the activity page's region, from
 * mod_vrroom_get_attempts_summary): an attempt that ended in place is listed without reloading the page.
 *
 * @param {Document} doc The page.
 * @param {number} cmid The activity.
 * @param {Function} callws (methodname, args) → Promise of the summary
 * @param {Function} draw (region, summary) → Promise: renders mod_vrroom/attempts_summary into the region
 * @returns {Promise<boolean>} whether it was drawn (false: no region on the page, or the call failed)
 */
export const refreshAttemptsSummary = (doc, cmid, callws, draw) => {
    const target = doc.querySelector('[data-region="vrroom-attempts-summary"]');
    if (!target || !cmid) {
        return Promise.resolve(false);
    }
    return callws('mod_vrroom_get_attempts_summary', {cmid: cmid})
        .then((summary) => draw(target, summary))
        .then(() => true)
        .catch((error) => {
            Log.debug(error);
            return false;
        });
};

export class Controller {
    /**
     * Constructor.
     *
     * @param {HTMLElement} root The VR room root.
     * @param {Object} boot Boot data from view.php.
     * @param {Object} strings Strings used here.
     */
    constructor(root, boot, strings) {
        this.root = root;
        this.boot = boot;
        this.strings = strings;
        this.session = null;
        this.live = null;
        this.config = null;
        this.view = null;
        this.mode = null;
        this.progress = null;
        this.busy = false;
        this.announcedrequired = false;
        this.webgl = Viewer.isWebGLAvailable();
        // Entered with "Enter in a VR headset": go on into VR once the room is shown.
        this.wantheadset = false;
        // The progress panel over the room: closed (the task pill shows the next task), then as the
        // student left it.
        this.progressopen = false;
        // The previously focused element while the Exit dialog is open.
        this.exitreturn = null;
        // The attempt was finished in the room (the finish card shows, the room stays), and the
        // escape room's own finish is running.
        this.finished = false;
        this.finishing = false;
        this.finishresult = null;
        // The escape room was left through its exit (not finished by hand or by the time running out).
        this.escaped = false;
        root.addEventListener('click', (e) => this.onClick(e));
        root.addEventListener('keydown', (e) => this.onKeydown(e));
        this.offerHeadset();
        // Opened by the cut-scene editor's Preview: straight into the room, where the draft plays.
        if (cutScenePreviewWaiting(boot)) {
            this.launch('3d', true);
        } else {
            // Opened by the Story tab's "Preview from here": straight into a preview of the draft, from that item.
            this.storystart = takeStoryPreview(boot);
            if (this.storystart) {
                this.launch('3d', true);
            }
        }
    }

    /**
     * Show "Enter in a VR headset" when the device has one.
     */
    offerHeadset() {
        const button = this.root.querySelector('[data-action="vrroom-enter-headset"]');
        if (!button || !this.webgl) {
            return;
        }
        headsetAvailable().then((yes) => {
            button.classList.toggle('d-none', !yes);
            const page = this.root.closest('.mod-vrroom-view');
            const howto = page ? page.querySelector('[data-region="vrroom-howto-headset"]') : null;
            if (howto) {
                howto.classList.toggle('d-none', !yes);
            }
            return undefined;
        }).catch(() => null);
    }

    /**
     * In the Exit dialog: Escape closes it, Tab stays inside it.
     *
     * @param {KeyboardEvent} e Key event.
     */
    onKeydown(e) {
        const card = region(this.root, 'vrroom-finishcard');
        if (e.key === 'Escape' && card && !card.classList.contains('d-none')) {
            e.preventDefault();
            this.lookAround();
            return;
        }
        const menu = region(this.root, 'vrroom-exitmenu');
        if (!menu || menu.classList.contains('d-none') || (e.key !== 'Escape' && e.key !== 'Tab')) {
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            this.showExitMenu(false, true);
            return;
        }
        const buttons = Array.from(menu.querySelectorAll('button')).filter((b) => !b.classList.contains('d-none') && !b.disabled);
        if (!buttons.length) {
            return;
        }
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (!menu.contains(document.activeElement)) {
            e.preventDefault();
            first.focus({preventScroll: true});
        } else if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus({preventScroll: true});
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus({preventScroll: true});
        }
    }

    /**
     * Handle clicks on the shell's buttons.
     *
     * @param {Event} e Click event.
     */
    onClick(e) {
        if (e.target.closest('[data-region="vrroom-exitshade"]')) {
            // A click on the shade around the Exit dialog cancels it.
            e.preventDefault();
            this.showExitMenu(false, true);
            return;
        }
        const button = e.target.closest('[data-action]');
        if (!button || !this.root.contains(button)) {
            return;
        }
        switch (button.dataset.action) {
            case 'vrroom-enter-3d':
                e.preventDefault();
                if (isPhone() && this.webgl) {
                    // Straight from the click: browsers allow fullscreen only during a user gesture.
                    enterStageFullscreen(this.root);
                }
                this.launch('3d', false);
                break;
            case 'vrroom-enter-headset':
                e.preventDefault();
                this.wantheadset = true;
                this.launch('3d', false);
                break;
            case 'vrroom-exit':
                e.preventDefault();
                if (this.finished) {
                    // Finished: the finish card is the way out.
                    this.showFinishCard(this.finishresult || {});
                    break;
                }
                this.showExitMenu(region(this.root, 'vrroom-exitmenu').classList.contains('d-none'), true);
                break;
            case 'vrroom-finish-look':
                e.preventDefault();
                this.lookAround();
                break;
            case 'vrroom-exit-cancel':
                e.preventDefault();
                this.showExitMenu(false, true);
                break;
            case 'vrroom-exit-leave':
                e.preventDefault();
                this.leave();
                break;
            case 'vrroom-exit-finish':
                e.preventDefault();
                this.confirmFinish(button);
                break;
            case 'vrroom-enter-list':
                e.preventDefault();
                this.launch('list', false);
                break;
            case 'vrroom-preview-3d':
                e.preventDefault();
                this.launch('3d', true);
                break;
            case 'vrroom-preview-list':
                e.preventDefault();
                this.launch('list', true);
                break;
            case 'vrroom-switch-list':
                e.preventDefault();
                this.switchTo('list');
                break;
            case 'vrroom-toggle-progress':
                e.preventDefault();
                this.toggleProgress(button);
                break;
            default:
                break;
        }
    }

    /**
     * Enable or disable the launch buttons.
     *
     * @param {boolean} disabled Disabled.
     */
    setLaunchDisabled(disabled) {
        region(this.root, 'vrroom-launchbar').querySelectorAll('button').forEach((b) => {
            b.disabled = disabled;
        });
    }

    /**
     * Start (or resume) an attempt, or a preview, then open a view.
     *
     * @param {string} mode '3d' or 'list'.
     * @param {boolean} preview Preview instead of an attempt.
     * @returns {Promise}
     */
    launch(mode, preview) {
        if (this.busy || this.session) {
            return Promise.resolve();
        }
        this.busy = true;
        this.setLaunchDisabled(true);
        const pending = new Pending('vrroomruntime_builtin/launch:launch');
        const draft = preview && this.storystart && this.storystart.document ? JSON.stringify(this.storystart.document) : '';
        // What a reload during an upgrade left unsent goes first, so that the attempt opens with it.
        const request = preview
            ? call('mod_vrroom_get_preview', draft ? {cmid: this.boot.cmid, documentjson: draft} : {cmid: this.boot.cmid})
            : sendKept(MoodleConfig.userId).then(() => call('mod_vrroom_start_attempt', {cmid: this.boot.cmid}));
        return request.then((result) => {
            const descriptor = JSON.parse(result.launchjson);
            if (descriptor.type === 'external' && descriptor.url) {
                window.location.href = descriptor.url;
                return undefined;
            }
            this.config = descriptor.config || descriptor;
            this.session = createSession(this.config);
            this.session.on((message) => this.onSessionMessage(message));
            this.live = createLiveController(this.root, this.config, this.session);
            region(this.root, 'vrroom-launchbar').classList.add('d-none');
            this.hideExpectCard();
            this.prepareExitMenu();
            if (this.config.preview) {
                showMessage(this.root, this.strings.previewnotice, 'info');
                this.startPreviewPanel();
            } else {
                clearMessage(this.root);
            }
            return this.showLiveAndView(mode);
        }).then(() => this.startStoryPreview()).catch((error) => {
            this.setLaunchDisabled(false);
            this.wantheadset = false;
            leaveStageFullscreen(this.root);
            Notification.exception(error);
        }).then(() => {
            this.busy = false;
            pending.resolve();
            return undefined;
        });
    }

    /**
     * Teacher preview controls (previewpanel.js): the side panel of a preview, loaded only for one (a student's page
     * never loads it). It changes only this page's preview session and sends nothing.
     */
    startPreviewPanel() {
        if (!this.config.preview || this.previewpanel || typeof window.require !== 'function') {
            return;
        }
        this.previewpanel = true;
        window.require(['vrroomruntime_builtin/previewpanel'], (module) => {
            module.createPreviewPanel(this.root, this.session, {
                // Back to the room's start (3D); the list view has no place to go back to.
                home: () => (this.view && typeof this.view.previewHome === 'function' ? this.view.previewHome() : null),
                reload: () => window.location.reload(),
                // The room's role-play places by name, for house rules that clear at one (3D only).
                places: () => (this.view && typeof this.view.previewPlaces === 'function' ? this.view.previewPlaces() : null),
            }).then((panel) => {
                this.previewpanel = panel;
                return panel;
            }).catch((error) => Log.debug(error));
        }, (error) => Log.debug(error));
    }

    /**
     * Put the visitor where a preview starts, and begin the tour it is of ("Try the tour"), once they stand there.
     *
     * @param {Object} plan The start the Story tab or a person's Tour left: {place, tour ([guide, line])}.
     * @returns {Promise}
     */
    placeStart(plan) {
        if (!this.view || typeof this.view.previewStartAt !== 'function') {
            return Promise.resolve(false);
        }
        const [guide, line] = Array.isArray(plan.tour) ? plan.tour.map(String) : [];
        return this.view.previewStartAt(plan.place).then((placed) => {
            if (guide && typeof this.view.previewTour === 'function') {
                this.view.previewTour(guide, line);
            }
            return placed;
        });
    }

    /**
     * The Story tab's "Preview from here": once the preview runs, the steps before the item done and the clock at its
     * time (previewstate applyStart(), in this page's preview session only), the visitor at its place, and a note of it.
     *
     * @returns {Promise}
     */
    startStoryPreview() {
        const start = this.storystart;
        this.storystart = null;
        const ready = !!this.config && this.config.preview && !!this.session && typeof window.require === 'function';
        if (!start || !start.plan || !ready) {
            return Promise.resolve();
        }
        const loading = new Promise((resolve, reject) => window.require(['vrroomruntime_builtin/previewstate'], resolve, reject));
        return loading.then((module) => {
            const result = module.applyStart(this.session, start.plan);
            const unmet = Array.isArray(start.plan.unmet) ? start.plan.unmet.length : 0;
            const left = result.refused.length + unmet;
            const placing = this.placeStart(start.plan);
            // Whether the draft is what is shown (a run mode that cannot preview one shows what is saved).
            const drafted = this.config.previewdraft === true;
            // A string each for none, one and any other number (previewstate countKey(); no English plural made here).
            const words = getStrings([
                {key: module.countKey(drafted ? 'previewfromhere' : 'previewfromheresaved', result.done.length),
                    component: 'vrroomruntime_builtin', param: result.done.length},
                {key: left ? module.countKey('previewfromhereleft', left) : 'previewfromhereleft',
                    component: 'vrroomruntime_builtin', param: left}]);
            return Promise.all([placing, words, left]);
        }).then(([, texts, left]) => {
            showMessage(this.root, left ? texts[0] + ' ' + texts[1] : texts[0], 'info');
            return undefined;
        }).catch((error) => Log.debug(error));
    }

    /**
     * Hide the view page's "What to expect" card once the room is open, so the room moves up.
     */
    hideExpectCard() {
        const page = this.root.closest('.mod-vrroom-view');
        const card = page ? page.querySelector('[data-region="vrroom-expect"]') : null;
        if (card) {
            card.classList.add('d-none');
        }
    }

    /**
     * Set up the Exit choice for this launch: a preview has no attempt to finish or keep open.
     */
    prepareExitMenu() {
        const menu = region(this.root, 'vrroom-exitmenu');
        if (!menu || !this.config.preview) {
            return;
        }
        const finish = menu.querySelector('[data-action="vrroom-exit-finish"]');
        const note = region(this.root, 'vrroom-exit-note');
        const leave = menu.querySelector('[data-action="vrroom-exit-leave"]');
        [finish, note].forEach((element) => {
            if (element) {
                element.classList.add('d-none');
            }
        });
        if (leave) {
            leave.textContent = this.strings.exitpreview;
        }
    }

    /**
     * Open or close the Exit dialog in the middle of the room (over a shade; the room does not move).
     *
     * @param {boolean} show Open it.
     * @param {boolean} focus Move the focus into it (open) or back to where it was (closed).
     */
    showExitMenu(show, focus) {
        const menu = region(this.root, 'vrroom-exitmenu');
        const shade = region(this.root, 'vrroom-exitshade');
        const toggle = this.root.querySelector('[data-action="vrroom-exit"]');
        if (!menu) {
            return;
        }
        const wasopen = !menu.classList.contains('d-none');
        if (show && !wasopen) {
            this.exitreturn = document.activeElement;
        }
        menu.classList.toggle('d-none', !show);
        if (shade) {
            shade.classList.toggle('d-none', !show);
        }
        if (toggle) {
            toggle.setAttribute('aria-expanded', show ? 'true' : 'false');
        }
        if (!focus) {
            return;
        }
        let target = toggle;
        if (show) {
            target = menu.querySelector('button:not(.d-none)');
        } else if (this.exitreturn && this.root.contains(this.exitreturn) && this.exitreturn.offsetParent !== null) {
            target = this.exitreturn;
        }
        this.exitreturn = show ? this.exitreturn : null;
        if (target) {
            // No scrolling: the stage must never move under the room.
            target.focus({preventScroll: true});
        }
    }

    /**
     * "Finish my attempt": the same confirmation as the progress panel's Finish button, then finish.
     *
     * @param {HTMLElement} button The button that asked.
     * @returns {Promise}
     */
    confirmFinish(button) {
        if (!this.session || this.config.preview) {
            return Promise.resolve();
        }
        return Notification.saveCancelPromise(this.strings.finishconfirmtitle, this.strings.finishconfirm,
            this.strings.finishattempt, {triggerElement: button})
            .then(() => this.finishFromExit(), () => {
                // Cancelled.
                return undefined;
            });
    }

    /**
     * Finish confirmed from the Exit dialog: close it and finish, reporting a failure.
     *
     * @returns {Promise}
     */
    finishFromExit() {
        this.showExitMenu(false, false);
        const pending = new Pending('vrroomruntime_builtin/launch:exitfinish');
        return this.finish()
            .catch((error) => (this.session ? this.session.reportError(error) : Notification.exception(error)))
            .then(() => pending.resolve());
    }

    /**
     * "Leave for now": close the room and the live room and go back to the activity page; the
     * attempt stays open (and its timer, if any, keeps running).
     *
     * @returns {Promise}
     */
    leave() {
        const pending = new Pending('vrroomruntime_builtin/launch:leave');
        this.showExitMenu(false, false);
        this.stopView();
        const leaving = this.live ? this.live.destroy() : Promise.resolve();
        this.live = null;
        return leaving.catch(() => undefined).then(() => {
            pending.resolve();
            window.location.href = this.config.finishurl;
            return undefined;
        });
    }

    /**
     * Entered with "Enter in a VR headset": enter VR from the room's "Enter VR" button once it shows.
     *
     * Browsers start VR only during a user gesture. When the click on "Enter in a VR headset" still
     * counts (navigator.userActivation.isActive) the button is pressed for the student; otherwise it
     * is highlighted and focused with a message, and one more press enters VR.
     */
    continueToHeadset() {
        this.wantheadset = false;
        const button = this.root.querySelector('[data-action="vrroom-enter-vr"]');
        if (!button) {
            return;
        }
        const go = () => {
            if (this.mode !== '3d') {
                return;
            }
            const active = !!(navigator.userActivation && navigator.userActivation.isActive);
            if (active) {
                button.click();
                return;
            }
            button.classList.add('vrroom-attention');
            button.addEventListener('click', () => button.classList.remove('vrroom-attention'), {once: true});
            button.focus({preventScroll: true});
            showMessage(this.root, this.strings.headsetready, 'info');
            announce(this.root, this.strings.headsetready);
        };
        if (!button.classList.contains('d-none')) {
            go();
            return;
        }
        // The viewer shows the button once it knows the device can enter VR.
        const observer = new MutationObserver(() => {
            if (!button.classList.contains('d-none')) {
                observer.disconnect();
                window.clearTimeout(timeout);
                go();
            }
        });
        const timeout = window.setTimeout(() => observer.disconnect(), VR_BUTTON_WAIT);
        observer.observe(button, {attributes: true, attributeFilter: ['class']});
    }

    /**
     * The server did not count the ending of a talk: say whom to talk to again; '' once the student does. The 3D room says it
     * itself, inside the room (viewer.js).
     *
     * @param {string} name The character's name, or ''.
     */
    onRefused(name) {
        if (this.mode === '3d') {
            return;
        }
        if (!name) {
            clearMessage(this.root, this.refusedmessage);
            return;
        }
        getString('characternotcounted', 'vrroomruntime_builtin', name).then((text) => {
            this.refusedmessage = text;
            showMessage(this.root, text, 'warning');
            announce(this.root, text);
            return undefined;
        }).catch((error) => Log.debug(error));
    }

    /**
     * Messages from the session: completion announcements, statement failures and a closed attempt.
     *
     * @param {Object} message Session message.
     */
    onSessionMessage(message) {
        if (message.type === 'closed') {
            this.onClosed(message.failed ?? null);
            return;
        }
        if (message.type === 'failure') {
            if (message.failing) {
                showMessage(this.root, this.strings.statementsfailed, 'warning');
            } else {
                clearMessage(this.root, this.strings.statementsfailed);
            }
            return;
        }
        if (message.type === 'refused') {
            this.onRefused(message.name);
            return;
        }
        if (message.type !== 'change') {
            return;
        }
        if (this.isEscapeOut(message)) {
            this.escapeOut(message.completed);
            return;
        }
        if (this.announcedrequired) {
            return;
        }
        const state = message.state;
        const previous = message.previous;
        if ((state.allrequiredcompleted && !previous.allrequiredcompleted) || (state.finished && !previous.finished)) {
            this.announcedrequired = true;
            announce(this.root, this.strings.allrequireddone);
            showMessage(this.root, this.strings.allrequireddone, 'success');
            // Everything required is done: open the progress panel, so Finish is in reach. Not beside an open exhibit, whose
            // panel would lie over it: the exhibit tells of itself first and opens its panel after (exhibit.js), so look then.
            Promise.resolve().then(() => {
                const exhibit = region(this.root, 'vrroom-exhibit');
                if (this.mode === '3d' && this.progress && (!exhibit || exhibit.classList.contains('d-none'))) {
                    this.progressopen = true;
                    this.setProgressOpen(true);
                }
                return undefined;
            }).catch((error) => Log.debug(error));
        }
    }

    /**
     * The attempt can no longer be worked on in this page (finished in another tab, deleted by a
     * teacher, the activity hidden or restricted, the session expired): close the room and the live
     * room, and say so with a link to the activity page instead of an error dialog. When the room failed the attempt
     * (a meter ran out), its reason is said instead.
     *
     * @param {string|null} failed The room's reason, when it failed the attempt.
     */
    onClosed(failed = null) {
        this.stopView();
        if (this.live) {
            const live = this.live;
            this.live = null;
            live.destroy().catch(() => undefined);
        }
        if (failed === null) {
            showMessageWithLink(this.root, this.strings.attemptnotopen, this.strings.backtoactivity, this.config.finishurl,
                'warning');
            announce(this.root, this.strings.attemptnotopen);
            return;
        }
        // The room ended the attempt (a meter ran out): its reason, not "finished or deleted", in the room's place, in
        // the same moment the room stops (no blank page meanwhile). The attempts table above lists it now.
        this.showEnded(this.strings.attemptfailedroom.replace('{reason}', failed));
        this.refreshSummary();
    }

    /**
     * Draw the attempts table and final grade above the room again (refreshAttemptsSummary).
     *
     * @returns {Promise<boolean>}
     */
    refreshSummary() {
        return refreshAttemptsSummary(document, this.boot.cmid, call, (target, summary) =>
            Templates.renderForPromise('mod_vrroom/attempts_summary', summary)
                .then(({html, js}) => Templates.replaceNodeContents(target, html, js)));
    }

    /**
     * In the room's place: why the attempt ended and the way back to the activity, out of fullscreen, the link focused.
     *
     * @param {string} text
     */
    showEnded(text) {
        const shell = this.root.querySelector('[data-region="vrroom-shell"]');
        if (shell) {
            shell.classList.remove('vrroom-mode-3d');
        }
        const viewport = region(this.root, 'vrroom-viewport');
        if (document.fullscreenElement && viewport && viewport.contains(document.fullscreenElement)) {
            document.exitFullscreen().catch(() => undefined);
        }
        if (viewport) {
            viewport.classList.remove('vrroom-pseudo-fullscreen');
        }
        // The room's notices (a house rule's warning, a meter's) end with it: only why the attempt ended stays.
        clearMessage(this.root);
        let card = region(this.root, 'vrroom-ended');
        if (!card) {
            card = document.createElement('section');
            card.className = 'vrroom-ended card mb-3';
            card.dataset.region = 'vrroom-ended';
            if (viewport) {
                viewport.before(card);
            } else {
                this.root.append(card);
            }
        }
        const body = document.createElement('div');
        body.className = 'card-body';
        const heading = document.createElement('h2');
        heading.className = 'h4';
        heading.textContent = text;
        body.append(heading);
        let link = null;
        if (this.config.finishurl) {
            link = document.createElement('a');
            link.className = 'btn btn-primary';
            link.href = this.config.finishurl;
            link.textContent = this.strings.backtoactivity;
            body.append(link);
        }
        card.replaceChildren(body);
        announce(this.root, text);
        if (link) {
            link.focus();
        }
    }

    /**
     * Open the 3D room, or the list view when WebGL is missing or the room fails to load.
     *
     * @returns {Promise}
     */
    start3d() {
        if (!this.webgl) {
            showMessage(this.root, this.strings.webglunavailable, 'warning');
            return this.startList();
        }
        this.mode = '3d';
        this.root.querySelector('[data-region="vrroom-shell"]').classList.add('vrroom-mode-3d');
        return Viewer.start(this.root, this.session, this.config, {live: this.live,
            // At once, not only when the room is there: its first words are for somebody who sees it.
            onShown: () => this.bringIntoView(),
            toHeadset: () => this.wantheadset === true}).then((handle) => {
            this.view = handle;
            const aside = region(this.root, 'vrroom-progress');
            return createProgress(aside, this.session, {
                onFinish: () => this.finish(),
                hudtimer: region(this.root, 'vrroom-hud-timer'),
                pill: region(this.root, 'vrroom-pill-text'),
                // "Take me there" on a task line: walk to the task's place in the room (viewer.js takeMeThere).
                onTakeMeThere: (objectiveid) => (this.view && typeof this.view.takeMeThere === 'function'
                    ? this.view.takeMeThere(objectiveid) : false),
                // Where a task can be walked to now, or null: no "Take me there" button for it.
                placeOf: (objective) => (this.view && typeof this.view.placeOf === 'function'
                    ? this.view.placeOf(objective) : null),
            });
        }).then((progress) => {
            this.progress = progress;
            this.setProgressOpen(this.progressopen);
            this.bringIntoView();
            if (this.wantheadset) {
                this.continueToHeadset();
            }
            return undefined;
        }).catch((error) => {
            Log.debug(error);
            this.wantheadset = false;
            leaveStageFullscreen(this.root);
            this.stopView();
            showMessage(this.root, this.strings.loadfailed, 'warning');
            this.webgl = false;
            return this.startList();
        });
    }

    /**
     * Open the list view.
     *
     * @returns {Promise}
     */
    startList() {
        this.mode = 'list';
        if (this.live) {
            this.live.setLocalMode('list');
        }
        this.root.querySelector('[data-region="vrroom-shell"]').classList.remove('vrroom-mode-3d');
        const listconfig = Object.assign({}, this.config, {
            canswitch3d: this.webgl,
            // A live room: the list view says who holds which thing.
            live: this.live || null,
            onFinish: () => this.finish(),
            onSwitch3d: () => this.switchTo('3d'),
        });
        return ListView.start(this.root, this.session, listconfig).then((handle) => {
            this.view = handle;
            return undefined;
        });
    }

    /**
     * Stop the current view and its progress panel.
     */
    stopView() {
        if (this.progress) {
            this.progress.destroy();
            this.progress = null;
        }
        const aside = region(this.root, 'vrroom-progress');
        aside.classList.add('d-none');
        const toggle = this.root.querySelector('[data-action="vrroom-toggle-progress"]');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'false');
        }
        const pill = region(this.root, 'vrroom-pill-text');
        if (pill) {
            pill.textContent = '';
        }
        this.showExitMenu(false, false);
        if (this.view) {
            this.view.stop();
            this.view = null;
        }
        this.mode = null;
    }

    /**
     * Switch between the 3D room and the list view (same session).
     *
     * @param {string} mode '3d' or 'list'.
     * @returns {Promise}
     */
    switchTo(mode) {
        if (!this.session || this.mode === mode || this.busy) {
            return Promise.resolve();
        }
        this.busy = true;
        const pending = new Pending('vrroomruntime_builtin/launch:switch');
        this.stopView();
        const promise = mode === '3d' ? this.start3d() : this.startList();
        return promise.catch(Notification.exception).then(() => {
            this.busy = false;
            pending.resolve();
            return undefined;
        });
    }

    /**
     * Show or hide the progress panel over the 3D room.
     *
     * @param {HTMLElement} button The toggle button.
     */
    toggleProgress(button) {
        const aside = region(this.root, 'vrroom-progress');
        this.progressopen = aside.classList.contains('d-none');
        this.setProgressOpen(this.progressopen);
        button.setAttribute('aria-expanded', this.progressopen ? 'true' : 'false');
        if (this.progressopen) {
            const heading = aside.querySelector('h2');
            if (heading) {
                heading.setAttribute('tabindex', '-1');
                heading.focus({preventScroll: true});
            }
        }
    }

    /**
     * Open or close the progress panel over the 3D room.
     *
     * @param {boolean} show Open it.
     */
    setProgressOpen(show) {
        const aside = region(this.root, 'vrroom-progress');
        const toggle = this.root.querySelector('[data-action="vrroom-toggle-progress"]');
        aside.classList.toggle('d-none', !show);
        if (toggle) {
            toggle.setAttribute('aria-expanded', show ? 'true' : 'false');
        }
        if (show && this.progress) {
            this.progress.refresh();
        }
    }

    /**
     * Scroll the page so the whole room is on screen (not when fullscreen). A notice shown just
     * above the room (the message region) is scrolled into view with it, whole, never half under
     * the page's fixed navigation bar.
     */
    bringIntoView() {
        const viewport = region(this.root, 'vrroom-viewport');
        if (!viewport || isStageFullscreen(this.root)) {
            return;
        }
        const message = region(this.root, 'vrroom-message');
        const showing = message && !message.classList.contains('d-none') && message.offsetParent !== null;
        const target = showing ? message : viewport;
        const top = target.getBoundingClientRect().top;
        const cut = viewport.getBoundingClientRect().bottom > window.innerHeight && top > window.innerHeight * 0.12;
        if (top < 0 || top > window.innerHeight * 0.25 || cut) {
            target.scrollIntoView({block: 'start'});
        }
    }

    /**
     * Finish the session. While its last steps cannot be sent, the student is told and can try again, or go back into
     * the room (restoreAfterFailure()).
     *
     * @returns {Promise<Object>}
     */
    async finishSession() {
        try {
            return await this.session.finish();
        } catch (error) {
            if (!error || error.errorcode !== NOT_SENT) {
                throw error;
            }
            try {
                await Notification.saveCancelPromise(this.strings.finishattempt, this.strings.notsentyet, this.strings.tryagain);
            } catch (e) {
                throw error;
            }
            return this.finishSession();
        }
    }

    /**
     * Finish the attempt and go back to the activity page.
     *
     * @returns {Promise}
     */
    finish() {
        const mode = this.mode;
        if (mode === '3d' && this.view) {
            return this.finishInRoom();
        }
        this.stopView();
        // Leave the live room first; a failure to leave does not stop the finish.
        const leaving = this.live ? this.live.destroy() : Promise.resolve();
        return leaving.catch(() => undefined).then(() => {
            this.live = null;
            return this.finishSession();
        }).then((result) => {
            window.location.href = (result && result.redirecturl) || this.config.finishurl;
            return undefined;
        }).catch((error) => {
            if (this.session.closed) {
                // Finished elsewhere already (or by its deadline): there is nothing left to finish here.
                window.location.href = this.config.finishurl;
                return undefined;
            }
            // The attempt is still open: bring the live room and the view back, then report the error.
            if (!this.live) {
                this.live = createLiveController(this.root, this.config, this.session);
            }
            return this.restoreAfterFailure(mode, error);
        });
    }

    /**
     * Finish the attempt with the 3D room still on screen, then show the finish card over it.
     * When finishing fails while the attempt is still open, the room is started again and the
     * error goes to the caller.
     *
     * @returns {Promise}
     */
    finishInRoom() {
        this.showExitMenu(false, false);
        this.setProgressOpen(false);
        const leaving = this.live ? this.live.destroy() : Promise.resolve();
        return leaving.catch(() => undefined).then(() => {
            this.live = null;
            return this.finishSession();
        }).then((result) => {
            this.showFinishCard(result || {});
            this.refreshSummary();
            return undefined;
        }).catch((error) => {
            if (this.session.closed) {
                window.location.href = this.config.finishurl;
                return undefined;
            }
            this.stopView();
            if (!this.live) {
                this.live = createLiveController(this.root, this.config, this.session);
            }
            return this.restoreAfterFailure('3d', error);
        });
    }

    /**
     * Whether a session change ends the attempt (attemptEndsNow).
     *
     * @param {Object} message A change message.
     * @returns {boolean}
     */
    isEscapeOut(message) {
        return !this.finished && !this.finishing && attemptEndsNow(this.config.template, this.mode, message);
    }

    /**
     * A finish rule fired: in the escape room's 3D view the door opens and the light comes up first; then the
     * attempt finishes by itself and the finish card shows (the list view goes to the finish page).
     *
     * @param {Object[]} completed The objectives just completed (the exit door's).
     * @returns {Promise}
     */
    escapeOut(completed) {
        this.finishing = true;
        const pending = new Pending('vrroomruntime_builtin/launch:escape');
        const view = this.view;
        // The escape room's door opens and the light comes up first; elsewhere the attempt just finishes.
        const escape = this.config.template === 'escape' && this.mode === '3d';
        this.escaped = escape;
        const opening = escape && view && typeof view.celebrate === 'function' ? view.celebrate(completed)
            : this.lastWords(view);
        return Promise.resolve(opening).then((over) => (over === false ? undefined : this.finish())).catch((error) => {
            if (this.session) {
                this.session.reportError(error);
            }
        }).then(() => {
            this.finishing = false;
            pending.resolve();
            return undefined;
        });
    }

    /**
     * In the list view the last words of the rule that ends the attempt come first: it closes once they were read.
     *
     * @param {Object|null} view The view shown.
     * @returns {Promise<boolean>} false: finished or closed meanwhile, by the student or the clock
     */
    lastWords(view) {
        if (this.mode !== 'list' || !view || typeof view.stillSaying !== 'function') {
            return Promise.resolve(true);
        }
        const since = Date.now();
        return new Promise((resolve) => {
            // Looked at only after this change has come to the view, which says the words.
            const look = () => {
                if (this.session.closed || (this.mode === null && !this.busy)) {
                    resolve(false);
                } else if (this.busy || (this.view === view && Date.now() - since < LAST_WORDS_MS && view.stillSaying())) {
                    window.setTimeout(look, 250);
                } else {
                    resolve(true);
                }
            };
            window.setTimeout(look, 0);
        });
    }

    /**
     * The finish card's title: the time an escape took, "Time's up" when the time ran out, "Walk complete"
     * when every visible task is done, otherwise how many of them were.
     *
     * @returns {Promise<string>}
     */
    finishTitle() {
        const state = this.session.getState();
        const visible = state.objectives.filter((o) => !state.hidden.has(o.id));
        const done = visible.filter((o) => o.status === 'completed').length;
        const total = visible.length;
        if (this.session.timeupsent) {
            return getString('finishtimeup', 'vrroomruntime_builtin');
        }
        if (this.config.template === 'escape' && this.escaped) {
            return getString('finishescaped', 'vrroomruntime_builtin', clockText(this.session.getElapsed()));
        }
        if (total === 0) {
            return getString('finishwalknotasks', 'vrroomruntime_builtin');
        }
        if (done === total) {
            return getString('finishcomplete', 'vrroomruntime_builtin', total);
        }
        return getString('finishwalk', 'vrroomruntime_builtin', {done: done, total: total});
    }

    /**
     * The finish card over the room: the title (finishTitle), the grade when the activity has one with
     * which attempt counts for it, "Back to the course page" and "Look around".
     *
     * @param {Object} result What finishing returned ({score} for an attempt).
     * @returns {Promise}
     */
    showFinishCard(result) {
        this.finished = true;
        this.finishresult = result;
        const card = region(this.root, 'vrroom-finishcard');
        if (!card || !this.session) {
            window.location.href = result.redirecturl || this.config.finishurl;
            return Promise.resolve();
        }
        region(this.root, 'vrroom-shell').classList.add('vrroom-finished');
        const title = this.finishTitle();
        const max = Number(this.config.grademax) || 0;
        const graded = !this.config.preview && max > 0 && typeof result.score === 'number';
        const grade = graded
            ? getString('finishgrade', 'vrroomruntime_builtin', {grade: formatPoints(result.score * max), max: formatPoints(max)})
            : Promise.resolve('');
        // Which attempt counts: only for a graded activity that allows more than one attempt.
        const methods = ['highest', 'average', 'last'];
        const method = graded && methods.includes(this.config.grademethod)
            ? getString('finishgrade' + this.config.grademethod, 'vrroomruntime_builtin')
            : Promise.resolve('');
        const pending = new Pending('vrroomruntime_builtin/launch:finishcard');
        return Promise.all([title, grade, method]).then(([titletext, gradetext, methodtext]) => {
            region(this.root, 'vrroom-finish-title').textContent = titletext;
            const gradeline = region(this.root, 'vrroom-finish-grade');
            gradeline.textContent = gradetext;
            gradeline.classList.toggle('d-none', gradetext === '');
            gradeline.classList.toggle('mb-1', methodtext !== '');
            gradeline.classList.toggle('mb-3', methodtext === '');
            const methodline = region(this.root, 'vrroom-finish-method');
            if (methodline) {
                methodline.textContent = methodtext;
                methodline.classList.toggle('d-none', methodtext === '');
            }
            const back = region(this.root, 'vrroom-finish-back');
            back.setAttribute('href', this.config.courseurl || this.config.finishurl);
            card.classList.remove('d-none');
            const heading = region(this.root, 'vrroom-finish-title');
            heading.focus({preventScroll: true});
            announce(this.root, [titletext, gradetext, methodtext].filter((text) => text !== '').join(' '));
            return undefined;
        }).catch(Notification.exception).then(() => pending.resolve());
    }

    /**
     * "Look around": close the finish card; the room stays (the attempt is finished).
     */
    lookAround() {
        const card = region(this.root, 'vrroom-finishcard');
        if (card) {
            card.classList.add('d-none');
        }
        const canvas = region(this.root, 'vrroom-canvas');
        if (canvas) {
            canvas.focus({preventScroll: true});
        }
    }

    /**
     * Render the live room panel (if any), then start the view in the given mode.
     *
     * The live room panel is optional: a failure to render it is reported and the view still starts.
     *
     * @param {string} mode '3d' or 'list'
     * @returns {Promise}
     */
    showLiveAndView(mode) {
        const rendering = this.live ? this.live.render().catch(Notification.exception) : Promise.resolve();
        return rendering.then(() => (mode === '3d' ? this.start3d() : this.startList()));
    }

    /**
     * Bring the live room and the view back after a failed finish, then reject with the error.
     *
     * @param {string} mode '3d' or 'list'
     * @param {*} error The finish error.
     * @returns {Promise} always rejected with error
     */
    restoreAfterFailure(mode, error) {
        return this.showLiveAndView(mode).then(() => {
            if (error && error.errorcode === NOT_SENT) {
                // Already said (finishSession()), and what is unsent is sent as soon as it can be.
                return undefined;
            }
            throw error;
        });
    }
}

/**
 * Boot the built-in viewer on view.php.
 *
 * @param {Object} boot {cmid, rootid, canattempt, canpreview, hasinprogress, canstart, attemptsleft}
 * @returns {Promise}
 */
export const init = (boot) => {
    const root = document.getElementById(boot.rootid);
    if (!root || root.dataset.vrroomInit) {
        return Promise.resolve();
    }
    root.dataset.vrroomInit = '1';
    const pending = new Pending('vrroomruntime_builtin/launch:init');
    const canstart = !!(boot.canattempt && boot.canstart);
    const canpreview = !!boot.canpreview;
    let strings = null;
    const keys = ['previewnotice', 'webglunavailable', 'loadfailed', 'allrequireddone', 'statementsfailed',
        'attemptnotopen', 'backtoactivity', 'finishconfirmtitle', 'finishconfirm', 'finishattempt', 'exitpreview',
        'headsetready', 'attemptfailedroom', 'notsentyet', 'tryagain'];
    // The failed attempt's message is filled with the room's reason when it comes ({reason}), at once: no blank page.
    const params = {attemptfailedroom: '{reason}'};
    return getStrings(keys.map((key) => ({key: key, component: 'vrroomruntime_builtin', param: params[key]})))
    .then((values) => {
        strings = {};
        keys.forEach((key, i) => {
            strings[key] = values[i];
        });
        return Templates.renderForPromise('vrroomruntime_builtin/shell', {
            cmid: boot.cmid,
            canstart: canstart,
            canpreview: canpreview,
            nolaunch: !canstart && !canpreview && !boot.hasmessage,
        });
    }).then(({html, js}) => {
        Templates.replaceNodeContents(root, html, js);
        return new Controller(root, boot, strings);
    }).catch(Notification.exception).then(() => {
        pending.resolve();
        return undefined;
    });
};
