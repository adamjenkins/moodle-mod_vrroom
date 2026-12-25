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
#[\PHPUnit\Framework\Attributes\CoversClass(image_header::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(room_exporter::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_form::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(licences::class)]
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
     * @param mixed $licence package.json's licence (any JSON value, to test refusals).
     * @param string $text The LICENSE file.
     * @return string The .vrpack file.
     */
    private function licensed(mixed $licence, string $text): string {
        return $this->broken(function (\ZipArchive $z) use ($licence, $text): void {
            $package = json_decode($z->getFromName('package.json'), true);
            $package['licence'] = $licence;
            $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
            $z->addFromString('LICENSE', $text);
        });
    }

    /**
     * Moodle's name for a site licence.
     *
     * @param string $shortname The licence.
     * @return string
     */
    private static function licence_name(string $shortname): string {
        global $CFG;
        require_once($CFG->libdir . '/licenselib.php');
        return \license_manager::get_licenses()[$shortname]->fullname;
    }

    /**
     * A copy of the café package without a licence: no key, null or '', with or without a LICENSE file.
     *
     * @param string $how missing, null or empty
     * @param bool $withfile Whether LICENSE stays.
     * @return string The .vrpack file.
     */
    private function unlicensed(string $how, bool $withfile): string {
        return $this->broken(function (\ZipArchive $z) use ($how, $withfile): void {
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
    }

    /**
     * A package's licence is a Moodle licence (2026-12-02: Moodle has licences of its own, and a plugin uses them),
     * chosen at upload "as the package states" by default: All-rights-reserved
     * is held as core's allrightsreserved, CC0-1.0 as public, CC-BY-NC-4.0 as cc-nc-4.0; it is kept on the package's
     * files and its manifest, carried by a library copy and by a duplicate (backup and restore), and shown by Moodle's
     * name in the viewer's credits, the room editor, the room picker and the room library (linked to its page).
     */
    public function test_licence_is_a_moodle_licence(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $expected = ['All-rights-reserved' => 'allrightsreserved', 'CC0-1.0' => 'public', 'CC-BY-NC-4.0' => 'cc-nc-4.0',
            'cc-by-sa-4.0' => 'cc-sa-4.0'];
        foreach ($expected as $stated => $shortname) {
            $read = package_reader::read($this->licensed($stated, "The terms.\n"), make_request_directory());
            $this->assertTrue($read['ok'], $stated . ': ' . json_encode($read['errors']));
            $libraryid = package_store::upload($this->licensed($stated, "The terms.\n"), 0, 2)['id'];
            $library = package_store::get($libraryid);
            $this->assertSame($stated, package_store::licence($library));
            $this->assertSame($shortname, package_store::site_licence($library));
            $this->assertSame($shortname, package_store::original($library)->get_license());
            $this->assertSame(self::licence_name($shortname), package_store::licence_label($library));
            $this->assertStringContainsString('<a href=', package_store::licence_html($library));

            $copy = package_store::copy_to_activity($libraryid, (int)$vrroom->id);
            $this->assertSame($shortname, package_store::site_licence(package_store::get($copy)));
            $key = environment_registry::PACKAGE_PREFIX . $copy . '/cafe-bar';
            $def = environment_registry::get($key);
            $this->assertSame($shortname, $def['sitelicence']);
            $line = environment_registry::credit_line($def);
            $this->assertSame(get_string('creditlicence', 'mod_vrroom', (object)['credit' => rtrim($def['credit'], '.'),
                'licence' => self::licence_name($shortname)]), $line);
            $scene = ['environment' => ['type' => 'pack', 'pack' => environment_registry::PACKAGE_PREFIX . $copy,
                'room' => 'cafe-bar']];
            $this->assertSame([$line], environment_registry::describe_scenes([$scene])['credits']);
            $map = \mod_vrroom\form\environment_preview::build_map(['x' => [$key => 'Café']]);
            $this->assertSame(get_string('envpreviewcredit', 'mod_vrroom', $line), $map[$key]['credit']);
        }

        // A duplicate of the activity (backup and restore) keeps each package's site licence and the maker's statement.
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $restored = package_store::list((int)$newcm->instance);
        $this->assertCount(count($expected), $restored);
        foreach ($restored as $row) {
            $this->assertSame($expected[package_store::licence($row)], package_store::site_licence($row));
            $this->assertSame($expected[package_store::licence($row)], package_store::original(package_store::get($row->id))
                ->get_license());
        }

        // A pack room shows its own credit line, which names its licence already.
        $builtin = environment_registry::get('vrroom/cafe-bar');
        $this->assertNull($builtin['sitelicence']);
        $this->assertSame($builtin['credit'], environment_registry::credit_line($builtin));
    }

    /**
     * A stored package's licence can be changed afterwards (it could only be chosen at upload): the manifest and every
     * file of the package take the new licence, the maker's statement stays, "as the package states" goes back to it,
     * and a short name the site does not have is refused.
     */
    public function test_licence_changed_after_upload(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $libraryid = package_store::upload($this->licensed('CC0-1.0', "The terms.\n"), 0, 2)['id'];
        $ownid = package_store::upload($this->licensed('CC0-1.0', "The terms.\n"), (int)$vrroom->id, 2)['id'];
        foreach ([$libraryid, $ownid] as $id) {
            $this->assertSame('public', package_store::site_licence(package_store::get($id)));

            $this->assertSame('cc-4.0', package_store::set_licence($id, 'cc-4.0'));
            $row = package_store::get($id);
            $this->assertSame('cc-4.0', package_store::site_licence($row));
            $this->assertSame('CC0-1.0', package_store::licence($row), 'the maker\'s statement stays');
            [$place, $area] = package_store::place((int)$row->vrroomid);
            $files = get_file_storage()->get_area_files($place->id, 'mod_vrroom', $area, $id, 'id', false);
            $this->assertNotEmpty($files);
            foreach ($files as $file) {
                $this->assertSame('cc-4.0', $file->get_license(), $file->get_filepath() . $file->get_filename());
            }

            $this->assertSame('public', package_store::set_licence($id, licences::FROM_PACKAGE));
            $this->assertSame('public', package_store::original(package_store::get($id))->get_license());
        }
        try {
            package_store::set_licence($libraryid, 'no-such-licence');
            $this->fail('An unknown licence was accepted.');
        } catch (\invalid_parameter_exception $e) {
            $this->assertSame('public', package_store::site_licence(package_store::get($libraryid)));
        }
    }

    /**
     * Nothing is refused over a licence and the maker's statement is never changed (2026-12-02: the maker chooses the
     * licence, and may state none): a statement the site has no licence for is held under the site default and
     * shown beside it, as written; none (no key, null, '', with or without LICENSE) is the site default, "Licence not
     * specified". Only a value that is not plain text (control characters, markup, too long, not a string) is refused.
     */
    public function test_any_licence_or_none(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $unknown = self::licence_name('unknown');
        foreach (['GPL-3.0-or-later', 'Free for schools & colleges, © 2026 Ana Silva'] as $stated) {
            $row = package_store::get(package_store::upload($this->licensed($stated, "The terms.\n"), 0, 2)['id']);
            $this->assertSame($stated, package_store::licence($row));
            $this->assertSame('unknown', package_store::site_licence($row));
            $label = get_string('licencestated', 'mod_vrroom', (object)['licence' => $unknown, 'stated' => $stated]);
            $this->assertSame($label, package_store::licence_label($row));
            $this->assertStringContainsString(s($stated), package_store::licence_html($row));
            $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
            $this->assertSame($stated, $def['licence']);
            $this->assertStringEndsWith('Licence: ' . $label, environment_registry::credit_line($def));
        }
        foreach (['missing', 'null', 'empty'] as $how) {
            foreach ([true, false] as $withfile) {
                $what = "{$how}, " . ($withfile ? 'with' : 'without') . ' LICENSE';
                $zip = $this->unlicensed($how, $withfile);
                $read = package_reader::read($zip, make_request_directory());
                $this->assertTrue($read['ok'], $what . ': ' . json_encode($read['errors']));
                $this->assertSame('', $read['room']['licence'], $what);
                $row = package_store::get(package_store::upload($zip, 0, 2)['id']);
                $this->assertSame('', package_store::licence($row), $what);
                $this->assertSame('unknown', package_store::site_licence($row), $what);
                $this->assertSame($unknown, package_store::licence_label($row), $what);
                $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
                $this->assertNotNull($def, $what);
                $this->assertStringEndsWith('Licence: ' . $unknown, environment_registry::credit_line($def), $what);
            }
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
     * The licence chosen at upload is the one held (an inactive choice falls back to the statement); a licence the
     * site later disables keeps its name, and one gone from the site (a restore elsewhere, a direct delete) falls back
     * to the maker's statement or "Licence not specified", never an error.
     */
    public function test_chosen_disabled_and_deleted_licences(): void {
        global $CFG, $DB;
        require_once($CFG->libdir . '/licenselib.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        $closed = $this->licensed('All-rights-reserved', "All rights reserved.\n");
        $row = package_store::get(package_store::upload($closed, 0, 2, null, 'cc-4.0')['id']);
        $this->assertSame('cc-4.0', package_store::site_licence($row));
        $stated = (object)['licence' => self::licence_name('cc-4.0'), 'stated' => 'All-rights-reserved'];
        $this->assertSame(get_string('licencestated', 'mod_vrroom', $stated), package_store::licence_label($row));
        $this->assertSame(get_string('packagelicencefrompackage', 'mod_vrroom'), licences::choices()['']);

        \license_manager::disable('cc-nc-4.0');
        $nc = package_store::get(package_store::upload($this->licensed('CC-BY-NC-4.0', "x\n"), 0, 2, null, 'cc-nc-4.0')['id']);
        $this->assertSame('cc-nc-4.0', package_store::site_licence($nc), 'a disabled choice still names the statement');
        $this->assertSame(self::licence_name('cc-nc-4.0'), package_store::licence_label($nc));

        \license_manager::save((object)['shortname' => 'mine', 'fullname' => 'Mine', 'source' => 'https://example.org/mine',
            'version' => 2026120200]);
        \license_manager::enable('mine');
        $mine = package_store::get(package_store::upload($this->licensed('Mine 1.0', "x\n"), 0, 2, null, 'mine')['id']);
        $this->assertSame('mine', package_store::site_licence($mine));
        $this->assertSame('Mine (the package says: Mine 1.0)', package_store::licence_label($mine));
        $DB->delete_records('license', ['shortname' => 'mine']);
        \license_manager::reset_license_cache();
        $this->assertSame('Mine 1.0', package_store::licence_label($mine));
        $none = package_store::get(package_store::upload($this->unlicensed('missing', false), 0, 2, null, 'cc-4.0')['id']);
        $manifest = $DB->get_field('vrroom_packages', 'manifest', ['id' => $none->id]);
        $DB->set_field('vrroom_packages', 'manifest', str_replace('"cc-4.0"', '"gone"', $manifest), ['id' => $none->id]);
        $this->assertSame(self::licence_name('unknown'), package_store::licence_label(package_store::get($none->id)));
        $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $mine->id . '/cafe-bar');
        $this->assertStringEndsWith('Licence: Mine 1.0', environment_registry::credit_line($def));
    }

    /**
     * The command-line export carries a room's licence as it is (any other licence was written as CC-BY-4.0 before).
     */
    public function test_export_keeps_the_licence(): void {
        $this->assertStringStartsWith('All rights reserved', room_exporter::licence_notice('All-rights-reserved'));
        $this->assertSame(
            'Licensed under CC-BY-SA-4.0: https://creativecommons.org/licenses/by-sa/4.0/',
            room_exporter::licence_notice('CC-BY-SA-4.0')
        );
        $this->assertSame('Licensed under MIT.', room_exporter::licence_notice('MIT'));
        $this->assertSame('No licence stated.', room_exporter::licence_notice(''));
    }

    /**
     * No limit on what a maker puts in a package (2026-12-02: how large a room is, is the maker's choice): no size, no
     * credits, source, subjects, ages, preview or English
     * required, and any subjects and ages; only plain text is still asked for.
     */
    public function test_no_content_limits(): void {
        $this->resetAfterTest();
        $read = package_reader::read($this->cafe(), make_request_directory());
        $this->assertTrue($read['ok']);
        $this->assertSame('walk.glb', $read['room']['walk'] ?? null, 'the café package has a walk floor');
        $sizes = array_map(fn($file) => (int)filesize($file), $read['files']);
        $source = new package_file_source('cafe-bar', array_merge($sizes, ['room.glb' => 300_000_000, 'walk.glb' => 90_000_000]));
        $this->assertSame([], environment_registry::check_package_room('cafe-bar', $read['room'], $source));

        // The bare minimum: no credits, source, subjects, ages or preview, its texts in Japanese only.
        $bare = $this->broken(function (\ZipArchive $z): void {
            $package = json_decode($z->getFromName('package.json'), true);
            unset($package['credits'], $package['source'], $package['subjects'], $package['ages']);
            $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
            $texts = json_decode($z->getFromName('lang/en.json'), true);
            $texts['title'] = 'カフェ';
            $z->addFromString('lang/ja.json', json_encode($texts, JSON_UNESCAPED_UNICODE));
            $z->deleteName('lang/en.json');
            $z->deleteName('preview.jpg');
        });
        $read = package_reader::read($bare, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('', $read['room']['credit']);
        $this->assertSame('', $read['room']['source']);
        $this->assertArrayNotHasKey('preview', $read['room']);
        $this->assertSame(['ja'], array_keys($read['texts']));
        $this->assertSame('カフェ', package_reader::text($read['texts'], 'title', 'en'));
        $row = package_store::get(package_store::upload($bare, 0, 2)['id']);
        $this->assertSame('カフェ', $row->title);
        $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
        $this->assertNotNull($def);
        $this->assertNull($def['previewurl']);
        $this->assertSame('', $def['credit']);

        // Any subjects, any ages, a source that is not a web address, a PNG preview.
        $own = $this->broken(function (\ZipArchive $z): void {
            $package = json_decode($z->getFromName('package.json'), true);
            $package['subjects'] = ['art', 'music', 'geography'];
            $package['ages'] = [18, 99];
            $package['source'] = 'Kept on my own computer';
            $package['credits'] = array_fill(0, 30, ['name' => str_repeat('Maker ', 40), 'role' => 'model']);
            $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
            $z->addFromString('preview.png', $z->getFromName('preview.jpg'));
            $z->deleteName('preview.jpg');
        });
        $read = package_reader::read($own, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('rooms/cafe-bar/preview.png', $read['room']['preview']);
        $this->assertSame('Kept on my own computer', $read['room']['source']);

        // Markup is still refused: it is shown to teachers.
        $marked = $this->broken(function (\ZipArchive $z): void {
            $package = json_decode($z->getFromName('package.json'), true);
            $package['subjects'] = ['<b>art</b>'];
            $z->addFromString('package.json', json_encode($package, JSON_UNESCAPED_SLASHES));
        });
        $this->assertStringContainsString(
            'package.json [subjects]: must be a list of subjects in plain text',
            $this->refusal($marked)
        );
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

    public function test_large_texture_is_advice(): void {
        // Only the header is read: a PNG that says 8192 × 8192. Allowed, with a word about phones and headsets.
        $png = "\x89PNG\r\n\x1a\n" . pack('N', 13) . 'IHDR' . pack('NN', 8192, 8192) . "\x08\x06\x00\x00\x00" . 'crc!';
        $zip = $this->broken(fn($z) => $z->addFromString('media/poster.png', $png));
        $read = package_reader::read($zip, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertStringContainsString('8192 × 8192 pixels', json_encode($read['warnings'], JSON_UNESCAPED_UNICODE));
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

    /**
     * A zip bomb by overlap (I1): fifty central directory names pointing at one stored entry. Each entry's ratio is 1, so
     * only the sum of the packed sizes (more than the file itself) shows it; nothing is unpacked.
     */
    public function test_overlapping_entries_refused(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/raw_zip.php');
        $zip = make_request_directory() . '/overlap.vrpack';
        raw_zip::overlapping($zip, array_map(fn($n) => "media/copy{$n}.jpg", range(1, 50)));
        $this->assertLessThan(50 * 4096, filesize($zip));
        $work = make_request_directory();
        $read = package_reader::read($zip, $work);
        $this->assertFalse($read['ok']);
        $this->assertStringContainsString('share their packed bytes', $this->refusal($zip));
        $this->assertSame([], array_diff(scandir($work), ['.', '..']));
    }

    /**
     * Two entries of the same name, and an entry whose declared size is not its real one (written byte by byte: ZipArchive
     * makes neither), are refused.
     */
    public function test_duplicate_and_forged_size_refused(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/raw_zip.php');
        $zip = make_request_directory() . '/twice.vrpack';
        raw_zip::write($zip, [['package.json', '{}'], ['package.json', '{}']]);
        $this->assertStringContainsString('is in the package twice', $this->refusal($zip));
        raw_zip::write($zip, [['package.json', '{"a":1}']], [['package.json', 0, 20]]);
        $this->assertStringContainsString('unpacks to a different size', $this->refusal($zip));
    }

    public function test_compressed_glb_refused_with_fix(): void {
        $path = make_request_directory() . '/draco.glb';
        file_put_contents($path, self::glb(['asset' => ['version' => '2.0'],
            'extensionsRequired' => ['KHR_draco_mesh_compression']]));
        $errors = glb_inspector::inspect($path)['errors'];
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('re-export without it', $errors[0]);
    }

    /**
     * The first bytes of a lossless WebP (VP8L) image of a size: its header, as image_header reads it.
     *
     * @param int $width
     * @param int $height
     * @return string
     */
    public static function webp_head(int $width, int $height): string {
        $chunk = "\x2f" . pack('V', ($width - 1) | (($height - 1) << 14)) . str_repeat("\0", 11);
        return 'RIFF' . pack('V', 4 + 8 + strlen($chunk)) . 'WEBP' . 'VP8L' . pack('V', strlen($chunk)) . $chunk;
    }

    public function test_webp_pictures_read(): void {
        // Lossless (VP8L), and lossy (VP8) and extended (VP8X) headers.
        $lossless = ['width' => 300, 'height' => 17, 'mime' => 'image/webp'];
        $this->assertSame($lossless, image_header::size(self::webp_head(300, 17)));
        $vp8 = 'RIFF' . pack('V', 30) . 'WEBP' . 'VP8 ' . pack('V', 18) . "\0\0\0" . "\x9d\x01\x2a" . pack('vv', 640, 480);
        $this->assertSame(['width' => 640, 'height' => 480, 'mime' => 'image/webp'], image_header::size($vp8));
        $vp8x = 'RIFF' . pack('V', 30) . 'WEBP' . 'VP8X' . pack('V', 10) . "\0\0\0\0"
            . substr(pack('V', 4095), 0, 3) . substr(pack('V', 2047), 0, 3);
        $this->assertSame(['width' => 4096, 'height' => 2048, 'mime' => 'image/webp'], image_header::size($vp8x));
        $this->assertNull(image_header::size('RIFF' . pack('V', 30) . 'WEBP' . 'ALPH' . str_repeat("\0", 20)));
        // A real one, where PHP can write WebP.
        if (function_exists('imagewebp')) {
            $image = imagecreatetruecolor(33, 21);
            ob_start();
            imagewebp($image);
            $this->assertSame(['width' => 33, 'height' => 21, 'mime' => 'image/webp'], image_header::size((string)ob_get_clean()));
        }
    }

    public function test_webp_textures_accepted(): void {
        // A model whose picture is WebP and which requires EXT_texture_webp: three.js reads it with the browser's own
        // decoder, as the bundled rooms of vrroomenv_rooms do.
        $webp = self::webp_head(64, 32);
        $bin = $webp . str_repeat("\0", (4 - strlen($webp) % 4) % 4);
        $json = json_encode(['asset' => ['version' => '2.0'], 'extensionsUsed' => ['EXT_texture_webp'],
            'extensionsRequired' => ['EXT_texture_webp'], 'buffers' => [['byteLength' => strlen($bin)]],
            'bufferViews' => [['buffer' => 0, 'byteOffset' => 0, 'byteLength' => strlen($webp)]],
            'images' => [['bufferView' => 0, 'mimeType' => 'image/webp']]]);
        $json .= str_repeat(' ', (4 - strlen($json) % 4) % 4);
        $path = make_request_directory() . '/webp.glb';
        file_put_contents($path, pack('a4VV', 'glTF', 2, 28 + strlen($json) + strlen($bin))
            . pack('VV', strlen($json), 0x4E4F534A) . $json . pack('VV', strlen($bin), 0x004E4942) . $bin);
        $inspected = glb_inspector::inspect($path);
        $this->assertSame([], $inspected['errors']);
        $this->assertSame([['width' => 64, 'height' => 32, 'mime' => 'image/webp']], $inspected['stats']['images']);
        // Anything else that is not a picture is still refused.
        $other = make_request_directory() . '/gif.glb';
        file_put_contents($other, str_replace($webp, str_pad('GIF89a', strlen($webp), "\0"), (string)file_get_contents($path)));
        $this->assertStringContainsString('not a PNG, JPEG or WebP image', implode("\n", glb_inspector::inspect($other)['errors']));
    }

    public function test_every_installed_room_exports_as_its_import_reads(): void {
        // Every bundled room on the site (mod_vrroom's and any room pack's, such as vrroomenv_rooms with WebP
        // textures) is written as a package that the package reader takes: an export never writes what its import
        // refuses.
        $this->resetAfterTest();
        $installed = fn($key) => str_contains($key, '/') && !str_starts_with($key, environment_registry::PACKAGE_PREFIX);
        $rooms = array_filter(array_keys(environment_registry::get_all()), $installed);
        $this->assertNotEmpty($rooms);
        foreach ($rooms as $key) {
            [$pack, $room] = explode('/', $key, 2);
            $out = make_request_directory() . '/room.vrpack';
            $this->assertTrue(room_exporter::export($pack, $room, $out)['ok'], $key);
            $read = package_reader::read($out, make_request_directory());
            $this->assertTrue($read['ok'], $key . ': ' . json_encode($read['errors']));
        }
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

    /**
     * A copy of the café package with a figure.
     *
     * @param array $figure What the figure has besides its name and file.
     * @param string[] $clips Its model's movements.
     * @param array $more More of its model's JSON.
     * @return string The .vrpack file.
     */
    private function with_figure(array $figure = [], array $clips = ['rest', 'walk'], array $more = []): string {
        return $this->broken(function (\ZipArchive $zip) use ($figure, $clips, $more): void {
            $package = json_decode($zip->getFromName('package.json'), true);
            $package['room']['figures'] = [$figure + ['name' => 'barker', 'file' => 'models/barker.glb', 'eye' => 1.1,
                'height' => 1.34]];
            $zip->addFromString('package.json', json_encode($package));
            $zip->addFromString('models/barker.glb', self::glb($more + ['asset' => ['version' => '2.0'],
                'scenes' => [['nodes' => [0]]], 'scene' => 0, 'nodes' => [['name' => 'head']],
                'animations' => array_map(fn($name) => ['name' => $name, 'channels' => [], 'samplers' => []], $clips)]));
        });
    }

    /**
     * The café with a sound of its own.
     *
     * @param string $bytes The sound file.
     * @param array $ambient What the room says of it.
     * @param string $name The file's name in the package.
     * @param array|null $thunder What the room says of its thunder.
     * @return string The .vrpack file.
     */
    private function with_sound(string $bytes, array $ambient, string $name = 'waves.mp3', ?array $thunder = null): string {
        return $this->broken(function (\ZipArchive $zip) use ($bytes, $ambient, $name, $thunder): void {
            $package = json_decode($zip->getFromName('package.json'), true);
            $package['room']['ambient'] = $ambient;
            if ($thunder) {
                $package['room']['thunder'] = $thunder;
                $zip->addFromString($thunder['src'], $bytes);
                $zip->setCompressionName($thunder['src'], \ZipArchive::CM_STORE);
            }
            $zip->addFromString('package.json', json_encode($package));
            $zip->addFromString($name, $bytes);
            $zip->setCompressionName($name, \ZipArchive::CM_STORE);
        });
    }

    /**
     * A room's sound comes with its package: told by its own bytes, credited, and served to the room.
     */
    public function test_sound_in_a_package(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        // Two silent frames of MPEG-1 layer III, 128 kbit/s at 44100 Hz (417 bytes each), alone and after a title.
        $frame = "\xFF\xFB\x90\x00" . str_repeat("\0", 413);
        $mp3 = $frame . $frame;
        $page = "OggS\0\x02" . str_repeat("\0", 20) . "\x01\x13";
        $waves = ['src' => 'waves.mp3', 'gain' => 0.2, 'credit' => 'Waves by Ann Example, CC0'];
        foreach ([$mp3, "ID3\x04\0\0\0\0\x01\x02" . str_repeat('t', 130) . $mp3] as $bytes) {
            $read = package_reader::read($this->with_sound($bytes, $waves), make_request_directory());
            $this->assertTrue($read['ok'], json_encode($read['errors']));
        }
        $ogg = $this->with_sound($page . 'OpusHead' . str_repeat("\1", 11), ['src' => 'sea.ogg'] + $waves, 'sea.ogg');
        $this->assertTrue(package_reader::read($ogg, make_request_directory())['ok']);
        $row = package_store::get(package_store::upload($this->with_sound($mp3, $waves), 0, 2)['id']);
        $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
        $this->assertStringEndsWith('/waves.mp3', $def['ambient']['url']);
        $this->assertSame(0.2, $def['ambient']['gain']);
        $this->assertStringContainsString('Waves by Ann Example, CC0', $def['credit']);
        $this->assertSame($mp3, package_store::file($row, 'waves.mp3')->get_content());

        // The thunder of its storm, the same way.
        $thunder = ['src' => 'thunder.mp3', 'credit' => 'Thunder by Bo Example, CC0'];
        $zip = $this->with_sound($mp3, $waves, 'waves.mp3', $thunder);
        $row = package_store::get(package_store::upload($zip, 0, 2)['id']);
        $def = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar');
        $this->assertStringEndsWith('/thunder.mp3', $def['thunder']['url']);
        $this->assertStringContainsString('Bo Example', $def['credit']);
        $this->assertStringContainsString(
            'room.thunder.credit]: must say who made the sound',
            $this->refusal($this->with_sound($mp3, $waves, 'waves.mp3', ['src' => 'thunder.mp3']))
        );

        // Something else under a sound's name, no word on who made it, a sound nobody names, one that is missing.
        $this->assertStringContainsString('waves.mp3 []: is not a sound', $this->refusal($this->with_sound('<script>', $waves)));
        $this->assertStringContainsString('waves.mp3 []: is not a sound', $this->refusal($this->with_sound($frame, $waves)));
        $this->assertStringContainsString(
            'room.ambient.credit]: must say who made the sound',
            $this->refusal($this->with_sound($mp3, ['src' => 'waves.mp3']))
        );
        $this->assertStringContainsString(
            'wind.mp3 []: is a sound no room names',
            $this->refusal($this->with_sound($mp3, $waves, 'wind.mp3'))
        );
    }

    /**
     * A figure's lighter mesh for afar shares the skin and the points of the full one; one that does not is told of, and the
     * room is taken all the same.
     */
    public function test_a_figures_lighter_mesh(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $far = function (?array $attributes, ?int $skin): array {
            $points = ['POSITION' => 0, 'JOINTS_0' => 1, 'WEIGHTS_0' => 2];
            $accessors = [];
            foreach ([['VEC3', 5126], ['VEC4', 5121], ['VEC4', 5126], ['SCALAR', 5123], ['SCALAR', 5123]] as [$type, $kind]) {
                $accessors[] = ['type' => $type, 'componentType' => $kind, 'count' => 3];
            }
            $nodes = [['name' => 'head'], ['name' => 'fox', 'mesh' => 0, 'skin' => 0]];
            $meshes = [['primitives' => [['attributes' => $points, 'indices' => 3]]]];
            if ($attributes !== null) {
                $nodes[] = ['name' => 'far', 'mesh' => 1] + ($skin === null ? [] : ['skin' => $skin]);
                $meshes[] = ['primitives' => [['attributes' => $attributes + $points, 'indices' => 4]]];
            }
            $zip = $this->with_figure([], ['rest', 'walk'], ['scenes' => [['nodes' => array_keys($nodes)]], 'nodes' => $nodes,
                'meshes' => $meshes, 'skins' => [['joints' => [0]], ['joints' => [0]]], 'accessors' => $accessors]);
            $read = package_reader::read($zip, make_request_directory());
            $this->assertTrue($read['ok'], json_encode($read['errors']));
            return array_values(array_filter($read['warnings'], fn($w) => $w['key'] === 'room.figures[0]'));
        };
        $this->assertSame([], $far(null, null));
        $this->assertSame([], $far([], 0));
        foreach ([[['POSITION' => 2], 0], [[], 1], [[], null]] as [$attributes, $skin]) {
            $this->assertSame([get_string('pkgread_figurefar', 'mod_vrroom')], array_column($far($attributes, $skin), 'message'));
        }
    }

    /**
     * A figure in a package is checked as every model is, has what every figure needs, and is served from its package.
     */
    public function test_figure_in_a_package(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $zip = $this->with_figure();
        $read = package_reader::read($zip, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('barker', $read['room']['figures'][0]['name']);
        $row = package_store::get(package_store::upload($zip, 0, 2)['id']);
        $figure = environment_registry::get(environment_registry::PACKAGE_PREFIX . $row->id . '/cafe-bar')['figures'][0];
        $this->assertStringEndsWith('/models/barker.glb', $figure['url']);

        $this->assertStringContainsString(
            'room.figures[0]]: is a figure without what every figure needs: walk',
            $this->refusal($this->with_figure([], ['rest']))
        );
        $this->assertStringContainsString('needs: sit', $this->refusal($this->with_figure(['seat' => 0.5])));
        $this->assertStringContainsString(
            'figures[0].file must be models/',
            $this->refusal($this->with_figure(['file' => 'https://example.org/fox.glb']))
        );
        // A picture fetched from elsewhere.
        $this->assertStringContainsString(
            'models/barker.glb',
            $this->refusal($this->with_figure([], ['rest', 'walk'], ['images' => [['uri' => 'https://example.org/a.png']]]))
        );
    }
}
