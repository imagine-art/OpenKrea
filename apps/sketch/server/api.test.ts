import { describe, expect, it } from 'vitest'
import { isLocalRequest } from './api.ts'

describe('isLocalRequest', () => {
  it('accepts the local app', () => {
    expect(isLocalRequest({ host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' })).toBe(true)
    expect(isLocalRequest({ host: 'localhost:5173' })).toBe(true)
  })
  it('rejects other origins and rebound hosts', () => {
    expect(isLocalRequest({ host: 'localhost:5173', origin: 'https://example.com' })).toBe(false)
    expect(isLocalRequest({ host: 'evil.example:5173' })).toBe(false)
  })
})
