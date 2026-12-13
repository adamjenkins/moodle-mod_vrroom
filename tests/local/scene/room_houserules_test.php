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

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of a room's example house rules (room_houserules, 2026-12-13): the airport's and the fire station's, built
 * from the room's places in the reader's language, valid once copied into a scene; a scene's own rules with their
 * defaults.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_houserules::class)]
final class room_houserules_test extends \advanced_testcase {
    /**
     * Copy an example into a scene of that room, as the editor's "Add this room's house rules" does.
     *
     * @param array $def The room's definition (environment_registry).
     * @param array $example One of examples_for().
     * @return array the scene
     */
    private static function scene_with(array $def, array $example): array {
        $scene = scene_validator_test::valid_scene();
        $scene['environment'] = ['type' => 'pack', 'pack' => 'vrroom', 'room' => substr($def['key'], strlen('vrroom/')),
            'sky' => '#20242a', 'lights' => [], 'bounds' => $def['bounds']];
        $scene['characters'] = room_characters::examples_for($scene['environment']);
        $scene['zones'][] = $example['zone'];
        $scene['spawn'][] = $example['spawn'];
        $scene['interactables'] = array_merge($scene['interactables'], $example['interactables']);
        $scene['houserules'] = [$example['rule']];
        return $scene;
    }

    /**
     * The airport's rule: the airside zone, both guards, the cut scene, landing on the forecourt; valid once copied.
     */
    public function test_airport(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        $this->assertNotNull($def);
        $examples = room_houserules::examples_for($def);
        $this->assertCount(1, $examples);
        [$example] = $examples;
        $rule = $example['rule'];
        $this->assertSame('hr-security', $rule['id']);
        $this->assertSame(get_string('houserule_airport_name', 'mod_vrroom'), $rule['name']);
        $this->assertSame(['c-airport-security', 'c-airport-guard-2'], $rule['enforcers']);
        $this->assertSame($example['zone']['id'], $rule['zone']);
        $this->assertSame($example['spawn']['id'], $rule['reset']['landing']);
        $this->assertSame('cutscene', $rule['reset']['show']);
        $this->assertSame(get_string('houserule_airport_line', 'mod_vrroom'), $rule['reset']['line']);
        $this->assertSame([], scene_validator::validate(self::scene_with($def, $example)));
    }

    /**
     * The fire station's rule: "Helmet first, please." in the engine bay, cleared by the helmet on the pegs.
     */
    public function test_fire_station(): void {
        $def = environment_registry::get_pack_room('vrroom', 'fire-station');
        $this->assertNotNull($def);
        [$example] = room_houserules::examples_for($def);
        $this->assertSame('Helmet first, please.', $example['rule']['warnings'][0]);
        $this->assertSame([['object' => 'fs-helmet']], $example['rule']['until']);
        $this->assertSame(['fs-helmet'], array_column($example['interactables'], 'id'));
        $this->assertSame('fade', $example['rule']['reset']['show']);
        $this->assertSame([], scene_validator::validate(self::scene_with($def, $example)));
    }

    /**
     * Other rooms offer none; a scene's own rules come with their defaults.
     */
    public function test_none_and_defaults(): void {
        $this->assertSame([], room_houserules::examples_for(environment_registry::get_pack_room('vrroom', 'cafe-bar')));
        $this->assertSame([], room_houserules::examples_for(null));
        $this->assertSame([], room_houserules::of(['zones' => []]));
        [$rule] = room_houserules::of(['houserules' => [['id' => 'hr-1', 'zone' => 'z-1']]]);
        $this->assertSame(scene_validator::DEFAULT_STRIKES, $rule['strikes']);
    }
}
