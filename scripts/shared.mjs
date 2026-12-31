import { appendFileSync, readFileSync } from 'node:fs';

/** Something that whoever asked can do something about. Anything else is a fault of ours. */
export class Refused extends Error {}

export const ours = process.env.GITHUB_REPOSITORY ?? 'driftglass-tb/widget-builds';
export const issue = () => JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).issue;

export async function api(path, { method = 'GET', body } = {}) {
  const reply = await fetch(`https://api.github.com/${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
    body: body && JSON.stringify(body),
  });
  if (reply.status === 404) return undefined;
  if (!reply.ok) throw Object.assign(new Error(`${method} ${path}: HTTP ${reply.status}`), { status: reply.status });
  return reply.status === 204 ? null : reply.json();
}

/** For the next steps and jobs. It's one line, whatever is in it. */
export const give = (name, value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const end = `end-${crypto.randomUUID()}`;
  appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<${end}\n${text}\n${end}\n`);
};

/** Of the release of a version. An id can have hyphens, but no dots. */
export const tagOf = (owner, id, version) => `${owner}.${id}.${version}`;

/** Runs `work`, and passes on why it was refused. */
export async function run(work) {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    console.log('This was refused. The answer to the issue says why.'); // it can have text of a stranger
    give('error', error.message);
  }
}

/** What was published so far, by the number of the owner and the id of the widget. */
export async function published() {
  const file = await api(`repos/${ours}/contents/published.json`);
  return { all: file ? JSON.parse(Buffer.from(file.content, 'base64')) : {}, sha: file?.sha };
}
