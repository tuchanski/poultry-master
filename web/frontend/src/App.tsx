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
  LogOut,
  Menu,
  X,
  CircleHelp,
  Info,
  LoaderCircle,
} from "lucide-react";
import { api, useApi, date, analysisLabel } from "./api";
import type { Analysis, Detail, Occurrence, Page, Job, User } from "./types";
import { AuthGate } from "./Auth";
import { Empty, ErrorBox, Loading, Toast, Panel } from "./components";
import Dashboard from "./Dashboard";
import Viewer from "./Viewer";
import NewAnalysis from "./NewAnalysis";
import About from "./About";
import { useModal } from "./useModal";
import {
  History,
  Occurrences,
  Reports,
  SettingsPage,
  PageHeading,
} from "./ReviewPages";

const nav: { id: Page; label: string; icon: typeof Bird }[] = [
  { id: "overview", label: "Início", icon: LayoutDashboard },
  { id: "new", label: "Nova análise", icon: Plus },
  { id: "viewer", label: "Fotos", icon: ScanLine },
  { id: "history", label: "Histórico", icon: HistoryIcon },
  { id: "occurrences", label: "Alertas", icon: TriangleAlert },
  { id: "reports", label: "Relatórios", icon: ChartNoAxesCombined },
  { id: "about", label: "Sobre", icon: Info },
  { id: "settings", label: "Configurações", icon: SettingsIcon },
];
function initialPage(): Page {
  const hash = window.location.hash.slice(1);
  return nav.some((n) => n.id === hash) ? (hash as Page) : "overview";
}

export default function App() {
  return (
    <AuthGate>
      {(user, signOut) => (
        <Workspace key={user.id} user={user} onSignOut={signOut} />
      )}
    </AuthGate>
  );
}

function Workspace({
  user,
  onSignOut,
}: {
  user: User;
  onSignOut: () => Promise<void>;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const initials = user.name
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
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
    if (id) localStorage.setItem("poultry-analysis", id);
    else localStorage.removeItem("poultry-analysis");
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
    if (page === "about") return <About navigate={navigate} />;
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
          user={user}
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
          onDeleted={(ids) => {
            if (ids.includes(selectedId))
              select(analyses.data.find((a) => !ids.includes(a.id))?.id || "");
            analyses.refresh();
            events.refresh();
            refreshJobs();
          }}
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
            title="Nenhuma análise disponível"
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
      return <Loading text="Carregando imagens e registros das fotos…" />;
    if (details.error)
      return <ErrorBox message={details.error} retry={details.refresh} />;
    if (!analysis) return <Loading />;
    if (page === "viewer")
      return (
        <>
          <PageHeading
            title="Fotos da análise"
            description={`${current?.source || analysis.name} · ${analysis.frames.length} capturas · ${date(analysis.frames[0].timestamp, true)}`}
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
          <div className="review-banner neutral">
            <TriangleAlert size={20} />
            <p>
              Selecione uma marcação para ver o recorte. Pouca movimentação nas
              fotos pede uma verificação no galpão; não confirma mortalidade.
            </p>
            <button
              className="text-button"
              onClick={() => navigate("occurrences")}
            >
              Ver alertas
            </button>
          </div>
        </>
      );
    if (events.loading) return <Loading text="Carregando alertas…" />;
    if (events.error)
      return <ErrorBox message={events.error} retry={events.refresh} />;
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
          aria-label="Poultry Master — Início"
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
        <nav aria-label="Navegação principal">
          {nav
            .filter(
              (item) => !["settings", "reports", "about"].includes(item.id),
            )
            .map((item) => (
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
          <details
            className="nav-more"
            key={
              page === "reports" || page === "about" ? "secondary" : "primary"
            }
            open={page === "reports" || page === "about"}
          >
            <summary>Mais opções</summary>
            {nav
              .filter((item) => ["reports", "about"].includes(item.id))
              .map((item) => (
                <button
                  className={`nav-item ${page === item.id ? "selected" : ""}`}
                  aria-current={page === item.id ? "page" : undefined}
                  key={item.id}
                  onClick={() => navigate(item.id)}
                >
                  <item.icon size={19} />
                  <span>{item.label}</span>
                </button>
              ))}
          </details>
        </nav>
        <div className="sidebar-bottom">
          <button
            className={`nav-item ${page === "settings" ? "selected" : ""}`}
            onClick={() => navigate("settings")}
          >
            <SettingsIcon size={19} />
            <span>Configurações</span>
          </button>
          <button
            className="nav-item"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              try {
                await onSignOut();
              } catch (error) {
                notify((error as Error).message, true);
              } finally {
                setSigningOut(false);
              }
            }}
          >
            <LogOut size={19} />
            <span>{signingOut ? "Saindo…" : "Sair"}</span>
          </button>
          <div className="operator">
            <div className="avatar">{initials}</div>
            <div>
              <strong title={user.name}>{user.name}</strong>
              <span>Administrador</span>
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
            <button
              className="icon-btn help-button"
              aria-label="Como usar a plataforma"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={19} />
            </button>
            <div className="avatar top-avatar" title={user.name}>
              {initials}
            </div>
          </div>
        </header>
        {!["new", "settings", "about", "history", "reports"].includes(page) && (
          <div className="workspace-bar workspace-simple">
            <label>
              <span>Análise selecionada</span>
              <select
                aria-label="Selecionar análise"
                value={selectedId}
                onChange={(e) => select(e.target.value)}
              >
                {analyses.data.length ? (
                  analyses.data.map((a) => (
                    <option key={a.id} value={a.id}>
                      {analysisLabel(a.name)} · {date(a.createdAt)}
                    </option>
                  ))
                ) : (
                  <option value="">Nenhuma análise</option>
                )}
              </select>
            </label>
          </div>
        )}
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
            POULTRY MASTER <strong> / </strong> MONITORAMENTO AVÍCOLA
          </span>
          <span>Acesso restrito à administração da granja.</span>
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
              <h2 id="help-title">Como usar o sistema</h2>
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
                  Use o filtro Aves a verificar e selecione uma caixa para ver
                  seu recorte.
                </li>
                <li>
                  Na central de ocorrências, registre a verificação humana.
                </li>
                <li>Em Mais opções → Relatórios, exporte os resultados.</li>
              </ol>
              <div className="review-banner">
                <TriangleAlert size={20} />
                <p>
                  Pouca movimentação nas fotos pede atenção, mas não confirma
                  doença ou morte. Confira a situação no galpão.
                </p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
