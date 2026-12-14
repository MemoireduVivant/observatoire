// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { redirect } from 'next/navigation'
import { sessionAdmin } from '@/lib/sessionAdmin'
import { ResetPasswordClient } from './ResetPasswordClient'

export const dynamic = 'force-dynamic'

export default async function OperatorResetPasswordPage() {
  const session = await sessionAdmin()
  if (!session?.user) {
    redirect('/admin/login')
  }
  if (!session.user.isOperator) {
    redirect('/admin?error=operator-only')
  }

  return <ResetPasswordClient />
}
