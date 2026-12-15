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

namespace mod_vrroom\local\composer;

use mod_vrroom\local\scene\environment_registry;

/**
 * The room composer's props: the models installed room packs offer as composer parts (dev-docs mavr/moodle-mod_vrroom
 * DESIGN-room-composer.md, "Module contracts, stage 4", "4b. Props: vrroom-props/1").
 *
 * A room pack (sub-plugin vrroomenv_<pack>) may ship composer/props.json (schema vrroom-props/1) naming .glb models
 * under its composer/props/ folder. Each prop is keyed '<pack>/<id>' ('rooms/chairwood'); its name is the pack's lang
 * string prop_<id>, or its id when the pack has none. Every entry is checked when the file is read: a bad entry is left
 * out with a debugging() message, never fatal, and the rest of the pack's props are kept.
 *
 * The server never opens a prop's model: the walk floor is made from the prop's box (size), as for every kit part.
 * composerprop.php serves the models props.json names, and nothing else.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_props {
    /** @var string The schema of a pack's props.json. */
    public const SCHEMA = 'vrroom-props/1';

    /** @var string Where a pack keeps its props.json, relative to the pack's directory. */
    public const MANIFEST = 'composer/props.json';

    /** @var string The folder of a pack every prop's model must be in. */
    public const FOLDER = 'composer/props/';

    /** @var string Pattern of a prop's id. */
    public const ID_PATTERN = '/^[a-z][a-z0-9]{1,29}$/';

    /** @var int Largest prop model, in bytes (2 MB, the contract's: a prop is loaded by every visitor of every room it is in). */
    public const MAX_BYTES = 2097152;

    /** @var string[] The palette's groups, in the order the page shows them. */
    public const CATEGORIES = ['seating', 'tables', 'storage', 'plants', 'lighting', 'decor', 'equipment'];

    /** @var float Largest width, height or depth of a prop's box, in metres (composer_document::MAX_EXTENT: the walk grid's). */
    public const MAX_SIZE = 50.0;

    /** @var int Most seat points on one prop (a long bench or a row of seats; more is a mistake in the file). */
    public const MAX_SEATS = 20;

    /** @var string The served model's MIME type. */
    public const MIMETYPE = 'model/gltf-binary';

    /** @var array|null Every installed pack's props, once read: key => prop. */
    private static ?array $props = null;

    /** @var array|null PHPUnit only: pack name => directory, instead of the installed packs. */
    private static ?array $testpacks = null;

    /**
     * Every installed pack's props, checked; a bad entry is left out with a debugging() message.
     *
     * @return array key => ['key' => '<pack>/<id>', 'pack' => string, 'id' => string, 'name' => string,
     *     'file' => string (relative to the pack), 'path' => string (absolute), 'category' => string,
     *     'size' => float[3], 'obstacle' => bool, 'seats' => [['position' => float[3], 'yaw' => float]],
     *     'triangles' => int, 'bytes' => int], sorted by key
     */
    public static function all(): array {
        if (self::$props !== null) {
            return self::$props;
        }
        $props = [];
        foreach (self::packs() as $pack => $dir) {
            $file = $dir . '/' . self::MANIFEST;
            if (!is_readable($file)) {
                continue;
            }
            $json = file_get_contents($file);
            $parsed = $json === false
                ? ['props' => [], 'errors' => ['cannot read ' . self::MANIFEST]]
                : self::parse($json, (string)$pack, $dir);
            foreach ($parsed['errors'] as $error) {
                debugging('Room pack ' . $pack . ', ' . self::MANIFEST . ': ' . $error, DEBUG_DEVELOPER);
            }
            foreach ($parsed['props'] as $prop) {
                $props[$prop['key']] = $prop;
            }
        }
        ksort($props, SORT_STRING);
        self::$props = $props;
        return self::$props;
    }

    /**
     * One prop, by its key.
     *
     * @param string $key '<pack>/<id>'
     * @return array|null The prop as all() gives it, or null when no installed pack has it.
     */
    public static function get(string $key): ?array {
        return self::all()[$key] ?? null;
    }

    /**
     * A prop's model, for composerprop.php: only a file props.json names, checked to be inside the pack's composer/props/.
     *
     * @param string $key '<pack>/<id>'
     * @return array|null ['path' => absolute path, 'mimetype' => string], or null
     */
    public static function file(string $key): ?array {
        $prop = self::get($key);
        if ($prop === null || !is_file($prop['path'])) {
            return null;
        }
        return ['path' => $prop['path'], 'mimetype' => self::MIMETYPE];
    }

    /**
     * The URL revision of a prop's model, as environment_registry::file_revision() makes a room file's: the pack's
     * installed version and a short hash of the file's size and modification time, so it changes whenever the file does.
     *
     * @param string $key '<pack>/<id>'
     * @return string '<version>-<hash>', or '' when there is no such prop
     */
    public static function revision(string $key): string {
        $file = self::file($key);
        if ($file === null) {
            return '';
        }
        clearstatcache(true, $file['path']);
        $stamp = @filesize($file['path']) . ':' . @filemtime($file['path']);
        $pack = self::get($key)['pack'];
        $version = (int)get_config(environment_registry::PLUGINTYPE . '_' . $pack, 'version');
        return ($version > 0 ? $version : 1) . '-' . substr(sha1($stamp), 0, 10);
    }

    /**
     * Whether a revision from a URL is the prop model's current one (composerprop.php then sends it as immutable).
     *
     * @param string $key '<pack>/<id>'
     * @param string $revision The revision from the URL.
     * @return bool
     */
    public static function is_current_revision(string $key, string $revision): bool {
        $current = self::revision($key);
        return $current !== '' && hash_equals($current, $revision);
    }

    /**
     * The URL of a prop's model: composerprop.php/<pack>/<revision>/<id>.glb.
     *
     * @param string $key '<pack>/<id>' of an installed prop
     * @return \moodle_url
     */
    public static function url(string $key): \moodle_url {
        [$pack, $id] = explode('/', $key, 2);
        $revision = self::revision($key);
        return \moodle_url::make_file_url('/mod/vrroom/composerprop.php', "/{$pack}/{$revision}/{$id}.glb");
    }

    /**
     * The props as the composer page's catalogue has them (composer_document::page_catalogue()).
     *
     * @return array [['key', 'name', 'category', 'size', 'obstacle', 'seats', 'triangles', 'bytes', 'url']], by key
     */
    public static function page_list(): array {
        $list = [];
        foreach (self::all() as $key => $prop) {
            $list[] = [
                'key' => $key,
                'name' => $prop['name'],
                'category' => $prop['category'],
                'size' => $prop['size'],
                'obstacle' => $prop['obstacle'],
                'seats' => $prop['seats'],
                'triangles' => $prop['triangles'],
                'bytes' => $prop['bytes'],
                'url' => self::url($key)->out(false),
            ];
        }
        return $list;
    }

    /**
     * Read one pack's props.json: every entry checked, the good ones kept, a reason for each one left out.
     *
     * @param string $json The file's contents.
     * @param string $pack The pack's name.
     * @param string $dir The pack's directory.
     * @return array ['props' => list of props as all() gives them, 'errors' => string[]]
     */
    public static function parse(string $json, string $pack, string $dir): array {
        $data = json_decode($json, true, 16);
        if (!is_array($data) || ($data['schema'] ?? null) !== self::SCHEMA) {
            return ['props' => [], 'errors' => ['not a ' . self::SCHEMA . ' file']];
        }
        $entries = $data['props'] ?? null;
        if (!is_array($entries) || !array_is_list($entries)) {
            return ['props' => [], 'errors' => ['props is not a list']];
        }
        $props = [];
        $errors = [];
        $seen = [];
        foreach ($entries as $i => $entry) {
            $error = null;
            $prop = self::check_prop($entry, $pack, $dir, $error);
            if ($prop === null) {
                $errors[] = "props[{$i}]: {$error}";
                continue;
            }
            if (isset($seen[$prop['id']])) {
                $errors[] = "props[{$i}]: id {$prop['id']} is given twice";
                continue;
            }
            $seen[$prop['id']] = true;
            $props[] = $prop;
        }
        return ['props' => $props, 'errors' => $errors];
    }

    /**
     * Forget the props read (read them again on the next call).
     */
    public static function reset_caches(): void {
        self::$props = null;
    }

    /**
     * PHPUnit only: read the props of these packs instead of the installed ones (a test cannot install a sub-plugin).
     *
     * @param array|null $packs pack name => directory; null restores discovery of the installed packs
     */
    public static function phpunit_set_packs(?array $packs): void {
        if (!defined('PHPUNIT_TEST') || !PHPUNIT_TEST) {
            throw new \coding_exception('composer_props::phpunit_set_packs() is for PHPUnit only.');
        }
        self::$testpacks = $packs;
        self::reset_caches();
    }

    /**
     * The packs to read: every installed vrroomenv sub-plugin (as environment_registry finds them), or the test packs.
     *
     * @return array pack name => directory
     */
    private static function packs(): array {
        if (self::$testpacks !== null) {
            return self::$testpacks;
        }
        $dirs = [];
        foreach (\core_component::get_plugin_list(environment_registry::PLUGINTYPE) as $name => $dir) {
            if ($name === environment_registry::BUILTIN_PACK) {
                // The name is taken by the bundled rooms.
                continue;
            }
            if (get_config(environment_registry::PLUGINTYPE . '_' . $name, 'version')) {
                $dirs[$name] = $dir;
            }
        }
        return $dirs;
    }

    /**
     * One entry of props.json, checked.
     *
     * @param mixed $entry The entry.
     * @param string $pack The pack's name.
     * @param string $dir The pack's directory.
     * @param string|null $error Set to the reason when the entry is left out.
     * @return array|null The prop as all() gives it, or null when it is left out.
     */
    private static function check_prop($entry, string $pack, string $dir, ?string &$error): ?array {
        if (!is_array($entry) || array_is_list($entry)) {
            $error = 'not an object';
            return null;
        }
        $id = $entry['id'] ?? null;
        if (!is_string($id) || preg_match(self::ID_PATTERN, $id) !== 1) {
            $error = 'bad id';
            return null;
        }
        $file = $entry['file'] ?? null;
        $path = is_string($file) ? self::model_path($dir, $file) : null;
        if ($path === null) {
            $error = "{$id}: file is not a .glb file in " . self::FOLDER;
            return null;
        }
        $bytes = (int)filesize($path);
        if ($bytes > self::MAX_BYTES) {
            $error = "{$id}: file is larger than " . self::MAX_BYTES . ' bytes';
            return null;
        }
        $category = $entry['category'] ?? null;
        if (!is_string($category) || !in_array($category, self::CATEGORIES, true)) {
            $error = "{$id}: unknown category";
            return null;
        }
        $size = $entry['size'] ?? null;
        if (
            !is_array($size) || !array_is_list($size) || count($size) !== 3
                || count(array_filter($size, fn($v) => self::is_number($v) && $v > 0 && $v <= self::MAX_SIZE)) !== 3
        ) {
            $error = "{$id}: size is not three positive numbers";
            return null;
        }
        $obstacle = $entry['obstacle'] ?? true;
        if (!is_bool($obstacle)) {
            $error = "{$id}: obstacle is not true or false";
            return null;
        }
        $seats = self::check_seats($entry['seats'] ?? []);
        if ($seats === null) {
            $error = "{$id}: seats are not a list of {position: [x, y, z], yaw}";
            return null;
        }
        $counts = [];
        foreach (['triangles' => 0, 'bytes' => $bytes] as $key => $default) {
            $value = $entry[$key] ?? $default;
            if (!is_int($value) || $value < 0) {
                $error = "{$id}: {$key} is not a whole number";
                return null;
            }
            $counts[$key] = $value;
        }
        return [
            'key' => $pack . '/' . $id,
            'pack' => $pack,
            'id' => $id,
            'name' => self::name($pack, $id),
            'file' => $file,
            'path' => $path,
            'category' => $category,
            'size' => array_map('floatval', $size),
            'obstacle' => $obstacle,
            'seats' => $seats,
            'triangles' => $counts['triangles'],
            'bytes' => $counts['bytes'],
        ];
    }

    /**
     * A prop's seat points: a list of {position: [x, y, z] in the prop's own frame, yaw (degrees, optional, 0)}.
     *
     * @param mixed $seats The entry's seats.
     * @return array|null [['position' => float[3], 'yaw' => float]], or null when they are malformed
     */
    private static function check_seats($seats): ?array {
        if (!is_array($seats) || !array_is_list($seats) || count($seats) > self::MAX_SEATS) {
            return null;
        }
        $clean = [];
        foreach ($seats as $seat) {
            $position = is_array($seat) ? ($seat['position'] ?? null) : null;
            $yaw = is_array($seat) ? ($seat['yaw'] ?? 0) : null;
            if (
                !is_array($position) || !array_is_list($position) || count($position) !== 3
                    || count(array_filter($position, fn($v) => self::is_number($v) && abs((float)$v) <= self::MAX_SIZE)) !== 3
                    || !self::is_number($yaw) || abs((float)$yaw) > 360
            ) {
                return null;
            }
            $clean[] = ['position' => array_map('floatval', $position), 'yaw' => (float)$yaw];
        }
        return $clean;
    }

    /**
     * The absolute path of a prop's model, only when it is an existing .glb file inside the pack's composer/props/.
     *
     * @param string $dir The pack's directory.
     * @param string $file The path props.json gives, relative to the pack.
     * @return string|null
     */
    private static function model_path(string $dir, string $file): ?string {
        if (
            !str_starts_with($file, self::FOLDER) || str_contains($file, '..') || str_contains($file, '\\')
                || preg_match('/\.glb$/', $file) !== 1 || strlen($file) > 255
        ) {
            return null;
        }
        $root = realpath($dir . '/' . self::FOLDER);
        $path = realpath($dir . '/' . $file);
        if ($root === false || $path === false || !is_file($path) || !str_starts_with($path, $root . DIRECTORY_SEPARATOR)) {
            return null;
        }
        return $path;
    }

    /**
     * A prop's name: the pack's lang string prop_<id>, or the id when the pack has none.
     *
     * @param string $pack The pack's name.
     * @param string $id The prop's id.
     * @return string Plain text.
     */
    private static function name(string $pack, string $id): string {
        $component = environment_registry::PLUGINTYPE . '_' . $pack;
        $key = 'prop_' . $id;
        return get_string_manager()->string_exists($key, $component) ? get_string($key, $component) : $id;
    }

    /**
     * Whether a value is a finite int or float.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }
}
