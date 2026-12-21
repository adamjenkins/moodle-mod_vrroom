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

/**
 * mod_vrroom's side of character brains (vrroomcharacter_* plugins; dev-docs mavr/moodle-vrroomcharacter_ai/DESIGN.md):
 * finds the brains, has them check their keys on a character, puts their launch config on the characters given to
 * the viewer, and records the endings a brain's conversation reaches.
 *
 * Every call into a brain is guarded: whatever a brain throws, its character stays scripted and the room works.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class host {
    /** @var string The key on a character given to the viewer that carries a brain's launch config. */
    public const LAUNCH_KEY = 'brain';

    /** @var string[] Endings a brain records server-side, which the browser may not claim for its characters. */
    public const SERVER_ENDINGS = ['goal', 'effort'];

    /** @var array|null Cache: name => brain, of every installed brain (enabled or not). */
    private static ?array $installed = null;

    /** @var array|null Brains given by a test in place of the installed ones: name => [brain, enabled]. */
    private static ?array $testing = null;

    /**
     * The installed brains, enabled or not, by name.
     *
     * @return brain[] name => brain
     */
    public static function installed(): array {
        if (self::$testing !== null) {
            return array_map(fn($entry) => $entry[0], self::$testing);
        }
        if (self::$installed === null) {
            self::$installed = [];
            $installed = \core_plugin_manager::instance()->get_installed_plugins('vrroomcharacter') ?: [];
            foreach (array_keys($installed) as $name) {
                $class = '\\vrroomcharacter_' . $name . '\\brain';
                if (!preg_match(brain::NAME_PATTERN, (string)$name) || !class_exists($class)) {
                    continue;
                }
                if (!is_a($class, brain::class, true)) {
                    debugging("{$class} does not extend " . brain::class . ': not used', DEBUG_DEVELOPER);
                    continue;
                }
                self::$installed[(string)$name] = new $class();
            }
        }
        return self::$installed;
    }

    /**
     * The brains that are installed and switched on, by name.
     *
     * @return brain[] name => brain
     */
    public static function enabled(): array {
        if (self::$testing !== null) {
            return array_map(fn($entry) => $entry[0], array_filter(self::$testing, fn($entry) => $entry[1]));
        }
        $enabled = \mod_vrroom\plugininfo\vrroomcharacter::get_enabled_plugins() ?? [];
        return array_intersect_key(self::installed(), $enabled);
    }

    /**
     * Check the keys installed brains own on one character (scene_validator). A key no installed brain owns is left
     * alone: a room restored onto a site without the plugin must still load.
     *
     * @param array $character the character as stored
     * @param string $where where it is, for the messages ("characters[2]")
     * @return string[] error messages
     */
    public static function validate_character(array $character, string $where): array {
        $errors = [];
        foreach (self::installed() as $name => $brain) {
            if (!array_key_exists($name, $character)) {
                continue;
            }
            try {
                $found = $brain->validate($character);
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} validate() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                $found = [get_string('characterbrain_check_failed', 'mod_vrroom')];
            }
            foreach (is_array($found) ? $found : [] as $error) {
                if (is_string($error) && $error !== '') {
                    $errors[] = "{$where}: {$error}";
                }
            }
        }
        return $errors;
    }

    /**
     * The brain that runs one character here, with its launch config: the first enabled brain whose key the character
     * carries and which gives a config. Null = the character runs its scripted dialogue.
     *
     * @param \cm_info $cm the activity
     * @param array $character the character as stored (with persona and goal)
     * @param \stdClass|null $attempt the attempt, or null in a teacher's preview
     * @return array|null ['name' => string, 'module' => string, 'config' => array]
     */
    public static function brain_for(\cm_info $cm, array $character, ?\stdClass $attempt): ?array {
        foreach (self::enabled() as $name => $brain) {
            if (!array_key_exists($name, $character)) {
                continue;
            }
            try {
                $config = $brain->launch_config($cm, $character, $attempt);
                $module = $config === null ? '' : $brain->amd_module();
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} launch_config() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                continue;
            }
            if ($config === null) {
                continue;
            }
            if (!preg_match('/^vrroomcharacter_' . preg_quote($name, '/') . '\/[a-z0-9_-]+$/', $module)) {
                debugging("vrroomcharacter_{$name} amd_module() is not one of its own modules: '{$module}'", DEBUG_DEVELOPER);
                continue;
            }
            if (self::leaks($config, $character)) {
                debugging("vrroomcharacter_{$name} launch_config() holds the persona or goal: character left scripted",
                    DEBUG_DEVELOPER);
                continue;
            }
            return ['name' => (string)$name, 'module' => $module, 'config' => $config];
        }
        return null;
    }

    /**
     * Characters for the viewer: each installed brain's own key taken off (the viewer gets only the launch config),
     * and a character a brain runs here given its launch config under LAUNCH_KEY:
     * {name: plugin name, module: AMD module, config: the brain's config}.
     *
     * @param array $characters the characters as stored (persona and goal still on them)
     * @param \cm_info $cm the activity
     * @param \stdClass|null $attempt the attempt, or null in a teacher's preview
     * @param array|null $prepared the same characters already formatted for the viewer (scene_formatter), same order;
     *     null = use $characters
     * @return array the characters for the viewer
     */
    public static function prepare_characters(array $characters, \cm_info $cm, ?\stdClass $attempt,
            ?array $prepared = null): array {
        $out = $prepared ?? $characters;
        $installed = self::installed();
        foreach ($out as $i => $character) {
            if (!is_array($character)) {
                continue;
            }
            foreach (array_keys($installed) as $name) {
                unset($character[$name]);
            }
            unset($character[self::LAUNCH_KEY]);
            $stored = is_array($characters[$i] ?? null) ? $characters[$i] : $character;
            $brain = self::brain_for($cm, $stored, $attempt);
            if ($brain !== null) {
                $character[self::LAUNCH_KEY] = $brain;
            }
            $out[$i] = $character;
        }
        return $out;
    }

    /**
     * Whether a launch config contains the character's persona or goal text (or a long piece of either).
     *
     * @param array $config the config
     * @param array $character the character
     * @return bool
     */
    private static function leaks(array $config, array $character): bool {
        $json = \core_text::strtolower((string)json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        foreach (['persona', 'goal'] as $key) {
            $text = trim((string)($character[$key] ?? ''));
            if ($text === '') {
                continue;
            }
            $text = \core_text::strtolower($text);
            $encoded = trim((string)json_encode($text, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), '"');
            if (str_contains($json, $encoded)) {
                return true;
            }
            // A sentence of it is enough to give the answer away.
            foreach (preg_split('/(?<=[.!?])\s+/u', $text) as $sentence) {
                $sentence = trim((string)json_encode(trim($sentence), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), '"');
                if (\core_text::strlen($sentence) >= 24 && str_contains($json, $sentence)) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Use these brains in place of the installed ones (PHPUnit only); null goes back to the installed ones.
     *
     * @param array|null $brains name => brain (enabled), or name => [brain, bool enabled]
     * @return void
     */
    public static function set_brains_for_testing(?array $brains): void {
        if (!defined('PHPUNIT_TEST') || !PHPUNIT_TEST) {
            throw new \coding_exception('host::set_brains_for_testing() is for PHPUnit only');
        }
        self::$installed = null;
        if ($brains === null) {
            self::$testing = null;
            return;
        }
        self::$testing = [];
        foreach ($brains as $name => $entry) {
            self::$testing[(string)$name] = is_array($entry) ? [$entry[0], (bool)$entry[1]] : [$entry, true];
        }
    }

    /**
     * Forget the brains found (after an install, uninstall or switch).
     *
     * @return void
     */
    public static function reset_caches(): void {
        self::$installed = null;
    }
}
