import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { validateCompletion, validatePartRequest, validateUploadCreate } from '../src/uploads/uploads.controller';

const base = { channelId: '00000000-0000-4000-8000-000000000001', filename: 'clip.mp4', size: 6_000_000, contentType: 'video/mp4', title: 'A demo clip', description: '' };
function rejectsBadRequest(run: () => unknown) { assert.throws(run, error => error instanceof BadRequestException); }

test('upload creation validates supported extension, MIME declaration, required metadata and size', () => {
  assert.equal(validateUploadCreate(base, 10_000_000).filename, 'clip.mp4');
  rejectsBadRequest(() => validateUploadCreate({ ...base, filename: 'clip.exe' }, 10_000_000));
  rejectsBadRequest(() => validateUploadCreate({ ...base, contentType: 'video/webm' }, 10_000_000));
  rejectsBadRequest(() => validateUploadCreate({ ...base, size: 10_000_001 }, 10_000_000));
  rejectsBadRequest(() => validateUploadCreate({ ...base, size: 0 }, 10_000_000));
});

test('completion requires every exact, ordered storage part with exact bytes and ETags', () => {
  const size = 12_000_000n;
  const hash1 = 'a'.repeat(64);
  const hash2 = 'b'.repeat(64);
  const stored = [
    { partNumber: 1, etag: '"part-1"', size: 8_000_000, checksumSha256: Buffer.from(hash1, 'hex').toString('base64') },
    { partNumber: 2, etag: '"part-2"', size: 4_000_000, checksumSha256: Buffer.from(hash2, 'hex').toString('base64') },
  ];
  const requested = stored.map(({ partNumber, etag }) => ({ partNumber, etag }));
  const fingerprints = [{ partNumber: 1, sha256: hash1 }, { partNumber: 2, sha256: hash2 }];
  assert.equal(validateCompletion(size, 8_000_000, 2, stored, requested, fingerprints).length, 2);
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, stored, [requested[0]], fingerprints));
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, stored, [requested[0], requested[0]], fingerprints));
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, stored, [{ ...requested[0], etag: 'wrong' }, requested[1]], fingerprints));
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, [stored[0], { ...stored[1], size: 3_999_999 }], requested, fingerprints));
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, stored, requested, [{ ...fingerprints[0], sha256: 'c'.repeat(64) }, fingerprints[1]]));
  rejectsBadRequest(() => validateCompletion(size, 8_000_000, 2, stored, requested));
});

test('part URL request requires a bounded part number and lowercase SHA-256 hex', () => {
  const checksum = 'a'.repeat(64);
  assert.deepEqual(validatePartRequest({ partNumber: 1, sha256: checksum }), { partNumber: 1, sha256: checksum });
  rejectsBadRequest(() => validatePartRequest({ partNumber: 0, sha256: checksum }));
  rejectsBadRequest(() => validatePartRequest({ partNumber: 1, sha256: 'not-a-checksum' }));
});

test('providers may omit checksums only when configured for private object verification', () => {
  const expected = [{partNumber:1,sha256:'a'.repeat(64)}];
  const request = [{partNumber:1,etag:'"1"'}];
  const part = {partNumber:1,etag:'"1"',size:12};
  rejectsBadRequest(() => validateCompletion(12n, 12, 1, [part], request, expected));
  assert.equal(validateCompletion(12n, 12, 1, [part], request, expected, true).length,1);
  rejectsBadRequest(() => validateCompletion(12n, 12, 1, [{...part,checksumSha256:'wrong'}], request, expected, true));
});
