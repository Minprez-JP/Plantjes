// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  capturePlantPhoto,
  ensureCameraPermission,
} from '../../lib/cameraCapture'
import type { PlantFormSubmission } from '../../types'
import { PlantDialog } from '../PlantDialog'

const cameraMock = vi.hoisted(() => ({
  capturePlantPhoto: vi.fn(),
  ensureCameraPermission: vi.fn(),
}))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('../../lib/cameraCapture', () => cameraMock)
vi.mock('../../lib/platform', () => ({ isNativeMobilePlatform: nativeMock }))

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
  const name = screen.getByRole('textbox', { name: /plant name/i })
  fireEvent.change(name, { target: { value: 'Monstera' } })
  return name
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

beforeEach(() => {
  nativeMock.mockReset()
  cameraMock.capturePlantPhoto.mockReset()
  cameraMock.ensureCameraPermission.mockReset()
})

afterEach(cleanup)

describe('PlantDialog camera capture', () => {
  it('keeps desktop unchanged with gallery upload only', () => {
    nativeMock.mockReturnValue(false)
    renderDialog()
    openPictureTab()

    expect(screen.queryByRole('button', { name: /take photo/i })).toBeNull()
    expect(screen.getByLabelText(/plant photo/i)).toBeTruthy()
  })

  it('shows a rationale first and passes the captured File through the normal save path', async () => {
    nativeMock.mockReturnValue(true)
    cameraMock.ensureCameraPermission.mockResolvedValue('granted')
    const file = new File(['photo'], 'camera-photo.jpg', { type: 'image/jpeg' })
    cameraMock.capturePlantPhoto.mockResolvedValue({ ok: true, file })
    const onSave = vi.fn().mockResolvedValue(undefined)
    renderDialog(onSave)
    fillName()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /take photo/i }))
    expect(screen.getByRole('note').textContent).toContain('saved on this device')
    expect(ensureCameraPermission).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(capturePlantPhoto).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('note')).toBeNull())

    fireEvent.click(screen.getByRole('tab', { name: 'Main' }))
    fireEvent.submit(screen.getByRole('textbox', { name: /plant name/i }).closest('form')!)
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageFile: file }))
    })
  })

  it('shows a non-blocking denial message and keeps gallery upload available', async () => {
    nativeMock.mockReturnValue(true)
    cameraMock.ensureCameraPermission.mockResolvedValue('denied')
    renderDialog()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /take photo/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect((await screen.findByRole('status')).textContent).toContain('Camera access is off')
    expect(screen.getByLabelText(/plant photo/i)).toBeTruthy()
    expect(cameraMock.capturePlantPhoto).not.toHaveBeenCalled()
  })

  it('closes cleanly when capture is cancelled', async () => {
    nativeMock.mockReturnValue(true)
    cameraMock.ensureCameraPermission.mockResolvedValue('granted')
    cameraMock.capturePlantPhoto.mockResolvedValue({ ok: false, reason: 'cancelled' })
    renderDialog()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /take photo/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(screen.queryByRole('note')).toBeNull())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('does not ask for permission when the rationale is dismissed', () => {
    nativeMock.mockReturnValue(true)
    renderDialog()
    openPictureTab()

    fireEvent.click(screen.getByRole('button', { name: /take photo/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))

    expect(screen.queryByRole('note')).toBeNull()
    expect(ensureCameraPermission).not.toHaveBeenCalled()
  })
})
