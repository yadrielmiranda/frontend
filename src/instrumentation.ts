import { PHASE_PRODUCTION_BUILD } from "next/constants";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) {
    try {
      const { startAtlasScheduler } = await import("../scripts/atlas-schedule.cjs");
      startAtlasScheduler();
    } catch (error) {
      // Atlas can still serve its last valid catalog if the scheduler fails to start.
      console.error("Atlas scheduler could not start:", error);
    }
  }
}
