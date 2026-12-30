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
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\xapi\iri;
use mod_vrroom\xapi\handler;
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
#[\PHPUnit\Framework\Attributes\CoversClass(handler::class)]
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
        // An objective met by the character's goal ending, as a teacher would set for the scripted dialogue too.
        $graph = instance_manager::get_graph((int)$module->id);
        $graph['objectives'][] = ['id' => 'talk', 'type' => 'interact', 'title' => 'Get through security',
            'target' => 'c-officer-goal', 'points' => 1];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $module->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $module->id]);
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
     * Called with the stored characters alone (no formatted copy), prepare_characters() still takes the persona and the
     * goal off, scripted characters too: no caller can pass them to the browser.
     *
     * @return void
     */
    public function test_prepare_characters_alone_takes_persona_and_goal_off(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        $plain = self::character();
        $plain['id'] = 'c-plain';
        $out = host::prepare_characters([self::character(['test' => ['enabled' => true]]), $plain], $fx->cm, null);
        $this->assertCount(2, $out);
        foreach ($out as $character) {
            $this->assertArrayNotHasKey('persona', $character);
            $this->assertArrayNotHasKey('goal', $character);
            $this->assertArrayNotHasKey('test', $character);
        }
        $this->assertSame('vrroomcharacter_test/source', $out[0][host::LAUNCH_KEY]['module']);
        $this->assertArrayNotHasKey(host::LAUNCH_KEY, $out[1]);
        $this->assertSame('hello', $out[1]['dialogue']['start']);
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

    /**
     * A browser statement "interacted" on an object of the activity, from the student.
     *
     * @param \stdClass $fx the fixture
     * @param int $attemptid the attempt
     * @param string $objectid the object id
     * @param string|null $sceneid the room it is in, null for the first
     * @return bool whether the handler stored it
     */
    private function browser_says(\stdClass $fx, int $attemptid, string $objectid, ?string $sceneid = null): bool {
        global $CFG;
        $this->setUser($fx->student);
        $statement = \core_xapi\local\statement::create_from_data((object) [
            'actor' => (object) [
                'objectType' => 'Agent',
                'account' => (object) ['homePage' => $CFG->wwwroot, 'name' => (string)$fx->student->id],
            ],
            'verb' => (object) ['id' => iri::verb_iri('interacted'), 'display' => (object) ['en' => 'interacted']],
            'object' => (object) ['objectType' => 'Activity',
                'id' => iri::for_object((int)$fx->cm->id, 'object', $sceneid ?? $fx->sceneid, $objectid)],
            'context' => (object) ['extensions' => (object) [
                iri::EXT_STATEMENT => \core\uuid::generate(),
                iri::EXT_VOCAB => iri::VOCAB,
                iri::EXT_CHANNEL => 'builtin-3d',
                iri::EXT_ATTEMPT => $attemptid,
            ]],
            'timestamp' => date('c'),
        ]);
        return handler::create('mod_vrroom')->process_statements([$statement])[0];
    }

    /**
     * The server records a brain's goal ending as the scripted bubble's statement would, and the objective it meets
     * is completed.
     *
     * @return void
     */
    public function test_record_ending_meets_the_objective(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $sink = $this->redirectEvents();

        host::record_ending($attempt, 'c-officer', 'goal');

        $row = $DB->get_record('vrroom_events', ['attemptid' => $attempt->id, 'objectid' => 'c-officer-goal'], '*', MUST_EXIST);
        $this->assertSame('interacted', $row->verb);
        $this->assertSame('object', $row->objecttype);
        $this->assertSame($fx->sceneid, $row->sceneid);
        $this->assertEquals(0, $row->clientasserted);
        $this->assertCount(1, array_filter(
            $sink->get_events(),
            fn($e) => $e instanceof \mod_vrroom\event\statement_recorded
        ));
        $evaluation = attempt_manager::evaluate(attempt_manager::get_attempt((int)$attempt->id));
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $evaluation->objectives['talk']['status']);

        // An effort ending is recorded the same way, even with no such ending in the scripted dialogue.
        host::record_ending($attempt, 'c-officer', 'effort');
        $this->assertTrue($DB->record_exists('vrroom_events', ['attemptid' => $attempt->id, 'objectid' => 'c-officer-effort']));
    }

    /**
     * A strategy used in a brain's conversation is stored once for each turn, as a reply that counts would be, and a rule
     * on it moves a meter each time; anything that is not a strategy or a turn is refused.
     *
     * @return void
     */
    public function test_record_strategy_counts_once_a_turn(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        $graph = instance_manager::get_graph((int)$fx->vrroom->id);
        $graph['meters'] = [['id' => 'talk', 'name' => 'Communicator', 'start' => 0, 'min' => 0, 'max' => 10]];
        $graph['rules'] = [['id' => 'asks', 'once' => false, 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
            'id' => 'c-officer-ask-again'], 'actions' => [['do' => 'meter_add', 'meter' => 'talk', 'amount' => 1]]]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);

        foreach (['t1', 't1', 't4'] as $turn) {
            host::record_strategy($attempt, 'c-officer', 'ask-again', $turn);
        }

        $rows = $DB->get_fieldset_select('vrroom_events', 'relatedid', 'attemptid = ? AND objectid = ? ORDER BY id', [$attempt->id,
            'c-officer-ask-again']);
        $this->assertSame(['t1', 't4'], $rows);
        $evaluation = attempt_manager::evaluate(attempt_manager::get_attempt((int)$attempt->id));
        $this->assertEquals(2, $evaluation->meters['talk']);
        // The browser cannot claim a turn of the brain's.
        $this->assertFalse($this->browser_says($fx, (int)$attempt->id, 'c-officer-ask-again'));
        foreach ([['shouted', 't1'], ['goal', 't1'], ['ask-again', ''], ['ask-again', 'a b']] as [$strategy, $turn]) {
            try {
                host::record_strategy($attempt, 'c-officer', $strategy, $turn);
                $this->fail("{$strategy} on '{$turn}' was taken");
            } catch (\invalid_parameter_exception $e) {
                $this->assertStringContainsString($strategy, $e->getMessage());
            }
        }
    }

    /**
     * What a character may point at: its own scene's zones, things and people, not itself, not the thing of a find-it task
     * until it is found, nor somebody who does not talk, and nothing with directions off, for a character that is not there or
     * another activity's attempt.
     *
     * @return void
     */
    public function test_place_ids(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['directions' => true]));
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['zones'][] = ['id' => 'z-door', 'name' => 'Door', 'center' => [0, 1, 0], 'size' => [1, 1, 1]];
        $thing = fn(string $id): array => ['id' => $id, 'kind' => 'hotspot', 'name' => $id, 'position' => [0, 1, 0]];
        array_push($scene['interactables'], $thing('t-vase'), $thing('t-lamp'), $thing('t-coin'), $thing('t-ghost'));
        $scene['characters'][] = array_merge(self::character(), ['id' => 'c-other']);
        $scene['characters'][] = ['id' => 'c-silent', 'name' => 'Jogger', 'place' => ['position' => [0, 0, 0]]];
        // Two zones of house rules: one the scene gives a name as a place, one it does not.
        foreach (['z-bay', 'z-gate'] as $zone) {
            $scene['zones'][] = ['id' => $zone, 'name' => 'A rule', 'center' => [0, 1, 0], 'size' => [1, 1, 1]];
            $scene['houserules'][] = ['id' => 'hr-' . $zone, 'zone' => $zone];
        }
        $scene['places'] = [['id' => 't-lamp', 'hide' => true], ['id' => 'z-gate', 'name' => 'The gate']];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $graph = instance_manager::get_graph((int)$fx->vrroom->id);
        $graph['hidden'][] = 't-ghost';
        array_push(
            $graph['objectives'],
            ['id' => 'o-vase', 'type' => 'interact', 'title' => 'Find the vase', 'target' => 't-vase', 'points' => 1],
            ['id' => 'o-coin', 'type' => 'collect', 'title' => 'Find the coin', 'targets' => ['t-coin'], 'count' => 1,
                'points' => 1],
            ['id' => 'o-other', 'type' => 'interact', 'title' => 'Talk to them', 'target' => 'c-other', 'points' => 1]
        );
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $fx->vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);

        foreach (['an attempt' => $attempt, 'a preview' => null] as $case => $who) {
            $ids = host::place_ids($fx->cm, 'c-officer', $who);
            $this->assertContains('z-door', $ids, $case);
            $this->assertContains('z-gate', $ids, $case);
            $this->assertContains('c-other', $ids, $case);
            foreach (['c-officer', 'c-silent', 't-vase', 't-coin', 't-lamp', 't-ghost', 'z-bay'] as $id) {
                $this->assertNotContains($id, $ids, "{$case}: {$id}");
            }
        }
        // Found: it may be pointed at, for this student only.
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 't-vase'));
        $this->assertContains('t-vase', host::place_ids($fx->cm, 'c-officer', $attempt));
        $this->assertNotContains('t-coin', host::place_ids($fx->cm, 'c-officer', $attempt));
        $this->assertNotContains('t-vase', host::place_ids($fx->cm, 'c-officer', null));

        $this->assertSame([], host::place_ids($fx->cm, 'c-other', $attempt), 'directions off');
        $this->assertSame([], host::place_ids($fx->cm, 'c-nobody', $attempt), 'not in the activity');
        $elsewhere = $this->setup_activity(self::character(['directions' => true]));
        $this->assertSame([], host::place_ids($elsewhere->cm, 'c-officer', $attempt), 'an attempt of another activity');
    }

    /**
     * Where the student is in the story: tasks done (the newest first), things carried, people met, the next open main task for
     * a guide only, and whether a character's own goal still waits. Nothing for a preview or another activity's attempt.
     *
     * @return void
     */
    public function test_story(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['guide' => true]));
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 't-vase', 'kind' => 'hotspot', 'name' => 'The blue vase', 'position' => [0, 1, 0]];
        $scene['characters'][] = array_merge(self::character(), ['id' => 'c-other', 'name' => 'Ana', 'dialogue' => ['start' => 'a',
            'lines' => ['a' => ['text' => 'Listen.', 'replies' => [['text' => 'Yes.', 'end' => 'Told']]]]]]);
        $scene['items'] = [['id' => 'coin', 'name' => 'A coin', 'text' => 'Silver.'], ['id' => 'key', 'name' => 'A key']];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $graph = instance_manager::get_graph((int)$fx->vrroom->id);
        $task = fn(string $id, string $title, string $target, array $more = []): array => $more + ['id' => $id,
            'type' => 'interact', 'title' => $title, 'target' => $target, 'points' => 1, 'required' => true];
        $graph['objectives'] = [
            $task('side', 'A side task', 't-vase', ['required' => false]),
            $task('meet', 'Hear Ana out', 'c-other-Told'),
            $task('find', 'Find the vase', 't-vase'),
            $task('ask', 'Tell the officer', 'c-officer-goal', ['unlock' => ['after' => ['meet', 'find']]]),
            $task('last', 'Say goodbye to Ana', 'c-other-goal', ['unlock' => ['after' => ['ask']]]),
        ];
        $graph['rules'] = [['id' => 'r', 'on' => ['on' => 'objective_completed', 'objective' => 'meet'],
            'actions' => [['do' => 'give', 'item' => 'coin']]]];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $fx->vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);

        $story = host::story($fx->cm, 'c-officer', $attempt);
        $this->assertSame([[], [], [], ''], [$story['done'], $story['carries'], $story['met'], $story['ending']]);
        $this->assertSame('Hear Ana out', $story['next']['title'], 'a side task is not what comes next');
        $this->assertSame(
            ['c-other', 'Ana', true, false],
            [$story['next']['target'], $story['next']['name'], $story['next']['here'], $story['next']['self']]
        );
        $this->assertTrue($story['guide']);
        $this->assertTrue($story['waits']);

        // The thing is found before Ana is heard: the newest first is not the author's order.
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 't-vase'));
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'c-other-Told'));
        $story = host::story($fx->cm, 'c-officer', $attempt);
        $this->assertSame(['Hear Ana out', 'Find the vase', 'A side task'], $story['done']);
        $this->assertSame([['id' => 'coin', 'name' => 'A coin', 'text' => 'Silver.']], $story['carries']);
        $this->assertSame([['name' => 'Ana', 'ending' => 'Told']], $story['met']);
        $this->assertSame(['Tell the officer', true], [$story['next']['title'], $story['next']['self']]);
        $this->assertFalse($story['waits']);

        // Somebody who is no guide is not told what comes next, only who knows it.
        $other = host::story($fx->cm, 'c-other', $attempt);
        $this->assertSame([false, null, true, 'Told'], [$other['guide'], $other['next'], $other['waits'], $other['ending']]);
        $this->assertCount(1, $other['guides']);
        $this->assertSame([], $other['met']);

        $this->assertNull(host::story($fx->cm, 'c-officer', null));
        $this->assertNull(host::story($fx->cm, 'c-nobody', $attempt));
        $elsewhere = $this->setup_activity(self::character(['guide' => true]));
        $this->assertNull(host::story($elsewhere->cm, 'c-officer', $attempt), 'an attempt of another activity');
    }

    /**
     * In a room whose guides speak of it only: its own next task, tasks done and people met; with none open there, the room
     * beyond while its door can be used; the whole story in the other room, as without the setting.
     *
     * @return void
     */
    public function test_story_of_one_room(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['guide' => true]));
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $task = fn(string $id, string $title, string $target, array $more = []): array => $more + ['id' => $id,
            'type' => 'interact', 'title' => $title, 'target' => $target, 'points' => 1, 'required' => true];
        $door = fn(string $id, string $to): array => ['id' => $id, 'kind' => 'portal', 'name' => 'A door', 'position' => [0, 0, 0],
            'target' => ['scene' => $to, 'spawn' => 's']];
        $talk = ['dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hm.', 'replies' => [['text' => 'Yes.',
            'end' => 'Told']]]]]];
        $vase = ['id' => 't-vase', 'kind' => 'hotspot', 'name' => 'The vase', 'position' => [0, 1, 0]];
        $far = ['id' => 'far', 'name' => 'The far land', 'interactables' => [$door('p-back', $scene['id'])],
            'characters' => [array_merge(self::character(['guide' => true]), $talk, ['id' => 'c-far', 'name' => 'Ben'])]] + $scene;
        $scene['guides'] = 'room';
        array_push($scene['interactables'], $vase, $door('p-on', 'far'));
        $scene['characters'][] = array_merge(self::character(), $talk, ['id' => 'c-near', 'name' => 'Ana']);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $second = clone $row;
        unset($second->id);
        [$second->idnumber, $second->name, $second->scenejson] = ['far', 'The far land', json_encode($far)];
        $second->sortorder = (int)$row->sortorder + 1;
        $DB->insert_record('vrroom_scenes', $second);
        $graph = instance_manager::get_graph((int)$fx->vrroom->id);
        $graph['rules'] = [];
        $graph['objectives'] = [
            $task('ben', 'Hear Ben out', 'c-far-Told'),
            $task('vase', 'Find the vase', 't-vase'),
            $task('more', 'Greet Ben again', 'c-far-goal'),
            $task('go', 'Go on', 'p-on', ['unlock' => ['after' => ['ben']]]),
        ];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $fx->vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);

        $story = host::story($fx->cm, 'c-officer', $attempt);
        $this->assertSame(['Find the vase', ''], [$story['next']['title'], $story['onward']]);
        $this->assertSame('Hear Ben out', host::story($fx->cm, 'c-far', $attempt)['next']['title']);

        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 't-vase'));
        $story = host::story($fx->cm, 'c-officer', $attempt);
        $this->assertSame([null, ''], [$story['next'], $story['onward']], 'the door has a task that still waits');

        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'c-near-Told'));
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'c-far-Told', 'far'));
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'p-on'));
        $story = host::story($fx->cm, 'c-officer', $attempt);
        $this->assertSame([null, 'The far land'], [$story['next'], $story['onward']]);
        $this->assertSame(['Go on', 'Find the vase'], $story['done']);
        $this->assertSame([['name' => 'Ana', 'ending' => 'Told']], $story['met']);
        $there = host::story($fx->cm, 'c-far', $attempt);
        $this->assertSame(['Greet Ben again', ''], [$there['next']['title'], $there['onward']]);
        $this->assertSame(['Go on', 'Hear Ben out', 'Find the vase'], $there['done']);
    }

    /**
     * record_ending() refuses a character that is not in the activity and an ending that is not an id, and records
     * nothing for an attempt that is not open.
     *
     * @return void
     */
    public function test_record_ending_refuses_what_is_not_there(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        try {
            host::record_ending($attempt, 'c-nobody', 'goal');
            $this->fail('A character of no scene was accepted');
        } catch (\invalid_parameter_exception $e) {
            $this->assertStringContainsString('c-nobody', $e->getMessage());
        }
        try {
            host::record_ending($attempt, 'c-officer', 'goal/../x');
            $this->fail('An ending that is not an id was accepted');
        } catch (\invalid_parameter_exception $e) {
            $this->assertStringContainsString('ending', $e->getMessage());
        }
        $DB->set_field('vrroom_attempts', 'state', attempt_manager::STATE_FINISHED, ['id' => $attempt->id]);
        host::record_ending($attempt, 'c-officer', 'goal');
        $this->assertFalse($DB->record_exists('vrroom_events', ['attemptid' => $attempt->id, 'objectid' => 'c-officer-goal']));
    }

    /**
     * The browser cannot claim the goal or effort ending of a character a brain runs; with the brain off, the scripted
     * dialogue's goal ending is the browser's to report, as before.
     *
     * @return void
     */
    public function test_browser_cannot_claim_a_brains_ending(): void {
        global $DB;
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;

        $this->assertFalse($this->browser_says($fx, $id, 'c-officer-goal'));
        // Its other endings and the character itself are the browser's, as before.
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer-refused'));
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer'));
        $this->assertFalse($DB->record_exists('vrroom_events', ['attemptid' => $id, 'objectid' => 'c-officer-goal']));

        // The brain gives no config for this character (no AI here): it runs scripted, and its goal is the browser's.
        test_brain::$config = null;
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer-goal'));
        $this->assertTrue($DB->record_exists('vrroom_events', ['attemptid' => $id, 'objectid' => 'c-officer-goal',
            'clientasserted' => 1]));
    }

    /**
     * A talk that asks one of the activity's questions keeps to the script, a brain or not: once the question has been
     * answered its goal is the browser's to report. Not before, and not by another opening, which is the brain's to talk.
     *
     * @return void
     */
    public function test_a_talk_that_asks_may_reach_the_goal(): void {
        $lines = [
            'gap' => ['text' => 'How many?', 'asks' => 3, 'replies' => [['on' => 'right', 'text' => '', 'next' => 'good'],
                ['on' => 'wrong', 'text' => '', 'next' => 'good']]],
            'good' => ['text' => 'Well.', 'replies' => [['text' => 'Bye.', 'end' => 'goal']]],
        ];
        $dialogue = ['start' => 'gap', 'lines' => $lines];
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true], 'dialogue' => $dialogue]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $this->assertFalse($this->browser_says($fx, $id, 'c-officer-goal'), 'not answered yet');
        \mod_vrroom\local\attempt\event_store::record_server($attempt, 'answered', 'question', null, '3', ['fraction' => 0.0]);
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer-goal'));
        $status = array_column(attempt_manager::get_state($attempt)['objectives'], 'status', 'id');
        $this->assertSame('completed', $status['talk']);

        // Another way to the goal, without the question: an answer does not open that one to the browser.
        $dialogue = ['lines' => $lines,
            'start' => [['when' => ['ending' => 'c-officer-refused'], 'line' => 'gap'], ['line' => 'good']]];
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true], 'dialogue' => $dialogue]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        \mod_vrroom\local\attempt\event_store::record_server($attempt, 'answered', 'question', null, '3', ['fraction' => 1.0]);
        $this->assertFalse($this->browser_says($fx, (int)$attempt->id, 'c-officer-goal'));
    }

    /**
     * While the brain says its script stands in for it (it could not talk with this student), the scripted goal is the
     * browser's to report, though the brain still runs the character; and no longer once it says so no more.
     *
     * @return void
     */
    public function test_script_standing_in_may_reach_the_goal(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        test_brain::$standsin = true;
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer-goal'));
        $status = array_column(attempt_manager::get_state($attempt)['objectives'], 'status', 'id');
        $this->assertSame('completed', $status['talk']);
        test_brain::$standsin = false;
        $this->assertFalse($this->browser_says($fx, $id, 'c-officer-goal'));
    }

    /**
     * Two tasks met by the same person's goal, the second open only after another: refused before the opening that leads
     * to it holds, then each of two goals counts for its own task.
     *
     * @return void
     */
    public function test_the_same_goal_twice(): void {
        global $DB;
        $character = self::character(['test' => ['enabled' => true]]);
        $character['dialogue']['start'] = [['when' => ['objective' => 'arrived'], 'line' => 'hello'], ['line' => 'early']];
        $character['dialogue']['lines']['early'] = ['text' => 'Not now.', 'replies' => [['text' => 'Oh.', 'end' => 'Bye']]];
        $fx = $this->setup_activity($character);
        $graph = instance_manager::get_graph((int)$fx->vrroom->id);
        $task = fn(string $id, string $target, array $more = []) => ['id' => $id, 'type' => 'interact', 'title' => $id,
            'target' => $target, 'points' => 1] + $more;
        $graph['objectives'] = [$task('arrived', 'c-officer-Bye'),
            $task('first', 'c-officer-goal', ['unlock' => ['after' => ['arrived']]]),
            $task('second', 'c-officer-goal', ['unlock' => ['after' => ['first']]])];
        $DB->set_field('vrroom', 'graphjson', json_encode($graph), ['id' => $fx->vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $done = fn() => array_keys(array_filter(
            array_column(attempt_manager::get_state($attempt)['objectives'], 'status', 'id'),
            fn($status) => $status === 'completed'
        ));

        host::record_ending($attempt, 'c-officer', 'goal');
        $this->assertSame([], $done(), 'too early');
        host::record_ending($attempt, 'c-officer', 'Bye');
        $this->assertSame(['arrived'], $done());
        host::record_ending($attempt, 'c-officer', 'goal');
        $this->assertSame(['arrived', 'first'], $done());
        host::record_ending($attempt, 'c-officer', 'goal');
        $this->assertSame(['arrived', 'first', 'second'], $done());
    }

    /**
     * The teacher's switch for the whole room: scripted, no character talks through its brain and the script's goal is the
     * browser's to report; the cards stay as they are, so switching back brings the brains back.
     *
     * @return void
     */
    public function test_room_switch_keeps_every_character_scripted(): void {
        global $DB;
        $character = self::character(['test' => ['enabled' => true]]);
        $fx = $this->setup_activity($character);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->assertNotNull(host::brain_for($fx->cm, $character, $attempt), 'on unless switched off');

        // A room edited by hand, which saving the activity's settings leaves as it is.
        $DB->set_field('vrroom', 'customised', 1, ['id' => $fx->vrroom->id]);
        $data = (object)['instance' => $fx->vrroom->id, 'coursemodule' => $fx->cm->id, 'characterai' => 0];
        instance_manager::update_instance((object)((array)$data + ['customised' => 1] + (array)$fx->vrroom));
        $this->assertEquals(0, $DB->get_field('vrroom', 'characterai', ['id' => $fx->vrroom->id]));
        $this->assertNull(host::brain_for($fx->cm, $character, $attempt));
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'c-officer-goal'));

        $DB->set_field('vrroom', 'characterai', 1, ['id' => $fx->vrroom->id]);
        $this->assertNotNull(host::brain_for($fx->cm, $character, $attempt));
    }

    /**
     * Bug (2026-12-23): the teacher switches while a student plays. The page goes on as it was loaded, so the server takes the
     * goal the way that page reaches it, until the student loads the page again.
     *
     * @return void
     */
    public function test_a_loaded_page_keeps_its_mode_when_the_switch_turns(): void {
        global $DB;
        $character = self::character(['test' => ['enabled' => true]]);
        $fx = $this->setup_activity($character);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $load = fn() => config_builder::build($fx->cm, $fx->context, $fx->vrroom, $attempt, $fx->student);
        $switch = fn(int $on) => $DB->set_field('vrroom', 'characterai', $on, ['id' => $fx->vrroom->id]);

        // Loaded scripted, then switched to the AI: the page still plays the script, and its goal counts.
        $switch(0);
        $load();
        $switch(1);
        $this->assertTrue($this->browser_says($fx, $id, 'c-officer-goal'), 'the page plays the script');
        $status = array_column(attempt_manager::get_state($attempt)['objectives'], 'status', 'id');
        $this->assertSame('completed', $status['talk']);
        // Loaded again, the brain talks and its goal is the server's; also after a switch to the script.
        $load();
        $this->assertFalse($this->browser_says($fx, $id, 'c-officer-goal'));
        $switch(0);
        $this->assertFalse($this->browser_says($fx, $id, 'c-officer-goal'), 'the page talks through the brain');
    }

    /**
     * A brain that reads the script aloud is named in the launch data, whatever the room's switch says; a module that is not
     * its own is not.
     *
     * @return void
     */
    public function test_reader_in_the_launch_data(): void {
        global $DB;
        $fx = $this->setup_activity(self::character());
        $reader = fn() => config_builder::build($fx->cm, $fx->context, $fx->vrroom, null, $fx->student)['reader'];
        $this->assertNull($reader());
        test_brain::$reader = ['module' => 'vrroomcharacter_test/reader', 'config' => ['pace' => 145]];
        $DB->set_field('vrroom', 'characterai', 0, ['id' => $fx->vrroom->id]);
        $this->assertEquals(['module' => 'vrroomcharacter_test/reader', 'config' => (object)['pace' => 145]], $reader());
        test_brain::$reader['module'] = 'core/ajax';
        $this->assertNull($reader());
        $this->assertDebuggingCalled();
    }

    /**
     * The attempt's state and the launch data name the endings the server recorded itself, and only those, so that the
     * page can do what they do in the room.
     *
     * @return void
     */
    public function test_state_names_the_servers_endings(): void {
        $fx = $this->setup_activity(self::character(['test' => ['enabled' => true]]));
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->assertTrue($this->browser_says($fx, (int)$attempt->id, 'c-officer-refused'));
        host::record_ending($attempt, 'c-officer', 'goal');

        $state = \core_external\external_api::clean_returnvalue(
            \mod_vrroom\external\get_attempt_state::execute_returns(),
            \mod_vrroom\external\get_attempt_state::execute((int)$attempt->id)
        );
        $this->assertCount(1, $state['serverendings']);
        $this->assertSame('c-officer-goal', $state['serverendings'][0]['id']);
        $this->assertSame($fx->sceneid, $state['serverendings'][0]['scene']);
        $this->assertSame('', $state['serverendings'][0]['related']);

        // A strategy the server heard, with the turn it was used on.
        host::record_strategy($attempt, 'c-officer', 'ask-again', 't7');
        $endings = \mod_vrroom\local\attempt\event_store::server_endings((int)$attempt->id);
        $this->assertSame(['c-officer-goal', 'c-officer-ask-again'], array_column($endings, 'id'));
        $this->assertSame('t7', $endings[1]['related']);
    }

    /**
     * mod_vrroom's privacy metadata names the brains' own data, and deleting attempts hands their ids to the brains
     * (none installed here: it does nothing and does not fail).
     *
     * @return void
     */
    public function test_privacy_links_the_brains(): void {
        // The delete reaches each installed brain's delete_attempts_data(), which may write.
        $this->resetAfterTest();
        $collection = \mod_vrroom\privacy\provider::get_metadata(new \core_privacy\local\metadata\collection('mod_vrroom'));
        $links = array_filter(
            $collection->get_collection(),
            fn($item) => $item instanceof \core_privacy\local\metadata\types\plugintype_link
        );
        $this->assertSame(['vrroomcharacter'], array_values(array_map(fn($item) => $item->get_name(), $links)));
        \mod_vrroom\local\attempt\event_store::delete_for_attempts([123456789]);
        $this->assertTrue(interface_exists(\mod_vrroom\privacy\vrroomcharacter_provider::class));
    }

    /**
     * The editor's AI cards: one per enabled brain with fields, each field checked; a field that cannot be drawn is
     * left out, and a brain switched off or with no fields gives no card.
     *
     * @return void
     */
    public function test_editor_cards(): void {
        $this->resetAfterTest();
        $this->assertSame([], host::editor_cards(), 'no fields, no card');
        test_brain::$fields = [
            ['name' => 'enabled', 'type' => 'checkbox', 'label' => 'Talks freely', 'default' => 1],
            ['name' => 'effort', 'type' => 'number', 'label' => 'Turns', 'min' => 0, 'max' => 50],
            ['name' => 'voice', 'type' => 'select', 'label' => 'Voice', 'options' => ['a' => 'Alto', 'b' => 'Bass'],
                'default' => 'b'],
            ['name' => 'opening', 'type' => 'textarea', 'label' => '<b>Opening</b>'],
            ['name' => 'goals', 'type' => 'goals', 'label' => 'Goals', 'max' => 99, 'maxlength' => 120, 'default' => 'x',
                'leads' => 3],
            ['name' => 'few', 'type' => 'goals', 'max' => 0, 'maxlength' => 5000],
            ['name' => 'wants', 'type' => 'wants', 'label' => 'Wants', 'maxlength' => 300, 'default' => 'x'],
            ['name' => 'Bad Name', 'type' => 'text'],
            ['name' => 'colour', 'type' => 'colour'],
            ['name' => 'empty', 'type' => 'select', 'options' => []],
        ];
        $cards = host::editor_cards();
        $this->assertCount(1, $cards);
        $this->assertSame('test', $cards[0]['key']);
        $this->assertSame(
            ['enabled', 'effort', 'voice', 'opening', 'goals', 'few', 'wants'],
            array_column($cards[0]['fields'], 'name')
        );
        [$enabled, $effort, $voice, $opening, $goals, $few, $wants] = $cards[0]['fields'];
        $this->assertTrue($enabled['default']);
        $this->assertSame(0, $effort['default']);
        $this->assertSame(50, $effort['max']);
        $this->assertSame('b', $voice['default']);
        $this->assertSame([['value' => 'a', 'label' => 'Alto'], ['value' => 'b', 'label' => 'Bass']], $voice['options']);
        $this->assertSame('Opening', $opening['label']);
        $this->assertSame(1000, $opening['maxlength']);
        $this->assertSame(
            ['name' => 'goals', 'type' => 'goals', 'label' => 'Goals', 'help' => '', 'max' => 20, 'maxlength' => 120,
                'leads' => 3, 'leadlength' => 200, 'default' => []],
            $goals
        );
        $this->assertSame([1, 1000, 0], [$few['max'], $few['maxlength'], $few['leads']]);
        $this->assertSame(
            ['name' => 'wants', 'type' => 'wants', 'label' => 'Wants', 'help' => '', 'maxlength' => 300, 'default' => []],
            $wants
        );

        host::set_brains_for_testing(['test' => [new test_brain(), false]]);
        $this->assertSame([], host::editor_cards(), 'switched off, no card');
    }
    /**
     * A brain's links go into the activity's navigation after Reports (vrroom_extend_settings_navigation(); DESIGN
     * vrroomcharacter_ai "Navigation nodes": core runs no navigation hook on a module's pages, so the AI transcripts
     * link never showed). A switched-off brain adds none; a brain that throws is skipped with a debugging message and the
     * others' links still show.
     */
    public function test_navigation_nodes(): void {
        global $CFG, $PAGE;
        require_once($CFG->dirroot . '/mod/vrroom/lib.php');
        $fixture = $this->setup_activity(self::character());
        $url = new \moodle_url('/mod/vrroom/character/test/page.php', ['id' => $fixture->cm->id]);
        test_brain::$nodes = [
            ['key' => 'vrroomcharacter_test_page', 'text' => 'Test conversations', 'url' => $url,
                'icon' => new \pix_icon('i/report', '')],
            ['key' => '', 'text' => 'No key', 'url' => $url],
        ];
        $failing = new class extends test_brain {
            /**
             * Always fails.
             *
             * @param \cm_info $cm the activity
             * @return array[]
             */
            public function navigation_nodes(\cm_info $cm): array {
                throw new \coding_exception('navigation fails');
            }
        };
        $navigation = function () use ($fixture, &$PAGE): \navigation_node {
            $PAGE = new \moodle_page();
            $PAGE->set_cm($fixture->cm);
            $PAGE->set_url('/mod/vrroom/view.php', ['id' => $fixture->cm->id]);
            $node = \navigation_node::create('Activity');
            vrroom_extend_settings_navigation(new \settings_navigation($PAGE), $node);
            return $node;
        };

        host::set_brains_for_testing(['failing' => $failing, 'test' => new test_brain()]);
        $node = $navigation();
        $this->assertDebuggingCalledCount(2);
        $found = $node->find('vrroomcharacter_test_page', \navigation_node::TYPE_SETTING);
        $this->assertNotFalse($found);
        $this->assertSame('Test conversations', $found->text);
        $this->assertSame($url->out(false), $found->action->out(false));
        $this->assertSame('i/report', $found->icon->pix);
        $keys = $node->get_children_key_list();
        $this->assertSame(
            array_search('mod_vrroom_reports', $keys) + 1,
            array_search('vrroomcharacter_test_page', $keys),
            'right after Reports'
        );
        $this->assertCount(1, array_filter($keys, fn($key) => str_starts_with((string)$key, 'vrroomcharacter_')));

        host::set_brains_for_testing(['test' => [new test_brain(), false]]);
        $this->assertFalse($navigation()->find('vrroomcharacter_test_page', \navigation_node::TYPE_SETTING), 'switched off');
    }

    /**
     * A brain's message on the activity page is for those who may see the reports: a teacher gets it, a student never does.
     * No message, a brain switched off and a brain that throws give none.
     */
    public function test_activity_notices(): void {
        $fx = $this->setup_activity(self::character());
        $teacher = $this->getDataGenerator()->create_and_enrol($fx->course, 'editingteacher');
        test_brain::$notice = '<a href="#">Two goals look hard to reach</a>';

        $this->setUser($teacher);
        $this->assertSame([test_brain::$notice], host::activity_notices($fx->cm));
        $this->setUser($fx->student);
        $this->assertSame([], host::activity_notices($fx->cm), 'a student sees it');

        $this->setUser($teacher);
        $failing = new class extends test_brain {
            /**
             * Always fails.
             *
             * @param \cm_info $cm the activity
             * @return string
             */
            public function activity_notice(\cm_info $cm): string {
                throw new \coding_exception('notice fails');
            }
        };
        host::set_brains_for_testing(['failing' => $failing, 'test' => new test_brain()]);
        $this->assertSame([test_brain::$notice], host::activity_notices($fx->cm), 'the others still show');
        $this->assertDebuggingCalled();
        host::set_brains_for_testing(['test' => [new test_brain(), false]]);
        $this->assertSame([], host::activity_notices($fx->cm), 'switched off');
        host::set_brains_for_testing(['test' => new test_brain()]);
        test_brain::$notice = '';
        $this->assertSame([], host::activity_notices($fx->cm), 'nothing to say');
    }

    /**
     * A brain older than a goal's right answer and a person's wants does not refuse them; one with a field for the wants is
     * asked about them, and what else is wrong is still said.
     */
    public function test_an_older_brain_does_not_refuse_newer_keys(): void {
        test_brain::$check = function (array $character): array {
            $goals = $character['test']['goals'] ?? [];
            return array_merge(
                array_key_exists('wants', $character['test']) ? ['wants?'] : [],
                array_filter($goals, fn($goal) => array_key_exists('right', $goal)) ? ['right?'] : [],
                array_filter($goals, fn($goal) => $goal['text'] === '') ? ['Empty goal.'] : []
            );
        };
        $character = self::character(['test' => [
            'enabled' => true,
            'goals' => [['id' => 'g1', 'text' => 'Says how often', 'right' => 'twice a day']],
            'wants' => [['text' => 'To go home.']],
        ]]);
        test_brain::$fields = [['name' => 'goals', 'type' => 'goals', 'leads' => 3]];
        $this->assertSame([], host::validate_character($character, 'c'));

        $broken = $character;
        $broken['test']['goals'][] = ['id' => 'g2', 'text' => ''];
        $this->assertSame(['c: Empty goal.'], host::validate_character($broken, 'c'));

        test_brain::$fields = [
            ['name' => 'goals', 'type' => 'goals'],
            ['name' => 'wants', 'type' => 'wants'],
        ];
        $this->assertSame(['c: wants?'], host::validate_character($character, 'c'));
    }

    /**
     * Goals and last lines are kept in the room as they are, and never reach the viewer: also not from the key of a brain
     * that is not installed here, which stays in the room.
     */
    public function test_goals_are_kept_and_never_sent(): void {
        $lists = [
            'goals' => [
                ['id' => 'g1', 'text' => 'Asks about the tray', 'right' => 'tray nine'],
                ['id' => 'g2', 'text' => 'Says thanks', 'optional' => true, 'opening' => 'hello'],
            ],
            'closing' => [['text' => 'The key is under the mat.', 'opening' => 'hello']],
            'wants' => [['text' => 'An empty queue.']],
        ];
        $character = self::character([
            'test' => ['enabled' => true] + $lists,
            'elsewhere' => ['enabled' => true] + $lists,
        ]);
        $fx = $this->setup_activity($character);
        $scene = instance_manager::get_scenes((int)$fx->vrroom->id)[0];
        $this->assertSame($lists['goals'], $scene['characters'][0]['test']['goals']);
        $this->assertSame($lists['closing'], $scene['characters'][0]['elsewhere']['closing']);
        $this->assertSame($lists['wants'], $scene['characters'][0]['test']['wants']);
        $this->assertSame([], host::validate_character($character, 'characters[0]'));

        $sent = $this->launched_character($fx);
        $this->assertArrayNotHasKey('test', $sent);
        $this->assertArrayNotHasKey('elsewhere', $sent);
        $json = json_encode($sent);
        $this->assertStringNotContainsString('Asks about the tray', $json);
        $this->assertStringNotContainsString('under the mat', $json);
        $this->assertStringNotContainsString('tray nine', $json);
        $this->assertStringNotContainsString('An empty queue', $json);
    }
}
