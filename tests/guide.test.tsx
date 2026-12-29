// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '../src/renderer/src/i18n'
import GuidePage from '../src/renderer/src/components/GuidePage'

describe('GuidePage', () => {
  it('renders the quick start and every guide section', () => {
    const { container } = render(<GuidePage onNavigate={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'How to use Transcodify' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Quick start' })).toBeTruthy()
    expect(screen.getByText('Add media')).toBeTruthy()
    for (const id of [
      'guide-quick',
      'guide-modes',
      'guide-formats',
      'guide-tracks',
      'guide-queue',
      'guide-compare',
      'guide-settings',
      'guide-trouble',
      'guide-privacy'
    ]) {
      expect(document.getElementById(id), id).toBeTruthy()
    }
    expect(container.textContent).not.toContain('guide.')
  })

  it('opens the converter and settings from the guide header', () => {
    const onNavigate = vi.fn()
    render(<GuidePage onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open converter' }))
    expect(onNavigate).toHaveBeenLastCalledWith('convert')
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }))
    expect(onNavigate).toHaveBeenLastCalledWith('settings')
  })

  it('scrolls to a section from the table of contents', () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    render(<GuidePage onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Formats and video options' }))
    expect(scroll).toHaveBeenCalledTimes(1)
  })
})
