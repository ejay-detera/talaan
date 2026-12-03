/** PostgREST limits each response. Use this with an explicitly ordered query. */
export async function readAll<T>(fetchPage: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  const size = 500;
  for (let first = 0; ; first += size) {
    const { data, error } = await fetchPage(first, first + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}
