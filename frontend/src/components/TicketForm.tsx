import { zodResolver } from '@hookform/resolvers/zod'
import { LoaderCircle } from 'lucide-react'
import { useId } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { ApiError } from '../api/client'
import {
  DESCRIPTION_MAX_LENGTH,
  TICKET_STATUSES,
  TITLE_MAX_LENGTH,
} from '../api/schemas'
import { PRIORITIES_BY_URGENCY, PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels'
import { ticketFormSchema, type TicketFormInput, type TicketFormValues } from '../lib/validation'
import { PriorityMark } from './Badges'

interface TicketFormProps {
  mode: 'create' | 'edit'
  defaultValues: TicketFormInput
  submitLabel: string
  pendingLabel: string
  /** Should throw an ApiError on failure; field errors from the server are shown next to the fields. */
  onSubmit: (values: TicketFormValues) => Promise<void>
  onCancel?: () => void
}

const SERVER_FIELDS = ['title', 'description', 'priority', 'status'] as const

export function TicketForm({ mode, defaultValues, submitLabel, pendingLabel, onSubmit, onCancel }: TicketFormProps) {
  const id = useId()
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<TicketFormInput, unknown, TicketFormValues>({
    resolver: zodResolver(ticketFormSchema),
    defaultValues,
    mode: 'onTouched',
  })

  const titleLength = (useWatch({ control, name: 'title' }) ?? '').length
  const descriptionLength = (useWatch({ control, name: 'description' }) ?? '').length

  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values)
    } catch (error) {
      if (error instanceof ApiError) {
        let mappedToField = false
        for (const field of SERVER_FIELDS) {
          const message = error.fieldError(field)
          if (message) {
            setError(field, { message })
            mappedToField = true
          }
        }
        if (!mappedToField) {
          setError('root.server', { message: error.detail ? `${error.title} ${error.detail}` : error.title })
        }
      } else {
        setError('root.server', { message: 'Something went wrong. Try again.' })
      }
    }
  })

  const titleId = `${id}-title`
  const descriptionId = `${id}-description`

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="field">
        <div className="field__label-row">
          <label htmlFor={titleId} className="field__label">
            Title
          </label>
          <span
            className="field__counter"
            data-near-limit={titleLength > TITLE_MAX_LENGTH - 20}
            data-over-limit={titleLength > TITLE_MAX_LENGTH}
            id={`${titleId}-count`}
          >
            {titleLength}/{TITLE_MAX_LENGTH}
          </span>
        </div>
        <input
          id={titleId}
          className="input"
          autoComplete="off"
          placeholder="What’s going wrong?"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={`${titleId}-count${errors.title ? ` ${titleId}-error` : ''}`}
          {...register('title')}
        />
        {errors.title && (
          <p id={`${titleId}-error`} className="field__error">
            {errors.title.message}
          </p>
        )}
      </div>

      <div className="field">
        <div className="field__label-row">
          <label htmlFor={descriptionId} className="field__label">
            Description <span className="field__optional">optional</span>
          </label>
          <span
            className="field__counter"
            data-near-limit={descriptionLength > DESCRIPTION_MAX_LENGTH - 200}
            data-over-limit={descriptionLength > DESCRIPTION_MAX_LENGTH}
            id={`${descriptionId}-count`}
          >
            {descriptionLength}/{DESCRIPTION_MAX_LENGTH}
          </span>
        </div>
        <textarea
          id={descriptionId}
          className="input input--textarea"
          rows={mode === 'create' ? 4 : 6}
          placeholder="Steps to reproduce, who is affected, error messages…"
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={`${descriptionId}-count${errors.description ? ` ${descriptionId}-error` : ''}`}
          {...register('description')}
        />
        {errors.description && (
          <p id={`${descriptionId}-error`} className="field__error">
            {errors.description.message}
          </p>
        )}
      </div>

      <fieldset className="field">
        <legend className="field__label">Priority</legend>
        <div className="segmented">
          {PRIORITIES_BY_URGENCY.map((priority) => (
            <label key={priority} className="segmented__option" data-priority={priority}>
              <input type="radio" value={priority} {...register('priority')} />
              <span className="segmented__face">
                <PriorityMark priority={priority} showLabel={false} />
                {PRIORITY_LABEL[priority]}
              </span>
            </label>
          ))}
        </div>
        {errors.priority && <p className="field__error">{errors.priority.message}</p>}
      </fieldset>

      {mode === 'edit' && (
        <fieldset className="field">
          <legend className="field__label">Status</legend>
          <div className="segmented">
            {TICKET_STATUSES.map((status) => (
              <label key={status} className="segmented__option" data-status={status}>
                <input type="radio" value={status} {...register('status')} />
                <span className="segmented__face">
                  <span className="status-badge__dot" data-status={status} aria-hidden="true" />
                  {STATUS_LABEL[status]}
                </span>
              </label>
            ))}
          </div>
          {errors.status && <p className="field__error">{errors.status.message}</p>}
        </fieldset>
      )}

      {errors.root?.server && (
        <p className="form__error" role="alert">
          {errors.root.server.message}
        </p>
      )}

      <div className="form__actions">
        {onCancel && (
          <button type="button" className="button button--quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="button button--primary" disabled={isSubmitting}>
          {isSubmitting && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
          {isSubmitting ? pendingLabel : submitLabel}
        </button>
      </div>
    </form>
  )
}
