# Changelog

Mudanças relevantes do Lumen. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões seguem [SemVer](https://semver.org/lang/pt-BR/).

## [0.3.10] - 2026-12-01

### Corrigido
- **Falas inventadas na transcrição ao vivo** ("Tch.", "so", "I'm going to go to the next video", texto em loop), causadas por ruído, estalos e eco dos alto-falantes. No mesmo teste com o Mac sem fone, as falas inventadas em "Você" caíram de 8 para 0. Os filtros:
  - descarte por confiança do próprio Whisper (`no_speech_prob`, `avg_logprob`, `compression_ratio`), com `verbose_json` na Groq;
  - pelo menos 300 ms de voz para um trecho do microfone ir para a transcrição;
  - limpeza de sons soltos, repetições e loops, preservando respostas curtas como "Ok." e "Sim.";
  - contexto do Whisper só da mesma fonte (microfone ou áudio do computador);
  - eco comparado com a soma das falas dos outros no intervalo.
- **Legenda atrasada ou perdida quando o Gemini fica lento**: o modo ao vivo não faz novas tentativas, espera no máximo 8 s pela primeira palavra e passa direto para o provedor reserva.

### Alterado
- "Idioma falado" ganhou francês, alemão, italiano, hindi, chinês e japonês; "Detectar automaticamente" passou a ser a primeira opção.

### Documentação
- [`docs/transcricao.md`](docs/transcricao.md): idiomas, filtros e medições.

## [0.3.9] - 2026-12-01

### Adicionado
- **Legenda traduzida ao vivo** (opcional, desligada por padrão): o que os outros participantes falam ganha uma linha no idioma das respostas, na barra, no histórico e no Markdown exportado. As falas são traduzidas em lotes (até 8 falas ou 2,5 s) pelo provedor de IA já configurado, com reserva automática. Ver [`docs/legenda-traduzida.md`](docs/legenda-traduzida.md).
- `npm test` com o executor de testes do próprio Node (`node --test`), sem dependências extras.

### Corrigido
- **Barra em branco no meio da gravação** quando o painel "Transcrição ao vivo" estava aberto. No Chromium atual, `scrollIntoView()` passou a devolver uma `Promise`, e um efeito do React a tratava como função de limpeza (`destroy_ is not a function`).

## [0.3.8] - 2026-12-01

### Corrigido
- **Linux (Ubuntu com Wayland):**
  - a barra ficava escondida atrás das outras janelas; o app agora reabre pela camada X11 (XWayland), onde "sempre visível" funciona;
  - cada gravação abria a janela "Compartilhar Tela"; o áudio do sistema agora vem direto do som do computador (loopback);
  - `lumen --barra` com o app aberto derrubava a segunda cópia ("Trace/breakpoint trap");
  - o aviso de permissão de áudio específico do macOS aparecia no Linux.
- **Microfone que cai no meio da gravação** (fone desconectado, troca de dispositivo): é reaberto automaticamente, no máximo uma vez por minuto, e a barra avisa.

### Alterado
- **Linux:** os atalhos são criados sozinhos nas configurações do Ubuntu, sem o botão "Criar atalhos no Ubuntu".

## Versões anteriores

O histórico até a 0.3.7 está nos [commits](https://github.com/willianbarbosadeandrade/lumen/commits/main): gravação em disco a cada segundo, transcrição final no computador com identificação de quem falou, resumo em etapas, provedor reserva, `.deb` para Linux e atalhos no Ubuntu.

[0.3.10]: https://github.com/willianbarbosadeandrade/lumen/releases/tag/v0.3.10
[0.3.9]: https://github.com/willianbarbosadeandrade/lumen/compare/v0.3.8...v0.3.9
[0.3.8]: https://github.com/willianbarbosadeandrade/lumen/compare/6222d9a...v0.3.8
