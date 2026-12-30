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

namespace mod_vrroom\local\scene;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\story\checker;

/**
 * A question of the activity asked in a person's talk: a line with "asks" (the question's slot) and its two ways on.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(checker::class)]
final class talk_question_test extends \advanced_testcase {
    /**
     * A line that asks question 3.
     *
     * @param array $more What is different.
     * @return array
     */
    private static function asking(array $more = []): array {
        return $more + ['text' => 'How many tiles?', 'asks' => 3, 'replies' => [
            ['on' => 'right', 'text' => '', 'next' => 'praise'], ['on' => 'wrong', 'text' => '', 'next' => 'hint']]];
    }

    /**
     * A room where Lykon asks a question, praises or gives a hint, and is done.
     *
     * @param array $asking The line that asks.
     * @return array
     */
    private static function scene(array $asking): array {
        return ['schema' => 'vrroom-scene/1', 'id' => 'croton', 'name' => 'Croton', 'environment' => ['type' => 'primitive'],
            'spawn' => [['id' => 's', 'position' => [0, 0, 0], 'yaw' => 0]], 'zones' => [], 'interactables' => [],
            'characters' => [['id' => 'lykon', 'name' => 'Lykon', 'place' => ['position' => [1, 0, 1]], 'dialogue' => [
                'start' => 'gap', 'lines' => [
                    'gap' => $asking,
                    'praise' => ['text' => 'A good eye.', 'replies' => [['text' => 'Thanks.', 'end' => 'goal']]],
                    'hint' => ['text' => 'Count again.', 'replies' => [['text' => 'I will.', 'next' => 'gap'],
                        ['text' => 'Later.', 'end' => 'Later']]],
                ]]]]];
    }

    /**
     * The question's task, and one on the end of the talk.
     *
     * @return array the graph
     */
    private static function graph(): array {
        return ['schema' => 'vrroom-graph/1', 'rules' => [], 'objectives' => [
            ['id' => 'q', 'type' => 'answer_question', 'title' => 'Tiles', 'slot' => 3, 'points' => 1, 'required' => true],
            ['id' => 'done', 'type' => 'interact', 'title' => 'Talk', 'target' => 'lykon-goal', 'required' => true],
        ]];
    }

    /**
     * What the check says of the talk's lines.
     *
     * @param array $asking The line that asks.
     * @return string[]
     */
    private static function said(array $asking): array {
        return array_values(array_filter(
            scene_validator::validate(self::scene($asking)),
            fn($error) => str_contains($error, 'dialogue')
        ));
    }

    /**
     * A line that asks is whole with its question's slot and both ways on; an empty text shows the question's own.
     */
    public function test_a_line_that_asks(): void {
        $this->assertSame([], self::said(self::asking()));
        $this->assertSame([], self::said(self::asking(['text' => ''])));
        $ways = self::asking()['replies'];
        $quiet = ['on' => 'right', 'text' => '', 'end' => 'goal'];
        $this->assertSame([], self::said(self::asking(['replies' => [$quiet, $ways[1]]])));
        // An ending may have a title for the student; a way that goes on has none.
        $this->assertSame([], self::said(self::asking(['replies' => [$quiet + ['title' => 'You knew it'], $ways[1]]])));
        $bad = [
            'no slot' => ['asks' => 0], 'a slot in words' => ['asks' => '3'], 'one way' => ['replies' => [$ways[0]]],
            'the ways turned round' => ['replies' => [$ways[1], $ways[0]]], 'ordinary replies' => ['replies' => [
                ['text' => 'Four', 'next' => 'praise'], ['text' => 'Five', 'next' => 'hint']]],
            'a third' => ['replies' => [...$ways, ['text' => 'Bye', 'end' => 'Bye']]],
            'a way with a condition' => ['replies' => [$ways[0] + ['when' => ['objective' => 'q']], $ways[1]]],
            'a title that is no text' => ['replies' => [$quiet + ['title' => 7], $ways[1]]],
            'a title on a way that goes on' => ['replies' => [$ways[0] + ['title' => 'You knew it'], $ways[1]]],
            'a glitch' => ['glitch' => ['kind' => 'static', 'text' => 'H...']],
            'a way to nowhere' => ['replies' => [['on' => 'right', 'text' => '', 'next' => ''], $ways[1]]],
        ];
        foreach ($bad as $case => $more) {
            $this->assertCount(1, self::said(self::asking($more)), $case);
        }
    }

    /**
     * The end of a talk counts only once its question has been answered, right or wrong: the page cannot pass it over.
     */
    public function test_the_end_needs_an_answer(): void {
        $run = fn(array $events) => (new evaluator(self::graph(), ['room' => evaluator::room_options([self::scene(self::asking())])
            + ['activities' => []]]))->evaluate($events);
        $event = fn(string $verb, string $type, string $id, ?float $fraction, float $t) => ['verb' => $verb, 'type' => $type,
            'id' => $id, 'scene' => 'croton', 'fraction' => $fraction, 't' => $t];
        $goal = $event('interacted', 'object', 'lykon-goal', null, 9.0);
        $this->assertSame([evaluator::STATUS_REFUSED], $run([$goal])->eventstatus);
        $result = $run([$event('answered', 'question', '3', 0.0, 5.0), $goal]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['done']['status']);
        $other = $run([$event('answered', 'question', '4', 1.0, 5.0), $goal]);
        $this->assertSame(evaluator::STATUS_REFUSED, $other->eventstatus[1], 'another question');
    }

    /**
     * Many questions in one talk are few ways, not twice as many for each.
     */
    public function test_many_questions_in_one_talk(): void {
        $lines = [];
        for ($i = 1; $i <= 12; $i++) {
            $next = $i === 12 ? ['end' => 'goal'] : ['next' => 'l' . ($i + 1)];
            $lines['l' . $i] = ['text' => '?', 'asks' => $i, 'replies' => [['on' => 'right', 'text' => ''] + $next,
                ['on' => 'wrong', 'text' => ''] + $next]];
        }
        $paths = evaluator::dialogue_paths(['start' => 'l1', 'lines' => $lines]);
        $this->assertFalse($paths['overflow']);
        $this->assertCount(1, $paths['endings']['goal']);
        $this->assertCount(12, $paths['endings']['goal'][0]['all']);
    }

    /**
     * Saving refuses a talk that asks what is no question task; the story check finds the talk's end reachable.
     */
    public function test_the_question_is_a_task(): void {
        $scene = self::scene(self::asking());
        $about = fn(array $graph) => array_values(array_filter(
            editor_manager::cross_check([$scene], $graph, [['slot' => 3]]),
            fn($problem) => str_contains($problem, 'asks slot')
        ));
        $this->assertSame([], $about(self::graph()));
        $without = self::graph();
        unset($without['objectives'][0]);
        $without['objectives'] = array_values($without['objectives']);
        $this->assertSame(['the line "gap" of "lykon" asks slot 3, which no task has'], $about($without));
        $codes = array_column(checker::check([$scene], self::graph()), 'severity');
        $this->assertNotContains('error', $codes);
    }
}
