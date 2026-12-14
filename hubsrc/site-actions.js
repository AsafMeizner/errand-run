import { App } from "./script.js";
import { PEERS, STARTS } from "./peers.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readState());
    actions.register(SiteActions.planRoute());
    actions.register(SiteActions.savePlan());
  }
  static readState() {
    return {
      name: "get_errand_state",
      description: "Read the errands the demo shops offer (opening hours, pickup deadlines and minutes at the counter, each read from the shop's own site), the start places, the current plan with its version, and whether it was saved. Call it before answering about hours or planning. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.state(),
    };
  }
  static planRoute() {
    return {
      name: "plan_route",
      description: "Compute the best order for the chosen errands with an exact solver. It reads each shop's hours itself from the shop's site, so pass only shop ids, never hours. Returns the route with arrive, wait and leave times, and a reason for every errand that does not fit. Replaces the plan shown on the page, so call it only when the visitor asks to plan or re-plan.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {
          stops: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", enum: PEERS.map(p => p.id) }, description: "Shop ids from get_errand_state, each once." },
          startTime: { type: "string", description: "When the visitor leaves, HH:MM 24-hour, such as 09:30." },
          startPlace: { type: "string", enum: STARTS.map(s => s.id), description: "Start place id from get_errand_state. Leave out for the first." },
        },
        required: ["stops", "startTime"],
        additionalProperties: false,
      },
      execute: args => App.page.planFor(args.stops, args.startTime, args.startPlace || STARTS[0].id),
    };
  }
  static savePlan() {
    return {
      name: "save_plan",
      description: "Save the plan currently shown, with a run code, in this tab. Books nothing at any shop. Pass the plan version from the latest plan_route or get_errand_state result.",
      effect: "irreversible",
      inputSchema: { type: "object", properties: { expectedVersion: { type: "integer", minimum: 0, description: "The plan version the visitor saw." } }, required: ["expectedVersion"], additionalProperties: false },
      execute: args => App.page.lockPlan(args.expectedVersion),
    };
  }
}
export const registerActions = SiteActions.registerActions;
