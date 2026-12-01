const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/jurisdiction.js').default;
function check(country, method = 'GET') {
 const headers = {}; let body;
 const response = { setHeader: (key, value) => headers[key] = value, end: value => body = JSON.parse(value) };
 handler({ method, headers: { 'x-vercel-ip-country': country } }, response);
 return { body, headers, status: response.statusCode };
}
test('blocks US, does not cache country decisions, and allows non-US signals', () => {
 assert.equal(check('US').body.restricted, true);
 assert.equal(check('us').body.restricted, true);
 assert.equal(check('DE').body.restricted, false);
 assert.equal(check('US').headers['Cache-Control'], 'private, no-store, max-age=0');
});
test('does not invent a jurisdiction for missing or malformed country headers', () => {
 for (const country of [undefined, '', 'unknown', ['US'], 'US,DE']) {
  assert.deepEqual(check(country).body, { country: null, restricted: false });
 }
 assert.equal(check('US', 'POST').status, 405);
});
test('US remains blocked while additional country codes can be configured', () => {
 const original = process.env.RESTRICTED_COUNTRIES;
 try {
  process.env.RESTRICTED_COUNTRIES = 'CA, GB';
  assert.equal(check('CA').body.restricted, true);
  assert.equal(check('US').body.restricted, true);
  assert.equal(check('DE').body.restricted, false);
 } finally { if (original === undefined) delete process.env.RESTRICTED_COUNTRIES; else process.env.RESTRICTED_COUNTRIES = original; }
});
function withEnv(value, run) {
 const original = process.env.VERCEL_ENV;
 try { if (value === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = value; return run(); }
 finally { if (original === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = original; }
}
test('Vercel production reports an unknown location instead of "not restricted" when the country is missing or malformed', () => {
 withEnv('production', () => {
  for (const country of [undefined, '', 'unknown', ['US'], 'US,DE']) {
   const result = check(country);
   assert.equal(result.status, 200);
   assert.deepEqual(result.body, { country: null, restricted: null, unknown: true });
   assert.equal(result.headers['Cache-Control'], 'private, no-store, max-age=0');
  }
  assert.deepEqual(check('US').body, { country: 'US', restricted: true });
  assert.deepEqual(check('de').body, { country: 'DE', restricted: false });
  assert.equal(check(undefined, 'POST').status, 405);
 });
});
test('outside Vercel production a missing country keeps the previous answer', () => {
 for (const env of [undefined, 'preview', 'development', 'Production']) {
  withEnv(env, () => assert.deepEqual(check(undefined).body, { country: null, restricted: false }));
 }
});
