import { useEffect, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Loader2, MailCheck, Sprout } from 'lucide-react';
import { Link } from 'react-router';
import { fetchAuthProviders, loginAccount, registerAccount, requestPasswordReset, resetPassword } from '../api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { tr } from '../i18n';
import { LANGUAGES } from '../localization';
import type { Language } from '../types';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="currentColor">
      <path d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a5.94 5.94 0 0 1 0-11.88c1.84 0 3.07.78 3.78 1.45l2.57-2.48C16.7 3.73 14.56 2.8 12 2.8a9.2 9.2 0 1 0 0 18.4c5.31 0 8.83-3.73 8.83-8.99 0-.6-.07-1.06-.15-1.51Z" />
    </svg>
  );
}

export function PrivacyLink({ language }: { language: Language }) {
  return (
    <a href="/privacidad" target="_blank" rel="noopener" className="font-semibold text-accent underline-offset-2 hover:underline">
      {tr(language, 'política de privacidad', 'privacy policy')}
    </a>
  );
}

/** Takes `?reset=<token>` or `?auth_error=` out of the URL so they are not left in history or shared links. */
function takeQueryParam(name: string): string | null {
  const params = new URLSearchParams(window.location.search);
  const value = params.get(name);
  if (value === null) return null;
  params.delete(name);
  const query = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''));
  return value;
}

/** Mandatory sign-in (specs 002/003): email + password, Google, password recovery. */
export function AuthScreen({
  language,
  setLanguage,
  onAuthenticated,
  initialMode = 'login',
}: {
  language: Language;
  setLanguage: (language: Language) => void;
  onAuthenticated: () => void | Promise<void>;
  initialMode?: 'login' | 'register';
}) {
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    void fetchAuthProviders().then((p) => setGoogle(p.google));
    if (takeQueryParam('auth_error') !== null) {
      setError(tr(language, 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.', 'Google sign-in failed. Please try again.'));
    }
    const token = takeQueryParam('reset');
    if (token) {
      setResetToken(token);
      setMode('reset');
    }
    // Only on mount: URL parameters are read once.
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') {
        await registerAccount({ name, email, password, accept_privacy: acceptPrivacy }, language);
        await onAuthenticated();
      } else if (mode === 'login') {
        await loginAccount({ email, password }, language);
        await onAuthenticated();
      } else if (mode === 'forgot') {
        await requestPasswordReset(email, language);
        setResetSent(true);
      } else if (resetToken) {
        await resetPassword(resetToken, password, language);
        await onAuthenticated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setResetSent(false);
    setPassword('');
  }

  const tabClass = (active: boolean) =>
    `flex-1 rounded-md px-3 py-2 text-xs font-semibold transition ${active ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg'}`;

  const saved = tr(language, 'Tus parcelas y análisis quedan guardados en tu cuenta.', 'Your fields and analyses are saved to your account.');
  const heading = {
    login: [tr(language, 'Inicia sesión', 'Sign in'), saved],
    register: [tr(language, 'Crea tu cuenta', 'Create your account'), saved],
    forgot: [tr(language, 'Recupera tu acceso', 'Recover your access'), tr(language, 'Te enviaremos un enlace para crear una nueva contraseña.', 'We will email you a link to choose a new password.')],
    reset: [tr(language, 'Nueva contraseña', 'New password'), tr(language, 'Al guardarla se cerrarán tus sesiones en otros dispositivos.', 'Saving it signs you out on your other devices.')],
  }[mode];

  const submitLabel = {
    login: tr(language, 'Entrar', 'Sign in'),
    register: tr(language, 'Crear cuenta', 'Create account'),
    forgot: tr(language, 'Enviar enlace', 'Send link'),
    reset: tr(language, 'Guardar y entrar', 'Save and sign in'),
  }[mode];

  const newPassword = mode === 'register' || mode === 'reset';

  return (
    <div className="flex h-dvh items-start justify-center overflow-y-auto bg-bg px-4 py-10 sm:items-center">
      <motion.div
        initial={{ opacity: 0, y: reduce ? 0 : 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : 0.25 }}
        className="w-full max-w-sm space-y-6"
      >
        <div className="flex items-center gap-3">
          <Link to="/" aria-label={tr(language, 'Ir al inicio', 'Go to home page')} className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-fg">
            <Sprout className="h-5 w-5" />
          </Link>
          <div>
            <div className="font-bold tracking-tight text-fg">YACHA</div>
            <div className="text-[10px] uppercase tracking-[.18em] text-muted">
              {tr(language, 'Inteligencia agrícola con datos NASA', 'Agro intelligence with NASA data')}
            </div>
          </div>
          <select
            aria-label={tr(language, 'Idioma', 'Language')}
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
            className="ml-auto h-9 rounded-md border border-border bg-surface px-1.5 text-xs text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            {LANGUAGES.map((item) => (
              <option key={item.code} value={item.code} lang={item.code}>{item.name}</option>
            ))}
          </select>
        </div>

        <div className="space-y-5 rounded-xl border border-border bg-surface p-6">
          <div>
            {(mode === 'forgot' || mode === 'reset') && (
              <button type="button" onClick={() => switchMode('login')} className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-fg">
                <ArrowLeft className="h-3.5 w-3.5" />
                {tr(language, 'Volver a iniciar sesión', 'Back to sign in')}
              </button>
            )}
            <h1 className="text-lg font-bold text-fg">{heading[0]}</h1>
            <p className="mt-1 text-xs text-muted">{heading[1]}</p>
          </div>

          {(mode === 'login' || mode === 'register') && (
            <div role="tablist" className="flex gap-1 rounded-lg bg-surface-2 p-1">
              <button type="button" role="tab" aria-selected={mode === 'login'} className={tabClass(mode === 'login')} onClick={() => switchMode('login')}>
                {tr(language, 'Iniciar sesión', 'Sign in')}
              </button>
              <button type="button" role="tab" aria-selected={mode === 'register'} className={tabClass(mode === 'register')} onClick={() => switchMode('register')}>
                {tr(language, 'Crear cuenta', 'Create account')}
              </button>
            </div>
          )}

          {google && (mode === 'login' || mode === 'register') && (
            <>
              <div className="space-y-2">
                <Button variant="outline" className="w-full" type="button" onClick={() => window.location.assign('/v1/auth/google/start')}>
                  <GoogleMark />
                  <span>{tr(language, 'Continuar con Google', 'Continue with Google')}</span>
                </Button>
                <p className="text-center text-[11px] text-subtle">
                  {tr(language, 'Al continuar con Google aceptas la', 'By continuing with Google you accept the')} <PrivacyLink language={language} />.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-subtle">
                <span className="h-px flex-1 bg-border" />
                {tr(language, 'o con email', 'or with email')}
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          {mode === 'forgot' && resetSent ? (
            <div role="status" className="space-y-2 rounded-lg border border-border bg-surface-2 p-4 text-sm text-fg-2">
              <MailCheck className="h-5 w-5 text-accent" />
              <p>
                {tr(
                  language,
                  `Si ${email} tiene una cuenta, recibirás un enlace en unos minutos. Vale 30 minutos. Revisa también la carpeta de spam.`,
                  `If ${email} has an account, you will get a link in a few minutes. It is valid for 30 minutes. Check your spam folder too.`,
                )}
              </p>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(event) => void submit(event)}>
              {mode === 'register' && (
                <div>
                  <Label htmlFor="auth-name">{tr(language, 'Nombre', 'Name')}</Label>
                  <Input id="auth-name" autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              {mode !== 'reset' && (
                <div>
                  <Label htmlFor="auth-email">Email</Label>
                  <Input id="auth-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              )}
              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-baseline justify-between">
                    <Label htmlFor="auth-password">{mode === 'reset' ? tr(language, 'Nueva contraseña', 'New password') : tr(language, 'Contraseña', 'Password')}</Label>
                    {mode === 'login' && (
                      <button type="button" onClick={() => switchMode('forgot')} className="text-[11px] font-semibold text-muted hover:text-fg">
                        {tr(language, '¿Olvidaste tu contraseña?', 'Forgot your password?')}
                      </button>
                    )}
                  </div>
                  <Input
                    id="auth-password"
                    type="password"
                    autoComplete={newPassword ? 'new-password' : 'current-password'}
                    required
                    minLength={newPassword ? 8 : 1}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  {newPassword && <p className="mt-1 text-[11px] text-muted">{tr(language, 'Mínimo 8 caracteres.', 'At least 8 characters.')}</p>}
                </div>
              )}

              {mode === 'register' && (
                <label className="flex items-start gap-2 text-xs text-fg-2">
                  <input type="checkbox" required checked={acceptPrivacy} onChange={(e) => setAcceptPrivacy(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span>
                    {tr(language, 'Acepto la', 'I accept the')} <PrivacyLink language={language} />{' '}
                    {tr(language, 'y el tratamiento de mis datos para usar YACHA.', 'and the processing of my data to use YACHA.')}
                  </span>
                </label>
              )}

              {error && (
                <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
              )}

              <Button type="submit" className="w-full" disabled={busy || (mode === 'reset' && !resetToken)}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitLabel}
              </Button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-subtle">
          {tr(language, 'Datos climáticos: NASA POWER y GIBS.', 'Climate data: NASA POWER and GIBS.')} · <PrivacyLink language={language} />
        </p>
      </motion.div>
    </div>
  );
}
