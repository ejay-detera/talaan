/** PostgREST limits each response. Use this with an explicitly ordered query. */
export async function readAll<T>(fetchPage: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  const size = 500;
  for (let first = 0; ; first += size) {
    const { data, error } = await fetchPage(first, first + size - 1);
    if (error) {
      if (error instanceof Error) throw error;
      const { message, code } = error as { message?: string; code?: string };
      const err = new Error(message || "Database query failed", { cause: error });
      if (code) (err as Error & { code?: string }).code = code;
      throw err;
    }
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}
