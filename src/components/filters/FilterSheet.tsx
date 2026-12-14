// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * FEUILLE DE FILTRES PLEIN ÉCRAN (story 28-3.3, D5) — la vue que les gabarits `petit` et
 * `moyen` reçoivent à la place de la carte de filtres repliée.
 *
 * ⚠️ **Le patron copié est `EspecesPageClient.tsx:927-974`, JAMAIS `HomePageClient.tsx:286`.**
 * Le second est le tiroir que le cadrage désignait ; il n'a ni `FocusLock`, ni handler Escape,
 * ni `role="dialog"`, ni `aria-modal` — le copier livrerait, dans une story dont l'objet est
 * l'utilisabilité, une modale qui piège le lecteur d'écran hors du panneau et ne se ferme pas
 * au clavier. Le premier porte le contrat complet, et son propre commentaire le dit
 * (`:927` : « Miroir du `mobile-menu-panel` de HomePageClient, mais a11y complète »).
 *
 * ⚠️ **`createPortal` vers `document.body` — et la décision D5 de la story disait l'inverse.**
 * D5 refusait le portail au motif que « `fixed inset-0` suffit », en s'appuyant sur les deux
 * panneaux plein écran existants (`EspecesPageClient.tsx:938`, `HomePageClient.tsx:287`). C'est
 * vrai POUR EUX, et faux ici : ces deux-là sont rendus directement dans le layout de page,
 * tandis que la barre de filtres de la FICHE vit à l'intérieur du cadre `FicheZoneFiltres`,
 * c'est-à-dire d'une `.modern-card`.
 *
 * Mesuré en navigateur le 2026-09-05, à 390 px, sur `/taxon/famille/186214` :
 * `.modern-card` porte `backdrop-filter: blur(12px)` **et** `position: relative; z-index: 1`.
 * Or `backdrop-filter` fait de l'élément le **containing block des descendants
 * `position: fixed`** — le panneau y était donc à la fois RÉTRÉCI (342 × 844 au lieu de
 * 390 × 844) et PLAFONNÉ sous le `z-index: 1` de la card, si bien que le chipset
 * « Statistiques » et le bloc « Position taxonomique » de la page se peignaient PAR-DESSUS.
 * Un `z-index` plus grand n'y change rien : le contexte d'empilement est déjà clos.
 *
 * ⛔ Ce n'est pas un troisième patron de modale : c'est le MÊME markup, déplacé d'un cran pour
 * échapper à un contexte d'empilement que le composant ne choisit pas et ne peut pas voir. Le
 * défaut était invisible côté territoire (la barre y rend un simple `div`, sans card) — c'est
 * le gate visuel d'AC17 qui l'a trouvé, pas un test.
 *
 * ⛔ **Pas de clic-extérieur.** Le panneau est plein écran et opaque : il n'y a pas
 * d'extérieur. Ne SURTOUT pas recopier le handler `mousedown` de `FiltresOverlay.tsx:113` :
 * il n'aurait aucune cible ici et, mal écrit, fermerait le panneau au premier clic sur une
 * listbox portalisée (les onze contrôles territoire en portalisent une sur `document.body`,
 * `zIndex: 99999`).
 *
 * ⛔ **Pas de scroll-lock** (D7). Le dépôt n'en a aucun, et la page territoire n'est pas
 * `overflow-hidden`. Le corps porte `flex-1 min-h-0 overflow-y-auto` : c'est LUI qui défile.
 * Le défilement du document sous un panneau plein écran opaque n'est visible par personne, et
 * un `document.body.style.overflow = 'hidden'` oublié au démontage laisse une page morte.
 *
 * ⛔ **Pas de glisser-pour-fermer, pas de poignée.** Refusés par l'Epic : une poignée qui ne
 * glisse pas est un mensonge visuel. Trois sorties : la croix, Escape, le bouton du pied.
 *
 * ⚠️ **`FocusLock` × listbox portalisée — MESURÉ avant d'écrire ce fichier** (T0/D6, sonde
 * navigateur du 2026-09-05 sur `/especes`, le précédent en production) : à l'ouverture d'un
 * `CustomSelect`, `activeElement` reste le combobox ; au clic sur une option, la valeur est
 * cochée, le dialog reste ouvert, et le focus posé sur l'option — HORS du piège — n'est PAS
 * rapatrié. Aucune prop `whiteList` n'est donc nécessaire. (La navigation par flèches dans la
 * listbox ne fonctionne pas, mais c'est un défaut PRÉEXISTANT de `CustomSelect`, qui n'écoute
 * aucune touche : sans rapport avec le piège de focus.)
 *
 * Couche `src/components/filters/` : DUMB, ZÉRO import de store (`storeAgnostic.test.ts`) et
 * ZÉRO import de seuil de gabarit (D10) — la décision de monter la feuille appartient aux deux
 * barres. Un `useGabarit` ici ferait deux endroits qui décident de la même chose.
 *
 * ⚠️ **Une liste DANS une feuille** : depuis backlog-smartphone-4, un filtre d'une feuille plein
 * écran est une ligne qui ouvre un ÉCRAN DE CHOIX, écran suivant de la même feuille
 * (`LigneDeChoix`, `EcranDeChoix`, `FeuilleEcranSuivant`), jamais une liste qui flotte sous un
 * clavier. Contrat (un seul `FocusLock`, Escape qui dépile, focus rendu à la ligne, `focus()` du
 * champ dans le geste, 16 px) : `docs/accessibility.md` § 3, « Écran de choix dans une feuille ».
 * Depuis backlog-smartphone-5, cette feuille pose `FeuilleEcranSuivant` autour de tout son
 * contenu : ses menus (`CustomSelect`, `MonthSelect`, `SpeciesAutocomplete`,
 * `RechercheTaxonUnifiee`, `TerritoireTypeahead`) y deviennent des lignes, et leurs écrans de
 * choix couvrent la feuille DANS ce `FocusLock`. Escape dépile d'abord (écran ouvert ⇒ Retour,
 * sinon ⇒ fermer) ; le pied publie son nombre pour le pied des écrans multiples (D6).
 */

import React, { useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { SlidersHorizontal, type LucideIcon } from 'lucide-react'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import { FeuilleEcranSuivant, type InscrireRetour } from './FeuilleEcranSuivant'

export interface FilterSheetProps {
  /** Id du dialog — cible de l'`aria-controls` du déclencheur. */
  id: string
  onClose: () => void
  /** Nom accessible du dialog (`aria-label`). */
  ariaLabel?: string
  /** Titre visible de l'en-tête. */
  title?: string
  /** Le pied, fourni par l'appelant (`FilterSheetFooter`). Voir le ⛔ de `FilterSheetFooter`. */
  footer?: React.ReactNode
  /**
   * Icône de l'en-tête. Défaut `SlidersHorizontal` (les filtres).
   *
   * ⚠️ Les trois props qui suivent ont été ouvertes par la story 28-3.4, pour que le chipset
   * « Statistiques » monte CETTE feuille au lieu d'en écrire une troisième. C'est le choix (a)
   * de sa décision D1 : le contrat de modale du dépôt — portail, `FocusLock`, `aria-modal`,
   * Escape, `100dvh`, `overscroll-contain`, et la raison mesurée de chaque refus — est écrit
   * ICI et nulle part ailleurs. Une copie « propre à côté » serait la troisième, c'est-à-dire
   * la divergence programmée que `improve-once-benefit-both` interdit.
   *
   * ⚠️ Le nom du dossier (`filters/`) devient localement trompeur : la feuille n'est plus
   * réservée aux filtres. Une ligne de docstring plutôt qu'un renommage — trois stories
   * touchent ce dossier ce mois-ci, et un renommage les ferait toutes diverger.
   */
  icone?: LucideIcon
  /** `data-testid` du dialogue. Défaut `filter-sheet` — ⛔ inchangé pour les call-sites de 28-3.3. */
  testId?: string
  /** Nom accessible du bouton de fermeture. Défaut « Fermer les filtres ». */
  closeLabel?: string
  children: React.ReactNode
}

export default function FilterSheet({
  id,
  onClose,
  ariaLabel = 'Filtres',
  title = 'Filtres',
  footer,
  icone: Icone = SlidersHorizontal,
  testId = 'filter-sheet',
  closeLabel = 'Fermer les filtres',
  children,
}: FilterSheetProps) {
  // L'écran de choix ouvert s'inscrit ici (backlog-smartphone-5, D6 de la story 4), sans
  // écouteur à lui. ⚠️ `inscrireRetour` est STABLE : l'écran se réinscrit, et rend le focus à sa
  // ligne, chaque fois qu'il change d'identité.
  const retourEcranRef = useRef<(() => void) | null>(null)
  const inscrireRetour = useCallback<InscrireRetour>((retour) => {
    retourEcranRef.current = retour
    return () => {
      if (retourEcranRef.current === retour) retourEcranRef.current = null
    }
  }, [])

  // UN SEUL gestionnaire d'Escape pour la feuille, qui DÉPILE d'abord : écran de choix ouvert ⇒
  // « ← Retour », sinon ⇒ fermer. ⛔ Aucun second écouteur sur `document`.
  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le retour d'Android ET Escape passent
  // par le watcher de la feuille (et par celui de l'écran ouvert, posé par `EcranSuivant`) ; cet
  // écouteur se tait, il ne reste qu'en repli (Safari).
  useFermetureFeuille(true, onClose)
  useEffect(() => {
    if (closeWatcherDisponible()) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (retourEcranRef.current) retourEcranRef.current()
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // ⚠️ Le composant n'est monté qu'après un clic (l'appelant fait `{open && <FilterSheet …/>}`),
  // donc `document` existe toujours. La garde ne sert qu'à ne jamais surprendre un rendu serveur.
  if (typeof document === 'undefined') return null

  return createPortal(
    <FocusLock returnFocus>
      <div
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        data-testid={testId}
        /* Ancre de focus initial (docs/accessibility.md §3) : le CONTENEUR, pas le premier
           tabbable — qui serait la croix, affichée cerclée comme si elle était déjà choisie. */
        tabIndex={-1}
        data-autofocus
        /* `h-[100dvh]` en plus d'`inset-0` : sur mobile, la barre d'URL rétractable fait varier
           la hauteur du viewport, et `dvh` est l'unité qui suit ce mouvement. ⛔ Jamais `vh`
           (deux cliquets récents mordent dessus ailleurs dans le dépôt, G4). */
        /* `border-0` (backlog-smartphone-5, mesuré) : la bordure de 1 px de `sidebar-overlay-solid`
           n'a pas de bord à marquer sur une feuille plein écran, et elle décalait d'1 px de
           chaque côté l'écran de choix qui la couvre en `absolute inset-0`. */
        className="fixed inset-0 z-50 flex h-[100dvh] flex-col sidebar-overlay-solid border-0 focus:outline-none"
      >
        {/* En-tête partagé de toute feuille plein écran (backlog-smartphone-2, P5-1) : cible
            tactile ≥ 44 px et réserve haute de zone sûre portées par `EnteteFeuille`. */}
        <FeuilleEcranSuivant inscrireRetour={inscrireRetour}>
        <EnteteFeuille
          titre={title}
          icone={Icone}
          etiquetteFermer={closeLabel}
          onFermer={onClose}
          testIdFermer="filter-sheet-close"
        />

        {/* C'est CE conteneur qui défile (D7) — jamais le document, jamais un scroll-lock.
            ⚠️ `overscroll-contain` est la CONTREPARTIE du refus du scroll-lock, pas une
            décoration : sans lui, iOS et Android CHAÎNENT le défilement au document dès que
            ce conteneur atteint sa butée. Le visiteur pousse la liste des groupes jusqu'en
            bas, poursuit son geste, et c'est la page derrière qui défile de plusieurs écrans
            — il rouvre sur des graphiques, très loin d'où il était, sans savoir pourquoi.
            D7 refusait `document.body.style.overflow` (un état global à défaire au démontage) ;
            ceci est une propriété locale au conteneur, sans effet de bord ni nettoyage. */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-2">{children}</div>

        {footer}
        </FeuilleEcranSuivant>
      </div>
    </FocusLock>,
    document.body,
  )
}
