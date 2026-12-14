// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  FILTER_LABELS,
  formatFilterValue,
  gateTabs,
  gateOptions,
  TAB_BETA_FLAG,
  OPTION_BETA_FLAG,
} from '../shareExportHelpers'
import type { ResolvedBetaFeatures } from '@/lib/betaFeatures'
import { SHARE_OPTION_IDS, type ShareTabId, type ShareOptionId } from '@/lib/shareConfig'

/**
 * Libellés/valeurs des pastilles de la modale de partage (story 14-2b, commit 2).
 *
 * Pourquoi ces helpers portent des clés FICHE (`lieu`/`taxo`) alors qu'ils vivent dans
 * `src/utils/` à côté du monde territoire : le tronc `ShareExportModal` rend les pastilles
 * via `FILTER_LABELS[key] ?? key` + `formatFilterValue(key, value)` — les étendre ICI est
 * précisément ce qui permet à la fiche d'afficher des libellés corrects SANS ouvrir le tronc
 * (AC1). Les autres axes fiche sont projetés sur des clés territoire déjà libellées
 * (`selectedMois`, `selectedRedListCategory`, …) — cf. `projectFicheFiltersToShare`.
 */
describe('shareExportHelpers — pastilles des axes fiche (14-2b)', () => {
  describe('FILTER_LABELS', () => {
    it('libelle les clés propres à la fiche', () => {
      expect(FILTER_LABELS.lieu).toBe('Lieu')
      expect(FILTER_LABELS.taxo).toBe('Taxon')
    })

    it('conserve les libellés territoire réutilisés par la projection fiche', () => {
      // AC6 : jamais de clé brute affichée. Ces clés sont les cibles de la projection.
      expect(FILTER_LABELS.selectedMois).toBe('Mois')
      expect(FILTER_LABELS.selectedAnnee).toBe('Année')
      expect(FILTER_LABELS.anneeDebut).toBe("Depuis l'année")
      expect(FILTER_LABELS.anneeFin).toBe("Jusque l'année")
      expect(FILTER_LABELS.selectedRedListCategory).toBe('Liste rouge')
      expect(FILTER_LABELS.selectedStatutReglementaire).toBe('Statut réglementaire')
    })
  })

  describe('formatFilterValue — routage lieu/taxo', () => {
    it('rend un taxon unique par son nom français, sans décoration (backlog-noms-fr-4)', () => {
      expect(formatFilterValue('taxo', ['Aves'])).toBe('Oiseaux')
      expect(formatFilterValue('taxo', ['Pieridae'])).toBe('Piéridés')
    })

    it('taxo : un taxon absent du fichier, ou un latin d’espèce, reste tel quel (jamais inventé)', () => {
      expect(formatFilterValue('taxo', ['Succineidae'])).toBe('Succineidae')
      expect(formatFilterValue('taxo', ['Gonepteryx rhamni', 'Aves'])).toBe('Gonepteryx rhamni, Oiseaux')
    })

    it('rend un tableau de lieux séparés par « , » (et non le String(array) collé)', () => {
      // Le `default` de formatFilterValue ferait String(['80021','80022']) = "80021,80022"
      // (sans espace) : d'où le routage explicite vers getFilterDisplayValue.
      expect(formatFilterValue('lieu', ['80021', '80022'])).toBe('80021, 80022')
    })

    it('résume au-delà de 3 valeurs (verbatim getFilterDisplayValue)', () => {
      expect(formatFilterValue('lieu', ['a', 'b', 'c', 'd'])).toBe('a, b et 2 autres')
    })

    it('accepte une valeur scalaire', () => {
      expect(formatFilterValue('lieu', '80021')).toBe('80021')
      expect(formatFilterValue('taxo', 'Aves')).toBe('Oiseaux')
    })
  })

  describe('non-régression des routages territoire existants', () => {
    it('traduit les mois', () => {
      expect(formatFilterValue('selectedMois', 5)).toBe('Mai')
      expect(formatFilterValue('selectedMois', [1, 2])).toBe('Janvier, Février')
    })

    it('rend les listes rouges', () => {
      expect(formatFilterValue('selectedRedListCategory', ['EN', 'VU'])).toBe('EN, VU')
    })
  })
})


// ─── Gate beta (story 14-4, AC5 ; forme tableaux 14-5, D6) ───────────────────

const beta = (over: Partial<ResolvedBetaFeatures> = {}): ResolvedBetaFeatures => ({
  pdf: false,
  fiche_synthese: false,
  presentation: false,
  ...over,
})

// ANCRE-TEST @invariant:INV-002 · @inv-mutation — moitié « gate à SENS UNIQUE ».
// Mutation de contrôle de CE describe : faire allumer par `gateTabs` un onglet absent de la
// composition quand son flag beta est ON (3ᵉ ligne de la table ci-dessous) ⇒ rouge.
// ⚠️ La mutation `gateOptions` (énumérer `ids` au lieu de `SHARE_OPTION_IDS`) rougit dans le
// describe `gateOptions` plus bas, PAS ici — les deux moitiés ont chacune leur ancre.
describe('gateTabs — le gate beta est en aval et à sens unique (D4/AC5)', () => {
  // La table de l'AC5, littérale. La 3e ligne est celle qui compte : elle interdit à beta
  // d'ALLUMER un onglet que la composition n'expose pas (sinon la clé séparée réintroduirait
  // la redondance à double-critère qu'elle existe pour éviter).
  //
  // 14-5 : « composition ON » = l'id est PRÉSENT dans le tableau ; « OFF » = il en est absent.
  it.each([
    { compose: true, betaOn: true, attendu: true, cas: 'composition expose + beta ON ⇒ visible' },
    { compose: true, betaOn: false, attendu: false, cas: 'composition expose + beta OFF ⇒ masqué' },
    { compose: false, betaOn: true, attendu: false, cas: 'composition n\'expose PAS + beta ON ⇒ masqué (beta n\'allume jamais)' },
    { compose: false, betaOn: false, attendu: false, cas: 'composition n\'expose PAS + beta OFF ⇒ masqué' },
  ])('pdf : $cas', ({ compose, betaOn, attendu }) => {
    const tabs: ShareTabId[] = compose ? ['partager', 'pdf'] : ['partager']
    expect(gateTabs(tabs, beta({ pdf: betaOn })).includes('pdf')).toBe(attendu)
  })

  it('gouverne `fiche_synthese` par le flag homonyme — la table reste EXPLICITE (D5/D7)', () => {
    // Depuis D7 les noms coïncident, mais la table demeure : un `t in BETA_FLAGS` naïf
    // redeviendrait faux — et silencieux — au premier flag au nom décalé.
    expect(TAB_BETA_FLAG.fiche_synthese).toBe('fiche_synthese')
    expect(gateTabs(['fiche_synthese'], beta())).toEqual([])
    expect(gateTabs(['fiche_synthese'], beta({ fiche_synthese: true }))).toEqual(['fiche_synthese'])
  })

  it('AC1 — instance vierge (composition tout-ON, beta tout OFF) : 2 onglets survivent', () => {
    expect(gateTabs(['partager', 'pdf', 'fiche_synthese', 'donnees'], beta()))
      .toEqual(['partager', 'donnees'])
  })

  it('CONSERVE l\'ordre de la composition (AC7) — un filter, jamais un tri', () => {
    expect(gateTabs(['donnees', 'partager'], beta())).toEqual(['donnees', 'partager'])
  })

  it('les onglets non-beta ne consultent jamais beta_features', () => {
    // Aucune entrée de mapping ⇒ vrai par construction, pas par discipline.
    expect(TAB_BETA_FLAG).not.toHaveProperty('partager')
    expect(TAB_BETA_FLAG).not.toHaveProperty('donnees')
    // …et le prouver par le comportement : `partager`/`donnees` suivent la composition seule.
    expect(gateTabs(['donnees'], beta())).toEqual(['donnees'])
    expect(gateTabs([], beta({ pdf: true, fiche_synthese: true }))).toEqual([])
  })

  it('est pur — n\'altère pas son entrée', () => {
    const input: ShareTabId[] = ['partager', 'pdf']
    gateTabs(input, beta())
    expect(input).toEqual(['partager', 'pdf'])
  })
})

// ANCRE-TEST @invariant:INV-002 · @inv-mutation — moitié « ABSENCE = interdit par contrat ».
// Mutation de contrôle : faire énumérer à `gateOptions` le tableau `ids` reçu au lieu de
// `SHARE_OPTION_IDS` (un id absent vaut alors `undefined` au lieu de `false`) ⇒ rouge sur
// `énumère l'UNIVERS des ids` ci-dessous.
describe('gateOptions — « Mode présentation » n\'est pas un onglet (D6)', () => {
  it.each([
    { compose: true, betaOn: true, attendu: true, cas: 'presenter exposé + beta ON ⇒ rendu' },
    { compose: true, betaOn: false, attendu: false, cas: 'presenter exposé + beta OFF ⇒ masqué' },
    { compose: false, betaOn: true, attendu: false, cas: 'presenter non exposé + beta ON ⇒ masqué (sens unique)' },
    { compose: false, betaOn: false, attendu: false, cas: 'presenter non exposé + beta OFF ⇒ masqué' },
  ])('presenter : $cas', ({ compose, betaOn, attendu }) => {
    const ids: ShareOptionId[] = compose ? ['presenter'] : []
    expect(gateOptions(ids, beta({ presentation: betaOn })).presenter).toBe(attendu)
  })

  it('gouverne `presenter` par le flag `presentation` — les noms diffèrent (D5)', () => {
    expect(OPTION_BETA_FLAG.presenter).toBe('presentation')
  })

  it('qrcode / social / integrer ne consultent jamais beta_features', () => {
    expect(OPTION_BETA_FLAG).not.toHaveProperty('qrcode')
    expect(OPTION_BETA_FLAG).not.toHaveProperty('social')
    expect(OPTION_BETA_FLAG).not.toHaveProperty('integrer')
    const gated = gateOptions(['qrcode', 'social', 'integrer', 'fiche_officielle'], beta())
    expect(gated.qrcode).toBe(true)
    expect(gated.social).toBe(true)
    expect(gated.integrer).toBe(true)
    expect(gated.fiche_officielle).toBe(true)
  })

  // ── Le contrat qui distingue `gateOptions` de `gateTabs` (D6) ──

  it('énumère l\'UNIVERS des ids : un id absent vaut `false`, pas `undefined`', () => {
    // ⚠️ Le cœur du contrat. Construire le Record depuis `ids` seul laisserait les clés
    // absentes à `undefined` : `partageOptions.integrer` serait alors falsy PAR ACCIDENT et
    // non par contrat — vrai aujourd'hui, faux le jour où un `Object.keys(options)` apparaît.
    const gated = gateOptions(['qrcode'], beta())
    for (const id of SHARE_OPTION_IDS) {
      expect(typeof gated[id]).toBe('boolean')
    }
    expect(gated.integrer).toBe(false)
    expect(Object.keys(gated).sort()).toEqual([...SHARE_OPTION_IDS].sort())
  })

  it('« absence = interdit » : un tableau vide rend tout `false`', () => {
    const gated = gateOptions([], beta({ presentation: true }))
    expect(Object.values(gated).every((v) => v === false)).toBe(true)
  })
})
