import { parseArgs } from '../../../src/cli/args.js'
import { createPrompt } from '../../../src/cli/prompt.js'
import { selectRepositories } from '../../../src/cli/repositories.js'
import { startSession } from '../../../src/cli/session.js'

const options = parseArgs(process.argv.slice(2))
if (options.mode !== 'generate') throw new Error('Expected a generation command')
const prompt = createPrompt()
try {
  const session = await startSession(options, prompt)
  const repositories = await selectRepositories(session, prompt)
  for (const repo of repositories) {
    if (repo.parentId) console.log('PARENT', repo.fullName, repo.parentId)
  }
  console.log('RESULT', JSON.stringify(repositories.map(repo => repo.platform + ':' + repo.fullName).sort()))
} finally {
  prompt.close()
}
