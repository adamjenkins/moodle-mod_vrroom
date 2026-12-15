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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\composer\composer_library;
use mod_vrroom\local\composer\composer_store;
use mod_vrroom\local\composer\composer_walk;
use mod_vrroom\local\scene\environment_registry;

/**
 * Copying a room made with the room composer to the site library (stage 4a): the copy, taking it into another activity
 * and reopening it there, the cross-activity and capability refusals, and a later resave leaving the copy as it was.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(composer_library::class)]
final class package_store_library_test extends \advanced_testcase {
    /**
     * A small shop: an 8 x 6 m floor with a counter, a start and a spot.
     *
     * @param string $title The room's title.
     * @return array The composition.
     */
    private static function shop(string $title = 'My shop'): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'my-shop',
            'title' => $title,
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0],
                ['type' => 'counter', 'level' => 0, 'x' => 0, 'z' => -1.5, 'w' => 2, 'rot' => 0],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 1.5], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'till', 'position' => [2.5, 0, 0], 'yaw' => 0],
            ],
        ];
    }

    /**
     * A tiny room model: one triangle, as the server writes a walk floor.
     *
     * @return string GLB bytes
     */
    private static function glb(): string {
        return composer_walk::glb(['positions' => [0, 0, 0, 1, 0, 0, 0, 0, 1], 'indices' => [0, 1, 2]]);
    }

    /**
     * A VR room activity in a new course, with an editing teacher (the current user) who may also manage the site
     * library unless told otherwise.
     *
     * @param bool $librarian Whether the teacher gets mod/vrroom:managelibrary on the site.
     * @return \stdClass {course, module, cm, context, teacher}
     */
    private function setup_activity(bool $librarian = true): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        if ($librarian) {
            $roleid = $generator->create_role();
            assign_capability('mod/vrroom:managelibrary', CAP_ALLOW, $roleid, \context_system::instance()->id, true);
            role_assign($roleid, $teacher->id, \context_system::instance()->id);
            accesslib_clear_all_caches_for_unit_testing();
        }
        $this->setUser($teacher);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)[
            'course' => $course,
            'module' => $module,
            'cm' => $cm,
            'context' => \context_module::instance($module->cmid),
            'teacher' => $teacher,
        ];
    }

    /**
     * A second activity in the fixture's course, with its course module and context.
     *
     * @param \stdClass $fx The fixture (setup_activity()).
     * @return \stdClass {module, cm, context, teacher}
     */
    private function second_activity(\stdClass $fx): \stdClass {
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->course->id]);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)[
            'module' => $module,
            'cm' => $cm,
            'context' => \context_module::instance($module->cmid),
            'teacher' => $fx->teacher,
        ];
    }

    /**
     * Save a composition in an activity as the fixture's teacher.
     *
     * @param \stdClass $fx The activity (setup_activity() or second_activity()).
     * @param array $doc The composition.
     * @param int $packageid The package to replace, or 0.
     * @return int The package's id.
     */
    private function save(\stdClass $fx, array $doc, int $packageid = 0): int {
        $result = composer_store::save(
            $fx->cm,
            $fx->context,
            $packageid,
            json_encode($doc),
            self::glb(),
            '',
            (int)$fx->teacher->id
        );
        return (int)$result['packageid'];
    }

    /**
     * A composed room copied to the library is a library row of its own (composed, its composer.json and package file
     * with it, the copier's, its site licence kept); taken into a second activity it reopens in the composer there and
     * can be resaved there.
     */
    public function test_copy_then_into_another_activity(): void {
        global $DB;
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        $source = $DB->get_record('vrroom_packages', ['id' => $id], '*', MUST_EXIST);

        $libraryid = composer_library::copy($fx->cm, $fx->context, $id, (int)$fx->teacher->id);
        $this->assertNotSame($id, $libraryid);
        $library = $DB->get_record('vrroom_packages', ['id' => $libraryid], '*', MUST_EXIST);
        $this->assertSame(0, (int)$library->vrroomid);
        $this->assertSame((int)$fx->teacher->id, (int)$library->userid);
        $this->assertSame($source->sha256, $library->sha256);
        $this->assertSame($source->packageid, $library->packageid);
        $this->assertSame('room', $library->kind);
        $this->assertTrue(package_store::composed($library));
        $this->assertSame(package_store::site_licence($source), package_store::site_licence($library));
        $libraryrow = package_store::get($libraryid);
        foreach (['room.glb', 'walk.glb', 'composer.json', 'lang/en.json'] as $path) {
            $this->assertNotNull(package_store::file($libraryrow, $path), $path);
        }
        $this->assertSame($library->sha256, hash('sha256', package_store::original($libraryrow)->get_content()));
        // The source stays as it was, in its activity.
        $this->assertSame((int)$fx->module->id, (int)$DB->get_field('vrroom_packages', 'vrroomid', ['id' => $id]));
        $this->assertNotNull(package_store::file(package_store::get($id), 'composer.json'));
        // The library offers it as a library room.
        $key = environment_registry::PACKAGE_PREFIX . $libraryid . '/my-shop';
        $this->assertNotNull(environment_registry::get($key));
        // Copying the same bytes again gives the same library row.
        $this->assertSame($libraryid, package_store::copy_to_library($id, (int)$fx->teacher->id));
        $this->assertSame(1, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));

        // Into a second activity: it reopens there in the composer.
        $other = $this->second_activity($fx);
        $copy = package_store::copy_to_activity($libraryid, (int)$other->module->id);
        $this->assertNotSame($libraryid, $copy);
        $this->assertTrue(package_store::composed(package_store::get($copy)));
        $composition = json_decode((string)composer_store::composition($copy, (int)$other->module->id), true);
        $this->assertSame('my-shop', $composition['id']);
        $this->assertSame('My shop', $composition['title']);
        $list = composer_store::list((int)$other->module->id);
        $this->assertCount(1, $list);
        $this->assertSame($copy, $list[0]->id);
        // And is saved there in place, as any of that activity's composed rooms.
        $this->assertSame($copy, $this->save($other, self::shop('Their shop'), $copy));
        $this->assertSame('Their shop', $DB->get_field('vrroom_packages', 'title', ['id' => $copy]));
        $this->assertSame('My shop', $DB->get_field('vrroom_packages', 'title', ['id' => $libraryid]));
    }

    /**
     * A site licence given for the library's copy is the one it is held under, for its row and its files; the activity's
     * package keeps its own.
     */
    public function test_copy_with_licence(): void {
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        $before = package_store::site_licence(package_store::get($id));
        $libraryid = package_store::copy_to_library($id, (int)$fx->teacher->id, 'cc-4.0');
        $library = package_store::get($libraryid);
        $this->assertSame('cc-4.0', package_store::site_licence($library));
        $this->assertSame('cc-4.0', package_store::original($library)->get_license());
        $this->assertSame($before, package_store::site_licence(package_store::get($id)));
    }

    /**
     * A package of another activity is refused, though the user may manage both: the id is bound to the activity whose
     * capability was checked. Nothing reaches the library.
     */
    public function test_package_of_another_activity_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $other = $this->second_activity($fx);
        $theirs = $this->save($other, self::shop());
        try {
            composer_library::copy($fx->cm, $fx->context, $theirs, (int)$fx->teacher->id);
            $this->fail('A package of another activity was copied');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));
    }

    /**
     * With the VR room activity disabled on the site, a librarian who manages the activity is refused (moduledisable),
     * compose.php does not offer the copy, and nothing reaches the library.
     */
    public function test_copy_refused_when_module_disabled(): void {
        global $DB;
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        \core\plugininfo\mod::enable_plugin('vrroom', 0);
        $this->assertFalse(composer_library::can_copy($fx->context));
        try {
            composer_library::copy($fx->cm, $fx->context, $id, (int)$fx->teacher->id);
            $this->fail('Copied with the VR room activity disabled');
        } catch (\moodle_exception $e) {
            $this->assertSame('moduledisable', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));
    }

    /**
     * A librarian who manages an activity in one course is refused a package of an activity in another course, which
     * that librarian has no role in: the id is bound to the activity whose capability was checked (composernotfound).
     */
    public function test_package_of_another_course_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        $this->setUser($teacher);
        $theirs = $this->save((object)[
            'cm' => $cm,
            'context' => \context_module::instance($module->cmid),
            'teacher' => $teacher,
        ], self::shop());
        $this->setUser($fx->teacher);
        try {
            composer_library::copy($fx->cm, $fx->context, $theirs, (int)$fx->teacher->id);
            $this->fail('A package of another course was copied');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));
    }

    /**
     * A user who may manage the site library but has no role in the course is refused for want of mod/vrroom:manage,
     * and nothing reaches the library.
     */
    public function test_librarian_without_manage_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        $generator = $this->getDataGenerator();
        $librarian = $generator->create_user();
        $roleid = $generator->create_role();
        assign_capability('mod/vrroom:managelibrary', CAP_ALLOW, $roleid, \context_system::instance()->id, true);
        role_assign($roleid, $librarian->id, \context_system::instance()->id);
        accesslib_clear_all_caches_for_unit_testing();
        $this->setUser($librarian);
        $this->assertFalse(composer_library::can_copy($fx->context));
        try {
            composer_library::copy($fx->cm, $fx->context, $id, (int)$librarian->id);
            $this->fail('Copied without mod/vrroom:manage');
        } catch (\required_capability_exception $e) {
            $this->assertSame('nopermissions', $e->errorcode);
            $this->assertStringContainsString(get_string('vrroom:manage', 'mod_vrroom'), $e->getMessage());
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));
    }

    /**
     * Only a composed room is copied by the composer's action, and package_store::copy_to_library() copies only an
     * activity's package, never a library row.
     */
    public function test_only_composed_activity_packages(): void {
        global $DB;
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        $manifest = json_decode((string)$DB->get_field('vrroom_packages', 'manifest', ['id' => $id]), true);
        unset($manifest['composer']);
        $DB->set_field('vrroom_packages', 'manifest', json_encode($manifest), ['id' => $id]);
        try {
            composer_library::copy($fx->cm, $fx->context, $id, (int)$fx->teacher->id);
            $this->fail('A package not made with the room composer was copied');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));

        $libraryid = package_store::copy_to_library($id, (int)$fx->teacher->id);
        $this->expectException(\dml_missing_record_exception::class);
        package_store::copy_to_library($libraryid, (int)$fx->teacher->id);
    }

    /**
     * Without mod/vrroom:managelibrary on the site, a teacher who manages the activity is refused, the page's form is
     * not offered, and nothing reaches the library.
     */
    public function test_refused_without_managelibrary(): void {
        global $DB;
        $fx = $this->setup_activity(false);
        $id = $this->save($fx, self::shop());
        $this->assertTrue(has_capability('mod/vrroom:manage', $fx->context));
        $this->assertFalse(has_capability('mod/vrroom:managelibrary', \context_system::instance()));
        $this->assertFalse(composer_library::can_copy($fx->context));
        try {
            composer_library::copy($fx->cm, $fx->context, $id, (int)$fx->teacher->id);
            $this->fail('Copied without mod/vrroom:managelibrary');
        } catch (\required_capability_exception $e) {
            // The message names the capability by its name ("Manage the room library"), not its id.
            $this->assertSame('nopermissions', $e->errorcode);
            $this->assertStringContainsString(get_string('vrroom:managelibrary', 'mod_vrroom'), $e->getMessage());
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => 0]));
    }

    /**
     * A resave in the source activity leaves the library's copy as it was: its row, its composer.json and its package.
     */
    public function test_resave_leaves_library_copy(): void {
        global $DB;
        $fx = $this->setup_activity();
        $id = $this->save($fx, self::shop());
        $libraryid = composer_library::copy($fx->cm, $fx->context, $id, (int)$fx->teacher->id);
        $before = $DB->get_record('vrroom_packages', ['id' => $libraryid], '*', MUST_EXIST);

        $this->assertSame($id, $this->save($fx, self::shop('My corner shop'), $id));
        $source = $DB->get_record('vrroom_packages', ['id' => $id], '*', MUST_EXIST);
        $this->assertSame('My corner shop', $source->title);
        $this->assertNotSame($before->sha256, $source->sha256);

        $after = $DB->get_record('vrroom_packages', ['id' => $libraryid], '*', MUST_EXIST);
        $this->assertEquals($before, $after);
        $row = package_store::get($libraryid);
        $composition = json_decode(package_store::file($row, 'composer.json')->get_content(), true);
        $this->assertSame('My shop', $composition['title']);
        $original = package_store::original($row);
        $this->assertSame('my-shop-1.0.0.vrpack', $original->get_filename());
        $this->assertSame($before->sha256, hash('sha256', $original->get_content()));
    }

    /**
     * The composer page renders the copy form (a POST to composelibrary.php with the package and the sesskey) only when
     * it is given, with its strings.
     */
    public function test_page_form_rendered(): void {
        global $OUTPUT;
        $this->resetAfterTest();
        $context = [
            'cmid' => 12,
            'backurl' => 'https://example.com/mod/vrroom/compose.php?id=12',
            'composition' => '',
            'catalogue' => '{}',
            'models' => '{}',
            'librarycopy' => [
                'action' => (new \moodle_url('/mod/vrroom/composelibrary.php'))->out(false),
                'packageid' => 34,
                'sesskey' => sesskey(),
            ],
        ];
        $html = $OUTPUT->render_from_template('mod_vrroom/composer_page', $context);
        $this->assertStringContainsString('method="post"', $html);
        $this->assertStringContainsString('/mod/vrroom/composelibrary.php', $html);
        $this->assertStringContainsString('name="packageid" value="34"', $html);
        $this->assertStringContainsString('name="id" value="12"', $html);
        $this->assertStringContainsString('name="sesskey" value="' . sesskey() . '"', $html);
        $this->assertStringContainsString(get_string('composerlibrarycopy', 'mod_vrroom'), $html);
        $this->assertStringContainsString(get_string('composerlibrarycopynote', 'mod_vrroom'), $html);
        $this->assertStringNotContainsString('[[', $html);

        $context['librarycopy'] = null;
        $html = $OUTPUT->render_from_template('mod_vrroom/composer_page', $context);
        $this->assertStringNotContainsString('composelibrary.php', $html);
    }
}
