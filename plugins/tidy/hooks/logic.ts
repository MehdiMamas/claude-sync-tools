// Pure logic lives in ../bin/core.mjs so the hook and the CLI share one source.
// @ts-expect-error plain JS module
export { freedTodayMB, shouldWarn, warnLine } from '../bin/core.mjs'
