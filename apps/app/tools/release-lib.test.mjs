import assert from 'node:assert/strict';
import { bump, checkCapConfig, checkVersion, nameFor } from './release-lib.mjs';

assert.equal(nameFor(7), '1.0.7');
assert.deepEqual(checkVersion({ versionCode: 3, versionName: '1.0.3' }, 2), []);
assert.equal(checkVersion({ versionCode: 1, versionName: '1.0.1' }, 2).length, 1, 'minNative 미만');
assert.equal(checkVersion({ versionCode: 0, versionName: '1.0.0' }, 2).length >= 1, true);
assert.equal(checkVersion({ versionCode: 3, versionName: '1.0' }, 2).length, 1);
assert.equal(checkVersion({ versionCode: 2.5, versionName: '1.0.3' }, 2).length, 1);
assert.deepEqual(bump({ versionCode: 3, versionName: '1.0.3', note: 'x' }), { versionCode: 4, versionName: '1.0.4', note: 'x' });
assert.deepEqual(checkCapConfig({ server: { androidScheme: 'https' } }), []);
assert.equal(checkCapConfig({ server: { url: 'http://10.0.2.2:5173', cleartext: true } }).length, 2);
assert.equal(checkCapConfig({ server: { androidScheme: 'http' } }).length, 1);
console.log('release-lib ok');
