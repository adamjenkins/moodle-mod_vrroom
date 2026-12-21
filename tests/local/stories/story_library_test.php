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

namespace mod_vrroom\local\stories;

use mod_vrroom\local\instance_manager;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\scene\environment_registry;

/**
 * The story library (DESIGN-story-library stage 3): stories from the plugin's stories/ folder and from the site
 * library (rows of kind 'world'), described from their zip; a story used in a course becomes a new VR room in the
 * chosen section; the pages' capability; the gallery's templates.
 *
 * The test world is one room (the built-in café, carried only by its scene document, as world_test's annex) with a task
 * graph and a picture.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(story_library::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(gallery::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
final class story_library_test extends \advanced_testcase {
    protected function tearDown(): void {
        story_library::set_plugin_dir_for_testing(null);
        parent::tearDown();
    }

    /**
     * The room's scene document: the built-in café with a start point, a zone and a few props (as world_test's annex).
     *
     * @return array
     */
    private static function scene(): array {
        $def = environment_registry::get('vrroom/cafe-bar');
        $at = array_map('floatval', array_values($def['spawn']['position']));
        return [
            'schema' => 'vrroom-scene/1',
            'id' => 'hall-scene',
            'name' => 'Hall',
            'environment' => $def['environment'],
            'physics' => ['calm' => true],
            'spawn' => [['id' => 'hall-door', 'position' => $at, 'yaw' => 0]],
            'zones' => [['id' => 'counter', 'center' => $at, 'size' => [2, 2, 2]]],
            'props' => [
                ['id' => 'crate', 'shape' => 'box', 'position' => $at, 'size' => [0.4, 0.4, 0.4],
                    'physics' => ['body' => 'dynamic', 'mass' => 2.5, 'friction' => 0.6, 'bounce' => 0.1]],
            ],
            'interactables' => [],
        ];
    }

    /**
     * A world package: one room, its scene document, a task graph and a picture.
     *
     * @param string $file Where to write it.
     * @param array $package Changes to package.json.
     * @param array $world Changes to world.json.
     * @param array|null $scene The scene document (null: scene()); false leaves it out.
     * @return string The file.
     */
    private static function world(string $file, array $package = [], array $world = [], $scene = null): string {
        global $CFG;
        $zip = new \ZipArchive();
        if ($zip->open($file, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            throw new \coding_exception('cannot write ' . $file);
        }
        $zip->addFromString('package.json', json_encode($package + ['schema' => package_reader::SCHEMA, 'kind' => 'world',
            'id' => 'hall-story', 'version' => '1.0.0', 'title' => 'The hall']));
        $zip->addFromString('world.json', json_encode($world + ['start' => 'hall',
            'rooms' => [['id' => 'hall', 'title' => 'Hall']], 'summary' => 'Walk to the counter.', 'preview' => 'preview.png']));
        if ($scene !== false) {
            $zip->addFromString('scenes/hall.json', json_encode($scene ?? self::scene()));
        }
        $zip->addFromString('graph.json', json_encode(['schema' => 'vrroom-graph/1', 'hidden' => [], 'rules' => [],
            'objectives' => [['id' => 'visit-counter', 'type' => 'visit_zone', 'title' => 'Visit the counter',
                'zone' => 'counter', 'required' => true]]]));
        $zip->addFile($CFG->dirroot . '/mod/vrroom/tests/fixtures/slide-1.png', 'preview.png');
        $zip->close();
        return $file;
    }

    /**
     * A folder of plugin stories: hall.vrpack (a story), notes.vrpack (a zip that is not a world) and Bad Name.vrpack.
     *
     * @return string The folder.
     */
    private static function plugin_folder(): string {
        $dir = make_request_directory();
        self::world($dir . '/hall.vrpack');
        self::world($dir . '/Bad Name.vrpack');
        $zip = new \ZipArchive();
        $zip->open($dir . '/notes.vrpack', \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $zip->addFromString('package.json', '{"kind": "room"}');
        $zip->close();
        story_library::set_plugin_dir_for_testing($dir);
        return $dir;
    }

    /**
     * A course with sections 0-3 and a user enrolled in it.
     *
     * @param string $role The user's role.
     * @return array [course, user]
     */
    private function course(string $role = 'editingteacher'): array {
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'numsections' => 3]);
        $user = $this->getDataGenerator()->create_and_enrol($course, $role);
        return [$course, $user];
    }

    /**
     * The id of a course's section by its number.
     *
     * @param \stdClass $course The course.
     * @param int $number The section's number.
     * @return int
     */
    private static function section_id(\stdClass $course, int $number): int {
        return (int)get_fast_modinfo($course)->get_section_info($number)->id;
    }

    public function test_list_finds_plugin_and_library_stories(): void {
        $this->resetAfterTest();
        self::plugin_folder();
        $upload = package_store::upload(self::world(make_request_directory() . '/shared.vrpack', ['id' => 'shared',
            'title' => 'Shared hall']), 0, 2);
        $this->assertTrue($upload['ok'], json_encode($upload['errors']));

        $stories = story_library::list();
        // Only the plugin's world with a good name, then the library's.
        $this->assertSame(['plugin:hall', 'library:' . $upload['id']], array_keys($stories));
        $hall = $stories['plugin:hall'];
        $this->assertSame('plugin', $hall['source']);
        $this->assertSame('The hall', $hall['title']);
        $this->assertSame('Walk to the counter.', $hall['summary']);
        $this->assertSame(['Hall'], $hall['rooms']);
        $this->assertSame('preview.png', $hall['preview']);
        $this->assertSame('hall-story-1.0.0.vrpack', story_library::download_name($hall));
        $shared = $stories['library:' . $upload['id']];
        $this->assertSame('library', $shared['source']);
        $this->assertSame('Shared hall', $shared['title']);
        $this->assertSame(['Hall'], $shared['rooms']);

        // Each one's file and picture.
        $this->assertFileExists(story_library::file('plugin:hall'));
        $this->assertNotNull(story_library::stored_file('library:' . $upload['id']));
        $this->assertNull(story_library::stored_file('plugin:hall'));
        foreach (['plugin:hall', 'library:' . $upload['id']] as $id) {
            [$bytes, $mimetype, $filename] = story_library::preview($id);
            $this->assertSame('image/png', $mimetype);
            $this->assertSame('preview.png', $filename);
            $this->assertStringStartsWith("\x89PNG", $bytes);
        }
        // Ids not in the list are nothing.
        $this->assertNull(story_library::get('plugin:notes'));
        $this->assertNull(story_library::get('plugin:../hall'));
        $this->assertNull(story_library::file('library:999999'));
    }

    public function test_library_world_is_kept_as_a_story_and_not_a_room(): void {
        global $DB;
        $this->resetAfterTest();
        $result = package_store::upload(self::world(make_request_directory() . '/w.vrpack'), 0, 2);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $row = package_store::get($result['id']);
        $this->assertSame('world', $row->kind);
        $this->assertSame(0, (int)$row->vrroomid);
        $this->assertSame('hall-story', $row->packageid);
        $this->assertSame('The hall', $row->title);
        $this->assertSame(['Hall'], $row->data['story']['rooms']);
        $this->assertNotNull(package_store::original($row));
        // Only the package itself is kept: none of its files can be served on its own.
        $this->assertNull(package_store::file($row, 'scenes/hall.json'));
        $this->assertNull(package_store::file($row, 'preview.png'));
        // Never a room for the room lists.
        $this->assertNotContains((int)$row->id, array_map(fn($r) => (int)$r->id, package_store::all_rooms()));
        $this->assertSame(0, environment_registry::library_package(environment_registry::PACKAGE_PREFIX . $row->id
            . '/hall-story'));

        // An activity's own upload of a world is refused, as before.
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $before = $DB->count_records('vrroom_packages');
        $own = package_store::upload(
            self::world(make_request_directory() . '/w.vrpack'),
            (int)$module->id,
            2,
            \context_module::instance($module->cmid)
        );
        $this->assertFalse($own['ok']);
        $this->assertSame($before, $DB->count_records('vrroom_packages'));
    }

    public function test_describe_reads_what_a_story_uses(): void {
        $this->resetAfterTest();
        $scene = [
            'schema' => 'vrroom-scene/1',
            'id' => 'x',
            'characters' => [['id' => 'ana', 'name' => 'Ana'], ['id' => 'ben', 'name' => '<b>Ben</b>'],
                ['id' => 'ana2', 'name' => 'Ana']],
            'houserules' => [
                ['id' => 'r1', 'reset' => ['show' => 'cutscene', 'cutscene' => 'thrown-out']],
                ['id' => 'r2', 'reset' => ['show' => 'cutscene', 'cutscene' => 'thrown-out']],
                ['id' => 'r3', 'reset' => ['show' => 'fade']],
            ],
            'clock' => ['start' => '08:00', 'times' => ['open' => '09:00']],
        ];
        $file = self::world(make_request_directory() . '/d.vrpack', [], ['preview' => '../preview.png'], $scene);
        $zip = new \ZipArchive();
        $zip->open($file);
        $zip->addFromString('graph.json', json_encode(['meters' => [['id' => 'fire', 'name' => 'Fire']]]));
        $zip->close();

        $story = story_library::describe($file);
        $this->assertSame(['Ana', 'Ben'], $story['uses']['people']);
        $this->assertSame(3, $story['uses']['houserules']);
        $this->assertSame(1, $story['uses']['cutscenes']);
        $this->assertTrue($story['uses']['clock']);
        $this->assertSame(['Fire'], $story['uses']['meters']);
        // A picture named outside the zip's own paths is not taken; preview.png at the root is.
        $this->assertSame('preview.png', $story['preview']);
        $this->assertSame(
            ['People: Ana, Ben', 'House rules: 3', 'A room clock', 'Meters: Fire', 'Cut scenes: 1'],
            gallery::uses($story['uses'])
        );

        // The named picture refused and none at the root: no picture.
        $zip->open($file);
        $zip->deleteName('preview.png');
        $zip->close();
        $this->assertNull(story_library::describe($file)['preview']);
        // Not a world: nothing.
        $this->assertNull(story_library::describe(make_request_directory() . '/missing.vrpack'));
    }

    public function test_the_card_shows_the_opening_paragraph_and_keeps_the_rest_with_its_lists(): void {
        $this->resetAfterTest();
        $file = self::world(make_request_directory() . '/i.vrpack');
        // No description: the world's summary, and nothing more.
        $story = story_library::describe($file);
        $this->assertSame('Walk to the counter.', $story['summary']);
        $this->assertSame([], $story['more']);

        $zip = new \ZipArchive();
        $zip->open($file);
        $zip->addFromString('settings.json', json_encode(['intro' => '<p>You are on  firewood duty.</p>'
            . '<p><strong>What to try</strong></p><ul><li>Fetch a log.</li><li>Put it on the <em>fire</em> &amp; '
            . 'watch.</li><li> </li></ul><script>alert(1)</script><p>Stay a while.</p>', 'introformat' => 1]));
        $zip->close();
        $story = story_library::describe($file);
        $this->assertSame('You are on firewood duty.', $story['summary']);
        $this->assertSame([
            ['text' => 'What to try'],
            ['items' => ['Fetch a log.', 'Put it on the fire & watch.']],
            ['text' => 'Stay a while.'],
        ], $story['more']);
        // A description that opens with a list: the world's summary, and the whole description as more.
        $blocks = story_library::intro_blocks('<ul><li>One</li></ul><p>Two</p>');
        $this->assertSame([['items' => ['One']], ['text' => 'Two']], $blocks);
        $this->assertSame([], story_library::intro_blocks(''));
        $this->assertSame([['text' => 'Plain words.']], story_library::intro_blocks('Plain words.'));
    }

    public function test_use_in_course_makes_a_vr_room_in_the_chosen_section(): void {
        global $DB;
        $this->resetAfterTest();
        self::plugin_folder();
        [$course, $teacher] = $this->course();
        $this->setUser($teacher);
        $this->assertTrue(story_library::can_use(\context_course::instance($course->id)));

        $result = story_library::use_in_course('plugin:hall', $course, self::section_id($course, 2), (int)$teacher->id);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $cm = get_fast_modinfo($course)->get_cm($result['cmid']);
        $this->assertSame('vrroom', $cm->modname);
        $this->assertSame(2, (int)$cm->sectionnum);
        $this->assertSame('The hall', $cm->name);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $this->assertSame(story_library::TEMPLATE, $vrroom->template);
        // The story's room and tasks are the activity's.
        $scenes = instance_manager::get_scenes((int)$vrroom->id);
        $this->assertCount(1, $scenes);
        $this->assertSame('Hall', $scenes[0]['name']);
        $objectives = array_column(instance_manager::get_graph((int)$vrroom->id)['objectives'], null, 'id');
        $this->assertSame('counter', $objectives['visit-counter']['zone']);
    }

    /**
     * The airport story's roles (owner, 2026-12-22: "if your role is to be the security guard, then suddenly you're
     * wearing the security guard's outfit"): the staff roles wear what the story's people in those jobs wear, the
     * passenger their own clothes, and each staff role is taken on the staff side of its role-play place.
     */
    public function test_the_airport_story_dresses_its_staff_roles_as_its_people(): void {
        global $CFG;
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($CFG->dirroot . '/mod/vrroom/stories/airport.vrpack') === true);
        $graph = json_decode($zip->getFromName('graph.json'), true);
        $scene = json_decode($zip->getFromName('scenes/airport.json'), true);
        $zip->close();
        $this->assertSame([], \mod_vrroom\local\graph\graph_validator::validate($graph));
        $roles = array_column($graph['roles'], null, 'id');
        $outfit = fn(string $id) => array_column($scene['characters'], null, 'id')[$id]['look']['avatar']['outfit'];
        $this->assertSame('security', $roles['security-officer']['costume']);
        $this->assertSame($outfit('c-airport-security-officer'), $roles['security-officer']['costume']);
        $this->assertSame($outfit('c-airport-security-officer-2'), $roles['security-officer']['costume']);
        $this->assertSame($outfit('c-airport-checkin-agent'), $roles['checkin-agent']['costume']);
        $this->assertSame($outfit('c-airport-gate-agent'), $roles['gate-agent']['costume']);
        $this->assertSame($outfit('c-airport-cafe-server'), $roles['cafe-assistant']['costume']);
        $this->assertArrayNotHasKey('costume', $roles['passenger']);
        $this->assertSame(['security#b', 'checkin#b', 'gate#b', 'cafe#b'], [$roles['security-officer']['spot'],
            $roles['checkin-agent']['spot'], $roles['gate-agent']['spot'], $roles['cafe-assistant']['spot']]);
        // No task is for some roles only: every student still has the whole story, whatever they wear.
        foreach ($graph['objectives'] as $objective) {
            $this->assertArrayNotHasKey('roles', $objective, $objective['id']);
        }
    }

    /**
     * The airport story used in a course keeps its roles, each with its costume (VR Assign, 2026-12-22: a new activity
     * made from it had none, because the import's merge of the task graph dropped graph.roles).
     */
    public function test_the_airport_story_in_a_course_keeps_its_roles(): void {
        global $DB;
        $this->resetAfterTest();
        [$course, $teacher] = $this->course();
        $this->setUser($teacher);
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open(story_library::file('plugin:airport')) === true);
        $roles = json_decode($zip->getFromName('graph.json'), true)['roles'];
        $zip->close();
        $this->assertCount(5, $roles);

        $result = story_library::use_in_course('plugin:airport', $course, self::section_id($course, 1), (int)$teacher->id);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $vrroomid = (int)$DB->get_field('course_modules', 'instance', ['id' => $result['cmid']]);
        $imported = instance_manager::get_graph($vrroomid);
        $this->assertSame($roles, $imported['roles'] ?? null);
        $this->assertSame(
            ['passenger' => null, 'security-officer' => 'security', 'checkin-agent' => 'groundstaff',
                'gate-agent' => 'groundstaff', 'cafe-assistant' => 'barista'],
            array_map(fn(array $role) => $role['costume'] ?? null, array_column($imported['roles'] ?? [], null, 'id'))
        );
    }

    public function test_the_stories_that_come_with_the_plugin_make_working_rooms(): void {
        global $DB;
        $this->resetAfterTest();
        [$course, $teacher] = $this->course();
        $this->setUser($teacher);
        $stories = story_library::list();
        $this->assertSame(['plugin:airport', 'plugin:campground', 'plugin:rods-table'], array_keys($stories));
        // Their cards: the opening paragraph, then "what to try" as a list.
        $this->assertStringStartsWith('You are on firewood duty.', $stories['plugin:campground']['summary']);
        $this->assertStringNotContainsString('*', $stories['plugin:campground']['summary']);
        $this->assertSame(['text' => 'What to try'], $stories['plugin:campground']['more'][0]);
        $this->assertCount(4, $stories['plugin:campground']['more'][1]['items']);
        $this->assertSame(['text' => 'What to try in this room'], $stories['plugin:airport']['more'][1]);
        $this->assertCount(6, $stories['plugin:airport']['more'][2]['items']);

        foreach ($stories as $id => $story) {
            // What the file says, read straight from it.
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open(story_library::file($id)) === true);
            $world = json_decode($zip->getFromName('world.json'), true);
            $graph = json_decode($zip->getFromName('graph.json'), true);
            $settings = json_decode($zip->getFromName('settings.json'), true);
            $sourcescenes = [];
            foreach ($world['rooms'] as $room) {
                $sourcescenes[$room['id']] = json_decode($zip->getFromName('scenes/' . $room['id'] . '.json'), true);
                // A built-in room by reference: no room files in the story.
                $this->assertFalse($zip->locateName('rooms/' . $room['id'] . '/package.json'));
            }
            $zip->close();
            // Nothing from the showcase it was made from.
            $this->assertDoesNotMatchRegularExpression('/^\d/', $story['title'], $id);
            $this->assertStringNotContainsString('Finish attempt', $settings['intro'], $id);
            $this->assertStringNotContainsString('Room 1', implode(' ', $story['rooms']), $id);

            $result = story_library::use_in_course($id, $course, self::section_id($course, 1), (int)$teacher->id);
            $this->assertTrue($result['ok'], $id . ': ' . json_encode($result['errors']));
            $cm = get_fast_modinfo($course)->get_cm($result['cmid']);
            $this->assertSame($story['title'], $cm->name);
            $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
            // The settings came with it.
            foreach ($settings as $key => $value) {
                $this->assertEquals($value, $vrroom->$key, "$id: setting $key");
            }
            // Each room's scene: the same room, start, people, props, house rules, clock and screens.
            $scenes = array_column(instance_manager::get_scenes((int)$vrroom->id), null, 'name');
            $this->assertCount(count($sourcescenes), $scenes, $id);
            foreach ($sourcescenes as $source) {
                $scene = $scenes[$source['name']];
                $this->assertSame($source['environment']['room'], $scene['environment']['room'], $id);
                foreach (['spawn', 'zones', 'props', 'interactables', 'characters', 'houserules', 'clock', 'screens'] as $key) {
                    $this->assertEquals($source[$key] ?? null, $scene[$key] ?? null, "$id: scene $key");
                }
            }
            // The tasks and rules.
            $imported = instance_manager::get_graph((int)$vrroom->id);
            $this->assertEquals($graph['objectives'], $imported['objectives'], $id);
            $this->assertEquals($graph['rules'] ?? [], $imported['rules'] ?? [], $id);
        }
        // The airport's clock and its gate screens, which the room's story depends on.
        $where = ['course' => $course->id, 'name' => $stories['plugin:airport']['title']];
        $airportid = (int)$DB->get_field('vrroom', 'id', $where);
        $airport = array_values(instance_manager::get_scenes($airportid))[0];
        $this->assertSame(['boarding' => 8, 'departure' => 12], $airport['clock']['times']);
        $this->assertArrayHasKey('gate7', $airport['screens']);
    }

    public function test_use_in_course_refuses_what_was_not_offered(): void {
        global $DB;
        $this->resetAfterTest();
        self::plugin_folder();
        [$course, $teacher] = $this->course();
        $other = $this->getDataGenerator()->create_course(['summary' => '', 'numsections' => 3]);
        $this->setUser($teacher);
        $modules = $DB->count_records('course_modules');

        $tries = [
            // A section of another course.
            ['plugin:hall', self::section_id($other, 1), 'storynosection'],
            // A section that does not exist.
            ['plugin:hall', 999999, 'storynosection'],
            // Stories not in the list.
            ['plugin:notes', self::section_id($course, 1), 'storynotfound'],
            ['plugin:../hall', self::section_id($course, 1), 'storynotfound'],
            ['library:999999', self::section_id($course, 1), 'storynotfound'],
        ];
        foreach ($tries as [$story, $section, $error]) {
            try {
                story_library::use_in_course($story, $course, $section, (int)$teacher->id);
                $this->fail("{$story} in section {$section} was not refused");
            } catch (\moodle_exception $e) {
                $this->assertSame($error, $e->errorcode);
            }
        }
        $this->assertSame($modules, $DB->count_records('course_modules'));
    }

    public function test_a_failed_import_leaves_no_activity(): void {
        global $DB;
        $this->resetAfterTest();
        // A story whose room has neither a folder nor a scene document: listed, but refused when it is read.
        $dir = make_request_directory();
        self::world($dir . '/broken.vrpack', [], [], false);
        story_library::set_plugin_dir_for_testing($dir);
        [$course, $teacher] = $this->course();
        $this->setUser($teacher);
        $this->assertNotNull(story_library::get('plugin:broken'));

        $result = story_library::use_in_course('plugin:broken', $course, self::section_id($course, 1), (int)$teacher->id);
        $this->assertFalse($result['ok']);
        $this->assertNotEmpty($result['errors']);
        $this->assertSame(0, $result['cmid']);
        get_fast_modinfo($course, 0, true);
        $this->assertSame([], get_fast_modinfo($course)->get_instances_of('vrroom'));
        $this->assertSame(0, $DB->count_records('vrroom', ['course' => $course->id]));
    }

    public function test_students_may_not_use_the_story_library(): void {
        $this->resetAfterTest();
        [$course, $student] = $this->course('student');
        $this->setUser($student);
        $context = \context_course::instance($course->id);
        $this->assertFalse(story_library::can_use($context));
        // Both stories.php and storyfile.php check this.
        $this->expectException(\required_capability_exception::class);
        story_library::require_access($context);
    }

    /**
     * Bug (story library loose ends, 2026-12-15): unnamed sections all read "New section" in a card's section menu, so a
     * teacher could not tell them apart. Each keeps the course format's own name (get_section_name()) and an unnamed one
     * adds its number; a named section is shown as it is.
     */
    public function test_unnamed_sections_are_told_apart_in_the_section_menu(): void {
        global $CFG;
        require_once($CFG->dirroot . '/course/lib.php');
        $this->resetAfterTest();
        [$course] = $this->course();
        course_update_section($course, get_fast_modinfo($course)->get_section_info(2), ['name' => 'Lab']);
        $course = get_course($course->id);
        $story = ['id' => 'plugin:fish', 'source' => 'plugin', 'rowid' => 0, 'timecreated' => 0, 'title' => 'Fish',
            'summary' => '', 'rooms' => [], 'more' => [],
            'uses' => ['people' => [], 'houserules' => 0, 'clock' => false, 'meters' => [], 'cutscenes' => 0],
            'preview' => '', 'packageid' => 'fish', 'version' => '1.0.0'];
        $context = gallery::context($course, [$story['id'] => $story], story_library::sections($course));
        $names = array_column($context['stories'][0]['sections'], 'name');
        $info = get_fast_modinfo($course);
        $unnamed = get_section_name($course, $info->get_section_info(1));
        $this->assertSame([
            get_section_name($course, $info->get_section_info(0)),
            $unnamed . ' (1)',
            'Lab',
            $unnamed . ' (3)',
        ], $names);
        $this->assertCount(4, array_unique($names));
    }

    public function test_gallery_templates_render(): void {
        global $PAGE;
        $this->resetAfterTest();
        [$course, $teacher] = $this->course();
        $this->setUser($teacher);
        $PAGE->set_url(story_library::url((int)$course->id));
        $PAGE->set_context(\context_course::instance($course->id));
        $story = ['id' => 'plugin:fish', 'source' => 'plugin', 'rowid' => 0, 'timecreated' => 0, 'title' => 'Fish & <chips>',
            'summary' => 'A <script>alert(1)</script> summary', 'rooms' => ['Shop <i>front</i>'],
            'more' => [['text' => 'What <b>to</b> try'], ['items' => ['Buy <u>fish</u>', 'Pay']]],
            'uses' => ['people' => ['Ana'], 'houserules' => 0, 'clock' => false, 'meters' => [], 'cutscenes' => 0],
            'preview' => 'preview.png', 'packageid' => 'fish', 'version' => '1.0.0'];
        $context = gallery::context(
            $course,
            [$story['id'] => $story],
            story_library::sections($course),
            self::section_id($course, 2)
        );
        $renderer = $PAGE->get_renderer('core');

        $html = $renderer->render_from_template('mod_vrroom/stories', $context);
        $this->assertStringNotContainsString('[[', $html);
        $this->assertStringContainsString('Fish &amp; &lt;chips&gt;', $html);
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('&lt;i&gt;front&lt;/i&gt;', $html);
        $this->assertStringContainsString('People: Ana', $html);
        // The rest of the description in a disclosure, its list kept as a list, every text escaped.
        $this->assertMatchesRegularExpression('~<details class="vrroom-story-more mb-3">\s*<summary>More<span '
            . 'class="visually-hidden">: Fish &amp; &lt;chips&gt;</span></summary>~', $html);
        $this->assertStringContainsString('<p>What &lt;b&gt;to&lt;/b&gt; try</p>', $html);
        $this->assertMatchesRegularExpression('~<ul>\s*<li>Buy &lt;u&gt;fish&lt;/u&gt;</li>\s*<li>Pay</li>\s*</ul>~', $html);
        $this->assertStringContainsString('name="sesskey" value="' . sesskey() . '"', $html);
        $this->assertStringContainsString('<label class="form-label" for="vrroom-story-0-section">', $html);
        $this->assertMatchesRegularExpression('~<option value="' . self::section_id($course, 2) . '" selected>~', $html);
        $this->assertStringContainsString('aria-label="Use in this course: Fish &amp; &lt;chips&gt;"', $html);
        $this->assertStringContainsString('alt="Picture of the story Fish &amp; &lt;chips&gt;"', $html);
        $this->assertStringContainsString('what=preview', $html);

        $card = $renderer->render_from_template('mod_vrroom/stories_card', $context['stories'][0]);
        $this->assertStringNotContainsString('[[', $card);
        $this->assertStringContainsString(
            '<h3 class="h4 card-title" id="vrroom-story-0-title">Fish &amp; &lt;chips&gt;</h3>',
            $card
        );

        $empty = $renderer->render_from_template('mod_vrroom/stories', gallery::context($course, [], []));
        $this->assertStringNotContainsString('[[', $empty);
        $this->assertStringContainsString(get_string('storynone', 'mod_vrroom'), $empty);
    }

    /**
     * Preflight 2026-12-15 (1m): with the VR room disabled on the site, the story library refuses (stories.php and
     * storyfile.php both go through require_access()), and can_use() offers no link to it.
     */
    public function test_refused_while_the_vr_room_is_disabled(): void {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $this->setUser($this->getDataGenerator()->create_and_enrol($course, 'editingteacher'));
        $context = \core\context\course::instance($course->id);
        $this->assertTrue(story_library::can_use($context));
        \core\plugininfo\mod::enable_plugin('vrroom', 0);
        $this->assertFalse(story_library::can_use($context));
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('moduledisable', 'error', 'vrroom'));
        story_library::require_access($context);
    }

    /**
     * Preflight 2026-12-15 (2a): a section's name is escaped once, by the card's template; get_section_name() gives
     * format_string() output, which was escaped again ("Q&amp;A" in the menu).
     */
    public function test_section_names_escaped_once(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '', 'numsections' => 1]);
        $DB->set_field('course_sections', 'name', 'Q&A', ['course' => $course->id, 'section' => 1]);
        rebuild_course_cache($course->id, true);
        $course = get_course($course->id);
        $context = gallery::context($course, story_library::list(), story_library::sections($course));
        $names = array_column($context['stories'][0]['sections'], 'name');
        $this->assertContains('Q&A', $names);
    }
}
