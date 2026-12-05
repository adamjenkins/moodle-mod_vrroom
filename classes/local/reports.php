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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom\local;

/**
 * Reports a person in a live room makes to the teachers about another (the person menu, 0.2.6).
 *
 * A report is stored (table vrroom_reports) and sent to everyone who may moderate the activity
 * (mod/vrroom:moderate) as the notification "report"; they read and close them on personreports.php.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class reports {
    /** @var string The table. */
    public const TABLE = 'vrroom_reports';

    /** @var int Longest reason, in characters. */
    public const MAX_REASON = 1000;

    /** @var int Most reports one person may make in one activity in an hour (a flood is refused). */
    public const MAX_PER_HOUR = 10;

    /**
     * Store a report and tell the moderators.
     *
     * @param \stdClass $vrroom The activity.
     * @param \cm_info|\stdClass $cm Its course module.
     * @param \context_module $context Its context.
     * @param int $reporterid Who reports.
     * @param int $reportedid Who is reported.
     * @param string $reason What the reporter wrote.
     * @return int The report's id.
     * @throws \moodle_exception reportself, reporttoomany
     */
    public static function create(
        \stdClass $vrroom,
        $cm,
        \context_module $context,
        int $reporterid,
        int $reportedid,
        string $reason
    ): int {
        global $DB;
        if ($reporterid === $reportedid) {
            throw new \moodle_exception('reportself', 'mod_vrroom');
        }
        $recent = $DB->count_records_select(
            self::TABLE,
            'vrroomid = :vrroomid AND reporterid = :reporterid AND timecreated > :since',
            ['vrroomid' => $vrroom->id, 'reporterid' => $reporterid, 'since' => time() - HOURSECS]
        );
        if ($recent >= self::MAX_PER_HOUR) {
            throw new \moodle_exception('reporttoomany', 'mod_vrroom');
        }
        $reason = \core_text::substr(trim(clean_param($reason, PARAM_TEXT)), 0, self::MAX_REASON);
        $id = (int)$DB->insert_record(self::TABLE, (object)[
            'vrroomid' => (int)$vrroom->id,
            'reporterid' => $reporterid,
            'reportedid' => $reportedid,
            'reason' => $reason,
            'timecreated' => time(),
            'handled' => 0,
        ]);
        self::notify($vrroom, $cm, $context, $reporterid, $reportedid, $reason);
        return $id;
    }

    /**
     * Send the report to everyone who may moderate the activity.
     *
     * @param \stdClass $vrroom The activity.
     * @param \cm_info|\stdClass $cm Its course module.
     * @param \context_module $context Its context.
     * @param int $reporterid Who reported.
     * @param int $reportedid Who was reported.
     * @param string $reason The reason (plain text).
     */
    private static function notify(
        \stdClass $vrroom,
        $cm,
        \context_module $context,
        int $reporterid,
        int $reportedid,
        string $reason
    ): void {
        $reporter = \core_user::get_user($reporterid, '*', MUST_EXIST);
        $reported = \core_user::get_user($reportedid, '*', MUST_EXIST);
        $url = new \moodle_url('/mod/vrroom/personreports.php', ['id' => $cm->id]);
        $a = (object)[
            'reporter' => fullname($reporter),
            'reported' => fullname($reported),
            'activity' => format_string($vrroom->name, true, ['context' => $context]),
            'reason' => $reason === '' ? get_string('reportnoreason', 'mod_vrroom') : $reason,
            'url' => $url->out(false),
        ];
        $moderators = get_enrolled_users($context, 'mod/vrroom:moderate', 0, 'u.*', null, 0, 0, true);
        foreach ($moderators as $moderator) {
            if ((int)$moderator->id === $reportedid) {
                continue;
            }
            $message = new \core\message\message();
            $message->component = 'mod_vrroom';
            $message->name = 'report';
            $message->userfrom = \core_user::get_noreply_user();
            $message->userto = $moderator;
            $message->subject = get_string('reportsubject', 'mod_vrroom', $a);
            $message->fullmessage = get_string('reportbody', 'mod_vrroom', $a);
            $message->fullmessageformat = FORMAT_PLAIN;
            $message->fullmessagehtml = '';
            $message->smallmessage = get_string('reportsubject', 'mod_vrroom', $a);
            $message->notification = 1;
            $message->contexturl = $a->url;
            $message->contexturlname = get_string('personreports', 'mod_vrroom');
            $message->courseid = (int)$cm->course;
            message_send($message);
        }
    }

    /**
     * Mark a report as dealt with (or not).
     *
     * @param int $vrroomid The activity.
     * @param int $id The report.
     * @param bool $handled Dealt with.
     */
    public static function set_handled(int $vrroomid, int $id, bool $handled): void {
        global $DB;
        $DB->set_field(self::TABLE, 'handled', $handled ? 1 : 0, ['id' => $id, 'vrroomid' => $vrroomid]);
    }

    /**
     * An activity's reports, newest first.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[]
     */
    public static function get_all(int $vrroomid): array {
        global $DB;
        return array_values($DB->get_records(self::TABLE, ['vrroomid' => $vrroomid], 'timecreated DESC, id DESC'));
    }
}
