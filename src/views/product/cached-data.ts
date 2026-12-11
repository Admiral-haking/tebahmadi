import "server-only";

import { cache } from "react";
import { loadProductDetail } from "./data";

// Metadata and the page body share the same request-scoped product read.
export const getProductDetail = cache(loadProductDetail);
