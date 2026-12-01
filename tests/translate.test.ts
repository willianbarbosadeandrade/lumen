// Testes da legenda traduzida (node --test, sem dependências).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BATCH_MAX, LiveTranslator, parseTranslations, translationPrompt, usefulTranslation, type TranslatorDeps } from '../src/main/translate.ts'

const line = (id: string, text: string, speaker: 'me' | 'them' = 'them') => ({ id, text, speaker, at: Date.now() })

function setup(over: Partial<TranslatorDeps> = {}) {
  const calls: string[][] = []
  const applied: Record<string, string> = {}
  const logs: string[] = []
  const deps: TranslatorDeps = {
    enabled: () => true,
    language: () => 'Português do Brasil',
    complete: async (_s, user) => {
      const lines = JSON.parse(user) as string[]
      calls.push(lines)
      return JSON.stringify(lines.map((l) => (l.startsWith('PT:') ? '' : `pt(${l})`)))
    },
    apply: (_sid, id, t) => (applied[id] = t),
    log: (m) => logs.push(m),
    ...over
  }
  return { t: new LiveTranslator(deps), calls, applied, logs }
}

test('parseTranslations aceita lista pura, cercada de texto ou em bloco de código', () => {
  assert.deepEqual(parseTranslations('["a", "b"]', 2), ['a', 'b'])
  assert.deepEqual(parseTranslations('Claro:\n```json\n["a", " b "]\n```', 2), ['a', 'b'])
  assert.deepEqual(parseTranslations('[1, "x"]', 2), ['', 'x'])
})

test('parseTranslations recusa tamanho errado ou JSON inválido', () => {
  assert.equal(parseTranslations('["a"]', 2), null)
  assert.equal(parseTranslations('sem lista', 1), null)
  assert.equal(parseTranslations('[oops]', 1), null)
})

test('usefulTranslation ignora vazio e tradução igual ao original', () => {
  assert.equal(usefulTranslation('Olá, tudo bem?', ''), false)
  assert.equal(usefulTranslation('Olá, tudo bem?', 'olá tudo bem'), false)
  assert.equal(usefulTranslation('Good morning', 'Bom dia'), true)
})

test('translationPrompt leva o idioma e as falas em JSON', () => {
  const p = translationPrompt(['Hi "there"'], 'Português do Brasil')
  assert.match(p.system, /Português do Brasil/)
  assert.deepEqual(JSON.parse(p.user), ['Hi "there"'])
})

test('agrupa as falas dos outros numa única chamada', async () => {
  const { t, calls, applied } = setup()
  t.push('s', line('1', 'Good morning'))
  t.push('s', line('2', 'Can you send the price list?'))
  t.push('s', line('3', 'PT: já em português'))
  await t.flush()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], ['Good morning', 'Can you send the price list?', 'PT: já em português'])
  assert.deepEqual(applied, { '1': 'pt(Good morning)', '2': 'pt(Can you send the price list?)' })
})

test('não traduz a sua fala, falas vazias, nem com a opção desligada', async () => {
  const a = setup()
  a.t.push('s', line('1', 'Hello', 'me'))
  a.t.push('s', line('2', ' '))
  await a.t.flush()
  assert.equal(a.calls.length, 0)

  const b = setup({ enabled: () => false })
  b.t.push('s', line('1', 'Hello'))
  await b.t.flush()
  assert.equal(b.calls.length, 0)
})

test('lote cheio traduz sem esperar e o excedente vai no lote seguinte', async () => {
  const { t, calls } = setup()
  for (let i = 0; i < BATCH_MAX + 2; i++) t.push('s', line(String(i), `line ${i}`))
  await t.flush() // primeiro lote (já disparado pelo limite)
  await new Promise((r) => setTimeout(r, 50))
  await t.flush()
  assert.equal(calls[0].length, BATCH_MAX)
  assert.equal(calls.flat().length, BATCH_MAX + 2)
})

test('falha da IA não quebra: registra e o próximo lote funciona', async () => {
  let fail = true
  const { t, applied, logs } = setup({
    complete: async (_s, user) => {
      if (fail) throw new Error('503')
      return JSON.stringify((JSON.parse(user) as string[]).map((l) => `pt(${l})`))
    }
  })
  t.push('s', line('1', 'First'))
  await t.flush()
  assert.equal(logs.length, 1)
  fail = false
  t.push('s', line('2', 'Second'))
  await t.flush()
  assert.deepEqual(applied, { '2': 'pt(Second)' })
})

test('resposta fora do formato descarta o lote sem aplicar nada', async () => {
  const { t, applied, logs } = setup({ complete: async () => 'Desculpe, não entendi.' })
  t.push('s', line('1', 'Hello'))
  await t.flush()
  assert.deepEqual(applied, {})
  assert.match(logs[0], /formato/)
})
