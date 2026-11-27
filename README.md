# Poultry Master

Ferramenta experimental de visão computacional voltada ao acompanhamento de
galinhas e frangos de criação em granjas avícolas, com foco em frangos de corte
alojados em galpões. O sistema detecta as aves em fotos sucessivas de uma câmera
fixa e acompanha suas **bounding boxes** para estimar trajetórias e sinalizar
imobilidade aparente para revisão humana pela equipe da granja.

O foco do MVP é a detecção e o acompanhamento espacial/temporal das caixas. Um
candidato de imobilidade não confirma que uma ave morreu: caixas podem sumir,
ser associadas à ave errada ou parecer paradas entre capturas.

## Fluxo atual

```text
Fotos de uma câmera fixa com horários
                 ↓
       Detector YOLO de aves
                 ↓
     Bounding boxes por captura
                 ↓
   Região monitorada e áreas ignoradas
                 ↓
 Associação de caixas entre fotos
                 ↓
  Movimento e tempo aparente parado
                 ↓
 Horário de descanso e contexto do lote
                 ↓
 Candidatos para revisão humana
                 ↓
 frames/ + tracks.csv + report.json
```

O detector processa cada foto separadamente. O associador atribui IDs
temporários às caixas que parecem corresponder entre capturas; esses IDs não
são uma identificação permanente dos animais. O programa limita o tempo
creditado entre observações ao intervalo nominal configurado (30 segundos por
padrão), encerra trajetórias após capturas ausentes
e inicia uma nova sessão depois de uma pausa longa. Detalhes da configuração e
da última execução estão em [fluxo atual do MVP sequencial](docs/fluxo-atual-mvp-sequencial.md).

## Requisitos e instalação

### Interface web local

A aplicação web usa **React + TypeScript + Vite + Tailwind**, com API **Node.js +
Express** e persistência **SQLite**. Ela lê os relatórios existentes em `outputs/`
e executa o pipeline Python para novas sequências. Todos os resultados exibidos
são reais; não há modo com dados simulados.

Com **Node.js 22.13 ou superior** e o ambiente Python descrito abaixo instalado:

```bash
npm ci
npm run dev
```

Abra **http://127.0.0.1:5173**. A API roda em `127.0.0.1:3001`. Para iniciar
uma versão compilada, sem o servidor de desenvolvimento:

```bash
npm run build
npm start
```

Nesse caso, abra **http://127.0.0.1:3001**. O comando permanece em execução
enquanto a aplicação é usada. Encerre com `Ctrl+C`.

No macOS, também é possível dar dois cliques em **Iniciar Poultry Master.command**
na pasta do projeto. O atalho prepara o build e abre o navegador automaticamente.
Mantenha a janela do atalho aberta durante a apresentação.

No primeiro acesso, crie a conta do administrador com nome, e-mail e senha
de pelo menos 12 caracteres. Não existe senha padrão. Depois, entre com essas
credenciais. Para trocar a senha, acesse **Configurações → Minha conta**; para
encerrar o acesso, use **Sair** na barra lateral. As análises, fotos e arquivos
exportados exigem uma sessão autenticada.

Se esquecer o e-mail ou a senha, clique em **Esqueci meu acesso** na tela de
login. No macOS, abra **Recuperar acesso.command** na pasta do projeto; em
qualquer sistema, execute `npm run auth:recover` nessa pasta. O utilitário
mostra o e-mail cadastrado e gera um código válido por 15 minutos e para um
único uso. Informe o código na página de recuperação e escolha uma nova senha.
As sessões anteriores são encerradas; análises, configurações e verificações
são preservadas. Não é necessário apagar o banco nem criar outra conta.

Em **Configurações → Horário de descanso**, informe os períodos reais de luzes
apagadas ou repouso. Com a pausa ativada, as fotos continuam sendo analisadas,
mas não geram novas ocorrências de imobilidade nesses períodos. A contagem
recomeça após o retorno. É necessário informar início e fim; a sugestão de
início às 23h não ativa a pausa sozinha. Análises anteriores são preservadas e
precisam ser refeitas para aplicar uma nova configuração.

Em **Configurações → Dados do lote**, cadastre nome, início/alojamento e previsão
de finalização. A previsão sugere 40 dias após o início e pode ser alterada.
A idade é calculada pela data de captura de cada foto. A opção experimental de
priorização destaca imobilidade individual enquanto o grupo se movimenta e
contextualiza a pouca movimentação coletiva a partir de 25 dias. Ela não altera
o detector, não descarta ocorrências por idade e precisa ser calibrada com dados
da granja. O histórico conserva os dados do lote usados em cada execução.

Em **Configurações → Áreas para ignorar**, escolha uma análise de referência
e marque sobre a foto pequenas regiões de texto ou equipamentos que não devem
participar do rastreamento. A configuração vale para novas análises da mesma
pasta de capturas, com a mesma resolução e enquadramento. Não há reconhecimento
automático de textos: o filtro usa as posições marcadas e também pode ignorar
aves cujo centro esteja dentro delas. Revise as marcações se a câmera mudar de
posição; mudanças de resolução exigem revisão antes de continuar. Uploads e
manifestos não recebem essas áreas automaticamente.

As fotos são procuradas em `~/Documents/granja/<lote>/`. É possível alterar
essa pasta em **Configurações**. Relatórios com caminhos antigos
são associados aos arquivos pelo nome do lote e da captura. Os originais e
relatórios anteriores são preservados.

O visualizador oferece caixas interativas, recortes, zoom e movimentação,
filtros, comparação entre original e anotações e reprodução da sequência.
A central de ocorrências salva a verificação humana em SQLite. O histórico e
os relatórios permitem revisar execuções e exportar CSV e JSON.

O menu principal reúne **Início, Nova análise, Fotos, Histórico e Alertas**.
Relatórios e Sobre ficam em **Mais opções**. A tela inicial destaca a contagem
da última foto, os alertas pendentes e as fotos analisadas; o gráfico pode ser
aberto em **Ver evolução das fotos**. Em Fotos, **Mais opções** reúne números
das marcações, comparação e velocidade de reprodução. As configurações de
lote, descanso, áreas ignoradas e conta ficam em seções recolhíveis.

No **Histórico**, use **Excluir** em uma análise ou **Selecionar exibidas →
Excluir selecionadas** para limpar várias de uma vez. A confirmação informa
quais registros sairão da web. Fotos e arquivos de resultados são preservados;
as análises excluídas deixam de aparecer nos alertas e relatórios e não voltam
ao reiniciar o sistema ou importar os resultados locais.

Na página **Nova análise**, selecione um lote local ou envie pelo menos duas
capturas PNG/JPEG. Para arquivos sem o padrão `screenshot_<timestamp_ms>_<contador>`,
informe o horário inicial e o intervalo real de captura. Os ajustes
do detector, da região monitorada e do tempo mínimo de imobilidade vêm
automaticamente do `config.json`, compartilhado com o Python. Na interface, o
administrador configura os dados do lote, o descanso e as áreas ignoradas.
Essas configurações são salvas no SQLite e copiadas para cada nova execução;
alterações posteriores não reescrevem o histórico. Os indicadores de
processamento vêm das etapas executadas no Python.

**Limite científico:** o pipeline sequencial não classifica aves como saudáveis,
doentes ou mortas. A interface apresenta detecções, trajetórias temporárias e
candidatos de imobilidade. A confiança é do detector; mortalidade confirmada é
um registro de verificação humana. Contagens entre fotos ou execuções não
representam animais únicos.

Consulte [a documentação da interface](docs/interface-web.md) para configuração,
limites de upload, testes e roteiro da apresentação.

### Ambiente Python

Use Python 3.12 e `uv`. Na raiz do repositório, crie um ambiente virtual e
instale as dependências apropriadas ao sistema.

### macOS (Apple Silicon)

```bash
uv venv --python 3.12 .venv
uv pip sync --python .venv/bin/python requirements-macos.txt
.venv/bin/python scripts/check_environment.py
```

### Windows (PowerShell, NVIDIA CUDA 12.8)

```powershell
uv venv --python 3.12 .venv
uv pip sync --python .venv/Scripts/python.exe requirements.txt
.venv/Scripts/python.exe scripts/check_environment.py
```

CPU é o padrão. No Windows com GPU CUDA disponível, passe `--device 0` ao
comando de análise. No macOS, use CPU.

## Arquivos necessários

O clone não inclui pesos treinados, datasets nem capturas da granja. Para o
fluxo sequencial, disponibilize o peso do detector e o arquivo de metadados
gerado junto dele:

```text
models/detector.pt
models/detector.json
```

Os metadados devem corresponder exatamente ao peso. O caminho padrão está em
`config.json` (`inference.detector`). O detector esperado tem a tarefa `detect`
e a classe `chicken`.

## Executar a análise sequencial

### Opção 1: pasta de capturas com timestamp no nome

Para capturas nomeadas como
`screenshot_<timestamp_em_milissegundos>_<contador>.png` (ou `.jpg`), passe a
pasta diretamente. As imagens são ordenadas pelo timestamp extraído do nome;
arquivos fora do padrão são ignorados.

```bash
.venv/bin/python analyze_sequence.py \
  --images-dir "/caminho/para/capturas" \
  --output outputs/granja-001 \
  --device cpu \
  --candidates-only \
  --hide-labels
```

No Windows, substitua `.venv/bin/python` por
`.venv/Scripts/python.exe` e use caminhos compatíveis com PowerShell. Passe
`--device 0` para selecionar a GPU CUDA. Escolha uma pasta de saída nova para
cada execução.

O exemplo usa os padrões do `config.json`: 15 minutos de imobilidade aparente,
ROI `0,0.40,1,1` (toda a largura e os 60% inferiores) e intervalo nominal de 30
segundos. Uma caixa é incluída quando seu centro está dentro da região
monitorada e fora das áreas ignoradas. Use `--roi 0,0,1,1` para considerar a
imagem inteira ou `--stationary-minutes` para substituir o limiar no terminal.
`--candidates-only` e `--hide-labels` mudam apenas a visualização gerada.

No terminal, descanso e lote vêm de `config.json → alerting`; áreas ignoradas
podem ser definidas na lista `detection_exclusions` do mesmo arquivo. Ajustes
salvos na web ficam no banco local e não modificam o `config.json`. Consulte os
formatos e limites em [configuração da interface](docs/interface-web.md#persistência-e-configuração).

### Opção 2: manifesto CSV

Use esta opção se os nomes dos arquivos não carregam timestamps. Crie um CSV
UTF-8 com as colunas `image` e `timestamp`; timestamps precisam incluir o fuso
horário e caminhos relativos são resolvidos a partir da pasta do CSV.

```csv
image,timestamp
frames/frame-001.jpg,2026-10-19T10:00:00-03:00
frames/frame-002.jpg,2026-10-19T10:00:30-03:00
```

Execute:

```bash
.venv/bin/python analyze_sequence.py \
  --manifest "/caminho/para/sequence.csv" \
  --output outputs/sequencia-001 \
  --device cpu
```

O programa ordena as linhas cronologicamente e rejeita horários repetidos,
imagens ausentes, dimensões diferentes e timestamps sem fuso. Para mais
parâmetros temporais e exemplos, consulte [análise sequencial](docs/analise-sequencial.md).

## Resultados

Cada execução cria a pasta indicada por `--output` com:

| Arquivo | Conteúdo |
| --- | --- |
| `frames/` | Fotos anotadas com caixas, IDs temporários e candidatos, conforme opções de visualização. |
| `tracks.csv` | Uma linha por observação: timestamp, caixa, trajetória, movimento, estado e contexto do lote/descanso. |
| `report.json` | Configuração aplicada, contagens, áreas ignoradas, trajetórias, eventos candidatos e metadados das imagens/modelo. |

`stationary_candidate` quer dizer que uma trajetória acumulou pouca
movimentação aparente pelo tempo configurado e precisa ser verificada. Não é
um diagnóstico de saúde ou confirmação de óbito. Câmera móvel, mudanças de
iluminação, sobreposição, falhas de detecção e trocas de associação podem
afetar o resultado.

### Execução de referência: granja3

Execução em CPU sobre 161 fotos, ordenadas pelos timestamps dos nomes, com a
ROI `0,0.40,1,1` (toda a largura e os 60% inferiores) e limiar de imobilidade
aparente de 15 minutos:

```bash
.venv/bin/python analyze_sequence.py \
  --images-dir "/caminho/para/granja3" \
  --output "outputs/granja3-demonstracao" \
  --device cpu \
  --roi 0,0.40,1,1 \
  --stationary-minutes 15 \
  --candidates-only \
  --hide-labels
```

Resultado: 40.409 detecções antes e 13.980 depois do ROI; 1.176 trajetórias
criadas, das quais uma teve candidato, totalizando um evento candidato. O
resultado indica apenas imobilidade aparente nas capturas observadas. Cada
candidato exige verificação humana e não confirma óbito. Os arquivos foram
salvos na execução de referência em `outputs/granja3-roi-04-review-15min-v2`.
Para repetir, substitua o caminho das capturas e use uma pasta de saída nova.

Na web, esse conjunto permite demonstrar a sequência, o tempo de imobilidade,
o alerta, o recorte e a revisão pelo administrador. Se a idade das aves não
estiver confirmada, mantenha o cadastro do lote desativado para essa análise;
cenários com idades estimadas devem ser identificados como hipóteses.

## Desenvolvimento, avaliação e dados

Confira o ambiente e rode a suíte de testes:

```bash
.venv/bin/python scripts/check_environment.py
.venv/bin/python -m unittest discover -s tests -v
```

No Windows, use `.venv/Scripts/python.exe` no lugar de `.venv/bin/python`.
Os testes do associador usam detecções controladas e não validam o desempenho
em uma granja real.

Para verificar a interface e a API:

```bash
npm run typecheck
npm run test:web
npm run build
```

Os testes web usam um banco e servidor temporários e verificam autenticação,
persistência, importação, configurações e acesso aos resultados. Para incluir
inferência Python real e cancelamento de uma análise:

```bash
POULTRY_INFERENCE_SMOKE=1 npm run test:web
```

Opcionalmente, defina `POULTRY_SMOKE_SOURCE=/caminho/para/capturas` para usar
duas capturas reais. No PowerShell, defina as variáveis com `$env:NOME="valor"`
antes de executar `npm run test:web`. Esses testes verificam a integração;
não substituem avaliação da qualidade das detecções.

O projeto também contém preparação e avaliação do detector PIO. O detector
atingiu mAP@50 de 93,41% no teste PIO, mas apresentou supercontagem média de
39,81 aves por imagem nessa avaliação. Esse resultado não mede o rastreamento
sequencial. Dados de preparação e treinamento estão documentados em
[preparação dos dados](docs/preparacao-dados.md), [treinamento](docs/treinamento.md)
e [avaliação](docs/avaliacao.md). O escopo e as próximas verificações estão em
[MVP sequencial](docs/plano-mvp-sequencial.md).

## Estrutura do repositório

- `analyze_sequence.py`: entrada da análise sequencial.
- `config.json`: preparação do PIO e ajustes compartilhados de inferência e sequência.
- `src/models.py`: validação e carregamento do detector e seus metadados.
- `src/pipeline.py` e `src/sequence.py`: detecção e associação temporal.
- `src/alert_policy.py`, `src/flock_policy.py` e `src/exclusions.py`: descanso, contexto do lote e áreas ignoradas.
- `src/preparation/`: preparação e integridade dos dados PIO.
- `scripts/`: verificação do ambiente, preparação, treino e avaliação do detector.
- `tests/`: testes de detecção, sequência e preparação de dados.
- `web/backend/`: API, autenticação, persistência e integração com o Python.
- `web/frontend/`: interface do administrador, visualizador e páginas de revisão.
- `docs/`: instruções e limitações do fluxo atual.

Dados, pesos, ambientes e resultados locais permanecem fora do versionamento.
O banco em `web/.local/` guarda a conta, as sessões, as configurações e as
verificações humanas; preserve essa pasta para manter o acesso e o histórico.
Fotos e relatórios também precisam continuar disponíveis para consulta.
