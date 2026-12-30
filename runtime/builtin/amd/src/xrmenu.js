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
 * The menu on the hand in a headset, where the page's buttons cannot be seen: how one moves, the tasks, the moves to dance, the
 * things one carries, the sound, the list view, the way out. It takes the place of the wrist's board (xr.js) while it is open.
 *
 * And the guide to the controllers: a picture and a few words for each stick and button. It stands before somebody who wears a
 * headset here for the first time until they close it; after that the menu has it.
 *
 * @module     vrroomruntime_builtin/xrmenu
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {XrCard} from 'vrroomruntime_builtin/xrcard';
import {PANEL} from 'vrroomruntime_builtin/xrtalk';
import {createStand} from 'vrroomruntime_builtin/xrbag';

/** The card on the hand: 26 cm wide, its letters as high in the view as a talk's at the length of a bent arm. */
const HAND = {metres: 0.26, width: 640, density: 2, bodylines: 10, choicelines: 2};

/** The guide: larger than a talk, for it stands there once. */
const GUIDE = Object.assign({}, PANEL, {metres: 1.25, choicelines: 3});

/** Where its foot is on the wrist (m), a little under the board's buttons. */
const FOOT = -0.1;

/** Seconds between two looks at what may have changed. */
const EVERY = 0.3;

/** Tasks, and moves, on one page. */
const TASKS = 6;
const MOVES = 12;

/** The colours of the guide's pictures: a controller's lines, its parts at rest, and the part that is meant. */
const INK = {line: '#495057', rest: '#ced4da', meant: '#0f6cbf'};

/** What stands before a task: done, open, not yet. */
const SIGNS = {completed: '✓ ', available: '○ ', locked: '– '};

/**
 * Draw a controller seen from above, a part of it lit up, and the ways its stick goes.
 *
 * @param {Object} what {hand ('left' or 'right'), part ('stick', 'press', 'trigger', 'grip', 'upper', 'lower' or ''), ways ('x',
 *     'y', 'xy' or '')}
 * @returns {Function} draw(ctx, x, y, width, height)
 */
export const pictureOf = (what) => (ctx, x, y, width, height) => {
    const side = what.hand === 'left' ? 1 : -1;
    const middle = x + height * 0.45;
    const colour = (...parts) => (parts.includes(what.part) ? INK.meant : INK.rest);
    const dot = (cx, cy, r, fill) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.stroke();
    };
    const box = (left, top, w, h, fill) => {
        ctx.fillStyle = fill;
        ctx.fillRect(left, top, w, h);
        ctx.strokeRect(left, top, w, h);
    };
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK.line;
    // The trigger in front, the button for the middle finger at the side, the handle, the head with the stick and two buttons.
    box(middle - 9, y, 18, 14, colour('trigger'));
    box(middle - 11, y + 40, 22, height - 42, '#ffffff');
    box(middle + (side > 0 ? 9 : -17), y + 46, 8, 18, colour('grip'));
    dot(middle, y + 28, 20, '#ffffff');
    dot(middle - side * 7, y + 27, 7, colour('stick', 'press'));
    dot(middle + side * 9, y + 21, 4, colour('upper'));
    dot(middle + side * 8, y + 33, 4, colour('lower'));
    // Beside it the stick again, large, with the ways it goes.
    const at = [x + width - 32, y + height / 2];
    if (what.part === 'stick' || what.part === 'press') {
        dot(at[0], at[1], what.part === 'press' ? 14 : 9, INK.meant);
    }
    const arrow = (dx, dy) => {
        ctx.beginPath();
        ctx.moveTo(at[0] + dx * 30, at[1] + dy * 30);
        ctx.lineTo(at[0] + dx * 17 + dy * 10, at[1] + dy * 17 + dx * 10);
        ctx.lineTo(at[0] + dx * 17 - dy * 10, at[1] + dy * 17 - dx * 10);
        ctx.closePath();
        ctx.fillStyle = INK.meant;
        ctx.fill();
    };
    const ways = what.ways || '';
    if (ways.includes('x')) {
        arrow(1, 0);
        arrow(-1, 0);
    }
    if (ways.includes('y')) {
        arrow(0, 1);
        arrow(0, -1);
    }
    if (what.part === 'press') {
        ctx.beginPath();
        ctx.arc(at[0], at[1], 22, 0, 2 * Math.PI);
        ctx.stroke();
    }
    ctx.restore();
};

/**
 * What the guide says: a line for each thing the controllers do here.
 *
 * @param {Object} now {hands (how many controllers), left (whether the only one is the left), moves (one can go somewhere: not
 *     in a 360° photo), flies (flying is allowed here)}
 * @returns {Object[]} [{key (a string of this plugin), what (pictureOf()'s)}]
 */
export const guideRows = (now) => {
    const both = now.hands !== 1;
    const hand = !both && now.left ? 'left' : 'right';
    const rows = both ? [
        {key: 'xrguideturn', what: {hand: 'left', part: 'stick', ways: 'x'}},
        now.moves && now.flies ? {key: 'xrguiderise', what: {hand: 'left', part: 'stick', ways: 'y'}} : null,
        now.moves ? {key: 'xrguidego', what: {hand: 'right', part: 'stick', ways: 'xy'}} : null,
    ] : [
        {key: 'xrguideoneturn', what: {hand: hand, part: 'stick', ways: 'x'}},
        now.moves ? {key: 'xrguideonego', what: {hand: hand, part: 'stick', ways: 'y'}} : null,
    ];
    return rows.concat([
        now.moves ? {key: 'xrguidefaster', what: {hand: hand, part: 'press'}} : null,
        now.moves && now.flies ? {key: 'xrguidefly', what: {hand: hand, part: 'upper'}} : null,
        {key: now.moves ? 'xrguidetrigger' : 'xrguidetriggeronly', what: {hand: hand, part: 'trigger'}},
        now.moves ? {key: 'xrguidegrip', what: {hand: hand, part: 'grip'}} : null,
        both ? {key: 'xrguidemenu', what: {hand: 'left', part: ''}} : null,
        {key: 'xrguideleave', what: {hand: hand, part: 'lower'}},
    ]).filter((row) => row);
};

/** @var {string[]} The words of the menu and the guide, all of vrroomruntime_builtin. */
export const WORDS = ['xrmenu', 'xrguidetitle', 'guidedone', 'previewtasks', 'dance', 'dancestop', 'backtostart', 'soundmute',
    'switchtolist', 'exitxr', 'takemethere', 'gethint', 'movewalk', 'moverun', 'movefly', 'movenoclip', 'xrguideturn',
    'xrguiderise', 'xrguidego', 'xrguideoneturn', 'xrguideonego', 'xrguidefaster', 'xrguidefly', 'xrguidetrigger',
    'xrguidetriggeronly', 'xrguidegrip', 'xrguidemenu', 'xrguideleave', 'actionbar'];

/** What a pace is called. */
const PACES = {walk: 'movewalk', run: 'moverun', fly: 'movefly', noclip: 'movenoclip'};

/**
 * Create the hand's menu of an XR session.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {hand: Object3D of the wrist (xr.js createWristPanel()), parent: Object3D the guide stands in, camera,
 *     floor(), taken() → what else is open in the room (xrbag.js placeBag()), clear(from, to), words: the WORDS by key,
 *     onOpen(open) (the board makes room), controls() → guideRows()'s now, paces() → [pace] allowed here, pace(), choosePace(pace),
 *     tasks() → [{id, title, status, hint (one may be asked for), hints: [text]}], mayGo(id) → whether one can be taken there,
 *     takeThere(id),
 *     actions() → what one can do here by a button (actionbar.js show()), act(kind, id, choice),
 *     askHint(id) → a promise, bag() → what the button of the things carried says, or '', openBag(), muted(), mute(on),
 *     mayDance(), moves() → a promise of {moves: [{name, label}], note}, dance(name) → a promise of why not, or '',
 *     dancing(), stopDance(),
 *     mic() → {label, on} or null (no live room), toggleMic(), home() or null, list(), exit(), seen() (the guide was closed)}
 * @returns {Object} {open(), close(), isOpen(), showGuide(), where() (the guide's, for a card beside it), refresh(), getTargets(),
 *     point(objects), select(object), update(dt), state(), dispose()}
 */
export const createXrMenu = (THREE, env) => {
    const {words} = env;
    const card = new XrCard(THREE, HAND);
    card.group.name = 'vrroom-xr-menu';
    card.group.visible = false;
    env.hand.add(card.group);
    const guide = new XrCard(THREE, GUIDE);
    guide.group.name = 'vrroom-xr-guide';
    guide.group.visible = false;
    env.parent.add(guide.group);
    const stand = createStand(THREE, env, guide);
    let guiding = false;
    // What the hand shows: '' (nothing), 'menu', 'tasks', 'task', 'actions', 'dance' or 'controls'; of which task, which page of a
    // list.
    let shown = '';
    let task = '';
    // Whether one can be taken to that task: worked out as it opens, as it measures things of the room.
    let reachable = false;
    let page = 0;
    let offered = {moves: [], note: ''};
    // What the buttons of the page of actions do, as they were drawn.
    let deeds = [];
    let drawn = '';
    let told = '';
    let wait = 0;

    const button = (action, label, selected = false) => ({action: 'choice:' + action, label: label, selected: selected,
        look: selected ? 'selected' : 'choice'});
    const titleOf = (one) => (SIGNS[one.status] || '') + one.title;
    const guideCard = (closed) => ({
        title: words.xrguidetitle,
        rows: guideRows(env.controls()).map((row) => ({text: words[row.key], draw: pictureOf(row.what)})),
        buttons: closed,
    });
    // What one can do here: with several things, each says which.
    const actionsOf = () => {
        const groups = typeof env.actions === 'function' ? env.actions() : [];
        return groups.flatMap((group) => group.choices.map((choice) => ({kind: group.kind, id: group.id, choice: choice.id,
            on: choice.on === true, label: groups.length > 1 && group.name ? `${group.name}: ${choice.name}` : choice.name})));
    };
    // A long list goes page by page.
    const paged = (list, most) => {
        page = Math.max(0, Math.min(page, Math.ceil(list.length / most) - 1));
        const last = (page + 1) * most >= list.length;
        return {part: list.slice(page * most, (page + 1) * most), buttons: [
            page > 0 ? {action: 'before', label: '‹', look: 'secondary'} : null,
            last ? null : {action: 'after', label: '›', look: 'secondary'}].filter((one) => one)};
    };

    const cards = {
        menu: () => {
            const mic = env.mic();
            const bag = env.bag();
            const paces = env.paces();
            return {
                title: words.xrmenu,
                columns: 2,
                choices: [
                    // How one goes now, as on the page's button: a press goes on to the next way. Where there is one only,
                    // there is nothing to choose.
                    paces.length > 1 ? button('pace', words[PACES[env.pace()]], env.pace() !== 'walk') : null,
                    env.tasks().length ? button('tasks', words.previewtasks) : null,
                    actionsOf().length ? button('actions', words.actionbar) : null,
                    bag ? button('bag', bag) : null,
                    env.mayDance() && env.dancing() ? button('stopdance', words.dancestop, true) : null,
                    env.mayDance() && !env.dancing() ? button('dance', words.dance) : null,
                    mic ? button('mic', mic.label, mic.on) : null,
                    button('sound', words.soundmute, env.muted()),
                    env.home ? button('home', words.backtostart) : null,
                    button('controls', words.xrguidetitle),
                    button('list', words.switchtolist),
                    button('exit', words.exitxr),
                ].filter((one) => one),
            };
        },
        tasks: () => {
            const {part, buttons} = paged(env.tasks(), TASKS);
            return {title: words.previewtasks, choices: part.map((one) => button('task:' + one.id, titleOf(one))),
                buttons: buttons};
        },
        task: () => {
            const one = env.tasks().find((each) => each.id === task);
            if (!one) {
                shown = 'tasks';
                return cards.tasks();
            }
            return {title: titleOf(one), paragraphs: one.hints.map((text) => ({text: text, style: 'aside'})),
                choices: [reachable ? button('there', words.takemethere) : null, one.hint ? button('hint', words.gethint) : null]
                    .filter((each) => each)};
        },
        actions: () => {
            deeds = actionsOf();
            if (!deeds.length) {
                // One has gone away from it.
                shown = 'menu';
                return cards.menu();
            }
            const {part, buttons} = paged(deeds, MOVES);
            return {title: words.actionbar, columns: 2, choices: part.map((one) => button('do:' + deeds.indexOf(one), one.label,
                one.on)), buttons: buttons};
        },
        dance: () => {
            const {part, buttons} = paged(offered.moves, MOVES);
            return {title: words.dance, paragraphs: [{text: offered.note, style: 'note'}], columns: 2,
                choices: part.map((move) => button('move:' + move.name, move.label)), buttons: buttons};
        },
        controls: () => guideCard([]),
    };

    const draw = () => {
        const next = cards[shown]();
        next.corner = {action: 'close', label: '×', look: 'secondary'};
        if (shown !== 'menu') {
            next.buttons = [{action: 'back', label: '← ' + words.xrmenu, look: 'secondary'}].concat(next.buttons || []);
        }
        // Drawn anew only when it says something else: a button must not go from under the ray.
        const key = JSON.stringify([shown, next]);
        if (key === drawn) {
            return;
        }
        drawn = key;
        card.clearMeshes();
        card.build(next);
        card.group.position.set(0, card.panelheight * card.px / 2 + FOOT, 0.002);
        card.group.visible = true;
    };

    const show = (what) => {
        const was = shown;
        shown = what;
        page = 0;
        drawn = '';
        if (!what) {
            card.clearMeshes();
            card.group.visible = false;
        } else {
            draw();
        }
        if (!!was !== !!what) {
            env.onOpen(!!what);
        }
    };

    const offerMoves = () => {
        // The page at once: the first time the moves take a while to load.
        offered = {moves: [], note: ''};
        show('dance');
        return env.moves().then((found) => {
            offered = found;
            if (shown === 'dance') {
                draw();
            }
            return undefined;
        });
    };

    // What closes the menu: one wants to see what comes of it.
    const leaving = {
        bag: () => env.openBag(),
        home: () => env.home(),
        list: () => env.list(),
        exit: () => env.exit(),
        there: () => env.takeThere(task),
    };
    const staying = {
        tasks: () => show('tasks'),
        actions: () => show('actions'),
        'do': (i) => {
            const one = deeds[Number(i)];
            if (one) {
                env.act(one.kind, one.id, one.choice);
            }
        },
        controls: () => show('controls'),
        dance: () => offerMoves(),
        stopdance: () => env.stopDance(),
        sound: () => env.mute(!env.muted()),
        mic: () => env.toggleMic(),
        hint: () => env.askHint(task).then(() => api.refresh()),
        pace: () => {
            const paces = env.paces();
            env.choosePace(paces[(paces.indexOf(env.pace()) + 1) % paces.length]);
        },
        task: (id) => {
            task = id;
            reachable = env.mayGo(id);
            show('task');
        },
        move: (name) => env.dance(name).then((why) => {
            if (!why) {
                show('');
            } else if (shown === 'dance') {
                offered = {moves: offered.moves, note: why};
                draw();
            }
            return undefined;
        }),
    };

    const act = (action) => {
        if (action === 'close') {
            show('');
        } else if (action === 'back') {
            show(shown === 'task' ? 'tasks' : 'menu');
        } else if (action === 'before' || action === 'after') {
            page += action === 'after' ? 1 : -1;
            draw();
        } else if (action.startsWith('choice:')) {
            const [, name, ...of] = action.split(':');
            if (leaving[name]) {
                show('');
                leaving[name]();
            } else {
                staying[name](of.join(':'));
                api.refresh();
            }
        }
    };

    /** Draw the guide, again when a controller has come or gone, or one flies here now. */
    const tell = () => {
        const next = guideCard([{action: 'done', label: words.guidedone, look: 'primary'}]);
        const key = JSON.stringify(next);
        if (key !== told) {
            told = key;
            guide.clearMeshes();
            guide.build(next);
            guide.group.visible = true;
            stand.again();
        }
        stand.look();
    };

    const api = {
        open: () => show('menu'),
        close: () => show(''),
        isOpen: () => !!shown,

        /** The guide, before the visitor in the room. */
        showGuide() {
            guiding = true;
            told = '';
            tell();
        },

        where: () => (guiding ? stand.where() : null),

        /** What it shows may have changed. */
        refresh() {
            if (shown) {
                draw();
            }
        },

        getTargets: () => (shown ? card.targets : []).concat(guiding ? guide.targets : []),

        /** @param {Object[]} objects What the rays point at: the button among them is lit up. */
        point(objects) {
            card.point(objects);
            guide.point(objects);
        },

        /**
         * A controller's select.
         *
         * @param {Object} object What the ray hit.
         * @returns {boolean} Whether it was the menu or the guide.
         */
        select(object) {
            const answer = guiding ? guide.actionOf(object) : null;
            if (answer !== null) {
                if (answer === 'done') {
                    guiding = false;
                    guide.clearMeshes();
                    guide.group.visible = false;
                    env.seen();
                }
                return true;
            }
            const action = shown ? card.actionOf(object) : null;
            if (action !== null) {
                act(action);
            }
            return action !== null;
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
                api.refresh();
                if (guiding) {
                    tell();
                }
            }
        },

        /** @returns {Object} {shown, guide, buttons: [{action, at: [x, y, z] in the world}]}, for tests. */
        state: () => ({shown: shown, guide: guiding, buttons: api.getTargets().map((mesh) => ({
            action: mesh.userData.vrroomPanelAction, at: mesh.getWorldPosition(new THREE.Vector3()).toArray()}))}),

        dispose() {
            [card, guide].forEach((one) => {
                one.clearMeshes();
                if (one.group.parent) {
                    one.group.parent.remove(one.group);
                }
            });
            shown = '';
            guiding = false;
        },
    };
    return api;
};
