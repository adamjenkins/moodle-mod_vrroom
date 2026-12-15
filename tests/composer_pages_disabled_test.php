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

namespace mod_vrroom;

use mod_vrroom\local\file_serving;

/**
 * The room composer's pages refuse when the VR room activity is disabled on the site.
 *
 * A page script cannot be run inside PHPUnit, and Behat fails any step that lands on an error page, so this reads the
 * pages' source: each calls file_serving::require_module_enabled() straight after require_login() (which lets a teacher
 * with moodle/course:viewhiddenactivities through to an activity whose module is disabled), before it acts or prints.
 * The refusals in code (the composer's save, the copy to the library) are tested in composer_save_test and
 * package_store_library_test.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(file_serving::class)]
final class composer_pages_disabled_test extends \advanced_testcase {
    /**
     * The composer's pages.
     *
     * @return array
     */
    public static function pages_provider(): array {
        return [
            'compose.php' => ['compose.php'],
            'composelibrary.php' => ['composelibrary.php'],
        ];
    }

    /**
     * The page asks require_module_enabled() right after require_login(), before its $PAGE URL is set.
     *
     * @param string $page The page's file name.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('pages_provider')]
    public function test_page_refuses_when_module_disabled(string $page): void {
        global $CFG;
        $source = file_get_contents($CFG->dirroot . '/mod/vrroom/' . $page);
        $login = strpos($source, 'require_login(');
        $guard = strpos($source, '\mod_vrroom\local\file_serving::require_module_enabled();');
        $seturl = strpos($source, '$PAGE->set_url(');
        $this->assertNotFalse($login);
        $this->assertNotFalse($guard, $page . ' does not refuse when the VR room activity is disabled');
        $this->assertNotFalse($seturl);
        $this->assertGreaterThan($login, $guard);
        $this->assertLessThan($seturl, $guard);
    }

    /**
     * The guard itself: nothing when the activity is enabled, moduledisable when it is not.
     */
    public function test_require_module_enabled(): void {
        $this->resetAfterTest();
        file_serving::require_module_enabled();
        \core\plugininfo\mod::enable_plugin('vrroom', 0);
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('moduledisable', 'error', 'vrroom'));
        file_serving::require_module_enabled();
    }
}
