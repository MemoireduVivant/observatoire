// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou de veille sur `TAXON_LABELS_FR` (story
 * `backlog-titre-fiche-nom-vernaculaire`, AC6).
 *
 * POURQUOI CE TEST EXISTE. La story a établi que la fiche taxon supra n'a
 * **aucun** problème de longueur de titre : son H1 vient de
 * `translateTaxonLabel()` sur ce dictionnaire, dont les libellés mesurent
 * min 6 · p50 11 · max 18 caractères. C'est le seul chiffre de tout le dossier
 * qui soit transférable sans re-mesure — parce que ce dictionnaire est un
 * **module versionné du dépôt**, donc identique sur toutes les instances
 * **par construction**, et non une donnée de tenant.
 *
 * Conséquence : `TaxonTitreCard` n'a été touchée par aucune ligne de la story.
 * Le risque n'est pas dans le code, il est dans la DONNÉE — le jour où
 * quelqu'un enrichit ce seed par PR (c'est le régime prévu : « le stakeholder
 * scientifique de chaque instance complète en ajoutant des lignes ici ») avec
 * un libellé à rallonge, le H1 supra se met à déborder sans que rien ne
 * prévienne. Ce test casse alors, et il désigne le fichier — au lieu d'une
 * branche défensive qui ne se réveille jamais.
 *
 * ⚠️ LA GARANTIE TOMBE si ce dictionnaire devient un jour configurable par
 * tenant (table admin, clé `admin_config`, colonne VM). Ce test ne verrouille
 * que le contenu du dépôt ; il est aveugle à tout ce qui viendrait de la base.
 * Rendre ce seed tenant-dépendant impose de rouvrir la question du palier.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { TAXON_LABELS_FR } from '../taxonLabelsFr'

// Depuis backlog-noms-fr-1, la source est le fichier de données : le message désigne SA ligne.
const TSV = path.join(__dirname, '..', 'nomsFr', 'noms-fr.tsv')
const LIGNES_TSV = fs.readFileSync(TSV, 'utf8').split('\n')
const ligneTsv = (latin: string) => LIGNES_TSV.findIndex((l) => l.split('\t')[2] === latin) + 1

/**
 * Seuil de veille, en caractères. **Ce n'est pas une mesure de gabarit** : c'est
 * le palier au-delà duquel la question « faut-il un dimensionnement adaptatif du
 * H1 ? » — close par le PO le 2026-08-04 sur la foi d'un max à 18 — mériterait
 * d'être rouverte. Marge délibérée de 10 caractères sur le maximum actuel.
 */
const SEUIL_LIBELLE = 28

/** Le prédicat, isolé pour être vérifié lui-même (une ancre-test qui ne mord pas ment). */
function libelleTropLong(libelle: string): boolean {
  return libelle.length > SEUIL_LIBELLE
}

describe('TAXON_LABELS_FR — verrou de longueur (AC6)', () => {
  it('aucun libellé français ne dépasse le seuil de veille', () => {
    const trop = Object.entries(TAXON_LABELS_FR)
      .filter(([, fr]) => libelleTropLong(fr))
      .map(([latin, fr]) => `ligne ${ligneTsv(latin)} : ${latin} → « ${fr} » (${fr.length} car.)`)

    expect(
      trop,
      `src/lib/nomsFr/noms-fr.tsv : ${trop.length} libellé(s) dépassent ${SEUIL_LIBELLE} caractères.\n` +
        `${trop.join('\n')}\n\n` +
        `Le H1 de fiche taxon supra n'a AUCUN dimensionnement adaptatif : la décision PO du ` +
        `2026-08-04 (story backlog-titre-fiche-nom-vernaculaire) s'appuyait sur un maximum ` +
        `mesuré à 18 caractères. Vérifier le rendu de TaxonTitreCard au navigateur avant ` +
        `de relever ce seuil.`,
    ).toEqual([])
  })

  it('le prédicat MORD — un libellé synthétique trop long serait bien détecté', () => {
    // Sans ce cas, le verrou ci-dessus resterait vert même si le seuil était
    // accidentellement porté à Infinity : il ne prouverait plus rien.
    expect(libelleTropLong('Hyménoptères parasitoïdes térébrants')).toBe(true)
    expect(libelleTropLong('Phœnicoptériformes')).toBe(false)
  })

  it('le message désigne la ligne du TSV, source unique depuis backlog-noms-fr-1 (AC5)', () => {
    const n = ligneTsv('Aves')
    expect(n).toBeGreaterThan(1)
    expect(LIGNES_TSV[n - 1].split('\t')[3]).toBe('Oiseaux')
  })

  it('le dictionnaire est non vide (un seed vidé rendrait le verrou tautologique)', () => {
    expect(Object.keys(TAXON_LABELS_FR).length).toBeGreaterThan(100)
  })
})
