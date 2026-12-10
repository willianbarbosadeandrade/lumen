# Changelog

Mudanças relevantes do Lumen. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões seguem [SemVer](https://semver.org/lang/pt-BR/).

## [0.4.0] - 2026-12-10

Revisão a partir de uma chamada real (WhatsApp no alto-falante, em português, 05/12) em que a revisão final saiu pior que a transcrição ao vivo e contaminou o resumo e as sugestões.

### Corrigido
- **Revisão final com inglês inventado** ("Bow Bow Bow", "That's insane", "Front win") numa conversa em português. Com "Detectar automaticamente", o Whisper do computador adivinhava o idioma em cada trecho curto; agora a revisão usa o idioma principal da reunião, detectado ao vivo (a Groq informa o idioma de cada trecho).
- **A revisão final não aplicava os filtros da transcrição ao vivo**: sons soltos, repetição, loops e frases inventadas agora são filtrados nela também.
- **Frases duplicadas** com nomes diferentes ("Pessoa 2" repetindo "Participante 1"):
  - trechos de fala simultânea marcados pela separação de vozes não são mais transcritos duas vezes;
  - eco do alto-falante é detectado pelo horário exato (mesma frase no microfone e no áudio dos outros, ao mesmo tempo);
  - sobras curtas da "voz do alto-falante" no microfone são removidas.
- **Ruído virando palavra na revisão** ("Bal? Bal?", "Haste se pralo"): fala curta sem nenhuma palavra em comum com o que a transcrição ao vivo ouviu no mesmo momento é descartada; respostas curtas comuns ("Foi.", "Sim.") ficam.
- **Palavras cortadas nas bordas**: cada trecho é transcrito com 0,2 s de folga em cada ponta.
- **Gemini sobrecarregado (503 "high demand")** desde novembro: o Lumen passa para o **Gemini Flash-Lite** da mesma conta, que continua lendo a tela, antes de recorrer a outro provedor. O Flash faz uma tentativa só (sem esperas de até 60 s) e pede raciocínio curto (`reasoning_effort: low`), para a primeira palavra chegar em segundos.
- **"Testar" dizia "Conectado" com o provedor fora do ar**: o teste agora faz um pedido real ao modelo, mostra o motivo da falha (cota, sobrecarga, demora) e tenta o modelo estável mais novo da conta.
- **Sugestão endereçada ao próprio usuário** ("Haha, William, vamos deixar…"): a IA agora sabe o nome do usuário, que "Eu" é ele e que fala de "Eu" repetindo a de outra pessoa é eco.
- **Legenda traduzida chamando a IA em conversa no mesmo idioma**: falas já no idioma de destino não geram chamada.
- **Título automático não aparecia** com o provedor lento (limite de 15 s); agora vem da reserva.

### Alterado
- **Resumo proporcional à conversa**: sem tabelas, sem seções vazias ("Nada mencionado") e tratando o usuário por "você".
- **A voz principal do microfone aparece como "Você"** no Histórico, em vez de "Pessoa 1".
- **"O que eu digo agora?"** responde na hora: sem novas tentativas no provedor lento.
- Nova opção **"Seu nome"** em Configurações → Respostas (vazio = nome da conta do computador).
- Aviso na tela inicial quando o provedor escolhido falha 3 vezes seguidas, com botão "Testar".
- O registro passa a gravar o motivo de cada falha do provedor (status e mensagem), não só "sobrecarregado".

### Testes
- 23 testes automatizados (eram 16), incluindo a reprodução da chamada de 05/12.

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

[0.4.0]: https://github.com/willianbarbosadeandrade/lumen/releases/tag/v0.4.0
[0.3.10]: https://github.com/willianbarbosadeandrade/lumen/compare/v0.3.9...v0.3.10
[0.3.9]: https://github.com/willianbarbosadeandrade/lumen/compare/v0.3.8...v0.3.9
[0.3.8]: https://github.com/willianbarbosadeandrade/lumen/compare/6222d9a...v0.3.8
