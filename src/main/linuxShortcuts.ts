import { execFileSync } from 'node:child_process'
import type { ShortcutName } from '@shared/types'

/**
 * No Ubuntu com Wayland, apps não conseguem registrar atalhos globais. O caminho garantido é
 * criar atalhos personalizados nas configurações do GNOME, que rodam `lumen --gravar` etc.
 * (o comando chega ao Lumen que já está aberto).
 */
export const CLI_FLAGS: Record<ShortcutName, string> = {
  'toggle-bar': '--barra',
  'ask-screen': '--perguntar',
  suggest: '--sugerir',
  'toggle-listen': '--gravar',
  selection: '--texto'
}

/** Ação pedida na linha de comando (ex.: `lumen --gravar`). */
export function cliAction(argv: string[]): ShortcutName | null {
  const found = (Object.entries(CLI_FLAGS) as [ShortcutName, string][]).find(([, flag]) => argv.includes(flag))
  return found ? found[0] : null
}

const SCHEMA = 'org.gnome.settings-daemon.plugins.media-keys'
const BASE = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings'
const gs = (...args: string[]) => execFileSync('gsettings', args, { encoding: 'utf8', timeout: 5000 }).trim()
const quote = (v: string) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

/** O Lumen está num GNOME (Ubuntu) onde dá para criar atalhos do sistema? */
export function gnomeShortcutsAvailable(): boolean {
  if (process.platform !== 'linux' || !/gnome/i.test(process.env.XDG_CURRENT_DESKTOP ?? '')) return false
  try {
    gs('get', SCHEMA, 'custom-keybindings')
    return true
  } catch {
    return false
  }
}

/** "CommandOrControl+Shift+M" → "<Control><Shift>m" (formato do GNOME). */
export function toGnomeAccel(accel: string): string {
  const keys: Record<string, string> = { '\\': 'backslash', Return: 'Return', Enter: 'Return', Space: 'space', '/': 'slash', '.': 'period', ',': 'comma' }
  const parts = accel.split('+')
  const key = parts.pop()!
  const mods = parts
    .map((m) => ({ CommandOrControl: 'Control', CmdOrCtrl: 'Control', Control: 'Control', Ctrl: 'Control', Shift: 'Shift', Alt: 'Alt', Option: 'Alt', Super: 'Super' })[m])
    .filter(Boolean)
  return mods.map((m) => `<${m}>`).join('') + (keys[key] ?? key.toLowerCase())
}

/** Cria (ou atualiza) os atalhos do Lumen nas configurações de teclado do GNOME. */
export function installGnomeShortcuts(shortcuts: { name: ShortcutName; label: string; accel: string }[], execPath: string): void {
  const current = [...gs('get', SCHEMA, 'custom-keybindings').matchAll(/'([^']+)'/g)].map((m) => m[1])
  const ours = shortcuts.map((s) => `${BASE}/lumen-${s.name}/`)
  const all = [...current.filter((p) => !ours.includes(p)), ...ours]
  gs('set', SCHEMA, 'custom-keybindings', `[${all.map(quote).join(', ')}]`)
  for (const s of shortcuts) {
    const target = `${SCHEMA}.custom-keybinding:${BASE}/lumen-${s.name}/`
    gs('set', target, 'name', quote(`Lumen: ${s.label}`))
    gs('set', target, 'command', quote(`"${execPath}" ${CLI_FLAGS[s.name]}`))
    gs('set', target, 'binding', quote(toGnomeAccel(s.accel)))
  }
}
