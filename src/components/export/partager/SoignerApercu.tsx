// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useCallback, useEffect, useRef } from 'react'
import { Bold, Italic, Heading2, Heading3, Link, ImageDown, X } from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TiptapLink from '@tiptap/extension-link'
import { uploadShareImage } from '@/lib/data/share'
// Geste canvas PARTAGÉ (story `backlog-images-admin-config`, D3/AC3). Il est NÉ ici :
// `compressShareImage` a été extrait vers `@/lib/imageCompression` pour que les deux écrans
// admin (`/admin/editorial`, `/admin/identite`) le consomment au lieu d'en faire une copie.
// `CIBLE_PARTAGE` reproduit sa cible d'origine au bit près (960 px, JPEG 0,82).
import { CIBLE_PARTAGE, compresserImage } from '@/lib/imageCompression'

/**
 * Étage 1 — « Soigner l'aperçu » (story 14-3, commit 3).
 *
 * Image d'en-tête + éditeur Tiptap, MIGRÉS VERBATIM de `LienTab.tsx:238-392`. L'éditeur n'est pas
 * réécrit : il est déplacé. Seul son emplacement change (un tiroir replié au lieu d'un onglet), et
 * une phrase d'aide fausse disparaît (voir plus bas).
 *
 * `isLinkReady` (D4) : la SEULE attente async de tout l'onglet est `imageUploading` — un état de
 * CE formulaire, pas de l'adaptateur (`serializeLink` est pur et synchrone). Il est donc remonté
 * au parent (lifting state) plutôt que mis dans le `ShareWorld` : l'y mettre forcerait un
 * adaptateur qui ne monte pas ce formulaire à connaître son upload, et produirait un world qui
 * change d'identité à chaque frappe.
 */

const MAX_SHARE_IMAGE_FILE_MB = 5
const MAX_SHARE_IMAGE_FILE_BYTES = MAX_SHARE_IMAGE_FILE_MB * 1024 * 1024


export interface SoignerApercuProps {
  tiptapCharCount: number
  /**
   * Le contenu Tiptap courant possédé par le TRONC (`{...json, _imgId}`). Cet étage vit dans un
   * `Disclosure` qui DÉMONTE son contenu au repli : sans cette prop, tout l'état de l'aperçu était
   * perdu à chaque repli alors que le lien, lui, le gardait.
   */
  initialContent: object | null
  onContentChange: (content: object, charCount: number) => void
  /** D4/AC5 — remonte `!imageUploading` : le parent gate le bouton Copier de l'Étage 0. */
  onLinkReadyChange: (ready: boolean) => void
}

/** Sépare le document Tiptap de l'UUID d'image que le tronc a mergé dedans. */
function splitContent(content: object | null): { doc: object | null; imgId: string | null } {
  if (!content) return { doc: null, imgId: null }
  const { _imgId, ...doc } = content as Record<string, unknown>
  return {
    doc: Object.keys(doc).length > 0 ? (doc as object) : null,
    imgId: typeof _imgId === 'string' ? _imgId : null,
  }
}

export default function SoignerApercu({ tiptapCharCount, initialContent, onContentChange, onLinkReadyChange }: SoignerApercuProps) {
  // Restauré depuis le tronc au (re)montage — cf. `initialContent`. `imageDataUrl` est l'aperçu
  // LOCAL (jamais dans le lien) : il ne survit pas au repli, mais `imageId` si — d'où l'état
  // « image active sans vignette » rendu explicitement plus bas, au lieu d'un faux « pas d'image »
  // qui invitait à en réuploader une.
  const initial = useRef(splitContent(initialContent)).current
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)
  const [imageId, setImageId] = useState<string | null>(initial.imgId)
  const [imageUploading, setImageUploading] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [linkInputUrl, setLinkInputUrl] = useState('')
  const [showLinkInput, setShowLinkInput] = useState(false)

  // Ref pour capturer l'UUID courant dans le closure onUpdate de Tiptap
  const imageIdRef = useRef<string | null>(null)
  imageIdRef.current = imageId

  // Ref stable pour éviter de mettre onContentChange dans les deps de useEffect
  const onContentChangeRef = useRef(onContentChange)
  onContentChangeRef.current = onContentChange

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), TiptapLink.configure({ openOnClick: false })],
    content: initial.doc ?? '',
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      const json = editor.getJSON()
      const merged = imageIdRef.current ? { ...json, _imgId: imageIdRef.current } : json
      onContentChangeRef.current(merged, editor.getText().length)
    },
  })

  // Propage le changement d'UUID à onContentChange sans nécessiter une frappe dans l'éditeur
  useEffect(() => {
    if (!editor) return
    const json = editor.getJSON()
    const merged = imageId ? { ...json, _imgId: imageId } : json
    onContentChangeRef.current(merged, editor.getText().length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageId])

  // D4/AC5 — lifting state. « Résolu » couvre le SUCCÈS comme l'ÉCHEC : `handleImageFile` remet
  // `imageUploading` à false dans son `finally`, donc un upload raté réactive bien le bouton
  // (sinon un échec réseau condamnerait la copie du lien).
  const onLinkReadyChangeRef = useRef(onLinkReadyChange)
  onLinkReadyChangeRef.current = onLinkReadyChange
  useEffect(() => {
    onLinkReadyChangeRef.current(!imageUploading)
    // ⚠️ Le cleanup de DÉMONTAGE est obligatoire, il n'est pas décoratif : ce tiroir est démonté
    // dès qu'on le replie. Replier pendant un upload laissait `isLinkReady=false` chez le parent
    // POUR TOUJOURS — bouton Copier désactivé + spinner perpétuel, c'est-à-dire le CTA unique du
    // parcours 90 % mort, sans upload visible pour l'expliquer. On rend la main au démontage :
    // l'upload en vol ne bloque plus que tant qu'on le regarde.
    return () => onLinkReadyChangeRef.current(true)
  }, [imageUploading])

  const handleInsertLink = useCallback(() => {
    if (!editor || !linkInputUrl) return
    try {
      const parsed = new URL(linkInputUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return
    } catch {
      return
    }
    editor.chain().focus().setLink({ href: linkInputUrl }).run()
    setLinkInputUrl('')
    setShowLinkInput(false)
  }, [editor, linkInputUrl])

  const handleImageFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImageError(null)
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_SHARE_IMAGE_FILE_BYTES) {
      setImageError(`Fichier trop volumineux — maximum ${MAX_SHARE_IMAGE_FILE_MB} Mo`)
      e.target.value = ''
      return
    }
    try {
      const compressed = await compresserImage(file, CIBLE_PARTAGE)
      setImageDataUrl(compressed)
      setImageUploading(true)
      try {
        const { id } = await uploadShareImage(compressed)
        setImageId(id)
      } catch (err) {
        setImageError(err instanceof Error ? err.message : 'Erreur lors de l\'envoi de l\'image')
        setImageDataUrl(null)
      }
    } catch {
      setImageError('Erreur lors du traitement de l\'image')
      setImageDataUrl(null)
    } finally {
      setImageUploading(false)
    }
    e.target.value = ''
  }, [])

  const isOverLimit = tiptapCharCount > 500

  return (
    <div className="flex flex-col gap-4">
      {/* Image d'en-tête */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-medium text-gray-600 flex items-center gap-1.5">
          <ImageDown className="w-3.5 h-3.5" />
          Image d&apos;en-tête (optionnel — format 16:9 recommandé)
        </label>
        {imageDataUrl ? (
          <div className="relative w-full">
            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-gray-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageDataUrl} alt="Aperçu image lien enrichi" className="w-full h-full object-cover" />
              {imageUploading && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-6 w-6 border-2 border-white border-t-transparent" />
                </div>
              )}
              <button
                type="button"
                onClick={() => { setImageDataUrl(null); setImageId(null); setImageError(null) }}
                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors"
                title="Supprimer l'image"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        ) : imageId ? (
          /* Image déjà uploadée mais vignette perdue (tiroir replié puis rouvert) : l'image EST
             dans le lien. Le dire, plutôt que réafficher le sélecteur de fichier — qui laissait
             croire qu'il n'y avait pas d'image et invitait à en réuploader une. */
          <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-gray-200 bg-white/70">
            <span className="text-xs text-gray-500">Image d&rsquo;en-tête active (incluse dans le lien).</span>
            <button
              type="button"
              onClick={() => { setImageDataUrl(null); setImageId(null); setImageError(null) }}
              className="text-xs text-gray-400 hover:text-red-500 transition-colors"
            >
              Supprimer
            </button>
          </div>
        ) : (
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="block text-xs text-gray-500 file:mr-3 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-medium file:cursor-pointer file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200"
            onChange={handleImageFile}
          />
        )}
        {imageError && <p className="text-xs text-red-500">{imageError}</p>}
        {/* D5/AC6 — l'aide d'origine (`LienTab.tsx:307`) affirmait « le QR code sera indisponible
            si l'image est présente ». C'est FAUX depuis l'origine : l'image est uploadée et seul
            son UUID (36 caractères) entre dans `?meta=` — elle n'a jamais été en base64 dans
            l'URL. Le vrai critère du QR est la LONGUEUR du lien, gardée à l'Étage 0. Énoncé
            remplacé par ce qui est exact et vérifiable. */}
        <p className="text-xs text-gray-400">
          S&apos;affiche en haut du popup (comme la popup d&apos;accueil). Compressée automatiquement —
          fichier de {MAX_SHARE_IMAGE_FILE_MB} Mo maximum.
        </p>
      </div>

      {/* Barre d'outils Tiptap */}
      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={`p-1.5 rounded text-xs transition-colors ${editor?.isActive('bold') ? 'bg-white/80 text-(--color-primary-ink-site)' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Gras"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={`p-1.5 rounded text-xs transition-colors ${editor?.isActive('italic') ? 'bg-white/80 text-(--color-primary-ink-site)' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Italique"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`p-1.5 rounded text-xs transition-colors ${editor?.isActive('heading', { level: 2 }) ? 'bg-white/80 text-(--color-primary-ink-site)' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Titre H2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          className={`p-1.5 rounded text-xs transition-colors ${editor?.isActive('heading', { level: 3 }) ? 'bg-white/80 text-(--color-primary-ink-site)' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Titre H3"
        >
          <Heading3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowLinkInput((v) => !v)}
          className={`p-1.5 rounded text-xs transition-colors ${showLinkInput ? 'bg-white/80 text-(--color-primary-ink-site)' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Insérer un lien"
        >
          <Link className="w-4 h-4" />
        </button>
      </div>

      {/* Champ inline pour insérer un lien (remplace window.prompt) */}
      {showLinkInput && (
        <div className="flex items-center gap-2">
          <input
            type="url"
            placeholder="https://..."
            value={linkInputUrl}
            onChange={(e) => setLinkInputUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleInsertLink() }}
            className="flex-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary)"
          />
          <button
            type="button"
            onClick={handleInsertLink}
            disabled={!linkInputUrl}
            className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Insérer
          </button>
          <button
            type="button"
            onClick={() => { setShowLinkInput(false); setLinkInputUrl('') }}
            className="px-2 py-1.5 rounded-lg text-gray-400 hover:text-gray-600 text-xs transition-colors"
          >
            Annuler
          </button>
        </div>
      )}

      {/* Éditeur Tiptap */}
      <div className="border border-gray-200 rounded-xl bg-white/70 min-h-[120px] px-3 py-2 text-sm text-gray-800 focus-within:border-(--color-primary) [&_.ProseMirror]:outline-hidden [&_.ProseMirror]:min-h-[80px] [&_.ProseMirror_h2]:text-base [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h3]:text-sm [&_.ProseMirror_h3]:font-semibold [&_.ProseMirror_p]:my-1 [&_.ProseMirror_a]:text-blue-600">
        <EditorContent editor={editor} />
      </div>

      {/* Compteur de caractères */}
      <span className={`text-xs ${isOverLimit ? 'text-red-400' : 'text-gray-400'}`}>
        {tiptapCharCount} / 500 caractères
      </span>
    </div>
  )
}
