import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Bird, Eye, EyeOff, LoaderCircle, LogIn, Save } from "lucide-react";
import { api } from "./api";
import { ErrorBox, Loading, Panel } from "./components";
import type { User } from "./types";

interface Session {
  user: User | null;
  setupRequired: boolean;
}
export function AuthGate({
  children,
}: {
  children: (user: User, signOut: () => Promise<void>) => ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const requestVersion = useRef(0);
  const refresh = useCallback(() => {
    const version = ++requestVersion.current;
    setError("");
    api<Session>("/auth/session")
      .then((value) => {
        if (version === requestVersion.current) setSession(value);
      })
      .catch((e) => {
        if (version === requestVersion.current) setError(e.message);
      });
  }, []);
  useEffect(() => {
    refresh();
    const unauthorized = () => {
      requestVersion.current++;
      setSession({ user: null, setupRequired: false });
      setExpired(true);
    };
    const onFocus = () => refresh();
    window.addEventListener("poultry:unauthorized", unauthorized);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("poultry:unauthorized", unauthorized);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);
  async function signOut() {
    await api("/auth/logout", { method: "POST" });
    requestVersion.current++;
    setExpired(false);
    setSession({ user: null, setupRequired: false });
  }
  if (!session)
    return (
      <div className="auth-shell">
        <div className="auth-card">
          {error ? (
            <ErrorBox message={error} retry={refresh} />
          ) : (
            <Loading text="Verificando acesso…" />
          )}
        </div>
      </div>
    );
  if (!session.user)
    return (
      <Login
        setup={session.setupRequired}
        expired={expired}
        onSuccess={(user) => {
          requestVersion.current++;
          setSession({ user, setupRequired: false });
          setExpired(false);
        }}
      />
    );
  return children(session.user, signOut);
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  newPassword = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  newPassword?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field" htmlFor={id}>
      {label}
      <div className="password-input">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={newPassword ? 12 : 1}
          maxLength={128}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  );
}

function Login({
  setup,
  expired,
  onSuccess,
}: {
  setup: boolean;
  expired: boolean;
  onSuccess: (user: User) => void;
}) {
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [recovering, setRecovering] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (setup && password !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ user: User }>(
        setup ? "/auth/setup" : "/auth/login",
        { method: "POST", body: JSON.stringify({ name, email, password }) },
      );
      setPassword("");
      setConfirmation("");
      onSuccess(result.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (recovering && !setup)
    return (
      <RecoverAccess
        onBack={() => setRecovering(false)}
        onSuccess={onSuccess}
      />
    );
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="auth-brand">
          <div className="brand-icon">
            <Bird size={29} />
          </div>
          <strong>POULTRY MASTER</strong>
        </div>
        <h1 id="login-title">
          {setup ? "Criar conta do administrador" : "Entrar"}
        </h1>
        <p className="auth-description">
          {setup
            ? "Cadastre seu nome, e-mail e senha para acessar o sistema."
            : "Informe seu e-mail e senha para acessar o monitoramento."}
        </p>
        {expired && (
          <p className="auth-session-notice" role="status">
            Sua sessão terminou. Entre novamente para continuar.
          </p>
        )}
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            {setup && (
              <label className="field" htmlFor="setup-name">
                Nome
                <input
                  id="setup-name"
                  autoComplete="name"
                  autoFocus
                  minLength={2}
                  maxLength={100}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <label className="field" htmlFor="login-email">
              E-mail
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                autoFocus={!setup}
                maxLength={254}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <PasswordField
              id="login-password"
              label="Senha"
              value={password}
              onChange={setPassword}
              autoComplete={setup ? "new-password" : "current-password"}
              newPassword={setup}
            />
            {setup && (
              <>
                <PasswordField
                  id="setup-confirmation"
                  label="Confirmar senha"
                  value={confirmation}
                  onChange={setConfirmation}
                  autoComplete="new-password"
                  newPassword
                />
                <p className="password-hint">
                  Use pelo menos 12 caracteres. Você pode usar uma frase como
                  senha.
                </p>
              </>
            )}
            {error && <ErrorBox message={error} />}
            <button className="button primary full-width" type="submit">
              {busy ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <LogIn size={18} />
              )}{" "}
              {busy ? "Aguarde…" : setup ? "Criar conta e entrar" : "Entrar"}
            </button>
          </fieldset>
        </form>
        {!setup && (
          <button
            type="button"
            className="text-button auth-recovery-link"
            disabled={busy}
            onClick={() => setRecovering(true)}
          >
            Esqueci meu acesso
          </button>
        )}
      </section>
    </main>
  );
}

function RecoverAccess({
  onBack,
  onSuccess,
}: {
  onBack: () => void;
  onSuccess: (user: User) => void;
}) {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ user: User }>("/auth/recover", {
        method: "POST",
        body: JSON.stringify({ code: code.trim(), newPassword: password }),
      });
      setCode("");
      setPassword("");
      setConfirmation("");
      onSuccess(result.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="recovery-title">
        <div className="auth-brand">
          <div className="brand-icon">
            <Bird size={29} />
          </div>
          <strong>POULTRY MASTER</strong>
        </div>
        <h1 id="recovery-title">Recuperar acesso</h1>
        <p className="auth-description">
          Escolha uma nova senha usando um código gerado neste computador. Suas
          análises e verificações serão preservadas.
        </p>
        <div className="auth-recovery-help">
          <p>
            Na pasta do projeto, abra <strong>Recuperar acesso.command</strong>{" "}
            para ver seu e-mail cadastrado e gerar o código.
          </p>
          <details>
            <summary>Recuperar pelo terminal</summary>
            <p>Na pasta do projeto, execute:</p>
            <code>npm run auth:recover</code>
            <p>
              Se o banco estiver em outra pasta, use o mesmo POULTRY_WEB_DATA do
              servidor.
            </p>
          </details>
          <p>
            O código vale por 15 minutos e para um único uso. Não é necessário
            lembrar o e-mail ou a senha anterior.
          </p>
        </div>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <label className="field" htmlFor="recovery-code">
              Código de recuperação
              <input
                id="recovery-code"
                autoComplete="one-time-code"
                autoFocus
                autoCapitalize="none"
                spellCheck={false}
                required
                minLength={32}
                maxLength={64}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <PasswordField
              id="recovery-password"
              label="Nova senha"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              newPassword
            />
            <PasswordField
              id="recovery-confirmation"
              label="Confirmar nova senha"
              value={confirmation}
              onChange={setConfirmation}
              autoComplete="new-password"
              newPassword
            />
            <p className="password-hint">
              Use pelo menos 12 caracteres. Os acessos anteriores serão
              encerrados ao redefinir a senha.
            </p>
            {error && <ErrorBox message={error} />}
            <button className="button primary full-width" type="submit">
              {busy ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <LogIn size={18} />
              )}
              {busy ? "Redefinindo…" : "Redefinir senha e entrar"}
            </button>
            <button
              className="text-button auth-recovery-link"
              type="button"
              onClick={onBack}
            >
              Voltar para o login
            </button>
          </fieldset>
        </form>
      </section>
    </main>
  );
}

export function AccountSettings({
  user,
  notify,
}: {
  user: User;
  notify: (message: string, error?: boolean) => void;
}) {
  const [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: current,
          newPassword: password,
        }),
      });
      setCurrent("");
      setPassword("");
      setConfirmation("");
      notify("Senha alterada. As outras sessões foram encerradas.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Minha conta" subtitle={`${user.name} · ${user.email}`}>
      <form className="settings-content account-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <PasswordField
            id="account-current"
            label="Senha atual"
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
          <PasswordField
            id="account-password"
            label="Nova senha"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            newPassword
          />
          <PasswordField
            id="account-confirmation"
            label="Confirmar nova senha"
            value={confirmation}
            onChange={setConfirmation}
            autoComplete="new-password"
            newPassword
          />
          <p className="password-hint">
            Use pelo menos 12 caracteres. Ao salvar, os outros acessos à sua
            conta serão encerrados.
          </p>
          {error && <ErrorBox message={error} />}
          <button className="button primary" type="submit">
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Save size={17} />
            )}{" "}
            {busy ? "Salvando…" : "Alterar senha"}
          </button>
        </fieldset>
      </form>
    </Panel>
  );
}
