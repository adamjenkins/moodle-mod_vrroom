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
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\template\registry as template_registry;
use restore_controller;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');
require_once($CFG->dirroot . '/backup/moodle2/backup_plan_builder.class.php');
require_once($CFG->dirroot . '/backup/moodle2/restore_plan_builder.class.php');
require_once($CFG->dirroot . '/mod/vrroom/backup/moodle2/backup_vrroom_activity_task.class.php');
require_once($CFG->dirroot . '/mod/vrroom/backup/moodle2/restore_vrroom_activity_task.class.php');

/**
 * Backup and restore of VR room activities into a new course.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\backup_vrroom_activity_structure_step::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\restore_vrroom_activity_structure_step::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\restore_vrroom_activity_task::class)]
final class backup_restore_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A course with a question bank, a two-station gallery walk (one question) and a student
     * attempt with a visit, an answer and a finish.
     *
     * @return array [course, vrroom row, cm, question, student, attempt]
     */
    private function create_setup(): array {
        global $DB;
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $student = $generator->create_and_enrol($course, 'student');

        $qbank = $generator->create_module('qbank', ['course' => $course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $question = $qgen->create_question('truefalse', null, ['category' => $category->id, 'name' => 'Q1']);

        $module = $generator->create_module('vrroom', [
            'course' => $course->id,
            'name' => 'Museum walk',
            'stationtitles' => 'Vase|Portrait',
            'stationquestions' => 'Q1|',
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $cm = get_coursemodule_from_id('vrroom', $module->cmid, 0, false, MUST_EXIST);

        /** @var \mod_vrroom_generator $vrroomgen */
        $vrroomgen = $generator->get_plugin_generator('mod_vrroom');
        $attempt = $vrroomgen->create_attempt((int)$vrroom->id, (int)$student->id);
        $scene = instance_manager::get_scenes((int)$vrroom->id)[0];
        $vrroomgen->record_event($attempt, 'entered', 'zone', $scene['id'], $scene['zones'][0]['id']);
        $vrroomgen->record_event($attempt, 'carried', 'zone', $scene['id'], $scene['zones'][0]['id'], true, null, 'wood#2');
        $vrroomgen->record_event(
            $attempt,
            'answered',
            'question',
            null,
            '1',
            false,
            ['fraction' => 1.0, 'state' => 'gradedright', 'mark' => 1.0, 'maxmark' => 1.0]
        );

        return [$course, $vrroom, $cm, $question, $student, $attempt];
    }

    /**
     * Back up a course (optionally with user data) and restore it into a new course.
     *
     * @param \stdClass $course the course
     * @param \stdClass $cm the VR room course module (its userinfo setting is forced too)
     * @param bool $users include user data
     * @return int new course id
     */
    private function backup_and_restore(\stdClass $course, \stdClass $cm, bool $users): int {
        global $USER;
        $bc = new backup_controller(
            backup::TYPE_1COURSE,
            $course->id,
            backup::FORMAT_MOODLE,
            backup::INTERACTIVE_NO,
            backup::MODE_IMPORT,
            $USER->id
        );
        $bc->get_plan()->get_setting('users')->set_status(\backup_setting::NOT_LOCKED);
        $bc->get_plan()->get_setting('users')->set_value($users);
        // In import mode the activity's userinfo setting does not follow the root setting.
        $activitysetting = $bc->get_plan()->get_setting('vrroom_' . $cm->id . '_userinfo');
        $activitysetting->set_status(\backup_setting::NOT_LOCKED);
        $activitysetting->set_value($users);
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
        $rc->get_plan()->get_setting('users')->set_status(\backup_setting::NOT_LOCKED);
        $rc->get_plan()->get_setting('users')->set_value($users);
        $this->assertTrue($rc->execute_precheck());
        $rc->execute_plan();
        $rc->destroy();

        return (int)$newcourseid;
    }

    /**
     * The restored VR room activity of a course.
     *
     * @param int $courseid course id
     * @return array [vrroom row, cm_info]
     */
    private function get_restored(int $courseid): array {
        global $DB;
        $instances = get_fast_modinfo($courseid)->get_instances_of('vrroom');
        $this->assertCount(1, $instances);
        $cm = reset($instances);
        return [$DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST), $cm];
    }

    /**
     * With user data: settings, scenes, graphs, slots, remapped references, attempts, usages and events.
     */
    public function test_backup_restore_with_user_data(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, $question, $student, $attempt] = $this->create_setup();
        // The student's own time pressure (a user override), set by the admin.
        \mod_vrroom\local\attempt\overrides::set((int)$vrroom->id, (int)$student->id, 50);

        $newcourseid = $this->backup_and_restore($course, $cm, true);
        [$new, $newcm] = $this->get_restored($newcourseid);
        $newcontext = \context_module::instance($newcm->id);

        // Activity settings and the graph are identical; ids are uuids, so nothing was remapped.
        $this->assertSame($vrroom->name, $new->name);
        $this->assertSame($vrroom->runtime, $new->runtime);
        $this->assertSame($vrroom->template, $new->template);
        $this->assertEquals($vrroom->graphversion, $new->graphversion);
        $this->assertSame($vrroom->graphjson, $new->graphjson);
        $this->assertEquals(
            $DB->get_records_menu('vrroom_graphs', ['vrroomid' => $vrroom->id], 'version', 'version, graphjson'),
            $DB->get_records_menu('vrroom_graphs', ['vrroomid' => $new->id], 'version', 'version, graphjson')
        );
        $this->assertEquals(
            $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder', 'idnumber, scenejson'),
            $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $new->id], 'sortorder', 'idnumber, scenejson')
        );

        // The slot and its reference point at the new activity and a remapped bank entry.
        $slots = $DB->get_records('vrroom_slots', ['vrroomid' => $new->id]);
        $this->assertCount(1, $slots);
        $slot = reset($slots);
        $this->assertEquals(1, $slot->slot);
        $reference = $DB->get_record(
            'question_references',
            ['component' => 'mod_vrroom', 'questionarea' => 'slot', 'itemid' => $slot->id],
            '*',
            MUST_EXIST
        );
        $this->assertEquals($newcontext->id, $reference->usingcontextid);
        $this->assertNotEquals($question->questionbankentryid, $reference->questionbankentryid);
        $bankcontextid = $DB->get_field_sql(
            "SELECT qc.contextid
               FROM {question_bank_entries} qbe
               JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid
              WHERE qbe.id = :id",
            ['id' => $reference->questionbankentryid],
            MUST_EXIST
        );
        $bankcontext = \context::instance_by_id($bankcontextid);
        $this->assertSame((int)$newcourseid, (int)$bankcontext->get_course_context()->instanceid);

        // The template config names the remapped entry too.
        $config = json_decode($new->templateconfig);
        $this->assertEquals($reference->questionbankentryid, $config->stations[0]->questionbankentryid);

        // The attempt, its usage and its events came across.
        $attempts = $DB->get_records('vrroom_attempts', ['vrroomid' => $new->id]);
        $this->assertCount(1, $attempts);
        $newattempt = reset($attempts);
        $this->assertEquals($student->id, $newattempt->userid);
        $this->assertEquals(1, $newattempt->attempt);
        $this->assertSame($attempt->slotmap, $newattempt->slotmap);
        $this->assertEquals($attempt->graphversion, $newattempt->graphversion);
        $this->assertNotEquals($attempt->uniqueid, $newattempt->uniqueid);
        $usage = $DB->get_record('question_usages', ['id' => $newattempt->uniqueid], '*', MUST_EXIST);
        $this->assertSame('mod_vrroom', $usage->component);
        $this->assertEquals($newcontext->id, $usage->contextid);
        $this->assertEquals(1, $DB->count_records('question_attempts', ['questionusageid' => $usage->id]));

        $oldevents = $DB->get_records('vrroom_events', ['attemptid' => $attempt->id], 'id ASC');
        $newevents = $DB->get_records('vrroom_events', ['attemptid' => $newattempt->id], 'id ASC');
        $this->assertSame(array_column($oldevents, 'verb'), array_column($newevents, 'verb'));
        $this->assertSame(array_column($oldevents, 'objectid'), array_column($newevents, 'objectid'));
        $this->assertSame(array_column($oldevents, 'relatedid'), array_column($newevents, 'relatedid'));
        $this->assertContains('wood#2', array_column($newevents, 'relatedid'));
        $this->assertSame(array_column($oldevents, 'clientasserted'), array_column($newevents, 'clientasserted'));
        // Same site: every statement id collided with the original and was renewed.
        $this->assertEmpty(array_intersect(
            array_column($oldevents, 'statementid'),
            array_column($newevents, 'statementid')
        ));

        // The user override came across for the same student, with who set it.
        $override = \mod_vrroom\local\attempt\overrides::get((int)$new->id, (int)$student->id);
        $this->assertNotNull($override);
        $this->assertSame(50, (int)$override->timepressure);
        $this->assertEquals(get_admin()->id, $override->usermodified);

        // A replay of the restored attempt gives the same score.
        $this->assertEqualsWithDelta((float)$attempt->score, (float)$newattempt->score, 1e-6);
        $restoredresult = \mod_vrroom\local\attempt\attempt_manager::evaluate($newattempt);
        $this->assertEqualsWithDelta((float)$attempt->score, $restoredresult->score, 1e-6);
    }

    /**
     * Without user data no attempts, events or usages are restored, but the activity is complete.
     */
    public function test_backup_restore_without_user_data(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, , $student] = $this->create_setup();
        \mod_vrroom\local\attempt\overrides::set((int)$vrroom->id, (int)$student->id, 0);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new, $newcm] = $this->get_restored($newcourseid);

        $this->assertSame($vrroom->graphjson, $new->graphjson);
        $this->assertEquals(1, $DB->count_records('vrroom_slots', ['vrroomid' => $new->id]));
        $this->assertEquals(0, $DB->count_records('vrroom_attempts', ['vrroomid' => $new->id]));
        $this->assertEquals(0, $DB->count_records('vrroom_overrides', ['vrroomid' => $new->id]));
        $this->assertEquals(0, $DB->count_records(
            'question_usages',
            ['component' => 'mod_vrroom', 'contextid' => \context_module::instance($newcm->id)->id]
        ));
    }

    /**
     * A gallery in a room-pack room: the scene and the config (with its snapshot) come across
     * byte-identical; without the pack the restored activity still compiles from the snapshot and
     * its launch config marks the room missing.
     */
    public function test_backup_restore_pack_room(): void {
        global $CFG, $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        environment_registry::phpunit_set_packs(['testpack' => $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack']);

        $course = $this->getDataGenerator()->create_course();
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
            'gallery_environment' => 'testpack/a',
        ]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $config = json_decode($vrroom->templateconfig);
        $this->assertSame('testpack/a', $config->environment);
        $this->assertNotEmpty($config->envsnapshot);
        $scenejson = $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $vrroom->id], MUST_EXIST);
        $this->assertSame('pack', json_decode($scenejson, true)['environment']['type']);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new, $newcm] = $this->get_restored($newcourseid);
        $this->assertSame($vrroom->templateconfig, $new->templateconfig);
        $this->assertSame($scenejson, $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST));

        // The pack is gone (another site): compile from the snapshot, launch with a missing room.
        environment_registry::phpunit_set_packs([]);
        $newcontext = \context_module::instance($newcm->id);
        $compiled = template_registry::get('gallery')->compile(json_decode($new->templateconfig), $newcontext);
        $this->assertSame(json_decode($scenejson, true)['environment'], $compiled->scenes[0]['environment']);
        $launch = config_builder::build($newcm, $newcontext, $new, null, $USER);
        $this->assertTrue($launch['scenes'][0]['environment']['missing']);
        $this->assertArrayNotHasKey('url', $launch['scenes'][0]['environment']);
        $this->assertSame(['credits' => [], 'missing' => ['testpack/a']], environment_registry::describe_scenes(
            instance_manager::get_scenes((int)$new->id)
        ));
    }

    /**
     * A group talk orb comes across a backup and restore as it was: its label and colour.
     */
    public function test_backup_restore_orb(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $orb = ['id' => 'o-red', 'kind' => 'orb', 'name' => 'Red table', 'position' => [1, 1.2, 0], 'rotation' => [0, 0, 0],
            'label' => 'Group A', 'colour' => '#d9534f'];
        $scene['interactables'][] = $orb;
        $this->assertSame([], scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        $orbs = array_values(array_filter($restored['interactables'], fn($item) => ($item['kind'] ?? '') === 'orb'));
        $this->assertSame([$orb], $orbs);
    }

    /**
     * A painting comes back line by line as it was.
     */
    public function test_backup_restore_paint(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $paint = ['id' => 'pa-1', 'kind' => 'paint', 'name' => 'Paint 1', 'alt' => 'An arrow to the door',
            'position' => [1, 1.2, 0], 'rotation' => [0, 90, 0], 'light' => 0.4, 'unlit' => false,
            'lines' => [['tool' => 'spray', 'colour' => '#d3202f', 'size' => 80, 'seed' => 12345, 'points' => [0, 0, 900, -40]]]];
        $scene['interactables'][] = $paint;
        $this->assertSame([], scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        $paints = array_values(array_filter($restored['interactables'], fn($item) => ($item['kind'] ?? '') === 'paint'));
        $this->assertSame([$paint], $paints);
    }

    /**
     * Tools, lanes and canvases come back as they were, and so do the paintings of the visits; without user data there are none.
     */
    public function test_backup_restore_tools_and_paintings(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $box = ['kind' => 'grabbable', 'position' => [1, 1, 0], 'rotation' => [0, 0, 0], 'shape' => 'box',
            'size' => [0.1, 0.1, 0.6]];
        $scene['interactables'] = array_merge($scene['interactables'], $new = [
            ['id' => 'stick', 'name' => 'Stick'] + $box + ['tool' => ['does' => 'strike', 'stays' => true, 'on' => ['ball']]],
            ['id' => 'ball', 'name' => 'Ball'] + $box + ['struck' => ['gone' => true]],
            ['id' => 'easel', 'kind' => 'canvas', 'name' => 'Easel', 'position' => [-1, 0, 0], 'rotation' => [0, 0, 0],
                'width' => 0.9, 'height' => 0.6, 'brushes' => ['round', 'wash'], 'marks' => [10]],
        ]);
        $scene['lanes'] = [['id' => 'words', 'name' => 'Words', 'at' => [0, 0, 0],
            'things' => [['text' => 'run', 'side' => 'left']]]];
        $this->assertSame([], scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $this->setUser($student);
        $attemptid = (int)\mod_vrroom\external\start_attempt::execute((int)$cm->id)['attemptid'];
        $stroke = ['b' => 'round', 'c' => '#1f4e9e', 's' => 180, 't' => 60, 'w' => 77, 'p' => [100, 200, 50, 45, 300, 10, 80, 45]];
        \mod_vrroom\external\save_painting::execute(
            $attemptid,
            (string)$row->idnumber,
            'easel',
            0,
            json_encode([$stroke, ['b' => 'wash'] + $stroke]),
            true
        );
        $this->setAdminUser();
        foreach ([true, false] as $users) {
            $newcourseid = $this->backup_and_restore($course, $cm, $users);
            [$restored] = $this->get_restored($newcourseid);
            $again = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $restored->id], MUST_EXIST), true);
            $this->assertEquals($scene['lanes'], $again['lanes']);
            $this->assertEquals($new, array_slice($again['interactables'], -3));
            $paintings = $DB->get_records_sql('SELECT p.* FROM {vrroom_paintings} p JOIN {vrroom_attempts} a ON a.id = p.attemptid
                WHERE a.vrroomid = ?', [$restored->id]);
            $this->assertCount($users ? 1 : 0, $paintings);
            if ($users) {
                $painting = reset($paintings);
                $this->assertEquals([2, 4, 1, $student->id], [$painting->strokes, $painting->points, $painting->finished,
                    $painting->userid]);
                $this->assertSame(['round', 'wash'], array_column(
                    \mod_vrroom\local\painting\paintings::strokes((int)$painting->id),
                    'b'
                ));
            }
            delete_course($newcourseid, false);
        }
    }

    /**
     * A house rule that waits on a course activity waits, in the restored course, on the restored copy of it; an id the
     * backup does not hold stays as it was (never met there: the rule keeps stopping students until a teacher unticks it).
     */
    public function test_backup_restore_houserule_activity_follows_the_course(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'enablecompletion' => 1]);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $page = $this->getDataGenerator()->create_module('page', ['course' => $course->id, 'name' => 'Safety rules',
            'completion' => COMPLETION_TRACKING_MANUAL]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $scene['zones'][] = ['id' => 'z-gate', 'name' => 'No entry', 'center' => [0, 1.25, 3], 'size' => [3, 2.5, 0.6]];
        $scene['houserules'] = [['id' => 'hr-gate', 'name' => 'No entry', 'zone' => 'z-gate',
            'until' => [['activity' => (int)$page->cmid], ['activity' => 999999]], 'enforcers' => [], 'strikes' => 3,
            'warnings' => [], 'reset' => ['show' => 'fade', 'line' => '']]];
        $this->assertSame([], scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $newpage = array_values(get_fast_modinfo($newcourseid)->get_instances_of('page'))[0];
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        $this->assertSame([['activity' => (int)$newpage->id], ['activity' => 999999]], $restored['houserules'][0]['until']);
    }

    /**
     * A room from an uploaded package the backup does not hold (another activity's) cannot point at whatever package
     * has that number on the restoring site: the restored room and the config name no package.
     */
    public function test_backup_restore_unmapped_package_is_dropped(): void {
        global $CFG, $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        environment_registry::phpunit_set_packs(['testpack' => $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack']);
        $course = $this->getDataGenerator()->create_course();
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
            'gallery_environment' => 'testpack/a',
        ]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $scene['environment']['pack'] = 'pkg77';
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $config = json_decode($DB->get_field('vrroom', 'templateconfig', ['id' => $module->id]), true);
        $config['environment'] = 'pkg77/a';
        $DB->set_field('vrroom', 'templateconfig', json_encode($config), ['id' => $module->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        $this->assertSame('pkg9999999999', $restored['environment']['pack']);
        $this->assertSame('pkg9999999999/a', json_decode($new->templateconfig, true)['environment']);
        // A site library package the activity uses without a copy of its own stays named, on this site.
        $library = $DB->insert_record('vrroom_packages', (object)['vrroomid' => 0, 'userid' => 0, 'kind' => 'room',
            'packageid' => 'library-room', 'version' => '1', 'title' => 'Library room', 'sha256' => str_repeat('0', 64),
            'manifest' => '{}', 'timecreated' => time()]);
        $scene['environment']['pack'] = 'pkg' . $library;
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        $this->assertSame('pkg' . $library, $restored['environment']['pack']);
    }

    /**
     * The room editor mark (customised), the attempt deadline (timedue) and the room editor
     * files (area assets) come across unchanged.
     */
    public function test_backup_restore_customised_timedue_and_assets(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, , , $attempt] = $this->create_setup();

        $customised = time() - 3600;
        $timedue = (int)$attempt->timestart + 900;
        $DB->set_field('vrroom', 'customised', $customised, ['id' => $vrroom->id]);
        $DB->set_field('vrroom_attempts', 'timedue', $timedue, ['id' => $attempt->id]);
        $context = \context_module::instance($cm->id);
        get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => 'assets',
            'itemid' => 4,
            'filepath' => '/',
            'filename' => 'tape.mp3',
        ], 'not really audio');

        $newcourseid = $this->backup_and_restore($course, $cm, true);
        [$new, $newcm] = $this->get_restored($newcourseid);
        $newcontext = \context_module::instance($newcm->id);

        $this->assertEquals($customised, $new->customised);
        $newattempt = $DB->get_record('vrroom_attempts', ['vrroomid' => $new->id], '*', MUST_EXIST);
        $this->assertEquals($timedue, $newattempt->timedue);
        $this->assertEquals($attempt->timestart, $newattempt->timestart);

        $file = get_file_storage()->get_file($newcontext->id, 'mod_vrroom', 'assets', 4, '/', 'tape.mp3');
        $this->assertNotFalse($file);
        $this->assertSame('not really audio', $file->get_content());
    }

    /**
     * A picture in a room's slot (an image object naming the slot, its file in the assets area) comes across
     * with its slot, description and file; where the room has no such slot it launches where it was stored.
     */
    public function test_backup_restore_slot_picture(): void {
        global $CFG, $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        environment_registry::phpunit_set_packs(['testpack' => $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack']);
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
            'gallery_environment' => 'testpack/a',
        ]);
        $cm = get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        get_file_storage()->create_file_from_string(['contextid' => $context->id, 'component' => 'mod_vrroom',
            'filearea' => 'assets', 'itemid' => 7, 'filepath' => '/', 'filename' => 'sunflowers.png'], 'not really a picture');
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $picture = ['id' => 'i-slot', 'kind' => 'image', 'name' => 'Sunflowers', 'position' => [0.0, 1.6, -9.9],
            'rotation' => [0.0, 0.0, 0.0], 'width' => 1.6, 'slot' => 'north_wall_1', 'alt' => 'Sunflowers in a vase.',
            'file' => ['area' => 'assets', 'itemid' => 7, 'filepath' => '/', 'filename' => 'sunflowers.png']];
        $scene['interactables'][] = $picture;
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new, $newcm] = $this->get_restored($newcourseid);
        $newcontext = \context_module::instance($newcm->id);
        $restored = json_decode($DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $new->id], MUST_EXIST), true);
        // JSON keeps 0.0 as 0: compare loosely.
        $found = array_values(array_filter($restored['interactables'], fn($i) => $i['id'] === 'i-slot'));
        $this->assertCount(1, $found);
        $this->assertEquals($picture, $found[0]);
        $this->assertNotFalse(get_file_storage()->get_file($newcontext->id, 'mod_vrroom', 'assets', 7, '/', 'sunflowers.png'));

        // The fixture room has no slot of that name: the picture stays where it was stored, not fitted.
        $launch = config_builder::build($newcm, $newcontext, $new, null, $USER);
        $launched = array_values(array_filter($launch['scenes'][0]['interactables'], fn($i) => $i['id'] === 'i-slot'))[0];
        $this->assertEquals([0.0, 1.6, -9.9], $launched['position']);
        $this->assertArrayNotHasKey('fitbox', $launched);
        $this->assertSame('Sunflowers in a vase.', $launched['alt']);
    }

    /**
     * The live mode settings come across; the live room presences and messages of the original
     * activity are never backed up.
     */
    public function test_backup_restore_live_mode(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, , $student, $attempt] = $this->create_setup();

        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'livemode' => 1, 'livemaxusers' => 4]);
        /** @var \vrroomruntime_builtin_generator $livegen */
        $livegen = $this->getDataGenerator()->get_plugin_generator('vrroomruntime_builtin');
        $peer = $livegen->create_peer(['vrroomid' => $vrroom->id, 'userid' => $student->id, 'attemptid' => $attempt->id]);
        $livegen->create_signal(['vrroomid' => $vrroom->id, 'frompeer' => $peer->peerid, 'topeer' => str_repeat('d', 32)]);

        $newcourseid = $this->backup_and_restore($course, $cm, true);
        [$new] = $this->get_restored($newcourseid);

        $this->assertEquals(1, $new->livemode);
        $this->assertEquals(4, $new->livemaxusers);
        $this->assertSame(0, $DB->count_records('vrroomruntime_builtin_peers', ['vrroomid' => $new->id]));
        $this->assertSame(0, $DB->count_records('vrroomruntime_builtin_signals', ['vrroomid' => $new->id]));
        // The original room is untouched by the backup.
        $this->assertSame(1, $DB->count_records('vrroomruntime_builtin_peers', ['vrroomid' => $vrroom->id]));
    }

    /**
     * Bug (2026-12-22): on a site where the vrroomcharacter sub-plugin type is not registered (mod/vrroom/character/
     * missing, as a deploy that excluded the whole folder left it), every backup threw incorrect_subplugin_type. The
     * activity is backed up and restored without the brains' part, attempts included.
     */
    public function test_backup_restore_without_the_character_type(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $property = new \ReflectionProperty(\core_component::class, 'subplugins');
        $all = $property->getValue();
        unset($all['mod_vrroom']['vrroomcharacter']);
        $property->setValue(null, $all);
        try {
            $this->assertArrayNotHasKey('vrroomcharacter', \core_component::get_subplugins('mod_vrroom'));
            $newcourseid = $this->backup_and_restore($course, $cm, true);
        } finally {
            \core_component::reset();
        }
        [$new] = $this->get_restored($newcourseid);
        $this->assertSame(1, $DB->count_records('vrroom_attempts', ['vrroomid' => $new->id]));
        $this->assertArrayHasKey('vrroomcharacter', \core_component::get_subplugins('mod_vrroom'), 'the type is back');
    }

    /**
     * Bug (2026-12-16, the showcase course's Science lab): a task naming a part of the activity's own exhibit package
     * ("look at the outlet valve", x-1-part-outletvalve) made the restore's cross-check fail, and the room was rebuilt
     * from its template with no tasks. The exhibit, its package and the task come across as they were.
     */
    public function test_backup_restore_exhibit_part_task(): void {
        global $CFG, $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $pump = make_request_directory() . '/pump.vrpack';
        copy($CFG->dirroot . '/mod/vrroom/tests/fixtures/test-pump-0.3.0.vrpack', $pump);
        $context = \context_module::instance((int)$cm->id);
        $upload = \mod_vrroom\local\packages\package_store::upload($pump, (int)$vrroom->id, (int)$USER->id, $context);
        $this->assertTrue($upload['ok'], json_encode($upload['errors'] ?? []));
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $scenes[0]['interactables'][] = ['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => [2, 0, 6],
            'package' => 'pkg' . $upload['id']];
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id, 'idnumber' => $scenes[0]['id']], '*', MUST_EXIST);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scenes[0]), ['id' => $row->id]);
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $graph['objectives'][] = ['id' => 'look', 'type' => 'interact', 'title' => 'Look at the outlet valve',
            'target' => 'x-1-part-outletvalve'];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $vrroom->id]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $restored = instance_manager::get_graph((int)$new->id);
        $this->assertSame(
            array_column($graph['objectives'], 'id'),
            array_column($restored['objectives'], 'id'),
            'the tasks are kept, not replaced by the template\'s'
        );
        $this->assertSame('x-1-part-outletvalve', array_column($restored['objectives'], null, 'id')['look']['target']);
        $package = $DB->get_record('vrroom_packages', ['vrroomid' => $new->id, 'kind' => 'exhibit'], '*', MUST_EXIST);
        $things = array_column(instance_manager::get_scenes((int)$new->id)[0]['interactables'], null, 'id');
        $this->assertSame('pkg' . $package->id, $things['x-1']['package'] ?? null, 'the exhibit names the restored package');
    }

    /**
     * A "press the plate" task survives a backup and restore (the restore's cross-check takes the plate as an object,
     * so the room is not rebuilt from its template), and so does the flying setting.
     */
    public function test_backup_restore_plate_task_and_allowfly(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $scenes[0]['props'][] = ['id' => 'door-1', 'name' => 'Door', 'shape' => 'box', 'position' => [2, 1.1, 6],
            'size' => [1.2, 2.2, 0.15]];
        $scenes[0]['props'][] = ['id' => 'plate-1', 'name' => 'Plate', 'shape' => 'box', 'position' => [2, 0.025, 8.5],
            'size' => [1, 0.05, 1], 'physics' => ['body' => 'fixed', 'plate' => ['weight' => 70, 'opens' => ['door-1']]]];
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id, 'idnumber' => $scenes[0]['id']], '*', MUST_EXIST);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scenes[0]), ['id' => $row->id]);
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $graph['objectives'][] = ['id' => 'press', 'type' => 'interact', 'title' => 'Press the plate', 'target' => 'plate-1'];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $vrroom->id]);
        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'allowfly' => 0, 'allowrun' => 0, 'allownoclip' => 1,
            'allowpoke' => 0]);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $this->assertEquals([0, 0, 1, 0], [$new->allowfly, $new->allowrun, $new->allownoclip, $new->allowpoke]);
        $restored = instance_manager::get_graph((int)$new->id);
        $this->assertSame('plate-1', array_column($restored['objectives'], null, 'id')['press']['target']);
        $props = array_column(instance_manager::get_scenes((int)$new->id)[0]['props'], null, 'id');
        $this->assertArrayHasKey('plate-1', $props);
    }

    /**
     * Audit since 0.2.7 (2026-12-15): the fields added since then that no round trip covered. The activity's failed-attempt
     * settings, a failed attempt's reason and a student's "group tasks alone" override come across with user data.
     */
    public function test_backup_restore_fail_settings_reason_and_group_alone(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, , $student, $attempt] = $this->create_setup();
        $DB->update_record('vrroom', (object)['id' => $vrroom->id,
            'failgrade' => \mod_vrroom\local\attempt\mechanics::FAILGRADE_EARNED,
            'failretry' => \mod_vrroom\local\attempt\mechanics::FAILRETRY_TEACHER]);
        $DB->update_record('vrroom_attempts', (object)['id' => $attempt->id, 'state' => 'failed',
            'failreason' => 'The fire went out']);
        \mod_vrroom\local\attempt\overrides::set((int)$vrroom->id, (int)$student->id, 100, true);

        $newcourseid = $this->backup_and_restore($course, $cm, true);
        [$new] = $this->get_restored($newcourseid);
        $this->assertEquals(\mod_vrroom\local\attempt\mechanics::FAILGRADE_EARNED, $new->failgrade);
        $this->assertEquals(\mod_vrroom\local\attempt\mechanics::FAILRETRY_TEACHER, $new->failretry);
        $restored = $DB->get_record('vrroom_attempts', ['vrroomid' => $new->id], '*', MUST_EXIST);
        $this->assertSame('failed', $restored->state);
        $this->assertSame('The fire went out', $restored->failreason);
        $override = \mod_vrroom\local\attempt\overrides::get((int)$new->id, (int)$student->id);
        $this->assertNotNull($override);
        $this->assertEquals(1, $override->groupalone);
    }

    /**
     * A backup from a newer version is restored without the actions this one does not know, the rooms kept as they were (not
     * rebuilt from the template).
     */
    public function test_backup_restore_unknown_action(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['name'] = 'As the teacher made it';
        $scene['characters'] = [['id' => 'guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 0], 'yaw' => 0],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Follow me.', 'gesture' => 'leadway']]]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
        $after = instance_manager::get_scenes((int)$restored->id)[0];
        $this->assertSame('As the teacher made it', $after['name']);
        $this->assertSame(['a' => ['text' => 'Follow me.']], $after['characters'][0]['dialogue']['lines']);
        $this->assertSame($scene['zones'], $after['zones']);
    }

    /**
     * Whether a person gives directions, what a line points at and the scene's own word on its places are restored.
     */
    public function test_backup_restore_directions(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $zone = $scene['zones'][0]['id'];
        $scene['characters'] = [['id' => 'guide', 'name' => 'Guide', 'directions' => true,
            'place' => ['position' => [0, 0, 0], 'yaw' => 0], 'dialogue' => ['start' => 'a',
                'lines' => ['a' => ['text' => 'There.', 'gesture' => 'point', 'point' => $zone]]],
            // An AI card's right answer and wants come back too.
            'ai' => ['enabled' => false, 'goals' => [['id' => 'g1', 'text' => 'Says how often', 'right' => 'twice a day']],
                'wants' => [['text' => 'To go home.']]]]];
        $scene['places'] = [['id' => $zone, 'name' => 'The vase'], ['id' => 'guide', 'hide' => true]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
        $after = instance_manager::get_scenes((int)$restored->id)[0];
        $this->assertSame($scene['characters'], $after['characters']);
        $this->assertSame($scene['places'], $after['places']);
    }

    /**
     * How a thing is held, what lies on it, what its button says, that it is reached from afar, the room's gestures and its
     * shadow play are restored unchanged.
     */
    public function test_backup_restore_held_and_gestures(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $box = ['kind' => 'grabbable', 'shape' => 'box', 'position' => [0, 1, 0]];
        $scene['interactables'][] = ['id' => 'tray', 'physics' => ['mass' => 1], 'button' => 'Lift the tray',
            'held' => ['level' => ['tilted' => 15, 'spilt' => 45], 'tips' => [['way' => 'away', 'name' => 'Pour']]]] + $box;
        $scene['interactables'][] = ['id' => 'crab', 'with' => 'tray', 'far' => true] + $box;
        $scene['gestures'] = [['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down', 'ease' => 0.5],
            ['id' => 'to', 'is' => 'toward', 'at' => 'crab', 'name' => 'Point at the crab']];
        $scene['shadow'] = ['id' => 'beam', 'lamp' => [0, 1, 3], 'sheet' => ['position' => [0, 1, 0], 'size' => [2, 2]],
            'hands' => ['two' => 'Both hands'], 'things' => [['object' => 'tray', 'near' => 'Near the lamp']]];
        $this->assertSame([], \mod_vrroom\local\scene\scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
        $after = instance_manager::get_scenes((int)$restored->id)[0];
        $this->assertSame(array_slice($scene['interactables'], -2), array_slice($after['interactables'], -2));
        $this->assertSame($scene['gestures'], $after['gestures']);
        $this->assertSame($scene['shadow'], $after['shadow']);
    }

    /**
     * A handle and the rule that waits for one of its stops are restored as they were.
     */
    public function test_backup_restore_handle(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 'ring', 'kind' => 'grabbable', 'shape' => 'box', 'position' => [0, 1, 0],
            'handle' => ['kind' => 'ring', 'axis' => 'y', 'from' => 0.12, 'to' => 0.24, 'start' => 0.18,
                'stops' => [['id' => 'wide', 'name' => 'Wide belly', 'at' => 0.24]],
                'moves' => [['object' => 'ring', 'morph' => 'belly', 'from' => 0, 'to' => 1]]]];
        $this->assertSame([], \mod_vrroom\local\scene\scene_validator::validate($scene));
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
        $after = instance_manager::get_scenes((int)$restored->id)[0];
        $this->assertSame(end($scene['interactables']), end($after['interactables']));
    }

    /**
     * The weather, the starting mood and the characters' switch survive a backup and restore.
     */
    public function test_backup_restore_weather_and_mood(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();

        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'weather' => 'snow', 'startmood' => 'night',
            'daycycle' => 10, 'characterai' => 0, 'characterhint' => 0]);
        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $this->assertSame('snow', $new->weather);
        $this->assertSame('night', $new->startmood);
        $this->assertEquals(10, $new->daycycle);
        $this->assertEquals([0, 0], [$new->characterai, $new->characterhint]);
    }

    /**
     * "Students open rooms", the number of rooms and "Webcams in live rooms" survive a backup and restore;
     * a restore into a site whose run mode runs one room only turns mode 2 into 1.
     */
    public function test_backup_restore_live_rooms(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();

        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'livemode' => 2, 'liverooms' => 3, 'livemaxusers' => 2,
            'livevideo' => 0]);
        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $this->assertEquals(2, $new->livemode);
        $this->assertEquals(3, $new->liverooms);
        $this->assertEquals(2, $new->livemaxusers);
        $this->assertEquals(0, $new->livevideo);

        // No live rooms on the site: the built-in viewer runs no rooms, so mode 2 is restored as 1.
        set_config('liveenabled', 0, 'vrroomruntime_builtin');
        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);
        $this->assertEquals(1, $new->livemode);
        $this->assertEquals(3, $new->liverooms);
    }

    /**
     * A restored attempt keeps the random orders it was drawn: its seeds, and the cards of the graph with ids and numbers of
     * the right kind.
     */
    public function test_backup_restore_random_order(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm, , , $attempt] = $this->create_setup();
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $graph['shuffles'] = [['id' => 'race', 'cards' => array_map(fn(array $task): array => ['id' => 'c-' . $task['id'],
            'task' => $task['id'], 'things' => ['wait' => 2], 'words' => ['clue' => 'This way.']], $graph['objectives'])]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $vrroom->id,
            'version' => $vrroom->graphversion]);
        $DB->update_record('vrroom_attempts', (object)['id' => $attempt->id, 'seed' => 4711, 'dayseed' => 2147483647]);
        $orders = attempt_manager::evaluate(attempt_manager::get_attempt((int)$attempt->id))->shuffles;

        [$new] = $this->get_restored($this->backup_and_restore($course, $cm, true));
        $row = $DB->get_record('vrroom_attempts', ['vrroomid' => $new->id], '*', MUST_EXIST);
        $this->assertEquals([4711, 2147483647], [$row->seed, $row->dayseed]);
        $this->assertSame($graph['shuffles'], instance_manager::get_graph((int)$new->id)['shuffles']);
        $this->assertSame($orders, attempt_manager::evaluate($row)->shuffles);
    }

    /**
     * An escape chain's config names the remapped question bank entry after a restore into a new
     * course (the template's remap_question_entries()).
     */
    public function test_backup_restore_escape_config_is_remapped(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $qbank = $generator->create_module('qbank', ['course' => $course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $question = $qgen->create_question('truefalse', null, ['category' => $category->id, 'name' => 'Q1']);

        $module = $generator->create_module('vrroom', [
            'course' => $course->id,
            'name' => 'Escape',
            'template' => 'escape',
            'puzzletitles' => 'Desk|Safe',
            'puzzlelocks' => 'key|question',
            'puzzlequestions' => '|Q1',
        ]);
        $cm = get_coursemodule_from_id('vrroom', $module->cmid, 0, false, MUST_EXIST);
        $config = json_decode($DB->get_field('vrroom', 'templateconfig', ['id' => $module->id]));
        $this->assertEquals($question->questionbankentryid, $config->puzzles[1]->questionbankentryid);

        $newcourseid = $this->backup_and_restore($course, $cm, false);
        [$new] = $this->get_restored($newcourseid);

        $slot = $DB->get_record('vrroom_slots', ['vrroomid' => $new->id], '*', MUST_EXIST);
        $reference = $DB->get_record(
            'question_references',
            ['component' => 'mod_vrroom', 'questionarea' => 'slot', 'itemid' => $slot->id],
            '*',
            MUST_EXIST
        );
        $this->assertNotEquals($question->questionbankentryid, $reference->questionbankentryid);

        $newconfig = json_decode($new->templateconfig);
        $this->assertSame('vrroomtemplate_escape/1', $newconfig->schema);
        $this->assertEquals($reference->questionbankentryid, $newconfig->puzzles[1]->questionbankentryid);
        $this->assertEquals(0, $newconfig->puzzles[0]->questionbankentryid);
    }

    /**
     * Rooms whose question sits in the bank of another course: a walk and an escape chain.
     *
     * @return array[]
     */
    public static function other_course_bank_provider(): array {
        return [
            'gallery' => [['stationtitles' => 'Vase|Portrait', 'stationquestions' => 'Q1|'], 'stations', 0],
            'escape' => [
                [
                    'template' => 'escape',
                    'puzzletitles' => 'Desk|Safe',
                    'puzzlelocks' => 'key|question',
                    'puzzlequestions' => '|Q1',
                ],
                'puzzles',
                1,
            ],
        ];
    }

    /**
     * The question sits in the bank of another course that is still there. Core points the restored slot back at that question
     * and clears its temporary copy away: the room's settings name the same question as the slot, not the copy.
     *
     * @dataProvider other_course_bank_provider
     * @param array $settings The room's settings for the generator.
     * @param string $list The list in the stored settings that names the question.
     * @param int $index Which one of the list.
     */
    public function test_backup_restore_question_in_the_bank_of_another_course(array $settings, string $list, int $index): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $other = $generator->create_course();
        $qbank = $generator->create_module('qbank', ['course' => $other->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $question = $qgen->create_question('truefalse', null, ['category' => $category->id, 'name' => 'Q1']);
        $course = $generator->create_course();
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'name' => 'Room'] + $settings);
        $cm = get_coursemodule_from_id('vrroom', $module->cmid, 0, false, MUST_EXIST);

        [$new] = $this->get_restored($this->backup_and_restore($course, $cm, false));

        $slot = $DB->get_record('vrroom_slots', ['vrroomid' => $new->id], '*', MUST_EXIST);
        $used = (int)$DB->get_field(
            'question_references',
            'questionbankentryid',
            ['component' => 'mod_vrroom', 'questionarea' => 'slot', 'itemid' => $slot->id],
            MUST_EXIST
        );
        $this->assertEquals($question->questionbankentryid, $used);
        $named = (int)json_decode($new->templateconfig)->{$list}[$index]->questionbankentryid;
        $this->assertSame($used, $named);
        $this->assertNull(\mod_vrroom\local\questions\bank::validate_entry($named, (int)$new->course, [$named]));
    }

    /**
     * Content links in the intro are encoded on backup.
     */
    public function test_encode_content_links(): void {
        global $CFG;
        $this->resetAfterTest();
        $content = $CFG->wwwroot . '/mod/vrroom/view.php?id=12 and ' . $CFG->wwwroot . '/mod/vrroom/index.php?id=3';
        $encoded = \backup_vrroom_activity_task::encode_content_links($content);
        $this->assertSame('$@VRROOMVIEWBYID*12@$ and $@VRROOMINDEX*3@$', $encoded);
    }

    /**
     * A guide's tour is backed up and restored as it was; one that does not match the conversation is left out and the room
     * kept (not rebuilt from the template).
     */
    public function test_backup_restore_guided_tour(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_setup();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['name'] = 'As the teacher made it';
        $scene['characters'] = [['id' => 'guide', 'name' => 'Guide', 'place' => ['position' => [0, 0, 0], 'yaw' => 0],
            'tour' => ['along' => 'stay', 'stops' => [['line' => 's1', 'at' => [1, 0, 1]]]],
            'dialogue' => ['start' => 'a', 'lines' => [
                'a' => ['text' => 'Welcome.', 'replies' => [['text' => 'Show me round', 'next' => 's1']]],
                's1' => ['text' => 'This is it.', 'replies' => [['text' => 'Thank you', 'end' => 'Tour_done']]],
            ]]]];
        $guide = $scene['characters'][0];
        foreach (['s1' => $guide['tour'], 'gone' => null] as $line => $expected) {
            $scene['characters'][0]['tour']['stops'][0]['line'] = $line;
            $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
            [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
            $after = instance_manager::get_scenes((int)$restored->id)[0];
            $this->assertSame('As the teacher made it', $after['name'], $line);
            $this->assertSame($expected, $after['characters'][0]['tour'] ?? null, $line);
            $this->assertSame($guide['dialogue'], $after['characters'][0]['dialogue'], $line);
        }

        // A guide who runs, begins on arrival, stays at the end and has two ways.
        $guide['tour'] = ['along' => 'stay', 'pace' => 'run', 'begins' => 'arrival', 'after' => 'stay', 'ways' => [
            ['stops' => [['line' => 's1', 'at' => [1, 0, 1]]]], ['stops' => [['line' => 'ja1']]]]];
        $guide['dialogue']['lines']['a']['replies'][] = ['text' => '日本語', 'next' => 'ja1'];
        $guide['dialogue']['lines']['ja1'] = ['text' => 'ここです。', 'replies' => [['text' => 'はい', 'end' => 'Tour_done']]];
        $scene['characters'] = [$guide];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$restored] = $this->get_restored($this->backup_and_restore($course, $cm, false));
        $this->assertSame($guide['tour'], instance_manager::get_scenes((int)$restored->id)[0]['characters'][0]['tour']);
    }
}
