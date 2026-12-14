// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « Doc = table » (story `backlog-sensibilite-2`, AC7) : `docs/diffusion/correspondance-sinp.md`
 * est exactement le rendu de la table. Si ce test rougit, relancer
 * `npx tsx scripts/sensibilite/generer_doc_correspondance.ts`, jamais éditer la doc.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { CORRESPONDANCE_SINP, VERSION_CORRESPONDANCE } from '../correspondance'
import { empreinteCorrespondance } from '../correspondanceEmpreinte'
import { CHEMIN_DOC_CORRESPONDANCE, LIBELLES_SINP, rendreDocCorrespondance } from '../correspondanceDoc'

const RACINE = path.resolve(__dirname, '../../../..')
const doc = fs.readFileSync(path.join(RACINE, CHEMIN_DOC_CORRESPONDANCE), 'utf8')

describe('doc de la correspondance SINP', () => {
  it('égale le rendu de la table', () => {
    expect(doc).toBe(rendreDocCorrespondance())
  })

  it('ouvre sur la règle du repli prudent', () => {
    const premiereLigneDeTexte = doc.split('\n').filter((l) => l.trim() && !l.startsWith('#'))[0]
    expect(premiereLigneDeTexte).toBe('**Tout niveau inconnu, absent ou mal formé donne `non_diffuse`.**')
  })

  it('porte une ligne par code de la table et l’empreinte courante', () => {
    for (const [code, { grain }] of CORRESPONDANCE_SINP) {
      expect(doc).toMatch(new RegExp(`^\\| \`${code}\` \\|.*\\| \`${grain}\` \\|`, 'm'))
    }
    expect(doc).toContain(empreinteCorrespondance())
  })

  it('épingle l’empreinte de la version 1 : toute ligne changée impose de monter VERSION_CORRESPONDANCE', () => {
    // Si ce test rougit, changer la table SANS monter la version est interdit : monter
    // VERSION_CORRESPONDANCE, ajouter la ligne à HISTORIQUE_CORRESPONDANCE, puis épingler la nouvelle empreinte.
    expect(VERSION_CORRESPONDANCE).toBe(1)
    expect(empreinteCorrespondance()).toBe('d0289972bf556151b3d4325e6dbe09a606bd2a7beb800e36d727fb42f960276a')
  })

  it('reprend mot pour mot les libellés figés en commentaire de correspondance.ts', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../correspondance.ts'), 'utf8')
    expect(Object.keys(LIBELLES_SINP).sort()).toEqual([...CORRESPONDANCE_SINP.keys()].sort())
    for (const { libelle, statut } of Object.values(LIBELLES_SINP)) {
      expect(source).toContain(`« ${libelle} » (${statut}`)
    }
  })

  it('n’emploie pas le tiret cadratin comme ponctuation', () => {
    expect(doc).not.toMatch(/ — /)
  })
})
