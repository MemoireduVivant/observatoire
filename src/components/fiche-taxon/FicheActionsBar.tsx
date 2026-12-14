// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Barre d'actions des fiches espèce / taxon supra — Story 15-3 (Epic 15, A.10
 * révisé 2026-06-09).
 *
 * Règle dure : la barre ne contient QUE des actions réelles — aucun slot
 * inerte/grisé « bientôt disponible » (`backlog-fiche-actions-export-comparer.md`).
 * Trois boutons, dans l'ordre fixe Télécharger · Partager · Lien, chacun réglable
 * dans l'admin (`share_config.fiche.boutons`, story `backlog-fiche-actions-tete-reglables`),
 * résolus par `getBoutonsTeteFiche`. « Partager » et « Lien » sont rendus par
 * défaut (`showPartager`, `showLien`). « Télécharger » (story 14-6) n'est rendu
 * que si le call-site le gate (`canDownload && onDownload`) : il exige en plus
 * l'onglet « Données » dans la composition fiche (présent dans les défauts depuis
 * 14-8). Les trois masqués, le call-site ne passe aucune barre au cadre de tête.
 * « Comparer » reste hors epic (P13, Epic 21).
 *
 * - **Télécharger** (14-6, gated) : ouvre la modale de partage sur l'onglet
 *   « Données ». Même instance de modale que « Partager » (un seul montage).
 * - **Lien** : copie l'URL canonique de la fiche dans le presse-papier
 *   (feedback discret « Copié ! » 2 s, repli `window.prompt` — même pattern
 *   que `handleQuickCopy` territoire).
 * - **Partager** : partage natif `navigator.share` quand disponible (mobile),
 *   repli copie presse-papier sinon. Quand la surface fournit la modale
 *   complète (14-2b), `onShare` l'ouvre sur l'onglet « Partager ».
 *
 * MOTEUR DE PARTAGE D'ÉTAT (story 17-7, D-DURC.1) : l'URL partagée encode
 * DÉSORMAIS l'état d'exploration complet — filtres fiche + ordre des stats
 * (`?stats=`+`?mois=`/`?annee_*`/`?annees=`/`?lieu=`/`?taxo=`/`?lr=`/`?regl=`),
 * via le foyer pur `serializeFicheShareState` (réutilise/étend le sérialiseur
 * carte 17-6, JAMAIS `urlUtils.ts` territoire). État vide ⇒ URL canonique nue
 * (AC-7.1). La restauration au montage vit dans `FicheStoreProvider`.
 *
 * Style aligné sur la carte actions de `TerritoirePageClient` (modern-card +
 * divide-x + icône carrée gradient + label) — composant neuf, PAS de
 * réutilisation de `ChartExportButton`/`ChartFullscreenDialog` (couplés à
 * `ChartRenderContext` + `exportUtils`, hors sujet ici).
 */

import type { AffichageFiche } from '@/hooks/groupesAffiches'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import { serializeFicheShareState } from '@/lib/fiches/ficheShareState'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { fragmentSectionOuverte } from '@/store/accordeonStore'
import { FicheShareProvider } from '@/components/share/FicheShareContext'
import { getBoutonsTeteFiche, type FicheShareKpi } from '@/lib/fiches/ficheShareWorld'
import { CLASSE_ACTION_TETE } from './FicheShell'
import { useNotify } from '@/hooks/useNotify'
import type { ShareTabId } from '@/lib/shareConfig'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TaxonANommer } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * Équivalent fiche de `generateTerritoireShareLink` : URL host-aware
 * (`window.location.origin`, jamais de domaine hardcodé) encodant l'ÉTAT
 * d'exploration (story 17-7). `filters`/`statsOrder` absents OU état vide ⇒
 * URL canonique nue (parité du stateless V1, AC-7.1).
 */
export function generateFicheShareLink(
  canonicalPath: string,
  filters?: FicheFilterState,
  statsOrder?: readonly string[],
): string {
  const origin = `${window.location.origin}${canonicalPath}`
  // Story `backlog-bandeau-4` (D4-10) : la section ouverte de l'accordéon voyage dans le fragment
  // (vide hors accordéon actif) ; jamais l'interrupteur.
  const fragment = fragmentSectionOuverte(canonicalPath)
  if (!filters) return origin + fragment
  const params = serializeFicheShareState(filters, statsOrder ?? [])
  const query = params.toString()
  return (query ? `${origin}?${query}` : origin) + fragment
}

export interface FicheActionsBarProps {
  /** Chemin canonique de la fiche (ex. `/espece/60585`, `/taxon/famille/186141`). */
  canonicalPath: string
  /** Titre transmis au partage natif (`navigator.share`) — nom du taxon. */
  titre?: string
  /** État de filtre fiche à encoder dans le lien (story 17-7). Absent ⇒ URL canonique. */
  filters?: FicheFilterState
  /** Ordre des stats (`?stats=`) à encoder (story 17-7). */
  statsOrder?: readonly string[]
  /**
   * Ouverture de la modale de partage complète (story 14-2b). ABSENT ⇒ comportement historique
   * conservé (`navigator.share` / repli copie) : le composant BRUT reste stateless et utilisable
   * hors provider (contrat d'origine + tests existants).
   */
  onShare?: () => void
  /**
   * Ouverture de la modale sur l'onglet « Données » (story 14-6, geste parité territoire).
   * Le bouton « Télécharger » n'est rendu QUE si `canDownload && onDownload` (contrat de 14-6, AC4). Les DEUX sont requis : `canDownload` seul (sans
   * handler) ne rend rien, `onDownload` seul (gate fermé) non plus.
   */
  onDownload?: () => void
  /**
   * `donnees` est-il un onglet réellement autorisé pour la surface fiche ? (AC3, anti-bouton-inerte).
   * Résolu par le call-site via `getBoutonsTeteFiche` (réglage admin ET onglet `donnees` composé).
   */
  canDownload?: boolean
  /** Bouton « Partager » rendu (réglage admin, `getBoutonsTeteFiche`). Défaut `true`. */
  showPartager?: boolean
  /** Bouton « Lien » rendu (réglage admin, `getBoutonsTeteFiche`). Défaut `true`. */
  showLien?: boolean
}

function ActionIcon({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-sm lg:text-lg font-bold mb-1 flex justify-center">
      <div
        className="w-6 h-6 lg:w-7 lg:h-7 rounded flex items-center justify-center"
        style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}
      >
        {children}
      </div>
    </div>
  )
}

export function FicheActionsBar({ canonicalPath, titre, filters, statsOrder, onShare, onDownload, canDownload, showPartager = true, showLien = true }: FicheActionsBarProps) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }, [])

  const copyToClipboard = useCallback((url: string) => {
    navigator.clipboard.writeText(url).then(
      () => {
        setCopied(true)
        if (timeoutRef.current) clearTimeout(timeoutRef.current)
        timeoutRef.current = setTimeout(() => setCopied(false), 2000)
      },
      () => {
        window.prompt('Copiez le lien :', url)
      }
    )
  }, [])

  const handleCopyLink = useCallback(() => {
    copyToClipboard(generateFicheShareLink(canonicalPath, filters, statsOrder))
  }, [canonicalPath, filters, statsOrder, copyToClipboard])

  const handleShare = useCallback(() => {
    // Story 14-2b : quand une surface fournit la modale complète (QR / réseaux / copie), elle
    // remplace le partage natif — c'est le point d'entrée de l'utilisateur vers le partage.
    if (onShare) {
      onShare()
      return
    }
    const url = generateFicheShareLink(canonicalPath, filters, statsOrder)
    if (typeof navigator.share === 'function') {
      // Partage natif (mobile) — l'annulation par l'utilisateur n'est pas une erreur.
      navigator.share({ title: titre ?? document.title, url }).catch(() => {})
    } else {
      // Desktop sans Web Share API : le lien partageable part au presse-papier.
      copyToClipboard(url)
    }
  }, [canonicalPath, titre, filters, statsOrder, copyToClipboard, onShare])

  return (
    /* Plus de `.modern-card` propre (story `backlog-mobile-4-rythme-vertical-fiches`, D4) : la
       barre est le contenu de l'emplacement `actions` du cadre de tête unique (`FicheTete`). */
    <div
      data-testid="fiche-actions-bar"
      data-print-hide
    >
      <div className="flex flex-row divide-x divide-white/20 h-full items-center" data-rangee-actions>
        {/* Télécharger — ouvre la modale sur l'onglet « Données » (parité geste territoire, 14-6).
            GATÉ : rendu uniquement si la surface fiche autorise réellement l'onglet `donnees`
            (`canDownload`) ET qu'un handler est fourni (`onDownload`) — jamais de bouton inerte.
            En tête pour l'ordre Télécharger · Partager · Lien (`first:rounded-l-lg` s'applique alors
            à lui, les arrondis restent corrects avec 3 enfants). */}
        {canDownload && onDownload && (
          <button
            onClick={onDownload}
            className={CLASSE_ACTION_TETE}
            aria-label="Télécharger les données de cette fiche"
            title="Télécharger les données de cette fiche"
          >
            <ActionIcon>
              <Download className="w-4 h-4 lg:w-5 lg:h-5 text-white" aria-hidden="true" />
            </ActionIcon>
            <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">
              Télécharger
            </div>
          </button>
        )}

        {/* Partager — lien partageable (natif ou copie), menu complet = Epic 14 */}
        {showPartager && (
        <button
          onClick={handleShare}
          className={CLASSE_ACTION_TETE}
          aria-label="Partager cette fiche"
          title="Partager cette fiche"
        >
          <ActionIcon>
            <Share2 className="w-4 h-4 lg:w-5 lg:h-5 text-white" aria-hidden="true" />
          </ActionIcon>
          <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">
            Partager
          </div>
        </button>
        )}

        {/* Lien — copie de l'URL canonique, feedback discret */}
        {showLien && (
        <button
          onClick={handleCopyLink}
          className={CLASSE_ACTION_TETE}
          aria-label="Copier le lien de la fiche"
          data-tour="fiche.lien"
          title="Copier le lien de la fiche dans le presse-papier"
        >
          <ActionIcon>
            {copied ? (
              <Check className="w-4 h-4 lg:w-5 lg:h-5 text-white" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4 lg:w-5 lg:h-5 text-white" aria-hidden="true" />
            )}
          </ActionIcon>
          <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">
            {copied ? 'Copié !' : 'Lien'}
          </div>
        </button>
        )}
      </div>

      {/* Annonce lecteur d'écran du feedback de copie (AC4) */}
      {showLien && (
        <span aria-live="polite" className="sr-only">
          {copied ? 'Lien de la fiche copié dans le presse-papier' : ''}
        </span>
      )}
    </div>
  )
}

/**
 * `ShareExportModal` en import DYNAMIQUE : il embarque `@react-pdf/renderer`, `qrcode` et `jszip`
 * — les sortir du bundle de la fiche est le seul gain visé ici.
 *
 * ⚠️ Le `dynamic()` NE SUFFIT PAS à lui seul : `next/dynamic` déclenche l'`import()` au RENDU du
 * composant, pas à `isOpen=true`. Monté en permanence, le chunk partirait donc au premier paint de
 * CHAQUE fiche (qui n'embarquait rien avant cette story) — le gain serait nul, juste décalé d'un
 * tick. D'où le montage conditionnel `{shareOpen && …}` plus bas : le tronc `return null` quand il
 * est fermé, les deux formes sont donc équivalentes à l'écran, mais seule la seconde ne charge
 * réellement rien tant que l'utilisateur n'ouvre pas le partage.
 *
 * ⚠️ Ce `dynamic()` ne découple RIEN du monde territoire : `ShareExportModal.tsx:12` importe
 * statiquement `TerritoireShareProvider`, qui importe lui-même `useAppStore`/`urlUtils`/
 * `territoireConfig`. Le découplage est assuré par l'INJECTION du world (le provider ci-dessous),
 * pas par ce chargement paresseux.
 */
const ShareExportModal = dynamic(() => import('@/components/export/ShareExportModal'), { ssr: false })

export interface FicheActionsBarConnectedProps extends Pick<FicheActionsBarProps, 'canonicalPath' | 'titre'> {
  /** `'espece'` | rang supra — sert d'identifiant de surface passé au tronc (inerte, cf. plus bas). */
  rang: string
  cdRef: string | number
  /** `'Espèce'` | `RANG_LIBELLE[rang]` — libellé de type porté par l'identité du world. */
  rangLabel: string
  /** `null` pendant le chargement (`data.stats` est nullable). */
  kpi?: FicheShareKpi | null
  /**
   * Résolveur code_zone → nom de zone pour la pastille « Lieu » (story 14-6, T4). Fourni par le
   * call-site header (`Fiche{Espece,TaxonSupra}Content`), seul détenteur de `availableTerritoires`.
   * Absent ⇒ la pastille retombe sur le code brut (repli non régressif).
   */
  resolveLieuLabel?: (code: string) => string
  /** Nombre de sous-espèces observées (fiche espèce) : libellé de la pastille du périmètre. */
  nbSousEspeces?: number
  /** L'affichage de la fiche (story `backlog-sommaire-11b`) : les exports suivent l'ordre affiché. */
  affichage: AffichageFiche
  /** Le taxon de la fiche, à nommer dans le CSV de répartition (backlog-noms-fr-4, D-N12). */
  taxon?: TaxonANommer
  /** `nom_taxon` et nom du fichier du CSV de répartition, quand `titre` est le nom français (AC5). */
  nomTaxonExport?: string
}

/**
 * Variante CONNECTÉE au store fiche (story 17-7, T2) — lit l'état LIVE (`filters` +
 * `statsOrder`) pour que le lien partagé reflète l'exploration COURANTE de l'utilisateur
 * (pas l'état du chargement initial). DOIT être montée À L'INTÉRIEUR du `FicheStoreProvider`
 * (le composant `FicheActionsBar` brut reste utilisable hors provider, stateless — tests).
 *
 * Story 14-2b : héberge aussi la modale de partage complète, montée SOUS `FicheShareProvider`.
 */
export function FicheActionsBarConnected({ rang, cdRef, rangLabel, kpi, resolveLieuLabel, nbSousEspeces, affichage, taxon, nomTaxonExport, ...props }: FicheActionsBarConnectedProps) {
  const filters = useFicheStore((s) => s.filters)
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const statsDirty = useFicheStore((s) => s.statsDirty)
  // 14-5 — clés de composition/beta lues du STORE FICHE (seedées par props RSC), comme le provider.
  const adminShareConfig = useFicheStore((s) => s.adminShareConfig)
  const adminBetaFeatures = useFicheStore((s) => s.adminBetaFeatures)
  const [shareOpen, setShareOpen] = useState(false)
  // Onglet d'ouverture PILOTÉ par le geste (14-6) : « Partager » → `partager`, « Télécharger » →
  // `donnees`. La MÊME instance de modale sert les deux (un seul montage plus bas).
  const [initialTab, setInitialTab] = useState<ShareTabId>('partager')
  // Boutons de l'en-tête (story `backlog-fiche-actions-tete-reglables`) : MÊME résolveur pur que le
  // call-site, sur les mêmes valeurs (le store est seedé par ses props). « Télécharger » y garde le
  // gate de 14-6 (onglet `donnees` composé), jamais un `includes` dupliqué.
  const boutons = getBoutonsTeteFiche(adminShareConfig, adminBetaFeatures)
  // 14-6 / T3 — accès NEUTRE au Toaster global (le hook encapsule `useAppStore`, jamais nommé ici) :
  // un échec de copie depuis la modale d'une fiche est désormais SIGNALÉ (dette D5 corrigée).
  const notify = useNotify()
  // Vue de partage : l'état LIVE brut (parité territoire — l'année-défaut admin est un filtre
  // comme un autre, encodé s'il est présent). On n'encode l'ordre des stats QUE s'il a été
  // modifié/restauré (`statsDirty`) — sinon une fiche fraîche produirait un lien portant l'ordre seed.
  const shareFilters = filters
  const shareStatsOrder = statsDirty ? statsOrder : undefined

  // `ShareIdentity.nomZone` est REQUIS alors que `titre` est optionnel ⇒ fallback obligatoire.
  // `||` et NON `??` : le call-site espèce (`FicheEspeceContent.tsx`) fait
  // `nom_vern?.trim() || nom_complet` — sur une donnée TaxRef incomplète, `nom_complet` peut être
  // la chaîne VIDE, que `??` laisserait passer (il ne filtre que null/undefined). On aurait alors
  // `identity.nomZone = ''` : titre de modale vide et partage réseaux sans intitulé.
  const nomZone = props.titre || rangLabel

  return (
    <>
      <FicheActionsBar
        {...props}
        filters={shareFilters}
        statsOrder={shareStatsOrder}
        onShare={() => { setInitialTab('partager'); setShareOpen(true) }}
        onDownload={() => { setInitialTab('donnees'); setShareOpen(true) }}
        canDownload={boutons.telecharger}
        showPartager={boutons.partager}
        showLien={boutons.lien}
      />
      <FicheShareProvider
        canonicalPath={props.canonicalPath}
        titre={nomZone}
        rangLabel={rangLabel}
        kpi={kpi}
        isOpen={shareOpen}
        notify={notify}
        resolveLieuLabel={resolveLieuLabel}
        nbSousEspeces={nbSousEspeces}
        affichage={affichage}
        taxon={taxon}
        nomTaxonExport={nomTaxonExport}
      >
        {/* Montage CONDITIONNEL : cf. l'avertissement sur le `dynamic()` ci-dessus — c'est lui qui
            rend le chargement réellement paresseux. Le tronc rend `null` tant que `isOpen` est
            faux, donc rien ne change à l'écran. */}
        {/* ⛔ PORTAIL vers `<body>` (mobile-4) : la barre vit désormais DANS le cadre de tête, un
            `.modern-card` à `backdrop-filter`, qui fait « containing block » de tout descendant
            `fixed`. Sans portail, la modale `fixed inset-0` serait rognée à la boîte du cadre
            (le défaut du panneau de 28-3.3, que seul le gate visuel avait vu). Le contexte
            `FicheShareProvider` et le store fiche traversent le portail. */}
        {shareOpen && createPortal(
          <ShareExportModal
            isOpen={shareOpen}
            onClose={() => setShareOpen(false)}
            // `type`/`code` sont REQUIS par la signature publique du tronc et n'ont, côté fiche,
            // aucun effet OBSERVABLE. Depuis le défork 14-3, `PartagerTab` ne les reçoit plus du
            // tout : il ne consomme que `useShareWorld()`, et l'identité/les URL viennent du world
            // fiche. Le tronc n'en fait plus que deux usages, tous deux agnostiques : `computeHash`
            // (signature du lien) et le `nomZone ?? code` des documents PDF, non rendus côté fiche
            // (`tabsPolicy.pdf/fiche: false`). On passe donc `rang`/`cdRef` : modifier la signature
            // du tronc reviendrait à l'ouvrir (AC1). Retrait réel de ces props = post-14-6 (dette
            // acceptée) : 14-6 a explicitement laissé le tronc fermé (§Hors scope) — gain cosmétique
            // nul pour le coût d'ouvrir `ShareExportModal.tsx` (contre l'esprit 14-2a/AC9).
            type={rang}
            code={String(cdRef)}
            nomZone={nomZone}
            // 14-6 : onglet piloté par le geste (« Partager » → `partager`, « Télécharger » →
            // `donnees`). Le tronc a un fallback gracieux si `donnees` n'est pas dans la policy
            // (`ShareExportModal.tsx:117-120`) — mais le bouton est gaté en amont (`canDownload`),
            // donc on n'ouvre jamais sur `donnees` quand l'onglet n'existe pas (pas de fallback
            // « mensonger » retombant sur Partager).
            initialTab={initialTab}
          />,
          document.body,
        )}
      </FicheShareProvider>
    </>
  )
}
