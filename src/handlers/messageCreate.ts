import { Message } from "discord.js";
import { FixerRegistry } from "../fixers/registry";
import { ConfigRepository } from "../config-repo/types";
import { ReplyTracker } from "../reply-tracker/types";
import { EmbedSuppressor } from "../embed-suppressor/types";

const URL_REGEX = /https?:\/\/\S+/g;

export function createMessageHandler(
  registry: FixerRegistry,
  configRepo: ConfigRepository,
  replyTracker: ReplyTracker,
  suppressor: EmbedSuppressor,
) {
  return async (message: Message) => {
    if (message.author.bot) return;
    if (message.content.toLowerCase().includes("fxignore")) return;

    const urls = message.content.match(URL_REGEX);
    if (!urls || urls.length === 0) return;

    const serverId = message.guildId;
    if (!serverId) return;
    if (!message.channel.isSendable()) return;

    const serverConfig = configRepo.getServerConfig(serverId);
    const results = await registry.processUrls(urls, serverConfig);

    if (results.length === 0) return;

    const useMarkdown = serverConfig.useMarkdownLinksAsShortener !== false;
    const content = results
      .map((r) => {
        if (!useMarkdown) return r.url;
        let text = `[${r.source}](${r.url})`;
        if (r.secondaryUrl) {
          text += ` - [${r.secondarySource}](<${r.secondaryUrl}>)`;
        }
        return text;
      })
      .join("\n");

    // Use a standalone channel message rather than a reply so the bot's message
    // cannot inherit SUPPRESS_EMBEDS from the original message.
    try {
      const botMessage = await message.channel.send({ content });
      replyTracker.track(message.id, botMessage.id);
    } catch (error) {
      console.error("Failed to send message:", error);
    }

    try {
      await suppressor.suppress(message);
    } catch (error) {
      console.error("Failed to suppress:", error);
    }
  };
}
