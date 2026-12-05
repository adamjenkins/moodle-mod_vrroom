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
 * The group talk panel (0.2.6): while a visitor is in the group talk at an orb, the orb's label, the members' names
 * (each with a speaking dot, a teacher marked "Teacher") and Leave, in the room's lower left corner. A join or a leave
 * highlights it for HIGHLIGHT_MS with "Ms Tanaka joined", also said by a polite live region. Names are set with
 * textContent, never as markup.
 *
 * @module     vrroomruntime_builtin/grouppanel
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How long a join or leave is highlighted (ms). */
export const HIGHLIGHT_MS = 3000;

/**
 * The panel's lines, in order: myself first, then the others by name.
 *
 * @param {Object[]} members [{peerid, name, teacher, speaking, self}]
 * @returns {Object[]} The same, sorted.
 */
export const panelLines = (members) => members.slice().sort((a, b) => {
    if (!!a.self !== !!b.self) {
        return a.self ? -1 : 1;
    }
    return String(a.name).localeCompare(String(b.name));
});

/**
 * Make an element.
 *
 * @param {string} tag Tag.
 * @param {string} className Classes.
 * @param {string} [text] Plain text.
 * @returns {HTMLElement}
 */
const make = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) {
        el.textContent = text;
    }
    return el;
};

/**
 * The group talk panel.
 *
 * @param {HTMLElement} stage The room's stage.
 * @param {Object} options {str(key, a), onLeave()}
 * @returns {Object} {show(state), hide(), isOpen(), highlight(text), lines(), dispose()}
 */
export const createGroupPanel = (stage, options) => {
    const str = options.str;
    const live = make('div', 'visually-hidden');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
    stage.appendChild(live);
    let panel = null;
    let shown = [];
    let timer = null;

    const build = () => {
        panel = make('section', 'vrroom-group-panel');
        panel.setAttribute('aria-label', str('grouppanellabel'));
        const head = make('div', 'vrroom-group-panel-head');
        head.appendChild(make('span', 'vrroom-group-panel-swatch'));
        head.appendChild(make('span', 'vrroom-group-panel-title'));
        panel.appendChild(head);
        panel.appendChild(make('ul', 'vrroom-group-panel-list list-unstyled mb-1'));
        panel.appendChild(make('div', 'vrroom-group-panel-note small'));
        const leave = make('button', 'btn btn-outline-light btn-sm', str('orbleave'));
        leave.type = 'button';
        leave.addEventListener('click', () => options.onLeave());
        panel.appendChild(leave);
        stage.appendChild(panel);
    };

    return {
        /**
         * Show the panel, or bring it up to date.
         *
         * @param {Object} state {label, colour, members: [{peerid, name, teacher, speaking, self}]}
         */
        show(state) {
            if (!panel) {
                build();
            }
            panel.querySelector('.vrroom-group-panel-title').textContent = str('grouppaneltitle', state.label);
            panel.querySelector('.vrroom-group-panel-swatch').style.background = state.colour;
            const list = panel.querySelector('.vrroom-group-panel-list');
            shown = panelLines(state.members);
            list.textContent = '';
            shown.forEach((member) => {
                const line = make('li', 'vrroom-group-panel-member');
                const dot = make('span', 'vrroom-group-panel-dot' + (member.speaking ? ' is-speaking' : ''));
                dot.setAttribute('aria-hidden', 'true');
                line.appendChild(dot);
                line.appendChild(make('span', '', member.self ? str('groupyou', member.name) : member.name));
                if (member.teacher) {
                    line.appendChild(make('span', 'badge bg-light text-dark ms-1', str('groupteacher')));
                }
                if (member.speaking) {
                    line.appendChild(make('span', 'visually-hidden', str('groupspeaking')));
                }
                list.appendChild(line);
            });
        },

        /**
         * Hide the panel.
         */
        hide() {
            if (panel) {
                panel.remove();
                panel = null;
            }
            shown = [];
            window.clearTimeout(timer);
        },

        isOpen: () => !!panel,

        /**
         * A join or leave: the panel lights up for HIGHLIGHT_MS with the news, and screen readers hear it.
         *
         * @param {string} text "Ms Tanaka joined".
         */
        highlight(text) {
            live.textContent = '';
            window.setTimeout(() => {
                live.textContent = text;
            }, 50);
            if (!panel) {
                return;
            }
            panel.classList.add('is-news');
            panel.querySelector('.vrroom-group-panel-note').textContent = text;
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                if (panel) {
                    panel.classList.remove('is-news');
                    panel.querySelector('.vrroom-group-panel-note').textContent = '';
                }
            }, HIGHLIGHT_MS);
        },

        /**
         * The lines shown (browser tests).
         *
         * @returns {Object[]}
         */
        lines: () => shown.slice(),

        /**
         * Remove it.
         */
        dispose() {
            this.hide();
            live.remove();
        },
    };
};
