// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'ACCORDÉON DES SECTIONS D'UNE PAGE (story `backlog-bandeau-4-accordeon-sections`, D4-2 à D4-11).
 *
 * Appelé UNE fois par hôte (page territoire, fiche espèce, fiche taxon supra). Il décide par le
 * noyau pur (`accordeonSections.ts`), publie dans le store (`accordeonStore.ts`) et rend ce que la
 * page, le sommaire et le menu lisent. Hors disposition `lateral`, il est inerte : `actif` faux,
 * aucun fragment écrit, aucune initialisation visible.
 *
 * ⛔ **Le fragment `#<id>` n'est écrit que sur un GESTE du visiteur** (une entrée du sommaire, une
 * pilule d'une section fermée, Précédente, Suivante), par `history.replaceState` : aucune entrée
 * d'historique, la requête intacte. L'arrivée n'écrit rien. Passer en « Toutes » le retire.
 * L'interrupteur, lui, n'est jamais écrit nulle part (D-S20).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAccordeonStore } from '@/store/accordeonStore'
import { regleAccordeon, sectionInitiale, voisines } from '@/lib/charts/accordeonSections'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import type { Disposition, SectionsOuvertes } from '@/lib/layoutMonde'
import { cibleDuSaut, focaliserTitreSection, sauterVersSection, sauterVersStat, useSectionCouranteObservee } from '@/hooks/useCurrentSection'

export interface EntreeAccordeonPage {
  /** La présentation résolue du monde de la page. */
  readonly presentation: { readonly disposition: Disposition; readonly sections_ouvertes: SectionsOuvertes; readonly section_initiale?: string }
  /** Les entrées du sommaire (sortie unique de la surface). */
  readonly entrees: readonly EntreeSommaire[]
  readonly sectionDe: ReadonlyMap<string, string>
  /** Fiche sous `donneesLimitees`. */
  readonly donneesLimitees?: boolean
  /** Mode présentation (`?view=present`). */
  readonly presentationMode?: boolean
  /** La page sait ce qu'elle affiche (données chargées) : l'arrivée se décide alors, une fois. */
  readonly pret: boolean
  /** Identité de la page (territoire, fiche) : une autre valeur, une nouvelle arrivée. */
  readonly cle: string
}

/** Le voisin d'une section, pour son pied. */
export interface VoisinSection {
  readonly id: string
  readonly titre: string
  /** Ce que la section affiche (sa pastille). */
  readonly n: number
}

export interface AccordeonPage {
  /** Une seule section ouverte ; les autres fermées. */
  readonly actif: boolean
  /** L'interrupteur « Une à la fois / Toutes » est proposé. */
  readonly interrupteur: boolean
  readonly uneALaFois: boolean
  /** La section ouverte (accordéon actif), sinon `null`. */
  readonly ouverte: string | null
  /** La ligne de la règle 6, ou `null`. */
  readonly ligneChangement: string | null
  /** La ligne visible seulement à l'impression (D4-12), ou `null`. */
  readonly ligneImpression: string | null
  /** Le groupe de cette section est-il monté ? (D4-7 ; une suite de racine l'est toujours) */
  doitMonter(id: string): boolean
  /** La section est-elle visible ? */
  estVisible(id: string): boolean
  voisines(id: string): { readonly precedente: VoisinSection | null; readonly suivante: VoisinSection | null }
  /** Ouvre une section sur un geste : fragment, défilement en haut de la section, focus sur son titre. */
  ouvrirParGeste(id: string): void
  basculerInterrupteur(): void
  /**
   * Enveloppe la bascule d'une pilule de l'arbre (règle 3) : allumer une statistique rangée dans une
   * section fermée ouvre la section et fait défiler jusqu'à sa carte.
   */
  envelopperBascule(basculer: (cle: string) => void, estAllumee: (cle: string) => boolean): (cle: string) => void
}

/** Fait se remesurer MapLibre et les conteneurs Nivo d'une section qui redevient visible (D4-7). */
function remesurer(): void {
  window.dispatchEvent(new Event('resize'))
}

/**
 * Atterrir dans une section ouverte : en haut de la section (son en-tête dans la page, sinon sa
 * première ancre), focus sur son titre. Pour une pilule (règle 3) : sur la carte de sa statistique,
 * sans focus (le geste vient du panneau ou du menu, qui restent ouverts) ; sans carte rendue, la
 * section est ouverte et rien ne défile (AC10).
 */
function atterrir(id: string, stat: string | null): void {
  remesurer()
  if (stat !== null) {
    sauterVersStat(stat)
    return
  }
  const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  cibleDuSaut(id)?.scrollIntoView?.({ behavior: reduit ? 'auto' : 'smooth', block: 'start' })
  focaliserTitreSection(id)
}

/**
 * Remplace le fragment sans entrée d'historique ; `''` le retire. État `null`, comme la carte : Next
 * recopie alors son état interne et adopte la nouvelle URL sans aller au serveur.
 */
function ecrireFragment(fragment: string): void {
  if (typeof window === 'undefined') return
  const { pathname, search } = window.location
  try {
    window.history.replaceState(null, '', `${pathname}${search}${fragment}`) // preview-lien-exempt: dérive de window.location, chemin et requête intacts (`?preview=` compris), seul le fragment change
  } catch {
    // Safari limite `replaceState` (~100 appels/30 s) et jette `SecurityError` : la section est
    // déjà ouverte, l'adresse rattrapera au geste suivant.
  }
}

const versVoisin = (e: EntreeSommaire | null): VoisinSection | null =>
  e === null ? null : { id: e.section.id, titre: e.section.titre, n: e.affichees.length }

export function useAccordeonSections(e: EntreeAccordeonPage): AccordeonPage {
  const { presentation, entrees, sectionDe, pret, cle } = e
  const ouverteStore = useAccordeonStore((s) => s.ouverte)
  const montees = useAccordeonStore((s) => s.montees)
  const uneALaFois = useAccordeonStore((s) => s.uneALaFois)
  const toutMonter = useAccordeonStore((s) => s.toutMonter)
  const observee = useSectionCouranteObservee()

  const regle = regleAccordeon({
    disposition: presentation.disposition,
    sectionsOuvertes: presentation.sections_ouvertes,
    nbEntrees: entrees.length,
    donneesLimitees: e.donneesLimitees === true,
    presentation: e.presentationMode === true,
    uneALaFois,
  })
  const { actif, interrupteur } = regle
  const lateral = presentation.disposition === 'lateral'
  const ids = useMemo(() => entrees.map((x) => x.section.id), [entrees])

  // Publie l'état pour le partage et pour les liens internes (`ouvrirSectionDeLaCle`, story
  // `backlog-bandeau-5`) ; le retire au démontage.
  useEffect(() => {
    useAccordeonStore.getState().publier(actif, sectionDe)
  }, [actif, sectionDe])
  useEffect(() => () => useAccordeonStore.getState().publier(false), [])

  // L'arrivée (D4-4), une fois par page, quand la page sait ce qu'elle affiche. Hors accordéon
  // (« Toujours toutes », « Toutes ») avec un fragment : défilement jusqu'à la section, une fois.
  const [remplacee, setRemplacee] = useState<string | null>(null)
  const arrivee = useRef<string | null>(null)
  useEffect(() => {
    if (!lateral || !pret || arrivee.current === cle) return
    arrivee.current = cle
    const { ouverte, remplacee: r } = sectionInitiale({
      entrees,
      fragment: window.location.hash,
      statsUrl: new URLSearchParams(window.location.search).get('stats'),
      sectionDe,
      reglee: presentation.section_initiale,
      precedente: useAccordeonStore.getState().ouverte,
    })
    useAccordeonStore.getState().initialiser(ouverte, ids)
    setRemplacee(r)
    if (!actif) {
      const id = window.location.hash.slice(1)
      if (ids.includes(id)) requestAnimationFrame(() => sauterVersSection(id))
    }
  }, [lateral, pret, cle, entrees, ids, actif, sectionDe, presentation.section_initiale])

  // Hors accordéon en `lateral` (« Toutes ») et pendant un export, toutes les sections sont rendues :
  // elles sont retenues comme montées, pour qu'un retour en « Une à la fois » ne démonte rien.
  useEffect(() => {
    if (lateral && pret && (!actif || toutMonter)) useAccordeonStore.getState().marquerMontees(ids)
  }, [lateral, pret, actif, toutMonter, ids])

  // La section ouverte est toujours une entrée : une section sortie des entrées (catalogue changé,
  // aperçu, page d'un autre monde) laisse la place à la première qui affiche quelque chose.
  const ouverte = useMemo(() => {
    if (!actif) return null
    if (ouverteStore !== null && ids.includes(ouverteStore)) return ouverteStore
    if (!pret) return null
    return (entrees.find((x) => x.affichees.length > 0) ?? entrees[0])?.section.id ?? null
  }, [actif, ouverteStore, ids, pret, entrees])

  // Après un geste : la section est montée au rendu suivant ; on remonte en haut de la section (son
  // en-tête, même sans aucune carte allumée), on met le focus sur son titre, puis MapLibre et Nivo
  // se remesurent (D4-7).
  const apresOuverture = useRef<{ id: string; stat: string | null } | null>(null)
  useEffect(() => {
    const cible = apresOuverture.current
    if (!cible || cible.id !== ouverte) return
    apresOuverture.current = null
    requestAnimationFrame(() => atterrir(cible.id, cible.stat))
  }, [ouverte])

  const ouvrirParGeste = useCallback((id: string, stat: string | null = null) => {
    const dejaOuverte = useAccordeonStore.getState().ouverte === id
    apresOuverture.current = dejaOuverte ? null : { id, stat }
    useAccordeonStore.getState().ouvrir(id)
    ecrireFragment(`#${id}`)
    setRemplacee(null)
    // Déjà ouverte : aucun rendu ne suivra, on atterrit tout de suite.
    if (dejaOuverte) requestAnimationFrame(() => atterrir(id, stat))
  }, [])

  /**
   * L'interrupteur. Vers « Toutes » : le fragment est retiré, les sections cachées se montrent et se
   * remesurent. Vers « Une à la fois » : la section que le visiteur lit (l'observateur unique) s'ouvre,
   * sinon celle qui l'était, avec son fragment et son atterrissage.
   */
  const basculerInterrupteur = useCallback(() => {
    const etat = useAccordeonStore.getState()
    if (etat.uneALaFois) {
      etat.basculerInterrupteur()
      ecrireFragment('')
      requestAnimationFrame(remesurer)
      return
    }
    const memorisee = etat.ouverte !== null && ids.includes(etat.ouverte) ? etat.ouverte : ids[0]
    const cible = observee !== null && ids.includes(observee) ? observee : memorisee
    etat.basculerInterrupteur()
    if (cible !== undefined) ouvrirParGeste(cible)
  }, [observee, ids, ouvrirParGeste])

  const titreDe = useCallback((id: string | null) => entrees.find((x) => x.section.id === id)?.section.titre ?? null, [entrees])

  const ligneChangement = useMemo(() => {
    if (!actif || remplacee === null) return null
    const avant = titreDe(remplacee)
    const maintenant = titreDe(ouverte)
    return avant && maintenant ? `La section « ${avant} » n'a rien à afficher ici : « ${maintenant} » est ouverte.` : null
  }, [actif, remplacee, ouverte, titreDe])

  const ligneImpression = useMemo(() => {
    if (!actif || toutMonter) return null
    const imprimee = titreDe(ouverte)
    if (!imprimee) return null
    const autres = entrees.filter((x) => x.section.id !== ouverte).map((x) => x.section.titre)
    return autres.length > 0 ? `Section imprimée : ${imprimee}. Autres sections : ${autres.join(', ')}.` : `Section imprimée : ${imprimee}.`
  }, [actif, toutMonter, ouverte, entrees, titreDe])

  const envelopperBascule = useCallback(
    (basculer: (cle: string) => void, estAllumee: (cle: string) => boolean) => (statCle: string) => {
      const section = sectionDe.get(statCle)
      const allumer = !estAllumee(statCle)
      basculer(statCle)
      if (!actif || !allumer || section === undefined || section === ouverte) return
      if (!ids.includes(section)) return
      ouvrirParGeste(section, statCle)
    },
    [actif, ouverte, sectionDe, ids, ouvrirParGeste],
  )

  return useMemo<AccordeonPage>(
    () => ({
      actif,
      interrupteur,
      uneALaFois,
      ouverte,
      ligneChangement,
      ligneImpression,
      doitMonter: (id) => !actif || toutMonter || montees.has(id) || id === ouverte,
      estVisible: (id) => !actif || toutMonter || id === ouverte,
      voisines: (id) => {
        const v = voisines(entrees, id)
        return { precedente: versVoisin(v.precedente), suivante: versVoisin(v.suivante) }
      },
      ouvrirParGeste: (id) => ouvrirParGeste(id),
      basculerInterrupteur,
      envelopperBascule,
    }),
    [actif, interrupteur, uneALaFois, ouverte, ligneChangement, ligneImpression, toutMonter, montees, entrees, ouvrirParGeste, basculerInterrupteur, envelopperBascule],
  )
}
