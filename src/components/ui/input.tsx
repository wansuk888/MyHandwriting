"use client";

import { useId, type InputHTMLAttributes } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
};

export function Input({ error, hint, id, label, ...props }: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className="field">
      <label className="field-label" htmlFor={inputId}>{label}</label>
      <input
        aria-describedby={error || hint ? messageId : undefined}
        aria-invalid={Boolean(error)}
        className="text-input"
        id={inputId}
        {...props}
      />
      {(error || hint) && (
        <span className={error ? "field-message field-error" : "field-message"} id={messageId}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}
