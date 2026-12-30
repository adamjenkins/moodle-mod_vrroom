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
 * The teacher preview's side panel (ROADMAP-platform §4 item 3): below the room (or the list view), shown only in a
 * preview. It shows the house rules of the room and why each is or is not in force, the room clock, the meters and the
 * tasks, with buttons to move the clock on or hold it, set a meter, mark a task done and start the preview again.
 * What it shows and what the buttons do is in previewstate.js; this module only draws it.
 *
 * Accessible: a region with a heading, a Hide/Show button (aria-expanded), every control a labelled button or field in
 * a form (Enter sets a meter or moves the clock), and one polite status line that says what a control did. The lists
 * are drawn again in place (their fields and buttons are kept, so the focus stays) on each change of the session and
 * once a second while the panel is open. The room clock can be held as long as the teacher needs (WCAG 2.2.1).
 *
 * @module     vrroomruntime_builtin/previewpanel
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getStrings} from 'core/str';
import {createPreviewControls, snapshot, fmt, durationText, nextJump} from 'vrroomruntime_builtin/previewstate';

/** @var {string} The class stagebar.js gives the room's viewport in pseudo fullscreen. */
const PSEUDO_FULLSCREEN = 'vrroom-pseudo-fullscreen';

/** @var {string[]} The events after which the room may have gone into or out of fullscreen. */
const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange', 'vrroom-pseudofullscreenchange'];

/** @var {number} How often (ms) the open panel looks again (the clock, a rule whose from asks for a time). */
const REFRESH_MS = 1000;

/** @var {Object} The panel's words: name → lang string parameter (placeholders that fmt() fills), or null for none. */
const WORDS = {
    condactivity: '{a}', condafter: '{a}', condall: '{a}', condany: '{a}', condbefore: '{a}', condcleared: '{a}',
    condcarddone: '{a}', condcarddrawn: '{a}', condcardhere: '{a}', condcardnext: '{a}',
    condcardplace: {card: '{card}', place: '{place}'}, condshuffleover: '{a}',
    condending: '{a}', condnot: '{a}', condobject: '{a}', condobjective: '{a}', condroundfrom: '{a}',
    condroundonly: '{a}', condrule: '{a}', condunknown: null,
    clock: null, clocknone: null, clocknow: '{a}', deadline: null, diddone: '{a}', didhold: null, didjump: '{a}',
    didjumpto: {name: '{name}', minutes: '{minutes}'}, didmeter: {name: '{name}', value: '{value}'}, didrestart: null,
    didrun: null, durm: {m: '{m}'}, durms: {m: '{m}', s: '{s}'}, durs: {s: '{s}'}, hold: null, jump: null,
    jumpminutes: null, jumpnext: null, jumpto: {name: '{name}', minutes: '{minutes}'}, markdone: null, markdonelabel: '{a}',
    meternow: {value: '{value}', min: '{min}', max: '{max}'}, meters: null, meterset: null, metervalue: '{a}',
    nometers: null, nonext: null, norules: null, notasks: null, panel: null, panelhide: null, panelnote: null,
    panelshow: null, reload: null, restart: null, rulecleared: null, ruleinforce: null, rules: null, rulewaiting: null,
    strikes: {strikes: '{strikes}', max: '{max}'}, taskrequired: null, tasks: null, taskstatusavailable: null,
    taskstatuscompleted: null, taskstatuslocked: null,
    timeahead: {name: '{name}', left: '{left}', minutes: '{minutes}'}, timecame: {name: '{name}', minutes: '{minutes}'},
    timenever: '{a}', weatherautumn: null, weatherclear: null, weathernow: '{a}', weatherrain: null, weathersnow: null,
    weatherspring: null, weathersummer: null, weatherwinter: null, weatherstorm: null, weathermist: null, weathersand: null,
    weatherash: null,
    whyalways: null, whycleared: '{a}', whyfrom: '{a}', whyletthrough: null, whynountil: null,
    whyuntil: '{a}', whywaiting: '{a}',
};

/**
 * An element with a class and text.
 *
 * @param {string} tag The tag.
 * @param {string} [cls] Its classes.
 * @param {string} [text] Its text.
 * @returns {HTMLElement}
 */
const el = (tag, cls = '', text = '') => {
    const node = document.createElement(tag);
    if (cls) {
        node.className = cls;
    }
    if (text) {
        node.textContent = text;
    }
    return node;
};

/**
 * A button.
 *
 * @param {string} text Its words.
 * @param {string} action Its data-action.
 * @param {string} [cls] Its classes.
 * @returns {HTMLButtonElement}
 */
const button = (text, action, cls = 'btn btn-secondary btn-sm') => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.dataset.action = action;
    return b;
};

/**
 * Keep a list's items in step with rows by id: items made once (their fields keep focus and what was typed), filled
 * again on each look.
 *
 * @param {HTMLElement} list The list.
 * @param {Object[]} rows The rows ({id}).
 * @param {Function} make A row → a new item.
 * @param {Function} fill (item, row) → nothing.
 */
const sync = (list, rows, make, fill) => {
    const key = rows.map((r) => r.id).join('\u0000');
    if (list.dataset.key !== key) {
        list.dataset.key = key;
        list.replaceChildren(...rows.map((row) => {
            const item = make(row);
            item.dataset.id = row.id;
            return item;
        }));
    }
    Array.from(list.children).forEach((item, i) => fill(item, rows[i]));
};

/**
 * Draw the panel and wire its controls.
 *
 * @param {HTMLElement} root The viewer's root.
 * @param {Object} session The preview session.
 * @param {Object} hooks {home(), reload(), places() (role-play place id → name)}
 * @param {Object} words The panel's words.
 * @returns {Object} {destroy()}
 */
const build = (root, session, hooks, words) => {
    const controls = createPreviewControls(session, hooks);
    const uid = 'vrroom-preview-' + Math.random().toString(36).slice(2, 10);
    const panel = el('section', 'vrroom-preview card mb-3');
    panel.dataset.region = 'vrroom-preview';
    panel.setAttribute('aria-labelledby', uid + '-title');
    const body = el('div', 'card-body');
    const head = el('div', 'vrroom-preview-head');
    const title = el('h2', 'h5 mb-0', words.panel);
    title.id = uid + '-title';
    const toggle = button(words.panelhide, 'vrroom-preview-toggle');
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-controls', uid + '-body');
    head.append(title, toggle);
    const status = el('p', 'vrroom-preview-status small mb-2');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const content = el('div', 'vrroom-preview-body');
    content.id = uid + '-body';
    content.prepend(el('p', 'small text-muted mb-2', words.panelnote));

    // A section of the panel: a heading, a line for "none", and a list.
    const section = (heading) => {
        const box = el('section', 'vrroom-preview-section');
        const h = el('h3', 'h6', heading);
        h.id = uid + '-' + Math.random().toString(36).slice(2, 8);
        box.setAttribute('aria-labelledby', h.id);
        const none = el('p', 'small mb-1 d-none');
        const list = el('ul', 'vrroom-preview-list list-unstyled mb-2');
        box.append(h, none, list);
        content.append(box);
        return {box, none, list};
    };

    // The house rules of the room shown.
    const rules = section(words.rules);
    rules.none.textContent = words.norules;
    const stateWord = {inforce: words.ruleinforce, waiting: words.rulewaiting, cleared: words.rulecleared};

    // The room clock and its controls.
    const clock = section(words.clock);
    clock.none.textContent = words.clocknone;
    const clocknow = el('p', 'small mb-1');
    clock.box.insertBefore(clocknow, clock.list);
    // The weather in effect ("Weather now: Rain"), in an activity with a weather or a rule that sets one.
    const weathernow = el('p', 'small mb-1 d-none');
    clock.box.insertBefore(weathernow, clock.list);
    const clockbar = el('div', 'vrroom-preview-row');
    const jumpnext = button(words.jumpnext, 'vrroom-preview-jumpnext');
    const jumpform = el('form', 'vrroom-preview-form');
    const jumpinput = el('input', 'form-control form-control-sm');
    jumpinput.type = 'number';
    jumpinput.min = '0';
    jumpinput.step = 'any';
    jumpinput.value = '5';
    jumpinput.id = uid + '-jump';
    const jumplabel = el('label', 'small mb-0', words.jumpminutes);
    jumplabel.htmlFor = jumpinput.id;
    const jumpgo = el('button', 'btn btn-secondary btn-sm', words.jump);
    jumpgo.type = 'submit';
    jumpform.append(jumplabel, jumpinput, jumpgo);
    const hold = button(words.hold, 'vrroom-preview-hold');
    hold.setAttribute('aria-pressed', 'false');
    clockbar.append(jumpnext, jumpform, hold);
    clock.box.append(clockbar);

    // The meters.
    const meters = section(words.meters);
    meters.none.textContent = words.nometers;

    // The tasks.
    const tasks = section(words.tasks);
    tasks.none.textContent = words.notasks;

    const restart = button(words.restart, 'vrroom-preview-restart', 'btn btn-outline-secondary btn-sm');
    content.append(restart);
    body.append(head, status, content);
    panel.append(body);
    const shell = root.querySelector('[data-region="vrroom-shell"]') || root;
    // Below the room or the list view; while the room is fullscreen (the Fullscreen API or stagebar.js's pseudo
    // fullscreen), docked inside it, where the teacher can see it (Hide folds it out of the way).
    const dock = () => {
        const viewport = root.querySelector('[data-region="vrroom-viewport"]');
        const full = !!viewport && (document.fullscreenElement === viewport || document.webkitFullscreenElement === viewport
            || viewport.classList.contains(PSEUDO_FULLSCREEN));
        if (full) {
            if (panel.parentNode !== viewport) {
                viewport.append(panel);
            }
        } else {
            const list = shell.querySelector('[data-region="vrroom-list"]');
            if (list && panel.previousElementSibling !== list) {
                list.after(panel);
            } else if (!list && panel.parentNode !== shell) {
                shell.append(panel);
            }
        }
        if (full !== panel.classList.contains('vrroom-preview-docked')) {
            // Docked or back below the room: from its heading, not wherever the panel had scrolled to.
            panel.scrollTop = 0;
        }
        panel.classList.toggle('vrroom-preview-docked', full);
    };
    dock();
    FULLSCREEN_EVENTS.forEach((name) => document.addEventListener(name, dock));

    const say = (text) => {
        status.textContent = text;
    };

    // Draw what the session holds now.
    const refresh = () => {
        let now;
        try {
            now = snapshot(session, words, typeof hooks.places === 'function' ? hooks.places() : null);
        } catch (e) {
            Log.debug(e);
            return;
        }
        rules.none.classList.toggle('d-none', now.rules.length > 0);
        sync(rules.list, now.rules, () => {
            const item = el('li', 'vrroom-preview-rule');
            item.append(el('span', 'vrroom-preview-name'), el('span', 'vrroom-preview-state badge'), el('span', 'small d-block'));
            return item;
        }, (item, row) => {
            const [name, state, why] = item.children;
            name.textContent = row.name + ' ';
            state.textContent = stateWord[row.state] || row.state;
            state.className = 'vrroom-preview-state badge vrroom-preview-' + row.state;
            const strikes = row.state === 'inforce' && row.strikes > 0
                ? ' ' + fmt(words.strikes, {strikes: row.strikes, max: row.max}) : '';
            why.textContent = row.why + strikes;
        });

        clock.none.classList.toggle('d-none', now.clock.has);
        clocknow.classList.toggle('d-none', !now.clock.has);
        clockbar.classList.toggle('d-none', !now.clock.has);
        clocknow.textContent = fmt(words.clocknow, {a: durationText(now.clock.now, words)});
        weathernow.classList.toggle('d-none', !now.weather.has);
        weathernow.textContent = fmt(words.weathernow, {a: words['weather' + (now.weather.name || 'clear')] || ''});
        // The jump button names the time it jumps to ("Jump to boarding (8 min)").
        const next = nextJump(session.conditionFacts().times, now.clock.now);
        jumpnext.textContent = next ? fmt(words.jumpto, {name: next.name,
            minutes: durationText(now.clock.now + next.seconds, words)}) : words.jumpnext;
        sync(clock.list, now.clock.rows.map((r) => Object.assign({id: r.name}, r)), () => el('li', 'small'), (item, row) => {
            let text;
            if (row.at === null) {
                text = fmt(words.timenever, {a: row.name});
            } else if (row.came) {
                text = fmt(words.timecame, {name: row.name, minutes: durationText(row.at, words)});
            } else {
                text = fmt(words.timeahead, {name: row.name, left: durationText(row.left, words),
                    minutes: durationText(row.at, words)});
            }
            item.textContent = text + (row.deadline ? ' (' + words.deadline + ')' : '');
            item.classList.toggle('vrroom-preview-came', row.came);
        });
        hold.setAttribute('aria-pressed', now.clock.held ? 'true' : 'false');

        meters.box.classList.toggle('d-none', now.meters.length === 0);
        sync(meters.list, now.meters, (row) => {
            const item = el('li');
            const form = el('form', 'vrroom-preview-form');
            const label = el('label', 'small mb-0', fmt(words.metervalue, {a: row.name}));
            const input = el('input', 'form-control form-control-sm');
            input.type = 'number';
            input.step = 'any';
            input.min = String(row.min);
            input.max = String(row.max);
            input.value = String(row.value);
            input.id = uid + '-meter-' + row.id;
            label.htmlFor = input.id;
            const set = el('button', 'btn btn-secondary btn-sm', words.meterset);
            set.type = 'submit';
            form.append(label, input, set);
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                if (controls.setMeter(row.id, input.value)) {
                    say(fmt(words.didmeter, {name: row.name, value: input.value}));
                }
            });
            item.append(el('span', 'small d-block'), form);
            return item;
        }, (item, row) => {
            item.firstElementChild.textContent = row.name + ': '
                + fmt(words.meternow, {value: row.value, min: row.min, max: row.max});
        });

        tasks.none.classList.toggle('d-none', now.tasks.length > 0);
        sync(tasks.list, now.tasks, (row) => {
            const item = el('li', 'vrroom-preview-task');
            const text = el('span');
            const mark = button(words.markdone, 'vrroom-preview-markdone');
            mark.setAttribute('aria-label', fmt(words.markdonelabel, {a: row.title}));
            mark.addEventListener('click', () => {
                if (controls.markDone(row.id)) {
                    say(fmt(words.diddone, {a: row.title}));
                }
            });
            item.append(text, mark);
            return item;
        }, (item, row) => {
            const [text, mark] = item.children;
            text.textContent = row.title + ': ' + (words['taskstatus' + row.status] || row.status)
                + (row.required ? ' (' + words.taskrequired + ')' : '') + ' ';
            mark.disabled = row.done || now.closed;
        });

        [jumpnext, jumpgo, hold, jumpinput].forEach((control) => {
            control.disabled = now.closed;
        });
        meters.list.querySelectorAll('input, button').forEach((control) => {
            control.disabled = now.closed;
        });
        restart.textContent = now.closed ? words.reload : words.restart;
    };

    jumpnext.addEventListener('click', () => {
        const next = controls.jumpNext();
        say(next ? fmt(words.didjumpto, {name: next.name, minutes: durationText(session.attemptSeconds(), words)}) : words.nonext);
        refresh();
    });
    jumpform.addEventListener('submit', (e) => {
        e.preventDefault();
        if (controls.jumpBy(jumpinput.value)) {
            say(fmt(words.didjump, {a: durationText(session.attemptSeconds(), words)}));
        }
        refresh();
    });
    hold.addEventListener('click', () => {
        const on = hold.getAttribute('aria-pressed') !== 'true';
        controls.hold(on);
        say(on ? words.didhold : words.didrun);
        refresh();
    });
    restart.addEventListener('click', () => {
        if (controls.restart() === 'restarted') {
            say(words.didrestart);
            refresh();
        }
    });
    let open = true;
    toggle.addEventListener('click', () => {
        open = !open;
        content.classList.toggle('d-none', !open);
        panel.classList.toggle('vrroom-preview-folded', !open);
        if (!open) {
            // Said already; an old line would keep the folded bar tall.
            say('');
        }
        toggle.textContent = open ? words.panelhide : words.panelshow;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            refresh();
        }
    });

    const off = session.on((message) => {
        if (open && ['change', 'meters', 'closed'].includes(message.type)) {
            refresh();
        }
    });
    const timer = window.setInterval(() => {
        if (open && !session.closed) {
            refresh();
        }
    }, REFRESH_MS);
    refresh();

    return {
        /**
         * Take the panel away.
         */
        destroy() {
            FULLSCREEN_EVENTS.forEach((name) => document.removeEventListener(name, dock));
            off();
            window.clearInterval(timer);
            panel.remove();
        },
    };
};

/**
 * Add the teacher preview's panel to a preview's shell.
 *
 * @param {HTMLElement} root The viewer's root.
 * @param {Object} session The preview session (session.js).
 * @param {Object} hooks {home() (back to the room's start), reload() (load the page again)}
 * @returns {Promise<Object|null>} {destroy()}, or null when this is not a preview
 */
export const createPreviewPanel = (root, session, hooks = {}) => {
    if (!session || !session.preview) {
        return Promise.resolve(null);
    }
    const names = Object.keys(WORDS);
    return getStrings(names.map((name) => ({key: 'preview' + name, component: 'vrroomruntime_builtin',
        param: WORDS[name] === null ? undefined : WORDS[name]})))
        .then((values) => {
            const words = {};
            names.forEach((name, i) => {
                words[name] = String(values[i] || '');
            });
            return build(root, session, hooks, words);
        })
        .catch((error) => {
            Log.debug(error);
            return null;
        });
};
