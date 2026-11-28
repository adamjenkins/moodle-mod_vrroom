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
 * Avatar's live/avatarmodel in 'npc' mode, loaded only when a room has characters). Each stands at its place,
 * or at a spot of the room by name ('roleplay:<spot>:<a|b>' or 'seat:<name>', sitting there), idles out of step
 * with the others, and turns its head and then, after a moment, its body to a visitor who comes within NEAR.
 *
 * Talking: a click or tap on a character, or Enter while one is within TALK and in view, opens its speech bubble
 * by its head: its line (plain text, wrapping), a gesture, and up to four replies as buttons (also keys 1-4),
 * each leading to another line or an ending. The bubble is a dialog for screen readers and each line is
 * announced; Escape, the close button or walking more than AWAY metres away closes it. Opening it records
 * 'interacted' on the character's id (a "talk to" task); an ending records 'interacted' on
 * '<character id>-<ending>' (a "reach this ending" task). A dialogue is private to the visitor having it.
 *
 * The dialogue comes from a source with start() / choose(index) (DialogueSource): the scripted one here; a later
 * AI conversation can be another source without changing the bubble.
 *
 * @module     vrroomruntime_builtin/characters
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import Log from 'core/log';

/** @var {number} How near (m) a visitor must come for a character to turn to them. */
const NEAR = 3;
/** @var {number} How near (m) a visitor must be for Enter to talk. */
const TALK = 2.2;
/** @var {number} How far (m) a visitor may walk before the bubble closes. */
const AWAY = 4.5;
/** @var {number} Seconds a visitor must stay near before the character turns its body to them. */
const TURN_AFTER = 1;
/** @var {number} Height (m) of a standing character's head above its floor. */
const HEAD = 1.6;
/** @var {number} Radius (m) of a character as an obstacle (a post the walker stops at). */
export const BODY = 0.3;

/**
 * The scripted dialogue source: lines by id, replies leading to lines or endings.
 *
 * @param {Object} dialogue {start, lines}
 * @returns {Object} {start() → turn, choose(index) → turn}; a turn is {text, gesture, replies: [text], ending}
 */
export const scriptedSource = (dialogue) => {
    const lines = (dialogue && dialogue.lines) || {};
    let current = null;
    const turn = (id) => {
        const line = lines[id];
        current = line || null;
        if (!line) {
            return {text: '', gesture: '', replies: [], ending: ''};
        }
        return {text: String(line.text || ''), gesture: String(line.gesture || ''),
            replies: (Array.isArray(line.replies) ? line.replies : []).map((r) => String(r.text || '')), ending: ''};
    };
    return {
        start: () => turn(dialogue && dialogue.start),
        choose: (index) => {
            const reply = current && Array.isArray(current.replies) ? current.replies[index] : null;
            if (!reply) {
                return null;
            }
            if (typeof reply.end === 'string' && reply.end) {
                current = null;
                return {text: '', gesture: '', replies: [], ending: reply.end};
            }
            return turn(reply.next);
        },
    };
};

/**
 * Where a character stands and which way it faces: a spot of the room by name when the room has it, else its
 * own place.
 *
 * @param {Object} character The character.
 * @param {Object} environment The room's environment (roleplay, seats).
 * @returns {Object} {position: [x, y, z], yaw (degrees, as an item's rotation y), seated: bool}
 */
export const placeOf = (character, environment) => {
    const place = character.place || {};
    const spot = typeof place.spot === 'string' ? place.spot.split(':') : [];
    const env = environment || {};
    if (spot[0] === 'seat') {
        const seat = (env.seats || []).find((s) => s.name === spot[1]);
        if (seat) {
            return {position: seat.position.map(Number), yaw: Number(seat.yaw) || 0, seated: true};
        }
    } else if (spot[0] === 'roleplay') {
        const pair = (env.roleplay || []).find((r) => r.name === spot[1]);
        const side = pair ? pair[spot[2] === 'a' ? 'a' : 'b'] : null;
        if (side && Array.isArray(side.position)) {
            return {position: side.position.map(Number), yaw: Number(side.yaw) || 0, seated: false};
        }
    }
    const p = Array.isArray(place.position) ? place.position.map(Number) : [0, 0, 0];
    return {position: p, yaw: Number(place.yaw) || 0, seated: false};
};

/**
 * Create the characters of the current room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, canvas, stage (the element the bubble goes in), position() (the visitor's feet),
 *     announce(text), record(objectid) (an 'interacted' statement), isXr(), onPosts() (the posts changed),
 *     loadModel() → Promise of live/avatarmodel}
 * @returns {Object} {setRoom(root, doc), click(ndc), activate(), posts(), close(), update(dt, nowms), dispose()}
 */
export const createCharacters = (THREE, env) => {
    const raycaster = new THREE.Raycaster();
    let people = [];
    let token = 0;
    let open = null;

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
    const replies = document.createElement('div');
    replies.className = 'vrroom-npc-replies';
    replies.setAttribute('role', 'group');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-sm btn-light vrroom-npc-close';
    close.textContent = '×';
    bubble.setAttribute('aria-labelledby', heading.id);
    bubble.append(close, heading, text, replies);
    getString('characterclose', 'vrroomruntime_builtin').then((label) => close.setAttribute('aria-label', label))
        .catch((e) => Log.debug(e));
    getString('characterreplies', 'vrroomruntime_builtin').then((label) => replies.setAttribute('aria-label', label))
        .catch((e) => Log.debug(e));
    if (env.stage) {
        env.stage.appendChild(bubble);
    }

    const feet = () => (env.position ? env.position() : [0, 0, 0]);
    const distance = (person) => {
        const p = feet();
        return Math.hypot(p[0] - person.at[0], p[2] - person.at[2]);
    };

    /**
     * Pose a character: its head over its place, facing yaw (an item's rotation y: 0 faces +Z; the avatar faces
     * -Z at 0, so half a turn more).
     *
     * @param {Object} person A character record.
     */
    const pose = (person) => {
        if (!person.avatar) {
            return;
        }
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, person.facing * Math.PI / 180 + Math.PI, 0, 'YXZ'));
        const y = person.at[1] + (person.seated ? 0.8 + 0.45 : HEAD);
        person.avatar.setPose({h: [person.at[0], y, person.at[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    const closeBubble = () => {
        if (open && open.person.avatar && open.person.avatar.setTalking) {
            open.person.avatar.setTalking(false);
        }
        open = null;
        bubble.classList.add('d-none');
        if (env.canvas) {
            env.canvas.focus({preventScroll: true});
        }
    };

    /**
     * Show a turn of the dialogue.
     *
     * @param {Object} turn {text, gesture, replies, ending}
     */
    const show = (turn) => {
        if (!open) {
            return;
        }
        const person = open.person;
        if (!turn || turn.ending) {
            if (turn && turn.ending && env.record) {
                env.record(person.data.id + '-' + turn.ending);
            }
            closeBubble();
            return;
        }
        heading.textContent = person.name;
        text.textContent = turn.text;
        replies.replaceChildren();
        turn.replies.forEach((label, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-primary vrroom-npc-reply';
            button.textContent = (index + 1) + '. ' + label;
            button.addEventListener('click', () => show(open ? open.source.choose(index) : null));
            replies.appendChild(button);
        });
        bubble.classList.remove('d-none');
        if (person.avatar) {
            if (turn.gesture && person.avatar.gesture) {
                person.avatar.gesture(turn.gesture, {});
            }
            if (person.avatar.setTalking) {
                person.avatar.setTalking(true);
            }
        }
        if (env.announce) {
            env.announce(person.name + ': ' + turn.text);
        }
        (replies.querySelector('button') || close).focus({preventScroll: true});
    };

    const talk = (person) => {
        if (open && open.person === person) {
            return;
        }
        open = {person: person, source: scriptedSource(person.data.dialogue)};
        if (env.record) {
            env.record(person.data.id);
        }
        show(open.source.start());
    };

    close.addEventListener('click', closeBubble);
    const onKey = (e) => {
        if (!open) {
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            closeBubble();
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
        closeBubble();
        people.forEach((person) => {
            if (person.avatar) {
                if (person.avatar.group.parent) {
                    person.avatar.group.parent.remove(person.avatar.group);
                }
                person.avatar.dispose();
            }
        });
        people = [];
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

    return {
        /**
         * Take this room's characters (none in a photo room).
         *
         * @param {Object|null} root The room's root group.
         * @param {Object} doc The room's document (characters, environment).
         */
        setRoom(root, doc) {
            clear();
            const list = root && doc && Array.isArray(doc.characters) ? doc.characters : [];
            if (!list.length) {
                return;
            }
            const mine = token;
            people = list.map((data) => {
                const place = placeOf(data, doc.environment);
                return {data: data, name: String(data.name || ''), at: place.position, yaw: place.yaw, facing: place.yaw,
                    seated: place.seated, avatar: null, near: 0};
            });
            if (env.onPosts) {
                env.onPosts();
            }
            env.loadModel().then((model) => {
                if (mine !== token) {
                    return null;
                }
                people.forEach((person) => {
                    const look = person.data.look || {};
                    person.avatar = model.createAvatar(THREE, look.avatar || null,
                        {name: person.name, seed: person.data.id, mode: 'npc'});
                    if (look.costume && person.avatar.setLook) {
                        person.avatar.setLook({costume: look.costume});
                    }
                    if (person.avatar.setGround) {
                        person.avatar.setGround(person.at[1]);
                    }
                    if (person.seated && person.avatar.sit) {
                        person.avatar.sit({position: person.at, yaw: person.yaw * Math.PI / 180 + Math.PI});
                    }
                    person.avatar.group.userData.vrroomCharacter = person.data.id;
                    root.add(person.avatar.group);
                    pose(person);
                });
                return null;
            }).catch((e) => Log.debug(e));
        },

        /**
         * A click or tap: talk to the character there.
         *
         * @param {Object} ndc {x, y}.
         * @returns {boolean} Whether a character took the click.
         */
        click(ndc) {
            const shown = people.filter((p) => p.avatar);
            if (!shown.length || !ndc) {
                return false;
            }
            raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), env.camera);
            // The avatar's own meshes may not take rays (a skinned body): a click counts when its ray passes within
            // BODY of the character's upright axis, the nearest along the ray first.
            const hit = raycaster.intersectObjects(shown.map((p) => p.avatar.group), true)[0];
            let person = hit ? personOf(hit.object) : null;
            if (!person) {
                let best = Infinity;
                const point = new THREE.Vector3();
                shown.forEach((p) => {
                    const top = p.seated ? 1.3 : 1.8;
                    for (let y = 0.2; y <= top + 1e-6; y += 0.2) {
                        point.set(p.at[0], p.at[1] + y, p.at[2]);
                        const along = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
                        if (along > 0 && along < best && raycaster.ray.distanceToPoint(point) <= BODY + 0.05) {
                            best = along;
                            person = p;
                        }
                    }
                });
            }
            if (!person) {
                return false;
            }
            talk(person);
            return true;
        },

        /**
         * Enter: talk to the nearest character within TALK.
         *
         * @returns {boolean}
         */
        activate() {
            const near = people.filter((p) => p.avatar && distance(p) <= TALK).sort((a, b) => distance(a) - distance(b))[0];
            if (!near) {
                return false;
            }
            talk(near);
            return true;
        },

        /**
         * Where the characters stand, as posts the walker stops at.
         *
         * @returns {Object[]} [{x, z, r, y0, y1}]
         */
        posts() {
            return people.map((p) => ({x: p.at[0], z: p.at[2], r: BODY, y0: p.at[1], y1: p.at[1] + 1.8}));
        },

        /** Close the bubble. */
        close: closeBubble,

        /**
         * Turn to visitors, keep the bubble by the head, close it when the visitor walks away.
         *
         * @param {number} dt Seconds.
         * @param {number} nowms Milliseconds.
         */
        update(dt, nowms) {
            const p = feet();
            people.forEach((person) => {
                if (!person.avatar) {
                    return;
                }
                const d = distance(person);
                if (d <= NEAR && Math.abs(p[1] - person.at[1]) < 1.5) {
                    person.near += dt;
                    if (person.avatar.lookAt) {
                        person.avatar.lookAt([p[0], p[1] + HEAD, p[2]]);
                    }
                    if (person.near >= TURN_AFTER && !person.seated) {
                        // The body turns to the visitor, at most 90° a second.
                        const want = Math.atan2(p[0] - person.at[0], p[2] - person.at[2]) * 180 / Math.PI;
                        let delta = ((want - person.facing + 540) % 360) - 180;
                        delta = Math.max(-90 * dt, Math.min(90 * dt, delta));
                        if (Math.abs(delta) > 0.01) {
                            person.facing += delta;
                            pose(person);
                        }
                    }
                } else if (person.near > 0) {
                    person.near = 0;
                    if (person.avatar.lookAt) {
                        person.avatar.lookAt(null);
                    }
                }
                person.avatar.update(nowms);
            });
            if (open) {
                if (distance(open.person) > AWAY) {
                    closeBubble();
                    return;
                }
                // Keep the bubble over the head.
                const head = new THREE.Vector3(open.person.at[0], open.person.at[1] + HEAD + 0.45, open.person.at[2]);
                head.project(env.camera);
                const rect = env.canvas.getBoundingClientRect();
                // Measured against what the bubble is positioned in (the stage's positioned box, in fullscreen too).
                const stage = (bubble.offsetParent || env.stage).getBoundingClientRect();
                const x = rect.left - stage.left + (head.x + 1) / 2 * rect.width;
                const y = rect.top - stage.top + (1 - head.y) / 2 * rect.height;
                const behind = head.z > 1;
                bubble.style.left = Math.max(8, Math.min(stage.width - 8, x)) + 'px';
                bubble.style.top = Math.max(8, Math.min(stage.height - 8, behind ? stage.height / 3 : y)) + 'px';
            }
        },

        /** Release everything. */
        dispose() {
            clear();
            bubble.remove();
            if (env.canvas) {
                env.canvas.removeEventListener('keydown', onKey);
            }
        },
    };
};
