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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

/**
 * A room's times of day, its parts a meter may drive and the props it ships (contract C4, agreed by VRRoom and VR
 * EnvRooms on 2026-12-14): the manifest keys moods, parts and props, checked and turned into what the room page needs.
 *
 * - moods: [{name: day|dusk|night, sky?, lights?, env?, fog?, tint?, glow?, partlights?}], each name at most once, the
 *   first the room's default. A key a mood leaves out takes the room's own (top-level) value, so {name: day} is the
 *   room as it is drawn without moods. A mood's lights are the room's light types in the same order (a blend goes light
 *   by light), and only there is a light's colour used. fog {color, near, far} is linear; tint {material: colour}
 *   multiplies a material's colour; glow [{node, color, intensity}] lights a node in that mood (black in the others);
 *   partlights says whether a part's light is a real light in that mood.
 * - parts: [{name, nodes, glow?, light?: {position, color, distance}, full?}]: room nodes a scene's scale and light
 *   actions may drive by the part's name (the fire). full is the size at a meter's top.
 * - props: [{name, file, size}]: a .glb in the room's folder that a scene's grabbable may be ("prop": "log"); size is
 *   its box in metres for carrying.
 * - figures: [{name, file, eye, height, seat?, rests?}]: a .glb in the room's folder that a person of a scene may look like
 *   ("look": {"figure": "barker"}): one skinned model with a head bone and the movements rest and walk (docs/makers-guide.md
 *   section 7). eye and height are its eyes and its top above its feet in metres; seat, its eyes above a seat, is given by
 *   one that has the movement sit. rests names further movements one of them may stand in ("look": {..., "rest": "hold"}).
 *
 * A room without these keys is drawn exactly as before.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class room_looks {
    /** @var string[] The times of day a room may have, in the order a day cycles through them. */
    public const MOODS = ['day', 'dusk', 'night'];
    /** @var string[] A room's weathers (and seasons), laid over its time of day (DESIGN-weather-moods.md, contract C5). */
    public const WEATHERS = ['rain', 'snow', 'autumn', 'winter', 'spring', 'summer', 'storm', 'mist', 'sand', 'ash'];
    /** @var float The darkest a weather may make the room's lights. */
    public const MIN_DIM = 0.3;
    /** @var float The largest side of a weather's particle box, in metres. */
    public const MAX_AREA = 200.0;
    /** @var int The most boxes a weather leaves dry (a shelter, tents). */
    public const MAX_KEEPOUT = 8;
    /** @var string[] The kinds of light a mood may give (as a room's own lights). */
    public const LIGHT_TYPES = ['ambient', 'directional', 'hemisphere'];
    /** @var string Pattern of a material, node or part name. */
    public const NAME_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/';
    /** @var string Pattern of a prop or part name, as a scene names it. */
    public const WORD_PATTERN = '/^[a-z][a-z0-9_-]{0,39}$/';
    /** @var string Pattern of a prop's file name (a .glb in the room's own folder). */
    public const PROP_FILE_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,39}\.glb$/';
    /** @var string Pattern of a prop's file in an uploaded room package (its models/ folder: the root files are fixed). */
    public const PACKAGE_PROP_FILE_PATTERN = '/^models\/[a-z0-9][a-z0-9_-]{0,39}\.glb$/';
    /** @var int Largest figure file, in bytes. */
    public const MAX_FIGURE_BYTES = 600 * 1024;
    /** @var float[] The lowest and the highest eyes of a figure, in metres. */
    public const FIGURE_EYES = [0.2, 4.5];
    /** @var float[] The lowest and the highest eyes of a figure that sits, in metres above the seat. */
    public const FIGURE_SEAT = [0.1, 2.0];
    /** @var float Tallest figure, in metres. */
    public const MAX_FIGURE_HEIGHT = 5.0;
    /** @var string[] The movements a figure's model must have. */
    public const FIGURE_CLIPS = ['rest', 'walk'];
    /** @var string The bone a figure looks with. */
    public const FIGURE_HEAD = 'head';
    /** @var int Largest prop file, in bytes. */
    public const MAX_PROP_BYTES = 200 * 1024;
    /** @var int Most parts, props, nodes of a part, tinted materials and glowing nodes of a mood. */
    public const MAX_ITEMS = 32;
    /** @var float Largest size of a part at a meter's top. */
    public const MAX_FULL = 3.0;
    /** @var float Farthest reach of a part's light and of fog, in metres. */
    public const MAX_DISTANCE = 1000.0;
    /** @var float Brightest glow. */
    public const MAX_GLOW = 10.0;
    /** @var float Largest prop side, in metres. */
    public const MAX_PROP_SIZE = 3.0;

    /**
     * Check a room's moods, parts, props and figures.
     *
     * @param array $room manifest room
     * @param callable $fileok fn(string name): ?int the size in bytes of a file in the room's folder, or null when absent
     * @param string[] $errors errors, appended to
     * @param bool $package an uploaded room package's room (its props and figures in models/)
     */
    public static function check(array $room, callable $fileok, array &$errors, bool $package = false): void {
        self::check_moods($room, $errors);
        self::check_weathers($room, $errors);
        self::check_parts($room, $errors);
        self::check_props($room, $fileok, $errors, $package);
        self::check_figures($room, $fileok, $errors, $package);
    }

    /**
     * Check a room's moods.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_moods(array $room, array &$errors): void {
        if (!array_key_exists('moods', $room)) {
            return;
        }
        $moods = $room['moods'];
        if (!is_array($moods) || !array_is_list($moods) || !$moods || count($moods) > count(self::MOODS)) {
            $errors[] = get_string('looks_moodslist', 'mod_vrroom', count(self::MOODS));
            return;
        }
        $types = array_map(fn($l) => is_array($l) ? ($l['type'] ?? null) : null, is_array($room['lights'] ?? null)
            ? $room['lights'] : []);
        $seen = [];
        foreach ($moods as $i => $mood) {
            $where = "moods[{$i}]";
            if (!self::is_object($mood)) {
                $errors[] = get_string('looks_object', 'mod_vrroom', $where);
                continue;
            }
            $name = $mood['name'] ?? null;
            if (!in_array($name, self::MOODS, true) || isset($seen[$name])) {
                $errors[] = get_string(
                    'looks_nameoneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.name", 'list' => implode(', ', self::MOODS)]
                );
            } else {
                $seen[$name] = true;
            }
            if (array_key_exists('sky', $mood) && !self::is_colour($mood['sky'])) {
                $errors[] = get_string('looks_colour', 'mod_vrroom', "{$where}.sky");
            }
            if (array_key_exists('lights', $mood) && !self::lights_match($mood['lights'], $types)) {
                $errors[] = get_string(
                    'looks_lights',
                    'mod_vrroom',
                    (object)['where' => "{$where}.lights", 'types' => implode(', ', array_map('strval', $types))]
                );
            }
            if (array_key_exists('env', $mood) && !self::is_env($mood['env'])) {
                $errors[] = get_string('looks_env', 'mod_vrroom', "{$where}.env");
            }
            if (array_key_exists('fog', $mood) && !self::is_fog($mood['fog'])) {
                $errors[] = get_string('looks_fog', 'mod_vrroom', (object)['where' => "{$where}.fog", 'max' => self::MAX_DISTANCE]);
            }
            if (array_key_exists('tint', $mood) && !self::is_tint($mood['tint'])) {
                $errors[] = get_string('looks_tint', 'mod_vrroom', (object)['where' => "{$where}.tint", 'max' => self::MAX_ITEMS]);
            }
            if (array_key_exists('glow', $mood) && !self::is_glow($mood['glow'])) {
                $errors[] = get_string(
                    'looks_glowlist',
                    'mod_vrroom',
                    (object)['where' => "{$where}.glow", 'max' => self::MAX_ITEMS, 'glow' => self::MAX_GLOW]
                );
            }
            if (array_key_exists('partlights', $mood) && !is_bool($mood['partlights'])) {
                $errors[] = get_string('looks_bool', 'mod_vrroom', "{$where}.partlights");
            }
        }
    }

    /**
     * Check a room's weathers: [{name, sky?, light?, fog?, tint?, dim?, particles?: {area: {center, size}}}]. light is the
     * colour of the room's lights (sun and ambient) in that weather. A weather's tint
     * value is a colour (multiplied, as a mood's) or {color, mix} (the material's colour blended toward color by mix).
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_weathers(array $room, array &$errors): void {
        if (!array_key_exists('weathers', $room)) {
            return;
        }
        $weathers = $room['weathers'];
        if (!is_array($weathers) || !array_is_list($weathers) || !$weathers || count($weathers) > count(self::WEATHERS)) {
            $errors[] = get_string('looks_weatherslist', 'mod_vrroom', count(self::WEATHERS));
            return;
        }
        $seen = [];
        foreach ($weathers as $i => $weather) {
            $where = "weathers[{$i}]";
            if (!self::is_object($weather)) {
                $errors[] = get_string('looks_object', 'mod_vrroom', $where);
                continue;
            }
            $name = $weather['name'] ?? null;
            if (!in_array($name, self::WEATHERS, true) || isset($seen[$name])) {
                $errors[] = get_string(
                    'looks_nameoneof',
                    'mod_vrroom',
                    (object)['where' => "{$where}.name", 'list' => implode(', ', self::WEATHERS)]
                );
            } else {
                $seen[$name] = true;
            }
            if (array_key_exists('fog', $weather) && !self::is_fog($weather['fog'])) {
                $errors[] = get_string('looks_fog', 'mod_vrroom', (object)['where' => "{$where}.fog", 'max' => self::MAX_DISTANCE]);
            }
            foreach (['sky', 'light'] as $key) {
                if (array_key_exists($key, $weather) && !self::is_colour($weather[$key])) {
                    $errors[] = get_string('looks_colour', 'mod_vrroom', "{$where}.{$key}");
                }
            }
            if (array_key_exists('tint', $weather) && !self::is_tint($weather['tint'], true)) {
                $errors[] = get_string(
                    'looks_tintmix',
                    'mod_vrroom',
                    (object)['where' => "{$where}.tint", 'max' => self::MAX_ITEMS]
                );
            }
            if (
                array_key_exists('dim', $weather) && (!self::is_number($weather['dim']) || $weather['dim'] < self::MIN_DIM
                    || $weather['dim'] > 1)
            ) {
                $errors[] = get_string('looks_dim', 'mod_vrroom', (object)['where' => "{$where}.dim", 'min' => self::MIN_DIM]);
            }
            if (array_key_exists('particles', $weather) && !self::is_particles($weather['particles'])) {
                $errors[] = get_string(
                    'looks_particles',
                    'mod_vrroom',
                    (object)['where' => "{$where}.particles", 'area' => self::MAX_AREA, 'keepout' => self::MAX_KEEPOUT]
                );
            }
        }
    }

    /**
     * Whether a value is a weather's particles: {area: {center: [x, y, z], size: [w, h, d]}, follow?: bool (the box is
     * centred on the walker in x and z), keepout?: [{min: [x, y, z], max: [x, y, z]}] (boxes left dry)}.
     *
     * @param mixed $particles
     * @return bool
     */
    private static function is_particles($particles): bool {
        $area = self::is_object($particles) ? ($particles['area'] ?? null) : null;
        if (!self::is_object($area)) {
            return false;
        }
        if (array_key_exists('follow', $particles) && !is_bool($particles['follow'])) {
            return false;
        }
        if (array_key_exists('keepout', $particles)) {
            $keepout = $particles['keepout'];
            if (!is_array($keepout) || !array_is_list($keepout) || count($keepout) > self::MAX_KEEPOUT) {
                return false;
            }
            foreach ($keepout as $box) {
                if (!self::is_object($box) || !self::is_point($box['min'] ?? null) || !self::is_point($box['max'] ?? null)) {
                    return false;
                }
                foreach ([0, 1, 2] as $axis) {
                    if ($box['min'][$axis] >= $box['max'][$axis]) {
                        return false;
                    }
                }
            }
        }
        foreach (['center', 'size'] as $key) {
            $list = $area[$key] ?? null;
            if (!is_array($list) || !array_is_list($list) || count($list) !== 3) {
                return false;
            }
            foreach ($list as $n) {
                if (!self::is_number($n) || abs($n) > self::MAX_DISTANCE) {
                    return false;
                }
                if ($key === 'size' && ($n <= 0 || $n > self::MAX_AREA)) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Whether a value is a point [x, y, z] within MAX_DISTANCE.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_point($value): bool {
        if (!is_array($value) || !array_is_list($value) || count($value) !== 3) {
            return false;
        }
        foreach ($value as $n) {
            if (!self::is_number($n) || abs($n) > self::MAX_DISTANCE) {
                return false;
            }
        }
        return true;
    }

    /**
     * Check a room's parts.
     *
     * @param array $room manifest room
     * @param string[] $errors errors, appended to
     */
    private static function check_parts(array $room, array &$errors): void {
        if (!array_key_exists('parts', $room)) {
            return;
        }
        $parts = $room['parts'];
        if (!is_array($parts) || !array_is_list($parts) || count($parts) > self::MAX_ITEMS) {
            $errors[] = get_string('looks_partslist', 'mod_vrroom', self::MAX_ITEMS);
            return;
        }
        $names = [];
        foreach ($parts as $i => $part) {
            $where = "parts[{$i}]";
            if (!self::is_object($part)) {
                $errors[] = get_string('looks_object', 'mod_vrroom', $where);
                continue;
            }
            $name = $part['name'] ?? null;
            if (!is_string($name) || preg_match(self::WORD_PATTERN, $name) !== 1 || isset($names[$name])) {
                $errors[] = get_string(
                    'looks_uniquename',
                    'mod_vrroom',
                    (object)['where' => "{$where}.name", 'pattern' => self::WORD_PATTERN]
                );
            } else {
                $names[$name] = true;
            }
            $nodes = $part['nodes'] ?? null;
            if (
                !is_array($nodes) || !array_is_list($nodes) || !$nodes || count($nodes) > self::MAX_ITEMS
                    || count(array_filter($nodes, [self::class, 'is_name'])) !== count($nodes)
            ) {
                $errors[] = get_string(
                    'looks_nodes',
                    'mod_vrroom',
                    (object)['where' => "{$where}.nodes", 'max' => self::MAX_ITEMS]
                );
            }
            if (array_key_exists('glow', $part) && !self::is_name($part['glow'])) {
                $errors[] = get_string('looks_glownode', 'mod_vrroom', "{$where}.glow");
            }
            if (array_key_exists('light', $part)) {
                $light = $part['light'];
                $distance = is_array($light) ? ($light['distance'] ?? null) : null;
                if (
                    !self::is_object($light) || !self::is_vector($light['position'] ?? null)
                        || !self::is_colour($light['color'] ?? null)
                        || !self::is_number($distance) || $distance <= 0 || $distance > self::MAX_DISTANCE
                ) {
                    $errors[] = get_string(
                        'looks_light',
                        'mod_vrroom',
                        (object)['where' => "{$where}.light", 'max' => self::MAX_DISTANCE]
                    );
                }
            }
            if (
                array_key_exists('full', $part)
                    && (!self::is_number($part['full']) || $part['full'] <= 0 || $part['full'] > self::MAX_FULL)
            ) {
                $errors[] = get_string('looks_full', 'mod_vrroom', (object)['where' => "{$where}.full", 'max' => self::MAX_FULL]);
            }
        }
    }

    /**
     * Check a room's props: each file a .glb in the room's folder (in a package, its models/ folder), at most
     * MAX_PROP_BYTES.
     *
     * @param array $room manifest room
     * @param callable $fileok fn(string name): ?int
     * @param string[] $errors errors, appended to
     * @param bool $package an uploaded room package's room
     */
    private static function check_props(array $room, callable $fileok, array &$errors, bool $package): void {
        if (!array_key_exists('props', $room)) {
            return;
        }
        $props = $room['props'];
        if (!is_array($props) || !array_is_list($props) || count($props) > self::MAX_ITEMS) {
            $errors[] = get_string('looks_propslist', 'mod_vrroom', self::MAX_ITEMS);
            return;
        }
        $names = [];
        foreach ($props as $i => $prop) {
            $where = "props[{$i}]";
            if (!self::is_object($prop)) {
                $errors[] = get_string('looks_object', 'mod_vrroom', $where);
                continue;
            }
            self::check_model($prop, $where, $names, $fileok, self::MAX_PROP_BYTES, $errors, $package);
            $size = $prop['size'] ?? null;
            if (!self::is_vector($size) || min($size) <= 0 || max($size) > self::MAX_PROP_SIZE) {
                $errors[] = get_string(
                    'looks_size',
                    'mod_vrroom',
                    (object)['where' => "{$where}.size", 'max' => self::MAX_PROP_SIZE]
                );
            }
        }
    }

    /**
     * Check the name and the file of a model a room ships: a name of its own in its list, and a .glb in the room's folder
     * (in a package, its models/ folder) that is not too large.
     *
     * @param array $model the prop or figure
     * @param string $where where it stands in the manifest
     * @param array $names the names so far (name => true), added to
     * @param callable $fileok fn(string name): ?int
     * @param int $most the most bytes its file may have
     * @param string[] $errors errors, appended to
     * @param bool $package an uploaded room package's room
     */
    private static function check_model(
        array $model,
        string $where,
        array &$names,
        callable $fileok,
        int $most,
        array &$errors,
        bool $package
    ): void {
        $name = $model['name'] ?? null;
        if (!is_string($name) || preg_match(self::WORD_PATTERN, $name) !== 1 || isset($names[$name])) {
            $errors[] = get_string(
                'looks_uniquename',
                'mod_vrroom',
                (object)['where' => "{$where}.name", 'pattern' => self::WORD_PATTERN]
            );
        } else {
            $names[$name] = true;
        }
        $file = $model['file'] ?? null;
        $pattern = $package ? self::PACKAGE_PROP_FILE_PATTERN : self::PROP_FILE_PATTERN;
        if (!is_string($file) || preg_match($pattern, $file) !== 1) {
            $errors[] = $package ? get_string('looks_filepackage', 'mod_vrroom', "{$where}.file")
                : get_string('looks_fileroom', 'mod_vrroom', "{$where}.file");
            return;
        }
        $bytes = $fileok($file);
        if ($bytes === null) {
            $errors[] = get_string('looks_notinpack', 'mod_vrroom', "{$where}.file");
        } else if ($bytes > $most) {
            $errors[] = get_string('looks_filesize', 'mod_vrroom', (object)['where' => "{$where}.file", 'max' => $most]);
        }
    }

    /**
     * Check a room's figures: name and file as a prop's, and where the eyes and the top are.
     *
     * @param array $room manifest room
     * @param callable $fileok fn(string name): ?int
     * @param string[] $errors errors, appended to
     * @param bool $package an uploaded room package's room
     */
    private static function check_figures(array $room, callable $fileok, array &$errors, bool $package): void {
        if (!array_key_exists('figures', $room)) {
            return;
        }
        $figures = $room['figures'];
        if (!is_array($figures) || !array_is_list($figures) || count($figures) > self::MAX_ITEMS) {
            $errors[] = get_string('looks_figureslist', 'mod_vrroom', self::MAX_ITEMS);
            return;
        }
        $names = [];
        foreach ($figures as $i => $figure) {
            $where = "figures[{$i}]";
            if (!self::is_object($figure)) {
                $errors[] = get_string('looks_object', 'mod_vrroom', $where);
                continue;
            }
            self::check_model($figure, $where, $names, $fileok, self::MAX_FIGURE_BYTES, $errors, $package);
            $eye = $figure['eye'] ?? null;
            $ranges = ['eye' => self::FIGURE_EYES,
                'height' => [self::is_number($eye) ? (float)$eye : self::FIGURE_EYES[0], self::MAX_FIGURE_HEIGHT]];
            if (array_key_exists('seat', $figure)) {
                $ranges['seat'] = self::FIGURE_SEAT;
            }
            $rests = $figure['rests'] ?? [];
            if (
                !is_array($rests) || !array_is_list($rests) || count($rests) > self::MAX_ITEMS
                    || array_filter($rests, fn($rest) => !is_string($rest) || preg_match(self::WORD_PATTERN, $rest) !== 1)
            ) {
                $errors[] = get_string(
                    'looks_rests',
                    'mod_vrroom',
                    (object)['where' => "{$where}.rests", 'max' => self::MAX_ITEMS]
                );
            }
            foreach ($ranges as $key => [$min, $max]) {
                $value = $figure[$key] ?? null;
                if (!self::is_number($value) || $value < $min || $value > $max) {
                    $errors[] = get_string(
                        'looks_metres',
                        'mod_vrroom',
                        (object)['where' => "{$where}.{$key}", 'min' => $min, 'max' => $max]
                    );
                }
            }
        }
    }

    /**
     * What a figure's model lacks to be a person: the bone it looks with, and the movements everybody has.
     *
     * @param string[] $nodes the names of the model's nodes
     * @param string[] $clips the names of its movements
     * @param bool $sits whether the manifest says that it can sit
     * @param string[] $rests the further movements to stand in that the manifest names
     * @return string[] the names of what is missing
     */
    public static function figure_lacks(array $nodes, array $clips, bool $sits, array $rests = []): array {
        return array_merge(
            array_values(array_diff([self::FIGURE_HEAD], $nodes)),
            array_values(array_diff(array_merge(self::FIGURE_CLIPS, $sits ? ['sit'] : [], $rests), $clips))
        );
    }

    /**
     * A room's moods for the room page, as checked, with numbers as numbers.
     *
     * @param array $raw manifest room (already checked)
     * @return array list of moods
     */
    public static function def_moods(array $raw): array {
        $moods = [];
        foreach ($raw['moods'] ?? [] as $mood) {
            $out = ['name' => (string)$mood['name']];
            foreach (['sky', 'env', 'tint', 'partlights'] as $key) {
                if (array_key_exists($key, $mood)) {
                    $out[$key] = $mood[$key];
                }
            }
            if (isset($mood['lights'])) {
                $out['lights'] = array_map(fn($l) => self::numbers($l, ['intensity']) + (isset($l['position'])
                    ? ['position' => array_map('floatval', $l['position'])] : []), $mood['lights']);
            }
            if (isset($mood['fog'])) {
                $out['fog'] = ['color' => (string)$mood['fog']['color'], 'near' => (float)$mood['fog']['near'],
                    'far' => (float)$mood['fog']['far']];
            }
            if (isset($mood['glow'])) {
                $out['glow'] = array_map(fn($g) => ['node' => (string)$g['node'], 'color' => (string)$g['color'],
                    'intensity' => (float)$g['intensity']], $mood['glow']);
            }
            $moods[] = $out;
        }
        return $moods;
    }

    /**
     * A room's weathers for the room page, as checked, with numbers as numbers.
     *
     * @param array $raw manifest room (already checked)
     * @return array list of weathers
     */
    public static function def_weathers(array $raw): array {
        $weathers = [];
        foreach ($raw['weathers'] ?? [] as $weather) {
            $out = ['name' => (string)$weather['name']];
            foreach (['sky', 'light'] as $key) {
                if (isset($weather[$key])) {
                    $out[$key] = (string)$weather[$key];
                }
            }
            if (isset($weather['tint'])) {
                $out['tint'] = array_map(fn($c) => is_array($c) ? ['color' => (string)$c['color'], 'mix' => (float)$c['mix']]
                    : $c, $weather['tint']);
            }
            if (isset($weather['fog'])) {
                $out['fog'] = ['color' => (string)$weather['fog']['color'], 'near' => (float)$weather['fog']['near'],
                    'far' => (float)$weather['fog']['far']];
            }
            if (isset($weather['dim'])) {
                $out['dim'] = (float)$weather['dim'];
            }
            if (isset($weather['particles'])) {
                $area = $weather['particles']['area'];
                $out['particles'] = ['area' => ['center' => array_map('floatval', $area['center']),
                    'size' => array_map('floatval', $area['size'])],
                    'follow' => !empty($weather['particles']['follow']),
                    'keepout' => array_map(fn($k) => ['min' => array_map('floatval', $k['min']),
                        'max' => array_map('floatval', $k['max'])], $weather['particles']['keepout'] ?? [])];
            }
            $weathers[] = $out;
        }
        return $weathers;
    }

    /**
     * A room's parts for the room page.
     *
     * @param array $raw manifest room (already checked)
     * @return array list of parts
     */
    public static function def_parts(array $raw): array {
        return array_map(function ($part) {
            $out = ['name' => (string)$part['name'], 'nodes' => array_map('strval', $part['nodes']),
                'full' => (float)($part['full'] ?? 1)];
            if (isset($part['glow'])) {
                $out['glow'] = (string)$part['glow'];
            }
            if (isset($part['light'])) {
                $out['light'] = ['position' => array_map('floatval', $part['light']['position']),
                    'color' => (string)$part['light']['color'], 'distance' => (float)$part['light']['distance']];
            }
            return $out;
        }, $raw['parts'] ?? []);
    }

    /**
     * A room's props for the room page: name, size and the URL of its file.
     *
     * @param array $raw manifest room (already checked)
     * @param callable $url fn(string file): string its URL
     * @return array list of props
     */
    public static function def_props(array $raw, callable $url): array {
        return array_map(fn($prop) => ['name' => (string)$prop['name'], 'size' => array_map('floatval', $prop['size']),
            'url' => $url((string)$prop['file'])], $raw['props'] ?? []);
    }

    /**
     * A room's figures for the room page: name, eye height, height, eyes above a seat (null: it cannot sit) and the URL of
     * its file.
     *
     * @param array $raw manifest room (already checked)
     * @param callable $url fn(string file): string its URL
     * @return array list of figures
     */
    public static function def_figures(array $raw, callable $url): array {
        return array_map(fn($figure) => ['name' => (string)$figure['name'], 'eye' => (float)$figure['eye'],
            'height' => (float)$figure['height'], 'seat' => isset($figure['seat']) ? (float)$figure['seat'] : null,
            'rests' => array_values($figure['rests'] ?? []),
            'url' => $url((string)$figure['file'])], $raw['figures'] ?? []);
    }

    /**
     * Whether a room's manifest names a file as one of its props or figures (envfile serves only those, and the room's
     * other named files).
     *
     * @param array $raw manifest room
     * @param string $file file name
     * @return bool
     */
    public static function names_model(array $raw, string $file): bool {
        foreach (['props', 'figures'] as $list) {
            foreach (is_array($raw[$list] ?? null) ? $raw[$list] : [] as $model) {
                if (is_array($model) && ($model['file'] ?? null) === $file) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Whether a mood's lights are the room's light types in the same order, each valid.
     *
     * @param mixed $lights the mood's lights
     * @param array $types the room's light types
     * @return bool
     */
    private static function lights_match($lights, array $types): bool {
        if (!is_array($lights) || !array_is_list($lights) || count($lights) !== count($types)) {
            return false;
        }
        foreach ($lights as $i => $light) {
            if (
                !self::is_object($light) || ($light['type'] ?? null) !== $types[$i]
                    || !in_array($light['type'], self::LIGHT_TYPES, true)
            ) {
                return false;
            }
            if (array_key_exists('intensity', $light) && (!self::is_number($light['intensity']) || $light['intensity'] < 0)) {
                return false;
            }
            if (array_key_exists('position', $light) && !self::is_vector($light['position'])) {
                return false;
            }
            foreach (['color', 'skycolor', 'groundcolor'] as $key) {
                if (array_key_exists($key, $light) && !self::is_colour($light[$key])) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Whether a value is a mood's env: {sky, ground, horizon?, sun?: {color, direction}} of colours.
     *
     * @param mixed $env
     * @return bool
     */
    private static function is_env($env): bool {
        if (!self::is_object($env) || !self::is_colour($env['sky'] ?? null) || !self::is_colour($env['ground'] ?? null)) {
            return false;
        }
        if (array_key_exists('horizon', $env) && !self::is_colour($env['horizon'])) {
            return false;
        }
        if (array_key_exists('sun', $env)) {
            $sun = $env['sun'];
            $direction = is_array($sun) ? ($sun['direction'] ?? null) : null;
            return self::is_object($sun) && self::is_colour($sun['color'] ?? null) && self::is_vector($direction)
                && ($direction[0] != 0 || $direction[1] != 0 || $direction[2] != 0);
        }
        return true;
    }

    /**
     * Whether a value is linear fog {color, near, far}.
     *
     * @param mixed $fog
     * @return bool
     */
    private static function is_fog($fog): bool {
        return self::is_object($fog) && self::is_colour($fog['color'] ?? null) && self::is_number($fog['near'] ?? null)
            && self::is_number($fog['far'] ?? null) && $fog['near'] >= 0 && $fog['near'] < $fog['far']
            && $fog['far'] <= self::MAX_DISTANCE;
    }

    /**
     * Whether a value is a tint: {material name: colour}, or for a weather also {material name: {color, mix}}.
     *
     * @param mixed $tint
     * @param bool $wash whether {color, mix} is allowed (a weather's tint)
     * @return bool
     */
    private static function is_tint($tint, bool $wash = false): bool {
        if (!is_array($tint) || ($tint !== [] && array_is_list($tint)) || count($tint) > self::MAX_ITEMS) {
            return false;
        }
        foreach ($tint as $name => $colour) {
            if (!self::is_name((string)$name) || !(self::is_colour($colour) || ($wash && self::is_wash($colour)))) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a value is a weather's wash: {color: #rrggbb, mix: 0 to 1}, nothing else.
     *
     * @param mixed $wash
     * @return bool
     */
    private static function is_wash($wash): bool {
        return self::is_object($wash) && count($wash) === 2 && self::is_colour($wash['color'] ?? null)
            && self::is_number($wash['mix'] ?? null) && $wash['mix'] >= 0 && $wash['mix'] <= 1;
    }

    /**
     * Whether a value is a mood's glow: [{node, color, intensity}].
     *
     * @param mixed $glow
     * @return bool
     */
    private static function is_glow($glow): bool {
        if (!is_array($glow) || !array_is_list($glow) || count($glow) > self::MAX_ITEMS) {
            return false;
        }
        foreach ($glow as $g) {
            $intensity = is_array($g) ? ($g['intensity'] ?? null) : null;
            if (
                !self::is_object($g) || !self::is_name($g['node'] ?? null) || !self::is_colour($g['color'] ?? null)
                    || !self::is_number($intensity) || $intensity < 0 || $intensity > self::MAX_GLOW
            ) {
                return false;
            }
        }
        return true;
    }

    /**
     * A light's fields with the named ones as numbers.
     *
     * @param array $light
     * @param string[] $keys fields that are numbers
     * @return array
     */
    private static function numbers(array $light, array $keys): array {
        foreach ($keys as $key) {
            if (array_key_exists($key, $light)) {
                $light[$key] = (float)$light[$key];
            }
        }
        unset($light['position']);
        return $light;
    }

    /**
     * Whether a value is a JSON object (an array with string keys, or empty).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_object($value): bool {
        return is_array($value) && ($value === [] || !array_is_list($value));
    }

    /**
     * Whether a value is a material, node or part name.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_name($value): bool {
        return is_string($value) && preg_match(self::NAME_PATTERN, $value) === 1;
    }

    /**
     * Whether a value is a finite number.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_number($value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }

    /**
     * Whether a value is 3 finite numbers.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_vector($value): bool {
        return is_array($value) && array_is_list($value) && count($value) === 3
            && count(array_filter($value, [self::class, 'is_number'])) === 3;
    }

    /**
     * Whether a value is a #rrggbb colour.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_colour($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/D', $value) === 1;
    }
}
