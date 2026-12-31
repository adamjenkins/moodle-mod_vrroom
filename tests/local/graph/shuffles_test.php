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

namespace mod_vrroom\local\graph;

/**
 * What comes in a random order: the orders drawn, and what asks for a card.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(shuffles::class)]
final class shuffles_test extends \basic_testcase {
    /**
     * A random order as the evaluator reads it.
     *
     * @param int $cards how many cards, c1, c2 ...
     * @param array $extra take, first, last
     * @return array
     */
    private static function order(int $cards, array $extra = []): array {
        return shuffles::of(['shuffles' => [$extra + ['id' => 'race', 'cards' => array_map(
            fn(int $n): array => ['id' => "c{$n}", 'words' => ['a' => 'b']],
            range(1, $cards)
        )]]])['race'];
    }

    /**
     * The orders are those of the browser (tests/js/shuffles.test.mjs reads the same file), and never change.
     */
    public function test_the_orders_are_those_of_the_browser(): void {
        $fixture = json_decode(file_get_contents(__DIR__ . '/../../fixtures/shuffles/orders.json'), true);
        $this->assertGreaterThan(20, count($fixture['cases']));
        foreach ($fixture['cases'] as $case) {
            $order = self::order($case['cards'], array_intersect_key($case, ['take' => 1, 'first' => 1, 'last' => 1]));
            $this->assertSame($case['order'], shuffles::deal($order, $case['seed'], $case['round']), json_encode($case));
        }
    }

    /**
     * Every order comes about as often as any other, the fixed ones stay, and no round repeats the one before.
     */
    public function test_the_draw_is_fair(): void {
        $order = self::order(4, ['last' => 'c4']);
        $seen = [];
        for ($seed = 1; $seed <= 3000; $seed++) {
            $first = shuffles::deal($order, $seed, 1);
            $seen[implode(' ', $first)] = ($seen[implode(' ', $first)] ?? 0) + 1;
            $this->assertNotSame($first, shuffles::deal($order, $seed, 2, $first));
        }
        $this->assertCount(6, $seen);
        $this->assertGreaterThan(400, min($seen));
        $this->assertLessThan(600, max($seen));
        // Of one card there is one order only.
        $this->assertSame(['c1'], shuffles::deal(self::order(1), 1, 2, ['c1']));
    }

    /**
     * An action that asks for very many cards, or for some that no card has together, is refused: each is worked out whenever its
     * rule fires, and one that no card fits would never be looked at.
     */
    public function test_an_action_that_cannot_be_checked_is_refused(): void {
        $graph = fn(array $action): array => ['schema' => 'vrroom-graph/1',
            'objectives' => [['id' => 'o', 'type' => 'interact', 'title' => 'Ring', 'target' => 'bell']],
            'shuffles' => [['id' => 's', 'reveal' => 'all', 'cards' => [['id' => 'one', 'words' => ['a' => 'x', 'c' => 'z']],
                ['id' => 'two', 'words' => ['b' => 'y', 'c' => 'z']]]]],
            'rules' => [['id' => 'r', 'on' => ['on' => 'start'], 'actions' => [$action]]]];
        $say = fn(string $text): array => $graph(['do' => 'say', 'text' => $text]);
        $this->assertSame([], graph_validator::validate($say('{card:s.1.c}')));
        $this->assertSame([], graph_validator::validate($say(str_repeat('{card:s.1.c}', 20))));
        $this->assertNotSame([], graph_validator::validate($say(str_repeat('{card:s.1.c}', 21))));
        $long = ['do' => 'fail_attempt', 'reason' => str_repeat('x', 5000)];
        $this->assertNotSame([], graph_validator::validate($graph($long)));
        $this->assertNotSame([], graph_validator::validate($graph($long + ['more' => '{card:s.1.a}{card:s.2.b}'])));
    }

    /**
     * An action is spelled out once for every card, and named otherwise with the order.
     */
    public function test_what_asks_for_a_card(): void {
        $card = fn(string $id): array => ['id' => $id, 'things' => ['goes' => "spot-{$id}", 'wait' => 3],
            'words' => ['clue' => $id]];
        $graph = ['shuffles' => [['id' => 'race', 'cards' => [$card('mill'), $card('bridge')]]], 'rules' => [['id' => 'r',
            'on' => ['on' => 'card_done', 'shuffle' => 'race'], 'actions' => [
                ['do' => 'say', 'text' => 'Go: {card:race.next.clue}'],
                ['do' => 'meter_add', 'meter' => 'time', 'amount' => '{card:race.2.wait}'], ['do' => 'finish']]]]];
        $this->assertSame([['do' => 'say', 'text' => 'Go: mill'], ['do' => 'say', 'text' => 'Go: bridge'],
            ['do' => 'meter_add', 'meter' => 'time', 'amount' => 3], ['do' => 'meter_add', 'meter' => 'time', 'amount' => 3],
            ['do' => 'finish']], shuffles::spelled_out($graph)['rules'][0]['actions']);
        $renamed = shuffles::renamed($graph, ['race' => 'race-2', 'mill' => 'no']);
        $this->assertSame(['race-2'], shuffles::named($renamed['rules']));
        $this->assertSame('Go: {card:race-2.next.clue}', $renamed['rules'][0]['actions'][0]['text']);
        $this->assertSame('mill', $renamed['shuffles'][0]['cards'][0]['id']);
        $this->assertSame($graph, shuffles::renamed($graph, ['race' => 'race']));
    }
}
