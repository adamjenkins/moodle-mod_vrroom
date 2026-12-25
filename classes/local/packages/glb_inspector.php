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
 * What a binary glTF (GLB) file holds, and whether VR room may show it (DESIGN-exhibit-framework-BUILD section 6).
 *
 * Reads the 12-byte header, the JSON chunk and the image headers in the BIN chunk; decodes nothing else. Refuses:
 * - a file that is not glTF 2.0 binary, or whose chunks do not fill it or hold more than one JSON or BIN chunk;
 * - nodes that are not a tree (a node with two parents, or below itself);
 * - an accessor whose data is not all in the file;
 * - any buffer or image with a uri (external addresses would be fetched by every student's browser; data URIs hide
 *   content from these checks): all data must be in the file's own BIN chunk;
 * - a required extension the viewer cannot decode (Draco, Meshopt, KTX2 and anything not in ALLOWED_EXTENSIONS),
 *   with the fix a maker can apply;
 * - a JSON chunk larger than MAX_JSON (PHP decodes it whole).
 * It counts what the advice on phones and headsets is about (package_limits::ADVICE, never a refusal): triangles,
 * draw calls (mesh primitives used by nodes), nodes, animation clips and keyframes, and each embedded image's size
 * (from its PNG, JPEG or WebP header) and its decoded memory.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class glb_inspector {
    /**
     * @var string[] Extensions a GLB may require: the ones three.js r186's GLTFLoader reads without a decoder (WebP
     *     textures are decoded by the browser, as any picture).
     */
    public const ALLOWED_EXTENSIONS = [
        'KHR_materials_clearcoat', 'KHR_materials_dispersion', 'KHR_materials_emissive_strength', 'KHR_materials_ior',
        'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission',
        'KHR_materials_unlit', 'KHR_materials_volume', 'KHR_materials_anisotropy', 'KHR_texture_transform',
        'KHR_mesh_quantization', 'KHR_lights_punctual', 'EXT_texture_webp',
    ];

    /**
     * @var array Compressed formats the viewer has no decoder for: extension => the lang string (mod_vrroom) of the
     *     message, which says how to export without it.
     */
    public const COMPRESSED = [
        'KHR_draco_mesh_compression' => 'glbcheck_usesdraco',
        'EXT_meshopt_compression' => 'glbcheck_usesmeshopt',
        'KHR_texture_basisu' => 'glbcheck_usesbasisu',
    ];

    /**
     * @var int Most bytes of the JSON chunk: PHP decodes it whole in memory (some ten times its size), so a chunk past
     *     this is refused rather than left to end the upload with a white screen. A model's size is otherwise unlimited:
     *     its geometry and pictures are in the BIN chunk, which is never read whole.
     */
    public const MAX_JSON = 134217728;

    /** @var int[] The numbers in one element of each accessor type. */
    private const TYPE_WIDTHS = ['SCALAR' => 1, 'VEC2' => 2, 'VEC3' => 3, 'VEC4' => 4, 'MAT2' => 4, 'MAT3' => 9, 'MAT4' => 16];

    /** @var int[] The bytes of a number of each component type. */
    private const COMPONENT_BYTES = [5120 => 1, 5121 => 1, 5122 => 2, 5123 => 2, 5125 => 4, 5126 => 4];

    /** @var int Most steps open_edges() takes: each is a little work in PHP, and the upload waits for the answer. */
    public const MAX_STEPS = 50000000;

    /**
     * Inspect a GLB file.
     *
     * @param string $path The file.
     * @param bool $stored True for a model a site took in before (a restored course): it is not refused for a fault that
     *     only later versions look for, its nodes not a tree or an accessor's data not all there.
     * @return array {errors: string[], nodes: string[] (names), clips: string[] (names), stats: {triangles,
     *     drawcalls, nodes, clips, keyframes, images: [{width, height, mime}], texturebytes, bytes}, farapart: bool (its
     *     lighter mesh for afar, a node "far", does not share the skin and the points of the full one)}
     */
    public static function inspect(string $path, bool $stored = false): array {
        $result = ['errors' => [], 'nodes' => [], 'clips' => [], 'farapart' => false,
            'stats' => ['triangles' => 0, 'drawcalls' => 0,
            'nodes' => 0, 'clips' => 0, 'keyframes' => 0, 'images' => [], 'texturebytes' => 0, 'bytes' => 0]];
        $size = is_file($path) ? (int)filesize($path) : 0;
        $result['stats']['bytes'] = $size;
        $handle = $size >= 20 ? fopen($path, 'rb') : false;
        if (!$handle) {
            $result['errors'][] = get_string('glbcheck_notglb', 'mod_vrroom');
            return $result;
        }
        try {
            $header = unpack('a4magic/Vversion/Vlength', (string)fread($handle, 12));
            if (
                !$header || $header['magic'] !== 'glTF' || $header['version'] !== 2 || $header['length'] > $size
                    || $header['length'] < 20
            ) {
                $result['errors'][] = get_string('glbcheck_notgltf2', 'mod_vrroom');
                return $result;
            }
            $chunk = unpack('Vlength/Vtype', (string)fread($handle, 8));
            if (
                !$chunk || $chunk['type'] !== 0x4E4F534A || $chunk['length'] > self::MAX_JSON
                    || 20 + $chunk['length'] > $header['length']
            ) {
                $result['errors'][] = get_string('glbcheck_nojsonchunk', 'mod_vrroom', self::MAX_JSON);
                return $result;
            }
            $chunks = self::chunks($size, function (int $at, int $length) use ($handle): string {
                fseek($handle, $at);
                return (string)fread($handle, $length);
            });
            if (!$chunks) {
                $result['errors'][] = get_string('glbcheck_chunks', 'mod_vrroom');
                return $result;
            }
            fseek($handle, $chunks['json'][0]);
            $json = $chunks['json'][1] ? (string)fread($handle, $chunks['json'][1]) : '';
            $gltf = json_decode($json, true, 64);
            if (!is_array($gltf)) {
                $result['errors'][] = get_string('glbcheck_badjson', 'mod_vrroom');
                return $result;
            }
            [$binat, $binlength] = $chunks['bin'] ?? [null, 0];
            self::check_uris($gltf, $result['errors']);
            self::check_extensions($gltf, $result['errors']);
            if (!$stored) {
                self::check_tree($gltf, $result['errors']);
                self::check_accessors($gltf, $binlength, $result['errors']);
            }
            self::count($gltf, $result);
            self::images($gltf, $handle, $binat, $binlength, $result);
        } finally {
            fclose($handle);
        }
        return $result;
    }

    /**
     * The glTF document of a stored model.
     *
     * @param string $path The file. Only its JSON is read, not its shapes and pictures.
     * @return array [] when it is no GLB as VR room reads it.
     */
    public static function document(string $path): array {
        $handle = is_file($path) ? fopen($path, 'rb') : false;
        if (!$handle) {
            return [];
        }
        $read = function (int $at, int $length) use ($handle): string {
            fseek($handle, $at);
            return $length > 0 ? (string)fread($handle, $length) : '';
        };
        try {
            $chunks = self::chunks((int)filesize($path), $read);
            $gltf = $chunks && $chunks['json'][1] <= self::MAX_JSON ? json_decode($read(...$chunks['json']), true, 64) : null;
        } finally {
            fclose($handle);
        }
        return is_array($gltf) ? $gltf : [];
    }

    /**
     * Where a GLB's chunks are, or null when it is not laid out as VR room reads it: the 12-byte header of a glTF 2.0
     * file whose length is the file's, one JSON chunk first, at most one BIN chunk, and nothing after the last chunk. The
     * viewer keeps the last chunk of each kind, so with two of a kind what is checked here could differ from what is
     * shown. Chunks of other kinds are passed over, as glTF asks and as the viewer does.
     *
     * @param int $size The file's size in bytes.
     * @param callable $read Gets an offset and a length, returns those bytes of the file as a string.
     * @return array|null {json: [offset, length], bin: [offset, length] or null}
     */
    public static function chunks(int $size, callable $read): ?array {
        $header = $size >= 20 ? unpack('a4magic/Vversion/Vlength', $read(0, 12)) : false;
        if (!$header || $header['magic'] !== 'glTF' || $header['version'] !== 2 || $header['length'] !== $size) {
            return null;
        }
        $json = null;
        $bin = null;
        $at = 12;
        while ($at < $size) {
            $chunk = $at + 8 <= $size ? unpack('Vlength/Vtype', $read($at, 8)) : false;
            if (!$chunk || $at + 8 + $chunk['length'] > $size) {
                return null;
            }
            $isjson = $chunk['type'] === 0x4E4F534A;
            $isbin = $chunk['type'] === 0x004E4942;
            // The first chunk is the JSON, and no other is; there is one BIN chunk at most.
            if ($isjson !== ($json === null) || ($isbin && $bin !== null)) {
                return null;
            }
            if ($isjson) {
                $json = [$at + 8, $chunk['length']];
            } else if ($isbin) {
                $bin = [$at + 8, $chunk['length']];
            }
            $at += 8 + $chunk['length'];
        }
        return ['json' => $json, 'bin' => $bin];
    }

    /**
     * How many open edges each named node's meshes have (and its children's): edges used by one triangle only, after
     * vertices at the same place are joined. A part with open edges is not closed: cut, it shows gaps where the
     * viewer's back-face cap has nothing to draw. Only triangle lists with indices are counted (others count as 0), and
     * only those whose data lies within the file (see values()).
     *
     * @param string $path A GLB file that inspect() accepted.
     * @param string[] $names The nodes to count.
     * @param int $most Most steps to take (a node, a primitive or an accessor's element is one): a few bytes can use the
     *     same mesh any number of times. Past it, only the nodes counted by then are returned.
     * @return int[] node name => open edges
     */
    public static function open_edges(string $path, array $names, int $most = self::MAX_STEPS): array {
        $data = (string)file_get_contents($path);
        $chunks = self::chunks(strlen($data), fn(int $at, int $length): string => substr($data, $at, $length));
        if (!$chunks) {
            return [];
        }
        $gltf = json_decode(substr($data, ...$chunks['json']), true, 64);
        $gltf = is_array($gltf) ? $gltf : [];
        $nodes = is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [];
        $steps = 0;
        $counts = [];
        foreach ($nodes as $index => $node) {
            $name = $node['name'] ?? null;
            if (!in_array($name, $names, true)) {
                continue;
            }
            $edges = [];
            $stack = [$index];
            $visited = [$index => true];
            while ($stack) {
                $at = $nodes[array_pop($stack)];
                if (++$steps > $most) {
                    return $counts;
                }
                foreach (is_array($at['children'] ?? null) ? $at['children'] : [] as $child) {
                    $child = self::whole($child);
                    if ($child !== null && isset($nodes[$child]) && !isset($visited[$child])) {
                        $visited[$child] = true;
                        $stack[] = $child;
                    }
                }
                $mesh = $gltf['meshes'][self::whole($at['mesh'] ?? null) ?? -1] ?? null;
                foreach (is_array($mesh['primitives'] ?? null) ? $mesh['primitives'] : [] as $primitive) {
                    if (++$steps > $most) {
                        return $counts;
                    }
                    $triangles = self::whole($primitive['mode'] ?? 4) === 4;
                    if (!$triangles || !isset($primitive['indices'], $primitive['attributes']['POSITION'])) {
                        continue;
                    }
                    $places = self::accessor($gltf, $chunks['bin'], $primitive['attributes']['POSITION'], 'VEC3');
                    $corners = self::accessor($gltf, $chunks['bin'], $primitive['indices'], 'SCALAR');
                    if (!$places || !$corners) {
                        continue;
                    }
                    $steps += $places['count'] + $corners['count'];
                    if ($steps > $most) {
                        return $counts;
                    }
                    // Rounded, and -0 made 0, so the same corner is one key whatever side of zero it came from.
                    $positions = array_map(
                        fn($p) => sprintf(
                            '%.4f,%.4f,%.4f',
                            round($p[0], 4) + 0.0,
                            round($p[1], 4) + 0.0,
                            round($p[2], 4) + 0.0
                        ),
                        self::values($data, $places)
                    );
                    $indices = array_map(fn($i) => $i[0], self::values($data, $corners));
                    for ($t = 0; $t + 2 < count($indices); $t += 3) {
                        for ($e = 0; $e < 3; $e++) {
                            $a = $positions[$indices[$t + $e]] ?? '';
                            $b = $positions[$indices[$t + ($e + 1) % 3]] ?? '';
                            $key = strcmp($a, $b) < 0 ? "{$a}|{$b}" : "{$b}|{$a}";
                            $edges[$key] = ($edges[$key] ?? 0) + 1;
                        }
                    }
                }
            }
            $counts[$name] = count(array_filter($edges, fn($used) => $used === 1));
        }
        return $counts;
    }

    /**
     * Where an accessor's elements are in the BIN chunk, or null when it is not a proper accessor: its type and component
     * type are glTF's, and its count, stride and offsets keep every element inside its buffer view, and the view inside
     * the BIN chunk. As in composer_model's read_accessor(), a stride of 0 means elements packed one after the other.
     *
     * @param array $gltf The JSON.
     * @param int $binlength The BIN chunk's length.
     * @param mixed $accessor The accessor.
     * @return array|null {start: int (null with no buffer view: its values are zeros or sparse), stride: int, count: int}
     */
    private static function placement(array $gltf, int $binlength, $accessor): ?array {
        $type = is_array($accessor) ? ($accessor['type'] ?? null) : null;
        $width = is_string($type) ? (self::TYPE_WIDTHS[$type] ?? null) : null;
        $bytes = self::COMPONENT_BYTES[self::whole($accessor['componentType'] ?? null) ?? -1] ?? null;
        $count = self::whole($accessor['count'] ?? null);
        if ($width === null || $bytes === null || $count === null) {
            return null;
        }
        $element = $bytes * $width;
        if (!isset($accessor['bufferView'])) {
            return ['start' => null, 'stride' => $element, 'count' => $count];
        }
        $view = $gltf['bufferViews'][self::whole($accessor['bufferView']) ?? -1] ?? null;
        if (!is_array($view)) {
            return null;
        }
        $offset = self::whole($accessor['byteOffset'] ?? 0);
        $viewat = self::whole($view['byteOffset'] ?? 0);
        $viewlength = self::whole($view['byteLength'] ?? null);
        $stride = self::whole($view['byteStride'] ?? 0);
        // All the data is in the file's own BIN chunk, which is buffer 0.
        $own = self::whole($view['buffer'] ?? 0) === 0;
        if (!$own || $offset === null || $viewat === null || $viewlength === null || $stride === null) {
            return null;
        }
        $stride = $stride ?: $element;
        if (
            $stride < $element || $viewat + $viewlength > $binlength
                || ($count > 0 && $offset + $stride * ($count - 1) + $element > $viewlength)
        ) {
            return null;
        }
        return ['start' => $viewat + $offset, 'stride' => $stride, 'count' => $count];
    }

    /**
     * Where an accessor's elements are in the file and how to read them, or null when open_edges() cannot.
     *
     * @param array $gltf The JSON.
     * @param int[]|null $bin The BIN chunk: [offset, length].
     * @param mixed $index The accessor's index.
     * @param string $type The accessor type wanted ('VEC3' for positions, 'SCALAR' for indices).
     * @return array|null {start: int, stride: int, count: int, format: string (for unpack())}
     */
    private static function accessor(array $gltf, ?array $bin, $index, string $type): ?array {
        $accessor = $gltf['accessors'][self::whole($index) ?? -1] ?? null;
        $placed = $bin ? self::placement($gltf, $bin[1], $accessor) : null;
        if (!$placed || $placed['start'] === null || $accessor['type'] !== $type) {
            return null;
        }
        $formats = [5121 => 'C', 5123 => 'v', 5125 => 'V'] + ($type === 'VEC3' ? [5126 => 'g'] : []);
        $format = $formats[self::whole($accessor['componentType'])] ?? null;
        if ($format === null) {
            return null;
        }
        $placed['start'] += $bin[0];
        return $placed + ['format' => $format . self::TYPE_WIDTHS[$type]];
    }

    /**
     * An accessor's elements, each a list of its numbers.
     *
     * @param string $data The file.
     * @param array $accessor What accessor() found.
     * @return array[]
     */
    private static function values(string $data, array $accessor): array {
        $values = [];
        for ($i = 0; $i < $accessor['count']; $i++) {
            $values[] = array_values(unpack($accessor['format'], $data, $accessor['start'] + $i * $accessor['stride']));
        }
        return $values;
    }

    /**
     * A JSON number as a whole number of 0 or more (JSON may write 3 as 3.0), or null when it is not one.
     *
     * @param mixed $value The value.
     * @return int|null
     */
    private static function whole($value): ?int {
        if (is_float($value) && $value >= 0 && $value < 2 ** 53 && floor($value) === $value) {
            return (int)$value;
        }
        return is_int($value) && $value >= 0 ? $value : null;
    }

    /**
     * Refuse an accessor (a list of numbers of the model) that is not a proper one or whose data is not all in the file.
     *
     * @param array $gltf The JSON.
     * @param int $binlength The BIN chunk's length.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_accessors(array $gltf, int $binlength, array &$errors): void {
        foreach (is_array($gltf['accessors'] ?? null) ? $gltf['accessors'] : [] as $i => $accessor) {
            if (self::placement($gltf, $binlength, $accessor) === null) {
                $errors[] = get_string('glbcheck_accessordamaged', 'mod_vrroom', $i);
                return;
            }
        }
    }

    /**
     * Refuse nodes that are not a tree, or several, as glTF asks: every child is a node of the file, named once, by one
     * parent only, and no node is below itself. Nodes in no scene, and several scenes, are fine.
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_tree(array $gltf, array &$errors): void {
        $nodes = is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [];
        $parents = [];
        foreach ($nodes as $index => $node) {
            $children = is_array($node) ? ($node['children'] ?? []) : [];
            foreach (is_array($children) && array_is_list($children) ? $children : [null] as $child) {
                $child = self::whole($child);
                if ($child === null || !isset($nodes[$child]) || isset($parents[$child])) {
                    $errors[] = get_string('glbcheck_nottree', 'mod_vrroom', $index);
                    return;
                }
                $parents[$child] = $index;
            }
        }
        // With one parent each, the way up from a node either ends at a root or comes back to a node of the same way.
        $seen = [];
        foreach ($nodes as $index => $node) {
            for ($at = $index; $at !== null && !isset($seen[$at]); $at = $parents[$at] ?? null) {
                $seen[$at] = $index;
            }
            if ($at !== null && $seen[$at] === $index) {
                $errors[] = get_string('glbcheck_nottree', 'mod_vrroom', $at);
                return;
            }
        }
    }

    /**
     * Refuse any buffer or image with a uri: everything must be in the file's own BIN chunk.
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_uris(array $gltf, array &$errors): void {
        foreach (['buffers', 'images'] as $list) {
            foreach (is_array($gltf[$list] ?? null) ? $gltf[$list] : [] as $i => $entry) {
                if (is_array($entry) && array_key_exists('uri', $entry)) {
                    $datauri = str_starts_with((string)$entry['uri'], 'data:');
                    if ($list === 'images') {
                        $key = $datauri ? 'glbcheck_uripicturedata' : 'glbcheck_uripictureexternal';
                    } else {
                        $key = $datauri ? 'glbcheck_urimodeldata' : 'glbcheck_urimodelexternal';
                    }
                    $errors[] = get_string($key, 'mod_vrroom', (object)['list' => $list, 'index' => $i]);
                }
            }
        }
    }

    /**
     * Refuse required extensions the viewer cannot decode.
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_extensions(array $gltf, array &$errors): void {
        foreach (is_array($gltf['extensionsRequired'] ?? null) ? $gltf['extensionsRequired'] : [] as $name) {
            $name = (string)$name;
            if (isset(self::COMPRESSED[$name])) {
                $errors[] = get_string(self::COMPRESSED[$name], 'mod_vrroom');
            } else if (!in_array($name, self::ALLOWED_EXTENSIONS, true)) {
                $errors[] = get_string('glbcheck_unknownextension', 'mod_vrroom', $name);
            }
        }
    }

    /**
     * Count nodes, names, triangles, draw calls, clips and keyframes.
     *
     * @param array $gltf The JSON.
     * @param array $result The result, filled in.
     */
    private static function count(array $gltf, array &$result): void {
        $accessors = is_array($gltf['accessors'] ?? null) ? $gltf['accessors'] : [];
        $countof = fn($i) => is_int($i) && isset($accessors[$i]['count']) ? (int)$accessors[$i]['count'] : 0;
        $nodes = is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [];
        $meshes = is_array($gltf['meshes'] ?? null) ? $gltf['meshes'] : [];
        $result['stats']['nodes'] = count($nodes);
        $result['farapart'] = self::far_apart($gltf);
        // Each mesh is counted once, however many nodes use it: [draw calls, triangles].
        $counted = [];
        foreach ($nodes as $node) {
            if (is_array($node) && is_string($node['name'] ?? null) && $node['name'] !== '') {
                $result['nodes'][] = $node['name'];
            }
            $index = is_array($node) && is_int($node['mesh'] ?? null) ? $node['mesh'] : null;
            if ($index === null || !isset($meshes[$index])) {
                continue;
            }
            if (!isset($counted[$index])) {
                $counted[$index] = [0, 0];
                $primitives = $meshes[$index]['primitives'] ?? null;
                foreach (is_array($primitives) ? $primitives : [] as $primitive) {
                    $counted[$index][0]++;
                    $mode = (int)($primitive['mode'] ?? 4);
                    $vertices = isset($primitive['indices']) ? $countof($primitive['indices'])
                        : $countof($primitive['attributes']['POSITION'] ?? null);
                    if ($mode === 4) {
                        $counted[$index][1] += intdiv($vertices, 3);
                    } else if ($mode === 5 || $mode === 6) {
                        $counted[$index][1] += max(0, $vertices - 2);
                    }
                }
            }
            $result['stats']['drawcalls'] += $counted[$index][0];
            $result['stats']['triangles'] += $counted[$index][1];
        }
        foreach (is_array($gltf['animations'] ?? null) ? $gltf['animations'] : [] as $i => $animation) {
            $result['stats']['clips']++;
            $result['clips'][] = is_string($animation['name'] ?? null) ? $animation['name'] : 'animation ' . $i;
            foreach (is_array($animation['samplers'] ?? null) ? $animation['samplers'] : [] as $sampler) {
                $result['stats']['keyframes'] += $countof($sampler['input'] ?? null);
            }
        }
    }

    /**
     * Whether a model's lighter mesh for afar (a node "far", figure.js) is not made as it should be: a skinned mesh on the
     * same skin and with the same points as another one, with triangles of its own only.
     *
     * @param array $gltf The JSON.
     * @return bool false too when there is no such node
     */
    private static function far_apart(array $gltf): bool {
        $nodes = array_filter(is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [], 'is_array');
        $isfar = fn(array $node) => ($node['name'] ?? null) === 'far';
        $far = array_filter($nodes, $isfar);
        if (!$far) {
            return false;
        }
        // Skin and points of a node's mesh in one key: each mesh is looked at once, however many nodes have it.
        $points = [];
        $key = function (array $node) use ($gltf, &$points): ?string {
            [$mesh, $skin] = [$node['mesh'] ?? null, $node['skin'] ?? null];
            if (!is_int($mesh) || !is_int($skin)) {
                return null;
            }
            if (!array_key_exists($mesh, $points)) {
                $attributes = [];
                $primitives = $gltf['meshes'][$mesh]['primitives'] ?? null;
                foreach (is_array($primitives) ? $primitives : [] as $primitive) {
                    $of = is_array($primitive) && is_array($primitive['attributes'] ?? null) ? $primitive['attributes'] : [];
                    ksort($of);
                    $attributes[] = $of;
                }
                $points[$mesh] = $attributes ? hash('sha256', serialize($attributes)) : null;
            }
            return $points[$mesh] === null ? null : $skin . ' ' . $points[$mesh];
        };
        $near = array_flip(array_filter(array_map($key, array_diff_key($nodes, $far)), 'is_string'));
        foreach ($far as $node) {
            $wanted = $key($node);
            if ($wanted === null || !isset($near[$wanted])) {
                return true;
            }
        }
        return false;
    }

    /**
     * The embedded images' sizes from their PNG, JPEG or WebP headers, and the memory they take decoded (RGBA, with mips).
     *
     * @param array $gltf The JSON.
     * @param resource $handle The open file.
     * @param int|null $binat Where the BIN chunk's data starts.
     * @param int $binlength Its length.
     * @param array $result The result, filled in.
     */
    private static function images(array $gltf, $handle, ?int $binat, int $binlength, array &$result): void {
        $views = is_array($gltf['bufferViews'] ?? null) ? $gltf['bufferViews'] : [];
        foreach (is_array($gltf['images'] ?? null) ? $gltf['images'] : [] as $i => $image) {
            $view = is_array($image) && is_int($image['bufferView'] ?? null) ? ($views[$image['bufferView']] ?? null) : null;
            if (!$view || $binat === null) {
                continue;
            }
            $offset = (int)($view['byteOffset'] ?? 0);
            $length = (int)($view['byteLength'] ?? 0);
            if ($offset < 0 || $length <= 0 || $offset + $length > $binlength) {
                $result['errors'][] = get_string('glbcheck_picturedamaged', 'mod_vrroom', $i);
                continue;
            }
            fseek($handle, $binat + $offset);
            $head = (string)fread($handle, min($length, 65536));
            $size = image_header::size($head);
            if ($size === null) {
                $result['errors'][] = get_string('glbcheck_picturenotimage', 'mod_vrroom', $i);
                continue;
            }
            $result['stats']['images'][] = $size;
            $result['stats']['texturebytes'] += (int)round($size['width'] * $size['height'] * 4 * 4 / 3);
        }
    }
}
