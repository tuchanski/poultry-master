import { useEffect, useRef, useState, useCallback } from "react";
import {
  Bird,
  LayoutDashboard,
  Plus,
  ScanLine,
  History as HistoryIcon,
  TriangleAlert,
  ChartNoAxesCombined,
  Settings as SettingsIcon,
  ChevronRight,
  Wheat,
  Menu,
  X,
  CircleHelp,
  Check,
  LoaderCircle,
} from "lucide-react";
import { api, useApi, date } from "./api";
import type { Analysis, Detail, Occurrence, Page, Job } from "./types";
import { Badge, Empty, ErrorBox, Loading, Toast, Panel } from "./components";
import Dashboard from "./Dashboard";
import Viewer from "./Viewer";
import NewAnalysis from "./NewAnalysis";
import { useModal } from "./useModal";
import {
  History,
  Occurrences,
  Reports,
  SettingsPage,
  PageHeading,
} from "./ReviewPages";

const nav: { id: Page; label: string; icon: typeof Bird }[] = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "new", label: "Nova análise", icon: Plus },
  { id: "viewer", label: "Visualizador", icon: ScanLine },
  { id: "history", label: "Histórico", icon: HistoryIcon },
  { id: "occurrences", label: "Ocorrências", icon: TriangleAlert },
  { id: "reports", label: "Relatórios", icon: ChartNoAxesCombined },
  { id: "settings", label: "Configurações", icon: SettingsIcon },
];
function initialPage(): Page {
  const hash = window.location.hash.slice(1);
  return nav.some((n) => n.id === hash) ? (hash as Page) : "overview";
}

export default function App() {
  const [page, setPage] = useState<Page>(initialPage);
  const [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState(
    () => localStorage.getItem("poultry-analysis") || "",
  );
  const [initialFrame, setInitialFrame] = useState<number | undefined>();
  const [toast, setToast] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [help, setHelp] = useState(false);
  const helpRef = useModal(help, () => setHelp(false));
  const analyses = useApi<Analysis[]>("/analyses", []);
  const selectedId = analyses.data.some((a) => a.id === selected)
    ? selected
    : analyses.data[0]?.id || "";
  const details = useApi<Detail | null>(
    selectedId ? `/analyses/${selectedId}` : null,
    null,
  );
  const events = useApi<Occurrence[]>(
    selectedId ? `/occurrences?analysis=${selectedId}` : null,
    [],
  );
  const [jobs, setJobs] = useState<Job[]>([]);
  const completed = useRef(new Set<string>());
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const refreshJobs = useCallback(() => {
    api<Job[]>("/jobs")
      .then(setJobs)
      .catch(() => {});
  }, []);
  useEffect(() => {
    refreshJobs();
    const timer = setInterval(refreshJobs, 1800);
    return () => clearInterval(timer);
  }, [refreshJobs]);
  useEffect(() => {
    jobs
      .filter((j) => j.status === "completed")
      .forEach((j) => {
        if (!completed.current.has(j.id)) {
          completed.current.add(j.id);
          analyses.refresh();
        }
      });
  }, [jobs]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const listener = () => {
      setPage(initialPage());
      setMobile(false);
    };
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  function navigate(value: Page) {
    setPage(value);
    window.location.hash = value;
    setMobile(false);
    window.scrollTo({ top: 0 });
  }
  function select(id: string) {
    setSelected(id);
    localStorage.setItem("poultry-analysis", id);
    setInitialFrame(undefined);
  }
  function openAnalysis(id: string) {
    select(id);
    navigate("viewer");
  }
  function openEvent(event: Occurrence) {
    select(event.analysis_id);
    setInitialFrame(event.frame_index);
    navigate("viewer");
  }
  const activeJob = jobs.find((j) => j.status === "running");
  const current = analyses.data.find((a) => a.id === selectedId);
  const analysis = details.data?.id === selectedId ? details.data : null;
  const selectedEvents = events.data.filter(
    (e) => e.analysis_id === selectedId,
  );
  const pending = selectedEvents.filter((e) => e.status === "pending").length;

  function content() {
    if (page === "new")
      return (
        <NewAnalysis
          jobs={jobs}
          refreshJobs={refreshJobs}
          onComplete={(id) => {
            analyses.refresh();
            openAnalysis(id);
          }}
          notify={notify}
        />
      );
    if (page === "settings")
      return (
        <SettingsPage
          notify={notify}
          onSaved={() => {
            details.refresh();
            analyses.refresh();
          }}
        />
      );
    if (analyses.loading)
      return <Loading text="Abrindo os resultados do galpão…" />;
    if (analyses.error)
      return <ErrorBox message={analyses.error} retry={analyses.refresh} />;
    if (page === "history")
      return (
        <History
          analyses={analyses.data}
          onSelect={openAnalysis}
          onSync={analyses.refresh}
          notify={notify}
        />
      );
    if (page === "reports") return <Reports analyses={analyses.data} />;
    if (page === "occurrences")
      return (
        <Occurrences
          key={selectedId}
          analysis={analysis}
          notify={notify}
          openEvent={openEvent}
          onUpdate={() => {
            events.refresh();
            analyses.refresh();
          }}
        />
      );
    if (!selectedId)
      return (
        <Panel>
          <Empty
            title="Seu galpão começa aqui."
            action={
              <button
                className="button primary"
                onClick={() => navigate("new")}
              >
                <Plus size={18} /> Nova análise
              </button>
            }
          >
            Envie uma sequência ou importe relatórios existentes na página
            Histórico.
          </Empty>
        </Panel>
      );
    if (details.loading)
      return <Loading text="Carregando imagens e trajetórias da sequência…" />;
    if (details.error)
      return <ErrorBox message={details.error} retry={details.refresh} />;
    if (!analysis) return <Loading />;
    if (page === "viewer")
      return (
        <>
          <PageHeading
            eyebrow="VISÃO COMPUTACIONAL / ANÁLISE SEQUENCIAL"
            title="Um olhar mais próximo."
            description={`${current?.source || analysis.name} · ${analysis.frames.length} capturas · ${date(analysis.frames[0].timestamp, true)}`}
            action={
              <Badge tone="lime">
                <Check size={14} /> INFERÊNCIA REAL
              </Badge>
            }
          />
          <Viewer
            key={analysis.id}
            analysis={analysis}
            initialFrame={
              initialFrame ??
              Math.max(
                0,
                analysis.frames.findIndex((f) => f.candidates > 0),
              )
            }
          />
          <div className="viewer-caption">
            <span>
              <ScanLine size={16} /> Selecione uma caixa para inspecionar a ave.
            </span>
            <span>
              Setas: navegar · Espaço: reproduzir · Arraste após ampliar
            </span>
          </div>
          <div className="review-banner neutral">
            <TriangleAlert size={20} />
            <p>
              As caixas representam trajetórias temporárias. Candidatos indicam
              imobilidade aparente e precisam de verificação humana. A confiança
              exibida pertence ao detector de aves.
            </p>
            <button
              className="text-button"
              onClick={() => navigate("occurrences")}
            >
              Revisar ocorrências
            </button>
          </div>
        </>
      );
    return (
      <Dashboard
        analysis={analysis}
        record={current}
        occurrences={selectedEvents}
        navigate={navigate}
        openEvent={openEvent}
      />
    );
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo
      </a>
      {mobile && (
        <div className="sidebar-backdrop" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
        <a
          className="brand"
          href="#overview"
          onClick={() => navigate("overview")}
          aria-label="Poultry Master — Visão geral"
        >
          <div className="brand-icon">
            <Bird size={28} strokeWidth={2.4} />
          </div>
          <div>
            POULTRY
            <span>
              MASTER<span className="brand-dot">®</span>
            </span>
          </div>
        </a>
        <div className="sidebar-kicker">TECNOLOGIA A SERVIÇO DO CAMPO</div>
        <div className="nav-section-label">ESPAÇO DE TRABALHO</div>
        <nav aria-label="Navegação principal">
          {nav.slice(0, 6).map((item) => (
            <button
              className={`nav-item ${page === item.id ? "selected" : ""}`}
              aria-current={page === item.id ? "page" : undefined}
              key={item.id}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.id === "occurrences" && pending > 0 ? (
                <span className="nav-count">{pending}</span>
              ) : page === item.id ? (
                <span className="nav-active-marker" />
              ) : null}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="field-card">
            <Wheat size={24} />
            <strong>
              Precisão no campo.
              <br />
              Cuidado com a criação.
            </strong>
            <p>Monitoramento avícola com visão computacional.</p>
            <span>PROJETO ACADÊMICO / MVP</span>
          </div>
          <button
            className={`nav-item ${page === "settings" ? "selected" : ""}`}
            onClick={() => navigate("settings")}
          >
            <SettingsIcon size={19} />
            <span>Configurações</span>
          </button>
          <div className="operator">
            <div className="avatar">GT</div>
            <div>
              <strong>Guilherme Tuchanski</strong>
              <span>Ambiente local</span>
            </div>
            <span className="online-indicator" title="Aplicação local" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-btn mobile-menu"
              onClick={() => setMobile(!mobile)}
              aria-label="Abrir navegação"
            >
              <Menu size={21} />
            </button>
            <span>Poultry Master</span>
            <ChevronRight size={14} />
            <strong>{nav.find((n) => n.id === page)?.label}</strong>
          </div>
          <div className="topbar-actions">
            <div className="local-status">
              <span />
              {activeJob ? "Processando sequência" : "Ambiente local"}
            </div>
            <button
              className="icon-btn help-button"
              aria-label="Como usar a plataforma"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={19} />
            </button>
            <div className="avatar top-avatar">GT</div>
          </div>
        </header>
        <div className="workspace-bar">
          <div>
            <span className="workspace-dot" />
            <strong>GRANJA EXPERIMENTAL</strong>
            <span className="workspace-separator">/</span>
            <span>Análise sequencial</span>
          </div>
          <label>
            <span>EXECUÇÃO</span>
            <select
              aria-label="Selecionar execução"
              value={selectedId}
              onChange={(e) => select(e.target.value)}
            >
              {analyses.data.length ? (
                analyses.data.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              ) : (
                <option value="">Nenhuma análise</option>
              )}
            </select>
          </label>
        </div>
        {activeJob && page !== "new" && (
          <button className="running-banner" onClick={() => navigate("new")}>
            <LoaderCircle size={16} className="spin" />
            <span>{activeJob.name} em processamento</span>
            <strong>Ver andamento</strong>
          </button>
        )}
        <main id="main-content" className={`main-content page-${page}`}>
          {content()}
        </main>
        <footer className="site-footer">
          <span>
            POULTRY MASTER <strong> / </strong> AGRICULTURA DE PRECISÃO
          </span>
          <span>Detecção. Observação. Verificação humana.</span>
        </footer>
      </div>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      {help && (
        <div className="modal-backdrop" onClick={() => setHelp(false)}>
          <section
            ref={helpRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setHelp(false);
            }}
          >
            <div className="panel-header">
              <h2 id="help-title">Do galpão à revisão</h2>
              <button
                className="icon-btn"
                aria-label="Fechar ajuda"
                onClick={() => setHelp(false)}
              >
                <X size={19} />
              </button>
            </div>
            <div className="modal-content">
              <ol className="help-steps">
                <li>
                  Selecione uma execução no topo ou inicie uma nova análise.
                </li>
                <li>
                  Abra o visualizador e navegue pela sequência de capturas.
                </li>
                <li>
                  Use o filtro Candidatos e selecione uma caixa para ver seu
                  recorte.
                </li>
                <li>
                  Na central de ocorrências, registre a verificação humana.
                </li>
                <li>Exporte as métricas e os arquivos na página Relatórios.</li>
              </ol>
              <div className="review-banner">
                <TriangleAlert size={20} />
                <p>
                  Imobilidade aparente não é diagnóstico de saúde. Os resultados
                  exibidos vêm do pipeline real.
                </p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
