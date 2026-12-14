// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId, useMemo, useState, type ReactNode } from 'react'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
// preview-fetch-exempt: ⚠️ DÉCISION ÉCRITE, même cas que `ArbreVivantComposer.tsx` (BAS-2, rideau R4).
// `/api/especes/catalogue` VARIE sous preview, et l'arbre dessiné avec : `getPerimetrePrevisualise`
// change l'ensemble des espèces. Le risque est inerte pour la même raison FRAGILE : `_previewCourant`
// n'est publié qu'au rendu complet du `RootLayout`, et aucun lien du site public ne mène à `/admin`.
// ⛔ Le jour où une navigation douce y mène, le remède est de dé-publier à l'entrée de l'admin
// (il couvre les deux écrans), pas de retirer cette valve.
import { loadCatalogueEspeces } from '@/utils/csvLoader'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { computeAggregates } from '@/lib/especes/buildTaxoTree'
import { arbreDeSource } from '@/lib/especes/arbreFiltre'
import { buildPartition } from '@/lib/especes/partitionLayout'
import { ancresParNom, libelleAncre, listerAncres, type AncreArbre } from '@/lib/especes/listerAncres'
import type { TaxonDatum } from '@/lib/especes/buildTaxoTree'
import type { ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { PAGE_BACKGROUND } from '@/lib/especes/segmentPaint'
import SunburstChart from '@/components/dashboards/representations/SunburstChart'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { TEINTE_SECONDAIRE } from '@/components/admin/kit/teintes'

/**
 * Story `backlog-arbre-couleurs-4` : **l'arbre du vivant de l'observatoire, peint avec le
 * brouillon**, à côté des contrôles de couleur de l'arbre. Deux Rayonnements (D4-1) : tout l'arbre,
 * et l'intérieur d'un grand groupe choisi dans la liste des ancres (D4-3).
 *
 * ⛔ **La rampe et les réglages arrivent en props, jamais par `useChartRamp` ni un `*Representation`**
 * (AC6, garde `apercuArbreSansRepresentation.test.ts`) : `useChartRamp` relit les variables de
 * `<html>` et ne verrait pas le brouillon (`docs/admin-config/theme.md`). D'où le chart pur.
 *
 * L'arbre est celui de `/especes` au repos, construit par les mêmes fonctions pures que
 * `SunburstRepresentation` (`buildTreeSource` → `arbreDeSource` → `computeAggregates` →
 * `buildPartition`) sur le catalogue que la page lit : un aperçu qui contredirait la page est le
 * défaut que cette story interdit (AC8). Le catalogue est lu UNE fois, au montage (D4-6) ; changer
 * le brouillon ne relit rien.
 *
 * Pas d'interaction (D4-5) : `SunburstChart` sans gestionnaire, hors de tout `PanZoomViewport`, sous
 * `inert`. Le re-root du second aperçu est statique (`rootId`).
 */

/** Côté des deux aperçus, en px : le Rayonnement omet la plupart de ses libellés à cette taille, c'est voulu. */
const TAILLE = 260

/** L'arbre de l'observatoire au repos, lu UNE fois : celui des aperçus et des couleurs fixées (story 7). */
export interface ArbreObservatoire {
  /** Arbre agrégé ; `null` tant que le catalogue n'est pas lu, ou s'il est vide. */
  arbre: TaxonDatum | null
  /** `listerAncres(arbre)`, par richesse décroissante ; `null` tant que le catalogue n'est pas lu. */
  ancres: AncreArbre[] | null
  isLoading: boolean
  error: unknown
}

/**
 * Le catalogue que lit `/especes`, et l'arbre qu'en tire `SunburstRepresentation`. Story
 * `backlog-arbre-couleurs-7` : posé par l'écran au-dessus des aperçus et des couleurs fixées, pour
 * qu'un seul chargement serve les deux (aucun second appel au catalogue).
 */
export function useArbreObservatoire(): ArbreObservatoire {
  const { data: catalogue, isLoading, error } = useAbortableLoad((signal) => loadCatalogueEspeces(signal), [])
  const arbre = useMemo(() => {
    if (!catalogue) return null
    const r = arbreDeSource(buildTreeSource(catalogue))
    if (r) computeAggregates(r)
    return r
  }, [catalogue])
  const ancres = useMemo(() => (catalogue ? listerAncres(arbre) : null), [catalogue, arbre])
  return { arbre, ancres, isLoading, error }
}

export interface ProprietesApercuArbre {
  /** `resolveTheme(brouillon).chart_ramp`. */
  ramp: string[]
  /** `resolveReglagesArbre(resolveTheme(brouillon))`. */
  reglages: ReglagesArbre
  /** Bac à sable seulement (D4-7) : ouvre `/especes` en prévisualisation dans l'onglet ouvert au clic. */
  onVoirSurLaPage?: (onglet: Window) => void
  /** L'arbre déjà chargé par l'écran (`useArbreObservatoire`) ; absent, l'aperçu le charge lui-même. */
  donnees?: ArbreObservatoire
  /**
   * Story `backlog-arbre-couleurs-7` (D7-7) : le grand groupe montré « À l'intérieur de », choisi
   * ailleurs (le groupe qu'on épingle). Absent : la liste de l'aperçu décide seule.
   */
  groupe?: string | null
  onChoisirGroupe?: (cle: string) => void
}

export function ApercuArbreCouleurs(props: ProprietesApercuArbre) {
  return props.donnees ? <Apercus {...props} donnees={props.donnees} /> : <ApercusAutonomes {...props} />
}

function ApercusAutonomes(props: ProprietesApercuArbre) {
  const donnees = useArbreObservatoire()
  return <Apercus {...props} donnees={donnees} />
}

/** Clé d'identité des épingles : la `Map` résolue est neuve à chaque rendu du parent. */
export function cleEpingles(reglages: ReglagesArbre): string {
  return [...(reglages.epingles ?? [])].map(([cd, couleur]) => `${cd}${couleur}`).join(',')
}

function Apercus({
  ramp,
  reglages,
  onVoirSurLaPage,
  donnees,
  groupe,
  onChoisirGroupe,
}: ProprietesApercuArbre & { donnees: ArbreObservatoire }) {
  const idListe = useId()
  const [choix, setChoix] = useState<string | null>(null)
  const [bloque, setBloque] = useState(false)

  const { arbre, isLoading, error } = donnees
  const ancres = useMemo(() => donnees.ancres ?? [], [donnees.ancres])
  const liste = useMemo(() => ancresParNom(ancres), [ancres])

  // Le parent résout le brouillon à chaque rendu : des valeurs égales gardent la même identité, sinon
  // chaque frappe ailleurs dans l'écran reconstruirait les deux partitions.
  const cleRampe = ramp.join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rampe = useMemo(() => ramp, [cleRampe])
  const epinglesCle = cleEpingles(reglages)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reglagesStables = useMemo(() => reglages, [reglages.mode, reglages.tirage, reglages.largeur, epinglesCle])

  const cleGroupe = (groupe !== undefined ? groupe : choix) ?? ancres[0]?.cle ?? null
  const noeudsTout = useMemo(() => buildPartition(arbre, { reglages: reglagesStables }), [arbre, reglagesStables])
  const noeudsGroupe = useMemo(
    () => (cleGroupe ? buildPartition(arbre, { rootId: cleGroupe, reglages: reglagesStables }) : []),
    [arbre, cleGroupe, reglagesStables],
  )

  const voirSurLaPage = () => {
    // preview-lien-exempt: un onglet VIDE, ouvert au clic pour rester rattaché au geste ; son adresse,
    // porteuse de la charge, est posée ensuite par la porte `useAdminConfig().ouvrirPreview`.
    const onglet = window.open('', '_blank')
    if (!onglet) {
      setBloque(true)
      return
    }
    setBloque(false)
    onglet.opener = null
    onVoirSurLaPage?.(onglet)
  }

  let contenu: ReactNode
  if (error) {
    contenu = <Message>L’aperçu n’a pas pu être chargé. Vos réglages s’enregistrent quand même.</Message>
  } else if (isLoading || donnees.ancres === null) {
    contenu = <Message>Chargement de l’aperçu…</Message>
  } else if (ancres.length === 0) {
    contenu = <Message>Aucune espèce observée pour l’instant.</Message>
  } else {
    contenu = (
      <div className="flex flex-wrap gap-4">
        <figure className="space-y-2">
          <figcaption className="flex h-9 items-center text-xs font-semibold text-(--admin-text)">Tout l’arbre</figcaption>
          <Dessin noeuds={noeudsTout} ramp={rampe} reglages={reglagesStables} testId="apercu-arbre-tout" />
        </figure>
        <figure className="space-y-2">
          <figcaption className="flex h-9 items-center gap-2 text-xs font-semibold text-(--admin-text)">
            <label htmlFor={idListe}>À l’intérieur de :</label>
            <select
              id={idListe}
              value={cleGroupe ?? ''}
              onChange={(e) => {
                setChoix(e.target.value)
                onChoisirGroupe?.(e.target.value)
              }}
              className="max-w-[11rem] rounded-lg border-2 border-(--admin-text-muted)/25 bg-white px-2 py-1 text-xs font-normal text-(--admin-text)"
              data-testid="apercu-arbre-ancre"
            >
              {liste.map((a) => (
                <option key={a.cle} value={a.cle}>
                  {libelleAncre(a)}
                </option>
              ))}
            </select>
          </figcaption>
          <Dessin noeuds={noeudsGroupe} ramp={rampe} reglages={reglagesStables} testId="apercu-arbre-groupe" />
        </figure>
      </div>
    )
  }

  return (
    <div className="space-y-2" data-testid="apercu-arbre">
      <p className="text-xs text-(--admin-text-muted)">
        Aperçu de l’arbre du vivant avec les couleurs en cours de réglage, avant l’enregistrement.
      </p>
      {contenu}
      {onVoirSurLaPage && (
        <div className="space-y-1">
          <button
            type="button"
            onClick={voirSurLaPage}
            className={`text-xs underline underline-offset-2 ${TEINTE_SECONDAIRE}`}
            data-testid="apercu-arbre-voir"
          >
            Voir sur la page Espèces
          </button>
          <p role="status" className="text-xs text-(--admin-text-muted)">
            {bloque ? 'Le navigateur a bloqué l’ouverture de la page : autorisez les fenêtres pour ce site, puis réessayez.' : ''}
          </p>
        </div>
      )}
    </div>
  )
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs text-(--admin-text-muted)" data-testid="apercu-arbre-message">
      {children}
    </p>
  )
}

/** Un Rayonnement inerte : ni clic, ni survol, ni zoom ; le texte voisin le décrit. */
function Dessin({
  noeuds,
  ramp,
  reglages,
  testId,
}: {
  noeuds: ReturnType<typeof buildPartition>
  ramp: string[]
  reglages: ReglagesArbre
  testId: string
}) {
  return (
    <div
      inert
      aria-hidden="true"
      data-testid={testId}
      className="select-none rounded-xl"
      style={{ width: TAILLE, height: TAILLE, background: PAGE_BACKGROUND }}
    >
      <DashboardErrorBoundary statKey={testId}>
        <SunburstChart
          nodes={noeuds}
          width={TAILLE}
          height={TAILLE}
          activeSelection={null}
          reducedMotion
          ramp={ramp}
          reglages={reglages}
        />
      </DashboardErrorBoundary>
    </div>
  )
}
