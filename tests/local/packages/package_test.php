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
 * Room packages (.vrpack): reading and refusing them, keeping them, and the rooms they add.
 *
 * The valid package is the built-in café exported by room_exporter; each broken one is that package changed in one way.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(package_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(glb_inspector::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(room_exporter::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_form::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\privacy\provider::class)]
final class package_test extends \advanced_testcase {
    /**
     * The café, exported as a package into a temporary directory.
     *
     * @return string The .vrpack file.
     */
    private function cafe(): string {
        $out = make_request_directory() . '/cafe-bar.vrpack';
        $result = room_exporter::export('vrroom', 'cafe-bar', $out);
        $this->assertTrue($result['ok'], $result['message']);
        return $out;
    }

    /**
     * A copy of the café package with one change.
     *
     * @param callable $change Gets the open \ZipArchive.
     * @return string The changed .vrpack file.
     */
    private function broken(callable $change): string {
        $copy = make_request_directory() . '/broken.vrpack';
        copy($this->cafe(), $copy);
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($copy));
        $change($zip);
        $zip->close();
        return $copy;
    }

    /**
     * The refusal messages of a package, one string.
     *
     * @param string $zip The package.
     * @return string Every error as "file [key]: message", one per line.
     */
    private function refusal(string $zip): string {
        $read = package_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        return implode("\n", array_map(fn($e) => "{$e['file']} [{$e['key']}]: {$e['message']}", $read['errors']));
    }

    /**
     * The package kept as uploaded: the library's and an activity's copy give back the same bytes (the hash kept with
     * the package), under its id and version; the download address names the row.
     */
    public function test_original_and_download_url(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $zip = $this->cafe();
        $libraryid = package_store::upload($zip, 0, 2)['id'];
        $copyid = package_store::copy_to_activity($libraryid, (int)$vrroom->id);
        foreach ([$libraryid, $copyid] as $id) {
            $row = package_store::get($id);
            $file = package_store::original($row);
            $this->assertNotNull($file);
            $this->assertSame(hash_file('sha256', $zip), hash('sha256', $file->get_content()));
            $this->assertSame($row->sha256, hash('sha256', $file->get_content()));
            $this->assertSame("{$row->packageid}-{$row->version}.vrpack", $file->get_filename());
            $url = package_store::download_url($row)->out_as_local_url(false);
            $this->assertSame('/mod/vrroom/packagedownload.php?id=' . $id, $url);
        }
    }

    /**
     * A small GLB whose JSON is the given array.
     *
     * @param array $gltf The JSON.
     * @return string The bytes.
     */
    private static function glb(array $gltf): string {
        $json = json_encode($gltf);
        $json .= str_repeat(' ', (4 - strlen($json) % 4) % 4);
        return pack('a4VV', 'glTF', 2, 20 + strlen($json)) . pack('VV', strlen($json), 0x4E4F534A) . $json;
    }

    public function test_exported_room_reads(): void {
        $this->resetAfterTest();
        $read = package_reader::read($this->cafe(), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('cafe-bar', $read['package']['id']);
        $this->assertNotEmpty($read['room']['anchors']);
        $this->assertGreaterThan(0, $read['stats']['room.glb']['triangles']);
    }

    /**
     * A copy of the café package under another licence, with the given LICENSE text.
     *
     * @param string $licence package.json's licence.
     * @param string $text The LICENSE file.
     * @return string The .vrpack file.
     */
    private function licensed(string $licence, string $text): string {
        return $this->broken(function (\ZipArchive $z) use ($licence, $text): void {
            $package = json_decode($z->getFromName('package.json'), true);
            $package['licence'] = $licence;
            $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
            $z->addFromString('LICENSE', $text);
        });
    }

    /**
     * A maker may keep every right to an uploaded room (owner, 2026-12-02): the package is read with a short LICENSE
     * statement, kept in an activity, the site library and a duplicate of the activity, and wherever its credit is
     * shown (the viewer's credits, the room editor, the room picker, the library and the activity's package list) it
     * says "All rights reserved".
     */
    public function test_all_rights_reserved_package(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $closed = $this->licensed('All-rights-reserved', "The courtyard\n\nAll rights reserved.\n");
        $read = package_reader::read($closed, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('All-rights-reserved', $read['room']['licence']);

        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $libraryid = package_store::upload($closed, 0, 2)['id'];
        $this->assertSame('All rights reserved', package_store::licence_label(package_store::list(0)[0]));
        $copy = package_store::copy_to_activity($libraryid, (int)$vrroom->id);
        $this->assertSame('All-rights-reserved', package_store::licence(package_store::get($copy)));
        $key = environment_registry::PACKAGE_PREFIX . $copy . '/cafe-bar';
        $def = environment_registry::get($key);
        $this->assertNotNull($def);
        $this->assertSame('All-rights-reserved', $def['licence']);
        $line = environment_registry::credit_line($def);
        $this->assertStringEndsWith('. All rights reserved.', $line);
        $this->assertStringStartsWith(rtrim($def['credit'], '.'), $line);
        $scene = ['environment' => ['type' => 'pack', 'pack' => environment_registry::PACKAGE_PREFIX . $copy,
            'room' => 'cafe-bar']];
        $this->assertSame([$line], environment_registry::describe_scenes([$scene])['credits']);
        $map = \mod_vrroom\form\environment_preview::build_map(['x' => [$key => 'Café']]);
        $this->assertSame(get_string('envpreviewcredit', 'mod_vrroom', $line), $map[$key]['credit']);

        // A duplicate (backup and restore) keeps the package and its licence.
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $restored = package_store::list((int)$newcm->instance);
        $this->assertCount(1, $restored);
        $this->assertSame('All-rights-reserved', package_store::licence($restored[0]));

        // An open package's label is its licence id, and its credit has no notice.
        $open = package_store::get(package_store::upload($this->cafe(), 0, 2)['id']);
        $this->assertSame('CC0-1.0', package_store::licence_label($open));
        $opendef = environment_registry::get(environment_registry::PACKAGE_PREFIX . $open->id . '/cafe-bar');
        $this->assertSame($opendef['credit'], environment_registry::credit_line($opendef));

        $this->assertSame('CC0-1.0', package_store::licence($open));
        $this->assertStringContainsString('https://creativecommons.org/publicdomain/zero/1.0/',
            package_store::licence_html($open));
    }

    /**
     * A package's licence is its maker's statement, not one of a list (owner, 2026-12-02: "respect the freedoms of
     * people who are running the software"): an id VR room does not know, or the maker's own words, is accepted, kept
     * as written and shown as written (escaped); only an empty, over-long, control-character or markup value is
     * refused.
     */
    public function test_any_licence_the_maker_states(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        foreach (['CC-BY-NC-4.0', 'GPL-3.0-or-later', 'Free for schools & colleges, © 2026 Ana Silva'] as $licence) {
            $zip = $this->licensed($licence, "The terms.\n");
            $read = package_reader::read($zip, make_request_directory());
            $this->assertTrue($read['ok'], $licence . ': ' . json_encode($read['errors']));
            $this->assertSame($licence, $read['room']['licence']);
            $row = package_store::get(package_store::upload($zip, 0, 2)['id']);
            $this->assertSame($licence, package_store::licence_label($row));
            $this->assertSame(s($licence), package_store::licence_html($row));
            $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
            $this->assertSame($licence, $def['licence']);
            $this->assertSame(
                get_string('creditlicence', 'mod_vrroom', (object)['credit' => rtrim($def['credit'], '.'), 'licence' => $licence]),
                environment_registry::credit_line($def)
            );
        }
        foreach ([' CC-BY-4.0', str_repeat('x', 101), "CC\x07BY", '<b>mine</b>', 5, ['CC0-1.0']] as $bad) {
            $this->assertStringContainsString(
                'package.json [licence]: must be the package\'s licence as you choose it',
                $this->refusal($this->licensed($bad, "The terms.\n"))
            );
        }
        $this->assertTrue(environment_registry::valid_package_licence(str_repeat('é', 100)));
        // A stated licence still needs its terms in LICENSE.
        $nofile = $this->broken(fn($z) => $z->deleteName('LICENSE'));
        $this->assertStringContainsString('LICENSE []: is missing', $this->refusal($nofile));
    }

    /**
     * A maker may state no licence yet (owner, 2026-12-02: "even if the user just says, I don't feel like setting a
     * license right now, that's allowed"): no licence key, null or '' is accepted, with or without a LICENSE file; the
     * package works as any other and shows "No licence stated", never a licence filled in.
     */
    public function test_no_licence_stated(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        foreach (['missing', 'null', 'empty'] as $how) {
            foreach ([true, false] as $withfile) {
                $zip = $this->broken(function (\ZipArchive $z) use ($how, $withfile): void {
                    $package = json_decode($z->getFromName('package.json'), true);
                    unset($package['licence']);
                    if ($how !== 'missing') {
                        $package['licence'] = $how === 'null' ? null : '';
                    }
                    $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
                    if (!$withfile) {
                        $z->deleteName('LICENSE');
                    }
                });
                $label = "{$how}, " . ($withfile ? 'with' : 'without') . ' LICENSE';
                $read = package_reader::read($zip, make_request_directory());
                $this->assertTrue($read['ok'], $label . ': ' . json_encode($read['errors']));
                $this->assertSame('', $read['room']['licence'], $label);
                $libraryid = package_store::upload($zip, 0, 2)['id'];
                $row = package_store::get($libraryid);
                $this->assertSame('No licence stated', package_store::licence_label($row), $label);
                $this->assertSame('No licence stated', package_store::licence_html($row), $label);
                $copy = package_store::copy_to_activity($libraryid, (int)$vrroom->id);
                $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $copy . '/cafe-bar');
                $this->assertNotNull($def, $label);
                $this->assertSame('', $def['licence'], $label);
                $this->assertSame(rtrim($def['credit'], '.') . '. No licence stated.', environment_registry::credit_line($def),
                    $label);
            }
        }
        $this->assertSame('No licence stated.', room_exporter::licence_notice(''));
    }

    /**
     * The command-line export keeps a room's licence as it is (any other licence was written as CC-BY-4.0 before):
     * all rights reserved stays so, a licence VR room knows gets its address, any other is named as written.
     */
    public function test_export_keeps_the_licence(): void {
        $this->assertStringStartsWith('All rights reserved', room_exporter::licence_notice('All-rights-reserved'));
        $this->assertSame(
            'Licensed under CC-BY-SA-4.0: https://creativecommons.org/licenses/by-sa/4.0/',
            room_exporter::licence_notice('CC-BY-SA-4.0')
        );
        $this->assertSame('Licensed under MIT.', room_exporter::licence_notice('MIT'));
    }

    public function test_external_uri_refused(): void {
        $zip = $this->broken(fn($z) => $z->addFromString('room.glb', self::glb(['asset' => ['version' => '2.0'],
            'buffers' => [['uri' => 'https://example.invalid/room.bin', 'byteLength' => 4]]])));
        $this->assertStringContainsString('room.glb', $this->refusal($zip));
        $refusal = $this->refusal($zip);
        $this->assertStringContainsString('keeps part of the model outside the file (an external file or address)', $refusal);
        $this->assertStringContainsString('In the file: buffers[0]', $refusal);
    }

    public function test_path_traversal_refused(): void {
        $zip = $this->broken(fn($z) => $z->addFromString('../../config.json', '{}'));
        $this->assertStringContainsString('has a name a package may not use', $this->refusal($zip));
    }

    /**
     * A refused entry name from the file is escaped in the refusal the upload forms print as HTML.
     */
    public function test_refusal_text_is_escaped(): void {
        $zip = $this->broken(fn($z) => $z->addFromString('Theo &amp; <b>.json', '{}'));
        $read = package_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        $html = package_form::describe($read['errors']);
        $this->assertStringContainsString('Theo &amp;amp; &lt;b&gt;.json', $html);
        $this->assertStringNotContainsString('<b>', $html);
        $this->assertStringContainsString('<br>• ', $html);
    }

    public function test_oversized_texture_refused(): void {
        // Only the header is read: a PNG that says 8192 × 8192.
        $png = "\x89PNG\r\n\x1a\n" . pack('N', 13) . 'IHDR' . pack('NN', 8192, 8192) . "\x08\x06\x00\x00\x00" . 'crc!';
        $zip = $this->broken(fn($z) => $z->addFromString('media/poster.png', $png));
        $this->assertStringContainsString('8192 × 8192 pixels', $this->refusal($zip));
    }

    public function test_html_in_text_refused(): void {
        $zip = $this->broken(function ($z) {
            $texts = json_decode($z->getFromName('lang/en.json'), true);
            $texts['title'] = '<script>alert(1)</script>Café';
            $z->addFromString('lang/en.json', json_encode($texts));
        });
        $this->assertStringContainsString('contains HTML', $this->refusal($zip));
    }

    public function test_zip_bomb_refused(): void {
        $zip = $this->broken(fn($z) => $z->addFromString('media/zeros.jpg', str_repeat("\0", 5 * 1024 * 1024)));
        $this->assertStringContainsString('compressed more than', $this->refusal($zip));
    }

    public function test_compressed_glb_refused_with_fix(): void {
        $path = make_request_directory() . '/draco.glb';
        file_put_contents($path, self::glb(['asset' => ['version' => '2.0'],
            'extensionsRequired' => ['KHR_draco_mesh_compression']]));
        $errors = glb_inspector::inspect($path)['errors'];
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('re-export without it', $errors[0]);
    }

    public function test_store_library_copy_and_room(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/course/lib.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);

        $result = package_store::upload($this->cafe(), 0, 2);
        $this->assertTrue($result['ok']);
        $libraryid = $result['id'];
        $key = environment_registry::PACKAGE_PREFIX . $libraryid . '/cafe-bar';
        $this->assertSame($libraryid, environment_registry::library_package($key));
        $def = environment_registry::get($key);
        $this->assertNotNull($def);
        $this->assertNotEmpty($def['anchors']);
        $this->assertStringContainsString('/mod/vrroom/packagefile.php/' . $libraryid . '/', $def['url']);

        // The activity pins its own copy; asking again gives the same copy.
        $copy = package_store::copy_to_activity($libraryid, (int)$vrroom->id);
        $this->assertNotSame($libraryid, $copy);
        $this->assertSame($copy, package_store::copy_to_activity($libraryid, (int)$vrroom->id));
        $row = package_store::get($copy);
        $this->assertNotNull(package_store::file($row, 'room.glb'));
        $this->assertNull(package_store::file($row, '../room.glb'));
        $this->assertSame(0, environment_registry::library_package(environment_registry::PACKAGE_PREFIX . $copy . '/cafe-bar'));

        // The activity's room uses its copy (as the settings form and the editor leave it).
        $env = ['type' => 'pack', 'pack' => environment_registry::PACKAGE_PREFIX . $copy, 'room' => 'cafe-bar'];
        $scenes = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id]);
        $this->assertNotEmpty($scenes);
        foreach ($scenes as $row) {
            $scene = json_decode($row->scenejson, true);
            $scene['environment'] = $env;
            $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        }
        $config = json_decode((string)$DB->get_field('vrroom', 'templateconfig', ['id' => $vrroom->id]), true) ?: [];
        $config['environment'] = $env['pack'] . '/cafe-bar';
        $DB->set_field('vrroom', 'templateconfig', json_encode($config), ['id' => $vrroom->id]);

        // Duplicating the activity (backup and restore) carries its copy, checked again, to the new activity, and the
        // new activity's rooms and template point at the new copy (pkg<old> -> pkg<new>).
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $restored = package_store::list((int)$newcm->instance);
        $this->assertCount(1, $restored);
        $newid = (int)$restored[0]->id;
        $this->assertNotSame($copy, $newid);
        $this->assertNotNull(package_store::file(package_store::get($newid), 'room.glb'));
        $newkey = environment_registry::PACKAGE_PREFIX . $newid;
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $newcm->instance]) as $row) {
            $this->assertSame($newkey, json_decode($row->scenejson, true)['environment']['pack']);
        }
        $newconfig = json_decode((string)$DB->get_field('vrroom', 'templateconfig', ['id' => $newcm->instance]), true);
        $this->assertSame($newkey . '/cafe-bar', $newconfig['environment']);
        $this->assertNotNull(environment_registry::get($newkey . '/cafe-bar'));

        // Removing the library's package leaves the activity's copy.
        package_store::delete($libraryid);
        $this->assertNull(environment_registry::get($key));
        $this->assertNotNull(environment_registry::get(environment_registry::PACKAGE_PREFIX . $copy . '/cafe-bar'));

        // Deleting the activity deletes its packages.
        \core_courseformat\formatactions::cm($course->id)->delete((int)$vrroom->cmid);
        $this->assertFalse($GLOBALS['DB']->record_exists('vrroom_packages', ['id' => $copy]));
    }

    public function test_privacy_library_uploader(): void {
        global $DB;
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        $id = package_store::upload($this->cafe(), 0, (int)$user->id)['id'];
        $contexts = \mod_vrroom\privacy\provider::get_contexts_for_userid((int)$user->id)->get_contextids();
        $this->assertContains((int)\context_system::instance()->id, array_map('intval', $contexts));
        $userlist = new \core_privacy\local\request\userlist(\context_system::instance(), 'mod_vrroom');
        \mod_vrroom\privacy\provider::get_users_in_context($userlist);
        $this->assertContains((int)$user->id, array_map('intval', $userlist->get_userids()));

        // Deleting the user's data keeps the room and forgets who uploaded it.
        $approved = new \core_privacy\local\request\approved_contextlist($user, 'mod_vrroom', [\context_system::instance()->id]);
        \mod_vrroom\privacy\provider::delete_data_for_user($approved);
        $this->assertSame('0', (string)$DB->get_field('vrroom_packages', 'userid', ['id' => $id]));
    }

    public function test_refused_upload_keeps_nothing(): void {
        global $DB;
        $this->resetAfterTest();
        $zip = $this->broken(fn($z) => $z->addFromString('../../config.json', '{}'));
        $result = package_store::upload($zip, 0, 2);
        $this->assertFalse($result['ok']);
        $this->assertSame(0, $DB->count_records('vrroom_packages'));
    }
}
