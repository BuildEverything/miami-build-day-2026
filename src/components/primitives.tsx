import type { ReactNode } from 'react';

/** Shared action treatment for form and standalone controls. */
export function Action({ children, onClick, submit = false, quiet = false, disabled = false, label }: {
  children: ReactNode; onClick?: () => void; submit?: boolean; quiet?: boolean; disabled?: boolean; label?: string;
}) {
  return <button type={submit ? 'submit' : 'button'} className={quiet ? 'secondary' : 'primary'}
    onClick={onClick} disabled={disabled} aria-label={label}>{children}</button>;
}

/** A square icon-only button. The label is its accessible name. */
export function IconButton({ label, onClick, children, expanded, controls }: {
  label: string; onClick: () => void; children: ReactNode; expanded?: boolean; controls?: string;
}) {
  return <button type="button" className="icon-button" aria-label={label} onClick={onClick}
    aria-expanded={expanded} aria-controls={controls} data-icon-button="">{children}</button>;
}
