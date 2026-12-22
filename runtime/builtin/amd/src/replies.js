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
 * The replies of an open conversation as its conditions change (a task done while the bubble is open): the 3D bubble's
 * (characters.js) and the list view's (listview.js). A reply that may be given now appears, one that may not any more
 * goes; the others stay the same buttons, so the focus stays where it is and nothing being typed is lost.
 *
 * @module     vrroomruntime_builtin/replies
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * What tells one reply's button from another's: its words and the item it shows.
 *
 * @param {Object} turn A turn of the conversation (characters.js scriptedSource()).
 * @param {number} index The reply's place in it.
 * @returns {string}
 */
export const replyKey = (turn, index) => turn.replies[index] + '\n' + (Array.isArray(turn.shows) ? turn.shows[index] : '');

/**
 * Make a group's buttons those of a turn, keeping the ones that stay.
 *
 * @param {HTMLElement} group What holds the reply buttons, and nothing else.
 * @param {Object} turn {replies, shows}
 * @param {Object} how {make(turn, index) → a button with its replyKey() in dataset.reply, label(button, turn, index) (it has
 *     this place now), home (what takes the focus when a reply that had it goes and none is left)}
 * @returns {Object} {added: [text], gone: [text]}
 */
export const syncReplies = (group, turn, how) => {
    const had = Array.from(group.querySelectorAll('button'));
    // The replies keep the line's own order, so a button that stays never has to be moved (which would take its focus).
    let from = 0;
    const kept = turn.replies.map((text, index) => {
        const at = had.findIndex((button, i) => i >= from && button.dataset.reply === replyKey(turn, index));
        from = at < 0 ? from : at + 1;
        return at < 0 ? null : had[at];
    });
    const gone = had.filter((button) => !kept.includes(button));
    const focused = gone.includes(document.activeElement);
    gone.forEach((button) => button.remove());
    const added = [];
    let next = null;
    for (let index = kept.length - 1; index >= 0; index--) {
        const button = kept[index] || how.make(turn, index);
        if (kept[index]) {
            how.label(button, turn, index);
        } else {
            group.insertBefore(button, next);
            added.unshift(turn.replies[index]);
        }
        next = button;
    }
    if (focused && (next || how.home)) {
        (next || how.home).focus({preventScroll: true});
    }
    return {added: added, gone: gone.map((button) => button.dataset.reply.split('\n')[0])};
};

/**
 * Bring an open conversation's replies up to date, when its conditions have changed them.
 *
 * @param {Object|null} source The conversation (characters.js scriptedSource(), places.js withDirections()).
 * @param {HTMLElement} group As syncReplies().
 * @param {Object} how As syncReplies(), with say({added, gone}): the news, for screen readers.
 */
export const refreshReplies = (source, group, how) => {
    const turn = source && typeof source.refresh === 'function' ? source.refresh() : null;
    if (turn) {
        how.say(syncReplies(group, turn, how));
    }
};
