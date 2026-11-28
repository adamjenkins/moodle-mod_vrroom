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
 * A room's characters: the scene's own list, or, while the scene has none of its own (no "characters" key), the
 * example people of its room (DESIGN-npcs-creatures §7 G2: the airport's check-in agent and security officer).
 *
 * The examples' names, lines and replies are lang strings, read in the language of whoever sees them; they become
 * the scene's own (copied, in the teacher's words) only when a teacher edits the people in the room editor
 * (amendment c). Removing them all leaves an empty list, so they stay gone.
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
                        'a' => ['text' => 'npc_airport_security_a', 'gesture' => 'point', 'replies' => [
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
     * A scene's characters: its own list when it has one (even an empty one), else its room's example people.
     *
     * @param array $scene The scene document.
     * @return array
     */
    public static function of(array $scene): array {
        if (array_key_exists('characters', $scene)) {
            return is_array($scene['characters']) ? $scene['characters'] : [];
        }
        return self::examples_for($scene['environment'] ?? null);
    }
}
