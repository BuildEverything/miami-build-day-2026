import type { ReactNode } from 'react';

type ViewportShellProps = {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Shared frame, exactly the viewport (NO PAGE SCROLL, AGENTS.md). The body is a bounded region: oversized content scrolls
 * inside it, never the page.
 */
export default function ViewportShell({ children, header, footer, className = '' }: ViewportShellProps) {
  return <div className={'viewport-shell ' + className}>
    {header}
    <div className="viewport-shell-body">{children}</div>
    {footer}
  </div>;
}
