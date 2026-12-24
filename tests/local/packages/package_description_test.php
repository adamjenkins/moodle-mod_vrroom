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

use mod_vrroom\local\scene\environment_registry;

/**
 * The size of a package's description (package.json, its texts, the stored manifest): refused when it is too large, and a
 * stored one that is too large leaves every other room working.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
final class package_description_test extends \advanced_testcase {
    /** @var int What reading one room, or one line of a list, may need at most, in bytes. */
    private const ENOUGH = 48 * 1024 * 1024;

    /**
     * The café as a package, with one entry replaced or added.
     *
     * @param string $entry The entry's name.
     * @param callable|null $change Gets the entry's text ('' when there is none), gives the new one.
     * @return string The .vrpack file.
     */
    private function cafe(string $entry = '', ?callable $change = null): string {
        $out = make_request_directory() . '/cafe-bar.vrpack';
        $result = room_exporter::export('vrroom', 'cafe-bar', $out);
        $this->assertTrue($result['ok'], $result['message']);
        if ($change) {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($out));
            $text = $change((string)$zip->getFromName($entry));
            $zip->addFromString($entry, $text);
            // Stored as it is: how far an entry is packed is another check.
            $zip->setCompressionName($entry, \ZipArchive::CM_STORE);
            $zip->close();
        }
        return $out;
    }

    /**
     * A stored manifest of about so many bytes, with a room in it.
     *
     * @param int $bytes How large.
     * @return string JSON
     */
    private static function manifest(int $bytes): string {
        $room = environment_registry::raw_pack_room('vrroom', 'cafe-bar')['raw'];
        return '{"package":{"title":"title","review":[' . implode(',', array_fill(0, intdiv($bytes, 8), '{"a":1}'))
            . ']},"room":' . json_encode($room) . ',"texts":{"en":{"title":"Large"}}}';
    }

    /**
     * Keep a package row as an earlier version could have stored it.
     *
     * @param int $vrroomid The activity, or 0.
     * @param int $bytes The size of its manifest.
     * @param string $kind room or exhibit
     * @return int The row's id.
     */
    private function stored(int $vrroomid, int $bytes, string $kind = 'room'): int {
        global $DB;
        return (int)$DB->insert_record('vrroom_packages', (object)['vrroomid' => $vrroomid, 'userid' => 0, 'kind' => $kind,
            'packageid' => 'large-room', 'version' => '1.0.0', 'title' => 'Large', 'sha256' => str_repeat('0', 64),
            'manifest' => self::manifest($bytes), 'timecreated' => time()]);
    }

    /**
     * The memory a piece of work needs at its peak.
     *
     * @param callable $work The work.
     * @return array [bytes, what the work returned]
     */
    private static function peak(callable $work): array {
        environment_registry::reset_caches();
        gc_collect_cycles();
        memory_reset_peak_usage();
        $before = memory_get_usage();
        $result = $work();
        return [memory_get_peak_usage() - $before, $result];
    }

    /**
     * A description over the limit is refused when it is uploaded, wherever its size is; one far larger than any room of
     * ours is not.
     */
    public function test_too_large_is_refused_at_upload(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $review = fn(int $bytes) => function (string $json) use ($bytes): string {
            $package = json_decode($json, true);
            $package['review'] = ['note' => str_repeat('a word ', intdiv($bytes, 7))];
            return json_encode($package);
        };
        $read = fn(string $zip) => package_reader::read($zip, make_request_directory());
        $large = $read($this->cafe('package.json', $review(2 * 1024 * 1024)));
        $this->assertFalse($large['ok'], 'package.json of 2 MB');
        $this->assertSame('package.json', $large['errors'][0]['file']);

        $texts = fn(string $json) => json_encode((json_decode($json, true) ?: [])
            + ['long' => str_repeat('a word ', 300000)]);
        $large = $read($this->cafe('lang/en.json', $texts));
        $this->assertFalse($large['ok'], 'a language of 2 MB');
        $this->assertSame('lang/en.json', $large['errors'][0]['file']);

        // Each file within the limit, all together over it.
        $zip = $this->cafe('package.json', $review(300 * 1024));
        $this->assertTrue($read($zip)['ok'], 'a description of 300 KB');
        $archive = new \ZipArchive();
        $archive->open($zip);
        foreach (['de', 'fr'] as $lang) {
            $archive->addFromString("lang/{$lang}.json", json_encode(['long' => str_repeat('a word ', 30000)]));
            $archive->setCompressionName("lang/{$lang}.json", \ZipArchive::CM_STORE);
        }
        $archive->close();
        $this->assertFalse($read($zip)['ok'], 'files of 300, 210 and 210 KB');
        $result = package_store::upload($zip, 0, 2);
        $this->assertFalse($result['ok']);
        $this->assertSame([], package_store::list(0));
    }

    /**
     * What a visitor's page asks for, one room, needs neither the time nor the memory for other packages: not for one that
     * is too large, and not for one that is within the limit.
     */
    public function test_one_room_reads_one_description(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $mine = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $upload = package_store::upload($this->cafe(), (int)$mine->id, 2);
        $this->assertTrue($upload['ok']);
        $this->stored((int)$other->id, 4 * 1024 * 1024);
        foreach (['vrroom', environment_registry::PACKAGE_PREFIX . $upload['id']] as $pack) {
            [$bytes, $def] = self::peak(fn() => environment_registry::get_pack_room($pack, 'cafe-bar', (int)$mine->id));
            $this->assertNotNull($def, $pack);
            $this->assertLessThan(self::ENOUGH, $bytes, "{$pack} beside a package that is too large");
        }
        // Several within the limit.
        for ($i = 0; $i < 6; $i++) {
            $this->stored((int)$other->id, 400 * 1024);
        }
        [$bytes, $def] = self::peak(fn() => environment_registry::get_pack_room('vrroom', 'cafe-bar', (int)$mine->id));
        $this->assertNotNull($def);
        $this->assertLessThan(16 * 1024 * 1024, $bytes, 'a built-in room beside other packages');
        // The room lists of an activity hold its own and the library's rooms, never another activity's.
        [$bytes, $all] = self::peak(fn() => environment_registry::get_choices(null, true, (int)$mine->id));
        $this->assertLessThan(self::ENOUGH, $bytes, 'the list of rooms');
        $this->assertSame(
            [environment_registry::PACKAGE_PREFIX . $upload['id'] . '/cafe-bar'],
            array_keys($all[get_string('envgroup_own', 'mod_vrroom')])
        );
    }

    /**
     * An activity whose own stored package is too large shows its room as missing; nothing else of it is touched.
     */
    public function test_room_of_a_too_large_package_is_missing(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $id = $this->stored((int)$vrroom->id, 4 * 1024 * 1024);
        $pack = environment_registry::PACKAGE_PREFIX . $id;
        [$bytes, $def] = self::peak(fn() => environment_registry::get_pack_room($pack, 'large-room', (int)$vrroom->id));
        $this->assertLessThan(self::ENOUGH, $bytes);
        $this->assertNull($def);
        // It still belongs to its activity, and the daily clean-up leaves alone what it cannot read.
        $this->assertTrue(environment_registry::pack_owned($pack, (int)$vrroom->id));
        $this->assertFalse(environment_registry::pack_owned($pack, (int)$vrroom->id + 1));
        [$bytes, $unused] = self::peak(fn() => \mod_vrroom\local\unused_files::mark(
            (int)$vrroom->id,
            \context_module::instance($vrroom->cmid)
        ));
        $this->assertLessThan(self::ENOUGH, $bytes, 'the daily clean-up');
        $this->assertSame([], $unused);
    }

    /**
     * A package stored by version 0.2.8 with the names of very many parts (1 MB) is still read: its room opens, the library
     * lists it, its licence can be changed, and the activity can be copied.
     */
    public function test_stored_with_many_names_is_still_read(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $names = array_map(fn($i) => "Part number {$i} of the building", range(1, 32000));
        $old = function (int $id) use ($DB, $names): void {
            $manifest = json_decode($DB->get_field('vrroom_packages', 'manifest', ['id' => $id]), true);
            foreach ($manifest['stats'] as $model => $stats) {
                $manifest['stats'][$model] = $stats + ['nodenames' => $names, 'clipnames' => []];
                break;
            }
            $json = json_encode($manifest);
            $this->assertGreaterThan(1024 * 1024, strlen($json));
            $DB->set_field('vrroom_packages', 'manifest', $json, ['id' => $id]);
        };
        $id = package_store::upload($this->cafe(), (int)$vrroom->id, 2)['id'];
        $old($id);
        $pack = environment_registry::PACKAGE_PREFIX . $id;
        [$bytes, $def] = self::peak(fn() => environment_registry::get_pack_room($pack, 'cafe-bar', (int)$vrroom->id));
        $this->assertNotNull($def, 'its room');
        $this->assertLessThan(self::ENOUGH, $bytes);
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $this->assertSame(1, $DB->count_records('vrroom_packages', ['vrroomid' => $newcm->instance]), 'a copy of the activity');

        $library = package_store::upload($this->cafe(), 0, 2)['id'];
        $old($library);
        $this->assertEquals(1, package_store::list(0)[$library]->readable ?? array_values(package_store::list(0))[0]->readable);
        package_store::set_licence($library, licences::FROM_PACKAGE);
        $this->assertNotNull(package_store::decode($DB->get_field('vrroom_packages', 'manifest', ['id' => $library])));
    }

    /**
     * A model with a fault only this version looks for is refused in an upload, not in a course that is restored.
     */
    public function test_restored_package_keeps_a_model_with_an_old_fault(): void {
        $this->resetAfterTest();
        $zip = $this->cafe('room.glb', function (string $glb): string {
            $length = unpack('V', $glb, 12)[1];
            $json = json_decode(substr($glb, 20, $length), true);
            $json['accessors'][] = ['bufferView' => 0, 'componentType' => 5126, 'type' => 'VEC3', 'count' => 1000000000];
            $text = json_encode($json);
            $text .= str_repeat(' ', (4 - strlen($text) % 4) % 4);
            $rest = substr($glb, 20 + $length);
            return 'glTF' . pack('VV', 2, 20 + strlen($text) + strlen($rest)) . pack('V', strlen($text)) . 'JSON' . $text . $rest;
        });
        $this->assertFalse(package_reader::read($zip, make_request_directory())['ok']);
        $read = package_reader::read($zip, make_request_directory(), true);
        $this->assertTrue($read['ok'], json_encode($read['errors']));
    }

    /**
     * A package is unpacked on a site whose temporary directory is small, when it fits.
     */
    public function test_small_temporary_directory_is_enough(): void {
        $this->resetAfterTest();
        $zip = $this->cafe();
        package_limits::phpunit_set_free_space(64 * 1024 * 1024);
        $read = package_reader::read($zip, make_request_directory());
        package_limits::phpunit_set_free_space(null);
        $this->assertTrue($read['ok'], json_encode($read['errors']));
    }

    /**
     * The library lists a package it cannot read, marked as such, and reads the others; such a package is not copied into
     * an activity and its licence is not changed, and it can be removed.
     */
    public function test_library_marks_what_it_cannot_read(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $large = $this->stored(0, 4 * 1024 * 1024);
        $exhibit = $this->stored(0, 4 * 1024 * 1024, 'exhibit');
        $good = package_store::upload($this->cafe(), 0, 2)['id'];
        [$bytes, $labels] = self::peak(function (): array {
            $labels = [];
            foreach (package_store::list(0) as $row) {
                $labels[(int)$row->id] = [package_store::licence_label($row), (bool)($row->readable ?? true)];
            }
            return $labels;
        });
        $this->assertLessThan(self::ENOUGH, $bytes, 'the library');
        $this->assertSame([false, false, true], [$labels[$large][1], $labels[$exhibit][1], $labels[$good][1]]);
        $this->assertSame([], package_store::exhibits(0));
        $before = $DB->get_field('vrroom_packages', 'manifest', ['id' => $large]);
        try {
            package_store::set_licence($large, licences::FROM_PACKAGE);
            $this->fail('its licence was changed');
        } catch (\moodle_exception $e) {
            $this->assertSame('packageunreadable', $e->errorcode);
        }
        $this->assertSame($before, $DB->get_field('vrroom_packages', 'manifest', ['id' => $large]));
        $this->assertSame(0, environment_registry::library_package(environment_registry::PACKAGE_PREFIX . $large
            . '/large-room'));
        package_store::delete($large);
        $this->assertFalse($DB->record_exists('vrroom_packages', ['id' => $large]));
    }

    /**
     * A backup that carries a description over what can be read at all: the package is left out, with a line in the log; the
     * activity is restored. One that is only over the limit of an upload comes in.
     */
    public function test_too_large_is_left_out_at_restore(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $id = package_store::upload($this->cafe(), (int)$vrroom->id, 2)['id'];
        $manifest = json_decode($DB->get_field('vrroom_packages', 'manifest', ['id' => $id]), true);
        $manifest['package']['review'] = ['note' => str_repeat('a word ', 150000)];
        $DB->set_field('vrroom_packages', 'manifest', json_encode($manifest), ['id' => $id]);
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $this->assertSame(1, $DB->count_records('vrroom_packages', ['vrroomid' => $newcm->instance]), '1 MB');
        $manifest['package']['review'] = ['note' => str_repeat('a word ', 450000)];
        $DB->set_field('vrroom_packages', 'manifest', json_encode($manifest), ['id' => $id]);
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $this->assertTrue($DB->record_exists('vrroom', ['id' => $newcm->instance]));
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $newcm->instance]));
    }
}
