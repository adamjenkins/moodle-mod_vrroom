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
 * The bar of a guided tour (tour.js) at the foot of the room: where one is in it, Pause or Go on, Follow or back on when one
 * walks by oneself, and the way out.
 *
 * @module     vrroomruntime_builtin/tourbar
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Which buttons the bar has now. One who must stay with the guide has the room's own Exit for a way out, and the bar's only
 * when the guide can get no further.
 *
 * In a live room whoever has the tour of the group moves it on and ends it for all; one who has left it may come back.
 *
 * @param {Object} state tour.js state for the bar {along, paused, aboard, stuck, follows, leads, left,
 *     goes (the guide is on her way)}, or after a tour whose finish waits for an answer {owes, asks (it can be answered now)}
 * @returns {string[]} Of 'pause', 'goon', 'next', 'follow', 'leave', 'end', 'answer', 'close'
 */
export const barButtons = (state) => {
    if (typeof state.owes === 'string') {
        return (state.asks ? ['answer'] : []).concat('close');
    }
    if (state.left) {
        return ['follow'];
    }
    const first = state.paused ? 'goon' : 'pause';
    if (state.leads) {
        // On the way there is no line to leave yet.
        return [first].concat(state.goes ? [] : ['next'], state.follows ? [] : ['follow'], 'end');
    }
    return [first].concat(state.aboard || state.follows || (state.along === 'stay' && state.paused) ? [] : ['follow'])
        .concat(state.along !== 'stay' || state.stuck ? ['leave'] : []);
};

/**
 * The bar.
 *
 * @param {Object} env {stage (the element it goes in), words() → {bar, stop ({n}, {of}), pause, goon, next, follow ({name}),
 *     leave, end, answers ({have}, {of}), owes ({task}), answer, close}, press(button), announce(text)}
 * @returns {Object} {show(state or null), dispose()}
 */
export const createTourBar = (env) => {
    const bar = document.createElement('div');
    bar.className = 'vrroom-carrybar vrroom-tourbar d-none';
    bar.dataset.region = 'vrroom-tourbar';
    bar.setAttribute('role', 'toolbar');
    const dots = document.createElement('span');
    dots.className = 'vrroom-tourbar-dots';
    dots.setAttribute('role', 'img');
    bar.appendChild(dots);
    // How many of the group have answered, for whoever has the tour: a number, no names.
    const answers = document.createElement('span');
    answers.className = 'vrroom-tourbar-answers d-none';
    bar.appendChild(answers);
    // What the finish still waits for, by the task's name.
    const owes = document.createElement('span');
    owes.className = 'vrroom-tourbar-owes d-none';
    bar.appendChild(owes);
    const buttons = {};
    ['pause', 'goon', 'next', 'follow', 'leave', 'end', 'answer', 'close'].forEach((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-light vrroom-tourbar-btn d-none';
        button.dataset.tour = name;
        button.addEventListener('click', () => env.press(name));
        bar.appendChild(button);
        buttons[name] = button;
    });
    if (env.stage) {
        env.stage.appendChild(bar);
    }
    let at = '';
    return {
        show(state) {
            bar.classList.toggle('d-none', !state);
            if (!state) {
                at = '';
                return;
            }
            const words = env.words();
            const place = words.stop.replace('{n}', () => state.stop + 1).replace('{of}', () => state.of);
            const waiting = typeof state.owes === 'string';
            const line = waiting ? words.owes.replace('{task}', () => state.owes || place) : '';
            bar.setAttribute('aria-label', words.bar);
            owes.textContent = line;
            owes.classList.toggle('d-none', !waiting);
            dots.classList.toggle('d-none', waiting);
            dots.setAttribute('aria-label', place);
            dots.replaceChildren(...Array.from({length: state.of}, (one, i) => {
                const dot = document.createElement('span');
                dot.className = 'vrroom-tourbar-dot' + (i < state.stop ? ' vrroom-tourbar-done' : '')
                    + (i === state.stop ? ' vrroom-tourbar-now' : '');
                return dot;
            }));
            answers.classList.toggle('d-none', !state.waits);
            if (state.waits) {
                answers.textContent = state.waits.join('/');
                answers.setAttribute('aria-label', words.answers.replace('{have}', () => state.waits[0])
                    .replace('{of}', () => state.waits[1]));
                answers.setAttribute('role', 'img');
            }
            const now = barButtons(state);
            const had = Object.keys(buttons).find((name) => buttons[name] === document.activeElement);
            Object.keys(buttons).forEach((name) => {
                buttons[name].textContent = (words[name] || '').replace('{name}', () => state.name);
                buttons[name].classList.toggle('d-none', !now.includes(name));
            });
            if (had && !now.includes(had)) {
                // Pause and Go on take each other's place.
                buttons[now[0]].focus({preventScroll: true});
            }
            if ((line || place) !== at) {
                at = line || place;
                env.announce(at);
            }
        },
        dispose: () => bar.remove(),
    };
};
