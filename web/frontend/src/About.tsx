import {
  Camera,
  Clock3,
  ScanLine,
  Move,
  Timer,
  FolderCheck,
  ClipboardCheck,
  Plus,
  TriangleAlert,
  Database,
  type LucideIcon,
} from "lucide-react";
import { Badge, Panel } from "./components";
import { PageHeading } from "./ReviewPages";
import type { Page } from "./types";

const steps: { title: string; description: string; icon: LucideIcon }[] = [
  {
    title: "Selecionar as fotos",
    description:
      "O administrador escolhe um grupo de fotos deste computador ou envia os arquivos pela página Nova análise. As fotos devem ser da mesma câmera fixa, com o mesmo enquadramento e resolução.",
    icon: Camera,
  },
  {
    title: "Organizar por horário",
    description:
      "O sistema coloca as fotos em ordem cronológica usando os horários registrados nos nomes. Quando essa informação não existe, o administrador informa o horário inicial e o intervalo real entre as fotos.",
    icon: Clock3,
  },
  {
    title: "Identificar as aves",
    description:
      "O modelo de visão computacional procura aves em cada foto e marca suas posições com retângulos. A área usada no acompanhamento e os critérios de detecção são aplicados automaticamente, conforme a configuração do projeto.",
    icon: ScanLine,
  },
  {
    title: "Comparar as fotos",
    description:
      "As marcações de fotos próximas são associadas pela posição e sobreposição. Essa associação permite estimar o deslocamento e criar registros temporários de acompanhamento. O número de um registro não identifica permanentemente uma ave.",
    icon: Move,
  },
  {
    title: "Identificar sinais de imobilidade",
    description:
      "Quando um acompanhamento acumula pouca movimentação pelo tempo configurado, o sistema gera uma ocorrência para revisão. O tempo considerado entre observações é limitado; uma foto ausente não conta automaticamente como vários minutos de imobilidade. Pausas longas separam a sequência em novos blocos.",
    icon: Timer,
  },
  {
    title: "Salvar os resultados",
    description:
      "Ao concluir a análise, o sistema salva as fotos com marcações, os registros das observações e um resumo da execução. Esses resultados ficam disponíveis no histórico, no visualizador e nos relatórios.",
    icon: FolderCheck,
  },
  {
    title: "Verificar e registrar a ocorrência",
    description:
      "O administrador consulta a foto de origem, o recorte da ave e as imagens anteriores e posteriores. A equipe verifica a situação no galpão e registra o resultado na Central de ocorrências. A confirmação de mortalidade é sempre um registro humano.",
    icon: ClipboardCheck,
  },
];

export default function About({
  navigate,
}: {
  navigate: (page: Page) => void;
}) {
  return (
    <>
      <PageHeading
        title="Sobre o projeto"
        description="Como o Poultry Master analisa fotos e organiza a verificação das ocorrências."
      />
      <Panel title="Objetivo do projeto" className="about-introduction">
        <div className="about-content">
          <p>
            O Poultry Master é uma ferramenta experimental para acompanhar aves
            em fotos sucessivas de uma câmera fixa. O sistema localiza as aves,
            compara suas posições e destaca sinais de imobilidade aparente para
            ajudar a equipe a priorizar verificações no galpão.
          </p>
          <p>
            A análise é realizada a partir das sequências enviadas. O sistema
            não transmite vídeo ao vivo nem determina, por conta própria, se uma
            ave está saudável, doente ou morta.
          </p>
        </div>
      </Panel>

      <div className="about-grid">
        <Panel
          title="Fluxo de uma análise"
          subtitle="Da seleção das fotos ao registro da verificação humana."
        >
          <ol className="workflow-list">
            {steps.map((step) => (
              <li key={step.title}>
                <div className="workflow-icon" aria-hidden="true">
                  <step.icon size={21} />
                </div>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>

        <div className="about-aside">
          <Panel title="Como interpretar os resultados">
            <dl className="about-definitions">
              <div>
                <dt>Aves identificadas na foto</dt>
                <dd>
                  Contagem de marcações na área monitorada daquela imagem. Somar
                  várias fotos pode contar a mesma ave mais de uma vez.
                </dd>
              </div>
              <div>
                <dt>Sinal de imobilidade</dt>
                <dd>
                  Um acompanhamento apresentou pouca movimentação nas fotos
                  observadas. Isso pede uma verificação e não confirma óbito.
                </dd>
              </div>
              <div>
                <dt>Confiança da detecção</dt>
                <dd>
                  Pontuação do modelo ao localizar uma ave na imagem. Não
                  representa a chance de a ave estar morta.
                </dd>
              </div>
            </dl>
          </Panel>
          <Panel title="Status de verificação">
            <dl className="about-definitions about-statuses">
              <div>
                <dt>
                  <Badge tone="yellow">Aguardando verificação</Badge>
                </dt>
                <dd>
                  A ocorrência foi identificada e ainda precisa ser conferida.
                </dd>
              </div>
              <div>
                <dt>
                  <Badge tone="red">Mortalidade confirmada</Badge>
                </dt>
                <dd>
                  A equipe verificou a situação e registrou a confirmação.
                </dd>
              </div>
              <div>
                <dt>
                  <Badge tone="lime">Falso positivo</Badge>
                </dt>
                <dd>
                  A revisão descartou a indicação apresentada pelo sistema.
                </dd>
              </div>
            </dl>
          </Panel>
          <div className="review-banner neutral about-limitations">
            <TriangleAlert size={21} />
            <p>
              Aves dormindo, sobreposição, mudanças na iluminação e erros na
              associação das marcações podem gerar sinais incorretos. Movimentos
              entre uma foto e outra também podem não ser observados. A revisão
              humana é necessária.
            </p>
          </div>
        </div>
      </div>

      <Panel title="Fotos, histórico e armazenamento" className="about-storage">
        <div className="about-content">
          <p>
            Em Configurações, o campo Local das fotos indica onde encontrar os
            arquivos originais. Uma análise nova começa quando o administrador
            seleciona as fotos e clica em Iniciar análise.
          </p>
          <p>
            O histórico também importa resultados já processados e salvos neste
            computador. Por isso, análises anteriores podem aparecer logo após o
            primeiro login. A conta do administrador controla o acesso a esse
            histórico local.
          </p>
          <p>
            As verificações e observações registradas pela equipe ficam salvas
            no banco de dados. As fotos originais são preservadas, e os
            resultados podem ser consultados e exportados na página Relatórios.
          </p>
          <p>
            Em Configurações, o Horário de descanso permite pausar os alertas de
            imobilidade nos períodos informados pelo administrador. As fotos
            continuam salvas, e o tempo de imobilidade recomeça após o retorno.
            O sistema não presume que aves paradas estejam dormindo fora desse
            horário.
          </p>
          <details className="about-technical">
            <summary>Detalhes técnicos do processamento</summary>
            <dl className="about-definitions">
              <div>
                <dt>Interface web</dt>
                <dd>
                  React e TypeScript apresentam as fotos, os controles e os
                  resultados.
                </dd>
              </div>
              <div>
                <dt>API</dt>
                <dd>
                  Node.js e Express controlam o acesso, recebem as fotos e
                  iniciam o processamento Python.
                </dd>
              </div>
              <div>
                <dt>Análise das imagens</dt>
                <dd>
                  O detector YOLO localiza as aves. O código Python associa as
                  marcações e estima movimento e tempo aparente parado. Os
                  padrões vêm do arquivo de configuração compartilhado pelo
                  terminal e pela interface web.
                </dd>
              </div>
              <div>
                <dt>Persistência</dt>
                <dd>
                  SQLite guarda a conta, as sessões e as revisões. Cada análise
                  salva imagens anotadas, observações em CSV e um relatório JSON
                  na pasta de resultados do projeto.
                </dd>
              </div>
            </dl>
          </details>
        </div>
      </Panel>
      <Panel title="Idade e contexto do lote" className="about-storage">
        <div className="about-content">
          <p>
            Em Configurações, cadastre o início do lote e a previsão de
            finalização. A sugestão de ciclo é de 40 dias, editável conforme o
            planejamento. A idade é calculada no dia de cada foto, e não no dia
            em que a análise é executada.
          </p>
          <p>
            A priorização experimental compara a imobilidade de uma marcação com
            o movimento das demais. Uma ave que permanece parada enquanto o
            grupo se movimenta recebe prioridade de revisão. A partir de 25
            dias, a pouca movimentação coletiva é apresentada como contexto, sem
            descartar a ocorrência nem confirmar que é normal.
          </p>
          <p>
            Esses critérios não mudam o detector YOLO e ainda precisam de
            validação com observações reais da granja. A previsão de finalização
            não encerra a análise; fotos fora das datas do lote são indicadas
            para conferência e seguem as regras básicas.
          </p>
          <p>
            Idade, genética, iluminação e ambiente influenciam o comportamento
            das aves.{" "}
            <a
              className="text-button"
              href="https://efsa.onlinelibrary.wiley.com/doi/full/10.2903/j.efsa.2023.7788"
              target="_blank"
              rel="noreferrer"
            >
              Referência: avaliação científica da EFSA
            </a>
          </p>
        </div>
      </Panel>
      <div className="about-actions">
        <button className="button primary" onClick={() => navigate("new")}>
          <Plus size={18} /> Nova análise
        </button>
        <button
          className="button secondary"
          onClick={() => navigate("occurrences")}
        >
          <ClipboardCheck size={18} /> Consultar ocorrências
        </button>
        <button
          className="button secondary"
          onClick={() => navigate("reports")}
        >
          <Database size={18} /> Consultar relatórios
        </button>
      </div>
    </>
  );
}
