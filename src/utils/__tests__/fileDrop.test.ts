// @vitest-environment node
// fileDrop (#616): what a drag carries and which files pass `accept`, `maxBytes` and `multiple`.
import { describe, expect, it } from 'vitest'
import { acceptsFile, hasFiles, isTextField, partitionFiles } from '../fileDrop'

const file = (name: string, type: string, size = 10) => ({ name, type, size }) as File

describe('hasFiles', () => {
  it('is true when the drag carries Files, with or without other types', () => {
    expect(hasFiles({ types: ['Files'] })).toBe(true)
    expect(hasFiles({ types: ['text/uri-list', 'Files'] })).toBe(true)
  })
  it('is false for text, a link and a drag with nothing', () => {
    expect(hasFiles({ types: ['text/plain'] })).toBe(false)
    expect(hasFiles({ types: ['text/uri-list', 'text/html'] })).toBe(false)
    expect(hasFiles({ types: [] })).toBe(false)
    expect(hasFiles(null)).toBe(false)
    expect(hasFiles(undefined)).toBe(false)
  })
})

describe('isTextField', () => {
  const el = (tagName: string, extra: Record<string, unknown> = {}) => ({
    tagName,
    closest: (selector: string) => (extra.editableAncestor && selector.includes('contenteditable') ? {} : null),
    ...extra,
  })
  it('takes a textarea and the input types a person types into', () => {
    expect(isTextField(el('TEXTAREA'))).toBe(true)
    for (const type of ['', 'text', 'search', 'url', 'email', 'password', 'tel', 'number', 'TEXT']) {
      expect(isTextField(el('INPUT', { type }))).toBe(true)
    }
  })
  it('leaves out inputs that hold focus without taking text', () => {
    for (const type of ['checkbox', 'radio', 'button', 'file', 'range', 'submit']) {
      expect(isTextField(el('INPUT', { type }))).toBe(false)
    }
  })
  it('takes an editable element, or one inside it, and nothing else', () => {
    expect(isTextField(el('DIV', { editableAncestor: true }))).toBe(true)
    expect(isTextField(el('DIV'))).toBe(false)
    expect(isTextField(el('BUTTON'))).toBe(false)
    expect(isTextField(null)).toBe(false)
    expect(isTextField(undefined)).toBe(false)
    expect(isTextField({})).toBe(false)
  })
})

describe('acceptsFile', () => {
  it('takes every file without an accept string, or with a blank one', () => {
    expect(acceptsFile(file('a.bin', ''))).toBe(true)
    expect(acceptsFile(file('a.bin', ''), '')).toBe(true)
    expect(acceptsFile(file('a.bin', ''), ' , ')).toBe(true)
  })
  it('matches a MIME type exactly and a wildcard by its type', () => {
    expect(acceptsFile(file('a.png', 'image/png'), 'image/png')).toBe(true)
    expect(acceptsFile(file('a.jpg', 'image/jpeg'), 'image/png')).toBe(false)
    expect(acceptsFile(file('a.jpg', 'image/jpeg'), 'image/*')).toBe(true)
    expect(acceptsFile(file('a.mp4', 'video/mp4'), 'image/*')).toBe(false)
    expect(acceptsFile(file('a', ''), 'image/*')).toBe(false)
  })
  it('matches an extension against the end of the name', () => {
    expect(acceptsFile(file('report.pdf', 'application/pdf'), '.pdf')).toBe(true)
    expect(acceptsFile(file('report.pdf.exe', ''), '.pdf')).toBe(false)
    expect(acceptsFile(file('photo.heic', ''), '.heic,.heif')).toBe(true)
  })
  it('takes a file that matches any token, whatever the case and spacing', () => {
    expect(acceptsFile(file('PHOTO.JPG', 'IMAGE/JPEG'), ' image/png , .PDF, image/jpeg ')).toBe(true)
    expect(acceptsFile(file('PHOTO.JPG', ''), '.jpg')).toBe(true)
    expect(acceptsFile(file('a.txt', 'text/plain'), 'image/*, .pdf')).toBe(false)
  })
})

describe('partitionFiles', () => {
  const a = file('a.png', 'image/png', 100)
  const b = file('b.png', 'image/png', 200)
  const c = file('c.txt', 'text/plain', 5)
  const big = file('big.png', 'image/png', 5000)

  it('takes everything for a multiple drop with no limits', () => {
    expect(partitionFiles([a, b, c], { multiple: true })).toEqual({ accepted: [a, b, c], rejected: [] })
  })
  it('rejects a file of the wrong type as `type`', () => {
    expect(partitionFiles([a, c], { accept: 'image/*', multiple: true })).toEqual({ accepted: [a], rejected: [{ file: c, reason: 'type' }] })
  })
  it('rejects a file over maxBytes as `size`, and one exactly at it passes', () => {
    expect(partitionFiles([a, big], { maxBytes: 1000, multiple: true })).toEqual({ accepted: [a], rejected: [{ file: big, reason: 'size' }] })
    expect(partitionFiles([a], { maxBytes: 100 }).accepted).toEqual([a])
  })
  it('reports the type before the size for a file that fails both', () => {
    const bigText = file('big.txt', 'text/plain', 5000)
    expect(partitionFiles([bigText], { accept: 'image/*', maxBytes: 10, multiple: true }).rejected).toEqual([{ file: bigText, reason: 'type' }])
  })
  it('takes the first file that passes when multiple is off and rejects the rest as `too-many`', () => {
    expect(partitionFiles([a, b])).toEqual({ accepted: [a], rejected: [{ file: b, reason: 'too-many' }] })
    expect(partitionFiles([a, b], { multiple: false }).accepted).toEqual([a])
  })
  it('does not spend the single place on a file that was rejected', () => {
    expect(partitionFiles([c, big, a, b], { accept: 'image/*', maxBytes: 1000 })).toEqual({
      accepted: [a],
      rejected: [
        { file: c, reason: 'type' },
        { file: big, reason: 'size' },
        { file: b, reason: 'too-many' },
      ],
    })
  })
  it('takes a list with no files', () => {
    expect(partitionFiles([], { accept: 'image/*' })).toEqual({ accepted: [], rejected: [] })
  })
})
