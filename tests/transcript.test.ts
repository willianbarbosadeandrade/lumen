// Testes dos filtros da transcrição (falas inventadas, ruído, eco). Casos reais do teste de 01/12/2026.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanSpeech, collapseRepeats, isEcho, isJunk, keepSegment, stripNoise } from '../src/main/transcript.ts'

test('sons soltos viram fala vazia', () => {
  for (const t of ['Tch.', 'Tch. Tch.', 'Hmm.', 'Uh.', 'Psst!', 'Shhh.', '...']) assert.equal(cleanSpeech(t), '', t)
})

test('stripNoise tira o som e mantém o resto da fala', () => {
  assert.equal(stripNoise('Tch. I can send it tomorrow.'), 'I can send it tomorrow.')
  assert.equal(stripNoise('Hmm. Combinado.'), 'Combinado.')
})

test('repetição em loop é descartada; repetição em sequência é reduzida', () => {
  assert.equal(isJunk('Rik. Rik. Rik. Rik. Rik. Rik. Rik. Rik. Rik.'), true)
  assert.equal(collapseRepeats("I'm out. I'm out!"), "I'm out.")
  assert.equal(cleanSpeech('Tudo bem. Tudo bem. Tudo bem.'), 'Tudo bem.')
})

test('fala normal passa intacta', () => {
  for (const t of ['Ok.', 'Sim, pode mandar.', 'Can you send the price list by Friday?', 'A tabela está pronta.'])
    assert.equal(cleanSpeech(t), t, t)
})

test('keepSegment usa a confiança do próprio Whisper', () => {
  const base = { start: 0, end: 1, text: 'x' }
  assert.equal(keepSegment({ ...base, no_speech_prob: 0.02, avg_logprob: -0.2, compression_ratio: 1.3 }), true)
  assert.equal(keepSegment({ ...base, no_speech_prob: 0.8, avg_logprob: -0.9 }), false) // ruído
  assert.equal(keepSegment({ ...base, no_speech_prob: 0.1, avg_logprob: -1.3 }), false) // chute
  assert.equal(keepSegment({ ...base, no_speech_prob: 0.1, avg_logprob: -0.3, compression_ratio: 3.1 }), false) // loop
  assert.equal(keepSegment({ ...base, no_speech_prob: 0.7, avg_logprob: -0.2 }), true) // fala curta e confiante
  assert.equal(keepSegment(base), true) // provedor sem métricas
})

test('eco: fala do microfone igual à dos outros é descartada', () => {
  const them = { id: 't', speaker: 'them' as const, text: 'We still need the signed copy and the invoice number.', at: 1000 }
  assert.equal(isEcho({ speaker: 'me', text: 'We still need the signed copy and invoice number', at: 2500 }, [them]), true)
  assert.equal(isEcho({ speaker: 'me', text: 'Vou mandar a cópia hoje à tarde', at: 2500 }, [them]), false)
})

test('eco que cobre duas falas dos outros também é descartado', () => {
  const recent = [
    { id: 'a', speaker: 'them' as const, text: 'Ótimo, então sobra verba para o próximo trimestre.', at: 1000 },
    { id: 'b', speaker: 'them' as const, text: 'Vamos mudar esse dinheiro para a nova campanha em março.', at: 6000 }
  ]
  const mic = 'Ótimo, então sobra verba para o próximo trimestre. Vamos mudar esse dinheiro para a nova campanha.'
  assert.equal(isEcho({ speaker: 'me', text: mic, at: 1200 }, recent), true)
})
