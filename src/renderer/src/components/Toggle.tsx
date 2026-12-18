interface ToggleProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  hint?: string
}

/** Accessible switch used for boolean settings. */
export default function Toggle({ id, checked, onChange, label, hint }: ToggleProps) {
  return (
    <label className="toggle-row" htmlFor={id}>
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
      <span className="toggle-control">
        <input
          id={id}
          type="checkbox"
          className="toggle-input"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="toggle-track" aria-hidden="true">
          <span className="toggle-thumb" />
        </span>
      </span>
    </label>
  )
}
