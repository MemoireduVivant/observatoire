// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires du point de passage unique du comptage d'observations distinctes
 * (story `backlog-comptage-obs-distinctes-1-fiches`).
 *
 * Deux objets distincts, et le second est le plus important :
 *   - la FORME du SQL (mesure distincte, aucune dimension zone, paramètres positionnels) ;
 *   - le CONTRAT DE REPLI de `nbObsServi`, qui porte à lui seul la garantie « jamais un 0 ».
 */
import { describe, it, expect } from 'vitest'
import {
  nbObsServi,
  buildEspeceKpiObsDistinctesSql,
  buildEspecePhenoObsDistinctesSql,
  buildEspeceAnnuelObsDistinctesSql,
  buildEspeceAnMoisObsDistinctesSql,
  buildTaxonKpiObsDistinctesSql,
  buildTaxonPhenoObsDistinctesSql,
  buildTaxonAnMoisObsDistinctesSql,
  buildTaxonAnnuelObsDistinctesSql,
} from '../comptageObsDistinctes'

const TOUS = [
  buildEspeceKpiObsDistinctesSql('web.observatoire_commune'),
  buildEspecePhenoObsDistinctesSql(),
  buildEspeceAnnuelObsDistinctesSql(),
  buildEspeceAnMoisObsDistinctesSql(),
  buildTaxonKpiObsDistinctesSql('web.observatoire_taxon_rangs'),
  buildTaxonPhenoObsDistinctesSql(),
  buildTaxonAnMoisObsDistinctesSql(),
  buildTaxonAnnuelObsDistinctesSql('web.observatoire_taxon_especes'),
]

describe('nbObsServi — le contrat de repli, écrit une seule fois', () => {
  it('sert la mesure DISTINCTE quand la VM la porte', () => {
    expect(nbObsServi({ nb_obs_distinct: 88375, nb_obs_zone: 105053 })).toBe(88375)
  })

  it('`null` ⇒ repli sur la somme de zone (comportement d’avant la story), JAMAIS 0', () => {
    // ⛔ Le cas traître : la VM existe, la requête réussit, mais elle ne porte pas ce taxon.
    // Un `?? 0` ou un `COALESCE(…, 0)` afficherait « 0 observation » sur une fiche pleine.
    expect(nbObsServi({ nb_obs_distinct: null, nb_obs_zone: 105053 })).toBe(105053)
  })

  it('`0` est une valeur LÉGITIME et n’est jamais remplacée', () => {
    // ⛔ C'est ce qui interdit `||` : un taxon réellement sans observation dans le périmètre
    // doit rendre 0, pas la somme de zone.
    expect(nbObsServi({ nb_obs_distinct: 0, nb_obs_zone: 105053 })).toBe(0)
  })

  it('les deux à `null` restent `null` (aucune invention de valeur)', () => {
    expect(nbObsServi({ nb_obs_distinct: null, nb_obs_zone: null })).toBeNull()
  })
})

describe('Forme du SQL — la mesure distincte, sans dimension zone', () => {
  it('toutes les requêtes somment la mesure DISTINCTE', () => {
    for (const sql of TOUS) expect(sql).toMatch(/SUM\(nb_obs_distinct\)|nb_obs_distinct/)
  })

  it('AUCUNE requête ne joint une table de zone', () => {
    // ⛔ La raison d'être des deux VM : une jointure de zone réintroduirait le
    // multi-rattachement que le COUNT(DISTINCT) neutralise — en silence.
    for (const sql of TOUS) {
      expect(sql).not.toMatch(/cor_area_synthese/)
      expect(sql).not.toMatch(/l_areas/)
    }
  })

  it('aucune valeur n’est concaténée : paramètres positionnels seuls', () => {
    for (const sql of TOUS) expect(sql).toMatch(/\$1/)
    // Les builders taxon prennent rang ET nom_taxon, tous deux positionnels.
    expect(buildTaxonPhenoObsDistinctesSql()).toContain('rang = $1')
    expect(buildTaxonPhenoObsDistinctesSql()).toContain('nom_taxon = $2')
  })

  it('les KPI ramènent la mesure distincte ET son repli dans la MÊME requête', () => {
    // Un second aller-retour pour le repli coûterait un client de pool (budget A7) et
    // pourrait lire deux états de la base.
    for (const sql of [
      buildEspeceKpiObsDistinctesSql('web.observatoire_commune'),
      buildTaxonKpiObsDistinctesSql('web.observatoire_taxon_rangs'),
    ]) {
      expect(sql).toContain('nb_obs_distinct')
      expect(sql).toContain('nb_obs_zone')
    }
  })

  it('le KPI espèce préserve `nb_communes`, qui était déjà juste (AC8)', () => {
    const sql = buildEspeceKpiObsDistinctesSql('web.observatoire_commune')
    expect(sql).toContain('COUNT(DISTINCT insee)')
  })

  it('le KPI taxon ne recalcule PAS `nb_especes` (INV-004 : passage obligé ailleurs)', () => {
    const sql = buildTaxonKpiObsDistinctesSql('web.observatoire_taxon_rangs')
    expect(sql).toContain('r.nb_especes')
    expect(sql).not.toMatch(/COUNT\(DISTINCT cd_ref_sp\)/)
  })

  it('l’annuel taxon joint en FULL JOIN — un retard de refresh laisse un TROU, pas un escamotage', () => {
    // ⛔ Un INNER JOIN ferait DISPARAÎTRE des années de la courbe, en silence.
    const sql = buildTaxonAnnuelObsDistinctesSql('web.observatoire_taxon_especes')
    expect(sql).toContain('FULL JOIN')
    expect(sql).not.toMatch(/\bINNER JOIN\b/)
  })

  it('la phéno ignore les mois nuls, l’annuel les années nulles (parité builders live)', () => {
    expect(buildEspecePhenoObsDistinctesSql()).toContain('mois_obs IS NOT NULL')
    expect(buildEspeceAnnuelObsDistinctesSql()).toContain('an_obs IS NOT NULL')
    expect(buildTaxonPhenoObsDistinctesSql()).toContain('mois_obs IS NOT NULL')
  })
})
