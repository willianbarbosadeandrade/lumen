/**
 * Legenda traduzida ao vivo: traduz o que os outros participantes falam para o idioma das
 * respostas do Lumen. As falas são agrupadas (uma chamada à IA a cada poucos segundos, não uma
 * por fala) para caber na cota gratuita dos provedores. Falas que já estão no idioma de destino
 * voltam vazias e não ganham legenda.
 */
import type { TranscriptLine } from '@shared/types'
import { languageCode } from './language'

export interface PendingLine {
  sessionId: string
  id: string
  text: string
}

/** Espera depois da primeira fala da fila antes de traduzir (junta falas próximas). */
export const BATCH_DELAY_MS = 2500
/** Traduz na hora quando a fila chega a este tamanho. */
export const BATCH_MAX = 8

export function translationPrompt(lines: string[], language: string): { system: string; user: string } {
  const system = [
    `Você traduz legendas de uma reunião ao vivo para ${language}.`,
    'Recebe uma lista JSON de falas e responde SOMENTE com uma lista JSON de strings, na mesma ordem e com o mesmo tamanho.',
    `Se uma fala já estiver em ${language}, devolva "" para ela.`,
    'Tradução natural e fiel, sem comentários, sem explicar termos, sem aspas extras. Mantenha nomes próprios e números.'
  ].join(' ')
  return { system, user: JSON.stringify(lines) }
}

/** Lê a resposta da IA; aceita a lista cercada de texto ou de bloco de código. Retorna null se inválida. */
export function parseTranslations(raw: string, expected: number): string[] | null {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return null
  try {
    const list = JSON.parse(raw.slice(start, end + 1))
    if (!Array.isArray(list) || list.length !== expected) return null
    return list.map((x) => (typeof x === 'string' ? x.trim() : ''))
  } catch {
    return null
  }
}

/** A tradução só vale como legenda se trouxer algo diferente do original. */
export function usefulTranslation(original: string, translated: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  return !!translated && norm(translated) !== norm(original)
}

export interface TranslatorDeps {
  enabled: () => boolean
  language: () => string
  complete: (system: string, user: string) => Promise<string>
  apply: (sessionId: string, id: string, translation: string) => void
  log: (message: string) => void
}

export class LiveTranslator {
  private queue: PendingLine[] = []
  private timer: NodeJS.Timeout | null = null
  private running = false
  private failures = 0
  private deps: TranslatorDeps

  constructor(deps: TranslatorDeps) {
    this.deps = deps
  }

  /** Chamado a cada fala nova da transcrição ao vivo. */
  push(sessionId: string, line: TranscriptLine): void {
    if (line.speaker !== 'them' || !this.deps.enabled() || line.text.trim().length < 2) return
    // Fala que já está no idioma de destino (idioma informado pelo Whisper): nem chama a IA.
    if (line.lang && line.lang === languageCode(this.deps.language())) return
    this.queue.push({ sessionId, id: line.id, text: line.text })
    if (this.queue.length >= BATCH_MAX) this.flushSoon(0)
    else if (!this.timer) this.flushSoon(BATCH_DELAY_MS)
  }

  private flushSoon(ms: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, ms)
  }

  /** Traduz um lote por vez; o que chegar enquanto isso entra no lote seguinte. */
  async flush(): Promise<void> {
    if (this.running || !this.queue.length) return
    this.running = true
    const batch = this.queue.splice(0, BATCH_MAX)
    try {
      const { system, user } = translationPrompt(
        batch.map((l) => l.text),
        this.deps.language()
      )
      const list = parseTranslations(await this.deps.complete(system, user), batch.length)
      if (!list) throw new Error('resposta fora do formato')
      batch.forEach((l, i) => usefulTranslation(l.text, list[i]) && this.deps.apply(l.sessionId, l.id, list[i]))
      this.failures = 0
    } catch (e) {
      // Legenda é um extra: se a IA falhar, a transcrição segue normal e o lote é descartado.
      if (this.failures++ < 3) this.deps.log(`tradução ao vivo falhou: ${(e as Error)?.message ?? e}`)
    } finally {
      this.running = false
      if (this.queue.length) this.flushSoon(this.queue.length >= BATCH_MAX ? 0 : BATCH_DELAY_MS)
    }
  }
}
