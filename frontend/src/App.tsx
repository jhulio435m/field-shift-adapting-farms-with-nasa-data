import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { Toaster } from './components/ui/toaster';
import { DemoRegionPicker } from './components/DemoRegionPicker';
import { DemoTour } from './workspace/DemoTour';
import { AnalysisWorkspace } from './workspace/AnalysisWorkspace';
import { DigitalTwinWorkspace } from './workspace/DigitalTwinWorkspace';
import { WorkspaceTools } from './workspace/WorkspaceTools';
import { WorkspaceMap } from './workspace/WorkspaceMap';
import { WorkspaceSidebar } from './workspace/WorkspaceSidebar';
import { AuthScreen } from './workspace/AuthScreen';
import { AccountDialog } from './workspace/AccountDialog';
import { PrivacyPage } from './workspace/PrivacyPage';
import { Landing } from './workspace/Landing';

import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Button } from './components/ui/button';

import { tr } from './i18n';

import { useWorkspace } from './workspace/useWorkspace';
export default function App() {
 const workspace = useWorkspace();
 const { analysisError, demoLoading, demoTourKey, demoPickerOpen, setDemoPickerOpen, lastData, parcelStatus, startDemo, bootstrapSession, checkingSession, focusedParcelId, formattedSnapshotDate, isContingencySnapshot, language, profile, rainDeltaPct, runAnalysis, sessionError, setWorkspaceView, tempDeltaC, workspaceView } = workspace;
  const reduce = useReducedMotion();
  const shift = reduce ? 0 : 12;
  const toastedAnalysis = useRef<unknown>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [accountOpen, setAccountOpen] = useState(false);
  // A password-reset link must reach the reset form even if this browser is already signed in.
  // So must a failed Google sign-in (back to /entrar?auth_error=…).
  const [resetPending, setResetPending] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('reset') || params.has('auth_error');
  });

  useEffect(() => {
    if (!lastData || toastedAnalysis.current === lastData) return;
    toastedAnalysis.current = lastData;
    const years = lastData.diagnosis.historical_correlation?.years_analyzed;
    if (isContingencySnapshot) return;
    toast.success(
      years
        ? tr(language, `Datos NASA POWER cargados · ${years} años`, `NASA POWER data loaded · ${years} years`)
        : tr(language, 'Datos NASA POWER cargados', 'NASA POWER data loaded'),
    );
  }, [lastData, isContingencySnapshot, language]);

  useEffect(() => {
    if (!isContingencySnapshot) return;
    toast.warning(
      tr(language, 'Modo contingencia: captura histórica verificada', 'Contingency mode: verified historical snapshot'),
      { id: 'contingency' },
    );
  }, [isContingencySnapshot, language]);

  useEffect(() => {
    if (analysisError) toast.error(analysisError, { id: 'analysis-error' });
  }, [analysisError]);

  useEffect(() => {
    if (/^(Guardado|Saved|Actualizado|Updated):/.test(parcelStatus)) toast.success(parcelStatus);
  }, [parcelStatus]);

  if (location.pathname === '/privacidad') return <PrivacyPage language={language} />;

  const authRoute = location.pathname === '/entrar' || location.pathname === '/registro';
  const signedOut = !checkingSession && !profile && !sessionError;

  if (resetPending || (signedOut && authRoute)) {
    return (
      <>
        <Toaster />
        <AuthScreen
          language={language}
          setLanguage={workspace.setLanguage}
          initialMode={location.pathname === '/registro' ? 'register' : 'login'}
          onAuthenticated={async () => {
            setResetPending(false);
            await bootstrapSession();
            navigate('/', { replace: true });
          }}
        />
      </>
    );
  }

  if (signedOut) {
    return location.pathname === '/' ? <Landing language={language} setLanguage={workspace.setLanguage} /> : <Navigate to="/" replace />;
  }

  // Signed-in visitors never see the sign-in routes.
  if (profile && authRoute) return <Navigate to="/" replace />;

  if (checkingSession && !profile) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg" role="status" aria-label={tr(language, 'Cargando', 'Loading')}>
        <RefreshCw className="h-6 w-6 animate-spin text-accent" />
      </div>
    );
  }

  return (
    <div className="workspace-shell">
      <Toaster />
      <DemoTour runKey={demoTourKey} language={language} ready={Boolean(lastData) && workspaceView !== 'twin'} goTwin={() => setWorkspaceView('twin')} />
      <WorkspaceSidebar language={language} setLanguage={workspace.setLanguage} workspaceView={workspaceView} setWorkspaceView={setWorkspaceView} onStartDemo={() => setDemoPickerOpen(true)} demoLoading={demoLoading} profile={profile} onLogout={() => void workspace.handleLogout()} onOpenAccount={() => setAccountOpen(true)} />
      {profile && (
        <AccountDialog
          open={accountOpen}
          onOpenChange={setAccountOpen}
          profile={profile}
          language={language}
          onProfileChange={workspace.patchProfile}
          onLogout={() => {
            setAccountOpen(false);
            void workspace.handleLogout();
          }}
          onDeleted={workspace.clearSession}
        />
      )}
      <DemoRegionPicker language={language} open={demoPickerOpen} onOpenChange={setDemoPickerOpen} onPick={(region) => void startDemo(region)} loading={demoLoading} />
      <div className="workspace-main">


      <main className="workspace-canvas">
        {checkingSession && !profile && (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-6 text-center space-y-2">
            <RefreshCw className="mx-auto h-6 w-6 animate-spin text-accent" />
            <p className="text-sm font-bold text-fg">
              {tr(language, 'Preparando tu mapa y gemelo digital...', 'Preparing your map and digital twin...')}
            </p>
            <p className="text-xs text-muted">
              {tr(
                language,
                'Verificando tu sesión.',
                'Checking your session.',
              )}
            </p>
          </div>
        )}

        {!checkingSession && !profile && sessionError && (
          <div
            role="alert"
            className="mx-auto max-w-lg rounded-xl border border-danger/30 bg-danger-soft p-6 text-center space-y-3"
          >
            <AlertTriangle className="mx-auto h-6 w-6 text-danger" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-danger">
                {tr(language, 'No se pudo conectar con el servidor', 'Could not reach the server')}
              </p>
              <p className="text-xs text-danger">{sessionError}</p>
            </div>
            <Button type="button" size="sm" onClick={() => void bootstrapSession()}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{tr(language, 'Reintentar', 'Retry')}</span>
            </Button>
          </div>
        )}

        {profile && (
          <>
            {/* Verified Contingency Snapshot Notice if external NASA POWER failed */}
            {isContingencySnapshot && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-xs text-warn sm:text-sm"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                  <span>
                    <strong>{tr(language, 'Modo Contingencia:', 'Contingency Mode:')}</strong>{' '}
                    {tr(
                      language,
                      `El endpoint en vivo de NASA POWER no respondió temporalmente; se muestra una captura histórica verificada guardada${formattedSnapshotDate ? ` (${formattedSnapshotDate})` : ''}.`,
                      `Live NASA POWER endpoint timed out; displaying a verified historical capture saved${formattedSnapshotDate ? ` (${formattedSnapshotDate})` : ''}.`,
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void runAnalysis(focusedParcelId, rainDeltaPct, tempDeltaC, language, true)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-warn/30 bg-surface px-2.5 py-1 text-xs font-semibold text-warn hover:bg-warn-soft cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{tr(language, 'Reintentar NASA en vivo', 'Retry live NASA')}</span>
                </button>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={workspaceView === 'twin' ? 'twin' : workspaceView === 'fit' || workspaceView === 'whatif' ? 'analysis' : 'field'}
                className="relative flex h-full min-h-0"
                initial={{ opacity: 0, y: shift }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -shift }}
                transition={{ duration: reduce ? 0 : 0.22 }}
              >
{workspaceView === 'twin' ? <DigitalTwinWorkspace workspace={workspace} /> : workspaceView === 'fit' || workspaceView === 'whatif' ? <AnalysisWorkspace workspace={workspace} /> : <>
              <section id="workspaceCenter" className="min-w-0 flex-1">
                <div className="h-full min-h-0">
<WorkspaceMap workspace={workspace} />

                </div>
              </section>

<WorkspaceTools workspace={workspace} />
</>}
              </motion.div>
            </AnimatePresence>
          </>
        )}
      </main>
      </div>
    </div>
  );
}
