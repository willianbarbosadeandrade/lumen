import type { TranscriptLine } from '@shared/types'

const normalize = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)

/** Fração das palavras de `a` que também aparecem em `b`. */
function overlap(a: string[], b: string[]): number {
  if (!a.length) return 0
  const set = new Set(b)
  return a.filter((w) => set.has(w)).length / a.length
}

/** Palavras de tudo o que os outros disseram perto de `at` (um trecho do microfone pode cobrir várias falas). */
function othersWords(recent: Pick<TranscriptLine, 'speaker' | 'text' | 'at'>[], at: number, windowMs: number): string[] {
  return recent.filter((l) => l.speaker === 'them' && Math.abs(l.at - at) < windowMs).flatMap((l) => normalize(l.text))
}

/**
 * Detecta eco: quando a pessoa usa alto-falantes, o microfone também capta a voz dos outros
 * participantes, e a mesma frase chegaria duas vezes (como "Você" e como "Outros").
 * Uma fala do microfone cujas palavras, na maior parte, foram ditas pelos outros nos últimos
 * segundos é descartada.
 */
export function isEcho(candidate: Pick<TranscriptLine, 'speaker' | 'text' | 'at'>, recent: TranscriptLine[], windowMs = 12_000): boolean {
  if (candidate.speaker !== 'me') return false
  const words = normalize(candidate.text)
  if (words.length < 3) return false
  return overlap(words, othersWords(recent, candidate.at, windowMs)) >= 0.7
}

/** Quando o eco chega antes da fala original do sistema, remove a fala do microfone já salva. */
export function echoesOf(systemLine: Pick<TranscriptLine, 'text' | 'at'>, recent: TranscriptLine[], windowMs = 12_000): string[] {
  if (normalize(systemLine.text).length < 3) return []
  const others = [...recent, { speaker: 'them' as const, text: systemLine.text, at: systemLine.at }]
  return recent
    .filter((l) => {
      if (l.speaker !== 'me' || Math.abs(l.at - systemLine.at) >= windowMs) return false
      const words = normalize(l.text)
      return words.length >= 3 && overlap(words, othersWords(others, l.at, windowMs)) >= 0.7
    })
    .map((l) => l.id)
}

/** Remove frases repetidas em sequência ("Tudo bem. Tudo bem. Tudo bem."). */
export function collapseRepeats(text: string): string {
  const sentences = text.split(/(?<=[.!?…])\s+/)
  const out: string[] = []
  for (const sentence of sentences) {
    const norm = sentence.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim()
    const prev = out.at(-1)?.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim()
    if (norm && norm === prev) continue
    out.push(sentence)
  }
  return out.join(' ').trim()
}

// Sons soltos que o Whisper escreve quando ouve estalos, respiração ou ruído ("Tch.", "Hmm.").
const NOISE_WORD = /^(t+s*k+|t+c+h+|p+s+t+|s+h+|h+m+|m+h*m+|u+h+|u+m+|a+h+|e+h+|o+h+|h+u+h+|a+|o+|e+)$/i

/** Tira as frases que são só um som solto, mantendo o resto da fala. */
export function stripNoise(text: string): string {
  return text
    .split(/(?<=[.!?…])\s+/)
    .filter((s) => !NOISE_WORD.test(s.replace(/[^\p{L}\p{N}]/gu, '')))
    .join(' ')
    .trim()
}

/** Descarta "falas" que são só ruído: uma letra, um som solto, pontuação, ou a mesma palavra em loop. */
export function isJunk(text: string): boolean {
  const t = text.replace(/[^\p{L}\p{N}]/gu, '')
  if (t.length < 2 || NOISE_WORD.test(t)) return true // "Ok" e "Sim" são respostas de verdade
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return words.length >= 8 && new Set(words).size / words.length < 0.35
}

/** Limpeza de uma fala transcrita: tira sons soltos e repetições; devolve '' se não sobrar fala. */
export function cleanSpeech(text: string): string {
  const t = collapseRepeats(stripNoise(text))
  return isJunk(t) ? '' : t
}

export interface WhisperSegment {
  start: number
  end: number
  text: string
  no_speech_prob?: number
  avg_logprob?: number
  compression_ratio?: number
}

/**
 * Trecho em que o próprio Whisper indica que inventou: provável silêncio/ruído com baixa confiança,
 * confiança muito baixa, ou texto em loop (taxa de compressão alta). São os critérios usados pelo
 * próprio Whisper para descartar resultados ruins.
 */
export function keepSegment(s: WhisperSegment): boolean {
  const noSpeech = s.no_speech_prob ?? 0
  const logprob = s.avg_logprob ?? 0
  if (noSpeech > 0.5 && logprob < -0.6) return false
  if (logprob < -1.0) return false
  if ((s.compression_ratio ?? 0) > 2.4) return false
  return true
}
