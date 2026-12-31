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

/** The id of the box that stands for the people with no conversation to speak of. */
export const BACKGROUND = '*background';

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
 * @returns {Object} {person: Map, objective: Map, houserule: Map, rule: Map, time: Map, screen: Map, zone: Map,
 *     shuffle: Map, card: Map ('order.card' → its task)}
 */
export const namesOf = (doc, scene) => {
    const map = (list, label) => new Map((list || []).filter((x) => x && x.id).map((x) => [x.id, label(x)]));
    const graph = doc.graph || {};
    const clock = scene && scene.clock && scene.clock.times ? scene.clock.times : {};
    const tasks = map(graph.objectives, (o) => o.title || o.id);
    return {
        shuffle: map(graph.shuffles, (s) => s.name || s.id),
        card: new Map((graph.shuffles || []).flatMap((s) => (s.cards || [])
            .map((c) => [`${s.id}.${c.id}`, tasks.get(c.task) || c.id]))),
        person: map(scene ? scene.characters : [], (c) => c.name || c.id),
        objective: tasks,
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
    if (Object.prototype.hasOwnProperty.call(condition, 'round')) {
        return t(condition.is === 'only' ? 'storycondround_only' : 'storycondround_from', {round: condition.round});
    }
    if (Object.prototype.hasOwnProperty.call(condition, 'shuffle')) {
        const is = condition.place === undefined ? condition.is : 'place';
        return t(`storycondcard_${is}`, {
            shuffle: names.shuffle.get(condition.shuffle) || condition.shuffle,
            card: names.card.get(`${condition.shuffle}.${condition.card}`) || condition.card,
            place: condition.place,
        });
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
 * A group task's people (DESIGN-shared-state stage 4): a together task's (its people, else as many as its things, at
 * least 2), or the most a carry task's things take to lift.
 *
 * @param {Object} o The task.
 * @param {Map} needs thing id → people it takes to carry (more than 1)
 * @returns {Object|null} {together: n} or {heavy: n}, or null for an everyday task
 */
export const groupOf = (o, needs) => {
    if (!o || typeof o !== 'object') {
        return null;
    }
    if (o.type === 'together') {
        const objects = Array.isArray(o.objects) ? o.objects.length : 0;
        return {together: Number.isInteger(o.people) ? o.people : Math.max(2, objects)};
    }
    if (o.type === 'collect' && Array.isArray(o.targets)) {
        const most = Math.max(0, ...o.targets.map((t) => needs.get(String(t).split('#')[0]) || 0));
        return most > 1 ? {heavy: most} : null;
    }
    return null;
};

/**
 * The word for what an action does (storydo_*): people who are moved, or come and go on foot, have words of their own.
 *
 * @param {Object} action
 * @returns {string}
 */
const actionWord = (action) => {
    if (action.do === 'teleport' && action.character) {
        if (action.target === '@visitor') {
            return 'joinperson';
        }
        return action.walk === true ? 'walkperson' : 'moveperson';
    }
    const onfoot = {hide: 'leaveperson', show: 'comeperson'}[action.do];
    return onfoot && action.by ? onfoot : action.do;
};

/**
 * The story's flow.
 *
 * @param {Object} doc The editor document.
 * @param {string|null} sceneid The room being edited (else the room with the story).
 * Nodes may also carry: tag 'optional' (a task not required; "Optional:" is taken off its label), detail (a second
 * line telling apart people of the same name: how their conversation opens), on and actions (a rule's trigger and
 * what it does, for words), members (the background box: people with at most one line, no replies and no links),
 * group (a group task: {together: people} or {heavy: people}, DESIGN-shared-state stage 4).
 *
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
    // The people each thing takes to carry (physics.needs), for the group tasks' words.
    const needs = new Map();
    (Array.isArray(doc.scenes) ? doc.scenes : []).forEach((s) => (s && Array.isArray(s.interactables) ? s.interactables : [])
        .forEach((t) => {
            if (t && t.physics && Number.isInteger(t.physics.needs) && t.physics.needs > 1) {
                needs.set(String(t.id), t.physics.needs);
            }
        }));
    objectives.forEach((o) => {
        add('objective', o.id, o.title || o.id);
        const group = groupOf(o, needs);
        if (group) {
            nodes[nodes.length - 1].group = group;
        }
        if (o.required === false) {
            const node = nodes[nodes.length - 1];
            node.tag = 'optional';
            node.label = node.label.replace(/^\s*optional\s*[:\-–—]\s*/i, '') || node.label;
        }
    });
    houserules.forEach((r) => add('houserule', r.id, r.name || r.id));
    rules.forEach((r) => {
        add('rule', r.id, r.id);
        const node = nodes[nodes.length - 1];
        node.on = r.on && typeof r.on === 'object' ? r.on : {};
        node.actions = (Array.isArray(r.actions) ? r.actions : []).filter((a) => a && a.do)
            .map(actionWord);
    });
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
            [on.objective].concat(on.on === 'objective_completed' && Array.isArray(on.and) ? on.and : [])
                .forEach((id) => link({kind: 'objective', id: id}, to, 'when'));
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
    groupBackground(characters, nodes, edges);
    return {scene: scene, nodes: nodes, edges: edges};
};

/**
 * Put the people with no conversation to speak of (at most one line, no replies, no link to anything) in one box, and
 * tell apart people left with the same name by how their conversation opens.
 *
 * @param {Object[]} characters The scene's characters.
 * @param {Object[]} nodes The flow's nodes (changed).
 * @param {Object[]} edges The flow's edges.
 */
const groupBackground = (characters, nodes, edges) => {
    const linked = (id) => edges.some((e) => (e.from.kind === 'person' && e.from.id === id)
        || (e.to.kind === 'person' && e.to.id === id));
    const linesOf = (c) => Object.values((c.dialogue && c.dialogue.lines) || {});
    const quiet = characters.filter((c) => {
        const lines = linesOf(c);
        return lines.length <= 1 && !lines.some((l) => l && Array.isArray(l.replies) && l.replies.length)
            && !linked(c.id);
    });
    if (quiet.length > 1) {
        const ids = new Set(quiet.map((c) => c.id));
        const first = nodes.findIndex((n) => n.kind === 'person' && ids.has(n.id));
        const box = {kind: 'person', id: BACKGROUND, label: '', column: COLUMNS.indexOf('person'),
            members: quiet.map((c) => ({id: c.id, name: c.name || c.id}))};
        const kept = nodes.filter((n) => !(n.kind === 'person' && ids.has(n.id)));
        kept.splice(Math.min(first, kept.length), 0, box);
        nodes.splice(0, nodes.length, ...kept);
    }
    const people = nodes.filter((n) => n.kind === 'person' && n.id !== BACKGROUND);
    people.forEach((node) => {
        if (people.filter((n) => n.label === node.label).length < 2) {
            return;
        }
        const c = characters.find((x) => x.id === node.id) || {};
        const lines = (c.dialogue && c.dialogue.lines) || {};
        let start = c.dialogue ? c.dialogue.start : null;
        if (Array.isArray(start)) {
            const last = start[start.length - 1];
            start = last ? last.line : null;
        }
        const text = (lines[start] || linesOf(c)[0] || {}).text;
        node.detail = typeof text === 'string' && text ? '“' + text + '”' : node.id;
    });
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
export const layoutFlow = (flow, size = {width: 170, height: 46, gapx: 40, gapy: 12}) => {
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

/**
 * A screen's name in words, from its id: underscores as spaces, digits apart from a word ('gate7' → 'Gate 7'), a short
 * code with digits in capitals ('vr214' → 'VR214'), the first letter capital.
 *
 * @param {string} id The screen's name in the scene ('board_vr214_time').
 * @returns {string} 'Board VR214 time'
 */
export const screenName = (id) => {
    const words = String(id).split(/[_\s-]+/).filter(Boolean).flatMap((w) => {
        if (/^[a-z]{1,3}\d+$/i.test(w)) {
            return [w.toUpperCase()];
        }
        return w.replace(/([a-z])(\d)/gi, '$1 $2').split(' ');
    });
    const text = words.join(' ');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : String(id);
};

/** The rule actions that have words of their own (graph_validator ACTIONS); others are said by their name. */
const ACTION_WORDS = ['show', 'hide', 'unlock', 'finish', 'teleport', 'play_media', 'open_question', 'meter_add',
    'meter_set', 'meter_decay', 'fail_attempt', 'remove_object', 'scale', 'light', 'say', 'sound', 'end_attempt', 'weather',
    'moveperson', 'turn', 'move', 'ride', 'strike', 'draw', 'dark', 'start_again',
    'show_item', 'walkperson', 'leaveperson', 'comeperson', 'joinperson'];

/**
 * What a box says: its name, and a second line where one helps (how a rule starts and what it does, the people in the
 * background box, how one of two people of the same name opens).
 *
 * @param {Object} node A node of storyFlow().
 * @param {Object} names namesOf()
 * @param {Function} t (key, params) → string (lang strings storyrule*, storydo_*, storybackground*)
 * @returns {Object} {label, sub: string ('' when none), title: the whole of it in one line}
 */
export const nodeWords = (node, names, t) => { // eslint-disable-line complexity
    let label = String(node.label);
    let sub = node.detail || '';
    if (node.kind === 'rule') {
        const on = node.on || {};
        const taskname = (id) => (names.objective.get(id) || id);
        switch (on.on) {
            case 'time_reached':
                label = t('storyruleat', {time: on.time});
                break;
            case 'objective_completed':
                label = t('storyruledone', {task: [on.objective].concat(Array.isArray(on.and) ? on.and : []).map(taskname)
                    .join(' + ')});
                break;
            case 'objective_unlocked':
                label = t('storyruleunlocked', {task: taskname(on.objective)});
                break;
            case 'start':
                label = t('storyrulestart');
                break;
            case 'all_required_completed':
                label = t('storyruleallrequired');
                break;
            case 'card_done':
                label = t('storyrulecard', {shuffle: names.shuffle.get(on.shuffle) || on.shuffle});
                break;
            case 'together':
                label = t('storyruletogether', {people: groupOf(Object.assign({type: 'together'}, on), new Map()).together});
                break;
            default:
                label = t('storyruleother', {on: String(on.on || '').replace(/_/g, ' '), id: node.id});
        }
        sub = (node.actions || []).map((a) => (ACTION_WORDS.includes(a) ? t('storydo_' + a) : a.replace(/_/g, ' ')))
            .join(', ');
    } else if (node.kind === 'objective' && node.group) {
        sub = node.group.together ? t('storytasktogether', {people: node.group.together})
            : t('storytaskheavy', {people: node.group.heavy});
    } else if (node.kind === 'screen') {
        label = screenName(node.id);
    } else if (node.id === BACKGROUND && node.kind === 'person') {
        label = t('storybackground', {count: (node.members || []).length});
        sub = (node.members || []).map((m) => m.name).filter((n, i, all) => all.indexOf(n) === i).join(', ');
    }
    return {label: label, sub: sub, title: sub ? label + ' — ' + sub : label};
};

/**
 * A text cut to a number of characters, ending in … when cut.
 *
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export const clip = (text, max) => {
    const s = String(text);
    return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
};

/**
 * A label in at most two lines of about max characters, broken at a space, the second ending in … when cut.
 *
 * @param {string} text
 * @param {number} max Characters a line.
 * @returns {string[]} one or two lines
 */
export const wrapLabel = (text, max = 24) => {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [''];
    words.forEach((word) => {
        const line = lines[lines.length - 1];
        if (!line || (line + ' ' + word).length <= max || lines.length === 2) {
            lines[lines.length - 1] = line ? line + ' ' + word : word;
        } else {
            lines.push(word);
        }
    });
    return lines.map((line) => (line.length > max ? line.slice(0, max - 1) + '…' : line));
};
