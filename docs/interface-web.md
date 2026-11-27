# Interface web do Poultry Master

Aplicação local para explorar análises sequenciais reais, iniciar novas
inferências e registrar verificações humanas. O desenvolvimento segue
`POULTRY_MASTER_PROMPT.md`, adaptando as funcionalidades ao contrato real de
`analyze_sequence.py`, `report.json` e `tracks.csv`.

## Iniciar

Use Node.js >= 22.13 e o ambiente Python do projeto com os pesos e metadados
em `models/`. Não é necessário instalar SQLite separadamente: o backend usa
`node:sqlite`.

```bash
npm ci
npm run dev
```

Abra http://127.0.0.1:5173. A API fica em http://127.0.0.1:3001.

Para uma demonstração com o build de produção:

```bash
npm run build
npm start
```

Abra http://127.0.0.1:3001. Os servidores escutam apenas no endereço local.

No macOS, o arquivo executável `Iniciar Poultry Master.command`, na raiz,
permite iniciar com dois cliques pelo Finder. Ele instala as dependências
quando necessário, compila o projeto e abre o navegador. Mantenha a janela
aberta; `Ctrl+C` encerra o servidor. Se a API já estiver ativa, o atalho abre
essa instância existente.

Uma instalação limpa sem relatórios começa com estado vazio; use Nova análise
ou copie os resultados existentes para `outputs/` e clique em Importar resultados
locais no Histórico. Arquivos estáticos são servidos pelo próprio Express no
modo de produção.

## Login e conta do administrador

No primeiro acesso, a aplicação apresenta o cadastro do administrador. Informe
nome, e-mail e uma senha de pelo menos 12 caracteres. Não há credenciais padrão
nem cadastro público de contas adicionais depois que o administrador é criado.

Nos acessos seguintes, entre com o e-mail e a senha cadastrados. O nome exibido
no painel vem dessa conta. Use **Sair** na barra lateral para encerrar a sessão.
Em **Configurações → Minha conta**, é possível trocar a senha informando a atual.
A troca invalida as demais sessões. Não há recuperação automática por e-mail.

Se esquecer o e-mail ou a senha, use **Esqueci meu acesso** na tela de login.
Para comprovar acesso ao computador que guarda o banco, gere um código na
pasta do projeto com `npm run auth:recover`. No macOS, também é possível abrir
**Recuperar acesso.command** com dois cliques. O utilitário informa o e-mail
cadastrado; a página pede apenas o código e a nova senha, com confirmação.

O código expira em 15 minutos, é armazenado somente como hash e só pode ser
usado uma vez. Gerar outro invalida o anterior; a troca normal de senha também
cancela códigos pendentes. Tentativas incorretas de recuperação têm limite
próprio, independente do bloqueio do login. A geração local libera novas
tentativas sem alterar a senha ou encerrar sessões até que o código seja usado.
Ao redefinir, os acessos antigos são revogados e uma nova sessão é iniciada.
Conta, análises, arquivos, configurações e revisões são preservados.

O utilitário usa `web/.local/poultry.sqlite` por padrão. Se o servidor usa
`POULTRY_WEB_DATA`, execute a recuperação com o mesmo valor; ele não inicia o
servidor nem modifica trabalhos em processamento. Não há endpoint público que
gere o código e não é necessário excluir o banco de dados.

Senhas são armazenadas com salt aleatório e derivação scrypt. As sessões usam
tokens aleatórios em cookies HttpOnly e SameSite=Strict; o banco armazena apenas
o hash do token. A sessão dura oito horas e continua válida após reiniciar o
servidor. Tentativas repetidas de senha são limitadas por quinze minutos,
inclusive após reinícios. O aplicativo continua restrito ao endereço local.

A API protege também imagens, recortes, uploads e exportações. Apenas a página
de acesso, seus recursos estáticos, as rotas de autenticação e o indicador
mínimo de disponibilidade ficam acessíveis sem login. Respostas da API usam
`Cache-Control: no-store`. O banco local guarda contas e sessões junto aos
registros anteriores; não é necessário recriar análises ou verificações.

## Páginas e dados

| Página | Comportamento |
| --- | --- |
| Início | Três indicadores da análise selecionada, fotos e alertas pendentes. O gráfico fica em “Ver evolução das fotos”. |
| Nova análise | Lotes locais ou upload, ajustes automáticos, andamento da análise e cancelamento. |
| Fotos | Imagem original com marcações, recorte, filtros, zoom e reprodução. Em “Mais opções” ficam identificadores, comparação e velocidade. |
| Histórico | Todas as execuções importadas, busca e filtros por data da análise e presença de candidatos. |
| Alertas | Eventos de imobilidade; revisão humana com status e observações persistidos. |
| Relatórios | Totais por período, eventos revisados, exportação consolidada CSV e download de CSV/JSON originais. |
| Sobre | Explicação do fluxo de análise, significado dos resultados, verificação humana, histórico local e detalhes técnicos opcionais. |
| Configurações | Pasta das fotos e seções recolhíveis para lote/descanso, áreas ignoradas, conta e disponibilidade do sistema. |

Relatórios e Sobre ficam em **Mais opções**, no menu lateral. O seletor da
análise aparece em Início, Fotos e Alertas. Ele define os resultados usados
nessas páginas; em Alertas, pode-se alternar entre essa execução e todo o
histórico. Reanálises do mesmo lote são registros independentes.

### Excluir análises da web

No Histórico, cada análise tem **Excluir**. Para remover várias, marque as
análises ou use **Selecionar exibidas** e **Excluir selecionadas**. A seleção
respeita os filtros exibidos; seleções anteriores continuam indicadas no botão.
O diálogo lista os registros e pede confirmação antes de excluir.

A exclusão é lógica: preenche `analyses.deleted_at`, preservando fotos,
relatórios, configurações e os registros de revisão no banco. As análises
excluídas e seus alertas deixam de aparecer na navegação, consultas e
exportações. Imagens, recortes, relatórios individuais e alterações de revisão
dessas análises não ficam acessíveis pela API. O cache é invalidado, e os
trabalhos concluídos associados deixam de aparecer em Análises recentes.

A importação automática e manual respeita a exclusão, inclusive se o mesmo
relatório mudar de pasta mantendo seu identificador. Reanalisar as capturas
gera outro resultado, com identificador novo, que pode aparecer normalmente.
Excluir na web não apaga arquivos do disco nem interrompe trabalhos em execução.
Não há restauração de análises excluídas pela interface nesta versão.

Os gráficos usam dados das capturas e execuções reais. A evolução por captura
é amostrada em sequências longas para manter a leitura. O visualizador permite
acessar todos os quadros. Todos os horários exibidos usam America/Sao_Paulo;
o campo de horário inicial do upload usa o fuso do navegador e o converte
para ISO 8601.

## Encontrar as fotos

Por padrão, a aplicação procura `~/Documents/granja/` com subpastas como
`granja`, `granja2`, `granja3`, `granja4` e `granja5`. A pasta pode ser alterada
em Configurações e fica salva no banco.

Quando um relatório aponta para um caminho antigo, o servidor procura
`<pasta configurada>/<nome do lote>/<nome da imagem>` e depois
`<pasta configurada>/<nome da imagem>`. O conteúdo e a resolução precisam ser
os mesmos usados na inferência para que as caixas representem corretamente
as aves. Imagens ausentes produzem uma mensagem na interface; não são
substituídas por imagens de demonstração.

As capturas originais não são alteradas. Os relatórios anteriores também
permanecem intactos. A importação usa `analysis_id` para evitar duplicação e
preserva as verificações humanas.

## Novas análises

O backend inicia `web/backend/python/bridge.py` como processo filho, sem shell.
O adaptador valida o conteúdo das imagens com Pillow e chama as mesmas funções
de `analyze_sequence.py`. Nenhum modelo foi reimplementado em JavaScript.

Uma análise fica ativa por vez. O progresso informa a etapa atual e a
quantidade real de imagens processadas na detecção e na geração de anotações.
Não há percentual inventado de classificação. Carregamento do modelo e
associação temporal têm indicadores indeterminados até a conclusão.

A interface do administrador pede apenas o nome e as fotos da análise. Área
monitorada, limiar de imobilidade, confiança, dispositivo e demais critérios vêm
automaticamente do `config.json`, usado também pelo comando Python. Não há
controles de ROI, confiança ou parâmetros temporais na interface.

A seção `sequence` contém `roi`, `stationary_minutes` e
`nominal_interval_seconds`, além de permitir os demais nomes usados pelo Python.
A configuração de referência mantém a área `0,0.40,1,1`, 15 minutos e 30 segundos.
`inference` define os ajustes do detector, incluindo dispositivo e confiança.
O backend rejeita tentativas de substituir esses critérios pelo navegador.
Pelo terminal, opções explícitas continuam disponíveis para uso técnico.

Em uploads sem horário nos nomes, a interface pede o horário da primeira foto
e o tempo real entre as fotos. Esse intervalo é apenas informação da câmera
para construir os horários, separado do intervalo nominal do algoritmo. Ele
começa preenchido com o padrão Python e deve ser confirmado pelo operador.
Os nomes técnicos das análises importadas são apresentados de forma simples;
os identificadores e arquivos originais continuam preservados.

Uploads aceitam:

- De 2 a 600 imagens PNG ou JPEG, até 15 MB por arquivo e 512 MB por lote.
- Até 32 megapixels por imagem, com dimensões iguais após orientação EXIF.
- Horários nos nomes `screenshot_<13 dígitos>_<contador>.png/.jpg/.jpeg`.
- Para outros nomes, horário inicial e intervalo explicitamente informados;
  a ordem natural dos nomes define a ordem das capturas.

O servidor verifica MIME/extensão e decodifica os arquivos para detectar
conteúdo inválido. Nomes repetidos e timestamps duplicados são rejeitados.
O envio é validado antes de iniciar a inferência. O cancelamento encerra o
processo Python; uma execução cancelada ou com erro não se torna uma análise
concluída. Reiniciar o servidor marca trabalhos interrompidos como falhos.

## Persistência e configuração

### Horário de descanso

Em **Configurações → Horário de descanso**, o administrador pode cadastrar até
oito períodos diários e o fuso horário da granja. A pausa precisa ser ativada
explicitamente. Início e fim são obrigatórios e diferentes; um fim anterior ao
início indica término no dia seguinte. O início às 23h aparece apenas como
sugestão, com o retorno em branco, pois não há confirmação do timer da granja.

Durante esses períodos, as observações recebem o estado `resting` e não geram
novos eventos `stationary_candidate`. A detecção, contagem e gravação das fotos
continuam. O relatório registra a política aplicada e o número de fotos com
alertas pausados; CSV e visualizador também identificam o descanso programado.
Após o retorno, a contagem de imobilidade começa novamente, sem aproveitar o
tempo anterior ao descanso. Isso também vale se o intervalo de descanso ocorreu
entre duas fotos ou quando uma detecção ficou temporariamente ausente.

Fora do horário programado, a análise permanece ativa mesmo se muitas aves
estiverem paradas. O sistema não infere sono com base apenas na imobilidade.

Na web, os horários são salvos no SQLite, copiados no início de cada execução e
enviados ao Python. No terminal, a configuração vem de
`config.json → alerting → rest_schedule`, com os campos `enabled`, `timezone` e
`periods` (pares `start`/`end` em `HH:MM`). A configuração inicial está desativada,
sem um horário de retorno presumido. O fuso é aplicado ao horário de captura das
fotos, e não ao momento em que o processamento é executado. A dependência
[tzdata](https://pypi.org/project/tzdata/) fornece a base de fusos em sistemas
que não a possuem instalada, como determinadas instalações do Windows.

Mudanças valem para novas análises. Relatórios anteriores e suas revisões não
são reescritos nem ocultados. Reanalise as fotos para aplicar um novo período.

### Dados do lote e contexto por idade

Em **Configurações → Dados do lote**, informe nome, início/alojamento e previsão
de finalização. A interface sugere início + 40 dias, preservando alterações
manuais do término. É uma previsão operacional, não uma data que encerra o
monitoramento. O início é o dia zero da contagem em dias corridos.

Na web, os dados são salvos em SQLite e copiados no início de cada trabalho.
No terminal, use `config.json → alerting → flock_profile`, com `enabled`, `name`,
`startDate`, `plannedEndDate` (datas `AAAA-MM-DD`) e `contextualReview`.
As datas devem ser reais e o término posterior ao início. Dados do próximo
lote não reclassificam análises ou revisões anteriores.

O Python calcula a idade no fuso da granja para **cada horário de captura**.
Fotos anteriores ao início ou posteriores à previsão recebem aviso de contexto
incompatível; os eventos continuam sendo produzidos pela regra básica.

A priorização experimental `flock_context_v1` mantém o limiar temporal e os
parâmetros do detector. Cada detecção candidata é comparada com outras marcações
que tiveram movimento estimado no mesmo intervalo, excluindo a própria ave.
São exigidas pelo menos cinco observações de outras marcações. Novas detecções
sem deslocamento calculável e observações no descanso programado não fornecem
evidência de movimento do grupo.

- Se pelo menos 50% das demais marcações medidas se movimentam acima do limiar
  existente, o evento ganha prioridade de revisão.
- A partir de 25 dias, se pelo menos 80% das demais marcações medidas apresentam
  pouca movimentação, o evento recebe contexto coletivo. Continua pendente e
  acessível para verificação; não é descartado nem classificado como saudável.
- Com poucas observações, priorização desativada ou datas incompatíveis,
  mantém-se a prioridade padrão.
- Uma ocorrência contínua pode ganhar prioridade com evidência posterior,
  sem criar um evento duplicado. A foto usada nessa avaliação fica registrada
  e pode ser aberta separadamente da primeira foto do sinal.

Os números 25 dias, cinco observações, 50% e 80% são **heurísticas iniciais de
engenharia**, não limites clínicos validados. O dia 25 é uma faixa de referência
para organizar o contexto informado pelo usuário, não um marco biológico
universal. Não se deve inferir uma curva de mortalidade ou precisão a partir
dessas regras. Idade, genética e ambiente influenciam a atividade, como discute
a [avaliação científica da EFSA](https://efsa.onlinelibrary.wiley.com/doi/full/10.2903/j.efsa.2023.7788).

O relatório guarda `alert_policy.flock_profile`, versão/regras, contexto por
foto e `tracks[].candidate_contexts`. O CSV inclui idade do lote, atividade
estimada do grupo e prioridade. Os contextos das ocorrências ficam no SQLite,
preservando o status da verificação humana. Relatórios antigos sem lote
continuam acessíveis e não recebem datas presumidas.

Para calibrar os próximos ajustes, registre exemplos revisados de repouso,
movimentação e problemas por idade e horário. Visitas a comedouros/bebedouros,
reação à aproximação humana, penas arrepiadas, febre e dor não são inferidas
pelo pipeline atual; exigem dados ou funcionalidades adicionais e verificação.

### Áreas para ignorar por câmera

Em **Configurações → Áreas para ignorar**, escolha uma análise de uma pasta
de capturas e arraste sobre a foto original para delimitar textos sobrepostos
ou partes de equipamentos. É possível remover cada marcação ou informar as
medidas pelo teclado. Ative e salve para aplicar às próximas análises.

Cada configuração vale somente para a pasta de origem daquela câmera, com
as mesmas dimensões e enquadramento. A interface resolve a localização atual
da foto quando as capturas foram movidas. Se a resolução mudar, o Python
interrompe a análise e pede revisão das áreas. Uma mudança de posição com a
mesma resolução exige revisão manual. Uploads e manifestos não recebem
configurações de outras câmeras automaticamente.

O filtro descarta detecções cujo **centro** está dentro de uma área antes de
rastrear e contar imobilidade. Mantenha as marcações pequenas: aves nesses
locais também podem ser ignoradas. Essa medida reduz falsos positivos
conhecidos, mas não retreina o detector nem comprova sua qualidade.

As configurações ficam na chave `detectionExclusions` do SQLite e são
copiadas para cada trabalho antes de iniciar. O relatório registra a
configuração aplicada em `detection_exclusions`, a quantidade removida por
foto em `excluded_detection_count` e o total em
`summary.excluded_detections_total`. A contagem bruta do modelo é preservada;
as contagens monitoradas consideram a região de interesse e as exclusões.
Resultados e revisões antigos não são reescritos.

No terminal, a mesma lógica aceita a lista `detection_exclusions` no
`config.json`, com objetos neste formato (coordenadas entre 0 e 1):

```json
{
  "source": "/caminho/absoluto/camera",
  "width": 2224,
  "height": 1724,
  "enabled": true,
  "areas": [[0.1, 0.9, 0.12, 0.95]]
}
```

### Arquivos locais

| Local | Conteúdo |
| --- | --- |
| `web/.local/poultry.sqlite` | Conta do administrador, sessões, análises, ocorrências, configurações e trabalhos. |
| `web/.local/uploads/` | Imagens enviadas e manifestos gerados. |
| `web/.local/jobs/` | Parâmetros enviados ao adaptador Python. |
| `outputs/web-<uuid>/` | Imagens anotadas, `tracks.csv` e `report.json` de novas análises. |

Essas pastas, dependências e builds estão no `.gitignore`. Não remova uploads
ou resultados enquanto quiser acessá-los no histórico. Não há exclusão pela
interface. A aplicação usa autenticação e foi projetada para uso local.

Variáveis opcionais:

- `POULTRY_PYTHON`: executável Python; padrão `.venv/bin/python` no macOS/Linux
  e `.venv/Scripts/python.exe` no Windows.
- `POULTRY_DATASET_ROOT`: pasta inicial dos lotes; uma configuração salva na
  interface tem prioridade.
- `POULTRY_WEB_DATA`: diretório do banco e uploads; padrão `web/.local`.
- `POULTRY_OUTPUTS`: diretório de importação de relatórios; padrão `outputs`.
  Novas inferências continuam escrevendo em `outputs/web-<uuid>`.
- `PORT`: porta do servidor de produção; padrão `3001`. No desenvolvimento,
  o proxy do Vite espera a API em `3001`.

Prefira caminhos absolutos nas variáveis de diretório. A configuração do
detector continua no `config.json` da raiz. A interface mostra a existência
do executável/pesos; a validação completa do modelo e de seu hash ocorre no
carregamento Python, e falhas aparecem nos detalhes da execução.

## Interpretação científica

- O estado `stationary_candidate` indica imobilidade aparente, não mortalidade.
- `tracking` indica acompanhamento, não comprova saúde.
- Confiança refere-se à detecção da ave, não à previsão de morte.
- IDs são trajetórias temporárias, não identidades permanentes.
- Saúde/doença/mortalidade não recebem números artificiais; a interface
  informa que o classificador não é executado.
- Mortalidade confirmada e falso positivo são revisões humanas por evento.
  Não são uma estimativa de animais únicos nem uma métrica validada de acurácia.
- Somar fotos e reanálises pode contar a mesma ave e captura várias vezes.
- ROI, limiar temporal e associação continuam experimentais.

## Roteiro para apresentação

1. Abra a Visão geral e selecione `granja3-roi-04-review-15min-v2`.
2. Mostre as métricas reais e explique a diferença entre ave detectada e candidato.
3. Abra o Visualizador, que inicia no primeiro quadro com candidato.
4. Ative identificadores, selecione a caixa e mostre o recorte e a confiança.
5. Compare original/anotações, amplie a imagem e avance a sequência.
6. Na Central de ocorrências, demonstre o registro de uma verificação humana
   somente se houver informação real para esse registro.
7. Mostre Histórico e Relatórios e exporte um CSV.
8. Se desejar demonstrar a execução, inicie uma análise de um lote ou envie
   um pequeno grupo de capturas. O tempo de inferência depende do computador.

## Verificações

```bash
npm run typecheck
npm run test:web
npm run build
.venv/bin/python -m unittest discover -s tests -v
```

Os testes web usam um servidor e SQLite temporários, fixtures isoladas e
verificam importação, resolução de caminhos movidos, caixas e recortes,
validação de uploads, limites de parâmetros, exportação e persistência de
revisões após reinício. Não medem a qualidade científica dos modelos.

Para incluir inferência e cancelamento com o ambiente Python instalado:

```bash
POULTRY_INFERENCE_SMOKE=1 npm run test:web
```

Opcionalmente, informe `POULTRY_SMOKE_SOURCE=/caminho/do/lote` para usar duas
capturas reais de um lote. Os dados de teste ficam em banco temporário e a
saída da inferência de teste é removida ao final.
