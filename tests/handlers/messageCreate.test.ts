import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ChannelType } from "discord.js";
import { InMemoryReplyTracker } from "../../src/reply-tracker/inMemoryReplyTracker";
import { createMessageHandler } from "../../src/handlers/messageCreate";
import { EmbedSuppressor } from "../../src/embed-suppressor/types";

function createFakeMessage(
  id: string,
  overrides?: Partial<{
    content: string;
    guildId: string | null;
    isBot: boolean;
    channelName: string;
    channelId: string;
    guildName: string;
    isThread: boolean;
    suppressEmbeds: ReturnType<typeof vi.fn>;
    reply: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  }>,
) {
  const opts = {
    content: "check https://twitter.com/user/status/123",
    guildId: "guild-1",
    isBot: false,
    channelName: "general",
    channelId: "channel-1",
    guildName: "Test Server",
    isThread: false,
    suppressEmbeds: vi.fn().mockResolvedValue(undefined),
    reply: vi.fn().mockResolvedValue({ id: `reply-${id}` }),
    send: vi.fn().mockResolvedValue({ id: `bot-${id}` }),
    ...overrides,
  };

  return {
    id,
    content: opts.content,
    guildId: opts.guildId,
    author: { bot: opts.isBot },
    guild: opts.guildId ? { name: opts.guildName, members: { me: null } } : null,
    channel: {
      id: opts.channelId,
      name: opts.channelName,
      type: ChannelType.GuildText,
      isThread: () => opts.isThread,
      isSendable: () => true,
      send: opts.send,
    },
    suppressEmbeds: opts.suppressEmbeds,
    reply: opts.reply,
  } as any;
}

function createMockRegistry(hasResults = true) {
  return {
    processUrls: vi
      .fn()
      .mockReturnValue(
        hasResults ? [{ url: "https://fxtwitter.com/user/status/123", source: "twitter.com" }] : [],
      ),
  } as any;
}

function createMockConfigRepo() {
  return {
    getServerConfig: vi.fn().mockReturnValue({ useMarkdownLinksAsShortener: true }),
  } as any;
}

function createMockSuppressor(): EmbedSuppressor & { suppress: ReturnType<typeof vi.fn> } {
  return {
    suppress: vi.fn().mockResolvedValue(undefined),
    handleMessageUpdate: vi.fn().mockResolvedValue(undefined),
    setClient: vi.fn(),
    untrackIfPending: vi.fn(),
    resumePending: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn(),
  };
}

describe("messageCreate handler", () => {
  let tracker: InMemoryReplyTracker;
  let suppressor: ReturnType<typeof createMockSuppressor>;

  beforeEach(() => {
    tracker = new InMemoryReplyTracker();
    suppressor = createMockSuppressor();
  });

  afterEach(() => {
    tracker.destroy();
  });

  it("calls suppressor and posts in the channel on matching URL", async () => {
    const message = createFakeMessage("msg-1");
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).toHaveBeenCalledWith(message);
    expect(message.channel.send).toHaveBeenCalledWith({
      content: "[twitter.com](https://fxtwitter.com/user/status/123)",
    });
    expect(message.reply).not.toHaveBeenCalled();
    expect(tracker.get("msg-1")).toBe("bot-msg-1");
  });

  it("ignores bot messages", async () => {
    const message = createFakeMessage("msg-1", { isBot: true });
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).not.toHaveBeenCalled();
    expect(message.channel.send).not.toHaveBeenCalled();
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("ignores messages containing fxignore", async () => {
    const message = createFakeMessage("msg-1", {
      content: "https://twitter.com/user/status/123 fxignore",
    });
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).not.toHaveBeenCalled();
    expect(message.channel.send).not.toHaveBeenCalled();
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("ignores messages with no URLs", async () => {
    const message = createFakeMessage("msg-1", { content: "hello world" });
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).not.toHaveBeenCalled();
    expect(message.channel.send).not.toHaveBeenCalled();
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("ignores DMs (no guildId)", async () => {
    const message = createFakeMessage("msg-1", { guildId: null });
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).not.toHaveBeenCalled();
    expect(message.channel.send).not.toHaveBeenCalled();
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("ignores messages with no fixer matches", async () => {
    const message = createFakeMessage("msg-1");
    const handler = createMessageHandler(
      createMockRegistry(false),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(suppressor.suppress).not.toHaveBeenCalled();
    expect(message.channel.send).not.toHaveBeenCalled();
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("tracks the bot message even when suppressor rejects", async () => {
    suppressor.suppress.mockRejectedValue(new Error("suppress failed"));
    const message = createFakeMessage("msg-1");
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(tracker.get("msg-1")).toBe("bot-msg-1");
  });

  it("formats secondary URL with middle dot separator", async () => {
    const registry = {
      processUrls: vi.fn().mockReturnValue([
        {
          url: "https://vxreddit.com/r/funny/comments/abc/title/",
          source: "reddit",
          secondaryUrl: "https://old.reddit.com/r/funny/comments/abc/title/",
          secondarySource: "old",
        },
      ]),
    } as any;

    const message = createFakeMessage("msg-1", {
      content: "https://reddit.com/r/funny/comments/abc/title/",
    });
    const handler = createMessageHandler(registry, createMockConfigRepo(), tracker, suppressor);
    await handler(message);

    expect(message.channel.send).toHaveBeenCalledWith({
      content:
        "[reddit](https://vxreddit.com/r/funny/comments/abc/title/) - [old](<https://old.reddit.com/r/funny/comments/abc/title/>)",
    });
    expect(message.reply).not.toHaveBeenCalled();
  });

  it("does not track the bot message when sending fails", async () => {
    const message = createFakeMessage("msg-1", {
      send: vi.fn().mockRejectedValue(new Error("Cannot send")),
    });
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createMessageHandler(
      createMockRegistry(),
      createMockConfigRepo(),
      tracker,
      suppressor,
    );

    await handler(message);

    expect(tracker.get("msg-1")).toBeUndefined();
    expect(message.reply).not.toHaveBeenCalled();
    expect(suppressor.suppress).toHaveBeenCalledWith(message);
    consoleSpy.mockRestore();
  });
});
