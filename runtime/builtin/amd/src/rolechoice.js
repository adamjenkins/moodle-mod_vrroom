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
 * The room's roles (shared state stage 3, DESIGN-shared-state "Stage 3 contract"): a small panel listing each role with
 * its prompt and a "Take this role" button, the held role marked, and a note when tasks of other roles are not shown.
 * The server decides: a claim it refuses (the role is full in the live room, or a task of the held role was worked on)
 * leaves the role as it was.
 *
 * @module     vrroomruntime_builtin/rolechoice
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * What the panel shows for the roles: one row each, the held ones marked, and whether any is held.
 *
 * Alone every role is held, yet none is taken: each can still be taken (its button, its spot), so the student's role is
 * set for when others join; only the role taken has no button.
 *
 * @param {Object[]} roles session getRoles(): [{id, name, prompt, held, claimed}]
 * @returns {Object} {rows: [{id, name, prompt, held, claimed, take}], anyheld}
 */
export const roleRows = (roles) => {
    const rows = (Array.isArray(roles) ? roles : []).map((r) => ({id: String(r.id), name: String(r.name || r.id),
        prompt: String(r.prompt || ''), held: !!r.held, claimed: !!r.claimed, take: !r.claimed}));
    return {rows, anyheld: rows.some((r) => r.held)};
};

/**
 * Create the roles panel in a container. Nothing is shown for a room without roles.
 *
 * @param {HTMLElement} container
 * @param {Function} take fn(roleid) → the record status
 * @param {Object} labels {heading, take, yours, alone, hidden, refused} (the caller may fill them in later)
 * @returns {Object} {element (the panel), update(roles, hiddentasks), destroy()}
 */
export const createRoleChoice = (container, take, labels) => {
    const box = document.createElement('section');
    box.className = 'vrroom-roles';
    box.dataset.region = 'vrroom-roles';
    box.hidden = true;
    const heading = document.createElement('h3');
    heading.className = 'vrroom-roles-heading';
    const list = document.createElement('ul');
    list.className = 'vrroom-roles-list list-unstyled mb-1';
    const note = document.createElement('p');
    note.className = 'vrroom-roles-note small mb-0';
    const said = document.createElement('p');
    said.className = 'vrroom-roles-said small mb-0';
    said.setAttribute('role', 'status');
    box.append(heading, list, note, said);
    if (container) {
        container.append(box);
    }
    let shown = '';
    return {
        element: box,
        update(roles, hiddentasks = 0) {
            const {rows} = roleRows(roles);
            box.hidden = rows.length === 0;
            heading.textContent = labels.heading;
            note.textContent = hiddentasks > 0 ? labels.hidden : '';
            const key = JSON.stringify([rows, labels.take, labels.yours]);
            if (key === shown) {
                return;
            }
            shown = key;
            list.replaceChildren(...rows.map((row) => {
                const item = document.createElement('li');
                item.className = 'vrroom-role' + (row.claimed ? ' vrroom-role-held' : '');
                const name = document.createElement('strong');
                name.textContent = row.name;
                item.append(name);
                if (row.prompt) {
                    const prompt = document.createElement('span');
                    prompt.className = 'vrroom-role-prompt d-block small';
                    prompt.textContent = row.prompt;
                    item.append(prompt);
                }
                if (row.claimed || row.held) {
                    // The role taken, or every role while working alone (labels.alone).
                    const yours = document.createElement('span');
                    yours.className = row.claimed ? 'badge bg-success' : 'badge bg-secondary';
                    yours.textContent = row.claimed ? labels.yours : labels.alone;
                    item.append(' ', yours);
                }
                if (row.take) {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'btn btn-sm btn-outline-primary ms-1';
                    button.textContent = labels.take;
                    button.setAttribute('aria-label', `${labels.take}: ${row.name}`);
                    button.addEventListener('click', () => {
                        const status = take(row.id);
                        said.textContent = status === 'refused' ? labels.refused : '';
                    });
                    item.append(button);
                }
                return item;
            }));
        },
        destroy() {
            box.remove();
        },
    };
};
