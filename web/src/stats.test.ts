import { expect, test } from 'vitest'
import { label, onTimeRisk } from './stats'
test('formats risk and status', () => {
  expect(onTimeRisk(0.456)).toBe('46%')
  expect(onTimeRisk(null)).toBe('—')
  expect(label('in_transit')).toBe('in transit')
})
