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

use mod_vrroom\local\packages\exhibit_view;

/**
 * A ride along a line: a thing of a room (an interactable of kind model) that goes from stop to stop and carries a visitor.
 *
 *     "line": {"points": [[0, 0, 0], [4, 0.4, -10]], "stops": [{"id": "pier", "at": 0, "name": "Pier", "off": [2, 0, 0],
 *         "gate": "bar"}], "speed": 2, "speeds": [null, 1], "goes": "back", "starts": "on", "seat": [0, 1.2, 0], "faces": true}
 *
 * The runtime is vrroomruntime_builtin/lineride. A task or rule names a stop by "<thing>-at-<stop>" (arrived there with the
 * visitor) and "<thing>-left-<stop>" (set off from there with them).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_lines {
    /** @var int[] Fewest and most points of a line. */
    public const POINTS = [2, 64];
    /** @var int Most stops. */
    public const MAX_STOPS = 12;
    /** @var float[] Slowest and fastest, in metres a second. */
    public const SPEED = [0.1, 5.0];
    /** @var string[] How it goes: there and back, round a loop, or once. */
    public const GOES = ['back', 'round', 'once'];
    /** @var string[] What sets it going: somebody who gets on, a rule, or the time. */
    public const STARTS = ['on', 'rule', 'always'];
    /** @var int Furthest a point may be from the room's middle along each axis, in metres. */
    public const FURTHEST = 1000;
    /** @var int Furthest the rider's eyes may be from the thing's place along each axis, in metres. */
    public const SEAT = 20;
    /** @var int Longest name of a stop, in characters. */
    public const MAX_NAME = 80;
    /** @var string Pattern of a stop's id. */
    public const STOP_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/D';
    /** @var int Longest id of a stop. */
    public const MAX_STOP_ID = 20;

    /**
     * Check a thing's line.
     *
     * @param mixed $line The line.
     * @param string $where Where it is, for the messages.
     * @param string $itemid The thing's own id.
     * @param array $itemids The room's things and props: id => true.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate($line, string $where, string $itemid, array $itemids, array &$errors): void {
        if (!is_array($line) || ($line !== [] && array_is_list($line))) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
            return;
        }
        $points = $line['points'] ?? null;
        [$least, $most] = self::POINTS;
        $ok = is_array($points) && array_is_list($points) && count($points) >= $least && count($points) <= $most
            && !array_filter($points, fn($point) => !self::is_place($point, self::FURTHEST));
        if (!$ok) {
            $errors[] = get_string(
                'scenecheck_line_points',
                'mod_vrroom',
                (object)['where' => $where, 'min' => $least, 'max' => $most]
            );
            $points = [];
        }
        if (array_key_exists('speed', $line) && !self::is_speed($line['speed'])) {
            $errors[] = self::speed_error("{$where}.speed");
        }
        if (array_key_exists('speeds', $line)) {
            $speeds = $line['speeds'];
            if (
                !is_array($speeds) || !array_is_list($speeds) || count($speeds) > $most
                    || array_filter($speeds, fn($speed) => $speed !== null && !self::is_speed($speed))
            ) {
                $errors[] = self::speed_error("{$where}.speeds");
            }
        }
        foreach (['goes' => self::GOES, 'starts' => self::STARTS] as $key => $list) {
            if (array_key_exists($key, $line) && !in_array($line[$key], $list, true)) {
                $errors[] = get_string(
                    'scenecheck_line_oneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.{$key}", 'list' => implode(', ', $list)]
                );
            }
        }
        if (($line['goes'] ?? '') === 'once' && ($line['starts'] ?? '') === 'always') {
            $errors[] = get_string('scenecheck_line_onceonly', 'mod_vrroom', $where);
        }
        if (array_key_exists('seat', $line) && !self::is_place($line['seat'], self::SEAT)) {
            $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', "{$where}.seat");
        }
        if (array_key_exists('faces', $line) && !is_bool($line['faces'])) {
            $errors[] = get_string('looks_bool', 'mod_vrroom', "{$where}.faces");
        }
        self::validate_stops($line['stops'] ?? [], "{$where}.stops", $itemid, $itemids, count($points), $errors);
    }

    /**
     * Check a line's stops.
     *
     * @param mixed $stops The stops.
     * @param string $where Where they are, for the messages.
     * @param string $itemid The thing's own id.
     * @param array $itemids The room's things and props: id => true.
     * @param int $points How many points the line has (0: not known).
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_stops(
        $stops,
        string $where,
        string $itemid,
        array $itemids,
        int $points,
        array &$errors
    ): void {
        if (!is_array($stops) || !array_is_list($stops) || count($stops) > self::MAX_STOPS) {
            $errors[] = get_string('scenecheck_line_stops', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_STOPS]);
            return;
        }
        $taken = [];
        foreach ($stops as $i => $stop) {
            $here = "{$where}[{$i}]";
            if (!is_array($stop)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $here);
                continue;
            }
            $at = $stop['at'] ?? null;
            if (!is_int($at) || $at < 0 || ($points && $at >= $points) || isset($taken["at {$at}"])) {
                $errors[] = get_string('scenecheck_line_at', 'mod_vrroom', $here);
            } else {
                $taken["at {$at}"] = true;
            }
            $id = $stop['id'] ?? null;
            if (
                !is_string($id) || strlen($id) > self::MAX_STOP_ID || preg_match(self::STOP_PATTERN, $id) !== 1
                    || isset($taken["id {$id}"])
            ) {
                $errors[] = get_string(
                    'scenecheck_line_stopid',
                    'mod_vrroom',
                    (object)['where' => $here, 'max' => self::MAX_STOP_ID]
                );
            } else {
                $taken["id {$id}"] = true;
            }
            $name = $stop['name'] ?? '';
            if (!is_string($name) || \core_text::strlen($name) > self::MAX_NAME) {
                $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $here);
            }
            if (isset($stop['off']) && !self::is_place($stop['off'], self::FURTHEST)) {
                $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', "{$here}.off");
            }
            $gate = $stop['gate'] ?? null;
            if ($gate !== null && (!is_string($gate) || !isset($itemids[$gate]) || $gate === $itemid)) {
                $errors[] = get_string('scenecheck_line_gate', 'mod_vrroom', $here);
            }
        }
    }

    /**
     * What a thing's ride can be in tasks and rules (as stopEvent() of vrroomruntime_builtin/lineride).
     *
     * @param array $item The thing.
     * @return string[] [] when it has no line.
     */
    public static function event_ids(array $item): array {
        $ids = [];
        $stops = ($item['kind'] ?? '') === 'model' ? ($item['line']['stops'] ?? null) : null;
        foreach (is_array($stops) ? $stops : [] as $stop) {
            if (is_string($stop['id'] ?? null)) {
                foreach (['at', 'left'] as $what) {
                    $ids[] = exhibit_view::event_id((string)($item['id'] ?? ''), $what, $stop['id']);
                }
            }
        }
        return $ids;
    }

    /**
     * What the viewer does not take as it is written in a thing one steers oneself (physics.ride; rideOf() of
     * vrroomruntime_builtin/physics, which goes to the nearest limit, or to what it has where nothing is written).
     *
     * @param array $physics The thing's physics.
     * @return string[] the keys, 'ride' for the whole of it; [] when all is well or there is none
     */
    public static function steered_faults(array $physics): array {
        if (!array_key_exists('ride', $physics)) {
            return [];
        }
        $ride = $physics['ride'];
        if (!is_array($ride) || ($ride !== [] && array_is_list($ride)) || ($physics['body'] ?? 'dynamic') === 'fixed') {
            return ['ride'];
        }
        $wrong = [];
        $speed = self::is_number($ride['speed'] ?? null) ? (float)$ride['speed'] : 3.0;
        $limits = ['speed' => [0.1, 30], 'reverse' => [0, $speed], 'turn' => [1, 360], 'step' => [0, 0.4]];
        foreach ($limits as $key => [$least, $most]) {
            if (isset($ride[$key]) && (!self::is_number($ride[$key]) || $ride[$key] < $least || $ride[$key] > $most)) {
                $wrong[] = $key;
            }
        }
        foreach (['seat', 'off'] as $key) {
            if (isset($ride[$key]) && !self::is_place($ride[$key], self::SEAT)) {
                $wrong[] = $key;
            }
        }
        if (isset($ride['spin']) && !is_bool($ride['spin'])) {
            $wrong[] = 'spin';
        }
        return $wrong;
    }

    /**
     * Whether a value is three numbers, none further from 0 than a limit.
     *
     * @param mixed $place The value.
     * @param float $limit The limit.
     * @return bool
     */
    private static function is_place($place, float $limit): bool {
        return is_array($place) && array_is_list($place) && count($place) === 3
            && !array_filter($place, fn($v) => !self::is_number($v) || abs($v) > $limit);
    }

    /**
     * Whether a value is a speed a line may have.
     *
     * @param mixed $speed The value.
     * @return bool
     */
    private static function is_speed($speed): bool {
        return self::is_number($speed) && $speed >= self::SPEED[0] && $speed <= self::SPEED[1];
    }

    /**
     * The message for a speed out of its limits.
     *
     * @param string $where Where it is.
     * @return string
     */
    private static function speed_error(string $where): string {
        return get_string(
            'scenecheck_line_speed',
            'mod_vrroom',
            (object)['where' => $where, 'min' => self::SPEED[0], 'max' => self::SPEED[1]]
        );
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
