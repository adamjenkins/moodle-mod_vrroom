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
     * Whether the vrroomcharacter sub-plugin type is registered on this site: its folder (mod/vrroom/character/, which
     * ships with a README.txt) is present. Backup and restore add the brains' part only then.
     *
     * @return bool
     */
    public static function type_registered(): bool {
        return array_key_exists('vrroomcharacter', \core_component::get_subplugins('mod_vrroom') ?? []);
    }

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
                $known = $found ? self::without_newer($brain, $character) : $character;
                $found = $known === $character ? $found : $brain->validate($known);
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
     * A character without what its brain may be too old to know: what the person wants, unless the brain has a field for it
     * (brain::editor_fields()), and a goal's right answer, which no brain uses. They stay in the room, and an older brain does
     * not refuse it.
     *
     * @param brain $brain the brain
     * @param array $character the character as stored
     * @return array
     */
    private static function without_newer(brain $brain, array $character): array {
        $own = $character[$brain->key()];
        if (!is_array($own)) {
            return $character;
        }
        $fields = array_filter(array_map(
            fn($field) => is_array($field) ? self::clean_field($field) : null,
            $brain->editor_fields()
        ));
        if (!in_array('wants', array_column($fields, 'type'), true)) {
            unset($own['wants']);
        }
        if (is_array($own['goals'] ?? null)) {
            foreach ($own['goals'] as $i => $goal) {
                if (is_array($goal) && is_string($goal['right'] ?? null)) {
                    unset($own['goals'][$i]['right']);
                }
            }
        }
        $character[$brain->key()] = $own;
        return $character;
    }

    /**
     * Whether the activity lets its characters talk through their brains: the teacher's switch for the whole room
     * ("Characters: AI or scripted"), over the switch on each character.
     *
     * @param int $vrroomid the activity's id
     * @return bool
     */
    public static function room_allows(int $vrroomid): bool {
        global $DB;
        return (bool)$DB->get_field('vrroom', 'characterai', ['id' => $vrroomid]);
    }

    /**
     * Keep which characters of an attempt's page talk through a brain, as the page is loaded: it goes on so until the student
     * loads it again, whatever the teacher switches meanwhile.
     *
     * @param \stdClass $attempt the attempt
     * @param array[] $scenes the page's rooms, their characters from prepare_characters()
     */
    public static function remember_launch(\stdClass $attempt, array $scenes): void {
        global $DB;
        $ids = [];
        foreach ($scenes as $scene) {
            foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $character) {
                if (isset($character[self::LAUNCH_KEY])) {
                    $ids[] = (string)($character['id'] ?? '');
                }
            }
        }
        $brains = json_encode($ids);
        if ($DB->get_field('vrroom_attempts', 'brains', ['id' => (int)$attempt->id]) !== $brains) {
            $DB->set_field('vrroom_attempts', 'brains', $brains, ['id' => (int)$attempt->id]);
        }
    }

    /**
     * Whether a character may talk through its brain in an attempt: as the student's page was loaded (remember_launch()), and
     * by the room's switch when none has been.
     *
     * @param \stdClass $attempt the attempt
     * @param string $characterid the character's id
     * @return bool
     */
    public static function attempt_allows(\stdClass $attempt, string $characterid): bool {
        global $DB;
        $brains = $DB->get_field('vrroom_attempts', 'brains', ['id' => (int)$attempt->id]);
        $ids = is_string($brains) ? json_decode($brains, true) : null;
        return is_array($ids) ? in_array($characterid, $ids, true) : self::room_allows((int)$attempt->vrroomid);
    }

    /**
     * The brain that runs one character here, with its launch config: the first enabled brain whose key the character
     * carries and which gives a config. Null = the character runs its scripted dialogue, as all do
     * in a room whose switch says so (room_allows()).
     *
     * @param \cm_info $cm the activity
     * @param array $character the character as stored (with persona and goal)
     * @param \stdClass|null $attempt the attempt, or null in a teacher's preview
     * @return array|null ['name' => string, 'module' => string, 'config' => array]
     */
    public static function brain_for(\cm_info $cm, array $character, ?\stdClass $attempt): ?array {
        return self::room_allows((int)$cm->instance) ? self::able_brain($cm, $character, $attempt) : null;
    }

    /**
     * The brain that can run a character here, whatever the room's switch says.
     *
     * @param \cm_info $cm the activity
     * @param array $character the character as stored
     * @param \stdClass|null $attempt the attempt, or null in a teacher's preview
     * @return array|null as brain_for()
     */
    private static function able_brain(\cm_info $cm, array $character, ?\stdClass $attempt): ?array {
        foreach (array_intersect_key(self::enabled(), $character) as $name => $brain) {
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
                debugging(
                    "vrroomcharacter_{$name} launch_config() holds the persona or goal: character left scripted",
                    DEBUG_DEVELOPER
                );
                continue;
            }
            return ['name' => (string)$name, 'module' => $module, 'config' => $config];
        }
        return null;
    }

    /**
     * Whether the goal and effort endings of a character are the server's alone to record for this attempt: a brain runs
     * it in the student's page (attempt_allows()) and still can, and its script
     * does not stand in for the brain now (brain::script_stands_in()).
     *
     * @param \cm_info $cm the activity
     * @param array $character the character as stored
     * @param \stdClass $attempt the attempt
     * @return bool
     */
    public static function keeps_endings(\cm_info $cm, array $character, \stdClass $attempt): bool {
        $running = self::attempt_allows($attempt, (string)($character['id'] ?? ''))
            ? self::able_brain($cm, $character, $attempt) : null;
        if ($running === null) {
            return false;
        }
        try {
            return !self::enabled()[$running['name']]->script_stands_in($cm, $character, $attempt);
        } catch (\Throwable $e) {
            debugging("vrroomcharacter_{$running['name']} script_stands_in() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
            return true;
        }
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
     * @return array the characters for the viewer, never with a persona or a goal (taken off here too, whatever the
     *     caller passed)
     */
    public static function prepare_characters(
        array $characters,
        \cm_info $cm,
        ?\stdClass $attempt,
        ?array $prepared = null
    ): array {
        $out = $prepared ?? $characters;
        $installed = self::installed();
        foreach ($out as $i => $character) {
            if (!is_array($character)) {
                continue;
            }
            foreach (array_keys($installed) as $name) {
                unset($character[$name]);
            }
            unset($character[self::LAUNCH_KEY], $character['persona'], $character['goal']);
            // A key whose brain is not installed stays on the character, but never its goals and last lines.
            foreach ($character as $key => $own) {
                if (is_array($own)) {
                    unset($character[$key]['goals'], $character[$key]['closing'], $character[$key]['wants']);
                }
            }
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
     * Record an ending a brain's conversation reached, server-side, as the scripted bubble's statement would:
     * "interacted" on <characterid>-<ending> in the character's scene, through the same event store and graph
     * evaluator, so objectives, grades and completion work unchanged. The browser may not claim the SERVER_ENDINGS
     * for a character a brain runs (the xAPI handler refuses them, keeps_endings()), so this is their only way in while
     * the brain can talk.
     *
     * The caller (the brain's web service) has already checked the user, the attempt and the character's brain. Not
     * recorded, as a browser statement would not be: an attempt that is not open (an overdue one is finished
     * instead), an ending whose objective is still locked on the server, an attempt at its event limit.
     *
     * @param \stdClass $attempt the attempt (vrroom_attempts row)
     * @param string $characterid the character's id in a scene of the attempt's activity
     * @param string $ending the ending's id (`goal`, `effort`, or another id)
     * @return void
     * @throws \invalid_parameter_exception when the ending is not an id or the character is not in the activity
     */
    public static function record_ending(\stdClass $attempt, string $characterid, string $ending): void {
        $objectid = $characterid . '-' . $ending;
        if (!preg_match('/^[A-Za-z0-9_]+$/', $ending) || !preg_match(\mod_vrroom\local\xapi\iri::ID_PATTERN, $objectid)) {
            throw new \invalid_parameter_exception('Not an ending id: ' . $ending);
        }
        self::record_object($attempt, $characterid, $objectid);
    }

    /**
     * Record that a student used a communication strategy in a brain's conversation (asked for a line again, for slower
     * words, said they did not understand): the same event a reply that counts records (\mod_vrroom\local\scene\counted), so
     * one rule serves both. The same strategy on the same turn is recorded once.
     *
     * @param \stdClass $attempt the attempt (vrroom_attempts row)
     * @param string $characterid the character's id
     * @param string $strategy one of counted::STRATEGIES
     * @param string $on what it was said to: the brain's own id of the turn ("t7"), at most 64 of A-Z, a-z, 0-9, _ and -
     */
    public static function record_strategy(\stdClass $attempt, string $characterid, string $strategy, string $on): void {
        $objectid = $characterid . '-' . $strategy;
        if (
            !in_array($strategy, \mod_vrroom\local\scene\counted::STRATEGIES, true)
                || !preg_match(\mod_vrroom\local\xapi\iri::ID_PATTERN, $objectid)
                || !preg_match('/^[A-Za-z0-9_-]{1,64}$/D', $on)
        ) {
            throw new \invalid_parameter_exception('Not a strategy: ' . $strategy);
        }
        self::record_object($attempt, $characterid, $objectid, $on);
    }

    /**
     * Store "interacted" on an object of a character, as the server's own word, and work the attempt out again.
     *
     * @param \stdClass $attempt the attempt
     * @param string $characterid the character's id
     * @param string $objectid the object: '<characterid>-<ending or strategy>'
     * @param string $on for a strategy, the turn it was used on ('' for an ending)
     */
    private static function record_object(\stdClass $attempt, string $characterid, string $objectid, string $on = ''): void {
        global $DB;
        $attempt = $DB->get_record('vrroom_attempts', ['id' => (int)$attempt->id], '*', MUST_EXIST);
        $sceneid = null;
        foreach (\mod_vrroom\local\instance_manager::get_scenes((int)$attempt->vrroomid) as $scene) {
            foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                if ((string)($character['id'] ?? '') === $characterid && (string)($scene['id'] ?? '') !== '') {
                    $sceneid = (string)$scene['id'];
                    break 2;
                }
            }
        }
        if ($sceneid === null) {
            throw new \invalid_parameter_exception('No character ' . $characterid . ' in the activity');
        }
        if ($attempt->state !== \mod_vrroom\local\attempt\attempt_manager::STATE_INPROGRESS) {
            return;
        }
        if (\mod_vrroom\local\attempt\attempt_manager::is_overdue($attempt)) {
            \mod_vrroom\local\attempt\attempt_manager::close_if_overdue($attempt);
            return;
        }

        $event = ['verb' => 'interacted', 'type' => 'object', 'id' => $objectid, 'scene' => $sceneid, 'fraction' => null];
        $graph = \mod_vrroom\local\instance_manager::get_graph((int)$attempt->vrroomid, (int)$attempt->graphversion);
        $evaluator = new \mod_vrroom\local\graph\evaluator(
            $graph,
            \mod_vrroom\local\attempt\attempt_manager::evaluator_options($attempt, $graph)
        );
        $events = \mod_vrroom\local\attempt\event_store::get_events((int)$attempt->id);
        if ($on !== '') {
            $event['related'] = $on;
        }
        if ($evaluator->classify($events, $event) === \mod_vrroom\local\graph\evaluator::STATUS_LOCKED) {
            return;
        }

        $limit = (int)get_config('mod_vrroom', 'maxattemptevents');
        $limit = $limit > 0 ? $limit : 5000;
        $lock = \core\lock\lock_config::get_lock_factory('mod_vrroom')->get_lock('events_' . (int)$attempt->id, 5);
        if (!$lock) {
            return;
        }
        try {
            if ($on !== '') {
                // Read again under the lock: another request may have recorded it meanwhile.
                $events = \mod_vrroom\local\attempt\event_store::get_events((int)$attempt->id);
                $second = (float)max(0, time() - (int)$attempt->timestart);
                if (\mod_vrroom\local\scene\counted::is_repeat($events, $event, $evaluator, $second)) {
                    return;
                }
            }
            if (\mod_vrroom\local\attempt\event_store::count((int)$attempt->id) >= $limit) {
                return;
            }
            $statementid = strtolower(\core\uuid::generate());
            $rowid = \mod_vrroom\local\attempt\event_store::insert((int)$attempt->id, $statementid, $event, false, null, time());
        } finally {
            $lock->release();
        }

        $cm = get_coursemodule_from_instance('vrroom', (int)$attempt->vrroomid, 0, false, MUST_EXIST);
        \mod_vrroom\event\statement_recorded::create([
            'objectid' => $rowid,
            'relateduserid' => (int)$attempt->userid,
            'context' => \context_module::instance((int)$cm->id),
            'other' => [
                'attemptid' => (int)$attempt->id,
                'verb' => 'interacted',
                'objecttype' => 'object',
                'objectid' => $objectid,
            ],
        ])->trigger();

        $result = \mod_vrroom\local\attempt\attempt_manager::recompute($attempt);
        \mod_vrroom\local\attempt\event_store::store_claim_verdicts((int)$attempt->id, $result->claims);
    }

    /**
     * What a character may point at now: ids of zones, things and people of its own scene in this activity. Empty for a
     * character that neither gives directions nor is a guide, is not in the activity, or for an attempt of another
     * activity. The targets of find-it tasks not done yet are left out, as is what the attempt has hidden; with no attempt
     * (a teacher's preview) no task is done.
     *
     * The caller (a brain's web service) has already checked the user, the capability and the attempt.
     *
     * @param \cm_info $cm the activity
     * @param string $characterid the character's id
     * @param \stdClass|null $attempt the attempt (vrroom_attempts row), or null in a preview
     * @return string[]
     */
    public static function place_ids(\cm_info $cm, string $characterid, ?\stdClass $attempt): array {
        global $DB;
        $vrroomid = (int)$cm->instance;
        if ($attempt !== null && (int)$attempt->vrroomid !== $vrroomid) {
            return [];
        }
        foreach (\mod_vrroom\local\instance_manager::get_scenes($vrroomid) as $scene) {
            foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                if ((string)($character['id'] ?? '') !== $characterid) {
                    continue;
                }
                if (($character['directions'] ?? false) !== true && ($character['guide'] ?? false) !== true) {
                    return [];
                }
                if ($attempt === null) {
                    $version = (int)$DB->get_field('vrroom', 'graphversion', ['id' => $vrroomid], MUST_EXIST);
                    $graph = \mod_vrroom\local\instance_manager::get_graph($vrroomid, $version);
                    $hidden = is_array($graph['hidden'] ?? null) ? $graph['hidden'] : [];
                    return \mod_vrroom\local\scene\room_places::ids_for($scene, $graph, $characterid, [], $hidden);
                }
                $graph = \mod_vrroom\local\instance_manager::get_graph($vrroomid, (int)$attempt->graphversion);
                $result = \mod_vrroom\local\attempt\attempt_manager::evaluate($attempt);
                return \mod_vrroom\local\scene\room_places::ids_for(
                    $scene,
                    $graph,
                    $characterid,
                    $result->completed_ids(),
                    $result->hidden
                );
            }
        }
        return [];
    }

    /**
     * Where a student is in the story, for the prompt of a character a brain runs: the tasks done, what they carry, whom they
     * talked to, and for a guide what comes next (story::for_character()). From the server's own record only.
     *
     * The caller (a brain's web service) has already checked the user, the capability and the attempt.
     *
     * @param \cm_info $cm the activity
     * @param string $characterid the character's id
     * @param \stdClass|null $attempt the attempt (vrroom_attempts row); null in a preview, which has no record
     * @return array|null null in a preview, or for a character or an attempt that is not of this activity
     */
    public static function story(\cm_info $cm, string $characterid, ?\stdClass $attempt): ?array {
        return $attempt === null ? null : story::for_character((int)$cm->instance, $characterid, $attempt);
    }

    /** @var string[] Field types a brain's editor card may use (brain::editor_fields()). */
    public const FIELD_TYPES = ['checkbox', 'number', 'text', 'textarea', 'select', 'goals', 'wants'];

    /**
     * The AI cards of the room editor's character panel: one per enabled brain, its fields checked (DESIGN
     * vrroomcharacter_ai, "Editor"). A brain whose fields are not usable is left out, not shown broken.
     *
     * @return array[] [['key' => the brain's key, 'label' => its name, 'fields' => [...]]]
     */
    public static function editor_cards(): array {
        $cards = [];
        foreach (self::enabled() as $name => $brain) {
            try {
                $fields = $brain->editor_fields();
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} editor_fields() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                continue;
            }
            $clean = [];
            foreach (is_array($fields) ? $fields : [] as $field) {
                $field = is_array($field) ? self::clean_field($field) : null;
                if ($field !== null) {
                    $clean[] = $field;
                }
            }
            if (!$clean) {
                continue;
            }
            $component = 'vrroomcharacter_' . $name;
            $label = get_string_manager()->string_exists('pluginname', $component)
                ? get_string('pluginname', $component) : $component;
            $cards[] = ['key' => (string)$name, 'label' => $label, 'fields' => $clean];
        }
        return $cards;
    }

    /**
     * One field of a brain's editor card, checked: null when it cannot be drawn.
     *
     * @param array $field the field as the brain gave it
     * @return array|null
     */
    private static function clean_field(array $field): ?array {
        $name = $field['name'] ?? null;
        $type = $field['type'] ?? null;
        if (!is_string($name) || !preg_match('/^[a-z][a-z0-9_]{0,39}$/', $name) || !in_array($type, self::FIELD_TYPES, true)) {
            return null;
        }
        $out = [
            'name' => $name,
            'type' => $type,
            'label' => clean_param((string)($field['label'] ?? $name), PARAM_TEXT),
            'help' => clean_param((string)($field['help'] ?? ''), PARAM_TEXT),
        ];
        $default = $field['default'] ?? null;
        switch ($type) {
            case 'checkbox':
                $out['default'] = !empty($default);
                break;
            case 'number':
                foreach (['min', 'max'] as $bound) {
                    if (isset($field[$bound]) && is_numeric($field[$bound])) {
                        $out[$bound] = $field[$bound] + 0;
                    }
                }
                $out['default'] = is_numeric($default) ? $default + 0 : ($out['min'] ?? 0);
                break;
            case 'select':
                $options = [];
                foreach (is_array($field['options'] ?? null) ? $field['options'] : [] as $value => $label) {
                    $options[] = ['value' => (string)$value, 'label' => clean_param((string)$label, PARAM_TEXT)];
                }
                if (!$options) {
                    return null;
                }
                $out['options'] = $options;
                $values = array_column($options, 'value');
                $out['default'] = in_array((string)$default, $values, true) ? (string)$default : $values[0];
                break;
            case 'goals':
                // A list of goals (brain::editor_fields()): the brain gives the value's keys their meaning.
                $out['max'] = min(20, max(1, (int)($field['max'] ?? 8)));
                $out['maxlength'] = min(1000, max(1, (int)($field['maxlength'] ?? 120)));
                // What the person says to lead to a goal: so many lines, each so long; 0 when the brain knows none.
                $out['leads'] = min(10, max(0, (int)($field['leads'] ?? 0)));
                $out['leadlength'] = min(1000, max(1, (int)($field['leadlength'] ?? 200)));
                $out['default'] = [];
                break;
            case 'wants':
                $out['maxlength'] = min(1000, max(1, (int)($field['maxlength'] ?? 300)));
                $out['default'] = [];
                break;
            default:
                $max = (int)($field['maxlength'] ?? 0);
                $out['maxlength'] = $max > 0 ? min($max, 10000) : 1000;
                $out['default'] = is_scalar($default) ? (string)$default : '';
        }
        return $out;
    }

    /**
     * Tell every installed brain whose privacy provider keeps per-attempt data that these attempts are gone
     * (vrroomcharacter_provider::delete_attempts_data()). A brain that throws is logged and the others still run:
     * deleting attempts never fails because of a brain.
     *
     * @param int[] $attemptids attempt ids
     * @return void
     */
    public static function attempts_deleted(array $attemptids): void {
        if (!$attemptids) {
            return;
        }
        self::each_provider('delete_attempts_data', [array_values($attemptids)]);
    }

    /**
     * Have every installed brain export its data of one attempt (vrroomcharacter_provider::export_attempt_data()).
     *
     * @param \context_module $context the activity's context
     * @param \stdClass $attempt the attempt
     * @param array $subcontext the attempt's subcontext
     * @return void
     */
    public static function export_attempt(\context_module $context, \stdClass $attempt, array $subcontext): void {
        self::each_provider('export_attempt_data', [$context, $attempt, $subcontext]);
    }

    /**
     * Call a vrroomcharacter_provider method on each installed brain's privacy provider that implements it.
     *
     * @param string $method the method
     * @param array $params its parameters
     * @return void
     */
    private static function each_provider(string $method, array $params): void {
        foreach (array_keys(\core_component::get_plugin_list('vrroomcharacter')) as $name) {
            try {
                \core_privacy\manager::component_class_callback(
                    'vrroomcharacter_' . $name,
                    \mod_vrroom\privacy\vrroomcharacter_provider::class,
                    $method,
                    $params
                );
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} {$method}() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }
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
     * The first enabled brain's way to read the room's script aloud (brain::reader()), for the launch data.
     *
     * @param \cm_info $cm the activity
     * @return array|null {module, config}; null = the script is silent
     */
    public static function reader(\cm_info $cm): ?array {
        foreach (self::enabled() as $name => $brain) {
            try {
                $reader = $brain->reader($cm);
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} reader() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                continue;
            }
            if ($reader === null) {
                continue;
            }
            if (preg_match('/^vrroomcharacter_' . preg_quote($name, '/') . '\/[a-z0-9_-]+$/', $reader['module'] ?? '')) {
                return ['module' => $reader['module'], 'config' => (object)($reader['config'] ?? [])];
            }
            debugging("vrroomcharacter_{$name} reader() names no module of its own", DEBUG_DEVELOPER);
        }
        return null;
    }

    /**
     * The links the enabled brains add to an activity's navigation (brain::navigation_nodes()), in brain order. A brain
     * that throws, or an entry without a key, text or URL, is skipped with a debugging message: one sub-plugin cannot
     * break the activity's navigation.
     *
     * @param \cm_info $cm the activity
     * @return array[] ['key' => string, 'text' => string, 'url' => \moodle_url, 'icon' => \pix_icon|null]
     */
    public static function navigation_nodes(\cm_info $cm): array {
        $nodes = [];
        foreach (self::enabled() as $name => $brain) {
            try {
                $found = $brain->navigation_nodes($cm);
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} navigation_nodes() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                continue;
            }
            foreach (is_array($found) ? $found : [] as $node) {
                $icon = $node['icon'] ?? null;
                if (
                    !is_array($node) || !is_string($node['key'] ?? null) || $node['key'] === ''
                        || !is_string($node['text'] ?? null) || $node['text'] === ''
                        || !($node['url'] ?? null) instanceof \moodle_url
                        || ($icon !== null && !$icon instanceof \pix_icon)
                ) {
                    debugging(
                        "vrroomcharacter_{$name} navigation_nodes(): an entry without a key, text or URL skipped",
                        DEBUG_DEVELOPER
                    );
                    continue;
                }
                $nodes[] = ['key' => $node['key'], 'text' => $node['text'], 'url' => $node['url'], 'icon' => $icon];
            }
        }
        return $nodes;
    }

    /**
     * What the enabled brains tell the teachers on the activity page (brain::activity_notice()), in brain order. Empty for
     * a user without mod/vrroom:viewreports, so no page can show it to a student. A brain that throws is logged and skipped.
     *
     * @param \cm_info $cm the activity
     * @return string[] HTML, each the brain's own (trusted plugin output)
     */
    public static function activity_notices(\cm_info $cm): array {
        if (!has_capability('mod/vrroom:viewreports', \context_module::instance($cm->id))) {
            return [];
        }
        $notices = [];
        foreach (self::enabled() as $name => $brain) {
            try {
                $notice = $brain->activity_notice($cm);
            } catch (\Throwable $e) {
                debugging("vrroomcharacter_{$name} activity_notice() failed: " . $e->getMessage(), DEBUG_DEVELOPER);
                continue;
            }
            if (trim($notice) !== '') {
                $notices[] = $notice;
            }
        }
        return $notices;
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
