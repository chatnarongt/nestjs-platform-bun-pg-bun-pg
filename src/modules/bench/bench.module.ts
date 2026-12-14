import { Module } from '@nestjs/common'
import { BenchController } from './bench.controller.js'
import { BenchGateway } from './bench.gateway.js'

@Module({
  controllers: [BenchController],
  providers: [BenchGateway],
})
export class BenchModule {}
