// Says who a widget is from, and signs that. Everything in `out` is from another job, so
// only what's known here is taken from it.

import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Refused, give, published, run } from './shared.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const kinds = [
  'clock', 'system.cpu', 'system.memory', 'system.disks', 'files.json', 'files.newest', 'http.get', 'http.image', 'setting.text',
  'setting.number', 'setting.toggle', 'setting.choice', 'setting.secret', 'storage', 'link', 'links', 'copy',
];

/** The `widget.json` that's signed. `before` is what was published of this widget. */
export function describe(built, script, request, before) {
  const { id, title, description, version, size, needs, compiler, images } = built;
  const isText = (text, most) => typeof text === 'string' && text.trim() !== '' && text.length <= most && !/\p{C}/u.test(text);
  const isRight = /^[a-z0-9-]{1,40}$/.test(id) && isText(title, 60) && isText(description, 200)
    && /^\d+(\.\d+){0,2}$/.test(version) && ['small', 'wide', 'large'].includes(size)
    && needs && typeof needs === 'object' && Object.values(needs).every(need => kinds.includes(need?.type));
  // Driftglass checks what's in them.
  const areImages = images === undefined || (images && typeof images === 'object' && !Array.isArray(images)
    && Object.entries(images).every(([name, data]) => /\.(png|jpe?g|webp|gif)$/.test(name) && typeof data === 'string' && /^[A-Za-z0-9+/]+=*$/.test(data))
    && JSON.stringify(images).length <= 1 << 20);
  if (!isRight || !areImages || script.length > 1 << 20) throw new Error('The compiler gave something that it never should.');
  if (before && before.repository !== request.repositoryId) {
    throw new Refused(`You already have a widget with the id “${id}”, from another repository. Give this one another id.`);
  }
  // One that didn't get finished can be done again.
  const same = before?.versions[version];
  if (same && (same.done || same.commit !== request.commit)) throw new Refused(`Version ${version} of this widget is already there. Raise its version.`);
  return {
    format: 1,
    id,
    title,
    description,
    version,
    size,
    publisher: request.owner,
    source: { repository: request.repository, commit: request.commit, folder: request.folder },
    compiler,
    needs,
    files: { 'widget.js': hash(script) },
    ...(images && { images }),
  };
}

/** What's in `widget.sig`: the name of the key, and two numbers after each other. */
export function signature(bytes, pem) {
  const key = createPrivateKey(pem);
  const { x, y } = createPublicKey(key).export({ format: 'jwk' });
  const numbers = Buffer.concat([Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('hex');
  const signed = sign('sha256', bytes, { key, dsaEncoding: 'ieee-p1363' }).toString('hex');
  return JSON.stringify({ key: hash(numbers).slice(0, 16), signature: signed });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run(async () => {
    const request = JSON.parse(process.env.REQUEST);
    const built = JSON.parse(readFileSync('out/widget.json', 'utf8'));
    const { all } = await published();
    const manifest = describe(built, readFileSync('out/widget.js'), request, all[`${request.owner.id}/${built.id}`]);
    const text = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync('out/widget.json', text);
    writeFileSync('out/widget.sig', signature(text, process.env.SIGNING_KEY));
    give('id', manifest.id);
  });
}
