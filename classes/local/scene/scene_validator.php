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
 * Validates vrroom-scene/1 documents.
 *
 * Errors are developer-facing English (they describe a template bug, not a teacher mistake). The room
 * editor (editor_manager) turns the ones a teacher can cause into teacher-facing messages.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class scene_validator {
    /** @var string Schema identifier. */
    public const SCHEMA = 'vrroom-scene/1';
    /** @var string Pattern every id in a scene must match. */
    public const ID_PATTERN = '/^[A-Za-z0-9_-]{1,64}$/';
    /**
     * @var int Was the most interactables in one scene; a room may now have any number (0.2.6: no limits beyond
     *      safety and format). Kept for plugins embedding the editor that set their own most.
     * @deprecated since 0.2.6
     */
    public const MAX_INTERACTABLES = 500;
    /**
     * @var int Was the most zones in one scene; a room may now have any number (0.2.6).
     * @deprecated since 0.2.6
     */
    public const MAX_ZONES = 200;
    /** @var int Longest description (alt text) of a picture the room editor advises, in characters; longer is allowed. */
    public const MAX_ALT = 1000;
    /** @var int Characters (scripted people) in one scene the room editor advises at most; more are allowed, with a warning. */
    public const MAX_CHARACTERS = 20;
    /** @var int Most lines of a character's dialogue. */
    public const MAX_LINES = 30;
    /** @var int Most replies to one line. */
    public const MAX_REPLIES = 4;
    /** @var int Longest text of a line, a reply, a persona or a goal, in characters. */
    public const MAX_LINE_TEXT = 1000;
    /** @var string[] Gestures a line may play (the avatar's named set). */
    public const GESTURES = ['wave', 'point', 'nod', 'shake', 'shrug', 'beckon', 'handover'];
    /** @var string A costume id of the avatar wardrobe. */
    public const COSTUME_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** @var int Most creatures (cats) in one room: they and the patrols (MAX_PATROLS) share the live room's 12 actors
     * (codec.js MAX_ACTORS; viewer.js drops any past the 12th). */
    public const MAX_CREATURES = 6;
    /** @var string[] Routines of a character. */
    public const ROUTINES = ['stand', 'sit', 'patrol'];
    /** @var int Most points a patrolling character walks between. */
    public const MAX_PATROL_POINTS = 6;
    /** @var int Most patrolling characters in a room: they and the creatures (MAX_CREATURES) share the live room's 12 actors
     * (codec.js MAX_ACTORS; viewer.js drops any past the 12th). */
    public const MAX_PATROLS = 6;
    /** @var int Fewest strikes of a house rule (1: the reset comes at once, no warning). */
    public const MIN_STRIKES = 1;
    /** @var int Most strikes of a house rule. */
    public const MAX_STRIKES = 5;
    /** @var int A house rule's strikes when it does not say. */
    public const DEFAULT_STRIKES = 3;
    /** @var string[] How a house rule's reset looks: a fade (the default) or a cut scene the room offers. */
    public const RESET_SHOWS = ['fade', 'cutscene'];
    /** @var string Pattern of a role-play spot a house rule names ("roleplay:<pair>:<side>"). */
    public const ROLE_SPOT_PATTERN = '/^roleplay:[a-z0-9_]{1,60}:[ab]$/';
    /** @var string Pattern of a cut scene's name. */
    public const CUTSCENE_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** @var string Pattern of a cut scene's camera set: a word, as in the room's camera names cutscene_<set>_grab. */
    public const CAMERA_SET_PATTERN = '/^[a-z][a-z0-9]{0,31}$/';

    /** @var int Most house rules in a room (a let-through names at most this many: live/codec.js MAX_RULES). */
    public const MAX_HOUSERULES = 8;
    /** @var string[] Interactable kinds. */
    public const KINDS = ['hotspot', 'model', 'image', 'text', 'portal', 'grabbable', 'media', 'exhibit', 'orb'];

    /** @var int The most characters in a group talk orb's label. */
    public const MAX_ORB_LABEL = 40;

    /** @var string[] The tools of an exhibit a teacher can offer or not (slice 2; cutaway, x-ray, explode come later). */
    public const EXHIBIT_TOOLS = ['parts', 'layers', 'time', 'cut', 'xray', 'explode', 'readouts', 'inside'];

    /** @var float Highest plinth an exhibit may stand on (m). */
    public const MAX_PLINTH = 2.0;

    /** @var string Pattern of an exhibit's package: an uploaded package of this site, pkg<id>. */
    public const PACKAGE_PATTERN = '/^pkg[1-9][0-9]{0,9}$/';
    /** @var string[] Interactable kinds that may be physical things (0.2.6). */
    public const PHYSICAL_KINDS = ['model', 'grabbable'];
    /** @var string[] Body types of a physical thing. */
    public const PHYSICS_BODIES = ['dynamic', 'fixed'];
    /** @var string[] Collision shapes of a physical thing. */
    public const PHYSICS_SHAPES = ['box', 'sphere', 'cylinder'];
    /** @var string Pattern of what a source gives (a word: water, sand ...). */
    public const PHYSICS_SOURCE_PATTERN = '/^[a-z][a-z0-9_-]{0,31}$/';
    /**
     * @var int Most things in a set: a copy is named <id>#<n> on the wire, n at most 5 digits (runtime/builtin
     * live/codec.js BODY_KEY), so a larger set could not be shared. A format bound, not a limit on content.
     */
    public const MAX_SET_COUNT = 99999;

    /**
     * Whether a physical thing can be picked up and carried, as physics.js decides: a dynamic body (the default) whose
     * carry is not false.
     *
     * @param array $physics its physics
     * @return bool
     */
    public static function carryable(array $physics): bool {
        return ($physics['body'] ?? 'dynamic') === 'dynamic' && ($physics['carry'] ?? true) !== false;
    }

    /** @var int Shortest respawn of a used-up carryable thing, in seconds. */
    public const MIN_RESPAWN = 1;

    /** @var int Longest respawn of a used-up carryable thing, in seconds. */
    public const MAX_RESPAWN = 3600;
    /** @var float The coordinate bound in metres: positions beyond it are not shared (live/codec.js LIMITS.maxcoord). */
    public const MAX_COORDINATE = 1000.0;
    /**
     * @var float The largest number a physical setting may be: the physics engine (Rapier 0.21, rapier3d-compat)
     * computes in 32-bit floats, whose largest finite value is about 3.4e38. A format bound.
     */
    public const MAX_FLOAT32 = 3.4e38;
    /**
     * @var float The smallest positive normal 32-bit float: a mass below it is 0 in the physics engine. A format bound.
     */
    public const MIN_FLOAT32 = 1.17549435e-38;
    /** @var string[] Prop shapes. */
    public const PROP_SHAPES = ['box', 'cylinder', 'sphere'];
    /** @var string[] Shapes of a grabbable without a model file. */
    public const GRAB_SHAPES = ['box', 'cylinder', 'sphere'];
    /** @var string[] Media interactable types. */
    public const MEDIA_TYPES = ['audio', 'video'];
    /** @var string[] Procedural environment shape kinds. */
    public const SHAPE_KINDS = ['hall', 'courtyard'];
    /** @var string[] File areas a scene may reference. */
    public const FILE_AREAS = ['models', 'media', 'environment', 'assets'];
    /** @var int Longest scene id (vrroom_scenes.idnumber and vrroom_events.sceneid are char(36)). */
    public const MAX_SCENE_ID_LENGTH = 36;
    /** @var float Largest placement yaw magnitude, in degrees. */
    public const PLACEMENT_MAX_YAW = 180.0;
    /** @var float Largest placement pitch magnitude, in degrees. */
    public const PLACEMENT_MAX_PITCH = 85.0;
    /** @var float Nearest placement distance, in metres. */
    public const PLACEMENT_MIN_DISTANCE = 0.5;
    /** @var float Farthest placement distance, in metres. */
    public const PLACEMENT_MAX_DISTANCE = 40.0;
    /** @var string[] Environment keys a 360° photo room must not carry. */
    public const PANORAMA_FORBIDDEN_KEYS = ['bounds', 'lights', 'shape'];

    /**
     * Check a room's own role-play places (roleplaces: the activity's edited copy of its surroundings' role-play
     * spots; absent, the surroundings' own are used). Each is one side of a pair: {id, pair, side (a|b), name (the
     * role, the teacher's text), prompt?, staff?, position, yaw}; every pair has both sides, once each. A place outside
     * the room's bounds is refused; one in furniture is the editor's note, not a refusal.
     *
     * @param array $scene The scene.
     * @param bool $panorama Whether it is a 360° photo (no role-play places there).
     * @param callable $checkid ($id, $where): checks the id is valid and unique in the room.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_roleplaces(array $scene, bool $panorama, callable $checkid, array &$errors): void {
        if (!array_key_exists('roleplaces', $scene)) {
            return;
        }
        $places = $scene['roleplaces'];
        if (!is_array($places) || !array_is_list($places) || ($panorama && $places)) {
            $errors[] = 'roleplaces must be a list of places (none in a 360° photo)';
            return;
        }
        $bounds = environment_registry::current_bounds($scene['environment'] ?? null) ?? ($scene['environment']['bounds'] ?? null);
        $vector = fn($v) => is_array($v) && array_is_list($v) && count($v) === 3
            && count(array_filter($v, fn($x) => self::is_number($x))) === 3;
        $box = is_array($bounds) && $vector($bounds['min'] ?? null) && $vector($bounds['max'] ?? null);
        $sides = [];
        foreach ($places as $i => $place) {
            $where = "roleplaces[{$i}]";
            if (!is_array($place) || ($place !== [] && array_is_list($place))) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($place['id'] ?? null, $where);
            $pair = $place['pair'] ?? null;
            $side = $place['side'] ?? null;
            if (
                !is_string($pair) || preg_match(environment_registry::ROLEPLAY_NAME_PATTERN, $pair) !== 1
                    || !in_array($side, ['a', 'b'], true) || isset($sides[$pair][$side])
            ) {
                $errors[] = "{$where}: pair must be a name of lower-case letters, digits and _, side a or b, each side once";
                continue;
            }
            $sides[$pair][$side] = true;
            if (self::check_vector($place['position'] ?? null, "{$where}.position", $errors) && $box) {
                foreach ([0, 2] as $axis) {
                    $v = $place['position'][$axis];
                    if ($v < $bounds['min'][$axis] - 0.01 || $v > $bounds['max'][$axis] + 0.01) {
                        $errors[] = "{$where}.position is outside the room's bounds";
                        break;
                    }
                }
            }
            if (array_key_exists('yaw', $place) && !self::is_number($place['yaw'])) {
                $errors[] = "{$where}.yaw must be a finite number";
            }
            foreach (['name', 'prompt'] as $key) {
                $text = $place[$key] ?? '';
                if (!is_string($text)) {
                    $errors[] = "{$where}.{$key} must be text";
                }
            }
            if (array_key_exists('staff', $place) && !is_bool($place['staff'])) {
                $errors[] = "{$where}.staff must be true or false";
            }
        }
        foreach ($sides as $pair => $have) {
            if (count($have) !== 2) {
                $errors[] = "roleplaces: pair {$pair} must have both its places (a and b)";
            }
        }
    }

    /**
     * Validate a scene document.
     *
     * @param array $scene Decoded scene document.
     * @return string[] Errors; [] means valid.
     */
    public static function validate(array $scene): array {
        $errors = [];

        if (($scene['schema'] ?? null) !== self::SCHEMA) {
            $errors[] = 'schema must be "' . self::SCHEMA . '"';
        }
        if (!self::is_id($scene['id'] ?? null)) {
            $errors[] = 'id is missing or invalid';
        } else if (strlen($scene['id']) > self::MAX_SCENE_ID_LENGTH) {
            $errors[] = 'id must be at most ' . self::MAX_SCENE_ID_LENGTH . ' characters';
        }
        if (!isset($scene['name']) || !is_string($scene['name']) || trim($scene['name']) === '') {
            $errors[] = 'name is missing';
        }
        if (array_key_exists('xr', $scene)) {
            $xr = $scene['xr'];
            if (!is_array($xr) || ($xr !== [] && array_is_list($xr))) {
                $errors[] = 'xr must be an object';
            } else if (
                array_key_exists('arscale', $xr) && $xr['arscale'] !== null
                    && (!self::is_number($xr['arscale']) || $xr['arscale'] < 0.01 || $xr['arscale'] > 1)
            ) {
                $errors[] = 'xr.arscale must be null or a number from 0.01 to 1';
            }
        }

        self::validate_environment($scene['environment'] ?? null, $errors);
        $panorama = self::is_panorama($scene['environment'] ?? null);

        $seen = [];
        $checkid = function ($id, string $where) use (&$seen, &$errors): void {
            if (!self::is_id($id)) {
                $errors[] = "{$where}: id is missing or invalid";
                return;
            }
            if (isset($seen[$id])) {
                $errors[] = "{$where}: id \"{$id}\" is not unique";
                return;
            }
            $seen[$id] = true;
        };

        // Spawn points.
        $spawns = $scene['spawn'] ?? null;
        if (!is_array($spawns) || !array_is_list($spawns) || count($spawns) < 1) {
            $errors[] = 'spawn must list at least one spawn point';
            $spawns = [];
        }
        foreach ($spawns as $i => $spawn) {
            $where = "spawn[{$i}]";
            if (!is_array($spawn)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($spawn['id'] ?? null, $where);
            if (isset($spawn['name']) && !is_string($spawn['name'])) {
                $errors[] = "{$where}.name must be a string";
            }
            self::check_vector($spawn['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('yaw', $spawn) && !self::is_number($spawn['yaw'])) {
                $errors[] = "{$where}.yaw must be a finite number";
            }
        }

        self::validate_roleplaces($scene, $panorama, $checkid, $errors);

        // Zones.
        $zones = $scene['zones'] ?? [];
        if (!is_array($zones) || !array_is_list($zones)) {
            $errors[] = 'zones must be a list';
            $zones = [];
        }
        $zoneids = [];
        foreach ($zones as $i => $zone) {
            $where = "zones[{$i}]";
            if (!is_array($zone)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($zone['id'] ?? null, $where);
            if (self::is_id($zone['id'] ?? null)) {
                $zoneids[$zone['id']] = true;
            }
            if (isset($zone['name']) && !is_string($zone['name'])) {
                $errors[] = "{$where}.name must be a string";
            }
            self::check_vector($zone['center'] ?? null, "{$where}.center", $errors);
            if (self::check_vector($zone['size'] ?? null, "{$where}.size", $errors)) {
                foreach ($zone['size'] as $component) {
                    if ($component <= 0) {
                        $errors[] = "{$where}.size components must be greater than 0";
                        break;
                    }
                }
            }
        }

        // Physical things (0.2.6): checked once every id of the scene is known (a plate opens items and props).
        $physical = [];
        if (array_key_exists('physics', $scene)) {
            $physics = $scene['physics'];
            if (!is_array($physics) || ($physics !== [] && array_is_list($physics))) {
                $errors[] = 'physics must be an object';
            } else if (array_key_exists('calm', $physics) && !is_bool($physics['calm'])) {
                $errors[] = 'physics.calm must be true or false';
            }
        }

        // Props.
        $props = $scene['props'] ?? [];
        if (!is_array($props) || !array_is_list($props)) {
            $errors[] = 'props must be a list';
            $props = [];
        }
        foreach ($props as $i => $prop) {
            $where = "props[{$i}]";
            if (!is_array($prop)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($prop['id'] ?? null, $where);
            if (isset($prop['name']) && !is_string($prop['name'])) {
                $errors[] = "{$where}.name must be a string";
            }
            if (!in_array($prop['shape'] ?? null, self::PROP_SHAPES, true)) {
                $errors[] = "{$where}.shape must be one of " . implode(', ', self::PROP_SHAPES);
            }
            self::check_vector($prop['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('size', $prop)) {
                self::check_vector($prop['size'], "{$where}.size", $errors);
            }
            if (array_key_exists('rotation', $prop)) {
                self::check_vector($prop['rotation'], "{$where}.rotation", $errors);
            }
            if (array_key_exists('color', $prop) && !self::is_colour($prop['color'])) {
                $errors[] = "{$where}.color must be a #rrggbb colour";
            }
            if (array_key_exists('physics', $prop)) {
                $physical[] = [$prop['physics'], "{$where}.physics", $prop['position'] ?? null];
            }
        }

        // Interactables.
        $items = $scene['interactables'] ?? [];
        if (!is_array($items) || !array_is_list($items)) {
            $errors[] = 'interactables must be a list';
            $items = [];
        }
        $itemids = [];
        foreach ($items as $item) {
            if (is_array($item) && self::is_id($item['id'] ?? null)) {
                $itemids[$item['id']] = true;
            }
        }
        foreach ($items as $i => $item) {
            $where = "interactables[{$i}]";
            if (!is_array($item)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($item['id'] ?? null, $where);
            $kind = $item['kind'] ?? null;
            if (!is_string($kind) || !in_array($kind, self::KINDS, true)) {
                $errors[] = "{$where}.kind \"" . (is_string($kind) ? $kind : '') . '" is reserved or unknown (kind reserved)';
                continue;
            }
            if (isset($item['name']) && !is_string($item['name'])) {
                $errors[] = "{$where}.name must be a string";
            }
            self::check_vector($item['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('placement', $item)) {
                if (!$panorama) {
                    $errors[] = "{$where}.placement is only allowed in a 360° photo room";
                } else {
                    self::check_placement($item['placement'], "{$where}.placement", $errors);
                }
            }
            foreach (['rotation', 'scale'] as $key) {
                if (array_key_exists($key, $item)) {
                    self::check_vector($item[$key], "{$where}.{$key}", $errors);
                }
            }
            foreach (['width', 'height', 'fit'] as $key) {
                if (array_key_exists($key, $item) && (!self::is_number($item[$key]) || $item[$key] <= 0)) {
                    $errors[] = "{$where}.{$key} must be a number greater than 0";
                }
            }
            if (array_key_exists('zone', $item) && $item['zone'] !== null) {
                if (!is_string($item['zone']) || !isset($zoneids[$item['zone']])) {
                    $errors[] = "{$where}.zone does not name a zone of this scene";
                }
            }
            if (array_key_exists('opens', $item) && $item['opens'] !== null) {
                if (!is_string($item['opens']) || !isset($itemids[$item['opens']]) || $item['opens'] === ($item['id'] ?? null)) {
                    $errors[] = "{$where}.opens does not name another interactable of this scene";
                }
            }
            if (array_key_exists('physics', $item)) {
                if (!in_array($kind, self::PHYSICAL_KINDS, true)) {
                    $errors[] = "{$where}.physics is only for " . implode(', ', self::PHYSICAL_KINDS);
                } else {
                    $physical[] = [$item['physics'], "{$where}.physics", $item['position'] ?? null];
                }
            }
            switch ($kind) {
                case 'model':
                    // A room's static prop (the airport's unowned suitcase): drawn from the room's own file at the
                    // prop's size, instead of a file of the activity.
                    if (array_key_exists('prop', $item)) {
                        if (!is_string($item['prop']) || preg_match(room_looks::WORD_PATTERN, $item['prop']) !== 1) {
                            $errors[] = "{$where}.prop must be the name of one of the room's props";
                        }
                        if (($item['file'] ?? null) !== null) {
                            $errors[] = "{$where} has a prop, so it must not have a file";
                        }
                        break;
                    }
                    self::check_file($item['file'] ?? null, ['models', 'assets'], "{$where}.file", $errors);
                    break;
                case 'image':
                    self::check_file($item['file'] ?? null, ['media', 'assets'], "{$where}.file", $errors);
                    $slotname = $item['slot'] ?? null;
                    $okslot = is_string($slotname) && preg_match(environment_registry::SLOT_NAME_PATTERN, $slotname);
                    if ($slotname !== null && !$okslot) {
                        $errors[] = "{$where}.slot must be a slot name";
                    }
                    $alt = $item['alt'] ?? null;
                    if ($alt !== null && !is_string($alt)) {
                        $errors[] = "{$where}.alt must be text";
                    }
                    break;
                case 'portal':
                    $target = $item['target'] ?? null;
                    if (
                        !is_array($target) || !self::is_id($target['scene'] ?? null)
                            || strlen($target['scene']) > self::MAX_SCENE_ID_LENGTH || !self::is_id($target['spawn'] ?? null)
                    ) {
                        $errors[] = "{$where}.target must name a room and a start point";
                    }
                    break;
                case 'grabbable':
                    // A room's prop (the campsite's log): drawn from the room's own file, else as its shape.
                    if (
                        array_key_exists('prop', $item) && (!is_string($item['prop'])
                            || preg_match(room_looks::WORD_PATTERN, $item['prop']) !== 1)
                    ) {
                        $errors[] = "{$where}.prop must be the name of one of the room's props";
                    }
                    if (array_key_exists('file', $item) && $item['file'] !== null) {
                        self::check_file($item['file'], ['models', 'assets'], "{$where}.file", $errors);
                    } else if (!in_array($item['shape'] ?? null, self::GRAB_SHAPES, true)) {
                        $errors[] = "{$where}.shape must be one of " . implode(', ', self::GRAB_SHAPES);
                    }
                    if (array_key_exists('size', $item) && self::check_vector($item['size'], "{$where}.size", $errors)) {
                        foreach ($item['size'] as $component) {
                            if ($component <= 0) {
                                $errors[] = "{$where}.size components must be greater than 0";
                                break;
                            }
                        }
                    }
                    if (array_key_exists('color', $item) && !self::is_colour($item['color'])) {
                        $errors[] = "{$where}.color must be a #rrggbb colour";
                    }
                    break;
                case 'media':
                    if (!in_array($item['media'] ?? null, self::MEDIA_TYPES, true)) {
                        $errors[] = "{$where}.media must be one of " . implode(', ', self::MEDIA_TYPES);
                    }
                    self::check_file($item['file'] ?? null, ['media', 'assets'], "{$where}.file", $errors);
                    foreach (['loop', 'autoplay'] as $key) {
                        if (array_key_exists($key, $item) && !is_bool($item[$key])) {
                            $errors[] = "{$where}.{$key} must be true or false";
                        }
                    }
                    break;
                case 'orb':
                    // A group talk orb: its label names the group ("Group A"); its colour marks its members.
                    $label = $item['label'] ?? null;
                    if (!is_string($label) || trim($label) === '' || \core_text::strlen($label) > self::MAX_ORB_LABEL) {
                        $errors[] = "{$where}.label must be 1 to " . self::MAX_ORB_LABEL . ' characters';
                    }
                    if (array_key_exists('colour', $item) && !self::is_colour($item['colour'])) {
                        $errors[] = "{$where}.colour must be a #rrggbb colour";
                    }
                    break;
                case 'text':
                    if (!isset($item['text']) || !is_string($item['text'])) {
                        $errors[] = "{$where}.text must be a string";
                    }
                    break;
                case 'hotspot':
                    self::validate_content($item['content'] ?? null, "{$where}.content", $errors);
                    break;
                case 'exhibit':
                    if ($panorama) {
                        $errors[] = "{$where}: an exhibit stands in a room, not in a 360° photo";
                    }
                    self::validate_exhibit($item, $where, $errors);
                    break;
            }
        }

        // The room clock (DESIGN-airport-round §2): the times conditions and screens of this room may name. Without a
        // clock no time may be named; with a broken one (reported here) the names are not checked.
        $times = [];
        if (array_key_exists('clock', $scene)) {
            conditions::check_clock($scene['clock'], $errors);
            $clock = conditions::clean_clock($scene['clock']);
            $times = $clock === null ? null : array_fill_keys(array_keys($clock['times']), true);
        }
        // Things a student carries and shows (DESIGN-carry-and-show §2): the items its conditions and replies may name.
        $items = [];
        if (array_key_exists('items', $scene)) {
            room_items::check($scene['items'], $errors);
            $items = array_fill_keys(array_column(room_items::of($scene), 'id'), true);
        }
        self::validate_characters($scene['characters'] ?? [], $checkid, $errors, ['times' => $times, 'items' => $items]);
        if (array_key_exists('houserules', $scene)) {
            $spawnids = [];
            foreach ($spawns as $spawn) {
                if (is_array($spawn) && self::is_id($spawn['id'] ?? null)) {
                    $spawnids[$spawn['id']] = true;
                }
            }
            self::validate_houserules($scene['houserules'], $scene, $zoneids, $spawnids, $checkid, $errors, $times, $items);
        }
        // Live text screens the room changes by condition (room_screens, §7): the room's own screen names when the room
        // is an installed pack room.
        if (array_key_exists('screens', $scene)) {
            room_screens::check_scene(
                $scene['screens'],
                room_screens::names_of($scene['environment'] ?? null),
                ['times' => $times, 'items' => $items],
                $errors
            );
        }
        // The activity's own cut scenes (cutscene_script): names checked against the scene and, when the room is an
        // installed pack room, its places and cameras.
        if (array_key_exists('cutscenes', $scene)) {
            $cutsceneerrors = cutscene_script::check_scene(
                $scene['cutscenes'],
                $scene,
                cutscene_script::room_of($scene['environment'] ?? null)
            );
            $errors = array_merge($errors, $cutsceneerrors);
        }
        if (array_key_exists('creatures', $scene)) {
            self::validate_creatures($scene['creatures'], $errors);
        }

        // The ids a plate may open: the scene's interactables and props.
        $openable = $itemids;
        foreach ($props as $prop) {
            if (is_array($prop) && self::is_id($prop['id'] ?? null)) {
                $openable[$prop['id']] = true;
            }
        }
        foreach ($physical as [$physics, $where, $position]) {
            self::validate_physics($physics, $where, $openable, $errors, $position);
        }

        return $errors;
    }

    /**
     * Check a physical thing's settings (runtime/builtin physics.js settingsOf()): the format only; no limits beyond what
     * the numbers must be to mean anything (a mass above 0, a bounce from 0 to 1) and the format's own bounds (a 32-bit
     * float for the engine, MAX_SET_COUNT copies in a set, every copy within MAX_COORDINATE).
     *
     * @param mixed $physics The item's or prop's physics.
     * @param string $where Where it is, for the messages.
     * @param array $openable Ids a plate may open => true.
     * @param array $errors Errors, appended to.
     * @param mixed $position The thing's position (where a set's first copy stands).
     */
    private static function validate_physics($physics, string $where, array $openable, array &$errors, $position = null): void {
        if (!is_array($physics) || ($physics !== [] && array_is_list($physics))) {
            $errors[] = "{$where} must be an object";
            return;
        }
        if (array_key_exists('body', $physics) && !in_array($physics['body'], self::PHYSICS_BODIES, true)) {
            $errors[] = "{$where}.body must be one of " . implode(', ', self::PHYSICS_BODIES);
        }
        if (array_key_exists('shape', $physics) && !in_array($physics['shape'], self::PHYSICS_SHAPES, true)) {
            $errors[] = "{$where}.shape must be one of " . implode(', ', self::PHYSICS_SHAPES);
        }
        $float32 = ' (at most 3.4e38, the largest 32-bit float the physics engine computes with)';
        if (array_key_exists('mass', $physics) && (!self::is_number($physics['mass']) || $physics['mass'] < self::MIN_FLOAT32)) {
            $errors[] = "{$where}.mass must be a number greater than 0 (at least 1.2e-38, the smallest the physics engine "
                . 'computes with)';
        } else if (array_key_exists('mass', $physics) && $physics['mass'] > self::MAX_FLOAT32) {
            $errors[] = "{$where}.mass is too large" . $float32;
        }
        if (array_key_exists('friction', $physics) && (!self::is_number($physics['friction']) || $physics['friction'] < 0)) {
            $errors[] = "{$where}.friction must be a number of 0 or more";
        } else if (array_key_exists('friction', $physics) && $physics['friction'] > self::MAX_FLOAT32) {
            $errors[] = "{$where}.friction is too large" . $float32;
        }
        if (
            array_key_exists('bounce', $physics)
                && (!self::is_number($physics['bounce']) || $physics['bounce'] < 0 || $physics['bounce'] > 1)
        ) {
            $errors[] = "{$where}.bounce must be a number from 0 to 1";
        }
        foreach (['calm', 'carry'] as $key) {
            if (array_key_exists($key, $physics) && !is_bool($physics[$key])) {
                $errors[] = "{$where}.{$key} must be true or false";
            }
        }
        // A carryable thing a room uses up (remove_object) comes back where it started, every seconds later.
        if (array_key_exists('respawn', $physics)) {
            $respawn = $physics['respawn'];
            if (!self::carryable($physics)) {
                $errors[] = "{$where}.respawn needs a thing that can be carried";
            } else if (
                !is_array($respawn) || ($respawn !== [] && array_is_list($respawn)) || !self::is_number($respawn['every'] ?? null)
                    || $respawn['every'] < self::MIN_RESPAWN || $respawn['every'] > self::MAX_RESPAWN
            ) {
                $errors[] = "{$where}.respawn.every must be a number of seconds from " . self::MIN_RESPAWN . ' to '
                    . self::MAX_RESPAWN;
            }
        }
        if (array_key_exists('set', $physics)) {
            $set = $physics['set'];
            if (!is_array($set) || ($set !== [] && array_is_list($set)) || !is_int($set['count'] ?? null) || $set['count'] < 1) {
                $errors[] = "{$where}.set.count must be a whole number of 1 or more";
            } else if ($set['count'] > self::MAX_SET_COUNT) {
                $errors[] = "{$where}.set.count must be at most " . self::MAX_SET_COUNT . ' (the copies are named <id>#1 to '
                    . '<id>#' . self::MAX_SET_COUNT . ' when shared: the copy-key format\'s bound)';
            } else if (!array_key_exists('spacing', $set) || self::check_vector($set['spacing'], "{$where}.set.spacing", $errors)) {
                // The last copy stands at position + spacing x (count - 1) (physics.js: copy n at spacing x n, n from 1
                // to count - 1), which must be where positions can be shared.
                $spacing = $set['spacing'] ?? [0.1, 0, 0];
                $from = is_array($position) && array_is_list($position) && count($position) === 3 ? $position : [0, 0, 0];
                foreach ([0, 1, 2] as $axis) {
                    $last = (float)($from[$axis] ?? 0) + (float)$spacing[$axis] * ($set['count'] - 1);
                    if (abs($last) > self::MAX_COORDINATE) {
                        $errors[] = "{$where}.set: its last copy is more than " . self::MAX_COORDINATE . ' m from the '
                            . 'centre (the coordinate bound of shared positions): use fewer copies or less spacing';
                        break;
                    }
                }
            }
        }
        if (array_key_exists('container', $physics)) {
            $container = $physics['container'];
            if (!is_array($container) || ($container !== [] && array_is_list($container))) {
                $errors[] = "{$where}.container must be an object";
            } else {
                if (array_key_exists('capacity', $container) && (!is_int($container['capacity']) || $container['capacity'] < 1)) {
                    $errors[] = "{$where}.container.capacity must be a whole number of 1 or more";
                }
                if (
                    array_key_exists('fillmass', $container)
                        && (!self::is_number($container['fillmass']) || $container['fillmass'] < 0)
                ) {
                    $errors[] = "{$where}.container.fillmass must be a number of 0 or more";
                } else if (array_key_exists('fillmass', $container) && $container['fillmass'] > self::MAX_FLOAT32) {
                    $errors[] = "{$where}.container.fillmass is too large" . $float32;
                }
            }
        }
        if (
            array_key_exists('source', $physics)
                && (!is_string($physics['source']) || !preg_match(self::PHYSICS_SOURCE_PATTERN, $physics['source']))
        ) {
            $errors[] = "{$where}.source must be a word such as water";
        }
        if (array_key_exists('plate', $physics)) {
            $plate = $physics['plate'];
            if (!is_array($plate) || ($plate !== [] && array_is_list($plate))) {
                $errors[] = "{$where}.plate must be an object";
                return;
            }
            if (!self::is_number($plate['weight'] ?? null) || $plate['weight'] < 0) {
                $errors[] = "{$where}.plate.weight must be a number of 0 or more (kg)";
            } else if ($plate['weight'] > self::MAX_FLOAT32) {
                $errors[] = "{$where}.plate.weight is too large" . $float32;
            }
            $opens = $plate['opens'] ?? [];
            if (!is_array($opens) || !array_is_list($opens)) {
                $errors[] = "{$where}.plate.opens must be a list of ids";
            } else {
                foreach ($opens as $id) {
                    if (!is_string($id) || !isset($openable[$id])) {
                        $errors[] = "{$where}.plate.opens names no interactable or prop of this scene";
                        break;
                    }
                }
            }
        }
    }

    /**
     * Check an exhibit item: its package (pkg<id>; whether that package is the activity's is checked when the room is
     * saved and launched) and the teacher's choices for it: which tools students have, the state it opens in, and
     * whether students may stop following the presenter.
     *
     * @param array $item The interactable.
     * @param string $where Its place, for the errors.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_exhibit(array $item, string $where, array &$errors): void {
        // A placed package's exhibit (pkg<id>), or a room's own (builtin: a simulation module that brings one, C1).
        if (array_key_exists('builtin', $item)) {
            if (
                array_key_exists('package', $item) || !is_string($item['builtin'])
                    || preg_match(\mod_vrroom\local\sim\registry::NAME_PATTERN, $item['builtin']) !== 1
            ) {
                $errors[] = "{$where}.builtin must name a simulation module (a-z, 0-9), with no package";
            }
        } else if (!is_string($item['package'] ?? null) || preg_match(self::PACKAGE_PATTERN, $item['package']) !== 1) {
            $errors[] = "{$where}.package must name an exhibit package (pkg<id>)";
        }
        // The teacher's choices (amendment b): which tools students have, the state it opens in, following.
        $tools = $item['tools'] ?? [];
        if (!is_array($tools) || array_is_list($tools) && $tools !== []) {
            $errors[] = "{$where}.tools must be an object of tool => true or false";
        } else {
            foreach ($tools as $tool => $on) {
                if (!in_array($tool, self::EXHIBIT_TOOLS, true) || !is_bool($on)) {
                    $errors[] = "{$where}.tools: " . s((string)$tool) . ' must be one of ' . implode(', ', self::EXHIBIT_TOOLS)
                        . ', true or false';
                }
            }
        }
        $opens = $item['opens_with'] ?? [];
        if (!is_array($opens) || array_is_list($opens) && $opens !== []) {
            $errors[] = "{$where}.opens_with must be an object {t, speed, paused, layers}";
            return;
        }
        if (array_key_exists('t', $opens) && (!self::is_number($opens['t']) || $opens['t'] < 0 || $opens['t'] > 3600)) {
            $errors[] = "{$where}.opens_with.t must be seconds from 0 to 3600";
        }
        if (
            array_key_exists('speed', $opens) && (!self::is_number($opens['speed']) || $opens['speed'] <= 0
                || $opens['speed'] > 16)
        ) {
            $errors[] = "{$where}.opens_with.speed must be above 0 and at most 16";
        }
        if (array_key_exists('paused', $opens) && !is_bool($opens['paused'])) {
            $errors[] = "{$where}.opens_with.paused must be true or false";
        }
        foreach (['layers', 'xray'] as $key) {
            if (!array_key_exists($key, $opens)) {
                continue;
            }
            $layers = $opens[$key];
            if (
                !is_array($layers) || !array_is_list($layers) || count($layers) > 8
                    || array_filter($layers, fn($l) => !is_string($l) || !preg_match('/^[a-z0-9][a-z0-9-]{0,39}$/', $l))
            ) {
                $errors[] = "{$where}.opens_with.{$key} must list layer ids";
            }
        }
        // A simulation's starting values: {parameter id: number} (kept within the parameter's limits when shown).
        if (array_key_exists('sim', $opens)) {
            $values = $opens['sim'];
            if (
                !is_array($values) || (array_is_list($values) && $values !== [])
                    || count($values) > \mod_vrroom\local\sim\registry::MAX_PARAMS
                    || array_filter(array_keys($values), fn($k) => !preg_match('/^[a-z][a-z0-9]{0,29}$/', (string)$k))
                    || array_filter($values, fn($v) => !self::is_number($v) || abs($v) > 1e6)
            ) {
                $errors[] = "{$where}.opens_with.sim must be an object {parameter: number}";
            }
        }
        // The cutting plane's offset (null: not cut) and how far apart it opens exploded (0..1).
        if (
            array_key_exists('cut', $opens) && $opens['cut'] !== null
                && (!self::is_number($opens['cut']) || abs($opens['cut']) > 40)
        ) {
            $errors[] = "{$where}.opens_with.cut must be the plane's offset in metres, or null";
        }
        if (
            array_key_exists('explode', $opens)
                && (!self::is_number($opens['explode']) || $opens['explode'] < 0 || $opens['explode'] > 1)
        ) {
            $errors[] = "{$where}.opens_with.explode must be from 0 to 1";
        }
        if (array_key_exists('follow', $item) && !is_bool($item['follow'])) {
            $errors[] = "{$where}.follow must be true or false";
        }
        if (
            array_key_exists('plinth', $item)
                && (!self::is_number($item['plinth']) || $item['plinth'] < 0 || $item['plinth'] > self::MAX_PLINTH)
        ) {
            $errors[] = "{$where}.plinth must be a height from 0 to " . self::MAX_PLINTH . ' metres';
        }
    }

    /**
     * Check a room's creatures as the activity chooses them: a list of at most MAX_CREATURES
     * {template: the name of one of the room's creature templates, coat: one of CREATURE_COATS or "surprise" (optional)}.
     * An empty list means none (the room's default is one of each template, when the key is absent). Whether the
     * template exists in the room is not checked here: a creature whose template the room lacks is left out at launch.
     *
     * @param mixed $creatures The scene's creatures.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_creatures($creatures, array &$errors): void {
        if (!is_array($creatures) || !array_is_list($creatures) || count($creatures) > self::MAX_CREATURES) {
            $errors[] = 'creatures must be a list of at most ' . self::MAX_CREATURES . ' creatures';
            return;
        }
        foreach ($creatures as $i => $creature) {
            if (
                !is_array($creature) || !is_string($creature['template'] ?? null)
                    || preg_match('/^[A-Za-z0-9_-]{1,40}$/', $creature['template']) !== 1
            ) {
                $errors[] = "creatures[{$i}].template must be the name of one of the room's creatures";
                continue;
            }
            $coat = $creature['coat'] ?? null;
            if ($coat !== null && $coat !== 'surprise' && !in_array($coat, environment_registry::CREATURE_COATS, true)) {
                $errors[] = "creatures[{$i}].coat must be one of " . implode(', ', environment_registry::CREATURE_COATS)
                    . ' or surprise';
            }
        }
    }

    /**
     * Check a scene's house rules (dev-docs mavr PLAN-airport-guards-and-orrery-2026-12-12 §7.1): a zone of the scene a
     * visitor must not walk into until one of `until` happened, the characters who enforce it, the role-play spots whose
     * players may clear it, how many strikes bring the reset (MIN_STRIKES to MAX_STRIKES, default DEFAULT_STRIKES), the
     * warnings, and the reset (a fade or a cut scene the room offers, the start point to land on, a line to say). Ids
     * share the scene's id space.
     *
     * @param mixed $rules the scene's houserules
     * @param array $scene the scene (its characters are what enforcers name)
     * @param array $zoneids zone id => true
     * @param array $spawnids start point id => true
     * @param callable $checkid id checker (unique in the scene)
     * @param string[] $errors collected errors
     * @param array|null $times the room clock's time names => true (null: not checked)
     * @param array $items the room's item ids => true
     */
    private static function validate_houserules(
        $rules,
        array $scene,
        array $zoneids,
        array $spawnids,
        callable $checkid,
        array &$errors,
        ?array $times = [],
        array $items = []
    ): void {
        if (!is_array($rules) || !array_is_list($rules) || count($rules) > self::MAX_HOUSERULES) {
            $errors[] = 'houserules must be a list of at most ' . self::MAX_HOUSERULES . ' rules';
            return;
        }
        $characterids = [];
        foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $c) {
            if (is_array($c) && self::is_id($c['id'] ?? null)) {
                $characterids[$c['id']] = true;
            }
        }
        $text = fn($v, bool $empty = false) => is_string($v) && ($empty || trim($v) !== '')
            && \core_text::strlen($v) <= self::MAX_LINE_TEXT;
        // A from may name a rule of the room that has no from itself (DESIGN-airport-round §4: no cycles).
        $ruleids = [];
        foreach ($rules as $rule) {
            if (is_array($rule) && self::is_id($rule['id'] ?? null)) {
                $ruleids[$rule['id']] = is_array($rule['from'] ?? null) && $rule['from'] !== [];
            }
        }
        $fromcontext = ['atoms' => ['rule'], 'rules' => $ruleids, 'times' => $times, 'items' => $items];
        foreach ($rules as $i => $rule) {
            $where = "houserules[{$i}]";
            if (!is_array($rule) || array_is_list($rule)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($rule['id'] ?? null, $where);
            if (self::is_id($rule['id'] ?? null) && preg_match('/^[0-9]+$/', $rule['id'])) {
                $errors[] = "{$where}.id must not be all digits";
            }
            if (!$text($rule['name'] ?? null)) {
                $errors[] = "{$where}.name must be text";
            }
            if (!self::is_id($rule['zone'] ?? null) || !isset($zoneids[$rule['zone']])) {
                $errors[] = "{$where}.zone must be a zone of the room";
            }
            self::check_houserule_lists($rule, $where, $characterids, $errors, $items);
            // When the rule is in force: once any of its from conditions holds (none or an empty list: always).
            if (array_key_exists('from', $rule)) {
                if (!is_array($rule['from']) || !array_is_list($rule['from'])) {
                    $errors[] = "{$where}.from must be a list of conditions";
                } else {
                    foreach ($rule['from'] as $j => $condition) {
                        conditions::check($condition, "{$where}.from[{$j}]", $errors, $fromcontext);
                    }
                }
            }
            // A "No entry until..." block may show students a tape line across its zone.
            if (array_key_exists('tape', $rule) && !is_bool($rule['tape'])) {
                $errors[] = "{$where}.tape must be true or false";
            }
            if (
                array_key_exists('strikes', $rule) && (!is_int($rule['strikes'])
                    || $rule['strikes'] < self::MIN_STRIKES || $rule['strikes'] > self::MAX_STRIKES)
            ) {
                $errors[] = "{$where}.strikes must be a whole number from " . self::MIN_STRIKES . ' to ' . self::MAX_STRIKES;
            }
            $warnings = $rule['warnings'] ?? [];
            if (!is_array($warnings) || !array_is_list($warnings) || count($warnings) > self::MAX_STRIKES) {
                $errors[] = "{$where}.warnings must be a list of at most " . self::MAX_STRIKES . ' texts';
            } else {
                foreach ($warnings as $j => $warning) {
                    if (!$text($warning)) {
                        $errors[] = "{$where}.warnings[{$j}] must be text";
                    }
                }
            }
            $reset = $rule['reset'] ?? [];
            if (!is_array($reset) || ($reset !== [] && array_is_list($reset))) {
                $errors[] = "{$where}.reset must be an object";
                continue;
            }
            if (isset($reset['show']) && !in_array($reset['show'], self::RESET_SHOWS, true)) {
                $errors[] = "{$where}.reset.show must be fade or cutscene";
            }
            if (isset($reset['landing']) && (!self::is_id($reset['landing']) || !isset($spawnids[$reset['landing']]))) {
                $errors[] = "{$where}.reset.landing must be a start point of the room";
            }
            if (
                isset($reset['cutscene']) && (!is_string($reset['cutscene'])
                    || !preg_match(self::CUTSCENE_PATTERN, $reset['cutscene']))
            ) {
                $errors[] = "{$where}.reset.cutscene is not a cut scene name";
            } else if (
                isset($reset['cutscene']) && !in_array($reset['cutscene'], cutscene_script::BUILTINS, true)
                    && !in_array($reset['cutscene'], cutscene_script::ids_of($scene['cutscenes'] ?? []), true)
            ) {
                $errors[] = "{$where}.reset.cutscene names no cut scene of the activity";
            }
            // The room's camera set the cut scene films with (cutscene_<set>_grab ...), else its unprefixed cameras.
            if (
                isset($reset['cameras']) && (!is_string($reset['cameras'])
                    || !preg_match(self::CAMERA_SET_PATTERN, $reset['cameras']))
            ) {
                $errors[] = "{$where}.reset.cameras is not a camera set name";
            }
            if (($reset['show'] ?? 'fade') === 'cutscene' && !isset($reset['cutscene'])) {
                $errors[] = "{$where}.reset.cutscene names the cut scene to show";
            }
            if (isset($reset['line']) && !$text($reset['line'], true)) {
                $errors[] = "{$where}.reset.line must be text";
            }
        }
    }

    /**
     * Check a house rule's until, enforcers and roles lists.
     *
     * @param array $rule the house rule
     * @param string $where path for messages
     * @param array $characterids the scene's character ids => true
     * @param string[] $errors collected errors
     * @param array $items the room's item ids => true (an until may be holding one)
     */
    private static function check_houserule_lists(
        array $rule,
        string $where,
        array $characterids,
        array &$errors,
        array $items = []
    ): void {
        $until = $rule['until'] ?? [];
        if (!is_array($until) || !array_is_list($until)) {
            $errors[] = "{$where}.until must be a list";
            $until = [];
        }
        foreach ($until as $j => $condition) {
            $ok = is_array($condition) && count($condition) === 1 && (
                (isset($condition['ending']) && self::is_id($condition['ending']))
                || (isset($condition['object']) && self::is_id($condition['object']))
                || (isset($condition['objective']) && self::is_id($condition['objective']))
                // A course activity the student has completed (its course module id; bound to this course at launch).
                || (isset($condition['activity']) && is_int($condition['activity']) && $condition['activity'] > 0)
                || (isset($condition['cleared']) && is_string($condition['cleared'])
                    && preg_match(self::ROLE_SPOT_PATTERN, $condition['cleared']))
                // An item the student holds (DESIGN-carry-and-show §2), one of the room's.
                || (isset($condition['has']) && is_string($condition['has']) && isset($items[$condition['has']])));
            if (!$ok) {
                $errors[] = "{$where}.until[{$j}] must be {ending}, {object}, {objective}, {activity}, {cleared} or {has} "
                    . 'an item of the room';
            }
        }
        $enforcers = $rule['enforcers'] ?? [];
        if (!is_array($enforcers) || !array_is_list($enforcers)) {
            $errors[] = "{$where}.enforcers must be a list";
        } else {
            foreach ($enforcers as $j => $id) {
                if (!is_string($id) || !isset($characterids[$id])) {
                    $errors[] = "{$where}.enforcers[{$j}] must be a character of the room";
                }
            }
        }
        $roles = $rule['roles'] ?? [];
        if (!is_array($roles) || !array_is_list($roles)) {
            $errors[] = "{$where}.roles must be a list";
        } else {
            foreach ($roles as $j => $spot) {
                if (!is_string($spot) || !preg_match(self::ROLE_SPOT_PATTERN, $spot)) {
                    $errors[] = "{$where}.roles[{$j}] must be a role-play spot";
                }
            }
        }
    }

    /**
     * Check a scene's characters (scripted people): id, name, look (a costume id or an avatar design), place (a
     * position and yaw, or a spot of the room by name), routine, a dialogue (lines by id: text, optional gesture,
     * up to MAX_REPLIES replies each leading to another line or an ending), persona and goal (for a later AI
     * conversation; stored, unused by the scripted dialogue).
     *
     * @param mixed $characters the scene's characters
     * @param callable $checkid checks an id is valid and unique in the scene
     * @param string[] $errors errors, appended to
     * @param array $context the conditions' context for a dialogue's starts and replies (conditions::check(): the clock's
     *     times, the room's items)
     */
    private static function validate_characters($characters, callable $checkid, array &$errors, array $context = []): void {
        // Any number: more than MAX_CHARACTERS is a warning in the room editor, not a refusal (owner's rule on limits).
        if (!is_array($characters) || !array_is_list($characters)) {
            $errors[] = 'characters must be a list';
            return;
        }
        $text = fn($v) => is_string($v) && \core_text::strlen($v) <= self::MAX_LINE_TEXT;
        $patrols = 0;
        foreach ($characters as $i => $c) {
            $where = "characters[{$i}]";
            if (!is_array($c)) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            $checkid($c['id'] ?? null, $where);
            if (!is_string($c['name'] ?? null) || trim($c['name']) === '') {
                $errors[] = "{$where}.name must be text";
            }
            $look = $c['look'] ?? [];
            $badcostume = isset($look['costume']) && !preg_match(self::COSTUME_PATTERN, (string)$look['costume']);
            if (!is_array($look) || $badcostume || (isset($look['avatar']) && !is_array($look['avatar']))) {
                $errors[] = "{$where}.look must be {costume} or {avatar}";
            }
            $place = $c['place'] ?? null;
            if (!is_array($place)) {
                $errors[] = "{$where}.place must have a position";
                continue;
            }
            $placed = self::check_vector($place['position'] ?? null, "{$where}.place.position", $errors);
            if ($placed && array_key_exists('yaw', $place) && !self::is_number($place['yaw'])) {
                $errors[] = "{$where}.place.yaw must be a finite number";
            }
            if (isset($place['spot']) && !preg_match('/^(roleplay|seat):[a-z0-9_]{1,60}(:[ab])?$/', (string)$place['spot'])) {
                $errors[] = "{$where}.place.spot must name a role-play side or a seat of the room";
            }
            $routine = $c['routine']['kind'] ?? 'stand';
            if (!in_array($routine, self::ROUTINES, true)) {
                $errors[] = "{$where}.routine.kind must be one of " . implode(', ', self::ROUTINES);
            }
            if ($routine === 'patrol') {
                // Walking between 2-6 points of the room, pausing at each (characters.js); at most MAX_PATROLS a room.
                $patrols++;
                $points = $c['routine']['points'] ?? null;
                $ok = is_array($points) && array_is_list($points) && count($points) >= 2
                    && count($points) <= self::MAX_PATROL_POINTS;
                foreach ($ok ? $points : [] as $point) {
                    $ok = $ok && is_array($point) && array_is_list($point) && count($point) === 3
                        && !array_filter($point, fn($v) => !self::is_number($v) || abs($v) > 1000);
                }
                if (!$ok) {
                    $errors[] = "{$where}.routine.points must be 2 to " . self::MAX_PATROL_POINTS . ' points [x, y, z]';
                }
                $pause = $c['routine']['pause'] ?? 6;
                if (!self::is_number($pause) || $pause < 0 || $pause > 120) {
                    $errors[] = "{$where}.routine.pause must be 0 to 120 seconds";
                }
                if ($patrols === self::MAX_PATROLS + 1) {
                    $errors[] = 'at most ' . self::MAX_PATROLS . ' characters of a room may walk between points';
                }
            }
            foreach (['persona', 'goal'] as $key) {
                if (array_key_exists($key, $c) && !$text($c[$key])) {
                    $errors[] = "{$where}.{$key} must be text of at most " . self::MAX_LINE_TEXT . ' characters';
                }
            }
            $dialogue = $c['dialogue'] ?? null;
            $lines = is_array($dialogue) ? ($dialogue['lines'] ?? null) : null;
            $start = is_array($dialogue) ? ($dialogue['start'] ?? null) : null;
            if (
                !is_array($lines) || !$lines || array_is_list($lines) || count($lines) > self::MAX_LINES
                    || (!is_string($start) && !is_array($start)) || (is_string($start) && !isset($lines[$start]))
            ) {
                $errors[] = "{$where}.dialogue must have lines (at most " . self::MAX_LINES . ') and a start line';
                continue;
            }
            if (is_array($start)) {
                // Starts by condition (DESIGN-airport-round §5): [{when, line}, ..., {line}], the first that holds.
                $starts = conditions::check_choices($start, "{$where}.dialogue.start", $errors, $context);
                foreach ($starts as $s => $entry) {
                    $unknown = array_diff(array_keys($entry), ['when', 'line']);
                    if (!is_string($entry['line'] ?? null) || !isset($lines[$entry['line']]) || $unknown) {
                        $errors[] = "{$where}.dialogue.start[{$s}] must be {when, line} naming a line of the dialogue";
                    }
                }
            }
            foreach ($lines as $lineid => $line) {
                $at = "{$where}.dialogue.lines.{$lineid}";
                if (!self::is_id((string)$lineid) || !is_array($line) || !$text($line['text'] ?? null)) {
                    $errors[] = "{$at} must have an id and text";
                    continue;
                }
                if (isset($line['gesture']) && !in_array($line['gesture'], self::GESTURES, true)) {
                    $errors[] = "{$at}.gesture must be one of " . implode(', ', self::GESTURES);
                }
                $replies = $line['replies'] ?? [];
                if (!is_array($replies) || !array_is_list($replies) || count($replies) > self::MAX_REPLIES) {
                    $errors[] = "{$at}.replies must be a list of at most " . self::MAX_REPLIES;
                    continue;
                }
                foreach ($replies as $r => $reply) {
                    $next = $reply['next'] ?? null;
                    $end = $reply['end'] ?? null;
                    $leads = ((is_string($next) && isset($lines[$next])) xor (is_string($end) && self::is_id($end)));
                    if (!is_array($reply) || !$text($reply['text'] ?? null) || !$leads) {
                        $errors[] = "{$at}.replies[{$r}] must have text and lead to a line or an ending";
                        continue;
                    }
                    // Offered only while a condition holds, or while an item to show is held (DESIGN-carry-and-show §2).
                    if (array_key_exists('when', $reply)) {
                        conditions::check($reply['when'], "{$at}.replies[{$r}].when", $errors, $context);
                    }
                    if (array_key_exists('show', $reply)) {
                        $roomitems = $context['items'] ?? [];
                        if (!is_string($reply['show']) || !isset($roomitems[$reply['show']])) {
                            $errors[] = "{$at}.replies[{$r}].show must name an item of the room";
                        }
                    }
                }
            }
            // An ending the server checks the ways to (DESIGN-carry-and-show §3): not too many ways to keep apart.
            $paths = \mod_vrroom\local\graph\evaluator::dialogue_paths($dialogue);
            if ($paths !== null && $paths['overflow']) {
                $errors[] = "{$where}.dialogue has more than " . \mod_vrroom\local\graph\evaluator::MAX_PATHS
                    . ' different ways (by their conditions) to one line or ending';
            }
        }
    }

    /**
     * Validate every room of an activity together.
     *
     * Each room must be valid on its own; room ids must be unique; every spawn, zone, prop and
     * interactable id must be unique across all rooms (objectives name them without a room); and
     * every portal must lead to a start point of a room of the set.
     *
     * @param array $scenes Decoded scene documents in room order.
     * @return string[] Errors; [] means valid.
     */
    public static function validate_set(array $scenes): array {
        // As many rooms as the maker wants (no limits beyond safety and format), at least one.
        if (!array_is_list($scenes) || count($scenes) < 1) {
            return ['an activity needs at least 1 room'];
        }

        $errors = [];
        $sceneids = [];
        $spawnsbyscene = [];
        $owners = [];
        foreach ($scenes as $i => $scene) {
            if (!is_array($scene)) {
                $errors[] = "scenes[{$i}]: must be an object";
                continue;
            }
            foreach (self::validate($scene) as $error) {
                $errors[] = "scenes[{$i}]: {$error}";
            }
            $sceneid = $scene['id'] ?? null;
            if (self::is_id($sceneid)) {
                if (isset($sceneids[$sceneid])) {
                    $errors[] = "room id \"{$sceneid}\" is used twice";
                } else {
                    $sceneids[$sceneid] = $i;
                    $spawnsbyscene[$sceneid] = [];
                }
            }
            foreach (['spawn', 'zones', 'props', 'interactables'] as $list) {
                if (!isset($scene[$list]) || !is_array($scene[$list])) {
                    continue;
                }
                $local = [];
                foreach ($scene[$list] as $object) {
                    if (!is_array($object) || !self::is_id($object['id'] ?? null)) {
                        continue;
                    }
                    $id = $object['id'];
                    if ($list === 'spawn' && self::is_id($sceneid) && $sceneids[$sceneid] === $i) {
                        $spawnsbyscene[$sceneid][$id] = true;
                    }
                    if (isset($local[$id])) {
                        // A duplicate inside one room is reported by validate().
                        continue;
                    }
                    $local[$id] = true;
                    $owners[$id][$i] = true;
                }
            }
        }

        foreach ($owners as $id => $rooms) {
            if (count($rooms) > 1) {
                $errors[] = "id \"{$id}\" is used in more than one room";
            }
        }

        foreach ($scenes as $i => $scene) {
            if (!is_array($scene) || !isset($scene['interactables']) || !is_array($scene['interactables'])) {
                continue;
            }
            foreach ($scene['interactables'] as $j => $item) {
                if (!is_array($item) || ($item['kind'] ?? null) !== 'portal') {
                    continue;
                }
                $target = $item['target'] ?? null;
                $targetscene = is_array($target) ? ($target['scene'] ?? null) : null;
                $targetspawn = is_array($target) ? ($target['spawn'] ?? null) : null;
                if (
                    !is_string($targetscene) || !is_string($targetspawn)
                        || !isset($spawnsbyscene[$targetscene][$targetspawn])
                ) {
                    $errors[] = "scenes[{$i}].interactables[{$j}].target does not name a start point of a room of " .
                        "this activity";
                }
            }
        }

        return $errors;
    }

    /**
     * The walkable area of a room: what the viewer keeps the student inside.
     *
     * This mirrors runtime/builtin/amd/src/environment.js: the stored bounds when there are any, else
     * for a preset the size of its procedural shape (a courtyard's radius less 1 m, a hall's width and
     * length). A room model uploaded without bounds is measured by the viewer only, so it has none here.
     * A 360° photo room has nowhere to walk: its area is the zero box at the centre.
     *
     * @param mixed $environment The scene's environment block.
     * @return array|null ['min' => [x, y, z], 'max' => [x, y, z]] as floats, or null when not known.
     */
    public static function walkable_bounds($environment): ?array {
        if (!is_array($environment)) {
            return null;
        }
        if (self::is_panorama($environment)) {
            return ['min' => [0.0, 0.0, 0.0], 'max' => [0.0, 0.0, 0.0]];
        }
        // An installed pack room's own current area, not the copy the scene stored when the room was chosen.
        $bounds = environment_registry::current_bounds($environment) ?? ($environment['bounds'] ?? null);
        if (is_array($bounds)) {
            $errors = [];
            if (
                self::check_vector($bounds['min'] ?? null, 'min', $errors)
                    && self::check_vector($bounds['max'] ?? null, 'max', $errors)
            ) {
                return [
                    'min' => array_map('floatval', $bounds['min']),
                    'max' => array_map('floatval', $bounds['max']),
                ];
            }
            return null;
        }
        if (($environment['type'] ?? null) !== 'preset') {
            return null;
        }
        $shape = is_array($environment['shape'] ?? null) ? $environment['shape'] : [];
        $number = fn(string $key, float $default): float => self::is_number($shape[$key] ?? null) ? (float)$shape[$key] : $default;
        if (($shape['kind'] ?? null) === 'courtyard') {
            $r = $number('radius', 14.0) - 1;
            return ['min' => [-$r, 0.0, -$r], 'max' => [$r, 0.0, $r]];
        }
        $hw = $number('width', 12.0) / 2;
        $hl = $number('length', 30.0) / 2;
        return ['min' => [-$hw, 0.0, -$hl], 'max' => [$hw, 0.0, $hl]];
    }

    /**
     * Whether a position lies inside a walkable area (x and z only, edges included).
     *
     * @param mixed $position [x, y, z].
     * @param array $bounds Walkable area from walkable_bounds().
     * @return bool False also when the position is not 3 finite numbers.
     */
    public static function inside_bounds($position, array $bounds): bool {
        $errors = [];
        if (!self::check_vector($position, 'position', $errors)) {
            return false;
        }
        $epsilon = 1e-6;
        return $position[0] >= $bounds['min'][0] - $epsilon && $position[0] <= $bounds['max'][0] + $epsilon
            && $position[2] >= $bounds['min'][2] - $epsilon && $position[2] <= $bounds['max'][2] + $epsilon;
    }

    /**
     * Validate the environment block.
     *
     * @param mixed $environment The environment value.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_environment($environment, array &$errors): void {
        if (!is_array($environment)) {
            $errors[] = 'environment is missing';
            return;
        }
        $type = $environment['type'] ?? null;
        if ($type === 'preset') {
            if (!is_string($environment['preset'] ?? null) || presets::get($environment['preset']) === null) {
                $errors[] = 'environment.preset is not a known preset';
            }
            $shape = $environment['shape'] ?? null;
            if (!is_array($shape) || !in_array($shape['kind'] ?? null, self::SHAPE_KINDS, true)) {
                $errors[] = 'environment.shape.kind must be one of ' . implode(', ', self::SHAPE_KINDS);
            }
        } else if ($type === 'model') {
            self::check_file($environment['file'] ?? null, ['environment', 'assets'], 'environment.file', $errors);
        } else if ($type === 'pack') {
            // Shape only: whether the pack is installed is never checked here, so an activity restored
            // onto a site without the pack stays loadable and editable (it falls back to a plain hall).
            $pack = $environment['pack'] ?? null;
            if (!is_string($pack) || !\core_component::is_valid_plugin_name(environment_registry::PLUGINTYPE, $pack)) {
                $errors[] = 'environment.pack must be a room pack name';
            }
            $room = $environment['room'] ?? null;
            if (!is_string($room) || preg_match(environment_registry::ROOM_PATTERN, $room) !== 1) {
                $errors[] = 'environment.room must be a room id';
            }
            if (!array_key_exists('bounds', $environment)) {
                $errors[] = 'environment.bounds is required for a room from a room pack';
            }
            if (array_key_exists('file', $environment)) {
                $errors[] = 'environment.file is not allowed for a room from a room pack';
            }
        } else if ($type === 'panorama') {
            self::check_file($environment['file'] ?? null, ['environment', 'assets'], 'environment.file', $errors);
            if (
                array_key_exists('northoffset', $environment)
                    && (!self::is_number($environment['northoffset']) || abs($environment['northoffset']) > 180)
            ) {
                $errors[] = 'environment.northoffset must be a number from -180 to 180';
            }
            foreach (self::PANORAMA_FORBIDDEN_KEYS as $key) {
                if (array_key_exists($key, $environment)) {
                    $errors[] = "environment.{$key} is not allowed for a 360° photo room (it has no floor, walls or lights)";
                }
            }
            if (array_key_exists('sky', $environment) && !self::is_colour($environment['sky'])) {
                $errors[] = 'environment.sky must be a #rrggbb colour';
            }
            // Bounds, lights and shape were reported above, so the shared checks below are skipped.
            return;
        } else {
            $errors[] = 'environment.type must be "preset", "model", "pack" or "panorama"';
        }
        if (array_key_exists('sky', $environment) && !self::is_colour($environment['sky'])) {
            $errors[] = 'environment.sky must be a #rrggbb colour';
        }
        if (array_key_exists('bounds', $environment)) {
            $bounds = $environment['bounds'];
            if (!is_array($bounds)) {
                $errors[] = 'environment.bounds must be an object';
            } else {
                $okmin = self::check_vector($bounds['min'] ?? null, 'environment.bounds.min', $errors);
                $okmax = self::check_vector($bounds['max'] ?? null, 'environment.bounds.max', $errors);
                if ($okmin && $okmax && ($bounds['min'][0] > $bounds['max'][0] || $bounds['min'][2] > $bounds['max'][2])) {
                    $errors[] = 'environment.bounds.min must not exceed environment.bounds.max';
                }
            }
        }
        if (array_key_exists('lights', $environment)) {
            if (!is_array($environment['lights']) || !array_is_list($environment['lights'])) {
                $errors[] = 'environment.lights must be a list';
            } else {
                foreach ($environment['lights'] as $i => $light) {
                    if (!is_array($light) || !in_array($light['type'] ?? null, ['ambient', 'directional', 'hemisphere'], true)) {
                        $errors[] = "environment.lights[{$i}].type must be ambient, directional or hemisphere";
                        continue;
                    }
                    if (array_key_exists('position', $light)) {
                        self::check_vector($light['position'], "environment.lights[{$i}].position", $errors);
                    }
                    if (array_key_exists('intensity', $light) && !self::is_number($light['intensity'])) {
                        $errors[] = "environment.lights[{$i}].intensity must be a finite number";
                    }
                }
            }
        }
    }

    /**
     * Whether an environment block is a 360° photo (panorama) environment.
     *
     * @param mixed $environment The environment value.
     * @return bool
     */
    public static function is_panorama($environment): bool {
        return is_array($environment) && ($environment['type'] ?? null) === 'panorama';
    }

    /**
     * Check an item's placement by direction (360° photo rooms).
     *
     * @param mixed $placement The placement value: {yaw, pitch, distance?}.
     * @param string $where Path for messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_placement($placement, string $where, array &$errors): void {
        if (!is_array($placement) || ($placement !== [] && array_is_list($placement))) {
            $errors[] = "{$where} must be an object";
            return;
        }
        $yaw = $placement['yaw'] ?? null;
        if (!self::is_number($yaw) || abs($yaw) > self::PLACEMENT_MAX_YAW) {
            $errors[] = "{$where}.yaw must be a number from -180 to 180";
        }
        $pitch = $placement['pitch'] ?? null;
        if (!self::is_number($pitch) || abs($pitch) > self::PLACEMENT_MAX_PITCH) {
            $errors[] = "{$where}.pitch must be a number from -85 to 85";
        }
        if (array_key_exists('distance', $placement)) {
            $distance = $placement['distance'];
            if (
                !self::is_number($distance) || $distance < self::PLACEMENT_MIN_DISTANCE
                    || $distance > self::PLACEMENT_MAX_DISTANCE
            ) {
                $errors[] = "{$where}.distance must be a number from 0.5 to 40";
            }
        }
    }

    /**
     * Validate hotspot content.
     *
     * @param mixed $content The content value.
     * @param string $where Path for messages.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_content($content, string $where, array &$errors): void {
        if ($content === null) {
            return;
        }
        if (!is_array($content)) {
            $errors[] = "{$where} must be an object";
            return;
        }
        foreach (['title', 'text'] as $key) {
            if (array_key_exists($key, $content) && !is_string($content[$key])) {
                $errors[] = "{$where}.{$key} must be a string";
            }
        }
        if (array_key_exists('textformat', $content) && !is_string($content['textformat'])) {
            $errors[] = "{$where}.textformat must be a string";
        }
        if (array_key_exists('question', $content) && $content['question'] !== null) {
            if (!is_int($content['question']) || $content['question'] < 1) {
                $errors[] = "{$where}.question must be null or an integer of at least 1";
            }
        }
        if (array_key_exists('media', $content)) {
            if (!is_array($content['media']) || !array_is_list($content['media'])) {
                $errors[] = "{$where}.media must be a list";
            } else {
                foreach ($content['media'] as $i => $file) {
                    self::check_file($file, ['media', 'assets'], "{$where}.media[{$i}]", $errors);
                }
            }
        }
    }

    /**
     * Check a file reference.
     *
     * @param mixed $file The file reference.
     * @param string[] $areas File areas allowed here.
     * @param string $where Path for messages.
     * @param string[] $errors Errors, appended to.
     * @return bool True when valid.
     */
    private static function check_file($file, array $areas, string $where, array &$errors): bool {
        if (!is_array($file)) {
            $errors[] = "{$where} must be a file reference";
            return false;
        }
        $ok = true;
        if (!in_array($file['area'] ?? null, $areas, true)) {
            $errors[] = "{$where}.area must be one of " . implode(', ', $areas);
            $ok = false;
        }
        if (!is_int($file['itemid'] ?? null) || $file['itemid'] < 0) {
            $errors[] = "{$where}.itemid must be an integer of at least 0";
            $ok = false;
        }
        $path = $file['filepath'] ?? null;
        if (!is_string($path) || !str_starts_with($path, '/') || !str_ends_with($path, '/') || str_contains($path, '..')) {
            $errors[] = "{$where}.filepath must start and end with /";
            $ok = false;
        }
        $name = $file['filename'] ?? null;
        if (!is_string($name) || $name === '' || $name === '.' || str_contains($name, '/')) {
            $errors[] = "{$where}.filename is missing or invalid";
            $ok = false;
        }
        return $ok;
    }

    /**
     * Check a 3-component vector of finite numbers.
     *
     * @param mixed $vector The value.
     * @param string $where Path for messages.
     * @param string[] $errors Errors, appended to.
     * @return bool True when valid.
     */
    private static function check_vector($vector, string $where, array &$errors): bool {
        if (!is_array($vector) || !array_is_list($vector) || count($vector) !== 3) {
            $errors[] = "{$where} must be 3 finite numbers";
            return false;
        }
        foreach ($vector as $component) {
            if (!self::is_number($component)) {
                $errors[] = "{$where} must be 3 finite numbers";
                return false;
            }
        }
        return true;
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

    /**
     * Whether a value is a valid scene id.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_id($value): bool {
        return is_string($value) && preg_match(self::ID_PATTERN, $value) === 1;
    }

    /**
     * Whether a value is a #rrggbb colour.
     *
     * @param mixed $value The value.
     * @return bool
     */
    private static function is_colour($value): bool {
        return is_string($value) && preg_match('/^#[0-9a-fA-F]{6}$/', $value) === 1;
    }
}
