// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { fetchApi } from './_fetchApi'

export type GlobalStats = {
  totalObs: number
  totalEsp: number
}

export async function loadGlobalStats(
  type: string,
  signal?: AbortSignal,
): Promise<GlobalStats> {
  return fetchApi<GlobalStats>(
    `/api/data/global-stats/?type=${encodeURIComponent(type)}`,
    signal,
  )
}
