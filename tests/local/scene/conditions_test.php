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

/**
 * Tests of conditions and the room clock (DESIGN-airport-round §1 and §2): every case of the fixture the browser's
 * conditions.js is tested against too (tests/fixtures/conditions/cases.json), and the clock's times scaled by time
 * pressure.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(conditions::class)]
final class conditions_test extends \basic_testcase {
    /**
     * The shared fixture.
     *
     * @return array the decoded tests/fixtures/conditions/cases.json
     */
    private static function fixture(): array {
        return json_decode(
            file_get_contents(__DIR__ . '/../../fixtures/conditions/cases.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );
    }

    /**
     * The fixture's holds cases.
     *
     * @return array name => [condition, facts, whether it holds]
     */
    public static function holds_provider(): array {
        $fixture = self::fixture();
        $cases = [];
        foreach ($fixture['holds'] as $case) {
            $facts = array_key_exists('facts', $case) ? $case['facts'] : $fixture['base_facts'];
            $cases[$case['name']] = [$case['condition'], $facts, $case['holds']];
        }
        return $cases;
    }

    /**
     * Each condition of the fixture holds, or not, as the fixture says.
     *
     * @param mixed $condition The condition.
     * @param array $facts The facts.
     * @param bool $holds Whether it holds.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('holds_provider')]
    public function test_holds(mixed $condition, array $facts, bool $holds): void {
        $this->assertSame($holds, conditions::holds($condition, $facts));
    }

    /**
     * The fixture's check cases.
     *
     * @return array name => [condition, context, whether it is valid]
     */
    public static function check_provider(): array {
        $cases = [];
        foreach (self::fixture()['check'] as $case) {
            $cases[$case['name']] = [$case['condition'], $case['context'] ?? [], $case['valid']];
        }
        return $cases;
    }

    /**
     * Each condition of the fixture is valid in its context, or refused with a message, as the fixture says.
     *
     * @param mixed $condition The condition.
     * @param array $context Where it stands.
     * @param bool $valid Whether it is valid.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('check_provider')]
    public function test_check(mixed $condition, array $context, bool $valid): void {
        $errors = [];
        $this->assertSame($valid, conditions::check($condition, 'c', $errors, $context));
        $this->assertSame($valid, $errors === [], implode('; ', $errors));
    }

    /**
     * The fixture covers every atom, every logic key and both is values (so the browser's copy is tested on all).
     */
    public function test_fixture_covers_every_form(): void {
        $keys = [];
        $walk = function ($condition) use (&$walk, &$keys): void {
            if (!is_array($condition)) {
                return;
            }
            foreach ($condition as $key => $value) {
                $keys[is_string($key) ? $key : ''] = true;
                if ($key === 'is') {
                    $keys['is:' . $value] = true;
                }
                $walk(is_array($value) ? $value : null);
            }
        };
        $fixture = self::fixture();
        foreach ($fixture['holds'] as $case) {
            $walk($case['condition']);
        }
        $forms = ['ending', 'object', 'objective', 'activity', 'cleared', 'rule', 'time', 'is:before', 'is:after', 'not',
            'all', 'any'];
        foreach ($forms as $form) {
            $this->assertArrayHasKey($form, $keys, $form);
        }
        $this->assertGreaterThanOrEqual(20, count($fixture['holds']));
    }

    /**
     * A list chosen by condition: each entry but the last with a when, the last without; 1 to MAX_CHOICES entries.
     */
    public function test_check_choices(): void {
        $errors = [];
        $entries = conditions::check_choices([['when' => ['object' => 'cup'], 'line' => 'a'], ['line' => 'b']], 'start', $errors);
        $this->assertSame([], $errors);
        $this->assertCount(2, $entries);
        $broken = [
            'empty' => [],
            'not a list' => ['a' => ['line' => 'a']],
            'a first entry without when' => [['line' => 'a'], ['line' => 'b']],
            'a last entry with when' => [['when' => ['object' => 'cup'], 'line' => 'a']],
            'a bad when' => [['when' => ['rule' => 'hr-1'], 'line' => 'a'], ['line' => 'b']],
            'nine entries' => array_merge(array_fill(0, 8, ['when' => ['object' => 'cup'], 'line' => 'a']), [['line' => 'b']]),
        ];
        foreach ($broken as $case => $list) {
            $errors = [];
            conditions::check_choices($list, 'start', $errors);
            $this->assertNotEmpty($errors, $case);
        }
    }

    /**
     * A room clock: 1 to 8 times of 0 < minutes <= 600 with names of a-z, 0-9 and _, deadlines among them.
     */
    public function test_check_clock(): void {
        $errors = [];
        conditions::check_clock(['times' => ['boarding' => 8, 'departure' => 12.5], 'deadlines' => ['departure']], $errors);
        $this->assertSame([], $errors);
        $broken = [
            'not an object' => [1, 2],
            'no times' => ['times' => []],
            'an unknown key' => ['times' => ['boarding' => 8], 'zone' => 'UTC'],
            'a name with a capital' => ['times' => ['Boarding' => 8]],
            'a name with a hyphen' => ['times' => ['last-call' => 8]],
            'a time of 0' => ['times' => ['boarding' => 0]],
            'a time past 600' => ['times' => ['boarding' => 601]],
            'a time as text' => ['times' => ['boarding' => '8']],
            'nine times' => ['times' => array_combine(array_map(fn($i) => 't' . $i, range(1, 9)), range(1, 9))],
            'a deadline that is not a time' => ['times' => ['boarding' => 8], 'deadlines' => ['departure']],
            'a deadline twice' => ['times' => ['boarding' => 8], 'deadlines' => ['boarding', 'boarding']],
            'deadlines not a list' => ['times' => ['boarding' => 8], 'deadlines' => 'boarding'],
        ];
        foreach ($broken as $case => $clock) {
            $errors = [];
            conditions::check_clock($clock, $errors);
            $this->assertNotEmpty($errors, $case);
            $this->assertNull(conditions::clean_clock($clock), $case);
        }
        $this->assertNull(conditions::clean_clock(null));
    }

    /**
     * Time pressure scales the clock: 100 as written, 50 each time doubled, 0 as written except the deadlines, which
     * never come.
     */
    public function test_clock_seconds(): void {
        $clock = conditions::clean_clock(['times' => ['boarding' => 8, 'departure' => 12], 'deadlines' => ['departure']]);
        $this->assertSame(['boarding' => 480.0, 'departure' => 720.0], conditions::clock_seconds($clock, 100));
        $this->assertSame(['boarding' => 960.0, 'departure' => 1440.0], conditions::clock_seconds($clock, 50));
        $this->assertSame(['boarding' => 480.0, 'departure' => null], conditions::clock_seconds($clock, 0));
        $this->assertSame([], conditions::clock_seconds(null, 100));
    }
}
