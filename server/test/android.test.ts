import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAvds, parseDevices } from '../src/android.ts';

test('lê a lista do adb, com emuladores e telemóveis', () => {
  const out = [
    '* daemon not running; starting now at tcp:5037', '* daemon started successfully', 'List of devices attached',
    'emulator-5554          device product:sdk_gphone64 model:sdk_gphone64_x86_64 device:emu64xa transport_id:1',
    'R58M123ABC            device usb:1-2 product:pixel model:Pixel_8 device:shiba transport_id:2',
    '0123456789ABCDEF      unauthorized usb:1-3 transport_id:3', '',
  ].join('\r\n');
  const d = parseDevices(out);
  assert.equal(d.length, 3);
  assert.deepEqual(d.map((x) => x.state), ['device', 'device', 'unauthorized']);
  assert.equal(d[0].emulator, true);
  assert.equal(d[1].model, 'Pixel 8');
  assert.equal(d[1].emulator, false);
});

test('não inventa aparelhos quando o adb não vê nenhum', () => {
  assert.deepEqual(parseDevices('List of devices attached\n\n'), []);
  assert.deepEqual(parseDevices(''), []);
});

test('lê os emuladores criados e ignora o ruído do emulador', () => {
  const out = 'INFO    | Storing crashdata in: /home/x/crashdata.db\nPixel_8_API_35\nClipy_Pixel\n';
  assert.deepEqual(parseAvds(out), ['Pixel_8_API_35', 'Clipy_Pixel']);
});
