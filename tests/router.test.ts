import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { createAppRouter } from '../src/router'

describe('app router', () => {
  it('opens the plan editor for the date in the URL', async () => {
    const router = createAppRouter(createMemoryHistory())

    await router.push('/plan/day/2026-12-02')

    expect(router.currentRoute.value.name).toBe('plan-day')
    expect(router.currentRoute.value.params.date).toBe('2026-12-02')
  })

  it.each([
    ['/', 'today'],
    ['/today/exercises', 'daily-workout'],
    ['/workout', 'workout'],
    ['/history', 'history'],
    ['/settings', 'settings'],
    ['/plan', 'plan'],
    ['/plan/exercises', 'exercises'],
    ['/plan/exercises/new', 'exercise-new'],
    ['/plan/templates', 'templates'],
    ['/plan/templates/new', 'template-new'],
  ])('opens %s as %s', async (path, name) => {
    const router = createAppRouter(createMemoryHistory())

    await router.push(path)

    expect(router.currentRoute.value.name).toBe(name)
    expect(router.resolve({ name }).href).toBe(path)
  })
})
