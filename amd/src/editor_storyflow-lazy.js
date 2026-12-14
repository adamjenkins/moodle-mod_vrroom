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
 * The story as a flow (the room editor's Story tab, DESIGN-story-editor.md): pure functions from the editor document
 * (vrroom-editdoc/1) to the things of the story and how they lead to each other, for the flow diagram, its list
 * equivalent and Node tests. No Moodle imports.
 *
 * Nodes: the room clock's times, the people, the tasks (objectives), the house rules, the rules and the screens, each
 * {kind, id, label, column}. Edges {from, to, why}: what a thing needs, read from the story itself:
 * - a conversation ending completes a task (interact target), a task comes after another (unlock.after);
 * - a rule runs when a task is done or a time comes, and unlocks, shows or hides things;
 * - a person's opening line, a house rule's from/until and a screen's rows hold by conditions, whose atoms (endings,
 *   tasks, times, house rules) are the things they need.
 *
 * @module     mod_vrroom/editor_storyflow-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The columns of the flow, left to right. */
export const COLUMNS = Object.freeze(['time', 'person', 'objective', 'houserule', 'rule', 'screen']);

/** The logic keys of a condition (conditions.php LOGIC). */
const LOGIC = ['not', 'all', 'any'];

/**
 * The atoms of a condition, in order, each {key, value} ({time} keeps its is).
 *
 * @param {*} condition A condition (conditions.php), or a list of them (a house rule's from/until).
 * @returns {Object[]}
 */
export const atomsOf = (condition) => {
    if (Array.isArray(condition)) {
        return condition.flatMap(atomsOf);
    }
    if (!condition || typeof condition !== 'object') {
        return [];
    }
    if (Object.prototype.hasOwnProperty.call(condition, 'time')) {
        return [{key: 'time', value: condition.time, is: condition.is}];
    }
    const key = Object.keys(condition)[0];
    if (LOGIC.includes(key)) {
        return atomsOf(condition[key]);
    }
    return key === undefined ? [] : [{key: key, value: condition[key]}];
};

/**
 * The scene a flow is drawn for: the one named, else the first that has people, house rules, a clock or screens, else
 * the first.
 *
 * @param {Object} doc The editor document.
 * @param {string|null} sceneid The room being edited.
 * @returns {Object|null}
 */
export const storySceneOf = (doc, sceneid = null) => {
    const scenes = Array.isArray(doc.scenes) ? doc.scenes : [];
    const named = scenes.find((s) => s && s.id === sceneid);
    if (named) {
        return named;
    }
    const busy = (s) => s && ((s.characters || []).length || (s.houserules || []).length || s.clock || s.screens);
    return scenes.find(busy) || scenes[0] || null;
};

/**
 * The person an ending belongs to: the character whose id, with a dash, starts the ending's id (the longest such).
 *
 * @param {Object[]} characters The scene's characters.
 * @param {string} ending An ending id ('<character id>-<Ending>').
 * @returns {Object|null} {person, name}: the character, and the ending's name in words
 */
export const endingOf = (characters, ending) => {
    if (typeof ending !== 'string') {
        return null;
    }
    let best = null;
    (characters || []).forEach((c) => {
        if (c && typeof c.id === 'string' && ending.startsWith(c.id + '-') && (!best || c.id.length > best.id.length)) {
            best = c;
        }
    });
    if (!best) {
        return null;
    }
    return {person: best, name: ending.slice(best.id.length + 1).replace(/_/g, ' ')};
};

/**
 * Names of the story's things, for words and links.
 *
 * @param {Object} doc The editor document.
 * @param {Object|null} scene The story's scene.
 * @returns {Object} {person: Map, objective: Map, houserule: Map, rule: Map, time: Map, screen: Map, zone: Map}
 */
export const namesOf = (doc, scene) => {
    const map = (list, label) => new Map((list || []).filter((x) => x && x.id).map((x) => [x.id, label(x)]));
    const graph = doc.graph || {};
    const clock = scene && scene.clock && scene.clock.times ? scene.clock.times : {};
    return {
        person: map(scene ? scene.characters : [], (c) => c.name || c.id),
        objective: map(graph.objectives, (o) => o.title || o.id),
        houserule: map(scene ? scene.houserules : [], (r) => r.name || r.id),
        rule: map(graph.rules, (r) => r.id),
        zone: map(scene ? scene.zones : [], (z) => z.name || z.id),
        time: new Map(Object.keys(clock).map((t) => [t, t])),
        screen: new Map(Object.keys((scene && scene.screens) || {}).map((s) => [s, s])),
    };
};

/**
 * A condition in words.
 *
 * @param {*} condition A condition, or a list of them (all must hold).
 * @param {Object} names namesOf()
 * @param {Object[]} characters The scene's characters (for endings).
 * @param {Function} t (key, params) → string: the words (lang strings storycond*).
 * @returns {string}
 */
export const describeCondition = (condition, names, characters, t) => {
    if (Array.isArray(condition)) {
        return condition.map((c) => describeCondition(c, names, characters, t)).join(t('storycondand'));
    }
    if (!condition || typeof condition !== 'object') {
        return '';
    }
    if (Object.prototype.hasOwnProperty.call(condition, 'time')) {
        return t(condition.is === 'before' ? 'storycondbefore' : 'storycondafter', {time: condition.time});
    }
    const key = Object.keys(condition)[0];
    const value = condition[key];
    const inner = (list, joiner) => '(' + (list || []).map((c) => describeCondition(c, names, characters, t))
        .join(t(joiner)) + ')';
    if (key === 'not') {
        return t('storycondnot', {c: describeCondition(value, names, characters, t)});
    }
    if (key === 'all' || key === 'any') {
        return inner(value, key === 'all' ? 'storycondand' : 'storycondor');
    }
    return describeAtom(key, value, names, characters, t);
};

/**
 * One condition atom in words.
 *
 * @param {string} key The atom's key.
 * @param {*} value Its value.
 * @param {Object} names namesOf()
 * @param {Object[]} characters The scene's characters.
 * @param {Function} t (key, params) → string
 * @returns {string}
 */
const describeAtom = (key, value, names, characters, t) => {
    switch (key) {
        case 'ending': {
            const ending = endingOf(characters, value);
            return ending ? t('storycondending', {ending: ending.name, person: ending.person.name || ending.person.id})
                : t('storycondending', {ending: String(value), person: ''});
        }
        case 'objective':
            return t('storycondobjective', {task: names.objective.get(value) || String(value)});
        case 'rule':
            return t('storycondrule', {rule: names.houserule.get(value) || String(value)});
        case 'activity':
            return t('storycondactivity', {activity: String(value)});
        case 'object':
            return t('storycondobject', {thing: String(value)});
        case 'cleared':
            return t('storycondcleared', {place: String(value)});
        default:
            return String(key);
    }
};

/**
 * The node a condition atom points at, or null (an activity, a thing, a role-play place are not drawn).
 *
 * @param {Object} atom {key, value}
 * @param {Object[]} characters The scene's characters.
 * @returns {Object|null} {kind, id}
 */
const nodeOfAtom = (atom, characters) => {
    switch (atom.key) {
        case 'ending': {
            const ending = endingOf(characters, atom.value);
            return ending ? {kind: 'person', id: ending.person.id} : null;
        }
        case 'objective':
            return {kind: 'objective', id: atom.value};
        case 'time':
            return {kind: 'time', id: atom.value};
        case 'rule':
            return {kind: 'houserule', id: atom.value};
        default:
            return null;
    }
};

/**
 * The story's flow.
 *
 * @param {Object} doc The editor document.
 * @param {string|null} sceneid The room being edited (else the room with the story).
 * @returns {Object} {scene, nodes: [{kind, id, label, column}], edges: [{from: {kind, id}, to: {kind, id}, why}]}
 *     why: completes (an ending completes a task), after (a task after another), opens (a person's opening needs
 *     it), from / until (a house rule), when (a rule's trigger), does (a rule's action on a task), shows (a screen
 *     row needs it)
 */
export const storyFlow = (doc, sceneid = null) => {
    const scene = storySceneOf(doc, sceneid);
    const graph = doc.graph || {};
    const characters = scene && Array.isArray(scene.characters) ? scene.characters : [];
    const objectives = Array.isArray(graph.objectives) ? graph.objectives : [];
    const rules = Array.isArray(graph.rules) ? graph.rules : [];
    const houserules = scene && Array.isArray(scene.houserules) ? scene.houserules : [];
    const clock = scene && scene.clock && scene.clock.times ? scene.clock.times : {};
    const screens = scene && scene.screens && typeof scene.screens === 'object' ? scene.screens : {};
    const nodes = [];
    const edges = [];
    const add = (kind, id, label) => nodes.push({kind: kind, id: id, label: label, column: COLUMNS.indexOf(kind)});
    const has = (ref) => nodes.some((n) => n.kind === ref.kind && n.id === ref.id);
    const link = (from, to, why) => {
        if (from && to && has(from) && has(to) && !edges.some((e) => e.from.kind === from.kind && e.from.id === from.id
            && e.to.kind === to.kind && e.to.id === to.id && e.why === why)) {
            edges.push({from: from, to: to, why: why});
        }
    };

    Object.keys(clock).sort((a, b) => Number(clock[a]) - Number(clock[b])).forEach((name) => add('time', name, name));
    characters.forEach((c) => add('person', c.id, c.name || c.id));
    objectives.forEach((o) => add('objective', o.id, o.title || o.id));
    houserules.forEach((r) => add('houserule', r.id, r.name || r.id));
    rules.forEach((r) => add('rule', r.id, r.id));
    Object.keys(screens).forEach((name) => add('screen', name, name));

    objectives.forEach((o) => {
        const to = {kind: 'objective', id: o.id};
        if (o.type === 'interact') {
            const ending = endingOf(characters, o.target);
            if (ending) {
                link({kind: 'person', id: ending.person.id}, to, 'completes');
            }
        }
        const after = o.unlock && Array.isArray(o.unlock.after) ? o.unlock.after : [];
        after.forEach((id) => link({kind: 'objective', id: id}, to, 'after'));
    });
    characters.forEach((c) => {
        const start = c.dialogue && Array.isArray(c.dialogue.start) ? c.dialogue.start : [];
        start.forEach((entry) => atomsOf(entry && entry.when).forEach((atom) =>
            link(nodeOfAtom(atom, characters), {kind: 'person', id: c.id}, 'opens')));
    });
    houserules.forEach((r) => {
        const to = {kind: 'houserule', id: r.id};
        atomsOf(r.from || []).forEach((atom) => link(nodeOfAtom(atom, characters), to, 'from'));
        atomsOf(r.until || []).forEach((atom) => link(nodeOfAtom(atom, characters), to, 'until'));
    });
    rules.forEach((r) => {
        const to = {kind: 'rule', id: r.id};
        const on = r.on || {};
        if (on.on === 'objective_completed' || on.on === 'objective_unlocked') {
            link({kind: 'objective', id: on.objective}, to, 'when');
        } else if (on.on === 'time_reached') {
            link({kind: 'time', id: on.time}, to, 'when');
        }
        (Array.isArray(r.actions) ? r.actions : []).forEach((action) => {
            if (action && typeof action.target === 'string') {
                link(to, {kind: 'objective', id: action.target}, 'does');
            }
        });
    });
    Object.keys(screens).forEach((name) => {
        (Array.isArray(screens[name]) ? screens[name] : []).forEach((row) => atomsOf(row && row.when).forEach((atom) =>
            link(nodeOfAtom(atom, characters), {kind: 'screen', id: name}, 'shows')));
    });
    return {scene: scene, nodes: nodes, edges: edges};
};

/**
 * What a node needs and what it leads to (the list equivalent of the diagram's arrows).
 *
 * @param {Object} flow storyFlow()
 * @param {Object} node {kind, id}
 * @returns {Object} {needs: edge[], leadsto: edge[]}
 */
export const linksOf = (flow, node) => ({
    needs: flow.edges.filter((e) => e.to.kind === node.kind && e.to.id === node.id),
    leadsto: flow.edges.filter((e) => e.from.kind === node.kind && e.from.id === node.id),
});

/**
 * Where each node's box goes in the diagram: columns left to right (only the columns that have nodes), rows top to
 * bottom in the flow's order.
 *
 * @param {Object} flow storyFlow()
 * @param {Object} size {width, height, gapx, gapy} of a box and the gaps between boxes
 * @returns {Object} {boxes: Map key 'kind:id' → {x, y, node}, width, height, columns: [{kind, x}]}
 */
export const layoutFlow = (flow, size = {width: 180, height: 44, gapx: 60, gapy: 14}) => {
    const used = COLUMNS.filter((kind) => flow.nodes.some((n) => n.kind === kind));
    const boxes = new Map();
    let height = 0;
    const columns = used.map((kind, c) => {
        const x = c * (size.width + size.gapx);
        flow.nodes.filter((n) => n.kind === kind).forEach((node, r) => {
            const y = 40 + r * (size.height + size.gapy);
            boxes.set(node.kind + ':' + node.id, {x: x, y: y, node: node});
            height = Math.max(height, y + size.height);
        });
        return {kind: kind, x: x};
    });
    return {boxes: boxes, width: Math.max(0, used.length * (size.width + size.gapx) - size.gapx), height: height + 10,
        columns: columns};
};
