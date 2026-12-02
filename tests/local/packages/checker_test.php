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
 * The maker's checker (tools/vrpack-check.php) gives exactly the server's refusals and warnings: it is run as its own
 * process, outside Moodle, on the test packages, the built-in café exported as a room package, and broken variants of
 * each, and its output is compared with package_reader::read() on the site.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(package_reader::class)]
final class checker_test extends \advanced_testcase {
    /**
     * A copy of a package with package.json (or the zip) changed.
     *
     * @param string $from The package.
     * @param callable|null $change Gets the open \ZipArchive and package.json as an array (to change).
     * @return string The copy.
     */
    private function variant(string $from, ?callable $change): string {
        $copy = make_request_directory() . '/variant.vrpack';
        copy($from, $copy);
        if ($change) {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($copy));
            $package = json_decode($zip->getFromName('package.json'), true);
            $change($zip, $package);
            $zip->addFromString('package.json', json_encode($package));
            $zip->close();
        }
        return $copy;
    }

    /**
     * What the checker says of a package, run as its own process with no Moodle loaded.
     *
     * @param string $file The package.
     * @return array {ok, errors, warnings}
     */
    private function checker(string $file): array {
        global $CFG;
        $script = $CFG->dirroot . '/mod/vrroom/tools/vrpack-check.php';
        $output = [];
        $code = 0;
        $command = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($script) . ' --json ' . escapeshellarg($file) . ' 2>&1';
        exec($command, $output, $code);
        $result = json_decode(implode("\n", $output), true);
        $this->assertIsArray($result, implode("\n", $output));
        $this->assertSame($result[0]['ok'] ? 0 : 1, $code);
        return $result[0];
    }

    /**
     * The checker and the server agree on every package: the same verdict, refusals and warnings, word for word.
     */
    public function test_checker_says_what_the_server_says(): void {
        global $CFG;
        $this->resetAfterTest();
        $fixtures = $CFG->dirroot . '/mod/vrroom/tests/fixtures';
        $cafe = make_request_directory() . '/cafe-bar.vrpack';
        $this->assertTrue(room_exporter::export('vrroom', 'cafe-bar', $cafe)['ok']);
        $pump = "{$fixtures}/test-pump-0.3.0.vrpack";
        $gas = "{$fixtures}/test-gas-0.1.0.vrpack";
        $cases = [
            'pump' => [$pump, null],
            'vessel' => ["{$fixtures}/test-vessel-0.1.1.vrpack", null],
            'gas' => [$gas, null],
            'cafe room' => [$cafe, null],
            'part not in the model' => [$pump, function ($zip, &$p) {
                $p['parts'][0]['node'] = 'Nowhere';
            }],
            'no fact sheet (allowed)' => [$pump, function ($zip, &$p) {
                $zip->deleteName('FACTS.md');
            }],
            'html in a text' => [$pump, function ($zip, &$p) {
                $zip->addFromString('lang/en.json', json_encode(['title' => '<script>x</script>']));
            }],
            'readout table outside the loop' => [$pump, function ($zip, &$p) {
                $p['readouts'][0]['table'][2][0] = 0.05;
            }],
            'sim limits too wide' => [$gas, function ($zip, &$p) {
                $p['sim']['params']['temperature']['max'] = 5000;
            }],
            'sim module missing' => [$gas, function ($zip, &$p) {
                $p['sim']['module'] = 'nosuchsim';
                unset($p['requires']);
                $p['readouts'] = [];
            }],
            'sim output unknown' => [$gas, function ($zip, &$p) {
                $p['readouts'][0]['output'] = 'density';
            }],
            'room start outside its bounds' => [$cafe, function ($zip, &$p) {
                $p['room']['start'] = [999, 0, 999];
            }],
            'room without its model' => [$cafe, function ($zip, &$p) {
                $zip->deleteName('room.glb');
            }],
            'path outside the folder' => [$pump, function ($zip, &$p) {
                $zip->addFromString('../evil.txt', 'x');
            }],
            'wrong schema' => [$cafe, function ($zip, &$p) {
                $p['schema'] = 'vrroom-package/9';
            }],
        ];
        $refused = 0;
        foreach ($cases as $name => [$from, $change]) {
            $file = $this->variant($from, $change);
            $server = package_reader::read($file, make_request_directory());
            $checker = $this->checker($file);
            $this->assertSame($server['ok'], $checker['ok'], $name);
            $this->assertSame($server['errors'], $checker['errors'], $name);
            $this->assertSame($server['warnings'], $checker['warnings'], $name);
            $refused += $server['ok'] ? 0 : 1;
        }
        // The valid ones pass, the missing module only warns, a missing fact sheet is allowed, and every broken one is
        // refused.
        $this->assertSame(count($cases) - 6, $refused);
    }
}
