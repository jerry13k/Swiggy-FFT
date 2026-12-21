import { describe, expect, it } from "vitest";
import { parseWhatsAppChat, detectDateOrder } from "@/lib/parse";
import { redactText } from "@/lib/privacy";

describe("parseWhatsAppChat", () => {
  it("parses Android 12h format with invisible chars and U+202F narrow spaces", () => {
    const input = [
      "12/08/26, 9:00\u202Fam - Messages and calls are end-to-end encrypted.",
      "\u200E12/08/26, 9:05\u202Fpm - Rohan: Try Guild 45 for pizza!",
      "13/08/26, 10:15\u202Fam - Priya: Second line test",
      "continuation line here",
      "13/08/26, 10:20\u202Fam - Rohan: <Media omitted>",
      "13/08/26, 10:21\u202Fam - Priya: This message was deleted",
      "13/08/26, 10:22\u202Fam - Priya: Best pasta <This message was edited>",
      "13/08/26, 10:25\u202Fam - Amit joined using this group's invite link",
    ].join("\n");

    const result = parseWhatsAppChat(input);
    expect(result.dateOrder).toBe("DD/MM");
    expect(result.messages).toHaveLength(3);
    expect(result.messages[0]).toMatchObject({
      date: "2026-08-12",
      time: "21:05:00",
      sender: "Rohan",
      text: "Try Guild 45 for pizza!",
    });
    expect(result.messages[1]?.text).toBe("Second line test\ncontinuation line here");
    expect(result.messages[2]?.text).toBe("Best pasta");
    expect(result.droppedMediaOrDeleted).toBe(2);
    expect(result.droppedSystemLines).toBe(2);
  });

  it("parses iOS 12h format with seconds, system lines, and MM/DD auto-detection", () => {
    const input = [
      "Messages and calls are end-to-end encrypted.",
      "[7/15/26, 8:14:16 PM] +91 98765 43210: Any dosa spots?",
      "[7/15/26, 8:15:00 PM] - Someone added Ananya",
      "[7/15/26, 8:16:05 AM] Ananya: Try Anand\nDasprakash\nUdipi",
      "[7/15/26, 8:17:00 AM] Ananya: image omitted",
      "[7/15/26, 8:18:00 AM] Ananya: <sticker omitted>",
    ].join("\n");

    const result = parseWhatsAppChat(input);
    expect(result.dateOrder).toBe("MM/DD");
    expect(result.messages).toHaveLength(2);
    expect(result.messages[0]).toMatchObject({
      date: "2026-07-15",
      time: "20:14:16",
      sender: "+91 98765 43210",
    });
    expect(result.messages[1]).toMatchObject({
      date: "2026-07-15",
      time: "08:16:05",
      text: "Try Anand\nDasprakash\nUdipi",
    });
    expect(result.droppedMediaOrDeleted).toBe(2);
    expect(result.droppedSystemLines).toBe(2);
  });

  it("parses 24-hour times in both Android and iOS formats", () => {
    const android24 = "14/09/26, 00:05 - Aarav: Late night biryani";
    const ios24 = "[14/09/26, 23:45:12] Meera: Chocolate room!";

    const resA = parseWhatsAppChat(android24);
    expect(resA.messages[0]).toMatchObject({
      date: "2026-09-14",
      time: "00:05:00",
      sender: "Aarav",
    });

    const resI = parseWhatsAppChat(ios24);
    expect(resI.messages[0]).toMatchObject({
      date: "2026-09-14",
      time: "23:45:12",
      sender: "Meera",
    });
  });

  it("generates stable IDs and deduplicates identical messages", () => {
    const input = [
      "[14/09/26, 21:00:00] Aarav: Mocha pasta is great",
      "[14/09/26, 21:00:00] Aarav: Mocha pasta is great",
    ].join("\n");

    const first = parseWhatsAppChat(input);
    const second = parseWhatsAppChat(input);
    expect(first.messages).toHaveLength(1);
    expect(first.duplicatesRemoved).toBe(1);
    expect(first.messages[0]?.id).toBe(second.messages[0]?.id);
  });

  it("detects DD/MM vs MM/DD properly", () => {
    expect(detectDateOrder(["15/08/26", "02/08/26"])).toBe("DD/MM");
    expect(detectDateOrder(["08/15/26", "08/02/26"])).toBe("MM/DD");
    expect(detectDateOrder(["05/06/26", "07/08/26"])).toBe("DD/MM");
  });

  it("redacts phone numbers and URLs from text", () => {
    const cleaned = redactText(
      "Call +91 98765 43210 or 9876543210 and check https://maps.app.goo.gl/abc123",
    );
    expect(cleaned).not.toContain("98765");
    expect(cleaned).not.toContain("maps.app.goo.gl");
    expect(cleaned).not.toContain("https://");
  });
});
