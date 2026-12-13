<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom;

/**
 * Tests for db/upgrade.php steps that move data.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversFunction('xmldb_vrroom_upgrade')]
final class upgrade_test extends \advanced_testcase {
    /**
     * Load the upgrade script and Moodle's upgrade library.
     */
    public static function setUpBeforeClass(): void {
        global $CFG;
        parent::setUpBeforeClass();
        require_once($CFG->libdir . '/upgradelib.php');
        require_once($CFG->dirroot . '/mod/vrroom/db/upgrade.php');
    }

    /**
     * 2026120501 splits flying: "Flying" used to mean through walls, so Flying through walls takes each activity's
     * allowfly (0 or 1), and Flying keeps it; running and pokes are on.
     */
    public function test_flying_split_keeps_how_each_activity_flew(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $walks = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $flies = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        // As an activity stood before the step: the new columns at their defaults, whatever allowfly says.
        $DB->update_record('vrroom', (object)['id' => $walks->id, 'allowfly' => 0, 'allownoclip' => 1, 'allowrun' => 1,
            'allowpoke' => 1]);
        $DB->update_record('vrroom', (object)['id' => $flies->id, 'allowfly' => 1, 'allownoclip' => 0, 'allowrun' => 1,
            'allowpoke' => 1]);
        set_config('version', 2026120500, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026120500));

        $fields = 'allowfly, allownoclip, allowrun, allowpoke';
        $this->assertEquals(
            (object)['allowfly' => 0, 'allownoclip' => 0, 'allowrun' => 1, 'allowpoke' => 1],
            $DB->get_record('vrroom', ['id' => $walks->id], $fields)
        );
        $this->assertEquals(
            (object)['allowfly' => 1, 'allownoclip' => 1, 'allowrun' => 1, 'allowpoke' => 1],
            $DB->get_record('vrroom', ['id' => $flies->id], $fields)
        );
        // The step's savepoint (later steps run too, so the version is at least this one's).
        $this->assertGreaterThanOrEqual(2026120501, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026121300 adds a room's mechanics settings: an activity made before it runs at full time pressure, grades a failed
     * attempt 0 and lets another attempt start at once; and an attempt's fail reason.
     */
    public function test_mechanics_settings_added_with_their_defaults(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        // As the table stood before the step.
        $dbman = $DB->get_manager();
        $table = new \xmldb_table('vrroom');
        foreach (['failretry', 'failgrade', 'timepressure'] as $name) {
            $dbman->drop_field($table, new \xmldb_field($name));
        }
        $dbman->drop_field(new \xmldb_table('vrroom_attempts'), new \xmldb_field('failreason'));
        set_config('version', 2026121100, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026121100));

        $this->assertEquals(
            (object)['timepressure' => 100, 'failgrade' => 0, 'failretry' => 1],
            $DB->get_record('vrroom', ['id' => $vrroom->id], 'timepressure, failgrade, failretry')
        );
        $this->assertTrue($dbman->field_exists('vrroom_attempts', 'failreason'));
        $this->assertGreaterThanOrEqual(2026121300, (int)get_config('mod_vrroom', 'version'));
    }
}
