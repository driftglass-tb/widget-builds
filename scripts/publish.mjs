// Makes a release of a signed widget, and writes it down in published.json.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { api, give, ours, published, tagOf } from './shared.mjs';

const request = JSON.parse(process.env.REQUEST);
const text = readFileSync('out/widget.json');
const { id, title, version } = JSON.parse(text);
const widget = `${request.owner.id}/${id}`;
const tag = tagOf(request.owner.id, id, version);
const sha256 = createHash('sha256').update(text).digest('hex');

async function writeDown(done) {
  for (let attempt = 1; ; attempt++) {
    const { all, sha } = await published();
    const own = (all[widget] ??= { owner: request.owner.name, repository: request.repositoryId, versions: {} });
    const same = own.versions[version];
    if (own.repository !== request.repositoryId || (same && same.sha256 !== sha256)) throw new Error('Someone was faster.');
    own.versions[version] = { commit: request.commit, sha256, issue: request.issue, done: done || Boolean(same?.done) };
    const content = Buffer.from(`${JSON.stringify(all, null, 2)}\n`).toString('base64');
    try {
      await api(`repos/${ours}/contents/published.json`, { method: 'PUT', body: { message: `${done ? 'Publish' : 'Start with'} ${tag}`, content, sha } });
      return;
    } catch (error) {
      if (![409, 422].includes(error.status) || attempt === 5) throw error;
    }
  }
}

// First written down, so that nobody else can get the same id or version in the meantime.
await writeDown(false);

// In a folder of its own, which only has to be put in the right place.
const names = ['widget.json', 'widget.js', 'widget.sig'];
for (const name of names) cpSync(`out/${name}`, `package/${id}/${name}`);
execFileSync('zip', ['-qr', `../${id}.zip`, id], { cwd: 'package' });
const notes = `Built from https://github.com/${request.repository}/tree/${request.commit}/${request.folder}\n\nNobody has reviewed this widget.`;
const files = [`${id}.zip`, ...names.map(name => `out/${name}`)];
const environment = { ...process.env, GH_TOKEN: process.env.GITHUB_TOKEN };
const gh = (...rest) => execFileSync('gh', ['release', ...rest, '--repo', ours], { env: environment, stdio: 'inherit' });
const release = () => api(`repos/${ours}/releases/tags/${tag}`);
/** Does something that another run with the same could just have done. */
const unless = async (isThere, work) => {
  if (await isThere()) return;
  try {
    work();
  } catch (error) {
    if (!await isThere()) throw error;
  }
};
// What's there is the same widget from the same commit, of a run that failed or that's busy.
// So it only gets what's missing, and nothing of it is ever taken away.
await unless(release, () => gh('create', tag, '--title', `${title} ${version}`, '--notes', notes));
for (const file of files) {
  const find = async () => (await release()).assets.find(asset => asset.name === basename(file));
  const isThere = async () => (await find())?.state === 'uploaded';
  // An upload that was cut off is in the way, and can't be used by anyone.
  const rest = await find();
  if (rest?.state === 'starter') gh('delete-asset', tag, rest.name, '--yes');
  await unless(isThere, () => gh('upload', tag, file));
}
await writeDown(true);
give('address', `https://github.com/${ours}/releases/tag/${tag}`);
