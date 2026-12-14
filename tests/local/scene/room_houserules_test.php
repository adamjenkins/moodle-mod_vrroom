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
        $this->assertCount(3, $examples);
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
     * The airport's second rule: check in first, at the mouth of the security lane, cleared by the check-in agent's
     * conversation or the agent's side of the check-in role-play, filmed with the room's "checkin" cameras.
     */
    public function test_airport_checkin_first(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        [, $example] = room_houserules::examples_for($def);
        $rule = $example['rule'];
        $this->assertSame('hr-checkin-first', $rule['id']);
        $this->assertSame('security_lane', $rule['zone']);
        $this->assertSame([['ending' => 'c-airport-checkin-Checked_in'], ['cleared' => 'roleplay:checkin:b']], $rule['until']);
        $this->assertSame(['roleplay:checkin:b'], $rule['roles']);
        $this->assertSame('checkin', $rule['reset']['cameras']);
        $this->assertSame('Have you checked in? Please go to the check-in desk first.', $rule['warnings'][0]);
        $this->assertSame([], scene_validator::validate(self::scene_with($def, $example)));
        // A camera set is a word.
        $scene = self::scene_with($def, $example);
        $scene['houserules'][0]['reset']['cameras'] = 'check in';
        $this->assertContains('houserules[0].reset.cameras is not a camera set name', scene_validator::validate($scene));
    }

    /**
     * A new airport scene gets the room's people and its three rules switched on, the endings widened as the editor does,
     * each added once; another room's scene is left as it is.
     */
    public function test_with_room_defaults(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        $scene = scene_validator_test::valid_scene();
        $scene['environment'] = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport', 'sky' => '#20242a',
            'lights' => [], 'bounds' => $def['bounds']];
        $with = room_houserules::with_room_defaults($scene);
        $this->assertSame(['hr-security', 'hr-checkin-first', 'hr-no-return'], array_column($with['houserules'], 'id'));
        $this->assertSame(
            array_column(room_characters::examples_for($scene['environment']), 'id'),
            array_column($with['characters'], 'id')
        );
        $this->assertContains('airside', array_column($with['zones'], 'id'));
        $this->assertContains('security_lane', array_column($with['zones'], 'id'));
        $this->assertSame(['forecourt'], array_values(array_diff(
            array_column($with['spawn'], 'id'),
            array_column($scene['spawn'], 'id')
        )));
        $this->assertSame(['c-airport-security', 'c-airport-guard-2'], $with['houserules'][1]['enforcers']);
        // The check-in agent's other endings are failures (Not_flying, No_passport): they clear nothing.
        $this->assertSame(
            [['ending' => 'c-airport-checkin-Checked_in'], ['cleared' => 'roleplay:checkin:b']],
            $with['houserules'][1]['until']
        );
        $this->assertSame([], scene_validator::validate($with));
        $this->assertSame($with, room_houserules::with_room_defaults($with));

        // A scene's own security officer, with a hand search as a second good ending and a refusal: the hand search
        // clears the security rule too, the refusal does not; the scene's own person is kept, not replaced.
        $own = $scene;
        $own['characters'] = [['id' => 'c-airport-security', 'name' => 'Officer', 'dialogue' => ['start' => 'a',
            'lines' => ['a' => ['text' => 'Hello', 'replies' => [['text' => 'Scanner', 'end' => 'Through_security'],
                ['text' => 'Search me', 'end' => 'Hand_search'], ['text' => 'No', 'end' => 'Refused']]]]]]];
        $mine = room_houserules::with_room_defaults($own);
        $this->assertSame('Officer', $mine['characters'][0]['name']);
        $this->assertSame([['ending' => 'c-airport-security-Through_security'], ['ending' => 'c-airport-security-Hand_search'],
            ['cleared' => 'roleplay:security:b']], $mine['houserules'][0]['until']);

        $cafe = $scene;
        $cafe['environment']['room'] = 'cafe-bar';
        $this->assertSame($cafe, room_houserules::with_room_defaults($cafe));
        $plain = scene_validator_test::valid_scene();
        $this->assertSame($plain, room_houserules::with_room_defaults($plain));
    }

    /**
     * The airport's third rule (DESIGN-airport-round §4): no way back out to the landside hall once through security, in
     * force from the security rule's clearing, with the owner's warnings; valid once copied with the security rule it
     * names, refused without it.
     */
    public function test_airport_no_return(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        [$security, , $example] = room_houserules::examples_for($def);
        $rule = $example['rule'];
        $this->assertSame('hr-no-return', $rule['id']);
        $this->assertSame('landside', $rule['zone']);
        $this->assertSame([['rule' => 'hr-security']], $rule['from']);
        $this->assertSame([], $rule['until']);
        $this->assertSame([], $rule['roles']);
        $this->assertSame(['c-airport-security', 'c-airport-guard-2'], $rule['enforcers']);
        $this->assertSame(3, $rule['strikes']);
        $this->assertSame([
            'Once you\'ve been through security, you can\'t go back out.',
            'If you try that again, we\'ll have to take you out, and you\'ll miss your flight.',
        ], $rule['warnings']);
        $this->assertSame(['show' => 'cutscene', 'landing' => 'forecourt', 'cutscene' => 'airport-thrown-out',
            'cameras' => 'noreturn', 'line' => get_string('houserule_airport_line', 'mod_vrroom')], $rule['reset']);
        $this->assertSame('forecourt', $example['spawn']['id']);

        $scene = self::scene_with($def, $example);
        $this->assertContains(
            'houserules[0].from[0].rule "hr-security" is not a house rule of the room',
            scene_validator::validate($scene)
        );
        $scene['zones'][] = $security['zone'];
        $scene['houserules'] = [$security['rule'], $rule];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * The airport's no-return rule is offered by a room that has a landside zone and a forecourt start point, and not by
     * one without the zone (a room definition built here, so the test does not depend on the installed manifest).
     */
    public function test_airport_no_return_needs_landside(): void {
        $box = fn(string $name, array $min, array $max) => ['name' => $name, 'min' => $min, 'max' => $max];
        $def = ['kind' => 'pack', 'key' => 'vrroom/airport', 'places' => [
            'zones' => [$box('airside', [0, 0, 0], [4, 3, 4]), $box('security_lane', [5, 0, 0], [6, 3, 4]),
                $box('landside', [-8, 0, -8], [-1, 3, 8])],
            'spawns' => [['name' => 'forecourt', 'position' => [-4, 0, 6], 'yaw' => 180]],
        ]];
        $ids = fn(array $def) => array_map(fn($e) => $e['rule']['id'], room_houserules::examples_for($def));
        $this->assertSame(['hr-security', 'hr-checkin-first', 'hr-no-return'], $ids($def));
        [, , $example] = room_houserules::examples_for($def);
        $this->assertSame(['id' => 'landside', 'name' => $example['rule']['name'], 'center' => [-4.5, 1.5, 0.0],
            'size' => [7.0, 3.0, 16.0]], $example['zone']);
        $without = $def;
        array_pop($without['places']['zones']);
        $this->assertSame(['hr-security', 'hr-checkin-first'], $ids($without));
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
