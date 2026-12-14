// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Orchestrateur réel de la fiche taxon supra (règne…famille). Story 9-7 (AC2),
 * rendu EXPLORABLE en 15-10b (réplication du cross-filtering espèce 15-10a).
 *
 * Consomme `useFicheTaxonData` (prop-driven pur, AUCUNE écriture du store Zustand
 * SINGLETON — archi §8.1) et compose :
 *   <FicheTete>                        — UN cadre (mobile-4) : lien retour {...resolveBack()}
 *                                        (destination + libellé résolus ENSEMBLE), surtitre
 *                                        rang + titre (`TaxonTitreCard`, AC4), actions
 *   <FicheStoreProvider>               — instance store FACTORY context-scoped (15-8)
 *     <FicheTaxonSupraExplorable/>     — zone filtres + zone stats (cross-filtering CS1)
 *                                        + colonne éditoriale (fil, À propos, En quelques
 *                                        mots, carte mailles, table « Espèces de ce taxon »)
 *
 * `initialIdentite` (SSR-hint de la garde route) alimente le fil + l'en-tête : identité
 * et fil sont rendus IMMÉDIATEMENT, sans attendre le fetch (UX §7.3).
 *
 * ⚠️ Le bandeau statuts agrégé qui vivait ici a été RETIRÉ par `backlog-statuts-s4` : sa
 * fonction est reprise, en plus honnête et cliquable, par la visu de registre
 * `fiche.repartitionLr` rendue dans le flux des stats.
 *
 * Gabarit header identique à `FicheEspeceContent` (cohérence cross-rang UX §9). Le store
 * FACTORY est monté ICI (comme `FicheEspeceContent`) ; le corps explorable y lit/écrit
 * via `useFicheDerivedData`/`useFicheFilters`. AUCUN import du singleton territoire.
 */

import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useFicheTaxonData } from '@/hooks/useFicheTaxonData'
import { useMarquePerfQuand } from '@/hooks/useMarquePerf'
import { prechargerCarteOccurrence } from './sections/EspeceMapClientLoader'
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
import { TaxonTitreCard } from './sections/EspeceIdentite'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { FicheLoadingScreen } from './FicheLoadingScreen'
import FicheTaxonSupraExplorable from './FicheTaxonSupraExplorable'
import FicheTaxonDegradeBandeau from './FicheTaxonDegradeBandeau'
import { availableTerritoires as selectAvailableTerritoires } from '@/lib/fiches/selectors'
import { resolveBack } from '@/lib/backNavigation'
import { useRetourAvecCompte } from '@/hooks/useRetourAvecCompte'
import { ficheCanonicalPath } from '@/lib/ficheRoutes'
import type { TaxonIdentiteServer } from '@/lib/especeServerData'
import { RANG_LIBELLE, sujetTaxon, type TaxonRangSupra } from '@/lib/taxonRang'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import { aplatirMonde, bandeauLateralActif, type LayoutMondePublic } from '@/lib/layoutMonde'
import { useAffichageFiche } from '@/hooks/useGroupesAffichesFiche'
import { DEFAULT_KPI_PLACEMENT, type KpiPlacement } from '@/lib/kpiPlacement'
// TYPE-ONLY (effacé au runtime) — `adminConfig.ts` importe `pool`.
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'

interface Props {
  rang: TaxonRangSupra
  cdRef: string
  fromHref?: string | null
  initialIdentite?: TaxonIdentiteServer | null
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
  /** SSR-hint flag tenant `fiche_config.optin_interactivite_masque` (story opt-in #3, AC5) —
   *  `true` masque le bouton « Activer les filtres » (vitrine en lecture seule guidée). */
  optinMasque?: boolean
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  threadé jusqu'à `resolveStatInfo(key, 'fiche', …)` dans `FicheCrossFilterBindingBase`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (story `backlog-patrimoniale-definition-instance`),
   * pour la case « Patrimoniales seulement » de la liste d'espèces descendantes. ⚠️ Requise : un
   * maillon coupé filtrerait selon une autre définition que celle du territoire, en silence.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
}

export function FicheTaxonSupraContent({ rang, cdRef, fromHref, initialIdentite, visuConfig, layoutEspece, kpiPlacement = DEFAULT_KPI_PLACEMENT, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, optinMasque, statInfoOverrides, definitionPatrimoniale }: Props) {
  const cdRefNum = Number(cdRef)
  // Fetch lazy des cubes (16-2/16-3/16-1) — story 18-30 (Fix B) : le gate est aligné sur le
  // `statsOrder` qu'on REND, plus sur le seul défaut statique. PLANCHER = défaut admin résolu
  // (statuts/structure rendus par défaut, exclus du seed mais bien attendus au rendu — sinon
  // deadlock : le seed diffère ces clés, elles ne reviennent qu'après leur propre fetch). Le
  // `FicheLoadFlagsBridge` (sous le provider) remonte les flags LIVE — `calendarObs` activé au
  // chipset/URL lève alors `loadJournalier`. Fusion par OR MONOTONE (= latch anti-waterfall AC3).
  // Story `backlog-sommaire-10` (AC10) — l'ordre admin, dérivé UNE seule fois par fiche : le monde
  // `espece` aplati. `layoutEspece` est stable par valeur (`useMondeStable`, en amont), donc ce mémo
  // ne recalcule pas sur un rechargement RSC (bascule de carte). Il descend tel quel au store, à
  // l'explorable, puis au chipset et au hook ; aucun maillon aval ne réaplatit.
  const ordreFiche = useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])
  // `ordreFiche` est passé parce qu'il est requis : ici l'ordre ne compte pas, `deriveFicheLoadFlags`
  // n'en garde qu'un `Set` (`ficheLoadFlags.ts`).
  const defaultFlags = useMemo(
    () => deriveFicheLoadFlags('taxon', ficheRenderableDefaultOrder('taxon', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang)),
    [visuConfig, ordreFiche, rang],
  )
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC1, décision 3) — PRÉDICAT UNIQUE évalué ici,
  // une seule fois (miroir strict de `FicheEspeceContent` : les deux fiches bougent ENSEMBLE).
  // ⚠️ `rang` est le 3ᵉ argument, et il n'est pas facultatif ICI : c'est la seule surface où le
  // gate `min_rang['fiche.kpi']` mord (espèce ⇒ `null` ⇒ no-op). L'omettre rendrait le seuil de
  // rang inopérant en mode `'entete'` seulement — un réglage admin annulé par un autre, en silence.
  const kpiEpingle = ficheKpiEpingle(kpiPlacement, visuConfig, rang)
  // Story `backlog-sommaire-11b` (AC4) : l'affichage de la fiche, construit ici une fois depuis le
  // monde stabilisé (miroir de `FicheEspeceContent`). Le dispositif de sections en est lu.
  const affichage = useAffichageFiche(layoutEspece, 'taxon', rang, visuConfig, kpiEpingle)
  const dispositif = affichage.dispositif

  const [loadFlags, setLoadFlags] = useState<FicheLoadFlags>(defaultFlags)
  const mergeLiveFlags = useCallback((live: FicheLoadFlags) => {
    setLoadFlags((prev) =>
      prev.loadStatuts === (prev.loadStatuts || live.loadStatuts) &&
      prev.loadStructure === (prev.loadStructure || live.loadStructure) &&
      prev.loadJournalier === (prev.loadJournalier || live.loadJournalier)
        ? prev // aucun flag ne monte → pas de nouvel objet (évite un render + re-fetch inutiles)
        : {
            loadStatuts: prev.loadStatuts || live.loadStatuts,
            loadStructure: prev.loadStructure || live.loadStructure,
            loadJournalier: prev.loadJournalier || live.loadJournalier,
          },
    )
  }, [])
  const { loading, error, data, territoires, cubeStatuts, cubeStructure, journalier, cubeLoading } =
    useFicheTaxonData(rang, Number.isFinite(cdRefNum) ? cdRefNum : null, loadFlags)

  /* ── Métrique 4 « page stable » (story B1, AC13) — MONTÉ ICI, DÉFINI dans `perfMarks.ts`.
   *
   * Couverture `'loading+cubeLoading'` : l'écran de chargement bloquant est retiré ET les
   * cubes différés (statuts / structure / journalier) sont retombés. ⚠️ Cette surface
   * couvre donc PLUS que la fiche espèce, qui n'a pas d'équivalent de `cubeLoading` — voir
   * le ⛔ de `FicheEspeceContent`. L'asymétrie est réelle, elle est nommée des deux côtés,
   * et c'est la COUVERTURE publiée qui permet de lire les deux chiffres sans les confondre.
   *
   * ⛔ **`!error` est dans le prédicat** : `loading` retombe aussi quand le fetch a ÉCHOUÉ,
   * et sans ce terme la fiche en erreur publiait la MEILLEURE valeur possible de la
   * métrique 4 sur une page qui n'a rien affiché. Même correctif, même raison, que dans
   * `FicheEspeceContent` (revue adverse du 2026-09-15) : ne pas le retirer d'un seul des
   * deux côtés, la divergence serait muette. */
  useMarquePerfQuand(MARQUE_PAGE_STABLE, !loading && !cubeLoading && !error, 'loading+cubeLoading')

  // Story B6 — miroir exact de `FicheEspeceContent.tsx` : précharge le chunk carte dès
  // le montage de CE composant, avant que `if (loading)` ne rende l'écran bloquant. Le
  // MONTAGE réel reste derrière `loading` puis `MontageAuDefilement`, inchangé.
  useEffect(() => {
    prechargerCarteOccurrence?.()
  }, [])

  // Destination ET libellé du retour, produits ENSEMBLE par le résolveur unique
  // (`src/lib/backNavigation.ts`). L'ancien couple `backHref` / `deriveBackLabel`
  // était DEUX chemins de calcul pour une seule décision : sur `?from=/especes` le
  // premier menait bien à `/especes`, le second écrivait « Retour aux territoires ».
  // Sans `?from=`, le repli est INTRINSÈQUE à la route — une fiche taxon appartient
  // au monde espèce, quel que soit le réglage du tenant.
  // Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : ouverte depuis l'accueil filtré, le
  // retour dit le compte qu'il restaure (« Retour aux 23 espèces ») ; la destination ne change pas.
  const retour = useRetourAvecCompte(resolveBack(fromHref, 'espece'), fromHref)
  const libelleRang = RANG_LIBELLE[rang]
  const lbNom = initialIdentite?.lbNom ?? '—'

  // Fil d'Ariane cliquable (9-6) — la troncature côté composant masque les rangs sous
  // `rangCourant={rang}` ; on propage tous les ancêtres connus.
  // ⛔ SOURCE UNIQUE (`rangsFilDepuisIdentite`), jamais une seconde liste des cinq rangs :
  // story `backlog-rangs-taxo-compaction-trou-mobile`, AC7.
  const rangsFil: RangFilItem[] = rangsFilDepuisIdentite(
    initialIdentite,
    initialIdentite?.cdRefAncetres
  )
  // ⭐ S3/D6 — provenance à ÉCRIRE dans les liens SORTANTS : la page COURANTE, jamais
  // le `fromHref` REÇU. Chaque retour défait ainsi exactement le dernier saut.
  const filFromHref = ficheCanonicalPath(rang, cdRef)

  // story 18-42 (Phase 0, Option A) — mode dégradé volume « lecture seule stricte ». Le bandeau
  // « Taxon trop large » remonte ICI (entre header et stats, pleine largeur), et la carte statuts
  // agrégés descend SOUS l'explorable (décision PO 2026-06-23). Flag = stats `donneesVolumineuses`
  // (≥ 60k) OU territoires `tooLarge` (≥ 100k). `count` (combinaisons) connu seulement en tooLarge.
  const degradeLectureSeule = (data.stats?.donneesVolumineuses ?? false) || territoires?.tooLarge === true
  const degradeCount = territoires?.count ?? null

  // 14-6 / T4 — résolveur code_zone → nom pour la pastille « Lieu » de la modale. Dérivé ICI (le
  // header n'est pas sous l'explorable qui calcule `availableTerritoires`) via le MÊME sélecteur pur,
  // AVANT tout return anticipé (règle des hooks). Repli sur le code si la zone est absente.
  const resolveLieuLabel = useMemo(() => {
    const zones = selectAvailableTerritoires(territoires?.rows ?? [])
    return (code: string) => zones.find((z) => z.code_zone === code)?.nom_zone ?? code
  }, [territoires])

  // Écran de chargement BLOQUANT unifié (cohérence territoire) : remplace TOUTE la page
  // tant que le hook charge. Le nom vient du SSR-hint `initialIdentite.lbNom` (dispo dès le
  // 1ᵉʳ rendu) — fallback libellé de rang seul si nom inconnu (« — »). `sujetTaxon` est aussi
  // l'en-tête du PNG (story `backlog-export-png-2`, D3) : les deux ne divergent plus.
  if (loading) {
    return (
      <FicheLoadingScreen
        subtitle={sujetTaxon(rang, lbNom)}
      />
    )
  }

  // Story `backlog-bandeau-5` (D5-1, D5-2) : en bandeau latéral, la tête et le bandeau dégradé sont
  // rendus par l'explorable dans la colonne de gauche ; une seule tête, un seul `h1`.
  const lateral = bandeauLateralActif(affichage.monde.presentation, { presentationMode: false })
  // Boutons de l'en-tête réglés dans l'admin (story `backlog-fiche-actions-tete-reglables`). Les
  // trois masqués : AUCUNE barre passée à `FicheTete`, donc aucune case d'actions ni filet. Une
  // barre qui rendrait `null` laisserait la case : la décision se prend ici, pas dans la barre.
  const avecActionsTete = auMoinsUnBoutonTete(getBoutonsTeteFiche(shareConfig, betaFeatures))
  const tete = (
    <FicheTete
      dataTour="fiche.entete"
      colonne={lateral}
      retour={<FicheTeteRetour href={retour.href} label={retour.label} />}
      titre={<TaxonTitreCard rang={rang} lbNom={lbNom} />}
      actions={avecActionsTete ? (
          /* Barre d'actions (15-3 ; partage d'état 17-7 ; modale de partage 14-2b) — lit
             filtres + ordre des stats du store. L'identité et le KPI ne sont PAS dans le
             store fiche : ils descendent en props. */
          <FicheActionsBarConnected
            canonicalPath={ficheCanonicalPath(rang, cdRef)}
            // backlog-noms-fr-4 (D-N1) : le titre de partage (modale, réseaux, citation) est le
            // nom français ; `nom_taxon` et le nom du fichier du CSV de répartition gardent le
            // latin (AC5), et le taxon remplit ses colonnes `nom_valide`, `nom_francais`.
            titre={lbNom !== '—' ? nomAffichableTaxon({ rang, latin: lbNom }).principal : undefined}
            nomTaxonExport={lbNom !== '—' ? lbNom : undefined}
            taxon={lbNom !== '—' ? { rang, latin: lbNom } : undefined}
            rang={rang}
            cdRef={cdRef}
            rangLabel={libelleRang}
            kpi={data.stats?.kpi ?? null}
            resolveLieuLabel={resolveLieuLabel}
            affichage={affichage}
          />
      ) : undefined}
    />
  )
  const bandeauDegrade = (
    <>
      {/* story 18-42 / opt-in #3 / opt-in #5 — bandeau dégradé « Taxon trop large » entre header
          et stats, pleine largeur. `FicheTaxonDegradeBandeau` (sous le provider) lit l'opt-in
          runtime : désarmé ⇒ notice honnête + bouton « Activer les filtres » (offert dès que le
          tenant ne le masque pas — découplé de `tooLarge` depuis opt-in #5) ; armé ⇒ s'efface, la
          barre de filtres de l'explorable prend le relais (domaines sourcés sans /territoires). */}
      {degradeLectureSeule && (
        <FicheTaxonDegradeBandeau
          count={degradeCount}
          optinMasque={optinMasque}
        />
      )}
    </>
  )

  return (
    <FicheShell testId="fiche-taxon-supra-content">
      {error ? (
        <>
          {/* Carte d'erreur = organe à largeur de lecture, pas étirée plein écran (review 15-2).
              Lien retour conservé même en erreur (cohérence Epic 8), EN TÊTE de la carte
              d'erreur (mobile-4, D6) : aucun cadre de tête vide n'est rendu. */}
          <FicheBandeLecture>
            <section className="modern-card p-6">
              <FicheTeteRetour href={retour.href} label={retour.label} />
              <div className="mt-2 flex items-start gap-3" role="alert">
                <AlertTriangle size={20} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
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
        // Corps explorable (15-10b) — store fiche factory (15-8) context-scoped, SEEDÉ depuis
        // le registre (context="taxon" → C6) + RESTAURÉ depuis l'URL (story 17-7, restoreFromUrl).
        // Le provider enveloppe DÉSORMAIS header + bandeau pour que la barre d'actions
        // (Partager/Lien) lise l'état LIVE du store (FicheActionsBarConnected).
        <FicheStoreProvider
          context="taxon"
          visuConfig={visuConfig}
          ordreFiche={ordreFiche}
          kpiEpingle={kpiEpingle}
          rang={rang}
          defautAnneeDebut={defaultYearStart}
          shareConfig={shareConfig}
          betaFeatures={betaFeatures}
          showIncompleteYear={showIncompleteYear}
          restoreFromUrl
        >
          {/* Story 18-30 : pont LIVE du gate de fetch lazy — lit `statsOrder` runtime (sous le
              provider) et remonte les flags ; `calendarObs` activé au chipset/URL lève loadJournalier. */}
          <FicheLoadFlagsBridge context="taxon" onLiveFlags={mergeLiveFlags} />
          {/* Cadre de tête unique (mobile-4, D4) : lien retour contextuel, surtitre + titre, actions.
              Story `backlog-bandeau-5` (D5-2) : en bandeau latéral, l'explorable la rend dans la
              colonne de gauche, avec le bandeau dégradé dessous. */}
          {!lateral && tete}
          {!lateral && bandeauDegrade}


          {/* Capsule « Le saviez-vous » (story v3-s1) : DÉPLACÉE → entrée `fiche.capsule`
              (kind:editorial) du registre, rendue par `renderEditorial` du flux unifié dans
              FicheTaxonSupraExplorable (miroir espèce). Plus câblée en dur. */}

          <FicheTaxonSupraExplorable
            rang={rang}
            cdRef={cdRef}
            cdRefNum={cdRefNum}
            loading={loading}
            stats={data.stats}
            especes={data.especes}
            rangsFil={rangsFil}
            libelleRang={libelleRang}
            lbNom={lbNom}
            filFromHref={filFromHref}
            territoires={territoires}
            cubeStatuts={cubeStatuts}
            cubeStructure={cubeStructure}
            journalier={journalier}
            cubeLoading={cubeLoading}
            visuConfig={visuConfig}
            ordreFiche={ordreFiche}
            dispositif={dispositif}
            affichage={affichage}
            kpiEpingle={kpiEpingle}
            ficheFilterAxes={ficheFilterAxes}
            features={features}
            orgName={orgName}
            statInfoOverrides={statInfoOverrides}
            definitionPatrimoniale={definitionPatrimoniale}
            bandeauLateral={lateral ? { tete, sousLaTete: bandeauDegrade } : undefined}
          />

          {/* story `backlog-statuts-s4` — l'encart statuts agrégés (`TaxonStatutsAgregesBar`,
              descendu ici en 18-42) est RETIRÉ : il est remplacé par la visu de registre
              `fiche.repartitionLr`, rendue dans le flux avec les autres statuts. Ce qui meurt
              avec lui : une barre empilée sans légende (illisible et incliquable) et deux
              micro-badges d'emoji mêlant trois natures juridiques.
              ⛔ Le PAYLOAD `especes.statutsAgreges` reste servi et consommé — `TaxonEspecesTable`
              y lit `nbTotal`, et `useTaxonPanelData` aussi. On a retiré un RENDU, pas un contrat. */}
        </FicheStoreProvider>
      )}
    </FicheShell>
  )
}
