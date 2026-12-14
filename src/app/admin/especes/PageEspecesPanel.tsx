// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Espèces › Page Espèces » (story backlog-admin-14a) : ce que la page `/especes` affiche
 * autour de l'arbre du vivant, et ce qu'on peut y filtrer. Trois réglages de l'onglet Espèces de
 * l'ancien écran Fonctionnalités, déplacés tels quels :
 *  - la composition de la page (`features.show_apropos_especes`, clé logique `features_especes`) ;
 *  - les filtres de l'arbre du vivant (`filters_config_arbre`, raccourcis compris) ;
 *  - la moitié `carte` de `statuts_config` (pastille, Liste rouge privilégiée) ;
 *  - la moitié `patrimoniale` de `statuts_config` (story `backlog-patrimoniale-definition-instance`) :
 *    ce que l'observatoire appelle une espèce patrimoniale, pour tout l'observatoire.
 * Les représentations de l'arbre (`representations_config`) sont réglées sur la même page, par le
 * composeur (`ArbreVivantComposer`), que ce panneau rend avec SON brouillon (story
 * backlog-admin-13c) : une page, un brouillon, une barre d'enregistrement, un lot.
 *
 * ⛔ **`statuts_config` est écrit par DEUX pages** (AC8) : celle-ci n'en écrit que les moitiés
 * `carte` et `patrimoniale`, sur la dernière valeur PERSISTÉE de la moitié `fiche` (page « Fiche
 * espèce et taxon »), qui re-poste à son tour les deux autres telles que la base les porte.
 * `statuts_config` n'a pas d'écriture par chemin : la clé part entière, l'autre moitié telle que la
 * base la porte, absences comprises (`sanitizeStoredStatuts`).
 */

import { useState, useEffect, useId } from 'react'
// preview-lien-exempt: lien de NAVIGATION ADMIN vers « Fiche espèce et taxon » — l'écran admin lit
// la configuration RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import { ListTree, PanelRight, ShieldAlert, Star } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin, ToggleList } from '@/components/admin/kit'
import { SortableToggleList } from '@/components/admin/SortableToggleList'
import type { SortableItem } from '@/components/admin/SortableToggleList'
import {
  getDefaultArbreFilterItems,
  grouperEntreesArbre,
  mergeFilterItemsWithRegistry,
  ARBRE_FILTER_REGISTRY,
} from '@/lib/filterConfig'
import type { AdminConfig, AdminConfigKey } from '@/lib/adminConfig'
import { egalProfond, versionLue } from '@/lib/adminDraft'
import { formaterModifieLe, plusRecenteModifieLe } from '@/lib/formaterModifieLe'
import {
  N_RACCOURCI_MAX,
  N_RACCOURCI_MIN,
  nAdmis,
  resolveParametresRaccourcis,
  sansNIllisible,
  type CleRaccourciParametre,
} from '@/lib/especes/raccourcisParametres'
import { loadAdminConfig } from '@/lib/data/admin'
import { DEFAULT_FEATURES_ECRAN } from '@/components/admin/featuresEcran'
import {
  CATEGORIES_LR_REGLABLES,
  resolveStatutsConfig,
  sanitizeStoredStatuts,
  INVENTAIRE_STATUTS_VIDE,
  type InventaireStatuts,
  type StatutsConfig,
} from '@/lib/statutsConfig'
import { empreintePatrimoniale, empreinteStatuts, libelleListeLr, type MoitieCarte } from './statutsAdmin'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { phraseMethodePatrimoniale } from '@/lib/patrimonialeTexte'
import { libelleCategorieLR } from '@/utils/lrMapping'
import ArbreVivantComposer, { VERS_LOT_REPRESENTATIONS } from './ArbreVivantComposer'
import {
  cdSigNormalises,
  optionsRegionRef,
  phraseCoherenceFiltre,
  phraseProposition,
  propositionRegion,
  regionAbsenteAvertie,
  regionRefStockee,
  VALEUR_PLUSIEURS_REGIONS,
  type RegionLrPresente,
} from './regionRefAdmin'
import { libelleRegion } from '@/lib/especes/libellesPorteesLr'
import { seedFromRaw } from './arbreComposerReducers'

/** Résout une liste persistée vers items éditables (défaut registre si vide — INV-E). */
function resolveItems(
  saved: AdminConfig['filters_config'],
  registry: Parameters<typeof mergeFilterItemsWithRegistry>[1],
  getDefault: () => AdminConfig['filters_config'],
): AdminConfig['filters_config'] {
  return saved.length > 0 ? mergeFilterItemsWithRegistry(saved, registry) : getDefault()
}

/**
 * L'ordre STOCKÉ des filtres de l'arbre : l'ordre affiché, groupe après groupe, `order` réindexé
 * (le résolveur ne lit que `order`). Appliqué au chargement et à chaque geste : le brouillon EST ce
 * qui part au lot, et un aller-retour ne compte aucune modification.
 */
function ordonnerArbre(items: AdminConfig['filters_config']): AdminConfig['filters_config'] {
  return grouperEntreesArbre(items)
    .flatMap((g) => g.items)
    .map((item, order) => ({ ...item, order }))
}

/**
 * Un geste dans la liste d'UN groupe recompose le tableau à plat, groupe après groupe ; l'entrée
 * EEE masquée (story `backlog-filtres-especes-12`, AC3) est remise à son index.
 */
export function recomposerArbre(
  courants: AdminConfig['filters_config'],
  groupes: readonly { id: string; items: AdminConfig['filters_config'] }[],
  groupeId: string,
  items: AdminConfig['filters_config'],
  eeeMasque: boolean,
): AdminConfig['filters_config'] {
  const visibles = groupes.flatMap((g) => (g.id === groupeId ? items : g.items))
  const iMasque = eeeMasque ? courants.findIndex((i) => i.key === 'raccourci_eee') : -1
  if (iMasque >= 0) visibles.splice(Math.min(iMasque, visibles.length), 0, courants[iMasque])
  // La position dans `visibles` fait foi : groupe après groupe, l'entrée EEE masquée déjà
  // réinsérée à son index. `arrayMove` ne touche pas `order` ; trier sur l'ancien annulerait le geste.
  return ordonnerArbre(visibles.map((item, order) => ({ ...item, order })))
}

const lireN = (saisie: string): number | null => nAdmis(saisie.trim() === '' ? NaN : Number(saisie))

/**
 * Comment les clés du brouillon partent dans le lot (story backlog-admin-13c).
 *
 * ⛔ `features` part sous la clé LOGIQUE `features_especes` (`jsonb_set` path-scopé, feuille RACINE
 * de `features`), jamais `features` : la clé réelle remplacerait `value` en entier et effacerait les
 * réglages des autres pages (BAS-10-A). Le fragment ne porte que la valeur RÉSOLUE (`!== false`) ;
 * `valeurComplete` (l'état de l'écran) ne sert qu'à la charge du bac à sable, où le fragment seul
 * emporterait une section amputée que le schéma du preview refuserait EN BLOC (story BAS-10).
 * `representations_config` part sérialisé par `toStatePayload` (`VERS_LOT_REPRESENTATIONS`).
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  features_especes: (_reference, brouillon) => {
    const features = brouillon as AdminConfig['features']
    return [
      {
        key: 'features_especes' as AdminConfigKey,
        data: { show_apropos_especes: features.show_apropos_especes !== false },
        options: { valeurComplete: features },
      },
    ]
  },
  /**
   * ⛔ La moitié `carte` part ENTIÈRE (pilule et préférence résolues), comme l'écrivait l'ancien
   * bouton (AC9) ; la moitié `fiche` telle que la base la porte (AC8 de 14a). Le brouillon, lui, ne
   * garde que le champ touché : basculer la pastille compte une modification, pas deux.
   */
  statuts_config: (_reference, brouillon) => {
    const stocke = brouillon as StatutsConfig
    const { carte } = resolveStatutsConfig(stocke)
    return [
      {
        key: 'statuts_config',
        data: sanitizeStoredStatuts({ ...stocke, carte: { pilule: carte.pilule, liste_preferee: carte.listePreferee } }),
      },
    ]
  },
  ...VERS_LOT_REPRESENTATIONS,
}

/** La date d'une clé du brouillon vit sous sa clé de TABLE (`features_especes` date `features`). */
const CLE_DE_TABLE: Readonly<Record<string, string>> = { features_especes: 'features' }

export function PageEspecesPanel({
  inventaireStatuts = INVENTAIRE_STATUTS_VIDE,
  raccourciEeeDisponible = null,
  previewDisponible = false,
  regionsLr = null,
  regionsNonActivees = null,
}: {
  /**
   * Story `backlog-lr-regionale-noms-de-lieux` (lot B, AC9) : les Listes rouges régionales que la
   * base a activées, lues par la page serveur (`getRegionsLrPresentes`). Les seules choisissables,
   * et les seules que lisent la proposition, le menu de la Liste rouge privilégiée et la phrase de
   * cohérence. `null` : base illisible, la carte le dit et ne propose rien.
   */
  regionsLr?: RegionLrPresente[] | null
  /**
   * Story `backlog-lr-region-ref-liste-complete` : les LRR que TaxRef porte et que la base n'a pas
   * activées (`getRegionsLrNonActivees`), montrées grisées dans la liste, jamais choisissables.
   * ⛔ Jamais mêlées à `regionsLr`. `null` (défaut) : illisibles, la liste montre les seules activées.
   */
  regionsNonActivees?: RegionLrPresente[] | null
  /**
   * Membres RÉELS de la base du tenant (story `backlog-statuts-s6`, AC5/AC6) — les Listes rouges que
   * la pastille peut privilégier. Lu par le Server Component parent. Inventaire vide ⇒ la section
   * le DIT (« périmètre non déterminable »), elle n'invente pas.
   */
  inventaireStatuts?: InventaireStatuts
  /**
   * Story `backlog-filtres-especes-12` (AC3) : la base porte-t-elle des espèces exotiques
   * envahissantes ? `false` : le raccourci n'est pas proposé (masqué de la liste, gardé tel quel à
   * l'enregistrement). `null` (défaut) : non déterminable, il est proposé.
   */
  raccourciEeeDisponible?: boolean | null
  /** Story backlog-admin-10 (AC8) : « Prévisualiser » seulement en bac à sable, valeur SERVEUR. */
  previewDisponible?: boolean
}) {
  const listePrefereeId = useId()
  const regionRefId = useId()
  const [dates, setDates] = useState<Record<string, string | null>>({})

  // Story backlog-admin-13c : UN brouillon pour la page entière, panneau et composeur de l'arbre,
  // une barre, un lot : tout passe ou rien (story backlog-admin-06, AC11).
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

  // Story `backlog-filtres-especes-12` (AC6) : les N des raccourcis, SAISIS (chaîne, pour qu'une
  // saisie en cours ne soit pas réécrite). Une saisie hors bornes n'entre pas au brouillon et
  // bloque la barre : elle n'est jamais ramenée à la borne.
  const [nSaisis, setNSaisis] = useState<Record<CleRaccourciParametre, string> | null>(null)

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    charger(
      'filters_config_arbre',
      ordonnerArbre(
        sansNIllisible(
          resolveItems(data.config.filters_config_arbre ?? [], ARBRE_FILTER_REGISTRY, getDefaultArbreFilterItems),
        ),
      ),
      versionLue(data, 'filters_config_arbre'),
    )
    // La valeur de la clé logique est la section `features` COMPLÈTE de l'écran ; sa version est
    // celle de la clé de TABLE `features`.
    charger('features_especes', { ...DEFAULT_FEATURES_ECRAN, ...data.config.features }, versionLue(data, 'features'))
    // ⛔ `statuts_config` tel que STOCKÉ (assaini, absences préservées) : la moitié `fiche` part telle
    // que la base la porte (AC8 de 14a), jamais l'état d'une autre page ni un résolveur.
    charger(
      'statuts_config',
      sanitizeStoredStatuts((data.config as { statuts_config?: unknown }).statuts_config),
      versionLue(data, 'statuts_config'),
    )
    // `data.config.representations_config` = brut stocké (`undefined` si vierge) : `seedFromRaw`
    // passe la composition par `getRepresentationsConfig` et la profondeur par `getRadialDepth`.
    charger('representations_config', seedFromRaw(data.config.representations_config), versionLue(data, 'representations_config'))
    // Story `backlog-lr-regionale-noms-de-lieux` (lot B) : la région telle que STOCKÉE.
    charger('region_ref', regionRefStockee(data.config.region_ref), versionLue(data, 'region_ref'))
    setDates({
      filters_config_arbre: data.updatedAt['filters_config_arbre'] ?? null,
      features: data.updatedAt['features'] ?? null,
      statuts_config: data.updatedAt['statuts_config'] ?? null,
      representations_config: data.updatedAt['representations_config'] ?? null,
      region_ref: data.updatedAt['region_ref'] ?? null,
    })
  }, [data, charger])

  const arbreItems = draft.valeur<AdminConfig['filters_config']>('filters_config_arbre')
  const arbreReference = draft.reference<AdminConfig['filters_config']>('filters_config_arbre')
  const features = draft.valeur<AdminConfig['features']>('features_especes')
  const statutsStockes = draft.valeur<StatutsConfig>('statuts_config')
  const regionRef = draft.valeur<{ cd_sig: string[] }>('region_ref')

  // Les saisies de N repartent du brouillon quand il revient à la référence : au chargement, après
  // « Annuler », après un enregistrement. Jamais pendant une saisie : une frappe refusée garde sa
  // chaîne, une frappe admise est déjà dans le brouillon.
  useEffect(() => {
    if (!arbreItems || !egalProfond(arbreItems, arbreReference)) return
    const parametres = resolveParametresRaccourcis(arbreItems)
    setNSaisis({ raccourci_non_revues: String(parametres.nNonRevues), raccourci_nouvelles: String(parametres.nNouvelles) })
  }, [arbreItems, arbreReference])

  if (loading || (data && (arbreItems === undefined || nSaisis === null))) {
    return <ChargementAdmin hauteurs={['h-48', 'h-48']} />
  }

  if (loadError || !arbreItems || !features || !statutsStockes || !regionRef || !nSaisis) return <ErreurChargementAdmin />

  /** Story `backlog-filtres-especes-12` : une saisie de N, écrite dans l'entrée si elle est admise. */
  const saisirN = (cle: CleRaccourciParametre, valeur: string) => {
    setNSaisis((s) => (s ? { ...s, [cle]: valeur } : s))
    const n = lireN(valeur)
    if (n !== null) {
      draft.modifier<AdminConfig['filters_config']>('filters_config_arbre', (items) =>
        items.map((i) => (i.key === cle ? { ...i, n } : i)),
      )
    }
  }
  const nInvalide = (Object.keys(nSaisis) as CleRaccourciParametre[]).some((cle) => lireN(nSaisis[cle]) === null)

  /**
   * Bascule le panneau « À propos » de `/especes` (story backlog-apropos-especes-optionnel).
   *
   * ⚠️ `prev.show_apropos_especes === false` et NON `!prev.show_apropos_especes` : la page
   * lit `!== false` (fail-open sur le statu quo VISIBLE, ADR-04). Un `!` naïf serait
   * l'inverse exact sur toute valeur illisible écrite hors API (`null`, `"oui"` en psql) —
   * l'écran afficherait « éteint » pendant que la page montre le panneau, et le premier
   * clic l'« allumerait » au lieu de l'éteindre. Ici l'état affiché suit ce que la page rend.
   * Revenir au rendu persisté rend la référence exacte : un aller-retour ne compte rien.
   */
  const basculerApropos = () => {
    const reference = draft.reference<AdminConfig['features']>('features_especes')
    draft.modifier<AdminConfig['features']>('features_especes', (prev) => {
      const voulu = prev.show_apropos_especes === false
      if (reference && (reference.show_apropos_especes !== false) === voulu) return reference
      return { ...prev, show_apropos_especes: voulu }
    })
  }

  /**
   * La moitié `carte` éditée, la moitié `fiche` telle que la BASE la porte (AC8 de 14a). Un retour
   * au même rendu résolu rend la référence exacte (story backlog-admin-13b) : un aller-retour ne
   * compte rien et n'écrit jamais une ligne identique.
   */
  const modifierCarte = (f: (carte: MoitieCarte) => MoitieCarte) => {
    const reference = draft.reference<StatutsConfig>('statuts_config') ?? {}
    draft.modifier<StatutsConfig>('statuts_config', (prev) => {
      const avant = resolveStatutsConfig(prev).carte
      const carte = f(avant)
      const carteStockee: NonNullable<StatutsConfig['carte']> = { ...prev.carte }
      if (carte.pilule !== avant.pilule) carteStockee.pilule = carte.pilule
      if (carte.listePreferee !== avant.listePreferee) carteStockee.liste_preferee = carte.listePreferee
      const suivant = sanitizeStoredStatuts({ ...prev, carte: carteStockee })
      return empreinteStatuts(resolveStatutsConfig(suivant)) === empreinteStatuts(resolveStatutsConfig(reference))
        ? reference
        : suivant
    })
  }

  /**
   * La moitié `patrimoniale` éditée (story `backlog-patrimoniale-definition-instance`, AC5). Le
   * brouillon ne garde que le champ touché : une case de catégorie écrit la liste entière (on stocke
   * l'INCLUSION), la case de protection son booléen. Un retour au rendu de la référence rend la
   * référence exacte : un aller-retour ne compte rien.
   */
  const modifierPatrimoniale = (f: (d: DefinitionPatrimoniale) => DefinitionPatrimoniale) => {
    const reference = draft.reference<StatutsConfig>('statuts_config') ?? {}
    draft.modifier<StatutsConfig>('statuts_config', (prev) => {
      const avant = resolveStatutsConfig(prev).patrimoniale
      const apres = f(avant)
      const stockee: NonNullable<StatutsConfig['patrimoniale']> = { ...prev.patrimoniale }
      const categories = (d: DefinitionPatrimoniale) => [...d.categoriesLr].sort().join('|')
      if (categories(apres) !== categories(avant)) {
        // Ordre de gravité, sans doublon : ce que le schéma d'écriture accepte.
        stockee.categories_lr = CATEGORIES_LR_REGLABLES.filter((c) => apres.categoriesLr.has(c))
      }
      if (apres.protection !== avant.protection) stockee.protection = apres.protection
      const suivant = sanitizeStoredStatuts({ ...prev, patrimoniale: stockee })
      return empreinteStatuts(resolveStatutsConfig(suivant)) === empreinteStatuts(resolveStatutsConfig(reference))
        ? reference
        : suivant
    })
  }

  /** État AFFICHÉ du panneau « À propos » — `!== false`, exactement ce que la page rend (ADR-04). */
  const aproposVisible = features.show_apropos_especes !== false
  const statuts = resolveStatutsConfig(statutsStockes)
  const patrimoniale = statuts.patrimoniale
  // `statuts_config` est une clé, partagée par deux cartes : chacune dit si SA moitié a changé.
  const statutsReference = resolveStatutsConfig(draft.reference<StatutsConfig>('statuts_config') ?? {})
  const patrimonialeModifiee = empreintePatrimoniale(patrimoniale) !== empreintePatrimoniale(statutsReference.patrimoniale)
  // Story `backlog-admin-30` (AC3) : la moitié `carte` est partagée par deux cartes, la pastille
  // reste dans « Composition », la liste privilégiée part dans « Listes rouges ».
  const piluleModifiee = statuts.carte.pilule !== statutsReference.carte.pilule
  const listePrefereeModifiee = statuts.carte.listePreferee !== statutsReference.carte.listePreferee
  const listePreferee = statuts.carte.listePreferee
  /** Le masque de la FICHE tel que persisté : lu (avertissement AC8), jamais édité ici. */
  const listesMasquees = statuts.fiche.listesMasquees
  /**
   * La liste préférée existe-t-elle encore dans la base de ce tenant ? Une préférence ORPHELINE
   * (AC7 : jamais nettoyée) doit rester VISIBLE, sinon l'admin subit un réglage qu'il ne peut ni
   * lire ni retirer.
   */
  const listePrefereeOrpheline =
    listePreferee !== null && !inventaireStatuts.listes.some((l) => l.cle === listePreferee)

  // Story backlog-admin-14b (AC14) : page lourde, ses cartes se replient ; repliée, une carte
  // dont une clé porte une modification non enregistrée le dit.
  const modifiees = new Set(draft.clesModifiees)

  // Story `backlog-lr-regionale-noms-de-lieux` (lot B) : la région de référence du BROUILLON. Un
  // choix non enregistré lève déjà l'avertissement du filtre : l'écran montre ce qui sera servi.
  const cdSigRegion = cdSigNormalises(regionRef)
  const regionsConnues = new Set((regionsLr ?? []).map((r) => r.cd_sig))
  const regionsOrphelines = regionsLr === null ? [] : cdSigRegion.filter((c) => !regionsConnues.has(c))
  const plusieursRegions = cdSigRegion.length > 1 && regionsOrphelines.length === 0
  /** Choisir une région (ou aucune). Revenir au rendu de la référence la rend exacte : un aller-retour ne compte rien. */
  const choisirRegion = (cd: string | null) => {
    const reference = draft.reference<{ cd_sig: string[] }>('region_ref')
    const voulu = cd === null ? [] : [cd]
    draft.modifier<{ cd_sig: string[] }>('region_ref', () =>
      reference && egalProfond(cdSigNormalises(reference), voulu) ? reference : { cd_sig: voulu },
    )
  }
  // Story `backlog-lr-region-ref-liste-complete` : la liste montre aussi, grisées, les LRR que la
  // base n'a pas activées ; la liste s'affiche dès que TaxRef en porte une (AC8).
  const optionsRegion = optionsRegionRef(regionsLr ?? [], regionsNonActivees, cdSigRegion)
  const regionsAMontrer = (regionsLr?.length ?? 0) + (regionsNonActivees?.length ?? 0)
  const avertirRegion = regionAbsenteAvertie(arbreItems, cdSigRegion)
  const phraseCoherence = phraseCoherenceFiltre(arbreItems, cdSigRegion, statuts.carte.listePreferee, regionsLr ?? [])
  // Story `backlog-admin-30` (AC4) : la liste privilégiée du BROUILLON est une LRR que la base porte,
  // la région de référence du brouillon n'est pas la sienne : proposer de l'accorder, d'un clic.
  const proposition = propositionRegion(listePreferee, cdSigRegion, regionsLr)

  return (
    <>
      {/* Story backlog-admin-13c (S3-D4, règle 4) : « Composition » n'avait qu'un interrupteur, elle
          est fusionnée dans sa voisine du même sujet, les statuts que montrent les cards. La carte
          écrit `features` (clé logique) et `statuts_config` : sa date est la plus récente des deux.
          Story `backlog-admin-30` (AC3) : la Liste rouge privilégiée est partie dans « Listes
          rouges » ; la pastille reste ici, et avec elle « ce que ses cards montrent des statuts ». */}
      <AdminCard
        titre="Composition de la page Espèces"
        icone={PanelRight}
        modifieLe={plusRecenteModifieLe(dates.features, dates.statuts_config)}
        repliable
        modifiee={modifiees.has('features_especes') || piluleModifiee}
        description={
          <>
            Ce que la page Espèces affiche autour de l&apos;arbre du vivant, et ce que ses cards
            montrent des statuts. Ce que la fiche en affiche se règle sur la page{' '}
            <Link href="/admin/especes/fiche" className="font-medium underline">
              Fiche espèce et taxon
            </Link>
            .
          </>
        }
      >
        <div data-testid="composition-especes-toggles">
          <ToggleList
            elements={[
              {
                cle: 'apropos',
                libelle: 'Panneau « À propos »',
                // La description dit ce qui DISPARAÎT, pas ce que la case fait : un admin doit
                // pouvoir prédire l'effet de son clic sans ouvrir la page.
                aide:
                  'Panneau bas de la colonne de droite : description encyclopédique du taxon regardé, ' +
                  'sa période d’apparition et la signature de l’éditeur. Désactivé, ces trois contenus ' +
                  'disparaissent de la page et la liste d’espèces occupe toute la colonne.',
                actif: aproposVisible,
              },
              {
                cle: 'pilule',
                libelle: 'Pastille Liste rouge sur les cards',
                aide:
                  'La pastille colorée et son lien vers les statuts de la fiche. Désactivée, la phrase ' +
                  'qui l’explique disparaît avec elle.',
                actif: statuts.carte.pilule,
              },
            ]}
            onChange={(cle) =>
              cle === 'apropos' ? basculerApropos() : modifierCarte((c) => ({ ...c, pilule: !c.pilule }))
            }
          />
        </div>
      </AdminCard>

      {/* Story `backlog-admin-30` (AC3) : les deux réglages qui décident des Listes rouges, l'un sous
          l'autre. Deux clés (D-LR1) : la liste qui fait foi (`statuts_config.carte.liste_preferee`)
          et la région de référence (`region_ref`, story `backlog-lr-regionale-noms-de-lieux`, lot B).
          L'ancre sert le lien de l'avertissement du filtre Liste rouge régionale (AC5). */}
      <div id="listes-rouges" className="scroll-mt-24">
        <AdminCard
          titre="Listes rouges"
          icone={ShieldAlert}
          modifieLe={plusRecenteModifieLe(dates.statuts_config, dates.region_ref)}
          repliable
          modifiee={listePrefereeModifiee || modifiees.has('region_ref')}
          description="Quelle Liste rouge fait foi sur votre observatoire, et quelle région est la sienne."
        >
          <div className="space-y-1" data-testid="statuts-especes-config">
            {inventaireStatuts.listes.length === 0 && inventaireStatuts.familles.length === 0 ? (
              <AdminNotice ton="info">
                Les statuts de cette base ne sont pas déterminables pour l&apos;instant : la Liste rouge
                privilégiée n&apos;a rien à proposer. Le reste de la page fonctionne normalement.
              </AdminNotice>
            ) : (
              <>
                {/* (b) — la Liste rouge privilégiée */}
                <label htmlFor={listePrefereeId} className="text-sm font-medium text-(--admin-text) block">
                  Liste rouge privilégiée
                </label>
                {/* ⚠️ Cette phrase disait « la pastille ET LE BADGE DE LA FICHE ». Le badge
                    consolidé de la fiche espèce a été retiré le 2026-08-06 : il ne reste plus
                    aucune surface de fiche qui tranche entre deux Listes rouges (le bloc
                    « Détail des statuts » les affiche TOUTES, il n'a pas de verdict à orienter).
                    Nommer une surface morte dans une aide d'écran, c'est un écran qui ment.
                    Story `backlog-admin-30` (AC6) : les espèces patrimoniales la suivent aussi
                    (`getListeLrPreferee`, routes catalogue et espèces d'un taxon). */}
                <p className="text-xs text-(--admin-text-muted)">
                  Celle qui fait foi quand une espèce en porte plusieurs : la pastille des cards et la
                  liste des espèces patrimoniales la citent en priorité. Une espèce qui ne la porte pas
                  garde la règle habituelle : nationale, puis régionale, puis européenne ou mondiale.
                </p>
                <select
                  id={listePrefereeId}
                  className="w-full rounded bg-white/5 border border-white/10 px-2 py-1.5 text-sm"
                  value={listePreferee ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? null : e.target.value
                    modifierCarte((c) => ({ ...c, listePreferee: v }))
                  }}
                >
                  <option value="">Aucune : la règle habituelle</option>
                  {/* Préférence ORPHELINE : la liste a disparu de la base (import, changement
                      de référentiel). AC7 dit de ne PAS la nettoyer — elle doit donc rester
                      VISIBLE, sinon l'admin subit un réglage qu'il ne peut ni lire ni retirer. */}
                  {listePrefereeOrpheline && (
                    <option value={listePreferee as string}>{listePreferee}, absente de la base</option>
                  )}
                  {inventaireStatuts.listes.map((l) => (
                    <option key={l.cle} value={l.cle}>
                      {libelleListeLr(l, regionsLr)}
                    </option>
                  ))}
                </select>
                {listePrefereeOrpheline && (
                  <AdminNotice ton="avertissement" data-testid="statuts-preferee-orpheline">
                    Cette liste n&apos;est plus présente dans la base : la préférence reste
                    enregistrée mais ne s&apos;applique à aucune espèce. Elle redeviendra active
                    si la liste revient.
                  </AdminNotice>
                )}
                {/* AC8 (backlog-admin-14a) — l'avertissement reste ICI, sur la page de la pastille,
                    avec un lien vers la page qui porte le masque. Il lit le masque PERSISTÉ :
                    cette page ne l'édite pas. */}
                {listePreferee !== null && listesMasquees.includes(listePreferee) && (
                  <AdminNotice ton="avertissement" data-testid="statuts-preferee-masquee">
                    Cette liste est masquée sur les fiches : la pastille ne la cite pas tant
                    qu&apos;elle l&apos;est. Le masque se règle sur la page{' '}
                    <Link href="/admin/especes/fiche" className="font-medium underline">
                      Fiche espèce et taxon
                    </Link>
                    .
                  </AdminNotice>
                )}
              </>
            )}
          </div>

          {/* AC4 : proposer, jamais imposer (D2). Le clic ne touche que le brouillon : « Enregistrer »
              écrit les deux clés dans le même lot, « Annuler » rend les deux. */}
          {proposition && (
            <AdminNotice ton="info" data-testid="listes-rouges-proposition">
              <p>{phraseProposition(proposition)}</p>
              {/* Bouton secondaire, comme ceux de la barre (`SaveBar`) : l'encre d'accent du tenant,
                  survol par une ombre. Fond BLANC : la notice
                  est teintée (et opaque sans `color-mix`), l'encre n'y tiendrait pas 4,5:1. */}
              <button
                type="button"
                onClick={() => choisirRegion(proposition.cdSig)}
                className="mt-2 rounded-lg border border-(--color-accent-ink) bg-white px-3 py-1.5 text-xs font-medium text-(--color-accent-ink) transition-shadow enabled:hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent-ink)"
              >
                Faire de {proposition.nom} la région de référence
              </button>
            </AdminNotice>
          )}

          <div className="space-y-2" data-testid="region-ref-config">
            <label htmlFor={regionRefId} className="text-sm font-medium text-(--admin-text) block">
              Région de référence
            </label>
            <p className="text-xs text-(--admin-text-muted)">
              La région dont la Liste rouge régionale compte comme celle de l&apos;observatoire : le
              filtre Liste rouge de la page Espèces la propose sous son nom, et sur tout le site elle
              passe devant les Listes rouges des autres régions.
            </p>
            {regionsLr === null ? (
              <AdminNotice ton="info">
                Les Listes rouges régionales de cette base ne sont pas lisibles pour l&apos;instant : aucune
                région à proposer. Le reste de la page fonctionne normalement.
              </AdminNotice>
            ) : regionsAMontrer === 0 ? (
              <AdminNotice ton="info">
                Cette base ne porte aucune Liste rouge régionale : il n&apos;y a pas de région à choisir.
              </AdminNotice>
            ) : (
              <>
                <select
                  id={regionRefId}
                  className="w-full rounded bg-white/5 border border-white/10 px-2 py-1.5 text-sm"
                  value={optionsRegion.valeur}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v === VALEUR_PLUSIEURS_REGIONS) return
                    choisirRegion(v === '' ? null : v)
                  }}
                >
                  <option value="">Aucune : le filtre ne propose pas de Liste rouge régionale</option>
                  {/* AC6/AC7 : le réglage que les groupes ne portent pas reste VISIBLE (jamais
                      nettoyé) ; l'orphelin reste choisissable, « Plusieurs régions » ne l'est pas. */}
                  {optionsRegion.tete && (
                    <option value={optionsRegion.tete.valeur} disabled={optionsRegion.tete.desactivee}>
                      {optionsRegion.tete.libelle}
                    </option>
                  )}
                  {optionsRegion.groupes.map((g) => (
                    <optgroup key={g.libelle} label={g.libelle}>
                      {g.options.map((o) => (
                        <option key={o.valeur} value={o.valeur} disabled={o.desactivee}>
                          {o.libelle}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {optionsRegion.auMoinsUneGrisee && (
                  <p className="text-xs text-(--admin-text-muted)" data-testid="region-ref-non-activees">
                    Les régions grisées ont une Liste rouge dans TaxRef, mais votre base ne l&apos;a pas
                    activée : la choisir n&apos;aurait aucun effet. Pour en activer une, adressez-vous à la
                    personne qui administre votre base GeoNature.
                  </p>
                )}
              </>
            )}
            {regionsOrphelines.length > 0 && (
              <AdminNotice ton="avertissement" data-testid="region-ref-orpheline">
                Région réglée absente des Listes rouges régionales de la base :{' '}
                {regionsOrphelines.map((c) => libelleRegion(c, null)).join(', ')}. Le réglage reste enregistré
                et ne s&apos;applique à aucune espèce. Choisir une région le remplace.
              </AdminNotice>
            )}
            {plusieursRegions && (
              <AdminNotice ton="info" data-testid="region-ref-plusieurs">
                Plusieurs régions sont réglées :{' '}
                {cdSigRegion.map((c) => regionsLr?.find((r) => r.cd_sig === c)?.nom ?? libelleRegion(c, null)).join(', ')}.
                Choisir une région les remplace par celle-ci.
              </AdminNotice>
            )}
            {phraseCoherence && (
              <p className="text-xs text-(--admin-text-muted)" data-testid="region-ref-coherence">
                {phraseCoherence}
              </p>
            )}
          </div>
        </AdminCard>
      </div>

      {/* Story `backlog-patrimoniale-definition-instance` (AC5) : à côté de la Liste rouge
          privilégiée, l'autre réglage qui décide d'un verdict pour tout l'observatoire. L'ancre
          sert le lien du panneau « Personnaliser » de l'écran Graphiques (AC6). */}
      <div id="especes-patrimoniales" className="scroll-mt-24">
        <AdminCard
          titre="Espèces patrimoniales"
          icone={Star}
          modifieLe={dates.statuts_config}
          repliable
          modifiee={patrimonialeModifiee}
          description={
            <>
              Ce que l&apos;observatoire appelle une espèce patrimoniale. Le réglage vaut pour tout
              l&apos;observatoire : la liste des espèces patrimoniales des pages territoire et son
              export, la liste d&apos;espèces des fiches taxon et le raccourci « Patrimoniales » de la
              page Espèces.
            </>
          }
        >
          <div className="space-y-3" data-testid="patrimoniale-config">
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium text-(--admin-text)">Catégories de Liste rouge retenues</legend>
              <p className="text-xs text-(--admin-text-muted)">
                La catégorie lue est celle de la Liste rouge qui fait foi pour chaque espèce, la Liste
                rouge privilégiée comprise.
              </p>
              {CATEGORIES_LR_REGLABLES.map((code) => {
                const retenue = patrimoniale.categoriesLr.has(code)
                return (
                  <label key={code} className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={retenue}
                      onChange={() =>
                        modifierPatrimoniale((d) => {
                          const categories = new Set(d.categoriesLr)
                          if (retenue) categories.delete(code)
                          else categories.add(code)
                          return { ...d, categoriesLr: categories }
                        })
                      }
                    />
                    <span className="text-xs text-(--admin-text)">
                      {libelleCategorieLR(code)} ({code})
                    </span>
                  </label>
                )
              })}
            </fieldset>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={patrimoniale.protection}
                onChange={() => modifierPatrimoniale((d) => ({ ...d, protection: !d.protection }))}
              />
              <span className="text-xs text-(--admin-text)">
                Les espèces protégées sont toujours patrimoniales
                <span className="block text-(--admin-text-muted)">
                  Protection nationale ou régionale. Décochée, une espèce protégée n&apos;est retenue
                  que par sa Liste rouge.
                </span>
              </span>
            </label>
            <div className="text-xs">
              <p className="text-(--admin-text-muted)">Ce que lisent vos visiteurs dans l&apos;explication de la liste :</p>
              <p className="text-(--admin-text)" data-testid="patrimoniale-phrase">
                {phraseMethodePatrimoniale(patrimoniale)}
              </p>
            </div>
          </div>
        </AdminCard>
      </div>

      <AdminCard
        titre="Filtres arbre du vivant"
        icone={ListTree}
        modifieLe={dates.filters_config_arbre}
        repliable
        modifiee={modifiees.has('filters_config_arbre')}
        description="Restreint quelles espèces apparaissent dans le catalogue."
      >
        {/* Une liste par groupe (AC4) : on réordonne DANS un groupe. Changer un groupe recompose
            le tableau à plat, groupe après groupe, `order` réindexé : un `order` laissé de
            l'ancien tableau ferait sauter une entrée d'un groupe à l'autre au tri suivant. */}
        {/* Story `backlog-filtres-especes-12` (AC3) : sans espèce exotique envahissante dans la
            base, le raccourci n'est pas proposé. Il est retiré de l'AFFICHAGE seulement, et remis
            tel quel, à sa place, à chaque changement : l'écran ne perd jamais une entrée, ni son
            rang le jour où la base gagne des espèces exotiques envahissantes. */}
        {grouperEntreesArbre(arbreItems.filter((i) => !(raccourciEeeDisponible === false && i.key === 'raccourci_eee'))).map(
          (groupe, _i, groupes) => (
            <div key={groupe.id} className="space-y-2" data-testid={`arbre-groupe-${groupe.id}`}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-(--admin-text)">{groupe.label}</h3>
              <SortableToggleList
                items={groupe.items as SortableItem[]}
                onChange={(items) =>
                  draft.modifier<AdminConfig['filters_config']>('filters_config_arbre', (courants) =>
                    recomposerArbre(
                      courants,
                      groupes,
                      groupe.id,
                      items as AdminConfig['filters_config'],
                      raccourciEeeDisponible === false,
                    ),
                  )
                }
                showVisibleByDefault={false}
              />
              {/* Story `backlog-lr-regionale-noms-de-lieux` (AC8) : un interrupteur sans effet le dit. */}
              {groupe.id === 'statut' && avertirRegion && (
                <AdminNotice ton="avertissement" data-testid="region-ref-absente">
                  {'Aucune région de référence : ce filtre n’apparaîtra pas sur le site.'}{' '}
                  {/* Story `backlog-admin-30` (AC5) : l'avertissement mène au réglage. */}
                  {/* preview-lien-exempt: saut d'ancre dans la MÊME page admin, qui lit la config réelle (BAS-0). */}
                  <a href="#listes-rouges" className="font-medium underline">
                    Régler la région de référence
                  </a>
                </AdminNotice>
              )}
              {groupe.id === 'raccourcis' && (
                <div className="space-y-2 pt-1" data-testid="raccourcis-parametres">
                  {raccourciEeeDisponible === false && (
                    <p className="text-xs text-(--admin-text-muted)">
                      « Exotiques envahissantes » n&apos;est pas proposé : aucune espèce de votre base ne porte de
                      statut d&apos;espèce exotique envahissante.
                    </p>
                  )}
                  {(
                    [
                      ['raccourci_non_revues', 'Non revues depuis', 'ans (dernière observation plus ancienne)'],
                      ['raccourci_nouvelles', 'Nouvelles depuis', 'ans (première observation récente)'],
                    ] as const
                  ).map(([cle, avant, apres]) => {
                    const invalide = lireN(nSaisis[cle]) === null
                    return (
                      <div key={cle}>
                        <label className="flex items-center gap-2 text-xs text-(--admin-text)">
                          <span>{avant}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={N_RACCOURCI_MIN}
                            max={N_RACCOURCI_MAX}
                            step={1}
                            value={nSaisis[cle]}
                            onChange={(e) => saisirN(cle, e.target.value)}
                            aria-invalid={invalide}
                            data-testid={`n-${cle}`}
                            className="w-16 rounded border border-white/20 bg-white/10 px-2 py-1 text-xs text-white"
                          />
                          <span>{apres}</span>
                        </label>
                        {invalide && (
                          <p role="alert" className="text-xs text-(--admin-danger) mt-0.5">
                            Un nombre entier entre {N_RACCOURCI_MIN} et {N_RACCOURCI_MAX}.
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ),
        )}
      </AdminCard>

      <ArbreVivantComposer draft={draft} modifieLe={dates.representations_config ?? null} />

      {/* Story backlog-admin-13c : la barre remplace les deux boutons et les deux toasts de la page.
          Une saisie de N refusée la bloque, comme elle bloquait l'ancien bouton. */}
      <SaveBar
        draft={draft}
        previewDisponible={previewDisponible}
        bloque={nInvalide ? `Nombre d’années d’un raccourci : un nombre entier entre ${N_RACCOURCI_MIN} et ${N_RACCOURCI_MAX}.` : null}
      />
    </>
  )
}
