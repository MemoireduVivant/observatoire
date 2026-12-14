// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { QRCodeSVG } from 'qrcode.react'
import { QR_MAX_URL_LENGTH, QR_ERROR_LEVEL } from '../PartagerTab'

/**
 * Filet de CAPACITÉ du QR (revue 14-3) — délibérément dans SON PROPRE fichier.
 *
 * `PartagerTab.test.tsx` mocke `qrcode.react` (`QRCodeSVG: ({value}) => <div>{value}</div>`), ce
 * qui est légitime pour tester l'agencement — mais rend le stub INFINIMENT capable. Son test
 * « exactement au seuil (2800) le QR est encore rendu » certifiait donc la garde contre un composant
 * qui n'a pas de limite, alors que la vraie librairie lève un `RangeError: Data too long` au-delà
 * de sa capacité — PENDANT LE RENDU, et aucun ErrorBoundary n'enveloppe cette modale (la page
 * territoire entière tombait sur `app/error.tsx`, exploration perdue).
 *
 * Capacités réelles mesurées sur la version installée : L → 2953 · M → 2331 · Q → 1663 · H → 1273.
 * `level="M"` + seuil 2800 (l'état livré avant cette revue) ouvrait donc une fenêtre de crash de
 * 469 caractères, traversée EN MONTANT par un utilisateur qui rédige son aperçu — il mourait avant
 * d'atteindre le message qui lui disait de raccourcir.
 *
 * Ce fichier n'a donc PAS le droit de mocker `qrcode.react` : c'est tout son intérêt.
 */

describe('QR — la garde de longueur doit tenir dans la capacité réelle de l’encodeur', () => {
  it('rend sans lever à la longueur maximale que la garde laisse passer', () => {
    const atThreshold = 'a'.repeat(QR_MAX_URL_LENGTH)
    expect(() =>
      render(<QRCodeSVG value={atThreshold} size={120} level={QR_ERROR_LEVEL} />)
    ).not.toThrow()
  })

  it('le seuil resterait INTENABLE en niveau « M » — le couple (seuil, niveau) est indissociable', () => {
    // Documente POURQUOI le niveau est 'L' et interdit de rebasculer en 'M' sans rebaisser le
    // seuil : si un jour cette assertion échoue, c'est que la capacité de 'M' a augmenté et que le
    // couple peut être reconsidéré — pas qu'il faut supprimer le test.
    expect(() =>
      render(<QRCodeSVG value={'a'.repeat(QR_MAX_URL_LENGTH)} size={120} level="M" />)
    ).toThrow()
  })
})
