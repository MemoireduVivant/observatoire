// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Territoires › Boutons et filtres » (story backlog-admin-14a) : la branche Territoires
 * de l'ancien écran Fonctionnalités, déplacée telle quelle. Les actions des pages territoire (les
 * boutons, `features.*`) et la barre de filtres (`filters_config`, deux sections).
 *
 * ⛔ **`features` s'écrit par CHEMIN** (clé logique `features_territoire`, story backlog-admin-02,
 * AC7 de 14a) : le fragment ne porte QUE les feuilles de cette page (`CLES_FEATURES_BOUTONS`).
 * L'année en cours (`show_incomplete_year`) et les chiffres de l'en-tête (`show_header_kpis`)
 * passent par la même clé logique, depuis leurs propres pages, réduits à leur seule feuille.
 */

import { useEffect, useState } from 'react'
import { MapPin, Search } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { SitesAutorisesCard } from '@/components/admin/SitesAutorisesCard'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin, ToggleList } from '@/components/admin/kit'
import { SortableToggleList } from '@/components/admin/SortableToggleList'
import type { SortableItem, SortableSectionsConfig } from '@/components/admin/SortableToggleList'
import { CHART_FEATURE_LABELS } from '@/components/admin/chartFeatureLabels'
import { DEFAULT_FEATURES_ECRAN } from '@/components/admin/featuresEcran'
import { getDefaultFilterItems, mergeFilterItemsWithRegistry, reindexFilterItemsBySection } from '@/lib/filterConfig'
import type { AdminConfig, AdminConfigKey } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
import { EMBED_CONFIG_DEFAUT, type EmbedConfig } from '@/lib/embed/embedConfigCore'

/**
 * Config du mode 2 sections de la carte « Filtres » territoire
 * (backlog-filtres-territoire-sections-avancees, décision 7) — SEULE la carte
 * territoire l'utilise : `filters_config_arbre`/`filters_config_fiche` gardent le rendu
 * à une section (`SortableToggleList` sans `sections`, non-régression AC20).
 */
const FILTRES_TERRITOIRE_SECTIONS: SortableSectionsConfig = {
  labels: { default: 'Filtres par défaut', avance: 'Filtres avancés' },
  avanceEmptyHint: 'Glissez ici les filtres à masquer derrière le bouton « Filtres avancés »',
  defaultEmptyWarning: 'Aucun filtre par défaut : la barre de filtres du visiteur sera vide.',
}


/**
 * Les feuilles RACINE de `features` que cette page affiche et écrit : sa part du fragment de la clé
 * logique `features_territoire` (story `backlog-admin-02-bas-features-chemin`).
 *
 * ⛔ Jamais `fiche`, `show_apropos_especes`, `default_year_start`, `show_incomplete_year` ni
 * `show_header_kpis` : ce sont les réglages d'autres pages. Le test d'inventaire
 * (`inventaireReglagesAdmin.test.ts`) garde que les trois pages qui écrivent `features_territoire`
 * se partagent EXACTEMENT les clés de `territoireFeatureOverridesSchema`, sans doublon.
 */
export const CLES_FEATURES_BOUTONS = [
  'share',
  'download',
  'comparison',
  'quick_copy',
  'chart_info',
  'chart_fullscreen',
  'chart_table',
  'chart_data_export',
  'chart_png_export',
  'chart_embed',
] as const satisfies readonly (keyof AdminConfig['features'])[]

/**
 * Les boutons de la page territoire. Les 6 lignes `chart_*` sont la SOURCE UNIQUE
 * `CHART_FEATURE_LABELS` (parité territoire ↔ fiche, DoD zéro-fork story 19-12).
 *
 * ⛔ NE PAS ajouter ici un toggle qui pilote une surface ESPÈCES (arbitrage PO 2026-07-27) : ce
 * groupe disparaît du menu quand le monde Territoires n'est pas publié, un réglage Espèces posé ici
 * serait injoignable sur l'instance où il sert le plus. Ni un réglage commun aux deux mondes : il
 * vit dans le groupe Général (règle de rangement de la story backlog-admin-14a).
 */
const FEATURE_LABELS: { key: (typeof CLES_FEATURES_BOUTONS)[number]; label: string; description: string }[] = [
  { key: 'share',             label: 'Partage de lien',           description: 'Bouton pour copier le lien de la page territoire avec les filtres actifs' },
  { key: 'download',          label: 'Téléchargement CSV',        description: 'Bouton pour télécharger la liste des espèces au format CSV' },
  { key: 'comparison',        label: 'Comparaison',               description: 'Bouton pour comparer deux territoires côte à côte' },
  { key: 'quick_copy',        label: 'Copie rapide',              description: 'Bouton qui copie instantanément le lien filtré (filtres + stats actives et leur ordre) sans ouvrir le modal de partage' },
  ...CHART_FEATURE_LABELS,
]

/**
 * Comment les deux clés du brouillon partent dans le lot (story backlog-admin-10, AC9).
 *
 * ⛔ `features` part sous la clé LOGIQUE `features_territoire`, jamais `features` : cet état a été
 * chargé à l'ouverture, et la clé réelle remplacerait `value` en entier, effaçant `fiche` et
 * `show_apropos_especes` posés depuis (BAS-10-A). Le fragment ne porte que les feuilles de cette
 * page ; `valeurComplete` (l'état de l'écran) ne sert qu'à la charge du bac à sable.
 * ⚠️ La clé du brouillon EST la clé postée (`features_territoire`) : le rideau C et l'inventaire des
 * réglages la lisent sur `charger('…'`. Sa valeur est la section `features` complète de l'écran, sa
 * version celle de la clé de TABLE `features`.
 * ⚠️ Feuilles absentes de l'état écartées : côté charge, `{ ...base, ...fragment }` remplacerait
 * par `undefined` une valeur que la base porte (le serveur, lui, les ignore déjà).
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  features_territoire: (_reference, brouillon) => {
    const features = brouillon as AdminConfig['features']
    const fragmentTerritoire = Object.fromEntries(
      CLES_FEATURES_BOUTONS.filter((k) => features[k] !== undefined).map((k) => [k, features[k]])
    )
    return [{ key: 'features_territoire' as AdminConfigKey, data: fragmentTerritoire, options: { valeurComplete: features } }]
  },
}

export interface BoutonsEtFiltresPanelProps {
  previewDisponible?: boolean
  /**
   * Story `backlog-embed-sites-autorises` (AC12) : `embed_config` est server-only, donc absente de
   * `GET /api/admin/config`. La page la lit côté serveur et la passe ici : valeur STOCKÉE (`null`
   * si jamais réglée), jeton de version (`undefined` si la base n'a pas répondu) et date.
   */
  embedConfig?: EmbedConfig | null
  embedConfigVersion?: string | null
  embedConfigModifieLe?: string | null
  /** L'instance est protégée par mot de passe : la barrière prime sur les sites autorisés (D2). */
  barriereActive?: boolean
}

export function BoutonsEtFiltresPanel({
  previewDisponible = false,
  embedConfig = null,
  embedConfigVersion,
  embedConfigModifieLe = null,
  barriereActive = false,
}: BoutonsEtFiltresPanelProps) {
  // Story backlog-admin-10 (AC9) : un brouillon, un lot de deux clés, la barre pour l'enregistrer :
  // tout passe ou rien (story backlog-admin-06, AC11), et la référence n'avance que si le lot est
  // passé, refus du bac à sable compris (AC4).
  const [dates, setDates] = useState<Record<string, string | null>>({})
  const draft = useAdminDraft({
    versLot: VERS_LOT,
    // Story backlog-admin-13c : la date de chaque carte suit son écriture (clé logique
    // `features_territoire` ⇒ date de `features`).
    apresSucces: (res: ResultatLot, envoyes) => {
      setDates((prev) => {
        const suivant = { ...prev }
        if ('features_territoire' in envoyes) {
          const ecrit = formaterModifieLe(res.updated_at?.features_territoire)
          if (ecrit) suivant.features = ecrit
        }
        if ('filters_config' in envoyes) {
          const ecrit = formaterModifieLe(res.updated_at?.filters_config)
          if (ecrit) suivant.filters_config = ecrit
        }
        if ('embed_config' in envoyes) {
          const ecrit = formaterModifieLe(res.updated_at?.embed_config)
          if (ecrit) suivant.embed_config = ecrit
        }
        return suivant
      })
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    charger('features_territoire', { ...DEFAULT_FEATURES_ECRAN, ...data.config.features }, versionLue(data, 'features'))
    // F1 (backlog-filtres-territoire-sections-avancees) : réindexation PAR SECTION, pas globale :
    // `order` est un concept par section (décision 2). Elle est faite au chargement et à chaque
    // geste : le brouillon EST ce qui part au lot, et la référence avance sur ce qui est persisté.
    charger(
      'filters_config',
      reindexFilterItemsBySection(
        data.config.filters_config.length > 0
          ? mergeFilterItemsWithRegistry(data.config.filters_config)
          : getDefaultFilterItems(),
      ),
      versionLue(data, 'filters_config'),
    )
    setDates((prev) => ({
      ...prev,
      features: data.updatedAt['features'] ?? null,
      filters_config: data.updatedAt['filters_config'] ?? null,
    }))
  }, [data, charger])

  // Story `backlog-embed-sites-autorises` (AC12) : clé de TABLE réelle, lue côté serveur. Elle part
  // telle quelle dans le lot (aucune entrée `VERS_LOT`), jamais par `features`.
  useEffect(() => {
    charger('embed_config', embedConfig ?? EMBED_CONFIG_DEFAUT, embedConfigVersion)
    setDates((prev) => ({ ...prev, embed_config: embedConfigModifieLe }))
  }, [charger, embedConfig, embedConfigVersion, embedConfigModifieLe])

  const features = draft.valeur<AdminConfig['features']>('features_territoire') ?? DEFAULT_FEATURES_ECRAN
  const filterItems = draft.valeur<AdminConfig['filters_config']>('filters_config') ?? []
  const sitesAutorises = draft.valeur<EmbedConfig>('embed_config') ?? EMBED_CONFIG_DEFAUT

  const toggleFeature = (key: keyof AdminConfig['features'], suivant: boolean) => {
    draft.modifier<AdminConfig['features']>('features_territoire', (prev) => ({ ...prev, [key]: suivant }))
  }

  // Voir PartagePageClient : pas de réglage cliquable avant que le brouillon soit chargé.
  if (loading || (data && draft.valeur('features_territoire') === undefined)) {
    return <ChargementAdmin hauteurs={['h-48', 'h-48']} />
  }

  if (loadError) return <ErreurChargementAdmin />

  // Story backlog-admin-14b (AC14) : page lourde, ses cartes se replient ; repliée, une carte
  // dont la clé porte une modification non enregistrée le dit.
  const modifiees = new Set(draft.clesModifiees)

  // Story backlog-admin-13c (S3-D4) : une colonne de cartes, plus de grille de page.
  return (
    <>
      <AdminCard
        titre="Actions pages territoire"
        icone={MapPin}
        modifieLe={dates.features}
        repliable
        modifiee={modifiees.has('features_territoire')}
        description="Les boutons désactivés sont complètement absents de l’interface (pas seulement grisés)."
      >
        {/* L'année de début et l'année en cours vivent sur « Présentation des fiches », les
            chiffres de l'en-tête sur « Territoires › Graphiques » (story backlog-admin-14a).
            Leurs valeurs restent préservées : cette page n'écrit que ses propres feuilles. */}
        <ToggleList
          elements={FEATURE_LABELS.map(({ key, label, description }) => ({
            cle: key,
            libelle: label,
            aide: description,
            actif: features[key] === true,
          }))}
          onChange={(cle, suivant) => toggleFeature(cle as keyof AdminConfig['features'], suivant)}
        />
      </AdminCard>

      {/* Story `backlog-embed-sites-autorises` (D7) : juste sous l'option « Intégrer un graphique
          sur un autre site ». Même brouillon, même barre, même lot : tout passe ou rien. */}
      <SitesAutorisesCard
        liste={sitesAutorises.frame_ancestors}
        onChange={(liste) => draft.modifier<EmbedConfig>('embed_config', (prev) => ({ ...prev, frame_ancestors: liste }))}
        desactivee={features.chart_embed !== true}
        protegeeParMotDePasse={barriereActive}
        modifieLe={dates.embed_config}
        modifiee={modifiees.has('embed_config')}
      />

      <AdminCard
        titre="Filtres"
        icone={Search}
        modifieLe={dates.filters_config}
        repliable
        modifiee={modifiees.has('filters_config')}
        description="Activer, désactiver et réordonner les filtres affichés dans la barre de filtres."
      >
        <SortableToggleList
          items={filterItems as SortableItem[]}
          onChange={(items) =>
            draft.modifier('filters_config', () => reindexFilterItemsBySection(items as AdminConfig['filters_config']))
          }
          showVisibleByDefault={false}
          sections={FILTRES_TERRITOIRE_SECTIONS}
        />
      </AdminCard>

      {/* Story backlog-admin-10 (AC6, AC9) : la barre remplace le bouton et le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
