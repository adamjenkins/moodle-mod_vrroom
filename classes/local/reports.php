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
 * A report is stored (table vrroom_reports) and sent as the notification "report" to those who may moderate the
 * activity (mod/vrroom:moderate) and may see it; they read and close it on personreports.php. Who may see a report
 * (may_see()) is one rule for the notification, the list and closing: never the person it is about, and in separate
 * groups only someone who may see both people. When nobody in the course is left, it goes to the activity's managers
 * from outside the course, else to the site administrators.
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
     * @throws \moodle_exception reportself, reporttoomany, reportnobody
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
        $recipients = self::recipients($cm, $context, $reporterid, $reportedid);
        if (!$recipients) {
            throw new \moodle_exception('reportnobody', 'mod_vrroom');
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
        self::notify($vrroom, $cm, $context, $reporterid, $reportedid, $reason, $recipients);
        return $id;
    }

    /**
     * Whether someone may see a person's things at an activity in its group mode: the rule of
     * groups_user_groups_visible() (report.php), for any viewer and not only the current user, since a report is sent
     * by the person who makes it.
     *
     * @param \cm_info|\stdClass $cm The course module.
     * @param \context_module $context Its context.
     * @param int $userid The person.
     * @param int $viewerid Who looks.
     * @return bool
     */
    private static function person_visible($cm, \context_module $context, int $userid, int $viewerid): bool {
        if (
            groups_get_activity_groupmode($cm) != SEPARATEGROUPS
                || has_capability('moodle/site:accessallgroups', $context, $viewerid)
        ) {
            return true;
        }
        return array_intersect_key(
            groups_get_activity_allowed_groups($cm, $viewerid),
            groups_get_activity_allowed_groups($cm, $userid)
        ) !== [];
    }

    /**
     * Whether someone who may moderate the activity may see a report: not one about themselves, and only when both
     * people in it are visible to them. Both, because a person with access to all groups shares every group: a report by
     * or about a teacher would otherwise show another group's student.
     *
     * @param \cm_info|\stdClass $cm The course module.
     * @param \context_module $context Its context.
     * @param int $reporterid Who reported.
     * @param int $reportedid Who was reported.
     * @param int $viewerid Who looks.
     * @return bool
     */
    private static function may_see($cm, \context_module $context, int $reporterid, int $reportedid, int $viewerid): bool {
        return $viewerid !== $reportedid
            && self::person_visible($cm, $context, $reporterid, $viewerid)
            && self::person_visible($cm, $context, $reportedid, $viewerid);
    }

    /**
     * Who is told of a report: the course's moderators who may see it. When that is nobody but the reporter, also those
     * who may moderate the activity from outside the course (managers), and when there are none the site administrators.
     *
     * @param \cm_info|\stdClass $cm The course module.
     * @param \context_module $context Its context.
     * @param int $reporterid Who reports.
     * @param int $reportedid Who is reported.
     * @return \stdClass[] Users by id; empty when nobody but the reporter could read the report.
     */
    private static function recipients($cm, \context_module $context, int $reporterid, int $reportedid): array {
        $maysee = fn($user) => empty($user->suspended)
            && self::may_see($cm, $context, $reporterid, $reportedid, (int)$user->id);
        $told = array_filter(get_enrolled_users($context, 'mod/vrroom:moderate', 0, 'u.*', null, 0, 0, true), $maysee);
        if (array_diff_key($told, [$reporterid => true])) {
            return $told;
        }
        $course = get_course((int)$cm->course);
        $others = array_filter(
            get_users_by_capability($context, 'mod/vrroom:moderate', 'u.*', 'u.id'),
            fn($user) => $maysee($user) && can_access_course($course, $user, '', true)
        );
        if (!array_diff_key($others, [$reporterid => true])) {
            $others = array_filter(get_admins(), $maysee);
        }
        return array_diff_key($others, [$reporterid => true]) ? $told + $others : [];
    }

    /**
     * Send the report.
     *
     * @param \stdClass $vrroom The activity.
     * @param \cm_info|\stdClass $cm Its course module.
     * @param \context_module $context Its context.
     * @param int $reporterid Who reported.
     * @param int $reportedid Who was reported.
     * @param string $reason The reason (plain text).
     * @param \stdClass[] $recipients Whom to tell (recipients()).
     */
    private static function notify(
        \stdClass $vrroom,
        $cm,
        \context_module $context,
        int $reporterid,
        int $reportedid,
        string $reason,
        array $recipients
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
        foreach ($recipients as $moderator) {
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
     * Mark a report as dealt with (or not). The current user must be one who may see it.
     *
     * @param int $vrroomid The activity.
     * @param int $id The report.
     * @param bool $handled Dealt with.
     * @throws \moodle_exception reportnotyours; a missing record for a report that is not this activity's
     */
    public static function set_handled(int $vrroomid, int $id, bool $handled): void {
        global $DB, $USER;
        $report = $DB->get_record(self::TABLE, ['id' => $id, 'vrroomid' => $vrroomid], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        if (!self::may_see($cm, $context, (int)$report->reporterid, (int)$report->reportedid, (int)$USER->id)) {
            throw new \moodle_exception('reportnotyours', 'mod_vrroom');
        }
        $DB->set_field(self::TABLE, 'handled', $handled ? 1 : 0, ['id' => $report->id]);
    }

    /**
     * An activity's reports the current user may see, newest first.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[]
     */
    public static function get_all(int $vrroomid): array {
        global $DB, $USER;
        $reports = $DB->get_records(self::TABLE, ['vrroomid' => $vrroomid], 'timecreated DESC, id DESC');
        if (!$reports) {
            return [];
        }
        $cm = get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        return array_values(array_filter($reports, fn($report) => self::may_see(
            $cm,
            $context,
            (int)$report->reporterid,
            (int)$report->reportedid,
            (int)$USER->id
        )));
    }
}
