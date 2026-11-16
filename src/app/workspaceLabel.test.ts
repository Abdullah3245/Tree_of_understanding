import { describe, expect, it } from 'vitest'
import { workspaceLabel } from '@/app/workspaceLabel'

describe('workspaceLabel', () => {
  it('drops a file count the workspace name already carries, so the bar says it once', () => {
    expect(workspaceLabel('Scale test · 583 files')).toBe('Scale test')
    expect(workspaceLabel('Scale test · 1,083 files')).toBe('Scale test')
    expect(workspaceLabel('Sample workspace')).toBe('Sample workspace')
    expect(workspaceLabel('CS 2100 · Week 3')).toBe('CS 2100 · Week 3')
  })
})
