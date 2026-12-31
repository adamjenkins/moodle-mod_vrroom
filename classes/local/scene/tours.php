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
 * Instead of `stops` a tour may have `ways`, 2 to MAX_WAYS of {"stops": [...]}: the reply that leads to the first stop of a way
 * starts that one (a tour in two languages). A line is of one way at most. `pace`: "run", a guide who takes the visitors along
 * runs; `begins`: "arrival", the guide opens the conversation once a visitor is in the room;
 * `after`: "stay", the guide stays where the tour ended instead of going home, and where they lead somebody.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class tours {
    /** @var string[] How the visitors go along: on their own, taken along, must stay with the guide. */
    public const ALONG = ['own', 'taken', 'stay'];
    /** @var string[] How fast a guide goes who takes the visitors along. */
    public const PACES = ['walk', 'run'];
    /** @var string[] When a tour begins by itself. */
    public const BEGINS = ['arrival'];
    /** @var string[] What the guide does after the tour, other than going home. */
    public const AFTER = ['stay'];
    /** @var int Most ways of a tour that has several. */
    public const MAX_WAYS = 4;
    /** @var int Most stops of a tour, or of one of its ways. */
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
        foreach (['pace' => self::PACES, 'begins' => self::BEGINS, 'after' => self::AFTER] as $key => $known) {
            if (array_key_exists($key, $tour) && !in_array($tour[$key], $known, true)) {
                $errors[] = get_string('scenecheck_tour_' . $key, 'mod_vrroom', $a(['list' => implode(', ', $known)]));
            }
        }
        if (!array_key_exists('ways', $tour)) {
            return array_merge($errors, self::check_stops($tour['stops'] ?? null, $lines, $where, self::stop_lines($tour)));
        }
        $ways = $tour['ways'];
        if (
            array_key_exists('stops', $tour) || !is_array($ways) || !array_is_list($ways) || count($ways) < 2
            || count($ways) > self::MAX_WAYS
        ) {
            $errors[] = get_string('scenecheck_tour_ways', 'mod_vrroom', $a(['max' => self::MAX_WAYS]));
            return $errors;
        }
        $owner = [];
        foreach ($ways as $n => $way) {
            $stops = is_array($way) ? ($way['stops'] ?? null) : null;
            $found = self::check_stops($stops, $lines, $where, self::stop_lines($tour));
            // The words for a tour's stops, about this way's.
            array_push($errors, ...str_replace("{$where}.tour.stops", "{$where}.tour.ways[{$n}].stops", $found));
            foreach ($found ? [] : self::lines_of($stops, $lines) as $line) {
                if (isset($owner[$line])) {
                    $errors[] = get_string('scenecheck_tour_ways_line', 'mod_vrroom', $a(['line' => $line]));
                }
                $owner[$line] = true;
            }
        }
        return $errors;
    }

    /**
     * The stops of a tour, way by way: one way for a tour that has only stops.
     *
     * @param mixed $tour The character's `tour`.
     * @return array[] For each way its stops, as they are written.
     */
    public static function ways($tour): array {
        $ways = is_array($tour) && is_array($tour['ways'] ?? null) ? $tour['ways'] : [$tour];
        return array_values(array_map(
            fn($way) => is_array($way) && is_array($way['stops'] ?? null) ? array_values($way['stops']) : [],
            $ways
        ));
    }

    /**
     * The lines that are stops of a tour, of any of its ways.
     *
     * @param array $tour The tour.
     * @return array
     */
    private static function stop_lines(array $tour): array {
        return array_column(array_filter(array_merge(...self::ways($tour)), 'is_array'), 'line');
    }

    /**
     * The lines said on a way that holds together: its stops', and those between them and after the last.
     *
     * @param array $stops Its stops.
     * @param array $lines The dialogue lines.
     * @return string[]
     */
    private static function lines_of(array $stops, array $lines): array {
        $said = [];
        $line = $stops[0]['line'];
        while (is_string($line) && !isset($said[$line])) {
            $said[$line] = true;
            $line = $lines[$line]['replies'][0]['next'] ?? null;
        }
        return array_map('strval', array_keys($said));
    }

    /**
     * Check a row of stops.
     *
     * @param mixed $stops The stops.
     * @param array $lines The character's dialogue lines.
     * @param string $where The character, for the messages.
     * @param array $stoplines The lines that are stops, of every way.
     * @return string[] Errors
     */
    private static function check_stops($stops, array $lines, string $where, array $stoplines): array {
        $a = fn(array $more = []): \stdClass => (object)(['where' => $where] + $more);
        if (!is_array($stops) || !array_is_list($stops) || !$stops || count($stops) > self::MAX_STOPS) {
            return [get_string('scenecheck_tour_stops', 'mod_vrroom', $a(['max' => self::MAX_STOPS]))];
        }
        $errors = [];
        $used = [];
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
