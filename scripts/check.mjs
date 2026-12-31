// Reads what an issue asks for, and checks that it's theirs to ask.

import { pathToFileURL } from 'node:url';
import { Refused, api, give, issue, ours, run } from './shared.mjs';

const mostPerDay = 20;

/** The answers in the form, by their label. */
export function read(body) {
  const answers = {};
  for (const part of (body ?? '').replaceAll('\r\n', '\n').split(/^### /m).slice(1)) {
    const [label, ...rest] = part.split('\n');
    answers[label.trim().toLowerCase()] ??= rest.join('\n').trim();
  }
  const repository = (answers.repository ?? '').replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, '');
  const commit = (answers.commit ?? '').toLowerCase();
  const folder = answers.folder === '_No response_' ? '' : (answers.folder ?? '').replaceAll('\\', '/').replace(/^\/|\/$/g, '');
  if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repository)) throw new Refused('The repository has to be such as you/my-widget.');
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Refused('The commit has to be a full id, of 40 letters and digits.');
  const isFolder = folder.length <= 200 && folder.split('/').every(part => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(part));
  if (folder && !isFolder) throw new Refused('The folder can only have letters, digits, dots, hyphens and underscores in its names.');
  return { repository, commit, folder };
}

/** `ask` is how to reach GitHub, so that this can be tested. */
export async function check({ body, user }, ask = api) {
  const { repository, commit, folder } = read(body);
  const about = await ask(`repos/${repository}`);
  if (!about || about.private) throw new Refused('That repository isn’t there, or it isn’t public.');
  // By number, because a name can be given up and taken by someone else.
  let isTheirs = about.owner.id === user.id;
  if (!isTheirs) {
    // From the default branch, and not from the commit: GitHub also finds commits of forks,
    // and in one of those anyone can write anything.
    const file = await ask(`repos/${about.full_name}/contents/driftglass.json`);
    let publishers = {};
    try {
      publishers = JSON.parse(Buffer.from(file?.content ?? '', 'base64')).publishers;
    } catch { /* Then there are none. */ }
    isTheirs = Boolean(publishers) && typeof publishers === 'object' && Object.values(publishers).includes(user.id);
  }
  if (!isTheirs) {
    throw new Refused(`That repository isn’t yours. If it’s of a team, add a driftglass.json to its default branch with {"publishers": {"${user.login}": ${user.id}}}.`);
  }
  // For the same reason, it has to be part of the default branch.
  const branch = encodeURIComponent(about.default_branch);
  const compared = await ask(`repos/${about.full_name}/compare/${branch}...${commit}?per_page=1`);
  if (!compared || !['identical', 'behind'].includes(compared.status)) {
    throw new Refused(`That commit isn’t on the branch ${about.default_branch}. Push it there first.`);
  }
  return {
    repository: about.full_name,
    repositoryId: about.id,
    commit,
    folder,
    owner: { id: about.owner.id, name: about.owner.login },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run(async () => {
    const asked = issue();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = await api(`repos/${ours}/issues?state=all&creator=${encodeURIComponent(asked.user.login)}&since=${since}&per_page=100`);
    const today = recent.filter(one => one.created_at >= since);
    if (today.length > mostPerDay) throw new Refused(`That’s more than ${mostPerDay} in a day. Try again tomorrow.`);
    const request = await check(asked);
    give('request', { ...request, issue: asked.number });
    give('repository', request.repository);
    give('commit', request.commit);
  });
}
