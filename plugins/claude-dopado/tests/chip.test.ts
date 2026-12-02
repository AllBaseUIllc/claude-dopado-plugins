import { test, expect } from 'claude-code/testing'

const PROPS = { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 120, scroll: undefined } as never

// Sin datos todavía: el chip dice «activo». Lo que importa acá es que cada superficie acepte el dibujo (la pastilla en la app).
for (const surface of ['terminal', 'desktop'] as const) {
  test(`el chip se dibuja en ${surface}`, async $ => {
    const ui = await $.ui.mount({ plugin: 'claude-dopado', surface, component: 'AbovePrompt', props: PROPS })
    const arbol = await ui.drawn()
    console.log(surface, JSON.stringify(arbol))
    expect(JSON.stringify(arbol)).toContain('Claude Dopado')
  })
}
