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

namespace mod_vrroom\external;

use core_external\external_api;
use vrroomruntime_builtin\external\live_join;
use vrroomruntime_builtin\external\live_rooms;

/**
 * Tests that live rooms can be listed and joined whatever the activity or the group is called.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(live_rooms::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(live_join::class)]
final class live_room_names_test extends \advanced_testcase {
    /**
     * List and join the first live room as a learner, each answer cleaned as the web service does.
     *
     * @param string $name the activity's name, as stored
     * @param string $groupname the learner's group's name as stored, or '' for no groups
     * @return string[] the room's name in the list, and after joining
     */
    private function room_names(string $name, string $groupname = ''): array {
        global $DB;
        $this->resetAfterTest();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $module = $gen->create_module('vrroom', [
            'course' => $course->id,
            'name' => $name,
            'groupmode' => $groupname === '' ? NOGROUPS : SEPARATEGROUPS,
        ]);
        $DB->update_record('vrroom', (object)['id' => $module->id, 'livemode' => 1, 'livemaxusers' => 6, 'liverooms' => 1]);
        $user = $gen->create_and_enrol($course, 'student');
        $groupid = 0;
        if ($groupname !== '') {
            $groupid = (int)$gen->create_group(['courseid' => $course->id, 'name' => $groupname])->id;
            $gen->create_group_member(['groupid' => $groupid, 'userid' => $user->id]);
        }
        /** @var \mod_vrroom_generator $vrroomgen */
        $vrroomgen = $gen->get_plugin_generator('mod_vrroom');
        $attempt = $vrroomgen->create_attempt((int)$module->id, (int)$user->id);
        $this->setUser($user);

        $list = external_api::clean_returnvalue(live_rooms::execute_returns(), live_rooms::execute((int)$module->cmid, $groupid));
        $joined = external_api::clean_returnvalue(
            live_join::execute_returns(),
            live_join::execute((int)$module->cmid, (int)$attempt->id, $groupid, 1)
        );
        return [$list['rooms'][0]['name'], $joined['roomname']];
    }

    /**
     * An activity whose name shows a tag as text.
     */
    public function test_activity_name_with_an_escaped_tag(): void {
        [$listed, $joined] = $this->room_names('The &lt;video&gt; tag');
        $this->assertSame('The <video> tag: live room 1', $listed);
        $this->assertSame('The <video> tag: live room 1', $joined);
    }

    /**
     * A group whose name shows a tag as text.
     */
    public function test_group_name_with_an_escaped_tag(): void {
        [, $joined] = $this->room_names('Studio', '&lt;audio&gt; club');
        $this->assertSame('Studio, <audio> club: live room 1', $joined);
    }
}
