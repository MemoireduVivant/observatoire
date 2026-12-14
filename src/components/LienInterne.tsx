// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **la porte unique des liens internes.**
 *
 * Même doctrine que BAS-1 (D1) et pour la même raison : dans ce dépôt, **l'oubli de câblage est
 * muet**. Un lien ajouté demain avec `<Link>` ne casse rien — la page s'affiche, le lien
 * fonctionne, les tests passent, le build passe. Il perd simplement le décor du visiteur au clic,
 * et le prospect conclut que le produit ne tient pas sa promesse. TypeScript ne peut rien voir :
 * `<Link>` et `<LienInterne>` ont la même forme. Le gardien est donc une **garde statique**
 * (`src/lib/__tests__/previewLiensCablage.test.ts`), pas le compilateur.
 *
 * ⚠️ **`href` est restreint à `string`** (là où `next/link` accepte aussi un `UrlObject`) : les 12
 * sites du produit passent tous une chaîne, le helper travaille sur une chaîne, et la restriction
 * rend l'oubli d'un cas impossible plutôt que silencieux.
 *
 * ⛔ **Ce composant n'est PAS le point d'injection du preview dans `ficheRoutes.ts`.** Le geste
 * qui « éviterait de toucher 12 fichiers » — décorer la fabrique de chemins — mettrait le
 * paramètre dans `ficheCanonicalPath`, c'est-à-dire dans les liens de partage et les QR codes
 * (D6). Le preview s'applique **au call-site de rendu**, après la fabrique.
 */
import Link from 'next/link'
import type { ComponentProps } from 'react'
import { usePreviewHref } from '@/components/PreviewProvider'

export type LienInterneProps = Omit<ComponentProps<typeof Link>, 'href'> & { href: string }

export default function LienInterne({ href, prefetch, ...rest }: LienInterneProps) {
  const decore = usePreviewHref()
  const hrefDecore = decore(href)
  // ⚠️ **La coupure suit la DÉCORATION, pas la présence d'un preview** (corrigé en revue
  // adverse). `usePreviewParam() !== null` dit « il y a un preview dans la requête » ; il ne dit
  // pas « ce lien-ci en porte un ». Or `avecPreview` refuse six familles d'href (`/admin*`,
  // absolu, schéma, fragment pur, doublon, vide) : leur préchargement ne déclenche AUCUNE
  // lecture de configuration hors cache — le middleware efface d'ailleurs le header sur la
  // branche admin. Les punir malgré tout, c'est appliquer une pénalité de performance à des
  // liens auxquels le raisonnement de perf ci-dessous ne s'applique pas.
  // Sans preview (100 % des visiteurs de tous les tenants, et toute instance sans le flag),
  // `decore` est l'identité et `prefetch` sort tel quel : le href est **byte-identique** et ce
  // composant est un alias de `next/link`. C'est le seul contrat qui garantisse zéro régression
  // (AC9).
  //
  // ⛔ **Sous preview, le préchargement est COUPÉ, et c'est mesuré** (D10, T8). `<Link>`
  // préfetche par défaut ce qui entre dans le viewport, et chaque URL préchargée déclenche un
  // rendu serveur complet — dont `getAdminConfigForRequest()` lit la base **hors cache** sur le
  // chemin preview (BAS-0, décision 2 : « une requête base par navigation »), sur un pool à
  // `max: 5`. Mesure du 2026-09-03 (build de production, base réelle par tunnel, page chaude) :
  // un rendu passe de **72 ms à 370 ms** (×5,2) ; et sous une rafale de **20** préchargements,
  // la page que le visiteur attend vraiment passe de **0,78 s à 6,54 s** (×8,3). Une seule
  // page dense (`/especes`, les tableaux d'espèces) rend des dizaines de ces liens.
  //
  // ⛔ **JAMAIS inconditionnel** : couper le prefetch pour tout le monde dégraderait la
  // navigation de 100 % des visiteurs de tous les tenants pour le confort d'un visiteur de
  // démonstration. La décision vit ICI, en un seul endroit — c'est tout l'intérêt de la porte.
  //
  // ⚠️ La coupure l'emporte sur un `prefetch` demandé explicitement par l'appelant (`AxeSwitch`
  // en pose un) : sous preview, son intention « précharge ce lien » est exactement ce qui noie
  // le pool. Hors preview, elle est respectée à la lettre.
  return <Link href={hrefDecore} prefetch={hrefDecore !== href ? false : prefetch} {...rest} />
}
