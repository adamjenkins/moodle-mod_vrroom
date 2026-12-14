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

namespace mod_vrroom\local\packages;

/**
 * The package and world readers' messages are lang strings: every string id they name exists in lang/en, every
 * get_string() asks mod_vrroom, and no English text is left in their code (read from the readers' own source with PHP's
 * tokenizer; comments are not code).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversNothing]
final class reader_strings_test extends \advanced_testcase {
    /** @var string[] The readers, relative to the plugin. */
    private const READERS = ['classes/local/packages/package_reader.php', 'classes/local/packages/world_reader.php'];

    /**
     * A reader's tokens, without whitespace and comments.
     *
     * @param string $file The reader, relative to the plugin.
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

    public function test_every_reader_string_exists(): void {
        $manager = get_string_manager();
        $ids = [];
        foreach (self::READERS as $file) {
            $tokens = self::tokens($file);
            foreach ($tokens as $i => $token) {
                // Every get_string() asks mod_vrroom.
                if ($token->is(T_STRING) && $token->text === 'get_string' && ($tokens[$i + 1]->text ?? '') === '(') {
                    $component = self::arguments($tokens, $i + 1)[1] ?? [];
                    $this->assertSame("'mod_vrroom'", $component[0]->text ?? '', "$file:{$token->line}");
                }
                // Every string id the readers name, whether given to get_string() or kept in a list first.
                $idpattern = '/^\'((pkg|world)read_[a-z0-9_]+)\'$/';
                if ($token->is(T_CONSTANT_ENCAPSED_STRING) && preg_match($idpattern, $token->text, $m)) {
                    $ids[$m[1]] = "$file:{$token->line}";
                }
            }
        }
        $this->assertGreaterThan(100, count($ids));
        foreach ($ids as $id => $where) {
            $this->assertTrue($manager->string_exists($id, 'mod_vrroom'), "$where: no string $id in lang/en");
        }
    }

    public function test_no_reader_message_is_english_text(): void {
        $found = [];
        foreach (self::READERS as $file) {
            foreach (self::tokens($file) as $token) {
                // Text of three words or more, outside comments, is a message: it belongs in lang/en.
                if (
                    $token->is([T_CONSTANT_ENCAPSED_STRING, T_ENCAPSED_AND_WHITESPACE])
                    && preg_match('/[a-z]+ [a-z]+ [a-z]+/i', $token->text)
                ) {
                    $found[] = "$file:{$token->line}: {$token->text}";
                }
            }
        }
        $this->assertSame([], $found, 'English text in a reader (it must be a lang string)');
    }
}
