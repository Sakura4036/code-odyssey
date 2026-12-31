const child = require('node:child_process')
const { syncBuiltinESMExports } = require('node:module')
const { basename, join } = require('node:path')
const { homedir } = require('node:os')

if (basename(process.argv[1] || '') === 'index.ts') {
  if (!process.env.HOME || homedir() !== process.env.HOME) throw Error('Expected isolated home')
  const spawn = child.spawn
  child.spawn = function (command, args, options) {
    if (command === 'gh' || command === 'gitee') {
      if (options.shell || args[0] !== 'api') throw Error('Expected shell-free API request')
      const code = 'require(' + JSON.stringify(join(__dirname, 'platform.cjs')) + ')'
      return spawn(process.execPath, ['-e', code, command, ...args], options)
    }
    if (['open', 'xdg-open', 'rundll32.exe'].includes(basename(command))) {
      const code = "require('node:fs').writeFileSync(process.env.OPEN_LOG, JSON.stringify(process.argv.slice(1)))"
      return spawn(process.execPath, ['-e', code, command, ...args], options)
    }
    if (['esbuild', 'esbuild.exe'].includes(basename(command))) return spawn(command, args, options)
    throw Error('Unexpected process ' + command)
  }
  syncBuiltinESMExports()
}
