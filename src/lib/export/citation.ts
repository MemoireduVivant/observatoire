// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { formatDateDDMMYYYY } from '@/utils/formatters'

/**
 * Citation académique APA / BibTeX — DÉPLACÉES depuis `LienTab.tsx:18-41` (story 14-3, D8).
 *
 * Elles vivaient dans un composant d'onglet, d'où `PartageRapideTab` les importait
 * (`PartageRapideTab.tsx:7`) : un onglet dépendait d'un autre onglet. Le défork supprime les deux
 * composants, donc ces fonctions ont besoin d'un foyer qui n'est pas une UI. Le CODE est déplacé
 * verbatim — aucun changement de comportement ici.
 *
 * Ce qui change (D8), c'est le CALL-SITE : les deux implémentations citaient des URL différentes
 * (`syntheseUrl` avec `action=synthese` vs `enrichedUrl`). L'occurrence unique de l'Étage 2 cite
 * `enrichedUrl` — le lien qu'on partage.
 */

export function generateAPA(nomZone: string, url: string, author?: string): string {
  const d = new Date()
  const cite = author || 'Observatoire naturaliste'
  return `${cite} (${d.getFullYear()}). Données naturalistes — ${nomZone}. Consulté le ${formatDateDDMMYYYY(d)}. ${url}`
}

// Échappe les caractères spéciaux BibTeX pour éviter qu'une valeur admin (ex: citation_author)
// contenant `}` ou `\` n'injecte des champs dans l'entrée générée. Le `{` n'est pas échappé
// (tolérable en valeur), seul le `}` ferme prématurément l'accolade.
function escapeBibTeXValue(v: string): string {
  return v.replace(/\\/g, '\\textbackslash{}').replace(/([{}$&#%_])/g, '\\$1')
}

export function generateBibTeX(nomZone: string, url: string, author?: string): string {
  const d = new Date()
  const year = d.getFullYear()
  const cite = author || 'Observatoire naturaliste'
  const slugAuthor = cite.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15)
  const slug = nomZone.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)
  const key = `${slugAuthor}${year}${slug}`
  const safeCite = escapeBibTeXValue(cite)
  const safeNom = escapeBibTeXValue(nomZone)
  return `@misc{${key},\n  author = {${safeCite}},\n  title = {Données naturalistes --- ${safeNom}},\n  year = {${year}},\n  url = {${url}},\n  note = {Consulté le ${formatDateDDMMYYYY(d)}}\n}`
}
