import type { ChangeEventHandler } from 'react';
import { ChevronDown } from 'lucide-react';

export interface FSelectOption {
  value: string;
  label: string;
}

interface FSelectProps {
  value: string;
  onChange: ChangeEventHandler<HTMLSelectElement>;
  options: FSelectOption[];
  ariaLabel: string;
  active?: boolean;
  prefixIcon?: React.ReactNode;
  bordered?: boolean;
  maxWidthClass?: string;
  displayLabel?: string;
}

/**
 * Accessible native `<select>` overlay that preserves 100% native keyboard,
 * screen-reader, touch-picker, and `selectOption` behavior while rendering
 * crisp F-edition typography and a single stroke chevron across all engines.
 */
export function FSelect({
  value,
  onChange,
  options,
  ariaLabel,
  active = false,
  prefixIcon,
  bordered = false,
  maxWidthClass = 'max-w-[280px]',
  displayLabel,
}: FSelectProps) {
  const currentLabel = displayLabel ?? options.find((o) => o.value === value)?.label ?? options[0]?.label ?? '';

  return (
    <div
      className={`relative inline-flex min-h-[44px] md:min-h-[35px] items-center rounded-[3px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--f-green)] ${
        bordered ? 'border px-2.5' : 'px-1'
      }`}
      style={bordered ? { borderColor: 'var(--f-border)', backgroundColor: 'var(--f-surface)' } : undefined}
    >
      <span
        className="pointer-events-none inline-flex items-center gap-1.5 text-[13.5px]"
        style={{
          color: active ? 'var(--f-green)' : 'var(--f-ink)',
          fontWeight: active ? 600 : 400,
        }}
      >
        {prefixIcon}
        <span className={`truncate ${maxWidthClass}`}>{currentLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
          style={{ color: active ? 'var(--f-green)' : 'var(--f-secondary)' }}
        />
      </span>

      <select
        value={value}
        onChange={onChange}
        aria-label={ariaLabel}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
