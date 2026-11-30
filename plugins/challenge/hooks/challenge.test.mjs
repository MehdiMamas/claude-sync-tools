import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildContext, isChoicePrompt } from './challenge.mjs'

test('matches prompts that pick or start something', () => {
  for (const p of ['lets use vercel for hosting', 'start a new project for a car dealer site', 'which database should we use', 'go with supabase', 'deploy to cloudflare']) {
    assert.equal(isChoicePrompt(p), true, p)
  }
})

test('ignores ordinary work and task notifications', () => {
  for (const p of ['fix the login bug', 'run the tests', 'go with A', 'deploy to prod', '<task-notification>lets use vercel</task-notification>']) {
    assert.equal(isChoicePrompt(p), false, p)
  }
})

test('context asks for sources and a lettered decision', () => {
  const c = buildContext()
  assert.match(c, /sources/)
  assert.match(c, /lettered decision/)
})
