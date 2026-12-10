import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Download, Loader2, LogOut, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { changePassword, deleteAccount, updateAccountName } from '../api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { tr } from '../i18n';
import type { FarmerProfile, Language } from '../types';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** "My account" (spec 003): profile, password, data export, account deletion, sign out. */
export function AccountDialog({
  open,
  onOpenChange,
  profile,
  language,
  onProfileChange,
  onLogout,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: FarmerProfile;
  language: Language;
  onProfileChange: (patch: Partial<FarmerProfile>) => void;
  onLogout: () => void;
  onDeleted: () => void;
}) {
  const hasPassword = profile.auth_methods.includes('password');
  const [name, setName] = useState(profile.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [busy, setBusy] = useState<'name' | 'password' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(profile.name);
    setCurrent('');
    setNext('');
    setConfirmEmail('');
    setError(null);
  }, [open, profile.name]);

  async function run(kind: 'name' | 'password' | 'delete', action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const saveName = (event: FormEvent) => {
    event.preventDefault();
    void run('name', async () => {
      const saved = await updateAccountName(name, profile.csrf, language);
      onProfileChange({ name: saved.name });
      toast.success(tr(language, 'Nombre actualizado', 'Name updated'));
    });
  };

  const savePassword = (event: FormEvent) => {
    event.preventDefault();
    void run('password', async () => {
      await changePassword(hasPassword ? { current, new: next } : { new: next }, profile.csrf, language);
      if (!hasPassword) onProfileChange({ auth_methods: ['password', ...profile.auth_methods] });
      setCurrent('');
      setNext('');
      toast.success(tr(language, 'Contraseña guardada. Se cerró la sesión en tus otros dispositivos.', 'Password saved. Your other devices were signed out.'));
    });
  };

  const remove = (event: FormEvent) => {
    event.preventDefault();
    void run('delete', async () => {
      await deleteAccount(confirmEmail, profile.csrf, language);
      onOpenChange(false);
      toast.success(tr(language, 'Tu cuenta y tus datos fueron eliminados.', 'Your account and data were deleted.'));
      onDeleted();
    });
  };

  const emailMatches = Boolean(profile.email) && confirmEmail.trim().toLowerCase() === profile.email;

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[2001] max-h-[88vh] w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border border-border bg-surface p-5 text-fg shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-base font-bold">{tr(language, 'Mi cuenta', 'My account')}</Dialog.Title>
              <Dialog.Description className="text-xs text-muted">
                {profile.email}
                {profile.auth_methods.includes('google') && ` · ${tr(language, 'vinculada con Google', 'linked with Google')}`}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label={tr(language, 'Cerrar', 'Close')}>
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}

          <Block title={tr(language, 'Perfil', 'Profile')}>
            <form onSubmit={saveName} className="flex items-end gap-2">
              <div className="flex-1">
                <Label htmlFor="acct-name">{tr(language, 'Nombre', 'Name')}</Label>
                <Input id="acct-name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <Button type="submit" variant="outline" disabled={busy !== null || name.trim() === profile.name}>
                {busy === 'name' && <Loader2 className="h-4 w-4 animate-spin" />}
                {tr(language, 'Guardar', 'Save')}
              </Button>
            </form>
          </Block>

          <Block title={hasPassword ? tr(language, 'Cambiar contraseña', 'Change password') : tr(language, 'Crear contraseña', 'Set a password')}>
            <form onSubmit={savePassword} className="space-y-3">
              {hasPassword && (
                <div>
                  <Label htmlFor="acct-current">{tr(language, 'Contraseña actual', 'Current password')}</Label>
                  <Input id="acct-current" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
                </div>
              )}
              <div>
                <Label htmlFor="acct-new">{tr(language, 'Nueva contraseña', 'New password')}</Label>
                <Input id="acct-new" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
              </div>
              <Button type="submit" variant="outline" disabled={busy !== null}>
                {busy === 'password' && <Loader2 className="h-4 w-4 animate-spin" />}
                {tr(language, 'Guardar contraseña', 'Save password')}
              </Button>
            </form>
          </Block>

          <Block title={tr(language, 'Mis datos', 'My data')}>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" type="button" onClick={() => window.location.assign('/v1/account/export')}>
                <Download className="h-4 w-4" />
                {tr(language, 'Descargar mis datos', 'Download my data')}
              </Button>
              <a href="/privacidad" target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-fg-2 hover:bg-surface-3">
                <ShieldCheck className="h-4 w-4" />
                {tr(language, 'Política de privacidad', 'Privacy policy')}
              </a>
            </div>
          </Block>

          <Block title={tr(language, 'Eliminar cuenta', 'Delete account')}>
            <form onSubmit={remove} className="space-y-3">
              <p className="text-xs leading-relaxed text-fg-2">
                {tr(
                  language,
                  'Se borrarán para siempre tu cuenta, tus parcelas y tus análisis. No se puede deshacer. Escribe tu email para confirmar.',
                  'Your account, fields and analyses will be permanently deleted. This cannot be undone. Type your email to confirm.',
                )}
              </p>
              <Input aria-label={tr(language, 'Email de confirmación', 'Confirmation email')} type="email" placeholder={profile.email ?? ''} value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} />
              <button
                type="submit"
                disabled={busy !== null || !emailMatches}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-4 text-sm font-semibold text-danger transition hover:bg-danger/20 disabled:opacity-50"
              >
                {busy === 'delete' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {tr(language, 'Eliminar mi cuenta', 'Delete my account')}
              </button>
            </form>
          </Block>

          <div className="border-t border-border pt-4">
            <Button variant="ghost" type="button" onClick={onLogout} disabled={busy !== null}>
              <LogOut className="h-4 w-4" />
              {tr(language, 'Cerrar sesión', 'Sign out')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
