/** Run after the local e2e build: records which settings it was made with (see buildIsCurrent in playwright.config.ts). */
import { writeFileSync } from "node:fs";

writeFileSync(".next/e2e-build-key", process.env.E2E_BUILD_KEY ?? "");
