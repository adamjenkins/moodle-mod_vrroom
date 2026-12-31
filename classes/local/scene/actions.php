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

namespace mod_vrroom\local\scene;

/**
 * The names of the actions a room's data may ask for. The library itself (names, steps, timings, needs) is the viewer's
 * (vrroomruntime_builtin/actions); this is the server's list of the same names, for checking what is stored.
 * tests/js/actionslibrary.test.mjs fails when the two differ.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class actions {
    /** @var string[] What someone does while speaking. */
    public const GESTURES = ['wave', 'point', 'nod', 'shake', 'shrug', 'beckon', 'handover'];

    /** @var string[] Dances and flourishes of the whole body. */
    public const MOVES = ['wave', 'hattip', 'dab', 'horseride', 'macarena', 'letters', 'chicken', 'zombie', 'moonwalk',
        'twist', 'runningman', 'charleston', 'cancan', 'sprinkler', 'robot', 'disco', 'shuffle', 'spin', 'jump'];

    /** @var string[] What one person does to another in a scene. */
    public const ACTS = ['armhold', 'push', 'fall', 'standup', 'heldwalk', 'shove', 'stumble'];

    /**
     * A scene without the actions this version does not know, for one that comes in from a site with a newer version (a
     * world package, a course restore): a line keeps its words and loses the gesture, a cut scene loses the cue, a walker
     * does nothing at that point of the round, and a tour whose visitors go along in a way of a newer version lets them walk
     * on their own (and one with another pace or another way to begin has the ordinary one). Saving in the room editor still
     * refuses them (scene_validator).
     *
     * @param array $scene The scene document.
     * @return array [the scene, the unknown names (string[], each once)]
     */
    public static function drop_unknown(array $scene): array {
        $unknown = [];
        $known = function ($name, array $names) use (&$unknown): bool {
            // Anything but a word is no action of a newer version: left for the validator to refuse.
            if (!is_string($name) || preg_match('/^[a-z][a-z0-9_-]{0,31}$/', $name) !== 1 || in_array($name, $names, true)) {
                return true;
            }
            $unknown[$name] = true;
            return false;
        };
        foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $i => $character) {
            if (is_array($character) && !$known($character['tour']['along'] ?? null, tours::ALONG)) {
                $scene['characters'][$i]['tour']['along'] = 'own';
            }
            foreach (['pace' => tours::PACES, 'begins' => tours::BEGINS, 'after' => tours::AFTER] as $key => $names) {
                if (is_array($character) && !$known($character['tour'][$key] ?? null, $names)) {
                    unset($scene['characters'][$i]['tour'][$key]);
                }
            }
            $stops = is_array($character) ? ($character['routine']['stops'] ?? null) : null;
            $acts = array_merge(scene_validator::ROUND_ACTS, scene_validator::ROUND_GESTURES);
            foreach (is_array($stops) ? $stops : [] as $n => $stop) {
                if (is_array($stop) && !$known($stop['do'] ?? null, $acts)) {
                    unset($stop['do']);
                    $scene['characters'][$i]['routine']['stops'][$n] = $stop ?: null;
                }
            }
            $lines = is_array($character) ? ($character['dialogue']['lines'] ?? null) : null;
            foreach (is_array($lines) ? $lines : [] as $id => $line) {
                if (is_array($line) && !$known($line['gesture'] ?? null, self::GESTURES)) {
                    unset($scene['characters'][$i]['dialogue']['lines'][$id]['gesture']);
                    unset($scene['characters'][$i]['dialogue']['lines'][$id]['point']);
                }
            }
        }
        $kinds = ['act' => self::ACTS, 'gesture' => self::GESTURES, 'dance' => self::MOVES];
        foreach (is_array($scene['cutscenes'] ?? null) ? $scene['cutscenes'] : [] as $i => $cutscene) {
            $cues = is_array($cutscene) ? ($cutscene['script']['cues'] ?? null) : null;
            if (!is_array($cues) || !array_is_list($cues)) {
                continue;
            }
            $kept = array_filter($cues, function ($cue) use ($known, $kinds): bool {
                foreach (is_array($cue) ? $kinds : [] as $kind => $names) {
                    if (!$known($cue[$kind] ?? null, $names)) {
                        return false;
                    }
                }
                return true;
            });
            if (count($kept) !== count($cues)) {
                $scene['cutscenes'][$i]['script']['cues'] = array_values($kept);
            }
        }
        return [$scene, array_map('strval', array_keys($unknown))];
    }
}
