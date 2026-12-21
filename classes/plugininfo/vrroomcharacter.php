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

namespace mod_vrroom\plugininfo;

use core\plugininfo\base;

/**
 * Plugin info for the vrroomcharacter sub-plugin type: character brains, which let a room character hold a free
 * conversation in place of its scripted dialogue (dev-docs mavr/moodle-vrroomcharacter_ai/DESIGN.md).
 *
 * The enabled switch is the plugin's own `disabled` config, as core's qbank plugins keep it: a disabled brain's
 * characters run their scripted dialogue, and their settings stay in the scene.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class vrroomcharacter extends base {
    /**
     * A brain can be uninstalled at any time: its characters then run their scripted dialogue, and the keys it kept
     * on them stay in the scene, ignored.
     *
     * @return bool
     */
    public function is_uninstall_allowed(): bool {
        return true;
    }

    /**
     * An administrator can switch a brain off site-wide.
     *
     * @return bool
     */
    public static function plugintype_supports_disabling(): bool {
        return true;
    }

    /**
     * The installed brains that are not switched off.
     *
     * @return array|null name => name
     */
    public static function get_enabled_plugins(): ?array {
        $manager = \core_plugin_manager::instance();
        $enabled = [];
        foreach (array_keys($manager->get_installed_plugins('vrroomcharacter') ?: []) as $name) {
            $info = $manager->get_plugin_info('vrroomcharacter_' . $name);
            if (!$info || $info->get_status() === \core_plugin_manager::PLUGIN_STATUS_MISSING) {
                continue;
            }
            if (empty(get_config('vrroomcharacter_' . $name, 'disabled'))) {
                $enabled[$name] = $name;
            }
        }
        return $enabled;
    }

    /**
     * Switch a brain on or off.
     *
     * @param string $pluginname the brain's name (without the type prefix)
     * @param int $enabled 1 to switch on, 0 to switch off
     * @return bool whether the setting changed
     */
    public static function enable_plugin(string $pluginname, int $enabled): bool {
        $plugin = 'vrroomcharacter_' . $pluginname;
        $oldvalue = get_config($plugin, 'disabled');
        $disabled = !$enabled;
        $changed = false;
        if (empty($oldvalue) && $disabled) {
            set_config('disabled', 1, $plugin);
            $changed = true;
        } else if (!empty($oldvalue) && !$disabled) {
            unset_config('disabled', $plugin);
            $changed = true;
        }
        if ($changed) {
            add_to_config_log('disabled', $oldvalue, (int)$disabled, $plugin);
            \core_plugin_manager::reset_caches();
        }
        return $changed;
    }

    /**
     * The brain's settings section, when it has a settings.php.
     *
     * @return string
     */
    public function get_settings_section_name() {
        return $this->type . '_' . $this->name;
    }

    /**
     * Load the brain's settings page into the admin tree, under the activity's own category.
     *
     * @param \part_of_admin_tree $adminroot
     * @param string $parentnodename
     * @param bool $hassiteconfig whether the current user has moodle/site:config
     * @return void
     */
    public function load_settings(\part_of_admin_tree $adminroot, $parentnodename, $hassiteconfig) {
        global $CFG, $USER, $DB, $OUTPUT, $PAGE; // In case settings.php wants to refer to them.
        /** @var \admin_root $ADMIN */
        $ADMIN = $adminroot; // May be used in settings.php.
        $plugininfo = $this; // Also can be used inside settings.php.

        if (!$this->is_installed_and_upgraded()) {
            return;
        }
        if (!$hassiteconfig || !file_exists($this->full_path('settings.php'))) {
            return;
        }

        $section = $this->get_settings_section_name();
        $settings = new \admin_settingpage($section, $this->displayname, 'moodle/site:config', $this->is_enabled() === false);
        include($this->full_path('settings.php')); // This may also set $settings to null.

        if ($settings) {
            $ADMIN->add($parentnodename, $settings);
        }
    }
}
