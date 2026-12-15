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

namespace mod_vrroom\local\story;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/user/externallib.php');

/**
 * Tests of the dismissed story problems (a teacher's preference per activity, set through core's preference web
 * service): only the teacher's own, only where they may edit the room, cleaned and capped, gone with the activity.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(dismissals::class)]
final class dismissals_test extends \advanced_testcase {
    /**
     * Set preferences through core's web service, as the Story tab does (core_user/repository setUserPreference).
     *
     * @param string $name
     * @param string $value
     * @param int $userid
     * @return array the service's answer (saved, warnings)
     */
    private static function set(string $name, string $value, int $userid): array {
        return \core_user_external::set_user_preferences([['name' => $name, 'value' => $value, 'userid' => $userid]]);
    }

    /**
     * Malformed keys and repeats are dropped; at most MAX_KEYS keys and MAX_LENGTH characters are kept.
     */
    public function test_clean(): void {
        $messy = ['zone_nested zone:a,zone:b', 'zone_nested zone:a,zone:b', '<b>x</b>', 7, 'zone_nested', 'Zone nested zone:a'];
        $this->assertSame('["zone_nested zone:a,zone:b"]', dismissals::clean(json_encode($messy)));
        $this->assertSame('[]', dismissals::clean('not json'));
        $this->assertSame('[]', dismissals::clean(null));
        $many = array_map(fn($i) => "label_empty label:l$i", range(1, 80));
        $kept = json_decode(dismissals::clean(json_encode($many)), true);
        $this->assertCount(dismissals::MAX_KEYS, $kept);
        $long = array_map(fn($i) => 'zone_nested zone:' . str_repeat('z', 90) . $i . ',zone:' . str_repeat('y', 90), range(1, 20));
        $this->assertLessThanOrEqual(dismissals::MAX_LENGTH, strlen(dismissals::clean(json_encode($long))));
    }

    /**
     * A teacher who may edit the room sets their own dismissals through core's web service, cleaned. A student, a
     * teacher of another course, another user's preference and an activity that is not a VR room are refused.
     */
    public function test_set_through_core(): void {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $other = $generator->create_course(['summary' => '']);
        $vrroom = $generator->create_module('vrroom', ['course' => $course->id]);
        $page = $generator->create_module('page', ['course' => $course->id]);
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        $student = $generator->create_and_enrol($course, 'student');
        $elsewhere = $generator->create_and_enrol($other, 'editingteacher');
        $name = dismissals::name((int)$vrroom->cmid);
        $value = json_encode(['zone_nested zone:a,zone:b', 'bad key']);

        $this->setUser($teacher);
        $result = self::set($name, $value, (int)$teacher->id);
        $this->assertSame([], $result['warnings']);
        $this->assertSame('["zone_nested zone:a,zone:b"]', get_user_preferences($name, null, $teacher));
        $this->assertSame(['zone_nested zone:a,zone:b'], dismissals::of((int)$vrroom->cmid));
        // Not someone else's.
        $result = self::set($name, $value, (int)$student->id);
        $this->assertNotEmpty($result['warnings']);
        $this->assertNull(get_user_preferences($name, null, $student));

        foreach ([$student, $elsewhere] as $user) {
            $this->setUser($user);
            $result = self::set($name, $value, (int)$user->id);
            $this->assertNotEmpty($result['warnings']);
            $this->assertNull(get_user_preferences($name, null, $user));
        }
        // A course module id that is not a VR room's.
        $this->setUser($teacher);
        $result = self::set(dismissals::name((int)$page->cmid), $value, (int)$teacher->id);
        $this->assertNotEmpty($result['warnings']);
        $this->assertFalse(dismissals::can_set($teacher, 'mod_vrroom_storydismissed_abc'));
    }

    /**
     * Deleting the activity deletes every teacher's dismissals for it, and only for it.
     */
    public function test_deleted_with_the_activity(): void {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $gone = $generator->create_module('vrroom', ['course' => $course->id]);
        $kept = $generator->create_module('vrroom', ['course' => $course->id]);
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        $other = $generator->create_and_enrol($course, 'editingteacher');
        foreach ([$teacher, $other] as $user) {
            set_user_preference(dismissals::name((int)$gone->cmid), '["label_empty label:x"]', $user);
            set_user_preference(dismissals::name((int)$kept->cmid), '["label_empty label:y"]', $user);
        }

        \core_courseformat\formatactions::cm($course->id)->delete((int)$gone->cmid);

        global $DB;
        // Read from the table: set_user_preference() also caches on the user objects above.
        foreach ([$teacher, $other] as $user) {
            $gonename = dismissals::name((int)$gone->cmid);
            $keptname = dismissals::name((int)$kept->cmid);
            $this->assertFalse($DB->record_exists('user_preferences', ['userid' => $user->id, 'name' => $gonename]));
            $value = $DB->get_field('user_preferences', 'value', ['userid' => $user->id, 'name' => $keptname]);
            $this->assertSame('["label_empty label:y"]', $value);
        }
    }
}
