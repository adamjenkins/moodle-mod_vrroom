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

use mod_vrroom\local\composer\composer_model;

/**
 * What a model's file says about itself is held against the file: it has one JSON chunk and at most one BIN chunk, its
 * nodes are a tree, and its accessors stay inside their buffer views. Ordinary models pass.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(glb_inspector::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(composer_model::class)]
final class glb_inspector_bounds_test extends \advanced_testcase {
    /** @var int The type of a JSON chunk. */
    private const JSON = 0x4E4F534A;

    /** @var int The type of a BIN chunk. */
    private const BIN = 0x004E4942;

    /**
     * One chunk of a GLB, padded to four bytes.
     *
     * @param int $type Its type.
     * @param string $data Its data.
     * @return string
     */
    private static function chunk(int $type, string $data): string {
        $data .= str_repeat($type === self::JSON ? ' ' : "\0", (4 - strlen($data) % 4) % 4);
        return pack('VV', strlen($data), $type) . $data;
    }

    /**
     * A GLB's bytes: a header, and what follows it.
     *
     * @param string $body Everything after the header.
     * @param string $after Bytes after the length the header gives.
     * @return string
     */
    private static function glb(string $body, string $after = ''): string {
        return pack('a4VV', 'glTF', 2, 12 + strlen($body)) . $body . $after;
    }

    /**
     * Keep bytes as a file.
     *
     * @param string $bytes The bytes.
     * @return string The file's path.
     */
    private static function file(string $bytes): string {
        $path = make_request_directory() . '/model.glb';
        file_put_contents($path, $bytes);
        return $path;
    }

    /**
     * A model that holds only nodes.
     *
     * @param array $nodes The nodes.
     * @param array $more More of the JSON.
     * @return string The file's path.
     */
    private static function nodes(array $nodes, array $more = []): string {
        $gltf = ['asset' => ['version' => '2.0'], 'nodes' => $nodes] + $more;
        return self::file(self::glb(self::chunk(self::JSON, json_encode($gltf))));
    }

    /**
     * A closed solid of four faces, the node "Part". After its 12 corner numbers the file holds three more bytes, which
     * belong to no buffer view.
     *
     * @param array $corners Changes to the accessor of the corner numbers.
     * @param array $view Changes to its buffer view.
     * @return string The file's bytes.
     */
    private static function solid(array $corners = [], array $view = []): string {
        $bin = pack('g*', 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1) . pack('C*', 0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2, 0, 1, 9);
        $gltf = [
            'asset' => ['version' => '2.0'],
            'scenes' => [['nodes' => [0]]],
            'nodes' => [['name' => 'Part', 'mesh' => 0]],
            'meshes' => [['primitives' => [['attributes' => ['POSITION' => 0], 'indices' => 1]]]],
            'accessors' => [
                ['bufferView' => 0, 'componentType' => 5126, 'count' => 4, 'type' => 'VEC3', 'min' => [0, 0, 0],
                    'max' => [1, 1, 1]],
                $corners + ['bufferView' => 1, 'componentType' => 5121, 'count' => 12, 'type' => 'SCALAR'],
            ],
            'bufferViews' => [
                ['buffer' => 0, 'byteOffset' => 0, 'byteLength' => 48],
                $view + ['buffer' => 0, 'byteOffset' => 48, 'byteLength' => 12],
            ],
            'buffers' => [['byteLength' => 63]],
        ];
        return self::glb(self::chunk(self::JSON, json_encode($gltf)) . self::chunk(self::BIN, $bin));
    }

    /**
     * The open edges of the solid's part.
     *
     * @param array $corners Changes to the accessor of the corner numbers.
     * @param array $view Changes to its buffer view.
     * @return int[]
     */
    private static function open(array $corners = [], array $view = []): array {
        return glb_inspector::open_edges(self::file(self::solid($corners, $view)), ['Part']);
    }

    /**
     * A node "far" whose mesh is no number is a figure not made as it should be, not the end of the check.
     */
    public function test_far_without_a_mesh(): void {
        $meshes = ['meshes' => [['primitives' => [['attributes' => ['POSITION' => 0]]]]]];
        foreach ([[], ['a' => 1], 'x', null, 7] as $mesh) {
            $nodes = [['name' => 'body', 'mesh' => 0, 'skin' => 0], ['name' => 'far', 'mesh' => $mesh, 'skin' => 0]];
            $path = self::nodes($nodes, $meshes);
            $this->assertTrue(glb_inspector::inspect($path)['farapart'], json_encode($mesh));
        }
    }

    /**
     * Whether the meshes for afar fit is found in one look at each node, however many there are: 20,000 of each took
     * more than five seconds while every one was held against all the others.
     */
    public function test_many_far_meshes(): void {
        $most = 20000;
        $nodes = $meshes = [];
        for ($i = 0; $i < $most; $i++) {
            $meshes[] = ['primitives' => [['attributes' => ['POSITION' => $i]]]];
            $nodes[] = ['mesh' => $i, 'skin' => 0];
            $nodes[] = ['name' => 'far', 'mesh' => $most - 1 - $i, 'skin' => 0];
        }
        $path = self::nodes($nodes, ['meshes' => $meshes]);
        $start = microtime(true);
        $this->assertFalse(glb_inspector::inspect($path)['farapart']);
        $this->assertLessThan(2.5, microtime(true) - $start);
        $nodes[1]['skin'] = 1;
        $this->assertTrue(glb_inspector::inspect(self::nodes($nodes, ['meshes' => $meshes]))['farapart']);
    }

    /**
     * Nodes that are not a tree.
     *
     * @return array[]
     */
    public static function not_a_tree_provider(): array {
        $doubled = array_map(fn($i) => ['name' => $i ? "n{$i}" : 'Part', 'children' => [$i + 1, $i + 1]], range(0, 39));
        return [
            'a node that is its own child' => [[['name' => 'Part', 'children' => [0]]]],
            'three nodes in a circle' => [[['name' => 'Part', 'children' => [1]], ['children' => [2]], ['children' => [0]]]],
            'a node with two parents' => [[['name' => 'Part', 'children' => [2]], ['children' => [2]], ['name' => 'Shared']]],
            'each node naming the next one twice' => [[...$doubled, ['name' => 'Last']]],
            'a child that is not in the file' => [[['name' => 'Part', 'children' => [7]]]],
            'a child that is not a whole number' => [[['name' => 'Part', 'children' => [1.4]], ['name' => 'Other']]],
            'a child written as text' => [[['name' => 'Part', 'children' => ['1']], ['name' => 'Other']]],
            'children that are not a list' => [[['name' => 'Part', 'children' => ['a' => 1]], ['name' => 'Other']]],
        ];
    }

    /**
     * A model's nodes are a tree: anything else is refused, and counting its open edges ends all the same.
     *
     * @param array $nodes The model's nodes.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('not_a_tree_provider')]
    public function test_nodes_are_a_tree(array $nodes): void {
        $path = self::nodes($nodes);
        // The refusal comes first: it stops the test before open_edges() where the rule is not kept.
        $errors = glb_inspector::inspect($path)['errors'];
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('put each part under one parent only', $errors[0]);
        $this->assertSame(['Part' => 0], glb_inspector::open_edges($path, ['Part']));
    }

    /**
     * Ordinary trees pass: several scenes that share a root, a node in no scene, and a very deep chain.
     */
    public function test_ordinary_trees_pass(): void {
        $path = self::nodes(
            [['name' => 'Part', 'children' => [1, 2]], ['name' => 'A'], ['name' => 'B'], ['name' => 'Spare']],
            ['scenes' => [['nodes' => [0]], ['nodes' => [0]]]]
        );
        $inspected = glb_inspector::inspect($path);
        $this->assertSame([], $inspected['errors']);
        $this->assertSame(['Part', 'A', 'B', 'Spare'], $inspected['nodes']);

        // Parents before their children, and the other way round.
        $last = 20000;
        $down = array_map(fn($i) => ['name' => "n{$i}"] + ($i < $last ? ['children' => [$i + 1]] : []), range(0, $last));
        $up = array_map(fn($i) => ['name' => "n{$i}"] + ($i > 0 ? ['children' => [$i - 1]] : []), range(0, $last));
        foreach (['n0' => $down, "n{$last}" => $up] as $root => $nodes) {
            $path = self::nodes($nodes);
            $this->assertSame([], glb_inspector::inspect($path)['errors']);
            $this->assertSame([$root => 0], glb_inspector::open_edges($path, [$root]));
        }
    }

    /**
     * Accessors that are not proper ones, or whose data is not all in the file.
     *
     * @return array[]
     */
    public static function accessor_provider(): array {
        return [
            'more elements than the file has, stride 0' => [['count' => 2000000000], ['byteStride' => 0]],
            'more elements than the file has' => [['count' => 2000000000]],
            'one face more than the buffer view has' => [['count' => 15]],
            'a count too large for a whole number' => [['count' => 1e30]],
            'a negative count' => [['count' => -3]],
            'a negative stride' => [[], ['byteStride' => -1]],
            'a type that is a list' => [['type' => ['SCALAR']]],
            'an unknown component type' => [['componentType' => 1]],
            'a negative offset of the accessor' => [['byteOffset' => -3]],
            'a negative offset of the buffer view' => [[], ['byteOffset' => -12]],
            'a buffer view longer than the file' => [[], ['byteLength' => 400]],
            'a buffer view that is not in the file' => [['bufferView' => 9]],
        ];
    }

    /**
     * An accessor's data lies inside its buffer view, and the view inside the file: anything else is refused.
     *
     * @param array $corners Changes to the accessor of the corner numbers.
     * @param array $view Changes to its buffer view.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('accessor_provider')]
    public function test_accessors_keep_to_the_file(array $corners, array $view = []): void {
        // The refusal comes first: it stops the test before open_edges() where the rule is not kept.
        $errors = glb_inspector::inspect(self::file(self::solid($corners, $view)))['errors'];
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('data does not fit inside the file', $errors[0]);
        $this->assertStringContainsString('accessors[1]', $errors[0]);
        $this->assertSame(['Part' => 0], self::open($corners, $view));
    }

    /**
     * Only the corners inside the accessor's own buffer view are counted, whatever count it gives.
     */
    public function test_open_edges_keep_to_the_buffer_view(): void {
        $this->assertSame([], glb_inspector::inspect(self::file(self::solid()))['errors']);
        $this->assertSame(['Part' => 0], self::open());
        // Nine corners are three of the four faces: the edges of the missing face are open.
        $this->assertSame(['Part' => 3], self::open(['count' => 9]));
        // Fifteen corners do not fit the view of twelve: the three bytes after it are not the model's.
        $this->assertSame(['Part' => 0], self::open(['count' => 15]));
    }

    /**
     * A stride of 0 means elements packed one after the other, so a count is always bounded by the file.
     */
    public function test_open_edges_stride_of_zero_is_packed(): void {
        $this->assertSame(['Part' => 3], self::open(['count' => 9], ['byteStride' => 0]));
    }

    /**
     * The work of counting is limited however often a model uses the same data: past the limit nothing is said of a part.
     */
    public function test_open_edges_work_is_limited(): void {
        $path = self::file(self::solid(['count' => 9]));
        $this->assertSame([], glb_inspector::open_edges($path, ['Part'], 10));
        $this->assertSame(['Part' => 3], glb_inspector::open_edges($path, ['Part'], 100));
    }

    /**
     * Files that hold two chunks of a kind, or whose chunks do not fill them.
     *
     * @return array[]
     */
    public static function chunk_layout_provider(): array {
        $clean = self::chunk(self::JSON, '{"asset":{"version":"2.0"}}');
        $other = self::chunk(self::JSON, '{"asset":{"version":"2.0"},"images":[{"uri":"https://example.com/a.png"}]}');
        $bin = self::chunk(self::BIN, 'data');
        return [
            'a second JSON chunk after the BIN chunk' => [$clean . $bin . $other],
            'a second JSON chunk before the BIN chunk' => [$clean . $other . $bin],
            'a second BIN chunk' => [$clean . $bin . $bin],
            'loose bytes at the end' => [$clean . $bin . "\0\0\0"],
            'a BIN chunk longer than the file' => [$clean . pack('VV', 400, self::BIN) . 'data'],
            'a JSON chunk after the length in the header' => [$clean . $bin, $other],
        ];
    }

    /**
     * The JSON that is checked is the JSON that is shown: any other chunk layout is refused, here and by the composer.
     *
     * @param string $body What follows the file's header.
     * @param string $after Bytes after the length the header gives.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('chunk_layout_provider')]
    public function test_one_json_chunk_and_one_bin_chunk(string $body, string $after = ''): void {
        $errors = glb_inspector::inspect(self::file(self::glb($body, $after)))['errors'];
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('is not laid out as a .glb file should be', $errors[0]);
        $this->assertSame([['code' => 'unreadable']], composer_model::read_glb(self::glb($body, $after))['problems']);
    }

    /**
     * The composer reads a model only when its chunks are laid out as the viewer reads them.
     */
    public function test_composer_reads_the_same_layout(): void {
        $bytes = self::solid();
        $second = self::glb(substr($bytes, 12) . self::chunk(self::JSON, '{"asset":{"version":"2.0"}}'));
        $this->assertSame([['code' => 'unreadable']], composer_model::read_glb($second)['problems']);
        $read = composer_model::read_glb($bytes);
        $this->assertSame([], $read['problems']);
        $this->assertCount(4, $read['triangles']['decal']);
    }

    /**
     * Ordinary layouts pass: a JSON chunk alone, with a BIN chunk, and with a chunk of a kind glTF does not know, which
     * readers pass over; so do the models in the test fixtures.
     */
    public function test_ordinary_layouts_pass(): void {
        global $CFG;
        $json = self::chunk(self::JSON, '{"asset":{"version":"2.0"}}');
        $bin = self::chunk(self::BIN, 'data');
        foreach ([$json, $json . $bin, $json . $bin . self::chunk(0x58585858, 'more')] as $body) {
            $this->assertSame([], glb_inspector::inspect(self::file(self::glb($body)))['errors']);
        }
        $fixtures = glob($CFG->dirroot . '/mod/vrroom/tests/fixtures/*.glb');
        $this->assertNotEmpty($fixtures);
        foreach ($fixtures as $fixture) {
            $this->assertSame([], glb_inspector::inspect($fixture)['errors'], $fixture);
        }
    }

    /**
     * A model for a composed room that draws too many triangles is not read: one small mesh used by many nodes counts each time.
     */
    public function test_composer_counts_the_triangles_first(): void {
        $bin = str_repeat("\0", 36);
        $model = fn(int $nodes, int $count) => self::glb(self::chunk(self::JSON, json_encode([
            'asset' => ['version' => '2.0'],
            'buffers' => [['byteLength' => 36]],
            'bufferViews' => [['buffer' => 0, 'byteLength' => 36]],
            'accessors' => [['bufferView' => 0, 'componentType' => 5126, 'type' => 'VEC3', 'count' => 3],
                ['bufferView' => 0, 'componentType' => 5121, 'type' => 'SCALAR', 'count' => $count]],
            'meshes' => [['primitives' => [['attributes' => ['POSITION' => 0], 'indices' => 1]]]],
            'nodes' => array_fill(0, $nodes, ['mesh' => 0]),
            'scenes' => [['nodes' => range(0, $nodes - 1)]],
        ])) . self::chunk(self::BIN, $bin));
        $few = composer_model::read_glb($model(3, 36));
        $this->assertSame([], $few['problems']);
        $this->assertCount(36, $few['triangles']['decal']);
        $many = composer_model::read_glb($model(130000, 36));
        $this->assertSame(['toomany'], array_column($many['problems'], 'code'));
        $this->assertSame([], $many['triangles']['decal']);
    }
}
