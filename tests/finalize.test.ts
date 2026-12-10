// Revisão final: reprodução da chamada real de 05/12/2026 (WhatsApp no alto-falante, em português).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlappingEchoes, polishFinal, unconfirmedShortLines, withoutOverlap, type Timed } from '../src/main/transcript.ts'

let n = 0
const L = (speaker: 'me' | 'them', label: string, text: string, at: number, end: number): Timed => ({ id: String(n++), speaker, label, text, at: at * 1000, end: end * 1000 })
const live = (speaker: 'me' | 'them', text: string, at: number) => ({ id: `l${n++}`, speaker, text, at: at * 1000 })

test('withoutOverlap: fala simultânea não é transcrita duas vezes', () => {
  const out = withoutOverlap([
    { start: 0, end: 5, speaker: 0 },
    { start: 4, end: 9, speaker: 1 }, // sobrepõe 1 s: começa quando o anterior termina
    { start: 6, end: 6.2, speaker: 0 } // dentro de outro trecho: descartado
  ])
  assert.deepEqual(out, [
    { start: 0, end: 5, speaker: 0 },
    { start: 5, end: 9, speaker: 1 }
  ])
})

test('eco pelo horário: a mesma frase no microfone e no áudio dos outros, ao mesmo tempo', () => {
  const lines = [
    L('them', 'Participante 1', 'A gente está aqui, William, é companheiro. A gente não deixa ninguém sofrer sozinho, não.', 33.4, 37.9),
    L('me', 'Pessoa 2', 'é companheiro, a gente não deixa ninguém se oferecer sozinho não', 33.9, 37.8),
    // Voz própria + eco: só um terço das palavras vem dos outros, então fica.
    L('them', 'Participante 2', 'desligar aqui, ligar na tela', 132.6, 133.9),
    L('me', 'Pessoa 1', 'Desligar aqui, ligar na tela? É, entra no WhatsApp do seu computador e entra no mesmo link.', 132.7, 137.5)
  ]
  assert.deepEqual(overlappingEchoes(lines), [lines[1].id])
})

test('fala curta sem nenhuma palavra em comum com o que se ouviu ao vivo é descartada', () => {
  const lines = [L('them', 'Participante 1', 'Front win', 225.3, 226.4), L('me', 'Pessoa 1', 'Foi.', 66.0, 66.6)]
  const heard = [live('them', 'Tchau, tchau.', 221.6), live('them', 'Não? Espera aí.', 227.6), live('me', '22.', 67.1)]
  assert.deepEqual(unconfirmedShortLines(lines, heard), [lines[0].id]) // "Foi." é resposta comum e fica
})

test('polishFinal na chamada de 05/12: sem inglês inventado, sem eco e o usuário como "Você"', () => {
  const lines = [
    L('them', 'Participante 1', 'Tchau!', 8.2, 9.0),
    L('me', 'Pessoa 1', 'E aí? Vocês estão bons, né?', 12.7, 14.4),
    L('them', 'Participante 1', 'Resolvo. Venho, filho.', 13.1, 14.8),
    L('me', 'Pessoa 1', 'Bal? Bal?', 17.7, 18.4),
    L('them', 'Participante 1', 'Você está só sofrendo hoje, né, Willian?', 18.7, 21.0),
    L('me', 'Pessoa 2', 'Tá só sofrendo hoje, né, Willian?', 19.1, 21.0),
    L('me', 'Pessoa 2', 'E aí tem meu t', 25.0, 26.0),
    L('them', 'Participante 1', 'A gente está aqui, William, é companheiro. A gente não deixa ninguém sofrer sozinho, não.', 33.4, 37.9),
    L('me', 'Pessoa 2', 'é companheiro, a gente não deixa ninguém se oferecer sozinho não', 33.9, 37.8),
    L('me', 'Pessoa 1', 'É só encher um tanque de água aí, ó, e pronto.', 38.1, 41.0),
    L('them', 'Participante 1', 'Eu falei, Celso, a gente é companheira, a gente está sofrendo junto lá.', 41.6, 46.0),
    L('me', 'Pessoa 2', 'Eu falei, Celso, a gente é companheiro, a gente tá sofrendo junto lá.', 41.7, 46.0),
    L('me', 'Pessoa 1', 'Não, tem. Eu só fui na mais barata aqui. Mas tem, vai ficar um pouco mais caro.', 100.9, 104.0),
    L('them', 'Participante 1', 'Ah, então não. Então a mais barata é essa data.', 103.8, 106.0),
    L('me', 'Pessoa 2', 'A mais barata é essa data.', 106.2, 107.5)
  ]
  const heardLive = [
    live('me', 'E aí? Vocês estão bons, né? E aí, William?', 11.3),
    live('them', 'Revolva! E aí, Willi?', 12.4),
    live('me', 'Tá só sofrendo hoje, né, William? Tô. Hoje tá feio.', 16.9),
    live('them', 'Você está só sofrendo hoje, né, Willi?', 16.9)
  ]
  const out = polishFinal(lines, heardLive)
  const texts = out.map((l) => `${l.speaker}${l.label ? `:${l.label}` : ''} ${l.text}`)
  // Nada de ruído virando palavra, nem de eco repetido como fala do usuário.
  for (const bad of ['Tchau!', 'Resolvo', 'Bal?', 'E aí tem meu t', 'se oferecer', 'a gente tá sofrendo junto']) assert.ok(!texts.some((t) => t.includes(bad)), bad)
  // A voz principal do microfone é o usuário ("Você"), sem rótulo.
  assert.ok(out.some((l) => l.speaker === 'me' && !l.label && l.text.startsWith('E aí? Vocês estão bons')))
  assert.ok(out.some((l) => l.speaker === 'me' && l.text.includes('vai ficar um pouco mais caro')))
  assert.equal(out.filter((l) => l.speaker === 'them').length, 4)
})
