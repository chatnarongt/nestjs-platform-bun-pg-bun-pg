import cluster from 'node:cluster'
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { PlatformBun } from './libs/platform-bun/platform-bun.adapter.js'
import { BunWsAdapter } from './libs/platform-bun/ws.adapter.js'
import { AppModule } from './modules/app/index.js'

/** CPU limit visible to this container: cgroup v2 `cpu.max`, forked by WEB_CONCURRENCY. */
function cpuLimit() {
  if (process.env.WEB_CONCURRENCY) return Number(process.env.WEB_CONCURRENCY)
  try {
    const [quota, period] = readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/)
    if (quota !== 'max') return Math.max(1, Math.ceil(Number(quota) / Number(period)))
  } catch {}
  return availableParallelism()
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, new PlatformBun())
  app.useWebSocketAdapter(new BunWsAdapter(app))

  const configService = app.get(ConfigService)

  const port = configService.get<number>('PORT') ?? 3000

  await app.listen(port)
}

// ponytail: one worker per CPU limit, all sharing :3000 via reusePort. Set
// WEB_CONCURRENCY=1 to force a single event loop (old behaviour) when comparing.
const workers = cpuLimit()
// Keep total DB connections equal to a single-worker run: each worker gets max/workers.
if (process.env.DATABASE_MAX_POOL_SIZE && workers > 1) {
  process.env.DATABASE_MAX_POOL_SIZE = String(
    Math.max(1, Math.ceil(Number(process.env.DATABASE_MAX_POOL_SIZE) / workers)),
  )
}
if (cluster.isPrimary && workers > 1) {
  console.log(`[cluster] forking ${workers} workers (cpu limit ${workers})`)
  for (let i = 0; i < workers; i++) cluster.fork()
} else {
  await bootstrap()
}
