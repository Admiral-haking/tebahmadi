import type { Definition } from "../definition";
import { blank } from "../templates";
import sample from "./yalda.json";

/** Test-only sample record; never imported by application code. */
export const yalda: Definition = { ...blank, ...sample };
