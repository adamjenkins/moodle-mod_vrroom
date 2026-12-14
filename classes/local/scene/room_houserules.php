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
                [
                    // Check in first: a passenger who has not is stopped at the mouth of the security lane, landside.
                    'rule' => [
                        'id' => 'hr-checkin-first',
                        'name' => 'houserule_airport_checkin_name',
                        'zone' => 'security_lane',
                        'until' => [['ending' => 'c-airport-checkin-Checked_in'],
                            ['cleared' => 'roleplay:checkin:b']],
                        'enforcers' => ['c-airport-security', 'c-airport-guard-2'],
                        'roles' => ['roleplay:checkin:b'],
                        'strikes' => 3,
                        'warnings' => ['houserule_airport_checkin_warning1', 'houserule_airport_checkin_warning2'],
                        'reset' => ['show' => 'cutscene', 'landing' => 'forecourt', 'cutscene' => 'airport-thrown-out',
                            'cameras' => 'checkin', 'line' => 'houserule_airport_line'],
                    ],
                    'needs' => ['zone' => 'security_lane', 'landing' => 'forecourt'],
                ],
                [
                    // No way back (DESIGN-airport-round §4): once through security, a passenger walking back out to the
                    // landside hall is warned by the guards, and the third time taken out and the room starts again.
                    'rule' => [
                        'id' => 'hr-no-return',
                        'name' => 'houserule_airport_noreturn_name',
                        'zone' => 'landside',
                        'from' => [['rule' => 'hr-security']],
                        'until' => [],
                        'enforcers' => ['c-airport-security', 'c-airport-guard-2'],
                        'roles' => [],
                        'strikes' => 3,
                        'warnings' => ['houserule_airport_noreturn_warning1', 'houserule_airport_noreturn_warning2'],
                        'reset' => ['show' => 'cutscene', 'landing' => 'forecourt', 'cutscene' => 'airport-thrown-out',
                            'cameras' => 'noreturn', 'line' => 'houserule_airport_line'],
                    ],
                    'needs' => ['zone' => 'landside', 'landing' => 'forecourt'],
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

    /** @var string[] Rooms whose new activities start with the room's example people and house rules switched on. */
    public const DEFAULT_ON = ['vrroom/airport'];

    /**
     * A new activity's scene with its room's example house rules switched on, for the rooms in DEFAULT_ON (the airport):
     * the room's example people (the rules' enforcers, and the check-in agent whose conversation clears one), each
     * example rule, and the zone, landing start point and things it needs, each added only when the scene lacks it
     * (as the editor's "Add this room's house rules" adds them). A teacher can untick or delete them in the editor.
     * Another room's scene comes back as it is.
     *
     * @param array $scene A vrroom-scene/1 document.
     * @return array the scene
     */
    public static function with_room_defaults(array $scene): array {
        $environment = $scene['environment'] ?? null;
        if (!is_array($environment) || ($environment['type'] ?? '') !== 'pack') {
            return $scene;
        }
        $key = ($environment['pack'] ?? '') . '/' . ($environment['room'] ?? '');
        $def = in_array($key, self::DEFAULT_ON, true) ? environment_registry::get($key) : null;
        if ($def === null) {
            return $scene;
        }
        // The scene as it is now (an arrow function would see it as it was when made).
        $has = fn(array $scene, string $list, string $id): bool => in_array($id, array_map(
            fn($entry) => is_array($entry) ? (string)($entry['id'] ?? '') : '',
            is_array($scene[$list] ?? null) ? $scene[$list] : []
        ), true);
        foreach (room_characters::examples_for($environment) as $person) {
            if (!$has($scene, 'characters', (string)$person['id'])) {
                $scene['characters'][] = $person;
            }
        }
        $people = array_map(fn($person) => (string)($person['id'] ?? ''), room_characters::of($scene));
        foreach (self::examples_for($def) as $example) {
            if ($has($scene, 'houserules', (string)$example['rule']['id'])) {
                continue;
            }
            if (!$has($scene, 'zones', (string)$example['zone']['id'])) {
                $scene['zones'][] = $example['zone'];
            }
            if (!$has($scene, 'spawn', (string)$example['spawn']['id'])) {
                $scene['spawn'][] = $example['spawn'];
            }
            foreach ($example['interactables'] as $item) {
                if (!$has($scene, 'interactables', (string)$item['id'])) {
                    $scene['interactables'][] = $item;
                }
            }
            $rule = $example['rule'];
            $rule['enforcers'] = array_values(array_intersect($rule['enforcers'], $people));
            $rule['until'] = self::every_ending(room_characters::of($scene), $rule['until']);
            if (isset($rule['from'])) {
                $rule['from'] = self::every_ending(room_characters::of($scene), $rule['from']);
            }
            $scene['houserules'][] = $rule;
        }
        return $scene;
    }

    /**
     * A rule's until (or from) conditions, each conversation ending widened to that person's other endings that don't
     * mean failure (the security officer's hand search clears as the detector does; a refusal does not), as the editor
     * adds an example (amd/src/editor_houserules-lazy.js everyEnding, failureEnding). Only top-level {ending} conditions
     * are widened; any other condition is kept as it is.
     *
     * @param array $people The scene's people.
     * @param array $until The rule's conditions.
     * @return array the conditions, each once
     */
    private static function every_ending(array $people, array $until): array {
        $failure = '/(^|_)(no|not|never|refus\w*|fail\w*|denied|deny|reject\w*|turned|lost|wrong|bad)(_|$)/i';
        $endsof = [];
        foreach ($people as $person) {
            $ends = [];
            foreach ((array)($person['dialogue']['lines'] ?? []) as $line) {
                foreach ((array)($line['replies'] ?? []) as $reply) {
                    if (is_string($reply['end'] ?? null) && $reply['end'] !== '') {
                        $ends[$reply['end']] = true;
                    }
                }
            }
            $endsof[(string)($person['id'] ?? '')] = array_keys($ends);
        }
        $out = [];
        $push = function (array $condition) use (&$out): void {
            if (!in_array($condition, $out, true)) {
                $out[] = $condition;
            }
        };
        foreach ($until as $condition) {
            $push($condition);
            $ending = is_string($condition['ending'] ?? null) ? $condition['ending'] : null;
            foreach ($endsof as $id => $ends) {
                if ($ending === null || !in_array($ending, array_map(fn($e) => "{$id}-{$e}", $ends), true)) {
                    continue;
                }
                foreach ($ends as $end) {
                    if (!preg_match($failure, preg_replace('/[\s-]+/', '_', (string)$end))) {
                        $push(['ending' => "{$id}-{$end}"]);
                    }
                }
                break;
            }
        }
        return $out;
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
