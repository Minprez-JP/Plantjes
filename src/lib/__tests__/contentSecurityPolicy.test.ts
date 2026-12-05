import { describe, expect, it } from 'vitest'
import { buildContentSecurityPolicy } from '../contentSecurityPolicy'

describe('content security policy', () => {
  it('keeps the default cloud-disabled policy same-origin', () => {
    expect(buildContentSecurityPolicy()).toContain("connect-src 'self'")
  })

  it('allows only the configured Plantjes API origin in a cloud-enabled browser build', () => {
    const policy = buildContentSecurityPolicy('https://api.example.test/v1')
    expect(policy).toContain("connect-src 'self' https://api.example.test")
    expect(policy).not.toContain('*')
  })

  it('keeps invalid API configuration on the same-origin policy', () => {
    expect(buildContentSecurityPolicy('not a url')).toContain("connect-src 'self'")
  })

  it('adds only the exact photo upload and delivery origins in a cloud build', () => {
    const policy = buildContentSecurityPolicy('https://api.example.test', {
      uploadOrigin: 'https://bucket.s3.eu-north-1.amazonaws.com',
      cdnOrigin: 'https://photos.example.test',
    })

    expect(policy).toContain(
      "connect-src 'self' https://api.example.test https://bucket.s3.eu-north-1.amazonaws.com https://photos.example.test",
    )
    expect(policy).toContain("img-src 'self' data: blob: https://photos.example.test")
    expect(policy).not.toContain('*')
  })

  it('ignores photo origins when no API origin is configured', () => {
    const policy = buildContentSecurityPolicy('', {
      uploadOrigin: 'https://bucket.s3.eu-north-1.amazonaws.com',
      cdnOrigin: 'https://photos.example.test',
    })

    expect(policy).toContain("connect-src 'self'")
    expect(policy).not.toContain('bucket.s3')
    expect(policy).not.toContain('photos.example.test')
  })
})
