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
 * A canvas a visitor paints on.
 *
 *     {"id": "easel", "kind": "canvas", "position": [0, 1.4, -2], "width": 0.9, "height": 0.65, "surface": "canvas",
 *         "ground": "#f6f1e6", "stand": true, "file": "assets/still.jpg", "brushes": ["round", "flat"], "paints": ["#ff0000"],
 *         "keeps": "visit", "marks": [10, 50]}
 *
 * The runtime is vrroomruntime_builtin/canvasroom-lazy and canvaspaint-lazy, whose tables are these.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_canvases {
    /** @var string[] What one paints with. */
    public const BRUSHES = ['round', 'flat', 'fan', 'dry', 'knife', 'wash', 'pencil', 'charcoal', 'chalk', 'marker', 'spray',
        'eraser'];
    /** @var string[] What one paints on. */
    public const SURFACES = ['canvas', 'paper', 'board'];
    /** @var string[] How long a painting is kept: for the visit, or for the person's next visit too. */
    public const KEEPS = ['visit', 'person'];
    /** @var float[] The least and the most a canvas is wide or high, in metres. */
    public const SIZE = [0.1, 6];
    /** @var float The longest side may be this many times the short one: the picture is drawn at one scale. */
    public const LONGEST = 8;
    /** @var string The colour of the ground, when none is given. */
    public const GROUND = '#f6f1e6';
    /** @var int Most paints that lie there. */
    public const MAX_PAINTS = 60;
    /** @var int Most numbers of strokes that are heard. */
    public const MAX_MARKS = 10;
    /** @var int Most strokes of a painting. */
    public const MAX_STROKES = 3000;
    /** @var int Most canvases in a room: each has a picture of its own on the graphics card. */
    public const MAX_CANVASES = 6;
    /** @var int The longest ending of what is heard of a canvas: -strokes-3000. */
    public const ENDING = 13;

    /**
     * Check a canvas. (Its file, the picture to paint from, is checked by the scene validator.)
     *
     * @param array $item The canvas.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° picture.
     * @param string[] $errors Errors, appended to.
     */
    public static function check(array $item, string $where, bool $panorama, array &$errors): void {
        if ($panorama) {
            $errors[] = get_string('scenecheck_canvas', 'mod_vrroom', $where);
        }
        room_checks::id_length($item['id'] ?? null, self::ENDING, $where, $errors);
        $sides = [$item['width'] ?? null, $item['height'] ?? null];
        $sides = array_filter($sides, fn($side) => room_checks::within($side, self::SIZE));
        if (count($sides) < 2 || max($sides) > min($sides) * self::LONGEST) {
            $errors[] = get_string(
                'scenecheck_canvas_size',
                'mod_vrroom',
                (object)['where' => $where, 'min' => self::SIZE[0], 'max' => self::SIZE[1], 'times' => self::LONGEST]
            );
        }
        room_checks::word($item, 'surface', self::SURFACES, $where, $errors);
        room_checks::word($item, 'keeps', self::KEEPS, $where, $errors);
        room_checks::switches($item, ['stand'], $where, $errors);
        if (array_key_exists('ground', $item) && !self::is_colour($item['ground'])) {
            $errors[] = get_string('scenecheck_canvas_ground', 'mod_vrroom', $where);
        }
        if (array_key_exists('brushes', $item)) {
            $brushes = $item['brushes'];
            $known = is_array($brushes) && $brushes && array_is_list($brushes)
                && !array_filter($brushes, fn($brush) => !is_string($brush) || !in_array($brush, self::BRUSHES, true));
            if (!$known) {
                $errors[] = get_string(
                    'scenecheck_canvas_brushes',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::BRUSHES)]
                );
            }
        }
        if (array_key_exists('paints', $item)) {
            $paints = $item['paints'];
            if (
                !is_array($paints) || !array_is_list($paints) || !$paints || count($paints) > self::MAX_PAINTS
                    || array_filter($paints, fn($paint) => !self::is_colour($paint))
            ) {
                $errors[] = get_string(
                    'scenecheck_canvas_paints',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_PAINTS]
                );
            }
        }
        if (array_key_exists('marks', $item)) {
            $marks = $item['marks'];
            if (
                !is_array($marks) || !array_is_list($marks) || count($marks) > self::MAX_MARKS
                    || array_filter($marks, fn($n) => !is_int($n) || $n < 1 || $n > self::MAX_STROKES)
            ) {
                $errors[] = get_string(
                    'scenecheck_canvas_marks',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_MARKS, 'most' => self::MAX_STROKES]
                );
            }
        }
    }

    /**
     * Check what only the whole room can say: not too many canvases.
     *
     * @param array $items The room's things.
     * @param string[] $errors Errors, appended to.
     */
    public static function check_room(array $items, array &$errors): void {
        $canvases = array_filter($items, fn($item) => is_array($item) && ($item['kind'] ?? null) === 'canvas');
        if (count($canvases) > self::MAX_CANVASES) {
            $errors[] = get_string('scenecheck_canvas_many', 'mod_vrroom', self::MAX_CANVASES);
        }
    }

    /**
     * Whether a value is a colour.
     *
     * @param mixed $value The value.
     * @return bool
     */
    public static function is_colour($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/D', $value) === 1;
    }

    /**
     * What is heard of a canvas in tasks and rules (as itemEvents() of vrroomruntime_builtin/toolrules).
     *
     * @param mixed $item The thing.
     * @return string[] id => what it is called; [] for what is no canvas
     */
    public static function item_events($item): array {
        if (!is_array($item) || ($item['kind'] ?? null) !== 'canvas' || !is_string($item['id'] ?? null) || $item['id'] === '') {
            return [];
        }
        $name = room_checks::called($item);
        $events = ["{$item['id']}-begun" => get_string('canvasbegun', 'mod_vrroom', $name)];
        foreach (is_array($item['marks'] ?? null) ? $item['marks'] : [] as $n) {
            if (is_int($n)) {
                $events["{$item['id']}-strokes-{$n}"] = get_string(
                    'canvasstrokes',
                    'mod_vrroom',
                    (object)['name' => $name, 'n' => $n]
                );
            }
        }
        return $events + ["{$item['id']}-finished" => get_string('canvasfinished', 'mod_vrroom', $name)];
    }

    /**
     * A canvas of a room, by its id.
     *
     * @param mixed $scene The room.
     * @param string $id The canvas.
     * @return array|null
     */
    public static function find($scene, string $id): ?array {
        foreach (is_array($scene) && is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (is_array($item) && ($item['kind'] ?? null) === 'canvas' && ($item['id'] ?? null) === $id) {
                return $item;
            }
        }
        return null;
    }
}
