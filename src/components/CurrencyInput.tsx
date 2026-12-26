import React, { useLayoutEffect, useRef, useState } from 'react';

const intFormatter = new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 0,
});

export function formatCurrencyInput(value: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  return `$${intFormatter.format(safe)}`;
}

interface CurrencyInputProps {
  id?: string;
  value: number;
  onChange: (nextValue: number) => void;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  maxValue?: number;
}

export const CurrencyInput: React.FC<CurrencyInputProps> = ({
  id,
  value,
  onChange,
  ariaLabel,
  required,
  disabled,
  className = '',
  placeholder = '$0',
  maxValue = 100000000,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const pendingDigitsRightRef = useRef<number | null>(null);

  const displayValue =
    isFocused && value === 0 ? '' : formatCurrencyInput(value);

  useLayoutEffect(() => {
    const el = inputRef.current;
    const digitsRight = pendingDigitsRightRef.current;
    if (!el || digitsRight === null) return;
    pendingDigitsRightRef.current = null;

    const text = el.value;
    if (!text) {
      el.setSelectionRange(0, 0);
      return;
    }

    // Place caret just before the N-th digit from the right
    let seen = 0;
    let targetPos = text.length;
    for (let i = text.length - 1; i >= 0; i--) {
      if (/\d/.test(text[i])) {
        if (seen === digitsRight) {
          targetPos = i + 1;
          break;
        }
        seen++;
      }
      if (i === 0) {
        // Keep caret after leading '$'
        targetPos = text.startsWith('$') ? 1 : 0;
      }
    }
    el.setSelectionRange(targetPos, targetPos);
  }, [displayValue]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const selStart = e.target.selectionStart ?? raw.length;
    const rightSlice = raw.slice(selStart);
    const digitsToRight = (rightSlice.match(/\d/g) || []).length;

    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      pendingDigitsRightRef.current = 0;
      onChange(0);
      return;
    }

    const parsed = Math.min(maxValue, parseInt(digitsOnly, 10) || 0);
    pendingDigitsRightRef.current = digitsToRight;
    onChange(parsed);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      required={required}
      disabled={disabled}
      placeholder={placeholder}
      value={displayValue}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onChange={handleChange}
      className={className}
    />
  );
};
