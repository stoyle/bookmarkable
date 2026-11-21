function retiredShare(body: string | null) {
  return new Response(body, {
    status: 410,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}

export const GET = () =>
  retiredShare("This share link is no longer available.");
export const HEAD = () => retiredShare(null);
