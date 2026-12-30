<?php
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

namespace mod_vrroom\local\editor;

/**
 * A place in a task or a rule in the words of the page: "Action 3, After (seconds, 0 to 10)", where the check says
 * "actions[2].delay". The editor says it the same way before a save (amd/src/editor_words-lazy.js: the same fields).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class path_words {
    /** @var array<string, string> The lists of a task, a rule or a random order => the lang string that numbers an entry. */
    private const LISTS = ['actions' => 'logicactionno', 'hints' => 'logichint', 'cards' => 'shufflecard'];

    /** @var array<string, string> A field => the lang string that labels it in the page. */
    public const FIELDS = [
        'after' => 'logicafter',
        'amount' => 'logicamount',
        'axis' => 'logicturnaxis',
        'card' => 'shufflewhich',
        'character' => 'logicperson',
        'clip' => 'logicturnclip',
        'color' => 'logiccolor',
        'delay' => 'logicdelay',
        'fade' => 'logicfade',
        'first' => 'shufflefirst',
        'from' => 'logicfrom',
        'into' => 'logicinto',
        'item' => 'logicitem',
        'label' => 'logicbuttonlabel',
        'last' => 'shufflelast',
        'media' => 'logicmedia',
        'meter' => 'logicmeter',
        'min_interval' => 'logicmininterval',
        'objects' => 'logicobjects',
        'on' => 'logicwhen',
        'over' => 'logicover',
        'part' => 'logicturnpart',
        'pass_fraction' => 'logicpassfraction',
        'penalty' => 'logichintpenalty',
        'people' => 'logicpeople',
        'place' => 'shuffleplace',
        'points' => 'logicpoints',
        'rate' => 'logicrate',
        'reason' => 'logicreason',
        'reveal' => 'shufflereveal',
        'score_at_least' => 'logicscoreatleast',
        'shows' => 'shuffleshows',
        'shuffle' => 'shuffleorder',
        'take' => 'shuffletake',
        'target' => 'logictarget',
        'targets' => 'logictargets',
        'task' => 'shuffletask',
        'text' => 'logictext',
        'threshold' => 'logicthreshold',
        'time' => 'logictime',
        'title' => 'logictitle',
        'value' => 'logicvalue',
        'within' => 'logicwithin',
        'zone' => 'logiczone',
        'zones' => 'logiczones',
    ];

    /**
     * The words for what follows a task or a rule in a check's path.
     *
     * @param string $path Such as "actions[2].delay"; what comes after the path's end is not looked at.
     * @return string '' where the page has no word for it: never the path itself.
     */
    public static function of(string $path): string {
        preg_match('/^[a-z_]+(?:\[\d+\])?(?:\.[a-z_]+(?:\[\d+\])?)*/', ltrim($path, '.'), $whole);
        $words = [];
        $field = null;
        foreach (explode('.', $whole[0] ?? '') as $part) {
            if (preg_match('/^([a-z]+)\[(\d+)\]$/', $part, $m) && isset(self::LISTS[$m[1]])) {
                $words[] = get_string(self::LISTS[$m[1]], 'mod_vrroom', (int)$m[2] + 1);
                continue;
            }
            $name = preg_replace('/\[\d+\]$/', '', $part);
            $field = isset(self::FIELDS[$name]) ? get_string(self::FIELDS[$name], 'mod_vrroom') : $field;
        }
        return implode(', ', array_merge($words, array_filter([$field])));
    }
}
