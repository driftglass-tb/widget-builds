// Answers and closes the issue.

import { api, issue, ours } from './shared.mjs';

const { number } = issue();
const { ERROR: error, ADDRESS: address } = process.env;
const log = `https://github.com/${ours}/actions/runs/${process.env.GITHUB_RUN_ID}`;
// In a block of code, so that nothing in it does anything.
const body = address
  ? `It’s built and signed: ${address}`
  : error
    ? `This couldn’t be built:\n\n\`\`\`\`text\n${error.replaceAll('`', '’')}\n\`\`\`\`\n\nOpen a new issue when that’s fixed.`
    : `Something went wrong on our side. The details are in ${log}`;
await api(`repos/${ours}/issues/${number}/comments`, { method: 'POST', body: { body } });
await api(`repos/${ours}/issues/${number}`, { method: 'PATCH', body: { state: 'closed', state_reason: address ? 'completed' : 'not_planned' } });
