// Property tests (fast-check) for chat-links lineToMessage: a transcript line from disk can be anything.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import fc from 'fast-check'
import { lineToMessage, parseTranscript } from './render-core.mjs'

const NUM_RUNS = 500
const shapeOk = m => m === null || (['user', 'assistant'].includes(m.role) && typeof m.text === 'string' && Array.isArray(m.tools) && typeof m.at === 'string')

test('never throws on arbitrary strings', () => {
  fc.assert(fc.property(fc.string({ unit: 'binary' }), s => assert.ok(shapeOk(lineToMessage(s)))), { numRuns: NUM_RUNS })
})

test('never throws on arbitrary JSON values', () => {
  fc.assert(fc.property(fc.jsonValue(), v => assert.ok(shapeOk(lineToMessage(JSON.stringify(v))))), { numRuns: NUM_RUNS })
})

test('never throws on transcript-shaped entries with arbitrary content', () => {
  const entry = fc.record(
    {
      type: fc.constantFrom('user', 'assistant', 'system'),
      isSidechain: fc.boolean(),
      isMeta: fc.boolean(),
      timestamp: fc.string(),
      message: fc.record({ content: fc.oneof(fc.string(), fc.array(fc.jsonValue()), fc.jsonValue()) }, { requiredKeys: [] }),
    },
    { requiredKeys: ['type'] },
  )
  fc.assert(fc.property(entry, e => assert.ok(shapeOk(lineToMessage(JSON.stringify(e))))), { numRuns: NUM_RUNS })
})

test('a plain user text line comes back with its text (system reminders removed)', () => {
  fc.assert(
    fc.property(
      fc.string().filter(t => t.trim() && !/[<>]/.test(t) && t === t.trim()),
      t => {
        assert.equal(lineToMessage(JSON.stringify({ type: 'user', message: { content: t } }))?.text, t)
        const withReminder = JSON.stringify({ type: 'user', message: { content: `<system-reminder>x</system-reminder>${t}` } })
        assert.equal(lineToMessage(withReminder)?.text, t)
      },
    ),
    { numRuns: NUM_RUNS },
  )
})

test('parseTranscript never throws on arbitrary text', () => {
  fc.assert(fc.property(fc.string({ unit: 'binary' }), s => assert.ok(Array.isArray(parseTranscript(s)))), { numRuns: NUM_RUNS })
})
