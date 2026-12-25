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

namespace mod_vrroom\backup;

use backup;
use backup_controller;
use mod_vrroom\local\scene\scene_validator;
use restore_controller;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');
require_once($CFG->dirroot . '/mod/vrroom/backup/moodle2/restore_vrroom_activity_task.class.php');

/**
 * Conditions that wait on a course activity ({activity: cmid}) follow the course into a restored copy wherever they
 * stand: a house rule's until and from, a person's dialogue starts and a screen's entries, at any depth of not, all and
 * any (DESIGN-story-library defect 3: before, only a house rule's top-level until was followed). A room with no such
 * condition keeps its scene JSON byte for byte.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\restore_vrroom_activity_task::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\scene\id_paths::class)]
final class restore_conditions_test extends \advanced_testcase {
    /**
     * A course with completion, a VR room and a page to wait on.
     *
     * @return array [course, VR room course module, page course module id, the room's scene row]
     */
    private function setup_course(): array {
        global $DB;
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'enablecompletion' => 1]);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $page = $this->getDataGenerator()->create_module('page', ['course' => $course->id, 'name' => 'Safety rules',
            'completion' => COMPLETION_TRACKING_MANUAL]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        return [$course, $cm, (int)$page->cmid, $row];
    }

    /**
     * Back up a course without user data and restore it into a new course.
     *
     * @param \stdClass $course The course.
     * @return int The new course's id.
     */
    private function backup_and_restore(\stdClass $course): int {
        global $USER;
        $bc = new backup_controller(
            backup::TYPE_1COURSE,
            $course->id,
            backup::FORMAT_MOODLE,
            backup::INTERACTIVE_NO,
            backup::MODE_IMPORT,
            $USER->id
        );
        $backupid = $bc->get_backupid();
        $bc->execute_plan();
        $bc->destroy();
        $newcourseid = \restore_dbops::create_new_course('Restored course', 'restored_' . $course->id, $course->category);
        $rc = new restore_controller(
            $backupid,
            $newcourseid,
            backup::INTERACTIVE_NO,
            backup::MODE_GENERAL,
            $USER->id,
            backup::TARGET_NEW_COURSE
        );
        $this->assertTrue($rc->execute_precheck());
        $rc->execute_plan();
        $rc->destroy();
        return (int)$newcourseid;
    }

    /**
     * The restored room's scene JSON and the restored page's course module id.
     *
     * @param int $courseid The restored course.
     * @return array [scene JSON, page cmid]
     */
    private static function restored(int $courseid): array {
        global $DB;
        $rooms = get_fast_modinfo($courseid)->get_instances_of('vrroom');
        $pages = get_fast_modinfo($courseid)->get_instances_of('page');
        $vrroomid = (int)reset($rooms)->instance;
        return [$DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $vrroomid], MUST_EXIST), (int)reset($pages)->id];
    }

    /**
     * A rule's condition on a course activity waits, in the restored course, on the restored page: in the activity's own
     * tasks and in every version of them kept for its attempts.
     */
    public function test_a_rules_activity_condition_follows_the_course(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $cm, $pagecmid] = $this->setup_course();
        $when = fn(int $cmid): array => ['all' => [['activity' => $cmid], ['not' => ['activity' => 999999]]]];
        $graph = json_decode($DB->get_field('vrroom', 'graphjson', ['id' => $cm->instance], MUST_EXIST), true);
        $graph['rules'] = [['id' => 'r-read', 'on' => ['on' => 'start'], 'when' => $when($pagecmid),
            'actions' => [['do' => 'say', 'text' => 'You read it.']]]];
        $this->assertSame([], \mod_vrroom\local\graph\graph_validator::validate($graph));
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $cm->instance]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $cm->instance]);

        $newcourseid = $this->backup_and_restore($course);
        [, $newpage] = self::restored($newcourseid);
        $this->assertNotSame($pagecmid, $newpage);
        $rooms = get_fast_modinfo($newcourseid)->get_instances_of('vrroom');
        $vrroomid = (int)reset($rooms)->instance;
        $stored = array_values($DB->get_fieldset_select('vrroom_graphs', 'graphjson', 'vrroomid = ?', [$vrroomid]));
        $this->assertNotEmpty($stored);
        $stored[] = $DB->get_field('vrroom', 'graphjson', ['id' => $vrroomid], MUST_EXIST);
        foreach ($stored as $json) {
            $this->assertEquals($when($newpage), json_decode($json, true)['rules'][0]['when']);
        }
    }

    /**
     * Activity conditions nested in a house rule's from, a dialogue's starts and a screen's entries wait, in the
     * restored course, on the restored page; an id the backup does not hold stays as it was.
     */
    public function test_nested_activity_conditions_follow_the_course(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , $pagecmid, $row] = $this->setup_course();
        $scene = json_decode($row->scenejson, true);
        $scene['zones'][] = ['id' => 'z-gate', 'name' => 'No entry', 'center' => [0, 1.25, 3], 'size' => [3, 2.5, 0.6]];
        $scene['houserules'] = [['id' => 'hr-gate', 'name' => 'No entry', 'zone' => 'z-gate',
            'until' => [['activity' => $pagecmid]],
            'from' => [['not' => ['all' => [['activity' => $pagecmid], ['object' => 'z-gate']]]], ['activity' => 999999]],
            'enforcers' => [], 'strikes' => 3, 'warnings' => [], 'reset' => ['show' => 'fade', 'line' => '']]];
        $scene['characters'] = [['id' => 'c-guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 2], 'yaw' => 0],
            'dialogue' => ['start' => [['when' => ['any' => [['activity' => $pagecmid]]], 'line' => 'done'], ['line' => 'hello']],
                'lines' => ['hello' => ['text' => 'Hello.'], 'done' => ['text' => 'You read the rules.']]]]];
        $scene['screens'] = ['board' => [['when' => ['activity' => $pagecmid], 'text' => 'Read'], ['text' => 'Not yet']]];
        $this->assertSame([], scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        [$json, $newpage] = self::restored($this->backup_and_restore($course));
        $this->assertNotSame($pagecmid, $newpage);
        $restored = json_decode($json, true);
        $rule = $restored['houserules'][0];
        $this->assertSame([['activity' => $newpage]], $rule['until']);
        $this->assertSame($newpage, $rule['from'][0]['not']['all'][0]['activity']);
        $this->assertSame(['object' => 'z-gate'], $rule['from'][0]['not']['all'][1]);
        $this->assertSame(['activity' => 999999], $rule['from'][1]);
        $this->assertSame($newpage, $restored['characters'][0]['dialogue']['start'][0]['when']['any'][0]['activity']);
        $this->assertSame($newpage, $restored['screens']['board'][0]['when']['activity']);
    }

    /**
     * A room with no activity condition is not written again: its scene JSON is byte-equal after the restore.
     */
    public function test_room_without_activity_conditions_is_byte_equal(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , , $row] = $this->setup_course();
        [$json] = self::restored($this->backup_and_restore($course));
        $this->assertSame($row->scenejson, $json);
    }
}
