import { describe, it, expect } from "vitest";
import { readAll } from "../read-all";

describe("readAll", () => {
  it("concatenates pages until a short page is returned", async () => {
    const page0 = Array.from({ length: 500 }, (_, i) => i);
    const page1 = [500, 501];
    const ranges: Array<[number, number]> = [];

    const result = await readAll<number>(async (first, last) => {
      ranges.push([first, last]);
      return { data: first === 0 ? page0 : page1, error: null };
    });

    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
    ]);
    expect(result).toHaveLength(502);
    expect(result[501]).toBe(501);
  });

  it("rethrows existing Error instances unchanged", async () => {
    const boom = new Error("connection lost");
    await expect(
      readAll(async () => ({ data: null, error: boom }))
    ).rejects.toBe(boom);
  });

  it("wraps plain PostgREST error objects in an Error with message, code, and cause", async () => {
    const pgErr = {
      code: "42703",
      message: "column customers.credit_limit does not exist",
      details: null,
    };

    let caught: unknown;
    try {
      await readAll(async () => ({ data: null, error: pgErr }));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe(pgErr.message);
    expect((caught as Error & { code?: string }).code).toBe("42703");
    expect((caught as Error).cause).toBe(pgErr);
  });
});
