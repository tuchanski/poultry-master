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
     Filtro opcional por ROI
                 ↓
 Associação de caixas entre fotos
                 ↓
  Movimento e tempo aparente parado
                 ↓
 Candidatos para revisão humana
                 ↓
 frames/ + tracks.csv + report.json
```

O detector processa cada foto separadamente. O associador atribui IDs
temporários às caixas que parecem corresponder entre capturas; esses IDs não
são uma identificação permanente dos animais. O programa limita a 30 segundos
o tempo creditado entre observações, encerra trajetórias após capturas ausentes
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

As fotos são procuradas em `~/Documents/granja/<lote>/`. É possível alterar
essa pasta em **Configurações**. Relatórios que ainda apontam para o Desktop
são associados aos arquivos pelo nome do lote e da captura. Os originais e
relatórios anteriores são preservados.

O visualizador oferece caixas interativas, recortes, zoom e movimentação,
filtros, comparação entre original e anotações e reprodução da sequência.
A central de ocorrências salva a verificação humana em SQLite. O histórico e
os relatórios permitem revisar execuções e exportar CSV e JSON.

Na página **Nova análise**, selecione um lote local ou envie pelo menos duas
capturas PNG/JPEG. Para arquivos sem o padrão `screenshot_<timestamp_ms>_<contador>`,
informe o horário inicial e o intervalo real de captura. Os ajustes de
monitoramento vêm automaticamente do `config.json`, compartilhado com o Python,
e não são editados pela interface. Os indicadores de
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
  --roi 0,0.60,1,1 \
  --stationary-minutes 7 \
  --candidates-only \
  --hide-labels
```

No Windows, substitua `.venv/bin/python` por
`.venv/Scripts/python.exe` e use caminhos compatíveis com PowerShell. Passe
`--device 0` para selecionar a GPU CUDA. Escolha uma pasta de saída nova para
cada execução.

O exemplo usa a ROI `0,0.60,1,1`: toda a largura da imagem e os 40% inferiores.
Uma caixa é incluída quando seu centro está dentro da ROI. Use `--roi 0,0,1,1`
para considerar a imagem inteira. `--stationary-minutes 7` substitui o limiar
definido em `config.json`. A configuração compartilhada atual usa 15 minutos,
ROI `0,0.40,1,1` e intervalo nominal de 30 segundos. `--candidates-only`
e `--hide-labels` mudam apenas a visualização gerada.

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
| `tracks.csv` | Uma linha por observação: timestamp, caixa, trajetória, movimento e estado. |
| `report.json` | Configuração, contagens, trajetórias, eventos candidatos e metadados das imagens/modelo. |

`stationary_candidate` quer dizer que uma trajetória acumulou pouca
movimentação aparente pelo tempo configurado e precisa ser verificada. Não é
um diagnóstico de saúde ou confirmação de óbito. Câmera móvel, mudanças de
iluminação, sobreposição, falhas de detecção e trocas de associação podem
afetar o resultado.

### Execução de referência: granja3

Execução em CPU sobre 161 fotos, ordenadas pelos horários do manifesto, com a
ROI `0,0.40,1,1` (toda a largura e os 60% inferiores) e limiar de imobilidade
aparente de 15 minutos:

```bash
.venv/bin/python analyze_sequence.py \
  --images-dir "/Users/tuchanski/Desktop/granja3" \
  --output "outputs/granja3-roi-04-review-15min-v2" \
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
salvos em `outputs/granja3-roi-04-review-15min-v2`.

## Desenvolvimento, avaliação e dados

Confira o ambiente e rode a suíte de testes:

```bash
.venv/bin/python scripts/check_environment.py
.venv/bin/python -m unittest discover -s tests -v
```

No Windows, use `.venv/Scripts/python.exe` no lugar de `.venv/bin/python`.
Os testes do associador usam detecções controladas e não validam o desempenho
em uma granja real.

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
- `src/preparation/`: preparação e integridade dos dados PIO.
- `scripts/`: verificação do ambiente, preparação, treino e avaliação do detector.
- `tests/`: testes de detecção, sequência e preparação de dados.
- `docs/`: instruções e limitações do fluxo atual.

Dados, pesos, ambientes e resultados locais permanecem fora do versionamento.
