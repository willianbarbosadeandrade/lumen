# Legenda traduzida ao vivo

> Status: disponível desde a versão 0.3.9 · Opção desligada por padrão · Plataformas: macOS, Windows, Linux

Durante uma gravação, o Lumen pode traduzir o que **os outros participantes** falam para o idioma das respostas (por padrão, português do Brasil). A tradução aparece como uma segunda linha, logo abaixo da fala original, no painel **Transcrição ao vivo** da barra.

![Barra do Lumen com a legenda traduzida](img/legenda-traduzida.jpg)

## Objetivo e escopo

| Dentro do escopo | Fora do escopo (decisão de produto) |
|---|---|
| Traduzir as falas do áudio do sistema ("Outros") | Traduzir a sua própria fala ("Você") |
| Exibir a tradução embaixo da fala original | Falar a tradução para a outra pessoa (voz sintética, microfone virtual) |
| Ignorar falas que já estão no idioma de destino | Glossário ou ata bilíngue no resumo |
| Funcionar com o provedor de IA já configurado | Provedor, chave ou modelo exclusivos para tradução |

O objetivo é acompanhar uma reunião em outra língua sem trocar de janela. A tradução da própria voz foi descartada de propósito: ela exige criar um dispositivo de áudio virtual em cada sistema, gera atraso na conversa e aumenta muito a complexidade do app.

## Idiomas

- **Origem:** qualquer idioma reconhecido pelo Whisper (cerca de 99) e entendido pelo modelo de IA, desde que "Idioma falado" esteja em "Detectar automaticamente" (padrão). Ver [transcricao.md](transcricao.md).
- **Destino:** o idioma de "Idioma das respostas", um campo livre. Não é fixo em português: escrever "English" ou "Español" muda a legenda (e as respostas do Lumen) para esse idioma.

## Como usar

1. **Configurações → Respostas → "Traduzir o que os outros falam"**.
2. O idioma de destino é o de **Idioma das respostas**, na mesma seção.
3. Grave normalmente e abra o painel **Transcrição ao vivo** (ícone ☰ na barra).

Não há outra configuração. Com a opção desligada, nenhuma chamada extra é feita.

## Arquitetura

```
Barra (renderer)                     Processo principal
────────────────                     ──────────────────
SpeechChunker ── áudio ──► transcribe:chunk ─► Whisper (Groq/OpenAI) ─► TranscriptLine
                                     │
                                     ├─► broadcast('transcript:line')  ──► barra mostra a fala
                                     └─► LiveTranslator.push(line)
                                              │  (só speaker = 'them', opção ligada)
                                              ▼
                                        fila → lote (até 8 falas / 2,5 s)
                                              │
                                              ▼
                                   streamCompletion (provedor ativo, com reserva)
                                              │
                                              ▼
                       store: line.translation  +  broadcast('transcript:line', removed: [id])
                                              │
                                              ▼
                              barra troca a fala pela versão com a tradução
```

| Peça | Arquivo | Papel |
|---|---|---|
| `LiveTranslator` | `src/main/translate.ts` | Fila, agrupamento em lotes, uma chamada por vez, tolerância a falhas |
| `translationPrompt` / `parseTranslations` / `usefulTranslation` | `src/main/translate.ts` | Funções puras: prompt, leitura da resposta e filtro de legendas inúteis |
| Integração | `src/main/index.ts` (`transcribe:chunk`) | Entrega cada fala nova ao tradutor e aplica o resultado na sessão |
| Modelo de dados | `src/shared/types.ts` | `TranscriptLine.translation?: string` e `Settings.translateOthers: boolean` |
| Interface | `src/renderer/src/views/Bar.tsx`, `Home.tsx`, `styles.css` | Linha traduzida na barra e no histórico e opção nas Configurações |
| Exportação | `src/main/assistant.ts` (`sessionToMarkdown`) | A tradução sai em itálico, abaixo da fala, no Markdown exportado |

### Agrupamento em lotes

Traduzir fala por fala gastaria uma chamada de IA a cada poucos segundos e estouraria a cota gratuita do Gemini e da Groq. O tradutor:

- espera **2,5 s** depois da primeira fala da fila, para juntar as falas próximas (`BATCH_DELAY_MS`);
- dispara na hora quando a fila chega a **8 falas** (`BATCH_MAX`);
- mantém **uma chamada por vez**; o que chega durante uma chamada entra no lote seguinte.

Em conversa normal, isso resulta em uma chamada a cada 3–6 s de fala dos outros, com latência típica de 2–5 s entre a fala aparecer e a legenda aparecer.

### Contrato com o modelo

O modelo recebe as falas como uma **lista JSON** e deve responder **somente** com uma lista JSON de strings, no mesmo tamanho e na mesma ordem. Uma fala que já está no idioma de destino volta como `""`.

```text
system: Você traduz legendas de uma reunião ao vivo para Português do Brasil. Recebe uma lista JSON
        de falas e responde SOMENTE com uma lista JSON de strings, na mesma ordem e com o mesmo
        tamanho. Se uma fala já estiver em Português do Brasil, devolva "" para ela. …
user:   ["Can you send the price list by Friday?", "Combinado, eu mando hoje."]
model:  ["Você pode enviar a tabela de preços até sexta?", ""]
```

`parseTranslations` aceita a lista mesmo quando o modelo a envolve em texto ou em bloco de código, e recusa o lote se o tamanho não bater. `usefulTranslation` descarta traduções vazias ou iguais ao original (comparação sem pontuação, maiúsculas ou espaços), o que evita legendas repetidas quando o modelo "traduz" uma fala para a própria língua.

### Atualização da interface

O resultado é gravado na própria fala (`line.translation`) e a fala é reenviada pelo canal que já existia, `transcript:line`, com `removed: [id]`. A barra já sabia remover e reinserir falas por id (é o mesmo caminho do filtro de eco), então nenhum canal de IPC novo foi criado. O id da fala não muda, e por isso a sugestão automática de resposta não dispara de novo.

## Comportamento em falhas

| Situação | Comportamento |
|---|---|
| Provedor lento ou sobrecarregado (429/503, sem resposta) | Modo ao vivo (`quick`): sem novas tentativas e no máximo 10 s de espera pela primeira palavra; depois vai direto para o provedor reserva com chave configurada (ex.: Gemini → Groq). O provedor que falhou fica 2 min de lado, e os lotes seguintes já vão para a reserva |
| Sem resposta em 30 s | Lote descartado; a transcrição segue normal |
| Resposta fora do formato | Lote descartado sem aplicar nada |
| Falhas seguidas | Registradas no log (`[tradução]`) só nas 3 primeiras, para não poluir; o contador zera no primeiro sucesso |
| Opção desligada no meio da gravação | Falas novas deixam de entrar na fila; legendas já mostradas permanecem |

A legenda é um extra: nenhuma falha de tradução interrompe a gravação, a transcrição ou o salvamento.

## Privacidade e custo

- Só o **texto** das falas dos outros é enviado, para o provedor de IA que o usuário já escolheu. O áudio não é enviado para a tradução.
- Com o **Ollama**, a tradução roda inteira no computador.
- A opção vem **desligada**: nenhuma chamada extra é feita sem o usuário pedir.

## Limitações conhecidas

- **A legenda é da transcrição ao vivo.** Ao parar, o Lumen refaz a transcrição no computador a partir do áudio completo, com outra divisão de falas, e é essa versão revisada que aparece no Histórico, sem as legendas. A versão ao vivo, com as traduções, continua guardada no arquivo da sessão (`liveTranscript`).
- A qualidade depende da transcrição ao vivo: se o Whisper errar a fala, a tradução sai errada também.
- Falas muito curtas (menos de 2 caracteres) não são traduzidas.

## Testes

### Automatizados

```bash
npm test     # node --test, sem dependências extras
```

`tests/translate.test.ts` cobre 9 casos: leitura da resposta (lista pura, com texto em volta, em bloco de código, tamanho errado, JSON inválido), filtro de legenda inútil, prompt, agrupamento num único lote, falas ignoradas (a sua, vazias, opção desligada), lote cheio com excedente, recuperação após falha da IA e resposta fora do formato.

### Teste real (macOS, 01/12/2026, versão 0.3.9)

Áudio em inglês e em português tocado pelos alto-falantes durante uma gravação, com o Gemini como provedor e a Groq como reserva:

| Fala ("Outros") | Legenda |
|---|---|
| Wait. Hi team, I reviewed the contract yesterday. | Espera. Olá equipe, eu revisei o contrato ontem. |
| We still need the signed copy and the invoice number. | Ainda precisamos da cópia assinada e do número da fatura. |
| Combinado, eu mando hoje à tarde. | *(sem legenda: já em português)* |
| Perfect. Let us meet again on Monday at 10. | Perfeito. Vamos nos reunir novamente na segunda-feira às 10h. |

O Gemini respondeu 503 (sobrecarga) durante o teste, e as legendas vieram pela Groq em 3–5 s, sem intervenção. A legenda continua guardada depois de parar e salvar (`liveTranscript`).

### Correção encontrada durante o teste

Com o painel **Transcrição ao vivo** aberto, a chegada de uma nova fala derrubava a barra inteira (tela em branco, `TypeError: destroy_ is not a function` no log). A causa: no Chromium atual, `Element.scrollIntoView()` passou a devolver uma `Promise`, e o efeito do React que rolava a transcrição devolvia esse valor como se fosse a função de limpeza. O efeito agora tem corpo entre chaves e não devolve nada (`Bar.tsx`). O erro existia antes da legenda e afetava qualquer gravação com o painel aberto.
