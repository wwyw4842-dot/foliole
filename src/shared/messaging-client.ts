import { mapChromeRuntimeError } from "./chrome-runtime-error";
import type { MessageResponse } from "./types";
import type { Channel, ChannelMap } from "./messaging";

export type { Channel, ChannelMap } from "./messaging";

export async function send<K extends Channel>(
  type: K,
  payload?: ChannelMap[K]["req"]
): Promise<ChannelMap[K]["resp"]> {
  const envelope = { type, payload };
  let response: MessageResponse<ChannelMap[K]["resp"]>;
  try {
    const chromeApi = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome;
    const runtime = chromeApi?.runtime;
    if (!runtime?.id || typeof runtime.sendMessage !== "function") {
      throw new Error("Extension context invalidated.");
    }
    response = (await runtime.sendMessage(envelope)) as MessageResponse<ChannelMap[K]["resp"]>;
  } catch (error) {
    throw mapChromeRuntimeError(error);
  }
  if (!response) {
    throw mapChromeRuntimeError(
      new Error("Could not establish connection. Receiving end does not exist.")
    );
  }
  if (!response.ok) {
    throw mapChromeRuntimeError(new Error(response.error || "Request failed"));
  }
  return response.data as ChannelMap[K]["resp"];
}
