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

namespace mod_vrroom\local\story;

/**
 * Tests of the story checker (dev-docs mavr moodle-mod_vrroom/DESIGN-story-checker.md): no alarms on the showcase
 * rooms that work, and the problem each deliberately broken copy of the airport has.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(checker::class)]
final class checker_test extends \basic_testcase {
    /**
     * A showcase activity as exported from the 5.3 test site.
     *
     * @param int $cmid
     * @return array ['scenes' => array, 'graph' => array]
     */
    private static function showcase(int $cmid): array {
        return json_decode(file_get_contents(__DIR__ . "/../../fixtures/story/showcase-cm$cmid.json"), true);
    }

    /**
     * The problems of a story, as "severity code ref,ref" lines (notices left out unless asked).
     *
     * @param array $story
     * @param bool $notices
     * @return string[]
     */
    private static function found(array $story, bool $notices = false): array {
        $lines = [];
        foreach (checker::check($story['scenes'], $story['graph']) as $problem) {
            if ($problem['severity'] === 'notice' && !$notices) {
                continue;
            }
            $lines[] = $problem['severity'] . ' ' . $problem['code'] . ' '
                . implode(',', array_map(fn($ref) => $ref['kind'] . ':' . $ref['id'], $problem['refs']));
        }
        return $lines;
    }

    /**
     * A house rule of the airport copy.
     *
     * @param array $story
     * @param string $id
     * @return array reference
     */
    private static function &houserule(array &$story, string $id): array {
        foreach ($story['scenes'][0]['houserules'] as &$rule) {
            if ($rule['id'] === $id) {
                return $rule;
            }
        }
        throw new \coding_exception('no house rule ' . $id);
    }

    /**
     * A character of the airport copy.
     *
     * @param array $story
     * @param string $id
     * @return array reference
     */
    private static function &person(array &$story, string $id): array {
        foreach ($story['scenes'][0]['characters'] as &$character) {
            if ($character['id'] === $id) {
                return $character;
            }
        }
        throw new \coding_exception('no character ' . $id);
    }

    /** @var string[] What the working airport (cm 1146) is told, and why each is right. */
    const AIRPORT = [
        // The security lane lies inside the landside hall; the two rules are never in force together (the lane's
        // rule is cleared by checking in, the hall's comes into force only after security, which needs the check-in).
        'warning zone_nested houserule:hr-checkin-first,houserule:hr-no-return,zone:security_lane,zone:landside',
        // The gate agent's "closed" opening needs the departure time to have come, but the departure ends the
        // attempt (missed flight) at that moment, and with time pressure off it never comes.
        'warning start_never person:c-airport-gate-agent,line:c-airport-gate-agent/closed',
    ];

    public function test_working_showcase_rooms(): void {
        $this->assertSame(self::AIRPORT, self::found(self::showcase(1146)));
        $this->assertSame([], self::found(self::showcase(1292)), 'campground');
        $this->assertSame([], self::found(self::showcase(1147)), 'fire station');
    }

    public function test_every_room_fixture_without_an_error(): void {
        $files = glob(__DIR__ . '/../../fixtures/rooms-2026-12-13/*.json');
        $this->assertNotEmpty($files);
        foreach ($files as $file) {
            $fixture = json_decode(file_get_contents($file), true);
            $scenes = array_map(fn($scene) => $scene['scene'] ?? $scene, $fixture['scenes']);
            $this->assertSame([], self::found(['scenes' => $scenes, 'graph' => $fixture['graph']]), basename($file));
        }
    }

    public function test_no_return_from_the_start_boxes_the_student_in(): void {
        $story = self::showcase(1146);
        self::houserule($story, 'hr-no-return')['from'] = [];
        $found = self::found($story);
        $this->assertContains('error boxed_start houserule:hr-no-return,spot:s-start', $found);
        $this->assertContains('error boxed_nested houserule:hr-checkin-first,houserule:hr-no-return', $found);
        $this->assertContains('error task_unreachable objective:talk-checkin-agent-checked-in', $found);
    }

    public function test_the_airport_seats_in_its_closed_halls_are_notices(): void {
        // The gate seats stand in the airside hall, closed until security, and the landside benches in the landside
        // hall, closed after it. The viewer refuses them while closed (MAVR Overseer 2026-12-15: a student could sit
        // their way into either hall), so each is a notice, not a warning.
        $found = self::found(self::showcase(1146), true);
        $this->assertContains('notice arrival_closed houserule:hr-security,zone:airside', $found);
        $this->assertContains('notice arrival_closed houserule:hr-no-return,zone:landside', $found);
    }

    public function test_a_pole_landing_in_a_closed_zone(): void {
        // The fire station with its helmet rule's zone moved over the foot of the fire pole (vrroom/fire-station
        // slides: fire_pole, bottom [1.6, 0, -0.5]): the pole would set the student down in a zone closed until they
        // have a helmet, so the viewer refuses it then (houserules.js refuses()): a notice. The working fire
        // station's zone lies away from the pole (test_working_showcase_rooms). The rule is
        // kept in force for good: the walk takes the helmet at once (nothing makes taking it risky), so as it stands
        // the rule is never in force in a walked state.
        $story = self::showcase(1147);
        self::houserule($story, 'hr-helmet')['until'] = [];
        $story['scenes'][0]['zones'][0]['center'] = [1.6, 1.15, -0.5];
        $story['scenes'][0]['zones'][0]['size'] = [3, 2.7, 3];
        $found = self::found($story, true);
        $this->assertContains('notice arrival_closed houserule:hr-helmet,zone:engine_bay', $found);
        $problem = self::problem($story, 'arrival_closed');
        $this->assertStringContainsString(
            'the pole "fire pole" comes down inside Helmet in the engine bay',
            $problem['message']
        );
    }

    public function test_seats_in_a_closed_zone(): void {
        // The helmet rule's zone moved over the three benches by the door (their standing points, z 6.8 to 7.55): sitting on
        // one would set the student down inside it, so the viewer refuses them while the rule is in force. One notice
        // for the three, naming them. In force for good, as above.
        $story = self::showcase(1147);
        self::houserule($story, 'hr-helmet')['until'] = [];
        $story['scenes'][0]['zones'][0]['center'] = [6.2, 1.15, 7.1];
        $story['scenes'][0]['zones'][0]['size'] = [3.4, 2.7, 1.6];
        $found = self::found($story, true);
        $this->assertContains('notice arrival_closed houserule:hr-helmet,zone:engine_bay', $found);
        $this->assertCount(1, array_filter($found, fn($line) => str_contains($line, 'arrival_closed')));
        $this->assertStringContainsString(
            '3 seats (bench 1, bench 2, bench 3) stand inside Helmet in the engine bay',
            self::problem($story, 'arrival_closed')['message']
        );
    }

    /**
     * The first problem of a story with a code.
     *
     * @param array $story
     * @param string $code
     * @return array
     */
    private static function problem(array $story, string $code): array {
        foreach (checker::check($story['scenes'], $story['graph']) as $problem) {
            if ($problem['code'] === $code) {
                return $problem;
            }
        }
        throw new \coding_exception('no problem ' . $code);
    }

    public function test_security_without_check_in_is_a_dead_end(): void {
        // The cm 1146 shape of d3f9a3f: let through security before checking in, the student is closed out of the
        // landside hall where the check-in desk is, and both the lane and the hall can be closed together.
        $story = self::showcase(1146);
        self::person($story, 'c-airport-security-officer')['dialogue']['start'] = 'hello';
        $problems = checker::check($story['scenes'], $story['graph']);
        $codes = array_column($problems, 'code');
        $this->assertContains('dead_end', $codes);
        $this->assertContains('boxed_nested', $codes);
        $dead = array_values(array_filter($problems, fn($p) => $p['code'] === 'dead_end'))[0];
        $this->assertSame([['kind' => 'objective', 'id' => 'talk-checkin-agent-checked-in']], $dead['refs']);
        $this->assertMatchesRegularExpression('/Security officer: (Through security|Hand search)/', $dead['message']);
        $this->assertStringContainsString('Check in for your flight', $dead['message']);
    }

    public function test_a_deadline_before_boarding(): void {
        $story = self::showcase(1146);
        $story['scenes'][0]['clock']['times'] = ['boarding' => 8, 'departure' => 5];
        $gate = &self::person($story, 'c-airport-gate-agent');
        $gate['dialogue']['start'] = array_values(array_filter($gate['dialogue']['start'], fn($e) => $e['line'] !== 'early'));
        unset($gate);
        $this->assertContains('error deadline_first objective:ready,objective:board', self::found($story));
    }

    public function test_a_start_that_never_holds(): void {
        $story = self::showcase(1146);
        self::person($story, 'c-airport-gate-agent')['dialogue']['start'][0]['when'] =
            ['all' => [['time' => 'boarding', 'is' => 'before'], ['time' => 'boarding', 'is' => 'after']]];
        $this->assertContains(
            'warning start_never person:c-airport-gate-agent,line:c-airport-gate-agent/all_set',
            self::found($story)
        );
    }

    /**
     * A small story: Nerys sends the student to the lamp; who lights it has done the last task, and a rule's action follows.
     *
     * @param string $last the last rule's action
     * @param array $lamp more of the lamp's task
     * @return array ['scenes' => array, 'graph' => array]
     */
    private static function lamp_story(string $last, array $lamp = []): array {
        $bye = fn(string $text): array => ['text' => $text, 'replies' => [['text' => 'Bye', 'end' => 'Told']]];
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => [['id' => 'x-lamp', 'kind' => 'hotspot', 'name' => 'Lamp', 'position' => [2, 1, 2]]],
            'characters' => [
                ['id' => 'nerys', 'name' => 'Nerys', 'place' => ['position' => [1, 0, 1]],
                    'dialogue' => ['start' => 'hello', 'lines' => ['hello' => $bye('Light the lamp!')]]],
                ['id' => 'ama', 'name' => 'Ama', 'place' => ['position' => [3, 0, 1]], 'dialogue' => ['start' => [
                    ['when' => ['objective' => 'light'], 'line' => 'after'],
                    ['when' => ['objective' => 'ask'], 'line' => 'hurry'],
                    ['line' => 'hello'],
                ], 'lines' => ['hello' => ['text' => 'Hi.'], 'hurry' => ['text' => 'Hurry!'], 'after' => ['text' => 'Done!']]]],
            ]];
        return ['scenes' => [$scene], 'graph' => ['schema' => 'vrroom-graph/1', 'objectives' => [
            ['id' => 'ask', 'type' => 'interact', 'title' => 'Ask Nerys', 'target' => 'nerys-Told', 'required' => true],
            $lamp + ['id' => 'light', 'type' => 'interact', 'title' => 'Light the lamp', 'target' => 'x-lamp',
                'required' => true, 'unlock' => ['after' => ['ask']]],
        ], 'rules' => [['id' => 'r', 'on' => ['on' => 'objective_completed', 'objective' => 'light'],
            'actions' => [['do' => $last]]]]]];
    }

    /**
     * Between two tasks the student may talk to anybody: an opening for that moment is used, whatever kind the next task is.
     */
    public function test_an_opening_between_two_tasks_is_used(): void {
        $collect = ['type' => 'collect', 'targets' => ['x-lamp'], 'count' => 1];
        foreach ([[], $collect] as $lamp) {
            $this->assertSame(
                ['warning start_never person:ama,line:ama/after'],
                self::found(self::lamp_story('end_attempt', $lamp)),
                'the visit ends with the lamp, so only what is said after it is never heard'
            );
        }
    }

    /**
     * An opening for whoever still has a thing that a later deed takes away is used too.
     */
    public function test_an_opening_while_one_has_a_thing_is_used(): void {
        $story = self::lamp_story('show');
        $story['scenes'][0]['items'] = [['id' => 'oil', 'name' => 'Oil']];
        $story['scenes'][0]['characters'][1]['dialogue']['start'] = [['when' => ['has' => 'oil'], 'line' => 'hurry'],
            ['line' => 'hello']];
        unset($story['scenes'][0]['characters'][1]['dialogue']['lines']['after']);
        $story['graph']['rules'] = [
            ['id' => 'r-oil', 'on' => ['on' => 'objective_completed', 'objective' => 'ask'],
                'actions' => [['do' => 'give', 'item' => 'oil']]],
            ['id' => 'r-lamp', 'on' => ['on' => 'objective_completed', 'objective' => 'light'],
                'actions' => [['do' => 'take', 'item' => 'oil']]],
        ];
        $this->assertSame([], self::found($story));
    }

    /**
     * Whether another activity is done is not followed: the openings after one that waits for it (or that is said until then)
     * are offered too, and what they lead to can be done.
     */
    public function test_an_opening_that_waits_for_another_activity_hides_none_after_it(): void {
        foreach ([['not' => ['activity' => 12]], ['activity' => 12], ['any' => [['not' => ['cleared' => 'desk']]]]] as $first) {
            $story = self::lamp_story('show');
            $story['graph']['rules'] = [];
            $story['scenes'][0]['characters'][0]['dialogue'] = ['start' => [
                ['when' => $first, 'line' => 'not_yet'],
                ['when' => ['ending' => 'nerys-Told'], 'line' => 'bye'],
                ['line' => 'hello'],
            ], 'lines' => ['not_yet' => ['text' => 'Come back later.'], 'bye' => ['text' => 'Bye.'],
                'hello' => ['text' => 'Light the lamp!', 'replies' => [['text' => 'Yes', 'end' => 'Told']]]]];
            $this->assertSame([], self::found($story), json_encode($first));
        }
        // What is followed still decides: nobody lights the lamp before they were asked to.
        $story['scenes'][0]['characters'][0]['dialogue']['start'][0]['when'] =
            ['all' => [['not' => ['objective' => 'light']], ['any' => [['activity' => 12], ['not' => ['objective' => 'light']]]]]];
        $this->assertContains('error task_unreachable objective:ask', self::found($story));
    }

    /**
     * The action "finish" ends the visit in an escape room only (launch.js attemptEndsNow()); elsewhere it opens Finish, and
     * the student may go on talking.
     */
    public function test_finish_ends_the_visit_in_an_escape_room_only(): void {
        $story = self::lamp_story('finish');
        $this->assertSame([], self::found($story));
        $codes = fn(string $template): array => array_column(
            checker::check($story['scenes'], $story['graph'], checker::MAX_STATES, 0.0, $template),
            'code'
        );
        $this->assertSame([], $codes('gallery'));
        $this->assertSame(['start_never'], $codes('escape'));
    }

    public function test_a_rule_closing_round_the_student(): void {
        $story = self::showcase(1146);
        self::houserule($story, 'hr-no-return')['from'] = [['ending' => 'c-airport-checkin-agent-Checked_in']];
        $this->assertContains('error boxed_closing houserule:hr-no-return', self::found($story));
    }

    public function test_a_zone_and_its_rule_named_alike_are_named_once(): void {
        $story = self::showcase(1146);
        foreach ($story['scenes'][0]['zones'] as &$zone) {
            if ($zone['id'] === 'security_lane') {
                $zone['name'] = 'Check in before security';
            }
        }
        unset($zone);
        self::houserule($story, 'hr-checkin-first')['name'] = 'Check in before security';
        $nested = array_values(array_filter(
            checker::check($story['scenes'], $story['graph']),
            fn($p) => $p['code'] === 'zone_nested'
        ))[0];
        $this->assertStringStartsWith('Check in before security lies wholly inside ', $nested['message']);
    }

    public function test_endings_unreachable_and_unused(): void {
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'characters' => [['id' => 'c-a', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]], 'dialogue' => [
                'start' => 'hello', 'lines' => [
                    'hello' => ['text' => 'Hi', 'replies' => [['text' => 'Bye', 'end' => 'Done']]],
                    'lost' => ['text' => 'Never said', 'replies' => [['text' => 'Ok', 'end' => 'Lost']]],
                ]]]]];
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => []];
        $this->assertSame([
            'warning ending_unreachable ending:c-a-Lost,person:c-a,line:c-a/lost',
            'notice ending_unused ending:c-a-Done,person:c-a,line:c-a/hello',
        ], self::found(['scenes' => [$scene], 'graph' => $graph], true));
    }

    /**
     * Somebody hidden cannot be talked to: a required talk with them can be done only once a rule shows them; nor can somebody
     * a rule has moved into a closed zone. Whoever walks about and is moved is told of: not in a live room.
     */
    public function test_people_hidden_and_moved(): void {
        $person = fn(string $id, float $x) => ['id' => $id, 'name' => ucfirst($id), 'place' => ['position' => [$x, 0, 1]],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hi', 'replies' => [['text' => 'Bye', 'end' => 'Bye']]]]]];
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'zones' => [['id' => 'z', 'name' => 'Office', 'center' => [20, 1, 0], 'size' => [6, 3, 6]]],
            'characters' => [$person('kai', 1), $person('mika', 3)]];
        $task = fn(string $id) => ['id' => 'o-' . $id, 'type' => 'interact', 'title' => $id, 'target' => $id . '-Bye',
            'required' => true];
        $on = ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'mika-Bye'];
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => ['kai'], 'objectives' => [$task('kai'), $task('mika')], 'rules' => []];
        $codes = fn(array $scene, array $graph) => array_map(
            fn($line) => implode(' ', array_slice(explode(' ', $line), 0, 2)),
            self::found(['scenes' => [$scene], 'graph' => $graph], true)
        );
        $this->assertContains('error task_unreachable', $codes($scene, $graph));

        $graph['rules'][] = ['id' => 'r', 'on' => $on, 'actions' => [['do' => 'show', 'target' => 'kai'],
            ['do' => 'teleport', 'character' => 'kai', 'target' => 'z']]];
        $this->assertSame([], $codes($scene, $graph));

        $scene['characters'][0]['leads'] = true;
        $this->assertSame(['notice move_alone'], $codes($scene, $graph));

        // Shown as a zone is entered, which the check does not play: he may come.
        $entered = ['on' => 'event', 'verb' => 'entered', 'type' => 'zone', 'id' => 'z'];
        $this->assertSame([], $codes($scene, ['rules' => [['id' => 'r', 'on' => $entered, 'actions' => [
            ['do' => 'show', 'target' => 'kai']]]]] + $graph));

        // He goes as Mika has been talked to: whoever talks to Mika first cannot talk to him any more.
        $this->assertContains('error dead_end', $codes($scene, ['hidden' => [], 'rules' => [['id' => 'r', 'on' => $on,
            'actions' => [['do' => 'hide', 'target' => 'kai']]]]] + $graph));

        // The office is closed for good: he is out of reach there.
        $scene['houserules'] = [['id' => 'h', 'name' => 'Closed', 'zone' => 'z', 'strikes' => 3,
            'from' => [['ending' => 'mika-Bye']]]];
        $this->assertContains('error task_unreachable', $codes($scene, $graph));
    }

    /**
     * Somebody who walks with the visitor can be talked to wherever they came from; one left in another room stands there.
     */
    public function test_people_who_walk_along(): void {
        $kai = ['id' => 'kai', 'name' => 'Kai', 'place' => ['position' => [20, 0, 1]],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hi', 'replies' => [['text' => 'Bye', 'end' => 'Bye']]]]]];
        $spawn = fn(string $id, float $x) => ['id' => $id, 'position' => [$x, 0, 0], 'yaw' => 0];
        $box = fn(string $id, float $x) => ['id' => $id, 'name' => $id, 'center' => [$x, 1, 0], 'size' => [6, 3, 6]];
        $closed = fn(string $id, string $zone) => ['id' => $id, 'name' => $id, 'zone' => $zone, 'strikes' => 3];
        $road = ['id' => 'road', 'schema' => 'vrroom-scene/1', 'spawn' => [$spawn('s', 0)], 'zones' => [$box('fenced', 20)],
            'characters' => [$kai], 'houserules' => [$closed('h', 'fenced')]];
        $inn = ['id' => 'inn', 'schema' => 'vrroom-scene/1', 'spawn' => [$spawn('door', 0)],
            'zones' => [$box('hearth', 0), $box('cellar', 20)], 'houserules' => [$closed('g', 'cellar')]];
        $found = function (array $actions, array $routine = ['kind' => 'stand']) use ($road, $inn): bool {
            $road['characters'][0]['routine'] = $routine;
            $lines = self::found(['scenes' => [$road, $inn], 'graph' => ['schema' => 'vrroom-graph/1', 'hidden' => [],
                'objectives' => [['id' => 'o', 'type' => 'interact', 'title' => 'Bye', 'target' => 'kai-Bye', 'required' => true]],
                'rules' => $actions ? [['id' => 'r', 'on' => ['on' => 'start'], 'actions' => $actions]] : []]], true);
            return (bool)preg_grep('/task_unreachable/', $lines);
        };
        $sent = fn(string $to) => [['do' => 'teleport', 'character' => 'kai', 'target' => $to]];
        $this->assertTrue($found([]), 'behind the fence');
        $this->assertFalse($found($sent('@visitor')));
        $this->assertFalse($found([], ['kind' => 'companion']));
        $this->assertTrue($found($sent('@home'), ['kind' => 'companion']));
        $this->assertFalse($found($sent('hearth'), ['kind' => 'companion']), 'in the other room');
        $this->assertTrue($found($sent('cellar'), ['kind' => 'companion']));
    }

    /**
     * What a reply counts as is a step of the story like an ending: a required task on it can be done, and one that nothing
     * uses is told of.
     */
    public function test_replies_that_count(): void {
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'characters' => [['id' => 'c-a', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]], 'dialogue' => [
                'start' => 'hello', 'lines' => [
                    'hello' => ['text' => 'Hi', 'glitch' => ['kind' => 'static', 'text' => 'H...'], 'replies' => [
                        ['text' => 'Slower?', 'next' => 'hello', 'counts' => 'slower']]],
                ]]]]];
        $task = ['id' => 'o', 'type' => 'interact', 'title' => 'Ask', 'target' => 'c-a-ask-again', 'required' => true];
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [$task], 'rules' => []];
        $this->assertSame(
            ['notice counted_unused person:c-a,line:c-a/hello'],
            self::found(['scenes' => [$scene], 'graph' => $graph], true)
        );
        unset($scene['characters'][0]['dialogue']['lines']['hello']['glitch']);
        $this->assertNotSame([], self::found(['scenes' => [$scene], 'graph' => $graph]), 'nobody can ask again');

        // A reply may wait for one.
        $lines = &$scene['characters'][0]['dialogue']['lines'];
        $lines['hello']['replies'][] = ['text' => 'Now I see.', 'end' => 'Seen', 'when' => ['ending' => 'c-a-slower']];
        $graph['objectives'][0]['target'] = 'c-a-Seen';
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph], true));

        // The chance to ask is lost once they open otherwise.
        $graph['objectives'][0]['target'] = 'c-a-slower';
        $scene['characters'][] = ['id' => 'c-b', 'name' => 'Bob', 'place' => ['position' => [2, 0, 1]], 'dialogue' => [
            'start' => 'b', 'lines' => ['b' => ['text' => 'Hm.', 'replies' => [['text' => 'Ok', 'end' => 'Done']]]]]];
        $lines['later'] = ['text' => 'Not now.'];
        $scene['characters'][0]['dialogue']['start'] = [['when' => ['ending' => 'c-b-Done'], 'line' => 'later'],
            ['line' => 'hello']];
        $codes = array_map(fn($line) => explode(' ', $line)[1], self::found(['scenes' => [$scene], 'graph' => $graph]));
        $this->assertContains('dead_end', $codes);
    }

    /**
     * An AI character (ai.enabled) reaches its goal and effort endings through the AI conversation, so a required task on
     * them is not flagged; the checker warns when its scripted conversation (the fallback) has no goal ending.
     */
    public function test_an_ai_character_reaches_its_goal(): void {
        $story = function (bool $ai, string $end): array {
            $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
                'characters' => [['id' => 'c-a', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]],
                    'ai' => ['enabled' => $ai, 'effort' => 5], 'dialogue' => ['start' => 'hello', 'lines' => [
                        'hello' => ['text' => 'Hi', 'replies' => [['text' => 'Bye', 'end' => $end]]],
                    ]]]]];
            $graph = ['schema' => 'vrroom-graph/1', 'rules' => [], 'objectives' => [
                ['id' => 'talk', 'type' => 'interact', 'title' => 'Persuade Ann', 'target' => 'c-a-goal', 'required' => true],
                ['id' => 'try', 'type' => 'interact', 'title' => 'Try hard', 'target' => 'c-a-effort', 'required' => true],
            ]];
            return ['scenes' => [$scene], 'graph' => $graph];
        };
        // The scripted conversation ends in "Done": only the warning, the tasks can be met.
        $this->assertSame(['warning ai_no_goal person:c-a'], self::found($story(true, 'Done')));
        // With a goal reply in the script: nothing to say.
        $this->assertSame([], self::found($story(true, 'goal')));
        // Without the AI the same tasks can't be met, and there is no AI warning.
        $plain = self::found($story(false, 'Done'));
        $this->assertNotEmpty($plain);
        $this->assertNotContains('warning ai_no_goal person:c-a', $plain);
    }

    /**
     * A task to talk to somebody without a conversation is an error, and a rule that starts with such a talk a warning. With
     * somebody who has a conversation neither is, and people who are only there to be seen are no problem by themselves.
     */
    public function test_a_task_to_talk_to_somebody_silent(): void {
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]], 'characters' => [
            ['id' => 'c-jogger', 'name' => 'Jogger', 'place' => ['position' => [1, 0, 1]], 'passing' => 'I must go!'],
            ['id' => 'c-ann', 'name' => 'Ann', 'place' => ['position' => [2, 0, 1]], 'dialogue' => ['start' => 'a',
                'lines' => ['a' => ['text' => 'Hi']]]],
        ]];
        $graph = fn(string $target): array => ['schema' => 'vrroom-graph/1', 'rules' => [], 'objectives' => [
            ['id' => 'talk', 'type' => 'interact', 'title' => 'Talk to them', 'target' => $target]]];
        $this->assertSame(
            ['error task_silent objective:talk,person:c-jogger'],
            self::found(['scenes' => [$scene], 'graph' => $graph('c-jogger')], true)
        );
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph('c-ann')], true));

        // A rule that starts with a talk to somebody silent never starts; one that only moves or shows them is fine.
        $rules = fn(string $who): array => ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'r-talk', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => $who],
                'actions' => [['do' => 'show', 'target' => 'c-ann']]],
            ['id' => 'r-show', 'on' => ['on' => 'start'], 'actions' => [['do' => 'show', 'target' => 'c-jogger']]]]];
        $this->assertSame(
            ['warning rule_silent rule:r-talk,person:c-jogger'],
            self::found(['scenes' => [$scene], 'graph' => $rules('c-jogger')], true)
        );
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $rules('c-ann')], true));
    }

    /**
     * The seven lands whose rules had a when that did nothing, and nobody was told: a key no rule knows is a warning, and so
     * are a condition that cannot be used and one a live room cannot check. A good condition is none, and the graph
     * validator, which decides whether a room is saved or opened, refuses none of them.
     */
    public function test_a_key_no_rule_knows(): void {
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => [['id' => 'bell', 'kind' => 'exhibit', 'title' => 'Bell', 'position' => [1, 0, 1]]],
            'clock' => ['times' => ['noon' => 5]]];
        $found = function (array $more, array $actions = [['do' => 'say', 'text' => 'Ding']]) use ($scene): array {
            $rule = ['id' => 'r-bell', 'actions' => $actions,
                'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'bell']] + $more;
            $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [$rule],
                'meters' => [['id' => 'fire', 'name' => 'Fire', 'scope' => 'room', 'start' => 10,
                    'min' => 0, 'max' => 100, 'thresholds' => []]]];
            $this->assertSame([], \mod_vrroom\local\graph\graph_validator::validate($graph, [$scene]));
            $this->assertSame([], \mod_vrroom\local\graph\graph_validator::validate($graph, [$scene], true));
            return self::found(['scenes' => [$scene], 'graph' => $graph]);
        };
        $this->assertSame([], $found([]));
        $this->assertSame([], $found(['when' => ['not' => ['object' => 'bell']], 'once' => false]));
        $this->assertSame(['warning rule_key rule:r-bell'], $found(['wen' => ['object' => 'bell']]));
        $this->assertSame(['warning rule_key rule:r-bell', 'warning rule_key rule:r-bell'], $found(['if' => 1, 'delay' => 3]));
        $this->assertSame(['warning rule_when rule:r-bell'], $found(['when' => ['task' => 'bell']]));
        $this->assertSame(['warning rule_when rule:r-bell'], $found(['when' => 'bell']));
        $this->assertSame(['warning rule_when rule:r-bell'], $found(['when' => ['time' => 'night', 'is' => 'after']]));
        $warm = [['do' => 'meter_add', 'meter' => 'fire', 'amount' => 5]];
        $this->assertSame(['warning rule_when_room rule:r-bell'], $found(['when' => ['object' => 'bell']], $warm));
        $this->assertSame([], $found(['when' => ['time' => 'noon', 'is' => 'after']], $warm));
    }

    /**
     * The walk holds a rule's condition: a door that a rule takes away only once the key is held is no way out before, and
     * one that needs what nobody can get stays shut for good.
     */
    public function test_the_walk_holds_a_rules_condition(): void {
        $click = fn(string $id): array => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => $id];
        $thing = fn(string $id, float $x): array => ['id' => $id, 'kind' => 'exhibit', 'title' => $id, 'position' => [$x, 0, 1]];
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => [$thing('box', 1), $thing('door', 2), $thing('garden', 3)]];
        $story = fn(string $item): array => ['scenes' => [$scene], 'graph' => ['schema' => 'vrroom-graph/1',
            'hidden' => ['garden'],
            'objectives' => [['id' => 'out', 'type' => 'interact', 'title' => 'Out', 'target' => 'garden', 'required' => true]],
            'rules' => [
                ['id' => 'r-box', 'on' => $click('box'), 'actions' => [['do' => 'give', 'item' => 'key']]],
                ['id' => 'r-door', 'on' => $click('door'), 'when' => ['has' => $item],
                    'actions' => [['do' => 'show', 'target' => 'garden']]],
            ]]];
        $this->assertSame([], self::found($story('key')));
        $this->assertNotSame([], self::found($story('crown')));
    }

    /**
     * A room that a rule starts again: what one round makes impossible the next one can do, what is kept opens what waits for
     * it, and an opening for a later round is used. Without the rule the same story is refused, and what no round can do still is.
     */
    public function test_a_room_that_starts_again(): void {
        $click = fn(string $id): array => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => $id];
        $thing = fn(string $id, float $x): array => ['id' => $id, 'kind' => 'exhibit', 'title' => $id, 'position' => [$x, 0, 1]];
        $line = fn(string $text): array => ['text' => $text];
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'items' => [['id' => 'key', 'name' => 'Key']],
            'interactables' => [$thing('left', 1), $thing('right', 2), $thing('garden', 3), $thing('door', 4)],
            'characters' => [['id' => 'ama', 'name' => 'Ama', 'place' => ['position' => [3, 0, 1]], 'dialogue' => ['start' => [
                ['when' => ['round' => 2, 'is' => 'from'], 'line' => 'back'], ['line' => 'hello'],
            ], 'lines' => ['hello' => $line('Hi.'), 'back' => $line('You again!')]]]]];
        // Whoever goes left cannot go right any more; the key from the left opens the door on the right.
        $rules = [
            ['id' => 'r-left', 'on' => $click('left'), 'actions' => [['do' => 'give', 'item' => 'key'],
                ['do' => 'hide', 'target' => 'right'], ['do' => 'hide', 'target' => 'door']]],
            ['id' => 'r-door', 'on' => $click('door'), 'when' => ['has' => 'key'],
                'actions' => [['do' => 'show', 'target' => 'garden']]],
        ];
        $night = ['id' => 'r-night', 'on' => ['on' => 'meter', 'meter' => 'night', 'threshold' => 'strikes'],
            'actions' => [['do' => 'start_again', 'target' => 's', 'keep' => ['items' => ['key']]]]];
        $task = fn(string $id): array => ['id' => 'o-' . $id, 'type' => 'interact', 'title' => $id, 'target' => $id,
            'required' => true];
        $story = fn(array $rules): array => ['scenes' => [$scene], 'graph' => ['schema' => 'vrroom-graph/1',
            'hidden' => ['garden'], 'meters' => [['id' => 'night', 'name' => 'Night', 'start' => 100, 'min' => 0, 'max' => 100,
                'decay' => 1, 'thresholds' => [['id' => 'strikes', 'at' => 0, 'direction' => 'down']]]],
            'objectives' => [$task('left'), $task('right'), $task('garden')], 'rules' => $rules]];
        $this->assertSame([], self::found($story([...$rules, $night])));
        $this->assertNotSame([], self::found($story($rules)));
        // Without the key kept the garden stays shut in every round.
        $night['actions'][0]['keep'] = ['tasks' => 'all'];
        $this->assertSame(['error task_unreachable objective:o-garden'], self::found($story([...$rules, $night])));
    }

    /**
     * An AI character whose conversation opens by condition reaches its goal only from the start that leads to it, as
     * the evaluator counts it (evaluator::refused_ending()). The airport's security officer made an AI character, its
     * "let through" ending the AI's goal: the officer talks only after check-in. Before, the checker took the goal as
     * reachable from the start, so the student was let through security before checking in, closed out of the hall with
     * the check-in desk, and the story was a false dead end (VR Assign, 2026-12-22).
     */
    public function test_an_ai_characters_goal_only_from_the_starts_that_open(): void {
        $story = self::showcase(1146);
        $officer = &self::person($story, 'c-airport-security-officer');
        $officer['ai'] = ['enabled' => true];
        foreach ($officer['dialogue']['lines']['through']['replies'] as &$reply) {
            if (($reply['end'] ?? null) === 'Through_security') {
                $reply['end'] = 'goal';
            }
        }
        unset($reply, $officer);
        foreach (self::houserule($story, 'hr-security')['until'] as $k => $until) {
            if (($until['ending'] ?? null) === 'c-airport-security-officer-Through_security') {
                self::houserule($story, 'hr-security')['until'][$k]['ending'] = 'c-airport-security-officer-goal';
            }
        }
        foreach ($story['graph']['objectives'] as &$objective) {
            if (($objective['target'] ?? null) === 'c-airport-security-officer-Through_security') {
                $objective['target'] = 'c-airport-security-officer-goal';
            }
        }
        unset($objective);
        $this->assertNotContains(
            'dead_end',
            array_column(checker::check($story['scenes'], $story['graph']), 'code'),
            'the goal taken as reachable before check-in'
        );
        $this->assertSame(self::AIRPORT, self::found($story));
    }

    public function test_too_many_orders_says_so(): void {
        // Twenty people whose openings each depend on another's ending: every order differs, far past the cap.
        $characters = [];
        for ($i = 0; $i < 20; $i++) {
            $other = 'c-p' . (($i + 1) % 20) . '-Yes';
            $characters[] = ['id' => 'c-p' . $i, 'name' => 'P' . $i, 'place' => ['position' => [$i, 0, 0]], 'dialogue' => [
                'start' => [['when' => ['not' => ['ending' => $other]], 'line' => 'a'], ['line' => 'b']],
                'lines' => ['a' => ['text' => 'A', 'replies' => [['text' => 'Yes', 'end' => 'Yes']]],
                    'b' => ['text' => 'B', 'replies' => [['text' => 'No', 'end' => 'No']]]]]];
        }
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'characters' => $characters];
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [['id' => 'o', 'type' => 'interact',
            'target' => 'c-p0-Yes', 'required' => true]], 'rules' => []];
        $problems = checker::check([$scene], $graph, 300);
        $big = array_values(array_filter($problems, fn($p) => $p['code'] === 'too_big'));
        $this->assertCount(1, $big);
        $this->assertSame('notice', $big[0]['severity']);
        $this->assertStringContainsString('300 story states were checked', $big[0]['message']);
        // Nothing is claimed about the orders not walked.
        $this->assertSame([], array_filter($problems, fn($p) => in_array(
            $p['code'],
            ['task_unreachable', 'dead_end', 'deadline_first', 'no_finish', 'start_never'],
            true
        )));
    }

    /**
     * Bug: a collect task counts the pieces of a set of carried things (the campground's six logs), not one per set.
     * Before, "Stack two logs on the fire" (two of the set "logs") was reported as impossible.
     */
    /**
     * A thing a rule shows, and an item a rule gives, are there for the rest of the walk, as the evaluator has them
     * (evaluator::run_action(): show and hide name their thing in "target"; give and take an item). Before, the checker
     * read show and hide from "object" and never held an item, so a note shown when a task was done could never be found
     * and every task after it, and each opening "while carrying the note", was reported impossible ("The Song That Got
     * Lost", cm 1677 on the 5.3 test site, 2026-12-22).
     */
    public function test_shown_things_and_given_items_count(): void {
        $talk = fn(string $id, string $name, array $start, array $lines): array => ['id' => $id, 'name' => $name,
            'place' => ['position' => [1, 0, 1]], 'ai' => ['enabled' => false],
            'dialogue' => ['start' => $start, 'lines' => $lines]];
        $bye = fn(string $text, string $end): array => ['text' => $text, 'replies' => [['text' => 'Bye', 'end' => $end]]];
        $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
            'items' => [['id' => 'note', 'name' => 'The note']],
            'interactables' => [['id' => 'h-note', 'kind' => 'hotspot', 'name' => 'A note', 'position' => [2, 1, 2]]],
            'characters' => [
                $talk('c-guide', 'Guide', [
                    ['when' => ['has' => 'note'], 'line' => 'gotit'],
                    ['when' => ['objective' => 'meet'], 'line' => 'look'],
                    ['line' => 'hello'],
                ], ['hello' => $bye('Hello', 'Met'), 'look' => $bye('Look for the note', 'Look'),
                    'gotit' => $bye('You found it!', 'Thanks')]),
            ]];
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => ['h-note'], 'objectives' => [
            ['id' => 'meet', 'type' => 'interact', 'title' => 'Meet the guide', 'target' => 'c-guide-Met', 'required' => true],
            ['id' => 'find', 'type' => 'interact', 'title' => 'Find the note', 'target' => 'h-note', 'required' => true,
                'unlock' => ['after' => ['meet']]],
            ['id' => 'thank', 'type' => 'interact', 'title' => 'Show the guide the note', 'target' => 'c-guide-Thanks',
                'required' => true, 'unlock' => ['after' => ['find']]],
        ], 'rules' => [
            ['id' => 'r-meet', 'on' => ['on' => 'objective_completed', 'objective' => 'meet'],
                'actions' => [['do' => 'show', 'target' => 'h-note']]],
            ['id' => 'r-note', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'h-note'],
                'actions' => [['do' => 'give', 'item' => 'note'], ['do' => 'hide', 'target' => 'h-note']]],
            ['id' => 'r-end', 'on' => ['on' => 'objective_completed', 'objective' => 'thank'],
                'actions' => [['do' => 'finish']]],
        ]];
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph]));
        // A rule that waits for two tasks starts when both are done, not with the first: what it shows comes too late here.
        $late = $graph;
        $late['rules'][0]['on']['and'] = ['thank'];
        $this->assertNotSame([], self::found(['scenes' => [$scene], 'graph' => $late]));
        $both = $graph;
        $both['rules'][2]['on'] = ['on' => 'objective_completed', 'objective' => 'meet', 'and' => ['thank']];
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $both]));
        // An item taken back before it is asked about: that opening really never applies.
        $graph['rules'][1]['actions'][] = ['do' => 'take', 'item' => 'note'];
        $this->assertContains(
            'warning start_never person:c-guide,line:c-guide/gotit',
            self::found(['scenes' => [$scene], 'graph' => $graph])
        );
    }

    /**
     * An opening that waits for what the checker does not follow (another activity, a number) is no alarm; a required task
     * hidden at the start is named.
     */
    public function test_not_followed_and_hidden_tasks(): void {
        $lines = ['hello' => ['text' => 'Hello.'], 'back' => ['text' => 'You are back.'], 'good' => ['text' => 'You listen well.']];
        $scene = ['id' => 'r', 'name' => 'Room', 'spawn' => [['id' => 's', 'position' => [0, 0, 0]]],
            'characters' => [['id' => 'kai', 'name' => 'Kai', 'position' => [1, 0, 1], 'dialogue' => ['start' => [
                ['when' => ['activity' => 12], 'line' => 'back'], ['when' => ['objective' => 'listener'], 'line' => 'good'],
                ['line' => 'hello']], 'lines' => $lines]]]];
        $graph = ['schema' => 'vrroom-graph/1', 'meters' => [['id' => 'c', 'name' => 'C', 'start' => 0, 'thresholds' => [
            ['id' => 'at-3', 'at' => 3, 'direction' => 'up']]]], 'objectives' => [
                ['id' => 'listener', 'type' => 'meter_reached', 'title' => 'A good listener', 'meter' => 'c',
                    'threshold' => 'at-3', 'required' => false]], 'rules' => []];
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph]));
        $graph['hidden'] = ['listener'];
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph]));
        $graph['objectives'][0]['required'] = true;
        $this->assertContains('warning task_hidden objective:listener', self::found(['scenes' => [$scene], 'graph' => $graph]));
    }

    /**
     * A place that is hidden and never shown cannot be visited, nor can anything be brought there.
     */
    public function test_a_hidden_zone_is_out_of_reach(): void {
        $scene = ['id' => 'r', 'name' => 'Room', 'spawn' => [['id' => 's', 'position' => [0, 0, 0]]],
            'zones' => [['id' => 'cellar', 'name' => 'Cellar', 'center' => [4, 1, 0], 'size' => [2, 2, 2]]],
            'interactables' => [['id' => 'bell', 'name' => 'Bell', 'kind' => 'model', 'position' => [1, 1, 1]]]];
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => ['cellar'], 'objectives' => [
            ['id' => 'down', 'type' => 'visit_zone', 'title' => 'Go down', 'zone' => 'cellar', 'required' => true]], 'rules' => []];
        $this->assertContains(
            'error task_unreachable objective:down',
            self::found(['scenes' => [$scene], 'graph' => $graph])
        );
        $graph['rules'][] = ['id' => 'ring', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'bell'],
            'actions' => [['do' => 'show', 'target' => 'cellar']]];
        $this->assertSame([], self::found(['scenes' => [$scene], 'graph' => $graph]));
    }

    public function test_a_set_counts_each_piece(): void {
        $this->assertSame([], self::found(self::showcase(1321)));
        // A piece named on its own (logs#3) is one of them.
        $story = self::showcase(1321);
        foreach ($story['graph']['objectives'] as &$objective) {
            if ($objective['id'] === 'stack') {
                $objective['targets'] = ['logs#1', 'logs#2'];
            }
        }
        unset($objective);
        $this->assertSame([], self::found($story));
    }

    /**
     * Group tasks (DESIGN-shared-state stage 4): a together task and a carry of a thing too heavy for one are named,
     * with the people they need, as notices (a live room, or a student who can do group tasks alone).
     */
    public function test_group_tasks_are_named(): void {
        $found = self::found(self::showcase(1321), true);
        $this->assertContains('notice group_together objective:together', $found);
        $this->assertContains('notice group_heavy objective:stack', $found);
        $messages = array_column(checker::check(self::showcase(1321)['scenes'], self::showcase(1321)['graph']), 'message', 'code');
        $this->assertStringContainsString('2 people', $messages['group_together']);
        $this->assertStringContainsString('2 people', $messages['group_heavy']);
    }

    /**
     * A guide's tour: a guide who has a seat or a round, and a stop that waits for a question that is gone, for something
     * else than a question, or for one another task still locks.
     */
    public function test_guided_tours(): void {
        $story = function (?array $when, string $routine = 'stand', array $first = []): array {
            $line = fn(string $text, array $reply): array => ['text' => $text, 'replies' => [$reply]];
            $scene = ['schema' => 'vrroom-scene/1', 'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]],
                'zones' => [['id' => 'z', 'name' => 'Hall', 'center' => [0, 1, 0], 'size' => [2, 2, 2]]],
                'characters' => [['id' => 'c-a', 'name' => 'Anna', 'place' => ['position' => [1, 0, 1]],
                    'routine' => ['kind' => $routine],
                    'tour' => ['along' => 'taken', 'stops' => [['line' => 's1'], ['line' => 's2']]],
                    'dialogue' => ['start' => 'a', 'lines' => [
                        'a' => $line('Hello.', ['text' => 'Show me round', 'next' => 's1']),
                        's1' => $line('One.', ['text' => 'Next', 'next' => 's2'] + $first),
                        's2' => $line('Two.', ['text' => 'Thank you', 'end' => 'Tour_done'] + ($when ? ['when' => $when] : [])),
                    ]]]]];
            $question = fn(string $id, int $slot, array $more = []): array => ['id' => $id, 'type' => 'answer_question',
                'title' => 'Question ' . $slot, 'slot' => $slot] + $more;
            $graph = ['schema' => 'vrroom-graph/1', 'rules' => [], 'objectives' => [$question('q1', 1),
                $question('q2', 2, ['unlock' => ['after' => ['q1']]]),
                ['id' => 'visit', 'type' => 'visit_zone', 'title' => 'Hall', 'zone' => 'z']]];
            return ['scenes' => [$scene], 'graph' => $graph];
        };
        $this->assertSame([], self::found($story(null)));
        $this->assertSame([], self::found($story(['objective' => 'q1'])));
        $this->assertSame(['warning tour_guide_busy person:c-a'], self::found($story(null, 'patrol')));
        $seated = $story(null);
        $seated['scenes'][0]['characters'][0]['place']['spot'] = 'seat:chair_1';
        $this->assertSame(['warning tour_guide_busy person:c-a'], self::found($seated), 'on a seat');
        $refs = 'line:c-a/s2,person:c-a';
        $scored = $story(['objective' => 'q1']);
        $scored['graph']['objectives'][0]['unlock'] = ['score_at_least' => 5];
        $this->assertContains("warning tour_wait_score objective:q1,{$refs}", self::found($scored));
        $this->assertContains("warning tour_wait_gone {$refs}", self::found($story(['objective' => 'gone'])));
        $this->assertSame(["warning tour_wait_other {$refs}"], self::found($story(['objective' => 'visit'])));
        $this->assertSame(["warning tour_wait_locked objective:q2,{$refs}"], self::found($story(['objective' => 'q2'])));
        // The first stop waited for the question that opens it.
        $first = ['when' => ['objective' => 'q1']];
        $this->assertSame([], self::found($story(['objective' => 'q2'], 'stand', $first)));
        // Each way of a tour is looked at by itself: what the first waited for does not open the second's question.
        $ways = $story(['objective' => 'q2'], 'stand', $first);
        $ways['scenes'][0]['characters'][0]['tour'] = ['along' => 'taken',
            'ways' => [['stops' => [['line' => 's1']]], ['stops' => [['line' => 's2']]]]];
        $this->assertContains("warning tour_wait_locked objective:q2,{$refs}", self::found($ways));
        $message = self::problem($story(['objective' => 'q2']), 'tour_wait_locked')['message'];
        $this->assertStringContainsString('Question 1', $message);
    }

    /**
     * A story of things to use in any order, each of which closes something: every one doubles the number of orders.
     *
     * @param int $things how many
     * @return array ['scenes' => array, 'graph' => array]
     */
    private static function in_any_order(int $things): array {
        $props = [];
        $objectives = [];
        $rules = [];
        for ($n = 1; $n <= $things; $n++) {
            // Ids as long as the editor's.
            $id = 'h-7c0b7a52-9f3e-4c1e-8f5d-00000000000' . $n;
            $props[] = ['id' => $id, 'kind' => 'hotspot', 'name' => "Tile $n", 'position' => [$n, 1, 0]];
            $objectives[] = ['id' => "o-$n", 'type' => 'interact', 'target' => $id, 'title' => "Tile $n", 'required' => true];
            $rules[] = ['id' => "r-$n", 'on' => ['on' => 'event', 'verb' => 'interacted', 'id' => $id],
                'actions' => [['do' => 'hide', 'target' => "x-$n"]]];
        }
        $scene = ['schema' => 'vrroom-scene/1', 'id' => 's', 'name' => 'Croton', 'interactables' => $props];
        return ['scenes' => [$scene], 'graph' => ['schema' => 'vrroom-graph/1', 'objectives' => $objectives, 'rules' => $rules]];
    }

    public function test_a_story_with_too_many_orders_costs_little(): void {
        $story = self::in_any_order(20);
        memory_reset_peak_usage();
        $before = memory_get_usage();
        $codes = array_column(checker::check($story['scenes'], $story['graph']), 'code');
        $this->assertContains('too_big', $codes);
        $this->assertLessThan(80, round((memory_get_peak_usage() - $before) / 1e6), 'MB for ' . checker::MAX_STATES . ' states');
    }

    public function test_a_check_stops_by_its_time_and_still_finds_what_needs_no_walk(): void {
        $story = self::in_any_order(20);
        $story['scenes'][0]['labels'] = [['id' => 'l-1', 'text' => '', 'position' => [0, 2, 0]]];
        $all = checker::check($story['scenes'], $story['graph'], 500);
        $problems = checker::check($story['scenes'], $story['graph'], checker::MAX_STATES, 0.000001);
        $this->assertSame(array_column($all, 'code'), array_column($problems, 'code'));
        $this->assertGreaterThan(1, count($problems), 'the label without a text, too');
        $big = array_values(array_filter($problems, fn($p) => $p['code'] === 'too_big'))[0];
        $this->assertStringContainsString(': 1 story states were checked', $big['message']);
    }

    public function test_a_check_leaves_the_page_half_of_the_memory_left(): void {
        $this->assertSame(156 * 1048576, checker::memory_to_use(56 * 1048576, '256M'));
        $this->assertSame(PHP_INT_MAX, checker::memory_to_use(56 * 1048576, '-1'));
        $this->assertSame(300, checker::memory_to_use(300, '200'), 'nothing left');
    }

    public function test_every_order_is_walked_when_there_is_room(): void {
        // 2 to the 10th states: all of them, and no word of a limit.
        $story = self::in_any_order(10);
        $this->assertSame([], self::found($story, true));
    }

    /**
     * A race through three places, each with its task.
     *
     * @param array $extra What else the random order has.
     * @param array $rules The rules.
     * @param array $hidden What is not there at the start.
     * @return array
     */
    private static function race(array $extra = [], array $rules = [], array $hidden = []): array {
        $places = ['mill', 'bridge', 'tower'];
        $scene = ['schema' => 'vrroom-scene/1', 'id' => 's', 'name' => 'Town',
            'spawn' => [['id' => 'gate', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => array_map(fn(string $id, int $n): array => ['id' => $id, 'kind' => 'hotspot', 'name' => ucfirst($id),
                'position' => [$n, 1, 2]], [...$places, 'bell'], range(0, 3))];
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => $hidden,
            'objectives' => array_map(fn(string $id): array => ['id' => "to-{$id}", 'type' => 'interact', 'target' => $id,
                'title' => ucfirst($id), 'required' => true, 'points' => 1], $places),
            'shuffles' => [$extra + ['id' => 'race', 'cards' => array_map(fn(string $id): array => ['id' => $id,
                'task' => "to-{$id}", 'words' => ['clue' => $id], 'things' => ['goes' => $id]], $places)]], 'rules' => $rules];
        return ['scenes' => [$scene], 'graph' => $graph];
    }

    public function test_a_random_order_somebody_can_finish(): void {
        $say = [['id' => 'r', 'on' => ['on' => 'card_done', 'shuffle' => 'race'],
            'actions' => [['do' => 'say', 'text' => '{card:race.next.clue}'],
                ['do' => 'show', 'target' => '{card:race.next.goes}']]]];
        $this->assertSame([], self::found(self::race([], $say)));
        $this->assertSame([], self::found(self::race(['take' => 2], $say)));
        $this->assertSame([], self::found(self::race(['reveal' => 'all'], $say)));
        // What only the bell shows can come late: the bell is always there.
        $bell = [['id' => 'r', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'bell'],
            'actions' => [['do' => 'show', 'target' => 'mill']]]];
        $this->assertSame([], self::found(self::race([], $bell, ['mill'])));
    }

    public function test_a_random_order_nobody_can_finish(): void {
        $this->assertContains('error task_unreachable objective:to-mill', self::found(self::race([], [], ['mill'])));
        // The mill appears only once the bridge is done, which may well come after it.
        $shown = [['id' => 'r', 'on' => ['on' => 'objective_completed', 'objective' => 'to-bridge'],
            'actions' => [['do' => 'show', 'target' => 'mill']]]];
        $waits = 'error shuffle_waits objective:to-mill,objective:to-bridge';
        $this->assertContains($waits, self::found(self::race([], $shown, ['mill'])));
        // The bridge always first: nothing is wrong. With all of them open one does the bridge first oneself, unless it may
        // not have come at all.
        $this->assertSame([], self::found(self::race(['first' => 'bridge'], $shown, ['mill'])));
        $this->assertSame([], self::found(self::race(['reveal' => 'all'], $shown, ['mill'])));
        $this->assertContains($waits, self::found(self::race(['reveal' => 'all', 'take' => 2], $shown, ['mill'])));
    }

    public function test_a_random_order_the_activity_does_not_have(): void {
        $story = self::race();
        $story['scenes'][0]['screens'] = ['board' => [['when' => ['shuffle' => 'walk', 'is' => 'over'], 'text' => 'Well done']]];
        $problems = array_column(checker::check($story['scenes'], $story['graph']), null, 'code');
        $this->assertStringContainsString('"walk"', $problems['shuffle_unknown']['message']);
    }
}
