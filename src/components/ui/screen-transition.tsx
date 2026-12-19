import type { PropsWithChildren } from 'react';

export type TransitionKind = 'tab' | 'push' | 'modal';

/**
 * Auf iOS und Android übernimmt die native Navigation die Übergänge (Push, Sheet, Tabs),
 * deshalb hier nichts zusätzlich animieren. Die Web-Variante steht in screen-transition.web.tsx.
 */
export function ScreenTransition({ children }: PropsWithChildren<{ kind: TransitionKind }>) {
  return <>{children}</>;
}
