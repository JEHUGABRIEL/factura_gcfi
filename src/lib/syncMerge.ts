import type { SyncStatus } from '../db/db'

/** Écriture locale à appliquer quand la jumelle distante est supprimée. */
export type DeletionPatch = {
  deletedAt: string
  syncStatus: SyncStatus
}

/**
 * Décide quoi écrire en local quand la ligne distante du même id porte
 * `deleted_at` non nul.
 *
 * La suppression distante gagne, y compris sur une ligne locale encore
 * `pending` : ses modifications non poussées sont abandonnées puisqu'elles
 * visaient un enregistrement supprimé. Exception : une ligne locale déjà
 * supprimée n'est pas touchée, elle reste `pending` pour que sa propre
 * suppression parte au prochain push.
 *
 * `null` = ne rien écrire.
 */
export function remoteDeletionPatch(
  local: { deletedAt?: string } | undefined,
  remoteDeletedAt: string,
): DeletionPatch | null {
  if (!local || local.deletedAt) return null
  return { deletedAt: remoteDeletedAt, syncStatus: 'synced' }
}
