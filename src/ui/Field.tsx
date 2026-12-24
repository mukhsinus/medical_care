import { useId, useState } from "react";
import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";
import { formatPhone, typePhone } from "@/lib/format";
import { useLang } from "@/state/lang";
import { Eye, EyeOff } from "./icons";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  label: string;
  value: string;
  set: (value: string, input: HTMLInputElement | HTMLTextAreaElement) => void;
  error?: string;
  hint?: ReactNode;
  /** A word after the label: "optional". */
  extra?: string;
  /** A button inside the field. */
  after?: ReactNode;
  /** Grows with the text. */
  area?: boolean;
}

/** A big field with one line under it. */
export function Field({ label, value, set, error, hint, extra, after, area, ...rest }: Props) {
  const id = useId();
  const common = {
    id,
    value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || hint ? `${id}-about` : undefined,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value, e.target),
  };
  return (
    <div className={error ? "field bad" : "field"}>
      <label className="field-l" htmlFor={id}>
        {label}
        {extra && <span>{extra}</span>}
      </label>
      <div className="field-in">
        {area ? <textarea {...(rest as object)} {...common} rows={1} /> : <input type="text" {...rest} {...common} />}
        {after}
      </div>
      {(error || hint) && (
        <span className={error ? "field-e" : "field-h"} id={`${id}-about`} role={error ? "alert" : undefined}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

type Simple = Omit<Props, "label" | "type" | "area" | "after"> & { label?: string };

/** +998 is already there, spaces and dashes put themselves in. */
export function PhoneField({ value, set, label, ...rest }: Simple) {
  const { t } = useLang();
  return (
    <Field
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      name="phone"
      maxLength={24}
      placeholder="+998 90 123-45-67"
      {...rest}
      label={label ?? t.box.phone}
      value={value}
      set={(text, input) => set(input.selectionStart === text.length ? typePhone(text, value) : text, input)}
      onFocus={(e) => !value && set("+998 ", e.currentTarget)}
      onBlur={(e) => set(formatPhone(value), e.currentTarget)}
    />
  );
}

export function PasswordField({ label, ...rest }: Simple) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <Field
      {...rest}
      label={label ?? t.login.password}
      type={open ? "text" : "password"}
      autoCapitalize="none"
      spellCheck={false}
      maxLength={200}
      after={
        <button className="icon-btn" type="button" aria-pressed={open} aria-label={open ? t.login.hide : t.login.show} onClick={() => setOpen(!open)}>
          {open ? <EyeOff /> : <Eye />}
        </button>
      }
    />
  );
}
