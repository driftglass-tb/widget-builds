// Compiles a widget with the compiler of Driftglass. It only reads the files of the widget.

import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Refused, run } from './shared.mjs';

/** The folder with the widget, which can't lead to anywhere outside of what was checked out. */
export function locate(checkout, folder) {
  const root = realpathSync(checkout);
  let found;
  try {
    found = realpathSync(join(root, folder));
  } catch {
    throw new Refused(`There is no folder “${folder}” in that commit.`);
  }
  if (found !== root && !found.startsWith(root + sep)) throw new Refused('That folder is a link to somewhere else.');
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run(async () => {
  const { folder } = JSON.parse(process.env.REQUEST);
  const toolkit = '../../driftglass/extensions/widget-toolkit';
  const [{ compile }, typescript] = await Promise.all([import(`${toolkit}/compiler.mjs`), import(`${toolkit}/typescript.mjs`)]);
  if (!typescript.isThere()) await typescript.download();
  const { errors, files } = compile(locate('widget', folder), typescript.load());
  if (errors.length) throw new Refused(errors.slice(0, 50).join('\n').slice(0, 5000));
  mkdirSync('out', { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join('out', name), text);
});
