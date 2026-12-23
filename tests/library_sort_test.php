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

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/fixtures/page_output.php');

/**
 * Tests of the site's room library (library.php): the order of its tables and the names of its links.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\packages\package_store::class)]
final class library_sort_test extends \advanced_testcase {
    use page_output;

    /**
     * The Licence header sorts by the licence the table shows.
     */
    public function test_sorted_by_licence(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        // By title and by date added the order is Amber, Birch; by licence it is Birch, Amber.
        foreach (['Amber hall' => 'public', 'Birch hall' => 'allrightsreserved'] as $title => $licence) {
            $DB->insert_record('vrroom_packages', (object)['vrroomid' => 0, 'packageid' => strtolower(substr($title, 0, 5)),
                'version' => '1.0.0', 'kind' => 'room', 'title' => $title, 'sha256' => hash('sha256', $title),
                'manifest' => json_encode(['moodlelicence' => $licence]), 'userid' => 2, 'timecreated' => 1000]);
        }

        $html = $this->page_output('library.php', ['tsort' => 'licence', 'tdir' => SORT_ASC]);

        $this->assertStringContainsString('Amber hall', $html);
        $this->assertLessThan(strpos($html, 'Amber hall'), strpos($html, 'Birch hall'), 'All rights reserved, then Public domain');
    }

    /**
     * The names of a package's and a story's links, as a screen reader says them, have the title escaped once.
     */
    public function test_link_names_are_escaped_once(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        foreach (['room' => 'Bed & breakfast', 'world' => 'Tea & cake'] as $kind => $title) {
            $DB->insert_record('vrroom_packages', (object)['vrroomid' => 0, 'packageid' => $kind, 'version' => '1.0.0',
                'kind' => $kind, 'title' => $title, 'sha256' => hash('sha256', $title),
                'manifest' => json_encode(['moodlelicence' => 'public']), 'userid' => 2, 'timecreated' => 1000]);
        }

        preg_match_all('/aria-label="([^"]*(?:breakfast|cake))"/', $this->page_output('library.php', []), $found);

        $this->assertCount(5, $found[1]);
        foreach ($found[1] as $label) {
            $this->assertMatchesRegularExpression('/: (Bed &amp; breakfast|Tea &amp; cake)$/', $label);
        }
    }
}
