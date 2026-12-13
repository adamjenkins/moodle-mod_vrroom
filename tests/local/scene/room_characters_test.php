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

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of a room's example people (room_characters, G2): the airport's check-in agent and security officer offered
 * in the editor in the reader's language; a scene holds only the people put in it; the examples are valid scene
 * characters; their endings as task targets.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_characters::class)]
final class room_characters_test extends \advanced_testcase {
    /**
     * The airport's examples (the editor's offer): three people (the second guard enforces the house rule), with their
     * texts from the lang file, at the room's staff sides; any other room has none. A scene's characters are only the
     * people it holds.
     */
    public function test_examples_and_own_list(): void {
        $airport = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport'];
        $people = room_characters::examples_for($airport);
        $this->assertSame(['c-airport-checkin', 'c-airport-security', 'c-airport-guard-2'], array_column($people, 'id'));
        $this->assertSame('Check-in agent', $people[0]['name']);
        $this->assertSame(get_string('npc_airport_checkin_a', 'mod_vrroom'), $people[0]['dialogue']['lines']['a']['text']);
        $this->assertSame('To Paris.', $people[0]['dialogue']['lines']['a']['replies'][0]['text']);
        $this->assertSame('roleplay:checkin:b', $people[0]['place']['spot']);
        $this->assertSame('roleplay:security:b', $people[1]['place']['spot']);
        $this->assertSame([], room_characters::examples_for(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'cafe-bar']));
        $this->assertSame([], room_characters::examples_for(null));

        // Only the people a scene holds: the examples never appear by themselves.
        $this->assertSame([], room_characters::of(['environment' => $airport]));
        $this->assertSame([], room_characters::of(['environment' => $airport, 'characters' => []]));
        $own = [['id' => 'c-1', 'name' => 'Pilot']];
        $this->assertSame($own, room_characters::of(['environment' => $airport, 'characters' => $own]));
    }

    /**
     * The examples are valid scene characters (so the editor can save them once copied), and their endings are the
     * task targets the editor offers ('<person>-<ending>').
     */
    public function test_examples_valid_and_their_endings(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['characters'] = room_characters::examples_for(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport']);
        $this->assertSame([], scene_validator::validate($scene));
        $endings = \mod_vrroom\local\editor\editor_manager::dialogue_endings($scene['characters'][0]['dialogue']);
        $this->assertSame(['Not_flying', 'No_passport', 'Checked_in'], $endings);
        $security = \mod_vrroom\local\editor\editor_manager::dialogue_endings($scene['characters'][1]['dialogue']);
        $this->assertSame(['Through_security'], $security);
        $this->assertSame([], \mod_vrroom\local\editor\editor_manager::dialogue_endings(null));
    }
}
