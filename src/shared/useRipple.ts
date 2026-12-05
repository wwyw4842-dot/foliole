import { useEffect } from "react";
import { attachRipple } from "./ripple";

export function useRipple() {
  useEffect(attachRipple, []);
}
