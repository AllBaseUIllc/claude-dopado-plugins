import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Ahorro, Conexion } from '../types'

// Lo mismo que cuenta ahorro.py / ahorro.ps1 (src/lib/mcp/ahorro.ts): un json por conversación con { meses: { 'AAAA-MM': [tokens, usd] } }.
const ahorro = atom({ plugin: 'claude-dopado', key: 'ahorro' } as const, null)
const conexion = atom({ plugin: 'claude-dopado', key: 'conexion' } as const, 'sin-saber')

const miles = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const dinero = (v: number) => (v < 100 ? `US$ ${v.toFixed(2).replace('.', ',')}` : `US$ ${miles(v)}`)
const tokensTxt = (t: number) => (t >= 1e6 ? `${(t / 1e6).toFixed(1).replace('.', ',')} M` : miles(t))
// Lo que ahorra Claude Dopado, medido el 2/12/2026 con las mismas tareas con y sin Dopado (banco de Allbase, costo a
// precio de la API): 9 a 23 % menos, 15 % de promedio. Lo que gastó tu Claude es lo que habría gastado sin Dopado menos
// ese 15 %; la diferencia es lo que te ahorró. Es una estimación y el chip lo dice.
const DOPADO = 0.15
const ahorrado = (v: number) => (v * DOPADO) / (1 - DOPADO)

async function contar($: EngineInterface) {
  // La carpeta de Claude Code de la persona: la de CLAUDE_CONFIG_DIR si la usa, si no ~/.claude.
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}/.claude`
  const base = `${config.replace(/\\/g, '/')}/allbase`
  const hoy = new Date(await $.clock.now())
  const mes = hoy.toISOString().slice(0, 7)
  const antes = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
  let tokens = 0
  let usd = 0
  let usdAntes = 0
  let plan: number | null = null
  try {
    for (const f of await $.fs.list(`${base}/ahorro`)) {
      if (!f.name.endsWith('.json')) continue
      const d = JSON.parse(await $.fs.read(`${base}/ahorro/${f.name}`))
      const [t, u] = d?.meses?.[mes] ?? [0, 0]
      tokens += t
      usd += u
      usdAntes += d?.meses?.[antes]?.[1] ?? 0
    }
  } catch {}
  try {
    plan = JSON.parse(await $.fs.read(`${base}/config.json`)).plan_usd ?? null
  } catch {}
  const valor: Ahorro = { tokens, usd, usdAntes, mesAntes: Number(antes.slice(5)) - 1, plan }
  await update($, ahorro, () => valor)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await contar($)
    // Una lectura chica del conector: si responde sin error, está conectado. No gasta tokens del modelo.
    // Al abrir, el conector todavía se está conectando: se reintenta cada 5 s durante un minuto.
    let intentos = 0
    const tic = $.clock.every(5000, async () => {
      intentos += 1
      const r = await $.mcp.call('allbase', 'ver_cuentas').catch((err: unknown) => ({ isError: true, err }))
      const ok = !r.isError
      if (ok || intentos >= 12) {
        tic.cancel()
        await update($, conexion, (): Conexion => (ok ? 'conectado' : 'sin-conectar'))
        if (!ok) $.ui.log(`claude-dopado: allbase no respondió: ${JSON.stringify(r).slice(0, 300)}`)
      }
    })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    await contar($)
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const a = await read($, ahorro)
    const c = await read($, conexion)
    const { Box, Text } = $.ui.resolve(e)
    // Lo que te ahorró Dopado este mes, en tokens y a precio de la API (estimado con el promedio medido).
    let cifra = 'activo'
    if (a && a.tokens > 0) cifra = `te ahorró ~${tokensTxt(ahorrado(a.tokens))} tokens este mes (~${dinero(ahorrado(a.usd))}, estimado)`
    const estado = c === 'sin-saber' ? null : c === 'conectado' ? 'Allbase conectado' : 'Allbase sin conectar: escribe /mcp'
    const colorEstado = c === 'conectado' ? '#3ee08e' : '#f1c66e'

    // En la terminal, un renglón de texto. En la app (y en VS Code), una pastilla con los colores de Claude Dopado.
    if (e.surface === 'terminal') {
      return (
        <Box>
          <Text color="#f1c66e" bold>Claude Dopado</Text>
          <Text> · {cifra}</Text>
          {estado ? <Text color={colorEstado}> · {estado}</Text> : null}
        </Box>
      )
    }
    return (
      <Box flexDirection="row" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1} paddingX={1} borderStyle="round" borderColor="#403526" backgroundColor="#201b15">
          <Text color="#f1c66e" bold>Claude Dopado</Text>
          <Text color="#f5eee4">{cifra}</Text>
        </Box>
        {estado ? (
          <Box flexDirection="row" alignItems="center" paddingX={1} borderStyle="round" borderColor="#403526" backgroundColor="#201b15">
            <Text color={colorEstado}>● {estado}</Text>
          </Box>
        ) : null}
      </Box>
    )
  })
}
