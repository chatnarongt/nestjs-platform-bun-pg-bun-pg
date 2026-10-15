import { Injectable, type OnModuleDestroy } from '@nestjs/common'
import { Pool, type PoolConfig } from 'pg'

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly pool: Pool

  constructor() {
    const dbConfig: PoolConfig = {
      host: process.env.DATABASE_HOST,
      port: Number(process.env.DATABASE_PORT),
      user: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD,
      database: process.env.DATABASE_NAME,
      min: Number(process.env.DATABASE_MIN_POOL_SIZE),
      max: Number(process.env.DATABASE_MAX_POOL_SIZE),
    }
    this.pool = new Pool(dbConfig)
  }

  onModuleDestroy() {
    return this.pool.end()
  }

  query(text: string, values?: unknown[]) {
    return this.pool.query(text, values)
  }
}
