import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildSection,
  expectSection,
  gather,
  insertSection,
  main,
  parseFragment,
  readFragments,
  sectionBody,
} from './gather-changelog.mjs'

const CHANGELOG = `# Changelog

Intro.

## [Unreleased]

## [0.26.0] - 2026-12-21

Lead.

### Added

- Old entry.
`

let root
const write = (name, text) => {
  fs.mkdirSync(path.join(root, 'changelog.d'), { recursive: true })
  fs.writeFileSync(path.join(root, 'changelog.d', name), text)
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-'))
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), CHANGELOG)
  fs.writeFileSync(path.join(root, 'package.json'), '{ "version": "0.27.0" }\n')
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('parseFragment', () => {
  it('reads each heading with its text as written', () => {
    const sections = parseFragment('### Added\n\n- **A (#1).** One.\n\n  More.\n\n### Fixed\n\n- B.\n', 'f.md')
    expect([...sections.keys()]).toEqual(['Added', 'Fixed'])
    expect(sections.get('Added')).toBe('- **A (#1).** One.\n\n  More.')
  })

  it('does not take a ### line in a code fence for a heading', () => {
    const sections = parseFragment('### Added\n\n- A:\n\n  ```md\n  ### Changed\n  ```\n', 'f.md')
    expect([...sections.keys()]).toEqual(['Added'])
  })

  it('closes a fence only with a bare run at least as long as the opener', () => {
    const text = '### Added\n\n- A:\n\n  ````md\n  ```\n  ### Changed\n  ```\n  ````\n\n- B.\n'
    expect([...parseFragment(text, 'f.md').keys()]).toEqual(['Added'])
  })

  it('does not take inline code that starts a line for a fence', () => {
    const sections = parseFragment('### Added\n\n```inline``` is code.\n\n### Fixed\n\n- B.\n', 'f.md')
    expect([...sections.keys()]).toEqual(['Added', 'Fixed'])
  })

  it.each([
    ['text before the first heading', 'Intro\n### Added\n\n- A.\n', /text before/],
    ['an unknown heading', '### Misc\n\n- A.\n', /unknown heading "### Misc"/],
    ['a repeated heading', '### Added\n\n- A.\n\n### Added\n\n- B.\n', /appears twice/],
    ['an empty heading', '### Added\n\n### Fixed\n\n- B.\n', /"### Added" has no entry/],
    ['no heading', '\n', /no "### " heading/],
    ['an open fence', '### Added\n\n```\n- A.\n', /never closed/],
  ])('rejects %s', (_, text, message) => {
    expect(() => parseFragment(text, 'f.md')).toThrow(message)
  })
})

describe('readFragments', () => {
  it('orders by issue number, not by name, and skips the README', () => {
    write('README.md', 'How to write one.\n')
    write('9-nine.md', '### Added\n\n- Nine.\n')
    write('10-ten.md', '### Added\n\n- Ten.\n')
    write('2-two.md', '### Added\n\n- Two.\n')
    expect(readFragments(path.join(root, 'changelog.d')).map((f) => f.name)).toEqual([
      '2-two.md',
      '9-nine.md',
      '10-ten.md',
    ])
  })

  it('rejects a name that is not <issue>-<slug>.md', () => {
    write('notes.md', '### Added\n\n- A.\n')
    expect(() => readFragments(path.join(root, 'changelog.d'))).toThrow(/notes\.md: a fragment is named/)
  })

  it('is empty when there is no directory', () => {
    expect(readFragments(path.join(root, 'nope'))).toEqual([])
  })
})

describe('buildSection', () => {
  it('merges the same heading across fragments in canonical order', () => {
    write('20-b.md', '### Fixed\n\n- B fix.\n\n### Added\n\n- B add.\n')
    write('5-a.md', '### Changed\n\n- A change.\n\n### Added\n\n- A add.\n')
    const section = buildSection(readFragments(path.join(root, 'changelog.d')), '0.27.0', '2027-01-05')
    expect(section).toBe(
      [
        '## [0.27.0] - 2027-01-05',
        '### Added',
        '- A add.\n\n- B add.',
        '### Changed',
        '- A change.',
        '### Fixed',
        '- B fix.',
      ].join('\n\n') + '\n',
    )
  })
})

describe('insertSection', () => {
  it('puts the section between [Unreleased] and the last release', () => {
    const out = insertSection(CHANGELOG, '## [0.27.0] - 2027-01-05\n\n### Added\n\n- New.\n')
    expect(out).toBe(
      CHANGELOG.replace(
        '## [Unreleased]\n\n',
        '## [Unreleased]\n\n## [0.27.0] - 2027-01-05\n\n### Added\n\n- New.\n\n',
      ),
    )
  })

  it('refuses text under [Unreleased]', () => {
    expect(() => insertSection(CHANGELOG.replace('## [Unreleased]\n', '## [Unreleased]\n\n- Stray.\n'), 'x\n')).toThrow(
      /text under "## \[Unreleased\]"/,
    )
  })

  it('refuses a changelog with no [Unreleased]', () => {
    expect(() => insertSection('# Changelog\n', 'x\n')).toThrow(/no "## \[Unreleased\]"/)
  })
})

describe('gather', () => {
  it('writes the section, deletes the fragments and keeps the README', () => {
    write('README.md', 'How.\n')
    write('3-c.md', '### Added\n\n- C.\n')
    write('1-a.md', '### Added\n\n- A.\n\n### Removed\n\n- A gone.\n')
    const { files } = gather({ root, version: '0.27.0', date: '2027-01-05' })
    expect(files).toEqual(['1-a.md', '3-c.md'])
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['README.md'])
    const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')
    expect(changelog).toContain(
      '## [Unreleased]\n\n## [0.27.0] - 2027-01-05\n\n### Added\n\n- A.\n\n- C.\n\n### Removed\n\n- A gone.\n\n## [0.26.0]',
    )
    // The release workflow takes the body between "## [0.27.0]" and the next "## [".
    const notes = changelog.split(/^## \[0\.27\.0\].*\n/m)[1].split(/^## \[/m)[0]
    expect(notes).toContain('- C.')
    expect(notes).not.toContain('Old entry')
  })

  it('leaves everything alone on a dry run and on a check', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    gather({ root, version: '0.27.0', date: '2027-01-05', dryRun: true })
    gather({ root, version: '0.27.0', date: '2027-01-05', check: true })
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG)
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['1-a.md'])
  })

  it('writes nothing when a fragment is invalid', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    write('2-b.md', '### Nope\n\n- B.\n')
    expect(() => gather({ root, version: '0.27.0', date: '2027-01-05' })).toThrow(/unknown heading/)
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG)
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['1-a.md', '2-b.md'])
  })

  it('names the recovery when a fragment cannot be deleted', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    const unlink = vi.spyOn(fs, 'unlinkSync').mockImplementation(() => {
      throw new Error('EACCES')
    })
    try {
      expect(() => gather({ root, version: '0.27.0', date: '2027-01-05' })).toThrow(/git checkout CHANGELOG\.md/)
    } finally {
      unlink.mockRestore()
    }
  })

  it('refuses a version that already has a section, and an empty changelog.d', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    expect(() => gather({ root, version: '0.26.0', date: '2027-01-05' })).toThrow(/already has a section for 0\.26\.0/)
    fs.unlinkSync(path.join(root, 'changelog.d', '1-a.md'))
    expect(() => gather({ root, version: '0.27.0', date: '2027-01-05' })).toThrow(/nothing to gather/)
  })
})

describe('sectionBody', () => {
  it('returns the text up to the next section', () => {
    expect(sectionBody(CHANGELOG, '0.26.0')).toBe('\nLead.\n\n### Added\n\n- Old entry.\n')
    const two = CHANGELOG.replace('## [0.26.0]', '## [0.27.0] - 2027-01-05\n\n### Fixed\n\n- New.\n\n## [0.26.0]')
    expect(sectionBody(two, '0.27.0')).toBe('\n### Fixed\n\n- New.\n\n')
  })

  it('is null when the version has no heading', () => {
    expect(sectionBody(CHANGELOG, '0.27.0')).toBeNull()
    expect(sectionBody('Mentions ## [0.27.0] mid-line.\n', '0.27.0')).toBeNull()
  })

  it('matches the whole version, not a longer one', () => {
    const changelog = CHANGELOG.replace('## [0.26.0]', '## [0.26.10]')
    expect(sectionBody(changelog, '0.26.1')).toBeNull()
    expect(sectionBody(changelog, '0.26.10')).toContain('Old entry')
    // The dots are literal: 0x26y0 is not 0.26.0.
    expect(sectionBody(CHANGELOG.replace('0.26.0', '0x26y0'), '0.26.0')).toBeNull()
  })
})

describe('expectSection', () => {
  it('passes when CHANGELOG.md has the section with entries', () => {
    expect(() => expectSection({ root, version: '0.26.0' })).not.toThrow()
  })

  it('fails, with the recovery, when the version has no section', () => {
    expect(() => expectSection({ root, version: '0.27.1' })).toThrow(
      /no "## \[0\.27\.1\]" section.*stub.*nothing has published.*git tag -d v0\.27\.1 && git push origin :refs\/tags\/v0\.27\.1/,
    )
    // Gathering again would release whatever merged since under this version.
    expect(() => expectSection({ root, version: '0.27.1' })).not.toThrow(/run npm run changelog/)
  })

  it('fails when the section has no entries', () => {
    fs.writeFileSync(path.join(root, 'CHANGELOG.md'), CHANGELOG.replace('## [0.26.0] - 2026-12-21', '## [0.26.1]\n\n## [0.26.0] - 2026-12-21'))
    expect(() => expectSection({ root, version: '0.26.1' })).toThrow(/"## \[0\.26\.1\]" heading with nothing under it/)
  })
})

describe('main --expect-none', () => {
  it('passes when no fragment is left', () => {
    write('README.md', 'How.\n')
    const out = []
    main(['--expect-none'], { root, print: (text) => out.push(text) })
    expect(out.join('')).toContain('no fragments left')
  })

  it('fails naming the fragments left, with the recovery after a pushed tag', () => {
    write('3-c.md', '### Added\n\n- C.\n')
    write('1-a.md', '### Added\n\n- A.\n')
    expect(() => main(['--expect-none'], { root, print: () => {} })).toThrow(
      /1-a\.md, 3-c\.md not gathered: run npm run changelog.*already pushed, nothing has published.*git tag -d vX\.Y\.Z/,
    )
    // package.json can still name the previous release before the tag is checked against it: the
    // message must not tell anyone to delete that tag.
    fs.writeFileSync(path.join(root, 'package.json'), '{ "version": "0.26.0" }\n')
    expect(() => main(['--expect-none'], { root, print: () => {} })).toThrow(/^(?!.*v0\.26\.0)/s)
  })
})

describe('main --expect-section', () => {
  it('passes for a gathered version', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    main(['0.27.0', '--date', '2027-01-05'], { root, print: () => {} })
    const out = []
    main(['--expect-section', '0.27.0'], { root, print: (text) => out.push(text) })
    expect(out.join('')).toContain('has a section for 0.27.0')
  })

  it('fails when a tag is bumped past the gathered version', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    main(['0.27.0', '--date', '2027-01-05'], { root, print: () => {} })
    fs.writeFileSync(path.join(root, 'package.json'), '{ "version": "0.27.1" }\n')
    // --expect-none passes (nothing is left), which is why --expect-section exists.
    expect(() => main(['--expect-none'], { root, print: () => {} })).not.toThrow()
    expect(() => main(['--expect-section', '0.27.1'], { root, print: () => {} })).toThrow(/no "## \[0\.27\.1\]" section/)
  })

  it('needs a version', () => {
    expect(() => main(['--expect-section'], { root, print: () => {} })).toThrow(/--expect-section needs a version/)
  })

  it('rejects a value that is not a version', () => {
    expect(() => main(['--expect-section', 'v0.27.0'], { root, print: () => {} })).toThrow(/"v0\.27\.0" is not a version/)
  })

  it('rejects options it does not use', () => {
    for (const extra of [['0.27.0'], ['--date', '2027-01-05'], ['--dry-run'], ['--check']]) {
      expect(() => main(['--expect-section', '0.26.0', ...extra], { root, print: () => {} })).toThrow(/take no version/)
    }
    expect(() => main(['--expect-none', '--dry-run'], { root, print: () => {} })).toThrow(/take no version/)
  })

  it('does not write anything', () => {
    main(['--expect-section', '0.26.0'], { root, print: () => {} })
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG)
  })
})

describe('main --check', () => {
  it('validates the fragments and writes nothing', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    const out = []
    main(['--check'], { root, print: (text) => out.push(text) })
    expect(out.join('')).toBe('changelog.d: 1 fragment(s) valid\n')
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG)
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['1-a.md'])
  })

  it('fails on an invalid fragment', () => {
    write('1-a.md', '### Nope\n\n- A.\n')
    expect(() => main(['--check'], { root, print: () => {} })).toThrow(/1-a\.md: unknown heading/)
  })
})

describe('main options', () => {
  it("gathers for package.json's version, dated today", () => {
    write('1-a.md', '### Added\n\n- A.\n')
    const out = []
    main([], { root, print: (text) => out.push(text) })
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toMatch(/^## \[0\.27\.0\] - \d{4}-\d{2}-\d{2}$/m)
    expect(out.join('')).toBe('CHANGELOG.md: added ## [0.27.0] from 1 fragment(s); deleted 1-a.md\n')
  })

  it('takes a version and a --date', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    main(['--date', '2027-01-05', '1.0.0-rc.1'], { root, print: () => {} })
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toContain('## [1.0.0-rc.1] - 2027-01-05\n')
  })

  it('prints the section and writes nothing with --dry-run', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    const out = []
    main(['--dry-run', '--date', '2027-01-05'], { root, print: (text) => out.push(text) })
    expect(out.join('')).toBe('## [0.27.0] - 2027-01-05\n\n### Added\n\n- A.\n')
    expect(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG)
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['1-a.md'])
  })

  it('rejects an unknown option', () => {
    expect(() => main(['--expect-nothing'], { root, print: () => {} })).toThrow(/unknown option --expect-nothing/)
  })

  it('rejects --date without a value', () => {
    expect(() => main(['--date'], { root, print: () => {} })).toThrow(/--date needs a value/)
  })

  it('rejects a malformed version and a malformed date', () => {
    write('1-a.md', '### Added\n\n- A.\n')
    expect(() => main(['0.27'], { root, print: () => {} })).toThrow(/"0\.27" is not a version/)
    expect(() => main(['--date', '05/01/2027'], { root, print: () => {} })).toThrow(/"05\/01\/2027" is not a date/)
    expect(fs.readdirSync(path.join(root, 'changelog.d'))).toEqual(['1-a.md'])
  })
})

describe('release.yml', () => {
  it('runs both changelog guards in the test job, ahead of the release job', () => {
    const workflow = fs.readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8')
    const releaseJob = workflow.indexOf('\n  release:')
    const testJob = workflow.slice(0, releaseJob)
    expect(releaseJob).toBeGreaterThan(0)
    expect(testJob).toContain('run: node scripts/gather-changelog.mjs --expect-none\n')
    expect(testJob).toContain('run: node scripts/gather-changelog.mjs --expect-section "${GITHUB_REF_NAME#v}"\n')
    expect(workflow.slice(releaseJob)).not.toContain('--expect-')
    expect(workflow.slice(releaseJob)).toMatch(/needs: \[test\]/)
  })
})
