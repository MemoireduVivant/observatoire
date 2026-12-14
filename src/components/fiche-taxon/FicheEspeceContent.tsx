// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useFicheEspeceData } from '@/hooks/useFicheEspeceData'
import { prechargerCarteOccurrence } from './sections/EspeceMapClientLoader'
import { useMarquePerfQuand } from '@/hooks/useMarquePerf'
import { MARQUE_PAGE_STABLE } from '@/lib/perfMarks'
import { ficheRenderableDefaultOrder, ficheKpiEpingle } from '@/lib/visu/ficheVisibility'
import { deriveFicheLoadFlags, type FicheLoadFlags } from '@/lib/fiches/ficheLoadFlags'
import FicheLoadFlagsBridge from './FicheLoadFlagsBridge'
import {
  FicheShell,
  FicheTete,
  FicheTeteRetour,
  FicheBandeLecture,
} from './FicheShell'
import { FicheActionsBarConnected } from './FicheActionsBar'
import { auMoinsUnBoutonTete, getBoutonsTeteFiche } from '@/lib/fiches/ficheShareWorld'
import { rangsFilDepuisIdentite, type RangFilItem } from '@/lib/fiches/rangsFil'
import { EspeceTitreCard } from './sections/EspeceIdentite'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { FicheLoadingScreen } from './FicheLoadingScreen'
import { useFichePerimetreEspece, type MatiereFicheEspece } from '@/hooks/useFichePerimetreEspece'
import { useFluxSousEspecesReference } from '@/hooks/useFicheSousEspecesFlux'
import type { EspeceIdentiteTaxRef, EspeceStatutBdc } from '@/types/fiche-espece'
import FicheEspeceExplorable from './FicheEspeceExplorable'
import { availableTerritoires as selectAvailableTerritoires } from '@/lib/fiches/selectors'
import { resolveBack } from '@/lib/backNavigation'
import { useRetourAvecCompte } from '@/hooks/useRetourAvecCompte'
import { ficheCanonicalPath } from '@/lib/ficheRoutes'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'
import type { RegionRef } from '@/lib/especeStatuts'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import { aplatirMonde, bandeauLateralActif, type DispositifSections, type LayoutMondePublic } from '@/lib/layoutMonde'
import { useAffichageFiche } from '@/hooks/useGroupesAffichesFiche'
import type { AffichageFiche } from '@/hooks/groupesAffiches'
import { DEFAULT_KPI_PLACEMENT, type KpiPlacement } from '@/lib/kpiPlacement'
// TYPE-ONLY (effacé au runtime) — `adminConfig.ts` importe `pool`.
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'

interface Props {
  cdRef: string
  fromHref?: string | null
  /** Mode carte initial lu depuis `?map=` (Story 8-7 AC9). */
  urlMap?: 'points' | 'mailles'
  /** SSR-hint région de référence du tenant (story prep-postepic10-7) —
   * pilote la priorité LRR/ZDET « régionale courante ». `undefined` = neutre. */
  regionRef?: RegionRef
  /** Story `backlog-statuts-s6` — composition des statuts (masques + liste préférée). */
  statutsConfig?: ResolvedStatutsConfig
  /** SSR-hint admin `visu_config` (story 12-2) — masquage des visus fiche. */
  visuConfig?: AdminVisuConfig
  /**
   * Le monde `espece` de `layout_config`, résolu par la page serveur et stabilisé par
   * `useMondeStable` au premier maillon client (story `backlog-sommaire-10`, AC1, AC10). Requis :
   * jamais de défaut, jamais recomposé en route. Il s'arrête ici : ce Content en dérive `ordreFiche`.
   */
  layoutEspece: LayoutMondePublic<'espece'>
  /** SSR-hint « OÙ le bandeau de chiffres clés s'affiche » (story
   *  `backlog-kpi-placement-2-rendu-fiche`) — valeur RÉSOLUE de `kpi_placement.fiche`. */
  kpiPlacement?: KpiPlacement
  /** Story 14-5 — composition du partage + flags beta RÉSOLUS, descendus RSC → store fiche. */
  shareConfig?: AdminConfig['share_config']
  betaFeatures?: AdminConfig['beta_features']
  /** SSR-hint admin `filters_config_fiche` résolu (story 12-2b) — axes filtres activés/ordonnés. */
  ficheFilterAxes?: FicheFilterKey[]
  /** SSR-hint « Année de début par défaut » (story 12-3) — injecté à l'init vierge du store. */
  defaultYearStart?: number | null
  /** SSR-hint « Afficher l'année en cours » (story 18-29) — flag admin `show_incomplete_year`. */
  showIncompleteYear?: boolean
  /** SSR-hint flags admin par-surface (story 19-2, AC22) — menu d'actions de carte (Info/Plein écran). */
  features?: FicheFlagFeatures
  /** SSR-hint marque tenant (story 19-4, AC14) — `adminConfig.seo.title` pour la carte PNG. */
  orgName?: string
  /** SSR-hint nom affichable du taxon (nom vernaculaire ∨ scientifique) — alimente le
   *  sous-titre « Espèce : {nom} » de l'écran de chargement bloquant dès le 1ᵉʳ rendu
   *  (avant que le fetch identité du hook ne résolve, cf. loader territoire). */
  initialNom?: string
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  threadé jusqu'à `resolveStatInfo(key, 'fiche', …)` dans `FicheCrossFilterBindingBase`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
}

/** Squelette du titre, rendu DANS le cadre de tête (mobile-4, D6) : aucun cadre propre. */
function TitreSkeleton() {
  return (
    <div className="flex flex-col justify-center gap-2 animate-pulse" aria-hidden="true">
      <div className="h-3 w-40 max-w-full bg-gray-200/60 rounded" />
      <div className="h-8 w-64 max-w-full bg-gray-200/60 rounded" />
    </div>
  )
}

export function FicheEspeceContent({ cdRef, fromHref, urlMap, regionRef, statutsConfig, visuConfig, layoutEspece, kpiPlacement = DEFAULT_KPI_PLACEMENT, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, initialNom, statInfoOverrides }: Props) {
  const cdRefNum = Number(cdRef)
  // Fetch lazy du journalier (16-1) — story 18-30 (parité Fix B) : même dérivation LIVE que la
  // fiche taxon. PLANCHER = défaut admin résolu (le défaut espèce inclut `calendarObs` → fetch
  // au mount, comportement observablement INCHANGÉ) ; le `FicheLoadFlagsBridge` (sous le provider)
  // remonte le `statsOrder` LIVE par OR monotone (latch). Alignement préventif : pas de seconde
  // bombe amorcée si une future stat espèce devient cube-dependent hors-défaut.
  // Story `backlog-sommaire-10` (AC10) — l'ordre admin, dérivé UNE seule fois par fiche : le monde
  // `espece` aplati. `layoutEspece` est stable par valeur (`useMondeStable`, en amont), donc ce mémo
  // ne recalcule pas sur un rechargement RSC (bascule de carte). Il descend tel quel au store, à
  // l'explorable, puis au chipset et au hook ; aucun maillon aval ne réaplatit.
  const ordreFiche = useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])
  // `ordreFiche` est passé parce qu'il est requis : ici l'ordre ne compte pas, `deriveFicheLoadFlags`
  // n'en garde qu'un `Set` (`ficheLoadFlags.ts`).
  const defaultFlags = useMemo(
    () => deriveFicheLoadFlags('espece', ficheRenderableDefaultOrder('espece', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche)),
    [visuConfig, ordreFiche],
  )
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC1, décision 3) — le PRÉDICAT UNIQUE est évalué
  // ICI, une seule fois, parce que c'est le seul endroit qui tient à la fois le placement résolu et
  // `visuConfig`. Sa valeur descend ensuite telle quelle vers le store (seed), l'explorable
  // (épinglage + chipset) et, par lui, les bindings (gate de rendu). Aucun consommateur ne
  // ré-inline la condition : trois vérités désynchronisables produiraient soit un doublon, soit
  // une disparition — les deux muettes.
  // ⚠️ 3ᵉ argument `null` EXPLICITE : la fiche espèce n'a pas de rang, donc le gate `min_rang` y
  // est un no-op — mais on l'écrit pour que les deux jumeaux se lisent pareil et qu'un futur
  // lecteur ne prenne pas l'absence d'argument pour un oubli (le défaut de la signature est `null`).
  const kpiEpingle = ficheKpiEpingle(kpiPlacement, visuConfig, null)
  // Story `backlog-sommaire-11b` (AC4) : l'affichage de la fiche, construit ici une fois depuis le
  // monde stabilisé. Le monde descend désormais jusqu'à la grille, au chipset et au partage (règle de
  // la story 10 levée) ; le dispositif de sections (story 11a) en est lu, jamais redérivé.
  const affichage = useAffichageFiche(layoutEspece, 'espece', null, visuConfig, kpiEpingle)
  const dispositif = affichage.dispositif

  const [loadFlags, setLoadFlags] = useState<FicheLoadFlags>(defaultFlags)
  const mergeLiveFlags = useCallback((live: FicheLoadFlags) => {
    setLoadFlags((prev) =>
      prev.loadJournalier === (prev.loadJournalier || live.loadJournalier)
        ? prev // aucun flag ne monte → pas de nouvel objet (évite render + re-fetch inutiles)
        : { ...prev, loadJournalier: prev.loadJournalier || live.loadJournalier },
    )
  }, [])
  const { loading, error, data, territoires, journalier } = useFicheEspeceData(
    Number.isFinite(cdRefNum) ? cdRefNum : null,
    { loadJournalier: loadFlags.loadJournalier }
  )

  /* ── Métrique 4 « page stable » (story B1, AC13) — MONTÉ ICI, DÉFINI dans `perfMarks.ts`.
   *
   * ⛔ **Côté espèce, la couverture est `'loading'` SEUL, et c'est une asymétrie qu'on
   * DÉCLARE au lieu de la masquer.** La fiche taxon supra dispose de `cubeLoading`, qui
   * dit quand ses cubes différés (statuts / structure / journalier) sont retombés ; la
   * fiche espèce n'a AUCUN équivalent — `useFicheEspeceData` range le journalier différé
   * (16-1 / 16-7) dans `state.journalier` sans jamais publier d'« en cours ». Sa
   * stabilité ne le couvre donc pas.
   * ⛔ Ne PAS fabriquer ici un faux drapeau (`journalier !== null` ne distingue pas « pas
   * encore arrivé » de « jamais demandé », le fetch étant conditionné par le chipset) :
   * une composition qui aurait l'air symétrique cacherait l'écart au lieu de le dire, et
   * le chiffre publié prétendrait mesurer ce qu'il ne mesure pas. La couverture voyage
   * avec la marque, et le harnais la transcrit telle quelle.
   *
   * ⛔ **`!error` est dans le prédicat, et son absence produisait le mensonge le plus
   * FLATTEUR du lot** (relevé en revue adverse le 2026-09-15). `loading` retombe aussi
   * quand le fetch a ÉCHOUÉ : une route en 500 fait passer `loading` à `false` en
   * ~180 ms, la fiche rend son encart d'erreur, et la cellule publiait
   * `mark_page_stable_ms: 180`, c'est-à-dire la MEILLEURE valeur possible de la
   * métrique 4 sur une page qui n'a rien affiché. Toute la doctrine des « deux `null`
   * qui ne disent pas la même chose » était appliquée à l'ABSENCE d'une marque, jamais
   * à sa présence mensongère. Une page en erreur n'est pas une page stable : elle ne
   * pose rien, et le témoin `armes` dit alors « instrumenté, jamais atteint », qui est
   * la lecture juste. */
  useMarquePerfQuand(MARQUE_PAGE_STABLE, !loading && !error, 'loading')

  // Story B6 — précharge le chunk carte dès le montage de CE composant, c'est-à-dire
  // AVANT que `if (loading)` ne rende encore l'écran de chargement bloquant : l'effet
  // s'exécute une fois quelle que soit la branche que le rendu emprunte plus bas. Le
  // MONTAGE réel de la carte reste derrière les deux gates (`loading` puis
  // `MontageAuDefilement`), inchangé.
  // ⚠️ `?.()` : les 11 fichiers de tests qui mockent `./sections/EspeceMapClientLoader`
  // avec le seul `default` rendraient cet export `undefined` sans cette garde.
  useEffect(() => {
    prechargerCarteOccurrence?.()
  }, [])

  // Destination ET libellé du retour, produits ENSEMBLE par le résolveur unique
  // (`src/lib/backNavigation.ts`). ⛔ Ne jamais recomposer `href`/`label` ici : c'est
  // la séparation des deux calculs qui faisait dire « territoires » à un bouton qui
  // allait vers `/especes`. Sans `?from=`, le repli est INTRINSÈQUE à la route —
  // cette page est du monde espèce, donc `/especes/`.
  // Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : ouverte depuis l'accueil filtré, le
  // retour dit le compte qu'il restaure (« Retour aux 23 espèces ») ; la destination ne change pas.
  const retour = useRetourAvecCompte(resolveBack(fromHref, 'espece'), fromHref)

  const identite = data.identite?.identite ?? null
  const statuts = data.identite?.statuts ?? []

  // Story 9-6 : items du fil d'Ariane cliquable (libellés taxo + cd_ref ancêtres, 9-3).
  // ⛔ Construits par la SOURCE UNIQUE (`rangsFilDepuisIdentite`), jamais par une liste des
  // cinq rangs recopiée ici : story `backlog-rangs-taxo-compaction-trou-mobile`, AC7. Un rang
  // absent ne produit aucun item — la chaîne se raccourcit, elle ne se remplit pas.
  const rangsFil: RangFilItem[] = rangsFilDepuisIdentite(identite, identite?.cdRefAncetres)
  const stats = data.stats
  const observations = useMemo(() => data.observations?.observations ?? [], [data.observations])

  // Story `backlog-fiche-espece-perimetre-sous-especes` (D9) : le choix « avec ses sous-espèces »
  // n'existe que sur une ESPÈCE qui a au moins une sous-espèce observée (identité, territoire entier).
  // Une identité servie par un cache d'avant la story n'a pas le champ : ni bloc ni choix.
  const perimetreIdentite = data.identite?.perimetre_espece ?? null
  const perimetreDisponible =
    perimetreIdentite !== null && !perimetreIdentite.est_sous_espece && perimetreIdentite.nb_sous_especes > 0
  const nbSousEspeces = perimetreDisponible ? perimetreIdentite!.nb_sous_especes : 0
  // Matière de ronde 1, identité stable (le hook de périmètre la rend telle quelle en « Espèce seule »).
  const ronde1 = useMemo(
    () => ({ stats, territoires, journalier, observations }),
    [stats, territoires, journalier, observations],
  )

  // Nom scientifique pour le fallback DonneesLimitees / état vide (nom_complet préféré)
  const nomScientifique = identite?.nom_complet ?? identite?.lb_nom ?? ''

  // Écran de chargement BLOQUANT unifié (cohérence territoire) : on remplace TOUTE la
  // page tant que le hook charge. Le nom vient du SSR-hint `initialNom` (l'identité du
  // hook est encore null pendant `loading`) — fallback « Espèce » seul si nom inconnu.
  if (loading) {
    const nomLoad =
      initialNom ?? nomFrancaisEspece(cdRefNum, identite?.nom_vern) ?? identite?.lb_nom
    return <FicheLoadingScreen subtitle={nomLoad ? `Espèce : ${nomLoad}` : 'Espèce'} />
  }

  return (
    <FicheShell>
      {error ? (
        <>
          {/* Carte d'erreur = organe à largeur de lecture, pas étirée plein écran (review 15-2).
              Lien retour conservé même en erreur (AC10 Story 8-5), EN TÊTE de la carte d'erreur
              (mobile-4, D6) : le lien retour vit toujours dans le premier cadre de la page, et
              aucun cadre de tête vide n'est rendu. */}
          <FicheBandeLecture>
            <section className="modern-card p-6">
              <FicheTeteRetour href={retour.href} label={retour.label} />
              <div className="mt-2 flex items-start gap-3" role="alert">
                <AlertTriangle
                  size={20}
                  aria-hidden="true"
                  style={{ color: 'var(--color-accent-ink-site)' }}
                />
                <div>
                  <h2 className="text-base font-semibold text-gray-900">
                    Impossible de charger les données
                  </h2>
                  <p className="text-sm text-gray-600 mt-1">{error}</p>
                </div>
              </div>
            </section>
          </FicheBandeLecture>
        </>
      ) : (
        // Corps explorable (15-10a) — store fiche factory (15-8) context-scoped, SEEDÉ depuis
        // le registre (context="espece" → C6) + RESTAURÉ depuis l'URL (story 17-7, restoreFromUrl).
        // Le provider enveloppe DÉSORMAIS le header pour que la barre d'actions (Partager/Lien)
        // lise l'état LIVE du store (FicheActionsBarConnected).
        <FicheStoreProvider
          context="espece"
          visuConfig={visuConfig}
          ordreFiche={ordreFiche}
          kpiEpingle={kpiEpingle}
          defautAnneeDebut={defaultYearStart}
          shareConfig={shareConfig}
          betaFeatures={betaFeatures}
          showIncompleteYear={showIncompleteYear}
          perimetreEspeceDisponible={perimetreDisponible}
          restoreFromUrl
        >
          {/* Story 18-30 : pont LIVE du gate de fetch lazy (parité taxon) — lit `statsOrder`
              runtime sous le provider et remonte les flags par OR monotone. */}
          <FicheLoadFlagsBridge context="espece" onLiveFlags={mergeLiveFlags} />
          <FicheEspeceCorps
            cdRef={cdRef}
            cdRefNum={cdRefNum}
            retour={retour}
            identite={identite}
            loading={loading}
            rangsFil={rangsFil}
            nomScientifique={nomScientifique}
            urlMap={urlMap}
            statuts={statuts}
            regionRef={regionRef}
            statutsConfig={statutsConfig}
            visuConfig={visuConfig}
            ordreFiche={ordreFiche}
            dispositif={dispositif}
            affichage={affichage}
            kpiEpingle={kpiEpingle}
            ficheFilterAxes={ficheFilterAxes}
            features={features}
            orgName={orgName}
            statInfoOverrides={statInfoOverrides}
            loadJournalier={loadFlags.loadJournalier}
            ronde1={ronde1}
            perimetreDisponible={perimetreDisponible}
            nbSousEspeces={nbSousEspeces}
            // Boutons de l'en-tête réglés dans l'admin (story `backlog-fiche-actions-tete-reglables`).
            // Les trois masqués : AUCUNE barre passée à `FicheTete`, donc aucune case d'actions ni
            // filet. Une barre qui rendrait `null` laisserait la case : la décision se prend ici.
            avecActionsTete={auMoinsUnBoutonTete(getBoutonsTeteFiche(shareConfig, betaFeatures))}
          />
        </FicheStoreProvider>
      )}
    </FicheShell>
  )
}

interface FicheEspeceCorpsProps {
  cdRef: string
  cdRefNum: number
  retour: { href: string; label: string }
  identite: EspeceIdentiteTaxRef | null
  loading: boolean
  rangsFil: RangFilItem[]
  nomScientifique: string
  urlMap?: 'points' | 'mailles'
  statuts: EspeceStatutBdc[]
  regionRef?: RegionRef
  statutsConfig?: ResolvedStatutsConfig
  visuConfig?: AdminVisuConfig
  ordreFiche: readonly string[]
  dispositif: DispositifSections
  affichage: AffichageFiche
  kpiEpingle: boolean
  ficheFilterAxes?: FicheFilterKey[]
  features?: FicheFlagFeatures
  orgName?: string
  statInfoOverrides?: Record<string, StatInfoOverride>
  loadJournalier: boolean
  ronde1: MatiereFicheEspece
  perimetreDisponible: boolean
  nbSousEspeces: number
  /** Au moins un bouton d'en-tête réglé visible (`getBoutonsTeteFiche`) : sinon, aucune case d'actions. */
  avecActionsTete: boolean
}

/**
 * Corps de la fiche espèce SOUS le store (story `backlog-fiche-espece-perimetre-sous-especes`, D5).
 *
 * ⛔ Il existe pour qu'UN seul point décide de la matière de toute la fiche : le choix du périmètre
 * vit dans le store, la ronde 1 au-dessus. Ici, `useFichePerimetreEspece` rend la matière EFFECTIVE
 * (ronde 1 en « Espèce seule », le groupe en « avec ses sous-espèces ») et elle alimente À LA FOIS
 * l'en-tête (KPI de la modale de partage, noms de lieux) et le corps explorable. Deux lectures
 * séparées montreraient un KPI du groupe dans la modale sous des courbes de l'espèce.
 */
function FicheEspeceCorps({
  cdRef, cdRefNum, retour, identite, loading, rangsFil, nomScientifique, urlMap, statuts, regionRef,
  statutsConfig, visuConfig, ordreFiche, dispositif, affichage, kpiEpingle, ficheFilterAxes, features, orgName, statInfoOverrides,
  loadJournalier, ronde1, perimetreDisponible, nbSousEspeces, avecActionsTete,
}: FicheEspeceCorpsProps) {
  const cdRefValide = Number.isFinite(cdRefNum) ? cdRefNum : null
  // Flux des sous-espèces (pastilles, matière distincte du groupe) : UNE requête par fiche, et
  // seulement si l'espèce a des sous-espèces (aucune requête de plus ailleurs, AC3).
  const fluxReference = useFluxSousEspecesReference(cdRefValide, perimetreDisponible)
  const matiere = useFichePerimetreEspece({
    cdRef: cdRefValide,
    disponible: perimetreDisponible,
    loadJournalier,
    ronde1,
    fluxGroupe: fluxReference,
  })

  // 14-6 / T4 — résolveur code_zone → nom pour la pastille « Lieu » de la modale de partage. Le
  // header (où est monté `FicheActionsBarConnected`) n'est pas sous l'explorable qui dérive
  // `availableTerritoires` : on le dérive ICI via le MÊME sélecteur pur (aucune dérive), depuis les
  // lignes `/territoires` du périmètre affiché. Repli sur le code si la zone est absente.
  const resolveLieuLabel = useMemo(() => {
    const zones = selectAvailableTerritoires(matiere.territoires?.rows ?? [])
    return (code: string) => zones.find((z) => z.code_zone === code)?.nom_zone ?? code
  }, [matiere.territoires])

  // Story `backlog-bandeau-5` (D5-1, D5-2) : en bandeau latéral, la tête est rendue par
  // l'explorable dans la colonne de gauche, en colonne ; une seule tête, un seul `h1`.
  const lateral = bandeauLateralActif(affichage.monde.presentation, { presentationMode: false })
  const tete = (
    /* Cadre de tête unique (mobile-4, D4) : lien retour contextuel, surtitre + titre, actions. */
    <FicheTete
      dataTour="fiche.entete"
      colonne={lateral}
      retour={<FicheTeteRetour href={retour.href} label={retour.label} />}
      titre={loading || !identite ? <TitreSkeleton /> : <EspeceTitreCard identite={identite} />}
      actions={avecActionsTete ? (
          /* Barre d'actions (15-3 ; partage d'état 17-7 ; modale de partage 14-2b) — lit
             filtres + ordre des stats du store. L'identité et le KPI ne sont PAS dans le
             store fiche : ils descendent en props (KPI du périmètre AFFICHÉ). */
          <FicheActionsBarConnected
            canonicalPath={ficheCanonicalPath('espece', cdRef)}
            titre={nomFrancaisEspece(cdRefNum, identite?.nom_vern) ?? identite?.nom_complet}
            // backlog-noms-fr-4 (D-N12) : le taxon nommé du CSV de répartition (`nom_valide`, `nom_francais`).
            taxon={identite?.lb_nom ? { rang: 'espece', latin: identite.lb_nom, nomVern: identite.nom_vern, cdRef: cdRefNum } : undefined}
            rang="espece"
            cdRef={cdRef}
            rangLabel="Espèce"
            kpi={matiere.stats?.kpi ?? null}
            resolveLieuLabel={resolveLieuLabel}
            nbSousEspeces={nbSousEspeces}
            affichage={affichage}
          />
      ) : undefined}
    />
  )

  return (
    <>
      {!lateral && tete}

      {/* Capsule « Le saviez-vous » (story v3-s1) : entrée `fiche.capsule` (kind:editorial) du
          registre, rendue par `renderEditorial` du flux unifié dans FicheEspeceExplorable. */}

      {/* prep-postEpic15-3 / C3 : le bandeau statut Liste Rouge n'est PLUS rendu ici — retiré le
          2026-08-06 (il doublait « Détail des statuts »). Les `statuts`/`regionRef` restent passés :
          `fiche.statutsDetail` les consomme. */}
      <FicheEspeceExplorable
        cdRef={cdRef}
        cdRefNum={cdRefNum}
        loading={loading}
        stats={matiere.stats}
        observations={matiere.observations}
        identite={identite}
        rangsFil={rangsFil}
        nomScientifique={nomScientifique}
        territoires={matiere.territoires}
        urlMap={urlMap}
        statuts={statuts}
        regionRef={regionRef}
        statutsConfig={statutsConfig}
        journalier={matiere.journalier}
        visuConfig={visuConfig}
        ordreFiche={ordreFiche}
        dispositif={dispositif}
        affichage={affichage}
        kpiEpingle={kpiEpingle}
        ficheFilterAxes={ficheFilterAxes}
        features={features}
        orgName={orgName}
        statInfoOverrides={statInfoOverrides}
        perimetre={{
          disponible: perimetreDisponible,
          nbSousEspeces,
          fluxReference,
          perimetreAffiche: matiere.perimetreAffiche,
          rafraichissement: matiere.rafraichissement,
          erreur: matiere.erreur,
        }}
        bandeauLateral={lateral ? { tete } : undefined}
      />
    </>
  )
}
