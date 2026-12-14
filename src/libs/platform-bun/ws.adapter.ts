import { Logger } from '@nestjs/common'
import type { INestApplicationContext, WebSocketAdapter, WsMessageHandler } from '@nestjs/common'
import { AbstractWsAdapter } from '@nestjs/websockets'
import { EventEmitter } from 'node:events'
import { EMPTY, Subject, defer, firstValueFrom, fromEvent, type Observable } from 'rxjs'
import { catchError, finalize, mergeMap } from 'rxjs/operators'
import { wsRegistry } from './ws-registry.js'

/**
 * WebSocket adapter backed by Bun's native WebSocket handlers (uWebSockets).
 * `create()` wires nothing at HTTP-server time — Bun.serve takes the websocket
 * config up front — so it just returns the registry's EventEmitter, and
 * `bindMessageHandlers` subscribes each gateway's handlers to it.
 */
export class BunWsAdapter extends AbstractWsAdapter implements WebSocketAdapter {
  private readonly logger = new Logger(BunWsAdapter.name)
  private readonly connectionEmitter = new EventEmitter()

  constructor(appOrHttpServer?: INestApplicationContext | object) {
    super(appOrHttpServer)
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public create(_port: number, _options?: Record<string, unknown>) {
    // The "server" is this emitter: Nest's web-sockets-controller listens for
    // 'connection' on it. Bun.serve takes the real websocket handlers from
    // wsRegistry; each Bun socket is re-emitted here as a client.
    wsRegistry.onConnection((client) => {
      this.connectionEmitter.emit('connection', client)
    })
    return this.connectionEmitter as never
  }

  public async close() {}

  public async dispose() {}

  public bindClientConnect(server: { on: (event: string, cb: (client: unknown) => void) => void }, callback: (client: unknown) => void) {
    server.on('connection', callback)
  }

  public bindMessageHandlers(
    client: EventEmitterLike,
    handlers: WsMessageHandler[],
    transform: (data: unknown) => Observable<unknown>,
  ) {
    const handlersMap = new Map(handlers.map((h) => [h.message, h]))
    const replies$ = new Subject<unknown>()

    replies$.subscribe({
      next: (response) => {
        if (typeof (client as any).send === 'function') {
          ;(client as any).send(JSON.stringify(response))
        }
      },
    })

    const messages$ = fromEvent(client as never, 'message' as never) as unknown as import('rxjs').Observable<{
      data: Buffer
    }>
    messages$
      .pipe(
        mergeMap(async (data) => {
          let message: { event: string; data: unknown } | undefined
          try {
            message = JSON.parse(String(data.data))
          } catch {
            return EMPTY
          }
          const handler = message ? handlersMap.get(message.event) : undefined
          if (!handler || !message) return EMPTY
          try {
            // Stock contract: transform wraps the invocation result with
            // pickResult().fromPromise(...).mergeAll(). rxjs-under-Bun does not
            // flatten Observables returned from async mergeMap projections, so
            // unwrap to the concrete reply value here instead.
            const inner = transform(await handler.callback(message.data, message.event))
            return await firstValueFrom(inner)
          } catch (err) {
            this.logger.error(err)
            return EMPTY
          }
        }, 1000),
        finalize(() => undefined),
      )
      .subscribe((response: unknown) => replies$.next(response))
  }
}

type EventEmitterLike = {
  on: (event: string, cb: (...args: any[]) => void) => void
  send?: (payload: string) => void
}
