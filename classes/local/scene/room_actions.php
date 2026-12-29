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

use mod_vrroom\local\packages\exhibit_view;

/**
 * What a visitor's hands do with the things of a room: a handle on a thing (an interactable of kind model or grabbable).
 *
 *     "handle": {"kind": "turn", "axis": "x", "from": 0, "to": 70, "stops": [{"id": "up", "name": "Push the lever up", "at": 0},
 *         {"id": "down", "name": "Pull the lever down", "at": 70}]}
 *     "handle": {"kind": "turn", "axis": "z", "round": true, "runs": 8, "name": "Turn the pipe"}
 *
 * The runtime is vrroomruntime_builtin/handlesteps and worked. A task or rule names a stop by "<thing>-at-<stop>" (it was
 * reached or passed), and a thing that is kept turning by "<thing>-turning" and "<thing>-stopped". Only that it happened is
 * recorded, never where a hand was.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_actions {
    /** @var string[] The kinds of thing that may have a handle. */
    public const HANDLE_ITEMS = ['model', 'grabbable'];
    /** @var string[] What a handle does: turns about its axis, slides along it, or is a ring drawn out from it and pressed in. */
    public const HANDLE_KINDS = ['turn', 'slide', 'ring'];
    /** @var string[] The axes of the thing. */
    public const AXES = ['x', 'y', 'z'];
    /** @var array[] Least and most of from and to: degrees, metres, a radius in metres. */
    public const RANGES = ['turn' => [-3600, 3600], 'slide' => [-2, 2], 'ring' => [0.02, 2]];
    /** @var int[] Fewest and most stops. */
    public const STOPS = [1, 8];
    /** @var int[] Fewest and most seconds a thing goes on turning after the last push. */
    public const RUNS = [2, 60];
    /** @var int Most things that change with a handle. */
    public const MAX_MOVES = 4;
    /** @var float[] Smallest and biggest size a handle gives a thing, as a factor. */
    public const SIZE = [0.01, 20];
    /** @var float[] Least and most of a shape key. */
    public const MORPH = [-2, 2];
    /** @var int Furthest the axis may be from the thing's own place, in metres. */
    public const HINGE = 20;
    /** @var int Longest name of a stop, a part or a shape key, in characters. */
    public const MAX_NAME = 80;
    /** @var string[] What a thing that is kept turning can be in tasks and rules, after its id. */
    public const ROUND_EVENTS = ['turning', 'stopped'];

    /**
     * Check a thing's handle.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° photo.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_item(array $item, string $where, bool $panorama, array $itemids, array &$errors): void {
        if (!array_key_exists('handle', $item)) {
            return;
        }
        $handle = $item['handle'];
        if (!is_array($handle) || $handle === [] || array_is_list($handle)) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', "{$where}.handle");
            return;
        }
        if (
            !in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true) || $panorama || isset($item['physics'])
                || isset($item['line']) || isset($item['placement'])
        ) {
            $errors[] = get_string('scenecheck_handle_only', 'mod_vrroom', $where);
            return;
        }
        $id = is_string($item['id'] ?? null) ? $item['id'] : '';
        $where .= '.handle';
        $kind = $handle['kind'] ?? null;
        foreach (['kind' => self::HANDLE_KINDS, 'axis' => self::AXES] as $key => $list) {
            if (!in_array($handle[$key] ?? null, $list, true)) {
                $errors[] = get_string(
                    'scenecheck_line_oneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.{$key}", 'list' => implode(', ', $list)]
                );
            }
        }
        if (array_key_exists('part', $handle) && !self::is_name($handle['part'])) {
            $errors[] = self::name_error("{$where}.part");
        }
        if (array_key_exists('hinge', $handle) && !self::is_place($handle['hinge'])) {
            $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', "{$where}.hinge");
        }
        foreach (['round', 'spring'] as $key) {
            if (array_key_exists($key, $handle) && !is_bool($handle[$key])) {
                $errors[] = get_string('looks_bool', 'mod_vrroom', "{$where}.{$key}");
            }
        }
        if (!in_array($kind, self::HANDLE_KINDS, true)) {
            return;
        }
        if (($handle['round'] ?? false) === true) {
            self::validate_round($handle, $where, $id, $errors);
        } else {
            self::validate_ends($handle, $where, $id, $itemids, $errors);
        }
    }

    /**
     * Check a handle that has no end: kept turning.
     *
     * @param array $handle The handle.
     * @param string $where Where it is, for the messages.
     * @param string $id The thing's id.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_round(array $handle, string $where, string $id, array &$errors): void {
        $ends = array_intersect_key($handle, array_flip(['from', 'to', 'start', 'stops', 'spring', 'moves']));
        if ($handle['kind'] !== 'turn' || $ends) {
            $errors[] = get_string('scenecheck_handle_round', 'mod_vrroom', $where);
        }
        if (array_key_exists('runs', $handle) && !self::within($handle['runs'], self::RUNS)) {
            $errors[] = self::range_error("{$where}.runs", self::RUNS);
        }
        // What its button says.
        if (!self::is_name($handle['name'] ?? null)) {
            $errors[] = self::name_error("{$where}.name");
        }
        self::check_id($id, max(array_map('strlen', self::ROUND_EVENTS)) + 1, $where, $errors);
    }

    /**
     * Check a handle that goes from one end to the other.
     *
     * @param array $handle The handle.
     * @param string $where Where it is, for the messages.
     * @param string $id The thing's id.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_ends(array $handle, string $where, string $id, array $itemids, array &$errors): void {
        if (array_intersect_key($handle, ['runs' => 1, 'name' => 1])) {
            $errors[] = get_string('scenecheck_handle_runs', 'mod_vrroom', $where);
        }
        $range = self::RANGES[$handle['kind']];
        $between = null;
        foreach (['from', 'to'] as $key) {
            if (!self::within($handle[$key] ?? null, $range)) {
                $errors[] = self::range_error("{$where}.{$key}", $range);
                $between = [];
            }
        }
        if ($between === null) {
            $between = [min($handle['from'], $handle['to']), max($handle['from'], $handle['to'])];
            if ($between[0] == $between[1]) {
                $errors[] = get_string('scenecheck_handle_ends', 'mod_vrroom', $where);
            }
            if (array_key_exists('start', $handle) && !self::within($handle['start'], $between)) {
                $errors[] = self::range_error("{$where}.start", $between);
            }
        }
        $stops = $handle['stops'] ?? null;
        [$least, $most] = self::STOPS;
        if (!is_array($stops) || !array_is_list($stops) || count($stops) < $least || count($stops) > $most) {
            $errors[] = get_string(
                'scenecheck_handle_stops',
                'mod_vrroom',
                (object)['where' => $where, 'min' => $least, 'max' => $most]
            );
        } else {
            self::validate_stops($stops, "{$where}.stops", $id, $between, $errors);
        }
        if (array_key_exists('moves', $handle)) {
            self::validate_moves($handle['moves'], "{$where}.moves", $id, $itemids, $errors);
        }
    }

    /**
     * Check a handle's stops.
     *
     * @param array $stops The stops.
     * @param string $where Where they are, for the messages.
     * @param string $id The thing's id.
     * @param float[] $between Its two ends, the lower one first; [] when they are not known.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_stops(array $stops, string $where, string $id, array $between, array &$errors): void {
        $taken = [];
        $longest = 0;
        foreach ($stops as $i => $stop) {
            $here = "{$where}[{$i}]";
            if (!is_array($stop)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $here);
                continue;
            }
            $stopid = $stop['id'] ?? null;
            if (
                !is_string($stopid) || strlen($stopid) > room_lines::MAX_STOP_ID
                    || preg_match(room_lines::STOP_PATTERN, $stopid) !== 1 || isset($taken["id {$stopid}"])
            ) {
                $errors[] = get_string(
                    'scenecheck_line_stopid',
                    'mod_vrroom',
                    (object)['where' => $here, 'max' => room_lines::MAX_STOP_ID]
                );
            } else {
                $taken["id {$stopid}"] = true;
                $longest = max($longest, strlen($stopid));
            }
            if (!self::is_name($stop['name'] ?? null)) {
                $errors[] = self::name_error("{$here}.name");
            }
            $at = $stop['at'] ?? null;
            if (!self::is_number($at) || ($between && !self::within($at, $between))) {
                $errors[] = $between ? self::range_error("{$here}.at", $between)
                    : get_string('scenecheck_handle_at', 'mod_vrroom', $here);
            } else if (isset($taken['at ' . (float)$at])) {
                $errors[] = get_string('scenecheck_handle_at', 'mod_vrroom', $here);
            } else {
                $taken['at ' . (float)$at] = true;
            }
        }
        if ($longest) {
            self::check_id($id, strlen('-at-') + $longest, $where, $errors);
        }
    }

    /**
     * Check what changes with a handle.
     *
     * @param mixed $moves The list.
     * @param string $where Where it is, for the messages.
     * @param string $id The thing's id.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_moves($moves, string $where, string $id, array $itemids, array &$errors): void {
        if (!is_array($moves) || !array_is_list($moves) || count($moves) > self::MAX_MOVES) {
            $errors[] = get_string(
                'scenecheck_handle_moves',
                'mod_vrroom',
                (object)['where' => $where, 'max' => self::MAX_MOVES]
            );
            return;
        }
        foreach ($moves as $i => $move) {
            $here = "{$where}[{$i}]";
            if (!is_array($move)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $here);
                continue;
            }
            $object = $move['object'] ?? null;
            // With a shape key it is that which changes, else the thing's size.
            $morph = array_key_exists('morph', $move);
            // (A thing whose size its own handle changed would run away from the hand.)
            if (!is_string($object) || !isset($itemids[$object]) || (!$morph && $object === $id)) {
                $errors[] = get_string('scenecheck_handle_object', 'mod_vrroom', $here);
            }
            if ($morph && !self::is_name($move['morph'])) {
                $errors[] = self::name_error("{$here}.morph");
            }
            foreach (['from', 'to'] as $key) {
                $limits = $morph ? self::MORPH : self::SIZE;
                $value = $move[$key] ?? null;
                $list = !$morph && is_array($value) && array_is_list($value) && count($value) === 3 ? $value : [$value];
                if (array_filter($list, fn($v) => !self::within($v, $limits))) {
                    $errors[] = self::range_error("{$here}.{$key}", $limits);
                }
            }
        }
    }

    /**
     * Check what only the whole room can say: nothing in it may have the id of what somebody does.
     *
     * @param array $scene The room.
     * @param array $ids The ids of the room's zones, things, people and places: id => true.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_scene(array $scene, array $ids, array &$errors): void {
        foreach (array_unique(self::event_ids($scene)) as $id) {
            if (isset($ids[$id])) {
                $errors[] = get_string('scenecheck_handle_taken', 'mod_vrroom', $id);
            }
        }
    }

    /**
     * What a thing's handle can be in tasks and rules (as stepEvent() and roundEvent() of vrroomruntime_builtin/handlesteps).
     *
     * @param mixed $item The thing.
     * @return string[] id => what it is called: a stop's name, or the name and what the thing did; [] without a handle
     */
    public static function item_events($item): array {
        $handle = is_array($item) && in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true) ? ($item['handle'] ?? null) : null;
        if (!is_array($handle) || !is_string($item['id'] ?? null) || $item['id'] === '') {
            return [];
        }
        $events = [];
        if (($handle['round'] ?? false) === true) {
            $name = is_string($handle['name'] ?? null) ? $handle['name'] : $item['id'];
            foreach (self::ROUND_EVENTS as $what) {
                $events["{$item['id']}-{$what}"] = get_string("handle{$what}", 'mod_vrroom', $name);
            }
            return $events;
        }
        foreach (is_array($handle['stops'] ?? null) ? $handle['stops'] : [] as $stop) {
            if (is_array($stop) && is_string($stop['id'] ?? null)) {
                $name = is_string($stop['name'] ?? null) && trim($stop['name']) !== '' ? $stop['name'] : $stop['id'];
                $events[exhibit_view::event_id($item['id'], 'at', $stop['id'])] = $name;
            }
        }
        return $events;
    }

    /**
     * What visitors can do in a room, by its id in tasks and rules, in words.
     *
     * @param mixed $scene The room.
     * @return string[] id => name (plain text as the author wrote it)
     */
    public static function names($scene): array {
        $names = [];
        $items = is_array($scene) && is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [];
        foreach ($items as $item) {
            $names += self::item_events($item);
        }
        return $names;
    }

    /**
     * The ids of what visitors can do in a room.
     *
     * @param mixed $scene The room.
     * @return string[]
     */
    public static function event_ids($scene): array {
        return array_map('strval', array_keys(self::names($scene)));
    }

    /**
     * The longest id a thing may have, so that what is done with it still has an id of its own (a world import that renames).
     *
     * @param array $item The thing.
     * @return int
     */
    public static function max_id(array $item): int {
        $handle = $item['handle'] ?? null;
        if (!is_array($handle)) {
            return exhibit_view::ID_LENGTH;
        }
        $longest = 0;
        foreach (is_array($handle['stops'] ?? null) ? $handle['stops'] : [] as $stop) {
            $longest = max($longest, is_array($stop) && is_string($stop['id'] ?? null) ? strlen($stop['id']) : 0);
        }
        // Never less than the longest stop's id leaves.
        $longest = min($longest, room_lines::MAX_STOP_ID) + strlen('-at-');
        return exhibit_view::ID_LENGTH - max($longest, max(array_map('strlen', self::ROUND_EVENTS)) + 1);
    }

    /**
     * Report a thing's id that leaves no room for what is done with it.
     *
     * @param string $id The thing's id.
     * @param int $longest The longest ending of its events, in characters.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_id(string $id, int $longest, string $where, array &$errors): void {
        $most = exhibit_view::ID_LENGTH - $longest;
        if (strlen($id) > $most) {
            $errors[] = get_string('scenecheck_handle_id', 'mod_vrroom', (object)['where' => $where, 'max' => $most]);
        }
    }

    /**
     * The message for a number out of its limits.
     *
     * @param string $where Where it is.
     * @param float[] $limits Least and most.
     * @return string
     */
    private static function range_error(string $where, array $limits): string {
        return get_string(
            'scenecheck_strikes_number',
            'mod_vrroom',
            ['where' => $where, 'min' => $limits[0], 'max' => $limits[1]]
        );
    }

    /**
     * The message for a name that is missing or too long.
     *
     * @param string $where Where it is.
     * @return string
     */
    private static function name_error(string $where): string {
        return get_string('scenecheck_handle_name', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_NAME]);
    }

    /**
     * Whether a value is a name: some words, not too many.
     *
     * @param mixed $name The value.
     * @return bool
     */
    private static function is_name($name): bool {
        return is_string($name) && trim($name) !== '' && \core_text::strlen($name) <= self::MAX_NAME;
    }

    /**
     * Whether a value is a place on or near the thing.
     *
     * @param mixed $place The value.
     * @return bool
     */
    private static function is_place($place): bool {
        return is_array($place) && array_is_list($place) && count($place) === 3
            && !array_filter($place, fn($v) => !self::within($v, [-self::HINGE, self::HINGE]));
    }

    /**
     * Whether a value is a number within limits.
     *
     * @param mixed $value The value.
     * @param float[] $limits Least and most.
     * @return bool
     */
    private static function within($value, array $limits): bool {
        return self::is_number($value) && $value >= $limits[0] && $value <= $limits[1];
    }

    /**
     * Whether a value is a finite int or float.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }
}
