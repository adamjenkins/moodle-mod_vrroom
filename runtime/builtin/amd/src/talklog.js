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
 * A free talk with a character as a chat, in the speech bubble (characters.js): what the student said and what the character
 * said, in order, each with who says it. The character's newest line is the bubble's own line element, which goes back to its
 * place when the talk ends. The newest stands in sight, unless the student has scrolled up to read.
 *
 * @module     vrroomruntime_builtin/talklog
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The most (px) the talk takes of the bubble: about three turns. */
export const LOG_MOST = 340;
/** @var {number} The least (px): a line can be read. */
export const LOG_LEAST = 72;
/** @var {number} How much of the room's height the whole bubble takes at most. */
const BUBBLE_SHARE = 0.8;
/** @var {Object} The same on a small stage (a phone), where the bubble would hide the face: the last two lines are in sight. */
const SMALL = Object.freeze({most: 140, least: 92, share: 0.5});
/** @var {number} A stage narrower than this (px) is small, */
const NARROW = 576;
/** @var {number} and one lower than this. */
const LOW = 480;
/** @var {number} This near to the end (px) the student follows the talk. */
const AT_END = 24;

/**
 * Whether a stage is small: a phone's, upright or on its side.
 *
 * @param {Object} stage {width, height} px
 * @returns {boolean}
 */
export const isSmall = (stage) => stage.width < NARROW || stage.height < LOW;

/**
 * How tall the talk may be, so that the bubble around it stays in bounds and the talk scrolls, not the bubble.
 *
 * @param {number} room The height (px) of the room the bubble stands in.
 * @param {number} rest The height (px) of everything else in the bubble.
 * @param {number|null} [most] The height (px) the bubble is held to, or null.
 * @param {boolean} [small] Whether the stage is small (isSmall()).
 * @returns {number} px
 */
export const logHeight = (room, rest, most = null, small = false) => {
    const bounds = small ? SMALL : {most: LOG_MOST, least: LOG_LEAST, share: BUBBLE_SHARE};
    const bubble = Math.min(room * bounds.share, most === null ? Infinity : most);
    return Math.max(bounds.least, Math.min(bounds.most, Math.floor(bubble - rest)));
};

/**
 * The chat of a bubble.
 *
 * @param {HTMLElement} line The element of the character's newest line.
 * @returns {Object} {element, words {you}, theirs(name, passing), mine(said, follow) → {remove()}, replace(), keep() (the
 *     newest in sight, once it is written), end(), size(), fit(height)}
 */
export const createTalkLog = (line) => {
    const element = document.createElement('div');
    element.className = 'vrroom-npc-log d-none';
    element.dataset.region = 'vrroom-npc-log';
    element.setAttribute('role', 'log');
    // The room's live region says each line, with who says it: not twice. The keyboard scrolls it.
    element.setAttribute('aria-live', 'off');
    element.setAttribute('tabindex', '0');
    const words = {you: ''};
    let entries = [];
    // The entry that holds the newest line, and whether the next line takes its place.
    let newest = null;
    let passing = false;
    // Whether the student follows the talk, and where it was scrolled to last by itself.
    let follows = true;
    let put = 0;

    const keep = () => {
        const last = entries[entries.length - 1];
        if (!follows || !last) {
            return;
        }
        // A line taller than the box is read from its beginning.
        element.scrollTop = Math.max(0, Math.min(element.scrollHeight - element.clientHeight, last.offsetTop));
        put = element.scrollTop;
    };
    element.addEventListener('scroll', () => {
        if (Math.abs(element.scrollTop - put) > 1) {
            follows = element.scrollHeight - element.clientHeight - element.scrollTop <= AT_END;
        }
    });

    const add = (who, side, said) => {
        const entry = document.createElement('div');
        entry.className = 'vrroom-npc-entry vrroom-npc-' + side;
        const name = document.createElement('strong');
        name.className = 'vrroom-npc-who';
        name.textContent = who;
        entry.append(name, said);
        element.append(entry);
        entries.push(entry);
        element.classList.remove('d-none');
        return entry;
    };

    const remove = (entry) => {
        entries = entries.filter((one) => one !== entry);
        entry.remove();
    };

    return {
        element: element,
        words: words,
        /**
         * The character says something: the line element stands at the end of the talk, for the caller to write in.
         *
         * @param {string} name Who.
         * @param {boolean} [passes] The next line takes this one's place.
         */
        theirs(name, passes = false) {
            if (!passing || entries[entries.length - 1] !== newest) {
                if (newest) {
                    const said = line.cloneNode(true);
                    said.classList.remove('vrroom-npc-text');
                    newest.append(said);
                }
                newest = add(name, 'theirs', line);
            }
            passing = passes;
        },
        /**
         * The student says something.
         *
         * @param {string} said
         * @param {boolean} follow Whether to go to it, wherever they were reading.
         * @returns {Object} {remove()}: it was not said after all
         */
        mine(said, follow) {
            const text = document.createElement('p');
            text.textContent = said;
            const entry = add(words.you, 'mine', text);
            follows = follows || follow;
            keep();
            return {remove: () => remove(entry)};
        },
        /** The next line takes the place of the one that stands there. */
        replace() {
            passing = true;
        },
        keep: keep,
        /**
         * How tall it may be.
         *
         * @param {number} height px
         */
        fit(height) {
            const most = height + 'px';
            if (element.style.maxHeight !== most) {
                element.style.maxHeight = most;
                keep();
            }
        },
        /** The talk is over, or another begins: empty, the line element in its own place after it. */
        end() {
            if (!entries.length) {
                return;
            }
            element.after(line);
            element.replaceChildren();
            element.classList.add('d-none');
            entries = [];
            newest = null;
            passing = false;
            follows = true;
            put = 0;
        },
        size: () => entries.length,
    };
};
