import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { ApiError } from './api';

type Kind = 'success' | 'error';
interface ToastItem { id: number; kind: Kind; message: string }

interface ToastApi {
  success: (message: string) => void;
  error: (errOrMessage: unknown) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((kind: Kind, message: string) => {
    const id = nextId++;
    setItems((list) => [...list, { id, kind, message }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), kind === 'error' ? 5000 : 3000);
  }, []);

  const api: ToastApi = {
    success: (m) => push('success', m),
    error: (e) => {
      if (e instanceof ApiError) {
        push('error', e.status === 403 ? `Blocked by the server (403): ${e.message}` : e.message);
      } else {
        push('error', e instanceof Error ? e.message : String(e));
      }
    },
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'success' ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
