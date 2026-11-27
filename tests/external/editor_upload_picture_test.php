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
use mod_vrroom\local\editor\editor_manager;

/**
 * Tests of mod_vrroom_editor_upload_picture (a picture dropped on a room's picture slot in the editor).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(editor_upload_picture::class)]
final class editor_upload_picture_test extends \advanced_testcase {
    /**
     * A 2 x 1 PNG, base64-encoded.
     *
     * @return string
     */
    private static function png(): string {
        $image = imagecreatetruecolor(2, 1);
        ob_start();
        imagepng($image);
        return base64_encode((string)ob_get_clean());
    }

    /**
     * A course with a gallery, an editing teacher and a student.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        return (object)[
            'module' => $module,
            'context' => \context_module::instance($module->cmid),
            'editor' => $generator->create_and_enrol($course, 'editingteacher'),
            'student' => $generator->create_and_enrol($course, 'student'),
        ];
    }

    /**
     * The editing teacher's picture is stored under a new item id of the assets area.
     */
    public function test_stores_picture(): void {
        $fx = $this->setup_activity();
        $this->setUser($fx->editor);
        $itemid = editor_manager::next_asset_itemid($fx->context);
        $result = external_api::clean_returnvalue(
            editor_upload_picture::execute_returns(),
            editor_upload_picture::execute($fx->module->cmid, 'sunflowers.png', self::png())
        );
        $this->assertSame('assets', $result['area']);
        $this->assertSame($itemid, $result['itemid']);
        $this->assertSame('sunflowers.png', $result['filename']);
        $this->assertSame('image', $result['kind']);
        $this->assertTrue(get_file_storage()->file_exists(
            $fx->context->id,
            'mod_vrroom',
            'assets',
            $itemid,
            '/',
            'sunflowers.png'
        ));
    }

    /**
     * A student may not store pictures.
     */
    public function test_student_refused(): void {
        $fx = $this->setup_activity();
        $this->setUser($fx->student);
        $this->expectException(\required_capability_exception::class);
        editor_upload_picture::execute($fx->module->cmid, 'a.png', self::png());
    }

    /**
     * What is not a picture, or is too large, is refused and nothing is stored.
     *
     * @param string $filename file name sent
     * @param string|null $content base64 content sent (null: a real PNG)
     * @param string $error expected error string key
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('refused_provider')]
    public function test_refused_files(string $filename, ?string $content, string $error): void {
        $fx = $this->setup_activity();
        $this->setUser($fx->editor);
        set_config('maxmodelsize', 1, 'mod_vrroom');
        try {
            editor_upload_picture::execute($fx->module->cmid, $filename, $content ?? self::png());
            $this->fail('expected ' . $error);
        } catch (\moodle_exception $e) {
            $this->assertSame($error, $e->errorcode);
        }
        $this->assertSame([], get_file_storage()->get_area_files(
            $fx->context->id,
            'mod_vrroom',
            'assets',
            false,
            'id',
            false
        ));
    }

    /**
     * Refused uploads.
     *
     * @return array
     */
    public static function refused_provider(): array {
        return [
            'not a picture name' => ['notes.txt', null, 'editorpicturebad'],
            'text named as a picture' => ['fake.png', base64_encode('hello'), 'editorpicturebad'],
            'not base64' => ['a.png', '***', 'editorpicturebad'],
            'too large' => ['big.png', str_repeat('A', 2 * 1048576), 'editorpicturetoolarge'],
        ];
    }
}
