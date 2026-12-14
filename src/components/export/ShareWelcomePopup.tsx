// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useEffect } from 'react'
import FocusLock from 'react-focus-lock'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TiptapLink from '@tiptap/extension-link'
import { X, BookOpen, Lock, Mail } from 'lucide-react'
import { loadShareImage, loadSiteInfo } from '@/lib/data/share'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'

interface ShareWelcomePopupProps {
  meta: object
  onClose: () => void
  cite?: string
  isLocked?: boolean
  senderEmail?: string
  territoireName?: string
}

// ⛔ `preview` (story BAS-1bis, AC7) — relevé en revue adverse : ce corps de mail embarque
// `window.location.href`, donc, sur l'instance de démonstration, la configuration COMPLÈTE du
// prospect partait chez un tiers dans un brouillon qu'il n'a pas relu. C'est très exactement la
// ligne « `mailto:` » que l'AC7 déclare fermée, et aucun test ne la regardait : le test AC7 ne
// prouvait que l'absence d'`import avecPreview` dans ce fichier.
const MAILTO_SECURITY_PARAMS = ['pin', 'expires', 'lock', 'meta', 'cite', 'from', 'action', 'present', 'preview']

// Validation stricte RFC-ish, bloque les caractères qui deviennent CR/LF/? après URL-decode
// (header injection via `%0A`/`%0D`/`%3F` dans le paramètre `from` base64url).
const STRICT_EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

function buildMailtoHref(senderEmail: string, territoireName: string | undefined, currentUrl: string, productName: string): string | null {
  if (!STRICT_EMAIL_RE.test(senderEmail)) return null
  const dd = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date())
  // P3: strip security/session params before exposing URL in email body
  let cleanUrl = currentUrl
  try {
    const urlObj = new URL(currentUrl)
    MAILTO_SECURITY_PARAMS.forEach(p => urlObj.searchParams.delete(p))
    cleanUrl = urlObj.toString()
  } catch {
    // currentUrl non parseable (ex: about:blank en test) — conserver tel quel
  }
  const subject = encodeURIComponent(
    `J'ai bien reçu votre partage ${productName}${territoireName ? ` — ${territoireName}` : ''}`
  )
  const body = encodeURIComponent(
    `Bonjour,\n\nJ'ai bien consulté votre partage ${productName}.\n\nLien consulté : ${cleanUrl}\n\nDate : ${dd}`
  )
  return `mailto:${senderEmail}?subject=${subject}&body=${body}`
}

export default function ShareWelcomePopup({ meta, onClose, cite, isLocked, senderEmail, territoireName }: ShareWelcomePopupProps) {
  const [citeCopied, setCiteCopied] = useState(false)
  const [citeCopyError, setCiteCopyError] = useState(false)

  // Nom de produit du tenant (sujet/corps du mail de confirmation) — résolu depuis
  // admin_config via /api/site-info, fallback neutre générique (story prep-postepic10-6).
  const [productName, setProductName] = useState<string>(GENERIC_PRODUCT_NAME)
  useEffect(() => {
    let cancelled = false
    loadSiteInfo()
      .then((data) => {
        const t = data?.siteTitle?.trim()
        if (!cancelled && t) setProductName(t)
      })
      .catch(() => { /* best-effort : conserve le fallback générique */ })
    return () => { cancelled = true }
  }, [])

  // M6: calculer le mailto href après hydratation pour éviter le mismatch SSR/CSR
  // (render serveur → body vide, render client → URL courante).
  const [mailtoHref, setMailtoHref] = useState<string | null>(null)
  useEffect(() => {
    if (senderEmail) {
      setMailtoHref(buildMailtoHref(senderEmail, territoireName, window.location.href, productName))
    } else {
      setMailtoHref(null)
    }
  }, [senderEmail, territoireName, productName])

  const metaRecord = meta as Record<string, unknown>

  // Chargement de l'image depuis l'API par UUID (_imgId stocké dans le meta)
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const rawImgId = typeof metaRecord._imgId === 'string' ? metaRecord._imgId : undefined
  const imgId = rawImgId && UUID_RE.test(rawImgId) ? rawImgId : undefined
  const [imageFromMeta, setImageFromMeta] = useState<string | undefined>(undefined)
  const ALLOWED_IMAGE_PREFIXES = ['data:image/jpeg;base64,', 'data:image/png;base64,', 'data:image/webp;base64,']
  useEffect(() => {
    if (!imgId) return
    loadShareImage(imgId)
      .then((body) => {
        const d = body?.data
        if (d && ALLOWED_IMAGE_PREFIXES.some(p => d.startsWith(p))) setImageFromMeta(d)
      })
      .catch(() => { /* best-effort : popup s'affiche sans image — non-bloquant */ })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgId])

  const { _imgId: _omit, ...tiptapMeta } = metaRecord

  const editor = useEditor({
    editable: false,
    extensions: [
      StarterKit,
      // Whitelist protocoles : https?/mailto uniquement — bloque javascript: et tout autre MIME.
      // Regex ancrée : sans le groupe, `^mailto:` perd son ancre et `javascript:alert(1)//mailto:x` matche.
      TiptapLink.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        validate: (href) => /^(https?:|mailto:)/.test(href),
      }),
    ],
    content: tiptapMeta,
    immediatelyRender: false,
  })

  const handleCopyCite = () => {
    if (!cite) return
    navigator.clipboard.writeText(cite)
      .then(() => {
        setCiteCopied(true)
        setCiteCopyError(false)
        setTimeout(() => setCiteCopied(false), 2000)
      })
      .catch(() => {
        setCiteCopyError(true)
        setTimeout(() => setCiteCopyError(false), 3000)
      })
  }

  // Escape ferme la popup (contrat WCAG 2.1.2 — modale sortable au clavier)
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onClose])

  // `tabIndex={-1}` + `data-autofocus` ancrent le focus initial sur le DIALOGUE plutôt que sur
  // le premier tabbable venu — même contrat que `WelcomePopup`, et point d'entrée DÉTERMINISTE
  // quel que soit l'ordre des tabbables du corps (éditeur Tiptap, « Copier la citation », lien
  // de confirmation, « Fermer »). Raisonnement complet : docs/accessibility.md §3.
  return (
    <FocusLock returnFocus>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message d'accueil de partage"
      tabIndex={-1}
      data-autofocus
      // `focus:outline-none` est borné à CE conteneur, non interactif et `fixed inset-0`.
      // Le voile défile ; la carte se centre par ses marges automatiques, qui tombent à zéro
      // quand elle dépasse l'écran. Un centrage par le voile en rognerait le haut (l'image).
      className="fixed inset-0 z-50 flex overflow-y-auto overscroll-contain p-4 bg-white/20 backdrop-blur-md focus:outline-none"
    >
      <div className="sidebar-overlay-solid m-auto overflow-hidden rounded-2xl max-w-lg w-full shadow-2xl">
        {imageFromMeta && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageFromMeta} alt="" className="w-full aspect-video object-cover" />
        )}
        <div className="p-6">
          {isLocked && (
            // theme-color-exempt: encadré d'avertissement, palette produit
            <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-amber-700 text-xs font-medium">Vue figée — filtres désactivés</span>
            </div>
          )}

          <EditorContent
            editor={editor}
            className="text-gray-800 text-sm leading-relaxed [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-2 [&_p]:mb-2 [&_a]:text-blue-600 [&_strong]:font-bold [&_em]:italic"
          />

          {cite && (
            <div className="mt-4 border-t border-gray-200 pt-4">
              <div className="flex items-center gap-2 mb-2">
                <BookOpen className="w-4 h-4 text-gray-500" />
                <span className="text-gray-500 text-xs font-medium uppercase tracking-wide">Référence</span>
              </div>
              <blockquote className="text-gray-700 text-xs leading-relaxed bg-gray-100 rounded-lg px-3 py-2 font-mono whitespace-pre-wrap wrap-break-word max-h-40 overflow-y-auto">
                {cite}
              </blockquote>
              <button
                onClick={handleCopyCite}
                className="mt-2 flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800 transition-colors px-2 py-1 rounded hover:bg-gray-100"
              >
                {citeCopied ? 'Citation copiée !' : citeCopyError ? 'Échec — sélectionnez le texte manuellement' : 'Copier la citation'}
              </button>
            </div>
          )}

          {mailtoHref && (
            <div className="mt-4 border-t border-gray-200 pt-4">
              {/* <a href> évite window.location.href = mailto: (Safari iOS : écran vide si handler absent).
                  mailtoHref = null si senderEmail ne passe pas STRICT_EMAIL_RE (protection header injection). */}
              {/* preview-lien-exempt: `mailto:` — schéma refusé par `avecPreview` (D3), et le corps strippe déjà `preview` (`MAILTO_SECURITY_PARAMS`) */}
              <a
                href={mailtoHref}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-green-700/20 hover:bg-green-700/30 transition-colors text-green-800 text-sm border border-green-500/40 w-fit"
              >
                <Mail className="w-4 h-4" />
                Confirmer la réception
              </a>
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              onClick={onClose}
              // `focus-visible:` (et non `focus:`) : l'anneau ne paraît qu'au focus CLAVIER
              // (WCAG 2.4.7), thématisé sur l'accent plutôt que laissé à l'agent utilisateur.
              className="flex items-center gap-2 px-4 py-2 rounded-lg transition-opacity hover:opacity-80 text-(--color-on-accent) text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
              style={{ background: 'var(--color-accent)' }}
            >
              <X className="w-4 h-4" />
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
    </FocusLock>
  )
}
