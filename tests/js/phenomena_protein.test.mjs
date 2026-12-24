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
 * From DNA to protein: the Checks of its fact sheet (dev-docs phenomena/facts/24-dna-to-protein.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_protein.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {ANTICODONS, CHANGES, HBB, INTRONS, START, across, coding, meaning, messenger, read, taken} from '../../sim/phenomena/amd/src/protein/gene.js';
import {HELIX, NAMED, OPEN, PAIRS} from '../../sim/phenomena/amd/src/protein/model.js';
import {canWrite} from '../../sim/phenomena/amd/src/protein/letters.js';

const {data, model} = await phenomenon('protein');
const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const ALL = [0, 1, 2, 3].map((change) => ({change}));
const seconds = (v) => 1 / model.rate(v);
const at = (id, v) => model.state(Math.round(model.moments(v)[id] * 1e6) / 1e6, v);
/** The states of a whole run, 20 for each second. */
const whole = (v) => Array.from({length: Math.floor(seconds(v) * 20)}, (_, i) => model.state(i / 20 / seconds(v), v));
const RUNS = ALL.map((v) => ({v, states: whole(v)}));
const each = (run) => RUNS.forEach(({v, states}) => states.forEach((s) => run(s, v)));

/** Typed from the sheet. */
const SHEET = {coding: 'ATGGTGCATCTGACTCCTGAGGAGAAGTCT', template: 'TACCACGTAGACTGAGGACTCCTCTTCAGA', rna: 'AUGGUGCAUCUGACUCCUGAGGAGAAGUCU',
    protein: 'Met Val His Leu Thr Pro Glu Glu Lys Ser'};
const TABLE = {
    UU: 'Phe Phe Leu Leu', UC: 'Ser Ser Ser Ser', UA: 'Tyr Tyr stop stop', UG: 'Cys Cys stop Trp',
    CU: 'Leu Leu Leu Leu', CC: 'Pro Pro Pro Pro', CA: 'His His Gln Gln', CG: 'Arg Arg Arg Arg',
    AU: 'Ile Ile Ile Met', AC: 'Thr Thr Thr Thr', AA: 'Asn Asn Lys Lys', AG: 'Ser Ser Arg Arg',
    GU: 'Val Val Val Val', GC: 'Ala Ala Ala Ala', GA: 'Asp Asp Glu Glu', GG: 'Gly Gly Gly Gly',
};
const words = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
const CODONS = Object.keys(TABLE).flatMap((two) => [...'UCAG'].map((three) => two + three));

/** What the picture is made of, read back: the places of a drawn piece's bodies. */
const places = (one, mesh) => Array.from({length: mesh.count}, (_, i) => {
    const matrix = new one.THREE.Matrix4();
    mesh.getMatrixAt(i, matrix);
    return {at: new one.THREE.Vector3().setFromMatrixPosition(matrix), matrix};
});

/** The two ends of bodies that are 1 long along y. */
const ends = (one, mesh) => places(one, mesh).map(({matrix}) =>
    [-0.5, 0.5].map((y) => new one.THREE.Vector3(0, y, 0).applyMatrix4(matrix)));

check('C1', 'the helix is drawn right-handed, both strands', async() => {
    const one = await built('protein');
    one.at(0.001, {});
    ['coding', 'template'].forEach((id) => {
        const list = ends(one, one.scene.nodes[id].children[0]);
        assert.ok(list.length >= PAIRS - 2);
        list.forEach(([from, to]) => {
            // About the axis (x, at 0.86 high): with the thumb along x the fingers go from y to z.
            const turn = (from.y - 0.86) * to.z - from.z * (to.y - 0.86);
            assert.ok((to.x - from.x) * turn > 0, `${id} winds to the left`);
        });
    });
    one.scene.dispose();
});

check('C1a', 'across the narrow groove the other strand\u2019s nearest place is 3 to 5 pairs towards its 3 prime end', async() => {
    const one = await built('protein');
    one.at(0.001, {});
    const [coding, template] = ['coding', 'template'].map((id) => {
        const list = ends(one, one.scene.nodes[id].children[0]);
        return [list[0][0], ...list.map(([, to]) => to)];
    });
    const nearest = (from, others, i) => others.map((p, j) => [from.distanceTo(p), j - i]).sort((a, b) => a[0] - b[0])[0][1];
    for (let i = 8; i < coding.length - 8; i++) {
        // To the left the template has its 3' end, to the right the coding strand.
        const [left, right] = [nearest(coding[i], template, i), nearest(template[i], coding, i)];
        assert.ok(left >= -5 && left <= -3, `from the coding strand ${left} pairs`);
        assert.ok(right >= 3 && right <= 5, `from the template ${right} pairs`);
    }
    one.scene.dispose();
});

check('C2', '34.3 degrees and 0.34 nm for each pair, 3.57 nm for a turn, drawn so', async() => {
    near(360 / HELIX.turn, 34.3, 0.05);
    near(HELIX.turn * HELIX.rise, 3.57, 1e-9);
    const {pairs} = model.state(0, {change: 0}).helix;
    pairs.slice(1).forEach((pair, i) => near(pair.angle - pairs[i].angle, 34.3, 0.05));
    const one = await built('protein');
    one.at(0.001, {});
    const [from, to] = ends(one, one.scene.nodes.coding.children[0])[4];
    // The rise and the radius, 1 nm, on one scale.
    near((to.x - from.x) / 0.34, Math.hypot(from.y - 0.86, from.z), 1e-6);
    one.scene.dispose();
});

check('C3', 'A with T, G with C; in the hybrid A-U, T-A, G-C, C-G', () => {
    each(({helix}) => {
        helix.pairs.filter(({i}) => i > 0).forEach((pair) => assert.ok(['AT', 'TA', 'GC', 'CG'].includes(pair.coding + pair.template)));
        helix.rna.forEach((one) => {
            const {template} = helix.pairs.find(({i}) => i === one.i);
            assert.ok(['AU', 'TA', 'GC', 'CG'].includes(template + one.base));
        });
    });
});

check('C4', 'coding strand and RNA run one way, the template the other', async() => {
    // The RNA grows at the end that lies to the right, where the coding strand has its 3' end.
    each((s) => s.helix.rna.forEach((one, i, list) => assert.ok(!i || (one.i === list[i - 1].i + 1 && one.at > list[i - 1].at))));
    const source = readFileSync(new URL('../../sim/phenomena/amd/src/protein/scene.js', import.meta.url), 'utf8');
    assert.ok(source.includes("ends('coding', DNA.coding, ['5\\u2032', '3\\u2032'])"));
    assert.ok(source.includes("ends('template', DNA.template, ['3\\u2032', '5\\u2032'])"));
});

check('C5', 'the RNA is the coding strand with U for T', () => {
    const {helix} = at('intron1', {change: 0});
    assert.equal(helix.pairs.map((pair) => pair.coding).join(''), SHEET.coding);
    assert.equal(helix.pairs.map((pair) => pair.template).join(''), SHEET.template);
    assert.equal(helix.rna.map((one) => one.base).join(''), SHEET.rna);
    ALL.forEach(({change}) => assert.equal([...coding(change)].map((base) => taken(across(base))).join(''), coding(change).replaceAll('T', 'U')));
});

check('C6', '147 amino acids from 444 bases, the ten of the sheet first, UAA last', () => {
    const codons = read(messenger(0));
    assert.equal(codons.length * 3, 444);
    assert.equal(codons.length - 1, 147);
    assert.equal(codons.slice(0, 10).map(meaning).join(' '), SHEET.protein);
    assert.equal(codons.at(-1), 'UAA');
    assert.equal(model.measure(at('free', {change: 0})).chain, 147);
});

check('C7', 'both introns begin with GT and end with AG; without them 628 of 1608 bases are left', () => {
    assert.equal(HBB.length, 1608);
    assert.deepEqual(INTRONS.map(([from, to]) => to - from + 1), [130, 850]);
    INTRONS.forEach(([from, to]) => assert.deepEqual([HBB.slice(from - 1, from + 1), HBB.slice(to - 2, to)], ['GT', 'AG']));
    assert.equal(messenger(0).length, 628);
    ALL.forEach((v) => {
        assert.equal(model.measure(at('tail', v)).bases, 628 + 200);
        assert.deepEqual([at('tail', v).rna.bands.filter(({kind}) => kind === 'exon').map(({long}) => long)], [[142, 223, 263]]);
    });
});

check('C8', 'AAUAAA at bases 602 to 607, 21 bases after it', () => {
    assert.equal(messenger(0).slice(601, 607), 'AAUAAA');
    assert.equal(messenger(0).length - 607, 21);
});

check('C9', 'the sites from the 5 prime side to the 3 prime side: E, P, A', () => each(({sites}) => {
    if (sites) {
        near(sites.P - sites.E, 1, 1e-9);
        near(sites.A - sites.P, 1, 1e-9);
    }
}));

check('C10', 'each step is one codon towards the 3 prime end', () => {
    RUNS.forEach(({states}) => {
        const reads = states.filter((s) => s.ribosome && s.ribosome.large === 1 && !s.ribosome.parts && !s.ribosome.runs);
        reads.slice(1).forEach((s, i) => {
            assert.ok(s.ribosome.at >= reads[i].ribosome.at, 'never back');
            const went = s.ribosome.reads - reads[i].ribosome.reads;
            assert.ok(went === 0 || went === 1 || s.ribosome.reads === 147, `${went} codons at once`);
        });
    });
    const s = at('step', {change: 0});
    assert.ok(s.ribosome.at > 0 && s.ribosome.at < 1);
    // The tRNAs stay on their codons meanwhile.
    assert.deepEqual(s.ribosome.trnas.map((one) => one.at), [0, 1]);
});

check('C11', 'the first tRNA is in the P site, every later one comes to the A site', () => {
    RUNS.forEach(({states}) => {
        const seen = new Map();
        states.filter((s) => s.ribosome && !s.ribosome.runs).forEach((s) => s.ribosome.trnas.filter((one) => one.away === 0).forEach((one) => {
            if (!seen.has(one.codon)) {
                seen.set(one.codon, Math.round(one.at - s.sites.P));
            }
        }));
        assert.equal(seen.get(1), 0);
        [...seen].filter(([codon]) => codon > 1 && codon < 147).forEach(([codon, site]) => assert.equal(site, 1, `codon ${codon}`));
    });
});

check('C12', '61 codons for amino acids and three stops', () => {
    assert.equal(CODONS.length, 64);
    assert.deepEqual(CODONS.filter((codon) => meaning(codon) === 'stop').sort(), ['UAA', 'UAG', 'UGA']);
});

check('C13', '9 pairs of hybrid in 11 open pairs', () => each((s) => {
    const out = model.measure(s);
    if (s.open === 1 && Math.abs(s.count - Math.round(s.count)) < 1e-9 && s.count < 72) {
        assert.equal(s.helix.pairs.filter((pair) => pair.open > 0.5).length, OPEN);
        assert.equal(s.helix.rna.filter((one) => one.paired && one.there > 0.99).length, Math.min(9, Math.round(s.count)));
        // All that is paired is where the DNA is open.
        s.helix.rna.filter((one) => one.paired && one.there > 0.99).forEach((one) => near(s.helix.pairs.find(({i}) => i === one.i).open, 1, 1e-6));
    }
    assert.ok(out.hybrid <= 9 && [0, 11].includes(out.open));
}));

check('C14', 'RNA is made only in the nucleus, read only outside it', () => each((s) => {
    const out = model.measure(s);
    if (s.time > 7.3 && s.count < 1700) {
        assert.equal(out.where, 1);
    }
    if (s.ribosome) {
        assert.equal(out.where, 3);
        assert.equal(s.open, 0);
    }
}));

check('C15', '32 s for the RNA, 26 s for the chain', () => {
    near(model.measure(at('tail', {change: 0})).rnatime, 32, 0.5);
    near(model.measure(at('free', {change: 0})).chaintime, 26, 0.5);
});

check('C16', 'the code is the table of the sheet', () => CODONS.forEach((codon) =>
    assert.equal(meaning(codon), TABLE[codon.slice(0, 2)].split(' ')['UCAG'.indexOf(codon[2])], codon)));

check('C17', 'the changed base: codon, template, RNA, amino acid and chain', () => {
    [[1, 7, 'GTG', 'CAC', 'GUG', 'Val', 147], [2, 4, 'CTA', 'GAT', 'CUA', 'Leu', 147], [3, 7, 'TAG', 'ATC', 'UAG', 'stop', 6]]
        .forEach(([change, codon, dna, template, rna, what, chain]) => {
            const v = {change};
            const from = START + 3 * (codon - 1);
            const s = at('intron1', v);
            const three = (list, key) => list.filter(({i}) => i >= from && i < from + 3).map((one) => one[key]).join('');
            assert.deepEqual([three(s.helix.pairs, 'coding'), three(s.helix.pairs, 'template'), three(s.helix.rna, 'base')], [dna, template, rna]);
            assert.deepEqual([s.one.letters[codon - 1], meaning(rna)], [rna, what]);
            assert.equal(CHANGES[change].codon, codon);
            assert.equal(model.measure(at('free', v)).chain, chain);
            // One base is another, no more.
            assert.equal([...coding(change)].filter((base, i) => base !== HBB[i]).length, 1);
            if (what !== 'stop') {
                const now = at('changed', v);
                assert.deepEqual([now.codons.a, now.ribosome.trnas.find((one) => one.codon === codon).away], [rna, 0]);
            }
        });
    assert.equal(at('stop', {change: 3}).codons.a, 'UAG');
    assert.equal(at('stop', {change: 0}).codons.a, 'UAA');
});

check('C18', 'the anticodons are those of the sheet, and pair with their codons', () => {
    assert.deepEqual(ANTICODONS, {AUG: 'UAC', GUG: 'CAC', CAU: 'GUG', CUG: 'GAC', CUA: 'GAU', ACU: 'UGI', CCU: 'GGI', GAG: 'CUC', AAG: 'UUC',
        UCU: 'AGI', CAC: 'GUG'});
    const pairs = ['AU', 'UA', 'GC', 'CG'];
    each((s) => s.ribosome && s.ribosome.trnas.filter((one) => one.anticodon).forEach((one) => {
        const codon = s.one.codons[one.codon - 1];
        [0, 1, 2].forEach((i) => assert.ok([...pairs, ...(i === 2 ? ['UG', 'UI'] : [])].includes(codon[i] + one.anticodon[i]), codon));
    }));
    RUNS.forEach(({states}) => states.filter((s) => s.ribosome && !s.ribosome.runs).forEach((s) =>
        s.ribosome.trnas.forEach((one) => assert.equal(one.anticodon.length, 3))));
});

test('with every setting, at every moment: the readouts are what is there', () => each((s, v) => {
    const out = model.measure(s);
    const shown = model.shows(v, s.time / seconds(v));
    const all = data.outputs.map((one) => one.id);
    assert.deepEqual(shown.filter((id) => !all.includes(id)), []);
    // A codon in a site is the one that lies there, and stands for its amino acid in the readout's words.
    ['psite', 'asite'].forEach((id) => {
        if (out[id] > 1) {
            const codon = NAMED[out[id]];
            assert.ok(words.includes(`$string['value_protein_${id}_${out[id]}'] = '${codon}: ${meaning(codon)}';`), codon);
        }
    });
    if (!s.ribosome) {
        assert.deepEqual([out.psite, out.asite, out.chain], [0, 0, 0]);
        assert.ok(!shown.includes('chain'));
    } else if (out.psite > 1 && s.ribosome.large === 1) {
        assert.equal(NAMED[out.psite], s.one.codons[s.ribosome.reads - 1]);
        assert.ok(out.chain >= s.ribosome.reads && out.chain <= s.ribosome.reads + 1);
    }
    assert.ok(out.chain <= s.one.chain);
    assert.equal(out.doing === 14, Boolean(s.ribosome && s.ribosome.runs));
    // The words for the time: a stop codon is named only when one is in the A site.
    if (out.doing === 12) {
        assert.equal(meaning(s.codons.a), 'stop');
    }
    if (out.doing === 9 || out.doing === 10) {
        assert.notEqual(meaning(s.codons.a), 'stop');
    }
    // No introns, cap or tail before there can be.
    const [one, two] = s.rna.introns;
    assert.ok(!one.done || s.count >= 272);
    assert.ok(!two.done || s.count >= 1345);
    assert.ok(!out.cap || s.count >= 1);
    assert.ok(!out.tail || (s.rna.cut && out.introns === 2));
    assert.ok(!s.carry.on || out.tail === 200);
}));

test('a moment\u2019s title is true with every setting, for as long as it stands', () => ALL.forEach((v) => {
    const [moments, lasts] = [model.moments(v), model.lasts(v)];
    const says = {
        promoter: (s) => s.factors === 1 && s.open === 0 && s.polymerase.there < 1,
        opens: (s) => s.open === 1 && s.count === 0,
        starts: (s) => s.count >= 1 && s.count < 12.1 && s.helix.rna[0].i === 1,
        cap: (s) => s.capped && s.count >= 22 && s.helix.rna.at(0).i === 1 && s.helix.first < 1,
        copying: (s) => s.open === 1 && s.helix.rna.at(-1).i <= 82,
        intron1: (s) => s.rna.introns[0].done === 1 && s.rna.introns[0].gone < 1 && s.rna.introns[1].done === 0,
        intron2: (s) => s.rna.introns[1].done === 1 && s.rna.introns[1].gone < 1 && !s.rna.cut,
        tail: (s) => s.rna.cut && s.rna.tail === 200 && !s.carry.fold && s.polymerase.there === 0,
        pore: (s) => s.where === 2,
        scan: (s) => s.ribosome.at === 0 && s.ribosome.large === 0 && s.codons.p === 'AUG',
        joined: (s) => s.ribosome.large === 1 && s.codons.p === 'AUG' && s.ribosome.count === 1,
        changed: (s) => s.ribosome.reads === CHANGES[v.change].codon - 1 && s.ribosome.trnas.some((one) => one.codon === CHANGES[v.change].codon),
        bond: (s) => s.ribosome.count === 2 && s.ribosome.bond === 1,
        step: (s) => s.ribosome.at > 0 && s.ribosome.at < 1,
        stop: (s) => s.ribosome.factor === 1 && meaning(s.codons.a) === 'stop' && !s.ribosome.freed,
        free: (s) => s.ribosome.freed === 1 && s.ribosome.parts === 1,
    };
    assert.deepEqual(Object.keys(moments).filter((id) => !says[id]), []);
    Object.entries(moments).forEach(([id, turn]) => {
        const first = Math.round(turn * 1e6) / 1e6;
        const until = Math.min(lasts[id], 1 / seconds(v));
        [0, 0.25, 0.5, 0.75, 0.999].forEach((k) => assert.ok(says[id](model.state(first + 1e-9 + k * until, v)), `${id}, setting ${v.change}, ${k}`));
    });
    assert.equal('changed' in moments, v.change === 1 || v.change === 2);
}));

test('another base: the same second of its own run', () => {
    ALL.forEach((before) => ALL.forEach((next) => [3.1, 20, 60, 70].forEach((time) => {
        const turn = model.rebase(2 + time / seconds(before), before, next);
        near((turn - 2) * seconds(next), time, 1e-6);
    })));
    assert.equal(Math.floor(model.rebase(2.99, {change: 0}, {change: 3})), 2);
});

test('nothing jumps: helix, ribosome and RNA go on from one frame to the next', () => RUNS.forEach(({states}) => {
    states.slice(1).forEach((s, i) => {
        const before = states[i];
        if (s.count < 90) {
            const old = new Map(before.helix.pairs.map((pair) => [pair.i, pair]));
            s.helix.pairs.filter((pair) => old.has(pair.i)).forEach((pair) => {
                assert.ok(Math.abs(pair.angle - old.get(pair.i).angle) < 60, `pair ${pair.i} at ${s.time}`);
                assert.ok(Math.abs(pair.at - old.get(pair.i).at) < 0.5);
            });
        }
        if (s.ribosome && before.ribosome) {
            assert.ok(Math.abs(s.ribosome.at - before.ribosome.at) < 0.25);
            assert.ok(s.ribosome.trnas.length <= 2 || s.ribosome.trnas.some((one) => one.away > 0));
        }
    });
}));

test('the picture: the newest base of RNA over its template base, in the pore at the pore\u2019s moment, the chain on its tRNA', async() => {
    const one = await built('protein');
    const {nodes} = one.scene;
    ALL.forEach((v) => {
        one.at(model.moments(v).pore, v);
        // The bundle is in the wall (x -0.145) and in the pore's opening (radius 0.055 at 1.315).
        const ribbon = places(one, nodes.mrna.children[0]);
        assert.ok(ribbon.length > 60);
        ribbon.forEach(({at: p}) => assert.ok(Math.hypot(p.y - 1.315, p.z) < 0.05 && Math.abs(p.x + 0.145) < 0.05));
        // No letters of the RNA are left behind in the nucleus, none are in the cytoplasm yet.
        assert.equal(nodes.prerna.children.reduce((n, o) => n + o.count, 0), 0);
        one.at(model.moments(v).stop, v);
        const s = at('stop', v);
        const factor = nodes.factor.children[0];
        near(factor.position.x - nodes.large.children[0].position.x, 0.13, 1e-6);
        assert.ok(factor.visible && nodes.large.children[0].visible);
        // As many plates in the chain as amino acids are drawn: ten and the last one, or the six there are.
        assert.equal(nodes.chain.children[0].count, v.change === 3 ? 6 : 11);
        // Its lowest one is at the tRNA's end.
        const low = places(one, nodes.chain.children[0]).reduce((a, b) => (a.at.y < b.at.y ? a : b)).at;
        near(low.x, nodes.large.children[0].position.x - 0.15, 1e-6);
        assert.ok(low.y > 0.6 && low.y < 1);
        // In the nucleus nothing of a ribosome, outside no DNA.
        assert.ok(nodes.reader.children[0].position.x > -0.145);
    });
    one.scene.dispose();
});

test('the picture: every letter can be written, and there is room for all of them at any time', async() => {
    CODONS.forEach((codon) => assert.ok(canWrite(codon)));
    ALL.forEach(({change}) => read(messenger(change)).map(meaning).slice(0, 10).filter((name) => name !== 'stop').forEach((name) =>
        assert.ok(canWrite(name), name)));
    const one = await built('protein');
    RUNS.forEach(({v}) => {
        for (let time = 0; time < seconds(v); time += 0.23) {
            one.at(time / seconds(v), v);
            one.parent.traverse((o) => assert.ok(!o.isInstancedMesh || o.count <= o.instanceMatrix.count, `too many bodies at ${time}`));
        }
    });
    one.scene.dispose();
});

test('the pictures of gene and mRNA are to scale', async() => {
    const one = await built('protein');
    // While the tail grows, and when it is done.
    one.at(49.9 / seconds({change: 0}), {});
    const bands = places(one, one.scene.nodes.prerna.children.at(-1)).map(({matrix}) => matrix.elements[0]);
    [142, 223, 263].forEach((bases, i) => near(bands[i], bases * 0.0005, 1e-6));
    one.at(model.moments({change: 0}).tail, {});
    const done = places(one, one.scene.nodes.mrna.children[0]).map(({matrix}) => matrix.elements[0]);
    [628, 200].forEach((bases, i) => near(done[i], bases * 0.0005, 1e-6));
    one.scene.dispose();
});

test('the cap comes when the 5 prime end is out of the enzyme: with 22 bases or more, and it is in the picture', () => each((s) => {
    assert.ok(!s.capped || s.count >= 22, `cap at ${s.count}`);
    assert.ok(s.capped || s.count < 30);
}));

test('no RNA is said to be paired with the DNA after it has been cut off', () => each((s) =>
    assert.ok(!s.rna.cut || model.measure(s).hybrid === 0)));

test('where the mRNA is and what happens agree', () => each((s) => {
    const out = model.measure(s);
    if (out.where === 3) {
        assert.notEqual(out.doing, 6);
    }
}));

test('\u201cRNA being made\u201d has nothing in the picture once the enzyme has gone, so no name either', async() => {
    const one = await built('protein');
    ALL.forEach((v) => ['tail', 'pore', 'stop'].forEach((id) => {
        one.at(model.moments(v)[id], v);
        assert.equal(one.scene.nodes.prerna.children.reduce((n, o) => n + o.count, 0), 0, id);
    }));
    one.scene.dispose();
});

test('the subunits stay in view at the end, apart from the mRNA and from each other', async() => {
    const one = await built('protein');
    ALL.forEach((v) => [model.moments(v).free, 0.9999].forEach((turn) => {
        one.at(turn, v);
        const [small, large] = ['small', 'large'].map((id) => one.scene.nodes[id].children[0]);
        assert.ok(small.visible && large.visible, 'both are there');
        const [low, high] = [small, large].map((mesh) => new one.THREE.Box3().setFromObject(mesh));
        const row = places(one, one.scene.nodes.mrna.children[1]).map(({at: p}) => p.y);
        assert.ok(low.max.y < Math.min(...row) - 0.03 && high.min.y > Math.max(...row) + 0.03);
    }));
    one.scene.dispose();
});

test('a tRNA is an L: its arms are nearly of one length, nearly at a right angle', async() => {
    const one = await built('protein');
    one.at(model.moments({change: 0}).joined, {});
    const g = one.scene.nodes.trna.children[0].geometry.attributes.position;
    const points = Array.from({length: g.count}, (_, i) => [g.getX(i), g.getY(i), g.getZ(i)]);
    const [low, high, left] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1])), Math.min(...points.map((p) => p[0]))];
    // From the anticodon, which lies under it, to the bend; from the bend to the amino acid.
    assert.ok(-left / (high - low) > 0.66, `arms ${-left} and ${high - low}`);
    one.scene.dispose();
});

test('codon, anticodon and amino acids are large enough to read, and what is read is in the picture', async() => {
    const one = await built('protein');
    ALL.forEach((v) => ['joined', 'bond', 'step', 'stop'].forEach((id) => {
        one.at(model.moments(v)[id], v);
        const {nodes} = one.scene;
        const high = (node, i) => places(one, node.children[i]).map(({matrix}) => matrix.elements[5]);
        assert.ok(Math.max(...high(nodes.mrna, 1)) > 0.04 && Math.max(...high(nodes.trna, 1)) > 0.04, 'letters');
        // The three bases in the P site, whole.
        const x = nodes.large.children[0].position.x;
        const there = places(one, nodes.mrna.children[1]).filter(({at: p, matrix}) => Math.abs(p.x - x) < 0.4 && matrix.elements[5] > 0.04);
        assert.ok(there.length >= 3);
        // Nothing leaves the ground of the picture.
        one.parent.traverse((o) => o.isInstancedMesh && o.count && places(one, o).forEach(({at: p}) =>
            assert.ok(Math.abs(p.x) < 1.34 && p.y < 1.56, `${id}: ${p.x} ${p.y}`)));
    }));
    one.scene.dispose();
});

test('the words: how far the enzyme runs on, both copies of the gene, position 6, the chain, the unchanged gene', () => {
    const says = (id) => words.match(new RegExp(`string\\['${id}'\\] = '(.*)';`))[1];
    assert.match(says('parttext_protein_polymerase'), /1000 to 2000 bases/);
    assert.match(says('parttext_protein_changed'), /both copies of the gene.*position 6/);
    assert.equal(says('output_protein_chain'), 'Amino acids in the chain');
    assert.match(says('about_protein'), /148 codons from start to stop in the unchanged gene/);
});

test('the moment \u201cRNA begins\u201d is not on the edge between two numbers of bases', () => ALL.forEach((v) => {
    const exact = model.moments(v).starts;
    assert.equal(...[-2e-6, 2e-6].map((off) => model.measure(model.state(exact + off, v)).bases));
}));

test('a row that is cut off has three dots before its 5 prime or 3 prime, a true end has none', async() => {
    const one = await built('protein');
    const dots = (id) => places(one, one.scene.nodes[id].children.find((o) => o.name === 'dots') || {count: 0}).map(({at: p}) => p);
    const sides = (id, middle) => [dots(id).filter((p) => p.x < middle).length, dots(id).filter((p) => p.x > middle).length];
    const seen = new Set();
    ALL.forEach((v) => {
        const times = [...Object.entries(model.moments(v)), ...Array.from({length: 120}, (_, i) => ['', (i + 0.5) / 120])];
        times.forEach(([id, turn]) => {
            one.at(turn, v);
            const s = model.state(turn, v);
            const what = `${id || turn}, setting ${v.change}`;
            // The DNA goes on at both sides, always.
            ['coding', 'template'].forEach((strand) => assert.deepEqual(sides(strand, -0.7), [3, 3], what));
            const {rna} = s.helix;
            const row = s.row === 1 && rna.length ? [rna[0].i > 1 ? 3 : 0, rna.at(-1).i < s.count ? 3 : 0] : null;
            if (row) {
                assert.deepEqual(sides('prerna', -0.7), row, `RNA, ${what}`);
                seen.add(`rna ${row}`);
            }
            if (s.letters === 1) {
                // The mRNA begins at its cap and ends with the last A of its tail.
                const list = places(one, one.scene.nodes.mrna.children[1]).filter(({matrix}) => matrix.elements[5] > 1e-3).map(({at: p}) => p.x);
                const caps = places(one, one.scene.nodes.cap.children[0]).filter(({at: p, matrix}) => p.y < 1 && matrix.elements[5] > 0.012);
                const isEnd = s.ribosome && s.ribosome.at > 10.5;
                assert.deepEqual(sides('mrna', 0.5)[0], caps.length ? 0 : 3, `mRNA, ${what}`);
                if (!s.ribosome || s.ribosome.at < 7 || isEnd) {
                    assert.equal(sides('mrna', 0.5)[1], isEnd ? 0 : 3, `mRNA, ${what}`);
                }
                dots('mrna').forEach((p) => assert.ok(p.x < Math.min(...list) || p.x > Math.max(...list), what));
                seen.add(`mrna ${sides('mrna', 0.5)}`);
            }
        });
    });
    ['rna 0,0', 'rna 3,0', 'rna 3,3', 'mrna 0,3', 'mrna 3,3', 'mrna 3,0'].forEach((kind) => assert.ok(seen.has(kind), kind));
    one.scene.dispose();
});

test('when the tail is done the readout no longer says that it is being added', () => {
    each((s) => {
        if (s.rna.tail === 200) {
            assert.notEqual(model.measure(s).doing, 5, `at ${s.time}`);
        }
    });
    assert.equal(model.measure(at('tail', {change: 0})).doing, 16);
    assert.ok(words.includes("$string['value_protein_doing_16'] = 'The mRNA is finished';"));
});

test('both ends of the chain are named while it grows', async() => {
    const one = await built('protein');
    ALL.forEach((v) => ['joined', 'bond', 'stop', 'free'].forEach((id) => {
        one.at(model.moments(v)[id], v);
        const [met, written] = [places(one, one.scene.nodes.chain.children[0]), places(one, one.scene.nodes.chain.children[2])];
        // N is three lines beside Met, C seven left of the end that grows.
        assert.equal(written.length, id === 'joined' ? 0 : 10, id);
        const low = met.reduce((a, b) => (a.at.y < b.at.y ? a : b)).at;
        if (id !== 'joined') {
            assert.equal(written.filter(({at: p}) => p.x < low.x - 0.05 && Math.abs(p.y - low.y) < 0.03).length, 7, id);
        }
    }));
    one.scene.dispose();
});
