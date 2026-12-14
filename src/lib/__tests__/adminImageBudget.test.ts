// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — plafond serveur des images `admin_config`
 * (story `backlog-images-admin-config`, T7/AC7/AC8 · D6).
 *
 * ⚠️ Sonde de mutation (T11-c) : transformer le refus en CLAMP (tronquer la valeur, ou
 * substituer une image compressée) doit faire rougir « ⛔ ni clamp ni troncature » ci-dessous.
 */
import { describe, it, expect } from 'vitest'
import {
  PLAFOND_CHAMP_IMAGE_CARACTERES,
  PLAFOND_IMAGES_CLE_CARACTERES,
  imagesEnLigne,
  verifierImagesEntrantes,
} from '../adminImageBudget'

/** Charge d'image en ligne de longueur totale ≈ `caracteres`. */
function image(caracteres: number, graine = 'A'): string {
  const prefixe = 'data:image/jpeg;base64,'
  return prefixe + graine.repeat(Math.max(1, caracteres - prefixe.length))
}

function svg(contenu: string): string {
  return 'data:image/svg+xml;base64,' + Buffer.from(contenu, 'utf8').toString('base64')
}

// ─── Marche générique ────────────────────────────────────────────────────────

describe('imagesEnLigne', () => {
  it('trouve une image imbriquée dans un tableau et nomme son chemin', () => {
    const data = { popups: [{ image: image(60) }, { content: 'x' }], welcome: 'y' }
    expect(imagesEnLigne(data, 'editorial').map((i) => i.chemin)).toEqual([
      'editorial.popups[0].image',
    ])
  })

  it('trouve un champ plat (`logo.data`)', () => {
    expect(imagesEnLigne({ data: image(50), alt: 'x' }, 'logo')[0].chemin).toBe('logo.data')
  })

  it('⚠️ ignore les URL http et les chemins relatifs (poids négligeable, hors sujet)', () => {
    const data = { a: 'https://exemple.fr/l.png', b: '/logo.svg', c: 'texte' }
    expect(imagesEnLigne(data, 'k')).toEqual([])
  })

  it('ne compte pas une data URL non-image (pas de faux positif)', () => {
    expect(imagesEnLigne({ x: 'data:text/csv;base64,QQ==' }, 'k')).toEqual([])
  })

  it('est GÉNÉRIQUE : un champ image inventé dans une clé inconnue est vu', () => {
    // Ce que ne ferait pas une garde qui énumère les champs connus — le défaut même de la story.
    expect(imagesEnLigne({ futur: { nouveau_champ: image(40) } }, 'k')[0].chemin).toBe(
      'k.futur.nouveau_champ',
    )
  })
})

// ─── Chemin nominal ──────────────────────────────────────────────────────────

describe('verifierImagesEntrantes — acceptations', () => {
  it('une charge SANS image passe (et ne demande aucune valeur stockée)', () => {
    expect(verifierImagesEntrantes('seo', { title: 'x' }, null)).toEqual({ ok: true })
  })

  it('une image sous le plafond passe', () => {
    expect(verifierImagesEntrantes('logo', { data: image(100_000) }, null).ok).toBe(true)
  })

  it('la sortie RÉELLE mesurée du compresseur passe largement', () => {
    // 162 523 car. = la photo de l'instance recompressée à 960 px / q 0,82 (mesure du 2026-09-13).
    expect(verifierImagesEntrantes('editorial', { popups: [{ image: image(162_523) }] }, null).ok).toBe(true)
  })

  it('DEUX images de popup (le pire cas réel de l’écran) passent', () => {
    const charge = { popups: [{ image: image(162_523) }, { image: image(162_523, 'B') }] }
    expect(verifierImagesEntrantes('editorial', charge, null).ok).toBe(true)
  })
})

// ─── AC7 — refus bruyant, qui nomme ──────────────────────────────────────────

describe('AC7 — refus bruyant par champ', () => {
  it('refuse au-dessus du plafond de champ, en NOMMANT le champ, son poids et le plafond', () => {
    const trop = image(PLAFOND_CHAMP_IMAGE_CARACTERES + 1)
    const v = verifierImagesEntrantes('logo', { data: trop }, null)
    expect(v.ok).toBe(false)
    const erreur = (v as { erreur: string }).erreur
    expect(erreur).toContain('logo.data')
    expect(erreur).toContain(String(trop.length))
    expect(erreur).toContain(String(PLAFOND_CHAMP_IMAGE_CARACTERES))
  })

  it('⛔ refuse la VALEUR FAUTIVE MESURÉE (459 619 car.) — sinon ce n’est pas un plafond', () => {
    // C'est le chiffre relevé le 2026-09-12 sur `bas-biodivhdf`. Un plafond qui la laisse
    // passer documente le défaut au lieu de le fermer.
    expect(verifierImagesEntrantes('editorial', { popups: [{ image: image(459_619) }] }, null).ok).toBe(false)
  })

  it('refuse la SOMME au-dessus du plafond de clé, même si chaque image passe seule', () => {
    const a = image(350_000, 'A')
    const b = image(350_000, 'B')
    expect(verifierImagesEntrantes('editorial', { popups: [{ image: a }] }, null).ok).toBe(true)
    const v = verifierImagesEntrantes('editorial', { popups: [{ image: a }, { image: b }] }, null)
    expect(v.ok).toBe(false)
    expect((v as { erreur: string }).erreur).toContain('editorial')
    expect((v as { erreur: string }).erreur).toContain(String(PLAFOND_IMAGES_CLE_CARACTERES))
  })

  it('⛔ refuse le TOTAL FAUTIF MESURÉ de la clé editorial (922 052 car.)', () => {
    const charge = { welcome_image: image(459_619, 'A'), popups: [{ image: image(459_619, 'A') }] }
    // (mêmes octets : une seule image entrante, mais 459 619 > plafond de champ ⇒ refus)
    expect(verifierImagesEntrantes('editorial', charge, null).ok).toBe(false)
  })

  it('⛔ ni clamp ni troncature : le verdict est un REFUS, il ne renvoie aucune valeur corrigée', () => {
    const v = verifierImagesEntrantes('logo', { data: image(999_999) }, null)
    expect(v.ok).toBe(false)
    // Aucun champ de substitution : rien à écrire à la place de ce que l'admin a envoyé.
    expect(Object.keys(v).sort()).toEqual(['erreur', 'ok'])
  })
})

// ─── AC8 — droit d'antériorité ───────────────────────────────────────────────

describe('AC8 — une valeur DÉJÀ EN BASE ne bloque pas l’écran', () => {
  const heritee = image(459_619, 'H')

  it('re-poster à l’identique une image héritée hors plafond est ACCEPTÉ', () => {
    // C'est exactement ce que fait `/admin/identite` quand on ne change que le texte alternatif.
    const stockee = { data: heritee, alt: 'ancien' }
    const v = verifierImagesEntrantes('logo', { data: heritee, alt: 'nouveau' }, stockee)
    expect(v.ok).toBe(true)
  })

  it('⛔ le mode de panne « plus aucun enregistrement ne passe » est explicitement testé', () => {
    // Sans droit d'antériorité, CE cas refuserait — et l'écran deviendrait insauvegardable
    // à vie sur l'instance mesurée, pour une valeur que l'admin n'a pas saisie.
    const stockee = { popups: [{ image: heritee, content: 'a' }] }
    const charge = { popups: [{ image: heritee, content: 'texte corrigé' }] }
    expect(verifierImagesEntrantes('editorial', charge, stockee).ok).toBe(true)
  })

  it('une image héritée ne consomme PAS le plafond des ENTRANTES', () => {
    const stockee = { popups: [{ image: heritee }] }
    const charge = { popups: [{ image: heritee }, { image: image(100_000, 'N') }] }
    // Règle 3 : seule la seconde est entrante (100 000 < 600 000) — l'héritée ne pèse pas.
    // Règle 4 : le total APRÈS écriture vaut 559 619 < 600 000 — la clé reste sous plafond.
    expect(verifierImagesEntrantes('editorial', charge, stockee).ok).toBe(true)
  })

  // ⛔ Les trois cas suivants ÉTAIENT ACCEPTÉS par la garde livrée, et le cas AC8 d'origine
  //    ne pouvait pas les voir : il n'essayait qu'une image héritée à occurrence UNIQUE.
  //    Relevés en revue adverse le 2026-09-13, reproduits avant correction.
  it('⛔ refuse de DUPLIQUER une image héritée — le droit d’antériorité se compte en occurrences', () => {
    // Le défaut mesuré : un `Set` de valeurs disait « ces octets sont hérités », donc les
    // recopier dans les 10 pop'ups du schéma était gratuit. La clé passait de 460 Ko à
    // 4,4 Mo avec l'accord explicite de la garde — 5× le total que la story existe pour
    // fermer.
    const stockee = { popups: [{ image: heritee }] }
    const charge = { popups: Array.from({ length: 10 }, () => ({ image: heritee })) }
    const v = verifierImagesEntrantes('editorial', charge, stockee)
    expect(v.ok).toBe(false)
  })

  it('⚠️ RÉORDONNER des pop\'ups héritées reste gratuit (le comptage n’indexe pas le chemin)', () => {
    // AC négatif du correctif ci-dessus : compter par CHEMIN ferait d'un simple
    // glisser-déposer de réordonnancement une écriture refusée.
    const a = image(300_000, 'A')
    const b = image(300_000, 'B')
    const stockee = { popups: [{ image: a }, { image: b }] }
    const charge = { popups: [{ image: b }, { image: a }] }
    expect(verifierImagesEntrantes('editorial', charge, stockee).ok).toBe(true)
  })

  it('⛔ refuse la CROISSANCE par écritures successives (plafond du total stocké)', () => {
    // Les règles 1 à 3 ne bornent qu'UNE écriture : en ajoutant une image sous le plafond
    // de champ à chaque enregistrement, les précédentes devenant héritées, la clé croissait
    // sans borne. C'est la règle 4 qui ferme ce chemin.
    const dejaDeux = { popups: [{ image: image(300_000, 'A') }, { image: image(300_000, 'B') }] }
    const troisieme = {
      popups: [...dejaDeux.popups, { image: image(300_000, 'C') }],
    }
    const v = verifierImagesEntrantes('editorial', troisieme, dejaDeux)
    expect(v.ok).toBe(false)
    // Le refus NOMME la clé et le poids atteint — sinon l'admin ne sait pas quoi alléger.
    if (!v.ok) expect(v.erreur).toMatch(/editorial.*900000|900000.*editorial/s)
  })

  it('⚠️ ALLÉGER une clé déjà hors plafond reste ACCEPTÉ (sinon la migration ne pourrait pas la réparer)', () => {
    // AC négatif de la règle 4 : elle ne refuse que ce qui AGGRAVE. Une instance non migrée
    // porte 922 052 caractères ; si le plafond y était absolu, l'écran serait fermé à vie —
    // « plus aucun enregistrement ne passe, pour une valeur que l'admin n'a pas saisie ».
    const stockee = { popups: [{ image: heritee }, { image: image(462_433, 'B') }] }
    const allege = { popups: [{ image: image(162_523, 'C') }] }
    expect(verifierImagesEntrantes('editorial', allege, stockee).ok).toBe(true)
  })

  it('⚠️ une image MODIFIÉE d’un caractère n’est PLUS héritée — elle est entrante', () => {
    // Sinon le droit d'antériorité deviendrait un contournement : il suffirait de repartir
    // de la valeur en base pour écrire n'importe quel poids.
    const stockee = { data: heritee }
    const v = verifierImagesEntrantes('logo', { data: heritee + 'X' }, stockee)
    expect(v.ok).toBe(false)
  })

  it('`valeurStockee` à `null` ⇒ aucun droit d’antériorité (premier passage sans requête)', () => {
    expect(verifierImagesEntrantes('logo', { data: heritee }, null).ok).toBe(false)
  })
})

// ─── AC6 côté serveur ────────────────────────────────────────────────────────

describe('AC6 — le SVG dangereux est refusé par la porte SERVEUR', () => {
  it('refuse un SVG entrant portant <script>, et nomme le champ', () => {
    const v = verifierImagesEntrantes('logo', { data: svg('<svg><script/></svg>') }, null)
    expect(v.ok).toBe(false)
    expect((v as { erreur: string }).erreur).toContain('logo.data')
    expect((v as { erreur: string }).erreur).toContain('<script>')
  })

  it('accepte un SVG propre', () => {
    const v = verifierImagesEntrantes('logo', { data: svg('<svg><rect/></svg>') }, null)
    expect(v.ok).toBe(true)
  })

  it('la sûreté SVG est testée AVANT le poids (le message doit dire la vraie cause)', () => {
    // Un SVG malveillant est léger ; un SVG malveillant ET lourd doit parler du script.
    const gros = '<svg><script/>' + 'x'.repeat(700_000) + '</svg>'
    const v = verifierImagesEntrantes('logo', { data: svg(gros) }, null)
    expect((v as { erreur: string }).erreur).toContain('<script>')
  })

  it('⚠️ un SVG douteux DÉJÀ EN BASE n’est pas refusé (même règle que le poids)', () => {
    // Décision assumée et documentée : le script est inerte dans `<img>`/`<link rel=icon>`,
    // les quatre surfaces de rendu du dépôt ; bloquer l'écran à vie serait un coût certain
    // pour un bénéfice nul. La migration les SIGNALE.
    const douteux = svg('<svg><script/></svg>')
    expect(verifierImagesEntrantes('logo', { data: douteux }, { data: douteux }).ok).toBe(true)
  })
})
