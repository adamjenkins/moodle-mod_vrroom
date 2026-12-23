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

namespace mod_vrroom\local\decks;

/**
 * Tests that a deck shows the pages of its latest upload, also when it is replaced while the one before is prepared.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(deck_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\task\render_deck::class)]
final class deck_replace_test extends \advanced_testcase {
    /**
     * The ordinary file storage again.
     */
    protected function tearDown(): void {
        global $CFG;
        unset($CFG->alternative_file_system_class);
        get_file_storage(true);
        parent::tearDown();
    }

    /**
     * An activity and its teacher.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        return (object)[
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
            'context' => \context_module::instance($module->cmid),
            'teacher' => $generator->create_and_enrol($course, 'editingteacher'),
        ];
    }

    /**
     * Upload one file as the deck of the screen.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param string $name file name
     * @param string $content
     * @return \stdClass the deck row
     */
    private function upload(\stdClass $fx, string $name, string $content): \stdClass {
        $file = get_file_storage()->create_file_from_string([
            'contextid' => \context_user::instance($fx->teacher->id)->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => random_int(1, 999999999), 'filepath' => '/', 'filename' => $name,
        ], $content);
        return deck_manager::store($fx->vrroom, $fx->context, 'screen', [$file], (int)$fx->teacher->id);
    }

    /**
     * A PNG picture (with a palette: small in memory).
     *
     * @param int $width
     * @param int $height
     * @return string
     */
    private static function png(int $width, int $height): string {
        $image = imagecreate($width, $height);
        imagecolorallocate($image, 200, 220, 240);
        ob_start();
        imagepng($image);
        return (string)ob_get_clean();
    }

    /**
     * Do something each time a stored file's content is read.
     *
     * @param \Closure $onread
     */
    private function on_read(\Closure $onread): void {
        global $CFG;
        require_once($CFG->libdir . '/filestorage/file_system_filedir.php');
        $system = new class extends \file_system_filedir {
            /** @var \Closure|null What to do before a file is read. */
            public static ?\Closure $onread = null;

            /**
             * The content of a file.
             *
             * @param \stored_file $file
             * @return string
             */
            public function get_content(\stored_file $file) {
                (self::$onread)($file);
                return parent::get_content($file);
            }
        };
        $system::$onread = $onread;
        $CFG->alternative_file_system_class = get_class($system);
        get_file_storage(true);
    }

    /**
     * Run the queued render tasks once.
     *
     * @return string the error a task ended with, '' for none
     */
    private function run_render_tasks(): string {
        ob_start();
        try {
            $this->runAdhocTasks(\mod_vrroom\task\render_deck::class);
        } catch (\Throwable $e) {
            return get_class($e) . ': ' . $e->getMessage();
        } finally {
            ob_end_clean();
        }
        return '';
    }

    /**
     * The width and height of a deck's first page.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param int $deckid
     * @return int[]
     */
    private static function page_size(\stdClass $fx, int $deckid): array {
        $page = get_file_storage()->get_file($fx->context->id, 'mod_vrroom', deck_manager::PAGES_AREA, $deckid, '/', '1.png');
        return array_slice(getimagesizefromstring($page->get_content()), 0, 2);
    }

    /**
     * A deck replaced while its first upload is being prepared stays "preparing" under its new name, and then shows the
     * second upload's pages.
     */
    public function test_replaced_while_preparing(): void {
        global $DB;
        $fx = $this->setup_activity();
        $deck = $this->upload($fx, 'first.png', self::png(80, 60));
        $second = self::png(40, 30);
        $replaced = false;
        $this->on_read(function () use ($fx, $second, &$replaced): void {
            if (!$replaced) {
                $replaced = true;
                $this->upload($fx, 'second.png', $second);
            }
        });

        $this->assertSame('', $this->run_render_tasks());
        $this->assertTrue($replaced);
        $row = $DB->get_record('vrroom_decks', ['id' => $deck->id], '*', MUST_EXIST);
        $this->assertSame('second.png', $row->title);
        $this->assertSame('preparing', $row->state);
        $this->assertEquals(0, $row->pages);

        $this->assertSame('', $this->run_render_tasks());
        $row = $DB->get_record('vrroom_decks', ['id' => $deck->id], '*', MUST_EXIST);
        $this->assertSame('second.png', $row->title);
        $this->assertSame('ready', $row->state);
        $this->assertSame([40, 30], self::page_size($fx, (int)$deck->id));
    }

    /**
     * A task queued without a version of the upload (before 0.2.9, or by a restore) prepares the deck's present one.
     */
    public function test_task_without_a_version(): void {
        global $DB;
        $fx = $this->setup_activity();
        $deck = $this->upload($fx, 'a.png', self::png(40, 30));
        $DB->set_field(
            'task_adhoc',
            'customdata',
            json_encode(['deckid' => (int)$deck->id]),
            ['classname' => '\\mod_vrroom\\task\\render_deck']
        );
        $this->assertSame('', $this->run_render_tasks());
        $this->assertSame('ready', $DB->get_field('vrroom_decks', 'state', ['id' => $deck->id]));
        $this->assertSame([40, 30], self::page_size($fx, (int)$deck->id));
    }
}
