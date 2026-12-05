/** Generates a numeric key that remains compatible with Dexie's current schemas
 * while making IDs created on separate devices practically collision-resistant.
 */
export function createRecordId(): number {
  const values = new Uint32Array(2);
  crypto.getRandomValues(values);
  const id = (values[0] & 0x001fffff) * 0x100000000 + values[1];
  return id > 2 ? id : id + 3;
}
