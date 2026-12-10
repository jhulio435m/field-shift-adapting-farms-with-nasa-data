import { Toaster as Sonner } from 'sonner';

export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: '!bg-surface !text-fg !border !border-border !shadow-2xl',
          description: '!text-muted',
          actionButton: '!bg-primary !text-primary-fg',
          cancelButton: '!bg-surface-3 !text-fg-2',
        },
      }}
    />
  );
}
