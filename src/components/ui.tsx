import { useCallback, useSyncExternalStore } from "react";
import { AlertCircle, CheckCircle, ShieldCheck } from "lucide-react";

const ALERT_VARIANTS = {
  error: {
    icon: AlertCircle,
    role: "alert",
    box: "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300",
  },
  success: {
    icon: CheckCircle,
    role: "status",
    box: "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300",
  },
  warning: {
    icon: ShieldCheck,
    role: "status",
    box: "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300",
  },
} as const;

export function Alert({ variant, className = "", children }: { variant: keyof typeof ALERT_VARIANTS; className?: string; children: React.ReactNode }) {
  const { icon: Icon, role, box } = ALERT_VARIANTS[variant];
  return (
    <div role={role} className={`p-3 rounded-control border border-l-4 text-sm flex items-start gap-2 ${box} ${className}`}>
      <Icon aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query]
  );
  // The server snapshot (false) is what the prerendered HTML was built with and
  // what hydration renders first; React then re-renders with the real value if
  // it differs. A plain useState(matchMedia(...)) would render the desktop
  // markup on the first client render and fail to match.
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  );
}
