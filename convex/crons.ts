import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("fail stalled transcriptions", { minutes: 5 }, internal.transcriptions.failStalled, {});
export default crons;
