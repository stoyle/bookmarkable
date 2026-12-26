interface PopularFeed {
  name: string;
  description: string;
  url: string;
}

interface PopularFeedTopic {
  id: string;
  label: string;
  feeds: PopularFeed[];
}

export const popularFeedTopics: readonly PopularFeedTopic[] = [
  {
    id: "news",
    label: "News",
    feeds: [
      {
        name: "BBC News — World",
        description: "International headlines and reporting",
        url: "https://feeds.bbci.co.uk/news/world/rss.xml",
      },
      {
        name: "The Guardian — World",
        description: "World news and analysis",
        url: "https://www.theguardian.com/world/rss",
      },
      {
        name: "Al Jazeera English",
        description: "Global news with coverage of the Middle East",
        url: "https://www.aljazeera.com/xml/rss/all.xml",
      },
      {
        name: "DW News",
        description: "International news from Germany’s public broadcaster",
        url: "https://rss.dw.com/xml/rss-en-all",
      },
      {
        name: "CBC News — Top Stories",
        description: "Top stories from Canada and around the world",
        url: "https://www.cbc.ca/webfeed/rss/rss-topstories",
      },
    ],
  },
  {
    id: "norway",
    label: "Norway",
    feeds: [
      {
        name: "NRK — Toppsaker",
        description: "Top stories from Norway’s public broadcaster",
        url: "https://www.nrk.no/toppsaker.rss",
      },
      {
        name: "VG — Siste nytt",
        description: "Norwegian news, sport and entertainment",
        url: "https://www.vg.no/rss/feed?format=rss",
      },
      {
        name: "Aftenposten",
        description: "Norwegian and international news and analysis",
        url: "https://www.aftenposten.no/rss/",
      },
      {
        name: "E24",
        description: "Norwegian business, markets and finance",
        url: "https://e24.no/rss2",
      },
      {
        name: "forskning.no",
        description: "Research and science news in Norwegian",
        url: "https://www.forskning.no/?lab_viewport=rss",
      },
    ],
  },
  {
    id: "tech",
    label: "Tech",
    feeds: [
      {
        name: "Ars Technica",
        description: "Technology, software and security reporting",
        url: "https://feeds.arstechnica.com/arstechnica/index",
      },
      {
        name: "The Verge",
        description: "Consumer tech and internet culture",
        url: "https://www.theverge.com/rss/index.xml",
      },
      {
        name: "WIRED",
        description: "Technology, business and culture",
        url: "https://www.wired.com/feed/rss",
      },
      {
        name: "TechCrunch",
        description: "Startups and the tech industry",
        url: "https://techcrunch.com/feed/",
      },
      {
        name: "Hacker News",
        description: "Community-selected links and discussions",
        url: "https://news.ycombinator.com/rss",
      },
    ],
  },
  {
    id: "politics",
    label: "Politics",
    feeds: [
      {
        name: "POLITICO Europe",
        description: "EU institutions and European politics",
        url: "https://www.politico.eu/feed/",
      },
      {
        name: "BBC News — UK Politics",
        description: "Westminster and UK political news",
        url: "https://feeds.bbci.co.uk/news/politics/rss.xml",
      },
      {
        name: "The Hill",
        description: "U.S. politics and policy",
        url: "https://thehill.com/news/feed/",
      },
      {
        name: "ProPublica",
        description: "Investigative reporting and public accountability",
        url: "https://www.propublica.org/feeds/propublica/main",
      },
      {
        name: "The Diplomat",
        description: "Asia-Pacific politics and international affairs",
        url: "https://thediplomat.com/feed/",
      },
    ],
  },
  {
    id: "economics",
    label: "Economics",
    feeds: [
      {
        name: "The Economist — Finance & Economics",
        description: "Global finance and economic analysis",
        url: "https://www.economist.com/finance-and-economics/rss.xml",
      },
      {
        name: "BBC News — Business",
        description: "Business headlines and coverage of the economy",
        url: "https://feeds.bbci.co.uk/news/business/rss.xml",
      },
      {
        name: "The ECB Blog",
        description: "Euro area economics and monetary policy",
        url: "https://www.ecb.europa.eu/rss/blog.html",
      },
      {
        name: "Federal Reserve — Monetary Policy",
        description: "U.S. monetary policy announcements",
        url: "https://www.federalreserve.gov/feeds/press_monetary.xml",
      },
      {
        name: "Marginal Revolution",
        description: "Economists’ commentary and links",
        url: "https://marginalrevolution.com/feed",
      },
    ],
  },
  {
    id: "science",
    label: "Science",
    feeds: [
      {
        name: "Quanta Magazine",
        description: "Mathematics, physics, biology and computer science",
        url: "https://www.quantamagazine.org/feed/",
      },
      {
        name: "Nature",
        description: "Research papers and news from the journal",
        url: "https://www.nature.com/nature.rss",
      },
      {
        name: "ScienceDaily — Top Science",
        description: "Research news across scientific fields",
        url: "https://www.sciencedaily.com/rss/top/science.xml",
      },
      {
        name: "NASA — News Releases",
        description: "Space science and mission announcements",
        url: "https://www.nasa.gov/news-release/feed/",
      },
      {
        name: "New Scientist",
        description: "Science and technology reporting",
        url: "https://www.newscientist.com/feed/",
      },
    ],
  },
];

export function popularFeedTopic(id: string | null) {
  return (
    popularFeedTopics.find((topic) => topic.id === id) ?? popularFeedTopics[0]
  );
}

export function popularFeed(url: FormDataEntryValue | null) {
  for (const topic of popularFeedTopics) {
    const feed = topic.feeds.find((feed) => feed.url === url);
    if (feed) return feed;
  }
}
