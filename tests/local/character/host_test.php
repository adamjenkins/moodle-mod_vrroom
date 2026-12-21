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

namespace mod_vrroom\local\character;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\scene\scene_validator;
use vrroomcharacter_test\brain as test_brain;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/character/test_brain.php');

/**
 * Tests of mod_vrroom's side of character brains: the scene check, the launch config (DESIGN vrroomcharacter_ai).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(host::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(brain::class)]
final class host_test extends \advanced_testcase {
    /** @var string The persona of the fixture's character. */
    private const PERSONA = 'You are a tired airport security officer who has seen every trick in the book.';

    /** @var string The goal of the fixture's character. */
    private const GOAL = 'The student explains the laptop must come out of the bag and puts it in a separate tray.';

    /**
     * Use the test brain in place of the installed ones.
     */
    protected function setUp(): void {
        parent::setUp();
        test_brain::reset();
        host::set_brains_for_testing(['test' => new test_brain()]);
    }

    /**
     * Back to the installed brains.
     */
    protected function tearDown(): void {
        host::set_brains_for_testing(null);
        test_brain::reset();
        parent::tearDown();
    }

    /**
     * A character with a scripted dialogue that ends in "goal", and the brain key given.
     *
     * @param array $extra keys to add (the brain's `test`, another plugin's `ai`)
     * @return array
     */
    private static function character(array $extra = []): array {
        return $extra + [
            'id' => 'c-officer',
            'name' => 'Security officer',
            'place' => ['position' => [1, 0, 2], 'yaw' => 0],
            'persona' => self::PERSONA,
            'goal' => self::GOAL,
            'dialogue' => [
                'start' => 'hello',
                'lines' => [
                    'hello' => ['text' => 'Laptops out, please.', 'replies' => [
                        ['text' => 'Here it is.', 'end' => 'goal'],
                        ['text' => 'Why?', 'end' => 'refused'],
                    ]],
                ],
            ],
        ];
    }

    /**
     * A course, an activity whose first scene has the character, and an enrolled student.
     *
     * @param array $character the character to put in the scene
     * @return \stdClass course, vrroom, cm, context, student, sceneid
     */
    private function setup_activity(array $character): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', [
            'course' => $course->id,
            'stations' => [
                ['title' => 'Vase', 'text' => '<p>Vase</p>', 'questionbankentryid' => 0, 'required' => 1, 'points' => 1,
                    'mediatype' => 'none'],
            ],
        ]);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['characters'] = [$character];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $cm = get_fast_modinfo($course)->get_cm($module->cmid);
        return (object) [
            'course' => $course,
            'vrroom' => $vrroom,
            'cm' => $cm,
            'context' => \context_module::instance($cm->id),
            'student' => $generator->create_and_enrol($course, 'student'),
            'sceneid' => (string)$scene['id'],
        ];
    }

    /**
     * The launch data's character, for a student's attempt.
     *
     * @param \stdClass $fx the fixture
     * @return array
     */
    private function launched_character(\stdClass $fx): array {
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $config = config_builder::build($fx->cm, $fx->context, $fx->vrroom, $attempt, $fx->student);
        foreach ($config['scenes'] as $scene) {
            foreach ($scene['characters'] ?? [] as $character) {
                if (($character['id'] ?? '') === 'c-officer') {
                    return $character;
                }
            }
        }
        $this->fail('The character is not in the launch data');
    }

    /**
     * The brain checks its own key; another plugin's key, not installed here, is kept and is no error.
     *
     * @return void
     */
    public function test_validate_delegates_the_brains_key_and_ignores_unknown_keys(): void {
        $this->resetAfterTest();
        test_brain::$errors = ['the level must be A1 to C2'];
        $errors = host::validate_character(self::character(['test' => ['enabled' => true]]), 'characters[0]');
        $this->assertSame(['characters[0]: the level must be A1 to C2'], $errors);

        // No `test` key: the brain is not asked.
        $this->assertSame([], host::validate_character(self::character(), 'characters[0]'));

        // A key of a plugin that is not installed (`ai` on a site without vrroomcharacter_ai) is no error.
        test_brain::reset();
        $character = self::character(['ai' => ['enabled' => true, 'effort' => 'not checked here']]);
        $this->assertSame([], host::validate_character($character, 'characters[0]'));

        // A brain that throws gives one error, not an exception.
        test_brain::$throws = true;
        $errors = host::validate_character(self::character(['test' => []]), 'characters[0]');
        $this->assertCount(1, $errors);
        $this->assertStringStartsWith('characters[0]: ', $errors[0]);
        $this->assertDebuggingCalled();
    }

    /**
     * The scene check runs the brain on the character, and a scene with an unknown plugin's key loads.
     *
     * @return void
     */
    public function test_scene_validator_calls_the_brain(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        $scene = instance_manager::get_scenes((int)$fx->vrroom->id)[0];
        $this->assertSame([], scene_validator::validate($scene));

        test_brain::$errors = ['bad effort'];
        $this->assertContains('characters[0]: bad effort', scene_validator::validate($scene));

        // Without the brain installed, the same key (and another plugin's `ai`) is kept and is no error.
        host::set_brains_for_testing([]);
        $scene['characters'][0]['ai'] = ['enabled' => true];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * A character the brain runs gets its launch config and module; its persona, goal and brain key never reach the
     * browser.
     *
     * @return void
     */
    public function test_launch_config_reaches_the_viewer_without_persona_or_goal(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true, 'secret' => 'x']]));
        $character = $this->launched_character($fx);

        $this->assertSame([
            'name' => 'test',
            'module' => 'vrroomcharacter_test/source',
            'config' => ['opening' => 'Next, please.', 'speech' => false],
        ], $character[host::LAUNCH_KEY]);
        $this->assertArrayNotHasKey('persona', $character);
        $this->assertArrayNotHasKey('goal', $character);
        $this->assertArrayNotHasKey('test', $character);
        $json = json_encode($character);
        $this->assertStringNotContainsString('tired airport security officer', $json);
        $this->assertStringNotContainsString('separate tray', $json);
        // The brain was asked with the student's attempt.
        $this->assertNotNull(test_brain::$calls[0][1]);
        // The scripted dialogue is still there, the fallback.
        $this->assertSame('hello', $character['dialogue']['start']);
    }

    /**
     * The character stays scripted when its key says off, the brain is switched off, throws, names another plugin's
     * module, or puts the persona or goal in its config.
     *
     * @return void
     */
    public function test_character_stays_scripted_when_the_brain_cannot_run_it(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => false]]));
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $this->launched_character($fx));

        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        host::set_brains_for_testing(['test' => [new test_brain(), false]]);
        $character = $this->launched_character($fx);
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $character);
        // Switched off, its key is still taken off: the browser never gets the brain's settings.
        $this->assertArrayNotHasKey('test', $character);

        host::set_brains_for_testing(['test' => new test_brain()]);
        test_brain::$throws = true;
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $this->launched_character($fx));
        $this->assertDebuggingCalled();

        test_brain::reset();
        test_brain::$module = 'mod_vrroom/viewer';
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $this->launched_character($fx));
        $this->assertDebuggingCalled();

        test_brain::reset();
        test_brain::$config = ['opening' => 'Hi', 'hint' => self::GOAL];
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $this->launched_character($fx));
        $this->assertDebuggingCalled();

        // One sentence of the persona is enough to refuse it.
        $sentence = 'Remember: you are a tired airport security officer who has seen every trick in the book.';
        test_brain::$config = ['prompt' => $sentence];
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $this->launched_character($fx));
        $this->assertDebuggingCalled();
    }

    /**
     * The installed brains are found by the plugin manager; with none installed there are none, and the type is
     * registered with its folder.
     *
     * @return void
     */
    public function test_the_type_is_registered(): void {
        host::set_brains_for_testing(null);
        $types = \core_component::get_plugin_types();
        $this->assertArrayHasKey('vrroomcharacter', $types);
        $this->assertSame(\core_component::get_component_directory('mod_vrroom') . '/character', $types['vrroomcharacter']);
        foreach (host::installed() as $name => $brain) {
            $this->assertInstanceOf(brain::class, $brain);
            $this->assertSame($name, $brain->name());
        }
        $this->assertSame('test', (new test_brain())->name());
        $this->assertSame([], (new test_brain())->editor_fields());
    }
}
