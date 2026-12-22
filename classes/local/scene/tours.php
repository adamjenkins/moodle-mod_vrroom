<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

/**
 * A person's guided tour (DESIGN-guided-tour-2026-12-22): the key `tour` of a scene's character.
 *
 * {"along": "own"|"taken"|"stay", "stops": [{"line": <line id>, "at"?: [x, y, z]}, ...]}: how the visitors go along (on
 * their own, taken along, or must stay with the guide), and the stops in order. A stop is a line of this person's own
 * conversation. Following first replies from a stop reaches the next stop, with at most MAX_BETWEEN lines between them
 * ("Yes, a suitcase!"), and from the last stop ends the conversation. Where the guide stands is `at`, or, without it, near
 * what the line points at.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class tours {
    /** @var string[] How the visitors go along: on their own, taken along, must stay with the guide. */
    public const ALONG = ['own', 'taken', 'stay'];
    /** @var int Most stops of a tour. */
    public const MAX_STOPS = 12;
    /** @var int Most lines between two stops. */
    public const MAX_BETWEEN = 3;
    /** @var float Furthest a stop's place may be from the room's middle, in metres (as a patrol's points). */
    public const MAX_COORDINATE = 1000.0;

    /**
     * Check a character's tour against its own conversation.
     *
     * @param mixed $tour The character's `tour`.
     * @param array $lines The character's dialogue lines (line id => line), valid themselves.
     * @param string $where The character, for the messages ("characters[0]").
     * @return string[] Errors; [] means valid.
     */
    public static function check($tour, array $lines, string $where): array {
        $a = fn(array $more = []): \stdClass => (object)(['where' => $where] + $more);
        if (!is_array($tour)) {
            return [get_string('scenecheck_not_object', 'mod_vrroom', "{$where}.tour")];
        }
        $errors = [];
        if (!in_array($tour['along'] ?? null, self::ALONG, true)) {
            $errors[] = get_string('scenecheck_tour_along', 'mod_vrroom', $a(['list' => implode(', ', self::ALONG)]));
        }
        $stops = $tour['stops'] ?? null;
        if (!is_array($stops) || !array_is_list($stops) || !$stops || count($stops) > self::MAX_STOPS) {
            $errors[] = get_string('scenecheck_tour_stops', 'mod_vrroom', $a(['max' => self::MAX_STOPS]));
            return $errors;
        }
        $used = [];
        $stoplines = array_column(array_filter($stops, 'is_array'), 'line');
        foreach ($stops as $n => $stop) {
            $line = is_array($stop) ? ($stop['line'] ?? null) : null;
            if (!is_string($line) || !is_array($lines[$line] ?? null) || isset($used[$line])) {
                $errors[] = get_string('scenecheck_tour_stop_line', 'mod_vrroom', $a(['stop' => $n]));
                continue;
            }
            $used[$line] = true;
            if (array_key_exists('at', $stop) && !self::is_place($stop['at'])) {
                $errors[] = get_string('scenecheck_tour_stop_at', 'mod_vrroom', $a(['stop' => $n]));
            }
            $reached = self::leads_to($lines, $line, $stoplines);
            if ($n < count($stops) - 1) {
                $next = is_array($stops[$n + 1]) ? ($stops[$n + 1]['line'] ?? null) : null;
                // A next stop whose line is not there is told of once, as that stop's.
                if (is_string($next) && isset($lines[$next]) && $reached !== $next) {
                    $errors[] = get_string('scenecheck_tour_stop_next', 'mod_vrroom', $a(['line' => $line, 'next' => $next,
                        'max' => self::MAX_BETWEEN]));
                }
            } else if ($reached !== '') {
                $errors[] = get_string('scenecheck_tour_stop_end', 'mod_vrroom', $a(['line' => $line,
                    'max' => self::MAX_BETWEEN]));
            }
        }
        return $errors;
    }

    /**
     * A scene without the tours that do not hold together, for one that comes in from another site (a world package, a
     * course restore): an older version keeps a person's tour while its editor changes their conversation, and a newer one
     * may have rules this one does not know. The person keeps the conversation. Saving in the room editor still refuses
     * such a tour (scene_validator).
     *
     * @param array $scene The scene document.
     * @return array [the scene, the names of the people whose tour was left out (string[])]
     */
    public static function drop_broken(array $scene): array {
        $dropped = [];
        foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $i => $character) {
            if (!is_array($character) || !array_key_exists('tour', $character)) {
                continue;
            }
            $lines = $character['dialogue']['lines'] ?? null;
            if (self::check($character['tour'], is_array($lines) ? $lines : [], "characters[{$i}]")) {
                unset($scene['characters'][$i]['tour']);
                $name = $character['name'] ?? null;
                $dropped[] = is_string($name) && trim($name) !== '' ? $name : "characters[{$i}]";
            }
        }
        return [$scene, $dropped];
    }

    /**
     * Where following first replies from a stop leads: the first stop it reaches, or the end of the conversation.
     *
     * @param array $lines The dialogue lines.
     * @param string $line The stop's line.
     * @param array $stoplines The lines that are stops.
     * @return string|null A stop's line, '' for the end, or null: neither, with at most MAX_BETWEEN lines on the way.
     */
    private static function leads_to(array $lines, string $line, array $stoplines): ?string {
        for ($between = 0; $between <= self::MAX_BETWEEN; $between++) {
            $first = $lines[$line]['replies'][0] ?? null;
            if (!is_array($first)) {
                return null;
            }
            $next = $first['next'] ?? null;
            if (!is_string($next)) {
                return is_string($first['end'] ?? null) ? '' : null;
            }
            if (in_array($next, $stoplines, true)) {
                return $next;
            }
            $line = $next;
        }
        return null;
    }

    /**
     * Whether a value is a place in a room, [x, y, z] in metres.
     *
     * @param mixed $place The value.
     * @return bool
     */
    private static function is_place($place): bool {
        return is_array($place) && array_is_list($place) && count($place) === 3 && !array_filter(
            $place,
            fn($v) => !(is_int($v) || is_float($v)) || !is_finite((float)$v) || abs($v) > self::MAX_COORDINATE
        );
    }
}
