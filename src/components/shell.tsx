'use client';

import { PanelLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import ViewportShell from './viewport-shell';
import { IconButton } from './primitives';

export function Shell({ children, sidebar, mode }: { children: ReactNode; sidebar: ReactNode; mode: string }) {
  const [navigation, setNavigation] = useState<boolean | null>(null);
  return <div className="frame" data-navigation={navigation === null ? 'auto' : navigation ? 'open' : 'closed'}>
    <a className="skip" href="#conversation">Skip to conversation</a>
    <aside id="workspace-sidebar" aria-label="Workspace">
      <div className="sidebar-title">Workspace</div>
      {sidebar}
    </aside>
    <ViewportShell header={<header className="header">
      <IconButton label="Toggle workspace" expanded={navigation ?? undefined}
        controls="workspace-sidebar" onClick={() => setNavigation(open => !(open ?? matchMedia('(min-width: 761px)').matches))}>
        <PanelLeft size={20} aria-hidden="true" />
      </IconButton>
      <h1>Assistant</h1>
      <span className="mode">{mode}</span>
    </header>}>{children}</ViewportShell>
  </div>;
}
