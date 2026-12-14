// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { AdminToast } from '@/components/admin/AdminToast'

export function SecuriteSuccessToast() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (searchParams.get('success') !== '1') return
    setVisible(true)
    const t = setTimeout(() => {
      setVisible(false)
      // preview-lien-exempt: cible admin — `avecPreview` la refuserait de toute façon (D3).
      router.replace('/admin/securite')
    }, 3000)
    return () => clearTimeout(t)
  }, [searchParams, router])

  return <AdminToast message="Mot de passe modifié avec succès" visible={visible} />
}
