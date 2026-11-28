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

defined('MOODLE_INTERNAL') || die();

// The valid scene of the validator's tests (test classes are not autoloaded).
require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of a room's role-play places as an activity edits them: the editor's list from the room's pairs, what a scene
 * stores of it (nothing when untouched, only changed text), the pairs the viewer gets, and the scene validator's
 * rules for them.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(roleplaces::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class roleplaces_test extends \advanced_testcase {
    /**
     * A room's two pairs as environment_registry gives them (display text).
     *
     * @return array
     */
    private function room(): array {
        return [
            ['name' => 'check_in', 'a' => ['position' => [1.0, 0.0, 2.0], 'yaw' => 90.0, 'staff' => true],
                'b' => ['position' => [2.0, 0.0, 2.0], 'yaw' => -90.0, 'staff' => false],
                'roles' => [['name' => 'Agent', 'prompt' => 'Check the passport.'],
                    ['name' => 'Traveller', 'prompt' => 'You have one bag.']]],
            ['name' => 'gate', 'a' => ['position' => [5.0, 0.0, 0.0], 'yaw' => 0.0, 'staff' => false],
                'b' => ['position' => [5.0, 0.0, 1.0], 'yaw' => 180.0, 'staff' => false], 'roles' => []],
        ];
    }

    public function test_room_places_and_untouched_list_stores_nothing(): void {
        $places = roleplaces::from_room($this->room());
        $this->assertSame(['rp-check-in-a', 'rp-check-in-b', 'rp-gate-a', 'rp-gate-b'], array_column($places, 'id'));
        $this->assertSame('Agent', $places[0]['name']);
        $this->assertTrue($places[0]['staff']);
        $this->assertSame('', $places[2]['name']);
        // The room's own list (reset), or a move smaller than half a centimetre: not stored.
        $this->assertNull(roleplaces::normalise($places, $this->room()));
        $places[1]['position'][0] += 0.001;
        $this->assertNull(roleplaces::normalise($places, $this->room()));
    }

    public function test_moved_and_reworded_pair_is_stored_with_only_the_changed_text(): void {
        $places = roleplaces::from_room($this->room());
        $places[0]['position'] = [1.5, 0.0, 3.0];
        $places[1]['name'] = 'Passenger';
        $stored = roleplaces::normalise($places, $this->room());
        $this->assertCount(4, $stored);
        // Untouched text is left out, so it stays the room's (translated) text; the changed text is the teacher's.
        $this->assertArrayNotHasKey('name', $stored[0]);
        $this->assertArrayNotHasKey('prompt', $stored[1]);
        $this->assertSame('Passenger', $stored[1]['name']);

        $this->resetAfterTest();
        $pairs = roleplaces::to_pairs($stored, $this->room(), \context_system::instance());
        $this->assertSame('check_in', $pairs[0]['name']);
        $this->assertSame([1.5, 0.0, 3.0], $pairs[0]['a']['position']);
        $this->assertSame(['name' => 'Agent', 'prompt' => 'Check the passport.'], $pairs[0]['roles'][0]);
        $this->assertSame(['name' => 'Passenger', 'prompt' => 'You have one bag.'], $pairs[0]['roles'][1]);
        // A pair without any role text has no roles, as the room's own.
        $this->assertSame([], $pairs[1]['roles']);
        // No list of its own: the room's pairs.
        $this->assertSame($this->room(), roleplaces::to_pairs(null, $this->room(), \context_system::instance()));
    }

    public function test_pair_added_and_pair_removed(): void {
        $this->resetAfterTest();
        $places = array_slice(roleplaces::from_room($this->room()), 0, 2);
        $places[] = ['id' => 'rp-pair1-a', 'pair' => 'pair1', 'side' => 'a', 'position' => [0, 0, 0], 'yaw' => -90,
            'name' => 'Person A', 'prompt' => ''];
        $places[] = ['id' => 'rp-pair1-b', 'pair' => 'pair1', 'side' => 'b', 'position' => [1.2, 0, 0], 'yaw' => 90,
            'name' => 'Person B', 'prompt' => ''];
        $stored = roleplaces::normalise($places, $this->room());
        $this->assertSame(['check_in', 'check_in', 'pair1', 'pair1'], array_column($stored, 'pair'));
        $pairs = roleplaces::to_pairs($stored, $this->room(), \context_system::instance());
        $this->assertSame(['check_in', 'pair1'], array_column($pairs, 'name'));
        $this->assertSame('Person B', $pairs[1]['roles'][1]['name']);
    }

    public function test_validator_rules(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['environment']['bounds'] = ['min' => [-6, 0, -6], 'max' => [6, 0, 6]];
        $scene['roleplaces'] = roleplaces::from_room($this->room());
        $this->assertSame([], scene_validator::validate($scene));

        $bad = $scene;
        $bad['roleplaces'][0]['position'] = [40, 0, 0];
        $bad['roleplaces'][1]['side'] = 'c';
        $bad['roleplaces'][2]['name'] = str_repeat('x', 401);
        unset($bad['roleplaces'][3]);
        $bad['roleplaces'] = array_values($bad['roleplaces']);
        $errors = implode("\n", scene_validator::validate($bad));
        $this->assertStringContainsString('roleplaces[0].position is outside the room', $errors);
        $this->assertStringContainsString('roleplaces[1]: pair must be', $errors);
        $this->assertStringContainsString('roleplaces[2].name must be text of at most 400', $errors);
        $this->assertStringContainsString('pair gate must have both its places', $errors);
    }
}
