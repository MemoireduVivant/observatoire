// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Génère `docs/diffusion/correspondance-sinp.md` depuis la table de correspondance
 * (story `backlog-sensibilite-2`, AC7).
 *
 *   npx tsx scripts/sensibilite/generer_doc_correspondance.ts            # réécrit la doc
 *   npx tsx scripts/sensibilite/generer_doc_correspondance.ts --verifier # échoue si elle diffère
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { CHEMIN_DOC_CORRESPONDANCE, rendreDocCorrespondance } from '../../src/lib/sensibilite/correspondanceDoc'

const cible = path.resolve(__dirname, '..', '..', CHEMIN_DOC_CORRESPONDANCE)
const rendu = rendreDocCorrespondance()

if (process.argv.includes('--verifier')) {
  const actuel = existsSync(cible) ? readFileSync(cible, 'utf8') : ''
  if (actuel !== rendu) {
    console.error(`${CHEMIN_DOC_CORRESPONDANCE} diffère de la table : relancer sans --verifier.`)
    process.exit(1)
  }
  console.log(`${CHEMIN_DOC_CORRESPONDANCE} conforme à la table.`)
} else {
  mkdirSync(path.dirname(cible), { recursive: true })
  writeFileSync(cible, rendu)
  console.log(`${CHEMIN_DOC_CORRESPONDANCE} écrit.`)
}
