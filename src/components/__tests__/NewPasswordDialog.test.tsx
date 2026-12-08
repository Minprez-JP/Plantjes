// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { NewPasswordDialog } from '../NewPasswordDialog'

afterEach(cleanup)

function renderDialog(overrides: Partial<ComponentProps<typeof NewPasswordDialog>> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(true)
  const onCancel = vi.fn()
  render(
    <NewPasswordDialog
      accountName="testuser"
      busy={false}
      error=""
      onSubmit={onSubmit}
      onCancel={onCancel}
      {...overrides}
    />,
  )
  return { onSubmit, onCancel }
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: /save new password/i }))
}

describe('NewPasswordDialog', () => {
  it('is a labelled modal dialog', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: 'Set a new password' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
  })

  it('requires the new password', () => {
    const { onSubmit } = renderDialog()
    submit()

    expect(screen.getByText('Enter a new password.')).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('blocks a mismatch and ties the error to the confirm input', () => {
    const { onSubmit } = renderDialog()
    type('New password', 'first-password')
    type('Confirm new password', 'second-password')
    submit()

    const message = screen.getByText('The passwords do not match. Re-enter the new password.')
    const confirm = screen.getByLabelText('Confirm new password')
    expect(message.id).toBeTruthy()
    expect(confirm.getAttribute('aria-invalid')).toBe('true')
    expect(confirm.getAttribute('aria-describedby')).toBe(message.id)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits the matching new password once', async () => {
    const { onSubmit } = renderDialog()
    type('New password', 'new-password')
    type('Confirm new password', 'new-password')
    submit()

    expect(onSubmit).toHaveBeenCalledWith('new-password')
  })

  it('toggles password visibility', () => {
    renderDialog()
    const input = screen.getByLabelText('New password') as HTMLInputElement
    const toggle = screen.getByRole('button', { name: 'Show password' })
    expect(input.type).toBe('password')

    fireEvent.click(toggle)

    expect(input.type).toBe('text')
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('cancels from the button and from Escape', () => {
    const { onCancel } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('shows the server error in a live region and disables while busy', () => {
    renderDialog({ busy: true, error: 'Password does not meet the account password policy.' })

    expect(screen.getByRole('alert').textContent).toBe('Password does not meet the account password policy.')
    expect(screen.getByRole('button', { name: /saving/i }).hasAttribute('disabled')).toBe(true)
  })

  it('explains the sign-out consequence in reset mode', () => {
    renderDialog({ mode: 'reset' })

    expect(screen.getByText(/After the change you will be signed out/i)).toBeTruthy()
  })
})
