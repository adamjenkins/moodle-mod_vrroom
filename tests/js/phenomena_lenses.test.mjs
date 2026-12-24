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
 * Thin lenses: the Checks of its fact sheet (dev-docs phenomena/facts/20-lenses.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_lenses.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {ARROW, RADIUS, bent, brightness, image, lensmaker, magnification, rays, spot}
    from '../../sim/phenomena/amd/src/lenses/model.js';

const {model, start} = await phenomenon('lenses');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
/** The state with the arrow put somewhere by hand. */
const put = (distance, values = {}) => model.state(0, Object.assign({}, start, {walk: 0, follow: 0, distance}, values));
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    // As the room rounds a moment.
    return model.state(Math.round(model.moments(v)[id] * 1e6) / 1e6, v);
};
/** Object distances, without the focal point. */
const SOME = [4, 5, 7.5, 9.9, 10.1, 11, 15, 20, 30, 50, 75];

check('C1', 'the table: distance and size of the image', () => {
    [[0, 50, 12.5, -0.25, 1], [0, 30, 15, -0.5, 1], [0, 20, 20, -1, 2], [0, 15, 30, -2, 3], [0, 7.5, -30, 4, 4], [0, 5, -10, 2, 4],
        [1, 20, -6.67, 0.333, 5], [1, 7.5, -4.29, 0.571, 5]].forEach(([lens, from, di, m, kind]) => {
        const o = model.measure(put(from, {lens}));
        near(o.image, di, Math.abs(di) * 0.005, 'distance');
        near(o.times, m, Math.abs(m) * 0.005, 'size');
        assert.equal(o.kind, kind);
    });
    // A 3 cm arrow at 15 cm gives one of 6 cm, upside down.
    near(3 * magnification(15, 10), -6, 1e-9);
});

check('C2', 'one over the distances makes one over the focal length', () => {
    [10, -10, 8, 15].forEach((f) => SOME.filter((from) => from !== f)
        .forEach((from) => near(1 / from + 1 / image(from, f) - 1 / f, 0, 1e-9)));
});

check('C3', 'all three rays meet at the tip of the image, or their lines traced back do', () => {
    [10, -10].forEach((f) => SOME.forEach((from) => {
        const list = rays(from, f, ARROW);
        assert.equal(list.length, 3);
        list.forEach((ray) => {
            near(ray.y - ray.before * from, ARROW, 1e-9, 'it starts at the tip');
            near(ray.y + ray.after * image(from, f), magnification(from, f) * ARROW, 1e-6, ray.id);
        });
        // Each is the ray it is called: through the far focal point, not bent, parallel to the axis.
        near(list[0].y + list[0].after * f, 0, 1e-9);
        near(list[1].after, list[1].before, 1e-12);
        near(list[2].after, 0, 1e-9);
    }));
});

check('C4', 'a converging lens, the object beyond its focal point: a real image, upside down', () => {
    SOME.filter((from) => from > 10).forEach((from) => {
        const s = put(from);
        assert.ok(s.at > 0 && s.times < 0);
    });
});

check('C5', 'inside the focal point: a virtual image, upright and larger', () => {
    SOME.filter((from) => from < 10).forEach((from) => {
        const s = put(from);
        assert.ok(s.at < 0 && s.times > 1);
    });
});

check('C6', 'a diverging lens: always virtual, upright and smaller', () => {
    [...SOME, 10].forEach((from) => {
        const s = put(from, {lens: 1});
        assert.ok(s.at < 0 && s.times > 0 && s.times < 1);
    });
});

check('C7', 'at the focal point there is no image, and the rays leave parallel', () => {
    [put(10), at('focus'), at('focus', {focal: 13})].forEach((s) => {
        const o = model.measure(s);
        assert.deepEqual([o.kind, o.image, o.times, o.height], [0, null, null, null]);
        near(s.rays[0].after, s.rays[1].after, 1e-12);
        assert.ok(Number.isFinite(o.spot));
    });
});

check('C8', 'as the object comes from 50 to 11 cm, the image only goes farther away', () => {
    for (let from = 50; from > 11; from -= 0.5) {
        assert.ok(image(from - 0.5, 10) > image(from, 10));
    }
});

check('C9', 'object and image are nearest to each other at 40 cm, both at 20', () => {
    let best = null;
    for (let from = 10.5; from <= 75; from += 0.5) {
        const all = from + image(from, 10);
        best = !best || all < best.all ? {from, all} : best;
    }
    assert.equal(best.from, 20);
    near(best.all, 40, 1e-9);
});

check('C10', 'on the screen a point is a point only where the image is', () => {
    const {at: there} = put(30);
    for (let screen = 5; screen <= 60; screen += 0.5) {
        const wide = put(30, {screen}).spot;
        assert.equal(wide < 1e-9, Math.abs(screen - there) < 1e-9, `${screen}`);
    }
    // A virtual image cannot be caught on any screen.
    [put(5), put(20, {lens: 1})].forEach((s) => assert.ok(s.spot > 2 * RADIUS));
    // The spot is as wide as the rays through the lens's two edges are apart there.
    [5, 12, 25, 60].forEach((screen) => {
        const edge = (y) => y + bent((y - 0) / 30, y, 10) * screen;
        near(spot(screen, 15, 2 * RADIUS), Math.abs(edge(RADIUS) - edge(-RADIUS)), 1e-9);
    });
});

check('C11', 'the faces of the lens: 10.38 cm of crown glass make a focal length of 10', () => {
    near(lensmaker(1.519, 10.38, -10.38), 10, 0.05);
    near(put(20).face, 10.38, 0.005);
    near(put(20, {lens: 1}).face, -10.38, 0.005);
});

test('a covered half takes light, not a part of the image', () => {
    const [open, half] = [put(20), put(20, {cover: 1})];
    assert.deepEqual([half.at, half.times, half.height], [open.at, open.times, open.height]);
    assert.deepEqual([open.light, half.light], [1, 0.5]);
    assert.ok(open.rays.every((ray) => ray.through));
    // The one parallel to the axis is stopped; one more, through the open half, still meets the others at the tip.
    assert.deepEqual(half.rays.map((ray) => [ray.id, ray.through]),
        [['parallel', false], ['middle', true], ['focal', true], ['lower', true]]);
});

test('each named moment shows what its name says', () => {
    const doing = (id, values) => model.measure(at(id, values));
    [8, 10, 15].forEach((focal) => {
        assert.deepEqual(['far', 'same', 'nearer', 'focus', 'inside'].map((id) => doing(id, {focal}).kind), [1, 2, 3, 0, 4]);
        near(doing('far', {focal}).image, 1.25 * focal, 1e-9);
        assert.ok(at('nearer', {focal}).rays.every((ray) => ray.through), 'all three rays go through the lens');
    });
    assert.equal(doing('diverging', {lens: 1}).kind, 5);
    assert.equal(doing('placed', {walk: 0, distance: 30}).object, 30);
});

test('moving the arrow by hand ends its walk', () => {
    assert.equal(model.limit(Object.assign({}, start, {distance: 12}), start).walk, 0);
    assert.equal(model.limit(Object.assign({}, start, {screen: 12}), start).walk, 1);
});

test('the screen goes with a real image, until one moves it', () => {
    ['far', 'same', 'nearer'].forEach((id) => {
        const s = at(id);
        near(s.screen, s.at, 1e-9);
        near(s.spot, 0, 1e-9);
    });
    // None, or a virtual one: it stays at the end of the bench, and with a diverging lens where it was put.
    ['focus', 'inside'].forEach((id) => assert.equal(at(id).screen, 60));
    assert.equal(at('diverging', {lens: 1}).screen, start.screen);
    const moved = model.limit(Object.assign({}, start, {screen: 12}), start);
    assert.equal(moved.follow, 0);
    assert.equal(model.state(0, moved).screen, 12);
});

test('the light on the screen is where the rays bring it', () => {
    const list = Array.from({length: 81}, (_, i) => (i - 40) * 0.1);
    const lit = (distance, values) => {
        const v = Object.assign({}, start, {walk: 0, follow: 0, distance}, values);
        const all = brightness(model.state(0, v), v, list);
        const rows = list.filter((_, i) => all.slice(i * 81, i * 81 + 81).some((x) => x > 0));
        const sides = list.filter((_, k) => list.some((__, i) => all[i * 81 + k] > 0));
        return {top: rows.pop(), low: rows[0], left: sides[0], right: sides.pop(), most: Math.max(...all)};
    };
    // Sharp at 20 cm: from the axis down to the image's tip, 1.5 cm, its flag now on the other side.
    const sharp = lit(20, {screen: 20});
    near(sharp.top, 0, 0.11);
    near(sharp.low, -1.5, 0.11);
    assert.ok(-sharp.left > sharp.right + 0.15);
    // Nearer the lens the light is wider and fainter; each point's spot reaches as far as the lens's edge sends it.
    const near15 = lit(20, {screen: 15});
    assert.ok(near15.most < sharp.most);
    near(near15.top, RADIUS / 4, 0.11);
    near(near15.low, -1.5 * 0.75 - RADIUS / 4, 0.11);
    // With the upper half covered, the light above each middle ray is gone; beyond the image, that below it.
    near(lit(20, {screen: 15, cover: 1}).top, 0, 0.11);
    near(lit(20, {screen: 25, cover: 1}).low, -1.5 * 1.25, 0.11);
});

/** Both lenses, open and covered, with the arrow everywhere. */
const ALL = [0, 1].flatMap((lens) => [0, 1].flatMap((cover) => [8, 9.5, 12, 15].flatMap((focal) =>
    Array.from({length: 143}, (_, i) => Object.assign({}, start, {walk: 0, lens, cover, focal, distance: 4 + i * 0.5})))));

/** The light on the screen. */
const light = (v, list) => brightness(model.state(0, v), v, list);

test('a covered half takes half of the light, wherever the screen is', () => {
    const list = Array.from({length: 121}, (_, i) => (i - 60) * 0.12);
    const sum = (all) => all.reduce((a, b) => a + b, 0);
    [12.5, 15, 20, 30].forEach((distance) => {
        const v = Object.assign({}, start, {walk: 0, distance});
        const [open, half] = [0, 1].map((cover) => light(Object.assign({}, v, {cover}), list));
        // In the image: at each place half as bright.
        open.forEach((x, i) => near(half[i], x / 2, 1e-9));
        assert.ok(sum(open) > 0);
    });
    [12, 16, 26, 40].forEach((screen) => {
        const v = Object.assign({}, start, {walk: 0, follow: 0, distance: 20, screen});
        const [open, half] = [0, 1].map((cover) => sum(light(Object.assign({}, v, {cover}), list)));
        near(half / open, 0.5, 0.08, `screen at ${screen}`);
    });
});

test('no light goes through the cover, and what is left still shows where the image is', () => {
    ALL.filter((v) => v.cover).forEach((v) => {
        const s = model.state(0, v);
        const left = s.rays.filter((ray) => ray.through);
        assert.ok(left.every((ray) => ray.y <= 0));
        assert.ok(left.length >= 2, `${v.lens} ${v.focal} ${v.distance}`);
        if (s.at !== null) {
            left.forEach((ray) => near(ray.y + ray.after * s.at, s.height, 1e-6));
        }
    });
});

test('without an image there is no number for one', () => {
    ALL.forEach((v) => {
        const o = model.measure(model.state(0, v));
        assert.deepEqual([o.image, o.times, o.height, o.light].map((x) => x === null), new Array(4).fill(o.kind === 0));
        assert.ok(o.kind === 0 || o.light === (v.cover ? 50 : 100));
    });
});

test('what the cards say of ray 3, of the lens and of the screen is so in every setting', () => {
    ALL.forEach((v) => {
        const s = model.state(0, v);
        // In line with the near focal point (or, diverging, with the far one), then parallel.
        const ray = s.rays.find((one) => one.id === 'focal');
        if (ray) {
            near(ray.y - ray.before * s.f, 0, 1e-6);
            near(ray.after, 0, 1e-9);
        }
        // Thicker in the middle bends toward the axis, thinner away from it.
        s.rays.filter((one) => Math.abs(one.y) > 1e-9).forEach((one) =>
            assert.equal(Math.sign(one.after - one.before), v.lens ? Math.sign(one.y) : -Math.sign(one.y)));
        // The screen is at the image, if there is a real one on the bench.
        if (!v.lens && s.at !== null && s.at >= 5 && s.at <= 60) {
            near(s.screen, s.at, 1e-9);
        }
    });
});

test('a large image is whole, and as much dimmer as it is farther away', () => {
    const list = Array.from({length: 201}, (_, i) => (i - 100) * 0.06);
    [20, 17, 15, 13, 12.5].forEach((distance) => {
        const v = Object.assign({}, start, {walk: 0, distance});
        const s = model.state(0, v);
        const all = light(v, list);
        // Along the shaft, from the axis to the tip: no dark place, and all equally bright: (20 / its distance) squared.
        list.forEach((y, i) => {
            if (y < -0.15 && y > s.height + 0.15) {
                const here = all[i * list.length + 100];
                near(here, (20 / s.at) ** 2, 1e-6, `${distance} ${y}`);
            }
        });
    });
    // As much light in all as the lens takes in, however large the image: one over the arrow's distance squared.
    const sum = (distance) => light(Object.assign({}, start, {walk: 0, distance}), list).reduce((a, b) => a + b, 0) * distance ** 2;
    near(sum(13) / sum(15), 1, 0.05);
});

test('ray 4 lies on no other ray at any named moment, and is one of those that pass', () => {
    [8, 10, 12.5, 15].forEach((focal) => ['far', 'same', 'nearer', 'focus', 'inside'].forEach((id) => {
        const {rays: list} = at(id, {focal, cover: 1});
        const four = list.find((ray) => ray.id === 'lower');
        assert.ok(four.through);
        list.filter((ray) => ray !== four).forEach((ray) => assert.ok(Math.abs(ray.y - four.y) > 0.2, `${focal} ${id} ${ray.id}`));
    }));
});

test('with a converging lens and no real image on the bench the screen goes to its end; with a diverging one it stays', () => {
    ALL.forEach((v) => {
        const s = model.state(0, v);
        if (v.lens) {
            assert.equal(s.screen, v.screen);
        } else if (s.at === null || s.at < 0 || s.at > 60) {
            assert.equal(s.screen, 60);
        }
    });
});
