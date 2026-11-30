import { expect, test } from 'claude-code/testing'

import { isBossFile, withBoss, baseName, buildTitle, projectDir, tildePath, cut, isInteractive, platformOf, projectName, setTitleArgv, topicOf } from './title'

test('control characters never reach the title', () => {
  expect(buildTitle('proj', 'a\u001b]0;evil\u0007b\nc')).toBe('proj · a ]0;evil b c')
  expect(buildTitle('pro\u0007j')).toBe('pro j')
})

test('topic is capped at 40 chars and the title at 80', () => {
  const t = topicOf('x'.repeat(100))!
  expect([...t].length).toBe(40)
  expect(t.endsWith('…')).toBe(true)
  expect([...buildTitle('p'.repeat(100), 'topic')].length).toBeLessThanOrEqual(80)
  expect(cut('abc', 5)).toBe('abc')
})

test('topic comes from the first real line, skips slash commands and markdown noise', () => {
  expect(topicOf('## Fix the login bug\nmore')).toBe('Fix the login bug')
  expect(topicOf('```\ncode\n```\nreal')).toBe('code')
  expect(topicOf('/gaming-on 2')).toBeUndefined()
  expect(topicOf('   \n  ')).toBeUndefined()
  expect(topicOf('look at https://example.com/a now')).toBe('look at now')
})

test('title is only the project before there is a topic', () => {
  expect(buildTitle('claude-sync-data')).toBe('claude-sync-data')
})

test('project: git toplevel, else folder, worktrees belong to their repo', () => {
  expect(projectName('C:\\Users\\m\\Projects\\app\\src', 'C:/Users/m/Projects/app\n')).toBe('app')
  expect(projectName('/home/m/work/thing')).toBe('thing')
  expect(projectName('C:\\p\\repo\\.worktrees\\feat', 'C:/p/repo/.worktrees/feat')).toBe('repo')
  expect(projectName('/')).toBe('claude')
  expect(baseName('/a/b/')).toBe('b')
})

test('platform selection and argv', () => {
  expect(platformOf('Windows_NT')).toBe('windows')
  expect(platformOf(undefined)).toBe('posix')
  const win = setTitleArgv('windows', "it's · ok")
  expect(win[0]).toBe('powershell')
  expect(win[win.length - 1]).toBe("[Console]::Title = 'it''s · ok'")
  const mac = setTitleArgv('posix', 'p · t')
  expect(mac.slice(0, 2)).toEqual(['sh', '-c'])
  expect(mac[2]).toContain('/dev/tty')
  expect(mac[4]).toBe('p · t')
})

test('only top-level interactive sessions get a title', () => {
  expect(isInteractive({})).toBe(true)
  expect(isInteractive({ smParent: 'abc' })).toBe(false)
  expect(isInteractive({ childSession: '1' })).toBe(false)
})

test('title keeps "<project> · <folder>" first, the topic gives way', () => {
  expect(tildePath('/Users/me/Projects/app', '/Users/me')).toBe('~/Projects/app')
  expect(tildePath('C:\\Users\\me\\app\\', 'C:\\Users\\me')).toBe('~/app')
  expect(buildTitle('app', undefined, '~/Projects/app')).toBe('app · ~/Projects/app')
  expect(buildTitle('app', 'fix the bug', '~/Projects/app')).toBe('app · ~/Projects/app · fix the bug')
  const long = buildTitle('app', 'x'.repeat(60), '~/Projects/app')
  expect(long.startsWith('app · ~/Projects/app · ')).toBe(true)
  expect([...long].length).toBeLessThanOrEqual(80)
  const deep = '~/' + 'd'.repeat(90)
  expect(buildTitle('app', 'topic', deep)).toBe(`app · ${deep}`)
  expect(projectDir('/r/app/.worktrees/b/sub')).toBe('/r/app')
  expect(projectDir('/r/app/sub', '/r/app\n')).toBe('/r/app')
})

test('set-title script finds the claude tty when the hook has none', () => {
  const argv = setTitleArgv('posix', 'app · ~/app')
  expect(argv[2]).toContain('ps -o tty=')
  expect(argv[4]).toBe('app · ~/app')
})

test('boss marker comes from boss.json and only for the boss session', () => {
  const file = JSON.stringify({ sessionId: 'abc', cwd: '/x', since: 1 })
  expect(isBossFile(file, 'abc')).toBe(true)
  expect(isBossFile(file, 'other')).toBe(false)
  expect(isBossFile('', 'abc')).toBe(false)
  expect(isBossFile('{bad', 'abc')).toBe(false)
  expect(withBoss('p · ~/p · t', true)).toBe('◆ BOSS · p · ~/p · t')
  expect(withBoss('p', false)).toBe('p')
})
