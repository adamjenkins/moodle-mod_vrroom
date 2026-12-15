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

use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\room_looks;
use mod_vrroom\local\scene\room_screens;

/**
 * A room composer composition (composer.json, schema vrroom-composer/1): its checks, and the manifest room built from
 * it (dev-docs mavr/moodle-mod_vrroom DESIGN-room-composer.md, "Module contracts (stage 1)", "Module contracts,
 * stage 2: levels, stairs, railings" and "Module contracts, stage 3: an uploaded model").
 *
 * Nothing the browser sends is trusted: check() reads the composition whole and gives back a clean copy holding only
 * the keys of the contract, or the reasons it is refused, in words a teacher can act on. room() builds the manifest
 * room from a checked composition; the package reader then checks that room again with the room checks of every
 * other package.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_document {
    /** @var string The composition's schema. */
    public const SCHEMA = 'vrroom-composer/1';

    /** @var string Pattern of a room's id (as a package's id). */
    public const ID_PATTERN = '/^[a-z0-9][a-z0-9-]{0,39}$/';

    /** @var string Pattern of a place's name. */
    public const PLACE_PATTERN = '/^[a-z0-9][a-z0-9_]{0,59}$/';

    /** @var string[] The kinds of place. */
    public const PLACE_KINDS = ['start', 'spot', 'zone', 'seat', 'screen', 'pa'];

    /** @var int Most parts in a composition. */
    public const MAX_PARTS = 400;

    /** @var int Most places in a composition. */
    public const MAX_PLACES = 200;

    /** @var int Most levels: the ground and up to three upper floors. */
    public const MAX_LEVELS = 4;

    /** @var float[] How far a level may be above the one below it, least and most, in metres. */
    public const LEVEL_GAP = [2.4, 6.0];

    /** @var int Longest level name, in characters. */
    public const MAX_LEVEL_NAME = 40;

    /** @var float How much higher than the highest level the room's bounds reach, in metres. */
    public const LEVEL_TOP = 3.0;

    /** @var int Longest title, in characters. */
    public const MAX_TITLE = 100;

    /** @var int Longest sign text, in characters. */
    public const MAX_SIGN = 60;

    /** @var int Most openings in one wall. */
    public const MAX_OPENINGS = 20;

    /** @var int Largest composition the server reads, in bytes (400 parts and 200 places fit in far less). */
    public const MAX_BYTES = 524288;

    /** @var float Farthest a part or place may be from the origin in plan, in metres (a kit room's; a model room's places
     * follow its model, MODEL_REACH). */
    public const REACH = 200.0;

    /** @var float How far past its model's bounds a model room's place may be, in metres, along x, y and z. */
    public const MODEL_REACH = 5.0;

    /** @var float Largest width or depth of a resizable part, in metres. */
    public const MAX_SIZE = 50.0;

    /** @var float Widest the floors may reach together, along x or z, in metres: the walk grid is then at most
     * 1000 x 1000 cells of composer_walk::CELL, which the server works out within its time and memory. */
    public const MAX_EXTENT = 50.0;

    /** @var float Lowest and highest wall, in metres. */
    public const WALL_HEIGHTS = [1.0, 6.0];

    /** @var float The margin round the floors that makes the room's bounds, in metres. */
    public const MARGIN = 0.5;

    /** @var float Lowest top of a room's bounds, in metres above its floor. */
    public const MIN_TOP = 3.5;

    /** @var string Pattern of a model room's file name: a .glb file, with no folder in its name. */
    public const MODEL_FILE_PATTERN = '/^[^\/\\\\]+\.glb$/i';

    /** @var float How far behind a seat its approach may be before it is refused (m): one would step over the seat. */
    public const BEHIND = 0.1;

    /** @var float How far in front of a seat its approach is, when the composition gives none (m). */
    public const APPROACH = 0.6;

    /** @var array The lights of a composed room: the indoor default of the built-in rooms (the café's). */
    public const LIGHTS = [
        ['type' => 'hemisphere', 'intensity' => 3.0, 'skycolor' => '#eef2fb', 'groundcolor' => '#c8b08c'],
        ['type' => 'directional', 'intensity' => 1.5, 'color' => '#ffe2b4', 'position' => [-6, 12, 14]],
    ];

    /** @var array|null The catalogue, once read. */
    private static ?array $catalogue = null;

    /**
     * The parts catalogue (environments/composer/catalogue.json), decoded.
     *
     * @return array {schema, grid, wall, parts: {type: {size, resizable, obstacle, colour, styles, ...}}}
     */
    public static function catalogue(): array {
        if (self::$catalogue === null) {
            $path = dirname(__DIR__, 3) . '/environments/composer/catalogue.json';
            $data = json_decode((string)file_get_contents($path), true);
            if (!is_array($data) || !is_array($data['parts'] ?? null)) {
                throw new \coding_exception('The room composer\'s parts catalogue is missing or damaged');
            }
            self::$catalogue = $data;
        }
        return self::$catalogue;
    }

    /**
     * The catalogue the composer page gets: catalogue() and the installed packs' props (contract stage 4b), each with the
     * URL of its model. catalogue() itself stays the file as it is (the node tests read the same file).
     *
     * @return array catalogue() plus 'props' => [{key, name, category, size, obstacle, seats, triangles, bytes, url}]
     */
    public static function page_catalogue(): array {
        return self::catalogue() + ['props' => composer_props::page_list()];
    }

    /**
     * The spec of a part, as a catalogue entry: the catalogue's entry of its type, or for a prop ({type: 'prop', prop:
     * '<pack>/<id>'}) one made from the prop: its size, not resizable, its obstacle flag and seats. A prop is looked up
     * in the catalogue's 'props' list when it has one (page_catalogue(), as the page's walk does), else among the
     * installed props (composer_props).
     *
     * @param array $part The part.
     * @param array $catalogue The catalogue (catalogue() or page_catalogue()).
     * @return array|null {size, resizable, obstacle, seats?, ...}, or null for an unknown type or prop
     */
    public static function part_spec(array $part, array $catalogue): ?array {
        $type = $part['type'] ?? null;
        if ($type !== 'prop') {
            $spec = is_string($type) ? ($catalogue['parts'][$type] ?? null) : null;
            return is_array($spec) ? $spec : null;
        }
        $key = $part['prop'] ?? null;
        if (!is_string($key)) {
            return null;
        }
        $prop = null;
        if (isset($catalogue['props']) && is_array($catalogue['props'])) {
            foreach ($catalogue['props'] as $entry) {
                if (is_array($entry) && ($entry['key'] ?? null) === $key) {
                    $prop = $entry;
                    break;
                }
            }
        } else {
            $prop = composer_props::get($key);
        }
        if ($prop === null) {
            return null;
        }
        return [
            'size' => array_map('floatval', $prop['size']),
            'resizable' => [],
            'obstacle' => (bool)$prop['obstacle'],
            'seats' => $prop['seats'] ?? [],
        ];
    }

    /**
     * The seats a prop part offers, in the room: each of its seat points turned by the part's rot and moved to the part's
     * place, facing rot + the seat's own yaw, with the default approach (approach(): APPROACH in front, on the part's
     * floor; never behind). A seat place named on one is checked as any seat is, a chair's among them.
     *
     * @param array $part A checked prop part ({type: 'prop', prop, level, x, z, rot}).
     * @param array $doc The composition (its levels).
     * @param array|null $catalogue The catalogue to find the prop in (part_spec()); null for catalogue().
     * @return array [['position' => float[3], 'yaw' => float, 'approach' => float[3]]], [] when it has none
     */
    public static function prop_seats(array $part, array $doc, ?array $catalogue = null): array {
        $spec = self::part_spec($part, $catalogue ?? self::catalogue());
        if ($spec === null || empty($spec['seats'])) {
            return [];
        }
        $rot = (int)($part['rot'] ?? 0);
        $rad = deg2rad($rot);
        [$cos, $sin] = [cos($rad), sin($rad)];
        $floory = (float)($doc['levels'][(int)($part['level'] ?? 0)]['y'] ?? 0.0);
        $seats = [];
        foreach ($spec['seats'] as $seat) {
            [$sx, $sy, $sz] = array_map('floatval', $seat['position']);
            $seatyaw = (float)($seat['yaw'] ?? 0);
            // Local to world: a turn by rot about y, where forward (0, 0, 1) becomes (sin rot, 0, cos rot).
            $position = [
                round((float)$part['x'] + $sx * $cos + $sz * $sin, 3),
                round($floory + $sy, 3),
                round((float)$part['z'] - $sx * $sin + $sz * $cos, 3),
            ];
            $yaw = fmod($rot + $seatyaw, 360.0);
            $yaw = $yaw < 0 ? $yaw + 360.0 : $yaw;
            $seats[] = ['position' => $position, 'yaw' => $yaw, 'approach' => self::approach($position, $yaw, $floory)];
        }
        return $seats;
    }

    /**
     * Check a composition.
     *
     * A model room's places are checked against its model's bounds when they are given (the store reads the model, then
     * checks again with them): within MODEL_REACH of the bounds along x, y and z. Without them, they need only be within
     * package_reader::INSIDE_REACH, as every room's places must be. Kit rooms are not affected by the bounds.
     *
     * @param string $json composer.json as the browser sent it
     * @param array|null $modelbounds For a model room, its model's bounds {min: [x, y, z], max: [x, y, z]}
     *     (composer_model::read_glb()'s), or null when they are not known yet.
     * @return array [doc|null (the composition with only the contract's keys, numbers as numbers), string[] errors]
     */
    public static function check(string $json, ?array $modelbounds = null): array {
        if (strlen($json) > self::MAX_BYTES) {
            return [null, [get_string('composertoolarge', 'mod_vrroom', display_size(self::MAX_BYTES))]];
        }
        $data = json_decode($json, true, 16);
        if (!is_array($data) || array_is_list($data)) {
            return [null, [get_string('composerbadjson', 'mod_vrroom')]];
        }
        $errors = [];
        if (($data['schema'] ?? null) !== self::SCHEMA) {
            return [null, [get_string('composerbadschema', 'mod_vrroom', self::SCHEMA)]];
        }
        $catalogue = self::catalogue();
        $doc = ['schema' => self::SCHEMA];

        $id = $data['id'] ?? null;
        if (!is_string($id) || preg_match(self::ID_PATTERN, $id) !== 1) {
            $errors[] = get_string('composerbadid', 'mod_vrroom');
        }
        $doc['id'] = is_string($id) ? $id : '';

        $title = self::plain_text($data['title'] ?? null, self::MAX_TITLE);
        if ($title === null || $title === '') {
            $errors[] = get_string('composerbadtitle', 'mod_vrroom', self::MAX_TITLE);
        }
        $doc['title'] = (string)$title;

        $grid = $data['grid'] ?? $catalogue['grid'];
        if (!self::is_number($grid) || abs((float)$grid - (float)$catalogue['grid']) > 1e-9) {
            $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'grid');
        }
        $doc['grid'] = (float)$catalogue['grid'];

        // The base: the kit of parts (stages 1 and 2), or one of the activity's uploaded .glb models (stage 3).
        $doc['base'] = self::check_base($data['base'] ?? ['kind' => 'kit'], $errors);
        $model = $doc['base']['kind'] === 'model';

        $doc['levels'] = self::check_levels($data['levels'] ?? [['name' => 'ground', 'y' => 0]], $errors);

        // A model room has no parts and only the ground level: the model is the room.
        $parts = $model ? ($data['parts'] ?? []) : ($data['parts'] ?? null);
        if ($model && ($parts !== [] || count($doc['levels']) !== 1 || abs((float)$doc['levels'][0]['y']) > 1e-9)) {
            $errors[] = get_string('composermodelparts', 'mod_vrroom');
            return [null, $errors];
        }
        $places = $data['places'] ?? null;
        if (
            !is_array($parts) || !array_is_list($parts) || count($parts) > self::MAX_PARTS
                || !is_array($places) || !array_is_list($places) || count($places) > self::MAX_PLACES
        ) {
            $errors[] = get_string('composertoomany', 'mod_vrroom', ['parts' => self::MAX_PARTS, 'places' => self::MAX_PLACES]);
            return [null, $errors];
        }
        $doc['parts'] = [];
        foreach ($parts as $i => $part) {
            $clean = self::check_part($i, $part, $catalogue, count($doc['levels']), $errors);
            if ($clean !== null) {
                $doc['parts'][] = $clean;
            }
        }
        if (!$model && !array_filter($doc['parts'], fn($p) => $p['type'] === 'floor')) {
            $errors[] = get_string('composernofloor', 'mod_vrroom');
        }
        $extent = self::floor_extent($doc, $catalogue);
        if (
            $extent !== null && max($extent['max'][0] - $extent['min'][0], $extent['max'][1] - $extent['min'][1])
                > self::MAX_EXTENT + 1e-9
        ) {
            $errors[] = get_string('composertoowide', 'mod_vrroom', self::MAX_EXTENT);
        }
        $doc['places'] = self::check_places($places, $doc, $catalogue, $errors, $model ? $modelbounds : null);

        if (array_key_exists('sky', $data)) {
            if (!is_string($data['sky']) || preg_match('/^#[0-9a-fA-F]{6}$/', $data['sky']) !== 1) {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'sky');
            } else {
                $doc['sky'] = strtolower($data['sky']);
            }
        }
        if (array_key_exists('mood', $data)) {
            if (!is_string($data['mood']) || preg_match(room_looks::WORD_PATTERN, $data['mood']) !== 1) {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'mood');
            } else {
                $doc['mood'] = $data['mood'];
            }
        }
        // The maker's own licence statement, when they give one (never held to a list).
        if (array_key_exists('licence', $data) && $data['licence'] !== '' && $data['licence'] !== null) {
            $licence = self::plain_text($data['licence'], environment_registry::MAX_LICENCE_LENGTH);
            if ($licence === null || $licence === '' || !environment_registry::valid_package_licence($licence)) {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'licence');
            } else {
                $doc['licence'] = $licence;
            }
        }
        return $errors ? [null, $errors] : [$doc, []];
    }

    /**
     * The base of a composition: {kind: 'kit'}, or {kind: 'model', asset: {itemid, filename}} naming a file of the
     * activity's own assets area (editor_manager::ASSET_AREA, filepath '/'): an itemid that is an int of at least 1, and a
     * file name ending in .glb with no folder in it, as Moodle stores it (PARAM_FILE). Only the name is checked here;
     * composer_store::save() finds the file in this activity's context, and nowhere else.
     *
     * @param mixed $base The composition's base.
     * @param string[] $errors Errors, appended to.
     * @return array The clean base ({kind: 'kit'} when it is refused).
     */
    private static function check_base($base, array &$errors): array {
        $kind = is_array($base) ? ($base['kind'] ?? null) : null;
        if ($kind === 'kit') {
            return ['kind' => 'kit'];
        }
        if ($kind === 'model') {
            $asset = is_array($base['asset'] ?? null) ? $base['asset'] : [];
            $itemid = $asset['itemid'] ?? null;
            $filename = $asset['filename'] ?? null;
            if (
                is_int($itemid) && $itemid >= 1 && is_string($filename) && strlen($filename) <= 255
                    && mb_check_encoding($filename, 'UTF-8') && preg_match(self::MODEL_FILE_PATTERN, $filename) === 1
                    && clean_param($filename, PARAM_FILE) === $filename
            ) {
                return ['kind' => 'model', 'asset' => ['itemid' => $itemid, 'filename' => $filename]];
            }
        }
        $errors[] = get_string('composerbadbase', 'mod_vrroom');
        return ['kind' => 'kit'];
    }

    /**
     * Whether a checked composition is a room made from an uploaded model.
     *
     * @param array $doc The composition, from check().
     * @return bool
     */
    public static function is_model(array $doc): bool {
        return ($doc['base']['kind'] ?? 'kit') === 'model';
    }

    /**
     * The levels: at most MAX_LEVELS, each {name (plain text, at most MAX_LEVEL_NAME characters), y, and optionally
     * ceiling}; level 0 is the ground at y 0, and each level above is LEVEL_GAP (2.4 to 6 m) above the one below it.
     * ceiling is 'flat' (a ceiling, or on the top level the roof, drawn in room.glb and never walked on) or 'none';
     * only 'flat' is kept, so a level without one is stored as before.
     *
     * @param mixed $levels The composition's levels.
     * @param string[] $errors Errors, appended to.
     * @return array [{name, y, ceiling?}]
     */
    private static function check_levels($levels, array &$errors): array {
        if (!is_array($levels) || !array_is_list($levels) || !$levels || count($levels) > self::MAX_LEVELS) {
            $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'levels');
            return [['name' => 'ground', 'y' => 0.0]];
        }
        $clean = [];
        $bad = false;
        foreach ($levels as $i => $level) {
            $name = is_array($level) ? self::plain_text($level['name'] ?? null, self::MAX_LEVEL_NAME) : null;
            $y = is_array($level) ? ($level['y'] ?? null) : null;
            if ($name === null || $name === '' || !self::is_number($y) || abs((float)$y) > self::REACH) {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', "levels[{$i}]");
                $clean[] = ['name' => 'ground', 'y' => 0.0];
                $bad = true;
                continue;
            }
            $entry = ['name' => $name, 'y' => (float)$y];
            $ceiling = $level['ceiling'] ?? 'none';
            if ($ceiling === 'flat') {
                $entry['ceiling'] = 'flat';
            } else if ($ceiling !== 'none') {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', "levels[{$i}].ceiling");
            }
            $clean[] = $entry;
        }
        if (!$bad) {
            $rising = abs($clean[0]['y']) < 1e-9;
            for ($i = 1; $i < count($clean); $i++) {
                $gap = $clean[$i]['y'] - $clean[$i - 1]['y'];
                if ($gap < self::LEVEL_GAP[0] - 1e-9 || $gap > self::LEVEL_GAP[1] + 1e-9) {
                    $rising = false;
                }
            }
            if (!$rising) {
                $errors[] = get_string('composerbadvalue', 'mod_vrroom', 'levels');
            }
        }
        return $clean;
    }

    /**
     * The level a place belongs to by its height: the highest level at most composer_walk::STEPUP above it (a seat or a
     * screen stands above its floor), or the ground.
     *
     * @param array $levels The clean levels.
     * @param float $y The place's y.
     * @return int The level's index.
     */
    public static function level_of(array $levels, float $y): int {
        $found = 0;
        foreach (array_values($levels) as $i => $level) {
            if ((float)$level['y'] <= $y + composer_walk::STEPUP + 1e-9) {
                $found = $i;
            }
        }
        return $found;
    }

    /**
     * One part: a known type, finite numbers in reach, a right-angle turn, sizes only where the type is resizable, a
     * style of its type, a sign's text; a wall axis-aligned with openings that fit in it.
     *
     * @param int $i Its index.
     * @param mixed $part The part.
     * @param array $catalogue The catalogue.
     * @param int $levels How many levels there are.
     * @param string[] $errors Errors, appended to.
     * @return array|null The clean part, or null when it is refused.
     */
    private static function check_part(int $i, $part, array $catalogue, int $levels, array &$errors): ?array {
        $type = is_array($part) ? ($part['type'] ?? null) : null;
        if ($type === 'prop') {
            return self::check_prop($i, $part, $levels, $errors);
        }
        if (!is_string($type) || !isset($catalogue['parts'][$type])) {
            $errors[] = self::part_error($i, is_string($type) ? $type : '?', 'type');
            return null;
        }
        $spec = $catalogue['parts'][$type];
        $level = $part['level'] ?? 0;
        if (!is_int($level) || $level < 0 || $level >= $levels) {
            $errors[] = self::part_error($i, $type, 'level');
            return null;
        }
        $clean = ['type' => $type, 'level' => $level];
        if ($type === 'stairs') {
            // A flight rises from its level to a level above it.
            $to = $part['to'] ?? null;
            if (!is_int($to) || $to <= $level || $to >= $levels) {
                $errors[] = self::part_error($i, $type, 'to');
                return null;
            }
            $clean['to'] = $to;
        }
        if (array_key_exists('style', $part)) {
            if (!is_string($part['style']) || !array_key_exists($part['style'], (array)($spec['styles'] ?? []))) {
                $errors[] = self::part_error($i, $type, 'style');
                return null;
            }
            $clean['style'] = $part['style'];
        }
        if ($type === 'wall') {
            return self::check_wall($i, $part, $catalogue, $clean, $errors);
        }
        foreach (['x', 'z'] as $key) {
            if (!self::is_coordinate($part[$key] ?? null)) {
                $errors[] = self::part_error($i, $type, $key);
                return null;
            }
            $clean[$key] = (float)$part[$key];
        }
        $rot = $part['rot'] ?? 0;
        if (!self::is_number($rot) || !in_array((int)$rot, [0, 90, 180, 270], true) || (float)$rot !== (float)(int)$rot) {
            $errors[] = self::part_error($i, $type, 'rot');
            return null;
        }
        $clean['rot'] = (int)$rot;
        $resizable = (array)($spec['resizable'] ?? []);
        foreach (['w', 'd'] as $key) {
            if (!array_key_exists($key, $part)) {
                continue;
            }
            $value = $part[$key];
            if (!in_array($key, $resizable, true) || !self::is_number($value) || $value <= 0 || $value > self::MAX_SIZE) {
                $errors[] = self::part_error($i, $type, $key);
                return null;
            }
            $clean[$key] = (float)$value;
        }
        if ($type === 'stairs') {
            $width = (float)($clean['w'] ?? $spec['size'][0]);
            if ($width < (float)($spec['minwidth'] ?? 1.0) - 1e-9 || $width > (float)($spec['maxwidth'] ?? 3.0) + 1e-9) {
                $errors[] = self::part_error($i, $type, 'w');
                return null;
            }
        }
        if ($type === 'sign') {
            $text = self::plain_text($part['text'] ?? '', self::MAX_SIGN);
            if ($text === null) {
                $errors[] = self::part_error($i, $type, 'text');
                return null;
            }
            $clean['text'] = $text;
        } else if (array_key_exists('text', $part)) {
            $errors[] = self::part_error($i, $type, 'text');
            return null;
        }
        return $clean;
    }

    /**
     * A prop part ({type: 'prop', prop: '<pack>/<id>', level, x, z, rot}): a prop an installed pack offers
     * (composer_props), a level, finite numbers in reach and a right-angle turn. A prop is not resizable and has no
     * style or text, so w, d, style, text and to are refused.
     *
     * @param int $i Its index.
     * @param array $part The part.
     * @param int $levels How many levels there are.
     * @param string[] $errors Errors, appended to.
     * @return array|null The clean part, or null when it is refused.
     */
    private static function check_prop(int $i, array $part, int $levels, array &$errors): ?array {
        $key = $part['prop'] ?? null;
        if (!is_string($key) || composer_props::get($key) === null) {
            $errors[] = self::part_error($i, 'prop', 'prop');
            return null;
        }
        $level = $part['level'] ?? 0;
        if (!is_int($level) || $level < 0 || $level >= $levels) {
            $errors[] = self::part_error($i, 'prop', 'level');
            return null;
        }
        foreach (['w', 'd', 'style', 'text', 'to'] as $field) {
            if (array_key_exists($field, $part)) {
                $errors[] = self::part_error($i, 'prop', $field);
                return null;
            }
        }
        $clean = ['type' => 'prop', 'level' => $level, 'prop' => $key];
        foreach (['x', 'z'] as $axis) {
            if (!self::is_coordinate($part[$axis] ?? null)) {
                $errors[] = self::part_error($i, 'prop', $axis);
                return null;
            }
            $clean[$axis] = (float)$part[$axis];
        }
        $rot = $part['rot'] ?? 0;
        if (!self::is_number($rot) || !in_array((int)$rot, [0, 90, 180, 270], true) || (float)$rot !== (float)(int)$rot) {
            $errors[] = self::part_error($i, 'prop', 'rot');
            return null;
        }
        $clean['rot'] = (int)$rot;
        return $clean;
    }

    /**
     * A wall: between two grid points on one axis, a height in range, openings that fit in it.
     *
     * @param int $i Its index.
     * @param array $part The part.
     * @param array $catalogue The catalogue.
     * @param array $clean The clean part so far.
     * @param string[] $errors Errors, appended to.
     * @return array|null The clean wall, or null when it is refused.
     */
    private static function check_wall(int $i, array $part, array $catalogue, array $clean, array &$errors): ?array {
        foreach (['x1', 'z1', 'x2', 'z2'] as $key) {
            if (!self::is_coordinate($part[$key] ?? null)) {
                $errors[] = self::part_error($i, 'wall', $key);
                return null;
            }
            $clean[$key] = (float)$part[$key];
        }
        $alongx = $clean['z1'] === $clean['z2'] && $clean['x1'] !== $clean['x2'];
        $alongz = $clean['x1'] === $clean['x2'] && $clean['z1'] !== $clean['z2'];
        if (!$alongx && !$alongz) {
            $errors[] = self::part_error($i, 'wall', 'x1, z1, x2, z2');
            return null;
        }
        $length = abs($clean['x2'] - $clean['x1']) + abs($clean['z2'] - $clean['z1']);
        $wall = $catalogue['wall'];
        $height = (float)$wall['height'];
        if (array_key_exists('h', $part)) {
            $h = $part['h'];
            if (!self::is_number($h) || $h < self::WALL_HEIGHTS[0] || $h > self::WALL_HEIGHTS[1]) {
                $errors[] = self::part_error($i, 'wall', 'h');
                return null;
            }
            $clean['h'] = (float)$h;
            $height = (float)$h;
        }
        $openings = $part['openings'] ?? [];
        if (!is_array($openings) || !array_is_list($openings) || count($openings) > self::MAX_OPENINGS) {
            $errors[] = self::part_error($i, 'wall', 'openings');
            return null;
        }
        $clean['openings'] = [];
        foreach ($openings as $opening) {
            $kind = is_array($opening) ? ($opening['kind'] ?? null) : null;
            $at = is_array($opening) ? ($opening['at'] ?? null) : null;
            if (($kind !== 'door' && $kind !== 'window') || !self::is_number($at)) {
                $errors[] = self::part_error($i, 'wall', 'openings');
                return null;
            }
            $size = $wall[$kind];
            $top = $kind === 'door' ? (float)$size['height'] : (float)$size['sill'] + (float)$size['height'];
            $half = (float)$size['width'] / 2;
            if ($at - $half < -1e-9 || $at + $half > $length + 1e-9 || $top > $height + 1e-9) {
                $errors[] = self::part_error($i, 'wall', 'openings');
                return null;
            }
            $clean['openings'][] = ['kind' => $kind, 'at' => (float)$at];
        }
        return $clean;
    }

    /**
     * The places: a known kind, a name unique in its kind (the spots and the PA share one list in the room), points in
     * the room, exactly one start, at most one PA and at most room_screens::MAX_SCREENS screens.
     *
     * @param array $places The composition's places.
     * @param array $doc The clean composition so far (its levels and parts).
     * @param array $catalogue The catalogue.
     * @param string[] $errors Errors, appended to.
     * @param array|null $modelbounds For a model room, its model's bounds, or null (check()).
     * @return array The clean places.
     */
    private static function check_places(
        array $places,
        array $doc,
        array $catalogue,
        array &$errors,
        ?array $modelbounds = null
    ): array {
        $extent = self::floor_extent($doc, $catalogue);
        $model = self::is_model($doc);
        $box = null;
        if (
            $model && is_array($modelbounds) && self::is_vector($modelbounds['min'] ?? null)
                && self::is_vector($modelbounds['max'] ?? null)
        ) {
            $box = [array_map('floatval', $modelbounds['min']), array_map('floatval', $modelbounds['max'])];
        }
        $inside = function ($point) use ($extent, $model, $box): bool {
            if (!self::is_vector($point)) {
                return false;
            }
            if ($model) {
                // A model room: the walk floor places it, within the model's reach and within what a package allows.
                if (count(array_filter($point, fn($v) => abs((float)$v) <= package_reader::INSIDE_REACH)) !== 3) {
                    return false;
                }
                if ($box === null) {
                    return true;
                }
                for ($a = 0; $a < 3; $a++) {
                    if (
                        (float)$point[$a] < $box[0][$a] - self::MODEL_REACH
                            || (float)$point[$a] > $box[1][$a] + self::MODEL_REACH
                    ) {
                        return false;
                    }
                }
                return true;
            }
            if ($extent === null) {
                // A kit room with no floor (refused already): within reach.
                return count(array_filter($point, fn($v) => abs((float)$v) <= self::REACH)) === 3;
            }
            return $point[0] >= $extent['min'][0] - self::MARGIN && $point[0] <= $extent['max'][0] + self::MARGIN
                && $point[2] >= $extent['min'][1] - self::MARGIN && $point[2] <= $extent['max'][1] + self::MARGIN
                && abs((float)$point[1]) <= self::REACH;
        };
        $names = [];
        $counts = array_fill_keys(self::PLACE_KINDS, 0);
        $clean = [];
        foreach ($places as $i => $place) {
            $kind = is_array($place) ? ($place['kind'] ?? null) : null;
            $name = is_array($place) ? ($place['name'] ?? null) : null;
            if (!is_string($kind) || !in_array($kind, self::PLACE_KINDS, true)) {
                $errors[] = self::place_error($i, is_string($name) ? $name : '', 'kind');
                continue;
            }
            if (!is_string($name) || preg_match(self::PLACE_PATTERN, $name) !== 1) {
                $errors[] = self::place_error($i, is_string($name) ? $name : '', 'name');
                continue;
            }
            // A screen's name is also the name a scene changes it by (room_screens): it starts with a letter.
            if ($kind === 'screen' && preg_match(room_looks::WORD_PATTERN, $name) !== 1) {
                $errors[] = self::place_error($i, $name, 'name');
                continue;
            }
            $list = $kind === 'pa' ? 'spot' : $kind;
            if (isset($names[$list][$name])) {
                $errors[] = get_string('composerplacetwice', 'mod_vrroom', ['kind' => $kind, 'name' => s($name)]);
                continue;
            }
            $names[$list][$name] = true;
            $counts[$kind]++;
            $entry = ['kind' => $kind, 'name' => $name];
            if ($kind === 'zone') {
                $min = $place['min'] ?? null;
                $max = $place['max'] ?? null;
                if (
                    !$inside($min) || !$inside($max) || $min[0] > $max[0] || $min[1] > $max[1] || $min[2] > $max[2]
                ) {
                    $errors[] = self::place_error($i, $name, 'min, max');
                    continue;
                }
                $entry['min'] = array_map('floatval', $min);
                $entry['max'] = array_map('floatval', $max);
                $clean[] = $entry;
                continue;
            }
            if (!$inside($place['position'] ?? null)) {
                $errors[] = self::place_error($i, $name, 'position');
                continue;
            }
            $entry['position'] = array_map('floatval', $place['position']);
            $yaw = $place['yaw'] ?? 0;
            if (!self::is_number($yaw) || abs((float)$yaw) > 3600) {
                $errors[] = self::place_error($i, $name, 'yaw');
                continue;
            }
            $entry['yaw'] = (float)$yaw;
            if ($kind === 'seat') {
                $floory = (float)$doc['levels'][self::level_of($doc['levels'], $entry['position'][1])]['y'];
                $approach = $place['approach'] ?? self::approach($entry['position'], $entry['yaw'], $floory);
                if (
                    !$inside($approach) || hypot(
                        (float)$approach[0] - $entry['position'][0],
                        (float)$approach[2] - $entry['position'][2]
                    ) > environment_registry::SEAT_REACH || self::behind($entry['position'], $entry['yaw'], $approach)
                ) {
                    $errors[] = self::place_error($i, $name, 'approach');
                    continue;
                }
                $entry['approach'] = array_map('floatval', $approach);
            }
            if ($kind === 'screen') {
                $size = $place['size'] ?? [$catalogue['parts']['screen']['size'][0], $catalogue['parts']['screen']['size'][1]];
                if (
                    !is_array($size) || !array_is_list($size) || count($size) !== 2
                        || count(array_filter($size, fn($v) => self::is_number($v) && $v > 0
                            && $v <= room_screens::MAX_SIZE)) !== 2
                ) {
                    $errors[] = self::place_error($i, $name, 'size');
                    continue;
                }
                $entry['size'] = array_map('floatval', $size);
            }
            $clean[] = $entry;
        }
        if ($counts['start'] !== 1) {
            $errors[] = get_string('composeronestart', 'mod_vrroom');
        }
        if ($counts['pa'] > 1) {
            $errors[] = get_string('composeronepa', 'mod_vrroom');
        }
        if ($counts['screen'] > room_screens::MAX_SCREENS) {
            $errors[] = get_string('composertoomanyscreens', 'mod_vrroom', room_screens::MAX_SCREENS);
        }
        return $clean;
    }

    /**
     * Whether a seat's approach lies behind it: more than BEHIND back from the seat along the way a seated person faces,
     * (sin yaw, 0, cos yaw) (the viewer's controls.js sit()). A visitor walking from there steps over the seat to sit.
     *
     * @param array $position The seat [x, y, z].
     * @param float $yaw The way the seated person faces, in degrees.
     * @param array $approach The approach [x, y, z] (numbers).
     * @return bool
     */
    public static function behind(array $position, float $yaw, array $approach): bool {
        $a = deg2rad($yaw);
        $along = ((float)$approach[0] - (float)$position[0]) * sin($a) + ((float)$approach[2] - (float)$position[2]) * cos($a);
        return $along < -self::BEHIND;
    }

    /**
     * Where one stands to sit on a seat that names no approach: APPROACH in front of it, on the floor.
     *
     * @param array $position The seat's position.
     * @param float $yaw The way the seated person faces, in degrees.
     * @param float $floory The floor's height.
     * @return float[] [x, y, z]
     */
    public static function approach(array $position, float $yaw, float $floory): array {
        $rad = deg2rad($yaw);
        return [
            round((float)$position[0] + self::APPROACH * sin($rad), 3),
            $floory,
            round((float)$position[2] + self::APPROACH * cos($rad), 3),
        ];
    }

    /**
     * The manifest room of a checked composition (the contract's "Composition → manifest room"): with more than one
     * level, its levels; with stairs, a stairs entry per flight {name: stairs_<i+1>, foot, head, width}; the bounds'
     * top at least LEVEL_TOP above the highest level.
     *
     * A room made from an uploaded model takes its bounds from the model instead ($modelbounds, the bounds of
     * composer_model::read_glb()): the model's box grown by MARGIN on every side, its top at least MIN_TOP above the
     * model's lowest point. It has no parts, so no stairs and no levels.
     *
     * @param array $doc The composition, from check().
     * @param array $catalogue The catalogue (catalogue()).
     * @param array|null $modelbounds For a model room, the model's world-space box {min: [x, y, z], max: [x, y, z]};
     *     null for a kit room.
     * @return array The room, as package.json's room key.
     * @throws \coding_exception For a model room without its model's bounds.
     */
    public static function room(array $doc, array $catalogue, ?array $modelbounds = null): array {
        if (self::is_model($doc)) {
            if (
                !is_array($modelbounds) || !self::is_vector($modelbounds['min'] ?? null)
                    || !self::is_vector($modelbounds['max'] ?? null)
            ) {
                throw new \coding_exception('A room made from a model needs the model\'s bounds');
            }
            $min = array_map('floatval', $modelbounds['min']);
            $max = array_map('floatval', $modelbounds['max']);
            $bounds = [
                'min' => [$min[0] - self::MARGIN, $min[1] - self::MARGIN, $min[2] - self::MARGIN],
                'max' => [$max[0] + self::MARGIN, max($max[1] + self::MARGIN, $min[1] + self::MIN_TOP), $max[2] + self::MARGIN],
            ];
            $flights = [];
        } else {
            $extent = self::floor_extent($doc, $catalogue) ?? ['min' => [-1.0, -1.0], 'max' => [1.0, 1.0], 'y' => 0.0];
            $flights = composer_walk::stairs_of($doc, $catalogue);
            foreach ($flights as $flight) {
                // A flight's footprint is in the room, whatever floor is round it.
                $rect = $flight['rect'];
                $extent['min'] = [min($extent['min'][0], $rect['min'][0]), min($extent['min'][1], $rect['min'][1])];
                $extent['max'] = [max($extent['max'][0], $rect['max'][0]), max($extent['max'][1], $rect['max'][1])];
            }
            $floory = (float)$doc['levels'][0]['y'];
            $toplevel = (float)$doc['levels'][count($doc['levels']) - 1]['y'];
            $top = max($floory + self::MIN_TOP, self::highest($doc, $catalogue) + 1.0, $toplevel + self::LEVEL_TOP);
            $bounds = [
                'min' => [$extent['min'][0] - self::MARGIN, $floory - 0.5, $extent['min'][1] - self::MARGIN],
                'max' => [$extent['max'][0] + self::MARGIN, $top, $extent['max'][1] + self::MARGIN],
            ];
        }
        $room = [
            'bounds' => $bounds,
            'anchors' => [],
            'walk' => 'walk.glb',
        ];
        $spots = [];
        $zones = [];
        $seats = [];
        $screens = [];
        $screencolour = (string)($catalogue['parts']['screen']['colour'] ?? '#0d1824');
        foreach ($doc['places'] as $place) {
            switch ($place['kind']) {
                case 'start':
                    $room['start'] = ['position' => $place['position'], 'yaw' => $place['yaw']];
                    $room['spawns'] = [['name' => 'start', 'position' => $place['position'], 'yaw' => $place['yaw']]];
                    break;
                case 'spot':
                case 'pa':
                    $spots[] = ['name' => $place['name'], 'position' => $place['position'], 'yaw' => $place['yaw']];
                    break;
                case 'zone':
                    $zones[] = ['name' => $place['name'], 'min' => $place['min'], 'max' => $place['max']];
                    break;
                case 'seat':
                    $seats[] = ['name' => $place['name'], 'position' => $place['position'], 'approach' => $place['approach'],
                        'yaw' => $place['yaw']];
                    break;
                case 'screen':
                    $screens[] = ['name' => $place['name'], 'position' => $place['position'], 'yaw' => $place['yaw'],
                        'size' => $place['size'], 'bg' => $screencolour, 'today' => ['layout' => 'cell', 'text' => '']];
                    break;
            }
        }
        foreach (['spots' => $spots, 'zones' => $zones, 'seats' => $seats, 'screens' => $screens] as $key => $list) {
            if ($list) {
                $room[$key] = $list;
            }
        }
        if (count($doc['levels']) > 1) {
            $room['levels'] = [];
            foreach ($doc['levels'] as $i => $level) {
                $room['levels'][] = ['name' => self::level_key($i), 'y' => $level['y']];
            }
        }
        if ($flights) {
            // The runtime's stairs (stairs.js): a click on a flight walks the visitor up or down all of it.
            $room['stairs'] = [];
            foreach ($flights as $flight) {
                $room['stairs'][] = [
                    'name' => $flight['name'],
                    'foot' => [$flight['foot'][0], $flight['y0'], $flight['foot'][1]],
                    'head' => [$flight['head'][0], $flight['y1'], $flight['head'][1]],
                    'width' => $flight['w'],
                ];
            }
        }
        $room['sky'] = $doc['sky'] ?? environment_registry::DEFAULT_SKY;
        $room['lights'] = self::LIGHTS;
        return $room;
    }

    /**
     * The text key of a level's name in the package's lang/en.json.
     *
     * @param int $index The level's index.
     * @return string
     */
    public static function level_key(int $index): string {
        return 'level_' . ($index + 1);
    }

    /**
     * The plan extent of the floors (rot 90 and 270 swap a part's w and d in plan).
     *
     * @param array $doc The composition (clean).
     * @param array $catalogue The catalogue.
     * @return array|null {min: [x, z], max: [x, z]}, or null when there is no floor
     */
    public static function floor_extent(array $doc, array $catalogue): ?array {
        $extent = null;
        foreach ($doc['parts'] as $part) {
            if ($part['type'] !== 'floor') {
                continue;
            }
            [$w, $d] = self::footprint($part, $catalogue);
            $min = [$part['x'] - $w / 2, $part['z'] - $d / 2];
            $max = [$part['x'] + $w / 2, $part['z'] + $d / 2];
            $extent = $extent === null ? ['min' => $min, 'max' => $max] : [
                'min' => [min($extent['min'][0], $min[0]), min($extent['min'][1], $min[1])],
                'max' => [max($extent['max'][0], $max[0]), max($extent['max'][1], $max[1])],
            ];
        }
        return $extent;
    }

    /**
     * A part's size in plan, [along x, along z], after its turn.
     *
     * @param array $part The part (not a wall).
     * @param array $catalogue The catalogue.
     * @return float[] [w, d]
     */
    public static function footprint(array $part, array $catalogue): array {
        $size = (self::part_spec($part, $catalogue) ?? ['size' => [0, 0, 0]])['size'];
        $w = (float)($part['w'] ?? $size[0]);
        $d = (float)($part['d'] ?? $size[2]);
        return in_array((int)($part['rot'] ?? 0), [90, 270], true) ? [$d, $w] : [$w, $d];
    }

    /**
     * The height of the highest level or part's top.
     *
     * @param array $doc The composition (clean).
     * @param array $catalogue The catalogue.
     * @return float
     */
    private static function highest(array $doc, array $catalogue): float {
        $top = max(array_map(fn($level) => (float)$level['y'], $doc['levels']));
        foreach ($doc['parts'] as $part) {
            $y = (float)$doc['levels'][$part['level']]['y'];
            $spec = self::part_spec($part, $catalogue);
            if ($spec === null) {
                continue;
            }
            if ($part['type'] === 'wall') {
                $height = (float)($part['h'] ?? $catalogue['wall']['height']);
            } else if (isset($spec['centre'])) {
                $height = (float)$spec['centre'] + (float)$spec['size'][1] / 2;
            } else {
                $height = (float)$spec['size'][1];
            }
            $top = max($top, $y + $height);
        }
        return $top;
    }

    /**
     * A text of the maker's: a string, trimmed, at most $max characters, with nothing that looks like HTML (the package
     * reader refuses that in lang/), cleaned as plain text.
     *
     * @param mixed $value The value.
     * @param int $max The most characters.
     * @return string|null The clean text, or null when it is refused.
     */
    private static function plain_text($value, int $max): ?string {
        if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || preg_match('~<\s*[A-Za-z!/?]~', $value) === 1) {
            return null;
        }
        $text = trim(clean_param(preg_replace('/[\x00-\x1f\x7f]+/', ' ', $value), PARAM_TEXT));
        return \core_text::strlen($text) <= $max ? $text : null;
    }

    /**
     * The message for a refused part.
     *
     * @param int $i Its index.
     * @param string $type Its type.
     * @param string $field What is wrong in it.
     * @return string
     */
    private static function part_error(int $i, string $type, string $field): string {
        return get_string('composerbadpart', 'mod_vrroom', ['index' => $i + 1, 'type' => s($type), 'field' => $field]);
    }

    /**
     * The message for a refused place.
     *
     * @param int $i Its index.
     * @param string $name Its name.
     * @param string $field What is wrong in it.
     * @return string
     */
    private static function place_error(int $i, string $name, string $field): string {
        return get_string('composerbadplace', 'mod_vrroom', ['index' => $i + 1, 'name' => s($name), 'field' => $field]);
    }

    /**
     * Whether a value is a finite number within REACH of the origin.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_coordinate($value): bool {
        return self::is_number($value) && abs((float)$value) <= self::REACH;
    }

    /**
     * Whether a value is a list of 3 finite numbers.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_vector($value): bool {
        return is_array($value) && array_is_list($value) && count($value) === 3
            && count(array_filter($value, fn($v) => self::is_number($v))) === 3;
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
