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

namespace mod_vrroom\local\packages;

/**
 * A package's licence as a Moodle licence (Site administration > Licence > Licence manager).
 *
 * Two things are kept apart: what the package's maker stated in package.json (any text, or nothing; never changed),
 * and the site licence the package is held under, chosen when it is uploaded (the site's active licences, or "as the
 * package states": the site licence its statement obviously names, otherwise the site default, normally "Licence not
 * specified"). The site licence is shown by Moodle's own name for it; a statement it does not name is shown beside it.
 * A licence later disabled or deleted on the site never breaks a package: a disabled one keeps its name, a deleted one
 * falls back to the maker's statement or "Licence not specified".
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class licences {
    /** @var array A maker's licence id (lower case) => the core licence it names. */
    public const MAP = [
        'cc0-1.0' => 'public',
        'pd' => 'public',
        'all-rights-reserved' => 'allrightsreserved',
        'cc-by-4.0' => 'cc-4.0',
        'cc-by-sa-4.0' => 'cc-sa-4.0',
        'cc-by-nc-4.0' => 'cc-nc-4.0',
        'cc-by-nd-4.0' => 'cc-nd-4.0',
        'cc-by-nc-sa-4.0' => 'cc-nc-sa-4.0',
        'cc-by-nc-nd-4.0' => 'cc-nc-nd-4.0',
    ];

    /** @var string The upload forms' choice "as the package states". */
    public const FROM_PACKAGE = '';

    /**
     * Every licence the site has, enabled or not, by short name (core's cache).
     *
     * @return \stdClass[]
     */
    private static function all(): array {
        global $CFG;
        require_once($CFG->libdir . '/licenselib.php');
        return \license_manager::get_licenses();
    }

    /**
     * The site's default licence (normally "unknown", "Licence not specified").
     *
     * @return string
     */
    public static function site_default(): string {
        global $CFG;
        return !empty($CFG->sitedefaultlicense) ? (string)$CFG->sitedefaultlicense : 'unknown';
    }

    /**
     * The site licence a maker's statement obviously names, when the site has it.
     *
     * @param string $stated The licence in package.json ('' for none).
     * @return string|null
     */
    public static function match(string $stated): ?string {
        $shortname = self::MAP[\core_text::strtolower(trim($stated))] ?? null;
        return $shortname !== null && isset(self::all()[$shortname]) ? $shortname : null;
    }

    /**
     * The upload forms' choices: "as the package states", then the site's active licences in the site's order.
     *
     * @return array short name => name
     */
    public static function choices(): array {
        global $CFG;
        require_once($CFG->libdir . '/licenselib.php');
        return [self::FROM_PACKAGE => get_string('packagelicencefrompackage', 'mod_vrroom')]
            + \license_manager::get_active_licenses_as_array();
    }

    /**
     * Add the licence choice to an upload form: the site's active licences, after "as the package states" (chosen at
     * first).
     *
     * @param \MoodleQuickForm $mform The form.
     * @param string $name The field's name.
     * @return void
     */
    public static function add_field(\MoodleQuickForm $mform, string $name): void {
        $mform->addElement('select', $name, get_string('packagelicence', 'mod_vrroom'), self::choices());
        $mform->setType($name, PARAM_RAW_TRIMMED);
        $mform->setDefault($name, self::FROM_PACKAGE);
        $mform->addHelpButton($name, 'packagelicence', 'mod_vrroom');
    }

    /**
     * The site licence a package is held under: the one chosen at upload when it is active, otherwise the one its
     * maker's statement names, otherwise the site default.
     *
     * @param string $choice The upload form's choice (FROM_PACKAGE, or a short name).
     * @param string $stated The licence in package.json ('' for none).
     * @return string A short name.
     */
    public static function resolve(string $choice, string $stated): string {
        global $CFG;
        require_once($CFG->libdir . '/licenselib.php');
        if ($choice !== self::FROM_PACKAGE && isset(\license_manager::get_active_licenses()[$choice])) {
            return $choice;
        }
        return self::match($stated) ?? self::site_default();
    }

    /**
     * What package.json states, from a package's decoded manifest.
     *
     * @param array $data The manifest.
     * @return string The statement, '' for none.
     */
    public static function stated(array $data): string {
        $stated = $data['package']['licence'] ?? '';
        return is_string($stated) ? $stated : '';
    }

    /**
     * The site licence a stored package is held under (packages stored before licences were chosen: the one their
     * statement names, otherwise the site default).
     *
     * @param array $data The manifest.
     * @return string A short name.
     */
    public static function held(array $data): string {
        $shortname = $data['moodlelicence'] ?? null;
        return is_string($shortname) && $shortname !== '' ? $shortname : (self::match(self::stated($data)) ?? self::site_default());
    }

    /**
     * A licence for people to read: Moodle's name for the site licence, and the maker's statement beside it when that
     * says something else.
     *
     * @param string $shortname The site licence.
     * @param string $stated The maker's statement ('' for none).
     * @return string Plain text (escape it).
     */
    public static function label(string $shortname, string $stated): string {
        $licence = self::all()[$shortname] ?? null;
        $stated = trim($stated);
        if ($licence === null) {
            // Deleted from the site since: the maker's statement, or core's "Licence not specified".
            return $stated !== '' ? $stated : get_string('unknown', 'core_license');
        }
        $name = (string)$licence->fullname;
        if ($stated === '' || self::match($stated) === $shortname) {
            return $name;
        }
        return get_string('licencestated', 'mod_vrroom', (object)['licence' => $name, 'stated' => $stated]);
    }

    /**
     * A licence as HTML: its label, linked to the licence's page when the site records one.
     *
     * @param string $shortname The site licence.
     * @param string $stated The maker's statement ('' for none).
     * @return string HTML
     */
    public static function html(string $shortname, string $stated): string {
        $licence = self::all()[$shortname] ?? null;
        $label = s(self::label($shortname, $stated));
        $url = $licence !== null ? clean_param((string)($licence->source ?? ''), PARAM_URL) : '';
        return $url !== '' && preg_match('~^https?://~', $url) ? \html_writer::link($url, $label) : $label;
    }
}
