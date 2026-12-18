import { describe, expect, it } from 'vitest'
import { finishedNotification } from '../src/main/notification-copy'

describe('finishedNotification', () => {
  it('summarizes a successful queue in English', () => {
    expect(finishedNotification('en', 3, 0)).toEqual({
      title: 'Conversion finished',
      body: '3 file(s) converted.'
    })
  })

  it('includes failures and localizes the copy', () => {
    expect(finishedNotification('ar', 2, 1)).toEqual({
      title: 'اكتمل التحويل',
      body: 'تم تحويل 2، وفشل 1.'
    })
  })
})
