import { expect, it } from "vitest";
import { listColumns } from "./class-list";

it("takes only the offered numbers of columns", () => {
  expect([listColumns("0"), listColumns("25"), listColumns("400"), listColumns(undefined), listColumns(["5"])]).toEqual([0, 25, 10, 10, 10]);
});
