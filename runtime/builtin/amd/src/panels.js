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
 * Overlay panels of the 3D room (hotspot content and in-world questions) and the progress panel
 * with hints, the time left and the finish button. Also the things a student carries (DESIGN-carry-and-show §4): a
 * button among the room's buttons and its popover listing them (createInventory), and the list both views draw them
 * with (fillItemList).
 *
 * The hotspot panel follows the idea of mod_gear's hotspot popup (a Mustache-rendered card over
 * the scene, opened by clicking a hotspot, closed with a close button).
 *
 * @module     vrroomruntime_builtin/panels
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import Pending from 'core/pending';
import Templates from 'core/templates';
import {getString, getStrings} from 'core/str';
import {renderQuestion} from 'vrroomruntime_builtin/question';
import {mediaItems} from 'vrroomruntime_builtin/media';
import {attachScrollCue} from 'vrroomruntime_builtin/scrollcue';
import {BADGES, plainText, formatPoints, startScene, announce, showMessage} from 'vrroomruntime_builtin/util';
import {createItemIcon} from 'vrroomruntime_builtin/inventory';

/** How long the pill says which task was just done (ms). */
const PILL_FLASH_TIME = 3500;

/** Counter for unique heading ids. */
let uidcounter = 0;

/** Seconds left at which the time left is announced to screen readers. */
const TIME_WARNINGS = [300, 60];

/** Per session: {lastleft, timeuphandled}, shared by every progress panel of the session. */
const timerstate = new WeakMap();

/**
 * Format seconds as m:ss, or h:mm:ss from one hour.
 *
 * @param {number} seconds Whole seconds.
 * @returns {string}
 */
export const formatTimeLeft = (seconds) => {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

/**
 * The shared timer state of a session.
 *
 * @param {Object} session The session.
 * @returns {Object} {lastleft, timeuphandled}
 */
const timerFor = (session) => {
    if (!timerstate.has(session)) {
        timerstate.set(session, {lastleft: Infinity, timeuphandled: false});
    }
    return timerstate.get(session);
};

/**
 * Create the overlay panels of a 3D stage.
 *
 * @param {HTMLElement} stageroot The element holding the vrroom-overlay region (the stage).
 * @param {Object} session The session.
 * @param {Object} options {onClose()} called after a panel closes (focus goes back to the canvas).
 * @returns {Object} {openInteractable(item), openQuestion(slot), close(), refresh()}
 */
export const createPanels = (stageroot, session, options = {}) => {
    const overlay = stageroot.querySelector('[data-region="vrroom-overlay"]');
    let current = null;

    const close = () => {
        if (!current) {
            return;
        }
        current = null;
        // A playing audio or video stops with its panel.
        overlay.querySelectorAll('audio, video').forEach((media) => {
            try {
                media.pause();
            } catch (e) {
                // Nothing to stop.
            }
        });
        overlay.replaceChildren();
        if (options.onClose) {
            options.onClose();
        }
    };

    const questionHost = () => (current ? overlay.querySelector('[data-region="vrroom-question"]') : null);

    const show = (context, slot) => {
        const pending = new Pending('vrroomruntime_builtin/panels:open');
        uidcounter++;
        context.uid = `${session.config.cmid}-${uidcounter}`;
        return Templates.renderForPromise('vrroomruntime_builtin/panel', context)
            .then(({html, js}) => {
                overlay.querySelectorAll('audio, video').forEach((media) => media.pause());
                Templates.replaceNodeContents(overlay, html, js);
                current = {id: context.id, slot: slot};
                const panel = overlay.querySelector('[data-region="vrroom-panel"]');
                panel.addEventListener('click', (e) => {
                    if (e.target.closest('[data-action="vrroom-close-panel"]')) {
                        e.preventDefault();
                        close();
                    }
                });
                panel.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        close();
                    }
                });
                const heading = panel.querySelector(`#vrroom-panel-title-${CSS.escape(context.uid)}`);
                if (heading) {
                    heading.focus({preventScroll: true});
                }
                const host = questionHost();
                if (host && slot !== null) {
                    return renderQuestion(host, session, slot);
                }
                return undefined;
            })
            .catch((error) => session.reportError(error))
            .then(() => pending.resolve());
    };

    /**
     * Open the panel of a hotspot (its content, its pictures, audio and video, and its question).
     *
     * @param {Object} item A hotspot interactable.
     * @returns {Promise}
     */
    const openInteractable = (item) => {
        const content = item.content || {};
        const slot = content.question === null || content.question === undefined ? null : Number(content.question);
        const title = plainText(content.title || item.name || '');
        return show({
            id: item.id,
            title: title,
            html: content.html || '',
            media: mediaItems(content, title),
            hasquestion: slot !== null,
            slot: slot,
        }, slot);
    };

    /**
     * Open a question by slot: the hotspot that carries it, or a bare question panel.
     *
     * @param {number|string} slot Slot number.
     * @returns {Promise}
     */
    const openQuestion = (slot) => {
        const n = Number(slot);
        if (current && current.slot === n) {
            const host = questionHost();
            return host ? renderQuestion(host, session, n) : Promise.resolve();
        }
        const scene = session.getScene(session.sceneid) || startScene(session.config);
        const items = scene && Array.isArray(scene.interactables) ? scene.interactables : [];
        const hotspot = items.find((i) => i.kind === 'hotspot' && i.content && Number(i.content.question) === n);
        if (hotspot) {
            return openInteractable(hotspot);
        }
        const objective = session.getObjectiveForSlot(n);
        return show({
            id: `slot-${n}`,
            title: objective ? objective.title : '',
            html: '',
            media: [],
            hasquestion: true,
            slot: n,
        }, n);
    };

    /**
     * Re-render a locked question that has become available.
     */
    const refresh = () => {
        const host = questionHost();
        if (!host || current.slot === null) {
            return;
        }
        if (host.dataset.vrroomQuestionState === 'locked' && session.isSlotAvailable(current.slot)) {
            renderQuestion(host, session, current.slot);
        }
    };

    return {
        openInteractable: openInteractable,
        openQuestion: openQuestion,
        close: close,
        refresh: refresh,
        /**
         * Whether a panel is open.
         *
         * @returns {boolean}
         */
        isOpen: () => !!current,
    };
};

/**
 * Template context of one objective, with its hints.
 *
 * @param {Object} o Objective of the session view.
 * @param {Object} session The session.
 * @param {Object} labels Status labels.
 * @param {Object} [options] The progress panel's options (placeOf(objective) → truthy when the viewer
 *     can take the student to the task).
 * @returns {Promise<Object>}
 */
const objectiveContext = (o, session, labels, options = {}) => {
    let canplace = false;
    if (typeof options.placeOf === 'function' && o.status !== 'completed') {
        try {
            canplace = !!options.placeOf(o);
        } catch (e) {
            canplace = false;
        }
    }
    const context = {
        id: o.id,
        status: o.status,
        badgeclass: BADGES[o.status] || BADGES.locked,
        statuslabel: labels[o.status] || o.status,
        title: o.title,
        required: !!o.required,
        next: false,
        canplace: canplace,
        hashints: false,
        canhint: false,
        hintsusedtext: '',
        hintcosttext: '',
        hints: [],
    };
    const hints = session.getHints(o.id);
    const total = hints ? hints.total : 0;
    if (total <= 0 || o.status === 'locked') {
        return Promise.resolve(context);
    }
    const used = Math.max(o.hintsused || 0, hints.used.length);
    context.hashints = true;
    context.canhint = !session.preview && !session.closed && o.status === 'available' && used < total;
    context.hints = hints.used.map((h) => ({text: h.text}));
    const requests = [getString('hintsused', 'vrroomruntime_builtin', {used: used, total: total})];
    if (context.canhint && o.nexthintpenalty > 0) {
        requests.push(getString('hintcost', 'vrroomruntime_builtin', formatPoints(o.nexthintpenalty)));
    }
    return Promise.all(requests).then(([usedtext, costtext]) => {
        context.hintsusedtext = usedtext;
        context.hintcosttext = costtext || '';
        return context;
    });
};

/**
 * Create the progress panel (objectives, hints, points, time left, finish button) inside a host
 * element.
 *
 * Options: root (the element holding the vrroom-live and vrroom-message regions; default the shell
 * around the host); onFinish() → Promise that finishes the attempt and leaves the page; hudtimer (an
 * element over the 3D room that shows the time left too, hidden without a time limit); placeOf(objective)
 * → truthy when the 3D room can take the student to that task, and onTakeMeThere(objectiveId) called
 * by the task's "Take me there" button (shown only for tasks not done yet whose placeOf is truthy; on
 * a phone the button also closes the panel so the room is seen).
 *
 * The first required objective still to do is marked as the next one (else the first optional one still to do), so
 * the student sees where to go.
 *
 * When the attempt's time runs out the panel says so and finishes the attempt (once per session,
 * whichever panel is showing).
 *
 * @param {HTMLElement} host Where the progress is rendered.
 * @param {Object} session The session.
 * @param {Object} options {onFinish(), hudtimer (the HUD's time left: the only timer then), pill (the
 *     task pill's text element), root, placeOf(objective), onTakeMeThere(objectiveId)}
 * @returns {Promise<Object>} {refresh(), destroy()}
 */
/**
 * The points the student is told of: a hidden task's are left out until a rule shows it, or the total would give it away.
 *
 * @param {Object} state The session's state.
 * @returns {Object} {earned, max}
 */
export const shownPoints = (state) => {
    const secret = state.objectives.filter((o) => state.hidden.has(o.id));
    const without = (total, of) => Math.round((total - secret.reduce((sum, o) => sum + of(o), 0)) * 1e7) / 1e7;
    return {earned: without(state.earnedpoints, (o) => (o.status === 'completed' ? o.earned : 0)),
        max: without(state.maxpoints, (o) => o.points)};
};

/**
 * How many of the tasks the student is told of are done, the locked ones among them; a hidden task is not counted.
 *
 * @param {Object} state The session's state.
 * @returns {Object} {done, total}
 */
const shownCount = (state) => {
    const shown = state.objectives.filter((o) => !state.hidden.has(o.id));
    return {done: shown.filter((o) => o.status === 'completed').length, total: shown.length};
};

/**
 * The objective the student is pointed to next (the task pill and the Next badge).
 *
 * The first required one still to do; else the first optional one (an optional task listed first is not
 * named next while a required one waits).
 *
 * @param {Object[]} objectives The objectives shown, in order: {status, required}.
 * @returns {Object|undefined} The next one, or undefined when none is still to do.
 */
export const nextObjective = (objectives) => objectives.find((o) => o.status === 'available' && o.required)
    || objectives.find((o) => o.status === 'available');

export const createProgress = (host, session, options = {}) => getStrings([
    {key: 'objectivestatus_locked', component: 'vrroomruntime_builtin'},
    {key: 'objectivestatus_available', component: 'vrroomruntime_builtin'},
    {key: 'objectivestatus_completed', component: 'vrroomruntime_builtin'},
    {key: 'finishconfirmtitle', component: 'vrroomruntime_builtin'},
    {key: 'finishconfirm', component: 'vrroomruntime_builtin'},
    {key: 'finishattempt', component: 'vrroomruntime_builtin'},
    {key: 'timeup', component: 'vrroomruntime_builtin'},
    {key: 'nomorehints', component: 'vrroomruntime_builtin'},
]).then((strings) => buildProgress(host, session, options, strings));

/**
 * What an element of the progress panel is, from one drawing to the next: the same task's row, button or list of hints.
 *
 * @param {Node} node
 * @returns {string} '' for what has no name of its own
 */
const nameOf = (node) => {
    const {objective, action, region} = node.dataset || {};
    // A heading stays too: the panel's own has the keyboard when it opens (launch.js toggleProgress()).
    const stays = objective || action || region || /^H[1-6]$/.test(node.tagName);
    return stays ? [node.tagName, objective, action, region].join('|') : '';
};

/**
 * Bring a part of the progress panel up to date and leave its buttons where they are: replaced with the rest, a click under way
 * at that moment would be lost, and the keyboard's focus with it.
 *
 * @param {Node} old The part as it stands in the page.
 * @param {Node} fresh The same part as the template gives it now.
 */
const renew = (old, fresh) => {
    const wanted = Array.from(fresh.childNodes);
    const here = Array.from(old.childNodes);
    const stays = new Map();
    let from = 0;
    wanted.forEach((node) => {
        const at = nameOf(node) ? here.findIndex((one, i) => i >= from && nameOf(one) === nameOf(node)) : -1;
        if (at >= 0) {
            stays.set(node, here[at]);
            from = at + 1;
        }
    });
    const kept = new Set(stays.values());
    here.filter((node) => !kept.has(node)).forEach((node) => node.remove());
    let last = null;
    wanted.forEach((node) => {
        const same = stays.get(node);
        if (!same) {
            if (last) {
                last.after(node);
            } else if (old.childNodes.length) {
                old.childNodes[0].before(node);
            } else {
                old.append(node);
            }
        } else if (same.tagName !== 'BUTTON') {
            same.getAttributeNames().filter((name) => node.getAttribute(name) === null && name !== 'tabindex')
                .forEach((name) => same.removeAttribute(name));
            node.getAttributeNames().forEach((name) => same.setAttribute(name, node.getAttribute(name)));
            renew(same, node);
        }
        last = same || node;
    });
};

/**
 * Put the progress panel's new contents in (renew()).
 *
 * @param {HTMLElement} host The panel's host.
 * @param {string} html The new contents (the progress template's).
 * @param {string} js The template's scripts.
 */
const bringUpToDate = (host, html, js) => {
    const made = document.createElement('template');
    made.innerHTML = html;
    renew(host, made.content);
    Templates.runTemplateJS(js);
};

/**
 * Build the progress panel once its strings are loaded (see createProgress).
 *
 * @param {HTMLElement} host Where the progress is rendered.
 * @param {Object} session The session.
 * @param {Object} options Options.
 * @param {string[]} strings The strings createProgress loaded, in its order.
 * @returns {Promise<Object>} {refresh(), destroy()}
 */
const buildProgress = (host, session, options, strings) => {
    const [locked, available, completed, confirmtitle, confirmtext, finishlabel, timeuptext, nomorehints] = strings;
    const labels = {locked: locked, available: available, completed: completed};
    const root = options.root || host.closest('[data-region="vrroom-shell"]') || host;
    const shared = timerFor(session);
    // The time left shows in the HUD only (one timer), unless the caller has no HUD timer.
    let destroyed = false;
    let sequence = 0;
    let ticker = null;
    // The task just done, shown on the pill for a few seconds: {objective, until, timer}, or null.
    let flash = null;
    // Over the room the panel scrolls: a fade and a chevron while more follows (not in the list view).
    const cue = host.classList.contains('vrroom-progress') ? attachScrollCue(host) : null;

    /**
     * Show the time left in the timer region and announce the warnings.
     */
    const tick = () => {
        const timer = options.hudtimer ? null : host.querySelector('[data-region="vrroom-timer"]');
        const hudtimer = options.hudtimer || null;
        const left = session.getTimeLeft();
        if (!timer && !hudtimer) {
            return;
        }
        if (left === null) {
            [timer, hudtimer].forEach((element) => {
                if (element) {
                    element.hidden = true;
                }
            });
            return;
        }
        const formatted = formatTimeLeft(left);
        getString('timeleft', 'vrroomruntime_builtin', formatted).then((text) => {
            if (!destroyed) {
                [timer, hudtimer].forEach((element) => {
                    if (element) {
                        element.textContent = text;
                        element.hidden = false;
                    }
                });
            }
            return undefined;
        }).catch(() => null);
        const crossed = TIME_WARNINGS.filter((t) => shared.lastleft > t && left <= t && left > 0);
        shared.lastleft = left;
        if (crossed.length > 0) {
            getString('timewarning', 'vrroomruntime_builtin', formatted)
                .then((text) => announce(root, text))
                .catch(() => null);
        }
    };

    // The list last drawn, so the end of the pill's flash changes the pill only (not the list under a click).
    let lastobjectives = null;
    let lastnext = null;

    const render = () => {
        sequence++;
        const mine = sequence;
        const state = session.getState();
        let scoretext = '';
        let counttext = '';
        const kept = typeof session.hidesLocked === 'function' && session.hidesLocked();
        // Behat (and anything else waiting for the page to settle) waits until the new list is in.
        const pending = new Pending('vrroomruntime_builtin/panels:progress');
        const points = shownPoints(state);
        return getString('scoreprogress', 'vrroomruntime_builtin', {
            earned: formatPoints(points.earned),
            max: formatPoints(points.max),
        }).then((text) => {
            scoretext = text;
            return kept ? getString('progresspillcount', 'vrroomruntime_builtin', shownCount(state)) : '';
        }).then((text) => {
            counttext = text;
            return Promise.all(state.objectives
                .filter((o) => !state.hidden.has(o.id))
                .map((o) => objectiveContext(o, session, labels, options)));
        }).then((objectives) => {
            const next = nextObjective(objectives);
            if (next) {
                next.next = true;
            }
            showPill(options.pill || null, objectives, next || null, flash && Date.now() < flash.until ? flash.objective : null);
            lastobjectives = objectives;
            lastnext = next || null;
            return objectives;
        }).then((objectives) => Templates.renderForPromise('vrroomruntime_builtin/progress', {
            scoretext: scoretext,
            counttext: counttext,
            // Locked tasks the teacher keeps back are counted, and nowhere named.
            objectives: kept ? objectives.filter((o) => o.status !== 'locked') : objectives,
            canfinish: !session.preview && !session.closed,
            preview: session.preview,
        })).then(({html, js}) => {
            if (!destroyed && mine === sequence) {
                bringUpToDate(host, html, js);
                tick();
                if (cue) {
                    cue.refresh();
                }
            }
            return undefined;
        }).catch(Notification.exception).then(() => pending.resolve());
    };

    /**
     * The time is up: say so, finish the attempt and leave the room.
     */
    const onTimeUp = () => {
        if (shared.timeuphandled) {
            return;
        }
        shared.timeuphandled = true;
        showMessage(root, timeuptext, 'warning');
        announce(root, timeuptext);
        const finishurl = session.getConfig().finishurl;
        const pending = new Pending('vrroomruntime_builtin/panels:timeup');
        const finishing = options.onFinish
            ? Promise.resolve(options.onFinish()).then(() => null)
            : session.finish().then((result) => (result && result.redirecturl) || finishurl);
        finishing.catch(() => finishurl).then((url) => {
            pending.resolve();
            if (url) {
                window.location.href = url;
            }
            return undefined;
        }).catch(() => null);
    };

    /**
     * Ask for the next hint of an objective.
     *
     * @param {HTMLElement} button The hint button.
     */
    const getHint = (button) => {
        button.disabled = true;
        const pending = new Pending('vrroomruntime_builtin/panels:hint');
        session.requestHint(button.dataset.objective)
            .then((hint) => {
                button.disabled = false;
                announce(root, hint.text);
                return undefined;
            })
            .catch((error) => {
                button.disabled = false;
                if (error && error.errorcode === 'errornomorehints') {
                    announce(root, nomorehints);
                    return render();
                }
                return session.reportError(error);
            })
            .then(() => pending.resolve())
            .catch(() => pending.resolve());
    };

    /**
     * "Take me there": the viewer takes the student to the task; on a phone the panel closes, so
     * the room shows.
     *
     * @param {string} objectiveid The task's objective id.
     */
    const takeMeThere = (objectiveid) => {
        if (typeof options.onTakeMeThere !== 'function') {
            return;
        }
        try {
            options.onTakeMeThere(objectiveid);
        } catch (error) {
            session.reportError(error);
            return;
        }
        let narrow = false;
        try {
            narrow = !!(window.matchMedia && window.matchMedia('(max-width: 575.98px)').matches);
        } catch (e) {
            narrow = false;
        }
        const toggle = root.querySelector('[data-action="vrroom-toggle-progress"]');
        if (narrow && toggle && toggle.getAttribute('aria-expanded') === 'true') {
            toggle.click();
        }
    };

    /**
     * Finish the attempt from the Finish button (after the confirmation).
     *
     * @param {HTMLButtonElement} button The Finish button.
     * @returns {Promise}
     */
    const runFinish = (button) => {
        button.disabled = true;
        const pending = new Pending('vrroomruntime_builtin/panels:finish');
        return Promise.resolve(options.onFinish ? options.onFinish() : null)
            .catch((error) => {
                button.disabled = false;
                return session.reportError(error);
            })
            .then(() => pending.resolve());
    };

    const onClick = (e) => {
        const takeme = e.target.closest('[data-action="vrroom-take-me-there"]');
        if (takeme) {
            e.preventDefault();
            takeMeThere(takeme.dataset.objective);
            return;
        }
        const hintbutton = e.target.closest('[data-action="vrroom-get-hint"]');
        if (hintbutton) {
            e.preventDefault();
            if (!hintbutton.disabled) {
                getHint(hintbutton);
            }
            return;
        }
        const button = e.target.closest('[data-action="vrroom-finish-attempt"]');
        if (!button || button.disabled) {
            return;
        }
        e.preventDefault();
        Notification.saveCancelPromise(confirmtitle, confirmtext, finishlabel, {triggerElement: button})
            .then(() => runFinish(button))
            .catch(() => {
                // Cancelled.
            });
    };
    host.addEventListener('click', onClick);

    const unsubscribe = session.on((message) => {
        if (destroyed) {
            return;
        }
        if (message.type === 'change') {
            // A task the student is not shown is done in silence.
            const done = (message.completed || []).filter((o) => !message.state.hidden.has(o.id));
            if (done.length && options.pill) {
                // The visited moment: "✓ Visited <task> · 1 of 7" on the pill, then back to the next task.
                if (flash && flash.timer) {
                    window.clearTimeout(flash.timer);
                }
                flash = {objective: done[done.length - 1], until: Date.now() + PILL_FLASH_TIME};
                flash.timer = window.setTimeout(() => {
                    flash = null;
                    if (!destroyed && lastobjectives) {
                        showPill(options.pill || null, lastobjectives, lastnext, null);
                    }
                }, PILL_FLASH_TIME + 50);
            }
            render();
        } else if (message.type === 'timeup') {
            onTimeUp();
        }
    });

    if (session.getDeadline() !== null) {
        ticker = window.setInterval(tick, 1000);
    }

    return render().then(() => ({
        refresh: render,
        destroy: () => {
            destroyed = true;
            unsubscribe();
            if (flash && flash.timer) {
                window.clearTimeout(flash.timer);
            }
            if (ticker) {
                window.clearInterval(ticker);
                ticker = null;
            }
            host.removeEventListener('click', onClick);
            if (cue) {
                cue.dispose();
            }
            host.replaceChildren();
            if (options.hudtimer) {
                options.hudtimer.hidden = true;
            }
        },
    }));
};

/**
 * Write the one-line task pill: "Next: <task> · 1 of 7", or "All done · 7 of 7"; for a few seconds
 * after a task is done "✓ Visited <task> · 1 of 7" (a zone) or "✓ Done: <task> · 1 of 7", with the
 * pill's button highlighted. Beside it the short count ("2 of 5 done", the vrroom-pill-count
 * region), which is what a phone shows instead.
 *
 * @param {HTMLElement|null} pill The pill's text element.
 * @param {Object[]} objectives Contexts of the visible objectives.
 * @param {Object|null} next The next objective's context.
 * @param {Object|null} justdone The objective just completed (session state), or null.
 */
const showPill = (pill, objectives, next, justdone = null) => {
    if (!pill) {
        return;
    }
    const total = objectives.length;
    const done = objectives.filter((o) => o.status === 'completed').length;
    // Nothing open, yet not all done (a rule opens the next task): only how many.
    const rest = done < total ? 'progresspillcount' : 'progresspilldone';
    let key = next ? 'progresspill' : rest;
    let title = next ? next.title : '';
    if (justdone) {
        key = justdone.type === 'visit_zone' ? 'progresspillvisited' : 'progresspilljustdone';
        title = justdone.title || '';
    }
    const button = pill.closest('.vrroom-pill');
    if (button) {
        // Without a task there is nothing to say or to open (one finishes from the Exit menu).
        button.hidden = total === 0;
        button.classList.toggle('vrroom-pill-flash', !!justdone);
    }
    getString(key, 'vrroomruntime_builtin', {title: title, done: done, total: total}).then((text) => {
        pill.textContent = text;
        return undefined;
    }).catch(() => null);
    const count = button ? button.querySelector('[data-region="vrroom-pill-count"]') : null;
    if (count) {
        getString('progresspillcount', 'vrroomruntime_builtin', {done: done, total: total}).then((text) => {
            count.textContent = text;
            return undefined;
        }).catch(() => null);
    }
};

/**
 * Plain-text status label of an objective state.
 *
 * @param {string} status locked, available or completed.
 * @returns {Promise<string>}
 */
export const statusLabel = (status) => getString(`objectivestatus_${status}`, 'vrroomruntime_builtin');

/**
 * Draw the items held as a list (DESIGN-carry-and-show §4), in the 3D room's popover and the list view's section: each
 * an entry with its picture, its name and its text, read by a screen reader as one entry of a list.
 *
 * @param {HTMLElement} list The list (an ul).
 * @param {Object[]} items The items held ({id, name, text, icon, note}; session.getItems(): the notes last).
 * @param {string} [notes] The heading the notes among them stand under.
 */
export const fillItemList = (list, items, notes = '') => {
    list.setAttribute('role', 'list');
    const entries = (Array.isArray(items) ? items : []).map((item) => {
        const li = document.createElement('li');
        li.className = 'vrroom-item';
        li.dataset.item = item.id;
        const body = document.createElement('div');
        body.className = 'vrroom-item-body';
        const name = document.createElement('strong');
        name.className = 'vrroom-item-name';
        name.textContent = item.name;
        body.appendChild(name);
        if (item.text) {
            const text = document.createElement('div');
            text.className = 'vrroom-item-text';
            text.textContent = item.text;
            body.appendChild(text);
        }
        li.append(createItemIcon(item.icon), body);
        return li;
    });
    const first = notes ? items.findIndex((item) => item.note) : -1;
    if (first >= 0) {
        const group = document.createElement('li');
        group.dataset.region = 'vrroom-item-notes';
        const heading = document.createElement('h3');
        heading.className = first > 0 ? 'h6 mt-3 mb-2' : 'h6 mb-2';
        heading.textContent = notes;
        group.appendChild(heading);
        entries.splice(first, 0, group);
    }
    list.replaceChildren(...entries);
};

/**
 * Let one of the things in a list of them stand out: the one a rule shows.
 *
 * @param {HTMLElement} entry Its entry (fillItemList()).
 */
export const markItem = (entry) => {
    entry.classList.add('vrroom-item-shown');
    entry.setAttribute('tabindex', '-1');
};

/**
 * The things a student carries in the 3D room (DESIGN-carry-and-show §4): a button among the room's buttons, "Things
 * you carry (N)" (on a phone a row of the More menu, as the other less used buttons), and the popover it opens with
 * each item held. Only for an activity whose rooms declare items; null otherwise.
 *
 * The button is in the tab order; the key I opens and closes the popover (key(e), from the room's canvas, and in the
 * popover itself); Escape, its Close button and a click elsewhere in the room close it, and the focus goes back to
 * where it was. Opening puts the focus on its heading, so a screen reader reads where it is, then the list.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {HTMLElement} stage The room's stage (the popover is shown over it).
 * @param {Object} session The session (hasItems(), getItems()).
 * @param {Object} [options] {inRoom() → whether it opened or closed the card in the room instead: in a headset, or over the
 *     camera's picture, the popover cannot be seen (xrbag.js)}
 * @returns {Object|null} {update() (the items held changed), key(e) → boolean (I was pressed: handled), open(show), show(id)
 *     (open at that item), isOpen(), dispose()}
 */
export const createInventory = (root, stage, session, options = {}) => {
    if (!stage || !session || typeof session.hasItems !== 'function' || !session.hasItems()) {
        return null;
    }
    const uid = ++uidcounter;
    const words = {title: '', button: '{n}', empty: '', notes: ''};

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vrroom-gbtn vrroom-hud-icon vrroom-hud-extra vrroom-inventory-toggle';
    button.dataset.action = 'vrroom-inventory-toggle';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `vrroom-inventory-${uid}`);
    button.setAttribute('aria-keyshortcuts', 'I');
    const count = document.createElement('span');
    count.className = 'vrroom-inventory-count';
    count.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'visually-hidden';
    button.append(createItemIcon('bag'), count, label);
    const bar = root.querySelector('.vrroom-hud-buttons');
    const before = bar ? bar.querySelector('[data-action="vrroom-guide-toggle"]') : null;
    if (before) {
        bar.insertBefore(button, before);
    } else if (bar) {
        bar.appendChild(button);
    }

    const popover = document.createElement('div');
    popover.className = 'vrroom-inventory vrroom-glass d-none';
    popover.id = `vrroom-inventory-${uid}`;
    popover.dataset.region = 'vrroom-inventory';
    popover.setAttribute('role', 'group');
    popover.setAttribute('aria-labelledby', `vrroom-inventory-title-${uid}`);
    const inner = document.createElement('div');
    inner.className = 'p-3';
    const heading = document.createElement('h2');
    heading.className = 'vrroom-glass-title mb-2';
    heading.id = `vrroom-inventory-title-${uid}`;
    heading.setAttribute('tabindex', '-1');
    const list = document.createElement('ul');
    list.className = 'list-unstyled vrroom-item-list mb-2';
    list.dataset.region = 'vrroom-inventory-list';
    const empty = document.createElement('p');
    empty.className = 'small mb-2';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-secondary btn-sm';
    close.dataset.action = 'vrroom-inventory-close';
    inner.append(heading, list, empty, close);
    popover.appendChild(inner);
    stage.appendChild(popover);

    let held = [];
    // Drawn once already: the items of the page's first state do not make the button glow.
    let drawn = false;
    let returnto = null;
    let flashtimer = null;
    const draw = () => {
        const n = held.length;
        count.textContent = n ? String(n) : '';
        const text = words.button.replace('{n}', String(n));
        label.textContent = text;
        button.title = text;
        heading.textContent = words.title;
        empty.textContent = words.empty;
        empty.hidden = n > 0;
        list.hidden = n === 0;
        // A note that stands out stays so, with the keyboard on it, though the list is drawn anew.
        const shown = Array.from(list.children).find((one) => one.classList.contains('vrroom-item-shown'));
        const focused = !!shown && document.activeElement === shown;
        fillItemList(list, held, words.notes);
        const again = shown && Array.from(list.children).find((one) => one.dataset.item === shown.dataset.item);
        if (again) {
            markItem(again);
        }
        if (focused) {
            (again || heading).focus({preventScroll: true});
        }
    };
    const update = () => {
        const had = new Set(held.map((item) => item.id));
        held = session.getItems();
        if (held.some((item) => !had.has(item.id)) && drawn) {
            // Something new: the button glows for a moment (the notice says what).
            button.classList.add('vrroom-inventory-flash');
            if (flashtimer) {
                window.clearTimeout(flashtimer);
            }
            flashtimer = window.setTimeout(() => {
                flashtimer = null;
                button.classList.remove('vrroom-inventory-flash');
            }, PILL_FLASH_TIME);
        }
        drawn = true;
        draw();
    };
    const isOpen = () => !popover.classList.contains('d-none');
    const setOpen = (show, refocus) => {
        const wasopen = isOpen();
        if (show && !wasopen) {
            returnto = document.activeElement;
        }
        popover.classList.toggle('d-none', !show);
        button.setAttribute('aria-expanded', show ? 'true' : 'false');
        Array.from(list.children).forEach((entry) => entry.classList.remove('vrroom-item-shown'));
        if (show) {
            heading.focus({preventScroll: true});
            return;
        }
        const back = returnto;
        returnto = null;
        if (!refocus || !wasopen) {
            return;
        }
        // Back where it was (the room's canvas, a button), else to the button; on a phone, to More.
        let target = back && root.contains(back) && back !== document.body && back.offsetParent !== null ? back : button;
        const more = root.querySelector('[data-action="vrroom-more-toggle"]');
        if (target.offsetParent === null && more && more.offsetParent !== null) {
            target = more;
        }
        target.focus({preventScroll: true});
    };
    const toggle = () => {
        if (!(options.inRoom && options.inRoom())) {
            setOpen(!isOpen(), true);
        }
    };
    const isKey = (e) => e.code === 'KeyI' && !e.altKey && !e.ctrlKey && !e.metaKey;
    const onToggle = (e) => {
        e.preventDefault();
        toggle();
    };
    const onPopoverClick = (e) => {
        if (e.target.closest('[data-action="vrroom-inventory-close"]')) {
            e.preventDefault();
            setOpen(false, true);
        }
    };
    const onPopoverKey = (e) => {
        if ((e.key === 'Escape' || (isKey(e) && !e.repeat)) && isOpen()) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false, true);
        }
    };
    const onStageDown = (e) => {
        if (isOpen() && !popover.contains(e.target) && !button.contains(e.target)) {
            setOpen(false, false);
        }
    };
    button.addEventListener('click', onToggle);
    popover.addEventListener('click', onPopoverClick);
    popover.addEventListener('keydown', onPopoverKey);
    stage.addEventListener('pointerdown', onStageDown);

    getStrings([{key: 'inventory', component: 'vrroomruntime_builtin'},
        {key: 'inventorybutton', component: 'vrroomruntime_builtin', param: '{n}'},
        {key: 'inventoryempty', component: 'vrroomruntime_builtin'},
        {key: 'closebuttontitle', component: 'core'},
        {key: 'inventorynotes', component: 'vrroomruntime_builtin'}]).then(([title, label, nothing, closing, notes]) => {
        words.title = title;
        words.button = label || words.button;
        words.empty = nothing;
        words.notes = notes || '';
        close.textContent = closing;
        draw();
        return undefined;
    }).catch(() => null);
    update();

    return {
        update: update,
        /**
         * The key I from the room: open or close the popover.
         *
         * @param {KeyboardEvent} e The key.
         * @returns {boolean} whether it was I (handled)
         */
        key: (e) => {
            if (!isKey(e)) {
                return false;
            }
            e.preventDefault();
            if (!e.repeat) {
                toggle();
            }
            return true;
        },
        open: (show) => setOpen(!!show, true),
        show: (id) => {
            setOpen(true, true);
            const entry = Array.from(list.children).find((one) => one.dataset.item === id);
            if (entry) {
                markItem(entry);
                entry.focus();
            }
        },
        isOpen: isOpen,
        words: () => words,
        dispose: () => {
            if (flashtimer) {
                window.clearTimeout(flashtimer);
            }
            button.removeEventListener('click', onToggle);
            popover.removeEventListener('click', onPopoverClick);
            popover.removeEventListener('keydown', onPopoverKey);
            stage.removeEventListener('pointerdown', onStageDown);
            button.remove();
            popover.remove();
        },
    };
};
