import { describe, expect, it } from 'vitest'
import { htmlToText, sanitizeHtml } from './sanitize'

describe('sanitizeHtml', () => {
  it('keeps formatting tags and strips attributes', () => {
    expect(sanitizeHtml('<h1 class="x" onclick="alert(1)">Hi</h1><p><b style="color:red">bold</b> <mark>m</mark></p>')).toBe('<h1>Hi</h1><p><b>bold</b> <mark>m</mark></p>')
  })
  it('drops scripts, images and event handlers; unwraps unknown tags', () => {
    expect(sanitizeHtml('<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:x">link</a><span>t</span>')).toBe('linkt')
  })
  it('keeps lists', () => {
    expect(sanitizeHtml('<ul><li>a</li><li>b</li></ul><hr>')).toBe('<ul><li>a</li><li>b</li></ul><hr>')
  })
})

describe('htmlToText', () => {
  it('flattens to plain text with spaces between blocks', () => {
    expect(htmlToText('<h1>Title</h1><p>one</p><p>two</p>')).toBe('Title one two')
  })
})
