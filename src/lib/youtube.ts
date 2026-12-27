export function youtubeVideoId(input: string): string | null {
  const url = URL.parse(input);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    return null;

  let id: string | null;
  if (url.hostname === "youtu.be") {
    id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
  } else if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(url.hostname)
  ) {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : (/^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ??
          null);
  } else {
    return null;
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export const youtubePlayers = {
  enhanced: "https://www.youtube-nocookie.com/embed/",
  standard: "https://www.youtube.com/embed/",
} satisfies Record<string, `https://${string}/embed/`>;

export type YouTubePlayer = keyof typeof youtubePlayers;

export function youtubeEmbedUrl(
  id: string,
  player: YouTubePlayer = "enhanced",
) {
  return `${youtubePlayers[player]}${id}?cc_load_policy=1`;
}
