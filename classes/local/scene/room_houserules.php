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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

/**
 * A scene's house rules, and the example house rules a room offers (dev-docs mavr
 * PLAN-airport-guards-and-orrery-2026-12-12 §6.3 and §7).
 *
 * A house rule: walking into a zone before one of its "until" conditions happened is a strike; the first strikes bring a
 * warning and a step back, the last one the reset (the room starts again within the same attempt). Like example people
 * (room_characters), a room's example rules appear only when a teacher adds them in the room editor ("Add this room's
 * house rules"), which copies the rule into the scene with the zone, the landing start point and anything else it needs,
 * taken from the room's own named places (environment_registry, room keys zones, spawns and spots).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_houserules {
    /**
     * The example house rules of a room by its pack and room ('pack/room'), with lang keys for their texts.
     *
     * 'needs' names the room's places the rule is built from: zone (a room zone), landing (a room start point) and
     * helmet (a spot where a thing to pick up hangs). A rule whose room lacks one of them is not offered.
     *
     * @return array
     */
    private static function examples(): array {
        return [
            'vrroom/airport' => [
                [
                    'rule' => [
                        'id' => 'hr-security',
                        'name' => 'houserule_airport_name',
                        'zone' => 'airside',
                        'until' => [['ending' => 'c-airport-security-Through_security'],
                            ['cleared' => 'roleplay:security:b']],
                        'enforcers' => ['c-airport-security', 'c-airport-guard-2'],
                        'roles' => ['roleplay:security:b'],
                        'strikes' => 3,
                        'warnings' => ['houserule_airport_warning1', 'houserule_airport_warning2'],
                        'reset' => ['show' => 'cutscene', 'landing' => 'forecourt', 'cutscene' => 'airport-thrown-out',
                            'line' => 'houserule_airport_line'],
                    ],
                    'needs' => ['zone' => 'airside', 'landing' => 'forecourt'],
                ],
            ],
            'vrroom/fire-station' => [
                [
                    'rule' => [
                        'id' => 'hr-helmet',
                        'name' => 'houserule_firestation_name',
                        'zone' => 'engine_bay',
                        'until' => [['object' => 'fs-helmet']],
                        'enforcers' => [],
                        'roles' => [],
                        'strikes' => 3,
                        'warnings' => ['houserule_firestation_warning1', 'houserule_firestation_warning2'],
                        'reset' => ['show' => 'fade', 'landing' => 'yard', 'line' => ''],
                    ],
                    'needs' => ['zone' => 'engine_bay', 'landing' => 'yard', 'helmet' => 'helmet'],
                ],
            ],
        ];
    }

    /**
     * The example house rules a room offers, ready to copy into a scene: each the rule (texts in the current language),
     * the zone and start point it needs as scene objects, and any interactable it needs (the fire station's helmet).
     *
     * @param array|null $def the room's definition (environment_registry), with its named places
     * @return array list of ['rule' => array, 'zone' => array, 'spawn' => array|null, 'interactables' => array[]]
     */
    public static function examples_for(?array $def): array {
        if (!is_array($def) || ($def['kind'] ?? '') !== 'pack') {
            return [];
        }
        $examples = self::examples()[(string)($def['key'] ?? '')] ?? [];
        $places = is_array($def['places'] ?? null) ? $def['places'] : [];
        $find = function (string $key, string $name) use ($places): ?array {
            foreach (is_array($places[$key] ?? null) ? $places[$key] : [] as $entry) {
                if (is_array($entry) && ($entry['name'] ?? null) === $name) {
                    return $entry;
                }
            }
            return null;
        };
        $text = fn(string $key): string => $key === '' ? '' : get_string($key, 'mod_vrroom');
        $offered = [];
        foreach ($examples as $example) {
            $needs = $example['needs'];
            $box = $find('zones', $needs['zone']);
            $landing = $find('spawns', $needs['landing']);
            $helmet = isset($needs['helmet']) ? $find('spots', $needs['helmet']) : null;
            if ($box === null || $landing === null || (isset($needs['helmet']) && $helmet === null)) {
                continue;
            }
            $rule = $example['rule'];
            $rule['name'] = $text($rule['name']);
            $rule['warnings'] = array_map($text, $rule['warnings']);
            $rule['reset']['line'] = $text($rule['reset']['line']);
            $center = [];
            $size = [];
            foreach ([0, 1, 2] as $axis) {
                $center[] = round(((float)$box['min'][$axis] + (float)$box['max'][$axis]) / 2, 3);
                $size[] = round((float)$box['max'][$axis] - (float)$box['min'][$axis], 3);
            }
            $interactables = [];
            if ($helmet !== null) {
                $title = get_string('houserule_firestation_helmet', 'mod_vrroom');
                $interactables[] = [
                    'id' => 'fs-helmet',
                    'kind' => 'hotspot',
                    'name' => $title,
                    'position' => array_map('floatval', $helmet['position']),
                    'rotation' => [0, (float)($helmet['yaw'] ?? 0), 0],
                    'content' => [
                        'title' => $title,
                        'text' => '<p>' . s(get_string('houserule_firestation_helmettext', 'mod_vrroom')) . '</p>',
                        'textformat' => (string)\FORMAT_HTML,
                        'media' => [],
                        'question' => null,
                    ],
                ];
            }
            $offered[] = [
                'rule' => $rule,
                'zone' => ['id' => $needs['zone'], 'name' => $rule['name'], 'center' => $center, 'size' => $size],
                'spawn' => ['id' => $needs['landing'], 'name' => $needs['landing'],
                    'position' => array_map('floatval', $landing['position']), 'yaw' => (float)($landing['yaw'] ?? 0)],
                'interactables' => $interactables,
            ];
        }
        return $offered;
    }

    /**
     * A scene's house rules (none when it has no list), each with its defaults filled in: strikes, warnings, reset.
     *
     * @param array $scene The scene document.
     * @return array
     */
    public static function of(array $scene): array {
        $rules = [];
        foreach (is_array($scene['houserules'] ?? null) ? $scene['houserules'] : [] as $rule) {
            if (!is_array($rule) || !isset($rule['id'])) {
                continue;
            }
            $rule['strikes'] = (int)($rule['strikes'] ?? scene_validator::DEFAULT_STRIKES);
            $rule['reset'] = is_array($rule['reset'] ?? null) ? $rule['reset'] : [];
            $rule['reset']['show'] = $rule['reset']['show'] ?? 'fade';
            $rules[] = $rule;
        }
        return $rules;
    }
}
