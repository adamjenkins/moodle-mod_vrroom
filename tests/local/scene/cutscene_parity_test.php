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
 * The server's cut scene check gives the browser's words: for each script of tests/fixtures/cutscene/check-cases.json,
 * cutscene_script::errors() returns exactly the fixture's messages, in order. The fixture is shared:
 * tests/js/cutscene_parity.test.mjs asserts the same messages from cutscene.js validateScript(), so a teacher sees one
 * wording per check and a translator one string.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(cutscene_script::class)]
final class cutscene_parity_test extends \advanced_testcase {
    /**
     * The shared fixture, decoded (objects as arrays).
     *
     * @return array {about, context, cases}
     */
    private static function fixture(): array {
        $json = file_get_contents(__DIR__ . '/../../fixtures/cutscene/check-cases.json');
        return json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * The fixture is not vacuous: a valid script and at least twenty refused ones.
     */
    public function test_fixture_has_cases(): void {
        $cases = self::fixture()['cases'];
        $this->assertGreaterThanOrEqual(21, count($cases));
        $this->assertSame([], $cases[0]['errors']);
        $this->assertCount(count($cases) - 1, array_filter($cases, fn($case) => $case['errors'] !== []));
    }

    /**
     * The fixture's cases.
     *
     * @return array name => [script, errors]
     */
    public static function case_provider(): array {
        $cases = [];
        foreach (self::fixture()['cases'] as $case) {
            $cases[$case['name']] = [$case['script'], $case['errors']];
        }
        return $cases;
    }

    /**
     * Each script gives the fixture's messages, the same as validateScript() gives.
     *
     * @param mixed $script the script
     * @param string[] $expected the messages, in order
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('case_provider')]
    public function test_same_messages_as_the_browser(mixed $script, array $expected): void {
        $fixture = self::fixture()['context'];
        $set = fn(array $ids) => array_fill_keys($ids, true);
        $context = [
            'characters' => $set($fixture['characters']),
            'objects' => $set($fixture['objects']),
            'places' => ['spawn' => [], 'spot' => [], 'anchor' => [], 'roleplay' => [], 'zone' => []],
            'cameras' => [],
            'known' => $fixture['known'],
        ];
        $this->assertSame($expected, cutscene_script::errors($script, $context));
    }
}
