import { resolveStreamUrl } from "../live/stream";
import type { Channel } from "../live/model";

/** For a recording of a channel whose link expires (a Stalker portal's): how
 * to make its next link. Undefined for the rest, whose links do not. */
export const renewalFor = (channel: Channel): (() => Promise<string | null>) | undefined =>
  channel.streamCmd ? () => resolveStreamUrl(channel) : undefined;
