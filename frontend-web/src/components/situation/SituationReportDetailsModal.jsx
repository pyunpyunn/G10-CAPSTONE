import { createPortal } from 'react-dom'
import { useEffect, useRef } from 'react'

const signatories = [
  ['prepared_by', 'Prepared by'],
  ['reviewed_by', 'Reviewed by'],
  ['approved_by', 'Approved by (Punong Barangay, BDRRMC Chair)'],
]

export default function SituationReportDetailsModal({
  isOpen,
  form,
  onFieldChange,
  error,
  busy,
  onClose,
  onSubmit,
}) {
  const dialogRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined

    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    dialogRef.current?.querySelector('[required]')?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [isOpen])

  if (!isOpen) return null

  return createPortal(
    <div
      className="sitrep-details-overlay"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="sitrep-details-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sitrep-details-title"
        aria-busy={busy}
        onKeyDown={event => {
          if (event.key === 'Escape' && !busy) {
            event.stopPropagation()
            onClose()
          }
          if (event.key !== 'Tab') return

          const items = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
          const first = items[0]
          const last = items.at(-1)
          if (event.shiftKey && event.target === first) {
            event.preventDefault()
            last?.focus()
          } else if (!event.shiftKey && event.target === last) {
            event.preventDefault()
            first?.focus()
          }
        }}
      >
        <form noValidate onSubmit={onSubmit}>
          <div className="sitrep-details-body">
            <h2 id="sitrep-details-title">Report details</h2>
            <div className="sitrep-details-field">
              <label htmlFor="sitrep-type">Report type</label>
              <select
                id="sitrep-type"
                value={form.sitrep_type}
                disabled={busy}
                onChange={event => onFieldChange('sitrep_type', event.target.value)}
              >
                {['flash', 'initial', 'progress', 'final'].map(type => (
                  <option key={type} value={type}>
                    {type === 'flash' ? 'Flash / Initial incident report' : type}
                  </option>
                ))}
              </select>
            </div>
            {signatories.map(([key, label]) => (
              <div className="sitrep-details-field" key={key}>
                <label htmlFor={`sitrep-${key}`}>
                  {label} <em>*</em>
                </label>
                <input
                  id={`sitrep-${key}`}
                  name={key}
                  type="text"
                  value={form[key]}
                  required
                  maxLength={150}
                  disabled={busy}
                  onChange={event => onFieldChange(key, event.target.value)}
                />
              </div>
            ))}
            <div className="sitrep-details-field">
              <label htmlFor="sitrep-period_start">Period start</label>
              <input
                id="sitrep-period_start"
                type="datetime-local"
                value={form.period_start}
                disabled={busy}
                onChange={event => onFieldChange('period_start', event.target.value)}
              />
            </div>
            <div className="sitrep-details-field">
              <label htmlFor="sitrep-period_end">Period end</label>
              <input
                id="sitrep-period_end"
                type="datetime-local"
                value={form.period_end}
                readOnly
                disabled={busy}
                min={form.period_start || undefined}
                onChange={event => onFieldChange('period_end', event.target.value)}
              />
            </div>
            {error && <div className="sitrep-details-error" role="alert">{error}</div>}
          </div>
          <div className="sitrep-details-actions">
            <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" className="btn p" disabled={busy}>
              {busy ? 'Saving…' : 'Save & lock report'}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  )
}
