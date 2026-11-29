import { useState, type InputHTMLAttributes } from "react";
import { formatCopInput, MAX_COP_AMOUNT, parseCopInput } from "../lib/money";

type MoneyInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "inputMode" | "value" | "onChange" | "min" | "max"
> & {
  value: number | null;
  onValueChange: (value: number | null) => void;
  allowNegative?: boolean;
  min?: number;
  max?: number;
};

export function MoneyInput({
  value,
  onValueChange,
  allowNegative = false,
  min,
  max = MAX_COP_AMOUNT,
  ...inputProps
}: MoneyInputProps) {
  const [negativeDraft, setNegativeDraft] = useState(false);

  return (
    <input
      {...inputProps}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={negativeDraft ? "-" : formatCopInput(value)}
      onChange={(event) => {
        if (allowNegative && event.target.value.trim() === "-") {
          setNegativeDraft(true);
          onValueChange(null);
          return;
        }
        setNegativeDraft(false);
        const parsed = parseCopInput(event.target.value, allowNegative);
        if (parsed === null) {
          onValueChange(null);
          return;
        }
        if ((min !== undefined && parsed < min) || parsed > max) return;
        onValueChange(parsed);
      }}
      onBlur={(event) => {
        setNegativeDraft(false);
        inputProps.onBlur?.(event);
      }}
    />
  );
}
