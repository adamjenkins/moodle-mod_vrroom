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
 * Room labels (dev-docs mavr/moodle-mod_vrroom DESIGN-room-labels.md): short names a room shows in the 3D view.
 *
 * A scene may place labels (scene key labels): [{"id": "checkin", "text": "Check-in", "position": [0, 2.4, -3],
 * "size": 0.3}]. The viewer draws each as a sprite that always faces the viewer, size metres tall, and lists them in
 * the room's list view. A label names a thing ("Check-in", "Gate 7"); explanations belong in the course section's
 * summary. A label with empty text is allowed while it is being written (the story checker points at it) and is not
 * drawn. A room without labels is unchanged.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_labels {
    /** @var int Most labels a room places. */
    public const MAX_LABELS = 64;

    /** @var int Longest text of a label, in characters. */
    public const MAX_TEXT = 60;

    /** @var string A label's id: a-z, 0-9, _ and -, from a letter, at most 32 characters. */
    public const ID_PATTERN = '/^[a-z][a-z0-9_-]{0,31}$/';

    /** @var float Height of a label's text in metres when it names none. */
    public const DEFAULT_SIZE = 0.3;

    /** @var float Smallest height of a label, in metres. */
    public const MIN_SIZE = 0.05;

    /** @var float Largest height of a label, in metres. */
    public const MAX_SIZE = 3.0;

    /** @var float Farthest a label may be from the room's centre on any axis, in metres. */
    public const MAX_COORD = 1000.0;

    /**
     * Check a scene's labels: a list of at most MAX_LABELS objects {id, text, position, size?}, each id once.
     *
     * @param mixed $labels The scene's labels.
     * @param array $errors Errors, appended to.
     */
    public static function check($labels, array &$errors): void {
        if (!is_array($labels) || !array_is_list($labels) || count($labels) > self::MAX_LABELS) {
            $errors[] = 'labels must be a list of at most ' . self::MAX_LABELS . ' labels';
            return;
        }
        $seen = [];
        foreach ($labels as $i => $label) {
            $where = "labels[{$i}]";
            if (!is_array($label) || array_is_list($label)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $unknown = array_diff(array_keys($label), ['id', 'text', 'position', 'size']);
            if ($unknown) {
                $errors[] = "{$where}: unknown keys " . implode(', ', $unknown);
            }
            $id = $label['id'] ?? null;
            if (!is_string($id) || preg_match(self::ID_PATTERN, $id) !== 1) {
                $errors[] = "{$where}.id must be a-z, 0-9, _ and -, from a letter, at most 32 characters";
            } else if (isset($seen[$id])) {
                $errors[] = "{$where}.id \"{$id}\" is used by another label of the room";
            } else {
                $seen[$id] = true;
            }
            $text = $label['text'] ?? null;
            if (!is_string($text) || \core_text::strlen($text) > self::MAX_TEXT) {
                $errors[] = "{$where}.text must be text of at most " . self::MAX_TEXT . ' characters';
            }
            if (self::position($label['position'] ?? null) === null) {
                $errors[] = "{$where}.position must be 3 finite numbers, each at most " . self::MAX_COORD . ' from 0';
            }
            if (array_key_exists('size', $label) && self::size($label['size']) === null) {
                $errors[] = "{$where}.size must be a number from " . self::MIN_SIZE . ' to ' . self::MAX_SIZE;
            }
        }
    }

    /**
     * A scene's labels (none when it has no list), each with its size filled in; malformed entries left out.
     *
     * @param array $scene The scene document.
     * @return array[] [{id, text, position, size}]
     */
    public static function of(array $scene): array {
        $out = [];
        foreach (is_array($scene['labels'] ?? null) ? $scene['labels'] : [] as $label) {
            if (
                !is_array($label) || !is_string($label['id'] ?? null) || preg_match(self::ID_PATTERN, $label['id']) !== 1
                    || !is_string($label['text'] ?? null)
            ) {
                continue;
            }
            $position = self::position($label['position'] ?? null);
            if ($position === null) {
                continue;
            }
            $out[] = [
                'id' => $label['id'],
                'text' => $label['text'],
                'position' => $position,
                'size' => array_key_exists('size', $label) ? (self::size($label['size']) ?? self::DEFAULT_SIZE)
                    : self::DEFAULT_SIZE,
            ];
        }
        return $out;
    }

    /**
     * A position as three floats, or null when it is not three finite numbers within MAX_COORD of 0.
     *
     * @param mixed $position The stored position.
     * @return float[]|null
     */
    private static function position($position): ?array {
        if (!is_array($position) || !array_is_list($position) || count($position) !== 3) {
            return null;
        }
        $out = [];
        foreach ($position as $value) {
            if ((!is_int($value) && !is_float($value)) || !is_finite((float)$value) || abs($value) > self::MAX_COORD) {
                return null;
            }
            $out[] = (float)$value;
        }
        return $out;
    }

    /**
     * A size as a float, or null when it is not a number from MIN_SIZE to MAX_SIZE.
     *
     * @param mixed $size The stored size.
     * @return float|null
     */
    private static function size($size): ?float {
        if ((!is_int($size) && !is_float($size)) || !is_finite((float)$size)) {
            return null;
        }
        $size = (float)$size;
        return $size >= self::MIN_SIZE && $size <= self::MAX_SIZE ? $size : null;
    }
}
