// Idiomas: nomes do Whisper e das configurações → código ISO; idioma principal da reunião.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dominantLanguage, guessLanguage, languageCode } from '../src/main/language.ts'

test('languageCode entende o nome do Whisper e o texto livre das configurações', () => {
  assert.equal(languageCode('portuguese'), 'pt')
  assert.equal(languageCode('Português do Brasil'), 'pt')
  assert.equal(languageCode('English'), 'en')
  assert.equal(languageCode('Español'), 'es')
  assert.equal(languageCode('日本語'), 'ja')
  assert.equal(languageCode('pt'), 'pt')
  assert.equal(languageCode('klingon'), undefined)
  assert.equal(languageCode(''), undefined)
})

test('guessLanguage separa português, inglês e espanhol pelas palavras comuns', () => {
  assert.equal(guessLanguage('Você me deu a data de dia 22, não foi isso? Então a mais barata é essa data.'), 'pt')
  assert.equal(guessLanguage('Can you send the price list by Friday? We need it for the meeting.'), 'en')
  assert.equal(guessLanguage('¿Puedes enviar la lista de precios? Es para la reunión con los clientes.'), 'es')
  assert.equal(guessLanguage('22.'), undefined)
})

test('dominantLanguage: idioma fixo só quando um idioma domina a reunião', () => {
  const pt = { text: 'Você está só sofrendo hoje, né? A gente não deixa ninguém sofrer sozinho, não.', lang: 'pt' }
  const en = { text: 'Can you send the price list by Friday?', lang: 'en' }
  assert.equal(dominantLanguage([pt, pt, pt, pt, pt, en]), 'pt')
  assert.equal(dominantLanguage([pt, en, en, pt]), undefined) // bilíngue: detecta fala a fala
  assert.equal(dominantLanguage([{ text: 'ok', lang: 'pt' }]), undefined) // pouco texto
  // Gravações antigas sem idioma por fala: estima pelo texto.
  assert.equal(dominantLanguage([{ text: pt.text }, { text: 'Então a mais barata é essa data, não foi isso que você falou?' }]), 'pt')
})
