import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, read } from './check.mjs';
import { locate } from './compile.mjs';
import { Refused } from './shared.mjs';
import { describe, signature } from './sign.mjs';

const commit = 'a'.repeat(40);
const form = (repository, id = commit, folder = '_No response_') => `### Repository\n\n${repository}\n\n### Commit\n\n${id}\n\n### Folder\n\n${folder}`;

test('reads the form', () => {
  assert.deepEqual(read(form('https://github.com/me/my-widget.git')), { repository: 'me/my-widget', commit, folder: '' });
  assert.deepEqual(read(form('me/my-widget', commit.toUpperCase(), 'widgets/usage/').replaceAll('\n', '\r\n')), { repository: 'me/my-widget', commit, folder: 'widgets/usage' });
  for (const body of [
    null, 'hello', form('me'), form('me/a/b'), form('me/a b'), form('me/a\nid'), form('me/a?x'), form('me/a', 'main'), form('me/a', `${commit}0`),
    form('me/a', commit, '../a'), form('me/a', commit, 'a/../b'), form('me/a', commit, 'a//b'), form('me/a', commit, '$(id)'), form('me/a', commit, '.git'),
  ]) assert.throws(() => read(body), Refused, body);
});

/** GitHub, with one repository of 1. */
const github = ({ publishers, status = 'behind', isPrivate = false, owner = 1 } = {}) => async path => {
  if (path === 'repos/me/a') return { id: 5, full_name: 'me/a', private: isPrivate, default_branch: 'main', owner: { id: owner, login: 'me' } };
  if (path === 'repos/me/a/contents/driftglass.json') return publishers && { content: Buffer.from(publishers).toString('base64') };
  if (path === `repos/me/a/compare/main...${commit}?per_page=1`) return status && { status };
  return undefined;
};
const ask = (user, answers) => check({ body: form('me/a'), user }, github(answers));
const [me, other] = [{ id: 1, login: 'me' }, { id: 2, login: 'Other' }];

test('only for whoever it belongs to', async () => {
  assert.equal((await ask(me)).owner.id, 1);
  assert.equal((await ask(other, { publishers: '{"publishers":{"whatever":2}}' })).owner.id, 1);
  for (const [user, answers] of [
    [other, {}],
    [{ id: 2, login: 'me' }, {}], // took a name that was given up
    [other, { publishers: '{"publishers":["Other"]}' }],
    [other, { publishers: '{"publishers":{"Other":3}}' }], // had that name before
    [other, { publishers: '{"publishers":null}' }],
    [other, { publishers: 'nonsense' }],
    [me, { isPrivate: true }],
    [me, { status: 'ahead' }],
    [me, { status: 'diverged' }], // such as a commit of a fork
    [me, { status: undefined, owner: 1 }],
  ]) {
    if ('status' in answers && answers.status === undefined) answers.status = null;
    await assert.rejects(ask(user, answers), Refused, JSON.stringify([user, answers]));
  }
});

const request = { repository: 'me/a', repositoryId: 5, commit, folder: '', owner: { id: 1, name: 'me' }, issue: 1 };
const built = { format: 1, id: 'a', title: 'A', description: 'B', version: '1.0', size: 'small', needs: { now: { type: 'clock' } }, compiler: '1.0', files: { 'widget.js': 'x' } };

test('says itself who it is from', () => {
  const script = Buffer.from('script');
  const made = describe({ ...built, publisher: { id: 9, name: 'evil' }, more: 1 }, script, request);
  assert.deepEqual(made.publisher, { id: 1, name: 'me' });
  assert.equal(made.more, undefined);
  assert.ok(!('images' in made));
  assert.deepEqual(describe({ ...built, images: { 'a.png': 'aGk=' } }, script, request).images, { 'a.png': 'aGk=' });
  for (const name of ['a.jpg', 'b/a.jpeg', 'a.webp', 'a.gif']) assert.ok(describe({ ...built, images: { [name]: 'aGk=' } }, script, request).images[name]);
  assert.ok(describe({ ...built, needs: { cam: { type: 'http.image' } } }, script, request).needs.cam);
  assert.equal(made.files['widget.js'], createHash('sha256').update(script).digest('hex'));
  const before = { repository: 5, versions: { '0.9': {} } };
  assert.ok(describe(built, script, request, before));
  assert.throws(() => describe(built, script, request, { ...before, repository: 6 }), Refused);
  assert.throws(() => describe(built, script, request, { repository: 5, versions: { '1.0': { commit, done: true } } }), Refused);
  assert.throws(() => describe(built, script, request, { repository: 5, versions: { '1.0': { commit: 'b' } } }), Refused);
  assert.ok(describe(built, script, request, { repository: 5, versions: { '1.0': { commit, done: false } } }));
  for (const wrong of [{ id: 'A b' }, { title: 'a\nb' }, { size: 'huge' }, { needs: { a: { type: 'run' } } }, { needs: null }, { version: 'x' }, { images: { 'a.png': 5 } }, { images: { 'a.exe': 'aGk=' } }, { images: { 'a.svg': 'aGk=' } }, { images: ['aGk='] }, { images: { 'a.png': 'a'.repeat(1 << 20) } }]) {
    assert.throws(() => describe({ ...built, ...wrong }, script, request), /never should/);
  }
});

test('stays in what was checked out', () => {
  const folder = mkdtempSync(join(tmpdir(), 'widget-builds-'));
  try {
    mkdirSync(join(folder, 'widget', 'a'), { recursive: true });
    mkdirSync(join(folder, 'widget-other'));
    symlinkSync(join(folder, 'widget-other'), join(folder, 'widget', 'b'), 'junction');
    const checkout = join(folder, 'widget');
    assert.ok(locate(checkout, '') && locate(checkout, 'a'));
    assert.throws(() => locate(checkout, 'b'), Refused);
    assert.throws(() => locate(checkout, 'c'), Refused);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test('signs the exact bytes', () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const bytes = Buffer.from('widget');
  const { key, signature: signed } = JSON.parse(signature(bytes, privateKey.export({ type: 'pkcs8', format: 'pem' })));
  assert.match(key, /^[0-9a-f]{16}$/);
  const options = { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' };
  assert.ok(verify('sha256', bytes, options, Buffer.from(signed, 'hex')));
  assert.ok(!verify('sha256', Buffer.from('widgeT'), options, Buffer.from(signed, 'hex')));
});
