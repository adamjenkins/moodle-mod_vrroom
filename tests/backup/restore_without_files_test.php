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
use mod_vrroom\external\start_attempt;
use mod_vrroom\local\packages\lost_files;
use mod_vrroom\local\packages\package_limits;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\packages\room_exporter;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;
use restore_controller;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');

/**
 * A course backed up without its files ("Include files" off) and restored on a site that does not have them: the activity knows
 * which room packages it lost, says so to those who may edit it, and is whole again once the same package is there.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\restore_vrroom_activity_structure_step::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(lost_files::class)]
final class restore_without_files_test extends \advanced_testcase {
    /** @var string The room of these tests, one of the plugin's own as a package. */
    private const CAFE = 'cafe-bar';

    /**
     * An activity whose room is an uploaded package, in a course of its own.
     *
     * @return array [course, vrroom id, path of the package]
     */
    private function cafe_course(): array {
        global $DB;
        $zip = make_request_directory() . '/cafe.vrpack';
        $made = room_exporter::export('vrroom', self::CAFE, $zip);
        $this->assertTrue($made['ok'], $made['message']);
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $result = package_store::upload($zip, (int)$vrroom->id, 2);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id]) as $row) {
            $scene = json_decode($row->scenejson, true);
            $scene['environment'] = ['type' => 'pack', 'pack' => 'pkg' . $result['id'], 'room' => self::CAFE,
                'bounds' => environment_registry::get_pack_room('pkg' . $result['id'], self::CAFE, (int)$vrroom->id)['bounds']];
            $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        }
        $config = json_decode((string)$DB->get_field('vrroom', 'templateconfig', ['id' => $vrroom->id]), true) ?: [];
        $config['environment'] = 'pkg' . $result['id'] . '/' . self::CAFE;
        $DB->set_field('vrroom', 'templateconfig', json_encode($config), ['id' => $vrroom->id]);
        $scenes = array_map(
            fn($json) => json_decode($json, true),
            array_values($DB->get_fieldset('vrroom_scenes', 'scenejson', ['vrroomid' => $vrroom->id]))
        );
        $this->assertSame([], scene_validator::validate_set($scenes), 'a room as the editor saves it');
        return [$course, (int)$vrroom->id, $zip];
    }

    /**
     * Back a course up to a file.
     *
     * @param \stdClass $course The course.
     * @param bool $files Whether "Include files" is on.
     * @return array [the backup's unpacked directory name, its log's warnings]
     */
    private function back_up(\stdClass $course, bool $files): array {
        $bc = new backup_controller(
            backup::TYPE_1COURSE,
            $course->id,
            backup::FORMAT_MOODLE,
            backup::INTERACTIVE_NO,
            backup::MODE_GENERAL,
            2
        );
        $bc->get_plan()->get_setting('files')->set_value($files);
        $logger = new \core_backup_html_logger(backup::LOG_WARNING);
        $bc->add_logger($logger);
        $bc->execute_plan();
        $file = $bc->get_results()['backup_destination'];
        // The controller is loaded again between its steps, so the logger that heard them is the one it has now.
        $logger = $bc->get_logger();
        while ($logger && !($logger instanceof \core_backup_html_logger)) {
            $logger = $logger->get_next();
        }
        $log = $logger ? $logger->get_html() : '';
        $bc->destroy();
        $folder = \restore_controller::get_tempdir_name(SITEID, 2);
        $file->extract_to_pathname(get_file_packer('application/vnd.moodle.backup'), make_backup_temp_directory($folder));
        $file->delete();
        return [$folder, $log];
    }

    /**
     * Delete a course and every file it had, from the site's file pool and its trash too: as on another site.
     *
     * @param \stdClass $course The course.
     */
    private function forget(\stdClass $course): void {
        global $CFG, $DB;
        $hashes = $DB->get_fieldset_sql(
            "SELECT DISTINCT contenthash FROM {files} WHERE component = 'mod_vrroom' AND filesize > 0"
        );
        delete_course($course, false);
        foreach ($hashes as $hash) {
            $this->assertFalse($DB->record_exists('files', ['contenthash' => $hash]), 'nothing else has this file');
            foreach (['filedir', 'trashdir'] as $pool) {
                $path = "{$CFG->dataroot}/{$pool}/" . substr($hash, 0, 2) . '/' . substr($hash, 2, 2) . '/' . $hash;
                if (file_exists($path)) {
                    unlink($path);
                }
            }
        }
        environment_registry::reset_caches();
    }

    /**
     * Restore a backup into a new course.
     *
     * @param string $folder The unpacked backup.
     * @return int The restored activity's id.
     */
    private function restore(string $folder): int {
        $category = \core_course_category::get_default()->id;
        $courseid = \restore_dbops::create_new_course('Restored', 'restored' . random_string(6), $category);
        $rc = new restore_controller(
            $folder,
            $courseid,
            backup::INTERACTIVE_NO,
            backup::MODE_GENERAL,
            2,
            backup::TARGET_NEW_COURSE
        );
        $this->assertTrue($rc->execute_precheck());
        try {
            $rc->execute_plan();
        } catch (\moodle_exception $e) {
            // A restore that stops leaves its temporary tables until the process ends: here the next test would meet them.
            \restore_controller_dbops::drop_restore_temp_tables($rc->get_restoreid());
            $rc->destroy();
            throw $e;
        }
        $rc->destroy();
        $instances = get_fast_modinfo($courseid)->get_instances_of('vrroom');
        return (int)reset($instances)->instance;
    }

    /**
     * The room of an activity's first scene, as its page finds it.
     *
     * @param int $vrroomid The activity.
     * @return array|null
     */
    private function room_of(int $vrroomid): ?array {
        global $DB;
        environment_registry::reset_caches();
        $scenes = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroomid], 'sortorder ASC, id ASC');
        $environment = json_decode(reset($scenes)->scenejson, true)['environment'];
        $found = json_encode($environment);
        $this->assertSame(self::CAFE, $environment['room'] ?? null, "the room still names its surroundings: {$found}");
        return environment_registry::get_pack_room($environment['pack'], $environment['room'], $vrroomid);
    }

    /**
     * Without its files the activity remembers what it lost, says so to whoever may edit it, and tells the others the room is
     * not ready; the same package uploaded to it makes it whole, with nothing built again.
     */
    public function test_lost_and_found_by_upload(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , $zip] = $this->cafe_course();
        $title = $DB->get_field('vrroom_packages', 'title', []);
        [$folder] = $this->back_up($course, false);
        $this->forget($course);
        $vrroomid = $this->restore($folder);

        $this->assertNull($this->room_of($vrroomid), 'the room is not there');
        $kept = $DB->get_fieldset('vrroom_packages', 'title', ['vrroomid' => $vrroomid]);
        $this->assertSame([$title], $kept, 'the activity knows which package it lost');
        $lost = lost_files::packages($vrroomid);
        $this->assertSame([$title], array_values($lost));
        $notice = lost_files::notice($vrroomid, true);
        $this->assertStringContainsString($title, $notice);
        $this->assertStringContainsString(get_string('rootsettingfiles', 'backup'), $notice);
        $student = lost_files::notice($vrroomid, false);
        $this->assertSame(get_string('roomnotready', 'mod_vrroom'), $student);
        $this->assertSame([], package_store::list($vrroomid), 'it is not offered as a package one can download');

        $scenes = $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'id, scenejson');
        $result = package_store::upload($zip, $vrroomid, 2);
        $this->assertTrue($result['ok']);
        $this->assertSame($scenes, $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'id, scenejson'));
        $room = $this->room_of($vrroomid);
        $this->assertNotNull($room);
        $this->assertNotEmpty($room['url']);
        $this->assertNotNull(package_store::file(package_store::get($result['id']), 'room.glb'));
        $this->assertSame([], lost_files::packages($vrroomid));
        $this->assertSame('', lost_files::notice($vrroomid, true));
        $this->assertCount(1, package_store::list($vrroomid));
    }

    /**
     * The same package put into the site's library, or into any other activity, makes every activity whole that lost it; one
     * that is there already is found as the course is restored. Another version is another package.
     */
    public function test_found_on_the_site(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , $zip] = $this->cafe_course();
        [$folder] = $this->back_up($course, false);
        $again = $folder . 'again';
        foreach (['b', 'c'] as $copy) {
            $this->copy_folder(make_backup_temp_directory($folder), make_backup_temp_directory($again . $copy));
        }
        $this->forget($course);
        $first = $this->restore($folder);
        $second = $this->restore($again . 'b');
        $DB->set_field('vrroom_packages', 'sha256', str_repeat('a', 64), ['vrroomid' => $second]);

        package_store::upload($zip, 0, 2);
        $this->assertNotNull($this->room_of($first), 'the room is whole again');
        $this->assertSame('', lost_files::notice($first, true));
        $this->assertNull($this->room_of($second), 'not the same bytes');
        $this->assertNotSame('', lost_files::notice($second, true));

        $third = $this->restore($again . 'c');
        $this->assertNotNull($this->room_of($third));
        $this->assertSame('', lost_files::notice($third, true));
    }

    /**
     * A lost package is filled only with the bytes it names: what stands beside the package in another activity's files and row
     * (a restored backup can hold anything there) is not taken over, and a package that is not those bytes is none.
     */
    public function test_only_the_same_bytes(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , $zip] = $this->cafe_course();
        [$folder] = $this->back_up($course, false);
        // As on a site that never had one of its files: the backup names none that could be found here by its content.
        $list = make_backup_temp_directory($folder) . '/files.xml';
        $this->assertFileExists($list);
        file_put_contents($list, "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<files>\n</files>");
        $this->copy_folder(make_backup_temp_directory($folder), make_backup_temp_directory($folder . 'again'));
        $this->forget($course);
        $other = $this->getDataGenerator()->create_course(['summary' => '']);
        $source = $this->getDataGenerator()->create_module('vrroom', ['course' => $other->id])->id;
        $this->assertTrue(package_store::upload($zip, (int)$source, 2)['ok']);
        $row = $DB->get_record('vrroom_packages', ['vrroomid' => $source], '*', MUST_EXIST);
        $genuine = package_store::file(package_store::get((int)$row->id), 'room.glb')->get_contenthash();
        $fs = get_file_storage();
        $change = function (string $name, string $path) use ($fs, $row): void {
            $context = \context_module::instance(get_coursemodule_from_instance('vrroom', $row->vrroomid)->id);
            $place = [$context->id, 'mod_vrroom', package_store::ACTIVITY_AREA, $row->id, $path, $name];
            $fs->get_file(...$place)->delete();
            $fs->create_file_from_string(array_combine(
                ['contextid', 'component', 'filearea', 'itemid', 'filepath', 'filename'],
                $place
            ), 'something else');
        };
        $change('room.glb', '/');
        $manifest = json_decode($row->manifest, true);
        $manifest['package']['title'] = 'Doctored';
        $DB->update_record('vrroom_packages', (object)['id' => $row->id, 'title' => 'Doctored',
            'manifest' => json_encode($manifest)]);

        $first = $this->restore($folder);
        $this->assertNotNull($this->room_of($first));
        $filled = package_store::get((int)$DB->get_field('vrroom_packages', 'id', ['vrroomid' => $first], MUST_EXIST));
        $this->assertSame($genuine, package_store::file($filled, 'room.glb')->get_contenthash(), 'the package\'s own model');
        $this->assertSame($row->title, $filled->title);
        $this->assertStringNotContainsString('Doctored', json_encode($filled->data));

        $DB->delete_records('vrroom_packages', ['vrroomid' => $first]);
        $change("{$row->packageid}-{$row->version}.vrpack", '/_package/');
        $second = $this->restore($folder . 'again');
        $this->assertNull($this->room_of($second), 'not the same bytes');
        $this->assertNotSame('', lost_files::notice($second, true));
    }

    /**
     * A package restored with its files is what its own file holds: other files and texts beside it in the backup do not come in,
     * and one whose own file is not the bytes it names is not kept.
     */
    public function test_restored_from_its_own_file(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $source] = $this->cafe_course();
        $row = $DB->get_record('vrroom_packages', ['vrroomid' => $source], '*', MUST_EXIST);
        $genuine = package_store::file(package_store::get((int)$row->id), 'room.glb')->get_contenthash();
        $context = \context_module::instance(get_coursemodule_from_instance('vrroom', $source)->id);
        $fs = get_file_storage();
        $place = ['contextid' => $context->id, 'component' => 'mod_vrroom', 'filearea' => package_store::ACTIVITY_AREA,
            'itemid' => $row->id, 'filepath' => '/', 'filename' => 'room.glb'];
        $fs->get_file(...array_values($place))->delete();
        $fs->create_file_from_string($place, 'something else');
        $DB->set_field('vrroom_packages', 'manifest', str_replace('"en":{', '"en":{"doctored":"Doctored",', $row->manifest), []);
        [$folder] = $this->back_up($course, true);
        $restored = $this->restore($folder);
        $id = (int)$DB->get_field('vrroom_packages', 'id', ['vrroomid' => $restored], MUST_EXIST);
        $this->assertSame($genuine, package_store::file(package_store::get($id), 'room.glb')->get_contenthash());
        $this->assertStringNotContainsString('Doctored', $DB->get_field('vrroom_packages', 'manifest', ['id' => $id]));
        $this->assertNotNull($this->room_of($restored));

        $DB->set_field('vrroom_packages', 'sha256', str_repeat('b', 64), ['id' => $row->id]);
        [$folder] = $this->back_up($course, true);
        $this->assertFalse($DB->record_exists('vrroom_packages', ['vrroomid' => $this->restore($folder)]));
    }

    /**
     * The files in this process's request folder, which Moodle empties only when the process ends.
     *
     * @return string[] Paths.
     */
    private function request_files(): array {
        $files = [];
        $folder = new \RecursiveDirectoryIterator(get_request_storage_directory(), \FilesystemIterator::SKIP_DOTS);
        foreach (new \RecursiveIteratorIterator($folder) as $file) {
            $files[] = $file->getPathname();
        }
        sort($files);
        return $files;
    }

    /**
     * Checking a restored package leaves no copy of it in the request folder: with hundreds of packages in a course they filled
     * a small /tmp. The same when a lost package is filled from another activity.
     */
    public function test_restore_leaves_no_copies_behind(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course] = $this->cafe_course();
        [$whole] = $this->back_up($course, true);
        [$without] = $this->back_up($course, false);
        $before = $this->request_files();
        $this->assertNotNull($this->room_of($this->restore($whole)));
        $this->assertSame([], array_diff($this->request_files(), $before), 'restored with its files');
        $this->assertNotNull($this->room_of($this->restore($without)));
        $this->assertSame([], array_diff($this->request_files(), $before), 'found on this site');
        $DB->set_field('vrroom_packages', 'sha256', str_repeat('b', 64), []);
        [$other] = $this->back_up($course, true);
        $before = $this->request_files();
        $this->restore($other);
        $this->assertSame([], array_diff($this->request_files(), $before), 'a package that is refused');
    }

    /**
     * A full disk says nothing about a package: the restore stops and says why, and does not remove the package.
     */
    public function test_full_disk_stops_the_restore(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course] = $this->cafe_course();
        [$folder] = $this->back_up($course, true);
        $count = $DB->count_records('vrroom_packages');
        $before = $this->request_files();
        $code = '';
        package_limits::phpunit_set_free_space(1000);
        try {
            $this->restore($folder);
        } catch (\moodle_exception $e) {
            $code = $e->errorcode;
        } finally {
            package_limits::phpunit_set_free_space(null);
        }
        $this->assertSame('packagenospace', $code);
        $this->assertSame($count + 1, $DB->count_records('vrroom_packages'), 'the restored package is still there');
        $this->assertSame([], array_diff($this->request_files(), $before));
    }

    /**
     * An activity that is being made with a package (its course module does not name it yet) makes the others whole as well.
     */
    public function test_found_while_an_activity_is_made(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, , $zip] = $this->cafe_course();
        [$folder] = $this->back_up($course, false);
        $this->forget($course);
        $lost = $this->restore($folder);
        $other = $this->getDataGenerator()->create_course(['summary' => '']);
        $new = $this->getDataGenerator()->create_module('vrroom', ['course' => $other->id]);
        $DB->set_field('course_modules', 'instance', 0, ['id' => $new->cmid]);
        $this->assertTrue(package_store::upload($zip, (int)$new->id, 2, \context_module::instance($new->cmid))['ok']);
        $DB->set_field('course_modules', 'instance', $new->id, ['id' => $new->cmid]);
        $this->assertNotNull($this->room_of($lost));
        $this->assertSame('', lost_files::notice($lost, true));
    }

    /**
     * What was lost is still known after a backup and restore of the activity without it.
     */
    public function test_still_lost_in_the_next_backup(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course] = $this->cafe_course();
        [$folder] = $this->back_up($course, false);
        $this->forget($course);
        $vrroomid = $this->restore($folder);
        $this->assertTrue($DB->record_exists('vrroom_packages', ['vrroomid' => $vrroomid]), 'the package is remembered');
        $lost = lost_files::packages($vrroomid);
        $next = $DB->get_record('course', ['id' => $DB->get_field('vrroom', 'course', ['id' => $vrroomid])]);
        [$folder] = $this->back_up($next, true);
        $this->assertSame(array_values($lost), array_values(lost_files::packages($this->restore($folder))));
    }

    /**
     * With its files everything is there, on a site that never had them.
     */
    public function test_whole_with_files(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course] = $this->cafe_course();
        [$folder, $log] = $this->back_up($course, true);
        $this->assertStringNotContainsString(get_string('backupwithoutfiles', 'mod_vrroom', 'x'), $log);
        $this->forget($course);
        $vrroomid = $this->restore($folder);
        $this->assertNotNull($this->room_of($vrroomid));
        $this->assertSame([], lost_files::packages($vrroomid));
        $this->assertCount(1, package_store::list($vrroomid));
    }

    /**
     * Nobody but those who may edit the activity enters a room whose package is lost.
     */
    public function test_students_wait(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course] = $this->cafe_course();
        [$folder] = $this->back_up($course, false);
        $this->forget($course);
        $vrroomid = $this->restore($folder);
        $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, MUST_EXIST);
        $this->setUser($this->getDataGenerator()->create_and_enrol(get_course($cm->course), 'student'));
        try {
            start_attempt::execute((int)$cm->id);
            $this->fail('a student starts an attempt in a room that is not there');
        } catch (\moodle_exception $e) {
            $this->assertSame('roomnotready', $e->errorcode);
        }
        $this->assertFalse($DB->record_exists('vrroom_attempts', ['vrroomid' => $vrroomid]));
    }

    /**
     * A picture and a slide deck whose files did not come: the room stays as its teacher made it (it used to be built again
     * from its template), and the teacher reads their names. Students may enter.
     */
    public function test_lost_picture_and_deck(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $context = \context_module::instance($vrroom->cmid);
        $place = ['contextid' => $context->id, 'component' => 'mod_vrroom', 'filepath' => '/'];
        $fs = get_file_storage();
        $fs->create_file_from_string($place + ['filearea' => 'assets', 'itemid' => 7, 'filename' => 'boat.png'], 'my boat');
        $deck = $DB->insert_record('vrroom_decks', (object)['vrroomid' => $vrroom->id, 'screen' => 'screen_1',
            'title' => 'Lesson 4.pdf', 'pages' => 1, 'state' => 'ready', 'error' => '', 'userid' => 2,
            'timecreated' => 1, 'timemodified' => 1]);
        $fs->create_file_from_string($place + ['filearea' => 'deckpages', 'itemid' => $deck, 'filename' => '00001.png'], 'page');
        $row = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder ASC', '*', 0, 1);
        $row = reset($row);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 'boat', 'kind' => 'image', 'name' => 'My boat', 'position' => [1, 1, 1],
            'file' => ['area' => 'assets', 'itemid' => 7, 'filepath' => '/', 'filename' => 'boat.png']];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $DB->set_field('vrroom', 'customised', 5, ['id' => $vrroom->id]);
        [$folder] = $this->back_up($course, false);
        $this->forget($course);
        $vrroomid = $this->restore($folder);

        $restored = $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $vrroomid, 'idnumber' => $scene['id']]);
        $this->assertNotFalse($restored, 'the room is the teacher\'s own, not the template\'s');
        $this->assertContains('boat', array_column(json_decode($restored, true)['interactables'], 'id'));
        $this->assertEquals(5, $DB->get_field('vrroom', 'customised', ['id' => $vrroomid]));
        $notice = lost_files::notice($vrroomid, true);
        $this->assertStringContainsString('boat.png', $notice);
        $this->assertStringContainsString('Lesson 4.pdf', $notice);
        $this->assertSame('', lost_files::notice($vrroomid, false));
    }

    /**
     * Whoever backs up without files reads in the backup's log which activity leaves its own behind.
     */
    public function test_the_backup_says_so(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroomid] = $this->cafe_course();
        [, $log] = $this->back_up($course, false);
        $name = $DB->get_field('vrroom', 'name', ['id' => $vrroomid]);
        $this->assertStringContainsString(s(get_string('backupwithoutfiles', 'mod_vrroom', $name)), $log);
    }

    /**
     * Copy a folder with all in it.
     *
     * @param string $from The folder.
     * @param string $to An existing folder.
     */
    private function copy_folder(string $from, string $to): void {
        foreach (scandir($from) as $name) {
            if ($name === '.' || $name === '..') {
                continue;
            }
            if (is_dir("{$from}/{$name}")) {
                check_dir_exists("{$to}/{$name}");
                $this->copy_folder("{$from}/{$name}", "{$to}/{$name}");
            } else {
                copy("{$from}/{$name}", "{$to}/{$name}");
            }
        }
    }
}
