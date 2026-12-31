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
 * What a visitor's hands and body do in a room: a handle on a thing (an interactable of kind model or grabbable), how a thing is
 * held while it is carried, a hand kept beside it, what lies on it, and what the body itself does.
 *
 *     "handle": {"kind": "turn", "axis": "x", "from": 0, "to": 70, "stops": [{"id": "up", "name": "Push the lever up", "at": 0},
 *         {"id": "down", "name": "Pull the lever down", "at": 70}]}
 *     "handle": {"kind": "turn", "axis": "z", "round": true, "runs": 8, "name": "Turn the pipe"}
 *
 *     "held": {"level": {"tilted": 20, "spilt": 40}, "fast": 0.9, "tips": [{"way": "away", "name": "Nod"}],
 *         "shield": {"left": "Hand to the left", "right": "Hand to the right"}, "names": {"hasty": "Hurry with the tray"}}
 *     "with": "tray"
 *     "button": "Pull the bell rope"
 *     "gestures": [{"id": "duck", "is": "ducked", "name": "Get down", "after": "Stand up", "zone": "mirror"},
 *         {"id": "flutes-in", "is": "toward", "at": "flutes", "name": "Bring in the flutes"}] (of the room)
 *     "shadow": {"id": "beam", "lamp": [0, 1.5, 3], "near": 1.2,
 *         "sheet": {"position": [0, 2, -4], "rotation": [0, 0, 0], "size": [5, 3]},
 *         "hands": {"two": "Hold up both hands"},
 *         "things": [{"object": "dog", "near": "Hold the dog near the lamp"}]} (of the room)
 *
 * The runtime is vrroomruntime_builtin/handlesteps and worked, held and heldthings, bodymoves, lieswith. A task or rule names a
 * stop by "<thing>-at-<stop>" (it was reached or passed), a thing that is kept turning by "<thing>-turning" and
 * "<thing>-stopped", a thing carried by "<thing>-tilted", "-level", "-spilt", "-hasty" and "-tipped-<way>", a hand beside it by
 * "<thing>-shield-left", "-right" and "-off", what the body does by "<gesture>" and "<gesture>-over", and what is held into the
 * light of the lamp by "<shadow>-<thing>-near", "-far" and "-off", "<shadow>-hands-one", "-two" and "-off". Only that it happened
 * is recorded, never where a hand or a head was.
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

    /** @var int[][] Least and most degrees at which a thing that is carried counts as tilted and as spilt. */
    public const LEVEL = ['tilted' => [5, 60], 'spilt' => [10, 100]];
    /** @var int[] What they are when the author has not said. */
    public const LEVEL_USUAL = ['tilted' => 20, 'spilt' => 40];
    /** @var float[] Slowest and fastest hand (m/s) that can be called hasty. */
    public const FAST = [0.3, 3];
    /** @var string[] The ways a thing in the hand can be tipped, turned or lifted. */
    public const TIPS = ['away', 'back', 'left', 'right', 'turned', 'raised', 'lowered'];
    /** @var string[] The sides of a thing a hand can be kept at, as seen by who holds it or stands before it. */
    public const SHIELD = ['left', 'right'];
    /** @var string[] What names of its own a carried thing's mishaps can have, and what each needs. */
    public const HELD_NAMES = ['tilted' => 'level', 'spilt' => 'level', 'hasty' => 'fast'];
    /** @var int Most things that lie on one. */
    public const MAX_LYING = 12;
    /** @var string[] What the body and the hands can do. */
    public const GESTURES = ['ducked', 'leaned-left', 'leaned-right', 'arms-up', 'arms-down', 'arms-out', 'toward', 'wave',
        'still'];
    /** @var string[] Those done in a moment: nothing says that they are over. */
    public const GESTURES_MOMENT = ['arms-down', 'toward', 'wave'];
    /** @var int Most gestures of a room. */
    public const MAX_GESTURES = 12;
    /** @var float[] Fewest and most seconds a gesture must last. */
    public const GESTURE_FOR = [0.2, 10];
    /** @var float[] The easiest and the hardest: how many times as far as usual one must go. */
    public const GESTURE_EASE = [0.5, 1.5];
    /** @var int Longest id of a room's shadow play, and of a thing in it: what is done there has an id of both. */
    public const SHADOW_ID = 20;
    /** @var int Longest id of a thing whose shadow counts. */
    public const SHADOW_THING_ID = 38;
    /** @var int Most things whose shadows count. */
    public const MAX_SHADOWS = 12;
    /** @var float[] Smallest and biggest side of the sheet, in metres. */
    public const SHEET = [0.2, 50];
    /** @var int Furthest lamp and sheet may be from the room's middle along each axis, in metres. */
    public const SHADOW_FURTHEST = 1000;
    /** @var float Least distance of the lamp from the sheet, in metres. */
    public const LAMP_FROM_SHEET = 0.5;
    /** @var float[] Least and most metres from the lamp at which a thing counts as near it. */
    public const SHADOW_NEAR = [0.2, 10];
    /** @var float What that is when the author has not said. */
    public const SHADOW_NEAR_USUAL = 1.2;
    /** @var string[][] What is held into the light, how, each with a name of its own. */
    public const SHADOW_WAYS = ['thing' => ['near', 'far'], 'hands' => ['one', 'two']];

    /**
     * Check what hands do with a thing: its handle, how it is held, what it lies on and what its button says.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° photo.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_item(array $item, string $where, bool $panorama, array $itemids, array &$errors): void {
        if (array_key_exists('button', $item) && !self::is_name($item['button'])) {
            $errors[] = self::name_error("{$where}.button");
        }
        self::validate_with($item, $where, $panorama, $itemids, $errors);
        self::validate_held($item, $where, $panorama, $errors);
        self::validate_handle($item, $where, $panorama, $itemids, $errors);
    }

    /**
     * Check what a thing lies on.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° photo.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_with(array $item, string $where, bool $panorama, array $itemids, array &$errors): void {
        if (!array_key_exists('with', $item)) {
            return;
        }
        if (
            !in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true) || $panorama || isset($item['physics'])
                || isset($item['line']) || isset($item['placement'])
        ) {
            $errors[] = get_string('scenecheck_with_only', 'mod_vrroom', $where);
            return;
        }
        $on = $item['with'];
        if (!is_string($on) || !isset($itemids[$on]) || $on === ($item['id'] ?? null)) {
            $errors[] = get_string('scenecheck_with_object', 'mod_vrroom', $where);
        }
    }

    /**
     * Check how a thing is held.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° photo.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_held(array $item, string $where, bool $panorama, array &$errors): void {
        if (!array_key_exists('held', $item)) {
            return;
        }
        $held = $item['held'];
        if (!is_array($held) || $held === [] || array_is_list($held)) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', "{$where}.held");
            return;
        }
        // A hand can be kept beside a thing that only stands there; all else is done with what is carried.
        $carried = is_array($item['physics'] ?? null) && scene_validator::carryable($item['physics']);
        if (
            !in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true) || $panorama || isset($item['placement'])
                || (!$carried && array_diff(array_keys($held), ['shield']))
        ) {
            $errors[] = get_string('scenecheck_held_only', 'mod_vrroom', $where);
            return;
        }
        $where .= '.held';
        if (!array_intersect_key($held, ['level' => 1, 'fast' => 1, 'tips' => 1, 'shield' => 1])) {
            $errors[] = get_string('scenecheck_held_empty', 'mod_vrroom', $where);
        }
        if (array_key_exists('level', $held)) {
            self::validate_level($held['level'], "{$where}.level", $errors);
        }
        if (array_key_exists('fast', $held) && !self::within($held['fast'], self::FAST)) {
            $errors[] = self::range_error("{$where}.fast", self::FAST);
        }
        if (array_key_exists('tips', $held)) {
            self::validate_tips($held['tips'], "{$where}.tips", $errors);
        }
        if (array_key_exists('shield', $held)) {
            $shield = $held['shield'];
            if (!is_array($shield) || $shield === [] || array_diff(array_keys($shield), self::SHIELD)) {
                $errors[] = get_string('scenecheck_held_shield', 'mod_vrroom', "{$where}.shield");
            } else {
                foreach ($shield as $side => $name) {
                    if (!self::is_name($name)) {
                        $errors[] = self::name_error("{$where}.shield.{$side}");
                    }
                }
            }
        }
        if (array_key_exists('names', $held)) {
            $names = $held['names'];
            $may = array_keys(array_filter(self::HELD_NAMES, fn($needs) => array_key_exists($needs, $held)));
            if (!is_array($names) || array_diff(array_keys($names), $may)) {
                $errors[] = get_string('scenecheck_held_names', 'mod_vrroom', "{$where}.names");
            } else {
                foreach ($names as $what => $name) {
                    if (!self::is_name($name)) {
                        $errors[] = self::name_error("{$where}.names.{$what}");
                    }
                }
            }
        }
        $id = is_string($item['id'] ?? null) ? $item['id'] : '';
        if ($longest = self::longest_held($held)) {
            self::check_id($id, $longest, $where, $errors);
        }
    }

    /**
     * Check from where on a carried thing is tilted, and spilt.
     *
     * @param mixed $level The two limits, or true for the usual ones.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_level($level, string $where, array &$errors): void {
        if ($level === true) {
            return;
        }
        // An empty object is read as an empty list: the usual limits.
        if (!is_array($level) || ($level !== [] && array_is_list($level))) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
            return;
        }
        $wrong = false;
        foreach (self::LEVEL as $key => $limits) {
            if (array_key_exists($key, $level) && !self::within($level[$key], $limits)) {
                $errors[] = self::range_error("{$where}.{$key}", $limits);
                $wrong = true;
            }
        }
        $level += self::LEVEL_USUAL;
        if (!$wrong && $level['spilt'] <= $level['tilted']) {
            $errors[] = get_string('scenecheck_held_spilt', 'mod_vrroom', $where);
        }
    }

    /**
     * Check the ways a thing in the hand is tipped.
     *
     * @param mixed $tips The list.
     * @param string $where Where it is, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_tips($tips, string $where, array &$errors): void {
        if (!is_array($tips) || !array_is_list($tips) || !$tips) {
            $errors[] = get_string('scenecheck_held_tips', 'mod_vrroom', (object)['where' => $where,
                'list' => implode(', ', self::TIPS)]);
            return;
        }
        $taken = [];
        foreach ($tips as $i => $tip) {
            $way = is_array($tip) ? ($tip['way'] ?? null) : null;
            if (!in_array($way, self::TIPS, true) || isset($taken[$way])) {
                $errors[] = get_string('scenecheck_held_tips', 'mod_vrroom', (object)['where' => "{$where}[{$i}]",
                    'list' => implode(', ', self::TIPS)]);
                continue;
            }
            $taken[$way] = true;
            if (!self::is_name($tip['name'] ?? null)) {
                $errors[] = self::name_error("{$where}[{$i}].name");
            }
        }
    }

    /**
     * Check a room's gestures.
     *
     * @param array $scene The room.
     * @param callable $checkid Checks and notes an id: fn(id, where).
     * @param array $zoneids The room's zones: id => true.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_gestures(array $scene, callable $checkid, array $zoneids, array &$errors): void {
        if (!array_key_exists('gestures', $scene)) {
            return;
        }
        $gestures = $scene['gestures'];
        if (!is_array($gestures) || !array_is_list($gestures) || count($gestures) > self::MAX_GESTURES) {
            $errors[] = get_string('scenecheck_gestures', 'mod_vrroom', self::MAX_GESTURES);
            return;
        }
        foreach ($gestures as $i => $gesture) {
            $where = "gestures[{$i}]";
            if (!is_array($gesture)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($gesture['id'] ?? null, $where);
            if (is_string($gesture['id'] ?? null)) {
                self::check_id($gesture['id'], strlen('-over'), $where, $errors);
            }
            if (!in_array($gesture['is'] ?? null, self::GESTURES, true)) {
                $errors[] = get_string('scenecheck_line_oneof', 'mod_vrroom', (object)['where' => "{$where}.is",
                    'list' => implode(', ', self::GESTURES)]);
            }
            if (!self::is_name($gesture['name'] ?? null)) {
                $errors[] = self::name_error("{$where}.name");
            }
            if (array_key_exists('after', $gesture) && !self::is_name($gesture['after'])) {
                $errors[] = self::name_error("{$where}.after");
            }
            if (($gesture['is'] ?? null) === 'toward') {
                $at = $gesture['at'] ?? null;
                if (!is_string($at) || !isset(room_places::pointable($scene)[$at])) {
                    $errors[] = get_string('scenecheck_gesture_at', 'mod_vrroom', $where);
                }
            }
            $zone = $gesture['zone'] ?? null;
            if ($zone !== null && (!is_string($zone) || !isset($zoneids[$zone]))) {
                $errors[] = get_string('scenecheck_zone_does_name_zone', 'mod_vrroom', $where);
            }
            foreach (['for' => self::GESTURE_FOR, 'ease' => self::GESTURE_EASE] as $key => $limits) {
                if (array_key_exists($key, $gesture) && !self::within($gesture[$key], $limits)) {
                    $errors[] = self::range_error("{$where}.{$key}", $limits);
                }
            }
        }
    }

    /**
     * Check a room's shadow play: a lamp, a sheet, and what is held between them.
     *
     * @param array $scene The room.
     * @param bool $panorama Whether it is a 360° photo (nothing is held there).
     * @param callable $checkid Checks and notes an id: fn(id, where).
     * @param string[] $errors Errors, appended to.
     */
    public static function validate_shadow(array $scene, bool $panorama, callable $checkid, array &$errors): void {
        if (!array_key_exists('shadow', $scene)) {
            return;
        }
        $shadow = $scene['shadow'];
        if ($panorama || !is_array($shadow) || $shadow === [] || array_is_list($shadow)) {
            $errors[] = get_string('scenecheck_shadow', 'mod_vrroom');
            return;
        }
        $id = $shadow['id'] ?? null;
        $checkid($id, 'shadow');
        if (is_string($id) && strlen($id) > self::SHADOW_ID) {
            $errors[] = get_string('scenecheck_handle_id', 'mod_vrroom', (object)['where' => 'shadow', 'max' => self::SHADOW_ID]);
        }
        self::validate_light($shadow, $errors);
        if (!array_intersect_key($shadow, ['hands' => 1, 'things' => 1])) {
            $errors[] = get_string('scenecheck_shadow_empty', 'mod_vrroom');
        }
        if (array_key_exists('hands', $shadow)) {
            self::validate_ways($shadow['hands'], 'hands', 'shadow.hands', $errors);
        }
        if (array_key_exists('things', $shadow)) {
            self::validate_casters($shadow['things'], $scene, $errors);
        }
    }

    /**
     * Check where the lamp and the sheet are.
     *
     * @param array $shadow The shadow play.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_light(array $shadow, array &$errors): void {
        $far = self::SHADOW_FURTHEST;
        $sheet = is_array($shadow['sheet'] ?? null) ? $shadow['sheet'] : [];
        $size = $sheet['size'] ?? null;
        $ok = true;
        $places = ['shadow.lamp' => $shadow['lamp'] ?? null, 'shadow.sheet.position' => $sheet['position'] ?? null,
            'shadow.sheet.rotation' => $sheet['rotation'] ?? [0, 0, 0]];
        foreach ($places as $where => $place) {
            if (!self::is_place($place, $far)) {
                $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', $where);
                $ok = false;
            }
        }
        if (
            !is_array($size) || !array_is_list($size) || count($size) !== 2
                || array_filter($size, fn($side) => !self::within($side, self::SHEET))
        ) {
            $errors[] = get_string('scenecheck_shadow_size', 'mod_vrroom', (object)['min' => self::SHEET[0],
                'max' => self::SHEET[1]]);
        }
        $near = $shadow['near'] ?? self::SHADOW_NEAR_USUAL;
        if (!self::within($near, self::SHADOW_NEAR)) {
            $errors[] = self::range_error('shadow.near', self::SHADOW_NEAR);
        }
        if (!$ok) {
            return;
        }
        // Which way the sheet faces: along z, turned about z, y and x (three.js, order XYZ).
        [$x, $y] = array_map('deg2rad', $places['shadow.sheet.rotation']);
        $faces = [sin($y), -sin($x) * cos($y), cos($x) * cos($y)];
        $from = array_map(fn($a, $b) => $a - $b, $shadow['lamp'], $sheet['position']);
        if (abs(array_sum(array_map(fn($a, $b) => $a * $b, $faces, $from))) < self::LAMP_FROM_SHEET) {
            $errors[] = get_string('scenecheck_shadow_lamp', 'mod_vrroom', self::LAMP_FROM_SHEET);
        } else if (self::within($near, self::SHADOW_NEAR) && $near >= sqrt(array_sum(array_map(fn($v) => $v * $v, $from)))) {
            $errors[] = get_string('scenecheck_shadow_near', 'mod_vrroom');
        }
    }

    /**
     * Check the names of what is held into the light: at least one, and no other.
     *
     * @param mixed $names The names by how it is held.
     * @param string $what thing or hands.
     * @param string $where Where they are, for the messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_ways($names, string $what, string $where, array &$errors): void {
        $ways = self::SHADOW_WAYS[$what];
        $other = $what === 'thing' ? ['object'] : [];
        if (!is_array($names) || !array_intersect_key($names, array_flip($ways)) || array_diff(array_keys($names), $ways, $other)) {
            $errors[] = get_string('scenecheck_shadow_ways', 'mod_vrroom', (object)['where' => $where,
                'list' => implode(', ', $ways)]);
            return;
        }
        foreach ($ways as $way) {
            if (array_key_exists($way, $names) && !self::is_name($names[$way])) {
                $errors[] = self::name_error("{$where}.{$way}");
            }
        }
    }

    /**
     * Check the things whose shadows count.
     *
     * @param mixed $things The list.
     * @param array $scene The room.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_casters($things, array $scene, array &$errors): void {
        if (!is_array($things) || !array_is_list($things) || !$things || count($things) > self::MAX_SHADOWS) {
            $errors[] = get_string('scenecheck_shadow_things', 'mod_vrroom', self::MAX_SHADOWS);
            return;
        }
        $may = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (
                is_array($item) && is_string($item['id'] ?? null) && in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true)
                    && !isset($item['placement'])
            ) {
                $may[$item['id']] = true;
            }
        }
        foreach ($things as $i => $thing) {
            $where = "shadow.things[{$i}]";
            $object = is_array($thing) ? ($thing['object'] ?? null) : null;
            if (!is_string($object) || !isset($may[$object]) || $object === 'hands') {
                $errors[] = get_string('scenecheck_shadow_object', 'mod_vrroom', $where);
                continue;
            }
            // Each once.
            unset($may[$object]);
            if (strlen($object) > self::SHADOW_THING_ID) {
                $errors[] = get_string('scenecheck_handle_id', 'mod_vrroom', (object)['where' => $where,
                    'max' => self::SHADOW_THING_ID]);
            }
            self::validate_ways($thing, 'thing', $where, $errors);
        }
    }

    /**
     * Check a thing's handle itself.
     *
     * @param array $item The thing.
     * @param string $where Where it is, for the messages.
     * @param bool $panorama Whether the room is a 360° photo.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_handle(array $item, string $where, bool $panorama, array $itemids, array &$errors): void {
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
            // A thing whose size its own handle changed would run away from the hand.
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
        // A gesture is heard by its own id, which is among those of the room: only its end is new.
        $made = array_map(fn($gesture) => "{$gesture['id']}-over", array_filter(
            self::gestures_of($scene),
            fn($gesture) => !in_array($gesture['is'] ?? null, self::GESTURES_MOMENT, true)
        ));
        $made = array_merge($made, array_map('strval', array_keys(self::shadow_events($scene))));
        foreach (room_tools::lanes_of($scene) as $lane) {
            $made = array_merge($made, array_map('strval', array_keys(room_tools::lane_events($lane))));
        }
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            $made = array_merge($made, array_map('strval', array_keys(self::item_events($item))));
        }
        foreach (array_unique($made) as $id) {
            if (isset($ids[$id])) {
                $errors[] = get_string('scenecheck_handle_taken', 'mod_vrroom', $id);
            }
        }
        // Nothing lies on what lies on something itself, and not too much on one thing.
        $items = array_filter(is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [], fn($item) => is_array($item)
            && is_string($item['with'] ?? null) && is_string($item['id'] ?? null));
        $lying = array_column($items, 'with', 'id');
        foreach (array_count_values($lying) as $on => $count) {
            if ($count > self::MAX_LYING) {
                $errors[] = get_string('scenecheck_with_many', 'mod_vrroom', (object)['id' => $on, 'max' => self::MAX_LYING]);
            }
        }
        foreach ($items as $i => $item) {
            // What names itself has been told so already.
            if (isset($lying[$item['with']]) && $item['with'] !== $item['id']) {
                $errors[] = get_string('scenecheck_with_twice', 'mod_vrroom', "interactables[{$i}]");
            }
        }
    }

    /**
     * A room's gestures: those that have an id.
     *
     * @param mixed $scene The room.
     * @return array[]
     */
    public static function gestures_of($scene): array {
        $gestures = is_array($scene) && is_array($scene['gestures'] ?? null) ? $scene['gestures'] : [];
        return array_values(array_filter($gestures, fn($gesture) => is_array($gesture) && is_string($gesture['id'] ?? null)
            && $gesture['id'] !== ''));
    }

    /**
     * What a gesture is in tasks and rules (as moveEvents() of vrroomruntime_builtin/bodymoves).
     *
     * @param array $gesture The gesture, one of gestures_of().
     * @return string[] id => what it is called
     */
    public static function gesture_events(array $gesture): array {
        $words = fn($value) => is_string($value) && trim($value) !== '' ? $value : null;
        $name = $words($gesture['name'] ?? null) ?? $gesture['id'];
        if (in_array($gesture['is'] ?? null, self::GESTURES_MOMENT, true)) {
            return [$gesture['id'] => $name];
        }
        return [$gesture['id'] => $name,
            "{$gesture['id']}-over" => $words($gesture['after'] ?? null) ?? get_string('gestureover', 'mod_vrroom', $name)];
    }

    /**
     * What is held into the light of a room's lamp: by its id in the events, a thing's or "hands".
     *
     * @param mixed $scene The room.
     * @return array[] id => ['name' => the thing's name, or '' for the hands, 'ways' => [near, far, one or two => its button]]
     */
    public static function casters($scene): array {
        $shadow = is_array($scene) && is_array($scene['shadow'] ?? null) ? $scene['shadow'] : [];
        if (!is_string($shadow['id'] ?? null) || $shadow['id'] === '') {
            return [];
        }
        $things = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (is_array($item) && is_string($item['id'] ?? null)) {
                $things[$item['id']] = is_string($item['name'] ?? null) && trim($item['name']) !== '' ? $item['name'] : $item['id'];
            }
        }
        $waysof = fn($names, $what) => array_filter(
            array_intersect_key(is_array($names) ? $names : [], array_flip(self::SHADOW_WAYS[$what])),
            fn($name) => is_string($name) && trim($name) !== ''
        );
        $casters = [];
        foreach (is_array($shadow['things'] ?? null) ? $shadow['things'] : [] as $thing) {
            $object = is_array($thing) ? ($thing['object'] ?? null) : null;
            if (is_string($object) && isset($things[$object]) && ($ways = $waysof($thing, 'thing'))) {
                $casters[$object] = ['name' => $things[$object], 'ways' => $ways];
            }
        }
        if ($ways = $waysof($shadow['hands'] ?? null, 'hands')) {
            $casters['hands'] = ['name' => '', 'ways' => $ways];
        }
        return $casters;
    }

    /**
     * What is held into the light can be in tasks and rules (as shadowEvents() of vrroomruntime_builtin/shadowplay).
     *
     * @param mixed $scene The room.
     * @param string|null $caster Only what is done with this one of casters().
     * @return string[] id => what it is called
     */
    public static function shadow_events($scene, ?string $caster = null): array {
        $events = [];
        foreach (self::casters($scene) as $id => $one) {
            if ($caster !== null && $caster !== (string)$id) {
                continue;
            }
            foreach ($one['ways'] as $way => $name) {
                $events["{$scene['shadow']['id']}-{$id}-{$way}"] = $name;
            }
            $events["{$scene['shadow']['id']}-{$id}-off"] = $one['name'] === '' ? get_string('shadowhandsoff', 'mod_vrroom')
                : get_string('shadowoff', 'mod_vrroom', $one['name']);
        }
        return $events;
    }

    /**
     * What is done with a thing in the hand can be in tasks and rules (as heldEvents() of vrroomruntime_builtin/held).
     *
     * @param array $item The thing, of a kind that can be held.
     * @return string[] id => what it is called
     */
    private static function held_events(array $item): array {
        $held = is_array($item['held'] ?? null) ? $item['held'] : [];
        $id = $item['id'];
        $words = fn($value, string $else) => is_string($value) && trim($value) !== '' ? $value : $else;
        $thing = $words($item['name'] ?? null, $id);
        $names = is_array($held['names'] ?? null) ? $held['names'] : [];
        $events = [];
        if (isset($held['level']) && $held['level'] !== false) {
            foreach (['tilted', 'level', 'spilt'] as $what) {
                $events["{$id}-{$what}"] = $words($names[$what] ?? null, get_string("held{$what}", 'mod_vrroom', $thing));
            }
        }
        if (isset($held['fast'])) {
            $events["{$id}-hasty"] = $words($names['hasty'] ?? null, get_string('heldhasty', 'mod_vrroom', $thing));
        }
        foreach (is_array($held['tips'] ?? null) ? $held['tips'] : [] as $tip) {
            if (is_array($tip) && in_array($tip['way'] ?? null, self::TIPS, true)) {
                $events["{$id}-tipped-{$tip['way']}"] = $words($tip['name'] ?? null, "{$thing}: {$tip['way']}");
            }
        }
        $shield = array_intersect_key(is_array($held['shield'] ?? null) ? $held['shield'] : [], array_flip(self::SHIELD));
        foreach ($shield as $side => $name) {
            $events["{$id}-shield-{$side}"] = $words($name, "{$thing}: {$side}");
        }
        if ($shield) {
            $events["{$id}-shield-off"] = get_string('heldshieldoff', 'mod_vrroom', $thing);
        }
        return $events;
    }

    /**
     * The longest ending of what is done with a thing in the hand.
     *
     * @param array $held How it is held.
     * @return int
     */
    private static function longest_held(array $held): int {
        $events = array_map('strval', array_keys(self::held_events(['id' => 'x', 'name' => 'x', 'held' => $held])));
        return $events ? max(array_map('strlen', $events)) - 1 : 0;
    }

    /**
     * What is done with a thing can be in tasks and rules: with its handle (as stepEvent() and roundEvent() of
     * vrroomruntime_builtin/handlesteps), in the hand, with a tool, or on a canvas.
     *
     * @param mixed $item The thing.
     * @return string[] id => what it is called: a stop's name, or the name and what the thing did; [] when hands do nothing with it
     */
    public static function item_events($item): array {
        if (!is_array($item) || !is_string($item['id'] ?? null) || $item['id'] === '') {
            return [];
        }
        $others = room_tools::item_events($item) + room_canvases::item_events($item);
        if (!in_array($item['kind'] ?? null, self::HANDLE_ITEMS, true)) {
            return $others;
        }
        return self::handle_events($item) + self::held_events($item) + $others;
    }

    /**
     * What a thing's handle can be in tasks and rules.
     *
     * @param array $item The thing, of a kind that can have one.
     * @return string[] id => what it is called
     */
    private static function handle_events(array $item): array {
        $handle = $item['handle'] ?? null;
        if (!is_array($handle)) {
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
        foreach (self::gestures_of($scene) as $gesture) {
            $names += self::gesture_events($gesture);
        }
        foreach (room_tools::lanes_of($scene) as $lane) {
            $names += room_tools::lane_events($lane);
        }
        return $names + self::shadow_events($scene);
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
     * @param array $item The thing, a gesture or a lane.
     * @return int
     */
    public static function max_id(array $item): int {
        if (isset($item['is'])) {
            return exhibit_view::ID_LENGTH - strlen('-over');
        }
        $handle = $item['handle'] ?? null;
        $most = exhibit_view::ID_LENGTH - max(
            self::longest_held(is_array($item['held'] ?? null) ? $item['held'] : []),
            room_tools::longest_ending($item),
            ($item['kind'] ?? null) === 'canvas' ? room_canvases::ENDING : 0
        );
        if (!is_array($handle)) {
            return $most;
        }
        $longest = 0;
        foreach (is_array($handle['stops'] ?? null) ? $handle['stops'] : [] as $stop) {
            $longest = max($longest, is_array($stop) && is_string($stop['id'] ?? null) ? strlen($stop['id']) : 0);
        }
        // Never less than the longest stop's id leaves.
        $longest = min($longest, room_lines::MAX_STOP_ID) + strlen('-at-');
        return min($most, exhibit_view::ID_LENGTH - max($longest, max(array_map('strlen', self::ROUND_EVENTS)) + 1));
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
     * Whether a value is a place on or near the thing, or in the room.
     *
     * @param mixed $place The value.
     * @param int $far Furthest along each axis, in metres.
     * @return bool
     */
    private static function is_place($place, int $far = self::HINGE): bool {
        return is_array($place) && array_is_list($place) && count($place) === 3
            && !array_filter($place, fn($v) => !self::within($v, [-$far, $far]));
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
