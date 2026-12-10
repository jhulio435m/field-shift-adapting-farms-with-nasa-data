import { Sprout, Map as MapIcon, Box, Smartphone, Play, Loader2, Scale, LogOut, UserRound } from 'lucide-react';
import { tr } from '../i18n';
import { LANGUAGES } from '../localization';
import type { FarmerProfile, Language } from '../types';
export function WorkspaceSidebar({language, setLanguage, workspaceView, setWorkspaceView, onStartDemo, demoLoading = false, profile, onLogout, onOpenAccount}: {language: Language; setLanguage: (language: Language) => void; workspaceView: string; setWorkspaceView: (view: string) => void; onStartDemo?: () => void; demoLoading?: boolean; profile?: FarmerProfile | null; onLogout?: () => void; onOpenAccount?: () => void}) { return (
      <aside id="appSidebar" className="z-40 flex shrink-0 flex-col border-b border-border bg-surface-3 lg:fixed lg:inset-y-0 lg:left-0 lg:w-[228px] lg:border-b-0 lg:border-r">
        <div className="flex h-[62px] items-center gap-3 border-b border-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-fg"><Sprout className="h-5 w-5" /></div>
          <div><div className="font-bold tracking-tight text-fg">YACHA</div><div className="text-[10px] uppercase tracking-[.18em] text-muted">{tr(language,'Inteligencia agrícola','Agro intelligence')}</div></div>
          <label className="ml-auto min-w-0 max-w-[118px] text-xs">
            <span className="sr-only">{tr(language, 'Idioma', 'Language')}</span>
            <select aria-label={tr(language, 'Idioma', 'Language')} value={language} onChange={event => setLanguage(event.target.value as Language)} className="h-9 w-full min-w-0 rounded-md border border-border bg-surface px-1.5 text-xs text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              {LANGUAGES.map(item => <option key={item.code} value={item.code} lang={item.code}>{item.name}</option>)}
            </select>
          </label>
          {profile && onOpenAccount && <button type="button" onClick={onOpenAccount} aria-label={tr(language, 'Mi cuenta', 'My account')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg lg:hidden"><UserRound className="h-4 w-4" /></button>}
        </div>
        {language !== 'en' && language !== 'es' && <details className="px-4 pt-2 text-[11px] leading-relaxed text-muted">
          <summary className="cursor-pointer">{tr(language, 'Acerca de las traducciones', 'About translations')}</summary>
          <p className="py-1">{tr(language, 'Traducciones automáticas. Los términos agrícolas necesitan revisión local.', 'Machine-assisted translations. Agricultural terms need local review.')}</p>
          {language === 'qu' && <p lang="es">Quechua sureño (Cusco-Collao) en revisión. El chat libre y la voz aún no están disponibles. Puedes usar Español para conversar.</p>}
        </details>}
        <div className="hidden px-4 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[.18em] text-muted lg:block">{tr(language, 'Espacio de trabajo', 'Workspace')}</div>
        <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:px-3" aria-label={tr(language, 'Navegación principal', 'Main navigation')}>
          {([
            ['field', MapIcon, 'Mapa', 'Map'], ['fit', Scale, 'Comparar rotaciones', 'Compare rotations'], ['twin', Box, 'Visor 3D', '3D Viewer'], ['kusi', Smartphone, 'Simulador YachaBot', 'YachaBot simulator'],
          ] as const).map(([key, Icon, es, en]) => <button key={key} id={key === 'twin' ? 'tour-twin-btn' : undefined} data-tour={key === 'twin' ? 'twin' : undefined} type="button" onClick={() => setWorkspaceView(key)} aria-current={workspaceView === key ? 'page' : undefined} className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition lg:w-full ${workspaceView === key ? 'bg-primary/12 text-accent ring-1 ring-inset ring-primary/20' : 'text-muted hover:bg-surface-3 hover:text-fg'}`}><Icon className="h-4 w-4"/><span>{tr(language, es, en)}</span></button>)}
          {onStartDemo && <button type="button" onClick={onStartDemo} disabled={demoLoading} aria-label={tr(language,'Ver demo','Watch demo')} className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-fg disabled:opacity-60 lg:hidden">{demoLoading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Play className="h-4 w-4"/>}{tr(language,'Ver demo','Watch demo')}</button>}
        </nav>
        {onStartDemo && (
          <div className="hidden px-3 pt-3 lg:block">
            <button type="button" onClick={onStartDemo} disabled={demoLoading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-xs font-semibold text-primary-fg transition hover:bg-primary-hover disabled:opacity-60">
              {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              <span>{tr(language, 'Ver demo', 'Watch demo')}</span>
            </button>
          </div>
        )}
        {profile && onLogout && (
          <div className="mt-auto hidden items-center gap-2 border-t border-border p-3 lg:flex">
            <button type="button" onClick={onOpenAccount} title={tr(language, 'Mi cuenta', 'My account')} className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 text-left transition hover:bg-surface-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-fg" aria-hidden="true">{profile.name.trim().charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-fg">{profile.name}</span>
                {profile.email && <span className="block truncate text-[11px] text-muted">{profile.email}</span>}
              </span>
            </button>
            <button type="button" onClick={onLogout} title={tr(language, 'Cerrar sesión', 'Sign out')} aria-label={tr(language, 'Cerrar sesión', 'Sign out')} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-fg"><LogOut className="h-4 w-4" /></button>
          </div>
        )}
      </aside>
); }
