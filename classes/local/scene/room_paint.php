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
 * Paintings on the walls and the floor of a room: things of kind "paint" among its interactables.
 *
 * A painting holds lines, each {tool, colour, size, seed, points}: a tool of TOOLS, a #rrggbb colour, a thickness in whole
 * millimetres, a number that fixes its speckles and drips, and [x, y, x, y, ...] in whole millimetres from the thing's own
 * middle. The browser draws them (vrroomruntime_builtin/paint). light (above 0, at most 1) says how much of the room's
 * light the wall takes there; unlit that the wall is drawn without lights. A description (alt) as a picture's.
 *
 * Instead of lines a painting may hold one ready-made mark (mark, one of MARKS) or one word (text), each with a tool,
 * colour, size and seed as a line has, and high: how high it is, a word's capitals, in whole millimetres.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_paint {
    /** @var string[] What one paints with. */
    public const TOOLS = ['spray', 'chalk', 'brush', 'marker'];

    /** @var string[] The ready-made marks. */
    public const MARKS = ['arrow', 'cross', 'circle', 'tick', 'star', 'heart', 'question', 'footprints', 'figure0', 'figure1',
        'figure2', 'figure3', 'figure4', 'figure5', 'figure6', 'figure7', 'figure8', 'figure9'];

    /** @var int Most characters in a word. */
    public const MAX_TEXT = 60;

    /** @var int Lowest mark or word (mm). */
    public const MIN_HIGH = 20;

    /** @var int Highest mark or word (mm). */
    public const MAX_HIGH = 8000;

    /** @var int Most paintings in a room. */
    public const MAX_PAINTINGS = 60;

    /** @var int Most lines in a painting. */
    public const MAX_LINES = 300;

    /** @var int Most points in a painting, all its lines together. */
    public const MAX_POINTS = 6000;

    /** @var int Farthest a point may be from the painting's middle, sideways or upwards (mm). */
    public const MAX_REACH = 8000;

    /** @var int Thinnest line (mm). */
    public const MIN_SIZE = 2;

    /** @var int Thickest line (mm). */
    public const MAX_SIZE = 400;

    /** @var int Largest seed. */
    public const MAX_SEED = 2147483646;

    /** @var string[] The keys of a line. */
    private const LINE_KEYS = ['tool', 'colour', 'size', 'seed', 'points'];

    /**
     * Check a painting.
     *
     * @param array $item The painting.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    public static function check(array $item, string $where, array &$errors): void {
        if (array_key_exists('alt', $item) && $item['alt'] !== null && !is_string($item['alt'])) {
            $errors[] = get_string('scenecheck_alt_text', 'mod_vrroom', $where);
        }
        if (array_key_exists('light', $item)) {
            $light = $item['light'];
            if ((!is_int($light) && !is_float($light)) || !is_finite((float)$light) || $light <= 0 || $light > 1) {
                $errors[] = get_string('scenecheck_paint_light', 'mod_vrroom', $where);
            }
        }
        if (array_key_exists('unlit', $item) && !is_bool($item['unlit'])) {
            $errors[] = get_string('scenecheck_key_true_false', 'mod_vrroom', (object)['where' => $where, 'key' => 'unlit']);
        }
        if (array_key_exists('mark', $item) || array_key_exists('text', $item)) {
            self::check_made($item, $where, $errors);
            return;
        }
        $lines = $item['lines'] ?? null;
        if (!is_array($lines) || !array_is_list($lines) || !$lines || count($lines) > self::MAX_LINES) {
            $errors[] = get_string('scenecheck_paint_lines', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_LINES]);
            return;
        }
        $points = 0;
        foreach ($lines as $i => $line) {
            $at = "{$where}.lines[{$i}]";
            if (!self::line_ok($line)) {
                $errors[] = get_string('scenecheck_paint_line', 'mod_vrroom', $at);
                continue;
            }
            $points += intdiv(count($line['points']), 2);
        }
        if ($points > self::MAX_POINTS) {
            $errors[] = get_string('scenecheck_paint_points', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_POINTS]);
        }
    }

    /**
     * Check a painting that is one mark or one word.
     *
     * @param array $item The painting.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_made(array $item, string $where, array &$errors): void {
        if (count(array_intersect(['mark', 'text', 'lines'], array_keys($item))) > 1) {
            $errors[] = get_string('scenecheck_paint_one', 'mod_vrroom', $where);
        }
        if (array_key_exists('mark', $item) && !in_array($item['mark'], self::MARKS, true)) {
            $errors[] = get_string('scenecheck_paint_mark', 'mod_vrroom', $where);
        }
        if (array_key_exists('text', $item)) {
            $text = $item['text'];
            $ok = is_string($text) && trim($text) !== '' && \core_text::strlen($text) <= self::MAX_TEXT;
            if (!$ok || preg_match('/[\x00-\x1f\x7f]/', $text)) {
                $errors[] = get_string('scenecheck_paint_text', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_TEXT]);
            }
        }
        $ok = in_array($item['tool'] ?? null, self::TOOLS, true) && self::colour_ok($item['colour'] ?? null)
            && self::whole($item['size'] ?? null, self::MIN_SIZE, self::MAX_SIZE)
            && self::whole($item['seed'] ?? null, 1, self::MAX_SEED)
            && self::whole($item['high'] ?? null, self::MIN_HIGH, self::MAX_HIGH);
        if (!$ok) {
            $errors[] = get_string('scenecheck_paint_made', 'mod_vrroom', $where);
        }
    }

    /**
     * Whether a value is a #rrggbb colour.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function colour_ok($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-f]{6}$/Di', $value) === 1;
    }

    /**
     * Check how many paintings a room has.
     *
     * @param array $items The room's interactables.
     * @param string[] $errors Errors, appended to.
     */
    public static function check_room(array $items, array &$errors): void {
        $count = count(array_filter($items, fn($item) => is_array($item) && ($item['kind'] ?? null) === 'paint'));
        if ($count > self::MAX_PAINTINGS) {
            $errors[] = get_string('scenecheck_paint_many', 'mod_vrroom', self::MAX_PAINTINGS);
        }
    }

    /**
     * Whether a line is one: its keys, each as it must be, and no others.
     *
     * @param mixed $line The line.
     * @return bool
     */
    private static function line_ok($line): bool {
        if (!is_array($line) || array_diff(array_keys($line), self::LINE_KEYS)) {
            return false;
        }
        if (!in_array($line['tool'] ?? null, self::TOOLS, true)) {
            return false;
        }
        if (!self::colour_ok($line['colour'] ?? null)) {
            return false;
        }
        if (!self::whole($line['size'] ?? null, self::MIN_SIZE, self::MAX_SIZE)) {
            return false;
        }
        if (!self::whole($line['seed'] ?? null, 1, self::MAX_SEED)) {
            return false;
        }
        $points = $line['points'] ?? null;
        if (!is_array($points) || !array_is_list($points) || count($points) < 2 || count($points) % 2) {
            return false;
        }
        foreach ($points as $value) {
            if (!self::whole($value, -self::MAX_REACH, self::MAX_REACH)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a value is a whole number in a range.
     *
     * @param mixed $value The value.
     * @param int $least The least.
     * @param int $most The most.
     * @return bool
     */
    private static function whole($value, int $least, int $most): bool {
        return is_int($value) && $value >= $least && $value <= $most;
    }
}
