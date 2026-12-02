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

/**
 * The few Moodle functions and classes VR room's package reader uses, stood in for so it runs without a site (the
 * maker's checker, tools/vrpack-check.php). Loaded only by that script, never by Moodle (MOD_VRROOM_CHECKER).
 *
 * What differs from a site: the size limit is the hard one (a site may set a lower "largest package"); the
 * simulation modules are those in this copy of VR room (sim/<name>), as on a site that installed all of them.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Only tools/vrpack-check.php loads this (it defines both).
defined('MOODLE_INTERNAL') || die();
defined('MOD_VRROOM_CHECKER') || die();

// phpcs:disable moodle.NamingConventions.ValidFunctionName, moodle.Commenting.InlineComment
// phpcs:disable Squiz.Classes.ClassDeclaration.MultipleClasses, PSR1.Classes.ClassDeclaration.MultipleClasses

/** @var string The plugin's folder (this file is in tools/checker/). */
const MOD_VRROOM_CHECKER_ROOT = __DIR__ . '/../..';

// The plugin's classes and its simulation modules' classes, by namespace.
spl_autoload_register(function (string $class): void {
    $parts = explode('\\', ltrim($class, '\\'));
    $component = array_shift($parts);
    if ($component === 'mod_vrroom') {
        $file = MOD_VRROOM_CHECKER_ROOT . '/classes/' . implode('/', $parts) . '.php';
    } else if (preg_match('/^vrroomsim_([a-z][a-z0-9]*)$/', $component, $m)) {
        $file = MOD_VRROOM_CHECKER_ROOT . "/sim/{$m[1]}/classes/" . implode('/', $parts) . '.php';
    } else {
        return;
    }
    if (is_file($file)) {
        require_once($file);
    }
});

define('PARAM_NOTAGS', 'notags');
define('PARAM_TEXT', 'text');

/**
 * Moodle's clean_param() for the two types the reader uses: both strip tags, as Moodle does.
 *
 * @param mixed $value The value.
 * @param string $type PARAM_NOTAGS or PARAM_TEXT.
 * @return string
 */
function clean_param($value, $type) {
    $text = (string)$value;
    if ($type === PARAM_TEXT) {
        // PARAM_TEXT also drops multilang spans' tags; tags of any other kind go.
        $text = preg_replace('~</?(?:span|lang)[^>]*>~i', '', $text);
    }
    return strip_tags($text);
}

/**
 * Moodle's s(): text made safe for HTML.
 *
 * @param mixed $text The text.
 * @return string
 */
function s($text) {
    return htmlspecialchars((string)$text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/**
 * Moodle's get_config(): no site settings here, so every limit is the plugin's own.
 *
 * @param string $plugin The component.
 * @param string|null $name The setting.
 * @return bool
 */
function get_config($plugin, $name = null) {
    return false;
}

/**
 * The plugin's (and its modules') English strings, read from their lang files.
 *
 * @param string $component The component.
 * @return array
 */
function mod_vrroom_checker_strings(string $component): array {
    static $cache = [];
    if (!isset($cache[$component])) {
        $string = [];
        $file = $component === 'mod_vrroom' ? MOD_VRROOM_CHECKER_ROOT . '/lang/en/vrroom.php'
            : (preg_match('/^vrroomsim_([a-z][a-z0-9]*)$/', $component, $m)
                ? MOD_VRROOM_CHECKER_ROOT . "/sim/{$m[1]}/lang/en/{$component}.php" : '');
        if ($file && is_file($file)) {
            include($file);
        }
        $cache[$component] = $string;
    }
    return $cache[$component];
}

/**
 * Moodle's get_string() for the plugin's own strings ({$a} and {$a->name} filled in).
 *
 * @param string $key The key.
 * @param string $component The component.
 * @param mixed $a The value(s).
 * @return string
 */
function get_string($key, $component = 'moodle', $a = null) {
    $text = mod_vrroom_checker_strings((string)$component)[$key] ?? "[[{$key}]]";
    if (is_object($a) || is_array($a)) {
        foreach ((array)$a as $name => $value) {
            $text = str_replace('{$a->' . $name . '}', (string)$value, $text);
        }
    } else if ($a !== null) {
        $text = str_replace('{$a}', (string)$a, $text);
    }
    return $text;
}

/**
 * A fresh temporary directory, removed when the check ends.
 *
 * @return string
 */
function make_request_directory() {
    $dir = sys_get_temp_dir() . '/vrpack-check-' . bin2hex(random_bytes(6));
    mkdir($dir, 0700, true);
    register_shutdown_function(function () use ($dir): void {
        mod_vrroom_checker_remove($dir);
    });
    return $dir;
}

/**
 * Remove a directory and what is in it.
 *
 * @param string $dir The directory.
 */
function mod_vrroom_checker_remove(string $dir): void {
    if (!is_dir($dir)) {
        return;
    }
    $items = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($items as $item) {
        $item->isDir() ? rmdir($item->getPathname()) : unlink($item->getPathname());
    }
    rmdir($dir);
}

/**
 * Moodle's core_text, for the calls the reader makes.
 */
class core_text {
    /**
     * Length in characters.
     *
     * @param string $text The text.
     * @return int
     */
    public static function strlen($text) {
        return mb_strlen((string)$text, 'UTF-8');
    }

    /**
     * Part of a text, in characters.
     *
     * @param string $text The text.
     * @param int $start From.
     * @param int|null $length How many.
     * @return string
     */
    public static function substr($text, $start, $length = null) {
        return mb_substr((string)$text, $start, $length, 'UTF-8');
    }

    /**
     * Lower case.
     *
     * @param string $text The text.
     * @return string
     */
    public static function strtolower($text) {
        return mb_strtolower((string)$text, 'UTF-8');
    }
}

/**
 * Moodle's core_component, for the simulation modules: those in this copy of VR room.
 */
class core_component {
    /**
     * The plugins of a type: only vrroomsim is asked for.
     *
     * @param string $type The type.
     * @return array name => directory
     */
    public static function get_plugin_list($type) {
        $list = [];
        if ($type === 'vrroomsim') {
            foreach (glob(MOD_VRROOM_CHECKER_ROOT . '/sim/*/version.php') ?: [] as $file) {
                $list[basename(dirname($file))] = dirname($file);
            }
        }
        return $list;
    }
}

/**
 * Moodle's coding_exception.
 */
class coding_exception extends Exception {
}

/**
 * Moodle's time limit raiser: the checker runs from the command line, with no time limit.
 */
class core_php_time_limit {
    /**
     * Raise the time limit (nothing to do here).
     *
     * @param int $newlimit Seconds.
     */
    public static function raise($newlimit = 0) {
    }
}

define('MEMORY_HUGE', -4);

/**
 * Moodle's memory raiser: the most PHP allows from the command line.
 *
 * @param mixed $newlimit The limit.
 * @return bool
 */
function raise_memory_limit($newlimit) {
    return ini_set('memory_limit', '-1') !== false;
}

/**
 * Check packages and print what the server would say.
 *
 * @param string[] $args The command line (after the script).
 * @return int The exit code.
 */
function mod_vrroom_checker_main(array $args): int {
    $json = in_array('--json', $args, true);
    $files = array_values(array_filter($args, fn($a) => $a !== '--json'));
    if (!$files) {
        fwrite(STDERR, "Usage: php tools/vrpack-check.php [--json] <package.vrpack> [more.vrpack ...]\n");
        return 2;
    }
    $refused = false;
    $all = [];
    foreach ($files as $file) {
        if (!is_file($file)) {
            fwrite(STDERR, "{$file}: no such file\n");
            return 2;
        }
        $read = \mod_vrroom\local\packages\package_reader::read($file, make_request_directory());
        $refused = $refused || !$read['ok'];
        $all[] = ['file' => $file, 'ok' => $read['ok'], 'errors' => $read['errors'], 'warnings' => $read['warnings']];
    }
    if ($json) {
        echo json_encode($all, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), "\n";
        return $refused ? 1 : 0;
    }
    foreach ($all as $result) {
        echo $result['file'], ': ', $result['ok'] ? 'can be uploaded' : 'would be refused', "\n";
        foreach ($result['errors'] as $e) {
            echo '  REFUSED  ', trim("{$e['file']} {$e['key']}"), ': ', $e['message'], "\n";
        }
        foreach ($result['warnings'] as $w) {
            echo '  WARNING  ', trim("{$w['file']} {$w['key']}"), ': ', $w['message'], "\n";
        }
    }
    return $refused ? 1 : 0;
}
