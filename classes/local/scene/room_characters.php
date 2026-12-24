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

use mod_vrroom\local\graph\graph_validator;

/**
 * A room's characters, and its example people (DESIGN-npcs-creatures §10: the airport's check-in agent and security
 * officer).
 *
 * Only the people a scene holds are ever in a room: a teacher places them (MAVR, 2026-11-29: examples must not appear
 * by themselves). The examples are an offer in the room editor ("Add this room's example people"), which copies them
 * into the scene in the teacher's language; their names, lines and replies are lang strings until then.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_characters {
    /**
     * The example people of a room by its pack and room ('pack/room'), with lang keys for their texts.
     *
     * @return array
     */
    private static function examples(): array {
        return [
            'vrroom/airport' => [
                [
                    'id' => 'c-airport-checkin',
                    'name' => 'npc_airport_checkin_name',
                    'look' => ['avatar' => ['schema' => 'vrroom-avatar/1', 'outfit' => 'groundstaff', 'face' => 'drawn',
                        'hands' => 'cartoon', 'handcolor' => 'skin', 'body' => 'capsule', 'skin' => 'brown', 'hair' => 'short',
                        'haircolor' => 'black', 'eyes' => 'round', 'brows' => 'thick', 'nose' => 'small', 'color' => 'blue',
                        'accent' => 'white', 'hat' => 'none']],
                    'place' => ['spot' => 'roleplay:checkin:b', 'position' => [-8.4, 0, 5.85], 'yaw' => -180],
                    'routine' => ['kind' => 'stand'],
                    'dialogue' => ['start' => 'a', 'lines' => [
                        'a' => ['text' => 'npc_airport_checkin_a', 'gesture' => 'wave', 'replies' => [
                            ['text' => 'npc_airport_checkin_a_r1', 'next' => 'b'],
                            ['text' => 'npc_airport_checkin_a_r2', 'end' => 'Not_flying'],
                        ]],
                        'b' => ['text' => 'npc_airport_checkin_b', 'gesture' => 'beckon', 'replies' => [
                            ['text' => 'npc_airport_checkin_b_r1', 'next' => 'c'],
                            ['text' => 'npc_airport_checkin_b_r2', 'end' => 'No_passport'],
                        ]],
                        'c' => ['text' => 'npc_airport_checkin_c', 'gesture' => 'handover', 'replies' => [
                            ['text' => 'npc_airport_checkin_c_r1', 'end' => 'Checked_in'],
                        ]],
                    ]],
                ],
                [
                    'id' => 'c-airport-security',
                    'name' => 'npc_airport_security_name',
                    'look' => ['avatar' => ['schema' => 'vrroom-avatar/1', 'outfit' => 'security', 'face' => 'drawn',
                        'hands' => 'cartoon', 'handcolor' => 'skin', 'body' => 'slim', 'skin' => 'light', 'hair' => 'ponytail',
                        'haircolor' => 'auburn', 'eyes' => 'almond', 'brows' => 'arched', 'nose' => 'small', 'color' => 'indigo',
                        'accent' => 'white', 'hat' => 'none']],
                    'place' => ['spot' => 'roleplay:security:b', 'position' => [3.8, 0, 2.7], 'yaw' => -180],
                    'routine' => ['kind' => 'stand'],
                    'dialogue' => ['start' => 'a', 'lines' => [
                        'a' => ['text' => 'npc_airport_security_a', 'gesture' => 'point', 'point' => [6.4, 0.8, 5.7], 'replies' => [
                            ['text' => 'npc_airport_security_a_r1', 'next' => 'b'],
                            ['text' => 'npc_airport_security_a_r2', 'next' => 'c'],
                        ]],
                        'b' => ['text' => 'npc_airport_security_b', 'gesture' => 'nod', 'replies' => [
                            ['text' => 'npc_airport_security_b_r1', 'end' => 'Through_security'],
                        ]],
                        'c' => ['text' => 'npc_airport_security_c', 'gesture' => 'shake', 'replies' => [
                            ['text' => 'npc_airport_security_c_r1', 'next' => 'b'],
                        ]],
                    ]],
                ],
                // The second guard, just past the scanner (the room's spot guard_2): with the officer, enforces the
                // airport's house rule (room_houserules).
                [
                    'id' => 'c-airport-guard-2',
                    'name' => 'npc_airport_guard2_name',
                    'look' => ['avatar' => ['schema' => 'vrroom-avatar/1', 'outfit' => 'security', 'face' => 'drawn',
                        'hands' => 'cartoon', 'handcolor' => 'skin', 'body' => 'broad', 'skin' => 'dark', 'hair' => 'short',
                        'haircolor' => 'black', 'eyes' => 'round', 'brows' => 'thick', 'nose' => 'round', 'color' => 'indigo',
                        'accent' => 'white', 'hat' => 'none']],
                    'place' => ['position' => [2.5, 0, 2.9], 'yaw' => 180],
                    'routine' => ['kind' => 'stand'],
                    'dialogue' => ['start' => 'a', 'lines' => [
                        'a' => ['text' => 'npc_airport_guard2_a', 'gesture' => 'point', 'point' => [3.74, 1.3, 4.1], 'replies' => [
                            ['text' => 'npc_airport_guard2_a_r1', 'end' => 'Pointed_to_scanner'],
                        ]],
                    ]],
                ],
            ],
        ];
    }

    /**
     * The example people of a room, their texts in the current language; [] for a room with none.
     *
     * @param array|null $environment A scene's environment ({type: pack, pack, room}).
     * @return array
     */
    public static function examples_for(?array $environment): array {
        if (!is_array($environment) || ($environment['type'] ?? '') !== 'pack') {
            return [];
        }
        $people = self::examples()[($environment['pack'] ?? '') . '/' . ($environment['room'] ?? '')] ?? [];
        $text = fn(string $key): string => get_string($key, 'mod_vrroom');
        foreach ($people as &$person) {
            $person['name'] = $text($person['name']);
            // New people give directions ("Where is...?") and lead the way.
            $person['directions'] = true;
            $person['leads'] = true;
            foreach ($person['dialogue']['lines'] as &$line) {
                $line['text'] = $text($line['text']);
                foreach ($line['replies'] as &$reply) {
                    $reply['text'] = $text($reply['text']);
                }
                unset($reply);
            }
            unset($line);
        }
        unset($person);
        return $people;
    }

    /**
     * Who walks with the visitor at some time, from the start (routine companion) or once a rule sends them there.
     *
     * @param array $scenes The scene documents.
     * @param array $rules The graph's rules.
     * @return string[] Character ids.
     */
    public static function companions(array $scenes, array $rules): array {
        $ids = [];
        foreach ($scenes as $scene) {
            foreach (is_array($scene) ? self::of($scene) : [] as $character) {
                if (is_array($character) && ($character['routine']['kind'] ?? '') === 'companion') {
                    $ids[] = (string)($character['id'] ?? '');
                }
            }
        }
        foreach ($rules as $rule) {
            foreach (is_array($rule['actions'] ?? null) ? $rule['actions'] : [] as $action) {
                if (is_array($action) && ($action['target'] ?? null) === graph_validator::WITH) {
                    $ids[] = (string)($action['character'] ?? '');
                }
            }
        }
        return array_values(array_unique($ids));
    }

    /**
     * Whether somebody is only there to be seen: no conversation, and no character brain talks for them.
     *
     * @param array $character The character as stored.
     * @return bool
     */
    public static function is_silent(array $character): bool {
        return !is_array($character['dialogue'] ?? null)
            && !(is_array($character['ai'] ?? null) && !empty($character['ai']['enabled']));
    }

    /**
     * A scene's characters: the people it holds (none when it has no list).
     *
     * @param array $scene The scene document.
     * @return array
     */
    public static function of(array $scene): array {
        return is_array($scene['characters'] ?? null) ? array_values(array_filter($scene['characters'], 'is_array')) : [];
    }
}
