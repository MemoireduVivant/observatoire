// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Correctif D-S37 de `backlog-bandeau-5` (AC12 bis) : le « Tout effacer » de section quitte la page
 * en `lateral` (à partir de 1024 px) et rejoint l'arbre du bandeau latéral, et lui seul.
 *
 * ⚠️ Mode d'échec muet : un hôte qui oublierait de passer `onToutEffacer` à `SommaireDuBandeau`
 * laisserait la page sans aucun « Tout effacer » de section à partir de 1024 px (la rangée de la page
 * est cachée) ; aucun test de rendu de l'hôte ne le verrait. À l'inverse, le menu ou le panneau qui le
 * passeraient à `ListeSommaire` ajouteraient un bouton que la story exclut.
 *
 * ⛔ Les commentaires sont découpés avant lecture (`@/test/stripComments`).
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const lire = (rel: string) => stripComments(fs.readFileSync(path.join(process.cwd(), rel), 'utf8'))

const HOTES = [
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
  'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
]

describe('« Tout effacer » de section : l’arbre du bandeau latéral seulement', () => {
  it('chaque hôte passe le masquerStats de son store au sommaire du bandeau latéral', () => {
    for (const rel of HOTES) {
      const montages = lire(rel).match(/<SommaireDuBandeau\b[^>]*\/>/g) ?? []
      expect(montages, rel).toHaveLength(1)
      expect(montages[0], rel).toMatch(/onToutEffacer=\{masquerStats\}/)
    }
  })

  it('le menu et le panneau ne le passent pas à la liste', () => {
    for (const rel of ['src/components/navigation/MenuPage.tsx', 'src/components/navigation/SectionTOC.tsx']) {
      expect(lire(rel), rel).not.toMatch(/onToutEffacer/)
    }
  })
})
