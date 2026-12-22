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
 * A room's meters shown (meterview.js): a share of the range, thresholds passed in their own direction only, the
 * wrist's line, and objects sized and lit by a meter (or a fixed size).
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/meterview.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fraction, crossed, isLow, meterBar, shownMeters, createMeterLooks}
    from '../../runtime/builtin/amd/src/meterview.js';

const fire = (value, extra = {}) => Object.assign({id: 'fire', name: 'The fire', min: 0, max: 100, value, shown: 'bar',
    thresholds: [{id: 'low', at: 20, up: false}, {id: 'full', at: 100, up: true}]}, extra);

test('a share of the meter\'s range, kept to 0..1', () => {
    assert.equal(fraction(fire(25)), 0.25);
    assert.equal(fraction(fire(-5)), 0);
    assert.equal(fraction(fire(140)), 1);
    assert.equal(fraction(fire(30, {min: 20, max: 40})), 0.5);
    assert.equal(fraction(fire(3, {min: 5, max: 5})), 0);
});

test('a threshold is passed only in its own direction, and only from a reading before', () => {
    assert.deepEqual(crossed(new Map(), [fire(10)]), []);
    const low = crossed(new Map([['fire', 21]]), [fire(20)]);
    assert.deepEqual(low.map((c) => c.threshold.id), ['low']);
    // Rising through 20 is not "low"; reaching 100 is "full".
    assert.deepEqual(crossed(new Map([['fire', 19]]), [fire(100)]).map((c) => c.threshold.id), ['full']);
    // Staying below says nothing again.
    assert.deepEqual(crossed(new Map([['fire', 15]]), [fire(12)]), []);
});

test('a meter on the wrist, by the screen\'s rules: its share, the value only when it shows one, low, and waiting', () => {
    assert.deepEqual(meterBar(fire(40)), {name: 'The fire', share: 0.4, value: '', low: false, waiting: false});
    assert.equal(meterBar(fire(40.4, {shown: 'number'})).value, '40');
    assert.equal(meterBar(fire(10)).low, isLow(fire(10)));
    assert.deepEqual(meterBar(fire(40, {shown: 'number', waiting: true})), {name: 'The fire', share: 0, value: '…', low: false,
        waiting: true});
    assert.deepEqual(shownMeters([fire(1), fire(2, {id: 'quiet', shown: 'none'})]).map((m) => m.id), ['fire']);
});

/**
 * Enough of three.js for the looks: a scale that copies and multiplies, children, point lights.
 *
 * @returns {Object} THREE
 */
const fakeThree = () => {
    class Vec {
        constructor(x = 1, y = 1, z = 1) {
            Object.assign(this, {x, y, z});
        }
        clone() {
            return new Vec(this.x, this.y, this.z);
        }
        copy(v) {
            Object.assign(this, {x: v.x, y: v.y, z: v.z});
            return this;
        }
        multiplyScalar(k) {
            this.x *= k;
            this.y *= k;
            this.z *= k;
            return this;
        }
    }
    class Obj {
        constructor() {
            this.scale = new Vec();
            this.userData = {};
            this.children = [];
            this.parent = null;
        }
        add(child) {
            child.parent = this;
            this.children.push(child);
        }
        removeFromParent() {
            if (this.parent) {
                this.parent.children = this.parent.children.filter((c) => c !== this);
                this.parent = null;
            }
        }
    }
    class PointLight extends Obj {
        constructor(color, intensity) {
            super();
            this.color = color;
            this.intensity = intensity;
        }
    }
    return {Obj, PointLight, Color: class {
        constructor(hex) {
            this.hex = hex;
        }
    }};
};

test('an object sized and lit by its meter follows it, from its own size', () => {
    const THREE = fakeThree();
    const pit = new THREE.Obj();
    pit.scale.copy({x: 2, y: 2, z: 2});
    const looks = createMeterLooks(THREE);
    looks.apply({do: 'scale', target: 'pit', meter: 'fire', value: null});
    looks.apply({do: 'light', target: 'pit', meter: 'fire', color: '#ff8020'});
    looks.frame([fire(50)], (id) => (id === 'pit' ? pit : null));
    assert.equal(pit.scale.x, 1);
    const lamp = pit.children[0];
    assert.equal(lamp.color.hex, '#ff8020');
    assert.equal(lamp.intensity, 12.5);
    looks.frame([fire(100)], (id) => (id === 'pit' ? pit : null));
    assert.equal(pit.scale.x, 2);
    assert.equal(lamp.intensity, 25);
    assert.equal(pit.children.length, 1);
    // Out: the smallest size three.js can invert, and no light.
    looks.frame([fire(0)], (id) => (id === 'pit' ? pit : null));
    assert.equal(pit.scale.x, 0.002);
    assert.equal(lamp.intensity, 0);
    looks.dispose();
    assert.equal(pit.children.length, 0);
});

test('a fixed size holds whatever the meters do; an object not in the room is left alone', () => {
    const THREE = fakeThree();
    const bell = new THREE.Obj();
    const looks = createMeterLooks(THREE);
    looks.apply({do: 'scale', target: 'bell', meter: '', value: 1.5});
    looks.apply({do: 'scale', target: 'gone', meter: 'fire', value: null});
    looks.frame([fire(10)], (id) => (id === 'bell' ? bell : null));
    looks.frame([fire(90)], (id) => (id === 'bell' ? bell : null));
    assert.equal(bell.scale.x, 1.5);
});

test('a sized object keeps its base on the ground: a fire burns down into its pit', () => {
    const THREE = fakeThree();
    // A flame 0.8 high, its origin at its middle (0.45), its base at 0.05.
    THREE.Box3 = class {
        setFromObject(object) {
            this.min = {y: object.position.y - 0.4};
            return this;
        }
    };
    const flames = new THREE.Obj();
    flames.position = {y: 0.45, clone() {
        return {y: this.y};
    }};
    const looks = createMeterLooks(THREE);
    looks.apply({do: 'scale', target: 'flames', meter: 'fire', value: null});
    looks.frame([fire(50)], () => flames);
    assert.equal(flames.scale.x, 0.5);
    // Half the height: its middle at 0.25, so its base stays at 0.05.
    assert.ok(Math.abs(flames.position.y - 0.25) < 1e-9);
    looks.frame([fire(100)], () => flames);
    assert.ok(Math.abs(flames.position.y - 0.45) < 1e-9);
});

test('a bar shows as low at the meter\'s own "low" threshold, else below a quarter', () => {
    assert.equal(isLow(fire(21)), false);
    assert.equal(isLow(fire(20)), true);
    // Only thresholds on the way down and above the minimum count ("out" at 0 is not "low").
    const out = {thresholds: [{id: 'out', at: 0, up: false}, {id: 'full', at: 100, up: true}]};
    assert.equal(isLow(fire(30, out)), false);
    assert.equal(isLow(fire(24, out)), true);
});

test('a size may take some seconds to come; with less motion, or in a room shown again, it is there at once', () => {
    const THREE = fakeThree();
    let ms = 0;
    let reduced = false;
    const light = new THREE.Obj();
    const of = () => light;
    const looks = createMeterLooks(THREE, {now: () => ms, reduced: () => reduced});
    looks.apply({do: 'scale', target: 'light', meter: '', value: 0.01});
    looks.frame([], of);
    assert.equal(light.scale.x, 0.01);
    looks.apply({do: 'scale', target: 'light', meter: '', value: 1, over: 4}, true);
    looks.frame([], of);
    assert.equal(light.scale.x, 0.01);
    ms = 2000;
    looks.glide([], of);
    assert.ok(Math.abs(light.scale.x - 0.505) < 1e-9);
    ms = 4000;
    looks.glide([], of);
    assert.equal(light.scale.x, 1);
    // Not gliding: as it stood when the page was loaded again, and for a visitor who wants less motion.
    looks.apply({do: 'scale', target: 'light', meter: '', value: 0.5, over: 4});
    looks.frame([], of);
    assert.equal(light.scale.x, 0.5);
    reduced = true;
    looks.apply({do: 'scale', target: 'light', meter: '', value: 1, over: 4}, true);
    looks.frame([], of);
    assert.equal(light.scale.x, 1);
});
