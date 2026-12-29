// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '../src/renderer/src/i18n'
import Topbar from '../src/renderer/src/components/Topbar'

describe('Topbar interface view switch', () => {
  it('shows both views and reports a switch', () => {
    const onChangeInterfaceMode = vi.fn()
    render(
      <Topbar
        page="convert"
        onNavigate={() => undefined}
        language="en"
        onChangeLanguage={() => undefined}
        interfaceMode="simple"
        onChangeInterfaceMode={onChangeInterfaceMode}
        theme="system"
        onChangeTheme={() => undefined}
      />
    )

    expect(screen.getByRole('group', { name: 'Interface view' })).toBeTruthy()
    const simple = screen.getByRole('button', { name: 'Simple' })
    const advanced = screen.getByRole('button', { name: 'Advanced' })
    expect(simple.getAttribute('data-mode')).toBe('simple')
    expect(simple.getAttribute('aria-pressed')).toBe('true')
    expect(advanced.getAttribute('data-mode')).toBe('advanced')
    expect(advanced.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(advanced)
    expect(onChangeInterfaceMode).toHaveBeenCalledWith('advanced')
  })
})
