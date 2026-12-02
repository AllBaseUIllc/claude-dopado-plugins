export type Ahorro = { tokens: number; usd: number; usdAntes: number; mesAntes: number; plan: number | null }
export type Conexion = 'conectado' | 'sin-conectar' | 'sin-saber'

declare module 'claude-code' {
  interface PluginState {
    'claude-dopado': { ahorro: Ahorro | null; conexion: Conexion }
  }
}
