import { Loader2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface StatusStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  loading?: boolean;
}

/** Shared full-section loading / empty / error state. */
export function StatusState({ icon: Icon, title, description, action, loading }: StatusStateProps) {
  return (
    <div className="flex flex-col items-center px-4 py-24 text-center">
      {loading ? (
        <Loader2 className="h-8 w-8 animate-spin text-muted" aria-hidden />
      ) : (
        Icon && (
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-surface text-muted">
            <Icon size={26} />
          </div>
        )
      )}
      <h2 className="mt-5 text-xl font-bold text-white">{title}</h2>
      {description && <p className="mt-2 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
