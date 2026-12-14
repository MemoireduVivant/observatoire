// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect, useCallback } from 'react'
import { BlobProvider, type DocumentProps } from '@react-pdf/renderer'

interface Props {
  document: React.ReactElement<DocumentProps>
  onLoadingChange: (loading: boolean) => void
}

function BlobContent({
  url,
  loading,
  onLoadingChange,
}: {
  url: string | null
  loading: boolean
  onLoadingChange: (loading: boolean) => void
}) {
  // Spinner ON dès que BlobProvider génère ; spinner OFF seulement quand l'iframe a chargé le PDF.
  useEffect(() => {
    if (loading) onLoadingChange(true)
  }, [loading, onLoadingChange])

  const handleLoad = useCallback(() => {
    onLoadingChange(false)
  }, [onLoadingChange])

  if (!url) return null
  return (
    <iframe
      src={`${url}#toolbar=0&navpanes=0&scrollbar=0`}
      onLoad={handleLoad}
      width="100%"
      height="100%"
      style={{ flex: 1, border: 'none' }}
      title="Aperçu PDF"
    />
  )
}

export default function PDFBlobViewer({ document: doc, onLoadingChange }: Props) {
  return (
    <BlobProvider document={doc}>
      {({ url, loading }) => (
        <BlobContent url={url} loading={loading} onLoadingChange={onLoadingChange} />
      )}
    </BlobProvider>
  )
}
