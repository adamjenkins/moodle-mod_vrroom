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
 * The room editor's rides along a line (an item's line; vrroomruntime_builtin/lineride): the points of the way, the stops where
 * one gets on and off, and the barrier at each stop, which the editor makes itself so that nobody walks off a pier while the
 * boat is away. Also the way as the 3D view draws it.
 *
 * @module     mod_vrroom/editor_lines-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Limits as room_lines has them. */
export const LINES = Object.freeze({points: 64, stops: 12, slowest: 0.1, fastest: 5, furthest: 1000, seat: 20, name: 80});

/** @var {string[]} The strings of the fields. */
export const LINE_STRINGS = ['editorride', 'editorride_help', 'editorrideadd', 'editorrideaddpick', 'editorridebarrier',
    'editorridefaces', 'editorridegate', 'editorridegoes', 'editorridegoes_back', 'editorridegoes_once', 'editorridegoes_round',
    'editorrideoff', 'editorrideon', 'editorridepick', 'editorridepoint', 'editorrideremove', 'editorrideseat', 'editorridespeed',
    'editorridestarts', 'editorridestarts_always', 'editorridestarts_on', 'editorridestarts_rule', 'editorridestop',
    'editorridestopname'];

/** What an own name of a point's fields is made with. */
const AXES = ['editorpositionx', 'editorpositiony', 'editorpositionz'];

/** A barrier: across the way off, so big (m). */
const BARRIER = Object.freeze({size: [1.6, 1, 0.1], color: '#8b5a2b'});

/** How far from its stop one gets off (m), until the teacher says where; the barrier stands so far along that way. */
const OFF = 2;
const ALONG = 0.6;

const WAYS = ['back', 'round', 'once'];
const STARTS = ['on', 'rule', 'always'];

const round2 = (v) => Math.round(v * 100) / 100 + 0;
const list = (value) => (Array.isArray(value) ? value : []);
const isPlace = (value) => Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(Number(v)));

/**
 * Whether a thing goes along a line.
 *
 * @param {Object} object
 * @returns {boolean}
 */
export const hasLine = (object) => !!object && object.kind === 'model' && !!object.line && list(object.line.points).length > 1
    && object.line.points.every(isPlace);

const stopAt = (line, at) => list(line.stops).find((stop) => stop.at === at) || null;

/**
 * Whether a point is a stop whatever the teacher says: the ends of a line, and the start of a loop.
 *
 * @param {Object} line
 * @param {number} at The point.
 * @returns {boolean}
 */
export const isEnd = (line, at) => at === 0 || (line.goes !== 'round' && at === line.points.length - 1);

/**
 * Where one gets off at a point, until the teacher says where: straight on at the ends of a line, beside it on its way.
 *
 * @param {Object} line
 * @param {number} at The point.
 * @returns {number[]}
 */
export const besideWay = (line, at) => {
    const {points} = line;
    const here = points[at];
    const other = points[at > 0 ? at - 1 : 1];
    let way = [here[0] - other[0], here[2] - other[2]];
    if (!isEnd(line, at) || line.goes === 'round') {
        way = [-way[1], way[0]];
    }
    const length = Math.hypot(...way);
    // Straight up or down (a lift): to the front.
    const [x, z] = length > 0.01 ? way.map((v) => v / length) : [0, 1];
    return [round2(here[0] + x * OFF), here[1], round2(here[2] + z * OFF)];
};

const gateOf = (scene, stop) => list(scene.props).find((prop) => prop && stop.gate && prop.id === stop.gate) || null;

// A barrier stands across the way from the ride to where one gets off.
const putGate = (line, stop, gate) => {
    const from = line.points[stop.at];
    const to = isPlace(stop.off) ? stop.off : besideWay(line, stop.at);
    gate.position = [round2(from[0] + (to[0] - from[0]) * ALONG), round2(to[1] + gate.size[1] / 2),
        round2(from[2] + (to[2] - from[2]) * ALONG)];
    gate.rotation = [0, Math.round(Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI), 0];
};

const addGate = (scene, line, stop, tools) => {
    const gate = {id: tools.newId('p'), name: tools.barrier, shape: 'box', position: [0, 0, 0], rotation: [0, 0, 0],
        size: BARRIER.size.slice(), color: BARRIER.color};
    putGate(line, stop, gate);
    scene.props = list(scene.props).concat([gate]);
    stop.gate = gate.id;
};

const dropGate = (scene, stop) => {
    if (gateOf(scene, stop)) {
        scene.props = scene.props.filter((prop) => prop.id !== stop.gate);
    }
    delete stop.gate;
};

const addStop = (scene, line, at, tools) => {
    const stops = list(line.stops);
    if (stops.length >= LINES.stops || stopAt(line, at)) {
        return;
    }
    const taken = new Set(stops.map((stop) => stop.id));
    let n = 1;
    while (taken.has(`stop-${n}`)) {
        n++;
    }
    const stop = {id: `stop-${n}`, at: at, off: besideWay(line, at)};
    line.stops = stops.concat([stop]).sort((a, b) => a.at - b.at);
    addGate(scene, line, stop, tools);
};

const dropStop = (scene, line, at) => {
    const stop = stopAt(line, at);
    if (stop) {
        dropGate(scene, stop);
        line.stops = line.stops.filter((one) => one !== stop);
    }
};

const addEnds = (scene, line, tools) => line.points.forEach((point, at) => {
    if (isEnd(line, at)) {
        addStop(scene, line, at, tools);
    }
});

const shift = (place, by) => place.map((v, i) => round2(Number(v) + by[i]));

// A stop and its barrier go where its point goes.
const moveStop = (scene, line, at, by) => {
    const stop = stopAt(line, at);
    if (stop) {
        const gate = gateOf(scene, stop);
        if (isPlace(stop.off)) {
            stop.off = shift(stop.off, by);
        }
        if (gate) {
            gate.position = shift(gate.position, by);
        }
    }
};

const movePoint = (scene, object, at, to) => {
    const {line} = object;
    const by = to.map((v, i) => Number(v) - Number(line.points[at][i]));
    line.points[at] = to.map(round2);
    moveStop(scene, line, at, by);
    object.position = line.points[0].slice();
};

// A new last point: where it is said, else as far on as the last stretch goes.
const addPoint = (scene, object, at, tools) => {
    const {line} = object;
    const {points} = line;
    if (points.length >= LINES.points) {
        return false;
    }
    const [before, last] = points.slice(-2);
    points.push(at ? at.map(round2) : last.map((v, i) => round2(v + (v - before[i]))));
    if (Array.isArray(line.speeds) && line.speeds.length === points.length - 1) {
        line.speeds.push(null);
    }
    addEnds(scene, line, tools);
    return true;
};

const removePoint = (scene, object, at, tools) => {
    const {line} = object;
    if (line.points.length < 3 || !line.points[at]) {
        return false;
    }
    dropStop(scene, line, at);
    line.points.splice(at, 1);
    if (Array.isArray(line.speeds)) {
        line.speeds.splice(at, 1);
    }
    list(line.stops).filter((stop) => stop.at > at).forEach((stop) => {
        stop.at--;
    });
    object.position = line.points[0].slice();
    addEnds(scene, line, tools);
    return true;
};

const start = (scene, object, tools) => {
    const at = isPlace(object.position) ? object.position.map(Number) : [0, 0, 0];
    object.line = {points: [at, [at[0], at[1], round2(at[2] - 6)]], stops: [], speed: 2, goes: 'back', starts: 'on', faces: true};
    delete object.physics;
    addEnds(scene, object.line, tools);
    return true;
};

const inLimits = (raw, least, most) => String(raw).trim() !== '' && Number(raw) >= least && Number(raw) <= most;

/**
 * Change one thing of a ride.
 *
 * @param {Object} scene The room (changed).
 * @param {Object} object The thing (changed).
 * @param {string} path on | speed | goes | starts | faces | seat | points.<n>.<axis> | place.<n> (raw: [x, y, z]) | stop.<n> |
 *     name.<n> | gate.<n> | off.<n> (raw: [x, y, z]) | add (raw: [x, y, z] or nothing) | remove.<n>
 * @param {*} raw The value.
 * @param {Object} tools {newId(prefix), barrier: a barrier's name}
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyLine = (scene, object, path, raw, tools) => { // eslint-disable-line complexity
    const [key, n, axis] = path.split('.');
    const at = Number(n);
    if (key === 'on') {
        if (raw) {
            return !hasLine(object) && start(scene, object, tools);
        }
        list(object.line && object.line.stops).forEach((stop) => dropGate(scene, stop));
        delete object.line;
        return true;
    }
    const {line} = object;
    if (!hasLine(object)) {
        return false;
    }
    const stop = stopAt(line, at);
    switch (key) {
        case 'speed':
            if (!inLimits(raw, LINES.slowest, LINES.fastest)) {
                return false;
            }
            line.speed = Number(raw);
            return true;
        case 'goes':
        case 'starts':
            if (!(key === 'goes' ? WAYS : STARTS).includes(raw)) {
                return false;
            }
            line[key] = raw;
            if (line.goes === 'once' && line.starts === 'always') {
                // A timetable has no end: the other of the two gives way.
                line[key === 'goes' ? 'starts' : 'goes'] = key === 'goes' ? 'on' : 'back';
            }
            addEnds(scene, line, tools);
            return true;
        case 'faces':
            line.faces = !!raw;
            return true;
        case 'seat': {
            if (!inLimits(raw, 0, LINES.seat)) {
                return false;
            }
            const seat = isPlace(line.seat) ? line.seat : [0, 0, 0];
            line.seat = [seat[0], Number(raw), seat[2]];
            return true;
        }
        case 'points': {
            if (!line.points[at] || !inLimits(raw, -LINES.furthest, LINES.furthest)) {
                return false;
            }
            const to = line.points[at].slice();
            to[Number(axis)] = Number(raw);
            movePoint(scene, object, at, to);
            return true;
        }
        case 'place':
            if (!line.points[at] || !isPlace(raw)) {
                return false;
            }
            movePoint(scene, object, at, raw);
            return true;
        case 'stop':
            if (raw) {
                addStop(scene, line, at, tools);
            } else if (!isEnd(line, at)) {
                dropStop(scene, line, at);
            }
            return true;
        case 'add':
            return addPoint(scene, object, isPlace(raw) ? raw : null, tools);
        case 'remove':
            return removePoint(scene, object, at, tools);
    }
    if (!stop) {
        return false;
    }
    if (key === 'name') {
        stop.name = String(raw).trim().slice(0, LINES.name);
    } else if (key === 'gate') {
        if (raw && !gateOf(scene, stop)) {
            addGate(scene, line, stop, tools);
        } else if (!raw) {
            dropGate(scene, stop);
        }
    } else if (key === 'off' && isPlace(raw)) {
        stop.off = raw.map(round2);
        const gate = gateOf(scene, stop);
        if (gate) {
            putGate(line, stop, gate);
        }
    } else {
        return false;
    }
    return true;
};

/**
 * After any change of the document: a line goes where its thing was moved to, the barriers of a thing that is gone go too, and a
 * copy of a ride gets barriers of its own.
 *
 * @param {Object} before The document before the change.
 * @param {Object} after The document after it (changed).
 * @param {Function} newId (prefix) → a new id
 */
export const settleLines = (before, after, newId) => {
    list(after.scenes).filter(Boolean).forEach((scene) => {
        const old = list(before.scenes).find((one) => one && one.id === scene.id);
        const was = list(old && old.interactables).filter(hasLine);
        const now = list(scene.interactables).filter(hasLine);
        was.filter((object) => !list(scene.interactables).some((one) => one && one.id === object.id))
            .forEach((object) => list(object.line.stops).filter((stop) => !now.some((one) => list(one.line.stops)
                .some((other) => other.gate === stop.gate))).forEach((stop) => dropGate(scene, Object.assign({}, stop))));
        const taken = new Set(was.filter((object) => now.some((one) => one.id === object.id))
            .flatMap((object) => list(object.line.stops).map((stop) => stop.gate)));
        now.forEach((object) => {
            const {line} = object;
            const by = isPlace(object.position) ? object.position.map((v, i) => Number(v) - Number(line.points[0][i])) : [0, 0, 0];
            const isCopy = !was.some((one) => one.id === object.id);
            if (isCopy) {
                list(line.stops).filter((stop) => taken.has(stop.gate) && gateOf(scene, stop)).forEach((stop) => {
                    const gate = Object.assign(JSON.parse(JSON.stringify(gateOf(scene, stop))), {id: newId('p')});
                    scene.props.push(gate);
                    stop.gate = gate.id;
                });
            }
            if (by.some((v) => Math.abs(v) > 0.001)) {
                line.points.forEach((point, at) => {
                    line.points[at] = shift(point, by);
                    moveStop(scene, line, at, by);
                });
                object.position = line.points[0].slice();
            }
        });
    });
};

/**
 * The fields of a thing that may go along a line.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @param {Object} str LINE_STRINGS and the words of the axes.
 * @param {Object} make The inspector's builders {field(id, label, path, type, extra), option(value, label, selected)}
 * @returns {Object[]}
 */
export const lineFields = (scene, object, str, make) => {
    const {field, option} = make;
    const on = hasLine(object);
    const at = (path, label, extra) => field(`line-${path.replace(/\./g, '-')}`, label, `line.${path}`, 'line', extra);
    const fields = [at('on', str.editorrideon, {ischeckbox: true, checked: on, help: str.editorride_help})];
    if (!on) {
        return fields;
    }
    const {line} = object;
    const choice = (key, values, chosen) => at(key, str[`editorride${key}`], {isselect: true,
        options: values.map((value) => option(value, str[`editorride${key}_${value}`], value === chosen))});
    fields.push(
        choice('starts', STARTS, line.starts || 'on'),
        choice('goes', WAYS, line.goes || 'back'),
        at('speed', str.editorridespeed, {isnumber: true, value: String(line.speed || 2), step: '0.1', min: String(LINES.slowest),
            max: String(LINES.fastest)}),
        at('seat', str.editorrideseat, {isnumber: true, value: String(isPlace(line.seat) ? line.seat[1] : 1.2), step: '0.1',
            min: '0', max: String(LINES.seat)}),
        at('faces', str.editorridefaces, {ischeckbox: true, checked: line.faces !== false}));
    const button = (name, label, pick = false) => ({name: name, label: label, pick: pick});
    fields.push(at('more', str.editorride, {isheading: true, buttons: (line.points.length < LINES.points
        ? [button('add', str.editorrideadd), button('add', str.editorrideaddpick, true)] : [])
        .map((one) => Object.assign(one, {title: one.label}))}));
    line.points.forEach((point, i) => {
        const name = str.editorridepoint.replace('{$a}', String(i + 1));
        const own = (label) => `${name}: ${label}`;
        const stop = stopAt(line, i);
        fields.push(at(`point.${i}`, name, {isheading: true, buttons: [button(`place.${i}`, str.editorridepick, true)]
            .concat(stop ? [button(`off.${i}`, str.editorrideoff, true)] : [])
            .concat(line.points.length > 2 ? [button(`remove.${i}`, str.editorrideremove)] : [])
            .map((one) => Object.assign(one, {title: own(one.label)}))}));
        AXES.forEach((key, axis) => fields.push(at(`points.${i}.${axis}`, own(str[key]), {isnumber: true,
            value: String(point[axis]), step: '0.1', min: String(-LINES.furthest), max: String(LINES.furthest)})));
        if (!isEnd(line, i) || !stop) {
            fields.push(at(`stop.${i}`, own(str.editorridestop), {ischeckbox: true, checked: !!stop}));
        }
        if (stop) {
            fields.push(at(`name.${i}`, own(str.editorridestopname), {istext: true, value: stop.name || '',
                maxlength: String(LINES.name)}),
            at(`gate.${i}`, own(str.editorridegate), {ischeckbox: true, checked: !!stop.gate}));
        }
    });
    return fields;
};

/**
 * The ways of the rides as the 3D view draws them: the line, a dot for each point (a bigger one for a stop), and where one gets
 * off.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object} {group, sync(scene or null), dispose()}
 */
export const createLinesLayer = (THREE) => {
    const group = new THREE.Group();
    group.name = 'vrroom-editor-lines';
    const dot = new THREE.SphereGeometry(0.09, 12, 8);
    const material = new THREE.MeshBasicMaterial({color: '#2f9e8f'});
    const linematerial = new THREE.LineBasicMaterial({color: '#2f9e8f'});
    let drawn = '';
    const clear = () => {
        group.children.filter((one) => one.isLine).forEach((one) => one.geometry.dispose());
        group.clear();
    };
    const lineThrough = (places) => group.add(new THREE.Line(new THREE.BufferGeometry()
        .setFromPoints(places.map((place) => new THREE.Vector3(...place))), linematerial));
    return {
        group: group,
        sync(scene) {
            const lines = list(scene && scene.interactables).filter(hasLine).map((object) => object.line);
            const key = JSON.stringify(lines);
            if (key === drawn) {
                return;
            }
            drawn = key;
            clear();
            lines.forEach((line) => {
                lineThrough(line.goes === 'round' ? line.points.concat([line.points[0]]) : line.points);
                line.points.forEach((point, at) => {
                    const stop = stopAt(line, at);
                    const mark = new THREE.Mesh(dot, material);
                    mark.position.set(...point);
                    mark.scale.setScalar(stop ? 2 : 1);
                    group.add(mark);
                    if (stop && isPlace(stop.off)) {
                        lineThrough([point, stop.off]);
                    }
                });
            });
        },
        dispose() {
            clear();
            dot.dispose();
            material.dispose();
            linematerial.dispose();
        },
    };
};
