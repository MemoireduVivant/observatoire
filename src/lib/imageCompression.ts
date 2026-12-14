// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Compression d'images téléversées — POINT UNIQUE (story `backlog-images-admin-config`, D3/AC3).
 *
 * Le geste canvas (lire le fichier, le redessiner borné, le ré-encoder) vivait en UN
 * exemplaire, dans `SoignerApercu.tsx`, et en ZÉRO exemplaire dans les deux écrans admin
 * qui acceptent une image : `/admin/editorial` et `/admin/identite` contrôlaient la taille
 * du FICHIER (2 Mo) puis lisaient le fichier BRUT en base64, gonflé de ×1,33 par l'encodage.
 *
 * Mesuré le 2026-09-12 sur `bas-biodivhdf` : `GET /api/admin/config/` rendait 934 464 octets,
 * dont 98,5 % étaient un JPEG de 336,6 Ko stocké deux fois. Le remède était déjà écrit et
 * éprouvé à trente lignes de là ; il n'était simplement pas branché.
 *
 * ⛔ **Une troisième copie du geste canvas dans un écran est le début de la divergence** : le
 * jour où l'on ajuste la qualité, deux surfaces sur trois bougeraient. Tout call-site passe
 * par ce module.
 *
 * ⚠️ **Module CLIENT** : `document`/`window.Image`/`FileReader` ne sont touchés qu'à
 * l'APPEL, jamais à l'import — le module reste donc importable depuis un test jsdom et
 * depuis un module serveur qui n'appellerait que les fonctions pures.
 *
 * ⚠️ **La compression côté client est un confort, PAS une garantie.** Elle est contournable
 * par `psql`, par un seed, ou par un écran futur qui oublierait de l'appeler. La garantie est
 * le plafond SERVEUR (`src/lib/adminImageBudget.ts`, D6), appliqué à l'écriture.
 */

export type FormatCompression = 'jpeg' | 'png'

/**
 * `'selon-mime'` = le format de SORTIE suit celui de l'ENTRÉE (D4) : un PNG reste un PNG
 * (transparence), un JPEG reste un JPEG, tout le reste part en JPEG. C'est le réglage du
 * LOGO : le convertir systématiquement en JPEG lui ferait perdre sa transparence, et
 * rastériserait un SVG.
 */
export type FormatCible = FormatCompression | 'selon-mime'

export interface CibleCompression {
  /** Largeur maximale, en pixels. Contrainte historique du geste de partage. */
  maxWidth: number
  /**
   * Hauteur maximale, optionnelle. Absente ⇒ la hauteur n'est pas bornée (comportement
   * historique du partage, où l'image est un bandeau). Présente pour le logo et le favicon,
   * dont le RENDU est contraint en hauteur : sans elle, un logo haut et étroit entre à sa
   * taille d'origine.
   */
  maxHeight?: number
  format: FormatCible
  /** Qualité JPEG (0..1). Ignorée pour le PNG, qui n'a pas de compression avec perte. */
  qualite?: number
}

/** Qualité JPEG historique du geste de partage — ne pas dériver sans mesure. */
export const QUALITE_JPEG_DEFAUT = 0.82

/** Bandeau de partage (`SoignerApercu`) — cible d'ORIGINE, conservée au bit près. */
export const CIBLE_PARTAGE: CibleCompression = { maxWidth: 960, format: 'jpeg' }

/** Image d'en-tête d'une pop'up éditoriale (16:9). Même cible que le partage (D3). */
export const CIBLE_POPUP: CibleCompression = { maxWidth: 960, format: 'jpeg' }

/**
 * Logo. ⛔ `selon-mime`, jamais un JPEG imposé (D4) : le logo mesuré sur l'instance est un
 * SVG de 2,0 Ko, et les logos d'observatoires sont très majoritairement des SVG ou des PNG
 * à fond transparent. Bornes calibrées sur le rendu réel : `LOGO_BASE_HEIGHTS.mobile` (64 px)
 * × `LOGO_SCALE_MAX` (3) = 192 px de hauteur affichée au maximum, soit 384 px à DPR 2.
 */
export const CIBLE_LOGO: CibleCompression = { maxWidth: 800, maxHeight: 400, format: 'selon-mime' }

/** Favicon — PNG obligatoire (transparence), 180 px couvre l'`apple-touch-icon`. */
export const CIBLE_FAVICON: CibleCompression = { maxWidth: 180, maxHeight: 180, format: 'png' }

/** Image Open Graph — 1200 px est la dimension canonique des aperçus sociaux. */
export const CIBLE_OG_IMAGE: CibleCompression = { maxWidth: 1200, format: 'jpeg' }

// ─── Fonctions PURES (testables sans canvas) ─────────────────────────────────

/**
 * Dimensions de sortie, ratio conservé.
 *
 * ⛔ Ne JAMAIS agrandir (`Math.min(..., 1)`) : gonfler une petite image lui ajoute du poids
 * sans un pixel d'information. ⚠️ Plancher à 1 px : une image de 1 px de haut réduite de
 * moitié tomberait à 0 et le canvas serait vide.
 */
export function calculerDimensions(
  width: number,
  height: number,
  cible: CibleCompression,
): { width: number; height: number } {
  const ratios = [cible.maxWidth / width, 1]
  if (cible.maxHeight !== undefined) ratios.push(cible.maxHeight / height)
  const ratio = Math.min(...ratios)
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

/**
 * Formats matriciels porteurs d'un canal ALPHA. En `'selon-mime'`, ils sortent en PNG.
 *
 * ⛔ **Se limiter au PNG aplatissait la transparence en NOIR, sans un mot.** Le canvas n'est
 * pas pré-rempli : un pixel `alpha 0` encodé en JPEG devient noir. Un logo `.webp` (ou
 * `.avif`, ou `.gif`) à fond transparent — choisi via « Tous les fichiers », l'attribut
 * `accept` n'étant qu'un filtre d'affichage — ressortait donc avec un bloc noir sur le site
 * public. C'est mot pour mot le défaut que `CIBLE_LOGO` déclare vouloir éviter, fermé pour le
 * seul PNG. Relevé en revue adverse le 2026-09-13.
 */
const MIMES_AVEC_ALPHA: ReadonlySet<string> = new Set([
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])

/** Extension de secours → type MIME, pour les fichiers dont le navigateur ne dit rien. */
const MIME_PAR_EXTENSION: ReadonlyArray<[RegExp, string]> = [
  [/\.svg$/i, 'image/svg+xml'],
  [/\.png$/i, 'image/png'],
  [/\.webp$/i, 'image/webp'],
  [/\.avif$/i, 'image/avif'],
  [/\.gif$/i, 'image/gif'],
  [/\.jpe?g$/i, 'image/jpeg'],
]

/**
 * Type MIME **exploitable** d'un fichier téléversé.
 *
 * ⛔ **`File.type` ne suffit pas, et c'est la source de deux défauts distincts.** Certains
 * navigateurs le laissent VIDE sur un glisser-déposer — `estSvg` le savait déjà et le
 * traitait, mais l'aiguillage de format, appelé sur le même `file.type` trois lignes plus
 * bas, l'ignorait et retombait sur JPEG : un PNG transparent glissé-déposé ressortait à fond
 * noir. Un seul point de normalisation, consommé par TOUTES les décisions de format, est ce
 * qui empêche les deux lectures de diverger.
 *
 * ⚠️ Les paramètres sont retirés (`image/svg+xml; charset=utf-8` ⇒ `image/svg+xml`) et la
 * casse normalisée : la spec impose le minuscule, tous les navigateurs ne l'appliquent pas.
 */
export function typeMimeEffectif(file: File): string {
  const brut = (file.type || '').split(';')[0].trim().toLowerCase()
  if (brut !== '') return brut
  const trouve = MIME_PAR_EXTENSION.find(([re]) => re.test(file.name))
  return trouve ? trouve[1] : ''
}

/** Format de sortie effectif — l'aiguillage MIME de D4 (AC5). */
export function formatEffectif(mimeType: string, format: FormatCible): FormatCompression {
  if (format !== 'selon-mime') return format
  return MIMES_AVEC_ALPHA.has(mimeType) ? 'png' : 'jpeg'
}

export function mimeCanvas(format: FormatCompression): string {
  return format === 'png' ? 'image/png' : 'image/jpeg'
}

/**
 * Un SVG ? Le type MIME d'abord, l'extension en repli : certains navigateurs laissent
 * `File.type` vide sur un glisser-déposer, et un SVG rastérisé par accident est
 * précisément ce que D4 interdit.
 */
export function estSvg(file: File): boolean {
  return typeMimeEffectif(file) === 'image/svg+xml'
}

// ─── Enveloppe canvas ────────────────────────────────────────────────────────

/**
 * Lit un fichier en data URL, sans toucher à sa charge. Voie des SVG (D4) et repli.
 *
 * ⛔ **L'en-tête est RÉÉCRIT quand le navigateur n'a pas su typer le fichier**, et sans cela
 * la branche « SVG jamais rastérisé » ne pouvait réussir dans AUCUN cas de glisser-déposer.
 * `FileReader.readAsDataURL` construit le préfixe depuis `File.type` : sur un type vide — le
 * cas même que `estSvg` prend soin de reconnaître à l'extension — il produit
 * `data:application/octet-stream;base64,…`. En cascade, cette valeur n'était plus vue comme
 * un SVG par `svgSafety` (donc **aucun scan de `<script>`**), plus vue comme une image par le
 * plafond serveur (donc **ni poids ni sûreté**), et finalement refusée par `IMAGE_VALUE_RE`
 * avec un « Format attendu : data:image/…;base64,… » qui ne nomme ni le fichier ni la cause —
 * après que l'aperçu a laissé croire au succès. Relevé en revue adverse le 2026-09-13.
 *
 * ⚠️ Seul l'**en-tête** est corrigé, jamais la charge : on ne réencode rien, on nomme
 * correctement ce que l'on vient de lire.
 */
export function lireFichierEnDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const result = e.target?.result
      if (typeof result !== 'string') {
        reject(new Error('Erreur de lecture'))
        return
      }
      const mime = typeMimeEffectif(file)
      const separateur = result.indexOf(',')
      if (mime !== '' && separateur !== -1 && !result.startsWith(`data:${mime};`)) {
        resolve(`data:${mime};base64,${result.slice(separateur + 1)}`)
        return
      }
      resolve(result)
    }
    reader.onerror = () => reject(new Error('Erreur de lecture'))
    reader.readAsDataURL(file)
  })
}

/**
 * Redimensionne et ré-encode via un canvas. MIGRÉ VERBATIM de `compressShareImage`
 * (`SoignerApercu.tsx`), seuls les bornes et le format devenant des paramètres.
 *
 * ⚠️ Le PNG ne reçoit AUCUN paramètre de qualité : `toDataURL('image/png', 0.82)` est
 * silencieusement ignoré par les navigateurs — le passer laisserait croire à une
 * compression qui n'a pas lieu.
 */
export function compresserImage(file: File, cible: CibleCompression): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new window.Image()
      img.onload = () => {
        const { width, height } = calculerDimensions(img.width, img.height, cible)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas indisponible'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const format = formatEffectif(typeMimeEffectif(file), cible.format)
        resolve(
          format === 'png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', cible.qualite ?? QUALITE_JPEG_DEFAUT),
        )
      }
      img.onerror = () => reject(new Error('Erreur de chargement'))
      img.src = e.target!.result as string
    }
    reader.onerror = () => reject(new Error('Erreur de lecture'))
    reader.readAsDataURL(file)
  })
}

/**
 * Point d'entrée des ÉCRANS ADMIN : aiguillage par type MIME (D4/AC5), puis compression.
 *
 * ⛔ **Un SVG n'est JAMAIS rastérisé**, y compris quand la cible impose le JPEG. Le passer
 * dans un canvas lui ferait perdre sa netteté à tous les zooms, sa transparence, et lui
 * ferait GAGNER du poids (un SVG de logo pèse quelques kilo-octets). La borne de sécurité
 * du SVG n'est donc pas la compression mais l'assainissement (`src/lib/svgSafety.ts`, D5).
 */
export function preparerImageAdmin(file: File, cible: CibleCompression): Promise<string> {
  if (estSvg(file)) return lireFichierEnDataUrl(file)
  return compresserImage(file, cible)
}
