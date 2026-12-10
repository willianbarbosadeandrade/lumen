# Transcrição: idiomas e filtros de qualidade

> Versão 0.4.0 · Vale para macOS, Windows e Linux

O Lumen transcreve duas fontes separadas: o **microfone** ("Você") e o **áudio do computador** ("Outros"). Cada fonte passa por duas transcrições:

| Etapa | Quando | Motor | Para que serve |
|---|---|---|---|
| **Ao vivo** | durante a gravação, em trechos cortados nas pausas da fala | Whisper large-v3-turbo na Groq (ou `gpt-4o-mini-transcribe` na OpenAI) | painel ao vivo, sugestões de resposta e legenda traduzida |
| **Revisão final** | depois de parar, a partir do áudio completo | Whisper turbo **no computador** (sherpa-onnx) + separação de vozes | o que fica no Histórico, no resumo e na exportação |

A revisão final é a versão definitiva. A versão ao vivo fica guardada no arquivo da sessão (`liveTranscript`).

## Idiomas

### Quais idiomas os participantes podem falar

O Whisper reconhece cerca de **99 idiomas**. Em **Configurações → Transcrição → Idioma falado**:

- **Detectar automaticamente (padrão):** o idioma é identificado em cada trecho, então cada participante pode falar uma língua diferente, e a mesma reunião pode misturar idiomas.
- **Idioma fixo** (português, inglês, espanhol, francês, alemão, italiano, árabe, hindi, chinês, japonês): o resultado fica melhor quando a reunião inteira é numa língua só. Se alguém falar outro idioma, o Whisper tende a **traduzir** essa fala para o idioma fixo em vez de transcrever o original. Por isso o padrão é a detecção automática.

Limitação conhecida da detecção automática: num trecho curto que mistura duas línguas, o Whisper pode escrever tudo numa delas (observado no teste: "Exactly. We will move…" virou "Exatamente. Nós vamos…" num trecho que começava em português).

### Para qual idioma a legenda é traduzida

Para o idioma de **Configurações → Respostas → Idioma das respostas**, que é um campo livre (padrão: "Português do Brasil"). Basta escrever o idioma desejado ("English", "Español", "Français", "日本語"…): as respostas do Lumen e a legenda passam a usar esse idioma. A origem pode ser qualquer idioma que o modelo de IA entenda, e falas que já estão no idioma de destino ficam sem legenda. Detalhes em [legenda-traduzida.md](legenda-traduzida.md).

## Filtros contra fala inventada

O Whisper foi treinado com legendas de vídeos e, diante de **ruído, estalos ou eco**, escreve frases que ninguém disse ("Tch.", "so", "I'm going to go to the next video", "Rik. Rik. Rik."). Em notebooks sem fone, o microfone também capta a voz dos outros pelos alto-falantes. A transcrição ao vivo aplica, em ordem:

| # | Filtro | Onde | O que elimina |
|---|---|---|---|
| 1 | **Voz mínima de 300 ms** | `SpeechChunker` (`recorder.ts`) | Trechos disparados por estalo, tecla ou batida na mesa: o trecho só vai para a transcrição se houver 3 leituras seguidas (100 ms cada) acima do limiar |
| 2 | **Confiança do próprio Whisper** | `keepSegment` (`transcript.ts`) | Com a Groq, o pedido usa `verbose_json` e cada segmento é descartado se `no_speech_prob > 0,5` com `avg_logprob < −0,6`, se `avg_logprob < −1,0` ou se `compression_ratio > 2,4` (texto em loop). São os critérios do próprio Whisper |
| 3 | **Frases conhecidas** | `HALLUCINATIONS` (`transcribe.ts`) | "Obrigado por assistir", "Legendas pela…", "so", "you"… |
| 4 | **Sons soltos e repetição** | `cleanSpeech` (`transcript.ts`) | Frases que são só um som ("Tch.", "Hmm.", "Psst!"), frases repetidas em sequência e falas em loop (≥ 8 palavras com menos de 35% de palavras distintas) |
| 5 | **Contexto por fonte** | `transcribe:chunk` (`index.ts`) | O final da conversa vai como contexto para o Whisper, mas só da mesma fonte: o ruído do microfone não contamina a transcrição dos outros, e vice-versa |
| 6 | **Eco** | `isEcho` / `echoesOf` (`transcript.ts`) | Fala do microfone em que ≥ 70% das palavras foram ditas pelos outros nos 12 s anteriores ou seguintes, **somando todas as falas** desse intervalo (um trecho do microfone pode cobrir mais de uma fala dos outros) |

## Revisão final

A revisão roda no computador (sherpa-onnx: separação de vozes pyannote + impressão de voz TitaNet + Whisper turbo) sobre o áudio completo de cada fonte, em partes de 5 minutos. Desde a 0.4.0:

| Etapa | Onde | O que faz |
|---|---|---|
| **Idioma da reunião** | `dominantLanguage` (`language.ts`) | Em "Detectar automaticamente", fixa na revisão o idioma que cobre ≥ 80% do texto ao vivo (idioma por trecho informado pela Groq; em gravações antigas, estimado pelas palavras comuns). Reunião bilíngue continua com detecção fala a fala. Sem isso, o Whisper escrevia inglês inventado em trechos curtos de uma conversa em português |
| **Sem fala dupla** | `withoutOverlap` (`transcript.ts`) | A separação de vozes marca fala simultânea com dois trechos sobrepostos; cada instante do áudio fica com um trecho só |
| **Folga nas bordas** | `sttWorker.ts` | Cada trecho é transcrito com 0,2 s a mais em cada ponta |
| **Filtros da transcrição ao vivo** | `polishFinal` (`transcript.ts`) | Sons soltos, repetição, loops e frases conhecidas (filtros 3 e 4) |
| **Eco pelo horário** | `overlappingEchoes` | Fala do microfone ao mesmo tempo que fala dos outros e com ≥ 65% das palavras deles; abaixo disso, a fala mistura voz própria e eco e fica |
| **Voz do alto-falante** | `polishFinal` | Se ≥ 60% das falas de uma voz do microfone eram eco, as sobras curtas dessa voz também saem |
| **Fala sem confirmação** | `unconfirmedShortLines` | Fala de até 4 palavras sem nenhuma palavra em comum com o que a transcrição ao vivo da mesma fonte ouviu em ±4 s é descartada (ruído virando palavra); respostas curtas comuns ficam |
| **"Você"** | `polishFinal` | A voz que tem ≥ 70% da fala do microfone é o usuário e aparece como "Você" |

Medido na chamada real de 05/12 (4 min, WhatsApp no alto-falante, português): a revisão antiga tinha 7 falas em inglês inventado e 6 frases repetidas por eco ou por fala simultânea; a nova não tem inglês inventado e ficou com 1 repetição, e o resumo passou a identificar corretamente o assunto (datas e preço de passagens) e a tratar o usuário por "você". Os erros que restam são de reconhecimento em áudio ruim de chamada (ex.: "vir de Ford de 22" no lugar de "vir depois do dia 22").

Respostas curtas de verdade ("Ok.", "Sim.") são mantidas: só falas sem nenhuma letra útil ou com uma única letra são descartadas.

## Resultado medido

Mesmo cenário antes e depois (Mac, sem fone, falas em inglês e português tocadas pelos alto-falantes durante uma gravação de ~1 min):

| | Antes (0.3.9) | Depois (0.3.10) |
|---|---|---|
| Falas inventadas em "Você" (ao vivo) | 8 ("Tch.", "Yvonne", "Rik. Rik.…", "I'm out", "I'm going to go to the next video"…) | 0 |
| Falas inventadas em "Outros" (ao vivo) | 1 ("on a trip.") | 0 |
| Revisão final | sem falas inventadas | sem falas inventadas |

Os filtros foram calibrados em três rodadas do mesmo teste. Na primeira sobraram 3× "so", que entrou na lista de frases conhecidas. Na segunda sobrou um eco: um trecho do microfone captou duas falas dos outros e o Whisper reescreveu a segunda em português, o que levou à comparação com a soma das falas (#6). Na terceira não sobrou nenhuma fala inventada.

**Para a melhor qualidade ao vivo, use fone de ouvido**: sem ele, o microfone sempre recebe parte do áudio da chamada. O cancelamento de eco do navegador (`echoCancellation`) só funciona para som tocado pelo próprio Lumen, e não para o som do Zoom, do Meet ou do Teams.

## Testes

```bash
npm test
```

`tests/transcript.test.ts` (7 casos, com textos reais do teste de 01/12/2026): sons soltos, remoção parcial de ruído, loop e repetição, falas normais preservadas (incluindo "Ok."), critérios de confiança do Whisper, eco simples e eco que cobre duas falas.
