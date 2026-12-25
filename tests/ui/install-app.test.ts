import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import { installSteps } from "../../components/install-app.tsx";

it("the manifest has what Chrome and Edge ask for, with real icons of the size it says", async () => {
  const m = JSON.parse(readFileSync("public/brand/app.webmanifest", "utf8"));
  expect(m).toMatchObject({ start_url: "/", scope: "/", display: "standalone" });
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const i of m.icons) {
    expect(existsSync(`public${i.src}`), i.src).toBe(true);
    const { width, height } = await sharp(`public${i.src}`).metadata();
    expect(`${width}x${height}`).toBe(i.sizes);
  }
});

it("tells each browser's own way to install", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  expect(installSteps("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toContain("Share");
  expect(installSteps(`${mac} Version/18.0 Safari/605.1.15`, 5)).toContain("Share"); // iPad
  expect(installSteps(`${mac} Version/18.0 Safari/605.1.15`)).toContain("Add to Dock");
  expect(installSteps(`${mac} Chrome/140.0.0.0 Safari/537.36`)).toContain("address bar");
  expect(installSteps("Mozilla/5.0 (Linux; Android 15) Chrome/140.0.0.0 Mobile")).toContain("menu");
  expect(installSteps("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0")).toContain("Chrome or Edge");
});
