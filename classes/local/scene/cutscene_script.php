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
 * Its messages are the cutcheck_* lang strings that validateScript() returns too wherever the two check the same thing,
 * so a teacher sees one wording; tests/fixtures/cutscene/check-cases.json holds scripts both refuse alike.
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
            return [get_string('cutcheck_script_object', 'mod_vrroom')];
        }
        $errors = [];
        $known = !empty($context['known']);
        $characters = is_array($context['characters'] ?? null) ? $context['characters'] : [];
        foreach (array_keys($script) as $key) {
            if (!in_array($key, self::KEYS, true)) {
                $errors[] = get_string('cutcheck_key_script', 'mod_vrroom', $key);
            }
        }
        if (array_key_exists('title', $script) && !self::is_text($script['title'], self::MAX_TITLE)) {
            $errors[] = get_string('cutcheck_title_text_most_characters', 'mod_vrroom', self::MAX_TITLE);
        }
        if (array_key_exists('name', $script) && !self::is_text($script['name'], self::MAX_ID)) {
            $errors[] = get_string('cutcheck_name_text_most_characters', 'mod_vrroom', self::MAX_ID);
        }

        // What the room must have: its cameras by name and how many doors.
        $needs = $script['needs'] ?? null;
        $cameras = [];
        $doors = null;
        if (!self::is_map($needs) || !is_array($needs['cameras'] ?? null) || !array_is_list($needs['cameras'])) {
            $errors[] = get_string('cutcheck_needs_shape', 'mod_vrroom');
        } else {
            foreach ($needs['cameras'] as $i => $camera) {
                if (!is_string($camera) || preg_match(environment_registry::SLOT_NAME_PATTERN, $camera) !== 1) {
                    $errors[] = get_string('cutcheck_needs_cameras_camera_name', 'mod_vrroom', $i);
                } else if ($known && !isset($context['cameras'][$camera])) {
                    $errors[] = get_string('cutcheck_needs_cameras_names_camera', 'mod_vrroom', $i);
                } else {
                    $cameras[$camera] = true;
                }
            }
            foreach (array_keys($needs) as $key) {
                if (!in_array($key, ['cameras', 'doors'], true)) {
                    $errors[] = get_string('cutcheck_needs_key_needs', 'mod_vrroom', $key);
                }
            }
        }
        if (self::is_map($needs) && is_int($needs['doors'] ?? null) && $needs['doors'] >= 0) {
            $doors = $needs['doors'];
        } else if (self::is_map($needs)) {
            $errors[] = get_string('cutcheck_needs_doors_whole_number', 'mod_vrroom');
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
            $errors[] = get_string('cutcheck_marks_object_named_points', 'mod_vrroom');
            $rawmarks = [];
        }
        foreach ($rawmarks as $name => $mark) {
            $where = "marks.{$name}";
            $name = (string)$name;
            if (preg_match(self::NAME_PATTERN, $name) !== 1 || in_array($name, self::RESERVED_MARKS, true)) {
                $errors[] = get_string(
                    'cutcheck_mark_name',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', self::RESERVED_MARKS)]
                );
                continue;
            }
            if (isset($characters[$name])) {
                $errors[] = get_string('cutcheck_mark_may_take_id', 'mod_vrroom', $where);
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
            $errors[] = get_string('cutcheck_dirs_object_named_ways', 'mod_vrroom');
            $rawdirs = [];
        }
        $ref = fn($value) => $ismark($value) || $figure($value, false);
        foreach ($rawdirs as $name => $dir) {
            $where = "dirs.{$name}";
            $name = (string)$name;
            if (preg_match(self::NAME_PATTERN, $name) !== 1 || in_array($name, self::DOORWAY_DIRS, true)) {
                $errors[] = get_string(
                    'cutcheck_way_name',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(' or ', self::DOORWAY_DIRS)]
                );
                continue;
            }
            $dirs[$name] = true;
            if (!self::is_map($dir) || $dir === [] || array_diff(array_keys($dir), ['from', 'to'])) {
                $errors[] = get_string('cutcheck_from_to', 'mod_vrroom', $where);
                continue;
            }
            foreach (['from', 'to'] as $end) {
                if (!$ref($dir[$end] ?? null)) {
                    $errors[] = get_string(
                        'cutcheck_names_mark_person_scene',
                        'mod_vrroom',
                        (object)['where' => $where, 'end' => $end]
                    );
                }
            }
        }
        $way = function ($value, string $where) use ($dirs, &$doorway, &$errors): void {
            if (in_array($value, self::DOORWAY_DIRS, true)) {
                $doorway[] = $where;
            } else if (!is_string($value) || !isset($dirs[$value])) {
                $errors[] = get_string('cutcheck_names_way_hall_out', 'mod_vrroom', $where);
            }
        };

        if (array_key_exists('guardsout', $script) && !self::is_time($script['guardsout'])) {
            $errors[] = get_string('cutcheck_guardsout_time_0_ms', 'mod_vrroom', self::MAX_TIME);
        }

        // Moves: who goes where, over when, facing which way.
        $figures = [];
        $fromzero = [];
        $moves = $script['moves'] ?? null;
        if (!is_array($moves) || !array_is_list($moves) || count($moves) > self::MAX_MOVES) {
            $errors[] = get_string('cutcheck_moves_list_most_moves', 'mod_vrroom', self::MAX_MOVES);
            $moves = [];
        }
        foreach ($moves as $i => $move) {
            $where = "moves[{$i}]";
            if (!self::is_map($move) || $move === []) {
                $errors[] = get_string('cutcheck_object', 'mod_vrroom', $where);
                continue;
            }
            foreach (array_keys($move) as $key) {
                if (!in_array($key, ['who', 'from', 'to', 'over', 'path', 'face'], true)) {
                    $errors[] = get_string('cutcheck_key_move', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
                }
            }
            if (!$figure($move['who'] ?? null)) {
                $errors[] = get_string('cutcheck_who_person_scene', 'mod_vrroom', $where);
            } else {
                $figures[$move['who']] = true;
                if (($move['from'] ?? null) === 0 || ($move['from'] ?? null) === 0.0) {
                    $fromzero[$move['who']] = true;
                }
            }
            self::check_span($move, $where, $errors);
            if (array_key_exists('over', $move) && (!self::is_time($move['over']) || $move['over'] <= 0)) {
                $errors[] = get_string(
                    'cutcheck_over_time_above_0',
                    'mod_vrroom',
                    (object)['where' => $where, 'max' => self::MAX_TIME]
                );
            }
            $path = $move['path'] ?? null;
            if (!is_array($path) || !array_is_list($path) || count($path) < 1 || count($path) > 2) {
                $errors[] = get_string('cutcheck_path_one_two_points', 'mod_vrroom', $where);
            } else {
                foreach ($path as $j => $point) {
                    $at = "{$where}.path[{$j}]";
                    if (is_string($point)) {
                        if ($point !== 'post' && !$ismark($point)) {
                            $errors[] = get_string(
                                'cutcheck_names_mark',
                                'mod_vrroom',
                                (object)['where' => $at, 'mark' => $point]
                            );
                        }
                    } else if (self::is_map($point) && array_key_exists('beside', $point)) {
                        if (array_diff(array_keys($point), ['beside', 'dir', 'side'])) {
                            $errors[] = get_string('cutcheck_beside_dir_side', 'mod_vrroom', $at);
                        }
                        $beside = $point['beside'];
                        if (!$ismark($beside) && !$figure($beside, false)) {
                            $errors[] = get_string('cutcheck_beside_names_mark_person', 'mod_vrroom', $at);
                        }
                        $way($point['dir'] ?? null, "{$at}.dir");
                        if (array_key_exists('side', $point) && !in_array($point['side'], [1, -1], true)) {
                            $errors[] = get_string('cutcheck_side_1_1', 'mod_vrroom', $at);
                        }
                    } else if (self::is_map($point) && array_key_exists('stumble', $point)) {
                        if (array_diff(array_keys($point), ['stumble', 'dir'])) {
                            $errors[] = get_string('cutcheck_stumble_dir', 'mod_vrroom', $at);
                        }
                        if (!$ismark($point['stumble'])) {
                            $errors[] = get_string('cutcheck_stumble_names_mark', 'mod_vrroom', $at);
                        }
                        $way($point['dir'] ?? null, "{$at}.dir");
                    } else {
                        $errors[] = get_string('cutcheck_mark_post_beside_dir', 'mod_vrroom', $at);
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
                        $errors[] = get_string('cutcheck_face_towards_names_mark', 'mod_vrroom', $where);
                    }
                } else {
                    $errors[] = get_string('cutcheck_face_way_turn_going', 'mod_vrroom', $where);
                }
            } else {
                $errors[] = get_string('cutcheck_face_way_turn_going', 'mod_vrroom', $where);
            }
        }
        if (!isset($fromzero['visitor'])) {
            $errors[] = get_string('cutcheck_moves_visitor_needs_move', 'mod_vrroom');
        }
        foreach (array_keys($figures) as $who) {
            // The visitor has its own message, just above.
            if ($who !== 'visitor' && !isset($fromzero[$who])) {
                $errors[] = get_string('cutcheck_moves_moves_so_needs', 'mod_vrroom', $who);
            }
        }

        // Cues: what happens when.
        $ends = 0;
        $cues = $script['cues'] ?? null;
        if (!is_array($cues) || !array_is_list($cues) || count($cues) > self::MAX_CUES) {
            $errors[] = get_string('cutcheck_cues_list_most_cues', 'mod_vrroom', self::MAX_CUES);
            $cues = [];
        }
        foreach ($cues as $i => $cue) {
            $where = "cues[{$i}]";
            if (!self::is_map($cue) || $cue === []) {
                $errors[] = get_string('cutcheck_object', 'mod_vrroom', $where);
                continue;
            }
            if (!self::is_time($cue['at'] ?? null)) {
                $errors[] = get_string('cutcheck_cue_at', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_TIME]);
            }
            if (array_key_exists('when', $cue) && !in_array($cue['when'], ['before', 'after'], true)) {
                $errors[] = get_string('cutcheck_when_before_after', 'mod_vrroom', $where);
            }
            $kinds = array_values(array_intersect(array_keys(self::CUE_KEYS), array_keys($cue)));
            if (count($kinds) !== 1) {
                $errors[] = get_string(
                    'cutcheck_cue_kind',
                    'mod_vrroom',
                    (object)['where' => $where, 'list' => implode(', ', array_keys(self::CUE_KEYS))]
                );
                continue;
            }
            $kind = $kinds[0];
            foreach (array_keys($cue) as $key) {
                if ($key !== $kind && !in_array($key, ['at', 'when'], true) && !in_array($key, self::CUE_KEYS[$kind], true)) {
                    $errors[] = get_string(
                        'cutcheck_key_cue',
                        'mod_vrroom',
                        (object)['where' => $where, 'key' => $key, 'kind' => $kind]
                    );
                }
            }
            $value = $cue[$kind];
            if (in_array($kind, ['act', 'gesture', 'dance', 'say'], true)) {
                $who = $cue['who'] ?? ($kind === 'say' ? 'visitor' : null);
                if (!$figure($who)) {
                    $errors[] = get_string('cutcheck_who_person_scene', 'mod_vrroom', $where);
                } else {
                    $figures[$who] = true;
                }
            }
            switch ($kind) {
                case 'act':
                    if (!in_array($value, self::ACTIONS, true)) {
                        $errors[] = get_string(
                            'cutcheck_act_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::ACTIONS)]
                        );
                    }
                    if (array_key_exists('target', $cue) && !$figure($cue['target'])) {
                        $errors[] = get_string('cutcheck_target_person_scene', 'mod_vrroom', $where);
                    }
                    break;
                case 'gesture':
                    if (!in_array($value, self::GESTURES, true)) {
                        $errors[] = get_string(
                            'cutcheck_gesture_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::GESTURES)]
                        );
                    }
                    if (array_key_exists('target', $cue) && !$ismark($cue['target']) && !$figure($cue['target'])) {
                        $errors[] = get_string('cutcheck_target_names_mark_person', 'mod_vrroom', $where);
                    }
                    break;
                case 'dance':
                    if (!in_array($value, self::MOVES, true)) {
                        $errors[] = get_string(
                            'cutcheck_dance_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::MOVES)]
                        );
                    }
                    break;
                case 'say':
                    $ok = $value === 'line' || (self::is_map($value) && array_keys($value) === ['text']
                        && self::is_text($value['text'], self::MAX_SAY) && trim($value['text']) !== '');
                    if (!$ok) {
                        $errors[] = get_string('cutcheck_say', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_SAY]);
                    }
                    break;
                case 'door':
                    if (!in_array($value, self::DOOR_ACTIONS, true)) {
                        $errors[] = get_string(
                            'cutcheck_door',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::DOOR_ACTIONS)]
                        );
                    }
                    if (array_key_exists('instant', $cue) && !is_bool($cue['instant'])) {
                        $errors[] = get_string('cutcheck_instant_true_false', 'mod_vrroom', $where);
                    }
                    $doorway[] = "{$where}.door";
                    break;
                case 'end':
                    if ($value !== true) {
                        $errors[] = get_string('cutcheck_end_true', 'mod_vrroom', $where);
                    } else {
                        $ends++;
                    }
                    break;
            }
        }
        if ($ends !== 1) {
            $errors[] = get_string('cutcheck_cues_script_exactly_one', 'mod_vrroom');
        }
        if (count($figures) > self::MAX_FIGURES) {
            $errors[] = get_string(
                'cutcheck_script_figures_most',
                'mod_vrroom',
                (object)['count' => count($figures), 'max' => self::MAX_FIGURES]
            );
        }

        // Shots: which camera films each stretch.
        $shots = $script['shots'] ?? null;
        if (!is_array($shots) || !array_is_list($shots) || count($shots) > self::MAX_SHOTS) {
            $errors[] = get_string('cutcheck_shots_list_most_shots', 'mod_vrroom', self::MAX_SHOTS);
            $shots = [];
        }
        foreach ($shots as $i => $shot) {
            $where = "shots[{$i}]";
            if (!self::is_map($shot) || $shot === []) {
                $errors[] = get_string('cutcheck_object', 'mod_vrroom', $where);
                continue;
            }
            self::check_span($shot, $where, $errors);
            $kinds = array_values(array_intersect(['shot', 'camera', 'view'], array_keys($shot)));
            if (count($kinds) !== 1 || array_diff(array_keys($shot), ['from', 'to', $kinds[0]])) {
                $errors[] = get_string('cutcheck_one_shot_camera_view', 'mod_vrroom', $where);
                continue;
            }
            $value = $shot[$kinds[0]];
            switch ($kinds[0]) {
                case 'shot':
                    if (!in_array($value, self::SHOTS, true)) {
                        $errors[] = get_string(
                            'cutcheck_shot_one',
                            'mod_vrroom',
                            (object)['where' => $where, 'list' => implode(', ', self::SHOTS)]
                        );
                    } else {
                        $doorway[] = "{$where}.shot";
                    }
                    break;
                case 'camera':
                    if (!is_string($value) || !isset($cameras[$value])) {
                        $errors[] = get_string('cutcheck_camera_names_camera_needs', 'mod_vrroom', $where);
                    }
                    break;
                case 'view':
                    $look = self::is_map($value) ? ($value['look'] ?? null) : null;
                    $ok = self::is_map($value) && !array_diff(array_keys($value), ['position', 'look'])
                        && self::is_vector($value['position'] ?? null)
                        && (self::is_vector($look) || (self::is_map($look) && array_keys($look) === ['who']
                            && $figure($look['who'])));
                    if (!$ok) {
                        $errors[] = get_string('cutcheck_view_position_x_y', 'mod_vrroom', $where);
                    }
                    break;
            }
        }

        if ($doors === 0) {
            foreach ($doorway as $where) {
                $errors[] = get_string('cutcheck_uses_doors', 'mod_vrroom', $where);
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
            return [get_string('cutcheck_cutscenes_list_most_cut', 'mod_vrroom', self::MAX_CUTSCENES)];
        }
        $errors = [];
        $context = self::context($scene, $def);
        $seen = [];
        foreach ($list as $i => $entry) {
            $where = "cutscenes[{$i}]";
            if (!self::is_map($entry) || $entry === []) {
                $errors[] = get_string('cutcheck_object', 'mod_vrroom', $where);
                continue;
            }
            foreach (array_keys($entry) as $key) {
                if (!in_array($key, ['id', 'title', 'script'], true)) {
                    $errors[] = get_string('cutcheck_key_cut_scene', 'mod_vrroom', (object)['where' => $where, 'key' => $key]);
                }
            }
            $id = $entry['id'] ?? null;
            if (
                !is_string($id) || preg_match(scene_validator::CUTSCENE_PATTERN, $id) !== 1
                    || strlen($id) > self::MAX_ID
            ) {
                $errors[] = get_string('cutcheck_id_pattern', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_ID]);
            } else if (in_array($id, self::BUILTINS, true)) {
                $errors[] = get_string('cutcheck_id_name_built_cut', 'mod_vrroom', (object)['where' => $where, 'id' => $id]);
            } else if (isset($seen[$id])) {
                $errors[] = get_string('cutcheck_id_unique', 'mod_vrroom', (object)['where' => $where, 'id' => $id]);
            } else {
                $seen[$id] = true;
            }
            if (!self::is_text($entry['title'] ?? null, self::MAX_TITLE)) {
                $errors[] = get_string('cutcheck_entry_title', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_TITLE]);
            }
            foreach (self::errors($entry['script'] ?? null, $context) as $error) {
                $errors[] = get_string('cutcheck_entry_script_error', 'mod_vrroom', (object)['where' => $where, 'error' => $error]);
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
        $shape = get_string('cutcheck_mark_shape', 'mod_vrroom', $where);
        if (!self::is_map($mark) || $mark === []) {
            $errors[] = $shape;
            return;
        }
        $keys = array_keys($mark);
        if ($keys === ['along'] || $keys === ['walk']) {
            if (!self::is_number($mark[$keys[0]]) || abs($mark[$keys[0]]) > scene_validator::MAX_COORDINATE) {
                $errors[] = get_string('cutcheck_metres', 'mod_vrroom', (object)['where' => $where, 'key' => $keys[0]]);
            }
            $doorway[] = $where;
            return;
        }
        if ($keys === ['at']) {
            if (!self::is_vector($mark['at'])) {
                $errors[] = get_string('cutcheck_mark_at', 'mod_vrroom', $where);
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
                $errors[] = get_string('cutcheck_offset_x_z', 'mod_vrroom', $where);
            }
        }
        if ($at === 'object') {
            if (!is_string($mark['object']) || !isset($context['objects'][$mark['object']])) {
                $errors[] = get_string('cutcheck_object_names_object_scene', 'mod_vrroom', $where);
            }
            return;
        }
        $place = $mark['place'];
        $parts = is_string($place) ? explode(':', $place) : [];
        $kind = $parts[0] ?? '';
        $name = $parts[1] ?? '';
        $side = count($parts) === 3 && $kind === 'roleplay' && in_array($parts[2], ['a', 'b'], true);
        if (!in_array($kind, self::PLACE_KINDS, true) || (count($parts) !== 2 && !$side)) {
            $errors[] = get_string(
                'cutcheck_place_kind_name_kind',
                'mod_vrroom',
                (object)['where' => $where, 'list' => implode(', ', self::PLACE_KINDS)]
            );
            return;
        }
        $pattern = $kind === 'roleplay' ? environment_registry::ROLEPLAY_NAME_PATTERN : environment_registry::SLOT_NAME_PATTERN;
        if (preg_match($pattern, $name) !== 1) {
            $errors[] = get_string('cutcheck_place_name', 'mod_vrroom', (object)['where' => $where, 'kind' => $kind]);
        } else if ($known && !isset($context['places'][$kind][$name])) {
            $errors[] = get_string('cutcheck_place_names_room', 'mod_vrroom', (object)['where' => $where, 'kind' => $kind]);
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
            $errors[] = get_string('cutcheck_needs_times_0_ms', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_TIME]);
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
