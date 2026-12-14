# Saudedavida - SV — contexto do projeto (leia antes de mexer)

Este repositório é a casa definitiva do jogo. O repositório antigo (`assistente-saude-idosos`) não recebe mais atualizações.
Todo o trabalho novo acontece aqui, na branch `main`, salvo instrução em contrário do dono (Vitor, estudante de medicina; fala português do Brasil — responda sempre em português).

## Visão do produto
Jogo mobile-first para o **público geral** (não só idosos), estilo The Sims (com a dinâmica de progressão de Clash of Clans), que ensina cuidado com a saúde de forma implícita.
- O jogador escolhe **um único personagem** e só joga com ele: um **paciente** (qualquer idade, fisiologia "surpresa", doenças comuns e curáveis que evoluem com hábitos e cuidado) ou um **profissional** (ACS, técnico de enfermagem, enfermeiro, médico). Os demais agem sozinhos (NPCs autônomos). Nunca dar acesso aos outros personagens.
- Cenários com desafios diferentes: metrópole, cidade do interior, zona rural.
- Jogabilidade tipo Sims: personagens caminham, têm necessidades e rotinas; as ações combinam com a imagem (sentar de frente para a TV, ler na poltrona, cozinhar e comer à mesa, dormir na cama, caminhada de verdade).
- Tempo mais lento das 7h às 17h, com opção de acelerar.
- **Menu por ações** ("🎬 Fazer algo…"): o jogador indica a ação e o jogo escolhe móvel e rota, para reduzir falhas de comando.
- Conteúdo clínico baseado na literatura; todos os parâmetros são marcados **"a validar com consultoria clínica"** (`data/*.json`).
- Foco em ajudar pessoas; monetização futura sem vender dados de saúde, sem anúncios de remédio/plano e sem mecânicas viciantes (ideias: licenças para escolas/prefeituras, premium cosmético/conteúdo, editais, parcerias éticas).

## Preferências do usuário (histórico de feedback)
- Gráficos precisam ser bons: já reclamou várias vezes ("muito longe de aceitável"); cenário aberto e acabamento importam muito.
- Ações dos personagens devem corresponder ao que se vê; móveis necessários devem existir (cama, poltrona, estante, TV…).
- Teste fácil: link de Artifact abrindo no iPhone, dentro do app Claude.
- Já houve tela em branco no iPhone (v0.3 e v0.5). Por isso: faixa de diagnóstico na abertura, tela de erro, evitar sintaxe nova (`||=`), página pequena e **plano B em 2D**.

## Arquitetura
- JS puro em módulos ES + JSON; **sem dependências de runtime** além do Three.js r128 (`vendor/three.min.js`, MIT).
- `src/rng.js` (aleatório determinístico), `src/engine.js` (motor de saúde: estágios das condições has/dm/dep, dengue sazonal, tick mensal, adesão), `src/mundo.js` (mundo em tempo real: mapa em tiles, BFS, necessidades, rotinas, filas da UBS, equipe e NPCs, controle do jogador, `acoesPaciente`, `comandar`), `src/render.js` (3D com Three.js: malhas fundidas, câmera orbital, luz/sombra, personagens articulados, sobreposições DOM), `src/render2d.js` (plano B em canvas 2D), `src/main.js` (interface, loop, folhas/menus, `window.__jogo` para depuração).
- Dados: `data/game.json`, `data/conditions.json`, `data/cenarios.json` (modelos de edifícios, objetos, três cenários, papéis).
- Regras de jogo ficam em `engine`/`mundo`/JSON; **nenhuma regra mora em `render*.js`**.
- Salvamento: `localStorage` (`saude-sim-save-v3`); preferência de gráficos em `saude-sim-3d` (`ok` | `travou`).
- Seleção do renderizador em `main.js` (`criarRendererSeguro`): 3D se `THREE` existe e não travou antes; senão 2D.

## Build e publicação
- `npm test` — testes (node:test, 78 passam). Rode antes de commitar.
- `npm start` — servidor local.
- `node scripts/build-single.mjs [saida.html] [--inline]` — gera a página única. Por padrão o Three.js vem do cdnjs (`three.js/r128`), mantendo a página em ~300 KB; `--inline` embute o arquivo local (~850 KB).
  - Nomes de topo precisam ser únicos entre módulos concatenados (o build valida com `new Function`); `render2d.js` é embrulhado em IIFE para isolar nomes.
- Publicação: Artifact `https://claude.ai/artifact/CoGPx41maRiqTh7oticcp6` (mesmo URL a cada atualização): gerar o build, copiar para o diretório temporário da sessão e republicar com a ferramenta Artifact usando o mesmo caminho de arquivo.
- Teste visual: Playwright/Chromium com `--use-gl=swiftshader`; roteie o cdnjs para `vendor/three.min.js` (o cdnjs é bloqueado no ambiente de sessão). Cubra 3D, CDN indisponível (2D) e `saude-sim-3d=travou` (2D).

## Estado atual (v0.5+)
Entregue: 3D com luz e sombras, câmera giratória, móveis (estante, poltrona, plantas, fonte), ler/caminhada de verdade, menu por ações, atrações por cenário, profissionais com ações próprias, plano B 2D, 37 testes.
Aberto / ideias: confirmar abertura no iPhone do usuário; casas maiores com mais cômodos; mais roupas e cabelos; transições de sentar/levantar mais suaves; sons; mais doenças e histórias (gestação, puericultura, vacinação, saúde mental); papel de gestor; eventos do mundo; validação clínica com colegas; painel do professor e piloto com escola/UBS (ver monetização).

## Vida da equipe e demanda por localidade (v0.7)
- Cada cenário tem em `data/cenarios.json › mundo`: `procura` (fração de moradores que busca a unidade por dia útil: metrópole 0.8 > interior 0.4 > rural 0.18), `medicoDias` (5 / 4 / 2 dias), `afazeres` (nº de afazeres por papel/dia) e `campo` (peso das tarefas de visita domiciliar por papel). Queixas leves (`meta.leve`) geram atendimento sem diagnóstico novo; só quem tem doença não diagnosticada passa pelo motor clínico.
- **Afazeres do dia** (`AFAZERES` em `mundo.js`): agenda diária por profissional (`W.agenda`, não salva). NPCs executam sozinhos quando não há fila; o jogador escolhe em 🎬 Ações → "Afazeres do dia". Todos os dias úteis todo papel tem trabalho; o médico fica na unidade mesmo nos dias sem consultório (visitas domiciliares, receitas, estoque, reuniões). Efeitos reais: estoque (+insumos), receitas (vínculo), roda de conversa, aferição na sala de espera, visitas médicas/de enfermagem, busca ativa.
- **Trocar de personagem** sem reiniciar a história: botão 👥 no mapa e em Sobre (`trocarPersonagem` em `mundo.js`). Tocar num profissional mostra o que ele faz ("Ver o que está fazendo").

## Equipe, UBS e navegação (v0.8)
- Nome do jogo: **Saudedavida - SV** (nome curto "SV"). Chaves de `localStorage` e nomes de arquivo antigos (`saude-sim-*`) foram mantidos para não perder saves.
- **UBS** (template `ubs` 15x12): sala de reunião no topo (mesa `M`, cadeiras `Q`), arquivo `Z` e copa `W` fora da passagem dos pacientes; o ACS espera na copa. Objetos novos têm modelos em `render.js` e `render2d.js`.
- **Vínculo entre profissionais** (`S.mundo.equipe`, pares entre os 4 papéis, inicial `mundo.equipeVinculo` por cenário; esfria 1/dia útil): vínculo alto = atendimento até 15% mais rápido, baixo = até 30% mais lento + falhas de comunicação nos encaminhamentos (paciente volta ao fim da fila). Sobe com reuniões, discussão de casos, conversas, café na copa, repasse do ACS e supervisão.
- **Reuniões de equipe** (`convocarReuniao`): fixas seg/qui e sob convocação do jogador; convidados vão e sentam nas cadeiras; quem não pode (em atendimento, em campo, fora do expediente, agenda cheia) é informado com o motivo ao jogador. Qualquer profissional (inclusive o enfermeiro) toca num colega e escolhe Conversar / Discutir caso / Convocar reunião, ou usa 🎬 Ações → Equipe.
- **Navegação:** botão 🔽/🔼 oculta a barra de ações; ➕/➖ zoom; no computador setas/WASD movem, +/- zoom, Q/E giram, H oculta a barra, C centraliza (`R.mover` em `render.js`/`render2d.js`).

## Vidas independentes (v0.9)
- **Cada personagem é uma vida independente** (mundo, saúde, diário, vínculo da equipe): `trocaPersonagemJogo` em `main.js` arquiva o estado atual (`arquivo.itens[chave]`, `localStorage` `saude-sim-arq-v1`) e carrega a vida arquivada daquele personagem ou cria uma nova com a mesma semente (mesmo bairro e mesmas pessoas). Nada do diário/progresso passa de um personagem para outro. A folha "Trocar de personagem" mostra "Em jogo agora / Vida arquivada (dia N) / Vida nova" e permite recomeçar do zero. Novo cenário ou "sortear bairro" limpa o arquivo. `trocarPersonagem` de `mundo.js` (troca no mesmo mundo) não é mais usado pela interface.
- **Bug de tela em branco corrigido:** ao reabrir com jogo salvo, `iniciar()` não removia a classe `sem-jogo` (que esconde topo/mapa/rodapé) — causa provável dos "tudo branco" reportados; há teste de regressão.
- No modo 2D (plano B) as paredes começam baixas e ⟳/⟲ tentam ligar o 3D.

## Saúde, renda e coordenação (v1.0)
- **Classes e renda** (`game.json › familia`, `classe` por família em `cenarios.json`): baixa/média/alta com renda mensal e folga; `f.saldo`, `f.aperto` (aperto financeiro reduz a adesão). Medicamento: farmácia básica da UBS (grátis, com estoque `S.insumos`) → Farmácia Popular (privada conveniada, copagamento `copagamento()`) → sem acesso (`p.semRemedio`). Paciente compra no balcão `I` (ação `comprar_remedio`). Procura da UBS muda com a classe.
- **UPA/hospital de referência**: construção de fundo (`decoracao` tipo `hospital`, sem atendimento). `criterioReferencia` / `encaminharReferencia` / `internarPessoa` (engine); a alta devolve a pessoa com `p.posAlta` (contrarreferência: orientação pós-procedimento em até 1 mês; sem isso há risco de reinternação).
- **Acamados e cuidadores** (não são profissionais): `p.acamado` {causa, lesao}, `p.cuidador` {tipo familiar|contratado, qualidade, sobrecarga}; `cuidadoDiario` (engine) sorteia erros do cuidador (esquece remédio, não muda de posição, higiene) e a lesão por pressão leva à internação; o cuidador familiar é um morador que vai ao leito (`cuidar`), o contratado é um agente `cuid` no mapa. Profissionais orientam via afazer `visita_acam` (`acaoCuidador`). O paciente pode **pedir cuidador** (`pedirCuidador`): recusa se não há dependência (`dependencia`) ou se faltam condições financeiras; com cuidador a adesão tem piso 0,6 mas o cuidador não faz exercício/alimentação por ele.
- **Fluxo de coordenação**: a enfermeira é a coordenadora. Afazeres com `pedido: true` (visita do médico, busca ativa do ACS, curativo domiciliar do técnico, reposição de insumos, mutirão, referência à UPA) geram `W.pedidos` que a enfermeira aprova/nega (NPC decide por vínculo e limite diário; jogador usa 🎬 Ações → Pedidos da equipe). Nada sai sem aprovação (teste cobre). Pedido sem resposta em 3h expira.
- **Mapa**: farmácia popular (`farmacia`, balcão `I`), lago com píer (`f`) + ação `pescar` (alivia o estresse), praça e academia também no rural, grupo de atividade física (`grupo_atividade`).

## Competências conforme a PNAB (v1.1)
- O jogo segue a **PNAB 2017** (e a Lei 13.595/2018 para o ACS); as competências ficam em `data/cenarios.json › papeis › competencias` e aparecem na escolha do personagem.
- **Só pedem autorização à enfermeira coordenadora**: o **agendamento de visita domiciliar** (médico e técnico) e a **proposta de mutirão** (médico; ACS também combina o mutirão). O **ACS** faz visitas (inclusive ao acamado), busca ativa e cadastro sem autorização. **Médico e enfermeira encaminham direto à UPA/hospital** (sem pedido).
- **Estoque de medicamentos**: o **técnico** confere e entrega o relatório (`S.mundo.estoqueRel`); a **enfermeira** analisa, **cobra a atualização** (`cobrar_estoque`, `W.cobrancaEstoque`) quando o relatório está velho (>2 dias) e solicita a reposição (+4 insumos) se o estoque está baixo. O técnico não repõe estoque.

## Fluxo de acolhimento e competências (v1.2)
- Detalhes e tabela em `docs/COMPETENCIAS-PNAB.md` (texto resumido, **a validar**). Demanda espontânea: **técnico** afere (`triagem`) e entrega ao **acolhimento da enfermeira** (`acolhimento`, classificação de risco; `esperadoNoAcolhimento` define o destino ideal e dá retorno ao jogador). Sinal de alerta (`sinalDeAlerta`) → `acolhimento_urgente` com prioridade na fila. O técnico não encaminha à consulta (rejeitado em `finalizarAtendimento`). Consulta de enfermagem renova receita por protocolo de quem já tem diagnóstico.
- `COMPETENCIAS` / `praticaCompetencia` / `competenciasDe` (`mundo.js`): registra só o que o personagem do jogador pratica e explica a regra na primeira vez (aparece no Diário); aba Desempenho mostra a cobertura.
- Enfermeira atende duas filas (`servicosDe`): acolhimento antes de enfermagem.

## Regras do Espírito Santo (v1.3)
- Fontes lidas (SESA-ES): Diretrizes/Protocolo de HAS e DM (2016, CIB/ES 2017) e NT 06/2023 (arboviroses na APS). Tabela de como cada regra vira jogabilidade e do que **não** foi encontrado em `docs/REGRAS-ES.md`. Pontos-chave: ACS rastreia HAS ≥20 anos e encaminha à **consulta de enfermagem**; enfermeiro estratifica risco (`estratoHAS`), renova receita só se controlado e com consulta médica ≤12 meses (`p.medTurno`), senão encaminha ao médico; técnico oferece **hidratação oral** na sala de espera (NT 06/2023); notificação/cartão da dengue na consulta; indicador "% com estratificação atualizada".
- Para ler PDFs de `saude.es.gov.br`/`mosquito.saude.es.gov.br` a rede da sessão precisa permitir esses hosts (ambiente "Saudedavida - SV"); `curl` pelo proxy funciona, o WebFetch dos subagentes pode não funcionar.

## Teste com amigos (v0.6)
- **Confidencialidade (pedido do dono):** testadores só acessam a versão protegida (`scripts/build-protegido.mjs` → `dist-teste/`, jogo criptografado AES-GCM, código pessoal com validade, marca d'água com o ID). **Nunca** ativar GitHub Pages neste repositório, nunca commitar `testers.local.json`/`dist-teste/`, manter o repositório privado. Detalhes e limites em `docs/TESTE-PROTEGIDO.md`.
- PWA do app completo (`sw.js` + `manifest.webmanifest`) é só para desenvolvimento local; subir `VERSAO` ao mudar arquivos.
- Imports com alias (`import { a as b }`) quebram o build de página única (o script remove imports): exporte com o nome final.
- Aba **💬 Feedback** (`src/feedback.js` + `viewFeedback` em `main.js`): perguntas fixas, rascunho em `localStorage` (`saude-sim-feedback-v1`), envio via Google Forms se `data/game.json › feedback` estiver preenchido; senão compartilhar/copiar. Nenhum dado de saúde é enviado, só respostas e informações técnicas.

## Convenções
- Commits em português, descritivos. Não criar PR sem pedido. Não incluir identificador de modelo em arquivos do repositório.
- Não inventar fontes clínicas; manter o aviso "Jogo educativo. Não substitui avaliação, diagnóstico ou tratamento…".
- Dados do jogador ficam no aparelho (LGPD); não coletar dados de saúde reais.

## 4D sensorial (v1.4)
- **Clima** (`src/clima.js`, puro e determinístico): `climaDoDia(mes, dia, cenario)` / `climaAgora(c, hora)`; chuva sazonal (verão chuvoso), calor, vento. `climaDe(S,cfg)` em `mundo.js`. Chip 🌧️ no topo.
- **Efeitos no jogo:** chuva e calor forte reduzem caminhada/academia/praça/pesca (`fatorTempo`); dias de chuva (`S.mundo.diasChuva`) aumentam a infestação do mosquito no tick mensal (`engine.avancarMes`; lição `chuva-dengue`) — chuva → dengue.
- **Sentidos** (`render.js › atualizaClimaFx`): chuva, névoa, relâmpago, calor, mosquitos visíveis com infestação alta. `window.__climaForcado` força o clima em testes.
- **Som e vibração** (`src/som.js`, Web Audio procedural, sem arquivos): chuva, vento, grilos, pássaros, sino, alerta, trovão; botão 🔊/🔇 (`saude-sim-som`). Vibração só em Android (iOS não suporta).
- Ideia aberta: "4D temporal" (linha do tempo da saúde, voltar e simular o futuro). 83 testes.

## Lago vivo e placas dos lugares (v1.5)
- **Lago** (`render.js › case 'lago'` + bloco de água em `construirDecoracao`): margem de areia e barranco elípticos, água com gradiente e ondas animadas, juncos/taboas, pedras, vitórias-régias, patos redondos e 7 peixes que nadam e às vezes saltam (`vida.peixes`). Grama do terreno com variação suave (`ruidoSuave`) em vez de xadrez.
- **Placas** discretas de madeira (baixas, junto à vegetação) com ícone + nome para lago, UPA/hospital, caixa d'água, moinho, pasto, praça, academia e plantação (`placaLocal`); as placas das portas (UBS, escola, lanchonete, trabalho, farmácia) agora também têm texto. Só no 3D (o plano B 2D ainda não tem). `window.__placas` lista as posições (depuração).

## Avisos resumidos (v1.6)
- `toast()` em `main.js`: mensagens com mais de 72 caracteres aparecem **resumidas** no mundo aberto (`resumoCurto` + "· ver no Diário"; tocar abre o Diário) e o **texto completo** é garantido no `S.diario`. Mensagens curtas continuam inteiras.

## Níveis, avatar, fontes e demonstrações (v1.7)
- **Texto do jogo não cita fontes** durante a partida. Onde se fala de atribuições/competências, o texto diz **"conforme orientações do Ministério da Saúde"**. As fontes ficam na tela **📚 Fontes e referências** (`src/fontes.js`, aberta pelo Sobre). Ao escrever novos textos de jogo, não cite PNAB/SESA-ES/NT; registre a fonte em `src/fontes.js` e `docs/`.
- **Progressão por níveis** (`src/nivel.js`, puro): 4 níveis (0/12/32/64 pontos). Só vale com `S.jogador.progressivo = true` (setado em `novaVida`/`comecarComPersonagem` de `main.js`; testes e saves antigos ficam com tudo liberado). Pontos: ação do paciente (+1), afazer concluído (+2), atendimento concluído (+3), primeira prática de competência (+2) — `ganhaPontos` em `mundo.js` avisa "🎉 Nível N" e lista o que foi liberado. Tabelas `NV_PACIENTE`, `NV_AFAZER`, `NV_BLOCO`: nível 1 = necessidades básicas, trabalho/escola, ir à UBS, caminhar/TV; profissionais começam com ≤3 afazeres básicos (sem equipe, reuniões, pedidos, mutirão); `gerarAgenda` só sorteia afazeres liberados para o jogador. Ações ainda bloqueadas não aparecem (só um cartão 🔒 com o progresso).
- **Avatar** (`src/avatar.js`): `S.jogador.avatar` {pele, cabelo, estilo, camisa, oculos, vestido, feminino}; `aplicaAvatar` é chamado em `estiloAgente` de `render.js` e `render2d.js` (só para o jogador; profissionais mantêm o uniforme); o boneco é recriado quando `avatarSig` muda. Tela 🎨 abre sozinha na primeira vez de cada vida (pode pular) e fica no chip 🎨 do cartão e no Sobre. Emoji do jogador ganha o tom de pele (`emojiComTom`).
- **Demonstrações em primeira pessoa** (`src/demo.js`): animações em canvas (sem interação) de higiene das mãos, aferição de PA e glicemia capilar, com legenda por passo; mãos com o tom de pele do avatar. Abrem sozinhas na primeira vez que a técnica é executada (`talvezDemo`, mapa `DEMO_DA_ACAO`: triagem, sala de espera, curativos, esterilizar), pausam o jogo e ficam disponíveis em 🎥 (atendimento e Sobre). São **ilustrativas**; para usar vídeo gravado de verdade, trocar o canvas por `<video>` mantendo `DEMOS`. Conteúdo a validar clinicamente. 90 testes.

## Escolha de personagem, casas por padrão, pets e heliponto (v1.8)
- **Tela "Quem você será?"**: dois ícones grandes (Paciente / Profissional da saúde) + aviso "poderá mudar de personagem durante o jogo". Paciente → ♂/♀ → só **4 pacientes** (`pacientesDestaque` em `avatar.js`: 3 idosos + 1 jovem, misturando sexos; vidas em jogo/arquivadas sempre aparecem na troca). Estados `abaPers`/`sexoPers` em `main.js`.
- **Avatar**: ♂/♀ como ícones ao lado do boneco (paciente: sexo fixo, só informativo; profissional escolhe) e campo **nome do avatar** (`S.jogador.nomeAvatar`, `nomeAvatarDe`) usado no topo, cartão e rótulo no mapa.
- **Avisos objetivos**: `avisar(..., { curto })` → toast usa `m.curto`; `resumoCurto` corta na 1ª frase (≥25 caracteres). Detalhes ficam no Diário.
- **📍 Achar meu personagem**: pílula flutuante quando a câmera não segue o jogador (`S.jogador.seguir === false`) + botão 📍 na barra.
- **Casas por padrão social** (`data/cenarios.json › modelos`: `casa_baixa|media|alta`, `apto_*`): escolhidas em `construirMapa` pela `classe` da família (`info.padrao`); cômodos separados por paredes com vão, pisos `casa_*`, telhado por padrão. Todo móvel precisa de vizinho livre e todas as células livres devem ser alcançáveis da porta (checado na criação). **Objetos dentro de casas não são tocáveis** (`o.casa` sem pick); a casa continua tocável por chão.
- **Telhados** opcionais (🏠, `saude-sim-telhados`, `R.telhados`); desligados por padrão. **Hospital** maior e alto, com **heliponto** e **helicóptero** que raramente pousa/decola (1º ~50 s, depois a cada 4–7 min; `R.chamaHeli()` para testar).
- **Pets** (≈1/3 das casas com cão, ≈1/10 com gato; cães seguem o dono fora de casa) e **figurantes** trabalhando (digitando em `O`, balcões, roça em `R`) em dias úteis 8–17h, proporcionais ao cenário (metrópole 1, interior 0,6, rural 0,35). Só 3D visual; o 2D não tem telhados, pets, figurantes nem helicóptero. 95 testes.
- **v1.8.1**: avatar com **boné** (`av.bone`, `av.boneCor`): com boné o cabelo some por cima (3D/2D/prévia) e só sai o que fica por baixo. Botão 📍 do mapa só com o ícone. Nova aba **🎮 Controles** (`viewControles`): "o que se espera" do paciente/profissional (resumo, competências e desafios do papel), botões do mapa (`data-act="ctl"` repassa ao botão de `.ferr`), ações, avatar, demonstrações, tempo e teclas.

## Lazer, academia e noite acelerada (v1.9)
- **Profissional**: de 22h às 6h o tempo passa em ritmo ultra (`minutosPorSegundo(S, true)` = 60 min/s, chip 🌙⏩); o paciente mantém o ritmo normal (pode adoecer à noite). Pedir visita/orientação fora do expediente agenda e avisa "fora do expediente" (`avisoForaExpediente`).
- **Mapas maiores** (metrópole 58x46, interior 54x38, rural 68x38) com novas áreas ao sul. Novos prédios: `academia` (metrópole: esteiras `A`, spinning `y`, dança `d`), `academia_p` (interior), `padaria` (metrópole/interior) e `venda` (rural), com doces `c`. Objetos novos: `y` spinning, `d` pista de dança, `b` bicicletário, `c` vitrine de doces.
- **Ações** (`ACOES`): `spinning`, `danca`, `pedalar` (rota longa de bicicleta, 2,2× mais rápida, `def.bike`/`a.pend.bike`), `doces` (conta como refeição ruim, `c.fast += 1.5`). Pesos por cenário em `cenarios.json › mundo.lazer` (academia/spinning/danca/bicicleta/pesca/doces) e pela renda da família (academia e spinning pagos: baixa 0,35 / média 1 / alta 1,4). Rural: pesca e bicicleta favorecidas, sem spinning.
- Nível: danca/doces nível 2, spinning/pedalar nível 3. Render 3D: modelos `y/d/b/c`, poses `danca`/`pedalar` (bicicleta no personagem); 2D só desenha os objetos. 99 testes.
- **v1.9.1** (ajustes vistos no iPhone): botão flutuante 📍 removido (só o da barra lateral); barra lateral em 2 colunas, rolável; margens de área segura (topo/rodapé) limitadas para sobrar tela ao jogo; dica do mapa some após 14 s; o boné do agente comunitário agora é o `bone` verde (sem cabelo por cima, mesmo com cabelo cacheado).

## Metrópole densa, prédios e boné opcional (v1.9.2)
- **Boné 100% opcional**: nem o ACS força mais o boné (`aplicaAvatar` só repassa `av.bone`); sem boné o cabelo aparece normalmente.
- **Bicicleta** mais lenta (1,3× em vez de 2,2×).
- **Gaivotas** (9, corpo/cabeça/bico/asas que batem) substituem os "drones" (pássaros simples).
- **Metrópole 92x66** com 18 famílias (≈55 pessoas identificadas), sem casas baixas: só prédios de apartamentos (Edifício Aurora/Brisa/Cedro/Dália = 3 aptos geminados, campo `predio` no carimbo, ainda sem placa), mais academias, lanchonetes, farmácias, trabalho, padaria e praça. Interior mantém um apto e o rural nenhum.
- Testes estatísticos reajustados (seed 9 na procura; enfermeira da metrópole pode ter dias só de atendimento). 99 testes.
- Ideias abertas: placas com nome dos prédios, mais figurantes nas calçadas/prédios, mais lugares no interior/rural.

## Ajustes visuais (v1.9.3)
- **Gaivotas**: 3, metade do tamanho, voo em **linha reta** com o bico (+x) apontando para o destino; ao sair do mapa reaparecem do lado oposto.
- **Animais** bem mais lentos (cães 1,1, gatos 0,7, vacas 0,1, demais 0,15).
- **Barra lateral** volta a ser **uma coluna** que se estende pela altura da tela (`.ferr` com `space-between`, botões flexíveis de 26–40 px), sem rolagem.

## Divisórias, prédios e ritmo (v1.9.4)
- **Cabelo cacheado** (estilo 4) sem boné ganha uma calota central: a cabeça fica toda coberta (antes ficava só o anel, parecendo careca).
- **Divisórias internas** das casas agora são altas (2,7) e ficam em malhas separadas por pedaço de 4x4 (`paredes.divisorias`); só **baixam** (escala Y → 0,19, suave) quando a câmera/jogador está a menos de ~5,5 casas dentro do mesmo lugar. Paredes externas seguem a regra dos quadrantes.
- **Prédios de apartamentos**: carimbos com `predio` (copiado para `info.predio` em `mundo.js`) ganham uma torre de 4 andares atrás das unidades (janelas acesas/apagadas nas 4 faces) e placa com o nome; as unidades do térreo continuam visíveis. Metrópole: Aurora, Brisa, Cedro, Dália; interior: Edifício Santos; rural: nenhum.
- **Ritmo**: `W.vel` (caminhada) × 0,7 — só o deslocamento, o relógio do jogo não mudou; animais mais lentos ainda (cães 0,6, gatos 0,4, vacas 0,05, demais 0,08). Testes relaxados onde o deslocamento mais lento muda a estatística. 99 testes.
