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
 * Scripted characters in the built-in viewer: people a teacher places in a room, who idle, turn to a visitor
 * and say their lines in a speech bubble.
 *
 * A scene's characters ({id, name, look: {costume} | {avatar}, place: {position, yaw} | {spot}, dialogue:
 * {start, lines: {id: {text, gesture?, replies?}}}}; scene_validator) are avatars with nobody driving them (VR
 * Avatar's live/avatarmodel-lazy in 'npc' mode, loaded only when a room has characters). Each stands at its place,
 * or at a spot of the room by name ('roleplay:<spot>:<a|b>' or 'seat:<name>', sitting there), idles out of step
 * with the others, and turns its head and then, after a moment, its body to a visitor who comes within NEAR.
 *
 * Talking: a click or tap on a character, or Enter while one is looked at or within TALK, opens its speech bubble (a click
 * from further off than EARSHOT walks the visitor up first; where no walk goes, the page says it is too far)
 * by its head: its line (plain text, wrapping), a gesture, and up to four replies as buttons (also keys 1-4),
 * each leading to another line or an ending. The bubble is a dialog for screen readers and each line is
 * announced; Escape, the close button or walking more than AWAY metres away closes it. Opening it records
 * 'interacted' on the character's id (a "talk to" task); an ending records 'interacted' on
 * '<character id>-<ending>' (a "reach this ending" task). A dialogue is private to the visitor having it.
 *
 * The dialogue comes from a source with start() / choose(index) (DialogueSource): the scripted one here. A character
 * a character brain runs (its launch data carries brain: {name, module, config}) talks freely instead (freetalk.js):
 * the bubble shows the talk as a chat (talklog.js), a text box (and a microphone when the brain can listen: talkmic.js), a
 * progress bar and "Thinking..." while it waits;
 * any failure of the brain gives the scripted dialogue. The goal or effort ending of such a conversation is
 * recorded by the server; the bubble only asks for the attempt's state afterwards (env.brainEnded()).
 *
 * Routines: stand (at its place), sit (on its seat), or patrol: walk between two to six points of the room on the
 * walker's paths (round the furniture), at walking pace, pausing `pause` seconds at each. A patrolling character
 * stops while someone talks to it or stands just in front of it, waits for a person in its way and steps aside after
 * YIELD_AFTER seconds. In a live room one browser drives the patrols (the lowest peer id in the room, as for the cat)
 * and sends where each patroller is with its poses ("actors1", key 'np<index>'); the others glide to it. When the
 * driver leaves, the next one carries on from where each patroller is shown. A late joiner sees patrollers at their
 * places until the driver's next pose (at most a second), then where they are. Standing and sitting characters are
 * the same in every browser without sending anything.
 *
 * What is done at a round's points, who gives way to whom, silent people and lines in passing: rounds.js. With reduced motion
 * somebody on a round stands at their own place; in a live room, where the round goes on for the others, they show at the
 * point they are at or on the way to (showCalm()). Out of sight (env.sees()) nobody on a round is drawn; alone in a room they
 * are moved on a few times a second.
 *
 * One state for everyone (0.2.6, "world1"): in a live room that shares a world (env.shared() true), the driving
 * browser decides whom each standing or sitting character faces: the person talking to it (the first to start), else
 * the nearest within NEAR, else nobody, and sends it with the gesture of its last line (live/worldsync); every browser
 * turns the character to that same person. The dialogue itself stays private: the others see the character turn to
 * the person talking and make its gestures, never its lines or the replies.
 *
 * Who listens: the bubble points at their head and a ring lies on the floor under them; they face the visitor, and the
 * others near them look at them, their bodies back at their posts. A line somebody says unasked meanwhile (warn()) shows as a
 * caption of its own (aside.js), and the talk goes on.
 *
 * People by rule: a rule may hide somebody, show them again or move them (setState()). They stay in the list with a mark
 * (hidden), as others in a live room may still see them: only here they are not drawn, clicked, spoken to, or in the way.
 *
 * Leading the way (lead.js; a character with leads: true): asked to, by a line of its dialogue or after "Where is...?", it
 * walks the visitor to a place, waits for one who falls behind, points the place out and goes back to its post or its
 * round. The visitor walks after it, or follows it by choice (env.follow).
 *
 * Taking turns: several people may have a character's dialogue open at once, but it faces, stays for and gestures to one
 * of them; the others wait in the order they came. When that one stops, leaves or goes quiet (TALK_QUIET), the one who has
 * waited longest has it at once, and a patrolling character walks up to them. Whoever waits sees a small hourglass in the
 * bubble until then. Every browser hears who talks to it, and the driver's order holds for all (turnKeys(), live/worldsync),
 * so whoever drives next keeps it.
 *
 * @module     vrroomruntime_builtin/characters
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString, get_strings as getStrings} from 'core/str';
import Log from 'core/log';
import {SEATED_EYE} from 'vrroomruntime_builtin/seats';
import {atSize, sizeOf} from 'vrroomruntime_builtin/personsize';
import {isRepeat} from 'vrroomruntime_builtin/poke';
import {firstHolding} from 'vrroomruntime_builtin/conditions';
import {offeredReplies, createItemIcon} from 'vrroomruntime_builtin/inventory';
import {refreshReplies, replyKey} from 'vrroomruntime_builtin/replies';
import {asksOf, saidOf} from 'vrroomruntime_builtin/talkquestion';
import {brainTalks, createFreeTalk, cleanLine, goalText, hintText, loadGoalWords, percentOf, MAX_SAY}
    from 'vrroomruntime_builtin/freetalk';
import {entryOf, needsTarget} from 'vrroomruntime_builtin/actions';
import {createTour, readingTime, tourOf} from 'vrroomruntime_builtin/tour';
import {createAside} from 'vrroomruntime_builtin/aside';
import {createTalkLog, isSmall, logHeight} from 'vrroomruntime_builtin/talklog';
import {createTalkMic} from 'vrroomruntime_builtin/talkmic';
import {createSpeaking} from 'vrroomruntime_builtin/speaking';
import {HOME, WITH, createCompanion, guestsOf, isHere, isWith, stepsOf} from 'vrroomruntime_builtin/companion';
import {createFigure, figureOf} from 'vrroomruntime_builtin/figure';
import {middleOf} from 'vrroomruntime_builtin/exhibitsheet';
import {fadePerson, prepareFade} from 'vrroomruntime_builtin/personfade';
import {createOnFoot, placeCalled} from 'vrroomruntime_builtin/onfoot';
import {ASK_AGAIN as ASKED_AGAIN, cleanGlitch, glitchWords, writeGlitch} from 'vrroomruntime_builtin/glitch';
import {LEAD, crosses, lengthOf, nextStep, paceWith, roundThem, wayTo} from 'vrroomruntime_builtin/lead';
import {ACT, COARSE, PATIENCE, SIGHT, actStep, asideOf, betweenThem, givesWay, inTheWay, isSilent, isTaken, lookPoint, nextAct,
    passes, passingLine, pauseAt, pausesAt, roundOf, roundTalk, sentState, stepsBetween} from 'vrroomruntime_builtin/rounds';
import {endAct} from 'vrroomruntime_builtin/roundmoves';
import {answerOf, nextTask, withGuide} from 'vrroomruntime_builtin/guide';
import {loadWords, placesOf, placeNamed, withDirections, pointWord, wordTurn, doorsOf, pointable,
    placeOfId} from 'vrroomruntime_builtin/places';

/** @var {number} How near (m) a visitor must come for a character to turn to them. */
const NEAR = 3;
/** @var {number} How long (ms) an item shown in a conversation stays beside the bubble (DESIGN-carry-and-show §4). */
const ITEM_CARD_TIME = 4000;
/** @var {number} How often (ms) an open conversation's replies are checked against their conditions (a time may be one). */
const REFRESH = 250;
/** @var {number} How near (m) a visitor must be for Enter to talk. */
const TALK = 2.2;
/** @var {number} So much further off (m) one can talk to somebody who walks with the visitor. */
const AT_SIDE = 4;
/** @var {number} How far off and down (m) one waits who walks with the visitor and has no place at their side yet. */
const AFAR = 500;
/** @var {number} How far (m) a visitor may walk before the bubble closes. */
const AWAY = 4.5;
/** @var {number} A click talks from this near (m), else the visitor walks up first. Less than AWAY, or it would close at once. */
const EARSHOT = 4;
// A walk up to someone who goes on meanwhile (a round) that comes no nearer for so long asks them to wait; one more such time
// and it is given up (s).
const WALK_UP = 10;
/** @var {number} A walk up looks for its way again at most this often (s). */
const WALK_AGAIN = 0.5;
/** @var {number} Enter takes someone this near the way one looks (degrees to either side) before someone out of view. */
const IN_VIEW = 40;
/** @var {number} How far a bystander turns the head to look at the one who is talked to (degrees). */
const HEAD_TURN = 70;
/** @var {number} How wide the room's notices are at most (px; styles.css .vrroom-notices). */
const NOTICES = 480;
/** @var {number} How long (ms) a goal just met stays marked. */
const GOAL_MET = 4000;
/** @var {string} The key of a talk's hint among the room's notices (util.js showStageNotice()). */
export const TALK_HINT = 'talkhint';
/** @var {number} The bubble's point keeps this far from its corners (px). */
const TAIL_IN = 20;

/** @var {number} Whoever is not seen has the bubble's point on their side from this far off the middle of the view on (degrees). */
const TAIL_TURN = 15;

/** @var {number} How often (ms) it is looked whether a wall hides the one who speaks. */
const SEEN_EVERY = 250;
/** @var {number} Seconds a visitor must stay near before the character turns its body to them. */
const TURN_AFTER = 1;
/** @var {number} Height (m) of a standing character's head above its floor. */
const HEAD = 1.6;
/** @var {number} Height (m) of a seat above its floor, when the room does not say (a seat with no approach). */
const SEAT_HEIGHT = 0.45;
/** @var {number} Radius (m) of a character as an obstacle (a post the walker stops at). */
export const BODY = 0.3;
/**
 * @var {Object} Walking on the floor (onFloor()): how near (m) the walk surface a path's corner lies that is on it, and how steep
 *     (m up a metre on) somebody goes at most, so that a step's edge is no jump. slope: a floor that rises or falls more than this
 *     (m) within a step's length (step) may have treads drawn on it; how far off (m) the visitor still sees where feet stand.
 */
const FLOOR = Object.freeze({corner: 0.15, steepest: 1.4, slope: 0.05, step: 0.3, seen: 25});
/** @var {Object} Where a guide who stays may stand: how even the floor is (m), and how far off (m) else a spot is sought. */
const STAY = Object.freeze({level: 0.06, off: [0.5, 1, 1.5, 2]});
/** @var {number} Walking pace (m/s) of a patrolling character. */
export const WALK = 1.1;
/** @var {number[]} The slowest and fastest (m/s) a figure goes its round at its own pace. */
const OWN_PACE = [0.3, 1.6];

/**
 * How fast somebody goes a round: a figure at the pace its own steps are made for, everybody else at WALK.
 *
 * @param {Object} person {avatar (figure.js: its pace)}
 * @returns {number} m/s
 */
const paceOf = (person) => (person.avatar && person.avatar.pace > 0
    ? Math.min(OWN_PACE[1], Math.max(OWN_PACE[0], person.avatar.pace)) : WALK);
/** @var {number} How near (m) a person ahead must be for a patrolling character to wait. */
const YIELD = 0.8;
/** @var {number} Seconds a patrolling character waits for a person in its way before stepping aside. */
const YIELD_AFTER = 3;
/** @var {number} How far (m) it steps aside. */
const ASIDE = 0.6;
/**
 * @var {number} How soon (ms) somebody on a round who waits for a talk to end looks for a way round it again: twice as long each
 *     time, up to TRY_MOST.
 */
const TRY_AGAIN = 500;
/** @var {number} The longest (ms) between two such looks. */
const TRY_MOST = 4000;
/** @var {number} At a point of a round, the body turns after somebody looked at who has gone this far round (degrees). */
const STOP_TURN = 40;
/** @var {number} How near (m) someone must stand in front of a patrolling character to stop it (to talk). */
const STOP_FOR = 1.2;
/** @var {number} Longest (s) a patrolling character stays for someone in front of it who is not talking to it. */
const STOP_MAX = 6;
/**
 * @var {number} Longest (s) a patrolling character stays for a talker in another browser who has not said so again (a
 * talker says so every 2 s, live/worldsync FULL_MS): one whose link dropped mid-talk does not hold it for ever.
 */
export const TALK_QUIET = 6;
/** @var {number} How near (m) a patrolling character comes to the person who waited for it. */
export const COME_TO = 1.3;
/** @var {number} How far (m) from others who wait it goes for that: their bubbles stay open (AWAY). */
const WITHIN = 4.2;
/** @var {number} Longest (s) it takes to come to them: blocked, or they walk off, and it talks from where it is. */
const COME_MAX = 8;
/** @var {number} How long (s) of that it goes on looking for a way when there is none at first. */
const LOOK_AGAIN = 3;
/** @var {number} Longest (s) one frame counts towards a talker's quiet: a stalled frame is not a talker's silence. */
const QUIET_STEP = 1;
/** @var {number} How long (ms) this visitor must have had the character before it is said: two who asked at once settle first. */
const YOURS_AFTER = 400;
/** @var {number} How long (ms) someone who stopped talking stays off the list, whatever an older word of the driver's says. */
const GONE_FOR = 1000;
/** @var {number} Most people of one character's list whose order the driver sends. */
const MAX_TURNS = 30;
/** @var {number} How long (ms) a character that is to lead the way says so before it sets off. */
const LEAD_AFTER = 900;
/** @var {number} How fast (degrees a second) a character that leads turns to whom it waits for, and to its post. */
const LEAD_TURN = 240;
/** @var {number} The longest step (s) a leading character takes in one frame: the visitor's own (controls.js update()). */
const LEAD_STEP = 0.1;
/** @var {string[]} The steps of a lead as they travel in the shared state, by number. */
const LEAD_STEPS = ['go', 'wait', 'show', 'home'];
/** @var {number} The longest frame (s) a character walks out in full: for someone whose own browser may be quicker, and home. */
const LEAD_FRAME = 0.5;
/** @var {number} How often (ms) a visitor's browser asks for a lead again until the driver's state names them. */
const ASK_AGAIN = 1000;
/** @var {number} How long (ms) it goes on asking: then the character points there instead. */
export const ASK_FOR = 3000;
/**
 * @var {number} The fastest (m/s) a character is carried on between two poses: a little over a lead's own pace. A slow page
 *     takes several poses at once, and by the time between those a walk looked like 20 m/s (cm 1651, 2026-12-22).
 */
const REMOTE_FAST = 3;
/** @var {number} How old (ms) the last position from another browser may be for one that takes over to go on from it. */
const REMOTE_FRESH = 5000;
/** @var {number} How long (ms) the driver's poses are without a character before it is taken to be back at its post. */
export const BACK_AFTER = 500;
/** @var {number[]} Actor states sent to followers: standing still, walking, pausing at a point. */
export const STATES = {still: 0, walking: 1, pausing: 2};

/**
 * Where a patrol goes on from, for a browser that takes over driving it: after the point it stands at, else the point
 * most ahead of the way it faces.
 *
 * @param {number[][]} points The patrol's points.
 * @param {number[]} at Where the walker is.
 * @param {number} facing Its yaw (degrees, as an item's rotation y: 0 faces +Z).
 * @returns {number} The index of the point to go to.
 */
export const resumeIndex = (points, at, facing) => {
    const on = points.findIndex((q) => Math.hypot(q[0] - at[0], q[2] - at[2]) <= 0.3);
    if (on >= 0) {
        return (on + 1) % points.length;
    }
    const yaw = facing * Math.PI / 180;
    let best = 0;
    let score = -Infinity;
    points.forEach((q, i) => {
        const d = Math.hypot(q[0] - at[0], q[2] - at[2]) || 1;
        const ahead = ((q[0] - at[0]) * Math.sin(yaw) + (q[2] - at[2]) * Math.cos(yaw)) / d;
        if (ahead > score) {
            score = ahead;
            best = i;
        }
    });
    return best;
};

/**
 * Walk along a path: where one is after going `step` metres from `at` along the remaining points.
 *
 * @param {number[][]} points The path's remaining points [[x, y, z]], the next first.
 * @param {number[]} at Where one is.
 * @param {number} step How far to go (m).
 * @returns {Object} {at: [x, y, z], points (still to go), heading (radians, as an item's rotation y), arrived}
 */
export const walkAlong = (points, at, step) => {
    let here = at.slice();
    let left = step;
    const rest = points.slice();
    let heading = null;
    while (rest.length && left > 0) {
        const next = rest[0];
        const dx = next[0] - here[0];
        const dz = next[2] - here[2];
        const d = Math.hypot(dx, dz);
        if (d > 1e-6) {
            heading = Math.atan2(dx, dz);
        }
        if (d <= left) {
            here = next.slice();
            left -= d;
            rest.shift();
        } else {
            here = [here[0] + dx / d * left, here[1] + (next[1] - here[1]) * left / d, here[2] + dz / d * left];
            left = 0;
        }
    }
    return {at: here, points: rest, heading: heading, arrived: rest.length === 0};
};

/**
 * Put somebody who walks along a path on the floor under them: the path has only its corners, and between two of them the
 * floor may be level first and a stair after. A path that is not on the walk surface (a stage it does not know) keeps the
 * heights it has.
 *
 * @param {Object} moved walkAlong()
 * @param {number[]} from Where they were.
 * @param {Function|null} groundAt (x, z, y) → the walk surface's height near y, or null.
 * @returns {number[]} [x, y, z]
 */
export const onFloor = (moved, from, groundAt) => {
    const {at} = moved;
    const next = moved.points[0] || at;
    const corner = groundAt ? groundAt(next[0], next[2], next[1]) : null;
    const floor = Number.isFinite(corner) && Math.abs(corner - next[1]) < FLOOR.corner ? groundAt(at[0], at[2], at[1]) : null;
    if (!Number.isFinite(floor)) {
        return at;
    }
    const most = Math.hypot(at[0] - from[0], at[2] - from[2]) * FLOOR.steepest;
    return [at[0], moved.arrived ? floor : from[1] + Math.max(-most, Math.min(most, floor - from[1])), at[2]];
};

/**
 * The line a conversation opens with: its start when that is a line id, or (a list of [{when, line}, ..., {line}],
 * DESIGN-airport-round §5) the line of the first entry whose condition holds now (conditions.js; the last has none).
 *
 * @param {Object|null} dialogue {start, lines}
 * @param {Object} facts The condition facts now.
 * @returns {string} the line id ('' when there is none)
 */
export const startLineOf = (dialogue, facts) => {
    const start = dialogue ? dialogue.start : null;
    if (typeof start === 'string') {
        return start;
    }
    const chosen = firstHolding(start, facts || {});
    return chosen && typeof chosen.entry.line === 'string' ? chosen.entry.line : '';
};

/**
 * The scripted dialogue source: lines by id, replies leading to lines or endings.
 *
 * Only the replies offered now are in a turn (DESIGN-carry-and-show §2, inventory.js offeredReplies()): a reply's when
 * must hold and the item it shows must be held, read when its line is said and again by refresh(). A reply that shows an item calls
 * options.show(itemid) as it is chosen (it records "showed item <id>"), before the next line or the ending, and the
 * turn it gives says which item was shown (shown).
 *
 * @param {Object} dialogue {start, lines}
 * @param {Object} [options] {facts() (the condition facts now, for a start chosen by condition and the replies offered),
 *     fill(text) (the room clock's {time:name} written out), show(itemid) (a reply that shows an item was chosen),
 *     takes(line id, from line id) (whether something else goes on with that line: a tour), count(name, line id) (a reply that
 *     counts was chosen on that line), glitch(line id) (whether that line comes through wrong now: the first time),
 *     asked(slot) (how a question of the activity stands: talkquestion.js state()), soon(slot) (a reply offered now leads to
 *     that question)}; all optional
 * @returns {Object} {start() → turn, choose(index) → turn}; a turn is {text, gesture, replies: [text], ending}, with
 *     shows: [item id or ''] (the item each reply shows) when a reply offered shows one, and shown (the item the reply
 *     chosen showed) when it did; choose() takes the place of a reply in the turn's replies; refresh() → {replies, shows}
 *     when the current line's replies are not those last given (a task was done meanwhile), else null; a turn that comes
 *     through wrong has glitch {kind, text, lang}, and again() → the same line as it is (it counts as glitch.js ASK_AGAIN);
 *     a line that asks a question to be answered now has asks (its slot) and no replies, and answered(right) → the turn it
 *     goes on to; one answered before is passed over
 */
export const scriptedSource = (dialogue, options = {}) => {
    const lines = (dialogue && dialogue.lines) || {};
    const fill = typeof options.fill === 'function' ? options.fill : (t) => t;
    const factsNow = () => (typeof options.facts === 'function' ? options.facts() || {} : {});
    let current = null;
    // The replies offered in the current turn, in the order shown.
    let offered = [];
    // Their words, written out when each was first offered (a time in them stays as it was read).
    const written = new Map();
    const wordsOf = (reply) => {
        if (!written.has(reply)) {
            written.set(reply, fill(String(reply.text || '')));
        }
        return written.get(reply);
    };
    // The title an ending has for the student, if its maker gave it one.
    const titled = (way) => (typeof way.title === 'string' && way.title.trim() ? {title: fill(way.title.trim())} : {});
    // A turn as before, with shows and shown only where an item is in it (DESIGN-carry-and-show).
    const withItems = (out, shown) => {
        const shows = offered.map((r) => (typeof r.show === 'string' ? r.show : ''));
        if (shows.some((s) => s !== '')) {
            out.shows = shows;
        }
        if (shown) {
            out.shown = shown;
        }
        return out;
    };
    let currentid = '';
    // The question last asked, or passed over, in this talk.
    let lastasked = 0;
    const stateOf = (slot) => (typeof options.asked === 'function' ? options.asked(slot) : 'locked');
    const isDone = (slot) => ['right', 'wrong'].includes(stateOf(slot));
    // The replies that may be given now; not the way back to the question just asked when it has no further try.
    const offerNow = (all) => offeredReplies(all, factsNow()).map((entry) => entry.reply)
        .filter((reply) => !lastasked || asksOf(lines[reply.next]) !== lastasked || !isDone(lastasked));
    const count = (name) => {
        if (typeof name === 'string' && name && typeof options.count === 'function') {
            options.count(name, currentid);
        }
    };
    // Say which questions the replies offered now lead to: their answers may be fetched meanwhile.
    const announceSoon = () => offered.map((reply) => asksOf(lines[reply.next]))
        .filter((next) => next && typeof options.soon === 'function').forEach((next) => options.soon(next));
    // On after a question: its way for a right or a wrong answer.
    const goOn = (line, right, passed) => {
        const way = (Array.isArray(line.replies) ? line.replies : []).find((r) => r && r.on === (right ? 'right' : 'wrong')) || {};
        if (typeof way.end === 'string' && way.end) {
            current = null;
            offered = [];
            return {text: '', gesture: '', replies: [], ending: way.end, ...titled(way)};
        }
        return turn(way.next, '', false, passed);
    };
    const turn = (id, shown = '', plain = false, passed = []) => {
        currentid = id;
        const line = lines[id];
        current = line || null;
        written.clear();
        const slot = asksOf(line);
        if (slot) {
            lastasked = slot;
            if (isDone(slot) && !passed.includes(id)) {
                return withItems(goOn(line, stateOf(slot) === 'right', passed.concat(id)), shown);
            }
        }
        offered = line && !slot ? offerNow(line.replies) : [];
        if (!line) {
            return withItems({text: '', gesture: '', replies: [], ending: ''}, shown);
        }
        announceSoon();
        const out = {text: fill(String(line.text || '')), gesture: String(line.gesture || ''),
            replies: offered.map(wordsOf), ending: ''};
        if (line.point !== undefined && line.point !== null && line.point !== '') {
            // What a pointing line points at (pointOptions()).
            out.point = line.point;
        }
        if (line.lead === true) {
            out.lead = true;
        }
        if (slot && !isDone(slot)) {
            out.asks = slot;
        }
        const glitch = plain ? null : cleanGlitch(line.glitch);
        if (glitch && typeof options.glitch === 'function' && options.glitch(id)) {
            out.glitch = Object.assign(glitch, {text: fill(glitch.text)});
        }
        return withItems(out, shown);
    };
    return {
        start: () => turn(startLineOf(dialogue, factsNow())),
        choose: (index) => {
            const reply = current ? offered[index] : null;
            if (!reply) {
                return null;
            }
            const shown = typeof reply.show === 'string' ? reply.show : '';
            if (shown && typeof options.show === 'function') {
                // Recorded before the ending (or the next line's replies are read): a rule on it may take it back.
                options.show(shown);
            }
            if (typeof reply.end === 'string' && reply.end) {
                current = null;
                offered = [];
                return withItems({text: '', gesture: '', replies: [], ending: reply.end, ...titled(reply)}, shown);
            }
            // Recorded before the next line opens: its replies may wait for it.
            count(reply.counts);
            if (typeof options.takes === 'function' && options.takes(reply.next, currentid)) {
                // It starts a tour (tour.js), which says the line at its first stop.
                return withItems({text: '', gesture: '', replies: [], ending: '', taken: true}, shown);
            }
            return turn(reply.next, shown);
        },
        // A line by its id: what a reply led to, when it was to start a tour and none came of it.
        at: (id) => turn(id),
        answered: (right) => (current ? goOn(current, right, []) : null),
        // The ending each way on from the current line comes to ('' for one that leads to another line).
        endings: () => (asksOf(current) ? (current.replies || []) : offered)
            .map((reply) => (reply && typeof reply.end === 'string' ? reply.end : '')),
        again: () => {
            if (!current) {
                return null;
            }
            count(ASKED_AGAIN);
            return turn(currentid, '', true);
        },
        refresh: () => {
            const all = current && Array.isArray(current.replies) ? current.replies : [];
            if (!all.some((r) => r && (r.when || r.show))) {
                return null;
            }
            const now = offerNow(all);
            if (now.length === offered.length && now.every((r, i) => r === offered[i])) {
                return null;
            }
            offered = now;
            return withItems({replies: offered.map(wordsOf)});
        },
    };
};

/** @var {number} How fast (degrees a second) a character turns to what it points at. */
const POINT_TURN = 360;

/**
 * How far (degrees) a character turns from the visitor it tells to what it points at: half way, at most `half`, so that the
 * visitor sees the whole arm out at its side; something further behind than an arm reaches (`reach` from the front) takes
 * more, at most `most`, and for something straight behind the arm points past the shoulder. Turned half way to the café,
 * 150° round, the doorman's arm went away behind his body and only the hand showed (renders, 2026-12-22).
 */
const POINT_FACE = Object.freeze({half: 25, reach: 120, most: 35});

/** @var {number} How far (degrees) from the way a pointing character faces its listener may go before it stops pointing. */
const POINT_BEHIND = 110;

/** @var {number} How high (m) above the floor a point on the floor is pointed at: about a door's handle. */
const POINT_HEIGHT = 1.2;

/** @var {number} How high (m) above their feet a person is pointed at. */
const POINT_PERSON = 1.4;

/**
 * Where a room point a line names is: a zone's centre, a thing or a position on the floor at POINT_HEIGHT, a person at
 * POINT_PERSON.
 *
 * @param {string|number[]} ref The id, or [x, y, z].
 * @param {number[]} at The feet of the character that points.
 * @param {Object} doc As pointOptions().
 * @returns {number[]|null} [x, y, z] (room), or null: nothing the room has
 */
const pointedAt = (ref, at, doc) => {
    const scene = doc && typeof doc === 'object' ? doc : {};
    let target = null;
    if (Array.isArray(ref) && ref.length === 3 && ref.every((v) => Number.isFinite(Number(v)))) {
        target = ref.map(Number);
        target[1] = Math.max(target[1], at[1] + POINT_HEIGHT * 0.5);
    } else if (typeof ref === 'string') {
        const zone = (Array.isArray(scene.zones) ? scene.zones : []).find((z) => z && z.id === ref && Array.isArray(z.center));
        const thing = (Array.isArray(scene.interactables) ? scene.interactables : [])
            .find((t) => t && t.id === ref && Array.isArray(t.position));
        const someone = (Array.isArray(scene.people) ? scene.people : []).find((q) => q && q.id === ref);
        if (someone) {
            target = [someone.at[0], someone.at[1] + POINT_PERSON, someone.at[2]];
        } else if (zone) {
            target = zone.center.map(Number);
        } else if (thing) {
            target = thing.position.map(Number);
            target[1] = Math.max(target[1], at[1] + POINT_HEIGHT);
        }
    }
    return target;
};

/**
 * Where a character points as it says a line: the room point that line's point names, the facing it turns to and the arm
 * it points with. Talking to someone (from, the way it faces them), it turns a little to the target (POINT_FACE) and points
 * with the arm on the target's side, where the visitor sees all of it. Turned right round to the target, its arm was hidden from a
 * visitor behind it (VR Assign's browser check, 2026-12-22). With no from it turns to face the target. A line
 * names a zone of the scene (a street's doors are zones), a thing (an interactable: a portal, a hotspot), or a room
 * position [x, y, z]; a zone is pointed at at its centre, a thing or a position on the floor at POINT_HEIGHT.
 * Before, a point had nothing to aim at, and the arm went forward and a little right of whoever the character faced:
 * Market Street's hotel doorman sent a visitor asking for the café the wrong way (the owner, 2026-12-22).
 *
 * @param {Object} turn The turn ({gesture, point}).
 * @param {number[]} at The character's feet.
 * @param {Object} doc The scene ({zones, interactables, people: [{id, at}], where its characters are now}).
 * @param {number} from The way the character faces as it starts (degrees, as an item's rotation y): to the visitor.
 * @returns {Object} {target: [x, y, z] (room), facing (degrees, as an item's rotation y), side (0 left arm, 1 right; with
 *     from)}, or {} when the line points at nothing the room has (the arm then points ahead, as before)
 */
export const pointOptions = (turn, at, doc, from) => {
    if (!turn || !needsTarget(turn.gesture) || turn.point === undefined || !Array.isArray(at)) {
        return {};
    }
    const target = pointedAt(turn.point, at, doc);
    if (!target || target.some((v) => !Number.isFinite(v)) || Math.hypot(target[0] - at[0], target[2] - at[2]) < 0.05) {
        return {};
    }
    const towards = Math.atan2(target[0] - at[0], target[2] - at[2]) * 180 / Math.PI;
    if (!Number.isFinite(Number(from))) {
        return {target: target, facing: towards};
    }
    // How far round the target is from the visitor, -180..180 (positive: to the character's left).
    const delta = ((((towards - Number(from)) % 360) + 540) % 360) - 180;
    const wide = Math.abs(delta);
    const by = Math.min(POINT_FACE.most, Math.max(Math.min(wide / 2, POINT_FACE.half), wide - POINT_FACE.reach));
    return {target: target, facing: Number(from) + Math.sign(delta) * by, side: delta > 0 ? 0 : 1};
};

/**
 * Which way a person of the room faces at one side of a role-play place: to the other side. The place's yaw is a visitor's
 * (0 looks along -Z), a person's an item's (0 faces +Z), so it is turned round; but some rooms' places are written as an
 * item's already, so it stays as it is when that way faces the other side.
 *
 * @param {Object} side {position, yaw} The side they stand at.
 * @param {Object|undefined} other The other side.
 * @returns {number} Degrees, as an item's rotation y.
 */
const facingAcross = (side, other) => {
    const yaw = Number(side.yaw) || 0;
    if (other && Array.isArray(other.position)) {
        const rad = yaw * Math.PI / 180;
        const ahead = Math.sin(rad) * (other.position[0] - side.position[0])
            + Math.cos(rad) * (other.position[2] - side.position[2]);
        if (ahead > 1e-6) {
            return yaw;
        }
    }
    return yaw > 0 ? yaw - 180 : yaw + 180;
};

/**
 * Where a character stands and which way it faces: a spot of the room by name when the room has it, else its
 * own place.
 *
 * @param {Object} character The character.
 * @param {Object} environment The room's environment (roleplay, seats).
 * @returns {Object} {position: [x, y, z], yaw (degrees, as an item's rotation y), seated: bool, floor: y of the floor
 *     under it (a seat's: its approach's, the floor a visitor walks up to it on); on a seat also seat (its name) and
 *     approach (where one stands to sit on it)}
 */
export const placeOf = (character, environment) => {
    const place = character.place || {};
    const spot = typeof place.spot === 'string' ? place.spot.split(':') : [];
    const env = environment || {};
    if (spot[0] === 'seat') {
        const seat = (env.seats || []).find((s) => s.name === spot[1]);
        if (seat) {
            const p = seat.position.map(Number);
            const floor = Array.isArray(seat.approach) && Number.isFinite(Number(seat.approach[1]))
                ? Number(seat.approach[1]) : p[1] - SEAT_HEIGHT;
            const approach = Array.isArray(seat.approach) ? seat.approach.map(Number) : [p[0], floor, p[2]];
            return {position: p, yaw: Number(seat.yaw) || 0, seated: true, floor: floor, seat: String(seat.name),
                approach: approach};
        }
    } else if (spot[0] === 'roleplay') {
        const pair = (env.roleplay || []).find((r) => r.name === spot[1]);
        const side = pair ? pair[spot[2] === 'a' ? 'a' : 'b'] : null;
        if (side && Array.isArray(side.position)) {
            return {position: side.position.map(Number), yaw: facingAcross(side, pair[spot[2] === 'a' ? 'b' : 'a']), seated: false,
                floor: Number(side.position[1])};
        }
    }
    const p = Array.isArray(place.position) ? place.position.map(Number) : [0, 0, 0];
    return {position: p, yaw: Number(place.yaw) || 0, seated: false, floor: p[1]};
};

/** @var {number} Height (m) above a stage's floor or a lectern's foot that an idle avatar looks at: a speaker's head. */
const ATTENTION_HEAD = 1.5;

/**
 * The room's points of attention, for idle avatars (VR Avatar's setAttention()): the middle of each screen, a
 * speaker's head on each stage (the middle of its floor) and at each lectern. The first environment with a list of
 * each kind wins (the activity's own, then the room's), as screens.js reads them.
 *
 * @param {...Object} environments The activity's room environment, then the room's (either may be missing).
 * @returns {Array[]} [[x, y, z], ...] (room), screens first; [] for none
 */
export const attentionOf = (...environments) => {
    const list = (key) => environments.map((e) => e && e[key]).find(Array.isArray) || [];
    const finite = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(Number(v)));
    const points = [];
    list('slots').filter((s) => s && s.kind === 'screen' && finite(s.position))
        .forEach((s) => points.push(s.position.map(Number)));
    list('stages').filter((s) => s && finite(s.min) && finite(s.max)).forEach((s) => {
        points.push([(Number(s.min[0]) + Number(s.max[0])) / 2, Number(s.min[1]) + ATTENTION_HEAD,
            (Number(s.min[2]) + Number(s.max[2])) / 2]);
    });
    list('lecterns').filter((l) => l && finite(l.position)).forEach((l) => {
        points.push([Number(l.position[0]), Number(l.position[1]) + ATTENTION_HEAD, Number(l.position[2])]);
    });
    return points;
};

/**
 * Where a rule may send somebody: a start point of the room (they face as a visitor who starts there), or a zone (its middle;
 * they face as before).
 *
 * @param {Object|null} scene The room's document.
 * @param {string} id
 * @returns {Object|null} {at (on the floor; of a zone: its foot), yaw (degrees, or null), zone (whether it is one)}
 */
export const placeSent = (scene, id) => {
    const list = (key) => (scene && Array.isArray(scene[key]) ? scene[key] : []);
    const spawn = list('spawn').find((s) => String(s.id) === String(id));
    if (spawn && Array.isArray(spawn.position)) {
        return {at: spawn.position.map(Number), yaw: (Number(spawn.yaw) || 0) + 180, zone: false};
    }
    const zone = list('zones').find((z) => String(z.id) === String(id));
    if (!zone || !Array.isArray(zone.center)) {
        return null;
    }
    const [x, y, z] = zone.center.map(Number);
    return {at: [x, y - (Array.isArray(zone.size) ? Number(zone.size[1]) / 2 : 0), z], yaw: null, zone: true};
};

/**
 * Where a character meant for a seat stands when someone already holds that seat (another character, or a visitor
 * sitting there when the room loads): beside it, at its approach, facing the way the seat faces.
 *
 * @param {Object} place placeOf() of a seat.
 * @returns {Object} the place, standing
 */
export const besideSeat = (place) => ({position: place.approach.slice(), yaw: place.yaw, seated: false,
    floor: place.approach[1]});

/** @var {number} How long (ms) two people still look at each other after a line between them: the answer comes in it. */
const LINGER = 500;

/** @var {number} How fast (degrees a second) somebody turns to the person of the room they speak or listen to, and back. */
const ACROSS_TURN = 180;

/** @var {number} Time constant (s) of a warning enforcer's turn: eased this way it is all but done in 0.4 s. */
const WARN_TURN = 0.12;

/**
 * One frame of an enforcer's turn for a warning: towards the visitor while their bubble is open, then back to their post.
 *
 * @param {number} facing Their yaw now (degrees, as an item's rotation y).
 * @param {number} want The yaw facing the visitor.
 * @param {number} home The yaw at their post.
 * @param {boolean} speaking Whether their warning bubble is open.
 * @param {number} dt Seconds.
 * @returns {{facing: number, done: boolean}} done: back at the post, the turn over
 */
export const warnFacing = (facing, want, home, speaking, dt) => {
    const goal = speaking ? want : home;
    const delta = ((goal - facing) % 360 + 540) % 360 - 180;
    if (!speaking && Math.abs(delta) < 0.5) {
        return {facing: home, done: true};
    }
    return {facing: facing + delta * Math.min(1, dt / WARN_TURN), done: false};
};

/**
 * The height of a character's eyes: a seated one's SEATED_EYE above its seat, as a seated visitor's are (seats.js),
 * a standing one's HEAD above where it stands.
 *
 * @param {number[]} at Where it is: the seat's point when seated, else its feet.
 * @param {boolean} seated Whether it sits on a seat of the room.
 * @returns {number} y
 */
export const eyeOf = (at, seated) => Number(at[1]) + (seated ? SEATED_EYE : HEAD);

/**
 * The height of somebody's own eyes: a figure's are where the room says (figure.js), everybody else's as eyeOf().
 *
 * @param {Object} person {at, seated, figure (figure.js figureOf(), or null), size (personsize.js; none: 1)}
 * @returns {number} y
 */
export const headOf = (person) => {
    const y = person.figure ? Number(person.at[1]) + (person.seated ? person.figure.seat : person.figure.eye)
        : eyeOf(person.at, person.seated);
    return person.size && person.size !== 1 ? Number(person.at[1]) + (y - person.at[1]) * person.size : y;
};

/**
 * Over which point of the floor somebody's head is: a figure may carry it well in front of its feet.
 *
 * @param {Object} person {at, avatar}
 * @returns {number[]} [x, z]
 */
export const headOver = (person) => (person.avatar && person.avatar.headOver && person.avatar.headOver())
    || [person.at[0], person.at[2]];

/**
 * How high somebody reaches: what a click meets, and what a bubble stands over.
 *
 * @param {Object} person {at, seated, figure, size}
 * @returns {number} y
 */
export const crownOf = (person) => headOf(person) + (person.figure ? person.figure.height - person.figure.eye : 0.2)
    * (person.size || 1);

/**
 * The floor under a character now: a seated one's (placeOf's floor), else where its feet are (a walker's changes on
 * stairs).
 *
 * @param {Object} person {at, seated, floor}
 * @returns {number} y
 */
const floorOf = (person) => (person.seated && Number.isFinite(person.floor) ? person.floor : person.at[1]);

/**
 * @var {number} A seated character's post's radius (m): the chair it sits on is in the way already (the room's own
 * geometry), and the strip in front of a row of seats stays open to walk along past it, as past a seated visitor. With a
 * standing person's (BODY) it closed the strip: in a raked lecture hall, two of the audience sitting in a row left no way
 * along it to either aisle, and a click on a seat in front rode over the backrests.
 */
export const SEATED_POST = 0.05;

/**
 * Where a character stands, as a post the walker stops at and paths go round (posts()).
 *
 * @param {Object} person {at, seated, floor}
 * @returns {Object} {x, z, r, y0, y1}
 */
export const postOf = (person) => {
    const floor = floorOf(person);
    return {x: person.at[0], z: person.at[2], r: person.seated ? SEATED_POST : BODY, y0: floor, y1: floor + 1.8};
};

/**
 * What a speech bubble keeps clear of: the room's toolbar, the task chip and the list it opens, a role-play's badge and
 * prompt card (the part a visitor reads while talking to someone), a teacher's docked Preview controls, the meters, and a
 * talk's hint.
 * Hidden ones measure empty and are skipped.
 */
const KEEP_CLEAR = '.vrroom-hud-buttons, [data-action="vrroom-toggle-progress"], .vrroom-progress, .vrroom-rolebadge, ' +
    '.vrroom-rolecard, .vrroom-preview-docked, .vrroom-meter, [data-notice="' + TALK_HINT + '"]';

/** The button that opens the live room's panel (stagebar.js), while there is a room to join. */
const JOIN_LIVE = '.vrroom-hud-livejoin';

/** @var {number} How much worse covering that button is than covering anything else (offThing()). */
const MUST = 1000;

/**
 * Move a bubble off the thing it is about, when it covers it: to where it covers least of that, of the speaker's face and of
 * what else is to stay clear, the nearest such place.
 *
 * @param {Object} at {left, top}: its middle and its foot, as placeBubble() gives them.
 * @param {Object} size {width, height}
 * @param {Object} stage {width, height}
 * @param {Object} thing The thing as seen {left, top, right, bottom}.
 * @param {Object[]} others Boxes to keep clear of as well.
 * @param {number} [weight] How much worse it is to cover the thing than to cover another.
 * @returns {Object} {left, top}
 */
export const offThing = (at, size, stage, thing, others, weight = 1) => {
    const covered = (spot, box) => Math.max(0, Math.min(spot.left + size.width / 2, box.right)
            - Math.max(spot.left - size.width / 2, box.left))
        * Math.max(0, Math.min(spot.top, box.bottom) - Math.max(spot.top - size.height, box.top));
    if (!covered(at, thing)) {
        return at;
    }
    const inx = (x) => Math.max(size.width / 2 + BUBBLE_GAP, Math.min(stage.width - size.width / 2 - BUBBLE_GAP, x));
    const iny = (y) => Math.max(size.height + BUBBLE_GAP, Math.min(stage.height - BUBBLE_GAP, y));
    const boxes = [thing, ...others];
    const xs = [at.left].concat(boxes.flatMap((box) => [box.left - BUBBLE_GAP - size.width / 2,
        box.right + BUBBLE_GAP + size.width / 2])).map(inx);
    const ys = [at.top].concat(boxes.flatMap((box) => [box.top - BUBBLE_GAP, box.bottom + BUBBLE_GAP + size.height])).map(iny);
    const cost = (spot) => boxes.reduce((sum, box) => sum + covered(spot, box) * (box === thing ? weight : 1), 0) * 1000
        + Math.hypot(spot.left - at.left, spot.top - at.top);
    return xs.flatMap((x) => ys.map((y) => ({left: x, top: y}))).reduce((best, spot) => (cost(spot) < cost(best) ? spot : best));
};

/** The sign of waiting for a character: an hourglass, a line icon as the items' (inventory.js). */
const HOURGLASS = '<svg class="vrroom-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M6 3h12M6 21h12M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4"/></svg>';

/** The gap (px) a speech bubble keeps from the room's edges and from what it keeps clear of. */
const BUBBLE_GAP = 8;

/**
 * The boxes a speech bubble keeps clear of now, in the coordinates of the box it is positioned in: anywhere in the room's
 * viewport, as the docked Preview controls are beside the stage, not in it (previewpanel.js).
 *
 * @param {HTMLElement|null} holder What the bubble is positioned in.
 * @param {Object} origin {left, top} of that box on the page.
 * @returns {Object[]} [{left, top, right, bottom}]
 */
export const clearOf = (holder, origin) => {
    const room = (holder && typeof holder.closest === 'function' && holder.closest('.vrroom-viewport')) || holder;
    return room ? Array.from(room.querySelectorAll(KEEP_CLEAR)).map((element) => {
        const r = element.getBoundingClientRect();
        return {left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top};
    }).filter((r) => r.right > r.left && r.bottom > r.top) : [];
};

/**
 * The part of the stage above a bar at its foot.
 *
 * @param {Object} stage {width, height}
 * @param {Object} [bar] {left, top, right, bottom} in it.
 * @returns {Object} {width, height}
 */
export const roomAbove = (stage, bar) => ({width: stage.width,
    height: bar && bar.top > stage.height / 2 ? bar.top : stage.height});

/**
 * The width a speech bubble has beside what is too tall to go above or below (a panel docked at one side).
 *
 * @param {number} w The bubble's width.
 * @param {number} h Its height.
 * @param {Object} stage {width, height} of the box it is positioned in.
 * @param {Object[]} avoid As placeBubble().
 * @returns {number[]} [from, to]: the whole width when what is left would be too narrow
 */
const widthBeside = (w, h, stage, avoid) => {
    const needs = h + 2 * BUBBLE_GAP;
    const free = avoid.filter((r) => r.top < needs && stage.height - r.bottom < needs).reduce(([from, to], r) =>
        (r.left - from >= to - r.right ? [from, Math.min(to, r.left)] : [Math.max(from, r.right), to]), [0, stage.width]);
    return free[1] - free[0] >= w + 2 * BUBBLE_GAP ? free : [0, stage.width];
};

/** @var {number} The narrowest the room's notices are still read well (px). */
const NOTICES_LEAST = 200;

/**
 * The side the room's notices, at the foot of the picture, go to while somebody speaks: with more room beside the speaker; on a
 * narrow stage, where the bubble itself reaches down to them, beside the bubble.
 *
 * @param {Object} stage {width, height} (px)
 * @param {Object} body The speaker as seen {left, right, bottom}.
 * @param {Object} box The bubble {left, right, bottom}.
 * @param {number} [stick] Where the joystick at the left ends (px), 0 without one.
 * @returns {string} 'left', 'right', or '' when they are not in the way, or have nowhere to go
 */
export const noticesSide = (stage, body, box, stick = 0) => {
    const {width, height} = stage;
    const inMiddle = (one) => one.right > width / 2 - NOTICES / 2 && one.left < width / 2 + NOTICES / 2;
    if (width >= 2 * NOTICES) {
        const to = body.left > width - body.right ? 'left' : 'right';
        return body.bottom >= height * 0.6 && inMiddle(body) ? to : '';
    }
    const [left, right] = [box.left - stick, width - box.right];
    const side = left > right ? 'left' : 'right';
    return box.bottom > height * 0.6 && inMiddle(box) && Math.max(left, right) >= NOTICES_LEAST ? side : '';
};

/**
 * The room's notices, at the foot of the picture, make way for the one who speaks (noticesSide()), for as long as the bubble is
 * open: once for each line, whose bubble may reach further down than the last one's. On a narrow stage they take no more room than
 * there is beside the bubble (--vrroom-notices-room, styles.css).
 *
 * @param {HTMLElement} stage The room's stage.
 * @returns {Object} {make(line, body, box): each frame, with the line that is said, the speaker as seen {left, right, bottom} (px
 *     in the stage; or null) and the bubble there, back(): the bubble has closed}
 */
export const createWay = (stage) => {
    let made = null;
    let narrowed = false;
    const back = () => {
        made = null;
        stage.classList.remove('vrroom-notices-left', 'vrroom-notices-right');
        if (narrowed) {
            stage.style.removeProperty('--vrroom-notices-room');
        }
        narrowed = false;
    };
    return {
        make(line, body, box) {
            if (made === line || !body) {
                return;
            }
            back();
            made = line;
            const at = stage.getBoundingClientRect();
            const stick = stage.querySelector('.vrroom-stick');
            const seen = stick ? stick.getBoundingClientRect() : null;
            const ends = seen && seen.width > 0 ? seen.right - at.left : 0;
            const side = noticesSide(at, body, box, ends);
            if (side) {
                stage.classList.add('vrroom-notices-' + side);
            }
            if (side && at.width < 2 * NOTICES) {
                const room = side === 'left' ? box.left - ends : at.width - box.right;
                narrowed = true;
                stage.style.setProperty('--vrroom-notices-room', Math.floor(room - 2 * BUBBLE_GAP) + 'px');
            }
        },
        back: back,
    };
};

/**
 * Where a speech bubble goes, in the coordinates of the box it is positioned in: over the head, wholly inside that
 * box, and below (or else beside) anything it would cover of the toolbar, the task chip and the role card. It never
 * covers the speaker's head: when that place would, it goes beside the head on the side with more room, or, with no
 * room beside it (a phone), below it. The bubble is drawn centred on left with its bottom at top (CSS
 * translate(-50%, -100%)).
 *
 * @param {Object} anchor {x, y} the point over the head; behind (the head is behind the camera).
 * @param {Object} size {width, height} of the bubble.
 * @param {Object} stage {width, height} of the box.
 * @param {Object[]} avoid Boxes {left, top, right, bottom} to keep clear of.
 * @param {Object|null} head The speaker's head as seen, a box {left, top, right, bottom}, or null.
 * @returns {Object} {left, top}
 */
export const placeBubble = (anchor, size, stage, avoid = [], head = null) => {
    const w = Math.max(0, Number(size.width) || 0);
    const h = Math.max(0, Number(size.height) || 0);
    const clamp = (value, least, most) => (most < least ? (least + most) / 2 : Math.max(least, Math.min(most, value)));
    const [from, to] = widthBeside(w, h, stage, avoid);
    const clampx = (value) => clamp(value, from + w / 2 + BUBBLE_GAP, to - w / 2 - BUBBLE_GAP);
    const clampy = (value) => clamp(value, h + BUBBLE_GAP, stage.height - BUBBLE_GAP);
    let left = clampx(anchor.x);
    let top = clampy(anchor.behind ? stage.height / 3 : anchor.y);
    const hits = (r) => left - w / 2 < r.right + BUBBLE_GAP && r.left - BUBBLE_GAP < left + w / 2 &&
        top - h < r.bottom + BUBBLE_GAP && r.top - BUBBLE_GAP < top;
    avoid.forEach((r) => {
        if (!hits(r)) {
            return;
        }
        const below = r.bottom + BUBBLE_GAP + h;
        if (below <= stage.height - BUBBLE_GAP) {
            top = below;
            return;
        }
        // No room below: beside it, on the side with more room.
        left = clampx(r.left - from > to - r.right ? r.left - BUBBLE_GAP - w / 2 : r.right + BUBBLE_GAP + w / 2);
    });
    if (!head || !hits(head)) {
        return {left: left, top: top};
    }
    const roomleft = Math.min(head.left, to) - from - BUBBLE_GAP;
    const roomright = to - Math.max(head.right, from) - BUBBLE_GAP;
    if (Math.max(roomleft, roomright) >= w + BUBBLE_GAP) {
        // Beside the head, level with it, then below anything there it would cover (still beside the head).
        left = clampx(roomleft >= roomright ? head.left - BUBBLE_GAP - w / 2 : head.right + BUBBLE_GAP + w / 2);
        top = clampy((head.top + head.bottom) / 2 + h / 2);
        avoid.forEach((r) => {
            if (hits(r)) {
                top = clampy(r.bottom + BUBBLE_GAP + h);
            }
        });
        return {left: left, top: top};
    }
    // No room beside it: below the head, if it fits; else it stays where it was.
    const below = head.bottom + BUBBLE_GAP + h;
    return below <= stage.height - BUBBLE_GAP ? {left: clampx(anchor.x), top: below} : {left: left, top: top};
};

/**
 * A ring on the floor under the one the visitor talks to, so that it shows from the side too who of several listens.
 *
 * @param {Object} THREE
 * @returns {Object} {mesh, show(person or null), dispose()}
 */
export const createListenRing = (THREE) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 48),
        new THREE.MeshBasicMaterial({color: 0xffc107, transparent: true, opacity: 0.85, depthWrite: false}));
    mesh.rotation.x = -Math.PI / 2;
    mesh.name = 'vrroom-listens';
    mesh.visible = false;
    // A mark, not a thing: no ray meets it.
    mesh.raycast = () => undefined;
    return {
        mesh: mesh,
        show(person) {
            mesh.visible = !!person && !!person.avatar;
            if (mesh.visible) {
                mesh.position.set(person.at[0], floorOf(person) + 0.02, person.at[2]);
            }
        },
        dispose() {
            mesh.geometry.dispose();
            mesh.material.dispose();
        },
    };
};

/**
 * Where a bubble's point goes: on its edge towards a head, level with it where the edge allows.
 *
 * @param {Object} head {x, y} The middle of the head as seen.
 * @param {Object} box {left, top, width, height} The bubble.
 * @returns {Object|null} {side ('top', 'right', 'bottom' or 'left'), left, top (in the bubble)}, or null: the head is behind it
 */
export const tailSide = (head, box) => {
    const x = head.x - box.left;
    const y = head.y - box.top;
    const along = (value, length) => Math.max(TAIL_IN, Math.min(length - TAIL_IN, value));
    // How far the head is outside each edge; the furthest is the edge that faces it.
    const out = {top: -y, right: x - box.width, bottom: y - box.height, left: -x};
    const side = Object.keys(out).reduce((best, key) => (out[key] > out[best] ? key : best));
    if (out[side] <= 0) {
        return null;
    }
    return side === 'top' || side === 'bottom' ? {side: side, left: along(x, box.width), top: side === 'top' ? 0 : box.height}
        : {side: side, left: side === 'left' ? 0 : box.width, top: along(y, box.height)};
};

/**
 * Where a bubble's point goes for somebody who is not seen (behind a wall, or out of the picture): to the side they are on, unless
 * that would point at somebody else.
 *
 * @param {number} turn How far to the right of the view's middle they are (degrees; to the left below 0).
 * @param {Object} box {left, top, width, height} The bubble.
 * @param {Object[]} heads {x, y} The middles of the other heads that are seen.
 * @returns {Object|null} As tailSide(), or null for none
 */
export const tailAway = (turn, box, heads) => {
    const isRight = turn > 0;
    const isThere = heads.some((head) => (isRight ? head.x > box.left + box.width : head.x < box.left)
        && head.y > box.top - TAIL_IN && head.y < box.top + box.height + TAIL_IN);
    return Math.abs(turn) < TAIL_TURN || isThere ? null
        : {side: isRight ? 'right' : 'left', left: isRight ? box.width : 0, top: box.height / 2};
};

/**
 * Show or hide a character's name tag (hidden while its speech bubble is open: the bubble's title names them; and always
 * for one the teacher gave none, nametag: false: the bubble and the list view name them still).
 *
 * @param {Object} person The character.
 * @param {boolean} shown Whether to draw it.
 */
export const showTag = (person, shown) => {
    const label = person && person.avatar && person.avatar.group ? person.avatar.group.getObjectByName('label') : null;
    if (label) {
        label.visible = shown && !(person.data && person.data.nametag === false);
    }
};

/** @var {number} How much bigger the name of somebody pointed at is. */
const POINTED = 1.35;

/**
 * Make a character's name tag bigger, or as it was. The avatar sets its size too, by the distance (avatarmodel-lazy.js): a size
 * it has given meanwhile is the one to start from, and stays.
 *
 * @param {Object} person The character.
 * @param {boolean} bigger
 */
const enlargeTag = (person, bigger) => {
    if (!bigger && !person.tagsize) {
        return;
    }
    const label = person.avatar ? person.avatar.group.getObjectByName('label') : null;
    if (!label) {
        person.tagsize = null;
        return;
    }
    const mine = person.tagsize && label.scale.x === person.tagsize.x * POINTED;
    if (bigger && !mine) {
        person.tagsize = label.scale.clone();
        label.scale.set(label.scale.x * POINTED, label.scale.y * POINTED, 1);
    } else if (!bigger) {
        if (mine) {
            label.scale.copy(person.tagsize);
        }
        person.tagsize = null;
    }
};

/** The least height (px) a speech bubble is held to: its words and a reply, the rest scrolled to. */
const BUBBLE_LEAST = 120;

/**
 * How tall a speech bubble may be so that the role badge stays in sight: on a stage with no room beside the badge (a
 * phone), what is left under it; the bubble scrolls inside itself. The badge is the only way back to a folded role card.
 *
 * @param {Object} stage {width, height} of the box the bubble is in.
 * @param {number} width The bubble's width.
 * @param {Object|null} badge {left, right, bottom}, or null when none shows.
 * @returns {number|null} px, or null: as tall as it is
 */
export const bubbleHeight = (stage, width, badge) => {
    if (!badge || Math.max(badge.left, stage.width - badge.right) >= width + 2 * BUBBLE_GAP) {
        return null;
    }
    return Math.max(BUBBLE_LEAST, Math.floor(stage.height - badge.bottom - 2 * BUBBLE_GAP));
};

/**
 * The room a speech bubble has beside a talk's hint, which is read while the student writes: over it when it stands at the
 * foot; when it stands at the top (a phone) under it, or beside it where the stage is wide enough.
 *
 * @param {Object} stage {width, height} of the box the bubble is in.
 * @param {number} width The bubble's width.
 * @param {Object|null} hint {left, top, right, bottom}, or null when none shows.
 * @returns {Object} {room: {width, height}, most: how tall the bubble may be (px), or null: as tall as it is}
 */
export const besideHint = (stage, width, hint) => {
    const room = hint ? roomAbove(stage, hint) : stage;
    // Over a hint at the foot always: the place at its side is where the speaker's head is seen (2026-12-23, 1280 x 720).
    if (!hint || (room.height >= stage.height && Math.max(hint.left, stage.width - hint.right) >= width + 2 * BUBBLE_GAP)) {
        return {room: stage, most: null};
    }
    const under = room.height < stage.height ? 0 : hint.bottom;
    return {room: room, most: bubbleHeight(room, width, Object.assign({}, hint, {bottom: under}))};
};

/**
 * Whether a speech bubble put somewhere (placeBubble()) covers part of a box: there was no room to clear it.
 *
 * @param {Object} at {left, top} the bubble's place (drawn centred on left with its bottom at top).
 * @param {Object} size {width, height} of the bubble.
 * @param {Object} box {left, top, right, bottom}; a hidden element's empty box is never covered.
 * @returns {boolean}
 */
export const bubbleCovers = (at, size, box) => box.right > box.left && box.bottom > box.top
    && at.left - size.width / 2 < box.right && box.left < at.left + size.width / 2
    && at.top - size.height < box.bottom && box.top < at.top;

/**
 * Create the characters of the current room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, canvas, stage (the element the bubble goes in), position() (the visitor's feet),
 *     announce(text), record(objectid) (an 'interacted' statement), isXr(), onPosts() (the posts changed),
 *     loadModel() → Promise of live/avatarmodel-lazy, findPath(from, to) → {points} or null (the walker's paths),
 *     drives() (this browser runs the patrols), publish(actors or null), people() → [[x, y, z]] (everyone's feet,
 *     the visitor's first), fades(id) (whether a rule shows or hides that person slowly), compile(group) (builds the shaders of
 *     what a group wears), seatHeld(name) (whether a visitor sits on that seat of the room now), view() (the camera
 *     the room is drawn from now, when not camera: a cut scene's, the follow view's), captionWaits() (optional: whether a line in
 *     passing cannot be seen now, so its time stands still), facts() (optional: the
 *     condition facts now, for a conversation that starts by condition), voices (optional: voices.js createVoices(), which
 *     reads the script's lines aloud), thingBefore(ndc, along, at) (optional: whether a click meets something to use nearer than
 *     along (m), where that person stands),
 *     reads the script's lines aloud), heard(id) (optional: whether that person's last line is still to be read or heard),
 *     fill(text) (optional: the room clock's
 *     {time:name} written out), showItem(itemid) (optional: a reply that shows an item was chosen; records "showed
 *     item <id>"), hint(text, dismissed) (optional: the room's own notice while a talk goes on, '' takes it away;
 *     dismissed() when the visitor closes it), item(itemid) (optional: {name, text, icon} of an item, for its card beside the
 *     bubble), canLead() (optional: whether characters may lead someone in this room now), canStand(point) (optional),
 *     groundAt(x, z, y) (optional: the walk surface near a height, or null without one), treadAt(x, z, y) (optional: what is drawn
 *     there as the floor, or null),
 *     seesPast(from, to) (optional: whether no wall is between two points),
 *     sees(at) (optional: whether somebody whose feet are there is worth drawing; without it everybody is), passed (optional: a
 *     Set of who has said their line in passing, for the whole visit), watched() (optional: whether the visitor sees the room
 *     now; without it they do),
 *     follow(id) (optional:
 *     the visitor chose to follow the character that leads them), ruleHolds(id) (optional: whether a house
 *     rule holds for this visitor now; without it every one does), tour (optional: what a guided tour needs of the room,
 *     tour.js createTour(): may(), busy(), ride, follows(id), follow(id), stopFollow(), question(id), ask(id), onChange(state)),
 *     lookUp([x, y, z] of a face) → whether the view turns up to it, lookBack() (both optional: controls.js),
 *     foldRole(on, fresh) (optional: the bubble cannot clear the role-play prompt card, which folds to its badge; off once
 *     the bubble closes; fresh: a new talk begins), autosend (optional: false: what is heard in a free talk waits in the box for
 *     Send), saveAutosend(on) (optional: the student chose)}
 * @returns {Object} {setRoom(root, doc, environment), click(ndc), activate(), posts(), seats(), close(),
 *     update(dt, nowms), applyRemote(list), state(), testBubble(), warn(id, line), areThere(),
 *     distanceOf(id), say(name, line, at), hush(), dispose()}
 */
export const createCharacters = (THREE, env) => {
    // The camera the room is drawn from: a speech bubble follows a head as that camera sees it.
    const viewing = () => (typeof env.view === 'function' && env.view()) || env.camera;
    const raycaster = new THREE.Raycaster();
    const corner = new THREE.Vector3();
    let people = [];
    // The current scene (for what a line points at).
    let scene = null;
    let token = 0;
    let open = null;
    // The last click on a character, {id, at (ms)}: a quick second one while it talks is a poke.
    let lastclick = null;
    // The character this visitor is walking up to, to talk: {person, best (m, the nearest yet), since (s, since then), asked
    // (they wait for the visitor), walked (s, since the last way looked for)}.
    let walkup = null;
    // Who is hidden, and where the people a rule moved stand (setState()): for the people of the room after this one too.
    let wanted = {hidden: new Set(), places: {}};
    // The time of the last frame (ms).
    let moment = 0;
    // Whoever says a line of a talk now.
    const mouth = createSpeaking((id) => !!env.voices && typeof env.voices.speaks === 'function' && env.voices.speaks(id));
    // A line said to somebody of the room that is read in a notice: {id, to, there()} (address()).
    let told = null;
    // The ring on the floor under the one who listens.
    const ring = createListenRing(THREE);

    // The speech bubble: a small dialog over the character's head.
    const bubble = document.createElement('div');
    bubble.className = 'vrroom-npc-bubble d-none';
    bubble.setAttribute('role', 'dialog');
    bubble.dataset.region = 'vrroom-npc-bubble';
    const heading = document.createElement('p');
    heading.className = 'vrroom-npc-name';
    heading.id = 'vrroom-npc-name-' + Math.random().toString(36).slice(2);
    const text = document.createElement('p');
    text.className = 'vrroom-npc-text';
    // What the question engine says of an answer just given in the talk, above what the person says to it.
    const note = document.createElement('p');
    note.className = 'vrroom-npc-note d-none';
    const replies = document.createElement('div');
    replies.className = 'vrroom-npc-replies';
    replies.setAttribute('role', 'group');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-sm btn-light vrroom-npc-close';
    close.textContent = '×';
    // Replies that came or went while the line stands, for screen readers: a live region of its own, as the room's says the
    // task that was done at that same moment.
    const replynews = document.createElement('p');
    replynews.className = 'visually-hidden';
    replynews.setAttribute('aria-live', 'polite');
    bubble.setAttribute('aria-labelledby', heading.id);
    // A free conversation (a character brain): progress, "Thinking...", the student's line, and Continue at its end.
    const free = document.createElement('div');
    free.className = 'vrroom-npc-free d-none';
    const progress = document.createElement('div');
    progress.className = 'progress vrroom-npc-progress';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    const progressbar = document.createElement('div');
    progressbar.className = 'progress-bar';
    progress.append(progressbar);
    const status = document.createElement('p');
    status.className = 'vrroom-npc-status';
    status.setAttribute('aria-live', 'polite');
    const sayform = document.createElement('form');
    sayform.className = 'vrroom-npc-say';
    const saybox = document.createElement('textarea');
    saybox.className = 'form-control vrroom-npc-saybox';
    saybox.rows = 2;
    saybox.maxLength = MAX_SAY;
    const saybutton = document.createElement('button');
    saybutton.type = 'submit';
    saybutton.className = 'btn btn-sm btn-primary vrroom-npc-send';
    const micbutton = document.createElement('button');
    micbutton.type = 'button';
    micbutton.className = 'btn btn-sm btn-secondary vrroom-npc-mic d-none';
    // The character brings up what comes next, where the activity has it.
    const askbutton = document.createElement('button');
    askbutton.type = 'button';
    askbutton.className = 'btn btn-sm btn-secondary vrroom-npc-ask d-none';
    // What is heard is sent by itself, or waits in the box: the student's choice, kept for every room.
    const autolabel = document.createElement('label');
    autolabel.className = 'vrroom-npc-auto d-none';
    const autobox = document.createElement('input');
    autobox.type = 'checkbox';
    autobox.className = 'form-check-input vrroom-npc-autobox';
    autobox.checked = env.autosend !== false;
    const autowords = document.createElement('span');
    autolabel.append(autobox, autowords);
    sayform.append(saybox, saybutton, askbutton, micbutton, autolabel);
    const continuebutton = document.createElement('button');
    continuebutton.type = 'button';
    continuebutton.className = 'btn btn-sm btn-primary vrroom-npc-continue d-none';
    // With a list of goals, how many are met stands beside the bar.
    const goalrow = document.createElement('div');
    goalrow.className = 'vrroom-npc-goals';
    const goalcount = document.createElement('span');
    goalcount.className = 'vrroom-npc-goalcount d-none';
    goalrow.append(progress, goalcount);
    free.append(goalrow, status, sayform, continuebutton);
    // This visitor waits for the character, who is with someone else in the live room: a small hourglass by the name.
    const waitsign = document.createElement('span');
    waitsign.className = 'vrroom-npc-waitsign d-none';
    waitsign.id = heading.id + '-wait';
    waitsign.dataset.region = 'vrroom-npc-waitsign';
    waitsign.setAttribute('role', 'img');
    waitsign.innerHTML = HOURGLASS;
    // The bubble's point, towards the head of the one who listens and speaks (on a phone too, where nothing hovers); beside the
    // bubble in the page, as that scrolls when it is held low and would cut it off.
    const tail = document.createElement('span');
    tail.className = 'vrroom-npc-tail d-none';
    tail.setAttribute('aria-hidden', 'true');
    // A free conversation as a chat: the line is part of it then.
    const chat = createTalkLog(text);
    bubble.append(close, waitsign, heading, note, chat.element, text, replies, replynews, free);
    // On a small stage the text box is one line high, and grows with what stands in it.
    let small = false;
    const growBox = () => {
        saybox.style.height = '';
        if (small) {
            saybox.style.height = (saybox.scrollHeight + saybox.offsetHeight - saybox.clientHeight) + 'px';
        }
    };
    const write = (said) => {
        saybox.value = said;
        growBox();
    };
    const setSmall = (on) => {
        if (small !== on) {
            small = on;
            bubble.classList.toggle('vrroom-npc-small', on);
            saybox.rows = on ? 1 : 2;
            growBox();
        }
    };
    const words = {thinking: '', listening: '', moment: '', speak: '', stop: ''};
    const glitchwords = glitchWords();
    const goalwords = {};
    loadGoalWords(getStrings).then((loaded) => Object.assign(goalwords, loaded)).catch((e) => Log.debug(e));
    // The hint that shows now, as the room gives it, or ''.
    let hint = '';
    let goalmettimer = null;
    // Directions (places.js): the words for where a place is, and the "Where is...?" choice.
    const placewords = {};
    loadWords(getStrings).then((loaded) => Object.assign(placewords, loaded)).catch((e) => Log.debug(e));
    getStrings(['characterthinking', 'charactersend', 'charactermic', 'charactersaybox', 'charactercontinue',
        'characterprogress', 'characterlistening', 'charactermoment', 'characterask', 'characterstop',
        'characterautosend', 'characteryou', 'characterlog'].map((key) => ({key: key,
            component: 'vrroomruntime_builtin'})))
        .then(([thinking, send, mic, sayboxlabel, cont, progresslabel, listening, moment, ask, stop, autosend, you, log]) => {
            words.speak = mic;
            words.stop = stop;
            autowords.textContent = autosend;
            chat.words.you = you;
            chat.element.setAttribute('aria-label', log);
            askbutton.textContent = ask;
            words.thinking = thinking;
            words.moment = moment;
            words.listening = listening;
            saybutton.textContent = send;
            micbutton.textContent = mic;
            saybox.setAttribute('aria-label', sayboxlabel);
            saybox.placeholder = sayboxlabel;
            continuebutton.textContent = cont;
            progress.setAttribute('aria-label', progresslabel);
            return undefined;
        })
        .catch((e) => Log.debug(e));
    // Waiting for a character, and having it: {name} is filled in when it is said.
    const turnwords = {waiting: '', yours: '', follow: '', answer: '', gone: ''};
    // Somebody a rule sends off on foot, for those who cannot see it.
    const footwords = {walks: '', walksto: '', leaves: '', comes: '', joins: ''};
    Object.keys(footwords).forEach((key) => getString('person' + key, 'vrroomruntime_builtin',
        key === 'walksto' ? {name: '{name}', place: '{place}'} : '{name}').then((word) => {
        footwords[key] = word;
        return undefined;
    }).catch((e) => Log.debug(e)));
    getString('persongone', 'vrroomruntime_builtin', '{name}').then((word) => {
        turnwords.gone = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    getString('touranswer', 'vrroomruntime_builtin').then((word) => {
        turnwords.answer = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    getString('personfollow', 'vrroomruntime_builtin', '{name}').then((word) => {
        turnwords.follow = word;
        return undefined;
    }).catch((e) => Log.debug(e));
    ['waiting', 'yours'].forEach((key) => getString('characterturn' + key, 'vrroomruntime_builtin', '{name}').then((word) => {
        turnwords[key] = word;
        return undefined;
    }).catch((e) => Log.debug(e)));
    // A question asked in a talk: where only the page can show it, for a teacher's preview, and when an answer was lost.
    const askwords = {open: '', right: '', wrong: '', failed: ''};
    ['open', 'right', 'wrong', 'failed'].forEach((key) => getString('talkquestion' + key, 'vrroomruntime_builtin').then((word) => {
        askwords[key] = word;
        return undefined;
    }).catch((e) => Log.debug(e)));
    const replywords = {added: '', gone: ''};
    ['added', 'gone'].forEach((key) => getString('characterreply' + key, 'vrroomruntime_builtin', '{reply}').then((word) => {
        replywords[key] = word;
        return undefined;
    }).catch((e) => Log.debug(e)));
    getString('characterclose', 'vrroomruntime_builtin').then((label) => close.setAttribute('aria-label', label))
        .catch((e) => Log.debug(e));
    getString('characterreplies', 'vrroomruntime_builtin').then((label) => replies.setAttribute('aria-label', label))
        .catch((e) => Log.debug(e));
    if (env.stage) {
        env.stage.appendChild(bubble);
        env.stage.appendChild(tail);
    }

    // A line nobody asked for, while the visitor talks to somebody else.
    const aside = createAside(env.stage, (line) => readingTime(line, false), (person, gesture) => {
        leaveOff(person);
        turnToSay(person);
        if (gesture && (!open || person !== open.person) && person.avatar.gesture) {
            person.avatar.gesture(gesture, {});
        }
    });

    // The item a student shows in a conversation (DESIGN-carry-and-show §4): its card beside the bubble for a few
    // seconds. It is said through the live region ("You show: ..."), so the card itself is not read again.
    const itemcard = document.createElement('div');
    itemcard.className = 'vrroom-npc-itemcard vrroom-glass d-none';
    itemcard.dataset.region = 'vrroom-npc-itemcard';
    itemcard.setAttribute('aria-hidden', 'true');
    let itemcardtimer = null;
    if (env.stage) {
        env.stage.appendChild(itemcard);
    }
    const hideItemCard = () => {
        if (itemcardtimer) {
            window.clearTimeout(itemcardtimer);
            itemcardtimer = null;
        }
        itemcard.classList.add('d-none');
    };
    const showItemCard = (itemid) => {
        const item = typeof env.item === 'function' ? env.item(itemid) : null;
        if (!item) {
            return;
        }
        const name = document.createElement('strong');
        name.className = 'vrroom-npc-itemcard-name';
        name.textContent = item.name;
        const body = document.createElement('span');
        body.className = 'vrroom-npc-itemcard-text';
        body.textContent = item.text || '';
        itemcard.replaceChildren(createItemIcon(item.icon), name, body);
        // Beside the bubble where it is now (still showing the line the reply answered), else in the stage's middle.
        itemcard.style.left = '';
        itemcard.style.top = '';
        itemcard.classList.remove('vrroom-npc-itemcard-free');
        if (env.stage && !bubble.classList.contains('d-none')) {
            const s = env.stage.getBoundingClientRect();
            const b = bubble.getBoundingClientRect();
            const width = 224;
            const right = b.right - s.left + 8;
            const left = right + width <= s.width ? right : Math.max(8, b.left - s.left - width - 8);
            itemcard.style.left = Math.round(left) + 'px';
            itemcard.style.top = Math.round(Math.max(8, b.top - s.top)) + 'px';
        } else {
            itemcard.classList.add('vrroom-npc-itemcard-free');
        }
        itemcard.classList.remove('d-none');
        if (itemcardtimer) {
            window.clearTimeout(itemcardtimer);
        }
        itemcardtimer = window.setTimeout(hideItemCard, ITEM_CARD_TIME);
        getString('itemshowing', 'vrroomruntime_builtin', item.name).then((said) => {
            if (env.announce) {
                env.announce(said);
            }
            return undefined;
        }).catch((e) => Log.debug(e));
    };

    const feet = () => (env.position ? env.position() : [0, 0, 0]);
    let postsat = 0;
    // Shared facing (live "world1"): who talks to each character and who waits to (id → [{who: 'me' or a peer id, heard
    // (said so since the last frame), quiet (s since then)}]: the first has it, the others in the order they came), and
    // what the driver says each faces (id → 'me', a peer id or ''), with the last gesture seen.
    const turns = new Map();
    // The patrolling characters on their way to someone who waited (id → {who, left (s), path, to}).
    const coming = new Map();
    let turnsat = null;
    // Who is led by a character another browser walks (id → {who, place (its number), step}), from the driver's shared state.
    const leads = new Map();
    // What this visitor asked for and the driver has not taken up yet: {person, turn, place (its number), since, last (ms)}.
    let asking = null;
    // Who stopped talking to a character lately ('<id> <who>' → when, ms).
    const gone = new Map();
    // Whoever has a line in passing still to say, and who has said theirs ('<room> <id>').
    let passers = [];
    const passed = env.passed || new Set();
    // Of this frame, for the rounds: everyone's feet; for those who walk (looked: found out already) also how the people move
    // (rounds.js givesWay()), and the pairs who talk.
    let crowd = [];
    let looked = false;
    let movers = [];
    let talks = [];
    const faces = new Map();
    const seengesture = new Map();

    /**
     * Whether characters face one person for everyone now.
     *
     * @returns {boolean}
     */
    const sharedFacing = () => typeof env.shared === 'function' && env.shared();

    /**
     * Where someone's feet are: 'me' this visitor, else a peer (env.where), or null.
     *
     * @param {string} who
     * @returns {number[]|null}
     */
    const whereIs = (who) => {
        if (!who) {
            return null;
        }
        if (who === 'me') {
            return feet();
        }
        return typeof env.where === 'function' ? env.where(who) : null;
    };

    /**
     * Who has a character now ('me', a peer id or '').
     *
     * @param {string} id
     * @returns {string}
     */
    const talkerOf = (id) => (turns.has(id) ? turns.get(id)[0].who : '');

    /**
     * A patrolling character no longer walks up to anyone: its round goes on from where it is, on a new path.
     *
     * @param {string} id
     */
    const endComing = (id) => {
        const person = people.find((q) => q.data.id === id);
        if (coming.delete(id) && person && person.patrol) {
            person.patrol.path = null;
            person.patrol.aside = false;
        }
    };

    /**
     * Give a character to one of those who wait for it (a patrolling one walks up to them).
     *
     * @param {string} id
     * @param {number} index Where they are in its list.
     */
    const giveTo = (id, index) => {
        const list = turns.get(id);
        list.unshift(...list.splice(index, 1));
        coming.set(id, {who: list[0].who, left: COME_MAX, path: null, to: null});
    };

    /**
     * Keep only some of those who talk to a character or wait to. When the one who had it is gone, the one who has waited
     * longest, of those heard lately, has it.
     *
     * @param {string} id
     * @param {Function} stays (who) → boolean
     */
    const keepTurns = (id, stays) => {
        const was = talkerOf(id);
        const list = (turns.get(id) || []).filter((turn) => {
            const kept = stays(turn.who);
            if (!kept) {
                gone.set(id + ' ' + turn.who, turnsat || 0);
            }
            return kept;
        });
        if (!list.length) {
            turns.delete(id);
            endComing(id);
            return;
        }
        turns.set(id, list);
        if (list[0].who !== was) {
            giveTo(id, Math.max(0, list.findIndex((turn) => turn.quiet < TALK_QUIET)));
        }
    };

    /**
     * Count how long each has been quiet (a talker in another browser says so again every 2 s, live/worldsync FULL_MS); one
     * quiet for TALK_QUIET seconds gives way to whoever waits, and goes to the end.
     *
     * @param {number} nowms Milliseconds: not the frames' own dt, so it is as long at two frames a second as at sixty.
     */
    const countTurns = (nowms) => {
        const gap = turnsat === null ? 0 : Math.max(0, (nowms - turnsat) / 1000);
        const step = Math.min(QUIET_STEP, gap);
        turnsat = nowms;
        gone.forEach((at, key) => (nowms - at > GONE_FOR ? gone.delete(key) : null));
        turns.forEach((list, id) => {
            if (gap >= TALK_QUIET && list[0].who === 'me' && list.length > 1) {
                // This browser itself stood still (a hidden tab, a sleeping laptop): the others have gone on without it.
                giveTo(id, 1);
                list.push(...list.splice(1, 1));
            }
            list.forEach((turn) => {
                turn.quiet = turn.heard || turn.who === 'me' ? 0 : turn.quiet + step;
                turn.heard = false;
            });
            const next = list[0].quiet < TALK_QUIET ? -1 : list.findIndex((turn) => turn.quiet < TALK_QUIET);
            if (next > 0) {
                giveTo(id, next);
                list.push(...list.splice(1, 1));
            }
        });
    };

    /**
     * Whom a character leads now, in whichever browser it is walked.
     *
     * @param {Object} person The character.
     * @returns {Object|null} {who, step, place (its number)}, or null: nobody (on its way home too)
     */
    const ledBy = (person) => {
        const led = leadNow(person);
        return led && led.step !== 'home' ? led : null;
    };

    /**
     * What a character that leads the way does now, home again included, in whichever browser it is walked: this one (kept
     * aside while a cut scene here has it), or another (the shared state).
     *
     * @param {Object} person The character.
     * @returns {Object|null} {who, step, place (its number: places.js pointable())}
     */
    const leadNow = (person) => {
        const own = person.lead || (person.scripted && person.scripted.lead) || null;
        return own ? {who: own.who, step: own.step, place: pointable(scene).indexOf(own.place.id)}
            : leads.get(String(person.data.id)) || null;
    };

    /**
     * Whether a character is on its way with someone else: what this visitor does with it then is no gesture of its own.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const withOther = (person) => {
        const led = ledBy(person);
        return !!led && led.who !== 'me';
    };

    /**
     * Whether this visitor waits for the character they have open, who is with someone else.
     *
     * @returns {boolean}
     */
    const waitsNow = () => {
        const led = open && !open.unasked && sharedFacing() ? ledBy(open.person) : null;
        if (led) {
            // It is on its way with someone: with this visitor, or not.
            return led.who !== 'me';
        }
        const list = open && !open.unasked && sharedFacing() ? turns.get(open.person.data.id) || [] : [];
        return list.findIndex((turn) => turn.who === 'me') > 0;
    };

    /**
     * Show whether this visitor waits, and say so to screen readers when it changes.
     *
     * @param {string} [line] A line being said now: the news goes with it (the live region holds one text).
     * @param {boolean} [settled] Whether this visitor has had the character for YOURS_AFTER, if they waited before.
     */
    const showWaiting = (line = '', settled = false) => {
        const waits = waitsNow() || (!!open && !!open.waits && !settled);
        const changed = !!open && !!open.waits !== waits;
        waitsign.classList.toggle('d-none', !waits);
        bubble.classList.toggle('vrroom-npc-waiting', waits);
        bubble.setAttribute('aria-labelledby', heading.id + (waits ? ' ' + waitsign.id : ''));
        if (open) {
            open.waits = waits;
        }
        const name = open ? open.person.name : '';
        const news = changed ? (waits ? turnwords.waiting : turnwords.yours).replace('{name}', () => name) : '';
        if (waits) {
            const label = turnwords.waiting.replace('{name}', () => name);
            waitsign.setAttribute('aria-label', label);
            waitsign.title = label;
        }
        const said = [line, news].filter((part) => part).join(' ');
        if (said && env.announce) {
            env.announce(said);
        }
    };

    /**
     * The driver's choice of whom a character faces: its talker, else the nearest person within NEAR, else nobody.
     *
     * @param {Object} person
     * @returns {string} 'me', a peer id or ''
     */
    const chooseFace = (person) => {
        const talker = talkerOf(person.data.id);
        if (talker && whereIs(talker)) {
            return talker;
        }
        const everyone = [{id: 'me', feet: feet()}].concat(typeof env.everyone === 'function' ? env.everyone() || [] : []);
        let best = '';
        let bestd = NEAR;
        everyone.forEach((who) => {
            if (!who || !Array.isArray(who.feet)) {
                return;
            }
            const d = Math.hypot(who.feet[0] - person.at[0], who.feet[2] - person.at[2]);
            if (d <= bestd && Math.abs(who.feet[1] - person.at[1]) < 1.5) {
                best = who.id;
                bestd = d;
            }
        });
        return best;
    };

    /**
     * Everyone's feet in the room (the visitor's first).
     *
     * @returns {number[][]}
     */
    const everyone = () => (typeof env.people === 'function' ? env.people() : [feet()]);

    /**
     * Whether a character on a round waits for this visitor, who walks up to it.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const waitsForMe = (person) => !!walkup && walkup.asked && walkup.person === person;

    /**
     * Whether somebody stands in the way of those this browser walks: a hidden one only in a live room, where the others may
     * see them.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const inWay = (person) => !person.hidden || isLive();

    /**
     * Whether somebody is to be seen in the room: also one who is on the way out by a rule, but not yet one who waits in the
     * door for the one before them (onfoot.js).
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isThere = (person) => (person.walk ? person.walk.held === null : !person.hidden);

    /** @returns {boolean} Whether the visitor asked for less motion. */
    const isCalm = () => typeof env.reduced === 'function' && env.reduced();

    /**
     * Whether one can stand at a point.
     *
     * @param {number[]} point
     * @returns {boolean}
     */
    const canStand = (point) => (typeof env.canStand === 'function' ? !!env.canStand(point) : true);

    /**
     * What those who walk in this frame need to know of the others: how the room's people move, and who talks to whom.
     */
    const lookRound = () => {
        if (looked) {
            return;
        }
        looked = true;
        movers = [];
        people.forEach((q, i) => {
            const way = outing(q) || q.walk;
            // Whom a cut scene has stands where it put them.
            const walks = !q.scripted && (way ? !!way.walks : !!q.patrol && q.patrol.state === STATES.walking);
            const yaw = q.facing * Math.PI / 180;
            q.mover = {person: q, order: way ? -1 : i, x: q.at[0], y: q.at[1], z: q.at[2],
                vx: walks ? Math.sin(yaw) * paceOf(q) : 0, vz: walks ? Math.cos(yaw) * paceOf(q) : 0};
            // Somebody who sits is no farther in the way than their chair, which the paths go round.
            if (!q.seated && inWay(q)) {
                movers.push(q.mover);
            }
        });
        talks = [];
        // Not while one of them is still on the way to the other.
        const addTalk = (person, who) => {
            if (who && Math.hypot(who[0] - person.at[0], who[2] - person.at[2]) <= AWAY) {
                talks.push({person: person, feet: [who, person.at]});
            }
        };
        turns.forEach(([first], id) => {
            const person = people.find((q) => q.data.id === id);
            if (person && first.quiet < TALK_QUIET && !(first.who === 'me' && waitsForMe(person))) {
                addTalk(person, whereIs(first.who));
            }
        });
        if (open && !open.unasked && !talks.some((one) => one.person === open.person)) {
            addTalk(open.person, feet());
        }
    };

    /**
     * The way somebody on a round goes on, which is not always the way they face: they may have stood turned to somebody.
     *
     * @param {Object} person The character.
     * @param {number[][]} path Their way.
     * @returns {number} Degrees, as an item's rotation y.
     */
    const headingOf = (person, path) => {
        const next = path.find((q) => Math.hypot(q[0] - person.at[0], q[2] - person.at[2]) > 0.05);
        return next ? bearingTo(person, next) : person.facing;
    };

    /**
     * A way for somebody on a round past two who talk and are in their way, looked for now and then only: the talk may be long.
     *
     * @param {Object} person The character.
     * @param {Object} t Its patrol.
     * @param {number[][]} talk The feet of the two.
     * @returns {number[][]|null}
     */
    const passTalk = (person, t, talk) => {
        if (moment < t.tries) {
            return null;
        }
        const round = roundTalk(person.at, t.path[betweenThem(person.at, t.path, talk)], talk, canStand,
            (from) => pathTo(from, t.points[t.index]));
        t.wait = round ? TRY_AGAIN : Math.min(TRY_MOST, t.wait * 2);
        t.tries = moment + t.wait;
        return round;
    };

    /**
     * Whether somebody on a round does not simply walk on now, because of the others. Where there is a way round them, their
     * path takes it.
     *
     * @param {Object} person The character.
     * @param {Object} t Its patrol.
     * @returns {string} 'visitor' (one is right before them), 'person' (one of the room's people is in the way), 'talk' (two who
     *     talk are), 'taken' (somebody stands at the point they go to, and they are nearly there) or '' (they walk on)
     */
    const standsFor = (person, t) => {
        lookRound();
        const {at} = person;
        const yaw = headingOf(person, t.path);
        const isAhead = (q) => inFront(person, q, YIELD, yaw);
        if (crowd.some(isAhead)) {
            return 'visitor';
        }
        if (moment >= t.passes && people.some((q) => (q.lead || q.hidden) && q !== person && inWay(q) && isAhead(q.at))) {
            return 'person';
        }
        const talk = talks.find((one) => one.person !== person && betweenThem(at, t.path, one.feet) >= 0);
        if (talk) {
            const round = passTalk(person, t, talk.feet);
            if (round) {
                // It leads to the point itself, also for one who was stepping aside.
                Object.assign(t, {path: round, aside: false});
            }
            return round ? '' : 'talk';
        }
        t.wait = TRY_AGAIN / 2;
        if (moment < t.passes || !t.path.some((q) => Math.hypot(q[0] - at[0], q[2] - at[2]) > 0.05)) {
            return '';
        }
        const way = yaw * Math.PI / 180;
        Object.assign(person.mover, {vx: Math.sin(way) * paceOf(person), vz: Math.cos(way) * paceOf(person)});
        if (givesWay(person.mover, movers)) {
            return 'person';
        }
        const standing = movers.filter((one) => one.person !== person && !one.vx && !one.vz).map((one) => one.person.at);
        if (!t.aside && standing.some((q) => isTaken(at, t.path, q))) {
            return 'taken';
        }
        if (!standing.some((q) => inTheWay(at, t.path, q))) {
            return '';
        }
        const round = roundThem(at, t.path, standing, canStand);
        t.path = round || t.path;
        return round ? '' : 'person';
    };

    /**
     * Run a patrol for one frame (the driving browser): pause at a point, stop for a talker, give way or step round whoever
     * is in the way, else walk on along the path to the next point.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @param {number} nowms Milliseconds.
     */
    const drive = (person, dt, nowms) => {
        const t = person.patrol;
        if (t.resume) {
            t.resume = false;
            t.index = resumeIndex(t.points, person.at, person.facing);
            t.until = t.state === STATES.pausing ? nowms + 1000 : 0;
            // Still at the point where another browser had them stop.
            if (t.here >= 0 && Math.hypot(t.points[t.here][0] - person.at[0], t.points[t.here][2] - person.at[2]) > 1) {
                t.here = -1;
            } else if (t.here >= 0 && t.state === STATES.pausing) {
                t.index = (t.here + 1) % t.points.length;
            }
        }
        if (comes(person, t, dt)) {
            t.here = -1;
            return;
        }
        if (holds(person, t, dt, nowms)) {
            return;
        }
        t.here = -1;
        if (!t.path) {
            t.path = pathTo(person.at, t.points[t.index]);
        }
        const why = standsFor(person, t);
        if (why === 'taken') {
            arrive(person, nowms);
            return;
        }
        if (why) {
            t.state = STATES.still;
            Object.assign(person.mover, {vx: 0, vz: 0});
            t.blocked += why === 'talk' ? 0 : dt;
            if (t.blocked < YIELD_AFTER) {
                return;
            }
            // Step aside, never in between two who talk, then find the way on again. One of the room's people is walked past where
            // there is no room to; before a visitor they turn round, and go on to the point after this one.
            const beside = asideOf(person.at, headingOf(person, t.path), ASIDE, (point) => canStand(point)
                && !talks.some((one) => one.person !== person && stepsBetween(person.at, point, one.feet)));
            if (!beside && why === 'visitor') {
                Object.assign(t, {blocked: 0, aside: false, path: null, index: (t.index + 1) % t.points.length});
                return;
            }
            if (beside) {
                t.path = [beside];
                t.aside = true;
            }
            t.passes = nowms + PATIENCE * 1000;
        }
        t.blocked = 0;
        const moved = walkOnFloor(t.path, person.at, paceOf(person) * dt);
        person.at = moved.at;
        if (moved.heading !== null) {
            person.facing = moved.heading * 180 / Math.PI;
        }
        t.path = moved.points;
        t.state = STATES.walking;
        if (moved.arrived) {
            arrive(person, nowms);
        }
        pose(person);
    };

    /**
     * Whether somebody on a round has nothing to do with this visitor now, nor with anybody else: only then need they not be
     * drawn while nobody sees them.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isByThemselves = (person) => !(isMovedByOthers(person) || person.fade || person.gaze || person.gazed || person.warned
        || person.pointing || turns.has(person.data.id) || coming.has(person.data.id) || waitsForMe(person)
        || (open && open.person === person) || speaks(person));

    /**
     * Find out whom on a round nobody here sees. Whoever comes in sight stands at once where they are by now.
     */
    const watchSight = () => {
        if (typeof env.sees !== 'function') {
            return;
        }
        people.forEach((person) => {
            if (!person.patrol) {
                return;
            }
            const was = person.unseen;
            person.unseen = !!person.avatar && isByThemselves(person) && (!!person.hidden || !(env.sees(person.at)
                || (person.drawn && env.sees(person.drawn))));
            if (was && !person.unseen) {
                pose(person);
            }
        });
    };

    /**
     * Somebody on a round leaves off what they do at a point. Whoever has them make another gesture, or takes them away, calls
     * this first, or that gesture would be let go of instead.
     *
     * @param {Object} person The character.
     */
    const leaveOff = (person) => {
        const t = person.patrol;
        if (!t || !t.doing) {
            return;
        }
        if (t.acting > moment) {
            endAct(person.avatar);
        }
        if (t.eyes && person.avatar && person.avatar.lookAt) {
            person.avatar.lookAt(null);
        }
        Object.assign(t, {doing: null, acting: 0, eyes: null, target: null, whom: null});
    };

    /**
     * Somebody on a round comes to a point where there is something to do.
     *
     * @param {Object} person The character.
     * @param {Object} stop rounds.js stopOf()
     * @param {number} nowms Milliseconds.
     */
    const takeUp = (person, stop, nowms) => {
        const whom = typeof stop.look === 'string' ? people.find((q) => String(q.data.id) === stop.look && q !== person) : null;
        // (Whom they look at: atStop() finds out where they are.)
        const target = whom ? null : stop.look && lookPoint(stop.look, scene, person.at, stop.act === 'bend');
        Object.assign(person.patrol, {doing: stop, acting: 0, times: 0, again: nowms + ACT.settle, turned: false,
            whom: whom || null, target: target || null});
    };

    /**
     * What somebody on a round does at the point they stand at, for one frame: they turn to what they look at, and begin, end
     * and rest from their act.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @param {number} nowms Milliseconds.
     * @param {boolean} driving Whether this browser drives them: the others' turns come with their poses.
     */
    const atStop = (person, dt, nowms, driving) => { // eslint-disable-line complexity
        const t = person.patrol;
        const stop = t.state === STATES.pausing && t.here >= 0 ? t.stops[t.here] : null;
        // Talked to in this browser before the driver has heard of it, or saying a line: nothing else meanwhile.
        const busy = !!stop && ((!!open && open.person === person) || waitsForMe(person) || !!talkerOf(person.data.id)
            || speaks(person));
        const doing = stop && !busy && (stop.act || stop.look) ? stop : null;
        if (t.doing !== doing) {
            leaveOff(person);
            if (doing) {
                takeUp(person, doing, nowms);
            }
        }
        if (!doing) {
            return;
        }
        if (t.whom && !isThere(t.whom)) {
            t.target = null;
            t.turned = false;
        } else if (t.whom) {
            // Where they are by now.
            t.target = t.target || [0, 0, 0];
            t.target[0] = t.whom.at[0];
            t.target[1] = headOf(t.whom);
            t.target[2] = t.whom.at[2];
        }
        if (driving) {
            // With nothing to look at, the way they came: they may have turned to somebody meanwhile.
            const want = t.target ? bearingTo(person, t.target) : t.faces;
            const off = Math.abs(((want - person.facing) % 360 + 540) % 360 - 180);
            // Somebody who walks by is followed with the eyes, and with the body once the neck goes no further.
            if (t.turned ? off > STOP_TURN : off > 1) {
                t.turned = turnTowards(person, want, dt / 2);
            } else {
                t.turned = true;
            }
        }
        if (person.unseen || isCalm() || !person.avatar || !person.avatar.gesture) {
            if (t.acting > nowms) {
                endAct(person.avatar);
            }
            t.acting = 0;
            return;
        }
        const step = actStep(t, doing, nowms);
        if (step === 'end') {
            endAct(person.avatar);
            t.acting = 0;
            t.again = Infinity;
        } else if (step === 'start') {
            // The same seed in every browser of a live room: the same movement.
            person.avatar.gesture(doing.act, {seed: (Number(person.key.slice(2)) * 7 + t.here) * 13 + t.times,
                looking: !!t.target});
            t.acting = nowms + doing.ms;
            t.again = nextAct(nowms, doing.ms);
            t.times++;
        }
    };

    /**
     * The eyes of somebody who does something at a point of their round: on what they look at, and between two acts on whoever
     * is near.
     *
     * @param {Object} person The character.
     * @param {boolean} driving Whether this browser drives them.
     * @returns {boolean} false: they do nothing there
     */
    const eyesAtStop = (person, driving) => {
        const t = person.patrol;
        if (!t || !t.doing) {
            return false;
        }
        let near = null;
        if (t.acting <= moment && !sharedFacing()) {
            near = hears(person, null) ? feet() : null;
        } else if (t.acting <= moment && driving) {
            near = whereIs(chooseFace(person));
        }
        const to = near || t.target;
        if (!person.avatar.lookAt) {
            return true;
        }
        if (!to) {
            if (t.eyes) {
                person.avatar.lookAt(null);
                t.eyes = null;
            }
            return true;
        }
        const y = near ? near[1] + HEAD : to[1];
        if (!t.eyes || t.eyes[0] !== to[0] || t.eyes[1] !== y || t.eyes[2] !== to[2]) {
            t.eyes = [to[0], y, to[2]];
            person.avatar.lookAt(t.eyes);
        }
        return true;
    };

    /**
     * Somebody on a round, for a visitor alone in a room who wants no motion: they stand at their own place, once a talk with
     * them is over.
     *
     * @param {Object} person The character.
     */
    const standStill = (person) => {
        const t = person.patrol;
        Object.assign(t, {real: null, path: null, resume: true, here: -1, state: STATES.still});
        const {at, yaw} = person.post;
        if ((open && open.person === person) || waitsForMe(person)) {
            return;
        }
        if (person.at[0] !== at[0] || person.at[1] !== at[1] || person.at[2] !== at[2]) {
            person.at = at.slice();
            person.facing = yaw;
            pose(person);
        }
    };

    /**
     * Where somebody is for everybody else, also when they are shown elsewhere here (showCalm()).
     *
     * @param {Object} person The character.
     * @returns {number[]}
     */
    const trulyAt = (person) => (person.patrol && person.patrol.real ? person.patrol.real.at : person.at);

    /**
     * Before a frame of the rounds, and before something else takes them from it: somebody shown elsewhere (showCalm()) is where
     * the round has them again.
     *
     * @param {Object} person The character.
     */
    const toRound = (person) => {
        const t = person.patrol;
        if (!t || !t.real) {
            return;
        }
        t.shown.facing = person.facing;
        person.at = t.real.at;
        const talker = t.state === STATES.still ? whereIs(talkerOf(person.data.id)) : null;
        person.facing = talker ? bearingTo(person, talker) : t.real.facing;
        t.real = null;
    };

    /**
     * After a frame of the rounds of a live room, for a visitor who wants no motion: somebody shows at the point they are at or
     * on the way to, and never between two. Whom this visitor talks to stays where the talk is.
     *
     * @param {Object} person The character.
     */
    const showCalm = (person) => {
        const t = person.patrol;
        const pauses = t.state === STATES.pausing;
        const index = pauses && t.here >= 0 ? t.here : t.index;
        const stays = !!t.shown && ((!!open && open.person === person) || waitsForMe(person));
        const comes = !t.shown || (!stays && t.shown.index !== index);
        t.real = {at: person.at, facing: person.facing};
        if (comes) {
            const from = t.points[(index + t.points.length - 1) % t.points.length];
            const to = t.points[index];
            t.shown = {index: index, facing: Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI};
        }
        person.at = t.points[t.shown.index].slice();
        person.facing = pauses && !stays ? t.real.facing : t.shown.facing;
        pose(person);
    };

    /**
     * One frame of the rounds.
     *
     * @param {Object[]} walkers Who is on a round and not on the way with somebody.
     * @param {boolean} driving Whether this browser drives them.
     * @param {number} dt Seconds.
     * @param {number} nowms Milliseconds.
     */
    const stepRounds = (walkers, driving, dt, nowms) => {
        const live = isLive();
        if (isCalm() && !live) {
            walkers.forEach((person) => {
                standStill(person);
                atStop(person, dt, nowms, false);
            });
            return;
        }
        walkers.forEach(toRound);
        looked = false;
        crowd = driving && walkers.length ? everyone() : [];
        // (Whoever is shown elsewhere than the round has them is not drawn on the way.)
        const elsewhere = isCalm();
        walkers.forEach((person) => {
            const t = person.patrol;
            t.owed += dt;
            // Alone in the room, somebody nobody sees is moved on now and then; in a live room others may see them.
            if (person.unseen && driving && !live && t.owed < COARSE) {
                return;
            }
            const step = t.owed;
            t.owed = 0;
            const {unseen} = person;
            person.unseen = unseen || elsewhere;
            if (driving) {
                drive(person, step, nowms);
            } else {
                follow(person, step);
            }
            atStop(person, step, nowms, driving);
            person.unseen = unseen;
        });
    };

    /**
     * After the rounds have been sent to the others.
     *
     * @param {Object[]} walkers Who is on a round and not on the way with somebody.
     */
    const showRounds = (walkers) => {
        if (isCalm() && isLive()) {
            walkers.forEach(showCalm);
        } else {
            walkers.forEach((person) => {
                person.patrol.shown = null;
            });
        }
    };

    /**
     * A line in passing: said once by somebody who has nothing else to say, when the visitor is near and sees them and the room,
     * and nobody else talks.
     */
    const sayPassing = () => {
        if (!passers.length || open || aside.speaker() || tour.running() || (env.filming && env.filming())
                || (env.tour && env.tour.busy && env.tour.busy())) {
            return;
        }
        const floor = feet()[1];
        const person = passers.find((q) => {
            if (!q.avatar || q.hidden || q.scripted || !isThere(q)) {
                return false;
            }
            corner.set(q.at[0], headOf(q), q.at[2]).project(viewing());
            return passes({far: distance(q), up: floorOf(q) - floor, said: false, busy: false,
                seen: corner.z < 1 && Math.abs(corner.x) < 1 && Math.abs(corner.y) < 1})
                && (typeof env.seesPast !== 'function' || env.seesPast(viewing().getWorldPosition(new THREE.Vector3()).toArray(),
                    [q.at[0], headOf(q), q.at[2]]));
        });
        if (!person || (typeof env.watched === 'function' && !env.watched())
                || (typeof env.heard === 'function' && people.some((q) => env.heard(String(q.data.id))))) {
            return;
        }
        passers = passers.filter((q) => q !== person);
        passed.add(scene.id + ' ' + person.data.id);
        const line = passingLine(person.data);
        aside.say(person, typeof env.fill === 'function' ? env.fill(line) : line, '', '', false);
    };

    /**
     * Whether a step takes a character out of the reach of someone who waits for it.
     *
     * @param {Object} person The character.
     * @param {number[]} at Where the step goes.
     * @returns {boolean}
     */
    const leavesOthers = (person, at) => (turns.get(person.data.id) || []).slice(1).some((turn) => {
        const q = whereIs(turn.who) || at;
        const d = (from) => Math.hypot(q[0] - from[0], q[2] - from[2]);
        return d(at) > WITHIN && d(at) > d(person.at);
    });

    /**
     * The way up to someone who waited, or none ([]) when the way round would take the character out of their reach first (a
     * long counter between them): it talks from where it is.
     *
     * @param {Object} person The character.
     * @param {number[]} to Their feet.
     * @param {number} far How far off they are (m).
     * @returns {number[][]|null} The points to walk, or null: no way found
     */
    const wayTowards = (person, to, far) => {
        const found = typeof env.findPath === 'function' ? env.findPath(person.at, to) : null;
        const points = found && Array.isArray(found.points) ? found.points.slice(1) : null;
        return points && points.some((q) => Math.hypot(to[0] - q[0], to[2] - q[2]) > Math.max(WITHIN, far)) ? [] : points;
    };

    /**
     * Walk up to the person who waited for a patrolling character, for one frame: round the furniture, to COME_TO from
     * them, or as near as it can without going away from others who wait. With no way there it stays where it is.
     *
     * @param {Object} person The character.
     * @param {Object} t Its patrol.
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it is on its way.
     */
    const comes = (person, t, dt) => {
        const id = person.data.id;
        const way = coming.get(id);
        if (!way) {
            return false;
        }
        const to = talkerOf(id) === way.who ? whereIs(way.who) : null;
        const far = to ? Math.hypot(to[0] - person.at[0], to[2] - person.at[2]) : 0;
        way.left -= dt;
        if (to && (!way.path || Math.hypot(to[0] - way.to[0], to[2] - way.to[2]) > 0.5)) {
            way.path = wayTowards(person, to, far);
            if (!way.path && way.left > COME_MAX - LOOK_AGAIN) {
                // No way yet: the room's grid may still be made anew, now that it stands here. It turns to them meanwhile.
                t.state = STATES.still;
                return true;
            }
            way.path = way.path || [];
            way.to = to.slice();
        }
        if (far <= COME_TO + 0.01 || way.left <= 0 || !way.path.length || Math.abs(to[1] - person.at[1]) > 1.5) {
            endComing(id);
            return false;
        }
        // In its way: seen from where it goes, not from where its body has turned meanwhile.
        const next = way.path.find((q) => Math.hypot(q[0] - person.at[0], q[2] - person.at[2]) > 0.05) || to;
        if (everyone().some((q) => inFront(person, q, YIELD, bearingTo(person, next)))) {
            t.state = STATES.still;
            return true;
        }
        // Never nearer than COME_TO, however long the frame.
        const moved = walkOnFloor(way.path, person.at, Math.min(WALK * dt, far - COME_TO));
        if (leavesOthers(person, moved.at)) {
            endComing(id);
            return false;
        }
        person.at = moved.at;
        if (moved.heading !== null) {
            person.facing = moved.heading * 180 / Math.PI;
        }
        way.path = moved.points;
        t.state = STATES.walking;
        pose(person);
        return true;
    };

    /**
     * What takes a character away from its post with someone, in the browser that drives it: leading the way, or a tour.
     *
     * @param {Object} person The character.
     * @returns {Object|null} {walks, home: {at, facing}}
     */
    const outing = (person) => person.lead || person.tour || null;

    /** Whether this browser has sent where its characters are, and not yet that there is nothing more to send. */
    let sent = false;

    /**
     * Send where the characters are that are not at their posts: those on their way with someone first, then the rounds. Only
     * the driving browser does. When there is none left, or this browser stops driving, it says so once: positions sent on
     * and on would keep it looking like the driver (live/driver).
     *
     * @param {boolean} driving
     */
    const publishAway = (driving) => {
        if (typeof env.publish !== 'function') {
            return;
        }
        // (Alone in a room there is nobody to send it to.)
        const alone = typeof env.live === 'function' && !env.live();
        const out = driving && !alone ? people.filter((q) => outing(q) && !q.scripted)
            .concat(people.filter((q) => q.patrol && !outing(q) && !q.scripted)) : [];
        if (out.length || sent) {
            sent = out.length > 0;
            env.publish(sent ? out.map((q) => [q.key, q.at[0], q.at[1], q.at[2], Math.round(((q.facing % 360) + 540) % 360) - 180,
                outing(q) ? STATES[outing(q).walks ? 'walking' : 'still']
                    : sentState(q.patrol.state, STATES.pausing, q.patrol)]) : null);
        }
    };

    /**
     * Show a standing character that the driving browser walks about: where it says, then back at its own post.
     *
     * @param {Object} person The character (person.away = {home: {at, facing}, back}).
     * @param {number} dt Seconds.
     */
    const followAway = (person, dt) => {
        const {home, back} = person.away;
        if (back) {
            person.remote = {position: home.at, yaw: home.facing, st: STATES.still, at: Date.now(), velocity: null};
        }
        if (!person.remote) {
            // This browser walked it until now, and the next one has not said where it is yet.
            return;
        }
        glide(person, dt);
        const turn = Math.abs(((home.facing - person.facing + 540) % 360) - 180);
        if (back && Math.hypot(home.at[0] - person.at[0], home.at[2] - person.at[2]) < 0.02 && turn < 1) {
            Object.assign(person, {at: home.at.slice(), facing: home.facing, away: null, remote: null});
            pose(person);
        }
    };

    /**
     * The way back to a character's post, as the last step of leading someone.
     *
     * @param {Object} person The character.
     * @param {Object} home {at, facing}
     * @returns {Object} person.lead
     */
    const homeward = (person, home) => ({who: '', place: {id: ''}, path: pathTo(person.at, home.at), looked: 0, ahead: false,
        step: 'home', waited: 0, closest: null, fresh: false, after: 0, blocked: 0, pace: LEAD.slow, theirs: 0, last: null,
        walks: false, home: home});

    /**
     * The driving changed hands: what this browser walked, the next one walks now, and what it has shown away from its post, it
     * takes home, unless the outing goes on (whoever knows of it has set person.lead or person.tour by then).
     *
     * @param {boolean} driving
     */
    const handOver = (driving) => {
        if (driving) {
            catchUp();
        }
        changeHands(driving);
    };

    /**
     * Before this browser walks what another one has walked until now: stand where that one last said it is, even if this page
     * has not come to show it there yet (it came in a moment ago, or draws slowly).
     */
    const catchUp = () => people.filter((q) => q.remote && !q.scripted).forEach((q) => {
        const {position, yaw, at} = q.remote;
        if (Date.now() - at < REMOTE_FRESH && Math.hypot(position[0] - q.at[0], position[2] - q.at[2]) > 1) {
            Object.assign(q, {at: position.slice(), facing: yaw});
            if (q.patrol) {
                Object.assign(q.patrol, {path: null, resume: true});
            }
            pose(q);
        }
        q.remote = null;
    });

    /**
     * What changes hands with the driving (handOver()).
     *
     * @param {boolean} driving
     */
    const changeHands = (driving) => people.filter((q) => (driving ? q.away || leads.has(String(q.data.id)) : outing(q))
        && !q.scripted).forEach((q) => {
        if (!driving) {
            if (q.lead) {
                leads.set(String(q.data.id), leadNow(q));
            }
            q.away = q.patrol ? null : {home: outing(q).home, seen: Date.now(), back: false};
            Object.assign(q, {lead: null, tour: null});
            return;
        }
        if (!outing(q) && tour.goesOn(String(q.data.id))) {
            // On a tour with the room: it goes on from here.
            const {away} = q;
            Object.assign(q, {away: null, remote: null});
            tour.takeOver(String(q.data.id), away ? away.home : null);
        }
        if (!outing(q)) {
            takeOver(q, q.away ? q.away.home : {at: q.at.slice(), facing: q.facing});
        }
        if (!outing(q) && q.away) {
            q.lead = homeward(q, q.away.home);
        }
        Object.assign(q, {away: null, remote: null});
    });

    /**
     * Whether something else moves and turns a character now: a cut scene (script()), its way with someone (guide(), or the
     * browser that drives it: followAway()), a rule (onfoot.js), the visitor it walks with (companion.js), or its round.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isMoved = (person) => isMovedByOthers(person) || (!!person.patrol && person.patrol.state === STATES.walking);

    /**
     * Whether anything but its own round moves a character now.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isMovedByOthers = (person) => !!person.scripted || !!outing(person) || !!person.away || !!person.walk || !!person.along;

    /**
     * The posts the walker stops at move with the characters that walk (at most twice a second).
     *
     * @param {number} nowms Milliseconds.
     */
    const movePosts = (nowms) => {
        if (nowms - postsat > 500 && env.onPosts) {
            postsat = nowms;
            env.onPosts();
        }
    };

    /**
     * Whether a character can lead the visitor somewhere now: one that leads, on its feet, with nobody else to lead, in a
     * room of one's own (step 1: in a live room it points).
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const canLead = (person) => person.data.leads === true && !person.seated && !person.scripted && !person.walk && !!person.avatar
        && (typeof env.canLead !== 'function' || env.canLead());

    /**
     * The way a character would lead the visitor to a place.
     *
     * @param {Object} person The character.
     * @param {string} id The place.
     * @returns {Object|null} {place, points}, or null: it cannot, or there is no way on foot
     */
    const leadWay = (person, id) => {
        const from = trulyAt(person);
        // A line may lead to somebody who does not talk, though nobody is offered the way to them.
        const place = canLead(person) ? placesNow(person).find((p) => p.id === id)
            || placesNow(person, false).find((p) => p.id === id) : null;
        const points = place && typeof env.findPath === 'function'
            ? wayTo(from, place, env.findPath, env.canStand || (() => true)) : null;
        return points && !crosses([from].concat(points), closedZones(id)) ? {place: place, points: points} : null;
    };

    /**
     * The way a character would lead this visitor to a place, if they may ask it now: it is with nobody else.
     *
     * @param {Object} person The character.
     * @param {string} id The place.
     * @returns {Object|null} As leadWay().
     */
    const askWay = (person, id) => {
        return (open && open.person === person && waitsNow()) || withOther(person) ? null : leadWay(person, id);
    };

    /**
     * The way to a place someone in another browser asked for, by its number in the room.
     *
     * @param {Object} person The character.
     * @param {number} place places.js pointable().
     * @returns {Object|null} {place, points}, or null: no such place, or no way on foot
     */
    const wayByNumber = (person, place) => {
        const id = canLead(person) && typeof env.guidance === 'function' ? pointable(scene)[place] : undefined;
        const found = id === undefined ? null
            : placeOfId(Object.assign({scene: scene, people: whereabouts()}, env.guidance()), id);
        const from = trulyAt(person);
        const points = found ? wayTo(from, found, env.findPath, env.canStand || (() => true)) : null;
        return points && !crosses([from].concat(points), closedZones(id, true)) ? {place: found, points: points} : null;
    };

    /**
     * This visitor asks a character that another browser walks to lead the way: until the driver's state names them it is asked
     * again, and after ASK_FOR it points instead.
     *
     * @param {Object} person The character.
     * @param {Object} turn The line that leads {gesture, point}.
     */
    const askLead = (person, turn) => {
        const place = pointable(scene).indexOf(String(turn.point));
        asking = {person: person, turn: turn, place: place, since: null, last: null};
    };

    /**
     * Go on asking (every frame).
     *
     * @param {number} nowms Milliseconds.
     */
    const keepAsking = (nowms) => {
        if (!asking) {
            return;
        }
        const {person, turn, place} = asking;
        const led = ledBy(person);
        if (led && led.who === 'me' && led.place === place) {
            asking = null;
            if (open && open.person === person && open.leads && typeof env.onTalk === 'function') {
                // Under way: the bubble only offers Follow now, and no talk holds the character back.
                env.onTalk(person.data.id, false);
            }
            return;
        }
        if (env.drives()) {
            // This browser walks it from now on.
            const way = askWay(person, turn.point);
            asking = null;
            if (way) {
                setOff(person, way, 'me');
            }
            return;
        }
        asking.since = asking.since === null ? nowms : asking.since;
        if (withOther(person) || nowms - asking.since >= ASK_FOR) {
            // Someone else was first, or nobody answers: it shows where, as a line that points does.
            asking = null;
            if (open && open.person === person && open.leads) {
                replies.replaceChildren();
            }
            gestureTo(person, {gesture: 'point', point: turn.point}, feet);
            return;
        }
        if (asking.last === null || nowms - asking.last >= ASK_AGAIN) {
            asking.last = nowms;
            env.askLead(String(person.data.id), place);
        }
    };

    /**
     * Show a step of a lead that another browser walks: the wave to come along, the beckoning, the point at the place. Where the
     * character is, and which way it faces, comes with the driver's poses.
     *
     * @param {Object} person The character.
     * @param {Object} led {who, place, step}
     */
    const showLeadStep = (person, led) => {
        if (!person.avatar || !person.avatar.gesture || led.step === 'home') {
            return;
        }
        if (led.step === 'show') {
            person.avatar.lookAt(null);
            gestureTo(person, {gesture: 'point', point: pointable(scene)[led.place]}, () => whereIs(led.who));
        } else if (led.step === 'wait' || !led.was) {
            const p = led.step === 'wait' ? whereIs(led.who) : null;
            if (p) {
                person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
            }
            person.avatar.gesture(led.step === 'wait' ? 'beckon' : entryOf('walk', 'lead').says, {});
        }
    };

    /**
     * Take from the driver's shared state who is led (a follower). A lead that is not in it is over.
     *
     * @param {Object} state The room's shared state: lead:<id>#0 who, #1 the place's number, #2 the step's.
     * @param {string} self This visitor's peer id.
     */
    const applyLeads = (state, self) => people.forEach((person) => {
        const id = String(person.data.id);
        const [who, place, step] = [0, 1, 2].map((n) => state['lead:' + id + '#' + n]);
        const was = leads.get(id) || null;
        const goes = typeof who === 'string' && Number.isInteger(place) && !!LEAD_STEPS[step];
        if (was && was.step === 'show' && (!goes || LEAD_STEPS[step] !== 'show')) {
            // The driver ended the point, perhaps early: the arm comes down here too.
            stopPointing(person);
        }
        if (!goes) {
            leads.delete(id);
            return;
        }
        const now = {who: who === self ? 'me' : who, place: place, step: LEAD_STEPS[step], was: was};
        leads.set(id, now);
        // Each step once. Whoever comes in while it waits or points sees it do so from the next step on.
        const same = was && was.step === now.step && was.who === now.who && was.place === now.place;
        const mine = now.step === 'go' && now.who === 'me';
        if (!same && !mine && (was || now.step === 'go')) {
            showLeadStep(person, now);
        }
        now.was = null;
    });

    /**
     * Go on with a lead that another browser walked until now.
     *
     * @param {Object} person The character.
     * @param {Object} home {at, facing} its post.
     */
    const takeOver = (person, home) => {
        const led = leads.get(String(person.data.id));
        const way = led && led.step !== 'home' ? wayByNumber(person, led.place) : null;
        if (way) {
            setOff(person, way, led.who);
            Object.assign(person.lead, {after: 0, step: led.step, home: home});
        }
        leads.delete(String(person.data.id));
    };

    /**
     * The zones this visitor is not led through on the way to somewhere else: the doors to other rooms, those of the house rules
     * that hold for them now, and those not there for them yet.
     *
     * @param {string} id The place gone to.
     * @param {boolean} [others] For somebody else, or a whole group, only the doors: what holds for this visitor says nothing of
     *     them. Who asks to be led has looked in their own browser; a group's are kept out by theirs (tourride.js).
     * @returns {Object[]} The scene's zones.
     */
    const closedZones = (id, others = false) => {
        const about = typeof env.guidance === 'function' ? env.guidance() : null;
        const doors = about ? doorsOf(about.graph, about.scenes) : new Map();
        const holds = (rule) => typeof env.ruleHolds !== 'function' || env.ruleHolds(String(rule.id));
        const ruled = new Set((others || !Array.isArray(scene.houserules) ? [] : scene.houserules).filter(holds)
            .map((rule) => String(rule.zone)));
        return (Array.isArray(scene.zones) ? scene.zones : []).filter((zone) => String(zone.id) !== id
            && (doors.has(String(zone.id))
                || (!others && (ruled.has(String(zone.id)) || (about && about.gone(String(zone.id)))))));
    };

    /**
     * Whether the one led is nearer the place than their guide, by the ways on foot (looked up twice a second).
     *
     * @param {Object} person The character.
     * @param {number[]} p Their feet.
     * @param {number} dt Seconds.
     * @returns {boolean}
     */
    const isAhead = (person, p, dt) => {
        const lead = person.lead;
        lead.looked -= dt;
        if (lead.looked <= 0) {
            lead.looked = 0.5;
            const end = lead.path[lead.path.length - 1] || person.at;
            const way = env.findPath(p, end);
            const theirs = way ? Number(way.length) : Infinity;
            lead.ahead = theirs < lengthOf([person.at].concat(lead.path)) + 0.5;
        }
        return lead.ahead;
    };

    /**
     * Send a character off with someone. A place asked for on the way takes the place of the last one.
     *
     * @param {Object} person The character.
     * @param {Object} way leadWay().
     * @param {string} who 'me' or a peer id.
     */
    const setOff = (person, way, who) => {
        leaveOff(person);
        toRound(person);
        // Its post: where it set off from, not where another browser's walk has it now.
        const was = person.lead || person.away;
        Object.assign(person, {away: null, remote: person.patrol ? person.remote : null});
        leads.delete(String(person.data.id));
        person.lead = {who: who, place: way.place, path: way.points, looked: 0, ahead: false,
            step: 'go', waited: 0, closest: null, fresh: false,
            after: LEAD_AFTER, blocked: 0, pace: LEAD.slow, theirs: 0, last: null, walks: false,
            home: was ? was.home : {at: person.at.slice(), facing: person.patrol ? person.facing : person.yaw}};
    };

    /**
     * Turn a character towards a yaw.
     *
     * @param {Object} person The character.
     * @param {number} want Degrees.
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it faces that way.
     */
    const turnTowards = (person, want, dt) => {
        const delta = ((want - person.facing + 540) % 360) - 180;
        const step = Math.max(-LEAD_TURN * dt, Math.min(LEAD_TURN * dt, delta));
        person.facing += step;
        pose(person);
        return Math.abs(delta - step) < 1;
    };

    /**
     * Walk a leading character on along its path for one frame, round anyone who stands in it.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @param {number} pace m/s.
     * @returns {boolean} Whether its way is walked.
     */
    const leadOn = (person, dt, pace) => {
        const lead = outing(person) || person.walk || person.along;
        lead.walks = false;
        if (!lead.path.length) {
            return true;
        }
        const others = everyone().concat(people.filter((q) => q !== person && inWay(q)).map((q) => q.at));
        const round = roundThem(person.at, lead.path, others, env.canStand || (() => true));
        lead.path = round || lead.path;
        const next = lead.path.find((q) => Math.hypot(q[0] - person.at[0], q[2] - person.at[2]) > 0.05) || lead.path[0];
        if (lead.blocked < YIELD_AFTER && others.some((q) => Math.abs(q[1] - person.at[1]) < 1.5
                && inFront(person, q, YIELD, bearingTo(person, next)))) {
            // No way round them: it waits, and then squeezes past.
            lead.blocked += dt;
            return false;
        }
        const moved = walkOnFloor(lead.path, person.at, pace * dt);
        person.at = moved.at;
        lead.path = moved.points;
        lead.walks = true;
        lead.blocked = Math.max(0, lead.blocked - dt);
        if (moved.heading !== null) {
            const want = moved.heading * 180 / Math.PI;
            turnTowards(person, want, dt * 2);
        }
        pose(person);
        return moved.arrived;
    };

    /**
     * What a guide sees of the one it leads: where they are, how far off, whether they are ahead of it; and how fast they walk
     * (lead.theirs), evened out over about half a second.
     *
     * @param {Object} person The character (person.lead).
     * @param {number} seconds Since the last frame.
     * @returns {Object} {p (their feet, or null), gap (m, or null), ahead}
     */
    const seesLed = (person, seconds) => {
        const lead = person.lead;
        const p = whereIs(lead.who);
        if (p && lead.last && seconds > 0) {
            // This visitor's own steps are short in a slow browser; another's walk as they do in theirs.
            const speed = Math.hypot(p[0] - lead.last[0], p[2] - lead.last[2])
                / (lead.who === 'me' ? Math.min(LEAD_STEP, seconds) : seconds);
            lead.theirs += (Math.min(LEAD.fast, speed) - lead.theirs) * Math.min(1, seconds * 2);
        }
        lead.last = p ? p.slice() : null;
        return {p: p,
            // Up or down a floor is further than it looks.
            gap: p ? Math.hypot(p[0] - person.at[0], p[2] - person.at[2], (p[1] - person.at[1]) * 3) : null,
            ahead: !!p && (lead.step === 'go' || lead.step === 'wait') && isAhead(person, p, seconds)};
    };

    /**
     * Walk a leading character on for one frame, however long, in steps no longer than LEAD_STEP.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @param {number} pace m/s
     * @returns {boolean} Whether it is there.
     */
    const walkOn = (person, dt, pace) => {
        let there = false;
        for (let left = dt; left > 1e-6 && !there; left -= LEAD_STEP) {
            there = leadOn(person, Math.min(LEAD_STEP, left), pace);
        }
        return there;
    };

    /**
     * Who talks to a character on its way, so that it stands still for them: the one it leads, or on its way home whoever has
     * it. This visitor by their open bubble; someone in another browser while they say so (TALK_QUIET).
     *
     * @param {Object} person The character (person.lead).
     * @returns {string} 'me', a peer id, or ''
     */
    const stoppedBy = (person) => {
        const {who, step} = person.lead;
        const home = step === 'home';
        if (open && open.person === person && !open.unasked && (home || who === 'me')) {
            return 'me';
        }
        const talk = (turns.get(person.data.id) || []).filter((turn) => turn.who !== 'me' && turn.quiet < TALK_QUIET)
            .find((turn, i) => (home ? i === 0 : turn.who === who));
        return talk ? talk.who : '';
    };

    /** What a guide does at each step (lead.js nextStep()): (person, dt, sees) with sees from seesLed(). */
    const STEPS = {
        go: (person, dt, {gap, ahead}) => {
            const lead = person.lead;
            if (lead.fresh) {
                // On again after a wait: somebody may stand in the old way.
                lead.path = ((lead.who === 'me' ? leadWay(person, lead.place.id)
                    : wayByNumber(person, pointable(scene).indexOf(lead.place.id))) || {points: lead.path}).points;
            }
            lead.pace += (paceWith(lead.theirs, gap, ahead) - lead.pace) * Math.min(1, dt * 3);
            walkOn(person, dt, lead.pace);
        },
        wait: (person, dt, {p}) => {
            person.lead.walks = false;
            person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
            turnTowards(person, bearingTo(person, p), dt);
            if (person.lead.fresh) {
                person.avatar.gesture('beckon', {});
            }
        },
        show: (person, dt) => {
            const lead = person.lead;
            lead.walks = false;
            if (lead.fresh) {
                person.avatar.lookAt(null);
                gestureTo(person, {gesture: 'point', point: lead.place.id}, () => whereIs(lead.who));
            }
            turnToPoint(person, dt);
        },
        home: (person, dt) => goHome(person, dt),
    };

    /**
     * One frame of a character that leads the way.
     *
     * @param {Object} person The character (person.lead).
     * @param {number} seconds Since the last frame.
     */
    const guide = (person, seconds) => {
        const lead = person.lead;
        // With this visitor in short steps, as their own are in a slow browser; with nobody to keep pace with, in full.
        const dt = Math.min(lead.who === 'me' && lead.step !== 'home' ? LEAD_STEP : LEAD_FRAME, seconds);
        const sees = seesLed(person, seconds);
        lead.after -= seconds * 1000;
        if (lead.who === 'me' && typeof env.filming === 'function' && env.filming()) {
            // A film, or a reset's: it goes back to its post. A film is this visitor's own: someone else's walk goes on.
            Object.assign(lead, {fresh: lead.step !== 'home', step: 'home'});
            goHome(person, dt);
            return;
        }
        const talker = stoppedBy(person);
        if (lead.after > 0 || talker) {
            // Still saying so, or someone talks to it on the way.
            const p = talker ? whereIs(talker) : sees.p;
            lead.walks = false;
            if (p) {
                turnTowards(person, bearingTo(person, p), dt);
            }
            return;
        }
        const showed = lead.step === 'show';
        const step = nextStep(lead, {gap: sees.gap, dt: dt, arrived: !lead.path.length, ahead: sees.ahead,
            shown: !person.pointing});
        if (showed && step === 'home' && staysThere(person, lead.home)) {
            return;
        }
        STEPS[step](person, dt, sees);
    };

    /**
     * The last step to its post, when a way round someone near it ended a little short; not onto someone who stands there.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it takes one now.
     */
    const lastStep = (person, dt) => {
        const post = person.lead.home.at;
        const from = (q) => Math.hypot(q[0] - post[0], q[2] - post[2]);
        if (from(person.at) < 0.02 || from(person.at) > 1 || everyone().some((q) => from(q) < 2 * BODY)) {
            return false;
        }
        const moved = walkOnFloor([post], person.at, LEAD.slow * dt);
        person.at = moved.at;
        person.lead.walks = true;
        turnTowards(person, moved.heading * 180 / Math.PI, dt * 2);
        return true;
    };

    /**
     * Take a character that has led someone back to its post and the way it stood there, or to its round.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     */
    const goHome = (person, dt) => {
        const lead = person.lead;
        if (lead.fresh) {
            person.avatar.lookAt(null);
            if (person.patrol) {
                person.patrol.path = null;
                person.patrol.resume = true;
                person.lead = null;
                return;
            }
            lead.path = pathTo(person.at, lead.home.at);
        }
        if (walkOn(person, dt, lead.runs ? LEAD.fast : LEAD.slow) && !lastStep(person, dt)
                && turnTowards(person, lead.home.facing, dt)) {
            person.lead = null;
        }
    };

    /**
     * Where somebody can stay who is done here: where they are, or a few steps off. Not on a stair or in a wall, and not on
     * top of anybody.
     *
     * @param {Object} person The character.
     * @returns {number[]|null}
     */
    const spotToStay = (person) => {
        const others = everyone().concat(people.filter((q) => q !== person && inWay(q)).map((q) => q.at));
        const floorAt = (x, z, y) => (typeof env.floorAt === 'function' ? env.floorAt(x, z, y) : y);
        const level = ([x, y, z]) => [[BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]].every(([dx, dz]) => {
            const floor = floorAt(x + dx, z + dz, y);
            return Number.isFinite(floor) && Math.abs(floor - y) < STAY.level;
        });
        const good = (q) => (typeof env.canStand !== 'function' || env.canStand(q)) && level(q)
            && !others.some((o) => Math.abs(o[1] - q[1]) < 1.5 && Math.hypot(o[0] - q[0], o[2] - q[2]) < 2 * BODY);
        if (good(person.at)) {
            return person.at.slice();
        }
        for (const off of STAY.off) {
            for (let i = 0; i < 8; i++) {
                const [x, z] = [person.at[0] + off * Math.sin(i * Math.PI / 4), person.at[2] + off * Math.cos(i * Math.PI / 4)];
                const y = floorAt(x, z, person.at[1]);
                const spot = Number.isFinite(y) ? [x, y, z] : null;
                // Near on foot too: not behind a wall.
                const way = spot && good(spot) && typeof env.findPath === 'function' ? env.findPath(person.at, spot) : null;
                if (way && Number(way.length) < off * 2) {
                    return spot;
                }
            }
        }
        return null;
    };

    /**
     * Close somebody's bubble, as nobody asked for it.
     *
     * @param {Object} person The character.
     */
    const hushLine = (person) => {
        if (open && open.person === person) {
            open.tour = null;
            open.said = true;
            // Nobody closed it: whoever is typing an answer goes on typing.
            open.keeps = !holdsFocus();
            closeBubble();
        }
    };

    /**
     * A guide whose tour says so (after: "stay") stays where a tour or a way they led has ended: that is their post from then
     * on, for this visit, until they lead somebody again or a rule moves them. In a live room, where others see them too, they
     * go home.
     *
     * @param {Object} person The character, at the end of the outing.
     * @param {Object} home {at, facing} the post they set off from.
     * @returns {boolean} false when they go home
     */
    const staysThere = (person, home) => {
        const gives = person.data.tour ? tourOf(person.data) : null;
        const spot = gives && gives.after === 'stay' && !person.patrol && !isLive() ? spotToStay(person) : null;
        if (!spot) {
            return false;
        }
        const {at, facing} = person;
        const own = {at: home.at.slice(), yaw: home.facing, seated: person.seated, floor: person.floor, seat: person.seat};
        const p = feet();
        const yaw = Math.atan2(p[0] - spot[0], p[2] - spot[2]) * 180 / Math.PI;
        if (open && (open.tour || open.last)) {
            // They do not walk away from it: a last line would stay, and a click on them open nothing.
            hushLine(person);
        }
        person.avatar.lookAt(null);
        Object.assign(person, {lead: null, kept: person.kept || {post: own, own: person.own}});
        // A rule that sends them to their own place means the first one.
        person.own = person.own || person.kept.post;
        takePost(person, {at: spot, yaw: yaw, seated: false, floor: spot[1], seat: null});
        // Not in one jump: the last steps, and round to the visitor.
        Object.assign(person, {at: at, facing: facing});
        person.lead = homeward(person, {at: spot, facing: yaw});
        pose(person);
        if (env.onPosts) {
            env.onPosts();
        }
        return true;
    };

    /** In a live room everybody stands where the others see them too: whoever stayed somewhere is at their post again. */
    const keepNone = () => people.filter((person) => person.kept && !person.scripted && !outing(person)).forEach((person) => {
        const {post, own} = person.kept;
        Object.assign(person, {kept: null, own: own});
        takePost(person, post);
    });

    /**
     * A character as the guide of a tour (tour.js): its walk, its turns and gestures, and its line in the bubble.
     *
     * @param {string} id The character's id.
     * @param {boolean} [view] Only to look at, say its line and point: another browser may walk it.
     * @returns {Object|null} null for one that cannot walk now
     */
    const guideOf = (id, view = false) => {
        const person = people.find((q) => String(q.data.id) === id);
        // To look at only (view): another browser may walk it, or this one does already.
        const free = !person || !outing(person) || (!!person.lead && person.lead.step === 'home');
        if (!person || !person.avatar || person.seated || person.walk || (!view && (!free || person.away || person.scripted))) {
            return null;
        }
        let last = null;
        let pace = LEAD.slow;
        let looked = 0;
        let ahead = false;
        return {
            here: () => people.includes(person) && (view || !!person.tour),
            at: () => person.at.slice(0, 3),
            floor: env.groundAt || null,
            target: (ref) => pointedAt(ref, person.at, Object.assign({}, scene, {people: whereabouts()})),
            gap: () => {
                const p = feet();
                return Math.hypot(p[0] - person.at[0], p[2] - person.at[2], (p[1] - person.at[1]) * 3);
            },
            hushTalk() {
                if (open && open.person === person && !open.tour) {
                    closeBubble();
                }
            },
            talkOn(line) {
                if (open && open.person === person && !open.tour && open.source.at) {
                    show(open.source.at(line));
                }
            },
            // For a whole room (group) only the talk with the guide itself ends, here as in every other browser.
            start(post, group) {
                if (group) {
                    this.hushTalk();
                } else if (open) {
                    closeBubble();
                }
                // On its way home from the last one it knows its post still.
                leaveOff(person);
                toRound(person);
                const here = person.lead ? person.lead.home
                    : {at: person.at.slice(), facing: person.patrol ? person.facing : person.yaw};
                person.lead = null;
                person.tour = {home: post || here, walks: false, group: !!group,
                    path: [], blocked: 0};
            },
            wayTo(goal) {
                if (Array.isArray(goal)) {
                    const found = env.findPath(person.at, goal);
                    const path = found && Array.isArray(found.points) ? found.points.slice(1) : null;
                    const there = Math.hypot(goal[0] - person.at[0], goal[2] - person.at[2]) < 0.3;
                    return there ? {path: []} : openWay(person, path, '');
                }
                const about = placeById(goal);
                // Beside a thing, out of the visitor's view of it.
                const best = about && !about.size && env.tour && env.tour.showing
                    ? env.tour.showing.of(about.target, person.at) : null;
                const beside = best && best.guide ? this.wayTo(best.guide) : null;
                if (beside) {
                    return beside;
                }
                return about ? openWay(person, wayTo(person.at, about, env.findPath, env.canStand || (() => true)), goal) : null;
            },
            walk(way, dt, speed) {
                person.tour.path = way.path;
                pace += (speed - pace) * Math.min(1, dt * 3);
                const there = leadOn(person, Math.min(LEAD_STEP, dt), pace);
                way.path = person.tour.path;
                return there;
            },
            sees(way, dt) {
                const p = feet();
                const speed = last && dt > 0 ? Math.hypot(p[0] - last[0], p[2] - last[2]) / Math.min(LEAD_STEP, dt) : 0;
                last = p.slice();
                person.tour.theirs = (person.tour.theirs || 0) + (Math.min(LEAD.fast, speed) - (person.tour.theirs || 0))
                    * Math.min(1, dt * 2);
                looked -= dt;
                if (way && way.path.length && looked <= 0) {
                    looked = 0.5;
                    const theirs = env.findPath(p, way.path[way.path.length - 1]);
                    ahead = !!theirs && Number(theirs.length) < lengthOf([person.at].concat(way.path)) + 0.5;
                }
                return {gap: Math.hypot(p[0] - person.at[0], p[2] - person.at[2], (p[1] - person.at[1]) * 3), ahead: ahead,
                    pace: person.tour.theirs};
            },
            wait(fresh, dt) {
                person.tour.walks = false;
                faceVisitor(person, dt);
                if (fresh) {
                    person.avatar.gesture('beckon', {});
                }
            },
            stand(dt, to = null) {
                person.tour.walks = false;
                pace = Math.min(pace, LEAD.fast);
                if (!turnToPoint(person, dt)) {
                    faceVisitor(person, dt, to || feet());
                }
            },
            rest(dt) {
                person.tour.walks = false;
                pace = Math.min(pace, LEAD.fast);
                turnToPoint(person, dt);
            },
            point(line) {
                person.avatar.lookAt(null);
                stopPointing(person);
                if (person.tour && line.point !== undefined) {
                    person.tour.shows = this.target(line.point);
                }
                if (line.gesture) {
                    gestureTo(person, {gesture: line.gesture, point: line.point}, feet);
                }
            },
            say(line) {
                if (open && open.person !== person) {
                    closeBubble();
                }
                const choose = (index) => {
                    const chosen = line.buttons[index];
                    if (chosen && chosen.reply && chosen.reply.counts && env.count) {
                        env.count(String(person.data.id), chosen.reply.counts, line.id);
                    }
                    line.choose(index);
                    return {taken: true};
                };
                open = {person: person, unasked: true, tour: Object.assign({shows: person.tour ? person.tour.shows : null}, line),
                    source: {choose: choose}};
                showTag(person, false);
                const fill = typeof env.fill === 'function' ? env.fill : (t) => t;
                show({text: fill(String(line.text || '')), gesture: '', ending: '',
                    replies: line.buttons.map((b) => (b.answer ? turnwords.answer : fill(String(b.text || ''))))});
            },
            hush() {
                hushLine(person);
            },
            finish(ending) {
                if (env.record) {
                    env.record(person.data.id + '-' + ending);
                }
            },
            // At a stop (there) one who stays after the tour stays.
            goHome(there = false) {
                if (!person.tour) {
                    return;
                }
                const home = person.tour.home;
                // A long way home is run too.
                const ran = tourOf(person.data).pace === 'run' && person.data.tour.along !== 'own';
                person.avatar.lookAt(null);
                stopPointing(person);
                person.tour = null;
                if (there && staysThere(person, home)) {
                    return;
                }
                if (person.patrol) {
                    Object.assign(person.patrol, {path: null, resume: true});
                } else {
                    person.lead = homeward(person, home);
                    person.lead.runs = ran;
                }
            },
        };
    };

    /**
     * A thing, a zone or a person of the room as a place to walk to, by its id.
     *
     * @param {string} id
     * @returns {Object|null} {target, size, floor}
     */
    const placeById = (id) => {
        const zone = (Array.isArray(scene.zones) ? scene.zones : []).find((z) => String(z.id) === id && Array.isArray(z.center));
        if (zone) {
            const size = Array.isArray(zone.size) ? zone.size.map(Number) : [0, 0, 0];
            return {target: zone.center.map(Number), size: size, floor: Number(zone.center[1]) - size[1] / 2};
        }
        const target = pointedAt(id, [0, -Infinity, 0], Object.assign({}, scene, {people: whereabouts()}));
        return target ? {target: target, size: null, floor: target[1]} : null;
    };

    /**
     * A way a tour may take: not one through another room's door, nor (a group's tour may) a house rule's zone or one that is
     * locked.
     *
     * @param {Object} person The character.
     * @param {number[][]|null} path
     * @param {string} goal The place it goes to.
     * @returns {Object|null} {path}
     */
    const openWay = (person, path, goal) => (path && !crosses([person.at].concat(path),
        closedZones(goal, !!person.tour && person.tour.group)) ? {path: path} : null);

    /**
     * Turn a guide to the visitor it stands with.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @param {number[]} [p] Whom else to turn to: their feet, or the middle of a group.
     */
    const faceVisitor = (person, dt, p = feet()) => {
        person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
        turnTowards(person, bearingTo(person, p), Math.min(LEAD_STEP, dt));
    };

    /**
     * A guide opens the talk by themselves (tourgreet.js): by their script, and with the keyboard on its replies.
     *
     * @param {string} id
     * @returns {boolean} false while they cannot: they or the room's picture are not there yet, or the visitor talks to somebody
     */
    const greetBy = (id) => {
        const person = people.find((q) => String(q.data.id) === id);
        if (!person || !person.avatar || !isThere(person) || (open && !open.line)
                || (typeof env.watched === 'function' && !env.watched())) {
            return false;
        }
        talk(person, true);
        return !!open && open.person === person;
    };

    const tour = createTour(Object.assign({guide: guideOf, feet: feet,
        data: (id) => (people.find((q) => String(q.data.id) === id) || {}).data || null,
        ride: null, busy: () => false, follows: () => false,
        follow: () => null, stopFollow: () => null, question: () => null, ask: () => null, title: () => '',
        scene: () => scene.id, finish: (id, sceneid) => (env.record ? env.record(id, sceneid) : null),
        facts: () => (typeof env.facts === 'function' ? env.facts() || {} : {}), may: () => false,
        offered: (list) => offeredReplies(list, typeof env.facts === 'function' ? env.facts() || {} : {}).map((e) => e.reply)},
    env.tour || {}, {greet: Object.assign({recorded: () => false, closed: () => false, hold: () => null}, (env.tour || {}).greet, {
        people: () => people.map((q) => q.data), open: greetBy,
        talking: (id) => !!open && !open.line && String(open.person.data.id) === id})}));

    /**
     * Whether a person (or the visitor) stands in front of a character, within a distance.
     *
     * @param {Object} person The character.
     * @param {number[]} q The other's feet [x, y, z].
     * @param {number} within Metres.
     * @param {number} [facing] The way to look, in degrees (the way it faces).
     * @returns {boolean}
     */
    const inFront = (person, q, within, facing = person.facing) => {
        const dx = q[0] - person.at[0];
        const dz = q[2] - person.at[2];
        const d = Math.hypot(dx, dz);
        const yaw = facing * Math.PI / 180;
        return d > 0.05 && d <= within && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d > 0.5;
    };

    /**
     * Whether a patrol stays where it is this frame: someone talking to it (this visitor's bubble, or a talker in
     * another browser heard in the last TALK_QUIET seconds), or standing just in front of it while it is still (for at
     * most STOP_MAX seconds when nobody is talking: someone standing about does not hold it for ever), or its pause at
     * a point.
     *
     * @param {Object} person The character.
     * @param {Object} t Its patrol.
     * @param {number} dt Seconds.
     * @param {number} nowms Milliseconds.
     * @returns {boolean}
     */
    const holds = (person, t, dt, nowms) => {
        const list = turns.get(person.data.id);
        const talker = list ? list[0] : null;
        const talkedto = (open && open.person === person) || waitsForMe(person) || !!(person.gaze && person.gaze.body)
            || (!!talker && talker.who !== 'me' && talker.quiet < TALK_QUIET);
        const infront = t.state !== STATES.walking && crowd.some((q) => inFront(person, q, STOP_FOR)
            && Math.abs(q[1] - person.at[1]) < 1.5);
        t.held = talkedto || infront ? (t.held || 0) + dt : 0;
        if (talkedto || (infront && t.held < STOP_MAX)) {
            t.state = STATES.still;
            return true;
        }
        if (nowms < t.until) {
            t.state = STATES.pausing;
            return true;
        }
        return false;
    };

    /**
     * Walk somebody along a path with their feet on the floor.
     *
     * @param {number[][]} path
     * @param {number[]} from
     * @param {number} far Metres.
     * @returns {Object} walkAlong()
     */
    const walkOnFloor = (path, from, far) => {
        const moved = walkAlong(path, from, far);
        moved.at = onFloor(moved, from, env.groundAt || null);
        return moved;
    };

    /**
     * What tells the height of the treads near somebody on a stair: the walk surface is a slope there, under the steps one sees.
     *
     * @param {Object} person The character.
     * @returns {Function|null} (x, z) → the height drawn there or null; null on level ground, and far from the visitor
     */
    const treadsUnder = (person) => {
        if (person.seated || !env.groundAt || !env.treadAt) {
            return null;
        }
        const [x, y, z] = person.at;
        const p = feet();
        if (Math.hypot(p[0] - x, p[2] - z) > FLOOR.seen) {
            return null;
        }
        const way = person.facing * Math.PI / 180;
        const slopes = [FLOOR.step, -FLOOR.step].some((on) => {
            const floor = env.groundAt(x + Math.sin(way) * on, z + Math.cos(way) * on, y);
            return Number.isFinite(floor) && Math.abs(floor - y) > FLOOR.slope;
        });
        return slopes ? (atx, atz) => env.treadAt(atx, atz, person.at[1]) : null;
    };

    /**
     * The path from a point to a patrol point, on the walker's paths when there are any, else straight.
     *
     * @param {number[]} from [x, y, z].
     * @param {number[]} target [x, y, z].
     * @returns {number[][]}
     */
    const pathTo = (from, target) => {
        const found = typeof env.findPath === 'function' ? env.findPath(from, target) : null;
        return found && Array.isArray(found.points) && found.points.length > 1 ? found.points.slice(1) : [target.slice()];
    };

    /**
     * A patrol reached the end of its path: back from a step aside, or at a point, where it pauses.
     *
     * @param {Object} person The character.
     * @param {number} nowms Milliseconds.
     */
    const arrive = (person, nowms) => {
        const t = person.patrol;
        t.path = null;
        if (t.aside) {
            t.aside = false;
            return;
        }
        t.here = t.index;
        t.stayed = t.index;
        t.faces = person.facing;
        t.until = nowms + pauseAt(t, t.index) * 1000;
        t.index = (t.index + 1) % t.points.length;
        t.state = STATES.pausing;
    };

    /**
     * Show a patrol as the driving browser sends it: glide to where it says, turn the way it says.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     */
    const follow = (person, dt) => {
        const way = coming.get(person.data.id);
        if (way) {
            // The driver walks it to who waited; should this browser drive before it is there, it goes on (comes()).
            const to = whereIs(way.who);
            way.left -= dt;
            way.path = null;
            if (way.left <= 0 || !to || Math.hypot(to[0] - person.at[0], to[2] - person.at[2]) <= COME_TO + 0.3) {
                coming.delete(person.data.id);
            }
        }
        if (!person.remote) {
            return;
        }
        glide(person, dt);
        const t = person.patrol;
        const {st, position, yaw} = person.remote;
        const here = pausesAt(st, STATES.pausing, t.points, position);
        const isNear = (q) => Math.hypot(q[0] - position[0], q[2] - position[2]) < 0.6;
        if (here >= 0 || (t.resume && st === STATES.walking && isNear(t.points[t.index]))) {
            t.index = ((here >= 0 ? here : t.index) + 1) % t.points.length;
        } else if (!t.resume) {
            t.index = resumeIndex(t.points, position, yaw);
        }
        t.here = here;
        t.state = here >= 0 ? STATES.pausing : st;
        // When they walk on is the driver's to say; about when that will be, for what they still begin there (rounds.js actStep()).
        // A talk in between does not make the pause longer.
        if (here >= 0) {
            t.until = here === t.stayed ? t.until : moment + pauseAt(t, here) * 1000;
            t.stayed = here;
            t.faces = yaw;
        } else if (st === STATES.walking) {
            t.stayed = -1;
        }
        // Should this browser become the driver, it carries on from here (resume()).
        t.path = null;
        t.resume = true;
    };

    /**
     * Glide a character to where the driving browser says it is, and turn it the way it says.
     *
     * @param {Object} person The character (person.remote).
     * @param {number} dt Seconds.
     */
    const glide = (person, dt) => {
        const r = person.remote;
        // Where it is now: the last position sent, carried on at the speed between the last two (at most 0.3 s ahead,
        // only while walking), so a follower is not a pose interval behind.
        const ahead = r.st === STATES.walking && r.velocity ? Math.min(0.3, (Date.now() - r.at) / 1000) : 0;
        const target = [0, 1, 2].map((i) => r.position[i] + (r.velocity ? r.velocity[i] * ahead : 0));
        const k = Math.min(1, dt * 8);
        const jump = Math.hypot(target[0] - person.at[0], target[2] - person.at[2]) > 3;
        person.at = jump ? target : person.at.map((v, i) => v + (target[i] - v) * k);
        const delta = ((((r.yaw - person.facing) % 360) + 540) % 360) - 180;
        person.facing = ((((person.facing + (jump ? delta : delta * k)) % 360) + 540) % 360) - 180;
        pose(person);
    };
    /**
     * The bearing from a character to the visitor.
     *
     * @param {Object} person The character.
     * @param {number[]} p The visitor's feet.
     * @returns {number} Degrees, as an item's rotation y.
     */
    const bearingTo = (person, p) => Math.atan2(p[0] - person.at[0], p[2] - person.at[2]) * 180 / Math.PI;
    /**
     * End a character's point now (the bubble closed, another line): the arm comes down from where it is.
     *
     * @param {Object} person The character.
     */
    const stopPointing = (person) => {
        person.pointing = null;
        if (person.avatar && typeof person.avatar.stopPointing === 'function') {
            person.avatar.stopPointing();
        }
    };
    /**
     * Keep a character that holds its arm out (the avatar times it) turned a little to what it points at, and its look on
     * whom it tells, wherever they walk: the avatar takes the head to the target and back to them. Someone who goes round
     * behind it has walked off, and the point ends. Seated, the body stays in its chair.
     *
     * @param {Object} person The character (person.pointing = {facing, told: () => the feet of whom it tells, or null}).
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it is pointing now.
     */
    const turnToPoint = (person, dt) => {
        if (!person.pointing || typeof person.avatar.isPointing !== 'function' || !person.avatar.isPointing()) {
            person.pointing = null;
            return false;
        }
        const p = person.pointing.told();
        if (p) {
            const away = Math.abs(((bearingTo(person, p) - person.pointing.facing + 540) % 360) - 180);
            if (!person.seated && away > POINT_BEHIND) {
                stopPointing(person);
                return false;
            }
            person.near += dt;
            if (person.avatar.lookAt) {
                person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
            }
        }
        if (person.seated) {
            return true;
        }
        let delta = ((person.pointing.facing - person.facing + 540) % 360) - 180;
        delta = Math.max(-POINT_TURN * dt, Math.min(POINT_TURN * dt, delta));
        if (Math.abs(delta) > 0.01) {
            person.facing += delta;
            pose(person);
        }
        return true;
    };
    /**
     * Somebody turns to the visitor while they say a line nobody asked for, and back to their post after (update():
     * warnFacing()).
     *
     * @param {Object} person The character.
     */
    const turnToSay = (person) => {
        if (!person.seated && !person.lead && !person.away) {
            // On a walk they turn once they are there, and then back to the way they stand there.
            person.warned = person.warned || {home: person.walk ? person.walk.home.facing : person.facing};
        }
    };

    /**
     * Whether another person is near somebody and no great turn of the head away.
     *
     * @param {Object} person
     * @param {Object} other
     * @param {number} [facing] The way their body faces (degrees).
     * @returns {boolean}
     */
    const inReach = (person, other, facing = person.facing) =>
        Math.hypot(other.at[0] - person.at[0], other.at[2] - person.at[2]) <= NEAR
            && Math.abs(((bearingTo(person, other.at) - facing) % 360 + 540) % 360 - 180) <= HEAD_TURN;

    /**
     * Who looks at whom now because a line is said to somebody of the room (to): the speaker and the listener at each other
     * (gaze: {at: the other, body: true}), and those who stand by, near and with nothing else to do, at the speaker with the
     * head alone. Kept for a moment after the line, so that nobody turns away before the answer. Somebody who is gone, moved
     * by a cut scene or in a talk with the visitor is not looked at: the line is said as without "to".
     *
     * @param {Object|null} listener Whom the visitor talks to.
     */
    const pairUp = (listener) => {
        const free = (person) => !!person && !!person.avatar && isThere(person) && !person.scripted && !person.lead
            && person !== listener;
        const known = (id) => people.find((person) => String(person.data.id) === String(id));
        if (told && !told.there()) {
            told = null;
        }
        const now = new Map();
        const lines = [open && open.line && moment < open.until ? [open.person, open.to] : null,
            [aside.speaker(), aside.to()], told ? [known(told.id), told.to] : null]
            .filter((line) => line && line[1]).map(([speaker, to]) => [speaker, known(to)])
            .filter(([speaker, other]) => speaker !== other && free(speaker) && free(other));
        lines.forEach(([speaker, other]) => now.set(speaker, {at: other, body: true}));
        lines.filter(([, other]) => !now.has(other)).forEach(([speaker, other]) => now.set(other, {at: speaker, body: true}));
        lines.slice(0, 1).forEach(([speaker]) => people.filter((q) => !now.has(q) && free(q) && !speaks(q) && inReach(q, speaker))
            .forEach((q) => now.set(q, {at: speaker, body: false})));
        people.forEach((person) => {
            const gaze = now.get(person);
            if (gaze) {
                person.gaze = Object.assign(gaze, {until: moment + LINGER});
            } else if (person.gaze && (moment >= person.gaze.until || !free(person) || !free(person.gaze.at))) {
                person.gaze = null;
            }
        });
    };

    /**
     * One frame of somebody who looks at another person of the room (pairUp()), or goes back to their post after it. Who sits
     * or walks turns the head alone; the avatar turns it as far as a neck goes.
     *
     * @param {Object} person The character (person.gazed: {home}, while turned away from the post for it).
     * @param {number} dt Seconds.
     * @param {boolean} wanted Whether somebody else has their attention now, so that they need not go back first.
     * @returns {boolean} false when they have nothing to do with it
     */
    const lookAcross = (person, dt, wanted) => {
        const {gaze} = person;
        if (!gaze && !person.gazed) {
            return false;
        }
        // A frame's turn towards a yaw; whether it is reached.
        const turnTo = (yaw) => {
            const delta = ((yaw - person.facing) % 360 + 540) % 360 - 180;
            const most = typeof env.reduced === 'function' && env.reduced() ? 180 : ACROSS_TURN * dt;
            person.facing += Math.max(-most, Math.min(most, delta));
            pose(person);
            return Math.abs(delta) <= most;
        };
        if (gaze) {
            const {at} = gaze;
            person.beside = true;
            if (person.avatar.lookAt) {
                person.avatar.lookAt([at.at[0], headOf(at), at.at[2]]);
            }
            if (gaze.body && !person.seated && !person.walk) {
                person.gazed = person.gazed || {home: person.warned ? person.warned.home : person.facing};
                person.warned = null;
                turnTo(bearingTo(person, at.at));
            }
            return true;
        }
        // On a round it walks on from here; whom somebody has come to turns to them.
        if (person.patrol || person.walk || wanted) {
            person.gazed = null;
            return false;
        }
        if (person.avatar.lookAt) {
            person.avatar.lookAt(null);
        }
        if (turnTo(person.gazed.home)) {
            person.gazed = null;
        }
        return true;
    };

    /**
     * Somebody who looked at another has nobody to look at now.
     *
     * @param {Object} person The character.
     */
    const lookAhead = (person) => {
        if (person.near > 0 || person.beside) {
            person.near = 0;
            person.beside = false;
            if (person.avatar.lookAt) {
                person.avatar.lookAt(null);
            }
        }
    };

    /**
     * Somebody who is moved by something else (isMoved()): on foot they look at whom they speak or listen to, and ahead again
     * after it.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     * @returns {boolean} false when nothing moves them
     */
    const onTheMove = (person, dt) => {
        if (person.walk && person.gaze) {
            lookAcross(person, dt, true);
        } else if (person.walk) {
            lookAhead(person);
        } else if (person.patrol && !person.gaze && isMoved(person)) {
            // Whoever says a line in passing looks at the visitor as they go by.
            if (aside.speaker() === person && person.avatar.lookAt) {
                const p = feet();
                person.beside = true;
                person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
            } else if (!outing(person) && !person.scripted) {
                lookAhead(person);
            }
        }
        return isMoved(person);
    };

    /**
     * Turn an enforcer to the visitor for a house rule's warning, and back to their post once the bubble closes.
     *
     * @param {Object} person The character (person.warned = {home}).
     * @param {number[]} p The visitor's feet.
     * @param {number} dt Seconds.
     */
    const turnForWarning = (person, p, dt) => {
        const speaking = (!!open && open.person === person) || aside.speaker() === person;
        const want = Math.atan2(p[0] - person.at[0], p[2] - person.at[2]) * 180 / Math.PI;
        const turned = warnFacing(person.facing, want, person.warned.home, speaking, dt);
        person.facing = turned.facing;
        if (person.avatar.lookAt) {
            person.avatar.lookAt(speaking ? [p[0], p[1] + HEAD, p[2]] : null);
        }
        if (turned.done) {
            person.warned = null;
        }
        pose(person);
    };
    /**
     * The avatar's own frame. Somebody on a round who is far off has one only now and then; pose() moves them in every frame.
     *
     * @param {Object} person The character.
     * @param {number} nowms Milliseconds.
     */
    const animate = (person, nowms) => {
        const eye = person.patrol ? viewing().matrixWorld.elements : null;
        const far = eye ? Math.hypot(eye[12] - person.at[0], eye[13] - person.at[1], eye[14] - person.at[2]) : 0;
        person.turn = far > SIGHT.far ? (person.turn + 1) % SIGHT.every : 0;
        if (!person.turn) {
            person.avatar.update(nowms);
        }
    };

    const distance = (person) => {
        const p = feet();
        return Math.hypot(p[0] - person.at[0], p[2] - person.at[2]);
    };

    /**
     * How far off somebody is for a talk (m). Who walks with the visitor hears them from where they walk: a tall one's place
     * is some metres off.
     *
     * @param {Object} person The character.
     * @returns {number}
     */
    const gapTo = (person) => Math.max(0, distance(person) - (person.along ? AT_SIDE : 0));

    /**
     * Pose a character: its head over its place, facing yaw (an item's rotation y: 0 faces +Z; the avatar faces
     * -Z at 0, so half a turn more).
     *
     * @param {Object} person A character record.
     */
    const pose = (person) => {
        if (!person.avatar || person.unseen) {
            return;
        }
        if (person.avatar.setGround) {
            // The feet stand on the floor where they are now, not where they set off.
            person.avatar.setGround(floorOf(person), treadsUnder(person));
        }
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, person.facing * Math.PI / 180 + Math.PI, 0, 'YXZ'));
        const y = headOf(person);
        // Where they are seen to stand (watchSight()).
        person.drawn = person.at.slice();
        person.avatar.setPose({h: [person.at[0], y, person.at[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    /**
     * Whoever one is talking to is drawn fully, however far away (avatarplain-lazy).
     *
     * @param {Object} person A character record with an avatar.
     */
    const stayFull = (person) => {
        if (person.avatar.setFull) {
            person.avatar.setFull(!!open && open.person === person);
        }
    };

    /**
     * A free conversation that reached an ending is over: the room catches up with what the server recorded.
     *
     * @param {string} ended <character>-<ending>, or '' for none.
     */
    const brainEnded = (ended) => {
        if (ended && typeof env.brainEnded === 'function') {
            Promise.resolve(env.brainEnded(ended)).catch((e) => Log.debug(e));
        }
    };

    /**
     * This visitor's talk with a character is over: its arm comes down, unless it points something out to someone else.
     *
     * @param {Object} person The character.
     */
    const letPoint = (person) => {
        if (!withOther(person)) {
            stopPointing(person);
        }
    };

    /**
     * A thing of the room as it is seen now: the box round it on the page, half a metre to three quarters each way.
     *
     * @param {number[]} thing [x, y, z]
     * @param {DOMRect} rect The canvas's box.
     * @param {DOMRect} stage What the bubble is positioned in.
     * @returns {Object|null} {left, top, right, bottom}, or null when it is not before the visitor
     */
    const seenBox = (thing, rect, stage) => {
        const eye = viewing();
        corner.set(...thing).project(eye);
        if (corner.z > 1) {
            return null;
        }
        const box = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
        const across = new THREE.Vector3().setFromMatrixColumn(eye.matrixWorld, 0);
        [-0.75, 0.75].forEach((side) => [-0.5, 0.5].forEach((up) => {
            corner.set(thing[0] + across.x * side, thing[1] + up, thing[2] + across.z * side).project(eye);
            const x = rect.left - stage.left + (corner.x + 1) / 2 * rect.width;
            const y = rect.top - stage.top + (1 - corner.y) / 2 * rect.height;
            Object.assign(box, {left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y),
                bottom: Math.max(box.bottom, y)});
        }));
        return box;
    };

    /** The open talk's own sounds and movements end: an AI's voice and recording, the talking, an arm that points. */
    const quiet = () => {
        if (!open) {
            return;
        }
        if (open.free) {
            open.mic.close();
            open.free.close();
            open.free = null;
        }
        mouth.stop();
        letPoint(open.person);
    };

    /** Whether the keyboard is in the bubble. */
    const holdsFocus = () => typeof bubble.contains === 'function' && bubble.contains(document.activeElement);

    /** The room has the keyboard again; but who works a slider in a machine's panel keeps it, whoever says something meanwhile. */
    const keysToRoom = () => {
        const at = document.activeElement;
        const working = at && typeof at.closest === 'function' && at.closest('[data-region="vrroom-exhibit"]');
        if (env.canvas && !working) {
            env.canvas.focus({preventScroll: true});
        }
    };

    /**
     * Show the room's hint for this talk, or take it away.
     *
     * @param {string} [words] The hint; '' or none: away with it.
     */
    const showHint = (words = '') => {
        if (!words && !hint) {
            return;
        }
        hint = words ? hintText(goalwords, words) : '';
        if (typeof env.hint === 'function') {
            env.hint(hint, () => {
                hint = '';
                if (open && open.free) {
                    // The keyboard was on the notice's button, which is gone.
                    (sayform.classList.contains('d-none') ? continuebutton : saybox).focus({preventScroll: true});
                }
            });
        }
    };

    /** The goal just met is marked no longer. */
    const unmarkGoal = () => {
        window.clearTimeout(goalmettimer);
        goalmettimer = null;
        goalrow.classList.remove('vrroom-npc-goalmet');
    };

    /**
     * Show how far a free conversation has come: the bar, and with a list of goals how many are met. One more than at the turn
     * before is said to screen readers and marked for a moment.
     *
     * @param {Object} convo The conversation (open).
     * @param {Object|null} turn A normalised turn; null: it begins.
     */
    const showProgress = (convo, turn) => {
        unmarkGoal();
        replynews.textContent = '';
        const percent = turn ? percentOf(turn) : 0;
        progressbar.style.width = percent + '%';
        progress.setAttribute('aria-valuenow', String(percent));
        const goals = turn && turn.goals ? turn.goals : null;
        goalcount.classList.toggle('d-none', !goals);
        goalcount.textContent = goals ? goalText(goalwords, goals) : '';
        if (!goals) {
            progress.removeAttribute('aria-valuetext');
            return;
        }
        progress.setAttribute('aria-valuetext', goalcount.textContent);
        // A talk that goes on where it was opens with the goals met before: nothing new.
        if (goals.met > (Number.isInteger(convo.met) ? convo.met : goals.met)) {
            replynews.textContent = goalcount.textContent;
            goalrow.classList.add('vrroom-npc-goalmet');
            goalmettimer = window.setTimeout(unmarkGoal, GOAL_MET);
        }
        convo.met = goals.met;
    };

    /**
     * Read a line of somebody's script aloud, where the room can (voices.js).
     *
     * @param {Object} person The character.
     * @param {string} words The line as shown.
     * @param {string} [glitch] The kind of a glitch, whose words they are.
     */
    const speakLine = (person, words, glitch = '') => {
        const manner = glitch || (open.slower ? 'slower' : '');
        open.slower = false;
        // (A line nobody asked for is a rule's: the page has it called out.)
        if (env.voices && !open.line) {
            env.voices.line(person.data, words, manner);
        }
    };

    /**
     * A free talk speaks with its own voice; nobody else does meanwhile. After it, or at once where nothing sounds, the student
     * may speak.
     *
     * @param {Object} convo The conversation.
     * @param {Object} turn
     */
    const speakFreely = (convo, turn) => {
        const {free: talk} = convo;
        let voice = null;
        const start = () => (voice = talk.speak(turn));
        if (env.voices) {
            env.voices.free(convo.person.data.id, start, () => talk.hush());
        } else {
            start();
        }
        if (turn.listen) {
            Promise.resolve(voice).then(() => (open === convo ? convo.mic.answered() : null)).catch((e) => Log.debug(e));
        }
    };

    /** The talk is over: silent. */
    const hush = () => {
        if (env.voices) {
            env.voices.stop();
        }
    };

    /**
     * The last line somebody said unasked, that shows still or went only because the visitor walked off; else ''.
     *
     * @param {Object} person The character.
     * @returns {string}
     */
    const lastLine = (person) => {
        if (!open) {
            return person.left || '';
        }
        if (!open.line || open.person !== person) {
            return '';
        }
        return open.next.length ? open.next[open.next.length - 1].line : open.text;
    };

    /**
     * What somebody said unasked goes: kept in mind only where the visitor walked off.
     *
     * @param {string} [why] closeBubble()'s.
     */
    const leaveLine = (why) => {
        if (open && open.line) {
            open.person.left = why === 'far' ? lastLine(open.person) : '';
        }
    };

    const closeBubble = (why) => { // eslint-disable-line complexity
        leaveLine(why);
        quiet();
        hush();
        showHint();
        unmarkGoal();
        chat.end();
        free.classList.add('d-none');
        replies.classList.remove('d-none');
        if (open && !open.said && !open.tour && !open.person.along && typeof env.onTalk === 'function') {
            env.onTalk(open.person.data.id, false);
        }
        if (open) {
            showTag(open.person, true);
        }
        const closed = open && open.tour ? open.tour.closed : null;
        // The guide this talk was held instead of speaks up again after it (unless another talk follows).
        const guide = open && why !== 'other' ? open.guide : null;
        const ended = open && open.ended ? open.ended : '';
        const keeps = !!open && !!open.keeps;
        if (open && why !== 'other' && typeof env.lookBack === 'function') {
            env.lookBack();
        }
        open = null;
        bubble.classList.add('d-none');
        tail.classList.add('d-none');
        if (way) {
            way.back();
        }
        if (typeof env.foldRole === 'function') {
            env.foldRole(false);
        }
        if (!keeps) {
            keysToRoom();
        }
        if (closed) {
            closed(typeof why === 'string' ? why : 'asked');
        }
        if (guide) {
            guide('far');
        }
        brainEnded(ended);
    };

    /**
     * The places a character can direct this visitor to now (places.js), with where they are from the visitor.
     *
     * @param {Object} person The character.
     * @param {boolean} [talking] Without those who do not talk: nobody is sent to them.
     * @returns {Object[]} [{id, name, target, words}]
     */
    const placesNow = (person, talking = true) => {
        const state = scene && typeof env.guidance === 'function' ? env.guidance() : null;
        return state ? placesOf(Object.assign({scene: scene, people: whereabouts(talking), self: person.data.id, at: person.at,
            visitor: feet(), words: placewords}, state)) : [];
    };

    /**
     * A guide's scripted conversation, with "What should I do now?" under its opening line (guide.js); anybody else's as it is.
     *
     * @param {Object} person The character.
     * @param {Object} script scriptedSource().
     * @returns {Object}
     */
    const guided = (person, script) => (person.data.guide === true && placewords.guideask && typeof env.guidance === 'function' ?
        withGuide(script, () => {
            const me = {id: String(person.data.id), sceneid: scene.id};
            return answerOf(nextTask(env.guidance(), me), me, placesNow(person), placewords);
        }, placewords.guideask) : script);

    /**
     * Where the room's people are now.
     *
     * @param {boolean} [talking] Only those who talk.
     * @returns {Object[]} [{id, name, at}]
     */
    const whereabouts = (talking = false) => people.filter((q) => !talking || !isSilent(q.data))
        .map((q) => ({id: String(q.data.id), name: q.name, at: q.at}));

    /**
     * Play a gesture as it is made to someone: one made at something runs its steps (actions.js; a point: POINT_OUT): out to
     * it with a look, back to whom it tells, and down.
     *
     * @param {Object} person The character.
     * @param {Object} turn {gesture, point}
     * @param {Function} told () => the feet of whom it is made to, or null.
     */
    const gestureTo = (person, turn, told) => {
        // From them, not the way it faces now: it may still be turned to what its last line pointed at.
        const p = told();
        const from = p && !person.seated ? bearingTo(person, p) : person.facing;
        const aim = pointOptions(turn, person.at, Object.assign({}, scene, {people: whereabouts()}), from);
        person.avatar.gesture(turn.gesture, aim.target ? {target: aim.target, side: aim.side, listener: true} : {});
        // Turned a little to what it points at while the arm is out (update()), then back to them.
        person.pointing = aim.target ? {facing: aim.facing, told: told} : null;
    };

    /**
     * Play a gesture a character made to someone else in the live room, once: the same movement as the one talked to sees,
     * made to them. A follower has it from the driver, the driver from the one talked to.
     *
     * @param {string} id The character's id.
     * @param {string} gesture The numbered gesture word ('wave-3', 'point_12-4').
     * @param {string} [who] The peer it is made to; else whom the character faces.
     */
    const showGesture = (id, gesture, who = '') => {
        const person = people.find((q) => q.data.id === id && !q.patrol);
        const word = gesture.replace(/-[0-9]+$/, '');
        if (!person || (person.along && who && who !== 'me') || seengesture.get(id) === gesture) {
            return;
        }
        seengesture.set(id, gesture);
        if (person.avatar && person.avatar.gesture && word) {
            gestureTo(person, wordTurn(scene, word), () => whereIs(who || talkerOf(id) || faces.get(id) || ''));
        }
    };

    /**
     * Make the gesture of a line, pointing at what the line points at, else at a place it clearly names; a line with none
     * ends the last one's point.
     *
     * @param {Object} person The character.
     * @param {Object} turn {text, gesture, point, lead}
     */
    const gestureLine = (person, turn) => {
        if (withOther(person)) {
            // Its arms are for the one it leads.
            return;
        }
        const way = turn.lead && typeof turn.point === 'string' ? askWay(person, turn.point) : null;
        if (way) {
            stopPointing(person);
            leaveOff(person);
            person.avatar.gesture(entryOf('walk', 'lead').says, {});
            if (typeof env.drives === 'function' && !env.drives()) {
                askLead(person, turn);
            } else {
                setOff(person, way, 'me');
            }
            return;
        }
        if (!turn.gesture || !person.avatar.gesture) {
            stopPointing(person);
            return;
        }
        const bare = needsTarget(turn.gesture) && (turn.point === undefined || turn.point === null || turn.point === '');
        const point = bare ? placeNamed(turn.text, placesNow(person)) || undefined : turn.point;
        gestureTo(person, {gesture: turn.gesture, point: point}, feet);
        if (typeof env.onGesture === 'function') {
            // The others see the gesture (not the line); the numbered word comes back from the driver.
            seengesture.set(person.data.id, env.onGesture(person.data.id,
                pointWord(scene, turn.gesture, needsTarget(turn.gesture) ? point : undefined)));
        }
    };

    /**
     * Write a reply on its button: its number (its key), its words, and the picture of the item it shows.
     *
     * @param {HTMLElement} button
     * @param {Object} turn {replies, shows}
     * @param {number} index Its place among the replies.
     */
    const labelReply = (button, turn, index) => {
        button.dataset.index = String(index);
        button.textContent = (index + 1) + '. ' + turn.replies[index];
        const shows = Array.isArray(turn.shows) ? turn.shows[index] : '';
        const item = shows && typeof env.item === 'function' ? env.item(shows) : null;
        if (item) {
            // A reply that shows an item carries its picture (the author's words say what it is).
            button.prepend(createItemIcon(item.icon), ' ');
        }
    };

    /**
     * A reply's button.
     *
     * @param {Object} turn {replies, shows}
     * @param {number} index Its place among the replies.
     * @returns {HTMLElement}
     */
    const replyButton = (turn, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-primary vrroom-npc-reply';
        button.dataset.reply = replyKey(turn, index);
        labelReply(button, turn, index);
        button.addEventListener('click', () => show(open ? open.source.choose(Number(button.dataset.index)) : null));
        return button;
    };

    /**
     * Bring the open bubble's replies up to date (a task done, an item had, a time come), its line staying as it is.
     */
    const updateReplies = () => refreshReplies(open.free || open.leads || open.glitch ? null : open.source, replies, {
        make: replyButton, label: labelReply, home: close, say: (news) => {
            replynews.textContent = ['added', 'gone'].flatMap((key) => news[key].map((reply) =>
                replywords[key].replace('{reply}', () => reply))).join(' ');
        }});

    /**
     * Open the bubble with a line nobody asked for.
     *
     * @param {Object} person Who says it.
     * @param {string} line
     * @param {string} gesture Their gesture as they say it ('' for none).
     * @param {Object[]} [next] What they say after it: [{line, gesture, to, still (warn())}].
     * @param {string} [to] Whom of the room they say it to (an id; '': the visitor).
     * @param {boolean} [again] They have said it before: it only stands there again, and nothing waits until it is read.
     */
    const sayUnasked = (person, line, gesture, next = [], to = '', again = false) => {
        if (open) {
            closeBubble();
        }
        open = {person: person, unasked: true, line: true, text: line, to: String(to || ''), again: again, next: next,
            until: moment + (again ? 0 : readingTime(line, false)),
            source: {start: () => null, choose: () => null}};
        leaveOff(person);
        turnToSay(person);
        showTag(person, false);
        show({text: line, gesture: String(gesture || ''), replies: [], ending: ''});
    };

    /**
     * Keep the open conversation up to date, every frame: its replies, and whether this visitor waits for the character.
     *
     * @param {number} nowms Milliseconds.
     */
    const watchTalk = (nowms) => {
        if (open.line && open.next.length && nowms >= open.until) {
            const [{line, gesture, to, still}, ...next] = open.next;
            if (still && !still()) {
                open.next = next;
                return;
            }
            sayUnasked(open.person, line, gesture, next, to, !!still);
            return;
        }
        if (nowms - (open.checkedat || 0) >= REFRESH) {
            open.checkedat = nowms;
            updateReplies();
            const asking = open.asking;
            const state = asking && !asking.busy && !open.glitch ? env.questions.state(asking.slot) : '';
            if (state === 'right' || state === 'wrong') {
                // Answered in the page's own panel meanwhile.
                show(open.source.answered(state === 'right'));
                return;
            }
        }
        const waits = waitsNow();
        open.waitedat = waits || !open.waits ? nowms : open.waitedat;
        if (!!open.waits !== waits && (waits || nowms - open.waitedat >= YOURS_AFTER)) {
            showWaiting('', true);
        }
    };

    /**
     * Show a line that comes through wrong in the open bubble, with one button that asks for it again. A free conversation's
     * box stays as it is.
     *
     * @param {Object} person The character.
     * @param {Object} glitch {kind, text, lang} (glitch.js cleanGlitch())
     * @param {Function} again Called by the button: shows the line itself.
     */
    const showGlitch = (person, glitch, again) => {
        clearGlitch();
        // A free talk's own glitch is no line of the script: silent.
        speakLine(person, glitch.text, glitch.kind);
        open.glitch = true;
        heading.textContent = person.name;
        writeGlitch(text, glitch, glitchwords);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-primary vrroom-npc-reply';
        button.textContent = '1. ' + glitchwords.again;
        button.addEventListener('click', () => (open && open.glitch ? again() : null));
        replies.replaceChildren(button);
        replynews.textContent = '';
        replies.classList.remove('d-none');
        bubble.classList.remove('d-none');
        // (Measured, so that the pulse starts anew for the next one.)
        bubble.classList.toggle('vrroom-npc-glitching', bubble.offsetWidth >= 0);
        stopPointing(person);
        mouth.start(person, glitch.text);
        showWaiting(person.name + ' (' + glitchwords[glitch.kind] + '): ' + glitch.text);
        if (!open.unasked) {
            button.focus({preventScroll: true});
        }
    };

    /** The bubble shows a line as it is again. */
    const clearGlitch = () => {
        bubble.classList.remove('vrroom-npc-glitching');
        if (open && open.glitch) {
            open.glitch = false;
            replies.replaceChildren();
        }
    };

    /**
     * The movements a line comes with: its gesture (a tour's guide makes her own), and talking.
     *
     * @param {Object} person The character.
     * @param {Object} turn {text, gesture, point, lead}
     */
    const playLine = (person, turn) => {
        if (!person.avatar) {
            return;
        }
        if (!open.tour) {
            gestureLine(person, turn);
        }
        mouth.start(person, turn.text);
    };

    /**
     * Write above the line what is said of an answer, or why a question cannot be answered now.
     *
     * @param {string} words '' for nothing.
     */
    const writeNote = (words) => {
        note.textContent = words;
        note.classList.toggle('d-none', !words);
    };

    /**
     * Put the answers of the question the open bubble asks under its line (talkquestion.js).
     *
     * @param {Object} asking {slot}: open.asking, which a later turn or another talk replaces.
     * @param {Object[]} answers [{label, press()}]
     */
    const offerAnswers = (asking, answers) => {
        replies.replaceChildren(...answers.map((answer, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-primary vrroom-npc-reply';
            button.textContent = (index + 1) + '. ' + answer.label;
            button.addEventListener('click', () => (open && open.asking === asking && !asking.busy ? answer.press() : undefined));
            return button;
        }));
        if (!open.unasked && holdsFocus()) {
            replies.querySelector('button').focus({preventScroll: true});
        }
    };

    /**
     * Send the answer chosen, and go on by what the engine makes of it.
     *
     * @param {Object} asking open.asking
     * @param {Object} response What the engine expects for it.
     */
    const sendAnswer = (asking, response) => {
        const buttons = Array.from(replies.querySelectorAll('button'));
        const wait = (on) => {
            asking.busy = on;
            buttons.forEach((button) => (button.disabled = on));
        };
        wait(true);
        env.questions.answer(asking.slot, response).then((result) => {
            if (!open || open.asking !== asking) {
                return undefined;
            }
            if (result.right === null) {
                wait(false);
                return undefined;
            }
            const next = open.source.answered(result.right);
            show(next, saidOf(result, next ? next.text : ''));
            return undefined;
        }).catch((e) => {
            Log.debug(e);
            if (open && open.asking === asking) {
                wait(false);
                writeNote(askwords.failed);
                env.announce(askwords.failed);
            }
        });
    };

    /**
     * The line just shown asks a question of the activity: its answers are the replies.
     *
     * @param {Object} turn {text, asks}
     */
    const askQuestion = (turn) => {
        const asking = {slot: turn.asks, busy: false};
        open.asking = asking;
        const state = env.questions ? env.questions.state(turn.asks) : 'locked';
        if (state === 'preview') {
            // No attempt, so nothing to answer: a teacher tries both ways on.
            offerAnswers(asking, [true, false].map((right) => ({label: askwords[right ? 'right' : 'wrong'],
                press: () => show(open.source.answered(right))})));
            return;
        }
        if (state !== 'open') {
            writeNote(env.questions ? env.questions.locked(turn.asks) : '');
            return;
        }
        const waiting = document.createElement('p');
        waiting.className = 'vrroom-npc-status';
        waiting.textContent = '…';
        replies.replaceChildren(waiting);
        env.questions.ask(turn.asks).then((question) => {
            if (!open || open.asking !== asking) {
                return undefined;
            }
            if (!turn.text) {
                text.textContent = question.text;
                env.announce(question.text);
            }
            offerAnswers(asking, question.choices.length ? question.choices.map((choice) => ({label: choice.label,
                press: () => sendAnswer(asking, choice.response)}))
                : [{label: askwords.open, press: () => env.openQuestion(turn.asks)}]);
            return undefined;
        }).catch((e) => {
            Log.debug(e);
            if (open && open.asking === asking) {
                replies.replaceChildren();
                writeNote(askwords.failed);
            }
        });
    };

    /**
     * The talk is over.
     *
     * @param {Object} person The character.
     * @param {string} ending The ending it came to, or ''.
     * @param {string} said What the engine says of the answer that led to it.
     */
    const endTalk = (person, ending, said) => {
        tour.ended(String(person.data.id));
        closeBubble();
        if (said) {
            env.announce(said);
        }
        // Closed first: what the ending sets off (a rule's line by somebody near) opens a bubble of its own.
        if (ending && env.record) {
            env.record(person.data.id + '-' + ending);
        }
    };

    /**
     * Say a line that is in the open bubble: the gesture, the voice. One that only stands there again (sayUnasked()) is silent.
     *
     * @param {Object} person The character.
     * @param {Object} turn
     * @param {string} said What screen readers hear before it, or ''.
     * @returns {string} What screen readers hear.
     */
    const sayTurn = (person, turn, said) => {
        if (open.again) {
            return '';
        }
        playLine(person, turn);
        speakLine(person, turn.text);
        return (said ? said + ' ' : '') + person.name + ': ' + turn.text;
    };

    /**
     * Show a turn of the dialogue.
     *
     * @param {Object} turn {text, gesture, replies, ending, glitch, asks}
     * @param {string} [said] What the engine says of the answer that led to it.
     */
    const show = (turn, said = '') => {
        if (!open || (turn && turn.taken)) {
            return;
        }
        const person = open.person;
        if (turn && turn.shown) {
            // The item the chosen reply showed (recorded already, by the source's show()).
            showItemCard(turn.shown);
        }
        free.classList.add('d-none');
        replies.classList.remove('d-none');
        open.asking = null;
        writeNote(said);
        if (!turn || turn.ending) {
            endTalk(person, turn ? turn.ending : '', said);
            return;
        }
        if (turn.glitch) {
            // Its gesture and its replies wait for the line itself.
            showGlitch(person, turn.glitch, () => show(open.source.again()));
            return;
        }
        clearGlitch();
        heading.textContent = person.name;
        text.textContent = turn.text;
        close.classList.toggle('d-none', tour.asks(String(person.data.id)));
        // The keyboard was on a reply of the line before: it goes to the new one's, or it would be nowhere.
        const held = !!open.tour && holdsFocus();
        replies.replaceChildren();
        replynews.textContent = '';
        open.last = !turn.replies.length && !turn.asks;
        turn.replies.forEach((label, index) => replies.appendChild(replyButton(turn, index)));
        // A line nobody asked for: a click on it opens the talk.
        bubble.classList.toggle('vrroom-npc-line', !!open.line);
        bubble.classList.remove('d-none');
        const news = sayTurn(person, turn, said);
        if (turn.lead && (person.lead || (asking && asking.person === person))) {
            offerFollow(person);
        }
        showWaiting(news);
        if (turn.asks) {
            askQuestion(turn);
        }
        // A talk the student opened takes the keyboard (its replies, else its close button). A warning or a line nobody
        // asked for leaves it with the room, so the arrow keys still walk (Escape still closes it: the canvas's onKey).
        if (!open.unasked || held) {
            (replies.querySelector('button') || close).focus({preventScroll: true});
        }
    };

    /**
     * Under the line of a character that sets off: the choice to follow it. The keyboard goes back to the room at once, to
     * walk after it (1 still chooses); a line's own replies come first, and it goes once they are done.
     *
     * @param {Object} person The character.
     */
    const offerFollow = (person) => {
        if (replies.querySelector('button')) {
            return;
        }
        open.unasked = true;
        open.leads = true;
        if (person.lead && !person.along && typeof env.onTalk === 'function') {
            // Under way (as keepAsking()): no talk holds it back, in this browser or in one that walks it after this one.
            env.onTalk(person.data.id, false);
        }
        if (typeof env.follow === 'function' && !(env.isXr && env.isXr())) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-primary vrroom-npc-reply';
            button.textContent = '1. ' + turnwords.follow.replace('{name}', () => person.name);
            button.addEventListener('click', () => {
                closeBubble();
                env.follow(person.data.id);
            });
            replies.appendChild(button);
        }
        if (env.canvas) {
            env.canvas.focus({preventScroll: true});
        }
    };

    /**
     * Make the character's gesture and mood, and say its line to screen readers.
     *
     * @param {Object} person The character.
     * @param {Object} turn {text, gesture, point, mood}
     */
    const act = (person, turn) => {
        if (person.avatar) {
            gestureLine(person, turn);
            if (turn.mood && typeof person.avatar.setMood === 'function') {
                person.avatar.setMood(turn.mood);
            }
            mouth.start(person, turn.text);
        }
        if (env.announce && turn.text) {
            env.announce(person.name + ': ' + turn.text);
        }
    };

    /**
     * What goes on in a free conversation: the character thinks, or the student is listened to (the button ends it then).
     *
     * @param {boolean} [waiting] Whether the character is answering.
     */
    const showStatus = (waiting = !!open && !!open.free && open.free.isBusy()) => {
        const listens = !!open && !!open.mic && open.mic.listens();
        const idle = listens ? words.listening : '';
        status.textContent = waiting ? words.thinking : idle;
        micbutton.textContent = listens ? words.stop : words.speak;
        micbutton.classList.toggle('vrroom-npc-listening', listens);
    };

    /**
     * Show the free-talk part of the bubble: waiting ("Thinking...") or taking the student's line.
     *
     * @param {boolean} waiting Whether the character is answering.
     */
    const freeWaiting = (waiting) => {
        if (waiting && sayform.contains(document.activeElement)) {
            // The keyboard's place is lost as it is switched off.
            open.at = document.activeElement;
        }
        showStatus(waiting);
        saybox.disabled = waiting;
        saybutton.disabled = waiting;
        micbutton.disabled = waiting;
        askbutton.disabled = waiting;
    };

    const inHeadset = () => !!env.isXr && env.isXr();

    /**
     * The microphone and its checkbox, where the brain can listen and the talk goes on.
     *
     * @param {boolean} on
     */
    const showMic = (on) => {
        micbutton.classList.toggle('d-none', !on);
        autolabel.classList.toggle('d-none', !on);
    };

    /**
     * After a turn the keyboard is in the text box, or on the microphone it was on. Whoever has gone elsewhere (the room, the
     * talk's earlier lines) stays there.
     *
     * @param {Object} convo The conversation (open).
     * @param {boolean} ended Whether only Continue is left.
     */
    const keepFocus = (convo, ended) => {
        if (inHeadset()) {
            // A text box in focus would open the headset's own keyboard.
            return;
        }
        const now = document.activeElement;
        const was = convo.at;
        const lost = !convo.begun || !now || now === document.body || now === was;
        convo.at = null;
        convo.begun = true;
        if (ended && now !== chat.element) {
            continuebutton.focus({preventScroll: true});
        } else if (lost) {
            (was === micbutton || was === autobox ? was : saybox).focus({preventScroll: true});
        }
    };

    /**
     * A turn of a free conversation that comes through wrong: the glitch in its place, the turn itself (its words, voice,
     * gesture and progress) held until the student answers, with the button or in their own words.
     *
     * @param {Object} convo The conversation (open).
     * @param {Object} turn A normalised turn with a glitch.
     */
    const holdBack = (convo, turn) => {
        convo.held = turn;
        free.classList.remove('d-none');
        sayform.classList.remove('d-none');
        continuebutton.classList.add('d-none');
        showMic(convo.free.canListen());
        askbutton.classList.add('d-none');
        freeWaiting(false);
        chat.theirs(convo.person.name);
        showGlitch(convo.person, turn.glitch, () => hearAgain(convo, ''));
        chat.keep();
        convo.mic.answered();
    };

    /**
     * The student answered a glitch: the turn held back shows at once, without the AI. What they wrote is theirs to send after
     * reading it, unless it asked for the line again; what they spoke was said.
     *
     * @param {Object} convo The conversation (open).
     * @param {string} said Their words; '' for the button.
     * @param {boolean} [spoken] Whether it went by itself.
     */
    const hearAgain = (convo, said, spoken = false) => {
        const held = convo.held;
        convo.held = null;
        const entry = said ? chat.mine(said, !spoken) : null;
        if (!said) {
            // The line itself, in place of what came through.
            chat.replace();
        }
        convo.free.repair(said).then((repair) => {
            if (open === convo && said && !repair && !spoken && !saybox.value) {
                write(said);
                entry.remove();
            }
            return undefined;
        }).catch((e) => Log.debug(e));
        showFree(convo, Object.assign({}, held, {glitch: null}));
    };

    /**
     * Show a turn of a free conversation.
     *
     * @param {Object} convo The conversation (open).
     * @param {Object} turn A normalised turn (freetalk.js normaliseTurn()).
     */
    const showFree = (convo, turn) => {
        const person = convo.person;
        clearGlitch();
        showHint();
        if (turn.glitch) {
            holdBack(convo, turn);
            return;
        }
        heading.textContent = person.name;
        chat.theirs(person.name);
        text.textContent = turn.text;
        replies.classList.add('d-none');
        free.classList.remove('d-none');
        bubble.classList.remove('d-none');
        showProgress(convo, turn);
        act(person, turn);
        speakFreely(convo, turn);
        showHint(turn.hint);
        // Over without its goal (the turn limit): Continue all the same, and no ending is recorded.
        const ended = turn.done !== false || turn.over === true;
        sayform.classList.toggle('d-none', ended);
        continuebutton.classList.toggle('d-none', !ended);
        showMic(!ended && convo.free.canListen());
        askbutton.classList.toggle('d-none', ended || !convo.free.canHint());
        freeWaiting(false);
        saybox.disabled = !turn.listen;
        saybutton.disabled = !turn.listen;
        // The server recorded the ending. What it does in the room comes as the bubble closes, as after a script's: the
        // student reads the last line first, and a line said by someone else then has the room.
        convo.ended = turn.done !== false ? String(person.data.id) + '-' + turn.done : '';
        chat.keep();
        keepFocus(convo, ended);
    };

    /**
     * The student's line goes to the character, and into the chat.
     *
     * @param {Object} convo The conversation (open).
     * @param {boolean} spoken Whether it goes by itself.
     * @returns {boolean} Whether it went.
     */
    const sendLine = (convo, spoken) => {
        const said = cleanLine(saybox.value);
        const held = !!convo.held && said !== '';
        if (!held && (convo.held || !convo.free || !convo.free.say(said))) {
            return false;
        }
        write('');
        if (spoken && env.announce) {
            env.announce(chat.words.you + ': ' + said);
        }
        if (held) {
            hearAgain(convo, said, spoken);
        } else {
            chat.mine(said, !spoken);
        }
        return true;
    };

    /**
     * The student's voice in a free conversation.
     *
     * @param {Object} convo The conversation.
     * @returns {Object} createTalkMic()
     */
    const micOf = (convo) => createTalkMic({
        listen: (quietly) => convo.free.listen(quietly),
        stop: () => (convo.free ? convo.free.stopListening() : null),
        heard: (said) => {
            write(cleanLine([saybox.value.trim(), said].filter((part) => part).join(' ')));
        },
        send: () => sendLine(convo, true),
        auto: () => autobox.checked,
        waits: () => convo.free.isBusy() || (!!env.voices && env.voices.sounds()),
        onChange: () => showStatus(),
        onKept: () => {
            if (!autobox.checked && !inHeadset()) {
                saybox.focus({preventScroll: true});
            }
        },
    });

    /**
     * Talk to a character a character brain runs: its module's source, else (on any failure) the scripted dialogue.
     *
     * @param {Object} person The character.
     * @param {Object} brain Its launch config {name, module, config}.
     * @param {string} opening The line its script opens with now.
     */
    const talkFreely = (person, brain, opening) => {
        const convo = open;
        let sent = new Set();
        const context = Object.assign({}, typeof env.brainContext === 'function' ? env.brainContext() : {},
            {characterid: String(person.data.id), name: person.name, opening: opening, places: () => {
                // Read by the source as each line is sent; the turn may point only at one of these.
                const places = person.data.directions === true || person.data.guide === true ? placesNow(person) : [];
                sent = new Set(places.map((place) => place.id));
                return places.map(({id, name, words: where}) => ({id: id, name: name, words: where}));
            }});
        heading.textContent = person.name;
        text.textContent = '';
        showProgress(convo, null);
        write('');
        convo.mic = micOf(convo);
        replies.replaceChildren();
        replies.classList.add('d-none');
        sayform.classList.remove('d-none');
        continuebutton.classList.add('d-none');
        showMic(false);
        askbutton.classList.add('d-none');
        free.classList.remove('d-none');
        bubble.classList.remove('d-none');
        freeWaiting(true);
        convo.free = createFreeTalk({
            load: () => env.loadBrain(brain.module),
            config: brain.config || {},
            context: context,
            pointable: () => sent,
            mustListen: inHeadset,
            writing: () => !!convo.held || saybox.value.trim() !== '',
            onBusy: (busy) => {
                if (open === convo) {
                    if (busy) {
                        mouth.stop();
                    }
                    freeWaiting(busy);
                }
            },
            onMoment: () => {
                if (open === convo && words.moment) {
                    chat.theirs(person.name, true);
                    text.textContent = words.moment;
                    chat.keep();
                    if (env.announce) {
                        env.announce(person.name + ': ' + words.moment);
                    }
                }
            },
            onTurn: (turn) => {
                if (open === convo) {
                    showFree(convo, turn);
                }
            },
            onCounted: (name) => {
                if (typeof env.brainCounted === 'function') {
                    Promise.resolve(env.brainCounted(String(person.data.id), name)).catch((e) => Log.debug(e));
                }
            },
            onFail: (error) => {
                // The brain could not talk (no module, no AI, an error, too slow): the scripted dialogue instead.
                window.console.warn('VR room: the character ' + person.data.id + ' talks from its script:', error);
                if (open !== convo) {
                    return;
                }
                convo.mic.close();
                convo.free = null;
                chat.end();
                showHint();
                show(convo.source.start());
            },
        });
        convo.free.begin();
    };

    sayform.addEventListener('submit', (e) => {
        e.preventDefault();
        if (open && open.free) {
            if (cleanLine(saybox.value)) {
                open.mic.sent();
            }
            sendLine(open, false);
        }
    });
    saybox.addEventListener('keydown', (e) => {
        if (open && open.free && !['Enter', 'Tab', 'Shift'].includes(e.key)) {
            open.mic.touch();
        }
        // Enter sends, Shift+Enter starts a new line.
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (sayform.requestSubmit) {
                sayform.requestSubmit();
            } else {
                sayform.dispatchEvent(new Event('submit', {cancelable: true}));
            }
        }
    });
    askbutton.addEventListener('click', () => {
        if (open && open.free && !open.held) {
            open.mic.stop();
            open.free.hint();
        }
    });
    saybox.addEventListener('input', () => {
        growBox();
        if (open && open.free) {
            open.mic.stop();
            open.free.stir();
        }
    });
    ['pointerdown', 'focus'].forEach((name) => saybox.addEventListener(name, () => {
        if (open && open.free) {
            open.mic.touch();
        }
    }));
    autobox.addEventListener('change', () => {
        if (open && open.free && !autobox.checked) {
            open.mic.manual();
        }
        if (typeof env.saveAutosend === 'function') {
            env.saveAutosend(autobox.checked);
        }
    });
    micbutton.addEventListener('click', () => {
        if (open && open.free && open.free.canListen()) {
            open.mic.press();
        }
    });
    continuebutton.addEventListener('click', () => closeBubble());

    /**
     * The line a character's script opens with now, when its brain is to talk now (freetalk.js brainTalks()).
     *
     * @param {Object} person The character.
     * @param {boolean} [scripted] Whether the script is to talk in any case.
     * @returns {string|null} Null: the script talks.
     */
    const brainOpening = (person, scripted) => {
        const brain = person.data.brain;
        // In a headset nobody can type: whoever cannot be heard there either (speakready.js) has the script, as where the AI
        // doesn't answer.
        if (scripted || !brain || typeof brain.module !== 'string' || typeof env.loadBrain !== 'function'
                || (inHeadset() && !(env.isHeard && env.isHeard(brain.module)))) {
            return null;
        }
        const opening = startLineOf(person.data.dialogue || null, typeof env.facts === 'function' ? env.facts() : {});
        return brainTalks(person.data.dialogue, opening) ? opening : null;
    };

    /**
     * Whether a talk with somebody has to wait for a tour.
     *
     * @param {Object} person
     * @returns {boolean}
     */
    const tourComesFirst = (person) => {
        if (tour.isOn(String(person.data.id))) {
            // On a tour, one's own or the room's: its line again.
            tour.show();
            return true;
        }
        // A guide's opening question first (tourgreet.js).
        return !!open && tour.asks(String(open.person.data.id));
    };

    const talk = (person, scripted) => {
        if (isSilent(person.data)) {
            return;
        }
        if (walkup && walkup.person !== person) {
            endWalkUp();
        }
        walkup = null;
        if (open && open.person === person && !open.line) {
            return;
        }
        if (tourComesFirst(person)) {
            return;
        }
        const guide = open ? open.guide || (open.tour && open.tour.closed) : null;
        if (open) {
            // As the cross does: an AI conversation's voice and recording stop too.
            closeBubble('other');
        }
        if (typeof env.foldRole === 'function') {
            env.foldRole(false, true);
        }
        clearGlitch();
        leaveOff(person);
        const id = String(person.data.id);
        const script = scriptedSource(person.data.dialogue, {count: (name, line) => {
            // Asked to speak more slowly: the next line is.
            open.slower = name === 'slower';
            return env.count && env.count(id, name, line);
        },
            asked: (slot) => (env.questions ? env.questions.state(slot) : 'locked'),
            soon: (slot) => env.questions && env.questions.prepare(slot),
            glitch: (line) => !!env.glitch && env.glitch(id, line), facts: env.facts, fill: env.fill, show: env.showItem,
            takes: (to, from) => tour.takes(person.data, to, from)});
        const talk = guided(person, script);
        open = {person: person, source: person.data.directions === true && placewords.directions ?
            withDirections(talk, () => placesNow(person), placewords, (id) => !!askWay(person, id), talk.hasanswered) : talk};
        const mine = open;
        open.endings = script.endings;
        open.guide = guide;
        aside.clear(person);
        showTag(person, false);
        if (!person.along && typeof env.onTalk === 'function') {
            env.onTalk(person.data.id, true);
        }
        if (env.record) {
            env.record(person.data.id);
        }
        if (open !== mine) {
            // Talking to them set off somebody's line: that one stands.
            return;
        }
        const opening = brainOpening(person, scripted);
        if (opening !== null) {
            showWaiting();
            talkFreely(person, person.data.brain, opening);
            return;
        }
        show(open.source.start());
    };

    /** The walk up to a character is over: one who waited for it goes on. */
    const endWalkUp = () => {
        const was = walkup;
        walkup = null;
        if (was && was.asked && typeof env.onTalk === 'function') {
            env.onTalk(was.person.data.id, false);
        }
    };

    /**
     * No way up to them: say so.
     *
     * @param {Object} person The character.
     */
    const giveUpWalk = (person) => {
        endWalkUp();
        if (typeof env.tooFar === 'function') {
            env.tooFar(person.name);
        }
    };

    /**
     * Walk the visitor up to a character, to talk to it there (update()); where no walk goes, say it is too far away.
     *
     * @param {Object} person The character.
     */
    const walkUpTo = (person) => {
        const place = {target: person.at, floor: floorOf(person), size: null};
        // Further off from somebody much taller, or their face is above the picture (in a headset: overhead).
        const over = headOf(person) - floorOf(person) - 1.9;
        if (over > 0) {
            place.stop = Math.min(3.2, 1.3 + 0.9 * over);
        }
        const way = typeof env.walkTo === 'function' && typeof env.findPath === 'function'
            ? wayTo(feet(), place, env.findPath, env.canStand || (() => true)) : null;
        if (way && way.length && env.walkTo(way[way.length - 1], [person.at[0], headOf(person), person.at[2]])) {
            walkup = walkup || {person: person, best: Infinity, since: 0, asked: false, walked: 0};
        } else {
            giveUpWalk(person);
        }
    };

    /**
     * Ask somebody on a round to wait for the visitor who walks up to them, unless somebody else has them, or another browser
     * walks them in the live room (which hears of no talk from so far off).
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const askToWait = (person) => {
        const drives = typeof env.drives !== 'function' || env.drives();
        if (!drives || !person.patrol || outing(person) || person.away || turns.has(person.data.id)) {
            return false;
        }
        if (typeof env.onTalk === 'function') {
            env.onTalk(person.data.id, true);
        }
        return true;
    };

    /**
     * Before a talk with somebody much taller: the view looks up to their face, where nobody has tilted it (controls.js
     * lookUp()). The talk waits for it, or its words would slide away under the mouse.
     *
     * @param {Object} person The character.
     * @returns {boolean} Whether the view is on its way up.
     */
    const looksUpTo = (person) => {
        if (typeof env.lookUp !== 'function' || (walkup && walkup.lookedup)
                || !env.lookUp([person.at[0], headOf(person), person.at[2]])) {
            return false;
        }
        walkup = walkup || {person: person, best: Infinity, since: 0, asked: false, walked: 0};
        walkup.lookedup = true;
        return true;
    };

    /**
     * Each frame: at the end of a walk up to a character, talk to it, or go after one who has gone on, for a while.
     *
     * @param {number} dt Seconds.
     */
    const watchWalkUp = (dt) => { // eslint-disable-line complexity
        if (!walkup) {
            return;
        }
        const {person} = walkup;
        const gap = distance(person);
        // (A page nobody looked at for a while has not walked meanwhile.)
        const step = Math.min(QUIET_STEP, dt);
        walkup.walked += step;
        walkup.since = gap < walkup.best - 0.3 ? 0 : walkup.since + step;
        walkup.best = Math.min(walkup.best, walkup.since ? walkup.best : gap);
        // Only one who goes on can lead the visitor about; the way to somebody who stays may well go round a building.
        const goes = !!person.patrol || !!outing(person) || !!person.away || !!person.walk;
        const late = goes && walkup.since >= WALK_UP;
        // (The walk ends with a turn to them: a bubble opened before it stood over a wall, then slid off under the mouse.)
        const comes = env.walking() || (typeof env.turning === 'function' && env.turning());
        if (!late && (comes || (goes && walkup.walked < WALK_AGAIN))) {
            return;
        }
        if (gapTo(person) <= EARSHOT) {
            // Next time round, once the view has looked up.
            if (!looksUpTo(person)) {
                talk(person);
            }
            return;
        }
        if (!goes || (late && (walkup.asked || !askToWait(person)))) {
            giveUpWalk(person);
            return;
        }
        Object.assign(walkup, late ? {asked: true, best: gap, since: 0} : {}, {walked: 0});
        walkUpTo(person);
    };

    /**
     * Go to a character to talk: at once, or walking up to it first where it is too far off.
     *
     * @param {Object} person The character.
     */
    const talkOrWalkUp = (person) => {
        const talking = !!open && open.person === person && !open.line;
        if (!talking && !tour.isOn(String(person.data.id)) && gapTo(person) > EARSHOT) {
            endWalkUp();
            walkUpTo(person);
        } else {
            if (walkup && walkup.person !== person) {
                endWalkUp();
            }
            if (talking || tour.isOn(String(person.data.id)) || !looksUpTo(person)) {
                talk(person);
            }
        }
    };

    close.addEventListener('click', () => (open && tour.asks(String(open.person.data.id)) ? null : closeBubble()));
    // "Come here a second.": the line of somebody nobody asked may stand over a face, their own or another's (a small window, a
    // phone), so a click or tap on it is one on whoever stands behind it near enough to talk to, else on the one who says it.
    // The replies of an open talk are its buttons: there its words do nothing.
    bubble.addEventListener('click', (e) => {
        if (!open || !open.line || e.target.closest('button')) {
            return;
        }
        const box = env.canvas.getBoundingClientRect();
        const behind = characterAt({x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2});
        const person = behind && gapTo(behind.person) <= EARSHOT ? behind.person : open.person;
        if (!isSilent(person.data)) {
            talkOrWalkUp(person);
        } else {
            closeBubble();
        }
    });
    const onKey = (e) => {
        if (!open) {
            return;
        }
        if (e.key === 'Escape' && tour.asks(String(open.person.data.id))) {
            // It stays until it is answered; the way out of the room is the page's.
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            if (open.free) {
                open.free.stopListening();
            }
            closeBubble();
            return;
        }
        if (e.target === saybox) {
            // Typing a line: its digits are words, not replies.
            return;
        }
        const n = Number(e.key);
        const buttons = replies.querySelectorAll('button');
        if (n >= 1 && n <= buttons.length) {
            e.preventDefault();
            buttons[n - 1].click();
        }
    };
    bubble.addEventListener('keydown', onKey);
    if (env.canvas) {
        env.canvas.addEventListener('keydown', onKey);
    }

    const clear = () => {
        token++;
        ring.show(null);
        if (ring.mesh.parent) {
            ring.mesh.parent.remove(ring.mesh);
        }
        walkup = null;
        tour.end();
        aside.clear();
        told = null;
        closeBubble();
        people.forEach((person) => {
            if (person.fade) {
                person.fade.end();
            }
            if (person.raybody) {
                person.raypost.dispose();
                person.raybody.material.dispose();
            }
            if (person.avatar) {
                if (person.avatar.group.parent) {
                    person.avatar.group.parent.remove(person.avatar.group);
                }
                person.avatar.dispose();
            }
            if (person.ready) {
                person.ready.dispose();
            }
        });
        people = [];
        passers = [];
        movers = [];
        talks = [];
        if (typeof env.publish === 'function') {
            env.publish(null);
        }
        sent = false;
        turns.clear();
        coming.clear();
        gone.clear();
        leads.clear();
        asking = null;
        faces.clear();
        seengesture.clear();
    };

    const personOf = (object) => {
        for (let o = object; o; o = o.parent) {
            const person = people.find((p) => p.avatar && p.avatar.group === o);
            if (person) {
                return person;
            }
        }
        return null;
    };

    /** @returns {boolean} Whether this visitor is in a live room now. */
    const isLive = () => typeof env.live === 'function' && env.live();

    /**
     * Where a rule may send somebody (placeSent()), on the floor there.
     *
     * @param {string} id
     * @returns {Object|null} {at, yaw (or null)}
     */
    const standAt = (id) => {
        const place = placeSent(scene, id);
        if (place && place.zone && typeof env.floorAt === 'function') {
            const floor = env.floorAt(place.at[0], place.at[2], place.at[1]);
            place.at[1] = Number.isFinite(floor) ? floor : place.at[1];
        }
        return place;
    };

    /**
     * The post that is somebody's outing's to come back to, or null while they stand at it.
     *
     * @param {Object} person The character.
     * @returns {Object|null} {at, facing}
     */
    const homeOf = (person) => {
        const out = person.lead || (person.scripted && person.scripted.lead) || person.tour || person.away
            || person.walk || person.along;
        return (out && out.home) || person.scripted || null;
    };

    /**
     * A post on a seat, or beside it when a visitor sits there now, or for a figure that cannot sit.
     *
     * @param {Object} person The character.
     * @param {Object} post {at, yaw, seated, floor, seat}
     * @returns {Object}
     */
    const seatOrBeside = (person, post) => {
        const isFree = !env.seatHeld || !env.seatHeld(post.seat);
        if (!post.seated || (isFree && !(person.figure && !person.figure.seat))) {
            return post;
        }
        const place = placeOf(person.data, (scene || {}).environment);
        const beside = place.seated ? besideSeat(place) : null;
        return beside ? {at: beside.position, yaw: beside.yaw, seated: false, floor: beside.floor, seat: null} : post;
    };

    /**
     * Give somebody a new post.
     *
     * @param {Object} person The character.
     * @param {Object} post {at, yaw, seated, floor, seat}
     */
    const takePost = (person, post) => {
        const sat = person.seated;
        person.post = {at: post.at.slice(), yaw: post.yaw};
        Object.assign(person, {yaw: post.yaw, seated: post.seated, floor: post.floor, seat: post.seat});
        // On the way back to the old post already: at the new one at once.
        if (person.lead && person.lead.step === 'home') {
            person.lead = null;
        }
        if (person.scripted && person.scripted.lead && person.scripted.lead.step === 'home') {
            person.scripted.lead = null;
        }
        // Away from their post, with the visitor or in a cut scene: they come back to the new one.
        const kept = homeOf(person);
        if (kept) {
            Object.assign(kept, {at: post.at.slice(), facing: post.yaw});
        } else {
            Object.assign(person, {at: post.at.slice(), facing: post.yaw, near: 0, warned: null, gaze: null, gazed: null});
        }
        if (person.patrol) {
            Object.assign(person.patrol, {path: null, resume: true});
        }
        if (person.avatar) {
            if (sat && !post.seated && person.avatar.stand) {
                person.avatar.stand();
            } else if (post.seated && person.avatar.sit) {
                person.avatar.sit({position: post.at, yaw: post.yaw * Math.PI / 180 + Math.PI});
            }
            if (person.avatar.setGround) {
                person.avatar.setGround(floorOf(person));
            }
            pose(person);
        }
    };

    /**
     * Where the rules want somebody now.
     *
     * @param {Object} person The character.
     * @param {Object} places Person id → where a rule sent them last.
     * @returns {string|undefined} moveTo()
     */
    const sentTo = (person, places) => (isWith(person.data, places) ? WITH : places[person.data.id]);

    /**
     * How much room somebody needs, when it is more than a visitor does.
     *
     * @param {Object} person The character.
     * @returns {Object|null} {half (their width, m), height (m)}
     */
    const bulkOf = (person) => {
        const shape = person.figure && person.avatar.shape ? person.avatar.shape() : null;
        if (person.bulk === undefined && shape) {
            shape.geometry.computeBoundingBox();
            const {min, max} = shape.geometry.boundingBox;
            const bulk = {half: Math.max(-min.x, max.x) * person.size, height: person.figure.height * person.size};
            person.bulk = bulk.half > 0.4 || bulk.height > 1.9 ? bulk : null;
        }
        return person.bulk || null;
    };

    /**
     * Somebody at this visitor's side: they walk with them from now on, and are this browser's alone (companion.js).
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const goAlong = (person) => {
        if (person.along) {
            return false;
        }
        if (open && open.person === person && typeof env.onTalk === 'function') {
            // For the others the talk is over: theirs stands where it always did.
            env.onTalk(person.data.id, false);
        }
        if (person.seated && person.avatar && person.avatar.stand) {
            person.avatar.stand();
        }
        const home = {at: person.own.at.slice(), facing: person.own.yaw};
        Object.assign(person, {seated: false, seat: null, lead: null, away: null, gaze: null, gazed: null, warned: null});
        const looks = new THREE.Vector3();
        // On the visitor's own side of a wall.
        const isBeside = (from, point) => {
            const way = typeof env.findPath === 'function' ? env.findPath(from, point) : null;
            return !env.findPath || (!!way && Array.isArray(way.points)
                && lengthOf(way.points) <= 1.3 * Math.hypot(point[0] - from[0], point[2] - from[2]) + 0.3);
        };
        // Somebody wide has a grid of the room of their own (controls.js gridFor()); until it is made one asks place by place.
        const gridOf = () => {
            const bulk = bulkOf(person);
            const grid = bulk && typeof env.gridFor === 'function' ? env.gridFor(bulk) : null;
            return grid && grid.isReady() ? grid : null;
        };
        const stands = (point) => {
            const grid = gridOf();
            if (grid) {
                return grid.freeAt(point);
            }
            return typeof env.canStand !== 'function' || !!env.canStand(point, bulkOf(person) || undefined);
        };
        const settle = () => {
            if (person.avatar.setGround) {
                person.avatar.setGround(person.at[1]);
            }
            pose(person);
        };
        person.along = {home: home, path: [], blocked: 0, walks: false, turning: false, walker: createCompanion({
            visitor: () => {
                viewing().getWorldDirection(looks);
                return {at: feet(), yaw: Math.atan2(-looks.x, -looks.z), onfoot: typeof env.onFoot !== 'function' || env.onFoot()};
            },
            fits: (point) => stands(point) && !crosses([point, point], closedZones('')) && isBeside(feet(), point)
                && !people.some((q) => q !== person && isThere(q) && Math.abs(q.at[1] - point[1]) < 1.5
                    && Math.hypot(q.at[0] - point[0], q.at[2] - point[2]) < 2 * BODY),
            way: (from, to) => {
                const grid = gridOf();
                const pathed = grid || (typeof env.findPath === 'function' ? env : null);
                const found = pathed ? pathed.findPath(from, to) : {points: [from, to]};
                const points = found && Array.isArray(found.points) ? found.points.slice(1) : [];
                if (!points.length || !openWay(person, points, '')) {
                    return null;
                }
                // Wide or tall: only where they fit all the way.
                return grid || !bulkOf(person) || stepsOf(from, points).every(stands) ? points : null;
            },
            seen: (point) => (typeof env.sees === 'function' ? env.sees(point) : true),
            calm: isCalm,
            walk: (path, dt, pace) => {
                person.along.path = path;
                const there = walkOn(person, dt, pace);
                lookAhead(person);
                settle();
                return {path: person.along.path, there: there};
            },
            put: (point, yaw) => {
                const floor = typeof env.floorAt === 'function' ? env.floorAt(point[0], point[2], point[1]) : point[1];
                Object.assign(person, {at: [point[0], Number.isFinite(floor) ? floor : point[1], point[2]],
                    facing: yaw * 180 / Math.PI + 180});
                if (person.fade) {
                    person.fade.end();
                }
                person.fade = isCalm() || person.hidden ? null : fadePerson(person.avatar.group, true, 0.4);
                settle();
            },
            stand: (dt, point) => {
                person.avatar.lookAt(point);
                // The feet follow only a wide turn.
                const want = bearingTo(person, point);
                const off = Math.abs(((want - person.facing + 540) % 360) - 180);
                person.along.turning = person.along.turning ? off > 1 : off > 50;
                if (person.along.turning) {
                    turnTowards(person, want, Math.min(LEAD_STEP, dt) * 0.6);
                }
            },
        })};
        if (person.avatar && !person.guest && !person.hidden) {
            // Here already: they come over.
            person.along.walker.comes();
        }
        return true;
    };

    /**
     * One frame of somebody who walks with this visitor.
     *
     * @param {Object} person The character (person.along).
     * @param {number} dt Seconds.
     */
    const stepAlong = (person, dt) => {
        if (!person.avatar || person.hidden || person.scripted) {
            return;
        }
        if ((open && open.person === person && !open.said) || speaks(person)) {
            faceVisitor(person, dt);
        } else if (open && !open.unasked && !open.line) {
            // Somebody else's talk: they stand by, and listen.
            person.avatar.lookAt([open.person.at[0], headOf(open.person), open.person.at[2]]);
        } else {
            const bulk = bulkOf(person) || {half: 0, height: 0};
            person.along.walker.step({at: person.at, half: Math.max(0.3, bulk.half), tall: bulk.height}, dt);
        }
    };

    /**
     * Put somebody where a rule sent them, or back at their own place. In a live room nobody is moved who walks about there,
     * as one browser walks them for everybody: they are once the visitor has left it.
     *
     * @param {Object} person The character.
     * @param {string} [to] A start point's or a zone's id, or WITH: to this visitor's side; none or HOME: their own place.
     * @returns {boolean} Whether they were moved.
     */
    const moveTo = (person, to) => {
        const back = to === undefined || to === HOME;
        const place = back || to === WITH ? null : standAt(String(to));
        if (to !== WITH && (back ? !person.own : !place)) {
            // (Also one who waits in another room from now on.)
            person.along = null;
            return false;
        }
        // Who walks with this visitor is theirs alone, unless one browser walks them about for everybody.
        person.stays = isLive() && !person.guest && !person.along
            && (!!person.patrol || !!person.data.tour || (to !== WITH && person.data.leads === true));
        if (person.stays) {
            return false;
        }
        // Their own place is their post, wherever they are just now.
        person.own = person.own || {at: (homeOf(person) || person).at.slice(), yaw: person.yaw, seated: person.seated,
            floor: person.floor, seat: person.seat};
        person.kept = null;
        if (to === WITH) {
            return goAlong(person);
        }
        person.along = null;
        const post = place ? {at: place.at, yaw: place.yaw === null ? person.yaw : place.yaw, seated: false, floor: place.at[1],
            seat: null} : seatOrBeside(person, person.own);
        takePost(person, post);
        if (!place) {
            person.own = null;
        }
        return true;
    };

    /** Whoever a live room kept where they were is moved once the visitor has left it. */
    const moveLate = () => {
        if (isLive()) {
            keepNone();
            return;
        }
        const late = people.filter((person) => person.stays);
        late.forEach((person) => {
            onfoot.end(person);
            person.stays = false;
            moveTo(person, sentTo(person, wanted.places));
        });
        if (late.length && env.onPosts) {
            env.onPosts();
        }
    };

    /**
     * One frame of somebody's slow coming or going.
     *
     * @param {Object} person The character.
     * @param {number} dt Seconds.
     */
    const stepFade = (person, dt) => {
        if (person.fade && person.fade.step(dt)) {
            person.fade = null;
        }
    };

    /**
     * End what somebody does with this visitor, as they are hidden. What they do for others in a live room (leading somebody, a
     * class's tour, which goes on for this visitor as well) goes on.
     *
     * @param {Object} person The character.
     * @param {boolean} [silent] Without a word of it: they go on as another part, or their going is told by itself.
     * @param {boolean} [leaves] They leave on foot: what they are saying goes on until they are gone.
     */
    const endWith = (person, silent = false, leaves = false) => {
        const group = env.tour && env.tour.group;
        if (tour.running() === String(person.data.id) && !(group && group.active())) {
            tour.leave();
        }
        if (open && open.person === person && !open.tour && !(leaves && open.unasked)) {
            closeBubble('gone');
            if (!silent) {
                env.announce(turnwords.gone.replace('{name}', () => person.name));
            }
        }
        if (asking && asking.person === person) {
            asking = null;
        }
        if (!leaves) {
            aside.clear(person);
        }
        if (walkup && walkup.person === person) {
            endWalkUp();
        }
        if (person.lead && person.lead.who === 'me') {
            // Out of sight, back to the post.
            Object.assign(person, {at: person.lead.home.at, facing: person.lead.home.facing, lead: null});
            pose(person);
        }
    };

    /**
     * Hide somebody, or show them again. Whatever they do with this visitor ends first (endWith()).
     *
     * @param {Object} person The character.
     * @param {boolean} hide
     * @param {number} seconds How long they take to go or come.
     * @param {boolean} [silent] endWith()
     * @param {boolean} [leaves] endWith()
     */
    const hideOrShow = (person, hide, seconds, silent = false, leaves = false) => {
        if (hide) {
            endWith(person, silent, leaves);
        }
        person.hidden = hide;
        if (!hide) {
            // A visitor may have taken the seat meanwhile.
            const {at, yaw, seated, floor, seat} = person;
            const post = seatOrBeside(person, {at, yaw, seated, floor, seat});
            if (post.seated !== seated) {
                takePost(person, post);
            }
        }
        if (person.fade) {
            person.fade.end();
            person.fade = null;
        }
        if (!person.avatar) {
            return;
        }
        if (seconds > 0) {
            person.fade = fadePerson(person.avatar.group, !hide, seconds);
        } else {
            person.avatar.group.visible = !hide;
        }
    };

    /**
     * Whether somebody still says a line that nobody asked for: as long as it takes to read.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const speaks = (person) => aside.speaks(person) || (!!open && open.person === person && !!open.line
        && (moment < open.until || open.next.length > 0));

    const onfoot = createOnFoot({
        path: (from, to) => {
            if (typeof env.findPath !== 'function') {
                return [to.slice()];
            }
            const found = env.findPath(from, to);
            return found && Array.isArray(found.points) && found.points.length ? found.points.slice(1) : null;
        },
        walkOn: (person, dt, pace) => {
            const there = walkOn(person, dt, pace);
            if (person.avatar.setGround) {
                // Up and down with the floor under them, as this visitor's own feet.
                person.avatar.setGround(person.at[1]);
            }
            return there;
        },
        turn: turnTowards,
        bearing: bearingTo,
        seen: (point) => {
            const eye = viewing();
            const seen = new THREE.Vector3(point[0], point[1] + HEAD / 2, point[2]).project(eye);
            return seen.z < 1 && Math.abs(seen.x) < 1.1 && Math.abs(seen.y) < 1.4;
        },
        free: (point) => !everyone().some((q) => Math.hypot(q[0] - point[0], q[2] - point[2]) < 2 * BODY),
        clear: (person) => !everyone().concat(people.filter((q) => q !== person && q.avatar && q.avatar.group.visible)
            .map((q) => q.at)).some((q) => Math.hypot(q[0] - person.at[0], q[2] - person.at[2]) < 2.5 * BODY),
        show: (person, visible) => {
            person.avatar.group.visible = visible;
        },
        talks: (person) => !!open && open.person === person && !open.unasked && !person.hidden,
        speaks: (person) => speaks(person) || (typeof env.heard === 'function' && env.heard(String(person.data.id))),
        listen: (person, dt) => faceVisitor(person, dt),
        pose: pose,
        fade: (person, comes, seconds) => {
            if (person.fade) {
                person.fade.end();
            }
            person.fade = fadePerson(person.avatar.group, comes, seconds);
        },
        settle: (person, home) => {
            if (person.fade) {
                person.fade.end();
                person.fade = null;
            }
            Object.assign(person, {at: home.at.slice(), facing: home.facing, seated: !!home.seated, near: 0});
            person.avatar.lookAt(null);
            if (person.avatar.setGround) {
                person.avatar.setGround(floorOf(person));
            }
            if (person.seated && person.avatar.sit) {
                person.avatar.sit({position: person.at, yaw: person.facing * Math.PI / 180 + Math.PI});
            }
            pose(person);
            person.avatar.group.visible = !person.hidden;
            if (person.hidden) {
                endWith(person, true);
            }
        },
    });

    /**
     * Where somebody stands on their feet: beside their seat, when they sit.
     *
     * @param {Object} person The character.
     * @param {Object} post {at, facing, seated}
     * @returns {number[]} [x, y, z]
     */
    const onFeet = (person, post) => {
        const place = post.seated ? placeOf(person.data, (scene || {}).environment) : null;
        return (place && place.seated ? besideSeat(place).position : post.at).slice();
    };

    /**
     * Whether a rule may send somebody on foot now: not who leads somebody, is in a cut scene or is walked by another browser,
     * and nobody for a visitor who wants no motion.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const canWalk = (person) => !!person.avatar && !person.scripted && !outing(person) && !person.away && !person.stays
        && !(typeof env.reduced === 'function' && env.reduced());

    /**
     * How somebody goes on foot now, before anything about them is changed.
     *
     * @param {Object} person The character.
     * @param {Object} now changeOne()
     * @returns {Object} {leaves, comes (standAt() of the door they go out or come in by, else null), part (where the one stands
     *     whom they were until now, else null), walks (whether they walk to where they are sent), slow}
     */
    const wayOf = (person, now) => {
        const way = now.way || {};
        const door = way.by && now.hide !== !!person.hidden && !now.taken ? standAt(String(way.by)) : null;
        return {leaves: now.hide ? door : null, comes: now.hide ? null : door,
            part: way.by && !door && !now.hide && person.hidden ? now.stood[way.by] || null : null,
            slow: way.slow === true, walks: way.walk === true && now.moves && !now.hide && !person.hidden};
    };

    /**
     * Tell those who cannot see it that somebody sets off.
     *
     * @param {Object} person The character.
     * @param {Object} way wayOf()
     * @param {string} [to] Where they are sent.
     */
    const tellWalk = (person, way, to) => {
        if (way.part) {
            return;
        }
        const place = way.walks ? placeCalled(scene, to) : '';
        const word = (way.leaves && 'leaves') || (way.comes && 'comes') || (place ? 'walksto' : 'walks');
        env.announce(footwords[word].replace('{name}', () => person.name).replace('{place}', () => place));
    };

    /**
     * Set somebody off on foot, who is as the rules want them already.
     *
     * @param {Object} person The character.
     * @param {Object} way wayOf()
     * @param {Object} from {at, facing}: where they were until now.
     */
    const setOffOnFoot = (person, way, from) => {
        const home = {at: person.at.slice(), facing: person.facing, seated: person.seated, floor: person.floor, seat: person.seat};
        if (person.warned) {
            person.warned.home = home.facing;
        }
        if (person.gazed) {
            person.gazed.home = home.facing;
        }
        if (home.seated && person.avatar.stand) {
            person.avatar.stand();
        }
        person.avatar.group.visible = true;
        onfoot.begin(person, {from: from, home: home, goal: way.leaves ? way.leaves.at : onFeet(person, home),
            leaves: !!way.leaves, comes: !!way.comes, slow: way.slow});
    };

    /**
     * Do what the rules want of one person now (setState()): hide, show or move them, on foot when a rule says so.
     *
     * @param {Object} person The character.
     * @param {Object} now {hide, moves, to (moveTo()), over (s), way ({walk, by} or undefined), stood (id → {at, facing} for
     *     all that were to be seen), taken (whether they go on as another part)}
     * @returns {boolean} Whether anything has changed.
     */
    const changeOne = (person, now) => { // eslint-disable-line complexity
        const turns = now.hide !== !!person.hidden;
        if (!turns && !now.moves) {
            return false;
        }
        const way = wayOf(person, now);
        // From where they are by now: a walk that is still on ends here.
        onfoot.end(person);
        const moved = now.moves && moveTo(person, now.to);
        const door = way.leaves || way.comes;
        if (turns) {
            hideOrShow(person, now.hide, door ? 0 : now.over, now.taken || !!door, !!way.leaves && canWalk(person));
        }
        if (moved && person.along) {
            if (!person.hidden) {
                env.announce(footwords.joins.replace('{name}', () => person.name));
            }
            return true;
        }
        const from = way.comes ? {at: way.comes.at, facing: person.facing} : way.part || now.stood[person.data.id];
        if ((door || way.part || (moved && way.walks)) && from) {
            if (canWalk(person)) {
                setOffOnFoot(person, way, from);
            }
            tellWalk(person, way, now.to);
        }
        return moved || turns;
    };

    /**
     * What a ray meets of somebody, never drawn: an upright cylinder, or the shape of a figure (figure.js shape()).
     *
     * @param {Object} person The character.
     * @returns {Object|null} THREE.Mesh where they are now; null without a room
     */
    const raybodyOf = (person) => {
        // Where the ring is: the room's root.
        const root = ring.mesh.parent;
        if (!root) {
            return person.raybody || null;
        }
        if (!person.raybody) {
            person.raypost = new THREE.CylinderGeometry(BODY, BODY, 1, 8);
            person.raybody = new THREE.Mesh(person.raypost, new THREE.MeshBasicMaterial({visible: false}));
            person.raybody.name = 'vrroom-raybody';
            // Wider than they are: xrinput.js chooses among several.
            person.raybody.userData.vrroomWide = true;
            // Not in the room, or a click on a seat behind it would meet it: only its matrix says where it is.
            person.raybody.matrixAutoUpdate = false;
            person.raybody.matrixWorldAutoUpdate = false;
        }
        const {raybody} = person;
        const shape = person.figure && person.avatar.shape ? person.avatar.shape() : null;
        if (shape) {
            raybody.geometry = shape.geometry;
            raybody.position.fromArray(shape.at);
            raybody.rotation.set(0, shape.yaw, 0);
            raybody.scale.setScalar(shape.size || 1);
        } else {
            const top = crownOf(person);
            const floor = floorOf(person);
            raybody.geometry = person.raypost;
            raybody.position.set(person.at[0], (floor + top) / 2, person.at[2]);
            raybody.rotation.set(0, 0, 0);
            raybody.scale.set(1, Math.max(0.1, top - floor), 1);
        }
        root.updateWorldMatrix(true, false);
        raybody.updateMatrix();
        raybody.matrixWorld.multiplyMatrices(root.matrixWorld, raybody.matrix);
        return raybody;
    };

    /**
     * Where a ray meets the shape of a figure.
     *
     * @param {Object} person The character.
     * @param {Object} ray A THREE.Ray.
     * @returns {Object|null} {at (THREE.Vector3), along (how far along the ray their upright axis is, as everybody's is measured)};
     *     null: beside it, or it has no shape of its own
     */
    const metAt = (person, ray) => {
        const mesh = person.figure && person.avatar.shape && person.avatar.shape() ? raybodyOf(person) : null;
        const hit = mesh ? new THREE.Raycaster(ray.origin, ray.direction).intersectObject(mesh, false)[0] : null;
        if (!hit) {
            return null;
        }
        const along = new THREE.Vector3(person.at[0], hit.point.y, person.at[2]).sub(ray.origin).dot(ray.direction);
        return along > 0 ? {at: hit.point, along: along} : null;
    };

    /**
     * The character at a point of the view, of those one can talk to: past the others the view goes on.
     *
     * @param {Object} ndc {x, y}.
     * @returns {Object|null} {person, at (THREE.Vector3, the point hit)}
     */
    const characterAt = (ndc) => {
        const shown = people.filter((p) => p.avatar && !p.hidden && isThere(p) && !isSilent(p.data));
        if (!shown.length || !ndc) {
            return null;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), env.camera);
        // The avatar's own meshes may not take rays (a skinned body): a click counts when its ray passes within
        // BODY of the character's upright axis, the nearest along the ray first.
        const hit = raycaster.intersectObjects(shown.map((p) => p.avatar.group), true)[0];
        let person = hit ? personOf(hit.object) : null;
        let at = hit ? hit.point.clone() : null;
        if (!person) {
            let best = Infinity;
            const point = new THREE.Vector3();
            shown.forEach((p) => {
                // A figure is as wide as it is made: all of it counts.
                const met = metAt(p, raycaster.ray);
                if (met && met.along < best) {
                    best = met.along;
                    person = p;
                    at = met.at;
                }
                // Up its body from the floor to just above its eyes.
                const floor = floorOf(p);
                const top = crownOf(p);
                for (let y = floor + 0.2; y <= top + 1e-6; y += 0.2) {
                    point.set(p.at[0], y, p.at[2]);
                    const along = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
                    if (along > 0 && along < best && raycaster.ray.distanceToPoint(point) <= BODY + 0.05) {
                        best = along;
                        person = p;
                        at = raycaster.ray.at(along, new THREE.Vector3());
                    }
                }
            });
        }
        return person ? {person: person, at: at} : null;
    };

    /**
     * How far to the side of the way the visitor looks a character stands.
     *
     * @param {Object} person The character.
     * @returns {number} Degrees, 0 to 180.
     */
    const sideways = (person) => {
        const look = env.camera.getWorldDirection(new THREE.Vector3());
        const from = env.camera.getWorldPosition(new THREE.Vector3());
        const to = new THREE.Vector3(person.at[0] - from.x, 0, person.at[2] - from.z);
        return look.setY(0).angleTo(to) * 180 / Math.PI;
    };

    // The character looked at, near enough to talk to.
    const faced = () => {
        const ahead = characterAt(middleOf(env.camera));
        return ahead && gapTo(ahead.person) <= EARSHOT ? ahead.person : null;
    };

    // The nearest character within TALK, one in view first; or the nearest of those who walk with the visitor.
    const nearby = (companion) => {
        const unseen = (p) => (sideways(p) <= IN_VIEW ? 0 : 1);
        return people.filter((p) => p.avatar && !p.hidden && !isSilent(p.data) && gapTo(p) <= TALK && !!p.along === companion)
            .sort((a, b) => unseen(a) - unseen(b) || distance(a) - distance(b))[0] || null;
    };

    /**
     * Put a bubble by a character's head.
     *
     * @param {HTMLElement} element The bubble.
     * @param {Object} person Whose.
     * @param {HTMLElement[]} [clear] What else it leaves uncovered.
     * @param {Object[]} [also] And these places {left, top, right, bottom} (in what the bubble is positioned in).
     * @returns {Object} {at: {left, top} (its middle and its foot), face (the head as seen), body (from head to foot; both
     *     null: behind the view)}
     */
    const putBy = (element, person, clear = [], also = []) => { // eslint-disable-line complexity
        // Keep the bubble over the head.
        const [headx, headz] = headOver(person);
        const head = new THREE.Vector3(headx, crownOf(person) + 0.25, headz);
        head.project(viewing());
        const rect = env.canvas.getBoundingClientRect();
        // Measured against what the bubble is positioned in (the stage's positioned box, in fullscreen too).
        const stage = (element.offsetParent || env.stage).getBoundingClientRect();
        const x = rect.left - stage.left + (head.x + 1) / 2 * rect.width;
        const y = rect.top - stage.top + (1 - head.y) / 2 * rect.height;
        if (element === bubble) {
            setSmall(!!open.free && isSmall(stage));
        }
        // The toolbar, the task chip and the role card stay readable: the bubble steps out of their way.
        const holder = element.offsetParent || env.stage;
        const boxesOf = (elements) => elements.map((one) => {
            const r = one.getBoundingClientRect();
            return {left: r.left - stage.left, top: r.top - stage.top, right: r.right - stage.left,
                bottom: r.bottom - stage.top};
        }).filter((r) => r.right > r.left && r.bottom > r.top);
        const boxes = (selector) => (holder ? boxesOf(Array.from(holder.querySelectorAll(selector))) : []);
        // The bar of a tour at the foot of the room is no place for it: its buttons are needed while the line is up.
        const over = roomAbove(stage, boxes('.vrroom-tourbar')[0]);
        const {room, most: hinted} = besideHint(over, element.offsetWidth,
            element === bubble && hint ? boxes('[data-notice="' + TALK_HINT + '"]')[0] : null);
        const seen = (wide, low, high, [midx, midz] = [person.at[0], person.at[2]]) => {
            const box = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
            [-wide, wide].forEach((dx) => [low, high].forEach((y3) => [-wide, wide].forEach((dz) => {
                corner.set(midx + dx, y3, midz + dz).project(viewing());
                const cx = rect.left - stage.left + (corner.x + 1) / 2 * rect.width;
                const cy = rect.top - stage.top + (1 - corner.y) / 2 * rect.height;
                box.left = Math.min(box.left, cx);
                box.right = Math.max(box.right, cx);
                box.top = Math.min(box.top, cy);
                box.bottom = Math.max(box.bottom, cy);
            })));
            return box;
        };
        // The speaker's head as seen (a box 0.3 m across round it, a giant's larger): the bubble never covers it. And all of them.
        const eye = headOf(person);
        const skull = 0.15 * Math.max(1, person.figure ? person.figure.height * (person.size || 1) / 1.9 : 1);
        const face = head.z <= 1 ? seen(skull, eye - skull, eye + skull, [headx, headz]) : null;
        const body = head.z <= 1 ? seen(BODY, floorOf(person), eye + 0.15) : null;
        // "Join the live room" is pressed while somebody talks: on a low screen the bubble may cover the tasks, not this.
        const join = boxes(JOIN_LIVE)[0] || null;
        if (element === bubble) {
            const limits = [boxes('.vrroom-rolebadge')[0] || null, join].map((one) => bubbleHeight(room, bubble.offsetWidth, one))
                .concat(hinted)
                .filter((most) => most !== null);
            const held = limits.length ? Math.min(...limits) + 'px' : '';
            if (bubble.style.maxHeight !== held) {
                bubble.style.maxHeight = held;
            }
        }
        if (element === bubble && open.free) {
            // The talk scrolls, so that what the student needs under it stays in sight.
            const rest = (bubble.scrollHeight || 0) - chat.element.offsetHeight;
            chat.fit(logHeight(room.height, rest, parseFloat(bubble.style.maxHeight) || null, small));
        }
        const size = env.work ? env.work.size(element) : {width: element.offsetWidth, height: element.offsetHeight};
        const place = () => placeBubble({x: x, y: y, behind: head.z > 1}, size, room,
            clearOf(holder, stage).concat(boxesOf(clear), also), face);
        let at = place();
        if (element === bubble && typeof env.foldRole === 'function'
                && boxes('.vrroom-rolecard').some((r) => bubbleCovers(at, size, r))) {
            // No room for both: the card folds to its badge until the bubble closes (rolecard.js).
            env.foldRole(true);
            at = place();
        }
        const shown = element === bubble && open.tour && open.tour.shows ? seenBox(open.tour.shows, rect, stage) : null;
        if (shown) {
            // A guide's line keeps off what the guide shows.
            at = offThing(at, size, room, shown, clearOf(holder, stage).concat(face || []));
        }
        if (join) {
            at = offThing(at, size, room, join, clearOf(holder, stage).concat(face || []), MUST);
        }
        if (env.work) {
            // Beside the machine somebody works at, never over it.
            at = env.work.clear(element, at, size, {face: face, boxes: boxesOf(clear).concat(also)});
        }
        element.style.left = at.left + 'px';
        element.style.top = at.top + 'px';
        return {at: at, face: face, body: body};
    };

    const way = env.stage ? createWay(env.stage) : null;

    // Whether the one who speaks is seen: {person, at (ms), is}.
    let sight = null;

    /**
     * Whether somebody's head is in the picture with no wall before it.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isInPicture = (person) => {
        const eye = [person.at[0], headOf(person), person.at[2]];
        corner.set(...eye).project(viewing());
        if (corner.z > 1 || Math.abs(corner.x) > 1 || Math.abs(corner.y) > 1) {
            return false;
        }
        if (!sight || sight.person !== person || moment - sight.at >= SEEN_EVERY) {
            const from = viewing().getWorldPosition(new THREE.Vector3());
            sight = {person: person, at: moment, is: typeof env.seesPast !== 'function' || env.seesPast(from.toArray(), eye)};
        }
        return sight.is;
    };

    /**
     * How far to the right of the view's middle somebody is.
     *
     * @param {Object} person The character.
     * @returns {number} Degrees, below 0 to the left.
     */
    const turnTo = (person) => {
        const look = viewing().getWorldDirection(new THREE.Vector3());
        const from = viewing().getWorldPosition(new THREE.Vector3());
        const [x, z] = [person.at[0] - from.x, person.at[2] - from.z];
        return Math.atan2(z * look.x - x * look.z, x * look.x + z * look.z) * 180 / Math.PI;
    };

    /**
     * The heads of the others in the picture, where they are seen.
     *
     * @param {Object} person All but this character's.
     * @returns {Object[]} {x, y} each, in what the bubble is positioned in
     */
    const otherHeads = (person) => {
        const rect = env.canvas.getBoundingClientRect();
        const stage = (bubble.offsetParent || env.stage).getBoundingClientRect();
        return people.filter((q) => q !== person && isThere(q)).map((q) => corner.set(q.at[0], headOf(q), q.at[2])
            .project(viewing()).clone()).filter((p) => p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1)
            .map((p) => ({x: rect.left - stage.left + (p.x + 1) / 2 * rect.width,
                y: rect.top - stage.top + (1 - p.y) / 2 * rect.height}));
    };

    /**
     * Point the bubble at the head of the one who speaks: from its edge nearest to them. Whoever is not seen is only on one side.
     *
     * @param {Object} put putBy()'s.
     * @param {Object} person The one who speaks.
     */
    const pointTail = (put, person) => {
        const {at, face} = put;
        const w = bubble.offsetWidth;
        const h = bubble.offsetHeight;
        const box = {left: at.left - w / 2, top: at.top - h, width: w, height: h};
        const to = face && isInPicture(person)
            ? tailSide({x: (face.left + face.right) / 2, y: (face.top + face.bottom) / 2}, box)
            : tailAway(turnTo(person), box, otherHeads(person));
        tail.classList.toggle('d-none', !to);
        if (to) {
            tail.dataset.side = to.side;
            tail.style.left = at.left - w / 2 + to.left + 'px';
            tail.style.top = at.top - h + to.top + 'px';
        }
    };

    /**
     * Who listens to the visitor now: the one whose talk is open (not somebody who only says a line).
     *
     * @returns {Object|null}
     */
    const listenerNow = () => (open && !open.line && !open.said ? open.person : null);

    /**
     * Somebody who stands or sits by while the visitor talks to another: they look at the listener when that is near them and
     * no great turn of the head, and their body goes back to their post.
     *
     * @param {Object} person
     * @param {Object|null} listener
     * @param {number} dt Seconds.
     * @returns {boolean} false when nobody else is talked to
     */
    const besideTalk = (person, listener, dt) => {
        if (!listener || person === listener) {
            return false;
        }
        person.near = 0;
        person.beside = true;
        const looks = inReach(person, listener, person.patrol ? person.facing : person.yaw);
        if (person.avatar.lookAt) {
            person.avatar.lookAt(looks ? [listener.at[0], headOf(listener), listener.at[2]] : null);
        }
        const back = ((person.yaw - person.facing) % 360 + 540) % 360 - 180;
        if (!person.seated && !person.patrol && Math.abs(back) > 0.01) {
            person.facing += Math.max(-90 * dt, Math.min(90 * dt, back));
            pose(person);
        }
        return true;
    };

    /**
     * Whether somebody turns to this visitor: the one who is talked to, else anyone near.
     *
     * @param {Object} person
     * @param {Object|null} listener
     * @returns {boolean}
     */
    const hears = (person, listener) => person === listener || waitsForMe(person)
        || (distance(person) <= NEAR && Math.abs(feet()[1] - person.at[1]) < 1.5);

    /**
     * Whether somebody has a person's attention: the one the driver chose in a shared world, else the visitor, or the one the
     * visitor talks to (besideTalk() turns them back to their post itself).
     *
     * @param {Object} person
     * @param {Object|null} listener
     * @returns {boolean}
     */
    const attends = (person, listener) => (sharedFacing() ? !!whereIs(faces.get(person.data.id) || '')
        : !!listener || hears(person, listener));

    /**
     * A figure's model stands in its group now, or, when it could not be loaded, an ordinary avatar does.
     *
     * @param {Object} person The character.
     * @param {boolean} came Whether it is the figure.
     */
    const figureCame = (person, came) => {
        if (!came) {
            person.figure = null;
            pose(person);
        }
        if (person.fade) {
            // It comes in, or goes, with the rest.
            person.fade.join();
        }
        if (person.ready) {
            person.ready.dispose();
            person.ready = prepareFade(person.avatar.group, env.compile);
        }
    };

    // What the people of this room look at, and the seats taken (one person a seat: a seat already held, by a character before
    // this one or by a visitor sitting there now, leaves this one standing beside it).
    let attention = null;
    const held = new Set();

    /** @returns {Object[]} All rooms of the activity. */
    const roomsNow = () => (typeof env.rooms === 'function' ? env.rooms() : []);

    /** @returns {Object} This room, as it is among them. */
    const homeRoom = () => roomsNow().find((room) => String(room.id) === String(scene.id)) || scene;

    /**
     * A person of the room.
     *
     * @param {Object} data The person, as their scene has them.
     * @param {number} index Which one of their room's people.
     * @param {Object|null} home The room they come from, of a guest.
     * @returns {Object}
     */
    const enrol = (data, index, home) => {
        const room = home || scene;
        let place = placeOf(data, room.environment);
        const figure = figureOf(data.look, room.environment);
        if (place.seated && ((figure && !figure.seat) || held.has(place.seat)
                || (env.seatHeld && env.seatHeld(place.seat)))) {
            // (Or it is a figure that cannot sit.)
            place = besideSeat(place);
        } else if (place.seated) {
            held.add(place.seat);
        }
        const round = place.seated ? null : roundOf(data.routine);
        return {data: data, name: String(data.name || ''), at: place.position, yaw: place.yaw, facing: place.yaw,
            seated: place.seated, floor: place.floor, seat: place.seated ? place.seat : null, avatar: null, near: 0,
            key: (home ? 'nc' : 'np') + index, home: home, guest: !!home, along: null, figure: figure, size: sizeOf(data.look),
            post: {at: place.position.slice(), yaw: place.yaw}, unseen: false,
            mover: null, turn: index % SIGHT.every,
            // (here: the point they stand at, -1 for none; doing: what they do there; passes: until when they give way
            // to nobody; tries, wait: passTalk(); faces: the way they came to that point; stayed: follow(); owed: s not
            // walked yet; real, shown: showCalm().)
            patrol: round ? Object.assign(round, {index: 0, path: null, until: 0, blocked: 0, state: STATES.still, here: -1,
                doing: null, acting: 0, eyes: null, target: null, whom: null, passes: 0, tries: 0,
                wait: TRY_AGAIN / 2, faces: 0, stayed: -1, owed: 0, real: null, shown: null}) : null, remote: null};
    };

    const enrolGuest = ({data, home, index}) => enrol(data, index, home);

    /**
     * Whether somebody is not to be seen in this room now: hidden by a rule, or in another room.
     *
     * @param {Object} person The character.
     * @returns {boolean}
     */
    const isGone = (person) => {
        const here = homeRoom();
        return wanted.hidden.has(String(person.data.id))
            || !isHere(person.data, person.home || here, here, roomsNow(), wanted.places);
    };

    /**
     * Somebody new in the room is where the rules want them.
     *
     * @param {Object} person The character.
     */
    const settleIn = (person) => {
        person.hidden = isGone(person);
        moveTo(person, sentTo(person, wanted.places));
        if (person.along) {
            person.along.walker.start();
            // Far off and below, where nobody sees them or talks to them, until there is a place at the visitor's side.
            const [x, y, z] = feet();
            person.at = [x + AFAR, y - AFAR, z];
        }
    };

    /**
     * Give people of the room their bodies.
     *
     * @param {Object[]} newcomers The characters.
     * @param {Object} root The room's root group.
     */
    const embody = (newcomers, root) => {
        const mine = token;
        env.loadModel().then((model) => {
            if (mine !== token) {
                return null;
            }
            newcomers.forEach((person) => {
                const look = person.data.look || {};
                const ordinary = () => {
                    const avatar = model.createAvatar(THREE, look.avatar || null,
                        {name: person.name, seed: person.data.id, mode: 'npc', tagsize: 1 / person.size});
                    if (look.costume && avatar.setLook) {
                        avatar.setLook({costume: look.costume});
                    }
                    return avatar;
                };
                person.avatar = atSize(THREE, person.figure ? createFigure(THREE, person.figure, {model: model, name: person.name,
                    seed: person.data.id, tagsize: 1 / person.size, ordinary: ordinary,
                    onReady: (came) => figureCame(person, came)}) : ordinary(), person.size);
                if (person.avatar.setGround) {
                    // The floor under it: a seated character's feet are on the floor, not on the seat.
                    person.avatar.setGround(floorOf(person));
                }
                if (person.avatar.setAttention) {
                    person.avatar.setAttention(attention);
                }
                if (person.seated && person.avatar.sit) {
                    person.avatar.sit({position: person.at, yaw: person.yaw * Math.PI / 180 + Math.PI});
                }
                person.avatar.group.userData.vrroomCharacter = person.data.id;
                person.avatar.group.visible = !person.hidden;
                root.add(person.avatar.group);
                showTag(person, true);
                pose(person);
                if (typeof env.fades === 'function' && env.fades(String(person.data.id))) {
                    person.ready = prepareFade(person.avatar.group, env.compile);
                }
            });
            return null;
        }).catch((e) => Log.debug(e));
    };

    return {
        /**
         * Take this room's characters (none in a photo room).
         *
         * @param {Object|null} root The room's root group.
         * @param {Object} doc The room's document (characters, environment).
         * @param {Object} [environment] The room's own environment (its stages, lecterns and screens, looked at).
         */
        setRoom(root, doc, environment) {
            clear();
            scene = doc || null;
            const rooms = roomsNow();
            const own = root && doc && Array.isArray(doc.characters) ? doc.characters : [];
            // Who comes from another room, with the visitor or before them, is one of this room's from here on.
            const guests = root && doc ? guestsOf(homeRoom(), rooms, wanted.places) : [];
            const list = own.concat(guests.map((guest) => guest.data));
            if (env.voices) {
                env.voices.room(list.map((data) => String(data.id)));
            }
            if (!list.length) {
                return;
            }
            root.add(ring.mesh);
            attention = attentionOf(doc.environment, environment);
            held.clear();
            people = own.map((data, index) => enrol(data, index, null)).concat(guests.map(enrolGuest));
            passers = people.filter((q) => passingLine(q.data) && !passed.has(scene.id + ' ' + q.data.id));
            people.forEach(settleIn);
            if (env.onPosts) {
                env.onPosts();
            }
            embody(people, root);
        },

        /**
         * A click or tap: talk to the character there.
         *
         * @param {Object} ndc {x, y}.
         * @returns {boolean} Whether a character took the click.
         */
        click(ndc) {
            const found = characterAt(ndc);
            if (!found) {
                return false;
            }
            const {person, at} = found;
            // What stands before them and can be used has the click (a form on their counter).
            if (typeof env.thingBefore === 'function'
                    && env.thingBefore(ndc, at.distanceTo(raycaster.ray.origin), person.at)) {
                return false;
            }
            // Talk first; quick clicks while it talks poke it (poke.js isRepeat(): the owner, 2026-12-05).
            const t = performance.now();
            const talking = !!open && open.person === person && !open.line;
            const repeat = isRepeat(lastclick, person.data.id, t, talking);
            lastclick = {id: person.data.id, at: t};
            const d = raycaster.ray.direction;
            if (repeat && typeof env.poke === 'function') {
                env.poke(person.data.id, person.avatar, at.toArray(), [d.x, d.y, d.z]);
            } else {
                talkOrWalkUp(person);
            }
            return true;
        },

        /**
         * What a headset's ray meets of the people near enough to talk to: a body for each that is never drawn, as an avatar's
         * own takes no rays.
         *
         * @returns {Object[]} THREE.Mesh each
         */
        rayTargets() {
            return people.filter((person) => person.avatar && !person.hidden && !isSilent(person.data)
                && gapTo(person) <= EARSHOT).map(raybodyOf).filter(Boolean);
        },

        /**
         * What a headset's rays point at now: the name of whom the trigger would talk to is bigger.
         *
         * @param {Object[]} objects
         */
        point(objects) {
            people.forEach((person) => enlargeTag(person, !!person.raybody && !person.hidden && objects.includes(person.raybody)));
        },

        /**
         * A headset's select on somebody: talk to them.
         *
         * @param {Object} object What the ray hit.
         * @returns {boolean} Whether it was one of the characters.
         */
        selectRay(object) {
            const person = object ? people.find((one) => one.raybody === object && !one.hidden) : null;
            if (person) {
                talk(person);
            }
            return !!person;
        },

        /**
         * The talk that is open, for a headset, which cannot show the page (xrtalk.js).
         *
         * @returns {Object|null} {bubble, head: [x, y, z] the speaker's in the world, unasked, hint (the room's, or '')}
         */
        speaking() {
            // The guide of a class's tour goes on speaking to a student from whom alone a rule hides them (endWith()).
            if (!open || (!isThere(open.person) && !open.tour)) {
                return null;
            }
            const [headx, headz] = headOver(open.person);
            const root = ring.mesh.parent;
            root.updateWorldMatrix(true, false);
            return {bubble: bubble, unasked: !!open.unasked || tour.asks(String(open.person.data.id)), hint: hint,
                head: root.localToWorld(new THREE.Vector3(headx, headOf(open.person), headz)).toArray()};
        },

        /** @returns {boolean} Whether a talk is open, asked for or not. */
        isTalking: () => !!open,

        /** @returns {boolean} Whether the visitor is in a talk they asked for that still waits for an answer of theirs. */
        isAsking: () => !!open && !open.unasked && !open.last,

        /** @returns {HTMLElement|null} The caption of a line in passing, while there is one. */
        passing: () => (aside.speaker() ? aside.element : null),

        /**
         * How far along a ray the nearest character stands, by the click's own test (within BODY of its upright axis,
         * floor to just above the eyes, or a figure's own shape), or Infinity: personview.js leaves a person standing
         * behind a character unpicked.
         *
         * @param {Object} ray A THREE.Ray.
         * @returns {number}
         */
        distanceAlong(ray) {
            let best = Infinity;
            const point = new THREE.Vector3();
            people.filter((p) => p.avatar && !p.hidden).forEach((p) => {
                const met = metAt(p, ray);
                best = met ? Math.min(best, met.along) : best;
                const top = crownOf(p);
                for (let y = floorOf(p) + 0.2; y <= top + 1e-6; y += 0.2) {
                    point.set(p.at[0], y, p.at[2]);
                    const along = point.clone().sub(ray.origin).dot(ray.direction);
                    if (along > 0 && along < best && ray.distanceToPoint(point) <= BODY + 0.05) {
                        best = along;
                    }
                }
            });
            return best;
        },

        /**
         * A character's avatar (poke.js plays others' pokes on it).
         *
         * @param {string} id The character's id.
         * @returns {Object|null}
         */
        avatarOf(id) {
            const person = people.find((p) => p.avatar && p.data && String(p.data.id) === String(id));
            return person ? person.avatar : null;
        },

        /**
         * Which way a character faces now (a cut scene turns it from there).
         *
         * @param {string} id The character's id.
         * @returns {number|null} An item's rotation y in degrees (0 faces +Z), or null for none.
         */
        facingOf(id) {
            const person = people.find((p) => p.avatar && p.data && String(p.data.id) === String(id));
            return person ? person.facing : null;
        },

        /**
         * Enter: talk to the character looked at (up to EARSHOT), else to the nearest within TALK, one in view first.
         *
         * @param {boolean} [companion] Whether the nearest is to be one who walks with the visitor: they are always near, so
         *     they are asked for once nothing else wants the key.
         * @returns {boolean}
         */
        activate(companion = false) {
            const near = faced() || nearby(companion);
            if (!near) {
                return false;
            }
            talk(near);
            return true;
        },

        /** @returns {string|null} The id of the character looked at, near enough to talk to. */
        ahead() {
            const person = faced();
            return person ? String(person.data.id) : null;
        },

        /**
         * The character in view that Enter would talk to without one looking right at them.
         *
         * @returns {Object|null} {person: their id, distance (m), angle (degrees off the way one looks)}
         */
        near() {
            const person = nearby(false);
            return person && sideways(person) <= IN_VIEW
                ? {person: String(person.data.id), distance: gapTo(person), angle: sideways(person)} : null;
        },

        /**
         * Enter on somebody: talk to them.
         *
         * @param {string} id
         * @returns {boolean} Whether there is such a character.
         */
        talkTo(id) {
            const person = people.find((p) => p.avatar && !p.hidden && String(p.data.id) === String(id));
            if (person) {
                talk(person);
            }
            return !!person;
        },

        /**
         * Show whom Enter would talk to: their name is bigger, as it is for whom a headset points at.
         *
         * @param {string|null} id
         * @returns {string} Their name, '' for nobody.
         */
        mark(id) {
            people.forEach((person) => enlargeTag(person, id !== null && !person.hidden && String(person.data.id) === id));
            const marked = id === null ? null : people.find((person) => String(person.data.id) === id);
            return marked ? marked.name : '';
        },

        /**
         * Where the characters stand, as posts the walker stops at.
         *
         * @returns {Object[]} [{x, z, r, y0, y1}]
         */
        posts() {
            return people.filter((p) => !p.hidden && !p.along).map(postOf);
        },

        /** Close the bubble. */
        close: closeBubble,

        /**
         * A house rule's warning, said by one of its enforcers: the bubble opens by their head with the line and no
         * replies (the line announced; the keyboard stays with the room), with a shake of the head. A room's say effect uses
         * it too, with no gesture.
         *
         * @param {string} id The character's id.
         * @param {string} line What they say.
         * @param {string} gesture Their gesture as they say it ('' for none).
         * @param {string} [to] Whom of the room they say it to (an id): both look at each other for as long as it lasts.
         * @param {Function} [still] For a hint: once it can be read, the line they said before it stands there again, if this
         *     says so then and they have said nothing since.
         * @returns {boolean} false when the room has no such character, or they are more than AWAY metres off (the viewer
         *     shows a notice instead)
         */
        warn(id, line, gesture = 'shake', to = '', still = null) {
            const person = people.find((p) => p.avatar && isThere(p) && String(p.data.id) === String(id));
            // Out of earshot (a seat refused from across the hall): the bubble would close at the next frame (AWAY), so
            // the page's notice says it instead.
            if (!person || gapTo(person) > AWAY) {
                return false;
            }
            const before = still ? lastLine(person) : '';
            const back = before && before !== String(line) ? [{line: before, gesture: '', to: '', still: still}] : [];
            if (open && open.line && open.person === person) {
                open.next = open.next.filter((one) => !one.still);
            }
            const unread = !!open && open.line && open.text !== String(line) && moment < open.until;
            if (unread && open.person === person) {
                // Their own next line: in the same bubble, once this one is read (watchTalk()).
                open.next.push({line: String(line), gesture: gesture, to: to}, ...back);
                return true;
            }
            if (unread || (open && !open.line && !open.said)) {
                // The visitor talks to somebody, or has only just been told something else: that stays, and this shows beside it.
                aside.say(person, String(line), gesture, to);
                return true;
            }
            sayUnasked(person, String(line), gesture, back, to);
            return true;
        },

        /**
         * A line that is read somewhere else (a notice: its speaker is too far off for a bubble) is said to somebody of the
         * room: both look at each other for as long as it is there.
         *
         * @param {string} id Who says it.
         * @param {string} to Whom they say it to.
         * @param {Function} there () => whether it can still be read or heard.
         */
        address(id, to, there) {
            told = to && typeof there === 'function' ? {id: String(id), to: String(to), there: there} : null;
        },

        /**
         * A line in the speech bubble by the head of someone in a cut scene (the visitor's own avatar, or somebody of the
         * room away from their own place), standing at a point; it stays however far away the visitor's own place is.
         *
         * @param {string} name Who says it (the bubble's title).
         * @param {string} line What they say.
         * @param {number[]} at Their feet [x, y, z].
         * @param {string|null} [id] Who of the room's people they are, for how tall they are; null: an avatar.
         */
        say(name, line, at, id = null) {
            aside.clear();
            // A tour's line comes back after it (closeBubble()).
            const guide = open ? open.guide || (open.tour && open.tour.closed) || null : null;
            if (open) {
                closeBubble('other');
            }
            const who = id ? people.find((p) => String(p.data.id) === String(id)) : null;
            const person = {name: String(name || ''), at: at.slice(0, 3), seated: false, avatar: null, data: {id: ''},
                figure: who ? who.figure : null, size: who ? who.size : 1};
            open = {person: person, said: true, unasked: true, guide: guide, source: {start: () => null, choose: () => null}};
            show({text: String(line), gesture: '', replies: [], ending: ''});
        },

        /**
         * Whether everybody of this room stands in it: their bodies come a moment after the room.
         *
         * @returns {boolean}
         */
        areThere() {
            return people.every((person) => person.avatar);
        },

        /**
         * How far a character stands from the visitor.
         *
         * @param {string} id The character's id.
         * @returns {number|null} Metres, or null when they are not in this room.
         */
        distanceOf(id) {
            const person = people.find((p) => isThere(p) && String(p.data.id) === String(id));
            return person ? distance(person) : null;
        },

        /**
         * Whether a character is on the way somewhere with this visitor, or about to be (not once it is there).
         *
         * @param {string} id The character's id.
         * @returns {boolean}
         */
        leadsMe(id) {
            const person = people.find((q) => String(q.data.id) === String(id));
            const led = person && !person.hidden ? ledBy(person) : null;
            return !!led && led.who === 'me' ? led.step !== 'show' : !!asking && asking.person === person;
        },

        /** The room's guided tour (tour.js): its bar, a headset put on, "Try the tour" and the room's own moves ask it. */
        tour: tour,

        /** The visitor walks by themselves: the bubble of one who leads them has nothing more to offer. */
        walked() {
            endWalkUp();
            if (open && open.leads) {
                closeBubble();
            }
        },

        /** The visitor does something else than walk up to a character. */
        stay: endWalkUp,

        /**
         * What the rules have done with the room's people: who is hidden, and where those they moved stand. In a live room
         * both are this visitor's own, as with things.
         *
         * @param {Set<string>} hidden Ids of all that is hidden (things too).
         * @param {Object} places Person id → the start point or zone they stand at.
         * @param {Object} [over] Id → seconds their coming or going takes (none: at once).
         * @param {Set<string>} [sent] Whom a rule has moved just now: they go there again, wherever they are by now.
         * @param {Object} [ways] Id → how they go on foot (onfoot.js waysOf()); none: at once.
         */
        setState(hidden, places, over = {}, sent = new Set(), ways = {}) {
            const moved = Object.assign({}, wanted.places, places);
            const before = wanted;
            wanted = {hidden: new Set(hidden), places: Object.assign({}, places)};
            let changed = false;
            const root = ring.mesh.parent;
            const here = scene && root ? guestsOf(homeRoom(), roomsNow(), places)
                .filter(({data}) => !people.some((person) => person.data.id === data.id)).map(enrolGuest) : [];
            people.push(...here);
            here.forEach(settleIn);
            if (here.length) {
                embody(here, root);
            }
            const stood = {};
            people.filter((person) => !person.hidden || person.walk).forEach((person) => {
                stood[person.data.id] = {at: onFeet(person, person), facing: person.facing};
            });
            const parts = new Set(Object.values(ways).map((way) => way.by));
            people.forEach((person) => {
                const id = String(person.data.id);
                changed = changeOne(person, {hide: isGone(person), to: sentTo(person, places), over: Number(over[id]) || 0,
                    moves: id in moved && (before.places[id] !== places[id] || sent.has(id)), way: ways[id], stood: stood,
                    taken: parts.has(id)}) || changed;
            });
            if (changed && env.onPosts) {
                env.onPosts();
            }
        },

        /**
         * Whether a person of this room is hidden here.
         *
         * @param {string} id
         * @returns {boolean}
         */
        isHidden: (id) => people.some((q) => String(q.data.id) === String(id) && !!q.hidden),

        /**
         * Whether a person is on the way out of the room: gone for the rules, and still to be seen and heard.
         *
         * @param {string} id
         * @returns {boolean}
         */
        isLeaving: (id) => people.some((q) => String(q.data.id) === String(id) && !!q.hidden && !!q.walk),

        /**
         * Whether a person is on a walk a rule has sent them on.
         *
         * @param {string} id
         * @returns {boolean}
         */
        isWalking: (id) => people.some((q) => String(q.data.id) === String(id) && !!q.walk && !q.walk.near),

        /**
         * Whether a person still walks where a rule has sent them, or still says a line a rule gave them.
         *
         * @param {string} id
         * @returns {boolean}
         */
        isBusy: (id) => people.some((q) => String(q.data.id) === String(id) && ((!!q.walk && !q.walk.near) || speaks(q))),

        /**
         * What each way on from the line that is said now records ('' for one that goes on talking).
         *
         * @returns {string[]|null} Null when nobody is talked to.
         */
        endings: () => (open && open.endings
            ? open.endings().map((ending) => ending && String(open.person.data.id) + '-' + ending) : null),

        /** Close the speech bubble, if one is open. */
        hush() {
            aside.clear();
            if (open) {
                closeBubble();
            }
        },

        /**
         * Hand a character to a cut scene: it stands where it is told, facing as it is told, and does nothing of its own
         * (no turning to visitors, no patrol) until release().
         *
         * @param {string} id The character's id.
         * @param {number[]} at Where its feet are [x, y, z].
         * @param {number} facing Its yaw in degrees (an item's rotation y).
         * @returns {boolean} false when the room has no such character
         */
        script(id, at, facing) {
            const person = people.find((p) => p.avatar && String(p.data.id) === String(id));
            if (!person) {
                return false;
            }
            onfoot.end(person);
            leaveOff(person);
            toRound(person);
            // Someone else's walk stands still where it is meanwhile: they do not see this visitor's scene.
            const aside = person.lead && person.lead.who !== 'me' && person.lead.step !== 'home' ? person.lead : null;
            if (person.lead && !aside) {
                // The scene has it from its post, and gives it back there.
                Object.assign(person, {at: person.lead.home.at, facing: person.lead.home.facing, lead: null});
            }
            if (!person.scripted) {
                person.scripted = {at: person.at.slice(), facing: person.facing, lead: aside};
                person.lead = null;
            }
            person.at = at.slice();
            person.facing = facing;
            pose(person);
            return true;
        },

        /**
         * Give a character back from a cut scene: it returns to where it stood before.
         *
         * @param {string} id The character's id.
         */
        release(id) {
            const person = people.find((p) => p.avatar && String(p.data.id) === String(id));
            if (!person || !person.scripted) {
                return;
            }
            person.at = person.scripted.at;
            person.facing = person.scripted.facing;
            person.lead = person.scripted.lead || person.lead;
            person.scripted = null;
            if (person.avatar.stopAct) {
                person.avatar.stopAct();
            }
            pose(person);
        },

        /**
         * Turn to visitors, keep the bubble by the head, close it when the visitor walks away.
         *
         * @param {number} dt Seconds.
         * @param {number} nowms Milliseconds.
         */
        update(dt, nowms) {
            const p = feet();
            moment = nowms;
            mouth.tick(nowms);
            countTurns(nowms);
            watchWalkUp(dt);
            moveLate();
            if (open) {
                watchTalk(nowms);
            }
            const driving = typeof env.drives !== 'function' || env.drives();
            handOver(driving);
            tour.update(dt);
            people.forEach((person) => {
                if (person.avatar && person.avatar.setRunning) {
                    person.avatar.setRunning(tour.runs(String(person.data.id)) || (!!person.lead && person.lead.runs === true));
                }
            });
            keepAsking(nowms);
            pairUp(listenerNow());
            const guides = people.filter((person) => person.lead && !person.scripted && person.avatar);
            guides.forEach((person) => guide(person, dt));
            const sentoff = people.filter((person) => person.walk);
            sentoff.forEach((person) => onfoot.step(person, dt));
            people.filter((person) => person.along && !person.walk).forEach((person) => {
                stepAlong(person, dt);
                if (driving && sharedFacing()) {
                    // The others have them where they always stood: whoever talks to them there is looked at.
                    faces.set(person.data.id, talkerOf(person.data.id));
                }
            });
            const walkers = people.filter((person) => person.patrol && !person.scripted && !person.walk && !person.along);
            const rounds = walkers.filter((person) => !outing(person));
            people.filter((person) => person.patrol && !rounds.includes(person)).forEach((person) => {
                Object.assign(person.patrol, {real: null, shown: null, here: -1});
                leaveOff(person);
            });
            watchSight();
            stepRounds(rounds, driving, dt, nowms);
            let talkbody = [];
            const listener = listenerNow();
            ring.show(open && open.waits ? null : listener);
            const shown = people.filter((person) => person.away && !person.scripted);
            shown.forEach((person) => followAway(person, dt));
            publishAway(driving);
            showRounds(rounds);
            if (walkers.length || guides.length || shown.length || sentoff.length || tour.running()) {
                movePosts(nowms);
            }
            people.forEach((person) => {
                stepFade(person, dt);
                if (!person.avatar || person.unseen) {
                    return;
                }
                stayFull(person);
                if (onTheMove(person, dt) || turnToPoint(person, dt) || lookAcross(person, dt, attends(person, listener))) {
                    animate(person, nowms);
                    return;
                }
                if (person.warned) {
                    turnForWarning(person, p, dt);
                    animate(person, nowms);
                    return;
                }
                if (eyesAtStop(person, driving)) {
                    animate(person, nowms);
                    return;
                }
                // Whom it faces: in a shared world, the person the driver chose; else this visitor when near.
                let target = null;
                if (sharedFacing()) {
                    const face = driving ? chooseFace(person) : (faces.get(person.data.id) || '');
                    if (driving) {
                        faces.set(person.data.id, face);
                    }
                    target = whereIs(face);
                } else if (besideTalk(person, listener, dt)) {
                    animate(person, nowms);
                    return;
                } else if (hears(person, listener)) {
                    target = p;
                }
                if (target) {
                    person.near = person === listener ? TURN_AFTER : person.near + dt;
                    if (person.avatar.lookAt) {
                        person.avatar.lookAt([target[0], target[1] + HEAD, target[2]]);
                    }
                    if (person.near >= TURN_AFTER && !person.seated) {
                        // The body turns to that person, at most 90° a second.
                        const want = Math.atan2(target[0] - person.at[0], target[2] - person.at[2]) * 180 / Math.PI;
                        let delta = ((want - person.facing + 540) % 360) - 180;
                        delta = Math.max(-90 * dt, Math.min(90 * dt, delta));
                        if (Math.abs(delta) > 0.01) {
                            person.facing += delta;
                            pose(person);
                        }
                    }
                } else {
                    lookAhead(person);
                }
                animate(person, nowms);
            });
            sayPassing();
            if (open) {
                if (!open.said && gapTo(open.person) > AWAY && !(open.tour && open.tour.stays())
                        && !tour.asks(String(open.person.data.id))) {
                    closeBubble('far');
                    return;
                }
                const put = putBy(bubble, open.person);
                talkbody = put.body ? [put.body] : [];
                way.make(chat.size() + text.textContent, put.body, {left: put.at.left - bubble.offsetWidth / 2,
                    right: put.at.left + bubble.offsetWidth / 2, bottom: put.at.top});
                pointTail(put, open.person);
            }
            aside.tick(nowms, !!env.captionWaits && env.captionWaits());
            if (aside.speaker()) {
                // Beside the talk: over neither its bubble nor the one who is talked to.
                const low = ['.vrroom-notice', '.vrroom-coach'].flatMap((what) => Array.from(env.stage.querySelectorAll(what)));
                putBy(aside.element, aside.speaker(), (open ? [bubble] : []).concat(low), talkbody);
            }
        },

        /**
         * Where the driving browser says the characters are that are not at their posts (live "actors1"; keys 'np<index>',
         * others ignored). A standing one that is missing from its poses for BACK_AFTER is back.
         *
         * @param {Array} list [[key, x, y, z, yaw, state]] (none: nothing)
         */
        applyRemote(list) {
            const now = Date.now();
            // Not while the room's state still has it on its way: the driving is changing hands, and nobody sends it.
            people.filter((q) => q.away && now - q.away.seen >= BACK_AFTER).forEach((q) => {
                q.away.back = !leads.has(String(q.data.id)) && !tour.goesOn(String(q.data.id));
            });
            (Array.isArray(list) ? list : []).forEach(([key, x, y, z, yaw, st]) => {
                const person = people.find((q) => q.key === key && !q.seated && !q.along);
                if (person) {
                    if (!person.patrol) {
                        const from = person.scripted || {at: person.at, facing: person.yaw};
                        person.away = Object.assign(person.away || {home: {at: from.at.slice(), facing: person.yaw}},
                            {seen: now, back: false});
                    }
                    const last = person.remote;
                    const span = last ? (now - last.at) / 1000 : 0;
                    const moved = last && span > 0.05 && span < 1 && (last.position[0] !== x || last.position[2] !== z);
                    let velocity = last && st === STATES.walking ? last.velocity : null;
                    if (moved) {
                        const slower = Math.min(1, REMOTE_FAST * span / Math.hypot(x - last.position[0], z - last.position[2]));
                        velocity = [x, y, z].map((v, axis) => (v - last.position[axis]) / span * slower);
                    }
                    person.remote = {position: [x, y, z], yaw: yaw, st: st, at: now, velocity: velocity};
                }
            });
        },

        /**
         * How many of the characters sent are on their way with someone (they come first).
         *
         * @returns {number}
         */
        guides: () => people.filter((q) => outing(q) && !q.scripted).length,

        /**
         * The driver's shared state of the standing and sitting characters (live "world1").
         *
         * @returns {Array[]} [[id, yaw, face ('me', a peer id or '')]]
         */
        sharedState: () => people.filter((q) => !q.patrol && !q.guest).map((q) => [q.data.id,
            Math.round(((q.facing % 360) + 540) % 360 - 180), faces.get(q.data.id) || '']),

        /**
         * The driver's order of who has each character and who waits for it, as shared state (live/worldsync):
         * 'turn:<id>#<place>' → 'me' or a peer id, place 0 has it. Any character of the room, a patrolling one too. And who is
         * led: 'lead:<id>#0' → 'me' or a peer id, #1 the place's number, #2 the step's.
         *
         * @returns {Object}
         */
        turnKeys: () => {
            const out = {};
            turns.forEach((list, id) => list.slice(0, MAX_TURNS).forEach((turn, place) => {
                out['turn:' + id + '#' + place] = turn.who;
            }));
            // One this browser has only just taken over is still in leads (handOver() comes with the next frame).
            people.map((q) => ({q: q, led: leadNow(q)})).filter(({led}) => led).forEach(({q, led}) => {
                [led.who, led.place, LEAD_STEPS.indexOf(led.step)].forEach((value, n) => {
                    out['lead:' + q.data.id + '#' + n] = value;
                });
            });
            Object.assign(out, tour.keys());
            return out;
        },

        /**
         * Take the driver's order (a follower): who came in after this visitor is on it too, someone it has not heard of yet
         * goes to the end.
         *
         * @param {Object} state The room's shared state (turnKeys(), other keys ignored).
         * @param {string} self This visitor's peer id.
         */
        applyTurns(state, self) {
            applyLeads(state || {}, self);
            tour.apply(state || {});
            const orders = new Map();
            Object.keys(state || {}).forEach((key) => {
                const parts = /^turn:(.+)#([0-9]{1,2})$/.exec(key);
                if (parts && typeof state[key] === 'string' && people.some((q) => q.data.id === parts[1])) {
                    const order = orders.get(parts[1]) || [];
                    order[Number(parts[2])] = state[key] === self ? 'me' : state[key];
                    orders.set(parts[1], order);
                }
            });
            orders.forEach((order, id) => {
                const had = turns.get(id) || [];
                const list = Array.from(new Set(order.filter((who) => who))).map((who) => had.find((turn) => turn.who === who)
                    // Not one who has just stopped, nor this visitor with no talk open.
                    || (who === 'me' || gone.has(id + ' ' + who) ? null : {who: who, heard: true, quiet: 0}))
                    .filter((turn) => turn);
                const all = list.concat(had.filter((turn) => !list.includes(turn)));
                if (!all.length) {
                    return;
                }
                turns.set(id, all);
                if (had.length && had[0] !== all[0]) {
                    giveTo(id, 0);
                }
            });
        },

        /**
         * Whom the driver says each character faces, and its gestures (a follower).
         *
         * @param {Array[]} list [[id, yaw, face (peer id or ''), gesture ('' or 'word-n')]]
         * @param {string} self This visitor's peer id.
         */
        applyShared(list, self) {
            (Array.isArray(list) ? list : []).forEach(([id, , face, gesture]) => {
                const person = people.find((q) => q.data.id === id && !q.patrol && !q.along);
                if (!person) {
                    return;
                }
                faces.set(id, face && face === self ? 'me' : face);
                if (gesture) {
                    showGesture(id, gesture);
                }
            });
        },

        showGesture: showGesture,

        /**
         * Someone starts or stops talking to a character: the first to start has it, the others wait in the order they came.
         *
         * @param {string} id
         * @param {string} who 'me' or a peer id
         * @param {boolean} on
         */
        setTalker(id, who, on) {
            if (!on) {
                if (turns.has(id)) {
                    keepTurns(id, (other) => other !== who);
                }
                return;
            }
            gone.delete(id + ' ' + who);
            const list = turns.get(id) || [];
            const turn = list.find((one) => one.who === who);
            if (turn) {
                // Saying so again is heard: a patrol stays for it, and it keeps its place.
                turn.heard = true;
            } else {
                turns.set(id, list.concat([{who: who, heard: true, quiet: 0}]));
            }
        },

        /**
         * Whether a standing or sitting character of this room has this id (the world's intents name only those).
         *
         * @param {string} id
         * @returns {boolean}
         */
        knows: (id) => people.some((q) => q.data.id === id && !q.patrol && !q.guest),

        /**
         * Whether this room has a character with this id that visitors may talk to: standing, sitting or patrolling
         * (a talk intent names any of them; knows() is the shared facing and gestures, which patrols do not have).
         *
         * @param {string} id
         * @returns {boolean}
         */
        talkable: (id) => people.some((q) => q.data.id === id && !isSilent(q.data)),

        /**
         * Where a character stands ([x, y, z] in the room), or null.
         *
         * @param {string} id
         * @returns {number[]|null}
         */
        placeOf: (id) => {
            const person = people.find((q) => q.data.id === id);
            return person ? person.at.slice(0, 3) : null;
        },

        /**
         * Where a character's post is: where it stands, or stood before it led someone away.
         *
         * @param {string} id
         * @returns {number[]|null}
         */
        postPlaceOf: (id) => {
            const person = people.find((q) => q.data.id === id);
            return person ? ((outing(person) || person.away || person.along || {home: person}).home.at).slice(0, 3) : null;
        },

        /**
         * Where a character stands for those who talk to it: during a cut scene, where it was before (they keep their place).
         *
         * @param {string} id
         * @returns {number[]|null}
         */
        talkPlaceOf: (id) => {
            const person = people.find((q) => q.data.id === id);
            // (On a round shown elsewhere to this visitor alone: where the others see them.)
            const real = person && person.patrol ? person.patrol.real : null;
            return person ? (person.scripted || real || (person.along && person.along.home) || person).at.slice(0, 3) : null;
        },

        /**
         * Who is talking to a character ('me', a peer id, or '').
         *
         * @param {string} id
         * @returns {string}
         */
        /**
         * Whom a character leads now ('me', a peer id, or '').
         *
         * @param {string} id
         * @returns {string}
         */
        ledTo(id) {
            const person = people.find((q) => String(q.data.id) === String(id));
            return ((person && ledBy(person)) || {who: ''}).who;
        },

        /**
         * Lead someone in another browser to a place (the driving browser), if the character is with nobody else.
         *
         * @param {string} id The character's id.
         * @param {string} who Their peer id.
         * @param {number} place The place's number in the room (places.js pointable()).
         * @returns {boolean} Whether it sets off, or was on its way there with them already
         */
        lead(id, who, place) {
            const person = people.find((q) => String(q.data.id) === String(id));
            const led = person ? ledBy(person) : null;
            const [first] = person ? turns.get(person.data.id) || [] : [];
            if (!person || (led && led.who !== who) || (!led && first && first.who !== who)) {
                return false;
            }
            if (led && led.place === place) {
                return true;
            }
            const way = wayByNumber(person, place);
            if (way) {
                stopPointing(person);
                leaveOff(person);
                person.avatar.gesture(entryOf('walk', 'lead').says, {});
                setOff(person, way, who);
            }
            return !!way;
        },

        talkerOf: talkerOf,

        /**
         * Who waits to talk to a character, the next first ('me' or peer ids).
         *
         * @param {string} id
         * @returns {string[]}
         */
        waitersOf: (id) => (turns.get(id) || []).slice(1).map((turn) => turn.who),

        /**
         * Forget those who talked to a character, or waited to, and left the room or walked away (this visitor's own talk ends
         * when its bubble closes).
         *
         * @param {Function|Set} keep (who, id) → whether that person stays, or the peer ids who do
         */
        keepTalkers(keep) {
            const stays = typeof keep === 'function' ? keep : (who) => !!(keep && keep.has(who));
            Array.from(turns.keys()).forEach((id) => keepTurns(id, (who) => who === 'me' || stays(who, id)));
        },

        /**
         * Whom each character faces now (tests).
         *
         * @returns {Object} {id: 'me' | peer id | ''}
         */
        faces: () => Object.fromEntries(people.filter((q) => !q.patrol && !q.guest)
            .map((q) => [q.data.id, faces.get(q.data.id) || ''])),

        /**
         * The seats characters sit on: a seat's name → the character's name (no visitor may sit there).
         *
         * @returns {Map<string, string>}
         */
        seats: () => new Map(people.filter((q) => q.seat && !q.hidden).map((q) => [q.seat, q.name])),

        /**
         * The characters now (tests): where each is and what its patrol is doing.
         *
         * @returns {Object[]} [{id, name, at, facing, patrol (state, next point) or null, t (ms, when read)}]
         */
        state: () => people.map((q) => ({id: q.data.id, name: q.name, at: q.at.map((v) => Math.round(v * 100) / 100),
            facing: Math.round(q.facing), patrol: q.patrol ? {state: q.patrol.state, next: q.patrol.index} : null,
            along: !!q.along, hidden: !!q.hidden,
            lead: q.lead ? {step: q.lead.step, who: q.lead.who, place: q.lead.place.id} : null,
            t: Date.now()})),

        /**
         * The open speech bubble (tests): its box, the speaker's head as seen (a box 0.3 m across round the head,
         * projected), and whether the speaker's name tag is drawn; boxes in page pixels.
         *
         * @returns {Object|null} {bubble, head, tag} or null when no bubble is open
         */
        testBubble: () => {
            if (!open || bubble.classList.contains('d-none') || !env.canvas) {
                return null;
            }
            const p = open.person;
            const y = headOf(p);
            const [headx, headz] = headOver(p);
            const rect = env.canvas.getBoundingClientRect();
            const head = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
            [-0.15, 0.15].forEach((dx) => [-0.15, 0.15].forEach((dy) => [-0.15, 0.15].forEach((dz) => {
                const v = new THREE.Vector3(headx + dx, y + dy, headz + dz).project(viewing());
                const sx = rect.left + (v.x + 1) / 2 * rect.width;
                const sy = rect.top + (1 - v.y) / 2 * rect.height;
                head.left = Math.min(head.left, sx);
                head.right = Math.max(head.right, sx);
                head.top = Math.min(head.top, sy);
                head.bottom = Math.max(head.bottom, sy);
            })));
            const b = bubble.getBoundingClientRect();
            const label = p.avatar && p.avatar.group ? p.avatar.group.getObjectByName('label') : null;
            return {bubble: {left: b.left, top: b.top, right: b.right, bottom: b.bottom}, head: head,
                tag: !!(label && label.visible)};
        },

        /** Release everything. */
        dispose() {
            clear();
            ring.dispose();
            bubble.remove();
            tail.remove();
            aside.remove();
            hideItemCard();
            itemcard.remove();
            if (env.canvas) {
                env.canvas.removeEventListener('keydown', onKey);
            }
        },
    };
};
