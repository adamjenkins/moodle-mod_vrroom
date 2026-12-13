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

namespace mod_vrroom\local\scene;

/**
 * Room file URLs change when the file changes, not only when the pack's version does.
 *
 * envfile.php sends a file under its current URL as immutable for a year, so a room file changed without a
 * version bump (a redrawn room, a removed sign) was never fetched again by a browser that had it.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(environment_registry::class)]
final class environment_file_revision_test extends \advanced_testcase {
    /**
     * A copy of the fixture pack in a request directory, safe to change.
     *
     * @return string the copy's directory
     */
    private static function copy_pack(): string {
        global $CFG;
        $from = $CFG->dirroot . '/mod/vrroom/tests/fixtures/envpack';
        $to = make_request_directory();
        $files = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($from, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::SELF_FIRST
        );
        foreach ($files as $file) {
            $target = $to . '/' . substr($file->getPathname(), strlen($from) + 1);
            if ($file->isDir()) {
                make_writable_directory($target);
            } else {
                copy($file->getPathname(), $target);
            }
        }
        return $to;
    }

    protected function tearDown(): void {
        environment_registry::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * Changing a room's model changes its URL, with the pack's version unchanged; other files keep theirs.
     */
    public function test_url_follows_the_file(): void {
        $this->resetAfterTest();
        set_config('version', 2026100800, 'vrroomenv_testpack');
        $dir = self::copy_pack();
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $model = environment_registry::file_url('testpack', 'a', 'room.glb')->out(false);
        $preview = environment_registry::file_url('testpack', 'a', 'preview.jpg')->out(false);
        $other = environment_registry::file_url('testpack', 'b', 'room.glb')->out(false);

        // The room is redrawn: new bytes, a new modification time. The version stays.
        $path = $dir . '/rooms/a/room.glb';
        file_put_contents($path, file_get_contents($path) . str_repeat("\0", 4));
        touch($path, time() + 60);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);

        $this->assertSame(2026100800, environment_registry::get_revision('testpack'));
        $this->assertNotSame($model, environment_registry::file_url('testpack', 'a', 'room.glb')->out(false));
        $this->assertSame($preview, environment_registry::file_url('testpack', 'a', 'preview.jpg')->out(false));
        $this->assertSame($other, environment_registry::file_url('testpack', 'b', 'room.glb')->out(false));
    }

    /**
     * Only the current URL counts as current (sent immutable); an older one, and one from before this change
     * (the bare version), still names a servable file, so a page that is already open keeps working.
     */
    public function test_old_urls_still_serve(): void {
        $this->resetAfterTest();
        set_config('version', 2026100800, 'vrroomenv_testpack');
        $dir = self::copy_pack();
        environment_registry::phpunit_set_packs(['testpack' => $dir]);
        $old = environment_registry::file_revision('testpack', 'a', 'room.glb');
        $this->assertTrue(environment_registry::is_current_revision('testpack', 'a', 'room.glb', $old));

        $path = $dir . '/rooms/a/room.glb';
        file_put_contents($path, file_get_contents($path) . str_repeat("\0", 4));
        touch($path, time() + 60);
        environment_registry::phpunit_set_packs(['testpack' => $dir]);

        $new = environment_registry::file_revision('testpack', 'a', 'room.glb');
        $this->assertNotSame($old, $new);
        $this->assertTrue(environment_registry::is_current_revision('testpack', 'a', 'room.glb', $new));
        $this->assertFalse(environment_registry::is_current_revision('testpack', 'a', 'room.glb', $old));
        $this->assertFalse(environment_registry::is_current_revision('testpack', 'a', 'room.glb', '2026100800'));
        $this->assertNotNull(environment_registry::get_file('testpack', 'a', 'room.glb'));
        // A file the pack does not have has no revision.
        $this->assertSame('', environment_registry::file_revision('testpack', 'a', 'nothere.glb'));
        $this->assertFalse(environment_registry::is_current_revision('testpack', 'a', 'nothere.glb', ''));
    }
}
