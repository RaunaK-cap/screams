import { DurableObject } from 'cloudflare:workers'
import { parseToServer } from '../src/lib/protocol'
import { Lobby, Player, type SavedScream } from './lobby'

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import('./index')
      durableNamespaces: 'LobbyRoom'
    }
  }
}

const SAVED = 'saved'

/** The one room in the world where strangers are paired up. */
export class LobbyRoom extends DurableObject {
  private lobby!: Lobby

  constructor(state: DurableObjectState, env: Cloudflare.Env) {
    super(state, env)
    void state.blockConcurrencyWhile(async () => {
      const saved = (await state.storage.get<SavedScream[]>(SAVED)) ?? []
      this.lobby = new Lobby(saved, (next) => void state.storage.put(SAVED, next))
    })
  }

  override fetch(request: Request): Response {
    const { 0: page, 1: server } = new WebSocketPair()
    const country = request.headers.get('x-country')
    const player = new Player(country, (message) => {
      try {
        server.send(JSON.stringify(message))
      } catch {
        // Already closed. Its close event does the tidying up.
      }
    })
    server.accept()
    server.addEventListener('message', ({ data }) => {
      const message = parseToServer(data)
      if (message) this.lobby.receive(player, message)
    })
    server.addEventListener('close', () => {
      this.lobby.leave(player)
      server.close()
    })
    server.addEventListener('error', () => this.lobby.leave(player))
    return new Response(null, { status: 101, webSocket: page })
  }
}

export default {
  fetch(request, _env, context) {
    const url = new URL(request.url)
    if (url.pathname !== '/api/duel') return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    // Other websites can't use this lobby from their own pages.
    const origin = request.headers.get('Origin')
    if (!origin || new URL(origin).host !== url.host) return new Response('Forbidden', { status: 403 })

    // Cloudflare works the country out. XX means unknown and T1 is Tor.
    const country = request.cf?.country as string | undefined
    const headers = new Headers(request.headers)
    headers.delete('x-country')
    if (country && /^[A-Z]{2}$/.test(country) && country !== 'XX') headers.set('x-country', country)
    return context.exports.LobbyRoom.getByName('world').fetch(new Request(request, { headers }))
  },
} satisfies ExportedHandler
