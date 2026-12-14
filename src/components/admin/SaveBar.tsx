// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **La barre d'enregistrement** de l'admin (story backlog-admin-10, AC6, AC8 ; décisions S3-D1 et
 * S3-D5) : « N modifications non enregistrées · Annuler · Prévisualiser · Enregistrer », collée en
 * bas de la zone de contenu, absente tant que rien n'est modifié.
 *
 * ⚠️ **Fixe, pas `sticky`** (mesuré à la revue visuelle) : quand elle a été écrite, c'était la
 * FENÊTRE qui défilait, pas la colonne `overflow-y-auto` qui entoure `<main>` ; une barre `sticky` s'y
 * rapportait à un conteneur immobile et restait en fin de contenu, hors de l'écran. Depuis la story
 * backlog-admin-25, la colonne défile pour de bon (layout en `h-screen`) ; la barre reste fixe, rien
 * ne l'oblige à changer. Elle commence après le menu (`left-64`, la largeur `w-64` d'`AdminSidebar`),
 * et un espace de même hauteur est réservé en fin de page pour que la barre ne masque jamais le
 * dernier réglage.
 *
 * Elle lit le brouillon de la page (`useAdminDraft`) et n'écrit rien elle-même : « Enregistrer »
 * appelle `draft.enregistrer()`, qui passe par `useAdminConfig.saveMany`. Elle porte aussi le
 * toast de l'enregistrement, qui doit rester visible quand la barre disparaît sur un succès.
 *
 * Couleurs de l'ACCENT du tenant (décision du 2026-10-20, qui renverse la story
 * backlog-admin-11 pour l'état des contrôles ; les textes de la barre restent en couleurs produit),
 * alignées sur `BoutonEnregistrer` du kit :
 *   · « Enregistrer » est un aplat de l'accent BRUT, texte `--color-on-accent` (automatique, ou
 *     réglé par l'admin, story 29). Survol par une ombre, jamais `hover:opacity-*` : le fond composé
 *     ferait baisser le contraste du texte (garde `themeEncreCablage.test.ts`, AC7) ;
 *   · les boutons secondaires lisent l'ENCRE d'accent (`--color-accent-ink`) en bordure, texte et
 *     contour de focus, sur un fond BLANC, et leur survol est une ombre, comme « Enregistrer ».
 *     ⚠️ L'encre est calée sur 4,5:1 tout juste contre `#f7f7f6` : posée sur un fond teinté (un
 *     voile d'accent au survol), le texte tombait à 4,1-4,4:1, et sans `color-mix` à l'accent
 *     opaque (1,04:1). Aucun fond teinté sous un texte à l'encre ;
 *   · le filet de la barre est l'encre d'accent à 25 % (`border-(--color-accent-ink)/25`), dont le
 *     repli de Tailwind est l'encre pleine, jamais l'accent brut.
 * Un accent pâle ne rend donc pas les contours ni le texte des boutons secondaires illisibles sur
 * leur fond blanc (l'encre fonce) ; le texte « on » de l'aplat passe au foncé en automatique, mais
 * peut tomber sous 4,5:1 sur un accent de luminance moyenne (limite de la story 29).
 *
 * Story backlog-admin-14b (AC9b) : sur un conflit de version (409), la barre reste et tient le
 * message du brouillon (`draft.conflit`), qui nomme les réglages modifiés ailleurs et demande de
 * recharger. Rien n'est désactivé : réessayer reste un geste de l'admin, jamais un renvoi
 * automatique. Le toast du même conflit n'est pas affiché par-dessus.
 *
 * « Prévisualiser » n'existe que si le transport du preview est actif (`previewDisponible`, valeur
 * SERVEUR `isSandboxAdminEnabled()`) : sur une instance normale, `?preview=` n'a aucun effet
 * (Q10-1, réponse (a)). Le lien est fabriqué par la porte `useAdminConfig`, jamais ici.
 */
import { useId } from 'react'
import { AdminToast } from '@/components/admin/AdminToast'
import { libelleModifications } from '@/lib/adminDraft'
import type { AdminDraft } from '@/hooks/useAdminDraft'

export interface SaveBarProps {
  draft: AdminDraft
  /** Le transport `?preview=` est actif sur cette instance (bac à sable) : valeur serveur. */
  previewDisponible: boolean
  /**
   * Story backlog-admin-13c : une saisie de l'écran est invalide et n'est pas entrée au brouillon
   * (le nombre d'années d'un raccourci de la page Espèces). La raison, affichée dans la barre,
   * désactive « Enregistrer » et « Prévisualiser » : sans elle, la barre enregistrerait la
   * dernière valeur valide pendant que l'écran montre la saisie refusée. « Annuler » reste.
   */
  bloque?: string | null
  /**
   * Story `backlog-sommaire-14a` (AC13) : « Prévisualiser » est indisponible pour cette raison,
   * affichée dans la barre ; « Enregistrer » et « Annuler » restent. L'aperçu mentirait : le geste
   * « Retirer les réglages inconnus » ne voyage pas dans le lien, et une ligne `layout_config` qui
   * porte un monde illisible en sortirait entière.
   */
  previewIndisponible?: string | null
  /**
   * Story `backlog-sommaire-14b` (AC13) : ce que l'écran annonce après un geste (déplacement, apparition
   * d'un avertissement). L'écran n'a pas de région `aria-live` à lui : il n'y en a qu'une, celle-ci.
   * Rendue dans son propre nœud, à côté du compte, pour qu'un lecteur d'écran ne relise que ce qui change.
   */
  annonce?: string | null
}

/** Bouton secondaire de la barre (« Annuler », « Prévisualiser ») : l'encre d'accent du tenant. */
const BOUTON_SECONDAIRE =
  'rounded-lg border border-(--color-accent-ink) bg-white px-4 py-2 text-sm font-medium text-(--color-accent-ink) transition-shadow enabled:hover:shadow-md disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent-ink)'

export function SaveBar({ draft, previewDisponible, bloque = null, previewIndisponible = null, annonce = null }: SaveBarProps) {
  const { nbModifications: n, enCours, toast, conflit } = draft
  const libelle = n > 0 ? libelleModifications(n) : ''
  const conflitAffiche = n > 0 ? conflit : null
  const idBlocage = useId()
  const idApercu = useId()
  const raisonApercu = previewDisponible ? previewIndisponible : null

  return (
    <>
      {/* Région d'annonce TOUJOURS montée : une région insérée avec son texte n'est pas annoncée
          de façon fiable. La phrase visible de la barre, elle, est masquée aux aides techniques
          pour ne pas être lue deux fois. */}
      <p role="status" aria-live="polite" className="sr-only">
        {annonce && <span>{annonce}</span>}
        {annonce && ' '}
        {annonce ? <span>{conflitAffiche ?? libelle}</span> : conflitAffiche ?? libelle}
      </p>

      {n > 0 && (
        <>
          <div aria-hidden="true" className="h-20" />
          <div
            role="region"
            aria-label="Modifications non enregistrées"
            data-testid="save-bar"
            className="fixed bottom-0 left-64 right-0 z-40 border-t border-(--color-accent-ink)/25 bg-white/95 px-6 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur"
          >
            <div className="flex max-w-5xl flex-wrap items-center justify-between gap-3">
              <p aria-hidden="true" className="text-sm font-medium text-[#1f2a14]">
                {libelle}
              </p>
              {conflitAffiche && (
                <p aria-hidden="true" className="basis-full text-sm text-(--admin-danger)">
                  {conflitAffiche}
                </p>
              )}
              {bloque && (
                <p id={idBlocage} className="text-sm text-(--admin-danger)">
                  {bloque}
                </p>
              )}
              {raisonApercu && !bloque && (
                <p id={idApercu} className="text-sm text-[#1f2a14]">
                  {raisonApercu}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={draft.annuler} disabled={enCours} className={BOUTON_SECONDAIRE}>
                  Annuler
                </button>
                {previewDisponible && (
                  <button
                    type="button"
                    onClick={() => void draft.previsualiser()}
                    disabled={enCours || Boolean(bloque) || Boolean(raisonApercu)}
                    aria-describedby={bloque ? idBlocage : raisonApercu ? idApercu : undefined}
                    className={BOUTON_SECONDAIRE}
                  >
                    Prévisualiser
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void draft.enregistrer()}
                  disabled={enCours || Boolean(bloque)}
                  aria-describedby={bloque ? idBlocage : undefined}
                  className="rounded-lg bg-(--color-accent) px-5 py-2 text-sm font-medium text-(--color-on-accent) transition-shadow enabled:hover:shadow-md disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent-ink)"
                >
                  {enCours ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      <AdminToast
        message={toast.message}
        visible={toast.visible && !(conflitAffiche !== null && toast.message === conflitAffiche)}
        isError={toast.isError}
        auDessusDeLaBarre={n > 0}
      />
    </>
  )
}
