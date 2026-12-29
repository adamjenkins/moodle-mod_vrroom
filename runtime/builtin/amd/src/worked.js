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
 * The things of the room that hands work: an author's own thing with a handle (room_actions.php). It or one part of it is
 * turned, pulled or drawn out where it stands, and what is tied to it changes with it: the shape of a jar, the size of a flame.
 *
 * How a handle settles and what tasks hear of it is handlesteps.js; what the way of a hand means is handles.js. Here is the
 * thing itself: which node moves, about what, and that it lights up under a hand.
 *
 * @module     vrroomruntime_builtin/worked
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {usable} from 'vrroomruntime_builtin/handles';
import {askedBy, createSteps, createTeller, handleSpec, lastDone, PUSH} from 'vrroomruntime_builtin/handlesteps';
import {partOf} from 'vrroomruntime_builtin/turning';

const DEG = Math.PI / 180;

/** @var {number} How far (m) from the eyes a thing one has worked keeps its buttons. */
const BESIDE = 4;

/** @var {number} How often (ms) it is looked whether a thing is hidden, or the room has started anew. */
const LOOK_EVERY = 500;

/** @var {number} The ends of a thing that turns without end (degrees). */
const NO_END = 1e9;

/** @var {number} What a lit handle glows with, and how strongly at most. */
const GLOW = 0xffc861;
const GLOWS = 0.45;

/**
 * What of a thing is drawn: its model, or the shape of a thing to pick up.
 *
 * @param {Object} group The thing's object.
 * @returns {Object|null}
 */
const drawn = (group) => {
    const kept = group.userData && group.userData.vrroomModel;
    return (kept && kept.model) || (group.isMesh ? group : group.children.find((child) => child.isMesh)) || null;
};

/**
 * Whether a node still belongs to a thing: a model can be loaded anew.
 *
 * @param {Object|null} node
 * @param {Object} group
 * @returns {boolean}
 */
const isIn = (node, group) => {
    for (let o = node; o; o = o.parent) {
        if (o === group) {
            return true;
        }
    }
    return false;
};

/**
 * Take hold of what a handle moves.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} spec handleSpec().
 * @param {Object} group The thing's object, as large as its author made it.
 * @returns {Object|null} {node, axis, pivot (both in the frame of the node's parent), unit (what a metre is there), pose(amount)
 *     (degrees or metres)}; null while its model has not come, or has no such part
 */
export const moverOf = (THREE, spec, group) => {
    const whole = drawn(group);
    const node = spec.part ? whole && partOf(whole, spec.part) : whole;
    if (!node || !node.parent) {
        return null;
    }
    const rest = {position: node.position.clone(), turn: node.quaternion.clone(), scale: node.scale.clone()};
    const axis = new THREE.Vector3(spec.axis === 'x' ? 1 : 0, spec.axis === 'y' ? 1 : 0, spec.axis === 'z' ? 1 : 0);
    const pivot = new THREE.Vector3(...(spec.hinge || [0, 0, 0]));
    if (spec.part) {
        // A part has its own axes; the whole thing those it stands with.
        axis.applyQuaternion(rest.turn);
        pivot.multiply(rest.scale).applyQuaternion(rest.turn).add(rest.position);
    }
    // A metre, as the author gives it, in the frame the node stands in. (What a rule makes larger grows with its handle.)
    let unit = 1;
    for (let o = node.parent; o && o !== group; o = o.parent) {
        unit /= o.scale.x || 1;
    }
    unit /= spec.scale;
    const arm = rest.position.clone().sub(pivot);
    const along = axis.clone().multiplyScalar(arm.dot(axis));
    const aside = arm.clone().sub(along);
    // Which of the node's own directions lie across the axis: a ring grows in those.
    const own = axis.clone().applyQuaternion(rest.turn.clone().invert());
    const across = ['x', 'y', 'z'].map((name) => Math.abs(own[name]) < 0.7);
    const spin = new THREE.Quaternion();
    const pose = (amount) => {
        node.position.copy(rest.position);
        node.quaternion.copy(rest.turn);
        node.scale.copy(rest.scale);
        if (spec.kind === 'slide') {
            node.position.addScaledVector(axis, (amount - spec.first) * unit);
        } else if (spec.kind === 'ring') {
            const wider = amount / spec.first;
            node.scale.set(...['x', 'y', 'z'].map((name, i) => rest.scale[name] * (across[i] ? wider : 1)));
            node.position.copy(pivot).add(along).addScaledVector(aside, wider);
        } else {
            spin.setFromAxisAngle(axis, (amount - (spec.first || 0)) * DEG);
            node.quaternion.premultiply(spin);
            node.position.copy(arm).applyQuaternion(spin).add(pivot);
        }
    };
    return {node: node, axis: axis.toArray(), pivot: pivot.toArray(), unit: unit, pose: pose};
};

/**
 * Let a node glow while a hand is on it. Its materials may be others' too: it has its own for as long as it glows.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} node
 * @returns {Object} {set(how) (0 to 1), dispose()}
 */
const createGlow = (THREE, node) => {
    const lit = new Map();
    const colour = new THREE.Color(GLOW);
    const plain = (mesh) => {
        const kept = lit.get(mesh);
        if (kept && mesh.material === kept.glowing) {
            mesh.material = kept.before;
        }
    };
    const copy = (material) => {
        const made = material.clone();
        // (One that takes no light has no glow either: its colour changes.)
        made.userData = Object.assign({}, material.userData, {vrroomGlow: (made.emissive || made.color || colour).clone()});
        return made;
    };
    const each = (materials, act) => [].concat(materials).forEach(act);
    const forget = (mesh) => {
        plain(mesh);
        each(lit.get(mesh).glowing, (material) => material.dispose());
        lit.delete(mesh);
    };
    const glow = (mesh, how) => {
        const kept = lit.get(mesh);
        if (kept && mesh.material !== kept.glowing && mesh.material !== kept.before) {
            // It was given another meanwhile.
            forget(mesh);
        }
        if (!lit.has(mesh)) {
            const before = mesh.material;
            lit.set(mesh, {before: before, glowing: Array.isArray(before) ? before.map(copy) : copy(before)});
        }
        const {glowing} = lit.get(mesh);
        each(glowing, (material) => {
            const shown = material.emissive || material.color;
            if (shown) {
                shown.copy(material.userData.vrroomGlow).lerp(colour, how * GLOWS);
            }
            if (material.emissive && !(material.emissiveIntensity > 0)) {
                material.emissiveIntensity = 1;
            }
        });
        mesh.material = glowing;
    };
    return {
        set(how) {
            node.traverse((mesh) => {
                if (!mesh.isMesh || !mesh.material) {
                    return;
                }
                if (how > 0) {
                    glow(mesh, how);
                } else {
                    plain(mesh);
                }
            });
        },
        dispose() {
            Array.from(lit.keys()).forEach(forget);
        },
    };
};

/**
 * The worked things of the room one is in.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {graph, scenes (the activity's rooms), objectOf(id) → the thing's object or null,
 *     events() → [{verb, id, scene}] recorded since the room last started, record(event, scene id) → its status, used(id),
 *     locked(id), showLocked(id), hidden(id), resets() → how often the room has started anew, reduced(), said(text) (what a click
 *     or a button does, for whoever does not see it), began(id) (something is done with a thing), now() (ms; optional)}
 * @returns {Object}
 */
export const createWorked = (THREE, env) => {
    const now = typeof env.now === 'function' ? env.now : () => performance.now();
    const asked = askedBy(env.graph, env.scenes);
    let things = new Map();
    let sceneid = '';
    // Room and thing => the stop it was left at: also what nobody waits for stands there when one comes back.
    const left = new Map();
    let rounds = env.resets();
    let looked = -Infinity;
    // The thing worked last: its buttons are shown.
    let latest = null;

    const keyOf = (id) => `${sceneid}/${id}`;
    const begin = (thing) => {
        latest = thing;
        env.began(thing.spec.id);
    };

    /**
     * The machine for the hands (handleholds.js) of a thing.
     *
     * @param {Object} thing
     * @returns {Object}
     */
    const machineOf = (thing) => {
        const {spec, steps, teller, mover} = thing;
        const measure = spec.kind === 'turn' ? DEG : mover.unit;
        // One without end counts in degrees.
        const ends = spec.round ? {step: 1, travel: DEG} : {from: spec.from * measure, to: spec.to * measure};
        const range = spec.round ? {min: -NO_END, max: NO_END} : {min: 0, max: 1};
        // Felt at each stop, and as one that goes round is pushed.
        const clicks = () => (spec.round ? Math.floor(steps.value() / PUSH)
            : spec.stops.filter((stop) => stop.at <= steps.value() + 1e-4).length);
        let was = 0;
        return {
            handles: usable([Object.assign({param: 'at', object: mover.node, kind: spec.kind, axis: mover.axis,
                pivot: mover.pivot, clicks: clicks}, ends)], [Object.assign({id: 'at', step: 0}, range)]),
            hand: {held: null, over: null, drag: 0},
            value: () => steps.value(),
            named: () => ({at: steps.value()}),
            set(index, value, final) {
                steps.hold(value);
                if (final) {
                    steps.release();
                }
            },
            shown: () => thing.group.visible && !thing.hidden,
            may: () => teller.lockedBy() === '',
            taken() {
                was = steps.where();
                begin(thing);
                teller.touch();
            },
            tapped: () => steps.step(1, was),
        };
    };

    /**
     * Find what a thing moves, in the object drawn now.
     *
     * @param {Object} thing
     */
    const grip = (thing) => {
        const group = env.objectOf(thing.spec.id);
        if (thing.mover && thing.group === group && isIn(thing.mover.node, group)) {
            return;
        }
        if (thing.glow) {
            thing.glow.dispose();
        }
        thing.group = group;
        thing.mover = group ? moverOf(THREE, thing.spec, group) : null;
        thing.machine = null;
        thing.glow = null;
        thing.posed = null;
        if (thing.mover) {
            thing.glow = createGlow(THREE, thing.mover.node);
            thing.mover.node.userData.light = thing.glow.set;
            thing.machine = machineOf(thing);
        }
    };

    // What changes with a handle: thing => {object: what of it is drawn, position, scale (its own), morphs, key: as it was last}.
    const shapes = new Map();
    const shapeOf = (id) => {
        const group = env.objectOf(id);
        const known = shapes.get(id);
        if (!group || (known && isIn(known.object, group) && known.object === drawn(group))) {
            return group ? known : null;
        }
        const object = drawn(group);
        if (!object) {
            return null;
        }
        const morphs = [];
        object.traverse((mesh) => {
            if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
                morphs.push(mesh);
            }
        });
        shapes.set(id, {object: object, position: object.position.clone(), scale: object.scale.clone(), morphs: morphs, key: ''});
        return shapes.get(id);
    };

    /** Give the things tied to a handle their shape and size; several handles may work one jar. */
    const reshape = () => {
        const wanted = new Map();
        things.forEach(({spec, steps}) => spec.moves.forEach((move) => {
            const of = wanted.get(move.object) || {morphs: {}, size: [1, 1, 1], sized: false};
            wanted.set(move.object, of);
            const between = (from, to) => from + (to - from) * steps.value();
            if (move.morph) {
                of.morphs[move.morph] = between(Number(move.from), Number(move.to));
                return;
            }
            const three = (size) => (Array.isArray(size) ? size.map(Number) : [size, size, size].map(Number));
            const [from, to] = [three(move.from), three(move.to)];
            of.sized = true;
            of.size = of.size.map((size, i) => size * between(from[i], to[i]));
        }));
        wanted.forEach((of, id) => {
            const shape = shapeOf(id);
            const key = JSON.stringify(of);
            if (!shape || shape.key === key) {
                return;
            }
            shape.key = key;
            shape.morphs.forEach((mesh) => Object.keys(of.morphs).forEach((name) => {
                const index = mesh.morphTargetDictionary[name];
                if (index !== undefined) {
                    mesh.morphTargetInfluences[index] = of.morphs[name];
                }
            }));
            if (of.sized) {
                shape.object.scale.set(...of.size).multiply(shape.scale);
                shape.object.position.set(...of.size).multiply(shape.position);
            }
        });
    };

    const isHeld = (thing) => !!thing.machine && !!thing.machine.hand.held;

    /** Everything stands as at the start, without a word. */
    const reset = () => {
        left.clear();
        latest = null;
        things.forEach(({steps}) => steps.stand(''));
    };

    /** Whether the room has started again since it was looked last: then everything stands as at the start. */
    const lookAnew = () => {
        if (env.resets() !== rounds) {
            rounds = env.resets();
            reset();
        }
    };

    /** Leave the room: what turns there has stopped for whoever is gone. */
    const leave = () => {
        things.forEach((thing) => {
            thing.steps.leave();
            left.set(keyOf(thing.spec.id), thing.steps.stands());
            if (thing.glow) {
                thing.glow.dispose();
            }
        });
        things = new Map();
        shapes.clear();
        latest = null;
    };

    const api = {
        /**
         * A room is shown.
         *
         * @param {Object} doc The room.
         */
        enter(doc) {
            lookAnew();
            leave();
            sceneid = String(doc.id);
            const scene = sceneid;
            const before = env.events().filter((event) => !event.scene || String(event.scene) === scene);
            (Array.isArray(doc.interactables) ? doc.interactables : []).forEach((item) => {
                const read = handleSpec(item);
                if (!read) {
                    return;
                }
                const size = item.kind === 'model' && Array.isArray(item.scale) ? Number(item.scale[0]) : 1;
                const spec = Object.assign(read, {scale: size > 0 ? size : 1});
                const teller = createTeller(spec, {asked: asked, used: env.used, locked: env.locked, record: (event) => {
                    if (env.record(event, scene) === 'locked') {
                        env.showLocked(event);
                    }
                }});
                // (What was under way before the room started again does not arrive, or stop, in the new round.)
                const steps = createSteps(spec, {tell: (event) => env.resets() === rounds && teller.tell(event), now: now});
                const kept = left.get(keyOf(spec.id));
                steps.stand(kept === undefined ? lastDone(spec, before) : kept);
                things.set(spec.id, {spec: spec, steps: steps, teller: teller, group: null, mover: null, machine: null, glow: null,
                    posed: null, hidden: env.hidden(spec.id), going: false});
            });
        },

        /**
         * Once a frame.
         *
         * @param {number} dt Seconds.
         * @returns {boolean} Whether something has set off or come to rest: ways looked for from now on must know
         */
        update(dt) {
            if (!things.size) {
                return false;
            }
            const still = env.reduced();
            const look = now() - looked >= LOOK_EVERY;
            if (look) {
                looked = now();
                lookAnew();
            }
            let changed = false;
            things.forEach((thing) => {
                const {spec, steps} = thing;
                if (look) {
                    const hidden = env.hidden(spec.id);
                    if (hidden !== thing.hidden) {
                        // One that was put away comes back as new.
                        thing.hidden = hidden;
                        steps.leave();
                        steps.stand('');
                    }
                }
                grip(thing);
                if (spec.round || !isHeld(thing)) {
                    steps.update(dt, still);
                }
                const amount = steps.amount();
                if (thing.mover && amount !== thing.posed) {
                    thing.mover.pose(amount);
                    thing.posed = amount;
                }
                const going = steps.isGoing() || isHeld(thing);
                changed = changed || going !== thing.going;
                thing.going = going;
            });
            reshape();
            return changed;
        },

        /** @returns {Object[]} What hands can take (handleholds.js). */
        machines: () => Array.from(things.values()).filter((thing) => thing.machine).map((thing) => thing.machine),

        /**
         * @param {string} id A thing's id.
         * @returns {boolean} Whether it has a handle.
         */
        has: (id) => things.has(id),

        /**
         * A click, a trigger or a key on a thing: the next stop, or it is set going.
         *
         * @param {string} id The thing's id.
         * @param {number} [by] -1: the stop before.
         * @returns {boolean} Whether it has a handle
         */
        click(id, by = 1) {
            return api.work(id, (steps) => steps.step(by));
        },

        /**
         * A button with a stop's name.
         *
         * @param {string} id The thing's id.
         * @param {string} stop The stop's id.
         * @returns {boolean} Whether it has a handle
         */
        choose(id, stop) {
            return api.work(id, (steps) => steps.choose(stop));
        },

        /**
         * Work a thing without a hand on it.
         *
         * @param {string} id The thing's id.
         * @param {Function} act (its steps)
         * @returns {boolean} Whether it has a handle
         */
        work(id, act) {
            lookAnew();
            const thing = things.get(id);
            if (!thing) {
                return false;
            }
            if (!api.refuse(id) && !isHeld(thing)) {
                begin(thing);
                thing.teller.touch();
                act(thing.steps);
                const chosen = thing.steps.choices().find((one) => one.on);
                if (chosen) {
                    env.said(chosen.name);
                }
            }
            return true;
        },

        /**
         * Say so when a thing's task is still locked.
         *
         * @param {string} id The thing's id.
         * @returns {boolean} Whether it is
         */
        refuse(id) {
            const thing = things.get(id);
            const locked = thing ? thing.teller.lockedBy() : '';
            if (locked) {
                env.showLocked(locked);
            }
            return !!locked;
        },

        /**
         * What the buttons show: of the thing looked at, else of the one worked last while one stands by it.
         *
         * @param {string|null} seen The id of the thing looked at.
         * @param {Object} eyes THREE.Vector3
         * @returns {Object|null} {id, name, choices: [{id, name, on}]}
         */
        shown(seen, eyes) {
            const thing = things.get(seen) || latest;
            if (!thing || !thing.mover || thing.hidden || !thing.group.visible) {
                return null;
            }
            if (things.get(seen) !== thing && !isHeld(thing)
                    && thing.mover.node.getWorldPosition(new THREE.Vector3()).distanceTo(eyes) > BESIDE) {
                return null;
            }
            return {id: thing.spec.id, name: thing.spec.name, choices: thing.steps.choices()};
        },

        reset: reset,

        /**
         * How a thing stands, for tests of the page.
         *
         * @param {string} id
         * @returns {Object|null} {value, amount, stands}
         */
        state(id) {
            const thing = things.get(id);
            return thing ? {value: thing.steps.value(), amount: thing.steps.amount(), stands: thing.steps.stands()} : null;
        },

        /** The view goes. */
        dispose: leave,
    };
    return api;
};
