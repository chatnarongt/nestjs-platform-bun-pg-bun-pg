import { EventEmitter } from 'node:events'

/**
 * Module-level bridge between the Nest WS adapter and `Bun.serve`.
 * Bun's websocket handlers must be set at serve() time, while the Nest
 * adapter is created around init(); both meet here.
 *
 * Each Bun socket gets a real `EventEmitter` — Nest's adapter subscribes with
 * rxjs `fromEvent`, which requires a true event target, not a duck-typed object.
 */
class WsRegistry {
  serverEmitter = new EventEmitter()
  private clients = new WeakMap<object, ClientEmitter>()
  private sockets = new WeakMap<ClientEmitter, { sendText: (p: string) => number }>()
  path = '/bench/ws'

  /** Bun WebSocketHandler consumed by BunServer when building Bun.serve options. */
  handler(): Record<string, unknown> {
    return {
      open: (ws: object) => {
        let client = this.clients.get(ws)
        if (!client) {
          client = new EventEmitter() as ClientEmitter
          this.clients.set(ws, client)
          this.sockets.set(client, ws as { sendText: (p: string) => number })
          client.send = (payload: string) => {
            const s = this.sockets.get(client as ClientEmitter)
            return s ? s.sendText(payload) : 0
          }
          this.serverEmitter.emit('connection', client)
        }
      },
      message: (ws: object, data: string | Uint8Array) => {
        const client = this.clients.get(ws)
        client?.emit('message', {
          data:
            typeof data === 'string' ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength),
        })
      },
      close: (ws: object) => {
        const client = this.clients.get(ws)
        client?.emit('close')
      },
    }
  }

  onConnection(callback: (client: ClientEmitter) => void) {
    this.serverEmitter.on('connection', callback)
  }
}

type ClientEmitter = EventEmitter & { send?: (payload: string) => number }

export const wsRegistry = new WsRegistry()
