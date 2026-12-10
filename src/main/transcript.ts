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

export type Timed = TranscriptLine & { end: number }

/**
 * Eco pelos horários exatos (revisão final): uma fala do microfone que acontece ao mesmo tempo
 * que fala dos outros e repete a maior parte das palavras deles é o alto-falante captado pelo
 * microfone. O horário já confirma o eco, então o limiar de texto é um pouco menor que o do eco ao vivo; abaixo dele a fala mistura voz própria e eco e fica.
 */
export function overlappingEchoes(lines: Timed[], minTextOverlap = 0.65): string[] {
  const them = lines.filter((l) => l.speaker === 'them' && l.end > l.at)
  return lines
    .filter((m) => {
      if (m.speaker !== 'me' || m.end <= m.at) return false
      const words = normalize(m.text)
      if (!words.length) return false
      const dur = m.end - m.at
      const during = them.filter((t) => Math.min(m.end, t.end) - Math.max(m.at, t.at) > 0.4 * Math.min(dur, t.end - t.at))
      if (!during.length) return false
      return overlap(words, during.flatMap((t) => normalize(t.text))) >= minTextOverlap
    })
    .map((m) => m.id)
}

// Frases que modelos de transcrição costumam "alucinar" em trechos de silêncio ou ruído.
const HALLUCINATIONS = [
  /^obrigad[oa]( por assistir)?[.!]?$/i,
  /^legendas? (pela|por) .*$/i,
  /^(inscreva-se|se inscreva).*$/i,
  /^thanks? for watching[.!]?$/i,
  /^tchau[.!]?$/i,
  /^\.+$/,
  /^♪+$/,
  // Palavra solta que o Whisper escreve diante de ruído ou eco curto.
  /^(so|you)[.!?]?$/i,
  // Frases que o Whisper inventa com silêncio ou som de fundo (vêm de legendas usadas no treino).
  /субтитр/i,
  /dimatorzok/i,
  /продолжение следует/i,
  /amara\.org/i,
  /^(obrigad[oa] por assistir|thanks? for watching|please subscribe|like and subscribe)[.!]?$/i
]

export const isHallucination = (text: string) => !text.trim() || HALLUCINATIONS.some((r) => r.test(text.trim()))

/** Junta trechos curtos e seguidos da mesma pessoa numa fala só (leitura mais natural). */
export function mergeAdjacent(lines: Timed[], gapMs = 1500): TranscriptLine[] {
  const out: Timed[] = []
  for (const l of lines) {
    const prev = out.at(-1)
    if (prev && prev.speaker === l.speaker && prev.label === l.label && l.at - prev.at < 60_000 && prev.text.length < 600 && l.at - prev.end <= gapMs) {
      prev.text = `${prev.text} ${l.text}`.replace(/\s+/g, ' ')
      prev.end = l.end
      continue
    }
    out.push({ ...l })
  }
  return out.map(({ id, speaker, text, at, label }) => (label ? { id, speaker, text, at, label } : { id, speaker, text, at }))
}

// Respostas curtas que existem de verdade mesmo quando a transcrição ao vivo não as registrou.
const SHORT_REPLIES = new Set('sim não nao foi ok okay tá ta aham ahã beleza claro isso exato certo pode ótimo otimo yes no yeah sure right'.split(' '))

/**
 * Fala curta da revisão (até 4 palavras) que não tem nenhuma palavra em comum com o que a
 * transcrição ao vivo da mesma fonte ouviu naquele momento: costuma ser ruído que o Whisper
 * transformou em palavras ("Front win", "Bal? Bal?"). Respostas curtas comuns ("Foi.", "Sim.") ficam.
 */
export function unconfirmedShortLines(lines: Timed[], live: Pick<TranscriptLine, 'speaker' | 'text' | 'at'>[], slackMs = 4000): string[] {
  return lines
    .filter((f) => {
      const words = normalize(f.text)
      if (!words.length || words.length > 4 || words.every((w) => SHORT_REPLIES.has(w))) return false
      const heard = live.filter((l) => l.speaker === f.speaker && l.at >= f.at - slackMs && l.at <= f.end + slackMs)
      if (!heard.length) return false // a transcrição ao vivo não ouviu nada aqui: não há como confirmar nem negar
      return overlap(words, heard.flatMap((l) => normalize(l.text))) === 0
    })
    .map((f) => f.id)
}

/**
 * Pós-processamento da revisão final (puro, testável): os mesmos filtros da transcrição ao vivo,
 * eco por texto e por horário, falas curtas sem confirmação e junção de trechos seguidos.
 */
export function polishFinal(lines: Timed[], live: TranscriptLine[]): TranscriptLine[] {
  for (const l of lines) l.text = cleanSpeech(l.text)
  const kept = lines.filter((l) => l.text && !isHallucination(l.text)).sort((a, b) => a.at - b.at)
  // Os trechos que vieram da própria transcrição ao vivo (parte sem revisão) não são checados contra ela.
  const revised = kept.filter((l) => l.end > l.at)
  const drop = new Set<string>([...overlappingEchoes(kept), ...unconfirmedShortLines(revised, live)])
  for (const l of kept) if (l.speaker === 'them') echoesOf(l, kept, 8000).forEach((x) => drop.add(x))
  // "Voz do alto-falante" no microfone: a separação de vozes costuma dar um nome próprio ao som da
  // chamada captado pelo microfone. Se a maior parte das falas desse nome era eco, as sobras curtas
  // dele também são ("E aí tem meu t").
  for (const label of new Set(kept.filter((l) => l.speaker === 'me' && l.label).map((l) => l.label))) {
    const own = kept.filter((l) => l.speaker === 'me' && l.label === label)
    if (own.length >= 4 && own.filter((l) => drop.has(l.id)).length / own.length >= 0.6)
      for (const l of own) if (normalize(l.text).length <= 4) drop.add(l.id)
  }
  const final = kept.filter((l) => !drop.has(l.id))
  // A voz principal do microfone é o próprio usuário: aparece como "Você", não "Pessoa 1".
  const micChars = new Map<string, number>()
  for (const l of final) if (l.speaker === 'me' && l.label) micChars.set(l.label, (micChars.get(l.label) ?? 0) + l.text.length)
  const total = [...micChars.values()].reduce((a, b) => a + b, 0)
  const [main, chars] = [...micChars.entries()].sort((a, b) => b[1] - a[1])[0] ?? []
  if (main && chars! / total >= 0.7) for (const l of final) if (l.speaker === 'me' && l.label === main) delete l.label
  return mergeAdjacent(final)
}

export type Seg = { start: number; end: number; speaker: number }

/**
 * A separação de vozes marca fala simultânea com dois trechos que se sobrepõem; transcrever os
 * dois repete a mesma frase com nomes diferentes. Cada instante do áudio fica com um trecho só
 * (o que começou antes); sobras com menos de 0,3 s são descartadas.
 */
export function withoutOverlap(segs: Seg[]): Seg[] {
  const out: Seg[] = []
  for (const s of [...segs].sort((a, b) => a.start - b.start)) {
    const prev = out.at(-1)
    const start = prev ? Math.max(s.start, prev.end) : s.start
    if (s.end - start >= 0.3) out.push({ ...s, start })
  }
  return out
}
