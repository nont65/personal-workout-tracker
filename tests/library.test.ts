import { describe, expect, it } from 'vitest'
import { createExamplePlan } from '../src/domain/example-plan'
import { changeLibrary, emptyPlan } from '../src/domain/library'
import { resolveSchedule } from '../src/domain/schedule'
import type { PlanData, Target } from '../src/domain/types'

const newId = () => { throw new Error('Unexpected ID generation') }

function fixture() {
  const plan = createExamplePlan()
  return { plan, exercise: plan.exercises[0]!, template: plan.templates[0]!, item: plan.templates[0]!.phases.main[0]! }
}

describe('library', () => {
  it('starts with an unplanned library and validates exercise names and HTTPS URLs', () => {
    const { exercise } = fixture()
    const plan = emptyPlan()
    for (const invalid of ['http://example.com', 'not a URL']) {
      expect(() => changeLibrary(plan, { kind: 'save-exercise', mode: 'create', exercise: { ...exercise, mediaUrl: invalid } }, newId))
        .toThrow('HTTPS')
    }
    const updated = changeLibrary(plan, {
      kind: 'save-exercise', mode: 'create', exercise: { ...exercise, name: '  Example  ', mediaUrl: ' https://example.com/video ' },
    }, newId)
    expect(updated.exercises[0]).toMatchObject({ name: 'Example', mediaUrl: 'https://example.com/video' })
    expect(updated.scheduleVersions).toEqual([])
  })

  it('persists targets and supplied order, including a repeated exercise', () => {
    const { plan, template, item } = fixture()
    const targets: Target[] = [
      { mode: 'both', reps: 8, durationSeconds: 10 },
      { mode: 'reps', reps: 5 },
      { mode: 'duration', durationSeconds: 20 },
    ]
    const input = targets.map((target, index) => ({ ...item, target, id: 'item-' + index }))
    template.phases.main = input
    const updated = changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, newId)
    expect(updated.templates[0]?.phases.main).toEqual(input)
    template.phases.main[0] = { ...item, target: { mode: 'both', reps: 0, durationSeconds: 10 } }
    expect(() => changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, newId)).toThrow()
  })

  it('validates cardio zones and prevents changing the kind until zones are removed', () => {
    const { plan, template, exercise, item } = fixture()
    item.preferredZones = { min: 1, max: 2 }
    expect(() => changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, newId)).toThrow('โซน')
    exercise.kind = 'cardio'
    expect(changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, newId).templates[0])
      .toEqual(template)
    expect(() => changeLibrary(plan, {
      kind: 'save-exercise', mode: 'edit', exercise: { ...exercise, kind: 'movement' },
    }, newId)).toThrow(template.name)
    item.preferredZones = { min: 4, max: 2 }
    expect(() => changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, newId)).toThrow('โซน')
  })

  it('copies an archived template as active with independent prescription fields and shared exercise IDs', () => {
    const { plan, template, item } = fixture()
    template.archived = true
    let next = 0
    const updated = changeLibrary(plan, { kind: 'copy-template', id: template.id }, () => 'copy-' + ++next)
    const copy = updated.templates[1]!
    expect(copy).toMatchObject({ id: 'copy-1', archived: false })
    expect(copy.phases.main[0]).toMatchObject({ id: 'copy-2', exerciseId: item.exerciseId })
    const target = copy.phases.main[0]!.target
    if (target.mode === 'reps') target.reps = 19
    expect(item.target).toEqual({ mode: 'reps', reps: 5 })
  })

  it.each(['weekly', 'override'] as const)('archives a template with a %s reference and keeps it resolvable', (source) => {
    const { plan, template, exercise } = fixture()
    if (source === 'override') {
      plan.scheduleVersions = []
      plan.overrides = [{ date: '2026-12-02', assignment: { kind: 'template', templateId: template.id } }]
    }
    const archived = changeLibrary(plan, { kind: 'remove-template', id: template.id }, newId)
    const edited = changeLibrary(archived, {
      kind: 'save-template', mode: 'edit', template: { ...template, name: 'Edited' },
    }, newId)
    expect(resolveSchedule('2026-12-02', edited)).toMatchObject({ kind: 'template', source, template: { archived: true, name: 'Edited' } })
    expect(() => changeLibrary(archived, { kind: 'remove-exercise', id: exercise.id }, newId)).toThrow()
    expect(() => changeLibrary(archived, {
      kind: 'save-template', mode: 'edit', template: { ...template, phases: { warmup: [], main: [], cooldown: [] } },
    }, newId)).toThrow()
  })

  it('deletes an unassigned template, allowing its exercise to be deleted', () => {
    const { plan, template, exercise } = fixture()
    const unscheduled: PlanData = { ...plan, scheduleVersions: [] }
    const deleted = changeLibrary(unscheduled, { kind: 'remove-template', id: template.id }, newId)
    expect(deleted.templates).toEqual([])
    expect(changeLibrary(deleted, { kind: 'remove-exercise', id: exercise.id }, newId).exercises).toEqual([])
  })
})
