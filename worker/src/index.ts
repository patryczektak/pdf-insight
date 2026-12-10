import { handle, type Env } from './handler'

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await handle(request, env)
    } catch {
      // Celowo bez logowania: żadnej treści dokumentu w logach.
      return new Response(
        JSON.stringify({ error: { code: 'INTERNAL', message: 'Wystąpił błąd serwera.' } }),
        { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      )
    }
  },
} satisfies ExportedHandler<Env>
