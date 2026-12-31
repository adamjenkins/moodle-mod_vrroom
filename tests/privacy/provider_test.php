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

namespace mod_vrroom\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\transform;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;
use mod_vrroom\local\instance_manager;

/**
 * Tests for the mod_vrroom privacy provider.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(provider::class)]
final class provider_test extends \core_privacy\tests\provider_testcase {
    /** @var \stdClass the course */
    private \stdClass $course;

    /** @var \stdClass the vrroom row (with cmid) */
    private \stdClass $vrroom;

    /** @var \context_module the activity context */
    private \context_module $context;

    /** @var \stdClass[] students keyed 1, 2 */
    private array $students = [];

    /** @var \stdClass[] attempts keyed by student key */
    private array $attempts = [];

    /**
     * Two students with an attempt (a visit and an answer) and a resume state each.
     */
    protected function setUp(): void {
        global $DB;
        parent::setUp();
        $this->resetAfterTest();
        $this->setAdminUser();

        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $qbank = $generator->create_module('qbank', ['course' => $this->course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $qgen->create_question('truefalse', null, ['category' => $category->id, 'name' => 'Q1']);

        $this->vrroom = $generator->create_module('vrroom', [
            'course' => $this->course->id,
            'stationtitles' => 'Vase|Portrait',
            'stationquestions' => 'Q1|',
        ]);
        $this->context = \context_module::instance($this->vrroom->cmid);

        /** @var \mod_vrroom_generator $vrroomgen */
        $vrroomgen = $generator->get_plugin_generator('mod_vrroom');
        $scene = instance_manager::get_scenes((int)$this->vrroom->id)[0];
        foreach ([1, 2] as $key) {
            $this->students[$key] = $generator->create_and_enrol($this->course, 'student');
            $attempt = $vrroomgen->create_attempt((int)$this->vrroom->id, (int)$this->students[$key]->id);
            $vrroomgen->record_event($attempt, 'entered', 'zone', $scene['id'], $scene['zones'][0]['id']);
            $vrroomgen->record_event(
                $attempt,
                'answered',
                'question',
                null,
                '1',
                false,
                ['fraction' => 1.0, 'state' => 'gradedright', 'mark' => 1.0, 'maxmark' => 1.0]
            );
            $this->attempts[$key] = $attempt;
            $DB->insert_record('xapi_states', (object)[
                'component' => 'mod_vrroom',
                'userid' => $this->students[$key]->id,
                'itemid' => $this->context->id,
                'stateid' => 'vrroom-resume',
                'statedata' => json_encode(['scene' => $scene['id'], 'position' => [0, 0, 1], 'yaw' => 0]),
                'registration' => null,
                'timecreated' => time(),
                'timemodified' => time(),
            ]);
        }
    }

    /**
     * Rows of one student, for assertions.
     *
     * @param int $key student key
     * @return array [attempts, events, usages, states]
     */
    private function counts(int $key): array {
        global $DB;
        $userid = $this->students[$key]->id;
        $attempt = $this->attempts[$key];
        return [
            $DB->count_records('vrroom_attempts', ['vrroomid' => $this->vrroom->id, 'userid' => $userid]),
            $DB->count_records('vrroom_events', ['attemptid' => $attempt->id]),
            $DB->count_records('question_usages', ['id' => $attempt->uniqueid]),
            $DB->count_records('xapi_states', ['component' => 'mod_vrroom', 'userid' => $userid]),
        ];
    }

    /**
     * Metadata lists the tables, both subsystem links, the three drag preferences, the controls guide one and the pace.
     */
    public function test_get_metadata(): void {
        $collection = provider::get_metadata(new collection('mod_vrroom'));
        $names = array_map(fn($item) => $item->get_name(), $collection->get_collection());
        $this->assertEqualsCanonicalizing(['vrroom_attempts', 'vrroom_events', 'vrroom_decks', 'vrroom_packages', 'vrroom_reports',
            'vrroom_overrides', 'vrroom_paintings', 'vrroom_strokes', 'core_message', 'core_question', 'core_xapi',
            'mod_vrroom_controlsseen', 'mod_vrroom_headsetseen', 'mod_vrroom_invertx', 'mod_vrroom_inverty', 'mod_vrroom_locky',
            'mod_vrroom_middlering', 'mod_vrroom_movement', 'mod_vrroom_followview', 'mod_vrroom_autosend',
            'mod_vrroom_storydismissed',
            'vrroomcharacter'], $names);

        $fields = [];
        foreach ($collection->get_collection() as $item) {
            if ($item instanceof \core_privacy\local\metadata\types\database_table) {
                $fields[$item->get_name()] = $item->get_privacy_fields();
            }
        }
        $this->assertEqualsCanonicalizing(
            [
                'userid', 'attempt', 'state', 'failreason', 'score', 'requireddone', 'brains', 'timestart', 'timefinish',
                'timedue', 'timemodified', 'seed', 'dayseed',
            ],
            array_keys($fields['vrroom_attempts'])
        );
        $this->assertEqualsCanonicalizing(
            ['statementid', 'verb', 'objecttype', 'sceneid', 'objectid', 'relatedid', 'resultjson', 'clientasserted',
                'timestamp', 'timecreated'],
            array_keys($fields['vrroom_events'])
        );
        $this->assertEqualsCanonicalizing(
            ['reporterid', 'reportedid', 'reason', 'timecreated', 'handled'],
            array_keys($fields['vrroom_reports'])
        );
        $this->assertEqualsCanonicalizing(
            ['userid', 'timepressure', 'groupalone', 'usermodified', 'timemodified'],
            array_keys($fields['vrroom_overrides'])
        );

        // Every string exists.
        $strings = get_string_manager();
        foreach ($collection->get_collection() as $item) {
            $this->assertTrue($strings->string_exists($item->get_summary(), 'mod_vrroom'), $item->get_summary());
            foreach ($item->get_privacy_fields() ?? [] as $identifier) {
                $this->assertTrue($strings->string_exists($identifier, 'mod_vrroom'), $identifier);
            }
        }
    }

    /**
     * Only the preferences the user has set are exported: the drag ones as yes/no, the pace as its word.
     */
    public function test_export_user_preferences(): void {
        $student = $this->students[1];
        set_user_preference('mod_vrroom_invertx', 1, $student);
        set_user_preference('mod_vrroom_inverty', 0, $student);
        set_user_preference('mod_vrroom_locky', 1, $student);
        set_user_preference('mod_vrroom_movement', 'run', $student);
        set_user_preference('mod_vrroom_autosend', 0, $student);
        set_user_preference('mod_vrroom_invertx', 1, $this->students[2]);

        provider::export_user_preferences((int)$student->id);
        $prefs = writer::with_context(\context_system::instance())->get_user_preferences('mod_vrroom');
        $this->assertSame(get_string('yes'), $prefs->mod_vrroom_invertx->value);
        $this->assertSame(get_string('no'), $prefs->mod_vrroom_inverty->value);
        $this->assertSame(get_string('yes'), $prefs->mod_vrroom_locky->value);
        $this->assertSame(get_string('no'), $prefs->mod_vrroom_autosend->value);
        // The pace is exported as its word, not as yes or no.
        $this->assertSame(get_string('pace_run', 'mod_vrroom'), $prefs->mod_vrroom_movement->value);
        $this->assertSame(
            get_string('privacy:metadata:preference:mod_vrroom_invertx', 'mod_vrroom'),
            $prefs->mod_vrroom_invertx->description
        );

        writer::reset();
        $other = $this->getDataGenerator()->create_user();
        provider::export_user_preferences((int)$other->id);
        $this->assertFalse(writer::with_context(\context_system::instance())->has_any_data());
    }

    /**
     * The story problems a teacher dismissed are exported activity by activity, as their keys.
     */
    public function test_export_story_dismissals(): void {
        $teacher = $this->getDataGenerator()->create_user();
        $name = 'mod_vrroom_storydismissed_' . $this->vrroom->cmid;
        set_user_preference($name, json_encode(['zone_nested zone:a,zone:b']), $teacher);
        set_user_preference($name, json_encode(['label_empty label:x']), $this->students[1]);

        provider::export_user_preferences((int)$teacher->id);
        $prefs = writer::with_context(\context_system::instance())->get_user_preferences('mod_vrroom');
        $this->assertSame('zone_nested zone:a,zone:b', $prefs->$name->value);
        $this->assertSame(
            get_string('privacy:metadata:preference:mod_vrroom_storydismissed', 'mod_vrroom'),
            $prefs->$name->description
        );
    }

    /**
     * A user with an attempt, or only an xAPI state, has the module context; others none.
     */
    public function test_get_contexts_for_userid(): void {
        global $DB;
        $contextlist = provider::get_contexts_for_userid((int)$this->students[1]->id);
        $this->assertSame([(int)$this->context->id], array_values(array_map('intval', $contextlist->get_contextids())));

        $stateonly = $this->getDataGenerator()->create_user();
        $DB->insert_record('xapi_states', (object)[
            'component' => 'mod_vrroom', 'userid' => $stateonly->id, 'itemid' => $this->context->id,
            'stateid' => 'vrroom-resume', 'statedata' => '{}', 'registration' => null,
            'timecreated' => time(), 'timemodified' => time(),
        ]);
        $contextlist = provider::get_contexts_for_userid((int)$stateonly->id);
        $this->assertSame([(int)$this->context->id], array_values(array_map('intval', $contextlist->get_contextids())));

        $nobody = $this->getDataGenerator()->create_user();
        $this->assertEmpty(provider::get_contexts_for_userid((int)$nobody->id)->get_contextids());
    }

    /**
     * Both students are found in the module context; nobody in the course context.
     */
    public function test_get_users_in_context(): void {
        $userlist = new userlist($this->context, 'mod_vrroom');
        provider::get_users_in_context($userlist);
        $this->assertEqualsCanonicalizing(
            [(int)$this->students[1]->id, (int)$this->students[2]->id],
            array_map('intval', $userlist->get_userids())
        );

        $courselist = new userlist(\context_course::instance($this->course->id), 'mod_vrroom');
        provider::get_users_in_context($courselist);
        $this->assertEmpty($courselist->get_userids());
    }

    /**
     * Export: attempt data, statements, the question usage and the xAPI state.
     */
    public function test_export_user_data(): void {
        global $DB;
        $user = $this->students[1];
        $this->export_context_data_for_user((int)$user->id, $this->context, 'mod_vrroom');

        $writer = writer::with_context($this->context);
        $this->assertTrue($writer->has_any_data());

        $subcontext = [get_string('privacy:attemptpath', 'mod_vrroom', 1)];
        $data = $writer->get_data($subcontext);
        $this->assertEquals(1, $data->attempt);
        $this->assertSame('inprogress', $data->state);
        $this->assertGreaterThan(0, $data->seed);
        $this->assertSame((int)$DB->get_field('vrroom_attempts', 'seed', ['id' => $this->attempts[1]->id]), $data->seed);
        $this->assertSame((int)$DB->get_field('vrroom_attempts', 'dayseed', ['id' => $this->attempts[1]->id]), $data->dayseed);

        $related = $writer->get_related_data($subcontext, 'statements');
        $verbs = array_column(array_map(fn($s) => (array)$s, $related->statements), 'verb');
        $this->assertContains('launched', $verbs);
        $this->assertContains('entered', $verbs);
        $this->assertContains('answered', $verbs);
        $entered = array_values(array_filter($related->statements, fn($s) => $s->verb === 'entered'))[0];
        $this->assertNotEmpty($entered->sceneid);
        $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/', $entered->statementid);

        $questiondata = $writer->get_data(array_merge($subcontext, [get_string('questions', 'core_question'), 1]));
        $this->assertNotEmpty($questiondata);

        $state = $writer->get_data([get_string('privacy:xapistate', 'core_xapi')]);
        $this->assertNotEmpty((array)$state);
    }

    /**
     * The attempt deadline is listed in the metadata and exported: empty without a time limit,
     * as a date with one.
     */
    public function test_export_timedue(): void {
        global $DB;
        $collection = provider::get_metadata(new collection('mod_vrroom'));
        $fields = [];
        foreach ($collection->get_collection() as $item) {
            if ($item->get_name() === 'vrroom_attempts') {
                $fields = $item->get_privacy_fields();
            }
        }
        $this->assertSame('privacy:metadata:vrroom_attempts:timedue', $fields['timedue'] ?? null);

        $subcontext = [get_string('privacy:attemptpath', 'mod_vrroom', 1)];
        $this->export_context_data_for_user((int)$this->students[1]->id, $this->context, 'mod_vrroom');
        $data = writer::with_context($this->context)->get_data($subcontext);
        $this->assertTrue(property_exists($data, 'timedue'));
        $this->assertNull($data->timedue);

        $timedue = (int)$this->attempts[2]->timestart + 900;
        $DB->set_field('vrroom_attempts', 'timedue', $timedue, ['id' => $this->attempts[2]->id]);
        writer::reset();
        $this->export_context_data_for_user((int)$this->students[2]->id, $this->context, 'mod_vrroom');
        $data = writer::with_context($this->context)->get_data($subcontext);
        $this->assertSame(\core_privacy\local\request\transform::datetime($timedue), $data->timedue);
    }

    /**
     * Whether every required objective is done is exported as yes/no.
     */
    public function test_export_requireddone(): void {
        global $DB;
        $DB->set_field('vrroom_attempts', 'requireddone', 1, ['id' => $this->attempts[1]->id]);
        $DB->set_field('vrroom_attempts', 'requireddone', 0, ['id' => $this->attempts[2]->id]);
        $subcontext = [get_string('privacy:attemptpath', 'mod_vrroom', 1)];

        $this->export_context_data_for_user((int)$this->students[1]->id, $this->context, 'mod_vrroom');
        $data = writer::with_context($this->context)->get_data($subcontext);
        $this->assertSame(transform::yesno(true), $data->requireddone);

        writer::reset();
        $this->export_context_data_for_user((int)$this->students[2]->id, $this->context, 'mod_vrroom');
        $data = writer::with_context($this->context)->get_data($subcontext);
        $this->assertSame(transform::yesno(false), $data->requireddone);
    }

    /**
     * Deleting a context removes every user's attempts, events, usages and states there.
     */
    public function test_delete_data_for_all_users_in_context(): void {
        global $DB;
        $this->assertNotContains(0, $this->counts(1));
        provider::delete_data_for_all_users_in_context($this->context);
        $this->assertSame([0, 0, 0, 0], $this->counts(1));
        $this->assertSame([0, 0, 0, 0], $this->counts(2));
        // The activity itself stays.
        $this->assertEquals(1, $DB->count_records('vrroom_slots', ['vrroomid' => $this->vrroom->id]));
    }

    /**
     * Deleting one user's data leaves the other user's untouched.
     */
    public function test_delete_data_for_user(): void {
        $other = $this->counts(2);
        $this->assertNotContains(0, $other);
        $contextlist = new approved_contextlist($this->students[1], 'mod_vrroom', [$this->context->id]);
        provider::delete_data_for_user($contextlist);
        $this->assertSame([0, 0, 0, 0], $this->counts(1));
        $this->assertSame($other, $this->counts(2));
    }

    /**
     * Deleting a userlist removes only those users' data.
     */
    public function test_delete_data_for_users(): void {
        $other = $this->counts(1);
        $this->assertNotContains(0, $other);
        $userlist = new approved_userlist($this->context, 'mod_vrroom', [(int)$this->students[2]->id]);
        provider::delete_data_for_users($userlist);
        $this->assertSame($other, $this->counts(1));
        $this->assertSame([0, 0, 0, 0], $this->counts(2));
    }

    /**
     * Reports to the teacher (person menu): the reporter's export has whom they reported and why; the reported person's
     * has only when and whether handled, never who reported them or why; deleting either person removes the report, and
     * deleting the activity's data removes them all.
     */
    public function test_reports(): void {
        global $DB;
        $teacher = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
        $cm = get_coursemodule_from_instance('vrroom', $this->vrroom->id);
        $vrroom = $DB->get_record('vrroom', ['id' => $this->vrroom->id]);
        $this->redirectMessages();
        \mod_vrroom\local\reports::create(
            $vrroom,
            $cm,
            $this->context,
            (int)$this->students[1]->id,
            (int)$this->students[2]->id,
            'Shouting over everyone'
        );

        // The context ids come back as the database gives them (strings): compare as integers.
        $this->assertContains(
            (int)$this->context->id,
            array_map('intval', provider::get_contexts_for_userid((int)$this->students[2]->id)->get_contextids())
        );
        $this->assertContains(
            (int)$this->context->id,
            array_map('intval', provider::get_contexts_for_userid((int)$this->students[1]->id)->get_contextids())
        );
        $userlist = new \core_privacy\local\request\userlist($this->context, 'mod_vrroom');
        provider::get_users_in_context($userlist);
        $this->assertContains((int)$this->students[1]->id, array_map('intval', $userlist->get_userids()));
        $this->assertContains((int)$this->students[2]->id, array_map('intval', $userlist->get_userids()));

        $subcontext = [get_string('privacy:reports', 'mod_vrroom')];
        provider::export_user_data(new approved_contextlist($this->students[1], 'mod_vrroom', [$this->context->id]));
        $made = writer::with_context($this->context)->get_data($subcontext);
        $this->assertSame('Shouting over everyone', $made->made[0]->reason);
        $this->assertSame(fullname($this->students[2]), $made->made[0]->reported);
        $this->assertSame([], $made->about);

        writer::reset();
        provider::export_user_data(new approved_contextlist($this->students[2], 'mod_vrroom', [$this->context->id]));
        $about = writer::with_context($this->context)->get_data($subcontext);
        $this->assertSame([], $about->made);
        $this->assertCount(1, $about->about);
        $this->assertObjectNotHasProperty('reason', $about->about[0]);
        $this->assertStringNotContainsString(fullname($this->students[1]), json_encode($about));

        provider::delete_data_for_user(new approved_contextlist($this->students[2], 'mod_vrroom', [$this->context->id]));
        $this->assertSame(0, $DB->count_records('vrroom_reports'));

        \mod_vrroom\local\reports::create(
            $vrroom,
            $cm,
            $this->context,
            (int)$this->students[1]->id,
            (int)$this->students[2]->id,
            ''
        );
        provider::delete_data_for_all_users_in_context($this->context);
        $this->assertSame(0, $DB->count_records('vrroom_reports'));
        $this->assertNotEmpty($teacher);
    }

    /**
     * User overrides: the student's export has their own time pressure; deleting the student deletes it; deleting the
     * teacher who set it forgets them and keeps the student's setting; deleting the activity's data deletes them all.
     */
    public function test_overrides(): void {
        global $DB;
        $teacher = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
        $this->setUser($teacher);
        $vrroomid = (int)$this->vrroom->id;
        \mod_vrroom\local\attempt\overrides::set($vrroomid, (int)$this->students[1]->id, 50);
        \mod_vrroom\local\attempt\overrides::set($vrroomid, (int)$this->students[2]->id, 0);
        $this->setUser(null);

        foreach ([$this->students[1], $teacher] as $user) {
            $this->assertContains(
                (int)$this->context->id,
                array_map('intval', provider::get_contexts_for_userid((int)$user->id)->get_contextids())
            );
        }
        $userlist = new \core_privacy\local\request\userlist($this->context, 'mod_vrroom');
        provider::get_users_in_context($userlist);
        $this->assertContains((int)$teacher->id, array_map('intval', $userlist->get_userids()));
        $this->assertContains((int)$this->students[2]->id, array_map('intval', $userlist->get_userids()));

        provider::export_user_data(new approved_contextlist($this->students[1], 'mod_vrroom', [$this->context->id]));
        $mine = writer::with_context($this->context)->get_data([get_string('privacy:override', 'mod_vrroom')]);
        $this->assertSame(get_string('timepressure_half', 'mod_vrroom'), $mine->timepressure);

        provider::delete_data_for_user(new approved_contextlist($this->students[1], 'mod_vrroom', [$this->context->id]));
        $this->assertFalse($DB->record_exists('vrroom_overrides', ['userid' => $this->students[1]->id]));
        provider::delete_data_for_users(new \core_privacy\local\request\approved_userlist(
            $this->context,
            'mod_vrroom',
            [(int)$teacher->id]
        ));
        $kept = $DB->get_record('vrroom_overrides', ['userid' => $this->students[2]->id], '*', MUST_EXIST);
        $this->assertSame(0, (int)$kept->usermodified);
        $this->assertSame(0, (int)$kept->timepressure);

        provider::delete_data_for_all_users_in_context($this->context);
        $this->assertSame(0, $DB->count_records('vrroom_overrides'));
    }

    /**
     * Bug (audit since 0.2.7, 2026-12-15): a teacher who set students' overrides is found in the activity's context
     * (usermodified), but their export held nothing of it. It now lists the settings they set, without the students.
     */
    public function test_overrides_a_teacher_set_are_in_their_export(): void {
        $teacher = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
        $this->setUser($teacher);
        $vrroomid = (int)$this->vrroom->id;
        \mod_vrroom\local\attempt\overrides::set($vrroomid, (int)$this->students[1]->id, 50);
        \mod_vrroom\local\attempt\overrides::set($vrroomid, (int)$this->students[2]->id, 0);
        $this->setUser(null);

        provider::export_user_data(new approved_contextlist($teacher, 'mod_vrroom', [$this->context->id]));
        $set = writer::with_context($this->context)->get_data([get_string('privacy:overridesset', 'mod_vrroom')]);
        $this->assertNotEmpty($set, 'nothing exported of the overrides the teacher set');
        $pressures = array_column(array_map(fn($o) => (array)$o, $set->overrides), 'timepressure');
        sort($pressures);
        $expected = [get_string('timepressure_half', 'mod_vrroom'), get_string('timepressure_off', 'mod_vrroom')];
        sort($expected);
        $this->assertSame($expected, $pressures);
        // Only the teacher's own part: which students they were for is the students' data.
        $this->assertArrayNotHasKey('userid', (array)$set->overrides[0]);
    }
}
