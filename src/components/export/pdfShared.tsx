// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { View, Text, StyleSheet, type ViewProps } from '@react-pdf/renderer'
import { PDF_THEME } from './PDFTheme'
import { MENTION_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'

export const PAGE_PADDING_DEFAULT = 24

/**
 * Corps du crédit de carte imprimé sous l'image (story `backlog-carte-credits-3`, AC3) : 6 pt,
 * le plus petit corps déjà imprimé dans ces documents (en-têtes de tableau de la fiche terrain).
 * C'est la taille usuelle d'un crédit cartographique, lisible à l'œil sur A5 comme sur A3 ; en
 * dessous, l'obligation de mention « lisible » n'est plus tenue. Gris 700 sur fond blanc ou
 * verre : contraste 10:1.
 */
export const TAILLE_CREDIT_CARTE_PT = 6

export const sharedPdfStyles = StyleSheet.create({
  pageBase: {
    fontFamily: PDF_THEME.FONT_FAMILY,
  },
  bgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  footerFixed: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  creditCarte: {
    fontSize: TAILLE_CREDIT_CARTE_PT,
    lineHeight: 1.3,
    color: PDF_THEME.GRAY_700,
    marginTop: 2,
  },
  glassCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
})

type PageContentStyle = { padding: number; paddingBottom: number; flex?: number }

export function makePageContentStyle(
  paddingBottom: number,
  extras?: { padding?: number; flex?: number },
): PageContentStyle {
  return {
    padding: extras?.padding ?? PAGE_PADDING_DEFAULT,
    paddingBottom,
    ...(extras?.flex !== undefined ? { flex: extras.flex } : {}),
  }
}

type ViewStyleProp = ViewProps['style']

export interface PDFGlassCardProps {
  children: React.ReactNode
  style?: ViewStyleProp
  wrap?: boolean
}

export function PDFGlassCard({ children, style, wrap }: PDFGlassCardProps) {
  const composed = style
    ? [sharedPdfStyles.glassCard, ...(Array.isArray(style) ? style : [style])]
    : sharedPdfStyles.glassCard
  return (
    <View style={composed} wrap={wrap}>
      {children}
    </View>
  )
}

/**
 * La ligne de crédit sous une image de carte (story `backlog-carte-credits-3`, AC3). Le texte vient
 * TOUJOURS de `formaterCreditExport` (`src/lib/carte/creditsCarte.ts`), jamais d'une chaîne écrite
 * dans un document. Vide ou absent : rien n'est rendu.
 */
/**
 * La mention de la diffusion sous un document (story `backlog-sensibilite-7`, AC4/AC8) : le texte
 * de l'écran, au caractère près (`MENTION_DIFFUSION`). Rien si le territoire ne porte aucune
 * observation non précise.
 */
export function MentionDiffusionPDF({ visible, align = 'left' }: { visible?: boolean; align?: 'left' | 'right' }) {
  if (!visible) return null
  return <Text style={[sharedPdfStyles.creditCarte, { textAlign: align }]}>{MENTION_DIFFUSION}</Text>
}

export function CreditCartePDF({ texte, align = 'left' }: { texte?: string; align?: 'left' | 'right' }) {
  const ligne = texte?.trim()
  if (!ligne) return null
  return <Text style={[sharedPdfStyles.creditCarte, { textAlign: align }]}>{ligne}</Text>
}
