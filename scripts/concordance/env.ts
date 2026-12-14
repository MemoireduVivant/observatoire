// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Charge `.env.local` façon maison (patron de `scripts/golden_comptage_obs_distinctes.ts`).
 *
 * ⛔ Importé EN PREMIER par `run.ts` : `src/lib/dbSchema.ts` lit `DB_SCHEMA` au chargement du
 * module, donc `vm()` et `getTerritoireConfig()` figeraient le schéma par défaut si `.env.local`
 * était lu après eux. Une variable déjà présente dans l'environnement n'est jamais écrasée.
 */
import fs from 'fs'
import path from 'path'

const envPath = path.join(__dirname, '..', '..', '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim().replace(/^export\s+/, '')
    const brut = t.slice(i + 1).trim()
    // Comme le lecteur de Next : une valeur NON quotée perd son commentaire de fin de ligne
    // (`DB_SCHEMA=web   # …`), sinon `vm()` construirait un schéma faux en silence.
    const v = /^["']/.test(brut) ? brut.replace(/^(["'])(.*)\1.*$/, '$2') : brut.replace(/\s+#.*$/, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}
