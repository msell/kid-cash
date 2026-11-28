import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const workdir = await mkdtemp(join(tmpdir(), 'kid-cash-playwright-'))
const project = join(workdir, 'supabase')
const projectId = `kid-cash-pw-${randomUUID().slice(0, 8)}`
const children = new Set()
let shuttingDown = false
let startedSupabase = false
let cleanup

function launch(command, args, options) {
  const child = spawn(command, args, { stdio: 'inherit', ...options })
  children.add(child)
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => {
      children.delete(child)
      if (code === 0 || (signal && shuttingDown)) resolve()
      else reject(new Error(`${command} ${args[0]} exited with ${code ?? signal}`))
    })
  })
  return { child, done }
}

async function supabase(args, capture = false) {
  const { child, done } = launch('supabase', args, {
    cwd: workdir,
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
  })
  let output = ''
  child.stdout?.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  await done
  return output
}

function stop() {
  return cleanup ??= cleanUp()
}

async function cleanUp() {
  shuttingDown = true
  await Promise.all([...children].map((child) => new Promise((resolve) => {
    child.once('close', resolve)
    child.kill('SIGTERM')
  })))
  if (startedSupabase) await supabase(['stop', '--no-backup'])
  await rm(workdir, { recursive: true, force: true })
}

async function checkWorkerPort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(48787, '127.0.0.1', resolve)
  })
  await new Promise((resolve) => server.close(resolve))
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop().catch((error) => {
    console.error(error)
    process.exitCode = 1
  }))
}

try {
  await checkWorkerPort()
  await mkdir(project)
  await cp('supabase/migrations', join(project, 'migrations'), { recursive: true })
  await cp('supabase/templates', join(project, 'templates'), { recursive: true })
  const version = (await supabase(['--version'], true)).trim()
  const [major, minor] = version.split('.').map(Number)
  const inboxSection = major > 2 || (major === 2 && minor >= 108) ? 'local_smtp' : 'inbucket'
  const config = await readFile('supabase/config.toml', 'utf8')
  await writeFile(join(project, 'config.toml'), config.replace(/^project_id = .*$/m, `project_id = "${projectId}"`) + `
[api]
port = 55421

[db]
port = 55422
shadow_port = 55420

[db.seed]
enabled = false

[${inboxSection}]
port = 55424

[analytics]
enabled = false
`)
  if (shuttingDown) throw new Error('Test stack cancelled.')
  startedSupabase = true
  await supabase(['start', '--exclude', 'realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor'])
  if (shuttingDown) throw new Error('Test stack cancelled.')
  const { API_URL: url, PUBLISHABLE_KEY, ANON_KEY } = JSON.parse(await supabase(['status', '--output', 'json'], true))
  const key = PUBLISHABLE_KEY ?? ANON_KEY
  if (!url || !key) throw new Error('Supabase did not report a local API URL and public key.')

  const envFile = join(workdir, 'worker.env')
  await writeFile(envFile, `SUPABASE_URL=${url}\nSUPABASE_PUBLISHABLE_KEY=${key}\n`)
  if (shuttingDown) throw new Error('Test stack cancelled.')
  const worker = launch('pnpm', [
    '--filter', '@kid-cash/server', 'dev', '--ip', '127.0.0.1', '--port', '48787',
    '--env-file', envFile,
    '--persist-to', join(workdir, 'wrangler'),
  ], {
    env: {
      ...process.env,
      CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'true',
      CLOUDFLARE_INCLUDE_PROCESS_ENV: 'false',
    },
  })
  await Promise.race([worker.done, (async () => {
    for (let attempt = 0; attempt < 120 && !shuttingDown; attempt++) {
      const response = await fetch('http://127.0.0.1:48787/api/households', {
        signal: AbortSignal.timeout(500),
      }).catch(() => null)
      if (response?.status === 401) return
      await delay(500)
    }
    throw new Error('The test Worker did not start.')
  })()])
  if (shuttingDown) throw new Error('Test stack cancelled.')
  const web = launch('pnpm', ['--filter', '@kid-cash/web', 'dev', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    env: {
      ...process.env,
      KID_CASH_API_PROXY: 'http://127.0.0.1:48787',
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_PUBLISHABLE_KEY: key,
    },
  })
  await Promise.race([worker.done, web.done])
} catch (error) {
  if (!shuttingDown) {
    console.error(error)
    process.exitCode = 1
  }
} finally {
  await stop()
}
