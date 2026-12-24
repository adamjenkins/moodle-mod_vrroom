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
 * Lightning that strikes: the places of a room that draw it.
 *
 *     "strikes": {"every": [7, 13], "first": 6, "places": [{"id": "old-one", "name": "The Old One", "node": "old-one",
 *         "glow": "#ffffff", "often": 1, "draws": false, "stays": true}, {"id": "far-1", "at": [-70, 2, -95]}]}
 *
 * A place is a thing or a station of the room ("thing"), a node of the room's own model ("node") or a point ("at"). The runtime is
 * vrroomruntime_builtin/strikes. A task or rule names a strike by "<place>-Struck".
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_strikes {
    /** @var int Most places. */
    public const MAX_PLACES = 24;
    /** @var float[] Fewest and most seconds between two strikes. */
    public const EVERY = [4, 120];
    /** @var float[] Fewest and most seconds until the first. */
    public const FIRST = [2, 60];
    /** @var float[] How often a place is struck, compared to the others. */
    public const OFTEN = [1, 10];
    /** @var float How far from a start point a place is, in metres (SAFE of vrroomruntime_builtin/strikes). */
    public const SAFE = 5.0;
    /** @var int Furthest a place may be from the room's middle along each axis, in metres. */
    public const FURTHEST = 1000;
    /** @var int Longest id of a place: its event is an id too. */
    public const MAX_ID = 57;
    /** @var int Longest name of a place or of a node, in characters. */
    public const MAX_NAME = 80;
    /** @var string What follows a place's id in the id of its strike. */
    public const EVENT = '-Struck';

    /**
     * Check a room's strikes.
     *
     * @param array $scene The room.
     * @param bool $panorama Whether it is a 360° photo (no lightning there).
     * @param callable $checkid ($id, $where): checks that the id is valid and unique in the room.
     * @param string[] $errors Errors, appended to.
     */
    public static function validate(array $scene, bool $panorama, callable $checkid, array &$errors): void {
        if (!array_key_exists('strikes', $scene)) {
            return;
        }
        $strikes = $scene['strikes'];
        $places = is_array($strikes) ? ($strikes['places'] ?? null) : null;
        if ($panorama || !is_array($places) || !array_is_list($places) || !$places || count($places) > self::MAX_PLACES) {
            $errors[] = get_string('scenecheck_strikes_places', 'mod_vrroom', self::MAX_PLACES);
            return;
        }
        $every = $strikes['every'] ?? [7, 13];
        if (
            !is_array($every) || !array_is_list($every) || count($every) !== 2 || !self::within($every[0], self::EVERY)
                || !self::within($every[1], self::EVERY) || $every[0] > $every[1]
        ) {
            $errors[] = get_string('scenecheck_strikes_every', 'mod_vrroom', self::range(self::EVERY));
        }
        if (array_key_exists('first', $strikes) && !self::within($strikes['first'], self::FIRST)) {
            $errors[] = get_string(
                'scenecheck_strikes_number',
                'mod_vrroom',
                ['where' => 'strikes.first'] + self::range(self::FIRST)
            );
        }
        $things = [];
        foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $item) {
            if (is_array($item) && is_string($item['id'] ?? null)) {
                $things[$item['id']] = $item['position'] ?? null;
            }
        }
        foreach (is_array($scene['props'] ?? null) ? $scene['props'] : [] as $prop) {
            if (is_array($prop) && is_string($prop['id'] ?? null)) {
                $things[$prop['id']] = $prop['position'] ?? null;
            }
        }
        // A station: its middle.
        foreach (is_array($scene['zones'] ?? null) ? $scene['zones'] : [] as $zone) {
            if (is_array($zone) && is_string($zone['id'] ?? null)) {
                $things[$zone['id']] = $zone['center'] ?? null;
            }
        }
        foreach ($places as $i => $place) {
            self::validate_place($place, "strikes.places[{$i}]", $things, $scene['spawn'] ?? [], $checkid, $errors);
        }
    }

    /**
     * Check one place.
     *
     * @param mixed $place The place.
     * @param string $where Where it is, for the messages.
     * @param array $things The room's things and props: id => position.
     * @param mixed $spawns The room's start points.
     * @param callable $checkid As validate()'s.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_place(
        $place,
        string $where,
        array $things,
        $spawns,
        callable $checkid,
        array &$errors
    ): void {
        if (!is_array($place)) {
            $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
            return;
        }
        $checkid($place['id'] ?? null, $where);
        if (is_string($place['id'] ?? null) && strlen($place['id']) > self::MAX_ID) {
            $errors[] = get_string('scenecheck_strikes_id', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_ID]);
        }
        $spot = null;
        $ok = count(array_intersect_key($place, ['thing' => 1, 'node' => 1, 'at' => 1])) === 1;
        if (array_key_exists('at', $place)) {
            $spot = $place['at'];
            $ok = $ok && self::is_place($spot);
        } else if (array_key_exists('thing', $place)) {
            $ok = $ok && is_string($place['thing']) && array_key_exists($place['thing'], $things);
            $spot = $ok ? $things[$place['thing']] : null;
        } else {
            $ok = $ok && self::is_text($place['node']) && trim($place['node']) !== '';
        }
        if (!$ok) {
            $errors[] = get_string('scenecheck_strikes_place', 'mod_vrroom', $where);
        } else if (self::is_place($spot)) {
            foreach (is_array($spawns) ? $spawns : [] as $spawn) {
                $start = is_array($spawn) ? ($spawn['position'] ?? null) : null;
                $name = is_array($spawn) && is_string($spawn['id'] ?? null) ? $spawn['id'] : '';
                if (self::is_place($start) && hypot($start[0] - $spot[0], $start[2] - $spot[2]) < self::SAFE) {
                    $errors[] = get_string(
                        'scenecheck_strikes_near',
                        'mod_vrroom',
                        (object)['where' => $where, 'spawn' => $name, 'm' => self::SAFE]
                    );
                }
            }
        }
        if (array_key_exists('name', $place) && !self::is_text($place['name'])) {
            $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $where);
        }
        if (array_key_exists('often', $place) && !self::within($place['often'], self::OFTEN)) {
            $errors[] = get_string(
                'scenecheck_strikes_number',
                'mod_vrroom',
                ['where' => "{$where}.often"] + self::range(self::OFTEN)
            );
        }
        foreach (['draws', 'stays'] as $key) {
            if (array_key_exists($key, $place) && !is_bool($place[$key])) {
                $errors[] = get_string('looks_bool', 'mod_vrroom', "{$where}.{$key}");
            }
        }
        if (
            array_key_exists('glow', $place)
                && (!is_string($place['glow']) || preg_match('/^#[0-9a-fA-F]{6}$/D', $place['glow']) !== 1)
        ) {
            $errors[] = get_string('looks_colour', 'mod_vrroom', "{$where}.glow");
        }
    }

    /**
     * The places of a room.
     *
     * @param mixed $scene The room.
     * @return array[] by id
     */
    public static function places($scene): array {
        $places = is_array($scene) && is_array($scene['strikes'] ?? null) ? ($scene['strikes']['places'] ?? null) : null;
        $found = [];
        foreach (is_array($places) ? $places : [] as $place) {
            if (is_array($place) && is_string($place['id'] ?? null) && $place['id'] !== '') {
                $found[$place['id']] = $place;
            }
        }
        return $found;
    }

    /**
     * What a strike on a place is in tasks and rules (as strikeEvent() of vrroomruntime_builtin/strikes).
     *
     * @param string $id The place.
     * @return string
     */
    public static function event_id(string $id): string {
        return $id . self::EVENT;
    }

    /**
     * What the strikes of a room can be in tasks and rules.
     *
     * @param mixed $scene The room.
     * @return string[]
     */
    public static function event_ids($scene): array {
        return array_map(fn($id) => self::event_id((string)$id), array_keys(self::places($scene)));
    }

    /**
     * What is wrong with the nodes the places name in the room's own model.
     *
     * @param array $scene The room.
     * @param array $gltf The model's glTF document.
     * @return string[] By place id: 'missing' (no such node), or 'shared' (more of the room than one thing would glow: the name
     *     is there twice, or the node holds most of the model's shapes, or another node has the same joined shape).
     */
    public static function node_faults(array $scene, array $gltf): array {
        $nodes = array_filter(is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [], 'is_array');
        $all = count(array_filter($nodes, fn($node) => isset($node['mesh'])));
        $faults = [];
        foreach (self::places($scene) as $id => $place) {
            if (!is_string($place['node'] ?? null)) {
                continue;
            }
            $named = array_keys(array_filter($nodes, fn($node) => ($node['name'] ?? null) === $place['node']));
            if (!$named) {
                $faults[$id] = 'missing';
                continue;
            }
            // Everything under it, each node once.
            $under = [];
            $open = [$named[0]];
            while ($open) {
                $at = array_pop($open);
                if (is_int($at) && isset($nodes[$at]) && !isset($under[$at])) {
                    $under[$at] = true;
                    array_push($open, ...array_values(is_array($nodes[$at]['children'] ?? null) ? $nodes[$at]['children'] : []));
                }
            }
            $shapes = count(array_filter(array_keys($under), fn($at) => isset($nodes[$at]['mesh'])));
            if (!$shapes) {
                $faults[$id] = 'missing';
            } else if (count($named) > 1 || ($all > 2 && $shapes > $all / 2)) {
                $faults[$id] = 'shared';
            }
        }
        return $faults;
    }

    /**
     * Whether a value is a number within limits.
     *
     * @param mixed $value The value.
     * @param float[] $limits Least and most.
     * @return bool
     */
    private static function within($value, array $limits): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value) && $value >= $limits[0] && $value <= $limits[1];
    }

    /**
     * Limits for a message.
     *
     * @param float[] $limits Least and most.
     * @return array {min, max}
     */
    private static function range(array $limits): array {
        return ['min' => $limits[0], 'max' => $limits[1]];
    }

    /**
     * Whether a value is a place in the room.
     *
     * @param mixed $place The value.
     * @return bool
     */
    private static function is_place($place): bool {
        $most = self::FURTHEST;
        return is_array($place) && array_is_list($place) && count($place) === 3
            && !array_filter($place, fn($v) => !self::within($v, [-$most, $most]));
    }

    /**
     * Whether a value is a text no longer than a name.
     *
     * @param mixed $text The value.
     * @return bool
     */
    private static function is_text($text): bool {
        return is_string($text) && \core_text::strlen($text) <= self::MAX_NAME;
    }
}
