// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-actions-tete-reglables` (AC8, AC14) : garde STATIQUE du câblage des boutons
 * de l'en-tête des fiches.
 *
 * ## Pourquoi une garde statique, et pas un test de rendu
 *
 * La décision « aucun bouton ⇒ aucune case d'actions » se prend au call-site : `FicheTete` rend sa
 * case (filet, segment peint à 1024 et plus) dès que `actions` est vrai, et une barre qui rendrait
 * `null` laisserait cette case vide. Monter `FicheEspeceContent` ou `FicheTaxonSupraContent` entier
 * pour le prouver tire tout le flux de données des fiches. Un call-site neuf qui passerait la barre
 * sans condition ne casserait rien de visible avec les défauts (les trois boutons) : seule une
 * instance qui a tout masqué verrait un cadre vide. Patron des gardes `*Cablage` de ce dossier.
 *
 * ## Ce qu'elle NE prouve pas
 *
 * Le rendu effectif : il est prouvé par `FicheShell.test.tsx` (aucune case sans `actions`) et par
 * les tests du résolveur (`ficheShareWorld.test.ts`).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '../..')

function fichiersTs(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__' || nom === 'node_modules') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTs(chemin))
    else if (/\.tsx?$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

const FICHIERS = fichiersTs(SRC).map((chemin) => ({
  rel: path.relative(SRC, chemin),
  code: stripComments(readFileSync(chemin, 'utf8')),
}))

describe('boutons de l’en-tête des fiches : câblage', () => {
  // Liste AUTO-DÉCOUVERTE : un call-site neuf est vu sans qu'on pense à l'ajouter.
  const callSites = FICHIERS.filter((f) => /<FicheActionsBarConnected\b/.test(f.code))

  it('les deux call-sites connus sont découverts', () => {
    expect(callSites.map((f) => f.rel).sort()).toEqual([
      'components/fiche-taxon/FicheEspeceContent.tsx',
      'components/fiche-taxon/FicheTaxonSupraContent.tsx',
    ])
  })

  it.each(callSites.map((f) => [f.rel, f.code]))(
    '%s : la barre n’est passée à `actions` que si au moins un bouton est réglé visible (AC8)',
    (_rel, code) => {
      expect(code).toMatch(/auMoinsUnBoutonTete\(getBoutonsTeteFiche\(shareConfig, betaFeatures\)\)/)
      expect(code).toMatch(/actions=\{avecActionsTete \? \(\s*<FicheActionsBarConnected\b/)
    },
  )

  it('`getBoutonsTeteFiche` est le seul lecteur de `share_config.fiche.boutons` (AC14)', () => {
    // L'écran admin écrit le champ (`panneau.boutons`), le schéma le valide, le noyau le définit.
    const AUTORISES = new Set([
      'lib/shareConfig.ts',
      'lib/fiches/ficheShareWorld.ts',
      'lib/adminSchemas.ts',
      'app/admin/partage/PartagePageClient.tsx',
    ])
    const lecteurs = FICHIERS
      .filter((f) => /\bfiche\??\.boutons\b|getShareConfig\(\s*'fiche'[^)]*\)\??\.boutons\b/.test(f.code))
      .map((f) => f.rel)
      .filter((rel) => !AUTORISES.has(rel))
    expect(lecteurs).toEqual([])
  })
})
