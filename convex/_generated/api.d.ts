/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as audio from "../audio.js";
import type * as auth from "../auth.js";
import type * as costs from "../costs.js";
import type * as credits from "../credits.js";
import type * as crons from "../crons.js";
import type * as repetition from "../repetition.js";
import type * as scribe from "../scribe.js";
import type * as silence from "../silence.js";
import type * as supadata from "../supadata.js";
import type * as transcribe from "../transcribe.js";
import type * as transcriptions from "../transcriptions.js";
import type * as turns from "../turns.js";
import type * as youtube from "../youtube.js";
import type * as youtubeActions from "../youtubeActions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  audio: typeof audio;
  auth: typeof auth;
  costs: typeof costs;
  credits: typeof credits;
  crons: typeof crons;
  repetition: typeof repetition;
  scribe: typeof scribe;
  silence: typeof silence;
  supadata: typeof supadata;
  transcribe: typeof transcribe;
  transcriptions: typeof transcriptions;
  turns: typeof turns;
  youtube: typeof youtube;
  youtubeActions: typeof youtubeActions;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
