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

namespace mod_vrroom\external;

use core_external\external_api;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\writer;
use mod_vrroom\local\painting\paintings;
use mod_vrroom\local\painting\strokes;
use mod_vrroom\local\scene\room_canvases;
use mod_vrroom\output\report_attempt;
use mod_vrroom\privacy\provider;

/**
 * Tests of mod_vrroom_open_painting, mod_vrroom_save_painting and mod_vrroom_get_painting: a visitor writes only to their own open
 * visit and only on a canvas of its activity, and others see it only with the report's rights.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(open_painting::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(save_painting::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(get_painting::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(paintings::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(strokes::class)]
final class painting_services_test extends \advanced_testcase {
    /**
     * An activity with an easel, in a course with two groups; a student with an open visit in each group, and a teacher in one.
     *
     * @param array $changes Changes to the canvas.
     * @param int $groupmode The activity's group mode.
     * @return \stdClass course, module, sceneid, students (one, two), teacher (of one's group), attempts (one, two)
     */
    private function activity(array $changes = [], int $groupmode = NOGROUPS): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $module = $gen->create_module('vrroom', ['course' => $course->id, 'groupmode' => $groupmode]);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = array_merge(['id' => 'easel', 'kind' => 'canvas', 'name' => 'My painting',
            'position' => [1, 0, 0], 'rotation' => [0, 0, 0], 'width' => 0.9, 'height' => 0.6], $changes);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $fx = (object)['course' => $course, 'module' => $module, 'sceneid' => (string)$row->idnumber];
        foreach (['one', 'two'] as $name) {
            $fx->$name = $gen->create_and_enrol($course, 'student');
            $group = $gen->create_group(['courseid' => $course->id]);
            $gen->create_group_member(['groupid' => $group->id, 'userid' => $fx->$name->id]);
            $fx->{"group{$name}"} = $group;
            $fx->{"attempt{$name}"} = $this->visit($fx, $fx->$name);
        }
        $fx->teacher = $gen->create_and_enrol($course, 'teacher');
        $gen->create_group_member(['groupid' => $fx->groupone->id, 'userid' => $fx->teacher->id]);
        return $fx;
    }

    /**
     * Begin a visit.
     *
     * @param \stdClass $fx activity()
     * @param \stdClass $user The visitor.
     * @return int The attempt.
     */
    private function visit(\stdClass $fx, \stdClass $user): int {
        $this->setUser($user);
        return (int)start_attempt::execute((int)$fx->module->cmid)['attemptid'];
    }

    /**
     * Some strokes, as the page sends them.
     *
     * @param int $count How many.
     * @param array $changes Changes to each.
     * @return string
     */
    private static function lines(int $count = 1, array $changes = []): string {
        return json_encode(array_fill(0, $count, array_merge(['b' => 'round', 'c' => '#1F4E9E', 's' => 180, 't' => 60, 'w' => 77,
            'p' => [100, 200, 50, 45, 300, 10, 80, 45]], $changes)));
    }

    /**
     * The points of a stroke from one side of the canvas to the other and back, so often.
     *
     * @param int $count How many points.
     * @return int[]
     */
    private static function across(int $count): array {
        $points = [];
        for ($i = 0; $i < $count; $i++) {
            array_push($points, $i === 0 ? 0 : ($i % 2 ? 9000 : -9000), 0, 80, 45);
        }
        return $points;
    }

    /**
     * Keep strokes.
     *
     * @param int $attemptid The visit.
     * @param \stdClass $fx activity()
     * @param int $from How many stay.
     * @param string $json The strokes.
     * @param bool $finished Whether it is finished.
     * @param string $canvas The canvas.
     * @return array
     */
    private function keep(
        int $attemptid,
        \stdClass $fx,
        int $from,
        string $json,
        bool $finished = false,
        string $canvas = 'easel'
    ): array {
        return external_api::clean_returnvalue(
            save_painting::execute_returns(),
            save_painting::execute($attemptid, $fx->sceneid, $canvas, $from, $json, $finished)
        );
    }

    /**
     * The code of the exception that something throws.
     *
     * @param callable $what What is done.
     * @return string '' when nothing is thrown
     */
    private static function refusal(callable $what): string {
        try {
            $what();
        } catch (\moodle_exception $e) {
            return $e->errorcode;
        }
        return '';
    }

    /**
     * It grows, what is undone goes, and it is there when the visitor comes back; the report and the visitor read it.
     */
    public function test_a_painting_grows_and_is_there_again(): void {
        global $DB;
        $fx = $this->activity();
        $this->setUser($fx->one);
        $none = open_painting::execute($fx->attemptone, $fx->sceneid, 'easel');
        $this->assertSame([0, '[]'], [$none['paintingid'], $none['strokes']]);
        $kept = $this->keep($fx->attemptone, $fx, 0, self::lines(3));
        $this->assertSame(3, $kept['kept']);
        // Two undone, one more.
        $this->assertSame(2, $this->keep($fx->attemptone, $fx, 1, self::lines(1, ['b' => 'eraser']))['kept']);
        // Some are missing: nothing changes, and the page is told from where to send again.
        $this->assertSame(2, $this->keep($fx->attemptone, $fx, 5, self::lines())['kept']);
        $row = $DB->get_record(paintings::TABLE, ['id' => $kept['paintingid']], '*', MUST_EXIST);
        $this->assertEquals([2, 4, 9000, 6000], [$row->strokes, $row->points, $row->width, $row->height]);
        $this->assertSame(2, $DB->count_records(paintings::STROKES, ['paintingid' => $row->id]));

        $again = external_api::clean_returnvalue(
            open_painting::execute_returns(),
            open_painting::execute($fx->attemptone, $fx->sceneid, 'easel')
        );
        $this->assertSame(['round', 'eraser'], array_column(json_decode($again['strokes'], true), 'b'));
        $this->assertFalse($again['finished']);

        $sink = $this->redirectEvents();
        $this->keep($fx->attemptone, $fx, 2, '[]', true);
        $this->keep($fx->attemptone, $fx, 2, '[]', true);
        $finished = array_filter($sink->get_events(), fn($event) => $event instanceof \mod_vrroom\event\painting_finished);
        $this->assertCount(1, $finished, 'said once');
        $this->assertEquals(\context_module::instance($fx->module->cmid), reset($finished)->get_context());

        $mine = external_api::clean_returnvalue(get_painting::execute_returns(), get_painting::execute($kept['paintingid']));
        $this->assertSame(['My painting', fullname($fx->one), 9000], [$mine['title'], $mine['by'], $mine['width']]);
        // Begun again.
        $this->assertSame(0, $this->keep($fx->attemptone, $fx, 0, '[]')['kept']);
        $this->assertEquals(0, $DB->get_field(paintings::TABLE, 'points', ['id' => $kept['paintingid']]));
    }

    /**
     * Nobody paints or opens in somebody else's visit, not even a teacher; and nobody in one that is over.
     */
    public function test_only_in_ones_own_open_visit(): void {
        global $DB;
        $fx = $this->activity();
        foreach ([$fx->two, $fx->teacher] as $other) {
            $this->setUser($other);
            $this->assertNotSame('', self::refusal(fn() => $this->keep($fx->attemptone, $fx, 0, self::lines())));
            $this->assertNotSame('', self::refusal(fn() => open_painting::execute($fx->attemptone, $fx->sceneid, 'easel')));
        }
        $this->assertSame(0, $DB->count_records(paintings::TABLE));
        $this->setUser($fx->one);
        $this->keep($fx->attemptone, $fx, 0, self::lines());
        finish_attempt::execute($fx->attemptone);
        $this->assertNotSame('', self::refusal(fn() => $this->keep($fx->attemptone, $fx, 1, self::lines())));
        $this->assertSame(1, $DB->count_records(paintings::STROKES));
    }

    /**
     * The room and the canvas are those of the visit's own activity: one of another course, or a thing that is no canvas, is none.
     */
    public function test_only_on_a_canvas_of_the_activity(): void {
        $other = $this->activity(['id' => 'elsewhere']);
        $fx = $this->activity();
        $this->setUser($fx->one);
        foreach ([$other, $fx] as $where) {
            $keep = fn() => $this->keep($fx->attemptone, $where, 0, self::lines(), false, 'elsewhere');
            $this->assertSame('errornocanvas', self::refusal($keep));
            $open = fn() => open_painting::execute($fx->attemptone, $where->sceneid, 'elsewhere');
            $this->assertSame('errornocanvas', self::refusal($open));
        }
    }

    /**
     * Strokes that are none are refused, and nothing of the batch is kept.
     *
     * @param string $json What is sent.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_strokes_provider')]
    public function test_bad_strokes(string $json): void {
        global $DB;
        $fx = $this->activity();
        $this->setUser($fx->one);
        $this->assertSame('errorstrokes', self::refusal(fn() => $this->keep($fx->attemptone, $fx, 0, $json)));
        $this->assertSame(0, $DB->count_records(paintings::STROKES));
    }

    /**
     * Strokes that are none.
     *
     * @return array[]
     */
    public static function bad_strokes_provider(): array {
        return [
            'no JSON' => ['<b>'],
            'one that is no list' => ['{"b": "round"}'],
            'too many at once' => [self::lines(strokes::MAX_BATCH + 1)],
            'a brush nobody has' => [self::lines(1, ['b' => 'broom'])],
            'a colour with more in it' => [self::lines(1, ['c' => '#ffffff"/><script>'])],
            'too wide' => [self::lines(1, ['s' => 5001])],
            'a width as text' => [self::lines(1, ['s' => '12'])],
            'half a point' => [self::lines(1, ['p' => [1, 2, 3]])],
            'no point' => [self::lines(1, ['p' => []])],
            'points by name' => [self::lines(1, ['p' => ['x' => 1, 'y' => 1, 'q' => 1, 'a' => 1]])],
            'pressed too hard' => [self::lines(1, ['p' => [1, 2, 101, 0]])],
            'far beside the canvas' => [self::lines(1, ['p' => [9000, 0, 50, 0, 9000, 0, 50, 0]])],
            'too long' => [self::lines(1, ['p' => array_fill(0, (strokes::MAX_POINTS + 1) * strokes::NUMBERS, 0)])],
            'right across again and again with a hair' => [self::lines(1, ['b' => 'dry', 's' => 2,
                'p' => self::across(strokes::MAX_POINTS)])],
            'a good one and a bad one' => ['[' . substr(self::lines(), 1, -1) . ', {"b": "round"}]'],
        ];
    }

    /**
     * What is kept holds nothing but a stroke's own keys, and a full painting takes no more.
     */
    public function test_limits(): void {
        global $DB;
        // (A refused save must take back what it wrote, not only when the test is over.)
        $this->preventResetByRollback();
        $fx = $this->activity();
        $this->setUser($fx->one);
        $id = $this->keep($fx->attemptone, $fx, 0, self::lines(1, ['onload' => 'x']))['paintingid'];
        $this->assertSame(['b', 'c', 's', 't', 'w', 'p'], array_keys(paintings::strokes($id)[0]));
        $this->assertSame('#1f4e9e', paintings::strokes($id)[0]['c']);
        $DB->set_field(paintings::TABLE, 'points', strokes::MAX_ALL_POINTS, ['id' => $id]);
        $this->assertSame('errorpaintingfull', self::refusal(fn() => $this->keep($fx->attemptone, $fx, 1, self::lines())));
        $DB->set_field(paintings::TABLE, 'points', 2, ['id' => $id]);
        // A stroke that goes far counts as more than its points, and is taken off again when it is undone.
        $far = self::lines(1, ['s' => 90, 'p' => self::across(101)]);
        $this->assertSame(2, $this->keep($fx->attemptone, $fx, 1, $far)['kept']);
        $this->assertEquals(6002, $DB->get_field(paintings::TABLE, 'points', ['id' => $id]));
        $this->assertSame(1, $this->keep($fx->attemptone, $fx, 1, '[]')['kept']);
        $this->assertEquals(2, $DB->get_field(paintings::TABLE, 'points', ['id' => $id]));
        $DB->set_field(paintings::TABLE, 'strokes', room_canvases::MAX_STROKES, ['id' => $id]);
        $full = self::refusal(fn() => $this->keep($fx->attemptone, $fx, room_canvases::MAX_STROKES, self::lines()));
        $this->assertSame('errorpaintingfull', $full);
    }

    /**
     * A canvas that keeps a person's painting: the next visit goes on with a copy; for others, and otherwise, it is empty.
     */
    public function test_the_next_visit(): void {
        global $DB;
        foreach (['person' => 2, 'visit' => 0] as $keeps => $expected) {
            $fx = $this->activity(['keeps' => $keeps]);
            $this->setUser($fx->one);
            $first = $this->keep($fx->attemptone, $fx, 0, self::lines(2), true)['paintingid'];
            finish_attempt::execute($fx->attemptone);
            $second = $this->visit($fx, $fx->one);
            $this->assertNotSame($fx->attemptone, $second);
            $rows = $DB->count_records(paintings::STROKES);
            $answer = open_painting::execute($second, $fx->sceneid, 'easel');
            $this->assertCount($expected, json_decode($answer['strokes'], true), $keeps);
            $this->assertSame($rows, $DB->count_records(paintings::STROKES), 'opening keeps nothing');
            $this->assertSame(0, $answer['paintingid']);
            $this->assertFalse($answer['finished']);
            // The first save brings the copy: one more stroke, or fewer.
            $kept = $this->keep($second, $fx, $expected, self::lines(1, ['b' => 'pencil']));
            $this->assertSame($expected + 1, $kept['kept']);
            $this->assertNotSame($first, $kept['paintingid']);
            $this->assertCount($expected + 1, paintings::strokes($kept['paintingid']));
            $row = $DB->get_record(paintings::TABLE, ['id' => $kept['paintingid']], '*', MUST_EXIST);
            $this->assertEquals([$second, 2 * $expected + 2, 0], [$row->attemptid, $row->points, $row->finished]);
            $this->assertSame($expected ? 1 : 0, $this->keep($second, $fx, $expected ? 1 : 0, '[]')['kept']);
            $this->setUser($fx->two);
            $this->assertSame('[]', open_painting::execute($fx->attempttwo, $fx->sceneid, 'easel')['strokes']);
            // The first one stays as it was.
            $this->assertEquals(1, $DB->get_field(paintings::TABLE, 'finished', ['id' => $first]));
            $this->assertCount(2, paintings::strokes($first));
        }
    }

    /**
     * Others read a painting only with the report's rights: no student, no teacher of another course, and with separate groups no
     * teacher of another group. A teacher's reading is logged.
     */
    public function test_who_reads_it(): void {
        $other = $this->activity();
        $fx = $this->activity([], SEPARATEGROUPS);
        $this->setUser($fx->one);
        $one = $this->keep($fx->attemptone, $fx, 0, self::lines())['paintingid'];
        $this->setUser($fx->two);
        $two = $this->keep($fx->attempttwo, $fx, 0, self::lines())['paintingid'];
        $this->assertNotSame('', self::refusal(fn() => get_painting::execute($one)), 'another student');
        $this->setUser($other->teacher);
        $this->assertNotSame('', self::refusal(fn() => get_painting::execute($one)), 'a teacher of another course');
        $this->setUser($fx->teacher);
        $sink = $this->redirectEvents();
        $this->assertSame(fullname($fx->one), get_painting::execute($one)['by']);
        $this->assertCount(1, array_filter($sink->get_events(), fn($event) => $event instanceof \mod_vrroom\event\painting_viewed));
        $this->assertNotSame('', self::refusal(fn() => get_painting::execute($two)), 'of another group');
        $this->assertSame('errornopainting', self::refusal(fn() => get_painting::execute($two + 1000)));
    }

    /**
     * The picture for those who ask for their data is a picture and nothing else.
     */
    public function test_svg(): void {
        $painting = (object)['width' => 9000, 'height' => 6000, 'ground' => '#ffffff"/><script>', 'surface' => 'paper'];
        $svg = strokes::svg($painting, json_decode(self::lines(2), true));
        $this->assertNotFalse(simplexml_load_string($svg));
        $this->assertStringNotContainsString('script', $svg);
        $this->assertSame(2, substr_count($svg, '<path'));
    }

    /**
     * What is kept of a person: their paintings are exported with the picture, and go with them.
     */
    public function test_privacy(): void {
        global $DB;
        $fx = $this->activity();
        foreach (['one', 'two'] as $name) {
            $this->setUser($fx->$name);
            $this->keep($fx->{"attempt{$name}"}, $fx, 0, self::lines(2));
        }
        $context = \context_module::instance($fx->module->cmid);
        $list = new approved_contextlist($fx->one, 'mod_vrroom', [$context->id]);
        provider::export_user_data($list);
        $path = [get_string('privacy:attemptpath', 'mod_vrroom', 1), get_string('privacy:paintingpath', 'mod_vrroom', 1)];
        $this->assertSame('easel', writer::with_context($context)->get_data($path)->canvas);
        $this->assertStringContainsString('<svg', writer::with_context($context)->get_custom_file($path, 'painting.svg'));

        provider::delete_data_for_user($list);
        $this->assertSame([1, 2], [$DB->count_records(paintings::TABLE), $DB->count_records(paintings::STROKES)]);
        $this->assertTrue($DB->record_exists(paintings::TABLE, ['userid' => $fx->two->id]));
        provider::delete_data_for_all_users_in_context($context);
        $this->assertSame([0, 0], [$DB->count_records(paintings::TABLE), $DB->count_records(paintings::STROKES)]);
    }

    /**
     * Resetting the course and deleting the activity leave no painting behind.
     *
     * @param bool $reset Whether the course is reset; else the activity is deleted.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('reset_provider')]
    public function test_paintings_go_with_their_visits(bool $reset): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/course/lib.php');
        $fx = $this->activity();
        $this->setUser($fx->one);
        $this->keep($fx->attemptone, $fx, 0, self::lines(2));
        $this->setAdminUser();
        if ($reset) {
            vrroom_reset_userdata((object)['courseid' => $fx->course->id, 'reset_vrroom_attempts' => 1, 'timeshift' => 0]);
        } else {
            course_delete_module($fx->module->cmid);
        }
        $this->assertSame([0, 0], [$DB->count_records(paintings::TABLE), $DB->count_records(paintings::STROKES)]);
    }

    /**
     * How visits go.
     *
     * @return array
     */
    public static function reset_provider(): array {
        return ['the course is reset' => [true], 'the activity is deleted' => [false]];
    }

    /**
     * The paintings on the activity's page and in the report have a name of their own and no other person's.
     */
    public function test_shown(): void {
        global $DB, $PAGE;
        $fx = $this->activity();
        $this->setUser($fx->one);
        $id = $this->keep($fx->attemptone, $fx, 0, self::lines(2))['paintingid'];
        $this->setUser($fx->two);
        $this->keep($fx->attempttwo, $fx, 0, self::lines(1));
        $this->setUser($fx->one);
        $PAGE->set_url('/mod/vrroom/view.php', ['id' => $fx->module->cmid]);
        $vrroom = $DB->get_record('vrroom', ['id' => $fx->module->id], '*', MUST_EXIST);
        $data = report_attempt::paintings($vrroom, \context_module::instance($fx->module->cmid), [$fx->attemptone]);
        $this->assertTrue($data['haspaintings']);
        $html = $PAGE->get_renderer('core')->render_from_template('mod_vrroom/paintings', $data);
        $this->assertStringContainsString('My painting', $html);
        $this->assertStringContainsString("=\"{$id}\"", $html);
        $none = report_attempt::paintings($vrroom, \context_module::instance($fx->module->cmid), []);
        $this->assertFalse($none['haspaintings']);
    }
}
