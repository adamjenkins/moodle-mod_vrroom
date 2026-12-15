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

namespace mod_vrroom\local\stories;

use core_courseformat\output\local\content\activitychooserbutton;

/**
 * "VR room from a story" in a section's "Add content" menu (menu::before_activitychooserbutton(), db/hooks.php).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(menu::class)]
final class menu_test extends \advanced_testcase {
    /**
     * The story links of a section's "Add content" menu as core renders it for the current user (the hook dispatched
     * as on a course page).
     *
     * @param \stdClass $course The course.
     * @param int $sectionnum The section.
     * @return string[] Their addresses.
     */
    private static function story_links(\stdClass $course, int $sectionnum): array {
        global $PAGE;
        $section = get_fast_modinfo($course)->get_section_info($sectionnum);
        $data = (new activitychooserbutton($section))->export_for_template($PAGE->get_renderer('core'));
        $links = [];
        foreach ($data->actionlinks as $link) {
            if ((string)($link->text ?? '') === get_string('storymenu', 'mod_vrroom')) {
                $links[] = (string)$link->url;
            }
        }
        return $links;
    }

    /**
     * A teacher who may add VR rooms gets the link in each section, to the course's story library with that section.
     */
    public function test_a_teacher_gets_the_link_with_the_section(): void {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'numsections' => 3]);
        $this->setUser($this->getDataGenerator()->create_and_enrol($course, 'editingteacher'));
        $section = get_fast_modinfo($course)->get_section_info(2);
        $this->assertSame(
            [(new \moodle_url('/mod/vrroom/stories.php', ['course' => $course->id, 'sectionid' => $section->id]))->out(false)],
            self::story_links($course, 2)
        );
    }

    /**
     * Security (cross-course): the link is offered only in a course whose context passed the check. A teacher of
     * course A gets none in course B's menus, and B's teacher none in A's; a student gets none.
     */
    public function test_only_in_a_course_the_user_may_use(): void {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $coursea = $generator->create_course(['summary' => '', 'numsections' => 1]);
        $courseb = $generator->create_course(['summary' => '', 'numsections' => 1]);
        $teachera = $generator->create_and_enrol($coursea, 'editingteacher');
        $teacherb = $generator->create_and_enrol($courseb, 'editingteacher');
        $student = $generator->create_and_enrol($coursea, 'student');

        $this->setUser($teachera);
        $this->assertCount(1, self::story_links($coursea, 1));
        $this->assertSame([], self::story_links($courseb, 1));
        $this->setUser($teacherb);
        $this->assertSame([], self::story_links($coursea, 1));
        $this->assertCount(1, self::story_links($courseb, 1));
        $this->setUser($student);
        $this->assertSame([], self::story_links($coursea, 1));
    }

    /**
     * With the VR room disabled on the site there is no link (the story library refuses then too).
     */
    public function test_none_while_the_vr_room_is_disabled(): void {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'numsections' => 1]);
        $this->setUser($this->getDataGenerator()->create_and_enrol($course, 'editingteacher'));
        \core\plugininfo\mod::enable_plugin('vrroom', 0);
        $this->assertSame([], self::story_links($course, 1));
    }
}
