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
 * The number machines' toolbox: a slice is closed from every side it has.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createKit} from '../../sim/numbers/amd/src/kit.js';

test('every face of a slice looks the way its light falls: the front, the crust and both cut sides', () => {
    const kit = createKit(THREE);
    [[0, 0.25], [0.25, 0.75], [0.4, 0.45], [0, 1]].forEach(([from, to]) => {
        const {geometry} = kit.slice(0.25, 0.04, kit.cream()).set(from, to);
        const {position, normal} = geometry.attributes;
        const at = (attribute, i) => new THREE.Vector3().fromBufferAttribute(attribute, i);
        const wrong = [];
        for (let i = 0; i < geometry.index.count; i += 3) {
            const [a, b, c] = [0, 1, 2].map((k) => geometry.index.getX(i + k));
            const [p, q, r] = [a, b, c].map((k) => at(position, k));
            const face = q.sub(p).cross(r.sub(p)).normalize();
            if (face.dot(at(normal, a)) < 0.9) {
                wrong.push(`${i / 3} of ${geometry.index.count / 3}`);
            }
        }
        assert.deepEqual(wrong, [], `faces turned away from their normals at ${from}..${to}`);
    });
});
