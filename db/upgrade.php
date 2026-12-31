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
 * Upgrade steps for mod_vrroom.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Upgrades the plugin from an older version.
 *
 * @param int $oldversion The version being upgraded from.
 * @return bool
 */
function xmldb_vrroom_upgrade(int $oldversion): bool {
    global $DB;
    $dbman = $DB->get_manager();

    if ($oldversion < 2026100801) {
        // Question mode: one try per question, or retries until fully correct with a penalty per wrong try.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('questionmode', XMLDB_TYPE_CHAR, '10', null, XMLDB_NOTNULL, null, 'once', 'maxattempts');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        $field = new xmldb_field(
            'retrypenalty',
            XMLDB_TYPE_NUMBER,
            '10, 7',
            null,
            XMLDB_NOTNULL,
            null,
            '0.3333333',
            'questionmode'
        );
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026100801, 'vrroom');
    }

    if ($oldversion < 2026100803) {
        // Several live rooms: in fixed mode the number of rooms, in dynamic mode the most open at once.
        // Existing activities get 1, so live mode 1 keeps today's behaviour: one fixed room.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('liverooms', XMLDB_TYPE_INTEGER, '4', null, XMLDB_NOTNULL, null, '1', 'livemaxusers');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026100803, 'vrroom');
    }

    if ($oldversion < 2026101000) {
        // Webcams in live rooms (built-in run mode): on by default, so existing activities allow them too.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('livevideo', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'liverooms');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026101000, 'vrroom');
    }

    if ($oldversion < 2026112702) {
        // Presentation screens: who may change the slides in a live room, and the decks shown on screens.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('presenters', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'livevideo');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        $table = new xmldb_table('vrroom_decks');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('screen', XMLDB_TYPE_CHAR, '60', null, XMLDB_NOTNULL, null, null);
        $table->add_field('title', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, null);
        $table->add_field('pages', XMLDB_TYPE_INTEGER, '6', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('state', XMLDB_TYPE_CHAR, '10', null, XMLDB_NOTNULL, null, 'preparing');
        $table->add_field('error', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL, null, null);
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('vrroomid', XMLDB_KEY_FOREIGN, ['vrroomid'], 'vrroom', ['id']);
        $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
        $table->add_index('vrroomid-screen', XMLDB_INDEX_UNIQUE, ['vrroomid', 'screen']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        upgrade_mod_savepoint(true, 2026112702, 'vrroom');
    }

    if ($oldversion < 2026112800) {
        // Stages: whether a speaker on a room's stage is heard by the whole live room.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('stagevoice', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'presenters');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026112800, 'vrroom');
    }

    if ($oldversion < 2026112801) {
        // Room packages (.vrpack): the site library's and each activity's own copies.
        $table = new xmldb_table('vrroom_packages');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('packageid', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL, null, null);
        $table->add_field('version', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, null);
        $table->add_field('kind', XMLDB_TYPE_CHAR, '10', null, XMLDB_NOTNULL, null, 'room');
        $table->add_field('title', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, null);
        $table->add_field('sha256', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null, null);
        $table->add_field('manifest', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null, null);
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
        $table->add_index('vrroomid-packageid', XMLDB_INDEX_NOTUNIQUE, ['vrroomid', 'packageid']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        upgrade_mod_savepoint(true, 2026112801, 'vrroom');
    }

    if ($oldversion < 2026112802) {
        // No empty-string default on a NOT NULL text column (XMLDB warns of it, and moodle-plugin-ci stops on the
        // warning): every insert gives these a value, so the default is dropped and the columns stay NOT NULL.
        $columns = [
            ['vrroom_decks', 'title', '255'],
            ['vrroom_decks', 'error', '40'],
            ['vrroom_packages', 'version', '20'],
            ['vrroom_packages', 'title', '255'],
        ];
        foreach ($columns as [$tablename, $fieldname, $length]) {
            $table = new xmldb_table($tablename);
            $field = new xmldb_field($fieldname, XMLDB_TYPE_CHAR, $length, null, XMLDB_NOTNULL, null, null);
            if ($dbman->field_exists($table, $field)) {
                $dbman->change_field_default($table, $field);
            }
        }
        upgrade_mod_savepoint(true, 2026112802, 'vrroom');
    }

    if ($oldversion < 2026112900) {
        // Dancing in live rooms: whether people may dance for the others to see (on by default).
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('livedance', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'stagevoice');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026112900, 'vrroom');
    }

    if ($oldversion < 2026120201) {
        // Visitors may fly (on by default). Escape rooms walked only unless their graph said otherwise, so they keep that.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('allowfly', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'livedance');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        $rs = $DB->get_recordset('vrroom', ['template' => 'escape'], '', 'id, graphjson');
        foreach ($rs as $escape) {
            $graph = json_decode((string)$escape->graphjson, true);
            if (!is_array($graph) || !in_array($graph['movement'] ?? null, ['fly', 'noclip'], true)) {
                $DB->set_field('vrroom', 'allowfly', 0, ['id' => $escape->id]);
            }
        }
        $rs->close();
        upgrade_mod_savepoint(true, 2026120201, 'vrroom');
    }

    if ($oldversion < 2026120501) {
        // Moving split into Running, Flying (walls stop the flier) and Flying through walls; and Avatars react to pokes.
        // Flying used to mean through walls, so both flights keep what allowfly was; running and pokes start on.
        $table = new xmldb_table('vrroom');
        $fields = [
            new xmldb_field('allowrun', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'allowfly'),
            new xmldb_field('allownoclip', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'allowrun'),
            new xmldb_field('allowpoke', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'allownoclip'),
        ];
        foreach ($fields as $field) {
            if (!$dbman->field_exists($table, $field)) {
                $dbman->add_field($table, $field);
            }
        }
        $DB->execute('UPDATE {vrroom} SET allownoclip = allowfly');
        upgrade_mod_savepoint(true, 2026120501, 'vrroom');
    }

    if ($oldversion < 2026120502) {
        // Reports a person in a live room makes to the teachers about another (the person menu).
        $table = new xmldb_table('vrroom_reports');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('reporterid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('reportedid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('reason', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null, null);
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('handled', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('vrroomid', XMLDB_KEY_FOREIGN, ['vrroomid'], 'vrroom', ['id']);
        $table->add_key('reporterid', XMLDB_KEY_FOREIGN, ['reporterid'], 'user', ['id']);
        $table->add_key('reportedid', XMLDB_KEY_FOREIGN, ['reportedid'], 'user', ['id']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        // Its settings: teachers muting teachers (off) and one-to-one talks (on).
        $vrroom = new xmldb_table('vrroom');
        $fields = [
            new xmldb_field('teachermute', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'allowpoke'),
            new xmldb_field('onetoone', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'teachermute'),
        ];
        foreach ($fields as $field) {
            if (!$dbman->field_exists($vrroom, $field)) {
                $dbman->add_field($vrroom, $field);
            }
        }
        upgrade_mod_savepoint(true, 2026120502, 'vrroom');
    }

    if ($oldversion < 2026121300) {
        // A room's mechanics: how fast meters run down, a failed attempt's grade, and what comes after one.
        $vrroom = new xmldb_table('vrroom');
        $fields = [
            new xmldb_field('timepressure', XMLDB_TYPE_INTEGER, '3', null, XMLDB_NOTNULL, null, '100', 'onetoone'),
            new xmldb_field('failgrade', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'timepressure'),
            new xmldb_field('failretry', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'failgrade'),
        ];
        foreach ($fields as $field) {
            if (!$dbman->field_exists($vrroom, $field)) {
                $dbman->add_field($vrroom, $field);
            }
        }
        // Why a failed attempt failed.
        $attempts = new xmldb_table('vrroom_attempts');
        $field = new xmldb_field('failreason', XMLDB_TYPE_CHAR, '255', null, null, null, null, 'state');
        if (!$dbman->field_exists($attempts, $field)) {
            $dbman->add_field($attempts, $field);
        }
        upgrade_mod_savepoint(true, 2026121300, 'vrroom');
    }

    if ($oldversion < 2026121301) {
        // The piece a statement is about: taken (took), or put down in a zone (carried).
        $events = new xmldb_table('vrroom_events');
        $field = new xmldb_field('relatedid', XMLDB_TYPE_CHAR, '72', null, null, null, null, 'objectid');
        if (!$dbman->field_exists($events, $field)) {
            $dbman->add_field($events, $field);
        }
        upgrade_mod_savepoint(true, 2026121301, 'vrroom');
    }

    if ($oldversion < 2026121302) {
        // A teacher's settings for one student (time pressure), in place of the activity's own.
        $table = new xmldb_table('vrroom_overrides');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timepressure', XMLDB_TYPE_INTEGER, '3', null, XMLDB_NOTNULL, null, '100');
        $table->add_field('usermodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('vrroomid', XMLDB_KEY_FOREIGN, ['vrroomid'], 'vrroom', ['id']);
        $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
        $table->add_key('usermodified', XMLDB_KEY_FOREIGN, ['usermodified'], 'user', ['id']);
        $table->add_index('vrroomuser', XMLDB_INDEX_UNIQUE, ['vrroomid', 'userid']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        upgrade_mod_savepoint(true, 2026121302, 'vrroom');
    }

    if ($oldversion < 2026121400) {
        // The time of day a room with times of day starts at, and whether its days cycle (daylight).
        $table = new xmldb_table('vrroom');
        foreach (
            [
            // Nullable (the step after it): a CHAR NOT NULL with an empty default is one XMLDB warns of.
            new xmldb_field('startmood', XMLDB_TYPE_CHAR, '10', null, null, null, null, 'failretry'),
            new xmldb_field('daycycle', XMLDB_TYPE_INTEGER, '4', null, XMLDB_NOTNULL, null, '0', 'startmood'),
            ] as $field
        ) {
            if (!$dbman->field_exists($table, $field)) {
                $dbman->add_field($table, $field);
            }
        }
        upgrade_mod_savepoint(true, 2026121400, 'vrroom');
    }

    if ($oldversion < 2026121401) {
        // The room's start time of day: nullable with no default (null and '' both mean the room's own first mood), not a
        // CHAR NOT NULL with an empty default, which XMLDB warns of on every install.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('startmood', XMLDB_TYPE_CHAR, '10', null, null, null, null, 'failretry');
        if ($dbman->field_exists($table, $field)) {
            $dbman->change_field_default($table, $field);
            $dbman->change_field_notnull($table, $field);
        }
        upgrade_mod_savepoint(true, 2026121401, 'vrroom');
    }

    if ($oldversion < 2026121405) {
        // The activity's weather (weather.php): nullable with no default, null and '' both clear.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('weather', XMLDB_TYPE_CHAR, '10', null, null, null, null, 'daycycle');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026121405, 'vrroom');
    }

    if ($oldversion < 2026121500) {
        // A student's override: can do group tasks (together) alone (DESIGN-shared-state, stage 4).
        $table = new xmldb_table('vrroom_overrides');
        $field = new xmldb_field('groupalone', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'timepressure');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026121500, 'vrroom');
    }

    if ($oldversion < 2026122200) {
        // The room's switch over its characters' brains: on, as each character's own card says until now.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('characterai', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'weather');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026122200, 'vrroom');
    }

    if ($oldversion < 2026122300) {
        // Which characters talk through a brain in an attempt's page as it was last loaded.
        $table = new xmldb_table('vrroom_attempts');
        $field = new xmldb_field('brains', XMLDB_TYPE_TEXT, null, null, null, null, null, 'requireddone');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026122300, 'vrroom');
    }

    if ($oldversion < 2026122400) {
        // Since when a room package or an editor upload is unused. Empty: what is unused now starts counting when the
        // daily task or a save first finds it.
        $table = new xmldb_table('vrroom_unused');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('area', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, null);
        $table->add_field('itemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timeunused', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('vrroomid', XMLDB_KEY_FOREIGN, ['vrroomid'], 'vrroom', ['id']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        upgrade_mod_savepoint(true, 2026122400, 'vrroom');
    }

    if ($oldversion < 2026122401) {
        // The Hint button in talks with goals.
        $table = new xmldb_table('vrroom');
        $field = new xmldb_field('characterhint', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'characterai');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026122401, 'vrroom');
    }

    if ($oldversion < 2026122500) {
        // A package restored from a backup without its files is kept, and marked.
        $table = new xmldb_table('vrroom_packages');
        $field = new xmldb_field('missing', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'sha256');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_mod_savepoint(true, 2026122500, 'vrroom');
    }

    if ($oldversion < 2026123100) {
        // What an attempt's random orders are worked out from: its own, and that of everybody who starts the same day.
        $table = new xmldb_table('vrroom_attempts');
        foreach (['seed' => 'brains', 'dayseed' => 'seed'] as $name => $previous) {
            $field = new xmldb_field($name, XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', $previous);
            if (!$dbman->field_exists($table, $field)) {
                $dbman->add_field($table, $field);
            }
        }
        upgrade_mod_savepoint(true, 2026123100, 'vrroom');
    }

    if ($oldversion < 2026123101) {
        // What visitors paint on the canvases of a room, and its strokes.
        $table = new xmldb_table('vrroom_paintings');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('vrroomid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('attemptid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('sceneid', XMLDB_TYPE_CHAR, '36', null, XMLDB_NOTNULL, null);
        $table->add_field('canvasid', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null);
        $table->add_field('width', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('height', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('ground', XMLDB_TYPE_CHAR, '7', null, XMLDB_NOTNULL, null);
        $table->add_field('surface', XMLDB_TYPE_CHAR, '10', null, XMLDB_NOTNULL, null);
        $table->add_field('strokes', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('points', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('finished', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('vrroomid', XMLDB_KEY_FOREIGN, ['vrroomid'], 'vrroom', ['id']);
        $table->add_key('attemptid', XMLDB_KEY_FOREIGN, ['attemptid'], 'vrroom_attempts', ['id']);
        $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
        $table->add_index('attemptid-sceneid-canvasid', XMLDB_INDEX_UNIQUE, ['attemptid', 'sceneid', 'canvasid']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        $table = new xmldb_table('vrroom_strokes');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('paintingid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('seq', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('data', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL, null);
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('paintingid', XMLDB_KEY_FOREIGN, ['paintingid'], 'vrroom_paintings', ['id']);
        $table->add_index('paintingid-seq', XMLDB_INDEX_UNIQUE, ['paintingid', 'seq']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }
        upgrade_mod_savepoint(true, 2026123101, 'vrroom');
    }

    return true;
}
