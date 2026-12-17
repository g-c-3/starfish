// Writes sample backups sealed by the current app's crypto.js. Records follow src/js/backup.js (createBackup itself needs Capacitor).
// Usage: node native/sandbox/backup-fixtures.mjs <outDir>
import { writeFileSync } from 'node:fs';
import { deriveAesKey, encryptChunk, encryptBackup, toBase64, BACKUP_KDF_ITERATIONS } from '../../src/js/crypto.js';

const dir = process.argv[2], pass = 'pässkey ₹ 123', enc = new TextEncoder();
const file = new Uint8Array(3 * 1024 * 1024 + 5).map((_, i) => i % 251); // two chunks
const body = 'x'.repeat(2 * 1024 * 1024 + 7); // two body pieces
const note = { id: 'a', type: 'note', label: 'Note ₹', body_text: 'line\nnext', encrypted_body: null, tags: ['t'] };
const pic = { id: 'b', type: 'image', label: 'Pic', tags: [] };

const { key, salt } = await deriveAesKey(pass, null, BACKUP_KDF_ITERATIONS);
const lines = [JSON.stringify({ version: 2, salt, kdfIterations: BACKUP_KDF_ITERATIONS, hint: 'h' })];
const put = async (bytes) => lines.push(JSON.stringify(await encryptChunk(key, bytes, lines.length)));
const rec = (o) => put(enc.encode(JSON.stringify(o)));
await rec({ t: 'head', schemaVersion: 1, createdAt: 1, categories: ['notes', 'images'], tags: [{ name: 't' }], settings: {} });
await rec({ t: 'entry', entry: note, nBody: 2, nFile: 0, hasFile: false });
await put(enc.encode(body.slice(0, 2 * 1024 * 1024)));
await put(enc.encode(body.slice(2 * 1024 * 1024)));
await rec({ t: 'entry', entry: pic, nBody: 0, nFile: 2, hasFile: true });
await put(file.slice(0, 3 * 1024 * 1024));
await put(file.slice(3 * 1024 * 1024));
await rec({ t: 'end', entries: 2, files: 1, skippedFiles: 0 });
writeFileSync(`${dir}/v2.dz`, lines.join('\n') + '\n');
writeFileSync(`${dir}/v2-cut.dz`, lines.slice(0, -1).join('\n') + '\n');
const swapped = [...lines]; [swapped[6], swapped[7]] = [swapped[7], swapped[6]];
writeFileSync(`${dir}/v2-swapped.dz`, swapped.join('\n') + '\n');

const v1 = { schemaVersion: 1, createdAt: 1, categories: ['notes', 'images'], tags: [], settings: {},
  entries: [note, { ...pic, fileData: toBase64(file) }] };
writeFileSync(`${dir}/v1.dz`, JSON.stringify(await encryptBackup(pass, enc.encode(JSON.stringify(v1)), 'h')));
