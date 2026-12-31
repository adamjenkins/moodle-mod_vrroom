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

use mod_vrroom\local\graph\graph_validator;

/**
 * Validates vrroom-scene/1 documents.
 *
 * Errors are lang strings (mod_vrroom scenecheck_*) that describe a template bug, not a teacher mistake. The room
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

    /** @var int Longest title of a conversation's ending, for the student. */
    public const MAX_ENDING_TITLE = 120;
    /** @var string[] How a line may come through wrong the first time (a line's "glitch"). */
    public const GLITCHES = ['garbled', 'fast', 'language', 'static'];

    /** @var string[] The ways on from a line that asks one of the activity's questions (asks: its slot), in their order. */
    public const ASKS = ['right', 'wrong'];
    /** @var string The language code of a glitch's words. */
    public const GLITCH_LANG_PATTERN = '/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/D';
    /** @var string[] Gestures a line may play (the avatar's named set). */
    public const GESTURES = actions::GESTURES;
    /** @var string A costume id of the avatar wardrobe. */
    public const COSTUME_PATTERN = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** @var int Most creatures (cats) in one room: they and the patrols (MAX_PATROLS) share the live room's 12 actors
     * (codec.js MAX_ACTORS; viewer.js drops any past the 12th). */
    public const MAX_CREATURES = 6;

    /** @var int Most further perches of a parrot the scene places. */
    public const MAX_CREATURE_PERCHES = 4;

    /** @var int Most words a parrot has, and MAX_CREATURE_WORD the most letters of one. */
    public const MAX_CREATURE_WORDS = 3;

    /** @var int Most letters of a parrot's word. */
    public const MAX_CREATURE_WORD = 40;
    /** @var string[] Routines of a character. */
    public const ROUTINES = ['stand', 'sit', 'patrol', 'companion'];
    /** @var int Most points a patrolling character walks between. */
    public const MAX_PATROL_POINTS = 6;
    /** @var float[] The smallest and the largest a character may be (look.size), times a grown-up or their figure. The viewer's
     * personsize.js and the editor know them too. */
    public const PERSON_SIZES = [0.5, 1.25];
    /** @var int Most patrolling characters in a room: they and the creatures (MAX_CREATURES) share the live room's 12 actors
     * (codec.js MAX_ACTORS; viewer.js drops any past the 12th). */
    public const MAX_PATROLS = 6;
    /** @var string[] What a walker does at a point of the round (vrroomruntime_builtin/roundmoves ROUND_ACTS: the same ids). */
    public const ROUND_ACTS = ['look', 'reach', 'wipe', 'work', 'bend', 'stretch'];
    /** @var string[] The gestures a walker may make at a point: those that are made at nothing and nobody. */
    public const ROUND_GESTURES = ['wave', 'nod', 'shake', 'shrug', 'beckon'];
    /** @var int Longest pause at a point, in seconds. */
    public const MAX_PAUSE = 120;
    /** @var int Longest line said in passing, in characters. */
    public const MAX_PASSING = 200;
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
    public const KINDS = ['hotspot', 'model', 'image', 'text', 'portal', 'grabbable', 'media', 'exhibit', 'orb', 'paint',
        'canvas'];

    /** @var int The most characters in a group talk orb's label. */
    public const MAX_ORB_LABEL = 40;

    /** @var string[] The tools of an exhibit a teacher can offer or not (slice 2; cutaway, x-ray, explode come later). */
    public const EXHIBIT_TOOLS = ['parts', 'layers', 'time', 'cut', 'xray', 'explode', 'readouts', 'inside'];

    /** @var int Most goals a placed exhibit has. */
    public const MAX_GOALS = 12;

    /** @var int Most things one goal asks for. */
    public const MAX_GOAL_WHEN = 6;

    /** @var int Most other ways to reach a goal. */
    public const MAX_GOAL_OR = 4;

    /** @var int Longest hint of a goal, in characters. */
    public const MAX_GOAL_HINT = 500;

    /** @var int Longest a goal must stay so to count (s). */
    public const MAX_GOAL_HOLD = 10;

    /** @var int Most things one exhibit sets going (drives). */
    public const MAX_DRIVES = 4;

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

    /** @var int Most people a thing too heavy for one may need (physics.needs, from 2). */
    public const MAX_NEEDS = 4;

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
    /** @var string[] What a room's guides speak of: the whole activity (as without it), or their own room only. */
    public const GUIDES = ['activity', 'room'];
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
    public const PANORAMA_FORBIDDEN_KEYS = ['bounds', 'lights', 'shape', 'disc'];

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
            $errors[] = get_string('scenecheck_roleplaces_list_places_none', 'mod_vrroom');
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
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($place['id'] ?? null, $where);
            $pair = $place['pair'] ?? null;
            $side = $place['side'] ?? null;
            if (
                !is_string($pair) || preg_match(environment_registry::ROLEPLAY_NAME_PATTERN, $pair) !== 1
                    || !in_array($side, ['a', 'b'], true) || isset($sides[$pair][$side])
            ) {
                $errors[] = get_string('scenecheck_pair_name_lower_case', 'mod_vrroom', $where);
                continue;
            }
            $sides[$pair][$side] = true;
            if (self::check_vector($place['position'] ?? null, "{$where}.position", $errors) && $box) {
                foreach ([0, 2] as $axis) {
                    $v = $place['position'][$axis];
                    if ($v < $bounds['min'][$axis] - 0.01 || $v > $bounds['max'][$axis] + 0.01) {
                        $errors[] = get_string('scenecheck_position_outside_bounds', 'mod_vrroom', $where);
                        break;
                    }
                }
            }
            if (array_key_exists('yaw', $place) && !self::is_number($place['yaw'])) {
                $errors[] = get_string('scenecheck_yaw_finite_number', 'mod_vrroom', $where);
            }
            foreach (['name', 'prompt'] as $key) {
                $text = $place[$key] ?? '';
                if (!is_string($text)) {
                    $errors[] = get_string('scenecheck_key_text', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
                }
            }
            if (array_key_exists('staff', $place) && !is_bool($place['staff'])) {
                $errors[] = get_string('scenecheck_staff_true_false', 'mod_vrroom', $where);
            }
        }
        foreach ($sides as $pair => $have) {
            if (count($have) !== 2) {
                $errors[] = get_string('scenecheck_roleplaces_pair_both_places', 'mod_vrroom', $pair);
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
            $errors[] = get_string('scenecheck_schema', 'mod_vrroom', self::SCHEMA);
        }
        if (!self::is_id($scene['id'] ?? null)) {
            $errors[] = get_string('scenecheck_id_missing_invalid', 'mod_vrroom');
        } else if (strlen($scene['id']) > self::MAX_SCENE_ID_LENGTH) {
            $errors[] = get_string('scenecheck_id_most_characters', 'mod_vrroom', self::MAX_SCENE_ID_LENGTH);
        }
        if (!isset($scene['name']) || !is_string($scene['name']) || trim($scene['name']) === '') {
            $errors[] = get_string('scenecheck_name_missing', 'mod_vrroom');
        }
        if (array_key_exists('xr', $scene)) {
            $xr = $scene['xr'];
            if (!is_array($xr) || ($xr !== [] && array_is_list($xr))) {
                $errors[] = get_string('scenecheck_xr_object', 'mod_vrroom');
            } else if (
                array_key_exists('arscale', $xr) && $xr['arscale'] !== null
                    && (!self::is_number($xr['arscale']) || $xr['arscale'] < 0.01 || $xr['arscale'] > 1)
            ) {
                $errors[] = get_string('scenecheck_xr_arscale_null_number', 'mod_vrroom');
            }
        }

        self::validate_environment($scene['environment'] ?? null, $errors);
        $panorama = self::is_panorama($scene['environment'] ?? null);

        $seen = [];
        $checkid = function ($id, string $where) use (&$seen, &$errors): void {
            if (!self::is_id($id)) {
                $errors[] = get_string('scenecheck_item_id_missing_invalid', 'mod_vrroom', $where);
                return;
            }
            if (isset($seen[$id])) {
                $errors[] = get_string('scenecheck_id_unique', 'mod_vrroom', (object)['where' => $where, 'id' => $id]);
                return;
            }
            $seen[$id] = true;
        };

        // Spawn points.
        $spawns = $scene['spawn'] ?? null;
        if (!is_array($spawns) || !array_is_list($spawns) || count($spawns) < 1) {
            $errors[] = get_string('scenecheck_spawn_list_least_one', 'mod_vrroom');
            $spawns = [];
        }
        foreach ($spawns as $i => $spawn) {
            $where = "spawn[{$i}]";
            if (!is_array($spawn)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($spawn['id'] ?? null, $where);
            if (isset($spawn['name']) && !is_string($spawn['name'])) {
                $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $where);
            }
            self::check_vector($spawn['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('yaw', $spawn) && !self::is_number($spawn['yaw'])) {
                $errors[] = get_string('scenecheck_yaw_finite_number', 'mod_vrroom', $where);
            }
        }

        self::validate_roleplaces($scene, $panorama, $checkid, $errors);

        // Zones.
        $zones = $scene['zones'] ?? [];
        if (!is_array($zones) || !array_is_list($zones)) {
            $errors[] = get_string('scenecheck_zones_list', 'mod_vrroom');
            $zones = [];
        }
        $zoneids = [];
        foreach ($zones as $i => $zone) {
            $where = "zones[{$i}]";
            if (!is_array($zone)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($zone['id'] ?? null, $where);
            if (self::is_id($zone['id'] ?? null)) {
                $zoneids[$zone['id']] = true;
            }
            if (isset($zone['name']) && !is_string($zone['name'])) {
                $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $where);
            }
            self::check_vector($zone['center'] ?? null, "{$where}.center", $errors);
            if (self::check_vector($zone['size'] ?? null, "{$where}.size", $errors)) {
                foreach ($zone['size'] as $component) {
                    if ($component <= 0) {
                        $errors[] = get_string('scenecheck_size_components_greater_than', 'mod_vrroom', $where);
                        break;
                    }
                }
            }
        }

        // Whom the room's guides speak of: the whole activity, or this room only.
        if (array_key_exists('guides', $scene) && !in_array($scene['guides'], self::GUIDES, true)) {
            $errors[] = get_string('scenecheck_guides', 'mod_vrroom', implode(', ', self::GUIDES));
        }

        // Physical things (0.2.6): checked once every id of the scene is known (a plate opens items and props).
        $physical = [];
        if (array_key_exists('physics', $scene)) {
            $physics = $scene['physics'];
            if (!is_array($physics) || ($physics !== [] && array_is_list($physics))) {
                $errors[] = get_string('scenecheck_physics_object', 'mod_vrroom');
            } else if (array_key_exists('calm', $physics) && !is_bool($physics['calm'])) {
                $errors[] = get_string('scenecheck_physics_calm_true_false', 'mod_vrroom');
            }
        }

        // Props.
        $props = $scene['props'] ?? [];
        if (!is_array($props) || !array_is_list($props)) {
            $errors[] = get_string('scenecheck_props_list', 'mod_vrroom');
            $props = [];
        }
        foreach ($props as $i => $prop) {
            $where = "props[{$i}]";
            if (!is_array($prop)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($prop['id'] ?? null, $where);
            if (isset($prop['name']) && !is_string($prop['name'])) {
                $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $where);
            }
            if (!in_array($prop['shape'] ?? null, self::PROP_SHAPES, true)) {
                $errors[] = get_string(
                    'scenecheck_shape_one',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::PROP_SHAPES)]
                );
            }
            self::check_vector($prop['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('size', $prop)) {
                self::check_vector($prop['size'], "{$where}.size", $errors);
            }
            if (array_key_exists('rotation', $prop)) {
                self::check_vector($prop['rotation'], "{$where}.rotation", $errors);
            }
            if (array_key_exists('color', $prop) && !self::is_colour($prop['color'])) {
                $errors[] = get_string('scenecheck_color_rrggbb_colour', 'mod_vrroom', $where);
            }
            if (array_key_exists('physics', $prop)) {
                $physical[] = [$prop['physics'], "{$where}.physics", $prop['position'] ?? null];
            }
        }

        // Interactables.
        $items = $scene['interactables'] ?? [];
        if (!is_array($items) || !array_is_list($items)) {
            $errors[] = get_string('scenecheck_interactables_list', 'mod_vrroom');
            $items = [];
        }
        $itemids = [];
        foreach ($items as $item) {
            if (is_array($item) && self::is_id($item['id'] ?? null)) {
                $itemids[$item['id']] = true;
            }
        }
        // What can stand at a stop of a ride: a thing or a prop of the room.
        $gates = $itemids;
        foreach (is_array($props) ? $props : [] as $prop) {
            if (is_array($prop) && self::is_id($prop['id'] ?? null)) {
                $gates[$prop['id']] = true;
            }
        }
        foreach ($items as $i => $item) {
            $where = "interactables[{$i}]";
            if (!is_array($item)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($item['id'] ?? null, $where);
            $kind = $item['kind'] ?? null;
            if (!is_string($kind) || !in_array($kind, self::KINDS, true)) {
                $errors[] = get_string(
                    'scenecheck_kind_reserved_unknown_kind',
                    'mod_vrroom',
                    (object)['where' => $where, 'kind' => (is_string($kind) ? $kind : '')]
                );
                continue;
            }
            if (isset($item['name']) && !is_string($item['name'])) {
                $errors[] = get_string('scenecheck_name_string', 'mod_vrroom', $where);
            }
            self::check_vector($item['position'] ?? null, "{$where}.position", $errors);
            if (array_key_exists('placement', $item)) {
                if (!$panorama) {
                    $errors[] = get_string('scenecheck_placement_only_allowed_360', 'mod_vrroom', $where);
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
                    $errors[] = get_string(
                        'scenecheck_key_number_above_0',
                        'mod_vrroom',
                        (object)['where' => $where, 'key' => $key]
                    );
                }
            }
            if (array_key_exists('far', $item) && !is_bool($item['far'])) {
                $errors[] = get_string(
                    'scenecheck_key_true_false',
                    'mod_vrroom',
                    (object)['where' => $where, 'key' => 'far']
                );
            }
            if (array_key_exists('zone', $item) && $item['zone'] !== null) {
                if (!is_string($item['zone']) || !isset($zoneids[$item['zone']])) {
                    $errors[] = get_string('scenecheck_zone_does_name_zone', 'mod_vrroom', $where);
                }
            }
            if (array_key_exists('opens', $item) && $item['opens'] !== null) {
                if (!is_string($item['opens']) || !isset($itemids[$item['opens']]) || $item['opens'] === ($item['id'] ?? null)) {
                    $errors[] = get_string('scenecheck_opens_does_name_another', 'mod_vrroom', $where);
                }
            }
            if (array_key_exists('physics', $item)) {
                if (!in_array($kind, self::PHYSICAL_KINDS, true)) {
                    $errors[] = get_string(
                        'scenecheck_physics_only',
                        'mod_vrroom',
                        (object)['where' => $where, 'list' => implode(', ', self::PHYSICAL_KINDS)]
                    );
                } else {
                    $physical[] = [$item['physics'], "{$where}.physics", $item['position'] ?? null];
                }
            }
            if (array_key_exists('line', $item)) {
                if ($kind !== 'model' || $panorama || isset($item['physics'])) {
                    $errors[] = get_string('scenecheck_line_only', 'mod_vrroom', $where);
                } else {
                    room_lines::validate($item['line'], "{$where}.line", (string)($item['id'] ?? ''), $gates, $errors);
                }
            }
            room_actions::validate_item($item, $where, $panorama, $gates, $errors);
            room_tools::validate_item($item, $where, $panorama, $errors);
            switch ($kind) {
                case 'model':
                    // A room's static prop (the airport's unowned suitcase): drawn from the room's own file at the
                    // prop's size, instead of a file of the activity.
                    if (array_key_exists('prop', $item)) {
                        if (!is_string($item['prop']) || preg_match(room_looks::WORD_PATTERN, $item['prop']) !== 1) {
                            $errors[] = get_string('scenecheck_prop_name_room_prop', 'mod_vrroom', $where);
                        }
                        if (($item['file'] ?? null) !== null) {
                            $errors[] = get_string('scenecheck_prop_so_file', 'mod_vrroom', $where);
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
                        $errors[] = get_string('scenecheck_slot_name', 'mod_vrroom', $where);
                    }
                    $alt = $item['alt'] ?? null;
                    if ($alt !== null && !is_string($alt)) {
                        $errors[] = get_string('scenecheck_alt_text', 'mod_vrroom', $where);
                    }
                    break;
                case 'portal':
                    $target = $item['target'] ?? null;
                    if (
                        !is_array($target) || !self::is_id($target['scene'] ?? null)
                            || strlen($target['scene']) > self::MAX_SCENE_ID_LENGTH || !self::is_id($target['spawn'] ?? null)
                    ) {
                        $errors[] = get_string('scenecheck_target_name_room_start', 'mod_vrroom', $where);
                    }
                    // Its look: the room's own frame in place of ours, the colour of its light, a picture of the place beyond.
                    if (array_key_exists('frame', $item) && !is_bool($item['frame'])) {
                        $errors[] = get_string('scenecheck_portal_frame', 'mod_vrroom', $where);
                    }
                    if (array_key_exists('colour', $item) && !self::is_colour($item['colour'])) {
                        $errors[] = get_string('scenecheck_colour_rrggbb_colour', 'mod_vrroom', $where);
                    }
                    if (($item['file'] ?? null) !== null) {
                        self::check_file($item['file'], ['media', 'assets'], "{$where}.file", $errors);
                    }
                    break;
                case 'grabbable':
                    // A room's prop (the campsite's log): drawn from the room's own file, else as its shape.
                    if (
                        array_key_exists('prop', $item) && (!is_string($item['prop'])
                            || preg_match(room_looks::WORD_PATTERN, $item['prop']) !== 1)
                    ) {
                        $errors[] = get_string('scenecheck_prop_name_room_prop', 'mod_vrroom', $where);
                    }
                    if (array_key_exists('file', $item) && $item['file'] !== null) {
                        self::check_file($item['file'], ['models', 'assets'], "{$where}.file", $errors);
                    } else if (!in_array($item['shape'] ?? null, self::GRAB_SHAPES, true)) {
                        $errors[] = get_string(
                            'scenecheck_shape_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::GRAB_SHAPES)]
                        );
                    }
                    if (array_key_exists('size', $item) && self::check_vector($item['size'], "{$where}.size", $errors)) {
                        foreach ($item['size'] as $component) {
                            if ($component <= 0) {
                                $errors[] = get_string('scenecheck_size_components_greater_than', 'mod_vrroom', $where);
                                break;
                            }
                        }
                    }
                    if (array_key_exists('color', $item) && !self::is_colour($item['color'])) {
                        $errors[] = get_string('scenecheck_color_rrggbb_colour', 'mod_vrroom', $where);
                    }
                    break;
                case 'media':
                    if (!in_array($item['media'] ?? null, self::MEDIA_TYPES, true)) {
                        $errors[] = get_string(
                            'scenecheck_media_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::MEDIA_TYPES)]
                        );
                    }
                    self::check_file($item['file'] ?? null, ['media', 'assets'], "{$where}.file", $errors);
                    foreach (['loop', 'autoplay'] as $key) {
                        if (array_key_exists($key, $item) && !is_bool($item[$key])) {
                            $errors[] = get_string(
                                'scenecheck_key_true_false',
                                'mod_vrroom',
                                (object)['where' => $where, 'key' => $key]
                            );
                        }
                    }
                    break;
                case 'orb':
                    // A group talk orb: its label names the group ("Group A"); its colour marks its members.
                    $label = $item['label'] ?? null;
                    if (!is_string($label) || trim($label) === '' || \core_text::strlen($label) > self::MAX_ORB_LABEL) {
                        $errors[] = get_string(
                            'scenecheck_label_1_characters',
                            'mod_vrroom',
                            (object)['where' => $where, 'max' => self::MAX_ORB_LABEL]
                        );
                    }
                    if (array_key_exists('colour', $item) && !self::is_colour($item['colour'])) {
                        $errors[] = get_string('scenecheck_colour_rrggbb_colour', 'mod_vrroom', $where);
                    }
                    break;
                case 'paint':
                    if (array_key_exists('file', $item)) {
                        self::check_file($item['file'], ['media', 'assets'], "{$where}.file", $errors);
                    }
                    room_paint::check($item, $where, $errors);
                    break;
                case 'canvas':
                    // The picture to paint from.
                    if (($item['file'] ?? null) !== null) {
                        self::check_file($item['file'], ['media', 'assets'], "{$where}.file", $errors);
                    }
                    room_canvases::check($item, $where, $panorama, $errors);
                    break;
                case 'text':
                    if (!isset($item['text']) || !is_string($item['text'])) {
                        $errors[] = get_string('scenecheck_text_string', 'mod_vrroom', $where);
                    }
                    break;
                case 'hotspot':
                    self::validate_content($item['content'] ?? null, "{$where}.content", $errors);
                    break;
                case 'exhibit':
                    if ($panorama) {
                        $errors[] = get_string('scenecheck_exhibit_stands_room_360', 'mod_vrroom', $where);
                    }
                    self::validate_exhibit($item, $where, $errors);
                    break;
            }
        }

        room_paint::check_room($items, $errors);
        room_canvases::check_room($items, $errors);

        // The room clock (DESIGN-airport-round §2): the times conditions and screens of this room may name. Without a
        // clock no time may be named; with a broken one (reported here) the names are not checked.
        $times = [];
        if (array_key_exists('clock', $scene)) {
            conditions::check_clock($scene['clock'], $errors);
            $clock = conditions::clean_clock($scene['clock']);
            $times = $clock === null ? null : array_fill_keys(array_keys($clock['times']), true);
        }
        // Room labels (DESIGN-room-labels): names the room shows in the 3D view and its list view.
        if (array_key_exists('labels', $scene)) {
            room_labels::check($scene['labels'], $errors);
        }
        // Things a student carries and shows (DESIGN-carry-and-show §2): the items its conditions and replies may name.
        $items = [];
        if (array_key_exists('items', $scene)) {
            room_items::check($scene['items'], $errors);
            $items = array_fill_keys(array_column(room_items::of($scene), 'id'), true);
        }
        // What a pointing line may point at: the scene's zones, things and people, by id.
        $pointable = room_places::pointable($scene);
        if (array_key_exists('places', $scene)) {
            room_places::check($scene['places'], $pointable, $errors);
        }
        self::validate_characters(
            $scene['characters'] ?? [],
            $checkid,
            $errors,
            ['times' => $times, 'items' => $items, 'pointable' => $pointable]
        );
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

        room_strikes::validate($scene, $panorama, $checkid, $errors);
        room_actions::validate_gestures($scene, $checkid, $zoneids, $errors);
        room_actions::validate_shadow($scene, $panorama, $checkid, $errors);
        room_tools::validate_room($scene, $panorama, $checkid, $errors);
        room_actions::validate_scene($scene, $seen, $errors);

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
            $errors[] = get_string('scenecheck_must_be_object', 'mod_vrroom', $where);
            return;
        }
        if (array_key_exists('body', $physics) && !in_array($physics['body'], self::PHYSICS_BODIES, true)) {
            $errors[] = get_string(
                'scenecheck_body_one',
                'mod_vrroom',
                (object)['where' => $where, 'list' => implode(', ', self::PHYSICS_BODIES)]
            );
        }
        if (array_key_exists('shape', $physics) && !in_array($physics['shape'], self::PHYSICS_SHAPES, true)) {
            $errors[] = get_string(
                'scenecheck_shape_one',
                'mod_vrroom',
                (object)['where' => $where, 'list' => implode(', ', self::PHYSICS_SHAPES)]
            );
        }
        if (array_key_exists('mass', $physics) && (!self::is_number($physics['mass']) || $physics['mass'] < self::MIN_FLOAT32)) {
            $errors[] = get_string('scenecheck_mass_number_greater_than', 'mod_vrroom', $where);
        } else if (array_key_exists('mass', $physics) && $physics['mass'] > self::MAX_FLOAT32) {
            $errors[] = get_string('scenecheck_mass_too_large_most', 'mod_vrroom', $where);
        }
        if (array_key_exists('friction', $physics) && (!self::is_number($physics['friction']) || $physics['friction'] < 0)) {
            $errors[] = get_string('scenecheck_friction_number_0_more', 'mod_vrroom', $where);
        } else if (array_key_exists('friction', $physics) && $physics['friction'] > self::MAX_FLOAT32) {
            $errors[] = get_string('scenecheck_friction_too_large_most', 'mod_vrroom', $where);
        }
        if (
            array_key_exists('bounce', $physics)
                && (!self::is_number($physics['bounce']) || $physics['bounce'] < 0 || $physics['bounce'] > 1)
        ) {
            $errors[] = get_string('scenecheck_bounce_number_0_1', 'mod_vrroom', $where);
        }
        foreach (['calm', 'carry', 'snap', 'every_grip'] as $key) {
            if (array_key_exists($key, $physics) && !is_bool($physics[$key])) {
                $errors[] = get_string('scenecheck_key_true_false', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
            }
        }
        // A thing too heavy for one (DESIGN-shared-state §7.1): it takes needs people, 2 to 4, to carry it.
        if (array_key_exists('needs', $physics)) {
            if (!self::carryable($physics)) {
                $errors[] = get_string('scenecheck_needs_carryable', 'mod_vrroom', $where);
            } else if (!is_int($physics['needs']) || $physics['needs'] < 2 || $physics['needs'] > self::MAX_NEEDS) {
                $errors[] = get_string(
                    'scenecheck_needs_people',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_NEEDS]
                );
            }
        }
        // A carryable thing a room uses up (remove_object) comes back where it started, every seconds later.
        if (array_key_exists('respawn', $physics)) {
            $respawn = $physics['respawn'];
            if (!self::carryable($physics)) {
                $errors[] = get_string('scenecheck_respawn_needs_thing_that', 'mod_vrroom', $where);
            } else if (
                !is_array($respawn) || ($respawn !== [] && array_is_list($respawn)) || !self::is_number($respawn['every'] ?? null)
                    || $respawn['every'] < self::MIN_RESPAWN || $respawn['every'] > self::MAX_RESPAWN
            ) {
                $errors[] = get_string(
                    'scenecheck_respawn_every_number_seconds',
                    'mod_vrroom',
                    (object)['where' => $where, 'min' => self::MIN_RESPAWN, 'max' => self::MAX_RESPAWN]
                );
            }
        }
        if (array_key_exists('set', $physics)) {
            $set = $physics['set'];
            if (!is_array($set) || ($set !== [] && array_is_list($set)) || !is_int($set['count'] ?? null) || $set['count'] < 1) {
                $errors[] = get_string('scenecheck_set_count_whole_number', 'mod_vrroom', $where);
            } else if ($set['count'] > self::MAX_SET_COUNT) {
                $errors[] = get_string(
                    'scenecheck_set_count_most_copies',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_SET_COUNT]
                );
            } else if (!array_key_exists('spacing', $set) || self::check_vector($set['spacing'], "{$where}.set.spacing", $errors)) {
                // The last copy stands at position + spacing x (count - 1) (physics.js: copy n at spacing x n, n from 1
                // to count - 1), which must be where positions can be shared.
                $spacing = $set['spacing'] ?? [0.1, 0, 0];
                $from = is_array($position) && array_is_list($position) && count($position) === 3 ? $position : [0, 0, 0];
                foreach ([0, 1, 2] as $axis) {
                    $last = (float)($from[$axis] ?? 0) + (float)$spacing[$axis] * ($set['count'] - 1);
                    if (abs($last) > self::MAX_COORDINATE) {
                        $errors[] = get_string(
                            'scenecheck_set_last_copy_more',
                            'mod_vrroom',
                            (object)['where' => $where, 'max' => self::MAX_COORDINATE]
                        );
                        break;
                    }
                }
            }
        }
        if (array_key_exists('container', $physics)) {
            $container = $physics['container'];
            if (!is_array($container) || ($container !== [] && array_is_list($container))) {
                $errors[] = get_string('scenecheck_container_object', 'mod_vrroom', $where);
            } else {
                if (array_key_exists('capacity', $container) && (!is_int($container['capacity']) || $container['capacity'] < 1)) {
                    $errors[] = get_string('scenecheck_container_capacity_whole_number', 'mod_vrroom', $where);
                }
                if (
                    array_key_exists('fillmass', $container)
                        && (!self::is_number($container['fillmass']) || $container['fillmass'] < 0)
                ) {
                    $errors[] = get_string('scenecheck_container_fillmass_number_0', 'mod_vrroom', $where);
                } else if (array_key_exists('fillmass', $container) && $container['fillmass'] > self::MAX_FLOAT32) {
                    $errors[] = get_string('scenecheck_container_fillmass_too_large', 'mod_vrroom', $where);
                }
            }
        }
        if (
            array_key_exists('source', $physics)
                && (!is_string($physics['source']) || !preg_match(self::PHYSICS_SOURCE_PATTERN, $physics['source']))
        ) {
            $errors[] = get_string('scenecheck_source_word_such_water', 'mod_vrroom', $where);
        }
        if (array_key_exists('plate', $physics)) {
            $plate = $physics['plate'];
            if (!is_array($plate) || ($plate !== [] && array_is_list($plate))) {
                $errors[] = get_string('scenecheck_plate_object', 'mod_vrroom', $where);
                return;
            }
            if (!self::is_number($plate['weight'] ?? null) || $plate['weight'] < 0) {
                $errors[] = get_string('scenecheck_plate_weight_number_0', 'mod_vrroom', $where);
            } else if ($plate['weight'] > self::MAX_FLOAT32) {
                $errors[] = get_string('scenecheck_plate_weight_too_large', 'mod_vrroom', $where);
            }
            $opens = $plate['opens'] ?? [];
            if (!is_array($opens) || !array_is_list($opens)) {
                $errors[] = get_string('scenecheck_plate_opens_list_ids', 'mod_vrroom', $where);
            } else {
                foreach ($opens as $id) {
                    if (!is_string($id) || !isset($openable[$id])) {
                        $errors[] = get_string('scenecheck_plate_opens_names_interactable', 'mod_vrroom', $where);
                        break;
                    }
                }
            }
        }
    }

    /**
     * Check the goals set for a placed exhibit: what its simulation is to show, one goal after the other (the page's
     * exhibitgoals.js). A goal: {id, when: [{of (a parameter's or an output's id), is, within?} or {of, min?, max?}, ...],
     * or? (more lists like when: any of them will do), hold? (s), set? ({parameter id: number}: what the machine is set to as
     * the goal becomes the open one), asked? (what must have been recorded before it counts: the ending of the talk that
     * gives the job), hint? ({text, by?, after?}: said when somebody has been at it for a while)}. Whether the simulation
     * has those names is checked against the exhibit as the room is saved (exhibit_view::goal_fault()).
     *
     * @param array $item The interactable.
     * @param string $where Its place, for the errors.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_goals(array $item, string $where, array &$errors): void {
        if (!array_key_exists('goals', $item)) {
            return;
        }
        $goals = $item['goals'];
        if (!is_array($goals) || !array_is_list($goals) || count($goals) > self::MAX_GOALS) {
            $errors[] = get_string('scenecheck_goals_list', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_GOALS]);
            return;
        }
        $ids = [];
        foreach ($goals as $n => $goal) {
            $at = "{$where}.goals[{$n}]";
            $id = is_array($goal) ? ($goal['id'] ?? null) : null;
            if (!is_string($id) || !preg_match('/^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/D', $id) || isset($ids[$id])) {
                $errors[] = get_string('scenecheck_goal_id', 'mod_vrroom', $at);
                continue;
            }
            $ids[$id] = true;
            $hold = $goal['hold'] ?? 1;
            if (!self::is_number($hold) || $hold < 0 || $hold > self::MAX_GOAL_HOLD) {
                $a = (object)['where' => $at, 'max' => self::MAX_GOAL_HOLD];
                $errors[] = get_string('scenecheck_goal_hold', 'mod_vrroom', $a);
            }
            $set = $goal['set'] ?? [];
            if (
                !is_array($set) || (array_is_list($set) && $set !== [])
                    || count($set) > \mod_vrroom\local\sim\registry::MAX_PARAMS
                    || array_filter(array_keys($set), fn($k) => !preg_match('/^[a-z][a-z0-9]{0,29}$/D', (string)$k))
                    || array_filter($set, fn($v) => !self::is_number($v) || abs($v) > 1e6)
            ) {
                $errors[] = get_string('scenecheck_goal_set', 'mod_vrroom', $at);
            }
            if (array_key_exists('asked', $goal) && !self::is_event_id($goal['asked'])) {
                $errors[] = get_string('scenecheck_goal_asked', 'mod_vrroom', $at);
            }
            if (array_key_exists('hint', $goal) && !self::is_goal_hint($goal['hint'])) {
                $a = (object)['where' => $at, 'max' => self::MAX_GOAL_HINT];
                $errors[] = get_string('scenecheck_goal_hint', 'mod_vrroom', $a);
            }
            $or = $goal['or'] ?? [];
            if (!is_array($or) || !array_is_list($or) || count($or) > self::MAX_GOAL_OR) {
                $errors[] = get_string('scenecheck_goal_or', 'mod_vrroom', (object)['where' => $at, 'max' => self::MAX_GOAL_OR]);
                $or = [];
            }
            self::validate_goal_way($goal['when'] ?? null, "{$at}.when", $errors);
            foreach ($or as $k => $way) {
                self::validate_goal_way($way, "{$at}.or[{$k}]", $errors);
            }
        }
    }

    /**
     * Check what a placed exhibit sets going (the page's drives.js): [{object, part?, axis?, speed (turns a minute, not 0),
     * lamps? (they come on one after the other)}, ...], the fields of a rule's turn action (graph_validator validate_turn());
     * and what it says while it is held (stuck).
     *
     * @param array $item The interactable.
     * @param string $where Its place, for the errors.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_drives(array $item, string $where, array &$errors): void {
        // What it says while its goal's task is locked, instead of what comes first.
        $stuck = $item['stuck'] ?? '';
        if (!is_string($stuck) || mb_strlen($stuck, 'UTF-8') > self::MAX_GOAL_HINT) {
            $a = (object)['where' => $where, 'max' => self::MAX_GOAL_HINT];
            $errors[] = get_string('scenecheck_stuck', 'mod_vrroom', $a);
        }
        if (!array_key_exists('drives', $item)) {
            return;
        }
        $drives = $item['drives'];
        if (!is_array($drives) || !array_is_list($drives) || count($drives) > self::MAX_DRIVES) {
            $errors[] = get_string('scenecheck_drives_list', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_DRIVES]);
            return;
        }
        foreach ($drives as $n => $drive) {
            if (!is_array($drive) || !self::is_drive($drive)) {
                $a = (object)['where' => "{$where}.drives[{$n}]", 'max' => graph_validator::MAX_TURN_SPEED];
                $errors[] = get_string('scenecheck_drive', 'mod_vrroom', $a);
            }
        }
    }

    /**
     * Whether one thing an exhibit sets going is well formed.
     *
     * @param array $drive The entry.
     * @return bool
     */
    private static function is_drive(array $drive): bool {
        $part = $drive['part'] ?? 'all';
        $speed = $drive['speed'] ?? null;
        return self::is_id($drive['object'] ?? null)
            && is_string($part) && trim($part) !== '' && mb_strlen($part, 'UTF-8') <= graph_validator::MAX_PART
            && in_array($drive['axis'] ?? 'z', graph_validator::TURN_AXES, true)
            && self::is_number($speed) && $speed != 0 && abs($speed) <= graph_validator::MAX_TURN_SPEED
            && is_bool($drive['lamps'] ?? false);
    }

    /**
     * Whether a value can be the id of something recorded (an object's, a talk's ending: a person's id and the ending's name).
     *
     * @param mixed $id The value.
     * @return bool
     */
    private static function is_event_id($id): bool {
        return is_string($id) && preg_match('/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/D', $id) === 1;
    }

    /**
     * Whether a goal's hint is well formed: {text, by? (who says it), after? (s at the machine)}.
     *
     * @param mixed $hint The hint.
     * @return bool
     */
    private static function is_goal_hint($hint): bool {
        return is_array($hint) && is_string($hint['text'] ?? null) && trim($hint['text']) !== ''
            && mb_strlen($hint['text'], 'UTF-8') <= self::MAX_GOAL_HINT
            && (!array_key_exists('by', $hint) || self::is_event_id($hint['by']))
            && (!array_key_exists('after', $hint)
                || (self::is_number($hint['after']) && $hint['after'] >= 5 && $hint['after'] <= 3600));
    }

    /**
     * Check one way to reach a goal: all the things it asks for together.
     *
     * @param mixed $way The list.
     * @param string $where Its place, for the errors.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_goal_way($way, string $where, array &$errors): void {
        if (!is_array($way) || !array_is_list($way) || !$way || count($way) > self::MAX_GOAL_WHEN) {
            $errors[] = get_string('scenecheck_goal_when', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_GOAL_WHEN]);
            return;
        }
        foreach ($way as $k => $want) {
            if (!is_array($want) || !self::is_goal_value($want)) {
                $errors[] = get_string('scenecheck_goal_value', 'mod_vrroom', "{$where}[{$k}]");
            }
        }
    }

    /**
     * Whether one thing a goal asks for is well formed: {of, is, within?}, or {of} with min, max or both.
     *
     * @param array $want The entry.
     * @return bool
     */
    private static function is_goal_value(array $want): bool {
        $of = $want['of'] ?? null;
        if (!is_string($of) || !preg_match('/^[a-z][a-z0-9_]{0,29}$/D', $of)) {
            return false;
        }
        foreach (['is', 'within', 'min', 'max'] as $key) {
            if (array_key_exists($key, $want) && (!self::is_number($want[$key]) || abs($want[$key]) > 1e6)) {
                return false;
            }
        }
        if (array_key_exists('is', $want)) {
            return !isset($want['min']) && !isset($want['max']) && ($want['within'] ?? 0) >= 0;
        }
        return !isset($want['within']) && (isset($want['min']) || isset($want['max']))
            && ($want['min'] ?? -INF) <= ($want['max'] ?? INF);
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
                    || (array_key_exists('variant', $item) && (!is_string($item['variant'])
                        || preg_match(\mod_vrroom\local\sim\registry::NAME_PATTERN, $item['variant']) !== 1))
            ) {
                $errors[] = get_string('scenecheck_builtin_name_simulation_module', 'mod_vrroom', $where);
            }
        } else if (!is_string($item['package'] ?? null) || preg_match(self::PACKAGE_PATTERN, $item['package']) !== 1) {
            $errors[] = get_string('scenecheck_package_name_exhibit_package', 'mod_vrroom', $where);
        }
        self::validate_goals($item, $where, $errors);
        self::validate_drives($item, $where, $errors);
        // The teacher's choices (amendment b): which tools students have, the state it opens in, following.
        $tools = $item['tools'] ?? [];
        if (!is_array($tools) || array_is_list($tools) && $tools !== []) {
            $errors[] = get_string('scenecheck_tools_object_tool_true', 'mod_vrroom', $where);
        } else {
            foreach ($tools as $tool => $on) {
                if (!in_array($tool, self::EXHIBIT_TOOLS, true) || !is_bool($on)) {
                    $errors[] = get_string(
                        'scenecheck_tools_one_true_false',
                        'mod_vrroom',
                        (object)['where' => $where, 'tool' => s((string)$tool), 'list' => implode(', ', self::EXHIBIT_TOOLS)]
                    );
                }
            }
        }
        $opens = $item['opens_with'] ?? [];
        if (!is_array($opens) || array_is_list($opens) && $opens !== []) {
            $errors[] = get_string('scenecheck_opens_object_t_speed', 'mod_vrroom', $where);
            return;
        }
        if (array_key_exists('t', $opens) && (!self::is_number($opens['t']) || $opens['t'] < 0 || $opens['t'] > 3600)) {
            $errors[] = get_string('scenecheck_opens_t_seconds_0', 'mod_vrroom', $where);
        }
        if (
            array_key_exists('speed', $opens) && (!self::is_number($opens['speed']) || $opens['speed'] <= 0
                || $opens['speed'] > 16)
        ) {
            $errors[] = get_string('scenecheck_opens_speed_above_0', 'mod_vrroom', $where);
        }
        if (array_key_exists('paused', $opens) && !is_bool($opens['paused'])) {
            $errors[] = get_string('scenecheck_opens_paused_true_false', 'mod_vrroom', $where);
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
                $errors[] = get_string('scenecheck_opens_list_layer_ids', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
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
                $errors[] = get_string('scenecheck_opens_sim_object_parameter', 'mod_vrroom', $where);
            }
        }
        // The cutting plane's offset (null: not cut) and how far apart it opens exploded (0..1).
        if (
            array_key_exists('cut', $opens) && $opens['cut'] !== null
                && (!self::is_number($opens['cut']) || abs($opens['cut']) > 40)
        ) {
            $errors[] = get_string('scenecheck_opens_with_cut', 'mod_vrroom', $where);
        }
        if (
            array_key_exists('explode', $opens)
                && (!self::is_number($opens['explode']) || $opens['explode'] < 0 || $opens['explode'] > 1)
        ) {
            $errors[] = get_string('scenecheck_opens_explode_0_1', 'mod_vrroom', $where);
        }
        if (array_key_exists('follow', $item) && !is_bool($item['follow'])) {
            $errors[] = get_string('scenecheck_follow_true_false', 'mod_vrroom', $where);
        }
        if (
            array_key_exists('plinth', $item)
                && (!self::is_number($item['plinth']) || $item['plinth'] < 0 || $item['plinth'] > self::MAX_PLINTH)
        ) {
            $errors[] = get_string(
                'scenecheck_plinth_height_0_metres',
                'mod_vrroom',
                (object)['where' => $where, 'max' => self::MAX_PLINTH]
            );
        }
    }

    /**
     * Check a room's creatures as the activity chooses them: a list of at most MAX_CREATURES
     * {template: the name of one of the room's creature templates, coat: one of its kind's or "surprise" (optional)}, or
     * an animal of the scene's own, {kind: one of CREATURE_KINDS, position: [x, y, z] on the floor, coat (optional)} and
     * for a parrot perches (places of further stands) and says (its words). A template's coat may be any kind's, as the
     * room's templates are not known here (the viewer gives a coat of the wrong kind another).
     * An empty list means none (the room's default is one of each template, when the key is absent). Whether the
     * template exists in the room is not checked here: a creature whose template the room lacks is left out at launch.
     *
     * @param mixed $creatures The scene's creatures.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_creatures($creatures, array &$errors): void {
        if (!is_array($creatures) || !array_is_list($creatures) || count($creatures) > self::MAX_CREATURES) {
            $errors[] = get_string('scenecheck_creatures_list_most_creatures', 'mod_vrroom', self::MAX_CREATURES);
            return;
        }
        foreach ($creatures as $i => $creature) {
            if (is_array($creature) && array_key_exists('kind', $creature)) {
                self::validate_own_creature($creature, $i, $errors);
                continue;
            }
            if (
                !is_array($creature) || !is_string($creature['template'] ?? null)
                    || preg_match('/^[A-Za-z0-9_-]{1,40}$/', $creature['template']) !== 1
            ) {
                $errors[] = get_string('scenecheck_creatures_template_name_one', 'mod_vrroom', $i);
                continue;
            }
            $all = array_values(array_unique(array_merge(...array_values(environment_registry::CREATURE_COATS))));
            self::validate_coat($creature['coat'] ?? null, $all, $i, $errors);
        }
    }

    /**
     * Check a creature's coat: one of a list, "surprise" or none.
     *
     * @param mixed $coat The coat.
     * @param string[] $coats The coats it may be.
     * @param int $i Which creature.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_coat($coat, array $coats, int $i, array &$errors): void {
        if ($coat !== null && $coat !== 'surprise' && !in_array($coat, $coats, true)) {
            $errors[] = get_string(
                'scenecheck_creatures_coat_one_surprise',
                'mod_vrroom',
                (object)['index' => $i, 'list' => implode(', ', $coats)]
            );
        }
    }

    /**
     * Check an animal the scene places itself (validate_creatures()).
     *
     * @param array $creature The animal.
     * @param int $i Which creature.
     * @param string[] $errors Errors, appended to.
     */
    private static function validate_own_creature(array $creature, int $i, array &$errors): void {
        $kind = $creature['kind'];
        if (!in_array($kind, environment_registry::CREATURE_KINDS, true)) {
            $errors[] = get_string(
                'roomcheck_oneof',
                'mod_vrroom',
                (object)['where' => "creatures[{$i}].kind", 'list' => implode(', ', environment_registry::CREATURE_KINDS)]
            );
            return;
        }
        $point = fn($p) => is_array($p) && array_is_list($p) && count($p) === 3
            && array_filter($p, fn($v) => (is_int($v) || is_float($v)) && is_finite($v) && abs($v) <= 1000) === $p;
        $perches = $creature['perches'] ?? [];
        if (
            !$point($creature['position'] ?? null) || !is_array($perches) || !array_is_list($perches)
                || count($perches) > self::MAX_CREATURE_PERCHES || array_filter($perches, $point) !== $perches
        ) {
            $errors[] = get_string(
                'scenecheck_creatures_place',
                'mod_vrroom',
                (object)['index' => $i, 'most' => self::MAX_CREATURE_PERCHES]
            );
        }
        $says = $creature['says'] ?? [];
        $word = fn($w) => is_string($w) && trim($w) !== '' && \core_text::strlen($w) <= self::MAX_CREATURE_WORD;
        if (
            !is_array($says) || !array_is_list($says) || count($says) > self::MAX_CREATURE_WORDS
                || array_filter($says, $word) !== $says
        ) {
            $errors[] = get_string(
                'scenecheck_creatures_says',
                'mod_vrroom',
                (object)['index' => $i, 'most' => self::MAX_CREATURE_WORDS, 'letters' => self::MAX_CREATURE_WORD]
            );
        }
        self::validate_coat($creature['coat'] ?? null, environment_registry::creature_coats($kind), $i, $errors);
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
            $errors[] = get_string('scenecheck_houserules_list_most_rules', 'mod_vrroom', self::MAX_HOUSERULES);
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
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($rule['id'] ?? null, $where);
            if (self::is_id($rule['id'] ?? null) && preg_match('/^[0-9]+$/', $rule['id'])) {
                $errors[] = get_string('scenecheck_id_all_digits', 'mod_vrroom', $where);
            }
            if (!$text($rule['name'] ?? null)) {
                $errors[] = get_string('scenecheck_name_text', 'mod_vrroom', $where);
            }
            if (!self::is_id($rule['zone'] ?? null) || !isset($zoneids[$rule['zone']])) {
                $errors[] = get_string('scenecheck_zone_room_zone', 'mod_vrroom', $where);
            }
            self::check_houserule_lists($rule, $where, $characterids, $errors, $items);
            // When the rule is in force: once any of its from conditions holds (none or an empty list: always).
            if (array_key_exists('from', $rule)) {
                if (!is_array($rule['from']) || !array_is_list($rule['from'])) {
                    $errors[] = get_string('scenecheck_from_list_conditions', 'mod_vrroom', $where);
                } else {
                    foreach ($rule['from'] as $j => $condition) {
                        conditions::check($condition, "{$where}.from[{$j}]", $errors, $fromcontext);
                    }
                }
            }
            // A "No entry until..." block may show students a tape line across its zone.
            if (array_key_exists('tape', $rule) && !is_bool($rule['tape'])) {
                $errors[] = get_string('scenecheck_tape_true_false', 'mod_vrroom', $where);
            }
            if (
                array_key_exists('strikes', $rule) && (!is_int($rule['strikes'])
                    || $rule['strikes'] < self::MIN_STRIKES || $rule['strikes'] > self::MAX_STRIKES)
            ) {
                $errors[] = get_string(
                    'scenecheck_strikes_whole_number',
                    'mod_vrroom',
                    (object)['where' => $where, 'min' => self::MIN_STRIKES, 'max' => self::MAX_STRIKES]
                );
            }
            $warnings = $rule['warnings'] ?? [];
            if (!is_array($warnings) || !array_is_list($warnings) || count($warnings) > self::MAX_STRIKES) {
                $errors[] = get_string(
                    'scenecheck_warnings_list_most_texts',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_STRIKES]
                );
            } else {
                foreach ($warnings as $j => $warning) {
                    if (!$text($warning)) {
                        $errors[] = get_string(
                            'scenecheck_warnings_text',
                            'mod_vrroom',
                            (object)['where' => $where, 'entry' => $j]
                        );
                    }
                }
            }
            $reset = $rule['reset'] ?? [];
            if (!is_array($reset) || ($reset !== [] && array_is_list($reset))) {
                $errors[] = get_string('scenecheck_reset_object', 'mod_vrroom', $where);
                continue;
            }
            if (isset($reset['show']) && !in_array($reset['show'], self::RESET_SHOWS, true)) {
                $errors[] = get_string('scenecheck_reset_show_fade_cutscene', 'mod_vrroom', $where);
            }
            if (isset($reset['landing']) && (!self::is_id($reset['landing']) || !isset($spawnids[$reset['landing']]))) {
                $errors[] = get_string('scenecheck_reset_landing_start_point', 'mod_vrroom', $where);
            }
            if (
                isset($reset['cutscene']) && (!is_string($reset['cutscene'])
                    || !preg_match(self::CUTSCENE_PATTERN, $reset['cutscene']))
            ) {
                $errors[] = get_string('scenecheck_reset_cutscene_badname', 'mod_vrroom', $where);
            } else if (
                isset($reset['cutscene']) && !in_array($reset['cutscene'], cutscene_script::BUILTINS, true)
                    && !in_array($reset['cutscene'], cutscene_script::ids_of($scene['cutscenes'] ?? []), true)
            ) {
                $errors[] = get_string('scenecheck_reset_cutscene_unknown', 'mod_vrroom', $where);
            }
            // The room's camera set the cut scene films with (cutscene_<set>_grab ...), else its unprefixed cameras.
            if (
                isset($reset['cameras']) && (!is_string($reset['cameras'])
                    || !preg_match(self::CAMERA_SET_PATTERN, $reset['cameras']))
            ) {
                $errors[] = get_string('scenecheck_reset_cameras_camera_set', 'mod_vrroom', $where);
            }
            if (($reset['show'] ?? 'fade') === 'cutscene' && !isset($reset['cutscene'])) {
                $errors[] = get_string('scenecheck_reset_cutscene_needed', 'mod_vrroom', $where);
            }
            if (isset($reset['line']) && !$text($reset['line'], true)) {
                $errors[] = get_string('scenecheck_reset_line_text', 'mod_vrroom', $where);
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
            $errors[] = get_string('scenecheck_until_list', 'mod_vrroom', $where);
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
                $errors[] = get_string(
                    'scenecheck_until_ending_object_objective',
                    'mod_vrroom',
                    (object)['where' => $where, 'entry' => $j]
                );
            }
        }
        $enforcers = $rule['enforcers'] ?? [];
        if (!is_array($enforcers) || !array_is_list($enforcers)) {
            $errors[] = get_string('scenecheck_enforcers_list', 'mod_vrroom', $where);
        } else {
            foreach ($enforcers as $j => $id) {
                if (!is_string($id) || !isset($characterids[$id])) {
                    $errors[] = get_string(
                        'scenecheck_enforcers_character_room',
                        'mod_vrroom',
                        (object)['where' => $where, 'entry' => $j]
                    );
                }
            }
        }
        $roles = $rule['roles'] ?? [];
        if (!is_array($roles) || !array_is_list($roles)) {
            $errors[] = get_string('scenecheck_roles_list', 'mod_vrroom', $where);
        } else {
            foreach ($roles as $j => $spot) {
                if (!is_string($spot) || !preg_match(self::ROLE_SPOT_PATTERN, $spot)) {
                    $errors[] = get_string(
                        'scenecheck_roles_role_play_spot',
                        'mod_vrroom',
                        (object)['where' => $where, 'entry' => $j]
                    );
                }
            }
        }
    }

    /**
     * Whether a dialogue line's point names something to point at: a zone or thing of the scene by id, or a room
     * position [x, y, z].
     *
     * @param mixed $point the line's point
     * @param array $pointable id => true (the scene's zones and things)
     * @return bool
     */
    private static function pointable($point, array $pointable): bool {
        if (is_string($point)) {
            return isset($pointable[$point]);
        }
        return is_array($point) && array_is_list($point) && count($point) === 3
            && count(array_filter($point, fn($v) => (is_int($v) || is_float($v)) && is_finite((float)$v))) === 3;
    }

    /**
     * Check what a walker does at the points of the round: stops[i] belongs to points[i] and is null, or has any of do (an
     * act or a gesture), look (a thing, zone or person of the scene, or a position) and pause (seconds).
     *
     * @param mixed $stops the routine's stops
     * @param int $points how many points the round has
     * @param array $lookable id => true (what may be looked at: never the walker)
     * @param string $where the character, for the messages ("characters[0]")
     * @param string[] $errors errors, appended to
     */
    private static function validate_stops($stops, int $points, array $lookable, string $where, array &$errors): void {
        $ok = is_array($stops) && array_is_list($stops) && count($stops) <= $points;
        foreach ($ok ? $stops : [] as $stop) {
            $ok = $ok && ($stop === null || (is_array($stop) && !array_diff(array_keys($stop), ['do', 'look', 'pause'])));
        }
        if (!$ok) {
            $errors[] = get_string('scenecheck_routine_stops', 'mod_vrroom', $where);
            return;
        }
        $acts = array_merge(self::ROUND_ACTS, self::ROUND_GESTURES);
        foreach ($stops as $n => $stop) {
            if ($stop === null) {
                continue;
            }
            if (array_key_exists('do', $stop) && !in_array($stop['do'], $acts, true)) {
                $errors[] = get_string(
                    'scenecheck_routine_stop_do',
                    'mod_vrroom',
                    (object)['where' => $where, 'stop' => $n, 'list' => implode(', ', $acts)]
                );
            }
            if (array_key_exists('look', $stop)) {
                $look = $stop['look'];
                $far = is_array($look) && array_filter($look, fn($v) => self::is_number($v) && abs($v) > 1000);
                if ($far || !self::pointable($look, $lookable)) {
                    $errors[] = get_string(
                        'scenecheck_routine_stop_look',
                        'mod_vrroom',
                        (object)['where' => $where, 'stop' => $n]
                    );
                }
            }
            if (array_key_exists('pause', $stop)) {
                $pause = $stop['pause'];
                if (!self::is_number($pause) || $pause < 0 || $pause > self::MAX_PAUSE) {
                    $errors[] = get_string(
                        'scenecheck_routine_stop_pause',
                        'mod_vrroom',
                        (object)['where' => $where, 'stop' => $n, 'max' => self::MAX_PAUSE]
                    );
                }
            }
        }
    }

    /**
     * Whether a line in passing is one: some words on one line, at most MAX_PASSING characters.
     *
     * @param mixed $passing the character's passing
     * @return bool
     */
    private static function is_passing($passing): bool {
        return is_string($passing) && trim($passing) !== '' && \core_text::strlen($passing) <= self::MAX_PASSING
            && preg_match('/^[^\x00-\x1F\x7F]+$/Du', $passing) === 1;
    }

    /**
     * Check a scene's characters (scripted people): id, name, look (a costume id, an avatar design, a figure's name), place (a
     * position and yaw, or a spot of the room by name), routine (with what they do at each point), a dialogue (lines by
     * id: text, optional gesture, up to MAX_REPLIES replies each leading to another line or an ending), persona and goal
     * (for a character brain's conversation; stored, unused by the scripted dialogue), each installed brain's own key
     * (host), and a tour (tours). Somebody without a dialogue is silent, and may have a line said in passing.
     *
     * @param mixed $characters the scene's characters
     * @param callable $checkid checks an id is valid and unique in the scene
     * @param string[] $errors errors, appended to
     * @param array $context the conditions' context for a dialogue's starts and replies (conditions::check(): the clock's
     *     times, the room's items), and pointable: the ids a line's point may name (the scene's zones and things)
     */
    private static function validate_characters($characters, callable $checkid, array &$errors, array $context = []): void {
        // Any number: more than MAX_CHARACTERS is a warning in the room editor, not a refusal (owner's rule on limits).
        if (!is_array($characters) || !array_is_list($characters)) {
            $errors[] = get_string('scenecheck_characters_list', 'mod_vrroom');
            return;
        }
        $text = fn($v) => is_string($v) && \core_text::strlen($v) <= self::MAX_LINE_TEXT;
        $patrols = 0;
        foreach ($characters as $i => $c) {
            $where = "characters[{$i}]";
            if (!is_array($c)) {
                $errors[] = get_string('scenecheck_not_object', 'mod_vrroom', $where);
                continue;
            }
            $checkid($c['id'] ?? null, $where);
            if (!is_string($c['name'] ?? null) || trim($c['name']) === '') {
                $errors[] = get_string('scenecheck_name_text', 'mod_vrroom', $where);
            }
            $look = $c['look'] ?? [];
            $badcostume = isset($look['costume']) && !preg_match(self::COSTUME_PATTERN, (string)$look['costume']);
            if (!is_array($look) || $badcostume || (isset($look['avatar']) && !is_array($look['avatar']))) {
                $errors[] = get_string('scenecheck_look_costume_avatar', 'mod_vrroom', $where);
            }
            // A figure of the room's pack, by the name the pack gives it, never a file or an address. One the room does not
            // have (any more) is no error: an ordinary avatar stands there, and the editor says so.
            $figure = is_array($look) && array_key_exists('figure', $look) ? $look['figure'] : 'none';
            if (!is_string($figure) || preg_match(room_looks::WORD_PATTERN, $figure) !== 1) {
                $errors[] = get_string('scenecheck_look_figure', 'mod_vrroom', $where);
            }
            // The movement a figure stands in; one its model does not have is no error either: it stands as usual.
            $rest = is_array($look) && array_key_exists('rest', $look) ? $look['rest'] : 'rest';
            if (!is_string($rest) || preg_match(room_looks::WORD_PATTERN, $rest) !== 1) {
                $errors[] = get_string('scenecheck_look_rest', 'mod_vrroom', $where);
            }
            // How tall they are, times a grown-up (or their figure): a child.
            $size = is_array($look) && array_key_exists('size', $look) ? $look['size'] : 1;
            if (!self::is_number($size) || $size < self::PERSON_SIZES[0] || $size > self::PERSON_SIZES[1]) {
                $errors[] = get_string('scenecheck_look_size', 'mod_vrroom', (object)['where' => $where,
                    'min' => self::PERSON_SIZES[0], 'max' => self::PERSON_SIZES[1]]);
            }
            $place = $c['place'] ?? null;
            if (!is_array($place)) {
                $errors[] = get_string('scenecheck_place_position', 'mod_vrroom', $where);
                continue;
            }
            $placed = self::check_vector($place['position'] ?? null, "{$where}.place.position", $errors);
            if ($placed && array_key_exists('yaw', $place) && !self::is_number($place['yaw'])) {
                $errors[] = get_string('scenecheck_place_yaw_finite_number', 'mod_vrroom', $where);
            }
            if (isset($place['spot']) && !preg_match('/^(roleplay|seat):[a-z0-9_]{1,60}(:[ab])?$/', (string)$place['spot'])) {
                $errors[] = get_string('scenecheck_place_spot_name_role', 'mod_vrroom', $where);
            }
            $routine = $c['routine']['kind'] ?? 'stand';
            if (!in_array($routine, self::ROUTINES, true)) {
                $errors[] = get_string(
                    'scenecheck_routine_kind_one',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::ROUTINES)]
                );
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
                    $errors[] = get_string(
                        'scenecheck_routine_points_2_points',
                        'mod_vrroom',
                        (object)['where' => $where, 'max' => self::MAX_PATROL_POINTS]
                    );
                }
                $pause = $c['routine']['pause'] ?? 6;
                if (!self::is_number($pause) || $pause < 0 || $pause > 120) {
                    $errors[] = get_string('scenecheck_routine_pause_0_120', 'mod_vrroom', $where);
                }
                if ($patrols === self::MAX_PATROLS + 1) {
                    $errors[] = get_string('scenecheck_most_characters_room_may', 'mod_vrroom', self::MAX_PATROLS);
                }
            }
            if (is_array($c['routine'] ?? null) && array_key_exists('stops', $c['routine'])) {
                $points = $c['routine']['points'] ?? null;
                $lookable = $context['pointable'] ?? [];
                if (is_string($c['id'] ?? null)) {
                    unset($lookable[$c['id']]);
                }
                self::validate_stops(
                    $c['routine']['stops'],
                    is_array($points) ? min(count($points), self::MAX_PATROL_POINTS) : 0,
                    $lookable,
                    $where,
                    $errors
                );
            }
            if (array_key_exists('directions', $c) && !is_bool($c['directions'])) {
                // Whether they give directions ("Where is...?"); missing: no.
                $errors[] = get_string('scenecheck_directions', 'mod_vrroom', $where);
            }
            if (array_key_exists('guide', $c) && !is_bool($c['guide'])) {
                // Whether they know what the student is to do next and say so; missing: no.
                $errors[] = get_string('scenecheck_guide', 'mod_vrroom', $where);
            }
            if (array_key_exists('leads', $c) && !is_bool($c['leads'])) {
                // Whether they walk someone to a place ("Lead the way"); missing: no, they point.
                $errors[] = get_string('scenecheck_leads', 'mod_vrroom', $where);
            }
            if (array_key_exists('nametag', $c) && !is_bool($c['nametag'])) {
                // Whether their name stands over their head; missing: yes.
                $errors[] = get_string('scenecheck_nametag', 'mod_vrroom', $where);
            }
            foreach (['persona', 'goal'] as $key) {
                if (array_key_exists($key, $c) && !$text($c[$key])) {
                    $errors[] = get_string(
                        'scenecheck_key_text_max',
                        'mod_vrroom',
                        (object)['where' => $where, 'key' => $key, 'max' => self::MAX_LINE_TEXT]
                    );
                }
            }
            // A character brain's own key (`ai` for vrroomcharacter_ai) is checked by the brain; a key no installed
            // brain owns is kept and ignored (a room restored onto a site without the plugin must load).
            array_push($errors, ...\mod_vrroom\local\character\host::validate_character($c, $where));
            $silent = !array_key_exists('dialogue', $c) && room_characters::is_silent($c);
            if (array_key_exists('passing', $c) && (!$silent || !self::is_passing($c['passing']))) {
                $errors[] = get_string(
                    'scenecheck_passing',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_PASSING]
                );
            }
            if ($silent) {
                if (array_key_exists('tour', $c)) {
                    array_push($errors, ...tours::check($c['tour'], [], $where));
                }
                continue;
            }
            $dialogue = $c['dialogue'] ?? null;
            $lines = is_array($dialogue) ? ($dialogue['lines'] ?? null) : null;
            $start = is_array($dialogue) ? ($dialogue['start'] ?? null) : null;
            if (
                !is_array($lines) || !$lines || array_is_list($lines) || count($lines) > self::MAX_LINES
                    || (!is_string($start) && !is_array($start)) || (is_string($start) && !isset($lines[$start]))
            ) {
                $errors[] = get_string(
                    'scenecheck_dialogue_lines_most_start',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_LINES]
                );
                continue;
            }
            if (is_array($start)) {
                // Starts by condition (DESIGN-airport-round §5): [{when, line}, ..., {line}], the first that holds.
                $starts = conditions::check_choices($start, "{$where}.dialogue.start", $errors, $context);
                foreach ($starts as $s => $entry) {
                    $unknown = array_diff(array_keys($entry), ['when', 'line']);
                    if (!is_string($entry['line'] ?? null) || !isset($lines[$entry['line']]) || $unknown) {
                        $errors[] = get_string(
                            'scenecheck_dialogue_start_when_line',
                            'mod_vrroom',
                            (object)['where' => $where, 'start' => $s]
                        );
                    }
                }
            }
            foreach ($lines as $lineid => $line) {
                $at = "{$where}.dialogue.lines.{$lineid}";
                if (!self::is_id((string)$lineid) || !is_array($line) || !$text($line['text'] ?? null)) {
                    $errors[] = get_string('scenecheck_line_id_text', 'mod_vrroom', $at);
                    continue;
                }
                if (isset($line['gesture']) && !in_array($line['gesture'], self::GESTURES, true)) {
                    $errors[] = get_string(
                        'scenecheck_gesture_one',
                        'mod_vrroom',
                        (object)['at' => $at, 'list' => implode(', ', self::GESTURES)]
                    );
                }
                if (array_key_exists('point', $line) && !self::pointable($line['point'], $context['pointable'] ?? [])) {
                    // What the line's point gesture points at (characters.js pointOptions()).
                    $errors[] = get_string('scenecheck_line_point', 'mod_vrroom', $at);
                }
                if (
                    array_key_exists('lead', $line)
                    && ($line['lead'] !== true || ($line['gesture'] ?? null) !== 'point' || !is_string($line['point'] ?? null))
                ) {
                    // Leading the way: they walk the visitor to what the line points at (a site without it just points).
                    $errors[] = get_string('scenecheck_line_lead', 'mod_vrroom', $at);
                }
                if (array_key_exists('glitch', $line)) {
                    $glitch = $line['glitch'];
                    if (
                        !is_array($glitch) || !in_array($glitch['kind'] ?? null, self::GLITCHES, true)
                            || !$text($glitch['text'] ?? null) || trim($glitch['text']) === ''
                            || array_diff(array_keys($glitch), ['kind', 'text', 'lang'])
                            || (array_key_exists('lang', $glitch)
                                && (!is_string($glitch['lang']) || !preg_match(self::GLITCH_LANG_PATTERN, $glitch['lang'])))
                    ) {
                        $errors[] = get_string(
                            'scenecheck_line_glitch',
                            'mod_vrroom',
                            (object)['at' => $at, 'list' => implode(', ', self::GLITCHES)]
                        );
                    } else if (!self::may_count(['counts' => counted::ASK_AGAIN, 'next' => (string)$lineid], $c, $lines)) {
                        // Asking for the line again counts by that name.
                        $errors[] = get_string('scenecheck_line_glitch_name', 'mod_vrroom', $at);
                    }
                }
                if (array_key_exists('asks', $line) && !self::asks_well($line)) {
                    // A question asked in the talk (talkquestion.js): graded by the question engine, on by right or wrong.
                    $errors[] = get_string('scenecheck_line_asks', 'mod_vrroom', $at);
                    continue;
                }
                $replies = $line['replies'] ?? [];
                if (!is_array($replies) || !array_is_list($replies) || count($replies) > self::MAX_REPLIES) {
                    $errors[] = get_string(
                        'scenecheck_replies_list_most',
                        'mod_vrroom',
                        (object)['at' => $at, 'max' => self::MAX_REPLIES]
                    );
                    continue;
                }
                foreach ($replies as $r => $reply) {
                    $next = $reply['next'] ?? null;
                    $end = $reply['end'] ?? null;
                    $leads = ((is_string($next) && isset($lines[$next])) xor (is_string($end) && self::is_id($end)));
                    if (!is_array($reply) || !$text($reply['text'] ?? null) || !$leads) {
                        $errors[] = get_string(
                            'scenecheck_replies_text_lead_line',
                            'mod_vrroom',
                            (object)['at' => $at, 'reply' => $r]
                        );
                        continue;
                    }
                    // What the student is told of the ending.
                    if (
                        array_key_exists('title', $reply) && (!is_string($end) || !is_string($reply['title'])
                            || \core_text::strlen($reply['title']) > self::MAX_ENDING_TITLE)
                    ) {
                        $errors[] = get_string(
                            'scenecheck_replies_title',
                            'mod_vrroom',
                            (object)['at' => $at, 'reply' => $r, 'max' => self::MAX_ENDING_TITLE]
                        );
                    }
                    // Offered only while a condition holds, or while an item to show is held (DESIGN-carry-and-show §2).
                    if (array_key_exists('when', $reply)) {
                        conditions::check($reply['when'], "{$at}.replies[{$r}].when", $errors, $context);
                    }
                    if (array_key_exists('counts', $reply) && !self::may_count($reply, $c, $lines)) {
                        $errors[] = get_string(
                            'scenecheck_replies_counts',
                            'mod_vrroom',
                            (object)['at' => $at, 'reply' => $r]
                        );
                    }
                    if (array_key_exists('show', $reply)) {
                        $roomitems = $context['items'] ?? [];
                        if (!is_string($reply['show']) || !isset($roomitems[$reply['show']])) {
                            $errors[] = get_string(
                                'scenecheck_replies_show_name_item',
                                'mod_vrroom',
                                (object)['at' => $at, 'reply' => $r]
                            );
                        }
                    }
                }
            }
            // An ending the server checks the ways to (DESIGN-carry-and-show §3): not too many ways to keep apart.
            $paths = \mod_vrroom\local\graph\evaluator::dialogue_paths($dialogue);
            if ($paths !== null && $paths['overflow']) {
                $errors[] = get_string(
                    'scenecheck_dialogue_more_than_different',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => \mod_vrroom\local\graph\evaluator::MAX_PATHS]
                );
            }
            if (array_key_exists('tour', $c)) {
                // A guided tour through lines of this conversation (tours).
                array_push($errors, ...tours::check($c['tour'], $lines, $where));
            }
        }
    }

    /**
     * Whether a line that asks a question is whole: a slot, and one way on after a right and one after a wrong answer, with
     * nothing else on them (where they lead is checked as for any reply).
     *
     * @param array $line the line
     * @return bool
     */
    private static function asks_well(array $line): bool {
        $replies = $line['replies'] ?? null;
        if (!is_int($line['asks']) || $line['asks'] < 1 || array_key_exists('glitch', $line) || !is_array($replies)) {
            return false;
        }
        foreach ($replies as $reply) {
            if (!is_array($reply) || array_diff(array_keys($reply), ['on', 'text', 'next', 'end', 'title'])) {
                return false;
            }
        }
        return array_column($replies, 'on') === self::ASKS && count($replies) === count(self::ASKS);
    }

    /**
     * Whether a reply's "counts" can be recorded: it goes on to a line, and its name is no ending's of the same person.
     *
     * @param array $reply the reply
     * @param array $character the character
     * @param array $lines the conversation's lines
     * @return bool
     */
    private static function may_count(array $reply, array $character, array $lines): bool {
        $name = $reply['counts'];
        if (!is_string($name) || !preg_match(counted::PATTERN, $name) || !is_string($reply['next'] ?? null)) {
            return false;
        }
        $ends = array_merge(
            \mod_vrroom\local\editor\editor_manager::dialogue_endings(['lines' => $lines]),
            \mod_vrroom\local\character\host::SERVER_ENDINGS
        );
        return !in_array($name, array_map('strval', $ends), true)
            && self::is_id((is_string($character['id'] ?? null) ? $character['id'] : '') . '-' . $name);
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
            return [get_string('scenecheck_activity_needs_least_1', 'mod_vrroom')];
        }

        $errors = [];
        $sceneids = [];
        $spawnsbyscene = [];
        $owners = [];
        foreach ($scenes as $i => $scene) {
            if (!is_array($scene)) {
                $errors[] = get_string('scenecheck_scenes_object', 'mod_vrroom', $i);
                continue;
            }
            foreach (self::validate($scene) as $error) {
                $errors[] = get_string('scenecheck_scenes_error', 'mod_vrroom', (object)['index' => $i, 'error' => $error]);
            }
            $sceneid = $scene['id'] ?? null;
            if (self::is_id($sceneid)) {
                if (isset($sceneids[$sceneid])) {
                    $errors[] = get_string('scenecheck_room_id_used_twice', 'mod_vrroom', $sceneid);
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
                $errors[] = get_string('scenecheck_id_used_more_than', 'mod_vrroom', $id);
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
                    $errors[] = get_string(
                        'scenecheck_scenes_interactables_target_does',
                        'mod_vrroom',
                        (object)['index' => $i, 'entry' => $j]
                    );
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
            $errors[] = get_string('scenecheck_environment_missing', 'mod_vrroom');
            return;
        }
        $type = $environment['type'] ?? null;
        if ($type === 'preset') {
            if (!is_string($environment['preset'] ?? null) || presets::get($environment['preset']) === null) {
                $errors[] = get_string('scenecheck_environment_preset_known_preset', 'mod_vrroom');
            }
            $shape = $environment['shape'] ?? null;
            if (!is_array($shape) || !in_array($shape['kind'] ?? null, self::SHAPE_KINDS, true)) {
                $errors[] = get_string('scenecheck_environment_shape_kind_one', 'mod_vrroom', implode(', ', self::SHAPE_KINDS));
            }
        } else if ($type === 'model') {
            self::check_file($environment['file'] ?? null, ['environment', 'assets'], 'environment.file', $errors);
        } else if ($type === 'pack') {
            // Shape only: whether the pack is installed is never checked here, so an activity restored
            // onto a site without the pack stays loadable and editable (it falls back to a plain hall).
            $pack = $environment['pack'] ?? null;
            if (!is_string($pack) || !\core_component::is_valid_plugin_name(environment_registry::PLUGINTYPE, $pack)) {
                $errors[] = get_string('scenecheck_environment_pack_room_pack', 'mod_vrroom');
            }
            $room = $environment['room'] ?? null;
            if (!is_string($room) || preg_match(environment_registry::ROOM_PATTERN, $room) !== 1) {
                $errors[] = get_string('scenecheck_environment_room_id', 'mod_vrroom');
            }
            if (!array_key_exists('bounds', $environment)) {
                $errors[] = get_string('scenecheck_environment_bounds_required_room', 'mod_vrroom');
            }
            if (array_key_exists('file', $environment)) {
                $errors[] = get_string('scenecheck_environment_file_allowed_room', 'mod_vrroom');
            }
        } else if ($type === 'panorama') {
            self::check_file($environment['file'] ?? null, ['environment', 'assets'], 'environment.file', $errors);
            if (
                array_key_exists('northoffset', $environment)
                    && (!self::is_number($environment['northoffset']) || abs($environment['northoffset']) > 180)
            ) {
                $errors[] = get_string('scenecheck_environment_northoffset_number_180', 'mod_vrroom');
            }
            foreach (self::PANORAMA_FORBIDDEN_KEYS as $key) {
                if (array_key_exists($key, $environment)) {
                    $errors[] = get_string('scenecheck_environment_allowed_360_photo', 'mod_vrroom', $key);
                }
            }
            if (array_key_exists('sky', $environment) && !self::is_colour($environment['sky'])) {
                $errors[] = get_string('scenecheck_environment_sky_rrggbb_colour', 'mod_vrroom');
            }
            // Bounds, lights and shape were reported above, so the shared checks below are skipped.
            return;
        } else {
            $errors[] = get_string('scenecheck_environment_type_preset_model', 'mod_vrroom');
        }
        if (array_key_exists('sky', $environment) && !self::is_colour($environment['sky'])) {
            $errors[] = get_string('scenecheck_environment_sky_rrggbb_colour', 'mod_vrroom');
        }
        // False: the room's own sun or moon is left out.
        $disc = $environment['disc'] ?? false;
        if ($disc !== false && !sky_disc::is_valid($disc)) {
            $errors[] = get_string('scenecheck_environment_disc', 'mod_vrroom');
        }
        if (array_key_exists('bounds', $environment)) {
            $bounds = $environment['bounds'];
            if (!is_array($bounds)) {
                $errors[] = get_string('scenecheck_environment_bounds_object', 'mod_vrroom');
            } else {
                $okmin = self::check_vector($bounds['min'] ?? null, 'environment.bounds.min', $errors);
                $okmax = self::check_vector($bounds['max'] ?? null, 'environment.bounds.max', $errors);
                if ($okmin && $okmax && ($bounds['min'][0] > $bounds['max'][0] || $bounds['min'][2] > $bounds['max'][2])) {
                    $errors[] = get_string('scenecheck_environment_bounds_min_exceed', 'mod_vrroom');
                }
            }
        }
        if (array_key_exists('lights', $environment)) {
            if (!is_array($environment['lights']) || !array_is_list($environment['lights'])) {
                $errors[] = get_string('scenecheck_environment_lights_list', 'mod_vrroom');
            } else {
                foreach ($environment['lights'] as $i => $light) {
                    if (!is_array($light) || !in_array($light['type'] ?? null, ['ambient', 'directional', 'hemisphere'], true)) {
                        $errors[] = get_string('scenecheck_environment_lights_type_ambient', 'mod_vrroom', $i);
                        continue;
                    }
                    if (array_key_exists('position', $light)) {
                        self::check_vector($light['position'], "environment.lights[{$i}].position", $errors);
                    }
                    if (array_key_exists('intensity', $light) && !self::is_number($light['intensity'])) {
                        $errors[] = get_string('scenecheck_environment_lights_intensity_finite', 'mod_vrroom', $i);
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
            $errors[] = get_string('scenecheck_must_be_object', 'mod_vrroom', $where);
            return;
        }
        $yaw = $placement['yaw'] ?? null;
        if (!self::is_number($yaw) || abs($yaw) > self::PLACEMENT_MAX_YAW) {
            $errors[] = get_string('scenecheck_yaw_number_180_180', 'mod_vrroom', $where);
        }
        $pitch = $placement['pitch'] ?? null;
        if (!self::is_number($pitch) || abs($pitch) > self::PLACEMENT_MAX_PITCH) {
            $errors[] = get_string('scenecheck_pitch_number_85_85', 'mod_vrroom', $where);
        }
        if (array_key_exists('distance', $placement)) {
            $distance = $placement['distance'];
            if (
                !self::is_number($distance) || $distance < self::PLACEMENT_MIN_DISTANCE
                    || $distance > self::PLACEMENT_MAX_DISTANCE
            ) {
                $errors[] = get_string('scenecheck_distance_number_0_5', 'mod_vrroom', $where);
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
            $errors[] = get_string('scenecheck_must_be_object', 'mod_vrroom', $where);
            return;
        }
        foreach (['title', 'text'] as $key) {
            if (array_key_exists($key, $content) && !is_string($content[$key])) {
                $errors[] = get_string('scenecheck_key_string', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
            }
        }
        if (array_key_exists('textformat', $content) && !is_string($content['textformat'])) {
            $errors[] = get_string('scenecheck_textformat_string', 'mod_vrroom', $where);
        }
        if (array_key_exists('question', $content) && $content['question'] !== null) {
            if (!is_int($content['question']) || $content['question'] < 1) {
                $errors[] = get_string('scenecheck_question_null_integer_least', 'mod_vrroom', $where);
            }
        }
        if (array_key_exists('media', $content)) {
            if (!is_array($content['media']) || !array_is_list($content['media'])) {
                $errors[] = get_string('scenecheck_media_list', 'mod_vrroom', $where);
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
            $errors[] = get_string('scenecheck_file_reference', 'mod_vrroom', $where);
            return false;
        }
        $ok = true;
        if (!in_array($file['area'] ?? null, $areas, true)) {
            $errors[] = get_string(
                'scenecheck_area_one',
                'mod_vrroom',
                (object)['where' => $where, 'list' => implode(', ', $areas)]
            );
            $ok = false;
        }
        if (!is_int($file['itemid'] ?? null) || $file['itemid'] < 0) {
            $errors[] = get_string('scenecheck_itemid_integer_least_0', 'mod_vrroom', $where);
            $ok = false;
        }
        $path = $file['filepath'] ?? null;
        if (!is_string($path) || !str_starts_with($path, '/') || !str_ends_with($path, '/') || str_contains($path, '..')) {
            $errors[] = get_string('scenecheck_filepath_start_end', 'mod_vrroom', $where);
            $ok = false;
        }
        $name = $file['filename'] ?? null;
        if (!is_string($name) || $name === '' || $name === '.' || str_contains($name, '/')) {
            $errors[] = get_string('scenecheck_filename_missing_invalid', 'mod_vrroom', $where);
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
            $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', $where);
            return false;
        }
        foreach ($vector as $component) {
            if (!self::is_number($component)) {
                $errors[] = get_string('scenecheck_3_finite_numbers', 'mod_vrroom', $where);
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
