// Run with the isolated tool directory described in README.md.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const MemoryMap = require('nrf-intel-hex');
const { MicropythonFsHex, microbitBoardId, getIntelHexDeviceMemInfo } = require('@microbit/microbit-fs');
const { isUniversalHex, separateUniversalHex } = require('@microbit/microbit-universal-hex');

assert.ok(process.argv[2] && [undefined, '--check'].includes(process.argv[3]),
  'Usage: node build.cjs RUNTIME_DIRECTORY [--check]');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const source = readFileSync(join(__dirname, 'main.py'), 'utf8');
const output = join(__dirname, 'shakingrun.hex');
const boards = [
  ['V1', 'd3686e669677d456ece9d206a44b8acbe73ddf73e1a3211ff89b93972b953152'],
  ['V2', '66fae07b71777e9e3a6b5122a27930b24cc0be5002ab9a67e92494c54a1645ef'],
].map(([version, hash]) => {
  const hex = readFileSync(join(process.argv[2], version.toLowerCase() + '.hex'), 'utf8');
  assert.equal(sha256(hex), hash, `${version} runtime checksum mismatch`);
  assert.equal(getIntelHexDeviceMemInfo(hex).deviceVersion, version);
  return { boardId: microbitBoardId[version], hex };
});

const fs = new MicropythonFsHex(boards);
fs.write('main.py', source);
const firmware = fs.getUniversalHex();
assert.ok(isUniversalHex(firmware));
const parts = separateUniversalHex(firmware);
assert.deepEqual(parts.map(p => p.boardId), boards.map(b => b.boardId));
for (const { boardId, hex } of parts) {
  const runtime = boards.find(b => b.boardId === boardId);
  const original = MemoryMap.fromHex(runtime.hex);
  const flashed = MemoryMap.fromHex(hex);
  assert.ok(flashed.contains(original), 'Runtime bytes changed');
  const { fsStartAddress, fsEndAddress } = getIntelHexDeviceMemInfo(runtime.hex);
  for (const [address, block] of flashed) {
    if (!original.has(address)) {
      assert.ok(address >= fsStartAddress && address + block.length <= fsEndAddress,
        'Unexpected data outside MicroPython filesystem');
    }
  }
  const reader = new MicropythonFsHex(runtime.hex);
  assert.deepEqual(reader.importFilesFromIntelHex(hex), ['main.py']);
  assert.equal(reader.read('main.py'), source);
  console.log(`0x${boardId.toString(16)}: main.py OK; ${getIntelHexDeviceMemInfo(hex).uPyVersion}`);
}
if (process.argv[3] === '--check') {
  assert.ok(readFileSync(output, 'utf8') === firmware, 'Rebuild shakingrun.hex');
} else {
  writeFileSync(output, firmware);
}
console.log(`${sha256(firmware)}  shakingrun.hex`);
