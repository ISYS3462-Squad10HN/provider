import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react'
import styles from './TextField.module.css'

interface FieldBits {
  label: string
  error?: string
  hint?: string
  /** Shows "12/100" on the label's line; also the limit the parent validates against. */
  counter?: number
  /** Under the field, after any error or hint, e.g. "Forgot password?". */
  below?: ReactNode
  /** Shows a star after the label (the input also gets `required`). */
  required?: boolean
}

interface TextFieldProps extends FieldBits, InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>
  /** Shown inside the box before the value, e.g. "¥". */
  prefix?: string
  /** Shown inside the box after the value, e.g. "%". */
  suffix?: string
  /** Placed right under the box, over what follows it. Pass null while closed, so the box keeps its place. */
  popup?: ReactNode
}

function useFieldIds(id: string | undefined, error?: string, hint?: string) {
  const autoId = useId()
  const inputId = id ?? autoId
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined
  return { inputId, describedBy }
}

function Frame({
  inputId,
  label,
  error,
  hint,
  counter,
  length,
  below,
  required,
  className,
  children,
}: FieldBits & { inputId: string; length: number; className?: string; children: ReactNode }) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <div className={styles.labelRow}>
        <label className={styles.label} htmlFor={inputId}>
          {label}
          {required ? (
            <span className={styles.required} aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </label>
        {counter ? (
          <span className={length > counter ? styles.over : styles.count} aria-hidden="true">
            {length}/{counter}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p id={`${inputId}-error`} className={styles.error}>
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {below}
    </div>
  )
}

export function TextField({
  label,
  error,
  hint,
  counter,
  below,
  prefix,
  suffix,
  popup,
  id,
  className,
  ...rest
}: TextFieldProps) {
  const { inputId, describedBy } = useFieldIds(id, error, hint)
  const input = (
    <input
      id={inputId}
      className={[styles.input, prefix && styles.withPrefix, suffix && styles.withSuffix]
        .filter(Boolean)
        .join(' ')}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      {...rest}
    />
  )
  return (
    <Frame
      {...{ inputId, label, error, hint, counter, below, className }}
      required={rest.required}
      length={String(rest.value ?? '').length}
    >
      {prefix || suffix || popup !== undefined ? (
        <div className={styles.prefixWrap}>
          {prefix ? (
            <span className={styles.prefix} aria-hidden="true">
              {prefix}
            </span>
          ) : null}
          {input}
          {suffix ? (
            <span className={styles.suffix} aria-hidden="true">
              {suffix}
            </span>
          ) : null}
          {popup}
        </div>
      ) : (
        input
      )}
    </Frame>
  )
}

interface TextAreaFieldProps extends FieldBits, TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function TextAreaField({
  label,
  error,
  hint,
  counter,
  below,
  id,
  className,
  rows = 4,
  ...rest
}: TextAreaFieldProps) {
  const { inputId, describedBy } = useFieldIds(id, error, hint)
  return (
    <Frame
      {...{ inputId, label, error, hint, counter, below, className }}
      required={rest.required}
      length={String(rest.value ?? '').length}
    >
      <textarea
        id={inputId}
        rows={rows}
        className={`${styles.input} ${styles.textarea}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </Frame>
  )
}
