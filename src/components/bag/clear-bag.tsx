"use client";

import { useEffect } from "react";
import { clearBag } from "./bag-store";

/** Empties the bag once the order it held has been placed. */
export function ClearBag() {
  useEffect(() => clearBag(), []);
  return null;
}
