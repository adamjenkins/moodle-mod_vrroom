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
 * The server's check of an activity's own cut scenes (dev-docs mavr/moodle-mod_vrroom DESIGN-cutscene-editor.md, "The
 * contract (pinned 2026-12-14)"): scene key cutscenes [{id, title, script}], each script the v2 schema that
 * runtime/builtin/amd/src/cutscene.js validateScript() plays (a superset of the airport's THROWN_OUT).
 *
 * Every name a script uses is checked against the scene (its characters and objects) and, when the room is an installed
 * pack room, against the room's places and cameras (as room_screens does for screens); otherwise only their shape.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class cutscene_script {
    /** @var string[] The built-in cut scenes (cutscene.js registry): an activity's own scene may not take these names. */
    public const BUILTINS = ['airport-thrown-out'];
    /** @var int Most cut scenes of an activity's scene. */
    public const MAX_CUTSCENES = 20;
    /** @var int Longest cut scene id, in characters. */
    public const MAX_ID = 64;
    /** @var int Longest title, in characters. */
    public const MAX_TITLE = 100;
    /** @var int Longest line a figure says, in characters. */
    public const MAX_SAY = 300;
    /** @var int Most figures a script moves or cues. */
    public const MAX_FIGURES = 12;
    /** @var int Most moves of a script. */
    public const MAX_MOVES = 60;
    /** @var int Most cues of a script. */
    public const MAX_CUES = 80;
    /** @var int Most shots of a script. */
    public const MAX_SHOTS = 30;
    /** @var int Latest time in a script, in ms from its start. */
    public const MAX_TIME = 60000;
    /** @var string Pattern of a mark or dir name. */
    public const NAME_PATTERN = '/^[a-z][a-z0-9_]{0,31}$/';
    /** @var string[] Names no mark may take: the marks always there (start, post) and the figures. */
    public const RESERVED_MARKS = ['start', 'post', 'visitor', 'guards'];
    /** @var string[] The doorway's ways (they need the room's doors). */
    public const DOORWAY_DIRS = ['hall', 'out'];
    /** @var string[] The kinds of place a mark may name. */
    public const PLACE_KINDS = ['spawn', 'spot', 'anchor', 'roleplay', 'zone'];
    /** @var string[] The poses of a cue's act (VR Avatar avatarmotion ACTIONS). */
    public const ACTIONS = ['armhold', 'push', 'fall', 'standup', 'heldwalk', 'shove', 'stumble'];
    /** @var string[] The gestures of a cue's gesture (avatarmotion GESTURES). */
    public const GESTURES = scene_validator::GESTURES;
    /** @var string[] The moves of a cue's dance (avatarmotion MOVES). */
    public const MOVES = ['wave', 'hattip', 'dab', 'horseride', 'macarena', 'letters', 'chicken', 'zombie', 'moonwalk',
        'twist', 'runningman', 'charleston', 'cancan', 'sprinkler', 'robot', 'disco', 'shuffle', 'spin', 'jump'];
    /** @var string[] The doorway shots (they need the room's doors). */
    public const SHOTS = ['grab', 'walk', 'outside', 'shove'];
    /** @var string[] What a door cue does. */
    public const DOOR_ACTIONS = ['open', 'close', 'shut'];
    /** @var string[] The keys of a script. name is the built-in scripts' own name (THROWN_OUT keeps it). */
    public const KEYS = ['title', 'name', 'needs', 'marks', 'dirs', 'guardsout', 'moves', 'cues', 'shots'];
    /** @var array The keys a cue of each kind may have besides at and when. */
    public const CUE_KEYS = [
        'act' => ['who', 'target'],
        'gesture' => ['who', 'target'],
        'dance' => ['who'],
        'say' => ['who'],
        'door' => ['instant'],
        'end' => [],
    ];

    /**
     * The problems in a cut scene's script, or [] when it can be stored and played.
     *
     * @param mixed $script the script (decoded JSON, objects as arrays)
     * @param array $context what its names may name: characters [id => true], places [kind => [name => true]] for
     *     spawn, spot, anchor, roleplay and zone, cameras [name => true], objects [id => true], and known (bool:
     *     whether the room's places and cameras are known; when false only their shape is checked)
     * @return string[] errors, each starting with where it is in the script
     */
    public static function errors(mixed $script, array $context): array {
        if (!self::is_map($script) || $script === []) {
            return ['the script must be an object'];
        }
        $errors = [];
        $known = !empty($context['known']);
        $characters = is_array($context['characters'] ?? null) ? $context['characters'] : [];
        foreach (array_keys($script) as $key) {
            if (!in_array($key, self::KEYS, true)) {
                $errors[] = "{$key} is not a key of a script";
            }
        }
        if (array_key_exists('title', $script) && !self::is_text($script['title'], self::MAX_TITLE)) {
            $errors[] = 'title must be text of at most ' . self::MAX_TITLE . ' characters';
        }
        if (array_key_exists('name', $script) && !self::is_text($script['name'], self::MAX_ID)) {
            $errors[] = 'name must be text of at most ' . self::MAX_ID . ' characters';
        }

        // What the room must have: its cameras by name and how many doors.
        $needs = $script['needs'] ?? null;
        $cameras = [];
        $doors = null;
        if (!self::is_map($needs) || !is_array($needs['cameras'] ?? null) || !array_is_list($needs['cameras'])) {
            $errors[] = 'needs must be {cameras: [names], doors}';
        } else {
            foreach ($needs['cameras'] as $i => $camera) {
                if (!is_string($camera) || preg_match(environment_registry::SLOT_NAME_PATTERN, $camera) !== 1) {
                    $errors[] = "needs.cameras[{$i}] is not a camera name";
                } else if ($known && !isset($context['cameras'][$camera])) {
                    $errors[] = "needs.cameras[{$i}] names no camera of the room";
                } else {
                    $cameras[$camera] = true;
                }
            }
            foreach (array_keys($needs) as $key) {
                if (!in_array($key, ['cameras', 'doors'], true)) {
                    $errors[] = "needs.{$key} is not a key of needs";
                }
            }
        }
        if (self::is_map($needs) && is_int($needs['doors'] ?? null) && $needs['doors'] >= 0) {
            $doors = $needs['doors'];
        } else if (self::is_map($needs)) {
            $errors[] = 'needs.doors must be a whole number from 0';
        }
        // What uses the room's doors (marks along and walk, the ways hall and out, door cues, doorway shots).
        $doorway = [];

        $figure = function ($value, bool $guards = true) use ($characters): bool {
            return $value === 'visitor' || ($guards && $value === 'guards')
                || (is_string($value) && $value !== 'guards' && isset($characters[$value]));
        };

        // Marks: points worked out as the scene starts.
        $marks = [];
        $rawmarks = $script['marks'] ?? null;
        if (!self::is_map($rawmarks)) {
            $errors[] = 'marks must be an object of named points';
            $rawmarks = [];
        }
        foreach ($rawmarks as $name => $mark) {
            $where = "marks.{$name}";
            $name = (string)$name;
            if (preg_match(self::NAME_PATTERN, $name) !== 1 || in_array($name, self::RESERVED_MARKS, true)) {
                $errors[] = "{$where}: a mark's name is a-z, 0-9 and _, from a letter, at most 32 characters, and not "
                    . implode(', ', self::RESERVED_MARKS);
                continue;
            }
            if (isset($characters[$name])) {
                $errors[] = "{$where}: a mark may not take the id of a person of the scene";
                continue;
            }
            $marks[$name] = true;
            self::check_mark($mark, $where, $context, $known, $doorway, $errors);
        }
        $ismark = fn($value) => is_string($value) && ($value === 'start' || isset($marks[$value]));

        // Named ways: from one mark or figure to another (the doorway's hall and out need no definition).
        $dirs = [];
        $rawdirs = $script['dirs'] ?? [];
        if (!self::is_map($rawdirs)) {
            $errors[] = 'dirs must be an object of named ways';
            $rawdirs = [];
        }
        $ref = fn($value) => $ismark($value) || $figure($value, false);
        foreach ($rawdirs as $name => $dir) {
            $where = "dirs.{$name}";
            $name = (string)$name;
            if (preg_match(self::NAME_PATTERN, $name) !== 1 || in_array($name, self::DOORWAY_DIRS, true)) {
                $errors[] = "{$where}: a way's name is a-z, 0-9 and _, from a letter, at most 32 characters, and not "
                    . implode(' or ', self::DOORWAY_DIRS);
                continue;
            }
            $dirs[$name] = true;
            if (!self::is_map($dir) || $dir === [] || array_diff(array_keys($dir), ['from', 'to'])) {
                $errors[] = "{$where} must be {from, to}";
                continue;
            }
            foreach (['from', 'to'] as $end) {
                if (!$ref($dir[$end] ?? null)) {
                    $errors[] = "{$where}.{$end} names no mark or person of the scene (not the guards)";
                }
            }
        }
        $way = function ($value, string $where) use ($dirs, &$doorway, &$errors): void {
            if (in_array($value, self::DOORWAY_DIRS, true)) {
                $doorway[] = $where;
            } else if (!is_string($value) || !isset($dirs[$value])) {
                $errors[] = "{$where} names no way (hall, out or one of dirs)";
            }
        };

        if (array_key_exists('guardsout', $script) && !self::is_time($script['guardsout'])) {
            $errors[] = 'guardsout must be a time from 0 to ' . self::MAX_TIME . ' ms';
        }

        // Moves: who goes where, over when, facing which way.
        $figures = [];
        $fromzero = [];
        $moves = $script['moves'] ?? null;
        if (!is_array($moves) || !array_is_list($moves) || count($moves) > self::MAX_MOVES) {
            $errors[] = 'moves must be a list of at most ' . self::MAX_MOVES . ' moves';
            $moves = [];
        }
        foreach ($moves as $i => $move) {
            $where = "moves[{$i}]";
            if (!self::is_map($move) || $move === []) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            foreach (array_keys($move) as $key) {
                if (!in_array($key, ['who', 'from', 'to', 'over', 'path', 'face'], true)) {
                    $errors[] = "{$where}.{$key} is not a key of a move";
                }
            }
            if (!$figure($move['who'] ?? null)) {
                $errors[] = "{$where}.who is not a person of the scene";
            } else {
                $figures[$move['who']] = true;
                if (($move['from'] ?? null) === 0 || ($move['from'] ?? null) === 0.0) {
                    $fromzero[$move['who']] = true;
                }
            }
            self::check_span($move, $where, $errors);
            if (array_key_exists('over', $move) && (!self::is_time($move['over']) || $move['over'] <= 0)) {
                $errors[] = "{$where}.over must be a time above 0, at most " . self::MAX_TIME . ' ms';
            }
            $path = $move['path'] ?? null;
            if (!is_array($path) || !array_is_list($path) || count($path) < 1 || count($path) > 2) {
                $errors[] = "{$where}.path must have one or two points";
            } else {
                foreach ($path as $j => $point) {
                    $at = "{$where}.path[{$j}]";
                    if (is_string($point)) {
                        if ($point !== 'post' && !$ismark($point)) {
                            $errors[] = "{$at} names no mark";
                        }
                    } else if (self::is_map($point) && array_key_exists('beside', $point)) {
                        if (array_diff(array_keys($point), ['beside', 'dir', 'side'])) {
                            $errors[] = "{$at} must be {beside, dir, side}";
                        }
                        $beside = $point['beside'];
                        if (!$ismark($beside) && !$figure($beside, false)) {
                            $errors[] = "{$at}.beside names no mark or person of the scene (not the guards)";
                        }
                        $way($point['dir'] ?? null, "{$at}.dir");
                        if (array_key_exists('side', $point) && !in_array($point['side'], [1, -1], true)) {
                            $errors[] = "{$at}.side must be 1 or -1";
                        }
                    } else if (self::is_map($point) && array_key_exists('stumble', $point)) {
                        if (array_diff(array_keys($point), ['stumble', 'dir'])) {
                            $errors[] = "{$at} must be {stumble, dir}";
                        }
                        if (!$ismark($point['stumble'])) {
                            $errors[] = "{$at}.stumble names no mark";
                        }
                        $way($point['dir'] ?? null, "{$at}.dir");
                    } else {
                        $errors[] = "{$at} must be a mark, post, {beside, dir} or {stumble, dir}";
                    }
                }
            }
            $face = $move['face'] ?? null;
            if (is_string($face)) {
                $way($face, "{$where}.face");
            } else if (self::is_map($face) && count($face) === 1) {
                $kind = (string)array_key_first($face);
                if (in_array($kind, ['turn', 'going', 'back'], true)) {
                    $way($face[$kind], "{$where}.face.{$kind}");
                } else if ($kind === 'towards') {
                    if (!$ismark($face['towards']) && !$figure($face['towards'], false)) {
                        $errors[] = "{$where}.face.towards names no mark or person of the scene (not the guards)";
                    }
                } else {
                    $errors[] = "{$where}.face must be a way, {turn}, {going}, {back} or {towards}";
                }
            } else {
                $errors[] = "{$where}.face must be a way, {turn}, {going}, {back} or {towards}";
            }
        }
        if (!isset($fromzero['visitor'])) {
            $errors[] = 'moves: the visitor needs a move from 0';
        }
        foreach (array_keys($figures) as $who) {
            if (!isset($fromzero[$who])) {
                $errors[] = "moves: {$who} moves, so needs a move from 0";
            }
        }

        // Cues: what happens when.
        $ends = 0;
        $cues = $script['cues'] ?? null;
        if (!is_array($cues) || !array_is_list($cues) || count($cues) > self::MAX_CUES) {
            $errors[] = 'cues must be a list of at most ' . self::MAX_CUES . ' cues';
            $cues = [];
        }
        foreach ($cues as $i => $cue) {
            $where = "cues[{$i}]";
            if (!self::is_map($cue) || $cue === []) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            if (!self::is_time($cue['at'] ?? null)) {
                $errors[] = "{$where}.at must be a time from 0 to " . self::MAX_TIME . ' ms';
            }
            if (array_key_exists('when', $cue) && !in_array($cue['when'], ['before', 'after'], true)) {
                $errors[] = "{$where}.when must be before or after";
            }
            $kinds = array_values(array_intersect(array_keys(self::CUE_KEYS), array_keys($cue)));
            if (count($kinds) !== 1) {
                $errors[] = "{$where} must be one of " . implode(', ', array_keys(self::CUE_KEYS));
                continue;
            }
            $kind = $kinds[0];
            foreach (array_keys($cue) as $key) {
                if ($key !== $kind && !in_array($key, ['at', 'when'], true) && !in_array($key, self::CUE_KEYS[$kind], true)) {
                    $errors[] = "{$where}.{$key} is not a key of a {$kind} cue";
                }
            }
            $value = $cue[$kind];
            if (in_array($kind, ['act', 'gesture', 'dance', 'say'], true)) {
                $who = $cue['who'] ?? ($kind === 'say' ? 'visitor' : null);
                if (!$figure($who)) {
                    $errors[] = "{$where}.who is not a person of the scene";
                } else {
                    $figures[$who] = true;
                }
            }
            switch ($kind) {
                case 'act':
                    if (!in_array($value, self::ACTIONS, true)) {
                        $errors[] = "{$where}.act must be one of " . implode(', ', self::ACTIONS);
                    }
                    if (array_key_exists('target', $cue) && !$figure($cue['target'])) {
                        $errors[] = "{$where}.target is not a person of the scene";
                    }
                    break;
                case 'gesture':
                    if (!in_array($value, self::GESTURES, true)) {
                        $errors[] = "{$where}.gesture must be one of " . implode(', ', self::GESTURES);
                    }
                    if (array_key_exists('target', $cue) && !$ismark($cue['target']) && !$figure($cue['target'])) {
                        $errors[] = "{$where}.target names no mark or person of the scene";
                    }
                    break;
                case 'dance':
                    if (!in_array($value, self::MOVES, true)) {
                        $errors[] = "{$where}.dance must be one of " . implode(', ', self::MOVES);
                    }
                    break;
                case 'say':
                    $ok = $value === 'line' || (self::is_map($value) && array_keys($value) === ['text']
                        && self::is_text($value['text'], self::MAX_SAY) && trim($value['text']) !== '');
                    if (!$ok) {
                        $errors[] = "{$where}.say must be 'line' (the rule's line) or {text} of at most "
                            . self::MAX_SAY . ' characters';
                    }
                    break;
                case 'door':
                    if (!in_array($value, self::DOOR_ACTIONS, true)) {
                        $errors[] = "{$where}.door must be " . implode(', ', self::DOOR_ACTIONS);
                    }
                    if (array_key_exists('instant', $cue) && !is_bool($cue['instant'])) {
                        $errors[] = "{$where}.instant must be true or false";
                    }
                    $doorway[] = "{$where}.door";
                    break;
                case 'end':
                    if ($value !== true) {
                        $errors[] = "{$where}.end must be true";
                    } else {
                        $ends++;
                    }
                    break;
            }
        }
        if ($ends !== 1) {
            $errors[] = 'cues: the script must have exactly one end cue ({end: true})';
        }
        if (count($figures) > self::MAX_FIGURES) {
            $errors[] = 'the script has ' . count($figures) . ' figures; at most ' . self::MAX_FIGURES;
        }

        // Shots: which camera films each stretch.
        $shots = $script['shots'] ?? null;
        if (!is_array($shots) || !array_is_list($shots) || count($shots) > self::MAX_SHOTS) {
            $errors[] = 'shots must be a list of at most ' . self::MAX_SHOTS . ' shots';
            $shots = [];
        }
        foreach ($shots as $i => $shot) {
            $where = "shots[{$i}]";
            if (!self::is_map($shot) || $shot === []) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            self::check_span($shot, $where, $errors);
            $kinds = array_values(array_intersect(['shot', 'camera', 'view'], array_keys($shot)));
            if (count($kinds) !== 1 || array_diff(array_keys($shot), ['from', 'to', $kinds[0]])) {
                $errors[] = "{$where} must be {from, to} and one of shot, camera or view";
                continue;
            }
            $value = $shot[$kinds[0]];
            switch ($kinds[0]) {
                case 'shot':
                    if (!in_array($value, self::SHOTS, true)) {
                        $errors[] = "{$where}.shot must be one of " . implode(', ', self::SHOTS);
                    } else {
                        $doorway[] = "{$where}.shot";
                    }
                    break;
                case 'camera':
                    if (!is_string($value) || !isset($cameras[$value])) {
                        $errors[] = "{$where}.camera names no camera of needs.cameras";
                    }
                    break;
                case 'view':
                    $look = self::is_map($value) ? ($value['look'] ?? null) : null;
                    $ok = self::is_map($value) && !array_diff(array_keys($value), ['position', 'look'])
                        && self::is_vector($value['position'] ?? null)
                        && (self::is_vector($look) || (self::is_map($look) && array_keys($look) === ['who']
                            && $figure($look['who'])));
                    if (!$ok) {
                        $errors[] = "{$where}.view must be {position: [x, y, z], look: [x, y, z] or {who: a person of "
                            . 'the scene}}';
                    }
                    break;
            }
        }

        if ($doors === 0) {
            foreach ($doorway as $where) {
                $errors[] = "{$where} uses the room's doors: needs.doors must be at least 1";
            }
        }
        return $errors;
    }

    /**
     * Check a scene's own cut scenes (scene key cutscenes): a list of at most MAX_CUTSCENES {id, title, script}, ids
     * unique, of CUTSCENE_PATTERN, at most MAX_ID characters and not a built-in's; each script checked by errors()
     * against the scene and, when known, the room.
     *
     * @param mixed $list the scene's cutscenes
     * @param array $scene the scene (its characters and objects)
     * @param array|null $def the room's definition when it is an installed pack room (room_of()), else null
     * @return string[] errors, each starting with cutscenes
     */
    public static function check_scene(mixed $list, array $scene, ?array $def): array {
        if (!is_array($list) || !array_is_list($list) || count($list) > self::MAX_CUTSCENES) {
            return ['cutscenes must be a list of at most ' . self::MAX_CUTSCENES . ' cut scenes'];
        }
        $errors = [];
        $context = self::context($scene, $def);
        $seen = [];
        foreach ($list as $i => $entry) {
            $where = "cutscenes[{$i}]";
            if (!self::is_map($entry) || $entry === []) {
                $errors[] = "{$where}: not an object";
                continue;
            }
            foreach (array_keys($entry) as $key) {
                if (!in_array($key, ['id', 'title', 'script'], true)) {
                    $errors[] = "{$where}.{$key} is not a key of a cut scene";
                }
            }
            $id = $entry['id'] ?? null;
            if (
                !is_string($id) || preg_match(scene_validator::CUTSCENE_PATTERN, $id) !== 1
                    || strlen($id) > self::MAX_ID
            ) {
                $errors[] = "{$where}.id must be a name of a-z, 0-9 and -, at most " . self::MAX_ID . ' characters';
            } else if (in_array($id, self::BUILTINS, true)) {
                $errors[] = "{$where}.id \"{$id}\" is the name of a built-in cut scene";
            } else if (isset($seen[$id])) {
                $errors[] = "{$where}.id \"{$id}\" is not unique";
            } else {
                $seen[$id] = true;
            }
            if (!self::is_text($entry['title'] ?? null, self::MAX_TITLE)) {
                $errors[] = "{$where}.title must be text of at most " . self::MAX_TITLE . ' characters';
            }
            foreach (self::errors($entry['script'] ?? null, $context) as $error) {
                $errors[] = "{$where}.script.{$error}";
            }
        }
        return $errors;
    }

    /**
     * The ids of a scene's own cut scenes that a rule's reset.cutscene may name (those of the right shape).
     *
     * @param mixed $list the scene's cutscenes
     * @return string[]
     */
    public static function ids_of(mixed $list): array {
        $ids = [];
        foreach (is_array($list) ? $list : [] as $entry) {
            $id = is_array($entry) ? ($entry['id'] ?? null) : null;
            if (is_string($id) && preg_match(scene_validator::CUTSCENE_PATTERN, $id) === 1) {
                $ids[] = $id;
            }
        }
        return $ids;
    }

    /**
     * The room's definition when the scene's room is an installed pack room (then its places are known), else null:
     * as room_screens::names_of() finds it.
     *
     * @param mixed $environment a scene's environment block
     * @return array|null
     */
    public static function room_of(mixed $environment): ?array {
        if (!is_array($environment) || ($environment['type'] ?? null) !== 'pack') {
            return null;
        }
        if (!is_string($environment['pack'] ?? null) || !is_string($environment['room'] ?? null)) {
            return null;
        }
        return environment_registry::get_pack_room($environment['pack'], $environment['room']);
    }

    /**
     * What a scene's scripts may name (the context of errors()): the scene's characters and objects (interactables
     * and props), and the room's places and cameras when its definition is given.
     *
     * @param array $scene the scene
     * @param array|null $def the room's definition (room_of()), or null when the room is not known here
     * @return array the context
     */
    public static function context(array $scene, ?array $def): array {
        $ids = function ($list): array {
            $found = [];
            foreach (is_array($list) ? $list : [] as $entry) {
                $id = is_array($entry) ? ($entry['id'] ?? null) : null;
                if (is_string($id) && preg_match(scene_validator::ID_PATTERN, $id) === 1) {
                    $found[$id] = true;
                }
            }
            return $found;
        };
        $names = function ($list): array {
            $found = [];
            foreach (is_array($list) ? $list : [] as $entry) {
                $name = is_array($entry) ? ($entry['name'] ?? null) : null;
                if (is_string($name) && $name !== '') {
                    $found[$name] = true;
                }
            }
            return $found;
        };
        $places = $def !== null && is_array($def['places'] ?? null) ? $def['places'] : [];
        return [
            'characters' => $ids($scene['characters'] ?? []),
            'objects' => $ids($scene['interactables'] ?? []) + $ids($scene['props'] ?? []),
            'places' => [
                'spawn' => $names($places['spawns'] ?? []),
                'spot' => $names($places['spots'] ?? []),
                'anchor' => $names($def['anchors'] ?? []),
                'roleplay' => $names($def['roleplay'] ?? []),
                'zone' => $names($places['zones'] ?? []),
            ],
            'cameras' => $names($places['cameras'] ?? []),
            'known' => $def !== null,
        ];
    }

    /**
     * Check one mark: {along: m} or {walk: m} (the doorway's; they need the room's doors), {place: 'kind:name',
     * offset?: [x, z]} (a place of the room; roleplay:<name> may end in :a or :b, its side), {object: id, offset?}
     * (a scene object: its id alone, so id_paths can rename it) or {at: [x, y, z]}.
     *
     * @param mixed $mark the mark
     * @param string $where path for messages
     * @param array $context errors()'s context
     * @param bool $known whether the room's places are known
     * @param string[] $doorway what uses the room's doors, appended to
     * @param string[] $errors errors, appended to
     */
    private static function check_mark(
        mixed $mark,
        string $where,
        array $context,
        bool $known,
        array &$doorway,
        array &$errors
    ): void {
        $shape = "{$where} must be {along}, {walk}, {place, offset}, {object, offset} or {at}";
        if (!self::is_map($mark) || $mark === []) {
            $errors[] = $shape;
            return;
        }
        $keys = array_keys($mark);
        if ($keys === ['along'] || $keys === ['walk']) {
            if (!self::is_number($mark[$keys[0]]) || abs($mark[$keys[0]]) > scene_validator::MAX_COORDINATE) {
                $errors[] = "{$where}.{$keys[0]} must be metres";
            }
            $doorway[] = $where;
            return;
        }
        if ($keys === ['at']) {
            if (!self::is_vector($mark['at'])) {
                $errors[] = "{$where}.at must be [x, y, z]";
            }
            return;
        }
        $at = array_key_exists('place', $mark) ? 'place' : 'object';
        if (!array_key_exists($at, $mark) || array_diff($keys, [$at, 'offset'])) {
            $errors[] = $shape;
            return;
        }
        if (array_key_exists('offset', $mark)) {
            $offset = $mark['offset'];
            $metres = fn($v) => self::is_number($v) && abs($v) <= scene_validator::MAX_COORDINATE;
            $ok = is_array($offset) && array_is_list($offset) && count($offset) === 2
                && count(array_filter($offset, $metres)) === 2;
            if (!$ok) {
                $errors[] = "{$where}.offset must be [x, z]";
            }
        }
        if ($at === 'object') {
            if (!is_string($mark['object']) || !isset($context['objects'][$mark['object']])) {
                $errors[] = "{$where}.object names no object of the scene";
            }
            return;
        }
        $place = $mark['place'];
        $parts = is_string($place) ? explode(':', $place) : [];
        $kind = $parts[0] ?? '';
        $name = $parts[1] ?? '';
        $side = count($parts) === 3 && $kind === 'roleplay' && in_array($parts[2], ['a', 'b'], true);
        if (!in_array($kind, self::PLACE_KINDS, true) || (count($parts) !== 2 && !$side)) {
            $errors[] = "{$where}.place must be '<kind>:<name>', kind one of " . implode(', ', self::PLACE_KINDS)
                . " (roleplay:<name> may end in :a or :b)";
            return;
        }
        $pattern = $kind === 'roleplay' ? environment_registry::ROLEPLAY_NAME_PATTERN : environment_registry::SLOT_NAME_PATTERN;
        if (preg_match($pattern, $name) !== 1) {
            $errors[] = "{$where}.place is not a {$kind} name";
        } else if ($known && !isset($context['places'][$kind][$name])) {
            $errors[] = "{$where}.place names no {$kind} of the room";
        }
    }

    /**
     * Check a move's or shot's span: from and to times, from before to.
     *
     * @param array $entry the move or shot
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     */
    private static function check_span(array $entry, string $where, array &$errors): void {
        $from = $entry['from'] ?? null;
        $to = $entry['to'] ?? null;
        if (!self::is_time($from) || !self::is_time($to) || $from >= $to) {
            $errors[] = "{$where} needs from and to, times from 0 to " . self::MAX_TIME . ' ms, from before to';
        }
    }

    /**
     * Whether a value is a decoded JSON object (an array with keys; [] is the empty object).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_map(mixed $value): bool {
        return is_array($value) && ($value === [] || !array_is_list($value));
    }

    /**
     * Whether a value is text of at most so many characters.
     *
     * @param mixed $value
     * @param int $max most characters
     * @return bool
     */
    private static function is_text(mixed $value, int $max): bool {
        return is_string($value) && \core_text::strlen($value) <= $max;
    }

    /**
     * Whether a value is a finite number.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_number(mixed $value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float)$value);
    }

    /**
     * Whether a value is a time of a script: ms from 0 to MAX_TIME.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_time(mixed $value): bool {
        return self::is_number($value) && $value >= 0 && $value <= self::MAX_TIME;
    }

    /**
     * Whether a value is [x, y, z] in the room (finite, each at most MAX_COORDINATE from 0).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_vector(mixed $value): bool {
        return is_array($value) && array_is_list($value) && count($value) === 3
            && count(array_filter($value, fn($v) => self::is_number($v) && abs($v) <= scene_validator::MAX_COORDINATE)) === 3;
    }
}
