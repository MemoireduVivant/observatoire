// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useCallback, useRef } from 'react'
import type { ShareOptionId } from '@/lib/shareConfig'
import type { ShareLinkOptions } from '@/components/share/shareWorld'
import { computeHash } from '@/utils/shareExportHelpers'
import BetaBadge from '@/components/ui/BetaBadge'
import { generateAPA, generateBibTeX } from '@/lib/export/citation'
import { track } from '@/lib/analytics/track'
import type { ShareClickTarget } from '@/lib/analytics/shareTargets'

/**
 * Étage 2 — « Options avancées » (story 14-3, commit 3).
 *
 * Migré de `LienTab.tsx:397-492`. Trois résorptions par rapport à l'original :
 *
 * 1. CITATION — occurrence UNIQUE (D8). Les deux implémentations citaient des URL DIFFÉRENTES :
 *    `PartageRapideTab` citait `syntheseUrl` (`action=synthese`), `LienTab` citait `enrichedUrl`.
 *    « Un objet, un endroit, un moment » ⇒ la citation cite LE LIEN QU'ON PARTAGE (`enrichedUrl`).
 *    C'est ce qui sert l'invariant AC6 Lot 1 (convention scientifique du 2026-05-01 : la
 *    citation inclut les filtres actifs quand `shareMode='filtered'`) : `enrichedUrl` les porte
 *    déjà, donc une citation générée en mode filtré les contient.
 *    ⚠️ MAIS l'invariant n'est PAS tenu « par construction » : `citeText` est un INSTANTANÉ, pris
 *    au moment du toggle, jamais recalculé ensuite. Activer la citation puis basculer le segmented
 *    laisse une citation qui pointe l'autre périmètre. Et ce n'est pas réparable en régénérant sur
 *    `enrichedUrl` : `cite` est LUI-MÊME sérialisé dans le lien par le générateur d'URL ⇒ la
 *    citation citerait l'URL qui la contient, et l'effet boucherait à l'infini. Le vrai correctif
 *    est de citer une URL dérivée SANS `cite` — changement de contrat, hors 14-3. Comportement
 *    hérité de `LienTab` à l'identique, consigné dans `deferred-work.md`.
 *    §4ter : APA MONTRÉE en toutes lettres, BibTeX au toggle (« montre ce qu'on lit »).
 *
 * 2. `computeHash` — le helper partagé (`shareExportHelpers.ts:59-65`), plus la copie privée
 *    qu'en tenait `LienTab.tsx:70-76`.
 *
 * 3. MODE PRÉSENTATION — le toggle `shareOptions.viewPresent` est le foyer UNIQUE (D11). La carte
 *    « Présenter » et le `mode:'present'` du helper d'URL sont morts avec leurs composants.
 *
 * TUÉS ICI (D7/AC10) : dropdown « Action directe » (`:494-507`) et « Email de contact »
 * (`:509-530`). Seule l'ÉCRITURE disparaît : `ShareLinkOptions.action`/`.from` existent toujours
 * et `TerritoirePageClient.tsx:140`/`:152` les LIT toujours — aucun lien déjà diffusé ne casse.
 * ⚠️ 14-12 : la carte « Fiche officielle » (Étage 3) qui produisait `action:'synthese'` est
 * retirée. Le parseur `?action=synthese|pdf|donnees` reste vivant (sert encore pdf/donnees), mais
 * plus aucun bouton ne fabrique de lien `synthese`.
 */

export interface OptionsAvanceesProps {
  nomZone: string
  /** Le lien courant — c'est LUI que la citation cite (D8). */
  enrichedUrl: string
  shareOptions: ShareLinkOptions
  onShareOptionsChange: (opts: ShareLinkOptions) => void
  citationAuthor?: string
  /** D14 — `presenter` gouverne le toggle « Mode présentation », seul survivant du mode. */
  // Story 14-5 — RÉSOLU depuis la présence (`gateOptions` énumère l'univers des ids, donc
  // chaque clé existe). ⚠️ Le typer sur les 5 clés legacy « marcherait » — TS tolère les
  // propriétés excédentaires hors littéral — mais serait FAUX en silence : `composition`
  // y serait invisible.
  partageOptions: Record<ShareOptionId, boolean>
}

/**
 * Story backlog-cliquables-2 : un vrai interrupteur (`ToggleSwitch.tsx`). L'ancien `<label onClick>`
 * sans input n'était ni focalisable ni annoncé. La main vient de la règle de base `[role=switch]`.
 */
function Toggle({ checked, label, onToggle }: { checked: boolean; label: React.ReactNode; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex items-center gap-2 text-left rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
    >
      <span aria-hidden="true" className={`relative block w-9 h-5 rounded-full transition-colors shrink-0 ${checked ? 'bg-(--color-primary)' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0'}`} />
      </span>
      <span className="text-xs text-gray-600 flex items-center gap-1.5">{label}</span>
    </button>
  )
}

/** `expiresMs` → valeur d'un `<input type="date">` (aaaa-mm-jj), en heure LOCALE. */
function toDateInputValue(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function OptionsAvancees({
  nomZone,
  enrichedUrl,
  shareOptions,
  onShareOptionsChange,
  citationAuthor,
  partageOptions,
}: OptionsAvanceesProps) {
  // ⚠️ Tous les états ci-dessous sont INITIALISÉS DEPUIS `shareOptions` — cet étage vit dans un
  // `Disclosure` qui le DÉMONTE au repli, alors que `shareOptions` (le lien) survit chez le tronc.
  // Un `useState('')` nu rendait donc, après un simple repli/dépli : un toggle Citation sur OFF
  // pendant que le lien portait toujours `?cite=`, et un champ Expiration vide pendant que le lien
  // expirait toujours — sans aucun moyen de le constater ni de le retirer.
  const [showCitation, setShowCitation] = useState(!!shareOptions.cite)
  const [citeFormat, setCiteFormat] = useState<'apa' | 'bibtex'>(
    () => (shareOptions.cite?.trimStart().startsWith('@') ? 'bibtex' : 'apa')
  )
  const [citeText, setCiteText] = useState(shareOptions.cite ?? '')
  const [pinInput, setPinInput] = useState('')
  const [pinHashing, setPinHashing] = useState(false)
  const [expiryDate, setExpiryDate] = useState(
    () => (shareOptions.expiresMs ? toDateInputValue(shareOptions.expiresMs) : '')
  )

  // `onShareOptionsChange` est un setter SIMPLE (pas d'updater fonctionnel) : tout handler async
  // qui spread une closure de `shareOptions` écrase les options changées entre-temps. On lit donc
  // toujours la valeur courante via cette ref.
  const shareOptionsRef = useRef(shareOptions)
  shareOptionsRef.current = shareOptions

  const buildCitation = useCallback(
    (format: 'apa' | 'bibtex') =>
      format === 'apa'
        ? generateAPA(nomZone, enrichedUrl, citationAuthor)
        : generateBibTeX(nomZone, enrichedUrl, citationAuthor),
    [nomZone, enrichedUrl, citationAuthor]
  )

  const handleToggleCitation = useCallback(() => {
    const next = !showCitation
    setShowCitation(next)
    if (!next) {
      setCiteText('')
      onShareOptionsChange({ ...shareOptions, cite: undefined })
    } else {
      const generated = buildCitation(citeFormat)
      setCiteText(generated)
      onShareOptionsChange({ ...shareOptions, cite: generated || undefined })
    }
  }, [showCitation, citeFormat, buildCitation, shareOptions, onShareOptionsChange])

  const handleToggleCiteFormat = useCallback(() => {
    const next = citeFormat === 'apa' ? 'bibtex' : 'apa'
    setCiteFormat(next)
    const generated = buildCitation(next)
    setCiteText(generated)
    onShareOptionsChange({ ...shareOptions, cite: generated || undefined })
  }, [citeFormat, buildCitation, shareOptions, onShareOptionsChange])

  const handleCiteChange = useCallback((val: string) => {
    setCiteText(val)
    onShareOptionsChange({ ...shareOptions, cite: val || undefined })
  }, [shareOptions, onShareOptionsChange])

  // `computeHash` est réellement async (`crypto.subtle.digest`). Sans jeton de séquence, effacer un
  // chiffre pendant le calcul laissait la promesse en vol RÉ-APPLIQUER le PIN après coup : le champ
  // affichait 3 chiffres, le label « ✓ PIN activé », et on diffusait un lien verrouillé par un code
  // qu'on croyait avoir annulé. La ref d'options règle le second effet du même bug : le spread
  // périmé écrasait toute option (« Vue figée »…) touchée pendant l'attente.
  const pinSeqRef = useRef(0)

  const handlePinChange = useCallback(async (val: string) => {
    setPinInput(val)
    const seq = ++pinSeqRef.current
    if (val.length === 4 && /^\d{4}$/.test(val)) {
      setPinHashing(true)
      try {
        const hash = await computeHash(val)
        if (seq !== pinSeqRef.current) return // une frappe plus récente a tranché — on se retire
        onShareOptionsChange({ ...shareOptionsRef.current, pinHash: hash })
      } catch {
        // ignore
      } finally {
        if (seq === pinSeqRef.current) setPinHashing(false)
      }
    } else {
      onShareOptionsChange({ ...shareOptionsRef.current, pinHash: undefined })
    }
  }, [onShareOptionsChange])

  const handleExpiryChange = useCallback((val: string) => {
    setExpiryDate(val)
    const ts = val ? new Date(`${val}T23:59:59`).getTime() : NaN
    // Toute branche pose une valeur : une date invalide (`NaN`) laissait auparavant l'expiration
    // PRÉCÉDENTE en place sans qu'aucun avertissement ne puisse le dire (`NaN <= Date.now()` est
    // `false`) — le lien expirait selon une date que l'UI n'affichait plus.
    onShareOptionsChange({
      ...shareOptionsRef.current,
      expiresMs: !isNaN(ts) && ts > Date.now() ? ts : undefined,
    })
  }, [onShareOptionsChange])

  return (
    <div className="flex flex-col gap-4">
      {/* Citation académique — occurrence UNIQUE (D8), APA montrée, BibTeX au toggle (§4ter) */}
      <div className="flex flex-col gap-1.5">
        <Toggle checked={showCitation} label="Citation académique" onToggle={handleToggleCitation} />
        {showCitation && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-400">Format {citeFormat === 'apa' ? 'APA' : 'BibTeX'}</span>
              <button
                type="button"
                onClick={handleToggleCiteFormat}
                className="text-xs px-2 py-0.5 rounded border border-gray-200 bg-white/70 hover:bg-gray-100 transition-colors text-gray-500"
              >
                {citeFormat === 'apa' ? 'APA → BibTeX' : 'BibTeX → APA'}
              </button>
            </div>
            <textarea
              value={citeText}
              onChange={(e) => handleCiteChange(e.target.value)}
              placeholder="Texte de citation (optionnel)…"
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary) resize-none font-mono"
            />
          </>
        )}
      </div>

      {/* Mode présentation — FOYER UNIQUE (D11), gouverné par `presenter` (D14) : cette clé pilotait
          la carte « Présenter » que D11 a tuée. Sans cette réaffectation, le toggle
          `/admin/partage` « Présenter » ne piloterait plus rien (option morte dans une UI vivante)
          et ce toggle-ci serait ingouvernable.

          14-4 (AC9) : `partageOptions` arrive DÉJÀ gaté beta depuis l'adaptateur de surface
          (`gateOptions`) — ce `partageOptions.presenter` vaut donc `presenter && beta.presentation`.
          Rien à gater ici : le gate a un point de branchement unique, en amont (D3).

          D9 (« l'URL de présentation n'est jamais affichée en brut ») est satisfait PAR
          CONSTRUCTION, et c'est pourquoi on n'ajoute rien ici : activer ce toggle n'ouvre aucune
          surface d'URL propre — il pose `?view=present` sur le lien UNIQUE de l'Étage 0, déjà rendu
          via `TruncatedUrl` + « Copier » depuis 14-3. Un second bloc « Lien de votre vue
          personnalisée » donnerait deux endroits au même objet — ce que le §4ter interdit
          frontalement (« un objet, un endroit, un moment »). */}
      {partageOptions.presenter && (
        <Toggle
          checked={!!shareOptions.viewPresent}
          label={<>Mode présentation <BetaBadge /></>}
          onToggle={() => {
            // Analytics (story analytics-2, AC3) — à l'ACTIVATION seulement. Compter les deux
            // sens ferait d'un tâtonnement (on active, on regarde, on désactive) deux partages.
            if (!shareOptions.viewPresent) {
              track('share_click', { target: 'presenter' satisfies ShareClickTarget })
            }
            onShareOptionsChange({ ...shareOptions, viewPresent: !shareOptions.viewPresent || undefined })
          }}
        />
      )}

      {/* Vue figée */}
      <Toggle
        checked={!!shareOptions.lock}
        label="Vue figée (filtres désactivés)"
        onToggle={() => onShareOptionsChange({ ...shareOptions, lock: !shareOptions.lock || undefined })}
      />

      {/* Expiration */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-600">Expiration du lien</label>
        <input
          type="date"
          value={expiryDate}
          onChange={(e) => handleExpiryChange(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs focus:outline-hidden focus:border-(--color-primary)"
        />
        {expiryDate && new Date(`${expiryDate}T23:59:59`).getTime() <= Date.now() && (
          <p className="text-xs text-amber-600">Date dans le passé — expiration désactivée.</p>
        )}
        {expiryDate && (
          <button
            type="button"
            onClick={() => handleExpiryChange('')}
            className="text-xs text-gray-400 hover:text-gray-600 text-left"
          >
            Supprimer l&apos;expiration
          </button>
        )}
      </div>

      {/* Protection PIN */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-600">
          Code PIN (4 chiffres){' '}
          {shareOptions.pinHash && <span className="text-(--color-primary-ink-site) font-semibold">✓ PIN activé</span>}
        </label>
        <input
          type="password"
          maxLength={4}
          pattern="[0-9]{4}"
          placeholder="PIN à 4 chiffres (optionnel)"
          value={pinInput}
          onChange={(e) => handlePinChange(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary)"
        />
        {pinHashing && <span className="text-xs text-gray-400">Calcul du hash…</span>}
      </div>
    </div>
  )
}
