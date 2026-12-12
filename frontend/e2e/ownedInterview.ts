import { expect, test as base } from "@playwright/test";
import type { Locator } from "@playwright/test";

type Started = { id: string; question_id: string; duration_minutes: number };

// The native QA service, unlike the browser context, survives tests and retries.
// Own only the session created by this test's start click. Never reset the DB
// or finish an unrelated interview discovered by listing sessions.
export const test = base.extend<{
  startInterview: (button: Locator) => Promise<Started>;
}>({
  startInterview: async ({ page, request }, use) => {
    let owned: string | undefined;
    try {
      await use(async (button) => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === "/api/interviews" &&
              r.request().method() === "POST",
          ),
          button.click(),
        ]);
        expect(response.ok(), await response.text()).toBe(true);
        const session: Started = await response.json();
        expect(session.id).toBeTruthy();
        owned = "/api/interviews/" + encodeURIComponent(session.id);
        return session;
      });
    } finally {
      if (owned) {
        const current = await request.get(owned);
        expect(current.ok(), await current.text()).toBe(true);
        if ((await current.json()).state !== "COMPLETE") {
          const finish = await request.post(owned + "/events", {
            data: { type: "finish" },
          });
          expect(finish.ok(), await finish.text()).toBe(true);
          expect((await finish.json()).state).toBe("COMPLETE");
        }
      }
    }
  },
});
