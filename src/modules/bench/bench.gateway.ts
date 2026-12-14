import { MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets'
import { DatabaseService } from '../database/database.service.js'

@WebSocketGateway({ path: '/bench/ws' })
export class BenchGateway {
  constructor(private readonly db: DatabaseService) {}

  @SubscribeMessage('insert')
  async insert(@MessageBody() data: { randomNumber: number }) {
    const result = await this.db.query(
      'INSERT INTO world (random_number) VALUES ($1) RETURNING id, random_number AS "randomNumber"',
      [data.randomNumber],
    )
    return { event: 'inserted', data: result.rows[0] }
  }
}
