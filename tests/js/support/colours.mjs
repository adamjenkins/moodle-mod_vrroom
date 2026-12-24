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
 * The colours an element of the room has, worked out from the plugin's style sheet and the few rules of Moodle's Boost that
 * matter here (theme/boost/style/moodle.css, Moodle 5.3): classes, attributes, descendants, :not() and var().
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {readFileSync} from 'node:fs';

const TOKENS = {
    light: `:root { --bs-body-bg: #f8f9fa; --mds-bg-surface-default: #ffffff; --mds-bg-surface-strong: #e9ecef;
        --mds-text-default: #1d2125; --mds-text-subtle: #495057; --mds-border-default: #dee2e6; --bs-secondary-color: #495057;
        --mds-text-link-primary-default: #0f6cbf; }`,
    dark: `:root { --bs-body-bg: #1d2125; --mds-bg-surface-default: #343a40; --mds-bg-surface-strong: #292e33;
        --mds-text-default: #dee2e6; --mds-text-subtle: #ced4da; --mds-border-default: #495057; --bs-secondary-color: #ced4da;
        --mds-text-link-primary-default: #7baedc; }`,
};
const BOOST = `
    .btn { color: var(--bs-btn-color); background-color: var(--bs-btn-bg); }
    .btn.active { color: var(--bs-btn-active-color); background-color: var(--bs-btn-active-bg); }
    .btn-light { --bs-btn-color: #000000; --bs-btn-bg: #f8f9fa; --bs-btn-active-color: #000000; --bs-btn-active-bg: #c6c7c8; }
    .btn-outline-light { --bs-btn-color: #f8f9fa; --bs-btn-bg: transparent; --bs-btn-active-color: #000000;
        --bs-btn-active-bg: #f8f9fa; }
    .badge { color: #ffffff; }
    .bg-secondary { background-color: #ced4da !important; }
    .bg-success { background-color: #357a32 !important; }
    .text-dark { color: #1d2125 !important; }
`;

/**
 * A text cut at a character that stands in no bracket.
 *
 * @param {string} text
 * @param {RegExp} at One character.
 * @returns {string[]}
 */
const cut = (text, at) => {
    const parts = [''];
    let deep = 0;
    [...text].forEach((c) => {
        deep += c === '(' ? 1 : 0;
        deep -= c === ')' ? 1 : 0;
        if (!deep && at.test(c)) {
            parts.push('');
        } else {
            parts[parts.length - 1] += c;
        }
    });
    return parts.map((p) => p.trim()).filter((p) => p);
};

/**
 * The rules of a style sheet that always count (none inside an @ block).
 *
 * @param {string} css
 * @returns {Object[]} [{selectors, body: [[property, value, important]]}]
 */
const rulesOf = (css) => {
    const rules = [];
    let [deep, from, head] = [0, 0, ''];
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    [...text].forEach((c, i) => {
        if (c === '{') {
            if (!deep) {
                head = text.slice(from, i).trim();
                from = i + 1;
            }
            deep++;
        } else if (c === '}') {
            deep--;
            if (!deep) {
                if (!head.startsWith('@')) {
                    rules.push({selectors: cut(head, /,/), body: cut(text.slice(from, i), /;/).map((line) => {
                        const colon = line.indexOf(':');
                        const value = line.slice(colon + 1).trim();
                        return [line.slice(0, colon).trim(), value.replace(/\s*!important$/, ''), /!important$/.test(value)];
                    })});
                }
                from = i + 1;
            }
        }
    });
    return rules;
};

/**
 * How exactly one part of a selector (".a.b:not(.c)[d="e"]") names an element, or -1.
 *
 * @param {string} part
 * @param {Object} el {classes, attrs, root}
 * @returns {number}
 */
const names = (part, el) => {
    let weight = 0;
    let rest = part;
    while (rest) {
        const m = rest.match(/^(?:\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|:not\(((?:[^()]|\([^()]*\))*)\)|(:root))/);
        if (!m) {
            return -1;
        }
        const [all, cls, attr, value, not, root] = m;
        const is = cls ? el.classes.includes(cls) : attr ? attr in el.attrs && (value === undefined || el.attrs[attr] === value)
            : not ? !cut(not, /,/).some((one) => names(one, el) >= 0) : !!(root && el.root);
        if (!is) {
            return -1;
        }
        weight++;
        rest = rest.slice(all.length);
    }
    return weight;
};

/**
 * How exactly a selector names the last element of a line of descent, or -1.
 *
 * @param {string} selector
 * @param {Object[]} line From the page's root inwards.
 * @returns {number}
 */
const matches = (selector, line) => {
    const parts = cut(selector, /\s/);
    if (parts.some((p) => /^[>+~]$/.test(p))) {
        return -1;
    }
    let weight = names(parts.pop(), line[line.length - 1]);
    for (let i = line.length - 2; weight >= 0 && parts.length; i--) {
        if (i < 0) {
            return -1;
        }
        const one = names(parts[parts.length - 1], line[i]);
        if (one >= 0) {
            parts.pop();
            weight += one;
        }
    }
    return weight;
};

const own = readFileSync(new URL('../../../runtime/builtin/styles.css', import.meta.url), 'utf8');

/**
 * What an element looks like.
 *
 * @param {string} mode light or dark
 * @param {Object[]} elements Around it from outside inwards, itself last: {className, getAttribute()} or a string of classes.
 * @returns {Object} {color, back: the colour behind its text, ring: its box-shadow}
 */
export const look = (mode, ...elements) => {
    const line = [{classes: [], attrs: {}, root: true}].concat(elements.map((el) => ({
        classes: String(typeof el === 'string' ? el : el.className).split(/\s+/),
        attrs: typeof el === 'string' ? {} : Object.fromEntries(['aria-pressed', 'aria-expanded']
            .filter((n) => el.getAttribute(n) !== null).map((n) => [n, el.getAttribute(n)])),
    })));
    // (Boost's rules come after the plugins'.)
    const rules = rulesOf(own).concat(rulesOf(TOKENS[mode] + BOOST));
    let vars = {};
    let color = '#000000';
    let back = '#ffffff';
    let ring = 'none';
    line.forEach((el, depth) => {
        const found = {};
        rules.forEach((rule, order) => {
            const weight = Math.max(...rule.selectors.map((s) => matches(s, line.slice(0, depth + 1))));
            if (weight >= 0) {
                rule.body.forEach(([name, value, important]) => {
                    const key = name === 'background' ? 'background-color' : name;
                    const rank = (important ? 1e6 : 0) + weight * 1e3 + order / 1e3;
                    if (!found[key] || found[key].rank <= rank) {
                        found[key] = {rank, value};
                    }
                });
            }
        });
        vars = Object.assign({}, vars, Object.fromEntries(Object.entries(found).filter(([n]) => n.startsWith('--'))
            .map(([n, f]) => [n, f.value])));
        const given = (value) => {
            const m = value.match(/^var\((.*)\)$/s);
            if (!m) {
                return value;
            }
            const [name, ...other] = cut(m[1], /,/);
            return name in vars ? given(vars[name]) : given(other.join(', ') || 'inherit');
        };
        // What a variable leads to is settled where it is set.
        vars = Object.fromEntries(Object.entries(vars).map(([n, v]) => [n, given(v)]));
        const now = (name, before) => {
            const value = found[name] ? given(found[name].value) : 'inherit';
            return ['inherit', 'transparent', 'none'].includes(value) ? before : value;
        };
        color = now('color', color);
        back = now('background-color', back);
        ring = found['box-shadow'] ? found['box-shadow'].value : 'none';
    });
    return {color, back, ring};
};

/**
 * The contrast of two colours (WCAG 2.2).
 *
 * @param {string} a #rrggbb
 * @param {string} b #rrggbb
 * @returns {number} 1 to 21
 */
export const contrast = (a, b) => {
    const light = (hex) => {
        if (!/^#([0-9a-f]{3}){1,2}$/i.test(hex)) {
            throw new Error(`no plain colour: ${hex}`);
        }
        const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
        const [r, g, bl] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
            .map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};
