import type { MetadataRoute } from "next";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "font" }) }));
vi.mock("@/components/providers", () => ({ Providers: () => null }));
vi.mock("../app/globals.css", () => ({}));

import { metadata } from "../app/layout";
import robots from "../app/robots";
import { proxy } from "../proxy";

/** RFC 9309: the group that names the bot, else `*`; the longest matching rule wins, and Allow wins a tie. */
function allowed(policy: MetadataRoute.Robots, bot: string, path: string) {
  const list = (x: string | string[] | undefined) => (x === undefined ? [] : [x].flat());
  const groups = [policy.rules].flat();
  const named = groups.filter((g) => list(g.userAgent).some((a) => a.toLowerCase() === bot.toLowerCase()));
  const rules = named.length ? named : groups.filter((g) => list(g.userAgent).includes("*"));
  const longest = (patterns: string[]) =>
    Math.max(
      -1,
      ...patterns
        .filter((p) => new RegExp(`^${p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}`).test(path))
        .map((p) => p.length),
    );
  return longest(rules.flatMap((g) => list(g.allow))) >= longest(rules.flatMap((g) => list(g.disallow)));
}

const PREVIEW = ["facebookexternalhit", "Facebot", "Twitterbot", "LinkedInBot", "Slackbot", "Slackbot-LinkExpanding", "Discordbot", "TelegramBot", "WhatsApp", "SkypeUriPreview"];

describe("a shared link shows its preview", () => {
  it("gives an address that answers without a redirect", () => {
    // The crawler reads the page at og:url. The home page redirects to /login, so naming it there sends the crawler in a circle.
    for (const address of [metadata.openGraph?.url, metadata.alternates?.canonical]) {
      const { pathname } = new URL(String(address));
      const response = proxy(new NextRequest(`http://127.0.0.1:3000${pathname}`));
      expect(response.headers.get("location"), pathname).toBeNull();
      expect(response.headers.get("x-middleware-next"), pathname).toBe("1");
    }
  });

  it("lets the link-preview bots read any shared page, but not the API", () => {
    for (const bot of PREVIEW) {
      for (const path of ["/", "/login", "/login?next=%2Freading", "/reading", "/textbooks/complete-6", "/og-image.jpg"])
        expect(allowed(robots(), bot, path), `${bot} ${path}`).toBe(true);
      for (const path of ["/api/v1/me", "/api/auth/sign-in/email"]) expect(allowed(robots(), bot, path), `${bot} ${path}`).toBe(false);
    }
  });

  it("keeps every other bot at the front door", () => {
    for (const bot of ["Googlebot", "GPTBot", "SomeOtherBot"]) {
      for (const path of ["/", "/login", "/og-image.jpg"]) expect(allowed(robots(), bot, path), `${bot} ${path}`).toBe(true);
      for (const path of ["/reading", "/textbooks/complete-6", "/api/v1/me"]) expect(allowed(robots(), bot, path), `${bot} ${path}`).toBe(false);
    }
  });
});
