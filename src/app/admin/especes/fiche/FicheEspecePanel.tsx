// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Espèces › Fiche espèce et taxon » (story backlog-admin-14a) : ce que les fiches espèce
 * et taxon affichent et permettent. Quatre réglages de l'onglet Espèces de l'ancien écran
 * Fonctionnalités, déplacés tels quels :
 *  - les actions des graphiques de la fiche (`features.fiche.*`, clé logique `features_fiche`) ;
 *  - les filtres de la fiche taxon (`filters_config_fiche`) ;
 *  - le comportement sur les gros taxons (`fiche_config`) ;
 *  - la moitié `fiche` de `statuts_config` (Listes rouges et familles affichées).
 *
 * ⛔ **`statuts_config` est écrit par DEUX pages** (AC8) : celle-ci n'en écrit que la moitié
 * `fiche`, sur la dernière valeur PERSISTÉE de la moitié `carte` (page « Page Espèces »).
 *
 * Story backlog-admin-13c : un brouillon pour les quatre clés, une barre d'enregistrement, un lot.
 */

import { useState, useEffect, useId } from 'react'
import { Search, Gauge, ChevronDown, SlidersHorizontal, ShieldCheck } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin, ToggleList } from '@/components/admin/kit'
import { SortableToggleList } from '@/components/admin/SortableToggleList'
import type { SortableItem } from '@/components/admin/SortableToggleList'
import { CHART_FEATURE_LABELS } from '@/components/admin/chartFeatureLabels'
import { DEFAULT_FEATURES_ECRAN } from '@/components/admin/featuresEcran'
import {
  getDefaultFicheFilterItems,
  mergeFilterItemsWithRegistry,
  FICHE_FILTER_REGISTRY,
} from '@/lib/filterConfig'
import type { AdminConfig, AdminConfigKey } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
import {
  flagFiche,
  flagFicheDataExport,
  CAPABILITY_TO_FEATURE_KEY,
  type ChartFeatureKey,
  type FicheFlagFeatures,
} from '@/lib/charts/ficheFlags'
import type { ChartCapability } from '@/lib/charts/ChartHost'
import {
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
  clampDonneesVolumineusesThreshold,
  reglageFromProfil,
  profilFromReglage,
  type FicheVolumeProfil,
} from '@/lib/ficheThresholds'
import {
  resolveStatutsConfig,
  sanitizeStoredStatuts,
  cleFamille,
  INVENTAIRE_STATUTS_VIDE,
  type InventaireStatuts,
  type StatutsConfig,
} from '@/lib/statutsConfig'
import { estFamilleListeRouge } from '@/lib/statutsBloc'
import { empreinteStatuts, familleEstMasquee, libelleListeLr, type MoitieFiche } from '../statutsAdmin'
import type { RegionLrPresente } from '@/lib/regionRefInventaire'

/**
 * Préréglage « comportement gros taxons » — 3 paliers humains (story opt-in #6,
 * AC1/AC2). Wording orienté EFFET (vitesse vs profondeur d'exploration), jamais la
 * plomberie : le mot `tooLarge` est banni, aucun nombre nu au premier plan (replié
 * dans l'accordéon « Avancé »).
 */
const PROFIL_OPTIONS: { value: FicheVolumeProfil; label: string; help: string }[] = [
  {
    value: 'interactif',
    label: 'Tout garder interactif',
    help: "Exploration la plus profonde partout. Les fiches des très gros taxons (oiseaux, insectes…) peuvent être plus lentes à charger.",
  },
  {
    value: 'equilibre',
    label: 'Équilibré (recommandé)',
    help: "Bon compromis vitesse / profondeur. Les très gros taxons passent en lecture seule, avec un bouton pour réactiver l'exploration fine.",
  },
  {
    value: 'fluidite',
    label: 'Priorité à la fluidité',
    help: "Bascule en lecture seule plus tôt et sans bouton de réactivation. Idéal pour une vitrine fluide ou une petite infrastructure.",
  },
]

/**
 * Table INVERSE de `CAPABILITY_TO_FEATURE_KEY` (clé `chart_*` → `ChartCapability`) — 5 entrées
 * (pas de capability pour `chart_data_export`, ADR-19-07). Dérivée, jamais redéfinie à la main.
 */
const FEATURE_KEY_TO_CAPABILITY = Object.fromEntries(
  Object.entries(CAPABILITY_TO_FEATURE_KEY).map(([cap, fk]) => [fk, cap]),
) as Partial<Record<ChartFeatureKey, ChartCapability>>

/**
 * État EFFECTIF (cascade) d'un toggle fiche `chart_*` — ce que la FICHE verra réellement (AC4),
 * pas le brut `features.fiche?.chart_*`. Pour les 5 capabilities : `flagFiche` (par-surface ⊃
 * global ⊃ DEFAULT_FICHE). Exception `chart_data_export` (pas une capability) : chaîne miroir
 * `flagFicheDataExport` (`features.fiche?.chart_data_export ?? features.chart_data_export ?? false`).
 */
function ficheEffectiveFlag(features: FicheFlagFeatures, key: ChartFeatureKey): boolean {
  if (key === 'chart_data_export') return flagFicheDataExport(features)
  return flagFiche(features, FEATURE_KEY_TO_CAPABILITY[key] as ChartCapability)
}

/** Résout une liste persistée vers items éditables (défaut registre si vide — INV-E). */
function resolveItems(
  saved: AdminConfig['filters_config'],
  registry: Parameters<typeof mergeFilterItemsWithRegistry>[1],
  getDefault: () => AdminConfig['filters_config'],
): AdminConfig['filters_config'] {
  return saved.length > 0 ? mergeFilterItemsWithRegistry(saved, registry) : getDefault()
}

/** Le réglage « gros taxons » tel que `fiche_config` le stocke, et tel que l'ancien bouton l'écrivait. */
interface ReglageVolume {
  donnees_volumineuses_threshold: number
  optin_interactivite_masque: boolean
}

/** L'ordre STOCKÉ des filtres de la fiche : l'ordre affiché, `order` réindexé (au chargement et à chaque geste). */
const ordonner = (items: AdminConfig['filters_config']): AdminConfig['filters_config'] =>
  items.map((item, order) => ({ ...item, order }))

/**
 * Comment les clés du brouillon partent dans le lot (story backlog-admin-13c).
 *
 * ⛔ Les surcharges `chart_*` partent sous la clé LOGIQUE `features_fiche` (`jsonb_set`
 * PATH-SCOPED du sous-objet `fiche`), JAMAIS la clé `features` globale. `valeurComplete` (story
 * BAS-10, D1, D3) ne sert qu'au bac à sable, où le fragment seul effacerait le partage, le
 * téléchargement et la comparaison de la démonstration.
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  features_fiche: (_reference, brouillon) => {
    const features = brouillon as AdminConfig['features']
    return [
      {
        key: 'features_fiche' as AdminConfigKey,
        data: features.fiche ?? {},
        options: { valeurComplete: features },
      },
    ]
  },
  /**
   * ⛔ La moitié `fiche` part ENTIÈRE (listes et familles masquées résolues), comme l'écrivait
   * l'ancien bouton (AC9) ; la moitié `carte` telle que la BASE la porte (AC8 de 14a). Le brouillon
   * ne garde que le champ touché.
   */
  statuts_config: (_reference, brouillon) => {
    const stocke = brouillon as StatutsConfig
    const { fiche } = resolveStatutsConfig(stocke)
    return [
      {
        key: 'statuts_config',
        data: sanitizeStoredStatuts({
          ...stocke,
          fiche: { listes_masquees: fiche.listesMasquees, familles_masquees: fiche.famillesMasquees },
        }),
      },
    ]
  },
}

/** La date d'une clé du brouillon vit sous sa clé de TABLE (`features_fiche` date `features`). */
const CLE_DE_TABLE: Readonly<Record<string, string>> = { features_fiche: 'features' }

export function FicheEspecePanel({
  inventaireStatuts = INVENTAIRE_STATUTS_VIDE,
  regionsLr = null,
  previewDisponible = false,
}: {
  /**
   * Story `backlog-admin-30` (AC2) : les Listes rouges régionales de la base, lues par la page
   * serveur (`getRegionsLrPresentes`), pour nommer la région de chacune. `null` : base illisible,
   * le libellé d'avant.
   */
  regionsLr?: RegionLrPresente[] | null
  /**
   * Membres RÉELS de la base du tenant (story `backlog-statuts-s6`, AC5/AC6) — Listes rouges et
   * familles, avec leurs volumes. Lu par le Server Component parent, jamais par une clé
   * d'énumération. Inventaire vide ⇒ la section le DIT, elle n'invente pas.
   */
  inventaireStatuts?: InventaireStatuts
  /** Story backlog-admin-10 (AC8) : « Prévisualiser » seulement en bac à sable, valeur SERVEUR. */
  previewDisponible?: boolean
}) {
  const avanceId = useId()
  const [dates, setDates] = useState<Record<string, string | null>>({})

  // Story backlog-admin-13c : un brouillon, une barre, un lot pour les quatre cartes de la page.
  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res: ResultatLot, envoyes) => {
      setDates((prev) => {
        const suivant = { ...prev }
        for (const cle of Object.keys(envoyes)) {
          const ecrit = formaterModifieLe(res.updated_at?.[cle])
          if (ecrit) suivant[CLE_DE_TABLE[cle] ?? cle] = ecrit
        }
        return suivant
      })
    },
  })
  const { charger } = draft

  // Seuil tenant « lecture seule volume » (story opt-in #2), SAISI en chaîne pour tolérer la saisie
  // intermédiaire (champ vide) ; il entre au brouillon clampé, au blur.
  const [saisieSeuil, setSaisieSeuil] = useState<string>(String(DONNEES_TROP_VOLUMINEUSES_THRESHOLD))
  // Préréglage « comportement gros taxons » (story opt-in #6). `null` = réglage personnalisé.
  // ⚠️ Un choix d'ÉCRAN, pas une valeur stockée : « Tout garder interactif » et « Équilibré »
  // écrivent le même réglage, le palier coché suit le geste de l'admin.
  const [profil, setProfil] = useState<FicheVolumeProfil | null>(null)
  // Accordéon « Avancé » replié par défaut ; auto-déplié quand le réglage chargé est personnalisé.
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false)

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    charger(
      'filters_config_fiche',
      ordonner(resolveItems(data.config.filters_config_fiche ?? [], FICHE_FILTER_REGISTRY, getDefaultFicheFilterItems)),
      versionLue(data, 'filters_config_fiche'),
    )
    // Seuil volume résolu côté serveur (déjà clampé + défaut via getAdminConfig) ; l'ancien bouton
    // écrivait toujours le couple clampé : c'est lui qui est la référence.
    const reglage: ReglageVolume = {
      donnees_volumineuses_threshold: clampDonneesVolumineusesThreshold(data.config.fiche_config?.donnees_volumineuses_threshold),
      optin_interactivite_masque: data.config.fiche_config?.optin_interactivite_masque ?? false,
    }
    charger('fiche_config', reglage, versionLue(data, 'fiche_config'))
    // Dérive le préréglage depuis la config (AC4 synchro inverse ; AC6 : config absente ⇒
    // Équilibré). `null` = combinaison personnalisée → on déplie l'accordéon.
    if (profilFromReglage(reglage.donnees_volumineuses_threshold, reglage.optin_interactivite_masque) === null) {
      setAdvancedOpen(true)
    }
    // Surcharges fiche chart_* (story 19-12) — features COMPLET (globaux + fiche?), version de la
    // clé de TABLE `features`.
    charger('features_fiche', { ...DEFAULT_FEATURES_ECRAN, ...data.config.features }, versionLue(data, 'features'))
    // ⛔ `statuts_config` tel que STOCKÉ : la moitié `carte` repart telle que la base la porte.
    charger(
      'statuts_config',
      sanitizeStoredStatuts((data.config as { statuts_config?: unknown }).statuts_config),
      versionLue(data, 'statuts_config'),
    )
    setDates({
      filters_config_fiche: data.updatedAt['filters_config_fiche'] ?? null,
      fiche_config: data.updatedAt['fiche_config'] ?? null,
      features: data.updatedAt['features'] ?? null,
      statuts_config: data.updatedAt['statuts_config'] ?? null,
    })
  }, [data, charger])

  const ficheItems = draft.valeur<AdminConfig['filters_config']>('filters_config_fiche')
  const ficheFeatures = draft.valeur<AdminConfig['features']>('features_fiche')
  const reglage = draft.valeur<ReglageVolume>('fiche_config')
  const reglageReference = draft.reference<ReglageVolume>('fiche_config')
  const statutsStockes = draft.valeur<StatutsConfig>('statuts_config')

  // Le palier coché et le seuil saisi repartent du brouillon quand il redevient la référence
  // (chargement, « Annuler », enregistrement) : même objet, pas seulement même valeur. Un palier
  // choisi qui écrit la valeur déjà stockée (« Tout garder interactif ») reste coché.
  useEffect(() => {
    if (!reglage || reglage !== reglageReference) return
    setProfil(profilFromReglage(reglage.donnees_volumineuses_threshold, reglage.optin_interactivite_masque))
    setSaisieSeuil(String(reglage.donnees_volumineuses_threshold))
  }, [reglage, reglageReference])

  if (loading || (data && ficheItems === undefined)) return <ChargementAdmin hauteurs={['h-48', 'h-48']} />

  if (loadError || !ficheItems || !ficheFeatures || !reglage || !statutsStockes) return <ErreurChargementAdmin />

  /**
   * Bascule un toggle fiche `chart_*` (story 19-12) : pose une surcharge EXPLICITE
   * `features.fiche[key] = !effectif` (l'override prime dans la cascade — AC5). Calculé
   * sur l'état EFFECTIF courant (cascade), jamais sur le brut, pour que le clic inverse
   * bien ce que la fiche montre. Revenir à l'état effectif persisté rend la surcharge
   * persistée (absente comprise) : un aller-retour ne compte rien.
   */
  const toggleFicheFeature = (key: ChartFeatureKey) => {
    const reference = draft.reference<AdminConfig['features']>('features_fiche')
    draft.modifier<AdminConfig['features']>('features_fiche', (prev) => {
      const next = !ficheEffectiveFlag(prev, key)
      const fiche: Record<string, boolean | undefined> = { ...prev.fiche, [key]: next }
      if (reference && ficheEffectiveFlag(reference, key) === next) fiche[key] = reference.fiche?.[key]
      const definie = Object.values(fiche).some((v) => v !== undefined)
      return { ...prev, fiche: definie || reference?.fiche !== undefined ? (fiche as AdminConfig['features']['fiche']) : undefined }
    })
  }

  // ─── Synchro préréglage ↔ Avancé (story opt-in #6, AC4) ────────────────────
  const poserReglage = (suivant: ReglageVolume) => draft.modifier<ReglageVolume>('fiche_config', () => suivant)
  /** Sélection d'un palier → écrit les champs Avancé dérivés (un seul contrôle humain). */
  const applyProfil = (p: FicheVolumeProfil) => {
    const r = reglageFromProfil(p)
    setProfil(p)
    setSaisieSeuil(String(r.donnees_volumineuses_threshold))
    poserReglage({ ...r })
  }
  /** Édition fine du seuil (Avancé) : clamp au blur (AC5 : plafond dur, abaissement only) + re-dérive le palier. */
  const handleThresholdBlur = () => {
    const seuil = clampDonneesVolumineusesThreshold(Number(saisieSeuil))
    setSaisieSeuil(String(seuil))
    setProfil(profilFromReglage(seuil, reglage.optin_interactivite_masque))
    if (seuil !== reglage.donnees_volumineuses_threshold) poserReglage({ ...reglage, donnees_volumineuses_threshold: seuil })
  }
  /** Toggle « Masquer le bouton » (Avancé) → re-dérive le palier (peut devenir personnalisé). */
  const toggleMasqueOptin = () => {
    const masque = !reglage.optin_interactivite_masque
    setProfil(profilFromReglage(reglage.donnees_volumineuses_threshold, masque))
    poserReglage({ ...reglage, optin_interactivite_masque: masque })
  }

  /**
   * La moitié `fiche` éditée (le champ touché seul), la moitié `carte` telle que la BASE la porte
   * (AC8 de 14a). Un retour au même rendu résolu rend la référence exacte (story backlog-admin-13b).
   */
  const modifierFiche = (f: (fiche: MoitieFiche) => MoitieFiche) => {
    const reference = draft.reference<StatutsConfig>('statuts_config') ?? {}
    draft.modifier<StatutsConfig>('statuts_config', (prev) => {
      const avant = resolveStatutsConfig(prev).fiche
      const fiche = f(avant)
      const ficheStockee: NonNullable<StatutsConfig['fiche']> = { ...prev.fiche }
      if (fiche.listesMasquees !== avant.listesMasquees) ficheStockee.listes_masquees = fiche.listesMasquees
      if (fiche.famillesMasquees !== avant.famillesMasquees) ficheStockee.familles_masquees = fiche.famillesMasquees
      const suivant = sanitizeStoredStatuts({ ...prev, fiche: ficheStockee })
      return empreinteStatuts(resolveStatutsConfig(suivant)) === empreinteStatuts(resolveStatutsConfig(reference))
        ? reference
        : suivant
    })
  }

  const { listesMasquees, famillesMasquees } = resolveStatutsConfig(statutsStockes).fiche

  /**
   * Le réglage courant laisse-t-il UNE seule famille rendable sur la fiche ?
   *
   * ⚠️ Le test porte sur ce qui RESTE, jamais sur le nombre de cases décochées : une famille
   * dont toutes les Listes rouges sont masquées ne rend rien non plus, et l'admin voit
   * pourtant sa case encore cochée (le cas mesuré : `Liste rouge` est la seule famille de
   * 1 703 espèces sur 2 641).
   */
  const aucunStatutRendable =
    inventaireStatuts.familles.length > 0 &&
    inventaireStatuts.familles.every((f) => {
      if (familleEstMasquee(famillesMasquees, f.cle)) return true
      // ⚠️ **Le prédicat PARTAGÉ, jamais un `includes('rouge')` recopié ici.** L'inline
      // d'origine était un troisième exemplaire de la règle, et il était français : sur une
      // base belge (`'Rode lijst'`) l'admin pouvait masquer toutes les Listes rouges, vider
      // les fiches, et ne jamais voir l'avertissement. Relevé en revue adverse de S6.
      if (!estFamilleListeRouge(f.cle)) return false
      return inventaireStatuts.listes.every((l) => listesMasquees.includes(l.cle))
    })

  return (
    <>
      <AdminCard
        titre="Actions pages espèce"
        icone={SlidersHorizontal}
        modifieLe={dates.features}
        description="Actions du menu des graphiques sur les fiches espèce/taxon. Les boutons désactivés sont complètement absents (pas seulement grisés)."
      >
        <div data-testid="actions-especes-toggles">
          <ToggleList
            elements={CHART_FEATURE_LABELS.map(({ key, label, description }) => ({
              cle: key,
              libelle: label,
              aide: description,
              actif: ficheEffectiveFlag(ficheFeatures, key),
            }))}
            onChange={(cle) => toggleFicheFeature(cle as ChartFeatureKey)}
          />
        </div>
      </AdminCard>

      <AdminCard
        titre="Filtres fiche taxon"
        icone={Search}
        modifieLe={dates.filters_config_fiche}
        description="Restreint les observations affichées dans une fiche ouverte."
      >
        <SortableToggleList
          items={ficheItems as SortableItem[]}
          onChange={(items) =>
            draft.modifier('filters_config_fiche', () => ordonner(items as AdminConfig['filters_config']))
          }
          showVisibleByDefault={false}
        />
      </AdminCard>

      {/* Comportement sur les gros taxons (story opt-in #6) — UN SEUL contrôle humain : 3 paliers
          radio (vitesse vs profondeur), jamais deux nombres nus. Le couple technique (seuil de #2 +
          flag masque de #3) est DÉRIVÉ en interne ; le mot `tooLarge` est banni de l'UI. Le détail
          chiffré et l'interrupteur « Masquer le bouton » sont repliés dans « Avancé ». */}
      <AdminCard
        titre="Comportement sur les gros taxons"
        icone={Gauge}
        modifieLe={dates.fiche_config}
        description="Choisissez jusqu’où laisser explorer les fiches des plus gros taxons. Au-delà d’un certain volume d’observations, une fiche passe en lecture seule (les filtres lieu/mois/année restent actifs)."
      >
        {/* Groupe radio 3 paliers (AC1/AC2) — wording orienté EFFET. */}
        <fieldset className="space-y-3">
          <legend className="sr-only">Niveau d&apos;exploration autorisé sur les gros taxons</legend>
          {PROFIL_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex items-start gap-3 cursor-pointer rounded-lg p-2 -m-2 hover:bg-white/5 transition-colors"
            >
              <input
                type="radio"
                name="fiche-volume-profil"
                value={opt.value}
                checked={profil === opt.value}
                onChange={() => applyProfil(opt.value)}
                className="w-4 h-4 mt-0.5 shrink-0"
              />
              <div>
                <p className="text-sm font-medium text-(--admin-text)">{opt.label}</p>
                <p className="text-xs text-(--admin-text-muted) mt-0.5">{opt.help}</p>
              </div>
            </label>
          ))}
          {profil === null && (
            <AdminNotice ton="info">
              Réglage personnalisé (défini ci-dessous dans « Avancé »). Choisissez un palier
              pour revenir à un comportement prédéfini.
            </AdminNotice>
          )}
        </fieldset>

        {/* Accordéon « Avancé » (AC4) — détail chiffré + interrupteur du masque, replié par défaut. */}
        <div>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            aria-expanded={advancedOpen}
            aria-controls={avanceId}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-(--admin-text-muted) hover:text-(--admin-text) transition-colors"
          >
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
            />
            Avancé : réglage fin du seuil
          </button>

          {advancedOpen && (
            <div id={avanceId} className="mt-4 space-y-4">
              {/* Seuil brut (story opt-in #2) — ABAISSEMENT par tenant, borné
                  [PLANCHER, 60000] : un seuil > 60 000 n'est pas saisissable (rouvrirait
                  le Chemin 1, NO-GO spike) et le serveur re-clampe (Zod + lecture). */}
              <div>
                <h3 className="text-sm font-medium text-(--admin-text) mb-2">Seuil de bascule en lecture seule</h3>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER}
                    max={DONNEES_TROP_VOLUMINEUSES_THRESHOLD}
                    step={1000}
                    value={saisieSeuil}
                    onChange={(e) => setSaisieSeuil(e.target.value)}
                    onBlur={handleThresholdBlur}
                    aria-label="Seuil d'observations de bascule en lecture seule"
                    className="w-40 px-3 py-2 rounded-lg bg-white/5 border border-white/15 text-sm text-gray-100 focus:outline-none focus:border-white/40"
                  />
                  <span className="text-xs text-(--admin-text-muted)">
                    observations · plage{' '}
                    {DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER.toLocaleString('fr-FR')} à{' '}
                    {DONNEES_TROP_VOLUMINEUSES_THRESHOLD.toLocaleString('fr-FR')} (défaut{' '}
                    {DONNEES_TROP_VOLUMINEUSES_THRESHOLD.toLocaleString('fr-FR')})
                  </span>
                </div>
              </div>

              {/* Masquage du bouton opt-in (story opt-in #3, AC5) — vitrine en lecture seule guidée. */}
              <AdminToggle
                libelle="Masquer le bouton « Activer les filtres »"
                aide="Sur une fiche en lecture seule (gros taxon), cache le bouton qui réactive l’interactivité. Utile pour une vitrine en démonstration guidée. Désactivé par défaut (le bouton est proposé)."
                actif={reglage.optin_interactivite_masque}
                onChange={toggleMasqueOptin}
              />
            </div>
          )}
        </div>
      </AdminCard>

      {/* Statuts de conservation, moitié `fiche` (story `backlog-statuts-s6`). ⚠️ **IDIOME
          INVERSÉ** : les cases sont cochées par défaut et DÉCOCHER masque. Les membres viennent
          de la base du tenant, jamais d'une liste codée en dur. Chiffrer AVANT le clic est
          délibéré : « masquer la Liste rouge » ou « retirer leur encart à 1 703 espèces ». */}
      <AdminCard
        titre="Statuts de conservation sur la fiche"
        icone={ShieldCheck}
        modifieLe={dates.statuts_config}
        description="Ce que le bloc « Détail des statuts » des fiches espèce affiche. Tout est affiché tant que vous ne retirez rien."
      >
        <div className="space-y-4" data-testid="statuts-especes-config">
          {inventaireStatuts.listes.length === 0 && inventaireStatuts.familles.length === 0 ? (
            <AdminNotice ton="info">
              Les statuts de cette base ne sont pas déterminables pour l&apos;instant : les
              réglages ci-dessous n&apos;ont rien à proposer. Le reste de la page fonctionne
              normalement.
            </AdminNotice>
          ) : (
            <>
              {/* (c) — quelles Listes rouges apparaissent sur la fiche */}
              {inventaireStatuts.listes.length > 0 && (
                <fieldset className="space-y-1">
                  <legend className="text-sm font-medium text-(--admin-text)">
                    Listes rouges affichées sur la fiche
                  </legend>
                  {inventaireStatuts.listes.map((l) => {
                    const visible = !listesMasquees.includes(l.cle)
                    return (
                      <label key={l.cle} className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={visible}
                          onChange={() =>
                            modifierFiche((fiche) => ({
                              ...fiche,
                              // Le `filter` en amont du `push` n'est pas décoratif : deux
                              // `onChange` batchés sur la même case écrivaient un doublon, qui
                              // faisait bouger l'empreinte, écrivait une ligne DB pour rien et
                              // revalidait 24 h de cache catalogue.
                              listesMasquees: visible
                                ? [...fiche.listesMasquees.filter((c) => c !== l.cle), l.cle]
                                : fiche.listesMasquees.filter((c) => c !== l.cle),
                            }))
                          }
                        />
                        <span className="text-xs text-(--admin-text)">
                          {libelleListeLr(l, regionsLr)}
                          <span className="text-(--admin-text-muted)">
                            {' : '}
                            {l.nbTaxons.toLocaleString('fr-FR')} espèce
                            {l.nbTaxons > 1 ? 's' : ''}
                            {l.nbExclusifs > 0 &&
                              ` · ${l.nbExclusifs.toLocaleString('fr-FR')} n'${l.nbExclusifs > 1 ? 'ont' : 'a'} que celle-ci`}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </fieldset>
              )}

              {/* (d) — quelles familles apparaissent sur la fiche */}
              {inventaireStatuts.familles.length > 0 && (
                <fieldset className="space-y-1">
                  <legend className="text-sm font-medium text-(--admin-text)">
                    Familles de statuts affichées sur la fiche
                  </legend>
                  {inventaireStatuts.familles.map((f) => {
                    // ⚠️ Comparaison NORMALISÉE, la même que le rendu de la fiche : à l'octet,
                    // une famille dont la casse a changé en amont restait cochée ici tout en
                    // étant masquée là-bas, et le clic « rétablir » ajoutait un doublon au
                    // masque au lieu de le retirer.
                    const visible = !familleEstMasquee(famillesMasquees, f.cle)
                    return (
                      <label key={f.cle} className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={visible}
                          onChange={() =>
                            modifierFiche((fiche) => ({
                              ...fiche,
                              famillesMasquees: visible
                                ? [...fiche.famillesMasquees.filter((c) => cleFamille(c) !== cleFamille(f.cle)), f.cle]
                                : fiche.famillesMasquees.filter((c) => cleFamille(c) !== cleFamille(f.cle)),
                            }))
                          }
                        />
                        <span className="text-xs text-(--admin-text)">
                          {f.libelle}
                          <span className="text-(--admin-text-muted)">
                            {' : '}
                            {f.nbTaxons.toLocaleString('fr-FR')} espèce
                            {f.nbTaxons > 1 ? 's' : ''}
                            {f.nbExclusifs > 0 &&
                              ` · ${f.nbExclusifs.toLocaleString('fr-FR')} perdrai${f.nbExclusifs > 1 ? 'ent tout leur' : 't tout son'} encart`}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </fieldset>
              )}

              {/* ⚠️ L'avertissement porte sur le RÉSULTAT (« plus aucun encart »), jamais sur
                  « vous avez décoché N cases » : décocher la seule famille `Liste rouge` suffit
                  à vider le bloc de 64,5 % des fiches d'une base réelle, et l'admin voit alors six
                  cases encore cochées. Même famille de piège que `isCouchesPanelVisible`. */}
              {aucunStatutRendable && (
                <AdminNotice ton="avertissement" data-testid="statuts-avertissement-vide">
                  Avec ce réglage, les fiches espèce n&apos;affichent plus aucun détail des
                  statuts. Le bandeau de badges en haut de fiche, lui, reste affiché : les
                  masques composent le détail, ils ne changent pas le statut retenu.
                </AdminNotice>
              )}
            </>
          )}
        </div>
      </AdminCard>

      {/* Story backlog-admin-13c : la barre remplace le bouton et le toast de la page. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
