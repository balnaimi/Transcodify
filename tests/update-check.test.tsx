// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '../src/renderer/src/i18n'
import UpdateCheck from '../src/renderer/src/components/UpdateCheck'
import type { UpdateInfo } from '../src/shared/types'

const base: UpdateInfo = {
  currentVersion: '1.5.0',
  latestVersion: '1.5.0',
  hasUpdate: false,
  name: '',
  url: '',
  sourceUrl: '',
  error: null
}

describe('UpdateCheck', () => {
  it('reports when the current version is the latest', async () => {
    const onCheck = vi.fn(async () => base)
    render(<UpdateCheck onCheck={onCheck} />)
    fireEvent.click(screen.getByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText("You're using the latest version.")).toBeTruthy()
    expect(onCheck).toHaveBeenCalledTimes(1)
    expect(screen.getByText('The app also checks for updates when it starts.')).toBeTruthy()
  })

  it('reports an available update with its version', async () => {
    const onCheck = vi.fn(async () => ({
      ...base,
      latestVersion: '1.6.0',
      hasUpdate: true,
      url: 'https://x/Transcodify-1.6.0.AppImage',
      sourceUrl: 'https://x/releases/1.6.0'
    }))
    render(<UpdateCheck onCheck={onCheck} />)
    fireEvent.click(screen.getByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText('Update 1.6.0 is available.')).toBeTruthy()
  })

  it('reports check failures without claiming the app is current', async () => {
    const onCheck = vi.fn(async () => ({ ...base, error: 'network' }))
    render(<UpdateCheck onCheck={onCheck} />)
    fireEvent.click(screen.getByRole('button', { name: 'Check for updates' }))
    expect(
      await screen.findByText("Couldn't check for updates. Check your connection and try again.")
    ).toBeTruthy()
    expect(screen.queryByText("You're using the latest version.")).toBeNull()
  })
})
