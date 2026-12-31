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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Tools, lanes and canvases in the list view: a button for each tool that can be taken, for what each does with a thing, the words
 * of a lane one after the other without a clock, and the close-up of a canvas. Each records what the 3D room does.
 *
 * @module     vrroomruntime_builtin/listtools-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {createLaneRun, isRightHand, judge, lanesOf, struckSpec, toolSpec, worksOn} from 'vrroomruntime_builtin/toolrules';
import {plainText} from 'vrroomruntime_builtin/util';

const WORDS = {heading: 'listtools', take: 'pickup', putdown: 'toolputdown', left: 'toollefthand', right: 'toolrighthand',
    start: 'lanestart', pass: 'lanepass', open: 'canvasopen', hidden: 'toolhiddenthing'};

const buttonOf = (text, press) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline-primary btn-sm me-1 mb-1';
    button.textContent = text;
    button.addEventListener('click', press);
    return button;
};

/**
 * @param {HTMLElement} listview
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} env {graph, events(), record(event, scene) → its status, locked(id), showLocked(id), hidden(id), resets(),
 *     said(text), paintings (handwork.js createPaintings(), or null)}
 * @returns {Promise} {update()}
 */
export const buildListTools = (listview, scenes, env) => getStrings(Object.values(WORDS).map((key) => ({key: key,
    component: 'vrroomruntime_builtin'}))).then((texts) => {
    const words = Object.fromEntries(Object.keys(WORDS).map((key, i) => [key, texts[i]]));
    const called = (key, name) => words[key].replace('{$a}', plainText(name));
    const asked = askedBy(env.graph, scenes);
    const has = (event) => env.events().some((one) => one.verb === 'interacted' && one.id === event);
    const tell = (event, scene, always = false) => {
        if ((always || asked(event)) && env.record(event, scene) === 'locked') {
            env.showLocked(event);
        }
    };
    let rounds = env.resets();
    const items = (scene) => (Array.isArray(scene.interactables) ? scene.interactables : []);
    const rooms = scenes.map((scene) => ({scene: scene, canvases: items(scene).filter((item) => item.kind === 'canvas'),
        struck: items(scene).map(struckSpec).filter(Boolean), lanes: lanesOf(scene), made: ''}));
    const tools = scenes.flatMap((scene) => items(scene).map(toolSpec).filter(Boolean).map((spec) => ({spec: spec, scene: scene.id,
        held: false})));
    // A tool that stays in the hand goes along into the other rooms.
    const inRoom = (room) => tools.filter((tool) => !env.hidden(tool.spec.id) && (tool.scene === room.scene.id
        || (tool.spec.stays && has(`${tool.spec.id}-taken`))));

    const take = (tool) => {
        if (tool.held) {
            return true;
        }
        if (env.locked(tool.spec.id)) {
            env.showLocked(tool.spec.id);
            return false;
        }
        tool.held = true;
        tell(tool.spec.id, tool.scene);
        tell(`${tool.spec.id}-taken`, tool.scene);
        return true;
    };
    const begin = () => tools.forEach((tool) => {
        tool.held = tool.spec.begins && !env.hidden(tool.spec.id);
        if (tool.held) {
            tell(`${tool.spec.id}-taken`, tool.scene, tool.spec.stays && !has(`${tool.spec.id}-taken`));
        }
    });

    // Which tool, in which hand: a tool for either has a button for each where the side counts.
    const waysOf = (all, sided) => all.flatMap((tool) => (tool.spec.hand !== 'either' || !sided
        ? [{tool: tool, side: tool.spec.hand === 'either' ? 'right' : tool.spec.hand, name: tool.spec.name, alone: !sided}]
        : ['left', 'right'].map((side) => ({tool: tool, side: side, name: called(side, tool.spec.name), alone: false}))));

    const work = (room, thing, way) => {
        if (!take(way.tool)) {
            return;
        }
        const right = isRightHand(way.tool.spec, way.side, thing.side, way.alone);
        tell(`${thing.id}-${right ? 'hit' : 'wrong'}`, room.scene.id, right && thing.gone);
        if (right) {
            tell(`${thing.id}-hit-${way.side}`, room.scene.id);
            if (way.tool.spec.does === 'light') {
                ['lit', ...(thing.beams > 1 ? [`lit-by-${thing.beams}`] : [])]
                    .forEach((ending) => tell(`${thing.id}-${ending}`, room.scene.id));
            }
        }
        tell(`${way.tool.spec.id}-${right ? 'hit' : 'wrong'}`, way.tool.scene);
        env.said(right ? '✓' : '✗');
        update();
    };

    const section = document.createElement('section');
    section.className = 'vrroom-list-tools mb-3';
    section.dataset.region = 'vrroom-list-tools';
    const heading = document.createElement('h3');
    heading.className = 'h5';
    heading.textContent = words.heading;
    section.append(heading);

    // A lane: its word and its buttons stay where they are while the words change.
    const laneRow = (room, lane) => {
        const row = document.createElement('div');
        row.className = 'vrroom-list-lane card card-body p-2 mb-2';
        const word = document.createElement('p');
        word.className = 'h5 mb-2';
        word.setAttribute('role', 'status');
        const count = document.createElement('p');
        count.className = 'small mb-1';
        const buttons = document.createElement('div');
        row.append(count, word, buttons);
        const run = createLaneRun(lane, {random: Math.random, tell: (ending) => tell(`${lane.id}-${ending}`, room.scene.id)});
        let now = null;
        const nameOf = (thing) => plainText(thing.text || (items(room.scene).find((item) => item.id === thing.object) || {}).name
            || thing.object);
        const come = () => {
            now = run.send();
            const {n, of, right, take: wanted} = run.now();
            word.textContent = now ? nameOf(now) : '';
            count.textContent = `${plainText(lane.name)} ${of > 1 ? `${n}/${of} ` : ''}${right}/${wanted}`;
        };
        const start = () => {
            const first = buttonOf(called('start', lane.name), () => {
                run.start();
                come();
                play();
                buttons.querySelector('button').focus();
            });
            buttons.replaceChildren(first);
            word.textContent = '';
        };
        const answer = (how) => {
            if (run.answer(how) === 'done') {
                come();
                start();
                buttons.querySelector('button').focus();
                return;
            }
            come();
        };
        const play = () => {
            const strikers = inRoom(room).filter((tool) => ['strike', 'touch'].includes(tool.spec.does));
            buttons.replaceChildren(...waysOf(strikers, lane.things.some((thing) => thing.side)).map((way) => buttonOf(way.name,
                () => {
                    if (!now || !take(way.tool)) {
                        return;
                    }
                    const how = judge(way.tool.spec, way.side, now, way.alone);
                    tell(`${way.tool.spec.id}-${how}`, way.tool.scene);
                    answer(how);
                })), buttonOf(words.pass, () => {
                const fits = !now || !now.mark || strikers.some((tool) => !tool.spec.marks.length
                    || tool.spec.marks.includes(now.mark));
                answer(fits ? 'missed' : 'passed');
            }));
        };
        start();
        return row;
    };

    const drawRoom = (room) => {
        const mine = inRoom(room);
        const here = mine.filter((tool) => !tool.spec.stays).map((tool) => buttonOf(called(tool.held ? 'putdown' : 'take',
            tool.spec.name), () => {
            if (tool.held) {
                tool.held = false;
                tell(`${tool.spec.id}-put`, tool.scene);
            } else {
                take(tool);
            }
            update();
        }));
        const rows = room.struck.filter((thing) => !env.hidden(thing.id) && !(thing.gone && has(`${thing.id}-hit`)))
            .map((thing) => {
                const fit = waysOf(mine.filter((tool) => worksOn(tool.spec, thing)), !!thing.side);
                if (!fit.length) {
                    return null;
                }
                const row = document.createElement('div');
                const name = document.createElement('span');
                name.className = 'me-2';
                name.textContent = thing.unseen && !has(`${thing.id}-hit`) ? words.hidden : plainText(thing.name);
                row.append(name, ...fit.map((way) => {
                    const button = buttonOf(way.name, () => work(room, thing, way));
                    button.setAttribute('aria-label', `${way.name}: ${name.textContent}`);
                    return button;
                }));
                return row;
            }).filter(Boolean);
        room.tools.replaceChildren(...here, ...rows);
    };
    const keyOf = (room) => JSON.stringify([inRoom(room).map((tool) => [tool.spec.id, tool.held]), room.struck.map((thing) => [
        env.hidden(thing.id), has(`${thing.id}-hit`)])]);

    const update = () => {
        if (env.resets() !== rounds) {
            rounds = env.resets();
            begin();
        }
        rooms.forEach((room) => {
            const key = keyOf(room);
            if (key === room.made) {
                return;
            }
            room.made = key;
            // (A button that is made anew loses the keyboard: the one in its place takes it.)
            const at = Array.from(room.tools.querySelectorAll('button')).indexOf(document.activeElement);
            drawRoom(room);
            const buttons = room.tools.querySelectorAll('button');
            if (at >= 0 && buttons.length) {
                buttons[Math.min(at, buttons.length - 1)].focus();
            }
        });
    };

    rooms.forEach((room) => {
        const box = document.createElement('div');
        room.tools = document.createElement('div');
        if (scenes.length > 1 && (room.struck.length || room.lanes.length || room.canvases.length)) {
            const title = document.createElement('h4');
            title.className = 'h6';
            title.textContent = plainText(room.scene.name || '');
            box.append(title);
        }
        box.append(room.tools, ...room.lanes.map((lane) => laneRow(room, lane)), ...room.canvases.map((item) => buttonOf(
            called('open', item.name), () => {
                if (env.record(String(item.id), room.scene.id) === 'locked') {
                    env.showLocked(String(item.id));
                    return;
                }
                env.paintings.open(String(room.scene.id), item);
            })));
        section.append(box);
    });
    const meters = listview.querySelector('[data-region="vrroom-list-meters"]');
    if (meters) {
        meters.after(section);
    } else {
        listview.prepend(section);
    }
    begin();
    update();
    return {update: update};
});
