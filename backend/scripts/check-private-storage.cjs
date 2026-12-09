'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { DeleteObjectCommand, GetBucketCorsCommand, HeadBucketCommand, PutBucketCorsCommand, S3Client } = require('@aws-sdk/client-s3');
const { parseConfig } = require('../dist/config.js');
const { UploadStorage } = require('../dist/uploads/storage.js');

async function main() {
  let stage = 'validate isolated production configuration';
  let adapter, s3, uploadId, completed = false, cfg;
  const probe = randomUUID();
  const key = '_streamhub-deploy-check/' + probe;
  const type = 'video/mp4';
  const data = Buffer.from('isolated StreamHub deployment probe');
  const sha = createHash('sha256').update(data).digest('base64');
  try {
    cfg = parseConfig(process.env);
    if (cfg.NODE_ENV !== 'production' || cfg.S3_BUCKET !== 'streamhub-quarantine' || !cfg.S3_FORCE_PATH_STYLE) {
      throw new Error('Expected dedicated StreamHub production storage');
    }
    adapter = new UploadStorage();
    s3 = new S3Client({
      endpoint: cfg.S3_ENDPOINT, region: cfg.S3_REGION, forcePathStyle: true, maxAttempts: 2,
      credentials: { accessKeyId: cfg.S3_ACCESS_KEY_ID, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY },
    });
    stage = 'authenticate to the dedicated private bucket';
    await s3.send(new HeadBucketCommand({ Bucket: cfg.S3_BUCKET }));
    stage = 'start SHA-256 multipart upload';
    uploadId = await adapter.createMultipart(key, type, probe);
    stage = 'upload signed test part';
    const signed = await adapter.signPart(key, uploadId, 1, sha, 120);
    const signedOrigin = new URL(signed).origin;
    if (signedOrigin !== new URL(cfg.S3_PUBLIC_ENDPOINT).origin) throw new Error('Unexpected storage host');
    const put = await fetch(signed, {
      method: 'PUT', body: data, headers: { 'x-amz-checksum-sha256': sha },
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    await put.body?.cancel();
    if (!put.ok || !put.headers.get('etag')) throw new Error('Storage did not accept the signed part');
    stage = 'verify provider returns the exact SHA-256 from ListParts';
    const parts = await adapter.listParts(key, uploadId);
    if (parts.length !== 1 || parts[0].size !== data.length
        || (parts[0].checksumSha256 !== sha && !(cfg.S3_VERIFY_PARTS_FROM_OBJECT && parts[0].checksumSha256 === undefined))) {
      throw new Error('Provider omitted or mismatched the part checksum');
    }
    stage = 'configure exact frontend-origin CORS';
    const rule = {
      AllowedOrigins: [cfg.APP_ORIGIN], AllowedMethods: ['PUT'],
      AllowedHeaders: ['content-type', 'x-amz-checksum-sha256'], ExposeHeaders: ['ETag'], MaxAgeSeconds: 300,
    };
    let current;
    try {
      current = (await s3.send(new GetBucketCorsCommand({ Bucket: cfg.S3_BUCKET }))).CORSRules;
    } catch (e) {
      if (e?.name !== 'NoSuchCORSConfiguration' && e?.$metadata?.httpStatusCode !== 404) throw e;
    }
    const groupOK = current?.length === 1
      && current[0].AllowedOrigins?.length === 1 && current[0].AllowedOrigins[0] === cfg.APP_ORIGIN
      && current[0].AllowedMethods?.length === 1 && current[0].AllowedMethods[0] === 'PUT'
      && current[0].AllowedHeaders?.length === 2
      && ['content-type', 'x-amz-checksum-sha256'].every(h => current[0].AllowedHeaders.some(x => x.toLowerCase() === h))
      && current[0].ExposeHeaders?.some(x => x.toLowerCase() === 'etag');
    const defaultRule = current?.length === 1 && current[0].AllowedOrigins?.join(',') === '*'
      && current[0].AllowedHeaders?.join(',') === '*'
      && [...(current[0].AllowedMethods ?? [])].sort().join(',') === 'DELETE,GET,HEAD,POST,PUT';
    if (!groupOK) {
      if (current?.length && !defaultRule) throw new Error('Existing CORS rules need review; not overwritten');
      await s3.send(new PutBucketCorsCommand({ Bucket: cfg.S3_BUCKET, CORSConfiguration: { CORSRules: [rule] } }));
    }
    stage = 'verify frontend PUT preflight';
    const preflight = await fetch(signed, {
      method: 'OPTIONS', redirect: 'manual', signal: AbortSignal.timeout(10000),
      headers: { Origin: cfg.APP_ORIGIN, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'x-amz-checksum-sha256' },
    });
    await preflight.body?.cancel();
    if (!preflight.ok || preflight.headers.get('access-control-allow-origin') !== cfg.APP_ORIGIN
      || !preflight.headers.get('access-control-allow-methods')?.split(',').some(x => x.trim() === 'PUT')) {
      throw new Error('Storage did not accept the exact frontend origin');
    }
    stage = 'complete and verify the private probe object';
    await adapter.complete(key, uploadId, parts);
    completed = true;
    if ((await adapter.head(key)).size !== data.length) throw new Error('Stored object length mismatch');
    if (cfg.S3_VERIFY_PARTS_FROM_OBJECT) {
      stage = 'stream the completed private object and verify its SHA-256';
      const fingerprint = createHash('sha256').update(data).digest('hex');
      if (!await adapter.verifyCompletedObject(key, data.length, data.length, [{partNumber:1,sha256:fingerprint}])) {
        throw new Error('Private object fingerprint did not match');
      }
    }
    stage = 'confirm unsigned object reads are denied';
    const unsigned = new URL(cfg.S3_PUBLIC_ENDPOINT);
    unsigned.pathname = unsigned.pathname.replace(/\/$/, '') + '/' + cfg.S3_BUCKET + '/' + key;
    const attempt = await fetch(unsigned, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000) });
    await attempt.body?.cancel();
    if (![401, 403, 404].includes(attempt.status)) throw new Error('Unexpected unsigned result');
    console.log('StreamHub private storage passed SHA-256, unsigned-read, and CORS checks.');
  } catch (error) {
    const code = typeof error?.$metadata?.httpStatusCode === 'number' ? ' (HTTP ' + error.$metadata.httpStatusCode + ')' : '';
    const known = new Set(['AccessDenied','Forbidden','InvalidAccessKeyId','SignatureDoesNotMatch','AuthorizationHeaderMalformed','InvalidRequest','NotImplemented','NoSuchBucket','InvalidBucketName','BadDigest','InvalidArgument','PermanentRedirect']);
    const safeName = known.has(error?.name) ? ' ' + error.name : '';
    const detail = typeof error?.message === 'string' ? error.message : '';
    const hint = /scope|permission|not authorized/i.test(detail) ? ' [permissions]' :
      /signature|signing/i.test(detail) ? ' [signature]' :
      /not supported|unsupported/i.test(detail) ? ' [unsupported operation]' : '';
    console.error('StreamHub private storage check failed at: ' + stage + code + safeName + hint);
    process.exitCode = 1;
  } finally {
    try {
      if (completed && s3) await s3.send(new DeleteObjectCommand({ Bucket: cfg.S3_BUCKET, Key: key }));
      else if (uploadId && adapter) await adapter.abort(key, uploadId);
    } catch {
      console.error('StreamHub deployment probe cleanup failed.');
      process.exitCode = 1;
    }
    await adapter?.onModuleDestroy();
    s3?.destroy();
  }
}
main();
