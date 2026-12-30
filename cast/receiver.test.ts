import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const source = readFileSync(new URL("./receiver.js", import.meta.url), "utf8");
const markup = readFileSync(new URL("./index.html", import.meta.url), "utf8")
  .replace(/<!--[\s\S]*?-->/g, "");

interface QueueItem {
  itemId: number;
  media: {
    metadata: {
      title: string;
      artist: string;
      albumName: string;
      images: { url: string }[];
    };
  };
}

interface MediaInformation {
  contentUrl: string;
  metadata: { title?: string; albumName?: string };
}

interface RenderNode {
  textContent: string;
  className: string;
  children: RenderNode[];
  isFragment?: boolean;
}

function element() {
  const classes = new Set<string>();
  const properties = new Map<string, string>();
  const events = new Map<string, (() => void)[]>();
  const children: RenderNode[] = [];
  let text = "";
  return {
    src: "artwork.png",
    className: "",
    children,
    get textContent() {
      return children.length ? children.map((child) => child.textContent).join("") : text;
    },
    set textContent(value: string) {
      children.length = 0;
      text = value;
    },
    hidden: false,
    clientWidth: 100,
    scrollWidth: 100,
    naturalWidth: 0,
    offsetTop: 0,
    offsetHeight: 20,
    parentElement: { clientHeight: 100 },
    appendChild(node: RenderNode) {
      if (node.isFragment) children.push(...node.children);
      else children.push(node);
    },
    replaceChildren() {
      children.length = 0;
      text = "";
    },
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      toggle(name: string, enabled: boolean) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains: (name: string) => classes.has(name),
    },
    style: {
      display: "",
      setProperty: (name: string, value: string) => properties.set(name, value),
      getPropertyValue: (name: string) => properties.get(name),
    },
    addEventListener(type: string, listener: () => void) {
      events.set(type, [...(events.get(type) ?? []), listener]);
    },
    dispatch: (type: string) => events.get(type)?.forEach((listener) => listener()),
    removeAttribute(name: string) {
      if (name === "src") this.src = "";
    },
  };
}

function receiver() {
  let media: MediaInformation | null = null;
  const nodes = new Map(
    [...markup.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], element()])
  );
  const listeners = new Map<string, ((event: { type: string }) => void)[]>();
  const body = element();
  const resizers: (() => void)[] = [];
  const observations: { node: ReturnType<typeof element>; box?: string }[] = [];
  const state = { items: [] as QueueItem[], currentIndex: 0, playerState: "IDLE", time: 0 };
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let nextTimer = 1;
  const queue = {
    getItems: () => state.items,
    getCurrentItem: () => state.items[state.currentIndex],
    getCurrentItemIndex: () => state.currentIndex,
  };
  const playerManager = {
    setPlaybackConfig() {},
    setSupportedMediaCommands() {},
    getMediaInformation: () => media,
    getPlayerState: () => state.playerState,
    getCurrentTimeSec: () => state.time,
    getQueueManager: () => queue,
    addEventListener(type: string, listener: (event: { type: string }) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };
  const context = { getPlayerManager: () => playerManager, start() {} };
  const sandbox = {
    URL,
    setTimeout(callback: () => void, delay: number) {
      const id = nextTimer++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    fetch: async () => ({ text: async () => "Not Found" }),
    ResizeObserver: class {
      constructor(callback: () => void) {
        resizers.push(callback);
      }
      observe(node: ReturnType<typeof element>, options?: { box?: string }) {
        observations.push({ node, box: options?.box });
      }
    },
    document: {
      body,
      getElementById: (id: string) => nodes.get(id) ?? null,
      createElement: () => element(),
      createDocumentFragment: () => ({ ...element(), isFragment: true }),
      createTextNode: (text: string): RenderNode => ({
        textContent: text,
        className: "",
        children: [],
      }),
      baseURI: "https://receiver.test/cast/index.html",
    },
    cast: {
      debug: { CastDebugLogger: { getInstance: () => ({}) } },
      framework: {
        CastReceiverContext: { getInstance: () => context },
        PlaybackConfig: function () {},
        events: { EventType: {
          MEDIA_STATUS: "MEDIA_STATUS",
          TIME_UPDATE: "TIME_UPDATE",
          ERROR: "ERROR",
          PLAY: "play",
          PLAYING: "playing",
          PAUSE: "pause",
          BUFFERING: "buffering",
          MEDIA_FINISHED: "media_finished",
          IDLE: "idle",
        } },
        messages: {
          PlayerState: {
            IDLE: "IDLE",
            PLAYING: "PLAYING",
            PAUSED: "PAUSED",
            BUFFERING: "BUFFERING",
          },
          Command: { PLAY: 1, PAUSE: 2, SEEK: 4, STREAM_TRANSFER: 8 },
        },
      },
    },
  };
  const vmContext = createContext(sandbox);
  return {
    nodes,
    body,
    state,
    timers,
    runTimers() {
      const due = [...timers.values()];
      timers.clear();
      due.forEach((timer) => timer.callback());
    },
    observations,
    setMedia: (metadata: MediaInformation["metadata"]) => {
      media = { contentUrl: "https://receiver.test/track.mp3", metadata };
    },
    start: () => runInContext(source, vmContext),
    renderLyrics: (text: string) => runInContext("renderLyrics", vmContext)(text),
    resize: () => resizers.forEach((callback) => callback()),
    updateArtistImage: (url: string | null) =>
      runInContext("updateArtistImage", vmContext)(url),
    emit: (type: string, data: { isBuffering?: boolean } = {}) => {
      for (const listener of listeners.get(type) ?? []) listener({ type, ...data });
    },
    mediaStatus: () => {
      for (const listener of listeners.get("MEDIA_STATUS") ?? []) {
        listener({ type: "MEDIA_STATUS" });
      }
    },
  };
}

test("renders parenthesized lyrics safely in synced and unsynced lines", () => {
  const app = receiver();
  app.start();
  const lyrics = app.nodes.get("lyrics")!;
  const text = "Sing (hey) and (call (back)) <img> (again)";

  for (const raw of [text, `[00:00.00]${text}`]) {
    app.renderLyrics(raw);
    const line = lyrics.children[0];
    expect(line.textContent).toBe(text);
    expect(line.children.filter((child) => child.className === "lyric-parenthetical")
      .map((child) => child.textContent)).toEqual([
      "(hey)",
      "(call (back))",
      "(again)",
    ]);
    expect(line.children.some((child) => child.textContent.includes("<img>"))).toBe(true);
  }
});

test("advances synced lyrics exactly when the next line is due", () => {
  const app = receiver();
  app.start();
  app.state.playerState = "PLAYING";
  app.state.time = 1.5;
  app.renderLyrics("[offset:+250]\n[00:01.00]First\n[00:02.00]Second");
  const lines = app.nodes.get("lyrics")!.children as unknown as ReturnType<typeof element>[];
  expect(lines[0].classList.contains("active")).toBe(true);
  expect([...app.timers.values()].map((timer) => timer.delay)).toEqual([250]);

  app.state.time = 1.75;
  app.runTimers();
  expect(lines[1].classList.contains("active")).toBe(true);
  expect(lines[0].classList.contains("past")).toBe(true);
  expect(app.timers.size).toBe(0);

  app.state.time = 0.5;
  app.renderLyrics("[00:01.00]First\n[00:02.00]Second");
  expect(app.timers.size).toBe(1);
  app.emit("pause");
  expect(app.timers.size).toBe(0);
  app.emit("playing");
  expect([...app.timers.values()].map((timer) => timer.delay)).toEqual([500]);
});

test("leaves unmatched parentheses unchanged and preserves empty lyric gaps", () => {
  const app = receiver();
  app.start();
  app.renderLyrics("[00:00.00] unmatched (words\n[00:02.00]");
  const [line, gap] = app.nodes.get("lyrics")!.children;
  expect(line.textContent).toBe("unmatched (words");
  expect(line.children.some((child) => child.className === "lyric-parenthetical")).toBe(false);
  expect(gap.textContent).toBe("♪");
});

test("single metadata hides the album name and album metadata restores it", () => {
  const app = receiver();
  app.start();
  const update = (title?: string, albumName?: string) => {
    app.setMedia({ title, albumName });
    app.mediaStatus();
    return {
      chip: app.nodes.get("albumChip")?.textContent,
      albumHidden: app.nodes.get("album")?.hidden,
    };
  };
  expect(update("Song", "Song")).toEqual({ chip: "SINGLE", albumHidden: true });
  expect(update("Song", "Release")).toEqual({ chip: "ALBUM", albumHidden: false });
  expect(update("Next song", "Next song")).toEqual({ chip: "SINGLE", albumHidden: true });
  expect(update()).toEqual({ chip: "ALBUM", albumHidden: false });
  expect(update("", "")).toEqual({ chip: "ALBUM", albumHidden: false });
});

function track(itemId: number, url: string): QueueItem {
  return {
    itemId,
    media: { metadata: {
      title: `Track ${itemId}`,
      artist: `Artist ${itemId}`,
      albumName: `Album ${itemId}`,
      images: [{ url }],
    } },
  };
}

test("artwork updates on media status with the actual page's optional album field absent", () => {
  const app = receiver();
  app.nodes.delete("nextAlbum");
  app.state.items = [track(1, "one.jpg"), track(2, "two.jpg"), track(3, "three.jpg")];
  app.start();
  app.mediaStatus();
  expect(app.nodes.get("nextArtwork")?.src).toBe("two.jpg");
  expect(app.nodes.get("nextTitle")?.textContent).toBe("Track 2");
  expect(app.nodes.get("nextArtist")?.textContent).toBe("Artist 2");
  expect(app.nodes.get("nextTrack")?.hidden).toBe(false);

  app.state.currentIndex = 1;
  app.mediaStatus();
  expect(app.nodes.get("nextArtwork")?.src).toBe("three.jpg");
  expect(app.nodes.get("nextTitle")?.textContent).toBe("Track 3");

  app.state.items[2].media.metadata.images = [{ url: "updated-three.jpg" }];
  app.mediaStatus();
  expect(app.nodes.get("nextArtwork")?.src).toBe("updated-three.jpg");

  app.state.currentIndex = 2;
  app.mediaStatus();
  expect(app.nodes.get("nextTrack")?.hidden).toBe(true);
});

test("next album text still updates when its optional element is present", () => {
  const app = receiver();
  app.nodes.set("nextAlbum", element());
  app.state.items = [track(1, "one.jpg"), track(2, "two.jpg")];
  app.start();
  app.mediaStatus();
  expect(app.nodes.get("nextAlbum")?.textContent).toBe("Album 2");
  expect(app.nodes.get("nextArtwork")?.src).toBe("two.jpg");
});

test("artist marquee activates only on overflow and adapts to text and viewport changes", () => {
  const app = receiver();
  app.start();
  const viewport = app.nodes.get("artistMarquee")!;
  const artist = app.nodes.get("artist")!;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);

  artist.scrollWidth = 340;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(true);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("-240px");

  viewport.clientWidth = 250;
  app.resize();
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("-90px");

  artist.scrollWidth = 80;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("0px");
});

test("marquee observes padded text bounds when calculating scroll distance", () => {
  const app = receiver();
  app.start();
  for (const id of ["title", "artist", "album"]) {
    expect(app.observations).toContainEqual({
      node: app.nodes.get(id),
      box: "border-box",
    });
  }
});

test("album marquee responds to overflow and resizing independently", () => {
  const app = receiver();
  app.start();
  const viewport = app.nodes.get("albumMarquee")!;
  const album = app.nodes.get("album")!;

  album.scrollWidth = 340;
  viewport.clientWidth = 100;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(true);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("-240px");
  expect(app.nodes.get("titleMarquee")?.classList.contains("is-overflowing")).toBe(false);

  viewport.clientWidth = 0;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);

  viewport.clientWidth = 400;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("0px");
});

test("title marquee adapts to text and viewport changes independently of the artist", () => {
  const app = receiver();
  app.start();
  const viewport = app.nodes.get("titleMarquee")!;
  const title = app.nodes.get("title")!;

  title.scrollWidth = 500;
  viewport.clientWidth = 180;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(true);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("-320px");
  expect(app.nodes.get("artistMarquee")?.classList.contains("is-overflowing")).toBe(false);

  viewport.clientWidth = 0;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);

  viewport.clientWidth = 400;
  app.resize();
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("-100px");

  title.scrollWidth = 80;
  app.resize();
  expect(viewport.classList.contains("is-overflowing")).toBe(false);
  expect(viewport.style.getPropertyValue("--marquee-offset")).toBe("0px");
});

test("artist photo replaces the icon only after loading and falls back after failure", () => {
  const app = receiver();
  app.start();
  const image = app.nodes.get("artistImage")!;
  const icon = app.nodes.get("artistIcon")!;
  app.updateArtistImage("https://music.test/Artist/track.flac?token=123");
  expect(image.src).toBe("https://music.test/Artist/artist.jpg");
  expect(image.hidden).toBe(true);
  expect(icon.style.display).toBe("");
  image.naturalWidth = 100;
  image.dispatch("load");
  expect(image.hidden).toBe(false);
  expect(icon.style.display).toBe("none");

  app.updateArtistImage("https://music.test/Artist/another.mp3");
  expect(image.hidden).toBe(false);
  expect(icon.style.display).toBe("none");
  app.updateArtistImage("https://music.test/Other/track.m4a");
  expect(image.hidden).toBe(true);
  expect(icon.style.display).toBe("");
  image.naturalWidth = 0;
  image.dispatch("error");
  expect(image.hidden).toBe(true);
  expect(icon.style.display).toBe("");
  app.updateArtistImage(null);
  expect(image.src).toBe("");
  expect(icon.style.display).toBe("");
});

test("disc stays retracted after pause until playback actually resumes", () => {
  const app = receiver();
  app.start();
  app.emit("pause");
  expect(app.body.classList.contains("playback-paused")).toBe(true);
  expect(app.nodes.get("playbackState")?.textContent).toBe("PAUSED");
  app.emit("buffering");
  expect(app.body.classList.contains("playback-paused")).toBe(true);
  app.emit("play");
  expect(app.body.classList.contains("playback-paused")).toBe(true);
  app.emit("playing");
  expect(app.body.classList.contains("playback-paused")).toBe(false);
  expect(app.nodes.get("playbackState")?.textContent).toBe("NOW PLAYING");
  app.emit("media_finished");
  expect(app.body.classList.contains("playback-paused")).toBe(true);
});

test("idle container follows initial state, media status, and playback completion", () => {
  const app = receiver();
  const container = app.nodes.get("idleContainer")!;
  const screen = app.nodes.get("playerScreen")!;
  app.start();
  expect(container.hidden).toBe(false);
  expect(screen.hidden).toBe(true);

  for (const playerState of ["PLAYING", "PAUSED", "BUFFERING"]) {
    app.state.playerState = playerState;
    app.mediaStatus();
    expect(container.hidden).toBe(true);
    expect(screen.hidden).toBe(false);
  }

  app.emit("media_finished");
  expect(container.hidden).toBe(false);
  expect(screen.hidden).toBe(true);

  app.state.playerState = "PLAYING";
  app.emit("playing");
  expect(container.hidden).toBe(true);
  expect(screen.hidden).toBe(false);

  app.state.playerState = "IDLE";
  app.mediaStatus();
  expect(container.hidden).toBe(false);
  expect(screen.hidden).toBe(true);

  app.state.playerState = "PAUSED";
  app.emit("pause");
  expect(container.hidden).toBe(true);
  expect(screen.hidden).toBe(false);
});

test("idle container is hidden when receiver starts with active media", () => {
  const app = receiver();
  app.state.playerState = "PLAYING";
  app.start();
  expect(app.nodes.get("idleContainer")?.hidden).toBe(true);
  expect(app.nodes.get("playerScreen")?.hidden).toBe(false);
});

test("cast waves animate during playing and buffering but stop on pause, finish, and error", () => {
  const app = receiver();
  const icon = app.nodes.get("castIcon")!;
  app.start();
  expect(icon.classList.contains("is-animating")).toBe(false);

  app.state.playerState = "PLAYING";
  app.emit("playing");
  expect(icon.classList.contains("is-animating")).toBe(true);
  app.emit("pause");
  expect(icon.classList.contains("is-animating")).toBe(false);

  app.state.playerState = "PAUSED";
  app.emit("buffering", { isBuffering: true });
  expect(icon.classList.contains("is-animating")).toBe(true);
  app.emit("buffering", { isBuffering: false });
  expect(icon.classList.contains("is-animating")).toBe(false);
  app.emit("play");
  expect(icon.classList.contains("is-animating")).toBe(false);

  app.emit("playing");
  app.emit("media_finished");
  expect(icon.classList.contains("is-animating")).toBe(false);
  app.emit("playing");
  app.emit("ERROR");
  expect(icon.classList.contains("is-animating")).toBe(false);
});

test("cast waves reflect current playback state at startup and on media status", () => {
  const app = receiver();
  const icon = app.nodes.get("castIcon")!;
  app.state.playerState = "PLAYING";
  app.start();
  expect(icon.classList.contains("is-animating")).toBe(true);

  for (const playerState of ["PAUSED", "BUFFERING", "IDLE", "PLAYING"]) {
    app.state.playerState = playerState;
    app.mediaStatus();
    expect(icon.classList.contains("is-animating")).toBe(
      playerState === "PLAYING" || playerState === "BUFFERING",
    );
  }
});
