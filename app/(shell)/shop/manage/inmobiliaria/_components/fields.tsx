import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

const Wrap = ({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) => (
  <label className={`grid gap-1.5 content-start ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="text-sm font-medium">{label}</span>
    {children}
    {hint && <span className="text-xs text-[var(--fg-muted)]">{hint}</span>}
  </label>
)
type Extra = { label: string; hint?: string; wide?: boolean }
export const Input = ({ label, hint, wide, ...p }: Extra & InputHTMLAttributes<HTMLInputElement>) => <Wrap {...{ label, hint, wide }}><input className="input" {...p} /></Wrap>
export const Area = ({ label, hint, wide = true, ...p }: Extra & TextareaHTMLAttributes<HTMLTextAreaElement>) => <Wrap {...{ label, hint, wide }}><textarea className="input" rows={4} {...p} /></Wrap>
export const Pick = ({ label, hint, wide, options, empty, ...p }: Extra & { options: ReadonlyArray<readonly [string, string]>; empty?: string } & SelectHTMLAttributes<HTMLSelectElement>) => (
  <Wrap {...{ label, hint, wide }}><select className="input" {...p}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></Wrap>
)
export const Check = ({ label, ...p }: { label: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="flex min-h-11 items-start gap-2.5 py-2 text-sm"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" {...p} /><span>{label}</span></label>
)
export const Section = ({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) => (
  <section className="card-panel grid gap-4 p-4 sm:p-5"><div className="grid gap-1"><h2 className="text-base font-semibold">{title}</h2>{lead && <p className="text-sm text-[var(--fg-muted)]">{lead}</p>}</div>{children}</section>
)
export const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>
