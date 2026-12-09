import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMailSender} from '../src/auth/mail';
import {parseConfig} from '../src/config';

const base = {
  NODE_ENV:'test', DATABASE_URL:'postgresql://u:p@localhost/db', REDIS_URL:'redis://localhost:6379',
  APP_ORIGIN:'http://localhost:3001', ACCESS_TOKEN_SECRET:'x'.repeat(32), SMTP_FROM:'sender@example.com',
  S3_ENDPOINT:'http://localhost:9000', S3_PUBLIC_ENDPOINT:'http://localhost:9000',
  S3_BUCKET:'streamhub-test', S3_ACCESS_KEY_ID:'streamhub-local', S3_SECRET_ACCESS_KEY:'s'.repeat(32),
};

test('HTTPS transport requires a key but does not require SMTP credentials', () => {
  assert.throws(() => parseConfig({...base, MAIL_TRANSPORT:'brevo'}), /BREVO_API_KEY/);
  assert.throws(() => parseConfig(base), /SMTP_HOST and SMTP_PORT/);
  assert.equal(parseConfig({...base, MAIL_TRANSPORT:'brevo', BREVO_API_KEY:'x'.repeat(24)}).SMTP_PORT, undefined);
});

test('HTTPS mail uses a fixed endpoint, does not follow redirects, and keeps provider errors generic', async () => {
  const cfg = parseConfig({...base, MAIL_TRANSPORT:'brevo', BREVO_API_KEY:'x'.repeat(24)});
  const mail = createMailSender(cfg, async (url, init) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('api-key'), 'x'.repeat(24));
    assert.deepEqual(JSON.parse(String(init?.body)).to, [{email:'person@example.invalid'}]);
    return new Response('untrusted provider body', {status:429});
  });
  await assert.rejects(() => mail.sendMail('person@example.invalid', 'Verify', 'Test'), /^Error: Email provider returned status 429$/);
});

test('Mailjet requires both API credentials but no SMTP host or port', () => {
  assert.throws(() => parseConfig({...base, MAIL_TRANSPORT:'mailjet', MAILJET_API_KEY:'fixture-key'}), /MAILJET_API_SECRET/);
  const cfg = parseConfig({...base, MAIL_TRANSPORT:'mailjet', MAILJET_API_KEY:'fixture-key', MAILJET_API_SECRET:'fixture-secret'});
  assert.equal(cfg.SMTP_PORT, undefined);
});

test('Mailjet submits one HTTPS message and checks per-message acceptance', async () => {
  const cfg = parseConfig({...base, MAIL_TRANSPORT:'mailjet', MAILJET_API_KEY:'fixture-key', MAILJET_API_SECRET:'fixture-secret'});
  let accepted = true;
  const mail = createMailSender(cfg, async (url, init) => {
    assert.equal(url, 'https://api.mailjet.com/v3.1/send');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Basic ' + Buffer.from('fixture-key:fixture-secret').toString('base64'));
    assert.deepEqual(JSON.parse(String(init?.body)), {Messages:[{
      From:{Email:'sender@example.com',Name:'StreamHub'},To:[{Email:'person@example.invalid'}],Subject:'Verify',TextPart:'Test',
    }]});
    return Response.json({Messages:[{Status:accepted?'success':'error'}]});
  });
  await mail.sendMail('person@example.invalid','Verify','Test');
  accepted = false;
  await assert.rejects(() => mail.sendMail('person@example.invalid','Verify','Test'), /did not accept/);
});
