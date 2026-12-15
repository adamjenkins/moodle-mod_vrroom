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

namespace mod_vrroom\local\scene;

/**
 * A cut scene check's message in the teacher's words (cutscene_words): each message comes from the real check
 * (cutscene_script::errors()), and what the teacher reads names the part, the value and why, with no data path.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(cutscene_words::class)]
final class cutscene_words_test extends \advanced_testcase {
    /**
     * A valid script: the student walks to the desk, the station officer stays at their post facing them.
     *
     * @return array
     */
    private static function script(): array {
        return [
            'needs' => ['cameras' => [], 'doors' => 0],
            'marks' => ['desk' => ['at' => [1, 0, 2]]],
            'dirs' => ['to_desk' => ['from' => 'start', 'to' => 'desk']],
            'moves' => [
                ['who' => 'visitor', 'from' => 0, 'to' => 2000, 'path' => ['start', 'desk'], 'face' => ['going' => 'to_desk']],
                ['who' => 'c-officer', 'from' => 0, 'to' => 2000, 'path' => ['post'], 'face' => ['towards' => 'visitor']],
            ],
            'cues' => [['at' => 2000, 'end' => true, 'when' => 'after']],
            'shots' => [['from' => 0, 'to' => 2000, 'view' => ['position' => [0, 1.6, 3], 'look' => [1, 1, 2]]]],
        ];
    }

    /**
     * The room the script is checked in: the station officer and a helmet.
     *
     * @return array {scene, context}
     */
    private static function room(): array {
        $scene = ['characters' => [['id' => 'c-officer', 'name' => 'Station officer']]];
        $context = [
            'characters' => ['c-officer' => true],
            'objects' => ['fs-helmet' => true],
            'places' => ['spawn' => [], 'spot' => [], 'anchor' => [], 'roleplay' => [], 'zone' => []],
            'cameras' => [],
            'known' => false,
        ];
        return [$scene, $context];
    }

    /**
     * Scripts the check refuses, and the words for each.
     *
     * @return array name => [change, words]
     */
    public static function refused_provider(): array {
        $notpoint = ', which is not a mark or a person in the scene';
        return [
            'a walk from a post' => [fn(array $s) => array_replace_recursive($s, ['dirs' => ['to_desk' => ['from' => 'post']]]),
                'the walk "to desk" starts at "post"' . $notpoint],
            'beside a post' => [function (array $s) {
                $s['moves'][1]['path'] = ['post', ['beside' => 'post', 'dir' => 'to_desk']];
                return $s;
            }, 'move 2 (Station officer) goes to beside "post"' . $notpoint],
            'facing nowhere' => [function (array $s) {
                $s['moves'][1]['face'] = ['towards' => 'nowhere'];
                return $s;
            }, 'move 2 (Station officer) faces "nowhere"' . $notpoint],
            'pointing at a post' => [function (array $s) {
                array_unshift($s['cues'], ['at' => 500, 'who' => 'c-officer', 'gesture' => 'point', 'target' => 'post']);
                return $s;
            }, 'cue 1 (Station officer) is aimed at "post"' . $notpoint],
            'walking to no mark' => [function (array $s) {
                $s['moves'][0]['path'] = ['start', 'cellar'];
                return $s;
            }, 'move 1 (the student) goes to "cellar", which is not a place of this cut scene'],
            'a place at a thing gone' => [function (array $s) {
                $s['marks']['helmet'] = ['object' => 'fs-gone'];
                return $s;
            }, 'the place "helmet" is at the thing "fs-gone", which is not a thing in the room'],
            'a broken view' => [function (array $s) {
                $s['shots'][0]['view'] = ['position' => [0, 1.6]];
                return $s;
            }, 'camera shot 1 cannot be stored as it is; change it and save again'],
        ];
    }

    /**
     * Each refusal reads as words, with no data path.
     *
     * @param callable $change Makes the script wrong.
     * @param string $words What the teacher reads.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('refused_provider')]
    public function test_refusal_in_words(callable $change, string $words): void {
        [$scene, $context] = self::room();
        $this->assertSame([], cutscene_script::errors(self::script(), $context), 'the base script is valid');
        $script = $change(self::script());
        $errors = cutscene_script::errors($script, $context);
        $this->assertNotEmpty($errors);
        $said = cutscene_words::of($scene, ['id' => 'helmet', 'title' => 'Helmet', 'script' => $script], 'script.' . $errors[0]);
        $this->assertSame($words, $said, $errors[0]);
        foreach (['script.', 'dirs.', 'moves[', 'cues[', 'marks.', 'shots['] as $path) {
            $this->assertStringNotContainsString($path, $said);
        }
    }

    /**
     * A refusal of the entry itself (its title) names it, not a path.
     */
    public function test_title(): void {
        [$scene] = self::room();
        // As editor_manager passes it: what follows "cutscenes[0].".
        $message = get_string('cutcheck_entry_title', 'mod_vrroom', (object)['where' => 'cutscenes[0]', 'max' => 100]);
        $entry = ['id' => 'x', 'title' => str_repeat('a', 200), 'script' => self::script()];
        $said = cutscene_words::of($scene, $entry, substr($message, strlen('cutscenes[0].')));
        $this->assertSame('the title cannot be stored as it is; change it and save again', $said);
    }
}
