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

    /**
     * 2026122200 adds the room's switch over its characters' brains: on in an activity made before it.
     */
    public function test_characters_switch_added_on(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $DB->get_manager()->drop_field(new \xmldb_table('vrroom'), new \xmldb_field('characterai'));
        set_config('version', 2026122100, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026122100));

        $this->assertEquals(1, $DB->get_field('vrroom', 'characterai', ['id' => $vrroom->id]));
        $this->assertGreaterThanOrEqual(2026122200, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026122401 adds the Hint button's switch: on in an activity made before it.
     */
    public function test_hint_switch_added_on(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $DB->get_manager()->drop_field(new \xmldb_table('vrroom'), new \xmldb_field('characterhint'));
        set_config('version', 2026122400, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026122400));

        $this->assertEquals(1, $DB->get_field('vrroom', 'characterhint', ['id' => $vrroom->id]));
        $this->assertGreaterThanOrEqual(2026122401, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026122300 adds what an attempt's page was loaded with: nothing known for an attempt made before it.
     */
    public function test_attempts_page_mode_added(): void {
        global $DB;
        $this->resetAfterTest();
        $dbman = $DB->get_manager();
        $dbman->drop_field(new \xmldb_table('vrroom_attempts'), new \xmldb_field('brains'));
        set_config('version', 2026122200, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026122200));

        $this->assertTrue($dbman->field_exists('vrroom_attempts', 'brains'));
        $this->assertGreaterThanOrEqual(2026122300, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026121301 adds the piece a statement is about (relatedid) to the stored statements; rows stored before it keep
     * theirs, with none.
     */
    public function test_related_piece_added_to_statements(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $cm = get_fast_modinfo($course)->get_cm($module->cmid);
        [$attempt] = \mod_vrroom\local\attempt\attempt_manager::start_or_resume($cm, $vrroom, (int)$student->id);
        $dbman = $DB->get_manager();
        // As the table stood before the step.
        $dbman->drop_field(new \xmldb_table('vrroom_events'), new \xmldb_field('relatedid'));
        $DB->insert_record('vrroom_events', (object)['attemptid' => $attempt->id, 'statementid' => \core\uuid::generate(),
            'verb' => 'entered', 'objecttype' => 'zone', 'sceneid' => 's1', 'objectid' => 'z1', 'clientasserted' => 1,
            'timestamp' => time(), 'timecreated' => time()]);
        set_config('version', 2026121300, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026121300));

        $this->assertTrue($dbman->field_exists('vrroom_events', 'relatedid'));
        // The attempt's own launch and the row inserted above, both without a piece.
        $rows = $DB->get_records('vrroom_events', ['attemptid' => $attempt->id], '', 'id, relatedid');
        $related = array_column($rows, 'relatedid');
        $this->assertCount(2, $related);
        $this->assertSame([null, null], array_values($related));
        $this->assertGreaterThanOrEqual(2026121301, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026121302 adds the user overrides table, with one override per student and activity.
     */
    public function test_user_overrides_table_added(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $dbman = $DB->get_manager();
        // As the database stood before the step.
        $dbman->drop_table(new \xmldb_table('vrroom_overrides'));
        set_config('version', 2026121301, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026121301));

        $this->assertTrue($dbman->table_exists('vrroom_overrides'));
        \mod_vrroom\local\attempt\overrides::set((int)$module->id, (int)$student->id, 50);
        $this->expectException(\dml_write_exception::class);
        $DB->insert_record('vrroom_overrides', (object)['vrroomid' => $module->id, 'userid' => $student->id,
            'timepressure' => 0]);
    }

    /**
     * 2026122400 adds the table of unused files, empty: nothing counts as unused since before the upgrade.
     */
    public function test_unused_files_table_added(): void {
        global $DB;
        $this->resetAfterTest();
        $dbman = $DB->get_manager();
        $dbman->drop_table(new \xmldb_table('vrroom_unused'));
        set_config('version', 2026122301, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026122301));

        $this->assertSame(0, $DB->count_records('vrroom_unused'));
        $DB->insert_record('vrroom_unused', (object)['vrroomid' => 1, 'area' => 'packages', 'itemid' => 1, 'timeunused' => 1]);
        $this->assertSame(1, $DB->count_records('vrroom_unused'));
    }

    /**
     * The weather step adds the activity's weather as a nullable column: an activity made before it is clear (null),
     * and the column takes a weather afterwards.
     */
    public function test_weather_added_clear(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        // As the table stood before the step.
        $dbman = $DB->get_manager();
        $table = new \xmldb_table('vrroom');
        $dbman->drop_field($table, new \xmldb_field('weather'));
        $this->assertFalse($dbman->field_exists($table, 'weather'));
        set_config('version', 2026121404, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026121404));

        $this->assertTrue($dbman->field_exists($table, 'weather'));
        $this->assertFalse((bool)$DB->get_columns('vrroom')['weather']->not_null);
        $this->assertSame('', \mod_vrroom\local\weather::clean_weather(
            $DB->get_field('vrroom', 'weather', ['id' => $vrroom->id])
        ));
        $DB->set_field('vrroom', 'weather', 'rain', ['id' => $vrroom->id]);
        $this->assertSame('rain', $DB->get_field('vrroom', 'weather', ['id' => $vrroom->id]));
        $this->assertGreaterThanOrEqual(2026121405, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * 2026123100 gives attempts the numbers their random orders come from (0 in one of before), and 2026123101 adds the tables of
     * paintings and strokes: a canvas has one painting in an attempt, and a stroke one place in it.
     */
    public function test_random_orders_and_paintings_added(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_vrroom');
        $attempt = $generator->create_attempt((int)$vrroom->id, (int)$student->id);
        // As the tables stood before the steps.
        $dbman = $DB->get_manager();
        $table = new \xmldb_table('vrroom_attempts');
        foreach (['dayseed', 'seed'] as $name) {
            $dbman->drop_field($table, new \xmldb_field($name));
        }
        foreach (['vrroom_strokes', 'vrroom_paintings'] as $name) {
            $dbman->drop_table(new \xmldb_table($name));
        }
        set_config('version', 2026122900, 'mod_vrroom');

        $this->assertTrue(xmldb_vrroom_upgrade(2026122900));

        $this->assertEquals(
            (object)['seed' => 0, 'dayseed' => 0],
            $DB->get_record('vrroom_attempts', ['id' => $attempt->id], 'seed, dayseed', MUST_EXIST)
        );
        $painting = ['vrroomid' => $vrroom->id, 'attemptid' => $attempt->id, 'userid' => $student->id, 'sceneid' => 'room',
            'canvasid' => 'easel', 'ground' => '#ffffff', 'surface' => 'paper'];
        $id = $DB->insert_record('vrroom_paintings', $painting);
        $this->assertEquals(0, $DB->get_field('vrroom_paintings', 'strokes', ['id' => $id]));
        $DB->insert_record('vrroom_strokes', ['paintingid' => $id, 'seq' => 0, 'data' => '{}']);
        // The same schema as a new site gets.
        $schema = new \xmldb_file(__DIR__ . '/../db/install.xml');
        $schema->loadXMLStructure();
        foreach (['vrroom_paintings', 'vrroom_strokes'] as $name) {
            $table = $schema->getStructure()->getTable($name);
            $this->assertSame(
                array_map(fn($field) => $field->getName(), array_values($table->getFields())),
                array_keys($DB->get_columns($name))
            );
            foreach ($table->getIndexes() as $index) {
                $this->assertTrue($dbman->index_exists($table, $index), $index->getName());
            }
        }
        $this->assertGreaterThanOrEqual(2026123101, (int)get_config('mod_vrroom', 'version'));
    }

    /**
     * No column of the schema is CHAR NOT NULL with an empty default: XMLDB warns of it on every install (the daylight
     * startmood column did, 2026-12-14: 'XMLDB has detected one CHAR NOT NULL column (startmood) with '' ...'), and the
     * column a room starts at is a nullable one whose null means the room's own first mood.
     */
    public function test_no_char_not_null_with_empty_default(): void {
        global $CFG, $DB;
        // The file as written (xmldb_file mends the default while it loads, and says so only in a debugging message).
        $xml = simplexml_load_file($CFG->dirroot . '/mod/vrroom/db/install.xml');
        $bad = [];
        foreach ($xml->xpath('//TABLE/FIELDS/FIELD') as $field) {
            $char = (string)$field['TYPE'] === 'char' && (string)$field['NOTNULL'] === 'true';
            if ($char && isset($field['DEFAULT']) && (string)$field['DEFAULT'] === '') {
                $bad[] = (string)$field['NAME'];
            }
        }
        $this->assertSame([], $bad);
        $column = $DB->get_columns('vrroom')['startmood'];
        $this->assertFalse((bool)$column->not_null);
        $this->assertSame('', \mod_vrroom\local\daylight::clean_startmood(null));
    }
}
