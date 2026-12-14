// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Précharger les données de la page où la visite va, story `backlog-visites-13-retours-2026-10-29`
 * (retours du 2026-10-30).
 *
 * La page d'un territoire attend ses cinq données avant de dessiner, et la bulle attend le dessin
 * (`ciblePrete.ts`) : à l'arrivée sur le parc, plusieurs secondes sans rien. Or le visiteur passe
 * avant cela plusieurs étapes sur l'accueil. L'étape qui porte `precharger` demande ces données
 * pendant qu'il lit ; les routes servent `max-age=86400`, le cache du navigateur les rend à l'arrivée.
 *
 * ⛔ Les chargeurs de la PAGE, jamais des adresses recopiées : une adresse qui divergerait d'un
 * caractère (barre finale, ordre des paramètres) manquerait le cache en silence.
 * Deux requêtes à la fois au plus : le pool de la base n'a que cinq connexions (`POOL_MAX`).
 * Les plus lentes d'abord. Une erreur est tue : la page refera sa requête.
 */
import {
  loadTerritoirePheno,
  loadTerritoireStats,
  loadTerritoireStatuts,
  loadTerritoireSynthese,
  loadTerritoireTaxonomie,
} from '@/utils/csvLoader'
import type { Prechargement } from './types'

const PARALLELE_MAX = 2

/** Déjà demandés sur cette page : une étape réaffichée ne redemande rien. */
const faits = new Set<string>()

export function reinitialiserPrechargements(): void {
  faits.clear()
}

function taches(p: Prechargement): (() => Promise<unknown>)[] {
  switch (p.type) {
    case 'territoire':
      return [
        () => loadTerritoireSynthese(p.typeZone, p.code),
        () => loadTerritoireTaxonomie(p.typeZone, p.code),
        () => loadTerritoireStatuts(p.typeZone, p.code),
        () => loadTerritoirePheno(p.typeZone, p.code),
        () => loadTerritoireStats(p.typeZone),
      ]
    default: {
      // ⛔ Un autre préchargement ne compile pas tant qu'il n'est pas géré ici.
      const exhaustif: never = p.type
      return exhaustif
    }
  }
}

export async function prechargerDonnees(p: Prechargement): Promise<void> {
  const cle = `${p.type}:${p.typeZone}:${p.code}`
  if (faits.has(cle)) return
  faits.add(cle)
  const file = taches(p)
  const ouvrier = async () => {
    for (let t = file.shift(); t; t = file.shift()) {
      try {
        await t()
      } catch {
        // Tue : la page refera sa requête à l'arrivée.
      }
    }
  }
  // pool-concurrence-exempt: PARALLELE_MAX (2) ouvriers qui se partagent la file, jamais une salve ; borne plus basse que POOL_MAX - 1 voulue, le préchargement ne doit pas affamer la page.
  await Promise.all(Array.from({ length: PARALLELE_MAX }, ouvrier))
}
