import { describe, expect, it } from "vitest";
import { formatAddress, parseAddress } from "./links";

describe("parseAddress", () => {
  it.each([
    ["https://vidu.vn/a?b=1#c", { url: "https://vidu.vn/a?b=1#c" }],
    ["  vidu.vn  ", { url: "https://vidu.vn" }],
    ["www.vidu.vn/trang-1", { url: "https://www.vidu.vn/trang-1" }],
    ["vidu.vn:8080/x", { url: "https://vidu.vn:8080/x" }],
    ["ten@vidu.vn", { url: "mailto:ten@vidu.vn" }],
    ["mailto:ten@vidu.vn", { url: "mailto:ten@vidu.vn" }],
    ["tel:+84901234567", { url: "tel:+84901234567" }],
    ["https://vidu.vn/có dấu", { url: "https://vidu.vn/có%20dấu" }],
    ["tiếngviệt.vn", { url: "https://tiếngviệt.vn" }],
    ["#muc1", { anchor: "muc1" }],
  ])("understands %s", (typed, expected) => expect(parseAddress(typed)).toEqual(expected));

  it.each([
    "", "   ", "#", "abc", "hai chữ", "https://", "javascript:alert(1)", "file:///etc/passwd",
    "JavaScript:alert(1)", "data:text/html,x", "a@b", "vidu.vn và nữa",
  ])("refuses %j", (typed) => expect(parseAddress(typed)).toBeNull());

  it("shows an address the way it is typed", () => {
    for (const typed of ["ten@vidu.vn", "https://vidu.vn/a", "#muc1"]) {
      const { url = null, anchor = null } = parseAddress(typed)!;
      expect(formatAddress({ url, anchor })).toBe(typed);
    }
  });
});
