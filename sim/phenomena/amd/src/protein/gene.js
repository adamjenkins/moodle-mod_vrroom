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
 * A real gene, human beta-globin (HBB), the standard genetic code, and the tRNAs that read the codons shown.
 *
 * From dev-docs phenomena/facts/24-dna-to-protein.md: the letters are Ensembl's (ENST00000335295), the code is NCBI's table 1.
 *
 * @module     vrroomsim_phenomena/protein/gene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The coding strand, 5' to 3', from the first base of the RNA to the last before the poly-A cut. */
export const HBB = 'ACATTTGCTTCTGACACAACTGTGTTCACTAGCAACCTCAAACAGACACCATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGG'
    + 'CAAGGTGAACGTGGATGAAGTTGGTGGTGAGGCCCTGGGCAGGTTGGTATCAAGGTTACAAGACAGGTTTAAGGAGACCAATAGAAACTGGGCATGTGGA'
    + 'GACAGAGAAGACTCTTGGGTTTCTGATAGGCACTGACTCTCTCTGCCTATTGGTCTATTTTCCCACCCTTAGGCTGCTGGTGGTCTACCCTTGGACCCAG'
    + 'AGGTTCTTTGAGTCCTTTGGGGATCTGTCCACTCCTGATGCTGTTATGGGCAACCCTAAGGTGAAGGCTCATGGCAAGAAAGTGCTCGGTGCCTTTAGTG'
    + 'ATGGCCTGGCTCACCTGGACAACCTCAAGGGCACCTTTGCCACACTGAGTGAGCTGCACTGTGACAAGCTGCACGTGGATCCTGAGAACTTCAGGGTGAG'
    + 'TCTATGGGACGCTTGATGTTTTCTTTCCCCTTCTTTTCTATGGTTAAGTTCATGTCATAGGAAGGGGATAAGTAACAGGGTACAGTTTAGAATGGGAAAC'
    + 'AGACGAATGATTGCATCAGTGTGGAAGTCTCAGGATCGTTTTAGTTTCTTTTATTTGCTGTTCATAACAATTGTTTTCTTTTGTTTAATTCTTGCTTTCT'
    + 'TTTTTTTTCTTCTCCGCAATTTTTACTATTATACTTAATGCCTTAACATTGTGTATAACAAAAGGAAATATCTCTGAGATACATTAAGTAACTTAAAAAA'
    + 'AAACTTTACACAGTCTGCCTAGTACATTACTATTTGGAATATATGTGTGCTTATTTGCATATTCATAATCTCCCTACTTTATTTTCTTTTATTTTTAATT'
    + 'GATACATAATCATTATACATATTTATGGGTTAAAGTGTAATGTTTTAATATGTGTACACATATTGACCAAATCAGGGTAATTTTGCATTTGTAATTTTAA'
    + 'AAAATGCTTTCTTCTTTTAATATACTTTTTTGTTTATCTTATTTCTAATACTTTCCCTAATCTCTTTCTTTCAGGGCAATAATGATACAATGTATCATGC'
    + 'CTCTTTGCACCATTCTAAAGAATAACAGTGATAATTTCTGGGTTAAGGCAATAGCAATATCTCTGCATATAAATATTTCTGCATATAAATTGTAACTGAT'
    + 'GTAAGAGGTTTCATATTGCTAATAGCAGCTACAATCCAGCTACCATTCTGCTTTTATTTTATGGTTGGGATAAGGCTGGATTATTCTGAGTCCAAGCTAG'
    + 'GCCCTTTTGCTAATCATGTTCATACCTCTTATCTTCCTCCCACAGCTCCTGGGCAACGTGCTGGTCTGTGTGCTGGCCCATCACTTTGGCAAAGAATTCA'
    + 'CCCCACCAGTGCAGGCTGCCTATCAGAAAGTGGTGGCTGGTGTGGCTAATGCCCTGGCCCACAAGTATCACTAAGCTCGCTTTCTTGCTGTCCAATTTCT'
    + 'ATTAAAGGTTCCTTTGTTCCCTAAGTCCAACTACTAAACTGGGGGATATTATGAAGGGCCTTGAGCATCTGGATTCTGCCTAATAAAAAACATTTATTTT'
    + 'CATTGCAA';

/** The introns: their first and last base, counted from 1. */
export const INTRONS = [[143, 272], [496, 1345]];

/** The first base of the start codon. */
export const START = 51;

/** What one can change: a base of the gene (counted from 1), and the codon it is in. */
export const CHANGES = [null, {base: 70, to: 'T', codon: 7}, {base: 62, to: 'A', codon: 4}, {base: 69, to: 'T', codon: 7}];

/** The code: first base down, second across, the third in the order U, C, A, G. */
const CODE = {
    U: {U: 'Phe Phe Leu Leu', C: 'Ser Ser Ser Ser', A: 'Tyr Tyr stop stop', G: 'Cys Cys stop Trp'},
    C: {U: 'Leu Leu Leu Leu', C: 'Pro Pro Pro Pro', A: 'His His Gln Gln', G: 'Arg Arg Arg Arg'},
    A: {U: 'Ile Ile Ile Met', C: 'Thr Thr Thr Thr', A: 'Asn Asn Lys Lys', G: 'Ser Ser Arg Arg'},
    G: {U: 'Val Val Val Val', C: 'Ala Ala Ala Ala', A: 'Asp Asp Glu Glu', G: 'Gly Gly Gly Gly'},
};

/** The anticodons of human tRNAs for the codons shown, 3' to 5' as they lie by a codon read 5' to 3'; I is inosine. */
export const ANTICODONS = {AUG: 'UAC', GUG: 'CAC', CAU: 'GUG', CUG: 'GAC', CUA: 'GAU', ACU: 'UGI', CCU: 'GGI', GAG: 'CUC',
    AAG: 'UUC', UCU: 'AGI', CAC: 'GUG'};

/**
 * The amino acid of a codon.
 *
 * @param {string} codon Three bases of RNA, 5' to 3'.
 * @returns {string} Its three-letter name, or stop.
 */
export const meaning = (codon) => CODE[codon[0]][codon[1]].split(' ')['UCAG'.indexOf(codon[2])];

// The base across in DNA.
export const across = (base) => ({A: 'T', T: 'A', G: 'C', C: 'G'})[base];

// The base of RNA that a base of the template takes.
export const taken = (base) => ({A: 'U', T: 'A', G: 'C', C: 'G'})[base];

/**
 * The coding strand with the chosen change.
 *
 * @param {number} change Which of CHANGES.
 * @returns {string}
 */
export const coding = (change) => {
    const one = CHANGES[change];
    return one ? HBB.slice(0, one.base - 1) + one.to + HBB.slice(one.base) : HBB;
};

/**
 * The finished mRNA, without cap and tail: made on the template, the introns taken out.
 *
 * @param {number} change Which of CHANGES.
 * @returns {string}
 */
export const messenger = (change) => {
    const made = [...coding(change)].map((base) => taken(across(base))).join('');
    return made.slice(0, INTRONS[0][0] - 1) + made.slice(INTRONS[0][1], INTRONS[1][0] - 1) + made.slice(INTRONS[1][1]);
};

/**
 * What a ribosome reads on an mRNA from the start codon to the first stop.
 *
 * @param {string} rna
 * @returns {string[]} Its codons, the stop codon last.
 */
export const read = (rna) => {
    const codons = [];
    for (let i = START - 1; i + 3 <= rna.length; i += 3) {
        codons.push(rna.slice(i, i + 3));
        if (meaning(codons.at(-1)) === 'stop') {
            break;
        }
    }
    return codons;
};
