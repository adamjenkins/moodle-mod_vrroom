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
 * Somebody who comes or goes slowly (a rule's show or hide with over): the avatar thins out, or fills in, grain by grain, so
 * no arm shows through a body meanwhile. For that time it wears copies of its materials; its own are never touched.
 *
 * @module     vrroomruntime_builtin/personfade
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * A copy of a material that can thin out.
 *
 * @param {Object} material THREE.Material
 * @param {Object} node What wears it.
 * @returns {Object} THREE.Material
 */
const thinning = (material, node) => {
    const copy = material.clone();
    // What is see-through already (a shadow, a name) just pales.
    copy.alphaHash = !material.transparent && !node.isSprite;
    // What clone() leaves out: what the room adds to its materials' shaders (the evening's light).
    copy.onBeforeCompile = material.onBeforeCompile;
    copy.customProgramCacheKey = material.customProgramCacheKey;
    return copy;
};

/**
 * Make ready what a fade draws with, before it is needed: its shaders are built now, not in the frame in which it starts. They
 * stay built for as long as the copies made here are kept.
 *
 * @param {Object} group THREE.Group, the avatar's.
 * @param {Function} compile compile(group): builds the shaders of the materials the group wears.
 * @returns {Object} {dispose()}
 */
export const prepareFade = (group, compile) => {
    const worn = [];
    group.traverse((node) => {
        if (node.material) {
            const own = node.material;
            const copies = [own].flat().map((material) => thinning(material, node));
            node.material = Array.isArray(own) ? copies : copies[0];
            worn.push({node: node, own: own, copies: copies});
        }
    });
    try {
        compile(group);
    } finally {
        worn.forEach(({node, own}) => {
            node.material = own;
        });
    }
    return {dispose: () => worn.forEach(({copies}) => copies.forEach((copy) => copy.dispose()))};
};

/**
 * A fade of one avatar.
 *
 * @param {Object} group THREE.Group, the avatar's.
 * @param {boolean} comes Whether it fills in (else it thins out).
 * @param {number} seconds How long it takes.
 * @returns {Object} {step(dt) → whether it is over, end(), join(): what has come into the group
 *     meanwhile fades along}: at its end the avatar has its own materials again, and is not
 *     drawn when it has gone
 */
export const fadePerson = (group, comes, seconds) => {
    const worn = [];
    let gone = 0;
    let over = false;
    group.visible = true;
    // Whether a node still wears its copies: a blink draws the face anew and gives it its own material back.
    const wears = ({node, copies}) => [node.material].flat()[0] === copies[0].copy;
    const wear = (one) => {
        const own = one.node.material;
        one.own = own;
        one.copies = [own].flat().map((material) => {
            const opacity = Number.isFinite(material.opacity) ? material.opacity : 1;
            return {copy: thinning(material, one.node), opacity: opacity, cut: material.alphaTest || 0};
        });
        one.node.material = Array.isArray(own) ? one.copies.map((c) => c.copy) : one.copies[0].copy;
    };
    const dress = () => group.traverse((node) => {
        if (node.material && !worn.some((one) => one.node === node)) {
            const one = {node: node};
            wear(one);
            worn.push(one);
        }
    });
    dress();
    const show = (amount) => worn.forEach((one) => {
        if (!wears(one)) {
            one.copies.forEach(({copy}) => copy.dispose());
            wear(one);
        }
        one.copies.forEach(({copy, opacity, cut}) => {
            copy.opacity = opacity * amount;
            // What is cut out (a face, hair) keeps its edge as it pales, and is not cut away whole half way.
            copy.alphaTest = cut * Math.max(amount, 0.001);
        });
    });
    const end = () => {
        if (over) {
            return;
        }
        over = true;
        worn.forEach((one) => {
            // Unless it was given another meanwhile (a new costume).
            if (wears(one)) {
                one.node.material = one.own;
            }
            one.copies.forEach(({copy}) => copy.dispose());
        });
        group.visible = comes;
    };
    show(comes ? 0 : 1);
    return {
        step(dt) {
            gone += Math.max(0, dt);
            const done = gone >= seconds;
            if (done) {
                end();
            } else {
                show(comes ? gone / seconds : 1 - gone / seconds);
            }
            return done;
        },
        end: end,
        join() {
            if (!over) {
                dress();
                show(seconds > 0 ? Math.min(1, comes ? gone / seconds : 1 - gone / seconds) : Number(comes));
            }
        },
    };
};
