// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { ReglageCouleur } from '@/components/admin/kit'
import { TEINTE_SECONDAIRE } from '@/components/admin/kit/teintes'
import { couleursFixees } from '@/lib/especes/couleursFixees'
import { ancresParNom, libelleAncre, nomAncre } from '@/lib/especes/listerAncres'
import { EPINGLES_ARBRE_MAX, type EpingleArbre, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { cleEpingles, type ArbreObservatoire } from './ApercuArbreCouleurs'

/**
 * Story `backlog-arbre-couleurs-7` : la sous-partie « Couleurs fixées » du réglage « Couleurs de
 * l'arbre du vivant » (D7-1). L'admin choisit un grand groupe dans la liste des ancres de l'arbre,
 * lui donne une couleur de la palette des graphiques ou une autre, et voit le résultat dans les
 * aperçus (story 4), qui lisent le brouillon.
 *
 * ⛔ Aucune épingle n'est retirée sans un geste de l'admin (D7-4) : une orpheline, introuvable dans
 * l'arbre actuel (données, `perimetre_regnes`), reste listée et repart telle quelle à l'enregistrement.
 * L'avertissement de ressemblance (D7-5) n'empêche jamais d'enregistrer.
 *
 * La couleur affichée « rendue » et la ressemblance viennent de `couleursFixees`, qui peint par
 * `colorForNode` comme les aperçus : aucune couleur n'est calculée ici.
 */

const CLASSE_LIEN = `text-xs underline underline-offset-2 disabled:no-underline disabled:cursor-default ${TEINTE_SECONDAIRE}`
const CLASSE_BOUTON =
  'rounded-lg border-2 border-(--admin-text-muted)/25 px-3 py-2 text-sm font-semibold text-(--admin-text) disabled:cursor-default disabled:opacity-60'

export interface ProprietesEpinglesArbre {
  /** L'arbre des aperçus (`useArbreObservatoire`) : la liste des grands groupes, sans second chargement. */
  donnees: ArbreObservatoire
  /** `resolveTheme(brouillon).chart_ramp` : le nuancier, et la rampe de la couleur rendue. */
  ramp: string[]
  /** Les réglages RÉSOLUS du brouillon : ce que le site peindra. */
  reglages: ReglagesArbre
  /** `arbre_epingles` tel que le brouillon le porte, dans l'ordre stocké. */
  epingles: readonly EpingleArbre[] | undefined
  onChanger: (epingles: EpingleArbre[]) => void
  /** Retire le champ `arbre_epingles` : jamais un tableau vide écrit à sa place. */
  onRetirerTout: () => void
  /** D7-7 : le groupe choisi pour être fixé devient celui de l'aperçu « À l'intérieur de ». */
  onChoisirGroupe: (cle: string) => void
}

/** Couleurs de la palette en `#rrggbb` minuscules, la seule forme que le schéma accepte (D6-1). */
const versEpingle = (couleur: string) => couleur.toLowerCase()

export function EpinglesArbre({
  donnees,
  ramp,
  reglages,
  epingles,
  onChanger,
  onRetirerTout,
  onChoisirGroupe,
}: ProprietesEpinglesArbre) {
  const id = useId()
  const idTitre = `${id}-titre`
  const idForm = `${id}-ajout`
  const idRaison = `${id}-raison`
  const idListe = `${id}-groupe`
  const liste = useMemo(() => epingles ?? [], [epingles])

  const [ouvert, setOuvert] = useState(false)
  const [cle, setCle] = useState<string | null>(null)
  const [couleur, setCouleur] = useState(versEpingle(ramp[0]))
  const [confirmer, setConfirmer] = useState(false)
  /** Après un ajout ou un retrait, le focus revient au bouton d'ajout (AC6), ou à sa raison s'il est désactivé. */
  const [rendreFocus, setRendreFocus] = useState(false)
  const boutonAjout = useRef<HTMLButtonElement>(null)
  const raison = useRef<HTMLParagraphElement>(null)
  const boutonConfirmer = useRef<HTMLButtonElement>(null)

  const { arbre, ancres, error } = donnees
  // Le parent recalcule `ramp` et `reglages` à chaque rendu : clés d'identité, comme `Apercus`, pour ne
  // pas repeindre tout l'arbre à chaque frappe.
  const cleRampe = ramp.join(',')
  const cleEpinglesReglages = cleEpingles(reglages)
  const rampStable = useMemo(() => ramp, [cleRampe]) // eslint-disable-line react-hooks/exhaustive-deps
  const reglagesStables = useMemo(
    () => reglages,
    [reglages.mode, reglages.tirage, reglages.largeur, cleEpinglesReglages], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const etat = useMemo(
    () => couleursFixees(arbre, ancres, rampStable, reglagesStables, liste),
    [arbre, ancres, rampStable, reglagesStables, liste],
  )

  const epinglees = new Set(liste.map((e) => e.cd_ref))
  const choisissables = ancres ? ancresParNom(ancres).filter((a) => a.cdRef === null || !epinglees.has(a.cdRef)) : []
  const disponibles = choisissables.filter((a) => a.cdRef !== null)
  // `cle` peut ne plus être disponible (brouillon réinitialisé formulaire ouvert) : repli sur la première.
  const choisie = disponibles.find((a) => a.cle === cle) ?? disponibles[0] ?? null

  let motifInactif: string | null = null
  if (liste.length >= EPINGLES_ARBRE_MAX) {
    motifInactif = `Douze couleurs fixées au plus : retirez-en une pour fixer celle d’un autre groupe.`
  } else if (error) {
    motifInactif = 'La liste des grands groupes n’a pas pu être chargée.'
  } else if (!ancres) {
    motifInactif = 'Chargement de la liste des grands groupes…'
  } else if (ancres.length === 0) {
    motifInactif = 'Aucun grand groupe à fixer pour l’instant.'
  } else if (disponibles.length === 0) {
    motifInactif = 'Tous les grands groupes ont déjà une couleur fixée.'
  }

  useEffect(() => {
    if (!rendreFocus) return
    setRendreFocus(false)
    if (boutonAjout.current && !boutonAjout.current.disabled) boutonAjout.current.focus()
    else raison.current?.focus()
  }, [rendreFocus])

  useEffect(() => {
    if (confirmer) boutonConfirmer.current?.focus()
  }, [confirmer])

  const choisirGroupe = (suivante: string) => {
    setCle(suivante)
    onChoisirGroupe(suivante)
  }

  const ouvrir = () => {
    if (ouvert) {
      setOuvert(false)
      return
    }
    const premiere = disponibles[0]
    if (!premiere) return
    setOuvert(true)
    setCouleur(versEpingle(ramp[0]))
    choisirGroupe(premiere.cle)
  }

  const fermer = () => {
    setOuvert(false)
    setRendreFocus(true)
  }

  const fixer = () => {
    if (!choisie || choisie.cdRef === null) return
    onChanger([...liste, { cd_ref: choisie.cdRef, couleur }])
    fermer()
  }

  const retirer = (cdRef: number) => {
    const reste = liste.filter((e) => e.cd_ref !== cdRef)
    if (reste.length === 0) onRetirerTout()
    else onChanger(reste)
    setRendreFocus(true)
  }

  // Échap ferme l'ajout quand le focus y est, sans piège de focus (patron de `RampPicker`).
  const formulaire = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ouvert) return
    const surTouche = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || !formulaire.current?.contains(document.activeElement)) return
      e.preventDefault()
      setOuvert(false)
      setRendreFocus(true)
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [ouvert])

  return (
    <div className="space-y-3" data-testid="couleurs-fixees" role="group" aria-labelledby={idTitre}>
      <div>
        <h4 id={idTitre} className="text-xs font-semibold text-(--admin-text)">
          Couleurs fixées
        </h4>
        <p className="text-xs text-(--admin-text-muted) mt-0.5">
          La teinte est conservée, la clarté s’adapte au rang du groupe pour rester lisible.
        </p>
      </div>

      {etat.lignes.length > 0 && (
        <ul className="space-y-2">
          {etat.lignes.map((l) => (
            <li
              key={l.cdRef}
              className="flex flex-wrap items-center gap-3 text-sm text-(--admin-text)"
              data-testid="couleur-fixee"
              data-cd-ref={l.cdRef}
            >
              <span className="min-w-[10rem]">
                {l.ancre ? libelleAncre(l.ancre) : `Groupe TaxRef n° ${l.cdRef}`}
                {l.ancre === null && (
                  <span className="ml-2 text-xs font-semibold text-(--admin-warning)" data-testid="couleur-fixee-orpheline">
                    Introuvable dans l’arbre actuel
                  </span>
                )}
              </span>
              <Pastille couleur={l.couleur} libelle="choisie" />
              {l.rendue && <Pastille couleur={l.rendue} libelle="rendue" />}
              <button
                type="button"
                onClick={() => retirer(l.cdRef)}
                className={CLASSE_LIEN}
                aria-label={`Retirer la couleur fixée de ${l.ancre ? nomAncre(l.ancre) : `groupe TaxRef n° ${l.cdRef}`}`}
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}

      {etat.ressemblances.map(([a, b]) => (
        <AdminNotice key={`${a.cle}|${b.cle}`} ton="avertissement" annonce>
          Les {nomAncre(a)} et les {nomAncre(b)} se ressemblent beaucoup.
        </AdminNotice>
      ))}

      <div className="space-y-1">
        <button
          ref={boutonAjout}
          type="button"
          onClick={ouvrir}
          disabled={motifInactif !== null && !ouvert}
          aria-expanded={ouvert}
          aria-controls={ouvert ? idForm : undefined}
          aria-describedby={motifInactif ? idRaison : undefined}
          className={CLASSE_BOUTON}
          data-testid="fixer-couleur"
        >
          Fixer la couleur d’un grand groupe
        </button>
        {motifInactif && !ouvert && (
          <p
            ref={raison}
            id={idRaison}
            tabIndex={-1}
            className="text-xs text-(--admin-text-muted)"
            data-testid="fixer-couleur-raison"
          >
            {motifInactif}
          </p>
        )}
      </div>

      {ouvert && (
        <div ref={formulaire} id={idForm} className="space-y-3 rounded-lg border border-black/10 p-3" data-testid="fixer-couleur-form">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={idListe} className="text-xs font-semibold text-(--admin-text)">
              Grand groupe
            </label>
            <select
              id={idListe}
              value={choisie?.cle ?? ''}
              onChange={(e) => choisirGroupe(e.target.value)}
              className="max-w-[16rem] rounded-lg border-2 border-(--admin-text-muted)/25 bg-white px-2 py-1 text-xs text-(--admin-text)"
            >
              {choisissables.map((a) => (
                <option key={a.cle} value={a.cle} disabled={a.cdRef === null}>
                  {a.cdRef === null
                    ? `${libelleAncre(a)} (ce groupe ne peut pas recevoir de couleur fixe)`
                    : libelleAncre(a)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <p id={`${id}-nuancier`} className="text-xs font-semibold text-(--admin-text)">
              Couleurs des graphiques
            </p>
            <div role="group" aria-labelledby={`${id}-nuancier`} className="flex flex-wrap gap-2">
              {ramp.map((c, i) => (
                <button
                  key={`${i}-${c}`}
                  type="button"
                  onClick={() => setCouleur(versEpingle(c))}
                  aria-pressed={versEpingle(c) === couleur}
                  aria-label={`Couleur ${i + 1} des graphiques`}
                  className="h-8 w-8 rounded border-2 border-black/15 aria-pressed:ring-2 aria-pressed:ring-(--color-accent-ink) aria-pressed:ring-offset-2"
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>

          <ReglageCouleur libelle="Autre couleur" valeur={couleur} defaut={couleur} onChange={setCouleur} />

          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={fixer} disabled={!choisie} className={CLASSE_BOUTON} data-testid="fixer-couleur-valider">
              Fixer cette couleur
            </button>
            <button type="button" onClick={fermer} className={CLASSE_LIEN}>
              Ne pas fixer de couleur
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setConfirmer(true)}
          disabled={epingles === undefined || confirmer}
          className={CLASSE_LIEN}
          data-testid="couleurs-origine"
        >
          Revenir aux couleurs d’origine
        </button>
        {confirmer && (
          <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Confirmer le retour aux couleurs d’origine">
            <p className="text-xs text-(--admin-text)">Toutes les couleurs fixées seront retirées.</p>
            <button
              ref={boutonConfirmer}
              type="button"
              onClick={() => {
                setConfirmer(false)
                onRetirerTout()
                setRendreFocus(true)
              }}
              className={CLASSE_BOUTON}
              data-testid="couleurs-origine-confirmer"
            >
              Retirer les couleurs fixées
            </button>
            <button type="button" onClick={() => {
                setConfirmer(false)
                setRendreFocus(true)
              }}
              className={CLASSE_LIEN}
            >
              Garder les couleurs fixées
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** Une pastille de couleur nommée : le mot porte le sens, la couleur ne le porte jamais seule. */
function Pastille({ couleur, libelle }: { couleur: string; libelle: string }) {
  return (
    <span className="flex items-center gap-1 text-xs text-(--admin-text-muted)" data-testid={`pastille-${libelle}`} data-couleur={couleur}>
      <span aria-hidden="true" className="inline-block h-5 w-5 rounded border border-black/15" style={{ background: couleur }} />
      {libelle}
    </span>
  )
}
