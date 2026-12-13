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

namespace mod_vrroom\local\attempt;

use mod_vrroom\local\grading\grader;
use mod_vrroom\output\report_overview;

/**
 * A room's mechanics on the server: a meter that runs down by the server's clock, an attempt the room fails, and the
 * activity's settings for both (time pressure, a failed attempt's grade, what comes after one).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(attempt_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(mechanics::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\grading\grader::class)]
final class failed_attempt_test extends \advanced_testcase {
    /**
     * A campfire: the fire starts at 60 and loses 1 a second; wood adds 30; at 0 the attempt fails. Lighting the match is
     * a task worth 1; keeping the fire until it is full is a required task worth 1.
     *
     * @return array the graph
     */
    private static function campfire(): array {
        return [
            'schema' => 'vrroom-graph/1',
            'meters' => [[
                'id' => 'fire', 'name' => 'The fire', 'start' => 60, 'min' => 0, 'max' => 100, 'decay' => 1,
                'shown' => 'bar',
                'thresholds' => [
                    ['id' => 'full', 'at' => 100, 'direction' => 'up'],
                    ['id' => 'out', 'at' => 0, 'direction' => 'down'],
                ],
            ]],
            'objectives' => [
                ['id' => 'light', 'type' => 'interact', 'title' => 'Strike the match', 'target' => 'match', 'points' => 1,
                    'required' => false],
                ['id' => 'keep', 'type' => 'meter_reached', 'title' => 'Build the fire up', 'meter' => 'fire',
                    'threshold' => 'full', 'points' => 1, 'required' => true],
            ],
            'rules' => [
                ['id' => 'wood', 'once' => false, 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
                    'id' => 'wood'], 'actions' => [['do' => 'meter_add', 'meter' => 'fire', 'amount' => 30]]],
                ['id' => 'dark', 'once' => true, 'on' => ['on' => 'meter', 'meter' => 'fire', 'threshold' => 'out'],
                    'actions' => [['do' => 'fail_attempt', 'reason' => 'The fire went out']]],
            ],
        ];
    }

    /**
     * An activity whose graph is the campfire, a student, and the student's attempt started at a given time.
     *
     * @param array $settings activity settings (timepressure, failgrade, failretry, grade)
     * @return \stdClass vrroom, cm, course, student
     */
    private function setup_campfire(array $settings = []): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['enablecompletion' => 1, 'summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'completion' => COMPLETION_TRACKING_AUTOMATIC,
            'completionobjectives' => 1, 'grade' => 100]);
        if ($settings) {
            $DB->update_record('vrroom', (object)(['id' => $module->id] + $settings));
        }
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode(self::campfire()), ['vrroomid' => $vrroom->id,
            'version' => $vrroom->graphversion]);
        return (object)[
            'course' => $course,
            'vrroom' => $vrroom,
            'cm' => get_fast_modinfo($course)->get_cm($module->cmid),
            'student' => $generator->create_and_enrol($course, 'student'),
        ];
    }

    /**
     * Start the student's attempt, set back to have started some seconds ago.
     *
     * @param \stdClass $fx fixture
     * @param int $ago seconds
     * @return \stdClass the attempt row
     */
    private function start(\stdClass $fx, int $ago): \stdClass {
        global $DB;
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $DB->set_field('vrroom_attempts', 'timestart', time() - $ago, ['id' => $attempt->id]);
        $DB->set_field('vrroom_events', 'timecreated', time() - $ago, ['attemptid' => $attempt->id]);
        return attempt_manager::get_attempt((int)$attempt->id);
    }

    /**
     * The student touches an object, some seconds into the attempt by the server's clock.
     *
     * @param \stdClass $attempt the attempt
     * @param string $id the object
     * @param int $at seconds into the attempt
     * @return void
     */
    private function touch(\stdClass $attempt, string $id, int $at): void {
        global $DB;
        $eventid = event_store::insert((int)$attempt->id, \core\uuid::generate(), ['verb' => 'interacted', 'type' => 'object',
            'id' => $id, 'scene' => null], true, null, (int)$attempt->timestart + $at);
        $DB->set_field('vrroom_events', 'timecreated', (int)$attempt->timestart + $at, ['id' => $eventid]);
    }

    /**
     * Left alone past 60 seconds the fire goes out: the next recompute ends the attempt as failed, with the room's
     * reason, graded 0 by default; the score keeps what the match earned, and the activity is not complete.
     */
    public function test_fire_out_fails_the_attempt_graded_zero(): void {
        global $CFG, $DB;
        require_once($CFG->libdir . '/gradelib.php');
        require_once($CFG->libdir . '/completionlib.php');
        $fx = $this->setup_campfire();
        $attempt = $this->start($fx, 90);
        $this->touch($attempt, 'match', 5);

        $result = attempt_manager::recompute($attempt);

        $this->assertSame('The fire went out', $result->failed);
        $row = attempt_manager::get_attempt((int)$attempt->id);
        $this->assertSame(attempt_manager::STATE_FAILED, $row->state);
        $this->assertSame('The fire went out', $row->failreason);
        $this->assertEqualsWithDelta(0.5, (float)$row->score, 1e-6);
        $this->assertGreaterThan(0, (int)$row->timefinish);
        $grades = grade_get_grades($fx->course->id, 'mod', 'vrroom', $fx->vrroom->id, (int)$fx->student->id);
        $this->assertEqualsWithDelta(0.0, (float)$grades->items[0]->grades[$fx->student->id]->grade, 1e-6);
        $this->assertSame('0.00', report_overview::format_attempt_grade($fx->vrroom, $row->state, (float)$row->score));
        $completion = new \completion_info($fx->course);
        $this->assertSame(COMPLETION_INCOMPLETE, (int)$completion->get_data($fx->cm, false, (int)$fx->student->id)
            ->completionstate);
        // Nothing after the end counts, and the attempt is closed to the student.
        $this->expectException(\moodle_exception::class);
        attempt_manager::require_own_open_attempt((int)$attempt->id, (int)$fx->student->id);
    }

    /**
     * A fire that runs out while the student sends nothing: the room's own check of its state (the runtime asks when its
     * meter runs out) ends the attempt as failed, and says so, as the next statement would.
     */
    public function test_state_check_fails_a_run_out_attempt(): void {
        $fx = $this->setup_campfire();
        $attempt = $this->start($fx, 90);

        $state = attempt_manager::get_state($attempt);

        $this->assertSame(attempt_manager::STATE_FAILED, $state['state']);
        $row = attempt_manager::get_attempt((int)$attempt->id);
        $this->assertSame(attempt_manager::STATE_FAILED, $row->state);
        $this->assertSame('The fire went out', $row->failreason);

        // Still burning (30 s in): the check changes nothing.
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        [$second] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$other->id);
        $this->assertSame(attempt_manager::STATE_INPROGRESS, attempt_manager::get_state($second)['state']);
        $this->assertSame(attempt_manager::STATE_INPROGRESS, attempt_manager::get_attempt((int)$second->id)->state);
    }

    /**
     * Wood before the fire runs out keeps the attempt going, by the server's clock: at 50 s the fire is at 10, wood
     * makes it 40, and at 80 s it is at 10 again.
     */
    public function test_wood_in_time_keeps_it_going(): void {
        $fx = $this->setup_campfire();
        $attempt = $this->start($fx, 80);
        $this->touch($attempt, 'wood', 50);

        $result = attempt_manager::recompute($attempt);

        $this->assertNull($result->failed);
        $this->assertSame(attempt_manager::STATE_INPROGRESS, attempt_manager::get_attempt((int)$attempt->id)->state);
        $this->assertEqualsWithDelta(10.0, $result->meters['fire'], 1.5);
    }

    /**
     * Time pressure off: the fire never runs down, so the attempt never fails; at half speed it runs down at half the
     * rate (60 s at half speed is 30 down).
     */
    public function test_time_pressure_slows_or_stops_the_meter(): void {
        $fx = $this->setup_campfire(['timepressure' => 0]);
        $attempt = $this->start($fx, 600);
        $result = attempt_manager::recompute($attempt);
        $this->assertNull($result->failed);
        $this->assertEqualsWithDelta(60.0, $result->meters['fire'], 1e-6);

        $fx = $this->setup_campfire(['timepressure' => 50]);
        $attempt = $this->start($fx, 60);
        $result = attempt_manager::recompute($attempt);
        $this->assertNull($result->failed);
        $this->assertEqualsWithDelta(30.0, $result->meters['fire'], 1.5);
    }

    /**
     * A user override: the activity runs at full time pressure, one student's override switches it off. Their fire
     * never goes out and their attempt never fails, in the server's re-derivation and in what their room is launched
     * with; another student's goes out at the activity's pressure; deleting the override brings it back.
     */
    public function test_user_override_time_pressure(): void {
        $fx = $this->setup_campfire();
        overrides::set((int)$fx->vrroom->id, (int)$fx->student->id, 0);
        $attempt = $this->start($fx, 600);
        $result = attempt_manager::recompute($attempt);
        $this->assertNull($result->failed);
        $this->assertEqualsWithDelta(60.0, $result->meters['fire'], 1e-6);
        $this->assertSame(0.0, attempt_manager::evaluator_options($attempt)['timepressure']);
        $config = \mod_vrroom\local\launch\config_builder::build(
            $fx->cm,
            \context_module::instance($fx->cm->id),
            $fx->vrroom,
            $attempt,
            $fx->student
        );
        $this->assertSame(0.0, $config['timepressure']);

        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $this->assertSame(100, overrides::effective_timepressure($fx->vrroom, (int)$other->id));
        $fx->student = $other;
        $theirs = $this->start($fx, 600);
        $this->assertNotNull(attempt_manager::recompute($theirs)->failed);

        overrides::set((int)$fx->vrroom->id, (int)$other->id, 'nonsense');
        $this->assertSame(100, (int)overrides::get((int)$fx->vrroom->id, (int)$other->id)->timepressure);
        overrides::delete((int)$fx->vrroom->id, (int)$attempt->userid);
        $this->assertSame(1.0, attempt_manager::evaluator_options($attempt)['timepressure']);
    }

    /**
     * Graded with what its tasks earned: the failed attempt keeps the match's half.
     */
    public function test_failed_attempt_graded_with_what_it_earned(): void {
        $fx = $this->setup_campfire(['failgrade' => mechanics::FAILGRADE_EARNED]);
        $attempt = $this->start($fx, 90);
        $this->touch($attempt, 'match', 5);

        attempt_manager::recompute($attempt);

        $this->assertEqualsWithDelta(0.5, grader::calculate_user_score($fx->vrroom, (int)$fx->student->id), 1e-6);
    }

    /**
     * After a failed attempt: by default another starts at once; set to wait for a teacher, it is refused until a
     * teacher deletes the failed one.
     */
    public function test_after_a_failed_attempt(): void {
        $fx = $this->setup_campfire();
        attempt_manager::recompute($this->start($fx, 90));
        [$next] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->assertSame(attempt_manager::STATE_INPROGRESS, $next->state);

        $fx = $this->setup_campfire(['failretry' => mechanics::FAILRETRY_TEACHER]);
        $failed = $this->start($fx, 90);
        attempt_manager::recompute($failed);
        try {
            attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
            $this->fail('A new attempt started after a failed one while the activity waits for a teacher');
        } catch (\moodle_exception $e) {
            $this->assertSame('errorfailedwaitteacher', $e->errorcode);
        }
        attempt_manager::delete_attempt(attempt_manager::get_attempt((int)$failed->id));
        [$next] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->assertSame(attempt_manager::STATE_INPROGRESS, $next->state);
    }

    /**
     * Finishing evaluates the meters up to the finish time, not the request's: an attempt whose time ran out at 50 s is
     * finished, not failed, even when the overdue task closes it later.
     */
    public function test_finish_counts_meters_up_to_its_own_end(): void {
        $fx = $this->setup_campfire();
        $attempt = $this->start($fx, 90);

        $finished = attempt_manager::finish($attempt, (int)$attempt->timestart + 50, true);

        $this->assertSame(attempt_manager::STATE_FINISHED, $finished->state);
        $this->assertNull($finished->failreason);
    }

    /**
     * The settings are cleaned to what the form offers.
     */
    public function test_settings_are_cleaned(): void {
        $this->assertSame(100, mechanics::clean_timepressure('abc'));
        $this->assertSame(100, mechanics::clean_timepressure(70));
        $this->assertSame(50, mechanics::clean_timepressure('50'));
        $this->assertSame(0, mechanics::clean_timepressure(0));
        $this->assertSame(mechanics::FAILGRADE_ZERO, mechanics::clean_failgrade(7));
        $this->assertSame(mechanics::FAILGRADE_EARNED, mechanics::clean_failgrade('1'));
        $this->assertSame(mechanics::FAILRETRY_NOW, mechanics::clean_failretry(null));
        $this->assertSame(mechanics::FAILRETRY_TEACHER, mechanics::clean_failretry('0'));
    }
}
