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
 * The room editor's Story tab (DESIGN-story-editor.md): the activity's whole story as a flow, drawn as a diagram and
 * said as lists (its accessible equivalent: the same things and links, in order, every one reachable by keyboard),
 * the problems the story checker finds, each shown by its item, and the section editors (stage 1: the room clock).
 *
 * Extension points for the other features: problemsFor(kind, id) (the checker's problems by item), setProblems()
 * (editor_save's problems), registerPreview({label, open(document, from)}) (the teacher preview).
 *
 * @module     mod_vrroom/editor_story-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';
import {getStrings} from 'core/str';
import {COLUMNS, describeCondition, layoutFlow, linksOf, namesOf, storyFlow} from 'mod_vrroom/editor_storyflow-lazy';
import {draw as drawClock} from 'mod_vrroom/editor_clock-lazy';

/** The words the tab uses (mod_vrroom strings). */
const KEYS = ['storyactions', 'storyafterall', 'storyatomactivity', 'storyatomcleared', 'storyatomending',
    'storyatomobject', 'storyatomobjective', 'storyatomrule', 'storyatomtime', 'storyclock', 'storyclockadd',
    'storyclockbadname', 'storyclockdeadline', 'storyclockintro', 'storyclockminutes', 'storyclockname',
    'storyclocknewname', 'storyclockremove', 'storyclockrename', 'storyclockset', 'storyclockused', 'storycolhouserule',
    'storycolobjective', 'storycolperson', 'storycolrule', 'storycolscreen', 'storycoltime', 'storycondactivity',
    'storycondafter', 'storycondand', 'storycondbefore', 'storycondcleared', 'storycondending', 'storycondnot',
    'storycondobject', 'storycondobjective', 'storycondor', 'storycondrule', 'storydiagram', 'storydiagramhelp',
    'storyedit', 'storyempty', 'storyfrom', 'storyintro', 'storylist', 'storyleadsto', 'storyneeds', 'storyopens',
    'storyotherwise', 'storypreview', 'storyproblems', 'storyproblemsnone', 'storyremove', 'storyuntil',
    'storywhycompletes', 'storywhyafter', 'storywhyopens', 'storywhyfrom', 'storywhyuntil', 'storywhywhen',
    'storywhydoes', 'storywhyshows'];

/** Box size and gaps in the diagram (SVG units). */
const BOX = {width: 190, height: 40, gapx: 70, gapy: 12};

/**
 * The path of an arrow from one box to another: side to side across columns, round the right side within one.
 *
 * @param {Object} a {x, y} of the box it starts at
 * @param {Object} b {x, y} of the box it ends at
 * @returns {string} an SVG path
 */
const edgePath = (a, b) => {
    const same = a.x === b.x;
    const x1 = a.x > b.x ? a.x : a.x + BOX.width;
    const x2 = a.x < b.x ? b.x : b.x + BOX.width;
    const y1 = a.y + BOX.height / 2;
    const y2 = b.y + BOX.height / 2;
    const bend = same ? 40 : (x2 - x1) / 2;
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${same ? x2 + 40 : x2 - bend} ${y2}, ${x2} ${y2}`;
};

/** @var {Object[]} Registered previews (the teacher preview). */
const previews = [];

/**
 * Add a "Preview from here" action to the flow's items (VR Companion's teacher preview).
 *
 * @param {Object} preview {label: text, open: (document, from {kind, id}) → void, kinds: item kinds it starts from}
 */
export const registerPreview = (preview) => {
    if (preview && typeof preview.open === 'function') {
        previews.push(preview);
    }
};

/**
 * The problems that name an item.
 *
 * @param {Object[]} problems [{code, severity, message, refs: [{kind, id}]}]
 * @param {string} kind
 * @param {string} id
 * @returns {Object[]}
 */
export const problemsFor = (problems, kind, id) => (problems || []).filter((p) =>
    Array.isArray(p.refs) && p.refs.some((r) => r && r.kind === kind && String(r.id) === String(id)));

/**
 * Fill a lang string's {$a->x} placeholders.
 *
 * @param {string} text
 * @param {Object} params
 * @returns {string}
 */
const fill = (text, params) => String(text).replace(/\{\$a->(\w+)\}/g, (m, k) =>
    (params && params[k] !== undefined ? String(params[k]) : ''));

/**
 * Start the Story tab.
 *
 * @param {HTMLElement} root The tab's panel.
 * @param {Object} model The editor model.
 * @param {Object} context {cmid (0: no checker), info, presets}
 * @param {Object} deps {announce(text), goTo(kind, id): open an item's editor on another tab}
 * @returns {Object} {ready: Promise, setProblems(problems), problemsFor(kind, id), registerPreview}
 */
export const init = (root, model, context, deps) => {
    if (!root) {
        return {ready: Promise.resolve(), setProblems: () => null, problemsFor: () => [], registerPreview: registerPreview};
    }
    const words = {};
    const t = (key, params) => fill(words[key] || key, params);
    let problems = [];
    let checktimer = null;
    let checking = 0;
    const clocksort = {key: 'minutes', dir: 1};
    const make = (tag, cls, text) => {
        const el = document.createElement(tag);
        if (cls) {
            el.className = cls;
        }
        if (text !== undefined) {
            el.textContent = text;
        }
        return el;
    };
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = (tag, attrs) => {
        const el = document.createElementNS(svgNS, tag);
        Object.keys(attrs || {}).forEach((k) => el.setAttribute(k, String(attrs[k])));
        return el;
    };
    const itemKey = (kind, id) => `${kind}:${id}`;
    const domId = (kind, id) => 'vrroom-story-' + itemKey(kind, id).replace(/[^A-Za-z0-9_-]/g, '_');

    const problemMark = (kind, id, into) => {
        const list = problemsFor(problems, kind, id);
        if (!list.length) {
            return;
        }
        const ul = make('ul', 'vrroom-story-itemproblems list-unstyled small mb-0');
        ul.id = domId(kind, id) + '-problems';
        list.forEach((p) => {
            const li = make('li', p.severity === 'error' ? 'text-danger' : 'text-warning-emphasis');
            li.append(make('span', 'vrroom-story-problemicon', p.severity === 'error' ? '⛔ ' : '⚠ '), p.message);
            ul.append(li);
        });
        into.append(ul);
        const control = into.querySelector('input, select, button');
        if (control) {
            control.setAttribute('aria-describedby', ul.id);
        }
    };

    /**
     * Show and focus an item of the list (a problem's link, a box of the diagram).
     *
     * @param {string} kind
     * @param {string} id
     */
    const focusItem = (kind, id) => {
        const el = root.querySelector(`[data-story-item="${CSS.escape(itemKey(kind, id))}"]`);
        if (el) {
            el.scrollIntoView({block: 'center'});
            const target = el.querySelector('[data-story-edit]') || el;
            if (target === el) {
                el.tabIndex = -1;
            }
            target.focus();
        }
    };

    /**
     * Open an item's editor: the clock here, the others on the Room or Tasks tab (until their stages).
     *
     * @param {string} kind
     * @param {string} id
     */
    const edit = (kind, id) => {
        if (kind === 'time') {
            const selector = `[data-story-item="${CSS.escape(itemKey(kind, id))}"]`;
            const row = root.querySelector(`[data-region="vrroom-story-clock"] ${selector}`);
            if (row) {
                row.scrollIntoView({block: 'center'});
                const input = row.querySelector('input');
                if (input) {
                    input.focus();
                }
            }
            return;
        }
        if (deps && typeof deps.goTo === 'function') {
            deps.goTo(kind, id);
        }
    };

    const drawDiagram = (flow, into) => {
        into.replaceChildren();
        if (!flow.nodes.length) {
            return;
        }
        const layout = layoutFlow(flow, BOX);
        const root2 = svg('svg', {viewBox: `-10 0 ${layout.width + 20} ${layout.height}`, width: layout.width + 20,
            height: layout.height, 'class': 'vrroom-story-diagram', 'aria-hidden': 'true', focusable: 'false'});
        const defs = svg('defs');
        const marker = svg('marker', {id: 'vrroom-story-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7,
            markerHeight: 7, orient: 'auto-start-reverse'});
        marker.append(svg('path', {d: 'M 0 0 L 10 5 L 0 10 z', 'class': 'vrroom-story-arrowhead'}));
        defs.append(marker);
        root2.append(defs);
        layout.columns.forEach((col) => {
            const head = svg('text', {x: col.x + BOX.width / 2, y: 20, 'text-anchor': 'middle',
                'class': 'vrroom-story-colhead'});
            head.textContent = t('storycol' + col.kind);
            root2.append(head);
        });
        flow.edges.forEach((e) => {
            const a = layout.boxes.get(itemKey(e.from.kind, e.from.id));
            const b = layout.boxes.get(itemKey(e.to.kind, e.to.id));
            if (!a || !b) {
                return;
            }
            root2.append(svg('path', {d: edgePath(a, b), 'class': 'vrroom-story-edge vrroom-story-edge-' + e.why,
                'marker-end': 'url(#vrroom-story-arrow)'}));
        });
        layout.boxes.forEach((box) => {
            const g = svg('g', {'class': 'vrroom-story-box vrroom-story-box-' + box.node.kind
                + (problemsFor(problems, box.node.kind, box.node.id).length ? ' vrroom-story-box-problem' : '')});
            g.append(svg('rect', {x: box.x, y: box.y, width: BOX.width, height: BOX.height, rx: 6}));
            const label = svg('text', {x: box.x + 8, y: box.y + BOX.height / 2 + 4});
            const text = String(box.node.label);
            label.textContent = text.length > 26 ? text.slice(0, 25) + '…' : text;
            const title = svg('title');
            title.textContent = text;
            g.append(title, label);
            // A click opens the item (the keyboard way is the list below, which has the same items and links).
            g.addEventListener('click', () => edit(box.node.kind, box.node.id));
            root2.append(g);
        });
        into.append(root2);
    };

    /**
     * The lines under an item in the list: how a person opens, when a house rule is in force, a time's minutes.
     *
     * @param {Object} flow storyFlow()
     * @param {Object} node {kind, id}
     * @param {Object} names namesOf()
     * @returns {string[]}
     */
    const subLines = (flow, node, names) => {
        const scene = flow.scene || {};
        const chars = scene.characters || [];
        const describe = (c) => describeCondition(c, names, chars, t);
        const lines = [];
        if (node.kind === 'person') {
            const person = chars.find((c) => c.id === node.id);
            const start = person && person.dialogue ? person.dialogue.start : null;
            if (Array.isArray(start) && start.length > 1) {
                const parts = start.map((s) => (s.when ? describe(s.when) : t('storyotherwise')));
                lines.push(t('storyopens') + ': ' + parts.join(' · '));
            }
        } else if (node.kind === 'houserule') {
            const rule = (scene.houserules || []).find((r) => r.id === node.id) || {};
            ['from', 'until'].filter((k) => (rule[k] || []).length).forEach((k) => {
                lines.push(t('story' + k) + ': ' + rule[k].map(describe).join(t('storycondor')));
            });
        } else if (node.kind === 'time') {
            const clock = scene.clock || {};
            const deadline = (clock.deadlines || []).includes(node.id) ? ' · ' + t('storyclockdeadline') : '';
            lines.push(`${(clock.times || {})[node.id]} min${deadline}`);
        }
        return lines;
    };

    const drawList = (flow, into) => {
        into.replaceChildren();
        const names = namesOf(model.getDocument(), flow.scene);
        const labelOf = (ref) => {
            const n = flow.nodes.find((x) => x.kind === ref.kind && x.id === ref.id);
            return n ? n.label : ref.id;
        };
        COLUMNS.forEach((kind) => {
            const nodes = flow.nodes.filter((n) => n.kind === kind);
            if (!nodes.length) {
                return;
            }
            const section = make('section', 'mb-2');
            section.append(make('h4', 'h6 mb-1', t('storycol' + kind)));
            const ul = make('ul', 'vrroom-story-list');
            nodes.forEach((node) => {
                const li = make('li', 'mb-1');
                li.dataset.storyItem = itemKey(node.kind, node.id);
                li.id = domId(node.kind, node.id);
                const head = make('div', 'd-flex flex-wrap align-items-center gap-2');
                head.append(make('strong', '', node.label));
                const editb = make('button', 'btn btn-link btn-sm p-0', t('storyedit'));
                editb.type = 'button';
                editb.dataset.storyEdit = '1';
                editb.setAttribute('aria-label', t('storyedit') + ': ' + node.label);
                editb.addEventListener('click', () => edit(node.kind, node.id));
                head.append(editb);
                previews.filter((p) => !p.kinds || p.kinds.includes(node.kind)).forEach((p) => {
                    const b = make('button', 'btn btn-link btn-sm p-0', p.label || t('storypreview'));
                    b.type = 'button';
                    b.addEventListener('click', () => p.open(model.getDocument(), {kind: node.kind, id: node.id}));
                    head.append(b);
                });
                li.append(head);
                subLines(flow, node, names).forEach((line) => li.append(make('div', 'small text-muted', line)));
                const {needs, leadsto} = linksOf(flow, node);
                const linkline = (label, edges, end) => {
                    if (!edges.length) {
                        return;
                    }
                    const div = make('div', 'small');
                    div.append(label + ': ');
                    edges.forEach((e, i) => {
                        const ref = e[end];
                        const a = make('a', '', labelOf(ref));
                        a.href = '#' + domId(ref.kind, ref.id);
                        a.addEventListener('click', (ev) => {
                            ev.preventDefault();
                            focusItem(ref.kind, ref.id);
                        });
                        div.append(a, ` (${t('storywhy' + e.why)})`);
                        if (i < edges.length - 1) {
                            div.append(', ');
                        }
                    });
                    li.append(div);
                };
                linkline(t('storyneeds'), needs, 'from');
                linkline(t('storyleadsto'), leadsto, 'to');
                problemMark(node.kind, node.id, li);
                ul.append(li);
            });
            section.append(ul);
            into.append(section);
        });
    };

    const drawProblems = (into) => {
        into.replaceChildren();
        into.append(make('h3', 'h5', t('storyproblems') + ` (${problems.length})`));
        if (!problems.length) {
            into.append(make('p', 'small text-muted', t('storyproblemsnone')));
            return;
        }
        const ul = make('ul', 'small');
        problems.forEach((p) => {
            const li = make('li', p.severity === 'error' ? 'text-danger' : '');
            li.append((p.severity === 'error' ? '⛔ ' : '⚠ ') + p.message + ' ');
            const ref = (p.refs || []).find((r) => root.querySelector(`[data-story-item="${CSS.escape(itemKey(r.kind, r.id))}"]`));
            if (ref) {
                const a = make('a', '', t('storyedit'));
                a.href = '#' + domId(ref.kind, ref.id);
                a.addEventListener('click', (ev) => {
                    ev.preventDefault();
                    focusItem(ref.kind, ref.id);
                });
                li.append(a);
            }
            ul.append(li);
        });
        into.append(ul);
    };

    const render = () => {
        const doc = model.getDocument();
        const flow = storyFlow(doc, model.getActiveScene ? (model.getActiveScene() || {}).id : null);
        const parts = {
            problems: root.querySelector('[data-region="vrroom-story-problems"]'),
            diagram: root.querySelector('[data-region="vrroom-story-diagram"]'),
            list: root.querySelector('[data-region="vrroom-story-list"]'),
            clock: root.querySelector('[data-region="vrroom-story-clock"]'),
            empty: root.querySelector('[data-region="vrroom-story-empty"]'),
        };
        parts.empty.classList.toggle('d-none', flow.nodes.length > 0);
        drawDiagram(flow, parts.diagram);
        drawList(flow, parts.list);
        drawClock(parts.clock, {
            doc: () => model.getDocument(),
            scene: () => flow.scene,
            words: words,
            sort: clocksort,
            problemsOf: problemMark,
            change: (label, mutate) => model.transact(label, (draft) => {
                const scene = (draft.scenes || []).find((s) => flow.scene && s.id === flow.scene.id);
                return scene ? mutate(draft, scene) : false;
            }),
        });
        drawProblems(parts.problems);
    };

    /** Ask the checker about the document as it is now (unsaved edits too). */
    const check = () => {
        if (!context.cmid) {
            return;
        }
        const ask = ++checking;
        Ajax.call([{methodname: 'mod_vrroom_check_story', args: {cmid: context.cmid,
            documentjson: JSON.stringify(model.getDocument())}}])[0].then((result) => {
            if (ask === checking) {
                problems = (result && result.problems) || [];
                render();
            }
            return null;
        }).catch((e) => {
            // No checker on this site yet, or the document is not one it can read: the tab works without it.
            Log.debug(e);
        });
    };
    const checkSoon = () => {
        if (checktimer) {
            window.clearTimeout(checktimer);
        }
        checktimer = window.setTimeout(check, 1200);
    };

    const ready = getStrings(KEYS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((loaded) => {
        KEYS.forEach((key, i) => {
            words[key] = loaded[i];
        });
        root.replaceChildren();
        root.append(make('p', 'text-muted', t('storyintro')));
        const problemsbox = make('section', 'vrroom-story-problemsbox mb-3');
        problemsbox.dataset.region = 'vrroom-story-problems';
        problemsbox.setAttribute('aria-live', 'polite');
        const empty = make('p', 'd-none', t('storyempty'));
        empty.dataset.region = 'vrroom-story-empty';
        const diagramhead = make('h3', 'h5', t('storydiagram'));
        const diagramhelp = make('p', 'small text-muted', t('storydiagramhelp'));
        const diagram = make('div', 'vrroom-story-diagramwrap mb-3');
        diagram.dataset.region = 'vrroom-story-diagram';
        const listhead = make('h3', 'h5', t('storylist'));
        const list = make('div', 'mb-3');
        list.dataset.region = 'vrroom-story-list';
        const clockhead = make('h3', 'h5', t('storyclock'));
        const clock = make('section', 'mb-3');
        clock.dataset.region = 'vrroom-story-clock';
        root.append(problemsbox, empty, diagramhead, diagramhelp, diagram, listhead, list, clockhead, clock);
        render();
        model.on('change', () => {
            render();
            checkSoon();
        });
        if (model.on && typeof model.on === 'function') {
            model.on('scene', render);
        }
        check();
        return null;
    }).catch(Log.debug);

    return {
        ready: ready,
        setProblems: (list) => {
            problems = Array.isArray(list) ? list : [];
            if (Object.keys(words).length) {
                render();
            }
        },
        problemsFor: (kind, id) => problemsFor(problems, kind, id),
        registerPreview: registerPreview,
    };
};
