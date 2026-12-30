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
 * What an exhibit offers, on the right hand in a headset, where the page's panel cannot be seen: its views, its clock, every
 * control and action of its simulation, its layers, moments, parts and readouts. boardOf() reads them from the exhibit's own
 * description, as the panel does (exhibit.js, exhibitpanel.js), so that every simulation has them. While an exhibit carries the
 * visitor, "Let go" is the first of them, on the small board too. The strip in front of the exhibit (exhibitxr.js) stays: from
 * afar, or carried away, one cannot reach that.
 *
 * @module     vrroomruntime_builtin/exhibitboard
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {XrCard} from 'vrroomruntime_builtin/xrcard';
import {panelSections, speedChange, speedLabel, speedSteps} from 'vrroomruntime_builtin/exhibitpanel';
import {shownValue} from 'vrroomruntime_builtin/exhibitreadouts';

/** @var {string[]} The board's own words, all of vrroomruntime_builtin. */
export const BOARDWORDS = ['exhibitletgo', 'exhibitviewagain', 'exhibitplay', 'exhibitpause', 'exhibitspeed', 'exhibitspeedstopped',
    'exhibitmoments', 'exhibitlayers', 'exhibitxray', 'exhibitcut', 'exhibitxrcutless', 'exhibitxrcutmore', 'exhibitxrapartless',
    'exhibitxrapartmore', 'exhibitgoinside', 'exhibitparts', 'exhibitreadouts', 'exhibitabout', 'exhibitfollow'];

/** The card with all of it, as the other hand's menu (xrmenu.js), and the small one that opens it. */
const HAND = {metres: 0.26, width: 640, density: 2, bodylines: 14, choicelines: 2};
const SMALL = {metres: 0.17, width: 420, density: 2, choicelines: 3};

/** Where their foot is on the wrist (m). */
const FOOT = -0.1;

/** Seconds between two looks at what may have changed. */
const EVERY = 1;

/** Most buttons on a page. */
const MOST = 14;

/** What the buttons beside a value do to it: shares of its range, by at least a step. */
const STEPS = [['≪', -0.1], ['−', -0.01], ['+', 0.01], ['≫', 0.1]];

/**
 * A value moved by a share of its parameter's range, on its steps.
 *
 * @param {Object} p The parameter {min, max, step}.
 * @param {number} value Its value.
 * @param {number} share Of the range (negative: down).
 * @returns {number}
 */
export const moved = (p, value, share) => {
    const step = Number(p.step) || 0;
    const least = Math.max(step, Math.abs(share) * (p.max - p.min));
    const by = step ? Math.max(1, Math.round(least / step)) * step : least;
    const next = Math.min(p.max, Math.max(p.min, value + Math.sign(share) * by));
    return Math.round(next * 1e6) / 1e6;
};

/**
 * What an exhibit offers now, as a tree of buttons.
 *
 * @param {Object} x What there is to know of it: {id, title, about, carried (it carries the visitor), time (its clock, or null:
 *     {speeds, markers: [{title, at() }]}), record (its record now), params, actions (its simulation's), values (as shown now),
 *     view (the index of the parameter that says which view one has, or -1), free (its value when nobody is carried), offered
 *     (the ids of the parameters that count now, or null for all), layers, cut, explode, inside, parts, readouts: [{id, title,
 *     text}], tools(name) → whether the teacher offers it, presenter (whether one follows a presenter, or null)}
 * @param {Object} act What the buttons do: {letGo(), change(fields), set(index, value), action(id), moment(marker), layer(i),
 *     xray(i), strip(action), part(i), readout(id), follow(on)}
 * @param {Object} words BOARDWORDS by key, and sections: {time, view, show, place, more}.
 * @returns {Object[]} [{id, label, on (a choice that is taken), run() (what a press does), open() → the buttons behind it, text
 *     (read there), tools (small buttons in one row)}]
 */
export const boardOf = (x, act, words) => {
    const list = [];
    const push = (when, entry) => when && list.push(entry);
    const page = (id, label, entries, more = {}) => ({id: id, label: label, open: () => entries, ...more});
    const {record} = x;
    push(x.carried, {id: 'letgo', label: words.exhibitletgo, run: act.letGo});
    push(x.carried, {id: 'again', label: words.exhibitviewagain});

    // The views first: they are what cannot be reached any other way.
    const choiceOf = (i, choice) => ({id: `value${i}:${choice.value}`, label: choice.title, on: x.values[i] === choice.value,
        run: () => act.set(i, choice.value)});
    const views = x.view >= 0 ? x.params[x.view].choices.filter((choice) => choice.value !== x.free) : [];
    list.push(...views.map((choice) => choiceOf(x.view, choice)));

    if (x.time && x.tools('time')) {
        const playing = record.rate !== 0;
        list.push({id: 'play', label: playing ? words.exhibitpause : words.exhibitplay, on: playing,
            run: () => act.strip('play')});
        const steps = speedSteps(x.time.speeds);
        const both = x.time.speeds.some((v) => v < 0);
        const name = (v) => speedLabel(v, both, words.exhibitspeedstopped);
        push(steps.length > 2, page('speed', `${words.exhibitspeed}: ${name(record.rate)}`, steps.map((v, i) => ({
            id: `speed${i}`, label: name(v), on: v === record.rate,
            run: () => act.change(speedChange(steps, i, record.speed || 1))}))));
        push(x.time.markers.length > 0, page('moments', words.exhibitmoments, x.time.markers.map((marker, i) => ({
            id: `moment${i}`, label: marker.title || marker.id, run: () => act.moment(marker)}))));
    }

    const doing = (action) => ({id: `action:${action.id}`, label: action.title, run: () => act.action(action.id)});
    const isShown = (p, i) => {
        const when = p.when && Array.isArray(p.when.values) ? x.params.findIndex((o) => o.id === p.when.id) : -1;
        // (What only a screen can show is none of a headset's.)
        return i !== x.view && !p.screenonly && (p.local || !x.offered || x.offered.includes(p.id))
            && (when < 0 || p.when.values.includes(x.values[when]));
    };
    const control = (p, i) => {
        const value = x.values[i];
        if (!Array.isArray(p.choices) || !p.choices.length) {
            return page(`param${i}`, `${p.title}: ${shownValue(p, value)}`, STEPS.map(([sign, share]) => ({id: `step${i}${sign}`,
                label: sign, run: () => act.set(i, moved(p, value, share))})), {row: true});
        }
        const chosen = p.choices.find((choice) => choice.value === value);
        const label = chosen ? `${p.title}: ${chosen.title}` : p.title;
        if (p.choices.length === 2) {
            // One of two: a press takes the other.
            const other = p.choices.find((choice) => choice.value !== value);
            return {id: `param${i}`, label: label, run: () => act.set(i, other.value)};
        }
        return page(`param${i}`, label, p.choices.map((choice) => choiceOf(i, choice)));
    };
    x.actions.filter((action) => action.place === 'time').forEach((action) => list.push(doing(action)));
    panelSections(x.params, x.actions).forEach((section) => {
        const entries = section.params.filter(({p, i}) => isShown(p, i)).map(({p, i}) => control(p, i))
            .concat(section.actions.map(doing));
        if (!section.id) {
            list.push(...entries);
        } else {
            push(entries.length > 0, page(`section:${section.id}`, words.sections[section.id] || section.id, entries));
        }
    });

    const isOn = (mask, i) => Math.floor((mask || 0) / Math.pow(2, i)) % 2 === 1;
    const layers = x.layers.map((layer, i) => ({layer: layer, i: i}));
    push(layers.length > 0 && x.tools('layers'), page('layers', words.exhibitlayers, layers.map(({layer, i}) => ({
        id: `layer${i}`, label: layer.title || layer.id, on: isOn(record.layers, i), run: () => act.layer(i)}))));
    const see = layers.filter(({layer}) => layer.xray);
    push(see.length > 0 && x.tools('xray'), page('xray', words.exhibitxray, see.map(({layer, i}) => ({
        id: `xray${i}`, label: layer.title || layer.id, on: isOn(record.xray, i), run: () => act.xray(i)}))));
    const strip = (action, label, on) => ({id: action, label: label, on: on, run: () => act.strip(action)});
    if (x.cut && x.tools('cut')) {
        list.push(page('cutting', words.exhibitcut, [strip('cut', words.exhibitcut, record.plane !== null),
            strip('cutless', words.exhibitxrcutless), strip('cutmore', words.exhibitxrcutmore)]));
    }
    if (x.explode && x.tools('explode')) {
        list.push(strip('apartless', words.exhibitxrapartless), strip('apartmore', words.exhibitxrapartmore));
    }
    push(x.inside && x.tools('inside'), strip('inside', words.exhibitgoinside));
    push(x.parts.length > 0 && x.tools('parts'), page('parts', words.exhibitparts, x.parts.map((part, i) => ({id: `part${i}`,
        label: part.title || part.node, run: () => act.part(i), open: () => [], text: part.text || ''}))));
    push(x.readouts.length > 0 && x.tools('readouts'), page('readouts', words.exhibitreadouts, x.readouts.map((readout) => ({
        id: `readout:${readout.id}`, label: `${readout.title || readout.id}: ${readout.text}`,
        run: () => act.readout(readout.id)}))));
    push(x.presenter !== null, {id: 'follow', label: words.exhibitfollow, on: !!x.presenter, run: () => act.follow(!x.presenter)});
    push(!!x.about, page('about', words.exhibitabout, [], {text: x.about}));
    return list;
};

/**
 * The board on the hand.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {offer() → {id, title, entries: boardOf()} of the exhibit at hand, or null; again() (to where the view
 *     starts)}
 * @returns {Object} {object (what hangs on the hand: xrwrist.js), getTargets(), point(objects), select(object), update(dt),
 *     close(), state(), dispose()}
 */
export const createExhibitBoard = (THREE, env) => {
    const group = new THREE.Group();
    group.name = 'vrroom-exhibit-board';
    group.position.set(0, 0.06, 0.06);
    group.rotation.set(-Math.PI / 3, 0, 0);
    const small = new XrCard(THREE, SMALL);
    const large = new XrCard(THREE, HAND);
    group.add(small.group, large.group);
    // Whether it is open, on which page (the ids of the buttons pressed on the way), and which part of a long one.
    let open = false;
    let path = [];
    let part = 0;
    let offer = null;
    // What stands on it now, by button.
    let shown = new Map();
    let drawn = '';
    let wait = 0;

    const button = (entry) => {
        shown.set(entry.id, entry);
        return {action: 'choice:' + entry.id, label: entry.label, selected: !!entry.on, look: entry.on ? 'selected' : 'choice'};
    };

    /**
     * The page one is on: as far along the way there as there still is one.
     *
     * @returns {Object} {title, entries, text, row}
     */
    const pageNow = () => {
        let page = {title: offer.title, entries: offer.entries, text: '', row: false};
        path.some((id, i) => {
            const entry = page.entries.find((one) => one.id === id);
            if (!entry || !entry.open) {
                path = path.slice(0, i);
                part = 0;
                return true;
            }
            page = {title: entry.label, entries: entry.open(), text: entry.text || '', row: !!entry.row};
            return false;
        });
        return page;
    };

    const layOut = () => {
        shown = new Map();
        if (!open) {
            const letgo = offer.entries.find((entry) => entry.id === 'letgo');
            return {choices: [{action: 'open', label: offer.title, look: 'primary'}].concat(letgo ? [button(letgo)] : [])};
        }
        const page = pageNow();
        const pages = Math.max(1, Math.ceil(page.entries.length / MOST));
        part = Math.min(part, pages - 1);
        const entries = page.entries.slice(part * MOST, (part + 1) * MOST).map(button);
        return {title: page.title, paragraphs: page.text ? [{text: page.text}] : [], columns: page.row ? 4 : 2, choices: entries,
            corner: {action: 'close', label: '×', look: 'secondary'}, buttons: [
                path.length ? {action: 'back', label: '← ' + offer.title, look: 'secondary'} : null,
                part > 0 ? {action: 'before', label: '‹', look: 'secondary'} : null,
                part < pages - 1 ? {action: 'after', label: '›', look: 'secondary'} : null].filter((one) => one)};
    };

    const draw = () => {
        offer = env.offer();
        if (offer && !offer.entries.length) {
            offer = null;
        }
        const next = offer ? layOut() : null;
        // Drawn anew only when it says something else: a button must not go from under the ray.
        const key = JSON.stringify([open, next]);
        if (key === drawn) {
            return;
        }
        drawn = key;
        [small, large].forEach((card) => {
            card.clearMeshes();
            card.group.visible = false;
        });
        if (next) {
            const card = open ? large : small;
            card.build(next);
            card.group.position.set(0, card.panelheight * card.px / 2 + FOOT, 0.002);
            card.group.visible = true;
        }
    };

    const press = (entry) => {
        if (entry.id === 'again') {
            env.again();
        } else if (entry.run) {
            entry.run();
        }
        if (entry.open) {
            path.push(entry.id);
            part = 0;
        }
    };
    const own = {
        open: () => {
            open = true;
            path = [];
            part = 0;
        },
        close: () => {
            open = false;
        },
        back: () => {
            path.pop();
            part = 0;
        },
        before: () => {
            part--;
        },
        after: () => {
            part++;
        },
    };

    return {
        object: group,

        getTargets: () => small.targets.concat(large.targets),

        /** @param {Object[]} objects What the rays point at: the button among them is lit up. */
        point: (objects) => [small, large].forEach((card) => card.point(objects)),

        /**
         * A controller's select.
         *
         * @param {Object} object What the ray hit.
         * @returns {boolean} Whether it was this board.
         */
        select(object) {
            const action = [small, large].map((card) => card.actionOf(object)).find((one) => one !== null);
            if (action === undefined) {
                return false;
            }
            const entry = action.startsWith('choice:') ? shown.get(action.slice('choice:'.length)) : null;
            if (entry) {
                press(entry);
            } else if (own[action]) {
                own[action]();
            }
            draw();
            return true;
        },

        /**
         * Each frame.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            wait -= Number(dt) || 0;
            if (wait <= 0) {
                wait = EVERY;
                draw();
            }
        },

        close: own.close,

        /** @returns {Object} {open, path, buttons: [{action, label, at: [x, y, z] in the world}]}, for tests. */
        state: () => ({open: open, path: path.slice(), buttons: small.targets.concat(large.targets)
            .filter((mesh) => mesh.userData.vrroomPanelAction !== 'panel').map((mesh) => {
                const action = mesh.userData.vrroomPanelAction;
                const entry = shown.get(action.replace(/^choice:/, ''));
                return {action: action, label: entry ? entry.label : '', at: mesh.getWorldPosition(new THREE.Vector3()).toArray()};
            })}),

        dispose() {
            [small, large].forEach((card) => card.clearMeshes());
            if (group.parent) {
                group.parent.remove(group);
            }
        },
    };
};
