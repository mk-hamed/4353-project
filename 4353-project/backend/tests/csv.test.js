const { cell, toCsv } = require("../utils/csv");

describe("csv cell", () => {
  test.each(["=1+1", "+5", "-2", "@SUM(A1)"])(
    "guards formula start %s",
    (v) => {
      expect(cell(v)).toBe(`'${v}`);
    },
  );
  test("leaves numbers, null, undefined alone", () => {
    expect(cell(-5)).toBe("-5");
    expect(cell(null)).toBe("");
    expect(cell(undefined)).toBe("");
  });
  test("quotes commas, quotes, newlines", () => {
    expect(cell("a,b")).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell("a\nb")).toBe('"a\nb"');
  });
  test("formats dates as ISO", () => {
    expect(cell(new Date("2026-01-02T03:04:05.000Z"))).toBe(
      "2026-01-02T03:04:05.000Z",
    );
  });
  test("guard and quoting combine", () => {
    expect(cell("=a,b")).toBe(`"'=a,b"`);
  });
});

describe("toCsv", () => {
  test("header plus rows, CRLF", () => {
    const out = toCsv(
      [
        { key: "a", label: "A" },
        { key: "b", label: "B" },
      ],
      [
        { a: 1, b: "x" },
        { a: 2, b: "=y" },
      ],
    );
    expect(out).toBe("A,B\r\n1,x\r\n2,'=y\r\n");
  });
  test("empty rows gives header only", () => {
    expect(toCsv([{ key: "a", label: "A" }], [])).toBe("A\r\n");
  });
});
