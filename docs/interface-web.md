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
| Visão geral | Métricas da execução selecionada, último quadro, evolução das detecções e candidatos. |
| Nova análise | Lotes locais ou upload, ajustes automáticos, andamento da análise e cancelamento. |
| Visualizador | Imagem original com caixas SVG, seleção e recorte, filtros, identificadores, comparação, zoom e reprodução temporal. |
| Histórico | Todas as execuções importadas, busca e filtros por data da análise e presença de candidatos. |
| Ocorrências | Eventos de imobilidade; revisão humana com status e observações persistidos. |
| Relatórios | Totais por período, eventos revisados, exportação consolidada CSV e download de CSV/JSON originais. |
| Sobre | Explicação do fluxo de análise, significado dos resultados, verificação humana, histórico local e detalhes técnicos opcionais. |
| Configurações | Local das fotos e disponibilidade do sistema, sem controles técnicos. |

O seletor no topo define a execução usada na visão geral e no visualizador.
Na central de ocorrências, pode-se alternar entre essa execução e todo o
histórico. Reanálises do mesmo lote são registros independentes.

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
