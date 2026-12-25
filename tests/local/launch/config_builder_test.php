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

namespace mod_vrroom\local\launch;

use mod_vrroom\local\scene\environment_registry;

/**
 * Tests for the launch config's handling of rooms from room packs.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(config_builder::class)]
final class config_builder_test extends \advanced_testcase {
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        environment_registry::phpunit_set_packs(['testpack' => $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack']);
    }

    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A gallery in fixture room a, and its teacher-preview launch config.
     *
     * @return array [launch config, \stdClass vrroom row, \cm_info, \context_module]
     */
    private function preview_config(): array {
        global $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
            'gallery_environment' => 'testpack/a',
        ]);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $context = \context_module::instance($cm->id);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        return [config_builder::build($cm, $context, $vrroom, null, $USER), $vrroom, $cm, $context];
    }

    /**
     * An installed pack room gets its envfile.php URL, its name and its credit.
     */
    public function test_installed_room(): void {
        [$config] = $this->preview_config();
        $environment = $config['scenes'][0]['environment'];
        $def = environment_registry::get('testpack/a');
        $this->assertSame('pack', $environment['type']);
        $this->assertSame('testpack', $environment['pack']);
        $this->assertSame('a', $environment['room']);
        $this->assertStringContainsString('/mod/vrroom/envfile.php/testpack/', $environment['url']);
        $this->assertStringEndsWith('/a/room.glb', $environment['url']);
        $this->assertSame($def['url'], $environment['url']);
        $this->assertSame('a', $environment['roomname']);
        $this->assertSame($def['credit'], $environment['credit']);
        $this->assertArrayNotHasKey('missing', $environment);
        $this->assertSame($def['bounds'], $environment['bounds']);
    }

    /**
     * A pack room this site lacks is marked missing and gets no URL (the viewer shows a plain hall).
     */
    public function test_missing_room(): void {
        global $USER;
        [, $vrroom, $cm, $context] = $this->preview_config();
        environment_registry::phpunit_set_packs([]);
        $config = config_builder::build($cm, $context, $vrroom, null, $USER);
        $environment = $config['scenes'][0]['environment'];
        $this->assertSame('pack', $environment['type']);
        $this->assertTrue($environment['missing']);
        $this->assertArrayNotHasKey('url', $environment);
        $this->assertArrayNotHasKey('credit', $environment);
        $this->assertArrayHasKey('bounds', $environment);
    }

    /**
     * The resume state id is kept per attempt, and the attempt id can be read back from it.
     */
    public function test_resume_stateid(): void {
        $this->assertSame('vrroom-resume-ec', config_builder::resume_stateid(42));
        $this->assertSame('vrroom-resume-cee', config_builder::resume_stateid(244));
        $this->assertSame('vrroom-resume-baj', config_builder::resume_stateid(109));
        $this->assertNotSame(config_builder::resume_stateid(1), config_builder::resume_stateid(2));
        // Core's state web services clean the state id as PARAM_ALPHAEXT: no digits.
        foreach ([1, 42, 109, 9999999999] as $attemptid) {
            $stateid = config_builder::resume_stateid($attemptid);
            $this->assertSame($stateid, clean_param($stateid, PARAM_ALPHAEXT));
            $this->assertSame($attemptid, config_builder::attemptid_from_resume_stateid($stateid));
        }
        $this->assertNull(config_builder::attemptid_from_resume_stateid(config_builder::RESUME_STATEID));
        $this->assertNull(config_builder::attemptid_from_resume_stateid('vrroom-resume-a'));
        $this->assertNull(config_builder::attemptid_from_resume_stateid('vrroom-resume-ab'));
        $this->assertNull(config_builder::attemptid_from_resume_stateid('vrroom-resume-42'));
        $this->assertNull(config_builder::attemptid_from_resume_stateid('vrroom-resume-bk'));
        $this->assertNull(config_builder::attemptid_from_resume_stateid('other-resume-ec'));
    }

    /**
     * An attempt's launch config names that attempt's resume state; a preview names none.
     */
    public function test_resume_state_in_config(): void {
        [$preview, $vrroom, $cm, $context] = $this->preview_config();
        $this->assertSame('', $preview['resume']['stateid']);

        $student = $this->getDataGenerator()->create_and_enrol($cm->get_course(), 'student');
        $this->setUser($student);
        [$attempt] = \mod_vrroom\local\attempt\attempt_manager::start_or_resume($cm, $vrroom, (int)$student->id);
        $config = config_builder::build($cm, $context, $vrroom, $attempt, $student);
        $this->assertSame(config_builder::resume_stateid((int)$attempt->id), $config['resume']['stateid']);
        $this->assertSame(\core_xapi\iri::generate((string)$context->id, 'activity'), $config['resume']['activityid']);
    }

    /**
     * What every run mode's viewer needs is in the config itself, so that no runtime has to add it (the companion service's
     * adds only its live block): the course activities this person has completed that the room asks for, the look and the
     * name of their own avatar, and in a preview the names of those activities.
     */
    public function test_completed_activities_and_own_look(): void {
        global $CFG, $DB;
        require_once($CFG->libdir . '/completionlib.php');
        [, $vrroom, $cm, $context] = $this->preview_config();
        $CFG->enablecompletion = 1;
        $DB->set_field('course', 'enablecompletion', 1, ['id' => $cm->course]);
        $pages = [];
        foreach (['Safety', 'Theory'] as $name) {
            $pages[] = (int)$this->getDataGenerator()->create_module('page', ['course' => $cm->course, 'name' => $name,
                'completion' => COMPLETION_TRACKING_MANUAL])->cmid;
        }
        // One is asked for by a rule, both by a house rule.
        $row = $DB->get_record('vrroom_graphs', ['vrroomid' => $vrroom->id], '*', MUST_EXIST);
        $graph = json_decode($row->graphjson, true);
        $graph['rules'] = [['id' => 'r1', 'on' => ['type' => 'started'], 'when' => ['activity' => $pages[0]],
            'actions' => [['do' => 'say', 'text' => 'Welcome']]]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['id' => $row->id]);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $vrroom->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $scene['houserules'] = [['id' => 'hr1', 'zone' => 'z1', 'until' => [['activity' => $pages[0]], ['activity' => $pages[1]]]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        rebuild_course_cache((int)$cm->course, true);
        [$course, $cm] = get_course_and_cm_from_cmid($cm->id, 'vrroom');

        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        (new \completion_info($course))->update_state($cm->get_modinfo()->get_cm($pages[0]), COMPLETION_COMPLETE, $student->id);
        $this->setUser($student);
        [$attempt] = \mod_vrroom\local\attempt\attempt_manager::start_or_resume($cm, $vrroom, (int)$student->id);
        $this->redirectHook(\mod_vrroom\hook\avatar_appearance::class, function ($hook): void {
            $hook->set_appearance('self', ['hat' => 'crown'], 'https://example.com/me.png');
        });
        $config = config_builder::build($cm, $context, $vrroom, $attempt, $student);
        $this->assertSame([$pages[0]], $config['activitiesdone'] ?? null);
        $this->assertSame(
            ['appearance' => '{"hat":"crown"}', 'picture' => 'https://example.com/me.png', 'assets' => '',
                'name' => fullname($student)],
            $config['selflook'] ?? null
        );
        $this->assertArrayNotHasKey('activitynames', $config, 'names are for a preview only');

        $this->setAdminUser();
        $preview = config_builder::build($cm, $context, $vrroom, null, get_admin());
        $this->assertEquals((object)[$pages[0] => 'Safety', $pages[1] => 'Theory'], $preview['activitynames'] ?? null);
        $this->assertSame([], $preview['activitiesdone'] ?? null);
    }

    /**
     * A room's day counts from the attempt's start, not from the activity's last save: a fresh attempt begins at the
     * start time of day, and a resumed one carries on where it was (its start is kept). A preview has no attempt (0:
     * the viewer counts from the page's start).
     */
    public function test_daylight_counts_from_the_attempt(): void {
        global $DB;
        [$preview, $vrroom, $cm, $context] = $this->preview_config();
        $this->assertSame(0, $preview['daylight']['since']);
        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'startmood' => 'dusk', 'daycycle' => 2,
            'timemodified' => time() - 5000]);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $student = $this->getDataGenerator()->create_and_enrol($cm->get_course(), 'student');
        $this->setUser($student);
        [$attempt] = \mod_vrroom\local\attempt\attempt_manager::start_or_resume($cm, $vrroom, (int)$student->id);
        $config = config_builder::build($cm, $context, $vrroom, $attempt, $student);
        $this->assertSame(['start' => 'dusk', 'cycle' => 2, 'since' => (int)$attempt->timestart], $config['daylight']);
        // Resumed later: the same start.
        [$again] = \mod_vrroom\local\attempt\attempt_manager::start_or_resume($cm, $vrroom, (int)$student->id);
        $this->assertSame((int)$attempt->id, (int)$again->id);
        $resumed = config_builder::build($cm, $context, $vrroom, $again, $student);
        $this->assertSame((int)$attempt->timestart, $resumed['daylight']['since']);
    }

    /**
     * The config carries the user's time zone for the simulations' dates and times: the profile's, and the site's
     * when the profile says "server time zone" (99).
     */
    public function test_timezone_in_config(): void {
        global $USER;
        [, $vrroom, $cm, $context] = $this->preview_config();
        $this->setTimezone('Europe/London');
        $USER->timezone = 'Asia/Tokyo';
        $this->assertSame('Asia/Tokyo', config_builder::build($cm, $context, $vrroom, null, $USER)['timezone']);
        $USER->timezone = 'Australia/Sydney';
        $this->assertSame('Australia/Sydney', config_builder::build($cm, $context, $vrroom, null, $USER)['timezone']);
        $USER->timezone = '99';
        $this->assertSame('Europe/London', config_builder::build($cm, $context, $vrroom, null, $USER)['timezone']);
    }

    /**
     * The browser tests' hooks are on only where config.php sets $CFG->vrroomtesthooks (or on a Behat site), never just
     * because developer debugging is on.
     */
    public function test_test_hooks(): void {
        global $CFG;
        $this->resetAfterTest();
        $CFG->debug = DEBUG_NORMAL;
        unset($CFG->vrroomtesthooks);
        $this->assertFalse(config_builder::test_hooks());
        // Developer debugging alone is not enough: sites switch it on to trace a problem, and the hooks would then let
        // any student act for themselves from the browser console (solve a task, read the people in a live room).
        $CFG->debug = DEBUG_DEVELOPER;
        $CFG->debugdisplay = 1;
        $this->assertFalse(config_builder::test_hooks(), 'developer debugging alone turns the test hooks on');
        $CFG->debug = DEBUG_NORMAL;
        $CFG->vrroomtesthooks = true;
        $this->assertTrue(config_builder::test_hooks());
    }
}
