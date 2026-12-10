// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PlantFormSubmission } from '../../types'

const pickerMock = vi.hoisted(() => ({ pickPlantPhoto: vi.fn() }))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('../../lib/imagePicker', () => pickerMock)
vi.mock('../../lib/platform', () => ({ isNativeMobilePlatform: nativeMock }))

import { PlantDialog } from '../PlantDialog'

function renderDialog(
  onSave: (submission: PlantFormSubmission) => Promise<void> = vi.fn().mockResolvedValue(undefined),
) {
  render(
    <PlantDialog
      plant={null}
      locations={[]}
      error=""
      onClose={vi.fn()}
      onSave={onSave}
      onAddLocation={vi.fn().mockResolvedValue({ ok: false, error: 'Not used' })}
    />,
  )
  return { onSave }
}

function openPictureTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Picture' }))
}

function fillName() {
  fireEvent.change(screen.getByRole('textbox', { name: /plant name/i }), {
    target: { value: 'Monstera' },
  })
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

beforeEach(() => {
  pickerMock.pickPlantPhoto.mockReset()
  nativeMock.mockReset()
})

afterEach(cleanup)

describe('PlantDialog image picker', () => {
  it('shows one Change image button on desktop and does not call the native picker', () => {
    nativeMock.mockReturnValue(false)
    renderDialog()
    openPictureTab()

    const button = screen.getByRole('button', { name: /change image/i })
    expect(button.className).toContain('button-quiet')
    expect(screen.queryByRole('button', { name: /take photo/i })).toBeNull()
    expect(screen.queryByRole('note')).toBeNull()

    fireEvent.click(button)
    expect(pickerMock.pickPlantPhoto).not.toHaveBeenCalled()
  })

  it('passes a chosen native photo through the normal save path', async () => {
    nativeMock.mockReturnValue(true)
    const file = new File(['photo'], 'plantjes-pick-123.jpg', { type: 'image/jpeg' })
    pickerMock.pickPlantPhoto.mockResolvedValue({ ok: true, file })
    const onSave = vi.fn().mockResolvedValue(undefined)
    renderDialog(onSave)
    fillName()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /change image/i }))

    await waitFor(() => expect(pickerMock.pickPlantPhoto).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText(/new photo/i)).toBeTruthy())

    fireEvent.click(screen.getByRole('tab', { name: 'Main' }))
    fireEvent.submit(screen.getByRole('textbox', { name: /plant name/i }).closest('form')!)
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageFile: file }))
    })
  })

  it('announces a rejected photo without blocking the form', async () => {
    nativeMock.mockReturnValue(true)
    pickerMock.pickPlantPhoto.mockResolvedValue({ ok: false, reason: 'too-large' })
    renderDialog()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /change image/i }))

    const status = await screen.findByRole('status')
    expect(status.textContent).toContain('larger than 15 MB')
    expect(screen.getByRole('button', { name: /change image/i })).toBeTruthy()
  })

  it('keeps the form quiet when the chooser is cancelled', async () => {
    nativeMock.mockReturnValue(true)
    pickerMock.pickPlantPhoto.mockResolvedValue({ ok: false, reason: 'cancelled' })
    renderDialog()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /change image/i }))

    await waitFor(() => expect(pickerMock.pickPlantPhoto).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
