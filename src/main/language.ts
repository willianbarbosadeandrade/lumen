/**
 * Idiomas: o Whisper informa o idioma de cada trecho pelo nome em inglês ("portuguese"); as
 * configurações do Lumen guardam códigos ISO ("pt") ou um nome livre ("Português do Brasil").
 * Aqui tudo vira o código ISO 639-1.
 */
const NAMES: Record<string, string> = {
  pt: 'portuguese|português|portugues|pt-br|pt',
  en: 'english|inglês|ingles|en',
  es: 'spanish|español|espanol|espanhol|es',
  fr: 'french|français|francais|francês|frances|fr',
  de: 'german|deutsch|alemão|alemao|de',
  it: 'italian|italiano|it',
  ar: 'arabic|árabe|arabe|العربية|ar',
  hi: 'hindi|हिन्दी|hi',
  zh: 'chinese|mandarin|中文|chinês|chines|zh',
  ja: 'japanese|日本語|japonês|japones|ja',
  ko: 'korean|한국어|coreano|ko',
  ru: 'russian|русский|russo|ru',
  nl: 'dutch|nederlands|holandês|holandes|nl',
  tr: 'turkish|türkçe|turco|tr',
  ur: 'urdu|اردو|ur',
  fa: 'persian|farsi|فارسی|persa|fa'
}

/** "portuguese", "Português do Brasil", "pt" → "pt". Desconhecido → undefined. */
export function languageCode(name: string | undefined | null): string | undefined {
  const n = (name ?? '').trim().toLowerCase()
  if (!n) return undefined
  for (const [code, alts] of Object.entries(NAMES)) {
    if (alts.split('|').some((a) => n === a || n.startsWith(a + ' ') || n.startsWith(a + '-') || n.startsWith(a + '_'))) return code
  }
  return undefined
}

/**
 * Idioma principal de uma reunião a partir das falas ao vivo (com o idioma detectado por fala).
 * Só responde quando um idioma cobre pelo menos `share` do texto: reunião bilíngue fica sem idioma
 * fixo, para a revisão detectar fala a fala.
 */
export function dominantLanguage(lines: { text: string; lang?: string }[], share = 0.8): string | undefined {
  const chars = new Map<string, number>()
  let total = 0
  for (const l of lines) {
    // Gravações antigas não guardam o idioma por fala: estima pelas palavras mais comuns.
    const lang = l.lang ?? guessLanguage(l.text)
    if (!lang) continue
    chars.set(lang, (chars.get(lang) ?? 0) + l.text.length)
    total += l.text.length
  }
  if (total < 40) return undefined // pouco texto para decidir
  const [lang, n] = [...chars.entries()].sort((a, b) => b[1] - a[1])[0]
  return n / total >= share ? lang : undefined
}

// Palavras curtas e muito frequentes de cada idioma (suficiente para separar os idiomas latinos e o inglês).
const STOPWORDS: Record<string, string[]> = {
  pt: 'que não de da do em para com uma um você é está eu ele ela isso tem vai né aí então muito mais também já'.split(' '),
  en: 'the and you to of is it that in we this for are have be will can what not with just so do'.split(' '),
  es: 'que el la de y en los las es por un una no para con lo pero muy está usted yo también'.split(' '),
  fr: 'le la les de et est que un une pas pour dans ce il nous vous je avec sur mais'.split(' '),
  de: 'der die das und ist nicht ich sie wir ein eine zu mit auf für den es auch'.split(' '),
  it: 'il la che di e non un una per sono è questo ma anche con mi ti lo'.split(' ')
}

/** Estima o idioma de um texto pelas palavras comuns. Precisa de pelo menos 4 palavras reconhecidas. */
export function guessLanguage(text: string): string | undefined {
  const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? []
  let best: string | undefined
  let bestHits = 0
  for (const [code, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list)
    const hits = words.filter((w) => set.has(w)).length
    if (hits > bestHits) (best = code), (bestHits = hits)
  }
  return bestHits >= 4 || (bestHits >= 2 && bestHits / Math.max(words.length, 1) >= 0.25) ? best : undefined
}
