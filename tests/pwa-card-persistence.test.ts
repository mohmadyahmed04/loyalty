import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Recall Customer Card PWA & Persistent Launch Fix", () => {
  it("card-manifest route never sets start_url to '/' and exposes zero customer PII", () => {
    const manifestRoutePath = path.resolve(
      process.cwd(),
      "src/app/api/public/card-manifest/[token]/route.ts",
    );
    const src = fs.readFileSync(manifestRoutePath, "utf8");

    expect(src).toContain('start_url: "/card/recover"');
    expect(src).toContain("start_url: cardPath");
    expect(src).toContain("scope: cardPath");
    expect(src).toContain("id: `/card/org/${data.organization.id}`");
    expect(src).toContain('"Cache-Control": "no-store, private"');

    // Ensure no customer PII fields appear in manifest JSON
    expect(src).not.toContain("phone_e164");
    expect(src).not.toContain("phone_masked");
    expect(src).not.toContain("current_stamps");
    expect(src).not.toContain("first_name");
  });

  it("customer card page overrides root manifest with card-scoped manifest and recovers to /card/recover", () => {
    const cardPagePath = path.resolve(process.cwd(), "src/app/card/[token]/page.tsx");
    const src = fs.readFileSync(cardPagePath, "utf8");

    expect(src).toContain("export async function generateMetadata");
    expect(src).toContain("manifest: `/api/public/card-manifest/${encodeURIComponent(token)}`");
    expect(src).toContain("appleWebApp:");
    expect(src).toContain('href="/card/recover"');
    expect(src).toContain('href="/my-card"');
  });

  it("customer card client persists multi-card references and provides platform-aware install guidance", () => {
    const clientPath = path.resolve(
      process.cwd(),
      "src/components/public/customer-card-client.tsx",
    );
    const src = fs.readFileSync(clientPath, "utf8");

    expect(src).toContain("recall_saved_cards_v1");
    expect(src).toContain("احفظ بطاقتك على الموبايل");
    expect(src).toContain("خلي بطاقتك معاك وافتحها بسهولة في كل زيارة.");
    expect(src).toContain('platformHint === "in_app"');
    expect(src).toContain('platformHint === "ios"');
    expect(src).toContain("networkOffline");
  });
});
