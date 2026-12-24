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
 * What a door to another room looks like (vrroomruntime_builtin/portallook).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {buildPortalLook, showBeyond} = await import('../../runtime/builtin/amd/src/portallook.js');
const LOOK = {width: 1.2, height: 2.4, frame: 0x3b3f4a, light: 0x6ea8fe};

test('a door is a frame with a light in it, standing on the floor; without its frame only the light is there', () => {
    const {parts, light} = buildPortalLook(THREE, LOOK);
    assert.equal(parts.length, 5);
    assert.deepEqual([light.position.y, light.geometry.parameters.height], [1.2, 2.4]);
    assert.equal(light.material.color.getHex(), 0x6ea8fe);
    const bare = buildPortalLook(THREE, {...LOOK, frame: null, light: '#d8c27a'});
    assert.deepEqual(bare.parts, [bare.light]);
    assert.equal(bare.light.material.color.getHexString(), 'd8c27a');
});

test('the picture of the place beyond fills the opening and is not stretched', () => {
    for (const [width, height] of [[1600, 900], [500, 2000], [600, 1200]]) {
        const {light} = buildPortalLook(THREE, LOOK);
        const texture = new THREE.Texture({width: width, height: height});
        showBeyond(THREE, light, texture);
        assert.equal(light.material.map, texture);
        const [x, y] = texture.repeat.toArray();
        assert.ok(Math.max(x, y) === 1);
        assert.ok(Math.abs((x * width) / (y * height) - 0.5) < 1e-9, 'as wide for its height as the opening');
        assert.ok(Math.abs(texture.offset.x * 2 + x - 1) < 1e-9 && Math.abs(texture.offset.y * 2 + y - 1) < 1e-9, 'its middle');
    }
});
