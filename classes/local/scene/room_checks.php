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
 * Small checks that several parts of a scene share: numbers within limits, places, names, words of a list.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_checks {
    /** @var int Longest name, in characters. */
    public const MAX_NAME = 80;

    /**
     * Whether a value is a finite number.
     *
     * @param mixed $value The value.
     * @return bool
     */
    public static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }

    /**
     * Whether a value is a number within limits.
     *
     * @param mixed $value The value.
     * @param float[] $limits Least and most.
     * @return bool
     */
    public static function within($value, array $limits): bool {
        return self::is_number($value) && $value >= $limits[0] && $value <= $limits[1];
    }

    /**
     * Whether a value is a map (a JSON object; an empty one counts).
     *
     * @param mixed $value The value.
     * @return bool
     */
    public static function is_map($value): bool {
        return is_array($value) && ($value === [] || !array_is_list($value));
    }

    /**
     * Report the keys of a map that are there and are no numbers within their limits.
     *
     * @param array $map The map.
     * @param array $limits key => [least, most]
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    public static function numbers(array $map, array $limits, string $where, array &$errors): void {
        foreach ($limits as $key => $range) {
            if (array_key_exists($key, $map) && !self::within($map[$key], $range)) {
                $errors[] = get_string(
                    'scenecheck_strikes_number',
                    'mod_vrroom',
                    (object)['where' => "{$where}.{$key}", 'min' => $range[0], 'max' => $range[1]]
                );
            }
        }
    }

    /**
     * Report the keys of a map that are there and are neither true nor false.
     *
     * @param array $map The map.
     * @param string[] $keys The keys.
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    public static function switches(array $map, array $keys, string $where, array &$errors): void {
        foreach ($keys as $key) {
            if (array_key_exists($key, $map) && !is_bool($map[$key])) {
                $errors[] = get_string('scenecheck_key_true_false', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
            }
        }
    }

    /**
     * Report a key of a map that is there and is none of the words it may be.
     *
     * @param array $map The map.
     * @param string $key The key.
     * @param string[] $words What it may be.
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     * @param bool $needed Whether it must be there.
     */
    public static function word(array $map, string $key, array $words, string $where, array &$errors, bool $needed = false): void {
        if (($needed || array_key_exists($key, $map)) && !in_array($map[$key] ?? null, $words, true)) {
            $errors[] = get_string(
                'scenecheck_word',
                'mod_vrroom',
                (object)['where' => "{$where}.{$key}", 'list' => implode(', ', $words)]
            );
        }
    }

    /**
     * Report the keys of a map that are there and are no three numbers within limits.
     *
     * @param array $map The map.
     * @param array $limits key => how far from 0 each number may be
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    public static function places(array $map, array $limits, string $where, array &$errors): void {
        foreach ($limits as $key => $far) {
            if (!array_key_exists($key, $map)) {
                continue;
            }
            $place = $map[$key];
            $ok = is_array($place) && array_is_list($place) && count($place) === 3
                && !array_filter($place, fn($v) => !self::within($v, [-$far, $far]));
            if (!$ok) {
                $errors[] = get_string('scenecheck_three', 'mod_vrroom', (object)['where' => "{$where}.{$key}", 'far' => $far]);
            }
        }
    }

    /**
     * Report a name that is there and is not some words, or too many.
     *
     * @param array $map The map.
     * @param string $key The key.
     * @param string $where Where the map is, for the messages.
     * @param string[] $errors Errors, appended to.
     * @param bool $needed Whether it must be there.
     */
    public static function name(array $map, string $key, string $where, array &$errors, bool $needed = false): void {
        $name = $map[$key] ?? null;
        $ok = is_string($name) && trim($name) !== '' && \core_text::strlen($name) <= self::MAX_NAME;
        if (($needed || array_key_exists($key, $map)) && !$ok) {
            $errors[] = get_string(
                'scenecheck_handle_name',
                'mod_vrroom',
                (object)['where' => "{$where}.{$key}", 'max' => self::MAX_NAME]
            );
        }
    }

    /**
     * Report an id that leaves no room for the ending of what is heard of it.
     *
     * @param mixed $id The id.
     * @param int $longest The longest ending, in characters.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    public static function id_length($id, int $longest, string $where, array &$errors): void {
        $most = \mod_vrroom\local\packages\exhibit_view::ID_LENGTH - $longest;
        if (is_string($id) && strlen($id) > $most) {
            $errors[] = get_string('scenecheck_handle_id', 'mod_vrroom', (object)['where' => $where, 'max' => $most]);
        }
    }

    /**
     * What something is called: its name, or its id.
     *
     * @param array $one The thing.
     * @return string
     */
    public static function called(array $one): string {
        return is_string($one['name'] ?? null) && trim($one['name']) !== '' ? $one['name'] : (string)($one['id'] ?? '');
    }
}
