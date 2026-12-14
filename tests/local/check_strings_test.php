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

namespace mod_vrroom\local;

/**
 * The messages of the checks a teacher meets (the package and world readers, the scene, graph and room validators and
 * what they relay, the model inspector, the simulation limits) are lang strings: every string id they name exists in
 * lang/en, every get_string() asks mod_vrroom, and no English text is left in their code (read from their own source
 * with PHP's tokenizer; comments, debugging() and coding_exception texts are for developers).
 *
 * graph_validator and conditions have JavaScript twins (graph.js, conditions.js) that still return English: the shared
 * fixtures (tests/fixtures/graphvalidate, tests/fixtures/conditions) hold that English and are checked on both sides.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversNothing]
final class check_strings_test extends \advanced_testcase {
    /** @var string[] The checks, relative to the plugin. */
    private const CHECKS = [
        'classes/local/graph/graph_validator.php',
        'classes/local/packages/glb_inspector.php',
        'classes/local/packages/package_reader.php',
        'classes/local/packages/world_reader.php',
        'classes/local/scene/conditions.php',
        'classes/local/scene/cutscene_script.php',
        'classes/local/scene/environment_registry.php',
        'classes/local/scene/room_items.php',
        'classes/local/scene/room_looks.php',
        'classes/local/scene/room_screens.php',
        'classes/local/scene/scene_validator.php',
        'classes/local/sim/registry.php',
    ];

    /** @var string The checks' string ids. */
    private const IDS = '/^\'((pkgread|worldread|scenecheck|glbcheck|condcheck|itemcheck|screencheck|cutcheck|graphcheck'
        . '|roomcheck|simcheck|looks)_[a-z0-9_]+)\'$/';

    /** @var string[] Calls whose text is for developers, not a teacher. */
    private const DEVELOPER = ['debugging', 'coding_exception'];

    /**
     * A check's tokens, without whitespace and comments.
     *
     * @param string $file The check, relative to the plugin.
     * @return array
     */
    private static function tokens(string $file): array {
        global $CFG;
        $tokens = \PhpToken::tokenize(file_get_contents($CFG->dirroot . '/mod/vrroom/' . $file));
        return array_values(array_filter($tokens, fn(\PhpToken $t) => !$t->isIgnorable()));
    }

    /**
     * The arguments of the call whose opening parenthesis is at $open: each a list of tokens.
     *
     * @param array $tokens The tokens.
     * @param int $open The index of "(".
     * @return array[]
     */
    private static function arguments(array $tokens, int $open): array {
        $args = [[]];
        $depth = 0;
        for ($i = $open; $i < count($tokens); $i++) {
            $text = $tokens[$i]->text;
            if (in_array($text, ['(', '[', '{'], true) || $tokens[$i]->is([T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES])) {
                $depth++;
                if ($depth === 1) {
                    continue;
                }
            } else if (in_array($text, [')', ']', '}'], true)) {
                $depth--;
                if ($depth === 0) {
                    break;
                }
            } else if ($text === ',' && $depth === 1) {
                $args[] = [];
                continue;
            }
            $args[count($args) - 1][] = $tokens[$i];
        }
        return $args;
    }

    public function test_every_check_string_exists(): void {
        $manager = get_string_manager();
        $ids = [];
        foreach (self::CHECKS as $file) {
            $tokens = self::tokens($file);
            foreach ($tokens as $i => $token) {
                // A check's string, and any component written out, is mod_vrroom's (a room pack's own texts are asked of
                // the pack's component, held in a variable).
                if ($token->is(T_STRING) && $token->text === 'get_string' && ($tokens[$i + 1]->text ?? '') === '(') {
                    [$id, $component] = self::arguments($tokens, $i + 1) + [[], []];
                    $named = count($id) === 1 && preg_match(self::IDS, $id[0]->text);
                    if ($named || (count($component) === 1 && $component[0]->is(T_CONSTANT_ENCAPSED_STRING))) {
                        $this->assertSame("'mod_vrroom'", $component[0]->text ?? '', "$file:{$token->line}");
                    }
                }
                // Every string id the checks name, whether given to get_string() or kept in a list first.
                if ($token->is(T_CONSTANT_ENCAPSED_STRING) && preg_match(self::IDS, $token->text, $m)) {
                    $ids[$m[1]] = "$file:{$token->line}";
                }
            }
        }
        $this->assertGreaterThan(500, count($ids));
        foreach ($ids as $id => $where) {
            $this->assertTrue($manager->string_exists($id, 'mod_vrroom'), "$where: no string $id in lang/en");
        }
    }

    public function test_no_check_message_is_english_text(): void {
        $found = [];
        foreach (self::CHECKS as $file) {
            // The calls each token is inside: the name before each open "(".
            $open = [];
            $tokens = self::tokens($file);
            foreach ($tokens as $i => $token) {
                if ($token->text === '(') {
                    $open[] = $i > 0 ? ltrim($tokens[$i - 1]->text, '\\') : '';
                } else if ($token->text === ')') {
                    array_pop($open);
                } else if (
                    $token->is([T_CONSTANT_ENCAPSED_STRING, T_ENCAPSED_AND_WHITESPACE])
                    && preg_match('/[a-z]+ [a-z]+ [a-z]+/i', $token->text)
                    && !array_intersect($open, self::DEVELOPER)
                ) {
                    // Text of three words or more, outside comments, is a message: it belongs in lang/en.
                    $found[] = "$file:{$token->line}: {$token->text}";
                }
            }
        }
        $this->assertSame([], $found, 'English text in a check (it must be a lang string)');
    }
}
