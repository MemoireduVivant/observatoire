// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { IControl, Map as CarteMapLibre } from 'maplibre-gl'
import { estInclinee, estTournee, prochainEtat } from './orientationCamera'

/**
 * Story backlog-carte-orientation-nord-inclinaison : retrouver le nord et remettre la carte à
 * plat, en un clic, sans connaître les gestes cachés de MapLibre (clic droit glissé,
 * `Ctrl`+glisser, `Maj`+flèches).
 *
 * Deux boutons indépendants (D2), chacun ne remet que son axe : la flèche du nord garde
 * l'inclinaison, « Remettre à plat » garde l'orientation. Chacun n'apparaît que si son axe
 * s'écarte du standard, au rythme de `orientationCamera.ts` (D3).
 *
 * ⛔ **Pourquoi pas le `NavigationControl` natif** (D1) : sa boussole est toujours visible, et
 * avec `visualizePitch` son clic remet le nord ET l'inclinaison (`resetNorthPitch`).
 *
 * ⛔ **Ne lit pas le store Zustand** (D1) : tout ce que le contrôle doit savoir de l'application
 * lui est injecté (rappel, getters, `setReliefActif`). C'est ce qui le rend réutilisable sur
 * n'importe quelle carte. Il est construit UNE fois : une valeur capturée au constructeur serait
 * périmée, d'où des getters lus au clic.
 *
 * Classes écrites en entier : Tailwind 4 lit ce fichier (`@source` de `globals.css`) et ne
 * reconnaît pas une classe composée à l'exécution.
 */
export interface OptionsControleOrientation {
  /**
   * Appelé après le lancement de la caméra vers `pitch: 0`. Côté `Map.tsx`, il décoche le relief
   * 3D quand le relief actif incline (D4) et vide l'emprunt du relief (D5, règle A).
   */
  onRemiseAPlat: () => void
  /** Lu au clic : `jumpTo` sous `prefers-reduced-motion`, sinon `easeTo` (D6). */
  mouvementReduit: () => boolean
  /**
   * Lu au clic sur le nord : le pitch vers lequel une animation est en vol, `null` sinon. Un
   * nouvel `easeTo` arrête l'animation en cours ; sans reprendre sa cible, le relief resterait
   * figé à mi-course (D6).
   */
  pitchCible: () => number | null
}

const LIBELLE_NORD = 'Orienter la carte vers le nord'
const LIBELLE_PLAT = 'Remettre la carte à plat'
const LIBELLE_PLAT_RELIEF = 'Remettre la carte à plat (désactive le relief 3D)'
const DUREE_MS = 400

const CLASSES_CONTENEUR = 'maplibregl-ctrl flex flex-col items-end gap-2'
const CLASSES_GROUPE = 'group/orientation relative flex items-center'
const CLASSES_BOUTON =
  'flex h-11 w-11 items-center justify-center rounded-xl bg-white text-(--color-primary-ink) shadow-md ring-1 ring-black/10 transition-opacity duration-150 hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) starting:opacity-0 cursor-pointer'
const CLASSES_INFOBULLE =
  'pointer-events-none absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-(--color-accent) px-3 py-1.5 text-xs text-(--color-on-accent) shadow-lg opacity-0 transition-opacity duration-150 group-hover/orientation:opacity-100 group-focus-within/orientation:opacity-100'

/** Aiguille avec son « N » : c'est l'ensemble qui pivote, le « N » marque le nord réel. */
const SVG_AIGUILLE = `<svg data-aiguille viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false" class="transition-none">
  <text x="12" y="7" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor">N</text>
  <path d="M12 8.5 L15.5 16.5 L12 14.8 L8.5 16.5 Z" fill="currentColor"/>
  <path d="M12 23 L15.5 16.5 L12 18.2 L8.5 16.5 Z" fill="none" stroke="currentColor" stroke-width="1"/>
</svg>`

export class ControleOrientation implements IControl {
  private readonly options: OptionsControleOrientation
  private map: CarteMapLibre | null = null
  private conteneur: HTMLElement | null = null
  private groupeNord: HTMLElement | null = null
  private groupePlat: HTMLElement | null = null
  private boutonNord: HTMLButtonElement | null = null
  private boutonPlat: HTMLButtonElement | null = null
  private aiguille: SVGElement | null = null
  private infobullePlat: HTMLElement | null = null
  private annonce: HTMLElement | null = null
  private tournee = false
  private inclinee = false
  private reliefActif = false

  constructor(options: OptionsControleOrientation) {
    this.options = options
  }

  onAdd(map: CarteMapLibre): HTMLElement {
    this.map = map
    const conteneur = document.createElement('div')
    conteneur.className = CLASSES_CONTENEUR

    const nord = this.creerBouton('nord', LIBELLE_NORD)
    nord.bouton.innerHTML = SVG_AIGUILLE
    this.aiguille = nord.bouton.querySelector('svg')
    nord.bouton.addEventListener('click', this.onClicNord)

    const plat = this.creerBouton('plat', LIBELLE_PLAT)
    const texte = document.createElement('span')
    texte.className = 'text-sm font-bold leading-none'
    texte.setAttribute('aria-hidden', 'true')
    texte.textContent = '2D'
    plat.bouton.appendChild(texte)
    plat.bouton.addEventListener('click', this.onClicPlat)

    const annonce = document.createElement('span')
    annonce.className = 'sr-only'
    annonce.setAttribute('aria-live', 'polite')

    conteneur.append(nord.groupe, plat.groupe, annonce)
    this.conteneur = conteneur
    this.groupeNord = nord.groupe
    this.boutonNord = nord.bouton
    this.groupePlat = plat.groupe
    this.boutonPlat = plat.bouton
    this.infobullePlat = plat.infobulle
    this.annonce = annonce

    // Semis (D3) : une carte ouverte déjà inclinée (relief par défaut du tenant) montre son
    // bouton dès la première image, sans attendre d'événement.
    this.afficherNord(false)
    this.afficherPlat(false)
    this.appliquer(true)

    map.on('rotate', this.onRotate)
    map.on('pitch', this.onPitch)
    map.on('moveend', this.onMoveEnd)
    return conteneur
  }

  onRemove(): void {
    const map = this.map
    if (map) {
      map.off('rotate', this.onRotate)
      map.off('pitch', this.onPitch)
      map.off('moveend', this.onMoveEnd)
    }
    this.conteneur?.remove()
    this.map = null
  }

  /** Poussé par la carte hôte : un relief qui incline est-il actif ? Change le libellé (D4). */
  setReliefActif(actif: boolean): void {
    this.reliefActif = actif
    const libelle = actif ? LIBELLE_PLAT_RELIEF : LIBELLE_PLAT
    this.boutonPlat?.setAttribute('aria-label', libelle)
    if (this.infobullePlat) this.infobullePlat.textContent = libelle
  }

  private creerBouton(cle: 'nord' | 'plat', libelle: string) {
    const groupe = document.createElement('div')
    groupe.className = CLASSES_GROUPE
    const bouton = document.createElement('button')
    bouton.type = 'button'
    bouton.className = CLASSES_BOUTON
    bouton.dataset.controle = cle
    bouton.setAttribute('aria-label', libelle)
    // ⚠️ Pas d'attribut `title` : double annonce, et une bulle hors charte.
    const infobulle = document.createElement('span')
    infobulle.className = CLASSES_INFOBULLE
    infobulle.dataset.infobulle = ''
    infobulle.setAttribute('aria-hidden', 'true')
    infobulle.textContent = libelle
    groupe.append(infobulle, bouton)
    return { groupe, bouton, infobulle }
  }

  private readonly onRotate = () => this.appliquer(false)
  private readonly onPitch = () => this.appliquer(false)
  private readonly onMoveEnd = () => this.appliquer(true)

  private appliquer(finDeGeste: boolean) {
    const map = this.map
    if (!map) return
    const bearing = map.getBearing()
    if (this.aiguille) this.aiguille.style.transform = `rotate(${-bearing}deg)`

    const tournee = prochainEtat(this.tournee, estTournee(bearing), finDeGeste)
    const inclinee = prochainEtat(this.inclinee, estInclinee(map.getPitch()), finDeGeste)
    const focusPerdu =
      (this.tournee && !tournee && document.activeElement === this.boutonNord) ||
      (this.inclinee && !inclinee && document.activeElement === this.boutonPlat)

    if (tournee !== this.tournee) { this.tournee = tournee; this.afficherNord(tournee) }
    if (inclinee !== this.inclinee) { this.inclinee = inclinee; this.afficherPlat(inclinee) }

    // D8 : un bouton qui disparaît sous le focus le rend au bouton restant, sinon au canvas
    // (MapLibre le rend focusable). Jamais à `body`.
    if (focusPerdu) {
      const restant = this.tournee ? this.boutonNord : this.inclinee ? this.boutonPlat : null
      if (restant) restant.focus()
      else map.getCanvas().focus()
    }
  }

  private afficherNord(visible: boolean) {
    if (this.groupeNord) this.groupeNord.hidden = !visible
    if (this.boutonNord) this.boutonNord.hidden = !visible
  }

  private afficherPlat(visible: boolean) {
    if (this.groupePlat) this.groupePlat.hidden = !visible
    if (this.boutonPlat) this.boutonPlat.hidden = !visible
  }

  private manoeuvrer(camera: { bearing?: number; pitch?: number }) {
    const map = this.map
    if (!map) return
    if (this.options.mouvementReduit()) map.jumpTo(camera)
    else map.easeTo({ ...camera, duration: DUREE_MS })
  }

  private annoncer(message: string) {
    if (!this.annonce) return
    // Vider d'abord : un même message répété ne serait pas relu.
    this.annonce.textContent = ''
    this.annonce.textContent = message
  }

  private readonly onClicNord = () => {
    // Lue AVANT la manœuvre : le nouvel `easeTo` arrête l'animation en cours, et son `moveend`
    // vide la cible côté carte hôte.
    const cible = this.options.pitchCible()
    this.manoeuvrer(cible !== null ? { bearing: 0, pitch: cible } : { bearing: 0 })
    this.annoncer('Carte orientée au nord')
  }

  private readonly onClicPlat = () => {
    const reliefDesactive = this.reliefActif
    this.manoeuvrer({ pitch: 0 })
    this.options.onRemiseAPlat()
    this.annoncer(reliefDesactive ? 'Carte remise à plat, relief 3D désactivé' : 'Carte remise à plat')
  }
}
