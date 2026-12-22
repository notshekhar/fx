/** Where a part's row goes: its id, the turn it belongs to and its stamp. */
export interface RowSlot {
  readonly id: string;
  readonly turnId: string | null;
  readonly stamp: string;
}
